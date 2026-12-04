/* f66 ハスの葉の水玉 — plain Canvas 2D, no external assets. */
(() => {
'use strict';

// ============================================================
// utilities
// ============================================================
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; };

const QS = new URLSearchParams(location.search);
const SEED = QS.has('seed') ? (parseInt(QS.get('seed'), 10) | 0) : ((Math.random() * 2147483647) | 0);
const rand = mulberry32(SEED);
const DEBUG = QS.has('debug');
const ADAPTIVE = !QS.has('q');                 // ?q=1 pins the render quality (for tests)

// ============================================================
// world constants  (leaf radius = 1 unit)
// ============================================================
const PHI = 0.52;                         // camera tilt from vertical (~30deg)
const COSP = Math.cos(PHI), SINP = Math.sin(PHI);
const G = 22;                             // gravity, leaf-radii / s^2
const MAX_TILT = 0.18;                    // sin of max leaf tilt from a finger
const RIM = 0.94;                         // drops stay inside this radius
const FLAT = 0.083;                       // flattening length of big drops
const A_FINAL = 0.2;                      // footprint radius of the final drop
const LIGHT = (() => { const x = -0.42, y = 0.5, z = 0.76, l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; })();
// shadow direction in leaf plane (away from light)
const SHD = (() => { const l = Math.hypot(LIGHT[0], LIGHT[1]); return [-LIGHT[0] / l, -LIGHT[1] / l, l / LIGHT[2]]; })();

const cOf = (a) => a / Math.sqrt(1 + (a / FLAT) * (a / FLAT));   // half height
const vOf = (a) => 4.18879 * a * a * cOf(a);                       // volume
function aOf(V) {
  let lo = 0, hi = 0.6;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) * 0.5; if (vOf(m) < V) lo = m; else hi = m; }
  return (lo + hi) * 0.5;
}
const VREF = vOf(A_FINAL);                // the water of one ordinary pearl

// ---- coloured water: 3 pigments (0 pink morning-glory, 1 yellow, 2 blue), mixed by volume ----
const POT_RGB = [[255, 96, 168], [255, 206, 48], [66, 140, 255]];
const FILT = [[1, 0.2, 0.52], [0.97, 0.86, 0.12], [0.16, 0.5, 1]];   // subtractive-ish filters
function fracRGB(f) {
  const o = [0, 0, 0];
  for (let k = 0; k < 3; k++) o[k] = 255 * Math.pow(FILT[0][k], f[0]) * Math.pow(FILT[1][k], f[1]) * Math.pow(FILT[2][k], f[2]);
  return o;
}
// colour of a pigment vector: null when (almost) clear
function colOf(p) {
  const sum = p[0] + p[1] + p[2];
  const s = 1 - Math.exp(-2.5 * sum);
  if (s < 0.05) return null;
  const f = [p[0] / sum, p[1] / sum, p[2] / sum];
  const q = f.map((x) => Math.round(x * 4));
  let qs = q[0] + q[1] + q[2];
  if (!qs) { const i = f.indexOf(Math.max(...f)); q[i] = 1; qs = 1; }
  let rgb = fracRGB([q[0] / qs, q[1] / qs, q[2] / qs]);
  const mud = f[0] > 0.16 && f[1] > 0.16 && f[2] > 0.16;
  if (mud) rgb = [lerp(rgb[0], 158, 0.75), lerp(rgb[1], 98, 0.75), lerp(rgb[2], 50, 0.75)];   // all three: muddy cocoa
  return { rgb, s, key: q.join(''), mud, f };
}
const rgbStr = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

// ============================================================
// canvas & sizing
// ============================================================
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d', { alpha: false });
let W = 0, H = 0, SCALE = 1, QUALITY = QS.has('q') ? clamp(parseFloat(QS.get('q')) || 1, 0.4, 1) : 1;
let RPX = 1, CX = 0, CY = 0, RCSS = 1, CXCSS = 0, CYCSS = 0;
let bgCanvas = null;

