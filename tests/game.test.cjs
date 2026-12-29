"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Match } = require("../src/engine.js");
const { FishSeat } = require("../src/connection.js");
const { decide } = require("../src/partner.js");
const R = require("../src/rules.js");
const sim = () => new Match(1, { round: "round1" });
function run(g, n) {
  for (let i = 0; i < n; i++) g.step();
}
function move(g, owner, cardId, row, col) {
  return g.act(owner, { type: "plant", round: g.round, cardId, row, col });
}
const play = (g) => move(g, "human", "H1", 2, 0);
function scenario() {
  const g = sim();
  g.events = [{ at: 1000, kind: "farm", row: 2, wave: 1 }];
  g.start();
  return g;
}
function put(g, kind, row, col, owner = "human") {
  const b = g.belts[owner];
  b.cards = [];
  g.addCard(owner, kind);
  const r = move(g, owner, b.cards[0].id, row, col);
  assert.equal(r.ok, true, JSON.stringify(r));
  return g.plants.find((p) => p.id === r.plantId);
}

test("time and incoming waves wait for the first valid human plant", () => {
  const g = sim();
  run(g, 400);
  assert.equal(g.t, 0);
  assert.equal(g.phase, "ready");
  assert.equal(g.upcoming()[0].row, 2);
  assert.equal(move(g, "fish", "F1", 0, 0).code, "awaiting_player");
  assert.equal(move(g, "human", "H1", -1, 4).code, "out_of_bounds");
  assert.equal(g.phase, "ready");
  assert(play(g).ok);
  run(g, 97);
  assert.equal(g.enemies.length, 1);
  assert.equal(g.phase, "running");
});

test("independent conveyors stop at five, resume on use and never change the other hand", () => {
  const g = scenario();
  run(g, 540);
  assert.equal(g.belts.human.cards.length, 5);
  assert.equal(g.belts.fish.cards.length, 5);
  const fish = g.snapshot().belts.fish;
  assert(play(g).ok);
  assert.equal(g.belts.human.cards.length, 4);
  assert.deepEqual(g.snapshot().belts.fish, fish);
  run(g, 1);
  assert.equal(g.belts.human.cards.length, 5);
  assert.equal(g.belts.human.cards.at(-1).id, "H6");
});

test("drawing cards from the human belt cannot reshuffle the AI belt", () => {
  const g1 = scenario(),
    g2 = scenario();
  for (let i = 0; i < 50; i++) {
    g1.belts.human.cards.shift();
    g1.belts.fish.cards.shift();
    g2.belts.fish.cards.shift();
    run(g1, 160);
    run(g2, 160);
    assert.deepEqual(g1.belts.fish.cards, g2.belts.fish.cards);
  }
});

test("invalid moves neither spend a card nor change HP", () => {
  const g = sim();
  play(g);
  const before = g.snapshot();
  for (const [id, r, c, reason] of [
    ["H2", 0, 1, "no_such_card"],
    ["F1", 2, 0, "occupied"],
    ["F1", 1.7, 2, "out_of_bounds"],
    ["F1", 0, 8, "out_of_bounds"],
    ["F1", 5, 0, "out_of_bounds"],
    ["F1", 1, "3", "out_of_bounds"],
  ])
    assert.equal(move(g, "fish", id, r, c).code, reason);
  assert.deepEqual(g.snapshot(), before);
  g.spawn("farm", 3, 3.2);
  assert.equal(move(g, "fish", "F1", 3, 3).code, "blocked");
});

test("grid adjacency gives a reciprocal link which disappears after authorized removal", () => {
  const g = sim();
  play(g);
  assert.equal(move(g, "fish", "F1", 2, 1).ok, true);
  assert(g.plants.every((p) => p.linked));
  assert.equal(g.energy, 11);
  const a = { type: "remove", row: 2, col: 1, plantId: "P2", round: g.round };
  assert.equal(g.act("human", a).code, "not_owner");
  run(g, 15);
  assert.equal(g.act("fish", { ...a, plantId: "P8" }).code, "stale_plant");
  assert(g.act("fish", a).ok);
  assert.equal(g.plants[0].linked, false);
});

test("pause freezes the simulation even during a fight", () => {
  const g = sim();
  play(g);
  run(g, 160);
  g.pause();
  const before = g.snapshot();
  run(g, 900);
  assert.equal(move(g, "fish", "F1", 4, 4).code, "not_running");
  assert.deepEqual(g.snapshot(), before);
  g.resume();
  run(g, 1);
  assert.equal(g.tick, 161);
});

