// f58 ビスマス結晶 — 台所（コンロ・ステンレス鍋・溶けたビスマスの液面・炎・針金）
'use strict';
var F58 = window.F58 || (window.F58 = {});

(function () {
  var POT = F58.POT = { Ri: 2.45, Ro: 2.57, H: 2.1, L: 1.55, stoveZ: -0.32 };

  // ---- カメラ ----
  F58.makeCam = function (pitch, yaw, scale, ox, oy) {
    var c = { pitch: pitch, yaw: yaw, scale: scale, ox: ox, oy: oy };
    F58.camUpdate(c);
    return c;
  };
  F58.camUpdate = function (c) {
    var cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
    c.fwd = [sy * cp, cy * cp, -sp];
    c.rgt = [cy, -sy, 0];
    c.upv = [sy * sp, cy * sp, cp];
    return c;
  };
  F58.proj = function (c, x, y, z) {
    return [
      c.ox + c.scale * (x * c.rgt[0] + y * c.rgt[1] + z * c.rgt[2]),
      c.oy - c.scale * (x * c.upv[0] + y * c.upv[1] + z * c.upv[2])
    ];
  };
  // 水平な円（中心 0,0,z, 半径 r）の楕円パラメータ（yaw=0 前提）
  function ell(c, r, z) {
    return { x: c.ox, y: c.oy - c.scale * z * c.upv[2], rx: r * c.scale, ry: r * c.scale * c.upv[1] };
  }
  F58.ell = ell;
  function ellPath(g, e, ccw) { g.ellipse(e.x, e.y, Math.max(0.1, e.rx), Math.max(0.1, e.ry), 0, 0, Math.PI * 2, !!ccw); }
  F58.ellPath = ellPath;

  // ---- 値ノイズ ----
  function makeNoise(seed) {
    var rnd = F58.rng(seed), N = 256, perm = new Uint8Array(512), val = new Float32Array(256);
    for (var i = 0; i < 256; i++) { perm[i] = i; val[i] = rnd(); }
    for (i = 255; i > 0; i--) { var j = (rnd() * (i + 1)) | 0, t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
    for (i = 0; i < 256; i++) perm[i + 256] = perm[i];
    function sm(t) { return t * t * (3 - 2 * t); }
    function n2(x, y, per) {
      var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
      var x0 = ((xi % per) + per) % per, y0 = ((yi % per) + per) % per, x1 = (x0 + 1) % per, y1 = (y0 + 1) % per;
      var a = val[perm[perm[x0] + y0]], b = val[perm[perm[x1] + y0]], c = val[perm[perm[x0] + y1]], d = val[perm[perm[x1] + y1]];
      var u = sm(xf), v = sm(yf);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    }
    return n2;
  }
  F58.makeNoise = makeNoise;

  // ---- 液面の酸化膜テクスチャ（虹色のうすい膜、継ぎ目なし） ----
  F58.makeFilmTexture = function (seed) {
    var S = 256;
    var cv = document.createElement('canvas'); cv.width = S; cv.height = S;
    var g = cv.getContext('2d');
    var img = g.createImageData(S, S), d = img.data;
    var n2 = makeNoise(seed), f = [0, 0, 0];
    for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
      var u = x / S, v = y / S;
      // ドメインワープで渦っぽく
      var wx = n2(u * 4, v * 4, 4) * 1.6, wy = n2(u * 4 + 7.3, v * 4 + 2.1, 4) * 1.6;
      var a = n2(u * 8 + wx * 2, v * 8 + wy * 2, 8) * 0.6 + n2(u * 16 + wx, v * 16 + wy, 16) * 0.3 + n2(u * 32, v * 32, 32) * 0.1;
      var th = 8 + a * 46;
      F58.film(th, f);
      var e = 1.25;
      var i4 = (y * S + x) * 4;
      d[i4] = F58.tm8(f[0] * e); d[i4 + 1] = F58.tm8(f[1] * e); d[i4 + 2] = F58.tm8(f[2] * e);
      var al = Math.max(0, Math.min(1, (a - 0.3) * 2.2));
      d[i4 + 3] = Math.round(al * 235);
    }
    g.putImageData(img, 0, 0);
    return cv;
  };

  // ---- 背景（台所の壁とコンロ） ----
  F58.drawKitchenBack = function (g, c, W, H) {
    var hz = F58.proj(c, 0, 9, POT.stoveZ)[1];
    var gr = g.createLinearGradient(0, 0, 0, hz);
    gr.addColorStop(0, '#121110'); gr.addColorStop(0.6, '#1c1a17'); gr.addColorStop(1, '#23201c');
    g.fillStyle = gr; g.fillRect(0, 0, W, Math.max(0, hz));
    // 壁にあたるやわらかい灯り
    var lx = c.ox - c.scale * 2.4, ly = hz - c.scale * 2.2;
    var rg = g.createRadialGradient(lx, ly, 0, lx, ly, c.scale * 6);
    rg.addColorStop(0, 'rgba(255,236,205,0.16)'); rg.addColorStop(1, 'rgba(255,236,205,0)');
    g.fillStyle = rg; g.fillRect(0, 0, W, hz);
    // 壁のタイル（うっすら）
    var tw = c.scale * 1.1, th = tw * 0.62;
    var x0 = c.ox - Math.ceil(c.ox / tw + 1) * tw;
    g.save();
    g.beginPath(); g.rect(0, 0, W, hz); g.clip();
    for (var ty = hz - th, row = 0; ty > -th; ty -= th, row++) {
      for (var tx = x0 + (row & 1) * tw * 0.5; tx < W; tx += tw) {
        var tg = g.createLinearGradient(tx, ty, tx + tw, ty + th);
        tg.addColorStop(0, 'rgba(255,245,230,0.035)'); tg.addColorStop(0.5, 'rgba(255,245,230,0.0)'); tg.addColorStop(1, 'rgba(0,0,0,0.05)');
        g.fillStyle = tg; g.fillRect(tx + 1, ty + 1, tw - 2, th - 2);
      }
      g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(0, ty - 1, W, 2);
    }
    for (ty = hz - th, row = 0; ty > -th; ty -= th, row++) {
      for (tx = x0 + (row & 1) * tw * 0.5; tx < W; tx += tw) { g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(tx - 1, ty, 2, th); }
    }
    g.restore();
    // 壁と天板のさかい（タイルの目地のような細い線）
    g.fillStyle = 'rgba(255,240,220,0.06)'; g.fillRect(0, hz - 1, W, 1);
    // 黒いガラスの天板
    var sg = g.createLinearGradient(0, hz, 0, H);
    sg.addColorStop(0, '#19191c'); sg.addColorStop(0.3, '#0e0e11'); sg.addColorStop(1, '#060607');
    g.fillStyle = sg; g.fillRect(0, hz, W, H - hz);
    // 天板に映る壁の灯り
    var rr = g.createRadialGradient(lx, hz + c.scale * 0.5, 0, lx, hz + c.scale * 0.5, c.scale * 4);
    rr.addColorStop(0, 'rgba(255,230,200,0.07)'); rr.addColorStop(1, 'rgba(255,230,200,0)');
    g.fillStyle = rr; g.fillRect(0, hz, W, H - hz);

    // 鍋の影
    var se = ell(c, POT.Ro * 1.22, POT.stoveZ);
    g.save(); g.translate(se.x, se.y); g.scale(1, se.ry / se.rx);
    var shg = g.createRadialGradient(0, 0, se.rx * 0.5, 0, 0, se.rx);
    shg.addColorStop(0, 'rgba(0,0,0,0.75)'); shg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = shg; g.beginPath(); g.arc(0, 0, se.rx, 0, 6.2832); g.fill();
    g.restore();

    // つやのある天板に映る鍋（うっすら）
    var zr = 2 * POT.stoveZ;
    var rb = ell(c, POT.Ro, zr), rt = ell(c, POT.Ro, zr - POT.H * 0.6);
    g.save();
    g.beginPath();
    g.moveTo(rb.x - rb.rx, rb.y);
    g.ellipse(rb.x, rb.y, rb.rx, rb.ry, 0, Math.PI, 0, true);
    g.lineTo(rt.x + rt.rx, rt.y);
    g.ellipse(rt.x, rt.y, rt.rx, rt.ry, 0, 0, Math.PI, false);
    g.closePath();
    var rfg = g.createLinearGradient(rb.x - rb.rx, 0, rb.x + rb.rx, 0);
    rfg.addColorStop(0, 'rgba(255,255,255,0)'); rfg.addColorStop(0.22, 'rgba(230,234,240,0.13)');
    rfg.addColorStop(0.45, 'rgba(255,255,255,0.03)'); rfg.addColorStop(0.75, 'rgba(230,234,240,0.08)'); rfg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rfg; g.fill();
    g.clip();
    var fade = g.createLinearGradient(0, rb.y, 0, rt.y + rt.ry);
    fade.addColorStop(0, 'rgba(8,8,10,0)'); fade.addColorStop(1, 'rgba(8,8,10,1)');
    g.fillStyle = fade; g.fillRect(rb.x - rb.rx - 2, rb.y - rb.ry, rb.rx * 2 + 4, rt.y - rb.y + rt.ry * 2 + rb.ry);
    g.restore();

    // 五徳（鋳鉄）
    drawGrate(g, c);

    // 鍋の内側の壁（奥）
    var top = ell(c, POT.Ri, POT.H);
    g.save();
    g.beginPath(); ellPath(g, top); g.clip();
    var iw = g.createLinearGradient(top.x - top.rx, 0, top.x + top.rx, 0);
    iw.addColorStop(0, '#5d6066'); iw.addColorStop(0.18, '#8b8f97'); iw.addColorStop(0.3, '#4b4e53');
    iw.addColorStop(0.55, '#34363a'); iw.addColorStop(0.78, '#5f6268'); iw.addColorStop(0.9, '#7b7f86'); iw.addColorStop(1, '#4a4c51');
    g.fillStyle = iw; g.fillRect(top.x - top.rx, top.y - top.ry, top.rx * 2, top.ry * 2 + c.scale * 2);
    var liq = ell(c, POT.Ri, POT.L);
    var vg = g.createLinearGradient(0, top.y - top.ry, 0, liq.y);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.45)');
    g.fillStyle = vg; g.fillRect(top.x - top.rx, top.y - top.ry, top.rx * 2, liq.y - top.y + top.ry);
    g.restore();

    // 溶けたビスマス（鏡のような液面）
    drawLiquidBase(g, c);

    // ふち（上面のリング）
    drawRim(g, c, false);
  };

  function drawGrate(g, c) {
    var z = -0.06, Rg = 3.35;
    g.lineCap = 'round';
    for (var i = 0; i < 5; i++) {
      var a = -Math.PI / 2 + i * (Math.PI * 2 / 5) + 0.3;
      var p0 = F58.proj(c, Math.cos(a) * 1.2, Math.sin(a) * 1.2, z);
      var p1 = F58.proj(c, Math.cos(a) * Rg, Math.sin(a) * Rg, z);
      var p2 = F58.proj(c, Math.cos(a) * Rg, Math.sin(a) * Rg, POT.stoveZ);
      g.strokeStyle = '#121214'; g.lineWidth = c.scale * 0.16;
      g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.stroke();
      g.strokeStyle = 'rgba(160,160,175,0.18)'; g.lineWidth = c.scale * 0.035;
      g.beginPath(); g.moveTo(p0[0], p0[1] - c.scale * 0.04); g.lineTo(p1[0], p1[1] - c.scale * 0.04); g.stroke();
    }
    var e = ell(c, Rg, POT.stoveZ + 0.02);
    g.strokeStyle = '#141416'; g.lineWidth = c.scale * 0.14;
    g.beginPath(); ellPath(g, e); g.stroke();
    g.strokeStyle = 'rgba(160,160,175,0.12)'; g.lineWidth = c.scale * 0.03;
    g.beginPath(); g.ellipse(e.x, e.y - c.scale * 0.04, e.rx, e.ry, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
  }

  function drawLiquidBase(g, c) {
    var liq = ell(c, POT.Ri, POT.L);
    var refl = ell(c, POT.Ri, 2 * POT.L - POT.H); // 液面に映った鍋のふち
    g.save();
    g.beginPath(); ellPath(g, liq); g.clip();
    // 映り込んだ鍋の内壁
    // 奥の内壁と同じ縦すじが液面の下へ続く（鏡らしさ）。ふち近くは内壁の暗い根元が映る
    var iw = g.createLinearGradient(liq.x - liq.rx, 0, liq.x + liq.rx, 0);
    iw.addColorStop(0, '#4a4d52'); iw.addColorStop(0.18, '#767a82'); iw.addColorStop(0.3, '#3c3e42');
    iw.addColorStop(0.55, '#2a2b2e'); iw.addColorStop(0.78, '#4c4e53'); iw.addColorStop(0.9, '#666970'); iw.addColorStop(1, '#3b3d41');
    g.fillStyle = iw; g.fillRect(liq.x - liq.rx, liq.y - liq.ry, liq.rx * 2, liq.ry * 2);
    var ivg = g.createLinearGradient(0, liq.y - liq.ry, 0, refl.y - refl.ry);
    ivg.addColorStop(0, 'rgba(0,0,0,0.5)'); ivg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = ivg; g.fillRect(liq.x - liq.rx, liq.y - liq.ry, liq.rx * 2, refl.y - refl.ry - liq.y + liq.ry);
    // 映り込んだ部屋（壁と灯り）
    g.beginPath(); ellPath(g, refl);
    var rg = g.createLinearGradient(0, refl.y - refl.ry, 0, refl.y + refl.ry);
    rg.addColorStop(0, '#7d8189'); rg.addColorStop(0.14, '#b3b7be'); rg.addColorStop(0.3, '#7a7e85');
    rg.addColorStop(0.52, '#45484e'); rg.addColorStop(0.78, '#2a2c30'); rg.addColorStop(1, '#1d1e21');
    g.fillStyle = rg; g.fill();
    // 映った鍋のふち（細い光）
    g.strokeStyle = 'rgba(225,228,235,0.55)'; g.lineWidth = Math.max(1, c.scale * 0.03);
    g.beginPath(); ellPath(g, refl); g.stroke();
    // 窓の映り込み（やわらかい縦長の光）
    g.save();
    g.translate(liq.x + liq.rx * 0.38, refl.y - refl.ry * 0.62);
    g.scale(1, 0.55);
    var wg = g.createRadialGradient(0, 0, 0, 0, 0, liq.rx * 0.32);
    wg.addColorStop(0, 'rgba(225,232,245,0.42)'); wg.addColorStop(0.6, 'rgba(225,232,245,0.1)'); wg.addColorStop(1, 'rgba(225,232,245,0)');
    g.fillStyle = wg; g.beginPath(); g.arc(0, 0, liq.rx * 0.32, 0, 6.2832); g.fill();
    g.restore();
    // 天井の灯りの映り込み
    g.save();
    var hx = liq.x - liq.rx * 0.18, hy = refl.y - refl.ry * 0.35;
    g.translate(hx, hy); g.scale(1, 0.42);
    var hg = g.createRadialGradient(0, 0, 0, 0, 0, liq.rx * 0.55);
    hg.addColorStop(0, 'rgba(255,252,246,1)'); hg.addColorStop(0.18, 'rgba(250,248,244,0.75)');
    hg.addColorStop(0.5, 'rgba(230,232,240,0.12)'); hg.addColorStop(1, 'rgba(230,232,240,0)');
    g.fillStyle = hg; g.beginPath(); g.arc(0, 0, liq.rx * 0.55, 0, 6.2832); g.fill();
    g.restore();
    // ふちの暗いメニスカス
    g.lineWidth = c.scale * 0.09; g.strokeStyle = 'rgba(10,10,12,0.55)';
    g.beginPath(); ellPath(g, liq); g.stroke();
    g.restore();
    // メニスカスのハイライト
    g.save();
    g.beginPath(); ellPath(g, liq); g.clip();
    g.lineWidth = Math.max(1, c.scale * 0.018); g.strokeStyle = 'rgba(235,238,245,0.35)';
    g.beginPath(); g.ellipse(liq.x, liq.y + c.scale * 0.025, liq.rx - c.scale * 0.04, liq.ry - c.scale * 0.03, 0, 0.15, Math.PI - 0.15); g.stroke();
    g.restore();
  }

  function drawRim(g, c, frontOnly) {
    var o = ell(c, POT.Ro, POT.H), i = ell(c, POT.Ri, POT.H);
    g.save();
    if (frontOnly) { g.beginPath(); g.rect(o.x - o.rx - 4, o.y, o.rx * 2 + 8, o.ry + 10); g.clip(); }
    g.beginPath(); ellPath(g, o); ellPath(g, i, true);
    var rg = g.createLinearGradient(o.x - o.rx, 0, o.x + o.rx, 0);
    rg.addColorStop(0, '#8c9096'); rg.addColorStop(0.25, '#e4e6ea'); rg.addColorStop(0.45, '#9a9ea5');
    rg.addColorStop(0.7, '#c6c9ce'); rg.addColorStop(1, '#6d7076');
    g.fillStyle = rg; g.fill();
    g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.beginPath(); ellPath(g, o); g.stroke();
    g.restore();
  }

  // 鍋の手前の外壁と取っ手
  F58.drawPotFront = function (g, c) {
    var b = ell(c, POT.Ro, 0), t = ell(c, POT.Ro, POT.H);
    // 取っ手（奥側の付け根は鍋の外壁にかくれる）
    drawHandle(g, c);
    g.save();
    g.beginPath();
    g.moveTo(b.x - b.rx, b.y);
    g.ellipse(b.x, b.y, b.rx, b.ry, 0, Math.PI, 0, true);
    g.lineTo(t.x + t.rx, t.y);
    g.ellipse(t.x, t.y, t.rx, t.ry, 0, 0, Math.PI, false);
    g.closePath();
    var gr = g.createLinearGradient(b.x - b.rx, 0, b.x + b.rx, 0);
    gr.addColorStop(0, '#2a2b2e'); gr.addColorStop(0.07, '#55585e'); gr.addColorStop(0.17, '#c9ccd2');
    gr.addColorStop(0.23, '#f2f3f5'); gr.addColorStop(0.3, '#a2a6ad'); gr.addColorStop(0.45, '#5c5f65');
    gr.addColorStop(0.6, '#7d8187'); gr.addColorStop(0.74, '#b8bcc2'); gr.addColorStop(0.83, '#7b7e84');
    gr.addColorStop(0.94, '#3a3c40'); gr.addColorStop(1, '#1f2022');
    g.fillStyle = gr; g.fill();
    g.clip();
    // 上下の陰影（ふち近くは明るく、底は暗く）
    var vg = g.createLinearGradient(0, t.y, 0, b.y + b.ry);
    vg.addColorStop(0, 'rgba(255,255,255,0.10)'); vg.addColorStop(0.5, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.5)');
    g.fillStyle = vg; g.fillRect(b.x - b.rx, t.y - 2, b.rx * 2, b.y + b.ry - t.y + 4);
    // 細いヘアライン（研磨の筋）
    g.globalAlpha = 0.05; g.strokeStyle = '#fff'; g.lineWidth = 1;
    for (var k = 0; k < 18; k++) {
      var yy = t.y + (b.y - t.y) * (k / 18) + 3;
      g.beginPath(); g.ellipse(b.x, yy, b.rx, b.ry, 0, 0.1, Math.PI - 0.1); g.stroke();
    }
    g.restore();
    // 底のまるみの光
    g.strokeStyle = 'rgba(220,224,232,0.35)'; g.lineWidth = Math.max(1, c.scale * 0.02);
    g.beginPath(); g.ellipse(b.x, b.y - c.scale * 0.05, b.rx - 1, b.ry, 0, 0.25, Math.PI - 0.25); g.stroke();
    drawRim(g, c, true);
  };

  function drawHandle(g, c) {
    var a = -0.42; // 右手前
    var ca = Math.cos(a), sa = Math.sin(a);
    var z0 = POT.H - 0.42;
    function P(d, z, side) { // d: 外へ, side: 横
      return F58.proj(c, ca * (POT.Ro + d) - sa * side, sa * (POT.Ro + d) + ca * side, z);
    }
    var len = 3.4, rise = 0.55;
    // 金属の付け根
    g.fillStyle = '#8d9197';
    var q = [P(-0.1, z0 + 0.12, -0.2), P(0.7, z0 + 0.12 + rise * 0.2, -0.13), P(0.7, z0 - 0.08 + rise * 0.2, -0.13), P(-0.1, z0 - 0.12, -0.2)];
    g.beginPath(); g.moveTo(q[0][0], q[0][1]); for (var i = 1; i < 4; i++) g.lineTo(q[i][0], q[i][1]); g.closePath(); g.fill();
    // 黒い樹脂の持ち手
    var w0 = 0.16, w1 = 0.2;
    var top = [], bot = [];
    for (var k = 0; k <= 10; k++) {
      var tt = k / 10, d = 0.55 + tt * (len - 0.55), zz = z0 + rise * (d / len);
      var w = w0 + (w1 - w0) * Math.sin(tt * Math.PI * 0.9);
      top.push(P(d, zz + w, 0)); bot.push(P(d, zz - w * 0.9, 0));
    }
    g.beginPath(); g.moveTo(top[0][0], top[0][1]);
    for (k = 1; k <= 10; k++) g.lineTo(top[k][0], top[k][1]);
    for (k = 10; k >= 0; k--) g.lineTo(bot[k][0], bot[k][1]);
    g.closePath();
    var gr = g.createLinearGradient(top[5][0], top[5][1], bot[5][0], bot[5][1]);
    gr.addColorStop(0, '#3b3c40'); gr.addColorStop(0.3, '#18181a'); gr.addColorStop(1, '#070708');
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(200,205,215,0.25)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(top[1][0], top[1][1] + 1.5); for (k = 2; k <= 9; k++) g.lineTo(top[k][0], top[k][1] + 1.5); g.stroke();
    // 吊り下げ穴
    var hp = P(len - 0.35, z0 + rise * ((len - 0.35) / len), 0);
    g.fillStyle = '#020203'; g.beginPath(); g.ellipse(hp[0], hp[1], c.scale * 0.07, c.scale * 0.05, 0, 0, 6.283); g.fill();
  }

  // ---- 炎（青いガスの炎、鍋底のまわり） ----
  // 天板への青い照り返し（鍋の手前の壁より先に描く）
  F58.drawFlameGlow = function (g, c, heat) {
    if (heat <= 0.01) return;
    g.save();
    // 鍋のシルエットの外だけ（天板の上だけ）を照らす
    var b = ell(c, POT.Ro, 0), t = ell(c, POT.Ro, POT.H);
    g.beginPath();
    g.rect(-1e4, -1e4, 3e4, 3e4);
    g.moveTo(t.x - t.rx, t.y);
    g.ellipse(t.x, t.y, t.rx, t.ry, 0, Math.PI, 0, false);
    g.lineTo(b.x + b.rx, b.y);
    g.ellipse(b.x, b.y, b.rx, b.ry, 0, 0, Math.PI, false);
    g.closePath();
    g.clip('evenodd');
    g.globalCompositeOperation = 'lighter';
    var e = ell(c, POT.Ro * 1.1, POT.stoveZ + 0.02);
    g.translate(e.x, e.y); g.scale(1, e.ry / e.rx);
    var gg = g.createRadialGradient(0, 0, e.rx * 0.7, 0, 0, e.rx * 1.3);
    gg.addColorStop(0, 'rgba(30,60,230,' + (0.3 * heat).toFixed(3) + ')'); gg.addColorStop(1, 'rgba(30,60,230,0)');
    g.fillStyle = gg; g.beginPath(); g.arc(0, 0, e.rx * 1.3, 0, 6.2832); g.fill();
    g.restore();
  };
  F58.drawFlames = function (g, c, heat, t) {
    if (heat <= 0.01) return;
    g.save();
    g.globalCompositeOperation = 'lighter';
    var N = 34;
    for (var i = 0; i < N; i++) {
      var a = -Math.PI - 0.12 + (i / (N - 1)) * (Math.PI + 0.24); // 手前半分＋左右すこし
      var ca = Math.cos(a), sa = Math.sin(a);
      var fl = 0.75 + 0.25 * Math.sin(t * 13 + i * 2.7) * Math.sin(t * 7.3 + i * 1.3);
      var h = (0.2 + 0.08 * ((i * 37) % 7) / 7) * heat * fl;
      var rb = POT.Ro + 0.03;
      var p0 = F58.proj(c, ca * rb, sa * rb, -0.05);
      var lean = 0.05 + 0.03 * Math.sin(t * 5 + i);
      var p1 = F58.proj(c, ca * (rb + lean), sa * (rb + lean), -0.05 + h);
      var w = c.scale * 0.065 * (0.6 + 0.4 * heat);
      var dx = p1[0] - p0[0], dy = p1[1] - p0[1];
      var L = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = -dy / L * w, ny = dx / L * w;
      var gr = g.createLinearGradient(p0[0], p0[1], p1[0], p1[1]);
      gr.addColorStop(0, 'rgba(120,170,255,0.0)');
      gr.addColorStop(0.15, 'rgba(120,175,255,' + (0.7 * heat).toFixed(3) + ')');
      gr.addColorStop(0.55, 'rgba(50,80,240,' + (0.4 * heat).toFixed(3) + ')');
      gr.addColorStop(1, 'rgba(90,40,220,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(p0[0] - nx, p0[1] - ny);
      g.quadraticCurveTo(p0[0] + dx * 0.55 - nx * 1.1, p0[1] + dy * 0.55 - ny * 1.1, p1[0], p1[1]);
      g.quadraticCurveTo(p0[0] + dx * 0.55 + nx * 1.1, p0[1] + dy * 0.55 + ny * 1.1, p0[0] + nx, p0[1] + ny);
      g.closePath(); g.fill();
    }
    // 鍋の底のふちの青い照り返し
    var b = ell(c, POT.Ro, 0);
    g.strokeStyle = 'rgba(70,120,255,' + (0.28 * heat).toFixed(3) + ')';
    g.lineWidth = c.scale * 0.04;
    g.beginPath(); g.ellipse(b.x, b.y - c.scale * 0.03, b.rx, b.ry, 0, 0.05, Math.PI - 0.05); g.stroke();
    g.restore();
  };

  // ---- 針金と持ち手のわっか ----
  // pts: 針金の下端(ワールド) z0 から上端 z1、x,y
  F58.drawWire = function (g, c, x, y, z0, z1, ringR, glow, ringA) {
    if (ringA === undefined) ringA = 1;
    var a = F58.proj(c, x, y, z0), b = F58.proj(c, x, y, z1);
    g.lineCap = 'round';
    g.strokeStyle = '#4a4c50'; g.lineWidth = Math.max(2, c.scale * 0.045);
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    g.strokeStyle = 'rgba(235,238,244,0.85)'; g.lineWidth = Math.max(0.8, c.scale * 0.014);
    g.beginPath(); g.moveTo(a[0] - c.scale * 0.008, a[1]); g.lineTo(b[0] - c.scale * 0.008, b[1]); g.stroke();
    // わっか（輪）
    var rr = ringR * c.scale, ry = rr * 0.92;
    var cx = b[0], cy = b[1] - ry;
    if (ringA <= 0.01) return { x: cx, y: cy, r: rr };
    g.save(); g.globalAlpha = ringA;
    if (glow > 0) {
      var gg = g.createRadialGradient(cx, cy, rr * 0.4, cx, cy, rr * 2.6);
      gg.addColorStop(0, 'rgba(255,240,200,' + (0.5 * glow).toFixed(3) + ')');
      gg.addColorStop(1, 'rgba(255,240,200,0)');
      g.fillStyle = gg; g.beginPath(); g.arc(cx, cy, rr * 2.6, 0, 6.2832); g.fill();
    }
    g.strokeStyle = '#3f4145'; g.lineWidth = Math.max(3, c.scale * 0.07);
    g.beginPath(); g.ellipse(cx, cy, rr, ry, 0, 0, 6.2832); g.stroke();
    g.strokeStyle = 'rgba(240,242,248,0.9)'; g.lineWidth = Math.max(1, c.scale * 0.02);
    g.beginPath(); g.ellipse(cx - 0.6, cy - 0.6, rr, ry, 0, Math.PI * 0.95, Math.PI * 1.7); g.stroke();
    g.strokeStyle = 'rgba(240,242,248,0.4)';
    g.beginPath(); g.ellipse(cx, cy, rr, ry, 0, Math.PI * 0.05, Math.PI * 0.4); g.stroke();
    g.restore();
    return { x: cx, y: cy, r: rr };
  };

  // ---- スタジオ背景（余韻） ----
  F58.drawStudio = function (g, W, H, cx, cy, R) {
    g.fillStyle = '#060608'; g.fillRect(0, 0, W, H);
    var rg = g.createRadialGradient(cx, cy, 0, cx, cy, R);
    rg.addColorStop(0, '#2a2c34'); rg.addColorStop(0.45, '#17181d'); rg.addColorStop(1, '#060608');
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
    // 上からの光の筋
    var lg = g.createLinearGradient(0, 0, 0, H);
    lg.addColorStop(0, 'rgba(255,248,235,0.06)'); lg.addColorStop(1, 'rgba(255,248,235,0)');
    g.fillStyle = lg;
    g.beginPath(); g.moveTo(cx - R * 0.15, 0); g.lineTo(cx + R * 0.15, 0); g.lineTo(cx + R * 0.55, H); g.lineTo(cx - R * 0.55, H); g.closePath(); g.fill();
  };

  // ---- きらめき（星形の光） ----
  F58.makeGlint = function () {
    var S = 128, cv = document.createElement('canvas'); cv.width = S; cv.height = S;
    var g = cv.getContext('2d'), h = S / 2;
    var rg = g.createRadialGradient(h, h, 0, h, h, h);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.08, 'rgba(255,250,240,0.8)');
    rg.addColorStop(0.25, 'rgba(255,240,220,0.18)'); rg.addColorStop(1, 'rgba(255,240,220,0)');
    g.fillStyle = rg; g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'lighter';
    for (var k = 0; k < 2; k++) {
      g.save(); g.translate(h, h); g.rotate(k * Math.PI / 2 + 0.3);
      var lg = g.createLinearGradient(-h, 0, h, 0);
      lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,0.9)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg; g.beginPath(); g.moveTo(-h, 0); g.lineTo(0, -2.2); g.lineTo(h, 0); g.lineTo(0, 2.2); g.closePath(); g.fill();
      g.restore();
    }
    return cv;
  };

  // ---- やり直しボタン（まるい矢印） ----
  F58.drawRestart = function (g, x, y, r, a) {
    if (a <= 0) return;
    g.save();
    g.globalAlpha = a;
    g.fillStyle = 'rgba(255,255,255,0.10)';
    g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = r * 0.12; g.lineCap = 'round';
    g.beginPath(); g.arc(x, y, r * 0.5, -Math.PI * 0.35, Math.PI * 1.25); g.stroke();
    var ang = -Math.PI * 0.35, ax = x + Math.cos(ang) * r * 0.5, ay = y + Math.sin(ang) * r * 0.5;
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.beginPath();
    g.moveTo(ax + r * 0.2, ay - r * 0.02); g.lineTo(ax - r * 0.13, ay - r * 0.2); g.lineTo(ax - r * 0.06, ay + r * 0.17);
    g.closePath(); g.fill();
    g.restore();
  };
})();