function resize() {
  W = Math.max(1, window.innerWidth); H = Math.max(1, window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let s = dpr * QUALITY;
  const maxPx = 3.8e6;                     // cap for big iPads (12.9": ~1.6x instead of 2x)
  if (W * H * s * s > maxPx) s = Math.sqrt(maxPx / (W * H));
  SCALE = s;
  canvas.width = Math.round(W * s); canvas.height = Math.round(H * s);
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  RCSS = Math.min(W * 0.47, (H * 0.455) / COSP);
  CXCSS = W * 0.5; CYCSS = H * 0.505;
  RPX = RCSS * SCALE; CX = CXCSS * SCALE; CY = CYCSS * SCALE;
  layoutTools();
  if (bgCanvas) { bgCanvas.width = 0; bgCanvas.height = 0; }   // iOS frees canvas memory late
  bgCanvas = buildBackground();
}

// ============================================================
// leaf texture
// ============================================================
let leafTex = null, leafPath = null, TEX = 1024, TC = 512, TR = 500;
const VEIN = { n: 0, ang: [], fork: [], spread: [], sub: [] };
const EDGE_LUT = new Float32Array(1024);

function edgeAt(theta) {
  let k = ((theta / TAU) * 1024) | 0; k = ((k % 1024) + 1024) % 1024;
  return EDGE_LUT[k];
}

function buildLeaf() {
  // size the texture for the larger of the two orientations so rotating the iPad stays sharp
  const a = Math.max(W, H), b = Math.min(W, H);
  const rMax = Math.max(Math.min(a * 0.47, (b * 0.455) / COSP), Math.min(b * 0.47, (a * 0.455) / COSP));
  const want = rMax * 2 * SCALE;
  TEX = want > 1500 ? 2048 : want > 900 ? 1536 : 1024;
  TC = TEX / 2; TR = TC * 0.985;
  const lr = mulberry32(6606);

  // wavy margin
  const ph = [lr() * TAU, lr() * TAU, lr() * TAU, lr() * TAU];
  for (let k = 0; k < 1024; k++) {
    const t = (k / 1024) * TAU;
    EDGE_LUT[k] = 0.972 + 0.009 * Math.sin(7 * t + ph[0]) + 0.006 * Math.sin(12 * t + ph[1])
      + 0.004 * Math.sin(19 * t + ph[2]) + 0.002 * Math.sin(31 * t + ph[3]);
  }
  // veins
  const N = 21; VEIN.n = N; VEIN.ang = []; VEIN.fork = []; VEIN.spread = []; VEIN.sub = [];
  for (let i = 0; i < N; i++) {
    VEIN.ang.push(((i + (lr() - 0.5) * 0.4) / N) * TAU + 0.11);
    VEIN.fork.push(0.46 + lr() * 0.24);
    VEIN.spread.push((TAU / N) * (0.2 + lr() * 0.08));
    VEIN.sub.push(0.8 + lr() * 0.08);
  }
  VEIN.ang.sort((a, b) => a - b);
  const secIdx = new Int16Array(2048);
  for (let k = 0; k < 2048; k++) {
    const t = (k / 2048) * TAU; let idx = N - 1;
    for (let i = 0; i < N; i++) if (VEIN.ang[i] <= t) idx = i;
    secIdx[k] = idx;
  }

  // ---- base layer (per-pixel lighting) at half resolution ----
  const B = TEX >> 1, bc = B / 2, br = bc * 0.985;
  const nc = mk(B, B), nx = nc.getContext('2d');
  nx.fillStyle = '#000'; nx.fillRect(0, 0, B, B);
  nx.globalCompositeOperation = 'lighter';
  nx.imageSmoothingEnabled = true; nx.imageSmoothingQuality = 'high';
  for (const [cells, ch] of [[7, 0], [18, 1], [52, 2]]) {
    const t = mk(cells, cells), tx = t.getContext('2d'), id = tx.createImageData(cells, cells);
    for (let i = 0; i < cells * cells; i++) { id.data[i * 4 + ch] = (lr() * 255) | 0; id.data[i * 4 + 3] = 255; }
    tx.putImageData(id, 0, 0);
    nx.drawImage(t, 0, 0, B, B);
  }
  const nd = nx.getImageData(0, 0, B, B).data;
  nc.width = 0; nc.height = 0;

  const hf = new Float32Array(B * B);
  const ang = VEIN.ang, fork = VEIN.fork, spread = VEIN.spread;
  for (let y = 0; y < B; y++) {
    const v = (bc - (y + 0.5)) / br;
    for (let x = 0; x < B; x++) {
      const u = (x + 0.5 - bc) / br;
      const rho = Math.sqrt(u * u + v * v);
      const p = y * B + x;
      if (rho > 1.03) { hf[p] = 0.06; continue; }
      let th = Math.atan2(v, u); if (th < 0) th += TAU;
      // ribs between veins (lamina bulges between radial veins)
      const i = secIdx[(((th / TAU) * 2048) | 0) & 2047];
      const j = (i + 1) % N;
      const a0 = ang[i];
      let a1 = ang[j]; if (j === 0) a1 += TAU;
      let tt = th; if (tt < a0) tt += TAU;
      const s0 = rho > fork[i] ? spread[i] * (rho - fork[i]) / (1 - fork[i]) : 0;
      const s1 = rho > fork[j] ? spread[j] * (rho - fork[j]) / (1 - fork[j]) : 0;
      const left = a0 + s0, right = a1 - s1;
      let f, w;
      if (tt < left) { w = 2 * s0; f = w > 1e-5 ? (tt - (a0 - s0)) / w : 0.5; }
      else if (tt > right) { w = 2 * s1; f = w > 1e-5 ? (tt - (a1 - s1)) / w : 0.5; }
      else { w = right - left; f = (tt - left) / w; }
      const arc = Math.min(w * rho, 0.16);
      const rib = 0.032 * arc * Math.sin(Math.PI * clamp(f, 0, 1)) * smooth(0.05, 0.25, rho);
      let h = 0.05 * rho * rho + rib;
      if (rho > 0.84) { const q = (rho - 0.84) / 0.16; h += 0.045 * q * q * (0.75 + 0.25 * Math.sin(7 * th + 0.7)); }
      // the outer lamina undulates up and down
      if (rho > 0.55) { const q = (rho - 0.55) / 0.45; h += q * q * (0.018 * Math.sin(6 * th + 1.1) + 0.01 * Math.sin(9 * th + 2.6)); }
      const n1 = nd[p * 4] / 255, n2 = nd[p * 4 + 1] / 255, n3 = nd[p * 4 + 2] / 255;
      h += (n1 - 0.5) * 0.03 + (n2 - 0.5) * 0.008 + (n3 - 0.5) * 0.0016;
      hf[p] = h;
    }
  }

  // colour ramp by radius
  const ramp = new Float32Array(257 * 3);
  const stops = [
    [0.00, 196, 200, 134], [0.05, 170, 188, 110], [0.13, 112, 150, 82], [0.30, 72, 124, 74],
    [0.55, 58, 112, 68], [0.82, 54, 104, 62], [0.93, 64, 108, 58], [1.00, 84, 114, 56],
  ];
  for (let k = 0; k <= 256; k++) {
    const r = k / 256; let s = 0;
    while (s < stops.length - 2 && stops[s + 1][0] < r) s++;
    const A = stops[s], Bs = stops[s + 1];
    const t = smooth(A[0], Bs[0], r);
    ramp[k * 3] = lerp(A[1], Bs[1], t); ramp[k * 3 + 1] = lerp(A[2], Bs[2], t); ramp[k * 3 + 2] = lerp(A[3], Bs[3], t);
  }
  const Lx = LIGHT[0], Ly = LIGHT[1], Lz = LIGHT[2];
  let Hx = Lx, Hy = Ly - SINP, Hz = Lz + COSP; { const l = Math.hypot(Hx, Hy, Hz); Hx /= l; Hy /= l; Hz /= l; }
  const base = mk(B, B), bx = base.getContext('2d');
  const img = bx.createImageData(B, B), D = img.data;
  const inv2 = br / 2;
  for (let y = 1; y < B - 1; y++) {
    const v = (bc - (y + 0.5)) / br;
    for (let x = 1; x < B - 1; x++) {
      const u = (x + 0.5 - bc) / br;
      const rho = Math.sqrt(u * u + v * v);
      if (rho > 1.0) continue;
      const p = y * B + x;
      const dhdu = (hf[p + 1] - hf[p - 1]) * inv2;
      const dhdv = (hf[p - B] - hf[p + B]) * inv2;
      let nX = -dhdu, nY = -dhdv, nZ = 1; const nl = 1 / Math.sqrt(nX * nX + nY * nY + 1); nX *= nl; nY *= nl; nZ *= nl;
      const dif = Math.max(0, nX * Lx + nY * Ly + nZ * Lz);
      let sp = Math.max(0, nX * Hx + nY * Hy + nZ * Hz); sp *= sp; sp *= sp; sp *= sp; sp *= sp; // ^16
      const k = Math.min(256, (rho * 256) | 0);
      const n1 = nd[p * 4] / 255 - 0.5, n2 = nd[p * 4 + 1] / 255 - 0.5, n3 = nd[p * 4 + 2] / 255 - 0.5;
      let r = ramp[k * 3] + n1 * 22 + n2 * 8, g = ramp[k * 3 + 1] + n1 * 12 + n2 * 6, b = ramp[k * 3 + 2] - n1 * 8 + n3 * 4;
      // glaucous bloom (powdery blue-grey haze)
      const bloom = 0.085 + 0.07 * n2;
      r = lerp(r, 150, bloom); g = lerp(g, 178, bloom); b = lerp(b, 174, bloom);
      const shade = 0.38 + 0.76 * dif;
      const grain = 1 + (lr() - 0.5) * 0.06;
      const ed = smooth(0.9, 1.0, rho / edgeAt(Math.atan2(v, u)));
      const e = (1 - 0.16 * ed) * grain;
      r = (r * shade + 205 * sp * 0.2) * e;
      g = (g * shade + 225 * sp * 0.2) * e;
      b = (b * shade + 220 * sp * 0.2) * e;
      const q = p * 4;
      D[q] = r; D[q + 1] = g; D[q + 2] = b; D[q + 3] = 255;
    }
  }
  bx.putImageData(img, 0, 0);

  const tex = mk(TEX, TEX), tx = tex.getContext('2d');
  tx.imageSmoothingEnabled = true; tx.imageSmoothingQuality = 'high';
  tx.drawImage(base, 0, 0, TEX, TEX);
  base.width = 0; base.height = 0;

  // leaf outline path in texture px
  leafPath = new Path2D();
  for (let k = 0; k <= 360; k++) {
    const t = (k / 360) * TAU, r = edgeAt(t) * TR;
    const X = TC + Math.cos(t) * r, Y = TC - Math.sin(t) * r;
    k ? leafPath.lineTo(X, Y) : leafPath.moveTo(X, Y);
  }
  leafPath.closePath();

  // ---- vector veins (crisp, full resolution) ----
  tx.save();
  tx.clip(leafPath);
  tx.translate(TC, TC); tx.scale(TR, -TR);
  tx.lineCap = 'round'; tx.lineJoin = 'round';
  const offx = -LIGHT[0] * 0.0022, offy = -LIGHT[1] * 0.0022;
  const strokeVein = (pts, w0, w1, pass) => {
    for (let s = 0; s < pts.length - 1; s++) {
      const t = s / (pts.length - 1);
      const w = lerp(w0, w1, t);
      tx.beginPath();
      if (pass === 0) {
        tx.moveTo(pts[s][0] + offx, pts[s][1] + offy); tx.lineTo(pts[s + 1][0] + offx, pts[s + 1][1] + offy);
        tx.lineWidth = w * 0.9; tx.strokeStyle = 'rgba(38,70,52,0.22)';
      } else if (pass === 1) {
        tx.moveTo(pts[s][0], pts[s][1]); tx.lineTo(pts[s + 1][0], pts[s + 1][1]);
        tx.lineWidth = w * 2.8; tx.strokeStyle = 'rgba(176,198,146,0.10)';
      } else {
        tx.moveTo(pts[s][0], pts[s][1]); tx.lineTo(pts[s + 1][0], pts[s + 1][1]);
        tx.lineWidth = w; tx.strokeStyle = 'rgba(196,212,160,0.42)';
      }
      tx.stroke();
    }
  };
  const veinPaths = [];
  for (let i = 0; i < N; i++) {
    const a = ang[i], rf = fork[i], spr = spread[i], rs = VEIN.sub[i];
    const wig = (lr() - 0.5) * 0.04;
    const main = [];
    for (let r = 0.035; r <= rf + 1e-6; r += 0.02) { const t = a + wig * Math.sin(r * 9); main.push([Math.cos(t) * r, Math.sin(t) * r]); }
    veinPaths.push([main, 0.0085, lerp(0.0085, 0.003, rf)]);
    for (const sg of [-1, 1]) {
      const br1 = [];
      const edgeR = 0.955;
      for (let r = rf; r <= edgeR; r += 0.02) {
        const t = a + wig * Math.sin(r * 9) + sg * spr * (r - rf) / (1 - rf);
        br1.push([Math.cos(t) * r, Math.sin(t) * r]);
      }
      veinPaths.push([br1, lerp(0.0085, 0.003, rf) * 0.8, 0.0016]);
      // sub-fork near the margin
      if (lr() < 0.85) {
        const t0 = a + sg * spr * (rs - rf) / (1 - rf);
        const sub = [];
        for (let r = rs; r <= 0.95; r += 0.015) {
          const t = t0 + wig * Math.sin(r * 9) + (sg * 0.5 + (lr() - 0.5) * 0.1) * spr * 0.9 * (r - rs) / (1 - rs) * 2;
          sub.push([Math.cos(t) * r, Math.sin(t) * r]);
        }
        if (sub.length > 1) veinPaths.push([sub, 0.0018, 0.001]);
      }
    }
  }
  for (let pass = 0; pass < 3; pass++) for (const [pts, w0, w1] of veinPaths) strokeVein(pts, w0, w1, pass);

  // faint reticulate veinlets: short arcs joining neighbouring veins near the margin
  tx.strokeStyle = 'rgba(190,206,160,0.10)'; tx.lineWidth = 0.0012;
  for (let i = 0; i < N; i++) {
    const a = ang[i], b = i + 1 < N ? ang[i + 1] : ang[0] + TAU;
    for (let r = 0.3; r < 0.93; r += 0.07 + lr() * 0.05) {
      const t0 = a + (b - a) * (0.1 + lr() * 0.1), t1 = b - (b - a) * (0.1 + lr() * 0.1);
      tx.beginPath();
      const rr = r + (lr() - 0.5) * 0.03;
      tx.arc(0, 0, rr, t0, t1);
      tx.stroke();
    }
  }

  // navel (where the stalk joins underneath)
  let g = tx.createRadialGradient(0.004, -0.004, 0, 0, 0, 0.06);
  g.addColorStop(0, 'rgba(214,214,160,0.95)'); g.addColorStop(0.35, 'rgba(200,206,150,0.75)');
  g.addColorStop(0.7, 'rgba(176,192,132,0.25)'); g.addColorStop(1, 'rgba(170,190,130,0)');
  tx.fillStyle = g; tx.beginPath(); tx.arc(0, 0, 0.06, 0, TAU); tx.fill();
  g = tx.createRadialGradient(0, 0, 0, 0, 0, 0.012);
  g.addColorStop(0, 'rgba(120,128,80,0.65)'); g.addColorStop(1, 'rgba(150,160,100,0)');
  tx.fillStyle = g; tx.beginPath(); tx.arc(0, 0, 0.012, 0, TAU); tx.fill();
  tx.restore();

  // crisp margin
  tx.globalCompositeOperation = 'destination-in';
  tx.fillStyle = '#000'; tx.fill(leafPath);
  tx.globalCompositeOperation = 'source-over';
  // thin margin line, light on far side (curl catches light)
  const eg = tx.createLinearGradient(TC - TR * 0.6, TC - TR, TC + TR * 0.6, TC + TR);
  eg.addColorStop(0, 'rgba(206,222,176,0.55)'); eg.addColorStop(0.5, 'rgba(120,150,100,0.35)'); eg.addColorStop(1, 'rgba(40,66,44,0.55)');
  tx.strokeStyle = eg; tx.lineWidth = TEX / 700; tx.stroke(leafPath);

  // fine grain (velvety micro-structure)
  const gt = mk(128, 128), gx = gt.getContext('2d'), gd = gx.createImageData(128, 128);
  for (let i = 0; i < 128 * 128; i++) {
    const l = lr() < 0.5 ? 0 : 255; gd.data[i * 4] = l; gd.data[i * 4 + 1] = l; gd.data[i * 4 + 2] = l;
    gd.data[i * 4 + 3] = (lr() * 22) | 0;
  }
  gx.putImageData(gd, 0, 0);
  tx.globalCompositeOperation = 'source-atop';
  tx.fillStyle = tx.createPattern(gt, 'repeat');
  tx.fillRect(0, 0, TEX, TEX);
  tx.globalCompositeOperation = 'source-over';
  // base level of soft sunlight (the rest is added at run time)
  tx.save(); tx.clip(leafPath); tx.globalCompositeOperation = 'lighter';
  tx.fillStyle = sunGradient(tx, SUN0); tx.fillRect(0, 0, TEX, TEX);
  tx.restore();
  // leaf thickness: the rim seen from slightly above, baked under the leaf
  tx.save(); tx.globalCompositeOperation = 'destination-over';
  tx.translate(0, TR * 0.0105); tx.fillStyle = '#28442f'; tx.fill(leafPath);
  tx.restore();
  leafTex = tex;
}

const SUN0 = 0.32;
function sunGradient(c, k) {
  const g = c.createRadialGradient(TC - TR * 0.45, TC - TR * 0.55, TR * 0.1, TC - TR * 0.2, TC - TR * 0.25, TR * 1.5);
  g.addColorStop(0, `rgba(64,56,26,${0.36 * k})`); g.addColorStop(0.6, `rgba(38,34,14,${0.18 * k})`); g.addColorStop(1, 'rgba(0,0,0,0)');
  return g;
}

// ============================================================
// sprites
// ============================================================
let dropSprites = [], shadowSprite = null, causticSprite = null, sparkSprite = null, glowSprite = null;

function halveChain(src, sizes) {
  const out = [src];
  let cur = src;
  while (cur.width > sizes) {
    const n = mk(cur.width / 2, cur.height / 2), x = n.getContext('2d');
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(cur, 0, 0, n.width, n.height);
    out.unshift(n); cur = n;
  }
  return out; // ascending size
}

function buildDropSprite(col, size) {
  const S = size || 256, c = mk(S, S), x = c.getContext('2d');
  const r = S / 2 - 1.5 * S / 256, cx = S / 2, cy = S / 2;
  x.save();
  x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.clip();
  // the bead acts as a lens: the leaf appears darker on top, the bright sky at the bottom;
  // the air film under a lotus drop mirrors light back, so most of it reads as silver
  let g = x.createLinearGradient(0, cy - r, 0, cy + r);
  if (col) {
    // coloured water: the body takes the colour, highlights stay white
    const k = (m, a) => rgbStr([col[0] * m, col[1] * m, col[2] * m], a);
    const w = (t, a) => rgbStr([lerp(col[0], 255, t), lerp(col[1], 255, t), lerp(col[2], 255, t)], a);
    g.addColorStop(0.0, k(0.32, 0.96)); g.addColorStop(0.3, k(0.62, 0.94));
    g.addColorStop(0.58, k(0.92, 0.93)); g.addColorStop(0.84, w(0.42, 0.97)); g.addColorStop(1.0, w(0.25, 0.97));
  } else {
    g.addColorStop(0.0, 'rgba(52,78,70,0.95)');
    g.addColorStop(0.26, 'rgba(92,120,110,0.9)');
    g.addColorStop(0.52, 'rgba(176,198,192,0.9)');
    g.addColorStop(0.8, 'rgba(238,246,243,0.97)');
    g.addColorStop(1.0, 'rgba(214,228,224,0.97)');
  }
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  // soft silver body sheen
  g = x.createRadialGradient(cx - r * 0.1, cy + r * 0.1, 0, cx, cy, r);
  const sh = col ? 0.4 : 1;
  g.addColorStop(0, `rgba(225,236,233,${0.25 * sh})`); g.addColorStop(0.7, `rgba(210,225,220,${0.12 * sh})`); g.addColorStop(1, 'rgba(210,225,220,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  // focused light inside, lower right
  g = x.createRadialGradient(cx + r * 0.22, cy + r * 0.5, 0, cx + r * 0.22, cy + r * 0.5, r * 0.55);
  g.addColorStop(0, 'rgba(255,255,246,0.95)'); g.addColorStop(0.45, 'rgba(252,253,244,0.4)'); g.addColorStop(1, 'rgba(250,252,240,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  // dark rim (refraction at the silhouette)
  g = x.createRadialGradient(cx, cy + r * 0.03, r * 0.7, cx, cy, r);
  g.addColorStop(0, 'rgba(16,36,30,0)'); g.addColorStop(0.62, 'rgba(16,36,30,0.22)'); g.addColorStop(0.9, 'rgba(12,30,26,0.6)'); g.addColorStop(1, 'rgba(8,22,18,0.92)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  // sky window reflection
  x.save(); x.translate(cx - r * 0.24, cy - r * 0.46); x.rotate(-0.42); x.scale(1, 0.5);
  g = x.createRadialGradient(0, 0, 0, 0, 0, r * 0.5);
  g.addColorStop(0, 'rgba(255,255,255,0.8)'); g.addColorStop(0.5, 'rgba(240,248,252,0.35)'); g.addColorStop(1, 'rgba(240,248,252,0)');
  x.fillStyle = g; x.beginPath(); x.arc(0, 0, r * 0.5, 0, TAU); x.fill();
  x.restore();
  // thin bright upper rim (fresnel)
  x.lineWidth = r * 0.045; x.strokeStyle = 'rgba(236,246,244,0.4)';
  x.beginPath(); x.arc(cx, cy, r * 0.955, Math.PI * 1.02, Math.PI * 1.7); x.stroke();
  // small secondary glint, lower right rim
  g = x.createRadialGradient(cx + r * 0.52, cy + r * 0.62, 0, cx + r * 0.52, cy + r * 0.62, r * 0.16);
  g.addColorStop(0, 'rgba(255,255,250,0.75)'); g.addColorStop(1, 'rgba(255,255,250,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  x.restore();
  // sun specular: crisp core + halo
  const spx = cx - r * 0.36, spy = cy - r * 0.47;
  g = x.createRadialGradient(spx, spy, 0, spx, spy, r * 0.26);
  g.addColorStop(0, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.beginPath(); x.arc(spx, spy, r * 0.26, 0, TAU); x.fill();
  x.fillStyle = '#fff'; x.beginPath(); x.ellipse(spx, spy, r * 0.11, r * 0.08, -0.5, 0, TAU); x.fill();
  return halveChain(c, 16);
}

// coloured sprites are made on demand (quantised hues) and kept
const colSpriteCache = new Map(), colGlowCache = new Map();
function colSprites(col) {
  let s = colSpriteCache.get(col.key);
  if (!s) { s = buildDropSprite(col.rgb, 128); colSpriteCache.set(col.key, s); }
  return s;
}
function colGlow(col) {
  let s = colGlowCache.get(col.key);
  if (!s) {
    const S = 64, c = mk(S, S), x = c.getContext('2d');
    const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    const w = (t, a) => rgbStr([lerp(col.rgb[0], 255, t), lerp(col.rgb[1], 255, t), lerp(col.rgb[2], 255, t)], a);
    g.addColorStop(0, w(0.35, 1)); g.addColorStop(0.35, w(0.1, 0.45)); g.addColorStop(1, w(0, 0));
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    s = c; colGlowCache.set(col.key, s);
  }
  return s;
}

function buildShadowSprite() {
  // x axis = away from light. drawn in leaf plane.
  const S = 128, c = mk(S, S), x = c.getContext('2d');
  x.translate(S / 2, S / 2);
  let g = x.createRadialGradient(-S * 0.08, 0, 0, -S * 0.04, 0, S * 0.5);
  g.addColorStop(0, 'rgba(6,22,12,0.72)'); g.addColorStop(0.5, 'rgba(8,26,14,0.5)'); g.addColorStop(0.8, 'rgba(10,30,18,0.16)'); g.addColorStop(1, 'rgba(10,30,18,0)');
  x.fillStyle = g; x.fillRect(-S / 2, -S / 2, S, S);
  return c;
}

function buildCausticSprite() {
  // the bead focuses light into a bright spot inside its own shadow
  const S = 64, c = mk(S, S), x = c.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,250,210,0.9)'); g.addColorStop(0.35, 'rgba(230,240,180,0.35)'); g.addColorStop(1, 'rgba(200,230,160,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  return c;
}

function buildSparkSprite() {
  const S = 128, c = mk(S, S), x = c.getContext('2d');
  x.translate(S / 2, S / 2);
  x.globalCompositeOperation = 'lighter';
  for (const rot of [0, Math.PI / 2]) {
    x.save(); x.rotate(rot + 0.35);
    const g = x.createLinearGradient(-S / 2, 0, S / 2, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.ellipse(0, 0, S / 2, S * 0.018, 0, 0, TAU); x.fill();
    x.restore();
  }
  const g = x.createRadialGradient(0, 0, 0, 0, 0, S * 0.16);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,252,236,0.45)'); g.addColorStop(1, 'rgba(255,252,236,0)');
  x.fillStyle = g; x.fillRect(-S / 2, -S / 2, S, S);
  return c;
}

function buildGlowSprite() {
  const S = 128, c = mk(S, S), x = c.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.5)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  return c;
}

// ============================================================
// background: pond water + out-of-focus neighbour leaves
// ============================================================
function buildBackground() {
  const f = Math.max(2, canvas.width / 320);
  const w = Math.ceil(canvas.width / f), h = Math.ceil(canvas.height / f);
  const c = mk(w, h), x = c.getContext('2d');
  const br = mulberry32(919);
  let g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#41605a'); g.addColorStop(0.35, '#25423d'); g.addColorStop(1, '#0d1f1b');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  // soft sky reflections on the water
  for (let i = 0; i < 6; i++) {
    const px = br() * w, py = br() * h * 0.45, rr = (0.15 + br() * 0.25) * w;
    g = x.createRadialGradient(px, py, 0, px, py, rr);
    g.addColorStop(0, 'rgba(190,212,208,0.1)'); g.addColorStop(1, 'rgba(190,212,208,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  }
  const R = RPX / f, cx = CX / f, cy = CY / f;
  // neighbour leaves (out of focus)
  const others = [
    [-1.05, -0.95, 0.85, 0.2], [1.15, -0.9, 0.7, 1.4], [-1.25, 0.55, 0.95, 2.2],
    [1.3, 0.75, 1.0, 0.9], [0.1, -1.55, 0.9, 2.9], [-0.4, 1.6, 1.0, 4.0], [1.9, -0.1, 0.8, 3.3], [-1.95, -0.1, 0.75, 5.1],
  ];
  for (const [ox, oy, s, rot] of others) {
    const X = cx + ox * R, Y = cy + oy * R * COSP * 1.15, rx = R * s, ry = R * s * COSP;
    x.save(); x.translate(X, Y);
    g = x.createRadialGradient(-rx * 0.2, -ry * 0.3, 0, 0, 0, rx);
    g.addColorStop(0, 'rgba(76,110,78,0.96)'); g.addColorStop(0.7, 'rgba(52,86,60,0.96)'); g.addColorStop(1, 'rgba(38,66,46,0.96)');
    x.fillStyle = g;
    x.beginPath(); x.ellipse(0, 0, rx, ry, 0, 0, TAU); x.fill();
    // a few veins hint
    x.strokeStyle = 'rgba(140,168,124,0.1)'; x.lineWidth = Math.max(1, rx * 0.025);
    for (let k = 0; k < 14; k++) { const t = rot + (k / 14) * TAU; x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(t) * rx * 0.95, Math.sin(t) * ry * 0.95); x.stroke(); }
    // blurry glints of drops on far leaves
    for (let k = 0; k < 5; k++) {
      const t = br() * TAU, q = Math.sqrt(br()) * 0.8;
      const gx = Math.cos(t) * rx * q, gy = Math.sin(t) * ry * q, gr = Math.max(1.5, rx * (0.02 + br() * 0.03));
      g = x.createRadialGradient(gx, gy, 0, gx, gy, gr);
      g.addColorStop(0, 'rgba(235,245,240,0.55)'); g.addColorStop(1, 'rgba(235,245,240,0)');
      x.fillStyle = g; x.beginPath(); x.arc(gx, gy, gr, 0, TAU); x.fill();
    }
    x.restore();
  }
  // the main leaf's own soft shadow on the water
  x.save(); x.translate(cx + R * 0.09, cy + R * 0.08); x.scale(1, COSP);
  g = x.createRadialGradient(0, 0, R * 0.7, 0, 0, R * 1.12);
  g.addColorStop(0, 'rgba(0,8,6,0.55)'); g.addColorStop(1, 'rgba(0,8,6,0)');
  x.fillStyle = g; x.beginPath(); x.arc(0, 0, R * 1.12, 0, TAU); x.fill();
  x.restore();
  // darken to give depth (vignette)
  g = x.createRadialGradient(cx, cy, R * 0.6, cx, cy, Math.hypot(w, h) * 0.62);
  g.addColorStop(0, 'rgba(0,10,8,0.1)'); g.addColorStop(1, 'rgba(0,10,8,0.7)');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  // pre-scale once to the canvas size so each frame is a plain 1:1 copy
  const full = mk(canvas.width, canvas.height), fx = full.getContext('2d');
  fx.imageSmoothingEnabled = true; fx.imageSmoothingQuality = 'high';
  fx.drawImage(c, 0, 0, w * f, h * f);
  c.width = 0; c.height = 0;
  return full;
}

// ============================================================
// audio (WebAudio synthesis only)
// ============================================================
const sfx = (() => {
  let ac = null, master = null, lastPlip = 0, noiseBuf = null;
  const ok = () => ac && ac.state === 'running';
  function unlock() {
    try {
      if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ac = new AC();
        master = ac.createGain(); master.gain.value = 0.7; master.connect(ac.destination);
        const b = ac.createBuffer(1, 1, 22050), s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start(0);
        noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
        const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ac.state === 'suspended') ac.resume();
    } catch (e) { /* audio is optional */ }
  }
  function env(g, t, peak, a, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  function tone(type, f0, f1, t, peak, a, d, glideT) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + (glideT || a + d));
    env(g, t, peak, a, d);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + a + d + 0.05);
    return o;
  }
  function plip(a, w) {
    if (!ok()) return;
    const t = ac.currentTime; if (t - lastPlip < 0.045) return; lastPlip = t;
    const f = clamp(1500 * Math.pow(0.02 / Math.max(a, 0.005), 0.42), 380, 2600) * (0.94 + Math.random() * 0.12);
    tone('sine', f, f * 1.7, t, 0.05 + 0.06 * clamp(w * 2, 0, 1), 0.004, 0.11, 0.06);
  }
  function boing(a) {
    if (!ok()) return;
    const t = ac.currentTime;
    const f = clamp(330 * Math.pow(0.06 / Math.max(a, 0.01), 0.35), 170, 720);
    const o = ac.createOscillator(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f * 1.25, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.08);
    l.frequency.value = 7; lg.gain.setValueAtTime(f * 0.09, t); lg.gain.exponentialRampToValueAtTime(1, t + 0.6);
    l.connect(lg); lg.connect(o.frequency);
    env(g, t, 0.13, 0.01, 0.62);
    o.connect(g); g.connect(master);
    o.start(t); l.start(t); o.stop(t + 0.7); l.stop(t + 0.7);
  }
  function chime() {
    if (!ok()) return;
    const t = ac.currentTime + 0.02;
    const notes = [1046.5, 1318.5, 1568.0, 2093.0, 2637.0, 3136.0];
    notes.forEach((f, i) => {
      const s = t + i * 0.13;
      tone('sine', f, 0, s, 0.05, 0.015, 2.6);
      tone('sine', f * 2.01, 0, s, 0.012, 0.01, 1.2);
    });
    tone('sine', 196, 165, t, 0.12, 0.02, 1.1, 0.9);
    tone('sine', 392, 0, t + 0.9, 0.03, 0.3, 3.0);
    tone('sine', 523.25, 0, t + 0.9, 0.025, 0.3, 3.0);
  }
  function splash() {
    if (!ok()) return;
    const t = ac.currentTime;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 0.7;
    env(g, t, 0.16, 0.005, 0.32);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + 0.4);
    for (let i = 0; i < 7; i++) {
      const tt = t + 0.12 + i * 0.05 + Math.random() * 0.04, fr = 900 + Math.random() * 1500;
      tone('sine', fr, fr * 1.6, tt, 0.04, 0.004, 0.09, 0.05);
    }
  }
  // ---- added for the branching play ----
  function plop(big) {            // a drop falls into the pond
    if (!ok()) return;
    const t = ac.currentTime; if (t - lastPlop < 0.06) return; lastPlop = t;
    const f = (big ? 360 : 620) * (0.9 + Math.random() * 0.2);
    tone('sine', f * 1.6, f * 0.55, t, big ? 0.09 : 0.05, 0.004, big ? 0.22 : 0.13, big ? 0.16 : 0.1);
  }
  let lastPlop = 0, pourSrc = null, pourGain = null;
  function pour(level) {          // continuous trickle while the can pours (level 0..1)
    if (!ok()) return;
    if (!pourSrc && level > 0) {
      pourSrc = ac.createBufferSource(); pourSrc.buffer = noiseBuf; pourSrc.loop = true;
      const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = 1.4;
      pourGain = ac.createGain(); pourGain.gain.value = 0.0001;
      pourSrc.connect(f); f.connect(pourGain); pourGain.connect(master); pourSrc.start();
    }
    if (pourGain) pourGain.gain.setTargetAtTime(Math.max(0.0001, level * 0.05), ac.currentTime, 0.05);
  }
  function glug() {               // the can drinks pond water
    if (!ok()) return;
    const t = ac.currentTime;
    for (let i = 0; i < 3; i++) { const f = 180 + Math.random() * 90; tone('sine', f, f * 1.9, t + i * 0.09, 0.07, 0.01, 0.08, 0.07); }
  }
  function dip(k) {               // "chapon" into a colour cup
    if (!ok()) return;
    const t = ac.currentTime, f = [880, 740, 990][k] || 800;
    tone('sine', f, f * 0.6, t, 0.08, 0.004, 0.16, 0.12);
    tone('sine', f * 1.5, f * 2.2, t + 0.07, 0.04, 0.004, 0.1, 0.08);
  }
  function hollow() {             // the can is empty: a soft "kon"
    if (!ok()) return;
    const t = ac.currentTime;
    tone('triangle', 620, 560, t, 0.07, 0.003, 0.18);
    tone('sine', 1240, 1100, t, 0.02, 0.003, 0.1);
  }
  function sway(k) {              // the overloaded leaf sways (soft, low, no creak)
    if (!ok()) return;
    const t = ac.currentTime;
    tone('sine', 210, 180, t, 0.035 + 0.04 * k, 0.15, 0.5, 0.6);
  }
  function whoosh() {             // the leaf tips and the water pours into the pond
    if (!ok()) return;
    const t = ac.currentTime;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(1600, t + 0.5);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + 1.5);
    tone('sine', 300, 150, t, 0.06, 0.05, 0.6, 0.6);
  }
  function heave(k) {             // pressing the raised side: "yoisho"
    if (!ok()) return;
    const t = ac.currentTime, f = 260 + 90 * k;
    tone('sine', f, f * 1.35, t, 0.1, 0.01, 0.24, 0.2);
  }
  function tada(notes, gap, vol) {
    if (!ok()) return;
    const t = ac.currentTime + 0.02;
    notes.forEach((f, i) => { tone('sine', f, 0, t + i * gap, vol || 0.06, 0.012, 0.9); tone('sine', f * 2, 0, t + i * gap, 0.012, 0.01, 0.4); });
  }
  function squish(k) {            // pressing a drop flat
    if (!ok()) return;
    const t = ac.currentTime;
    tone('sine', 300, 300 + 260 * k, t, 0.05, 0.03, 0.3, 0.3);
  }
  function spring(k) {            // the squashed drop jumps
    if (!ok()) return;
    const t = ac.currentTime;
    tone('sine', 380, 1100 + 500 * k, t, 0.09, 0.005, 0.22, 0.14);
  }
  function bounce(combo) {        // trampoline taps rise in pitch
    if (!ok()) return;
    const t = ac.currentTime, f = 330 * Math.pow(1.12246, Math.min(combo, 8) * 2);
    tone('sine', f * 0.8, f, t, 0.1, 0.005, 0.25, 0.05);
  }
  function giant() {              // the giant drop: "boyoyon"
    if (!ok()) return;
    const t = ac.currentTime;
    const o = ac.createOscillator(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(110, t + 1.2);
    l.frequency.value = 5; lg.gain.setValueAtTime(30, t); lg.gain.exponentialRampToValueAtTime(1, t + 1.3);
    l.connect(lg); lg.connect(o.frequency);
    env(g, t, 0.18, 0.02, 1.3);
    o.connect(g); g.connect(master); o.start(t); l.start(t); o.stop(t + 1.4); l.stop(t + 1.4);
  }
  return { unlock, plip, boing, chime, splash, plop, pour, glug, dip, hollow, sway, whoosh, heave, tada, squish, spring, bounce, giant };
})();

// ============================================================
// state
// ============================================================
let drops = [];
let nextId = 1;
const tilt = { x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0, tx: 0, ty: 0 };
const st = {
  phase: 'play', t: 0, pt: 0, clock: 0,
  sun: 0.32, sunTarget: 0.32, pearl: 0, fade: 1,
  idle: 0, touched: false, pearlAt: -1, cycles: 0,
  hint: { on: false, t: 0, a0: 0, x: 0, y: 0, alpha: 0, next: 3.2, mode: 'edge' },
  glint: -1, taps: [], V0: 1, gathering: false, gather: 0,
  // load of water on the leaf
  L: 0, Tu: 0, Tv: 0, danger: 0, tipM: 0, swayT: 0, spillDir: [1, 0], right: 0, rightT: 0,
  pourCool: 0, rain: null, emptyT: 0,
  // statistics of this round (since the last fresh start / pearl)
  round: { lost: 0, flyT: [], poured: 0 },
  ending: null, endingAt: -1,            // kind of the last result (for drawing + tests)
  events: [],                            // log of results reached (tests / debug)
};
let sparks = [];
let fallers = [];      // drops falling off the leaf into the pond
let ripples = [];      // rings on the pond
let inks = [];         // colour clouds spreading in the pond
let stream = [];       // water falling from the can (screen space)
let bubbles = [];      // bubbles when the can drinks

function makeDrop(u, v, a, p) {
  const pp = p ? [p[0], p[1], p[2]] : [0, 0, 0];
  return {
    id: nextId++, u, v, vu: 0, vv: 0, z: 0, vz: 0, a, c: cOf(a), V: vOf(a),
    m: new Float32Array(12), h: 0, hv: 0, nm: 0, dead: false, pk: pinK(a), hold: 0,
    sx: 0, sy: 0, rx: 0, ry: 0, fx: 0, fy: 0, key: 0,
    p: pp, col: colOf(pp), swirl: null, into: null,
    combo: 0, tapT: -9, fastN: 0, squash: 0, land: 0,
  };
}

// ---- the watering can and the colour cups (positions in CSS px, set by layoutTools) ----
const can = {
  hx: 0, hy: 0, x: 0, y: 0, size: 100, held: null, gx: 0, gy: 0,
  water: 1, p: [0, 0, 0], ang: 0, angT: 0, pouring: false, pourAcc: 0, still: 0, dipT: 0, dipK: 0,
  lastX: 0, lastY: 0, emptyBeep: 0, wig: 0, flip: 0,
};
const cups = [{ x: 0, y: 0, r: 30, k: 0, slosh: 0 }, { x: 0, y: 0, r: 30, k: 1, slosh: 0 }, { x: 0, y: 0, r: 30, k: 2, slosh: 0 }];
function layoutTools() {
  const U = Math.min(W, H);
  can.size = clamp(U * 0.12, 72, 140);
  const r = clamp(U * 0.036, 22, 40);
  if (W > H * 1.08) {
    // landscape: can at the right, cups down the left side
    can.hx = W - can.size * 0.72; can.hy = H * 0.8;
    const x = Math.max(r * 1.5, (CXCSS - RCSS) * 0.5);
    cups.forEach((c, i) => { c.x = x; c.y = H * (0.6 + i * 0.13); c.r = r; });
  } else {
    // portrait: tools along the bottom
    can.hx = W - can.size * 0.9; can.hy = H - can.size * 0.75;
    const y = Math.min(H - r * 1.8, (CYCSS + RCSS * COSP + H) * 0.5 + r * 0.3);
    cups.forEach((c, i) => { c.x = r * 2 + i * r * 2.9; c.y = y; c.r = r; });
  }
  if (can.held == null) { can.x = can.hx; can.y = can.hy; }
}

// ---- things found so far (saved) ----
const ENDINGS = ['great', 'good', 'poor', 'gem', 'mud', 'giant', 'jelly', 'spill', 'scatter', 'marble', 'split', 'bounce', 'squash', 'pond', 'rain', 'dry'];
const SAVE_KEY = 'f66.found.v1';
let found = {};
try { found = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {}; } catch (e) { found = {}; }
let beadPop = {};   // id -> time it was (re)found, for the little pop animation
function discover(id, col) {
  st.events.push({ id, t: st.clock });
  const isNew = !found[id];
  const rec = found[id] || { n: 0 };
  rec.n++; if (col) rec.c = col.map((x) => x | 0);
  found[id] = rec; beadPop[id] = st.clock;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(found)); } catch (e) { /* private mode */ }
  if (isNew) sfx.tada([1568, 2093], 0.09, 0.035);
}

