(function () {
  "use strict";
  class SoundBank {
    constructor(opts) {
      this.opts = opts;
      this.music = new Audio(window.GardenAsset("audio/garden.mp3"));
      this.music.loop = true;
      this.music.preload = "none";
      this.started = false;
      this.voices = {};
      this.last = {};
      this.hidden = false;
      this.quiet = false;
      this.volume();
    }
    unlock() {
      if (this.started) return;
      this.started = true;
      this.volume();
    }
    volume() {
      const o = this.opts,
        off = o.mute || this.hidden;
      this.music.volume = 0.31 * (o.music / 100) * (this.quiet ? 0.46 : 1);
      if (off || !o.music) this.music.pause();
      else if (this.started && this.music.paused) this.music.play().catch(() => {});
      if (off || !o.effects) {
        for (const voices of Object.values(this.voices)) for (const a of voices) a.pause();
      }
    }
    play(name, gain = 0.65, rate = 1, delay = 60) {
      if (!this.started || this.opts.mute || !this.opts.effects || this.hidden) return;
      const time = performance.now();
      if (time - (this.last[name] ?? -1000) < delay) return;
      this.last[name] = time;
      const voices = (this.voices[name] ||= []);
      let a = voices.find((x) => x.paused || x.ended);
      if (!a && voices.length < 3) {
        a = new Audio(window.GardenAsset("audio/" + name + ".wav"));
        voices.push(a);
      }
      if (!a) return;
      a.currentTime = 0;
      a.volume = Math.min(1, (this.opts.effects / 100) * gain);
      a.preservesPitch = false;
      a.playbackRate = rate;
      a.play().catch(() => {});
    }
    event(e) {
      switch (e.type) {
        case "plant":
          this.play("plant", e.owner === "human" ? 0.72 : 0.4, e.owner === "human" ? 1.05 : 1.33);
          break;
        case "card":
          if (e.owner === "human" && e.t > 0) this.play("click", 0.44, 1.25);
          break;
        case "hit":
          this.play("pop", 0.13, 0.9 + Math.random() * 0.28, 165);
          break;
        case "uproot":
          this.play("splash", 0.48, 1.08);
          break;
        case "heal":
          this.play("chime", 0.13, 1.37, 1600);
          break;
        case "vanish":
          this.play("splash", 0.27, 1.48, 350);
          break;
        case "shot":
          this.play("shot", 0.055, 1.4, 330);
          break;
        case "bolt":
          this.play("shot", 0.15, 1.7, 450);
          break;
        case "charged":
          this.play("chime", 0.52, 1.4);
          break;
        case "wave":
          this.play("zombie", 0.56, 1);
          break;
        case "burst":
          this.play("gust", 0.73, 1.1);
          this.play("chime", 0.7);
          break;
        case "dragon":
          this.play("boom", 0.7, 1.14);
          break;
        case "wind":
          this.play("gust", 0.67, 1.25);
          break;
        case "breach":
          this.play("hit", 0.67, 0.83);
          break;
        case "ping":
          this.play("pop", 0.72, 1.5);
          break;
        case "end":
          if (e.phase === "won") this.play("chime", 0.82);
          else this.play("zombie", 0.8, 0.72);
          break;
      }
    }
  }
  window.GardenSound = SoundBank;
})();
