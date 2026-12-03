// f54 藍染め — 合成音（外部ファイルなし）
'use strict';
(function (F) {
  const A = F.Audio = { ctx: null };

  A.init = function () {
    if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    let c;
    try { c = new AC(); } catch (e) { return; }
    A.ctx = c;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 3;
    A.master = c.createGain(); A.master.gain.value = 0.9;
    A.master.connect(comp); comp.connect(c.destination);
    const len = c.sampleRate * 2;
    const b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    A.noise = b;
    // ブラウンノイズ（風）
    const b2 = c.createBuffer(1, len, c.sampleRate), d2 = b2.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d2[i] = last * 3.5; }
    A.brown = b2;
    // iOS の無音解除
    const o = c.createBufferSource(); o.buffer = c.createBuffer(1, 1, 22050); o.connect(c.destination); o.start(0);
    if (c.state === 'suspended') c.resume();
  };

  function now() { return A.ctx.currentTime; }
  function env(g, t, a, peak, dec) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }

  // 布が液に沈む「とぷん」
  A.splash = function (s) {
    if (!A.ctx) return;
    const c = A.ctx, t = now();
    s = s || 1;
    const n = c.createBufferSource(); n.buffer = A.noise;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(1400, t); bp.frequency.exponentialRampToValueAtTime(260, t + 0.7);
    const g = c.createGain(); env(g, t, 0.015, 0.32 * s, 0.8);
    n.connect(bp); bp.connect(g); g.connect(A.master);
    n.start(t, Math.random()); n.stop(t + 1);
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(210, t + 0.02); o.frequency.exponentialRampToValueAtTime(70, t + 0.32);
    const g2 = c.createGain(); env(g2, t + 0.02, 0.02, 0.28 * s, 0.35);
    o.connect(g2); g2.connect(A.master); o.start(t); o.stop(t + 0.5);
  };

  // しずく「ぽちゃ」— 泡の共鳴で音程が上がる
  A.drip = function (size) {
    if (!A.ctx) return;
    const c = A.ctx, t = now();
    const f = 700 + Math.random() * 700 - (size || 0) * 3000;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(Math.max(300, f), t);
    o.frequency.exponentialRampToValueAtTime(Math.max(500, f) * 1.9, t + 0.06);
    const g = c.createGain(); env(g, t, 0.004, 0.06 + Math.random() * 0.04, 0.09);
    o.connect(g); g.connect(A.master); o.start(t); o.stop(t + 0.15);
  };

  // 引き上げたときに流れ落ちる液の音
  A.pour = function (dur) {
    if (!A.ctx) return;
    const c = A.ctx, t = now();
    const n = c.createBufferSource(); n.buffer = A.noise; n.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 0.6;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.10, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(bp); bp.connect(lp); lp.connect(g); g.connect(A.master);
    n.start(t, Math.random()); n.stop(t + dur + 0.1);
  };

  // 甕の底から上がってくる小さな泡
  A.blub = function () {
    if (!A.ctx) return;
    const c = A.ctx, t = now();
    const o = c.createOscillator(); o.type = 'sine';
    const f = 160 + Math.random() * 120;
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.6, t + 0.08);
    const g = c.createGain(); env(g, t, 0.01, 0.05, 0.12);
    o.connect(g); g.connect(A.master); o.start(t); o.stop(t + 0.2);
  };

  // 色が変わっていくときの、そっと広がる響き
  A.bloom = function (level) {
    if (!A.ctx) return;
    const c = A.ctx, t = now();
    const base = [261.63, 329.63, 392.0, 523.25];
    const shift = [1, 1.0, 0.8909, 0.8409][Math.min(3, level || 0)];
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06, t + 2.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 9);
    lp.connect(g); g.connect(A.master);
    base.forEach((f, i) => {
      const o = c.createOscillator(); o.type = i % 2 ? 'sine' : 'triangle';
      o.frequency.value = f * shift; o.detune.value = (Math.random() - 0.5) * 8;
      const og = c.createGain(); og.gain.value = 0.25;
      o.connect(og); og.connect(lp); o.start(t + i * 0.35); o.stop(t + 9.5);
    });
  };

  // 風（干し場）
  A.windStart = function () {
    if (!A.ctx || A.windG) return;
    const c = A.ctx;
    const n = c.createBufferSource(); n.buffer = A.brown; n.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500; lp.Q.value = 0.7;
    const g = c.createGain(); g.gain.value = 0.0001;
    n.connect(lp); lp.connect(g); g.connect(A.master); n.start();
    A.windN = n; A.windG = g; A.windF = lp;
  };
  A.windSet = function (v) {
    if (!A.windG) return;
    const t = now();
    A.windG.gain.setTargetAtTime(0.03 + 0.12 * v, t, 0.3);
    A.windF.frequency.setTargetAtTime(280 + 700 * v, t, 0.3);
  };
  A.windStop = function () {
    if (!A.windG) return;
    const t = now(), n = A.windN;
    A.windG.gain.setTargetAtTime(0.0001, t, 0.4);
    setTimeout(() => { try { n.stop(); } catch (e) { } }, 2000);
    A.windG = null; A.windN = null;
  };

  // 遠くの小鳥
  A.bird = function () {
    if (!A.ctx) return;
    const c = A.ctx, t0 = now();
    const notes = 2 + Math.floor(Math.random() * 3), f0 = 2600 + Math.random() * 900;
    for (let k = 0; k < notes; k++) {
      const t = t0 + k * (0.11 + Math.random() * 0.05);
      const o = c.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 1.35, t + 0.05); o.frequency.exponentialRampToValueAtTime(f0 * 0.9, t + 0.09);
      const g = c.createGain(); env(g, t, 0.01, 0.025, 0.08);
      o.connect(g); g.connect(A.master); o.start(t); o.stop(t + 0.12);
    }
  };

  // ---------------------------------------------------------------- 追加の音（どれも小さくやさしい音）
  function tone(type, f0, f1, t, a, dur, vol) {
    const c = A.ctx, o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
    const g = c.createGain(); env(g, t, a, vol, dur);
    o.connect(g); g.connect(A.master); o.start(t); o.stop(t + a + dur + 0.05);
  }
  function hiss(t, f0, f1, q, dur, vol) {
    const c = A.ctx, n = c.createBufferSource(); n.buffer = A.noise;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q;
    bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); env(g, t, 0.01, vol, dur);
    n.connect(bp); bp.connect(g); g.connect(A.master); n.start(t, Math.random()); n.stop(t + dur + 0.1);
  }
  // 糸でくくる「きゅっ」（巻き数で高く）
  A.tie = function (k) {
    if (!A.ctx) return;
    const t = now(), f = 520 * Math.pow(1.19, (k || 1) - 1);
    tone('triangle', f, f * 1.5, t, 0.008, 0.09, 0.07);
    tone('sine', f * 1.5, f * 2, t + 0.07, 0.006, 0.07, 0.05);
  };
  // くしゃくしゃ（長押しの間）
  A.crinkle = function () {
    if (!A.ctx) return;
    const t = now(); hiss(t, 3000 + Math.random() * 2000, 1800, 1.4, 0.06, 0.05);
  };
  // ほどく「ぽんっ・しゅるる」
  A.untie = function () {
    if (!A.ctx) return;
    const t = now();
    tone('sine', 380, 900, t, 0.005, 0.12, 0.12);
    hiss(t + 0.05, 5000, 1500, 2, 0.35, 0.04);
  };
  // 竿をつつく「かたっ」
  A.knock = function (k) {
    if (!A.ctx) return;
    const t = now();
    tone('square', 240 - (k || 0) * 30, 150, t, 0.002, 0.06, 0.04);
    hiss(t, 1800, 900, 3, 0.05, 0.08);
  };
  // 水をかける「ばしゃっ」
  A.water = function (s) {
    if (!A.ctx) return;
    const t = now(); s = s || 1;
    hiss(t, 2600, 700, 0.7, 0.45, 0.22 * s);
    tone('sine', 600, 300, t, 0.01, 0.15, 0.05 * s);
  };
  // 柄杓ですくう「ちゃぷ」／からっぽ「こん」
  A.scoop = function (empty) {
    if (!A.ctx) return;
    const t = now();
    if (empty) tone('triangle', 330, 300, t, 0.003, 0.12, 0.08);
    else { tone('sine', 500, 900, t, 0.005, 0.08, 0.06); hiss(t, 1500, 1100, 1, 0.12, 0.05); }
  };
  // こする・ふく「きゅっきゅっ」
  A.rub = function () {
    if (!A.ctx) return;
    const t = now(); hiss(t, 1600 + Math.random() * 600, 2400, 3, 0.07, 0.05);
  };
  // かき混ぜる「ぐるぐる」
  A.stir = function () {
    if (!A.ctx) return;
    const t = now(), c = A.ctx;
    const n = c.createBufferSource(); n.buffer = A.brown; n.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t);
    for (let k = 0; k < 4; k++) { g.gain.exponentialRampToValueAtTime(0.25, t + k * 0.45 + 0.2); g.gain.exponentialRampToValueAtTime(0.05, t + k * 0.45 + 0.42); }
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2);
    n.connect(lp); lp.connect(g); g.connect(A.master); n.start(t); n.stop(t + 2.1);
    for (let k = 0; k < 4; k++) setTimeout(() => A.blub(), 200 + k * 380);
  };
  // きれいになった「きらん」
  A.sparkle = function () {
    if (!A.ctx) return;
    const t = now();
    [1318.5, 1760, 2093].forEach((f, i) => tone('sine', f, 0, t + i * 0.07, 0.005, 0.35, 0.035));
  };
  // できあがりの合図。grade 0..2 で音の数と明るさが変わる（どれもやさしい）
  A.chime = function (grade) {
    if (!A.ctx) return;
    const t = now();
    const sets = [[392, 523.25], [392, 523.25, 659.25], [523.25, 659.25, 783.99, 1046.5, 1318.5]];
    sets[Math.max(0, Math.min(2, grade))].forEach((f, i) => {
      tone('triangle', f, 0, t + i * 0.16, 0.01, 0.9, 0.05);
      tone('sine', f * 2, 0, t + i * 0.16, 0.01, 0.6, 0.015);
    });
  };
  // 竿から外れて「するっ」
  A.slip = function () {
    if (!A.ctx) return;
    const t = now(); hiss(t, 900, 3200, 1.5, 0.35, 0.06); tone('sine', 700, 350, t, 0.01, 0.3, 0.04);
  };
})(window.F54);
