'use strict';
// WebAudio で合成するやさしい効果音（外部ファイルなし）
F60.Sound = (function () {
  let ac = null, master = null, noiseBuf = null;
  let pourGain = null, rollGain = null, rollFilter = null;
  let lastBlip = 0;

  function init() {
    if (ac) { if (ac.state !== 'running') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ac = new AC(); } catch (e) { ac = null; return; }
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4;
    master = ac.createGain(); master.gain.value = 0.55;
    master.connect(comp); comp.connect(ac.destination);
    // ノイズバッファ（ピンク寄り）
    const len = ac.sampleRate * 2;
    noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029591; b1 = 0.985 * b1 + w * 0.032534; b2 = 0.95 * b2 + w * 0.048056;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.6;
    }
    // 注ぐ音ループ
    pourGain = ac.createGain(); pourGain.gain.value = 0;
    const ps = loopNoise();
    const pbp = ac.createBiquadFilter(); pbp.type = 'bandpass'; pbp.frequency.value = 900; pbp.Q.value = 0.8;
    const plp = ac.createBiquadFilter(); plp.type = 'lowpass'; plp.frequency.value = 2600;
    ps.connect(pbp); pbp.connect(plp); plp.connect(pourGain); pourGain.connect(master);
    // 転がす音ループ（ぬちゃっとした低いこすれ）
    rollGain = ac.createGain(); rollGain.gain.value = 0;
    const rs = loopNoise();
    rollFilter = ac.createBiquadFilter(); rollFilter.type = 'lowpass'; rollFilter.frequency.value = 500; rollFilter.Q.value = 2;
    rs.connect(rollFilter); rollFilter.connect(rollGain); rollGain.connect(master);
    if (ac.state !== 'running') ac.resume();
  }
  function loopNoise() {
    const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    s.loopStart = Math.random(); s.start(0, Math.random() * 1.5);
    return s;
  }
  const ok = () => ac && ac.state === 'running';

  function noiseBurst(freq, q, dur, vol, type) {
    if (!ok()) return;
    const t = ac.currentTime;
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  function tone(type, f0, f1, dur, vol, delay) {
    if (!ok()) return;
    const t = ac.currentTime + (delay || 0);
    const o = ac.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.012, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }

  return {
    init,
    fluff() { noiseBurst(1800 + Math.random() * 1200, 0.6, 0.35, 0.10); },
    // 泡のぷくっ
    blip(vol) {
      if (!ok()) return;
      const now = ac.currentTime; if (now - lastBlip < 0.045) return; lastBlip = now;
      const f = 500 + Math.random() * 900;
      tone('sine', f, f * (1.6 + Math.random()), 0.06 + Math.random() * 0.05, (vol || 0.05));
    },
    pop() { if (!ok()) return; const f = 1400 + Math.random() * 900; tone('sine', f, f * 2.2, 0.05, 0.07); noiseBurst(3500, 1.2, 0.06, 0.05); },
    setPour(v) { if (ok()) pourGain.gain.setTargetAtTime(v * 0.22, ac.currentTime, 0.08); },
    setRoll(v) {
      if (!ok()) return;
      rollGain.gain.setTargetAtTime(Math.min(v, 1) * 0.16, ac.currentTime, 0.06);
      rollFilter.frequency.setTargetAtTime(300 + v * 500, ac.currentTime, 0.06);
    },
    splash() { noiseBurst(1200, 0.7, 0.25, 0.07); },
    // ぎゅっ！（キュッと縮む音）
    kyu(p) {
      if (!ok()) return;
      tone('triangle', p * 0.55, p * 1.25, 0.2, 0.2);
      tone('sine', p * 1.1, p * 2.4, 0.14, 0.07, 0.02);
      tone('sine', 160, 70, 0.22, 0.22);
      noiseBurst(700, 1.5, 0.16, 0.05, 'lowpass');
    },
    shimmer() {
      if (!ok()) return;
      const ns = [1568, 1976, 2349, 2637, 3136];
      ns.forEach((f, i) => tone('sine', f, f * 1.01, 0.9, 0.035, i * 0.07));
    },
    note(f, vol) {
      if (!ok()) return;
      tone('sine', f, f * 0.995, 0.9, vol || 0.18);
      tone('sine', f * 4, f * 3.98, 0.25, (vol || 0.18) * 0.18);
      tone('sine', 150, 90, 0.12, 0.08);
    },
    thud(v) { if (!ok()) return; tone('sine', 140, 60, 0.18, 0.18 * (v || 1)); noiseBurst(400, 1, 0.1, 0.05 * (v || 1), 'lowpass'); },
    whoosh() { noiseBurst(600, 0.5, 0.6, 0.06); },
    // ちくっ（ニードル）：連打で音が上がる
    chiku(k) {
      if (!ok()) return;
      const f = 1900 + (k || 0) * 160;
      tone('sine', f, f * 1.5, 0.045, 0.05);
      noiseBurst(4200, 2, 0.04, 0.035, 'highpass');
      tone('sine', 220, 160, 0.06, 0.05);
    },
    // コツン（カチカチの玉）
    kotsun() { if (!ok()) return; tone('triangle', 900, 820, 0.09, 0.09); tone('sine', 1800, 1700, 0.05, 0.03); noiseBurst(2500, 3, 0.04, 0.04); },
    // ほろほろ（崩れる）：やさしく下がる
    horo() {
      if (!ok()) return;
      [660, 587, 494, 440].forEach((f, i) => tone('sine', f, f * 0.97, 0.22, 0.07, i * 0.09));
      noiseBurst(900, 0.5, 0.5, 0.05, 'lowpass');
    },
    // ぽふん（まとまる・混ざる）
    pofu(p) { if (!ok()) return; const f = p || 330; tone('sine', f, f * 1.5, 0.16, 0.12); noiseBurst(800, 0.7, 0.18, 0.05, 'lowpass'); },
    // ぷしゅー（しぼむ）
    pushu() {
      if (!ok()) return;
      const t = ac.currentTime;
      const s = ac.createBufferSource(); s.buffer = noiseBuf;
      const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 3;
      f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(400, t + 0.7);
      const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.04); g.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
      s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + 0.8);
      tone('sine', 880, 300, 0.6, 0.05);
    },
    // ぷく（ふくらむ）
    puku(k) { if (!ok()) return; const f = 300 + k * 500; tone('sine', f, f * 1.8, 0.09, 0.06); },
    // めぇ（ひつじ）：やわらかい合成声
    mee(p) {
      if (!ok()) return;
      const t = ac.currentTime, f0 = p || 330, dur = 0.55;
      const o = ac.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0 * 1.06, t); o.frequency.linearRampToValueAtTime(f0, t + dur);
      const lfo = ac.createOscillator(); lfo.frequency.value = 17; const lg = ac.createGain(); lg.gain.value = f0 * 0.05;
      lfo.connect(lg); lg.connect(o.frequency);
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1050; bp.Q.value = 2.2;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
      const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13, t + 0.06); g.gain.setValueAtTime(0.12, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(bp); bp.connect(lp); lp.connect(g); g.connect(master);
      o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
    },
    // スポンジのじゅわっ
    squish() { noiseBurst(500, 0.8, 0.3, 0.08, 'lowpass'); },
    drip() { if (!ok()) return; const f = 900 + Math.random() * 500; tone('sine', f, f * 1.9, 0.07, 0.05); },
    // 氷のカラン
    clink(v) { if (!ok()) return; const f = 2600 + Math.random() * 900; tone('sine', f, f * 1.01, 0.25, 0.05 * (v || 1)); tone('sine', f * 1.51, f * 1.5, 0.12, 0.025 * (v || 1)); },
    // ぼよん（もどる）
    boyon() { if (!ok()) return; tone('sine', 180, 420, 0.22, 0.13); tone('sine', 420, 260, 0.2, 0.06, 0.12); },
    // ぎゅー（押しつぶす）
    gyu() { if (!ok()) return; tone('triangle', 260, 170, 0.3, 0.08); noiseBurst(350, 1, 0.3, 0.05, 'lowpass'); },
    // 大成功のきらーん
    kira() {
      if (!ok()) return;
      [1046.5, 1318.5, 1568, 2093].forEach((f, i) => tone('sine', f, f * 1.003, 0.5, 0.05, i * 0.06));
    },
    // いまいちのぽふっ
    meh(p) { if (!ok()) return; tone('triangle', p * 0.5, p * 0.6, 0.18, 0.12); noiseBurst(500, 0.8, 0.15, 0.04, 'lowpass'); },
    // あふれる水のちょろちょろ
    trickle() { noiseBurst(2200 + Math.random() * 800, 2, 0.12, 0.04); },
  };
})();
