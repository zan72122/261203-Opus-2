/* 影絵劇場 f67 — 舞台（部屋・木枠・白布・幕・机）の素材色（アルベド）を描く
 * ここで描く画像は「光が全部当たった時の色」。実際の明るさは main.js の
 * ライトバッファを乗算して決まる。リサイズ時のみ再描画する。 */
(function () {
  'use strict';
  var F = window.F67, C = F.C;

  function makeWeave(rnd) {
    var S = 128, c = F.canvas(S, S), g = c.getContext('2d');
    var id = g.createImageData(S, S), d = id.data;
    var warp = [], weft = [], i;
    for (i = 0; i < S; i++) { warp.push(rnd()); weft.push(rnd()); }
    for (var y = 0; y < S; y++) {
      for (var x = 0; x < S; x++) {
        var k = (y * S + x) * 4;
        var v = 252 - warp[x] * 9 - weft[y] * 9 - rnd() * 7 - ((x + y) % 2 ? 3 : 0);
        d[k] = v; d[k + 1] = v; d[k + 2] = v - 2; d[k + 3] = 255;
      }
    }
    g.putImageData(id, 0, 0);
    return c;
  }

  function makeNoise(rnd, S, lo, hi) {
    var c = F.canvas(S, S), g = c.getContext('2d');
    var id = g.createImageData(S, S), d = id.data;
    for (var i = 0; i < S * S; i++) {
      var v = lo + rnd() * (hi - lo);
      d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    return c;
  }

  F.drawStage = function (g, view, W, H) {
    var rnd = F.rng(1234);
    function P(x, y, z) {
      var a = view.f / (C.CAM.z - z);
      return [view.cx + a * (x - C.CAM.x), view.cy - a * (y - C.CAM.y)];
    }
    function polyW(pts, z) { // world (x,y) 平面 z
      g.beginPath();
      for (var i = 0; i < pts.length; i += 2) {
        var p = P(pts[i], pts[i + 1], z);
        if (i === 0) g.moveTo(p[0], p[1]); else g.lineTo(p[0], p[1]);
      }
      g.closePath();
    }
    var a0 = view.f / C.CAM.z;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;

    // ---- 奥の壁
    g.fillStyle = '#4b403a';
    g.fillRect(0, 0, W, H);
    var noise = makeNoise(rnd, 96, 200, 255);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = g.createPattern(noise, 'repeat');
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';

    // ---- 白い幕（布）
    var s0 = P(C.SX0, C.SY1, 0), s1 = P(C.SX1, C.SY0, 0);
    var sx = s0[0], sy = s0[1], sw = s1[0] - s0[0], shh = s1[1] - s0[1];
    g.fillStyle = 'rgb(240,237,229)';
    g.fillRect(sx, sy, sw, shh);
    g.save();
    g.beginPath(); g.rect(sx, sy, sw, shh); g.clip();
    g.globalCompositeOperation = 'multiply';
    var weave = makeWeave(rnd);
    var pat = g.createPattern(weave, 'repeat');
    g.fillStyle = pat;
    g.fillRect(sx, sy, sw, shh);
    g.globalCompositeOperation = 'source-over';
    // 布のゆるやかなたるみ（縦のうねり）
    var gr = g.createLinearGradient(sx, 0, sx + sw, 0), i, n = 26;
    for (i = 0; i <= n; i++) {
      var u = i / n, v = Math.sin(u * 37.0 + 0.7) * 0.6 + Math.sin(u * 15.3 + 2.0) * 0.4;
      gr.addColorStop(u, v > 0 ? 'rgba(255,255,255,' + (v * 0.05).toFixed(3) + ')' : 'rgba(60,50,40,' + (-v * 0.045).toFixed(3) + ')');
    }
    g.fillStyle = gr;
    g.fillRect(sx, sy, sw, shh);
    // たたみじわ（折り目）
    function crease(x0, y0, x1, y1, w) {
      g.strokeStyle = 'rgba(70,60,50,0.07)'; g.lineWidth = w;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = w * 0.8;
      g.beginPath(); g.moveTo(x0 + w, y0 + w * 0.3); g.lineTo(x1 + w, y1 + w * 0.3); g.stroke();
    }
    var cw = Math.max(1, a0 * 0.004);
    [0.25, 0.5, 0.75].forEach(function (f) {
      var x = sx + sw * f + (rnd() - 0.5) * sw * 0.01;
      crease(x, sy, x + (rnd() - 0.5) * sw * 0.006, sy + shh, cw);
    });
    [1 / 3, 2 / 3].forEach(function (f) {
      var y = sy + shh * f + (rnd() - 0.5) * shh * 0.01;
      crease(sx, y, sx + sw, y + (rnd() - 0.5) * shh * 0.01, cw);
    });
    // 上辺を留めた所からの引きじわ
    for (i = 0; i <= 8; i++) {
      var tx = sx + (sw * i) / 8;
      for (var k = -1; k <= 1; k += 2) {
        var lg = g.createLinearGradient(tx, sy, tx + k * sw * 0.03, sy + shh * 0.07);
        lg.addColorStop(0, 'rgba(60,50,40,0.10)');
        lg.addColorStop(1, 'rgba(60,50,40,0)');
        g.strokeStyle = lg; g.lineWidth = cw * 1.6;
        g.beginPath(); g.moveTo(tx, sy); g.quadraticCurveTo(tx + k * sw * 0.01, sy + shh * 0.03, tx + k * sw * 0.035, sy + shh * 0.075); g.stroke();
      }
    }
    // 縁の陰（枠の際）
    var eg = a0 * 0.05;
    [[sx, sy, sw, eg, 0, 1], [sx, sy + shh - eg, sw, eg, 0, -1], [sx, sy, eg, shh, 1, 0], [sx + sw - eg, sy, eg, shh, -1, 0]].forEach(function (r) {
      var x0 = r[4] === -1 ? r[0] + r[2] : r[0], y0 = r[5] === -1 ? r[1] + r[3] : r[1];
      var gg = g.createLinearGradient(x0, y0, x0 + r[4] * eg, y0 + r[5] * eg);
      gg.addColorStop(0, 'rgba(50,40,30,0.22)');
      gg.addColorStop(1, 'rgba(50,40,30,0)');
      g.fillStyle = gg;
      g.fillRect(r[0], r[1], r[2], r[3]);
    });
    // 裾の縫い目
    g.strokeStyle = 'rgba(90,80,70,0.25)';
    g.lineWidth = Math.max(1, a0 * 0.0025);
    g.setLineDash([a0 * 0.01, a0 * 0.008]);
    g.beginPath(); g.moveTo(sx, sy + shh - a0 * 0.025); g.lineTo(sx + sw, sy + shh - a0 * 0.025); g.stroke();
    g.setLineDash([]);
    g.restore();

    // ---- 木枠
    var woodNoise = makeNoise(rnd, 64, 170, 255);
    function wood(pts, z, base, dir) {
      polyW(pts, z);
      g.fillStyle = base;
      g.fill();
      g.save();
      g.clip();
      // 木目
      var b = boundsOf(pts, z);
      for (var j = 0; j < 26; j++) {
        g.strokeStyle = 'rgba(40,22,10,' + (0.08 + rnd() * 0.14).toFixed(3) + ')';
        g.lineWidth = Math.max(0.6, a0 * 0.0016 * (0.5 + rnd()));
        g.beginPath();
        if (dir === 'h') {
          var yy = b[1] + rnd() * (b[3] - b[1]), ph = rnd() * 6;
          for (var x = b[0]; x <= b[2] + 5; x += 6) {
            var y = yy + Math.sin(x * 0.02 + ph) * (b[3] - b[1]) * 0.08;
            if (x === b[0]) g.moveTo(x, y); else g.lineTo(x, y);
          }
        } else {
          var xx = b[0] + rnd() * (b[2] - b[0]), ph2 = rnd() * 6;
          for (var y2 = b[1]; y2 <= b[3] + 5; y2 += 6) {
            var x2 = xx + Math.sin(y2 * 0.02 + ph2) * (b[2] - b[0]) * 0.08;
            if (y2 === b[1]) g.moveTo(x2, y2); else g.lineTo(x2, y2);
          }
        }
        g.stroke();
      }
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = g.createPattern(woodNoise, 'repeat');
      g.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]);
      g.restore();
    }
    function boundsOf(pts, z) {
      var b = [Infinity, Infinity, -Infinity, -Infinity];
      for (var j = 0; j < pts.length; j += 2) {
        var p = P(pts[j], pts[j + 1], z);
        b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]);
        b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]);
      }
      return b;
    }
    var FW = 0.085, fz = 0.0;
    wood([C.SX0 - FW, C.SY1, C.SX1 + FW, C.SY1, C.SX1 + FW, C.SY1 + FW, C.SX0 - FW, C.SY1 + FW], fz, 'rgb(112,72,44)', 'h');
    wood([C.SX0 - FW, C.TABLE_Y, C.SX1 + FW, C.TABLE_Y, C.SX1 + FW, C.SY0, C.SX0 - FW, C.SY0], fz, 'rgb(118,76,46)', 'h');
    wood([C.SX0 - FW, C.TABLE_Y, C.SX0, C.TABLE_Y, C.SX0, C.SY1 + FW, C.SX0 - FW, C.SY1 + FW], fz, 'rgb(108,69,42)', 'v');
    wood([C.SX1, C.TABLE_Y, C.SX1 + FW, C.TABLE_Y, C.SX1 + FW, C.SY1 + FW, C.SX1, C.SY1 + FW], fz, 'rgb(108,69,42)', 'v');
    // 面取りのハイライトと影
    g.lineWidth = Math.max(1, a0 * 0.006);
    g.strokeStyle = 'rgba(255,220,170,0.25)';
    polyW([C.SX0 - FW, C.SY1 + FW, C.SX1 + FW, C.SY1 + FW, C.SX1 + FW, C.TABLE_Y, C.SX0 - FW, C.TABLE_Y], 0);
    g.stroke();
    g.strokeStyle = 'rgba(20,10,5,0.45)';
    polyW([C.SX0, C.SY1, C.SX1, C.SY1, C.SX1, C.SY0, C.SX0, C.SY0], 0);
    g.stroke();

    // ---- ビロードの幕（左右）
    function curtain(side) {
      var s = side, xo = 2.9 * s;
      var top = 3.6, inner = [
        [1.27, 3.6], [1.27, 2.3], [1.3, 1.9], [1.5, 1.45], [1.6, 1.28], [1.52, 1.05], [1.42, 0.74], [1.42, 0.5]
      ];
      g.beginPath();
      var p0 = P(xo, top, 0.04);
      g.moveTo(p0[0], p0[1]);
      // 内側の縁（曲線）
      var pts = [];
      for (var t = 0; t <= 1.0001; t += 0.02) {
        var yy = F.lerp(top, 0.5, t), xx;
        if (yy > 2.3) xx = 1.27;
        else {
          // タイバックで寄せた形
          var k = (yy - 1.28);
          xx = yy > 1.28 ? 1.27 + 0.33 * Math.pow(1 - k / 1.02, 2.2) : 1.6 - (1.28 - yy) * 0.25;
        }
        pts.push([xx * s, yy]);
      }
      for (var j = 0; j < pts.length; j++) {
        var q = P(pts[j][0], pts[j][1], 0.04);
        g.lineTo(q[0], q[1]);
      }
      var pb = P(xo, 0.5, 0.04);
      g.lineTo(pb[0], pb[1]);
      g.closePath();
      g.fillStyle = 'rgb(150,24,30)';
      g.fill();
      g.save();
      g.clip();
      // ひだ：タイバックに向かって集まる縦の陰影
      var tie = P(1.6 * s, 1.28, 0.04);
      var xA = P(1.27 * s, 2, 0.04)[0], xB = P(xo, 2, 0.04)[0];
      var nf = 13;
      for (var f = 0; f < nf; f++) {
        var u = (f + 0.5) / nf;
        var xt = F.lerp(xA, xB, u), xm = F.lerp(tie[0], xB, u * u);
        var fold = g.createLinearGradient(xt - (xB - xA) / nf, 0, xt + (xB - xA) / nf, 0);
        fold.addColorStop(0, 'rgba(0,0,0,0.0)');
        fold.addColorStop(0.5, 'rgba(255,190,190,0.16)');
        fold.addColorStop(1, 'rgba(0,0,0,0.0)');
        g.strokeStyle = 'rgba(255,170,170,0.10)';
        g.lineWidth = Math.abs(xB - xA) / nf * 0.45;
        g.beginPath();
        var ptop = P(0, 3.6, 0.04);
        g.moveTo(xt, ptop[1]);
        g.quadraticCurveTo(xt, tie[1] - (tie[1] - ptop[1]) * 0.35, xm, tie[1]);
        g.quadraticCurveTo(xm + (xt - xm) * 0.3, tie[1] + (pb[1] - tie[1]) * 0.4, F.lerp(xm, xt, 0.6), pb[1]);
        g.stroke();
        g.strokeStyle = 'rgba(30,0,5,0.28)';
        g.lineWidth = Math.abs(xB - xA) / nf * 0.25;
        g.beginPath();
        var xt2 = xt + (xB - xA) / nf * 0.5 * s * (s > 0 ? 1 : -1);
        g.moveTo(xt2, ptop[1]);
        g.quadraticCurveTo(xt2, tie[1] - (tie[1] - ptop[1]) * 0.35, xm + (xB - xA) / nf * 0.3, tie[1]);
        g.quadraticCurveTo(xm, tie[1] + (pb[1] - tie[1]) * 0.4, F.lerp(xm, xt2, 0.6), pb[1]);
        g.stroke();
      }
      // 内側の縁の陰
      var ed = g.createLinearGradient(xA, 0, xA + (xB - xA) * 0.12, 0);
      ed.addColorStop(0, 'rgba(20,0,0,0.45)');
      ed.addColorStop(1, 'rgba(20,0,0,0)');
      g.fillStyle = ed;
      g.fillRect(Math.min(xA, xB), 0, Math.abs(xB - xA), H);
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = g.createPattern(noise, 'repeat');
      g.fillRect(0, 0, W, H);
      g.restore();
      // タイバック（金の房ひも）：幕を束ねる太い紐と房
      var rp = [], tt;
      for (tt = 0; tt <= 1.0001; tt += 0.05) {
        var rx = F.lerp(1.6, 2.6, tt) * s, ry = 1.28 + 0.07 * Math.sin(Math.PI * tt * 0.8) - 0.02 * tt;
        rp.push(P(rx, ry, 0.03));
      }
      var thick = a0 * 0.032;
      for (var pass = 0; pass < 3; pass++) {
        g.strokeStyle = ['rgb(95,62,20)', 'rgb(200,160,72)', 'rgba(255,235,170,0.8)'][pass];
        g.lineWidth = thick * [1, 0.7, 0.22][pass];
        g.lineCap = 'round';
        g.beginPath();
        for (tt = 0; tt < rp.length; tt++) {
          var yy2 = rp[tt][1] - (pass === 2 ? thick * 0.15 : 0);
          if (tt === 0) g.moveTo(rp[tt][0], yy2); else g.lineTo(rp[tt][0], yy2);
        }
        g.stroke();
      }
      // 撚りの斜線
      g.strokeStyle = 'rgba(90,55,15,0.55)';
      g.lineWidth = Math.max(0.8, thick * 0.12);
      for (tt = 1; tt < rp.length; tt++) {
        g.beginPath();
        g.moveTo(rp[tt][0] - thick * 0.25, rp[tt][1] - thick * 0.35);
        g.lineTo(rp[tt][0] + thick * 0.25, rp[tt][1] + thick * 0.35);
        g.stroke();
      }
      var kn = rp[0];
      g.fillStyle = 'rgb(185,145,60)';
      g.beginPath(); g.arc(kn[0], kn[1], thick * 0.75, 0, Math.PI * 2); g.fill();
      var tl = a0 * 0.16, tw2 = a0 * 0.045;
      var tgr = g.createLinearGradient(kn[0] - tw2, 0, kn[0] + tw2, 0);
      tgr.addColorStop(0, 'rgb(120,85,30)'); tgr.addColorStop(0.45, 'rgb(225,190,100)'); tgr.addColorStop(1, 'rgb(110,75,25)');
      g.fillStyle = tgr;
      g.beginPath();
      g.moveTo(kn[0] - tw2 * 0.3, kn[1]);
      g.quadraticCurveTo(kn[0] - tw2 * 0.5, kn[1] + tl * 0.35, kn[0] - tw2, kn[1] + tl);
      g.lineTo(kn[0] + tw2, kn[1] + tl);
      g.quadraticCurveTo(kn[0] + tw2 * 0.5, kn[1] + tl * 0.35, kn[0] + tw2 * 0.3, kn[1]);
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(90,60,20,0.5)';
      g.lineWidth = Math.max(0.6, a0 * 0.002);
      for (var fr = -3; fr <= 3; fr++) {
        g.beginPath();
        g.moveTo(kn[0] + fr * tw2 * 0.22, kn[1] + tl * 0.45);
        g.lineTo(kn[0] + fr * tw2 * 0.3, kn[1] + tl);
        g.stroke();
      }
    }
    curtain(-1);
    curtain(1);

    // ---- 上の飾り幕（スワッグ）
    (function () {
      var z = 0.06, yTop = 3.8, nS = 11, x0 = -3.3, x1 = 3.3, sagY = 2.07, topY = 2.22;
      g.beginPath();
      var p = P(-3, yTop, z); g.moveTo(p[0], p[1]);
      p = P(-3, sagY + 0.02, z); g.lineTo(p[0], p[1]);
      var pts = [[-3, sagY + 0.02], [x0, sagY + 0.02]];
      for (var i = 0; i < nS; i++) {
        var a = F.lerp(x0, x1, i / nS), b = F.lerp(x0, x1, (i + 1) / nS);
        for (var t = 0; t <= 1.0001; t += 0.1) {
          pts.push([F.lerp(a, b, t), topY - (topY - sagY) * Math.sin(Math.PI * t) - 0.02]);
        }
      }
      pts.push([3, sagY + 0.02]);
      for (var j = 0; j < pts.length; j++) { p = P(pts[j][0], pts[j][1], z); g.lineTo(p[0], p[1]); }
      p = P(3, yTop, z); g.lineTo(p[0], p[1]);
      g.closePath();
      g.fillStyle = 'rgb(140,22,28)';
      g.fill();
      g.save();
      g.clip();
      for (var s2 = 0; s2 < nS; s2++) {
        var aa = F.lerp(x0, x1, s2 / nS), bb = F.lerp(x0, x1, (s2 + 1) / nS);
        for (var f = 0; f < 6; f++) {
          var off = f * 0.035;
          g.strokeStyle = f % 2 ? 'rgba(30,0,5,0.30)' : 'rgba(255,170,170,0.13)';
          g.lineWidth = a0 * 0.018;
          g.beginPath();
          for (var tt = 0; tt <= 1.0001; tt += 0.05) {
            var q = P(F.lerp(aa, bb, tt), topY + off - (topY - sagY) * Math.sin(Math.PI * tt) * (1 - f * 0.12), z);
            if (tt === 0) g.moveTo(q[0], q[1]); else g.lineTo(q[0], q[1]);
          }
          g.stroke();
        }
        // スワッグの継ぎ目に垂れ（ジャボ）
        var jt = P(aa, topY + 0.05, z), jb = P(aa, topY - 0.16, z);
        var jg = g.createLinearGradient(jt[0] - a0 * 0.04, 0, jt[0] + a0 * 0.04, 0);
        jg.addColorStop(0, 'rgba(30,0,5,0.35)'); jg.addColorStop(0.5, 'rgba(255,170,170,0.15)'); jg.addColorStop(1, 'rgba(30,0,5,0.35)');
        g.fillStyle = jg;
        g.fillRect(jt[0] - a0 * 0.04, jt[1], a0 * 0.08, jb[1] - jt[1]);
      }
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = g.createPattern(noise, 'repeat');
      g.fillRect(0, 0, W, H);
      g.restore();
      // 金の縁飾り（フリンジ）
      g.strokeStyle = 'rgb(205,165,80)';
      g.lineWidth = Math.max(1, a0 * 0.008);
      g.beginPath();
      for (var k = 0; k < pts.length; k++) { var q2 = P(pts[k][0], pts[k][1] + 0.004, z); if (k === 0) g.moveTo(q2[0], q2[1]); else g.lineTo(q2[0], q2[1]); }
      g.stroke();
      g.strokeStyle = 'rgba(200,155,70,0.85)';
      g.lineWidth = Math.max(0.8, a0 * 0.0035);
      g.beginPath();
      for (var m = 1; m < pts.length - 1; m++) {
        var A = pts[m], B = pts[m + 1];
        for (var e = 0; e < 1; e += 0.25) {
          var xx = F.lerp(A[0], B[0], e), yy = F.lerp(A[1], B[1], e);
          var q3 = P(xx, yy, z), q4 = P(xx, yy - 0.035, z);
          g.moveTo(q3[0], q3[1]); g.lineTo(q4[0], q4[1]);
        }
      }
      g.stroke();
    })();

    // ---- 机（板張り。幕の手前からカメラの足もとまで）
    (function () {
      var TY = C.TABLE_Y, zFar = 0.0, zNear = C.CAM.z - 0.25;
      var back = P(0, TY, zFar);
      g.save();
      g.beginPath(); g.rect(0, back[1], W, H - back[1]); g.clip();
      g.fillStyle = 'rgb(126,86,54)';
      g.fillRect(0, back[1], W, H - back[1]);
      var pw = 0.135;
      for (var x = -4.05; x < 4.05; x += pw) {
        var tone = 0.88 + rnd() * 0.24;
        g.beginPath();
        var a = P(x, TY, zFar), b = P(x + pw, TY, zFar), c = P(x + pw, TY, zNear), d = P(x, TY, zNear);
        g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.closePath();
        g.fillStyle = 'rgb(' + ((128 * tone) | 0) + ',' + ((87 * tone) | 0) + ',' + ((55 * tone) | 0) + ')';
        g.fill();
        // 板のすき間
        g.strokeStyle = 'rgba(30,15,5,0.55)';
        g.lineWidth = Math.max(0.6, a0 * 0.002);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(d[0], d[1]); g.stroke();
        // 木目
        for (var k = 0; k < 4; k++) {
          var gx = x + pw * (0.15 + rnd() * 0.7), ph = rnd() * 9, amp = pw * 0.08;
          g.strokeStyle = 'rgba(50,25,10,' + (0.1 + rnd() * 0.15).toFixed(3) + ')';
          g.lineWidth = Math.max(0.5, a0 * 0.0012);
          g.beginPath();
          for (var zz = zFar; zz <= zNear; zz += 0.05) {
            var q = P(gx + Math.sin(zz * 3 + ph) * amp, TY, zz);
            if (zz === zFar) g.moveTo(q[0], q[1]); else g.lineTo(q[0], q[1]);
          }
          g.stroke();
        }
      }
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = g.createPattern(woodNoise, 'repeat');
      g.fillRect(0, back[1], W, H - back[1]);
      g.restore();
      // 幕の根元の陰
      var sg = g.createLinearGradient(0, back[1], 0, back[1] + a0 * 0.06);
      sg.addColorStop(0, 'rgba(20,10,5,0.5)');
      sg.addColorStop(1, 'rgba(20,10,5,0)');
      g.fillStyle = sg;
      g.fillRect(0, back[1], W, a0 * 0.06);
    })();

    // ---- 周辺減光
    var cxp = P(0, 1.45, 0);
    var vg = g.createRadialGradient(cxp[0], cxp[1], Math.min(W, H) * 0.35, cxp[0], cxp[1], Math.max(W, H) * 0.85);
    vg.addColorStop(0, 'rgba(255,255,255,1)');
    vg.addColorStop(1, 'rgba(120,110,105,1)');
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
  };
})();
