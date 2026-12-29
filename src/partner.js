/* A small, replaceable teammate. It sees the same snapshot as an external bot.
 * Feeding it the public view keeps it honest about hidden cards and future waves. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./rules.js"));
  else root.GardenPartner = factory(root.GardenRules);
})(globalThis, function (R) {
  "use strict";
  function decide(s, owner = "fish") {
    if (s.phase !== "running") return null;
    const b = s.belts[owner];
    if (!b.cards.length || b.actIn > 0) return null;
    const lanes = Array.from({ length: s.rows }, (_, r) => {
      const units = s.plants.filter((p) => p.row === r);
      const foes = s.enemies.filter((z) => z.row === r);
      const soon = s.incoming.filter((e) => e.row === r);
      let threat = 0,
        fire = 0;
      for (const z of foes)
        threat +=
          Math.min(6, z.hp / 155) * (1 + Math.max(0, 6 - z.x) * 0.25) * (z.kind === "skate" ? 1.5 : 1);
      for (const e of soon) threat += Math.min(4, R.enemies[e.kind].hp / 165) * (1 - e.in / 10);
      for (const p of units) {
        const d = R.plants[p.kind];
        if (d.damage) fire += (d.damage / d.period / 24) * (p.linked ? 1.3 : 1);
      }
      const weak = !fire ? 16 : 0;
      const urgent = foes.some((z) => z.x < 2.6) ? 16 : 0;
      const ping = s.signal && s.signal.owner !== owner && s.signal.row === r ? 28 : 0;
      const bias = owner === "fish" ? r * 0.47 : (4 - r) * 0.47;
      const base = weak + ping + urgent + Math.min(threat * 4.3, 32) - fire * 6 + bias;
      return {
        units,
        foes,
        soon,
        fire,
        threat,
        base,
        ping,
        r,
        shield: units.some((p) => p.kind === "durian"),
      };
    });

    let best = null,
      score = -Infinity;
    function offer(card, row, col, value) {
      if (value <= score) return;
      score = value;
      best = { round: s.round, type: "plant", cardId: card.id, row, col };
    }
    const done = new Set();
    for (const card of b.cards) {
      const k = card.kind;
      if (done.has(k)) continue;
      done.add(k);
      for (const lane of lanes) {
        const { r, foes, units, base, fire, shield, threat } = lane;
        if (k === "wind") {
          const danger = foes.filter((z) => z.x < 4.7);
          if (danger.length || foes.length >= 4)
            offer(card, r, 4, 5 + 7 * foes.length + danger.reduce((n, z) => n + 6 * (5 - z.x), 0));
          continue;
        }
        for (let c = 0; c < s.cols; c++) {
          if (k === "dragon") {
            const targets = s.enemies.filter((z) => Math.abs(z.row - r) <= 1 && Math.abs(z.x - c) <= 1.5);
            const power = targets.reduce((n, z) => n + Math.min(350, z.hp) + (z.x < 2.4 ? 380 : 0), 0);
            if (power >= 290 || (power > 110 && b.full)) offer(card, r, c, power / 13 - 2);
            continue;
          }
          if (units.some((p) => p.col === c) || foes.some((z) => Math.abs(z.x - c) < 0.47)) continue;
          const friend = s.plants.some(
            (p) => p.owner !== owner && Math.abs(p.row - r) + Math.abs(p.col - c) === 1
          );
          const indicated = lane.ping && s.signal.col === c ? 7 : 0;
          const close = foes.length ? Math.min(...foes.map((z) => z.x)) : 8.5;
          const link = (friend ? 4.5 : 0) + indicated;
          if (k === "durian") {
            const target = Math.min(5, Math.floor(close - 0.52));
            if (target < 0 || c > target) continue;
            offer(
              card,
              r,
              c,
              (threat ? 9 + Math.min(16, threat * 4) : 0) +
                (fire ? 3 : 0) +
                lane.ping +
                link -
                5 * Math.abs(c - target) -
                (shield ? 19 : 0) +
                (close < 3.5 ? 19 : 0)
            );
          } else if (k === "peach") {
            const affected = s.plants.filter((p) => Math.abs(p.row - r) <= 1 && Math.abs(p.col - c) <= 1);
            if (c > 5 || c >= close || !affected.length) continue;
            const restorations = affected.reduce(
              (n, p) =>
                n +
                (p.kind === "durian" ? 5 : 1) +
                (p.hp < p.maxHp ? 6 : 0) -
                (p.kind === "peach" ? 10 : 0),
              0
            );
            offer(card, r, c, restorations + link + lane.ping - Math.abs(4 - c));
          } else {
            if (c >= close - 0.13 || c > 4) continue;
            const chilling = k === "bell" && units.some((p) => p.kind === "bell");
            const slow = k === "bell" ? (fire && !chilling ? 1 : -5) : 0;
            const scale = k === "bamboo" || k === "orchid" ? 1.5 : 0;
            const offset = owner === "fish" ? 1 : 0;
            const dist = Math.abs(c - (k === "bell" ? 2 : offset));
            offer(
              card,
              r,
              c,
              base + link + scale + slow + 3 - dist * 1.9 - (chilling ? 6 : 0) - (c > 2 ? 3 : 0)
            );
          }
        }
      }
    }
    // Holding a wind card for an emergency beats spending it on an empty row.
    if (best && (score > 0 || b.full || s.remaining === 0)) return best;
    if (b.full && !b.discardIn) return { round: s.round, type: "discard", cardId: b.cards[0].id };
    return null;
  }
  return { decide };
});
