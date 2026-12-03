// f58 ビスマス結晶 — 進行（溶けた鍋 → 冷まして引き上げ → 虹色の結晶 → 光で色が変わる）
'use strict';
(function () {
  var F = window.F58;
  var cv = document.getElementById('c');
  var ctx = cv.getContext('2d');
  // 静止した絵は別の canvas に描いておき、重ね合わせはブラウザ（GPU）に任せる
  var stageEl = document.getElementById('stage');
  var bgEl = document.getElementById('bg'), studioEl = document.getElementById('studio'), frontEl = document.getElementById('front');
  var frontCtx = frontEl.getContext('2d');
  var styleCache = {};
  function setStyle(el, key, prop, val) {
    var k = key + prop;
    if (styleCache[k] !== val) { styleCache[k] = val; el.style[prop] = val; }
  }
  var frontDirty = true;
  var Q = new URLSearchParams(location.search);
  var SPEED = +Q.get('speed') || 1;
  var DEG = Math.PI / 180;
  var POT = F.POT;
  var Mx = F.mat;

  var W = 0, H = 0, dpr = 1;
  var PIX_LEVELS = [3.8e6, 2.8e6, 2.1e6, 1.5e6];
  var perf = { buf: [], t: 0, drops: 0, level: 0, bad: 0, windows: 0, lastMed: 0 };
  var potCam = null, cam = null;
  var frontBox = null;
  var frontL = null, fxL = null, fxG = null, fxBox = null, fxS = 1, filmTile = null, fxKey = '';
  var filmTex = F.makeFilmTexture(5);
  var glintImg = F.makeGlint();

  function mkCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    return c;
  }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function ease(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function easeIO(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  // ---------- 状態 ----------
  var S = {};
  var KC = 0.68, WIRE_LEN = 2.0, RING_R = 0.36;

  function newRun(seed) {
    var rnd = F.rng(seed * 7919 + 13);
    var X = F.makeCrystal(seed);
    var yaw0 = (rnd() < 0.5 ? -1 : 1) * (0.42 + rnd() * 0.34);
    var R0 = Mx.mul(Mx.rotZ(yaw0), Mx.mul(Mx.rotX(0.16 + rnd() * 0.2), Mx.rotY((rnd() * 2 - 1) * 0.22)));
    // 完成時の下端・上端（アンカー＝種結晶の中心からの相対）
    var zmin = 1e9, zmax = -1e9, cmin = [1e9, 1e9, 1e9], cmax = [-1e9, -1e9, -1e9];
    X.cubes.forEach(function (c) {
      for (var i = 0; i < 8; i++) {
        var p = [c.cF[0] + (i & 1 ? c.Rv[0] : -c.Rv[0]), c.cF[1] + (i & 2 ? c.Rv[1] : -c.Rv[1]), c.cF[2] + (i & 4 ? c.Rv[2] : -c.Rv[2])];
        var w = Mx.apply(R0, p);
        for (var a = 0; a < 3; a++) { cmin[a] = Math.min(cmin[a], w[a] * KC); cmax[a] = Math.max(cmax[a], w[a] * KC); }
      }
    });
    zmin = cmin[2]; zmax = cmax[2];
    S = {
      seed: seed, X: X, R0: R0,
      phase: 'intro', t: 0, pt: 0,
      p: 0, pend: 0, heat: 1, cool: 0, wireDrop: 0,
      zmin: zmin, zmax: zmax, ccen: [(cmin[0] + cmax[0]) / 2, (cmin[1] + cmax[1]) / 2, (cmin[2] + cmax[2]) / 2],
      extent: Math.max(cmax[0] - cmin[0], cmax[2] - cmin[2], cmax[1] - cmin[1]),
      lift: 0.95 - zmin,
      spin: 0, spinV: 0, swing: 0, swingV: 0,
      zoom: 0, pitchA: 36 * DEG,
      ripples: [], drips: [], glints: [],
      bloomT: 0, idle: 0, touched: false, everPulled: false,
      lightAz: -0.7, fingerAz: 0, fingerOn: 0,
      restartA: 0, fade: 1, resetting: false, flash: 0, hintT: 0, afterTouched: false
    };
    F.growCrystal(X, 0);
    X.cubes.forEach(function (c) { c.ox = 0; c.emergeT = -1; c.ox0 = 0; });
  }

  // ---------- レイアウト ----------
  function layout() {
    W = window.innerWidth; H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    var maxPix = PIX_LEVELS[perf.level];
    if (W * H * dpr * dpr > maxPix) dpr = Math.sqrt(maxPix / (W * H));
    // 解像度は等倍（CSS 1px = 1画素）より下げない
    dpr = Math.max(dpr, Math.min(window.devicePixelRatio || 1, 1));
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    var pitch = 36 * DEG;
    var s0 = Math.min(W / 7.3, H * 0.122);
    // 鍋の底からわっかの最上点までが画面に収まるよう、縦方向の余白を配分
    var total = (POT.Ro * Math.sin(pitch) + 6.7 * Math.cos(pitch)) * s0;
    var mb = Math.max(H * 0.045, (H - total) * 0.42);
    var oy = H - mb - POT.Ro * Math.sin(pitch) * s0;
    potCam = F.makeCam(pitch, 0, s0, W / 2, oy);
    // 静止レイヤー（台所・スタジオ）
    styleCache = {};
    function sizeEl(el, w, h) {
      el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
      el.style.width = w + 'px'; el.style.height = h + 'px';
    }
    sizeEl(bgEl, W, H);
    var g = bgEl.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    F.drawKitchenBack(g, potCam, W, H);
    sizeEl(studioEl, W, H);
    g = studioEl.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    F.drawStudio(g, W, H, W / 2, H * 0.45, Math.max(W, H) * 0.75);
    // 手前のレイヤーは鍋（と炎の照り返し）のまわりだけの大きさ
    var tb = F.ell(potCam, POT.Ro, POT.H), gl = F.ell(potCam, POT.Ro * 1.45, POT.stoveZ);
    var fx0 = Math.max(0, Math.floor(gl.x - gl.rx - 4)), fy0 = Math.max(0, Math.floor(tb.y - 6));
    frontBox = { x: fx0, y: fy0, w: W - fx0, h: Math.min(H, Math.ceil(gl.y + gl.ry + 6)) - fy0 };
    // 作り直す前に古いオフスクリーンの画素を手放す（iPad の Safari は canvas のメモリ上限がきびしい）
    if (frontL) frontL.width = frontL.height = 0;
    if (fxL) fxL.width = fxL.height = 0;
    frontL = mkCanvas(frontBox.w * dpr, frontBox.h * dpr);
    g = frontL.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, -frontBox.x * dpr, -frontBox.y * dpr);
    F.drawPotFront(g, potCam);
    sizeEl(frontEl, frontBox.w, frontBox.h);
    frontDirty = true;
    // 液面エフェクト用
    var le = F.ell(potCam, POT.Ri, POT.L);
    fxBox = { x: le.x - le.rx - 2, y: le.y - le.ry - 2, w: le.rx * 2 + 4, h: le.ry * 2 + 4 };
    // 酸化膜はぼんやりした模様なので低めの解像度で持ち、変化があったときだけ描き直す
    fxS = 0.75;
    fxL = mkCanvas(fxBox.w * fxS, fxBox.h * fxS);
    fxG = fxL.getContext('2d');
    var tw = le.rx * 1.3, th = tw * potCam.upv[1];
    var tc = mkCanvas(Math.max(8, Math.round(tw * fxS)), Math.max(8, Math.round(th * fxS)));
    tc.getContext('2d').drawImage(filmTex, 0, 0, tc.width, tc.height);
    filmTile = { w: tw, h: th, pat: fxG.createPattern(tc, 'repeat') };
    fxKey = '';
  }

  // ---------- 結晶の姿勢 ----------
  function crystalXform(mirror) {
    var sw = Mx.mul(Mx.rotX(S.swing * 0.6), Mx.rotY(S.swing));
    var M = Mx.scale(Mx.mul(sw, Mx.mul(Mx.rotZ(S.spin), S.R0)), KC);
    var T = [0, 0, anchorZ()];
    if (mirror) {
      M = M.slice(); M[2] = -M[2]; M[5] = -M[5]; M[8] = -M[8];
      T = [0, 0, 2 * POT.L - T[2]];
    }
    return { M: M, T: T };
  }
  function anchorZ() { return POT.L - 0.62 + S.lift * S.p; }
  function growthOf(p) { return clamp(0.03 + p * 1.32, 0, 1); }

  // 結晶の中心のワールド座標
  function crystalCenterW() {
    var xf = crystalXform(false);
    var c = Mx.apply(Mx.mul(Mx.rotZ(S.spin), S.R0), [0, 0, 0]);
    var cc = Mx.apply(Mx.rotZ(S.spin), S.ccen);
    return [cc[0], cc[1], xf.T[2] + cc[2] + c[2] * 0];
  }

  // ---------- カメラ ----------
  function updateCam() {
    var z = S.zoom;
    if (z <= 0) { cam = potCam; return; }
    var pitch = potCam.pitch + (S.pitchA - potCam.pitch) * z;
    var c = crystalCenterW();
    var s1 = Math.min(W * 0.74, H * 0.6) / Math.max(2.2, S.extent);
    var scale = potCam.scale + (s1 - potCam.scale) * z;
    var tmp = F.makeCam(pitch, 0, scale, 0, 0);
    // pot カメラでの結晶中心の位置
    var p0 = F.proj(potCam, c[0], c[1], c[2]);
    var px = p0[0] + (W / 2 - p0[0]) * z, py = p0[1] + (H * 0.47 - p0[1]) * z;
    var q = F.proj(tmp, c[0], c[1], c[2]);
    tmp.ox = px - q[0]; tmp.oy = py - q[1];
    cam = tmp;
  }
  // pot レイヤーを今のカメラに合わせる変換（ピッチが同じ間だけ有効）
  function potXform() {
    var k = cam.scale / potCam.scale;
    return { k: k, tx: cam.ox - k * potCam.ox, ty: cam.oy - k * potCam.oy };
  }

  // ---------- 入力 ----------
  var ptr = { id: -1, down: false, x: 0, y: 0, lx: 0, ly: 0, sx: 0, sy: 0, t0: 0, moved: 0 };
  function screenToLiquid(x, y) {
    // pot カメラ前提（yaw=0）
    var c = potCam, sp = Math.sin(c.pitch), cp = Math.cos(c.pitch);
    var wx = (x - c.ox) / c.scale;
    var wy = ((c.oy - y) / c.scale - POT.L * cp) / sp;
    return [wx, wy];
  }
  function onLiquid(x, y) {
    var w = screenToLiquid(x, y);
    return w[0] * w[0] + w[1] * w[1] < POT.Ri * POT.Ri * 0.92 ? w : null;
  }
  function addRipple(x, y, amp) {
    S.ripples.push({ x: x, y: y, t0: S.t, amp: amp || 1 });
    if (S.ripples.length > 24) S.ripples.shift();
  }
  cv.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    if (ptr.down && e.pointerId !== ptr.id) return;
    try { cv.setPointerCapture(e.pointerId); } catch (er) { /* noop */ }
    ptr.id = e.pointerId; ptr.down = true;
    ptr.x = ptr.lx = ptr.sx = e.clientX; ptr.y = ptr.ly = ptr.sy = e.clientY;
    ptr.t0 = S.t; ptr.moved = 0;
    S.idle = 0; S.touched = true;
    if (S.phase === 'intro' || S.phase === 'cool' || S.phase === 'pull') {
      var w = onLiquid(e.clientX, e.clientY);
      if (w && S.zoom < 0.2) addRipple(w[0], w[1], 1);
    }
  }, { passive: false });
  cv.addEventListener('pointermove', function (e) {
    if (!ptr.down || e.pointerId !== ptr.id) return;
    e.preventDefault();
    ptr.x = e.clientX; ptr.y = e.clientY;
    var dx = ptr.x - ptr.lx, dy = ptr.y - ptr.ly;
    ptr.moved += Math.abs(dx) + Math.abs(dy);
    ptr.lx = ptr.x; ptr.ly = ptr.y;
    S.idle = 0;
    if (S.phase === 'pull') {
      if (dy < 0) {
        var liftPx = S.lift * potCam.scale * Math.cos(potCam.pitch);
        S.pend = Math.min(0.3, S.pend + (-dy) / liftPx);
      }
    } else if (S.phase === 'after' || (S.phase === 'bloom' && S.zoom > 0.6)) {
      S.spin += dx * 0.0085;
      S.spinV = S.spinV * 0.6 + dx * 0.0085 * 60 * 0.4;
      S.pitchA = clamp(S.pitchA - dy * 0.0042, 14 * DEG, 66 * DEG);
      S.afterTouched = true;
    }
  }, { passive: false });
  function endPtr(e) {
    if (e.pointerId !== ptr.id) return;
    ptr.down = false; ptr.id = -1;
    // 「やり直し」ボタン
    if (S.phase === 'after' && S.restartA > 0.6 && ptr.moved < 24) {
      var b = restartBtn();
      var dx = ptr.x - b.x, dy = ptr.y - b.y;
      if (dx * dx + dy * dy < (b.r * 1.5) * (b.r * 1.5)) { S.resetting = true; }
    }
  }
  cv.addEventListener('pointerup', endPtr);
  cv.addEventListener('pointercancel', endPtr);
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  document.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
  function restartBtn() {
    var r = Math.max(26, Math.min(W, H) * 0.04);
    return { x: W - r * 1.9, y: H - r * 1.9, r: r };
  }

  // ---------- 進行 ----------
  function setPhase(ph) { S.phase = ph; S.pt = 0; }

  function update(dt) {
    S.t += dt; S.pt += dt; S.idle += dt;
    var X = S.X;
    var i;
    // 熱い液面のゆらぎ（対流）：ときどき小さな波紋
    if ((S.phase === 'intro' || S.phase === 'cool') && Math.random() < dt * (S.phase === 'intro' ? 1.6 : 0.8)) {
      var ra = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * POT.Ri * 0.75;
      addRipple(Math.cos(ra) * rr, Math.sin(ra) * rr, 0.25 + Math.random() * 0.2);
    }
    if (S.phase === 'intro') {
      S.heat = 1;
      if (S.pt > 4.2 || (S.touched && S.pt > 2.6)) setPhase('cool');
    } else if (S.phase === 'cool') {
      S.heat = Math.max(0, 1 - S.pt / 1.6);
      S.cool = Math.min(1, S.pt / 3.5);
      var wd = ease((S.pt - 0.6) / 2.0);
      if (S.wireDrop < 0.98 && wd >= 0.98) { addRipple(0, 0, 1.2); }
      S.wireDrop = wd;
      if (S.pt > 2.9) { setPhase('pull'); S.idle = 0; }
    } else if (S.phase === 'pull') {
      S.cool = Math.min(1, S.cool + dt / 3.5);
      // 指で引いた分（速さに上限）、押しっぱなし、放っておくと自動
      var maxRate = 1 / 9.5, holdRate = 1 / 15, autoRate = 1 / 21;
      var step = Math.min(S.pend, maxRate * dt);
      S.pend -= step;
      if (ptr.down) step = Math.max(step, holdRate * dt);
      else if (S.idle > 2.2) step = Math.max(step, autoRate * dt * ease((S.idle - 2.2) / 1.5));
      if (step > 0) S.everPulled = true;
      var prevP = S.p;
      S.p = Math.min(1, S.p + step);
      S.swingV += (S.p - prevP) * 3.5 * (Math.sin(S.t * 2.3) > 0 ? 1 : -1);
      F.growCrystal(X, growthOf(S.p));
      // 液面から出たところから、ほんのり色づきはじめる
      var xf = crystalXform(false);
      for (i = 0; i < X.cubes.length; i++) {
        var c = X.cubes[i];
        if (c.r < 0.01) continue;
        var wz = xf.T[2] + xf.M[2] * c.c[0] + xf.M[5] * c.c[1] + xf.M[8] * c.c[2];
        if (c.emergeT < 0 && wz > POT.L + 0.05) {
          c.emergeT = S.t;
          addRipple((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.6, 0.8);
        }
        if (c.emergeT >= 0) c.ox = 0.14 * (1 - Math.exp(-(S.t - c.emergeT) / 2.6));
      }
      // しずく
      if (S.p > 0.05 && Math.random() < dt * 2.2) spawnDrip();
      if (S.p >= 1) {
        setPhase('bloom');
        X.cubes.forEach(function (c) { c.ox0 = c.ox; });
      }
    } else if (S.phase === 'bloom') {
      var bt = S.pt;
      X.cubes.forEach(function (c) {
        var q = (bt - 0.35 - c.depthIdx * 0.22 - c.oxDelay * 0.6) / 3.4;
        c.ox = c.ox0 + (1 - c.ox0) * easeIO(q);
      });
      if (bt < 1.6 && Math.random() < dt * 4) spawnDrip();
      S.zoom = easeIO((bt - 1.4) / 3.2);
      S.flash = Math.max(0, Math.min(1, (bt - 2.3) / 0.6)) * Math.max(0, 1 - (bt - 2.9) / 1.6);
      if (bt > 4.8) { setPhase('after'); S.hintT = 0; }
    } else if (S.phase === 'after') {
      S.zoom = 1;
      if (S.pt > 7) S.restartA = Math.min(1, S.restartA + dt / 1.2);
    }
    S.heat = S.phase === 'intro' ? 1 : S.heat;

    // 振り子（ゆれ）
    S.swingV += (-S.swing * 9 - S.swingV * 1.6) * dt;
    S.swing += S.swingV * dt;
    S.swing = clamp(S.swing, -0.12, 0.12);

    // 回転（余韻）
    if (S.phase === 'after' || S.phase === 'bloom') {
      if (!ptr.down) {
        var auto = 0.16;
        S.spinV += (auto - S.spinV) * Math.min(1, dt * 0.8);
        S.spin += S.spinV * dt;
      }
    }
    // 光の向き：ゆっくり回る。指の位置にも少し寄る
    S.fingerOn += ((ptr.down && S.zoom > 0.5 ? 1 : 0) - S.fingerOn) * Math.min(1, dt * 4);
    if (ptr.down) S.fingerAz = (ptr.x / W - 0.5) * 2.2;
    var az = S.lightAz + 0.55 * Math.sin(S.t * 0.21) * S.zoom + S.fingerAz * S.fingerOn;
    var el = 0.95 - 0.25 * S.zoom + (ptr.down ? (0.5 - ptr.y / H) * 0.6 * S.fingerOn : 0);
    F.setKey(Math.cos(el) * Math.sin(az), Math.cos(el) * Math.cos(az), Math.sin(el));
    F.env.keyI = 4.2 + 0.7 * S.zoom;
    F.exposure = 1.0 - 0.14 * S.zoom;
    F.env.sky[0] = 0.30 + 0.06 * S.zoom; F.env.sky[1] = 0.31 + 0.06 * S.zoom; F.env.sky[2] = 0.34 + 0.08 * S.zoom;

    // しずく
    for (i = S.drips.length - 1; i >= 0; i--) {
      var d = S.drips[i];
      d.vz -= 9.8 * dt; d.z += d.vz * dt;
      if (d.z <= POT.L) { addRipple(d.x, d.y, 0.55); S.drips.splice(i, 1); }
    }
    // 波紋の寿命
    for (i = S.ripples.length - 1; i >= 0; i--) if (S.t - S.ripples[i].t0 > 3.2) S.ripples.splice(i, 1);

    // やり直し
    if (S.resetting) {
      S.fade = Math.max(0, S.fade - dt / 0.7);
      if (S.fade <= 0) { newRun(S.seed + 1); S.fade = 0; S.fadeIn = true; }
    } else if (S.fadeIn) {
      S.fade = Math.min(1, S.fade + dt / 0.8);
      if (S.fade >= 1) S.fadeIn = false;
    }
  }

  function spawnDrip() {
    // 結晶の下のほうの、液面より上にある立方体から落ちる
    var xf = crystalXform(false), cs = S.X.cubes, best = [];
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i];
      if (c.r < 0.08) continue;
      var w = Mx.apply(xf.M, c.c);
      var wz = xf.T[2] + w[2] - c.r * KC * 0.9;
      if (wz > POT.L + 0.06) best.push({ x: w[0] + (Math.random() - 0.5) * c.r * KC, y: w[1] + (Math.random() - 0.5) * c.r * KC * 0.6, z: wz });
    }
    if (!best.length) return;
    best.sort(function (a, b) { return a.z - b.z; });
    var b = best[Math.floor(Math.random() * Math.min(3, best.length))];
    S.drips.push({ x: b.x, y: b.y, z: b.z, vz: -0.2, r: 0.035 + Math.random() * 0.03 });
  }

  // ---------- 描画 ----------
  var stats = { n: 0, avg: 0, max: 0, last: 0 };
  var DBG = F.dbg = F.dbg || {};
  function render() {
    var t0 = performance.now();
    updateCam();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    var potA = 1 - ease(S.zoom * 1.15);
    var px = potXform();
    var X = S.X;

    // 背景（別 canvas。カメラが寄るときは CSS の拡大で追従）
    var potTf = potA > 0 ? 'matrix(' + px.k.toFixed(5) + ',0,0,' + px.k.toFixed(5) + ',' + px.tx.toFixed(2) + ',' + px.ty.toFixed(2) + ')' : 'none';
    setStyle(bgEl, 'bg', 'opacity', DBG.noBack ? '0' : potA.toFixed(3));
    setStyle(bgEl, 'bg', 'transform', potTf);
    setStyle(bgEl, 'bg', 'visibility', potA > 0 ? 'visible' : 'hidden');
    setStyle(stageEl, 'st', 'opacity', S.fade.toFixed(3));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var xf = crystalXform(false);
    var aZ = xf.T[2];
    var inPot = S.zoom < 0.999;

    if (inPot && potA > 0.01) {
      // 液面に映る結晶
      var le = F.ell(cam, POT.Ri, POT.L);
      ctx.save();
      ctx.globalAlpha = potA;
      ctx.beginPath(); F.ellPath(ctx, le); ctx.clip();
      if (S.phase !== 'intro' && S.wireDrop > 0) {
        var xm = crystalXform(true);
        if (X.G > 0 && !DBG.noRefl) F.drawCrystal(ctx, X, cam, { M: xm.M, T: xm.T, kc: KC, clipZ: POT.L, clipDir: -1, mirror: true, dim: 0.62, edges: false, flat: !DBG.fullRefl });
        // 映った針金
        var wTop = wireTopZ();
        var a = F.proj(cam, 0, 0, POT.L), b = F.proj(cam, 0, 0, 2 * POT.L - wTop);
        ctx.strokeStyle = 'rgba(40,42,46,0.6)'; ctx.lineWidth = Math.max(2, cam.scale * 0.04);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
      ctx.restore();
      // 酸化膜・灯りのゆらぎ・波紋（鍋の座標で描く）
      if (!DBG.noFx) {
        ctx.save();
        ctx.globalAlpha = potA;
        ctx.setTransform(px.k * dpr, 0, 0, px.k * dpr, px.tx * dpr, px.ty * dpr);
        if (S.cool > 0) {
          drawFilm();
          ctx.drawImage(fxL, fxBox.x, fxBox.y, fxBox.w, fxBox.h);
        }
        drawLiquidLights(ctx);
        ctx.restore();
      }
    }

    // 結晶
    var glints = S.glints; glints.length = 0;
    var showX = S.phase !== 'intro' && S.wireDrop > 0.9;
    if (showX && !DBG.noX) {
      var clip = S.phase === 'pull' || (S.phase === 'bloom' && S.zoom < 0.5);
      F.drawCrystal(ctx, X, cam, {
        M: xf.M, T: xf.T, kc: KC, clipZ: POT.L, clipDir: clip ? 1 : 0, edges: true,
        glints: (S.phase === 'bloom' || S.phase === 'after') ? glints : null
      });
    }
    // 針金
    if (S.phase !== 'intro') {
      var zt = wireTopZ();
      var zb = Math.max(POT.L, wireBottomZ());
      if (S.zoom > 0) zb = wireBottomZ();
      var glow = 0;
      if (S.phase === 'pull' && S.idle > 1.2 && S.p < 0.97) glow = 0.5 + 0.5 * Math.sin(S.t * 4);
      if (S.zoom > 0) zt += S.zoom * 8; // 余韻では針金は画面の上まで
      var ring = F.drawWire(ctx, cam, 0, 0, zb, zt, RING_R, glow, 1 - ease(S.zoom * 1.6));
      S.ringScreen = ring;
      if (S.wireDrop < 1) {
        // まだ降りてくるところ
      }
      // 針金が液面に入るところ
      if (S.phase === 'cool' || S.phase === 'pull') {
        if (wireBottomZ() < POT.L + 0.02 && S.wireDrop > 0.9) {
          var e = F.ell(cam, 0.07, POT.L);
          ctx.strokeStyle = 'rgba(230,233,240,0.55)'; ctx.lineWidth = 1.2;
          ctx.beginPath(); F.ellPath(ctx, e); ctx.stroke();
        }
      }
    }
    // しずく
    for (var i = 0; i < S.drips.length; i++) {
      var d = S.drips[i], p = F.proj(cam, d.x, d.y, d.z), r = d.r * cam.scale;
      ctx.fillStyle = '#9fa3aa';
      ctx.beginPath(); ctx.ellipse(p[0], p[1], r, r * 1.35, 0, 0, 6.2832); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(p[0] - r * 0.3, p[1] - r * 0.4, r * 0.35, 0, 6.2832); ctx.fill();
    }

    // 鍋の手前（別 canvas。炎があるあいだだけ描き直す）
    setStyle(frontEl, 'fr', 'opacity', DBG.noFront ? '0' : potA.toFixed(3));
    setStyle(frontEl, 'fr', 'visibility', potA > 0 ? 'visible' : 'hidden');
    setStyle(frontEl, 'fr', 'transform', 'matrix(' + px.k.toFixed(5) + ',0,0,' + px.k.toFixed(5) + ',' + (px.tx + px.k * frontBox.x).toFixed(2) + ',' + (px.ty + px.k * frontBox.y).toFixed(2) + ')');
    if (potA > 0 && (S.heat > 0.001 || frontDirty)) {
      var fg2 = frontCtx;
      fg2.setTransform(1, 0, 0, 1, 0, 0);
      fg2.clearRect(0, 0, frontEl.width, frontEl.height);
      fg2.setTransform(dpr, 0, 0, dpr, -frontBox.x * dpr, -frontBox.y * dpr);
      F.drawFlameGlow(fg2, potCam, S.heat);
      fg2.drawImage(frontL, frontBox.x, frontBox.y, frontBox.w, frontBox.h);
      F.drawFlames(fg2, potCam, S.heat, S.t);
      frontDirty = S.heat > 0.001;
    }

    // きらめき
    if (glints.length) drawGlints(glints);
    // 色が咲く瞬間のやわらかい光
    if (S.flash > 0) {
      var cc = F.proj(cam, crystalCenterW()[0], crystalCenterW()[1], crystalCenterW()[2]);
      var R = Math.min(W, H) * 0.6;
      var fg = ctx.createRadialGradient(cc[0], cc[1], 0, cc[0], cc[1], R);
      fg.addColorStop(0, 'rgba(255,250,240,' + (0.18 * S.flash).toFixed(3) + ')');
      fg.addColorStop(1, 'rgba(255,250,240,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = fg; ctx.fillRect(cc[0] - R, cc[1] - R, R * 2, R * 2);
      ctx.globalCompositeOperation = 'source-over';
    }

    drawHints();
    if (S.phase === 'after') { var rb = restartBtn(); F.drawRestart(ctx, rb.x, rb.y, rb.r, S.restartA); }


    var dt = performance.now() - t0;
    stats.n++; stats.last = dt; stats.avg += (dt - stats.avg) * 0.05; if (stats.n > 30) stats.max = Math.max(stats.max, dt);
  }

  function wireBottomZ() {
    // 種結晶の上面から出る（まだ降りてくる途中なら、その位置）
    var top = wireTopZ() - WIRE_LEN;
    if (S.phase === 'cool' && S.wireDrop < 1) return top;
    var seed = S.X.cubes[0];
    var M = Mx.mul(Mx.rotZ(S.spin), S.R0);
    var up = [M[2], M[5], M[8]]; // 局所軸の z 成分 → 局所での「上」
    var mu = Math.max(Math.abs(up[0]), Math.abs(up[1]), Math.abs(up[2]));
    var a = Math.abs(up[0]) === mu ? 0 : Math.abs(up[1]) === mu ? 1 : 2;
    var sg = up[a] > 0 ? 0 : 1;
    var F0 = seed.faces[a * 2 + sg];
    var fl = F0.eta[F0.K];
    var h = seed.s > fl ? fl : seed.s;
    return anchorZ() + KC * seed.Rv[a] * h / mu;
  }
  function wireTopZ() {
    var base = anchorZ() + WIRE_LEN;
    if (S.phase === 'cool') return base + (1 - S.wireDrop) * 6;
    return base;
  }

  // 液面の酸化膜（低解像度のオフスクリーン。動きがあったときだけ描き直す）
  function drawFilm() {
    var le = F.ell(potCam, POT.Ri, POT.L);
    var ofx = (S.t * 3) % filmTile.w, ofy = (S.t * 1.2) % filmTile.h;
    var al = 0.5 * ease(S.cool);
    var cr = S.wireDrop > 0.9 ? (0.35 + 1.25 * ease(S.p * 1.4)) * potCam.scale : 0;
    var key = Math.round(ofx * fxS * 3) + ',' + Math.round(ofy * fxS * 3) + ',' + Math.round(al * 200) + ',' + Math.round(cr * fxS * 2);
    if (key === fxKey) return;
    fxKey = key;
    var g = fxG;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, fxL.width, fxL.height);
    g.setTransform(fxS, 0, 0, fxS, -fxBox.x * fxS, -fxBox.y * fxS);
    // 模様（繰り返しパターンを楕円で塗る）
    g.globalAlpha = al;
    g.save();
    g.translate(le.x - le.rx - ofx, le.y - le.ry - ofy);
    g.scale(1 / fxS, 1 / fxS);
    g.fillStyle = filmTile.pat;
    g.beginPath();
    g.ellipse((le.rx + ofx) * fxS, (le.ry + ofy) * fxS, le.rx * fxS, le.ry * fxS, 0, 0, 6.2832);
    g.fill();
    g.restore();
    g.globalAlpha = 1;
    // 結晶と針金のまわりは膜がよける
    if (cr > 0) {
      var cp = F.proj(potCam, 0, 0, POT.L);
      g.save(); g.translate(cp[0], cp[1]); g.scale(1, potCam.upv[1]);
      g.globalCompositeOperation = 'destination-out';
      var cg = g.createRadialGradient(0, 0, cr * 0.4, 0, 0, cr);
      cg.addColorStop(0, 'rgba(0,0,0,1)'); cg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = cg; g.beginPath(); g.arc(0, 0, cr, 0, 6.2832); g.fill();
      g.restore();
      g.globalCompositeOperation = 'source-over';
    }
  }

  // ゆらぐ天井の灯りと波紋（g は鍋の座標系になっていること）
  function drawLiquidLights(g) {
    var le = F.ell(potCam, POT.Ri, POT.L);
    var hx = le.x - le.rx * 0.18 + Math.sin(S.t * 0.7) * le.rx * 0.02;
    g.save(); g.translate(hx, le.y - le.ry * 0.12); g.scale(1, 0.4);
    var sh = 0.08 + 0.05 * Math.sin(S.t * 1.3);
    var hg = g.createRadialGradient(0, 0, 0, 0, 0, le.rx * 0.3);
    hg.addColorStop(0, 'rgba(255,255,255,' + sh.toFixed(3) + ')'); hg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hg; g.beginPath(); g.arc(0, 0, le.rx * 0.3, 0, 6.2832); g.fill();
    g.restore();
    var clipped = false;
    for (var i = 0; i < S.ripples.length; i++) {
      var rp = S.ripples[i], age = S.t - rp.t0;
      var a = rp.amp * Math.exp(-age * 1.3) * Math.min(1, age * 8);
      if (a < 0.01) continue;
      if (!clipped) { g.save(); g.beginPath(); F.ellPath(g, le); g.clip(); clipped = true; }
      var rad = 0.08 + age * 0.85;
      var c = F.proj(potCam, rp.x, rp.y, POT.L);
      var rx = rad * potCam.scale, ry = rx * potCam.upv[1];
      g.lineWidth = Math.max(1.5, potCam.scale * 0.035);
      g.strokeStyle = 'rgba(255,255,255,' + (0.38 * a).toFixed(3) + ')';
      g.beginPath(); g.ellipse(c[0], c[1] - 1, rx, ry, 0, 0, 6.2832); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,' + (0.32 * a).toFixed(3) + ')';
      g.beginPath(); g.ellipse(c[0], c[1] + 1.5, rx * 0.93, ry * 0.93, 0, 0, 6.2832); g.stroke();
      if (age > 0.25) {
        var r2 = rad * 0.55;
        g.strokeStyle = 'rgba(255,255,255,' + (0.2 * a).toFixed(3) + ')';
        g.beginPath(); g.ellipse(c[0], c[1], r2 * potCam.scale, r2 * potCam.scale * potCam.upv[1], 0, 0, 6.2832); g.stroke();
      }
    }
    if (clipped) g.restore();
  }

  var glintPhase = {};
  function drawGlints(gl) {
    gl.sort(function (a, b) { return b.I - a.I; });
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var n = Math.min(5, gl.length);
    for (var i = 0; i < n; i++) {
      var q = gl[i];
      var tw = 0.75 + 0.25 * Math.sin(S.t * 6 + q.id * 1.7);
      var a = clamp((q.I - 0.55) * 1.4, 0, 1) * tw * (S.phase === 'bloom' ? ease((S.pt - 1.2) / 1.5) : 1);
      if (a <= 0.02) continue;
      var sz = Math.min(110, 26 + q.R * 0.35) * (0.7 + 0.5 * a);
      ctx.globalAlpha = a;
      ctx.drawImage(glintImg, q.x - sz / 2, q.y - sz / 2, sz, sz);
    }
    ctx.restore();
  }

  function drawHints() {
    // 引き上げのヒント：わっかから上へすっと動く光の指
    if (S.phase === 'pull' && S.p < 0.96 && S.ringScreen && (!S.everPulled || S.idle > 1.6)) {
      var tt = (S.t % 2.0) / 2.0;
      var r = S.ringScreen;
      var a = Math.sin(tt * Math.PI) * 0.75;
      var y = r.y - tt * Math.min(H * 0.16, 150);
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,' + (a * 0.28).toFixed(3) + ')';
      ctx.strokeStyle = 'rgba(255,255,255,' + (a * 0.75).toFixed(3) + ')';
      ctx.lineWidth = 3;
      var fr = Math.max(18, r.r * 0.75);
      ctx.beginPath(); ctx.arc(r.x, y, fr, 0, 6.2832); ctx.fill(); ctx.stroke();
      // 軌跡
      ctx.strokeStyle = 'rgba(255,255,255,' + (a * 0.25).toFixed(3) + ')';
      ctx.lineWidth = fr * 0.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(r.x, r.y); ctx.lineTo(r.x, y + fr); ctx.stroke();
      ctx.restore();
    }
    // 回せるヒント（余韻のはじめ）
    if (S.phase === 'after' && !S.afterTouched && S.pt > 1.2 && (S.pt < 6 || S.idle > 8)) {
      var t2 = (S.pt % 2.4) / 2.4;
      var a2 = Math.sin(t2 * Math.PI) * 0.6;
      var cx = W / 2 + (t2 - 0.5) * Math.min(W, H) * 0.35, cy = H * 0.86;
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,' + (a2 * 0.25).toFixed(3) + ')';
      ctx.strokeStyle = 'rgba(255,255,255,' + (a2 * 0.7).toFixed(3) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, 20, 0, 6.2832); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  // ---------- ループ ----------
  var last = 0, MANUAL = !!Q.get('manual');
  // 重い端末では解像度を少しずつ下げる（2秒ごとにフレーム間隔の中央値を見る）
  // 重い端末向け：約2秒ごとのフレーム間隔の中央値が2回続けて 24ms を超えたら、描画解像度を1段下げる
  function adapt(ms) {
    if (document.hidden) { perf.buf.length = 0; return; }
    perf.buf.push(ms);
    if (perf.buf.length < 120) return;
    var b = perf.buf.slice().sort(function (a, c) { return a - c; });
    var med = b[b.length >> 1];
    perf.buf.length = 0;
    perf.windows++;
    if (perf.windows <= 1) return;           // 起動直後の窓は数えない
    perf.bad = med > 24 ? perf.bad + 1 : 0;
    perf.lastMed = med;
    if (perf.bad >= 2 && perf.level < PIX_LEVELS.length - 1 && dpr > 1.01) {
      perf.level++; perf.drops++; perf.bad = 0;
      layout();
    }
  }
  function frame(ts) {
    requestAnimationFrame(frame);
    if (MANUAL) return;
    if (!last) last = ts;
    var rawMs = ts - last;
    var dt = Math.min(0.05, rawMs / 1000) * SPEED;
    last = ts;
    if (rawMs > 0 && rawMs < 200) adapt(rawMs);
    update(dt);
    render();
  }

  newRun(+Q.get('seed') || (Date.now() % 100000));
  layout();
  window.addEventListener('resize', function () { layout(); });
  requestAnimationFrame(frame);

  // ヘッドレス確認用
  window.__f58 = {
    S: function () { return S; }, stats: stats, dpr: function () { return dpr; }, perf: perf,
    step: function (sec, n) { n = n || Math.round(sec * 60); for (var i = 0; i < n; i++) update(sec / n); render(); },
    render: render
  };
})();
