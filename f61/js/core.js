'use strict';
// f61 顕微鏡ズーム — core utilities, jittered-grid Voronoi, texture pyramid engine
(function () {
  const N = (window.F61 = window.F61 || {});
  const TAU = Math.PI * 2;
  N.TAU = TAU;
  N.clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  N.lerp = (a, b, t) => a + (b - a) * t;
  N.smooth = (e0, e1, x) => {
    const t = N.clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  N.easeOutCubic = (t) => 1 - Math.pow(1 - N.clamp(t, 0, 1), 3);
  N.easeInOut = (t) => { t = N.clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

  // deterministic integer hash -> [0,1)
  N.hash = function (i, j, s) {
    let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul((s | 0) + 0x3c6ef372, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  };
  N.mulberry = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  N.mkCanvas = function (w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  };
  N.freeCanvas = function (c) { if (c) { c.width = 1; c.height = 1; } };

  N.rgba = (c, a) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a === undefined ? 1 : a) + ')';
  N.mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  N.mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  N.WHITE = [255, 255, 255];
  N.BLACK = [0, 0, 0];

  // periodic value-noise tile (grayscale, mean ~128)
  N.noiseTile = function (size, baseCells, octaves, seed, contrast) {
    const c = N.mkCanvas(size, size), g = c.getContext('2d');
    const img = g.createImageData(size, size), d = img.data;
    const acc = new Float32Array(size * size);
    let amp = 1, tot = 0;
    for (let o = 0; o < octaves; o++) {
      const cells = baseCells << o;
      const vals = new Float32Array(cells * cells);
      for (let k = 0; k < vals.length; k++) vals[k] = N.hash(k, o, seed);
      const cs = size / cells;
      for (let y = 0; y < size; y++) {
        const fy = y / cs, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
        const y0 = iy % cells, y1 = (iy + 1) % cells;
        for (let x = 0; x < size; x++) {
          const fx = x / cs, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx);
          const x0 = ix % cells, x1 = (ix + 1) % cells;
          const a = vals[y0 * cells + x0], b = vals[y0 * cells + x1], cc = vals[y1 * cells + x0], dd = vals[y1 * cells + x1];
          acc[y * size + x] += amp * ((a + (b - a) * sx) + ((cc + (dd - cc) * sx) - (a + (b - a) * sx)) * sy);
        }
      }
      tot += amp;
      amp *= 0.55;
    }
    const k = contrast || 1;
    for (let p = 0; p < size * size; p++) {
      const v = N.clamp(128 + (acc[p] / tot - 0.5) * 255 * k, 0, 255);
      d[p * 4] = d[p * 4 + 1] = d[p * 4 + 2] = v;
      d[p * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  };

  // radial soft sprite
  N.radialSprite = function (size, stops) {
    const c = N.mkCanvas(size, size), g = c.getContext('2d');
    const r = size / 2;
    const gr = g.createRadialGradient(r, r, 0, r, r, r);
    for (const s of stops) gr.addColorStop(s[0], s[1]);
    g.fillStyle = gr;
    g.fillRect(0, 0, size, size);
    return c;
  };

  // ---------------------------------------------------------------
  // Jittered-grid Voronoi (infinite, deterministic)
  // ---------------------------------------------------------------
  const NB = [];
  for (let di = -2; di <= 2; di++) for (let dj = -2; dj <= 2; dj++) if (di || dj) NB.push([di, dj, (di + 2) * 5 + (dj + 2)]);
  NB.sort((a, b) => a[0] * a[0] + a[1] * a[1] - (b[0] * b[0] + b[1] * b[1]));

  function clipPoly(P, Lb, ax, ay, c, lab) {
    const out = [], ol = [];
    const n = P.length;
    for (let k = 0; k < n; k++) {
      const p = P[k], q = P[(k + 1) % n], L = Lb[k];
      const dp = ax * p[0] + ay * p[1] - c, dq = ax * q[0] + ay * q[1] - c;
      if (dp <= 0) {
        out.push(p);
        if (dq <= 0) ol.push(L);
        else {
          const t = dp / (dp - dq);
          ol.push(L);
          out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
          ol.push(lab);
        }
      } else if (dq <= 0) {
        const t = dp / (dp - dq);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
        ol.push(L);
      }
    }
    return [out, ol];
  }

  class JGrid {
    constructor(sp, jit, seed, ox, oy) {
      this.sp = sp; this.jit = jit; this.seed = seed; this.ox = ox || 0; this.oy = oy || 0;
      this.cache = new Map();
    }
    site(i, j) {
      const s = this.sp, J = this.jit;
      return [this.ox + (i + 0.5 + (N.hash(i, j, this.seed) - 0.5) * J) * s,
              this.oy + (j + 0.5 + (N.hash(i, j, this.seed + 17) - 0.5) * J) * s];
    }
    key(i, j) { return (i + 40000) * 80000 + (j + 40000); }
    cell(i, j) {
      const key = this.key(i, j);
      let c = this.cache.get(key);
      if (c) return c;
      const st = this.site(i, j), sx = st[0], sy = st[1], S = this.sp * 3;
      let P = [[sx - S, sy - S], [sx + S, sy - S], [sx + S, sy + S], [sx - S, sy + S]], Lb = [-1, -1, -1, -1];
      for (const nb of NB) {
        const ns = this.site(i + nb[0], j + nb[1]);
        const ax = ns[0] - sx, ay = ns[1] - sy;
        const cc = (ax * (ns[0] + sx) + ay * (ns[1] + sy)) / 2;
        // quick reject: if all points already satisfy, skip
        let all = true;
        for (const p of P) if (ax * p[0] + ay * p[1] > cc) { all = false; break; }
        if (all) continue;
        const r = clipPoly(P, Lb, ax, ay, cc, nb[2]);
        P = r[0]; Lb = r[1];
      }
      // approx radius
      let R = 0;
      for (const p of P) R += Math.hypot(p[0] - sx, p[1] - sy);
      R /= P.length;
      c = { i, j, sx, sy, P, Lb, R };
      if (this.cache.size > 30000) this.cache.clear();
      this.cache.set(key, c);
      return c;
    }
    // neighbour index from label
    static nbOf(i, j, lab) { const di = Math.floor(lab / 5) - 2, dj = (lab % 5) - 2; return [i + di, j + dj]; }
    forRange(x0, y0, x1, y1, fn) {
      const s = this.sp;
      const i0 = Math.floor((x0 - this.ox) / s) - 1, i1 = Math.floor((x1 - this.ox) / s) + 1;
      const j0 = Math.floor((y0 - this.oy) / s) - 1, j1 = Math.floor((y1 - this.oy) / s) + 1;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(i, j);
    }
  }
  N.JGrid = JGrid;

  // rect in world -> AABB in a rotated/translated local frame (local = R(-th)*world + T)
  N.localAABB = function (r, th, tx, ty) {
    const c = Math.cos(-th), s = Math.sin(-th);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const pts = [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]];
    for (const p of pts) {
      const x = c * p[0] - s * p[1] + tx, y = s * p[0] + c * p[1] + ty;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return { x0, y0, x1, y1 };
  };

  // ---------------------------------------------------------------
  // Texture pyramid: nested textures centred on the zoom target.
  // Level k is designed for zoom z0 + k*ln2; each level is drawn in
  // tiles spread over frames so nothing blocks the animation.
  // ---------------------------------------------------------------
  const TILE = 256;
  let _tc = null;
  function tileCtx() {
    if (!_tc) _tc = N.mkCanvas(TILE, TILE).getContext('2d');
    return _tc;
  }
  class Pyramid {
    constructor(opt) {
      Object.assign(this, opt); // name, z0, z1, draw(ctx, wrect, sc, lv), fullBase, fullBaseUntil
      this.levels = [];
    }
    layout(V) {
      this.releaseAll();
      this.levels = [];
      const q = V.texQ;
      for (let k = 0; ; k++) {
        const z = this.z0 + k * Math.LN2;
        if (z > this.z1 + 1e-6) break;
        const S = V.k0 * Math.exp(z);
        let lv;
        if (k === 0 && this.fullBase) {
          const P = V.cam(z);
          const hw = (V.W * 0.5) / S * 1.03, hh = (V.H * 0.5) / S * 1.03;
          lv = { cx: P[0], cy: P[1], hw, hh, tw: Math.ceil(V.W * 1.03 * V.rs * q), th: Math.ceil(V.H * 1.03 * V.rs * q), feather: false };
        } else {
          const R = V.rEye * 1.3, hs = R / S, n = Math.ceil(2 * R * V.rs * q);
          lv = { cx: 0, cy: 0, hw: hs, hh: hs, tw: n, th: n, feather: true };
        }
        lv.z = z; lv.k = k; lv.pyr = this; lv.canvas = null; lv.ctx = null; lv.state = 0; lv.tiles = null; lv.next = 0;
        this.levels.push(lv);
      }
    }
    release(lv) {
      if (lv.canvas) N.freeCanvas(lv.canvas);
      lv.canvas = null; lv.ctx = null; lv.state = 0; lv.tiles = null; lv.next = 0;
    }
    releaseAll() { for (const lv of this.levels) this.release(lv); }
    // run one unit of work on a level; returns true when level finished
    work(lv) {
      if (!lv.canvas) {
        lv.canvas = N.mkCanvas(lv.tw, lv.th);
        lv.ctx = lv.canvas.getContext('2d');
        lv.tiles = [];
        for (let y = 0; y < lv.th; y += TILE) for (let x = 0; x < lv.tw; x += TILE) lv.tiles.push([x, y, Math.min(TILE, lv.tw - x), Math.min(TILE, lv.th - y)]);
        // centre tiles first
        const cx = lv.tw / 2, cy = lv.th / 2;
        lv.tiles.sort((a, b) => Math.hypot(a[0] + a[2] / 2 - cx, a[1] + a[3] / 2 - cy) - Math.hypot(b[0] + b[2] / 2 - cx, b[1] + b[3] / 2 - cy));
        lv.next = 0;
        lv.state = 1;
      }
      const ctx = lv.ctx;
      if (lv.next < lv.tiles.length) {
        // each tile is drawn on a small scratch canvas (so clips, blurs and
        // blend modes only ever touch tile-sized buffers), then copied in place
        const t = lv.tiles[lv.next++];
        const sc = lv.tw / (2 * lv.hw);
        const ox = lv.cx - lv.hw, oy = lv.cy - lv.hh;
        const tc = tileCtx();
        tc.setTransform(1, 0, 0, 1, 0, 0);
        tc.clearRect(0, 0, TILE, TILE);
        tc.save();
        tc.beginPath();
        tc.rect(0, 0, t[2], t[3]);
        tc.clip();
        tc.setTransform(sc, 0, 0, sc, -ox * sc - t[0], -oy * sc - t[1]);
        const m = 2 / sc; // small overlap margin in world units
        const wrect = { x0: ox + t[0] / sc - m, y0: oy + t[1] / sc - m, x1: ox + (t[0] + t[2]) / sc + m, y1: oy + (t[1] + t[3]) / sc + m };
        this.draw(tc, wrect, sc, lv);
        tc.restore();
        ctx.drawImage(tc.canvas, 0, 0, t[2], t[3], t[0], t[1], t[2], t[3]);
        return false;
      }
      if (lv.feather) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'destination-in';
        const r = lv.tw / 2;
        const g = ctx.createRadialGradient(r, r, r * 0.785, r, r, r * 0.985);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, lv.tw, lv.th);
        ctx.restore();
      }
      lv.state = 2;
      lv.tiles = null;
      return true;
    }
    // draw best available levels for zoom z, camera P
    render(ctx, V, z, P) {
      const L = this.levels;
      let base = -1;
      for (let k = 0; k < L.length; k++) if (L[k].state === 2 && L[k].z <= z + 0.02) base = k;
      if (base < 0) for (let k = 0; k < L.length; k++) if (L[k].state === 2) { base = k; break; }
      if (base < 0) return false;
      const S = V.k0 * Math.exp(z);
      const list = [];
      if (this.fullBase && z < this.fullBaseUntil && L[0].state === 2 && base !== 0) list.push(L[0]);
      for (let k = base; k < L.length; k++) {
        const lv = L[k];
        if (lv.state !== 2) continue;
        if (k > base && lv.z > z + 0.8) break;
        list.push(lv);
      }
      for (const lv of list) {
        const x = V.cx + (lv.cx - lv.hw - P[0]) * S, y = V.cy + (lv.cy - lv.hh - P[1]) * S;
        ctx.drawImage(lv.canvas, x, y, 2 * lv.hw * S, 2 * lv.hh * S);
      }
      return list.length;
    }
    readyAt(z) {
      for (const lv of this.levels) if (lv.z <= z + 0.02 && lv.z > z - Math.LN2 - 0.02 && lv.state === 2) return true;
      return false;
    }
  }
  N.Pyramid = Pyramid;

  // Scheduler: keeps the levels near the current zoom generated.
  N.Scheduler = class {
    constructor() { this.pyrs = []; this.jobMs = 0; this.jobCount = 0; this.maxJobMs = 0; }
    add(p) { this.pyrs.push(p); }
    step(z, dir, budget) {
      const cand = [];
      for (const p of this.pyrs) {
        for (const lv of p.levels) {
          const d = lv.z - z;
          const pinned = lv.k === 0;
          const lo = dir < 0 ? -2.4 : -1.05, hi = dir < 0 ? 0.9 : 2.0;
          const need = pinned || (d > lo && d < hi);
          if (need) {
            if (lv.state < 2) cand.push([Math.abs(d - 0.35 * (dir < 0 ? -1 : 1)) - (lv.state === 1 ? 0.2 : 0), lv]);
          } else if (lv.state > 0) p.release(lv);
        }
      }
      if (!cand.length) return 0;
      cand.sort((a, b) => a[0] - b[0]);
      const t0 = performance.now();
      let n = 0;
      while (cand.length) {
        const lv = cand[0][1];
        const s = performance.now();
        const done = lv.pyr.work(lv);
        const e = performance.now() - s;
        this.jobMs += e; this.jobCount++; if (e > this.maxJobMs) this.maxJobMs = e;
        n++;
        if (done) cand.shift();
        if (performance.now() - t0 > budget) break;
      }
      return n;
    }
    pending(z) {
      let c = 0;
      for (const p of this.pyrs) for (const lv of p.levels) {
        const d = lv.z - z;
        if ((lv.k === 0 || (d > -1.05 && d < 2.0)) && lv.state < 2) c++;
      }
      return c;
    }
  };
})();
