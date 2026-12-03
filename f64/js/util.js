// f64 カービングキャンドル — 共通ユーティリティ
(function () {
  'use strict';
  const F = (window.F64 = window.F64 || {});

  F.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  F.lerp = (a, b, t) => a + (b - a) * t;
  F.smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  F.easeOut = (t) => 1 - Math.pow(1 - F.clamp(t, 0, 1), 3);
  F.easeIn = (t) => Math.pow(F.clamp(t, 0, 1), 3);
  F.easeInOut = (t) => {
    t = F.clamp(t, 0, 1);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };
  F.easeOutBack = (t, s) => {
    const c1 = s === undefined ? 1.70158 : s;
    const c3 = c1 + 1;
    t = F.clamp(t, 0, 1);
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  };
  F.wrapAngle = (a) => {
    a = (a + Math.PI) % (Math.PI * 2);
    if (a < 0) a += Math.PI * 2;
    return a - Math.PI;
  };

  F.rgb = (c, a) =>
    a === undefined
      ? 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')'
      : 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + a + ')';
  F.mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  // k<1: 暗く / k>1: 白へ寄せる
  F.shade = (c, k) => {
    if (k <= 1) return [c[0] * k, c[1] * k, c[2] * k];
    const w = Math.min(1, (k - 1));
    return [c[0] + (255 - c[0]) * w, c[1] + (255 - c[1]) * w, c[2] + (255 - c[2]) * w];
  };

  F.mkCanvas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  };

  // 決定的な乱数
  F.rng = (seed) => {
    let a = seed >>> 0 || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // なめらかな揺らぎ（炎・湯気用）
  F.wobble = (t, seed) =>
    Math.sin(t * 2.1 + seed) * 0.5 + Math.sin(t * 3.7 + seed * 1.7) * 0.3 + Math.sin(t * 7.3 + seed * 2.3) * 0.2;

  F.ellipse = (g, x, y, rx, ry) => {
    g.beginPath();
    g.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), 0, 0, Math.PI * 2);
  };

  F.roundRect = (g, x, y, w, h, r) => {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y);
    g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r);
    g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r);
    g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  };
})();
