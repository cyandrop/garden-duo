/* Deterministic fixed-step simulation. All coordinates and timers are in
 * board cells and game seconds. No rendering, network or wall clock here. */
(function (root, build) {
  if (typeof module === "object" && module.exports) module.exports = build(require("./rules.js"));
  else root.GardenEngine = build(root.GardenRules);
})(globalThis, function (R) {
  "use strict";
  const { ROWS, COLS, SLOTS, STEP, plants, enemies } = R;
  const human = "human",
    fish = "fish";
  const round2 = (x) => Math.round(x * 100) / 100;
  const near = (a, b) => Math.abs(a.row - b.row) <= 1 && Math.abs(a.col - b.col) <= 1;
  const valid = (r, c) =>
    Number.isInteger(r) && r >= 0 && r < ROWS && Number.isInteger(c) && c >= 0 && c < COLS;
  const fail = (code) => ({ ok: false, code });
  const freshStats = () => ({ played: 0, kills: 0, damage: 0, heals: 0, linked: 0, lost: 0 });
  let roundCounter = 0;

  class Match {
    constructor(levelNo = 1, options = {}) {
      const level = R.levels[levelNo - 1];
      if (!Number.isInteger(levelNo) || !level) throw new RangeError("Invalid level");
      this.level = level;
      this.levelNo = levelNo;
      this.seed = options.seed ?? level.seed;
      this.round = options.round || "sim-" + ++roundCounter;
      this.phase = "ready";
      this.emit = options.emit || (() => {});
      this.tick = 0;
      this.t = 0;
      this.seq = 0;
      this.wave = 1;
      this.hearts = 3;
      this.energy = 0;
      this.burstEnd = 0;
      this.bursts = 0;
      this.signal = null;
      this.plants = [];
      this.enemies = [];
      this.shots = [];
      this.stats = { human: freshStats(), fish: freshStats() };
      this.events = R.schedule(level, this.seed);
      this.cursor = 0;
      this.belts = {};
      for (const owner of [human, fish]) {
        const initial = owner === human ? ["berry", "durian", "berry"] : ["berry", "bell", "durian"];
        if (levelNo >= 3) initial[2] = owner === fish ? "bamboo" : "bell";
        const rng = R.random((this.seed ^ (owner === fish ? 0xa9fe342 : 0xb16beef)) >>> 0);
        this.belts[owner] = {
          cards: [],
          bag: [],
          rng,
          next: level.interval + (owner === fish ? 1.3 : 0),
          discardAt: 0,
          actAt: 0,
          pingAt: 0,
          index: 0,
        };
        for (const kind of initial) this.addCard(owner, kind);
      }
    }
    effect(type, meta = {}) {
      this.emit({ type, t: this.t, ...meta });
    }
    start() {
      if (this.phase !== "ready") return false;
      this.phase = "running";
      this.effect("wave", { wave: 1 });
      return true;
    }
    pause() {
      if (this.phase === "running" || this.phase === "ready") {
        this.beforePause = this.phase;
        this.phase = "paused";
      }
    }
    resume() {
      if (this.phase === "paused") this.phase = this.beforePause;
    }
    addCard(owner, kind) {
      const b = this.belts[owner];
      if (b.cards.length >= SLOTS) return;
      const card = { id: (owner === human ? "H" : "F") + ++b.index, kind };
      b.cards.push(card);
      this.effect("card", { owner, kind });
    }
    feed(owner) {
      const b = this.belts[owner];
      if (this.t < b.next || b.cards.length >= SLOTS) return;
      if (!b.bag.length) {
        // Shuffle small packets, preserving a supply of reliable damage cards.
        const d = R.decks[this.level.deck];
        for (let i = 0; i < d.length; i += 4) b.bag.push(...R.shuffled(d.slice(i, i + 4), b.rng));
      }
      const kind = b.bag.shift();
      this.addCard(owner, kind);
      b.next = this.t + this.level.interval;
    }
    linkedAt(row, col, owner) {
      return this.plants.some(
        (p) => p.hp > 0 && p.owner !== owner && Math.abs(p.row - row) + Math.abs(p.col - col) === 1
      );
    }
    relink() {
      for (const p of this.plants) p.linked = this.linkedAt(p.row, p.col, p.owner);
    }
    charge(n) {
      if (this.burstEnd > this.t || this.energy >= 100) return;
      this.energy = Math.min(100, this.energy + n);
      if (this.energy >= 100) this.effect("charged");
    }
    act(owner, a) {
      if (owner !== human && owner !== fish) return fail("bad_player");
      if (!a || typeof a !== "object" || Array.isArray(a)) return fail("bad_request");
      if (a.round !== this.round) return fail("stale_round");
      const ready = this.phase === "ready";
      if (this.phase !== "running" && !ready) return fail("not_running");
      if (ready && owner === fish) return fail("awaiting_player");
      const b = this.belts[owner];
      const { row, col, type, cardId } = a;
      if (type === "burst") {
        if (owner !== human) return fail("not_allowed");
        if (this.energy < 100 || ready) return fail("not_charged");
        this.burstEnd = this.t + 8;
        this.energy = 0;
        this.bursts++;
        for (const p of this.plants) {
          p.hp = Math.min(p.maxHp, p.hp + 75);
          p.cool = 0;
        }
        for (const z of this.enemies) this.push(z, 0.85);
        this.effect("burst");
        return { ok: true, code: "burst" };
      }
      if (type === "ping") {
        if (!valid(row, col)) return fail("out_of_bounds");
        if (this.t < b.pingAt) return fail("cooldown");
        b.pingAt = this.t + 1.8;
        this.signal = { owner, row, col, until: this.t + 6 };
        this.effect("ping", { owner, row, col });
        return { ok: true, code: "pinged" };
      }
      if (!["plant", "discard", "remove"].includes(type)) return fail("unknown_action");
      if (this.t < b.actAt) return fail("cooldown");
      if (type === "remove") {
        if (!valid(row, col)) return fail("out_of_bounds");
        const p = this.plants.find((v) => v.row === row && v.col === col && v.hp > 0);
        if (!p) return fail("empty_cell");
        if (p.owner !== owner) return fail("not_owner");
        if (a.plantId !== p.id) return fail("stale_plant");
        this.plants.splice(this.plants.indexOf(p), 1);
        this.relink();
        this.effect("uproot", { row, col, kind: p.kind, owner });
        b.actAt = this.t + (owner === fish ? 0.42 : 0);
        return { ok: true, code: "removed", plantId: p.id };
      }
      const slot = b.cards.findIndex((c) => c.id === cardId);
      if (slot < 0) return fail("no_such_card");
      const kind = b.cards[slot].kind,
        rule = plants[kind];
      if (type === "discard") {
        if (ready) return fail("awaiting_player");
        if (this.t < b.discardAt) return fail("discard_cooldown");
        b.cards.splice(slot, 1);
        b.discardAt = this.t + 5;
        b.next = Math.min(b.next, this.t + 1.25);
        this.effect("discard", { owner, kind });
        return { ok: true, code: "discarded", cardId };
      }
      if (!valid(row, col)) return fail("out_of_bounds");
      if (!rule.instant && this.plants.some((p) => p.row === row && p.col === col && p.hp > 0))
        return fail("occupied");
      if (
        !rule.instant &&
        this.enemies.some((z) => z.row === row && z.hp > 0 && Math.abs(z.x - col) < 0.42)
      )
        return fail("blocked");
      if (ready) this.start();
      b.cards.splice(slot, 1);
      b.actAt = this.t + (owner === fish ? 0.42 : 0);
      this.stats[owner].played++;
      let plantId = null;
      if (rule.instant) {
        this.effect(kind, { row, col, owner });
        for (const z of this.enemies) {
          if (z.hp <= 0) continue;
          if (kind === "dragon" && Math.abs(z.row - row) <= 1 && Math.abs(z.x - col) <= 1.5) {
            this.damage(z, rule.damage, owner, kind);
          }
          if (kind === "wind" && z.row === row) {
            this.damage(z, rule.damage, owner, kind);
            this.push(z, 2.6);
          }
        }
        this.clean();
      } else {
        plantId = "P" + ++this.seq;
        const p = {
          id: plantId,
          owner,
          kind,
          row,
          col,
          hp: rule.hp,
          maxHp: rule.hp,
          cool: 0.18,
          linked: false,
          born: this.t,
          lastFire: -9,
          hitAt: -9,
        };
        this.plants.push(p);
        this.relink();
        if (p.linked) this.stats[owner].linked++;
        this.charge(p.linked ? 8 : 3);
        this.effect("plant", { owner, kind, row, col, linked: p.linked });
      }
      if (this.signal && this.signal.owner !== owner && this.signal.row === row) this.signal = null;
      return { ok: true, code: rule.instant ? "cast" : "planted", cardId, plantId, row, col };
    }
    push(z, amount) {
      if (z.hp <= 0) return;
      z.push = Math.min(8.75 - z.x, z.push + amount * (enemies[z.kind].weight || 1));
      z.push = Math.max(0, z.push);
      z.bite = Math.max(z.bite, 0.55);
    }
    spawn(kind, row, x = 8.75, summoned = false) {
      const data = enemies[kind];
      const hp = Math.round(data.hp * (data.boss ? 1 : this.level.hp));
      const z = {
        id: "Z" + ++this.seq,
        kind,
        row,
        x,
        hp,
        maxHp: hp,
        baseSpeed: data.speed * this.level.speed,
        speed: 0,
        slowUntil: 0,
        boosted: false,
        born: this.t,
        hitAt: -9,
        lastBite: -9,
        bite: 0.32,
        cast: kind === "doctor" ? 2.3 : kind === "king" ? 6 : 4,
        summons: 0,
        push: 0,
        summoned,
      };
      this.enemies.push(z);
      this.effect("spawn", { kind, row, x, summoned });
      return z;
    }
    damage(z, amount, owner, kind) {
      if (z.hp <= 0) return;
      this.stats[owner].damage += Math.min(z.hp, amount);
      z.hp = Math.max(0, z.hp - amount);
      z.hitAt = this.t;
      if (kind === "bell") z.slowUntil = this.t + 2.6;
      this.effect("hit", { row: z.row, x: z.x, kind, amount, owner });
      if (z.hp <= 0) {
        this.stats[owner].kills++;
        this.charge(5);
        this.effect("vanish", { row: z.row, x: z.x, kind: z.kind, owner });
      }
    }
    hurt(p, damage) {
      if (p.hp <= 0) return;
      p.hp = Math.max(0, p.hp - damage);
      p.hitAt = this.t;
      this.effect("hurt", { row: p.row, col: p.col, damage });
      if (p.hp <= 0) {
        this.stats[p.owner].lost++;
        this.effect("uproot", { row: p.row, col: p.col, kind: p.kind, owner: p.owner });
      }
    }
    attackPlants() {
      for (const p of this.plants) {
        const data = plants[p.kind];
        if (!data.period || p.hp <= 0) continue;
        const rate = (p.linked ? 1.3 : 1) * (this.burstEnd > this.t ? 2 : 1);
        p.cool -= STEP * rate;
        if (p.cool > 0) continue;
        if (p.kind === "peach") {
          let restore = 0;
          for (const q of this.plants) {
            if (q === p || q.hp <= 0 || q.hp >= q.maxHp || !near(p, q)) continue;
            const heal = Math.min(data.heal, q.maxHp - q.hp);
            q.hp += heal;
            restore += heal;
            this.effect("heal", { row: q.row, col: q.col, amount: heal });
          }
          if (!restore) continue;
          this.stats[p.owner].heals += restore;
        } else {
          let target;
          for (const z of this.enemies) {
            if (
              z.hp > 0 &&
              z.row === p.row &&
              z.x >= p.col - 0.08 &&
              z.x <= 8.8 &&
              (!target || z.x < target.x)
            )
              target = z;
          }
          if (!target) continue;
          if (p.kind === "bamboo") this.lightning(p, target);
          else {
            this.shots.push({
              kind: p.kind,
              owner: p.owner,
              x: p.col + 0.15,
              row: p.row,
              hit: [],
              speed: p.kind === "orchid" ? 6.8 : 5.9,
            });
            this.effect("shot", { kind: p.kind, row: p.row, col: p.col });
          }
        }
        p.lastFire = this.t;
        p.cool = data.period;
      }
    }
    lightning(p, target) {
      const points = [{ row: p.row, x: p.col }];
      const seen = new Set();
      while (target && seen.size < 4) {
        this.damage(target, plants.bamboo.damage, p.owner, "bamboo");
        points.push({ row: target.row, x: target.x });
        seen.add(target.id);
        let best,
          bestD = 2.28;
        for (const z of this.enemies) {
          if (z.hp <= 0 || seen.has(z.id)) continue;
          const d = Math.hypot(z.x - target.x, z.row - target.row);
          if (d < bestD) {
            best = z;
            bestD = d;
          }
        }
        target = best;
      }
      this.effect("bolt", { points });
    }
    moveShots() {
      for (const s of this.shots) {
        const before = s.x;
        s.x += s.speed * STEP;
        const hits = this.enemies
          .filter(
            (z) =>
              z.hp > 0 &&
              s.row === z.row &&
              z.x >= before - 0.32 &&
              z.x <= s.x + 0.29 &&
              !s.hit.includes(z.id)
          )
          .sort((a, b) => a.x - b.x);
        for (const z of hits) {
          this.damage(z, plants[s.kind].damage, s.owner, s.kind);
          s.hit.push(z.id);
          if (s.kind !== "orchid") {
            s.dead = true;
            break;
          }
        }
      }
      this.shots = this.shots.filter((s) => !s.dead && s.x < 9.3);
    }
    specials(z) {
      z.cast -= STEP;
      if (z.cast > 0) return;
      switch (z.kind) {
        case "mage":
          if (z.summons >= 2) return;
          this.spawn("farm", z.row, Math.min(8.8, z.x + 0.46), true);
          z.summons++;
          z.cast = 4;
          break;
        case "king":
          if (z.summons >= 3) return;
          for (const dir of [-1, 1]) {
            const r = (z.row + dir * ((z.summons % 2) + 1) + ROWS) % ROWS;
            this.spawn(z.summons === 1 ? "knight" : "skate", r, Math.min(8.75, z.x + 1.1), true);
          }
          z.summons++;
          z.cast = 6;
          break;
        case "doctor": {
          let target;
          for (const p of this.plants) {
            if (
              p.hp > 0 &&
              p.row === z.row &&
              z.x - p.col > 0.6 &&
              z.x - p.col <= 3 &&
              (!target || p.col > target.col)
            )
              target = p;
          }
          if (!target) return;
          this.hurt(target, 56);
          this.effect("acid", { row: z.row, x: z.x, col: target.col });
          z.cast = 3;
          break;
        }
        default:
          return;
      }
      z.lastBite = this.t;
    }
    moveEnemies() {
      const drums = this.enemies.filter((z) => z.kind === "drum" && z.hp > 0);
      // Newly summoned units start moving next tick.
      const count = this.enemies.length;
      for (let i = 0; i < count; i++) {
        const z = this.enemies[i];
        if (z.hp <= 0) continue;
        const data = enemies[z.kind];
        z.boosted = drums.some(
          (d) => d !== z && d.hp > 0 && Math.abs(z.row - d.row) <= 1 && Math.abs(z.x - d.x) <= 2.6
        );
        const slow = z.slowUntil > this.t ? (data.boss ? 0.79 : 0.52) : 1;
        z.speed = z.baseSpeed * slow * (z.boosted ? 1.42 : 1);
        if (z.push > 0.001) {
          const shift = Math.min(z.push, STEP * 7.8);
          z.x += shift;
          z.push -= shift;
          z.speed = -shift / STEP;
          continue;
        }
        this.specials(z);
        let block;
        for (const p of this.plants) {
          if (
            p.hp > 0 &&
            p.row === z.row &&
            z.x - p.col >= -0.04 &&
            z.x - p.col <= 0.58 &&
            (!block || p.col > block.col)
          )
            block = p;
        }
        if (block) {
          z.speed = 0;
          z.bite -= STEP;
          if (z.bite <= 0) {
            this.hurt(block, data.damage);
            if (block.kind === "durian") this.damage(z, block.linked ? 25 : 19, block.owner, block.kind);
            z.bite = data.period;
            z.lastBite = this.t;
          }
        } else {
          z.x -= z.speed * STEP;
          z.bite = Math.min(0.32, z.bite);
        }
        if (z.x < -0.77 && z.hp > 0) {
          z.hp = 0;
          this.hearts = Math.max(0, this.hearts - (data.boss ? 3 : 1));
          this.effect("breach", { row: z.row, kind: z.kind, amount: data.boss ? 3 : 1 });
          if (!this.hearts) return;
        }
      }
    }
    clean() {
      this.enemies = this.enemies.filter((z) => z.hp > 0);
      if (this.plants.some((p) => p.hp <= 0)) {
        this.plants = this.plants.filter((p) => p.hp > 0);
        this.relink();
      }
    }
    step() {
      if (this.phase !== "running") return;
      this.t = ++this.tick * STEP;
      if (this.signal && this.t >= this.signal.until) this.signal = null;
      this.feed(human);
      this.feed(fish);
      while (this.cursor < this.events.length && this.events[this.cursor].at <= this.t) {
        const event = this.events[this.cursor++];
        if (this.wave !== event.wave) {
          this.wave = event.wave;
          this.effect("wave", { wave: this.wave });
        }
        this.spawn(event.kind, event.row);
      }
      this.attackPlants();
      this.moveShots();
      this.moveEnemies();
      this.clean();
      if (!this.hearts) this.phase = "lost";
      else if (this.cursor === this.events.length && !this.enemies.length) this.phase = "won";
      if (this.phase !== "running") this.effect("end", { phase: this.phase });
    }
    upcoming(seconds = 7) {
      const result = [];
      for (let i = this.cursor; i < this.events.length; i++) {
        const e = this.events[i];
        if (e.at - this.t > seconds) break;
        result.push({ in: round2(e.at - this.t), kind: e.kind, row: e.row, wave: e.wave });
      }
      return result;
    }
    snapshot() {
      const belts = {};
      for (const [owner, b] of Object.entries(this.belts)) {
        belts[owner] = {
          cards: b.cards.map((c) => ({ ...c })),
          nextIn: round2(Math.max(0, b.next - this.t)),
          full: b.cards.length === SLOTS,
          actIn: round2(Math.max(0, b.actAt - this.t)),
          discardIn: round2(Math.max(0, b.discardAt - this.t)),
          pingIn: round2(Math.max(0, b.pingAt - this.t)),
        };
      }
      return {
        version: 1,
        phase: this.phase,
        round: this.round,
        tick: this.tick,
        time: round2(this.t),
        level: this.levelNo,
        wave: this.wave,
        waves: this.level.waves.length,
        hearts: this.hearts,
        energy: this.energy,
        burstLeft: round2(Math.max(0, this.burstEnd - this.t)),
        rows: ROWS,
        cols: COLS,
        slots: SLOTS,
        belts,
        signal: this.signal ? { ...this.signal } : null,
        plants: this.plants.map(({ id, kind, owner, row, col, hp, maxHp, linked, cool }) => ({
          id,
          kind,
          owner,
          row,
          col,
          hp,
          maxHp,
          linked,
          cool: round2(Math.max(0, cool)),
        })),
        enemies: this.enemies.map(({ id, kind, row, x, hp, maxHp, speed, slowUntil, boosted }) => ({
          id,
          kind,
          row,
          x: round2(x),
          hp,
          maxHp,
          speed: round2(speed),
          slowed: slowUntil > this.t,
          boosted,
        })),
        incoming: this.upcoming(),
        remaining: this.events.length - this.cursor,
        stats: { human: { ...this.stats.human }, fish: { ...this.stats.fish } },
      };
    }
  }
  return { Match, valid };
});
