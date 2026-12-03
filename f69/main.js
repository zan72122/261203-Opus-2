/* f69 はたおり（機織り）
 * 描画は素の Canvas 2D のみ。外部画像・フォント・ライブラリは使わない。
 * 開始: 白い縦糸だけの木枠 → 中盤: 杼で色糸を左右へ → 転機: しま模様が一気に織り上がる → 余韻: 布が広がって揺れる
 */
(() => {
'use strict';

// ============================================================
// utilities
// ============================================================
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const easeIO = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const easeOut = (t) => { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); };
const easeIn = (t) => { t = clamp(t, 0, 1); return t * t; };
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const R = rng((Math.random() * 4294967295) >>> 0);
function mk(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return c;
}
// canvas whose drawing units are CSS px (w x h) rendered at scale s
function mkS(w, h, s) {
  const c = mk(w * s, h * s);
  const g = c.getContext('2d');
  g.scale(c.width / w, c.height / h);
  return [c, g];
}
function col(c, k, a) {
  if (k === undefined) k = 1;
  if (a === undefined) a = 1;
  let r, g, b;
  if (k >= 1) {
    const t = Math.min(1, k - 1);
    r = c[0] + (255 - c[0]) * t; g = c[1] + (255 - c[1]) * t; b = c[2] + (255 - c[2]) * t;
  } else { r = c[0] * k; g = c[1] * k; b = c[2] * k; }
  return 'rgba(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ',' + a + ')';
}
function roundRect(g, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r);
  g.lineTo(x + w, y + h - r); g.arcTo(x + w, y + h, x + w - r, y + h, r);
  g.lineTo(x + r, y + h); g.arcTo(x, y + h, x, y + h - r, r);
  g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r);
  g.closePath();
}

// ============================================================
// palette
// ============================================================
const YARN = [
  [206, 34, 50],   // 紅
  [238, 122, 28],  // 橙
  [246, 194, 36],  // 山吹
  [56, 158, 76],   // 緑
  [24, 122, 198],  // 青
  [106, 64, 170],  // 紫
  [232, 94, 148],  // 桃
];
const COLORS = YARN.concat([[244, 236, 214], [210, 160, 52]]); // 7:生成り 8:金茶
const NBALL = 7;
const WOOD = [150, 92, 50];
const WOOD_L = [176, 118, 66];
const WOOD_D = [104, 62, 34];
const BAMBOO = [212, 186, 124];
const WILLOW = [194, 154, 96];
const WALL = [170, 144, 110];
const FLOOR = [118, 76, 44];
const PENTA = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];
const penta = (k) => 261.63 * Math.pow(2, Math.floor(k / 5)) * PENTA[((k % 5) + 5) % 5];

// ============================================================
// globals
// ============================================================
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
// static layers (wall/floor/loom frame) live in their own canvases; the browser composites them
const bg0 = document.getElementById('bg0');
const bg1 = document.getElementById('bg1');
// soft shadows: a tiny canvas stretched by CSS (the compositor's smooth upscaling makes the blur)
const shc = document.getElementById('sh');
const shg = shc.getContext('2d');
const SHK = 1 / 6;
// light and shade of the folds of the hanging cloth: another small canvas, smoothed by CSS upscaling
const sdc = document.getElementById('shade');
const sdg = sdc.getContext('2d');
const SDK = 1 / 3;
let shadeDirty = false;
const qs = new URLSearchParams(location.search);
const SPEED = clamp(parseFloat(qs.get('speed')) || 1, 0.1, 10);
const LOCKQ = qs.has('q');
let qScale = qs.has('q') ? clamp(parseFloat(qs.get('q')) || 1, 0.4, 1) : 1;
let W = 0, H = 0, DPR = 1;
let CDPR = 1;            // resolution of the dynamic canvas (lower while only the hanging cloth moves)
const AFTER_DPR = 1.3;
const L = {};     // layout
const A = {};     // pre-rendered assets
const S = {};     // game state
const M = { on: false }; // hanging cloth (afterglow)
let vibA = new Float32Array(0), vibP = new Float32Array(0), vibF = new Float32Array(0);
const perf = { acc: 0, n: 0, avg: 1 / 60, slow: 0, frames: 0, worst: 0 };
const SKIP = {}; // debug: skip parts of the frame when measuring

// ============================================================
// layout
// ============================================================
function computeLayout() {
  W = Math.max(300, window.innerWidth | 0);
  H = Math.max(300, window.innerHeight | 0);
  DPR = Math.max(1, Math.min(window.devicePixelRatio || 1, 2) * qScale);
  CDPR = M.on ? Math.min(DPR, AFTER_DPR) : DPR;
  cv.width = Math.round(W * CDPR); cv.height = Math.round(H * CDPR);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  shc.width = Math.ceil(W * SHK); shc.height = Math.ceil(H * SHK);
  shc.style.width = W + 'px'; shc.style.height = H + 'px';
  sdc.width = Math.ceil(W * SDK); sdc.height = Math.ceil(H * SDK);
  sdc.style.width = W + 'px'; sdc.style.height = H + 'px';
  shadeDirty = true;

  const m = Math.min(W, H);
  let br = clamp(m * 0.045, 18, 50);
  const maxBW = W * 0.94;
  if (br * 2.3 * NBALL + br * 1.6 > maxBW) br = maxBW / (2.3 * NBALL + 1.6);
  L.br = br;
  L.basketW = br * 2.3 * NBALL + br * 1.6;
  L.ballY = H - br * 1.75;
  L.basketTop = L.ballY + br * 0.1;
  L.basketBot = H - br * 0.2;
  L.balls = [];
  for (let i = 0; i < NBALL; i++) L.balls.push({ x: W / 2 + (i - (NBALL - 1) / 2) * br * 2.3, y: L.ballY });
  L.floorY = L.ballY - br * 0.3;
  L.wallY = L.floorY - br * 1.0;

  const top = Math.max(10, H * 0.03);
  const availH = L.floorY - top;
  const portrait = H >= W;
  const loomW = Math.min(W * 0.92, availH * (portrait ? 0.9 : 1.0));
  L.cx = W / 2; L.loomW = loomW; L.top = top;
  L.post = clamp(loomW * 0.048, 12, 42);
  L.frameL = L.cx - loomW / 2; L.frameR = L.cx + loomW / 2;
  L.innerL = L.frameL + L.post; L.innerR = L.frameR - L.post; L.innerW = L.innerR - L.innerL;
  L.barR = L.post * 0.4;
  L.topBarY = top + L.post * 1.3;
  L.botBarY = L.floorY - availH * 0.13;
  L.stretchY = L.floorY - availH * 0.055;
  L.gap = clamp(L.innerW * 0.78 / 56, 6, 15);
  L.N = Math.max(16, 2 * Math.round(L.innerW * 0.78 / L.gap / 2));
  L.warpW = L.N * L.gap; L.warpL = L.cx - L.warpW / 2; L.warpR = L.warpL + L.warpW;
  L.thread = clamp(L.gap * 0.17, 1.1, 2.4);
  L.clothBot = L.botBarY - L.barR - L.gap * 0.45;
  L.heddleY = L.topBarY + L.barR + (L.botBarY - L.topBarY) * 0.085;
  L.reedH = L.gap * 3.3;
  L.reedGap = L.gap * 4.8;
  L.shOff = L.gap * 2.3;
  L.fellMin = L.heddleY + L.gap * 4 + L.reedH + L.reedGap;
  L.availCloth = L.clothBot - L.fellMin;
  L.shL = clamp(L.innerW * 0.19, 60, 175); L.shH = L.shL * 0.17;
  L.restL = L.warpL - L.gap * 0.9 - L.shL * 0.5;
  L.restR = L.warpR + L.gap * 0.9 + L.shL * 0.5;
  L.clothX0 = L.warpL - L.gap * 1.0; L.clothW = L.warpW + L.gap * 2.0;
  L.shadowDX = L.post * 0.9; L.shadowDY = L.post * 0.5;
  // window light on the wall (upper-left)
  L.sun = [[-W * 0.04, H * 0.07], [W * 0.30, H * 0.0], [W * 0.40, H * 0.52], [W * 0.03, H * 0.62]];
  if (N_changed()) {
    vibA = new Float32Array(L.N); vibP = new Float32Array(L.N); vibF = new Float32Array(L.N);
    for (let i = 0; i < L.N; i++) { vibP[i] = R() * TAU; vibF[i] = 5.5 + R() * 2.5; }
  }
}
function setCanvasScale(sc) {
  if (sc === CDPR) return;
  CDPR = sc;
  cv.width = Math.round(W * CDPR); cv.height = Math.round(H * CDPR);
}
function N_changed() { return vibA.length !== L.N; }
function setRowH() { L.rowH = Math.min(L.gap * 1.4, L.availCloth / S.maxRows); }
function fell() { return L.clothBot - S.rows.length * L.rowH; }
function warpX(i) { return L.warpL + L.gap * (i + 0.5); }

// ============================================================
// texture generators (run once per layout)
// ============================================================
function woodTex(w, h, base, seed, s) { // grain runs along x
  const [c, g] = mkS(w, h, s);
  const r = rng(seed);
  g.fillStyle = col(base); g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9; i++) {
    const y = r() * h, bh = (0.08 + r() * 0.3) * h;
    g.fillStyle = col(base, 0.82 + r() * 0.3, 0.25);
    g.fillRect(0, y - bh / 2, w, bh);
  }
  const n = Math.max(10, Math.floor(h / 1.5));
  for (let i = 0; i < n; i++) {
    const y = r() * h;
    const amp = (0.2 + r()) * Math.min(h * 0.05, 6);
    const f = (0.4 + r() * 1.6) * TAU / Math.max(w, 60);
    const ph = r() * TAU;
    g.beginPath();
    const steps = 28;
    for (let k = 0; k <= steps; k++) {
      const x = (k / steps) * w;
      const yy = y + Math.sin(x * f + ph) * amp + Math.sin(x * f * 2.7 + ph * 1.3) * amp * 0.35;
      if (k === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
    }
    const dark = r() < 0.78;
    g.strokeStyle = dark ? col(base, 0.5 + r() * 0.25, 0.1 + r() * 0.22) : col(base, 1.16, 0.1 + r() * 0.12);
    g.lineWidth = 0.3 + r() * 1.2;
    g.stroke();
  }
  const pores = Math.min(4000, w * h / 70);
  g.fillStyle = col(base, 0.45, 0.2);
  for (let i = 0; i < pores; i++) g.fillRect(r() * w, r() * h, 1 + r() * 3, 0.5);
  return c;
}
function drawVWood(g, tex, x, y, w, h) { // tex made with (h x w)
  g.save(); g.translate(x + w, y); g.rotate(Math.PI / 2); g.drawImage(tex, 0, 0, h, w); g.restore();
}
function shadeBoxV(g, x, y, w, h) {
  const gr = g.createLinearGradient(x, 0, x + w, 0);
  gr.addColorStop(0, 'rgba(255,236,204,0.34)');
  gr.addColorStop(0.1, 'rgba(255,236,204,0.12)');
  gr.addColorStop(0.5, 'rgba(0,0,0,0)');
  gr.addColorStop(0.86, 'rgba(24,10,0,0.22)');
  gr.addColorStop(1, 'rgba(24,10,0,0.5)');
  g.fillStyle = gr; g.fillRect(x, y, w, h);
}
function shadeBoxH(g, x, y, w, h) {
  const gr = g.createLinearGradient(0, y, 0, y + h);
  gr.addColorStop(0, 'rgba(255,236,204,0.36)');
  gr.addColorStop(0.14, 'rgba(255,236,204,0.1)');
  gr.addColorStop(0.55, 'rgba(0,0,0,0)');
  gr.addColorStop(1, 'rgba(24,10,0,0.5)');
  g.fillStyle = gr; g.fillRect(x, y, w, h);
}
function shadeCylH(g, x, y, w, h) {
  const gr = g.createLinearGradient(0, y, 0, y + h);
  gr.addColorStop(0, 'rgba(24,10,0,0.5)');
  gr.addColorStop(0.16, 'rgba(255,236,204,0.34)');
  gr.addColorStop(0.32, 'rgba(255,236,204,0.1)');
  gr.addColorStop(0.7, 'rgba(24,10,0,0.22)');
  gr.addColorStop(1, 'rgba(24,10,0,0.62)');
  g.fillStyle = gr; g.fillRect(x, y, w, h);
}
// low resolution layer -> blurred when drawn at full size
function softLayer(blur, drawFn) {
  const k = clamp(1.6 / blur, 0.02, 1);
  const [c, g] = mkS(W, H, k);
  drawFn(g);
  return c;
}

// --- yarn bead tile (one "pip" of weft-faced plain weave) ---
function makeBead(cc, bw, bh, seed, s) {
  const px = 1.5, py = bh * 0.3;
  const w = bw + px * 2, h = bh + py * 2;
  const [c, g] = mkS(w, h, s);
  const r = rng(seed);
  const cx = w / 2 + (r() - 0.5) * bw * 0.04, cy = h / 2;
  const rx = bw * 0.54, ry = bh * 0.66;
  g.save();
  g.beginPath(); g.ellipse(cx, cy, rx, ry, (r() - 0.5) * 0.06, 0, TAU);
  const k = 0.92 + r() * 0.16; // dye variation
  const gr = g.createLinearGradient(0, cy - ry, 0, cy + ry);
  gr.addColorStop(0, col(cc, 1.12 * k));
  gr.addColorStop(0.3, col(cc, 1.02 * k));
  gr.addColorStop(0.7, col(cc, 0.88 * k));
  gr.addColorStop(1, col(cc, 0.66 * k));
  g.fillStyle = gr; g.fill();
  g.clip();
  // plied twist (Z twist) — diagonal strands
  const step = bh * 0.46;
  g.lineWidth = Math.max(0.35, bh * 0.1);
  for (let x = cx - rx - bh; x < cx + rx + bh; x += step) {
    const j = (r() - 0.5) * step * 0.25;
    g.beginPath(); g.moveTo(x + j, cy + ry); g.lineTo(x + j + bh * 0.85, cy - ry);
    g.strokeStyle = col(cc, 0.55, 0.32); g.stroke();
    g.beginPath(); g.moveTo(x + j + step * 0.42, cy + ry); g.lineTo(x + j + step * 0.42 + bh * 0.85, cy - ry);
    g.strokeStyle = col(cc, 1.3, 0.16); g.stroke();
  }
  // curve away at the ends (dips behind the warp)
  const gh = g.createLinearGradient(cx - rx, 0, cx + rx, 0);
  gh.addColorStop(0, 'rgba(0,0,0,0.3)'); gh.addColorStop(0.18, 'rgba(0,0,0,0)');
  gh.addColorStop(0.82, 'rgba(0,0,0,0)'); gh.addColorStop(1, 'rgba(0,0,0,0.34)');
  g.fillStyle = gh; g.fillRect(0, 0, w, h);
  // fuzz / fibre glints
  g.lineWidth = 0.4;
  for (let i = 0; i < 5; i++) {
    const fx = cx + (r() - 0.5) * rx * 1.6, fy = cy + (r() - 0.6) * ry;
    g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx + (r() - 0.5) * bh * 0.9, fy + (r() - 0.5) * bh * 0.5);
    g.strokeStyle = col(cc, 1.45, 0.35); g.stroke();
  }
  g.restore();
  return { c, w, h };
}

