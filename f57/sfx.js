/*
 * sfx.js — 音（WebAudio で合成。外部ファイルなし）
 * どれも小さく・やわらかい音。失敗の音も「ぽろろん」「ぽふ」程度にとどめる。
 */
(function (root) {
  'use strict';
  var AC = null, master = null, noiseBuf = null, rubGain = null, rubFilt = null;

  function init() {
    try {
      if (AC) {
        if (AC.state !== 'running') {
          AC.resume();
          // iOS: ユーザー操作の中で無音を 1 回鳴らしてロック解除
          var sb = AC.createBufferSource(); sb.buffer = AC.createBuffer(1, 1, 22050); sb.connect(AC.destination); sb.start(0);
        }
        return;
      }
      var C = root.AudioContext || root.webkitAudioContext;
      if (!C) return;
      AC = new C();
      master = AC.createGain(); master.gain.value = 0.55; master.connect(AC.destination);
      noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
      var d = noiseBuf.getChannelData(0), last = 0;
      for (var i = 0; i < d.length; i++) { var w = Math.random() * 2 - 1; last = last * 0.6 + w * 0.4; d[i] = last; }
      var src = AC.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      rubFilt = AC.createBiquadFilter(); rubFilt.type = 'bandpass'; rubFilt.frequency.value = 2200; rubFilt.Q.value = 0.8;
      rubGain = AC.createGain(); rubGain.gain.value = 0;
      src.connect(rubFilt); rubFilt.connect(rubGain); rubGain.connect(master);
      src.start();
      if (AC.state === 'suspended') AC.resume();
    } catch (e) { AC = null; }
  }
  // こすれる音（回す速さ）
  function setRub(speed) {
    if (!AC) return;
    var gv = Math.min(0.10, Math.abs(speed) * 0.03);
    rubGain.gain.setTargetAtTime(gv, AC.currentTime, 0.06);
    rubFilt.frequency.setTargetAtTime(1600 + Math.min(2400, Math.abs(speed) * 600), AC.currentTime, 0.1);
  }
  function bell(f, t0, vol, dur) {
    if (!AC) return;
    var t = AC.currentTime + t0;
    [[1, 1], [2.756, 0.32], [5.404, 0.12]].forEach(function (pp) {
      var o = AC.createOscillator(), gn = AC.createGain();
      o.type = 'sine'; o.frequency.value = f * pp[0];
      gn.gain.setValueAtTime(0, t);
      gn.gain.linearRampToValueAtTime(vol * pp[1], t + 0.006);
      gn.gain.exponentialRampToValueAtTime(0.0001, t + dur / pp[0] * 1.3);
      o.connect(gn); gn.connect(master);
      o.start(t); o.stop(t + dur * 1.4);
    });
  }
  // やわらかい木の音（マリンバ風）
  function wood(f, t0, vol, dur) {
    if (!AC) return;
    var t = AC.currentTime + t0;
    [[1, 1], [3.9, 0.18]].forEach(function (pp) {
      var o = AC.createOscillator(), gn = AC.createGain();
      o.type = 'sine'; o.frequency.value = f * pp[0];
      gn.gain.setValueAtTime(0, t);
      gn.gain.linearRampToValueAtTime(vol * pp[1], t + 0.008);
      gn.gain.exponentialRampToValueAtTime(0.0001, t + dur / pp[0]);
      o.connect(gn); gn.connect(master);
      o.start(t); o.stop(t + dur + 0.05);
    });
  }
  function glide(f0, f1, t0, dur, vol, vib) {
    if (!AC) return;
    var t = AC.currentTime + t0;
    var o = AC.createOscillator(), gn = AC.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    if (vib) {
      var l = AC.createOscillator(), lg = AC.createGain();
      l.frequency.value = vib; lg.gain.value = f0 * 0.04;
      l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.05);
    }
    gn.gain.setValueAtTime(0, t);
    gn.gain.linearRampToValueAtTime(vol, t + 0.03);
    gn.gain.setValueAtTime(vol, t + dur * 0.7);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gn); gn.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noiseHit(t0, dur, f0, f1, vol, type) {
    if (!AC) return;
    var t = AC.currentTime + t0;
    var s = AC.createBufferSource(); s.buffer = noiseBuf;
    var fl = AC.createBiquadFilter(); fl.type = type || 'bandpass'; fl.Q.value = 0.9;
    fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    var gn = AC.createGain();
    gn.gain.setValueAtTime(0, t);
    gn.gain.linearRampToValueAtTime(vol, t + dur * 0.3);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(gn); gn.connect(master);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  var P = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5, 1568.0, 1760.0, 2093.0];
  var peakNote = 0, arpN = 0;

  root.F57Sfx = {
    init: init,
    setRub: setRub,
    whoosh: function () { noiseHit(0, 0.55, 500, 2600, 0.16); },
    pat: function () { noiseHit(0, 0.12, 900, 220, 0.25, 'lowpass'); },
    burst: function () {
      [0, 2, 4, 5, 7, 9, 10].forEach(function (n, i) { bell(P[n], i * 0.07, 0.13, 1.6); });
      noiseHit(0.02, 0.9, 5000, 9000, 0.05, 'highpass');
    },
    peak: function (bright) {
      var n = bright ? [5, 7, 9, 10][peakNote % 4] : [0, 2, 3, 4][peakNote % 4];
      peakNote++;
      bell(P[n], 0, bright ? 0.10 : 0.07, 1.4);
    },
    // くるくる回っているときの音階（だんだん上がって、また戻る）
    arp: function () { var n = [0, 2, 4, 5, 7, 5, 4, 2][arpN++ % 8]; bell(P[n] * 2, 0, 0.05, 0.5); },
    tap: function () { bell(P[3] * 2, 0, 0.03, 0.25); },
    // ぺりっ（フィルムをはがす）
    peel: function () { noiseHit(0, 0.16, 1500, 6000, 0.13); bell(P[4], 0.05, 0.05, 0.5); },
    // テープを引き出す「ビーッ」
    tapePull: function () { noiseHit(0, 0.32, 3200, 1700, 0.09); },
    stick: function () { noiseHit(0, 0.10, 700, 180, 0.22, 'lowpass'); },
    // するっと下に入る
    slip: function () { noiseHit(0, 0.3, 800, 3000, 0.08); bell(P[5], 0.18, 0.08, 0.9); bell(P[7], 0.26, 0.07, 0.9); },
    // ふらふら〜ぽてっ（めまい）
    wobble: function () { glide(760, 300, 0, 1.2, 0.06, 7); wood(330, 1.25, 0.12, 0.4); },
    hop: function (i) { wood([523, 659, 784][Math.min(2, i)], 0, 0.14, 0.35); },
    fixed: function () { [4, 7, 9].forEach(function (n, i) { bell(P[n], i * 0.09, 0.08, 1.0); }); },
    // まっくら: 低い木の音でゆっくり下がる（こわくない）
    dark: function () { [523, 440, 392].forEach(function (f, i) { wood(f * 0.5, i * 0.22, 0.13, 0.7); }); },
    revive: function () { [0, 2, 4, 7, 9].forEach(function (n, i) { bell(P[n], i * 0.06, 0.10, 1.3); }); },
    catchIt: function () { bell(P[9], 0, 0.12, 0.6); bell(P[10], 0.08, 0.10, 0.9); noiseHit(0, 0.08, 4000, 7000, 0.05, 'highpass'); },
    squeak: function () { noiseHit(0, 0.09, 5200, 3200, 0.08); },
    grade: function (n) {
      if (n >= 3) { [5, 7, 9].forEach(function (k, i) { bell(P[k], i * 0.08, 0.09, 1.2); }); }
      else if (n === 2) { bell(P[4], 0, 0.07, 0.9); bell(P[5], 0.09, 0.06, 0.9); }
      else { noiseHit(0, 0.22, 600, 250, 0.10, 'lowpass'); wood(330, 0.02, 0.06, 0.3); }
    },
    find: function () { bell(P[7], 0, 0.07, 0.8); bell(P[10], 0.1, 0.06, 1.0); },
    lamp: function (k) { noiseHit(0, 0.04, 3000, 5000, 0.10, 'highpass'); bell([P[5], P[2], P[4]][k % 3], 0.03, 0.06, 0.6); },
    // ランプあちち: ぷしゅー（湯気）
    overheat: function () { noiseHit(0, 1.4, 2400, 700, 0.07); wood(392, 0.1, 0.10, 0.5); wood(330, 0.35, 0.10, 0.6); },
    fizz: function () { noiseHit(0, 0.25, 1800, 900, 0.05); },
    reboot: function () { glide(400, 900, 0, 0.35, 0.05); bell(P[7], 0.35, 0.09, 1.0); },
    puff: function () { noiseHit(0, 0.25, 700, 200, 0.12, 'lowpass'); },
    // からまったテープ: ぼよよん
    tangle: function () { glide(300, 520, 0, 0.18, 0.07, 18); glide(520, 260, 0.18, 0.4, 0.06, 14); },
    pop: function () { wood(880, 0, 0.10, 0.2); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
