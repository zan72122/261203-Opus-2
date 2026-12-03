// f58 ビスマス結晶 — ホッパー（骸晶）結晶の生成と Canvas 2D 描画
// 結晶 = 同じ向きの立方体（ホッパー）の集まり。各面は階段状にくぼむ。
// 描画は画家のアルゴリズム：立方体どうしは分離軸で前後関係を決め、
// 面の中は「深い段から浅い段へ」描くと正しく重なる（上から見た凹面）。
'use strict';
var F58 = window.F58 || (window.F58 = {});

(function () {
  // ---------- 生成 ----------
  // Ru, Rv: 面内 u,v 方向の半径, Rn: 法線方向の半径（直方体にも対応）
  function makeFace(rnd, Ru, Rv, Rn, thickBase, faceSeedOff) {
    var minR = Math.min(Ru, Rv);
    var K = Math.round(Math.min(10, Math.max(2, minR * 8.4 + (rnd() * 2 - 1))));
    var floorF = 0.14 + rnd() * 0.2;
    var wAbs = (1 - floorF) * minR / K;
    var kap = 0.34 + rnd() * 0.42;
    var rects = new Float32Array((K + 1) * 4);
    var eta = new Float32Array(K + 1);
    var thick = new Float32Array(K + 1);
    var jit = new Float32Array((K + 1) * 2);
    var u0 = -1, u1 = 1, v0 = -1, v1 = 1, tau = 0;
    rects[0] = -1; rects[1] = 1; rects[2] = -1; rects[3] = 1;
    eta[0] = 1;
    var slope = (rnd() * 2 - 1) * 6 + (rnd() < 0.5 ? 4 : -4);
    if (thickBase < 50) slope *= 0.25;
    var tb = thickBase + faceSeedOff;
    // 膜厚 55〜110nm あたりは白っぽい淡い色になるので、実物でよく見る色の帯（金・赤紫・青・緑）に寄せる
    var thin = thickBase < 50;
    function fold(x) {
      if (thin) return Math.max(6, Math.min(50, x));
      return x < 112 ? 112 + (112 - x) * 0.6 : x;
    }
    thick[0] = fold(tb);
    jit[0] = (rnd() * 2 - 1) * 0.05; jit[1] = (rnd() * 2 - 1) * 0.05;
    // 渦を巻くような非対称：辺ごとに段の幅を変える（位相が少しずつ回る）
    var ph = rnd() * 6.283, dph = 0.5 + rnd() * 1.1, amp = 0.35 + rnd() * 0.5;
    for (var k = 1; k <= K; k++) {
      var a = ph + k * dph;
      var w0 = wAbs * (1 - amp * 0.5 + amp * (0.5 + 0.5 * Math.sin(a)) + rnd() * 0.25);
      var w1 = wAbs * (1 - amp * 0.5 + amp * (0.5 + 0.5 * Math.sin(a + 1.57)) + rnd() * 0.25);
      var w2 = wAbs * (1 - amp * 0.5 + amp * (0.5 + 0.5 * Math.sin(a + 3.14)) + rnd() * 0.25);
      var w3 = wAbs * (1 - amp * 0.5 + amp * (0.5 + 0.5 * Math.sin(a + 4.71)) + rnd() * 0.25);
      if (rnd() < 0.12) { w0 *= 1.8; w1 *= 1.8; w2 *= 1.8; w3 *= 1.8; } // ときどき広い段
      var s0 = w0 / Ru, s1 = w1 / Ru, s2 = w2 / Rv, s3 = w3 / Rv;
      var nu = (u1 - s1) - (u0 + s0), nv = (v1 - s3) - (v0 + s2);
      if (nu * Ru < 0.12 || nv * Rv < 0.12) { K = k - 1; break; }
      u0 += s0; u1 -= s1; v0 += s2; v1 -= s3;
      var mnAbs = Math.min(w0, w1, w2, w3);
      tau += Math.min(mnAbs * 0.97, kap * mnAbs * (0.8 + 0.4 * rnd())) / Rn;
      eta[k] = 1 - tau;
      rects[k * 4] = u0; rects[k * 4 + 1] = u1; rects[k * 4 + 2] = v0; rects[k * 4 + 3] = v1;
      thick[k] = fold(tb + slope * k + (rnd() - 0.5) * 9);
      jit[k * 2] = (rnd() * 2 - 1) * 0.055; jit[k * 2 + 1] = (rnd() * 2 - 1) * 0.055;
    }
    return { K: K, rects: rects, eta: eta, thick: thick, jit: jit };
  }

  function boxesOverlap(a, b, tol) {
    for (var i = 0; i < 3; i++) {
      if (a.cF[i] + a.Rv[i] <= b.cF[i] - b.Rv[i] + tol) return false;
      if (b.cF[i] + b.Rv[i] <= a.cF[i] - a.Rv[i] + tol) return false;
    }
    return true;
  }

  F58.makeCrystal = function (seed) {
    var rnd = F58.rng(seed);
    var cubes = [];
    // 酸化膜の厚み（nm）。2次の干渉色（金→赤紫→青→緑）が中心、ときどき1次（銅→紫→青）。
    var thickCenter = 146 + rnd() * 26;
    function newCube(Rv, cF, axis, sg, cp, parent) {
      var tb = rnd() < 0.18 ? 33 + rnd() * 11 : thickCenter + (rnd() * 2 - 1) * 34;
      if (!parent) tb = 122 + rnd() * 42; // いちばん大きな種結晶は、あざやかな2次の色に
      var c = {
        Rv: Rv, R: Math.min(Rv[0], Rv[1], Rv[2]), cF: cF, axis: axis, sg: sg, cp: cp, parent: parent,
        faces: [], b: 0, span: 0.3, s: 0, r: 0, c: [cF[0], cF[1], cF[2]],
        emergeT: -1, ox: 0, oxDelay: rnd() * 0.5, depthIdx: parent ? parent.depthIdx + 1 : 0
      };
      for (var f = 0; f < 6; f++) {
        var fa = f >> 1, ua = fa === 2 ? 0 : fa + 1, va = fa === 0 ? 2 : fa - 1;
        c.faces.push(makeFace(rnd, Rv[ua], Rv[va], Rv[fa], tb, (rnd() * 2 - 1) * 14));
      }
      cubes.push(c);
      return c;
    }
    var e0 = rnd() < 0.5 ? (rnd() * 3) | 0 : -1;
    var seedRv = [1, 1, 1];
    if (e0 >= 0 && e0 < 2) seedRv[e0] = 1.18 + rnd() * 0.22;
    newCube(seedRv, [0, 0, 0], -1, 0, 0, null);
    cubes[0].b = 0; cubes[0].span = 0.34;
    var target = 11 + Math.floor(rnd() * 5);
    var tries = 0;
    // 向きの重み： 0:+x 1:-x 2:+y 3:-y 4:+z 5:-z
    var dirW = [0.9, 0.9, 0.9, 0.9, 0.1, 1.2];
    var dirSum = dirW.reduce(function (a, b) { return a + b; }, 0);
    while (cubes.length < target + 1 && tries < 1500) {
      tries++;
      var tot = 0, i;
      for (i = 0; i < cubes.length; i++) tot += cubes[i].R * cubes[i].R;
      var pick = rnd() * tot, P = cubes[0];
      for (i = 0; i < cubes.length; i++) { pick -= cubes[i].R * cubes[i].R; if (pick <= 0) { P = cubes[i]; break; } }
      if (P.R < 0.34) continue;
      var dr = rnd() * dirSum, dir = 0;
      for (i = 0; i < 6; i++) { dr -= dirW[i]; if (dr <= 0) { dir = i; break; } }
      var axis = dir >> 1, sg = (dir & 1) ? -1 : 1;
      var R = Math.max(0.28, P.R * (0.5 + rnd() * 0.45));
      var Rv = [R, R, R];
      if (rnd() < 0.4) { var ea = (rnd() * 3) | 0; Rv[ea] = R * (1.15 + rnd() * 0.45); }
      var cF = [P.cF[0], P.cF[1], P.cF[2]];
      var cp = P.cF[axis] + sg * P.Rv[axis];
      cF[axis] = cp + sg * Rv[axis];
      for (var o = 0; o < 3; o++) {
        if (o === axis) continue;
        var m = rnd(), side = rnd() < 0.5 ? -1 : 1;
        var PR = P.Rv[o], CR = Rv[o];
        if (m < 0.55) cF[o] = P.cF[o] + side * Math.abs(PR - CR);                    // 端をそろえる（階段）
        else if (m < 0.8) cF[o] = P.cF[o] + side * (PR - CR * 0.3) * (0.6 + 0.4 * rnd()); // はみ出す
        else cF[o] = P.cF[o] + (rnd() * 2 - 1) * Math.max(0, PR - CR);
      }
      var cand = { cF: cF, Rv: Rv };
      var ok = true;
      for (i = 0; i < cubes.length; i++) if (boxesOverlap(cand, cubes[i], 1e-3)) { ok = false; break; }
      if (!ok) continue;
      if (Math.abs(cF[0]) + Rv[0] > 2.1 || Math.abs(cF[1]) + Rv[1] > 2.1) continue;
      if (cF[2] + Rv[2] > 1.1 || cF[2] - Rv[2] < -3.0) continue;
      var nc = newCube(Rv, cF, axis, sg, cp, P);
      nc.b = P.b + P.span * 0.93 + rnd() * 0.04;
      nc.span = 0.2 + 0.16 * R + rnd() * 0.05;
    }
    var maxEnd = 0;
    cubes.forEach(function (c) { maxEnd = Math.max(maxEnd, c.b + c.span); });
    cubes.forEach(function (c) { c.b /= maxEnd; c.span /= maxEnd; });
    var mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    cubes.forEach(function (c) {
      for (var a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], c.cF[a] - c.Rv[a]); mx[a] = Math.max(mx[a], c.cF[a] + c.Rv[a]); }
    });
    return { seed: seed, cubes: cubes, bmin: mn, bmax: mx, G: 0 };
  };

  function easeOut(t) { t = 1 - t; return 1 - t * t * t; }

  F58.growCrystal = function (X, G) {
    X.G = G;
    var cs = X.cubes;
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i];
      var t = (G - c.b) / c.span;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      var s = easeOut(t);
      if (c.axis < 0) s = 0.06 + 0.94 * s; // 種結晶ははじめから小さくある
      c.s = s; c.r = s * c.R;
      c.c[0] = c.cF[0]; c.c[1] = c.cF[1]; c.c[2] = c.cF[2];
      if (c.axis >= 0) c.c[c.axis] = c.cp + c.sg * s * c.Rv[c.axis];
    }
  };

  // ---------- 描画 ----------
  var PX = new Float64Array(16), PY = new Float64Array(16), PZ = new Float64Array(16);
  var QX = new Float64Array(32), QY = new Float64Array(32);
  var clipOn = false, clipZ = 0, clipDir = 1;
  var CX, CY, CZ, nx, ny, nz, ux, uy, uz, vx, vy, vz;

  function V(i, u, v, e) {
    PX[i] = CX + e * nx + u * ux + v * vx;
    PY[i] = CY + e * ny + u * uy + v * vy;
    PZ[i] = CZ + e * nz + u * uz + v * vz;
  }
  // 面の外枠（画面上の凸四角形）で切り抜くための半平面
  var FCX = new Float64Array(4), FCY = new Float64Array(4), FEX = new Float64Array(4), FEY = new Float64Array(4);
  var faceClip = false;
  var BX = new Float64Array(40), BY = new Float64Array(40);
  function setFaceClip(n) {
    // PX,PY の 0..3 を外枠として保存（向きをそろえる）
    var cr = (PX[1] - PX[0]) * (PY[2] - PY[0]) - (PY[1] - PY[0]) * (PX[2] - PX[0]);
    var sgn = cr >= 0 ? 1 : -1;
    for (var i = 0; i < 4; i++) {
      var j = (i + 1) & 3;
      FCX[i] = PX[i]; FCY[i] = PY[i];
      FEX[i] = (PX[j] - PX[i]) * sgn; FEY[i] = (PY[j] - PY[i]) * sgn;
    }
  }
  function addPoly(ctx, n) {
    var i, m, ax = PX, ay = PY;
    m = n;
    if (clipOn) {
      m = 0;
      for (i = 0; i < n; i++) {
        var j = i + 1 === n ? 0 : i + 1;
        var a = (PZ[i] - clipZ) * clipDir, b = (PZ[j] - clipZ) * clipDir;
        if (a >= 0) { QX[m] = PX[i]; QY[m] = PY[i]; m++; }
        if ((a >= 0) !== (b >= 0)) {
          var t = a / (a - b);
          QX[m] = PX[i] + (PX[j] - PX[i]) * t; QY[m] = PY[i] + (PY[j] - PY[i]) * t; m++;
        }
      }
      if (m < 3) return false;
      ax = QX; ay = QY;
    }
    if (faceClip) {
      for (var e = 0; e < 4; e++) {
        var ex = FEX[e], ey = FEY[e], fx = FCX[e], fy = FCY[e];
        var ox = ax === BX ? QX : BX, oy = ax === BX ? QY : BY;
        var k = 0;
        for (i = 0; i < m; i++) {
          var i2 = i + 1 === m ? 0 : i + 1;
          var d0 = ex * (ay[i] - fy) - ey * (ax[i] - fx);
          var d1 = ex * (ay[i2] - fy) - ey * (ax[i2] - fx);
          if (d0 >= 0) { ox[k] = ax[i]; oy[k] = ay[i]; k++; }
          if ((d0 >= 0) !== (d1 >= 0)) {
            var tt = d0 / (d0 - d1);
            ox[k] = ax[i] + (ax[i2] - ax[i]) * tt; oy[k] = ay[i] + (ay[i2] - ay[i]) * tt; k++;
          }
        }
        m = k; ax = ox; ay = oy;
        if (m < 3) return false;
      }
    }
    ctx.moveTo(ax[0], ay[0]);
    for (i = 1; i < m; i++) ctx.lineTo(ax[i], ay[i]);
    ctx.closePath();
    return true;
  }
  function rectAt(u0, u1, v0, v1, e) { V(0, u0, v0, e); V(1, u1, v0, e); V(2, u1, v1, e); V(3, u0, v1, e); }

  // 色計算
  var fwd = [0, 1, 0];
  var AXW = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; // 結晶の各軸（ワールド・単位ベクトル）
  var tE = [0, 0, 0], tF = [0, 0, 0];
  var shadeLum = 0, gDim = 1, gMir = false, gSat = 1;
  function shade(a, sg, jb, jc, d, ao) {
    // 法線 = sg*AXW[a] + jb*AXW[b] + jc*AXW[c]
    var b = a === 2 ? 0 : a + 1, c = a === 0 ? 2 : a - 1;
    var A = AXW[a], B = AXW[b], C = AXW[c];
    var n0 = sg * A[0] + jb * B[0] + jc * C[0];
    var n1 = sg * A[1] + jb * B[1] + jc * C[1];
    var n2 = sg * A[2] + jb * B[2] + jc * C[2];
    var il = 1 / Math.sqrt(n0 * n0 + n1 * n1 + n2 * n2);
    n0 *= il; n1 *= il; n2 *= il;
    var dn = fwd[0] * n0 + fwd[1] * n1 + fwd[2] * n2;
    var cosI = -dn; if (cosI < 0.03) cosI = 0.03;
    var rx = fwd[0] - 2 * dn * n0, ry = fwd[1] - 2 * dn * n1, rz = fwd[2] - 2 * dn * n2;
    if (gMir) rz = -rz;
    F58.envAt(rx, ry, rz, tE);
    F58.film(d * F58.cosT(cosI), tF);
    var k = ao * gDim;
    var amb = 0.05 + 0.04 * n2;
    var r = tF[0] * (tE[0] + amb) * k, g = tF[1] * (tE[1] + amb) * k, bl = tF[2] * (tE[2] + amb) * k;
    shadeLum = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    return F58.rgbStr(r, g, bl);
  }

  // 法線は面の軸そのまま、アルファ付き
  function shadeA(a, sg, d, alpha) {
    var A = AXW[a];
    var n0 = sg * A[0], n1 = sg * A[1], n2 = sg * A[2];
    var dn = fwd[0] * n0 + fwd[1] * n1 + fwd[2] * n2;
    var cosI = -dn; if (cosI < 0.03) cosI = 0.03;
    F58.envAt(fwd[0] - 2 * dn * n0, fwd[1] - 2 * dn * n1, fwd[2] - 2 * dn * n2, tE);
    F58.film(Math.max(0, d) * F58.cosT(cosI), tF);
    var amb = 0.05 + 0.04 * n2;
    return F58.rgbStr(tF[0] * (tE[0] + amb), tF[1] * (tE[1] + amb), tF[2] * (tE[2] + amb), alpha);
  }

  var order = [], indeg = [], adj = [];
  // 立方体の描画順（奥→手前）。分離軸で前後を決めて位相ソート。
  function sortCubes(list, dl) {
    var n = list.length, i, j, a;
    for (i = 0; i < n; i++) { indeg[i] = 0; adj[i] = adj[i] || []; adj[i].length = 0; }
    for (i = 0; i < n; i++) {
      var A = list[i];
      for (j = i + 1; j < n; j++) {
        var B = list[j];
        var vote = 0; // +1: i を先に, -1: j を先に
        var conflict = false;
        for (a = 0; a < 3; a++) {
          var d = dl[a];
          if (d > -1e-5 && d < 1e-5) continue;
          var tol = 1e-3;
          var v = 0;
          var ar = A.s * A.Rv[a], br = B.s * B.Rv[a];
          if (A.c[a] + ar <= B.c[a] - br + tol) v = d > 0 ? -1 : 1;      // A が低い側
          else if (B.c[a] + br <= A.c[a] - ar + tol) v = d > 0 ? 1 : -1; // B が低い側
          if (v !== 0) {
            if (vote !== 0 && vote !== v) conflict = true;
            vote = v;
          }
        }
        if (conflict || vote === 0) continue;
        if (vote > 0) { adj[i].push(j); indeg[j]++; } else { adj[j].push(i); indeg[i]++; }
      }
    }
    order.length = 0;
    var done = new Array(n);
    for (var step = 0; step < n; step++) {
      var best = -1, bestD = -1e9;
      for (i = 0; i < n; i++) {
        if (done[i] || indeg[i] > 0) continue;
        if (list[i]._depth > bestD) { bestD = list[i]._depth; best = i; }
      }
      if (best < 0) { // 循環（まれ）→ 奥行きで
        for (i = 0; i < n; i++) if (!done[i] && list[i]._depth > bestD) { bestD = list[i]._depth; best = i; }
      }
      done[best] = true; order.push(list[best]);
      var ad = adj[best];
      for (var q = 0; q < ad.length; q++) indeg[ad[q]]--;
    }
    return order;
  }

  var visList = [];
  // o: { M:[9] (列優先: 列a = M[a*3..a*3+2]、ワールドへの局所軸ベクトル), T:[3], kc,
  //      clipZ, clipDir (0=なし), mirror:bool, dim, edges:bool, glints:[] }
  F58.drawCrystal = function (ctx, X, cam, o) {
    var S = cam.scale, ox = cam.ox, oy = cam.oy;
    var rg = cam.rgt, up = cam.upv;
    fwd = cam.fwd;
    var M = o.M, T = o.T, kc = o.kc;
    gDim = o.dim === undefined ? 1 : o.dim;
    gMir = !!o.mirror;
    var a, i;
    // 軸ベクトル：画面投影、奥行き、高さ
    var AX = [0, 0, 0], AY = [0, 0, 0], AD = [0, 0, 0], AZ = [0, 0, 0];
    for (a = 0; a < 3; a++) {
      var m0 = M[a * 3], m1 = M[a * 3 + 1], m2 = M[a * 3 + 2];
      AX[a] = S * (m0 * rg[0] + m1 * rg[1] + m2 * rg[2]);
      AY[a] = -S * (m0 * up[0] + m1 * up[1] + m2 * up[2]);
      AD[a] = m0 * fwd[0] + m1 * fwd[1] + m2 * fwd[2];
      AZ[a] = m2;
      AXW[a][0] = m0 / kc; AXW[a][1] = m1 / kc; AXW[a][2] = m2 / kc;
    }
    var pxPerUnit = S * kc;
    var useClip = o.clipDir ? true : false;
    clipZ = o.clipZ || 0; clipDir = o.clipDir || 1;

    visList.length = 0;
    var cs = X.cubes;
    for (i = 0; i < cs.length; i++) {
      var c = cs[i];
      if (c.r < 0.004) continue;
      var wx = T[0] + M[0] * c.c[0] + M[3] * c.c[1] + M[6] * c.c[2];
      var wy = T[1] + M[1] * c.c[0] + M[4] * c.c[1] + M[7] * c.c[2];
      var wz = T[2] + M[2] * c.c[0] + M[5] * c.c[1] + M[8] * c.c[2];
      c._wz = wz;
      c._depth = wx * fwd[0] + wy * fwd[1] + wz * fwd[2];
      c._sx = ox + S * (wx * rg[0] + wy * rg[1] + wz * rg[2]);
      c._sy = oy - S * (wx * up[0] + wy * up[1] + wz * up[2]);
      c._clip = false;
      if (useClip) {
        var ext = c.s * (c.Rv[0] * Math.abs(AZ[0]) + c.Rv[1] * Math.abs(AZ[1]) + c.Rv[2] * Math.abs(AZ[2]));
        var lo = (wz - ext - clipZ) * clipDir, hi = (wz + ext - clipZ) * clipDir;
        if (lo > hi) { var tt = lo; lo = hi; hi = tt; }
        if (hi <= 0) continue;          // 全部しずんでいる
        if (lo < 0) c._clip = true;     // 一部しずんでいる
      }
      visList.push(c);
    }
    if (!visList.length) return;
    var dl = [AD[0], AD[1], AD[2]];
    var list = sortCubes(visList, dl);

    var edges = o.edges !== false;
    var flat = !!o.flat;
    faceClip = false;
    var glints = o.glints;
    ctx.lineJoin = 'round';

    for (var ci = 0; ci < list.length; ci++) {
      var cube = list[ci];
      var R = cube.R, Rv = cube.Rv, s = cube.s;
      CX = cube._sx; CY = cube._sy; CZ = cube._wz;
      clipOn = cube._clip;
      var oxf = cube.ox;
      var eps = 0.65 / (R * pxPerUnit);
      var bigEnough = R * s * pxPerUnit > 22;
      for (var f = 0; f < 6; f++) {
        var fa = f >> 1, sg = (f & 1) ? -1 : 1;
        if (sg * AD[fa] >= -0.002) continue; // 裏向き
        var ua = fa === 2 ? 0 : fa + 1, va = fa === 0 ? 2 : fa - 1;
        var Rn = Rv[fa], Ru = Rv[ua], Rw = Rv[va];
        nx = Rn * sg * AX[fa]; ny = Rn * sg * AY[fa]; nz = Rn * sg * AZ[fa];
        ux = Ru * AX[ua]; uy = Ru * AY[ua]; uz = Ru * AZ[ua];
        vx = Rw * AX[va]; vy = Rw * AY[va]; vz = Rw * AZ[va];
        var F = cube.faces[f];
        var K = F.K, rects = F.rects, eta = F.eta, thick = F.thick, jit = F.jit;
        // 壁の見え方
        var wU0 = AD[ua] < 0, wU1 = AD[ua] > 0, wV0 = AD[va] < 0, wV1 = AD[va] > 0;
        var m = K + 1;
        for (var k = 1; k <= K; k++) if (eta[k] < s) { m = k; break; }
        var faceEdge = edges && !clipOn;
        if (flat) m = K + 1;
        // 面の外枠（画面上）で切り抜く：くぼみの奥が外枠からはみ出さないように
        rectAt(-s, s, -s, s, s);
        setFaceClip();
        if (m <= K) {
          faceClip = true;
          for (k = K; k >= m; k--) {
            var e = eta[k], k4 = k * 4;
            var u0 = rects[k4], u1 = rects[k4 + 1], v0 = rects[k4 + 2], v1 = rects[k4 + 3];
            // 段の上面（k<K なら穴あき）
            ctx.beginPath();
            rectAt(u0 - eps, u1 + eps, v0 - eps, v1 + eps, e);
            var okp = addPoly(ctx, 4);
            if (k < K) {
              var k5 = k4 + 4;
              rectAt(rects[k5], rects[k5 + 1], rects[k5 + 2], rects[k5 + 3], e);
              addPoly(ctx, 4);
            }
            if (okp) {
              ctx.fillStyle = shade(fa, sg, jit[k * 2], jit[k * 2 + 1], thick[k] * oxf, 1 - 0.028 * k);
              ctx.fill('evenodd');
              if (faceEdge && k < K) {
                ctx.beginPath();
                rectAt(rects[k4 + 4], rects[k4 + 5], rects[k4 + 6], rects[k4 + 7], e);
                addPoly(ctx, 4);
                ctx.strokeStyle = edgeStyle(shadeLum);
                ctx.lineWidth = 0.9;
                ctx.stroke();
              }
            }
            // 穴 k の壁（e から上の段まで）
            var eTop = (k - 1 >= m) ? eta[k - 1] : s;
            eTop += eps;
            var tw = thick[k] * oxf * 0.92, aoW = 1 - 0.028 * k - 0.05;
            var jb = jit[k * 2], jc = jit[k * 2 + 1];
            if (wU0) { ctx.beginPath(); V(0, u0, v0, e); V(1, u0, v1, e); V(2, u0, v1, eTop); V(3, u0, v0, eTop); if (addPoly(ctx, 4)) { ctx.fillStyle = shade(ua, 1, jb, jc, tw, aoW); ctx.fill(); } }
            if (wU1) { ctx.beginPath(); V(0, u1, v0, e); V(1, u1, v1, e); V(2, u1, v1, eTop); V(3, u1, v0, eTop); if (addPoly(ctx, 4)) { ctx.fillStyle = shade(ua, -1, jb, jc, tw, aoW); ctx.fill(); } }
            if (wV0) { ctx.beginPath(); V(0, u0, v0, e); V(1, u1, v0, e); V(2, u1, v0, eTop); V(3, u0, v0, eTop); if (addPoly(ctx, 4)) { ctx.fillStyle = shade(va, 1, jc, jb, tw, aoW); ctx.fill(); } }
            if (wV1) { ctx.beginPath(); V(0, u0, v1, e); V(1, u1, v1, e); V(2, u1, v1, eTop); V(3, u0, v1, eTop); if (addPoly(ctx, 4)) { ctx.fillStyle = shade(va, -1, jc, jb, tw, aoW); ctx.fill(); } }
          }
        }
        faceClip = false;
        // ふち（いちばん外の面）
        ctx.beginPath();
        rectAt(-s - eps, s + eps, -s - eps, s + eps, s);
        addPoly(ctx, 4);
        if (m <= K) {
          var m4 = m * 4;
          rectAt(rects[m4], rects[m4 + 1], rects[m4 + 2], rects[m4 + 3], s);
          addPoly(ctx, 4);
        }
        ctx.fillStyle = shade(fa, sg, jit[0], jit[1], thick[0] * oxf, 1);
        var rimLum = shadeLum;
        ctx.fill('evenodd');
        if (faceEdge) {
          ctx.beginPath();
          if (m <= K) {
            rectAt(rects[m * 4], rects[m * 4 + 1], rects[m * 4 + 2], rects[m * 4 + 3], s);
            addPoly(ctx, 4);
          }
          rectAt(-s, s, -s, s, s);
          addPoly(ctx, 4);
          ctx.strokeStyle = edgeStyle(rimLum);
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }
        // 面全体にうっすら光の帯（回すと面の上を流れる）
        if (bigEnough && !gMir && o.sheen !== false) {
          var key = F58.env.key;
          var Lu = key[0] * AXW[ua][0] + key[1] * AXW[ua][1] + key[2] * AXW[ua][2];
          var Lv = key[0] * AXW[va][0] + key[1] * AXW[va][1] + key[2] * AXW[va][2];
          var cpos = 0.5 + 0.42 * (Lu - Lv) + 0.12 * Math.sin(f * 1.9 + cube.depthIdx);
          var g0x = CX + s * (nx - ux + vx), g0y = CY + s * (ny - uy + vy);
          var g1x = CX + s * (nx + ux - vx), g1y = CY + s * (ny + uy - vy);
          var lg = ctx.createLinearGradient(g0x, g0y, g1x, g1y);
          var sa = (0.06 + 0.1 * Math.min(1, rimLum)) * (o.sheenA === undefined ? 1 : o.sheenA);
          // 膜の厚みが面の上でなだらかに変わる → 片側の色を少しずらす
          var shifted = oxf > 0.3 ? shadeA(fa, sg, thick[0] * oxf + 26 * (cube.depthIdx & 1 ? 1 : -1), 0.38) : 'rgba(0,0,0,0.14)';
          lg.addColorStop(0, cpos > 0.5 ? shifted : 'rgba(255,255,255,0)');
          lg.addColorStop(Math.max(0.01, Math.min(0.99, cpos - 0.3)), 'rgba(255,255,255,0)');
          lg.addColorStop(Math.max(0.02, Math.min(0.98, cpos)), 'rgba(255,253,248,' + sa.toFixed(3) + ')');
          lg.addColorStop(Math.max(0.03, Math.min(0.99, cpos + 0.3)), 'rgba(255,255,255,0)');
          lg.addColorStop(1, cpos > 0.5 ? 'rgba(255,255,255,0)' : shifted);
          ctx.fillStyle = lg;
          ctx.beginPath(); rectAt(-s, s, -s, s, s); addPoly(ctx, 4); ctx.fill();
        }
        if (glints && rimLum > 0.55 && s > 0.5) {
          var gu = (f & 2) ? 0.78 : -0.78, gv = (f & 4) || f === 1 ? -0.8 : 0.8;
          glints.push({ x: CX + s * (nx + gu * ux + gv * vx), y: CY + s * (ny + gu * uy + gv * vy), I: rimLum, R: R * pxPerUnit, id: cube.depthIdx * 7 + f });
        }
      }
    }
  };

  function edgeStyle(lum) {
    var a = 0.07 + Math.min(0.3, lum * 0.22);
    return 'rgba(255,252,246,' + a.toFixed(3) + ')';
  }

  // ワールド行列（列優先）を作る小道具
  F58.mat = {
    rotX: function (t) { var c = Math.cos(t), s = Math.sin(t); return [1, 0, 0, 0, c, s, 0, -s, c]; },
    rotY: function (t) { var c = Math.cos(t), s = Math.sin(t); return [c, 0, -s, 0, 1, 0, s, 0, c]; },
    rotZ: function (t) { var c = Math.cos(t), s = Math.sin(t); return [c, s, 0, -s, c, 0, 0, 0, 1]; },
    mul: function (A, B) { // A*B（列優先）
      var C = new Array(9);
      for (var col = 0; col < 3; col++) for (var row = 0; row < 3; row++) {
        C[col * 3 + row] = A[row] * B[col * 3] + A[3 + row] * B[col * 3 + 1] + A[6 + row] * B[col * 3 + 2];
      }
      return C;
    },
    apply: function (A, v) {
      return [A[0] * v[0] + A[3] * v[1] + A[6] * v[2], A[1] * v[0] + A[4] * v[1] + A[7] * v[2], A[2] * v[0] + A[5] * v[1] + A[8] * v[2]];
    },
    scale: function (A, k) { return A.map(function (x) { return x * k; }); }
  };
})();