// tiny drops are held by the leaf's micro-bumps; bigger drops roll more easily
function pinK(a) { return Math.pow(0.03 / Math.max(a, 0.004), 1.5); }

function genRadii(totalV) {
  const rs = [];
  const add = (n, lo, hi) => { for (let i = 0; i < n; i++) rs.push(lo + (hi - lo) * Math.pow(rand(), 1.4)); };
  add(175, 0.0055, 0.011);
  add(72, 0.011, 0.02);
  add(26, 0.02, 0.032);
  add(7, 0.032, 0.046);
  // normalise total volume so that everything merges into one big pearl
  for (let it = 0; it < 3; it++) {
    let V = 0; for (const r of rs) V += vOf(r);
    const s = Math.cbrt(totalV / V);
    for (let i = 0; i < rs.length; i++) rs[i] *= s;
  }
  rs.sort((a, b) => b - a);
  return rs;
}

function scatterDrops() {
  drops = [];
  st.V0 = VREF; st.gathering = false; st.gather = 0;
  const rs = genRadii(st.V0);
  for (const r of rs) {
    for (let tries = 0; tries < 80; tries++) {
      const ang = rand() * TAU, rr = Math.sqrt(rand()) * (0.87 - r);
      const u = Math.cos(ang) * rr, v = Math.sin(ang) * rr;
      let okk = true;
      for (const d of drops) {
        const dx = d.u - u, dy = d.v - v, m = (d.a + r) * 1.25 + 0.006;
        if (dx * dx + dy * dy < m * m) { okk = false; break; }
      }
      if (okk) { drops.push(makeDrop(u, v, r)); break; }
    }
  }
  // the last few raindrops are still falling as the scene opens
  const cand = drops.filter((d) => d.a > 0.012 && d.a < 0.032);
  for (let k = 0; k < 6 && cand.length; k++) {
    const d = cand.splice((rand() * cand.length) | 0, 1)[0];
    d.hold = 0.9 + k * 0.5 + rand() * 0.35; d.z = 2.0 + rand() * 0.4; d.vz = -2.2;
  }
}

function totalVolume() { let V = 0; for (const d of drops) V += d.V; return V; }

function excite(d, ang, e) {
  const m = d.m;
  m[0] += e * Math.cos(2 * ang); m[1] += e * Math.sin(2 * ang);
  m[4] += 0.5 * e * Math.cos(3 * ang); m[5] += 0.5 * e * Math.sin(3 * ang);
  m[8] += 0.25 * e * Math.cos(4 * ang); m[9] += 0.25 * e * Math.sin(4 * ang);
  d.h += 0.35 * e;
  // keep shapes sane
  const amp = Math.hypot(m[0], m[1]) + Math.hypot(m[4], m[5]) + Math.hypot(m[8], m[9]);
  if (amp > 0.34) { const k = 0.34 / amp; for (const i of [0, 1, 4, 5, 8, 9]) m[i] *= k; }
  d.h = clamp(d.h, -0.3, 0.3);
}

function merge(b, s) {
  const V = b.V + s.V, wb = b.V / V, ws = s.V / V;
  const ang = Math.atan2(-(s.v - b.v), s.u - b.u);
  b.u = b.u * wb + s.u * ws; b.v = b.v * wb + s.v * ws;
  b.vu = b.vu * wb + s.vu * ws; b.vv = b.vv * wb + s.vv * ws;
  b.z = Math.min(b.z, s.z); b.vz = b.vz * wb + s.vz * ws;
  b.V = V; b.a = aOf(V); b.c = cOf(b.a); b.pk = pinK(b.a);
  excite(b, ang, Math.min(0.3, 0.34 * Math.pow(ws, 0.45)));
  // small equal drops hop when they coalesce on a superhydrophobic leaf
  if (b.a < 0.03 && ws > 0.2 && b.z === 0) b.vz += 1.1 * ws;
  // colours mix by volume; a coloured drop entering a big drop swirls before it blends
  const oldCol = b.col;
  for (let k = 0; k < 3; k++) b.p[k] = b.p[k] * wb + s.p[k] * ws;
  b.col = colOf(b.p);
  if (s.col && b.a > 0.05 && ws < 0.5 && (!oldCol || Math.abs(oldCol.rgb[0] - s.col.rgb[0]) + Math.abs(oldCol.rgb[1] - s.col.rgb[1]) + Math.abs(oldCol.rgb[2] - s.col.rgb[2]) > 60)) {
    b.swirl = { rgb: s.col.rgb, t: 0, ang: -ang, old: oldCol ? oldCol.rgb : null, oldS: oldCol ? oldCol.s : 0 };
    if (b.V > 0.6 * VREF) discover('marble', s.col.rgb);
  }
  if (s.squash > 0 && b.squash <= 0) b.squash = s.squash;
  s.dead = true; s.into = b;
  sfx.plip(b.a, ws);
}
function alive(d) { let k = 0; while (d && d.dead && d.into && k++ < 50) d = d.into; return d && !d.dead ? d : null; }