function makeShuttle(cc) {
  const Ls = L.shL, Hs = L.shH, pad = Hs * 0.9;
  const w = Ls + pad * 2, h = Hs + pad * 2.2;
  const [c, g] = mkS(w, h, DPR);
  const x0 = pad, y0 = pad;
  const body = new Path2D();
  body.moveTo(x0, y0 + Hs * 0.5);
  body.bezierCurveTo(x0 + Ls * 0.06, y0 + Hs * 0.1, x0 + Ls * 0.16, y0, x0 + Ls * 0.28, y0);
  body.lineTo(x0 + Ls * 0.72, y0);
  body.bezierCurveTo(x0 + Ls * 0.84, y0, x0 + Ls * 0.94, y0 + Hs * 0.1, x0 + Ls, y0 + Hs * 0.5);
  body.bezierCurveTo(x0 + Ls * 0.94, y0 + Hs * 0.9, x0 + Ls * 0.84, y0 + Hs, x0 + Ls * 0.72, y0 + Hs);
  body.lineTo(x0 + Ls * 0.28, y0 + Hs);
  body.bezierCurveTo(x0 + Ls * 0.16, y0 + Hs, x0 + Ls * 0.06, y0 + Hs * 0.9, x0, y0 + Hs * 0.5);
  body.closePath();
  // soft shadow (stacked)
  for (let i = 0; i < 4; i++) {
    g.save(); g.translate(Hs * 0.12 + i * 0.6, Hs * (0.35 + i * 0.08)); g.fillStyle = 'rgba(30,14,4,0.09)'; g.fill(body); g.restore();
  }
  g.save(); g.clip(body);
  g.drawImage(A.shWood, x0, y0, Ls, Hs);
  shadeCylH(g, x0, y0, Ls, Hs);
  // slot with bobbin (pirn)
  const sx0 = x0 + Ls * 0.29, sx1 = x0 + Ls * 0.71, sy0 = y0 + Hs * 0.22, sy1 = y0 + Hs * 0.78;
  roundRect(g, sx0, sy0, sx1 - sx0, sy1 - sy0, Hs * 0.22);
  g.fillStyle = '#26170c'; g.fill();
  const bx0 = sx0 + Ls * 0.035, bx1 = sx1 - Ls * 0.035, by0 = sy0 + Hs * 0.05, by1 = sy1 - Hs * 0.05;
  // pirn shaft
  g.fillStyle = col(BAMBOO, 0.9); g.fillRect(sx0 + Ls * 0.01, (sy0 + sy1) / 2 - Hs * 0.06, sx1 - sx0 - Ls * 0.02, Hs * 0.12);
  const gr = g.createLinearGradient(0, by0, 0, by1);
  gr.addColorStop(0, col(cc, 1.3)); gr.addColorStop(0.35, col(cc, 1.05)); gr.addColorStop(1, col(cc, 0.5));
  roundRect(g, bx0, by0, bx1 - bx0, by1 - by0, (by1 - by0) * 0.45);
  g.fillStyle = gr; g.fill();
  g.save(); g.clip();
  g.lineWidth = Math.max(0.5, Hs * 0.05);
  for (let x = bx0 - Hs; x < bx1 + Hs; x += Hs * 0.13) {
    g.beginPath(); g.moveTo(x, by1); g.lineTo(x + Hs * 0.35, by0);
    g.strokeStyle = col(cc, 0.6, 0.45); g.stroke();
  }
  g.restore();
  g.restore();
  // metal tips
  for (const side of [0, 1]) {
    const tx = side ? x0 + Ls : x0;
    const d = side ? -1 : 1;
    g.save();
    g.beginPath();
    g.moveTo(tx, y0 + Hs * 0.5);
    g.quadraticCurveTo(tx + d * Ls * 0.05, y0 + Hs * 0.18, tx + d * Ls * 0.085, y0 + Hs * 0.22);
    g.lineTo(tx + d * Ls * 0.085, y0 + Hs * 0.78);
    g.quadraticCurveTo(tx + d * Ls * 0.05, y0 + Hs * 0.82, tx, y0 + Hs * 0.5);
    const mg = g.createLinearGradient(0, y0, 0, y0 + Hs);
    mg.addColorStop(0, '#8b8f94'); mg.addColorStop(0.3, '#f1f3f5'); mg.addColorStop(0.6, '#a9adb2'); mg.addColorStop(1, '#55585c');
    g.fillStyle = mg; g.fill();
    g.restore();
  }
  // gloss
  g.strokeStyle = 'rgba(255,242,220,0.5)';
  g.lineWidth = Hs * 0.06;
  g.beginPath(); g.moveTo(x0 + Ls * 0.14, y0 + Hs * 0.15); g.lineTo(x0 + Ls * 0.86, y0 + Hs * 0.15); g.stroke();
  g.strokeStyle = 'rgba(40,20,6,0.55)'; g.lineWidth = 0.8; g.stroke(body);
  return { c, w, h, pad };
}

function makeBar(w, rr, seed) { // round beam with warp wrapped over it
  const pad = 3, h = rr * 2 + pad * 2;
  const [c, g] = mkS(w, h, DPR);
  g.drawImage(woodTex(w, rr * 2, WOOD, seed, DPR), 0, pad, w, rr * 2);
  // warp threads passing over the beam
  const x0 = L.warpL - (L.innerL - 3);
  g.fillStyle = '#f2ede2';
  for (let i = 0; i < L.N; i++) g.fillRect(x0 + L.gap * (i + 0.5) - L.thread * 0.6, pad, L.thread * 1.2, rr * 2);
  shadeCylH(g, 0, pad, w, rr * 2);
  g.strokeStyle = 'rgba(30,14,4,0.5)'; g.lineWidth = 0.8;
  g.beginPath(); g.moveTo(0, pad + rr * 2); g.lineTo(w, pad + rr * 2); g.stroke();
  return { c, w, h, pad };
}

function makeReed() {
  const ext = L.post * 0.75;
  const w = L.innerW + ext * 2, rh = L.reedH, pad = 4, h = rh + pad * 2;
  const [c, g] = mkS(w, h, DPR);
  const barT = rh * 0.27, barB = rh * 0.3;
  const x0 = L.warpL - (L.innerL - ext);
  // dents (thin bamboo slats between every warp end)
  const dw = Math.max(0.9, L.gap * 0.14);
  for (let k = -3; k <= L.N + 3; k++) {
    const x = x0 + L.gap * k;
    g.fillStyle = col(BAMBOO, 0.72);
    g.fillRect(x - dw * 0.5, pad + barT - 1, dw, rh - barT - barB + 2);
    g.fillStyle = 'rgba(255,244,214,0.7)';
    g.fillRect(x - dw * 0.5, pad + barT - 1, dw * 0.38, rh - barT - barB + 2);
  }
  // binding cords where dents meet bars
  g.fillStyle = 'rgba(70,40,20,0.35)';
  g.fillRect(x0 - L.gap * 3, pad + barT - 1, L.warpW + L.gap * 6, 1.2);
  g.fillRect(x0 - L.gap * 3, pad + rh - barB, L.warpW + L.gap * 6, 1.2);
  // bars
  const tb = woodTex(w, barT, WOOD_L, 301, DPR), bb = woodTex(w, barB, WOOD_L, 302, DPR);
  g.drawImage(tb, 0, pad, w, barT); shadeCylH(g, 0, pad, w, barT);
  g.drawImage(bb, 0, pad + rh - barB, w, barB); shadeCylH(g, 0, pad + rh - barB, w, barB);
  // end blocks (hand grips)
  for (const side of [0, 1]) {
    const bx = side ? w - ext * 0.8 : 0;
    const tex = woodTex(rh, ext * 0.8, WOOD_L, 303 + side, DPR);
    drawVWood(g, tex, bx, pad, ext * 0.8, rh);
    shadeBoxV(g, bx, pad, ext * 0.8, rh);
    g.strokeStyle = 'rgba(30,14,4,0.45)'; g.lineWidth = 0.8; g.strokeRect(bx + 0.4, pad + 0.4, ext * 0.8 - 0.8, rh - 0.8);
  }
  return { c, w, h, pad, ext };
}

function makeHeddle() {
  const ext = L.post * 0.6;
  const w = L.innerW + ext * 2, rr = Math.max(2.5, L.gap * 0.42), loopH = L.gap * 2.4, pad = 3;
  const h = rr * 2 + loopH + pad * 2;
  const [c, g] = mkS(w, h, DPR);
  const x0 = L.warpL - (L.innerL - ext);
  const ry = pad + rr;
  // string heddles around odd ends
  g.lineWidth = Math.max(0.6, L.thread * 0.5);
  for (let i = 1; i < L.N; i += 2) {
    const x = x0 + L.gap * (i + 0.5);
    g.beginPath();
    g.ellipse(x, ry + loopH * 0.5, L.gap * 0.3, loopH * 0.5, 0, 0, TAU);
    g.strokeStyle = 'rgba(70,50,30,0.45)'; g.stroke();
    g.beginPath();
    g.ellipse(x - 0.3, ry + loopH * 0.5 - 0.3, L.gap * 0.3, loopH * 0.5, 0, 0, TAU);
    g.strokeStyle = '#efe6d2'; g.stroke();
  }
  g.drawImage(woodTex(w, rr * 2, WOOD_L, 401, DPR), 0, pad, w, rr * 2);
  shadeCylH(g, 0, pad, w, rr * 2);
  // knots of the heddles on the rod
  g.fillStyle = 'rgba(240,232,214,0.9)';
  for (let i = 1; i < L.N; i += 2) {
    const x = x0 + L.gap * (i + 0.5);
    g.fillRect(x - L.gap * 0.32, pad + rr * 0.35, L.gap * 0.64, rr * 0.5);
  }
  return { c, w, h, pad, ext, rr };
}

function makeBall(cc, r, seed) {
  const pad = r * 0.55, w = r * 2 + pad * 2;
  const [c, g] = mkS(w, w, DPR);
  const rr = rng(seed);
  const cx = w / 2, cy = w / 2;
  g.save();
  g.beginPath(); g.arc(cx, cy, r, 0, TAU);
  let gr = g.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r * 1.05);
  gr.addColorStop(0, col(cc, 1.2)); gr.addColorStop(0.55, col(cc, 0.95)); gr.addColorStop(1, col(cc, 0.5));
  g.fillStyle = gr; g.fill();
  g.clip();
  for (let i = 0; i < 70; i++) {
    const ang = rr() * TAU;
    const ry = r * (0.1 + rr() * 0.9);
    const a0 = rr() * TAU;
    g.beginPath();
    g.ellipse(cx, cy, r * 0.99, ry, ang, a0, a0 + Math.PI * (0.6 + rr() * 0.4));
    g.strokeStyle = rr() < 0.55 ? col(cc, 0.58, 0.5) : col(cc, 1.25, 0.42);
    g.lineWidth = r * (0.03 + rr() * 0.035);
    g.stroke();
  }
  gr = g.createRadialGradient(cx - r * 0.3, cy - r * 0.38, r * 0.05, cx, cy, r);
  gr.addColorStop(0, 'rgba(255,250,240,0.32)'); gr.addColorStop(0.45, 'rgba(255,255,255,0)');
  gr.addColorStop(0.78, 'rgba(0,0,0,0.12)'); gr.addColorStop(1, 'rgba(0,0,0,0.5)');
  g.fillStyle = gr; g.fillRect(0, 0, w, w);
  g.restore();
  // loose end
  g.beginPath();
  g.moveTo(cx + r * 0.55, cy - r * 0.7);
  g.bezierCurveTo(cx + r * 1.05, cy - r * 1.0, cx + r * 1.2, cy - r * 0.3, cx + r * 1.15, cy + r * 0.2);
  g.strokeStyle = col(cc, 0.85); g.lineWidth = r * 0.07; g.lineCap = 'round'; g.stroke();
  return { c, w };
}

function makeBasketFront() {
  const bw = L.basketW, top = L.basketTop, bot = L.basketBot, bh = bot - top;
  const pad = 6;
  const [c, g] = mkS(bw + pad * 2, bh + pad * 2, DPR);
  const x0 = pad, y0 = pad;
  const shape = new Path2D();
  const inset = bw * 0.035;
  shape.moveTo(x0, y0);
  shape.lineTo(x0 + bw, y0);
  shape.lineTo(x0 + bw - inset, y0 + bh - bh * 0.25);
  shape.quadraticCurveTo(x0 + bw - inset * 1.2, y0 + bh, x0 + bw - inset * 3, y0 + bh);
  shape.lineTo(x0 + inset * 3, y0 + bh);
  shape.quadraticCurveTo(x0 + inset * 1.2, y0 + bh, x0 + inset, y0 + bh - bh * 0.25);
  shape.closePath();
  g.save(); g.clip(shape);
  g.fillStyle = col(WILLOW, 0.45); g.fillRect(0, 0, bw + pad * 2, bh + pad * 2);
  // woven wicker: staggered pips like the cloth itself
  const rowh = Math.max(4, bh / 6.5), bwid = rowh * 2.6;
  const tiles = [];
  for (let i = 0; i < 4; i++) tiles.push(makeBead(WILLOW, bwid, rowh, 900 + i, DPR));
  const r = rng(77);
  let row = 0;
  for (let y = y0 + rowh * 0.5; y < y0 + bh + rowh; y += rowh, row++) {
    for (let x = x0 - bwid + (row % 2) * bwid * 0.5; x < x0 + bw + bwid; x += bwid) {
      const t = tiles[(r() * 4) | 0];
      g.drawImage(t.c, x - t.w / 2 + bwid * 0.5, y - t.h / 2, t.w, t.h);
    }
  }
  // stakes
  g.fillStyle = 'rgba(60,34,14,0.25)';
  for (let x = x0 - bwid * 0.25 + (bwid * 0.5); x < x0 + bw; x += bwid * 0.5) g.fillRect(x, y0, 1, bh);
  // rounded body shading
  let gr = g.createLinearGradient(x0, 0, x0 + bw, 0);
  gr.addColorStop(0, 'rgba(20,10,0,0.45)'); gr.addColorStop(0.12, 'rgba(255,236,200,0.08)');
  gr.addColorStop(0.5, 'rgba(0,0,0,0)'); gr.addColorStop(0.9, 'rgba(20,10,0,0.18)'); gr.addColorStop(1, 'rgba(20,10,0,0.5)');
  g.fillStyle = gr; g.fillRect(0, 0, bw + pad * 2, bh + pad * 2);
  gr = g.createLinearGradient(0, y0, 0, y0 + bh);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(20,10,0,0.45)');
  g.fillStyle = gr; g.fillRect(0, 0, bw + pad * 2, bh + pad * 2);
  g.restore();
  // rim: twisted rope border
  const rimH = Math.max(5, bh * 0.2);
  roundRect(g, x0 - 2, y0 - rimH * 0.5, bw + 4, rimH, rimH * 0.5);
  g.fillStyle = col(WILLOW, 0.85); g.fill();
  g.save(); g.clip();
  g.lineWidth = rimH * 0.28;
  for (let x = x0 - rimH; x < x0 + bw + rimH; x += rimH * 0.55) {
    g.beginPath(); g.moveTo(x, y0 + rimH * 0.5); g.lineTo(x + rimH * 0.6, y0 - rimH * 0.5);
    g.strokeStyle = col(WILLOW, 0.55, 0.6); g.stroke();
    g.beginPath(); g.moveTo(x + rimH * 0.2, y0 + rimH * 0.5); g.lineTo(x + rimH * 0.8, y0 - rimH * 0.5);
    g.strokeStyle = col(WILLOW, 1.25, 0.35); g.stroke();
  }
  shadeCylH(g, x0 - 2, y0 - rimH * 0.5, bw + 4, rimH);
  g.restore();
  return { c, x: L.cx - bw / 2 - pad, y: top - pad, w: bw + pad * 2, h: bh + pad * 2 };
}

