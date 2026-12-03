/* f68 枯山水の砂紋 — 苔の島と岩（法線つきスプライト、光の移動で再ライティング） */
'use strict';
(function () {
  var F = window.F68, U = F.U;

  // ---------- 庭の形（島の輪郭・岩の配置） ----------
  F.makeGarden = function (L, seed) {
    var rnd = U.rng(seed);
    var S = L.S, G = {};
    G.s = L.s; G.Wz = 6 * L.s;
    G.cx = L.gW * 0.5 + (rnd() - 0.5) * S * 0.03;
    G.cy = L.gH * 0.475;
    var Ri = G.Ri = S * 0.17;
    var a2 = 0.15 + rnd() * 0.03, p2 = (rnd() - 0.5) * 0.25;
    var a3 = 0.05 + rnd() * 0.03, p3 = rnd() * 6.28;
    var a4 = 0.03 + rnd() * 0.02, p4 = rnd() * 6.28;
    var a5 = 0.018 + rnd() * 0.01, p5 = rnd() * 6.28;
    var NB = 1024, tab = new Float32Array(NB + 1), bmax = 0;
    for (var i = 0; i <= NB; i++) {
      var th = -Math.PI + i / NB * Math.PI * 2;
      var b = Ri * (1 + a2 * Math.cos(2 * (th - p2)) + a3 * Math.cos(3 * th + p3) + a4 * Math.cos(4 * th + p4) + a5 * Math.cos(5 * th + p5));
      tab[i] = b; if (b > bmax) bmax = b;
    }
    G.Bmax = bmax;
    G.B = function (th) {
      var f = (th + Math.PI) / (Math.PI * 2) * NB;
      var i0 = Math.floor(f); if (i0 < 0) i0 = 0; if (i0 >= NB) i0 = NB - 1;
      var t = f - i0;
      return tab[i0] + (tab[i0 + 1] - tab[i0]) * t;
    };
    G.phiAt = function (x, y) {
      var dx = x - G.cx, dy = y - G.cy;
      return Math.sqrt(dx * dx + dy * dy) - G.B(Math.atan2(dy, dx));
    };
    // 輪の道（熊手が回る道）
    G.ringPoint = function (th, off) {
      var r = G.B(th) + off;
      return [G.cx + Math.cos(th) * r, G.cy + Math.sin(th) * r];
    };

    // 岩：主石＋添え石ふたつ
    G.rocks = [];
    function addRock(x, y, R, asp, rot, hh, sd, base) {
      var r2 = U.rng(sd);
      var NF = 360, ft = new Float32Array(NF + 1);
      var h = [];
      for (var q = 2; q <= 7; q++) h.push([q, (0.1 / (q - 0.6)) * (0.5 + r2()), r2() * 6.28]);
      var poly = [], npl = 6 + ((r2() * 2) | 0);
      for (var e1 = 0; e1 < npl; e1++) poly.push([e1 / npl * Math.PI * 2 + (r2() - 0.5) * 0.5, 0.86 + r2() * 0.12]);
      for (i = 0; i <= NF; i++) {
        var th = -Math.PI + i / NF * Math.PI * 2, v = 1;
        for (var j = 0; j < h.length; j++) v += h[j][1] * Math.cos(h[j][0] * th + h[j][2]);
        v += (U.vnoise(i * 0.09, 3.3, sd) - 0.5) * 0.06;
        var vp = 9;
        var acc = 0;
        for (var e2 = 0; e2 < poly.length; e2++) { var cs = Math.cos(th - poly[e2][0]); if (cs > 0.05) acc += Math.exp(-(poly[e2][1] / cs) * 14); }
        if (acc > 0) vp = -Math.log(acc) / 14;
        vp *= 1 + (U.vnoise(i * 0.06, 9.1, sd) - 0.5) * 0.07;
        ft[i] = R * Math.min(v * 1.08, vp);
      }
      ft[NF] = ft[0];
      var planes = [];
      var np = 7;
      for (j = 0; j < np; j++) {
        var a = (j / np) * Math.PI * 2 + (r2() - 0.5) * 0.7;
        planes.push({ cx: Math.cos(a), cy: Math.sin(a), m: 0.38 + r2() * 0.45, d: R * (0.3 + r2() * 0.35), h0: 0.85 + r2() * 0.15 });
      }
      var ta = r2() * 6.28;
      planes.push({ cx: Math.cos(ta), cy: Math.sin(ta), m: 0.2 + r2() * 0.16, d: 0, h0: 0.95 + r2() * 0.05 });
      G.rocks.push({
        x: x, y: y, R: R, asp: asp, rot: rot, Hh: hh, seed: sd, ft: ft, NF: NF, planes: planes,
        cos: Math.cos(rot), sin: Math.sin(rot), base: base, sa: r2() * 6.28,
        F: function (th) {
          var f = (th + Math.PI) / (Math.PI * 2) * NF, i0 = Math.floor(f);
          if (i0 < 0) i0 = 0; if (i0 >= NF) i0 = NF - 1;
          return ft[i0] + (ft[i0 + 1] - ft[i0]) * (f - i0);
        }
      });
    }
    var mainR = Ri * 0.56;
    addRock(G.cx - Ri * 0.13, G.cy - Ri * 0.05, mainR, 1.22, (rnd() - 0.5) * 0.5, mainR * 1.2, seed * 3 + 1, [100, 99, 95]);
    addRock(G.cx + Ri * 0.66, G.cy + Ri * 0.2, Ri * 0.21, 1.25, rnd() * 3, Ri * 0.21 * 0.75, seed * 3 + 2, [112, 108, 100]);
    addRock(G.cx + Ri * 0.5, G.cy - Ri * 0.43, Ri * 0.13, 1.15, rnd() * 3, Ri * 0.13 * 0.7, seed * 3 + 3, [96, 97, 98]);

    // 岩の局所評価：{t, lx, ly}
    G.rockLocal = function (r, wx, wy) {
      var dx = wx - r.x, dy = wy - r.y;
      var lx = (dx * r.cos + dy * r.sin) / r.asp, ly = -dx * r.sin + dy * r.cos;
      var rho = Math.sqrt(lx * lx + ly * ly);
      return rho / r.F(Math.atan2(ly, lx));
    };
    G.rockTmin = function (wx, wy) {
      var m = 9;
      for (var j = 0; j < G.rocks.length; j++) { var t = G.rockLocal(G.rocks[j], wx, wy); if (t < m) m = t; }
      return m;
    };
    return G;
  };

  function rockHeight(G, r, wx, wy, t) {
    var Hh = r.Hh;
    var dome = Hh * Math.pow(Math.max(0, 1 - t * t), 0.62);
    var dx = wx - r.x, dy = wy - r.y;
    // 面の境目を少し丸める（ソフトな最小値）
    var kk = Hh * 0.016, acc = 0;
    for (var j = 0; j < r.planes.length; j++) {
      var p = r.planes[j];
      var v = Hh * p.h0 - p.m * ((dx * p.cx + dy * p.cy) - p.d);
      acc += Math.exp(-(v - Hh) / kk);
    }
    var poly = Hh - kk * Math.log(acc);
    var h = Math.min(dome * 1.18, poly);
    if (h < 0) h = 0;
    h += (U.fbm(wx / 11, wy / 11, r.seed + 20, 3) - 0.5) * Hh * 0.035;
    h += (U.vnoise(wx / 3, wy / 3, r.seed + 21) - 0.5) * Hh * 0.008;
    h *= U.smooth(1.0, 0.965, t);
    return h < 0 ? 0 : h;
  }

  function crackAt(r, wx, wy) {
    var m = U.smooth(0.6, 0.72, U.vnoise(wx / 40, wy / 40, r.seed + 31));
    if (m <= 0) return 0;
    var cn = U.fbm(wx / 26, wy / 26, r.seed + 30, 3);
    return U.smooth(0.009, 0, Math.abs(cn - 0.5)) * m;
  }

  // ---------- 汎用：法線・アルベドを持つ再ライティング可能なスプライト ----------
  function LitSprite(w, h) {
    this.w = w; this.h = h;
    var n = w * h;
    this.hgt = new Float32Array(n);
    this.alpha = new Uint8Array(n);
    this.alb = new Uint8Array(n * 3);
    this.ao = new Uint8Array(n);
    this.nrm = new Int8Array(n * 3);
    this.cv = U.makeCanvas(w, h);
    this.ctx = this.cv.getContext('2d');
    this.img = this.ctx.createImageData(w, h);
    this.d32 = new Uint32Array(this.img.data.buffer);
    this.cursor = 0;
  }
  LitSprite.prototype.computeNormals = function (scale) {
    var w = this.w, h = this.h, hg = this.hgt, nr = this.nrm;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var i = y * w + x;
      var l = x > 0 ? i - 1 : i, r = x < w - 1 ? i + 1 : i, u = y > 0 ? i - w : i, d = y < h - 1 ? i + w : i;
      var nx = -(hg[r] - hg[l]) * scale, ny = -(hg[d] - hg[u]) * scale;
      var inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      nr[i * 3] = Math.round(nx * inv * 127); nr[i * 3 + 1] = Math.round(ny * inv * 127); nr[i * 3 + 2] = Math.round(inv * 127);
    }
  };

  // ---------- 苔の島 ----------
  function Island(L, G) {
    var k = L.k;
    var R = G.Bmax + 10;
    this.x0 = Math.floor((G.cx - R) * k) / k; this.y0 = Math.floor((G.cy - R) * k) / k;
    var w = Math.ceil(2 * R * k), h = w;
    var S = this.sp = new LitSprite(w, h);
    this.k = k;
    var hg = S.hgt, al = S.alpha, alb = S.alb, ao = S.ao;
    var mossH = 5.5;
    for (var py = 0; py < h; py++) {
      var wy = this.y0 + (py + 0.5) / k;
      for (var px = 0; px < w; px++) {
        var wx = this.x0 + (px + 0.5) / k;
        var dx = wx - G.cx, dy = wy - G.cy;
        var rho = Math.sqrt(dx * dx + dy * dy), th = Math.atan2(dy, dx);
        var B = G.B(th);
        var fuzz = 0.5 + 3.2 * U.vnoise(th * 55 + 7, 0.5, 11) + 2.2 * U.vnoise(wx * 0.6, wy * 0.6, 12);
        var d = rho - B - fuzz;
        if (d > 1.5) continue;
        var i = py * w + px;
        var a = U.clamp(0.5 - d * k, 0, 1);
        // 縁の繊維状のほつれ
        if (d > -2.5) a *= U.smooth(0.25, 0.6, U.vnoise(wx * 1.6, wy * 1.6, 15) + U.smooth(0, -2.5, d) * 0.5);
        al[i] = Math.round(a * 255);
        var inner = B - rho;
        var mh = mossH * U.smooth(0, 16, inner);
        var cl = U.fbm(wx / 3.6, wy / 3.6, 13, 3);
        var fine = U.vnoise(wx / 1.2, wy / 1.2, 14);
        hg[i] = mh + (cl - 0.5) * 4.2 + (fine - 0.5) * 1.4;
        // 苔の色（深い緑〜黄緑のむら）
        var big = U.fbm(wx / 38, wy / 38, 16, 3);
        var yel = U.smooth(0.55, 0.8, U.fbm(wx / 16, wy / 16, 19, 2));
        var r = U.lerp(38, 74, big), g = U.lerp(60, 92, big), b = U.lerp(26, 34, big);
        r = U.lerp(r, 104, yel * 0.5); g = U.lerp(g, 118, yel * 0.5); b = U.lerp(b, 40, yel * 0.5);
        var lum = 0.62 + 0.62 * cl;
        var hs = U.hash(px, py, 17);
        if (hs > 0.88) { r = U.lerp(r, 140, 0.5); g = U.lerp(g, 160, 0.5); b = U.lerp(b, 70, 0.5); }
        else if (hs < 0.1) lum *= 0.55;
        var edge = U.smooth(6, -1, inner);
        r = U.lerp(r, 84, edge * 0.5); g = U.lerp(g, 84, edge * 0.5); b = U.lerp(b, 50, edge * 0.5);
        alb[i * 3] = U.clamp(r * lum, 0, 255); alb[i * 3 + 1] = U.clamp(g * lum, 0, 255); alb[i * 3 + 2] = U.clamp(b * lum, 0, 255);
        // 岩の根元は暗い
        var tm = G.rockTmin(wx, wy);
        var o = 0.45 + 0.55 * U.smooth(0.97, 1.3, tm);
        o *= 0.82 + 0.18 * cl;
        ao[i] = Math.round(U.clamp(o, 0, 1) * 255);
      }
    }
    S.computeNormals(k * 0.5 * 1.1);
  }
  Island.prototype.relight = function (Lt, rows) {
    var S = this.sp, w = S.w, h = S.h;
    var y0 = S.cursor, y1 = Math.min(h, y0 + rows);
    var ce = Math.cos(Lt.elev), Lx = Math.cos(Lt.az) * ce, Ly = Math.sin(Lt.az) * ce, Lz = Math.sin(Lt.elev);
    var sun = Lt.sun, sky = Lt.sky, d32 = S.d32, nr = S.nrm, alb = S.alb, al = S.alpha, ao = S.ao;
    for (var y = y0; y < y1; y++) for (var x = 0; x < w; x++) {
      var i = y * w + x, a = al[i];
      if (!a) { d32[i] = 0; continue; }
      var nx = nr[i * 3] / 127, ny = nr[i * 3 + 1] / 127, nz = nr[i * 3 + 2] / 127;
      var ndl = nx * Lx + ny * Ly + nz * Lz;
      var dif = (ndl + 0.25) / 1.25; if (dif < 0) dif = 0;
      var o = ao[i] / 255;
      dif *= 0.55 + 0.45 * o;
      var amb = (0.5 + 0.5 * nz) * o;
      var r = alb[i * 3] / 255 * (sun[0] * dif + sky[0] * amb);
      var g = alb[i * 3 + 1] / 255 * (sun[1] * dif + sky[1] * amb);
      var b = alb[i * 3 + 2] / 255 * (sun[2] * dif + sky[2] * amb);
      d32[i] = (a << 24) | (tone(b) << 16) | (tone(g) << 8) | tone(r);
    }
    S.ctx.putImageData(S.img, 0, 0, 0, y0, w, y1 - y0);
    S.cursor = y1 >= h ? 0 : y1;
    return y1 >= h;
  };

  function tone(v) {
    var t = v < 0.8 ? v : 1 - 0.2 * Math.exp(-(v - 0.8) / 0.2);
    t = t * 255;
    return t < 0 ? 0 : (t > 255 ? 255 : t | 0);
  }

  // ---------- 岩 ----------
  function Rocks(L, G) {
    var k = this.k = L.k;
    var bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9, j;
    for (j = 0; j < G.rocks.length; j++) {
      var r = G.rocks[j], e = r.R * r.asp * 1.32 + 4;
      bx0 = Math.min(bx0, r.x - e); by0 = Math.min(by0, r.y - e); bx1 = Math.max(bx1, r.x + e); by1 = Math.max(by1, r.y + e);
    }
    this.x0 = Math.floor(bx0 * k) / k; this.y0 = Math.floor(by0 * k) / k;
    var w = Math.ceil((bx1 - this.x0) * k), h = Math.ceil((by1 - this.y0) * k);
    var S = this.sp = new LitSprite(w, h);
    this.G = G;
    var hg = S.hgt, al = S.alpha, alb = S.alb, ao = S.ao;
    var rid = this.rid = new Uint8Array(w * h);
    var tt = new Float32Array(w * h);
    var maxH = 0;
    for (var py = 0; py < h; py++) {
      var wy = this.y0 + (py + 0.5) / k;
      for (var px = 0; px < w; px++) {
        var wx = this.x0 + (px + 0.5) / k;
        var i = py * w + px;
        var best = 0, bt = 9, bj = -1;
        for (j = 0; j < G.rocks.length; j++) {
          var t = G.rockLocal(G.rocks[j], wx, wy);
          if (t >= 1.02) continue;
          var hh = t < 1 ? rockHeight(G, G.rocks[j], wx, wy, t) : 0;
          if (bj < 0 || hh > best) { best = hh; bt = t; bj = j; }
        }
        if (bj < 0) continue;
        hg[i] = best; rid[i] = bj; tt[i] = bt;
        if (best > maxH) maxH = best;
        var rr = G.rocks[bj];
        var edgePx = (1 - bt) * rr.R * k;
        al[i] = Math.round(U.clamp(edgePx + 0.5, 0, 1) * 255);
      }
    }
    this.maxH = maxH;
    S.computeNormals(k * 0.5);
    // 凹みの陰（ぼかした高さとの差）
    var blur = boxBlur(hg, w, h, Math.round(5 * k));
    var nr = S.nrm;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var ii = y * w + x;
      if (!al[ii]) continue;
      var rk = G.rocks[rid[ii]];
      var wx2 = this.x0 + (x + 0.5) / k, wy2 = this.y0 + (y + 0.5) / k;
      var cav = blur[ii] - hg[ii];
      var o = 1 - U.clamp(cav * 0.09, 0, 0.45);
      var tb = tt[ii];
      o *= 0.62 + 0.38 * U.smooth(1.0, 0.86, tb);
      ao[ii] = Math.round(U.clamp(o, 0, 1) * 255);
      var nz = nr[ii * 3 + 2] / 127;
      // 石の色：斑・粒・地衣類・根元の苔・割れ目
      var base = rk.base;
      var patch = U.fbm(wx2 / 20, wy2 / 20, rk.seed + 7, 3);
      var cr = U.lerp(92, 132, patch) * 0.5 + base[0] * 0.5;
      var cg = U.lerp(97, 118, patch) * 0.5 + base[1] * 0.5;
      var cb = U.lerp(103, 100, patch) * 0.5 + base[2] * 0.5;
      var mott = 0.92 + 0.14 * U.vnoise(wx2 / 2.6, wy2 / 2.6, rk.seed + 8);
      var hs = U.hash(x, y, rk.seed + 9);
      if (hs < 0.04) mott *= 0.7; else if (hs > 0.97) mott *= 1.2;
      cr *= mott; cg *= mott; cb *= mott;
      var lic = U.fbm(wx2 / 10, wy2 / 10, rk.seed + 10, 3);
      var lw = U.smooth(0.62, 0.72, lic) * U.smooth(0.45, 0.75, nz) * 0.55;
      cr = U.lerp(cr, 182, lw); cg = U.lerp(cg, 186, lw); cb = U.lerp(cb, 168, lw);
      var lic2 = U.fbm(wx2 / 5, wy2 / 5, rk.seed + 11, 2);
      var ow = U.smooth(0.76, 0.8, lic2) * U.smooth(0.6, 0.9, nz) * 0.22;
      cr = U.lerp(cr, 190, ow); cg = U.lerp(cg, 150, ow); cb = U.lerp(cb, 80, ow);
      var mo = U.smooth(0.9, 0.99, tb) * U.smooth(0.5, 0.68, U.fbm(wx2 / 6, wy2 / 6, rk.seed + 12, 3)) * 0.8;
      cr = U.lerp(cr, 62, mo); cg = U.lerp(cg, 90, mo); cb = U.lerp(cb, 36, mo);
      var dk = 1;
      // 急な面は雨だれで少し暗い
      dk *= 0.82 + 0.18 * U.smooth(0.25, 0.7, nz);
      alb[ii * 3] = U.clamp(cr * dk, 0, 255); alb[ii * 3 + 1] = U.clamp(cg * dk, 0, 255); alb[ii * 3 + 2] = U.clamp(cb * dk, 0, 255);
    }
    this.shadow = null;
  }

  function boxBlur(src, w, h, r) {
    var tmp = new Float32Array(w * h), out = new Float32Array(w * h), x, y, s, n;
    for (y = 0; y < h; y++) {
      var o = y * w; s = 0; n = 0;
      for (x = -r; x < w; x++) {
        if (x + r < w) { s += src[o + x + r]; n++; }
        if (x - r - 1 >= 0) { s -= src[o + x - r - 1]; n--; }
        if (x >= 0) tmp[o + x] = s / n;
      }
    }
    for (x = 0; x < w; x++) {
      s = 0; n = 0;
      for (y = -r; y < h; y++) {
        if (y + r < h) { s += tmp[(y + r) * w + x]; n++; }
        if (y - r - 1 >= 0) { s -= tmp[(y - r - 1) * w + x]; n--; }
        if (y >= 0) out[y * w + x] = s / n;
      }
    }
    return out;
  }

  Rocks.prototype.relight = function (Lt, rows) {
    var S = this.sp, w = S.w, h = S.h, k = this.k;
    var y0 = S.cursor, y1 = Math.min(h, y0 + rows);
    var ce = Math.cos(Lt.elev), hx = Math.cos(Lt.az), hy = Math.sin(Lt.az);
    var Lx = hx * ce, Ly = hy * ce, Lz = Math.sin(Lt.elev), tanE = Lz / ce;
    var Hx = Lx, Hy = Ly, Hz = Lz + 1, hl = Math.sqrt(Hx * Hx + Hy * Hy + Hz * Hz); Hx /= hl; Hy /= hl; Hz /= hl;
    var sun = Lt.sun, sky = Lt.sky, d32 = S.d32, nr = S.nrm, alb = S.alb, al = S.alpha, ao = S.ao, hg = S.hgt;
    var NST = 26, step = 2;
    var sox = new Int32Array(NST), soy = new Int32Array(NST), srise = new Float32Array(NST);
    for (var q = 0; q < NST; q++) {
      var dd = (q + 1) * step;
      sox[q] = Math.round(hx * dd); soy[q] = Math.round(hy * dd);
      srise[q] = Math.sqrt(sox[q] * sox[q] + soy[q] * soy[q]) / k * tanE;
    }
    for (var y = y0; y < y1; y++) for (var x = 0; x < w; x++) {
      var i = y * w + x, a = al[i];
      if (!a) { d32[i] = 0; continue; }
      var nx = nr[i * 3] / 127, ny = nr[i * 3 + 1] / 127, nz = nr[i * 3 + 2] / 127;
      var ndl = nx * Lx + ny * Ly + nz * Lz;
      if (ndl < 0) ndl = 0;
      var h0 = hg[i], sh = 0;
      for (q = 0; q < NST; q++) {
        var sx = x + sox[q], sy = y + soy[q];
        if (sx < 0 || sy < 0 || sx >= w || sy >= h) break;
        var ex = hg[sy * w + sx] - h0 - srise[q];
        if (ex > sh) { sh = ex; if (sh > 2.5) break; }
      }
      var sf = 1 - U.clamp(sh / 2.5, 0, 1) * 0.8;
      var o = ao[i] / 255;
      var spec = nx * Hx + ny * Hy + nz * Hz; spec = spec > 0 ? Math.pow(spec, 22) * 0.16 * sf : 0;
      var dif = ndl * sf;
      var amb = (0.5 + 0.5 * nz) * o;
      var bnc = (1 - nz) * 0.42 * o;
      var r = alb[i * 3] / 255 * (sun[0] * dif * 1.18 + sky[0] * amb * 1.1 + bnc * 0.98) + spec * sun[0];
      var g = alb[i * 3 + 1] / 255 * (sun[1] * dif * 1.18 + sky[1] * amb * 1.1 + bnc * 0.96) + spec * sun[1];
      var b = alb[i * 3 + 2] / 255 * (sun[2] * dif * 1.18 + sky[2] * amb * 1.1 + bnc * 0.9) + spec * sun[2];
      d32[i] = (a << 24) | (tone(b) << 16) | (tone(g) << 8) | tone(r);
    }
    S.ctx.putImageData(S.img, 0, 0, 0, y0, w, y1 - y0);
    S.cursor = y1 >= h ? 0 : y1;
    return y1 >= h;
  };

  // 岩の落とす影（低解像度マスク → 拡大でぼかす）
  Rocks.prototype.buildShadow = function (Lt) {
    var S = this.sp, w = S.w, h = S.h, k = this.k, hg = S.hgt;
    var ce = Math.cos(Lt.elev), hx = Math.cos(Lt.az), hy = Math.sin(Lt.az), tanE = Math.tan(Lt.elev);
    var len = this.maxH / tanE + 4;
    var rx0 = this.x0, ry0 = this.y0, rx1 = this.x0 + w / k, ry1 = this.y0 + h / k;
    var sx0 = Math.min(rx0, rx0 - hx * len) - 6, sy0 = Math.min(ry0, ry0 - hy * len) - 6;
    var sx1 = Math.max(rx1, rx1 - hx * len) + 6, sy1 = Math.max(ry1, ry1 - hy * len) + 6;
    var q = 2.5;
    var mw = Math.ceil((sx1 - sx0) / q), mh = Math.ceil((sy1 - sy0) / q);
    var m = new Float32Array(mw * mh);
    var st = q * 0.6;
    for (var my = 0; my < mh; my++) for (var mx = 0; mx < mw; mx++) {
      var wx = sx0 + (mx + 0.5) * q, wy = sy0 + (my + 0.5) * q;
      var best = 0;
      for (var d = 0; d <= len; d += st) {
        var px = ((wx + hx * d - rx0) * k) | 0, py = ((wy + hy * d - ry0) * k) | 0;
        if (px < 0 || py < 0 || px >= w || py >= h) { if (d > 0 && (px < -w || py < -h || px > 2 * w || py > 2 * h)) break; continue; }
        var hh = hg[py * w + px];
        if (hh <= 0) continue;
        var ex = (hh - d * tanE) / (d * 0.05 + 1.2);
        if (ex > best) { best = ex; if (best >= 1) break; }
      }
      m[my * mw + mx] = best > 1 ? 1 : best;
    }
    var cv = this.shadow && this.shadow.cv.width === mw && this.shadow.cv.height === mh ? this.shadow.cv : U.makeCanvas(mw, mh);
    var ctx = cv.getContext('2d');
    var img = ctx.createImageData(mw, mh), dd2 = img.data;
    var sc = Lt.shade || [128, 140, 175];
    for (var j = 0; j < mw * mh; j++) {
      // 3x3 平滑
      var yy = (j / mw) | 0, xx = j - yy * mw, s = 0, n = 0;
      for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) {
        var a = xx + ox, b = yy + oy;
        if (a >= 0 && b >= 0 && a < mw && b < mh) { s += m[b * mw + a]; n++; }
      }
      var v = s / n;
      dd2[j * 4] = 255 - v * (255 - sc[0]); dd2[j * 4 + 1] = 255 - v * (255 - sc[1]); dd2[j * 4 + 2] = 255 - v * (255 - sc[2]); dd2[j * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    this.shadow = { cv: cv, x: sx0, y: sy0, w: mw * q, h: mh * q };
  };

  F.Island = Island;
  F.Rocks = Rocks;
})();