// ============================================================
// input
// ============================================================
const pointers = new Map();
function toLeaf(x, y) { return [(x - CXCSS) / RCSS, -(y - CYCSS) / (RCSS * COSP)]; }
function hitCan(x, y) { return Math.hypot(x - can.x, y - can.y) < can.size * 0.72; }
function hitCup(x, y) { for (const c of cups) if (Math.hypot(x - c.x, y - c.y) < c.r * 1.45) return c.k; return -1; }
function dropAt(x, y, minA) {
  const X = x * SCALE, Y = y * SCALE;
  let hit = null, best = 1e9;
  for (const d of drops) {
    if (d.hold > 0 || d.a < (minA || 0)) continue;
    const dx = (X - d.sx) / (d.rx + 16 * SCALE), dy = (Y - d.sy) / (d.ry + 16 * SCALE);
    const q = dx * dx + dy * dy;
    if (q < 1 && q - d.a * 4 < best) { best = q - d.a * 4; hit = d; }
  }
  return hit;
}

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  sfx.unlock();
  try { canvas.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
  pointerDown(e.pointerId, e.clientX, e.clientY);
}, { passive: false });
function pointerDown(id, x, y) {
  const p = { x, y, x0: x, y0: y, t0: performance.now(), c0: st.clock, moved: 0, role: 'leaf', cand: null, squashing: false, k: -1 };
  st.idle = 0; st.touched = true; st.hint.on = false;
  if (can.held == null && hitCan(x, y)) {
    p.role = 'can'; can.held = id; can.gx = can.x - x; can.gy = can.y - y; can.still = 0; can.lastX = can.x; can.lastY = can.y;
  } else {
    const k = hitCup(x, y);
    if (k >= 0) { p.role = 'bead'; p.k = k; cups[k].slosh = 1; sfx.dip(k); }
    else {
      p.cand = dropAt(x, y, 0.02);
      if (st.phase === 'tipped') pressTipped(x, y);
    }
  }
  pointers.set(id, p);
}
canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  e.preventDefault();
  pointerMove(e.pointerId, e.clientX, e.clientY);
}, { passive: false });
function pointerMove(id, x, y) {
  const p = pointers.get(id); if (!p) return;
  p.moved += Math.hypot(x - p.x, y - p.y);
  p.x = x; p.y = y; st.idle = 0;
  if (p.role === 'can') {
    can.x = clamp(x + can.gx, can.size * 0.3, W - can.size * 0.3);
    can.y = clamp(y + can.gy, can.size * 0.3, H - can.size * 0.3);
  } else if (p.role === 'leaf' && p.cand && Math.hypot(x - p.x0, y - p.y0) > 18) {
    if (p.squashing) releaseSquash(p); else p.cand = null;
  }
}
function endPointer(e) {
  sfx.unlock();                      // some iOS versions only unlock audio on touch end
  pointerUp(e.pointerId, true);
}
function pointerUp(id, allowTap) {
  const p = pointers.get(id); if (!p) return;
  pointers.delete(id);
  if (p.role === 'can') { can.held = null; sfx.pour(0); return; }
  if (p.role === 'bead') { if (allowTap) dropBead(p.x, p.y, p.k); return; }
  if (p.squashing) { releaseSquash(p); return; }
  if (allowTap && performance.now() - p.t0 < 350 && p.moved < 16) tap(p.x, p.y);
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', (e) => pointerUp(e.pointerId, false));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

function tap(x, y) {
  const hit = dropAt(x, y, 0);
  const [u, v] = toLeaf(x, y);
  if (hit) tapDrop(hit);
  else if (Math.hypot(u, v) < 1.02) {
    // a light poke on the leaf: nearby beads jump a little
    for (const d of drops) {
      const dd = Math.hypot(d.u - u, d.v - v);
      if (dd < 0.22 && d.z === 0) { const k = 1 - dd / 0.22; d.vz += 1.3 * k; excite(d, rand() * TAU, 0.12 * k); }
    }
    if (st.phase !== 'tipped' && st.phase !== 'spill') { tilt.vx += clamp(u, -1, 1) * 0.5; tilt.vy += clamp(v, -1, 1) * 0.5; }
  } else {
    // the pond: rings spread on the water
    addRipple(x * SCALE, y * SCALE, 10 * SCALE, null, 1.2);
    sfx.plop(false);
  }
}

// tapping a drop: steady taps each time it lands make it bounce higher (trampoline),
// very fast mashing bursts a big drop, a tap while it is still up in the air just wobbles it
function tapDrop(d) {
  const now = st.clock, dt = now - d.tapT;
  d.tapT = now;
  excite(d, rand() * TAU, 0.16);
  d.hv += 2.5;
  if (d.a < 0.02) { if (d.z === 0) d.vz += 0.9; sfx.boing(d.a); return; }
  d.fastN = dt < 0.22 ? d.fastN + 1 : 1;
  if (d.a >= 0.06 && d.fastN >= 4 && st.phase !== 'pearl' && st.phase !== 'spill') { splitBig(d); return; }
  const air = d.z > 0.03 * Math.max(1, d.c / 0.05);
  if (air) {
    // bad timing: still up in the air
    d.combo = 0; d.vz *= 0.5; excite(d, rand() * TAU, 0.1);
    sfx.boing(d.a * 1.6);
    return;
  }
  d.combo = (dt >= 0.22 && dt < 1.0 && d.combo > 0) ? d.combo + 1 : 1;
  const heavy = clamp(d.V / VREF, 0, 3);
  const k = d.combo;
  d.vz = Math.max(d.vz, 0) + (1.25 + 0.5 * Math.min(k, 7)) / (1 + 0.25 * heavy);
  d.z = Math.max(d.z, 0.0005);
  if (k >= 2) sfx.bounce(k); else sfx.boing(d.a);
  if (k >= 5) {
    d.vz = 4.4 / (1 + 0.12 * heavy); d.big = true;
    sparks.push({ d, ox: -0.38, oy: -0.5, t: 0, life: 0.9, s: 0.5, rot: rand() });
    if (k === 5) discover('bounce', d.col ? d.col.rgb : null);
  }
}

// long press on a drop squashes it flat; letting go makes it jump
function releaseSquash(p) {
  const d = alive(p.cand);
  p.squashing = false; p.cand = null;
  if (!d) return;
  const q = clamp(d.squash, 0, 1.4);
  d.squash = 0;
  d.vz = Math.max(d.vz, 0) + (1.0 + 2.4 * smooth(0, 1.2, q)) / (1 + 0.2 * clamp(d.V / VREF, 0, 3));
  d.z = Math.max(d.z, 0.0005);
  d.hv += 5 + 6 * q; excite(d, rand() * TAU, 0.2);
  sfx.spring(smooth(0, 1.2, q));
  if (q > 0.6) discover('squash', d.col ? d.col.rgb : null);
}

// a coloured bead carried from a cup
function dropBead(x, y, k) {
  const pig = [0, 0, 0]; pig[k] = 30;
  if (hitCan(x, y)) {           // into the watering can: its water takes the colour
    can.p[k] += 0.8; can.water = Math.max(can.water, 0.25); can.wig = 1; sfx.dip(k); return;
  }
  const [u, v] = toLeaf(x, y + 0.08 * RCSS);
  if (Math.hypot(u, v) < 0.95 && st.phase !== 'spill') {
    const d = makeDrop(u, v, 0.032, pig);
    d.z = 0.18; d.vz = -1.2;
    drops.push(d);
    wake();
    sfx.plip(0.02, 0.5);
  } else {
    // into the pond: a cloud of colour spreads on the water
    const X = x * SCALE, Y = (y + 0.25 * RCSS) * SCALE;
    addRipple(X, Y, 8 * SCALE, POT_RGB[k], 1.4);
    addInk(X, Y, 26 * SCALE, POT_RGB[k]);
    sfx.plop(false);
    discover('pond', POT_RGB[k]);
  }
}

function pressTipped(x, y) {
  const [u, v] = toLeaf(x, y);
  const side = u * st.spillDir[0] + v * st.spillDir[1];
  if (side < -0.12) {                 // the raised side: push it back down, "yoisho"
    st.right = Math.min(1, st.right + 0.3);
    tilt.vx -= st.spillDir[0] * 0.25; tilt.vy -= st.spillDir[1] * 0.25;
    sfx.heave(st.right);
  } else if (side > 0.12) {           // the low side only dips it further
    tilt.vx += st.spillDir[0] * 0.2; tilt.vy += st.spillDir[1] * 0.2;
    sfx.boing(0.15);
  }
}

// water arrived on the leaf (pour, bead, rain): the round goes on
function wake() {
  if (st.phase === 'pearl' || st.phase === 'after') {
    st.phase = 'play'; st.pt = 0; st.sunTarget = 0.32; st.t = Math.min(st.t, 20); st.ending = null;
    if (st.round.done) newRound();
  }
  st.pourCool = 0.9;
}

// pond effects
function addRipple(x, y, r0, rgb, k) {
  if (ripples.length > 70) ripples.shift();
  ripples.push({ x, y, r0, t: 0, life: 1.6 + 0.8 * (k || 1), k: k || 1, rgb });
}
function addInk(x, y, r, rgb) {
  if (inks.length > 24) inks.shift();
  inks.push({ x, y, r, t: 0, rgb });
}

// ============================================================
// simulation
// ============================================================
function assistP() { return st.phase === 'play' ? smooth(16, 50, st.t) : 1; }

function computeTarget(dt) {
  let tx = 0, ty = 0;
  let np = 0, px = 0, py = 0;
  for (const p of pointers.values()) if (p.role === 'leaf') { px += p.x; py += p.y; np++; }
  if (st.phase === 'spill' || st.phase === 'tipped') {
    // the overloaded leaf tipped on its stalk; it stays leaning until pushed back up
    const [dx, dy] = st.spillDir;
    // spill: a little wobble ("oops"), then it leans over and the water slides off
    let amt = st.phase === 'spill'
      ? 0.035 * Math.sin(st.pt * 22) * (1 - smooth(0.3, 0.6, st.pt)) + 0.46 * smooth(0.45, 1.6, st.pt) * (1 - 0.56 * smooth(2.2, 3.1, st.pt))
      : 0.2 * (1 - st.right);
    if (st.phase === 'tipped') amt += 0.012 * Math.sin(st.clock * 2.1);
    tx = dx * amt; ty = dy * amt;
    if (np && st.phase === 'tipped') {
      const [u, v] = toLeaf(px / np, py / np);
      const side = u * dx + v * dy;
      if (side > 0.12) { tx += dx * 0.05; ty += dy * 0.05; }      // pressing the low side dips it more
    }
    tilt.tx = tx; tilt.ty = ty;
    return;
  }
  if (np) {
    const [u, v] = toLeaf(px / np, py / np);
    const m = Math.hypot(u, v) + 1e-9, amt = MAX_TILT * smooth(0.06, 0.78, m);
    tx = (u / m) * amt; ty = (v / m) * amt;
  } else {
    // gentle breeze sways the leaf by itself
    const p = assistP();
    const heavyK = 1 / Math.pow(clamp(st.L / VREF, 1, 3), 2);   // a heavy leaf barely sways
    const amp = (st.phase === 'play' ? (0.035 + 0.06 * p) * smooth(2, 5, st.idle) : 0.03) * heavyK;
    const c = st.clock;
    tx = amp * (Math.sin(c * 0.53) * 0.8 + Math.sin(c * 1.27 + 1.3) * 0.25);
    ty = amp * (Math.sin(c * 0.41 + 2.0) * 0.8 + Math.sin(c * 1.13 + 0.4) * 0.25);
    if (st.phase === 'after') {
      // a slowly turning breeze: the big drop rolls round and round the leaf
      // (a giant drop is heavy: the breeze only rocks it a little)
      const heavy = clamp(st.L / VREF, 1, 3);
      const k = smooth(0.5, 4, st.idle), ang = st.clock * 0.26 + 0.6 * Math.sin(st.clock * 0.11);
      const a2 = (0.045 + 0.012 * Math.sin(st.clock * 0.37)) / (heavy * heavy);
      tx = lerp(tx, Math.cos(ang) * a2, k); ty = lerp(ty, Math.sin(ang) * a2, k);
    }
    // later on the breeze tends to roll the big drop toward the stragglers
    if (st.phase === 'play' && drops.length > 1 && st.L < 1.2 * VREF) {
      const steer = Math.max(st.gather, smooth(0.25, 0.8, p)) * smooth(1.5, 3, st.idle);
      if (steer > 0) {
        const big = largest(); let best = null, bd = 1e9;
        for (const d of drops) {
          if (d === big) continue;
          const q = Math.hypot(d.u - big.u, d.v - big.v); if (q < bd) { bd = q; best = d; }
        }
        if (best) {
          const k = 0.12 * steer * heavyK / (bd + 1e-6);
          tx = lerp(tx, (best.u - big.u) * k, steer); ty = lerp(ty, (best.v - big.v) * k, steer);
        }
      }
    }
    // ghost finger hint
    const h = st.hint;
    if (h.on && h.mode === 'edge') {
      const ang = h.a0 + h.t * 0.62, r = 0.66;
      const amt = MAX_TILT * 0.5 * smooth(0.0, 0.5, h.t) * (1 - smooth(2.6, 3.2, h.t)) * heavyK;
      tx = Math.cos(ang) * amt; ty = Math.sin(ang) * amt;
      h.x = CXCSS + Math.cos(ang) * r * RCSS; h.y = CYCSS - Math.sin(ang) * r * RCSS * COSP;
    }
  }
  if (st.phase === 'pearl') { const k = lerp(0.3, 1, smooth(2.5, 6, st.pt)); tx *= k; ty *= k; }
  // heavy water bends the leaf toward where it lies; near tipping it trembles
  const Lr = st.L / VREF;
  if (st.L > 0) {
    const ou = st.Tu / st.L, ov = st.Tv / st.L, om = Math.hypot(ou, ov) + 1e-9;
    const sag = 0.02 * Lr * smooth(1.05, 2.6, Lr);
    tx += ou * sag + (ou / om) * 0.12 * st.tipM; ty += ov * sag + (ov / om) * 0.12 * st.tipM;
  }
  if (st.danger > 2.5) {
    const k = Math.min(1, st.danger - 2.5) * 0.008;
    tx += k * Math.sin(st.clock * 8.3); ty += k * Math.sin(st.clock * 7.1 + 1);
  }
  tilt.tx = tx; tilt.ty = ty;
}

function updateHint(dt) {
  const h = st.hint;
  let mode = null;
  if (st.phase === 'play' && st.L >= 0.3 * VREF && !st.rain) mode = 'edge';
  else if (st.phase === 'tipped') mode = 'right';
  if (!mode || pointers.size || can.held != null) { h.on = false; h.alpha = Math.max(0, h.alpha - dt * 4); return; }
  const wait = mode === 'right' ? 2.5 : st.touched ? 12 : 4;
  if (!h.on && st.idle > wait && st.clock > h.next) {
    h.on = true; h.t = 0; h.mode = mode; h.a0 = -0.9 + rand() * 0.6 + (rand() < 0.5 ? Math.PI : 0);
  }
  if (h.on && h.mode !== mode) h.on = false;
  if (h.on) {
    h.t += dt;
    h.alpha = smooth(0, 0.35, h.t) * (1 - smooth(2.7, 3.2, h.t));
    if (h.t > 3.2) { h.on = false; h.next = st.clock + (h.mode === 'right' ? 1.5 : 4.5); }
  } else h.alpha = 0;
}

const MODEF = [1, 1.94, 3.0];
function stepDrop(d, dt, env) {
  // --- wobble modes (n = 2, 3, 4) + height pumping ---
  const base = 26 * Math.pow(0.02 / d.a, 0.75);
  const zeta = lerp(0.3, 0.05, smooth(0.03, 0.15, d.a));
  const m = d.m;
  for (let n = 0; n < 3; n++) {
    let w = base * MODEF[n]; if (w > 68) w = 68;
    const k = w * w, cd = 2 * zeta * w * (n ? 1.3 : 1), i = n * 4;
    m[i + 2] += (-k * m[i] - cd * m[i + 2]) * dt; m[i] += m[i + 2] * dt;
    m[i + 3] += (-k * m[i + 1] - cd * m[i + 3]) * dt; m[i + 1] += m[i + 3] * dt;
  }
  const wh = Math.min(68, base * 1.15);
  d.hv += (-wh * wh * d.h - 2 * zeta * wh * d.hv) * dt; d.h += d.hv * dt;
  if (d.h > 0.32) { d.h = 0.32; if (d.hv > 0) d.hv *= -0.5; } else if (d.h < -0.34) { d.h = -0.34; if (d.hv < 0) d.hv *= -0.5; }
  // rolling stretches the drop a little along its path
  const sp = Math.hypot(d.vu, d.vv);
  if (sp > 0.05 && d.z === 0) {
    const ps = Math.atan2(-d.vv, d.vu), e = 0.05 * sp / (sp + 1.5);
    const w = Math.min(68, base); m[2] += w * w * e * Math.cos(2 * ps) * dt; m[3] += w * w * e * Math.sin(2 * ps) * dt;
  }

  // --- vertical: hop / contact ---
  // leaf surface vertical acceleration (x1.7: a real leaf is flexible and flutters more than a rigid plate)
  const an = -1.7 * (tilt.ax * d.u + tilt.ay * d.v);
  const arel = -G * env.cosT - an;
  if (d.z === 0) d.hv -= an * 0.25 * dt;                   // shaking squashes / stretches the drop
  if (d.z === 0 && d.vz === 0 && arel > 0) {
    // thrown up by a leaf that is being shaken: the flexible margin flicks it outward
    const r0 = Math.hypot(d.u, d.v) + 1e-6, fl = 1.2 * Math.hypot(tilt.vx, tilt.vy) * r0 * r0;
    d.vu += (d.u / r0) * fl; d.vv += (d.v / r0) * fl;
  }
  if (d.z > 0 || d.vz > 0 || arel > 0) {
    d.vz += arel * dt; d.z += d.vz * dt;
    if (d.z <= 0) {
      d.z = 0; d.land = st.clock;
      if (d.vz < -0.45) {
        const imp = -d.vz; d.vz = Math.min(1.1, imp * 0.36); excite(d, Math.PI / 2, Math.min(0.14, imp * 0.05));
        if (imp > 1.2) sfx.plip(d.a * 1.6, 0.15);
        // a big drop landing from a high bounce splashes out a ring of little droplets
        if (d.big && imp > 2.6 && d.a > 0.035) { d.big = false; ejectSatellites(d, imp); }
      }
      else d.vz = 0;
    }
    d.u += d.vu * dt; d.v += d.vv * dt;
  } else {
    const rho = Math.hypot(d.u, d.v) + 1e-9;
    let slope = 2 * env.bowl * rho;
    const edge = rho + d.a * 0.6;
    if (edge > 0.8) slope += 0.5 * (edge - 0.8) / 0.14;
    let fx = env.gx - (G * slope * d.u) / rho, fy = env.gy - (G * slope * d.v) / rho;
    if (env.big && d !== env.big && env.attract > 0) {
      const dx = env.big.u - d.u, dy = env.big.v - d.v, l = Math.hypot(dx, dy) + 1e-9;
      fx += (env.attract * dx) / l; fy += (env.attract * dy) / l;
    }
    const pin = env.pin * d.pk;
    const fm = Math.hypot(fx, fy);
    if (sp < 0.015 && fm < pin) { d.vu = 0; d.vv = 0; }
    else {
      d.vu += fx * dt; d.vv += fy * dt;
      const s2 = Math.hypot(d.vu, d.vv);
      if (s2 > 0) {
        const dec = Math.min(s2, (pin * 0.3 + env.drag * s2) * dt);
        d.vu -= (d.vu / s2) * dec; d.vv -= (d.vv / s2) * dec;
      }
    }
    d.u += d.vu * dt; d.v += d.vv * dt;
  }
  // --- leaf margin (raised, drops bounce back; flung or tipped drops go over into the pond) ---
  const rho = Math.hypot(d.u, d.v), lim = RIM - d.a * 0.92;
  if (rho > lim) {
    const nx = d.u / rho, ny = d.v / rho;
    if (escapes(d, d.vu * nx + d.vv * ny, nx, ny)) { fallOff(d, nx, ny); return; }
    d.u = nx * lim; d.v = ny * lim;
    const vr = d.vu * nx + d.vv * ny;
    if (vr > 0) {
      d.vu -= 1.3 * vr * nx; d.vv -= 1.3 * vr * ny;
      if (vr > 0.4) excite(d, Math.atan2(-ny, nx), Math.min(0.14, vr * 0.05));
    }
  }
  if (d.nm > 0) d.nm -= dt;
}

function escapes(d, vr, nx, ny) {
  if (st.phase === 'spill') return st.pt > 0.55 && vr > -0.2;
  if (st.phase === 'tipped') return nx * st.spillDir[0] + ny * st.spillDir[1] > 0.25 && vr > -0.1;
  if (d.nm > 0) return false;                         // just burst apart: they stay on the leaf
  if (d.z > 0.012 && vr > 0.3) return true;          // flung while hopping (shaken too hard)
  return vr > 1.7;
}
function fallOff(d, nx, ny) {
  d.dead = true;
  const h0 = -(tilt.x * d.u + tilt.y * d.v) + d.c + d.z;
  // a big drop pours over the edge as several gulps
  const n = d.a > 0.08 ? 6 : d.a > 0.05 ? 3 : 1, a = n > 1 ? aOf(d.V / n) : d.a;
  for (let i = 0; i < n; i++) {
    const j = n > 1 ? (i / (n - 1) - 0.5) * d.a * 1.6 : 0;
    fallers.push({
      u: d.u - ny * j, v: d.v + nx * j, h: h0 + (n > 1 ? i * 0.03 : 0),
      vu: d.vu + nx * (0.35 + 0.08 * i), vv: d.vv + ny * (0.35 + 0.08 * i), vh: Math.max(d.vz, 0.25) + (n > 1 ? 0.1 * i : 0),
      a, col: d.col, V: d.V / n,
    });
  }
  if (st.phase === 'play' || st.phase === 'pearl' || st.phase === 'after') {
    st.round.lost += d.V; st.round.flyT.push([st.clock, d.V]);
  }
}
let pending = [];
function ejectSatellites(d, imp) {
  const n = 6 + ((rand() * 3) | 0), each = d.V * 0.012;
  const a = aOf(each);
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * TAU + rand() * 0.4, sp = 0.7 + rand() * 0.6 + imp * 0.12;
    const q = makeDrop(d.u + Math.cos(ang) * d.a * 1.05, d.v + Math.sin(ang) * d.a * 1.05, a, d.p);
    q.vu = Math.cos(ang) * sp; q.vv = Math.sin(ang) * sp; q.z = 0.002; q.vz = 1.0 + rand() * 0.8; q.nm = 0.35;
    pending.push(q);
  }
  d.V -= each * n; d.a = aOf(d.V); d.c = cOf(d.a); d.pk = pinK(d.a); d.nm = 0.35;
  excite(d, rand() * TAU, 0.3); d.hv -= 4;
  sfx.splash();
}

