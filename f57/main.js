/*
 * f57 偏光アート
 *
 * ライトボックス（下に偏光板が内蔵）の上に、無色透明なセロハンの貼り絵。
 * そのままでは何も見えない。上から偏光板をのせて回すと、干渉色の模様が現れる。
 *
 * 遊びの広がり（IMPROVE.md 対応）
 *  - どこを触るか: 偏光板 / 偏光板の山 / セロハンテープ / 変な形のフィルム / ランプ / 模様チップ
 *  - 何回: 偏光板を何枚重ねるか（重ねすぎると まっくら）、テープを何本重ねるか（色が順に変わる）
 *  - タイミング: ゆっくり回す / 速く回し続ける（くるくる→めまい）/ 回っているのをつかんで止める（ぴたっ）
 *                ランプ連打（あちち）/ 長押し（持ち上げる・ランプを直す）
 *  - 順番: フィルムを先に挟んでから偏光板（まほうの出現）/ 偏光板の上にのせてしまう（色が出ない→タップで下へ）
 *
 * 描画は素の Canvas 2D のみ。色は optics.js のジョーンズ計算 + 分光積分で決める。
 */
(function () {
  'use strict';

  var O = window.Optics, A = window.F57Art, SFX = window.F57Sfx, BK = window.F57Book;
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
  var ARTPAD = A.ARTPAD;
  var WHITE = 0.96;           // ライトボックスの白（線形）
  var SAT = 1.12;             // わずかな彩度補正
  var SHEET_AXIS = PI / 4;    // 上の偏光板の透過軸（シートの辺に対して 45°）
  var DESIGN_COUNT = 3;
  var DISP_RATE = 2.6;        // 色が変わる速さの上限 (rad/s)。速く回しても大きな明暗の点滅にしない（光過敏への配慮）
  var SPIN_V = 4.2;           // これより速く回っていると「くるくる」
  var DS = 0.5;               // 机に置いてあるフィルムの縮尺
  var MAX_EXTRA = 3;          // 偏光板の山の枚数（全部のせると 4 枚 = 重ねすぎ）
  var rng = A.rng;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function wrapPi(a) { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; }      // -π..π
  function wrapHalf(a) { a = (a + PI / 2) % PI; if (a < 0) a += PI; return a - PI / 2; } // -π/2..π/2

  // ------------------------------------------------------------------
  //  色
  // ------------------------------------------------------------------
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
  // 偏光板なし（ライトボックスの光の色に、反射ロスでごくわずかに影）
  function palettePlain(art) {
    var lc = O.lightRGB();
    for (var i = 0; i < art.nE; i++) {
      var v = WHITE * art.refl[i];
      art.pal[i] = pack(v * lc[0], v * lc[1], Math.min(1, v * lc[2] * 1.005));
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
  function lum3(t) { return 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2]; }

  // ------------------------------------------------------------------
  //  キャンバスとレイアウト
  // ------------------------------------------------------------------
  var bg = document.getElementById('bg'), fx = document.getElementById('fx');
  var bctx = bg.getContext('2d'), ctx = fx.getContext('2d', { alpha: true });
  var W = 0, H = 0, dpr = 1;
  var L = {};
  var deskCanvas = null;

  function rrect(p, x, y, w, h, r) {
    p.moveTo(x + r, y);
    p.lineTo(x + w - r, y); p.arcTo(x + w, y, x + w, y + r, r);
    p.lineTo(x + w, y + h - r); p.arcTo(x + w, y + h, x + w - r, y + h, r);
    p.lineTo(x + r, y + h); p.arcTo(x, y + h, x, y + h - r, r);
    p.lineTo(x, y + r); p.arcTo(x, y, x + r, y, r);
    p.closePath();
  }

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
    // 机の左右（縦向きは上下）に道具を置く場所をあける
    var R = land ? Math.min(0.33 * H, 0.255 * W) : Math.min(0.33 * W, 0.255 * H);
    L.land = land; L.R = R;
    L.cx = W / 2; L.cy = H / 2;
    L.phw = (land ? 1.24 : 1.12) * R;
    L.phh = (land ? 1.12 : 1.24) * R;
    L.bz = 0.085 * R;
    L.hs = 1.10 * R;
    L.panelR = 0.05 * R;
    L.m = land ? (W - 2 * (L.phw + L.bz)) / 2 : (H - 2 * (L.phh + L.bz)) / 2; // 道具を置く帯の太さ
    L.long = land ? H : W;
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

    // 帯の中の位置: side 0 = 左（縦向きは上）, 1 = 右（下）; along = 帯にそった位置 0..1; across = 画面のはし 0 → ライトボックス側 1
    function slot(side, along, across) {
      if (land) return { x: side === 0 ? across * L.m : W - across * L.m, y: along * H };
      return { x: along * W, y: side === 0 ? across * L.m : H - across * L.m };
    }
    L.slot = slot;
    // 模様チップ
    var chipR = clamp(L.m * 0.15, 20, 34), gap = chipR * 2.6;
    L.chips = [];
    for (var i = 0; i < DESIGN_COUNT; i++) {
      var cp = slot(0, 0.5, 0.5);
      if (land) cp.y += (i - 1) * gap; else cp.x += (i - 1) * gap;
      L.chips.push({ x: cp.x, y: cp.y, r: chipR });
    }
    // 変な形のフィルム（机の上の置き場所）
    L.items = {
      star: slot(0, 0.12, 0.30), ribbon: slot(0, 0.12, 0.72),
      crumple: slot(0, 0.29, 0.30), spoon: slot(0, 0.29, 0.72)
    };
    L.items.star.rot = 0.25; L.items.ribbon.rot = -0.4; L.items.crumple.rot = 0.6; L.items.spoon.rot = land ? -0.95 : -0.35;
    // セロハンテープのロール
    var rp = slot(0, 0.86, 0.5);
    L.roll = { x: rp.x, y: rp.y, r: Math.max(18, Math.min(Math.min(W, H) * 0.07, L.m * 0.3)) };
    // 偏光板の山
    var pp = slot(1, 0.13, 0.5);
    L.pile = { x: pp.x, y: pp.y, s: Math.max(26, Math.min(L.m * 0.30, R * 0.26)) };
    // ランプのボタン（ライトボックスのふち）
    var x0 = L.cx - L.phw - L.bz, y0 = L.cy - L.phh - L.bz, w0 = 2 * (L.phw + L.bz), h0 = 2 * (L.phh + L.bz);
    L.box = { x0: x0, y0: y0, w0: w0, h0: h0 };
    L.lamp = land ? { x: x0 + w0 - L.bz * 2.2, y: y0 + h0 - L.bz * 0.5 } : { x: x0 + w0 - L.bz * 0.5, y: y0 + h0 - L.bz * 2.2 };
    L.lamp.r = Math.max(9, L.bz * 0.36);
    // ずかん（見つけたもののバッジ）
    var nB = BK.RESULTS.length;
    if (land) {
      var bm = H / 2 - L.phh - L.bz;
      var br = clamp(Math.min(bm * 0.2, (W * 0.8) / nB * 0.4), 7, 15);
      L.book = { r: br, x0: W / 2 - (nB - 1) / 2 * br * 2.5, y0: H - bm * 0.5, dx: br * 2.5, dy: 0 };
    } else {
      var sm = W / 2 - L.phw - L.bz;
      var br2 = clamp(Math.min(sm * 0.2, (H * 0.6) / nB * 0.4), 7, 15);
      L.book = { r: br2, x0: sm * 0.5, y0: H / 2 - (nB - 1) / 2 * br2 * 2.5, dx: 0, dy: br2 * 2.5 };
    }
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
      g.fillStyle = 'rgba(' + (R() < 0.5 ? '255,220,180' : '40,20,5') + ',' + (0.03 + R() * 0.05) + ')';
      g.fillRect(0, y0, W, plank);
      for (var l = 0; l < 26; l++) {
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
    var bits = [[0.06, 0.70, 0.5], [0.94, 0.88, 1.9], [0.93, 0.32, 2.6]];
    bits.forEach(function (b) {
      var bx = W * b[0], by = H * b[1], s = Math.min(W, H) * 0.04;
      g.save(); g.translate(bx, by); g.rotate(b[2]);
      g.beginPath();
      g.moveTo(-s, -s * 0.5); g.lineTo(s * 0.9, -s * 0.7); g.lineTo(s * 0.7, s * 0.6); g.lineTo(-s * 0.8, s * 0.4);
      g.closePath();
      g.fillStyle = 'rgba(255,255,255,0.035)'; g.fill();
      g.strokeStyle = 'rgba(255,250,240,0.22)'; g.lineWidth = 0.8; g.stroke();
      g.restore();
    });
    // セロハンテープのロール
    var tr = L.roll.r;
    g.save();
    g.translate(L.roll.x, L.roll.y);
    g.shadowColor = 'rgba(20,8,0,0.45)'; g.shadowBlur = tr * 0.25 * dpr; g.shadowOffsetX = tr * 0.04 * dpr; g.shadowOffsetY = tr * 0.08 * dpr;
    var ring = new Path2D();
    ring.arc(0, 0, tr, 0, TAU); ring.arc(0, 0, tr * 0.56, 0, TAU, true);
    g.fillStyle = 'rgba(235,225,190,0.55)';
    g.fill(ring);
    g.shadowColor = 'transparent';
    g.lineWidth = 0.6;
    for (var k = 0; k < 9; k++) {
      g.strokeStyle = 'rgba(255,250,225,' + (0.10 + (k % 3) * 0.05) + ')';
      g.beginPath(); g.arc(0, 0, tr * (0.72 + k * 0.032), 0, TAU); g.stroke();
    }
    var core = new Path2D();
    core.arc(0, 0, tr * 0.70, 0, TAU); core.arc(0, 0, tr * 0.56, 0, TAU, true);
    var cg = g.createLinearGradient(-tr, -tr, tr, tr);
    cg.addColorStop(0, '#d9b98a'); cg.addColorStop(1, '#a9844f');
    g.fillStyle = cg; g.fill(core);
    g.strokeStyle = 'rgba(90,60,25,0.6)'; g.lineWidth = 1;
    g.beginPath(); g.arc(0, 0, tr * 0.56, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = tr * 0.06; g.lineCap = 'round';
    g.beginPath(); g.arc(0, 0, tr * 0.88, PI * 1.08, PI * 1.42); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1;
    g.beginPath(); g.arc(0, 0, tr, 0, TAU); g.stroke();
    // 出ているテープの先（ここを引っぱる）
    g.fillStyle = 'rgba(255,250,225,0.35)';
    g.beginPath(); g.moveTo(tr * 0.98, -tr * 0.18); g.lineTo(tr * 1.32, -tr * 0.22); g.lineTo(tr * 1.32, tr * 0.12); g.lineTo(tr * 0.98, tr * 0.18); g.closePath(); g.fill();
    g.restore();
    deskCanvas = c;
  }

  function drawStatic() {
    var g = bctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(deskCanvas, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var x0 = L.box.x0, y0 = L.box.y0, w0 = L.box.w0, h0 = L.box.h0;
    // コード
    g.save();
    g.strokeStyle = '#2b2d31'; g.lineWidth = Math.max(4, L.R * 0.022); g.lineCap = 'round';
    g.beginPath();
    if (L.land) { g.moveTo(x0 + w0 * 0.18, y0 + 4); g.bezierCurveTo(x0 + w0 * 0.16, y0 - 40, x0 + w0 * 0.05, y0 - 20, x0 + w0 * 0.02, -20); }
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
    var bgr = g.createLinearGradient(x0, y0, x0 + w0 * 0.3, y0 + h0);
    bgr.addColorStop(0, '#4a4f55'); bgr.addColorStop(0.5, '#383c41'); bgr.addColorStop(1, '#2a2d31');
    g.fillStyle = bgr; g.fill(body);
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 1.2;
    var hi = new Path2D(); rrect(hi, x0 + 1, y0 + 1, w0 - 2, h0 - 2, L.bz * 1.35); g.stroke(hi);
    // 空気穴（ランプが熱くなると、ここから湯気）
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (var v = 0; v < 5; v++) {
      if (L.land) g.fillRect(x0 + w0 * 0.70 + v * L.bz * 0.55, y0 + L.bz * 0.32, L.bz * 0.3, L.bz * 0.12);
      else g.fillRect(x0 + L.bz * 0.32, y0 + h0 * 0.70 + v * L.bz * 0.55, L.bz * 0.12, L.bz * 0.3);
    }
    // ランプのボタンの台座
    g.fillStyle = '#1f2226';
    g.beginPath(); g.arc(L.lamp.x, L.lamp.y, L.lamp.r * 1.45, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1;
    g.beginPath(); g.arc(L.lamp.x, L.lamp.y, L.lamp.r * 1.45, 0, TAU); g.stroke();
    // 発光面（ランプの光の色）
    var lc = O.lightRGB();
    g.save();
    g.shadowColor = 'rgba(' + O.enc(lc[0] * 0.9) + ',' + O.enc(lc[1] * 0.95) + ',' + O.enc(lc[2]) + ',0.9)'; g.shadowBlur = L.bz * 0.6 * dpr;
    g.fillStyle = 'rgb(' + O.enc(WHITE * lc[0]) + ',' + O.enc(WHITE * lc[1]) + ',' + Math.min(255, O.enc(WHITE * lc[2]) + 1) + ')';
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
    g.translate(L.cx, L.cy); g.scale(L.R, L.R);
    g.lineJoin = 'round';
    g.lineWidth = 1.0 / L.R;
    g.strokeStyle = 'rgba(90,100,110,0.035)';
    g.stroke(art.edges);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = L.vignette;
    g.fill(L.panel);
    g.restore();
    g.strokeStyle = 'rgba(20,22,25,0.6)'; g.lineWidth = 1;
    g.stroke(L.panel);
  }

  // ------------------------------------------------------------------
  //  状態
  // ------------------------------------------------------------------
  var designId = BK.data.design || 0;
  var art = null;
  var chipImgs = [];

  var st = {
    mode: 'intro',      // 主の偏光板: intro | drag | slide | placed | lift
    x: 0, y: 0, rot: 0, disp: 0, lift: 0,
    vel: 0, dragging: false, idle: 0,
    burstDone: false, revealedOnce: false,
    anim: null, expo: 1, boost: 0,
    peakArmed: true, assist: 0, chipsShown: 0, toys: 0, time: 0,
    liftedFromPlaced: false,
    extras: [],         // 上に重ねた偏光板 {x,y,rot,disp,mode,anim,lift}
    spinT: 0, fastT: 0, sparkT: 0, arpAcc: 0, spinFound: false,
    dizzy: null,
    dark: false, darkT: 0,
    light: 0, lampTimes: [], overheat: null, lampHold: 0,
    onTop: [],          // 偏光板の上にのってしまったもの（色が出ない）
    pending: [],        // 偏光板なしで置いたもの（あとで まほうの出現）
    tangles: [],        // からまったテープ（いちばん上）
    rollTimes: [],
    carry: null,        // 指で運んでいるもの
    gradeAcc: 0, gradePop: null, catchEase: null,
    hintIdx: 0, failT: 0
  };
  // 変な形のフィルム（机の上 → 指で運ぶ → 貼り絵の下 or 偏光板の上）
  var items = A.ITEM_TYPES.map(function (t) {
    return { type: t, state: 'desk', x: 0, y: 0, rot: 0, s: DS, rec: null, fly: null, wig: 0 };
  });
  var particles = [];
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
  function toU(x, y) { return [(x - L.cx) / L.R, (y - L.cy) / L.R]; }
  function toS(u, v) { return [L.cx + u * L.R, L.cy + v * L.R]; }
  function overPanel(x, y, pad) {
    pad = pad || 0;
    return Math.abs(x - L.cx) < L.phw + pad && Math.abs(y - L.cy) < L.phh + pad;
  }
  function topSheet() { return st.extras.length ? st.extras[st.extras.length - 1] : st; }
  function activeExtras() { return st.extras.filter(function (e) { return e.mode !== 'peel'; }); }
  // 重ねた偏光板それぞれの、すぐ下の板に対する透過率（RGB）
  function extraTs() {
    var prev = st.disp, ex = activeExtras(), out = [];
    for (var i = 0; i < ex.length; i++) {
      var t = O.sheetT(ex[i].disp - prev);
      if (i >= 2) t = [t[0] * 0.35, t[1] * 0.35, t[2] * 0.35]; // 4 枚目: 厚すぎて光がほとんど通らない
      out.push(t);
      prev = ex[i].disp;
    }
    return out;
  }
  function stackT() {
    var t = [1, 1, 1];
    extraTs().forEach(function (s) { t[0] *= s[0]; t[1] *= s[1]; t[2] *= s[2]; });
    return t;
  }
  function placedMain() { return st.mode === 'placed'; }

  // ------------------------------------------------------------------
  //  フィルムの見た目（透明なプラスチック）
  // ------------------------------------------------------------------
  var itemSprites = {};
  function polyPath(p, pts) {
    p.moveTo(pts[0][0], pts[0][1]);
    for (var j = 1; j < pts.length; j++) p.lineTo(pts[j][0], pts[j][1]);
    p.closePath();
  }
  function buildItemSprites() {
    var px = L.R * dpr, half = 0.5, size = Math.ceil(2 * half * px);
    A.ITEM_TYPES.forEach(function (type) {
      var c = document.createElement('canvas'); c.width = c.height = size;
      var g = c.getContext('2d');
      g.setTransform(px, 0, 0, px, size / 2, size / 2);
      var outs = A.itemOutline(type);
      var p = new Path2D();
      polyPath(p, outs[0]);
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.fill(p);
      // つや
      var gl = g.createLinearGradient(-0.3, -0.3, 0.3, 0.3);
      gl.addColorStop(0.30, 'rgba(255,255,255,0)');
      gl.addColorStop(0.42, 'rgba(255,255,255,0.28)');
      gl.addColorStop(0.52, 'rgba(255,255,255,0)');
      gl.addColorStop(0.70, 'rgba(255,255,255,0)');
      gl.addColorStop(0.76, 'rgba(255,255,255,0.14)');
      gl.addColorStop(0.82, 'rgba(255,255,255,0)');
      g.fillStyle = gl; g.fill(p);
      g.lineJoin = 'round';
      g.lineWidth = 2.2 / px; g.strokeStyle = 'rgba(40,30,20,0.25)'; g.stroke(p);
      g.lineWidth = 1.4 / px; g.strokeStyle = 'rgba(255,255,255,0.75)'; g.stroke(p);
      for (var k = 1; k < outs.length; k++) {
        var q = new Path2D(); polyPath(q, outs[k]);
        g.fillStyle = 'rgba(255,255,255,0.10)'; g.fill(q);
        g.lineWidth = 1.1 / px; g.strokeStyle = 'rgba(255,255,255,0.55)'; g.stroke(q);
      }
      if (type === 'crumple') {
        // くしゃくしゃの折れ目
        var cc = document.createElement('canvas'); cc.width = cc.height = size;
        var cg = cc.getContext('2d'), im = cg.createImageData(size, size), d = im.data;
        for (var y = 0; y < size; y++) {
          for (var x = 0; x < size; x++) {
            var u = (x + 0.5 - size / 2) / px, v = (y + 0.5 - size / 2) / px;
            if (!A.crumpleInside(u, v)) continue;
            var e = A.crumpleCell(u, v).edge;
            if (e < 0.006) { var o = (y * size + x) * 4; d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = Math.round(150 * (1 - e / 0.006)); }
          }
        }
        cg.putImageData(im, 0, 0);
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.drawImage(cc, 0, 0);
      }
      if (type === 'spoon') {
        g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1 / px;
        g.beginPath(); g.ellipse(-0.13, 0, 0.11, 0.07, 0, PI * 0.9, PI * 1.6); g.stroke();
      }
      itemSprites[type] = { c: c, half: half };
    });
  }
  function drawItemSprite(type, x, y, rot, s, alpha) {
    var sp = itemSprites[type];
    if (!sp) return;
    var w = 2 * sp.half * L.R * s;
    ctx.save();
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    ctx.translate(x, y); ctx.rotate(rot);
    ctx.drawImage(sp.c, -w / 2, -w / 2, w, w);
    ctx.restore();
  }
  // テープ（運んでいるとき・偏光板の上にのっているとき）
  function drawTapeShape(g, x, y, ang, len, wid, alpha) {
    var o = A.tapeOutline(len, wid);
    g.save();
    g.globalAlpha = alpha === undefined ? 1 : alpha;
    g.translate(x, y); g.rotate(ang); g.scale(L.R, L.R);
    var p = new Path2D(); polyPath(p, o);
    g.fillStyle = 'rgba(255,248,215,0.20)'; g.fill(p);
    g.lineWidth = 1.2 / L.R; g.strokeStyle = 'rgba(255,252,235,0.65)'; g.stroke(p);
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(-len / 2, -wid * 0.3, len, wid * 0.16);
    g.restore();
  }
  function drawTangle(tg) {
    var c = toS(tg.u, tg.v), s = tg.s * L.R * (1 - tg.peel * 0.22);
    var R = rng(tg.seed);
    ctx.save();
    ctx.translate(c[0], c[1]);
    ctx.rotate(Math.sin(st.time * 2 + tg.seed) * 0.04 + tg.peel * 0.3);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (var k = 0; k < 7; k++) {
      var a = R() * TAU, r1 = s * (0.35 + R() * 0.5), r2 = s * (0.2 + R() * 0.35), ox = (R() - 0.5) * s * 0.5, oy = (R() - 0.5) * s * 0.5;
      ctx.save(); ctx.translate(ox, oy); ctx.rotate(a);
      ctx.beginPath(); ctx.ellipse(0, 0, r1, r2, 0, 0, TAU);
      ctx.lineWidth = s * 0.16; ctx.strokeStyle = 'rgba(40,30,15,0.12)'; ctx.stroke();
      ctx.lineWidth = s * 0.12; ctx.strokeStyle = 'rgba(255,248,215,0.30)'; ctx.stroke();
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,240,0.7)'; ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  // ------------------------------------------------------------------
  //  ずかん（見つけた結果のバッジ）
  // ------------------------------------------------------------------
  var bookCanvas = null, bookDirty = true, flyBadges = [], badgePulse = {};
  var landed = {};
  BK.RESULTS.forEach(function (id) { if (BK.has(id)) landed[id] = true; });
  function badgePos(i) { return [L.book.x0 + i * L.book.dx, L.book.y0 + i * L.book.dy]; }
  function drawBadge(g, id, x, y, r, on) {
    if (!on) {
      g.save();
      g.strokeStyle = 'rgba(255,240,220,0.35)'; g.lineWidth = 1.2;
      g.setLineDash([2, 3]);
      g.beginPath(); g.arc(x, y, r * 0.8, 0, TAU); g.stroke();
      g.restore();
      return;
    }
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.4)'; g.shadowBlur = r * 0.4 * dpr; g.shadowOffsetY = r * 0.1 * dpr;
    g.fillStyle = '#23262b';
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.restore();
    g.save();
    g.beginPath(); g.arc(x, y, r * 0.92, 0, TAU); g.clip();
    BK.drawIcon(g, id, x, y, r);
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = Math.max(1, r * 0.1);
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
  }
  function renderBook() {
    if (!bookCanvas) bookCanvas = document.createElement('canvas');
    bookCanvas.width = fx.width; bookCanvas.height = fx.height;
    var g = bookCanvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    BK.RESULTS.forEach(function (id, i) {
      var p = badgePos(i);
      drawBadge(g, id, p[0], p[1], L.book.r, !!landed[id]);
    });
    bookDirty = false;
  }
  function discover(id, x, y) {
    var first = BK.mark(id);
    var i = BK.RESULTS.indexOf(id);
    if (first) {
      flyBadges.push({ id: id, i: i, x0: x === undefined ? L.cx : x, y0: y === undefined ? L.cy : y, t: 0 });
      SFX.find();
    } else {
      badgePulse[id] = 1;
    }
    dirty = true;
    return first;
  }

  // ------------------------------------------------------------------
  //  パーティクル（きらめき・けむり・湯気）
  // ------------------------------------------------------------------
  function spark(x, y, size, col, delay, life) {
    particles.push({ k: 'spark', x: x, y: y, t: -(delay || 0), life: life || (0.7 + Math.random() * 0.6), size: size, rot: Math.random() * PI, col: col || '#fffdf5' });
  }
  function puff(x, y, size, col, vx, vy, life) {
    particles.push({ k: 'puff', x: x, y: y, t: 0, life: life || 0.9, size: size, vx: vx || 0, vy: vy || 0, col: col || 'rgba(235,235,235,' });
  }
  function sparkAround(cx, cy, rad, n, colorful) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * TAU, r = Math.sqrt(Math.random()) * rad;
      spark(cx + Math.cos(a) * r, cy + Math.sin(a) * r, L.R * (0.03 + Math.random() * 0.04),
        colorful ? 'hsl(' + ((Math.random() * 360) | 0) + ',90%,75%)' : null, Math.random() * 0.4);
    }
  }
  function spawnBurst() {
    var c = Math.cos(st.rot), s = Math.sin(st.rot);
    for (var i = 0; i < 34; i++) {
      var v = art.verts[(Math.random() * art.verts.length) | 0];
      var px = L.cx + v[0] * L.R, py = L.cy + v[1] * L.R;
      var lx = (px - st.x) * c + (py - st.y) * s, ly = -(px - st.x) * s + (py - st.y) * c;
      if (Math.abs(lx) > L.hs || Math.abs(ly) > L.hs) continue;
      spark(px, py, L.R * (0.035 + Math.random() * 0.045), null, Math.random() * 0.5);
    }
  }

  // ------------------------------------------------------------------
  //  貼り絵の作成
  // ------------------------------------------------------------------
  function rebuildArt(keepAdds) {
    var S = Math.max(160, Math.min(ART_SMAX, Math.round(2 * ARTPAD * L.R * Math.max(1, dpr))));
    var old = art;
    O.setLight(st.light);
    art = new A.Art(designId, S);
    if (keepAdds && old && old.id === designId) old.adds.forEach(function (rec) { art.add(rec); });
  }
  function buildChips() {
    chipImgs = [];
    O.setLight(0);
    for (var i = 0; i < DESIGN_COUNT; i++) {
      var a = new A.Art(i, 112);
      paletteAt(a, chiOf(PI / 4), 1.25);
      renderArt(a);
      chipImgs.push(a.canvas);
    }
    O.setLight(st.light);
  }
  var staticDirty = false;

  // ------------------------------------------------------------------
  //  主の偏光板: 置く・持ち上げる・模様をかえる
  // ------------------------------------------------------------------
  function startSlide(keepRot) {
    var fromDrag = st.mode === 'drag';
    st.mode = 'slide';
    var rotTo = keepRot ? st.rot : Math.round(st.rot / PI) * PI;
    st.anim = { t: 0, dur: 0.75, x0: st.x, y0: st.y, r0: st.rot, x1: L.cx, y1: L.cy, r1: rotTo, done: function () {
      st.mode = 'placed'; st.idle = 0; st.liftedFromPlaced = false;
      SFX.pat();
      onSheetPlaced();
    } };
    if (!fromDrag) SFX.whoosh();
  }
  function goHome() {
    st.mode = 'lift';
    st.vel = 0;
    st.anim = { t: 0, dur: 0.7, x0: st.x, y0: st.y, r0: st.rot, x1: L.homeX, y1: L.homeY, r1: Math.round(st.rot / PI) * PI, done: function () {
      st.rot = 0; st.disp = 0;
      st.mode = 'intro'; st.idle = 0; st.liftedFromPlaced = false;
      dirty = true;
    } };
    SFX.whoosh();
  }
  // 偏光板をのせた瞬間: 先に挟んでおいたものが光る（順番: 先に挟む → あとでのせる）
  function onSheetPlaced() {
    if (!st.pending.length) return;
    st.pending.forEach(function (rec) {
      var c = toS(rec.cx, rec.cy);
      sparkAround(c[0], c[1], L.R * 0.28, 9, true);
      revealRec(rec, c);
    });
    discover('magic', L.cx, L.cy - L.R * 0.3);
    SFX.slip();
    st.boost = Math.max(st.boost, 0.3);
    st.pending = [];
  }
  function revealRec(rec, c) {
    if (rec.kind === 'item') discover(rec.type, c[0], c[1]);
    else checkTape(rec);
  }
  function selectDesign(i) {
    if (st.mode === 'lift' || st.mode === 'slide') return;
    SFX.whoosh();
    clearCarry();
    activeExtras().forEach(function (e) { e.mode = 'peel'; e.anim = { t: 0, dur: 0.5, x0: e.x, y0: e.y, x1: L.pile.x, y1: L.pile.y }; });
    st.onTop = []; st.tangles = []; st.pending = []; st.flyTapes = [];
    items.forEach(function (it) { if (it.state !== 'desk') flyHome(it); });
    st.dizzy = null; st.dark = false; st.darkT = 0; st.catchEase = null;
    st.mode = 'lift';
    st.vel = 0; st.dragging = false;
    st.anim = { t: 0, dur: 0.8, x0: st.x, y0: st.y, r0: st.rot, x1: L.homeX, y1: L.homeY, r1: Math.round(st.rot / PI) * PI, done: function () {
      st.rot = 0; st.disp = 0;
      designId = i; BK.setDesign(i);
      rebuildArt(false);
      drawStatic();
      st.mode = 'intro'; st.idle = 0; st.burstDone = false; st.assist = 0;
      dirty = true;
    } };
  }

  // ------------------------------------------------------------------
  //  重ねる偏光板（山からのせる / はがす）
  // ------------------------------------------------------------------
  function pileCount() { return MAX_EXTRA - st.extras.length - (st.carry && st.carry.kind === 'film' ? 1 : 0); }
  function newFilmRot() {
    var b = topSheet(), n = activeExtras().length;
    // 4 枚目は、どうしても下とずれてしまう（重ねすぎ → まっくら）
    if (n >= 2) return b.rot + PI / 2 + (Math.random() - 0.5) * 0.16;
    return b.rot + (Math.random() < 0.5 ? -1 : 1) * (0.55 + Math.random() * 0.4);
  }
  function landFilm(x, y, rot) {
    st.extras.push({ x: x, y: y, rot: rot, disp: rot, mode: 'slide', lift: 1,
      anim: { t: 0, dur: 0.55, x0: x, y0: y, x1: L.cx, y1: L.cy } });
    st.vel = 0; st.gradeAcc = 0;
    SFX.whoosh();
  }
  function peelTop() {
    var ex = activeExtras();
    if (!ex.length) return false;
    var e = ex[ex.length - 1];
    e.mode = 'peel';
    e.anim = { t: 0, dur: 0.5, x0: e.x, y0: e.y, x1: L.pile.x, y1: L.pile.y };
    st.vel = 0; st.gradeAcc = 0;
    SFX.peel();
    sparkAround(L.cx, L.cy, L.R * 0.6, 5, false);
    return true;
  }

  // ------------------------------------------------------------------
  //  テープ
  // ------------------------------------------------------------------
  var TAPE_LEN = 1.3, TAPE_WID = 0.15;
  st.flyTapes = [];
  function tapeHit(t, u, v) {
    var du = u - t.cx, dv = v - t.cy, c = Math.cos(t.ang), s = Math.sin(t.ang);
    return Math.abs(du * c + dv * s) < t.len / 2 && Math.abs(-du * s + dv * c) < t.wid / 2;
  }
  // テープの重なり方で結果がかわる（同じ向きで 3 本 → 色が進む / 直角に交差 → 打ち消して黒）
  function checkTape(rec) {
    var tapes = art.adds.filter(function (a) { return a.kind === 'tape' && a !== rec; });
    var best = 1, cross = false, c = Math.cos(rec.ang), s = Math.sin(rec.ang);
    for (var k = -6; k <= 6; k++) {
      var u = rec.cx + c * rec.len / 2 * k / 6.5, v = rec.cy + s * rec.len / 2 * k / 6.5;
      if (u * u + v * v > 0.95) continue;
      var n = 1;
      tapes.forEach(function (t) {
        if (!tapeHit(t, u, v)) return;
        var d = Math.abs(wrapHalf(t.ang - rec.ang));
        if (d < 0.3) n++; else if (d > PI / 2 - 0.3) cross = true;
      });
      if (n > best) best = n;
    }
    var p = toS(rec.cx, rec.cy);
    if (best >= 3) discover('tape', p[0], p[1]);
    if (cross) discover('cancel', p[0], p[1]);
  }
  function tapeLand(u, v, ang) {
    var r = Math.hypot(u, v);
    if (r > 0.75) { u *= 0.75 / r; v *= 0.75 / r; }
    var rec = { kind: 'tape', cx: u, cy: v, ang: wrapHalf(ang), len: TAPE_LEN, wid: TAPE_WID };
    SFX.stick();
    if (st.mode === 'placed' || st.mode === 'slide') putOnTop(rec); else addUnder(rec);
  }
  function rollTap() {
    var now = st.time;
    st.rollTimes = st.rollTimes.filter(function (t) { return now - t < 1.6; });
    st.rollTimes.push(now);
    if (st.rollTimes.length >= 4) {
      // 連打すると、テープがからまって出てくる
      st.rollTimes = [];
      var a0 = Math.random() * TAU, r0 = Math.random() * 0.5;
      makeTangle(Math.cos(a0) * r0, Math.sin(a0) * r0);
      return;
    }
    var a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 0.55;
    st.flyTapes.push({ x0: L.roll.x, y0: L.roll.y, u: Math.cos(a) * r, v: Math.sin(a) * r, ang: Math.random() * PI, t: 0 });
    SFX.tapePull();
  }
  function makeTangle(u, v) {
    st.tangles.push({ u: u, v: v, s: 0.22, peel: 0, seed: (Math.random() * 1e6) | 0 });
    if (st.tangles.length > 3) st.tangles.shift();
    var p = toS(u, v);
    discover('tangle', p[0], p[1]);
    SFX.tangle();
  }
  function peelTangle(tg) {
    tg.peel++;
    var p = toS(tg.u, tg.v);
    SFX.peel();
    puff(p[0], p[1], L.R * 0.08, 'rgba(255,248,215,', (Math.random() - 0.5) * 80, -60, 0.6);
    if (tg.peel >= 3) {
      st.tangles.splice(st.tangles.indexOf(tg), 1);
      sparkAround(p[0], p[1], L.R * 0.15, 6, false);
      SFX.fixed();
    }
  }

  // ------------------------------------------------------------------
  //  変な形のフィルム・偏光板の上／下
  // ------------------------------------------------------------------
  function itemScreen(it) {
    if (it.state === 'desk') { var h = L.items[it.type]; return { x: h.x, y: h.y, rot: h.rot, s: DS }; }
    if ((it.state === 'art' || it.state === 'top') && it.rec) { var p = toS(it.rec.cx, it.rec.cy); return { x: p[0], y: p[1], rot: it.rec.rot, s: 1 }; }
    return { x: it.x, y: it.y, rot: it.rot, s: it.s };
  }
  function flyHome(it) {
    var p = itemScreen(it);
    it.x = p.x; it.y = p.y; it.rot = p.rot; it.s = p.s;
    it.state = 'fly';
    it.rec = null;
    it.fly = { t: 0, x0: p.x, y0: p.y, r0: p.rot, s0: p.s };
  }
  function addUnder(rec) {
    art.add(rec);
    staticDirty = true;
    st.pending.push(rec);
    if (rec.kind === 'item') rec.item.state = 'art';
  }
  function putOnTop(rec) {
    st.onTop.push({ rec: rec, slip: -1 });
    if (rec.kind === 'item') rec.item.state = 'top';
    var p = toS(rec.cx, rec.cy);
    discover('ontop', p[0], p[1]);
  }
  function dropItem(it, x, y) {
    if (overPanel(x, y, -L.R * 0.05)) {
      var u = toU(x, y), r = Math.hypot(u[0], u[1]);
      if (r > 0.62) { u[0] *= 0.62 / r; u[1] *= 0.62 / r; }
      var rec = { kind: 'item', type: it.type, cx: u[0], cy: u[1], rot: it.rot, s: 1, item: it };
      it.rec = rec;
      SFX.stick();
      if (st.mode === 'placed' || st.mode === 'slide') putOnTop(rec); else addUnder(rec);
    } else {
      flyHome(it);
      SFX.pop();
    }
  }
  function takeFromArt(it) {
    var rec = it.rec;
    art.remove(function (a) { return a === rec; });
    st.pending = st.pending.filter(function (r) { return r !== rec; });
    staticDirty = true;
    var p = toS(rec.cx, rec.cy);
    it.x = p[0]; it.y = p[1]; it.rot = rec.rot; it.s = 1;
    it.rec = null;
    it.state = 'carry';
  }
  // 偏光板の上にのったもの → タップで、するっと下へ
  function slipUnder() {
    var any = false;
    st.onTop.forEach(function (o) { if (o.slip < 0) { o.slip = 0; any = true; } });
    if (any) SFX.slip();
  }
  // 主の偏光板を持ち上げたら、上にのっていたものは貼り絵の上に落ちる
  function dropOnTopToArt() {
    st.onTop.forEach(function (o) { addUnder(o.rec); });
    st.onTop = [];
  }

  // ------------------------------------------------------------------
  //  ランプ（光の色 / 連打で あちち → 長押しでなおす）
  // ------------------------------------------------------------------
  function setLight(k) {
    st.light = O.setLight(k);
    art.relight();
    staticDirty = true;
    SFX.lamp(st.light);
    if (st.light === 1) discover('warm', L.lamp.x, L.lamp.y);
    else if (st.light === 2) discover('yellow', L.lamp.x, L.lamp.y);
    dirty = true;
  }
  function lampTap() {
    if (st.overheat) {
      SFX.fizz();
      puff(L.lamp.x, L.lamp.y, L.R * 0.05, 'rgba(240,240,240,', 0, -40, 0.7);
      return;
    }
    var now = st.time;
    st.lampTimes = st.lampTimes.filter(function (t) { return now - t < 2.2; });
    st.lampTimes.push(now);
    if (st.lampTimes.length >= 5) {
      st.lampTimes = [];
      st.overheat = { t: 0, steam: 0 };
      discover('overheat', L.lamp.x, L.lamp.y);
      SFX.overheat();
      return;
    }
    setLight((st.light + 1) % O.lightCount);
  }
  function rebootLamp() {
    st.overheat = null;
    st.lampHold = 0;
    SFX.reboot();
    sparkAround(L.lamp.x, L.lamp.y, L.R * 0.12, 8, false);
    dirty = true;
  }

  // ------------------------------------------------------------------
  //  めまい（速く回しすぎ）→ タップでぴょんと戻す
  // ------------------------------------------------------------------
  function startDizzy() {
    var a = Math.random() * TAU, d = L.R * 0.30;
    st.dizzy = { ph: 'fall', t: 0, x0: st.x, y0: st.y, x1: L.cx + Math.cos(a) * d, y1: L.cy + Math.sin(a) * d * 0.85,
      v0: clamp(st.vel, -9, 9), corner: (Math.random() * 4) | 0, curl: 0, hops: 0, hop: null };
    st.vel = 0; st.spinT = 0; st.fastT = 0;
    discover('dizzy', st.x, st.y);
    SFX.wobble();
  }
  function hopDizzy(toCenter) {
    var dz = st.dizzy;
    if (!dz || dz.ph !== 'rest' || dz.hop) return;
    var tx = toCenter || dz.hops >= 1 ? L.cx : st.x + (L.cx - st.x) * 0.55;
    var ty = toCenter || dz.hops >= 1 ? L.cy : st.y + (L.cy - st.y) * 0.55;
    dz.hop = { t: 0, x0: st.x, y0: st.y, x1: tx, y1: ty };
    SFX.hop(dz.hops);
    dz.hops++;
  }
  function fixDizzy() {
    st.dizzy = null;
    st.x = L.cx; st.y = L.cy;
    SFX.fixed();
    sparkAround(L.cx, L.cy, L.R * 0.8, 12, true);
    st.gradeAcc = 0;
  }

  // ------------------------------------------------------------------
  //  評価（大成功 / 普通 / いまいち）
  // ------------------------------------------------------------------
  function doGrade() {
    var n, id = null, ex = activeExtras();
    if (!ex.length) {
      var c2 = Math.cos(2 * chiOf(st.rot)), a = Math.abs(c2);
      n = a > 0.978 ? 3 : a > 0.81 ? 2 : 1;
      if (n === 3) id = c2 < 0 ? 'perfect' : 'pastel';
      else if (a < 0.3) id = 'gray';
    } else {
      // 重ねているとき: 下の板と向きがそろうほど明るい
      var below = ex.length > 1 ? ex[ex.length - 2].rot : st.rot;
      var d = Math.abs(wrapHalf(ex[ex.length - 1].rot - below));
      n = d < 0.1 ? 3 : d < 0.45 ? 2 : 1;
    }
    st.gradePop = { n: n, t: 0 };
    SFX.grade(n);
    if (n === 3) { st.boost = Math.max(st.boost, 0.35); sparkAround(L.cx, L.cy, L.R * 0.9, 16, false); }
    else if (n === 2) sparkAround(L.cx, L.cy, L.R * 0.7, 5, false);
    else puff(L.cx, L.cy - L.R * 0.1, L.R * 0.14, 'rgba(200,200,205,', 0, -30, 1.0);
    if (id) discover(id, L.cx, L.cy - L.R * 0.6);
  }
  function catchSuccess() {
    discover('catch', L.cx, L.cy);
    SFX.catchIt();
    st.boost = 0.5;
    spawnBurst();
    st.gradePop = { n: 3, t: 0 };
    st.gradeAcc = 0;
  }

  // ------------------------------------------------------------------
  //  入力（どこを触ったかで行き先を決める。だいたいの位置で反応する）
  // ------------------------------------------------------------------
  var ptr = null;
  function toysOn() { return st.toys > 0.5; }
  function chipAt(x, y) {
    if (st.chipsShown < 0.5) return -1;
    for (var i = 0; i < L.chips.length; i++) {
      var c = L.chips[i];
      if (Math.hypot(x - c.x, y - c.y) < c.r * 1.35) return i;
    }
    return -1;
  }
  function lampHit(x, y) { return toysOn() && Math.hypot(x - L.lamp.x, y - L.lamp.y) < Math.max(30, L.lamp.r * 2.8); }
  function pileHit(x, y) { return toysOn() && st.mode === 'placed' && pileCount() > 0 && Math.abs(x - L.pile.x) < L.pile.s * 1.35 && Math.abs(y - L.pile.y) < L.pile.s * 1.35; }
  function rollHit(x, y) { return toysOn() && Math.hypot(x - L.roll.x, y - L.roll.y) < L.roll.r * 1.5; }
  function tangleAt(x, y) {
    for (var i = st.tangles.length - 1; i >= 0; i--) {
      var tg = st.tangles[i], p = toS(tg.u, tg.v);
      if (Math.hypot(x - p[0], y - p[1]) < tg.s * L.R * 1.15) return tg;
    }
    return null;
  }
  function localOf(rec, x, y) {
    var u = toU(x, y), du = u[0] - rec.cx, dv = u[1] - rec.cy, c = Math.cos(rec.rot), s = Math.sin(rec.rot);
    return [du * c + dv * s, -du * s + dv * c];
  }
  function onTopAt(x, y) {
    for (var i = st.onTop.length - 1; i >= 0; i--) {
      var o = st.onTop[i], rec = o.rec;
      if (o.slip >= 0) continue;
      if (rec.kind === 'tape') {
        var u = toU(x, y);
        if (tapeHit({ cx: rec.cx, cy: rec.cy, ang: rec.ang, len: rec.len, wid: rec.wid * 2.2 }, u[0], u[1])) return o;
      } else {
        var q = localOf(rec, x, y);
        if (Math.hypot(q[0], q[1]) < A.ITEM_R[rec.type] * 1.05) return o;
      }
    }
    return null;
  }
  function deskItemAt(x, y) {
    if (!toysOn()) return null;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.state !== 'desk') continue;
      var h = L.items[it.type];
      if (Math.hypot(x - h.x, y - h.y) < Math.max(28, A.ITEM_R[it.type] * L.R * DS * 1.4)) return it;
    }
    return null;
  }
  function artItemAt(x, y) {
    if (st.mode !== 'intro') return null;
    for (var i = items.length - 1; i >= 0; i--) {
      var it = items[i];
      if (it.state !== 'art' || !it.rec) continue;
      var q = localOf(it.rec, x, y);
      if (Math.hypot(q[0], q[1]) < A.ITEM_R[it.type] * 0.9) return it;
    }
    return null;
  }

  function onDown(e) {
    SFX.init();
    if (ptr) return;
    e.preventDefault();
    var x = e.clientX, y = e.clientY, now = performance.now();
    ptr = { id: e.pointerId, x: x, y: y, sx: x, sy: y, t0: now, moved: 0, lastT: now, vs: 0, tgt: 'none', obj: null, long: false, caught: false };
    st.idle = 0; st.assist = 0;
    dirty = true;
    var c = chipAt(x, y);
    if (c >= 0) { ptr.tgt = 'chip'; ptr.obj = c; return; }
    if (lampHit(x, y)) { ptr.tgt = 'lamp'; st.lampHold = 0; return; }
    var tg = tangleAt(x, y);
    if (tg) { ptr.tgt = 'tangle'; ptr.obj = tg; return; }
    var ot = onTopAt(x, y);
    if (ot) { ptr.tgt = 'ontop'; ptr.obj = ot; return; }
    if (pileHit(x, y)) { ptr.tgt = 'pile'; return; }
    if (rollHit(x, y)) { ptr.tgt = 'roll'; return; }
    var di = deskItemAt(x, y);
    if (di) { ptr.tgt = 'item'; ptr.obj = di; return; }
    var ai = artItemAt(x, y);
    if (ai) { ptr.tgt = 'artitem'; ptr.obj = ai; return; }
    if (st.mode === 'intro') {
      st.mode = 'drag'; st.anim = null;
      SFX.whoosh();
      ptr.tgt = 'main';
    } else if (st.mode === 'placed') {
      ptr.tgt = 'sheet';
      if (!st.dizzy) {
        st.dragging = true;
        // 回っているのを、つかんで止める
        if (Math.abs(st.vel) > 3) {
          ptr.caught = true;
          var top = topSheet();
          var to = top.disp + Math.round((top.rot - top.disp) / PI) * PI;
          st.catchEase = { t: 0, o: top, from: top.rot, to: to };
          SFX.squeak();
        }
        st.vel = 0;
      }
    }
  }

  function sheetMove(x, y, dx, dy, now) {
    if (st.dizzy) {
      if (st.dizzy.ph === 'rest' && !st.dizzy.hop) { st.x += dx; st.y += dy; }
      return;
    }
    var top = topSheet();
    var ax = ptr.x - st.x, ay = ptr.y - st.y, bx = x - st.x, by = y - st.y;
    var r0 = Math.hypot(ax, ay), r1 = Math.hypot(bx, by);
    var da;
    if (Math.min(r0, r1) < L.R * 0.22) {
      da = (dx - dy * 0.3) / (L.R * 0.9); // 中心付近は横の動きで回す
    } else {
      da = Math.atan2(by, bx) - Math.atan2(ay, ax);
      if (da > PI) da -= TAU; else if (da < -PI) da += TAU;
    }
    top.rot += da;
    st.gradeAcc += Math.abs(da);
    if (Math.abs(da) > 0.002) st.catchEase = null;
    var dt = Math.max(1, now - ptr.lastT) / 1000;
    ptr.vs = ptr.vs * 0.6 + (da / dt) * 0.4;
  }

  function onMove(e) {
    if (!ptr || e.pointerId !== ptr.id) return;
    e.preventDefault();
    var x = e.clientX, y = e.clientY, now = performance.now();
    var dx = x - ptr.x, dy = y - ptr.y, step = Math.hypot(dx, dy);
    ptr.moved += step;
    st.idle = 0;
    var it = ptr.obj;
    switch (ptr.tgt) {
      case 'main': st.x += dx; st.y += dy; break;
      case 'sheet': sheetMove(x, y, dx, dy, now); break;
      case 'film': st.carry.x += dx; st.carry.y += dy; break;
      case 'pile':
        if (ptr.moved > 10) { st.carry = { kind: 'film', x: x, y: y, rot: newFilmRot() }; ptr.tgt = 'film'; SFX.peel(); }
        break;
      case 'roll':
        if (ptr.moved > 10) {
          st.carry = { kind: 'tape', x: x, y: y, dx: dx / (step || 1), dy: dy / (step || 1), ang: Math.atan2(dy, dx), path: 0, tangled: false };
          ptr.tgt = 'tape';
          SFX.tapePull();
        }
        break;
      case 'tape':
        var cr = st.carry;
        cr.x = x; cr.y = y; cr.path += step;
        if (step > 1.5 && !cr.fixed) {
          cr.dx = cr.dx * 0.82 + dx / step * 0.18; cr.dy = cr.dy * 0.82 + dy / step * 0.18;
          cr.ang = Math.atan2(cr.dy, cr.dx);
        }
        // 引っぱりすぎると、からまる
        if (!cr.tangled && cr.path > 5.5 * L.R) { cr.tangled = true; SFX.tangle(); }
        break;
      case 'item':
        if (ptr.moved > 6) {
          var h = L.items[it.type];
          it.state = 'carry'; it.x = h.x; it.y = h.y; it.rot = h.rot; it.s = DS;
          ptr.tgt = 'carryItem';
          SFX.peel();
        }
        break;
      case 'artitem':
        if (ptr.moved > 6) { takeFromArt(it); ptr.tgt = 'carryItem'; SFX.peel(); }
        break;
      case 'ontop':
        if (ptr.moved > 10) {
          var o = ptr.obj, rec = o.rec;
          st.onTop.splice(st.onTop.indexOf(o), 1);
          if (rec.kind === 'item') {
            var p = toS(rec.cx, rec.cy), ri = rec.item;
            ri.state = 'carry'; ri.x = p[0]; ri.y = p[1]; ri.rot = rec.rot; ri.s = 1; ri.rec = null;
            ptr.obj = ri; ptr.tgt = 'carryItem';
          } else {
            st.carry = { kind: 'tape', x: x, y: y, dx: Math.cos(rec.ang), dy: Math.sin(rec.ang), ang: rec.ang, path: 0, tangled: false, fixed: true };
            ptr.tgt = 'tape';
          }
        }
        break;
      case 'carryItem': it.x += dx; it.y += dy; break;
    }
    ptr.x = x; ptr.y = y; ptr.lastT = now;
    dirty = true;
  }

  function dropTape() {
    var c = st.carry;
    st.carry = null;
    var u = toU(c.x, c.y);
    if (c.tangled) { makeTangle(u[0], u[1]); return; }
    if (overPanel(c.x, c.y, -L.R * 0.05)) tapeLand(u[0], u[1], c.ang);
    else { puff(c.x, c.y, L.R * 0.1, 'rgba(255,248,215,', 0, -20, 0.6); SFX.puff(); }
  }
  function dropFilm() {
    var cf = st.carry;
    st.carry = null;
    if (st.mode === 'placed' && overPanel(cf.x, cf.y, L.R * 0.1)) landFilm(cf.x, cf.y, cf.rot);
    else {
      st.extras.push({ x: cf.x, y: cf.y, rot: cf.rot, disp: cf.rot, mode: 'peel', lift: 1, anim: { t: 0, dur: 0.45, x0: cf.x, y0: cf.y, x1: L.pile.x, y1: L.pile.y } });
      SFX.whoosh();
    }
  }
  function sheetUp(tap, now) {
    st.dragging = false;
    if (st.dizzy) {
      if (st.dizzy.ph !== 'rest') return;
      if (tap || ptr.moved < 20) hopDizzy(false);
      else if (Math.hypot(st.x - L.cx, st.y - L.cy) < L.R * 0.15) hopDizzy(true);
      return;
    }
    // まっくらのときは、さわると 1 枚はがれる（同じタップでも状態で結果がかわる）
    if (st.dark && ptr.moved < 20) { peelTop(); return; }
    if (ptr.caught && ptr.moved < 14) {
      if (!activeExtras().length && Math.abs(Math.cos(2 * chiOf(st.disp))) > 0.95) catchSuccess();
      return;
    }
    if (tap) {
      st.vel = 1.9;   // ちょんと触っただけでも、少し回る
      SFX.tap();
    } else {
      var since = now - ptr.lastT;
      st.vel = since > 120 ? 0 : clamp(ptr.vs, -11, 11);
    }
  }
  function clearCarry() {
    if (!st.carry) {
      items.forEach(function (it) { if (it.state === 'carry') flyHome(it); });
      return;
    }
    if (st.carry.kind === 'film') st.carry = null;
    else if (st.carry.kind === 'tape') st.carry = null;
    items.forEach(function (it) { if (it.state === 'carry') flyHome(it); });
  }

  function onUp(e) {
    SFX.init();
    if (!ptr || e.pointerId !== ptr.id) return;
    e.preventDefault();
    var now = performance.now();
    var tap = ptr.moved < 12 && now - ptr.t0 < 450;
    var p = ptr;
    switch (p.tgt) {
      case 'chip': if (tap || chipAt(p.x, p.y) === p.obj) selectDesign(p.obj); break;
      case 'lamp': if (tap) lampTap(); st.lampHold = 0; break;
      case 'tangle': if (p.moved < 24) peelTangle(p.obj); break;
      case 'ontop': if (p.moved < 24) slipUnder(); break;
      case 'pile': if (p.moved < 24) landFilm(L.pile.x, L.pile.y, newFilmRot()); break;
      case 'film': dropFilm(); break;
      case 'roll': rollTap(); break;
      case 'tape': dropTape(); break;
      case 'item': case 'artitem': p.obj.wig = 1; SFX.pop(); break;
      case 'carryItem': dropItem(p.obj, p.obj.x, p.obj.y); break;
      case 'main':
        if (st.mode === 'drag') {
          if (st.liftedFromPlaced && !overPanel(st.x, st.y, L.R * 0.15)) goHome();
          else startSlide(st.liftedFromPlaced);
        }
        break;
      case 'sheet': if (st.mode === 'placed') sheetUp(tap, now); else st.dragging = false; break;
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

  // 長押し（指を止めたまま）: 偏光板を持ち上げる / ランプを直す
  function updateHold(dt) {
    if (!ptr) return;
    var held = performance.now() - ptr.t0;
    if (ptr.tgt === 'sheet' && !ptr.long && !ptr.caught && ptr.moved < 14 && held > 550 && !st.dizzy && st.mode === 'placed') {
      ptr.long = true;
      st.dragging = false; st.vel = 0;
      var ex = activeExtras();
      if (ex.length) {
        var e = ex[ex.length - 1];
        st.extras.splice(st.extras.indexOf(e), 1);
        st.carry = { kind: 'film', x: e.x, y: e.y, rot: e.rot };
        ptr.tgt = 'film';
      } else {
        st.mode = 'drag'; st.liftedFromPlaced = true;
        dropOnTopToArt();
        ptr.tgt = 'main';
      }
      SFX.peel();
    }
    if (ptr.tgt === 'lamp' && st.overheat && ptr.moved < 24) {
      st.lampHold += dt;
      if (st.lampHold >= 1.0) { rebootLamp(); ptr.tgt = 'none'; }
    }
  }

  // ------------------------------------------------------------------
  //  動き
  // ------------------------------------------------------------------
  // 色の計算に使う角度は、実際の角度を「上限つきの速さ」で追いかける（強い点滅を出さない）
  function follow(o, dt) {
    var d = wrapHalf(o.rot - o.disp), m = DISP_RATE * dt;
    if (Math.abs(d) <= m) o.disp += d; else o.disp += (d > 0 ? m : -m);
    return Math.abs(d) > 1e-5;
  }
  function enterDark() {
    st.dark = true; st.darkT = 0;
    discover('dark', L.cx, L.cy);
    SFX.dark();
  }
  function exitDark() {
    st.dark = false;
    discover('revive', L.cx, L.cy - L.R * 0.3);
    SFX.revive();
    st.boost = 0.4;
    sparkAround(L.cx, L.cy, L.R * 0.9, 20, true);
  }
  function updateDizzy(dt) {
    var dz = st.dizzy;
    if (dz.ph === 'fall') {
      dz.t = Math.min(1, dz.t + dt / 1.3);
      var k = easeOut(dz.t);
      st.x = dz.x0 + (dz.x1 - dz.x0) * k + Math.sin(dz.t * 14) * L.R * 0.02 * (1 - dz.t);
      st.y = dz.y0 + (dz.y1 - dz.y0) * k;
      st.rot += dz.v0 * (1 - dz.t) * (1 - dz.t) * dt + Math.cos(dz.t * 12) * 0.01 * (1 - dz.t);
      dz.curl = k;
      if (dz.t >= 1) dz.ph = 'rest';
    } else if (dz.hop) {
      var h = dz.hop;
      h.t = Math.min(1, h.t + dt / 0.38);
      var e = ease(h.t);
      st.x = h.x0 + (h.x1 - h.x0) * e;
      st.y = h.y0 + (h.y1 - h.y0) * e - Math.sin(h.t * PI) * L.R * 0.06;
      if (h.t >= 1) {
        dz.hop = null;
        if (Math.hypot(st.x - L.cx, st.y - L.cy) < L.R * 0.03) fixDizzy();
      }
    }
  }

  var lastBgLum = 0.5;
  function update(dt) {
    st.time += dt;
    st.idle += dt;
    var moving = false, i;
    var nowMs = performance.now();
    updateHold(dt);

    // 主の偏光板のアニメーション（すべり込み・持ち上げ）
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
    var liftTarget = (st.mode === 'drag' || st.mode === 'lift' || (st.mode === 'slide' && st.anim && st.anim.t < 0.8)) ? 1 : 0;
    if (Math.abs(st.lift - liftTarget) > 0.001) {
      st.lift += (liftTarget - st.lift) * (1 - Math.exp(-dt * 10));
      moving = true;
    }
    if (st.mode === 'intro') {
      if (!st.anim) { st.x = L.homeX; st.y = L.homeY; st.rot = 0; st.disp = 0; }
      // ずっと触らないときは、自分からそっとすべり込む
      if (st.idle > (st.revealedOnce ? 25 : 13) && !ptr && !st.carry) startSlide();
    }
    if (st.mode === 'drag') st.disp = st.rot;

    // 重ねた偏光板
    for (i = st.extras.length - 1; i >= 0; i--) {
      var ex = st.extras[i];
      if (ex.anim) {
        var an = ex.anim;
        an.t = Math.min(1, an.t + dt / an.dur);
        var ke = ex.mode === 'peel' ? ease(an.t) : easeOut(an.t);
        ex.x = an.x0 + (an.x1 - an.x0) * ke;
        ex.y = an.y0 + (an.y1 - an.y0) * ke;
        ex.lift = ex.mode === 'peel' ? 1 : 1 - ke;
        moving = true;
        if (an.t >= 1) {
          ex.anim = null;
          if (ex.mode === 'peel') st.extras.splice(i, 1);
          else {
            ex.mode = 'placed'; ex.lift = 0; SFX.pat();
            if (activeExtras().length < 3) discover('dim', L.cx, L.cy + L.R * 0.5);
          }
        }
      }
      if (follow(ex, dt)) moving = true;
    }
    if (follow(st, dt)) moving = true;

    // つかんだ瞬間: 見えている色の角度にそっと合わせる
    if (st.catchEase) {
      var ce = st.catchEase;
      ce.t = Math.min(1, ce.t + dt / 0.22);
      ce.o.rot = ce.from + (ce.to - ce.from) * easeOut(ce.t);
      moving = true;
      if (ce.t >= 1) st.catchEase = null;
    }

    var exA = activeExtras();
    var spd = 0;
    if (st.mode === 'placed') {
      var top = topSheet();
      if (st.dizzy) { updateDizzy(dt); moving = true; }
      else {
        if (!st.dragging && st.vel !== 0) {
          var dr = st.vel * dt;
          top.rot += dr;
          st.gradeAcc += Math.abs(dr);
          // 速いときはよくすべる（くるくる回り続ける）
          st.vel *= Math.exp(-dt * (Math.abs(st.vel) > 2.6 ? 0.32 : 2.3));
          if (Math.abs(st.vel) < 0.02) st.vel = 0;
          moving = true;
        }
        spd = st.dragging && ptr ? (nowMs - ptr.lastT > 100 ? 0 : ptr.vs) : st.vel;
        if (Math.abs(spd) > SPIN_V && st.burstDone) {
          st.fastT += dt; st.spinT += dt;
          if (st.fastT > 1.0 && !st.spinFound) { st.spinFound = true; discover('spin', L.cx, L.cy - L.R * 0.6); }
          // 角から色のきらめきが散る
          st.sparkT += dt;
          if (st.sparkT > 0.07) {
            st.sparkT = 0;
            var ca = top.rot + PI / 4 + (Math.random() < 0.5 ? 0 : PI) + (Math.random() < 0.5 ? 0 : PI / 2);
            var cr = L.hs * 1.30;
            spark(st.x + Math.cos(ca) * cr, st.y + Math.sin(ca) * cr, L.R * 0.04, 'hsl(' + ((st.time * 160) % 360 | 0) + ',90%,72%)', 0, 0.6);
          }
          st.arpAcc += Math.abs(spd) * dt;
          if (st.arpAcc > PI / 3) { st.arpAcc = 0; SFX.arp(); }
          // 速く回し続けると、めまい（ずれて、めくれる）
          if (!exA.length && st.spinT > 7) startDizzy();
        } else {
          st.fastT = 0; st.spinFound = false;
          st.spinT = Math.max(0, st.spinT - dt * 0.6);
        }
      }
      // 回さないときのお手伝い（転機を 60 秒以内に）
      if (!st.burstDone && !st.dragging && st.idle > 9 && st.assist === 0) {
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
      // とまったら評価（大成功 / 普通 / いまいち）
      if (st.burstDone && !st.dizzy && !ptr && st.vel === 0 && !st.catchEase && !st.dark && st.gradeAcc > 0.35 &&
          exA.every(function (e) { return e.mode === 'placed'; }) && Math.abs(wrapHalf(top.rot - top.disp)) < 0.004) {
        st.gradeAcc = 0;
        doGrade();
      }
    }

    // 重ねすぎ → まっくら
    var Tl = lum3(stackT());
    if (st.mode === 'placed' && exA.length && exA.every(function (e) { return e.mode === 'placed'; })) {
      if (!st.dark) {
        if ((exA.length >= 3 || Tl < 0.05) && !st.dragging) {
          st.darkT += dt;
          if (st.darkT > (exA.length >= 3 ? 0.25 : 0.8)) enterDark();
        } else st.darkT = 0;
      } else if (exA.length < 3 && Tl > 0.14) exitDark();
    } else if (st.dark && !exA.length) exitDark();

    // ピーク（色がいちばん強い角度で音）
    var chi = chiOf(st.disp);
    var c2 = Math.cos(2 * chi);
    if (st.mode === 'placed' && !st.dizzy) {
      if (!st.burstDone && Math.abs(c2) > 0.93) {
        st.burstDone = true;
        if (!st.revealedOnce) st.toysT = 0;
        st.revealedOnce = true;
        st.boost = 0.5;
        SFX.burst();
        spawnBurst();
        discover('reveal', L.cx, L.cy);
        st.peakArmed = false;
      } else if (st.burstDone && Math.abs(spd) < SPIN_V) {
        if (Math.abs(c2) < 0.45) st.peakArmed = true;
        if (st.peakArmed && Math.abs(c2) > 0.93) { st.peakArmed = false; SFX.peak(c2 < 0); }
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
    var target2 = 1 + cover * 0.20 * (1 - Math.min(1, bgk / 0.87)) + (Tl < 0.12 ? 0.3 : 0);
    var ne = st.expo + (target2 - st.expo) * (1 - Math.exp(-dt / 0.45));
    if (Math.abs(ne - st.expo) > 0.0005) moving = true;
    st.expo = ne;
    if (st.boost > 0.001) { st.boost *= Math.exp(-dt * 2.6); moving = true; } else st.boost = 0;

    // 偏光板の上 → 下へ（するっ）
    for (i = st.onTop.length - 1; i >= 0; i--) {
      var o = st.onTop[i];
      if (o.slip < 0) continue;
      o.slip += dt / 0.45;
      moving = true;
      if (o.slip >= 1) {
        st.onTop.splice(i, 1);
        var rec = o.rec;
        art.add(rec);
        staticDirty = true;
        if (rec.kind === 'item') rec.item.state = 'art';
        var cpos = toS(rec.cx, rec.cy);
        if (st.mode === 'placed') { sparkAround(cpos[0], cpos[1], L.R * 0.25, 8, true); revealRec(rec, cpos); }
        else st.pending.push(rec);
      }
    }
    // 飛んでいくテープ
    for (i = st.flyTapes.length - 1; i >= 0; i--) {
      var ft = st.flyTapes[i];
      ft.t += dt / 0.45;
      moving = true;
      if (ft.t >= 1) { st.flyTapes.splice(i, 1); tapeLand(ft.u, ft.v, ft.ang); }
    }
    // 変な形のフィルム（運ぶ大きさ・もどる）
    items.forEach(function (it) {
      if (it.state === 'carry') {
        var ts = overPanel(it.x, it.y, 0) ? 1 : DS;
        if (Math.abs(it.s - ts) > 0.002) { it.s += (ts - it.s) * (1 - Math.exp(-dt * 12)); moving = true; }
      } else if (it.state === 'fly') {
        var f = it.fly, h = L.items[it.type];
        f.t = Math.min(1, f.t + dt / 0.5);
        var kf = ease(f.t);
        it.x = f.x0 + (h.x - f.x0) * kf; it.y = f.y0 + (h.y - f.y0) * kf;
        it.rot = f.r0 + wrapPi(h.rot - f.r0) * kf; it.s = f.s0 + (DS - f.s0) * kf;
        moving = true;
        if (f.t >= 1) { it.state = 'desk'; it.fly = null; }
      }
      if (it.wig > 0.01) { it.wig *= Math.exp(-dt * 4); moving = true; } else it.wig = 0;
    });
    if (st.tangles.length || st.onTop.length || st.carry) moving = true;

    // ランプ あちち（湯気）。30 秒たてば自然に冷める
    if (st.overheat) {
      var oh = st.overheat;
      oh.t += dt; oh.steam += dt;
      if (oh.steam > 0.35) {
        oh.steam = 0;
        var vx = L.land ? L.box.x0 + L.box.w0 * 0.72 + Math.random() * L.bz * 2.5 : L.box.x0 + L.bz * 0.4;
        var vy = L.land ? L.box.y0 + L.bz * 0.4 : L.box.y0 + L.box.h0 * 0.72 + Math.random() * L.bz * 2.5;
        puff(vx, vy, L.R * (0.05 + Math.random() * 0.04), 'rgba(245,245,245,', (Math.random() - 0.5) * 20, -45 - Math.random() * 25, 1.6);
      }
      if (oh.t > 30) rebootLamp();
      moving = true;
    }

    // 評価の星・ずかん
    if (st.gradePop) { st.gradePop.t += dt; if (st.gradePop.t > 1.7) st.gradePop = null; moving = true; }
    for (i = flyBadges.length - 1; i >= 0; i--) {
      var fb = flyBadges[i];
      fb.t += dt / 0.9;
      moving = true;
      if (fb.t >= 1) { landed[fb.id] = true; bookDirty = true; badgePulse[fb.id] = 1; flyBadges.splice(i, 1); }
    }
    for (var bid in badgePulse) {
      badgePulse[bid] *= Math.exp(-dt * 3);
      if (badgePulse[bid] < 0.01) delete badgePulse[bid]; else moving = true;
    }

    // パーティクル
    for (i = particles.length - 1; i >= 0; i--) {
      var pp = particles[i];
      pp.t += dt;
      if (pp.k === 'puff') { pp.x += pp.vx * dt; pp.y += pp.vy * dt; }
      if (pp.t > pp.life) particles.splice(i, 1);
    }
    if (particles.length) moving = true;

    // チップ・道具のフェードイン
    var chipT = st.revealedOnce ? 1 : 0;
    if (Math.abs(st.chipsShown - chipT) > 0.001) { st.chipsShown += (chipT - st.chipsShown) * (1 - Math.exp(-dt * 3)); moving = true; }
    if (st.revealedOnce && st.toys < 1) { st.toys = Math.min(1, st.toys + dt / 1.6); moving = true; }

    // 失敗している時間（なおし方のヒント用）
    var failing = st.dark || (st.dizzy && st.dizzy.ph === 'rest') || st.onTop.length || st.tangles.length || st.overheat;
    st.failT = failing && !ptr ? st.failT + dt : 0;

    SFX.setRub(st.mode === 'placed' && !st.dizzy ? spd : 0);
    if (staticDirty) { drawStatic(); staticDirty = false; moving = true; }
    if (hintActive()) moving = true;
    if (moving) dirty = true;
  }

  // ------------------------------------------------------------------
  //  ヒント（手のアイコン。文字なし）
  // ------------------------------------------------------------------
  // 失敗しているときは「なおし方」、ひまなときは「まだ試していない遊び」を見せる
  function currentHint() {
    if (ptr || st.carry) return null;
    if (st.mode === 'intro') return st.idle > 2.2 ? { k: 'intro', t0: 2.2 } : null;
    if (st.mode !== 'placed') return null;
    if (st.assist > 0 && st.assist < 1) return { k: 'rotate', t0: 2.8 };
    if (!st.burstDone) return st.idle > 2.8 ? { k: 'rotate', t0: 2.8 } : null;
    if (st.failT > 2.5) {
      if (st.onTop.length) { var o = st.onTop[0].rec, p = toS(o.cx, o.cy); return { k: 'tap', x: p[0], y: p[1], t0: 2.5, f: true }; }
      if (st.tangles.length) { var tg = st.tangles[0], q = toS(tg.u, tg.v); return { k: 'tap', x: q[0], y: q[1], t0: 2.5, f: true }; }
      if (st.dark) return { k: 'tap', x: L.cx + L.R * 0.3, y: L.cy + L.R * 0.2, t0: 2.5, f: true };
      if (st.dizzy) return { k: 'tap', x: st.x, y: st.y, t0: 2.5, f: true };
      if (st.overheat) return { k: 'hold', x: L.lamp.x, y: L.lamp.y, t0: 2.5, f: true };
    }
    if (st.idle > 10 && st.toys >= 1 && !st.dark && !st.dizzy) {
      var opts = [];
      var it = null;
      for (var i = 0; i < items.length; i++) if (items[i].state === 'desk' && !BK.has(items[i].type)) { it = items[i]; break; }
      if (!BK.has('tape') || !BK.has('cancel')) opts.push({ k: 'drag', x0: L.roll.x, y0: L.roll.y, x1: L.cx - L.R * 0.2, y1: L.cy + L.R * 0.1 });
      if (it) { var h = L.items[it.type]; opts.push({ k: 'drag', x0: h.x, y0: h.y, x1: L.cx + L.R * 0.15, y1: L.cy - L.R * 0.2 }); }
      if (!BK.has('dim') && pileCount() > 0) opts.push({ k: 'tap', x: L.pile.x, y: L.pile.y });
      if (!BK.has('spin')) opts.push({ k: 'spin' });
      if (!BK.has('warm') || !BK.has('yellow')) opts.push({ k: 'tap', x: L.lamp.x, y: L.lamp.y });
      if (!opts.length) return null;
      var n = Math.floor((st.idle - 10) / 5.6);
      var hh = opts[(st.hintIdx + n) % opts.length];
      hh.t0 = 10 + n * 5.6;
      return hh;
    }
    return null;
  }
  function hintActive() { return !!currentHint(); }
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
  function hintDrag(sx, sy, ex, ey, t, u) {
    var k = t < 0.18 ? 0 : t > 0.78 ? 1 : ease((t - 0.18) / 0.6);
    var al = t < 0.12 ? t / 0.12 : t > 0.86 ? (1 - t) / 0.14 : 1;
    var ang = Math.atan2(ey - sy, ex - sx);
    for (var i = 0; i < 3; i++) {
      var f = 0.25 + i * 0.22;
      var ca = Math.max(0, Math.min(1, (k * 1.4 - i * 0.25)));
      chevron(ctx, sx + (ex - sx) * f, sy + (ey - sy) * f, ang, u * 0.45, 0.65 * ca * al);
    }
    drawHand(ctx, sx + (ex - sx) * k, sy + (ey - sy) * k, u, al * 0.95, t < 0.2 ? t / 0.2 : 0);
  }
  function hintArc(t, u, fast) {
    var rr = L.R * 0.68;
    var a0 = -PI * 0.62, a1 = fast ? PI * 0.9 : -PI * 0.05;
    var k2 = t < 0.15 ? 0 : t > 0.8 ? 1 : ease((t - 0.15) / 0.65);
    if (fast) k2 = t < 0.15 ? 0 : t > 0.55 ? 1 : Math.pow((t - 0.15) / 0.4, 0.6);
    var al2 = t < 0.1 ? t / 0.1 : t > 0.88 ? (1 - t) / 0.12 : 1;
    if (st.assist > 0) { k2 = Math.min(1, st.assist); al2 = 1; }
    var aa = a0 + (a1 - a0) * k2;
    ctx.save();
    ctx.globalAlpha = 0.55 * al2;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = u * 0.16; ctx.lineCap = 'round';
    ctx.setLineDash([u * 0.02, u * 0.36]);
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = u * 0.2 * dpr;
    ctx.beginPath(); ctx.arc(st.x, st.y, rr, a0, a1 + 0.12); ctx.stroke();
    ctx.restore();
    chevron(ctx, st.x + Math.cos(a1 + 0.2) * rr, st.y + Math.sin(a1 + 0.2) * rr, a1 + 0.2 + PI / 2, u * 0.55, 0.7 * al2);
    if (fast) chevron(ctx, st.x + Math.cos(a1 - 0.25) * rr, st.y + Math.sin(a1 - 0.25) * rr, a1 - 0.25 + PI / 2, u * 0.55, 0.7 * al2);
    drawHand(ctx, st.x + Math.cos(aa) * rr, st.y + Math.sin(aa) * rr, u, al2 * 0.95, t < 0.18 && !st.assist ? t / 0.18 : 0);
  }
  function drawHint() {
    var h = currentHint();
    if (!h) return;
    var u = Math.max(26, L.R * 0.16);
    var el = st.mode === 'placed' && h.f ? st.failT : st.idle;
    if (h.k === 'intro') {
      var t = ((st.idle - 2.2) % 2.6) / 2.6;
      var sx = L.land ? W - L.hs * 0.36 : L.homeX - L.R * 0.2;
      var sy = L.land ? L.homeY : H - L.hs * 0.36;
      hintDrag(sx, sy, L.cx + (sx - L.cx) * 0.35, L.cy + (sy - L.cy) * 0.35, t, u);
    } else if (h.k === 'rotate' || h.k === 'spin') {
      var per = h.k === 'spin' ? 2.0 : 2.8;
      hintArc(((el - h.t0) % per) / per, u, h.k === 'spin');
    } else if (h.k === 'drag') {
      hintDrag(h.x0, h.y0, h.x1, h.y1, ((el - h.t0) % 2.8) / 2.8, u);
    } else if (h.k === 'tap' || h.k === 'hold') {
      var per2 = h.k === 'hold' ? 2.4 : 1.4, t2 = ((el - h.t0) % per2) / per2;
      var al = t2 < 0.1 ? t2 / 0.1 : t2 > 0.9 ? (1 - t2) / 0.1 : 1;
      var press = h.k === 'hold' ? Math.min(1, t2 / 0.8) : (t2 < 0.35 ? t2 / 0.35 : 0);
      drawHand(ctx, h.x, h.y, u, al * 0.95, h.k === 'hold' ? 0 : press);
      if (h.k === 'hold') {
        ctx.save(); ctx.globalAlpha = 0.8 * al;
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = u * 0.1; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(h.x, h.y, u * 0.55, -PI / 2, -PI / 2 + TAU * press); ctx.stroke();
        ctx.restore();
      }
    }
  }

  // ------------------------------------------------------------------
  //  描画（動的レイヤー）
  // ------------------------------------------------------------------
  function sheetCorners(x, y, rot, hs) {
    var c = Math.cos(rot), s = Math.sin(rot);
    return [[-hs, -hs], [hs, -hs], [hs, hs], [-hs, hs]].map(function (v) { return [x + v[0] * c - v[1] * s, y + v[0] * s + v[1] * c]; });
  }
  function sheetPath(x, y, rot, hs, cut) {
    var p = new Path2D(), r = hs * 0.035;
    var pts = sheetCorners(x, y, rot, hs);
    function mid(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
    if (cut && cut.f > 0.005) {
      // めくれた角: その角を切り落とした形
      var C = pts[cut.ci], Pn = pts[(cut.ci + 1) % 4], Pp = pts[(cut.ci + 3) % 4];
      var poly = [];
      for (var i = 0; i < 4; i++) {
        if (i === cut.ci) { poly.push(mid(C, Pp, cut.f)); poly.push(mid(C, Pn, cut.f)); } else poly.push(pts[i]);
      }
      p.moveTo(poly[0][0], poly[0][1]);
      for (var j = 1; j < poly.length; j++) p.lineTo(poly[j][0], poly[j][1]);
      p.closePath();
      return p;
    }
    var tt = r / (2 * hs);
    var start = mid(pts[0], pts[1], tt);
    p.moveTo(start[0], start[1]);
    for (var k = 0; k < 4; k++) {
      var a = pts[(k + 1) % 4], b = pts[(k + 2) % 4];
      var e = mid(a, pts[k], tt);
      p.lineTo(e[0], e[1]);
      p.arcTo(a[0], a[1], mid(a, b, tt)[0], mid(a, b, tt)[1], r);
    }
    p.closePath();
    return p;
  }
  function filmOnDesk(sp, x, y, rot, hs, lift) {
    ctx.save();
    ctx.clip(L.outsidePanel, 'evenodd');
    var lo = 2 + lift * L.R * 0.05;
    ctx.fillStyle = 'rgba(25,10,0,' + (0.11 + lift * 0.06).toFixed(3) + ')';
    ctx.fill(sheetPath(x + lo * 0.6, y + lo, rot, hs * (1 + 0.008 * (1 + lift * 3))));
    ctx.fillStyle = 'rgba(14,16,17,0.60)';
    ctx.fill(sp);
    ctx.restore();
  }
  function filmSheen(sp, x, y, rot, hs) {
    var gx = ctx.createLinearGradient(x - hs * 1.2, y - hs * 1.1, x + hs * 0.9, y + hs * 1.3);
    var sh = 0.105 + 0.04 * Math.sin(rot * 2);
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
  }

  function drawMainSheet() {
    var hs = L.hs * (1 + 0.012 * st.lift);
    var cut = st.dizzy ? { ci: st.dizzy.corner, f: 0.34 * st.dizzy.curl } : null;
    var sp = sheetPath(st.x, st.y, st.rot, hs, cut);
    var chi = chiOf(st.disp);
    var expo = WHITE * (st.expo + st.boost * 0.12);
    var sat = SAT + st.boost * 0.45;
    filmOnDesk(sp, st.x, st.y, st.rot, hs, st.lift);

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
    filmSheen(sp, st.x, st.y, st.rot, hs);

    // ホコリと繊維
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
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.stroke(sp);

    // めくれた角（裏側が見える）
    if (cut && cut.f > 0.005) {
      var pts = sheetCorners(st.x, st.y, st.rot, hs);
      var C = pts[cut.ci], Pn = pts[(cut.ci + 1) % 4], Pp = pts[(cut.ci + 3) % 4];
      var P1 = [C[0] + (Pp[0] - C[0]) * cut.f, C[1] + (Pp[1] - C[1]) * cut.f];
      var P2 = [C[0] + (Pn[0] - C[0]) * cut.f, C[1] + (Pn[1] - C[1]) * cut.f];
      var Cf = [P1[0] + P2[0] - C[0], P1[1] + P2[1] - C[1]];
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = L.R * 0.04 * dpr; ctx.shadowOffsetY = L.R * 0.01 * dpr;
      ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.lineTo(Cf[0], Cf[1]); ctx.closePath();
      var fg = ctx.createLinearGradient(P1[0], P1[1], Cf[0], Cf[1]);
      fg.addColorStop(0, 'rgba(70,74,80,0.92)'); fg.addColorStop(1, 'rgba(120,126,134,0.92)');
      ctx.fillStyle = fg; ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(Cf[0], Cf[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
    }
  }

  // 重ねた偏光板: 下の板とのずれの分だけ暗くなる（掛け算）
  function drawExtra(x, y, rot, lift, T) {
    var hs = L.hs * (1 + 0.012 * lift);
    var sp = sheetPath(x, y, rot, hs);
    filmOnDesk(sp, x, y, rot, hs, lift);
    ctx.save();
    ctx.clip(sp);
    ctx.clip(L.panel);
    ctx.globalCompositeOperation = 'multiply';
    // まっくらでも完全な黒にはしない（夜空くらい）
    ctx.fillStyle = 'rgb(' + Math.max(16, O.enc(T[0])) + ',' + Math.max(18, O.enc(T[1])) + ',' + Math.max(30, O.enc(T[2])) + ')';
    ctx.fillRect(L.cx - L.phw, L.cy - L.phh, 2 * L.phw, 2 * L.phh);
    ctx.restore();
    filmSheen(sp, x, y, rot, hs);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(255,255,255,0.30)';
    ctx.stroke(sp);
  }
  function drawSheets() {
    drawMainSheet();
    var Ts = extraTs(), ai = 0, prevRot = st.disp;
    for (var i = 0; i < st.extras.length; i++) {
      var e = st.extras[i], T;
      if (e.mode === 'peel') T = [0.7, 0.7, 0.7];
      else { T = Ts[ai++] || [1, 1, 1]; prevRot = e.disp; }
      drawExtra(e.x, e.y, e.rot, e.lift, T);
    }
    // まっくら: 夜空みたいに小さな星がまたたく（こわくない暗さ）
    if (st.dark) {
      ctx.save();
      ctx.translate(L.cx, L.cy);
      for (var k = 0; k < 16; k++) {
        var d = DUST.specks[k * 2];
        var a = 0.35 + 0.35 * Math.sin(st.time * 1.6 + k * 1.7);
        var s = L.R * 0.012 * (1 + (k % 3) * 0.5);
        ctx.globalAlpha = a;
        ctx.fillStyle = '#fff6d8';
        ctx.beginPath();
        var px = d[0] * L.R * 0.95, py = d[1] * L.R * 0.95;
        ctx.moveTo(px, py - s * 2); ctx.quadraticCurveTo(px, py, px + s * 2, py); ctx.quadraticCurveTo(px, py, px, py + s * 2);
        ctx.quadraticCurveTo(px, py, px - s * 2, py); ctx.quadraticCurveTo(px, py, px, py - s * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawDeskStuff() {
    var a = st.toys;
    if (a <= 0.01) return;
    // ロールの先が光って「ひっぱれる」ことを知らせる
    ctx.save();
    ctx.globalAlpha = a * (0.25 + 0.15 * Math.sin(st.time * 2.2));
    ctx.strokeStyle = '#fff6d8'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(L.roll.x, L.roll.y, L.roll.r * 1.15, 0, TAU); ctx.stroke();
    ctx.restore();
    items.forEach(function (it, i) {
      if (it.state !== 'desk' && it.state !== 'fly') return;
      var p = itemScreen(it);
      var pop = clamp((a * 1.6 - i * 0.15), 0, 1);
      if (pop <= 0) return;
      var wig = it.wig * Math.sin(st.time * 30) * 0.2;
      drawItemSprite(it.type, p.x, p.y, p.rot + wig, p.s * (0.7 + 0.3 * easeOut(pop)), pop);
    });
  }
  function drawPile() {
    var a = st.toys * (st.mode === 'placed' ? 1 : 0.3);
    if (a <= 0.01) return;
    var n = pileCount(), s = L.pile.s;
    ctx.save();
    ctx.globalAlpha = a;
    if (n <= 0) {
      ctx.strokeStyle = 'rgba(255,240,220,0.3)'; ctx.setLineDash([3, 4]); ctx.lineWidth = 1.2;
      ctx.strokeRect(L.pile.x - s, L.pile.y - s, 2 * s, 2 * s);
    }
    for (var k = 0; k < n; k++) {
      ctx.save();
      ctx.translate(L.pile.x + (k - 1) * s * 0.10, L.pile.y - (k - 1) * s * 0.10);
      ctx.rotate(-0.12 + k * 0.11);
      ctx.shadowColor = 'rgba(20,8,0,0.4)'; ctx.shadowBlur = s * 0.12 * dpr; ctx.shadowOffsetY = s * 0.05 * dpr;
      ctx.fillStyle = 'rgba(18,20,22,0.62)';
      ctx.fillRect(-s, -s, 2 * s, 2 * s);
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255,255,255,0.32)'; ctx.lineWidth = 1;
      ctx.strokeRect(-s, -s, 2 * s, 2 * s);
      ctx.fillStyle = 'rgba(240,244,250,0.08)';
      ctx.beginPath(); ctx.moveTo(-s, -s * 0.2); ctx.lineTo(-s * 0.2, -s); ctx.lineTo(s * 0.1, -s); ctx.lineTo(-s, s * 0.1); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  // 貼り絵の下に挟んだフィルム（偏光板がないときは、透明なふちだけ見える）
  function drawArtItems() {
    if (st.mode === 'placed') return;
    items.forEach(function (it) {
      if (it.state !== 'art' || !it.rec) return;
      var p = toS(it.rec.cx, it.rec.cy);
      drawItemSprite(it.type, p[0], p[1], it.rec.rot, 1, 0.45);
    });
  }
  function drawOnTop() {
    st.onTop.forEach(function (o) {
      var rec = o.rec, p = toS(rec.cx, rec.cy);
      var k = o.slip < 0 ? 0 : o.slip;
      var wob = o.slip < 0 ? Math.sin(st.time * 3.2) * 0.035 : 0;
      var al = 1 - k;
      if (rec.kind === 'tape') drawTapeShape(ctx, p[0], p[1], rec.ang + wob, rec.len * (1 - 0.04 * k), rec.wid, al);
      else drawItemSprite(rec.type, p[0], p[1], rec.rot + wob, 1 - 0.05 * k, al);
    });
  }
  function drawCarried() {
    items.forEach(function (it) {
      if (it.state !== 'carry') return;
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.translate(L.R * 0.02, L.R * 0.035);
      drawItemSprite(it.type, it.x, it.y, it.rot, it.s, 0.5);
      ctx.restore();
      drawItemSprite(it.type, it.x, it.y, it.rot, it.s * 1.02, 1);
    });
    st.flyTapes.forEach(function (ft) {
      var k = easeOut(Math.min(1, ft.t)), p = toS(ft.u, ft.v);
      var x = ft.x0 + (p[0] - ft.x0) * k, y = ft.y0 + (p[1] - ft.y0) * k - Math.sin(k * PI) * L.R * 0.25;
      drawTapeShape(ctx, x, y, ft.ang * k, TAPE_LEN * (0.4 + 0.6 * k), TAPE_WID, 1);
    });
    var c = st.carry;
    if (!c) return;
    if (c.kind === 'film') {
      drawExtra(c.x, c.y, c.rot, 1, O.sheetT(c.rot - topSheet().disp));
    } else if (c.kind === 'tape') {
      if (c.tangled) { drawTangle({ u: (c.x - L.cx) / L.R, v: (c.y - L.cy) / L.R, s: 0.22, peel: 0, seed: 7 }); return; }
      var sc = overPanel(c.x, c.y, 0) ? 1 : 0.6;
      var len = TAPE_LEN * sc, ex = c.x - Math.cos(c.ang) * len * L.R / 2, ey = c.y - Math.sin(c.ang) * len * L.R / 2;
      // ロールからのびているテープ
      if (!c.fixed) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,248,215,0.22)'; ctx.lineWidth = TAPE_WID * L.R * 0.55; ctx.lineCap = 'butt';
        ctx.beginPath(); ctx.moveTo(L.roll.x, L.roll.y); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.restore();
      }
      drawTapeShape(ctx, c.x, c.y, c.ang, len, TAPE_WID, 1);
    }
  }
  function drawLamp() {
    var lp = L.lamp, cols = [[150, 220, 255], [255, 180, 110], [255, 225, 70]];
    var c = cols[st.light] || cols[0], a = 1;
    if (st.overheat) { c = [255, 140, 60]; a = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(st.overheat.t * TAU * 0.9)); }
    var g = ctx.createRadialGradient(lp.x, lp.y, 0, lp.x, lp.y, lp.r * 1.6);
    g.addColorStop(0, 'rgba(255,255,255,' + a + ')');
    g.addColorStop(0.35, 'rgba(' + c.join(',') + ',' + (0.9 * a) + ')');
    g.addColorStop(1, 'rgba(' + c.join(',') + ',0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(lp.x, lp.y, lp.r * 1.6, 0, TAU); ctx.fill();
    if (st.toys > 0.01) {
      ctx.save();
      ctx.globalAlpha = st.toys * (0.35 + 0.2 * Math.sin(st.time * 1.8));
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(lp.x, lp.y, lp.r * 1.45, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    if (st.lampHold > 0 && st.overheat) {
      ctx.save();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(lp.x, lp.y, lp.r * 2.2, -PI / 2, -PI / 2 + TAU * Math.min(1, st.lampHold)); ctx.stroke();
      ctx.restore();
    }
  }
  function drawParticles() {
    if (!particles.length) return;
    ctx.save();
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      if (p.t < 0) continue;
      var k = p.t / p.life;
      if (p.k === 'puff') {
        ctx.globalCompositeOperation = 'source-over';
        var r = p.size * (0.6 + k * 1.2);
        ctx.globalAlpha = 1;
        ctx.fillStyle = p.col + (0.32 * (1 - k)).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
        continue;
      }
      var a = k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8;
      var s = p.size * (0.5 + 0.7 * Math.sin(Math.min(1, k) * PI));
      ctx.globalCompositeOperation = 'lighter';
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.rot + k * 0.6);
      ctx.globalAlpha = Math.max(0, a) * 0.9;
      ctx.fillStyle = p.col;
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
  function drawBook() {
    var a = Math.max(st.toys, BK.count() > 0 ? 1 : 0);
    if (a <= 0.01) return;
    if (bookDirty || !bookCanvas) renderBook();
    ctx.save();
    ctx.globalAlpha = a;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bookCanvas, bookBox.x * dpr, bookBox.y * dpr);
    ctx.restore();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var r = L.book.r;
    for (var id in badgePulse) {
      var p = badgePos(BK.RESULTS.indexOf(id)), k = badgePulse[id];
      ctx.save();
      ctx.globalAlpha = k;
      ctx.strokeStyle = '#fff6c8'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p[0], p[1], r * (1.2 + (1 - k) * 0.8), 0, TAU); ctx.stroke();
      ctx.restore();
    }
    flyBadges.forEach(function (fb) {
      var q = badgePos(fb.i), t = ease(Math.min(1, fb.t));
      var x = fb.x0 + (q[0] - fb.x0) * t, y = fb.y0 + (q[1] - fb.y0) * t - Math.sin(t * PI) * L.R * 0.3;
      var rr = r * (1 + 1.6 * Math.sin(Math.min(1, fb.t * 1.3) * PI * 0.5) * (1 - t));
      drawBadge(ctx, fb.id, x, y, rr, true);
    });
  }
  var bookBox = { x: 0, y: 0 };
  // ずかんは帯の部分だけの小さなキャンバスに描いておく（毎フレームの負荷を小さく）
  renderBook = function () {
    var r = L.book.r, n = BK.RESULTS.length;
    var x0 = L.book.x0 - r * 1.6, y0 = L.book.y0 - r * 1.6;
    var w = (n - 1) * L.book.dx + r * 3.2, h = (n - 1) * L.book.dy + r * 3.2;
    bookBox = { x: x0, y: y0 };
    if (!bookCanvas) bookCanvas = document.createElement('canvas');
    bookCanvas.width = Math.ceil(w * dpr); bookCanvas.height = Math.ceil(h * dpr);
    var g = bookCanvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, -x0 * dpr, -y0 * dpr);
    BK.RESULTS.forEach(function (id, i) {
      var p = badgePos(i);
      drawBadge(g, id, p[0], p[1], r, !!landed[id]);
    });
    bookDirty = false;
  };
  function drawGrade() {
    var gp = st.gradePop;
    if (!gp) return;
    var s = L.R * 0.085, y = L.cy - L.phh + L.R * 0.16;
    for (var i = 0; i < 3; i++) {
      var t = clamp((gp.t - i * 0.12) / 0.3, 0, 1);
      var fade = gp.t > 1.3 ? 1 - (gp.t - 1.3) / 0.4 : 1;
      if (t <= 0 || fade <= 0) continue;
      var sc = t < 1 ? easeOut(t) * (1 + 0.3 * Math.sin(t * PI)) : 1;
      var x = L.cx + (i - 1) * s * 2.6;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(x, y + (i === 1 ? -s * 0.4 : 0)); ctx.scale(sc, sc);
      ctx.beginPath();
      for (var k = 0; k < 10; k++) {
        var rr = k % 2 ? s * 0.45 : s, a = -PI / 2 + k * PI / 5;
        if (k) ctx.lineTo(rr * Math.cos(a), rr * Math.sin(a)); else ctx.moveTo(rr * Math.cos(a), rr * Math.sin(a));
      }
      ctx.closePath();
      ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = s * 0.3 * dpr;
      if (i < gp.n) { ctx.fillStyle = '#ffd34a'; ctx.fill(); }
      else { ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill(); }
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = s * 0.12; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
      ctx.restore();
    }
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawDeskStuff();
    drawPile();
    drawArtItems();
    drawSheets();
    if (st.overheat) {
      // ランプがあちちで、光が弱くなる（真っ暗にはしない）
      ctx.fillStyle = 'rgba(20,14,8,0.42)';
      ctx.fill(L.panel);
    }
    drawOnTop();
    st.tangles.forEach(drawTangle);
    drawLamp();
    drawParticles();
    drawChips();
    drawBook();
    drawGrade();
    drawCarried();
    drawHint();
  }

  // ------------------------------------------------------------------
  //  ループ
  // ------------------------------------------------------------------
  var last = 0;
  var perf = { frames: 0, drawMs: 0, worst: 0, level: 0, updMs: 0 };
  var win = { n: 0, draw: 0, gap: 0 }, drewLast = false;
  function frame(now) {
    var rawDt = last ? (now - last) / 1000 : 0.016;
    var dt = Math.min(0.05, rawDt);
    last = now;
    var tu = performance.now();
    update(dt);
    perf.updMs = performance.now() - tu;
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
    clearCarry();
    ptr = null; st.dragging = false;
    if (st.dizzy) { st.dizzy = null; }
    layout();
    drawDesk();
    rebuildArt(true);
    buildItemSprites();
    drawStatic();
    bookDirty = true;
    if (st.mode === 'intro') {
      st.x = L.homeX; st.y = L.homeY; st.rot = 0;
    } else if (st.mode === 'drag') {
      st.x = clamp(st.x, 0, W); st.y = clamp(st.y, 0, H);
    } else {
      st.x = L.cx; st.y = L.cy;
    }
    st.extras.forEach(function (e) { if (e.mode === 'peel') { e.anim = null; } else { e.x = L.cx; e.y = L.cy; } });
    st.extras = st.extras.filter(function (e) { return e.mode !== 'peel'; });
    items.forEach(function (it) { if (it.state === 'fly') { it.state = 'desk'; it.fly = null; } });
    dirty = true;
  }
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(fullRebuild, 120);
  });

  layout();
  drawDesk();
  buildChips();
  rebuildArt(false);
  buildItemSprites();
  drawStatic();
  st.x = L.homeX; st.y = L.homeY;
  requestAnimationFrame(frame);

  // 自動テスト用の窓口
  window.__f57 = {
    st: st, perf: perf, L: L, items: items, book: BK,
    art: function () { return art; },
    place: function () { st.mode = 'placed'; st.anim = null; st.x = L.cx; st.y = L.cy; st.lift = 0; st.idle = 0; onSheetPlaced(); dirty = true; },
    setRot: function (r) { var t = topSheet(); t.rot = r; t.disp = r; st.vel = 0; st.idle = 0; dirty = true; },
    reveal: function () { st.burstDone = true; st.revealedOnce = true; st.toys = 1; st.chipsShown = 1; dirty = true; },
    design: function (i) { designId = i; rebuildArt(false); drawStatic(); dirty = true; },
    tape: function (u, v, ang) { tapeLand(u, v, ang); },
    slip: function () { slipUnder(); },
    drop: function (type, u, v) { var it = items.filter(function (q) { return q.type === type; })[0]; var p = toS(u, v); it.state = 'carry'; it.x = p[0]; it.y = p[1]; it.rot = L.items[type].rot; it.s = 1; dropItem(it, p[0], p[1]); },
    film: function () { landFilm(L.pile.x, L.pile.y, newFilmRot()); },
    peel: function () { return peelTop(); },
    lamp: function () { lampTap(); },
    light: function (k) { setLight(k); },
    spin: function (v) { st.vel = v; st.idle = 0; },
    found: function () { return BK.RESULTS.filter(function (id) { return BK.has(id); }); },
    lift: function () { st.mode = 'drag'; st.liftedFromPlaced = true; dropOnTopToArt(); goHome(); }
  };
})();
