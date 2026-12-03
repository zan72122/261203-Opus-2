/*
 * f56 クラドニ図形 (Chladni figures)
 * 黒い金属板の上の白い砂。叩くと鳴り、砂が跳ね、共鳴すると砂が節線に集まって模様になる。
 * 描画は素の Canvas 2D のみ。音は Web Audio で合成。
 *
 * レイヤー構成（重さ対策）:
 *   #bg   : 台・板・中央ボルト（静的。リサイズ時と砂がこぼれた時だけ描く）
 *   #sand : 砂（ImageData に直接ピクセルを書き、動いた時だけ putImageData）
 *   #ui   : 音板（鉄琴）・ヒント・きらめき（動きがある時だけ描く）
 */
'use strict';
(function () {
  const TAU = Math.PI * 2;
  const Q = new URLSearchParams(location.search);

  // ---------- 乱数（高速 xorshift） ----------
  let seed = ((Date.now() ^ 0x5bd1e995) >>> 0) || 1;
  if (Q.has('seed')) seed = (parseInt(Q.get('seed'), 10) >>> 0) || 1;
  function rnd() {
    seed ^= seed << 13; seed >>>= 0;
    seed ^= seed >>> 17;
    seed ^= seed << 5; seed >>>= 0;
    return seed / 4294967296;
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // ---------- 板の振動モード ----------
  // 自由端の正方形板（中心支持）の近似固有関数:
  //   phi(p,q) = cos(p*pi*X)cos(q*pi*Y) + cos(q*pi*X)cos(p*pi*Y),  X,Y ∈ [-1,1]
  // 周波数の近いモード同士が混ざると、実物の写真に近い「星」「花」形になる。
  // 低い音ほど単純、高い音ほど複雑（板の曲げ振動は周波数 ∝ p²+q²）。
  const MODES = [
    { t: [[1, 2, 1]],              f: 196.00 }, // G3  輪と菱形
    { t: [[0, 4, 1], [2, 3, -1]],  f: 261.63 }, // C4  四つ葉
    { t: [[2, 3, 1], [1, 4, -1]],  f: 293.66 }, // D4  花びら4枚
    { t: [[0, 5, 1], [3, 4, -1]],  f: 329.63 }, // E4  八芒星
    { t: [[1, 5, 1], [3, 4, -1]],  f: 392.00 }, // G4  花
    { t: [[1, 6, 1], [4, 5, -1]],  f: 440.00 }, // A4  星の花
    { t: [[1, 8, 1], [4, 7, -1]],  f: 523.25 }, // C5  細かい星
  ];
  const START_MODE = 3;
  const G = 384, G1 = G + 1; // 場のグリッド解像度

  function buildMode(m) {
    const F = new Float32Array(G1 * G1);
    const tabs = {};
    const tab = (p) => {
      if (!tabs[p]) {
        const a = new Float32Array(G1);
        for (let i = 0; i <= G; i++) a[i] = Math.cos(p * Math.PI * (2 * i / G - 1));
        tabs[p] = a;
      }
      return tabs[p];
    };
    for (const [p, q, w] of m.t) {
      const cp = tab(p), cq = tab(q);
      for (let j = 0; j <= G; j++) {
        const cpj = cp[j], cqj = cq[j], row = j * G1;
        for (let i = 0; i <= G; i++) F[row + i] += w * (cp[i] * cqj + cq[i] * cpj);
      }
    }
    let mx = 0;
    for (let k = 0; k < F.length; k++) { const a = Math.abs(F[k]); if (a > mx) mx = a; }
    const inv = 1 / mx;
    for (let k = 0; k < F.length; k++) F[k] *= inv;
    m.F = F;
    // 節線付近の傾きの平均（ドリフト速度の正規化用）
    let sum = 0, n = 0;
    for (let j = 1; j < G; j += 2) {
      for (let i = 1; i < G; i += 2) {
        const k = j * G1 + i;
        if (Math.abs(F[k]) < 0.06) {
          const gx = (F[k + 1] - F[k - 1]) * G * 0.5, gy = (F[k + G1] - F[k - G1]) * G * 0.5;
          sum += Math.hypot(gx, gy); n++;
        }
      }
    }
    m.kn = n ? sum / n : 20;
  }
  MODES.forEach(buildMode);

  // 双線形補間で 値(SF) と 勾配(SX,SY) を取る（x,y は板座標 0..1）
  let SF = 0, SX = 0, SY = 0;
  function samp(F, x, y) {
    let gx = x * G, gy = y * G;
    if (gx < 0) gx = 0; else if (gx > G - 0.0001) gx = G - 0.0001;
    if (gy < 0) gy = 0; else if (gy > G - 0.0001) gy = G - 0.0001;
    const i = gx | 0, j = gy | 0, fx = gx - i, fy = gy - j, k = j * G1 + i;
    const a = F[k], b = F[k + 1], c = F[k + G1], d = F[k + G1 + 1];
    const e = a - b - c + d;
    SF = a + (b - a) * fx + (c - a) * fy + e * fx * fy;
    SX = ((b - a) + e * fy) * G;
    SY = ((c - a) + e * fx) * G;
  }

  // ---------- 砂 ----------
  // 粒の数は画面（板の大きさ）に合わせる。小さい画面で砂が多すぎると線が太く潰れるため。
  function defaultGrains() {
    const w = window.innerWidth || 1024, h = window.innerHeight || 768;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const s0 = Math.min(w, h) * 0.86;
    const l0 = clamp(s0 * Math.min(dpr, 1.15), 240, 1040);
    return Math.round(clamp(34000 * Math.pow(l0 / 1000, 1.6), 8000, 34000));
  }
  const N = clamp(parseInt(Q.get('n') || '0', 10) || defaultGrains(), 2000, 80000);
  const gx = new Float32Array(N), gy = new Float32Array(N), gz = new Float32Array(N);
  const gvx = new Float32Array(N), gvy = new Float32Array(N), gvz = new Float32Array(N);
  const gcol = new Uint8Array(N), gbig = new Uint8Array(N), gdead = new Uint8Array(N);
  const gcell = new Int32Array(N);
  const OG = 512, CAP = 2;            // 混み具合グリッド（線に太さを出す）
  const occ = new Uint8Array(OG * OG);
  const RB = 0.03;                     // ボルト（ナット）半径
  const R_CLEAR = RB * 1.45;           // 座金の外周まで砂は乗らない
  const THR = 0.075;                   // 砂が跳ね始める振幅（重力加速度に相当）
  const GZ = 2.4;                      // 重力（板座標/s²）
  const HOPV = 0.14;                   // 跳ね上がり速度
  const DIFFV = 0.10;                  // 跳ねた時の横方向ランダム速度
  const DRIFT = 0.26;                  // 節線に向かう流れの強さ
  const RATE = 55;                     // 跳ねる頻度
  const MAX_FALLEN = Math.floor(N * 0.02);
  const fallen = [];                   // 板からこぼれて台に落ちた粒 [x,y,colorIndex]

  // 砂の色（白い砂。少しだけ色味のばらつき）
  const PAL_RGB = [
    [238, 234, 224], [250, 248, 241], [222, 216, 204], [200, 194, 182],
    [228, 214, 190], [255, 254, 250],
  ];
  const PAL_W = [0.34, 0.26, 0.2, 0.1, 0.06, 0.04];
  const abgr = (r, g, b, a) => (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
  const PAL = PAL_RGB.map(([r, g, b]) => abgr(r, g, b, 255));
  const PAL_DIM = PAL_RGB.map(([r, g, b]) => abgr(r * 0.8, g * 0.8, b * 0.8, 255));
  const PAL_DIM2 = PAL_RGB.map(([r, g, b]) => abgr(r * 0.62, g * 0.62, b * 0.62, 255));
  const C_PILE = abgr(255, 254, 250, 255);
  const C_AIR = abgr(255, 255, 255, 255);
  const SH_GROUND = abgr(0, 0, 0, 120);
  const SH_AIR = abgr(0, 0, 0, 70);
  const PAL_CSS = PAL_RGB.map(([r, g, b]) => `rgb(${r},${g},${b})`);

  function pickColor() {
    let r = rnd();
    for (let k = 0; k < PAL_W.length; k++) { r -= PAL_W[k]; if (r <= 0) return k; }
    return 0;
  }

  function place(i) {
    let cx = (gx[i] * OG) | 0, cy = (gy[i] * OG) | 0;
    cx = cx < 0 ? 0 : cx >= OG ? OG - 1 : cx;
    cy = cy < 0 ? 0 : cy >= OG ? OG - 1 : cy;
    let c = cy * OG + cx;
    if (occ[c] >= CAP) {
      for (let t = 0; t < 5; t++) {
        const r = t < 3 ? 1 : 2;
        const nx = cx + ((rnd() * (2 * r + 1)) | 0) - r, ny = cy + ((rnd() * (2 * r + 1)) | 0) - r;
        if (nx < 0 || ny < 0 || nx >= OG || ny >= OG) continue;
        const nc = ny * OG + nx;
        if (occ[nc] < CAP) {
          c = nc; gx[i] = (nx + rnd()) / OG; gy[i] = (ny + rnd()) / OG;
          break;
        }
      }
    }
    if (occ[c] < 255) occ[c]++;
    gcell[i] = c;
  }

  function scatter() {
    occ.fill(0);
    const clumps = [];
    for (let k = 0; k < 9; k++) clumps.push([0.15 + 0.7 * rnd(), 0.15 + 0.7 * rnd(), 0.05 + 0.12 * rnd()]);
    for (let i = 0; i < N; i++) {
      let x = 0.5, y = 0.5;
      for (let tries = 0; tries < 30; tries++) {
        if (rnd() < 0.6) {
          x = 0.01 + 0.98 * rnd(); y = 0.01 + 0.98 * rnd();
        } else {
          const c = clumps[(rnd() * clumps.length) | 0];
          const r = c[2] * Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * 0.7, a = rnd() * TAU;
          x = c[0] + Math.cos(a) * r; y = c[1] + Math.sin(a) * r;
        }
        const dx = x - 0.5, dy = y - 0.5;
        if (x > 0.006 && x < 0.994 && y > 0.006 && y < 0.994 && dx * dx + dy * dy > R_CLEAR * R_CLEAR * 1.1) break;
      }
      gx[i] = x; gy[i] = y; gz[i] = 0; gvx[i] = gvy[i] = gvz[i] = 0;
      gcol[i] = pickColor(); gbig[i] = rnd() < 0.16 ? 1 : 0; gdead[i] = 0;
      place(i);
    }
  }

  // ---------- 状態 ----------
  const S = {
    T: 0,
    firstTap: -1, lastTap: -10, lastTouch: 0, charge: 0,
    turned: false, turnT: -1,
    cur: START_MODE, prev: -1, mix: 1,
    Esing: 0, singTarget: 0, singUntil: 0, Etap: 0, chaos: 0, riseTau: 0.55,
    revealT: -1, barTapped: false, lastBarTap: -100,
    air: 0, moving: false,
  };
  const waves = [];      // 叩いた時に砂の上を広がる振動の輪
  const ripples = [];    // 指の下に出る淡い輪（UI）
  const sparkles = [];   // 余韻のきらめき
  const barGlow = new Float32Array(MODES.length);
  const barWob = new Float32Array(MODES.length);

  // ---------- キャンバス / レイアウト ----------
  const bgC = document.getElementById('bg'), bg = bgC.getContext('2d', { alpha: false });
  const sandC = document.getElementById('sand'), sandX = sandC.getContext('2d');
  const uiC = document.getElementById('ui'), ui = uiC.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  const P = { x: 0, y: 0, s: 0 };
  const BA = { x: 0, y: 0, w: 0, h: 0, land: true };
  const bars = []; // {x,y,w,h,cx,cy} CSS px
  let barSprites = [], barGlowSprites = [], frameSprite = null;
  let L = 0, sandImg = null, sand32 = null;
  let sandDirty = true, uiDirty = true;

  function layout() {
    W = Math.max(1, window.innerWidth); H = Math.max(1, window.innerHeight);
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    const land = W >= H * 1.05;
    BA.land = land;
    if (land) {
      const bw = clamp(W * 0.2, 120, 300);
      const gap = clamp(W * 0.03, 16, 48);
      const s = Math.min(H * 0.88, (W - bw - gap) * 0.94);
      const total = s + gap + bw;
      P.s = s; P.x = (W - total) / 2; P.y = (H - s) / 2;
      BA.x = P.x + s + gap; BA.w = bw; BA.y = P.y + s * 0.04; BA.h = s * 0.92;
    } else {
      const bh = clamp(H * 0.18, 110, 280);
      const gap = clamp(H * 0.025, 12, 40);
      const s = Math.min(W * 0.92, (H - bh - gap) * 0.94);
      const total = s + gap + bh;
      P.s = s; P.x = (W - s) / 2; P.y = (H - total) / 2;
      BA.y = P.y + s + gap; BA.h = bh; BA.x = P.x + s * 0.04; BA.w = s * 0.92;
    }
    for (const c of [bgC, uiC]) {
      c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
      c.style.width = W + 'px'; c.style.height = H + 'px';
    }
    // 砂レイヤー: 粒 1px ≒ 0.9 CSS px（実物の砂粒の大きさ感）。重くなりすぎないよう上限あり。
    L = Math.round(clamp(P.s * Math.min(DPR, 1.15), 240, 1040));
    sandC.width = L; sandC.height = L;
    sandC.style.left = P.x + 'px'; sandC.style.top = P.y + 'px';
    sandC.style.width = P.s + 'px'; sandC.style.height = P.s + 'px';
    sandImg = sandX.createImageData(L, L);
    sand32 = new Uint32Array(sandImg.data.buffer);
    layoutBars();
    renderBG();
    sandDirty = true; uiDirty = true;
  }

  // ---------- 背景（台・板・ボルト） ----------
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }

  function renderBG() {
    const c = bg;
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    const sv = seed; seed = 12345; // 背景は毎回同じ見た目に
    // 台（暗い木の実験台）
    c.fillStyle = '#17100c'; c.fillRect(0, 0, W, H);
    const lines = Math.round(H / 1.6);
    for (let k = 0; k < lines; k++) {
      const y0 = (k / lines) * H * 1.1 - H * 0.05;
      const amp = 2 + rnd() * 6, fr = 0.002 + rnd() * 0.004, ph = rnd() * TAU;
      const shade = rnd();
      c.strokeStyle = shade < 0.5 ? `rgba(70,46,30,${0.05 + rnd() * 0.10})` : `rgba(0,0,0,${0.08 + rnd() * 0.14})`;
      c.lineWidth = 0.6 + rnd() * 1.6;
      c.beginPath();
      for (let x = -20; x <= W + 40; x += 40) {
        const y = y0 + Math.sin(x * fr + ph) * amp + Math.sin(x * fr * 3.1 + ph * 2) * amp * 0.25;
        if (x === -20) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
    }
    // 板の継ぎ目
    c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1.2;
    for (const fy of [0.07, 0.93]) {
      c.beginPath(); c.moveTo(0, H * fy); c.lineTo(W, H * fy); c.stroke();
    }
    // 照明（スポットライトの光だまり）と周辺減光
    const cx = P.x + P.s * 0.5, cy = P.y + P.s * 0.5;
    let g = c.createRadialGradient(cx, cy - P.s * 0.1, P.s * 0.1, cx, cy, Math.max(W, H) * 0.85);
    g.addColorStop(0, 'rgba(255,214,170,0.13)');
    g.addColorStop(0.45, 'rgba(255,200,150,0.04)');
    g.addColorStop(1, 'rgba(0,0,0,0.55)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);

    // こぼれた砂粒
    for (const f of fallen) {
      c.fillStyle = PAL_CSS[f[2]];
      c.fillRect(P.x + f[0] * P.s, P.y + f[1] * P.s, 1.1, 1.1);
    }

    // 板の影
    const s = P.s, r = Math.max(2, s * 0.007);
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.85)'; c.shadowBlur = s * 0.05;
    c.shadowOffsetX = s * 0.012; c.shadowOffsetY = s * 0.03;
    rr(c, P.x, P.y, s, s, r); c.fillStyle = '#000'; c.fill();
    c.restore();
    // 板の厚み（下側・右側の側面）
    const th = Math.max(2, s * 0.0045);
    rr(c, P.x + th * 0.4, P.y + th, s, s, r);
    g = c.createLinearGradient(0, P.y + s - 2, 0, P.y + s + th);
    g.addColorStop(0, '#2e3134'); g.addColorStop(1, '#141517');
    c.fillStyle = g; c.fill();

    // 板の上面（黒い塗装の金属板）
    c.save();
    rr(c, P.x, P.y, s, s, r); c.clip();
    g = c.createLinearGradient(P.x, P.y, P.x + s, P.y + s);
    g.addColorStop(0, '#1b1c1e'); g.addColorStop(0.45, '#0d0e0f'); g.addColorStop(1, '#09090a');
    c.fillStyle = g; c.fillRect(P.x, P.y, s, s);
    // ヘアライン（研磨の筋）
    const nl = Math.round(s * 0.9);
    for (let k = 0; k < nl; k++) {
      const y = P.y + rnd() * s;
      c.strokeStyle = rnd() < 0.5 ? `rgba(255,255,255,${0.008 + rnd() * 0.022})` : `rgba(0,0,0,${0.05 + rnd() * 0.08})`;
      c.lineWidth = 0.5 + rnd() * 0.8;
      const x0 = P.x + rnd() * s * 0.4 - s * 0.2, len = s * (0.3 + rnd() * 1.0);
      c.beginPath(); c.moveTo(x0, y); c.lineTo(x0 + len, y + (rnd() - 0.5) * 1.5); c.stroke();
    }
    // 細かい擦り傷
    for (let k = 0; k < 50; k++) {
      const x = P.x + rnd() * s, y = P.y + rnd() * s, a = rnd() * TAU, len = 3 + rnd() * s * 0.04;
      c.strokeStyle = `rgba(255,255,255,${0.02 + rnd() * 0.04})`; c.lineWidth = 0.5;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * len * 0.5 + (rnd() - 0.5) * 3, y + Math.sin(a) * len * 0.5 + (rnd() - 0.5) * 3, x + Math.cos(a) * len, y + Math.sin(a) * len); c.stroke();
    }
    // 天井の照明の映り込み（柔らかい光の帯）
    c.save();
    c.translate(P.x + s * 0.3, P.y + s * 0.26); c.rotate(-0.62); c.scale(1, 0.42);
    g = c.createRadialGradient(0, 0, 0, 0, 0, s * 0.42);
    g.addColorStop(0, 'rgba(210,220,235,0.085)'); g.addColorStop(0.55, 'rgba(210,220,235,0.035)'); g.addColorStop(1, 'rgba(210,220,235,0)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, s * 0.42, 0, TAU); c.fill();
    c.restore();
    g = c.createLinearGradient(P.x, P.y + s, P.x + s, P.y);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.62, 'rgba(255,255,255,0)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.025)'); g.addColorStop(0.8, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(P.x, P.y, s, s);
    // 縁の内側のわずかな暗がり
    g = c.createRadialGradient(P.x + s / 2, P.y + s / 2, s * 0.45, P.x + s / 2, P.y + s / 2, s * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.35)');
    c.fillStyle = g; c.fillRect(P.x, P.y, s, s);
    c.restore();
    // 縁のハイライト
    c.save();
    rr(c, P.x + 0.5, P.y + 0.5, s - 1, s - 1, r);
    g = c.createLinearGradient(P.x, P.y, P.x + s, P.y + s);
    g.addColorStop(0, 'rgba(255,255,255,0.34)'); g.addColorStop(0.5, 'rgba(255,255,255,0.10)'); g.addColorStop(1, 'rgba(255,255,255,0.05)');
    c.strokeStyle = g; c.lineWidth = 1; c.stroke();
    c.restore();

    drawBolt(c, cx, cy, s * RB);
    seed = sv;
  }

  function drawBolt(c, cx, cy, rb) {
    // 座金と影
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.8)'; c.shadowBlur = rb * 0.5; c.shadowOffsetX = rb * 0.12; c.shadowOffsetY = rb * 0.25;
    c.beginPath(); c.arc(cx, cy, rb * 1.4, 0, TAU);
    let g = c.createRadialGradient(cx - rb * 0.5, cy - rb * 0.6, rb * 0.2, cx, cy, rb * 1.45);
    g.addColorStop(0, '#a9adb2'); g.addColorStop(0.55, '#6d7176'); g.addColorStop(1, '#3b3e42');
    c.fillStyle = g; c.fill();
    c.restore();
    c.beginPath(); c.arc(cx, cy, rb * 1.4 - 0.5, 0, TAU);
    c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 0.8; c.stroke();
    // 六角ナット（面ごとに明るさを変える）
    const rot = 0.21;
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = rb * 0.25; c.shadowOffsetX = rb * 0.08; c.shadowOffsetY = rb * 0.15;
    c.beginPath();
    for (let k = 0; k < 6; k++) { const a = rot + k * TAU / 6; const x = cx + Math.cos(a) * rb, y = cy + Math.sin(a) * rb; if (k) c.lineTo(x, y); else c.moveTo(x, y); }
    c.closePath(); c.fillStyle = '#55595e'; c.fill();
    c.restore();
    const lx = -0.6, ly = -0.8;
    for (let k = 0; k < 6; k++) {
      const a0 = rot + k * TAU / 6, a1 = a0 + TAU / 6, am = (a0 + a1) / 2;
      const lit = Math.cos(am) * lx + Math.sin(am) * ly;
      const v = Math.round(clamp(118 + lit * 70, 50, 200));
      c.beginPath();
      c.moveTo(cx + Math.cos(a0) * rb, cy + Math.sin(a0) * rb);
      c.lineTo(cx + Math.cos(a1) * rb, cy + Math.sin(a1) * rb);
      c.lineTo(cx + Math.cos(a1) * rb * 0.78, cy + Math.sin(a1) * rb * 0.78);
      c.lineTo(cx + Math.cos(a0) * rb * 0.78, cy + Math.sin(a0) * rb * 0.78);
      c.closePath(); c.fillStyle = `rgb(${v},${v + 3},${v + 7})`; c.fill();
    }
    c.beginPath();
    for (let k = 0; k < 6; k++) { const a = rot + k * TAU / 6; const x = cx + Math.cos(a) * rb * 0.78, y = cy + Math.sin(a) * rb * 0.78; if (k) c.lineTo(x, y); else c.moveTo(x, y); }
    c.closePath();
    let g2 = c.createRadialGradient(cx - rb * 0.3, cy - rb * 0.35, rb * 0.05, cx, cy, rb * 0.8);
    g2.addColorStop(0, '#b9bdc2'); g2.addColorStop(1, '#6b6f74');
    c.fillStyle = g2; c.fill();
    // ねじ先端
    c.beginPath(); c.arc(cx, cy, rb * 0.42, 0, TAU);
    g2 = c.createRadialGradient(cx - rb * 0.12, cy - rb * 0.15, rb * 0.02, cx, cy, rb * 0.45);
    g2.addColorStop(0, '#9a9ea3'); g2.addColorStop(1, '#45484c');
    c.fillStyle = g2; c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 0.6;
    for (let k = 1; k <= 3; k++) { c.beginPath(); c.arc(cx, cy, rb * 0.42 * k / 3.4, 0, TAU); c.stroke(); }
  }

  // ---------- 音板（鉄琴）: 音の高さを選ぶ ----------
  const BAR_HUE = [2, 26, 48, 128, 196, 228, 276];
  function layoutBars() {
    bars.length = 0;
    const n = MODES.length;
    for (let i = 0; i < n; i++) {
      const lenK = 1 - 0.42 * i / (n - 1);
      if (BA.land) {
        const sh = BA.h / n, th = Math.min(sh * 0.62, BA.w * 0.3), len = BA.w * lenK;
        const cy = BA.y + BA.h - (i + 0.5) * sh, cx = BA.x + BA.w / 2;
        bars.push({ x: cx - len / 2, y: cy - th / 2, w: len, h: th, cx, cy });
      } else {
        const sw = BA.w / n, th = Math.min(sw * 0.62, BA.h * 0.3), len = BA.h * lenK;
        const cx = BA.x + (i + 0.5) * sw, cy = BA.y + BA.h / 2;
        bars.push({ x: cx - th / 2, y: cy - len / 2, w: th, h: len, cx, cy });
      }
    }
    frameSprite = makeFrameSprite();
    barSprites = bars.map((b, i) => makeBarSprite(b, i, false));
    barGlowSprites = bars.map((b, i) => makeBarSprite(b, i, true));
  }

  // 鉄琴の台形の木枠（音板はフェルトを貼ったレールの上に乗っている）
  function makeFrameSprite() {
    const n = bars.length, pad = 30;
    const cw = BA.w + pad * 2, ch = BA.h + pad * 2;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(cw * DPR); cv.height = Math.ceil(ch * DPR);
    const c = cv.getContext('2d');
    c.scale(DPR, DPR); c.translate(pad - BA.x, pad - BA.y);
    const b0 = bars[0], b1 = bars[n - 1];
    const land = BA.land;
    const th = land ? b0.h : b0.w;              // 音板の太さ
    const railW = th * 0.42;
    const ext = (land ? BA.h : BA.w) / n * 0.55; // 端の音板より少し外まで
    const rails = [];
    for (const sgn of [-1, 1]) {
      if (land) {
        const xa = b0.cx + sgn * b0.w * 0.28, xb = b1.cx + sgn * b1.w * 0.28;
        const ya = b0.cy + ext, yb = b1.cy - ext;
        rails.push([xa + (xa - xb) * ext / (ya - yb), ya, xb - (xa - xb) * ext / (ya - yb), yb]);
      } else {
        const ya = b0.cy + sgn * b0.h * 0.28, yb = b1.cy + sgn * b1.h * 0.28;
        const xa = b0.cx - ext, xb = b1.cx + ext;
        rails.push([xa, ya - (yb - ya) * ext / (xb - xa), xb, yb + (yb - ya) * ext / (xb - xa)]);
      }
    }
    const seg = (x0, y0, x1, y1, w, style, shadow) => {
      c.save();
      if (shadow) { c.shadowColor = 'rgba(0,0,0,0.65)'; c.shadowBlur = w * 0.8; c.shadowOffsetX = w * 0.15; c.shadowOffsetY = w * 0.4; }
      c.strokeStyle = style; c.lineWidth = w; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
      c.restore();
    };
    const wood = '#5b3a22', woodLight = 'rgba(255,220,170,0.16)', felt = '#6e2427';
    // 端の横木
    const [r0, r1] = rails;
    seg(r0[0], r0[1], r1[0], r1[1], railW * 1.1, wood, true);
    seg(r0[2], r0[3], r1[2], r1[3], railW * 1.1, wood, true);
    for (const r of rails) {
      seg(r[0], r[1], r[2], r[3], railW, wood, true);
      seg(r[0], r[1], r[2], r[3], railW * 0.35, woodLight, false);
      seg(r[0], r[1], r[2], r[3], railW * 0.5, felt, false);
    }
    return { cv, pad, cw, ch };
  }

  function makeBarSprite(b, i, glow) {
    const pad = Math.max(b.w, b.h) * 0.25 + 12;
    const cw = b.w + pad * 2, ch = b.h + pad * 2;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(cw * DPR); cv.height = Math.ceil(ch * DPR);
    const c = cv.getContext('2d');
    c.scale(DPR, DPR);
    const x = pad, y = pad, w = b.w, h = b.h, r = Math.min(w, h) * 0.18;
    const hue = BAR_HUE[i];
    if (glow) {
      c.shadowColor = `hsla(${hue},90%,70%,0.95)`; c.shadowBlur = Math.min(w, h) * 0.9;
      rr(c, x, y, w, h, r); c.fillStyle = `hsla(${hue},90%,72%,0.9)`; c.fill();
      c.shadowBlur = 0;
      rr(c, x, y, w, h, r); c.fillStyle = 'rgba(255,255,255,0.35)'; c.fill();
      return { cv, pad, cw, ch };
    }
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.7)'; c.shadowBlur = Math.min(w, h) * 0.35;
    c.shadowOffsetX = Math.min(w, h) * 0.08; c.shadowOffsetY = Math.min(w, h) * 0.22;
    rr(c, x, y, w, h, r); c.fillStyle = `hsl(${hue},55%,40%)`; c.fill();
    c.restore();
    const horiz = w >= h;
    const g = horiz ? c.createLinearGradient(0, y, 0, y + h) : c.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, `hsl(${hue},70%,74%)`);
    g.addColorStop(0.18, `hsl(${hue},66%,60%)`);
    g.addColorStop(0.55, `hsl(${hue},60%,48%)`);
    g.addColorStop(1, `hsl(${hue},62%,32%)`);
    rr(c, x, y, w, h, r); c.fillStyle = g; c.fill();
    // 金属の映り込み
    const g2 = horiz ? c.createLinearGradient(x, 0, x + w, 0) : c.createLinearGradient(0, y, 0, y + h);
    g2.addColorStop(0, 'rgba(255,255,255,0)'); g2.addColorStop(0.3, 'rgba(255,255,255,0.18)');
    g2.addColorStop(0.45, 'rgba(255,255,255,0)'); g2.addColorStop(1, 'rgba(255,255,255,0.06)');
    rr(c, x, y, w, h, r); c.fillStyle = g2; c.fill();
    rr(c, x + 0.5, y + 0.5, w - 1, h - 1, r); c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 1; c.stroke();
    // ねじ2本
    const sr = Math.min(w, h) * 0.13;
    const pts = horiz ? [[x + w * 0.22, y + h / 2], [x + w * 0.78, y + h / 2]] : [[x + w / 2, y + h * 0.22], [x + w / 2, y + h * 0.78]];
    for (const [sx, sy] of pts) {
      const gg = c.createRadialGradient(sx - sr * 0.3, sy - sr * 0.4, sr * 0.1, sx, sy, sr);
      gg.addColorStop(0, '#f1f2f3'); gg.addColorStop(1, '#7c8085');
      c.beginPath(); c.arc(sx, sy, sr, 0, TAU); c.fillStyle = gg; c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.4)'; c.lineWidth = Math.max(0.8, sr * 0.22);
      c.beginPath(); c.moveTo(sx - sr * 0.6, sy); c.lineTo(sx + sr * 0.6, sy); c.stroke();
    }
    return { cv, pad, cw, ch };
  }

  function barAt(x, y) {
    if (S.revealT < 0 || S.T < S.revealT + 0.3) return -1;
    const n = MODES.length, m = 30;
    if (BA.land) {
      if (x < BA.x - m || y < BA.y - m || y > BA.y + BA.h + m) return -1;
      return clamp(Math.floor((BA.y + BA.h - y) / (BA.h / n)), 0, n - 1);
    }
    if (y < BA.y - m || x < BA.x - m || x > BA.x + BA.w + m) return -1;
    return clamp(Math.floor((x - BA.x) / (BA.w / n)), 0, n - 1);
  }

  // ---------- 音（Web Audio 合成） ----------
  const A = { ctx: null, ok: false, bus: null, sing: null, singOscs: [], sizzle: null, click: null, lastUpd: 0, singLvl: -1, sizLvl: -1, lastStrike: -1, lastBar: -1 };

  function audioUnlock() {
    try {
      if (!A.ctx) {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return;
        A.ctx = new Ctor();
        buildAudio();
      }
      if (A.ctx.state !== 'running') A.ctx.resume();
      // iOS 向け: 無音を一度鳴らして解錠
      const b = A.ctx.createBuffer(1, 1, 22050), s = A.ctx.createBufferSource();
      s.buffer = b; s.connect(A.ctx.destination); s.start(0);
    } catch (e) { /* 音が出なくても遊べる */ }
  }

  function buildAudio() {
    const ac = A.ctx;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.25;
    const master = ac.createGain(); master.gain.value = 0.75;
    const tone = ac.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 7500; tone.Q.value = 0.4;
    master.connect(tone); tone.connect(comp); comp.connect(ac.destination);
    A.out = comp;
    // 部屋の残響
    const conv = ac.createConvolver(); conv.buffer = makeIR(ac, 2.6);
    const wet = ac.createGain(); wet.gain.value = 0.3;
    conv.connect(wet); wet.connect(master);
    const bus = ac.createGain(); bus.connect(master); bus.connect(conv);
    A.bus = bus;
    // 板が歌う音（共鳴）: 正弦波 + わずかにずらした正弦波のうなり + 倍音
    const sing = ac.createGain(); sing.gain.value = 0;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = 0.3;
    sing.connect(lp); lp.connect(bus);
    const f = MODES[S.cur].f;
    A.singOscs = [[1, 0.62], [1.0024, 0.15], [2.001, 0.08], [3.003, 0.025]].map(([r, a]) => {
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f * r;
      const g = ac.createGain(); g.gain.value = a;
      o.connect(g); g.connect(sing); o.start();
      return { o, r };
    });
    A.sing = sing;
    // 砂がはねる「シャラシャラ」音（まばらなクリックを帯域通過）
    const len = ac.sampleRate * 2, nb = ac.createBuffer(1, len, ac.sampleRate), d = nb.getChannelData(0);
    let env = 0;
    for (let i = 0; i < len; i++) {
      if (rnd() < 0.012) env = 0.3 + rnd() * 0.7;
      env *= 0.93;
      d[i] = (rnd() * 2 - 1) * env;
    }
    const src = ac.createBufferSource(); src.buffer = nb; src.loop = true;
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2200;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 5200; bp.Q.value = 0.5;
    const sz = ac.createGain(); sz.gain.value = 0;
    src.connect(hp); hp.connect(bp); bp.connect(sz); sz.connect(bus); src.start();
    A.sizzle = sz;
    // 叩いた瞬間のカチッという音
    const cl = Math.floor(ac.sampleRate * 0.03), cb = ac.createBuffer(1, cl, ac.sampleRate), cd = cb.getChannelData(0);
    for (let i = 0; i < cl; i++) cd[i] = (rnd() * 2 - 1) * Math.pow(1 - i / cl, 3);
    A.click = cb;
    A.ok = true;
  }

  function makeIR(ac, sec) {
    const rate = ac.sampleRate, len = Math.floor(rate * sec);
    const buf = ac.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        lp = lp * 0.55 + (rnd() * 2 - 1) * 0.45;
        const att = i < rate * 0.012 ? i / (rate * 0.012) : 1;
        d[i] = lp * Math.pow(1 - t, 2.4) * att * 0.6;
      }
    }
    return buf;
  }

  function cleanup(nodes) { return () => { for (const n of nodes) { try { n.disconnect(); } catch (e) { /* noop */ } } }; }

  // 金属板を叩いた音（非整数倍の部分音）
  function strikeSound(f0, vel, pan) {
    if (!A.ok) return;
    const ac = A.ctx, t = ac.currentTime;
    // たくさんの指で連打されても音が重なりすぎないように
    if (t - A.lastStrike < 0.07) return;
    A.lastStrike = t;
    const out = ac.createGain(); out.gain.value = 0.3 * vel;
    let dest = out;
    if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = clamp(pan, -0.8, 0.8); out.connect(p); p.connect(A.bus); dest = p; }
    else out.connect(A.bus);
    const R = [1, 1.594, 2.136, 2.653, 3.156, 4.217], AM = [1, 0.62, 0.46, 0.33, 0.22, 0.12], D = [2.2, 1.5, 1.1, 0.8, 0.55, 0.35];
    const nodes = [out, dest];
    let lastOsc = null;
    for (let k = 0; k < R.length; k++) {
      const o = ac.createOscillator(); o.type = 'sine';
      o.frequency.value = f0 * R[k] * (1 + (rnd() - 0.5) * 0.006);
      const g = ac.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(AM[k], t + 0.003);
      g.gain.setTargetAtTime(0, t + 0.003, D[k] / 3.2);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + D[k] * 1.5 + 0.05);
      nodes.push(o, g); lastOsc = o;
    }
    const cs = ac.createBufferSource(); cs.buffer = A.click;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600 + rnd() * 1200; bp.Q.value = 1.1;
    const cg = ac.createGain(); cg.gain.value = 0.35 * vel;
    cs.connect(bp); bp.connect(cg); cg.connect(out); cs.start(t);
    nodes.push(cs, bp, cg);
    lastOsc.onended = cleanup(nodes);
  }

  // 鉄琴の音
  function barSound(f, vel) {
    if (!A.ok) return;
    const ac = A.ctx, t = ac.currentTime;
    if (t - A.lastBar < 0.05) return;
    A.lastBar = t;
    const out = ac.createGain(); out.gain.value = 0.22 * vel; out.connect(A.bus);
    const R = [1, 2.756, 5.404], AM = [1, 0.28, 0.1], D = [1.6, 0.45, 0.2];
    const nodes = [out];
    let lastOsc = null;
    for (let k = 0; k < 3; k++) {
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f * R[k];
      const g = ac.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(AM[k], t + 0.004);
      g.gain.setTargetAtTime(0, t + 0.004, D[k] / 3);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + D[k] * 1.6 + 0.05);
      nodes.push(o, g); if (k === 0) lastOsc = o;
    }
    lastOsc.onended = cleanup(nodes);
  }

  function singGlide(f) {
    if (!A.ok) return;
    const t = A.ctx.currentTime;
    for (const s of A.singOscs) s.o.frequency.setTargetAtTime(f * s.r, t, 0.09);
  }

  function updateAudio() {
    if (!A.ok) return;
    const ac = A.ctx, t = ac.currentTime;
    if (S.T - A.lastUpd < 0.045) return;
    A.lastUpd = S.T;
    // 転機前は叩くたびに少しずつ板が「歌い始める」
    const hum = S.turned ? 0 : 0.16 * Math.min(1, S.charge / 7) * Math.min(1, S.Etap / 0.5);
    const lvl = Math.max(0.2 * S.Esing, hum);
    if (Math.abs(lvl - A.singLvl) > 0.002) { A.sing.gain.setTargetAtTime(lvl, t, 0.06); A.singLvl = lvl; }
    const airFrac = S.air / N;
    const sz = Math.min(0.2, airFrac * 0.75) * (0.6 + 0.4 * Math.min(1, S.Esing + S.Etap));
    if (Math.abs(sz - A.sizLvl) > 0.002) { A.sizzle.gain.setTargetAtTime(sz, t, 0.05); A.sizLvl = sz; }
  }

  // ---------- 操作 ----------
  function plateTap(cssX, cssY) {
    const x = clamp((cssX - P.x) / P.s, 0.02, 0.98), y = clamp((cssY - P.y) / P.s, 0.02, 0.98);
    const T = S.T;
    if (S.firstTap < 0) S.firstTap = T;
    // 連打しすぎても転機が早く来すぎないように
    const gapT = T - S.lastTap;
    S.charge += clamp(gapT / 0.5, 0.25, 1);
    S.lastTap = T; S.lastTouch = T;
    S.Etap = Math.min(0.42, S.Etap + 0.24);
    waves.push({ x, y, r0: 0, r1: 0, a: 1, r0s: 0, r1s: 0 });
    if (waves.length > 6) waves.shift();
    ripples.push({ x: P.x + x * P.s, y: P.y + y * P.s, t: T });
    if (ripples.length > 8) ripples.shift();
    const edge = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)) * 2;
    strikeSound(MODES[S.cur].f * 0.5, 0.75 + 0.25 * edge, (x - 0.5) * 1.4);
    if (S.turned) {
      S.singTarget = 1; S.singUntil = Math.max(S.singUntil, T + 7);
    }
    uiDirty = true;
  }

  function selectBar(i, strike) {
    const T = S.T;
    S.lastTouch = T; S.barTapped = true; S.lastBarTap = T;
    barGlow[i] = 1; barWob[i] = 1;
    if (strike) barSound(MODES[i].f * 2, 1);
    if (i !== S.cur) {
      // 前の模様の場から新しい場へ。共鳴が外れる瞬間に一度振幅が落ちる。
      S.prev = S.cur; S.cur = i; S.mix = 0;
      S.Esing *= 0.45;
      S.chaos = 1;   // 共鳴が移り変わる間、砂は激しく跳ねて板じゅうに広がる
      singGlide(MODES[i].f);
    }
    S.singTarget = 1; S.singUntil = Math.max(S.singUntil, T + 7);
    uiDirty = true;
  }

  const pointers = new Map();
  function onDown(e) {
    e.preventDefault();
    audioUnlock();
    const x = e.clientX, y = e.clientY;
    const b = barAt(x, y);
    if (b >= 0) { selectBar(b, true); pointers.set(e.pointerId, { bar: b }); }
    else { plateTap(x, y); pointers.set(e.pointerId, { bar: -1 }); }
  }
  function onMove(e) {
    const p = pointers.get(e.pointerId);
    if (!p || p.bar < 0) return;
    e.preventDefault();
    const b = barAt(e.clientX, e.clientY);
    if (b >= 0 && b !== p.bar) { p.bar = b; selectBar(b, true); } // なぞって音階
  }
  function onUp(e) { pointers.delete(e.pointerId); }
  uiC.addEventListener('pointerdown', onDown, { passive: false });
  uiC.addEventListener('pointermove', onMove, { passive: false });
  uiC.addEventListener('pointerup', onUp);
  uiC.addEventListener('pointercancel', onUp);
  // iOS の音の解錠を確実に
  window.addEventListener('touchend', audioUnlock, { passive: true });
  window.addEventListener('click', audioUnlock);
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('visibilitychange', () => {
    if (!A.ctx) return;
    try { if (document.hidden) A.ctx.suspend(); else A.ctx.resume(); } catch (e) { /* noop */ }
  });

  // ---------- シミュレーション ----------
  function turn() {
    S.turned = true; S.turnT = S.T;
    S.singTarget = 1; S.singUntil = S.T + 10;
    S.riseTau = 1.5; // 最初の共鳴はゆっくり立ち上がる（砂が集まっていく様子が見える）
    S.revealT = S.T + 4;
    singGlide(MODES[S.cur].f);
  }

  function step(dt) {
    S.T += dt;
    const T = S.T;

    // 転機: 何度か叩くと板が共鳴して歌い出す（最初の操作がなくても 40 秒で必ず起きる）
    if (!S.turned) {
      const tapped = S.firstTap >= 0;
      if ((tapped && S.charge >= 7 && T - S.firstTap >= 7) || (tapped && T - S.firstTap >= 30) || T >= 40) turn();
    }

    if (S.turned && T > S.singUntil) S.singTarget = 0;
    const tgt = S.singTarget;
    const tau = tgt > S.Esing ? S.riseTau : 1.3;
    if (S.turned && T - S.turnT > 4) S.riseTau = 0.55;
    S.chaos *= Math.exp(-dt / 0.45);
    if (S.chaos < 0.01) S.chaos = 0;
    S.Esing += (tgt - S.Esing) * (1 - Math.exp(-dt / tau));
    if (S.Esing < 0.002 && tgt === 0) S.Esing = 0;
    S.Etap *= Math.exp(-dt / 0.42);
    if (S.Etap < 0.003) S.Etap = 0;
    if (S.mix < 1) { S.mix = Math.min(1, S.mix + dt / 0.9); }

    for (let k = waves.length - 1; k >= 0; k--) {
      const w = waves[k];
      w.r0 = w.r1; w.r1 += 1.25 * dt;
      w.r0s = w.r0 * w.r0; w.r1s = w.r1 * w.r1;
      if (w.r0 > 1.45) waves.splice(k, 1);
    }

    simulateSand(dt);
    updateFx(dt);
    updateAudio();
  }

  // 着地時にも使う「今の場」
  const FLD = { Fc: null, Fp: null, two: false, m: 1, E: 0 };
  function fieldAt(x, y) {
    samp(FLD.Fc, x, y);
    if (FLD.two) {
      const f = SF, fx = SX, fy = SY, m = FLD.m, m1 = 1 - m;
      samp(FLD.Fp, x, y);
      SF = f * m + SF * m1; SX = fx * m + SX * m1; SY = fy * m + SY * m1;
    }
  }

  function simulateSand(dt) {
    const E = S.Esing + S.Etap;
    const nw = waves.length;
    const active = E > THR * 1.01 || nw > 0 || S.chaos > 0;
    const mC = MODES[S.cur], Fc = mC.F;
    const two = S.prev >= 0 && S.mix < 0.999;
    const Fp = two ? MODES[S.prev].F : null, m = S.mix, m1 = 1 - m;
    FLD.Fc = Fc; FLD.Fp = Fp; FLD.two = two; FLD.m = m; FLD.E = E;
    const kn = two ? mC.kn * m + MODES[S.prev].kn * m1 : mC.kn;
    // 転機の前（叩いているだけ）は、模様へ向かう流れはごく弱い
    const ch = S.chaos;
    const dk = DRIFT * Math.min(E, 1.2) / kn * (S.turned ? 1 : 0.05) * (1 - 0.85 * ch);
    const diff = S.turned ? DIFFV : DIFFV * 0.2;
    const chS = ch * 0.55 * Math.min(1, E + 0.3);   // 場所によらない激しい跳ね
    const chV = ch * 0.32;
    const launchK = RATE * dt;
    const g = GZ * dt;
    let air = 0, moved = false;

    for (let i = 0; i < N; i++) {
      if (gdead[i]) continue;
      if (gz[i] > 0 || gvz[i] > 0) {
        // 空中
        air++;
        gvz[i] -= g;
        gz[i] += gvz[i] * dt;
        gx[i] += gvx[i] * dt;
        gy[i] += gvy[i] * dt;
        if (gz[i] <= 0) land(i);
        moved = true;
        continue;
      }
      if (!active) continue;
      const x = gx[i], y = gy[i];
      samp(Fc, x, y);
      let f = SF, fx = SX, fy = SY;
      if (two) {
        samp(Fp, x, y);
        f = f * m + SF * m1; fx = fx * m + SX * m1; fy = fy * m + SY * m1;
      }
      const af = f < 0 ? -f : f;
      let s = af * E - THR;
      if (chS > s) s = chS;
      if (s > 0 && rnd() < s * launchK) {
        const v = s / (1 - THR);
        const sv = Math.sqrt(v);
        gvz[i] = HOPV * (0.25 + 0.75 * sv) * (0.6 + 0.8 * rnd());
        const ang = rnd() * TAU, sp = (diff * v + chV) * (0.3 + rnd());
        gvx[i] = Math.cos(ang) * sp - dk * f * fx;
        gvy[i] = Math.sin(ang) * sp - dk * f * fy;
        lift(i);
        moved = true;
        continue;
      }
      // 叩いた振動の輪が通り過ぎた粒は小さく跳ねる
      for (let k = 0; k < nw; k++) {
        const w = waves[k];
        const dx = x - w.x, dy = y - w.y, d2 = dx * dx + dy * dy;
        if (d2 >= w.r0s && d2 < w.r1s) {
          const d = Math.sqrt(d2);
          const amp = w.a * (0.18 + 0.82 * Math.exp(-d / 0.13));
          if (amp < 0.25 && rnd() > amp * 3) continue;
          gvz[i] = 0.3 * amp * (0.5 + 0.9 * rnd());
          const ang = rnd() * TAU, sp = 0.025 * amp * rnd();
          gvx[i] = Math.cos(ang) * sp - dk * f * fx * 0.6 + (d > 1e-4 ? dx / d : 0) * 0.012 * amp;
          gvy[i] = Math.sin(ang) * sp - dk * f * fy * 0.6 + (d > 1e-4 ? dy / d : 0) * 0.012 * amp;
          lift(i);
          moved = true;
          break;
        }
      }
    }
    S.air = air;
    S.moving = moved;
    if (moved) sandDirty = true;
  }

  function lift(i) {
    const c = gcell[i];
    if (c >= 0) { if (occ[c] > 0) occ[c]--; gcell[i] = -1; }
    gz[i] = 1e-6;
  }

  function land(i) {
    gz[i] = 0; gvz[i] = 0;
    let x = gx[i], y = gy[i];
    if (x < 0 || x > 1 || y < 0 || y > 1) {
      if (fallen.length < MAX_FALLEN && rnd() < 0.5) { fallOff(i); return; }
      if (x < 0) x = -x; else if (x > 1) x = 2 - x;
      if (y < 0) y = -y; else if (y > 1) y = 2 - y;
      x = clamp(x, 0.002, 0.998); y = clamp(y, 0.002, 0.998);
    }
    // 線の近くに落ちた粒は勢いで線の中心へ転がり込む（線が二重にならない）
    if (FLD.E > THR && FLD.Fc) {
      fieldAt(x, y);
      const g2 = SX * SX + SY * SY;
      if (g2 > 1) {
        const n = SF / g2;               // 節線までの距離ベクトルの係数
        const dist = Math.abs(SF) / Math.sqrt(g2);
        if (dist < 0.025) {
          const k = (S.turned ? 0.55 + 0.4 * rnd() : 0.15 * rnd()) * (1 - S.chaos);
          x -= n * SX * k; y -= n * SY * k;
          x = clamp(x, 0.002, 0.998); y = clamp(y, 0.002, 0.998);
        }
      }
    }
    const dx = x - 0.5, dy = y - 0.5, r2 = dx * dx + dy * dy;
    if (r2 < R_CLEAR * R_CLEAR) {
      // ボルトの上には残らず、座金の外に転がり落ちる
      const r = Math.sqrt(r2) || 1e-4, nr = R_CLEAR * (1.02 + 0.2 * rnd());
      x = 0.5 + dx / r * nr; y = 0.5 + dy / r * nr;
    }
    gx[i] = x; gy[i] = y;
    place(i);
  }

  function fallOff(i) {
    gdead[i] = 1;
    let x = gx[i], y = gy[i];
    const out = 0.012 + rnd() * 0.05;
    if (x < 0) x = -out; else if (x > 1) x = 1 + out;
    if (y < 0) y = -out; else if (y > 1) y = 1 + out;
    x += (rnd() - 0.5) * 0.03; y += (rnd() - 0.5) * 0.03;
    fallen.push([x, y, gcol[i]]);
    bg.setTransform(DPR, 0, 0, DPR, 0, 0);
    bg.fillStyle = PAL_CSS[gcol[i]];
    bg.fillRect(P.x + x * P.s, P.y + y * P.s, 1.1, 1.1);
  }

  // ---------- 効果（UI 側の時間変化） ----------
  function updateFx(dt) {
    const T = S.T;
    for (let k = 0; k < barGlow.length; k++) {
      barGlow[k] *= Math.exp(-dt / 0.5);
      barWob[k] *= Math.exp(-dt / 0.35);
    }
    for (let k = ripples.length - 1; k >= 0; k--) if (T - ripples[k].t > 0.9) ripples.splice(k, 1);
    for (let k = sparkles.length - 1; k >= 0; k--) if (T - sparkles[k].t > sparkles[k].life) sparkles.splice(k, 1);
    // 余韻: 模様ができた後、静かにきらめく
    if (S.turned && T - S.turnT > 4 && sparkles.length < 9) {
      const rate = S.Esing > 0.3 ? 2 : 5;
      if (rnd() < rate * dt) {
        for (let t = 0; t < 12; t++) {
          const i = (rnd() * N) | 0;
          if (gdead[i] || gz[i] > 0) continue;
          const c = gcell[i];
          if (c < 0 || occ[c] < 2) continue;
          sparkles.push({ x: gx[i], y: gy[i], t: T, life: 0.6 + rnd() * 0.7, s: 0.7 + rnd() * 0.8 });
          break;
        }
      }
    }
  }

  // ---------- 描画 ----------
  function renderSand() {
    const buf = sand32, Ld = L, Lm = L - 2;
    buf.fill(0);
    // 1) 影（右下にわずかに落ちる。空中の粒は影が離れる）
    for (let i = 0; i < N; i++) {
      if (gdead[i]) continue;
      let px = (gx[i] * Ld) | 0, py = (gy[i] * Ld) | 0;
      const z = gz[i];
      let col = SH_GROUND;
      if (z > 0) {
        const o = z * Ld;
        px += (o * 0.45) | 0; py += (o * 0.6) | 0; col = SH_AIR;
      }
      px += 1; py += 1;
      if (px < 0 || py < 0 || px > Lm || py > Lm) continue;
      const k = py * Ld + px;
      if (buf[k] === 0) buf[k] = col;
      if (gbig[i]) { const k2 = k + Ld + 1; if (py < Lm && px < Lm && buf[k2] === 0) buf[k2] = col; }
    }
    // 2) 粒。重なると明るく（砂山）、空中の粒は少し上に見えて白く光る
    for (let i = 0; i < N; i++) {
      if (gdead[i]) continue;
      const px = (gx[i] * Ld) | 0;
      let py = (gy[i] * Ld) | 0;
      const z = gz[i], ci = gcol[i];
      let c = PAL[ci];
      if (z > 0) { py -= (z * Ld * 1.1) | 0; c = C_AIR; }
      if (px < 0 || py < 0 || px > Lm || py > Lm) continue;
      const k = py * Ld + px;
      const cur = buf[k];
      buf[k] = (cur >>> 24) === 255 ? C_PILE : c;
      if (z > 0.0025) {
        // 高く跳ねた粒は手前に近づいて少し大きく見える
        buf[k + 1] = C_AIR; buf[k + Ld] = PAL[ci]; buf[k + Ld + 1] = PAL_DIM[ci];
      } else if (gbig[i]) {
        if ((buf[k + 1] >>> 24) !== 255) buf[k + 1] = PAL_DIM[ci];
        if ((buf[k + Ld] >>> 24) !== 255) buf[k + Ld] = PAL_DIM[ci];
        if ((buf[k + Ld + 1] >>> 24) !== 255) buf[k + Ld + 1] = PAL_DIM2[ci];
      }
    }
    sandX.putImageData(sandImg, 0, 0);
  }

  function easeOut(t) { return 1 - (1 - t) * (1 - t) * (1 - t); }

  function drawPulse(cx, cy, ph, sc, alpha) {
    // 「ここをさわってね」の輪（文字なし）
    const t = ph % 1;
    const r = (8 + 46 * easeOut(t)) * sc;
    ui.lineWidth = 3 * sc;
    ui.strokeStyle = `rgba(255,255,255,${(1 - t) * 0.55 * alpha})`;
    ui.beginPath(); ui.arc(cx, cy, r, 0, TAU); ui.stroke();
    const t2 = (ph + 0.5) % 1, r2 = (8 + 46 * easeOut(t2)) * sc;
    ui.strokeStyle = `rgba(255,255,255,${(1 - t2) * 0.35 * alpha})`;
    ui.beginPath(); ui.arc(cx, cy, r2, 0, TAU); ui.stroke();
    const press = 0.5 + 0.5 * Math.cos(t * TAU);
    ui.fillStyle = `rgba(255,255,255,${(0.18 + 0.22 * press) * alpha})`;
    ui.beginPath(); ui.arc(cx, cy, (9 + 4 * press) * sc, 0, TAU); ui.fill();
  }

  let hintOn = false;
  function renderUI() {
    const T = S.T;
    ui.setTransform(DPR, 0, 0, DPR, 0, 0);
    ui.clearRect(0, 0, W, H);
    const sc = clamp(P.s / 800, 0.55, 1.3);

    // 音板
    if (S.revealT >= 0 && T > S.revealT) {
      const fe = easeOut(clamp((T - S.revealT) / 0.9, 0, 1));
      ui.globalAlpha = fe;
      ui.drawImage(frameSprite.cv, BA.x - frameSprite.pad, BA.y - frameSprite.pad, frameSprite.cw, frameSprite.ch);
      ui.globalAlpha = 1;
      for (let i = 0; i < bars.length; i++) {
        const t = clamp((T - S.revealT - i * 0.13) / 0.9, 0, 1);
        if (t <= 0) continue;
        const e = easeOut(t), b = bars[i], sp = barSprites[i];
        let ox = 0, oy = 0;
        if (BA.land) ox = (1 - e) * 40; else oy = (1 - e) * 40;
        const wob = barWob[i] * Math.sin(T * 75) * 2.2 * sc;
        if (BA.land) oy += wob; else ox += wob;
        ui.globalAlpha = e;
        ui.drawImage(sp.cv, b.x - sp.pad + ox, b.y - sp.pad + oy, sp.cw, sp.ch);
        // 今鳴っている音板はほんのり光る
        let gl = barGlow[i];
        if (i === S.cur && S.barTapped) gl = Math.max(gl, 0.18 + 0.22 * S.Esing);
        const shimmer = clamp(1 - Math.abs(T - S.revealT - i * 0.13 - 0.5) / 0.35, 0, 1) * 0.7;
        gl = Math.max(gl, shimmer);
        if (gl > 0.01) {
          const gs = barGlowSprites[i];
          ui.globalAlpha = e * gl;
          ui.globalCompositeOperation = 'lighter';
          ui.drawImage(gs.cv, b.x - gs.pad + ox, b.y - gs.pad + oy, gs.cw, gs.ch);
          ui.globalCompositeOperation = 'source-over';
        }
      }
      ui.globalAlpha = 1;
    }

    // 指の下の淡い輪
    for (const r of ripples) {
      const t = (T - r.t) / 0.9;
      ui.strokeStyle = `rgba(255,255,255,${0.22 * (1 - t)})`;
      ui.lineWidth = 2 * sc;
      ui.beginPath(); ui.arc(r.x, r.y, (10 + 70 * easeOut(t)) * sc, 0, TAU); ui.stroke();
    }

    // ヒント（文字を使わない）
    hintOn = false;
    if (!S.turned) {
      const idle = S.firstTap < 0 ? T - 1.2 : T - S.lastTap - 8;
      if (idle > 0) {
        hintOn = true;
        const a = Math.min(1, idle / 0.8);
        drawPulse(P.x + P.s * 0.66, P.y + P.s * 0.7, (T * 0.55) % 1, sc, a);
      }
    } else if (S.revealT >= 0) {
      const quietSince = Math.max(S.singUntil + 5, S.revealT + 3, S.lastBarTap + 25);
      if (T > quietSince && (!S.barTapped || T > S.lastBarTap + 25)) {
        hintOn = true;
        const a = Math.min(1, (T - quietSince) / 0.8);
        const target = S.cur < MODES.length - 1 ? S.cur + 1 : S.cur - 1;
        const b = bars[target];
        drawPulse(b.cx, b.cy, (T * 0.55) % 1, sc * 0.8, a);
      }
    }

    // きらめき（砂粒が光を受けて光る）
    for (const sp of sparkles) {
      const t = (T - sp.t) / sp.life;
      const a = Math.sin(t * Math.PI);
      const x = P.x + sp.x * P.s, y = P.y + sp.y * P.s, r = (2.2 + 2.8 * a) * sp.s * sc;
      ui.strokeStyle = `rgba(255,255,255,${0.75 * a})`;
      ui.lineWidth = 0.8;
      ui.beginPath(); ui.moveTo(x - r, y); ui.lineTo(x + r, y); ui.moveTo(x, y - r); ui.lineTo(x, y + r); ui.stroke();
      ui.fillStyle = `rgba(255,255,255,${0.9 * a})`;
      ui.beginPath(); ui.arc(x, y, 0.9, 0, TAU); ui.fill();
    }
  }

  function uiAnimating() {
    const T = S.T;
    if (ripples.length || sparkles.length || hintOn) return true;
    if (S.revealT >= 0 && T > S.revealT && T < S.revealT + 2.5) return true;
    for (let k = 0; k < barGlow.length; k++) if (barGlow[k] > 0.01 || barWob[k] > 0.01) return true;
    if (S.barTapped && S.Esing > 0.002) return true;
    if (!S.turned) return true; // ヒント待ち（軽い）
    return false;
  }

  // ---------- ループ ----------
  const perf = { sim: 0, sand: 0, ui: 0, frames: 0, slowSand: false };
  let lastNow = 0, frameNo = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (!lastNow) { lastNow = now; return; }
    const dms = now - lastNow;
    if (dms < 13) return; // 120Hz 画面でも 60fps 相当に抑える
    lastNow = now;
    const dt = Math.min(dms / 1000, 0.05);
    frameNo++;
    const t0 = performance.now();
    step(dt);
    const t1 = performance.now();
    // 砂: 動いた時だけ書き直す。重い端末では 30fps に落とす
    if (sandDirty && (!perf.slowSand || (frameNo & 1) === 0)) { renderSand(); sandDirty = false; }
    const t2 = performance.now();
    const anim = uiAnimating();
    // 余韻のきらめきやヒントだけの時は 30fps
    const lightOnly = anim && !ripples.length && S.Esing < 0.01 && !(S.revealT >= 0 && S.T < S.revealT + 2.5);
    if (uiDirty || (anim && (!lightOnly || (frameNo & 1) === 0))) { renderUI(); uiDirty = anim; }
    const t3 = performance.now();
    const k = 0.05;
    perf.sim += (t1 - t0 - perf.sim) * k;
    perf.sand += (t2 - t1 - perf.sand) * k;
    perf.ui += (t3 - t2 - perf.ui) * k;
    perf.frames++;
    if (perf.frames > 90 && perf.sim + perf.sand + perf.ui > 13) perf.slowSand = true;
  }

  // ---------- 起動 ----------
  scatter();
  layout();
  let rsT = 0;
  window.addEventListener('resize', () => { clearTimeout(rsT); rsT = setTimeout(layout, 120); });
  window.addEventListener('orientationchange', () => { clearTimeout(rsT); rsT = setTimeout(layout, 300); });
  renderSand(); sandDirty = false;
  renderUI();
  requestAnimationFrame(frame);

  // ヘッドレス検証用（遊びには影響しない）
  window.__f56 = {
    S, perf, MODES, N,
    tapPlate(nx, ny) { plateTap(P.x + nx * P.s, P.y + ny * P.s); },
    tapBar(i) { const b = bars[i]; const p = { preventDefault() {}, clientX: b.cx, clientY: b.cy, pointerId: 99 }; onDown(p); onUp(p); },
    sim(sec) { const n = Math.round(sec * 60); for (let k = 0; k < n; k++) step(1 / 60); renderSand(); sandDirty = false; renderUI(); },
    bench(frames) {
      const t0 = performance.now();
      for (let k = 0; k < frames; k++) { step(1 / 60); renderSand(); }
      return (performance.now() - t0) / frames;
    },
    audioProbe() {
      if (!A.ok) return null;
      if (!A.an) { A.an = A.ctx.createAnalyser(); A.an.fftSize = 2048; A.bus.connect(A.an); }
      const d = new Float32Array(A.an.fftSize); A.an.getFloatTimeDomainData(d);
      let s = 0; for (const v of d) s += v * v;
      return { state: A.ctx.state, rms: Math.sqrt(s / d.length) };
    },
    unlock() { audioUnlock(); },
    record(sec) { // 出力音を PCM で取り出す（検証用）
      return new Promise((res) => {
        const ac = A.ctx, sp = ac.createScriptProcessor(4096, 2, 2), chunks = [];
        sp.onaudioprocess = (e) => { chunks.push(Float32Array.from(e.inputBuffer.getChannelData(0))); };
        A.out.connect(sp); sp.connect(ac.destination);
        setTimeout(() => { A.out.disconnect(sp); sp.disconnect(); const n = chunks.reduce((a, c) => a + c.length, 0), o = new Float32Array(n); let k = 0; for (const c of chunks) { o.set(c, k); k += c.length; } res({ rate: ac.sampleRate, data: Array.from(o) }); }, sec * 1000);
      });
    },
    near(nx, ny, r) { // 検証用: 指定点の近くの粒の高さ
      let n = 0, air = 0, zmax = 0, zsum = 0;
      for (let i = 0; i < N; i++) { const dx = gx[i] - nx, dy = gy[i] - ny; if (dx * dx + dy * dy < r * r) { n++; if (gz[i] > 0) { air++; zsum += gz[i]; if (gz[i] > zmax) zmax = gz[i]; } } }
      return { n, air, zmax, zavg: air ? zsum / air : 0, L };
    },
    layoutInfo() { return { W, H, DPR, P: { ...P }, L, bars: bars.map((b) => ({ cx: b.cx, cy: b.cy })) }; },
    stats() {
      let air = 0, dead = 0;
      for (let i = 0; i < N; i++) { if (gdead[i]) dead++; else if (gz[i] > 0) air++; }
      return { air, dead, fallen: fallen.length, T: S.T, turned: S.turned, cur: S.cur, Esing: S.Esing, Etap: S.Etap, charge: S.charge };
    },
  };
})();