function doMerges() {
  const n = drops.length;
  for (let i = 0; i < n; i++) {
    const A = drops[i]; if (A.dead || A.hold > 0) continue;
    for (let j = i + 1; j < n; j++) {
      const B = drops[j]; if (B.dead || B.hold > 0) continue;
      const dx = A.u - B.u, rr = (A.a + B.a) * 0.94;
      if (dx > rr || dx < -rr) continue;
      const dy = A.v - B.v;
      if (dx * dx + dy * dy > rr * rr) continue;
      if (A.nm > 0 || B.nm > 0) continue;
      if (Math.abs(A.z - B.z) > 0.6 * (A.c + B.c)) continue;
      if (A.V >= B.V) merge(A, B); else { merge(B, A); break; }
    }
  }
  if (drops.some((d) => d.dead)) drops = drops.filter((d) => !d.dead);
}

function largest() { let b = null; for (const d of drops) if (!b || d.V > b.V) b = d; return b; }

function step(dt) {
  st.t += dt; st.pt += dt; st.clock += dt;
  st.idle += dt;
  if (st.pourCool > 0) st.pourCool -= dt;
  measureLoad();
  computeTarget(dt);
  // leaf: damped spring toward the target tilt (slightly bouncy, like a real leaf on its stalk)
  const ax = 90 * (tilt.tx - tilt.x) - 11 * tilt.vx, ay = 90 * (tilt.ty - tilt.y) - 11 * tilt.vy;
  tilt.vx += ax * dt; tilt.vy += ay * dt;
  tilt.x += tilt.vx * dt; tilt.y += tilt.vy * dt;
  const tm = Math.hypot(tilt.x, tilt.y), tmax = st.phase === 'spill' ? 0.56 : 0.3;
  if (tm > tmax) { tilt.x *= tmax / tm; tilt.y *= tmax / tm; }
  tilt.ax = ax; tilt.ay = ay;

  const p = assistP();
  const big = largest();
  const env = {
    gx: G * tilt.x, gy: G * tilt.y, cosT: Math.sqrt(1 - Math.min(0.3, tilt.x * tilt.x + tilt.y * tilt.y)),
    bowl: 0.014 + 0.03 * p + 0.03 * smooth(1.1, 2.4, st.L / VREF), pin: G * 0.06 * (st.phase === 'play' ? lerp(3.0, 0.25, smooth(5, 45, st.t)) : 1), drag: 4.5,
    big, attract: 0,
  };
  if (st.phase === 'play') {
    const tot = Math.max(st.L, 1e-9);
    st.V0 = tot;
    env.attract = 3.2 * p * p;
    // once one drop holds almost all the water, the last stragglers roll in to it
    if (!st.gathering && big && st.t > 14 && big.V > 0.88 * tot) st.gathering = true;
    if (st.gathering) st.gather = Math.min(1, st.gather + dt / 2.5);
    if (st.gather > 0) { env.attract = Math.max(env.attract, 1.6 * st.gather); env.pin *= 1 - 0.5 * st.gather; }
    // heavy water: the breeze does not push the big drop around, the stragglers roll to it instead
    if (tot > 1.2 * VREF && st.t > 14) env.attract = Math.max(env.attract, 2.2 * smooth(14, 22, st.t));
    if (st.t > 53) { env.attract = 14; env.pin = 0; env.drag = 1.5; }
  } else if (st.phase === 'after') {
    env.bowl = 0.038 * clamp(st.L / VREF, 1, 2.2);
    if (drops.length > 1) env.attract = 2.5;          // splashed droplets roll back in
  } else if (st.phase === 'pearl') {
    env.bowl = 0.06;              // the pearl settles toward the heart of the leaf
    if (drops.length > 1) env.attract = 2.5;
  } else {                        // spill / tipped: the water slides off
    env.bowl = 0; env.pin = 0; env.drag = 2.2;
  }
  stepSquash(dt);
  for (const d of drops) { if (d.hold > 0) d.hold -= dt; else stepDrop(d, dt, env); if (d.swirl) { d.swirl.t += dt; if (d.swirl.t > 3) d.swirl = null; } }
  if (pending.length) { drops.push(...pending); pending = []; }
  doMerges();
  stepCan(dt);
  stepStream(dt);
  stepRain(dt);
  stepFallers(dt);

  // phase logic
  if (st.phase === 'play') {
    const quiet = st.pourCool <= 0 && !st.rain && !stream.length && !beadsInFlight();
    if (drops.length === 1 && quiet && st.L > 0.3 * VREF) startPearl();
    else if (st.t >= 58.2 && quiet && drops.length > 1 && st.L > 0.3 * VREF) {
      const b = largest();
      for (const d of drops) if (d !== b) merge(b, d);
      drops = drops.filter((d) => !d.dead);
      startPearl();
    }
    // too many drops flung off in a moment: the shaking scattered the water
    const fl = st.round.flyT; while (fl.length && st.clock - fl[0][0] > 3) fl.shift();
    let fv = 0; for (const q of fl) fv += q[1];
    if ((fl.length >= 10 || fv > 0.1 * VREF) && !st.round.scattered) { st.round.scattered = true; discover('scatter'); }
  } else if (st.phase === 'pearl') {
    if (st.pt > 6.5) { st.phase = 'after'; st.pt = 0; }
  } else if (st.phase === 'spill') {
    if (st.pt > 2.3) for (const d of drops) { d.vu += st.spillDir[0] * 6 * dt; d.vv += st.spillDir[1] * 6 * dt; }
    if (st.pt > 3.1) {
      for (const d of drops) if (!d.dead) fallOff(d, st.spillDir[0], st.spillDir[1]);
      drops = [];
      st.phase = 'tipped'; st.pt = 0; st.right = 0;
    }
  } else if (st.phase === 'tipped') {
    // holding the raised side down rights it; left alone the stalk slowly straightens by itself
    for (const q of pointers.values()) {
      if (q.role !== 'leaf') continue;
      const [u, v] = toLeaf(q.x, q.y);
      if (u * st.spillDir[0] + v * st.spillDir[1] < -0.12 && st.clock - q.c0 > 0.3) st.right += dt * 0.45;
    }
    if (st.pt > 14) st.right += dt * 0.18;
    if (st.right >= 1) finishRight();
  }
  if ((st.phase === 'pearl' || st.phase === 'after') && drops.length === 0) { st.phase = 'play'; st.sunTarget = 0.32; st.ending = null; }
  // the leaf only tips if there is far too much water, or a lot of it far out on one side
  if (st.phase === 'play' || st.phase === 'pearl' || st.phase === 'after') {
    if (st.danger > 3) st.tipM += dt * (0.35 + (st.danger - 3) * 0.9);
    else st.tipM = Math.max(0, st.tipM - dt * 0.6);
    if (st.danger > 2.5) { st.swayT -= dt; if (st.swayT <= 0) { sfx.sway(clamp(st.danger - 2.5, 0, 1)); st.swayT = 1.1; } }
    if (st.tipM >= 1) startSpill();
  }
  // lighting
  st.sun += (st.sunTarget - st.sun) * Math.min(1, dt * (st.sunTarget > st.sun ? 1.4 : 0.6));
  const pearlT = st.phase === 'pearl' ? smooth(0, 1.2, st.pt) : st.phase === 'after' ? lerp(1, 0.55, smooth(0, 6, st.pt)) : 0;
  st.pearl += (pearlT - st.pearl) * Math.min(1, dt * 3);
  if (st.fade > 0) st.fade = Math.max(0, st.fade - dt / 1.4);
  updateHint(dt);
  updateSparks(dt);
  for (const c of cups) c.slosh = Math.max(0, c.slosh - dt * 1.5);
}

function measureLoad() {
  let L = 0, Tu = 0, Tv = 0;
  for (const d of drops) { if (d.hold > 0 || d.dead) continue; L += d.V; Tu += d.V * d.u; Tv += d.V * d.v; }
  st.L = L; st.Tu = Tu; st.Tv = Tv;
  const off = L > 0 ? Math.hypot(Tu, Tv) / L : 0;
  st.danger = (L / VREF) * (1 + 1.1 * off);
}

function beadsInFlight() { for (const p of pointers.values()) if (p.role === 'bead') return true; return false; }

function stepSquash(dt) {
  for (const q of pointers.values()) {
    if (q.role !== 'leaf' || !q.cand) continue;
    const d = alive(q.cand);
    if (!d) { q.cand = null; q.squashing = false; continue; }
    q.cand = d;
    const ht = st.clock - q.c0;
    if (ht > 0.4 && q.moved < 18) {
      if (!q.squashing) { q.squashing = true; sfx.squish(0.5); }
      d.squash = ht - 0.4;
      d.vu *= 0.85; d.vv *= 0.85;
      d.h += (-0.3 * smooth(0, 0.8, d.squash) - d.h) * Math.min(1, dt * 10); d.hv *= 0.85;
    }
  }
}

function startSpill() {
  st.phase = 'spill'; st.pt = 0; st.tipM = 0;
  const m = Math.hypot(st.Tu, st.Tv);
  if (m > 1e-6) st.spillDir = [st.Tu / m, st.Tv / m];
  else { const a = rand() * TAU; st.spillDir = [Math.cos(a), Math.sin(a)]; }
  for (const d of drops) { d.nm = 0; d.squash = 0; }
  st.sunTarget = 0.32; st.ending = 'spill';
  sfx.whoosh();
  discover('spill');
}

function finishRight() {
  st.phase = 'play'; st.pt = 0; st.t = 0; st.right = 0; st.ending = null;
  tilt.vx -= st.spillDir[0] * 0.8; tilt.vy -= st.spillDir[1] * 0.8;   // springs back up with a bounce
  st.gathering = false; st.gather = 0; newRound();
  sfx.tada([523, 659, 784, 1047], 0.1, 0.05);
  st.emptyT = 0;
}

// ---- watering can ----
const CAN_CAP = 0.9 * VREF;              // a full can holds a little less than one pearl
function canLocal(lx, ly) {             // can-local point -> css px
  const s = can.size, ca = Math.cos(can.ang), sa = Math.sin(can.ang);
  const fx = can.flip ? -lx : lx;
  return [can.x + (fx * ca - ly * sa) * s, can.y + (fx * sa + ly * ca) * s + can.dipK * s * 0.18];
}
function stepCan(dt) {
  const held = can.held != null;
  if (!held) {
    can.x += (can.hx - can.x) * Math.min(1, dt * 6); can.y += (can.hy - can.y) * Math.min(1, dt * 6);
    can.still = 0;
  }
  const sp = Math.hypot(can.x - can.lastX, can.y - can.lastY) / Math.max(dt, 1e-4);
  can.lastX = can.x; can.lastY = can.y;
  // where would the water land?
  const rose = canLocal(-1.12, -0.42);
  const landY = rose[1] + RCSS * 0.16;
  const [lu, lv] = toLeaf(rose[0], landY);
  const [bu, bv] = toLeaf(can.x, can.y + can.size * 0.3);
  const overLeaf = Math.hypot(lu, lv) < 0.97 || Math.hypot(bu, bv) < 0.9;
  let cup = null;
  for (const c of cups) if (Math.hypot(can.x - c.x, can.y + can.size * 0.3 - c.y) < c.r * 1.7) cup = c;
  can.still = held && sp < 90 ? can.still + dt : 0;
  let angT = 0, dipT = 0;
  const wasPouring = can.pouring;
  can.pouring = false;
  if (held && overLeaf) {
    angT = -0.62;
    if (can.ang < -0.35) {
      if (can.water > 0.004) {
        can.pouring = true;
        can.pourAcc += dt * 26;
        while (can.pourAcc >= 1) {
          can.pourAcc -= 1;
          const take = Math.min(can.water, 0.01);
          can.water -= take;
          if (take <= 0) break;
          const j = (rand() - 0.5) * can.size * 0.12, R = canLocal(-1.12, -0.42);
          stream.push({ x: R[0] + j, y: R[1] + (rand() - 0.5) * 6, vy: 60 + rand() * 60, ty: landY + (rand() - 0.5) * RCSS * 0.06 + j * 0.3, V: take * CAN_CAP, p: can.p.slice() });
        }
      } else {
        // nothing left: a soft hollow sound and a couple of drips
        can.emptyBeep -= dt;
        if (can.emptyBeep <= 0) { sfx.hollow(); can.emptyBeep = 1.4; can.wig = 1; discover('dry'); }
      }
    }
  } else if (held && cup && can.still > 0.15) {
    // dipping into a colour cup: the can's water takes on its colour
    dipT = 1;
    if (can.dipK > 0.6) {
      if (!can.inCup) { can.inCup = true; sfx.dip(cup.k); cup.slosh = 1; }
      can.p[cup.k] = Math.min(3, can.p[cup.k] + dt * 0.9);
      if (can.water < 0.3) can.water = Math.min(0.3, can.water + dt * 0.4);
    }
  } else if (held && !overLeaf && can.still > 0.25) {
    // dipped into the pond: the can fills up (and any colour gets washed thinner)
    dipT = 1;
    if (can.dipK > 0.6 && can.water < 1) {
      const w0 = can.water;
      can.water = Math.min(1, can.water + dt * 0.6);
      const k = w0 > 0 ? w0 / can.water : 0;
      for (let i = 0; i < 3; i++) can.p[i] *= k;
      can.glugT = (can.glugT || 0) - dt;
      if (can.glugT <= 0) {
        can.glugT = 0.32; sfx.glug();
        const P = canLocal(0.05, 0.42);
        addRipple(P[0] * SCALE, P[1] * SCALE, can.size * 0.4 * SCALE, null, 0.8);
      }
      if (rand() < dt * 18) { const P = canLocal(0.05 + (rand() - 0.5) * 0.3, -0.36); bubbles.push({ x: P[0], y: P[1], vy: -40 - rand() * 40, t: 0, r: 2 + rand() * 4 }); }
    }
  }
  if (!cup) can.inCup = false;
  if (wasPouring !== can.pouring) sfx.pour(can.pouring ? 1 : 0);
  can.ang += (angT - can.ang) * Math.min(1, dt * 8);
  can.dipK += (dipT - can.dipK) * Math.min(1, dt * 7);
  can.wig = Math.max(0, can.wig - dt * 1.6);
  // left alone after a while, the can gives a little hop to say "use me"
  if (!held && st.idle > 9 && (st.phase === 'after' || st.L < 0.3 * VREF)) {
    can.hopT = (can.hopT || 0) - dt;
    if (can.hopT <= 0) { can.wig = 1; can.hopT = 6; cups[(rand() * 3) | 0].slosh = 1; }
  }
  for (const b of bubbles) { b.t += dt; b.y += b.vy * dt; }
  if (bubbles.length) bubbles = bubbles.filter((b) => b.t < 0.6);
}

// water falling from the can's rose (screen space, css px)
function stepStream(dt) {
  if (!stream.length) return;
  for (const q of stream) {
    q.vy += 2600 * dt; q.y += q.vy * dt;
    if (q.y >= q.ty) {
      q.done = true;
      const [u, v] = toLeaf(q.x, q.ty);
      if (Math.hypot(u, v) < 0.97 && st.phase !== 'spill') {
        landWater(u, v, q.V, q.p);
      } else {
        const X = q.x * SCALE, Y = (q.ty + RCSS * 0.25) * SCALE;
        addRipple(X, Y, 6 * SCALE, null, 0.7);
        const col = colOf(q.p);
        if (col && rand() < 0.3) addInk(X, Y, 18 * SCALE, col.rgb);
        sfx.plop(false);
      }
    }
  }
  stream = stream.filter((q) => !q.done);
}

function landWater(u, v, V, pig) {
  const r = Math.hypot(u, v), lim = 0.9;
  if (r > lim) { u *= lim / r; v *= lim / r; }
  if (drops.length > 420) {
    // plenty of beads already: add the water to the nearest one
    let best = null, bd = 1e9;
    for (const d of drops) { const q = Math.hypot(d.u - u, d.v - v); if (q < bd) { bd = q; best = d; } }
    if (best) { merge(best, makeDrop(u, v, aOf(V), pig)); drops = drops.filter((d) => !d.dead); }
  } else {
    const d = makeDrop(u, v, aOf(V), pig);
    d.z = 0.004; d.vz = -2.2 - rand();
    drops.push(d);
  }
  st.round.poured += V;
  wake();
}

