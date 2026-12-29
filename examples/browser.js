/* Optional in-page adapter. Load in the SAME page as the game using your
 * trusted browser integration. Loading this file alone never claims the seat.
 *
 * const stop = startGardenFish(async world => myAgent.decide(world));
 * stop();  // give the seat back
 */
(function (root) {
  "use strict";
  function startGardenFish(decide, { interval = 600, report = console.log } = {}) {
    if (typeof decide !== "function") throw new TypeError("Expected a function");
    const api = root.GardenDuo;
    if (!api || api.version !== 1) throw new Error("Open the game page first");
    if (root.stopGardenFish) root.stopGardenFish();
    const ticket = api.claim();
    if (!ticket.ok) throw new Error(ticket.code);
    let closed = false,
      tickTimer,
      heartbeat,
      nonce = 0;
    const prefix = Date.now().toString(36) + "-";
    function stop() {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      clearTimeout(tickTimer);
      api.release();
      if (root.stopGardenFish === stop) delete root.stopGardenFish;
    }
    root.stopGardenFish = stop;
    heartbeat = setInterval(() => {
      const reply = api.claim();
      if (!reply.ok) {
        stop();
        report(reply);
      }
    }, 3000);
    async function tick() {
      if (closed) return;
      try {
        const s = api.state();
        if (s.phase === "running" && s.control.active === "js" && s.belts.fish.actIn <= 0) {
          const move = await decide(s);
          if (!closed && move && typeof move === "object") {
            // Keep the observed round even when thinking took several seconds.
            const a = { ...move, round: s.round, id: move.id || prefix + ++nonce };
            report(api.act(a));
          }
        }
      } catch (err) {
        stop();
        report({ ok: false, code: "policy_error", message: String(err) });
      }
      if (!closed) tickTimer = setTimeout(tick, Math.max(150, interval));
    }
    tick();
    return stop;
  }
  root.startGardenFish = startGardenFish;
})(window);
