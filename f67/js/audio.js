/* 影絵劇場 f67 — 音（WebAudio で合成。外部ファイルなし）
 * 探索：やわらかい持続音（ライトが近いほど明るい音色）
 * 転機：ハープ風の上昇グリッサンド
 * 余韻：オルゴールのワルツ（オリジナル） */
(function () {
  'use strict';
  var F = window.F67;
  var A = (F.audio = { ctx: null, ready: false });
  var ctx, master, revIn, padGain, padFilter, boxOn = false, boxNext = 0, boxStep = 0, timer = null;

  function makeImpulse(sec, decay) {
    var rate = ctx.sampleRate, len = Math.floor(rate * sec), buf = ctx.createBuffer(2, len, rate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  A.unlock = function () {
    try {
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = A.ctx = new AC();
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -18; comp.ratio.value = 3;
        comp.connect(ctx.destination);
        master = ctx.createGain();
        master.gain.value = 0.0;
        master.gain.setTargetAtTime(0.85, ctx.currentTime, 0.4);
        master.connect(comp);
        var rev = ctx.createConvolver();
        rev.buffer = makeImpulse(2.6, 2.6);
        revIn = ctx.createGain();
        revIn.gain.value = 0.55;
        revIn.connect(rev);
        rev.connect(master);
        // 持続音（パッド）
        padFilter = ctx.createBiquadFilter();
        padFilter.type = 'lowpass'; padFilter.frequency.value = 500; padFilter.Q.value = 0.4;
        padGain = ctx.createGain(); padGain.gain.value = 0;
        padFilter.connect(padGain); padGain.connect(master); padGain.connect(revIn);
        [48, 55, 60, 64].forEach(function (m, i) {
          var o = ctx.createOscillator();
          o.type = i < 2 ? 'triangle' : 'sine';
          o.frequency.value = 440 * Math.pow(2, (m - 69) / 12) * (1 + (i - 1.5) * 0.0015);
          var g = ctx.createGain(); g.gain.value = [0.5, 0.35, 0.22, 0.14][i];
          o.connect(g); g.connect(padFilter); o.start();
        });
        // iOS 向け：無音バッファを鳴らして解錠
        var b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
        s.buffer = b; s.connect(ctx.destination); s.start(0);
        A.ready = true;
        timer = setInterval(schedule, 100);
      }
      if (ctx.state !== 'running') ctx.resume();
    } catch (e) { /* 音が出せなくても劇は続ける */ }
  };

  function out(node, pan) {
    var dst = master;
    if (ctx.createStereoPanner && pan) {
      var p = ctx.createStereoPanner(); p.pan.value = pan;
      node.connect(p); p.connect(master); p.connect(revIn);
    } else { node.connect(dst); node.connect(revIn); }
  }

  // オルゴールの一音（基音＋3倍＋6.3倍の倍音、短いアタック）
  function tine(t, midi, vel, pan, len) {
    var f = 440 * Math.pow(2, (midi - 69) / 12);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0005, t + (len || 2.6));
    var o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = f;
    var o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 3.0;
    var o3 = ctx.createOscillator(); o3.type = 'sine'; o3.frequency.value = f * 6.27;
    var g2 = ctx.createGain(); g2.gain.setValueAtTime(0.16, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    var g3 = ctx.createGain(); g3.gain.setValueAtTime(0.07, t); g3.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    o1.connect(g); o2.connect(g2); g2.connect(g); o3.connect(g3); g3.connect(g);
    out(g, pan);
    var end = t + (len || 2.6) + 0.05;
    o1.start(t); o2.start(t); o3.start(t); o1.stop(end); o2.stop(end); o3.stop(end);
  }
  function pluck(t, midi, vel, pan) {
    var f = 440 * Math.pow(2, (midi - 69) / 12);
    var o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(f * 6, t); lp.frequency.exponentialRampToValueAtTime(f * 1.2, t + 0.8);
    var g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vel, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.6);
    o.connect(lp); lp.connect(g); out(g, pan);
    o.start(t); o.stop(t + 1.7);
  }

  // ---- 旋律（3/4 拍子、オリジナル）[拍数, midi]
  var MEL = [
    [[1, 76], [1, 79], [1, 81]], [[2, 79], [1, 76]], [[1, 74], [1, 76], [1, 79]], [[3, 76]],
    [[1, 72], [1, 74], [1, 76]], [[2, 79], [1, 81]], [[1, 79], [1, 76], [1, 74]], [[3, 72]],
    [[1, 81], [1, 84], [1, 81]], [[2, 79], [1, 76]], [[1, 79], [1, 81], [1, 79]], [[2, 76], [1, 74]],
    [[1, 76], [1, 79], [1, 76]], [[1, 74], [1, 72], [1, 69]], [[1, 72], [1, 74], [1, 76]], [[3, 72]]
  ];
  var BASS = [48, 45, 43, 48, 45, 41, 43, 48, 41, 48, 43, 45, 48, 43, 41, 48];
  var BEAT = 60 / 80;

  function schedule() {
    if (!ctx || !boxOn) return;
    var now = ctx.currentTime;
    if (boxNext < now) boxNext = now + 0.1;
    while (boxNext < now + 0.4) {
      var bar = boxStep % MEL.length, t = boxNext;
      var notes = MEL[bar], b = 0;
      for (var i = 0; i < notes.length; i++) {
        var sw = (Math.random() - 0.5) * 0.012;
        tine(t + b * BEAT + sw, notes[i][1], 0.13, 0.15, 2.4 + notes[i][0] * 0.4);
        b += notes[i][0];
      }
      var bs = BASS[bar];
      tine(t, bs, 0.075, -0.25, 3.0);
      tine(t + BEAT, bs + 12, 0.04, -0.15, 1.6);
      tine(t + 2 * BEAT, bs + 16 - (bs === 45 || bs === 43 ? 1 : 0), 0.035, -0.1, 1.6);
      boxNext += 3 * BEAT;
      boxStep++;
    }
  }

  // ライトの近さ (0..1) に応じて持続音の明るさを変える
  A.pad = function (closeness, on) {
    if (!ctx) return;
    var t = ctx.currentTime;
    padGain.gain.setTargetAtTime(on ? 0.018 + 0.045 * closeness : 0, t, on ? 0.6 : 1.8);
    padFilter.frequency.setTargetAtTime(380 + 1600 * closeness * closeness, t, 0.3);
  };

  A.reveal = function () {
    if (!ctx) return;
    var t = ctx.currentTime + 0.05, seq = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 88];
    for (var i = 0; i < seq.length; i++) pluck(t + i * 0.11, seq[i], 0.11 - i * 0.004, -0.4 + i * 0.07);
    tine(t + 1.5, 72, 0.12, 0, 4); tine(t + 1.5, 76, 0.08, 0.2, 4); tine(t + 1.5, 79, 0.07, -0.2, 4);
  };
  A.startBox = function (delay) {
    if (!ctx || boxOn) return;
    boxOn = true; boxStep = 0;
    boxNext = ctx.currentTime + (delay || 0);
  };
  A.boxRunning = function () { return boxOn; };

  // ---- テンポ（ダンスの時は速く）
  A.setTempo = function (beat) { BEAT = beat; };

  // ---- 効果音（どれもやわらかく、小さめ）
  var noiseBuf = null;
  function noise() {
    if (!noiseBuf) {
      var len = Math.floor(ctx.sampleRate * 0.6);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return noiseBuf;
  }
  function burst(t, freq, q, vel, dec, pan, type) {
    var s = ctx.createBufferSource();
    s.buffer = noise();
    var f = ctx.createBiquadFilter();
    f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dec);
    s.connect(f); f.connect(g); out(g, pan);
    s.start(t, Math.random() * 0.4); s.stop(t + dec + 0.05);
  }
  function glide(t, f0, f1, dur, vel, type, pan) {
    var o = ctx.createOscillator(); o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur + 0.08);
    o.connect(g); out(g, pan);
    o.start(t); o.stop(t + dur + 0.12);
  }
  function ok() { return !!(ctx && A.ready); }
  // 拍手（level 1..3）
  A.applause = function (level) {
    if (!ok()) return;
    var t = ctx.currentTime + 0.05, n = [0, 10, 26, 52][level] || 8, len = [0, 1.0, 1.8, 2.8][level] || 1;
    for (var i = 0; i < n; i++) {
      var u = Math.random(), tt = t + u * u * len;
      burst(tt, 1300 + Math.random() * 1400, 1.2, (0.05 + Math.random() * 0.05) * (1 - 0.5 * u), 0.05 + Math.random() * 0.04, (Math.random() - 0.5) * 1.2);
    }
  };
  // ぼよん
  A.boing = function (h) {
    if (!ok()) return;
    var t = ctx.currentTime + 0.01, f = 220 * (h || 1);
    var o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 1.9, t + 0.09);
    o.frequency.exponentialRampToValueAtTime(f * 1.1, t + 0.32);
    var v = ctx.createOscillator(); v.frequency.value = 18;
    var vg = ctx.createGain(); vg.gain.value = f * 0.06; v.connect(vg); vg.connect(o.frequency);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.07, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.4);
    o.connect(g); out(g, 0);
    o.start(t); v.start(t); o.stop(t + 0.45); v.stop(t + 0.45);
  };
  A.pop = function (h) { if (ok()) glide(ctx.currentTime + 0.005, 700 * (h || 1), 320 * (h || 1), 0.07, 0.06, 'sine', 0); };
  A.hop = function (h) { if (ok()) glide(ctx.currentTime + 0.005, 330 * (h || 1), 760 * (h || 1), 0.12, 0.045, 'triangle', 0); };
  A.thud = function () {
    if (!ok()) return;
    var t = ctx.currentTime + 0.005;
    glide(t, 150, 60, 0.16, 0.1, 'sine', 0);
    burst(t, 400, 0.8, 0.04, 0.08, 0, 'lowpass');
  };
  A.chime = function (i, vel) {
    if (!ok()) return;
    var m = SCALE[Math.max(0, Math.min(SCALE.length - 1, i | 0))] + 12;
    tine(ctx.currentTime + 0.01, m, vel || 0.08, 0, 1.8);
  };
  // 「あれ？」：やさしく下がる2音
  A.oops = function () {
    if (!ok()) return;
    var t = ctx.currentTime + 0.02;
    glide(t, 660, 520, 0.22, 0.05, 'triangle', 0);
    glide(t + 0.24, 560, 400, 0.34, 0.045, 'triangle', 0);
  };
  // くすくす（ころころ上がる音）
  A.giggle = function () {
    if (!ok()) return;
    var t = ctx.currentTime + 0.02, seq = [72, 76, 79, 76, 81, 84];
    for (var i = 0; i < seq.length; i++) pluck(t + i * 0.07, seq[i], 0.045, (i % 2 ? 0.3 : -0.3));
  };
  A.twist = function (k) {
    if (!ok()) return;
    var t = ctx.currentTime + 0.005;
    burst(t, 3200, 2, 0.06, 0.03, 0);
    burst(t + 0.05, 2400, 2, 0.04, 0.025, 0);
    tine(t + 0.02, 79 + (k || 0) * 2, 0.04, 0, 0.6);
  };
  A.crackle = function () {
    if (!ok()) return;
    var t = ctx.currentTime + 0.005;
    for (var i = 0; i < 3; i++) burst(t + Math.random() * 0.15, 2500 + Math.random() * 2000, 3, 0.02, 0.02, (Math.random() - 0.5));
  };
  A.swish = function () { if (ok()) burst(ctx.currentTime + 0.005, 900, 0.7, 0.05, 0.25, 0, 'bandpass'); };
  A.whee = function (up) {
    if (!ok()) return;
    var t = ctx.currentTime + 0.01;
    glide(t, up ? 330 : 990, up ? 990 : 330, 0.7, 0.05, 'sine', 0);
  };
  // ファンファーレ（kind: 0..3）
  A.fanfare = function (kind) {
    if (!ok()) return;
    var t = ctx.currentTime + 0.05;
    var sets = [[60, 64, 67, 72, 76, 79, 84], [62, 66, 69, 74, 78, 81, 86], [60, 67, 72, 76, 79, 84, 88], [65, 69, 72, 77, 81, 84, 89]];
    var s = sets[(kind || 0) % sets.length];
    for (var i = 0; i < s.length; i++) pluck(t + i * 0.09, s[i], 0.09, -0.5 + i * 0.16);
    tine(t + 0.75, s[3], 0.1, 0, 3.5); tine(t + 0.75, s[4], 0.07, 0.2, 3.5); tine(t + 0.75, s[5], 0.06, -0.2, 3.5);
  };
  A.sparkle = function () {
    if (!ok()) return;
    var t = ctx.currentTime + 0.01;
    for (var i = 0; i < 4; i++) tine(t + i * 0.06, 88 + i * 2 + (Math.random() * 3 | 0), 0.025, (Math.random() - 0.5), 0.8);
  };
  A.pon = function () { if (ok()) burst(ctx.currentTime + 0.005, 260, 1.5, 0.08, 0.12, (Math.random() - 0.5) * 0.6, 'lowpass'); };

  // さわった時の小さな音（ペンタトニック）
  var SCALE = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
  A.touch = function (u) {
    if (!ctx) return;
    var i = Math.max(0, Math.min(SCALE.length - 1, Math.round(u * (SCALE.length - 1))));
    pluck(ctx.currentTime + 0.01, SCALE[i] + (boxOn ? 12 : 0), boxOn ? 0.035 : 0.05, (u - 0.5) * 0.8);
  };
})();
