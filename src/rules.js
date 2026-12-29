/* Game data shared by the browser, the AI and the headless simulator. */
(function (root, factory) {
  const rules = factory();
  if (typeof module === "object" && module.exports) module.exports = rules;
  else root.GardenRules = rules;
})(globalThis, function () {
  "use strict";
  const ROWS = 5,
    COLS = 8,
    SLOTS = 5,
    STEP = 1 / 30;
  const plants = {
    berry: {
      name: "草莓弩手",
      tag: "速射",
      hp: 160,
      damage: 27,
      period: 1.04,
      color: "#ed5546",
      desc: "向右发射莓刺，持续打击本行最前方的僵尸。适合种在后排。",
    },
    durian: {
      name: "榴莲卫士",
      tag: "反伤",
      hp: 950,
      reflect: 19,
      period: 0,
      color: "#679829",
      desc: "用硬壳拦路。每次被近战攻击，向攻击者反弹 19 点伤害。",
    },
    bell: {
      name: "冰铃兰",
      tag: "减速",
      hp: 145,
      damage: 19,
      period: 1.33,
      color: "#49aada",
      desc: "冰晶使命中的僵尸减速 48%，持续 2.6 秒。首领抗性更强。",
    },
    dragon: {
      name: "爆燃火龙果",
      short: "火龙果",
      tag: "爆破",
      hp: 0,
      damage: 680,
      instant: true,
      color: "#e35398",
      desc: "瞬发。炸开目标周围的 3×3 区域，不伤友方，可以直接放到已有植物上。",
    },
    bamboo: {
      name: "闪电竹",
      tag: "连锁",
      hp: 155,
      damage: 37,
      period: 1.78,
      color: "#d69c21",
      desc: "以本行为起点，向附近的敌人连续跳跃放电，最多命中 4 个目标。",
    },
    peach: {
      name: "蜜桃医师",
      short: "蜜桃",
      tag: "治疗",
      hp: 170,
      heal: 34,
      period: 2,
      color: "#d9828e",
      desc: "每 2 秒为周围 3×3 格内的其他植物恢复 34 点生命。放在盾后更安全。",
    },
    wind: {
      name: "风车花",
      tag: "击退",
      hp: 0,
      damage: 60,
      instant: true,
      color: "#42b896",
      desc: "瞬发。刮起一整行的旋风，造成伤害并将僵尸推回 2.6 格。重型敌人更难推动。",
    },
    orchid: {
      name: "焰心兰",
      tag: "穿透",
      hp: 190,
      damage: 42,
      period: 1.91,
      color: "#ef7818",
      desc: "掷出炽热的叶矛，贯穿本行前方的所有僵尸。适合应对密集尸潮。",
    },
  };
  const enemies = {
    farm: {
      name: "菜园僵尸",
      hp: 186,
      speed: 0.34,
      damage: 30,
      period: 0.95,
      scale: 0.97,
      desc: "从果园溜进来的普通僵尸。优先填补空行，别让它靠近小屋。",
    },
    skate: {
      name: "速滑僵尸",
      hp: 123,
      speed: 0.65,
      damage: 22,
      period: 0.73,
      scale: 0.95,
      desc: "踩着轮滑鞋飞奔。用冰铃兰减速，或在前方种榴莲拦截。",
    },
    knight: {
      name: "重甲僵尸",
      hp: 465,
      speed: 0.26,
      damage: 40,
      period: 1.05,
      scale: 1.04,
      weight: 0.62,
      desc: "行动缓慢，护甲厚实。用草莓持续输出，在前面补上盾。",
    },
    drum: {
      name: "战鼓僵尸",
      hp: 255,
      speed: 0.34,
      damage: 25,
      period: 0.9,
      scale: 1,
      desc: "战鼓使相邻三行、前后 2.6 格内的同伴加速 42%。用爆破打散队形。",
    },
    giant: {
      name: "伐木巨尸",
      hp: 805,
      speed: 0.232,
      damage: 120,
      period: 1.3,
      scale: 1.23,
      weight: 0.39,
      desc: "扛着巨木的重型僵尸。双排火力配合榴莲和蜜桃可以拖住它。",
    },
    mage: {
      name: "提灯僵尸",
      hp: 295,
      speed: 0.32,
      damage: 30,
      period: 0.9,
      scale: 1,
      desc: "每隔 4 秒召出一个菜园僵尸，最多召唤两次。尽快集中火力击破。",
    },
    doctor: {
      name: "药剂僵尸",
      hp: 286,
      speed: 0.305,
      damage: 35,
      period: 1,
      scale: 1.01,
      desc: "每 3 秒向前方最近的植物投掷药剂，射程 3 格。及时治疗或击退它。",
    },
    king: {
      name: "钟楼尸王",
      hp: 6200,
      speed: 0.185,
      damage: 165,
      period: 1.45,
      scale: 1.42,
      weight: 0.21,
      boss: true,
      desc: "每隔 6 秒召唤两名护卫，最多三次。能抵抗大部分减速和击退，闯入小屋就会直接落败。",
    },
  };

  // One character per spawn slot. A dot adds a rest. Wave breaks are fixed, so a
  // well defended garden gets a short breather and can see the next wave early.
  const symbols = {
    f: "farm",
    s: "skate",
    k: "knight",
    d: "drum",
    g: "giant",
    m: "mage",
    a: "doctor",
    K: "king",
  };
  const decks = {
    simple: [
      "berry",
      "berry",
      "durian",
      "berry",
      "bell",
      "berry",
      "dragon",
      "durian",
      "berry",
      "bell",
      "berry",
      "dragon",
    ],
    charged: [
      "berry",
      "durian",
      "bell",
      "berry",
      "bamboo",
      "dragon",
      "berry",
      "durian",
      "bamboo",
      "bell",
      "berry",
      "dragon",
    ],
    heal: [
      "berry",
      "bell",
      "durian",
      "bamboo",
      "peach",
      "berry",
      "dragon",
      "durian",
      "berry",
      "bamboo",
      "berry",
      "dragon",
    ],
    gust: [
      "berry",
      "bamboo",
      "durian",
      "bell",
      "peach",
      "berry",
      "dragon",
      "wind",
      "durian",
      "bamboo",
      "berry",
      "bell",
      "dragon",
      "berry",
    ],
    final: [
      "berry",
      "orchid",
      "durian",
      "bell",
      "bamboo",
      "peach",
      "dragon",
      "berry",
      "wind",
      "orchid",
      "durian",
      "bamboo",
      "dragon",
      "berry",
      "bell",
      "orchid",
    ],
  };
  const levels = [
    {
      name: "晨光小院",
      caption: "第一道防线",
      theme: "sun",
      focus: "farm",
      deck: "simple",
      interval: 4.9,
      gap: 3.15,
      hp: 2.5,
      speed: 1.26,
      seed: 124,
      note: "在左边种草莓，前面种榴莲。守住三波来袭的僵尸。",
      packs: [0, 2, 3],
      waves: ["fffff", "fffsfff", "ffsffsffff"],
      starts: [
        [2, 0, 4, 1, 3],
        [4, 1, 3, 0, 2],
        [1, 3, 2, 0, 4],
      ],
    },
    {
      name: "滑轮果园",
      caption: "追风行动",
      theme: "orchard",
      focus: "skate",
      deck: "charged",
      interval: 4.45,
      gap: 2.42,
      hp: 2.96,
      speed: 1.35,
      seed: 419,
      note: "速滑僵尸成群出动。冰铃兰拖住前排，闪电竹连锁攻击。",
      packs: [1, 2, 3],
      waves: ["sfffsffs", "fsfsksffs", "sskfsffksfsf"],
      starts: [
        [1, 3, 0, 2, 4],
        [0, 4, 2, 3, 1],
        [4, 2, 0, 1, 3],
      ],
    },
    {
      name: "暮色篱墙",
      caption: "铁盾行军",
      theme: "dusk",
      focus: "knight",
      deck: "heal",
      interval: 4.2,
      gap: 2.13,
      hp: 3.35,
      speed: 1.39,
      seed: 273,
      note: "鼓手会给周围的僵尸加速。让蜜桃照顾榴莲，用火龙果炸开密集的队伍。",
      packs: [1, 2, 3, 3],
      waves: ["kffsffsff", "dffksfsfkf", "kfsdkffkss", "dkfsfkdsfsfkf"],
      starts: [
        [3, 1, 0, 4, 2],
        [1, 0, 2, 3, 4],
        [2, 0, 4, 1, 3],
        [4, 2, 3, 0, 1],
      ],
    },
    {
      name: "萤火林地",
      caption: "灯下伏兵",
      theme: "night",
      focus: "mage",
      deck: "gust",
      interval: 4.0,
      gap: 2.05,
      hp: 3.54,
      speed: 1.41,
      seed: 819,
      note: "提灯僵尸会召唤同伴。用风车花推远整行敌人，留好合力技应急。",
      packs: [1, 2, 3, 4],
      waves: ["mffssfkff", "skmfdfsfsk", "kfmddfsmsfk", "mgfsdfmssskf"],
      starts: [
        [0, 4, 1, 2, 3],
        [4, 0, 1, 3, 2],
        [3, 4, 1, 0, 2],
        [1, 2, 0, 4, 3],
      ],
    },
    {
      name: "琥珀农场",
      caption: "巨木来袭",
      theme: "autumn",
      focus: "giant",
      deck: "final",
      interval: 3.85,
      gap: 1.9,
      hp: 3.5,
      speed: 1.44,
      seed: 962,
      note: "伐木巨尸会迅速拆掉前排。焰心兰可以一矛贯穿整行，注意后方的药剂僵尸。",
      packs: [1, 2, 3, 4],
      waves: ["agsfsdfkff", "fskagkmdssff", "gdkafsagksmf", "gadkgmsafgkssdf"],
      starts: [
        [4, 2, 0, 1, 3],
        [1, 3, 2, 4, 0],
        [2, 0, 1, 3, 4],
        [0, 4, 2, 1, 3],
      ],
    },
    {
      name: "午夜钟楼",
      caption: "终局决战",
      theme: "midnight",
      focus: "king",
      deck: "final",
      interval: 3.65,
      gap: 1.86,
      hp: 3.33,
      speed: 1.48,
      seed: 655,
      note: "钟楼尸王会从中路现身。为第 3 行留足火力，挡住护卫和尸王，保住小屋。",
      packs: [1, 2, 2, 3, 4],
      waves: ["ksafmsfdksf", "dagssmkffgds", "mgksdfaksmgff", "gakgdsamskmgds", "Kkdsgamfgksdags"],
      starts: [
        [2, 4, 0, 1, 3],
        [4, 0, 3, 2, 1],
        [0, 4, 1, 3, 2],
        [1, 3, 2, 4, 0],
        [2, 0, 4, 1, 3],
      ],
    },
  ];

  function random(seed) {
    let n = seed >>> 0;
    return function () {
      n = (Math.imul(1664525, n) + 1013904223) >>> 0;
      return n / 4294967296;
    };
  }

  function shuffled(items, rng) {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function schedule(level, seed) {
    const rng = random(seed);
    const events = [];
    let t = 3.2;
    level.waves.forEach((pattern, wave) => {
      let rows = level.starts[wave].slice();
      const group = level.packs[wave];
      for (const [index, letter] of Array.from(pattern).entries()) {
        if (!rows.length) rows = shuffled([0, 1, 2, 3, 4], rng);
        if (letter !== ".") {
          const row = rows.shift();
          events.push({ at: t, wave: wave + 1, row, kind: symbols[letter] });
          // Extra flankers and a final simultaneous rush across the rows.
          if (group >= 1 && (index + 1) % 3 === 0) {
            events.push({
              at: t + 0.57,
              wave: wave + 1,
              row: (row + 2) % ROWS,
              kind: index % 2 ? "skate" : "farm",
            });
          }
          if (group >= 2 && index % 3 === 1) {
            events.push({ at: t + 0.91, wave: wave + 1, row: (row + 3) % ROWS, kind: "farm" });
          }
          if (group >= 3 && index % 3 === 0) {
            events.push({
              at: t + 1.12,
              wave: wave + 1,
              row: (row + 1) % ROWS,
              kind: index % 2 && level.deck !== "simple" ? "knight" : "farm",
            });
          }
          if (group && index === pattern.length - 1) {
            for (let n = 1; n <= group; n++)
              events.push({
                at: t + 0.4 * n,
                wave: wave + 1,
                row: (row + n) % ROWS,
                kind: group === 4 && n === 2 ? "knight" : "farm",
              });
          }
        }
        t += level.gap;
      }
      t += 6.25;
    });
    return events.sort((a, b) => a.at - b.at);
  }
  return { ROWS, COLS, SLOTS, STEP, plants, enemies, levels, decks, schedule, random, shuffled };
});
