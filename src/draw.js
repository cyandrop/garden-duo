/* Board renderer. Artwork is decoded once. Tile paint is cached and particles
 * evolve in game time so a pause also freezes projectiles and visual effects. */
(function (R) {
  "use strict";
  const W = 1440,
    H = 810,
    X = 207,
    Y = 111,
    CW = 128,
    CH = 103,
    PI = Math.PI,
    TAU = 2 * PI;
  const center = (col) => X + (col + 0.5) * CW;
  const line = (row) => Y + (row + 0.5) * CH;
  const ownerColor = { human: "#ffcb21", fish: "#49e4ff" };
  const clamp = (x, l, h) => Math.max(l, Math.min(h, x));
  const keyColor = (k) => R.plants[k]?.color || "#ffd661";
  function box(c, x, y, w, h, r, fill, stroke, lw = 2) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.lineWidth = lw;
      c.strokeStyle = stroke;
      c.stroke();
    }
  }
  function circle(c, x, y, r, fill, stroke, width = 2) {
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.stroke();
    }
  }
  function label(c, str, x, y, size = 16, fill = "#fff", stroke = "#392913", sw = 4) {
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "900 " + size + "px 'Microsoft YaHei UI','PingFang SC',sans-serif";
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = sw;
      c.strokeText(str, x, y);
    }
    c.fillStyle = fill;
    c.fillText(str, x, y);
  }
  function sparkle(c, x, y, size, color) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x, y - size);
    c.lineTo(x + size * 0.25, y - size * 0.23);
    c.lineTo(x + size, y);
    c.lineTo(x + size * 0.25, y + size * 0.23);
    c.lineTo(x, y + size);
    c.lineTo(x - size * 0.25, y + size * 0.23);
    c.lineTo(x - size, y);
    c.lineTo(x - size * 0.25, y - size * 0.23);
    c.closePath();
    c.fill();
  }
  function stroke(c, pts, color, width) {
    c.lineWidth = width;
    c.strokeStyle = color;
    c.beginPath();
    for (let i = 0; i < pts.length; i += 2) {
      if (!i) c.moveTo(pts[i], pts[i + 1]);
      else c.lineTo(pts[i], pts[i + 1]);
    }
    c.stroke();
  }
  function hp(c, x, y, ratio, width, good) {
    const x0 = x - width / 2;
    box(c, x0 - 1, y, width + 2, 8, 4, "#38231c", "#fbeeb8ba", 1);
    if (ratio > 0)
      box(
        c,
        x0 + 1,
        y + 2,
        Math.max(2, (width - 2) * ratio),
        4,
        2,
        good ? (ratio < 0.24 ? "#ffbd4d" : "#91eb42") : "#ff6657"
      );
  }
  const textures = {};
  function tex(id) {
    if (!textures[id]) {
      const image = new Image();
      image.src = window.GardenAsset("art/" + id + ".webp");
      textures[id] = image;
    }
    return textures[id];
  }
  function sprite(c, id, x, y, d, angle = 0) {
    const im = tex(id);
    if (!im.complete || !im.naturalWidth) return;
    if (angle) {
      c.save();
      c.translate(x, y);
      c.rotate(angle);
      c.drawImage(im, -d / 2, -d / 2, d, d);
      c.restore();
    } else c.drawImage(im, x - d / 2, y - d / 2, d, d);
  }
  function shadow(c, x, y, w, color) {
    c.beginPath();
    c.ellipse(x, y, w, 9, 0, 0, TAU);
    c.fillStyle = "#1d361c64";
    c.fill();
    if (color) {
      c.strokeStyle = color;
      c.lineWidth = 3;
      c.stroke();
    }
  }
  function paintGrid(c, level) {
    const night = level.theme === "night" || level.theme === "midnight";
    const warm = level.theme === "dusk" || level.theme === "autumn";
    const rng = R.random(74);
    const light = night ? "#c5f6d51c" : warm ? "#f6ee791f" : "#d0fa7733";
    const dark = night ? "#04275d24" : warm ? "#8e53142b" : "#226d312e";
    const outline = night ? "#1f464697" : "#43652370";
    box(c, X - 5, Y - 5, CW * R.COLS + 10, CH * R.ROWS + 10, 20, "#315c2b24", outline, 4);
    for (let r = 0; r < R.ROWS; r++) {
      for (let col = 0; col < R.COLS; col++) {
        const a = X + col * CW,
          y = Y + r * CH;
        box(
          c,
          a + 0.5,
          y + 0.5,
          CW - 1,
          CH - 1,
          10,
          (r + col) % 2 ? light : dark,
          night ? "#1d384237" : "#36532725",
          1
        );
        stroke(c, [a + 10, y + 1, a + CW - 10, y + 1], "#f7ffce39", 1.8);
        // Grass strokes keep the board readable without hiding the painting.
        for (let j = 0; j < 3; j++) {
          const x = a + 12 + rng() * (CW - 26),
            yy = y + 11 + rng() * (CH - 24);
          const d = 3 + rng() * 4;
          stroke(
            c,
            [x - 4, yy - d * 0.5, x, yy, x + 1, yy - d, x, yy, x + 5, yy - d * 0.72],
            night ? "#062f3e3b" : "#47691a42",
            1.8
          );
        }
        if (rng() > 0.73) {
          const x = a + 15 + rng() * (CW - 30),
            yy = y + 12 + rng() * (CH - 22);
          for (let j = 0; j < 4; j++)
            circle(
              c,
              x + Math.cos((j * PI) / 2) * 2.3,
              yy + Math.sin((j * PI) / 2) * 2.3,
              2.2,
              "#fffcd997"
            );
          circle(c, x, yy, 1.8, "#f8c32f");
        }
      }
      const y = line(r),
        xx = X - 28;
      c.save();
      c.translate(xx, y + 6);
      c.rotate(0.065 * Math.sin(2 + r * 6.9));
      box(c, -5, 1, 10, 33, 3, "#c78a41", "#522e16", 2);
      box(c, -19, -19, 38, 36, 8, "#bd7537", "#522e16", 3);
      stroke(c, [-13, -15, 13, -15], "#ffe487", 2);
      label(c, r + 1, 0, 0, 21, "#fff9cc", "#693214", 3);
      c.restore();
    }
  }
  class Arena {
    constructor(canvas) {
      this.node = canvas;
      this.c = canvas.getContext("2d");
      this.tiles = document.createElement("canvas");
      this.fx = [];
      this.bits = [];
      this.hover = null;
      this.reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      this.dpr = 1;
      this.unit = null;
      this.hint = null;
      this.clear();
      for (const key of [...Object.keys(R.plants), ...Object.keys(R.enemies)]) tex(key);
    }
    clear() {
      this.fx = [];
      this.bits = [];
      this.hover = null;
      this.hint = null;
      this.unit = null;
      this.shake = 0;
      this.preview = null;
    }
    resize(scale) {
      const ratio = clamp(Math.round(scale * (devicePixelRatio || 1) * 4) / 4, 1, 1.75);
      if (ratio === this.dpr && this.tiles.width === W * ratio) return;
      this.dpr = ratio;
      this.node.width = this.tiles.width = W * ratio;
      this.node.height = this.tiles.height = Math.round(H * ratio);
      this.c.setTransform(ratio, 0, 0, ratio, 0, 0);
      this.c.lineCap = "round";
      this.c.lineJoin = "round";
      this.c.imageSmoothingQuality = "high";
      this.paint();
    }
    paint() {
      if (!this.level) return;
      const c = this.tiles.getContext("2d");
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      c.clearRect(0, 0, W, H);
      c.lineCap = "round";
      c.lineJoin = "round";
      paintGrid(c, this.level);
    }
    set(game) {
      this.clear();
      this.level = game.level;
      this.paint();
    }
    cell(x, y) {
      const row = Math.floor((y - Y) / CH),
        col = Math.floor((x - X) / CW);
      return row >= 0 && row < R.ROWS && col >= 0 && col < R.COLS ? { row, col } : null;
    }
    particle(x, y, t, n, colors, speed, gravity = 390) {
      if (this.reduce) return;
      for (let i = 0; i < n && this.bits.length < 340; i++) {
        const a = Math.random() * TAU,
          v = speed * (0.36 + 0.73 * Math.random());
        this.bits.push({
          x,
          y,
          t,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - 0.52 * speed,
          life: 0.32 + Math.random() * 0.43,
          g: gravity,
          color: colors[i % colors.length],
          size: 2.8 + Math.random() * 5.5,
          rot: a,
        });
      }
    }
    event(e) {
      const x = center(e.col ?? e.x),
        y = line(e.row);
      const fx = (life, type = e.type, more = {}) => this.fx.push({ ...e, x, y, life, type, ...more });
      switch (e.type) {
        case "plant":
          this.particle(x, y + 32, e.t, 12, ["#967031", "#8e5824", "#d9f84c", "#edffc0"], 113);
          fx(0.38, "ripple", { color: ownerColor[e.owner] });
          if (e.linked) fx(0.85, "number", { txt: "共生", color: "#fcff8a" });
          break;
        case "uproot":
          this.particle(x, y + 16, e.t, 10, ["#bce54f", "#6da334", "#fce189"], 130);
          break;
        case "burst":
          fx(0.7);
          this.shake = e.t + 0.24;
          break;
        case "dragon":
          fx(0.62);
          this.shake = e.t + 0.28;
          this.particle(x, y, e.t, 46, ["#ffd742", "#fff3ae", "#ff7b36", "#ff5470"], 345, 440);
          break;
        case "wind":
          fx(0.78);
          break;
        case "bolt":
          fx(0.24);
          break;
        case "vanish":
          this.particle(x, y, e.t, 16, ["#634075", "#b08ec7", "#e6c9f7", "#eef797"], 116);
          fx(0.32, "puff");
          break;
        case "hit":
          this.particle(x - 16, y, e.t, 3, [keyColor(e.kind), "#fffbd3"], 69);
          fx(0.17, "spark", { color: keyColor(e.kind) });
          break;
        case "heal":
          fx(0.7, "number", { txt: "+" + e.amount, color: "#adff87" });
          break;
        case "acid":
          fx(0.48, "acid", { from: center(e.x) });
          break;
        case "breach":
          fx(1);
          this.shake = e.t + 0.29;
          break;
      }
      if (this.fx.length > 140) this.fx.splice(0, 30);
    }
    guide(c, g, t) {
      if (this.hint) {
        const x = center(this.hint.col),
          y = line(this.hint.row);
        const pulse = 3 + 2 * Math.sin(5 * t);
        box(c, x - CW / 2 + 4, y - CH / 2 + 4, CW - 8, CH - 8, 15, "#fff77862", "#ffffc2", pulse);
        if (!this.hover || this.hover.row !== this.hint.row || this.hover.col !== this.hint.col) {
          c.save();
          c.globalAlpha = 0.53;
          sprite(c, "berry", x, y, 85);
          c.restore();
        }
        const arrowY = y - 63 + 5 * Math.sin(4 * t);
        stroke(c, [x - 12, arrowY - 5, x, arrowY + 5, x + 12, arrowY - 5], "#6f4f19", 10);
        stroke(c, [x - 12, arrowY - 5, x, arrowY + 5, x + 12, arrowY - 5], "#fff48b", 5);
      }
      const hover = this.hover;
      if (!hover) return;
      const { row, col } = hover,
        x = center(col),
        y = line(row);
      const kind = this.unit;
      const on = g.plants.find((p) => p.row === row && p.col === col);
      const illegal =
        kind === "shovel"
          ? !on || on.owner !== "human"
          : kind &&
            !R.plants[kind].instant &&
            (on || g.enemies.some((z) => z.row === row && Math.abs(z.x - col) < 0.42));
      if (kind === "dragon" || kind === "peach") {
        const h = kind === "dragon" ? "#fa612961" : "#ffcbc86e";
        for (let a = row - 1; a <= row + 1; a++)
          for (let b = col - 1; b <= col + 1; b++) {
            if (a >= 0 && a < R.ROWS && b >= 0 && b < R.COLS)
              box(c, center(b) - CW / 2 + 2, line(a) - CH / 2 + 2, CW - 4, CH - 4, 11, h, "#ffeeae", 2);
          }
      } else if (kind && !["shovel", "durian"].includes(kind)) {
        const left = kind === "wind" ? X : x - CW / 2;
        box(c, left, y - CH / 2, X + R.COLS * CW - left, CH, 10, "#e5ffbe44");
      }
      box(
        c,
        x - CW / 2 + 3,
        y - CH / 2 + 3,
        CW - 6,
        CH - 6,
        13,
        illegal ? "#d7353572" : "#fbffd34f",
        illegal ? "#ffa38a" : "#fcffe8",
        4
      );
    }
    connections(c, g, t) {
      for (const p of g.plants) {
        if (!p.linked || p.owner !== "human") continue;
        for (const q of g.plants) {
          if (q.owner === p.owner || Math.abs(p.col - q.col) + Math.abs(p.row - q.row) !== 1) continue;
          const x = center(p.col),
            y = line(p.row) + 32,
            xx = center(q.col),
            yy = line(q.row) + 32;
          stroke(c, [x, y, xx, yy], "#316e3b9e", 7);
          stroke(c, [x, y, xx, yy], "#dfed66", 4);
          sparkle(c, (x + xx) / 2, (y + yy) / 2, 5 + Math.sin(t * 4 + p.col), "#fff9bc");
        }
      }
    }
    drawPlant(c, p, t, pulse) {
      const x = center(p.col),
        y = line(p.row),
        age = t - p.born;
      const fire = clamp(1 - (t - p.lastFire) / 0.21, 0, 1);
      const hit = clamp(1 - (t - p.hitAt) / 0.18, 0, 1);
      const a = p.row + 2 * p.col + 3 * t;
      const hop = this.reduce ? 0 : Math.max(0, Math.sin(a)) * 2;
      const rise = age < 0.29 && !this.reduce ? Math.sin((age / 0.29) * PI) * 14 : 0;
      const d = p.kind === "durian" ? 96 : p.kind === "bell" ? 88 : 89;
      shadow(c, x, y + 37, 37, ownerColor[p.owner]);
      if (p.linked) {
        circle(c, x + 30, y + 34, 7, "#409646", "#fff8c9", 1.8);
        stroke(c, [x + 26.7, y + 34, x + 33.3, y + 34], "#fffaff", 1.9);
        stroke(c, [x + 30, y + 30.7, x + 30, y + 37.3], "#fffaff", 1.9);
      }
      if (pulse) {
        const z = (t + p.row * 0.13 + p.col * 0.52) % 1;
        sparkle(c, x + 37 * Math.sin(3.4 * p.col + p.row + t * 3), y + 26 - 68 * z, 8 * (1 - z), "#fff7a4");
      }
      c.save();
      if (hit > 0.4) c.globalAlpha = 0.65;
      sprite(
        c,
        p.kind,
        x - 4 * fire - 5 * hit,
        y - 3 - rise - hop,
        d,
        this.reduce ? 0 : Math.sin(a) * 0.025 - 0.12 * fire - 0.08 * hit
      );
      c.restore();
      if (p.hp < p.maxHp || (this.hover?.col === p.col && this.hover.row === p.row))
        hp(c, x, y + 39, p.hp / p.maxHp, 64, true);
    }
    drawEnemy(c, z, t, jitter) {
      const data = R.enemies[z.kind];
      const d = 96 * data.scale,
        step = 6.3 * z.baseSpeed + 3;
      const x = center(z.x),
        y = line(z.row) + jitter;
      const phase = t * step + z.born * 11;
      const chomp = Math.max(0, 1 - (t - z.lastBite) / 0.26);
      const float = this.reduce ? 0 : (z.speed === 0 ? 1.5 : 5) * Math.abs(Math.sin(phase));
      const tilt = this.reduce ? 0 : 0.05 * Math.sin(phase) + chomp * 0.15;
      const cy = y + 43 - d * 0.5;
      shadow(c, x, y + 39, 32 * data.scale, z.slowUntil > t ? "#bfeeff" : null);
      if (z.boosted) {
        for (let n = 0; n < 2; n++) {
          const u = x + d * 0.42 + n * 6,
            v = y - 6 + n * 12;
          stroke(c, [u, v, u + 16, v], "#ffda47", 3);
        }
      }
      c.save();
      if (t - z.hitAt < 0.088) c.globalAlpha = 0.72;
      sprite(c, z.kind, x - chomp * 12, cy - float, d, tilt);
      c.restore();
      if (z.slowUntil > t) {
        for (let j = 0; j < 3; j++) {
          const X1 = x - 25 + j * 26,
            Y1 = y + 35 + Math.cos(t * 5 + j) * 2;
          sparkle(c, X1, Y1, 9, "#baf8ff");
        }
      }
      if (z.hp < z.maxHp || data.boss) hp(c, x, y + 42 - d, z.hp / z.maxHp, 52 * data.scale, false);
    }
    drawShot(c, s) {
      const x = center(s.x),
        y = line(s.row) - 4;
      if (s.kind === "orchid") {
        stroke(c, [x - 57, y, x, y], "#f85419a6", 15);
        stroke(c, [x - 35, y, x + 12, y], "#ffbe1e", 9);
        stroke(c, [x - 12, y - 7, x + 14, y, x - 12, y + 7], "#fff488", 4);
      } else if (s.kind === "bell") {
        stroke(c, [x - 29, y, x, y], "#eaffffbc", 8);
        c.save();
        c.translate(x, y);
        c.rotate(PI / 4);
        box(c, -8, -8, 16, 16, 2, "#82e9ff", "#1475ac", 2);
        stroke(c, [-5, -4, 0, -4], "white", 3);
        c.restore();
      } else {
        stroke(c, [x - 20, y, x, y], "#84402b", 6);
        stroke(c, [x - 20, y, x, y], "#ffcf63", 3);
        stroke(c, [x - 19, y - 5, x - 10, y, x - 19, y + 5], "#4a8a25", 4);
        circle(c, x, y, 7, "#fb4f43", "#7c3317", 2);
        circle(c, x + 1, y - 3, 2.4, "#fff899");
      }
    }
    effects(c, t) {
      this.bits = this.bits.filter((p) => t - p.t < p.life);
      for (const a of this.bits) {
        const u = t - a.t,
          z = 1 - u / a.life;
        const xx = a.x + a.vx * u,
          yy = a.y + a.vy * u + 0.5 * a.g * u * u;
        c.save();
        c.globalAlpha = Math.min(1, 2 * z);
        c.translate(xx, yy);
        c.rotate(a.rot + u * 8);
        box(c, -a.size / 2, -a.size / 3, a.size * 1.2, a.size * 0.76, 1.5, a.color);
        c.restore();
      }
      this.fx = this.fx.filter((f) => t - f.t < f.life);
      for (const f of this.fx) {
        const k = (t - f.t) / f.life,
          p = 1 - k,
          x = f.x,
          y = f.y;
        c.save();
        c.globalAlpha = Math.min(1, p * 2);
        switch (f.type) {
          case "spark":
            sparkle(c, x - 20, y, 21 * p, "#fff6ba");
            break;
          case "puff":
            for (let j = 0; j < 6; j++)
              circle(
                c,
                x + Math.sin(j * 1.05) * 38 * k,
                y - 22 * k + Math.cos(j * 1.05) * 38 * k,
                19 * p,
                "#ece0efbe"
              );
            break;
          case "ripple":
            circle(c, x, y + 12, 29 + 34 * k, null, f.color, 5 * p);
            break;
          case "number":
            label(c, f.txt, x, y - 40 - k * 35, 20, f.color, "#244720", 5);
            break;
          case "burst":
            circle(c, W / 2, H - 82, k * 1070, "#fff48027", "#fff9a5", 22 * p);
            break;
          case "dragon":
            circle(c, x, y, 40 + 150 * k, "#ffaf2d51", "#ff7133", 14 * p);
            for (let j = 0; j < 10; j++) {
              const xx = x + Math.sin(j * 0.629) * 114 * k,
                yy = y + Math.cos(j * 0.629) * 99 * k;
              circle(c, xx, yy, 48 * p, "#ff562bea", "#ffc332", 5 * p);
              circle(c, xx, yy, 32 * p, "#fff39a");
            }
            sparkle(c, x, y, 90 * p, "#fff8c0");
            break;
          case "wind":
            for (let i = 0; i < 6; i++) {
              const xx = X - 60 + k * 1410 - i * 39,
                yy = y + Math.sin(k * 19 + i) * 32;
              stroke(c, [xx - 130, yy, xx, yy, xx + 15, yy - 10, xx + 8, yy - 18], "#e3ffffbd", 5);
            }
            break;
          case "acid":
            circle(c, f.from + (x - f.from) * k, y - 70 * Math.sin(k * PI), 11, "#c065f6", "#572863", 3);
            break;
          case "bolt":
            for (let j = 1; j < f.points.length; j++) {
              const a = f.points[j - 1],
                b = f.points[j],
                pts = [];
              for (let i = 0; i <= 12; i++) {
                const l = i / 12;
                pts.push(
                  center(a.x + (b.x - a.x) * l),
                  line(a.row + (b.row - a.row) * l) + (i % 2 ? Math.sin(i + 24 * k) * 16 : 0)
                );
              }
              stroke(c, pts, "#f39826", 10 * p + 2);
              stroke(c, pts, "#fffca4", 7 * p + 1);
              stroke(c, pts, "#fff", 3 * p);
            }
            break;
          case "breach":
            box(c, 20, y - CH / 2, 230, CH, 18, "#e9352e61");
            label(c, "−" + f.amount, 113, y - k * 26, 39, "#fff5c4", "#942820", 6);
            break;
        }
        c.restore();
      }
    }
    draw(g, now) {
      const c = this.c,
        t = g.t,
        anim = g.phase === "ready" ? now : t;
      c.clearRect(0, 0, W, H);
      c.drawImage(this.tiles, 0, 0, W, H);
      c.save();
      if (!this.reduce && this.shake > t) {
        const s = (this.shake - t) * 14;
        c.translate(Math.sin(t * 92) * s, Math.cos(t * 81) * s);
      }
      const dark = this.level.theme === "night" || this.level.theme === "midnight";
      if (dark) {
        for (let i = 0; i < 37; i++) {
          const x = ((i * 251) % 1360) + 37 + 20 * Math.sin(i + t * 0.67),
            y = 86 + ((i * 109) % 533) + 14 * Math.sin(1.1 * t + i);
          circle(c, x, y, 2.2 + Math.cos(i + anim * 2), "#efff8a9d");
        }
      }
      this.guide(c, g, anim);
      this.connections(c, g, anim);
      const ping = g.signal;
      for (let row = 0; row < R.ROWS; row++) {
        for (const p of g.plants) if (p.row === row) this.drawPlant(c, p, t, g.burstEnd > t);
        const pack = g.enemies.filter((z) => z.row === row).sort((a, b) => b.x - a.x);
        for (let i = 0; i < pack.length; i++) {
          const crowded = i > 0 && pack[i - 1].x - pack[i].x < 0.6;
          this.drawEnemy(c, pack[i], t, crowded ? (i % 2 ? -10 : 7) : 0);
        }
        for (const s of g.shots) if (s.row === row) this.drawShot(c, s);
      }
      this.effects(c, t);
      const warnings = new Set();
      for (const incoming of g.upcoming(g.phase === "ready" ? 3.5 : 2.2)) {
        if (warnings.has(incoming.row) || g.enemies.some((z) => z.row === incoming.row && z.x > 7.75))
          continue;
        warnings.add(incoming.row);
        const x = 1328 + 3 * Math.sin(anim * 6),
          y = line(incoming.row);
        box(c, x - 38, y - 23, 81, 46, 21, "#481f21e8", "#ffbb42", 3);
        sprite(c, incoming.kind, x + 15, y, 51);
        label(c, "!", x - 18, y + 1, 29, "#ffdc54", "#681612");
      }
      if (ping) {
        const x = center(ping.col),
          y = line(ping.row);
        circle(c, x, y, 32 + 13 * Math.sin(t * 7), null, ownerColor[ping.owner], 4);
        label(c, "支援", x, y - 28, 21, "#fff", ping.owner === "fish" ? "#1d557a" : "#875017", 6);
      }
      if (this.hover && this.unit && this.unit !== "shovel") {
        c.save();
        c.globalAlpha = 0.73;
        sprite(c, this.unit, center(this.hover.col), line(this.hover.row) - 5, 91);
        c.restore();
      }
      if (this.preview && this.unit && !this.hover && this.unit !== "shovel") {
        c.save();
        c.globalAlpha = 0.83;
        sprite(c, this.unit, this.preview.x, this.preview.y, 85);
        c.restore();
      }
      c.restore();
    }
  }
  window.GardenArena = Arena;
})(window.GardenRules);