test("snapshots do not leak mutable objects or future random draws", () => {
  const g = sim();
  play(g);
  g.act("human", { type: "ping", row: 1, col: 3, round: g.round });
  const before = g.snapshot(),
    s = g.snapshot();
  s.plants[0].hp = 0;
  s.belts.fish.cards.pop();
  s.stats.human.kills = 1;
  s.incoming[0].kind = "king";
  s.signal.row = 0;
  assert.deepEqual(g.snapshot(), before);
  assert(!("bag" in s.belts.fish));
});

test("support signals bias the fish policy and expire", () => {
  const g = scenario();
  assert(g.act("human", { type: "ping", round: g.round, row: 1, col: 1 }).ok);
  assert.equal(decide(g.snapshot()).row, 1);
  assert.equal(g.act("human", { type: "ping", round: g.round, row: 2, col: 2 }).code, "cooldown");
  run(g, 185);
  assert.equal(g.signal, null);
});
test("discard has a per-player cooldown", () => {
  const g = scenario();
  const discard = (owner, id) => g.act(owner, { type: "discard", round: g.round, cardId: id });
  assert(discard("fish", "F1").ok);
  assert.equal(discard("fish", "F2").code, "discard_cooldown");
  assert(discard("human", "H1").ok);
  run(g, 151);
  assert(discard("fish", "F2").ok);
});

test("dragon fruit can target a friendly occupied tile without friendly fire", () => {
  const g = scenario();
  const shield = put(g, "durian", 2, 5);
  const a = g.spawn("farm", 1, 6.1),
    b = g.spawn("farm", 3, 4.1),
    c = g.spawn("farm", 4, 5);
  put(g, "dragon", 2, 5);
  assert.equal(a.hp, 0);
  assert.equal(b.hp, 0);
  assert(c.hp > 0);
  assert.equal(shield.hp, shield.maxHp);
  assert.equal(g.stats.human.kills, 2);
  assert.equal(g.plants.length, 1);
});
test("wind pushes only one lane and heavy enemies resist it", () => {
  const g = scenario();
  const a = g.spawn("farm", 0, 2),
    b = g.spawn("giant", 0, 2),
    c = g.spawn("farm", 1, 2);
  put(g, "wind", 0, 0);
  run(g, 11);
  assert(a.x > 4.5 && b.x > 2.8 && b.x < 3.2 && c.x < 2);
});
test("ice slows and a burning spear pierces two targets only once", () => {
  const g = scenario();
  put(g, "bell", 0, 0);
  put(g, "orchid", 1, 0);
  const ice = g.spawn("farm", 0, 3),
    a = g.spawn("farm", 1, 3),
    b = g.spawn("farm", 1, 5);
  run(g, 39);
  assert(ice.slowUntil > g.t && ice.speed < ice.baseSpeed);
  assert.equal(a.maxHp - a.hp, R.plants.orchid.damage);
  assert.equal(b.maxHp - b.hp, R.plants.orchid.damage);
});
test("lightning jumps across lanes up to four enemies", () => {
  const g = scenario();
  put(g, "bamboo", 2, 0);
  for (const row of [2, 1, 0, 3, 4]) g.spawn("farm", row, 6);
  run(g, 8);
  const hits = g.enemies.filter((z) => z.hp < z.maxHp);
  assert(hits.length >= 3 && hits.length <= 4);
  assert(hits.some((z) => z.row !== 2));
});
test("durian reflects damage and peach heals nearby plants", () => {
  const g = scenario();
  const d = put(g, "durian", 1, 3);
  const z = g.spawn("farm", 1, 3.55);
  run(g, 11);
  assert(d.hp < d.maxHp);
  assert(z.hp < z.maxHp);
  const before = d.hp;
  put(g, "peach", 1, 2);
  run(g, 7);
  assert(d.hp > before);
  assert(g.stats.human.heals > 0);
});
test("a full burst heals, pushes and consumes energy, and belongs to the human", () => {
  const g = scenario();
  const p = put(g, "berry", 2, 1);
  p.hp = 50;
  const z = g.spawn("farm", 2, 5);
  const a = { type: "burst", round: g.round };
  assert.equal(g.act("human", a).code, "not_charged");
  g.charge(100);
  assert.equal(g.act("fish", a).code, "not_allowed");
  assert(g.act("human", a).ok);
  assert(z.push > 0);
  assert.equal(p.hp, 125);
  assert.equal(g.energy, 0);
  assert.equal(g.burstEnd, 8);
  g.charge(50);
  assert.equal(g.energy, 0);
});

