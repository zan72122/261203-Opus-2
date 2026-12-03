/* f68 枯山水の砂紋 — 本体（レイアウト・入力・場面の流れ・描画） */
'use strict';
(function () {
  var F = window.F68, U = F.U, AU = F.Audio, FX = F.FX;
  var cv = document.getElementById('c');
  var ctx = cv.getContext('2d', { alpha: false });
  var QS = new URLSearchParams(location.search);
  var DEBUG = QS.has('debug');
  var SPEED = parseFloat(QS.get('speed') || '1') || 1;
  var seed = QS.get('seed') ? parseInt(QS.get('seed'), 10) : ((Date.now() / 7) % 100000) | 0;
  var FORCE_RAIN = QS.get('rain') ? parseFloat(QS.get('rain')) : -1;
  var NOSAVE = QS.has('nosave');

  // 光：昼下がり → 夕方
  var LIGHT0 = { az: Math.atan2(-0.6, -0.8), elev: 0.54, sun: [0.84, 0.82, 0.77], sky: [0.56, 0.575, 0.62], shade: [150, 158, 186] };
  var LIGHT1 = { az: Math.atan2(-0.2, -0.98), elev: 0.32, sun: [1.45, 1.1, 0.6], sky: [0.36, 0.37, 0.47], shade: [112, 124, 168] };
  var NOTES = [587.3, 659.3, 784.0, 880.0, 987.8, 1174.7];

  var L, G, sand, island, rocks, band, RK, RKv = {}, leafSp, canopy, glints, vignette, REST;
  var leaves = [], ripples = [], parts = [], splashes = [], stones = [], orbs = [];
  var tine = null, fly = null;
  var rain = { st: 'none', t: 0, x: 0, y: 0, R: 100, I: 0, a: 0, taps: [], burst: 0, wob: 0, puffs: [], acc: 0 };
  var rainbow = { a: 0, t: -1 };
  var found = {}, pops = {};
  var S = {
    phase: 'play', T: 0, phaseT: 0, firstTouch: -1, lastInput: 0, pending: -1,
    fade: 1, light: copyLight(LIGHT0), lightU: 0, lightT: 0, trans: null, calmT: 0, restartA: 0,
    ghost: null, nextGhost: 2.2, hold: false, pid: null, ignore: false,
    hand: { x: 0, y: 0 }, grab: { x: 0, y: 0 }, rowCursor: 0, shadowT: 0,
    nextLeaf: 6, nextKnock: 5, nextBird: 3, restarting: -1,
    // 遊びの状態
    mode: 'none', press: null, held: null, vf: 0, lastTs: 0, spx: 0, spy: 0, moved: false,
    strokeSeed: 7, strokeAlong: 0, neatLen: 0, neatTotal: 0, neatNote: 0, wetLen: 0, messLvl: 0,
    lastHit: -9, rockTaps: 0, lastRockTap: -9, want: false, grade: 'normal', tally: null,
    nextRain: 1e9, nextRainC: 1e9, rainN: 0, afterRain: -1, stoneDirty: false,
    foot: { x: 0, y: 0, t: -9, side: 1, n: 0, ang: -Math.PI / 2, fx: 0, fy: 0, jumped: false }, footTotal: 0,
    flyBack: -1, glintBoost: 0, nextWiggle: 12
  };
  var rake = { x: 0, y: 0, ang: 0, lift: 0, fly: false, flyT: 0, rod: 0, dist: 0, speed: 0, missing: -1, wob: 0, shake: 0 };
  var stats = { inpAcc: 0, inp: 0, inpMax: 0, cpu: 0, fps: 60, frames: 0, maxCpu: 0, flushTiles: 0, upd: 0, fl: 0, drw: 0, updMax: 0, flMax: 0 };
  var RO = { qual: 2, noise: 0, jit: 0, depth: 1, gap: null, seed: 0, along0: 0, m: 0, wet: 0, v: 0 };
  var pushAmt = 0;

  function copyLight(l) { return { az: l.az, elev: l.elev, sun: l.sun.slice(), sky: l.sky.slice(), shade: l.shade.slice() }; }
  function mixLight(a, b, t) {
    var o = copyLight(a);
    o.az = U.angLerp(a.az, b.az, t); o.elev = U.lerp(a.elev, b.elev, t);
    for (var i = 0; i < 3; i++) {
      o.sun[i] = U.lerp(a.sun[i], b.sun[i], t); o.sky[i] = U.lerp(a.sky[i], b.sky[i], t); o.shade[i] = U.lerp(a.shade[i], b.shade[i], t);
    }
    return o;
  }

  // ---------------- 発見のしるし（保存） ----------------
  function loadFound() {
    found = {};
    if (NOSAVE) return;
    try { var o = JSON.parse(localStorage.getItem('f68.found.v1') || '{}'); if (o && typeof o === 'object') found = o; } catch (e) { found = {}; }
  }
  function saveFound() {
    if (NOSAVE) return;
    try { localStorage.setItem('f68.found.v1', JSON.stringify(found)); } catch (e) { /* なし */ }
  }
  // 新しい結果を見つけたら、光の粒が縁側のしるしへ飛んでいく
  function markFound(k, x, y) {
    if (S.ghost || S.firstTouch < 0) return;   // 見本の指がしたことは数えない
    if (found[k]) { found[k]++; if (found[k] % 5 === 0) saveFound(); return; }
    found[k] = 1; saveFound();
    if (x === undefined) { x = L.W / 2; y = L.gH / 2; }
    orbs.push({ k: k, x0: x, y0: y, t: 0 });
  }

  // ---------------- レイアウトと生成 ----------------
  function layout() {
    var W = Math.max(320, window.innerWidth), H = Math.max(320, window.innerHeight);
    var dpr = window.devicePixelRatio || 1;
    var k = Math.min(dpr, 1.5, Math.sqrt(3.3e6 / (W * H)));
    if (QS.get('k')) k = parseFloat(QS.get('k'));
    k = Math.max(0.75, k);
    cv.width = Math.round(W * k); cv.height = Math.round(H * k);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    var bandH = Math.round(U.clamp(H * 0.095, 52, 120));
    var gW = W, gH = H - bandH;
    var Sm = Math.min(gW, gH);
    var cell = Math.max(Sm / 430, Math.sqrt(gW * gH / 300000));
    var s = Sm * 0.027;
    L = { W: W, H: H, k: k, bandH: bandH, gW: gW, gH: gH, S: Sm, cell: cell, s: s, rakeW: 6 * s };
  }

  function buildAll(keepCalm) {
    var t0 = performance.now();
    layout();
    G = F.makeGarden(L, seed);
    sand = new F.Sand(L, G);
    island = new F.Island(L, G);
    rocks = new F.Rocks(L, G);
    band = F.buildBand(L);
    RK = F.buildRake(L); RKv = {};
    leafSp = F.buildLeaves(L);
    rake.rod = RK.W * 0.72;
    REST = { x: L.gW * 0.64, y: L.gH - RK.W * 0.3, ang: Math.PI / 2 - 0.42 };
    setupCanopy(); setupGlints();
    var cx = L.W / 2, cy = L.H / 2, rr = Math.hypot(cx, cy);
    vignette = ctx.createRadialGradient(cx, cy * 0.95, rr * 0.45, cx, cy, rr * 1.05);
    vignette.addColorStop(0, 'rgba(0,0,0,0)'); vignette.addColorStop(1, 'rgba(12,10,6,0.36)');
    if (keepCalm) { sand.applyIdealAll(); leaves = []; }
    else { sand.genMessy(seed + 17); initLeaves(); }
    resetPlayThings();
    rake.x = REST.x; rake.y = REST.y; rake.ang = REST.ang; rake.lift = 0; rake.fly = false;
    applyLightFull();
    stats.buildMs = Math.round(performance.now() - t0);
  }

  // 石・歯・雨・とんぼなど、遊びの小物を初めの状態に
  function resetPlayThings() {
    initStones();
    tine = null; rake.missing = -1; rake.wob = 0; rake.shake = 0;
    parts = []; splashes = []; orbs = [];
    fly = null; S.flyBack = -1; S.glintBoost = 0;
    rain.st = 'none'; rain.I = 0; rain.a = 0; rain.taps = []; rain.burst = 0;
    rainbow.t = -1; rainbow.a = 0;
    S.mode = 'none'; S.press = null; S.held = null; S.want = false; S.afterRain = -1; S.stoneDirty = false;
    S.foot = { x: 0, y: 0, t: -9, side: 1, n: 0, ang: -Math.PI / 2, fx: 0, fy: 0, jumped: false };
    S.grade = 'normal'; S.tally = null; S.rockTaps = 0; S.nextWiggle = 12;
    // はじめの1分のうちに雨が来るかどうか（庭ごとに決まる）
    var r = U.rng(seed * 13 + 5);
    S.nextRain = FORCE_RAIN >= 0 ? FORCE_RAIN : (r() < 0.6 ? 14 + r() * 6 : 1e9);
    S.nextRainC = 1e9;
  }

  function applyLightFull() {
    sand.setLight(S.light); sand.markAll();
    island.sp.cursor = 0; island.relight(S.light, island.sp.h);
    rocks.sp.cursor = 0; rocks.relight(S.light, rocks.sp.h);
    rocks.buildShadow(S.light);
    recolorCanopy(S.light.shade);
  }

  // ---------------- 木漏れ日（左上のもみじの木の影）とガラスのきらめき ----------------
  // 葉の層を高さ別に3枚の影マスクとして作り、太陽の向き・高さに合わせて別々にずらす（視差で模様が移ろう）
  function setupCanopy() {
    var rnd = U.rng(seed + 99), Sm = L.S;
    canopy = { cx: -0.40 * Sm, cy: -0.34 * Sm, layers: [], col: null, recolT: 0 };
    var specs = [{ h: 0.20, q: 1.5, a: 0.9 }, { h: 0.25, q: 1.9, a: 0.85 }, { h: 0.30, q: 2.4, a: 0.8 }];
    var half = 0.62 * Sm;
    canopy.lim = 0.56 * Sm;
    for (var li = 0; li < specs.length; li++) {
      var sp = specs[li], q = sp.q;
      var n = Math.ceil(2 * half / q);
      var c = U.makeCanvas(n, n), x = c.getContext('2d');
      x.setTransform(1 / q, 0, 0, 1 / q, n / 2, n / 2);
      x.fillStyle = '#000'; x.strokeStyle = '#000'; x.lineCap = 'round'; x.lineJoin = 'round';
      // 枝：幹（中心）から放射状にのび、先で分かれる
      var nb = 5 + ((rnd() * 3) | 0), a0 = rnd() * 6.28;
      for (var b = 0; b < nb; b++) {
        var ang = a0 + b * 6.28 / nb + (rnd() - 0.5) * 0.6;
        growBranch(x, rnd, 0, 0, ang, Sm * (0.40 + rnd() * 0.08), Sm * 0.0065, 0, Sm);
      }
      canopy.layers.push({ cv: c, ctx: x, n: n, q: q, half: half, h: sp.h * Sm, a: sp.a,
        w: 0.5 + li * 0.17 + rnd() * 0.1, ph: rnd() * 6.28, amp: Sm * (0.0025 + li * 0.0012) });
    }
    recolorCanopy(LIGHT0.shade);
  }

  // 枝を一本描き、節ごとに葉のかたまりをつけ、先で二股に分かれる
  function growBranch(x, rnd, px, py, ang, len, wid, depth, Sm) {
    var steps = 6, seg = len / steps, curl = (rnd() - 0.5) * 0.25;
    for (var i = 0; i < steps; i++) {
      ang += curl + (rnd() - 0.5) * 0.35;
      var nx = px + Math.cos(ang) * seg, ny = py + Math.sin(ang) * seg;
      if (Math.hypot(nx, ny) > canopy.lim) return;
      x.lineWidth = Math.max(Sm * 0.0012, wid * (1 - i / steps * 0.5));
      x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke();
      px = nx; py = ny;
      // 幹に近いところは葉がうすく、外側ほどこんもり
      var rr = Math.hypot(px, py) / (Sm * 0.45);
      var nLeaf = Math.round((1 + rr * 5) * (0.6 + rnd() * 0.8));
      for (var j = 0; j < nLeaf; j++) {
        var la = ang + (rnd() - 0.5) * 2.6, ld = Sm * (0.008 + rnd() * 0.03);
        var lx = px + Math.cos(la) * ld, ly = py + Math.sin(la) * ld;
        if (Math.hypot(lx, ly) > canopy.lim) continue;
        x.lineWidth = Sm * 0.0011;
        x.beginPath(); x.moveTo(px, py); x.lineTo(lx, ly); x.stroke();
        mapleLeaf(x, lx, ly, Sm * (0.008 + rnd() * 0.006), la + Math.PI / 2 + (rnd() - 0.5) * 0.8);
      }
      if (depth < 2 && i >= 2 && rnd() < 0.42) {
        growBranch(x, rnd, px, py, ang + (rnd() < 0.5 ? -1 : 1) * (0.45 + rnd() * 0.5), len * (0.45 + rnd() * 0.2), wid * 0.6, depth + 1, Sm);
      }
    }
  }

  // もみじの葉の影（5〜7裂の星形）
  function mapleLeaf(x, cx, cy, r, rot) {
    var lob = [-2.2, -1.25, -0.55, 0, 0.55, 1.25, 2.2], ln = [0.45, 0.82, 0.95, 1.0, 0.95, 0.82, 0.45];
    x.beginPath();
    x.moveTo(cx + Math.cos(rot + Math.PI) * r * 0.15, cy + Math.sin(rot + Math.PI) * r * 0.15);
    for (var i = 0; i < lob.length; i++) {
      var a = rot - Math.PI / 2 + lob[i], va = a - (i === 0 ? 0.4 : (lob[i] - lob[i - 1]) * 0.5);
      x.lineTo(cx + Math.cos(va) * r * 0.36, cy + Math.sin(va) * r * 0.36);
      x.lineTo(cx + Math.cos(a - 0.12) * r * ln[i] * 0.8, cy + Math.sin(a - 0.12) * r * ln[i] * 0.8);
      x.lineTo(cx + Math.cos(a) * r * ln[i], cy + Math.sin(a) * r * ln[i]);
      x.lineTo(cx + Math.cos(a + 0.12) * r * ln[i] * 0.8, cy + Math.sin(a + 0.12) * r * ln[i] * 0.8);
    }
    x.closePath(); x.fill();
  }

  function recolorCanopy(sh) {
    var col = 'rgb(' + (sh[0] | 0) + ',' + (sh[1] | 0) + ',' + (sh[2] | 0) + ')';
    for (var i = 0; i < canopy.layers.length; i++) {
      var ly = canopy.layers[i];
      ly.ctx.setTransform(1, 0, 0, 1, 0, 0);
      ly.ctx.globalCompositeOperation = 'source-in';
      ly.ctx.fillStyle = col; ly.ctx.fillRect(0, 0, ly.n, ly.n);
      ly.ctx.globalCompositeOperation = 'source-over';
    }
    canopy.col = sh.slice();
  }

  function setupGlints() {
    var rnd = U.rng(seed + 123);
    glints = [];
    for (var i = 0; i < 320; i++) {
      var x = rnd() * L.gW, y = rnd() * L.gH;
      if (G.phiAt(x, y) < 3) continue;
      var t = Math.sqrt(rnd()) * 0.8, p = rnd() * 6.28;
      glints.push({ x: x, y: y, nx: Math.sin(t) * Math.cos(p), ny: Math.sin(t) * Math.sin(p), nz: Math.cos(t), ph: rnd() * 6.28 });
    }
  }

  // ---------------- 落ち葉 ----------------
  function initLeaves() {
    leaves = [];
    var rnd = U.rng(seed + 5);
    for (var i = 0; i < 8; i++) {
      var x, y, tries = 0;
      do { x = L.gW * (0.04 + rnd() * 0.92); y = L.gH * (0.05 + rnd() * 0.85); tries++; } while (G.phiAt(x, y) < 12 && tries < 30);
      leaves.push(newLeaf(x, y, 0, 'ground', rnd));
    }
  }
  function newLeaf(x, y, z, st, rnd) {
    rnd = rnd || Math.random;
    return { x: x, y: y, z: z, st: st, rot: rnd() * 6.28, v: (rnd() * leafSp.list.length) | 0, sc: 0.8 + rnd() * 0.4, vx: 0, vy: 0, vz: 0, vr: (rnd() - 0.5) * 3, ph: rnd() * 6.28, t: 0 };
  }

  // 熊手で寄せた葉が3枚以上かたまっていたら、とんと触るとぱっと舞い上がる
  function popLeafPile(x, y) {
    var R = L.S * 0.08, list = [];
    for (var i = 0; i < leaves.length; i++) {
      var l = leaves[i];
      if (l.st === 'ground' && Math.hypot(l.x - x, l.y - y) < R) list.push(l);
    }
    if (list.length < 3) {
      // 1〜2枚なら、その葉がくるっと跳ねるだけ
      var near = null, nd = L.S * 0.04;
      for (var q = 0; q < list.length; q++) { var dq = Math.hypot(list[q].x - x, list[q].y - y); if (dq < nd) { nd = dq; near = list[q]; } }
      if (!near) return false;
      var a0 = Math.random() * 6.28;
      near.st = 'fall'; near.z = L.S * 0.05; near.t = 0; near.vx = Math.cos(a0) * L.S * 0.08; near.vy = Math.sin(a0) * L.S * 0.08; near.vr = (Math.random() - 0.5) * 12;
      AU.chime(1568, 0.02);
      return true;
    }
    for (var j = 0; j < list.length; j++) {
      var lf = list[j], a = Math.random() * 6.28, sp = L.S * (0.18 + Math.random() * 0.35);
      lf.st = 'fall'; lf.z = L.S * (0.1 + Math.random() * 0.14); lf.t = 0;
      lf.vx = Math.cos(a) * sp; lf.vy = Math.sin(a) * sp; lf.vr = (Math.random() - 0.5) * 9;
    }
    for (var k = 0; k < 10; k++) spawnTwinkle(x + (Math.random() - 0.5) * R, y + (Math.random() - 0.5) * R, 0.9);
    AU.whoosh();
    markFound('leaf', x, y);
    return true;
  }

  // ---------------- 置き石（縁側にある2つの丸い石） ----------------
  function initStones() {
    stones = [];
    var r0 = Math.min(L.S * 0.036, L.bandH * 0.28), rr = [r0, r0 * 0.78];
    var tints = [[150, 146, 138], [124, 130, 136]];
    for (var i = 0; i < 2; i++) {
      var hx = L.bandH * 0.62 + i * r0 * 2.7, hy = L.gH + L.bandH * 0.7;
      stones.push({ i: i, x: hx, y: hy, hx: hx, hy: hy, r: rr[i], sp: F.buildStone(L, rr[i], (seed % 997) + i * 17 + 3, tints[i]),
        st: 'home', z: 0, t: 0, fx: 0, fy: 0, tx: hx, ty: hy, gx: 0, gy: 0, rot: 0, land: 1, hop: -1 });
    }
    sand.setStones([]);
  }
  function stoneAt(x, y) {
    for (var i = stones.length - 1; i >= 0; i--) {
      var s = stones[i];
      if (s.st !== 'home' && s.st !== 'sand') continue;
      if (Math.hypot(x - s.x, y - s.y) < Math.max(s.r * 1.45, 30)) return s;
    }
    return null;
  }
  function updateStoneField() {
    var list = [];
    for (var i = 0; i < stones.length; i++) if (stones[i].st === 'sand') list.push({ x: stones[i].x, y: stones[i].y, r: stones[i].r });
    sand.setStones(list);
  }
  function grabStone(s, x, y) {
    if (s.st === 'sand') {
      // 持ち上げると、石のあと（丸いくぼみ）が残る
      sand.dent(s.x, s.y, s.r, 0.9, 0.55);
      s.st = 'held'; updateStoneField();
      if (S.phase === 'calm') S.stoneDirty = true;
    } else s.st = 'held';
    S.mode = 'stone'; S.held = s; S.hold = true;
    s.gx = s.x - x; s.gy = s.y - y; s.tx = s.x; s.ty = s.y;
    AU.chime(880, 0.03);
  }
  function dropStone() {
    var s = S.held; S.held = null; S.mode = 'none';
    if (!s) return;
    s.x = s.tx; s.y = s.ty;
    if (s.y > L.gH - s.r * 0.4) { s.st = 'back'; s.t = 0; s.fx = s.x; s.fy = s.y; return; }
    s.x = U.clamp(s.x, s.r * 1.3, L.gW - s.r * 1.3); s.y = U.clamp(s.y, s.r * 1.3, L.gH - s.r * 1.3);
    var p = G.phiAt(s.x, s.y);
    if (p < s.r * 1.15) {
      // 苔の島に置くと、ころころ転がって砂の上へ
      var dx = s.x - G.cx, dy = s.y - G.cy, d = Math.hypot(dx, dy) || 1, tx = s.x, ty = s.y;
      for (var k = 0; k < 300 && G.phiAt(tx, ty) < s.r * 1.35; k++) { tx += dx / d * 2; ty += dy / d * 2; }
      s.st = 'roll'; s.t = 0; s.fx = s.x; s.fy = s.y; s.tx = tx; s.ty = ty;
      AU.clack(false);
      return;
    }
    settleStone(s);
  }
  function settleStone(s) {
    // ほかの石と重ならないように
    for (var i = 0; i < stones.length; i++) {
      var o = stones[i];
      if (o === s || o.st !== 'sand') continue;
      var dx = s.x - o.x, dy = s.y - o.y, d = Math.hypot(dx, dy) || 1, m = (s.r + o.r) * 1.1;
      if (d < m) { s.x = o.x + dx / d * m; s.y = o.y + dy / d * m; }
    }
    s.st = 'sand'; s.z = 0; s.land = 0;
    sand.dent(s.x, s.y, s.r, 0.3, 0.95);
    updateStoneField();
    AU.thud(s.i === 0);
    for (var j = 0; j < 9; j++) {
      var a = j / 9 * 6.28;
      spawnDust(s.x + Math.cos(a) * s.r, s.y + Math.sin(a) * s.r, s.r * 0.5, Math.cos(a) * L.S * 0.05, Math.sin(a) * L.S * 0.05);
    }
    markFound('stone', s.x, s.y);
    if (S.phase === 'calm') S.stoneDirty = true;
  }
  function updateStones(dt) {
    for (var i = 0; i < stones.length; i++) {
      var s = stones[i];
      if (s.st === 'held') {
        var f = 1 - Math.exp(-dt * 28);
        s.x += (s.tx - s.x) * f; s.y += (s.ty - s.y) * f;
        s.z = Math.min(1, s.z + dt * 6);
      } else if (s.st === 'back') {
        s.t += dt / 0.55;
        var u = U.easeInOut(s.t);
        s.x = U.lerp(s.fx, s.hx, u); s.y = U.lerp(s.fy, s.hy, u); s.z = 0.4 + Math.sin(Math.PI * Math.min(1, s.t)) * 0.6;
        if (s.t >= 1) { s.st = 'home'; s.z = 0; s.x = s.hx; s.y = s.hy; AU.thud(false); }
      } else if (s.st === 'roll') {
        s.t += dt / 0.75;
        var u2 = 1 - Math.pow(1 - Math.min(1, s.t), 2);
        var px = s.x, py = s.y;
        s.x = U.lerp(s.fx, s.tx, u2); s.y = U.lerp(s.fy, s.ty, u2);
        s.rot += Math.hypot(s.x - px, s.y - py) / s.r;
        s.z = Math.max(0, s.z - dt * 4);
        if (s.t >= 1) settleStone(s);
      } else {
        s.z = Math.max(0, s.z - dt * 5);
        if (s.land < 1) s.land = Math.min(1, s.land + dt * 3);
        if (s.hop >= 0) {
          s.hop += dt / 0.55;
          s.z = Math.max(s.z, Math.abs(Math.sin(s.hop * Math.PI * 2)) * 0.35 * (1 - s.hop));
          if (s.hop >= 1) s.hop = -1;
        }
      }
    }
    // 縁側の石がときどき「ころん」と動いて、さわってみたくなるように
    if (S.T > S.nextWiggle && S.phase !== 'trans' && !S.hold) {
      S.nextWiggle = S.T + 9 + Math.random() * 6;
      var homes = stones.filter(function (q) { return q.st === 'home'; });
      if (homes.length && S.T - S.lastInput > 4 && !found.stone) {
        var h = homes[(Math.random() * homes.length) | 0];
        h.hop = 0; AU.chime(1568, 0.015); AU.chime(1975.5, 0.01, 0.12);
      }
    }
  }

  // ---------------- 熊手の動き ----------------
  function tineOff() { return RK.beamD * 0.5 + RK.tl * 0.55; }

  function constrain(x, y) {
    var m = RK.W * 0.1;
    x = U.clamp(x, m, L.gW - m); y = U.clamp(y, m, L.gH - RK.W * 0.12);
    var p = G.phiAt(x, y), lim = RK.W * 0.32;
    pushAmt = 0;
    if (p < lim) {
      pushAmt = lim - p;
      var dx = x - G.cx, dy = y - G.cy, d = Math.hypot(dx, dy) || 1;
      x += dx / d * (lim - p); y += dy / d * (lim - p);
    }
    for (var i = 0; i < stones.length; i++) {
      var s = stones[i];
      if (s.st !== 'sand') continue;
      var sx = x - s.x, sy = y - s.y, sd = Math.hypot(sx, sy) || 1, sl = s.r + RK.W * 0.1;
      if (sd < sl) { x += sx / sd * (sl - sd); y += sy / sd * (sl - sd); }
    }
    return [x, y];
  }

  // 歯の向きがそろっているとき、理想の砂紋（岩・置き石のまわりの輪／横の直線）へ寄せる
  function guidance(tx, ty, ax, ay) {
    var p = G.phiAt(tx, ty);
    var best = p - G.Wz, cx = G.cx, cy = G.cy, zone = p < G.Wz + G.s * 0.6;
    for (var i = 0; i < stones.length; i++) {
      var s = stones[i];
      if (s.st !== 'sand') continue;
      var ds = Math.hypot(tx - s.x, ty - s.y) - s.r * 1.08;
      if (ds - 3 * G.s < best) { best = ds - 3 * G.s; cx = s.x; cy = s.y; zone = ds < 3 * G.s + G.s * 0.6; }
    }
    if (zone) {
      var rx = tx - cx, ry = ty - cy, rl = Math.hypot(rx, ry) || 1;
      return U.smooth(0.78, 0.95, Math.abs((ax * rx + ay * ry) / rl)) * 0.96;
    }
    return U.smooth(0.93, 0.99, Math.abs(ay)) * 0.85;
  }

  // 引く速さ・砂の濡れ具合・歯の欠けで、筋の出来が変わる
  function rakeOpts(tx, ty) {
    var v = S.vf / L.S;
    var wv = sand.wetAt(tx, ty);
    var dry = 1 - U.smooth(0.2, 0.55, wv);
    var m = U.smooth(1.45, 2.9, v) * (0.3 + 0.7 * dry);
    var qual = v < 0.65 ? 3 : (m > 0.1 ? 1 : 2);
    if (qual === 1 && wv > 0.45) qual = 2;   // 濡れた砂はくずれにくい
    RO.qual = qual; RO.noise = m * 0.9; RO.jit = m * sand.sC * 0.24;
    RO.depth = 1 + 0.42 * U.smooth(0.15, 0.7, wv);
    RO.gap = rake.missing >= 0 ? (rake.missing - 2.5) * sand.sC : null;
    RO.seed = S.strokeSeed; RO.along0 = S.strokeAlong / sand.c; RO.m = m; RO.wet = wv; RO.v = v;
    return RO;
  }

  function moveRake(nx, ny, nang, carve, idealLim) {
    var oa = rake.ang, ox = rake.x, oy = rake.y, to = tineOff();
    var t0x = ox - Math.cos(oa) * to, t0y = oy - Math.sin(oa) * to;
    var t1x = nx - Math.cos(nang) * to, t1y = ny - Math.sin(nang) * to;
    var a0x = Math.sin(oa), a0y = -Math.cos(oa), a1x = Math.sin(nang), a1y = -Math.cos(nang);
    if (carve) {
      var mv = Math.hypot(t1x - t0x, t1y - t0y);
      if (idealLim) sand.stamp(t0x, t0y, a0x, a0y, t1x, t1y, a1x, a1y, 1, idealLim, null);
      else {
        var o = rakeOpts(t1x, t1y);
        sand.stamp(t0x, t0y, a0x, a0y, t1x, t1y, a1x, a1y, guidance(t1x, t1y, a1x, a1y), 1e9, o);
        if (mv > 0.3) rakeFX(o, t1x, t1y, a1x, a1y, (t1x - t0x) / mv, (t1y - t0y) / mv, mv);
      }
      if (mv > 0.25) sand.push(t1x, t1y, a1x, a1y, (t1x - t0x) / mv, (t1y - t0y) / mv, Math.min(0.45, mv * 0.06));
      dragLeaves(t0x, t0y, a0x, a0y, Math.cos(oa), Math.sin(oa), t1x, t1y, a1x, a1y, Math.cos(nang), Math.sin(nang));
      rake.dist += mv;
      S.strokeAlong += mv;
    }
    rake.x = nx; rake.y = ny; rake.ang = nang;
  }

  // 引いたときの手ごたえ：速すぎると砂が飛ぶ／ゆっくりだと筋がきらり
  function rakeFX(o, tx, ty, ax, ay, dx, dy, mv) {
    var hw = RK.W * 0.5, i;
    if (o.m > 0.04) {
      var dryF = 1 - U.smooth(0.2, 0.55, o.wet);
      var n = Math.min(16, Math.floor(o.m * mv * 0.55 * dryF + Math.random()));
      var sp = S.vf;
      for (i = 0; i < n; i++) {
        var u = (Math.random() * 2 - 1) * hw;
        var lat = (Math.random() - 0.5) * L.S * 0.5;
        spawnGrain(tx + ax * u, ty + ay * u,
          dx * sp * (0.25 + Math.random() * 0.25) + ax * lat, dy * sp * (0.25 + Math.random() * 0.25) + ay * lat,
          L.S * (0.18 + Math.random() * 0.4), true);
      }
      // 両わきにこぼれた小山（濡れているとかたまりになる）
      var nb = Math.floor(o.m * mv * 0.06 + Math.random() * o.m * 1.2);
      for (i = 0; i < nb; i++) {
        var side = Math.random() < 0.5 ? -1 : 1, uu = side * hw * (0.85 + Math.random() * 0.35);
        if (Math.random() < 0.4) uu = (Math.random() * 2 - 1) * hw;   // 筋の中にもこぼれる
        var wetClump = o.wet > 0.4;
        sand.grain(tx + ax * uu + dx * RK.W * 0.12, ty + ay * uu + dy * RK.W * 0.12, L.S * (wetClump ? 0.013 : 0.009) * (0.7 + Math.random() * 0.6), wetClump ? 1.5 : 1.1);
      }
      S.messLvl = Math.max(S.messLvl, o.m * dryF + o.m * 0.3);
      rake.shake = Math.max(rake.shake, o.m);
      if (n > 0) markFound('spray', tx, ty);
    }
    if (o.qual === 3) {
      S.neatLen += mv; S.neatTotal += mv;
      if (S.neatLen > L.S * 0.2) {
        S.neatLen = 0;
        AU.chime(NOTES[S.neatNote % NOTES.length], 0.032);
        S.neatNote++;
        for (i = 0; i < 3; i++) { var u2 = (Math.random() * 2 - 1) * hw; spawnTwinkle(tx + ax * u2 - dx * 6, ty + ay * u2 - dy * 6, 0.7); }
      }
      if (S.neatTotal > L.S * 0.8) markFound('neat', tx, ty);
    } else S.neatLen = 0;
    if (o.wet > 0.3) { S.wetLen += mv; if (S.wetLen > L.S * 0.35) markFound('wet', tx, ty); }
  }

  function dragTo(px, py) {
    var dx = px - rake.x, dy = py - rake.y, d = Math.hypot(dx, dy);
    if (d < 1e-3) return;
    var nx = px - dx / d * rake.rod, ny = py - dy / d * rake.rod;
    var c = constrain(nx, ny);
    if (pushAmt > RK.W * 0.03) contact(c[0], c[1]);
    var nang = Math.atan2(py - c[1], px - c[0]);
    moveRake(c[0], c[1], nang, rake.lift < 0.25, false);
  }

  function dragLeaves(t0x, t0y, a0x, a0y, r0x, r0y, t1x, t1y, a1x, a1y, r1x, r1y) {
    var hw = RK.W * 0.53;
    for (var i = 0; i < leaves.length; i++) {
      var l = leaves[i];
      if (l.st !== 'ground') continue;
      var px = l.x - t0x, py = l.y - t0y;
      var u = px * a0x + py * a0y, v = px * r0x + py * r0y;
      if (Math.abs(u) < hw && v > -RK.W * 0.16 && v < RK.W * 0.09) {
        if (v < -RK.W * 0.03) v = -RK.W * 0.03 - (v + RK.W * 0.03) * 0.5;
        u *= 0.985;   // 葉は熊手のまんなかへ少しずつ寄る
        l.x = t1x + a1x * u + r1x * v; l.y = t1y + a1y * u + r1y * v;
        l.rot += (Math.random() - 0.5) * 0.04;
      }
    }
  }

  // ---------------- 岩にぶつける → こつん（強いと歯がぽろっと外れる） ----------------
  function contact(x, y) {
    var v = S.vf / L.S;
    if (S.T - S.lastHit < 0.8 || v < 0.95 || S.phase === 'trans') return;
    S.lastHit = S.T;
    var hard = v > 1.7;
    rake.wob = hard ? 1.3 : 0.6;
    AU.clack(hard);
    var dx = G.cx - x, dy = G.cy - y, d = Math.hypot(dx, dy) || 1;
    var px = x + dx / d * RK.W * 0.2, py = y + dy / d * RK.W * 0.2;
    for (var i = 0; i < (hard ? 8 : 4); i++) spawnDust(px + (Math.random() - 0.5) * 20, py + (Math.random() - 0.5) * 20, L.S * 0.015, -dx / d * L.S * 0.06, -dy / d * L.S * 0.06);
    if (hard && rake.missing < 0) dropTine();
  }
  function rakeVariant(j) {
    if (!RKv[j]) RKv[j] = F.buildRake(L, j).cv;
    return RKv[j];
  }
  function tinePos(j) {
    var to = tineOff() - RK.tl * 0.1, u = (j - 2.5) * RK.W / 6, a = rake.ang;
    return [rake.x + Math.sin(a) * u - Math.cos(a) * to, rake.y - Math.cos(a) * u - Math.sin(a) * to];
  }
  function dropTine() {
    var a = rake.ang, ax = Math.sin(a), ay = -Math.cos(a);
    var u = ((G.cx - rake.x) * ax + (G.cy - rake.y) * ay) / (RK.W / 6) + 2.5;
    var j = U.clamp(Math.round(u), 0, 5);
    rake.missing = j; rakeVariant(j);
    var p = tinePos(j);
    var dx = p[0] - G.cx, dy = p[1] - G.cy, d = Math.hypot(dx, dy) || 1;
    var sp = L.S * (0.3 + Math.random() * 0.15);
    tine = { x: p[0], y: p[1], z: 4, vx: dx / d * sp + (Math.random() - 0.5) * L.S * 0.2, vy: dy / d * sp + (Math.random() - 0.5) * L.S * 0.2,
      vz: L.S * 0.55, rot: a - Math.PI / 2, vr: (Math.random() - 0.5) * 16, st: 'fly', t: 0, bounce: 0 };
    AU.pop();
    markFound('tine', p[0], p[1]);
  }
  function tineBack() {
    if (!tine || tine.st === 'back') return;
    tine.st = 'back'; tine.t = 0; tine.bx = tine.x; tine.by = tine.y; tine.br = tine.rot;
    AU.chime(1318.5, 0.04);
  }
  function updateTine(dt) {
    if (!tine) return;
    var t = tine;
    if (t.st === 'fly') {
      t.t += dt;
      t.x += t.vx * dt; t.y += t.vy * dt; t.vz -= L.S * 2.4 * dt; t.z += t.vz * dt; t.rot += t.vr * dt;
      t.x = U.clamp(t.x, 12, L.gW - 12); t.y = U.clamp(t.y, 12, L.gH - 14);
      if (t.z <= 0) {
        t.z = 0;
        if (t.bounce < 2 && t.vz < -L.S * 0.12) {
          t.vz = -t.vz * 0.35; t.vx *= 0.45; t.vy *= 0.45; t.vr *= 0.5; t.bounce++;
          AU.clack(false);
        } else {
          t.st = 'ground'; t.vx = 0; t.vy = 0; t.t = 0;
          var p = G.phiAt(t.x, t.y);
          if (p < 10) { var dx = t.x - G.cx, dy = t.y - G.cy, d = Math.hypot(dx, dy) || 1; t.x += dx / d * (10 - p); t.y += dy / d * (10 - p); }
          sand.grain(t.x, t.y, RK.tl * 0.6, -0.5);
        }
      }
    } else if (t.st === 'ground') {
      t.t += dt;
    } else if (t.st === 'back') {
      t.t += dt;
      var u = U.easeInOut(Math.min(1, t.t / 0.5));
      var q = tinePos(rake.missing >= 0 ? rake.missing : 0);
      t.x = U.lerp(t.bx, q[0], u); t.y = U.lerp(t.by, q[1], u);
      t.z = Math.sin(Math.PI * u) * L.S * 0.08;
      t.rot = U.angLerp(t.br, rake.ang - Math.PI / 2, u);
      if (t.t >= 0.5) {
        rake.missing = -1; tine = null; AU.snap();
        for (var i = 0; i < 6; i++) spawnTwinkle(q[0] + (Math.random() - 0.5) * RK.W * 0.6, q[1] + (Math.random() - 0.5) * 20, 0.8);
      }
    }
  }

  // ---------------- つぶ・けむり・きらり ----------------
  function spawnGrain(x, y, vx, vy, vz, land) {
    if (parts.length > 380) return;
    parts.push({ k: 0, x: x, y: y, z: 1, vx: vx, vy: vy, vz: vz, s: 0.8 + Math.random() * 1.2, c: (Math.random() * 3) | 0, land: land, t: 0 });
  }
  function spawnDust(x, y, r, vx, vy) {
    if (parts.length > 400) return;
    parts.push({ k: 1, x: x, y: y, r: r, vx: vx || 0, vy: vy || 0, t: 0, life: 0.7 + Math.random() * 0.4 });
  }
  function spawnTwinkle(x, y, life) {
    if (parts.length > 400) return;
    parts.push({ k: 2, x: x, y: y, t: 0, life: life || 0.7, s: 0.7 + Math.random() * 0.6 });
  }
  function updateParts(dt) {
    var g = L.S * 2.4;
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.t += dt;
      if (p.k === 0) {
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vz -= g * dt; p.z += p.vz * dt;
        var dmp = Math.exp(-dt * 1.2); p.vx *= dmp; p.vy *= dmp;
        if (p.z <= 0) {
          if (p.land && Math.random() < 0.55 && p.y < L.gH - 3 && p.x > 2 && p.x < L.gW - 2 && G.phiAt(p.x, p.y) > 2) {
            sand.grain(p.x, p.y, L.S * (0.005 + Math.random() * 0.005), 0.7 + Math.random() * 0.6);
          }
          parts.splice(i, 1);
        }
      } else {
        p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt;
        if (p.t > p.life) parts.splice(i, 1);
      }
    }
  }

  // ---------------- 足あと（砂をとんとん） ----------------
  function makeFoot(x, y) {
    var f = S.foot, now = S.T, len = L.S * 0.05;
    var dtp = now - f.t, dd = Math.hypot(x - f.x, y - f.y);
    var a, px, py;
    if (f.n > 0 && dtp < 0.4 && dd < len * 1.1 && !f.jumped) {
      // すばやく2回とんとん → 両足でぴょん
      a = f.ang; px = -Math.sin(a); py = Math.cos(a);
      var side2 = -f.side;
      sand.footprint(f.fx + px * side2 * len * 0.5, f.fy + py * side2 * len * 0.5, a, side2, 1, len);
      f.jumped = true; f.t = now;
      AU.step(true);
      for (var i = 0; i < 6; i++) spawnDust(f.x + (Math.random() - 0.5) * len, f.y + (Math.random() - 0.5) * len, len * 0.35);
      markFound('jump', f.x, f.y);
      return;
    }
    var ang;
    if (f.n > 0 && dtp < 4 && dd > len * 0.5 && dd < L.S * 0.45) ang = Math.atan2(y - f.y, x - f.x);
    else ang = -Math.PI / 2 + (Math.random() - 0.5) * 0.5;
    var run = f.n > 0 && dtp < 0.5 && dd >= len * 1.1;
    var side = -f.side;
    px = -Math.sin(ang); py = Math.cos(ang);
    var fx = x + px * side * len * 0.24, fy = y + py * side * len * 0.24;
    sand.footprint(fx, fy, ang, side, run ? 1 : 0, len);
    if (run) {
      // 走ると、つま先で砂がはねる
      for (var j = 0; j < 7; j++) {
        spawnGrain(fx + Math.cos(ang) * len * 0.45, fy + Math.sin(ang) * len * 0.45,
          Math.cos(ang) * L.S * (0.2 + Math.random() * 0.3) + (Math.random() - 0.5) * L.S * 0.2,
          Math.sin(ang) * L.S * (0.2 + Math.random() * 0.3) + (Math.random() - 0.5) * L.S * 0.2, L.S * (0.15 + Math.random() * 0.2), true);
      }
    }
    AU.step(run);
    S.foot = { x: x, y: y, t: now, side: side, n: f.n + 1, ang: ang, fx: fx, fy: fy, jumped: false };
    S.footTotal++;
    if (S.foot.n >= 3) markFound('foot', x, y);
  }

  function sandTap(x, y) {
    if (y > L.gH - 6 || x < 2 || x > L.gW - 2) return;
    if (G.phiAt(x, y) < 4) return;
    if (popLeafPile(x, y)) return;
    makeFoot(x, y);
  }

  // ---------------- 岩をとんとん（3回で庭が整いはじめる） ----------------
  function rockTap() {
    var now = S.T;
    if (now - S.lastRockTap > 1.4) S.rockTaps = 0;
    S.rockTaps++; S.lastRockTap = now;
    var r0 = G.rocks[0];
    AU.chime(NOTES[(S.rockTaps - 1) % NOTES.length] * 0.5, 0.11);
    ripples.push({ x: r0.x, y: r0.y, t: 0, big: 1 + S.rockTaps * 0.35 });
    if (fly && fly.st === 'rest') flyAway();
    if (S.rockTaps >= 3) {
      if ((S.phase === 'play' && S.T > 8) || S.phase === 'calm') { S.rockTaps = 0; S.want = true; }
    }
  }

  // ---------------- 雨（雲が来て、模様がにじんで消えていく） ----------------
  function rainActive() { return rain.st === 'come' || rain.st === 'rain'; }
  function rainIdle() { return rain.st === 'none' || rain.st === 'scatter' || (rain.st === 'go' && rain.I < 0.3); }
  function startRain() {
    var rnd = Math.random;
    rain.st = 'come'; rain.t = 0; rain.I = 0; rain.a = 0; rain.taps = []; rain.burst = 0; rain.wob = 0; rain.acc = 0;
    rain.R = L.S * 0.3;
    // 遊んでいたあたりに来る
    rain.tx = U.clamp(rake.x + (rnd() - 0.5) * L.S * 0.3, L.gW * 0.28, L.gW * 0.72);
    rain.ty = U.clamp(rake.y - L.S * 0.1 + (rnd() - 0.5) * L.S * 0.2, L.gH * 0.3, L.gH * 0.7);
    rain.x0 = -L.S * 0.45; rain.y0 = rain.ty - L.S * 0.25;
    rain.x = rain.x0; rain.y = rain.y0;
    rain.dur = 8 + rnd() * 3;
    rain.puffs = [];
    for (var i = 0; i < 11; i++) {
      var pa = i / 11 * 6.28 + rnd() * 0.3, pr = i === 0 ? 0 : 0.35 + rnd() * 0.3;
      rain.puffs.push({ x: Math.cos(pa) * pr * 1.25, y: Math.sin(pa) * pr * 0.7, r: (i === 0 ? 0.5 : 0.26 + rnd() * 0.18), ph: rnd() * 6.28, vx: 0, vy: 0 });
    }
    makeCloudSprite();
    S.rainN++;
  }
  function endRain() {
    rain.st = 'none'; rain.I = 0; rain.a = 0;
    S.afterRain = S.T;
    S.nextRainC = S.calmT + 45 + Math.random() * 40;
  }
  function cloudHit(x, y) {
    if (!rainActive() || rain.a < 0.4) return false;
    return Math.hypot((x - rain.x) / 1.25, (y - rain.y) / 0.85) < rain.R * 0.95;
  }
  function cloudTap(x, y) {
    var now = S.T;
    rain.taps = rain.taps.filter(function (t) { return now - t < 1.8; });
    rain.taps.push(now);
    rain.wob = 1; rain.burst = Math.min(1.6, rain.burst + 0.7);
    AU.boing(rain.taps.length);
    if (rain.taps.length >= 5) scatterCloud(x, y);
  }
  // すばやく5回つつくと、雲がちぎれて虹が出る
  function scatterCloud(x, y) {
    rain.st = 'scatter'; rain.t = 0;
    for (var i = 0; i < rain.puffs.length; i++) {
      var p = rain.puffs[i], d = Math.hypot(p.x, p.y) || 0.3;
      p.vx = p.x / d * (1.2 + Math.random()); p.vy = p.y / d * (1.2 + Math.random()) - 0.3;
    }
    AU.whoosh();
    rainbow.t = 0;
    markFound('rainbow', x, y);
  }
  function updateRain(dt) {
    if (rainbow.t >= 0) {
      rainbow.t += dt;
      rainbow.a = U.smooth(0.6, 2.4, rainbow.t) * (1 - U.smooth(10, 14, rainbow.t));
      if (rainbow.t > 14) { rainbow.t = -1; rainbow.a = 0; }
    }
    if (rain.st === 'none') { AU.rain(0); return; }
    rain.t += dt; rain.wob = Math.max(0, rain.wob - dt * 2.5); rain.burst = Math.max(0, rain.burst - dt * 0.8);
    if (rain.st === 'come') {
      var u = U.easeInOut(rain.t / 3.0);
      rain.x = U.lerp(rain.x0, rain.tx, u); rain.y = U.lerp(rain.y0, rain.ty, u);
      rain.a = U.smooth(0, 1.2, rain.t);
      rain.I = U.smooth(1.6, 3.0, rain.t);
      if (rain.t >= 3) { rain.st = 'rain'; rain.t = 0; markFound('rain', rain.x, rain.y); }
    } else if (rain.st === 'rain') {
      rain.x = rain.tx + Math.sin(rain.t * 0.3) * L.S * 0.06 + rain.t * L.S * 0.006;
      rain.y = rain.ty + Math.sin(rain.t * 0.23) * L.S * 0.04;
      rain.I = 1; rain.a = 1;
      if (rain.t >= rain.dur) { rain.st = 'go'; rain.t = 0; rain.gx0 = rain.x; rain.gy0 = rain.y; }
    } else if (rain.st === 'go') {
      var u2 = U.easeInOut(rain.t / 3.2);
      rain.x = U.lerp(rain.gx0, L.W + L.S * 0.6, u2); rain.y = U.lerp(rain.gy0, rain.gy0 - L.S * 0.15, u2);
      rain.I = 1 - U.smooth(0, 1.4, rain.t);
      rain.a = 1 - U.smooth(1.8, 3.2, rain.t);
      if (rain.t >= 3.2) endRain();
    } else if (rain.st === 'scatter') {
      for (var i = 0; i < rain.puffs.length; i++) { var p = rain.puffs[i]; p.x += p.vx * dt; p.y += p.vy * dt; p.r *= Math.exp(-dt * 0.5); }
      rain.I = 1 - U.smooth(0, 0.7, rain.t);
      rain.a = 1 - U.smooth(0.4, 2.0, rain.t);
      if (rain.t > 2.2) endRain();
    }
    var I = rain.I * (1 + rain.burst * 1.5);
    AU.rain(Math.min(1.4, I));
    if (I > 0.01) {
      rain.acc += dt * I * 700;
      var n = Math.min(45, Math.floor(rain.acc)); rain.acc -= n;
      var str = 0.8 + rain.burst * 0.5;
      for (var j = 0; j < n; j++) {
        var a = Math.random() * 6.28, rr = Math.sqrt(Math.random()) * rain.R * 0.95;
        var x = rain.x + Math.cos(a) * rr * 1.25, y = rain.y + Math.sin(a) * rr * 0.85;
        if (x < 0 || y < 0 || x > L.gW || y > L.gH) continue;
        if (G.phiAt(x, y) > 0) sand.rainDrop(x, y, str);
        if (splashes.length < 90 && Math.random() < 0.3) splashes.push({ x: x, y: y, t: 0 });
      }
    }
  }

  // ---------------- 赤とんぼ（大成功のとき、岩にとまりにくる） ----------------
  function spawnFly() {
    var r0 = G.rocks[0], fromL = Math.random() < 0.5;
    fly = { st: 'in', t: 0, sx: fromL ? -40 : L.W + 40, sy: L.gH * (0.1 + Math.random() * 0.3), tx: r0.x + r0.R * 0.05, ty: r0.y - r0.R * 0.12,
      x: 0, y: 0, z: 1, ang: 0, flap: 0, rest: 0 };
    fly.x = fly.sx; fly.y = fly.sy;
  }
  function flyAway() {
    if (!fly || fly.st === 'off') return;
    fly.st = 'off'; fly.t = 0; fly.sx = fly.x; fly.sy = fly.y;
    var a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
    fly.tx = fly.x + Math.cos(a) * L.S * 1.4; fly.ty = fly.y + Math.sin(a) * L.S * 1.4;
    AU.bird();
    if (S.grade === 'great') S.flyBack = S.T + 12 + Math.random() * 8;
  }
  function updateFly(dt) {
    if (!fly) { if (S.flyBack > 0 && S.T > S.flyBack && S.phase === 'calm' && S.grade === 'great') { S.flyBack = -1; spawnFly(); } return; }
    var f = fly;
    f.flap += dt * 55;
    if (f.st === 'in' || f.st === 'off') {
      f.t += dt / (f.st === 'in' ? 4 : 2.2);
      var u = Math.min(1, f.t), e = f.st === 'in' ? U.easeInOut(u) : u * u;
      var px = f.x, py = f.y;
      var wob = Math.sin(u * 9) * L.S * 0.05 * (1 - u);
      f.x = U.lerp(f.sx, f.tx, e) + wob; f.y = U.lerp(f.sy, f.ty, e) + Math.cos(u * 7) * L.S * 0.03 * (1 - u);
      if (Math.hypot(f.x - px, f.y - py) > 0.2) f.ang = U.angLerp(f.ang, Math.atan2(f.y - py, f.x - px), 0.2);
      f.z = f.st === 'in' ? 1 - e * 0.85 : 0.15 + e;
      if (u >= 1) { if (f.st === 'in') { f.st = 'rest'; f.t = 0; } else fly = null; }
    } else if (f.st === 'rest') {
      f.t += dt;
      f.z = 0.15;
      if (S.mode === 'rake' && Math.hypot(rake.x - f.x, rake.y - f.y) < RK.W * 0.9) flyAway();
    }
  }

  // ---------------- 入力 ----------------
  function toXY(e) {
    var r = cv.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  function restartPos() { return [L.W - L.bandH * 0.85, L.gH + L.bandH * 0.64]; }

  function iconLayout() {
    var n = FX.KEYS.length, r = Math.max(8, Math.min(L.bandH * 0.17, 15));
    var x0 = L.W * 0.25, x1 = L.W * 0.76, sp = Math.min(r * 3, (x1 - x0) / (n - 1));
    return { r: r, sp: sp, x0: (x0 + x1) / 2 - sp * (n - 1) / 2, y: L.gH + L.bandH * 0.715 };
  }
  function iconAt(x, y) {
    var IL = iconLayout();
    for (var i = 0; i < FX.KEYS.length; i++) if (Math.hypot(x - (IL.x0 + i * IL.sp), y - IL.y) < IL.r * 1.3) return FX.KEYS[i];
    return null;
  }

  function onDown(x, y, isGhost, ts) {
    if (!isGhost) {
      S.lastInput = S.T;
      if (S.ghost) { S.ghost = null; }
      if (S.restartA > 0.6 && S.restarting < 0) {
        var rp = restartPos();
        if (Math.hypot(x - rp[0], y - rp[1]) < Math.max(44, L.bandH * 0.6)) { S.ignore = true; S.restarting = 0; AU.chime(440, 0.08); return; }
      }
      if (S.phase === 'trans' || S.restarting >= 0) { S.ignore = true; ripples.push({ x: x, y: y, t: 0 }); return; }
      if (S.firstTouch < 0) S.firstTouch = S.T;
      S.ignore = false; S.vf = 0;
      S.lastTs = ts || 0; S.spx = x; S.spy = y;
      // 触った場所で、することが変わる
      if (tine && tine.st === 'ground' && Math.hypot(x - tine.x, y - tine.y) < Math.max(36, L.S * 0.055)) { tineBack(); S.ignore = true; return; }
      var st = stoneAt(x, y);
      if (st) { S.hand.x = x; S.hand.y = y; grabStone(st, x, y); return; }
      if (fly && fly.st === 'rest' && Math.hypot(x - fly.x, y - fly.y) < L.S * 0.06) { flyAway(); S.ignore = true; return; }
      if (cloudHit(x, y)) { cloudTap(x, y); S.ignore = true; return; }
      if (y < L.gH && G.phiAt(x, y) < 0) { rockTap(); S.ignore = true; return; }
      if (y >= L.gH) {
        var ic = iconAt(x, y);
        if (ic) { if (found[ic]) { pops[ic] = 0.001; AU.chime(1318.5, 0.04); } S.ignore = true; return; }
      }
      S.hold = true; S.hand.x = x; S.hand.y = y;
      // 熊手の柄の近くならすぐ引く。それ以外は「とん（足あと）」か「引く」かを少し待って決める
      var gx = rake.x + Math.cos(rake.ang) * rake.rod, gy = rake.y + Math.sin(rake.ang) * rake.rod;
      if (Math.hypot(x - gx, y - gy) < rake.rod * 0.6 && !rake.fly) { beginRake(x, y); return; }
      S.mode = 'press'; S.press = { x: x, y: y, t: S.T };
      return;
    }
    S.ignore = false; S.hold = true;
    S.hand.x = x; S.hand.y = y;
    beginRake(x, y);
  }
  function beginRake(x, y) {
    S.mode = 'rake'; S.press = null;
    S.strokeSeed = (S.strokeSeed * 48271 + 7) % 2147483647; S.strokeAlong = 0; S.neatNote = 0; S.neatLen = 0;
    var gx = rake.x + Math.cos(rake.ang) * rake.rod, gy = rake.y + Math.sin(rake.ang) * rake.rod;
    if (Math.hypot(x - gx, y - gy) < rake.rod * 0.6 && !rake.fly) {
      S.grab.x = x - gx; S.grab.y = y - gy;
    } else {
      rake.fly = true; rake.flyT = 0; S.grab.x = 0; S.grab.y = 0;
    }
  }
  function onMove(x, y, ts) {
    if (S.ignore || !S.hold) return;
    // 指の速さ（なめらかにした値）
    if (ts !== undefined) {
      if (S.lastTs <= 0) { S.lastTs = ts; S.spx = x; S.spy = y; }
      else {
        var dts = (ts - S.lastTs) / 1000;
        if (dts >= 0.008) {
          var inst = Math.hypot(x - S.spx, y - S.spy) / dts;
          S.vf += (inst - S.vf) * (1 - Math.exp(-dts / 0.07));
          S.lastTs = ts; S.spx = x; S.spy = y; S.moved = true;
        }
      }
    }
    S.hand.x = x; S.hand.y = y;
    if (S.mode === 'stone') { S.held.tx = x + S.held.gx; S.held.ty = y + S.held.gy; return; }
    if (S.mode === 'press') {
      if (Math.hypot(x - S.press.x, y - S.press.y) > 14) beginRake(x, y); else return;
    }
    if (S.mode === 'rake' && !rake.fly) dragTo(x - S.grab.x, y - S.grab.y);
  }
  function onUp() {
    if (S.mode === 'stone') dropStone();
    else if (S.mode === 'press' && !S.ignore && S.press) sandTap(S.press.x, S.press.y);
    S.mode = 'none'; S.press = null; S.hold = false; S.ignore = false; S.lastTs = 0;
  }

  cv.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    AU.unlock();
    if (S.pid !== null) return;
    S.pid = e.pointerId;
    try { cv.setPointerCapture(e.pointerId); } catch (er) { /* なし */ }
    var p = toXY(e);
    onDown(p[0], p[1], false, e.timeStamp);
  }, { passive: false });
  cv.addEventListener('pointermove', function (e) {
    if (e.pointerId !== S.pid) return;
    e.preventDefault();
    var ti = performance.now();
    var list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    if (list && list.length) {
      for (var i = 0; i < list.length; i++) { var q = toXY(list[i]); onMove(q[0], q[1], list[i].timeStamp || e.timeStamp); }
    } else { var p = toXY(e); onMove(p[0], p[1], e.timeStamp); }
    S.lastInput = S.T;
    stats.inpAcc += performance.now() - ti;
  }, { passive: false });
  function up(e) {
    if (e.pointerId !== S.pid) return;
    S.pid = null; AU.unlock(); onUp();
  }
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  document.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  // ---------------- 見本の指（はじめに触らないとき） ----------------
  function startGhost() {
    var th = -2.25;
    var p0x = rake.x + Math.cos(th) * rake.rod, p0y = rake.y + Math.sin(th) * rake.rod;
    S.ghost = { t: 0, x0: p0x, y0: p0y, th: th, down: false, x: p0x, y: p0y, a: 0 };
  }
  function updateGhost(dt) {
    var g = S.ghost; g.t += dt;
    var t = g.t;
    g.a = U.smooth(0, 0.35, t) * (1 - U.smooth(3.3, 3.7, t));
    if (t > 0.45 && !g.down) { g.down = true; onDown(g.x0, g.y0, true); }
    if (t > 1.05 && t < 3.2) {
      var e = U.easeSine((t - 1.05) / 2.15);
      var dist = L.S * 0.34 * e;
      var nx = g.x0 + Math.cos(g.th + 0.375 * e) * dist, ny = g.y0 + Math.sin(g.th + 0.375 * e) * dist;
      S.vf = Math.hypot(nx - g.x, ny - g.y) / Math.max(dt, 1e-3);
      g.x = nx; g.y = ny;
      S.hand.x = g.x; S.hand.y = g.y;
      if (!rake.fly) dragTo(g.x - S.grab.x, g.y - S.grab.y);
    }
    if (t >= 3.2 && S.hold) { S.hold = false; S.mode = 'none'; }
    if (t > 3.8) { S.ghost = null; S.nextGhost = S.T + 6.5; }
  }

  // ---------------- 場面：転機（輪を刻む → 置き石の輪 → 整う波） ----------------
  function ringTangent(th) {
    var a = G.ringPoint(th - 0.01, G.Wz / 2), b = G.ringPoint(th + 0.01, G.Wz / 2);
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  // 出来を見て、大成功／ふつう／いまいち を決める
  function judge() {
    var tl = sand.tally();
    var grade = 'normal';
    if (S.firstTouch < 0) grade = 'normal';   // 見本の指だけのときは「ふつう」
    else if (tl.cov >= 0.06 && tl.messy < 0.12 && tl.neat >= 0.45) grade = 'great';
    else if (tl.messyAbs >= 0.02 && tl.messy >= 0.3) grade = 'poor';
    S.tally = tl; S.grade = grade;
    return grade;
  }
  function startTrans() {
    if (S.mode === 'stone') dropStone();
    S.phase = 'trans'; S.phaseT = 0; S.pending = -1; S.want = false; S.afterRain = -1; S.stoneDirty = false;
    if (S.hold) S.ignore = true;
    S.hold = false; S.mode = 'none'; S.press = null; rake.fly = false; S.ghost = null;
    var grade = judge();
    if (grade === 'poor') sand.keepResidual(0.6); else sand.res = null;
    if (tine) tineBack();
    if (fly) flyAway();
    S.flyBack = -1;
    var th0 = -Math.PI / 2 - 0.35;
    var p = G.ringPoint(th0, G.Wz / 2);
    var ring2 = [];
    for (var i = 0; i < stones.length; i++) if (stones[i].st === 'sand') ring2.push(stones[i]);
    S.trans = { stage: 'gather', t: 0, sx: rake.x, sy: rake.y, sa: rake.ang, ex: p[0], ey: p[1], ea: ringTangent(th0), th0: th0, seg: 0, front: G.Wz, frontA: 0,
      stones: ring2, si: 0 };
    AU.chime(587.3, 0.06);
  }
  function stoneRingR(s) { return s.r * 1.08 + G.s * 1.9; }
  function startWave(tr) {
    tr.stage = 'wave'; tr.t = 0; tr.front = G.Wz + G.s * 0.1;
    tr.rx0 = rake.x; tr.ry0 = rake.y; tr.ra0 = rake.ang;
    if (S.grade === 'poor') {
      for (var n = 0; n < 3; n++) AU.chime([440, 523.3, 587.3][n], 0.06, n * 0.4);
    } else {
      AU.swell();
      if (S.grade === 'great') for (var m = 0; m < 5; m++) AU.chime([1174.7, 1318.5, 1568, 1760, 2349.3][m], 0.04, 1.6 + m * 0.16);
    }
    for (var i = 0; i < leaves.length; i++) {
      var l = leaves[i];
      if (l.st !== 'ground' || l.y > L.gH - 2) continue;
      var dx = l.x - G.cx, dy = l.y - G.cy, d = Math.hypot(dx, dy) || 1;
      l.st = 'blow'; l.t = -(d / (L.S * 1.1)) * 1.2;
      l.vx = dx / d * L.S * (0.22 + Math.random() * 0.12); l.vy = dy / d * L.S * (0.22 + Math.random() * 0.12) - L.S * 0.05;
      l.vr = (Math.random() - 0.5) * 6;
    }
  }
  function updateTrans(dt) {
    var tr = S.trans; tr.t += dt;
    if (tr.stage === 'gather') {
      var D = 1.15, u = U.easeInOut(tr.t / D);
      moveRake(U.lerp(tr.sx, tr.ex, u), U.lerp(tr.sy, tr.ey, u), U.angLerp(tr.sa, tr.ea, u), false);
      rake.lift = Math.sin(Math.PI * Math.min(1, tr.t / D));
      if (tr.t >= D) { tr.stage = 'ring'; tr.t = 0; rake.lift = 0; }
    } else if (tr.stage === 'ring') {
      var D2 = 6.0, u2 = Math.min(1, tr.t / D2);
      var e = U.easeSine(u2);
      var th = tr.th0 + (Math.PI * 2 + 0.5) * e;
      var p = G.ringPoint(th, G.Wz / 2);
      moveRake(p[0], p[1], ringTangent(th), true, G.Wz + G.s * 0.45);
      var seg = Math.floor((th - tr.th0) / (Math.PI * 2 / 6));
      if (seg > tr.seg && seg <= 6) { tr.seg = seg; AU.chime(NOTES[seg - 1], 0.08); }
      if (u2 >= 1) {
        if (tr.stones.length) { tr.stage = 'hop'; tr.t = 0; tr.si = 0; tr.hx = rake.x; tr.hy = rake.y; tr.ha = rake.ang; }
        else startWave(tr);
      }
    } else if (tr.stage === 'hop') {
      // 置き石へ熊手が飛んでいく
      var s = tr.stones[tr.si], R0 = stoneRingR(s), D4 = 0.75, u4 = U.easeInOut(tr.t / D4);
      var tx = s.x + Math.cos(-Math.PI / 2) * R0, ty = s.y + Math.sin(-Math.PI / 2) * R0;
      moveRake(U.lerp(tr.hx, tx, u4), U.lerp(tr.hy, ty, u4), U.angLerp(tr.ha, 0, u4), false);
      rake.lift = Math.sin(Math.PI * Math.min(1, tr.t / D4));
      if (tr.t >= D4) { tr.stage = 'circ'; tr.t = 0; rake.lift = 0; tr.seg2 = 0; }
    } else if (tr.stage === 'circ') {
      var s2 = tr.stones[tr.si], R2 = stoneRingR(s2), D5 = 2.1, u5 = Math.min(1, tr.t / D5);
      var th2 = -Math.PI / 2 + (Math.PI * 2 + 0.4) * U.easeSine(u5);
      moveRake(s2.x + Math.cos(th2) * R2, s2.y + Math.sin(th2) * R2, th2 + Math.PI / 2, true, 1e9);
      var sg = Math.floor(u5 * 4);
      if (sg > tr.seg2 && sg <= 4) { tr.seg2 = sg; AU.chime(NOTES[(sg + tr.si * 2) % 6] * 2, 0.05); }
      if (u5 >= 1) {
        tr.si++;
        if (tr.si < tr.stones.length) { tr.stage = 'hop'; tr.t = 0; tr.hx = rake.x; tr.hy = rake.y; tr.ha = rake.ang; }
        else startWave(tr);
      }
    } else if (tr.stage === 'wave') {
      var D3 = 4.8, u3 = Math.min(1, tr.t / D3);
      var f = G.Wz + (sand.maxPhi + G.s * 3 - G.Wz) * (1 - Math.pow(1 - u3, 1.7));
      sand.wave(tr.front, f, G.s * 2.4);
      tr.front = f;
      tr.frontA = 1 - U.smooth(0.6, 1, u3);
      var u6 = U.easeInOut(Math.min(1, tr.t / 2.0));
      moveRake(U.lerp(tr.rx0, REST.x, u6), U.lerp(tr.ry0, REST.y, u6), U.angLerp(tr.ra0, REST.ang, u6), false);
      rake.lift = Math.sin(Math.PI * Math.min(1, tr.t / 2.0)) * 0.9;
      if (tr.t >= D3 + 0.2) startCalm();
    }
  }

  function startCalm() {
    S.phase = 'calm'; S.phaseT = 0; S.calmT = 0; S.trans = null;
    sand.resetRaked(); sand.afterSettle(); rake.lift = 0;
    S.nextLeaf = 5; S.nextKnock = 3.5; S.nextBird = 7;
    S.nextRainC = 35 + Math.random() * 35;
    S.glintBoost = S.grade === 'great' ? 1 : 0;
    var r0 = G.rocks[0];
    if (S.grade === 'great') { spawnFly(); markFound('great', r0.x, r0.y); }
    else if (S.grade === 'poor') markFound('poor', r0.x, r0.y + r0.R * 1.4);
  }

  function doRestartNow() {
    seed = (seed * 16807 + 11) % 2147483647;
    S.phase = 'play'; S.T = 0; S.phaseT = 0; S.firstTouch = -1; S.pending = -1; S.trans = null;
    S.calmT = 0; S.restartA = 0; S.ghost = null; S.nextGhost = 2.2; S.hold = false;
    S.light = copyLight(LIGHT0); S.lightU = 0; S.lightT = 0;
    sand.genMessy(seed + 17); initLeaves();
    resetPlayThings();
    rake.x = REST.x; rake.y = REST.y; rake.ang = REST.ang; rake.lift = 0; rake.fly = false;
    applyLightFull();
  }

  // ---------------- 更新 ----------------
  function update(dt) {
    S.T += dt; S.phaseT += dt;
    if (S.restarting >= 0) {
      S.restarting += dt;
      S.fade = Math.min(1, S.restarting / 0.7);
      if (S.restarting >= 0.75) { S.restarting = -1; doRestartNow(); S.fade = 1; }
    } else if (S.fade > 0) S.fade = Math.max(0, S.fade - dt / 1.4);

    if (!S.moved) S.vf *= Math.exp(-dt * 8);
    S.moved = false;
    // 長めに押さえたら熊手を呼ぶ（とんと離せば足あと）
    if (S.mode === 'press' && S.T - S.press.t > 0.24) beginRake(S.hand.x, S.hand.y);

    // 熊手：遠くを触ったときは持ち上げて運ぶ
    if (rake.fly) {
      var px = S.hand.x, py = S.hand.y;
      var dx = px - rake.x, dy = py - rake.y, d = Math.hypot(dx, dy) || 1;
      var c = constrain(px - dx / d * rake.rod, py - dy / d * rake.rod);
      rake.flyT += dt;
      var f = 1 - Math.exp(-dt * 16);
      var tang = Math.atan2(dy, dx);
      var nang = U.angLerp(rake.ang, tang, f);
      var ex = c[0] - rake.x, ey = c[1] - rake.y;
      moveRake(rake.x + ex * f, rake.y + ey * f, nang, false);
      rake.lift = Math.min(1, rake.lift + dt * 8);
      // 近づいたら（または少し時間がたったら）その場で着地。指とのずれは grab で吸収してなめらかに
      if (Math.hypot(ex, ey) < rake.rod * 0.2 || rake.flyT > 0.32) {
        rake.fly = false;
        var gx = rake.x + Math.cos(rake.ang) * rake.rod, gy = rake.y + Math.sin(rake.ang) * rake.rod;
        S.grab.x = px - gx; S.grab.y = py - gy;
      }
    } else if (S.phase !== 'trans') {
      rake.lift = Math.max(0, rake.lift - dt * 5);
      if (S.hold && S.mode === 'rake' && (Math.abs(S.grab.x) > 0.3 || Math.abs(S.grab.y) > 0.3)) {
        var dec = Math.exp(-dt * 2.6);
        S.grab.x *= dec; S.grab.y *= dec;
        dragTo(S.hand.x - S.grab.x, S.hand.y - S.grab.y);
      }
    }
    var sp = rake.dist / Math.max(dt, 1e-3);
    rake.speed += (sp - rake.speed) * Math.min(1, dt * 12);
    rake.dist = 0;
    AU.rake(rake.speed);
    AU.grit(S.messLvl * Math.min(1, rake.speed / 500));
    S.messLvl *= Math.exp(-dt * 6);
    rake.wob = Math.max(0, rake.wob - dt * 1.6);
    rake.shake *= Math.exp(-dt * 5);

    if (S.phase === 'play') {
      if (S.firstTouch < 0 && !S.ghost && S.T > S.nextGhost) startGhost();
      if (S.ghost) updateGhost(dt);
      var cov = sand.rakedCount / sand.sandCount;
      // 雨（遊んだあとに来る。来ない庭もある）
      if (rain.st === 'none' && S.T > S.nextRain) {
        if (cov >= 0.012 || FORCE_RAIN >= 0) { S.nextRain = 1e9; startRain(); }
        else if (S.T > 24) S.nextRain = 1e9;
        else S.nextRain = S.T + 2;
      }
      if (S.pending < 0) {
        var since = S.firstTouch >= 0 ? S.T - S.firstTouch : -1;
        if (S.T >= 40 || (since >= 14 && (cov >= 0.22 || since >= 30))) S.pending = S.T;
      }
      if (S.pending >= 0 && rainIdle() && (!S.hold || S.T - S.pending > 2.5)) startTrans();
    } else if (S.phase === 'trans') {
      updateTrans(dt);
    } else if (S.phase === 'calm') {
      updateCalm(dt);
    }
    if (S.want && S.phase !== 'trans' && rainIdle() && !S.hold && S.restarting < 0) startTrans();
    sand.dry(dt, 24);
    updateRain(dt);
    updateStones(dt);
    updateTine(dt);
    updateFly(dt);
    updateParts(dt);
    updateLeaves(dt);
    for (var i = ripples.length - 1; i >= 0; i--) { ripples[i].t += dt; if (ripples[i].t > (ripples[i].big ? 2.2 : 1.6)) ripples.splice(i, 1); }
    for (var j = splashes.length - 1; j >= 0; j--) { splashes[j].t += dt; if (splashes[j].t > 0.5) splashes.splice(j, 1); }
    for (var k = orbs.length - 1; k >= 0; k--) {
      orbs[k].t += dt / 0.9;
      if (orbs[k].t >= 1) { pops[orbs[k].k] = 0.001; AU.found(); orbs.splice(k, 1); }
    }
    for (var key in pops) { if (pops[key] > 0) { pops[key] += dt / 0.6; if (pops[key] >= 1) pops[key] = 0; } }
  }

  function updateCalm(dt) {
    S.calmT += dt; S.lightT += dt;
    // 光がゆっくり移る（約150秒でひとめぐり）
    var u = 0.5 - 0.5 * Math.cos(Math.PI * 2 * S.lightT / 150);
    S.lightU = U.easeSine(u);
    if (S.lightU > 0.92) markFound('evening', L.W * 0.85, L.gH * 0.2);
    S.light = mixLight(LIGHT0, LIGHT1, S.lightU);
    sand.setLight(S.light);
    S.rowCursor = sand.refreshBand(S.rowCursor, Math.ceil(sand.gh / 14));
    island.relight(S.light, Math.ceil(island.sp.h / 16));
    rocks.relight(S.light, Math.ceil(rocks.sp.h / 16));
    S.shadowT += dt;
    if (S.shadowT > 0.3) { S.shadowT = 0; rocks.buildShadow(S.light); }
    canopy.recolT += dt;
    if (canopy.recolT > 1) {
      canopy.recolT = 0;
      var c = canopy.col, d = S.light.shade;
      if (Math.abs(c[0] - d[0]) + Math.abs(c[1] - d[1]) + Math.abs(c[2] - d[2]) > 3) recolorCanopy(d);
    }
    S.restartA = U.smooth(9, 11, S.calmT);
    if (S.calmT > S.nextLeaf) {
      S.nextLeaf = S.calmT + 9 + Math.random() * 7;
      var onSand = 0;
      for (var i = 0; i < leaves.length; i++) if (leaves[i].st === 'ground' && leaves[i].y < L.gH) onSand++;
      if (onSand < 4) {
        var l = newLeaf(L.gW * (0.1 + Math.random() * 0.8), L.gH * (0.1 + Math.random() * 0.75), L.S * 0.5, 'fall');
        l.vr = (Math.random() - 0.5) * 2.2;
        leaves.push(l);
      }
    }
    if (S.calmT > S.nextKnock) { S.nextKnock = S.calmT + 12 + Math.random() * 7; AU.knock(); }
    if (S.calmT > S.nextBird) { S.nextBird = S.calmT + 6 + Math.random() * 9; AU.bird(); }
    // ときどき雨が来る
    if (rain.st === 'none' && S.calmT > S.nextRainC && !S.hold) startRain();
    // 遊んで乱したら、しばらくしてまた整う（石を動かしたら、その石を中心に整いなおす）
    var idle = S.T - S.lastInput;
    if (!S.hold && rainIdle()) {
      if (sand.rakedCount / sand.sandCount > 0.06 && idle > 5) S.want = true;
      if (S.stoneDirty && idle > 2.5) S.want = true;
      if (S.afterRain > 0 && S.T - S.afterRain > 16 && idle > 10) S.want = true;
    }
  }

  function updateLeaves(dt) {
    for (var i = leaves.length - 1; i >= 0; i--) {
      var l = leaves[i];
      if (l.st === 'fall') {
        l.t += dt;
        l.z -= dt * L.S * 0.11;
        l.x += Math.sin(l.t * 1.6 + l.ph) * dt * L.S * 0.06 + l.vx * dt;
        l.y += Math.cos(l.t * 1.1 + l.ph) * dt * L.S * 0.015 + l.vy * dt;
        var dmp = Math.exp(-dt * 1.4); l.vx *= dmp; l.vy *= dmp;
        l.rot += l.vr * dt;
        if (l.z <= 0) { l.z = 0; l.st = 'ground'; l.vx = 0; l.vy = 0; l.x = U.clamp(l.x, 8, L.W - 8); l.y = U.clamp(l.y, 8, L.H - 8); }
      } else if (l.st === 'blow') {
        l.t += dt;
        if (l.t < 0) continue;
        var a = Math.min(1, l.t * 2);
        l.x += l.vx * dt * a; l.y += l.vy * dt * a; l.z = Math.max(0, l.z + dt * L.S * 0.12 * a - l.t * dt * L.S * 0.02);
        l.rot += l.vr * dt * a;
        if (l.x < -60 || l.x > L.W + 60 || l.y < -60 || l.y > L.H + 60 || l.t > 6) leaves.splice(i, 1);
      }
    }
  }

  // ---------------- 描画 ----------------
  function render() {
    var k = L.k;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.drawImage(sand.cv, 0, 0);
    ctx.drawImage(band.cv, 0, Math.round(L.gH * k));
    ctx.drawImage(island.sp.cv, Math.round(island.x0 * k), Math.round(island.y0 * k));
    if (rocks.shadow) {
      var sh = rocks.shadow;
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(sh.cv, sh.x * k, sh.y * k, sh.w * k, sh.h * k);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.drawImage(rocks.sp.cv, Math.round(rocks.x0 * k), Math.round(rocks.y0 * k));
    ctx.setTransform(k, 0, 0, k, 0, 0);
    drawFound();
    drawStones(false);
    drawLeaves(false);
    drawTine(false);
    drawSplashes();
    drawFront();
    drawRake();
    drawParts();
    drawStones(true);
    drawTine(true);
    drawLeaves(true);
    drawFly();
    drawRipples();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawCanopy();
    drawGlints();
    ctx.setTransform(k, 0, 0, k, 0, 0);
    drawRain();
    drawRainbow();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawGrade();
    ctx.setTransform(k, 0, 0, k, 0, 0);
    drawGhost();
    drawRestart();
    drawOrbs();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (S.fade > 0.001) {
      ctx.fillStyle = 'rgba(0,0,0,' + S.fade.toFixed(3) + ')';
      ctx.fillRect(0, 0, cv.width, cv.height);
    }
    if (DEBUG) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, 520, 26);
      ctx.fillStyle = '#fff'; ctx.font = '14px monospace';
      ctx.fillText(S.phase + ' T' + S.T.toFixed(1) + ' fps' + stats.fps.toFixed(0) + ' cpu' + stats.cpu.toFixed(1) + ' cov' + (sand.rakedCount / sand.sandCount * 100).toFixed(0) +
        '% v' + (S.vf / L.S).toFixed(2) + ' ' + S.grade + ' rain:' + rain.st, 6, 18);
    }
  }

  function shadowVec(h) {
    var cot = 1 / Math.tan(S.light.elev);
    return [-Math.cos(S.light.az) * cot * h, -Math.sin(S.light.az) * cot * h];
  }

  function drawRake() {
    var W = RK.W, ang = rake.ang;
    // こつんとぶつけた揺れ・速すぎるときのがたつき
    ang += Math.sin(S.T * 31) * 0.13 * rake.wob + Math.sin(S.T * 47) * 0.035 * rake.shake;
    var cr = Math.cos(ang), sr = Math.sin(ang);
    var lift = rake.lift + rake.wob * 0.15;
    var z0 = 2.5 + lift * 24;
    var HL = W * 2.8, incl = 0.3;
    var sc = 1 + lift * 0.06;
    var s0 = shadowVec(z0), s1 = shadowVec(z0 + HL * incl);
    // 柄の影
    var b0x = rake.x + cr * W * 0.12 + s0[0], b0y = rake.y + sr * W * 0.12 + s0[1];
    var e0x = rake.x + cr * HL + s1[0], e0y = rake.y + sr * HL + s1[1];
    var ddx = e0x - b0x, ddy = e0y - b0y, dl = Math.hypot(ddx, ddy) || 1;
    var px = -ddy / dl, py = ddx / dl;
    for (var pass = 0; pass < 2; pass++) {
      var hw0 = W * (pass ? 0.05 : 0.026), hw1 = W * (pass ? 0.09 : 0.03);
      ctx.fillStyle = pass ? 'rgba(30,36,60,0.07)' : 'rgba(30,36,60,0.2)';
      ctx.beginPath();
      ctx.moveTo(b0x + px * hw0, b0y + py * hw0); ctx.lineTo(e0x + px * hw1, e0y + py * hw1);
      ctx.lineTo(e0x - px * hw1, e0y - py * hw1); ctx.lineTo(b0x - px * hw0, b0y - py * hw0);
      ctx.closePath(); ctx.fill();
    }
    // 頭の影
    ctx.save();
    ctx.translate(rake.x + s0[0], rake.y + s0[1]); ctx.rotate(ang - Math.PI / 2);
    ctx.globalAlpha = 0.42 - lift * 0.18;
    var ss = 1 + lift * 0.12;
    ctx.scale(ss, ss);
    ctx.drawImage(RK.shadow, -RK.ox, -RK.oy, RK.sw, RK.sh);
    ctx.restore();
    // 柄（竹）
    ctx.save();
    ctx.translate(rake.x, rake.y); ctx.rotate(ang - Math.PI / 2); ctx.scale(sc, sc);
    var w0 = W * 0.052, w1 = W * 0.064, y0 = W * 0.09;
    var g = ctx.createLinearGradient(-w1 / 2, 0, w1 / 2, 0);
    g.addColorStop(0, '#6c5a33'); g.addColorStop(0.3, '#d8c48a'); g.addColorStop(0.5, '#c9b375'); g.addColorStop(1, '#5e4c2a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-w0 / 2, y0); ctx.lineTo(-w1 / 2, HL); ctx.lineTo(w1 / 2, HL); ctx.lineTo(w0 / 2, y0);
    ctx.closePath(); ctx.fill();
    ctx.lineWidth = Math.max(0.8, W * 0.008);
    for (var ny = W * 0.5; ny < HL - 4; ny += W * 0.52) {
      var ww = U.lerp(w0, w1, (ny - y0) / (HL - y0)) * 0.5 + 0.6;
      ctx.strokeStyle = 'rgba(70,52,24,0.75)';
      ctx.beginPath(); ctx.moveTo(-ww, ny); ctx.lineTo(ww, ny); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,246,210,0.45)';
      ctx.beginPath(); ctx.moveTo(-ww * 0.8, ny + W * 0.012); ctx.lineTo(ww * 0.8, ny + W * 0.012); ctx.stroke();
    }
    ctx.drawImage(rake.missing >= 0 ? rakeVariant(rake.missing) : RK.cv, -RK.ox, -RK.oy, RK.sw, RK.sh);
    ctx.restore();
  }

  function drawLeaves(air) {
    if (!leaves.length) return;
    for (var i = 0; i < leaves.length; i++) {
      var l = leaves[i];
      var isAir = l.z > 0.5;
      if (isAir !== air) continue;
      var sp = leafSp.list[l.v];
      var size = sp.size * l.sc * (1 + l.z / (L.S * 1.4));
      var sv = shadowVec(l.z + 1.5);
      ctx.save();
      ctx.translate(l.x + sv[0], l.y + sv[1]); ctx.rotate(l.rot);
      ctx.globalAlpha = 0.32 / (1 + l.z / 40);
      var ssz = size * (1 + l.z / 200);
      ctx.drawImage(sp.sh, -ssz / 2, -ssz / 2, ssz, ssz);
      ctx.restore();
      ctx.save();
      ctx.translate(l.x, l.y); ctx.rotate(l.rot);
      if (l.st === 'fall' || l.st === 'blow') ctx.scale(1, 0.45 + 0.55 * Math.abs(Math.sin(l.t * 2.6 + l.ph)));
      ctx.drawImage(sp.cv, -size / 2, -size / 2, size, size);
      ctx.restore();
    }
  }

  // 置き石（air=true は持ち上げている石）
  function drawStones(air) {
    for (var i = 0; i < stones.length; i++) {
      var s = stones[i];
      var isAir = s.st === 'held' || s.st === 'back';
      if (isAir !== air) continue;
      var z = s.z, lift = z * L.S * 0.05;
      var sv = shadowVec(s.r * 0.55 + lift);
      var size = s.sp.size * (1 + z * 0.1);
      // 影
      ctx.save();
      ctx.globalAlpha = 0.45 - z * 0.15;
      var g = ctx.createRadialGradient(s.x + sv[0], s.y + sv[1], s.r * 0.3, s.x + sv[0], s.y + sv[1], s.r * (1.15 + z * 0.3));
      g.addColorStop(0, 'rgba(40,46,70,0.85)'); g.addColorStop(1, 'rgba(40,46,70,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(s.x + sv[0], s.y + sv[1], s.r * (1.15 + z * 0.3), 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      // 置いた瞬間の小さな弾み
      var bob = s.land < 1 ? Math.sin(s.land * Math.PI) * 0.06 : 0;
      ctx.save();
      ctx.translate(s.x, s.y - z * L.S * 0.012); ctx.rotate(s.rot);
      ctx.scale(1 + bob, 1 - bob * 0.5);
      ctx.drawImage(s.sp.cv, -size / 2, -size / 2, size, size);
      if (S.lightU > 0.02) { ctx.globalAlpha = S.lightU; ctx.drawImage(s.sp.cvE, -size / 2, -size / 2, size, size); }
      ctx.restore();
    }
  }

  function drawTine(air) {
    if (!tine) return;
    var isAir = tine.z > 0.5;
    if (isAir !== air) return;
    var len = RK.tl * 1.9, wid = RK.tw * 1.45;   // 子どもに見つけやすいよう少し大きめ
    var sv = shadowVec(2 + tine.z);
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = '#28304a';
    ctx.translate(tine.x + sv[0], tine.y + sv[1]); ctx.rotate(tine.rot);
    ctx.fillRect(-wid / 2, -len / 2, wid, len);
    ctx.restore();
    FX.tine(ctx, tine.x, tine.y - tine.z * 0.15, tine.rot, len, wid);
    // 地面に落ちている歯は、ふわっと光って「ここだよ」
    if (tine.st === 'ground') {
      var pt = (tine.t * 0.8) % 1, r = Math.max(14, L.S * 0.028);
      ctx.strokeStyle = 'rgba(255,250,230,' + (0.55 * (1 - pt) * U.smooth(0.3, 1, tine.t)).toFixed(3) + ')';
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(tine.x, tine.y, r * (0.8 + pt * 0.9), 0, Math.PI * 2); ctx.stroke();
    }
  }

  function drawParts() {
    if (!parts.length) return;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p.k === 0) {
        var sv = shadowVec(p.z * 0.6), s = p.s * (1 + p.z / (L.S * 0.6));
        ctx.fillStyle = 'rgba(40,46,70,0.22)';
        ctx.fillRect(p.x + sv[0] - s / 2, p.y + sv[1] - s / 2, s, s);
        ctx.fillStyle = p.c === 0 ? '#f4f1ea' : (p.c === 1 ? '#e2ddd2' : '#c9c3b6');
        ctx.fillRect(p.x - s / 2, p.y - s / 2 - p.z * 0.25, s, s);
      } else if (p.k === 1) {
        var u = p.t / p.life;
        ctx.fillStyle = 'rgba(236,230,214,' + (0.35 * (1 - u)).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.6 + u * 1.2), 0, Math.PI * 2); ctx.fill();
      } else {
        var v = p.t / p.life, a = Math.sin(Math.PI * Math.min(1, v));
        ctx.fillStyle = 'rgba(255,248,220,' + (0.9 * a).toFixed(3) + ')';
        FX.star(ctx, p.x, p.y - v * 6, 5 * p.s * (0.6 + a * 0.6));
      }
    }
  }

  function drawFly() {
    if (!fly) return;
    var sv = shadowVec(4 + fly.z * L.S * 0.12), sz = L.S * 0.05;
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = '#28304a';
    ctx.translate(fly.x + sv[0], fly.y + sv[1]); ctx.rotate(fly.ang + Math.PI / 2);
    ctx.beginPath(); ctx.ellipse(0, sz * 0.25, sz * 0.06, sz * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -sz * 0.1, sz * 0.75, sz * 0.12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    FX.dragonfly(ctx, fly.x, fly.y, fly.ang, fly.flap, sz * (1 + fly.z * 0.15), fly.st !== 'rest');
  }

  function frontPath(f) {
    ctx.beginPath();
    for (var i = 0; i <= 144; i++) {
      var th = -Math.PI + i / 144 * Math.PI * 2;
      var p = G.ringPoint(th, f);
      if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
    }
    ctx.closePath();
  }
  function drawFront() {
    if (!(S.phase === 'trans' && S.trans.stage === 'wave')) return;
    var a = S.trans.frontA;
    if (a <= 0.01) return;
    var gk = S.grade === 'great' ? 1.7 : (S.grade === 'poor' ? 0.6 : 1);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, L.gW, L.gH); ctx.clip();
    ctx.globalCompositeOperation = 'screen';
    ctx.lineJoin = 'round';
    frontPath(S.trans.front - G.s * 0.6);
    ctx.strokeStyle = 'rgba(255,232,190,' + (0.16 * a * gk).toFixed(3) + ')'; ctx.lineWidth = G.s * 3; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,246,225,' + (0.26 * a * gk).toFixed(3) + ')'; ctx.lineWidth = G.s * 0.9; ctx.stroke();
    ctx.restore();
  }

  function drawRipples() {
    if (!ripples.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (var i = 0; i < ripples.length; i++) {
      var r = ripples[i], t = r.t;
      for (var j = 0; j < 3; j++) {
        var tt = t - j * 0.18;
        if (tt <= 0) continue;
        if (r.big) {
          var ab = (1 - tt / 2.0) * 0.4;
          if (ab <= 0) continue;
          ctx.strokeStyle = 'rgba(255,230,170,' + ab.toFixed(3) + ')';
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(r.x, r.y, G.Ri * 0.6 + tt * L.S * 0.16 * r.big, 0, Math.PI * 2); ctx.stroke();
          continue;
        }
        var a = (1 - tt / 1.4) * 0.5;
        if (a <= 0) continue;
        ctx.strokeStyle = 'rgba(255,245,220,' + a.toFixed(3) + ')';
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(r.x, r.y, 8 + tt * L.S * 0.09, 0, Math.PI * 2); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawSplashes() {
    if (!splashes.length) return;
    ctx.lineWidth = 1.2;
    // 透明度を3段にまとめて一度に描く
    for (var band = 0; band < 3; band++) {
      ctx.strokeStyle = 'rgba(100,118,155,' + (0.5 * (1 - (band + 0.5) / 3)).toFixed(3) + ')';
      ctx.beginPath();
      for (var i = 0; i < splashes.length; i++) {
        var sp = splashes[i], u = sp.t / 0.5;
        if (Math.min(2, (u * 3) | 0) !== band) continue;
        var r = 1.5 + u * 6;
        ctx.moveTo(sp.x + r, sp.y); ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      }
      ctx.stroke();
    }
  }

  function drawRain() {
    if (rain.st === 'none' || rain.a <= 0.01) return;
    var I = Math.min(1.5, rain.I * (1 + rain.burst));
    // 雲の影と、少しくもった空気
    var sv = shadowVec(L.S * 0.12);
    ctx.save();
    ctx.globalAlpha = rain.a;
    var gx = rain.x + sv[0], gy = rain.y + sv[1];
    var g = ctx.createRadialGradient(gx, gy, rain.R * 0.2, gx, gy, rain.R * 1.6);
    g.addColorStop(0, 'rgba(60,70,95,0.24)'); g.addColorStop(0.6, 'rgba(60,70,95,0.1)'); g.addColorStop(1, 'rgba(60,70,95,0)');
    ctx.fillStyle = g; ctx.fillRect(gx - rain.R * 1.6, gy - rain.R * 1.6, rain.R * 3.2, rain.R * 3.2);
    // 雨すじ
    if (I > 0.02) {
      ctx.strokeStyle = 'rgba(120,140,180,' + (0.42 * Math.min(1, I)).toFixed(3) + ')';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      var n = Math.round(55 * I), len = L.S * 0.035;
      for (var i = 0; i < n; i++) {
        var a = Math.random() * 6.28, rr = Math.sqrt(Math.random()) * rain.R;
        var x = rain.x + Math.cos(a) * rr * 1.25, y = rain.y + Math.sin(a) * rr * 0.85;
        ctx.moveTo(x, y); ctx.lineTo(x - len * 0.25, y + len);
      }
      ctx.stroke();
    }
    ctx.restore();
    if (rain.st === 'scatter' || !rain.spr) FX.cloud(ctx, rain.puffs, rain.x, rain.y - L.S * 0.02, rain.R, rain.a * 0.85, rain.wob, S.T);
    else {
      // ふだんは一度描いた雲を使う（つつくとぷるっと揺れる）
      var sp = rain.spr, wb = 1 + rain.wob * 0.06 * Math.sin(S.T * 20), br = 1 + Math.sin(S.T * 0.5) * 0.015;
      ctx.save();
      ctx.globalAlpha = rain.a * 0.85;
      ctx.translate(rain.x, rain.y - L.S * 0.02); ctx.scale(wb * br, (2 - wb) * br);
      ctx.drawImage(sp.cv, -sp.w / 2, -sp.h / 2, sp.w, sp.h);
      ctx.restore();
    }
  }
  function makeCloudSprite() {
    var w = rain.R * 3.4, h = rain.R * 2.6, q = 0.5;
    var c = U.makeCanvas(Math.ceil(w * q), Math.ceil(h * q)), x = c.getContext('2d');
    x.scale(q, q);
    var saved = rain.puffs.map(function (p) { return p.ph; });
    FX.cloud(x, rain.puffs, w / 2, h / 2, rain.R, 1, 0, 0);
    void saved;
    rain.spr = { cv: c, w: w, h: h };
  }

  function drawRainbow() {
    if (rainbow.a <= 0.01) return;
    var cols = ['255,80,70', '255,160,60', '255,230,90', '110,210,110', '90,160,240', '150,110,220'];
    var cx = L.W * 0.5, cy = L.gH * 1.1, R = L.S * 0.8, w = L.S * 0.016;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, L.gW, L.gH); ctx.clip();
    ctx.lineWidth = w * 1.1;
    for (var i = 0; i < cols.length; i++) {
      ctx.strokeStyle = 'rgba(' + cols[i] + ',' + (0.24 * rainbow.a).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(cx, cy, R - i * w, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    }
    ctx.restore();
  }

  function drawCanopy() {
    var k = L.k, W = L.W, H = L.H;
    ctx.globalCompositeOperation = 'multiply';
    for (var i = 0; i < canopy.layers.length; i++) {
      var ly = canopy.layers[i], sv = shadowVec(ly.h), t = S.T * ly.w + ly.ph;
      var ox = canopy.cx + sv[0] - ly.half + Math.sin(t) * ly.amp + Math.sin(t * 2.7) * ly.amp * 0.3;
      var oy = canopy.cy + sv[1] - ly.half + Math.cos(t * 0.8) * ly.amp * 0.6;
      // 画面に重なる部分だけを描く
      var x0 = Math.max(0, ox), y0 = Math.max(0, oy), x1 = Math.min(W, ox + 2 * ly.half), y1 = Math.min(H, oy + 2 * ly.half);
      if (x1 - x0 < 1 || y1 - y0 < 1) continue;
      var sx = (x0 - ox) / ly.q, sy = (y0 - oy) / ly.q, sw = (x1 - x0) / ly.q, sh = (y1 - y0) / ly.q;
      ctx.globalAlpha = ly.a;
      ctx.drawImage(ly.cv, sx, sy, sw, sh, x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawGlints() {
    if (S.phase !== 'calm') return;
    var ga = Math.max(U.smooth(0, 4, S.calmT), S.glintBoost) * (1 + S.glintBoost * 0.6);
    if (ga <= 0) return;
    var k = L.k, l = S.light, ce = Math.cos(l.elev);
    var Lx = Math.cos(l.az) * ce, Ly = Math.sin(l.az) * ce, Lz = Math.sin(l.elev);
    var hx = Lx, hy = Ly, hz = Lz + 1, hl = Math.hypot(hx, hy, hz); hx /= hl; hy /= hl; hz /= hl;
    var th = S.glintBoost > 0 ? 0.988 : 0.993;
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < glints.length; i++) {
      var g = glints[i];
      var dp = g.nx * hx + g.ny * hy + g.nz * hz;
      if (dp < th) continue;
      var I = Math.pow((dp - th) / (1 - th), 1.5) * ga * (0.55 + 0.45 * Math.sin(S.T * 2.3 + g.ph));
      if (I < 0.05) continue;
      if (sand.litAt(g.x, g.y) < 0.15) continue;
      var x = g.x * k, y = g.y * k, r = 1.1 * k;
      ctx.fillStyle = 'rgba(255,248,225,' + Math.min(1, I).toFixed(3) + ')';
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      if (I > 0.55) {
        var lr = (3 + 4 * I) * k;
        ctx.fillStyle = 'rgba(255,245,215,' + (0.35 * Math.min(1, I)).toFixed(3) + ')';
        ctx.fillRect(x - lr, y - 0.5, lr * 2, 1); ctx.fillRect(x - 0.5, y - lr, 1, lr * 2);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawGrade() {
    var u = S.lightU, l = S.light;
    var hx = Math.cos(l.az), hy = Math.sin(l.az);
    var cx = cv.width / 2, cy = cv.height / 2, R = Math.hypot(cx, cy);
    var g = ctx.createLinearGradient(cx + hx * R, cy + hy * R, cx - hx * R, cy - hy * R);
    g.addColorStop(0, 'rgba(255,206,150,' + (0.16 + 0.34 * u).toFixed(3) + ')');
    g.addColorStop(0.55, 'rgba(255,236,210,' + (0.04 + 0.1 * u).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(96,124,170,' + (0.12 + 0.22 * u).toFixed(3) + ')');
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.scale(L.k, L.k);
    ctx.fillStyle = vignette; ctx.fillRect(0, 0, L.W, L.H);
    ctx.restore();
  }

  function drawGhost() {
    var g = S.ghost;
    if (!g || g.a <= 0.01) return;
    var x = g.down ? S.hand.x : g.x0, y = g.down ? S.hand.y : g.y0;
    var r = Math.max(16, L.S * 0.028);
    ctx.save();
    ctx.globalAlpha = g.a;
    var press = g.down ? 1 : 0;
    var gr = ctx.createRadialGradient(x, y, 0, x, y, r * 1.6);
    gr.addColorStop(0, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.arc(x, y, r * 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(x, y, r * (1 - 0.18 * press), 0, Math.PI * 2); ctx.stroke();
    if (!g.down) {
      var pt = (g.t * 1.6) % 1;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.6 * (1 - pt)).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(x, y, r * (1 + pt * 1.2), 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  function drawRestart() {
    if (S.restartA <= 0.01) return;
    var p = restartPos(), r = Math.max(13, L.bandH * 0.22);
    ctx.save();
    ctx.globalAlpha = S.restartA;
    ctx.fillStyle = 'rgba(30,20,10,0.28)';
    ctx.beginPath(); ctx.arc(p[0], p[1], r * 1.65, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,244,222,0.9)'; ctx.lineWidth = r * 0.3; ctx.lineCap = 'round';
    var a0 = -Math.PI * 0.35, a1 = Math.PI * 1.25;
    ctx.beginPath(); ctx.arc(p[0], p[1], r, a0, a1); ctx.stroke();
    var ex = p[0] + Math.cos(a1) * r, ey = p[1] + Math.sin(a1) * r;
    var tx = -Math.sin(a1), ty = Math.cos(a1);
    ctx.fillStyle = 'rgba(255,244,222,0.9)';
    ctx.beginPath();
    ctx.moveTo(ex + tx * r * 0.55, ey + ty * r * 0.55);
    ctx.lineTo(ex + Math.cos(a1) * r * 0.5 - tx * r * 0.2, ey + Math.sin(a1) * r * 0.5 - ty * r * 0.2);
    ctx.lineTo(ex - Math.cos(a1) * r * 0.5 - tx * r * 0.2, ey - Math.sin(a1) * r * 0.5 - ty * r * 0.2);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // 縁側に並ぶ「見つけたしるし」
  function drawFound() {
    var IL = iconLayout();
    for (var i = 0; i < FX.KEYS.length; i++) {
      var key = FX.KEYS[i];
      var flying = false;
      for (var j = 0; j < orbs.length; j++) if (orbs[j].k === key) flying = true;
      FX.icon(ctx, key, IL.x0 + i * IL.sp, IL.y, IL.r, !!found[key] && !flying, pops[key] || 0, S.T);
    }
  }
  // 見つけた瞬間：光の粒がその場所から縁側のしるしへ
  function drawOrbs() {
    if (!orbs.length) return;
    var IL = iconLayout();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < orbs.length; i++) {
      var o = orbs[i], idx = FX.KEYS.indexOf(o.k);
      var tx = IL.x0 + idx * IL.sp, ty = IL.y, u = U.easeInOut(o.t);
      var x = U.lerp(o.x0, tx, u), y = U.lerp(o.y0, ty, u) - Math.sin(Math.PI * u) * L.S * 0.12;
      var r = 10 + 8 * Math.sin(Math.PI * u);
      var g = ctx.createRadialGradient(x, y, 0, x, y, r * 2);
      g.addColorStop(0, 'rgba(255,250,220,0.95)'); g.addColorStop(0.4, 'rgba(255,220,150,0.45)'); g.addColorStop(1, 'rgba(255,200,120,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r * 2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // ---------------- ループ ----------------
  var last = 0, fpsAcc = 0, fpsN = 0;
  function frame(now) {
    if (!last) last = now;
    var rdt = (now - last) / 1000; last = now;
    var dt = Math.min(0.05, rdt) * SPEED;
    var t0 = performance.now();
    update(dt);
    var t1 = performance.now();
    stats.flushTiles = sand.flush();
    var t2 = performance.now();
    render();
    var t3 = performance.now();
    var c = t3 - t0 + stats.inpAcc;
    stats.inp += (stats.inpAcc - stats.inp) * 0.05; if (stats.inpAcc > stats.inpMax) stats.inpMax = stats.inpAcc; stats.inpAcc = 0;
    stats.upd += (t1 - t0 - stats.upd) * 0.05; stats.fl += (t2 - t1 - stats.fl) * 0.05; stats.drw += (t3 - t2 - stats.drw) * 0.05;
    if (S.T > 2) { stats.updMax = Math.max(stats.updMax, t1 - t0); stats.flMax = Math.max(stats.flMax, t2 - t1); }
    stats.cpu += (c - stats.cpu) * 0.05;
    if (S.T > 2 && c > stats.maxCpu) stats.maxCpu = c;
    stats.frames++;
    fpsAcc += rdt; fpsN++;
    if (fpsAcc > 0.5) { stats.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
    requestAnimationFrame(frame);
  }

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var calm = S.phase === 'calm' || S.phase === 'trans';
      buildAll(calm);
      if (S.phase === 'trans') startCalm();
      else if (S.phase === 'calm') S.nextRainC = S.calmT + 40;
    }, 350);
  });

  // テスト・確認用の入口（画面には出ない）
  window.__f68 = {
    get phase() { return S.phase; }, get T() { return S.T; }, get stage() { return S.trans ? S.trans.stage : ''; },
    cov: function () { return sand.rakedCount / sand.sandCount; },
    stats: stats, S: S, rake: rake,
    _sand: function () { return sand; }, _restartPos: function () { return restartPos(); },
    layout: function () { return L; }, garden: function () { return { cx: G.cx, cy: G.cy, Ri: G.Ri, Wz: G.Wz, s: G.s, Bmax: G.Bmax, rock: { x: G.rocks[0].x, y: G.rocks[0].y, R: G.rocks[0].R } }; },
    forceTrans: function () { if (S.phase !== 'trans') startTrans(); },
    forceRain: function () { if (rain.st === 'none') startRain(); },
    cloud: function () { return { x: rain.x, y: rain.y, R: rain.R, st: rain.st }; },
    restart: function () { S.restarting = 0; },
    resetStats: function () { stats.inpMax = 0; stats.maxCpu = 0; stats.updMax = 0; stats.flMax = 0; },
    tally: function () { return sand.tally(); },
    RO: RO,
    info: function () {
      return { phase: S.phase, grade: S.grade, rain: rain.st, rainI: rain.I, rainbow: rainbow.t, missing: rake.missing, tine: tine ? tine.st : null,
        fly: fly ? fly.st : null, stones: stones.map(function (s) { return { st: s.st, x: Math.round(s.x), y: Math.round(s.y), r: s.r }; }),
        found: Object.keys(found), foot: S.footTotal, vf: S.vf / L.S, leaves: leaves.length, parts: parts.length };
    },
    icons: function () { var IL = iconLayout(); return FX.KEYS.map(function (k, i) { return { k: k, x: IL.x0 + i * IL.sp, y: IL.y }; }); },
    tinePos: function () { return tine ? { x: tine.x, y: tine.y, st: tine.st } : null; },
    pileLeaves: function (x, y) { var n = 0; for (var i = 0; i < leaves.length && n < 3; i++) if (leaves[i].st === 'ground') { leaves[i].x = x + (n - 1) * 14; leaves[i].y = y + (n % 2) * 10; n++; } },
    leafPos: function () { return leaves.filter(function (l) { return l.st === 'ground'; }).map(function (l) { return [l.x, l.y]; }); },
    _rocks: function () { return rocks; },
    shadowInfo: function () { var sh = rocks.shadow; return sh ? { x: sh.x, y: sh.y, w: sh.w, h: sh.h, cw: sh.cv.width, ch: sh.cv.height, url: sh.cv.toDataURL(), maxH: rocks.maxH } : null; }
  };

  loadFound();
  buildAll(false);
  requestAnimationFrame(frame);
})();
