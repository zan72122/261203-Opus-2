// f59 砂鉄と磁石 — camera / layout / projection
(function () {
  'use strict';
  const F = window.F59 = window.F59 || {};

  const clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));
  F.clamp = clamp;
  F.smooth = function (a, b, x) {
    let t = (x - a) / (b - a);
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return t * t * (3 - 2 * t);
  };
  F.lerp = (a, b, t) => a + (b - a) * t;

  // World units: tray interior spans x∈[0,W], y∈[0,D] (y = away from viewer), z = up.
  const V = F.view = {
    EL: 45 * Math.PI / 180,   // camera elevation (looking down)
    W: 1, D: 0.7,
    wallH: 0.034, rimW: 0.026, cornerR: 0.05,
    t0: 0.006,                // visual thickness of 1.0 unit of sand
    px: 0, py: 0, ps: 0, wx: 0, wy: 0,
  };
  // direction toward the key light (upper-left-front, like a window beside the viewer)
  (function () {
    const l = [-0.42, -0.3, 0.86];
    const n = Math.hypot(l[0], l[1], l[2]);
    V.L = [l[0] / n, l[1] / n, l[2] / n];
    // ground-shadow shear: point at height z lands at (x + SX*z, y + SY*z)
    V.SX = -V.L[0] / V.L[2];
    V.SY = -V.L[1] / V.L[2];
  })();

  V.proj = function (x, y, z) {
    const dx = x - V.cx, dy = y - V.cy, dz = z - V.cz;
    const zc = dy * V.fy + dz * V.fz;
    const yc = dy * V.uY + dz * V.uZ;
    const s = V.F / zc;
    V.px = V.ox + dx * s;
    V.py = V.oy - yc * s;
    V.ps = s;
  };

  V.unproj = function (sx, sy, z0) {
    const a = -(sy - V.oy) / V.F, b = (sx - V.ox) / V.F;
    const dy = V.uY * a + V.fy, dz = V.uZ * a + V.fz;
    const t = (z0 - V.cz) / dz;
    V.wx = V.cx + t * b;
    V.wy = V.cy + t * dy;
  };

  V.setCam = function (D) {
    V.D = D;
    const el = V.EL, tx = V.W * 0.5, ty = D * 0.42;
    const dist = 2.4 * Math.max(V.W, D * 0.9);
    V.cx = tx; V.cy = ty - dist * Math.cos(el); V.cz = dist * Math.sin(el);
    V.fy = Math.cos(el); V.fz = -Math.sin(el);
    V.uY = Math.sin(el); V.uZ = Math.cos(el);
    V.home = { x: V.W * 0.80, y: -0.15 };
    V.F = 1; V.ox = 0; V.oy = 0;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    const add = (x, y, z) => {
      V.proj(x, y, z);
      if (V.px < x0) x0 = V.px; if (V.px > x1) x1 = V.px;
      if (V.py < y0) y0 = V.py; if (V.py > y1) y1 = V.py;
    };
    const m = V.rimW + 0.012;
    for (const x of [-m, V.W + m]) for (const y of [-m, D + m]) { add(x, y, 0); add(x, y, V.wallH); }
    add(0, D, 0.075); add(V.W, D, 0.075);
    const h = V.home;
    add(h.x - 0.1, h.y - 0.03, 0); add(h.x + 0.1, h.y - 0.03, 0);
    add(h.x - 0.11, h.y, 0.21); add(h.x + 0.11, h.y, 0.21);
    return { x0, x1, y0, y1 };
  };

  V.layout = function (cssW, cssH) {
    V.cssW = cssW; V.cssH = cssH;
    const mg = 0.022;
    const availW = cssW * (1 - 2 * mg), availH = cssH * (1 - 2 * mg);
    let lo = 0.45, hi = 1.9, D = 0.8;
    for (let it = 0; it < 20; it++) {
      D = (lo + hi) / 2;
      const b = V.setCam(D);
      const asp = (b.x1 - b.x0) / (b.y1 - b.y0);
      if (asp > availW / availH) lo = D; else hi = D;
    }
    const b = V.setCam(D);
    const sc = Math.min(availW / (b.x1 - b.x0), availH / (b.y1 - b.y0));
    V.F = sc;
    V.ox = cssW / 2 - sc * (b.x0 + b.x1) / 2;
    V.oy = cssH / 2 - sc * (b.y0 + b.y1) / 2;
  };

  // rounded-rect outline in world (z const) → flat array of screen points (CSS px)
  V.rrPts = function (x0, y0, x1, y1, r, z, seg) {
    seg = seg || 10;
    const pts = [];
    const corners = [[x1 - r, y0 + r, -Math.PI / 2], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, Math.PI / 2], [x0 + r, y0 + r, Math.PI]];
    for (const c of corners) {
      for (let i = 0; i <= seg; i++) {
        const a = c[2] + i / seg * Math.PI / 2;
        V.proj(c[0] + r * Math.cos(a), c[1] + r * Math.sin(a), z);
        pts.push(V.px, V.py);
      }
    }
    return pts;
  };

  V.polyPath = function (ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath();
  };

  V.inside = function (x, y, inset) {
    const r = V.cornerR;
    const x0 = inset, y0 = inset, x1 = V.W - inset, y1 = V.D - inset;
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const rr = Math.max(0.001, r - inset);
    const cx = x < x0 + rr ? x0 + rr : (x > x1 - rr ? x1 - rr : x);
    const cy = y < y0 + rr ? y0 + rr : (y > y1 - rr ? y1 - rr : y);
    const dx = x - cx, dy = y - cy;
    return dx * dx + dy * dy <= rr * rr;
  };
})();
