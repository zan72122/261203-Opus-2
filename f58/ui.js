// f58 ビスマス結晶 — 道具と表示（つまみ・小皿・スプーン・こぼれた粒・固まり・図鑑アイコン・星）と、やさしい音
// すべて Canvas 2D の図形で描く（文字・外部画像なし）。
'use strict';
var F58 = window.F58 || (window.F58 = {});

(function () {
  var TAU = Math.PI * 2;
  var tf = [0, 0, 0];

  // 酸化膜の色（薄膜干渉）を CSS 色で
  function filmCol(d, a, gain) {
    F58.film(d, tf);
    var k = gain || 1.25;
    return F58.rgbStr(tf[0] * k, tf[1] * k, tf[2] * k, a);
  }
  F58.filmCol = filmCol;
  function hash(i) { var x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  F58.hash = hash;

  // ---------- コンロのつまみ ----------
  // level 0..3。上の小さな炎の印が段階を示す。つまみの線がその印を指す。
  F58.drawKnob = function (g, x, y, r, level, glow, t, turn) {
    g.save();
    if (glow > 0.01) {
      var gg = g.createRadialGradient(x, y, r * 0.6, x, y, r * 2.3);
      gg.addColorStop(0, 'rgba(255,236,190,' + (0.32 * glow).toFixed(3) + ')');
      gg.addColorStop(1, 'rgba(255,236,190,0)');
      g.fillStyle = gg; g.beginPath(); g.arc(x, y, r * 2.3, 0, TAU); g.fill();
    }
    // 台座
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.beginPath(); g.ellipse(x + r * 0.08, y + r * 0.16, r * 1.22, r * 1.16, 0, 0, TAU); g.fill();
    g.fillStyle = '#1a1b1e';
    g.beginPath(); g.arc(x, y, r * 1.2, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(200,205,215,0.18)'; g.lineWidth = Math.max(1, r * 0.04);
    g.beginPath(); g.arc(x, y, r * 1.2, Math.PI * 1.05, Math.PI * 1.75); g.stroke();
    // 段階の印（0 は小さな輪、1〜3 は大きくなる炎）
    for (var k = 0; k <= 3; k++) {
      var a = -Math.PI / 2 + k * 0.62;
      var px = x + Math.cos(a) * r * 1.62, py = y + Math.sin(a) * r * 1.62;
      if (k === 0) {
        g.strokeStyle = level === 0 ? 'rgba(235,238,245,0.85)' : 'rgba(150,155,165,0.4)';
        g.lineWidth = Math.max(1.5, r * 0.07);
        g.beginPath(); g.arc(px, py, r * 0.13, 0, TAU); g.stroke();
        continue;
      }
      var on = level >= k, fs = r * (0.13 + 0.06 * k) * (on ? 1 + 0.08 * Math.sin(t * 14 + k) : 1);
      g.save(); g.translate(px, py); g.rotate(a + Math.PI / 2);
      var fg = g.createLinearGradient(0, fs, 0, -fs * 1.6);
      if (on) { fg.addColorStop(0, 'rgba(120,180,255,0.95)'); fg.addColorStop(0.6, 'rgba(60,90,245,0.9)'); fg.addColorStop(1, 'rgba(150,90,255,0.2)'); }
      else { fg.addColorStop(0, 'rgba(90,95,105,0.55)'); fg.addColorStop(1, 'rgba(90,95,105,0.25)'); }
      g.fillStyle = fg;
      g.beginPath();
      g.moveTo(0, -fs * 1.6);
      g.quadraticCurveTo(fs * 0.95, -fs * 0.1, 0, fs);
      g.quadraticCurveTo(-fs * 0.95, -fs * 0.1, 0, -fs * 1.6);
      g.fill();
      g.restore();
    }
    // つまみ本体
    var ang = -Math.PI / 2 + (turn === undefined ? level * 0.62 : turn);
    var bg = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    bg.addColorStop(0, '#f1f2f5'); bg.addColorStop(0.45, '#b9bcc3'); bg.addColorStop(1, '#5c5f66');
    g.fillStyle = bg; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(30,30,34,0.5)'; g.lineWidth = Math.max(1, r * 0.04);
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
    // にぎり（細長い出っぱり）
    g.save(); g.translate(x, y); g.rotate(ang + Math.PI / 2);
    var hg = g.createLinearGradient(-r * 0.22, 0, r * 0.22, 0);
    hg.addColorStop(0, '#6a6d74'); hg.addColorStop(0.5, '#e9ebef'); hg.addColorStop(1, '#6a6d74');
    g.fillStyle = hg;
    g.beginPath(); g.moveTo(-r * 0.2, -r * 0.86); g.lineTo(r * 0.2, -r * 0.86); g.lineTo(r * 0.2, r * 0.86); g.lineTo(-r * 0.2, r * 0.86); g.closePath(); g.fill();
    // 向きの印（赤い点ではなく、あたたかい色の点）
    g.fillStyle = level > 0 ? '#ff8a3c' : '#3a3c42';
    g.beginPath(); g.arc(0, -r * 0.62, r * 0.1, 0, TAU); g.fill();
    g.restore();
    g.restore();
  };

  // ---------- 小皿（すくった膜を入れる） ----------
  // st: { film, crumbs, flower(0..1), jig }
  F58.drawDish = function (g, x, y, r, st, t) {
    var ry = r * 0.5;
    var jy = st.jig ? Math.sin(t * 40) * st.jig * r * 0.04 : 0;
    y += jy;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.beginPath(); g.ellipse(x + r * 0.06, y + ry * 0.35, r * 1.04, ry * 1.05, 0, 0, TAU); g.fill();
    // 外側
    var og = g.createLinearGradient(x - r, y - ry, x + r, y + ry);
    og.addColorStop(0, '#f4f2ee'); og.addColorStop(0.55, '#c9c6c0'); og.addColorStop(1, '#8e8b86');
    g.fillStyle = og; g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, TAU); g.fill();
    // 内側（くぼみ）
    var ig = g.createLinearGradient(0, y - ry * 0.8, 0, y + ry * 0.8);
    ig.addColorStop(0, '#9c9994'); ig.addColorStop(0.5, '#d7d4ce'); ig.addColorStop(1, '#efede9');
    g.fillStyle = ig; g.beginPath(); g.ellipse(x, y + ry * 0.04, r * 0.8, ry * 0.76, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = Math.max(1, r * 0.025);
    g.beginPath(); g.ellipse(x, y, r * 0.98, ry * 0.97, 0, Math.PI * 1.05, Math.PI * 1.85); g.stroke();
    // 中身
    g.beginPath(); g.ellipse(x, y + ry * 0.04, r * 0.8, ry * 0.76, 0, 0, TAU); g.clip();
    var nc = Math.min(14, Math.round(st.crumbs * 7));
    for (var i = 0; i < nc; i++) {
      var ca = hash(i + 50) * TAU, cr = Math.sqrt(hash(i + 70)) * r * 0.62;
      var cx = x + Math.cos(ca) * cr, cy = y + ry * 0.06 + Math.sin(ca) * cr * 0.5, cs = r * (0.05 + 0.05 * hash(i + 90));
      g.fillStyle = i & 1 ? '#7c7f85' : '#999ca2';
      g.fillRect(cx - cs, cy - cs * 0.6, cs * 2, cs * 1.2);
      g.strokeStyle = 'rgba(40,40,44,0.5)'; g.lineWidth = 1; g.strokeRect(cx - cs * 0.5, cy - cs * 0.3, cs, cs * 0.6);
    }
    var fl = st.flower || 0;
    var nb = Math.min(10, Math.ceil(st.film * 2.2));
    var pileK = 1 - fl;
    if (pileK > 0.02) {
      for (var b = 0; b < nb; b++) {
        var ba = hash(b + 3) * TAU, br = Math.sqrt(hash(b + 9)) * r * 0.45 * pileK;
        var bx = x + Math.cos(ba) * br, by = y + ry * 0.05 + Math.sin(ba) * br * 0.5;
        var bs = r * (0.16 + 0.1 * hash(b + 17)) * Math.min(1, 0.5 + st.film * 0.25) * (0.4 + 0.6 * pileK);
        crinkle(g, bx, by, bs, bs * 0.6, 20 + hash(b + 23) * 32, b, t);
      }
    }
    if (fl > 0.01) F58.drawFlower(g, x, y - ry * 0.12, r * 0.42 * fl, t, 0, 1);
    g.restore();
  };
  // くしゃっとした虹色の膜のかけら
  function crinkle(g, x, y, rx, ry, d0, seed, t) {
    var n = 9;
    g.beginPath();
    for (var i = 0; i <= n; i++) {
      var a = i / n * TAU, k = 0.7 + 0.45 * hash(seed * 13 + i);
      var px = x + Math.cos(a) * rx * k, py = y + Math.sin(a) * ry * k;
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.closePath();
    var lg = g.createLinearGradient(x - rx, y - ry, x + rx, y + ry);
    lg.addColorStop(0, filmCol(d0, 0.95)); lg.addColorStop(0.5, filmCol(d0 + 14, 0.95)); lg.addColorStop(1, filmCol(d0 + 28, 0.95));
    g.fillStyle = lg; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1; g.stroke();
  }
  F58.crinkle = crinkle;

  // ---------- 膜の花（くしゃくしゃの虹色の膜を丸めたもの） ----------
  F58.drawFlower = function (g, x, y, r, t, burst, alpha) {
    if (r <= 0.5) return;
    g.save();
    g.globalAlpha = alpha === undefined ? 1 : alpha;
    var rings = [[9, 1.0, 0], [7, 0.72, 0.4], [5, 0.46, 0.9], [4, 0.24, 1.3]];
    for (var q = 0; q < rings.length; q++) {
      var n = rings[q][0], rr = r * rings[q][1] * (1 + (burst || 0) * (1.6 - q * 0.3)), off = rings[q][2] + t * 0.15 * (q & 1 ? -1 : 1);
      for (var i = 0; i < n; i++) {
        var a = off + i / n * TAU;
        var px = x + Math.cos(a) * rr * 0.55, py = y + Math.sin(a) * rr * 0.55 * 0.8;
        var d = 30 + ((i * 37 + q * 53) % 90) + q * 20;
        g.save(); g.translate(px, py); g.rotate(a);
        var pg = g.createRadialGradient(0, 0, 0, 0, 0, rr * 0.55);
        pg.addColorStop(0, filmCol(d + 40, 0.98)); pg.addColorStop(0.7, filmCol(d, 0.95)); pg.addColorStop(1, filmCol(d - 15, 0.7));
        g.fillStyle = pg;
        g.beginPath(); g.ellipse(0, 0, rr * 0.55, rr * 0.34, 0, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 1;
        g.beginPath(); g.ellipse(0, 0, rr * 0.55, rr * 0.34, 0, -1.2, 1.2); g.stroke();
        g.restore();
      }
    }
    g.restore();
  };

  // ---------- スプーン（上から見たおたま） ----------
  F58.drawSpoon = function (g, x, y, r, ang, load, crumbs, t) {
    g.save();
    // 柄
    var hx = Math.cos(ang), hy = Math.sin(ang);
    var L = r * 3.4, w = r * 0.2;
    var x1 = x + hx * r * 0.85, y1 = y + hy * r * 0.85 * 0.62;
    var x2 = x + hx * L, y2 = y + hy * L;
    var hg = g.createLinearGradient(x1 - hy * w, y1 + hx * w, x1 + hy * w, y1 - hx * w);
    hg.addColorStop(0, '#5a5d63'); hg.addColorStop(0.5, '#eef0f3'); hg.addColorStop(1, '#6b6e75');
    g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = w * 2.4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x1 + 3, y1 + 5); g.lineTo(x2 + 3, y2 + 5); g.stroke();
    g.strokeStyle = hg; g.lineWidth = w * 2;
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    // 先の丸い穴
    g.fillStyle = 'rgba(20,20,24,0.8)'; g.beginPath(); g.arc(x2 - hx * w * 1.2, y2 - hy * w * 1.2, w * 0.45, 0, TAU); g.fill();
    // おわん
    var ry = r * 0.66;
    var bg = g.createRadialGradient(x - r * 0.3, y - ry * 0.4, r * 0.1, x, y, r * 1.05);
    bg.addColorStop(0, '#fbfcfd'); bg.addColorStop(0.5, '#b4b8bf'); bg.addColorStop(1, '#575a61');
    g.fillStyle = bg; g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, TAU); g.fill();
    var ig = g.createLinearGradient(0, y - ry, 0, y + ry);
    ig.addColorStop(0, '#5d6067'); ig.addColorStop(0.6, '#a7abb2'); ig.addColorStop(1, '#e6e8ec');
    g.fillStyle = ig; g.beginPath(); g.ellipse(x, y + ry * 0.05, r * 0.82, ry * 0.8, 0, 0, TAU); g.fill();
    // 中身：膜（虹色）と固まりのかけら（灰色）
    if (load > 0.01 || crumbs > 0.01) {
      g.save(); g.beginPath(); g.ellipse(x, y + ry * 0.05, r * 0.82, ry * 0.8, 0, 0, TAU); g.clip();
      var nb = Math.min(6, Math.ceil(load * 3));
      for (var b = 0; b < nb; b++) {
        var ba = hash(b + 40) * TAU, br = hash(b + 41) * r * 0.35;
        crinkle(g, x + Math.cos(ba) * br, y + Math.sin(ba) * br * 0.6, r * 0.32, r * 0.2, 25 + b * 17, b + 7, t);
      }
      var nc = Math.min(8, Math.ceil(crumbs * 6));
      for (var c = 0; c < nc; c++) {
        var ca = hash(c + 60) * TAU, cr = hash(c + 61) * r * 0.5, cs = r * 0.09;
        g.fillStyle = '#8a8d93'; g.fillRect(x + Math.cos(ca) * cr - cs, y + Math.sin(ca) * cr * 0.6 - cs * 0.6, cs * 2, cs * 1.2);
      }
      g.restore();
    }
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = Math.max(1, r * 0.04);
    g.beginPath(); g.ellipse(x, y, r * 0.97, ry * 0.95, 0, Math.PI * 1.1, Math.PI * 1.8); g.stroke();
    g.restore();
  };

  // ---------- こぼれて固まった銀の粒 ----------
  F58.drawPuddle = function (g, x, y, rx, ry, tw) {
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.beginPath(); g.ellipse(x + rx * 0.1, y + ry * 0.3, rx * 1.05, ry * 1.05, 0, 0, TAU); g.fill();
    var pg = g.createRadialGradient(x - rx * 0.35, y - ry * 0.45, rx * 0.05, x, y, rx);
    pg.addColorStop(0, '#ffffff'); pg.addColorStop(0.35, '#c9ccd3'); pg.addColorStop(0.8, '#80848c'); pg.addColorStop(1, '#5a5d64');
    g.fillStyle = pg;
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill();
    // ほんのり虹色のふち（固まるときの酸化）
    g.strokeStyle = filmCol(60, 0.55); g.lineWidth = Math.max(1, rx * 0.12);
    g.beginPath(); g.ellipse(x, y, rx * 0.9, ry * 0.88, 0, 0.2, Math.PI - 0.2); g.stroke();
    if (tw > 0.01) {
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = tw;
      g.fillStyle = 'rgba(255,255,255,0.9)';
      var s = rx * 0.9;
      g.beginPath(); g.moveTo(x - rx * 0.3, y - ry * 0.4 - s); g.lineTo(x - rx * 0.3 + s * 0.12, y - ry * 0.4); g.lineTo(x - rx * 0.3, y - ry * 0.4 + s);
      g.lineTo(x - rx * 0.3 - s * 0.12, y - ry * 0.4); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(x - rx * 0.3 - s, y - ry * 0.4); g.lineTo(x - rx * 0.3, y - ry * 0.4 - s * 0.12); g.lineTo(x - rx * 0.3 + s, y - ry * 0.4);
      g.lineTo(x - rx * 0.3, y - ry * 0.4 + s * 0.12); g.closePath(); g.fill();
    }
    g.restore();
  };
  // 飛んでいる・流れている銀のしずく
  F58.drawDrop = function (g, x, y, r, stretch) {
    stretch = stretch || 1;
    g.fillStyle = '#a3a7ae';
    g.beginPath(); g.ellipse(x, y, r, r * stretch, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.beginPath(); g.arc(x - r * 0.3, y - r * 0.35 * stretch, r * 0.35, 0, TAU); g.fill();
  };

  // ---------- 固まり（縁から伸びる、四角い小さな結晶の集まり） ----------
  F58.makeCrustTex = function (tw, th) {
    var c = document.createElement('canvas');
    var W = Math.max(32, Math.min(512, Math.round(tw))), H = Math.max(16, Math.min(512, Math.round(th)));
    c.width = W; c.height = H;
    var g = c.getContext('2d');
    // つやの消えた灰色の地：ゆるいまだら（固まりはじめのビスマス）
    var img = g.createImageData(W, H), d = img.data, n2 = F58.makeNoise(53);
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var u = x / W, v = y / H;
      var a = n2(u * 4, v * 4, 4) * 0.55 + n2(u * 9 + 5, v * 9, 9) * 0.3 + n2(u * 22, v * 22 + 7, 22) * 0.15;
      var gv = 104 + a * 34;
      var i4 = (y * W + x) * 4;
      d[i4] = gv; d[i4 + 1] = gv + 2; d[i4 + 2] = gv + 6; d[i4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // ところどころ、ごく浅い四角い段（数は少なく、うすく）
    var rnd = F58.rng(77), sy = H / W;
    for (var i = 0; i < 9; i++) {
      var s = W * (0.05 + rnd() * 0.07), x0 = rnd() * W, y0 = rnd() * H;
      var tint = rnd() < 0.35 ? filmCol(60 + rnd() * 120, 0.1, 1.0) : null;
      for (var ox = -1; ox <= 1; ox++) for (var oy = -1; oy <= 1; oy++) {
        var px = x0 + ox * W, py = y0 + oy * H;
        if (px + s < 0 || px - s > W || py + s * sy < 0 || py - s * sy > H) continue;
        g.strokeStyle = 'rgba(40,40,46,0.13)'; g.lineWidth = 1;
        g.strokeRect(px - s * 0.6, py - s * 0.6 * sy, s * 1.2, s * 1.2 * sy);
        g.strokeStyle = 'rgba(255,255,255,0.07)';
        g.strokeRect(px - s * 0.3, py - s * 0.3 * sy, s * 0.6, s * 0.6 * sy);
        if (tint) { g.fillStyle = tint; g.fillRect(px - s * 0.6, py - s * 0.6 * sy, s * 1.2, s * 1.2 * sy); }
      }
    }
    return c;
  };
  // 厚くなった膜（灰色のしわしわ）
  F58.makeDrossTex = function () {
    var S = 160;
    var c = document.createElement('canvas'); c.width = S; c.height = S;
    var g = c.getContext('2d');
    var img = g.createImageData(S, S), d = img.data;
    var n2 = F58.makeNoise(31);
    for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
      var u = x / S, v = y / S;
      var a = n2(u * 6, v * 6, 6) * 0.6 + n2(u * 12 + 3, v * 12, 12) * 0.4;
      var rid = 1 - Math.abs(2 * a - 1);
      var gv = 95 + rid * rid * 95;
      var i4 = (y * S + x) * 4;
      d[i4] = gv + 4; d[i4 + 1] = gv; d[i4 + 2] = gv - 6;
      d[i4 + 3] = 150 + rid * 90;
    }
    g.putImageData(img, 0, 0);
    return c;
  };

  // ---------- かたまりの板（結晶にくっついた固まり） ----------
  // pts: 画面座標の多角形 [x0,y0,x1,y1,...]
  F58.drawPlate = function (g, pts, pat, cracks, cx, cy, light) {
    var n = pts.length / 2;
    g.save();
    // 厚み（下に少し）
    g.beginPath();
    for (var i = 0; i < n; i++) { var x = pts[i * 2], y = pts[i * 2 + 1] + 5; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
    g.closePath(); g.fillStyle = '#3e4045'; g.fill();
    g.beginPath();
    for (i = 0; i < n; i++) { x = pts[i * 2]; y = pts[i * 2 + 1]; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
    g.closePath();
    g.fillStyle = pat || '#7d8086'; g.fill();
    g.fillStyle = 'rgba(255,250,240,' + (0.06 + 0.12 * (light || 0)).toFixed(3) + ')'; g.fill();
    g.strokeStyle = 'rgba(230,232,238,0.45)'; g.lineWidth = 1.2; g.stroke();
    if (cracks > 0) {
      g.strokeStyle = 'rgba(20,20,24,0.8)'; g.lineWidth = 1.6; g.lineCap = 'round';
      for (var k = 0; k < cracks * 2; k++) {
        var j = (k * 5 + 2) % n;
        var ex = pts[j * 2], ey = pts[j * 2 + 1];
        g.beginPath(); g.moveTo(cx + (ex - cx) * 0.25, cy + (ey - cy) * 0.25);
        g.lineTo(cx + (ex - cx) * 0.6 + (hash(k) - 0.5) * 8, cy + (ey - cy) * 0.6 + (hash(k + 5) - 0.5) * 6);
        g.lineTo(ex, ey); g.stroke();
      }
    }
    g.restore();
  };

  // ---------- 星（できばえ） ----------
  F58.drawStar = function (g, x, y, r, fill, glow) {
    g.save();
    g.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = -Math.PI / 2 + i * Math.PI / 5, rr = i & 1 ? r * 0.45 : r;
      var px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.closePath();
    if (fill > 0) {
      if (glow > 0) { g.shadowColor = 'rgba(255,220,120,' + (0.8 * glow).toFixed(3) + ')'; g.shadowBlur = r * 0.9; }
      var sg = g.createLinearGradient(x, y - r, x, y + r);
      sg.addColorStop(0, 'rgba(255,240,170,' + fill.toFixed(3) + ')'); sg.addColorStop(1, 'rgba(240,170,60,' + fill.toFixed(3) + ')');
      g.fillStyle = sg; g.fill();
      g.shadowBlur = 0;
    }
    g.strokeStyle = 'rgba(255,240,200,' + (0.35 + 0.4 * fill).toFixed(3) + ')'; g.lineWidth = Math.max(1.2, r * 0.09); g.lineJoin = 'round';
    g.stroke();
    g.restore();
  };

  // ---------- ボタン ----------
  // 鍋にもどす（小さな鍋と下向きの矢印）
  F58.drawPotBtn = function (g, x, y, r, a) {
    if (a <= 0) return;
    g.save(); g.globalAlpha = a;
    g.fillStyle = 'rgba(255,255,255,0.10)'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    var pw = r * 0.55, ph = r * 0.38, py = y + r * 0.12;
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.beginPath(); g.moveTo(x - pw, py - ph * 0.3); g.lineTo(x + pw, py - ph * 0.3); g.lineTo(x + pw * 0.85, py + ph); g.lineTo(x - pw * 0.85, py + ph); g.closePath(); g.fill();
    g.fillStyle = 'rgba(160,165,175,0.9)';
    g.beginPath(); g.ellipse(x, py - ph * 0.3, pw, ph * 0.28, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = r * 0.1; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y - r * 0.72); g.lineTo(x, y - r * 0.3); g.stroke();
    g.beginPath(); g.moveTo(x - r * 0.15, y - r * 0.45); g.lineTo(x, y - r * 0.28); g.lineTo(x + r * 0.15, y - r * 0.45); g.stroke();
    g.restore();
  };

  // ---------- 図鑑アイコン（見つけた結果の種類） ----------
  // 小さな「ホッパー」（入れ子の四角）
  function hop(g, x, y, s, d, cloud) {
    var c0 = filmCol(d, 1), c1 = filmCol(d + 40, 1);
    if (cloud) { c0 = 'rgb(150,150,148)'; c1 = 'rgb(118,118,116)'; }
    g.fillStyle = c0; g.fillRect(x - s, y - s, s * 2, s * 2);
    g.strokeStyle = c1; g.lineWidth = Math.max(1, s * 0.22);
    g.strokeRect(x - s * 0.55, y - s * 0.55, s * 1.1, s * 1.1);
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
    g.strokeRect(x - s * 0.2, y - s * 0.2, s * 0.4, s * 0.4);
  }
  F58.KIND_LIST = ['big', 'mid', 'small', 'cloudy', 'lump', 'melted', 'wide', 'spiral', 'cluster', 'stripes', 'deep', 'flower', 'heat', 'chip', 'puddle', 'polish', 'redip'];
  F58.drawKind = function (g, kind, x, y, s, on, t) {
    g.save();
    g.fillStyle = on ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.04)';
    g.beginPath(); g.arc(x, y, s * 1.15, 0, TAU); g.fill();
    if (!on) {
      g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 1.2;
      g.beginPath(); g.arc(x, y, s * 1.15, 0, TAU); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.beginPath(); g.arc(x, y, s * 0.16, 0, TAU); g.fill();
      g.restore(); return;
    }
    var u = s * 0.5;
    switch (kind) {
      case 'big': hop(g, x, y + u * 0.1, u * 1.25, 150); smallStar(g, x + u * 1.2, y - u * 1.2, u * 0.5); break;
      case 'small': hop(g, x, y + u * 0.6, u * 0.45, 140); break;
      case 'mid': hop(g, x, y + u * 0.3, u * 0.8, 175); break;
      case 'cloudy': hop(g, x, y + u * 0.2, u * 1.0, 150, true);
        g.fillStyle = 'rgba(230,230,235,0.75)'; g.beginPath(); g.arc(x - u * 0.5, y - u * 0.9, u * 0.45, 0, TAU); g.arc(x + u * 0.1, y - u * 1.1, u * 0.55, 0, TAU); g.arc(x + u * 0.7, y - u * 0.85, u * 0.4, 0, TAU); g.fill(); break;
      case 'lump':
        g.fillStyle = '#7f8288'; g.beginPath(); g.ellipse(x, y + u * 0.6, u * 1.6, u * 0.55, 0, 0, TAU); g.fill();
        hop(g, x, y - u * 0.2, u * 0.75, 160); break;
      case 'melted':
        g.strokeStyle = '#9da1a8'; g.lineWidth = Math.max(1.5, u * 0.18);
        g.beginPath(); g.moveTo(x, y - u * 1.6); g.lineTo(x, y + u * 0.1); g.stroke();
        F58.drawDrop(g, x, y + u * 0.6, u * 0.5, 1.3); break;
      case 'wide': hop(g, x - u * 1.1, y, u * 0.5, 120); hop(g, x, y, u * 0.55, 160); hop(g, x + u * 1.1, y, u * 0.5, 200); break;
      case 'spiral':
        for (var i = 0; i < 6; i++) { var a = i * 1.05 + (t || 0) * 0.5; hop(g, x + Math.cos(a) * u * (0.4 + i * 0.16), y + Math.sin(a) * u * (0.4 + i * 0.16), u * 0.28, 110 + i * 25); }
        break;
      case 'cluster':
        for (var j = 0; j < 9; j++) hop(g, x + (hash(j + 1) - 0.5) * u * 2.4, y + (hash(j + 11) - 0.5) * u * 2.2, u * 0.22, 40 + j * 22);
        break;
      case 'stripes':
        var cs = [130, 175, 40, 215];
        for (var k = 0; k < 4; k++) { g.fillStyle = filmCol(cs[k], 1); g.fillRect(x - u, y - u + k * u * 0.5, u * 2, u * 0.5); }
        g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 1; g.strokeRect(x - u, y - u, u * 2, u * 2); break;
      case 'deep': hop(g, x, y, u * 1.1, 245); break;
      case 'flower': F58.drawFlower(g, x, y, u * 1.3, t || 0, 0, 1); break;
      case 'heat': hop(g, x, y - u * 0.3, u * 0.8, 200);
        g.fillStyle = 'rgba(255,150,60,0.9)'; g.beginPath(); g.moveTo(x, y + u * 0.3); g.quadraticCurveTo(x + u * 0.6, y + u * 0.9, x, y + u * 1.4); g.quadraticCurveTo(x - u * 0.6, y + u * 0.9, x, y + u * 0.3); g.fill(); break;
      case 'chip': hop(g, x - u * 0.3, y - u * 0.2, u * 0.85, 150); hop(g, x + u * 0.95, y + u * 1.0, u * 0.3, 190); break;
      case 'puddle': F58.drawPuddle(g, x - u * 0.5, y + u * 0.5, u * 0.7, u * 0.35, 0); F58.drawPuddle(g, x + u * 0.7, y + u * 0.2, u * 0.45, u * 0.22, 0); F58.drawDrop(g, x + u * 0.1, y - u * 0.8, u * 0.28, 1.2); break;
      case 'polish': hop(g, x, y, u * 1.0, 165); smallStar(g, x + u * 0.6, y - u * 0.6, u * 0.6); break;
      case 'redip':
        hop(g, x, y - u * 0.5, u * 0.8, 230);
        g.strokeStyle = '#c3c6cc'; g.lineWidth = Math.max(1.2, u * 0.14);
        g.beginPath(); g.moveTo(x - u * 1.3, y + u * 0.6); g.quadraticCurveTo(x - u * 0.65, y + u * 0.3, x, y + u * 0.6); g.quadraticCurveTo(x + u * 0.65, y + u * 0.9, x + u * 1.3, y + u * 0.6); g.stroke(); break;
    }
    g.restore();
  };
  function smallStar(g, x, y, r) {
    g.fillStyle = 'rgba(255,240,190,0.95)';
    g.beginPath();
    for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4, rr = i & 1 ? r * 0.3 : r; if (i === 0) g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    g.closePath(); g.fill();
  }
  F58.smallStar = smallStar;

  // ---------- やさしい音（WebAudio。最初のタッチで有効に） ----------
  var AC = null, master = null, noiseBuf = null;
  F58.audioInit = function () {
    if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      AC = new Ctx();
      master = AC.createGain(); master.gain.value = 0.5; master.connect(AC.destination);
      noiseBuf = AC.createBuffer(1, AC.sampleRate * 0.6, AC.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { AC = null; }
  };
  function tone(f0, f1, dur, type, vol, delay) {
    if (!AC) return;
    var t0 = AC.currentTime + (delay || 0);
    var o = AC.createOscillator(), gn = AC.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t0);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    gn.gain.setValueAtTime(0.0001, t0);
    gn.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(gn); gn.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(dur, vol, freq, q, delay, type) {
    if (!AC) return;
    var t0 = AC.currentTime + (delay || 0);
    var s = AC.createBufferSource(); s.buffer = noiseBuf;
    var f = AC.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q || 1;
    var gn = AC.createGain();
    gn.gain.setValueAtTime(0.0001, t0);
    gn.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(gn); gn.connect(master);
    s.start(t0); s.stop(t0 + dur + 0.02);
  }
  var last = {};
  F58.sfx = function (name, k) {
    if (!AC) return;
    var now = AC.currentTime;
    if (last[name] && now - last[name] < 0.05) return;
    last[name] = now;
    k = k || 0;
    switch (name) {
      case 'plop': tone(520 + k * 80, 180, 0.16, 'sine', 0.16); break;
      case 'drip': tone(900 + Math.random() * 300, 500, 0.08, 'sine', 0.05); break;
      case 'click': tone(1400, 1100, 0.04, 'triangle', 0.06); break;
      case 'fireOn': noise(0.45, 0.08, 500, 0.7, 0, 'lowpass'); break;
      case 'fireOff': noise(0.25, 0.05, 300, 0.7, 0, 'lowpass'); break;
      case 'skim': noise(0.18, 0.04, 1800, 2); break;
      case 'tink': tone(1760 + k * 220, 1760 + k * 220, 0.45, 'sine', 0.06); tone(2637 + k * 220, 2637 + k * 220, 0.3, 'sine', 0.025); break;
      case 'crack': noise(0.07, 0.12, 2400, 3); noise(0.06, 0.08, 1800, 3, 0.07); break;
      case 'pop': tone(300, 700, 0.07, 'sine', 0.06); break;
      case 'bloom': [523, 659, 784, 1047].forEach(function (f, i) { tone(f, f, 0.7, 'sine', 0.05, i * 0.09); }); break;
      case 'great': [523, 659, 784, 1047, 1319, 1568].forEach(function (f, i) { tone(f, f, 0.9, 'triangle', 0.045, i * 0.08); }); break;
      case 'meh': tone(392, 330, 0.35, 'sine', 0.05); break;
      case 'new': tone(1319, 1319, 0.3, 'sine', 0.05); tone(1760, 1760, 0.4, 'sine', 0.05, 0.1); break;
      case 'sizzle': noise(0.3, 0.025, 4000, 1); break;
      case 'polish': noise(0.08, 0.03, 3200, 4); break;
      case 'stretch': tone(150, 120, 0.2, 'triangle', 0.04); break;
      case 'swish': noise(0.3, 0.05, 900, 0.8); break;
    }
  };
})();
