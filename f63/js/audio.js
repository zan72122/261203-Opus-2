'use strict';
/* =========================================================
   f63 — 音（WebAudio で合成。外部ファイルなし）
   紙のこすれ・板が着地する音・紙が起き上がる音・やさしいチャイム
   ========================================================= */
const AU = { ctx: null, master: null, noise: null, lastPop: 0 };
function auInit() {
  try {
    if (AU.ctx) { if (AU.ctx.state !== 'running' && AU.ctx.resume) AU.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = new AC(); AU.ctx = c;
    AU.master = c.createGain(); AU.master.gain.value = 0.55;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    AU.master.connect(comp); comp.connect(c.destination);
    const len = c.sampleRate * 2, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = last * 0.6 + w * 0.4; d[i] = w * 0.6 + last * 0.4; }
    AU.noise = b;
    const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, c.sampleRate); s.connect(c.destination); s.start(0);
  } catch (e) { AU.ctx = null; }
}
function auOk() { return AU.ctx && AU.ctx.state === 'running'; }
function noiseSrc(t, dur) {
  const s = AU.ctx.createBufferSource(); s.buffer = AU.noise;
  s.start(t, Math.random() * 1.2, dur + 0.05); return s;
}
// ページをめくる「さらっ」
function auWhoosh(dur, vol) {
  if (!auOk()) return;
  const c = AU.ctx, t = c.currentTime; dur = dur || 0.9; vol = vol || 0.32;
  const s = noiseSrc(t, dur);
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8;
  bp.frequency.setValueAtTime(700, t); bp.frequency.exponentialRampToValueAtTime(2600, t + dur * 0.55); bp.frequency.exponentialRampToValueAtTime(900, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  // 紙のゆらぎ
  const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 13; lg.gain.value = vol * 0.35;
  lfo.connect(lg); lg.connect(g.gain); lfo.start(t); lfo.stop(t + dur);
  s.connect(bp); bp.connect(g); g.connect(AU.master);
}
// 紙がパッと立つ音
function auPop(vol) {
  if (!auOk()) return;
  const c = AU.ctx, t = c.currentTime;
  if (t - AU.lastPop < 0.045) return; AU.lastPop = t;
  vol = vol || 0.22;
  const s = noiseSrc(t, 0.09);
  const hp = c.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 1800 + Math.random() * 1600; hp.Q.value = 1.4;
  const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
  s.connect(hp); hp.connect(g); g.connect(AU.master);
  const o = c.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(240 + Math.random() * 80, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.06);
  const og = c.createGain(); og.gain.setValueAtTime(vol * 0.4, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  o.connect(og); og.connect(AU.master); o.start(t); o.stop(t + 0.08);
}
// 厚紙が着地する「ぱたん」
function auThump(vol) {
  if (!auOk()) return;
  const c = AU.ctx, t = c.currentTime; vol = vol || 0.5;
  const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.18);
  const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  o.connect(g); g.connect(AU.master); o.start(t); o.stop(t + 0.25);
  const s = noiseSrc(t, 0.12);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
  const ng = c.createGain(); ng.gain.setValueAtTime(vol * 0.5, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  s.connect(lp); lp.connect(ng); ng.connect(AU.master);
}
// ひらいた瞬間のきらきら
function auChime(kind) {
  if (!auOk()) return;
  const c = AU.ctx, t0 = c.currentTime + 0.05;
  const sets = [[784, 988, 1175, 1568], [659, 880, 1047, 1319], [587, 784, 988, 1175]];
  const notes = sets[(kind || 0) % sets.length];
  notes.forEach((f, i) => {
    const t = t0 + i * 0.11;
    for (const [mul, v] of [[1, 0.12], [2.01, 0.035], [3.0, 0.015]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * mul;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
      o.connect(g); g.connect(AU.master); o.start(t); o.stop(t + 1.5);
    }
  });
}
