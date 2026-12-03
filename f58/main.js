// f58 ビスマス結晶 — 進行と遊び
// 溶けた鍋 → 火を止めて冷ます（縁から固まる・膜が厚くなる）→ わっかで結晶をすくい上げる → 虹色に咲く → 眺めて遊ぶ
// 操作で変わること：
//   どこを：つまみ（火）／液面（スプーンで膜すくい）／わっか（引き上げ）／小皿／こぼれた粒／結晶そのもの
//   何回 ：つまみの連打で火が強く／わっかのちょんちょんで縞模様／結晶のコンコンでかける／固まりは3回引くと割れる
//   いつ ：早すぎ＝小さい・熱すぎ＝溶ける・遅すぎ＝縁から固まって抜けない／膜が厚くて曇る。押しっぱなしはゆっくり大きく
//   順番 ：膜をすくってから引くとぴかぴか、引いてからでは曇ったまま
'use strict';
(function () {
  var F = window.F58;
  var cv = document.getElementById('c');
  var ctx = cv.getContext('2d');
  var stageEl = document.getElementById('stage');
  var bgEl = document.getElementById('bg'), studioEl = document.getElementById('studio'), frontEl = document.getElementById('front');
  var uiEl = document.getElementById('ui');
  var frontCtx = frontEl.getContext('2d'), uctx = uiEl.getContext('2d');
  var styleCache = {};
  function setStyle(el, key, prop, val) {
    var k = key + prop;
    if (styleCache[k] !== val) { styleCache[k] = val; el.style[prop] = val; }
  }
  var frontDirty = true;
  var Q = new URLSearchParams(location.search);
  var SPEED = +Q.get('speed') || 1;
  var DEG = Math.PI / 180, TAU = Math.PI * 2;
  var POT = F.POT;
  var Mx = F.mat;

  var W = 0, H = 0, dpr = 1;
  var PIX_LEVELS = [3.8e6, 2.8e6, 2.1e6, 1.5e6];
  var perf = { buf: [], t: 0, drops: 0, level: 0, bad: 0, windows: 0, lastMed: 0 };
  var potCam = null, cam = null;
  var frontBox = null;
  var frontL = null, fxL = null, fxG = null, dxL = null, dxG = null, fxBox = null, fxS = 1, filmTile = null, drossTile = null, fxKey = '';
  var crustPat = null, crustPatU = null, gridRect = null;
  var filmTex = F.makeFilmTexture(5), drossTex = F.makeDrossTex();
  var glintImg = F.makeGlint();
  var UI = { knob: { x: 0, y: 0, r: 40 }, dish: { x: 0, y: 0, r: 80 } };

  function mkCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    return c;
  }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function ease(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function easeIO(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function hyp(x, y) { return Math.sqrt(x * x + y * y); }
  function sfx(n, k) { if (F.sfx) F.sfx(n, k); }

  // ---------- 定数 ----------
  var KC = 0.68, WIRE_LEN = 2.0, RING_R = 0.36;
  var HMAX = 3.0, ZREL_MIN = -2.28;
  var NSEC = 40, FG = 16, CS = 2 * POT.Ri / FG;
  var FIRE_T = [0, 0.74, 0.9, 1.0], FIRE_HEAT = [0, 0.55, 1.0, 1.45];
  var STRIPE = [0, 70, -50, 110, 30];
  var STY = {
    normal: { iv: 1.0, dirW: [0.9, 0.9, 0.9, 0.9, 0.1, 1.2], rMul: [0.5, 0.95], minR: 0.28, pMin: 0.34, elong: 0.4 },
    wide: { iv: 0.85, rMul: [0.6, 0.92], minR: 0.3, pMin: 0.34, elong: 0.5 },
    spiral: { iv: 0.8, rMul: [0.8, 0.95], minR: 0.3, pMin: 0.28, elong: 0.15 },
    cluster: { iv: 0.42, dirW: [1, 1, 1, 1, 0.7, 1.1], rMul: [0.3, 0.55], minR: 0.15, pMin: 0.16, elong: 0.2 }
  };

  // ---------- 保存（見つけた結果の種類） ----------
  var STORE_KEY = 'f58.kinds.v1';
  var store = { seen: {}, runs: 0 };
  try { var js = localStorage.getItem(STORE_KEY); if (js) { var o = JSON.parse(js); if (o && o.seen) store = o; } } catch (e) { /* 保存なしで続ける */ }
  function saveStore() { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) { /* noop */ } }
  function discover(kind) {
    if (S.kinds[kind]) return;
    S.kinds[kind] = S.t;
    var first = !store.seen[kind];
    store.seen[kind] = (store.seen[kind] || 0) + 1;
    if (first) S.newKinds[kind] = true;
    saveStore();
  }

  // ---------- 状態 ----------
  var S = {};

  function newRun(seed) {
    var rnd = F.rng(seed * 7919 + 13);
    var X = F.newCrystal(seed);
    var yaw0 = (rnd() < 0.5 ? -1 : 1) * (0.42 + rnd() * 0.34);
    var R0 = Mx.mul(Mx.rotZ(yaw0), Mx.mul(Mx.rotX(0.16 + rnd() * 0.2), Mx.rotY((rnd() * 2 - 1) * 0.22)));
    var crustN = new Float32Array(NSEC), ph1 = rnd() * 6.28, ph2 = rnd() * 6.28;
    for (var i = 0; i < NSEC; i++) { var a = i / NSEC * TAU; crustN[i] = 0.6 * Math.sin(a * 3 + ph1) + 0.4 * Math.sin(a * 5 + ph2); }
    var film = new Float32Array(FG * FG);
    for (i = 0; i < film.length; i++) film[i] = 0.05 + 0.04 * rnd();
    store.runs = (store.runs || 0) + 1; saveStore();
    S = {
      seed: seed, X: X, R0: R0, rnd: rnd,
      phase: 'intro', t: 0, pt: 0,
      h: 0, pend: 0, fire: 2, heat: 1, T: 1, fz: 0, crust: new Float32Array(NSEC), crustN: crustN,
      film: film, filmVer: 0, filmT: 0, drossMax: 0,
      wireDrop: 0,
      ccen: [0, 0, 0], extent: 3,
      spin: 0, spinV: 0, swing: 0, swingV: 0,
      zoom: 0, pitchA: 36 * DEG,
      ripples: [], drips: [], glints: [], bubbles: [], puddles: [], spills: [], flyDrops: [], pfx: [], sfxP: [],
      idle: 0, touched: false, everPulled: false, knobTouched: false,
      lightAz: -0.7, fingerAz: 0, fingerOn: 0,
      restartA: 0, fade: 1, resetting: false, flash: 0, hintT: 0, afterTouched: false,
      st: { wide: 0, wideDir: 0, twist: 0, jig: 0 },
      spawnClk: 0, twR: 0, styleL: null, seg: 0, lastLiftT: -9, lowerT: -9, yankT: -9, splashCd: 0,
      vis: true, cLo: 0, cHi: 0,
      stuck: false, strain: 0, tugs: 0, tugArm: false, plate: null, plateScr: null,
      bare: false,
      boilT: 0, spillCd: 0,
      spoon: { st: 'rest', sx: 0, sy: 0, on: false, prev: null, load: 0, crumbs: 0, flyT: 0, fx0: 0, fy0: 0, ripT: 0 },
      dish: { film: 0, crumbs: 0, skims: 0, flower: 0, flowerOn: false, jig: 0, burst: 0 },
      knob: { downT: -1, held: false, lastTapT: -9, ramped: false, rampT: 0, turn: 0.62 * 2 },
      kinds: {}, newKinds: {}, grade: 0, gradePrev: 0, gradeT: 0,
      after: { taps: [], mode: '', heatAcc: 0, hx: 0, hy: 0, revN: 0, revT: -9, lastSx: 0, lastSy: 0, chips: [], shards: [], flowerBurst: 0, polishFrom: 0, sizzleT: 0, btnA: 0, iconsA: 0 },
      returned: false, bloomT0: -9, bloomSfx: false, cbox: null
    };
    F.growCrystal(X);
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
    sizeEl(uiEl, W, H);
    // 手前のレイヤーは鍋（と炎の照り返し）のまわりだけの大きさ
    var tb = F.ell(potCam, POT.Ro, POT.H), gl = F.ell(potCam, POT.Ro * 1.45, POT.stoveZ);
    var fx0 = Math.max(0, Math.floor(gl.x - gl.rx - 4)), fy0 = Math.max(0, Math.floor(tb.y - 6));
    frontBox = { x: fx0, y: fy0, w: W - fx0, h: Math.min(H, Math.ceil(gl.y + gl.ry + 6)) - fy0 };
    // 作り直す前に古いオフスクリーンの画素を手放す（iPad の Safari は canvas のメモリ上限がきびしい）
    if (frontL) frontL.width = frontL.height = 0;
    if (fxL) fxL.width = fxL.height = 0;
    if (dxL) dxL.width = dxL.height = 0;
    frontL = mkCanvas(frontBox.w * dpr, frontBox.h * dpr);
    g = frontL.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, -frontBox.x * dpr, -frontBox.y * dpr);
    F.drawPotFront(g, potCam);
    sizeEl(frontEl, frontBox.w, frontBox.h);
    frontDirty = true;
    // 液面エフェクト用（膜は低めの解像度で持ち、変化があったときだけ描き直す）
    var le = F.ell(potCam, POT.Ri, POT.L);
    fxBox = { x: le.x - le.rx - 2, y: le.y - le.ry - 2, w: le.rx * 2 + 4, h: le.ry * 2 + 4 };
    fxS = 0.75;
    fxL = mkCanvas(fxBox.w * fxS, fxBox.h * fxS); fxG = fxL.getContext('2d');
    dxL = mkCanvas(fxBox.w * fxS, fxBox.h * fxS); dxG = dxL.getContext('2d');
    var tw = le.rx * 1.3, th = tw * potCam.upv[1];
    var tc = mkCanvas(Math.max(8, Math.round(tw * fxS)), Math.max(8, Math.round(th * fxS)));
    tc.getContext('2d').drawImage(filmTex, 0, 0, tc.width, tc.height);
    filmTile = { w: tw, h: th, pat: fxG.createPattern(tc, 'repeat') };
    var dw = le.rx * 0.9, dh = dw * potCam.upv[1];
    var dc = mkCanvas(Math.max(8, Math.round(dw * fxS)), Math.max(8, Math.round(dh * fxS)));
    dc.getContext('2d').drawImage(drossTex, 0, 0, dc.width, dc.height);
    drossTile = { w: dw, h: dh, pat: dxG.createPattern(dc, 'repeat') };
    // 固まり（縁から伸びる）
    var ct = F.makeCrustTex(potCam.scale * 1.3, potCam.scale * 1.3 * potCam.upv[1]);
    crustPat = ctx.createPattern(ct, 'repeat'); crustPatU = uctx.createPattern(ct, 'repeat');
    // 膜の格子 → 画面の長方形（鍋の座標）
    var gl0 = F.proj(potCam, -POT.Ri, POT.Ri, POT.L), gl1 = F.proj(potCam, POT.Ri, -POT.Ri, POT.L);
    gridRect = { x: gl0[0], y: gl0[1], w: gl1[0] - gl0[0], h: gl1[1] - gl0[1] };
    fxKey = '';
    // 道具の位置
    var kr = clamp(Math.min(W, H) * 0.06, 34, 70);
    UI.knob = { x: kr * 1.85, y: H - kr * 1.75, r: kr };
    var dr = clamp(Math.min(W, H) * 0.085, 52, 105);
    UI.dish = { x: W - dr * 1.75, y: H - dr * 1.2, r: dr };
  }
  var fmC = mkCanvas(FG, FG), fmG = fmC.getContext('2d'), fmImg = fmG.createImageData(FG, FG);
  var dmC = mkCanvas(FG, FG), dmG = dmC.getContext('2d'), dmImg = dmG.createImageData(FG, FG);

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
  function anchorZ() { return POT.L - 0.62 + S.h; }
  function crystalCenterW() {
    var cc = Mx.apply(Mx.rotZ(S.spin), S.ccen);
    return [cc[0], cc[1], anchorZ() + cc[2]];
  }
  // 立方体ごとの高さの範囲（ワールド）
  function crystalRanges(xf) {
    var M = xf.M, T2 = xf.T[2], cs = S.X.cubes, lo = 1e9, hi = -1e9, vis = false;
    var a0 = Math.abs(M[2]), a1 = Math.abs(M[5]), a2 = Math.abs(M[8]);
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i];
      var wz = T2 + M[2] * c.c[0] + M[5] * c.c[1] + M[8] * c.c[2];
      var ext = c.s * (c.Rv[0] * a0 + c.Rv[1] * a1 + c.Rv[2] * a2);
      c.wz0 = wz; c.lo = wz - ext; c.hi = wz + ext;
      if (c.s > 0.03) { vis = true; if (c.lo < lo) lo = c.lo; if (c.hi > hi) hi = c.hi; }
    }
    S.vis = vis; S.cLo = lo; S.cHi = hi;
  }

  // ---------- カメラ ----------
  function updateCam() {
    var z = S.zoom;
    if (z <= 0) { cam = potCam; return; }
    var pitch = potCam.pitch + (S.pitchA - potCam.pitch) * z;
    var c = crystalCenterW();
    // 小さい結晶は小さく見えるように、基準の大きさで割る
    var s1 = Math.min(W * 0.74, H * 0.6) / Math.max(3.1, S.extent);
    var scale = potCam.scale + (s1 - potCam.scale) * z;
    var tmp = F.makeCam(pitch, 0, scale, 0, 0);
    var p0 = F.proj(potCam, c[0], c[1], c[2]);
    var px = p0[0] + (W / 2 - p0[0]) * z, py = p0[1] + (H * 0.47 - p0[1]) * z;
    var q = F.proj(tmp, c[0], c[1], c[2]);
    tmp.ox = px - q[0]; tmp.oy = py - q[1];
    cam = tmp;
  }
  function potXform() {
    var k = cam.scale / potCam.scale;
    return { k: k, tx: cam.ox - k * potCam.ox, ty: cam.oy - k * potCam.oy };
  }

  // ---------- 液面・膜の格子 ----------
  function screenToLiquid(x, y) {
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
  function cellR2(i, j) { var x = -POT.Ri + (i + 0.5) * CS, y = -POT.Ri + (j + 0.5) * CS; return x * x + y * y; }
  // 真ん中（結晶が出てくるところ）の膜の厚さ
  function filmCenter() {
    var s = 0, n = 0;
    for (var j = 0; j < FG; j++) for (var i = 0; i < FG; i++) {
      var r2 = cellR2(i, j);
      if (r2 > 1.25) continue;
      var w = 1.3 - Math.sqrt(r2);
      s += S.film[j * FG + i] * w; n += w;
    }
    return n ? s / n : 0;
  }
  function crustSector(a) { return ((Math.floor((a + Math.PI) / TAU * NSEC) % NSEC) + NSEC) % NSEC; }

  // ---------- 入力 ----------
  var ptr = { id: -1, down: false, x: 0, y: 0, lx: 0, ly: 0, sx: 0, sy: 0, t0: 0, moved: 0, mode: '', lastMoveT: 0, lts: 0, ang: null, revT: -9, revTy: -9, lastSx: 0, lastSy: 0, idx: -1, segDx: 0, segDy: 0, segT0: 0, segX0: 0 };
  function potView() {
    return S.zoom < 0.25 && (S.phase === 'intro' || S.phase === 'cool' || S.phase === 'pull' || S.phase === 'return');
  }
  function hitKnob(x, y) { var k = UI.knob; return hyp(x - k.x, y - k.y) < k.r * 1.75; }
  function hitDish(x, y) {
    var d = UI.dish, dx = (x - d.x) / (d.r * 1.15), dy = (y - d.y) / (d.r * 0.7);
    return dx * dx + dy * dy < 1;
  }
  function hitPuddle(x, y) {
    for (var i = 0; i < S.puddles.length; i++) {
      var p = S.puddles[i];
      if (p.hop) continue;
      var q = F.proj(potCam, p.x, p.y, p.z);
      if (hyp(x - q[0], y - q[1]) < Math.max(34, p.r * potCam.scale * 1.8)) return i;
    }
    return -1;
  }
  function distSeg(x, y, ax, ay, bx, by) {
    var vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy;
    var t = L2 > 0 ? clamp(((x - ax) * vx + (y - ay) * vy) / L2, 0, 1) : 0;
    return hyp(x - ax - vx * t, y - ay - vy * t);
  }
  function nearWire(x, y) {
    var rc = S.ringScreen;
    if (rc && hyp(x - rc.x, y - rc.y) < Math.max(58, rc.r * 1.9)) return true;
    var a = F.proj(potCam, 0, 0, POT.L);
    if (rc && distSeg(x, y, a[0], a[1], rc.x, rc.y) < Math.max(50, potCam.scale * 0.8)) return true;
    var w = screenToLiquid(x, y);
    return w[0] * w[0] + w[1] * w[1] < 0.85 * 0.85;
  }
  function hitCrystal(x, y) {
    var b = S.cbox;
    return b && x > b.x0 - 24 && x < b.x1 + 24 && y > b.y0 - 24 && y < b.y1 + 24;
  }
  function inPoly(x, y, p) {
    var c = false, n = p.length / 2;
    for (var i = 0, j = n - 1; i < n; j = i++) {
      var xi = p[i * 2], yi = p[i * 2 + 1], xj = p[j * 2], yj = p[j * 2 + 1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c;
    }
    return c;
  }
  function pickMode(x, y) {
    if (potView()) {
      if (hitKnob(x, y)) return 'knob';
      var pi = hitPuddle(x, y);
      if (pi >= 0) { ptr.idx = pi; return 'puddle'; }
      if (hitDish(x, y) && S.spoon.st !== 'held') return 'dish';
      if ((S.phase === 'pull' || S.phase === 'cool') && nearWire(x, y)) return 'lift';
      if (onLiquid(x, y)) return 'liquid';
      if (S.phase === 'pull') return 'lift';
      return 'none';
    }
    if (S.phase === 'after' || (S.phase === 'bloom' && S.zoom > 0.6)) {
      if (S.phase === 'after') {
        var A = S.after;
        if (A.btnA > 0.6) {
          var rb = restartBtn(), pb = potBtn();
          if (hyp(x - rb.x, y - rb.y) < rb.r * 1.5) return 'btnRestart';
          if (hyp(x - pb.x, y - pb.y) < pb.r * 1.5) return 'btnPot';
        }
        for (var i = 0; i < A.chips.length; i++) {
          var ch = A.chips[i];
          if (ch.state === 'back') continue;
          var q = F.proj(cam, ch.p[0], ch.p[1], ch.p[2]);
          if (hyp(x - q[0], y - q[1]) < ch.cube.R * KC * cam.scale * 1.4 + 18) { ptr.idx = i; return 'chip'; }
        }
        if (S.dish.flowerOn) { var fp = flowerPos(); if (hyp(x - fp.x, y - fp.y) < fp.r * 1.3) return 'flower'; }
        if (S.plate && S.plateScr && inPoly(x, y, S.plateScr) && !hitCubeNear(x, y)) return 'plate';
      }
      if (hitCrystal(x, y)) return 'crystal';
      return 'rotate';
    }
    return 'none';
  }
  function hitCubeNear(x, y) {
    var cs = S.X.cubes;
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i];
      if (c._sx === undefined || c.s < 0.1) continue;
      if (hyp(x - c._sx, y - c._sy) < c.R * c.s * KC * cam.scale * 0.8) return true;
    }
    return false;
  }

  cv.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    if (F.audioInit) F.audioInit();
    if (ptr.down && e.pointerId !== ptr.id) return;
    try { cv.setPointerCapture(e.pointerId); } catch (er) { /* noop */ }
    ptr.id = e.pointerId; ptr.down = true;
    ptr.x = ptr.lx = ptr.sx = e.clientX; ptr.y = ptr.ly = ptr.sy = e.clientY;
    ptr.t0 = S.t; ptr.moved = 0; ptr.lastMoveT = S.t; ptr.lts = e.timeStamp; ptr.ang = null;
    ptr.lastSx = ptr.lastSy = 0; ptr.hist = [{ t: S.t, y: e.clientY }];
    ptr.segDx = ptr.segDy = 0; ptr.segT0 = S.t; ptr.segX0 = e.clientX;
    S.idle = 0; S.touched = true;
    ptr.mode = pickMode(e.clientX, e.clientY);
    var w;
    switch (ptr.mode) {
      case 'knob': S.knob.downT = S.t; S.knob.held = true; S.knob.ramped = false; S.knob.rampT = 0; S.knobTouched = true; break;
      case 'puddle': hopPuddle(ptr.idx); break;
      case 'liquid':
        w = onLiquid(e.clientX, e.clientY);
        if (w) { addRipple(w[0], w[1], 1); sfx('drip'); }
        break;
      case 'lift':
        w = onLiquid(e.clientX, e.clientY);
        if (w && S.zoom < 0.2) addRipple(w[0], w[1], 0.6);
        break;
      case 'crystal':
        var A = S.after; A.mode = ''; A.revN = 0; A.lastSx = A.lastSy = 0; A.hx = e.clientX; A.hy = e.clientY;
        break;
    }
  }, { passive: false });
  cv.addEventListener('pointermove', function (e) {
    if (!ptr.down || e.pointerId !== ptr.id) return;
    e.preventDefault();
    ptr.x = e.clientX; ptr.y = e.clientY;
    var dx = ptr.x - ptr.lx, dy = ptr.y - ptr.ly;
    // 上向きの速さ（直近 0.15 秒の窓で測る）
    var hs = ptr.hist || (ptr.hist = []);
    hs.push({ t: S.t, y: ptr.y });
    while (hs.length > 2 && S.t - hs[1].t > 0.15) hs.shift();
    var vUp = (hs[0].y - ptr.y) / Math.max(0.06, S.t - hs[0].t) / 1000;
    ptr.moved += Math.abs(dx) + Math.abs(dy);
    ptr.lx = ptr.x; ptr.ly = ptr.y;
    if (Math.abs(dx) + Math.abs(dy) > 1.5) ptr.lastMoveT = S.t;
    S.idle = 0;
    switch (ptr.mode) {
      case 'lift': liftMove(dx, dy, vUp, ptr.x, ptr.y); break;
      case 'liquid': if (ptr.moved > 8) { ptr.mode = 'spoon'; spoonGrab(); spoonMove(ptr.x, ptr.y); } break;
      case 'dish': if (ptr.moved > 10) { ptr.mode = 'spoon'; spoonGrab(); spoonMove(ptr.x, ptr.y); } break;
      case 'spoon': spoonMove(ptr.x, ptr.y); break;
      case 'crystal': crystalMove(dx, dy, ptr.x, ptr.y); break;
      case 'rotate': rotateMove(dx, dy); break;
    }
  }, { passive: false });
  function endPtr(e) {
    if (e.pointerId !== ptr.id) return;
    ptr.down = false; ptr.id = -1;
    var tap = ptr.moved < 16 && S.t - ptr.t0 < 0.4;
    switch (ptr.mode) {
      case 'knob': if (!S.knob.ramped) knobTap(); S.knob.held = false; break;
      case 'dish': if (ptr.moved < 10) dishTap(); break;
      case 'spoon': spoonRelease(); break;
      case 'lift': wideSeg(); if (tap && S.phase === 'pull') liftTap(); break;
      case 'crystal':
        if (S.after.mode === '' && tap) crystalTap(ptr.x, ptr.y);
        if (S.after.mode === 'polish') S.afterTouched = true;
        S.after.mode = '';
        break;
      case 'btnRestart': if (ptr.moved < 24) { S.resetting = true; sfx('swish'); } break;
      case 'btnPot': if (ptr.moved < 24) startReturn(); break;
      case 'chip': if (ptr.moved < 24) chipBack(ptr.idx); break;
      case 'flower': if (ptr.moved < 24) flowerTap(); break;
      case 'plate': if (ptr.moved < 24) plateTap(); break;
    }
    ptr.mode = '';
  }
  cv.addEventListener('pointerup', endPtr);
  cv.addEventListener('pointercancel', endPtr);
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  document.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
  function restartBtn() {
    var r = Math.max(26, Math.min(W, H) * 0.04);
    return { x: W - r * 1.9, y: H - r * 1.9, r: r };
  }
  function potBtn() {
    var r = Math.max(26, Math.min(W, H) * 0.04);
    return { x: r * 1.9, y: H - r * 1.9, r: r };
  }
  function flowerPos() {
    var r = Math.min(W, H) * 0.075;
    return { x: W * (W > H ? 0.82 : 0.8), y: H * (W > H ? 0.7 : 0.76), r: r };
  }

  // --- つまみ ---
  function setFire(l) {
    if (l === S.fire) return;
    var was = S.fire;
    S.fire = l; frontDirty = true;
    sfx('click'); sfx(l > was ? 'fireOn' : 'fireOff');
  }
  function knobTap() {
    var k = S.knob;
    if (S.t - k.lastTapT < 0.55 && S.fire > 0) setFire(Math.min(3, S.fire + 1));
    else setFire(S.fire > 0 ? 0 : 1);
    k.lastTapT = S.t;
  }

  // --- わっか（引き上げ） ---
  function liftMove(dx, dy, vUp, x, y) {
    var pxw = potCam.scale * Math.cos(potCam.pitch), st = S.st;
    // わっかのまわりをぐるぐる（ねじり）
    var rc = S.ringScreen, da = 0;
    if (rc) {
      var ax = x - rc.x, ay = y - rc.y, d = hyp(ax, ay);
      if (d > rc.r * 1.1) {
        var a = Math.atan2(ay, ax);
        if (ptr.ang !== null) {
          da = a - ptr.ang;
          if (da > Math.PI) da -= TAU; if (da < -Math.PI) da += TAU;
          if (Math.abs(da) < 0.6) { st.twist += da; S.spin -= da * 0.35; S.twR += Math.abs(da); } else da = 0;
        }
        ptr.ang = a;
      } else ptr.ang = null;
    }
    // 上下：ぐるぐる回している間は、ほとんど上がり下がりしない
    var kl = S.twR > 0.5 ? 0.15 : 1;
    if (dy < 0) S.pend = Math.min(0.6, S.pend + (-dy) / pxw * kl);
    else if (dy > 0) S.pend = Math.max(-0.6, S.pend - dy / pxw * kl);
    if (vUp > 1.5 && S.phase === 'pull' && kl === 1) S.yankT = S.t;
    // 横：ひと振りごとにまっすぐ横に動いたかを見る（ぐるぐるや小刻みは数えない）
    ptr.segDx += Math.abs(dx); ptr.segDy += Math.abs(dy);
    if (Math.abs(dx) > 1.3 * Math.abs(dy)) S.swingV += dx * 0.0015;
    var sx = Math.abs(dx) > 2.5 ? (dx > 0 ? 1 : -1) : 0;
    if (sx && ptr.lastSx && sx !== ptr.lastSx) {
      wideSeg();
      // ゆさゆさ（すばやい切り返し）
      if (S.t - ptr.revT < 0.35) { st.jig += 1; S.swingV += sx * 0.25; }
      ptr.revT = S.t;
    }
    if (sx) ptr.lastSx = sx;
    var sy = Math.abs(dy) > 2.5 ? (dy > 0 ? 1 : -1) : 0;
    if (sy && ptr.lastSy && sy !== ptr.lastSy) { if (S.t - ptr.revTy < 0.35) st.jig += 1; ptr.revTy = S.t; }
    if (sy) ptr.lastSy = sy;
  }
  function wideSeg() {
    var sdx = ptr.segDx, sdy = ptr.segDy, dur = S.t - ptr.segT0;
    if (sdx > 40 && sdx > 2.2 * sdy && dur > 0.2 && S.twR < 0.5) {
      S.st.wide += sdx / potCam.scale; S.st.wideDir += (ptr.x > ptr.segX0 ? 1 : -1) * sdx / potCam.scale;
    }
    ptr.segDx = ptr.segDy = 0; ptr.segT0 = S.t; ptr.segX0 = ptr.x;
  }
  function liftTap() { S.pend = Math.min(0.6, S.pend + 0.16); sfx('click'); }
  // すくい方は一度決まると、別のすくい方をするまで続く
  function curStyle() {
    var st = S.st, sNow = null;
    if (st.jig >= 3) sNow = 'cluster';
    else if (Math.abs(st.twist) >= 4.0) sNow = 'spiral';
    else if (st.wide >= 1.2) sNow = 'wide';
    if (sNow) {
      // 決まったすくい方以外のたまりは消す（ぐるぐるの横成分などで切りかわらないように）
      if (sNow === 'cluster') { st.twist = Math.min(Math.abs(st.twist), 2) * (st.twist < 0 ? -1 : 1); st.wide = Math.min(st.wide, 0.5); }
      else if (sNow === 'spiral') st.wide = Math.min(st.wide, 0.5);
      if (sNow !== S.styleL) { S.styleL = sNow; if (S.phase === 'pull' || S.phase === 'return') styleFx(sNow); }
    }
    return S.styleL || 'normal';
  }
  // すくい方が変わった合図：わっかのまわりに小さな光（形のちがいが目で分かるように）
  function styleFx(sn) {
    var r = S.ringScreen; if (!r) return;
    var col = sn === 'spiral' ? [190, 150, 255] : sn === 'wide' ? [120, 210, 255] : [255, 200, 120];
    for (var k = 0; k < 10; k++) {
      var a = k / 10 * TAU;
      S.sfxP.push({ type: 'spark', x: r.x + Math.cos(a) * r.r * 1.2, y: r.y + Math.sin(a) * r.r * 1.2, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90, g: 0, age: 0, life: 0.6, size: 5, col: col });
    }
    sfx('tink');
  }

  // --- スプーン ---
  function spoonGrab() { var sp = S.spoon; sp.st = 'held'; sp.on = false; sp.prev = null; sfx('swish'); }
  function spoonMove(x, y) {
    var sp = S.spoon; sp.sx = x; sp.sy = y;
    var w = screenToLiquid(x, y), r = hyp(w[0], w[1]);
    var rMax = POT.Ri - 0.35;
    if (r < rMax + 0.35) {
      // 結晶と針金のまわりはよける（膜だけすくう）
      var rMin = (S.phase === 'pull' || S.phase === 'cool' || S.phase === 'return') ? 0.85 : 0;
      if (r > rMax) { w[0] *= rMax / r; w[1] *= rMax / r; r = rMax; }
      if (r < rMin) { if (r < 1e-3) w = [rMin, 0]; else { w[0] *= rMin / r; w[1] *= rMin / r; } r = rMin; }
      if (sp.on && sp.prev) {
        var ddx = w[0] - sp.prev[0], ddy = w[1] - sp.prev[1], L = hyp(ddx, ddy), n = Math.min(30, Math.ceil(L / 0.12));
        for (var k = 1; k <= n; k++) skimAt(sp.prev[0] + ddx * k / n, sp.prev[1] + ddy * k / n);
      } else skimAt(w[0], w[1]);
      sp.on = true; sp.prev = w; sp.wx = w[0]; sp.wy = w[1];
    } else { sp.on = false; sp.prev = null; }
  }
  function skimAt(x, y) {
    var sp = S.spoon, R = 0.55, Ri = POT.Ri;
    var i0 = Math.max(0, Math.floor((x - R + Ri) / CS)), i1 = Math.min(FG - 1, Math.floor((x + R + Ri) / CS));
    var j0 = Math.max(0, Math.floor((y - R + Ri) / CS)), j1 = Math.min(FG - 1, Math.floor((y + R + Ri) / CS));
    var got = 0;
    for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
      var cx = -Ri + (i + 0.5) * CS - x, cy = -Ri + (j + 0.5) * CS - y;
      if (cx * cx + cy * cy > R * R) continue;
      var f = S.film[j * FG + i];
      if (f > 0.02) { var take = f * 0.85; S.film[j * FG + i] = f - take; got += take; }
    }
    sp.load += got / 24;
    if (got > 0.05) S.filmVer++;
    // 固まりの縁にあたったら、割ってすくう
    var r = hyp(x, y), si = crustSector(Math.atan2(y, x));
    for (var q = -2; q <= 2; q++) {
      var ii = (si + q + NSEC) % NSEC, d = S.crust[ii];
      if (d < 0.01) continue;
      var inner = Ri * (1 - d);
      if (r + 0.5 > inner) {
        var nd = clamp(1 - (r + 0.6) / Ri, 0, 1);
        if (nd < d) {
          sp.crumbs += (d - nd) * 0.5; S.crust[ii] = nd;
          if (Math.random() < 0.5) crumbFx(Math.cos(-Math.PI + (ii + 0.5) / NSEC * TAU) * inner, Math.sin(-Math.PI + (ii + 0.5) / NSEC * TAU) * inner, 2);
          if (q === 0) sfx('crack');
        }
      }
    }
    if (S.t - sp.ripT > 0.12) { sp.ripT = S.t; addRipple(x, y, 0.35); if (got > 0.05) sfx('skim'); }
  }
  function spoonRelease() {
    var sp = S.spoon;
    sp.st = 'fly'; sp.flyT = 0; sp.fx0 = sp.sx; sp.fy0 = sp.sy; sp.on = false; sp.prev = null;
  }
  function dishTap() {
    var d = S.dish;
    d.jig = 1;
    if (d.film > 0.1 || d.flowerOn) {
      // 膜のかけらがふわっと舞う（花は一度ひらいて、また閉じる）
      var n = d.flowerOn ? 22 : Math.min(16, 4 + Math.round(d.film * 4));
      for (var i = 0; i < n; i++) {
        var a = Math.random() * TAU;
        S.pfx.push({ type: 'scrap', x: UI.dish.x + Math.cos(a) * UI.dish.r * 0.3, y: UI.dish.y - UI.dish.r * 0.1, vx: Math.cos(a) * (40 + Math.random() * 90), vy: -(220 + Math.random() * 260), g: 520, age: 0, life: 1.6 + Math.random() * 0.6, size: UI.dish.r * (0.08 + Math.random() * 0.07), d: 20 + Math.random() * 200, rot: Math.random() * 6, rv: (Math.random() - 0.5) * 12, floor: UI.dish.y });
      }
      if (d.flowerOn) d.burst = 1;
      sfx('swish');
    } else sfx('tink', 0);
  }
  // こんろの上で、画面の中に見えていて、つまみ・小皿に重ならない場所をさがす
  function spotOk(x, y) {
    var q = F.proj(potCam, x, y, POT.stoveZ), m = Math.max(48, Math.min(W, H) * 0.06);
    if (q[0] < m || q[0] > W - m || q[1] < m || q[1] > H - m) return false;
    if (hyp(q[0] - UI.knob.x, q[1] - UI.knob.y) < UI.knob.r + 46) return false;
    if (hyp(q[0] - UI.dish.x, q[1] - UI.dish.y) < UI.dish.r + 46) return false;
    for (var i = 0; i < S.puddles.length; i++) if (!S.puddles[i].hop && hyp(S.puddles[i].x - x, S.puddles[i].y - y) < 0.42) return false;
    return true;
  }
  function stoveSpot(ang, pr) {
    for (var k = 0; k < 40; k++) {
      var da = (k >> 2) * 0.16 * ((k & 1) ? -1 : 1), rr = pr * (1 - 0.06 * ((k >> 1) & 1));
      var a = ang + da;
      if (a > -0.1) a = -0.1; if (a < -Math.PI + 0.1) a = -Math.PI + 0.1;   // 手前側だけ
      var x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      if (rr >= POT.Ro * 1.08 && spotOk(x, y)) return [x, y];
    }
    // 見つからないとき：鍋のすぐ横
    var sx = Math.cos(ang) < 0 ? -1 : 1;
    return [sx * POT.Ro * 1.2, -POT.Ro * 0.25];
  }
  function hopPuddle(i) {
    var p = S.puddles[i];
    if (!p || p.hop) return;
    p.hop = true; p.hopT = 0;
    var a = Math.random() * TAU, rr = 0.9 + Math.random() * 0.8;
    p.tx = Math.cos(a) * rr; p.ty = Math.sin(a) * rr;
    sfx('pop');
  }
  function crumbFx(wx, wy, n) {
    var q = F.proj(potCam, wx, wy, POT.L);
    for (var k = 0; k < n; k++) {
      S.pfx.push({ type: 'crumb', x: q[0], y: q[1], vx: (Math.random() - 0.5) * 120, vy: -(60 + Math.random() * 120), g: 600, age: 0, life: 0.5 + Math.random() * 0.3, size: potCam.scale * (0.04 + Math.random() * 0.04), rot: Math.random() * 6, rv: (Math.random() - 0.5) * 10 });
    }
  }

  // --- 余韻：結晶をさわる ---
  function rotateMove(dx, dy) {
    S.spin += dx * 0.0085;
    S.spinV = S.spinV * 0.6 + dx * 0.0085 * 60 * 0.4;
    S.pitchA = clamp(S.pitchA - dy * 0.0042, 14 * DEG, 66 * DEG);
    S.afterTouched = true;
  }
  function crystalMove(dx, dy, x, y) {
    var A = S.after;
    A.hx = x; A.hy = y;
    if (A.mode === 'heat') return;
    var sx = Math.abs(dx) > 1.5 ? (dx > 0 ? 1 : -1) : 0, sy = Math.abs(dy) > 1.5 ? (dy > 0 ? 1 : -1) : 0;
    if (sx && A.lastSx && sx !== A.lastSx) { if (S.t - A.revT < 0.6) A.revN++; A.revT = S.t; }
    if (sy && A.lastSy && sy !== A.lastSy) { if (S.t - A.revT < 0.6) A.revN++; A.revT = S.t; }
    if (sx) A.lastSx = sx; if (sy) A.lastSy = sy;
    // ごしごし（往復）は、回している途中からでもみがきに変わる
    if ((A.mode === '' || A.mode === 'rotate') && A.revN >= 2 && cloudAvg() > 0.03) { A.mode = 'polish'; A.polishFrom = Math.max(A.polishFrom, cloudAvg()); }
    if (A.mode === 'polish') polishAt(x, y, Math.abs(dx) + Math.abs(dy));
    else if (ptr.moved > 14) { A.mode = A.mode || 'rotate'; rotateMove(dx, dy); }
  }
  function polishAt(x, y, dist) {
    var cs = S.X.cubes, Rp = Math.min(W, H) * 0.15, any = false;
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i];
      if (c._sx === undefined || c.cloud <= 0) continue;
      var d = hyp(x - c._sx, y - c._sy);
      if (d > Rp + c.R * KC * cam.scale) continue;
      var k = 1 - clamp((d - c.R * KC * cam.scale * 0.5) / Rp, 0, 1);
      c.cloud = Math.max(0, c.cloud - dist * 0.0028 * k);
      any = true;
    }
    if (any) {
      if (Math.random() < 0.5) sparkFx(x + (Math.random() - 0.5) * 40, y + (Math.random() - 0.5) * 40, 1);
      sfx('polish');
    }
  }
  function crystalTap(x, y) {
    var A = S.after;
    sparkFx(x, y, 3);
    sfx('tink', (Math.random() * 4) | 0);
    A.taps.push(S.t);
    while (A.taps.length && S.t - A.taps[0] > 2.4) A.taps.shift();
    S.swingV += 0.12;
    if (A.taps.length >= 5) { chipOff(); A.taps.length = 0; }
  }
  function sparkFx(x, y, n) {
    for (var k = 0; k < n; k++) {
      var a = Math.random() * TAU, v = 30 + Math.random() * 80;
      S.sfxP.push({ type: 'spark', x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, g: 40, age: 0, life: 0.5 + Math.random() * 0.4, size: 10 + Math.random() * 12 });
    }
  }
  function chipOff() {
    var cs = S.X.cubes, best = null;
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i];
      if (c.axis < 0 || c.kids > 0 || c.s < 0.9) continue;
      if (!best || c.R < best.R) best = c;
    }
    if (!best) { S.swingV += 0.6; sfx('meh'); return; }
    var xf = crystalXform(false), M = xf.M, cc = best.c;
    var wp = [xf.T[0] + M[0] * cc[0] + M[3] * cc[1] + M[6] * cc[2], xf.T[1] + M[1] * cc[0] + M[4] * cc[1] + M[7] * cc[2], xf.T[2] + M[2] * cc[0] + M[5] * cc[1] + M[8] * cc[2]];
    F.removeCube(S.X, best);
    var clone = {};
    for (var k in best) clone[k] = best[k];
    clone.c = [0, 0, 0]; clone.cF = [0, 0, 0];
    var side = wp[0] >= 0 ? 1 : -1;
    S.after.chips.push({ cube: best, clone: clone, X: { cubes: [clone] }, p: wp, v: [side * (0.6 + Math.random() * 0.8), -0.4 - Math.random() * 0.5, 1.4], rot: 0, rv: (Math.random() - 0.5) * 7, M: M.slice(), state: 'fall', bt: 0 });
    discover('chip');
    sfx('crack');
  }
  function chipBack(i) {
    var ch = S.after.chips[i];
    if (!ch || ch.state === 'back') return;
    ch.state = 'back'; ch.bt = 0; ch.p0 = ch.p.slice(); ch.rot0 = ch.rot;
    sfx('pop');
  }
  function reattach(ch) {
    var c = ch.cube;
    S.X.cubes.push(c);
    if (c.parent) c.parent.kids++;
    sfx('tink', 3);
  }
  function plateTap() {
    var p = S.plate;
    if (!p) return;
    p.cracks++;
    sfx('crack');
    S.swingV += 0.2;
    if (p.cracks >= 3 && S.plateScr) {
      // 割れて落ちる（かけらは画面の座標で）
      var pts = S.plateScr, n = pts.length / 2, cx = 0, cy = 0, i;
      for (i = 0; i < n; i++) { cx += pts[i * 2]; cy += pts[i * 2 + 1]; }
      cx /= n; cy /= n;
      for (i = 0; i < n; i += 2) {
        var poly = [cx, cy];
        for (var k = 0; k <= 2; k++) { var j = (i + k) % n; poly.push(pts[j * 2], pts[j * 2 + 1]); }
        var mx = (poly[0] + poly[2] + poly[4] + poly[6]) / 4, my = (poly[1] + poly[3] + poly[5] + poly[7]) / 4;
        for (k = 0; k < poly.length; k += 2) { poly[k] -= mx; poly[k + 1] -= my; }
        S.after.shards.push({ pts: poly, x: mx, y: my, vx: (mx - cx) * 1.6, vy: -120 - Math.random() * 80, rot: 0, rv: (Math.random() - 0.5) * 5, age: 0 });
      }
      S.plate = null; S.plateScr = null;
      sparkFx(cx, cy, 6);
    }
  }
  function flowerTap() {
    S.after.flowerBurst = 1;
    var fp = flowerPos();
    for (var i = 0; i < 18; i++) {
      var a = Math.random() * TAU, v = 80 + Math.random() * 180;
      S.sfxP.push({ type: 'scrap', x: fp.x, y: fp.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, g: 260, age: 0, life: 1.4 + Math.random() * 0.6, size: fp.r * (0.12 + Math.random() * 0.1), d: 20 + Math.random() * 220, rot: Math.random() * 6, rv: (Math.random() - 0.5) * 10 });
    }
    sfx('swish');
  }

  // ---------- 進行 ----------
  function setPhase(ph) { S.phase = ph; S.pt = 0; }

  function growRate() {
    if (S.T > 0.82) return -(S.T - 0.82) * 5;          // 熱すぎ：溶ける
    if (S.T > 0.56) return (0.82 - S.T) / 0.26 * 0.6;  // まだ熱い：ゆっくり
    return 1.0 + 0.5 * S.fz;                            // 固まりはじめ：よく育つ
  }

  function updatePot(dt) {
    var i, j;
    S.heat += (FIRE_HEAT[S.fire] - S.heat) * Math.min(1, dt * 2.5);
    // 温度と固まり
    if (S.fire > 0) {
      var mr = (0.05 + 0.07 * S.fire) * 1.5, anyC = false;
      for (i = 0; i < NSEC; i++) if (S.crust[i] > 0) { S.crust[i] = Math.max(0, S.crust[i] - mr * dt * (1.05 - 0.15 * S.crustN[i])); anyC = true; }
      if (!anyC || S.T > 0.5) S.T += (FIRE_T[S.fire] - S.T) * Math.min(1, dt * 0.45);
    } else {
      if (S.T > 0.5) S.T = Math.max(0.5, S.T - dt * 0.14);
      else for (i = 0; i < NSEC; i++) S.crust[i] = Math.min(1, S.crust[i] + dt / 32 * (1 + 0.3 * S.crustN[i]));
    }
    var sum = 0;
    for (i = 0; i < NSEC; i++) sum += S.crust[i];
    S.fz = sum / NSEC;
    // 膜はだんだん厚くなる（熱いほど早い）。結晶が通るあいだ、真ん中はかき乱されて育ちにくい
    var fr = 0.003 + 0.021 * S.T;
    var near = (S.phase === 'pull' || S.phase === 'return') && S.h > 0.25;
    for (j = 0; j < FG; j++) for (i = 0; i < FG; i++) {
      var r2 = cellR2(i, j);
      if (r2 > POT.Ri * POT.Ri) continue;
      var k = fr;
      if (near && r2 < 1.3) k *= 0.25;
      var idx = j * FG + i;
      S.film[idx] = Math.min(1, S.film[idx] + k * dt);
    }
    S.filmT += dt;
    if (S.filmT > 0.15) { S.filmT = 0; S.filmVer++; }
    // あわ（強火）
    var br = S.T > 0.95 ? 7 : (S.fire >= 2 && S.T > 0.85 ? 1.2 : 0);
    if (Math.random() < br * dt) {
      var a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * POT.Ri * 0.85;
      if (rr > 0.6) S.bubbles.push({ x: Math.cos(a) * rr, y: Math.sin(a) * rr, t0: S.t, r: 0.06 + Math.random() * 0.12, life: 0.4 + Math.random() * 0.6 });
    }
    for (i = S.bubbles.length - 1; i >= 0; i--) {
      var b = S.bubbles[i];
      if (S.t - b.t0 > b.life) { addRipple(b.x, b.y, 0.35); sfx('pop'); S.bubbles.splice(i, 1); }
    }
    // あふれる
    if (S.T > 0.96 && S.fire === 3) S.boilT += dt; else S.boilT = Math.max(0, S.boilT - dt * 2);
    if (S.boilT > 2.5) {
      S.spillCd -= dt;
      if (S.spillCd <= 0 && S.puddles.length + S.spills.length < 9) {
        var ang = -Math.PI + 0.35 + Math.random() * (Math.PI - 0.7);
        S.spills.push({ ang: ang, p: 0, r: 0.12 + Math.random() * 0.08 });
        S.spillCd = 1.3;
        addRipple(Math.cos(ang) * POT.Ri * 0.9, Math.sin(ang) * POT.Ri * 0.9, 1);
      }
    }
    for (i = S.spills.length - 1; i >= 0; i--) {
      var sp = S.spills[i];
      sp.p += dt / 0.9;
      if (sp.p >= 1) {
        var spot = stoveSpot(sp.ang, POT.Ro * 1.32);
        S.puddles.push({ x: spot[0], y: spot[1], z: POT.stoveZ, r: sp.r * 1.6, t0: S.t });
        S.spills.splice(i, 1);
        discover('puddle'); sfx('plop', -1);
      }
    }
    // はねたしずく
    for (i = S.flyDrops.length - 1; i >= 0; i--) {
      var d = S.flyDrops[i];
      d.vz -= 9.8 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.z <= POT.stoveZ + 0.02 && d.vz < 0) {
        var spot2 = stoveSpot(Math.atan2(d.y, d.x), Math.max(POT.Ro * 1.25, hyp(d.x, d.y)));
        S.puddles.push({ x: spot2[0], y: spot2[1], z: POT.stoveZ, r: d.r * 1.8, t0: S.t });
        S.flyDrops.splice(i, 1);
        discover('puddle'); sfx('plop', -1);
      }
    }
    // 片付け（ぴょんと鍋へ）
    for (i = S.puddles.length - 1; i >= 0; i--) {
      var p = S.puddles[i];
      if (!p.hop) continue;
      p.hopT += dt / 0.6;
      if (p.hopT >= 1) { addRipple(p.tx, p.ty, 1); sfx('plop'); S.puddles.splice(i, 1); }
    }
    // つまみの長押し：ぐーっと強火へ
    var kn = S.knob;
    if (kn.held && S.t - kn.downT > 0.6) {
      if (!kn.ramped) { kn.ramped = true; kn.rampT = 0; if (S.fire < 1) setFire(1); }
      kn.rampT += dt;
      if (kn.rampT > 0.5 && S.fire < 3) { kn.rampT = 0; setFire(S.fire + 1); }
    }
    kn.turn += (S.fire * 0.62 - kn.turn) * Math.min(1, dt * 10);
  }

  function spawnSplash() {
    var n = 3 + ((Math.random() * 3) | 0);
    for (var k = 0; k < n; k++) {
      var a0 = Math.random() * TAU, r0 = 0.5 + Math.random() * 0.6;
      var x0 = Math.cos(a0) * r0, y0 = Math.sin(a0) * r0;
      var ang = -Math.PI + 0.3 + Math.random() * (Math.PI - 0.6), rl = POT.Ro * (1.3 + Math.random() * 0.35);
      var tf = 0.65 + Math.random() * 0.2;
      S.flyDrops.push({ x: x0, y: y0, z: POT.L, vx: (Math.cos(ang) * rl - x0) / tf, vy: (Math.sin(ang) * rl - y0) / tf, vz: (POT.stoveZ - POT.L + 0.5 * 9.8 * tf * tf) / tf, r: 0.06 + Math.random() * 0.05 });
      addRipple(x0, y0, 1.1);
    }
    sfx('plop', 2);
  }

  function spawnOpts(st, xf) {
    var M = xf.M, T2 = xf.T[2], L = POT.L;
    var a0 = Math.abs(M[2]), a1 = Math.abs(M[5]), a2 = Math.abs(M[8]);
    var anchor = anchorZ();
    var s = STY[st];
    var o = {
      style: st, twistDir: S.st.twist < 0 ? -1 : 1,
      rMul: s.rMul, minR: s.minR, parentMinR: s.pMin, elong: s.elong, dirW: s.dirW,
      parentOk: function (c) { return c.lo < L - 0.05; },
      ok: function (cF, Rv) {
        var wz = T2 + M[2] * cF[0] + M[5] * cF[1] + M[8] * cF[2];
        var ext = Rv[0] * a0 + Rv[1] * a1 + Rv[2] * a2;
        if (wz + ext > L - 0.02) return false;            // 液の中で生まれる
        if (wz - ext - anchor < ZREL_MIN) return false;   // 引き上げきれる深さまで
        return true;
      }
    };
    if (st === 'spiral') o.bound = 2.7;
    if (st === 'wide') {
      // 指を動かした向き（画面の左右）に近い結晶の軸へ広げる
      var w = [0.7, 0.7, 0.7, 0.7, 0.05, 0.3], best = 0, bv = -1e9, sgn = S.st.wideDir >= 0 ? 1 : -1;
      for (var d = 0; d < 4; d++) {
        var ax = d >> 1, sg = d & 1 ? -1 : 1;
        var v = sg * M[ax * 3] * sgn;
        if (v > bv) { bv = v; best = d; }
      }
      w[best] = 3.2; w[best ^ 1] = 0.4;
      o.dirW = w; o.bound = 2.6;
    }
    return o;
  }

  function emergeColor(c) {
    var base = clamp((S.T - 0.52) * 330, 0, 150) - clamp((S.fz - 0.35) * 160, 0, 95);
    var tA = base + (c.rv - 0.5) * 14;
    if (c.style === 'wide') tA += 55 * clamp(c.cF[0] * 0.45 + c.cF[1] * 0.25, -1, 1);
    else if (c.style === 'spiral') tA += -30 + Math.max(0, c.spiralIdx) * 24;
    else if (c.style === 'cluster') tA += (c.rv * 2 - 1) * 75;
    tA += STRIPE[S.seg % STRIPE.length];
    if (c.dips > 0) tA += 35 + 20 * Math.min(3, c.dips);
    if (S.t - S.yankT < 1.2) tA -= 55;
    c.tA = tA; c.seg = S.seg;
    c.cloud = clamp((filmCenter() - 0.3) / 0.42, 0, 1);
    if (S.plate) c.cloud = Math.min(1, c.cloud + 0.25);
  }

  function updateCrystal(dt) {
    var X = S.X, cs = X.cubes, L = POT.L, i, c;
    var xf = crystalXform(false);
    crystalRanges(xf);
    var gr = S.wireDrop >= 0.9 ? growRate() : 0;
    if (gr > 0) {
      for (i = 0; i < cs.length; i++) { c = cs[i]; if (c.lo < L - 0.02 && c.g < c.span) c.g = Math.min(c.span, c.g + gr * dt); }
    } else if (gr < 0) {
      // 熱すぎ：液の中にある先っぽから溶けていく
      for (i = cs.length - 1; i >= 0; i--) {
        c = cs[i];
        if (c.kids > 0 || c.lo >= L - 0.02) continue;
        c.g += gr * dt * (c.axis < 0 ? 0.7 : 1.2);
        if (c.g <= 0) { if (c.axis >= 0) F.removeCube(X, c); else c.g = 0; }
      }
      if (S.X.lastSpiral && cs.indexOf(S.X.lastSpiral) < 0) S.X.lastSpiral = null;
    }
    var st = curStyle();
    var maxN = st === 'cluster' ? 32 : 24;
    if (gr > 0.05 && cs.length < maxN && !S.bare && (S.phase === 'pull' || S.phase === 'return')) {
      S.spawnClk += gr * dt;
      var iv = STY[st].iv;
      if (S.spawnClk >= iv) {
        var nc = F.addCube(X, spawnOpts(st, xf));
        S.spawnClk = nc ? 0 : iv * 0.5;
        if (nc) nc.g = 0.03;
      }
    }
    F.growCrystal(X);
    crystalRanges(xf);
    // 液から出た／もう一度しずんだ
    for (i = 0; i < cs.length; i++) {
      c = cs[i];
      if (!c.emerged && c.s > 0.02 && c.wz0 > L + 0.03) {
        c.emerged = true; c.emergeT = S.t; emergeColor(c);
        if (S.phase === 'pull') addRipple((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.6, 0.8);
      } else if (c.emerged && c.wz0 < L - 0.08) {
        c.emerged = false;
        if (S.t - S.lowerT < 0.6 && S.t - c.emergeT > 0.8) c.dips++;   // じぶんで沈めたときだけ「もう一度ひたした」
      }
      if (c.emerged) { if (c.ox < 0.14) c.ox = Math.max(c.ox, 0.14 * (1 - Math.exp(-(S.t - c.emergeT) / 2.6))); }
      else c.ox = Math.max(0, c.ox - dt * 0.8);
    }
  }

  function anyEmerged() { var cs = S.X.cubes; for (var i = 0; i < cs.length; i++) if (cs[i].emerged) return true; return false; }

  function updateLift(dt) {
    var yank = S.t - S.yankT < 0.3;
    var maxUp = yank ? 1.6 : 0.6;
    var step = clamp(S.pend, -0.55 * dt, maxUp * dt);
    S.pend -= step;
    var lifting = ptr.down && ptr.mode === 'lift';
    // 押しっぱなし：ゆっくり上がる（ゆっくりほど大きく育つ）
    if (lifting && S.t - ptr.lastMoveT > 0.35 && S.pend >= 0) step = Math.max(step, 0.16 * dt);
    // 放っておくと、ちょうどよいころに自動で引き上がる
    if (!ptr.down && S.idle > 3 && !S.bare && (S.fz >= 0.18 || S.pt > 24 || (S.returned && S.pt > 9))) step = Math.max(step, 0.27 * dt * ease((S.idle - 3) / 1.5));
    // 何も付いていない針金は、しばらくすると自分で液にもどる
    if (S.bare && !ptr.down && S.idle > 2.5 && S.T < 0.82) step = Math.min(step, -0.5 * dt);
    // 固まって抜けない：引くと「ぐっ」とつっぱる
    if (S.stuck && step > 0) { S.strain = Math.min(1.05, S.strain + step * 1.25); step = 0; }
    else S.strain = Math.max(0, S.strain - dt * 1.3);
    var prev = S.h;
    S.h = clamp(S.h + step, 0, HMAX);
    var dh = S.h - prev;
    if (dh > 0.0004) {
      if (S.t - S.lastLiftT > 0.8 && anyEmerged()) S.seg++;
      S.lastLiftT = S.t; S.everPulled = true;
    } else if (dh < -0.0004) S.lowerT = S.t;
    S.swingV += dh * 3.5 * (Math.sin(S.t * 2.3) > 0 ? 1 : -1);
    S.splashCd -= dt;
    if (dh / dt > 0.8 && S.splashCd <= 0 && S.vis && S.cLo < POT.L + 0.35) { spawnSplash(); S.splashCd = 1.4; }
  }

  function breakCrust() {
    var rnd = S.rnd, pr = 0.85 + rnd() * 0.3, pts = [];
    for (var k = 0; k < 12; k++) {
      var a = k / 12 * TAU + (rnd() - 0.5) * 0.3, rr = pr * (0.78 + rnd() * 0.4);
      pts.push(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    S.plate = { z: POT.L - anchorZ() + 0.02, pts: pts, cracks: 0, r: pr, spin0: S.spin };
    var hole = Math.max(0, 1 - (pr + 0.3) / POT.Ri);
    for (var i = 0; i < NSEC; i++) S.crust[i] = Math.min(S.crust[i], hole);
    S.stuck = false; S.strain = 0; S.tugs = 0;
    S.pend = Math.max(S.pend, 0.25);
    for (k = 0; k < 10; k++) { var b = Math.random() * TAU; crumbFx(Math.cos(b) * pr, Math.sin(b) * pr, 1); }
    addRipple(0, 0, 1.4);
    sfx('crack');
    discover('lump');
  }

  function startBloom() {
    setPhase('bloom');
    S.bloomT0 = S.t; S.bloomSfx = false;
    S.X.cubes.forEach(function (c) { c.ox0 = c.ox; });
    computeFrame();
    classify();
    S.grade = computeGrade(); S.gradePrev = S.grade;
  }
  function computeFrame() {
    var mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    S.X.cubes.forEach(function (c) {
      if (c.s < 0.03) return;
      for (var i = 0; i < 8; i++) {
        var p = [c.c[0] + (i & 1 ? 1 : -1) * c.s * c.Rv[0], c.c[1] + (i & 2 ? 1 : -1) * c.s * c.Rv[1], c.c[2] + (i & 4 ? 1 : -1) * c.s * c.Rv[2]];
        var w = Mx.apply(S.R0, p);
        for (var a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], w[a] * KC); mx[a] = Math.max(mx[a], w[a] * KC); }
      }
    });
    if (mn[0] > mx[0]) { S.ccen = [0, 0, 0]; S.extent = 1; return; }
    S.ccen = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
    S.extent = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]);
  }
  // 種結晶からどれだけ育ったか（種の形で大きさが変わらないように）
  function growth() {
    var cs = S.X.cubes, sd = cs[0], m0 = sd.Rv[0] * sd.Rv[1] * sd.Rv[2], m = mass(), n = 0;
    for (var i = 1; i < cs.length; i++) if (cs[i].s > 0.5) n++;
    return { rel: (m - m0 * sd.s * sd.s * sd.s) / m0, n: n };
  }
  function sizeClass() {
    var gw = growth(), sc = gw.n / 16 + gw.rel / 2;
    if (sc >= 1.75) return 'big';
    if (sc < 0.95) return 'small';
    return 'mid';
  }
  function mass() {
    var m = 0;
    S.X.cubes.forEach(function (c) { m += c.s * c.s * c.s * c.Rv[0] * c.Rv[1] * c.Rv[2]; });
    return m;
  }
  function cloudAvg() {
    var s = 0, n = 0;
    S.X.cubes.forEach(function (c) { var w = c.s * c.s * c.R * c.R; s += (c.cloud || 0) * w; n += w; });
    return n ? s / n : 0;
  }
  function classify() {
    var cs = S.X.cubes, m = mass(), cl = cloudAvg(), sz = sizeClass();
    discover(sz);   // big / mid / small
    if (cl >= 0.42) discover('cloudy');
    var cnt = { wide: 0, spiral: 0, cluster: 0 }, n = 0, segs = {}, nseg = 0, tsum = 0, wsum = 0, dips = 0;
    cs.forEach(function (c) {
      if (c.s < 0.3) return;
      if (c.axis >= 0) { n++; if (cnt[c.style] !== undefined) cnt[c.style]++; }
      if (!segs[c.seg]) { segs[c.seg] = 1; nseg++; }
      var w = c.R * c.R; tsum += c.tA * w; wsum += w;
      if (c.dips) dips++;
    });
    for (var k in cnt) if (cnt[k] >= 3 && cnt[k] >= n * 0.4) discover(k);
    if (nseg >= 3) discover('stripes');
    if (wsum && tsum / wsum >= 50) discover('deep');
    if (dips > 0 || S.returned) discover('redip');
    S.lastMass = m;
  }
  function computeGrade() {
    var sz = sizeClass(), cl = cloudAvg();
    if (sz === 'big' && cl < 0.1 && !S.plate) return 3;
    if (sz === 'small' || cl > 0.45 || S.plate) return 1;
    return 2;
  }

  function startReturn() {
    setPhase('return');
    sfx('swish'); S.styleL = null; S.st.wide = S.st.twist = S.st.jig = 0;
    S.fire = 0; S.heat = 0; S.T = 0.5; frontDirty = true;
    for (var i = 0; i < NSEC; i++) S.crust[i] = 0.02 + 0.02 * Math.max(0, S.crustN[i]);
    for (i = 0; i < S.film.length; i++) S.film[i] = 0.12 + 0.03 * Math.random();
    S.filmVer++;
    S.plate = null; S.plateScr = null; S.bare = false; S.stuck = false; S.strain = 0; S.tugs = 0;
    var A = S.after;
    A.chips.forEach(function (ch) { reattach(ch); });
    A.chips.length = 0; A.shards.length = 0; A.btnA = 0; A.iconsA = 0; A.mode = '';
    S.restartA = 0; S.flash = 0; S.bloomSfx = false;
    S.seg = 0; S.yankT = -9; S.st.wide = S.st.wideDir = S.st.twist = S.st.jig = 0; S.spawnClk = 0;
    S.pend = 0; S.returned = true; S.everPulled = false;
  }

  function update(dt) {
    S.t += dt; S.pt += dt; S.idle += dt;
    var X = S.X, i;
    // 指の動きの名残（数秒で消える）
    var dec = Math.exp(-dt / 2.2), st = S.st;
    st.wide *= dec; st.wideDir *= dec; st.twist *= Math.exp(-dt / 2.5); st.jig *= dec;
    S.twR *= Math.exp(-dt / 0.3);
    // 熱い液面のゆらぎ（対流）：ときどき小さな波紋
    if (S.T > 0.85 && Math.random() < dt * (S.T > 0.95 ? 1.6 : 0.8)) {
      var ra = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * POT.Ri * 0.75;
      addRipple(Math.cos(ra) * rr, Math.sin(ra) * rr, 0.25 + Math.random() * 0.2);
    }
    updatePot(dt);
    if (S.phase === 'intro') {
      if (!S.knobTouched && S.pt > 4.2) setFire(0);          // ひとりでに火が止まる（つまみが回る）
      if (S.fire > 0 && S.pt > 14 && S.idle > 6) setFire(0);
      if (S.fire === 0) setPhase('cool');
    } else if (S.phase === 'cool') {
      var wd = ease((S.pt - 0.6) / 2.0);
      if (S.wireDrop < 0.98 && wd >= 0.98) { addRipple(0, 0, 1.2); sfx('plop'); }
      S.wireDrop = wd;
      updateCrystal(dt);
      if (S.pt > 2.9) setPhase('pull');
    } else if (S.phase === 'pull') {
      updateCrystal(dt);
      S.stuck = S.fz >= 0.8 && S.vis && S.cLo < POT.L - 0.02 && (S.stuck || S.h < 0.45);
      updateLift(dt);
      if (S.strain > 0.35 && !S.tugArm) { S.tugArm = true; S.tugs++; sfx('stretch'); for (i = 0; i < 3; i++) crumbFx((Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.2, 1); }
      if (S.strain < 0.12) S.tugArm = false;
      if (S.stuck && (S.tugs >= 3 || S.strain >= 1 || S.idle > 9)) breakCrust();
      // 強い火を放っておくと、ひとりでに止まる
      if (S.fire >= 2 && S.idle > 10) setFire(0);
      // 液の上の結晶から、しずく
      if (S.h > 0.3 && S.vis && Math.random() < dt * 2.2) spawnDrip();
      // 溶けてなくなった（何も付いていない針金）
      if (!S.vis && S.h > 1.0 && !S.bare) { S.bare = true; discover('melted'); sfx('meh'); spawnDrip(true); }
      if (S.bare && S.h < 0.3) S.bare = false;
      if (S.vis && S.cLo > POT.L + 0.06 && S.h > 0.3 && !S.stuck) startBloom();
    } else if (S.phase === 'bloom') {
      var bt = S.pt;
      bloomOx();
      if (bt < 1.6 && Math.random() < dt * 4) spawnDrip();
      S.zoom = easeIO((bt - 1.4) / 3.2);
      var fk = S.grade === 3 ? 1.7 : S.grade === 1 ? 0.45 : 1;
      S.flash = Math.max(0, Math.min(1, (bt - 2.3) / 0.6)) * Math.max(0, 1 - (bt - 2.9) / 1.6) * fk;
      if (bt > 2.3 && !S.bloomSfx) {
        S.bloomSfx = true;
        sfx(S.grade === 3 ? 'great' : S.grade === 1 ? 'meh' : 'bloom');
        if (S.grade === 3) starShower();
      }
      if (bt > 4.8) { setPhase('after'); S.hintT = 0; }
    } else if (S.phase === 'after') {
      S.zoom = 1;
      bloomOx();
      updateAfter(dt);
    } else if (S.phase === 'return') {
      S.zoom = 1 - easeIO(S.pt / 2.4);
      if (S.pt > 0.8) S.h = Math.max(0, S.h - dt * 0.75);
      updateCrystal(dt);
      if (S.pt > 2.4 && S.h <= 0.001) { setPhase('pull'); S.idle = 0; }
    }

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

    updateSpoon(dt);
    updateParticles(dt);
    // しずく
    for (i = S.drips.length - 1; i >= 0; i--) {
      var d = S.drips[i];
      d.vz -= 9.8 * dt; d.z += d.vz * dt;
      if (d.z <= POT.L) { addRipple(d.x, d.y, 0.55); S.drips.splice(i, 1); if (Math.random() < 0.4) sfx('drip'); }
    }
    for (i = S.ripples.length - 1; i >= 0; i--) if (S.t - S.ripples[i].t0 > 3.2) S.ripples.splice(i, 1);
    S.dish.jig = Math.max(0, S.dish.jig - dt * 3);
    S.dish.burst = Math.max(0, S.dish.burst - dt * 0.8);
    if (S.dish.flowerOn) S.dish.flower = Math.min(1, S.dish.flower + dt / 1.2);

    // やり直し
    if (S.resetting) {
      S.fade = Math.max(0, S.fade - dt / 0.7);
      if (S.fade <= 0) { newRun(S.seed + 1); S.fade = 0; S.fadeIn = true; frontDirty = true; fxKey = ''; }
    } else if (S.fadeIn) {
      S.fade = Math.min(1, S.fade + dt / 0.8);
      if (S.fade >= 1) S.fadeIn = false;
    }
  }

  function bloomOx() {
    var bt = S.t - S.bloomT0;
    S.X.cubes.forEach(function (c) {
      var q = (bt - 0.35 - Math.min(6, c.depthIdx) * 0.22 - c.oxDelay * 0.6) / 3.4;
      c.ox = c.ox0 + (1 - c.ox0) * easeIO(q);
    });
  }
  function starShower() {
    for (var i = 0; i < 26; i++) {
      var a = Math.random() * TAU, v = 120 + Math.random() * 260;
      S.sfxP.push({ type: 'star', x: W / 2, y: H * 0.47, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, g: 140, age: 0, life: 1.6 + Math.random() * 0.8, size: 8 + Math.random() * 10 });
    }
  }

  function updateAfter(dt) {
    var A = S.after;
    if (S.pt > 4) A.btnA = Math.min(1, A.btnA + dt / 1.2);
    if (S.pt > 1.2) A.iconsA = Math.min(1, A.iconsA + dt / 1.0);
    S.restartA = A.btnA;
    // 長押し：あたためると酸化膜が厚くなり、色が移っていく（やりすぎるとくすむ）
    if (ptr.down && ptr.mode === 'crystal' && A.mode === '' && S.t - ptr.t0 > 0.45 && ptr.moved < 16) A.mode = 'heat';
    if (ptr.down && A.mode === 'heat') {
      var cs = S.X.cubes, Rh = Math.min(W, H) * 0.17;
      for (var i = 0; i < cs.length; i++) {
        var c = cs[i];
        if (c._sx === undefined) continue;
        var d = hyp(A.hx - c._sx, A.hy - c._sy);
        if (d > Rh + c.R * KC * cam.scale) continue;
        var k = 1 - clamp((d - c.R * KC * cam.scale * 0.5) / Rh, 0, 1);
        c.tA += 34 * dt * k;
        if (c.tA > 150) c.cloud = Math.min(1, (c.cloud || 0) + 0.22 * dt * k);
      }
      A.heatAcc += dt;
      if (A.heatAcc > 1.2) discover('heat');
      A.sizzleT -= dt;
      if (A.sizzleT <= 0) { A.sizzleT = 0.45; sfx('sizzle'); }
    }
    if (A.polishFrom > 0.25 && cloudAvg() < 0.08) discover('polish');
    // かけら
    for (i = A.chips.length - 1; i >= 0; i--) {
      var ch = A.chips[i];
      if (ch.state === 'fall') {
        ch.v[2] -= 9.8 * dt * 0.6;
        ch.p[0] += ch.v[0] * dt; ch.p[1] += ch.v[1] * dt; ch.p[2] += ch.v[2] * dt;
        ch.rot += ch.rv * dt;
        var fz = floorZ(ch.p);
        if (ch.p[2] < fz) {
          ch.p[2] = fz; ch.v[2] = -ch.v[2] * 0.35; ch.v[0] *= 0.6; ch.v[1] *= 0.6; ch.rv *= 0.5;
          sfx('tink', 0);
          if (Math.abs(ch.v[2]) < 0.4) ch.state = 'rest';
        }
      } else if (ch.state === 'rest') {
        ch.p[2] = floorZ(ch.p);
      } else if (ch.state === 'back') {
        ch.bt += dt / 0.55;
        var xf = crystalXform(false), M = xf.M, cc = ch.cube.c;
        var tp = [xf.T[0] + M[0] * cc[0] + M[3] * cc[1] + M[6] * cc[2], xf.T[1] + M[1] * cc[0] + M[4] * cc[1] + M[7] * cc[2], xf.T[2] + M[2] * cc[0] + M[5] * cc[1] + M[8] * cc[2]];
        var e = easeIO(ch.bt);
        for (var a = 0; a < 3; a++) ch.p[a] = ch.p0[a] + (tp[a] - ch.p0[a]) * e;
        ch.p[2] += Math.sin(Math.PI * Math.min(1, ch.bt)) * 0.8;
        ch.rot = ch.rot0 * (1 - e);
        ch.M = M.slice();
        if (ch.bt >= 1) { reattach(ch); A.chips.splice(i, 1); }
      }
    }
    // 割れた板のかけら
    for (i = A.shards.length - 1; i >= 0; i--) {
      var sh = A.shards[i];
      sh.age += dt; sh.vy += 900 * dt; sh.x += sh.vx * dt; sh.y += sh.vy * dt; sh.rot += sh.rv * dt;
      if (sh.y > H + 80) A.shards.splice(i, 1);
    }
    A.flowerBurst = Math.max(0, A.flowerBurst - dt / 1.5);
    // できばえ（みがく・あたためる・割るで変わる）
    S.gradeT -= dt;
    if (S.gradeT <= 0) {
      S.gradeT = 0.4;
      var g = computeGrade();
      if (g > S.grade) { if (g === 3) { sfx('great'); starShower(); } else sfx('tink', 4); sparkFx(W / 2, H * 0.92, 8); }
      S.grade = g;
    }
  }
  function floorZ(p) {
    var c = cam;
    return ((c.oy - H * 0.9) / c.scale - p[0] * c.upv[0] - p[1] * c.upv[1]) / c.upv[2];
  }

  function updateSpoon(dt) {
    var sp = S.spoon, d = S.dish;
    if (sp.st !== 'fly') return;
    sp.flyT += dt / 0.45;
    if (sp.flyT >= 1) {
      if (sp.load > 0.005 || sp.crumbs > 0.005) {
        d.film += sp.load; d.crumbs += sp.crumbs;
        if (sp.load > 0.03) d.skims++;
        d.jig = 1;
        sfx('plop', 1);
        if (!d.flowerOn && d.skims >= 6 && d.film >= 1.3) { d.flowerOn = true; discover('flower'); sfx('new'); }
      }
      sp.load = 0; sp.crumbs = 0; sp.st = 'rest';
    }
  }
  function updateParticles(dt) {
    var lists = [S.pfx, S.sfxP];
    for (var L = 0; L < 2; L++) {
      var a = lists[L];
      for (var i = a.length - 1; i >= 0; i--) {
        var p = a[i];
        p.age += dt;
        if (p.age > p.life) { a.splice(i, 1); continue; }
        p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.rv) p.rot += p.rv * dt;
        if (p.type === 'scrap') { p.vx *= Math.exp(-dt * 1.5); if (p.vy > 60) p.vy = 60 + (p.vy - 60) * Math.exp(-dt * 6); }
        if (p.floor !== undefined && p.y > p.floor && p.vy > 0) { p.y = p.floor; p.vy = 0; p.vx = 0; p.g = 0; }
      }
    }
    if (S.pfx.length > 160) S.pfx.splice(0, S.pfx.length - 160);
    if (S.sfxP.length > 160) S.sfxP.splice(0, S.sfxP.length - 160);
  }

  function spawnDrip(force) {
    // 結晶の下のほうの、液面より上にある立方体から落ちる
    var xf = crystalXform(false), cs = S.X.cubes, best = [];
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i];
      if (c.r < 0.08) continue;
      var w = Mx.apply(xf.M, c.c);
      var wz = xf.T[2] + w[2] - c.r * KC * 0.9;
      if (wz > POT.L + 0.06) best.push({ x: w[0] + (Math.random() - 0.5) * c.r * KC, y: w[1] + (Math.random() - 0.5) * c.r * KC * 0.6, z: wz });
    }
    if (!best.length) {
      if (force || S.bare) best.push({ x: 0, y: 0, z: wireBottomZ() - 0.05 });
      else return;
    }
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

    var potTf = potA > 0 ? 'matrix(' + px.k.toFixed(5) + ',0,0,' + px.k.toFixed(5) + ',' + px.tx.toFixed(2) + ',' + px.ty.toFixed(2) + ')' : 'none';
    setStyle(bgEl, 'bg', 'opacity', DBG.noBack ? '0' : potA.toFixed(3));
    setStyle(bgEl, 'bg', 'transform', potTf);
    setStyle(bgEl, 'bg', 'visibility', potA > 0 ? 'visible' : 'hidden');
    setStyle(stageEl, 'st', 'opacity', S.fade.toFixed(3));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var xf = crystalXform(false);
    var inPot = S.zoom < 0.999;
    var showX = S.phase !== 'intro' && S.wireDrop > 0.9;

    if (inPot && potA > 0.01) {
      var le = F.ell(cam, POT.Ri, POT.L);
      ctx.save();
      ctx.globalAlpha = potA;
      ctx.beginPath(); F.ellPath(ctx, le); ctx.clip();
      if (showX) {
        var xm = crystalXform(true);
        if (!DBG.noRefl && S.vis) F.drawCrystal(ctx, X, cam, { M: xm.M, T: xm.T, kc: KC, clipZ: POT.L, clipDir: -1, mirror: true, dim: 0.62, edges: false, flat: !DBG.fullRefl });
        var wTop = wireTopZ();
        var a = F.proj(cam, 0, 0, POT.L), b = F.proj(cam, 0, 0, 2 * POT.L - wTop);
        ctx.strokeStyle = 'rgba(40,42,46,0.6)'; ctx.lineWidth = Math.max(2, cam.scale * 0.04);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
      ctx.restore();
      if (!DBG.noFx) {
        ctx.save();
        ctx.globalAlpha = potA;
        ctx.setTransform(px.k * dpr, 0, 0, px.k * dpr, px.tx * dpr, px.ty * dpr);
        drawFilm();
        ctx.drawImage(fxL, fxBox.x, fxBox.y, fxBox.w, fxBox.h);
        drawCrust(ctx);
        drawBubbles(ctx);
        drawLiquidLights(ctx);
        ctx.restore();
      }
    }

    // 結晶
    var glints = S.glints; glints.length = 0;
    if (showX && !DBG.noX) {
      var clip = S.phase === 'pull' || S.phase === 'cool' || S.phase === 'return' || (S.phase === 'bloom' && S.zoom < 0.5);
      var o = { M: xf.M, T: xf.T, kc: KC, clipZ: POT.L, clipDir: clip ? 1 : 0, edges: true, glints: (S.phase === 'bloom' || S.phase === 'after') ? glints : null };
      if (S.plate) {
        var pz = anchorZ() + S.plate.z;
        o.clipZ2 = pz; o.clipDir2 = -1;
        F.drawCrystal(ctx, X, cam, o);
        drawPlate(pz);
        o.clipDir2 = 1;
        F.drawCrystal(ctx, X, cam, o);
      } else F.drawCrystal(ctx, X, cam, o);
    }
    // 結晶の画面上の範囲（さわる判定用）
    if (S.zoom > 0.5) {
      var bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9, cs = X.cubes;
      for (var ci = 0; ci < cs.length; ci++) {
        var cc = cs[ci];
        if (cc._sx === undefined || cc.s < 0.05) continue;
        var rr = cc.R * cc.s * KC * cam.scale * 1.4;
        bx0 = Math.min(bx0, cc._sx - rr); bx1 = Math.max(bx1, cc._sx + rr); by0 = Math.min(by0, cc._sy - rr); by1 = Math.max(by1, cc._sy + rr);
      }
      S.cbox = bx0 < bx1 ? { x0: bx0, y0: by0, x1: bx1, y1: by1 } : null;
    } else S.cbox = null;
    // 針金
    if (S.phase !== 'intro') {
      var zt = wireTopZ();
      var zb = Math.max(POT.L, wireBottomZ());
      if (S.zoom > 0) zb = wireBottomZ();
      var glow = 0;
      var sweet = S.phase === 'pull' && !S.bare && S.fz >= 0.12 && S.fz <= 0.62 && S.h < 0.4;
      if (sweet) glow = 0.55 + 0.45 * Math.sin(S.t * 5);
      else if (S.phase === 'pull' && S.idle > 4 && S.h > 0.05 && !S.stuck && !S.bare) glow = 0.3 + 0.3 * Math.sin(S.t * 4);
      if (S.zoom > 0) zt += S.zoom * 8;
      var jx = S.strain > 0.02 ? Math.sin(S.t * 60) * S.strain * 2.5 : 0;
      var ring = F.drawWire(ctx, cam, 0, 0, zb, zt + S.strain * 0.25, RING_R, glow, 1 - ease(S.zoom * 1.6));
      if (jx) ring.x += jx;
      S.ringScreen = ring;
      if (S.phase === 'cool' || S.phase === 'pull') {
        if (wireBottomZ() < POT.L + 0.02 && S.wireDrop > 0.9) {
          var e = F.ell(cam, 0.07, POT.L);
          ctx.strokeStyle = 'rgba(230,233,240,0.55)'; ctx.lineWidth = 1.2;
          ctx.beginPath(); F.ellPath(ctx, e); ctx.stroke();
        }
      }
      // 溶けてなくなったときの小さな粒
      if (S.bare && wireBottomZ() > POT.L) {
        var bp = F.proj(cam, 0, 0, wireBottomZ() - 0.04);
        F.drawDrop(ctx, bp[0], bp[1], cam.scale * 0.07, 1.25);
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
    // かけら（余韻）
    var chips = S.after.chips;
    for (i = 0; i < chips.length; i++) {
      var ch = chips[i];
      F.drawCrystal(ctx, ch.X, cam, { M: Mx.mul(Mx.rotX(ch.rot), ch.M), T: ch.p, kc: KC, edges: true });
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
      F.drawFlameGlow(fg2, potCam, Math.min(1.2, S.heat));
      fg2.drawImage(frontL, frontBox.x, frontBox.y, frontBox.w, frontBox.h);
      F.drawFlames(fg2, potCam, S.heat, S.t);
      frontDirty = S.heat > 0.001;
    }

    if (glints.length) drawGlints(glints);
    if (S.flash > 0) {
      var cw = crystalCenterW(), cc2 = F.proj(cam, cw[0], cw[1], cw[2]);
      var R = Math.min(W, H) * 0.6;
      var fg = ctx.createRadialGradient(cc2[0], cc2[1], 0, cc2[0], cc2[1], R);
      fg.addColorStop(0, 'rgba(255,250,240,' + Math.min(0.4, 0.18 * S.flash).toFixed(3) + ')');
      fg.addColorStop(1, 'rgba(255,250,240,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = fg; ctx.fillRect(cc2[0] - R, cc2[1] - R, R * 2, R * 2);
      if (S.grade === 3 && S.phase === 'bloom') {
        // 大成功：虹の輪
        ctx.lineWidth = Math.min(W, H) * 0.012;
        var rr2 = Math.min(W, H) * (0.2 + 0.25 * clamp((S.pt - 2.3) / 1.6, 0, 1));
        for (var q = 0; q < 6; q++) {
          ctx.strokeStyle = F.filmCol(40 + q * 35, 0.3 * S.flash / 1.7);
          ctx.beginPath(); ctx.arc(cc2[0], cc2[1], rr2 + q * ctx.lineWidth, 0, TAU); ctx.stroke();
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    // あたためている所のほんのりした光
    if (S.after.mode === 'heat' && ptr.down) {
      var hr = Math.min(W, H) * 0.17, fl = 0.85 + 0.15 * Math.sin(S.t * 23);
      var hg = ctx.createRadialGradient(S.after.hx, S.after.hy, 0, S.after.hx, S.after.hy, hr);
      hg.addColorStop(0, 'rgba(255,170,90,' + (0.38 * fl).toFixed(3) + ')'); hg.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = hg; ctx.fillRect(S.after.hx - hr, S.after.hy - hr, hr * 2, hr * 2);
      ctx.globalCompositeOperation = 'source-over';
    }

    renderUI(potA, px);

    var dt = performance.now() - t0;
    stats.n++; stats.last = dt; stats.avg += (dt - stats.avg) * 0.05; if (stats.n > 30) stats.max = Math.max(stats.max, dt);
  }

  function drawPlate(pz) {
    var p = S.plate, rot = S.spin - p.spin0, c = Math.cos(rot), s = Math.sin(rot);
    var pts = [], n = p.pts.length / 2;
    for (var k = 0; k < n; k++) {
      var x = p.pts[k * 2], y = p.pts[k * 2 + 1];
      var q = F.proj(cam, c * x - s * y, s * x + c * y, pz);
      pts.push(q[0], q[1]);
    }
    var cc = F.proj(cam, 0, 0, pz);
    S.plateScr = pts;
    F.drawPlate(ctx, pts, crustPat, p.cracks, cc[0], cc[1], S.zoom);
  }

  function wireBottomZ() {
    var top = wireTopZ() - WIRE_LEN;
    if (S.phase === 'cool' && S.wireDrop < 1) return top;
    var seed = S.X.cubes[0];
    var M = Mx.mul(Mx.rotZ(S.spin), S.R0);
    var up = [M[2], M[5], M[8]];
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

  // 液面の膜（虹色のうすい膜＋厚くなった灰色のしわ）。低解像度で持ち、変化があったときだけ描き直す
  function updateMasks() {
    var d = fmImg.data, e = dmImg.data, mx = 0;
    for (var j = 0; j < FG; j++) for (var i = 0; i < FG; i++) {
      var f = S.film[j * FG + i], k = ((FG - 1 - j) * FG + i) * 4;
      d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = Math.round(clamp(f * 1.6, 0, 1) * 255);
      var dd = clamp((f - 0.38) * 1.9, 0, 1);
      if (dd > mx) mx = dd;
      e[k] = e[k + 1] = e[k + 2] = 255; e[k + 3] = Math.round(dd * 255);
    }
    fmG.putImageData(fmImg, 0, 0); dmG.putImageData(dmImg, 0, 0);
    S.drossMax = mx;
  }
  function drawFilm() {
    var le = F.ell(potCam, POT.Ri, POT.L);
    var ofx = (S.t * 3) % filmTile.w, ofy = (S.t * 1.2) % filmTile.h;
    var cr = S.wireDrop > 0.9 && S.phase !== 'intro' ? (0.35 + 1.0 * ease(S.h * 0.8)) * potCam.scale : 0;
    var key = Math.round(ofx * fxS * 3) + ',' + Math.round(ofy * fxS * 3) + ',' + S.filmVer + ',' + Math.round(cr * fxS * 2);
    if (key === fxKey) return;
    fxKey = key;
    updateMasks();
    var g = fxG;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, fxL.width, fxL.height);
    g.setTransform(fxS, 0, 0, fxS, -fxBox.x * fxS, -fxBox.y * fxS);
    g.imageSmoothingEnabled = true;
    // 虹色の模様
    g.globalAlpha = 0.85;
    g.save();
    g.translate(le.x - le.rx - ofx, le.y - le.ry - ofy);
    g.scale(1 / fxS, 1 / fxS);
    g.fillStyle = filmTile.pat;
    g.beginPath();
    g.ellipse((le.rx + ofx) * fxS, (le.ry + ofy) * fxS, le.rx * fxS, le.ry * fxS, 0, 0, 6.2832);
    g.fill();
    g.restore();
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(fmC, gridRect.x, gridRect.y, gridRect.w, gridRect.h);
    g.globalCompositeOperation = 'source-over';
    // 厚くなった膜（灰色のしわ）
    if (S.drossMax > 0.01) {
      var h = dxG;
      h.setTransform(1, 0, 0, 1, 0, 0);
      h.clearRect(0, 0, dxL.width, dxL.height);
      h.setTransform(fxS, 0, 0, fxS, -fxBox.x * fxS, -fxBox.y * fxS);
      h.imageSmoothingEnabled = true;
      h.save();
      var dfx = (S.t * 1.5) % drossTile.w;
      h.translate(le.x - le.rx - dfx, le.y - le.ry);
      h.scale(1 / fxS, 1 / fxS);
      h.fillStyle = drossTile.pat;
      h.beginPath(); h.ellipse((le.rx + dfx) * fxS, le.ry * fxS, le.rx * fxS, le.ry * fxS, 0, 0, 6.2832); h.fill();
      h.restore();
      h.globalCompositeOperation = 'destination-in';
      h.drawImage(dmC, gridRect.x, gridRect.y, gridRect.w, gridRect.h);
      h.globalCompositeOperation = 'source-over';
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(dxL, 0, 0);
      g.setTransform(fxS, 0, 0, fxS, -fxBox.x * fxS, -fxBox.y * fxS);
    }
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

  // 縁から伸びる固まり（g は鍋の座標系）
  function drawCrust(g) {
    var mx = 0, i;
    for (i = 0; i < NSEC; i++) if (S.crust[i] > mx) mx = S.crust[i];
    if (mx < 0.006) return;
    var le = F.ell(potCam, POT.Ri, POT.L), s = potCam.scale, sp = potCam.upv[1];
    var px = [], py = [];
    for (i = 0; i < NSEC; i++) {
      var d = (S.crust[(i + NSEC - 1) % NSEC] + 2 * S.crust[i] + S.crust[(i + 1) % NSEC]) / 4;
      var rr = POT.Ri * (1 - d) + (d < 0.01 ? 0.08 : 0.01);
      var a = -Math.PI + (i + 0.5) / NSEC * TAU;
      px.push(le.x + Math.cos(a) * rr * s); py.push(le.y - Math.sin(a) * rr * s * sp);
    }
    g.save();
    g.beginPath(); F.ellPath(g, le); g.clip();
    g.beginPath();
    g.rect(le.x - le.rx - 4, le.y - le.ry - 4, le.rx * 2 + 8, le.ry * 2 + 8);
    g.moveTo((px[0] + px[NSEC - 1]) / 2, (py[0] + py[NSEC - 1]) / 2);
    for (i = 0; i < NSEC; i++) { var j = (i + 1) % NSEC; g.quadraticCurveTo(px[i], py[i], (px[i] + px[j]) / 2, (py[i] + py[j]) / 2); }
    g.closePath();
    g.fillStyle = crustPat; g.fill('evenodd');
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fill('evenodd');
    // 内側のふち（ほんのり光る段）
    g.beginPath();
    g.moveTo((px[0] + px[NSEC - 1]) / 2, (py[0] + py[NSEC - 1]) / 2);
    for (i = 0; i < NSEC; i++) { var j2 = (i + 1) % NSEC; g.quadraticCurveTo(px[i], py[i], (px[i] + px[j2]) / 2, (py[i] + py[j2]) / 2); }
    g.closePath();
    g.strokeStyle = 'rgba(225,228,235,0.55)'; g.lineWidth = Math.max(1.2, s * 0.02); g.stroke();
    g.restore();
    // 固まって抜けないとき：ひびの線（引くたびに増える）
    if (S.stuck || S.strain > 0.02) {
      var cp = F.proj(potCam, 0, 0, POT.L), nk = Math.min(8, 2 + S.tugs * 2);
      g.strokeStyle = 'rgba(30,30,34,' + (0.35 + 0.5 * Math.min(1, S.strain + S.tugs * 0.25)).toFixed(3) + ')';
      g.lineWidth = 1.5; g.lineCap = 'round';
      for (var k = 0; k < nk; k++) {
        var ca = k / nk * TAU + 0.4, l0 = 0.35 * s, l1 = (0.7 + 0.25 * F.hash(k)) * s;
        g.beginPath();
        g.moveTo(cp[0] + Math.cos(ca) * l0, cp[1] - Math.sin(ca) * l0 * sp);
        g.lineTo(cp[0] + Math.cos(ca + 0.15) * (l0 + l1) * 0.5, cp[1] - Math.sin(ca + 0.15) * (l0 + l1) * 0.5 * sp);
        g.lineTo(cp[0] + Math.cos(ca - 0.05) * l1, cp[1] - Math.sin(ca - 0.05) * l1 * sp);
        g.stroke();
      }
    }
  }
  function drawBubbles(g) {
    for (var i = 0; i < S.bubbles.length; i++) {
      var b = S.bubbles[i], age = (S.t - b.t0) / b.life;
      var c = F.proj(potCam, b.x, b.y, POT.L), r = b.r * potCam.scale * (0.4 + 0.8 * age);
      g.fillStyle = 'rgba(200,204,212,0.55)';
      g.beginPath(); g.ellipse(c[0], c[1] - r * 0.3, r, r * 0.75, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.8)';
      g.beginPath(); g.arc(c[0] - r * 0.35, c[1] - r * 0.6, r * 0.25, 0, TAU); g.fill();
    }
  }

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

  function drawGlints(gl) {
    gl.sort(function (a, b) { return b.I - a.I; });
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var n = Math.min(S.grade === 3 ? 8 : 5, gl.length);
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

  // ---------- 一番上のレイヤー：道具・ヒント・余韻の表示 ----------
  function renderUI(potA, px) {
    var g = uctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, uiEl.width, uiEl.height);
    if (potA > 0.01) {
      g.setTransform(px.k * dpr, 0, 0, px.k * dpr, px.tx * dpr, px.ty * dpr);
      g.globalAlpha = potA;
      drawPotUI(g);
      g.globalAlpha = 1;
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawParticles(g, S.sfxP);
    if (S.phase === 'after' || S.phase === 'bloom') drawAfterUI(g);
    drawHints(g);
    if (S.phase === 'after') {
      var rb = restartBtn(), pb = potBtn();
      F.drawRestart(g, rb.x, rb.y, rb.r, S.after.btnA);
      F.drawPotBtn(g, pb.x, pb.y, pb.r, S.after.btnA);
    }
  }
  function drawPotUI(g) {
    var i, q;
    // こぼれて固まった粒
    var twk = S.idle > 2 ? 0.5 + 0.5 * Math.sin(S.t * 5) : 0;
    for (i = 0; i < S.puddles.length; i++) {
      var p = S.puddles[i];
      if (p.hop) {
        var e = clamp(p.hopT, 0, 1);
        var x = p.x + (p.tx - p.x) * e, y = p.y + (p.ty - p.y) * e, z = p.z + (POT.L - p.z) * e + Math.sin(Math.PI * e) * 2.2;
        q = F.proj(potCam, x, y, z);
        F.drawDrop(g, q[0], q[1], p.r * potCam.scale * 0.7, 1.1);
      } else {
        q = F.proj(potCam, p.x, p.y, p.z);
        var rx = p.r * potCam.scale;
        F.drawPuddle(g, q[0], q[1], rx, rx * potCam.upv[1], twk * (0.4 + 0.6 * F.hash(i)));
      }
    }
    for (i = 0; i < S.spills.length; i++) {
      var sp = S.spills[i], zz = POT.H * (1 - sp.p) + 0.02;
      q = F.proj(potCam, Math.cos(sp.ang) * POT.Ro * 1.01, Math.sin(sp.ang) * POT.Ro * 1.01, zz);
      F.drawDrop(g, q[0], q[1], sp.r * potCam.scale * 0.6, 1.7);
    }
    for (i = 0; i < S.flyDrops.length; i++) {
      var d = S.flyDrops[i];
      q = F.proj(potCam, d.x, d.y, d.z);
      F.drawDrop(g, q[0], q[1], d.r * potCam.scale, 1.15);
    }
    // 小皿とスプーン
    var D = UI.dish, dish = S.dish;
    F.drawDish(g, D.x, D.y, D.r, { film: dish.film, crumbs: dish.crumbs, flower: 0, jig: dish.jig }, S.t);
    if (dish.burst > 0.01 && dish.flowerOn) F.drawFlower(g, D.x + D.r * 0.18, D.y - D.r * 0.32 - (1 - dish.burst) * D.r * 0.5, D.r * 0.62, S.t, 1 - dish.burst, dish.burst);
    var spn = S.spoon, sr = potCam.scale * 0.42;
    if (spn.st === 'rest') {
      F.drawSpoon(g, D.x - D.r * 0.1, D.y - D.r * 0.08, D.r * 0.36, -2.45 + Math.sin(S.t * 6) * 0.06 * hintSpoon(), 0, 0, S.t);
    } else if (spn.st === 'held') {
      var w = 0.92 + 0.08 * Math.sin(S.t * 9);
      F.drawSpoon(g, spn.sx, spn.sy, sr * (spn.on ? 1 : 1.05), 0.95, spn.load, spn.crumbs, S.t);
      if (spn.on) { g.strokeStyle = 'rgba(255,255,255,' + (0.18 * w).toFixed(3) + ')'; g.lineWidth = 2; g.beginPath(); g.ellipse(spn.sx, spn.sy, sr * 1.3, sr * 1.3 * potCam.upv[1], 0, 0, TAU); g.stroke(); }
    } else {
      var f = easeIO(spn.flyT), tx = D.x - D.r * 0.1, ty = D.y - D.r * 0.08;
      var fx = spn.fx0 + (tx - spn.fx0) * f, fy = spn.fy0 + (ty - spn.fy0) * f - Math.sin(Math.PI * f) * 60;
      var rs = sr + (D.r * 0.36 - sr) * f;
      F.drawSpoon(g, fx, fy, rs, 0.95 + (-2.45 - 0.95) * f, spn.load, spn.crumbs, S.t);
    }
    // 膜の花：小皿の上にふわっと咲く（スプーンより手前）
    if (dish.flowerOn && dish.flower > 0.01 && dish.burst < 0.99) {
      var fe = 1 - Math.pow(1 - dish.flower, 3), fpx = D.x + D.r * 0.18, fpy = D.y - D.r * 0.2 - fe * D.r * 0.12 + Math.sin(S.t * 2) * D.r * 0.02;
      var glw = g.createRadialGradient(fpx, fpy, 0, fpx, fpy, D.r * 0.9);
      glw.addColorStop(0, 'rgba(255,240,200,' + (0.22 * fe * (1 - dish.burst)).toFixed(3) + ')'); glw.addColorStop(1, 'rgba(255,240,200,0)');
      g.fillStyle = glw; g.beginPath(); g.arc(fpx, fpy, D.r * 0.9, 0, TAU); g.fill();
      F.drawFlower(g, fpx, fpy, D.r * 0.62 * fe, S.t, 0, 1 - dish.burst);
    }
    // つまみ
    var K = UI.knob;
    var kg = 0;
    if (S.phase === 'intro' && !S.knobTouched) kg = 0.5 + 0.5 * Math.sin(S.t * 4);
    else if (S.stuck || S.boilT > 1 || (S.bare && S.fire > 0) || (S.fire >= 2 && S.phase === 'pull' && S.idle > 4)) kg = 0.5 + 0.5 * Math.sin(S.t * 7);
    F.drawKnob(g, K.x, K.y, K.r, S.fire, kg, S.t, S.knob.turn);
    drawParticles(g, S.pfx);
  }
  function hintSpoon() {
    return (S.phase === 'cool' || S.phase === 'pull') && S.dish.skims === 0 && !S.everPulled && S.idle > 1.2 ? 1 : 0;
  }
  function drawParticles(g, list) {
    for (var i = 0; i < list.length; i++) {
      var p = list[i], a = 1 - clamp((p.age - p.life * 0.6) / (p.life * 0.4), 0, 1);
      if (p.type === 'crumb') {
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.globalAlpha *= a;
        g.fillStyle = '#8b8e94'; g.fillRect(-p.size, -p.size * 0.7, p.size * 2, p.size * 1.4);
        g.strokeStyle = 'rgba(30,30,34,0.6)'; g.lineWidth = 1; g.strokeRect(-p.size * 0.5, -p.size * 0.35, p.size, p.size * 0.7);
        g.restore();
      } else if (p.type === 'scrap') {
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.scale(1, 0.55 + 0.45 * Math.abs(Math.sin(p.rot * 1.3)));
        g.globalAlpha *= a;
        g.fillStyle = F.filmCol(p.d, 0.95);
        g.beginPath(); g.moveTo(-p.size, -p.size * 0.4); g.lineTo(p.size * 0.6, -p.size); g.lineTo(p.size, p.size * 0.5); g.lineTo(-p.size * 0.4, p.size * 0.8); g.closePath(); g.fill();
        g.restore();
      } else if (p.type === 'spark' || p.type === 'star') {
        g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha *= a;
        if (p.type === 'star') F.smallStar(g, p.x, p.y, p.size);
        else g.drawImage(glintImg, p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
        g.restore();
      }
    }
  }
  function drawAfterUI(g) {
    var A = S.after, i;
    // 割れた板のかけら
    for (i = 0; i < A.shards.length; i++) {
      var sh = A.shards[i];
      g.save(); g.translate(sh.x, sh.y); g.rotate(sh.rot);
      g.beginPath();
      for (var k = 0; k < sh.pts.length; k += 2) { if (k === 0) g.moveTo(sh.pts[k], sh.pts[k + 1]); else g.lineTo(sh.pts[k], sh.pts[k + 1]); }
      g.closePath(); g.fillStyle = crustPatU; g.fill(); g.strokeStyle = 'rgba(30,30,34,0.6)'; g.lineWidth = 1.2; g.stroke();
      g.restore();
    }
    if (S.phase !== 'after') return;
    var t = S.pt;
    // 膜の花
    if (S.dish.flowerOn) {
      var fp = flowerPos(), fa = clamp((t - 0.6) / 1, 0, 1);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(fp.x, fp.y + fp.r * 0.75, fp.r * 0.9, fp.r * 0.22, 0, 0, TAU); g.fill();
      F.drawFlower(g, fp.x, fp.y, fp.r, S.t, A.flowerBurst, fa * (1 - A.flowerBurst * 0.7));
    }
    // できばえの星
    var sa = clamp((t - 0.4) / 0.8, 0, 1);
    if (sa > 0) {
      var sr = Math.max(14, Math.min(W, H) * 0.026), sy = H - sr * 2.2;
      g.save(); g.globalAlpha = sa;
      for (i = 0; i < 3; i++) {
        var on = i < S.grade ? 1 : 0;
        var pop = on && S.grade === 3 ? 1 + 0.12 * Math.sin(S.t * 5 + i) : 1;
        F.drawStar(g, W / 2 + (i - 1) * sr * 2.6, sy, sr * pop, on, S.grade === 3 ? 1 : 0.4);
      }
      g.restore();
    }
    // 見つけた種類（図鑑）
    if (A.iconsA > 0) {
      var list = F.KIND_LIST, n = list.length;
      var gap = Math.min(W * 0.92 / n, 70), s = Math.min(gap * 0.36, 22);
      var x0 = W / 2 - gap * (n - 1) / 2, y0 = Math.max(s * 2.3, H * 0.06);
      g.save(); g.globalAlpha = A.iconsA * 0.95;
      for (i = 0; i < n; i++) {
        var kd = list[i], x = x0 + i * gap, now = !!S.kinds[kd], seen = !!store.seen[kd];
        var sc = 1;
        if (now && S.newKinds[kd]) { var ta = S.pt - 1.2 - i * 0.05; sc = 1 + 0.35 * Math.max(0, Math.sin(Math.min(Math.PI, ta * 4))) + 0.08 * Math.sin(S.t * 4); }
        if (now) {
          g.fillStyle = 'rgba(255,236,180,0.16)'; g.beginPath(); g.arc(x, y0, s * 1.45 * Math.min(sc, 1.12), 0, TAU); g.fill();
        }
        F.drawKind(g, kd, x, y0, s * sc, seen, S.t);
        if (now && S.newKinds[kd]) { g.save(); g.globalCompositeOperation = 'lighter'; F.smallStar(g, x + s * 1.1, y0 - s * 1.1, s * 0.45 * (0.8 + 0.2 * Math.sin(S.t * 6))); g.restore(); }
      }
      g.restore();
    }
  }

  function drawFingerHint(g, x, y, a) {
    g.fillStyle = 'rgba(255,255,255,' + (a * 0.28).toFixed(3) + ')';
    g.strokeStyle = 'rgba(255,255,255,' + (a * 0.75).toFixed(3) + ')';
    g.lineWidth = 3;
    g.beginPath(); g.arc(x, y, 20, 0, 6.2832); g.fill(); g.stroke();
  }
  function drawHints(g) {
    g.save();
    // 引き上げのヒント：わっかから上へすっと動く光の指（ちょうどよいころ）
    var sweet = S.fz >= 0.12 && S.fz <= 0.62;
    if (S.phase === 'pull' && S.zoom < 0.1 && S.ringScreen && !S.bare && !S.stuck && sweet && (!S.everPulled || S.idle > 1.6)) {
      var tt = (S.t % 2.0) / 2.0, r = S.ringScreen;
      var a = Math.sin(tt * Math.PI) * 0.75;
      var y = r.y - tt * Math.min(H * 0.16, 150);
      var fr = Math.max(18, r.r * 0.75);
      g.fillStyle = 'rgba(255,255,255,' + (a * 0.28).toFixed(3) + ')';
      g.strokeStyle = 'rgba(255,255,255,' + (a * 0.75).toFixed(3) + ')';
      g.lineWidth = 3;
      g.beginPath(); g.arc(r.x, y, fr, 0, 6.2832); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,' + (a * 0.25).toFixed(3) + ')';
      g.lineWidth = fr * 0.5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(r.x, r.y); g.lineTo(r.x, y + fr); g.stroke();
    }
    // 固まって抜けない：ぐっ、ぐっ、ぐっと引くヒント
    if (S.phase === 'pull' && S.stuck && S.ringScreen && S.idle > 1.2) {
      var t3 = (S.t % 0.9) / 0.9, r3 = S.ringScreen;
      drawFingerHint(g, r3.x, r3.y - Math.sin(t3 * Math.PI) * 30, 0.7);
    }
    // 膜すくいのヒント：小皿から液面へ、そしてすーっと横へ
    if (hintSpoon() && S.zoom < 0.1 && filmCenter() > 0.3 && !sweet) {
      var t2 = (S.t % 2.6) / 2.6;
      var p0 = [UI.dish.x, UI.dish.y], p1 = F.proj(potCam, 1.5, -0.9, POT.L), p2 = F.proj(potCam, -1.5, -0.9, POT.L);
      var hx, hy;
      if (t2 < 0.35) { var u = ease(t2 / 0.35); hx = p0[0] + (p1[0] - p0[0]) * u; hy = p0[1] + (p1[1] - p0[1]) * u; }
      else { var u2 = ease((t2 - 0.35) / 0.55); hx = p1[0] + (p2[0] - p1[0]) * u2; hy = p1[1] + (p2[1] - p1[1]) * u2; }
      drawFingerHint(g, hx, hy, Math.sin(Math.min(1, t2 / 0.95) * Math.PI) * 0.7);
    }
    // 何も付いていない針金：下へ戻すヒント
    if (S.phase === 'pull' && S.bare && S.ringScreen && S.idle > 1.0 && S.fire === 0) {
      var t4 = (S.t % 1.6) / 1.6, r4 = S.ringScreen;
      drawFingerHint(g, r4.x, r4.y + t4 * 90, Math.sin(t4 * Math.PI) * 0.7);
    }
    if (S.phase === 'after' && S.zoom > 0.9) {
      // 回せるヒント（余韻のはじめ）
      if (!S.afterTouched && S.pt > 1.2 && (S.pt < 6 || S.idle > 8)) {
        var t5 = (S.pt % 2.4) / 2.4;
        drawFingerHint(g, W / 2 + (t5 - 0.5) * Math.min(W, H) * 0.35, H * 0.82, Math.sin(t5 * Math.PI) * 0.6);
      }
      // 曇っていたら：みがくヒント（結晶の上で左右にこする）
      if (S.cbox && cloudAvg() > 0.3 && S.pt > 2.5 && S.idle > 1.5 && !ptr.down) {
        var t6 = S.t * 5, cx = (S.cbox.x0 + S.cbox.x1) / 2, cy = (S.cbox.y0 + S.cbox.y1) / 2;
        drawFingerHint(g, cx + Math.sin(t6) * 40, cy + Math.sin(t6 * 2) * 6, 0.55);
      }
      // かたまり：トントンと割るヒント
      if (S.plateScr && S.pt > 3 && S.idle > 2 && !ptr.down) {
        var pts = S.plateScr, t7 = (S.t % 0.8) / 0.8;
        drawFingerHint(g, pts[0], pts[1] - 30 + Math.abs(Math.sin(t7 * Math.PI)) * 22, 0.6);
      }
    }
    g.restore();
  }

  // ---------- ループ ----------
  var last = 0, MANUAL = !!Q.get('manual');
  function adapt(ms) {
    if (document.hidden) { perf.buf.length = 0; return; }
    perf.buf.push(ms);
    if (perf.buf.length < 120) return;
    var b = perf.buf.slice().sort(function (a, c) { return a - c; });
    var med = b[b.length >> 1];
    perf.buf.length = 0;
    perf.windows++;
    if (perf.windows <= 1) return;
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
    S: function () { return S; }, stats: stats, dpr: function () { return dpr; }, perf: perf, UI: UI, store: function () { return store; }, projCam: function (x, y, z) { return F.proj(cam, x, y, z); }, pick: function (x, y) { var m = pickMode(x, y); return m; }, flowerPos: function () { return S.dish.flowerOn ? flowerPos() : null; },
    step: function (sec, n) { n = n || Math.max(1, Math.round(sec * 60)); for (var i = 0; i < n; i++) update(sec / n); render(); },
    render: render,
    potCam: function () { return potCam; }, cam: function () { return cam; },
    proj: function (x, y, z) { return F.proj(potCam, x, y, z); },
    spawnTest: function (st) { var o = spawnOpts(st, crystalXform(false)), why = { okFail: 0, calls: 0 }, ok0 = o.ok; o.ok = function (a, b) { why.calls++; var r = ok0(a, b); if (!r) why.okFail++; return r; }; var nc = F.addCube(S.X, o); if (nc) F.removeCube(S.X, nc); return { made: !!nc, why: why, seed: S.X.cubes[0] && { cF: S.X.cubes[0].cF, R: S.X.cubes[0].R, s: S.X.cubes[0].s, lo: S.X.cubes[0].lo } }; },
    info: function () {
      return { phase: S.phase, t: +S.t.toFixed(2), h: +S.h.toFixed(3), T: +S.T.toFixed(3), fz: +S.fz.toFixed(3), fire: S.fire, n: S.X.cubes.length, mass: +mass().toFixed(3), rel: +growth().rel.toFixed(2), n5: growth().n, size: sizeClass(), cloud: +cloudAvg().toFixed(3), film: +filmCenter().toFixed(3), grade: S.grade, kinds: Object.keys(S.kinds), stuck: S.stuck, bare: S.bare, plate: !!S.plate, style: curStyle(), seg: S.seg, puddles: S.puddles.length, dish: S.dish.skims, extent: +S.extent.toFixed(2) };
    }
  };
})();