function makeRod(len, rr, s) {
  const pad = 2, h = rr * 2 + pad * 2;
  const [c, g] = mkS(len, h, s);
  g.drawImage(woodTex(len, rr * 2, WOOD, 501, s), 0, pad, len, rr * 2);
  shadeCylH(g, 0, pad, len, rr * 2);
  // end caps
  for (const x of [0, len - rr * 0.9]) {
    g.fillStyle = col(WOOD_D, 0.9);
    roundRect(g, x, pad, rr * 0.9, rr * 2, rr * 0.4); g.fill();
  }
  return { c, h, pad };
}

// ============================================================
// background (wall, floor, loom frame)
// ============================================================
function quadPt(q, u, v) {
  const ax = lerp(q[0][0], q[1][0], u), ay = lerp(q[0][1], q[1][1], u);
  const bx = lerp(q[3][0], q[2][0], u), by = lerp(q[3][1], q[2][1], u);
  return [lerp(ax, bx, v), lerp(ay, by, v)];
}
function drawWallFloor(g) {
  const r = rng(1234);
  // wall (earthen plaster)
  let gr = g.createLinearGradient(0, 0, 0, L.wallY);
  gr.addColorStop(0, col(WALL, 0.8)); gr.addColorStop(0.55, col(WALL, 0.93)); gr.addColorStop(1, col(WALL, 0.8));
  g.fillStyle = gr; g.fillRect(0, 0, W, L.wallY);
  const n = Math.min(26000, Math.floor(W * L.wallY / 60));
  for (let i = 0; i < n; i++) {
    const x = r() * W, y = r() * L.wallY, s = 0.4 + r() * 1.4;
    g.fillStyle = r() < 0.5 ? 'rgba(255,238,210,0.09)' : 'rgba(50,30,12,0.1)';
    g.fillRect(x, y, s, s);
  }
  g.lineWidth = 0.7;
  for (let i = 0; i < n / 14; i++) { // straw fibres in the clay
    const x = r() * W, y = r() * L.wallY, a = r() * TAU, l = 2 + r() * 6;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.strokeStyle = r() < 0.6 ? 'rgba(222,192,130,0.32)' : 'rgba(80,56,30,0.18)';
    g.stroke();
  }
  // sunlight from a window (with mullions)
  const sun = softLayer(18, (lg) => {
    lg.fillStyle = 'rgba(255,226,170,1)';
    const panes = [[0, 0.48, 0, 0.31], [0.52, 1, 0, 0.31], [0, 0.48, 0.345, 0.655], [0.52, 1, 0.345, 0.655], [0, 0.48, 0.69, 1], [0.52, 1, 0.69, 1]];
    for (const p of panes) {
      const a = quadPt(L.sun, p[0], p[2]), b = quadPt(L.sun, p[1], p[2]), c = quadPt(L.sun, p[1], p[3]), d = quadPt(L.sun, p[0], p[3]);
      lg.beginPath(); lg.moveTo(a[0], a[1]); lg.lineTo(b[0], b[1]); lg.lineTo(c[0], c[1]); lg.lineTo(d[0], d[1]); lg.closePath(); lg.fill();
    }
  });
  g.save();
  g.beginPath(); g.rect(0, 0, W, L.wallY); g.clip();
  g.globalAlpha = 0.34; g.drawImage(sun, 0, 0, W, H); g.globalAlpha = 1;
  g.restore();
  // floor boards
  const fy0 = L.wallY;
  g.fillStyle = col(FLOOR, 0.7); g.fillRect(0, fy0, W, H - fy0);
  const planks = 6;
  const ftex = woodTex(W, 40, FLOOR, 61, DPR);
  let prev = fy0;
  const vpx = W * 0.5, vpy = fy0 - H * 1.6;
  for (let k = 1; k <= planks; k++) {
    const y = fy0 + (H - fy0) * Math.pow(k / planks, 1.45);
    g.drawImage(ftex, 0, (r() * 20) | 0, ftex.width, (ftex.height * 0.45) | 0, 0, prev, W, y - prev);
    g.fillStyle = col(FLOOR, 0.8 + r() * 0.4, 0.25); g.fillRect(0, prev, W, y - prev);
    g.fillStyle = 'rgba(30,14,4,0.55)'; g.fillRect(0, y - 0.8, W, 1.1);
    g.fillStyle = 'rgba(255,230,190,0.12)'; g.fillRect(0, prev + 0.3, W, 0.8);
    // board end joints with perspective
    const off = r() * W * 0.4;
    for (let x = off - W * 0.2; x < W * 1.2; x += W * (0.38 + r() * 0.2)) {
      const t0 = (prev - vpy) / (fy0 - vpy), t1 = (y - vpy) / (fy0 - vpy);
      const xa = vpx + (x - vpx) * t0, xb = vpx + (x - vpx) * t1;
      g.strokeStyle = 'rgba(30,14,4,0.45)'; g.lineWidth = 0.9;
      g.beginPath(); g.moveTo(xa, prev); g.lineTo(xb, y); g.stroke();
    }
    prev = y;
  }
  gr = g.createLinearGradient(0, fy0, 0, H);
  gr.addColorStop(0, 'rgba(20,8,0,0.45)'); gr.addColorStop(0.35, 'rgba(20,8,0,0.1)'); gr.addColorStop(1, 'rgba(20,8,0,0.35)');
  g.fillStyle = gr; g.fillRect(0, fy0, W, H - fy0);
  // skirting board
  const sk = Math.max(6, H * 0.016);
  g.drawImage(woodTex(W, sk, WOOD_D, 71, DPR), 0, fy0 - sk, W, sk);
  shadeBoxH(g, 0, fy0 - sk, W, sk);
}
function drawVignette(g) {
  const gr = g.createRadialGradient(W * 0.42, H * 0.38, Math.min(W, H) * 0.25, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.62);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(18,8,0,0.42)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
}
function drawLoomFrame(g) {
  const p = L.post;
  const postTop = L.top + p * 0.4, postBot = L.floorY - p * 0.5;
  // shadow of the frame on the wall
  const sh = softLayer(16, (lg) => {
    lg.fillStyle = 'rgba(40,20,6,1)';
    const dx = L.shadowDX, dy = L.shadowDY;
    lg.fillRect(L.frameL + dx, postTop + dy, p, postBot - postTop);
    lg.fillRect(L.frameR - p + dx, postTop + dy, p, postBot - postTop);
    lg.fillRect(L.innerL + dx, L.topBarY - L.barR + dy, L.innerW, L.barR * 2);
    lg.fillRect(L.innerL + dx, L.botBarY - L.barR + dy, L.innerW, L.barR * 2);
    lg.fillRect(L.innerL + dx, L.stretchY - p * 0.25 + dy, L.innerW, p * 0.5);
    lg.fillRect(L.innerL + dx, L.heddleY + dy, L.innerW, L.gap * 0.8);
  });
  g.save(); g.beginPath(); g.rect(0, 0, W, L.wallY); g.clip();
  g.globalAlpha = 0.32; g.drawImage(sh, 0, 0, W, H); g.globalAlpha = 1;
  // faint shadows of the white warp on the wall
  g.beginPath();
  for (let i = 0; i < L.N; i++) {
    const x = warpX(i) + L.shadowDX;
    g.moveTo(x, L.topBarY + L.shadowDY); g.lineTo(x, L.botBarY + L.shadowDY);
  }
  g.lineWidth = L.thread * 1.6; g.strokeStyle = 'rgba(40,20,6,0.09)'; g.stroke();
  g.restore();
  // contact shadows of the feet
  const cs = softLayer(10, (lg) => {
    lg.fillStyle = 'rgba(20,8,0,1)';
    for (const x of [L.frameL + p / 2, L.frameR - p / 2]) {
      lg.beginPath(); lg.ellipse(x + p * 0.3, L.floorY, p * 2.0, p * 0.35, 0, 0, TAU); lg.fill();
    }
  });
  g.globalAlpha = 0.6; g.drawImage(cs, 0, 0, W, H); g.globalAlpha = 1;
  // stretcher rail near the floor
  const sy = L.stretchY - p * 0.25;
  g.drawImage(woodTex(L.innerW + 4, p * 0.5, WOOD, 81, DPR), L.innerL - 2, sy, L.innerW + 4, p * 0.5);
  shadeBoxH(g, L.innerL - 2, sy, L.innerW + 4, p * 0.5);
  // posts
  for (const side of [0, 1]) {
    const x = side ? L.frameR - p : L.frameL;
    drawVWood(g, woodTex(postBot - postTop, p, WOOD, 101 + side, DPR), x, postTop, p, postBot - postTop);
    shadeBoxV(g, x, postTop, p, postBot - postTop);
    g.strokeStyle = 'rgba(30,14,4,0.5)'; g.lineWidth = 0.8;
    g.strokeRect(x + 0.4, postTop, p - 0.8, postBot - postTop);
    // finial
    g.save();
    g.beginPath(); g.ellipse(x + p / 2, postTop, p * 0.5, p * 0.42, 0, Math.PI, TAU); g.closePath();
    const fg = g.createRadialGradient(x + p * 0.35, postTop - p * 0.25, p * 0.05, x + p / 2, postTop, p * 0.6);
    fg.addColorStop(0, col(WOOD, 1.25)); fg.addColorStop(0.6, col(WOOD, 0.95)); fg.addColorStop(1, col(WOOD, 0.55));
    g.fillStyle = fg; g.fill();
    g.restore();
    // foot
    const fw = p * 3, fh = p * 0.55, fx = x + p / 2 - fw / 2, fyy = L.floorY - fh;
    g.fillStyle = col(WOOD, 1.12);
    g.beginPath(); g.moveTo(fx + p * 0.25, fyy - p * 0.22); g.lineTo(fx + fw - p * 0.25, fyy - p * 0.22); g.lineTo(fx + fw, fyy); g.lineTo(fx, fyy); g.closePath(); g.fill();
    g.drawImage(woodTex(fw, fh, WOOD, 111 + side, DPR), fx, fyy, fw, fh);
    shadeBoxH(g, fx, fyy, fw, fh);
    g.strokeStyle = 'rgba(30,14,4,0.5)'; g.strokeRect(fx + 0.4, fyy + 0.4, fw - 0.8, fh - 0.8);
    // pegs (end grain) where beams are fixed
    for (const py of [L.topBarY, L.botBarY]) {
      const pr = p * 0.2;
      const pg = g.createRadialGradient(x + p / 2 - pr * 0.3, py - pr * 0.3, pr * 0.1, x + p / 2, py, pr);
      pg.addColorStop(0, col(WOOD_L, 1.15)); pg.addColorStop(1, col(WOOD_D, 0.8));
      g.fillStyle = pg; g.beginPath(); g.arc(x + p / 2, py, pr, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(40,20,6,0.35)'; g.lineWidth = 0.6;
      g.beginPath(); g.arc(x + p / 2, py, pr * 0.55, 0, TAU); g.stroke();
    }
    // cleat that carries the heddle rod
    const cy = L.heddleY + L.gap * 0.55;
    const cx = side ? x - p * 0.1 : x + p * 0.25;
    g.drawImage(woodTex(p * 0.85, p * 0.42, WOOD_D, 121 + side, DPR), cx, cy, p * 0.85, p * 0.42);
    shadeBoxH(g, cx, cy, p * 0.85, p * 0.42);
  }
}
function drawBasketBack(g) {
  // dark inside of the basket and a soft shadow on the floor
  const cs = softLayer(14, (lg) => {
    lg.fillStyle = 'rgba(20,8,0,1)';
    lg.beginPath(); lg.ellipse(L.cx + L.br * 0.4, L.basketBot - L.br * 0.1, L.basketW * 0.53, L.br * 0.5, 0, 0, TAU); lg.fill();
  });
  g.globalAlpha = 0.55; g.drawImage(cs, 0, 0, W, H); g.globalAlpha = 1;
  const top = L.basketTop;
  g.beginPath(); g.ellipse(L.cx, top, L.basketW * 0.5, L.br * 0.62, 0, Math.PI, TAU); g.closePath();
  const gr = g.createLinearGradient(0, top - L.br * 0.62, 0, top);
  gr.addColorStop(0, col(WILLOW, 0.75)); gr.addColorStop(0.25, col(WILLOW, 0.4)); gr.addColorStop(1, col(WILLOW, 0.18));
  g.fillStyle = gr; g.fill();
  g.lineWidth = Math.max(3, L.br * 0.12);
  g.strokeStyle = col(WILLOW, 0.8);
  g.beginPath(); g.ellipse(L.cx, top, L.basketW * 0.5 - 1, L.br * 0.62, 0, Math.PI, TAU); g.stroke();
}
function renderBG(withLoom, cvs) {
  cvs.width = Math.round(W * DPR); cvs.height = Math.round(H * DPR);
  cvs.style.width = W + 'px'; cvs.style.height = H + 'px';
  const g = cvs.getContext('2d');
  g.setTransform(cvs.width / W, 0, 0, cvs.height / H, 0, 0);
  drawWallFloor(g);
  if (withLoom) { drawLoomFrame(g); drawBasketBack(g); }
  drawVignette(g);
}

// ============================================================
// asset build
// ============================================================
function buildAssets() {
  A.shWood = woodTex(L.shL, L.shH, WOOD_L, 201, DPR);
  renderBG(true, bg0);
  if (A.bgWallReady) renderBG(false, bg1);
  A.shuttle = COLORS.map((c) => makeShuttle(c));
  A.topBar = makeBar(L.innerW + 6, L.barR, 141);
  A.botBar = makeBar(L.innerW + 6, L.barR, 142);
  A.reed = makeReed();
  A.heddle = makeHeddle();
  A.balls = YARN.map((c, i) => makeBall(c, L.br, 600 + i * 13));
  A.basket = makeBasketFront();
  buildCloth();
}
function clothUp() {
  // the hanging cloth is enlarged in the afterglow; keep a sharper copy of the weave for it
  const ch = S.maxRows * L.rowH;
  const s1 = Math.min(W * 0.84 / L.clothW, H * 0.78 / (ch + L.gap * 6.5));
  return clamp(s1, 1, 1.6);
}
function makeBeads(sc) {
  return COLORS.map((c, ci) => {
    const arr = [];
    for (let v = 0; v < 4; v++) arr.push(makeBead(c, L.gap * 2, L.rowH, 1000 + ci * 17 + v * 3, sc));
    return arr;
  });
}
function buildCloth() {
  setRowH();
  A.clothH = S.maxRows * L.rowH + L.rowH * 1.2;
  A.cs = DPR; // drawn 1:1 while weaving
  let cc = mkS(L.clothW, A.clothH, A.cs);
  A.cloth = cc[0]; A.clothG = cc[1];
  A.beads = makeBeads(A.cs);
  A.csHi = DPR * clothUp();
  cc = mkS(L.clothW, A.clothH, A.csHi);
  A.clothHi = cc[0]; A.clothHiG = cc[1];
  A.beadsHi = makeBeads(A.csHi);
  for (let r = 0; r < S.rows.length; r++) drawRowToCloth(r);
}
function drawRowToCloth(r) {
  drawRow(A.clothG, A.beads, r);
  drawRow(A.clothHiG, A.beadsHi, r);
}
function drawRow(g, beads, r) {
  const row = S.rows[r], cc = COLORS[row.c];
  const rr = rng(row.seed);
  const yc = A.clothH - (r + 0.5) * L.rowH;
  const wl = L.warpL - L.clothX0;
  // the warp ends at the selvedges peek out
  g.fillStyle = '#e9e3d4';
  g.fillRect(wl + L.gap * 0.5 - L.thread * 0.6, yc - L.rowH * 0.55, L.thread * 1.2, L.rowH * 1.1);
  g.fillRect(wl + L.warpW - L.gap * 0.5 - L.thread * 0.6, yc - L.rowH * 0.55, L.thread * 1.2, L.rowH * 1.1);
  // shadow between the pips
  g.fillStyle = col(cc, 0.5);
  g.fillRect(wl + L.gap * 0.95, yc - L.rowH * 0.5, L.warpW - L.gap * 1.9, L.rowH);
  const tiles = beads[row.c];
  // hand-beaten rows are never perfectly straight
  const wph = rr() * TAU, wamp = L.rowH * (0.05 + rr() * 0.07), wfreq = (1 + rr() * 2) * TAU / L.warpW;
  for (let i = (r + 1) & 1; i < L.N; i += 2) {
    const x = wl + L.gap * (i + 0.5) + (rr() - 0.5) * L.gap * 0.08;
    const t = tiles[(rr() * tiles.length) | 0];
    const yo = Math.sin(x * wfreq + wph) * wamp + (rr() - 0.5) * L.rowH * 0.08;
    g.drawImage(t.c, x - t.w / 2, yc - t.h / 2 + yo, t.w, t.h);
  }
  // window light from the left, baked into the cloth
  const lg = g.createLinearGradient(wl, 0, wl + L.warpW, 0);
  lg.addColorStop(0, 'rgba(255,236,200,0.1)'); lg.addColorStop(0.5, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(20,8,0,0.16)');
  g.save();
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = lg;
  g.fillRect(wl - L.gap, yc - L.rowH * 0.72, L.warpW + L.gap * 2, L.rowH * 1.22);
  g.restore();
}

// ============================================================
// audio (Web Audio, synthesised — no files)
// ============================================================
const AU = { ctx: null, master: null, noise: null, wind: null, lastNote: 0 };
function audioInit() {
  try {
    if (AU.ctx) { if (AU.ctx.state !== 'running') AU.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const a = new AC();
    AU.ctx = a;
    const comp = a.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4;
    const m = a.createGain(); m.gain.value = 0.8;
    m.connect(comp); comp.connect(a.destination);
    AU.master = m;
    const len = (a.sampleRate * 1.5) | 0;
    const b = a.createBuffer(1, len, a.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    AU.noise = b;
    const s = a.createBufferSource(); s.buffer = a.createBuffer(1, 1, 22050); s.connect(a.destination); s.start(0);
    if (a.state !== 'running') a.resume();
  } catch (e) { AU.ctx = null; }
}
function auOK() { return AU.ctx && AU.ctx.state === 'running'; }
function panNode(p) {
  const a = AU.ctx;
  if (a.createStereoPanner) { const n = a.createStereoPanner(); n.pan.value = clamp(p, -1, 1); n.connect(AU.master); return n; }
  return AU.master;
}
function sWhoosh(dur, dir, vol) {
  if (!auOK()) return;
  const a = AU.ctx, t = a.currentTime;
  vol = vol === undefined ? 0.14 : vol;
  const src = a.createBufferSource(); src.buffer = AU.noise;
  const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
  bp.frequency.setValueAtTime(600, t);
  bp.frequency.linearRampToValueAtTime(1500, t + dur * 0.45);
  bp.frequency.linearRampToValueAtTime(800, t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let out = AU.master;
  if (a.createStereoPanner) {
    const p = a.createStereoPanner();
    p.pan.setValueAtTime(-dir * 0.6, t); p.pan.linearRampToValueAtTime(dir * 0.6, t + dur);
    p.connect(AU.master); out = p;
  }
  src.connect(bp); bp.connect(g); g.connect(out);
  src.start(t, Math.random() * 0.4); src.stop(t + dur + 0.05);
}
function sThump(vol) { // トン — the reed beating the weft
  if (!auOK()) return;
  const a = AU.ctx, t = a.currentTime;
  vol = vol === undefined ? 0.5 : vol;
  const o = a.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(62, t + 0.11);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  o.connect(g); g.connect(AU.master); o.start(t); o.stop(t + 0.22);
  const o2 = a.createOscillator(); o2.type = 'triangle';
  o2.frequency.setValueAtTime(430, t); o2.frequency.exponentialRampToValueAtTime(380, t + 0.06);
  const g2 = a.createGain();
  g2.gain.setValueAtTime(0.0001, t); g2.gain.exponentialRampToValueAtTime(vol * 0.22, t + 0.003); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
  o2.connect(g2); g2.connect(AU.master); o2.start(t); o2.stop(t + 0.1);
  const n = a.createBufferSource(); n.buffer = AU.noise;
  const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
  const g3 = a.createGain();
  g3.gain.setValueAtTime(vol * 0.5, t); g3.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
  n.connect(lp); lp.connect(g3); g3.connect(AU.master); n.start(t, Math.random()); n.stop(t + 0.06);
}
function sClack(vol, delay) { // カタン — heddle changing the shed
  if (!auOK()) return;
  const a = AU.ctx, t0 = a.currentTime + (delay || 0);
  vol = vol === undefined ? 0.16 : vol;
  for (let k = 0; k < 2; k++) {
    const t = t0 + k * 0.075;
    const n = a.createBufferSource(); n.buffer = AU.noise;
    const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = k ? 1900 : 2600; bp.Q.value = 4;
    const g = a.createGain();
    g.gain.setValueAtTime(vol * (k ? 0.7 : 1), t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    n.connect(bp); bp.connect(g); g.connect(AU.master); n.start(t, Math.random()); n.stop(t + 0.05);
    const o = a.createOscillator(); o.type = 'triangle'; o.frequency.value = k ? 620 : 840;
    const go = a.createGain();
    go.gain.setValueAtTime(vol * 0.3, t); go.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    o.connect(go); go.connect(AU.master); o.start(t); o.stop(t + 0.04);
  }
}
function sNote(freq, vol, dur, pan, delay) { // soft plucked string
  if (!auOK()) return;
  const a = AU.ctx, t = a.currentTime + (delay || 0);
  vol = vol === undefined ? 0.1 : vol; dur = dur || 1.2;
  const out = panNode(pan || 0);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const o1 = a.createOscillator(); o1.type = 'triangle'; o1.frequency.value = freq;
  const o2 = a.createOscillator(); o2.type = 'sine'; o2.frequency.value = freq * 2.001;
  const g2 = a.createGain(); g2.gain.value = 0.3;
  o1.connect(g); o2.connect(g2); g2.connect(g); g.connect(out);
  o1.start(t); o2.start(t); o1.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
}
function sPluck(freq, pan) {
  if (!auOK()) return;
  const now = AU.ctx.currentTime;
  if (now - AU.lastNote < 0.045) return;
  AU.lastNote = now;
  sNote(freq, 0.055, 0.9, pan);
}
function sChord(freqs, vol, att, rel) {
  if (!auOK()) return;
  const a = AU.ctx, t = a.currentTime;
  freqs.forEach((f, i) => {
    const o = a.createOscillator(); o.type = i % 2 ? 'sine' : 'triangle'; o.frequency.value = f;
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + att + rel);
    o.connect(g); g.connect(panNode((i / Math.max(1, freqs.length - 1) - 0.5) * 0.8));
    o.start(t); o.stop(t + att + rel + 0.1);
  });
}
function sFwah(vol) { // soft cloth whoosh
  if (!auOK()) return;
  const a = AU.ctx, t = a.currentTime;
  const n = a.createBufferSource(); n.buffer = AU.noise;
  const lp = a.createBiquadFilter(); lp.type = 'lowpass';
  lp.frequency.setValueAtTime(300, t); lp.frequency.linearRampToValueAtTime(1100, t + 0.25); lp.frequency.linearRampToValueAtTime(300, t + 0.7);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.12, t + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
  n.connect(lp); lp.connect(g); g.connect(AU.master); n.start(t, Math.random() * 0.5); n.stop(t + 0.8);
}
function windOn(on) {
  if (!auOK()) return;
  const a = AU.ctx, t = a.currentTime;
  if (on && !AU.wind) {
    const n = a.createBufferSource(); n.buffer = AU.noise; n.loop = true;
    const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.7;
    const g = a.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 2.5);
    const lfo = a.createOscillator(); lfo.frequency.value = 0.13;
    const lg = a.createGain(); lg.gain.value = 180;
    lfo.connect(lg); lg.connect(lp.frequency);
    n.connect(lp); lp.connect(g); g.connect(AU.master);
    n.start(t); lfo.start(t);
    AU.wind = { n, g, lfo };
  } else if (!on && AU.wind) {
    const w = AU.wind; AU.wind = null;
    w.g.gain.cancelScheduledValues(t);
    w.g.gain.setValueAtTime(Math.max(0.0001, w.g.gain.value), t);
    w.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    w.n.stop(t + 0.9); w.lfo.stop(t + 0.9);
  }
}

// ============================================================
// game state
// ============================================================
function computeMaxRows() { return clamp(Math.floor(L.availCloth / (L.gap * 0.95)), 18, 66); }
function resetGame() {
  S.phase = 'intro'; S.pt = 0;
  if (S.T === undefined) S.T = 0;
  S.rows = []; S.shed = 0;
  S.maxRows = computeMaxRows();
  setRowH();
  S.sh = { x: L.restL, y: L.clothBot - L.shOff, side: -1, moving: false, p: 0, dur: 0.7, from: L.restL, to: L.restR,
    ease: 0, drag: false, dragId: -1, grabDX: 0, target: L.restL, prevX: L.restL, returning: false, alpha: 1 };
  S.beat = { on: false, t: 0, down: 0.16, hold: 0.05, up: 0.28, hit: false, from: 0, to: 0 };
  S.weft = { on: false, c: 0, side: -1 };
  S.cur = (R() * NBALL) | 0; S.shCol = S.cur; S.run = 0; S.userRun = 0;
  S.queue = 0; S.lastInput = S.T; S.handPicks = 0;
  S.handTarget = clamp(Math.round(S.maxRows * 0.17), 8, 12);
  S.reedB = fell() - L.reedGap; S.reedA = 1;
  S.heddle = 0;
  S.plan = []; S.planPos = 0; S.override = null; S.turnK = 0; S.boost = 0;
  S.fly = []; S.glints = [];
  S.hop = new Float32Array(NBALL);
  S.hintA = 0; S.light = 0;
  S.loomA = 1; S.bgMix = 0; S.replayA = 0; S.afterT = 0;
  S.ptr = {};
  M.on = false;
}

// ---------- weaving mechanics ----------
function shY() { return fell() - L.shOff; }
function busy() {
  const b = S.beat;
  return S.sh.moving || S.sh.drag || (b.on && b.t < b.down + b.hold + b.up * 0.4);
}
function startPass(dur) {
  const sh = S.sh;
  sh.moving = true; sh.returning = false; sh.p = 0; sh.dur = dur; sh.ease = 0;
  sh.from = sh.x; sh.to = sh.side < 0 ? L.restR : L.restL;
  S.weft.on = true; S.weft.c = S.shCol; S.weft.side = sh.side;
  sWhoosh(dur * 1.1, -sh.side, S.phase === 'turn' ? 0.1 : 0.14);
}
function grabShuttle(id, x) {
  const sh = S.sh;
  sh.drag = true; sh.dragId = id; sh.grabDX = sh.x - x; sh.target = sh.x;
  sh.from = sh.side < 0 ? L.restL : L.restR; sh.to = sh.side < 0 ? L.restR : L.restL;
  S.weft.on = true; S.weft.c = S.shCol; S.weft.side = sh.side;
}
function releaseDrag() {
  const sh = S.sh;
  if (!sh.drag) return;
  sh.drag = false; sh.dragId = -1;
  const p = (sh.x - sh.from) / (sh.to - sh.from);
  if (p > 0.08) {
    sh.moving = true; sh.returning = false; sh.p = 0; sh.dur = 0.18 + 0.4 * (1 - p); sh.ease = 1;
    const to = sh.to; sh.from = sh.x; sh.to = to;
    sWhoosh(sh.dur + 0.1, -sh.side, 0.1);
  } else {
    sh.moving = true; sh.returning = true; sh.p = 0; sh.dur = 0.25; sh.ease = 1;
    const back = sh.side < 0 ? L.restL : L.restR;
    sh.from = sh.x; sh.to = back;
  }
}
function arrive() {
  const sh = S.sh;
  sh.moving = false; sh.drag = false;
  if (sh.returning) { sh.returning = false; S.weft.on = false; return; }
  sh.side = -sh.side;
  startBeat();
}
function startBeat() {
  const b = S.beat;
  b.on = true; b.t = 0; b.hit = false;
  if (S.phase === 'turn') {
    const d = S.sh.dur;
    b.down = clamp(d * 0.4, 0.07, 0.16); b.hold = 0.02; b.up = clamp(d * 0.75, 0.14, 0.28);
  } else { b.down = 0.17; b.hold = 0.05; b.up = 0.3; }
  b.from = S.reedB;
  b.to = fell() - L.rowH;
}
function commitRow() {
  const c = S.weft.c;
  S.rows.push({ c, seed: (R() * 1e9) | 0 });
  drawRowToCloth(S.rows.length - 1);
  S.weft.on = false;
  S.shed ^= 1;
  const loud = S.phase === 'turn' ? 0.36 : 0.5;
  sThump(loud);
  sClack(S.phase === 'turn' ? 0.08 : 0.13, 0.07);
  // the frame trembles a little: warp threads quiver
  for (let i = 0; i < L.N; i++) vibA[i] = Math.max(vibA[i], 0.35);
  if (S.phase === 'hand') {
    S.handPicks++;
    S.run++;
    const limit = S.userRun ? 6 : 4;
    if (S.run >= limit) { S.userRun = 0; changeColor(nextAutoColor(), false); }
  } else if (S.phase === 'turn') {
    S.turnK++;
    if (R() < 0.6) {
      const fy = fell();
      for (let k = 0; k < 2; k++) S.glints.push({ x: L.warpL + R() * L.warpW, y: fy + R() * L.rowH * 2, t: 0, s: 0.6 + R() * 0.6 });
    }
  }
}
function nextAutoColor() {
  let c;
  do { c = (S.cur + 1 + ((R() * 3) | 0)) % NBALL; } while (c === S.cur);
  return c;
}
function changeColor(c, byUser) {
  S.cur = c; S.run = 0;
  if (byUser) S.userRun = 1;
  S.hop[c] = 0.001;
  // yarn flies from the ball to the shuttle; the bobbin is changed when it arrives
  const b = L.balls[c];
  S.fly.push({ c, x0: b.x, y0: b.y - L.br * 0.4, follow: true, t: 0, dur: 0.5, swap: true, w: 1 });
  sNote(penta(c + 5), 0.09, 1.0, (b.x / W - 0.5));
}

// ---------- phases ----------
function startHand() { S.phase = 'hand'; S.pt = 0; S.lastInput = S.T; }
function startTurn() {
  S.phase = 'turn'; S.pt = 0;
  S.turnStart = S.rows.length;
  S.plan = planStripes(S.maxRows - S.rows.length);
  S.planPos = 0; S.turnK = 0;
  const fy = shY();
  for (let i = 0; i < NBALL; i++) {
    const b = L.balls[i];
    S.fly.push({ c: i, x0: b.x, y0: b.y - L.br * 0.4, x1: L.warpL + L.warpW * (i + 0.5) / NBALL, y1: fy, t: -i * 0.09, dur: 0.85, w: 1.2 });
    S.hop[i] = -i * 0.09 + 0.001;
  }
  [0, 2, 4, 7, 9].forEach((k, i) => sNote(penta(k + 5), 0.08, 1.6, (i - 2) * 0.3, i * 0.09));
  if (!A.bgWallReady) { renderBG(false, bg1); A.bgWallReady = true; }
}
function planStripes(n) {
  const plan = [];
  let k = (S.cur + 1) % NBALL;
  let guard = 0;
  while (plan.length < n && guard++ < 400) {
    const t = R();
    const c = k, c2 = (k + 3) % NBALL;
    if (t < 0.5) { const w = 3 + ((R() * 3) | 0); for (let i = 0; i < w; i++) plan.push(c); }
    else if (t < 0.75) { const w = 4 + 2 * ((R() * 2) | 0); for (let i = 0; i < w; i++) plan.push(i % 2 ? c2 : c); } // pick-and-pick → fine vertical lines
    else { plan.push(c, c, 7, c, c); }
    if (R() < 0.4) plan.push(R() < 0.6 ? 7 : 8);
    k = (k + 1 + ((R() * 2) | 0)) % NBALL;
  }
  while (plan.length < n) plan.push(k);
  return plan.slice(0, n);
}
function startFinish() {
  S.phase = 'finish'; S.pt = 0;
  sChord([penta(5), penta(7), penta(9), penta(10), penta(12)], 0.06, 0.4, 3.2);
  if (!A.bgWallReady) { renderBG(false, bg1); A.bgWallReady = true; }
}
function startAfter() { S.phase = 'after'; S.pt = 0; S.afterT = 0; S.nextChime = 2.5; windOn(true); }
function startReset() { S.phase = 'reset'; S.pt = 0; windOn(false); sFwah(0.1); }

// ============================================================
// update
// ============================================================
function update(dt) {
  S.T += dt; S.pt += dt;
  // warp vibration
  for (let i = 0; i < L.N; i++) {
    if (vibA[i] > 0.01) { vibA[i] *= Math.exp(-dt * 3.2); vibP[i] += vibF[i] * TAU * dt; } else vibA[i] = 0;
  }
  switch (S.phase) {
    case 'intro':
      if (S.pt < 1.2) {
        const k = Math.floor(S.pt / 1.2 * L.N);
        for (let i = 0; i < Math.min(L.N, k); i++) if (vibA[i] === 0 && S.pt < 1.1) vibA[i] = 0.9;
      }
      if (S.pt > 1.2) startHand();
      break;
    case 'hand': updateHand(dt); break;
    case 'turn': updateTurn(dt); break;
    case 'finish': updateFinish(dt); break;
    case 'after': updateAfter(dt); break;
    case 'reset': updateReset(dt); break;
  }
  if (S.phase !== 'after' && S.phase !== 'reset') { updateShuttle(dt); updateBeat(dt); }
  // ball hops
  for (let i = 0; i < NBALL; i++) if (S.hop[i] !== 0) { S.hop[i] += dt; if (S.hop[i] > 0.45) S.hop[i] = 0; }
  // flying yarns
  for (let i = S.fly.length - 1; i >= 0; i--) {
    const f = S.fly[i]; f.t += dt;
    if (f.swap && f.t >= f.dur * 0.85) { f.swap = false; S.shCol = f.c; }
    if (f.t > f.dur * 1.7) S.fly.splice(i, 1);
  }
  for (let i = S.glints.length - 1; i >= 0; i--) { S.glints[i].t += dt; if (S.glints[i].t > 0.6) S.glints.splice(i, 1); }
  if (S.boost > 0) S.boost -= dt;
}
function updateHand(dt) {
  const idle = S.T - S.lastInput;
  if (S.queue > 0 && !busy()) { S.queue--; startPass(0.62); }
  if (idle > 6.5 && !busy() && !S.sh.drag) { startPass(1.0); S.lastInput = S.T - 3.2; }
  const showHint = idle > 2.2 && !S.sh.moving && !S.sh.drag && !S.beat.on;
  S.hintA = clamp(S.hintA + (showHint ? dt * 2.5 : -dt * 5), 0, 1);
  if (S.pt >= 38 && S.sh.drag) releaseDrag();
  if ((S.handPicks >= S.handTarget || S.pt >= 38) && !S.sh.moving && !S.sh.drag && !S.beat.on && S.queue === 0) startTurn();
  else if ((S.handPicks >= S.handTarget || S.pt >= 38) && S.queue > 0 && !busy()) S.queue = 0;
}
function updateTurn(dt) {
  S.hintA = clamp(S.hintA - dt * 5, 0, 1);
  S.light = clamp(S.light + dt * 0.5, 0, 1);
  if (S.pt < 1.0) return;
  if (S.rows.length >= S.maxRows) {
    if (!S.beat.on && !S.sh.moving) startFinish();
    return;
  }
  const b = S.beat;
  const ready = !S.sh.moving && !S.sh.drag && (!b.on || (b.hit && b.t > b.down + b.hold * 0.5));
  if (!ready || S.weft.on) return;
  let c;
  if (S.override && S.override.n > 0) { c = S.override.c; S.override.n--; }
  else c = S.plan[Math.min(S.plan.length - 1, S.planPos++)];
  if (c !== S.shCol) {
    S.shCol = c; S.cur = c < NBALL ? c : S.cur;
    if (c < NBALL) { S.hop[c] = 0.001; sNote(penta(c + 7), 0.06, 0.9, 0); }
  }
  const remain = S.maxRows - S.rows.length;
  let dur = lerp(0.55, 0.19, sstep(S.turnK / 9));
  if (remain <= 3) dur = lerp(0.22, 0.5, (4 - remain) / 3);
  if (S.boost > 0) dur *= 0.8;
  startPass(dur);
}
function updateFinish(dt) {
  const t = S.pt;
  S.light = clamp(S.light - dt * 0.4, 0, 1);
  S.loomA = 1 - sstep((t - 0.25) / 0.9);
  S.sh.alpha = 1 - sstep((t - 0.1) / 0.6);
  S.sh.x += (S.sh.side < 0 ? -1 : 1) * dt * 260 * sstep((t - 0.1) / 0.4);
  S.reedB -= dt * 120 * sstep((t - 0.2) / 0.5);
  if (t >= 0.9 && !M.on) { setCanvasScale(Math.min(DPR, AFTER_DPR)); buildMesh(); sFwah(0.13); }
  if (M.on) {
    S.bgMix = sstep((t - 0.9) / 1.3);
    const v = easeIO((t - 0.95) / 1.9);
    M.view.s = lerp(M.view0.s, M.view1.s, v);
    M.view.cx = lerp(M.view0.cx, M.view1.cx, v);
    M.view.cy = lerp(M.view0.cy, M.view1.cy, v);
    M.ropeA = sstep((t - 2.0) / 0.8);
    stepMesh(dt);
  }
  if (t > 3.0) startAfter();
}
function updateAfter(dt) {
  S.afterT += dt;
  S.bgMix = 1; S.loomA = 0;
  M.ropeA = 1;
  M.view.s = M.view1.s; M.view.cx = M.view1.cx; M.view.cy = M.view1.cy;
  stepMesh(dt);
  if (S.afterT > 8) S.replayA = clamp(S.replayA + dt * 1.5, 0, 1);
  if (S.afterT > S.nextChime) {
    S.nextChime = S.afterT + 1.4 + R() * 1.8;
    const k = [5, 7, 9, 10, 12, 14][(R() * 6) | 0];
    sNote(penta(k), 0.035, 2.2, (R() - 0.5) * 0.8);
  }
}
function updateReset(dt) {
  const t = S.pt;
  stepMesh(dt);
  M.view.cy -= dt * H * 1.2 * sstep(t / 0.4);
  S.replayA = clamp(S.replayA - dt * 4, 0, 1);
  S.bgMix = 1 - sstep((t - 0.5) / 0.7);
  if (t > 1.3) {
    const T = S.T;
    resetGame(); S.T = T;
    setCanvasScale(DPR);
    buildCloth();
  }
}

function updateShuttle(dt) {
  const sh = S.sh;
  sh.prevX = sh.x;
  if (sh.drag) {
    sh.x += (sh.target - sh.x) * Math.min(1, dt * 20);
    const p = (sh.x - sh.from) / (sh.to - sh.from);
    if (p >= 0.97) { sh.drag = false; sh.dragId = -1; sh.x = sh.to; arrive(); }
  } else if (sh.moving) {
    sh.p = Math.min(1, sh.p + dt / sh.dur);
    const e = sh.ease ? easeOut(sh.p) : easeIO(sh.p);
    sh.x = lerp(sh.from, sh.to, e);
    if (sh.p >= 1) { sh.x = sh.to; arrive(); }
  }
  if (S.phase !== 'finish') sh.y += (shY() - sh.y) * Math.min(1, dt * 10);
  // the warp ends twitch as the shuttle slides past them
  if (sh.x !== sh.prevX && (sh.moving || sh.drag)) {
    const a = Math.min(sh.x, sh.prevX), b = Math.max(sh.x, sh.prevX);
    const i0 = Math.max(0, Math.ceil((a - L.warpL) / L.gap - 0.5)), i1 = Math.min(L.N - 1, Math.floor((b - L.warpL) / L.gap - 0.5));
    for (let i = i0; i <= i1; i++) vibA[i] = Math.max(vibA[i], 0.7);
  }
}
function updateBeat(dt) {
  const b = S.beat;
  const rest = fell() - L.reedGap;
  if (!b.on) {
    if (S.phase !== 'finish') S.reedB += (rest - S.reedB) * Math.min(1, dt * 8);
    return;
  }
  b.t += dt;
  if (b.t < b.down) {
    S.reedB = lerp(b.from, b.to, easeIn(b.t / b.down));
  } else if (!b.hit) {
    b.hit = true; S.reedB = b.to;
    commitRow();
  } else if (b.t < b.down + b.hold) {
    S.reedB = b.to;
  } else {
    const u = (b.t - b.down - b.hold) / b.up;
    S.reedB = lerp(b.to, rest, easeOut(u));
    if (u >= 1) { b.on = false; S.reedB = rest; }
  }
}

// ============================================================
// hanging cloth (afterglow) — verlet cloth, textured quads
// ============================================================
function buildMesh() {
  const n = S.rows.length;
  M.cw = L.clothW; M.ch = n * L.rowH + L.rowH * 0.2;
  M.srcY = A.clothH - M.ch;
  M.tex = A.clothHi; M.cs = A.csHi;
  M.nx = 12;
  M.ny = clamp(Math.round(M.nx * M.ch / M.cw * 1.1), 6, 22);
  const nx = M.nx, ny = M.ny, np = (nx + 1) * (ny + 1);
  M.np = np;
  M.p = new Float32Array(np * 3); M.o = new Float32Array(np * 3);
  M.sx = new Float32Array(np); M.sy = new Float32Array(np);
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const k = (j * (nx + 1) + i) * 3;
    M.p[k] = M.o[k] = i / nx * M.cw;
    M.p[k + 1] = M.o[k + 1] = j / ny * M.ch;
    M.p[k + 2] = M.o[k + 2] = 0;
  }
  const ca = [], cr = [];
  const idx = (i, j) => j * (nx + 1) + i;
  const add = (a, b) => {
    ca.push(a, b);
    const dx = M.p[b * 3] - M.p[a * 3], dy = M.p[b * 3 + 1] - M.p[a * 3 + 1];
    cr.push(Math.sqrt(dx * dx + dy * dy));
  };
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    if (i < nx) add(idx(i, j), idx(i + 1, j));
    if (j < ny) add(idx(i, j), idx(i, j + 1));
    if (i < nx && j < ny) { add(idx(i, j), idx(i + 1, j + 1)); add(idx(i + 1, j), idx(i, j + 1)); }
    if (i + 2 <= nx) add(idx(i, j), idx(i + 2, j)); // bending
    if (j + 2 <= ny) add(idx(i, j), idx(i, j + 2));
  }
  M.ca = new Int32Array(ca); M.cr = new Float32Array(cr); M.nc = cr.length;
  M.shade = new Float32Array(nx * ny);
  M.view0 = { s: 1, cx: L.clothX0 + M.cw / 2, cy: L.clothBot - M.ch / 2 };
  M.view = { s: 1, cx: M.view0.cx, cy: M.view0.cy };
  computeView1();
  M.t = 0; M.gust = 1; M.ropeA = 0;
  const rr = Math.max(4, L.gap * 0.75);
  M.rodR = rr; M.rodExt = L.gap * 3;
  M.rod = makeRod(M.cw + M.rodExt * 2, rr, DPR * M.view1.s);
  buildTiles();
  M.on = true;
}
// cut the woven texture into one small canvas per mesh cell (whole-image draws are much faster than sub-rects)
function buildTiles() {
  const nx = M.nx, ny = M.ny;
  const cs = Math.min(M.cs, Math.min(DPR, AFTER_DPR) * M.view1.s * 1.1); // tile px per cloth unit
  const k = M.cs / cs; // texture px per tile px
  const cwD = M.cw / nx * cs, chD = M.ch / ny * cs;
  const pad = 2;
  M.tiles = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x0 = Math.floor(i * cwD) - pad, y0 = Math.floor(M.srcY * cs + j * chD) - pad;
    const x1 = Math.ceil((i + 1) * cwD) + pad, y1 = Math.ceil(M.srcY * cs + (j + 1) * chD) + pad;
    const c = mk(x1 - x0, y1 - y0);
    const tw = x1 - x0, th = y1 - y0;
    const sx = x0 * k, sy = y0 * k, sw = tw * k, sh = th * k;
    // clamp the source rect to the texture
    const cx0 = Math.max(0, sx), cy0 = Math.max(0, sy), cx1 = Math.min(M.tex.width, sx + sw), cy1 = Math.min(M.tex.height, sy + sh);
    if (cx1 > cx0 && cy1 > cy0) c.getContext('2d').drawImage(M.tex, cx0, cy0, cx1 - cx0, cy1 - cy0, (cx0 - sx) / k, (cy0 - sy) / k, (cx1 - cx0) / k, (cy1 - cy0) / k);
    // where the cell sits inside the tile, in unit-square coordinates
    const u0 = (i * cwD - x0) / cwD, v0 = (M.srcY * cs + j * chD - y0) / chD;
    M.tiles.push({ c, ox: -u0, oy: -v0, w: (x1 - x0) / cwD, h: (y1 - y0) / chD });
  }
}
function computeView1() {
  const fr = L.gap * 4.5;
  M.fr = fr;
  let s1 = Math.min(W * 0.84 / M.cw, (H * 0.78) / (M.ch + fr + L.gap * 2));
  // leave room above the rod for the cord and the nail
  const ropeH = (M.cw + L.gap * 6) * 0.12;
  s1 = Math.min(s1, (H * 0.94) / (M.ch + fr + ropeH + L.gap * 4));
  // the fringe must end above the skirting (cloth hangs on the wall, not on the floor)
  const floorLim = L.wallY - H * 0.015;
  s1 = Math.min(s1, (floorLim - H * 0.04) / (M.ch + fr + ropeH + L.gap * 1.5));
  const total = (M.ch + fr) * s1;
  let top = Math.max(ropeH * s1 + H * 0.04, (H - total) * 0.45);
  top = Math.min(top, floorLim - total - L.gap * 1.5 * s1);
  M.view1 = { s: s1, cx: W / 2, cy: top + M.ch * s1 / 2 };
}
function windAt(x, y, t) {
  return (Math.sin(t * 0.85 + x * 0.006 + y * 0.004) * 0.55 +
    Math.sin(t * 1.9 - x * 0.012 + y * 0.008) * 0.25 +
    Math.sin(t * 0.37 + 1.3) * 0.35);
}
function stepMesh(dt) {
  if (!M.on) return;
  const sub = 2, h = Math.min(dt, 1 / 30) / sub;
  const nx = M.nx, ny = M.ny, P = M.p, O = M.o, row = nx + 1;
  const G = 1100;
  M.gust *= Math.exp(-dt * 0.55);
  for (let s = 0; s < sub; s++) {
    M.t += h;
    const t = M.t;
    const wBase = 300 + 1700 * M.gust;
    for (let j = 1; j <= ny; j++) {
      const v = j / ny;
      for (let i = 0; i <= nx; i++) {
        const k = (j * row + i) * 3;
        const x = P[k], y = P[k + 1], z = P[k + 2];
        const vx = (x - O[k]) * 0.986, vy = (y - O[k + 1]) * 0.986, vz = (z - O[k + 2]) * 0.986;
        O[k] = x; O[k + 1] = y; O[k + 2] = z;
        const wz = windAt(x, y, t) * wBase * (0.2 + 0.8 * v);
        const wx = Math.sin(t * 0.43 + y * 0.003) * 30 * v;
        P[k] = x + vx + wx * h * h;
        P[k + 1] = y + vy + G * h * h;
        P[k + 2] = z + vz + wz * h * h;
      }
    }
    const sway = Math.sin(t * 0.6) * 3;
    for (let i = 0; i <= nx; i++) {
      const k = i * 3;
      P[k] = O[k] = i / nx * M.cw + sway; P[k + 1] = O[k + 1] = 0; P[k + 2] = O[k + 2] = 0;
    }
    const pinned = row * 3;
    for (let it = 0; it < 10; it++) {
      for (let c = 0; c < M.nc; c++) {
        const a = M.ca[c * 2] * 3, b = M.ca[c * 2 + 1] * 3;
        const dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const diff = (d - M.cr[c]) / d;
        const wa = a < pinned ? 0 : 1, wb = b < pinned ? 0 : 1;
        const sum = wa + wb;
        if (!sum) continue;
        const fa = diff * wa / sum, fb = diff * wb / sum;
        P[a] += dx * fa; P[a + 1] += dy * fa; P[a + 2] += dz * fa;
        P[b] -= dx * fb; P[b + 1] -= dy * fb; P[b + 2] -= dz * fb;
      }
    }
  }
  // keep the cloth in front of the wall
  for (let k = 0; k < M.np; k++) if (P[k * 3 + 2] < -260) P[k * 3 + 2] = -260;
  // shading per quad from its 3D normal
  const lx = -0.42, ly = -0.5, lz = 0.76, base = lz;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = (j * row + i) * 3, b = a + 3, c = a + row * 3, d = c + 3;
    const ex = (P[b] - P[a] + P[d] - P[c]), ey = (P[b + 1] - P[a + 1] + P[d + 1] - P[c + 1]), ez = (P[b + 2] - P[a + 2] + P[d + 2] - P[c + 2]);
    const fx = (P[c] - P[a] + P[d] - P[b]), fy = (P[c + 1] - P[a + 1] + P[d + 1] - P[b + 1]), fz = (P[c + 2] - P[a + 2] + P[d + 2] - P[b + 2]);
    let nxv = ey * fz - ez * fy, nyv = ez * fx - ex * fz, nzv = ex * fy - ey * fx;
    const ln = Math.sqrt(nxv * nxv + nyv * nyv + nzv * nzv) || 1;
    nxv /= ln; nyv /= ln; nzv /= ln;
    if (nzv < 0) { nxv = -nxv; nyv = -nyv; nzv = -nzv; }
    M.shade[j * nx + i] = (nxv * lx + nyv * ly + nzv * lz) - base;
  }
}
function projectMesh() {
  const v = M.view, D = 1500;
  for (let k = 0; k < M.np; k++) {
    const x = M.p[k * 3], y = M.p[k * 3 + 1], z = M.p[k * 3 + 2];
    const f = D / (D - z);
    M.sx[k] = v.cx + (x - M.cw / 2) * v.s * f;
    M.sy[k] = v.cy + (y - M.ch / 2) * v.s * f;
  }
}
function pushCloth(x, y, dx, dy, strength) {
  if (!M.on) return;
  const rad = Math.max(W, H) * 0.16;
  const s = M.view.s;
  for (let k = M.nx + 1; k < M.np; k++) {
    const ddx = M.sx[k] - x, ddy = M.sy[k] - y;
    const d2 = ddx * ddx + ddy * ddy;
    if (d2 > rad * rad) continue;
    const w = 1 - Math.sqrt(d2) / rad;
    const ww = w * w;
    M.p[k * 3] += dx / s * 0.35 * ww;
    M.p[k * 3 + 1] += dy / s * 0.2 * ww;
    M.p[k * 3 + 2] -= strength * ww;
  }
}

