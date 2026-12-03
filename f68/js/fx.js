/* f68 枯山水の砂紋 — 小物の描画（発見のしるし・赤とんぼ・外れた歯・雲・虹） */
'use strict';
(function () {
  var F = window.F68, U = F.U;
  var X = F.FX = {};

  // 発見のしるし（縁側に並ぶ丸い印）。文字は使わず絵だけ
  X.KEYS = ['neat', 'spray', 'tine', 'foot', 'jump', 'stone', 'rain', 'wet', 'rainbow', 'leaf', 'poor', 'great', 'evening'];

  function wavy(ctx, x0, x1, y, amp, n) {
    ctx.beginPath();
    for (var i = 0; i <= 16; i++) {
      var t = i / 16, x = x0 + (x1 - x0) * t;
      var yy = y + Math.sin(t * Math.PI * n) * amp;
      if (i === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  function footShape(ctx, x, y, r, rot, side) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(side, 1);
    ctx.beginPath(); ctx.ellipse(0, r * 0.15, r * 0.28, r * 0.48, 0, 0, Math.PI * 2); ctx.fill();
    var toes = [[-0.2, -0.48, 0.12], [-0.02, -0.56, 0.09], [0.13, -0.52, 0.08], [0.25, -0.44, 0.07], [0.32, -0.33, 0.06]];
    for (var i = 0; i < toes.length; i++) { ctx.beginPath(); ctx.arc(toes[i][0] * r, toes[i][1] * r, toes[i][2] * r, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  X.mapleLeaf = function (ctx, cx, cy, r, rot) {
    var lob = [-2.2, -1.25, -0.55, 0, 0.55, 1.25, 2.2], ln = [0.45, 0.82, 0.95, 1.0, 0.95, 0.82, 0.45];
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rot + Math.PI) * r * 0.15, cy + Math.sin(rot + Math.PI) * r * 0.15);
    for (var i = 0; i < lob.length; i++) {
      var a = rot - Math.PI / 2 + lob[i], va = a - (i === 0 ? 0.4 : (lob[i] - lob[i - 1]) * 0.5);
      ctx.lineTo(cx + Math.cos(va) * r * 0.36, cy + Math.sin(va) * r * 0.36);
      ctx.lineTo(cx + Math.cos(a) * r * ln[i], cy + Math.sin(a) * r * ln[i]);
    }
    ctx.closePath(); ctx.fill();
  };

  // 絵の本体（中心 0,0、半径 r の中に描く）
  function pict(ctx, key, r, T) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    var i;
    switch (key) {
      case 'neat':
        ctx.strokeStyle = '#8a8478'; ctx.lineWidth = r * 0.13;
        for (i = -1; i <= 1; i++) wavy(ctx, -r * 0.62, r * 0.62, i * r * 0.32, r * 0.05, 2);
        ctx.fillStyle = '#e8b830';
        star(ctx, r * 0.45, -r * 0.5, r * 0.26);
        break;
      case 'spray':
        ctx.strokeStyle = '#9a8f7c'; ctx.lineWidth = r * 0.12;
        ctx.beginPath(); ctx.moveTo(-r * 0.6, r * 0.45); ctx.lineTo(-r * 0.1, r * 0.1); ctx.stroke();
        ctx.fillStyle = '#b5a88f';
        var dots = [[0.1, -0.05, 0.1], [0.32, -0.3, 0.09], [0.15, -0.45, 0.08], [0.48, -0.05, 0.08], [0.55, -0.42, 0.06], [0.3, 0.15, 0.07], [0.0, -0.3, 0.06]];
        for (i = 0; i < dots.length; i++) { ctx.beginPath(); ctx.arc(dots[i][0] * r, dots[i][1] * r, dots[i][2] * r, 0, Math.PI * 2); ctx.fill(); }
        break;
      case 'tine':
        ctx.fillStyle = '#a77d4c';
        ctx.save(); ctx.rotate(0.5); ctx.fillRect(-r * 0.12, -r * 0.5, r * 0.24, r * 0.85); ctx.restore();
        ctx.strokeStyle = '#c9a274'; ctx.lineWidth = r * 0.08;
        ctx.beginPath(); ctx.arc(-r * 0.25, r * 0.1, r * 0.55, -2.4, -1.2); ctx.stroke();
        break;
      case 'foot':
        ctx.fillStyle = '#8f8576';
        footShape(ctx, -r * 0.25, r * 0.12, r * 0.55, -0.15, -1);
        footShape(ctx, r * 0.28, -r * 0.12, r * 0.55, 0.1, 1);
        break;
      case 'jump':
        ctx.fillStyle = '#8f8576';
        footShape(ctx, -r * 0.22, 0, r * 0.6, 0, -1);
        footShape(ctx, r * 0.22, 0, r * 0.6, 0, 1);
        ctx.strokeStyle = '#c9b28a'; ctx.lineWidth = r * 0.08;
        ctx.beginPath(); ctx.arc(0, -r * 0.1, r * 0.75, -2.3, -0.84); ctx.stroke();
        break;
      case 'stone':
        ctx.strokeStyle = '#9c9488'; ctx.lineWidth = r * 0.08;
        for (i = 1; i <= 2; i++) { ctx.beginPath(); ctx.arc(0, 0, r * (0.32 + i * 0.2), 0, Math.PI * 2); ctx.stroke(); }
        var g = ctx.createRadialGradient(-r * 0.1, -r * 0.12, r * 0.02, 0, 0, r * 0.32);
        g.addColorStop(0, '#b8b6b0'); g.addColorStop(1, '#5d5c58');
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.32, r * 0.27, 0.3, 0, Math.PI * 2); ctx.fill();
        break;
      case 'rain':
        ctx.fillStyle = '#6f9fd8';
        for (i = 0; i < 3; i++) {
          var dx = (i - 1) * r * 0.42, dy = (i === 1 ? -0.18 : 0.12) * r;
          ctx.beginPath(); ctx.moveTo(dx, dy - r * 0.38);
          ctx.quadraticCurveTo(dx + r * 0.2, dy, dx + r * 0.14, dy + r * 0.12);
          ctx.arc(dx, dy + r * 0.1, r * 0.15, 0.2, Math.PI - 0.2);
          ctx.quadraticCurveTo(dx - r * 0.2, dy, dx, dy - r * 0.38); ctx.fill();
        }
        break;
      case 'wet':
        ctx.fillStyle = '#9a9a9c'; ctx.beginPath(); ctx.arc(0, 0, r * 0.7, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#5c6270'; ctx.lineWidth = r * 0.14;
        for (i = -1; i <= 1; i++) wavy(ctx, -r * 0.52, r * 0.52, i * r * 0.3, r * 0.04, 2);
        ctx.fillStyle = '#6f9fd8'; ctx.beginPath(); ctx.arc(r * 0.5, -r * 0.5, r * 0.16, 0, Math.PI * 2); ctx.fill();
        break;
      case 'rainbow':
        var cols = ['#e8584a', '#f0a040', '#efd84a', '#6cc068', '#5a9ee0', '#8a6ed0'];
        ctx.lineWidth = r * 0.11;
        for (i = 0; i < cols.length; i++) { ctx.strokeStyle = cols[i]; ctx.beginPath(); ctx.arc(0, r * 0.38, r * (0.78 - i * 0.1), Math.PI, 0); ctx.stroke(); }
        break;
      case 'leaf':
        ctx.fillStyle = '#d0452c'; X.mapleLeaf(ctx, -r * 0.18, r * 0.12, r * 0.48, -0.4);
        ctx.fillStyle = '#e8902c'; X.mapleLeaf(ctx, r * 0.25, -r * 0.18, r * 0.4, 0.5);
        ctx.fillStyle = '#d8b040'; X.mapleLeaf(ctx, r * 0.18, r * 0.35, r * 0.3, 1.4);
        break;
      case 'poor':
        ctx.strokeStyle = '#9a9184'; ctx.lineWidth = r * 0.1;
        ctx.beginPath();
        for (i = 0; i <= 20; i++) {
          var t = i / 20, x = -r * 0.6 + t * r * 1.2, y = Math.sin(t * 19) * r * 0.25 + Math.sin(t * 7) * r * 0.15;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.fillStyle = '#b0a690';
        ctx.beginPath(); ctx.arc(r * 0.4, r * 0.45, r * 0.09, 0, 7); ctx.arc(-r * 0.35, -r * 0.45, r * 0.08, 0, 7); ctx.fill();
        break;
      case 'great':
        X.dragonfly(ctx, 0, r * 0.05, -Math.PI / 2 + 0.5, 0, r * 0.95, 0);
        break;
      case 'evening':
        var sg = ctx.createRadialGradient(0, r * 0.15, 0, 0, r * 0.15, r * 0.5);
        sg.addColorStop(0, '#ffd27a'); sg.addColorStop(1, '#f07a3a');
        ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(0, r * 0.2, r * 0.42, Math.PI, 0); ctx.fill();
        ctx.strokeStyle = '#e8803a'; ctx.lineWidth = r * 0.09;
        for (i = 0; i < 5; i++) {
          var a = Math.PI + (i + 0.5) / 5 * Math.PI;
          ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.55, r * 0.2 + Math.sin(a) * r * 0.55); ctx.lineTo(Math.cos(a) * r * 0.72, r * 0.2 + Math.sin(a) * r * 0.72); ctx.stroke();
        }
        ctx.strokeStyle = '#a07050'; ctx.beginPath(); ctx.moveTo(-r * 0.7, r * 0.22); ctx.lineTo(r * 0.7, r * 0.22); ctx.stroke();
        break;
    }
    void T;
  }
  function star(ctx, x, y, r) {
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = i * Math.PI / 4, rr = i % 2 ? r * 0.38 : r;
      if (i === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill();
  }
  X.star = star;

  // 縁側のしるし一つ。got: 見つけた、pop: 0..1 の弾み
  X.icon = function (ctx, key, x, y, r, got, pop, T) {
    ctx.save();
    ctx.translate(x, y);
    if (!got) {
      // まだ見つけていない：板に押した浅いくぼみだけ
      ctx.strokeStyle = 'rgba(40,24,10,0.30)'; ctx.lineWidth = Math.max(1, r * 0.09);
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,230,190,0.12)';
      ctx.beginPath(); ctx.arc(0.6, 0.8, r, 0.2, 2.6); ctx.stroke();
      ctx.restore();
      return;
    }
    var s = 1 + (pop > 0 ? Math.sin(Math.min(1, pop) * Math.PI) * 0.55 : 0);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(20,10,0,0.28)';
    ctx.beginPath(); ctx.arc(r * 0.08, r * 0.12, r * 1.02, 0, Math.PI * 2); ctx.fill();
    var g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#fffaf0'); g.addColorStop(1, '#eadfca');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(150,110,60,0.5)'; ctx.lineWidth = Math.max(1, r * 0.06);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.94, 0, Math.PI * 2); ctx.clip();
    pict(ctx, key, r * 0.82, T);
    ctx.restore();
  };

  // 赤とんぼ（上から見た姿）。flap: はばたき位相、ws: 羽のひらき 0..1
  X.dragonfly = function (ctx, x, y, ang, flap, size, moving) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang + Math.PI / 2);
    var L = size;
    // 羽（4枚、はばたくと前後に動いて薄く見える）
    var sw = moving ? Math.sin(flap) * 0.35 : 0;
    ctx.fillStyle = moving ? 'rgba(235,240,250,0.38)' : 'rgba(235,240,250,0.55)';
    ctx.strokeStyle = 'rgba(120,110,100,0.5)'; ctx.lineWidth = Math.max(0.5, L * 0.012);
    var wings = [[-0.16, -1, 0.15 + sw], [-0.16, 1, -0.15 - sw], [0.02, -1, -0.08 - sw], [0.02, 1, 0.08 + sw]];
    for (var i = 0; i < wings.length; i++) {
      var wv = wings[i];
      ctx.save(); ctx.translate(0, wv[0] * L); ctx.rotate(wv[2] * wv[1]);
      ctx.beginPath(); ctx.ellipse(wv[1] * L * 0.4, 0, L * 0.4, L * 0.085, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    // 胴・頭
    ctx.fillStyle = '#c8361c';
    ctx.beginPath(); ctx.ellipse(0, -L * 0.1, L * 0.07, L * 0.16, 0, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = L * 0.07; ctx.strokeStyle = '#d4441e'; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, L * 0.72); ctx.stroke();
    ctx.strokeStyle = 'rgba(90,20,10,0.55)'; ctx.lineWidth = L * 0.02;
    for (var s = 1; s < 7; s++) { ctx.beginPath(); ctx.moveTo(-L * 0.035, L * 0.1 * s); ctx.lineTo(L * 0.035, L * 0.1 * s); ctx.stroke(); }
    ctx.fillStyle = '#8a2a14';
    ctx.beginPath(); ctx.arc(-L * 0.05, -L * 0.28, L * 0.06, 0, Math.PI * 2); ctx.arc(L * 0.05, -L * 0.28, L * 0.06, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  };

  // 熊手から外れた歯（木の小さな棒）
  X.tine = function (ctx, x, y, ang, len, wid) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    var g = ctx.createLinearGradient(-wid / 2, 0, wid / 2, 0);
    g.addColorStop(0, '#6e5032'); g.addColorStop(0.4, '#b88d5a'); g.addColorStop(1, '#5c422a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-wid / 2, -len / 2); ctx.lineTo(wid / 2, -len / 2); ctx.lineTo(wid * 0.4, len / 2); ctx.lineTo(-wid * 0.4, len / 2);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(60,40,20,0.45)'; ctx.fillRect(-wid / 2, -len / 2, wid, len * 0.12);
    ctx.restore();
  };

  // 雲（上から見た、もこもこの白いかたまり。下側に青い影をつけて厚みを出す）
  X.cloud = function (ctx, puffs, cx, cy, sc, a, wob, T) {
    var i, p, px, py, r, g;
    var pos = [];
    for (i = 0; i < puffs.length; i++) {
      p = puffs[i];
      px = cx + p.x * sc + Math.sin(T * 0.7 + p.ph) * sc * 0.02;
      py = cy + p.y * sc + Math.cos(T * 0.6 + p.ph) * sc * 0.02;
      r = p.r * sc * (1 + wob * 0.12 * Math.sin(T * 18 + p.ph));
      pos.push([px, py, r]);
    }
    for (i = 0; i < pos.length; i++) {
      px = pos[i][0] + pos[i][2] * 0.1; py = pos[i][1] + pos[i][2] * 0.16; r = pos[i][2];
      g = ctx.createRadialGradient(px, py, r * 0.5, px, py, r * 1.02);
      g.addColorStop(0, 'rgba(176,188,214,' + (0.55 * a).toFixed(3) + ')'); g.addColorStop(1, 'rgba(176,188,214,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, r * 1.02, 0, Math.PI * 2); ctx.fill();
    }
    for (i = 0; i < pos.length; i++) {
      px = pos[i][0]; py = pos[i][1]; r = pos[i][2];
      g = ctx.createRadialGradient(px - r * 0.2, py - r * 0.25, r * 0.1, px, py, r * 0.92);
      g.addColorStop(0, 'rgba(255,255,255,' + (0.92 * a).toFixed(3) + ')');
      g.addColorStop(0.62, 'rgba(246,248,252,' + (0.82 * a).toFixed(3) + ')');
      g.addColorStop(0.85, 'rgba(232,238,248,' + (0.4 * a).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(225,232,245,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, r * 0.92, 0, Math.PI * 2); ctx.fill();
    }
  };

  void U;
})();
