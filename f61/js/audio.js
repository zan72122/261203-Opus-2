'use strict';
// f61 — tiny synthesized sounds (Web Audio, no files)
(function () {
  const N = window.F61;
  const AU = (N.audio = {});
  let ac = null, master = null, noise = null, unlocked = false, pad = null;

  AU.unlock = function () {
    try {
      if (!ac) {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return;
        ac = new C();
        master = ac.createGain();
        master.gain.value = 0.55;
        const comp = ac.createDynamicsCompressor();
        comp.threshold.value = -16; comp.ratio.value = 4;
        master.connect(comp); comp.connect(ac.destination);
        const len = Math.floor(ac.sampleRate * 1.0);
        noise = ac.createBuffer(1, len, ac.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        startPad();
      }
      if (ac.state !== 'running') ac.resume();
      if (!unlocked) {
        const b = ac.createBuffer(1, 1, 22050), s = ac.createBufferSource();
        s.buffer = b; s.connect(ac.destination); s.start(0);
        unlocked = true;
      }
    } catch (e) { /* audio is optional */ }
  };
  AU.suspend = function () { try { if (ac && ac.state === 'running') ac.suspend(); } catch (e) {} };
  const ok = () => ac && ac.state === 'running';

  function startPad() {
    // a very soft, slowly breathing chord under everything
    const out = ac.createGain(); out.gain.value = 0.0;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
    out.connect(lp); lp.connect(master);
    const freqs = [130.81, 196.0, 261.63, 329.63];
    const oscs = freqs.map((f, i) => {
      const o = ac.createOscillator(); o.type = i % 2 ? 'triangle' : 'sine'; o.frequency.value = f; o.detune.value = (i - 1.5) * 4;
      const g = ac.createGain(); g.gain.value = 0.25; o.connect(g); g.connect(out); o.start();
      return o;
    });
    const lfo = ac.createOscillator(), lg = ac.createGain();
    lfo.frequency.value = 0.07; lg.gain.value = 250; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    out.gain.setTargetAtTime(0.05, ac.currentTime, 2.0);
    pad = { out, oscs };
  }
  const CHORDS = [
    [130.81, 196.0, 261.63, 329.63],
    [146.83, 220.0, 293.66, 369.99],
    [130.81, 196.0, 293.66, 392.0],
    [174.61, 261.63, 349.23, 440.0],
    [155.56, 233.08, 311.13, 392.0],
    [130.81, 196.0, 329.63, 493.88],
  ];
  AU.chord = function (k) {
    if (!pad) return;
    const c = CHORDS[k % CHORDS.length], t = ac.currentTime;
    pad.oscs.forEach((o, i) => o.frequency.setTargetAtTime(c[i], t, 1.2));
  };

  let lastTick = 0;
  AU.tick = function (z) {
    if (!ok()) return;
    const now = ac.currentTime;
    if (now - lastTick < 0.045) return;
    lastTick = now;
    const s = ac.createBufferSource(); s.buffer = noise;
    const f = ac.createBiquadFilter(); f.type = 'bandpass';
    f.frequency.value = 1800 + Math.min(z, 14) * 110 + Math.random() * 300; f.Q.value = 7;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.22, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(now, Math.random() * 0.5, 0.06);
  };

  function bell(f, when, vol, dur) {
    const o1 = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(), g2 = ac.createGain();
    o1.type = 'sine'; o2.type = 'sine';
    o1.frequency.value = f; o2.frequency.value = f * 2.756;
    g2.gain.value = 0.22;
    o1.connect(g); o2.connect(g2); g2.connect(g); g.connect(master);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(vol, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o1.start(when); o2.start(when);
    o1.stop(when + dur + 0.05); o2.stop(when + dur + 0.05);
  }
  const PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093.0, 2349.3, 2637.0];

  AU.stage = function (k) {
    if (!ok()) return;
    const t = ac.currentTime;
    bell(PENTA[k] * 0.5, t, 0.13, 1.4);
    bell(PENTA[k + 2] * 0.5, t + 0.13, 0.11, 1.6);
    AU.chord(k);
  };

  AU.dim = function () {
    if (!ok()) return;
    const t = ac.currentTime;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.9);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.28, t + 0.1);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + 1.3);
    if (pad) pad.out.gain.setTargetAtTime(0.012, t, 0.2);
  };

  AU.ignite = function () {
    if (!ok()) return;
    const t = ac.currentTime;
    // rising sparkle arpeggio
    for (let k = 0; k < PENTA.length; k++) bell(PENTA[k], t + k * 0.1, 0.1 - k * 0.004, 1.8);
    bell(261.63, t, 0.16, 3.2);
    bell(392.0, t + 0.05, 0.12, 3.0);
    // shimmer
    const s = ac.createBufferSource(); s.buffer = noise; s.loop = true;
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6500;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    s.connect(hp); hp.connect(g); g.connect(master);
    s.start(t); s.stop(t + 2.7);
    if (pad) pad.out.gain.setTargetAtTime(0.06, t + 0.4, 1.5);
    AU.chord(3);
  };

  AU.sparkle = function () {
    if (!ok()) return;
    const t = ac.currentTime;
    bell(PENTA[5 + Math.floor(Math.random() * 7)], t, 0.025, 0.9);
  };

  AU.whoosh = function (dur) {
    if (!ok()) return;
    const t = ac.currentTime;
    const s = ac.createBufferSource(); s.buffer = noise; s.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(3200, t);
    bp.frequency.exponentialRampToValueAtTime(260, t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + dur * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bp); bp.connect(g); g.connect(master);
    s.start(t); s.stop(t + dur + 0.1);
    bell(392.0, t + dur * 0.95, 0.1, 1.5);
    bell(523.25, t + dur * 0.95 + 0.12, 0.09, 1.6);
    AU.chord(0);
  };
})();