// ============================================================
// render
// ============================================================
const SHADE_D = [], SHADE_L = [];
for (let i = 0; i <= 40; i++) { SHADE_D.push('rgba(26,12,2,' + (i / 40 * 0.6).toFixed(3) + ')'); SHADE_L.push('rgba(255,246,226,' + (i / 40 * 0.3).toFixed(3) + ')'); }

let bgShown = -1;
function render() {
  ctx.setTransform(CDPR, 0, 0, CDPR, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, W, H);
  shg.setTransform(shc.width / W, 0, 0, shc.height / H, 0, 0);
  shg.clearRect(0, 0, W, H);
  shg.fillStyle = '#28140a';
  if (shadeDirty) {
    sdg.setTransform(sdc.width / W, 0, 0, sdc.height / H, 0, 0);
    sdg.clearRect(0, 0, W, H);
    shadeDirty = false;
  }
  // background crossfade is done by the compositor
  const mix = Math.round(S.bgMix * 50) / 50;
  if (mix !== bgShown) {
    bgShown = mix;
    bg1.style.opacity = String(mix);
    bg0.style.visibility = mix >= 1 ? 'hidden' : 'visible';
  }
  if (S.loomA > 0.001 && !SKIP.loom) drawLoomScene();
  if (M.on && !SKIP.mesh) drawHanging();
  if (!SKIP.dust) drawDust();
  if (S.loomA > 0.001 && !SKIP.basket) drawBasket(S.loomA);
  drawFly();
  drawGlints();
  if (S.hintA > 0.01) drawHint();
  if (S.replayA > 0.01) drawReplay();
  if (S.phase === 'intro' && S.pt < 1) {
    ctx.fillStyle = 'rgba(18,10,4,' + (1 - easeOut(S.pt / 1)).toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);
  }
}