test("drummer boosts nearby allies, mage summons twice, doctor attacks at range", () => {
  const g = scenario();
  const z = g.spawn("farm", 0, 7);
  g.spawn("drum", 1, 7);
  g.spawn("mage", 3, 8.5);
  const p = put(g, "durian", 4, 3);
  g.spawn("doctor", 4, 5.9);
  run(g, 1);
  assert(z.boosted && z.speed > z.baseSpeed);
  run(g, 73);
  assert(p.hp < p.maxHp);
  run(g, 300);
  assert.equal(g.enemies.filter((z) => z.summoned).length, 2);
});
test("the clock king breaching ends the game even at full health", () => {
  const g = scenario();
  g.spawn("king", 2, -0.769);
  g.step();
  assert.equal(g.hearts, 0);
  assert.equal(g.phase, "lost");
});

test("control lease, forced local mode, external-only mode and fallback", () => {
  let now = 1;
  const g = sim(),
    seat = new FishSeat(
      () => g,
      "auto",
      () => now
    );
  assert(seat.builtin);
  assert(seat.claim("http").ok);
  assert(!seat.builtin);
  assert.equal(seat.claim("js").code, "seat_busy");
  now += 10001;
  assert(seat.builtin);
  seat.setMode("remote");
  assert.equal(seat.info().active, "waiting");
  assert(!seat.builtin);
  assert(seat.claim().ok);
  seat.setMode("local");
  assert.equal(seat.claim().code, "external_disabled");
  assert(seat.builtin);
});
test("browser control API forbids player inventory, stale rounds, double spend and changing an id", () => {
  let g = sim();
  const api = new FishSeat(() => g).publicAPI();
  play(g);
  const a = { id: "fish-a", type: "plant", cardId: "F1", round: g.round, row: 3, col: 0 };
  assert.equal(api.act(a).code, "not_controller");
  assert(api.claim().ok);
  assert.equal(api.act({ ...a, owner: "human" }).code, "not_allowed");
  assert.equal(api.act({ ...a, id: "x", cardId: "H2" }).code, "no_such_card");
  assert.equal(api.act({ ...a, id: null }).code, "bad_id");
  assert.equal(api.act({ ...a, type: "burst" }).code, "unknown_action");
  assert(api.act(a).ok);
  assert(api.act(a).replayed);
  assert.equal(api.act({ ...a, row: 0 }).code, "id_conflict");
  assert.equal(g.stats.fish.played, 1);
  g = new Match(1, { round: "new" });
  play(g);
  assert.equal(api.act(a).code, "stale_round");
  assert(api.act({ ...a, round: "new" }).ok);
  assert(api.release().ok);
  assert.equal(api.info().active, "builtin");
});
test("API handles menu, malformed values and pause without leaking game internals", () => {
  const seat = new FishSeat(() => null),
    api = seat.publicAPI();
  assert.equal(api.state().phase, "home");
  assert.equal(api.act(null).code, "bad_request");
  assert(api.claim().ok);
  assert.equal(api.act({}).code, "no_match");
  assert(Object.isFrozen(api));
});

for (let n = 1; n <= R.levels.length; n++) {
  test("stage " + n + " is winnable through ordinary player actions and also has a failure path", () => {
    const g = new Match(n),
      empty = new Match(n);
    empty.start();
    run(empty, 5400);
    assert.equal(empty.phase, "lost");
    assert(move(g, "human", "H1", g.level.starts[0][0], 0).ok);
    for (let frame = 0; frame < 8100 && g.phase === "running"; frame++) {
      for (const owner of ["human", "fish"]) {
        const period = owner === "human" ? 74 : 69;
        if (frame % period !== (owner === "human" ? 30 : 50)) continue;
        const a = decide(g.snapshot(), owner);
        if (a) assert.equal(g.act(owner, a).ok, true);
      }
      if (g.energy === 100) assert(g.act("human", { type: "burst", round: g.round }).ok);
      g.step();
      assert(g.enemies.every((z) => Number.isFinite(z.x) && z.hp > 0));
      assert(g.belts.human.cards.length <= 5 && g.belts.fish.cards.length <= 5);
      assert.equal(g.plants.length, new Set(g.plants.map((p) => p.row * 8 + p.col)).size);
    }
    assert.equal(g.phase, "won");
    assert(g.stats.fish.played > 5 && g.stats.human.played > 5);
    assert.equal(g.enemies.length, 0);
    assert.equal(g.cursor, g.events.length);
    assert.equal(g.wave, g.level.waves.length);
    if (n === 6) assert(g.events.some((e) => e.kind === "king" && e.row === 2));
  });
}