// rain comes back when the leaf has (almost) no water left, so the game never stops
function stepRain(dt) {
  if (!st.rain) {
    const ok = st.phase === 'play' && st.L < 0.3 * VREF && can.held == null && !stream.length && st.pourCool <= 0;
    st.emptyT = ok ? st.emptyT + dt : 0;
    if (st.emptyT > (st.touched ? 6 : 3)) {
      const list = genRadii(Math.max(0.2 * VREF, VREF - st.L));
      for (let i = list.length - 1; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [list[i], list[j]] = [list[j], list[i]]; }
      st.rain = { t: 0, dur: 3.4, list, n: 0, pond: 0 };
      st.sunTarget = 0.16; st.emptyT = 0;
    }
    return;
  }
  const R = st.rain;
  R.t += dt;
  const want = Math.min(R.list.length, Math.floor(R.list.length * R.t / R.dur));
  while (R.n < want) {
    const r = R.list[R.n++];
    const ang = rand() * TAU, rr = Math.sqrt(rand()) * (0.86 - r);
    const d = makeDrop(Math.cos(ang) * rr, Math.sin(ang) * rr, r);
    d.z = 0.9 + rand() * 0.8; d.vz = -2.4;
    drops.push(d);
  }
  // and on the pond around the leaf
  R.pond += dt * 14;
  while (R.pond >= 1) {
    R.pond -= 1;
    addRipple(rand() * canvas.width, (0.1 + rand() * 0.9) * canvas.height, 4 * SCALE, null, 0.6);
  }
  can.water = Math.min(1, can.water + dt * 0.12);       // the rain fills the can, too
  if (R.t > R.dur + 1.2) {
    st.rain = null; st.sunTarget = 0.32; st.t = 0; st.gathering = false; st.gather = 0;
    newRound();
    discover('rain');
  }
}

// drops that went over the edge fall into the pond
function stepFallers(dt) {
  for (const f of fallers) {
    f.vh -= G * dt; f.u += f.vu * dt; f.v += f.vv * dt; f.h += f.vh * dt;
    if (f.h <= -0.55) {
      f.done = true;
      const X = CX + f.u * RPX, Y = CY - (f.v * COSP - 0.55 * SINP) * RPX;
      addRipple(X, Y, Math.max(4 * SCALE, f.a * RPX), f.col && f.col.s > 0.2 ? f.col.rgb : null, clamp(f.a * 25, 0.6, 2.4));
      if (f.col && f.col.s > 0.25) addInk(X, Y, Math.max(14 * SCALE, f.a * RPX * 2.5), f.col.rgb);
      sfx.plop(f.a > 0.06);
    }
  }
  if (fallers.length) fallers = fallers.filter((f) => !f.done);
  for (const r of ripples) r.t += dt;
  if (ripples.length) ripples = ripples.filter((r) => r.t < r.life);
  for (const k of inks) k.t += dt;
  if (inks.length) inks = inks.filter((k) => k.t < 9);
}

function startPearl() {
  st.phase = 'pearl'; st.pt = 0; st.pearlAt = st.t; st.cycles++;
  const b = drops[0];
  // what kind of pearl is it?
  const Lr = b.V / VREF, kept = b.V / (b.V + st.round.lost);
  const col = b.col && b.col.s > 0.3 ? b.col : null;
  let kind;
  if (Lr >= 1.45) kind = col ? 'jelly' : 'giant';
  else if (col) kind = col.mud ? 'mud' : 'gem';
  else if (kept >= 0.93 && st.t <= 31 && Lr >= 0.85) kind = 'great';
  else if (kept >= 0.86 && Lr >= 0.75) kind = 'good';
  else kind = 'poor';
  st.ending = kind; st.endingAt = st.clock; st.round.done = true;
  st.sunTarget = kind === 'poor' ? 0.62 : kind === 'mud' ? 0.8 : 1;
  excite(b, 0.3, 0.2); excite(b, 1.4, 0.12);
  b.hv += 3;
  st.glint = 0;
  if (kind === 'great') { sfx.chime(); sfx.tada([2093, 2637, 3136, 4186], 0.11, 0.03); sparkTimes = [0.2, 0.45, 0.7, 1.0, 1.3, 1.6, 1.9, 2.3, 2.7, 3.1, 3.6, 4.1, 4.6, 5.2]; }
  else if (kind === 'good') { sfx.chime(); sparkTimes = [0.25, 0.7, 1.2, 1.7, 2.3, 3.1, 3.9, 4.8]; }
  else if (kind === 'poor') { sfx.tada([784, 659], 0.3, 0.05); sparkTimes = [0.6, 2.2, 4.0]; }
  else if (kind === 'gem') { sfx.chime(); sfx.tada([1175, 1397, 1760], 0.14, 0.03); sparkTimes = [0.25, 0.6, 1.0, 1.5, 2.0, 2.6, 3.3, 4.0, 4.8, 5.5]; }
  else if (kind === 'mud') { sfx.tada([392, 330, 262, 330, 392, 523], 0.13, 0.06); sparkTimes = [0.8, 2.0, 3.5, 5.0]; }
  else { sfx.giant(); setTimeout(() => sfx.chime(), 600); b.hv += 5; excite(b, 0.9, 0.3); sparkTimes = [0.3, 0.6, 1.0, 1.4, 1.9, 2.4, 3.0, 3.6, 4.3, 5.0, 5.6];
    // the heavy leaf bobs: rings spread on the pond all around it
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; addRipple(CX + Math.cos(a) * RPX * 1.02, CY - (Math.sin(a) * COSP - 0.5 * SINP) * RPX, 12 * SCALE, null, 2.2); }
  }
  discover(kind, col ? col.rgb : null);
}

function splitBig(b) {
  b = b || largest();
  const whole = drops.length === 1 || st.phase === 'after';
  const rs = genRadii(b.V * 0.995);
  drops = drops.filter((d) => d !== b);
  for (const r of rs) {
    const ang = rand() * TAU, off = Math.sqrt(rand()) * b.a * 0.75;
    const d = makeDrop(b.u + Math.cos(ang) * off, b.v + Math.sin(ang) * off, r, b.p);
    const sp = 0.3 + rand() * 1.3, va = ang + (rand() - 0.5) * 0.8;
    d.vu = Math.cos(va) * sp; d.vv = Math.sin(va) * sp;
    d.z = 0.002; d.vz = 1.2 + rand() * 2.4; d.nm = 0.6;
    excite(d, rand() * TAU, 0.2);
    drops.push(d);
  }
  b.dead = true;
  if (whole) {
    st.phase = 'play'; st.t = 0; st.pt = 0; st.sunTarget = 0.32; st.taps = [];
    st.V0 = totalVolume(); st.gathering = false; st.gather = 0; st.ending = null;
    newRound();
    st.hint.next = st.clock + 8;
  } else { st.t = Math.min(st.t, 25); st.gathering = false; st.gather = 0; }
  sfx.splash();
  discover('split', b.col ? b.col.rgb : null);
}
function newRound() { st.round = { lost: 0, flyT: [], poured: 0 }; }

// ---- sparkles ----
let sparkTimes = [];
function updateSparks(dt) {
  if (st.phase === 'pearl') {
    while (sparkTimes.length && st.pt >= sparkTimes[0]) {
      sparkTimes.shift();
      const d = largest();
      if (d) {
        const ang = Math.PI * (1.05 + rand() * 0.8);
        const onRim = rand() < 0.5;
        sparks.push({
          d, ox: onRim ? Math.cos(ang) * 0.86 : -0.38 + (rand() - 0.5) * 0.12,
          oy: onRim ? Math.sin(ang) * 0.86 : -0.5 + (rand() - 0.5) * 0.1,
          t: 0, life: 0.9 + rand() * 0.5, s: 0.35 + rand() * 0.45, rot: rand() * 0.6,
        });
      }
    }
    if (st.glint >= 0) st.glint += dt;
  } else if (st.phase === 'after' && drops.length && rand() < dt * (st.ending === 'poor' ? 0.12 : 0.35)) {
    sparks.push({ d: largest(), ox: -0.38, oy: -0.5, t: 0, life: 1.0, s: 0.35 + rand() * 0.3, rot: rand() * 0.6 });
  }
  for (const s of sparks) s.t += dt;
  sparks = sparks.filter((s) => s.t < s.life && !s.d.dead);
}

// ============================================================
// rendering
// ============================================================
const LA = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };   // leaf texture -> device px
const PJ = { ux: 0, uy: 0, vx: 0, vy: 0, nx: 0, ny: 0 }; // leaf (u,v,h) -> device px offsets

function computeProjection() {
  const dx = tilt.x, dy = tilt.y, s = Math.hypot(dx, dy);
  const cosT = Math.sqrt(Math.max(0, 1 - s * s));
  // rotation of leaf frame (Rodrigues); columns = images of e_u, e_v, e_n
  let Mu, Mv, Mn;
  if (s < 1e-6) { Mu = [1, 0, 0]; Mv = [0, 1, 0]; Mn = [0, 0, 1]; }
  else {
    const kx = -dy / s, ky = dx / s, oc = 1 - cosT;
    Mu = [cosT + kx * kx * oc, kx * ky * oc, -dx];
    Mv = [kx * ky * oc, cosT + ky * ky * oc, -dy];
    Mn = [dx, dy, cosT];
  }
  PJ.ux = RPX * Mu[0]; PJ.uy = -RPX * (Mu[1] * COSP + Mu[2] * SINP);
  PJ.vx = RPX * Mv[0]; PJ.vy = -RPX * (Mv[1] * COSP + Mv[2] * SINP);
  PJ.nx = RPX * Mn[0]; PJ.ny = -RPX * (Mn[1] * COSP + Mn[2] * SINP);
  // texture px -> device px
  LA.a = PJ.ux / TR; LA.b = PJ.uy / TR; LA.c = -PJ.vx / TR; LA.d = -PJ.vy / TR;
  LA.e = CX - (PJ.ux - PJ.vx) * TC / TR; LA.f = CY - (PJ.uy - PJ.vy) * TC / TR;
}

function setLeafTransform(c, dyPx) { c.setTransform(LA.a, LA.b, LA.c, LA.d, LA.e, LA.f + (dyPx || 0)); }

let lastDrawMs = 0;
const SKIP = new Set();   // test hook: skip layers when measuring
function render() {
  const t0 = performance.now();
  const c = ctx;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'low';
  if (!SKIP.has('bg')) c.drawImage(bgCanvas, 0, 0);
  computeProjection();
  drawPond(c);
  drawFallers(c, true);

  // the leaf
  setLeafTransform(c);
  if (!SKIP.has('leaf')) c.drawImage(leafTex, 0, 0);
  if (!SKIP.has('light')) drawLeafLight(c);

  // per-drop projection
  for (const d of drops) {
    const hh = d.c * (1 + d.h * 0.8) + d.z;
    d.fx = CX + d.u * PJ.ux + d.v * PJ.vx;
    d.fy = CY + d.u * PJ.uy + d.v * PJ.vy;
    d.sx = d.fx + hh * PJ.nx; d.sy = d.fy + hh * PJ.ny;
    const a = d.a * (1 - d.h * 0.35), cc = d.c * (1 + d.h * 0.8);
    d.rx = a * RPX; d.ry = Math.sqrt(a * a * COSP * COSP + cc * cc * SINP * SINP) * RPX;
    d.key = d.fy;
  }
  if (!SKIP.has('shadows')) drawShadows(c);
  if (st.pearl > 0.02 && (st.phase === 'pearl' || st.phase === 'after') && drops.length) drawHalo(c, largest());
  drops.sort((p, q) => p.key - q.key);
  if (!SKIP.has('drops')) for (const d of drops) {
    if (d.hold > 0) continue;
    if (d.rx > 22 * SCALE) drawBigDrop(c, d);
    else drawSmallDrop(c, d);
  }
  drawFallers(c, false);
  drawStream(c);
  drawSparks(c);
  drawCups(c);
  drawCan(c);
  drawCarried(c);
  drawHint(c);
  drawFound(c);
  if (st.fade > 0) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = `rgba(6,14,12,${st.fade})`; c.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (DEBUG) drawDebug(c);
  lastDrawMs = performance.now() - t0;
}

function drawLeafLight(c) {
  // tilting the leaf toward / away from the light changes its brightness
  const dl = tilt.x * LIGHT[0] + tilt.y * LIGHT[1];
  setLeafTransform(c);
  const s = Math.hypot(tilt.x, tilt.y);
  const k = clamp(dl * 1.6, -0.22, 0.22), A = Math.abs(k);
  if (s > 0.004 && A > 0.008) {
    const ux = tilt.x / s, uy = tilt.y / s;
    const g = c.createLinearGradient(TC - ux * TR, TC + uy * TR, TC + ux * TR, TC - uy * TR);
    const col = k > 0 ? '255,250,230' : '0,12,6';
    g.addColorStop(0, `rgba(${col},${A * 0.6})`); g.addColorStop(1, `rgba(${col},${A * 1.2})`);
    c.fillStyle = g; c.fill(leafPath);
  }
  // sunlight breaking through
  const extra = st.sun - SUN0;
  if (extra > 0.01) {
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = sunGradient(c, extra); c.fill(leafPath);
    c.globalCompositeOperation = 'source-over';
  }
}

function drawShadows(c) {
  // shadow + caustic drawn in the leaf plane (foreshortened by the leaf transform)
  const ang = Math.atan2(-SHD[1], SHD[0]);       // texture y is down
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const a = LA.a * ca + LA.c * sa, b = LA.b * ca + LA.d * sa;
  const cc = -LA.a * sa + LA.c * ca, dd = -LA.b * sa + LA.d * ca;
  const sun = st.sun;
  c.globalAlpha = 0.75 + 0.25 * sun;
  for (const d of drops) {
    if (d.hold > 0) continue;
    const lift = d.c + d.z;
    const off = lift * SHD[2] * 0.75;
    const u = d.u + SHD[0] * off, v = d.v + SHD[1] * off;
    const X = TC + u * TR, Y = TC - v * TR;
    const fl = 1 + d.z * 6;
    const L = d.a * TR * 2 * (1.35 + 0.9 * d.c / Math.max(d.a, 1e-4)) * fl, Wd = d.a * TR * 2.1 * fl;
    c.globalAlpha = (0.7 + 0.3 * sun) / (fl * fl);
    c.setTransform(a * L, b * L, cc * Wd, dd * Wd, LA.a * X + LA.c * Y + LA.e, LA.b * X + LA.d * Y + LA.f);
    c.drawImage(shadowSprite, -0.5, -0.5, 1, 1);
  }
  // caustics (light focused by each bead) - brighter when the sun is out
  c.globalCompositeOperation = 'lighter';
  for (const d of drops) {
    if (d.a < 0.007 || d.hold > 0) continue;
    const lift = d.c + d.z;
    const off = lift * SHD[2] * 1.05 + d.a * 0.15;
    const u = d.u + SHD[0] * off, v = d.v + SHD[1] * off;
    const X = TC + u * TR, Y = TC - v * TR;
    const fl = 1 + d.z * 8;
    const L = d.a * TR * 1.25 * fl, Wd = d.a * TR * 0.85 * fl;
    c.globalAlpha = (0.22 + 0.6 * sun) / (fl * fl);
    c.setTransform(a * L, b * L, cc * Wd, dd * Wd, LA.a * X + LA.c * Y + LA.e, LA.b * X + LA.d * Y + LA.f);
    // light through coloured water throws coloured light on the leaf
    c.drawImage(d.col && d.col.s > 0.2 ? colGlow(d.col) : causticSprite, -0.5, -0.5, 1, 1);
  }
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 1;
}

function drawHalo(c, d) {
  // light gathered by the pearl glows on the leaf around it, pulsing with its wobble
  const pul = 1 + 0.25 * Math.hypot(d.m[0], d.m[1]) * 4 + 0.15 * d.h;
  const k = st.pearl * (0.55 + 0.45 * st.sun) * (st.ending === 'poor' ? 0.5 : 1);
  const off = d.c * SHD[2] * 0.9;
  const u = d.u + SHD[0] * off, v = d.v + SHD[1] * off;
  const X = TC + u * TR, Y = TC - v * TR;
  const col = d.col && d.col.s > 0.2 ? d.col : null;
  setLeafTransform(c);
  c.globalCompositeOperation = 'lighter';
  const R1 = Math.min(d.a, 0.3) * TR * 2.1 * pul;
  c.globalAlpha = (col ? 0.3 : 0.16) * k;
  c.drawImage(col ? colGlow(col) : glowSprite, X - R1, Y - R1, R1 * 2, R1 * 2);
  const R2 = d.a * TR * 0.75 * pul;
  c.globalAlpha = 0.35 * k;
  c.drawImage(col ? colGlow(col) : causticSprite, X - R2, Y - R2, R2 * 2, R2 * 2);
  if (st.ending === 'great') {
    // the best pearl: a faint rainbow ring of light around it on the leaf
    const R = d.a * TR * (1.75 + 0.1 * Math.sin(st.clock * 1.7)) * pul, w = d.a * TR * 0.09;
    const RB = ['255,90,90', '255,170,60', '255,240,90', '110,230,120', '90,170,255', '170,110,255'];
    for (let i = 0; i < RB.length; i++) {
      c.globalAlpha = 0.22 * k;
      c.strokeStyle = `rgb(${RB[i]})`; c.lineWidth = w;
      c.beginPath(); c.arc(X, Y, R + (i - 2.5) * w * 0.95, 0, TAU); c.stroke();
    }
  }
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
}

function pickSprite(px) {
  for (const s of dropSprites) if (s.width >= px) return s;
  return dropSprites[dropSprites.length - 1];
}

