/*
 * book.js — 発見ずかん（文字なしのバッジ）と保存
 * 見つけた結果は localStorage に残る（ファイルを開き直しても続きから）。
 */
(function (root) {
  'use strict';
  var PI = Math.PI, TAU = PI * 2;

  // 並び: うまくいった → イタズラ → 失敗となおし
  var RESULTS = [
    'reveal', 'perfect', 'pastel', 'gray', 'catch',
    'spin', 'dizzy', 'dim', 'dark', 'revive',
    'tape', 'cancel', 'tangle',
    'star', 'ribbon', 'crumple', 'spoon', 'magic', 'ontop',
    'warm', 'yellow', 'overheat'
  ];
  var KEY = 'f57-book-v1';
  var data = { found: {}, design: 0 };
  try {
    var s = root.localStorage && root.localStorage.getItem(KEY);
    if (s) {
      var o = JSON.parse(s);
      if (o && typeof o === 'object') {
        data.found = o.found && typeof o.found === 'object' ? o.found : {};
        data.design = (o.design | 0) % 3;
      }
    }
  } catch (e) { /* 保存できない環境でも遊べる */ }
  function save() {
    try { root.localStorage && root.localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* 無視 */ }
  }

  function star(g, x, y, ro, ri, n) {
    g.beginPath();
    for (var i = 0; i < n * 2; i++) {
      var r = i % 2 ? ri : ro, a = -PI / 2 + i * PI / n;
      if (i) g.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); else g.moveTo(x + r * Math.cos(a), y + r * Math.sin(a));
    }
    g.closePath();
  }
  function hsl(h, s, l) { return 'hsl(' + h + ',' + s + '%,' + l + '%)'; }

  // バッジのアイコン（半径 r の円の中）
  function drawIcon(g, id, x, y, r) {
    var i, a, u = r;
    g.save();
    g.translate(x, y);
    g.lineCap = 'round'; g.lineJoin = 'round';
    switch (id) {
      case 'reveal':
        for (i = 0; i < 8; i++) {
          a = i * TAU / 8;
          g.strokeStyle = hsl(i * 45, 90, 62); g.lineWidth = u * 0.22;
          g.beginPath(); g.moveTo(Math.cos(a) * u * 0.18, Math.sin(a) * u * 0.18); g.lineTo(Math.cos(a) * u * 0.62, Math.sin(a) * u * 0.62); g.stroke();
        }
        break;
      case 'perfect':
      case 'pastel':
        if (id === 'pastel') { g.fillStyle = '#e8e6e0'; g.beginPath(); g.arc(0, 0, u * 0.82, 0, TAU); g.fill(); }
        g.fillStyle = id === 'perfect' ? '#ffd34a' : '#ff9ccf';
        for (i = 0; i < 3; i++) { star(g, (i - 1) * u * 0.42, i === 1 ? -u * 0.12 : u * 0.1, u * 0.24, u * 0.1, 5); g.fill(); }
        break;
      case 'gray':
        g.fillStyle = '#8b8d90'; g.beginPath(); g.arc(0, 0, u * 0.55, 0, TAU); g.fill();
        g.fillStyle = '#9fa1a4'; g.fillRect(-u * 0.22, -u * 0.22, u * 0.44, u * 0.44);
        break;
      case 'catch':
        g.fillStyle = '#ffd34a'; star(g, 0, -u * 0.08, u * 0.42, u * 0.18, 5); g.fill();
        g.strokeStyle = '#ffffff'; g.lineWidth = u * 0.12;
        g.beginPath(); g.moveTo(-u * 0.5, u * 0.52); g.lineTo(u * 0.5, u * 0.52); g.stroke();
        break;
      case 'spin':
      case 'ribbon':
        for (i = 0; i < 40; i++) {
          var t0 = i / 40, t1 = (i + 1) / 40;
          g.strokeStyle = hsl(i * 9, 85, 62); g.lineWidth = u * (id === 'spin' ? 0.13 : 0.2);
          g.beginPath();
          g.moveTo(Math.cos(t0 * 3 * PI) * u * (0.08 + 0.55 * t0), Math.sin(t0 * 3 * PI) * u * (0.08 + 0.55 * t0));
          g.lineTo(Math.cos(t1 * 3 * PI) * u * (0.08 + 0.55 * t1), Math.sin(t1 * 3 * PI) * u * (0.08 + 0.55 * t1));
          g.stroke();
        }
        break;
      case 'dizzy':
        g.rotate(0.35);
        g.fillStyle = '#4a4e53'; g.fillRect(-u * 0.45, -u * 0.45, u * 0.9, u * 0.9);
        g.fillStyle = '#9aa0a6'; g.beginPath(); g.moveTo(u * 0.45, u * 0.05); g.lineTo(u * 0.05, u * 0.45); g.lineTo(u * 0.5, u * 0.5); g.closePath(); g.fill();
        g.strokeStyle = '#ffffff'; g.lineWidth = u * 0.08;
        g.beginPath(); g.arc(-u * 0.05, -u * 0.05, u * 0.2, 0, PI * 1.6); g.stroke();
        break;
      case 'dim':
        g.fillStyle = 'rgba(120,124,130,0.9)'; g.fillRect(-u * 0.55, -u * 0.4, u * 0.7, u * 0.7);
        g.rotate(0.5); g.fillStyle = 'rgba(60,64,70,0.85)'; g.fillRect(-u * 0.2, -u * 0.35, u * 0.7, u * 0.7);
        break;
      case 'dark':
        g.fillStyle = '#1b2140'; g.fillRect(-u * 0.55, -u * 0.55, u * 1.1, u * 1.1);
        g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(-u * 0.05, 0, u * 0.32, 0, TAU); g.fill();
        g.fillStyle = '#1b2140'; g.beginPath(); g.arc(u * 0.1, -u * 0.08, u * 0.28, 0, TAU); g.fill();
        g.fillStyle = '#ffffff'; g.fillRect(u * 0.3, u * 0.25, u * 0.06, u * 0.06); g.fillRect(-u * 0.35, -u * 0.35, u * 0.05, u * 0.05);
        break;
      case 'revive':
        g.fillStyle = '#ffcf4a'; g.beginPath(); g.arc(0, u * 0.25, u * 0.34, PI, TAU); g.fill();
        g.strokeStyle = '#ffcf4a'; g.lineWidth = u * 0.09;
        for (i = 0; i < 5; i++) { a = PI + (i + 0.5) * PI / 5; g.beginPath(); g.moveTo(Math.cos(a) * u * 0.45, u * 0.25 + Math.sin(a) * u * 0.45); g.lineTo(Math.cos(a) * u * 0.65, u * 0.25 + Math.sin(a) * u * 0.65); g.stroke(); }
        g.fillStyle = '#ffffff'; g.fillRect(-u * 0.6, u * 0.25, u * 1.2, u * 0.07);
        break;
      case 'tape':
        ['#ffb347', '#c06cff', '#3fa7ff'].forEach(function (c, k) { g.fillStyle = c; g.fillRect(-u * 0.55, -u * 0.42 + k * u * 0.3, u * 1.1, u * 0.22); });
        break;
      case 'cancel':
        g.globalAlpha = 0.9;
        g.save(); g.rotate(PI / 4); g.fillStyle = '#f2f2f2'; g.fillRect(-u * 0.6, -u * 0.13, u * 1.2, u * 0.26); g.restore();
        g.save(); g.rotate(-PI / 4); g.fillStyle = '#f2f2f2'; g.fillRect(-u * 0.6, -u * 0.13, u * 1.2, u * 0.26); g.restore();
        g.fillStyle = '#111'; g.save(); g.rotate(PI / 4); g.fillRect(-u * 0.13, -u * 0.13, u * 0.26, u * 0.26); g.restore();
        break;
      case 'tangle':
        g.strokeStyle = 'rgba(255,245,210,0.95)'; g.lineWidth = u * 0.09;
        g.beginPath();
        for (i = 0; i <= 60; i++) { a = i * 0.42; var rr = u * (0.2 + 0.25 * Math.abs(Math.sin(i * 0.31))); var px = Math.cos(a) * rr + Math.sin(i * 0.13) * u * 0.1, py = Math.sin(a) * rr; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
        g.stroke();
        break;
      case 'star':
        g.fillStyle = '#ff8fd0'; star(g, 0, u * 0.04, u * 0.62, u * 0.27, 5); g.fill();
        g.fillStyle = '#58d6ff'; star(g, 0, u * 0.04, u * 0.28, u * 0.28, 5); g.fill();
        break;
      case 'crumple':
        var cols = ['#ff7aa8', '#ffd84a', '#5ee0a0', '#5aa8ff', '#c78bff', '#ff9a4a'];
        for (i = 0; i < 6; i++) {
          a = i * TAU / 6;
          g.fillStyle = cols[i];
          g.beginPath(); g.moveTo(0, 0);
          g.lineTo(Math.cos(a) * u * 0.6, Math.sin(a) * u * 0.6);
          g.lineTo(Math.cos(a + TAU / 6) * u * (i % 2 ? 0.62 : 0.5), Math.sin(a + TAU / 6) * u * (i % 2 ? 0.62 : 0.5));
          g.closePath(); g.fill();
        }
        break;
      case 'spoon':
        var gr = g.createLinearGradient(-u * 0.6, 0, u * 0.6, 0);
        for (i = 0; i <= 6; i++) gr.addColorStop(i / 6, hsl(i * 55, 85, 62));
        g.fillStyle = gr;
        g.rotate(-0.6);
        g.beginPath(); g.ellipse(-u * 0.3, 0, u * 0.3, u * 0.21, 0, 0, TAU); g.fill();
        g.fillRect(-u * 0.05, -u * 0.07, u * 0.68, u * 0.14);
        break;
      case 'magic':
        g.fillStyle = '#fff6c8';
        [[0, -0.15, 0.4], [-0.38, 0.28, 0.22], [0.36, 0.3, 0.18]].forEach(function (p) { star(g, p[0] * u, p[1] * u, p[2] * u, p[2] * u * 0.25, 4); g.fill(); });
        break;
      case 'ontop':
        g.fillStyle = '#55595e'; g.fillRect(-u * 0.55, -u * 0.55, u * 1.1, u * 1.1);
        g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = u * 0.07;
        star(g, 0, u * 0.04, u * 0.45, u * 0.2, 5); g.stroke();
        break;
      case 'warm':
      case 'yellow':
      case 'overheat':
        var c = id === 'warm' ? '#ffb46b' : id === 'yellow' ? '#ffe03a' : '#ffffff';
        var rg = g.createRadialGradient(0, 0, 0, 0, 0, u * 0.6);
        rg.addColorStop(0, c); rg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = rg; g.beginPath(); g.arc(0, 0, u * 0.6, 0, TAU); g.fill();
        g.fillStyle = id === 'overheat' ? '#ff9a3a' : c; g.beginPath(); g.arc(0, id === 'overheat' ? u * 0.25 : 0, u * 0.22, 0, TAU); g.fill();
        if (id === 'overheat') {
          g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = u * 0.08;
          for (i = -1; i <= 1; i++) {
            g.beginPath(); g.moveTo(i * u * 0.25, u * 0.0);
            g.bezierCurveTo(i * u * 0.25 - u * 0.12, -u * 0.15, i * u * 0.25 + u * 0.12, -u * 0.3, i * u * 0.25, -u * 0.5);
            g.stroke();
          }
        }
        break;
    }
    g.restore();
  }

  root.F57Book = {
    RESULTS: RESULTS,
    data: data,
    save: save,
    has: function (id) { return !!data.found[id]; },
    count: function () { var n = 0; for (var k in data.found) if (data.found[k]) n++; return n; },
    // 見つけたら true（はじめての発見）
    mark: function (id) {
      var first = !data.found[id];
      data.found[id] = (data.found[id] | 0) + 1;
      save();
      return first;
    },
    setDesign: function (d) { data.design = d; save(); },
    reset: function () { data.found = {}; save(); },
    drawIcon: drawIcon
  };
})(typeof window !== 'undefined' ? window : globalThis);
