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
})(window.F54);