function drawLoomScene() {
  const la = S.loomA;
  const fy = fell();
  const clothVisible = !M.on;
  ctx.globalAlpha = la;
  // ---- soft shadows on the wall (low-res layer) ----
  const dx = L.shadowDX, dy = L.shadowDY;
  shg.globalAlpha = la;
  if (S.rows.length && clothVisible) shg.fillRect(L.warpL + dx, fy + dy, L.warpW, L.clothBot - fy);
  if (S.reedA > 0.01) {
    shg.globalAlpha = la * 0.9 * S.reedA * (S.phase === 'finish' ? 1 - sstep((S.pt - 0.1) / 0.6) : 1);
    shg.fillRect(L.innerL + dx, S.reedB - L.reedH + dy, L.innerW - dx, L.reedH * 0.85);
  }
  if (S.sh.alpha > 0.05) {
    shg.globalAlpha = la * S.sh.alpha;
    shg.beginPath(); shg.ellipse(S.sh.x + dx * 0.6, S.sh.y + dy * 0.6, L.shL * 0.47, L.shH * 0.5, 0, 0, TAU); shg.fill();
  }
  shg.globalAlpha = 1;
  ctx.globalAlpha = la;

  const warpA = la * (S.phase === 'finish' ? 1 - sstep(S.pt / 0.7) : 1);
  const topY = L.topBarY, botY = fy + 1;
  const frontPar = S.shed & 1, backPar = 1 - frontPar;
  ctx.globalAlpha = warpA;
  if (!SKIP.threads) drawThreads(backPar, topY, botY, true);
  ctx.globalAlpha = la;
  if (!SKIP.weft) drawWeft();
  if (!SKIP.shuttle) drawShuttle();
  ctx.globalAlpha = warpA;
  if (!SKIP.threads) drawThreads(frontPar, topY, botY, false);
  // threads below the cloth (between cloth and lower beam)
  ctx.globalAlpha = la;
  if (clothVisible) {
    if (!SKIP.threads) {
      for (let i = 0; i < L.N; i++) XS[i] = warpX(i);
      threadRects(XS, L.N, L.clothBot - 2, L.botBarY - L.clothBot + 2, true);
    }
    if (!SKIP.cloth) drawClothInLoom();
  }
  // reed and heddle
  ctx.globalAlpha = la * S.reedA * (S.phase === 'finish' ? 1 - sstep((S.pt - 0.1) / 0.6) : 1);
  const rd = A.reed;
  if (!SKIP.reed) blit(rd.c, L.innerL - rd.ext, S.reedB - L.reedH - rd.pad);
  ctx.globalAlpha = warpA;
  const hd = A.heddle;
  S.heddle += ((S.shed ? 1 : 0) - S.heddle) * 0.25;
  if (!SKIP.reed) blit(hd.c, L.innerL - hd.ext, L.heddleY - hd.pad - hd.rr + S.heddle * L.gap * 0.18);
  ctx.globalAlpha = la;
  // beams over the warp
  if (!SKIP.bars) {
    blit(A.topBar.c, L.innerL - 3, L.topBarY - L.barR - A.topBar.pad);
    blit(A.botBar.c, L.innerL - 3, L.botBarY - L.barR - A.botBar.pad);
  }
  ctx.globalAlpha = 1;
}

