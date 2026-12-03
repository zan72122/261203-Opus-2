/* f70 金継ぎ — 共通ユーティリティ（乱数・ノイズ・幾何） */
(function () {
  'use strict';
  const F = (window.F70 = window.F70 || {});

  // 再現可能な乱数
  F.mulberry = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // 値ノイズ（0..1）
  F.makeNoise = function (rand) {
    const perm = new Uint8Array(512);
    const val = new Float32Array(256);
    for (let i = 0; i < 256; i++) { perm[i] = i; val[i] = rand(); }
    for (let i = 255; i > 0; i--) {
      const j = (rand() * (i + 1)) | 0;
      const t = perm[i]; perm[i] = perm[j]; perm[j] = t;
    }
    for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
    function n2(x, y) {
      const fx = Math.floor(x), fy = Math.floor(y);
      const xi = fx & 255, yi = fy & 255;
      const xf = x - fx, yf = y - fy;
      const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const p0 = perm[xi], p1 = perm[xi + 1];
      const a = val[perm[p0 + yi]], b = val[perm[p1 + yi]];
      const c = val[perm[p0 + yi + 1]], d = val[perm[p1 + yi + 1]];
      const ab = a + (b - a) * u, cd = c + (d - c) * u;
      return ab + (cd - ab) * v;
    }
    function fbm(x, y, oct) {
      let s = 0, amp = 0.5, f = 1, norm = 0;
      for (let i = 0; i < oct; i++) {
        s += amp * n2(x * f, y * f);
        norm += amp; amp *= 0.5; f *= 2.03;
      }
      return s / norm;
    }
    return { n2, fbm };
  };

  F.clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  F.lerp = (a, b, t) => a + (b - a) * t;
  F.smooth = function (e0, e1, x) {
    let t = (x - e0) / (e1 - e0);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t * t * (3 - 2 * t);
  };
  F.easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  F.easeOut = (t) => 1 - Math.pow(1 - t, 3);

  // 線分の交差（端点共有は交差としない）
  F.segIntersect = function (ax, ay, bx, by, cx, cy, dx, dy) {
    const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
    const d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
    const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
    return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
  };

  F.distToSeg2 = function (px, py, ax, ay, bx, by) {
    const vx = bx - ax, vy = by - ay;
    const l2 = vx * vx + vy * vy;
    let t = l2 > 1e-12 ? ((px - ax) * vx + (py - ay) * vy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + vx * t - px, qy = ay + vy * t - py;
    return qx * qx + qy * qy;
  };

  F.pointInPoly = function (x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };

  // 角丸矩形（Path2D / ctx 両対応、roundRect 非対応環境向け）
  F.rrect = function (p, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    p.moveTo(x + r, y);
    p.arcTo(x + w, y, x + w, y + h, r);
    p.arcTo(x + w, y + h, x, y + h, r);
    p.arcTo(x, y + h, x, y, r);
    p.arcTo(x, y, x + w, y, r);
    p.closePath();
  };
})();
