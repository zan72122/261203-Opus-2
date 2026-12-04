/* f68 枯山水の砂紋 — 白砂利の高さ場・陰影・粒テクスチャ・熊手の彫り込み */
'use strict';
(function () {
  var F = window.F68, U = F.U;

  // 低い太陽で砂利の稜線に落ちる影を見るためのステップ数
  var SHK = 6;

  function Sand(L, G) {
    this.L = L; this.G = G;
    var c = this.c = L.cell;
    var gw = this.gw = Math.ceil(L.gW / c) + 1;
    var gh = this.gh = Math.ceil(L.gH / c) + 1;
    var n = this.n = gw * gh;
    this.H = new Float32Array(n);
    this.alb = new Float32Array(n);
    this.rough = new Float32Array(n);
    this.mask = new Uint8Array(n);
    this.phi = new Float32Array(n);
    this.ideal = new Float32Array(n);
    this.raked = new Uint8Array(n);
    this.rakedCount = 0; this.sandCount = 0;
    // 遊びの状態：q=筋の出来（0なし 1汚れ 2ふつう 3きれい）、wet=濡れ具合、foot=足あと、block=置き石の下
    this.q = new Uint8Array(n);
    this.wet = new Float32Array(n);
    this.foot = new Uint8Array(n);
    this.block = new Uint8Array(n);
    this.res = null;            // いまいちの時に残す乱れ
    this.stones = [];           // 砂の上に置かれた石 {x,y,r}（CSS px）
    this.wetAny = false; this.wetCursor = 0;

    // 砂紋の寸法（セル単位）
    this.sC = G.s / c;
    this.A = this.sC * 0.105;          // 砂紋の振幅
    this.halfWc = 3 * this.sC;         // 熊手半幅（6本歯）
    this.fallC = 0.7 * this.sC;
    this.mossC = 5.5 / c;              // 苔山の高さ

    this.shCv = U.makeCanvas(gw, gh);
    this.shCtx = this.shCv.getContext('2d');
    this.img = this.shCtx.createImageData(gw, gh);
    this.d32 = new Uint32Array(this.img.data.buffer);

    var k = L.k;
    this.ck = c * k;
    this.cv = U.makeCanvas(Math.round(L.gW * k), Math.round(L.gH * k));
    this.ctx = this.cv.getContext('2d', { alpha: false });
    this.ctx.imageSmoothingEnabled = true;

    this.TS = 24;
    this.tx = Math.ceil(gw / this.TS); this.ty = Math.ceil(gh / this.TS);
    this.tiles = new Uint8Array(this.tx * this.ty);
    this.anyDirty = false;

    this.shOx = new Int32Array(SHK); this.shOy = new Int32Array(SHK); this.shRise = new Float32Array(SHK);
    this.lut = new Uint8Array(2048);
    for (var i = 0; i < 2048; i++) {
      var v = i / 512;
      var t = v < 0.8 ? v : 1 - 0.2 * Math.exp(-(v - 0.8) / 0.2);
      this.lut[i] = Math.round(U.clamp(t, 0, 1) * 255);
    }

    this.grainCv = makeGrain(L, 7);
    this.grainPat = this.ctx.createPattern(this.grainCv, 'repeat');

    this.initStatic();
  }

  // ---- 粒（白川砂の粒）テクスチャ：ボロノイで一粒ずつ ----
  function makeGrain(L, seed) {
    var k = L.k;
    var T = 640;
    var g0 = Math.max(2.4, 2.25 * k);
    var n = Math.max(16, Math.round(T / g0));
    var g = T / n;
    var rnd = U.rng(seed * 7919 + 13);
    var N = n * n;
    var ox = new Float32Array(N), oy = new Float32Array(N);
    var cr = new Float32Array(N), cg = new Float32Array(N), cb = new Float32Array(N), low = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      ox[i] = (0.12 + 0.76 * rnd()) * g;
      oy[i] = (0.12 + 0.76 * rnd()) * g;
      var p = rnd(), br = 0.95 + 0.05 * rnd(), r, gg, b;
      if (p < 0.64) { r = 1.0; gg = 0.99; b = 0.965; }
      else if (p < 0.79) { r = 1.0; gg = 0.965; b = 0.91; }
      else if (p < 0.91) { br *= 0.94; r = 0.97; gg = 0.97; b = 0.965; }
      else if (p < 0.975) { br *= 0.85; r = 0.95; gg = 0.95; b = 0.95; }
      else { br = 0.6 + 0.12 * rnd(); r = 0.95; gg = 0.94; b = 0.93; }
      cr[i] = r * br; cg[i] = gg * br; cb[i] = b * br; low[i] = rnd() < 0.18 ? 0.93 : 1;
    }
    var cv = U.makeCanvas(T, T);
    var ctx = cv.getContext('2d');
    var img = ctx.createImageData(T, T);
    var d = img.data;
    var lx = -0.70, ly = -0.71;
    var invg = 1 / g;
    for (var y = 0; y < T; y++) {
      var gy = Math.floor((y + 0.5) * invg);
      for (var x = 0; x < T; x++) {
        var gx = Math.floor((x + 0.5) * invg);
        var b1 = 1e9, b2 = 1e9, bi = 0, bx = 0, by = 0;
        for (var yy = -1; yy <= 1; yy++) {
          var cy = gy + yy, wy = (cy + n) % n;
          for (var xx = -1; xx <= 1; xx++) {
            var cx = gx + xx, wx = (cx + n) % n;
            var id = wy * n + wx;
            var px = cx * g + ox[id], py = cy * g + oy[id];
            var dx = x + 0.5 - px, dy = y + 0.5 - py;
            var dd = dx * dx + dy * dy;
            if (dd < b1) { b2 = b1; b1 = dd; bi = id; bx = dx; by = dy; }
            else if (dd < b2) b2 = dd;
          }
        }
        var e = Math.sqrt(b2) - Math.sqrt(b1);
        var rx = bx * invg * 1.7, ry = by * invg * 1.7;
        var rl = Math.sqrt(rx * rx + ry * ry) + 1e-4;
        var dl = (rx * lx + ry * ly) / rl;          // +: 光の側
        var sh = 0.97 + 0.08 * (rx * lx + ry * ly) - 0.05 * rl * rl;
        var ef = e < 1.7 ? e / 1.7 : 1;
        var gap = 1 - (1 - ef) * (dl < 0 ? 0.3 * (0.4 - 0.6 * dl) + 0.08 : 0.08);
        var m = sh * gap * low[bi];
        var o = (y * T + x) * 4;
        d[o] = U.clamp(cr[bi] * m * 255, 0, 255);
        d[o + 1] = U.clamp(cg[bi] * m * 255, 0, 255);
        d[o + 2] = U.clamp(cb[bi] * m * 255, 0, 255);
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  }

  // ---- 静的な場：島からの距離 phi、マスク、粗さ、アルベド、理想の砂紋 ----
  Sand.prototype.initStatic = function () {
    var gw = this.gw, gh = this.gh, c = this.c, G = this.G;
    var phi = this.phi, mask = this.mask, rough = this.rough, alb = this.alb;
    var f1 = U.noiseField(gw, gh, 1.7, 91), f2 = U.noiseField(gw, gh, 60 / c, 92), f3 = U.noiseField(gw, gh, 14 / c, 93);
    var rnd = U.rng(5);
    var cnt = 0, maxPhi = 0;
    for (var y = 0; y < gh; y++) {
      for (var x = 0; x < gw; x++) {
        var i = y * gw + x;
        var wx = (x + 0.5) * c, wy = (y + 0.5) * c;
        var p = G.phiAt(wx, wy);
        phi[i] = p;
        if (p >= 0) { mask[i] = 1; cnt++; if (p > maxPhi) maxPhi = p; }
        rough[i] = f1[i] * 0.16 + (rnd() - 0.5) * 0.1;
        alb[i] = 0.985 + f2[i] * 0.022 + f3[i] * 0.012;
      }
    }
    this.sandCount = cnt; this.maxPhi = maxPhi;
    this.buildIdeal();
    this.buildBuckets();
  };

  Sand.prototype.mossHeight = function (p) {
    return this.mossC * U.smooth(0, 16, -p);
  };

  Sand.prototype.buildIdeal = function () {
    var gw = this.gw, gh = this.gh, c = this.c, G = this.G;
    var phi = this.phi, ideal = this.ideal, rough = this.rough, block = this.block;
    var A = this.A, s = G.s, Wz = G.Wz, tp = Math.PI * 2 / s;
    var y0 = G.cy;
    var st = this.stones, ns = st.length, WzS = 3 * s;
    block.fill(0);
    for (var y = 0; y < gh; y++) {
      var wy = (y + 0.5) * c;
      var line = A * Math.cos(tp * (wy - y0));
      for (var x = 0; x < gw; x++) {
        var i = y * gw + x, p = phi[i];
        if (p < 0) { ideal[i] = this.mossHeight(p); continue; }
        var wx = (x + 0.5) * c;
        // いちばん「輪の内側に深くいる」中心を選ぶ（島または置き石）
        var dC = p, wzC = Wz, isl = true, best = p - Wz;
        for (var j = 0; j < ns; j++) {
          var o = st[j], ds = Math.sqrt((wx - o.x) * (wx - o.x) + (wy - o.y) * (wy - o.y)) - o.r * 1.08;
          if (ds < -o.r * 0.18) block[i] = 1;
          if (ds - WzS < best) { best = ds - WzS; dC = ds < 0 ? 0 : ds; wzC = WzS; isl = false; }
        }
        var v;
        if (dC <= wzC) v = A * Math.cos(tp * dC);
        else {
          var w = U.smooth(wzC, wzC + 0.75 * s, dC);
          v = A * (1 - w) + line * w;
        }
        // 苔・石の縁はわずかに砂が寄る
        if (dC < 0.3 * s) v = v * U.smooth(0, 0.3 * s, dC) + A * 0.7 * (1 - U.smooth(0, 0.3 * s, dC));
        void isl;
        ideal[i] = v + rough[i];
      }
    }
  };

  Sand.prototype.setStones = function (list) {
    this.stones = list.slice();
    this.buildIdeal();
  };

  // 波の伝播用に phi でセルをバケツ分け
  Sand.prototype.buildBuckets = function () {
    var n = this.n, phi = this.phi, mask = this.mask, c = this.c;
    var nb = Math.floor(this.maxPhi / c) + 2;
    var start = new Int32Array(nb + 1), i, b;
    for (i = 0; i < n; i++) if (mask[i]) start[Math.floor(phi[i] / c) + 1]++;
    for (b = 0; b < nb; b++) start[b + 1] += start[b];
    var fill = start.slice(0, nb);
    var idx = new Int32Array(this.sandCount);
    for (i = 0; i < n; i++) if (mask[i]) { b = Math.floor(phi[i] / c); idx[fill[b]++] = i; }
    this.bStart = start; this.bIdx = idx; this.nb = nb;
  };

  // ---- 乱れた庭（デコボコ）の生成 ----
  Sand.prototype.genMessy = function (seed) {
    var gw = this.gw, gh = this.gh, c = this.c, H = this.H, rough = this.rough, mask = this.mask, phi = this.phi;
    var S = this.L.S / c, A = this.A, sC = this.sC;
    var rnd = U.rng(seed);
    var n1 = U.noiseField(gw, gh, S * 0.1, seed + 1);
    var n2 = U.noiseField(gw, gh, S * 0.035, seed + 2);
    var n3 = U.noiseField(gw, gh, 4.2, seed + 3);
    var n4 = U.noiseField(gw, gh, S * 0.06, seed + 4);
    var i, x, y;
    for (i = 0; i < this.n; i++) {
      H[i] = n1[i] * 4.2 + n2[i] * 1.9 + n3[i] * 0.6 + rough[i] * 1.6;
    }
    // 昔の砂紋のなごり（崩れかけ）
    var np = 7;
    for (var pI = 0; pI < np; pI++) {
      var pcx = rnd() * gw, pcy = rnd() * gh, pr = S * (0.1 + rnd() * 0.16);
      var arc = rnd() < 0.45, ang = rnd() * Math.PI, ca = Math.cos(ang), sa = Math.sin(ang);
      var acx = pcx + Math.cos(ang) * pr * 1.6, acy = pcy + Math.sin(ang) * pr * 1.6;
      var x0 = Math.max(0, Math.floor(pcx - pr)), x1 = Math.min(gw - 1, Math.ceil(pcx + pr));
      var y0 = Math.max(0, Math.floor(pcy - pr)), y1 = Math.min(gh - 1, Math.ceil(pcy + pr));
      for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
        i = y * gw + x;
        var dd = Math.hypot(x - pcx, y - pcy) / pr;
        if (dd >= 1) continue;
        var er = U.smooth(-0.15, 0.45, n4[i] + 0.25 - dd * 0.6);
        var m = U.smooth(1, 0.45, dd) * er;
        if (m <= 0.01) continue;
        var q = arc ? Math.hypot(x - acx, y - acy) : (x * -sa + y * ca);
        var pat = A * 0.9 * Math.cos(2 * Math.PI * q / sC);
        H[i] += (pat + n1[i] * 1.2 + rough[i] - H[i]) * m * 0.85;
      }
    }
    // 引きずった跡と、その先の小山
    for (var sI = 0; sI < 6; sI++) {
      var sx = rnd() * gw, sy = rnd() * gh, sa2 = rnd() * Math.PI * 2;
      var len = S * (0.08 + rnd() * 0.14), wid = S * (0.022 + rnd() * 0.025), bend = (rnd() - 0.5) * 0.02;
      var steps = Math.ceil(len);
      for (var st = 0; st <= steps; st++) {
        var t = st / steps;
        sa2 += bend;
        sx += Math.cos(sa2); sy += Math.sin(sa2);
        var depth = 1.3 * Math.sin(Math.PI * Math.min(1, t * 1.3)) * (t < 0.92 ? 1 : 0);
        var pile = t > 0.9 ? 1.8 * U.smooth(0.9, 1, t) : 0;
        this._dab(sx, sy, wid, -depth * 0.12, pile * 0.14);
      }
    }
    // 小さなくぼみと盛り上がり
    for (var kI = 0; kI < 60; kI++) {
      this._bump(rnd() * gw, rnd() * gh, 3.5 + rnd() * 7, (rnd() - 0.55) * 1.5);
    }
    // ねこの足あと（庭を横切る）と人の足あと
    this._pawTrail(rnd);
    this._footTrail(rnd);
    // 島（苔）の高さ
    for (i = 0; i < this.n; i++) if (!mask[i]) H[i] = this.mossHeight(phi[i]);
    for (i = 0; i < this.n; i++) this.raked[i] = 0;
    this.rakedCount = 0;
    this.q.fill(0); this.wet.fill(0); this.foot.fill(0); this.res = null; this.wetAny = false;
  };

  Sand.prototype._dab = function (cx, cy, r, d, pile) {
    var gw = this.gw, gh = this.gh, H = this.H;
    var x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(gw - 1, Math.ceil(cx + r));
    var y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(gh - 1, Math.ceil(cy + r));
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      var q = Math.hypot(x - cx, y - cy) / r;
      if (q >= 1) continue;
      var f = 1 - q * q;
      H[y * gw + x] += d * f + pile * f;
    }
  };

  Sand.prototype._bump = function (cx, cy, r, amp) {
    var gw = this.gw, gh = this.gh, H = this.H;
    var x0 = Math.max(0, Math.floor(cx - r * 1.4)), x1 = Math.min(gw - 1, Math.ceil(cx + r * 1.4));
    var y0 = Math.max(0, Math.floor(cy - r * 1.4)), y1 = Math.min(gh - 1, Math.ceil(cy + r * 1.4));
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      var q = Math.hypot(x - cx, y - cy) / r;
      if (q >= 1.4) continue;
      // くぼみの縁は少し盛り上がる
      var f = q < 1 ? (1 - q * q) * (1 - q * q) : 0;
      var rim = amp < 0 ? -amp * 0.35 * Math.exp(-Math.pow((q - 1.05) / 0.2, 2)) : 0;
      H[y * gw + x] += amp * f + rim;
    }
  };

  Sand.prototype._pawTrail = function (rnd) {
    var c = this.c, gw = this.gw, gh = this.gh;
    var stride = 30 / c * (this.L.S / 900) + 8;
    var pad = Math.max(2.2, 6.5 / c * (this.L.S / 900));
    var x = -5, y = gh * (0.15 + rnd() * 0.2);
    var ang = 0.25 + rnd() * 0.3;
    var side = 1;
    for (var i = 0; i < 40; i++) {
      ang += (rnd() - 0.5) * 0.12;
      x += Math.cos(ang) * stride * 0.5; y += Math.sin(ang) * stride * 0.5;
      if (x > gw + 5 || y > gh + 5) break;
      var nx = -Math.sin(ang), ny = Math.cos(ang);
      var px = x + nx * side * pad * 1.3, py = y + ny * side * pad * 1.3;
      side = -side;
      if (this.G.phiAt(px * c, py * c) < 6) continue;
      // 肉球と指
      this._bump(px, py, pad * 1.05, -1.1);
      for (var t = 0; t < 4; t++) {
        var a2 = ang + (t - 1.5) * 0.42;
        this._bump(px + Math.cos(a2) * pad * 1.55, py + Math.sin(a2) * pad * 1.55, pad * 0.48, -0.9);
      }
    }
  };

  // 人が庭を横切った足あと（くつ底のくぼみ＋ふちの盛り上がり）
  Sand.prototype._footTrail = function (rnd) {
    var c = this.c, gw = this.gw, gh = this.gh, H = this.H, S = this.L.S / c;
    var len = S * 0.075, wid = S * 0.028, stride = S * 0.2;
    var x = gw * (0.15 + rnd() * 0.25), y = gh + 2, ang = -Math.PI / 2 + (rnd() - 0.5) * 0.5;
    var side = 1;
    for (var n = 0; n < 12; n++) {
      ang += (rnd() - 0.5) * 0.18;
      x += Math.cos(ang) * stride * 0.5; y += Math.sin(ang) * stride * 0.5;
      if (y < -10 || x < -10 || x > gw + 10) break;
      var ca = Math.cos(ang), sa = Math.sin(ang);
      var px = x - sa * side * wid * 0.9, py = y + ca * side * wid * 0.9;
      side = -side;
      if (this.G.phiAt(px * c, py * c) < 10) continue;
      var R = len * 0.75;
      var x0 = Math.max(0, Math.floor(px - R)), x1 = Math.min(gw - 1, Math.ceil(px + R));
      var y0 = Math.max(0, Math.floor(py - R)), y1 = Math.min(gh - 1, Math.ceil(py + R));
      for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) {
        var dx = xx - px, dy = yy - py;
        var u = dx * ca + dy * sa, v = -dx * sa + dy * ca;   // u: 進む向き
        var hw = wid * 0.5 * (u > 0 ? 1 - 0.3 * Math.pow(u / (len * 0.5), 2) : 0.78);
        var q = Math.sqrt(Math.pow(u / (len * 0.5), 2) + Math.pow(v / Math.max(0.5, hw), 2));
        var i = yy * gw + xx;
        var heel = u < -len * 0.08 && u > -len * 0.2 ? 0.55 : 1;
        if (q < 1.05) H[i] += -1.5 * U.smooth(1.05, 0.45, q) * heel;
        if (q > 0.85 && q < 1.6) H[i] += 0.55 * Math.exp(-Math.pow((q - 1.15) / 0.18, 2));
      }
    }
  };

  Sand.prototype.applyIdealAll = function () {
    this.H.set(this.ideal);
  };

  Sand.prototype.resetRaked = function () {
    this.raked.fill(0); this.rakedCount = 0;
  };

  // ---- 光 ----
  Sand.prototype.setLight = function (Lt) {
    var ce = Math.cos(Lt.elev), se = Math.sin(Lt.elev);
    var hx = Math.cos(Lt.az), hy = Math.sin(Lt.az);
    this.Lx = hx * ce; this.Ly = hy * ce; this.Lz = se;
    var tanE = se / ce;
    var m = Math.max(Math.abs(hx), Math.abs(hy));
    for (var kk = 0; kk < SHK; kk++) {
      var d = (kk + 1) / m;
      var ox = Math.round(hx * d), oy = Math.round(hy * d);
      this.shOx[kk] = ox; this.shOy[kk] = oy;
      this.shRise[kk] = Math.sqrt(ox * ox + oy * oy) * tanE;
    }
    this.sunR = Lt.sun[0]; this.sunG = Lt.sun[1]; this.sunB = Lt.sun[2];
    this.skyR = Lt.sky[0]; this.skyG = Lt.sky[1]; this.skyB = Lt.sky[2];
  };

  // ---- 陰影計算（セル矩形） ----
  Sand.prototype.shadeRect = function (x0, y0, x1, y1) {
    var H = this.H, gw = this.gw, gh = this.gh, d32 = this.d32, alb = this.alb, lut = this.lut, wet = this.wet;
    var Lx = this.Lx, Ly = this.Ly, Lz = this.Lz;
    var sr = this.sunR, sg = this.sunG, sb = this.sunB, kr = this.skyR, kg = this.skyG, kb = this.skyB;
    var ox = this.shOx, oy = this.shOy, rise = this.shRise;
    var NS = 0.5;
    for (var y = y0; y < y1; y++) {
      var up = y > 0 ? gw : 0, dn = y < gh - 1 ? gw : 0;
      var up2 = y > 1 ? 2 * gw : up, dn2 = y < gh - 2 ? 2 * gw : dn;
      for (var x = x0; x < x1; x++) {
        var i = y * gw + x;
        var h = H[i];
        var l = x > 0 ? 1 : 0, r = x < gw - 1 ? 1 : 0;
        var nx = -(H[i + r] - H[i - l]) * NS, ny = -(H[i + dn] - H[i - up]) * NS;
        var inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
        var ndl = (nx * Lx + ny * Ly + Lz) * inv;
        if (ndl < 0) ndl = 0;
        var sh = 0;
        for (var kk = 0; kk < SHK; kk++) {
          var sx = x + ox[kk], sy = y + oy[kk];
          if (sx < 0 || sy < 0 || sx >= gw || sy >= gh) break;
          var t = H[sy * gw + sx] - h - rise[kk];
          if (t > sh) sh = t;
        }
        var sf = sh >= 0.9 ? 0.12 : 1 - sh * 0.977;
        var l2 = x > 1 ? 2 : l, r2 = x < gw - 2 ? 2 : r;
        var lap = (H[i - l2] + H[i + r2] + H[i - up2] + H[i + dn2]) * 0.25 - h;
        var ao = 1 - lap * 0.16;
        if (ao < 0.74) ao = 0.74; else if (ao > 1.07) ao = 1.07;
        var a = alb[i], ar = a, ag = a, ab = a, wv = wet[i];
        if (wv > 0.003) { ar = a * (1 - 0.40 * wv); ag = a * (1 - 0.37 * wv); ab = a * (1 - 0.30 * wv); }
        var dif = ndl * sf, amb = (0.55 + 0.45 * inv) * ao;
        var ri = (ar * (sr * dif + kr * amb) * 512) | 0;
        var gi = (ag * (sg * dif + kg * amb) * 512) | 0;
        var bi = (ab * (sb * dif + kb * amb) * 512) | 0;
        if (ri > 2047) ri = 2047; if (gi > 2047) gi = 2047; if (bi > 2047) bi = 2047;
        d32[i] = 0xff000000 | (lut[bi] << 16) | (lut[gi] << 8) | lut[ri];
      }
    }
  };

  // ---- ダーティタイル管理 ----
  Sand.prototype.markDirty = function (x0, y0, x1, y1) {
    var m = SHK + 2, TS = this.TS;
    x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m);
    x1 = Math.min(this.gw - 1, x1 + m); y1 = Math.min(this.gh - 1, y1 + m);
    if (x0 > x1 || y0 > y1) return;
    var tx0 = (x0 / TS) | 0, tx1 = (x1 / TS) | 0, ty0 = (y0 / TS) | 0, ty1 = (y1 / TS) | 0;
    for (var ty = ty0; ty <= ty1; ty++) for (var tx = tx0; tx <= tx1; tx++) this.tiles[ty * this.tx + tx] = 1;
    this.anyDirty = true;
  };
  Sand.prototype.markAll = function () { this.tiles.fill(1); this.anyDirty = true; };
  Sand.prototype.markRows = function (y0, y1) { this.markDirty(0, y0, this.gw - 1, y1); };

  Sand.prototype.flush = function () {
    if (!this.anyDirty) return 0;
    var TS = this.TS, tx = this.tx, ty = this.ty, tiles = this.tiles, gw = this.gw, gh = this.gh;
    var bx0 = 1e9, by0 = 1e9, bx1 = -1, by1 = -1, cnt = 0;
    var X, Y;
    for (Y = 0; Y < ty; Y++) for (X = 0; X < tx; X++) {
      if (!tiles[Y * tx + X]) continue;
      var cx0 = X * TS, cy0 = Y * TS, cx1 = Math.min(gw, cx0 + TS), cy1 = Math.min(gh, cy0 + TS);
      this.shadeRect(cx0, cy0, cx1, cy1);
      if (cx0 < bx0) bx0 = cx0; if (cy0 < by0) by0 = cy0; if (cx1 > bx1) bx1 = cx1; if (cy1 > by1) by1 = cy1;
      cnt++;
    }
    this.shCtx.putImageData(this.img, 0, 0, bx0, by0, bx1 - bx0, by1 - by0);
    for (Y = 0; Y < ty; Y++) {
      X = 0;
      while (X < tx) {
        if (!tiles[Y * tx + X]) { X++; continue; }
        var s0 = X;
        while (X < tx && tiles[Y * tx + X]) { tiles[Y * tx + X] = 0; X++; }
        this.drawRun(s0 * TS, Y * TS, Math.min(gw, X * TS), Math.min(gh, (Y + 1) * TS));
      }
    }
    this.anyDirty = false;
    return cnt;
  };

  Sand.prototype.drawRun = function (cx0, cy0, cx1, cy1) {
    var ck = this.ck, ctx = this.ctx, gw = this.gw, gh = this.gh;
    var X0 = Math.round(cx0 * ck), X1 = Math.round(cx1 * ck), Y0 = Math.round(cy0 * ck), Y1 = Math.round(cy1 * ck);
    var sx0 = Math.max(0, cx0 - 2), sy0 = Math.max(0, cy0 - 2), sx1 = Math.min(gw, cx1 + 2), sy1 = Math.min(gh, cy1 + 2);
    ctx.save();
    ctx.beginPath(); ctx.rect(X0, Y0, X1 - X0, Y1 - Y0); ctx.clip();
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.shCv, sx0, sy0, sx1 - sx0, sy1 - sy0, sx0 * ck, sy0 * ck, (sx1 - sx0) * ck, (sy1 - sy0) * ck);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = this.grainPat;
    ctx.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
    ctx.restore();
  };

  // ---- 熊手の彫り込み ----
  // t*: 歯の並ぶ線の中心（CSS px）、a*: 歯の並ぶ向き（単位ベクトル）
  // g: 理想の砂紋へのガイド率（0..1）、phiLim: これより外は彫らない
  // o: { qual:1..3（筋の出来）, noise:0..1（乱れ）, jit:セル（筋のゆれ）, depth:倍率（濡れ砂は深い）,
  //      gap: 抜けた歯の位置（セル、なければ null）, seed, along0:この一引きの累積距離（セル） }
  Sand.prototype.stamp = function (t0x, t0y, a0x, a0y, t1x, t1y, a1x, a1y, g, phiLim, o) {
    var ic = 1 / this.c;
    t0x *= ic; t0y *= ic; t1x *= ic; t1y *= ic;
    var gw = this.gw, gh = this.gh, H = this.H, mask = this.mask, ideal = this.ideal, rough = this.rough, phi = this.phi, raked = this.raked;
    var qa = this.q, foot = this.foot, block = this.block;
    var hw = this.halfWc, fall = this.fallC, A = this.A, kk = 2 * Math.PI / this.sC, sC = this.sC;
    var qual = o ? o.qual : 2, noise = o ? o.noise : 0, jit = o ? o.jit : 0, dep = o ? o.depth : 1;
    var gap = o && o.gap !== null && o.gap !== undefined ? o.gap : 1e9, sd = o ? o.seed | 0 : 0, al0 = o ? o.along0 : 0;
    var rf = qual === 3 ? 0.45 : 1;
    var Ad = A * dep;
    var dx = t1x - t0x, dy = t1y - t0y, dist = Math.sqrt(dx * dx + dy * dy);
    var dang = Math.abs(Math.atan2(a0x * a1y - a0y * a1x, a0x * a1x + a0y * a1y));
    var R = hw + fall;
    var n = Math.max(1, Math.ceil(dist / 1.0), Math.ceil(dang * R / 0.9));
    if (n > 600) n = 600;
    var ht = 0.5 * dist / n + 0.72;
    var minX = 1e9, minY = 1e9, maxX = -1, maxY = -1, newly = 0;
    for (var s = 1; s <= n; s++) {
      var t = s / n;
      var px = t0x + dx * t, py = t0y + dy * t;
      var ax = a0x + (a1x - a0x) * t, ay = a0y + (a1y - a0y) * t;
      var al = Math.sqrt(ax * ax + ay * ay);
      if (al < 1e-6) { ax = a1x; ay = a1y; } else { ax /= al; ay /= al; }
      var nx = -ay, ny = ax;
      // 速く引いたときの筋のゆれ（横にぶれる）
      var joff = jit > 0 ? jit * (U.vnoise((al0 + dist * t) / 5, 0.5, sd) * 2 - 1) : 0;
      var ex = Math.abs(ax) * R + Math.abs(nx) * ht, ey = Math.abs(ay) * R + Math.abs(ny) * ht;
      var x0 = Math.max(0, Math.floor(px - ex)), x1 = Math.min(gw - 1, Math.ceil(px + ex));
      var y0 = Math.max(0, Math.floor(py - ey)), y1 = Math.min(gh - 1, Math.ceil(py + ey));
      if (x0 > x1 || y0 > y1) continue;
      for (var y = y0; y <= y1; y++) {
        var ry = y + 0.5 - py, row = y * gw;
        for (var x = x0; x <= x1; x++) {
          var rx = x + 0.5 - px;
          var v = rx * nx + ry * ny;
          if (v > ht || v < -ht) continue;
          var u = rx * ax + ry * ay, au = u < 0 ? -u : u;
          if (au > R) continue;
          var i = row + x;
          if (!mask[i] || phi[i] > phiLim || block[i]) continue;
          var w, tg;
          if (au <= hw) {
            w = 1;
            var gu = u - gap;
            if (gu < 0.5 * sC && gu > -0.5 * sC) tg = A * (0.78 + 0.12 * Math.cos(kk * gu * 2));   // 歯が抜けたところは彫れない
            else tg = Ad * Math.cos(kk * (u + joff));
          }
          else { var q = (au - hw) / fall; w = 1 - q * q * (3 - 2 * q); tg = A * 1.05; }
          tg += rough[i] * rf;
          if (noise > 0) {
            // 速すぎ：筋がくずれ、砂がかたまりになって残る
            var blob = U.vnoise(x * 0.21, y * 0.21, sd + 3) - 0.5;
            tg += blob * noise * A * 3.2 + (U.vnoise(x * 0.55, y * 0.55, sd + 5) - 0.5) * noise * A * 1.4 + (U.hash(x, y, sd) - 0.5) * noise * A * 0.7;
            w *= 1 - 0.5 * noise * (0.5 + blob);
          }
          if (g > 0) tg += (ideal[i] - tg) * g;
          H[i] += (tg - H[i]) * w;
          if (w > 0.5) {
            if (!raked[i]) { raked[i] = 1; newly++; }
            qa[i] = qual; foot[i] = 0;
          }
        }
      }
      if (x0 < minX) minX = x0; if (y0 < minY) minY = y0; if (x1 > maxX) maxX = x1; if (y1 > maxY) maxY = y1;
    }
    this.rakedCount += newly;
    if (maxX >= 0) this.markDirty(minX, minY, maxX, maxY);
  };

  // 砂つぶが散らばってできた小さな山（CSS px）。汚れとして記録
  Sand.prototype.grain = function (wx, wy, r, amp) {
    var c = this.c, cx = wx / c, cy = wy / c, rr = r / c;
    var gw = this.gw, gh = this.gh, H = this.H, mask = this.mask, qa = this.q, block = this.block;
    var x0 = Math.max(0, Math.floor(cx - rr)), x1 = Math.min(gw - 1, Math.ceil(cx + rr));
    var y0 = Math.max(0, Math.floor(cy - rr)), y1 = Math.min(gh - 1, Math.ceil(cy + rr));
    if (x0 > x1 || y0 > y1) return;
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      var i = y * gw + x;
      if (!mask[i] || block[i]) continue;
      var d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / rr;
      if (d >= 1) continue;
      var f = (1 - d * d); f *= f;
      H[i] += amp * f;
      if (f > 0.3) qa[i] = 1;
    }
    this.markDirty(x0, y0, x1, y1);
  };

  // 石を置いたとき・持ち上げたときのくぼみ（中はへこみ、ふちは盛り上がる）
  Sand.prototype.dent = function (wx, wy, r, depth, rim) {
    var c = this.c, cx = wx / c, cy = wy / c, rr = r / c;
    var gw = this.gw, gh = this.gh, H = this.H, mask = this.mask;
    var R = rr * 1.55;
    var base = this._localMean(cx, cy, R);
    var x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(gw - 1, Math.ceil(cx + R));
    var y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(gh - 1, Math.ceil(cy + R));
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      var i = y * gw + x;
      if (!mask[i]) continue;
      var d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / rr;
      if (d >= 1.55) continue;
      if (d < 1) H[i] += (base - depth + rim * 0.2 - H[i]) * 0.7 * (1 - d * d * d);
      H[i] += rim * Math.exp(-Math.pow((d - 1.12) / 0.17, 2));
      this.q[i] = 0; this.foot[i] = 0;
    }
    this.markDirty(x0, y0, x1, y1);
  };

  // まわりの砂の平均の高さ（くぼみの基準）
  Sand.prototype._localMean = function (cx, cy, R) {
    var gw = this.gw, gh = this.gh, H = this.H, mask = this.mask, sum = 0, n = 0;
    var x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(gw - 1, Math.ceil(cx + R));
    var y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(gh - 1, Math.ceil(cy + R));
    for (var y = y0; y <= y1; y += 2) for (var x = x0; x <= x1; x += 2) {
      var i = y * gw + x;
      if (mask[i]) { sum += H[i]; n++; }
    }
    return n ? sum / n : 0;
  };

  // 小さな足あと（子どもの足）。ang: つま先の向き、side: -1 左足 / +1 右足、kind: 0 歩く 1 走る
  // 形は かかと・土ふまず・指のつけね の楕円と 5本の指。押し固めた砂は少し色が濃い
  var FOOT_PARTS = [[-0.60, 0.00, 0.36, 0.64], [-0.08, 0.20, 0.44, 0.62], [0.34, -0.02, 0.30, 0.98]];
  var FOOT_TOES = [[0.80, -0.56, 0.16, 0.36], [0.84, -0.06, 0.12, 0.27], [0.80, 0.32, 0.11, 0.25], [0.73, 0.64, 0.10, 0.23], [0.63, 0.92, 0.09, 0.21]];
  Sand.prototype.footprint = function (wx, wy, ang, side, kind, len) {
    var c = this.c, cx = wx / c, cy = wy / c, hl = len / c * 0.5, hw = len / c * 0.23;
    var gw = this.gw, gh = this.gh, H = this.H, mask = this.mask, foot = this.foot, block = this.block, wet = this.wet, qa = this.q;
    var ca = Math.cos(ang), sa = Math.sin(ang);
    var R = hl * 1.25;
    var x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(gw - 1, Math.ceil(cx + R));
    var y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(gh - 1, Math.ceil(cy + R));
    if (x0 > x1 || y0 > y1) return 0;
    var dS = kind === 1 ? 1.3 : 1.7, dT = kind === 1 ? 2.0 : 1.5, heelK = kind === 1 ? 0.45 : 1;
    var cnt = 0, j, e, qq;
    var base = this._localMean(cx, cy, R);
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      var i = y * gw + x;
      if (!mask[i] || block[i]) continue;
      var dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      var U1 = (dx * ca + dy * sa) / hl, V1 = (-dx * sa + dy * ca) / hw * side;   // V1<0 が内側（親指側）
      var qs = 9, d = 0;
      for (j = 0; j < 3; j++) {
        e = FOOT_PARTS[j];
        qq = Math.sqrt((U1 - e[0]) * (U1 - e[0]) / (e[2] * e[2]) + (V1 - e[1]) * (V1 - e[1]) / (e[3] * e[3]));
        if (qq < qs) qs = qq;
      }
      if (qs < 1.05) {
        var bot = U1 < -0.3 ? heelK : (U1 > 0.15 ? 1.05 : 0.8);
        d = dS * U.smooth(1.05, 0.45, qs) * bot;
      }
      for (j = 0; j < 5; j++) {
        e = FOOT_TOES[j];
        qq = Math.sqrt((U1 - e[0]) * (U1 - e[0]) / (e[2] * e[2]) + (V1 - e[1]) * (V1 - e[1]) / (e[3] * e[3]));
        if (qq < 1.05) d = Math.max(d, dT * U.smooth(1.05, 0.6, qq));
        if (qq < qs) qs = qq;
      }
      if (d > 0.05) {
        H[i] += (base - d - H[i]) * 0.9;
        foot[i] = 1; qa[i] = 0; cnt++;
        var wv = 0.42 * U.smooth(0.05, 0.6, d / dS);
        if (wet[i] < wv) wet[i] = wv;
      } else if (qs < 1.6) {
        H[i] += 0.55 * Math.exp(-Math.pow((qs - 1.18) / 0.16, 2)) * (U1 > 0.5 ? 1.4 : 1);   // 押しのけた砂のふち
      }
    }
    this.wetAny = true;
    this.markDirty(x0, y0, x1, y1);
    return cnt;
  };

  // 雨つぶ：まわりをならし（模様がにじんで消える）、小さなくぼみを作り、濡らす
  Sand.prototype.rainDrop = function (wx, wy, str) {
    var c = this.c, cx = (wx / c) | 0, cy = (wy / c) | 0;
    var gw = this.gw, gh = this.gh, H = this.H, mask = this.mask, wet = this.wet, qa = this.q;
    var R = 4;
    if (cx < 2 || cy < 2 || cx >= gw - 2 || cy >= gh - 2) return;
    var x0 = Math.max(2, cx - R), x1 = Math.min(gw - 3, cx + R), y0 = Math.max(2, cy - R), y1 = Math.min(gh - 3, cy + R);
    var g2 = 2 * gw;
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      var i = y * gw + x;
      if (!mask[i]) continue;
      var dd = ((x - cx) * (x - cx) + (y - cy) * (y - cy)) / (R * R);
      if (dd >= 1) continue;
      var f = (1 - dd) * str;
      var avg = (H[i - 2] + H[i + 2] + H[i - g2] + H[i + g2] + H[i - 1] + H[i + 1] + H[i - gw] + H[i + gw]) * 0.125;
      H[i] += (avg - H[i]) * 0.6 * f;
      var wv = wet[i] + 0.3 * f;
      wet[i] = wv > 1 ? 1 : wv;
      if (f > 0.55 && qa[i] > 0) qa[i] = 0;
      if (f > 0.6) this.foot[i] = 0;
    }
    // 雨つぶのあと（ごく小さなくぼみ）
    var ci = cy * gw + cx;
    if (mask[ci]) { H[ci] -= 0.35 * str; H[ci + 1] -= 0.12 * str; H[ci - 1] -= 0.12 * str; H[ci + gw] -= 0.12 * str; H[ci - gw] -= 0.12 * str; }
    this.wetAny = true;
    this.markDirty(x0, y0, x1, y1);
  };

  // 乾いていく（行の帯ずつ）。cycleDt: その行が前回処理されてからの時間
  Sand.prototype.dry = function (dt, rows) {
    if (!this.wetAny) return;
    var gw = this.gw, gh = this.gh, wet = this.wet;
    var cycle = Math.ceil(gh / rows) * dt;
    var k = Math.exp(-cycle / 28);
    var y0 = this.wetCursor, y1 = Math.min(gh, y0 + rows), any = false;
    for (var y = y0; y < y1; y++) {
      var o = y * gw, rowAny = false;
      for (var x = 0; x < gw; x++) {
        var v = wet[o + x];
        if (v > 0) { v = v * k - 0.0008; wet[o + x] = v > 0 ? v : 0; rowAny = true; }
      }
      if (rowAny) { any = true; this.markDirty(0, y, gw - 1, y); }
    }
    if (any) this._wetSeen = true;
    this.wetCursor = y1 >= gh ? 0 : y1;
    if (this.wetCursor === 0) { if (!this._wetSeen) this.wetAny = false; this._wetSeen = false; }
  };

  Sand.prototype.wetAt = function (wx, wy) {
    var x = (wx / this.c) | 0, y = (wy / this.c) | 0;
    if (x < 0 || y < 0 || x >= this.gw || y >= this.gh) return 0;
    return this.wet[y * this.gw + x];
  };

  // 出来の集計（転機のときの評価）
  Sand.prototype.tally = function () {
    var n = this.n, qa = this.q, foot = this.foot, wet = this.wet, mask = this.mask;
    var c1 = 0, c2 = 0, c3 = 0, c5 = 0, fc = 0, wc = 0;
    for (var i = 0; i < n; i++) {
      if (!mask[i]) continue;
      var v = qa[i];
      if (v === 1) c1++; else if (v === 2) c2++; else if (v === 3) c3++; else if (v === 5) c5++;
      if (foot[i]) fc++;
      if (wet[i] > 0.25) wc++;
    }
    // 前に直しきれなかった乱れ（q=5）は軽めに数える
    var old = c5 * 0.35, tot = c1 + c2 + c3, mt = tot + old;
    return { c1: c1, c2: c2, c3: c3, c5: c5, tot: tot, cov: tot / this.sandCount, messy: mt ? (c1 + old) / mt : 0, neat: mt ? c3 / mt : 0,
      foot: fc / this.sandCount, wet: wc / this.sandCount, messyAbs: (c1 + old) / this.sandCount };
  };

  // いまいちの時：汚れたところの乱れを半分だけ残す
  Sand.prototype.keepResidual = function (k) {
    var n = this.n, qa = this.q, H = this.H, ideal = this.ideal;
    var res = this.res = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      if (qa[i] === 1) res[i] = (H[i] - ideal[i]) * k;
      else if (qa[i] === 5) res[i] = (H[i] - ideal[i]) * 0.5;   // 前からの乱れは整うたびに薄れる
    }
  };

  // 転機の後：汚れが残ったところだけ q=1 を残す
  Sand.prototype.afterSettle = function () {
    var n = this.n, qa = this.q, res = this.res;
    for (var i = 0; i < n; i++) qa[i] = (res && (res[i] > 0.12 || res[i] < -0.12)) ? 5 : 0;
    this.res = null;
  };

  // 歯の先で砂利がわずかに押し出される（動いている間だけの小さな盛り上がり）
  Sand.prototype.push = function (tx, ty, ax, ay, rx, ry, amt) {
    var ic = 1 / this.c;
    tx *= ic; ty *= ic;
    var gw = this.gw, gh = this.gh, H = this.H, mask = this.mask;
    var hw = this.halfWc, sC = this.sC;
    var R = hw + 1;
    var cx = tx + rx * 1.6, cy = ty + ry * 1.6;
    var ex = Math.abs(ax) * R + 2.5, ey = Math.abs(ay) * R + 2.5;
    var x0 = Math.max(0, Math.floor(cx - ex)), x1 = Math.min(gw - 1, Math.ceil(cx + ex));
    var y0 = Math.max(0, Math.floor(cy - ey)), y1 = Math.min(gh - 1, Math.ceil(cy + ey));
    var lim = this.A * 1.9;
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      var px = x + 0.5 - cx, py = y + 0.5 - cy;
      var v = px * rx + py * ry;
      if (v < -1.2 || v > 1.2) continue;
      var u = px * ax + py * ay;
      if (u > hw || u < -hw) continue;
      var i = y * gw + x;
      if (!mask[i]) continue;
      var tine = Math.cos(2 * Math.PI * u / sC);   // -1 で歯の位置
      var b = (0.5 - 0.5 * tine) * (1 - Math.abs(v) / 1.2) * amt;
      if (H[i] < lim) H[i] += b;
    }
    this.markDirty(x0, y0, x1, y1);
  };

  // ---- 整う波：phi が f0-band .. f1 のセルを理想形へ ----
  Sand.prototype.wave = function (f0, f1, band) {
    var c = this.c, H = this.H, ideal = this.ideal, phi = this.phi, gw = this.gw;
    var TS = this.TS, tiles = this.tiles, tx = this.tx, ty = this.ty, M = SHK + 2;
    var b0 = Math.max(0, Math.floor((f0 - band) / c)), b1 = Math.min(this.nb - 1, Math.floor(f1 / c));
    var st = this.bStart, idx = this.bIdx, foot = this.foot, res = this.res;
    for (var b = b0; b <= b1; b++) {
      for (var j = st[b], je = st[b + 1]; j < je; j++) {
        var i = idx[j], p = phi[i];
        if (p > f1) continue;
        if (foot[i]) continue;          // 足あとは残す
        var w = (f1 - p) / band;
        var tgt = res ? ideal[i] + res[i] : ideal[i];
        if (w >= 1) H[i] = tgt;
        else H[i] += (tgt - H[i]) * w * 0.35;
        var y = (i / gw) | 0, x = i - y * gw;
        var xa = x > M ? ((x - M) / TS) | 0 : 0, xb = ((x + M) / TS) | 0, ya = y > M ? ((y - M) / TS) | 0 : 0, yb = ((y + M) / TS) | 0;
        if (xb >= tx) xb = tx - 1; if (yb >= ty) yb = ty - 1;
        tiles[ya * tx + xa] = 1; tiles[ya * tx + xb] = 1; tiles[yb * tx + xa] = 1; tiles[yb * tx + xb] = 1;
      }
    }
    this.anyDirty = true;
  };

  Sand.prototype._growDirty = function () {
    var tx = this.tx, ty = this.ty, t = this.tiles;
    var cp = t.slice();
    for (var Y = 0; Y < ty; Y++) for (var X = 0; X < tx; X++) {
      if (!cp[Y * tx + X]) continue;
      for (var yy = -1; yy <= 1; yy++) for (var xx = -1; xx <= 1; xx++) {
        var a = X + xx, b = Y + yy;
        if (a >= 0 && b >= 0 && a < tx && b < ty) t[b * tx + a] = 1;
      }
    }
  };

  // 光が動くときの少しずつの再描画（行の帯）
  Sand.prototype.refreshBand = function (cursor, rows) {
    var gh = this.gh;
    var y0 = cursor % gh, y1 = Math.min(gh, y0 + rows);
    var TS = this.TS;
    var ty0 = (y0 / TS) | 0, ty1 = ((y1 - 1) / TS) | 0;
    for (var Y = ty0; Y <= ty1; Y++) for (var X = 0; X < this.tx; X++) this.tiles[Y * this.tx + X] = 1;
    this.anyDirty = true;
    return (ty1 + 1) * TS >= gh ? 0 : (ty1 + 1) * TS;
  };

  // 指定点の砂の明るさ（きらめきの判定用）
  Sand.prototype.litAt = function (wx, wy) {
    var x = (wx / this.c) | 0, y = (wy / this.c) | 0, gw = this.gw;
    if (x < 1 || y < 1 || x >= gw - 1 || y >= this.gh - 1) return 0;
    var i = y * gw + x, H = this.H;
    var nx = -(H[i + 1] - H[i - 1]) * 0.5, ny = -(H[i + gw] - H[i - gw]) * 0.5;
    var inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
    var ndl = (nx * this.Lx + ny * this.Ly + this.Lz) * inv;
    for (var kk = 0; kk < SHK; kk++) {
      var sx = x + this.shOx[kk], sy = y + this.shOy[kk];
      if (sx < 0 || sy < 0 || sx >= gw || sy >= this.gh) break;
      if (H[sy * gw + sx] - H[i] - this.shRise[kk] > 0.2) return 0;
    }
    return ndl;
  };

  F.Sand = Sand;
})();