// 1:1 device-pixel blit of a sprite rendered at DPR (the fast path for canvas 2D)
function blit(c, x, y) {
  if (CDPR === DPR) ctx.drawImage(c, Math.round(x * CDPR) / CDPR, Math.round(y * CDPR) / CDPR, c.width / CDPR, c.height / CDPR);
  else ctx.drawImage(c, x, y, c.width / DPR, c.height / DPR);
}
const XS = new Float32Array(512);
function threadRects(xs, n, y0, len, back) {
  const t = L.thread;
  ctx.fillStyle = back ? 'rgba(60,40,22,0.6)' : 'rgba(80,60,40,0.5)';
  for (let k = 0; k < n; k++) ctx.fillRect(xs[k] - t * 0.3, y0, t * 1.3, len);
  ctx.fillStyle = back ? '#d6cebd' : '#f8f4ea';
  for (let k = 0; k < n; k++) ctx.fillRect(xs[k] - t * 0.5, y0, t, len);
  if (!back) {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let k = 0; k < n; k++) ctx.fillRect(xs[k] - t * 0.42, y0, t * 0.35, len);
  }
}
function drawThreads(par, y0, y1, back) {
  if (y1 <= y0) return;
  let p = null, n = 0;
  const ym = (y0 + y1) * 0.5;
  for (let i = par; i < L.N; i += 2) {
    const x = warpX(i);
    const d = vibA[i] * Math.sin(vibP[i]);
    if (d > 0.6 || d < -0.6) {
      if (!p) p = new Path2D();
      p.moveTo(x, y0); p.quadraticCurveTo(x + d * 2, ym, x, y1);
    } else XS[n++] = x + d * 0.7; // a tiny tremble is just a shift
  }
  // straight ends are plain rectangles (cheap); only clearly vibrating ends are curves
  threadRects(XS, n, y0, y1 - y0, back);
  if (!p) return;
  const t = L.thread;
  ctx.lineCap = 'butt';
  ctx.lineWidth = t * 1.3;
  ctx.strokeStyle = back ? 'rgba(60,40,22,0.6)' : 'rgba(80,60,40,0.5)';
  ctx.translate(t * 0.35, 0); ctx.stroke(p); ctx.translate(-t * 0.35, 0);
  ctx.lineWidth = t;
  ctx.strokeStyle = back ? '#d6cebd' : '#f8f4ea';
  ctx.stroke(p);
  if (!back) {
    ctx.lineWidth = t * 0.35; ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.translate(-t * 0.22, 0); ctx.stroke(p); ctx.translate(t * 0.22, 0);
  }
}

