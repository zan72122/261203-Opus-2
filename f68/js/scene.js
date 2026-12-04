/* f68 枯山水の砂紋 — 縁側・雨落ち・縁石、木の熊手、もみじの葉 */
'use strict';
(function () {
  var F = window.F68, U = F.U;

  // ---------- 手前の帯：縁石・雨落ちの黒石・縁側 ----------
  F.buildBand = function (L) {
    var k = L.k, W = L.W, bh = L.bandH;
    var w = Math.round(W * k), h = Math.round(bh * k) + 2;
    var cv = U.makeCanvas(w, h), ctx = cv.getContext('2d');
    var curbH = bh * 0.13, pebH = bh * 0.3, engY = curbH + pebH, engH = bh - engY;
    var img = ctx.createImageData(w, h), d = img.data;
    var x, y, i;
    // 縁側の板（木目）と縁框、縁石は画素で
    var plankN = 3, frameH = engH * 0.26;
    var curbLen = curbH * 7.5;
    for (y = 0; y < h; y++) {
      var cy = y / k;
      for (x = 0; x < w; x++) {
        var cx = x / k;
        i = (y * w + x) * 4;
        var r, g, b;
        if (cy < curbH) {
          // 花崗岩の縁石
          var seg = Math.floor((cx + 13) / curbLen), sx = (cx + 13) - seg * curbLen;
          var sd = seg * 31 + 7;
          var sp = U.hash(x, y, 51), mott = 0.9 + 0.2 * U.vnoise(cx / 3, cy / 3, sd);
          var base = 168 + (U.hash(seg, 0, 52) - 0.5) * 18;
          r = base; g = base - 3; b = base - 9;
          if (sp < 0.08) { r *= 0.55; g *= 0.55; b *= 0.57; } else if (sp > 0.94) { r *= 1.12; g *= 1.12; b *= 1.1; }
          r *= mott; g *= mott; b *= mott;
          var top = U.smooth(curbH * 0.22, 0, cy) * 0.2;
          var bot = U.smooth(curbH * 0.7, curbH, cy) * 0.35;
          var jt = (sx < 1.2 || sx > curbLen - 0.6) ? 0.45 : 1;
          var m = (1 + top - bot) * jt;
          r *= m; g *= m; b *= m;
        } else if (cy < engY) {
          // 雨落ち（あとで黒石を描く）の下地
          var n0 = U.vnoise(cx / 2, cy / 2, 53);
          r = 34 + n0 * 12; g = 33 + n0 * 12; b = 32 + n0 * 11;
          var sh = U.smooth(curbH + pebH * 0.25, curbH, cy) * 0.35;
          r *= 1 - sh; g *= 1 - sh; b *= 1 - sh;
        } else {
          var ey = cy - engY;
          var gr, plank, seam = 1;
          if (ey < frameH) {
            // 縁框：丸みのある角
            var t = ey / frameH;
            gr = U.vnoise(cx / 90, ey * 1.3, 54) * 6 + U.vnoise(cx / 14, ey * 4, 55) * 1.5;
            var wave = 0.5 + 0.5 * Math.sin(gr * 2.2 + ey * 0.9);
            r = 132 + wave * 22; g = 95 + wave * 17; b = 60 + wave * 11;
            var bev = 1 + 0.35 * Math.exp(-Math.pow((t - 0.18) / 0.12, 2)) - 0.35 * U.smooth(0.75, 1, t);
            bev *= 0.75 + 0.25 * U.smooth(0, 0.12, t);
            r *= bev; g *= bev; b *= bev;
          } else {
            var py2 = ey - frameH, ph = (engH - frameH) / plankN;
            plank = Math.floor(py2 / ph);
            var inP = py2 - plank * ph;
            var ps = plank * 17 + 3;
            gr = U.vnoise(cx / 70 + ps, inP * 0.9, 56) * 7 + U.vnoise(cx / 9, inP * 3, 57) * 1.2;
            var wv = 0.5 + 0.5 * Math.sin(gr * 2.6 + inP * 0.7);
            var tint = (U.hash(plank, 1, 58) - 0.5) * 14;
            r = 118 + tint + wv * 22; g = 84 + tint * 0.8 + wv * 16; b = 54 + tint * 0.6 + wv * 10;
            if (inP < 0.9 || inP > ph - 0.7) seam = 0.35;
            // 磨かれたつや
            var gl = 1 + 0.12 * U.smooth(0.2, 0.5, inP / ph) * U.smooth(0.9, 0.5, inP / ph);
            r *= seam * gl; g *= seam * gl; b *= seam * gl;
          }
        }
        d[i] = U.clamp(r, 0, 255); d[i + 1] = U.clamp(g, 0, 255); d[i + 2] = U.clamp(b, 0, 255); d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // 雨落ちの黒い玉石
    ctx.save(); ctx.scale(k, k);
    var rnd = U.rng(77);
    var pr = pebH * 0.2;
    var cols = Math.ceil(W / (pr * 1.5));
    for (var row = 0; row < 3; row++) {
      for (var cI = 0; cI <= cols; cI++) {
        var px = cI * pr * 1.55 + (row % 2) * pr * 0.7 + (rnd() - 0.5) * pr * 0.5;
        var py = curbH + pebH * (0.2 + row * 0.31) + (rnd() - 0.5) * pr * 0.45;
        var rx = pr * (0.65 + rnd() * 0.45), ry = rx * (0.7 + rnd() * 0.25), rot = rnd() * Math.PI;
        var lum = 38 + rnd() * 34, warm = rnd() < 0.15 ? 12 : 0;
        ctx.save(); ctx.translate(px, py); ctx.rotate(rot);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath(); ctx.ellipse(rx * 0.12, ry * 0.18, rx * 1.02, ry * 1.02, 0, 0, Math.PI * 2); ctx.fill();
        var gg = ctx.createRadialGradient(-rx * 0.35, -ry * 0.4, rx * 0.05, 0, 0, rx);
        gg.addColorStop(0, 'rgb(' + (lum + 70 + warm) + ',' + (lum + 68) + ',' + (lum + 66) + ')');
        gg.addColorStop(0.35, 'rgb(' + (lum + warm) + ',' + lum + ',' + (lum + 2) + ')');
        gg.addColorStop(1, 'rgb(' + ((lum * 0.45) | 0) + ',' + ((lum * 0.45) | 0) + ',' + ((lum * 0.47) | 0) + ')');
        ctx.fillStyle = gg;
        ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    }
    // 縁石が砂利側に落とす細い影・縁側の手前の陰
    var g2 = ctx.createLinearGradient(0, engY - 1, 0, engY + 3);
    g2.addColorStop(0, 'rgba(0,0,0,0.5)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g2; ctx.fillRect(0, engY - 1, W, 4);
    ctx.restore();
    return { cv: cv, h: bh };
  };

  // ---------- 木の熊手（頭部スプライト） ----------
  F.buildRake = function (L, skip) {
    if (skip === undefined) skip = -1;
    var k = L.k, W = L.rakeW;
    var R = {
      W: W, beamL: W * 1.06, beamD: W * 0.105, tw: W * 0.05, tl: W * 0.09,
      ox: W * 0.56, oy: W * 0.2, sw: W * 1.12, sh: W * 0.56
    };
    function drawHead(ctx, shadow) {
      var bl = R.beamL, bd = R.beamD;
      // 支え木
      ctx.lineCap = 'round';
      for (var s = -1; s <= 1; s += 2) {
        ctx.strokeStyle = shadow ? '#000' : '#8c6a44';
        ctx.lineWidth = W * 0.03;
        ctx.beginPath(); ctx.moveTo(s * W * 0.3, bd * 0.3); ctx.lineTo(s * W * 0.03, W * 0.32); ctx.stroke();
        if (!shadow) {
          ctx.strokeStyle = 'rgba(255,235,200,0.35)'; ctx.lineWidth = W * 0.008;
          ctx.beginPath(); ctx.moveTo(s * W * 0.3 - W * 0.006, bd * 0.3); ctx.lineTo(s * W * 0.03 - W * 0.006, W * 0.32); ctx.stroke();
        }
      }
      // 歯
      for (var j = 0; j < 6; j++) {
        if (j === skip) continue;
        var u = (j - 2.5) * W / 6;
        var x0 = u - R.tw / 2, y0 = -bd / 2 - R.tl;
        if (shadow) { ctx.fillStyle = '#000'; ctx.fillRect(x0, y0, R.tw, R.tl + 2); continue; }
        var tg = ctx.createLinearGradient(x0, 0, x0 + R.tw, 0);
        tg.addColorStop(0, '#6e5032'); tg.addColorStop(0.4, '#a17a4e'); tg.addColorStop(1, '#5c422a');
        ctx.fillStyle = tg; ctx.fillRect(x0, y0, R.tw, R.tl + 2);
        // 砂利にうずまる先端
        var sg = ctx.createLinearGradient(0, y0, 0, y0 + R.tl * 0.6);
        sg.addColorStop(0, 'rgba(225,221,210,0.95)'); sg.addColorStop(1, 'rgba(225,221,210,0)');
        ctx.fillStyle = sg; ctx.fillRect(x0 - 1, y0 - 1, R.tw + 2, R.tl * 0.6);
      }
      // 横木
      if (shadow) { ctx.fillStyle = '#000'; ctx.fillRect(-bl / 2, -bd / 2, bl, bd); }
      else {
        var g = ctx.createLinearGradient(0, -bd / 2, 0, bd / 2);
        g.addColorStop(0, '#7a5a38'); g.addColorStop(0.12, '#c9a274'); g.addColorStop(0.45, '#b88f60');
        g.addColorStop(0.85, '#9a7448'); g.addColorStop(1, '#5e4329');
        ctx.fillStyle = g; ctx.fillRect(-bl / 2, -bd / 2, bl, bd);
        var rnd = U.rng(41);
        ctx.lineWidth = Math.max(0.5, W * 0.004);
        for (var q = 0; q < 26; q++) {
          var yy = -bd / 2 + bd * (0.08 + rnd() * 0.84), amp = bd * 0.05 * rnd();
          ctx.strokeStyle = 'rgba(70,45,22,' + (0.12 + rnd() * 0.2) + ')';
          ctx.beginPath();
          for (var xx = -bl / 2; xx <= bl / 2; xx += bl / 24) {
            var v = yy + Math.sin(xx * 0.05 + q) * amp;
            if (xx === -bl / 2) ctx.moveTo(xx, v); else ctx.lineTo(xx, v);
          }
          ctx.stroke();
        }
        // 木口
        ctx.fillStyle = 'rgba(60,40,20,0.35)';
        ctx.fillRect(-bl / 2, -bd / 2, W * 0.012, bd); ctx.fillRect(bl / 2 - W * 0.012, -bd / 2, W * 0.012, bd);
        // 使い込んだ汚れ
        ctx.fillStyle = 'rgba(80,60,40,0.12)';
        ctx.fillRect(-bl / 2, -bd / 2, bl, bd * 0.25);
      }
      // 柄の受け口（縄巻き）
      var sx = W * 0.05, sy0 = bd * 0.35, sy1 = bd * 0.5 + W * 0.07;
      if (shadow) { ctx.fillStyle = '#000'; ctx.fillRect(-sx, sy0, sx * 2, sy1 - sy0); }
      else {
        var rg = ctx.createLinearGradient(-sx, 0, sx, 0);
        rg.addColorStop(0, '#5a452c'); rg.addColorStop(0.45, '#a98d62'); rg.addColorStop(1, '#4c3a25');
        ctx.fillStyle = rg; ctx.fillRect(-sx, sy0, sx * 2, sy1 - sy0);
        ctx.strokeStyle = 'rgba(40,28,15,0.55)'; ctx.lineWidth = Math.max(0.6, W * 0.006);
        for (var rr = sy0 + 2; rr < sy1; rr += W * 0.014) { ctx.beginPath(); ctx.moveTo(-sx, rr); ctx.lineTo(sx, rr + W * 0.006); ctx.stroke(); }
      }
    }
    var cv = U.makeCanvas(Math.ceil(R.sw * k), Math.ceil(R.sh * k));
    var c2 = cv.getContext('2d');
    c2.scale(k, k); c2.translate(R.ox, R.oy);
    drawHead(c2, false);
    // ぼけた影
    var q = 0.22;
    var sc = U.makeCanvas(Math.ceil(R.sw * q), Math.ceil(R.sh * q));
    var c3 = sc.getContext('2d');
    c3.scale(q, q); c3.translate(R.ox, R.oy);
    drawHead(c3, true);
    R.cv = cv; R.shadow = sc;
    return R;
  };

  // ---------- 置き石（川原の丸い石）：上から見た陰影つき ----------
  F.buildStone = function (L, r, seed, tint) {
    var k = L.k, pad = r * 0.15;
    var sz = Math.ceil((r * 2 + pad * 2) * k);
    var cv = U.makeCanvas(sz, sz), ctx = cv.getContext('2d');
    var img = ctx.createImageData(sz, sz), d = img.data;
    // 夕方用：低い西日（左から）で赤みのある光
    var cvE = U.makeCanvas(sz, sz), ctxE = cvE.getContext('2d');
    var imgE = ctxE.createImageData(sz, sz), e = imgE.data;
    var ex = -0.92, ey = -0.19, ez = 0.34;
    var rnd = U.rng(seed);
    var asp = 0.82 + rnd() * 0.14, rot = rnd() * Math.PI;
    var cr = Math.cos(rot), sr = Math.sin(rot);
    var lx = -0.62, ly = -0.47, lz = 0.63;
    var c0 = sz / 2;
    for (var y = 0; y < sz; y++) for (var x = 0; x < sz; x++) {
      var px = (x + 0.5 - c0) / k, py = (y + 0.5 - c0) / k;
      var u = (px * cr + py * sr) / r, v = (-px * sr + py * cr) / (r * asp);
      var th = Math.atan2(v, u);
      var edge = 1 + 0.05 * Math.cos(3 * th + seed) + 0.03 * Math.cos(5 * th + seed * 2);
      var q = Math.sqrt(u * u + v * v) / edge;
      if (q > 1.02) continue;
      var i = (y * sz + x) * 4;
      var a = U.clamp((1.02 - q) * r * k * 0.8, 0, 1);
      var h = Math.sqrt(Math.max(0, 1 - q * q));
      var nx = u / edge, ny = v / edge, nz = h * 1.6 + 0.08;
      var nl = Math.sqrt(nx * nx + ny * ny + nz * nz); nx /= nl; ny /= nl; nz /= nl;
      // 局所座標の法線を画面へ回す
      var wx = nx * cr - ny * sr, wy = nx * sr + ny * cr;
      var dif = Math.max(0, wx * lx + wy * ly + nz * lz);
      var hx = lx, hy = ly, hz = lz + 1, hl = Math.sqrt(hx * hx + hy * hy + hz * hz);
      var spec = Math.pow(Math.max(0, (wx * hx + wy * hy + nz * hz) / hl), 26) * 0.35;
      var mott = 0.9 + 0.2 * U.fbm(px / 5 + seed, py / 5, seed + 3, 3) + (U.hash(x, y, seed) - 0.5) * 0.1;
      var lum = (0.32 + 0.85 * dif) * mott;
      d[i] = U.clamp(tint[0] * lum + spec * 255, 0, 255);
      d[i + 1] = U.clamp(tint[1] * lum + spec * 250, 0, 255);
      d[i + 2] = U.clamp(tint[2] * lum + spec * 240, 0, 255);
      d[i + 3] = a * 255;
      var difE = Math.max(0, wx * ex + wy * ey + nz * ez);
      e[i] = U.clamp(tint[0] * mott * (0.2 + 1.12 * difE) + spec * 255, 0, 255);
      e[i + 1] = U.clamp(tint[1] * mott * (0.2 + 0.86 * difE) + spec * 210, 0, 255);
      e[i + 2] = U.clamp(tint[2] * mott * (0.24 + 0.52 * difE) + spec * 150, 0, 255);
      e[i + 3] = a * 255;
    }
    ctx.putImageData(img, 0, 0);
    ctxE.putImageData(imgE, 0, 0);
    return { cv: cv, cvE: cvE, size: sz / k, r: r };
  };

  // ---------- もみじの葉 ----------
  F.buildLeaves = function (L) {
    var k = L.k, Rl = L.S * 0.024;
    var cols = [[192, 36, 26], [212, 66, 28], [226, 112, 34], [220, 166, 50], [158, 72, 36], [200, 48, 40]];
    var out = [];
    var lobes = [[0, 1.0], [0.82, 0.96], [-0.82, 0.96], [1.58, 0.8], [-1.58, 0.8], [2.28, 0.48], [-2.28, 0.48]];
    function rOf(th) {
      var r = 0.36;
      for (var j = 0; j < lobes.length; j++) {
        var d = Math.abs(th - lobes[j][0]);
        if (d > Math.PI) d = Math.PI * 2 - d;
        var w = 0.5;
        if (d < w) { var v = 0.36 + (lobes[j][1] - 0.36) * Math.pow(1 - d / w, 1.1); if (v > r) r = v; }
      }
      return r + 0.022 * Math.abs(Math.sin(th * 46));
    }
    function path(ctx) {
      ctx.beginPath();
      for (var i = 0; i <= 220; i++) {
        var th = -Math.PI + i / 220 * Math.PI * 2;
        var r = rOf(th) * Rl;
        var x = Math.sin(th) * r, y = -Math.cos(th) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }
    for (var v = 0; v < cols.length; v++) {
      var c = cols[v];
      var sz = Math.ceil(Rl * 2.6 * k);
      var cv = U.makeCanvas(sz, sz), ctx = cv.getContext('2d');
      ctx.scale(k, k); ctx.translate(Rl * 1.3, Rl * 1.3);
      path(ctx);
      var g = ctx.createRadialGradient(0, 0, Rl * 0.05, 0, 0, Rl);
      g.addColorStop(0, 'rgb(' + Math.min(255, c[0] + 30) + ',' + Math.min(255, c[1] + 40) + ',' + c[2] + ')');
      g.addColorStop(1, 'rgb(' + ((c[0] * 0.78) | 0) + ',' + ((c[1] * 0.7) | 0) + ',' + ((c[2] * 0.7) | 0) + ')');
      ctx.fillStyle = g; ctx.fill();
      // 葉脈
      ctx.strokeStyle = 'rgba(255,220,170,0.35)'; ctx.lineWidth = Rl * 0.035;
      for (var j = 0; j < lobes.length; j++) {
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.lineTo(Math.sin(lobes[j][0]) * Rl * lobes[j][1] * 0.9, -Math.cos(lobes[j][0]) * Rl * lobes[j][1] * 0.9);
        ctx.stroke();
      }
      // 葉柄
      ctx.strokeStyle = 'rgb(' + ((c[0] * 0.7) | 0) + ',' + ((c[1] * 0.6) | 0) + ',30)'; ctx.lineWidth = Rl * 0.05;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(Rl * 0.05, Rl * 0.3, Rl * 0.02, Rl * 0.6); ctx.stroke();
      // 影用
      var scv = U.makeCanvas(Math.ceil(sz * 0.35), Math.ceil(sz * 0.35)), sctx = scv.getContext('2d');
      sctx.scale(k * 0.35, k * 0.35); sctx.translate(Rl * 1.3, Rl * 1.3); path(sctx); sctx.fillStyle = '#000'; sctx.fill();
      out.push({ cv: cv, sh: scv, size: Rl * 2.6 });
    }
    return { list: out, R: Rl };
  };
})();
