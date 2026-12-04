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
// yarn codes: 0..8 plain colours, 99 = 段染め (rainbow-dyed), 100+a*10+b = 杢糸 (two colours twisted), -1 = skipped row
const C_GAP = -1, C_RAIN = 99;
const CAP = 6; // picks on a full bobbin
const isMix = (c) => c >= 100;
const mixOf = (c) => [((c - 100) / 10) | 0, (c - 100) % 10];
const mixCode = (a, b) => 100 + a * 10 + b;
function baseCol(c) { return c >= 100 ? mixOf(c)[0] : c === C_RAIN ? 4 : c < 0 ? 7 : c; }
function yarnCols(c) { return c >= 100 ? mixOf(c) : c === C_RAIN ? [0, 1, 2, 3, 4, 5, 6] : [c]; }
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
// the swatch board (見本帳): a small canvas of its own between the background and the shadows
const bkc = document.createElement('canvas');
bkc.style.position = 'fixed';
document.body.insertBefore(bkc, shc);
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
  L.book = bookLayout();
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

// yarn wound on the pirn (drawn separately so it can grow thin as the bobbin empties)
function makeBob(code) {
  const Ls = L.shL, Hs = L.shH;
  const bw = Ls * 0.35, bh = Hs * 0.46;
  const [c, g] = mkS(bw, bh, DPR);
  const cols = yarnCols(code);
  roundRect(g, 0, 0, bw, bh, bh * 0.45);
  g.save(); g.clip();
  if (cols.length === 1) { g.fillStyle = col(COLORS[cols[0]]); g.fillRect(0, 0, bw, bh); }
  else if (cols.length === 2) { // barber-pole twist of two colours
    g.fillStyle = col(COLORS[cols[0]]); g.fillRect(0, 0, bw, bh);
    g.fillStyle = col(COLORS[cols[1]]);
    for (let x = -bh; x < bw + bh; x += bh * 0.7) {
      g.beginPath(); g.moveTo(x, bh); g.lineTo(x + bh * 0.35, bh); g.lineTo(x + bh * 0.85, 0); g.lineTo(x + bh * 0.5, 0); g.closePath(); g.fill();
    }
  } else { // rainbow-dyed bands
    for (let k = 0; k < cols.length; k++) { g.fillStyle = col(COLORS[cols[k]]); g.fillRect(bw * k / cols.length, 0, bw / cols.length + 0.5, bh); }
  }
  const gr = g.createLinearGradient(0, 0, 0, bh);
  gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.05)'); gr.addColorStop(1, 'rgba(0,0,0,0.5)');
  g.fillStyle = gr; g.fillRect(0, 0, bw, bh);
  g.lineWidth = Math.max(0.5, Hs * 0.05);
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  for (let x = -Hs; x < bw + Hs; x += Hs * 0.13) { g.beginPath(); g.moveTo(x, bh); g.lineTo(x + Hs * 0.35, 0); g.stroke(); }
  g.restore();
  return { c, w: bw, h: bh };
}
function getBob(code) {
  if (!A.bob) A.bob = {};
  if (!A.bob[code]) A.bob[code] = makeBob(code);
  return A.bob[code];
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
  g.fillStyle = 'rgba(255,240,200,0.4)'; g.fillRect(sx0 + Ls * 0.01, (sy0 + sy1) / 2 - Hs * 0.06, sx1 - sx0 - Ls * 0.02, Hs * 0.03);
  void bx0; void bx1; void by0; void by1; void cc;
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
  A.shBase = makeShuttle(null);
  A.bob = {};
  A.topBar = makeBar(L.innerW + 6, L.barR, 141);
  A.botBar = makeBar(L.innerW + 6, L.barR, 142);
  A.reed = makeReed();
  A.heddle = makeHeddle();
  A.balls = YARN.map((c, i) => makeBall(c, L.br, 600 + i * 13));
  A.basket = makeBasketFront();
  A.iconR = Math.max(L.book.r, clamp(L.br * 0.95, 22, 44));
  A.icons = {}; A.boardDirty = true;
  buildCloth();
}
function clothUp() {
  // the hanging cloth is enlarged in the afterglow; keep a sharper copy of the weave for it
  const ch = S.maxRows * L.rowH;
  const s1 = Math.min(W * 0.84 / L.clothW, H * 0.78 / (ch + L.gap * 6.5));
  return clamp(s1, 1, 1.6);
}
function makeBeads(sc) {
  // one pip = the weft wrapping over ONE warp end, two picks tall (weft-faced plain weave).
  // Because neighbouring ends show alternate picks, the order of colours makes the pattern
  // (one-and-one gives vertical lines, two-and-two gives little checks ...)
  return COLORS.map((c, ci) => {
    const arr = [];
    for (let v = 0; v < 4; v++) arr.push(makeBead(c, L.gap * 1.02, L.rowH * 1.52, 1000 + ci * 17 + v * 3, sc));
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
  cc = mkS(L.clothW, L.rowH * 3.2, A.cs); A.tmp = { c: cc[0], g: cc[1] };
  A.csHi = DPR * clothUp();
  cc = mkS(L.clothW, A.clothH, A.csHi);
  A.clothHi = cc[0]; A.clothHiG = cc[1];
  A.beadsHi = makeBeads(A.csHi);
  cc = mkS(L.clothW, L.rowH * 3.2, A.csHi); A.tmpHi = { c: cc[0], g: cc[1] };
  for (let r = 0; r < S.rows.length; r++) drawRowToCloth(r);
}
function redrawCloth() {
  A.clothG.clearRect(0, 0, L.clothW, A.clothH);
  A.clothHiG.clearRect(0, 0, L.clothW, A.clothH);
  for (let r = 0; r < S.rows.length; r++) drawRowToCloth(r);
}
function drawRowToCloth(r) {
  drawRow(A.clothG, A.beads, A.tmp, r);
  drawRow(A.clothHiG, A.beadsHi, A.tmpHi, r);
}
function pipCol(c, i, rr, off) {
  if (c < C_RAIN) return c;
  if (c === C_RAIN) return (((i + off) / 5) | 0) % NBALL; // 段染め: the colour changes along the yarn
  const m = mixOf(c);
  return rr() < 0.5 ? m[0] : m[1];                         // 杢糸: two colours twisted together
}
function drawRow(g, beads, tmp, r) {
  const row = S.rows[r];
  const rh = L.rowH, gp = L.gap;
  const yc = A.clothH - (r + 0.5) * rh;
  const wl = L.warpL - L.clothX0;
  if (row.gap) {
    // a skipped pick: only the bare warp, the wall shows through between the ends
    g.save(); g.globalCompositeOperation = 'destination-over';
    g.fillStyle = '#ebe5d6';
    for (let i = 0; i < L.N; i++) g.fillRect(wl + gp * (i + 0.5) - L.thread * 0.5, yc - rh * 0.6, L.thread, rh * 1.2);
    g.restore();
    return;
  }
  const rr = rng(row.seed);
  const i0 = row.span ? row.span[0] : 0, i1 = row.span ? row.span[1] : L.N - 1;
  const q = row.q === undefined ? 1 : row.q;
  const loose = q === 0;
  // loose rows are wavy and slide sideways (模様がずれる); tight rows are straight and plump
  const shift = loose ? (rr() < 0.5 ? -1 : 1) * gp * (0.25 + rr() * 0.25) : 0;
  const wph = rr() * TAU;
  const wamp = loose ? rh * (0.3 + rr() * 0.15) : q === 2 ? rh * 0.015 : rh * (0.04 + rr() * 0.06);
  const wfreq = (loose ? 2.5 + rr() * 2 : 1 + rr() * 2) * TAU / L.warpW;
  const sc = loose ? 0.8 : q === 2 ? 1.05 : 1;
  const off = (rr() * 35) | 0;
  const tg = tmp.g, th = rh * 3.2, ly = th / 2;
  tg.clearRect(0, 0, L.clothW, th);
  for (let i = row.par; i < L.N; i += 2) {
    if (i < i0 || i > i1) continue;
    const ci = pipCol(row.c, i, rr, off);
    const t = beads[ci][(rr() * 4) | 0];
    const jx = (rr() - 0.5) * gp * 0.06, jy = (rr() - 0.5) * rh * 0.06;
    if (row.holes && row.holes.indexOf(i) >= 0) continue; // the broken end: no pip here
    const x = wl + gp * (i + 0.5) + shift + jx;
    const yo = Math.sin(x * wfreq + wph) * wamp + jy;
    tg.drawImage(t.c, x - t.w * sc / 2, ly - t.h * sc / 2 + yo, t.w * sc, t.h * sc);
  }
  // the weft turning round the outermost end (selvedge)
  const edge = row.par === 0 ? (i1 === L.N - 1 ? L.N - 1 : -1) : (i0 === 0 ? 0 : -1);
  if (edge >= 0) {
    const ci = pipCol(row.c, edge, rr, off), t = beads[ci][0];
    const ex = wl + gp * (edge + 0.5) + (edge === 0 ? -gp * 0.22 : gp * 0.22) + shift;
    tg.drawImage(t.c, ex - t.w * 0.32, ly - t.h * 0.3, t.w * 0.64, t.h * 0.6);
  }
  // window light from the left, baked into this row's pips only
  const lg = tg.createLinearGradient(wl, 0, wl + L.warpW, 0);
  lg.addColorStop(0, 'rgba(255,236,200,0.1)'); lg.addColorStop(0.5, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(20,8,0,0.16)');
  tg.save(); tg.globalCompositeOperation = 'source-atop';
  tg.fillStyle = lg; tg.fillRect(0, 0, L.clothW, th);
  if (q === 2) { // a soft sheen on well-beaten rows
    tg.fillStyle = 'rgba(255,248,230,0.1)'; tg.fillRect(0, 0, L.clothW, th);
  }
  tg.restore();
  g.drawImage(tmp.c, 0, yc - ly, L.clothW, th);
  // the dark of the weft between pips, put behind what is already there
  g.save(); g.globalCompositeOperation = 'destination-over';
  const bx0 = wl + gp * i0 - (i0 === 0 ? gp * 0.3 : 0), bx1 = wl + gp * (i1 + 1) + (i1 === L.N - 1 ? gp * 0.3 : 0);
  g.fillStyle = col(COLORS[baseCol(row.c)], loose ? 0.32 : 0.42);
  if (loose) { // loose rows let the warp show through
    g.fillStyle = '#ddd5c4';
    for (let i = i0; i <= i1; i++) g.fillRect(wl + gp * (i + 0.5) - L.thread * 0.5, yc - rh * 0.5, L.thread, rh);
    g.fillStyle = col(COLORS[baseCol(row.c)], 0.3, 0.55);
  }
  g.fillRect(bx0 + shift, yc - rh * 0.5, bx1 - bx0, rh);
  g.restore();
  // knots tied on a broken end show as a little bump
  if (S.knots) for (const k of S.knots) {
    if (k.row !== r) continue;
    const kx = wl + gp * (k.i + 0.5);
    g.fillStyle = 'rgba(60,40,20,0.35)'; g.beginPath(); g.ellipse(kx + 0.6, yc + 0.8, gp * 0.36, rh * 0.36, 0, 0, TAU); g.fill();
    g.fillStyle = '#f4eee0'; g.beginPath(); g.ellipse(kx, yc, gp * 0.32, rh * 0.32, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc(kx - gp * 0.1, yc - rh * 0.1, gp * 0.1, 0, TAU); g.fill();
  }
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

// gentle sounds for mishaps and repairs (never harsh)
function tone(type, f0, f1, vol, dur, delay, pan) {
  if (!auOK()) return;
  const a = AU.ctx, t = a.currentTime + (delay || 0);
  const o = a.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.012, dur * 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(pan ? panNode(pan) : AU.master); o.start(t); o.stop(t + dur + 0.03);
}
function sBoing(vol) { // ぽよよん — yarn tangles
  if (!auOK()) return;
  const a = AU.ctx, t = a.currentTime;
  const o = a.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(520, t); o.frequency.exponentialRampToValueAtTime(240, t + 0.55);
  const lfo = a.createOscillator(); lfo.frequency.value = 11;
  const lg = a.createGain(); lg.gain.value = 26; lfo.connect(lg); lg.connect(o.frequency);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.14, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
  o.connect(g); g.connect(AU.master); o.start(t); lfo.start(t); o.stop(t + 0.65); lfo.stop(t + 0.65);
}
function sSnap() { // ぷちっ — a warp end breaks (soft)
  tone('triangle', 900, 420, 0.12, 0.09);
  tone('sine', 300, 180, 0.08, 0.18, 0.02);
}
function sKyu() { tone('sine', 640, 1300, 0.08, 0.14); tone('sine', 1300, 1500, 0.05, 0.08, 0.13); } // きゅっ
function sClick() { tone('triangle', 1800, 1500, 0.1, 0.03); tone('triangle', 1200, 1000, 0.09, 0.04, 0.06); } // カチッ
function sBump() { tone('triangle', 420, 300, 0.16, 0.08); tone('sine', 200, 150, 0.12, 0.12); } // コツン
function sRoll() { // ころん
  tone('triangle', 520, 440, 0.1, 0.07, 0.0);
  tone('triangle', 440, 380, 0.08, 0.07, 0.14);
  tone('triangle', 380, 330, 0.06, 0.07, 0.25);
}
function sSuka() { // すかっ — an empty shuttle
  if (!auOK()) return;
  const a = AU.ctx, t = a.currentTime;
  const n = a.createBufferSource(); n.buffer = AU.noise;
  const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2; bp.frequency.setValueAtTime(2400, t); bp.frequency.linearRampToValueAtTime(3600, t + 0.3);
  const g = a.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  n.connect(bp); bp.connect(g); g.connect(AU.master); n.start(t, Math.random()); n.stop(t + 0.4);
  tone('sine', 880, 660, 0.04, 0.3, 0.1);
}
function sUnweave() { // しゅるしゅる — the pick is pulled back out
  sWhoosh(0.45, 1, 0.08);
  [9, 7, 5, 4].forEach((k, i) => sNote(penta(k), 0.04, 0.4, 0, i * 0.06));
}
function sTada(big) {
  const ks = big ? [5, 7, 9, 10, 12, 14] : [7, 9, 12];
  ks.forEach((k, i) => sNote(penta(k), big ? 0.07 : 0.05, 1.1, (i / ks.length - 0.5) * 0.8, i * 0.075));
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
    ease: 0, drag: false, dragId: -1, grabDX: 0, target: L.restL, prevX: L.restL, returning: false, alpha: 1,
    pmax: 0, dragT: 0, vel: 0, ang: 0, bump: 0 };
  S.beat = { on: false, t: 0, down: 0.16, hold: 0.05, up: 0.28, hit: false, from: 0, to: 0, manual: false };
  S.weft = { on: false, c: 0, side: -1, hurried: false, careful: false, steady: false, half: null, halfX: 0, empty: false };
  S.cur = (R() * NBALL) | 0; S.shCol = S.cur;
  S.yarn = CAP; S.yarnVis = CAP; S.emptyN = 0;
  S.queue = 0; S.queueTangle = false; S.lastInput = S.T; S.handPicks = 0;
  S.handTarget = clamp(Math.round(S.maxRows * 0.42), 12, 22);
  S.reedB = fell() - L.reedGap; S.reedA = 1; S.reedBonk = 0;
  S.heddle = 0; S.heddleKick = 0;
  S.plan = []; S.planPos = 0; S.override = null; S.turnK = 0; S.boost = 0; S.turnWait = 0; S.tangleNext = false;
  S.fly = []; S.glints = []; S.bits = []; S.pops = []; S.lastPop = {};
  S.hop = new Float32Array(NBALL);
  S.hintA = 0; S.hintTap = null; S.light = 0;
  S.loomA = 1; S.bgMix = 0; S.replayA = 0; S.afterT = 0;
  S.ptr = {};
  // rhythm / quality
  S.lastPassT = -10; S.lastCommitT = -10; S.lastInterval = 0; S.tapLog = []; S.tightRun = 0;
  S.overBeat = 0; S.lastReedT = -10;
  // mishaps
  S.tangle = null; S.tangleAt = -1; S.broken = null; S.knots = []; S.reedOff = null; S.drop = null;
  S.strain = new Float32Array(L.N);
  // what happened on this cloth
  S.res = {}; S.lastBall = null; S.frenzy = []; S.turnNextQ = -1; S.slackVis = 0;
  S.ending = null; S.endMods = {};
  M.on = false;
}

// ---------- weaving mechanics ----------
function shY() { return fell() - L.shOff; }
function busy() {
  const b = S.beat;
  return S.sh.moving || S.sh.drag || (b.on && b.t < b.down + b.hold + b.up * 0.4);
}
function blocked() { return !!(S.tangle || S.drop || S.reedOff); }
function resetWeft(w) {
  w.hurried = false; w.careful = false; w.steady = false; w.half = null;
  w.empty = S.phase === 'hand' && S.yarn <= 0;
}
function startPass(dur, opts) {
  const sh = S.sh;
  opts = opts || {};
  sh.moving = true; sh.returning = false; sh.p = 0; sh.dur = dur; sh.ease = 0;
  sh.from = sh.x; sh.to = sh.side < 0 ? L.restR : L.restL;
  const w = S.weft;
  w.on = true; w.c = S.shCol; w.side = sh.side;
  resetWeft(w);
  w.hurried = !!opts.hurried;
  if (S.phase === 'hand') {
    const iv = S.T - S.lastPassT;
    // calm, even tapping (トン…トン…トン) beats the rows in well
    if (opts.tap && !w.hurried) {
      const pi = S.lastInterval;
      w.steady = iv > 0.75 && iv < 3.2 && pi > 0 && Math.abs(iv - pi) < pi * 0.32;
      S.lastInterval = iv;
    } else S.lastInterval = 0;
    S.lastPassT = S.T;
  }
  S.tangleAt = opts.tangle && !w.empty ? 0.3 + R() * 0.3 : -1;
  if (w.empty) sSuka(); else sWhoosh(dur * 1.1, -sh.side, S.phase === 'turn' ? 0.1 : 0.14);
}
function grabShuttle(id, x) {
  const sh = S.sh;
  sh.drag = true; sh.dragId = id; sh.grabDX = sh.x - x; sh.target = sh.x;
  sh.from = sh.side < 0 ? L.restL : L.restR; sh.to = sh.side < 0 ? L.restR : L.restL;
  sh.pmax = 0; sh.dragT = S.T; sh.vel = 0;
  S.weft.on = true; S.weft.c = S.shCol; S.weft.side = sh.side;
  resetWeft(S.weft);
  S.tangleAt = -1;
  S.lastPassT = S.T; S.lastInterval = 0;
}
const FLING = 2800; // px/s — flicking the shuttle harder than this tangles the yarn
function releaseDrag() {
  const sh = S.sh;
  if (!sh.drag) return;
  sh.drag = false; sh.dragId = -1;
  const p = (sh.x - sh.from) / (sh.to - sh.from);
  const w = S.weft;
  if (sh.pmax > 0.22 && sh.pmax < 0.9 && p < sh.pmax - 0.1 && !w.empty) {
    // イタズラ: stop half way and pull back — the weft stays only where it reached
    const reachX = lerp(sh.from, sh.to, sh.pmax);
    const ir = clamp(Math.round((reachX - L.warpL) / L.gap - 0.5), 1, L.N - 2);
    w.half = sh.side < 0 ? [0, ir] : [ir, L.N - 1];
    w.halfX = reachX;
    sh.moving = true; sh.returning = true; sh.p = 0; sh.dur = 0.3; sh.ease = 1;
    sh.from = sh.x; sh.to = sh.side < 0 ? L.restL : L.restR;
    return;
  }
  if (p > 0.08) {
    sh.moving = true; sh.returning = false; sh.p = 0; sh.dur = 0.18 + 0.4 * (1 - p); sh.ease = 1;
    const to = sh.to; sh.from = sh.x; sh.to = to;
    if (sh.vel > FLING && p < 0.6 && !w.empty) { S.tangleAt = clamp(p + 0.15, 0.3, 0.75); sh.dur *= 0.7; }
    else w.careful = S.T - sh.dragT > 0.6 && sh.vel < 1400;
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
  if (sh.returning) {
    sh.returning = false;
    if (S.weft.half) { startBeat(false); return; } // beat in the half pick
    S.weft.on = false; return;
  }
  sh.side = -sh.side;
  startBeat(false);
}
function startBeat(manual) {
  const b = S.beat;
  b.on = true; b.t = 0; b.hit = false; b.manual = !!manual;
  if (S.phase === 'turn') {
    const d = S.sh.dur;
    b.down = clamp(d * 0.4, 0.07, 0.16); b.hold = 0.02; b.up = clamp(d * 0.75, 0.14, 0.28);
  } else if (manual) { b.down = 0.12; b.hold = 0.04; b.up = 0.26; }
  else if (S.weft.hurried) { b.down = 0.09; b.hold = 0.01; b.up = 0.16; }
  else { b.down = 0.17; b.hold = 0.05; b.up = 0.3; }
  b.from = S.reedB;
  b.to = manual ? fell() - 1 : fell() - L.rowH * (S.weft.hurried ? 2.2 : 1);
}
function slackNear() {
  const rs = S.rows; let n = 0;
  for (let k = rs.length - 1; k >= Math.max(0, rs.length - 4); k--) if (!rs[k].gap && rs[k].q === 0) n++;
  return n;
}
function frenzyCount() {
  while (S.frenzy.length && S.T - S.frenzy[0] > 1.6) S.frenzy.shift();
  return S.frenzy.length;
}
function rowQuality(w) {
  let q;
  if (S.phase === 'turn') {
    q = S.turnNextQ >= 0 ? S.turnNextQ : 1;
    S.turnNextQ = -1;
    if (frenzyCount() >= 3) q = 0; // 速く織りすぎ: the cloth goes slack
    return q;
  }
  q = w.hurried ? 0 : (w.careful || w.steady) ? 2 : 1;
  // a slack cloth pulls the next rows out of line too, until it is beaten tight again (筬でトントン)
  if (q > 0 && slackNear() >= 2) q--;
  return q;
}
function commitRow() {
  const w = S.weft;
  const row = { c: w.c, seed: (R() * 1e9) | 0, par: 1 - S.shed, gap: false, q: 1 };
  if (w.half) row.span = w.half;
  if (S.broken) row.holes = [S.broken.i];
  row.q = rowQuality(w);
  S.rows.push(row);
  drawRowToCloth(S.rows.length - 1);
  w.on = false; w.half = null;
  S.shed ^= 1;
  S.lastCommitT = S.T;
  if (S.phase === 'hand') S.yarn = Math.max(0, S.yarn - 1);
  sThump(S.phase === 'turn' ? 0.36 : row.q === 0 ? 0.26 : row.q === 2 ? 0.6 : 0.5);
  sClack(S.phase === 'turn' ? 0.08 : 0.13, 0.07);
  for (let i = 0; i < L.N; i++) vibA[i] = Math.max(vibA[i], row.q === 0 ? 0.9 : 0.35);
  afterRow(row);
}
function commitGap() { // わざと一段抜かす
  S.rows.push({ c: C_GAP, seed: (R() * 1e9) | 0, par: 1 - S.shed, gap: true, q: 1 });
  drawRowToCloth(S.rows.length - 1);
  S.shed ^= 1; S.heddleKick = 1;
  sClack(0.17); sNote(penta(2), 0.05, 0.5, 0, 0.05);
  for (let i = 0; i < L.N; i++) vibA[i] = Math.max(vibA[i], 0.6);
  afterRow(S.rows[S.rows.length - 1]);
}
function afterRow(row) {
  const fy = fell();
  if (S.phase === 'hand') S.handPicks++;
  else if (S.phase === 'turn') {
    S.turnK++;
    if (R() < 0.6) for (let k = 0; k < 2; k++) S.glints.push({ x: L.warpL + R() * L.warpW, y: fy + R() * L.rowH * 2, t: 0, s: 0.6 + R() * 0.6 });
  }
  if (row.gap) { S.tightRun = 0; addResult('gap', L.cx, fy + L.rowH); checkPatterns(); return; }
  if (row.q === 2) {
    S.tightRun++;
    for (let k = 0; k < 3; k++) S.glints.push({ x: L.warpL + R() * L.warpW, y: fy + L.rowH * 0.5, t: R() * 0.15, s: 0.7 + R() * 0.5 });
    if (S.phase === 'hand') sNote(penta(7 + Math.min(S.tightRun, 7)), 0.05, 0.8, 0, 0.08);
    if (S.tightRun >= 3) addResult('tight', L.cx, fy);
  } else S.tightRun = 0;
  if (row.q === 0) addResult('loose', L.cx + (R() - 0.5) * L.warpW * 0.4, fy);
  if (row.span) addResult('half', row.span[0] === 0 ? L.warpL + L.warpW * 0.25 : L.warpR - L.warpW * 0.25, fy);
  if (isMix(row.c)) addResult('mix', L.cx, fy);
  if (row.c === C_RAIN) addResult('dandome', L.cx, fy);
  checkPatterns();
}
function checkPatterns() {
  const rs = S.rows, n = rs.length;
  const seq = [];
  for (let k = n - 1; k >= 0 && seq.length < 10; k--) { const r = rs[k]; if (r.gap || r.span) break; seq.unshift(r.c); }
  const m = seq.length, plain = (c) => c >= 0 && c < 9;
  const fy = fell() + L.rowH * 2;
  const last = (k) => seq.slice(m - k);
  if (m >= 4) { const s = last(4); if (s.every(plain) && s[0] !== s[1] && s[0] === s[2] && s[1] === s[3]) found('vstripe', fy); }
  if (m >= 6) { const s = last(6); if (s.every(plain) && new Set(s.slice(0, 3)).size === 3 && s[0] === s[3] && s[1] === s[4] && s[2] === s[5]) found('dots', fy); }
  if (m >= 8) {
    const s = last(8);
    if (s.every(plain) && s[0] !== s[2] && s[0] === s[1] && s[2] === s[3] && s[4] === s[0] && s[5] === s[0] && s[6] === s[2] && s[7] === s[2]) found('check', fy);
  }
  if (m >= 5) {
    const s = last(5);
    if (s.every((c) => c >= 0 && c < NBALL)) {
      let up = true, dn = true;
      for (let k = 0; k < 4; k++) { if (s[k + 1] !== s[k] + 1) up = false; if (s[k + 1] !== s[k] - 1) dn = false; }
      if (up || dn) found('rainbow', fy);
    }
  }
  // よこじま: three solid bands of 3+ rows
  let runs = 0, len = 0, prev = -2; const cols = new Set();
  for (const r of rs) {
    if (r.gap) { prev = -2; len = 0; continue; }
    if (r.c === prev) len++; else { prev = r.c; len = 1; }
    if (len === 3) { runs++; cols.add(r.c); }
  }
  if (runs >= 3 && cols.size >= 2) found('hstripe', fy);
}
function found(id, y) { if (!S.res[id]) addResult(id, L.cx, y); }

// --- the reed, beaten by hand ---
function reedTap() {
  if (S.reedOff || S.tangle || S.drop) return;
  const sh = S.sh;
  if (sh.moving && !sh.returning && sh.p > 0.12 && sh.p < 0.88 && S.weft.on) { dropShuttle(); return; } // タイミング外し
  if (busy() || S.weft.on) return;
  S.lastReedT = S.T;
  startBeat(true);
}
function manualHit() {
  const rs = S.rows, fy = fell();
  const fixed = [];
  for (let k = rs.length - 1; k >= Math.max(0, rs.length - 5) && fixed.length < 2; k--) if (!rs[k].gap && rs[k].q === 0) { rs[k].q = 1; fixed.push(k); }
  if (fixed.length) { // トントン: loose rows are pushed back into line
    redrawCloth();
    sThump(0.55); sKyu();
    for (let k = 0; k < 4; k++) S.glints.push({ x: L.warpL + R() * L.warpW, y: fy + R() * L.rowH * 3, t: R() * 0.2, s: 0.7 + R() * 0.5 });
    S.overBeat = 0;
    if (!rs.slice(-5).some((r) => !r.gap && r.q === 0)) addResult('retight', L.cx, fy);
    return;
  }
  const last = rs[rs.length - 1];
  if (last && !last.gap && last.q === 1 && !last.beaten && S.T - S.lastCommitT < 4) { // ぎゅっ: one extra beat makes it tight
    last.q = 2; last.beaten = true;
    redrawCloth();
    sThump(0.6);
    for (let k = 0; k < 3; k++) S.glints.push({ x: L.warpL + R() * L.warpW, y: fy + L.rowH * 0.5, t: R() * 0.15, s: 0.7 + R() * 0.5 });
    S.overBeat = 0; S.tightRun++;
    sNote(penta(7 + Math.min(S.tightRun, 7)), 0.05, 0.8, 0, 0.05);
    if (S.tightRun >= 3) addResult('tight', L.cx, fy);
    return;
  }
  // nothing left to beat: banging away jolts the reed out of its slot
  S.overBeat++;
  sThump(0.3 + S.overBeat * 0.06);
  for (let i = 0; i < L.N; i++) vibA[i] = Math.max(vibA[i], 0.4 + S.overBeat * 0.2);
  if (S.overBeat >= 4) reedPop();
}
function reedPop() {
  S.overBeat = 0;
  S.reedOff = { side: R() < 0.5 ? -1 : 1, ang: 0, va: 0, fix: false };
  sClack(0.12); sRoll();
}
function fixReed() { if (S.reedOff && !S.reedOff.fix) { S.reedOff.fix = true; S.reedOff.va -= 2; sNote(penta(6), 0.05, 0.4, 0); } }
function reedEnd() {
  const ro = S.reedOff;
  const ext = A.reed.ext, x = ro.side < 0 ? L.innerL - ext * 0.4 : L.innerR + ext * 0.4;
  return [x, S.reedB - L.reedH * 0.5 + Math.sin(ro.ang) * (L.innerW + ext)];
}
function bumpShuttle() { S.sh.bump = 1; sBump(); for (let i = 0; i < L.N; i++) vibA[i] = Math.max(vibA[i], 0.4); }

// --- the shuttle knocked to the floor (the reed came down on it) ---
function dropShuttle() {
  const sh = S.sh;
  const dir = sh.to > sh.from ? 1 : -1;
  sh.moving = false; S.tangleAt = -1; S.queue = 0;
  S.weft.on = false;
  const landY = L.stretchY - L.post * 0.25 - L.shH * 0.5;
  S.drop = { x: sh.x, y: sh.y, vx: dir * 150, vy: -280, ang: 0, va: dir * 6, landY, landed: false, pick: 0, n: 0, fx: sh.side < 0 ? L.warpL : L.warpR, fy: fell() };
  S.reedBonk = 1;
  sBump(); setTimeout(sRoll, 380);
  for (let i = 0; i < L.N; i++) vibA[i] = Math.max(vibA[i], 0.8);
}
function updateDrop(dt) {
  const d = S.drop, sh = S.sh;
  if (d.pick > 0) {
    d.pick += dt / 0.55;
    const u = easeIO(d.pick), rx = sh.side < 0 ? L.restL : L.restR, ry = shY();
    sh.x = lerp(d.x, rx, u); sh.y = lerp(d.y, ry, u) - Math.sin(u * Math.PI) * L.gap * 8;
    sh.ang = d.ang * (1 - u);
    if (d.pick >= 1) {
      S.drop = null; sh.x = rx; sh.y = ry; sh.ang = 0;
      addResult('drop', rx, ry);
      sTada();
    }
    return;
  }
  if (!d.landed) {
    d.vy += 1500 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.ang += d.va * dt;
    d.x = clamp(d.x, L.innerL + L.shL * 0.5, L.innerR - L.shL * 0.5);
    if (d.y >= d.landY) {
      d.y = d.landY; d.n++;
      d.vy *= -0.35; d.vx *= 0.5; d.va *= 0.4;
      if (d.n >= 3 || Math.abs(d.vy) < 50) { d.landed = true; d.vy = 0; }
    }
  } else d.ang += (Math.round(d.ang / Math.PI) * Math.PI - d.ang) * Math.min(1, dt * 8);
  sh.x = d.x; sh.y = d.y; sh.ang = d.ang;
}
function pickShuttle() { if (S.drop && S.drop.landed && !S.drop.pick) { S.drop.pick = 0.001; S.drop.x = S.sh.x; S.drop.y = S.sh.y; sNote(penta(5), 0.06, 0.5, 0); sNote(penta(9), 0.06, 0.5, 0, 0.1); } }

// --- tangles (からまり) ---
function makeTangle() {
  const sh = S.sh;
  sh.moving = false; S.tangleAt = -1; S.queue = 0; S.queueTangle = false;
  S.tangle = { x: sh.x, y: sh.y, n: 5, n0: 5, t: 0, seed: (R() * 1e9) | 0, c: S.weft.c, shake: 1, rub: 0 };
  sBoing(0.15);
  for (let i = 0; i < L.N; i++) vibA[i] = Math.max(vibA[i], 0.6);
}
function untangleStep() {
  const tg = S.tangle;
  if (!tg) return;
  tg.n--; tg.shake = 1;
  const cs = yarnCols(tg.c);
  for (let k = 0; k < 2; k++) S.bits.push({ kind: 'curl', c: cs[(R() * cs.length) | 0], x: tg.x, y: tg.y, vx: (R() - 0.5) * 300, vy: -140 - R() * 160, t: 0, life: 0.9, rot: R() * TAU });
  sNote(penta(5 + (tg.n0 - tg.n) * 1), 0.07, 0.6, tg.x / W - 0.5);
  if (tg.n <= 0) {
    S.tangle = null;
    addResult('tangle', tg.x, tg.y);
    for (let k = 0; k < 5; k++) S.glints.push({ x: tg.x + (R() - 0.5) * 60, y: tg.y + (R() - 0.5) * 40, t: R() * 0.2, s: 0.8 + R() * 0.6 });
    const sh = S.sh; // carry on with the pass
    sh.moving = true; sh.returning = false; sh.p = 0; sh.dur = 0.4; sh.ease = 1; sh.from = sh.x; sh.to = sh.side < 0 ? L.restR : L.restL;
    S.weft.hurried = false;
  }
}

// --- a warp end snaps when it is strummed too hard (ぷちっ) — tie it again ---
function breakWarp(i, y) {
  if (S.broken || fell() - L.topBarY < L.gap * 12) return;
  y = clamp(y, L.heddleY + L.gap * 5, fell() - L.gap * 4);
  S.broken = { i, y, t: 0, tie: -1 };
  S.strain.fill(0);
  sSnap();
  for (let k = 0; k < 6; k++) S.bits.push({ kind: 'fluff', c: 7, x: warpX(i), y, vx: (R() - 0.5) * 120, vy: (R() - 0.6) * 120, t: 0, life: 1.2, rot: R() * TAU });
  for (let k = Math.max(0, i - 3); k <= Math.min(L.N - 1, i + 3); k++) vibA[k] = Math.max(vibA[k], 2);
}
function tieKnot() { if (S.broken && S.broken.tie < 0) { S.broken.tie = 0; sNote(penta(4), 0.05, 0.4, 0); } }
function updateBroken(dt) {
  const b = S.broken;
  b.t += dt;
  if (b.tie < 0) return;
  b.tie += dt / 0.7;
  if (b.tie >= 1) {
    const row = Math.floor((L.clothBot - b.y) / L.rowH);
    S.knots.push({ i: b.i, row });
    S.broken = null;
    sKyu();
    for (let k = 0; k < 4; k++) S.glints.push({ x: warpX(b.i) + (R() - 0.5) * 30, y: b.y + (R() - 0.5) * 30, t: R() * 0.2, s: 0.7 + R() * 0.5 });
    addResult('break', warpX(b.i), b.y);
  }
}
function knotY(k) { return L.clothBot - (k.row + 0.5) * L.rowH; }

// --- empty bobbin ---
function emptyHit() {
  S.weft.on = false; S.weft.empty = false;
  S.emptyN++;
  sThump(0.18);
  for (let k = 0; k < 5; k++) S.bits.push({ kind: 'fluff', c: 7, x: L.cx + (R() - 0.5) * L.warpW * 0.6, y: fell() - L.rowH, vx: (R() - 0.5) * 80, vy: -40 - R() * 60, t: 0, life: 1.1, rot: R() * TAU });
  addResult('empty', S.sh.x, S.sh.y);
  if (S.emptyN >= 2) autoRefill();
}
function pendingSwap() { return S.fly.some((f) => f.swap); }
function autoRefill() {
  if (pendingSwap()) return;
  let c; do { c = (R() * NBALL) | 0; } while (c === S.cur);
  changeColor(c, false);
}

// --- yarn balls ---
function tapBall(bi) {
  const lb = S.lastBall;
  S.lastBall = { i: bi, t: S.T };
  if (lb && lb.i !== bi && S.T - lb.t < 0.5) { makeMix(lb.i, bi); return; } // two balls at once → 杢糸
  if (bi !== S.cur || S.yarn < CAP || S.shCol !== bi) changeColor(bi, true);
  else S.hop[bi] = 0.001;
}
function changeColor(c, byUser) {
  for (const f of S.fly) if (f.swap) f.swap = false;
  S.cur = c;
  S.hop[c] = 0.001;
  // yarn flies from the ball to the shuttle; the bobbin is changed when it arrives
  const b = L.balls[c];
  S.fly.push({ c, code: c, x0: b.x, y0: b.y - L.br * 0.4, follow: true, t: 0, dur: 0.5, swap: true, w: 1 });
  sNote(penta(c + 5), 0.09, 1.0, (b.x / W - 0.5));
  void byUser;
}
function makeMix(a, b) {
  for (const f of S.fly) if (f.swap) f.swap = false;
  S.cur = b; S.hop[a] = S.hop[b] = 0.001;
  const code = mixCode(a, b);
  for (const i of [a, b]) {
    const bl = L.balls[i];
    S.fly.push({ c: i, code, x0: bl.x, y0: bl.y - L.br * 0.4, follow: true, t: 0, dur: 0.55, swap: i === b, w: 0.8 });
  }
  sNote(penta(a + 5), 0.08, 1.0, -0.2); sNote(penta(b + 5), 0.08, 1.0, 0.2, 0.06);
  S.lastBall = null;
}
function rainbowYarn() { // long press on a ball → 段染め
  for (const f of S.fly) if (f.swap) f.swap = false;
  for (let i = 0; i < NBALL; i++) {
    const bl = L.balls[i];
    S.fly.push({ c: i, code: C_RAIN, x0: bl.x, y0: bl.y - L.br * 0.4, follow: true, t: -i * 0.07, dur: 0.6, swap: i === NBALL - 1, w: 0.7 });
    S.hop[i] = -i * 0.07 + 0.001;
    sNote(penta(i + 5), 0.05, 0.8, (i / 6 - 0.5) * 0.8, i * 0.07);
  }
}

// --- the heddle rod: change the shed without passing (一段抜かす) ---
function heddleTap() {
  if (busy() || S.weft.on || blocked() || S.rows.length >= S.maxRows - 2) { S.heddleKick = 0.5; sClack(0.07); return; }
  commitGap();
}
// --- pull the reed up (逆向き): the last pick comes back out ---
function unweave() {
  if (busy() || S.weft.on || blocked() || !S.rows.length) { S.reedBonk = 0.5; return false; }
  const row = S.rows.pop();
  S.shed ^= 1;
  redrawCloth();
  const fy = fell();
  if (!row.gap) {
    const cs = yarnCols(row.c);
    S.fly.push({ c: cs[0], x0: L.cx + (R() - 0.5) * L.warpW * 0.5, y0: fy - L.rowH * 0.5, follow: true, t: 0, dur: 0.45, w: 0.8 });
    if (S.phase === 'hand' && row.c === S.shCol) S.yarn = Math.min(CAP, S.yarn + 1);
    sUnweave();
  } else sClack(0.1);
  S.handPicks = Math.max(0, S.handPicks - 1);
  S.tightRun = 0;
  for (let i = 0; i < L.N; i++) vibA[i] = Math.max(vibA[i], 0.7);
  addResult('unweave', L.cx, fy);
  return true;
}
// when a child leaves a mishap alone for a long time, it sorts itself out slowly
function autoFix() {
  if (S.tangle) untangleStep();
  else if (S.drop && S.drop.landed) pickShuttle();
  else if (S.reedOff) fixReed();
  else if (S.broken) tieKnot();
}
function fixTarget() {
  if (S.tangle) return [S.tangle.x, S.tangle.y];
  if (S.drop) return S.drop.landed && !S.drop.pick ? [S.drop.x, S.drop.y] : null;
  if (S.reedOff) return S.reedOff.fix ? null : reedEnd();
  if (S.broken) return S.broken.tie < 0 ? [warpX(S.broken.i), S.broken.y] : null;
  if (S.phase === 'hand' && S.yarn <= 0 && !S.sh.moving && !pendingSwap()) { const b = L.balls[(S.cur + 2) % NBALL]; return [b.x, b.y - L.br * 0.2]; }
  if (S.phase === 'hand' && slackNear() >= 2 && !busy()) return [L.cx + L.warpW * 0.2, S.reedB - L.reedH * 0.5]; // beat it tight
  return null;
}

// ---------- phases ----------
function startHand() { S.phase = 'hand'; S.pt = 0; S.lastInput = S.T; }
function startTurn() {
  S.phase = 'turn'; S.pt = 0;
  S.turnStart = S.rows.length;
  const n = S.maxRows - S.rows.length;
  S.plan = planFromMotif(n) || planStripes(n);
  S.planPos = 0; S.turnK = 0; S.yarn = CAP;
  const fy = shY();
  for (let i = 0; i < NBALL; i++) {
    const b = L.balls[i];
    S.fly.push({ c: i, x0: b.x, y0: b.y - L.br * 0.4, x1: L.warpL + L.warpW * (i + 0.5) / NBALL, y1: fy, t: -i * 0.09, dur: 0.85, w: 1.2 });
    S.hop[i] = -i * 0.09 + 0.001;
  }
  [0, 2, 4, 7, 9].forEach((k, i) => sNote(penta(k + 5), 0.08, 1.6, (i - 2) * 0.3, i * 0.09));
  if (!A.bgWallReady) { renderBG(false, bg1); A.bgWallReady = true; }
}
// the loom takes up what the child wove by hand and repeats it (mirrored), so the big pattern is theirs
function planFromMotif(n) {
  const m = S.rows.map((r) => (r.gap ? C_GAP : r.c));
  if (m.length < 4) return null;
  const colours = new Set(m.filter((c) => c !== C_GAP));
  const special = m.some((c) => c >= C_RAIN) || m.indexOf(C_GAP) >= 0;
  if (colours.size < 2 && !special) return null;
  const motif = m.slice(-Math.min(12, m.length));
  const shift = R() < 0.5 ? 2 : 0;
  const plan = [];
  let k = 0, gapRun = 0, gaps = 0;
  while (plan.length < n && k < 200) {
    let seq = k % 2 ? motif.slice().reverse() : motif;
    if (shift && k % 2) seq = seq.map((c) => (c >= 0 && c < NBALL ? (c + shift) % NBALL : c));
    for (let c of seq) {
      if (c === C_GAP) { if (gapRun >= 2 || gaps > n * 0.35) c = 7; else { gapRun++; gaps++; } } else gapRun = 0;
      plan.push(c);
    }
    k++;
  }
  return plan.slice(0, n);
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
function computeEnding() {
  let n = 0, tight = 0, loose = 0, gaps = 0, rain = 0;
  for (const r of S.rows) {
    if (r.gap) { gaps++; continue; }
    n++;
    if (r.q === 2) tight++; else if (r.q === 0) loose++;
    if (r.c === C_RAIN) rain++;
  }
  let e = 'normal';
  if (gaps >= 4) e = 'lace';
  else if (loose >= Math.max(4, n * 0.2)) e = 'wobbly';
  else if (tight >= n * 0.45) e = 'great';
  S.ending = e;
  S.endMods = { knots: S.knots.length > 0, rainbow: rain >= 3 || !!S.res.rainbow, tight, loose, gaps, n };
}
function startFinish() {
  S.phase = 'finish'; S.pt = 0;
  computeEnding();
  if (S.ending === 'great') sChord([penta(5), penta(7), penta(9), penta(10), penta(12), penta(14)], 0.065, 0.3, 3.6);
  else if (S.ending === 'wobbly') { sChord([penta(4), penta(6), penta(9)], 0.06, 0.4, 2.6); setTimeout(() => sBoing(0.08), 600); }
  else sChord([penta(5), penta(7), penta(9), penta(10), penta(12)], 0.06, 0.4, 3.2);
  if (!A.bgWallReady) { renderBG(false, bg1); A.bgWallReady = true; }
}
function startAfter() {
  S.phase = 'after'; S.pt = 0; S.afterT = 0; S.nextChime = 2.5; windOn(true);
  const v = M.view1, cx = v.cx, cy = v.cy;
  addResult('end_' + S.ending, cx, cy);
  if (S.endMods.knots) setTimeout(() => addResult('end_knot', cx - M.cw * v.s * 0.3, cy + M.ch * v.s * 0.3), 700);
  if (S.endMods.rainbow) setTimeout(() => addResult('end_rainbow', cx + M.cw * v.s * 0.3, cy + M.ch * v.s * 0.3), 1300);
  recordCloth();
}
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
  if (S.strain.length === L.N) { const k = Math.exp(-dt * 0.45); for (let i = 0; i < L.N; i++) S.strain[i] *= k; }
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
  if (S.phase === 'hand' || S.phase === 'turn') updateMishaps(dt);
  if (S.phase !== 'after' && S.phase !== 'reset') { updateShuttle(dt); updateBeat(dt); }
  // ball hops
  for (let i = 0; i < NBALL; i++) if (S.hop[i] !== 0) { S.hop[i] += dt; if (S.hop[i] > 0.45) S.hop[i] = 0; }
  // flying yarns
  for (let i = S.fly.length - 1; i >= 0; i--) {
    const f = S.fly[i]; f.t += dt;
    if (f.swap && f.t >= f.dur * 0.85) {
      f.swap = false; S.shCol = f.code !== undefined ? f.code : f.c;
      if (S.phase === 'hand') { S.yarn = CAP; S.emptyN = 0; sNote(penta(9), 0.04, 0.5, 0); }
    }
    if (f.t > f.dur * 1.7) S.fly.splice(i, 1);
  }
  for (let i = S.glints.length - 1; i >= 0; i--) { S.glints[i].t += dt; if (S.glints[i].t > 0.6) S.glints.splice(i, 1); }
  for (let i = S.bits.length - 1; i >= 0; i--) {
    const b = S.bits[i]; b.t += dt;
    b.vy += (b.kind === 'fluff' ? 60 : 520) * dt; b.vx *= Math.exp(-dt * 1.5);
    b.x += b.vx * dt; b.y += b.vy * dt; b.rot += dt * 3;
    if (b.t > b.life) S.bits.splice(i, 1);
  }
  updatePops(dt);
  if (S.boost > 0) S.boost -= dt;
  S.yarnVis += (S.yarn - S.yarnVis) * Math.min(1, dt * 6);
  S.slackVis += (slackNear() - S.slackVis) * Math.min(1, dt * 3);
  S.heddleKick = Math.max(0, S.heddleKick - dt * 2.5);
  S.reedBonk = Math.max(0, S.reedBonk - dt * 2.5);
  S.sh.bump = Math.max(0, S.sh.bump - dt * 3);
}
function updateMishaps(dt) {
  if (S.tangle) { S.tangle.t += dt; S.tangle.shake = Math.max(0, S.tangle.shake - dt * 3); }
  if (S.drop) updateDrop(dt);
  if (S.broken) updateBroken(dt);
  if (S.reedOff) {
    const ro = S.reedOff;
    const target = ro.fix ? 0 : 0.14;
    ro.va += (target - ro.ang) * 70 * dt; ro.va *= Math.exp(-dt * 4.5); ro.ang += ro.va * dt;
    if (ro.fix && Math.abs(ro.ang) < 0.012 && Math.abs(ro.va) < 0.15) {
      S.reedOff = null; sClick();
      for (let k = 0; k < 4; k++) S.glints.push({ x: lerp(L.innerL, L.innerR, R()), y: S.reedB - L.reedH * 0.5, t: R() * 0.2, s: 0.7 + R() * 0.5 });
      addResult('reedoff', ro.side < 0 ? L.innerL : L.innerR, S.reedB);
    }
  }
  // the hint hand: show how to put a mishap right, or how to weave
  const idle = S.T - S.lastInput;
  const ft = fixTarget();
  S.hintTap = ft;
  let show;
  if (ft) show = idle > 1.2;
  else show = S.phase === 'hand' && idle > 2.2 && !S.sh.moving && !S.sh.drag && !S.beat.on;
  S.hintA = clamp(S.hintA + (show ? dt * 2.5 : -dt * 5), 0, 1);
  if (ft && idle > 14) { autoFix(); S.lastInput = S.T - 10; }
}
function handDone() { return S.rows.length >= S.handTarget || S.pt >= 42; }
function updateHand(dt) {
  const idle = S.T - S.lastInput;
  if (handDone()) S.queue = 0;
  if (S.queue > 0 && !busy() && !blocked() && !S.weft.on) { S.queue--; startPass(0.42, { hurried: true, tangle: S.queueTangle }); S.queueTangle = false; }
  if (idle > 6.5 && !busy() && !S.weft.on && !blocked() && !S.broken && S.yarn > 0) { startPass(1.0); S.lastInput = S.T - 3.2; }
  if (S.yarn <= 0 && idle > 4.5 && !busy() && !S.weft.on && !pendingSwap()) autoRefill();
  // long press on a ball
  for (const id in S.ptr) {
    const p = S.ptr[id];
    if (p.kind === 'ball' && !p.long && p.moved < 18 && S.T - p.t > 0.65) { p.long = true; rainbowYarn(); }
  }
  const want = handDone();
  const stuck = blocked() || !!S.broken;
  if (want && stuck && S.pt >= 50) autoFix();
  if (S.pt >= 42 && S.sh.drag) releaseDrag();
  if (want && !stuck && !S.sh.moving && !S.sh.drag && !S.beat.on && !S.weft.on) { S.queue = 0; startTurn(); }
}
function updateTurn(dt) {
  S.light = clamp(S.light + dt * 0.5, 0, 1);
  if (S.pt < 1.0) return;
  if (S.tangle || S.drop) return; // the loom waits until it is put right
  if (S.rows.length >= S.maxRows) {
    if (!S.beat.on && !S.sh.moving) startFinish();
    return;
  }
  if (S.turnWait > 0) { S.turnWait -= dt; return; }
  const b = S.beat;
  const ready = !S.sh.moving && !S.sh.drag && (!b.on || (b.hit && b.t > b.down + b.hold * 0.5));
  if (!ready || S.weft.on) return;
  let c;
  if (S.override && S.override.n > 0) { c = S.override.c; S.override.n--; }
  else c = S.plan[Math.min(S.plan.length - 1, S.planPos++)];
  if (c === C_GAP) { commitGap(); S.turnWait = 0.25; return; }
  if (c !== S.shCol) {
    S.shCol = c;
    const cs = yarnCols(c);
    if (c < NBALL) S.cur = c;
    for (const k of cs) if (k < NBALL) S.hop[k] = 0.001;
    sNote(penta(baseCol(c) + 7), 0.06, 0.9, 0);
  }
  const remain = S.maxRows - S.rows.length;
  let dur = lerp(0.55, 0.19, sstep(S.turnK / 9));
  if (remain <= 3) dur = lerp(0.22, 0.5, (4 - remain) / 3);
  if (S.boost > 0) dur *= 0.8;
  if (frenzyCount() >= 3) dur *= 0.8;
  startPass(dur, { tangle: S.tangleNext });
  S.tangleNext = false;
}
function updateFinish(dt) {
  const t = S.pt;
  S.light = clamp(S.light - dt * 0.4, 0, 1);
  S.hintA = clamp(S.hintA - dt * 5, 0, 1);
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
    if (S.ending === 'great') for (let i = 0; i < 3; i++) S.glints.push({ x: M.view.cx + (R() - 0.5) * M.cw * M.view.s, y: M.view.cy + (R() - 0.5) * M.ch * M.view.s, t: R() * 0.3, s: 1 + R() * 0.8 });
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
  if (S.drop) return;
  if (sh.drag) {
    sh.x += (sh.target - sh.x) * Math.min(1, dt * 20);
    const p = (sh.x - sh.from) / (sh.to - sh.from);
    sh.pmax = Math.max(sh.pmax, p);
    if (p >= 0.97) {
      sh.drag = false; sh.dragId = -1; sh.x = sh.to;
      if (S.T - sh.dragT > 0.6 && sh.vel < 1400) S.weft.careful = true;
      arrive();
    }
  } else if (sh.moving) {
    sh.p = Math.min(1, sh.p + dt / sh.dur);
    const e = sh.ease ? easeOut(sh.p) : easeIO(sh.p);
    sh.x = lerp(sh.from, sh.to, e);
    if (S.tangleAt >= 0 && !sh.returning && sh.p >= S.tangleAt && S.weft.on && !S.weft.empty) makeTangle();
    else if (sh.p >= 1) { sh.x = sh.to; arrive(); }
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
    if (b.manual) manualHit();
    else if (S.weft.empty) emptyHit();
    else commitRow();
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
  // a slack cloth flaps about; a lacy one lets the wind through
  M.windK = S.ending === 'wobbly' ? 2.2 : S.ending === 'lace' ? 1.3 : 1;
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
    const wBase = (300 + 1700 * M.gust) * (M.windK || 1);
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
// results & the swatch board (見本帳) — saved in localStorage
// ============================================================
const RESULTS = ['tight', 'loose', 'retight', 'tangle', 'break', 'empty', 'reedoff', 'drop',
  'gap', 'unweave', 'half', 'mix', 'dandome', 'vstripe', 'dots', 'check', 'rainbow', 'hstripe',
  'end_great', 'end_normal', 'end_wobbly', 'end_lace', 'end_knot', 'end_rainbow'];
const BOOK_KEY = 'f69.book.v1';
const BOOK = { found: {}, shown: {}, cloths: [], n: 0 };
(function loadBook() {
  try {
    const d = JSON.parse(localStorage.getItem(BOOK_KEY) || 'null');
    if (d && typeof d === 'object') {
      if (d.found && typeof d.found === 'object') for (const k of RESULTS) if (d.found[k]) { BOOK.found[k] = d.found[k] | 0 || 1; BOOK.shown[k] = 1; }
      if (Array.isArray(d.cloths)) BOOK.cloths = d.cloths.slice(-6);
      BOOK.n = d.n | 0;
    }
  } catch (e) { /* private mode etc. */ }
})();
let saveTimer = 0;
function saveBook(now) {
  clearTimeout(saveTimer);
  const go = () => { try { localStorage.setItem(BOOK_KEY, JSON.stringify({ found: BOOK.found, cloths: BOOK.cloths, n: BOOK.n })); } catch (e) { /* ignore */ } };
  if (now) go(); else saveTimer = setTimeout(go, 800);
}
function addResult(id, x, y) {
  S.res[id] = (S.res[id] || 0) + 1;
  const isNew = !BOOK.found[id];
  BOOK.found[id] = (BOOK.found[id] || 0) + 1;
  saveBook(isNew);
  if (!isNew && S.lastPop[id] !== undefined && S.T - S.lastPop[id] < 5) return;
  S.lastPop[id] = S.T;
  const slot = bookSlot(id);
  S.pops.push({ id, x: clamp(x, 40, W - 40), y: clamp(y, 50, H - 50), t: 0, isNew, tx: slot.x, ty: slot.y, tr: slot.r });
  if (isNew) sTada(true); else sNote(penta(12), 0.035, 0.6, x / W - 0.5);
}
function recordCloth() {
  const cnt = new Array(9).fill(0);
  for (const r of S.rows) if (!r.gap) for (const c of yarnCols(r.c)) cnt[c]++;
  const cols = cnt.map((n, c) => [n, c]).filter((a) => a[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 4).map((a) => a[1]);
  BOOK.cloths.push({ cols: cols.length ? cols : [7], e: S.ending });
  BOOK.cloths = BOOK.cloths.slice(-6);
  BOOK.n++;
  saveBook(true);
  A.boardDirty = true;
}
function updatePops(dt) {
  for (let i = S.pops.length - 1; i >= 0; i--) {
    const p = S.pops[i];
    p.t += dt;
    if (p.isNew && p.t >= 1.7 && !p.done) {
      p.done = true; BOOK.shown[p.id] = 1; A.boardDirty = true;
      for (let k = 0; k < 4; k++) S.glints.push({ x: p.tx + (R() - 0.5) * p.tr * 2, y: p.ty + (R() - 0.5) * p.tr * 2, t: R() * 0.2, s: 0.5 + R() * 0.4 });
      sNote(penta(14), 0.04, 0.8, p.tx / W - 0.5);
    }
    if (p.t > (p.isNew ? 1.75 : 1.3)) S.pops.splice(i, 1);
  }
}

// --- layout of the board ---
function bookLayout() {
  const B = {};
  const side = W - L.frameR;
  if (side >= 150) {
    const x0 = L.frameR + Math.max(L.post * 1.5, side * 0.12), x1 = W - side * 0.08;
    const cols = (x1 - x0) / 3 >= 42 ? 3 : 2;
    const cell = Math.min((x1 - x0) / cols, (L.wallY * 0.72) / Math.ceil(RESULTS.length / cols));
    B.r = cell * 0.4; B.cols = cols; B.cell = cell;
    B.w = cell * cols + cell * 0.3; B.h = cell * Math.ceil(RESULTS.length / cols) + cell * 0.3;
    B.x = (x0 + x1) / 2 - B.w / 2; B.y = Math.max(H * 0.05, L.top);
    B.side = true;
  } else {
    const cols = RESULTS.length;
    const cell = Math.min(W * 0.96 / cols, Math.max(22, L.top * 0.95));
    B.r = cell * 0.42; B.cols = cols; B.cell = cell;
    B.w = cell * cols; B.h = cell; B.x = W / 2 - B.w / 2; B.y = Math.max(2, L.top * 0.5 - cell / 2);
    B.side = false;
  }
  return B;
}
function bookSlot(id) {
  const B = L.book, k = Math.max(0, RESULTS.indexOf(id));
  const c = k % B.cols, r = (k / B.cols) | 0;
  const pad = B.side ? B.cell * 0.15 : 0;
  return { x: B.x + pad + B.cell * (c + 0.5), y: B.y + pad + B.cell * (r + 0.5), r: B.r };
}

// --- little procedural pictures for every result (no words) ---
function iconClip(g, r, bg) {
  g.beginPath(); g.arc(0, 0, r, 0, TAU);
  g.fillStyle = bg; g.fill();
  g.save(); g.clip();
}
function stripesH(g, r, cs, n) { for (let k = 0; k < n; k++) { g.fillStyle = col(COLORS[cs[k % cs.length]]); g.fillRect(-r, -r + (2 * r / n) * k, 2 * r, 2 * r / n + 0.6); } }
function starAt(g, x, y, s, c) {
  g.fillStyle = c || '#fff3c0';
  g.beginPath();
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, rr = k % 2 ? s * 0.35 : s; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fill();
}
function miniShuttle(g, x, y, l, h, ang, empty) {
  g.save(); g.translate(x, y); g.rotate(ang || 0);
  g.beginPath(); g.ellipse(0, 0, l / 2, h / 2, 0, 0, TAU);
  g.fillStyle = col(WOOD_L, 1.05); g.fill(); g.lineWidth = Math.max(1, h * 0.12); g.strokeStyle = col(WOOD_D, 0.8); g.stroke();
  g.fillStyle = '#2a1a0e'; roundRect(g, -l * 0.22, -h * 0.25, l * 0.44, h * 0.5, h * 0.2); g.fill();
  if (!empty) { g.fillStyle = col(COLORS[0]); roundRect(g, -l * 0.18, -h * 0.18, l * 0.36, h * 0.36, h * 0.15); g.fill(); }
  else { g.fillStyle = col(BAMBOO); g.fillRect(-l * 0.2, -h * 0.05, l * 0.4, h * 0.1); }
  g.restore();
}
function miniComb(g, x, y, w, h, ang) {
  g.save(); g.translate(x, y); g.rotate(ang || 0);
  g.fillStyle = col(WOOD_L, 1.1); g.fillRect(-w / 2, -h / 2, w, h * 0.22); g.fillRect(-w / 2, h / 2 - h * 0.22, w, h * 0.22);
  g.fillStyle = col(BAMBOO, 0.85);
  for (let k = 0; k <= 8; k++) g.fillRect(-w / 2 + w * k / 8 - 0.6, -h / 2, 1.2, h);
  g.restore();
}
function miniCloth(g, r, draw) {
  const w = r * 1.05, h = r * 1.1, y0 = -r * 0.45;
  g.strokeStyle = '#5a3e22'; g.lineWidth = Math.max(1, r * 0.06);
  g.beginPath(); g.moveTo(-w * 0.5, y0); g.lineTo(0, y0 - r * 0.35); g.lineTo(w * 0.5, y0); g.stroke();
  g.save(); g.beginPath(); g.rect(-w / 2, y0, w, h); g.clip();
  draw(-w / 2, y0, w, h);
  g.restore();
  g.fillStyle = col(WOOD, 1); g.fillRect(-w * 0.62, y0 - r * 0.07, w * 1.24, r * 0.14);
  g.strokeStyle = '#efe6d2'; g.lineWidth = Math.max(0.8, r * 0.04);
  for (let k = 0; k < 6; k++) { const x = -w / 2 + w * (k + 0.5) / 6; g.beginPath(); g.moveTo(x, y0 + h); g.lineTo(x, y0 + h + r * 0.22); g.stroke(); }
}
function drawIcon(g, id, r) {
  const C = (i, k) => col(COLORS[i], k);
  const lw = Math.max(1, r * 0.09);
  g.lineCap = 'round'; g.lineJoin = 'round';
  switch (id) {
    case 'tight': iconClip(g, r, C(7)); stripesH(g, r, [0, 1, 2, 4], 6); g.restore(); starAt(g, r * 0.45, -r * 0.45, r * 0.45); break;
    case 'loose': iconClip(g, r, C(7, 0.9));
      for (let k = 0; k < 4; k++) { g.beginPath(); for (let x = -r; x <= r; x += r / 6) g.lineTo(x, -r * 0.55 + k * r * 0.38 + Math.sin(x / r * 6 + k) * r * 0.12); g.strokeStyle = C(k % 2 ? 6 : 4); g.lineWidth = r * 0.22; g.stroke(); }
      g.restore(); break;
    case 'retight': iconClip(g, r, C(7)); stripesH(g, r, [3, 2], 5); g.restore(); miniComb(g, 0, -r * 0.35, r * 1.6, r * 0.6, 0); break;
    case 'tangle': iconClip(g, r, '#f3ead8');
      g.strokeStyle = C(6); g.lineWidth = lw * 1.3;
      for (let k = 0; k < 7; k++) { const a = k * 2.3; g.beginPath(); g.ellipse(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2, r * 0.42, r * 0.25, a, 0, TAU); g.stroke(); }
      g.restore(); break;
    case 'break': iconClip(g, r, C(4, 0.75));
      g.strokeStyle = '#f6f1e6'; g.lineWidth = lw * 1.2;
      g.beginPath(); g.moveTo(0, -r); g.lineTo(0, r); g.stroke();
      g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(0, 0, r * 0.16, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(-r * 0.25, -r * 0.08, r * 0.2, r * 0.1, -0.5, 0, TAU); g.ellipse(r * 0.25, -r * 0.08, r * 0.2, r * 0.1, 0.5, 0, TAU); g.stroke();
      g.restore(); break;
    case 'empty': iconClip(g, r, C(7, 0.95)); g.restore(); miniShuttle(g, 0, 0, r * 1.7, r * 0.55, 0, true);
      g.fillStyle = 'rgba(255,255,255,0.8)'; for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(-r * 0.3 + k * r * 0.3, -r * 0.55, r * 0.07, 0, TAU); g.fill(); } break;
    case 'reedoff': iconClip(g, r, C(7, 0.95)); g.restore(); miniComb(g, 0, 0, r * 1.6, r * 0.6, 0.35); break;
    case 'drop': iconClip(g, r, C(7, 0.95)); g.fillStyle = col(FLOOR, 1.1); g.fillRect(-r, r * 0.3, 2 * r, r); g.restore(); miniShuttle(g, 0, r * 0.12, r * 1.5, r * 0.45, -0.2, false); break;
    case 'gap': iconClip(g, r, col(WALL, 0.9));
      for (let row = 0; row < 6; row++) {
        if (row === 2 || row === 3) continue;
        for (let k = -3; k <= 3; k++) { g.fillStyle = C(row < 2 ? 1 : 5); g.beginPath(); g.ellipse(k * r * 0.34 + (row % 2) * r * 0.17, -r + row * r * 0.38 + r * 0.19, r * 0.17, r * 0.2, 0, 0, TAU); g.fill(); }
      }
      g.fillStyle = '#f2ecdc'; for (let k = -3; k <= 3; k++) g.fillRect(k * r * 0.34 - 0.6, -r * 0.3, 1.2, r * 0.55);
      g.restore(); break;
    case 'unweave': iconClip(g, r, C(7)); stripesH(g, r, [4], 1); g.fillStyle = C(7); g.fillRect(-r, -r, 2 * r, r * 1.1); g.restore();
      g.strokeStyle = C(0); g.lineWidth = lw * 1.4;
      g.beginPath(); g.moveTo(-r * 0.4, r * 0.3); g.bezierCurveTo(-r * 0.6, -r * 0.1, r * 0.3, -r * 0.1, 0, -r * 0.55); g.stroke();
      g.beginPath(); g.moveTo(-r * 0.2, -r * 0.45); g.lineTo(0, -r * 0.62); g.lineTo(r * 0.16, -r * 0.4); g.stroke(); break;
    case 'half': iconClip(g, r, col(WALL, 0.95));
      g.fillStyle = '#f2ecdc'; for (let k = -4; k <= 4; k++) g.fillRect(k * r * 0.24 - 0.6, -r, 1.2, 2 * r);
      g.fillStyle = C(2); g.fillRect(-r, -r * 0.1, r * 1.05, r * 0.35); g.fillStyle = C(0); g.fillRect(-r, r * 0.25, 2 * r, r);
      g.restore(); break;
    case 'mix': { iconClip(g, r, C(4)); const rr = rng(5);
      for (let k = 0; k < 40; k++) { g.fillStyle = rr() < 0.5 ? C(2) : C(4); g.beginPath(); g.arc((rr() - 0.5) * 2 * r, (rr() - 0.5) * 2 * r, r * 0.13, 0, TAU); g.fill(); }
      g.restore(); break; }
    case 'dandome': iconClip(g, r, C(7)); for (let k = 0; k < 7; k++) { g.fillStyle = C(k); g.fillRect(-r + 2 * r * k / 7, -r * 0.3, 2 * r / 7 + 0.5, r * 0.6); } g.restore(); break;
    case 'vstripe': iconClip(g, r, C(7)); for (let k = 0; k < 8; k++) { g.fillStyle = C(k % 2 ? 2 : 5); g.fillRect(-r + 2 * r * k / 8, -r, 2 * r / 8 + 0.5, 2 * r); } g.restore(); break;
    case 'dots': iconClip(g, r, C(3));
      for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) { g.fillStyle = C([0, 2, 4][(x + y * 2) % 3]); g.beginPath(); g.arc(-r + r * 0.4 * (x + 0.5), -r + r * 0.4 * (y + 0.5), r * 0.14, 0, TAU); g.fill(); }
      g.restore(); break;
    case 'check': iconClip(g, r, C(7)); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? C(0) : C(7); g.fillRect(-r + r * 0.5 * x, -r + r * 0.5 * y, r * 0.5 + 0.5, r * 0.5 + 0.5); } g.restore(); break;
    case 'rainbow': iconClip(g, r, C(7)); stripesH(g, r, [0, 1, 2, 3, 4, 5, 6], 7); g.restore(); break;
    case 'hstripe': iconClip(g, r, C(7)); stripesH(g, r, [4, 7, 1], 3); g.restore(); break;
    default: { // endings: a little hanging cloth
      iconClip(g, r, col(WALL, 1.05)); g.restore();
      if (id === 'end_rainbow') { for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(0, r * 0.5, r * (0.95 - k * 0.1), Math.PI, TAU); g.strokeStyle = C(k); g.lineWidth = r * 0.1; g.stroke(); } }
      miniCloth(g, r * 0.85, (x, y, w, h) => {
        const wav = id === 'end_wobbly';
        for (let k = 0; k < 5; k++) {
          g.fillStyle = C([0, 2, 4, 1, 6][k]);
          if (wav) { g.beginPath(); g.moveTo(x, y + h * k / 5); for (let u = 0; u <= 1.001; u += 0.25) g.lineTo(x + w * u, y + h * k / 5 + Math.sin(u * 7 + k) * h * 0.05); g.lineTo(x + w, y + h * (k + 1) / 5 + 1); g.lineTo(x, y + h * (k + 1) / 5 + 1); g.fill(); }
          else g.fillRect(x, y + h * k / 5, w, h / 5 + 0.5);
        }
        if (id === 'end_lace') { g.fillStyle = col(WALL, 1.05); for (let k = 0; k < 5; k++) { g.fillRect(x + w * (k + 0.2) / 5, y + h * 0.4, w * 0.11, h * 0.2); } }
      });
      if (id === 'end_great') starAt(g, r * 0.55, -r * 0.55, r * 0.42, '#ffe27a');
      if (id === 'end_knot') { g.fillStyle = C(0); g.beginPath(); g.ellipse(-r * 0.55, -r * 0.42, r * 0.2, r * 0.11, -0.5, 0, TAU); g.ellipse(-r * 0.25, -r * 0.42, r * 0.2, r * 0.11, 0.5, 0, TAU); g.fill(); }
    }
  }
  // stitched rim
  g.beginPath(); g.arc(0, 0, r, 0, TAU);
  g.lineWidth = Math.max(1, r * 0.08); g.strokeStyle = 'rgba(70,46,24,0.7)'; g.stroke();
  g.setLineDash([r * 0.15, r * 0.12]); g.lineWidth = Math.max(0.8, r * 0.05); g.strokeStyle = 'rgba(255,246,226,0.8)';
  g.beginPath(); g.arc(0, 0, r * 0.86, 0, TAU); g.stroke(); g.setLineDash([]);
}
function iconSprite(id) {
  if (!A.icons) A.icons = {};
  if (!A.icons[id]) {
    const r = A.iconR, s = r * 2 + 6;
    const [c, g] = mkS(s, s, DPR);
    g.translate(s / 2, s / 2);
    drawIcon(g, id, r);
    A.icons[id] = { c, s };
  }
  return A.icons[id];
}
function buildBoard() {
  const B = L.book;
  const pad = B.side ? 10 : 4;
  const w = B.w + pad * 2, h = B.h + pad * 2 + (B.side ? B.cell * 1.7 : 0);
  const [c, g] = mkS(w, h, DPR);
  g.translate(pad - B.x, pad - B.y);
  if (B.side) {
    // a linen board hung on the wall
    g.fillStyle = 'rgba(30,14,4,0.22)'; roundRect(g, B.x + 4, B.y + 6, B.w, B.h, 10); g.fill();
    g.fillStyle = '#e6dcc6'; roundRect(g, B.x, B.y, B.w, B.h, 10); g.fill();
    g.lineWidth = 3; g.strokeStyle = col(WOOD, 0.95); g.stroke();
    g.setLineDash([5, 4]); g.lineWidth = 1; g.strokeStyle = 'rgba(120,90,60,0.45)';
    roundRect(g, B.x + 6, B.y + 6, B.w - 12, B.h - 12, 7); g.stroke(); g.setLineDash([]);
  }
  for (const id of RESULTS) {
    const s = bookSlot(id);
    if (BOOK.shown[id]) {
      const sp = iconSprite(id);
      const k = s.r / A.iconR;
      g.drawImage(sp.c, s.x - sp.s * k / 2, s.y - sp.s * k / 2, sp.s * k, sp.s * k);
    } else {
      g.beginPath(); g.arc(s.x, s.y, s.r * 0.86, 0, TAU);
      g.fillStyle = B.side ? 'rgba(120,90,60,0.08)' : 'rgba(255,240,210,0.07)'; g.fill();
      g.setLineDash([s.r * 0.2, s.r * 0.18]); g.lineWidth = Math.max(1, s.r * 0.07);
      g.strokeStyle = B.side ? 'rgba(120,90,60,0.4)' : 'rgba(255,240,210,0.3)'; g.stroke(); g.setLineDash([]);
    }
  }
  if (B.side && BOOK.cloths.length) { // the cloths woven before, in miniature
    const n = BOOK.cloths.length, cw = Math.min(B.w / 6.5, B.cell * 0.55), y0 = B.y + B.h + B.cell * 0.35;
    g.strokeStyle = col(WOOD_D, 0.9); g.lineWidth = 2;
    g.beginPath(); g.moveTo(B.x + 4, y0); g.lineTo(B.x + B.w - 4, y0); g.stroke();
    BOOK.cloths.forEach((cl, k) => {
      const x = B.x + B.w * (k + 0.5) / 6 - cw / 2, ch = cw * 1.35;
      const cols = cl.cols || [7];
      for (let j = 0; j < 6; j++) {
        g.fillStyle = col(COLORS[clamp(cols[j % cols.length] | 0, 0, 8)]);
        if (cl.e === 'wobbly') { g.save(); g.translate(Math.sin(j) * 1.5, 0); }
        g.fillRect(x, y0 + 2 + ch * j / 6, cw, ch / 6 + 0.5);
        if (cl.e === 'wobbly') g.restore();
      }
      if (cl.e === 'lace') { g.fillStyle = '#e6dcc6'; g.fillRect(x + cw * 0.2, y0 + 2 + ch * 0.45, cw * 0.6, ch * 0.1); }
      if (cl.e === 'great') starAt(g, x + cw, y0 + 4, cw * 0.32, '#ffd75a');
      g.strokeStyle = '#efe6d2'; g.lineWidth = 1;
      for (let j = 0; j < 3; j++) { const fx = x + cw * (j + 0.5) / 3; g.beginPath(); g.moveTo(fx, y0 + 2 + ch); g.lineTo(fx, y0 + ch + cw * 0.3); g.stroke(); }
    });
  }
  // the board lives on its own small canvas element: the compositor shows it, no per-frame cost
  bkc.width = c.width; bkc.height = c.height;
  bkc.getContext('2d').drawImage(c, 0, 0);
  bkc.style.left = (B.x - pad) + 'px'; bkc.style.top = (B.y - pad) + 'px';
  bkc.style.width = w + 'px'; bkc.style.height = h + 'px';
  A.board = { x: B.x - pad, y: B.y - pad, w, h };
  A.boardDirty = false;
}
let boardOp = -1;
function drawBoard() {
  if (A.boardDirty || !A.board) buildBoard();
  const op = S.phase === 'reset' ? Math.round((1 - sstep(S.pt / 0.6)) * 20) / 20 : 1;
  if (op !== boardOp) { boardOp = op; bkc.style.opacity = String(op); }
}
function drawPops() {
  for (const p of S.pops) {
    const sp = iconSprite(p.id);
    let x = p.x, y = p.y - L.br * 0.8, s = 1, a = 1;
    const appear = easeOut(clamp(p.t / 0.35, 0, 1));
    s = appear * (1 + 0.15 * Math.sin(clamp(p.t / 0.5, 0, 1) * Math.PI));
    y -= p.t * 12;
    if (p.isNew) {
      const u = easeIO(clamp((p.t - 1.0) / 0.7, 0, 1));
      x = lerp(x, p.tx, u); y = lerp(y, p.ty, u);
      s = lerp(s * 1.15, p.tr / A.iconR, u);
      if (p.t > 0.3 && p.t < 1.0) { // halo
        ctx.globalAlpha = 0.35 * (1 - Math.abs(p.t - 0.65) / 0.35);
        ctx.fillStyle = 'rgba(255,246,214,1)';
        ctx.beginPath(); ctx.arc(x, y, A.iconR * 1.6 * s, 0, TAU); ctx.fill();
      }
    } else {
      s *= 0.75;
      a = 1 - sstep((p.t - 0.9) / 0.4);
    }
    ctx.globalAlpha = a;
    ctx.drawImage(sp.c, x - sp.s * s / 2, y - sp.s * s / 2, sp.s * s, sp.s * s);
  }
  ctx.globalAlpha = 1;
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
  if (!SKIP.board) drawBoard();
  if (M.on && S.ending) drawEndingBack();
  if (S.loomA > 0.001 && !SKIP.loom) drawLoomScene();
  if (M.on && !SKIP.mesh) drawHanging();
  if (!SKIP.dust) drawDust();
  if (S.loomA > 0.001 && !SKIP.basket) drawBasket(S.loomA);
  if (S.drop && S.loomA > 0.001) { ctx.globalAlpha = S.loomA; drawDroppedYarn(); drawShuttle(); ctx.globalAlpha = 1; }
  if (S.tangle && S.loomA > 0.001) drawTangle();
  drawFly();
  drawBits();
  drawGlints();
  if (S.hintA > 0.01) drawHint();
  drawPops();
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
  if (!SKIP.shuttle && !S.drop) drawShuttle();
  ctx.globalAlpha = warpA;
  if (!SKIP.threads) drawThreads(frontPar, topY, botY, false);
  if (S.broken) drawBroken(topY, botY);
  if (S.knots.length) drawKnots(botY);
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
  const bonk = S.reedBonk > 0 ? -Math.sin(S.reedBonk * Math.PI * 3) * L.gap * 0.8 * S.reedBonk : 0;
  if (!SKIP.reed) {
    if (S.reedOff) {
      const ro = S.reedOff, pw = L.innerW + rd.ext * 2;
      const px = ro.side < 0 ? L.innerL - rd.ext + pw : L.innerL - rd.ext, py = S.reedB - L.reedH * 0.5;
      ctx.save(); ctx.translate(px, py); ctx.rotate((ro.side < 0 ? -1 : 1) * ro.ang);
      ctx.drawImage(rd.c, ro.side < 0 ? -pw : 0, -L.reedH * 0.5 - rd.pad, rd.c.width / DPR, rd.c.height / DPR);
      ctx.restore();
    } else blit(rd.c, L.innerL - rd.ext, S.reedB - L.reedH - rd.pad + bonk);
  }
  ctx.globalAlpha = warpA;
  const hd = A.heddle;
  S.heddle += ((S.shed ? 1 : 0) - S.heddle) * 0.25;
  const kick = S.heddleKick > 0 ? -Math.sin(S.heddleKick * Math.PI * 2) * L.gap * 0.5 * S.heddleKick : 0;
  if (!SKIP.reed) blit(hd.c, L.innerL - hd.ext, L.heddleY - hd.pad - hd.rr + S.heddle * L.gap * 0.18 + kick);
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
  const bi = S.broken ? S.broken.i : -1;
  const slack = S.slackVis > 0.05 ? S.slackVis : 0; // a loose cloth: the warp goes lazy and wavy
  for (let i = par; i < L.N; i += 2) {
    if (i === bi) continue;
    const x = warpX(i);
    const d = vibA[i] * Math.sin(vibP[i]) + (slack ? slack * 0.9 * Math.sin(S.T * 1.7 + i * 0.55) : 0);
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
function yarnStrokeCode(p, code, w) {
  const cs = yarnCols(code);
  yarnStroke(p, COLORS[cs[0]], w);
  if (cs.length > 1) { // twisted / dyed yarn: the other colours run along it
    const seg = w * 1.3, n = cs.length - 1;
    ctx.lineWidth = w * 0.72; ctx.lineCap = 'butt';
    for (let k = 1; k < cs.length; k++) {
      ctx.setLineDash([seg, seg * n]); ctx.lineDashOffset = -seg * k;
      ctx.strokeStyle = col(COLORS[cs[k]]); ctx.stroke(p);
    }
    ctx.setLineDash([]); ctx.lineDashOffset = 0; ctx.lineCap = 'round';
  }
}
function drawWeft() {
  const sh = S.sh;
  if (sh.alpha <= 0.02 || S.drop) return;
  const fy = fell();
  const w = L.rowH * 0.95;
  const prevY = S.rows.length ? fy + L.rowH * 0.5 : L.clothBot - L.rowH * 0.2;
  const p = new Path2D();
  if (!S.weft.on) {
    if (S.phase === 'hand' && S.yarn <= 0 && !pendingSwap()) return; // nothing left on the bobbin
    // tail of yarn from the selvedge to the resting shuttle
    const sx = sh.side < 0 ? L.warpL - L.gap * 0.15 : L.warpR + L.gap * 0.15;
    p.moveTo(sx, prevY);
    p.quadraticCurveTo(sx + sh.side * L.gap * 0.8, prevY - L.gap * 0.2, sh.x - sh.side * L.shL * 0.1, sh.y);
    yarnStrokeCode(p, S.shCol, w * 0.8);
    return;
  }
  if (S.weft.empty) return;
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
  const half = S.weft.half;
  const endX = half ? S.weft.halfX : (dir > 0) ? Math.min(sh.x, farX) : Math.max(sh.x, farX);
  p.moveTo(sx, prevY);
  p.quadraticCurveTo(sx + dir * L.gap * 0.6, wy, sx + dir * L.gap * 1.6, wy);
  // gentle arcs ("bubbles") that the reed flattens
  const x1 = sx + dir * L.gap * 1.6;
  const span = (endX - x1) * dir;
  if (span > 0) {
    const segs = 18;
    const bub = L.gap * 0.45 * (1 - flat) * (S.sh.moving || S.sh.drag ? 0.4 : 1) * (S.weft.hurried ? 0.3 : 1);
    for (let k = 1; k <= segs; k++) {
      const u = k / segs;
      const x = x1 + dir * span * u;
      p.lineTo(x, wy - bub * Math.abs(Math.sin(u * Math.PI * 2.5)));
    }
  }
  if (half) p.quadraticCurveTo(endX, wy - L.gap * 2.5, sh.x + dir * L.shL * 0.1, sh.y); // comes back out between the ends
  else if ((dir > 0 && sh.x > farX) || (dir < 0 && sh.x < farX)) p.lineTo(sh.x - dir * L.shL * 0.08, sh.y);
  yarnStrokeCode(p, S.weft.c, w);
}
function drawDroppedYarn() {
  const d = S.drop, sh = S.sh;
  if (d.pick > 0.5) return;
  const fy = fell(), prevY = S.rows.length ? fy + L.rowH * 0.5 : L.clothBot - L.rowH * 0.2;
  const p = new Path2D();
  p.moveTo(d.fx, prevY);
  p.quadraticCurveTo((d.fx + sh.x) / 2, Math.max(prevY, sh.y) + L.gap * 3, sh.x, sh.y);
  yarnStrokeCode(p, S.weft.c, L.rowH * 0.7);
}
function drawShuttle() {
  const sh = S.sh;
  if (sh.alpha <= 0.02) return;
  const sp = A.shBase;
  const a0 = ctx.globalAlpha;
  ctx.globalAlpha = a0 * sh.alpha;
  const moving = sh.moving || sh.drag;
  const x = sh.x + (sh.bump > 0 ? -sh.side * Math.sin(sh.bump * Math.PI) * L.gap * 1.6 : 0), y = sh.y;
  if (moving && S.phase === 'turn') {
    // motion trail
    const v = sh.x - sh.prevX;
    for (let k = 3; k >= 1; k--) {
      ctx.globalAlpha = a0 * sh.alpha * 0.12 * (4 - k) / 3;
      blit(sp.c, x - v * k * 0.9 - sp.w / 2, y - sp.pad - L.shH / 2);
    }
    ctx.globalAlpha = a0 * sh.alpha;
  }
  // glow while waiting for a touch
  if (S.hintA > 0.01 && !S.hintTap) {
    const pulse = 0.5 + 0.5 * Math.sin(S.T * 5);
    ctx.save();
    ctx.globalAlpha = a0 * S.hintA * (0.25 + 0.25 * pulse);
    const rg = ctx.createRadialGradient(x, y, L.shH * 0.4, x, y, L.shL * 0.62);
    rg.addColorStop(0, 'rgba(255,244,210,1)'); rg.addColorStop(1, 'rgba(255,244,210,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.ellipse(x, y, L.shL * 0.62, L.shH * 2.2, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
  const ang = sh.ang + (S.tangle ? 0.09 + Math.sin(S.T * 22) * 0.06 * S.tangle.shake : 0);
  const amt = S.phase === 'hand' ? clamp(S.yarnVis / CAP, 0, 1) : 1;
  const bs = amt > 0.03 ? getBob(S.shCol) : null;
  if (ang) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    ctx.drawImage(sp.c, -sp.w / 2, -sp.pad - L.shH / 2, sp.c.width / DPR, sp.c.height / DPR);
    if (bs) { const bh = bs.h * (0.3 + 0.7 * amt); ctx.drawImage(bs.c, -bs.w / 2, -bh / 2, bs.w, bh); }
    ctx.restore();
  } else {
    blit(sp.c, x - sp.w / 2, y - sp.pad - L.shH / 2);
    if (bs) { const bh = bs.h * (0.3 + 0.7 * amt); ctx.drawImage(bs.c, x - bs.w / 2, y - bh / 2, bs.w, bh); }
  }
  ctx.globalAlpha = a0;
}
function drawTangle() {
  const tg = S.tangle;
  const rr = rng(tg.seed);
  const sz = Math.max(L.gap, 9) * (1.6 + tg.n * 0.55) * (1 + Math.sin(S.T * 3) * 0.04);
  const cs = yarnCols(tg.c);
  const x = tg.x + Math.sin(S.T * 22) * tg.shake * 3, y = tg.y - L.gap * 0.3;
  ctx.globalAlpha = S.loomA * 0.2;
  ctx.fillStyle = '#2a1608';
  ctx.beginPath(); ctx.ellipse(x + 4, y + sz * 0.5, sz * 0.8, sz * 0.25, 0, 0, TAU); ctx.fill();
  ctx.globalAlpha = S.loomA;
  ctx.lineCap = 'round';
  const loops = 5 + tg.n * 3;
  for (let k = 0; k < loops; k++) {
    const a = rr() * TAU, d = rr() * sz * 0.45, rot = rr() * TAU + S.T * 0.4 * (rr() - 0.5);
    const cc = COLORS[cs[k % cs.length]];
    const ex = sz * (0.32 + rr() * 0.35), ey = sz * (0.16 + rr() * 0.2);
    ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, ex, ey, rot, 0, TAU);
    ctx.lineWidth = Math.max(2, L.rowH * 0.5); ctx.strokeStyle = col(cc, 0.55); ctx.stroke();
    ctx.lineWidth = Math.max(1.4, L.rowH * 0.32); ctx.strokeStyle = col(cc, 1.08); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
function drawBits() {
  if (!S.bits.length) return;
  for (const b of S.bits) {
    ctx.globalAlpha = (1 - sstep((b.t - b.life * 0.6) / (b.life * 0.4))) * S.loomA;
    if (b.kind === 'curl') {
      ctx.beginPath(); ctx.arc(b.x, b.y, L.gap * 0.6, b.rot, b.rot + 4.5);
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.5, L.rowH * 0.35); ctx.strokeStyle = col(COLORS[b.c]); ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(250,246,236,0.9)';
      ctx.beginPath(); ctx.arc(b.x, b.y, L.gap * (0.2 + 0.25 * b.t / b.life), 0, TAU); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}
function drawBroken(y0, y1) {
  const b = S.broken, x = warpX(b.i), t = L.thread, gp = L.gap;
  const tie = b.tie < 0 ? 0 : easeIO(b.tie);
  const wob = Math.sin(b.t * 6) * Math.exp(-b.t * 1.5) * gp * 0.8 + Math.sin(S.T * 2.2) * gp * 0.12;
  const g1 = gp * 2.2 * (1 - tie), curl = gp * 1.2 * (1 - tie);
  const p = new Path2D();
  p.moveTo(x, y0); p.lineTo(x, b.y - g1 - gp); p.quadraticCurveTo(x, b.y - g1, x + curl + wob, b.y - g1 + gp * 0.4 * (1 - tie));
  p.moveTo(x, y1); p.lineTo(x, b.y + g1 + gp); p.quadraticCurveTo(x, b.y + g1, x - curl - wob, b.y + g1 - gp * 0.4 * (1 - tie));
  ctx.lineCap = 'round';
  ctx.lineWidth = t * 2.6; ctx.strokeStyle = 'rgba(70,46,24,0.45)'; ctx.stroke(p);
  ctx.lineWidth = t * 1.4; ctx.strokeStyle = '#fbf8f0'; ctx.stroke(p);
  if (tie < 0.9) { // fluffy frayed tips
    for (const sgn of [1, -1]) {
      const tx = x + sgn * (curl + wob), ty = b.y - sgn * (g1 - gp * 0.4 * (1 - tie));
      ctx.fillStyle = 'rgba(70,46,24,0.3)'; ctx.beginPath(); ctx.arc(tx + 0.8, ty + 1, t * 2.8, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(253,250,242,0.95)'; ctx.beginPath(); ctx.arc(tx, ty, t * 2.5, 0, TAU); ctx.fill();
    }
  }
  if (tie > 0) { // a knot being tied, with a little spinning loop
    ctx.fillStyle = '#fbf7ee';
    ctx.beginPath(); ctx.arc(x, b.y, t * 1.7 * tie, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,250,240,0.9)'; ctx.lineWidth = t * 0.8;
    ctx.beginPath(); ctx.ellipse(x, b.y, gp * 0.7 * tie, gp * 0.35 * tie, b.tie * 9, 0, TAU); ctx.stroke();
  }
}
function drawKnots(fy) {
  for (const k of S.knots) {
    const y = knotY(k);
    if (y > fy - 2) continue;
    const x = warpX(k.i) + vibA[k.i] * Math.sin(vibP[k.i]) * 0.7;
    ctx.fillStyle = 'rgba(60,40,20,0.35)'; ctx.beginPath(); ctx.arc(x + 0.7, y + 0.9, L.thread * 1.8, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fbf7ee'; ctx.beginPath(); ctx.arc(x, y, L.thread * 1.7, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#f3ecdc'; ctx.lineWidth = L.thread * 0.7;
    ctx.beginPath(); ctx.ellipse(x - L.gap * 0.28, y - L.thread, L.gap * 0.26, L.thread * 0.9, -0.4, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x + L.gap * 0.28, y - L.thread, L.gap * 0.26, L.thread * 0.9, 0.4, 0, TAU); ctx.stroke();
  }
}
function drawClothInLoom() {
  const n = S.rows.length;
  if (!n) return;
  const fy = fell();
  const h = n * L.rowH + L.rowH * 0.6;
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
  const wantYarn = S.phase === 'hand' && S.yarn <= 0 && !pendingSwap();
  let hold = null;
  if (S.phase === 'hand') for (const id in S.ptr) { const p = S.ptr[id]; if (p.kind === 'ball' && !p.long && p.moved < 18 && p.ball >= 0) hold = p; }
  for (let i = 0; i < NBALL; i++) {
    const b = L.balls[i], sp = A.balls[i];
    let lift = 0;
    if (S.hop[i] > 0) lift = Math.sin(clamp(S.hop[i] / 0.45, 0, 1) * Math.PI) * L.br * 0.5;
    if (i === S.cur && (S.phase === 'hand' || S.phase === 'intro')) lift += L.br * 0.16;
    if (wantYarn) lift += Math.max(0, Math.sin(S.T * 6 - i * 0.7)) * L.br * 0.18; // "pick me!"
    blit(sp.c, b.x - sp.w / 2, b.y - sp.w / 2 - lift);
  }
  if (hold && S.T - hold.t > 0.12) { // a long press winds a rainbow-dyed yarn
    const b = L.balls[hold.ball], u = clamp((S.T - hold.t - 0.12) / 0.53, 0, 1);
    ctx.lineWidth = Math.max(3, L.br * 0.16); ctx.lineCap = 'round';
    for (let k = 0; k < 7; k++) {
      const a0 = -Math.PI / 2 + TAU * u * k / 7, a1 = -Math.PI / 2 + TAU * u * (k + 1) / 7;
      ctx.beginPath(); ctx.arc(b.x, b.y - L.br * 0.16, L.br * 1.18, a0, a1); ctx.strokeStyle = col(COLORS[k]); ctx.stroke();
    }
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
  if (S.hintTap) { // tap here to put it right
    const x = S.hintTap[0], y = S.hintTap[1];
    const cyc = 1.1, t = (S.T % cyc) / cyc;
    const press = t > 0.3 && t < 0.62;
    const a = S.hintA;
    if (press) {
      ctx.globalAlpha = a * 0.5; ctx.fillStyle = 'rgba(255,250,235,1)';
      ctx.beginPath(); ctx.arc(x, y, L.br * 0.35, 0, TAU); ctx.fill();
      ctx.globalAlpha = a * 0.4; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,250,235,1)';
      ctx.beginPath(); ctx.arc(x, y, L.br * (0.45 + 0.6 * (t - 0.3)), 0, TAU); ctx.stroke();
    }
    drawHandShape(x + 4, y + (press ? 2 : -14 * Math.sin(t * Math.PI)), clamp(L.br / 40, 0.6, 1.3), a * 0.92);
    ctx.globalAlpha = 1;
    return;
  }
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
// the wall behind the finished cloth, depending on how it turned out
function drawEndingBack() {
  const a = S.phase === 'reset' ? 1 - sstep(S.pt / 0.8) : S.bgMix;
  if (a < 0.01) return;
  const v = M.view, cw = M.cw * v.s, ch = M.ch * v.s;
  if (S.endMods.rainbow) {
    ctx.globalAlpha = a * 0.2;
    const lw = Math.max(8, cw * 0.045);
    ctx.lineWidth = lw;
    for (let k = 0; k < 7; k++) {
      ctx.beginPath(); ctx.arc(v.cx, v.cy + ch * 0.1, cw * 0.62 + (6 - k) * lw * 0.95, Math.PI * 1.06, Math.PI * 1.94);
      ctx.strokeStyle = col(COLORS[k]); ctx.stroke();
    }
  }
  if (S.ending === 'lace') { // sunlight through the holes of the lacy cloth
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 16; k++) {
      const u = (k * 0.618 + Math.sin(S.T * 0.3 + k) * 0.02) % 1, w = ((k * 0.382) % 1);
      const x = v.cx - cw * 0.45 + cw * 0.95 * u + cw * 0.06, y = v.cy - ch * 0.4 + ch * w + ch * 0.08;
      ctx.globalAlpha = a * (0.06 + 0.05 * Math.sin(S.T * 1.3 + k * 2));
      ctx.fillStyle = 'rgba(255,236,190,1)';
      ctx.beginPath(); ctx.ellipse(x, y, L.gap * 1.6 * v.s, L.gap * 1.1 * v.s, 0, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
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
  if (S.endMods && S.endMods.knots) { // the knots that were tied become red bows on the rod
    const bs = M.rodR * v.s;
    for (const bx of [rx0 + M.rodExt * v.s * 0.45, rx1 - M.rodExt * v.s * 0.45]) {
      ctx.fillStyle = col(COLORS[0]);
      ctx.beginPath(); ctx.ellipse(bx - bs * 1.3, rodY - bs * 0.3, bs * 1.4, bs * 0.75, -0.4, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(bx + bs * 1.3, rodY - bs * 0.3, bs * 1.4, bs * 0.75, 0.4, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(bx, rodY); ctx.lineTo(bx - bs * 0.9, rodY + bs * 3); ctx.lineTo(bx - bs * 0.2, rodY + bs * 2.8); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(bx, rodY); ctx.lineTo(bx + bs * 0.9, rodY + bs * 3); ctx.lineTo(bx + bs * 0.2, rodY + bs * 2.8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = col(COLORS[0], 0.75); ctx.beginPath(); ctx.arc(bx, rodY - bs * 0.2, bs * 0.6, 0, TAU); ctx.fill();
    }
  }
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
    const sway = Math.sin(S.T * 1.3 + g0 * 0.3) * len * (S.ending === 'wobbly' ? 0.2 : 0.06);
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
function onReed(x, y) {
  if (x < L.innerL - L.post || x > L.innerR + L.post) return false;
  if (S.reedOff) return Math.abs(y - (S.reedB - L.reedH * 0.5)) < L.reedH + (L.innerW + L.post) * 0.16;
  return y > S.reedB - L.reedH - L.gap * 1.2 && y < S.reedB + L.gap * 0.5;
}
function onHeddle(x, y) {
  return x > L.innerL - L.post && x < L.innerR + L.post && y > L.heddleY - L.gap * 1.6 && y < L.heddleY + L.gap * 3.4;
}
function strum(x0, y0, x1, y1, speed) {
  if (S.phase !== 'hand' && S.phase !== 'turn' && S.phase !== 'intro') return;
  const fy = fell();
  const ym = (y0 + y1) / 2;
  if (ym < L.topBarY || ym > fy) return;
  const a = Math.min(x0, x1), b = Math.max(x0, x1);
  const i0 = Math.max(0, Math.ceil((a - L.warpL) / L.gap - 0.5)), i1 = Math.min(L.N - 1, Math.floor((b - L.warpL) / L.gap - 0.5));
  for (let i = i0; i <= i1; i++) {
    if (S.broken && S.broken.i === i) continue;
    vibA[i] = Math.max(vibA[i], 3.2);
    sPluck(penta(4 + Math.round(i / L.N * 9)), (warpX(i) / W - 0.5) * 1.4);
    // やりすぎ: strumming hard again and again snaps an end
    if (S.phase !== 'intro' && S.strain.length === L.N) {
      S.strain[i] += clamp((speed - 350) / 1400, 0.04, 1.3);
      if (S.strain[i] > 4 && !S.broken) breakWarp(i, ym);
    }
  }
}
function requestPass() {
  S.tapLog.push(S.T);
  while (S.tapLog.length && S.T - S.tapLog[0] > 1.4) S.tapLog.shift();
  if (S.reedOff) { bumpShuttle(); return; } // the reed hangs in the way: コツン
  if (S.tangle || S.drop) return;
  if (handDone()) { S.queue = 0; return; } // the loom is about to take over
  if (S.tapLog.length >= 6 && S.yarn > 0) { // far too fast: the yarn gets in a tangle
    S.tapLog.length = 0;
    const sh = S.sh;
    if (sh.moving && !sh.returning && S.weft.on && !S.weft.empty && sh.p < 0.8) S.tangleAt = Math.max(sh.p + 0.05, 0.25);
    else if (!busy() && !S.weft.on) startPass(0.45, { tangle: true, hurried: true });
    else { S.queue = Math.max(S.queue, 1); S.queueTangle = true; }
    return;
  }
  if (!busy() && !S.weft.on) startPass(0.62, { tap: true });
  else if (S.queue < 2) S.queue++; // tapped again before the reed is back: a hurried pick
}
function timeToHit() {
  const b = S.beat, sh = S.sh;
  if (b.on && !b.hit) return b.down - b.t;
  if (b.on && b.hit) return -(b.t - b.down);
  if (sh.moving && !sh.returning) return (1 - sh.p) * sh.dur + 0.1;
  return null;
}
function onDown(e) {
  e.preventDefault();
  audioInit();
  const x = e.clientX, y = e.clientY;
  const p = S.ptr[e.pointerId] = { x, y, x0: x, y0: y, t: S.T, tm: performance.now(), kind: null, moved: 0, rub: 0 };
  S.lastInput = S.T;
  if (S.phase === 'intro') startHand();
  if (S.phase === 'hand' || S.phase === 'turn') {
    // putting a mishap right comes first
    if (S.tangle && Math.hypot(x - S.tangle.x, y - S.tangle.y) < Math.max(L.br * 1.8, L.shL * 0.6)) { p.kind = 'tangle'; untangleStep(); return; }
    if (S.drop && S.drop.landed && !S.drop.pick && Math.hypot(x - S.sh.x, y - S.sh.y) < Math.max(L.br * 1.8, L.shL * 0.7)) { pickShuttle(); return; }
    if (S.reedOff && !S.reedOff.fix && onReed(x, y)) { fixReed(); return; }
    if (S.broken && S.broken.tie < 0 && Math.abs(x - warpX(S.broken.i)) < Math.max(L.gap * 3.5, 28) && Math.abs(y - S.broken.y) < L.gap * 9) { tieKnot(); return; }
  }
  if (S.phase === 'hand') {
    const bi = ballAt(x, y);
    if (bi >= 0) { p.kind = 'ball'; p.ball = bi; tapBall(bi); return; }
    if (onHeddle(x, y)) { p.kind = 'heddle'; heddleTap(); return; }
    if (!S.reedOff && onReed(x, y)) { p.kind = 'reed'; return; }
    const sh = S.sh;
    const near = Math.abs(x - sh.x) < L.shL * 0.65 && Math.abs(y - sh.y) < Math.max(L.br * 1.2, L.shH * 3);
    if (near && !busy() && !blocked() && !S.weft.on) { p.kind = 'shuttle'; grabShuttle(e.pointerId, x); return; }
    requestPass();
  } else if (S.phase === 'turn') {
    const bi = ballAt(x, y);
    if (bi >= 0) { p.kind = 'ball'; p.ball = bi; p.long = true; S.override = { c: bi, n: 4 }; S.hop[bi] = 0.001; sNote(penta(bi + 5), 0.08, 1.0, x / W - 0.5); return; }
    if (onHeddle(x, y)) { p.kind = 'heddle'; S.override = { c: C_GAP, n: 1 }; S.heddleKick = 0.6; sClack(0.1); return; }
    if (blocked()) return;
    const tth = timeToHit();
    if (tth !== null && tth > -0.1 && tth < 0.2) { // in time with the reed: トン！ a tight, shining row
      S.turnNextQ = 2;
      for (let k = 0; k < 4; k++) S.glints.push({ x: x + (R() - 0.5) * 50, y: y + (R() - 0.5) * 50, t: R() * 0.1, s: 0.9 + R() * 0.6 });
      sNote(penta(10 + ((S.turnK % 5) | 0)), 0.06, 0.7, x / W - 0.5);
      return;
    }
    S.boost = 1.2; S.frenzy.push(S.T);
    for (let k = 0; k < 3; k++) S.glints.push({ x: x + (R() - 0.5) * 40, y: y + (R() - 0.5) * 40, t: R() * 0.2, s: 0.8 + R() * 0.6 });
    sNote(penta(5 + ((R() * 8) | 0)), 0.05, 0.8, x / W - 0.5);
    if (frenzyCount() >= 6 && !S.tangle) { // 速く織りすぎ → the yarn tangles
      S.frenzy.length = 0;
      if (S.sh.moving && !S.sh.returning && S.weft.on && S.sh.p < 0.8) S.tangleAt = Math.max(S.sh.p + 0.05, 0.25);
      else S.tangleNext = true;
    }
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
  const now = performance.now();
  const dtm = Math.max(4, now - p.tm) / 1000;
  const dist = Math.hypot(x - p.x, y - p.y);
  p.moved += dist; p.tm = now;
  const sh = S.sh;
  if (sh.drag && sh.dragId === e.pointerId) {
    const lo = Math.min(sh.from, sh.to), hi = Math.max(sh.from, sh.to);
    sh.target = clamp(x + sh.grabDX, lo, hi);
    sh.vel = sh.vel * 0.5 + Math.abs(x - p.x) / dtm * 0.5;
  } else if (p.kind === 'tangle') {
    if (S.tangle) { p.rub += dist; if (p.rub > 60) { p.rub = 0; untangleStep(); } } // rubbing loosens it too
  } else if (p.kind === 'reed') {
    if (p.y0 - y > L.gap * 2.4) { p.y0 = y; p.unw = true; unweave(); } // pulled the wrong way: the last pick comes out
    else if (y - p.y0 > L.gap * 2.4 && !p.beat) { p.beat = true; reedTap(); }
  } else if (p.kind !== 'ball' && p.kind !== 'heddle') strum(p.x, p.y, x, y, dist / dtm);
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
  if (p.kind === 'reed' && !p.unw && !p.beat && p.moved < 24 && S.phase === 'hand') reedTap(); // トン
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
  if (S.strain && S.strain.length !== L.N) S.strain = new Float32Array(L.N);
  setRowH();
  buildAssets();
  const sh = S.sh;
  sh.x = sh.side < 0 ? L.restL : L.restR; sh.y = shY(); sh.moving = false; sh.drag = false;
  if (S.weft.on && !S.beat.on) { S.weft.on = false; S.weft.half = null; }
  if (S.tangle) { S.tangle.x = sh.x; S.tangle.y = sh.y; }
  if (S.drop) { S.drop = null; sh.ang = 0; }
  if (S.broken) S.broken.y = clamp(S.broken.y, L.heddleY + L.gap * 5, fell() - L.gap * 4);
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
  requestAnimationFrame(frame); // keep the loop alive whatever happens below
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
  BOOK, RESULTS, timeToHit, fell, warpX,
  clearBook() { for (const k in BOOK.found) delete BOOK.found[k]; for (const k in BOOK.shown) delete BOOK.shown[k]; BOOK.cloths.length = 0; BOOK.n = 0; saveBook(true); A.boardDirty = true; },
};
})();
