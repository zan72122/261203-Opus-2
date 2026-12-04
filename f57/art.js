/*
 * art.js — セロハンの貼り絵（重なり領域マップ）と、あとから挟むフィルム
 *
 * 貼り絵は「重なり方が同じピクセル = 同じ領域」にまとめ、領域ごとに光の基底 (P,Q,R) を前計算する。
 * あとからテープや変な形のフィルムを足すときは、触ったピクセルの領域だけ作り直す（増分）。
 * はがすときは、元の貼り絵の状態から残りを貼り直す。
 */
(function (root) {
  'use strict';

  var O = root.Optics;
  var PI = Math.PI, TAU = PI * 2;
  var ARTPAD = 1.04;          // ビットマップが覆う範囲（貼り絵半径 = 1）
  var V = 8;                  // セロハンの厚みムラの段数
  var CELLO = 330;            // セロハン 1 枚のレタデーション (nm)
  var TAPE = 150;             // セロハンテープ
  var AX = PI / 4;            // セロハンの向き（全部そろえて貼ってある）
  var AXR = AX + PI / 2;      // 90° 回して貼ったピース（色が引き算になる）

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ------------------------------------------------------------------
  //  形
  // ------------------------------------------------------------------
  function ngon(n, r, rot) {
    var p = [];
    for (var i = 0; i < n; i++) {
      var a = rot + i * TAU / n;
      p.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return p;
  }
  function kite(a, r0, r1, rm, w) {
    var ca = Math.cos(a), sa = Math.sin(a);
    return [
      [r0 * ca, r0 * sa],
      [rm * ca - w * sa, rm * sa + w * ca],
      [r1 * ca, r1 * sa],
      [rm * ca + w * sa, rm * sa - w * ca]
    ];
  }
  function tri(a, r0, r1, w) {
    var ca = Math.cos(a), sa = Math.sin(a);
    return [
      [r0 * ca - w * sa, r0 * sa + w * ca],
      [r1 * ca, r1 * sa],
      [r0 * ca + w * sa, r0 * sa - w * ca]
    ];
  }
  function strip(cx, cy, len, wid, a) {
    var ca = Math.cos(a), sa = Math.sin(a), l = len / 2, w = wid / 2;
    return [
      [cx - l * ca + w * sa, cy - l * sa - w * ca],
      [cx + l * ca + w * sa, cy + l * sa - w * ca],
      [cx + l * ca - w * sa, cy + l * sa + w * ca],
      [cx - l * ca - w * sa, cy - l * sa + w * ca]
    ];
  }
  function starPts(n, ro, ri, rot) {
    var p = [];
    for (var i = 0; i < n * 2; i++) {
      var r = (i % 2) ? ri : ro, a = rot - PI / 2 + i * PI / n;
      p.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return p;
  }
  // ローカル座標 → 貼り絵座標
  function xf(pts, cx, cy, rot, s) {
    var c = Math.cos(rot) * s, sn = Math.sin(rot) * s;
    return pts.map(function (p) { return [cx + p[0] * c - p[1] * sn, cy + p[0] * sn + p[1] * c]; });
  }

  // ------------------------------------------------------------------
  //  貼り絵のデザイン
  // ------------------------------------------------------------------
  function makeDesign(id) {
    var P = [];
    var R = rng(1000 + id * 77);
    function add(pts, th, gam) {
      var q = pts.map(function (v) { return [v[0] + (R() - 0.5) * 0.008, v[1] + (R() - 0.5) * 0.008]; });
      P.push({ pts: q, th: th + (R() - 0.5) * 0.010, gam: gam * (0.98 + R() * 0.04) });
    }
    var k, a;
    if (id === 0) {
      add(ngon(16, 0.97, PI / 16), AX, CELLO);
      add(ngon(4, 0.90, 0), AX, CELLO);
      add(ngon(4, 0.90, PI / 4), AX, CELLO);
      for (k = 0; k < 8; k++) add(kite(PI / 8 + k * PI / 4, 0.46, 0.95, 0.74, 0.13), AX, TAPE);
      add(ngon(8, 0.40, PI / 8), AX, CELLO);
      for (k = 0; k < 8; k++) add(tri(k * PI / 4, 0.12, 0.38, 0.07), AXR, TAPE);
      add(ngon(4, 0.15, PI / 4), AX, CELLO);
      for (k = 0; k < 16; k++) {
        a = k * PI / 8 + PI / 16;
        add(tri(a, 0.985, 0.82, 0.075), (k % 2) ? AX : AXR, (k % 2) ? CELLO : TAPE);
      }
    } else if (id === 1) {
      add(ngon(6, 0.97, 0), AX, CELLO);
      add(ngon(3, 0.93, -PI / 2), AX, CELLO);
      add(ngon(3, 0.93, PI / 2), AX, TAPE);
      add(ngon(6, 0.36, PI / 6), AX, CELLO);
      for (k = 0; k < 6; k++) add(kite(PI / 6 + k * PI / 3, 0.40, 0.84, 0.60, 0.12), AXR, TAPE);
      for (k = 0; k < 6; k++) add(kite(k * PI / 3, 0.50, 0.90, 0.66, 0.09), AX, CELLO);
      for (k = 0; k < 12; k++) {
        a = k * PI / 6 + PI / 12;
        add(tri(a, 0.80, 0.95, 0.07), AX, (k % 2) ? CELLO : TAPE);
      }
      add(ngon(6, 0.15, 0), AXR, CELLO);
    } else {
      add(ngon(12, 0.96, PI / 12), AX, CELLO);
      add(ngon(12, 0.78, 0), AX, CELLO);
      add(ngon(12, 0.60, PI / 12), AX, CELLO);
      add(ngon(12, 0.42, 0), AX, CELLO);
      for (k = 0; k < 4; k++) add(strip(0, 0, 1.86, 0.22, k * PI / 4 + PI / 8), (k % 2) ? AX : AXR, TAPE);
      add(ngon(12, 0.22, PI / 12), AX, CELLO);
      for (k = 0; k < 12; k++) add(kite(k * PI / 6, 0.62, 0.95, 0.80, 0.07), AXR, CELLO);
    }
    // シワ（折れ目のところだけ少し厚い → 偏光で見ると細い色の筋）
    for (k = 0; k < 5; k++) {
      var cr = Math.sqrt(R()) * 0.78, ca = R() * TAU;
      var wx = cr * Math.cos(ca), wy = cr * Math.sin(ca);
      var wa = AX + (R() - 0.5) * 0.9, wl = 0.12 + R() * 0.22, ww = 0.006 + R() * 0.006;
      var bend = (R() - 0.5) * 0.25;
      var p1 = strip(wx - Math.cos(wa) * wl * 0.25, wy - Math.sin(wa) * wl * 0.25, wl * 0.5, ww, wa);
      var p2 = strip(wx + Math.cos(wa + bend) * wl * 0.25, wy + Math.sin(wa + bend) * wl * 0.25, wl * 0.5, ww * 0.8, wa + bend);
      P.push({ pts: p1, th: AX, gam: 26 + R() * 18, crease: true });
      P.push({ pts: p2, th: AX, gam: 20 + R() * 14, crease: true });
    }
    return { id: id, pieces: P };
  }

  // ------------------------------------------------------------------
  //  変な形のフィルム（ローカル座標, 大きさは貼り絵半径 = 1 に対して）
  // ------------------------------------------------------------------
  var SPOON = { bx: -0.13, ba: 0.15, bb: 0.105, hx0: 0.0, hx1: 0.40, hw: 0.032 };
  function spoonInside(u, v) {
    var S = SPOON;
    var e = ((u - S.bx) / S.ba) * ((u - S.bx) / S.ba) + (v / S.bb) * (v / S.bb);
    if (e <= 1) return true;
    if (u >= S.hx0 - 0.04 && u <= S.hx1) {
      // 首は少し細く、柄の先は丸く
      var w = S.hw * (u < 0.06 ? 0.85 + 0.15 * Math.max(0, u) / 0.06 : 1);
      if (Math.abs(v) <= w) return true;
    }
    var dx = u - S.hx1;
    return dx * dx + v * v <= (S.hw * 1.25) * (S.hw * 1.25);
  }
  function spoonOutline() {
    var S = SPOON, pts = [], i, a;
    // 柄（上側） → 先端の丸 → 柄（下側） → 皿
    var ta = Math.asin(Math.min(1, S.hw * 0.85 / S.bb)); // 皿と柄のつなぎ目
    var nx = S.bx + S.ba * Math.cos(ta);
    pts.push([nx, S.hw * 0.85]);
    pts.push([0.06, S.hw]);
    pts.push([S.hx1, S.hw]);
    for (i = 1; i < 12; i++) {
      a = PI / 2 - i * PI / 12;
      pts.push([S.hx1 + S.hw * 1.25 * Math.cos(a) * 0.95, S.hw * 1.25 * Math.sin(a) * (i === 0 ? 0.8 : 1)]);
    }
    pts.push([S.hx1, -S.hw]);
    pts.push([0.06, -S.hw]);
    pts.push([nx, -S.hw * 0.85]);
    for (i = 1; i < 40; i++) {
      a = -ta - i * (TAU - 2 * ta) / 40;
      pts.push([S.bx + S.ba * Math.cos(a), S.bb * Math.sin(a)]);
    }
    return [pts];
  }
  // 力がかかってできた「ゆがみ」の分布（首と、柄の先と、皿のふち）
  function spoonGam(u, v) {
    var S = SPOON;
    var rho = Math.sqrt(((u - S.bx) / S.ba) * ((u - S.bx) / S.ba) + (v / S.bb) * (v / S.bb));
    var g = 170;
    g += 1500 * Math.exp(-((u - 0.015) / 0.07) * ((u - 0.015) / 0.07)) * (1 - 0.4 * Math.min(1, Math.abs(v) / 0.07));
    if (u < 0) g += 950 * Math.pow(Math.min(1, rho), 4);
    g += 700 * Math.exp(-((u - S.hx1) / 0.06) * ((u - S.hx1) / 0.06));
    g += 120 * Math.sin(u * 28 + 260 * v * v);
    return g;
  }

  function blobR(seed) {
    var R = rng(seed);
    var a1 = R() * TAU, a2 = R() * TAU, a3 = R() * TAU;
    return function (t) { return 0.25 * (1 + 0.13 * Math.sin(3 * t + a1) + 0.08 * Math.sin(5 * t + a2) + 0.05 * Math.sin(8 * t + a3)); };
  }
  var CRUMPLE = (function () {
    var R = rng(77), seeds = [];
    while (seeds.length < 15) {
      var x = R() * 0.6 - 0.3, y = R() * 0.6 - 0.3;
      if (x * x + y * y < 0.3 * 0.3) seeds.push({ x: x, y: y, k: (R() * 8) | 0, n: [1, 2, 3, 2, 4, 1.5][(R() * 6) | 0] });
    }
    return { seeds: seeds, br: blobR(31) };
  })();
  function crumpleCell(u, v) {
    var s = CRUMPLE.seeds, b1 = 1e9, b2 = 1e9, bi = 0;
    for (var i = 0; i < s.length; i++) {
      var dx = u - s[i].x, dy = v - s[i].y, d = dx * dx + dy * dy;
      if (d < b1) { b2 = b1; b1 = d; bi = i; } else if (d < b2) b2 = d;
    }
    return { i: bi, edge: Math.sqrt(b2) - Math.sqrt(b1) };
  }
  function crumpleInside(u, v) {
    var r = Math.hypot(u, v);
    return r <= CRUMPLE.br(Math.atan2(v, u));
  }
  function crumpleOutline() {
    var p = [];
    for (var i = 0; i < 64; i++) { var t = i * TAU / 64, r = CRUMPLE.br(t); p.push([r * Math.cos(t), r * Math.sin(t)]); }
    return [p];
  }

  // ぐるぐるリボン（うずまき）: 中心線の点列
  function ribbonCenter() {
    var c = [];
    for (var i = 0; i <= 80; i++) {
      var t = i / 80, r = 0.04 + 0.235 * t, a = 3.1 * PI * t;
      c.push({ x: r * Math.cos(a), y: r * Math.sin(a), a: a, t: t });
    }
    return c;
  }
  var RIB_W = 0.034;
  function ribbonEdges() {
    var c = ribbonCenter(), L = [], Rr = [];
    for (var i = 0; i < c.length; i++) {
      var p = c[i], q = c[Math.min(c.length - 1, i + 1)], o = c[Math.max(0, i - 1)];
      var tx = q.x - o.x, ty = q.y - o.y, tl = Math.hypot(tx, ty) || 1;
      var nx = -ty / tl, ny = tx / tl;
      L.push([p.x + nx * RIB_W, p.y + ny * RIB_W]);
      Rr.push([p.x - nx * RIB_W, p.y - ny * RIB_W]);
    }
    return { c: c, L: L, R: Rr };
  }
  function ribbonOutline() {
    var e = ribbonEdges();
    return [e.L.concat(e.R.slice().reverse())];
  }

  var ITEM_TYPES = ['star', 'ribbon', 'crumple', 'spoon'];
  var ITEM_R = { star: 0.25, ribbon: 0.29, crumple: 0.29, spoon: 0.30 }; // 当たり判定の半径
  function itemOutline(type) {
    if (type === 'star') return [starPts(5, 0.25, 0.11, 0), ngon(5, 0.125, -PI / 2 + PI / 5)];
    if (type === 'ribbon') return ribbonOutline();
    if (type === 'crumple') return crumpleOutline();
    return spoonOutline();
  }
  function itemInside(type, u, v) {
    if (type === 'star') return pointInPoly(starPts(5, 0.25, 0.11, 0), u, v);
    if (type === 'crumple') return crumpleInside(u, v);
    if (type === 'spoon') return spoonInside(u, v);
    return Math.hypot(u, v) < 0.29;
  }
  function pointInPoly(p, x, y) {
    var c = false;
    for (var i = 0, j = p.length - 1; i < p.length; j = i++) {
      if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
    }
    return c;
  }

  // テープ（ギザギザの切り口つき）: ローカル (a: 長さ方向, b: 幅方向)
  function tapeInside(a, b, len, wid) {
    if (Math.abs(b) > wid / 2) return false;
    var tooth = 0.016, ph = (b / tooth) % 1; if (ph < 0) ph += 1;
    var zig = tooth * 0.55 * Math.abs(ph * 2 - 1);
    return Math.abs(a) <= len / 2 - zig;
  }
  function tapeOutline(len, wid) {
    var p = [], tooth = 0.016, n = Math.max(2, Math.round(wid / tooth)), i, b;
    var l = len / 2, w = wid / 2;
    for (i = 0; i <= n; i++) { b = -w + i * wid / n; p.push([l - (i % 2 ? 0 : tooth * 0.55), b]); }
    for (i = 0; i <= n; i++) { b = w - i * wid / n; p.push([-l + (i % 2 ? 0 : tooth * 0.55), b]); }
    return p;
  }

  // ------------------------------------------------------------------
  //  ラスタライズ
  // ------------------------------------------------------------------
  function scanPoly(pts, S, cb) {
    var n = pts.length, ymin = Infinity, ymax = -Infinity, i;
    for (i = 0; i < n; i++) { ymin = Math.min(ymin, pts[i][1]); ymax = Math.max(ymax, pts[i][1]); }
    var y0 = Math.max(0, Math.ceil(ymin - 0.5)), y1 = Math.min(S - 1, Math.floor(ymax - 0.5));
    var xs = [];
    for (var y = y0; y <= y1; y++) {
      var yc = y + 0.5;
      xs.length = 0;
      for (i = 0; i < n; i++) {
        var p = pts[i], q = pts[(i + 1) % n];
        if ((p[1] <= yc && q[1] > yc) || (q[1] <= yc && p[1] > yc)) {
          xs.push(p[0] + (yc - p[1]) * (q[0] - p[0]) / (q[1] - p[1]));
        }
      }
      xs.sort(function (a, b) { return a - b; });
      for (i = 0; i + 1 < xs.length; i += 2) {
        var xa = Math.max(0, Math.ceil(xs[i] - 0.5)), xb = Math.min(S, Math.ceil(xs[i + 1] - 0.5));
        if (xb > xa) cb(y, xa, xb);
      }
    }
  }

  function thicknessNoise(u, v, ph) {
    var a = (u + v) * 0.7071, b = (u - v) * 0.7071;
    var n = 0.5 +
      0.16 * Math.sin(b * 9.0 + 2.2 * Math.sin(a * 1.3 + ph[0]) + ph[1]) +
      0.12 * Math.sin(b * 23.0 + 1.4 * Math.sin(a * 2.3 + b * 3.0 + ph[2]) + ph[3]) +
      0.12 * Math.sin(a * 2.2 - b * 4.1 + 1.1 * Math.sin(b * 7.0 + ph[5]) + ph[4]) +
      0.05 * Math.sin(b * 61.0 + 3.0 * Math.sin(a * 5.0) + ph[5]);
    return n < 0 ? 0 : n > 1 ? 1 : n;
  }
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  // ------------------------------------------------------------------
  //  Art: 貼り絵 + あとから挟んだもの
  // ------------------------------------------------------------------
  function Art(designId, S) {
    var design = makeDesign(designId);
    this.id = designId;
    this.S = S;
    this.sc = S / (2 * ARTPAD);
    this.reg = new Uint32Array(S * S);
    this.lv = new Uint8Array(S * S);
    this.idx = new Uint32Array(S * S);
    this.lay = [];
    this.layKey = new Map();
    this.regions = [[]];
    this.keyMap = new Map(); this.keyMap.set('', 0);
    this.cap = 0; this.basis = null; this.refl = null; this.pal = null;
    this.done = 0;
    this.dirty = null;
    this.adds = [];
    var self = this;
    design.pieces.forEach(function (pc) { self.applyPoly(pc.pts, self.layerId(pc.th, pc.gam, !pc.crease)); });
    // 厚みムラの段（ディザで滑らかに）
    var R = rng(500 + designId);
    var ph = [R() * TAU, R() * TAU, R() * TAU, R() * TAU, R() * TAU, R() * TAU];
    var sc = this.sc, lv = this.lv;
    for (var y = 0; y < S; y++) {
      var v = (y + 0.5) / sc - ARTPAD;
      for (var x = 0; x < S; x++) {
        var u = (x + 0.5) / sc - ARTPAD;
        var t = thicknessNoise(u, v, ph) * (V - 1) + (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.47);
        lv[y * S + x] = t < 0 ? 0 : t > V - 1 ? V - 1 : Math.round(t);
      }
    }
    this.base = { reg: this.reg.slice(), n: this.regions.length, keys: new Map(this.keyMap) };
    this.dirty = [0, 0, S, S];
    this.finalize();

    // 切り口の線（デザインぶん）
    this.designOutlines = design.pieces.filter(function (pc) { return !pc.crease; }).map(function (pc) { return pc.pts; });
    this.designVerts = [];
    this.designOutlines.forEach(function (p) { p.forEach(function (q) { self.designVerts.push(q); }); });
    this.rebuildEdges();

    var cv = document.createElement('canvas');
    cv.width = S; cv.height = S;
    this.canvas = cv;
    this.ctx = cv.getContext('2d');
    this.img = this.ctx.createImageData(S, S);
    this.px = new Uint32Array(this.img.data.buffer);
    var chain = [], sz = S;
    while (sz > 40) {
      sz = Math.round(sz / 2);
      var bc = document.createElement('canvas'); bc.width = bc.height = sz;
      chain.push({ c: bc, g: bc.getContext('2d') });
    }
    this.chain = chain;
    this.lastChi = NaN; this.lastExpo = NaN; this.lastSat = NaN;
  }

  Art.prototype.layerId = function (th, gam, real) {
    th = ((th % PI) + PI) % PI;
    var key = th.toFixed(4) + '|' + gam.toFixed(1) + '|' + (real ? 1 : 0);
    var id = this.layKey.get(key);
    if (id === undefined) {
      id = this.lay.length;
      this.lay.push({ th: th, gam: gam, real: !!real });
      this.layKey.set(key, id);
    }
    return id;
  };

  Art.prototype.regionFor = function (o, lid) {
    var lay = this.regions[o].concat([lid]);
    var key = lay.join(',');
    var n = this.keyMap.get(key);
    if (n === undefined) { n = this.regions.length; this.regions.push(lay); this.keyMap.set(key, n); }
    return n;
  };

  Art.prototype.touch = function (x0, y0, x1, y1) {
    var d = this.dirty;
    if (!d) this.dirty = [x0, y0, x1, y1];
    else { d[0] = Math.min(d[0], x0); d[1] = Math.min(d[1], y0); d[2] = Math.max(d[2], x1); d[3] = Math.max(d[3], y1); }
  };

  // 多角形（貼り絵座標）を 1 層ぶん重ねる
  Art.prototype.applyPoly = function (ptsU, lid) {
    var S = this.S, sc = this.sc, off = S / 2, reg = this.reg, self = this;
    var pts = ptsU.map(function (v) { return [v[0] * sc + off, v[1] * sc + off]; });
    var trans = new Int32Array(this.regions.length).fill(-1);
    var x0 = S, y0 = S, x1 = 0, y1 = 0;
    scanPoly(pts, S, function (y, xa, xb) {
      var row = y * S;
      if (xa < x0) x0 = xa; if (xb > x1) x1 = xb; if (y < y0) y0 = y; if (y + 1 > y1) y1 = y + 1;
      for (var x = xa; x < xb; x++) {
        var o = reg[row + x], n = trans[o];
        if (n < 0) { n = self.regionFor(o, lid); trans[o] = n; }
        reg[row + x] = n;
      }
    });
    if (x1 > x0) this.touch(x0, y0, x1, y1);
  };

  // 範囲 [u0,v0]-[u1,v1]（貼り絵座標）の各ピクセルで fn(u,v) が返す層を重ねる（-1 は何もしない）
  Art.prototype.applyField = function (u0, v0, u1, v1, fn) {
    var S = this.S, sc = this.sc, reg = this.reg;
    var xa = Math.max(0, Math.floor((u0 + ARTPAD) * sc)), xb = Math.min(S, Math.ceil((u1 + ARTPAD) * sc));
    var ya = Math.max(0, Math.floor((v0 + ARTPAD) * sc)), yb = Math.min(S, Math.ceil((v1 + ARTPAD) * sc));
    if (xb <= xa || yb <= ya) return;
    var trans = new Map();
    for (var y = ya; y < yb; y++) {
      var v = (y + 0.5) / sc - ARTPAD, row = y * S;
      for (var x = xa; x < xb; x++) {
        var lid = fn((x + 0.5) / sc - ARTPAD, v);
        if (lid < 0) continue;
        var o = reg[row + x], k = o * 65536 + lid, n = trans.get(k);
        if (n === undefined) { n = this.regionFor(o, lid); trans.set(k, n); }
        reg[row + x] = n;
      }
    }
    this.touch(xa, ya, xb, yb);
  };

  // 新しい領域の基底を計算し、触った範囲の色番号を更新
  Art.prototype.finalize = function () {
    var nR = this.regions.length, need = nR * V;
    if (need > this.cap) {
      var cap = Math.max(need, Math.round(this.cap * 1.6), 2048);
      var nb = new Float32Array(cap * 9), nr = new Float32Array(cap);
      if (this.basis) { nb.set(this.basis.subarray(0, this.done * V * 9)); nr.set(this.refl.subarray(0, this.done * V)); }
      this.basis = nb; this.refl = nr; this.pal = new Uint32Array(cap); this.cap = cap;
      this.lastChi = NaN;
    }
    var layers = [], ri, lv2, j;
    for (ri = this.done; ri < nR; ri++) {
      var ids = this.regions[ri];
      var nReal = 0;
      for (j = 0; j < ids.length; j++) if (this.lay[ids[j]].real) nReal++;
      var rf = Math.pow(0.99, nReal);
      for (lv2 = 0; lv2 < V; lv2++) {
        var f = 1 + 0.032 * (lv2 / (V - 1) - 0.5);
        layers.length = ids.length;
        for (j = 0; j < ids.length; j++) { var L = this.lay[ids[j]]; layers[j] = { th: L.th, gam: L.gam * f }; }
        O.basis(layers, this.basis, (ri * V + lv2) * 9);
        this.refl[ri * V + lv2] = rf;
      }
    }
    this.done = nR;
    this.nE = nR * V;
    this.nRegions = nR;
    var d = this.dirty;
    if (d) {
      var S = this.S, reg = this.reg, lv = this.lv, idx = this.idx;
      for (var y = d[1]; y < d[3]; y++) {
        var row = y * S;
        for (var x = d[0]; x < d[2]; x++) {
          var i = row + x, r = reg[i];
          idx[i] = r === 0 ? 0 : r * V + lv[i];
        }
      }
      this.dirty = null;
    }
    this.lastChi = NaN;
  };

  // 光源を変えたら全部計算しなおす
  Art.prototype.relight = function () { this.done = 0; this.finalize(); };

  Art.prototype.rebuildEdges = function () {
    var p = new Path2D(), verts = this.designVerts.slice();
    function poly(pts) {
      p.moveTo(pts[0][0], pts[0][1]);
      for (var j = 1; j < pts.length; j++) p.lineTo(pts[j][0], pts[j][1]);
      p.closePath();
    }
    this.designOutlines.forEach(poly);
    this.adds.forEach(function (a) {
      a.outlines.forEach(function (o) { poly(o); });
      a.verts.forEach(function (v) { verts.push(v); });
    });
    this.edges = p;
    this.verts = verts;
  };

  // ------------------------------------------------------------------
  //  あとから挟む
  // ------------------------------------------------------------------
  // tape: {cx, cy, ang, len, wid}
  Art.prototype.applyTape = function (t) {
    var lid = this.layerId(t.ang, TAPE, true);
    var c = Math.cos(t.ang), s = Math.sin(t.ang);
    var r = Math.hypot(t.len, t.wid) / 2 + 0.02, lim = 0.985 * 0.985;
    this.applyField(t.cx - r, t.cy - r, t.cx + r, t.cy + r, function (u, v) {
      if (u * u + v * v > lim) return -1;
      var du = u - t.cx, dv = v - t.cy;
      return tapeInside(du * c + dv * s, -du * s + dv * c, t.len, t.wid) ? lid : -1;
    });
  };

  // item: {type, cx, cy, rot, s}
  Art.prototype.applyItem = function (it) {
    var self = this, c = Math.cos(it.rot), s = Math.sin(it.rot), k = it.s;
    var r = 0.46 * k;
    function local(u, v) { var du = (u - it.cx) / k, dv = (v - it.cy) / k; return [du * c + dv * s, -du * s + dv * c]; }
    var lim = 0.985 * 0.985;
    if (it.type === 'star') {
      this.applyPoly(xf(starPts(5, 0.25, 0.11, 0), it.cx, it.cy, it.rot, k), this.layerId(it.rot + 0.42, CELLO, true));
      this.applyPoly(xf(ngon(5, 0.125, -PI / 2 + PI / 5), it.cx, it.cy, it.rot, k), this.layerId(it.rot - 0.62, CELLO * 1.15, true));
    } else if (it.type === 'crumple') {
      var lids = CRUMPLE.seeds.map(function (sd) { return self.layerId(it.rot + sd.k * PI / 8, CELLO * sd.n, true); });
      var creaseLid = CRUMPLE.seeds.map(function (sd) { return self.layerId(it.rot + sd.k * PI / 8 + PI / 5, CELLO * sd.n + 90, true); });
      this.applyField(it.cx - r, it.cy - r, it.cx + r, it.cy + r, function (u, v) {
        if (u * u + v * v > lim) return -1;
        var q = local(u, v);
        if (!crumpleInside(q[0], q[1])) return -1;
        var cl = crumpleCell(q[0], q[1]);
        return cl.edge < 0.007 ? creaseLid[cl.i] : lids[cl.i];
      });
    } else if (it.type === 'spoon') {
      var thH = it.rot, thB = [it.rot - 0.32, it.rot, it.rot + 0.32];
      this.applyField(it.cx - r, it.cy - r, it.cx + r, it.cy + r, function (u, v) {
        if (u * u + v * v > lim) return -1;
        var q = local(u, v);
        if (!spoonInside(q[0], q[1])) return -1;
        var g = Math.round(spoonGam(q[0], q[1]) / 45) * 45;
        var th = q[0] < -0.03 ? thB[Math.max(0, Math.min(2, Math.round(1 + q[1] / 0.07)))] : thH;
        return self.layerId(th, g, true);
      });
    } else {
      var e = ribbonEdges();
      for (var i = 0; i + 1 < e.c.length; i++) {
        var p = e.c[i], q2 = e.c[i + 1];
        var tang = Math.atan2(q2.y - p.y, q2.x - p.x);
        var th = Math.round((tang + it.rot) / (PI / 16)) * (PI / 16);
        var quad = xf([e.L[i], e.L[i + 1], e.R[i + 1], e.R[i]], it.cx, it.cy, it.rot, k);
        this.applyPoly(quad, this.layerId(th, 420, true));
      }
    }
  };

  function outlineInCircle(pts) {
    return pts.map(function (p) {
      var r = Math.hypot(p[0], p[1]);
      return r > 0.985 ? [p[0] * 0.985 / r, p[1] * 0.985 / r] : p;
    });
  }

  // 追加して記録（finalize まで行う）
  Art.prototype.add = function (rec) {
    if (rec.kind === 'tape') {
      this.applyTape(rec);
      var o = outlineInCircle(xf(tapeOutline(rec.len, rec.wid), rec.cx, rec.cy, rec.ang, 1));
      rec.outlines = [o];
      rec.verts = [o[0], o[(o.length / 2) | 0]];
    } else {
      this.applyItem(rec);
      rec.outlines = itemOutline(rec.type).map(function (pl) { return outlineInCircle(xf(pl, rec.cx, rec.cy, rec.rot, rec.s)); });
      rec.verts = rec.outlines[0].filter(function (_, i) { return i % 4 === 0; });
    }
    this.adds.push(rec);
    this.finalize();
    this.rebuildEdges();
    return rec;
  };

  // はがす: 元の貼り絵から貼り直す
  Art.prototype.remove = function (pred) {
    var keep = this.adds.filter(function (a) { return !pred(a); });
    if (keep.length === this.adds.length) return false;
    this.reg.set(this.base.reg);
    this.regions.length = this.base.n;
    this.keyMap = new Map(this.base.keys);
    this.done = Math.min(this.done, this.base.n);
    this.adds = [];
    var self = this;
    keep.forEach(function (a) { if (a.kind === 'tape') self.applyTape(a); else self.applyItem(a); self.adds.push(a); });
    this.dirty = [0, 0, this.S, this.S];
    this.finalize();
    this.rebuildEdges();
    return true;
  };

  root.F57Art = {
    Art: Art,
    makeDesign: makeDesign,
    rng: rng,
    V: V, ARTPAD: ARTPAD, CELLO: CELLO, TAPE: TAPE, AX: AX,
    ITEM_TYPES: ITEM_TYPES, ITEM_R: ITEM_R,
    itemOutline: itemOutline, itemInside: itemInside,
    tapeOutline: tapeOutline, starPts: starPts, xf: xf,
    crumpleCell: crumpleCell, crumpleInside: crumpleInside,
    ribbonEdges: ribbonEdges, spoonInside: spoonInside
  };
})(typeof window !== 'undefined' ? window : globalThis);