function yarnStroke(p, cc, w) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = w; ctx.strokeStyle = col(cc, 0.5); ctx.stroke(p);
  ctx.lineWidth = w * 0.72; ctx.strokeStyle = col(cc, 1); ctx.stroke(p);
  ctx.translate(0, -w * 0.16);
  ctx.lineWidth = w * 0.22; ctx.strokeStyle = col(cc, 1.32, 0.75); ctx.stroke(p);
  ctx.translate(0, w * 0.16);
}
function drawWeft() {
  const sh = S.sh;
  if (sh.alpha <= 0.02) return;
  const fy = fell();
  const w = L.rowH * 0.95;
  const prevY = S.rows.length ? fy + L.rowH * 0.5 : L.clothBot - L.rowH * 0.2;
  const p = new Path2D();
  if (!S.weft.on) {
    // tail of yarn from the selvedge to the resting shuttle
    const sx = sh.side < 0 ? L.warpL - L.gap * 0.15 : L.warpR + L.gap * 0.15;
    p.moveTo(sx, prevY);
    p.quadraticCurveTo(sx + sh.side * L.gap * 0.8, prevY - L.gap * 0.2, sh.x - sh.side * L.shL * 0.1, sh.y);
    yarnStroke(p, COLORS[S.shCol], w * 0.8);
    return;
  }
  const dir = -S.weft.side;
  const sx = S.weft.side < 0 ? L.warpL - L.gap * 0.15 : L.warpR + L.gap * 0.15;
  const farX = S.weft.side < 0 ? L.warpR + L.gap * 0.15 : L.warpL - L.gap * 0.15;
  const shedY = shY();
  let wy = shedY;
  let flat = 0;
  if (S.beat.on && !S.beat.hit) {
    wy = clamp(S.reedB + L.rowH * 0.5, shedY, fy - L.rowH * 0.5);
    flat = clamp((wy - shedY) / Math.max(1, (fy - L.rowH * 0.5) - shedY), 0, 1);
  }
  const endX = (dir > 0) ? Math.min(sh.x, farX) : Math.max(sh.x, farX);
  p.moveTo(sx, prevY);
  p.quadraticCurveTo(sx + dir * L.gap * 0.6, wy, sx + dir * L.gap * 1.6, wy);
  // gentle arcs ("bubbles") that the reed flattens
  const x1 = sx + dir * L.gap * 1.6;
  const span = (endX - x1) * dir;
  if (span > 0) {
    const segs = 18;
    const bub = L.gap * 0.45 * (1 - flat) * (S.sh.moving || S.sh.drag ? 0.4 : 1);
    for (let k = 1; k <= segs; k++) {
      const u = k / segs;
      const x = x1 + dir * span * u;
      p.lineTo(x, wy - bub * Math.abs(Math.sin(u * Math.PI * 2.5)));
    }
  }
  if ((dir > 0 && sh.x > farX) || (dir < 0 && sh.x < farX)) p.lineTo(sh.x - dir * L.shL * 0.08, sh.y);
  yarnStroke(p, COLORS[S.weft.c], w);
}
function drawShuttle() {
  const sh = S.sh;
  if (sh.alpha <= 0.02) return;
  const sp = A.shuttle[S.shCol];
  const a0 = ctx.globalAlpha;
  ctx.globalAlpha = a0 * sh.alpha;
  const moving = sh.moving || sh.drag;
  if (moving && S.phase === 'turn') {
    // motion trail
    const v = sh.x - sh.prevX;
    for (let k = 3; k >= 1; k--) {
      ctx.globalAlpha = a0 * sh.alpha * 0.12 * (4 - k) / 3;
      blit(sp.c, sh.x - v * k * 0.9 - sp.w / 2, sh.y - sp.pad - L.shH / 2);
    }
    ctx.globalAlpha = a0 * sh.alpha;
  }
  // glow while waiting for a touch
  if (S.hintA > 0.01) {
    const pulse = 0.5 + 0.5 * Math.sin(S.T * 5);
    ctx.save();
    ctx.globalAlpha = a0 * S.hintA * (0.25 + 0.25 * pulse);
    const rg = ctx.createRadialGradient(sh.x, sh.y, L.shH * 0.4, sh.x, sh.y, L.shL * 0.62);
    rg.addColorStop(0, 'rgba(255,244,210,1)'); rg.addColorStop(1, 'rgba(255,244,210,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.ellipse(sh.x, sh.y, L.shL * 0.62, L.shH * 2.2, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
  blit(sp.c, sh.x - sp.w / 2, sh.y - sp.pad - L.shH / 2);
  ctx.globalAlpha = a0;
}
function drawClothInLoom() {
  const n = S.rows.length;
  if (!n) return;
  const fy = fell();
  const h = n * L.rowH + L.rowH * 0.25;
  const sy = A.clothH - h;
  const k = A.cs;
  if (CDPR === A.cs) {
    // straight 1:1 copy of the woven rows (device-pixel aligned)
    const ch = A.cloth.height, syD = Math.max(0, Math.floor(sy * k));
    const X = Math.round(L.clothX0 * CDPR) / CDPR, Yt = (Math.round(L.clothBot * CDPR) - ch) / CDPR;
    ctx.drawImage(A.cloth, 0, syD, A.cloth.width, ch - syD, X, Yt + syD / CDPR, A.cloth.width / CDPR, (ch - syD) / CDPR);
  } else ctx.drawImage(A.cloth, 0, sy * k, L.clothW * k, h * k, L.clothX0, L.clothBot - h, L.clothW, h);
  // shadow cast by the reed on the newest rows
  const rs = clamp((fy - S.reedB) / (L.gap * 6), 0, 1);
  const sg = ctx.createLinearGradient(0, fy, 0, fy + L.gap * 3);
  sg.addColorStop(0, 'rgba(20,8,0,' + (0.25 * (1 - rs) + 0.05).toFixed(3) + ')'); sg.addColorStop(1, 'rgba(20,8,0,0)');
  ctx.fillStyle = sg; ctx.fillRect(L.warpL - L.gap, fy - 1, L.warpW + L.gap * 2, L.gap * 3);
}

function drawBasket(a) {
  ctx.globalAlpha = a;
  for (let i = 0; i < NBALL; i++) {
    const b = L.balls[i], sp = A.balls[i];
    let lift = 0;
    if (S.hop[i] > 0) lift = Math.sin(clamp(S.hop[i] / 0.45, 0, 1) * Math.PI) * L.br * 0.5;
    if (i === S.cur && (S.phase === 'hand' || S.phase === 'intro')) lift += L.br * 0.16;
    blit(sp.c, b.x - sp.w / 2, b.y - sp.w / 2 - lift);
  }
  const bk = A.basket;
  blit(bk.c, bk.x, bk.y);
  ctx.globalAlpha = 1;
}

function bez(x0, y0, cx, cy, x1, y1, t) {
  const u = 1 - t;
  return [u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1];
}
function drawFly() {
  if (!S.fly.length) return;
  for (const f of S.fly) {
    if (f.t <= 0) continue;
    const x1 = f.follow ? S.sh.x : f.x1, y1 = f.follow ? S.sh.y : f.y1;
    const cx = (f.x0 + x1) / 2, cy = Math.min(f.y0, y1) - Math.abs(x1 - f.x0) * 0.25 - H * 0.08;
    const head = easeOut(f.t / f.dur);
    const tail = easeIn((f.t - f.dur * 0.55) / (f.dur * 1.1));
    if (head <= tail) continue;
    const p = new Path2D();
    const segs = 22;
    for (let k = 0; k <= segs; k++) {
      const t = lerp(tail, head, k / segs);
      const q = bez(f.x0, f.y0, cx, cy, x1, y1, t);
      if (k === 0) p.moveTo(q[0], q[1]); else p.lineTo(q[0], q[1]);
    }
    ctx.globalAlpha = S.loomA;
    yarnStroke(p, COLORS[f.c], Math.max(2.5, L.rowH * 0.6 * f.w));
  }
  ctx.globalAlpha = 1;
}
function drawGlints() {
  if (!S.glints.length) return;
  ctx.globalCompositeOperation = 'lighter';
  for (const g of S.glints) {
    const a = Math.sin(clamp(g.t / 0.6, 0, 1) * Math.PI);
    const s = L.gap * 1.1 * g.s * (0.6 + a * 0.6);
    ctx.globalAlpha = a * 0.8;
    ctx.fillStyle = 'rgba(255,240,200,1)';
    ctx.beginPath(); ctx.ellipse(g.x, g.y, s, s * 0.12, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(g.x, g.y, s * 0.12, s * 0.8, 0, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// dust motes floating in the window light
const DUST = [];
for (let i = 0; i < 28; i++) DUST.push({ u: Math.random(), v: Math.random(), ph: Math.random() * TAU, s: 0.6 + Math.random() * 1.2, sp: 0.2 + Math.random() * 0.5 });
function drawDust() {
  const t = S.T;
  ctx.fillStyle = 'rgba(255,240,214,1)';
  for (const d of DUST) {
    const u = (d.u + t * 0.004 * d.sp) % 1, v = (d.v + t * 0.01 * d.sp + Math.sin(t * 0.3 + d.ph) * 0.02 + 1) % 1;
    const q = quadPt(L.sun, u, v);
    const tw = 0.5 + 0.5 * Math.sin(t * 1.3 * d.sp + d.ph);
    ctx.globalAlpha = 0.12 + 0.25 * tw;
    ctx.beginPath(); ctx.arc(q[0] + Math.sin(t * 0.5 + d.ph) * 8, q[1], d.s, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// a soft hand that shows "touch and slide"
function drawHandShape(x, y, s, a) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(s, s);
  const parts = (g) => {
    g.beginPath();
    roundRectPath(g, -7, 0, 14, 50, 7);
    roundRectPath(g, -10, 34, 46, 52, 16);
    g.moveTo(17, 40); g.arc(13, 42, 8.5, 0, TAU);
    g.moveTo(31, 46); g.arc(24, 46, 8, 0, TAU);
    g.moveTo(39, 52); g.arc(33, 53, 7, 0, TAU);
    g.ellipse(-12, 58, 7, 15, -0.55, 0, TAU);
  };
  ctx.globalAlpha = a * 0.6;
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(70,46,26,1)';
  parts(ctx); ctx.stroke();
  ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(255,250,242,1)';
  parts(ctx); ctx.fill();
  ctx.restore();
}
function roundRectPath(g, x, y, w, h, r) {
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r);
  g.lineTo(x + w, y + h - r); g.arcTo(x + w, y + h, x + w - r, y + h, r);
  g.lineTo(x + r, y + h); g.arcTo(x, y + h, x, y + h - r, r);
  g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r);
  g.closePath();
}
function drawHint() {
  const sh = S.sh;
  const cyc = 1.8;
  const t = (S.T % cyc) / cyc;
  const dir = -sh.side;
  const dist = Math.min(L.warpW * 0.5, 320);
  const x = sh.x + dir * dist * easeIO(clamp((t - 0.15) / 0.6, 0, 1));
  const y = sh.y + L.shH * 0.2;
  const a = S.hintA * (t < 0.12 ? t / 0.12 : t > 0.82 ? Math.max(0, 1 - (t - 0.82) / 0.15) : 1);
  const press = t > 0.1 && t < 0.8;
  if (press) {
    ctx.globalAlpha = a * 0.5;
    ctx.fillStyle = 'rgba(255,250,235,1)';
    ctx.beginPath(); ctx.arc(x, y, L.br * 0.35, 0, TAU); ctx.fill();
    ctx.globalAlpha = a * 0.35;
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,250,235,1)';
    ctx.beginPath(); ctx.arc(x, y, L.br * (0.45 + 0.25 * ((S.T * 2) % 1)), 0, TAU); ctx.stroke();
  }
  drawHandShape(x, y + (press ? 0 : -6), clamp(L.br / 40, 0.6, 1.3), a * 0.92);
  ctx.globalAlpha = 1;
}

// ---------- hanging cloth ----------
function drawHanging() {
  projectMesh();
  const nx = M.nx, ny = M.ny, row = nx + 1;
  const alpha = S.phase === 'reset' ? 1 - sstep(S.pt / 0.8) : 1;
  const v = M.view;
  // soft shadow on the wall (low-res layer)
  const g = shg;
  const sdx = M.cw * v.s * 0.03 + 6, sdy = M.ch * v.s * 0.025 + 8;
  g.globalAlpha = alpha * S.bgMix;
  g.beginPath();
  for (let i = 0; i <= nx; i++) { const k = i; i === 0 ? g.moveTo(M.sx[k] + sdx, M.sy[k] + sdy) : g.lineTo(M.sx[k] + sdx, M.sy[k] + sdy); }
  for (let j = 1; j <= ny; j++) { const k = j * row + nx; g.lineTo(M.sx[k] + sdx, M.sy[k] + sdy); }
  for (let i = nx - 1; i >= 0; i--) { const k = ny * row + i; g.lineTo(M.sx[k] + sdx, M.sy[k] + sdy); }
  for (let j = ny - 1; j >= 1; j--) { const k = j * row; g.lineTo(M.sx[k] + sdx, M.sy[k] + sdy); }
  g.closePath(); g.fill();
  g.globalAlpha = 1;
  ctx.globalAlpha = alpha;
  // rope and nail
  const rodY = M.sy[0];
  const rx0 = M.sx[0] - M.rodExt * v.s, rx1 = M.sx[nx] + M.rodExt * v.s;
  if (M.ropeA > 0.01) {
    const nailX = (rx0 + rx1) / 2, nailY = rodY - (rx1 - rx0) * 0.12;
    ctx.globalAlpha = alpha * M.ropeA;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(rx0 + M.rodExt * v.s * 0.5, rodY); ctx.lineTo(nailX, nailY); ctx.lineTo(rx1 - M.rodExt * v.s * 0.5, rodY);
    ctx.lineWidth = Math.max(2, 2.6 * v.s); ctx.strokeStyle = '#6e5234'; ctx.stroke();
    ctx.setLineDash([3, 4]); ctx.lineWidth = Math.max(1, 1.2 * v.s); ctx.strokeStyle = 'rgba(214,186,140,0.8)'; ctx.stroke();
    ctx.setLineDash([]);
    const ng = ctx.createRadialGradient(nailX - 2, nailY - 2, 1, nailX, nailY, 7);
    ng.addColorStop(0, '#e8e8e8'); ng.addColorStop(1, '#5a5a5a');
    ctx.fillStyle = ng; ctx.beginPath(); ctx.arc(nailX, nailY, 5.5, 0, TAU); ctx.fill();
    ctx.globalAlpha = alpha;
  }
  // textured quads
  if (SKIP.quads) { drawFringe(alpha); return; }
  const tex = M.tex, cs = M.cs;
  const sw = M.cw / nx, shh = M.ch / ny;
  const SX = M.sx, SY = M.sy;
  const ov = 1.015;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      let exx = ((SX[b] - SX[a]) + (SX[d] - SX[c])) * 0.5 * ov;
      let exy = ((SY[b] - SY[a]) + (SY[d] - SY[c])) * 0.5 * ov;
      let eyx = ((SX[c] - SX[a]) + (SX[d] - SX[b])) * 0.5 * ov;
      let eyy = ((SY[c] - SY[a]) + (SY[d] - SY[b])) * 0.5 * ov;
      const mx = (SX[a] + SX[b] + SX[c] + SX[d]) * 0.25, my = (SY[a] + SY[b] + SY[c] + SY[d]) * 0.25;
      const ox = mx - (exx + eyx) * 0.5, oy = my - (exy + eyy) * 0.5;
      ctx.setTransform(CDPR * exx, CDPR * exy, CDPR * eyx, CDPR * eyy, CDPR * ox, CDPR * oy);
      const tl = M.tiles[j * nx + i];
      ctx.drawImage(tl.c, tl.ox, tl.oy, tl.w, tl.h);
    }
  }
  ctx.setTransform(CDPR, 0, 0, CDPR, 0, 0);
  // folds: light / shade per cell on the soft layer (exact quads, no seams after smoothing)
  if (!SKIP.shade) {
    sdg.globalAlpha = alpha;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const sh = M.shade[j * nx + i];
        if (sh > -0.02 && sh < 0.02) continue;
        sdg.fillStyle = sh < 0 ? SHADE_D[Math.min(40, (-sh * 1.5 * 40) | 0)] : SHADE_L[Math.min(40, (sh * 1.7 * 40) | 0)];
        const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
        sdg.beginPath();
        sdg.moveTo(SX[a], SY[a]); sdg.lineTo(SX[b], SY[b]); sdg.lineTo(SX[d], SY[d]); sdg.lineTo(SX[c], SY[c]);
        sdg.closePath(); sdg.fill();
      }
    }
    sdg.globalAlpha = 1;
    shadeDirty = true;
  }
  // fringe with tassels at the bottom
  drawFringe(alpha);
  // rod
  const rd = M.rod;
  ctx.globalAlpha = alpha;
  ctx.drawImage(rd.c, rx0, rodY - M.rodR * v.s - rd.pad * v.s, rx1 - rx0, rd.h * v.s);
  ctx.globalAlpha = 1;
}
function meshPt(u, j) { // screen point along row j at u (0..1)
  const nx = M.nx, row = nx + 1;
  const f = clamp(u, 0, 1) * nx;
  const i0 = Math.min(nx - 1, Math.floor(f)), t = f - i0;
  const a = j * row + i0, b = a + 1;
  return [lerp(M.sx[a], M.sx[b], t), lerp(M.sy[a], M.sy[b], t)];
}
function drawFringe(alpha) {
  const ny = M.ny, v = M.view;
  const len = M.fr * v.s;
  const p = new Path2D();
  const knots = [];
  const grp = 4;
  for (let g0 = 0; g0 < L.N; g0 += grp) {
    const pts = [];
    let kx = 0, ky = 0, dxs = 0, dys = 0;
    for (let i = g0; i < Math.min(L.N, g0 + grp); i++) {
      const u = (warpX(i) - L.clothX0) / M.cw;
      const b = meshPt(u, ny), a = meshPt(u, ny - 1);
      let dx = b[0] - a[0], dy = b[1] - a[1];
      const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
      pts.push(b); kx += b[0]; ky += b[1]; dxs += dx; dys += dy;
    }
    const n = pts.length;
    kx /= n; ky /= n; dxs /= n; dys /= n;
    const knx = kx + dxs * len * 0.28, kny = ky + dys * len * 0.28;
    knots.push([knx, kny]);
    const sway = Math.sin(S.T * 1.3 + g0 * 0.3) * len * 0.06;
    for (let k = 0; k < n; k++) {
      p.moveTo(pts[k][0], pts[k][1]); p.lineTo(knx, kny);
      const spread = (k - (n - 1) / 2) * L.gap * 0.35 * v.s;
      p.moveTo(knx, kny);
      p.quadraticCurveTo(knx + dxs * len * 0.4 + spread * 0.5, kny + dys * len * 0.4, knx + dxs * len * 0.72 + spread + sway, kny + dys * len * 0.72);
    }
  }
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1, L.thread * v.s * 1.1); ctx.strokeStyle = 'rgba(120,100,70,0.6)';
  ctx.translate(0.6, 0.6); ctx.stroke(p); ctx.translate(-0.6, -0.6);
  ctx.lineWidth = Math.max(0.8, L.thread * v.s * 0.85); ctx.strokeStyle = '#f3ecdc'; ctx.stroke(p);
  ctx.fillStyle = '#e9dfca';
  for (const k of knots) { ctx.beginPath(); ctx.arc(k[0], k[1], L.gap * 0.32 * v.s, 0, TAU); ctx.fill(); }
  ctx.globalAlpha = 1;
}
function replayPos() { return { x: W - Math.max(60, L.br * 1.6), y: H - Math.max(60, L.br * 1.6), r: Math.max(34, L.br * 0.95) }; }
function drawReplay() {
  const b = replayPos();
  const pulse = 1 + Math.sin(S.T * 3) * 0.05;
  const r = b.r * pulse;
  ctx.save();
  ctx.globalAlpha = S.replayA;
  ctx.translate(b.x, b.y);
  ctx.fillStyle = 'rgba(30,14,4,0.35)';
  ctx.beginPath(); ctx.arc(3, 5, r, 0, TAU); ctx.fill();
  const gr = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  gr.addColorStop(0, col(WOOD_L, 1.3)); gr.addColorStop(1, col(WOOD, 0.85));
  ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
  // a tiny loom: frame, white warp and two stripes
  const fw = r * 1.0, fh = r * 1.05;
  ctx.fillStyle = col(WOOD_D, 0.9);
  ctx.fillRect(-fw / 2, -fh / 2, fw * 0.12, fh); ctx.fillRect(fw / 2 - fw * 0.12, -fh / 2, fw * 0.12, fh);
  ctx.fillRect(-fw / 2, -fh / 2, fw, fh * 0.1); ctx.fillRect(-fw / 2, fh / 2 - fh * 0.1, fw, fh * 0.1);
  ctx.fillStyle = '#f6f1e6';
  for (let i = 0; i < 6; i++) ctx.fillRect(-fw * 0.32 + i * fw * 0.128, -fh * 0.4, Math.max(1, r * 0.04), fh * 0.8);
  ctx.fillStyle = col(YARN[0]); ctx.fillRect(-fw * 0.36, fh * 0.18, fw * 0.72, fh * 0.1);
  ctx.fillStyle = col(YARN[4]); ctx.fillRect(-fw * 0.36, fh * 0.28, fw * 0.72, fh * 0.1);
  ctx.restore();
}

