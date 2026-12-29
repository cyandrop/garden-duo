(function () {
  "use strict";
  const R = window.GardenRules,
    I = window.GardenIcon,
    Menus = window.GardenMenus;
  const $ = (id) => document.getElementById(id);
  const stage = $("stage"),
    board = $("board"),
    dialog = $("dialog");
  const arena = new window.GardenArena(board);
  const storageKey = "garden.duo.v1";
  const defaults = {
    music: 52,
    effects: 72,
    mute: false,
    mode: "auto",
    level: 1,
    stars: [0, 0, 0, 0, 0, 0],
  };
  const opts = { ...defaults };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && typeof saved === "object") {
      for (const k of ["music", "effects"])
        if (Number.isInteger(saved[k]) && saved[k] >= 0 && saved[k] <= 100) opts[k] = saved[k];
      if (typeof saved.mute === "boolean") opts.mute = saved.mute;
      if (["auto", "local", "remote"].includes(saved.mode)) opts.mode = saved.mode;
      if (Number.isInteger(saved.level) && R.levels[saved.level - 1]) opts.level = saved.level;
      if (
        Array.isArray(saved.stars) &&
        saved.stars.length === 6 &&
        saved.stars.every((v) => Number.isInteger(v) && v >= 0 && v <= 3)
      )
        opts.stars = saved.stars;
    }
  } catch {
    /* Storage is optional. */
  }
  const save = () => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(opts));
    } catch {
      /* Session only. */
    }
  };
  const audio = new window.GardenSound(opts);
  let game = null,
    scale = 1,
    turn = false,
    dx = 0,
    dy = 0,
    action = null,
    dragging = null,
    noteTimer = 0,
    toastTimer = 0;
  let speedIndex = 0,
    acc = 0,
    last = 0,
    botAt = 1.45,
    lastSeat = "",
    lastControl = "builtin",
    viewKey = "",
    lastUI = 0;
  let stack = [],
    gameMessage = "",
    warningUntil = 0,
    autoHint = false,
    keyCursor = { row: 2, col: 0 };
  const speeds = [1, 1.5, 2, 0.5];
  const seat = new window.GardenConnection.FishSeat(() => game, opts.mode);
  Object.defineProperty(window, "GardenDuo", {
    value: seat.publicAPI(),
    writable: false,
    configurable: false,
  });
  const errors = {
    bad_player: "玩家身份无效",
    stale_round: "对局已更换",
    not_running: "当前无法操作",
    awaiting_player: "先种下第一株植物",
    cooldown: "稍等一下再操作",
    no_such_card: "这张卡已用掉",
    out_of_bounds: "请选择草地内的格子",
    occupied: "这里已经有植物了",
    blocked: "僵尸挡住了这里",
    not_owner: "只能铲除自己的植物",
    empty_cell: "请点选自己的植物",
    discard_cooldown: "弃牌还在冷却",
    not_charged: "能量未满，种植和击杀可以充能",
    stale_plant: "植物已变化",
  };
  function resize() {
    const w = window.visualViewport?.width || document.documentElement.clientWidth;
    const h = window.visualViewport?.height || document.documentElement.clientHeight;
    turn = h > w * 1.16;
    scale = Math.min((turn ? h : w) / 1440, (turn ? w : h) / 810);
    dx = (w - scale * (turn ? 810 : 1440)) / 2;
    dy = (h - scale * (turn ? 1440 : 810)) / 2;
    stage.style.transform = turn
      ? "translate(" + (dx + 810 * scale) + "px," + dy + "px) rotate(90deg) scale(" + scale + ")"
      : "translate(" + dx + "px," + dy + "px) scale(" + scale + ")";
    arena.resize(scale);
    document.querySelectorAll('[data-cmd="fullscreen"] i').forEach((el) => {
      el.innerHTML = I(document.fullscreenElement ? "shrink" : "expand");
    });
  }
  function coord(e) {
    return turn
      ? { x: (e.clientY - dy) / scale, y: 810 - (e.clientX - dx) / scale }
      : { x: (e.clientX - dx) / scale, y: (e.clientY - dy) / scale };
  }
  function message(text, duration = 1750) {
    clearTimeout(toastTimer);
    $("toast").textContent = text;
    $("toast").hidden = false;
    toastTimer = setTimeout(() => {
      $("toast").hidden = true;
    }, duration);
  }
  function note(text) {
    if (!game) return;
    clearTimeout(noteTimer);
    $("fishNote").textContent = text;
    $("fishNote").hidden = false;
    noteTimer = setTimeout(() => {
      $("fishNote").hidden = true;
    }, 1670);
  }
  function control(force = false) {
    const info = seat.info(),
      active = info.active;
    const key = active + info.bridge + opts.mode;
    if (!force && lastSeat === key) return;
    const changed = lastSeat && lastSeat !== key;
    lastSeat = key;
    const label = active === "waiting" ? "等待接管" : active === "builtin" ? "内置队友" : "AI 已接管";
    document.querySelectorAll(".partner-label").forEach((el) => {
      el.textContent = label;
    });
    stage.classList.toggle("external", seat.connected);
    stage.classList.toggle("waiting", active === "waiting");
    if ($("controllerText"))
      $("controllerText").textContent =
        active === "waiting"
          ? "等待外部 AI 接管"
          : active === "builtin"
            ? "内置队友值守"
            : "外部 AI 已接管";
    if (game && changed && !stack.length) {
      note(
        active === "waiting"
          ? "蓝色传送带等待接管"
          : active === "builtin"
            ? "内置队友已上场"
            : "大肥鱼已接管蓝色传送带"
      );
      botAt = game.t + 0.85;
    }
  }
  function audioButtons() {
    document.querySelectorAll('[data-cmd="audio"] i').forEach((el) => {
      el.innerHTML = I(opts.mute || (!opts.music && !opts.effects) ? "mute" : "sound");
    });
  }
  function wave(text, duration = 2.2) {
    if (!game) return;
    $("warning").textContent = text;
    $("warning").hidden = false;
    warningUntil = game.t + duration;
  }
  function handle(e) {
    if (e.type === "card" && e.t === 0) return;
    audio.event(e);
    arena.event(e);
    switch (e.type) {
      case "wave":
        wave(e.wave === game.level.waves.length ? "最后一波！" : "第 " + e.wave + " 波来袭", 1.85);
        break;
      case "spawn":
        if (e.kind === "king") message("钟楼尸王从第 3 行来袭！", 2250);
        break;
      case "plant":
      case "wind":
      case "dragon":
        if (e.owner === "fish") {
          if (seat.connected) lastControl = seat.info().active;
          const plant = R.plants[e.kind || e.type];
          note("第" + (e.row + 1) + "行 · " + (plant.short || plant.name) + (e.linked ? "＋共生" : ""));
        }
        break;
      case "charged":
        message("能量已满！按 E 发动双生爆发", 1800);
        break;
      case "breach":
        wave("第 " + (e.row + 1) + " 行被突破！", 1.7);
        break;
      case "burst":
        wave("双生爆发 · 全员攻速翻倍", 1.8);
        break;
      case "ping":
        if (e.owner === "fish") note("第 " + (e.row + 1) + " 行需要支援！");
        break;
    }
  }
  function setText(id, value) {
    const el = $(id);
    if (el.textContent !== String(value)) el.textContent = value;
  }
  function resetSelection() {
    action = null;
    arena.unit = null;
    arena.preview = null;
    arena.hint = null;
    autoHint = false;
    dragging = null;
    $("hoverTip").hidden = true;
    $("shovel").classList.remove("chosen");
  }
  function pick(card, toggle = true) {
    if (!game || !card) return;
    const same = action === card.id;
    resetSelection();
    if (!same || !toggle) {
      action = card.id;
      arena.unit = card.kind;
      if (game.phase === "ready" && card.kind === "berry")
        arena.hint = { row: game.level.starts[0][0], col: 0 };
      audio.play("click", 0.65, 1.27);
    }
    hud();
  }
  function use(a) {
    if (!game || stack.length) return false;
    const r = game.act("human", { round: game.round, ...a });
    if (!r.ok) {
      message(errors[r.code] || "暂时无法操作", 1200);
      return false;
    }
    if (a.type !== "burst" && a.type !== "ping") resetSelection();
    if (a.type === "discard") message("卡牌已回收", 860);
    if (a.type === "ping") message("已标记第 " + (a.row + 1) + " 行", 960);
    hud();
    return true;
  }
  function deploy(cell) {
    if (!game || !cell || stack.length) return;
    const here = game.plants.find((p) => p.row === cell.row && p.col === cell.col);
    if (action === "shovel") use({ type: "remove", ...cell, plantId: here?.id });
    else if (action) use({ type: "plant", cardId: action, ...cell });
    else if (here) {
      const d = R.plants[here.kind];
      message(
        (here.owner === "human" ? "你的" : "队友的") +
          d.name +
          "　" +
          here.hp +
          " / " +
          here.maxHp +
          (here.linked ? "　共生中" : ""),
        1200
      );
    } else if (game.phase === "ready") message("点选下方金色传送带上的一张植物卡");
    else use({ type: "ping", ...cell });
  }
  function start(levelNo) {
    if (!R.levels[levelNo - 1]) return;
    opts.level = levelNo;
    save();
    const round =
      "G" + Date.now().toString(36) + "-" + crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
    game = new window.GardenEngine.Match(levelNo, { round, emit: handle });
    arena.set(game);
    acc = 0;
    last = performance.now();
    botAt = 1.7;
    lastControl = seat.info().active;
    viewKey = "";
    warningUntil = 0;
    gameMessage = "";
    speedIndex = 0;
    seat.rate = 1;
    setText("speed", "1×");
    $("battle").dataset.theme = game.level.theme;
    $("home").hidden = true;
    $("battle").hidden = false;
    document.body.classList.add("playing");
    stack = [];
    hideDialog();
    for (const id of ["toast", "fishNote", "warning", "helper", "hoverTip", "boss"]) $(id).hidden = true;
    $("humanCards").replaceChildren();
    $("fishCards").replaceChildren();
    setText("levelNo", String(levelNo).padStart(2, "0"));
    setText("levelTitle", game.level.name);
    $("marks").innerHTML = game.events
      .map((e, i) =>
        i > 0 && e.wave !== game.events[i - 1].wave
          ? '<b style="left:' + (100 * i) / game.events.length + '%"></b>'
          : ""
      )
      .join("");
    keyCursor = { row: game.level.starts[0][0], col: 0 };
    pick(game.belts.human.cards[0], false);
    autoHint = true;
    control(true);
    hud();
    arena.draw(game, performance.now() / 1000);
    board.focus({ preventScroll: true });
  }
  function home() {
    game = null;
    arena.clear();
    resetSelection();
    stack = [];
    hideDialog();
    $("battle").hidden = true;
    $("home").hidden = false;
    document.body.classList.remove("playing");
    setText("startLabel", opts.stars.some(Boolean) ? "继续游戏" : "开始游戏");
    $("start").title = "第 " + opts.level + " 关 · " + R.levels[opts.level - 1].name;
    $("toast").hidden = true;
    speedIndex = 0;
    seat.rate = 1;
    control(true);
  }
  function finish() {
    if (!game || stack.length) return;
    resetSelection();
    if (game.phase === "won") {
      opts.stars[game.levelNo - 1] = Math.max(opts.stars[game.levelNo - 1], game.hearts);
      opts.level = Math.min(R.levels.length, game.levelNo + 1);
      save();
    }
    open("result", lastControl);
  }
  function renderDialog() {
    const top = stack.at(-1);
    if (!top) return hideDialog();
    $("overlay").hidden = false;
    $("toast").hidden = true;
    dialog.className = top.name;
    dialog.innerHTML = Menus[top.name](game, opts, seat, top.param);
    dialog.focus({ preventScroll: true });
    audio.quiet = true;
    audio.volume();
    document.body.classList.add("paused");
  }
  function open(name, param) {
    if (!stack.length && game) {
      game.pause();
      dragging = null;
      arena.preview = null;
      arena.hover = null;
      $("hoverTip").hidden = true;
      $("fishNote").hidden = true;
    }
    stack.push({ name, param });
    renderDialog();
  }
  function hideDialog() {
    $("overlay").hidden = true;
    dialog.replaceChildren();
    dialog.className = "";
    document.body.classList.remove("paused");
    if (game) {
      game.resume();
      board.focus({ preventScroll: true });
    }
    acc = 0;
    last = performance.now();
    audio.quiet = false;
    audio.volume();
  }
  function back() {
    if (!stack.length || stack.at(-1).name === "result") return;
    stack.pop();
    renderDialog();
  }
  function togglePause() {
    if (!game) return;
    if (stack.length) {
      if (stack.at(-1).name === "pause") back();
    } else if (game.phase === "running" || game.phase === "ready") open("pause");
  }
  function command(cmd) {
    if (!cmd) return;
    audio.unlock();
    if (cmd !== "mute") audio.play("click", 0.71);
    if (cmd.startsWith("stage-")) return start(Number(cmd.slice(6)));
    if (cmd.startsWith("tab-")) {
      stack.at(-1).param = cmd.slice(4);
      renderDialog();
      return;
    }
    if (cmd.startsWith("mode-")) {
      seat.setMode(cmd.slice(5));
      opts.mode = seat.mode;
      save();
      control(true);
      renderDialog();
      return;
    }
    switch (cmd) {
      case "start":
        start(opts.level);
        break;
      case "next":
        start(game.levelNo + 1);
        break;
      case "restart":
      case "home":
        if (game?.phase === "paused" && game.beforePause === "running") open("confirm", cmd);
        else if (cmd === "home") home();
        else start(game.levelNo);
        break;
      case "confirmed-restart":
        start(game.levelNo);
        break;
      case "confirmed-home":
        home();
        break;
      case "pause":
        togglePause();
        break;
      case "back":
        back();
        break;
      case "connect":
      case "help":
      case "audio":
      case "book":
      case "levels":
        open(cmd);
        break;
      case "speed":
        speedIndex = (speedIndex + 1) % speeds.length;
        seat.rate = speeds[speedIndex];
        setText("speed", seat.rate + "×");
        break;
      case "shovel": {
        const already = action === "shovel";
        resetSelection();
        if (!already) {
          action = "shovel";
          arena.unit = "shovel";
          $("shovel").classList.add("chosen");
        }
        hud();
        break;
      }
      case "discard":
        if (action && action !== "shovel") use({ type: "discard", cardId: action });
        else message("请先选择一张自己的卡牌");
        break;
      case "burst":
        use({ type: "burst" });
        break;
      case "mute":
        opts.mute = !opts.mute;
        audio.volume();
        audioButtons();
        save();
        if (stack.at(-1)?.name === "audio") renderDialog();
        else message(opts.mute ? "已静音" : "已恢复声音", 1000);
        break;
      case "fullscreen": {
        const change = document.fullscreenElement
          ? document.exitFullscreen?.()
          : document.documentElement.requestFullscreen?.();
        if (change) change.catch(() => message("浏览器未允许全屏，可以试试 F11"));
        else message("可使用浏览器的全屏功能");
        break;
      }
    }
  }

  function drawBelt(owner) {
    const b = game.belts[owner],
      self = owner === "human",
      row = $(owner + "Cards");
    const previous = Array.from(row.children);
    for (const btn of previous) {
      if (!b.cards.some((card) => card.id === btn.dataset.id)) {
        btn.remove();
        $("hoverTip").hidden = true;
      }
    }
    b.cards.forEach((card, index) => {
      const d = R.plants[card.kind];
      let btn = row.children[index];
      if (!btn || btn.dataset.id !== card.id) {
        btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.id = card.id;
        btn.dataset.kind = card.kind;
        btn.className = "seed arrival";
        btn.setAttribute("aria-label", (self ? "我的" : "大肥鱼的") + d.name + "，" + d.tag);
        btn.style.setProperty("--tone", d.color);
        btn.innerHTML =
          '<img src="' +
          window.GardenAsset("art/" + card.kind + ".webp") +
          '" alt=""><span>' +
          (d.short || d.name) +
          "</span>" +
          (self ? "<kbd></kbd>" : "");
        row.appendChild(btn);
        btn.addEventListener("animationend", () => btn.classList.remove("arrival"), { once: true });
        btn.addEventListener("pointerenter", (ev) => {
          if (!self || ev.pointerType === "touch" || dragging || stack.length) return;
          const tip = $("hoverTip");
          tip.innerHTML =
            "<strong>" + d.name + "</strong><small>" + d.tag + "</small><div>" + d.desc + "</div>";
          tip.hidden = false;
          if (!game || game.phase === "ready") tip.hidden = true;
        });
        btn.addEventListener("pointerleave", () => {
          $("hoverTip").hidden = true;
        });
      }
      if (self) {
        if (btn.lastChild.textContent !== String(index + 1)) btn.lastChild.textContent = index + 1;
        btn.classList.toggle("selected", action === card.id);
        btn.setAttribute("aria-pressed", String(action === card.id));
      }
    });
    const tray = $(owner + "Tray"),
      remaining = Math.max(0, b.next - game.t),
      filled = b.cards.length === R.SLOTS;
    const timer = tray.querySelector(".timer");
    timer.style.setProperty("--amount", Math.max(0, 100 - (100 * remaining) / game.level.interval) + "%");
    tray.classList.toggle("full", filled);
    const status = filled ? "已满" : remaining.toFixed(1) + "s";
    const text = tray.querySelector(".belt-avatar span");
    if (text.textContent !== status) text.textContent = status;
  }
  function hud() {
    if (!game) return;
    drawBelt("human");
    drawBelt("fish");
    const key = [game.hearts, game.wave, game.cursor].join("/");
    if (viewKey !== key) {
      viewKey = key;
      $("life").innerHTML = Array.from({ length: 3 }, (_, j) =>
        I("heart").replace("<svg ", '<svg class="' + (j < game.hearts ? "full" : "empty") + '" ')
      ).join("");
      $("life").setAttribute("aria-label", "小屋剩余 " + game.hearts + " 颗心");
      setText("waveName", "第 " + game.wave + " / " + game.level.waves.length + " 波");
      $("progress").style.width = (100 * game.cursor) / game.events.length + "%";
    }
    const boss = game.enemies.find((z) => z.kind === "king");
    $("boss").hidden = !boss;
    if (boss) {
      $("boss").querySelector("b").style.width = (100 * boss.hp) / boss.maxHp + "%";
      $("boss").querySelector("strong").textContent = boss.hp;
    }
    const actionBtn = $("burst"),
      active = game.burstEnd > game.t;
    actionBtn.classList.toggle("ready", game.energy >= 100 || active);
    actionBtn
      .querySelector(".burst-in")
      .style.setProperty("--charge", (active ? (100 * (game.burstEnd - game.t)) / 8 : game.energy) + "%");
    actionBtn.querySelector("span").textContent = active
      ? Math.ceil(game.burstEnd - game.t) + "s"
      : game.energy + "%";
    $("discard").disabled =
      game.phase !== "running" || !action || action === "shovel" || game.belts.human.discardAt > game.t;
    if (warningUntil <= game.t) $("warning").hidden = true;
    let helper = "";
    const rule = R.plants[arena.unit];
    if (action === "shovel") helper = "点自己的植物铲除，右键取消";
    else if (game.phase === "ready") {
      if (autoHint && game.levelNo === 1)
        helper = "草莓弩手已选中　·　<strong>点击闪光格</strong>种下第一株植物";
      else if (autoHint) helper = game.level.note + "　<strong>点击草地开战</strong>";
      else if (rule) helper = "<strong>" + rule.name + "</strong>　" + rule.desc;
      else helper = "选一张金色传送带上的卡牌，再点草地开始";
    } else if (rule) helper = "<strong>" + rule.name + "</strong>　" + rule.desc;
    else if (game.t < 7 && game.levelNo === 1) helper = "你操作金色传送带　·　把榴莲种在草莓右边挡住僵尸";
    else if (game.belts.human.cards.length === R.SLOTS) helper = "传送带已满，选牌种植或按 D 弃牌";
    if (gameMessage !== helper || $("helper").hidden !== !helper) {
      gameMessage = helper;
      $("helper").innerHTML = helper;
      $("helper").hidden = !helper;
    }
  }
  function currentCard(id) {
    return game?.belts.human.cards.find((c) => c.id === id);
  }
  document.addEventListener("click", (e) => {
    if (e.target === $("overlay")) {
      back();
      return;
    }
    const b = e.target.closest("[data-cmd]");
    if (b && !b.disabled) {
      command(b.dataset.cmd);
      return;
    }
    if (stack.length) return;
    const seed = e.target.closest(".seed");
    if (!seed || !game) return;
    if (seed.closest("#fishCards")) note("蓝色传送带归队友操作");
    else if (e.detail === 0) pick(currentCard(seed.dataset.id));
  });
  dialog.addEventListener("input", (e) => {
    const k = e.target.dataset.volume;
    if (!["music", "effects"].includes(k)) return;
    opts[k] = Number(e.target.value);
    opts.mute = false;
    e.target.nextElementSibling.textContent = e.target.value + "%";
    const m = dialog.querySelector('[data-cmd="mute"]');
    if (m) m.innerHTML = I("mute") + "全部静音";
    audio.volume();
    audioButtons();
    save();
  });
  dialog.addEventListener("change", (e) => {
    if (e.target.dataset.volume === "effects") audio.play("plant");
  });
  stage.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary) return;
    audio.unlock();
    if (!game || stack.length) return;
    if (e.button === 2) {
      resetSelection();
      hud();
      return;
    }
    if (e.button !== 0) return;
    const seed = e.target.closest("#humanCards .seed");
    const pos = coord(e);
    if (seed) {
      e.preventDefault();
      const card = currentCard(seed.dataset.id);
      if (!card) return;
      const same = action === card.id && !autoHint;
      pick(card, false);
      dragging = { ...pos, cardId: card.id, pointer: e.pointerId, same, moved: false };
      stage.setPointerCapture(e.pointerId);
    } else if (e.target === board) {
      const cell = arena.cell(pos.x, pos.y);
      if (cell) {
        arena.hover = cell;
        keyCursor = { ...cell };
        dragging = { ...pos, cell, pointer: e.pointerId };
        stage.setPointerCapture(e.pointerId);
      } else {
        resetSelection();
        hud();
      }
    }
  });
  stage.addEventListener("pointermove", (e) => {
    if (!game || stack.length || !e.isPrimary) return;
    const p = coord(e);
    arena.hover = dragging || e.target === board ? arena.cell(p.x, p.y) : null;
    if (dragging?.cardId && Math.hypot(dragging.x - p.x, dragging.y - p.y) > 10) {
      dragging.moved = true;
      arena.preview = p;
    }
  });
  stage.addEventListener("pointerleave", () => {
    arena.hover = null;
  });
  stage.addEventListener("pointerup", (e) => {
    if (dragging?.pointer !== e.pointerId) return;
    const p = coord(e),
      cell = arena.cell(p.x, p.y),
      started = dragging;
    dragging = null;
    arena.preview = null;
    if (stage.hasPointerCapture(e.pointerId)) stage.releasePointerCapture(e.pointerId);
    if (cell && (started.cell || started.cardId)) deploy(cell);
    else if (started.cardId && started.same && !started.moved) {
      resetSelection();
      hud();
    }
    if (e.pointerType === "touch") arena.hover = null;
  });
  stage.addEventListener("pointercancel", () => {
    dragging = null;
    arena.preview = null;
    arena.hover = null;
  });
  stage.addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    if (!e.repeat) audio.unlock();
    if (stack.length) {
      if (
        e.code === "Escape" ||
        (e.code === "Space" && stack.at(-1).name === "pause" && e.target === dialog)
      ) {
        e.preventDefault();
        back();
      }
      if (e.key === "Tab") {
        const focus = Array.from(dialog.querySelectorAll("button:not(:disabled),input,a[href]"));
        if (!focus.length) return;
        const i = focus.indexOf(document.activeElement);
        if (i < 0 || (i === 0 && e.shiftKey) || (i === focus.length - 1 && !e.shiftKey)) {
          e.preventDefault();
          focus[e.shiftKey ? focus.length - 1 : 0].focus();
        }
      }
      return;
    }
    if (e.code === "KeyM" && !e.repeat) {
      command("mute");
      return;
    }
    if (!game) {
      if (e.code === "Enter" && !e.repeat && !e.target.closest("button")) command("start");
      return;
    }
    if (e.key === "Escape") {
      if (action) {
        resetSelection();
        hud();
      } else togglePause();
      return;
    }
    if (e.code === "Space") {
      e.preventDefault();
      if (!e.repeat) togglePause();
      return;
    }
    if (e.repeat && !e.code.startsWith("Arrow")) return;
    if (/^[1-5]$/.test(e.key)) {
      pick(game.belts.human.cards[Number(e.key) - 1], false);
      return;
    }
    const shortcut = { KeyQ: "shovel", KeyD: "discard", KeyE: "burst", KeyF: "speed", KeyH: "help" };
    if (shortcut[e.code]) {
      command(shortcut[e.code]);
      return;
    }
    if (e.code.startsWith("Arrow")) {
      e.preventDefault();
      const delta = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.code];
      if (delta) {
        keyCursor = {
          row: Math.min(4, Math.max(0, keyCursor.row + delta[0])),
          col: Math.min(7, Math.max(0, keyCursor.col + delta[1])),
        };
        board.focus();
        arena.hover = keyCursor;
      }
    }
    if (e.code === "Enter" && !e.target.closest("button")) {
      e.preventDefault();
      deploy(keyCursor);
    }
  });
  document.addEventListener("visibilitychange", () => {
    audio.hidden = document.hidden;
    audio.volume();
    if (document.hidden && game?.phase === "running" && !stack.length) open("pause");
    last = performance.now();
  });
  function step() {
    if (!game || game.phase !== "running") return;
    if (seat.builtin && game.t >= botAt) {
      const move = window.GardenPartner.decide(game.snapshot());
      if (move) game.act("fish", move);
      botAt = game.t + (move ? 2.27 + 0.42 * Math.sin(game.t) : 0.65);
    }
    game.step();
    if (game.phase === "won" || game.phase === "lost") {
      hud();
      finish();
    }
  }
  function frame(time) {
    const dt = Math.max(0, Math.min(0.24, (time - last) / 1000));
    last = time;
    control();
    if (game && !stack.length) {
      if (game.phase === "running") {
        acc += dt * seat.rate;
        while (acc >= R.STEP && game.phase === "running") {
          acc -= R.STEP;
          step();
        }
      }
      if (time - lastUI > 83) {
        hud();
        lastUI = time;
      }
      arena.draw(game, time / 1000);
    }
    requestAnimationFrame(frame);
  }
  function init() {
    window.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("resize", resize);
    document.addEventListener("fullscreenchange", resize);
    const rng = R.random(821);
    for (let i = 0; i < 30; i++) {
      const b = document.createElement("b");
      const size = i < 8 ? 10 + rng() * 11 : 3 + rng() * 4;
      if (i >= 8) b.className = "light";
      b.style.cssText =
        "left:" +
        rng() * 94 +
        "%;top:" +
        (20 + rng() * 85) +
        "%;width:" +
        size +
        "px;height:" +
        size * (i < 8 ? 0.48 : 1) +
        "px;animation-duration:" +
        (5 + rng() * 9) +
        "s;animation-delay:" +
        -rng() * 11 +
        "s";
      document.querySelector(".sky-pollen").append(b);
    }
    home();
    resize();
    audioButtons();
    window.GardenConnection.attachHTTP(seat, message);
    requestAnimationFrame(frame);
  }
  init();
})();
