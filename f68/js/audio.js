/* f68 枯山水の砂紋 — 音（すべて WebAudio で合成。外部ファイルなし） */
'use strict';
(function () {
  var F = window.F68;
  var A = F.Audio = {};
  var ac = null, master = null, rakeSrc = null, rakeGain = null, windGain = null, verb = null;
  var rainGain = null, rainLP = null, gritGain = null, gritSrc = null;

  A.unlock = function () {
    try {
      if (!ac) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ac = new AC();
        build();
      }
      if (ac.state === 'suspended') ac.resume();
    } catch (e) { ac = null; }
  };
  A.ready = function () { return !!ac && ac.state === 'running'; };

  function noise(sec, fn) {
    var sr = ac.sampleRate, len = Math.floor(sr * sec);
    var b = ac.createBuffer(1, len, sr), d = b.getChannelData(0);
    fn(d, len, sr);
    return b;
  }

  function build() {
    master = ac.createGain(); master.gain.value = 0.75;
    var comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 3;
    master.connect(comp); comp.connect(ac.destination);

    // 庭の残響（短いエコー）
    verb = ac.createDelay(1.0); verb.delayTime.value = 0.21;
    var fb = ac.createGain(); fb.gain.value = 0.28;
    var vf = ac.createBiquadFilter(); vf.type = 'lowpass'; vf.frequency.value = 2400;
    verb.connect(vf); vf.connect(fb); fb.connect(verb);
    var vOut = ac.createGain(); vOut.gain.value = 0.5;
    vf.connect(vOut); vOut.connect(master);

    // 砂利のザッザッ：まばらなクリックの集まり
    var buf = noise(2.6, function (d, len) {
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.035;
      var nC = Math.floor(2.6 * 1500);
      for (var c = 0; c < nC; c++) {
        var p = Math.floor(Math.random() * len), amp = Math.pow(Math.random(), 2.4) * 0.9, dur = 6 + Math.random() * 50;
        for (var j = 0; j < dur * 4 && p + j < len; j++) d[p + j] += amp * (Math.random() * 2 - 1) * Math.exp(-j / dur);
      }
    });
    rakeSrc = ac.createBufferSource(); rakeSrc.buffer = buf; rakeSrc.loop = true;
    var hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 650;
    var pk = ac.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 2400; pk.gain.value = 5; pk.Q.value = 0.8;
    var lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6500;
    rakeGain = ac.createGain(); rakeGain.gain.value = 0;
    rakeSrc.connect(hp); hp.connect(pk); pk.connect(lp); lp.connect(rakeGain); rakeGain.connect(master);
    rakeSrc.start();

    // かすかな風
    var wb = noise(4, function (d, len) {
      var last = 0;
      for (var i = 0; i < len; i++) { last = last * 0.985 + (Math.random() * 2 - 1) * 0.015; d[i] = last * 3; }
    });
    var ws = ac.createBufferSource(); ws.buffer = wb; ws.loop = true;
    var wf = ac.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 500;
    windGain = ac.createGain(); windGain.gain.value = 0.05;
    ws.connect(wf); wf.connect(windGain); windGain.connect(master); ws.start();

    // 雨：さあさあ（やわらかいノイズ＋ぽつぽつ）
    var rb = noise(3.2, function (d, len, sr) {
      var last = 0;
      for (var i = 0; i < len; i++) { last = last * 0.6 + (Math.random() * 2 - 1) * 0.4; d[i] = last * 0.25; }
      var nC = Math.floor(3.2 * 260);
      for (var c = 0; c < nC; c++) {
        var p = Math.floor(Math.random() * len), amp = 0.1 + Math.random() * 0.25, f = 1800 + Math.random() * 2600;
        for (var j = 0; j < sr * 0.012 && p + j < len; j++) d[p + j] += amp * Math.sin(j / sr * f * 6.283) * Math.exp(-j / (sr * 0.0025));
      }
    });
    var rs = ac.createBufferSource(); rs.buffer = rb; rs.loop = true;
    rainLP = ac.createBiquadFilter(); rainLP.type = 'lowpass'; rainLP.frequency.value = 3800;
    var rhp = ac.createBiquadFilter(); rhp.type = 'highpass'; rhp.frequency.value = 300;
    rainGain = ac.createGain(); rainGain.gain.value = 0;
    rs.connect(rhp); rhp.connect(rainLP); rainLP.connect(rainGain); rainGain.connect(master); rs.start();

    // 砂が飛ぶ：ぱらぱら（細かいつぶの音）
    var gb = noise(1.8, function (d, len) {
      var nC = Math.floor(1.8 * 900);
      for (var c = 0; c < nC; c++) {
        var p = Math.floor(Math.random() * len), amp = Math.pow(Math.random(), 1.5) * 0.7, dur = 3 + Math.random() * 14;
        for (var j = 0; j < dur * 4 && p + j < len; j++) d[p + j] += amp * (Math.random() * 2 - 1) * Math.exp(-j / dur);
      }
    });
    gritSrc = ac.createBufferSource(); gritSrc.buffer = gb; gritSrc.loop = true;
    var ghp = ac.createBiquadFilter(); ghp.type = 'highpass'; ghp.frequency.value = 2200;
    gritGain = ac.createGain(); gritGain.gain.value = 0;
    gritSrc.connect(ghp); ghp.connect(gritGain); gritGain.connect(master); gritSrc.start();
  }

  A.rain = function (v) {
    if (!ac || !rainGain) return;
    var t = ac.currentTime;
    rainGain.gain.setTargetAtTime(v * 0.32, t, 0.5);
    rainLP.frequency.setTargetAtTime(2400 + v * 2600, t, 0.5);
  };
  A.grit = function (v) {
    if (!ac || !gritGain) return;
    gritGain.gain.setTargetAtTime(Math.min(1, v) * 0.22, ac.currentTime, 0.04);
  };

  // 短いノイズの「ぽふ」「ころん」など
  function puff(t, freq, q, vol, dur, dest) {
    var nb = noise(dur, function (d, len) { for (var j = 0; j < len; j++) d[j] = (Math.random() * 2 - 1) * Math.exp(-j / (len * 0.25)); });
    var ns = ac.createBufferSource(); ns.buffer = nb;
    var bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q;
    var g = ac.createGain(); g.gain.value = vol;
    ns.connect(bp); bp.connect(g); g.connect(dest || master); ns.start(t);
  }
  function tone(t, f0, f1, vol, dur, type) {
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.6);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }

  // 足あと「ぽふ」（走るときは少し軽く高い）
  A.step = function (run) {
    if (!ac) return;
    var t = ac.currentTime;
    puff(t, run ? 900 : 600, 1.2, run ? 0.5 : 0.6, 0.09);
    tone(t, run ? 260 : 200, run ? 180 : 140, 0.08, 0.09);
  };
  // 石を置く「ことん」
  A.thud = function (big) {
    if (!ac) return;
    var t = ac.currentTime;
    tone(t, big ? 150 : 190, big ? 85 : 110, 0.32, 0.22);
    puff(t, 700, 0.9, 0.55, 0.14);
    puff(t + 0.03, 2400, 1.5, 0.12, 0.2);
  };
  // 熊手が岩にあたる「こつん」
  A.clack = function (hard) {
    if (!ac) return;
    var t = ac.currentTime;
    tone(t, 820, 700, hard ? 0.18 : 0.11, 0.08, 'triangle');
    tone(t, 1640, 1500, hard ? 0.06 : 0.03, 0.05);
    puff(t, 1800, 2, 0.25, 0.04);
  };
  // 歯がはずれて転がる「ぽろん」
  A.pop = function () {
    if (!ac) return;
    var t = ac.currentTime;
    tone(t, 1250, 900, 0.09, 0.12, 'triangle');
    tone(t + 0.16, 1050, 980, 0.05, 0.07, 'triangle');
    tone(t + 0.27, 1000, 960, 0.03, 0.05, 'triangle');
  };
  // 歯がもどる「かちっ」
  A.snap = function () {
    if (!ac) return;
    var t = ac.currentTime;
    tone(t, 1500, 1200, 0.12, 0.05, 'triangle');
    tone(t + 0.05, 2200, 2100, 0.08, 0.08);
    A.chime(1174.7, 0.05, 0.12);
  };
  // 落ち葉がぱっと舞う「ふわっ」
  A.whoosh = function () {
    if (!ac) return;
    var t = ac.currentTime;
    var nb = noise(0.7, function (d, len) { var l = 0; for (var j = 0; j < len; j++) { l = l * 0.8 + (Math.random() * 2 - 1) * 0.2; d[j] = l * Math.sin(Math.PI * j / len); } });
    var ns = ac.createBufferSource(); ns.buffer = nb;
    var bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(500, t); bp.frequency.exponentialRampToValueAtTime(2500, t + 0.5);
    var g = ac.createGain(); g.gain.value = 0.9;
    ns.connect(bp); bp.connect(g); g.connect(master); ns.start(t);
  };
  // 雲をつつく「ぷにっ」
  A.boing = function (n) {
    if (!ac) return;
    var t = ac.currentTime, f = 330 + n * 70;
    tone(t, f, f * 1.25, 0.1, 0.18);
    tone(t + 0.02, f * 2, f * 2.4, 0.03, 0.12);
  };
  // 新しい発見の「きらん」
  A.found = function () {
    if (!ac) return;
    A.chime(1318.5, 0.05, 0);
    A.chime(1760, 0.045, 0.11);
    A.chime(2093, 0.035, 0.22);
  };

  A.rake = function (speed) {
    if (!ac || !rakeGain) return;
    var s = Math.min(1, speed / 650);
    var g = Math.pow(s, 0.8) * 0.55;
    var t = ac.currentTime;
    rakeGain.gain.setTargetAtTime(g, t, 0.05);
    rakeSrc.playbackRate.setTargetAtTime(0.78 + 0.45 * s, t, 0.08);
  };

  A.wind = function (v) {
    if (!ac || !windGain) return;
    windGain.gain.setTargetAtTime(v, ac.currentTime, 1.5);
  };

  // やわらかい鈴（りん）の音
  A.chime = function (freq, vol, delay) {
    if (!ac) return;
    var t = ac.currentTime + (delay || 0);
    var parts = [[1, 1, 3.2], [2.01, 0.35, 1.8], [3.02, 0.16, 1.1], [4.17, 0.08, 0.7]];
    var out = ac.createGain(); out.gain.value = vol || 0.12;
    out.connect(master); out.connect(verb);
    for (var i = 0; i < parts.length; i++) {
      var o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = freq * parts[i][0];
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(parts[i][1], t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0005, t + parts[i][2]);
      o.connect(g); g.connect(out);
      o.start(t); o.stop(t + parts[i][2] + 0.05);
    }
  };

  // ししおどし「コーン」
  A.knock = function () {
    if (!ac) return;
    var t = ac.currentTime;
    var out = ac.createGain(); out.gain.value = 0.32; out.connect(master); out.connect(verb);
    var f = [[560, 0.9, 0.22], [1430, 0.35, 0.09], [2550, 0.12, 0.05]];
    for (var i = 0; i < f.length; i++) {
      var o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f[i][0] * 1.06, t);
      o.frequency.exponentialRampToValueAtTime(f[i][0], t + 0.03);
      g.gain.setValueAtTime(f[i][1], t);
      g.gain.exponentialRampToValueAtTime(0.0005, t + f[i][2]);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + f[i][2] + 0.05);
    }
    var nb = noise(0.03, function (d, len) { for (var j = 0; j < len; j++) d[j] = (Math.random() * 2 - 1) * Math.exp(-j / (len * 0.2)); });
    var ns = ac.createBufferSource(); ns.buffer = nb;
    var bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3000;
    var ng = ac.createGain(); ng.gain.value = 0.4;
    ns.connect(bp); bp.connect(ng); ng.connect(out); ns.start(t);
  };

  // 小鳥のさえずり
  A.bird = function () {
    if (!ac) return;
    var t = ac.currentTime;
    var out = ac.createGain(); out.gain.value = 0.045; out.connect(master); out.connect(verb);
    var n = 2 + Math.floor(Math.random() * 3), base = 3200 + Math.random() * 900;
    for (var i = 0; i < n; i++) {
      var st = t + i * (0.11 + Math.random() * 0.05);
      var o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(base * (1.15 + Math.random() * 0.2), st);
      o.frequency.exponentialRampToValueAtTime(base * (0.8 + Math.random() * 0.1), st + 0.07);
      g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(1, st + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.08);
      o.connect(g); g.connect(out); o.start(st); o.stop(st + 0.1);
    }
  };

  // 整う瞬間のふくらみ（風と和音）
  A.swell = function () {
    if (!ac) return;
    var t = ac.currentTime;
    var nb = noise(3.5, function (d, len) {
      var last = 0;
      for (var j = 0; j < len; j++) { last = last * 0.9 + (Math.random() * 2 - 1) * 0.1; d[j] = last; }
    });
    var ns = ac.createBufferSource(); ns.buffer = nb;
    var bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.7;
    bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(1800, t + 1.8); bp.frequency.exponentialRampToValueAtTime(500, t + 3.4);
    var g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.22, t + 1.2); g.gain.linearRampToValueAtTime(0, t + 3.4);
    ns.connect(bp); bp.connect(g); g.connect(master); ns.start(t);
    var notes = [293.7, 440, 587.3, 659.3, 880];
    for (var i = 0; i < notes.length; i++) A.chime(notes[i], 0.06, 0.25 + i * 0.32);
  };
})();
