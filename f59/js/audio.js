// f59 砂鉄と磁石 — synthesized sound (Web Audio, no files)
(function () {
  'use strict';
  const F = window.F59;
  const AU = F.audio = { ctx: null, ok: false };

  AU.init = function () {
    try {
      if (AU.ctx) {
        if (AU.ctx.state !== 'running') AU.ctx.resume();
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = AU.ctx = new AC();
      const master = AU.master = ctx.createGain();
      master.gain.value = 0.8;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4;
      master.connect(comp); comp.connect(ctx.destination);
      // white noise buffer
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      AU.noise = buf;
      // continuous rustle bed
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1400;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4200; bp.Q.value = 0.6;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(hp); hp.connect(bp); bp.connect(g); g.connect(master);
      src.start();
      AU.rustle = g; AU.rustleBP = bp;
      // unlock (iOS)
      const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0);
      if (ctx.state !== 'running') ctx.resume();
      AU.ok = true;
      AU.lvl = 0;
    } catch (e) { AU.ok = false; }
  };

  function burst(t, dur, f0, f1, q, gain, type) {
    const ctx = AU.ctx;
    const src = ctx.createBufferSource(); src.buffer = AU.noise;
    const f = ctx.createBiquadFilter(); f.type = type || 'bandpass'; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    return { src, f, g, start: () => { src.connect(f); f.connect(g); g.connect(AU.master); src.start(t, Math.random() * 1.5, dur + 0.1); } };
  }

  // tiny grain clicks → "ざわざわ"
  function grain(level) {
    const ctx = AU.ctx, t = ctx.currentTime + Math.random() * 0.02;
    const dur = 0.008 + Math.random() * 0.03;
    const fr = 2500 + Math.random() * 6000;
    const b = burst(t, dur, fr, fr * (0.8 + Math.random() * 0.4), 1.2 + Math.random() * 2, 0, 'bandpass');
    const peak = (0.02 + Math.random() * 0.05) * level;
    b.g.gain.exponentialRampToValueAtTime(peak, t + 0.002);
    b.g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    b.start();
  }

  AU.update = function (dt, act, grow, holding) {
    if (!AU.ok || AU.ctx.state !== 'running') return;
    const ctx = AU.ctx;
    let lvl = Math.min(1, act * 0.55 + grow * 1.2);
    AU.lvl += (lvl - AU.lvl) * Math.min(1, dt * 6);
    AU.rustle.gain.setTargetAtTime(AU.lvl * 0.16, ctx.currentTime, 0.06);
    AU.rustleBP.frequency.setTargetAtTime(3200 + AU.lvl * 2500, ctx.currentTime, 0.1);
    let n = AU.lvl * 55 * dt;
    while (n > 0) {
      if (n < 1 && Math.random() > n) break;
      n -= 1;
      grain(0.4 + AU.lvl);
    }
  };

  // the big moment: sand stands up all at once
  AU.rise = function () {
    if (!AU.ok) return;
    const ctx = AU.ctx, t = ctx.currentTime;
    const b = burst(t, 1.6, 600, 7000, 0.9, 0, 'bandpass');
    b.g.gain.exponentialRampToValueAtTime(0.25, t + 0.9);
    b.g.gain.exponentialRampToValueAtTime(0.0001, t + 1.7);
    b.start();
    // sparkling grains
    for (let i = 0; i < 40; i++) {
      const tt = t + 0.3 + i * 0.03 + Math.random() * 0.05;
      const fr = 3000 + Math.random() * 7000;
      const c = burst(tt, 0.05, fr, fr, 6, 0, 'bandpass');
      c.g.gain.exponentialRampToValueAtTime(0.06 + Math.random() * 0.06, tt + 0.004);
      c.g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.05);
      c.start();
    }
    // a soft low bloom
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(55, t + 0.5); o.frequency.exponentialRampToValueAtTime(82, t + 1.5);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.0001, t + 0.5);
    og.gain.exponentialRampToValueAtTime(0.22, t + 0.9); og.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    o.connect(og); og.connect(AU.master); o.start(t + 0.5); o.stop(t + 2.5);
  };

  // the sculpture falls: "さらさら…"
  AU.collapse = function (big) {
    if (!AU.ok) return;
    const ctx = AU.ctx, t = ctx.currentTime;
    const amp = big ? 0.22 : 0.08;
    const b = burst(t, 1.4, 6500, 700, 0.7, 0, 'bandpass');
    b.g.gain.exponentialRampToValueAtTime(amp, t + 0.08);
    b.g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    b.start();
    const n = big ? 50 : 14;
    for (let i = 0; i < n; i++) {
      const tt = t + Math.random() * 1.0 * (big ? 1 : 0.6);
      const fr = 1500 + Math.random() * 5000;
      const c = burst(tt, 0.03, fr, fr * 0.7, 3, 0, 'bandpass');
      c.g.gain.exponentialRampToValueAtTime((0.03 + Math.random() * 0.05) * (big ? 1 : 0.6), tt + 0.003);
      c.g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.03);
      c.start();
    }
  };

  // magnet set down on the table
  AU.clack = function (v) {
    if (!AU.ok) return;
    const ctx = AU.ctx, t = ctx.currentTime;
    const a = Math.min(1, v) * 0.25;
    const b = burst(t, 0.06, 2400, 900, 2, 0, 'bandpass');
    b.g.gain.exponentialRampToValueAtTime(a, t + 0.003);
    b.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    b.start();
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 420;
    const og = ctx.createGain(); og.gain.setValueAtTime(a * 0.5, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(og); og.connect(AU.master); o.start(t); o.stop(t + 0.1);
  };
})();
