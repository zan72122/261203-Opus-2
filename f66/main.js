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

function buildDropSprite() {
  const S = 256, c = mk(S, S), x = c.getContext('2d');
  const r = S / 2 - 1.5, cx = S / 2, cy = S / 2;
  x.save();
  x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.clip();
  // the bead acts as a lens: the leaf appears darker on top, the bright sky at the bottom;
  // the air film under a lotus drop mirrors light back, so most of it reads as silver
  let g = x.createLinearGradient(0, cy - r, 0, cy + r);
  g.addColorStop(0.0, 'rgba(52,78,70,0.95)');
  g.addColorStop(0.26, 'rgba(92,120,110,0.9)');
  g.addColorStop(0.52, 'rgba(176,198,192,0.9)');
  g.addColorStop(0.8, 'rgba(238,246,243,0.97)');
  g.addColorStop(1.0, 'rgba(214,228,224,0.97)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  // soft silver body sheen
  g = x.createRadialGradient(cx - r * 0.1, cy + r * 0.1, 0, cx, cy, r);
  g.addColorStop(0, 'rgba(225,236,233,0.25)'); g.addColorStop(0.7, 'rgba(210,225,220,0.12)'); g.addColorStop(1, 'rgba(210,225,220,0)');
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
  return { unlock, plip, boing, chime, splash };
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
  hint: { on: false, t: 0, a0: 0, x: 0, y: 0, alpha: 0, next: 3.2 },
  glint: -1, taps: [], V0: 1, gathering: false, gather: 0,
};
let sparks = [];

function makeDrop(u, v, a) {
  return {
    id: nextId++, u, v, vu: 0, vv: 0, z: 0, vz: 0, a, c: cOf(a), V: vOf(a),
    m: new Float32Array(12), h: 0, hv: 0, nm: 0, dead: false, pk: pinK(a), hold: 0,
    sx: 0, sy: 0, rx: 0, ry: 0, fx: 0, fy: 0, key: 0,
  };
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
  st.V0 = vOf(A_FINAL); st.gathering = false; st.gather = 0;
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
  s.dead = true;
  sfx.plip(b.a, ws);
}

// ============================================================
// input
// ============================================================
const pointers = new Map();
function toLeaf(x, y) { return [(x - CXCSS) / RCSS, -(y - CYCSS) / (RCSS * COSP)]; }

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  sfx.unlock();
  try { canvas.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), moved: 0 });
  st.idle = 0; st.touched = true; st.hint.on = false;
}, { passive: false });
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId); if (!p) return;
  e.preventDefault();
  p.moved += Math.hypot(e.clientX - p.x, e.clientY - p.y);
  p.x = e.clientX; p.y = e.clientY; st.idle = 0;
}, { passive: false });
function endPointer(e) {
  sfx.unlock();                      // some iOS versions only unlock audio on touch end
  const p = pointers.get(e.pointerId); if (!p) return;
  pointers.delete(e.pointerId);
  if (performance.now() - p.t0 < 350 && p.moved < 16) tap(p.x, p.y);
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', (e) => pointers.delete(e.pointerId));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

function tap(x, y) {
  const X = x * SCALE, Y = y * SCALE;
  // drop under the finger?
  let hit = null, best = 1e9;
  for (const d of drops) {
    const dx = (X - d.sx) / (d.rx + 16 * SCALE), dy = (Y - d.sy) / (d.ry + 16 * SCALE);
    const q = dx * dx + dy * dy;
    if (d.hold <= 0 && q < 1 && q - d.a * 4 < best) { best = q - d.a * 4; hit = d; }
  }
  const [u, v] = toLeaf(x, y);
  if (hit) {
    excite(hit, rand() * TAU, 0.16);
    hit.hv += 2.5;
    if (hit.z === 0) hit.vz += hit.a > 0.06 ? 0.35 : 0.9;
    sfx.boing(hit.a);
    if (st.phase === 'after' && drops.length === 1) {
      const now = st.clock;
      st.taps = st.taps.filter((t) => now - t < 1.8); st.taps.push(now);
      if (st.pt > 10 && st.taps.length >= 3) splitBig();
    }
  } else {
    // a light poke on the leaf: nearby beads jump a little
    for (const d of drops) {
      const dd = Math.hypot(d.u - u, d.v - v);
      if (dd < 0.22 && d.z === 0) { const k = 1 - dd / 0.22; d.vz += 1.3 * k; excite(d, rand() * TAU, 0.12 * k); }
    }
    tilt.vx += clamp(u, -1, 1) * 0.5; tilt.vy += clamp(v, -1, 1) * 0.5;
  }
}

// ============================================================
// simulation
// ============================================================
function assistP() { return st.phase === 'play' ? smooth(16, 50, st.t) : 1; }

function computeTarget(dt) {
  let tx = 0, ty = 0;
  if (pointers.size) {
    let x = 0, y = 0; for (const p of pointers.values()) { x += p.x; y += p.y; }
    x /= pointers.size; y /= pointers.size;
    const [u, v] = toLeaf(x, y);
    const m = Math.hypot(u, v) + 1e-9, amt = MAX_TILT * smooth(0.06, 0.78, m);
    tx = (u / m) * amt; ty = (v / m) * amt;
  } else {
    // gentle breeze sways the leaf by itself
    const p = assistP();
    const amp = st.phase === 'play' ? (0.035 + 0.06 * p) * smooth(2, 5, st.idle) : 0.03;
    const c = st.clock;
    tx = amp * (Math.sin(c * 0.53) * 0.8 + Math.sin(c * 1.27 + 1.3) * 0.25);
    ty = amp * (Math.sin(c * 0.41 + 2.0) * 0.8 + Math.sin(c * 1.13 + 0.4) * 0.25);
    if (st.phase === 'after') {
      // a slowly turning breeze: the big drop rolls round and round the leaf
      const k = smooth(0.5, 4, st.idle), ang = st.clock * 0.26 + 0.6 * Math.sin(st.clock * 0.11);
      const a2 = 0.045 + 0.012 * Math.sin(st.clock * 0.37);
      tx = lerp(tx, Math.cos(ang) * a2, k); ty = lerp(ty, Math.sin(ang) * a2, k);
    }
    // later on the breeze tends to roll the big drop toward the stragglers
    if (st.phase === 'play' && drops.length > 1) {
      const steer = Math.max(st.gather, smooth(0.25, 0.8, p)) * smooth(1.5, 3, st.idle);
      if (steer > 0) {
        const big = largest(); let best = null, bd = 1e9;
        for (const d of drops) {
          if (d === big) continue;
          const q = Math.hypot(d.u - big.u, d.v - big.v); if (q < bd) { bd = q; best = d; }
        }
        if (best) {
          const k = 0.12 * steer / (bd + 1e-6);
          tx = lerp(tx, (best.u - big.u) * k, steer); ty = lerp(ty, (best.v - big.v) * k, steer);
        }
      }
    }
    // ghost finger hint
    const h = st.hint;
    if (h.on) {
      const ang = h.a0 + h.t * 0.62, r = 0.66;
      const amt = MAX_TILT * 0.5 * smooth(0.0, 0.5, h.t) * (1 - smooth(2.6, 3.2, h.t));
      tx = Math.cos(ang) * amt; ty = Math.sin(ang) * amt;
      h.x = CXCSS + Math.cos(ang) * r * RCSS; h.y = CYCSS - Math.sin(ang) * r * RCSS * COSP;
    }
  }
  if (st.phase === 'pearl') { const k = lerp(0.3, 1, smooth(2.5, 6, st.pt)); tx *= k; ty *= k; }
  tilt.tx = tx; tilt.ty = ty;
}

function updateHint(dt) {
  const h = st.hint;
  if (st.phase !== 'play' || pointers.size) { h.on = false; h.alpha = Math.max(0, h.alpha - dt * 4); return; }
  const wait = st.touched ? 12 : 4;
  if (!h.on && st.idle > wait && st.clock > h.next) {
    h.on = true; h.t = 0; h.a0 = -0.9 + rand() * 0.6 + (rand() < 0.5 ? Math.PI : 0);
  }
  if (h.on) {
    h.t += dt;
    h.alpha = smooth(0, 0.35, h.t) * (1 - smooth(2.7, 3.2, h.t));
    if (h.t > 3.2) { h.on = false; h.next = st.clock + 4.5; }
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
  if (d.z > 0 || d.vz > 0 || arel > 0) {
    d.vz += arel * dt; d.z += d.vz * dt;
    if (d.z <= 0) {
      d.z = 0;
      if (d.vz < -0.45) {
        const imp = -d.vz; d.vz = Math.min(1.1, imp * 0.36); excite(d, Math.PI / 2, Math.min(0.14, imp * 0.05));
        if (imp > 1.2) sfx.plip(d.a * 1.6, 0.15);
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
  // --- leaf margin (raised, drops bounce back) ---
  const rho = Math.hypot(d.u, d.v), lim = RIM - d.a * 0.92;
  if (rho > lim) {
    const nx = d.u / rho, ny = d.v / rho;
    d.u = nx * lim; d.v = ny * lim;
    const vr = d.vu * nx + d.vv * ny;
    if (vr > 0) {
      d.vu -= 1.3 * vr * nx; d.vv -= 1.3 * vr * ny;
      if (vr > 0.4) excite(d, Math.atan2(-ny, nx), Math.min(0.14, vr * 0.05));
    }
  }
  if (d.nm > 0) d.nm -= dt;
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
  computeTarget(dt);
  // leaf: damped spring toward the target tilt (slightly bouncy, like a real leaf on its stalk)
  const ax = 90 * (tilt.tx - tilt.x) - 11 * tilt.vx, ay = 90 * (tilt.ty - tilt.y) - 11 * tilt.vy;
  tilt.vx += ax * dt; tilt.vy += ay * dt;
  tilt.x += tilt.vx * dt; tilt.y += tilt.vy * dt;
  const tm = Math.hypot(tilt.x, tilt.y);
  if (tm > 0.3) { tilt.x *= 0.3 / tm; tilt.y *= 0.3 / tm; }
  tilt.ax = ax; tilt.ay = ay;

  const p = assistP();
  const big = largest();
  const env = {
    gx: G * tilt.x, gy: G * tilt.y, cosT: Math.sqrt(1 - Math.min(0.09, tilt.x * tilt.x + tilt.y * tilt.y)),
    bowl: 0.014 + 0.03 * p, pin: G * 0.06 * (st.phase === 'play' ? lerp(3.0, 0.25, smooth(5, 45, st.t)) : 1), drag: 4.5,
    big, attract: 0,
  };
  if (st.phase === 'play') {
    env.attract = 3.2 * p * p;
    // once one drop holds almost all the water, the last stragglers roll in to it
    if (!st.gathering && big && st.t > 14 && big.V > 0.88 * st.V0) st.gathering = true;
    if (st.gathering) st.gather = Math.min(1, st.gather + dt / 2.5);
    if (st.gather > 0) { env.attract = Math.max(env.attract, 1.6 * st.gather); env.pin *= 1 - 0.5 * st.gather; }
    if (st.t > 53) { env.attract = 14; env.pin = 0; env.drag = 1.5; }
  } else if (st.phase === 'after') {
    env.bowl = 0.038;
  } else if (st.phase === 'pearl') {
    env.bowl = 0.06;              // the pearl settles toward the heart of the leaf
  }
  for (const d of drops) { if (d.hold > 0) d.hold -= dt; else stepDrop(d, dt, env); }
  doMerges();

  // phase logic
  if (st.phase === 'play') {
    if (drops.length === 1) startPearl();
    else if (st.t >= 58.2) {
      const b = largest();
      for (const d of drops) if (d !== b) merge(b, d);
      drops = drops.filter((d) => !d.dead);
      startPearl();
    }
  } else if (st.phase === 'pearl') {
    if (st.pt > 6.5) { st.phase = 'after'; st.pt = 0; }
  }
  // lighting
  st.sun += (st.sunTarget - st.sun) * Math.min(1, dt * (st.sunTarget > st.sun ? 1.4 : 0.6));
  const pearlT = st.phase === 'pearl' ? smooth(0, 1.2, st.pt) : st.phase === 'after' ? lerp(1, 0.55, smooth(0, 6, st.pt)) : 0;
  st.pearl += (pearlT - st.pearl) * Math.min(1, dt * 3);
  if (st.fade > 0) st.fade = Math.max(0, st.fade - dt / 1.4);
  updateHint(dt);
  updateSparks(dt);
}

function startPearl() {
  st.phase = 'pearl'; st.pt = 0; st.pearlAt = st.t; st.cycles++;
  st.sunTarget = 1;
  const b = drops[0];
  excite(b, 0.3, 0.2); excite(b, 1.4, 0.12);
  b.hv += 3;
  st.glint = 0;
  sfx.chime();
  sparkTimes = [0.25, 0.7, 1.2, 1.7, 2.3, 3.1, 3.9, 4.8];
}

function splitBig() {
  const b = drops[0];
  const rs = genRadii(b.V * 0.995);
  drops = [];
  for (const r of rs) {
    const ang = rand() * TAU, off = Math.sqrt(rand()) * b.a * 0.75;
    const d = makeDrop(b.u + Math.cos(ang) * off, b.v + Math.sin(ang) * off, r);
    const sp = 0.4 + rand() * 1.9, va = ang + (rand() - 0.5) * 0.8;
    d.vu = Math.cos(va) * sp; d.vv = Math.sin(va) * sp;
    d.z = 0.002; d.vz = 1.2 + rand() * 2.4; d.nm = 0.5;
    excite(d, rand() * TAU, 0.2);
    drops.push(d);
  }
  st.phase = 'play'; st.t = 0; st.pt = 0; st.sunTarget = 0.32; st.taps = [];
  st.V0 = b.V; st.gathering = false; st.gather = 0;
  st.hint.next = st.clock + 8;
  sfx.splash();
}

// ---- sparkles ----
let sparkTimes = [];
function updateSparks(dt) {
  if (st.phase === 'pearl') {
    while (sparkTimes.length && st.pt >= sparkTimes[0]) {
      sparkTimes.shift();
      const d = drops[0];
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
  } else if (st.phase === 'after' && drops[0] && rand() < dt * 0.35) {
    sparks.push({ d: drops[0], ox: -0.38, oy: -0.5, t: 0, life: 1.0, s: 0.35 + rand() * 0.3, rot: rand() * 0.6 });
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
  if (st.pearl > 0.02 && drops.length === 1) drawHalo(c, drops[0]);
  drops.sort((p, q) => p.key - q.key);
  if (!SKIP.has('drops')) for (const d of drops) {
    if (d.hold > 0) continue;
    if (d.rx > 22 * SCALE) drawBigDrop(c, d);
    else drawSmallDrop(c, d);
  }
  drawSparks(c);
  drawHint(c);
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
    c.drawImage(causticSprite, -0.5, -0.5, 1, 1);
  }
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 1;
}

function drawHalo(c, d) {
  // light gathered by the pearl glows on the leaf around it, pulsing with its wobble
  const pul = 1 + 0.25 * Math.hypot(d.m[0], d.m[1]) * 4 + 0.15 * d.h;
  const k = st.pearl * (0.55 + 0.45 * st.sun);
  const off = d.c * SHD[2] * 0.9;
  const u = d.u + SHD[0] * off, v = d.v + SHD[1] * off;
  const X = TC + u * TR, Y = TC - v * TR;
  setLeafTransform(c);
  c.globalCompositeOperation = 'lighter';
  const R1 = d.a * TR * 2.1 * pul;
  c.globalAlpha = 0.16 * k;
  c.drawImage(glowSprite, X - R1, Y - R1, R1 * 2, R1 * 2);
  const R2 = d.a * TR * 0.75 * pul;
  c.globalAlpha = 0.35 * k;
  c.drawImage(causticSprite, X - R2, Y - R2, R2 * 2, R2 * 2);
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
}

function pickSprite(px) {
  for (const s of dropSprites) if (s.width >= px) return s;
  return dropSprites[dropSprites.length - 1];
}

function drawSmallDrop(c, d) {
  const m = d.m, A = Math.hypot(m[0], m[1]);
  const spr = pickSprite(d.rx * 2.2);
  if (d.z > 0.004 && d.vz < -0.6) {
    // a falling drop is drawn a little stretched (motion)
    const s = 1 + Math.min(0.55, -d.vz * 0.14), w = 1 / Math.sqrt(s);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(spr, d.sx - d.rx * w, d.sy - d.ry * s, d.rx * 2 * w, d.ry * 2 * s);
  } else if (A < 0.006) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(spr, d.sx - d.rx, d.sy - d.ry, d.rx * 2, d.ry * 2);
  } else {
    const al = 0.5 * Math.atan2(m[1], m[0]), ca = Math.cos(al), sa = Math.sin(al);
    const p = 1 + A, q = 1 - A;
    const w00 = ca * ca * p + sa * sa * q, w01 = ca * sa * (p - q), w11 = sa * sa * p + ca * ca * q;
    c.setTransform(w00 * d.rx, w01 * d.rx, w01 * d.ry, w11 * d.ry, d.sx, d.sy);
    c.drawImage(spr, -1, -1, 2, 2);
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
  // inverted sky: darker top, bright silver bottom
  let g = c.createLinearGradient(0, -1, 0, 1);
  g.addColorStop(0, 'rgba(8,26,24,0.42)'); g.addColorStop(0.45, 'rgba(10,30,28,0.05)');
  g.addColorStop(0.75, 'rgba(210,226,222,0.12)'); g.addColorStop(1, 'rgba(232,242,238,0.55)');
  c.fillStyle = g; c.fillRect(-1.5, -1.5, 3, 3);
  // silver band where light is totally reflected by the air film under the drop
  const sil = 0.55 + 0.3 * pearl + 0.1 * sun;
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
  // a soft "ghost fingertip" that presses the leaf and slides along the edge
  const h = st.hint;
  if (h.alpha <= 0.01) return;
  c.setTransform(1, 0, 0, 1, 0, 0);
  const r = 32 * SCALE, A = h.alpha;
  const pos = (t) => {
    const ang = h.a0 + t * 0.62;
    return [(CXCSS + Math.cos(ang) * 0.66 * RCSS) * SCALE, (CYCSS - Math.sin(ang) * 0.66 * RCSS * COSP) * SCALE];
  };
  // fading trail
  for (let k = 6; k >= 1; k--) {
    const t = h.t - k * 0.07; if (t < 0.3) continue;
    const [x, y] = pos(t);
    c.globalAlpha = A * 0.12 * (1 - k / 7);
    c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x, y, r * (1 - k * 0.06), 0, TAU); c.fill();
  }
  const [x, y] = pos(h.t);
  // press ripples
  for (const t0 of [0.05, 0.35]) {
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
  setPointer(x, y) { if (x == null) pointers.delete(999); else pointers.set(999, { x, y, x0: x, y0: y, t0: performance.now(), moved: 99 }); st.idle = 0; st.touched = true; },
  tap(x, y) { tap(x, y); },
  totalVolume,
};

// paint something dark immediately, build the heavy stuff on the next frame
ctx.fillStyle = '#0e201c'; ctx.fillRect(0, 0, canvas.width, canvas.height);
requestAnimationFrame(() => { init(); requestAnimationFrame(frame); });
})();
