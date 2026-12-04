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

/* ---------- 遊びの音（どれも小さく、やさしく） ---------- */
function auTone(type, f0, f1, dur, vol, delay) {
  if (!auOk()) return;
  const c = AU.ctx, t = c.currentTime + (delay || 0);
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.9);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(AU.master); o.start(t); o.stop(t + dur + 0.02);
}
function auNoise(dur, vol, type, f0, f1, q, delay) {
  if (!auOk()) return;
  const c = AU.ctx, t = c.currentTime + (delay || 0);
  const s = noiseSrc(t, dur);
  const f = c.createBiquadFilter(); f.type = type || 'lowpass'; f.Q.value = q || 0.8;
  f.frequency.setValueAtTime(f0 || 1000, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(AU.master);
}
// 紙がやぶれそうな「ぴりっ」（こわくない小さな音）
function auRip() { for (let i = 0; i < 6; i++) auNoise(0.03, 0.09 + Math.random() * 0.05, 'bandpass', 2400 + Math.random() * 1800, 0, 3, i * 0.035 + Math.random() * 0.01); }
// テープを引き出して貼る「ぴーっ、ぺたっ」
function auTape() { auNoise(0.22, 0.1, 'bandpass', 1400, 3600, 2.5); auTone('sine', 1300, 1900, 0.18, 0.03); auThump(0.18); }
function auPat() { auNoise(0.06, 0.16, 'lowpass', 1200); auTone('sine', 320, 220, 0.08, 0.06); }
// ばね「びよーん」
function auBoing() {
  if (!auOk()) return;
  const c = AU.ctx, t = c.currentTime;
  const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(520, t + 0.35);
  const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 16; lg.gain.value = 45; l.connect(lg); lg.connect(o.frequency);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.13, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
  o.connect(g); g.connect(AU.master); o.start(t); o.stop(t + 0.62); l.start(t); l.stop(t + 0.62);
}
function auBoop(f) { auTone('sine', f || 520, (f || 520) * 1.5, 0.12, 0.1); }
// ひつじ「めぇ」
function auBleat() {
  if (!auOk()) return;
  const c = AU.ctx, t = c.currentTime, f0 = 300 + Math.random() * 60;
  const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * 0.92, t + 0.5);
  const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 8; lg.gain.value = 14; l.connect(lg); lg.connect(o.frequency);
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 1.6;
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
  o.connect(f); f.connect(g); g.connect(AU.master); o.start(t); o.stop(t + 0.6); l.start(t); l.stop(t + 0.6);
}
// お城のかね
function auBell() { for (const [f, v] of [[523, 0.09], [1052, 0.04], [1570, 0.025]]) auTone('sine', f, f, 1.6, v); }
function auSplash(big) { auNoise(big ? 0.6 : 0.3, big ? 0.24 : 0.14, 'lowpass', big ? 2600 : 1800, 400); }
// 船の汽笛「ぽー」
function auHorn() { auTone('triangle', 196, 196, 0.9, 0.11); auTone('triangle', 247, 247, 0.9, 0.06); }
function auPoof() { auNoise(0.35, 0.2, 'lowpass', 900, 250); }
function auFirework() { auNoise(0.06, 0.12, 'lowpass', 1500); for (let i = 0; i < 5; i++) auTone('sine', 1800 + Math.random() * 1600, 0, 0.25, 0.018, 0.1 + i * 0.05); }
function auSparkle() { [1568, 1976, 2349, 3136].forEach((f, i) => auTone('sine', f, f, 0.5, 0.035, i * 0.07)); }
function auCrumble() { for (let i = 0; i < 9; i++) auNoise(0.04, 0.08, 'lowpass', 1800 + Math.random() * 800, 0, 1, i * 0.04 + Math.random() * 0.02); }
function auSqueak() { auTone('sine', 900 + Math.random() * 200, 1500, 0.08, 0.04); }
function auClick(on) { auTone('sine', on ? 880 : 620, on ? 1320 : 520, 0.08, 0.06); }
function auCreak() { auTone('triangle', 140, 110, 0.35, 0.05); auNoise(0.3, 0.04, 'bandpass', 600, 900, 4); }
function auSlide() { auNoise(0.7, 0.1, 'lowpass', 700, 300); }
function auPon() { auTone('sine', 660, 990, 0.14, 0.09); }
function auFlip() { auTone('sine', 300, 700, 0.25, 0.07); auTone('sine', 700, 420, 0.25, 0.05, 0.22); auWhoosh(0.7, 0.25); }
function auFanfare() { [523, 659, 784, 1047, 1319].forEach((f, i) => auTone('triangle', f, f, 0.9, 0.06, i * 0.12)); setTimeout(() => auChime(0), 700); }
