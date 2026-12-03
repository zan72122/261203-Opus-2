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
      // continuous hum for the shaking tray ("ぶるぶる") and the sinking magnet
      const hsrc = ctx.createBufferSource(); hsrc.buffer = buf; hsrc.loop = true;
      const hlp = ctx.createBiquadFilter(); hlp.type = 'bandpass'; hlp.frequency.value = 180; hlp.Q.value = 1.2;
      const hg = ctx.createGain(); hg.gain.value = 0;
      hsrc.connect(hlp); hlp.connect(hg); hg.connect(master); hsrc.start();
      AU.hum = hg; AU.humF = hlp;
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

  // a soft bell-like note
  function tone(f, t, dur, amp, type) {
    const ctx = AU.ctx;
    const o = ctx.createOscillator(); o.type = type || 'sine'; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2.76;
    const g = ctx.createGain(), g2 = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(amp, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g2.gain.setValueAtTime(0.0001, t); g2.gain.exponentialRampToValueAtTime(amp * 0.25, t + 0.008); g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.35);
    o.connect(g); g.connect(AU.master); o2.connect(g2); g2.connect(AU.master);
    o.start(t); o.stop(t + dur + 0.05); o2.start(t); o2.stop(t + dur + 0.05);
  }
  function tick(t, f, amp, dur) {
    const c = burst(t, dur || 0.03, f, f * 0.7, 3, 0, 'bandpass');
    c.g.gain.exponentialRampToValueAtTime(amp, t + 0.003);
    c.g.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 0.03));
    c.start();
  }
  const NOTE = (n) => 523.25 * Math.pow(2, n / 12);   // C5 based

  // knocking the enamel tray ("コン")
  AU.knock = function (str) {
    if (!AU.ok) return;
    const ctx = AU.ctx, t = ctx.currentTime, a = 0.1 + 0.15 * Math.min(1, str);
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(330, t); o.frequency.exponentialRampToValueAtTime(250, t + 0.12);
    const og = ctx.createGain(); og.gain.setValueAtTime(a, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(og); og.connect(AU.master); o.start(t); o.stop(t + 0.2);
    tone(1180, t, 0.25, a * 0.25);
    const b = burst(t, 0.05, 1800, 900, 1.5, 0, 'bandpass');
    b.g.gain.exponentialRampToValueAtTime(a * 0.6, t + 0.003); b.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); b.start();
    // grains hopping
    for (let i = 0; i < 10; i++) tick(t + 0.03 + Math.random() * 0.15, 3000 + Math.random() * 5000, 0.02 + Math.random() * 0.03);
  };
  AU.setHum = function (lvl, f) {
    if (!AU.ok) return;
    AU.hum.gain.setTargetAtTime(lvl * 0.35, AU.ctx.currentTime, 0.05);
    AU.humF.frequency.setTargetAtTime(f || 180, AU.ctx.currentTime, 0.1);
  };
  // turning the magnet over ("くるん")
  AU.flip = function (big) {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    const b = burst(t, 0.35, 900, 3200, 1.4, 0, 'bandpass');
    b.g.gain.exponentialRampToValueAtTime(0.09, t + 0.12); b.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35); b.start();
    tone(NOTE(7), t + 0.05, 0.3, 0.07); tone(NOTE(big ? 14 : 12), t + 0.16, 0.4, 0.07);
  };
  // blue side over the sand: an airy "ふわーっ"
  AU.whoosh = function () {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    const b = burst(t, 0.9, 5000, 1200, 0.8, 0, 'bandpass');
    b.g.gain.exponentialRampToValueAtTime(0.1, t + 0.2); b.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9); b.start();
  };
  // a lump falls off ("ぽろっ") / lands ("ぽと")
  AU.drop = function () {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    const o = AU.ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(520, t); o.frequency.exponentialRampToValueAtTime(260, t + 0.12);
    const g = AU.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.14, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.connect(g); g.connect(AU.master); o.start(t); o.stop(t + 0.2);
    for (let i = 0; i < 6; i++) tick(t + Math.random() * 0.08, 2500 + Math.random() * 3000, 0.03);
  };
  AU.plop = function (v) {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    const b = burst(t, 0.08, 1400, 500, 1.2, 0, 'bandpass');
    b.g.gain.exponentialRampToValueAtTime(0.05 + 0.1 * v, t + 0.005); b.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08); b.start();
  };
  // the clump bursts ("ぽふっ")
  AU.burst = function () {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    const b = burst(t, 0.5, 2500, 400, 0.7, 0, 'bandpass');
    b.g.gain.exponentialRampToValueAtTime(0.22, t + 0.02); b.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5); b.start();
    for (let i = 0; i < 24; i++) tick(t + 0.05 + Math.random() * 0.6, 1500 + Math.random() * 4000, 0.03 + Math.random() * 0.03);
    tone(NOTE(-5), t, 0.3, 0.08);
  };
  // the poles touched the sand: everything jumps up and sticks ("ずずっ…ぽふん")
  AU.clump = function () {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    const b = burst(t, 0.45, 600, 4000, 0.8, 0, 'bandpass');
    b.g.gain.exponentialRampToValueAtTime(0.2, t + 0.35); b.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5); b.start();
    const o = AU.ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(180, t + 0.4); o.frequency.exponentialRampToValueAtTime(120, t + 0.7);
    const g = AU.ctx.createGain(); g.gain.setValueAtTime(0.0001, t + 0.4); g.gain.exponentialRampToValueAtTime(0.25, t + 0.43); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
    o.connect(g); g.connect(AU.master); o.start(t + 0.4); o.stop(t + 0.8);
    tone(NOTE(-12), t + 0.45, 0.5, 0.06); tone(NOTE(-9), t + 0.6, 0.5, 0.05);
  };
  // the clump is all gone: light again ("ほっ")
  AU.light = function () {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    tone(NOTE(0), t, 0.35, 0.07); tone(NOTE(4), t + 0.09, 0.35, 0.07); tone(NOTE(7), t + 0.18, 0.5, 0.08);
  };
  // sand jumping out over the rim
  AU.spill = function (p) {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    const b = burst(t, 0.6, 7000, 2000, 0.8, 0, 'bandpass');
    b.g.gain.exponentialRampToValueAtTime(0.06 + 0.04 * p, t + 0.05); b.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6); b.start();
    for (let i = 0; i < 14 * p; i++) tick(t + 0.3 + Math.random() * 0.5, 2500 + Math.random() * 4000, 0.02 + Math.random() * 0.03);
  };
  // everything spilt is back ("しゅるる… ぴかっ")
  AU.tidy = function () {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    tone(NOTE(7), t, 0.3, 0.06); tone(NOTE(12), t + 0.1, 0.5, 0.07);
  };
  // something iron jumps up and sticks ("カチン")
  AU.clink = function (v) {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    tone(2350, t, 0.25, 0.09 * v, 'triangle'); tone(3100, t + 0.005, 0.2, 0.05 * v);
    const b = burst(t, 0.03, 6000, 4000, 2, 0, 'bandpass');
    b.g.gain.exponentialRampToValueAtTime(0.1 * v, t + 0.002); b.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03); b.start();
  };
  // placed on the shelf ("ポン♪")
  AU.place = function (first) {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    tone(NOTE(0), t, 0.3, 0.08); tone(NOTE(7), t + 0.1, 0.35, 0.08);
    if (first) { tone(NOTE(12), t + 0.2, 0.5, 0.09); tone(NOTE(16), t + 0.3, 0.7, 0.07); }
  };
  AU.badge = function (grade) {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime + 0.05;
    tone(NOTE(grade === 3 ? 12 : 9), t, 0.4, 0.05); tone(NOTE(grade === 3 ? 19 : 14), t + 0.08, 0.5, 0.05);
  };
  // results of the big moment
  AU.grade = function (g) {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    if (g === 3) { [0, 4, 7, 12, 16].forEach((n, i) => tone(NOTE(n), t + i * 0.09, 0.9, 0.08)); for (let i = 0; i < 16; i++) tone(NOTE(19 + (i % 5) * 2), t + 0.5 + i * 0.05, 0.2, 0.02); }
    else if (g === 2) { tone(NOTE(0), t, 0.5, 0.07); tone(NOTE(7), t + 0.12, 0.6, 0.07); }
    else {
      // "ぽわん" — a little deflated, not sad
      const o = AU.ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(NOTE(4), t); o.frequency.exponentialRampToValueAtTime(NOTE(-3), t + 0.5);
      const gg = AU.ctx.createGain(); gg.gain.setValueAtTime(0.0001, t); gg.gain.exponentialRampToValueAtTime(0.08, t + 0.03); gg.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      o.connect(gg); gg.connect(AU.master); o.start(t); o.stop(t + 0.65);
    }
  };
  // fireworks: the standing sand flies outward ("ぱーん")
  AU.pop = function () {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    const b = burst(t, 0.25, 3000, 800, 0.9, 0, 'bandpass');
    b.g.gain.exponentialRampToValueAtTime(0.2, t + 0.01); b.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25); b.start();
    for (let i = 0; i < 20; i++) tone(NOTE(12 + ((Math.random() * 12) | 0)), t + 0.15 + i * 0.04, 0.25, 0.025);
  };
  // a pattern was recognised (dots, swirl, flower)
  AU.twinkle = function () {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    [12, 16, 19, 24].forEach((n, i) => tone(NOTE(n), t + i * 0.07, 0.4, 0.05));
  };
  // a footprint ("ちょん") — pitch rises as it grows; topples with "ころん"
  AU.stamp = function (h) {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    tone(NOTE(2 + Math.min(10, h * 3)), t, 0.18, 0.05);
    for (let i = 0; i < 4; i++) tick(t + Math.random() * 0.05, 3000 + Math.random() * 4000, 0.025);
  };
  AU.topple = function () {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    tone(NOTE(7), t, 0.15, 0.06); tone(NOTE(2), t + 0.1, 0.25, 0.06);
    const b = burst(t + 0.05, 0.4, 5000, 900, 0.8, 0, 'bandpass');
    b.g.gain.exponentialRampToValueAtTime(0.07, t + 0.1); b.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45); b.start();
  };
  AU.fanfare = function () {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    [0, 4, 7, 12, 7, 12, 16, 19, 24].forEach((n, i) => tone(NOTE(n), t + i * 0.11, 0.7, 0.07));
  };
  AU.hop = function (n) {
    if (!AU.ok) return;
    const t = AU.ctx.currentTime;
    tone(NOTE(n || 9), t, 0.2, 0.05);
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
