'use strict';
/* =========================================================
   f63 とびだすえほん — core utilities
   数学・色キャッシュ・2D図形・アート（印刷面）の定義
   ========================================================= */
const D2R = Math.PI / 180;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOut = t => 1 - Math.pow(1 - t, 3);

const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vscl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const vmad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vlen = a => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
const vnorm = a => { const l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function RNG(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* ---------- 色：明るさ別の文字列をキャッシュ（毎フレームの文字列生成を避ける） ---------- */
const LEVELS = 96, BMAX = 1.5;
const WARM = [1.0, 0.972, 0.915];          // 電球色ぎみのランプ
const Colors = { list: [], map: new Map(), cache: [] };
function col(css) {
  let id = Colors.map.get(css);
  if (id !== undefined) return id;
  let r = 0, g = 0, b = 0, a = 1;
  if (css[0] === '#') {
    let h = css.slice(1);
    if (h.length === 3 || h.length === 4) h = h.split('').map(c => c + c).join('');
    r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16);
    if (h.length === 8) a = parseInt(h.slice(6, 8), 16) / 255;
  }
  id = Colors.list.length;
  Colors.list.push([r, g, b, Math.round(a * 1000) / 1000]);
  Colors.cache.push(new Array(LEVELS));
  Colors.map.set(css, id);
  return id;
}
function shade(id, bright) {
  let L = (bright / BMAX * (LEVELS - 1) + 0.5) | 0;
  if (L < 0) L = 0; else if (L >= LEVELS) L = LEVELS - 1;
  const arr = Colors.cache[id];
  let s = arr[L];
  if (s === undefined) {
    const c = Colors.list[id], k = L / (LEVELS - 1) * BMAX;
    const r = Math.min(255, Math.round(c[0] * k * WARM[0]));
    const g = Math.min(255, Math.round(c[1] * k * WARM[1]));
    const b = Math.min(255, Math.round(c[2] * k * WARM[2]));
    s = c[3] < 1 ? 'rgba(' + r + ',' + g + ',' + b + ',' + c[3] + ')' : 'rgb(' + r + ',' + g + ',' + b + ')';
    arr[L] = s;
  }
  return s;
}

/* ---------- 2D 図形（すべて [[x,y],...] の配列, y は上向き） ---------- */
function segN(r) { return Math.max(10, Math.min(30, Math.round(r * 130))); }
const S = {
  rect: (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]],
  poly: (...a) => { const p = []; for (let i = 0; i < a.length; i += 2) p.push([a[i], a[i + 1]]); return p; },
  ell: (cx, cy, rx, ry, n) => {
    n = n || segN(Math.max(rx, ry)); const p = [];
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; p.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
    return p;
  },
  circ: (cx, cy, r, n) => S.ell(cx, cy, r, r, n),
  arc: (cx, cy, rx, ry, a0, a1, n) => {
    const p = []; n = n || 10;
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; p.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
    return p;
  },
  // 下辺 (x,y) 幅 w 高さ h（上が半円）
  arch: (x, y, w, h, n) => {
    n = n || 8; const r = w / 2, cy = y + h - r; const p = [[x, y], [x + w, y]];
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI; p.push([x + r + Math.cos(a) * r, cy + Math.sin(a) * r]); }
    return p;
  },
  // でこぼこの丸（雲・木の葉）
  blob: (cx, cy, rx, ry, seed, amp, n, flat) => {
    const r = RNG(seed); const p1 = r() * 6.28, p2 = r() * 6.28, p3 = r() * 6.28;
    const f1 = 5 + ((r() * 3) | 0), f2 = 9 + ((r() * 3) | 0);
    n = n || 36; amp = amp === undefined ? 0.1 : amp; const p = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      let k = 1 + amp * (0.65 * Math.abs(Math.sin(f1 * a / 2 + p1)) + 0.35 * Math.sin(f2 * a + p2) * 0.5 + 0.2 * Math.sin(3 * a + p3)) - amp * 0.5;
      let y = Math.sin(a) * ry * k;
      if (flat && y < -ry * flat) y = -ry * flat;
      p.push([cx + Math.cos(a) * rx * k, cy + y]);
    }
    return p;
  },
  star: (cx, cy, r1, r2, k, rot) => {
    k = k || 5; rot = rot || Math.PI / 2; const p = [];
    for (let i = 0; i < k * 2; i++) { const r = i % 2 ? r2 : r1; const a = rot + i * Math.PI / k; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
    return p;
  },
  rrect: (x, y, w, h, r, n) => {
    n = n || 4; const p = [];
    const cs = [[x + w - r, y + r, -Math.PI / 2], [x + w - r, y + h - r, 0], [x + r, y + h - r, Math.PI / 2], [x + r, y + r, Math.PI]];
    for (const [cx, cy, a0] of cs) for (let i = 0; i <= n; i++) { const a = a0 + i / n * Math.PI / 2; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
    return p;
  },
  // 点列の変換
  tf: (p, ox, oy, sx, sy, rot) => {
    sy = sy === undefined ? sx : sy; const c = Math.cos(rot || 0), s = Math.sin(rot || 0);
    return p.map(([x, y]) => { const X = x * sx, Y = y * sy; return [ox + X * c - Y * s, oy + X * s + Y * c]; });
  },
};

function polyArea(p) { let a = 0; for (let i = 0, n = p.length; i < n; i++) { const q = p[i], r = p[(i + 1) % n]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; }
function ccw(p) { return polyArea(p) < 0 ? p.slice().reverse() : p; }

// x=0 の線で多角形を切る（V字折りの左右の翼に分けるため）
function clipPolyX(poly, side) {
  const out = [], n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const ia = side * a[0] >= 0, ib = side * b[0] >= 0;
    if (ia) out.push(a);
    if (ia !== ib) { const t = a[0] / (a[0] - b[0]); out.push([0, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
function clipLineX(line, side) {
  const res = []; let cur = [];
  for (let i = 0; i < line.length; i++) {
    const p = line[i], ip = side * p[0] >= 0;
    if (i > 0) {
      const q = line[i - 1], iq = side * q[0] >= 0;
      if (ip !== iq) {
        const t = q[0] / (q[0] - p[0]); const m = [0, q[1] + (p[1] - q[1]) * t];
        if (iq) { cur.push(m); res.push(cur); cur = []; } else cur = [m];
      }
    }
    if (ip) cur.push(p);
  }
  if (cur.length > 1) res.push(cur);
  return res.filter(l => l.length > 1);
}

// 一般の半平面 (axis 0:x 1:y) で切る。keep: sign*(p[axis]-v) >= 0 を残す
function clipPolyHalf(poly, axis, v, sign) {
  const out = [], n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const ia = sign * (a[axis] - v) >= 0, ib = sign * (b[axis] - v) >= 0;
    if (ia) out.push(a);
    if (ia !== ib) {
      const t = (v - a[axis]) / (b[axis] - a[axis]);
      const m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; m[axis] = v; out.push(m);
    }
  }
  return out;
}
function clipLineHalf(line, axis, v, sign) {
  const res = []; let cur = [];
  for (let i = 0; i < line.length; i++) {
    const p = line[i], ip = sign * (p[axis] - v) >= 0;
    if (i > 0) {
      const q = line[i - 1], iq = sign * (q[axis] - v) >= 0;
      if (ip !== iq) {
        const t = (v - q[axis]) / (p[axis] - q[axis]);
        const m = [q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t]; m[axis] = v;
        if (iq) { cur.push(m); res.push(cur); cur = []; } else cur = [m];
      }
    }
    if (ip) cur.push(p);
  }
  if (cur.length > 1) res.push(cur);
  return res.filter(l => l.length > 1);
}

/* ---------- Art：紙に印刷された絵（レイヤー）と切り抜き形状（outline） ---------- */
class Art {
  constructor() { this.L = []; this.O = []; }
  static norm(p) { return (p.length && typeof p[0][0] === 'number') ? [p] : p; }
  // 塗り（opt.em: 発光=照明の影響なし, opt.gold: 金箔）
  fill(c, p, opt) {
    p = Art.norm(p).filter(q => q.length >= 3).map(ccw);
    if (p.length) this.L.push({ k: 0, c: col(c), p, em: opt && opt.em ? 1 : 0, gold: opt && opt.gold ? 1 : 0 });
    return this;
  }
  line(c, w, p, opt) {
    p = Art.norm(p).filter(q => q.length >= 2);
    if (p.length) this.L.push({ k: 1, c: col(c), w, p, closed: !!(opt && opt.closed), em: opt && opt.em ? 1 : 0, gold: opt && opt.gold ? 1 : 0 });
    return this;
  }
  out(p) { for (const q of Art.norm(p)) if (q.length >= 3) this.O.push(ccw(q)); return this; }
  sil(c, p, opt) { this.fill(c, p, opt); this.out(p); return this; }
  clipX(side) {
    const a = new Art();
    for (const l of this.L) {
      const np = [];
      for (const q of l.p) {
        if (l.k === 0) { const r = clipPolyX(q, side); if (r.length >= 3 && Math.abs(polyArea(r)) > 1e-9) np.push(r); }
        else for (const r of clipLineX(q, side)) np.push(r);
      }
      if (np.length) a.L.push(Object.assign({}, l, { p: np }));
    }
    for (const q of this.O) { const r = clipPolyX(q, side); if (r.length >= 3 && Math.abs(polyArea(r)) > 1e-9) a.O.push(r); }
    return a;
  }
  // 長方形 [x0,x1]×[y0,y1] の外を切り落とす（印刷がページからはみ出さないように）
  clipRect(x0, y0, x1, y1) {
    const planes = [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]];
    const a = new Art();
    for (const l of this.L) {
      let ps = l.p;
      for (const [ax, v, sg] of planes) {
        const np = [];
        for (const q of ps) {
          if (l.k === 0) { const r = clipPolyHalf(q, ax, v, sg); if (r.length >= 3 && Math.abs(polyArea(r)) > 1e-9) np.push(r); }
          else for (const r of clipLineHalf(q, ax, v, sg)) np.push(r);
        }
        ps = np;
      }
      if (ps.length) a.L.push(Object.assign({}, l, { p: ps }));
    }
    a.O = this.O.slice();
    return a;
  }
  // 描画用に Float32Array へ詰める。同じ色の連続レイヤーは1回の fill にまとめる
  compile() {
    const pts = [];
    const add = q => { const st = pts.length / 2; for (const pt of q) pts.push(pt[0], pt[1]); return [st, q.length]; };
    const layers = [];
    for (const l of this.L) {
      const polys = l.p.map(add);
      const prev = layers[layers.length - 1];
      if (prev && prev.k === l.k && prev.c === l.c && prev.em === l.em && prev.gold === l.gold && prev.w === (l.w || 0) && prev.closed === !!l.closed) {
        prev.polys.push(...polys);
      } else layers.push({ k: l.k, c: l.c, w: l.w || 0, em: l.em, gold: l.gold, closed: !!l.closed, polys });
    }
    const outline = this.O.map(add);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const q of this.O) for (const [x, y] of q) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    // 影・前後判定用に輪郭の代表点（多すぎる場合は間引く）
    const keyIdx = [];
    let total = 0; for (const [, c] of outline) total += c;
    const stride = Math.max(1, Math.floor(total / 48));
    for (const [st, c] of outline) for (let i = 0; i < c; i += stride) keyIdx.push(st + i);
    return {
      pts: new Float32Array(pts), n: pts.length / 2, layers, outline,
      sp: new Float32Array(pts.length), keyIdx: Int32Array.from(keyIdx),
      bounds: [x0, y0, x1, y1],
    };
  }
}
