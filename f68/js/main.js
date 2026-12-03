/* f68 枯山水の砂紋 — 本体（レイアウト・入力・場面の流れ・描画） */
'use strict';
(function () {
  var F = window.F68, U = F.U, AU = F.Audio;
  var cv = document.getElementById('c');
  var ctx = cv.getContext('2d', { alpha: false });
  var QS = new URLSearchParams(location.search);
  var DEBUG = QS.has('debug');
  var SPEED = parseFloat(QS.get('speed') || '1') || 1;
  var seed = QS.get('seed') ? parseInt(QS.get('seed'), 10) : ((Date.now() / 7) % 100000) | 0;

  // 光：昼下がり → 夕方
  var LIGHT0 = { az: Math.atan2(-0.6, -0.8), elev: 0.54, sun: [0.84, 0.82, 0.77], sky: [0.56, 0.575, 0.62], shade: [150, 158, 186] };
  var LIGHT1 = { az: Math.atan2(-0.2, -0.98), elev: 0.32, sun: [1.45, 1.1, 0.6], sky: [0.36, 0.37, 0.47], shade: [112, 124, 168] };
  var NOTES = [587.3, 659.3, 784.0, 880.0, 987.8, 1174.7];

  var L, G, sand, island, rocks, band, RK, leafSp, canopy, glints, vignette, REST;
  var leaves = [], ripples = [];
  var S = {
    phase: 'play', T: 0, phaseT: 0, firstTouch: -1, lastInput: 0, pending: -1,
    fade: 1, light: copyLight(LIGHT0), lightU: 0, trans: null, calmT: 0, restartA: 0,
    ghost: null, nextGhost: 2.2, hold: false, pid: null, ignore: false,
    hand: { x: 0, y: 0 }, grab: { x: 0, y: 0 }, rowCursor: 0, shadowT: 0,
    nextLeaf: 6, nextKnock: 5, nextBird: 3, restarting: -1
  };
  var rake = { x: 0, y: 0, ang: 0, lift: 0, fly: false, flyT: 0, rod: 0, dist: 0, speed: 0 };
  var stats = { inpAcc: 0, inp: 0, inpMax: 0, cpu: 0, fps: 60, frames: 0, maxCpu: 0, flushTiles: 0, upd: 0, fl: 0, drw: 0, updMax: 0, flMax: 0 };

  function copyLight(l) { return { az: l.az, elev: l.elev, sun: l.sun.slice(), sky: l.sky.slice(), shade: l.shade.slice() }; }
  function mixLight(a, b, t) {
    var o = copyLight(a);
    o.az = U.angLerp(a.az, b.az, t); o.elev = U.lerp(a.elev, b.elev, t);
    for (var i = 0; i < 3; i++) {
      o.sun[i] = U.lerp(a.sun[i], b.sun[i], t); o.sky[i] = U.lerp(a.sky[i], b.sky[i], t); o.shade[i] = U.lerp(a.shade[i], b.shade[i], t);
    }
    return o;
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
    RK = F.buildRake(L);
    leafSp = F.buildLeaves(L);
    rake.rod = RK.W * 0.72;
    REST = { x: L.gW * 0.64, y: L.gH - RK.W * 0.3, ang: Math.PI / 2 - 0.42 };
    setupCanopy(); setupGlints();
    var cx = L.W / 2, cy = L.H / 2, rr = Math.hypot(cx, cy);
    vignette = ctx.createRadialGradient(cx, cy * 0.95, rr * 0.45, cx, cy, rr * 1.05);
    vignette.addColorStop(0, 'rgba(0,0,0,0)'); vignette.addColorStop(1, 'rgba(12,10,6,0.36)');
    if (keepCalm) { sand.applyIdealAll(); leaves = []; }
    else { sand.genMessy(seed + 17); initLeaves(); }
    rake.x = REST.x; rake.y = REST.y; rake.ang = REST.ang; rake.lift = 0; rake.fly = false;
    applyLightFull();
    stats.buildMs = Math.round(performance.now() - t0);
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

  // ---------------- 熊手の動き ----------------
  function tineOff() { return RK.beamD * 0.5 + RK.tl * 0.55; }

  function constrain(x, y) {
    var m = RK.W * 0.1;
    x = U.clamp(x, m, L.gW - m); y = U.clamp(y, m, L.gH - RK.W * 0.12);
    var p = G.phiAt(x, y), lim = RK.W * 0.32;
    if (p < lim) {
      var dx = x - G.cx, dy = y - G.cy, d = Math.hypot(dx, dy) || 1;
      x += dx / d * (lim - p); y += dy / d * (lim - p);
    }
    return [x, y];
  }

  // 歯の向きがそろっているとき、理想の砂紋（岩のまわりの輪／横の直線）へ寄せる
  function guidance(tx, ty, ax, ay) {
    var p = G.phiAt(tx, ty);
    if (p < G.Wz + G.s * 0.6) {
      var rx = tx - G.cx, ry = ty - G.cy, rl = Math.hypot(rx, ry) || 1;
      return U.smooth(0.78, 0.95, Math.abs((ax * rx + ay * ry) / rl)) * 0.96;
    }
    return U.smooth(0.93, 0.99, Math.abs(ay)) * 0.85;
  }

  function moveRake(nx, ny, nang, carve, ideal) {
    var oa = rake.ang, ox = rake.x, oy = rake.y, to = tineOff();
    var t0x = ox - Math.cos(oa) * to, t0y = oy - Math.sin(oa) * to;
    var t1x = nx - Math.cos(nang) * to, t1y = ny - Math.sin(nang) * to;
    var a0x = Math.sin(oa), a0y = -Math.cos(oa), a1x = Math.sin(nang), a1y = -Math.cos(nang);
    if (carve) {
      var mv = Math.hypot(t1x - t0x, t1y - t0y);
      if (ideal) sand.stamp(t0x, t0y, a0x, a0y, t1x, t1y, a1x, a1y, 1, G.Wz + G.s * 0.45);
      else sand.stamp(t0x, t0y, a0x, a0y, t1x, t1y, a1x, a1y, guidance(t1x, t1y, a1x, a1y), 1e9);
      if (mv > 0.25) sand.push(t1x, t1y, a1x, a1y, (t1x - t0x) / mv, (t1y - t0y) / mv, Math.min(0.45, mv * 0.06));
      dragLeaves(t0x, t0y, a0x, a0y, Math.cos(oa), Math.sin(oa), t1x, t1y, a1x, a1y, Math.cos(nang), Math.sin(nang));
      rake.dist += mv;
    }
    rake.x = nx; rake.y = ny; rake.ang = nang;
  }

  function dragTo(px, py) {
    var dx = px - rake.x, dy = py - rake.y, d = Math.hypot(dx, dy);
    if (d < 1e-3) return;
    var nx = px - dx / d * rake.rod, ny = py - dy / d * rake.rod;
    var c = constrain(nx, ny);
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
        l.x = t1x + a1x * u + r1x * v; l.y = t1y + a1y * u + r1y * v;
        l.rot += (Math.random() - 0.5) * 0.04;
      }
    }
  }

  // ---------------- 入力 ----------------
  function toXY(e) {
    var r = cv.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  function restartPos() { return [L.W - L.bandH * 0.85, L.gH + L.bandH * 0.64]; }

  function onDown(x, y, isGhost) {
    if (!isGhost) {
      S.lastInput = S.T;
      if (S.ghost) { S.ghost = null; }
      if (S.restartA > 0.6 && S.restarting < 0) {
        var rp = restartPos();
        if (Math.hypot(x - rp[0], y - rp[1]) < Math.max(44, L.bandH * 0.6)) { S.ignore = true; S.restarting = 0; AU.chime(440, 0.08); return; }
      }
      if (S.phase === 'trans' || S.restarting >= 0) { S.ignore = true; ripples.push({ x: x, y: y, t: 0 }); return; }
      if (S.firstTouch < 0) S.firstTouch = S.T;
    }
    S.ignore = false; S.hold = true;
    S.hand.x = x; S.hand.y = y;
    var gx = rake.x + Math.cos(rake.ang) * rake.rod, gy = rake.y + Math.sin(rake.ang) * rake.rod;
    if (Math.hypot(x - gx, y - gy) < rake.rod * 0.6 && !rake.fly) {
      S.grab.x = x - gx; S.grab.y = y - gy;
    } else {
      rake.fly = true; rake.flyT = 0; S.grab.x = 0; S.grab.y = 0;
    }
  }
  function onMove(x, y) {
    if (S.ignore || !S.hold) return;
    S.hand.x = x; S.hand.y = y;
    if (!rake.fly) dragTo(x - S.grab.x, y - S.grab.y);
  }
  function onUp() { S.hold = false; S.ignore = false; }

  cv.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    AU.unlock();
    if (S.pid !== null) return;
    S.pid = e.pointerId;
    try { cv.setPointerCapture(e.pointerId); } catch (er) { /* なし */ }
    var p = toXY(e);
    onDown(p[0], p[1], false);
  }, { passive: false });
  cv.addEventListener('pointermove', function (e) {
    if (e.pointerId !== S.pid) return;
    e.preventDefault();
    var ti = performance.now();
    var list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    if (list && list.length) {
      for (var i = 0; i < list.length; i++) { var q = toXY(list[i]); onMove(q[0], q[1]); }
    } else { var p = toXY(e); onMove(p[0], p[1]); }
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
      var dist = L.S * 0.34 * e, th = g.th + 0.75 * e;
      g.x = g.x0 + Math.cos(g.th + 0.375 * e) * dist; g.y = g.y0 + Math.sin(g.th + 0.375 * e) * dist;
      S.hand.x = g.x; S.hand.y = g.y;
      if (!rake.fly) dragTo(g.x - S.grab.x, g.y - S.grab.y);
      void th;
    }
    if (t >= 3.2 && S.hold) { S.hold = false; }
    if (t > 3.8) { S.ghost = null; S.nextGhost = S.T + 6.5; }
  }

  // ---------------- 場面：転機（輪を刻む → 整う波） ----------------
  function ringTangent(th) {
    var a = G.ringPoint(th - 0.01, G.Wz / 2), b = G.ringPoint(th + 0.01, G.Wz / 2);
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  function startTrans() {
    S.phase = 'trans'; S.phaseT = 0; S.pending = -1;
    if (S.hold) S.ignore = true;
    S.hold = false; rake.fly = false; S.ghost = null;
    var th0 = -Math.PI / 2 - 0.35;
    var p = G.ringPoint(th0, G.Wz / 2);
    S.trans = { stage: 'gather', t: 0, sx: rake.x, sy: rake.y, sa: rake.ang, ex: p[0], ey: p[1], ea: ringTangent(th0), th0: th0, seg: 0, front: G.Wz, frontA: 0 };
    AU.chime(587.3, 0.06);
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
      moveRake(p[0], p[1], ringTangent(th), true, true);
      var seg = Math.floor((th - tr.th0) / (Math.PI * 2 / 6));
      if (seg > tr.seg && seg <= 6) { tr.seg = seg; AU.chime(NOTES[seg - 1], 0.08); }
      if (u2 >= 1) {
        tr.stage = 'wave'; tr.t = 0; tr.front = G.Wz + G.s * 0.1;
        tr.rx0 = rake.x; tr.ry0 = rake.y; tr.ra0 = rake.ang;
        AU.swell();
        for (var i = 0; i < leaves.length; i++) {
          var l = leaves[i];
          if (l.st !== 'ground' || l.y > L.gH - 2) continue;
          var dx = l.x - G.cx, dy = l.y - G.cy, d = Math.hypot(dx, dy) || 1;
          l.st = 'blow'; l.t = -(d / (L.S * 1.1)) * 1.2;
          l.vx = dx / d * L.S * (0.22 + Math.random() * 0.12); l.vy = dy / d * L.S * (0.22 + Math.random() * 0.12) - L.S * 0.05;
          l.vr = (Math.random() - 0.5) * 6;
        }
      }
    } else if (tr.stage === 'wave') {
      var D3 = 4.8, u3 = Math.min(1, tr.t / D3);
      var f = G.Wz + (sand.maxPhi + G.s * 3 - G.Wz) * (1 - Math.pow(1 - u3, 1.7));
      sand.wave(tr.front, f, G.s * 2.4);
      tr.front = f;
      tr.frontA = 1 - U.smooth(0.6, 1, u3);
      var u4 = U.easeInOut(Math.min(1, tr.t / 2.0));
      moveRake(U.lerp(tr.rx0, REST.x, u4), U.lerp(tr.ry0, REST.y, u4), U.angLerp(tr.ra0, REST.ang, u4), false);
      rake.lift = Math.sin(Math.PI * Math.min(1, tr.t / 2.0)) * 0.9;
      if (tr.t >= D3 + 0.2) startCalm();
    }
  }

  function startCalm() {
    S.phase = 'calm'; S.phaseT = 0; S.calmT = 0; S.trans = null;
    sand.resetRaked(); rake.lift = 0;
    S.nextLeaf = 5; S.nextKnock = 3.5; S.nextBird = 7;
  }

  function doRestartNow() {
    seed = (seed * 16807 + 11) % 2147483647;
    S.phase = 'play'; S.T = 0; S.phaseT = 0; S.firstTouch = -1; S.pending = -1; S.trans = null;
    S.calmT = 0; S.restartA = 0; S.ghost = null; S.nextGhost = 2.2; S.hold = false;
    S.light = copyLight(LIGHT0); S.lightU = 0;
    sand.genMessy(seed + 17); initLeaves();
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
      if (S.hold && (Math.abs(S.grab.x) > 0.3 || Math.abs(S.grab.y) > 0.3)) {
        var dec = Math.exp(-dt * 2.6);
        S.grab.x *= dec; S.grab.y *= dec;
        dragTo(S.hand.x - S.grab.x, S.hand.y - S.grab.y);
      }
    }
    var sp = rake.dist / Math.max(dt, 1e-3);
    rake.speed += (sp - rake.speed) * Math.min(1, dt * 12);
    rake.dist = 0;
    AU.rake(rake.speed);

    if (S.phase === 'play') {
      if (S.firstTouch < 0 && !S.ghost && S.T > S.nextGhost) startGhost();
      if (S.ghost) updateGhost(dt);
      var cov = sand.rakedCount / sand.sandCount;
      if (S.pending < 0) {
        var since = S.firstTouch >= 0 ? S.T - S.firstTouch : -1;
        if (S.T >= 40 || (since >= 14 && (cov >= 0.22 || since >= 30))) S.pending = S.T;
      }
      if (S.pending >= 0 && (!S.hold || S.T - S.pending > 2.5)) startTrans();
    } else if (S.phase === 'trans') {
      updateTrans(dt);
    } else if (S.phase === 'calm') {
      updateCalm(dt);
    }
    updateLeaves(dt);
    for (var i = ripples.length - 1; i >= 0; i--) { ripples[i].t += dt; if (ripples[i].t > 1.6) ripples.splice(i, 1); }
  }

  function updateCalm(dt) {
    S.calmT += dt;
    // 光がゆっくり移る（約150秒でひとめぐり）
    var u = 0.5 - 0.5 * Math.cos(Math.PI * 2 * S.calmT / 150);
    S.lightU = U.easeSine(u);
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
    // 遊んで乱したら、しばらくしてまた整う
    if (sand.rakedCount / sand.sandCount > 0.06 && !S.hold && S.T - S.lastInput > 5) startTrans();
  }

  function updateLeaves(dt) {
    for (var i = leaves.length - 1; i >= 0; i--) {
      var l = leaves[i];
      if (l.st === 'fall') {
        l.t += dt;
        l.z -= dt * L.S * 0.11;
        l.x += Math.sin(l.t * 1.6 + l.ph) * dt * L.S * 0.06;
        l.y += Math.cos(l.t * 1.1 + l.ph) * dt * L.S * 0.015;
        l.rot += l.vr * dt;
        if (l.z <= 0) { l.z = 0; l.st = 'ground'; }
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
    drawLeaves(false);
    drawFront();
    drawRake();
    drawLeaves(true);
    drawRipples();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawCanopy();
    drawGlints();
    drawGrade();
    ctx.setTransform(k, 0, 0, k, 0, 0);
    drawGhost();
    drawRestart();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (S.fade > 0.001) {
      ctx.fillStyle = 'rgba(0,0,0,' + S.fade.toFixed(3) + ')';
      ctx.fillRect(0, 0, cv.width, cv.height);
    }
    if (DEBUG) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, 330, 26);
      ctx.fillStyle = '#fff'; ctx.font = '14px monospace';
      ctx.fillText(S.phase + ' T' + S.T.toFixed(1) + ' fps' + stats.fps.toFixed(0) + ' cpu' + stats.cpu.toFixed(1) + ' cov' + (sand.rakedCount / sand.sandCount * 100).toFixed(0) + '%', 6, 18);
    }
  }

  function shadowVec(h) {
    var cot = 1 / Math.tan(S.light.elev);
    return [-Math.cos(S.light.az) * cot * h, -Math.sin(S.light.az) * cot * h];
  }

  function drawRake() {
    var W = RK.W, ang = rake.ang, cr = Math.cos(ang), sr = Math.sin(ang);
    var lift = rake.lift;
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
    ctx.drawImage(RK.cv, -RK.ox, -RK.oy, RK.sw, RK.sh);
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
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, L.gW, L.gH); ctx.clip();
    ctx.globalCompositeOperation = 'screen';
    ctx.lineJoin = 'round';
    frontPath(S.trans.front - G.s * 0.6);
    ctx.strokeStyle = 'rgba(255,232,190,' + (0.16 * a).toFixed(3) + ')'; ctx.lineWidth = G.s * 3; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,246,225,' + (0.26 * a).toFixed(3) + ')'; ctx.lineWidth = G.s * 0.9; ctx.stroke();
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
        var a = (1 - tt / 1.4) * 0.5;
        if (a <= 0) continue;
        ctx.strokeStyle = 'rgba(255,245,220,' + a.toFixed(3) + ')';
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(r.x, r.y, 8 + tt * L.S * 0.09, 0, Math.PI * 2); ctx.stroke();
      }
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
    var ga = U.smooth(0, 4, S.calmT);
    if (ga <= 0) return;
    var k = L.k, l = S.light, ce = Math.cos(l.elev);
    var Lx = Math.cos(l.az) * ce, Ly = Math.sin(l.az) * ce, Lz = Math.sin(l.elev);
    var hx = Lx, hy = Ly, hz = Lz + 1, hl = Math.hypot(hx, hy, hz); hx /= hl; hy /= hl; hz /= hl;
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < glints.length; i++) {
      var g = glints[i];
      var dp = g.nx * hx + g.ny * hy + g.nz * hz;
      if (dp < 0.993) continue;
      var I = Math.pow((dp - 0.993) / 0.007, 1.5) * ga * (0.55 + 0.45 * Math.sin(S.T * 2.3 + g.ph));
      if (I < 0.05) continue;
      if (sand.litAt(g.x, g.y) < 0.15) continue;
      var x = g.x * k, y = g.y * k, r = 1.1 * k;
      ctx.fillStyle = 'rgba(255,248,225,' + Math.min(1, I).toFixed(3) + ')';
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      if (I > 0.55) {
        var lr = (3 + 4 * I) * k;
        ctx.fillStyle = 'rgba(255,245,215,' + (0.35 * I).toFixed(3) + ')';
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
    }, 350);
  });

  // テスト・確認用の入口（画面には出ない）
  window.__f68 = {
    get phase() { return S.phase; }, get T() { return S.T; }, get stage() { return S.trans ? S.trans.stage : ''; },
    cov: function () { return sand.rakedCount / sand.sandCount; },
    stats: stats, S: S, rake: rake,
    layout: function () { return L; }, garden: function () { return { cx: G.cx, cy: G.cy, Ri: G.Ri, Wz: G.Wz, s: G.s, Bmax: G.Bmax }; },
    forceTrans: function () { if (S.phase !== 'trans') startTrans(); },
    restart: function () { S.restarting = 0; },
    resetStats: function () { stats.inpMax = 0; stats.maxCpu = 0; stats.updMax = 0; stats.flMax = 0; },
    _rocks: function () { return rocks; },
    shadowInfo: function () { var sh = rocks.shadow; return sh ? { x: sh.x, y: sh.y, w: sh.w, h: sh.h, cw: sh.cv.width, ch: sh.cv.height, url: sh.cv.toDataURL(), maxH: rocks.maxH } : null; }
  };

  buildAll(false);
  requestAnimationFrame(frame);
})();