// ============================================================
// input
// ============================================================
function ballAt(x, y) {
  if (y < L.ballY - L.br * 1.6) return -1;
  let best = -1, bd = 1e9;
  for (let i = 0; i < NBALL; i++) {
    const b = L.balls[i];
    const d = Math.hypot(b.x - x, (b.y - y) * 0.8);
    if (d < bd) { bd = d; best = i; }
  }
  return bd < L.br * 1.5 ? best : -1;
}
function strum(x0, y0, x1, y1) {
  if (S.phase !== 'hand' && S.phase !== 'turn' && S.phase !== 'intro') return;
  const fy = fell();
  const ym = (y0 + y1) / 2;
  if (ym < L.topBarY || ym > fy) return;
  const a = Math.min(x0, x1), b = Math.max(x0, x1);
  const i0 = Math.max(0, Math.ceil((a - L.warpL) / L.gap - 0.5)), i1 = Math.min(L.N - 1, Math.floor((b - L.warpL) / L.gap - 0.5));
  for (let i = i0; i <= i1; i++) {
    vibA[i] = Math.max(vibA[i], 3.2);
    sPluck(penta(4 + Math.round(i / L.N * 9)), (warpX(i) / W - 0.5) * 1.4);
  }
}
function onDown(e) {
  e.preventDefault();
  audioInit();
  const x = e.clientX, y = e.clientY;
  S.ptr[e.pointerId] = { x, y, x0: x, y0: y, t: S.T };
  S.lastInput = S.T;
  if (S.phase === 'intro') startHand();
  if (S.phase === 'hand') {
    const bi = ballAt(x, y);
    if (bi >= 0) { if (bi !== S.cur || S.run > 0) changeColor(bi, true); else S.hop[bi] = 0.001; return; }
    const sh = S.sh;
    const near = Math.abs(x - sh.x) < L.shL * 0.65 && Math.abs(y - sh.y) < Math.max(L.br * 1.2, L.shH * 3);
    if (near && !busy()) { grabShuttle(e.pointerId, x); return; }
    if (!busy()) startPass(0.62);
    else if (S.queue < 2) S.queue++;
  } else if (S.phase === 'turn') {
    const bi = ballAt(x, y);
    if (bi >= 0) { S.override = { c: bi, n: 4 }; S.hop[bi] = 0.001; sNote(penta(bi + 5), 0.08, 1.0, x / W - 0.5); return; }
    S.boost = 1.2;
    for (let k = 0; k < 3; k++) S.glints.push({ x: x + (R() - 0.5) * 40, y: y + (R() - 0.5) * 40, t: R() * 0.2, s: 0.8 + R() * 0.6 });
    sNote(penta(5 + ((R() * 8) | 0)), 0.05, 0.8, x / W - 0.5);
  } else if (S.phase === 'after') {
    if (S.replayA > 0.6) {
      const b = replayPos();
      if (Math.hypot(x - b.x, y - b.y) < b.r * 1.5) { startReset(); return; }
    }
    pushCloth(x, y, 0, 0, 70);
    sFwah(0.1);
    if (AU.ctx) sNote(penta(7 + ((R() * 6) | 0)), 0.04, 1.6, x / W - 0.5);
  }
}
function onMove(e) {
  const p = S.ptr[e.pointerId];
  if (!p) return;
  e.preventDefault();
  const x = e.clientX, y = e.clientY;
  const sh = S.sh;
  if (sh.drag && sh.dragId === e.pointerId) {
    const lo = Math.min(sh.from, sh.to), hi = Math.max(sh.from, sh.to);
    sh.target = clamp(x + sh.grabDX, lo, hi);
  } else strum(p.x, p.y, x, y);
  if (S.phase === 'after') {
    const dx = x - p.x, dy = y - p.y;
    pushCloth(x, y, dx, dy, Math.min(40, Math.hypot(dx, dy) * 0.8));
  }
  p.x = x; p.y = y;
}
function onUp(e) {
  audioInit();
  const p = S.ptr[e.pointerId];
  delete S.ptr[e.pointerId];
  if (S.sh.drag && S.sh.dragId === e.pointerId) releaseDrag();
  if (!p) return;
}
cv.addEventListener('pointerdown', onDown, { passive: false });
window.addEventListener('pointermove', onMove, { passive: false });
window.addEventListener('pointerup', onUp);
window.addEventListener('pointercancel', onUp);
window.addEventListener('touchend', () => audioInit(), { passive: true });
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => {
  if (!AU.ctx) return;
  if (document.hidden) AU.ctx.suspend(); else AU.ctx.resume();
});

// ============================================================
// resize / quality
// ============================================================
let resizeTimer = 0;
function relayout() {
  computeLayout();
  setRowH();
  buildAssets();
  const sh = S.sh;
  sh.x = sh.side < 0 ? L.restL : L.restR; sh.y = shY(); sh.moving = false; sh.drag = false;
  if (S.weft.on && !S.beat.on) S.weft.on = false;
  S.reedB = fell() - L.reedGap;
  if (M.on) {
    computeView1();
    M.rod = makeRod(M.cw + M.rodExt * 2, M.rodR, DPR * M.view1.s);
    M.tex = A.clothHi; M.cs = A.csHi;
    buildTiles();
    if (S.phase === 'after') { M.view.s = M.view1.s; M.view.cx = M.view1.cx; M.view.cy = M.view1.cy; }
  }
}
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if ((window.innerWidth | 0) === W && (window.innerHeight | 0) === H) return;
    // keep the cloth in cloth-units: rows stay, geometry is rebuilt
    const keepMesh = M.on;
    const oldCw = M.cw;
    relayout();
    if (keepMesh && Math.abs(L.clothW - oldCw) > 0.5) {
      // geometry changed a lot: rebuild the mesh at rest
      buildMesh();
      M.view.s = M.view1.s; M.view.cx = M.view1.cx; M.view.cy = M.view1.cy;
    }
  }, 160);
});
function perfTick(raw) {
  perf.frames++;
  if (raw > perf.worst && perf.frames > 30) perf.worst = raw;
  perf.acc += raw; perf.n++;
  if (perf.acc >= 2) {
    perf.avg = perf.acc / perf.n;
    perf.acc = 0; perf.n = 0;
    if (!LOCKQ && !document.hidden && perf.avg > 1 / 40 && qScale > 0.62 && (window.devicePixelRatio || 1) > 1.2) {
      perf.slow++;
      if (perf.slow >= 2) { perf.slow = 0; qScale = qScale > 0.8 ? 0.75 : 0.62; relayout(); }
    } else perf.slow = 0;
  }
}

// ============================================================
// main loop
// ============================================================
let last = performance.now();
function frame(now) {
  const raw = Math.max(0, (now - last) / 1000);
  last = now;
  perfTick(raw);
  const dt = Math.min(raw, 0.05) * SPEED;
  const t0 = performance.now();
  update(dt);
  render();
  const js = performance.now() - t0;
  perf.js = perf.js === undefined ? js : perf.js * 0.95 + js * 0.05;
  if (js > (perf.jsMax || 0) && perf.frames > 30) perf.jsMax = js;
  requestAnimationFrame(frame);
}
computeLayout();
S.T = 0;
S.maxRows = 40; // placeholder until reset (needed by clothScale)
setRowH();
resetGame();
buildAssets();
requestAnimationFrame(frame);

// test / debug hook
window.__f69 = {
  S, L, M, A, perf, replayPos,
  get q() { return qScale; },
  // synchronous raster benchmark of the dynamic layer (forces a flush every frame)
  bench(n, noUpdate) {
    n = n || 30;
    for (let i = 0; i < 5; i++) { render(); ctx.getImageData(0, 0, 1, 1); }
    const t0 = performance.now();
    for (let i = 0; i < n; i++) { if (!noUpdate) update(1 / 60); render(); ctx.getImageData(0, 0, 1, 1); }
    return (performance.now() - t0) / n;
  },
  skip: SKIP,
  get dpr() { return DPR; },
};
})();