function pickFrom(chain, px) {
  for (const s of chain) if (s.width >= px) return s;
  return chain[chain.length - 1];
}
function drawSmallDrop(c, d) {
  const m = d.m, A = Math.hypot(m[0], m[1]);
  const spr = pickSprite(d.rx * 2.2);
  const cs = d.col ? pickFrom(colSprites(d.col), d.rx * 2.2) : null;
  if (d.z > 0.004 && d.vz < -0.6) {
    // a falling drop is drawn a little stretched (motion)
    const s = 1 + Math.min(0.55, -d.vz * 0.14), w = 1 / Math.sqrt(s);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(spr, d.sx - d.rx * w, d.sy - d.ry * s, d.rx * 2 * w, d.ry * 2 * s);
    if (cs) { c.globalAlpha = d.col.s; c.drawImage(cs, d.sx - d.rx * w, d.sy - d.ry * s, d.rx * 2 * w, d.ry * 2 * s); c.globalAlpha = 1; }
  } else if (A < 0.006) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(spr, d.sx - d.rx, d.sy - d.ry, d.rx * 2, d.ry * 2);
    if (cs) { c.globalAlpha = d.col.s; c.drawImage(cs, d.sx - d.rx, d.sy - d.ry, d.rx * 2, d.ry * 2); c.globalAlpha = 1; }
  } else {
    const al = 0.5 * Math.atan2(m[1], m[0]), ca = Math.cos(al), sa = Math.sin(al);
    const p = 1 + A, q = 1 - A;
    const w00 = ca * ca * p + sa * sa * q, w01 = ca * sa * (p - q), w11 = sa * sa * p + ca * ca * q;
    c.setTransform(w00 * d.rx, w01 * d.rx, w01 * d.ry, w11 * d.ry, d.sx, d.sy);
    c.drawImage(spr, -1, -1, 2, 2);
    if (cs) { c.globalAlpha = d.col.s; c.drawImage(cs, -1, -1, 2, 2); c.globalAlpha = 1; }
  }
}

function dropPath(d, sx, sy, rx, ry) {
  const m = d.m, N = 64, path = new Path2D();
  for (let k = 0; k <= N; k++) {
    const p = (k / N) * TAU;
    const dl = m[0] * Math.cos(2 * p) + m[1] * Math.sin(2 * p) + m[4] * Math.cos(3 * p) + m[5] * Math.sin(3 * p)
      + m[8] * Math.cos(4 * p) + m[9] * Math.sin(4 * p);
    const r = 1 + dl, X = sx + rx * r * Math.cos(p), Y = sy + ry * r * Math.sin(p);
    k ? path.lineTo(X, Y) : path.moveTo(X, Y);
  }
  path.closePath();
  return path;
}

function drawBigDrop(c, d) {
  const { sx, sy, rx, ry } = d;
  const m = d.m;
  const path = dropPath(d, sx, sy, rx, ry);
  const sun = st.sun, pearl = st.pearl;
  // highlight follows the wobbling surface
  const hx = m[0] * 0.5 + m[4] * 0.3, hy = m[1] * 0.5 + m[5] * 0.3 - d.h * 0.4;
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clip(path);
  // 1) the leaf seen through the water, magnified
  const k = 1.32;
  c.setTransform(LA.a * k, LA.b * k, LA.c * k, LA.d * k, LA.e * k + (1 - k) * d.fx, LA.f * k + (1 - k) * d.fy);
  const tu = TC + d.u * TR, tv = TC - d.v * TR, rs = d.a * TR * 1.25;
  const x0 = clamp(tu - rs, 0, TEX - 2), y0 = clamp(tv - rs, 0, TEX - 2);
  const x1 = clamp(tu + rs, x0 + 1, TEX), y1 = clamp(tv + rs, y0 + 1, TEX);
  c.drawImage(leafTex, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
  // work in unit-ellipse space, deformed by the main (n=2) wobble so shading follows the shape
  {
    const A = Math.min(0.3, Math.hypot(m[0], m[1])), al = 0.5 * Math.atan2(m[1], m[0]);
    const ca = Math.cos(al), sa = Math.sin(al), p = 1 + A, q = 1 - A;
    const w00 = ca * ca * p + sa * sa * q, w01 = ca * sa * (p - q), w11 = sa * sa * p + ca * ca * q;
    c.setTransform(w00 * rx, w01 * rx, w01 * ry, w11 * ry, sx, sy);
  }
  c.fillStyle = 'rgba(16,44,40,0.26)'; c.fillRect(-1.5, -1.5, 3, 3);
  // coloured water (blending over a few seconds while a new colour swirls in)
  let crgb = d.col ? d.col.rgb : null, cs = d.col ? d.col.s : 0;
  if (d.swirl) {
    const q = smooth(0.2, 2.6, d.swirl.t), o = d.swirl.old || crgb || d.swirl.rgb;
    if (crgb) crgb = [lerp(o[0], crgb[0], q), lerp(o[1], crgb[1], q), lerp(o[2], crgb[2], q)];
    cs = lerp(d.swirl.oldS, cs, q);
  }
  if (crgb && cs > 0.02) {
    cs = Math.min(1, cs * 1.3);
    const k = 0.92 * cs;
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = rgbStr([lerp(255, crgb[0], k), lerp(255, crgb[1], k), lerp(255, crgb[2], k)], 1);
    c.fillRect(-1.5, -1.5, 3, 3);
    c.globalCompositeOperation = 'source-over';
    const g0 = c.createRadialGradient(0.1, 0.35, 0, 0, 0.1, 1.05);
    g0.addColorStop(0, rgbStr([lerp(crgb[0], 255, 0.3), lerp(crgb[1], 255, 0.3), lerp(crgb[2], 255, 0.3)], 0.62 * cs));
    g0.addColorStop(1, rgbStr(crgb, 0.32 * cs));
    c.fillStyle = g0; c.fillRect(-1.5, -1.5, 3, 3);
  }
  if (d.swirl) {
    // a ribbon of the new colour curls round inside before it blends
    const sw = d.swirl, al = 1 - smooth(0.4, 2.8, sw.t);
    c.save(); c.rotate(sw.ang + sw.t * 2.4); c.lineCap = 'round';
    for (let arm = 0; arm < 2; arm++) {
      for (let k = 0; k < 28; k++) {
        const t0 = k / 28, t1 = (k + 1) / 28;
        const sp = 0.25 + 0.75 * smooth(0, 1.4, sw.t);
        const th0 = t0 * TAU * 1.3 + arm * Math.PI, th1 = t1 * TAU * 1.3 + arm * Math.PI;
        c.strokeStyle = rgbStr(sw.rgb, 0.75 * al * (1 - t0 * 0.6));
        c.lineWidth = 0.16 * (1 - t0 * 0.75) * (0.6 + 0.4 * sp);
        c.beginPath(); c.moveTo(Math.cos(th0) * (0.06 + 0.78 * t0 * sp), Math.sin(th0) * (0.06 + 0.78 * t0 * sp));
        c.lineTo(Math.cos(th1) * (0.06 + 0.78 * t1 * sp), Math.sin(th1) * (0.06 + 0.78 * t1 * sp)); c.stroke();
      }
    }
    c.restore();
  }
  // inverted sky: darker top, bright silver bottom
  let g = c.createLinearGradient(0, -1, 0, 1);
  g.addColorStop(0, 'rgba(8,26,24,0.42)'); g.addColorStop(0.45, 'rgba(10,30,28,0.05)');
  g.addColorStop(0.75, 'rgba(210,226,222,0.12)'); g.addColorStop(1, 'rgba(232,242,238,0.55)');
  c.fillStyle = g; c.fillRect(-1.5, -1.5, 3, 3);
  // silver band where light is totally reflected by the air film under the drop
  const sil = (0.55 + 0.3 * pearl + 0.1 * sun) * (1 - 0.45 * cs);
  g = c.createRadialGradient(0, -0.06, 0, 0, 0.02, 1.0);
  g.addColorStop(0, 'rgba(220,232,230,0)'); g.addColorStop(0.55, 'rgba(220,232,230,0)');
  g.addColorStop(0.85, `rgba(214,228,226,${0.3 * sil})`); g.addColorStop(1, `rgba(230,240,238,${0.4 * sil})`);
  c.fillStyle = g; c.fillRect(-1.5, -1.5, 3, 3);
  // silver band and dark rim that follow the true (wobbling) outline
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0); c.lineJoin = 'round';
  // many thin, faint strokes add up to a smooth falloff toward the edge
  c.strokeStyle = `rgba(240,247,245,${0.075 * sil})`;
  for (let i = 10; i >= 1; i--) { c.lineWidth = rx * 0.4 * i / 10; c.stroke(path); }
  c.strokeStyle = 'rgba(10,30,26,0.16)';
  for (let i = 5; i >= 1; i--) { c.lineWidth = rx * 0.1 * i / 5; c.stroke(path); }
  c.strokeStyle = 'rgba(8,24,20,0.42)'; c.lineWidth = Math.max(1.5 * SCALE, rx * 0.016); c.stroke(path);
  c.restore();
  // brighter crescent on the near (lower) side
  g = c.createRadialGradient(0, -0.45, 0.2, 0, -0.45, 1.42);
  g.addColorStop(0, 'rgba(240,248,246,0)'); g.addColorStop(0.72, 'rgba(240,248,246,0)');
  g.addColorStop(0.9, `rgba(244,250,248,${0.45 * sil})`); g.addColorStop(1, 'rgba(244,250,248,0)');
  c.fillStyle = g; c.fillRect(-1.5, -1.5, 3, 3);
  // light focused inside the drop (lower right)
  c.globalCompositeOperation = 'lighter';
  g = c.createRadialGradient(0.28 - hx, 0.55 - hy, 0, 0.28 - hx, 0.55 - hy, 0.5);
  g.addColorStop(0, `rgba(120,118,96,${0.35 + 0.45 * sun})`); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(-1.5, -1.5, 3, 3);
  c.globalCompositeOperation = 'source-over';
  // pearl lustre: milky sheen + faint iridescence
  if (pearl > 0.01) {
    g = c.createRadialGradient(-0.25 + hx, -0.3 + hy, 0, -0.1, -0.1, 1.05);
    g.addColorStop(0, `rgba(250,252,255,${0.30 * pearl})`); g.addColorStop(0.55, `rgba(235,240,245,${0.12 * pearl})`);
    g.addColorStop(1, 'rgba(235,240,245,0)');
    c.fillStyle = g; c.fillRect(-1.5, -1.5, 3, 3);
    g = c.createLinearGradient(-1, -1, 1, 1);
    g.addColorStop(0, `rgba(255,214,236,${0.10 * pearl})`); g.addColorStop(0.5, `rgba(206,232,255,${0.08 * pearl})`);
    g.addColorStop(1, `rgba(255,240,206,${0.10 * pearl})`);
    c.fillStyle = g; c.fillRect(-1.5, -1.5, 3, 3);
  }
  // sky window reflection on the top surface
  c.save();
  c.translate(-0.24 + hx, -0.5 + hy); c.rotate(-0.28); c.scale(0.56, 0.22);
  g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  const wa = 0.5 + 0.25 * sun + 0.15 * pearl;
  g.addColorStop(0, `rgba(255,255,255,${wa})`); g.addColorStop(0.55, `rgba(240,248,252,${wa * 0.45})`); g.addColorStop(1, 'rgba(240,248,252,0)');
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.fill();
  c.restore();
  // glint sweeping across at the big moment
  if (st.glint >= 0 && st.glint < 2.2) {
    const gp = lerp(-1.6, 1.6, smooth(0.3, 1.9, st.glint));
    c.globalCompositeOperation = 'lighter';
    g = c.createLinearGradient(gp - 0.35, -0.35 + gp * 0.2, gp + 0.35, 0.35 + gp * 0.2);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,250,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(-1.5, -1.5, 3, 3);
    c.globalCompositeOperation = 'source-over';
  }
  c.restore();
  // crisp sun specular + bloom (unclipped)
  const spx = sx + rx * (-0.36 + hx), spy = sy + ry * (-0.52 + hy);
  const sr = Math.min(rx, ry);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'lighter';
  c.globalAlpha = 0.35 + 0.45 * sun + 0.2 * pearl;
  const gs = sr * (0.55 + 0.25 * pearl);
  c.drawImage(glowSprite, spx - gs, spy - gs, gs * 2, gs * 2);
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = 'rgba(255,255,255,0.97)';
  c.beginPath(); c.ellipse(spx, spy, sr * 0.085, sr * 0.06, -0.4, 0, TAU); c.fill();
  // outline
  c.lineWidth = 1.2 * SCALE; c.strokeStyle = 'rgba(10,28,24,0.45)'; c.stroke(path);
}

function drawSparks(c) {
  if (!sparks.length) return;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'lighter';
  for (const s of sparks) {
    const d = s.d, k = Math.sin(Math.PI * clamp(s.t / s.life, 0, 1));
    const size = Math.min(d.rx, 140 * SCALE) * s.s * (0.6 + 0.4 * k);
    const x = d.sx + d.rx * s.ox, y = d.sy + d.ry * s.oy;
    c.globalAlpha = k * 0.9;
    const ca = Math.cos(s.rot + s.t * 0.4), sa = Math.sin(s.rot + s.t * 0.4);
    c.setTransform(ca * size, sa * size, -sa * size, ca * size, x, y);
    c.drawImage(sparkSprite, -1, -1, 2, 2);
  }
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  c.setTransform(1, 0, 0, 1, 0, 0);
}

function drawHint(c) {
  // a soft "ghost fingertip": slides along the edge (tilt the leaf), or presses the raised side of a tipped leaf
  const h = st.hint;
  if (h.alpha <= 0.01) return;
  c.setTransform(1, 0, 0, 1, 0, 0);
  const r = 32 * SCALE, A = h.alpha;
  const pos = (t) => {
    if (h.mode === 'right') {
      const u = -st.spillDir[0] * 0.62, v = -st.spillDir[1] * 0.62;
      return [(CXCSS + u * RCSS) * SCALE, (CYCSS - v * RCSS * COSP) * SCALE];
    }
    const ang = h.a0 + t * 0.62;
    return [(CXCSS + Math.cos(ang) * 0.66 * RCSS) * SCALE, (CYCSS - Math.sin(ang) * 0.66 * RCSS * COSP) * SCALE];
  };
  // fading trail
  if (h.mode !== 'right') for (let k = 6; k >= 1; k--) {
    const t = h.t - k * 0.07; if (t < 0.3) continue;
    const [x, y] = pos(t);
    c.globalAlpha = A * 0.12 * (1 - k / 7);
    c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x, y, r * (1 - k * 0.06), 0, TAU); c.fill();
  }
  const [x, y] = pos(h.t);
  // press ripples
  const presses = h.mode === 'right' ? [0.1, 0.9, 1.7] : [0.05, 0.35];
  for (const t0 of presses) {
    const q = (h.t - t0) / 0.9;
    if (q > 0 && q < 1) {
      c.globalAlpha = A * 0.55 * (1 - q);
      c.lineWidth = 2.5 * SCALE; c.strokeStyle = '#ffffff';
      c.beginPath(); c.arc(x, y, r * (1 + 1.6 * q), 0, TAU); c.stroke();
    }
  }
  c.globalAlpha = A * 0.22;
  c.lineWidth = 7 * SCALE; c.strokeStyle = 'rgb(0,30,20)';
  c.beginPath(); c.arc(x, y, r + 3 * SCALE, 0, TAU); c.stroke();
  c.globalAlpha = A * 0.4;
  c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  c.globalAlpha = A * 0.9;
  c.lineWidth = 3 * SCALE; c.strokeStyle = '#ffffff'; c.stroke();
  c.globalAlpha = 1;
}

// ---- pond: colour clouds and rings ----
function drawPond(c) {
  if (!ripples.length && !inks.length) return;
  c.setTransform(1, 0, 0, 1, 0, 0);
  for (const k of inks) {
    const R = k.r * (1 + 2.2 * smooth(0, 6, k.t)), a = 0.4 * (1 - smooth(3, 9, k.t)) * smooth(0, 0.3, k.t);
    if (a < 0.01) continue;
    c.save(); c.translate(k.x, k.y); c.scale(1, COSP * 0.9);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, R);
    g.addColorStop(0, rgbStr(k.rgb, a)); g.addColorStop(0.6, rgbStr(k.rgb, a * 0.55)); g.addColorStop(1, rgbStr(k.rgb, 0));
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.fill();
    c.restore();
  }
  for (const r of ripples) {
    const q = r.t / r.life, R = r.r0 + q * (28 + 46 * q) * SCALE * r.k;
    const a = Math.pow(1 - q, 1.5) * 0.5;
    c.strokeStyle = r.rgb ? rgbStr(r.rgb, a) : `rgba(214,236,230,${a})`;
    c.lineWidth = (0.6 + 1.8 * (1 - q)) * SCALE;
    for (const f of [1, 0.6]) {
      c.beginPath(); c.ellipse(r.x, r.y, R * f, R * f * COSP * 0.8, 0, 0, TAU); c.stroke();
    }
  }
}

function drawFallers(c, far) {
  if (!fallers.length) return;
  c.setTransform(1, 0, 0, 1, 0, 0);
  for (const f of fallers) {
    if ((f.v > 0.1) !== far) continue;
    const X = CX + f.u * RPX, Y = CY - (f.v * COSP + f.h * SINP) * RPX;
    const r = Math.max(1.5 * SCALE, f.a * RPX), s = 1 + Math.min(0.6, -f.vh * 0.12), w = 1 / Math.sqrt(s);
    c.drawImage(pickSprite(r * 2.2), X - r * w, Y - r * s, r * 2 * w, r * 2 * s);
    if (f.col) { c.globalAlpha = f.col.s; c.drawImage(pickFrom(colSprites(f.col), r * 2.2), X - r * w, Y - r * s, r * 2 * w, r * 2 * s); c.globalAlpha = 1; }
  }
}

function drawStream(c) {
  if (!stream.length) return;
  c.setTransform(1, 0, 0, 1, 0, 0);
  for (const q of stream) {
    const r = aOf(q.V) * RPX * 0.85, X = q.x * SCALE, Y = q.y * SCALE, s = 1 + Math.min(0.7, q.vy * 0.0006);
    c.drawImage(pickSprite(r * 2.2), X - r / s, Y - r * s, r * 2 / s, r * 2 * s);
    if (q.col === undefined) q.col = colOf(q.p);
    if (q.col) { c.globalAlpha = q.col.s; c.drawImage(pickFrom(colSprites(q.col), r * 2.2), X - r / s, Y - r * s, r * 2 / s, r * 2 * s); c.globalAlpha = 1; }
  }
}

