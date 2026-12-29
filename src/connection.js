/* Only the fish seat is exposed. An HTTP bridge is optional. Normal offline
 * play never attempts a network request, even if a bridge runs elsewhere. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GardenConnection = factory();
})(globalThis, function () {
  "use strict";
  const LEASE_MS = 10000;
  const bad = (code) => ({ ok: false, code });
  const quant = (v) => Math.max(0, Math.floor(v));
  class FishSeat {
    constructor(getGame, mode = "auto", now = () => Date.now()) {
      this.getGame = getGame;
      this.mode = mode;
      this.now = now;
      this.leaseUntil = 0;
      this.source = null;
      this.acks = new Map();
      this.round = null;
      this.bridge = "offline";
      this.rate = 1;
    }
    get connected() {
      return this.mode !== "local" && this.leaseUntil > this.now();
    }
    get builtin() {
      return this.mode === "local" || (this.mode === "auto" && !this.connected);
    }
    setMode(mode) {
      if (!["auto", "local", "remote"].includes(mode)) return;
      this.mode = mode;
      if (mode === "local") {
        this.leaseUntil = 0;
        this.source = null;
      }
    }
    info() {
      return {
        mode: this.mode,
        active: this.connected ? this.source : this.builtin ? "builtin" : "waiting",
        bridge: this.bridge,
        leaseMs: quant(this.leaseUntil - this.now()),
        gameSpeed: this.rate,
      };
    }
    state() {
      const game = this.getGame();
      const world = game ? game.snapshot() : { version: 1, round: null, phase: "home" };
      return { ...world, control: this.info() };
    }
    claim(source = "js", duration = LEASE_MS) {
      if (this.mode === "local") return bad("external_disabled");
      if (this.connected && this.source !== source) return bad("seat_busy");
      this.source = source;
      this.leaseUntil = this.now() + Math.min(duration, LEASE_MS);
      return { ok: true, code: "claimed", leaseMs: quant(this.leaseUntil - this.now()) };
    }
    release(source = "js") {
      if (this.connected && this.source !== source) return bad("seat_busy");
      this.leaseUntil = 0;
      this.source = null;
      return { ok: true, code: "released" };
    }
    act(action, source = "js") {
      if (!action || typeof action !== "object" || Array.isArray(action)) return bad("bad_request");
      if (!this.connected || this.source !== source) return bad("not_controller");
      const game = this.getGame();
      if (!game) return bad("no_match");
      if (game.round !== action.round) return bad("stale_round");
      if (this.round !== game.round) {
        this.round = game.round;
        this.acks.clear();
      }
      const id = action.id;
      if (typeof id !== "string" || !/^[a-zA-Z0-9_.:-]{1,64}$/.test(id)) return bad("bad_id");
      if (action.owner !== undefined && action.owner !== "fish") return bad("not_allowed");
      if (!["plant", "ping", "discard", "remove"].includes(action.type)) return bad("unknown_action");
      // Repeated delivery is possible if the sync response is lost. Same
      // request -> same reply. Reusing an id for a different move never works.
      const key = [source, id].join("/");
      const a = { round: game.round, type: action.type };
      for (const k of ["cardId", "row", "col", "plantId"]) {
        if (action[k] === undefined) continue;
        if (
          k === "col" || k === "row"
            ? !Number.isInteger(action[k])
            : typeof action[k] !== "string" || action[k].length > 64
        )
          return bad("bad_request");
        a[k] = action[k];
      }
      const payload = JSON.stringify(a);
      const cached = this.acks.get(key);
      if (cached)
        return cached.payload === payload ? { ...cached.reply, replayed: true } : bad("id_conflict");
      if (this.acks.size >= 4096) return bad("command_limit");
      const reply = { ...game.act("fish", a), id, round: a.round, tick: game.tick };
      this.acks.set(key, { payload, reply: { ...reply } });
      return reply;
    }
    publicAPI() {
      return Object.freeze({
        version: 1,
        state: () => this.state(),
        claim: () => this.claim(),
        release: () => this.release(),
        act: (a) => this.act(a),
        info: () => this.info(),
      });
    }
  }

  // A launcher-created fragment is consumed once. No key in cookies, the
  // request URL, the game snapshot, localStorage or any GitHub Pages request.
  function attachHTTP(seat, announce) {
    if (location.protocol !== "http:" || location.hostname !== "127.0.0.1") return;
    const fragment = new URLSearchParams(location.hash.slice(1));
    let secret = fragment.get("garden");
    try {
      if (secret) {
        sessionStorage.setItem("duo.bridge", secret);
        history.replaceState(null, "", location.pathname + location.search);
      } else secret = sessionStorage.getItem("duo.bridge");
    } catch {
      /* Private browsing can disable storage. */
    }
    if (!secret || !/^[a-zA-Z0-9_-]{30,100}$/.test(secret)) return;
    seat.bridge = "connecting";
    const page = Array.from(crypto.getRandomValues(new Uint32Array(3))).join("-");
    let acknowledgements = [],
      delay = 110;
    async function sync() {
      const controller = new AbortController();
      const alarm = setTimeout(() => controller.abort(), 2300);
      try {
        const res = await fetch("/_game/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + secret },
          body: JSON.stringify({ page, state: seat.state(), acks: acknowledgements }),
          cache: "no-store",
          redirect: "error",
          signal: controller.signal,
        });
        if (res.status === 401 || res.status === 403) {
          seat.bridge = "closed";
          announce("桥接会话已过期，请使用启动器新打开的页面");
          return;
        }
        if (!res.ok) throw new Error("Bridge is unavailable");
        const packet = await res.json();
        seat.bridge = "online";
        if (packet.leaseMs > 0) seat.claim("http", packet.leaseMs);
        else if (seat.source === "http") seat.release("http");
        acknowledgements = packet.actions.map((job) => ({
          ticket: job.ticket,
          result: seat.act(job.action, "http"),
        }));
        delay = acknowledgements.length ? 12 : seat.connected ? 85 : 240;
      } catch {
        if (seat.bridge === "online") announce("本机连接中断，正在尝试重连");
        seat.bridge = "retrying";
        delay = Math.min(3000, Math.max(420, delay * 1.7));
      } finally {
        clearTimeout(alarm);
      }
      setTimeout(sync, delay);
    }
    sync();
  }
  return { FishSeat, attachHTTP };
});
