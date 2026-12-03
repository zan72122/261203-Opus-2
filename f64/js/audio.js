// f64 カービングキャンドル — WebAudio 合成音（外部ファイルなし）
(function () {
  'use strict';
  const F = window.F64;
  const PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0];

  const A = (F.audio = {
    ctx: null,
    master: null,
    noiseBuf: null,

    init() {
      try {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          this.ctx = new AC();
          this.master = this.ctx.createGain();
          this.master.gain.value = 0.5;
          const comp = this.ctx.createDynamicsCompressor();
          comp.threshold.value = -18;
          comp.ratio.value = 4;
          this.master.connect(comp);
          comp.connect(this.ctx.destination);
          const len = Math.floor(this.ctx.sampleRate * 1.2);
          const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
          const d = buf.getChannelData(0);
          for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
          this.noiseBuf = buf;
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();
      } catch (e) {
        this.ctx = null;
      }
    },

    ok() {
      return this.ctx && this.ctx.state === 'running';
    },

    tone(f0, f1, dur, type, vol, delay, attack) {
      if (!this.ok()) return;
      const c = this.ctx;
      const t = c.currentTime + (delay || 0);
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(f0, t);
      if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + (attack || 0.006));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(this.master);
      o.start(t);
      o.stop(t + dur + 0.05);
    },

    noise(dur, vol, ftype, f0, f1, q, delay, attack) {
      if (!this.ok()) return;
      const c = this.ctx;
      const t = c.currentTime + (delay || 0);
      const s = c.createBufferSource();
      s.buffer = this.noiseBuf;
      const fl = c.createBiquadFilter();
      fl.type = ftype;
      fl.Q.value = q || 1;
      fl.frequency.setValueAtTime(f0, t);
      if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + (attack || 0.02));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(fl);
      fl.connect(g);
      g.connect(this.master);
      s.start(t, Math.random() * 0.4);
      s.stop(t + dur + 0.05);
    },

    // とぷん（ロウに沈める）
    plunge() {
      this.tone(260, 95, 0.32, 'sine', 0.32);
      this.noise(0.45, 0.06, 'lowpass', 1200, 260, 0.8);
      for (let i = 0; i < 5; i++) {
        const f = 380 + Math.random() * 520;
        this.tone(f, f * 1.9, 0.07, 'sine', 0.06, 0.12 + i * 0.07 + Math.random() * 0.04);
      }
    },
    // しずく
    drip() {
      const f = 1250 + Math.random() * 700;
      this.tone(f, f * 0.55, 0.09, 'sine', 0.07);
    },
    // 引き上げ
    lift() {
      this.noise(0.35, 0.035, 'bandpass', 700, 1600, 1.5);
    },
    // ナイフ
    slice() {
      this.noise(0.26, 0.13, 'bandpass', 4200, 1700, 1.4, 0, 0.01);
      this.noise(0.12, 0.05, 'highpass', 6000, 0, 0.7, 0.02);
    },
    // くるん（花びら）
    curl(i) {
      const b = PENTA[(i * 2) % 6];
      this.tone(b, b, 0.5, 'triangle', 0.12, 0.0, 0.01);
      this.tone(b * 1.5, b * 1.5, 0.45, 'triangle', 0.08, 0.09, 0.01);
      this.tone(b * 2, b * 2, 0.55, 'sine', 0.07, 0.18, 0.01);
      this.tone(320, 640, 0.22, 'sine', 0.05);
    },
    // つやだし
    shine() {
      for (let i = 0; i < 8; i++) {
        const f = PENTA[(i + 3) % PENTA.length] * 1.0;
        this.tone(f, f, 0.6, 'sine', 0.06, i * 0.09, 0.01);
      }
    },
    // 点火
    light() {
      this.noise(0.6, 0.12, 'lowpass', 400, 2400, 0.7, 0, 0.05);
      this.tone(196, 392, 0.7, 'sine', 0.07, 0.05, 0.08);
    },
    // 余韻の和音
    chord() {
      const notes = [261.63, 329.63, 392.0, 523.25, 659.25];
      notes.forEach((f, i) => this.tone(f, f, 2.6, 'sine', 0.06, i * 0.12, 0.25));
    },
    // ろうそくに触れたとき
    bell(i) {
      const f = PENTA[i % PENTA.length];
      this.tone(f, f, 1.0, 'sine', 0.09, 0, 0.005);
      this.tone(f * 2.01, f * 2.01, 0.6, 'sine', 0.03, 0, 0.005);
    },
    pop() {
      this.tone(700, 1100, 0.08, 'sine', 0.07);
    },
  });
})();
