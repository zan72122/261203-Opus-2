/* f70 金継ぎ — 効果音（Web Audio で合成。音声ファイルは使わない） */
(function () {
  'use strict';
  const F = window.F70;
  let ac = null, master = null, noise = null;
  let brushSrc = null, brushGain = null, brushLevel = 0;
  // 五音音階（D）
  const PENTA = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66, 1318.51, 1479.98, 1760.0, 1975.53, 2349.32, 2637.02];

  function init() {
    if (ac) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ac = new AC(); } catch (e) { return false; }
    master = ac.createGain();
    master.gain.value = 0.6;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 3.5;
    comp.attack.value = 0.004; comp.release.value = 0.2;
    master.connect(comp);
    comp.connect(ac.destination);
    const len = ac.sampleRate * 2;
    noise = ac.createBuffer(1, len, ac.sampleRate);
    const ch = noise.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    return true;
  }

  let unlocked = false;
  function unlock() {
    if (!init()) return;
    if (ac.state !== 'running') {
      const p = ac.resume();
      if (p && p.catch) p.catch(() => {});
    }
    if (!unlocked) {
      const b = ac.createBuffer(1, 1, 22050);
      const s = ac.createBufferSource();
      s.buffer = b; s.connect(ac.destination); s.start(0);
      unlocked = true;
    }
  }
  const ok = () => ac && ac.state === 'running';

  function tone(f, t0, peak, dec, type, att) {
    att = att || 0.004;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + att + dec);
    o.connect(g); g.connect(master);
    o.start(t0);
    o.stop(t0 + att + dec + 0.05);
  }
  function bell(f, t0, peak, dec) {
    dec = dec || 1.2;
    tone(f, t0, peak, dec);
    tone(f * 2.01, t0, peak * 0.35, dec * 0.5);
    tone(f * 3.02, t0, peak * 0.12, dec * 0.3);
  }
  function burst(t0, dur, freq, q, peak, type, f2) {
    const s = ac.createBufferSource();
    s.buffer = noise;
    const fl = ac.createBiquadFilter();
    fl.type = type || 'bandpass';
    fl.frequency.setValueAtTime(freq, t0);
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    fl.Q.value = q;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.05, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(fl); fl.connect(g); g.connect(master);
    s.start(t0, Math.random() * 1.5, dur + 0.05);
  }

  F.Audio = {
    unlock,
    // かけらが器の位置に収まる「カチッ」
    clink(v) {
      if (!ok()) return;
      const t = ac.currentTime + 0.005;
      const f = 1350 * (0.9 + 0.25 * Math.random()) * (v || 1);
      tone(f, t, 0.16, 0.55);
      tone(f * 2.37, t, 0.09, 0.32);
      tone(f * 4.13, t, 0.05, 0.18);
      tone(f * 6.7, t, 0.03, 0.1);
      burst(t, 0.04, 5200, 0.9, 0.12);
      tone(180, t, 0.08, 0.07, 'triangle');
    },
    // 持ち上げたときの小さな風切り
    whoosh() {
      if (!ok()) return;
      const t = ac.currentTime + 0.005;
      burst(t, 0.38, 380, 0.9, 0.05, 'bandpass', 1500);
    },
    // すべて組み上がった
    join() {
      if (!ok()) return;
      const t = ac.currentTime + 0.02;
      [0, 2, 4].forEach((n, i) => bell(PENTA[n], t + i * 0.11, 0.07, 1.4));
      tone(146.83, t, 0.05, 1.6, 'sine', 0.2);
    },
    // 漆を引く
    lacquer() {
      if (!ok()) return;
      const t = ac.currentTime + 0.01;
      burst(t, 1.5, 900, 0.6, 0.035, 'lowpass', 2200);
    },
    brushStart() {
      if (!ok() || brushSrc) return;
      brushSrc = ac.createBufferSource();
      brushSrc.buffer = noise;
      brushSrc.loop = true;
      const hp = ac.createBiquadFilter();
      hp.type = 'bandpass'; hp.frequency.value = 3200; hp.Q.value = 0.6;
      brushGain = ac.createGain();
      brushGain.gain.value = 0.0001;
      brushSrc.connect(hp); hp.connect(brushGain); brushGain.connect(master);
      brushSrc.start();
    },
    brushLevel(v) {
      if (!brushGain) { if (v > 0) F.Audio.brushStart(); return; }
      if (Math.abs(v - brushLevel) < 0.03) return;
      brushLevel = v;
      brushGain.gain.setTargetAtTime(0.0001 + v * 0.07, ac.currentTime, 0.05);
    },
    brushStop() {
      if (!brushSrc) return;
      const s = brushSrc, g = brushGain;
      g.gain.setTargetAtTime(0.0001, ac.currentTime, 0.08);
      setTimeout(() => { try { s.stop(); } catch (e) { /* 既に停止 */ } }, 600);
      brushSrc = null; brushGain = null; brushLevel = 0;
    },
    // 金が走る「シャラン」
    ignite(level) {
      if (!ok()) return;
      const t = ac.currentTime + 0.005;
      const i = Math.max(0, Math.min(PENTA.length - 3, Math.round(level * (PENTA.length - 3))));
      bell(PENTA[i], t, 0.05, 0.7);
      bell(PENTA[i + 2], t + 0.06, 0.04, 0.6);
      burst(t, 0.25, 8000, 1.2, 0.025, 'bandpass', 11000);
    },
    // 稲妻のように全体が光る
    flash() {
      if (!ok()) return;
      const t = ac.currentTime + 0.02;
      for (let i = 0; i < 9; i++) bell(PENTA[i + 1], t + i * 0.075, 0.05, 1.6);
      burst(t, 2.2, 7000, 0.8, 0.03, 'bandpass', 12000);
      tone(146.83, t + 0.1, 0.07, 4.0, 'sine', 0.6);
      tone(220.0, t + 0.2, 0.05, 3.8, 'sine', 0.7);
      tone(293.66, t + 0.35, 0.04, 3.6, 'sine', 0.8);
    },
    glint() {
      if (!ok()) return;
      const t = ac.currentTime + 0.01;
      bell(PENTA[6 + Math.floor(Math.random() * 6)], t, 0.018, 1.0);
    },
    tapBell() {
      if (!ok()) return;
      const t = ac.currentTime + 0.005;
      bell(PENTA[2 + Math.floor(Math.random() * 8)], t, 0.06, 1.3);
    },
    soft() {
      if (!ok()) return;
      const t = ac.currentTime + 0.005;
      bell(PENTA[0], t, 0.05, 0.8);
      bell(PENTA[4], t + 0.08, 0.04, 0.8);
    },
    suspend() { if (ac && ac.state === 'running') ac.suspend(); },
  };
})();
