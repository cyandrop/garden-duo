(function (R, icon) {
  "use strict";
  const art = (key) =>
    '<img alt="" draggable="false" src="' + window.GardenAsset("art/" + key + ".webp") + '">';
  const pad = (value) => String(value).padStart(2, "0");
  const star = (count) =>
    '<div class="stars" aria-label="' +
    count +
    ' 星">' +
    Array.from({ length: 3 }, (_, j) =>
      icon("star").replace("<svg ", '<svg class="' + (count > j ? "on" : "off") + '" ')
    ).join("") +
    "</div>";
  const button = (cmd, text, id, variant = "cream") =>
    '<button data-cmd="' +
    cmd +
    '" class="btn ' +
    variant +
    '">' +
    (id ? icon(id) : "") +
    text +
    "</button>";
  const title = (name, close = true) =>
    '<h2 class="wood" id="dialogTitle">' +
    name +
    "</h2>" +
    (close
      ? '<button class="round red exit" data-cmd="back" aria-label="关闭">' + icon("close") + "</button>"
      : "");
  const action = (content) => '<div class="dialog-actions">' + content + "</div>";
  const pill = (cmd, txt, active = false) =>
    '<button class="pill ' + (active ? "active" : "") + '" data-cmd="' + cmd + '">' + txt + "</button>";
  function levels(g, opts) {
    return (
      title("选择关卡") +
      '<div class="dialog-sub">花园之旅　·　' +
      opts.stars.reduce((a, b) => a + b, 0) +
      ' / 18 星</div><div class="stage-grid">' +
      R.levels
        .map(
          (l, i) =>
            '<button data-cmd="stage-' +
            (i + 1) +
            '" class="stage-card ' +
            (opts.level === i + 1 ? "current" : "") +
            '" data-theme="' +
            l.theme +
            '">' +
            '<span class="num">' +
            pad(i + 1) +
            '</span><span class="caption">' +
            l.caption +
            "</span>" +
            art(l.focus) +
            '<span class="card-footer">' +
            l.name +
            star(opts.stars[i]) +
            "</span></button>"
        )
        .join("") +
      "</div>"
    );
  }
  function book(g, opts, seat, param) {
    const zombies = param === "zombies";
    const rows = Object.entries(zombies ? R.enemies : R.plants);
    return (
      title("花园图鉴") +
      '<div class="tabs">' +
      pill("tab-plants", "植物队", !zombies) +
      pill("tab-zombies", "僵尸团", zombies) +
      '</div><div class="book-grid">' +
      rows
        .map(([kind, d]) => {
          const hp = zombies
            ? Math.round(d.hp * (d.boss ? 1 : (g?.level || R.levels[opts.level - 1]).hp))
            : d.hp;
          const tag = zombies ? "生命 " + hp : d.tag + " · " + (d.instant ? "即时" : "生命 " + hp);
          return (
            '<article class="entry">' +
            art(kind) +
            "<section><h3>" +
            d.name +
            "<span>" +
            tag +
            "</span></h3><p>" +
            d.desc +
            "</p></section></article>"
          );
        })
        .join("") +
      "</div>"
    );
  }
  function help() {
    const rows = [
      [
        "berry",
        "选一张，再点草地",
        "操作左边的金色传送带。点击或拖动种植，第一株落地才开战。卡满 5 张会停止补牌。",
      ],
      [
        "farm",
        "别让僵尸进屋",
        "僵尸从右向左走。用后排射手配合前排榴莲，每漏一只扣一颗心，尸王进屋直接落败。",
      ],
      [
        "fish",
        "两条传送带，一片草地",
        "蓝色卡牌归大肥鱼。未选牌时点空地标记支援，双方植物上下左右相邻就会共生。",
      ],
      [
        "bamboo",
        "共生与双生爆发",
        "共生使攻速和治疗频率提升 30%。种植和击杀积攒能量，满能量可击退、回血并加速 8 秒。",
      ],
    ];
    return (
      title("怎么玩") +
      '<div class="guide">' +
      rows
        .map(
          ([id, heading, text]) =>
            "<article>" + art(id) + "<div><h3>" + heading + "</h3><p>" + text + "</p></div></article>"
        )
        .join("") +
      '</div><div class="keys"><kbd>1–5</kbd>选牌 <kbd>Q</kbd>铲除 <kbd>D</kbd>弃牌 <kbd>E</kbd>爆发 <kbd>右键</kbd>取消 <kbd>空格</kbd>暂停</div>' +
      action(button("back", "知道了", "check", "green"))
    );
  }
  function connect(g, opts, seat) {
    const detail = seat.info();
    const text =
      detail.active === "builtin"
        ? "内置队友值守"
        : detail.active === "waiting"
          ? "等待外部 AI 接管"
          : "外部 AI 已接管";
    const ways = [
      ["auto", "自动接替", "外部 AI 接管后内置队友让位，断线后自动补位。"],
      ["remote", "只用外部 AI", "保留蓝色传送带，等待大肥鱼操作，不自动出牌。"],
      ["local", "只用内置队友", "由本地策略出牌，拒绝外部 AI 接管。"],
    ];
    return (
      title("大肥鱼设置") +
      '<div class="partner-summary">' +
      art("fish") +
      '<div><h3 id="controllerText">' +
      text +
      '</h3><p>队友只能操作自己的蓝色传送带和自己种下的植物。</p></div></div><div class="modes">' +
      ways
        .map(
          ([id, label, desc]) =>
            '<button data-cmd="mode-' +
            id +
            '" class="mode ' +
            (detail.mode === id ? "active" : "") +
            '"><strong>' +
            label +
            "</strong><p>" +
            desc +
            "</p></button>"
        )
        .join("") +
      '</div><div class="explain">' +
      (detail.bridge === "online"
        ? "本机桥接已连接。启动大肥鱼适配程序即可接管，默认控制权持续 10 秒，可续期。"
        : "当前可用浏览器接口 <code>window.GardenDuo</code>。要通过 HTTP 对接，请下载项目，在电脑上双击「启动AI接口.cmd」。") +
      ' <a href="https://github.com/cyandrop/garden-duo/blob/main/docs/AI.md" target="_blank" rel="noopener noreferrer">接口文档 ↗</a></div>' +
      action(button("back", "完成", "check", "green"))
    );
  }
  function pause(g) {
    return (
      title("暂停休息") +
      '<div class="dialog-sub">' +
      pad(g.levelNo) +
      "　" +
      g.level.name +
      "　·　第 " +
      g.wave +
      " 波</div>" +
      '<div class="pause-main">' +
      button("back", "继续游戏", "play", "gold") +
      '<div class="options">' +
      pill("book", "图鉴") +
      pill("help", "玩法") +
      pill("connect", "队友") +
      pill("audio", "声音") +
      "</div></div>" +
      action(
        button("restart", "重新开始", "retry", "cream small") +
          button("home", "返回主页", "home", "cream small")
      )
    );
  }
  function audio(g, opts) {
    function range(id, name) {
      return (
        '<label class="slider">' +
        name +
        '<input type="range" min="0" max="100" step="1" data-volume="' +
        id +
        '" value="' +
        opts[id] +
        '"><span>' +
        opts[id] +
        "%</span></label>"
      );
    }
    return (
      title("声音设置") +
      range("music", "背景音乐") +
      range("effects", "战斗音效") +
      action(
        button("mute", opts.mute ? "恢复声音" : "全部静音", opts.mute ? "sound" : "mute", "cream small") +
          button("back", "完成", "check", "green small")
      )
    );
  }
  function result(g, opts, seat, lastControl) {
    const won = g.phase === "won",
      final = g.levelNo === R.levels.length;
    const rows = ["human", "fish"]
      .map((id) => {
        const p = g.stats[id];
        return (
          "<tr><td>" +
          (id === "human" ? "你" : lastControl === "builtin" ? "内置队友" : "大肥鱼") +
          "</td><td>" +
          p.played +
          "</td><td>" +
          p.kills +
          "</td><td>" +
          p.damage.toLocaleString("zh-CN") +
          "</td><td>" +
          p.linked +
          "</td></tr>"
        );
      })
      .join("");
    return (
      title(won ? (final ? "守住钟楼！" : "防守成功！") : "小屋失守", false) +
      '<div class="settlement">' +
      art(won ? "berry" : g.level.focus) +
      "<div><h3>" +
      pad(g.levelNo) +
      " · " +
      g.level.name +
      "</h3>" +
      (won ? star(g.hearts) : "<p>试试补齐每一行的火力，留一张火龙果处理突袭。</p>") +
      "</div>" +
      art(won ? "fish" : "durian") +
      "</div>" +
      '<div class="result-line">坚持 ' +
      Math.floor(g.t / 60) +
      " 分 " +
      pad(Math.floor(g.t % 60)) +
      " 秒　·　" +
      g.wave +
      " / " +
      g.level.waves.length +
      " 波　·　双生爆发 " +
      g.bursts +
      " 次</div>" +
      '<table class="summary"><thead><tr><th>队员</th><th>出牌</th><th>击败</th><th>伤害</th><th>共生种植</th></tr></thead><tbody>' +
      rows +
      "</tbody></table>" +
      action(
        button("home", "主页", "home") +
          button("levels", "选关", "map") +
          (won && !final
            ? button("next", "下一关", "play", "gold")
            : button("restart", won ? "再战一次" : "重试", "retry", "gold"))
      )
    );
  }
  function confirm(g, opts, seat, cmd) {
    return (
      title(cmd === "restart" ? "重新开始？" : "返回主页？") +
      '<p class="dialog-sub">离开会结束本局，已获得的星星会保留。</p>' +
      action(button("back", "取消") + button("confirmed-" + cmd, "确认", "check", "gold"))
    );
  }
  window.GardenMenus = { levels, book, help, connect, pause, audio, result, confirm };
})(window.GardenRules, window.GardenIcon);
