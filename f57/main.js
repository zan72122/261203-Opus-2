/*
 * f57 偏光アート
 *
 * ライトボックス（下に偏光板が内蔵）の上に、無色透明なセロハンの貼り絵。
 * そのままでは何も見えない。上から偏光板をのせて回すと、干渉色の模様が現れる。
 *
 * 描画は素の Canvas 2D のみ。色は optics.js のジョーンズ計算 + 分光積分で決める。
 */
(function () {
  'use strict';

  var O = window.Optics;
  var PI = Math.PI, TAU = PI * 2;

  // ------------------------------------------------------------------
  //  設定
  // ------------------------------------------------------------------
  // 画質の段階。重い端末では自動で下げる（iPad 負荷対策）
  var QUALITY = [
    { pix: 3.4e6, smax: 900 },  // キャンバス 1 枚あたりの最大デバイスピクセル数 / 貼り絵ビットマップの最大辺
    { pix: 2.4e6, smax: 760 },
    { pix: 1.6e6, smax: 620 }
  ];
  var qLevel = 0;
  var FIXQ = /[?&]fixq\b/.test(location.search); // 確認用: 自動画質低下を止める
  var MAX_PIX = QUALITY[0].pix;
  var ART_SMAX = QUALITY[0].smax;
  var ARTPAD = 1.04;          // ビットマップが覆う範囲（貼り絵半径 = 1）
  var V = 8;                  // セロハンの厚みムラの段数
  var WHITE = 0.96;           // ライトボックスの白（線形）
  var SAT = 1.12;             // わずかな彩度補正（目の前で見たときの鮮やかさ）
  var CELLO = 330;            // セロハン 1 枚のレタデーション (nm)
  var TAPE = 150;             // セロハンテープ
  var AX = PI / 4;            // セロハンの向き（全部そろえて貼ってある）
  var AXR = AX + PI / 2;      // 90° 回して貼ったピース（色が引き算になる）
  var SHEET_AXIS = PI / 4;    // 上の偏光板の透過軸（シートの辺に対して 45°）

  // ------------------------------------------------------------------
  //  乱数
  // ------------------------------------------------------------------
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
  //  貼り絵のデザイン（単位円内の多角形）
  // ------------------------------------------------------------------
  function ngon(n, r, rot) {
    var p = [];
    for (var i = 0; i < n; i++) {
      var a = rot + i * TAU / n;
      p.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return p;
  }
  function polar(a, r) { return [r * Math.cos(a), r * Math.sin(a)]; }
  // 角度 a 方向に r0 → r1 の菱形（最大幅 w は rm の位置）
  function kite(a, r0, r1, rm, w) {
    var ca = Math.cos(a), sa = Math.sin(a);
    return [
      [r0 * ca, r0 * sa],
      [rm * ca - w * sa, rm * sa + w * ca],
      [r1 * ca, r1 * sa],
      [rm * ca + w * sa, rm * sa - w * ca]
    ];
  }
  // 角度 a 方向に、底辺 r0（半幅 w）→ 頂点 r1 の三角形
  function tri(a, r0, r1, w) {
    var ca = Math.cos(a), sa = Math.sin(a);
    return [
      [r0 * ca - w * sa, r0 * sa + w * ca],
      [r1 * ca, r1 * sa],
      [r0 * ca + w * sa, r0 * sa - w * ca]
    ];
  }
  // 中心 (cx,cy)、長さ len、幅 wid、角度 a の帯
  function strip(cx, cy, len, wid, a) {
    var ca = Math.cos(a), sa = Math.sin(a), l = len / 2, w = wid / 2;
    return [
      [cx - l * ca + w * sa, cy - l * sa - w * ca],
      [cx + l * ca + w * sa, cy + l * sa - w * ca],
      [cx + l * ca - w * sa, cy + l * sa + w * ca],
      [cx - l * ca - w * sa, cy - l * sa + w * ca]
    ];
  }

  function makeDesign(id) {
    var P = [];
    var R = rng(1000 + id * 77);
    function add(pts, th, gam) {
      // 手でハサミで切ったような、ごくわずかなゆがみ・貼り角度のずれ
      var q = pts.map(function (v) { return [v[0] + (R() - 0.5) * 0.008, v[1] + (R() - 0.5) * 0.008]; });
      P.push({ pts: q, th: th + (R() - 0.5) * 0.010, gam: gam * (0.98 + R() * 0.04) });
    }
    var k, a;
    if (id === 0) {
      // ばら窓（8 回対称）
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
      // 六芒星（6 回対称）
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
      // 虹の輪 + ひかりの帯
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
  var DESIGN_COUNT = 3;

  // ------------------------------------------------------------------
  //  ラスタライズ → 重なり領域マップ → 領域ごとの色の基底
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

  // セロハンの厚みムラ（巻き方向にそった筋）
  function thicknessNoise(u, v, ph) {
    var a = (u + v) * 0.7071, b = (u - v) * 0.7071; // a: 筋の方向, b: 直交
    var n = 0.5 +
      0.16 * Math.sin(b * 9.0 + 2.2 * Math.sin(a * 1.3 + ph[0]) + ph[1]) +
      0.12 * Math.sin(b * 23.0 + 1.4 * Math.sin(a * 2.3 + b * 3.0 + ph[2]) + ph[3]) +
      0.12 * Math.sin(a * 2.2 - b * 4.1 + 1.1 * Math.sin(b * 7.0 + ph[5]) + ph[4]) +
      0.05 * Math.sin(b * 61.0 + 3.0 * Math.sin(a * 5.0) + ph[5]);
    return n < 0 ? 0 : n > 1 ? 1 : n;
  }
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  function buildArt(design, S) {
    var pcs = design.pieces;
    var reg = new Uint16Array(S * S);
    var regions = [[]];
    var keyMap = new Map();
    keyMap.set('', 0);
    var sc = S / (2 * ARTPAD), off = S / 2;
    pcs.forEach(function (pc, pi) {
      var trans = new Int32Array(regions.length).fill(-1);
      var pts = pc.pts.map(function (v) { return [v[0] * sc + off, v[1] * sc + off]; });
      scanPoly(pts, S, function (y, xa, xb) {
        var row = y * S;
        for (var x = xa; x < xb; x++) {
          var o = reg[row + x], nId = trans[o];
          if (nId < 0) {
            var lay = regions[o].concat([pi]);
            var key = lay.join(',');
            nId = keyMap.get(key);
            if (nId === undefined) { nId = regions.length; regions.push(lay); keyMap.set(key, nId); }
            trans[o] = nId;
          }
          reg[row + x] = nId;
        }
      });
    });

    // 厚みムラの段（ディザで滑らかに）
    var R = rng(500 + design.id);
    var ph = [R() * TAU, R() * TAU, R() * TAU, R() * TAU, R() * TAU, R() * TAU];
    var idx = new Uint16Array(S * S);
    for (var y = 0; y < S; y++) {
      var v = (y + 0.5) / sc - ARTPAD;
      for (var x = 0; x < S; x++) {
        var i = y * S + x, r = reg[i];
        if (r === 0) { idx[i] = 0; continue; }
        var u = (x + 0.5) / sc - ARTPAD;
        var t = thicknessNoise(u, v, ph) * (V - 1) + (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.47);
        var lv = t < 0 ? 0 : t > V - 1 ? V - 1 : Math.round(t);
        idx[i] = r * V + lv;
      }
    }

    // 領域 × 厚み段 ごとの色の基底
    var nE = regions.length * V;
    var basis = new Float32Array(nE * 9);
    var refl = new Float32Array(nE);
    for (var ri = 0; ri < regions.length; ri++) {
      var layIdx = regions[ri];
      var nReal = layIdx.filter(function (pi) { return !pcs[pi].crease; }).length;
      var rf = Math.pow(0.99, nReal); // 1 枚ごとの表面反射ロス
      for (var lv2 = 0; lv2 < V; lv2++) {
        var f = 1 + 0.032 * (lv2 / (V - 1) - 0.5);
        var layers = layIdx.map(function (pi) { return { th: pcs[pi].th, gam: pcs[pi].gam * f }; });
        O.basis(layers, basis, (ri * V + lv2) * 9);
        refl[ri * V + lv2] = rf;
      }
    }

    // 切り口の線（Path2D, 単位座標）
    var edges = new Path2D();
    pcs.forEach(function (pc) {
      if (pc.crease) return;
      edges.moveTo(pc.pts[0][0], pc.pts[0][1]);
      for (var j = 1; j < pc.pts.length; j++) edges.lineTo(pc.pts[j][0], pc.pts[j][1]);
      edges.closePath();
    });
    // きらめき用の頂点
    var verts = [];
    pcs.forEach(function (pc) { if (!pc.crease) pc.pts.forEach(function (p) { verts.push(p); }); });

    var cv = document.createElement('canvas');
    cv.width = S; cv.height = S;
    var cx = cv.getContext('2d');
    var img = cx.createImageData(S, S);
    // 光のにじみ用（縮小 → 拡大でぼかす）
    var chain = [], sz = S;
    while (sz > 40) {
      sz = Math.round(sz / 2);
      var bc = document.createElement('canvas'); bc.width = bc.height = sz;
      chain.push({ c: bc, g: bc.getContext('2d') });
    }
    return {
      chain: chain,
      S: S, idx: idx, nE: nE, basis: basis, refl: refl,
      nRegions: regions.length, edges: edges, verts: verts,
      canvas: cv, ctx: cx, img: img, px: new Uint32Array(img.data.buffer),
      pal: new Uint32Array(nE), lastChi: NaN, lastExpo: NaN
    };
  }

  function pack(r, g, b) {
    return ((255 << 24) | (O.enc(b) << 16) | (O.enc(g) << 8) | O.enc(r)) >>> 0;
  }

  // 上の偏光板（角度 chi）越しの色をパレットに
  function paletteAt(art, chi, expo, sat) {
    if (sat === undefined) sat = SAT;
    var c = Math.cos(chi), s = Math.sin(chi);
    var cc = c * c, ss = s * s, s2 = 2 * c * s;
    var B = art.basis, pal = art.pal, rf = art.refl, sh = O.shoulder;
    for (var i = 0, k = 0; i < art.nE; i++, k += 9) {
      var m = expo * rf[i];
      var r = (B[k] * cc + B[k + 3] * ss + B[k + 6] * s2) * m;
      var g = (B[k + 1] * cc + B[k + 4] * ss + B[k + 7] * s2) * m;
      var b = (B[k + 2] * cc + B[k + 5] * ss + B[k + 8] * s2) * m;
      var L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = L + (r - L) * sat; g = L + (g - L) * sat; b = L + (b - L) * sat;
      if (r < 0) r = 0; if (g < 0) g = 0; if (b < 0) b = 0;
      pal[i] = pack(sh(r), sh(g), sh(b));
    }
  }
  // 偏光板なし（ライトボックスの白に、反射ロスでごくわずかに影）
  function palettePlain(art) {
    for (var i = 0; i < art.nE; i++) {
      var v = WHITE * art.refl[i];
      art.pal[i] = pack(v, v, v * 1.005);
    }
  }
  function renderArt(art) {
    var px = art.px, idx = art.idx, pal = art.pal, n = idx.length;
    for (var i = 0; i < n; i++) px[i] = pal[idx[i]];
    art.ctx.putImageData(art.img, 0, 0);
  }
  function colorOf(art, i) {
    var p = art.pal[i];
    return 'rgb(' + (p & 255) + ',' + ((p >>> 8) & 255) + ',' + ((p >>> 16) & 255) + ')';
  }

  // ------------------------------------------------------------------
  //  キャンバスとレイアウト
  // ------------------------------------------------------------------
  var bg = document.getElementById('bg'), fx = document.getElementById('fx');
  var bctx = bg.getContext('2d'), ctx = fx.getContext('2d', { alpha: true });
  var W = 0, H = 0, dpr = 1;
  var L = {};
  var deskCanvas = null;

  function layout() {
    W = Math.max(1, window.innerWidth);
    H = Math.max(1, window.innerHeight);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    if (W * H * dpr * dpr > MAX_PIX) dpr = Math.sqrt(MAX_PIX / (W * H));
    [bg, fx].forEach(function (c) {
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      c.style.width = W + 'px'; c.style.height = H + 'px';
    });
    var land = W >= H;
    var R = land ? Math.min(0.385 * H, 0.30 * W) : Math.min(0.385 * W, 0.30 * H);
    L.land = land; L.R = R;
    L.cx = W / 2; L.cy = H / 2;
    L.phw = (land ? 1.28 : 1.12) * R;
    L.phh = (land ? 1.12 : 1.28) * R;
    L.bz = 0.085 * R;
    L.hs = 1.10 * R;
    L.panelR = 0.05 * R;
    if (land) { L.homeX = W + L.hs * 0.50; L.homeY = H / 2 + R * 0.05; }
    else { L.homeX = W / 2 + R * 0.05; L.homeY = H + L.hs * 0.50; }
    L.panel = new Path2D();
    rrect(L.panel, L.cx - L.phw, L.cy - L.phh, 2 * L.phw, 2 * L.phh, L.panelR);
    L.outsidePanel = new Path2D();
    L.outsidePanel.rect(-10, -10, W + 20, H + 20);
    rrect(L.outsidePanel, L.cx - L.phw, L.cy - L.phh, 2 * L.phw, 2 * L.phh, L.panelR);
    var g = ctx.createRadialGradient(L.cx, L.cy, R * 0.6, L.cx, L.cy, Math.hypot(L.phw, L.phh) * 1.05);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.07)');
    L.vignette = g;
    // チップ（模様えらび）の位置
    var chipR, gap;
    if (land) {
      var side = (W - 2 * (L.phw + L.bz)) / 2;
      chipR = Math.max(20, Math.min(36, side * 0.36));
      gap = chipR * 2.7;
      L.chips = [];
      for (var i = 0; i < DESIGN_COUNT; i++) L.chips.push({ x: Math.max(chipR + 10, side / 2), y: H / 2 + (i - 1) * gap, r: chipR });
    } else {
      var top = (H - 2 * (L.phh + L.bz)) / 2;
      chipR = Math.max(20, Math.min(36, top * 0.36));
      gap = chipR * 2.7;
      L.chips = [];
      for (var j = 0; j < DESIGN_COUNT; j++) L.chips.push({ x: W / 2 + (j - 1) * gap, y: Math.max(chipR + 10, top / 2), r: chipR });
    }
  }

  function rrect(p, x, y, w, h, r) {
    p.moveTo(x + r, y);
    p.lineTo(x + w - r, y); p.arcTo(x + w, y, x + w, y + r, r);
    p.lineTo(x + w, y + h - r); p.arcTo(x + w, y + h, x + w - r, y + h, r);
    p.lineTo(x + r, y + h); p.arcTo(x, y + h, x, y + h - r, r);
    p.lineTo(x, y + r); p.arcTo(x, y, x + r, y, r);
    p.closePath();
  }

  // ------------------------------------------------------------------
  //  背景（机・ライトボックス・偏光板なしの貼り絵）: 静的レイヤー
  // ------------------------------------------------------------------
  function drawDesk() {
    var c = document.createElement('canvas');
    c.width = bg.width; c.height = bg.height;
    var g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var R = rng(42);
    var base = g.createLinearGradient(0, 0, W, H);
    base.addColorStop(0, '#9a6a43');
    base.addColorStop(0.5, '#875a37');
    base.addColorStop(1, '#6f4729');
    g.fillStyle = base;
    g.fillRect(0, 0, W, H);
    // 板目（板は横方向）
    var plank = Math.max(120, Math.min(W, H) * 0.24);
    var planks = Math.ceil(H / plank) + 1;
    for (var p = 0; p < planks; p++) {
      var y0 = p * plank - plank * 0.35;
      // 板ごとの色むら
      g.fillStyle = 'rgba(' + (R() < 0.5 ? '255,220,180' : '40,20,5') + ',' + (0.03 + R() * 0.05) + ')';
      g.fillRect(0, y0, W, plank);
      // 木目
      var lines = 26;
      for (var l = 0; l < lines; l++) {
        var yy = y0 + R() * plank;
        var amp = 2 + R() * 7, fr = 0.002 + R() * 0.006, ph = R() * TAU;
        g.beginPath();
        for (var x = -10; x <= W + 10; x += 16) {
          var yv = yy + Math.sin(x * fr + ph) * amp + Math.sin(x * fr * 3.1 + ph * 2) * amp * 0.3;
          if (x === -10) g.moveTo(x, yv); else g.lineTo(x, yv);
        }
        var dark = R() < 0.7;
        g.strokeStyle = dark ? 'rgba(55,28,10,' + (0.05 + R() * 0.12) + ')' : 'rgba(255,225,185,' + (0.04 + R() * 0.07) + ')';
        g.lineWidth = 0.6 + R() * 2.2;
        g.stroke();
      }
      // 板の継ぎ目
      g.fillStyle = 'rgba(30,14,4,0.55)';
      g.fillRect(0, y0 + plank - 1.5, W, 1.5);
      g.fillStyle = 'rgba(255,225,190,0.10)';
      g.fillRect(0, y0 + plank, W, 1);
    }
    // 部屋の明かり（左上から）
    var lg = g.createRadialGradient(W * 0.25, H * 0.1, 0, W * 0.25, H * 0.1, Math.hypot(W, H));
    lg.addColorStop(0, 'rgba(255,236,205,0.16)');
    lg.addColorStop(0.6, 'rgba(0,0,0,0)');
    lg.addColorStop(1, 'rgba(0,0,0,0.28)');
    g.fillStyle = lg;
    g.fillRect(0, 0, W, H);
    // 机の上のセロハンの切れはし（ほぼ透明）
    var bits = [[0.08, 0.86, 0.5], [0.9, 0.12, 1.9], [0.12, 0.14, 2.6], [0.86, 0.9, 0.9]];
    bits.forEach(function (b) {
      var bx = W * b[0], by = H * b[1], s = Math.min(W, H) * 0.05;
      g.save(); g.translate(bx, by); g.rotate(b[2]);
      g.beginPath();
      g.moveTo(-s, -s * 0.5); g.lineTo(s * 0.9, -s * 0.7); g.lineTo(s * 0.7, s * 0.6); g.lineTo(-s * 0.8, s * 0.4);
      g.closePath();
      g.fillStyle = 'rgba(255,255,255,0.035)';
      g.fill();
      g.strokeStyle = 'rgba(255,250,240,0.22)';
      g.lineWidth = 0.8;
      g.stroke();
      // つやの反射
      var sg = g.createLinearGradient(-s, -s, s, s);
      sg.addColorStop(0.35, 'rgba(255,255,255,0)');
      sg.addColorStop(0.5, 'rgba(255,255,255,0.10)');
      sg.addColorStop(0.65, 'rgba(255,255,255,0)');
      g.fillStyle = sg; g.fill();
      g.restore();
    });
    // セロハンテープのロール（工作机らしさ）
    var margin = L.land ? (W - 2 * (L.phw + L.bz)) / 2 : (H - 2 * (L.phh + L.bz)) / 2;
    var tr = Math.min(Math.min(W, H) * 0.075, margin * 0.42);
    var tx = L.land ? margin / 2 : W - tr * 1.5;
    var ty = L.land ? H - tr * 1.35 : margin / 2;
    if (tr >= 18) {
    g.save();
    g.translate(tx, ty);
    g.shadowColor = 'rgba(20,8,0,0.45)'; g.shadowBlur = tr * 0.25 * dpr; g.shadowOffsetX = tr * 0.04 * dpr; g.shadowOffsetY = tr * 0.08 * dpr;
    var ring = new Path2D();
    ring.arc(0, 0, tr, 0, TAU); ring.arc(0, 0, tr * 0.56, 0, TAU, true);
    g.fillStyle = 'rgba(235,225,190,0.55)';
    g.fill(ring);
    g.shadowColor = 'transparent';
    // テープの層（年輪のような細い線）
    g.lineWidth = 0.6;
    for (var k = 0; k < 9; k++) {
      var rr = tr * (0.72 + k * 0.032);
      g.strokeStyle = 'rgba(255,250,225,' + (0.10 + (k % 3) * 0.05) + ')';
      g.beginPath(); g.arc(0, 0, rr, 0, TAU); g.stroke();
    }
    // 紙の芯
    var core = new Path2D();
    core.arc(0, 0, tr * 0.70, 0, TAU); core.arc(0, 0, tr * 0.56, 0, TAU, true);
    var cg = g.createLinearGradient(-tr, -tr, tr, tr);
    cg.addColorStop(0, '#d9b98a'); cg.addColorStop(1, '#a9844f');
    g.fillStyle = cg; g.fill(core);
    g.strokeStyle = 'rgba(90,60,25,0.6)'; g.lineWidth = 1;
    g.beginPath(); g.arc(0, 0, tr * 0.56, 0, TAU); g.stroke();
    // つや
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = tr * 0.06; g.lineCap = 'round';
    g.beginPath(); g.arc(0, 0, tr * 0.88, PI * 1.08, PI * 1.42); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1;
    g.beginPath(); g.arc(0, 0, tr, 0, TAU); g.stroke();
    g.restore();
    }
    deskCanvas = c;
  }

  function drawStatic() {
    var g = bctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(deskCanvas, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var x0 = L.cx - L.phw - L.bz, y0 = L.cy - L.phh - L.bz, w0 = 2 * (L.phw + L.bz), h0 = 2 * (L.phh + L.bz);
    // コード
    g.save();
    g.strokeStyle = '#2b2d31'; g.lineWidth = Math.max(4, L.R * 0.022); g.lineCap = 'round';
    g.beginPath();
    if (L.land) { g.moveTo(x0 + w0 * 0.18, y0 + 4); g.bezierCurveTo(x0 + w0 * 0.16, y0 - 40, x0 - 30, y0 - 20, x0 - 60, -20); }
    else { g.moveTo(x0 + 4, y0 + h0 * 0.12); g.bezierCurveTo(x0 - 40, y0 + h0 * 0.1, x0 - 20, y0 - 20, -20, y0 - 50); }
    g.stroke();
    g.restore();
    // 影
    g.save();
    g.shadowColor = 'rgba(20,8,0,0.55)';
    g.shadowBlur = L.R * 0.09 * dpr;
    g.shadowOffsetX = L.R * 0.012 * dpr; g.shadowOffsetY = L.R * 0.03 * dpr;
    var body = new Path2D();
    rrect(body, x0, y0, w0, h0, L.bz * 1.4);
    g.fillStyle = '#34383d';
    g.fill(body);
    g.restore();
    // 本体（白っぽいアルミ）
    var bgr = g.createLinearGradient(x0, y0, x0 + w0 * 0.3, y0 + h0);
    bgr.addColorStop(0, '#4a4f55'); bgr.addColorStop(0.5, '#383c41'); bgr.addColorStop(1, '#2a2d31');
    g.fillStyle = bgr; g.fill(body);
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 1.2;
    var hi = new Path2D(); rrect(hi, x0 + 1, y0 + 1, w0 - 2, h0 - 2, L.bz * 1.35); g.stroke(hi);
    // 電源ランプ
    var lx, ly;
    if (L.land) { lx = x0 + w0 - L.bz * 1.6; ly = y0 + h0 - L.bz * 0.5; } else { lx = x0 + w0 - L.bz * 0.5; ly = y0 + h0 - L.bz * 1.6; }
    var lgl = g.createRadialGradient(lx, ly, 0, lx, ly, L.bz * 0.35);
    lgl.addColorStop(0, 'rgba(140,220,255,1)'); lgl.addColorStop(0.35, 'rgba(60,170,255,0.8)'); lgl.addColorStop(1, 'rgba(60,170,255,0)');
    g.fillStyle = lgl; g.beginPath(); g.arc(lx, ly, L.bz * 0.35, 0, TAU); g.fill();
    // 発光面
    g.save();
    g.shadowColor = 'rgba(235,245,255,0.9)'; g.shadowBlur = L.bz * 0.6 * dpr;
    var wv = O.enc(WHITE);
    g.fillStyle = 'rgb(' + wv + ',' + wv + ',' + Math.min(255, wv + 1) + ')';
    g.fill(L.panel);
    g.restore();
    // 偏光板なしの貼り絵（ほとんど見えない）
    palettePlain(art);
    renderArt(art);
    art.lastChi = NaN;
    g.save();
    g.clip(L.panel);
    var aw = 2 * ARTPAD * L.R;
    g.drawImage(art.canvas, L.cx - aw / 2, L.cy - aw / 2, aw, aw);
    // 切り口がほんのり
    g.translate(L.cx, L.cy); g.scale(L.R, L.R);
    g.lineJoin = 'round';
    g.lineWidth = 1.0 / L.R;
    g.strokeStyle = 'rgba(90,100,110,0.035)';
    g.stroke(art.edges);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = L.vignette;
    g.fill(L.panel);
    g.restore();
    // 発光面のふち
    g.strokeStyle = 'rgba(20,22,25,0.6)'; g.lineWidth = 1;
    g.stroke(L.panel);
  }

  // ------------------------------------------------------------------
  //  状態
  // ------------------------------------------------------------------
  var designId = 0;
  var art = null;
  var chipImgs = [];

  var st = {
    mode: 'intro',      // intro | drag | slide | placed | lift
    x: 0, y: 0, rot: 0, lift: 0, liftT: 0,
    vel: 0,
    dragging: false,
    idle: 0,
    burstDone: false,
    revealedOnce: false,
    anim: null,
    expo: 1, boost: 0,
    peakSign: 0, peakArmed: true,
    assist: 0,
    chipsShown: 0,
    time: 0,
    nudge: 0
  };
  var particles = [];
  // 偏光板のホコリ（シート座標 -1..1）
  var DUST = (function () {
    var R = rng(9);
    var specks = [], fibers = [];
    for (var i = 0; i < 38; i++) specks.push([R() * 1.9 - 0.95, R() * 1.9 - 0.95, 0.7 + R() * R() * 1.6]);
    for (var j = 0; j < 4; j++) {
      var x = R() * 1.6 - 0.8, y = R() * 1.6 - 0.8, a = R() * TAU, l = 0.02 + R() * 0.035;
      fibers.push([x, y, x + Math.cos(a + 0.8) * l, y + Math.sin(a + 0.8) * l, x + Math.cos(a) * l * 1.8, y + Math.sin(a) * l * 1.8]);
    }
    return { specks: specks, fibers: fibers };
  })();
  var dirty = true;

  function chiOf(rot) { return rot + SHEET_AXIS; }

  function rebuildArt() {
    var S = Math.max(160, Math.min(ART_SMAX, Math.round(2 * ARTPAD * L.R * Math.max(1, dpr))));
    art = buildArt(makeDesign(designId), S);
  }

  function buildChips() {
    chipImgs = [];
    for (var i = 0; i < DESIGN_COUNT; i++) {
      var a = buildArt(makeDesign(i), 112);
      paletteAt(a, chiOf(PI / 4), 1.25);
      renderArt(a);
      chipImgs.push(a.canvas);
    }
  }

  // ------------------------------------------------------------------
  //  音（WebAudio で合成。外部ファイルなし）
  // ------------------------------------------------------------------
  var AC = null, master = null, noiseBuf = null, rubGain = null, rubFilt = null;
  function audioInit() {
    try {
      if (AC) {
        if (AC.state !== 'running') {
          AC.resume();
          // iOS: ユーザー操作の中で無音を 1 回鳴らしてロック解除
          var sb = AC.createBufferSource(); sb.buffer = AC.createBuffer(1, 1, 22050); sb.connect(AC.destination); sb.start(0);
        }
        return;
      }
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      AC = new C();
      master = AC.createGain(); master.gain.value = 0.55; master.connect(AC.destination);
      noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
      var d = noiseBuf.getChannelData(0), last = 0;
      for (var i = 0; i < d.length; i++) { var w = Math.random() * 2 - 1; last = last * 0.6 + w * 0.4; d[i] = last; }
      var src = AC.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      rubFilt = AC.createBiquadFilter(); rubFilt.type = 'bandpass'; rubFilt.frequency.value = 2200; rubFilt.Q.value = 0.8;
      rubGain = AC.createGain(); rubGain.gain.value = 0;
      src.connect(rubFilt); rubFilt.connect(rubGain); rubGain.connect(master);
      src.start();
      if (AC.state === 'suspended') AC.resume();
    } catch (e) { AC = null; }
  }
  function setRub(speed) {
    if (!AC) return;
    var gv = Math.min(0.10, Math.abs(speed) * 0.035);
    rubGain.gain.setTargetAtTime(gv, AC.currentTime, 0.06);
    rubFilt.frequency.setTargetAtTime(1600 + Math.min(2400, Math.abs(speed) * 700), AC.currentTime, 0.1);
  }
  function bell(f, t0, vol, dur) {
    if (!AC) return;
    var t = AC.currentTime + t0;
    [[1, 1], [2.756, 0.32], [5.404, 0.12]].forEach(function (pp) {
      var o = AC.createOscillator(), gn = AC.createGain();
      o.type = 'sine'; o.frequency.value = f * pp[0];
      gn.gain.setValueAtTime(0, t);
      gn.gain.linearRampToValueAtTime(vol * pp[1], t + 0.006);
      gn.gain.exponentialRampToValueAtTime(0.0001, t + dur / pp[0] * 1.3);
      o.connect(gn); gn.connect(master);
      o.start(t); o.stop(t + dur * 1.4);
    });
  }
  function noiseHit(t0, dur, f0, f1, vol, type) {
    if (!AC) return;
    var t = AC.currentTime + t0;
    var s = AC.createBufferSource(); s.buffer = noiseBuf;
    var fl = AC.createBiquadFilter(); fl.type = type || 'bandpass'; fl.Q.value = 0.9;
    fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    var gn = AC.createGain();
    gn.gain.setValueAtTime(0, t);
    gn.gain.linearRampToValueAtTime(vol, t + dur * 0.3);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(gn); gn.connect(master);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  var PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5, 1568.0, 1760.0, 2093.0];
  function sndWhoosh() { noiseHit(0, 0.55, 500, 2600, 0.16); }
  function sndPat() { noiseHit(0, 0.12, 900, 220, 0.25, 'lowpass'); }
  function sndBurst() {
    [0, 2, 4, 5, 7, 9, 10].forEach(function (n, i) { bell(PENTA[n], i * 0.07, 0.13, 1.6); });
    noiseHit(0.02, 0.9, 5000, 9000, 0.05, 'highpass');
  }
  var peakNote = 0;
  function sndPeak(bright) {
    var n = bright ? [5, 7, 9, 10][peakNote % 4] : [0, 2, 3, 4][peakNote % 4];
    peakNote++;
    bell(PENTA[n], 0, bright ? 0.10 : 0.07, 1.4);
  }
  function sndTap() { bell(PENTA[3] * 2, 0, 0.03, 0.25); }

  // ------------------------------------------------------------------
  //  入力（どこを触っても、だいたいで動く）
  // ------------------------------------------------------------------
  var ptr = null; // {id, x, y, sx, sy, t0, moved, lastT, chip}
  function chipAt(x, y) {
    if (st.chipsShown < 0.5) return -1;
    for (var i = 0; i < L.chips.length; i++) {
      var c = L.chips[i];
      if (Math.hypot(x - c.x, y - c.y) < c.r * 1.35) return i;
    }
    return -1;
  }
  function onDown(e) {
    audioInit();
    if (ptr) return;
    e.preventDefault();
    var x = e.clientX, y = e.clientY;
    ptr = { id: e.pointerId, x: x, y: y, sx: x, sy: y, t0: performance.now(), moved: 0, lastT: performance.now(), chip: chipAt(x, y), vs: 0 };
    st.idle = 0; st.assist = 0;
    if (ptr.chip >= 0) return;
    if (st.mode === 'intro') {
      st.mode = 'drag'; st.anim = null;
      sndWhoosh();
    } else if (st.mode === 'placed') {
      st.dragging = true; st.vel = 0;
    }
    dirty = true;
  }
  function onMove(e) {
    if (!ptr || e.pointerId !== ptr.id) return;
    e.preventDefault();
    var x = e.clientX, y = e.clientY, now = performance.now();
    var dx = x - ptr.x, dy = y - ptr.y;
    ptr.moved += Math.hypot(dx, dy);
    st.idle = 0;
    if (ptr.chip >= 0) { ptr.x = x; ptr.y = y; return; }
    if (st.mode === 'drag') {
      st.x += dx; st.y += dy;
    } else if (st.mode === 'placed' && st.dragging) {
      var ax = ptr.x - st.x, ay = ptr.y - st.y, bx = x - st.x, by = y - st.y;
      var r0 = Math.hypot(ax, ay), r1 = Math.hypot(bx, by);
      var da;
      if (Math.min(r0, r1) < L.R * 0.22) {
        da = (dx - dy * 0.3) / (L.R * 0.9); // 中心付近は横の動きで回す
      } else {
        da = Math.atan2(by, bx) - Math.atan2(ay, ax);
        if (da > PI) da -= TAU; else if (da < -PI) da += TAU;
      }
      st.rot += da;
      var dt = Math.max(1, now - ptr.lastT) / 1000;
      ptr.vs = ptr.vs * 0.6 + (da / dt) * 0.4;
    }
    ptr.x = x; ptr.y = y; ptr.lastT = now;
    dirty = true;
  }
  function onUp(e) {
    audioInit();
    if (!ptr || e.pointerId !== ptr.id) return;
    e.preventDefault();
    var tap = ptr.moved < 12 && performance.now() - ptr.t0 < 450;
    if (ptr.chip >= 0) {
      if (tap || chipAt(ptr.x, ptr.y) === ptr.chip) selectDesign(ptr.chip);
      ptr = null;
      return;
    }
    if (st.mode === 'drag') {
      startSlide();
    } else if (st.mode === 'placed') {
      st.dragging = false;
      if (tap) {
        // ちょんと触っただけでも、少し回る
        st.vel = 1.9; st.nudge = 1;
        sndTap();
      } else {
        var since = performance.now() - ptr.lastT;
        st.vel = since > 120 ? 0 : Math.max(-6, Math.min(6, ptr.vs));
      }
    }
    ptr = null;
    st.idle = 0;
    dirty = true;
  }
  fx.addEventListener('pointerdown', onDown, { passive: false });
  window.addEventListener('pointermove', onMove, { passive: false });
  window.addEventListener('pointerup', onUp, { passive: false });
  window.addEventListener('pointercancel', onUp, { passive: false });
  // iOS の長押しメニュー・ダブルタップズームなどを抑止
  ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'dblclick', 'contextmenu'].forEach(function (ev) {
    fx.addEventListener(ev, function (e) { e.preventDefault(); }, { passive: false });
  });
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); }, { passive: false });

  // ------------------------------------------------------------------
  //  動き
  // ------------------------------------------------------------------
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

  function startSlide() {
    var fromDrag = st.mode === 'drag';
    st.mode = 'slide';
    var rotTo = Math.round(st.rot / PI) * PI;
    st.anim = { t: 0, dur: 0.75, x0: st.x, y0: st.y, r0: st.rot, x1: L.cx, y1: L.cy, r1: rotTo, done: function () {
      st.mode = 'placed'; st.idle = 0; sndPat();
    } };
    if (!fromDrag) sndWhoosh();
  }
  function selectDesign(i) {
    if (st.mode === 'lift' || st.mode === 'slide') return;
    sndWhoosh();
    st.mode = 'lift';
    st.vel = 0; st.dragging = false;
    var rotTo = Math.round(st.rot / PI) * PI;
    st.anim = { t: 0, dur: 0.8, x0: st.x, y0: st.y, r0: st.rot, x1: L.homeX, y1: L.homeY, r1: rotTo, done: function () {
      st.rot = 0;
      if (i !== designId) {
        designId = i;
        rebuildArt();
        drawStatic();
      }
      st.mode = 'intro'; st.idle = 0; st.burstDone = false; st.assist = 0;
      dirty = true;
    } };
  }

  function spawnBurst() {
    var n = 34;
    var c = Math.cos(st.rot), s = Math.sin(st.rot);
    for (var i = 0; i < n; i++) {
      var v = art.verts[(Math.random() * art.verts.length) | 0];
      var px = L.cx + v[0] * L.R, py = L.cy + v[1] * L.R;
      // シートの内側だけ
      var lx = (px - st.x) * c + (py - st.y) * s, ly = -(px - st.x) * s + (py - st.y) * c;
      if (Math.abs(lx) > L.hs || Math.abs(ly) > L.hs) continue;
      particles.push({ x: px, y: py, t: -Math.random() * 0.5, life: 0.7 + Math.random() * 0.6, size: L.R * (0.035 + Math.random() * 0.045), rot: Math.random() * PI });
    }
  }

  var lastBgLum = 0.5;
  function update(dt) {
    st.time += dt;
    st.idle += dt;
    var moving = false;

    // アニメーション（すべり込み・持ち上げ）
    if (st.anim) {
      var a = st.anim;
      a.t += dt / a.dur;
      var k = a.t >= 1 ? 1 : (st.mode === 'slide' ? easeOut(a.t) : ease(a.t));
      st.x = a.x0 + (a.x1 - a.x0) * k;
      st.y = a.y0 + (a.y1 - a.y0) * k;
      st.rot = a.r0 + (a.r1 - a.r0) * k;
      moving = true;
      if (a.t >= 1) { st.anim = null; a.done(); }
    }
    // 持ち上がり具合（影）
    var liftTarget = (st.mode === 'drag' || st.mode === 'lift' || (st.mode === 'slide' && st.anim && st.anim.t < 0.8)) ? 1 : 0;
    if (Math.abs(st.lift - liftTarget) > 0.001) {
      st.lift += (liftTarget - st.lift) * (1 - Math.exp(-dt * 10));
      moving = true;
    }

    if (st.mode === 'intro') {
      if (!st.anim) { st.x = L.homeX; st.y = L.homeY; st.rot = 0; }
      // ずっと触らないときは、自分からそっとすべり込む
      if (st.idle > 13) startSlide();
    }

    if (st.mode === 'placed') {
      if (!st.dragging && st.vel !== 0) {
        st.rot += st.vel * dt;
        st.vel *= Math.exp(-dt * 2.3);
        if (Math.abs(st.vel) < 0.02) st.vel = 0;
        moving = true;
      }
      // 回さないときのお手伝い（転機を 60 秒以内に）
      if (!st.burstDone && !st.dragging && st.idle > 9 && st.assist === 0) {
        // 時計回りに、次に「直交（いちばんあざやか）」になる角度まで
        var target = PI / 4 + Math.ceil((st.rot + 0.1 - PI / 4) / PI) * PI;
        st.assistFrom = st.rot;
        st.assistBy = target - st.rot;
        st.assistDur = Math.max(1.6, Math.min(4, 2.4 * st.assistBy / (PI / 4)));
        st.assist = 0.0001;
      }
      if (st.assist > 0 && st.assist < 1) {
        var na = Math.min(1, st.assist + dt / st.assistDur);
        st.rot = st.assistFrom + st.assistBy * ease(na);
        st.assist = na;
        moving = true;
      }
    }

    // ピーク検出（色がいちばん強い角度で音）
    var chi = chiOf(st.rot);
    var c2 = Math.cos(2 * chi);
    var placedish = st.mode === 'placed';
    if (placedish) {
      if (!st.burstDone && Math.abs(c2) > 0.93) {
        st.burstDone = true;
        st.revealedOnce = true;
        st.boost = 0.5;
        sndBurst();
        spawnBurst();
        st.peakSign = Math.sign(c2); st.peakArmed = false;
      } else if (st.burstDone) {
        if (Math.abs(c2) < 0.45) st.peakArmed = true;
        if (st.peakArmed && Math.abs(c2) > 0.93) {
          st.peakArmed = false;
          sndPeak(c2 < 0);
        }
      }
    }

    // 目の慣れ（暗くなると少し明るく感じる）
    var bgk = 0;
    if (art) {
      var cc = Math.cos(chi), ss = Math.sin(chi);
      bgk = art.basis[1] * cc * cc + art.basis[4] * ss * ss + art.basis[7] * 2 * cc * ss;
    }
    lastBgLum = bgk;
    var cover = st.mode === 'intro' || st.mode === 'drag' ? 0 : 1;
    var target = 1 + cover * 0.20 * (1 - Math.min(1, bgk / 0.87));
    var ne = st.expo + (target - st.expo) * (1 - Math.exp(-dt / 0.45));
    if (Math.abs(ne - st.expo) > 0.0005) moving = true;
    st.expo = ne;
    if (st.boost > 0.001) { st.boost *= Math.exp(-dt * 2.6); moving = true; } else st.boost = 0;

    // パーティクル
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.t += dt;
      if (p.t > p.life) particles.splice(i, 1);
    }
    if (particles.length) moving = true;

    // チップのフェードイン
    var chipT = st.revealedOnce ? 1 : 0;
    if (Math.abs(st.chipsShown - chipT) > 0.001) { st.chipsShown += (chipT - st.chipsShown) * (1 - Math.exp(-dt * 3)); moving = true; }

    // 回る音
    var spd = 0;
    if (st.mode === 'placed') spd = st.dragging && ptr ? ptr.vs : st.vel;
    if (st.mode === 'placed' && ptr && st.dragging && performance.now() - ptr.lastT > 100) spd = 0;
    setRub(spd);

    if (hintActive()) moving = true;
    if (moving) dirty = true;
  }

  // ------------------------------------------------------------------
  //  ヒント（手のアイコン。文字なし）
  // ------------------------------------------------------------------
  function hintActive() {
    if (ptr) return false;
    if (st.mode === 'intro') return st.idle > 2.2;
    if (st.mode === 'placed' && st.assist > 0 && st.assist < 1) return true;
    if (st.mode === 'placed' && !st.burstDone) return st.idle > 2.8;
    return false;
  }
  var handCache = { u: 0, dpr: 0, c: null };
  function handSprite(u) {
    if (handCache.c && handCache.u === u && handCache.dpr === dpr) return handCache;
    var w = 2.7 * u, h = 2.9 * u, ax = 0.95 * u, ay = 0.5 * u;
    var c = document.createElement('canvas');
    c.width = Math.ceil(w * dpr); c.height = Math.ceil(h * dpr);
    var g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.translate(ax, ay);
    g.rotate(-0.38);
    var parts = new Path2D();
    rrect(parts, -0.17 * u, -0.02 * u, 0.34 * u, 1.05 * u, 0.17 * u);        // 人さし指
    rrect(parts, -0.32 * u, 0.78 * u, 0.98 * u, 1.05 * u, 0.32 * u);         // 手のひら
    rrect(parts, 0.14 * u, 0.62 * u, 0.30 * u, 0.55 * u, 0.15 * u);          // 中指
    rrect(parts, 0.40 * u, 0.70 * u, 0.28 * u, 0.50 * u, 0.14 * u);          // 薬指
    var th = new Path2D(); rrect(th, -0.14 * u, -0.48 * u, 0.28 * u, 0.62 * u, 0.14 * u); // 親指
    function thumb(fn) { g.save(); g.translate(-0.30 * u, 1.10 * u); g.rotate(-0.75); fn(); g.restore(); }
    g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = u * 0.25 * dpr; g.shadowOffsetY = u * 0.08 * dpr;
    g.lineWidth = u * 0.09; g.strokeStyle = 'rgb(70,72,90)'; g.lineJoin = 'round';
    g.stroke(parts);
    thumb(function () { g.stroke(th); });
    g.shadowColor = 'transparent';
    g.fillStyle = '#fffaf3';
    g.fill(parts);
    thumb(function () { g.fill(th); });
    g.fillStyle = 'rgb(255,208,203)';
    var nail = new Path2D(); rrect(nail, -0.09 * u, 0.04 * u, 0.18 * u, 0.2 * u, 0.08 * u); g.fill(nail);
    handCache = { u: u, dpr: dpr, c: c, w: w, h: h, ax: ax, ay: ay };
    return handCache;
  }
  function drawHand(g, x, y, u, alpha, press) {
    var hs2 = handSprite(u);
    g.save();
    g.globalAlpha = alpha;
    g.drawImage(hs2.c, x - hs2.ax, y - hs2.ay, hs2.w, hs2.h);
    g.restore();
    if (press > 0) {
      g.save();
      g.globalAlpha = alpha * (1 - press) * 0.8;
      g.strokeStyle = '#ffffff'; g.lineWidth = u * 0.08;
      g.beginPath(); g.arc(x, y, u * (0.2 + press * 0.55), 0, TAU); g.stroke();
      g.restore();
    }
  }
  function chevron(g, x, y, ang, s, alpha) {
    g.save(); g.translate(x, y); g.rotate(ang); g.globalAlpha = alpha;
    g.beginPath(); g.moveTo(-s * 0.5, -s * 0.7); g.lineTo(s * 0.45, 0); g.lineTo(-s * 0.5, s * 0.7);
    g.lineWidth = s * 0.32; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#ffffff';
    g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = s * 0.4 * dpr;
    g.stroke(); g.restore();
  }
  function drawHint() {
    if (!hintActive()) return;
    var u = Math.max(26, L.R * 0.16);
    if (st.mode === 'intro') {
      var per = 2.6, t = ((st.idle - 2.2) % per) / per;
      var sx = L.land ? W - L.hs * 0.36 : L.homeX - L.R * 0.2;
      var sy = L.land ? L.homeY : H - L.hs * 0.36;
      var ex = L.cx + (sx - L.cx) * 0.35, ey = L.cy + (sy - L.cy) * 0.35;
      var k = t < 0.18 ? 0 : t > 0.78 ? 1 : ease((t - 0.18) / 0.6);
      var al = t < 0.12 ? t / 0.12 : t > 0.86 ? (1 - t) / 0.14 : 1;
      var ang = Math.atan2(ey - sy, ex - sx);
      for (var i = 0; i < 3; i++) {
        var f = 0.25 + i * 0.22;
        var ca = Math.max(0, Math.min(1, (k * 1.4 - i * 0.25)));
        chevron(ctx, sx + (ex - sx) * f, sy + (ey - sy) * f, ang, u * 0.45, 0.65 * ca * al);
      }
      drawHand(ctx, sx + (ex - sx) * k, sy + (ey - sy) * k, u, al * 0.95, t < 0.2 ? t / 0.2 : 0);
    } else {
      var per2 = 2.8, t2 = ((st.idle - 2.8) % per2) / per2;
      var rr = L.R * 0.68;
      var a0 = -PI * 0.62, a1 = -PI * 0.05;
      var k2 = t2 < 0.15 ? 0 : t2 > 0.8 ? 1 : ease((t2 - 0.15) / 0.65);
      var al2 = t2 < 0.1 ? t2 / 0.1 : t2 > 0.88 ? (1 - t2) / 0.12 : 1;
      if (st.assist > 0) { k2 = Math.min(1, st.assist); al2 = 1; }
      var aa = a0 + (a1 - a0) * k2;
      // 弧の矢印
      ctx.save();
      ctx.globalAlpha = 0.55 * al2;
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = u * 0.16; ctx.lineCap = 'round';
      ctx.setLineDash([u * 0.02, u * 0.36]);
      ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = u * 0.2 * dpr;
      ctx.beginPath(); ctx.arc(st.x, st.y, rr, a0, a1 + 0.12); ctx.stroke();
      ctx.restore();
      chevron(ctx, st.x + Math.cos(a1 + 0.2) * rr, st.y + Math.sin(a1 + 0.2) * rr, a1 + 0.2 + PI / 2, u * 0.55, 0.7 * al2);
      drawHand(ctx, st.x + Math.cos(aa) * rr, st.y + Math.sin(aa) * rr, u, al2 * 0.95, t2 < 0.18 && !st.assist ? t2 / 0.18 : 0);
    }
  }

  // ------------------------------------------------------------------
  //  描画（動的レイヤー）
  // ------------------------------------------------------------------
  function sheetPath(x, y, rot, hs) {
    var p = new Path2D();
    var c = Math.cos(rot), s = Math.sin(rot), r = hs * 0.035;
    var pts = [[-hs, -hs], [hs, -hs], [hs, hs], [-hs, hs]].map(function (v) { return [x + v[0] * c - v[1] * s, y + v[0] * s + v[1] * c]; });
    // 角を少し丸めた正方形
    function mid(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
    var tt = r / (2 * hs);
    var start = mid(pts[0], pts[1], tt);
    p.moveTo(start[0], start[1]);
    for (var i = 0; i < 4; i++) {
      var a = pts[(i + 1) % 4], b = pts[(i + 2) % 4];
      var e = mid(a, pts[i], tt);
      p.lineTo(e[0], e[1]);
      p.arcTo(a[0], a[1], mid(a, b, tt)[0], mid(a, b, tt)[1], r);
    }
    p.closePath();
    return p;
  }

  function drawSheet() {
    var hs = L.hs * (1 + 0.012 * st.lift);
    var sp = sheetPath(st.x, st.y, st.rot, hs);
    var chi = chiOf(st.rot);
    var expo = WHITE * (st.expo + st.boost * 0.12);
    var sat = SAT + st.boost * 0.45;

    // 机の上の部分（ライトボックスの外）: 影と、暗い灰色のフィルム
    ctx.save();
    ctx.clip(L.outsidePanel, 'evenodd');
    var lo = 2 + st.lift * L.R * 0.05;
    var nSh = st.lift > 0.05 ? 2 : 1;
    ctx.fillStyle = 'rgba(25,10,0,' + (0.11 + st.lift * 0.06).toFixed(3) + ')';
    for (var i = 0; i < nSh; i++) {
      ctx.fill(sheetPath(st.x + lo * 0.6, st.y + lo, st.rot, hs * (1 + 0.008 * (i + 1) * (1 + st.lift * 3))));
    }
    ctx.fillStyle = 'rgba(14,16,17,0.60)';
    ctx.fill(sp);
    ctx.restore();

    // ライトボックスの上: 偏光の色
    if (!(Math.abs(chi - art.lastChi) <= 1e-5) || !(Math.abs(expo - art.lastExpo) <= 1e-4) || !(Math.abs(sat - art.lastSat) <= 1e-3)) {
      paletteAt(art, chi, expo, sat);
      renderArt(art);
      var srcC = art.canvas;
      for (var bi = 0; bi < art.chain.length; bi++) {
        var ch = art.chain[bi];
        ch.g.drawImage(srcC, 0, 0, ch.c.width, ch.c.height);
        srcC = ch.c;
      }
      art.lastChi = chi; art.lastExpo = expo; art.lastSat = sat;
    }
    ctx.save();
    ctx.clip(sp);
    ctx.clip(L.panel);
    ctx.fillStyle = colorOf(art, 0);
    ctx.fillRect(L.cx - L.phw, L.cy - L.phh, 2 * L.phw, 2 * L.phh);
    var aw = 2 * ARTPAD * L.R;
    ctx.drawImage(art.canvas, L.cx - aw / 2, L.cy - aw / 2, aw, aw);
    var bgLum = Math.min(1, lastBgLum / 0.87);
    // 暗い中で光る色は、まわりにほんのりにじんで見える
    if (bgLum < 0.3 && art.chain.length) {
      ctx.globalCompositeOperation = 'lighter';
      var bsrc = art.chain[art.chain.length - 1].c;
      var bw = aw * 1.05;
      var bk = 1 - bgLum / 0.3;
      ctx.globalAlpha = Math.min(1, (0.13 + st.boost * 0.9) * bk * bk);
      ctx.drawImage(bsrc, L.cx - bw / 2, L.cy - bw / 2, bw, bw);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    // 切り口: 暗い背景では光って、明るい背景では影に
    ctx.translate(L.cx, L.cy); ctx.scale(L.R, L.R);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.1 / L.R;
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.05 + 0.13 * (1 - bgLum)).toFixed(3) + ')';
    ctx.stroke(art.edges);
    if (bgLum > 0.15) {
      ctx.lineWidth = 0.7 / L.R;
      ctx.strokeStyle = 'rgba(0,0,0,' + (0.10 * bgLum).toFixed(3) + ')';
      ctx.stroke(art.edges);
    }
    ctx.restore();

    // フィルム表面の映り込み（部屋の明かり）
    var gx = ctx.createLinearGradient(st.x - hs * 1.2, st.y - hs * 1.1, st.x + hs * 0.9, st.y + hs * 1.3);
    var sh = 0.035 + 0.07 + 0.04 * Math.sin(st.rot * 2);
    var base = 'rgba(215,222,230,0.035)';
    gx.addColorStop(0, base);
    gx.addColorStop(0.18, base);
    gx.addColorStop(0.30, 'rgba(240,244,250,' + sh.toFixed(3) + ')');
    gx.addColorStop(0.40, base);
    gx.addColorStop(0.70, base);
    gx.addColorStop(0.76, 'rgba(240,244,250,' + (0.035 + (sh - 0.035) * 0.5).toFixed(3) + ')');
    gx.addColorStop(0.84, base);
    gx.addColorStop(1, base);
    ctx.fillStyle = gx;
    ctx.fill(sp);

    // フィルムの上の小さなホコリと繊維（暗い地では光り、明るい地では影になる）
    ctx.save();
    ctx.translate(st.x, st.y); ctx.rotate(st.rot);
    var dk = bgLum > 0.45;
    ctx.fillStyle = dk ? 'rgba(30,30,30,0.22)' : 'rgba(235,240,255,' + (0.12 + 0.28 * (1 - bgLum)).toFixed(3) + ')';
    for (var di = 0; di < DUST.specks.length; di++) {
      var d = DUST.specks[di];
      ctx.fillRect(d[0] * hs, d[1] * hs, d[2], d[2]);
    }
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (var fi = 0; fi < DUST.fibers.length; fi++) {
      var f = DUST.fibers[fi];
      ctx.moveTo(f[0] * hs, f[1] * hs);
      ctx.quadraticCurveTo(f[2] * hs, f[3] * hs, f[4] * hs, f[5] * hs);
    }
    ctx.stroke();
    ctx.restore();

    // ふち
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.stroke(sp);
  }

  function drawParticles() {
    if (!particles.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      if (p.t < 0) continue;
      var k = p.t / p.life;
      var a = k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8;
      var s = p.size * (0.5 + 0.7 * Math.sin(Math.min(1, k) * PI));
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.rot + k * 0.6);
      ctx.globalAlpha = Math.max(0, a) * 0.9;
      ctx.fillStyle = '#fffdf5';
      ctx.beginPath();
      ctx.moveTo(0, -s); ctx.quadraticCurveTo(0, 0, s, 0); ctx.quadraticCurveTo(0, 0, 0, s);
      ctx.quadraticCurveTo(0, 0, -s, 0); ctx.quadraticCurveTo(0, 0, 0, -s);
      ctx.fill();
      ctx.globalAlpha = Math.max(0, a) * 0.35;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.35, 0, TAU); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawChips() {
    if (st.chipsShown < 0.01) return;
    for (var i = 0; i < L.chips.length; i++) {
      var c = L.chips[i];
      var sel = i === designId;
      ctx.save();
      ctx.globalAlpha = st.chipsShown;
      ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = c.r * 0.35 * dpr; ctx.shadowOffsetY = c.r * 0.08 * dpr;
      ctx.fillStyle = '#141617';
      ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, TAU); ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.save();
      ctx.beginPath(); ctx.arc(c.x, c.y, c.r * 0.9, 0, TAU); ctx.clip();
      var s = c.r * 2.0;
      ctx.drawImage(chipImgs[i], c.x - s / 2, c.y - s / 2, s, s);
      ctx.restore();
      ctx.lineWidth = sel ? c.r * 0.12 : c.r * 0.06;
      ctx.strokeStyle = sel ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, TAU); ctx.stroke();
      ctx.restore();
    }
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawSheet();
    drawParticles();
    drawChips();
    drawHint();
  }

  // ------------------------------------------------------------------
  //  ループ
  // ------------------------------------------------------------------
  var last = 0;
  var perf = { frames: 0, drawMs: 0, worst: 0, level: 0 };
  var win = { n: 0, draw: 0, gap: 0 }, drewLast = false;
  function frame(now) {
    var rawDt = last ? (now - last) / 1000 : 0.016;
    var dt = Math.min(0.05, rawDt);
    last = now;
    update(dt);
    if (dirty) {
      var t0 = performance.now();
      draw();
      var ms = performance.now() - t0;
      perf.frames++; perf.drawMs += ms; perf.worst = Math.max(perf.worst, ms);
      dirty = false;
      // 動いている間の負荷を見て、重すぎたら画質を一段下げる
      if (drewLast && st.time > 2.5) {
        win.n++; win.draw += ms; win.gap += rawDt;
        if (win.n >= 90) {
          var avgDraw = win.draw / win.n, avgGap = win.gap / win.n;
          win.n = 0; win.draw = 0; win.gap = 0;
          if ((avgDraw > 11 || avgGap > 0.038) && qLevel < QUALITY.length - 1 && !FIXQ) {
            qLevel++;
            perf.level = qLevel;
            MAX_PIX = QUALITY[qLevel].pix; ART_SMAX = QUALITY[qLevel].smax;
            fullRebuild();
          }
        }
      }
      drewLast = true;
    } else {
      drewLast = false;
    }
    requestAnimationFrame(frame);
  }

  var resizeTimer = 0;
  function fullRebuild() {
    // 途中のアニメーションは終わらせてから作り直す（模様の切り替えを失わないように）
    if (st.anim) {
      var a = st.anim; st.anim = null;
      st.x = a.x1; st.y = a.y1; st.rot = a.r1;
      a.done();
    }
    layout();
    drawDesk();
    rebuildArt();
    drawStatic();
    if (st.mode === 'intro') {
      st.x = L.homeX; st.y = L.homeY; st.rot = 0;
    } else if (st.mode === 'drag') {
      st.x = Math.max(0, Math.min(W, st.x)); st.y = Math.max(0, Math.min(H, st.y));
    } else {
      st.x = L.cx; st.y = L.cy;
    }
    dirty = true;
  }
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(fullRebuild, 120);
  });

  layout();
  drawDesk();
  rebuildArt();
  buildChips();
  drawStatic();
  st.x = L.homeX; st.y = L.homeY;
  requestAnimationFrame(frame);

  // 自動テスト用の窓口
  window.__f57 = {
    st: st, perf: perf, L: L,
    art: function () { return art; },
    place: function () { st.mode = 'placed'; st.anim = null; st.x = L.cx; st.y = L.cy; st.lift = 0; st.idle = 0; dirty = true; },
    setRot: function (r) { st.rot = r; st.vel = 0; st.idle = 0; dirty = true; },
    design: function (i) { designId = i; rebuildArt(); drawStatic(); dirty = true; }
  };
})();