// ---- colour cups (morning-glory water in little glasses) ----
function drawCups(c) {
  for (const cp of cups) {
    const r = cp.r * SCALE, x = cp.x * SCALE, y = cp.y * SCALE, col = POT_RGB[cp.k];
    c.setTransform(1, 0, 0, 1, 0, 0);
    // soft shadow on the water
    c.fillStyle = 'rgba(0,10,8,0.35)';
    c.beginPath(); c.ellipse(x + r * 0.15, y + r * 0.95, r * 0.95, r * 0.3, 0, 0, TAU); c.fill();
    const top = y - r * 0.95, bot = y + r * 0.9, wt = r * 0.82, wb = r * 0.62;
    const glass = new Path2D();
    glass.moveTo(x - wt, top); glass.lineTo(x - wb, bot); glass.quadraticCurveTo(x, bot + r * 0.18, x + wb, bot); glass.lineTo(x + wt, top); glass.closePath();
    c.fillStyle = 'rgba(210,236,232,0.16)'; c.fill(glass);
    // coloured water inside, its surface sloshing
    const sl = cp.slosh * Math.sin(st.clock * 14) * 0.25;
    const lv = top + r * 0.55, ww = lerp(wt, wb, 0.55 / 1.85);
    c.save(); c.clip(glass);
    const g = c.createLinearGradient(0, lv, 0, bot);
    g.addColorStop(0, rgbStr(col, 0.92)); g.addColorStop(1, rgbStr([col[0] * 0.6, col[1] * 0.6, col[2] * 0.6], 0.95));
    c.fillStyle = g;
    c.beginPath(); c.moveTo(x - ww * 1.2, lv + sl * r); c.lineTo(x + ww * 1.2, lv - sl * r); c.lineTo(x + ww * 1.2, bot + r); c.lineTo(x - ww * 1.2, bot + r); c.fill();
    c.restore();
    c.fillStyle = rgbStr([lerp(col[0], 255, 0.45), lerp(col[1], 255, 0.45), lerp(col[2], 255, 0.45)], 0.9);
    c.beginPath(); c.ellipse(x, lv, ww * 0.98, r * 0.13, -sl * 0.5, 0, TAU); c.fill();
    // glass rim and shine
    c.strokeStyle = 'rgba(235,250,246,0.7)'; c.lineWidth = 1.6 * SCALE; c.stroke(glass);
    c.beginPath(); c.ellipse(x, top, wt, r * 0.16, 0, 0, TAU); c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.45)';
    c.beginPath(); c.moveTo(x - wt * 0.7, top + r * 0.2); c.lineTo(x - wb * 0.62, bot - r * 0.2); c.lineTo(x - wb * 0.42, bot - r * 0.2); c.lineTo(x - wt * 0.5, top + r * 0.2); c.fill();
  }
}

// ---- the watering can ----
function drawCan(c) {
  const s = can.size * SCALE;
  const hop = Math.sin(can.wig * Math.PI) * 0.18 * s;
  const X = can.x * SCALE, Y = (can.y + can.dipK * can.size * 0.18) * SCALE - hop;
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (can.held == null) {
    c.fillStyle = 'rgba(0,10,8,0.35)';
    c.beginPath(); c.ellipse(X + s * 0.08, can.y * SCALE + s * 0.42, s * 0.55, s * 0.14, 0, 0, TAU); c.fill();
  } else if (can.dipK > 0.3) {
    c.fillStyle = `rgba(200,230,224,${0.25 * can.dipK})`;
    c.beginPath(); c.ellipse(X, Y + s * 0.3, s * 0.6, s * 0.16, 0, 0, TAU); c.fill();
  }
  const rot = can.ang + Math.sin(can.wig * 14) * 0.12 * can.wig;
  c.setTransform(Math.cos(rot) * s, Math.sin(rot) * s, -Math.sin(rot) * s, Math.cos(rot) * s, X, Y);
  const lw = 1 / s;
  // spout + rose
  let g = c.createLinearGradient(-1.1, -0.4, -0.4, 0.2);
  g.addColorStop(0, '#5fae9f'); g.addColorStop(1, '#3f8478');
  c.fillStyle = g;
  c.beginPath(); c.moveTo(-0.42, 0.24); c.lineTo(-1.06, -0.36); c.lineTo(-1.1, -0.44); c.lineTo(-0.42, 0.02); c.closePath(); c.fill();
  c.save(); c.translate(-1.13, -0.45); c.rotate(-0.75);
  c.fillStyle = '#4c978a'; c.beginPath(); c.ellipse(0, 0, 0.07, 0.12, 0, 0, TAU); c.fill();
  c.fillStyle = '#8fd6c8'; c.beginPath(); c.ellipse(-0.02, 0, 0.045, 0.1, 0, 0, TAU); c.fill();
  c.fillStyle = 'rgba(30,70,64,0.8)';
  for (const [a, b] of [[-0.02, -0.05], [-0.02, 0], [-0.02, 0.05], [-0.03, -0.025], [-0.03, 0.025]]) { c.beginPath(); c.arc(a, b, 0.009, 0, TAU); c.fill(); }
  c.restore();
  // handle
  c.strokeStyle = '#3f8478'; c.lineWidth = 0.085; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-0.12, -0.36); c.quadraticCurveTo(0.4, -0.95, 0.52, -0.08); c.stroke();
  c.strokeStyle = 'rgba(190,240,230,0.5)'; c.lineWidth = 0.025;
  c.beginPath(); c.moveTo(-0.1, -0.4); c.quadraticCurveTo(0.36, -0.9, 0.47, -0.12); c.stroke();
  // body
  g = c.createLinearGradient(-0.5, 0, 0.5, 0);
  g.addColorStop(0, '#a6e3d6'); g.addColorStop(0.35, '#7cc8ba'); g.addColorStop(1, '#4b968a');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(-0.42, -0.34); c.lineTo(0.42, -0.34); c.lineTo(0.48, 0.3); c.quadraticCurveTo(0.48, 0.4, 0.38, 0.4);
  c.lineTo(-0.38, 0.4); c.quadraticCurveTo(-0.48, 0.4, -0.48, 0.3); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(30,80,72,0.6)'; c.lineWidth = 2 * lw * SCALE; c.stroke();
  // band and shine
  c.fillStyle = 'rgba(255,255,255,0.32)';
  c.beginPath(); c.moveTo(-0.33, -0.26); c.lineTo(-0.24, -0.26); c.lineTo(-0.28, 0.32); c.lineTo(-0.37, 0.32); c.fill();
  c.fillStyle = 'rgba(40,100,90,0.35)'; c.fillRect(-0.45, 0.12, 0.92, 0.05);
  // opening: shows the water inside (its colour and how full it is)
  c.fillStyle = '#25524b'; c.beginPath(); c.ellipse(0, -0.34, 0.42, 0.085, 0, 0, TAU); c.fill();
  if (can.water > 0.01) {
    const wc = colOf(can.p), base = [150, 200, 214];
    const col = wc ? [lerp(base[0], wc.rgb[0], wc.s), lerp(base[1], wc.rgb[1], wc.s), lerp(base[2], wc.rgb[2], wc.s)] : base;
    const k = 0.35 + 0.65 * can.water;
    c.fillStyle = rgbStr(col, 0.4 + 0.55 * can.water);
    c.beginPath(); c.ellipse(0, -0.34 + 0.02 * (1 - can.water), 0.38 * k, 0.07 * k, 0, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.beginPath(); c.ellipse(-0.1 * k, -0.35, 0.12 * k, 0.02 * k, 0, 0, TAU); c.fill();
  }
  c.strokeStyle = '#3d867a'; c.lineWidth = 0.04;
  c.beginPath(); c.ellipse(0, -0.34, 0.42, 0.085, 0, 0, TAU); c.stroke();
  c.setTransform(1, 0, 0, 1, 0, 0);
  // bubbles while it drinks
  for (const b of bubbles) {
    c.globalAlpha = 0.7 * (1 - b.t / 0.6);
    c.strokeStyle = '#e6f6f2'; c.lineWidth = 1.2 * SCALE;
    c.beginPath(); c.arc(b.x * SCALE, b.y * SCALE, b.r * SCALE, 0, TAU); c.stroke();
  }
  c.globalAlpha = 1;
}

// a coloured bead carried on a fingertip from a cup
function drawCarried(c) {
  for (const p of pointers.values()) {
    if (p.role !== 'bead') continue;
    const col = colOf((() => { const q = [0, 0, 0]; q[p.k] = 30; return q; })());
    const r = 0.034 * RPX, X = p.x * SCALE, Y = (p.y - 0.06 * RCSS) * SCALE;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(pickSprite(r * 2.2), X - r, Y - r, r * 2, r * 2);
    c.globalAlpha = col.s; c.drawImage(pickFrom(colSprites(col), r * 2.2), X - r, Y - r, r * 2, r * 2); c.globalAlpha = 1;
  }
}

// ---- the little row of things found so far (saved between visits) ----
function iconCol(rgb) {
  const key = 'i' + ((rgb[0] >> 4) << 8 | (rgb[1] >> 4) << 4 | (rgb[2] >> 4));
  return { key, rgb, s: 1 };
}
// the row is drawn into a small cached canvas, redrawn only when it changes or a bead pops
let foundCache = null, foundKey = '';
function drawFound(c) {
  const r = clamp(Math.min(W, H) * 0.011, 6, 11) * SCALE, step = r * 2.9;
  const land = W > H * 1.08;
  const popping = Object.values(beadPop).some((t) => st.clock - t < 0.75);
  const key = `${canvas.width}x${canvas.height}|${JSON.stringify(found)}`;
  const span = 40 * SCALE + r * 2 + 15 * step + r * 2;
  const cw = Math.ceil(land ? 40 * SCALE + r * 4 : span), ch = Math.ceil(land ? span : 40 * SCALE + r * 4);
  if (!popping) {
    if (key !== foundKey || !foundCache) {
      if (!foundCache) foundCache = mk(cw, ch); else { foundCache.width = cw; foundCache.height = ch; }
      paintFound(foundCache.getContext('2d'), r, step, land);
      foundKey = key;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(foundCache, 0, 0);
    return;
  }
  paintFound(c, r, step, land);
}
function paintFound(c, r, step, land) {
  c.setTransform(1, 0, 0, 1, 0, 0);
  ENDINGS.forEach((id, i) => {
    const x = (land ? 20 * SCALE + r : 20 * SCALE + r + i * step), y = (land ? 20 * SCALE + r + i * step : 20 * SCALE + r);
    const f = found[id];
    if (!f) {
      c.globalAlpha = 0.16; c.strokeStyle = '#e8f4ef'; c.lineWidth = 1.4 * SCALE;
      c.beginPath(); c.arc(x, y, r * 0.7, 0, TAU); c.stroke(); c.globalAlpha = 1;
      return;
    }
    const age = st.clock - (beadPop[id] ?? -9);
    const pop = age >= 0 && age < 0.7 ? 1 + 0.7 * Math.sin(Math.PI * age / 0.7) : 1;
    const R = r * pop;
    const spr = (rr, xx, yy, col, sy) => {
      const sp = pickSprite(rr * 2.2);
      c.drawImage(sp, xx - rr, yy - rr * (sy || 1), rr * 2, rr * 2 * (sy || 1));
      if (col) { c.drawImage(pickFrom(colSprites(iconCol(col)), rr * 2.2), xx - rr, yy - rr * (sy || 1), rr * 2, rr * 2 * (sy || 1)); }
    };
    const fc = f.c || [255, 96, 168];
    c.strokeStyle = 'rgba(230,246,240,0.7)'; c.lineWidth = 1.3 * SCALE;
    switch (id) {
      case 'great': spr(R, x, y);
        ['255,90,90', '255,220,80', '110,220,120', '100,160,255'].forEach((q, k) => { c.strokeStyle = `rgba(${q},0.8)`; c.beginPath(); c.arc(x, y, R * (1.25 + k * 0.12), 0, TAU); c.stroke(); }); break;
      case 'good': spr(R, x, y); break;
      case 'poor': spr(R * 0.55, x, y + R * 0.3); break;
      case 'gem': spr(R, x, y, fc); break;
      case 'mud': spr(R, x, y, [140, 104, 80]); break;
      case 'giant': spr(R * 1.3, x, y); break;
      case 'jelly': spr(R * 1.3, x, y, fc); break;
      case 'spill':
        c.save(); c.translate(x, y); c.rotate(0.5); c.fillStyle = '#5f9a6a'; c.beginPath(); c.ellipse(0, 0, R * 1.1, R * 0.45, 0, 0, TAU); c.fill(); c.restore();
        spr(R * 0.35, x + R * 0.9, y + R * 0.9); break;
      case 'scatter': spr(R * 0.4, x - R * 0.6, y - R * 0.3); spr(R * 0.35, x + R * 0.5, y - R * 0.5); spr(R * 0.45, x, y + R * 0.5); break;
      case 'marble': spr(R, x, y); c.strokeStyle = rgbStr(fc, 0.95); c.lineWidth = R * 0.25;
        c.beginPath(); c.arc(x, y, R * 0.45, 0.2, 3.6); c.stroke(); break;
      case 'split': for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; spr(R * 0.3, x + Math.cos(a) * R * 0.8, y + Math.sin(a) * R * 0.8); } break;
      case 'bounce': spr(R * 0.75, x, y - R * 0.4); c.beginPath(); c.ellipse(x, y + R * 0.8, R * 0.8, R * 0.2, 0, 0, Math.PI); c.stroke(); break;
      case 'squash': spr(R * 1.15, x, y + R * 0.2, null, 0.5); break;
      case 'pond': c.strokeStyle = rgbStr(fc, 0.9); for (const q of [1, 0.55]) { c.beginPath(); c.ellipse(x, y, R * 1.1 * q, R * 0.5 * q, 0, 0, TAU); c.stroke(); } break;
      case 'rain': for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(x - R * 0.7 + k * R * 0.6, y - R); c.lineTo(x - R * 0.9 + k * R * 0.6, y - R * 0.2); c.stroke(); }
        spr(R * 0.4, x, y + R * 0.55); break;
      case 'dry': c.strokeStyle = 'rgba(160,214,204,0.85)'; c.lineWidth = 2 * SCALE; c.beginPath(); c.ellipse(x, y - R * 0.2, R * 0.8, R * 0.3, 0, 0, TAU); c.stroke();
        spr(R * 0.25, x, y + R * 0.6); break;
    }
  });
}

function drawDebug(c) {
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(0, 0, 360 * SCALE, 24 * SCALE);
  c.fillStyle = '#fff'; c.font = `${13 * SCALE}px monospace`;
  c.fillText(`${st.phase} t=${st.t.toFixed(1)} n=${drops.length} fps=${fps.toFixed(0)} draw=${lastDrawMs.toFixed(1)}ms q=${SCALE.toFixed(2)}`, 6 * SCALE, 16 * SCALE);
}

// ============================================================
// main loop + adaptive quality
// ============================================================
let last = 0, fps = 60, slowTime = 0, started = false;
function frame(now) {
  requestAnimationFrame(frame);
  if (!started || TEST.paused) { last = 0; return; }
  let dt = last ? (now - last) / 1000 : 1 / 60;
  last = now;
  if (dt > 0.25) dt = 1 / 60;               // tab was hidden
  const realDt = dt;
  dt = Math.min(dt, 1 / 15);
  const n = Math.max(1, Math.ceil(dt / (1 / 120)));
  for (let i = 0; i < n; i++) step(dt / n);
  render();
  // adaptive resolution: if frames stay slow, render fewer pixels
  fps = lerp(fps, 1 / Math.max(realDt, 1e-3), 0.05);
  if (realDt > 0.026 && realDt < 0.2) slowTime += realDt; else slowTime = Math.max(0, slowTime - realDt * 0.5);
  if (ADAPTIVE && slowTime > 3 && QUALITY > 0.6) { QUALITY -= 0.15; slowTime = 0; resize(); render(); }
}

function init() {
  resize();
  buildLeaf();
  dropSprites = buildDropSprite();
  shadowSprite = buildShadowSprite();
  causticSprite = buildCausticSprite();
  sparkSprite = buildSparkSprite();
  glowSprite = buildGlowSprite();
  scatterDrops();
  started = true;
}

window.addEventListener('resize', () => { if (started) { resize(); render(); } });
window.addEventListener('orientationchange', () => setTimeout(() => { if (started) { resize(); render(); } }, 200));

// test hooks (used by headless checks)
const TEST = { paused: false };
window.__f66 = {
  set paused(v) { TEST.paused = !!v; },
  st, tilt, get drops() { return drops; }, seed: SEED,
  advance(sec, fn) { const n = Math.round(sec * 120); for (let i = 0; i < n; i++) { if (fn) fn(i / 120); step(1 / 120); } },
  render() { render(); },
  skip: SKIP,
  get drawMs() { return lastDrawMs; },
  get scale() { return SCALE; },
  setPointer(x, y) { if (x == null) pointers.delete(999); else pointers.set(999, { x, y, x0: x, y0: y, t0: performance.now(), c0: st.clock, moved: 99, role: 'leaf', cand: null }); st.idle = 0; st.touched = true; },
  tap(x, y) { tap(x, y); },
  // full pointer simulation (id, css px) for scripted play
  down(id, x, y) { pointerDown(id, x, y); },
  move(id, x, y) { pointerMove(id, x, y); },
  up(id) { pointerUp(id, true); },
  totalVolume, largest, can, cups, VREF,
  get found() { return found; },
  get fallers() { return fallers; }, get ripples() { return ripples; }, get stream() { return stream; },
  resetFound() { found = {}; try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* */ } },
  toLeafCss(u, v) { return [CXCSS + u * RCSS, CYCSS - v * RCSS * COSP]; },
};

// paint something dark immediately, build the heavy stuff on the next frame
ctx.fillStyle = '#0e201c'; ctx.fillRect(0, 0, canvas.width, canvas.height);
requestAnimationFrame(() => { init(); requestAnimationFrame(frame); });
})();
