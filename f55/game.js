'use strict';
/*
 * f55 墨流し (suminagashi)
 * 素の Canvas 2D のみで描画。外部画像・フォント・ライブラリなし。
 *
 * 模様の仕組み:
 *   絵の具は「多角形」として水面に浮かぶ。新しい滴は面積保存の押し広げ
 *   p' = c + (p-c)·sqrt(1 + r²/|p-c|²) で既存の模様を外へ押し出し、
 *   指でなぞると近くの頂点がガウス状の重みで一緒に引きずられる。
 *   伸びた辺は細分化し、縮んだ辺は間引いて頂点数を抑える。
 */
(() => {
  const TAU = Math.PI * 2;
  const cvs = document.getElementById('c');
  const ctx = cvs.getContext('2d', { alpha: false });
  const DEBUG = /[?&]debug\b/.test(location.search);
  const NOAUTO = /[?&]noauto\b/.test(location.search); // 確認用: 紙の自動送りを止める

  // ---------------------------------------------------------------- helpers
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const eOut = t => { t = clamp(t, 0, 1); return 1 - (1 - t) * (1 - t) * (1 - t); };
  const eIO = t => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  let seed = 7;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
  const rgb = (c, a) => (a === undefined ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`);
  function rrect(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath(); g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function ring(g, cx, cy, r0, r1) { g.beginPath(); g.arc(cx, cy, r1, 0, TAU); g.arc(cx, cy, r0, TAU, 0, true); g.closePath(); }

  // ---------------------------------------------------------------- paints
  // 藍, 山吹, 紅, 胡粉, 墨, 桜, 若竹 (隣り合う色の明暗差が大きくなる順)
  const PAINTS = [
    [30, 62, 134], [240, 168, 32], [196, 36, 60], [245, 241, 230],
    [32, 32, 38], [236, 142, 170], [44, 150, 106],
  ].map((c, i) => ({
    i, rgb: c, css: rgb(c),
    edge: i === 4 ? 'rgba(96,96,108,0.5)' : rgb(c.map(v => v * 0.55), i === 3 ? 0.35 : 0.5),
  }));
  // 混色: 反射率の幾何平均 (絵の具を混ぜたときの減法混色に近い)。3 色以上は濁った色になる
  const MUDC = [104, 90, 72];
  function muddy(c, k) {
    const g = (c[0] + c[1] + c[2]) / 3;
    return c.map((v, j) => clamp(lerp(lerp(v, g, k * 0.7), MUDC[j], k) * (1 - k * 0.12), 0, 255));
  }
  function mkPaint(i, c, mix) { return { i, rgb: c, css: rgb(c), edge: rgb(c.map(v => v * 0.55), 0.5), mix }; }
  function mixPaints(list) {
    const ids = new Set(list.map(p => p.i));
    if (ids.size <= 1) return list[0];
    const a = [0, 0, 0];
    for (const p of list) for (let j = 0; j < 3; j++) a[j] += Math.log((p.rgb[j] + 10) / 265);
    let c = a.map(v => Math.exp(v / list.length) * 265 - 10);
    const n = ids.size;
    if (n >= 3) c = muddy(c, clamp(0.4 + 0.1 * (n - 3), 0.4, 0.7));
    else c = c.map(v => Math.min(255, v * 1.08 + 6));
    return mkPaint(n >= 3 ? -2 : -1, c, n);
  }
  function blendPaint(p, c, k) { const m = p.rgb.map((v, j) => lerp(v, c[j], k)); return mkPaint(p.i, m, p.mix); }

  // ---------------------------------------------------------------- layout & resources
  const L = { W: 0, H: 0, dpr: 1, land: true, cx: 0, cy: 0, R: 100, dishR: 10, dishes: [], stack: null,
    pw: 1.32, ph: 1.0, slots: [], ropes: [], sw: 100, sh: 75 };
  const EXT = 1.03;
  let bgTub = null, bgWall = null, waterBase = null, waterOver = null, specC = null;
  let inkC = null, ictx = null, filmC = null, IS = 512, washi = null, fibers = null, SW = 600, SH = 455, shadowSprite = null;

  function layout() {
    // iOS Safari はキャンバスのメモリをすぐ返さないので、作り直す前に明示的に解放する
    for (const c of [bgTub, bgWall, waterBase, waterOver, inkC, inkCache]) if (c) c.width = c.height = 0;
    const W = Math.max(300, window.innerWidth | 0), H = Math.max(300, window.innerHeight | 0);
    L.W = W; L.H = H;
    L.dpr = Math.min(window.devicePixelRatio || 1, 2);
    cvs.width = Math.round(W * L.dpr); cvs.height = Math.round(H * L.dpr);
    cvs.style.width = W + 'px'; cvs.style.height = H + 'px';
    L.land = W >= H;
    let R;
    if (L.land) { R = Math.min(H * 0.4, W * 0.285); L.cx = W * 0.5 + R * 0.03; L.cy = H * 0.5; }
    else { R = Math.min(W * 0.4, H * 0.285); L.cx = W * 0.5; L.cy = H * 0.44; }
    L.R = R;
    L.dishR = R * 0.105;
    const dd = R * 1.16 + L.dishR * 1.45, n = PAINTS.length, span = 100 * Math.PI / 180;
    L.dishes = PAINTS.map((p, i) => {
      const a = L.land ? (-span / 2 + span * i / (n - 1)) : (Math.PI / 2 + span / 2 - span * i / (n - 1));
      return { x: L.cx + Math.cos(a) * dd, y: L.cy + Math.sin(a) * dd, a, r: L.dishR };
    });
    const pwPx = L.pw * R, phPx = L.ph * R;
    if (L.land) L.stack = { x: L.cx - R * 1.2 - pwPx / 2, y: L.cy + R * 0.12, rot: -0.06 };
    else L.stack = { x: W * 0.36, y: L.cy - R * 1.2 - phPx / 2, rot: 0.05 };

    // 机の上の道具: うちわ・すくい紙 (水面の掃除用)・くずかご
    if (L.land) {
      L.fan = { x: W * 0.115, y: H * 0.875, r: R * 0.25 };
      L.skim = { x: W * 0.15, y: H * 0.14, ang: -0.35 };
      L.box = { x: W * 0.935, y: H * 0.11, s: R * 0.2 };
      L.spots = [[0.07, 0.13, 0.5], [0.95, 0.93, -0.4], [0.05, 0.97, -0.3], [0.97, 0.17, 0.35], [0.31, 1.0, 0.15]];
    } else {
      L.fan = { x: W * 0.83, y: H * 0.9, r: R * 0.25 };
      L.skim = { x: W * 0.3, y: H * 0.935, ang: 0.12 };
      L.box = { x: W * 0.92, y: H * 0.075, s: R * 0.2 };
      L.spots = [[0.12, 0.97, 0.4], [0.93, 0.08, -0.35], [0.95, 0.99, 0.3], [0.05, 0.3, -0.45], [0.55, 1.0, -0.15]];
    }
    L.fan.ang = Math.atan2(L.cy - L.fan.y, L.cx - L.fan.x);
    L.skimLen = R * 1.0; L.skimW = R * 0.12;

    // 物干し (壁) のスロット。上の帯は見つけた印を並べる板
    const cols = L.land ? 3 : 2, rows = L.land ? 2 : 3;
    const mx = W * 0.05, cellW = (W - 2 * mx) / cols;
    const topY = H * (L.land ? 0.15 : 0.11), rowH = (H * 0.93 - topY) / rows;
    let sw = cellW * 0.82, sh = sw * L.ph / L.pw;
    if (sh > rowH * 0.74) { sh = rowH * 0.74; sw = sh * L.pw / L.ph; }
    L.sw = sw; L.sh = sh; L.rowH = rowH; L.ropes = []; L.slots = [];
    for (let r = 0; r < rows; r++) {
      L.ropes.push({ y0: topY + r * rowH, sag: H * 0.014 });
      for (let c = 0; c < cols; c++) { const x = mx + cellW * (c + 0.5); L.slots.push({ x, y: ropeY(r, x), row: r }); }
    }
    {
      const n = SEALS.length, perRow = L.land ? n : Math.ceil(n / 2), nr = Math.ceil(n / perRow);
      const bh = topY * 0.78, s = Math.min((W * 0.9) / perRow * 0.82, bh / nr * 0.8);
      const gap = Math.min((W * 0.9) / perRow, s * 1.3);
      L.board = { y: topY * 0.44, s, gap, perRow, nr, w: gap * perRow + s * 0.5, h: (nr - 1) * s * 1.12 + s * 1.3 };
    }

    IS = Math.round(clamp(2 * EXT * R * Math.min(L.dpr, 1.25), 256, 900));
    inkC = mk(IS, IS); ictx = inkC.getContext('2d');
    seed = 505; filmC = makeFilm();
    SW = Math.round(clamp(L.pw * R * Math.min(L.dpr, 1.6), 300, 760)); SH = Math.round(SW * L.ph / L.pw);
    seed = 101; washi = makeWashi(SW, SH); fibers = makeFibers(SW, SH);
    seed = 202; buildWater();
    seed = 303; buildBgTub();
    seed = 404; buildBgWall();
    buildShadowSprite();
    seed = 606; buildFanSprite();
    if (!mudC) initMud();
    if (skim) skimRest();
    markAll();
    for (let i = 0; i < hung.length; i++) { const s = L.slots[Math.min(i, L.slots.length - 1)]; hung[i].x = s.x; hung[i].y = s.y; }
  }
  function ropeY(r, x) { const rp = L.ropes[r]; const u = (x - L.W / 2) / (L.W * 0.47); return rp.y0 + rp.sag * (1 - u * u); }

  // ---------------------------------------------------------------- textures
  function drawFibers(g, w, h, k) {
    const s = w / 600; g.lineCap = 'round';
    const N = (w * h / 520) * k;
    for (let i = 0; i < N; i++) {
      const x = rnd() * w, y = rnd() * h, len = (8 + rnd() * 42) * s, a = rnd() * TAU, bend = (rnd() - 0.5) * len * 0.7;
      const lt = rnd() < 0.72;
      g.strokeStyle = lt ? `rgba(255,255,255,${0.25 + rnd() * 0.35})` : `rgba(160,140,105,${0.05 + rnd() * 0.10})`;
      g.lineWidth = (0.35 + rnd() * 0.9) * s;
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo((x + ex) / 2 - Math.sin(a) * bend, (y + ey) / 2 + Math.cos(a) * bend, ex, ey); g.stroke();
    }
  }
  function makeWashi(w, h) {
    const c = mk(w, h), g = c.getContext('2d'), s = w / 600;
    g.fillStyle = '#f3eee2'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x = rnd() * w, y = rnd() * h, r = (20 + rnd() * 70) * s;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      if (rnd() < 0.5) { gr.addColorStop(0, 'rgba(255,255,250,0.12)'); gr.addColorStop(1, 'rgba(255,255,250,0)'); }
      else { gr.addColorStop(0, 'rgba(196,182,155,0.08)'); gr.addColorStop(1, 'rgba(196,182,155,0)'); }
      g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    drawFibers(g, w, h, 1);
    for (let i = 0; i < w * h / 9000; i++) {
      g.fillStyle = `rgba(${120 + rnd() * 40 | 0},${95 + rnd() * 30 | 0},${60 + rnd() * 20 | 0},${0.15 + rnd() * 0.25})`;
      g.beginPath(); g.ellipse(rnd() * w, rnd() * h, (0.5 + rnd() * 1.6) * s, (0.4 + rnd() * 0.8) * s, rnd() * TAU, 0, TAU); g.fill();
    }
    return c;
  }
  // 絵の具の膜の厚みむら (低解像度で描いて拡大 → なめらか)
  function makeFilm() {
    const n = 192, c = mk(n, n), g = c.getContext('2d');
    for (let i = 0; i < 90; i++) {
      const x = rnd() * n, y = rnd() * n, r = (4 + rnd() * 22), sx = 0.5 + rnd() * 1.6;
      g.save(); g.translate(x, y); g.rotate(rnd() * TAU); g.scale(sx, 1 / sx);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
      const a = 0.25 + rnd() * 0.5;
      gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore();
    }
    return c;
  }
  function makeFibers(w, h) { const c = mk(w, h); drawFibers(c.getContext('2d'), w, h, 0.7); return c; }
  function decklePath(w, h, mirror) {
    const p = new Path2D(), a = Math.max(1.2, w * 0.004), pts = [];
    const edge = (x0, y0, x1, y1, nx, ny, n) => {
      let j = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n; j = j * 0.55 + (rnd() - 0.3) * a * 0.9;
        pts.push([lerp(x0, x1, t) + nx * j, lerp(y0, y1, t) + ny * j]);
      }
    };
    const n = Math.max(30, Math.round(w / 5)), m = Math.max(24, Math.round(h / 5));
    edge(0, 0, w, 0, 0, 1, n); edge(w, 0, w, h, -1, 0, m); edge(w, h, 0, h, 0, -1, n); edge(0, h, 0, 0, 1, 0, m);
    pts.forEach((q, i) => { const x = mirror ? w - q[0] : q[0]; i ? p.lineTo(x, q[1]) : p.moveTo(x, q[1]); });
    p.closePath();
    return p;
  }

  function buildWater() {
    const B = Math.round(clamp(2 * L.R * Math.min(L.dpr, 1.5), 256, 1024));
    waterBase = mk(B, B);
    let g = waterBase.getContext('2d');
    g.setTransform(B / 2, 0, 0, B / 2, B / 2, B / 2);
    // たらいの底板 (濡れた檜) を水越しに見る
    const nb = 5, bw = 2 / nb;
    for (let i = 0; i < nb; i++) {
      const x0 = -1 + i * bw;
      g.fillStyle = rgb([112 + rnd() * 16, 88 + rnd() * 12, 58 + rnd() * 10]); g.fillRect(x0, -1, bw, 2);
      for (let k = 0; k < 26; k++) {
        const x = x0 + rnd() * bw;
        g.strokeStyle = rnd() < 0.6 ? `rgba(60,40,22,${0.08 + rnd() * 0.12})` : `rgba(170,140,100,${0.05 + rnd() * 0.08})`;
        g.lineWidth = 0.002 + rnd() * 0.006;
        g.beginPath(); g.moveTo(x, -1);
        const amp = 0.004 + rnd() * 0.01, fr = 2 + rnd() * 5, ph = rnd() * TAU;
        for (let y = -1; y <= 1.001; y += 0.05) g.lineTo(x + Math.sin(y * fr + ph) * amp, y);
        g.stroke();
      }
      g.fillStyle = 'rgba(25,15,8,0.55)'; g.fillRect(x0 - 0.002, -1, 0.004, 2);
    }
    g.fillStyle = 'rgba(22,62,66,0.42)'; g.fillRect(-1, -1, 2, 2);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 14; i++) {
      const x = (rnd() - 0.5) * 1.4, y = (rnd() - 0.5) * 1.4 + 0.1, r = 0.15 + rnd() * 0.3;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,240,200,0.05)'); gr.addColorStop(1, 'rgba(255,240,200,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    g.globalCompositeOperation = 'source-over';
    let gr = g.createRadialGradient(0.12, 0.16, 0.2, 0, 0, 1.05);
    gr.addColorStop(0, 'rgba(5,15,15,0)'); gr.addColorStop(0.75, 'rgba(5,15,15,0.16)'); gr.addColorStop(1, 'rgba(5,12,12,0.62)');
    g.fillStyle = gr; g.fillRect(-1, -1, 2, 2);

    // 水面の上にのせる縁の影とメニスカス
    waterOver = mk(B, B); g = waterOver.getContext('2d'); g.setTransform(B / 2, 0, 0, B / 2, B / 2, B / 2);
    gr = g.createRadialGradient(0, 0, 0.8, 0, 0, 1.0);
    gr.addColorStop(0, 'rgba(10,8,5,0)'); gr.addColorStop(0.7, 'rgba(10,8,5,0.10)'); gr.addColorStop(1, 'rgba(10,8,5,0.46)');
    g.fillStyle = gr; g.fillRect(-1, -1, 2, 2);
    g.lineWidth = 0.008; g.strokeStyle = 'rgba(255,250,235,0.32)'; g.beginPath(); g.arc(0, 0, 0.992, -0.3, 1.9); g.stroke();
    g.lineWidth = 0.004; g.strokeStyle = 'rgba(255,250,235,0.16)'; g.beginPath(); g.arc(0, 0, 0.986, 2.4, 4.2); g.stroke();

    // 障子窓の映り込み (低解像度で描いて拡大 → 自然なぼけ)
    const sB = 160; specC = mk(sB, sB); g = specC.getContext('2d'); g.setTransform(sB / 2, 0, 0, sB / 2, sB / 2, sB / 2);
    gr = g.createLinearGradient(-1, -1, 0.7, 0.7);
    gr.addColorStop(0, 'rgba(255,255,255,0.40)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.05)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(-1, -1, 2, 2);
    g.save(); g.translate(-0.4, -0.48); g.rotate(-0.12);
    const ww = 0.56, wh = 0.44, cols = 4, rows = 3, gap = 0.022;
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++)
      g.fillRect(-ww / 2 + c * ww / cols + gap / 2, -wh / 2 + r * wh / rows + gap / 2, ww / cols - gap, wh / rows - gap);
    g.restore();
  }

  function drawTable(g, W, H) {
    const ph = Math.max(90, H / 5.2);
    for (let y = -rnd() * ph; y < H; y += ph) {
      g.fillStyle = rgb([72 + rnd() * 14, 47 + rnd() * 10, 30 + rnd() * 8]); g.fillRect(0, y, W, ph);
      for (let k = 0; k < ph / 2; k++) {
        const yy = y + rnd() * ph;
        g.strokeStyle = rnd() < 0.55 ? `rgba(30,18,10,${0.05 + rnd() * 0.12})` : `rgba(150,105,70,${0.04 + rnd() * 0.08})`;
        g.lineWidth = 0.6 + rnd() * 1.8;
        const amp = 1 + rnd() * 3, fr = 0.002 + rnd() * 0.006, p0 = rnd() * TAU;
        g.beginPath(); g.moveTo(0, yy);
        for (let x = 0; x <= W + 24; x += 24) g.lineTo(x, yy + Math.sin(x * fr + p0) * amp + Math.sin(x * fr * 3.1 + p0 * 2) * amp * 0.4);
        g.stroke();
      }
      g.fillStyle = 'rgba(18,9,4,0.6)'; g.fillRect(0, y, W, 1.6);
      g.fillStyle = 'rgba(255,220,180,0.06)'; g.fillRect(0, y + 1.6, W, 1);
    }
    const gr = g.createRadialGradient(W * 0.2, H * 0.1, 0, W * 0.35, H * 0.25, Math.hypot(W, H));
    gr.addColorStop(0, 'rgba(255,230,190,0.12)'); gr.addColorStop(0.45, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.4)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }

  function drawTubRim(g) {
    const { cx, cy, R } = L;
    const r0 = R * 1.035, r1 = R * 1.118, rh = R * 1.152;
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = R * 0.14 * L.dpr; g.shadowOffsetX = R * 0.06 * L.dpr; g.shadowOffsetY = R * 0.09 * L.dpr;
    g.fillStyle = '#2b1a0e'; g.beginPath(); g.arc(cx, cy, rh, 0, TAU); g.fill();
    g.restore();
    // 銅のたが
    let gr = g.createLinearGradient(cx - rh, cy - rh, cx + rh, cy + rh);
    gr.addColorStop(0, '#e6a86c'); gr.addColorStop(0.45, '#a8612f'); gr.addColorStop(1, '#55290f');
    g.fillStyle = gr; ring(g, cx, cy, r1 - 1, rh); g.fill();
    g.strokeStyle = 'rgba(255,225,175,0.5)'; g.lineWidth = 1.2; g.beginPath(); g.arc(cx, cy, rh - 1.6, Math.PI * 0.95, Math.PI * 1.62); g.stroke();
    g.strokeStyle = 'rgba(40,18,6,0.6)'; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, rh, 0, TAU); g.stroke();
    // 側板 (木口)
    const N = 36;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * TAU + 0.05, a1 = ((i + 1) / N) * TAU + 0.05;
      const tv = rnd() * 14; g.fillStyle = rgb([214 + tv + rnd() * 6, 178 + tv + rnd() * 6, 124 + tv * 0.8 + rnd() * 5]);
      g.beginPath(); g.arc(cx, cy, r1, a0, a1); g.arc(cx, cy, r0, a1, a0, true); g.closePath(); g.fill();
      g.save(); g.clip();
      for (let k = 0; k < 5; k++) {
        const rr = lerp(r0, r1, rnd());
        g.strokeStyle = `rgba(125,82,40,${0.10 + rnd() * 0.14})`; g.lineWidth = 0.5 + rnd();
        g.beginPath(); g.arc(cx, cy, rr, a0, a1); g.stroke();
      }
      g.restore();
      g.strokeStyle = 'rgba(70,40,18,0.6)'; g.lineWidth = 1.1;
      g.beginPath(); g.moveTo(cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0); g.lineTo(cx + Math.cos(a0) * r1, cy + Math.sin(a0) * r1); g.stroke();
    }
    gr = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
    gr.addColorStop(0, 'rgba(255,245,220,0.30)'); gr.addColorStop(0.5, 'rgba(255,245,220,0)'); gr.addColorStop(1, 'rgba(40,20,5,0.32)');
    g.fillStyle = gr; ring(g, cx, cy, r0, r1); g.fill();
    g.strokeStyle = 'rgba(60,35,15,0.65)'; g.lineWidth = 1.2; g.beginPath(); g.arc(cx, cy, r1, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(255,242,214,0.55)'; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, r0 + 0.8, 0, TAU); g.stroke();
    // 内壁
    gr = g.createRadialGradient(cx, cy, R * 0.99, cx, cy, r0);
    gr.addColorStop(0, '#36271a'); gr.addColorStop(1, '#8a6842');
    g.fillStyle = gr; ring(g, cx, cy, R * 0.985, r0); g.fill();
    gr = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
    gr.addColorStop(0, 'rgba(0,0,0,0.38)'); gr.addColorStop(1, 'rgba(255,230,190,0.16)');
    g.fillStyle = gr; ring(g, cx, cy, R * 0.985, r0); g.fill();
  }

  function drawDish(g, d, p) {
    const r = d.r, x = d.x, y = d.y;
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = r * 0.45 * L.dpr; g.shadowOffsetX = r * 0.12 * L.dpr; g.shadowOffsetY = r * 0.2 * L.dpr;
    g.fillStyle = '#e9e6df'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.restore();
    let gr = g.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
    gr.addColorStop(0, '#fdfcf8'); gr.addColorStop(1, '#d4cfc4');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(38,66,138,0.75)'; g.lineWidth = Math.max(1, r * 0.06); g.beginPath(); g.arc(x, y, r * 0.9, 0, TAU); g.stroke();
    gr = g.createRadialGradient(x + r * 0.15, y + r * 0.15, r * 0.1, x, y, r * 0.76);
    gr.addColorStop(0, '#f4f2ec'); gr.addColorStop(1, '#bdb7aa');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 0.76, 0, TAU); g.fill();
    // 絵の具
    const c = p.rgb;
    gr = g.createRadialGradient(x - r * 0.15, y - r * 0.15, r * 0.05, x, y, r * 0.62);
    gr.addColorStop(0, rgb(c.map(v => Math.min(255, v * 1.12 + 10)))); gr.addColorStop(0.8, rgb(c)); gr.addColorStop(1, rgb(c.map(v => v * 0.7)));
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 0.62, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.ellipse(x - r * 0.24, y - r * 0.26, r * 0.18, r * 0.09, -0.6, 0, TAU); g.fill();
  }

  function drawStackSheets(g) {
    const s = L.stack, w = L.pw * L.R, h = L.ph * L.R;
    for (let k = 4; k >= 0; k--) {
      g.save();
      g.translate(s.x + k * 1.3, s.y + k * 2.3); g.rotate(s.rot + (k ? (rnd() - 0.5) * 0.03 : 0));
      if (k === 4) {
        g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 14 * L.dpr; g.shadowOffsetX = 4 * L.dpr; g.shadowOffsetY = 7 * L.dpr;
        g.fillStyle = '#ddd6c8'; g.fillRect(-w / 2, -h / 2, w, h);
        g.shadowColor = 'transparent';
      }
      g.drawImage(washi, -w / 2, -h / 2, w, h);
      if (k) { g.fillStyle = `rgba(80,60,30,${0.03 * k})`; g.fillRect(-w / 2, -h / 2, w, h); }
      g.strokeStyle = 'rgba(120,100,75,0.4)'; g.lineWidth = 1; g.strokeRect(-w / 2, -h / 2, w, h);
      g.restore();
    }
  }

  function buildBgTub() {
    const { W, H, dpr } = L;
    bgTub = mk(W * dpr, H * dpr);
    const g = bgTub.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawTable(g, W, H);
    drawTubRim(g);
    L.dishes.forEach((d, i) => drawDish(g, d, PAINTS[i]));
    drawStackSheets(g);
  }

  function buildBgWall() {
    const { W, H, dpr } = L;
    bgWall = mk(W * dpr, H * dpr);
    const g = bgWall.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    let gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#f2ebdd'); gr.addColorStop(1, '#d8cdb9');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 40; i++) {
      const x = rnd() * W, y = rnd() * H, r = 40 + rnd() * 160;
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      if (rnd() < 0.5) { rg.addColorStop(0, 'rgba(255,252,240,0.10)'); rg.addColorStop(1, 'rgba(255,252,240,0)'); }
      else { rg.addColorStop(0, 'rgba(150,130,100,0.06)'); rg.addColorStop(1, 'rgba(150,130,100,0)'); }
      g.fillStyle = rg; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    for (let i = 0; i < W * H / 70; i++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.2)' : 'rgba(120,100,70,0.07)';
      g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 1.4, 1 + rnd() * 1.4);
    }
    // 窓からの光
    gr = g.createRadialGradient(W * 0.05, -H * 0.1, 0, W * 0.05, -H * 0.1, Math.hypot(W, H) * 0.9);
    gr.addColorStop(0, 'rgba(255,240,210,0.22)'); gr.addColorStop(0.5, 'rgba(255,240,210,0.06)'); gr.addColorStop(1, 'rgba(60,40,20,0.10)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // 幅木
    const by = H * 0.955;
    gr = g.createLinearGradient(0, by, 0, H);
    gr.addColorStop(0, '#6b4628'); gr.addColorStop(1, '#3c2514');
    g.fillStyle = gr; g.fillRect(0, by, W, H - by);
    g.fillStyle = 'rgba(255,225,180,0.25)'; g.fillRect(0, by, W, 1.2);
    g.fillStyle = 'rgba(60,40,20,0.18)'; g.fillRect(0, by - 6, W, 6);
    // 紐と釘
    for (let r = 0; r < L.ropes.length; r++) {
      const x0 = W * 0.03, x1 = W * 0.97;
      const path = () => { g.beginPath(); for (let x = x0; x <= x1 + 0.1; x += 16) { const y = ropeY(r, Math.min(x, x1)); x === x0 ? g.moveTo(x, y) : g.lineTo(x, y); } };
      g.save(); g.translate(2, 5); path(); g.strokeStyle = 'rgba(80,60,35,0.18)'; g.lineWidth = 3; g.stroke(); g.restore();
      path(); g.strokeStyle = '#a58c62'; g.lineWidth = Math.max(2, H * 0.0032); g.stroke();
      g.setLineDash([2, 3]); path(); g.strokeStyle = 'rgba(95,72,40,0.55)'; g.lineWidth = 1; g.stroke(); g.setLineDash([]);
      for (const x of [x0, x1]) {
        const y = ropeY(r, x);
        g.fillStyle = 'rgba(60,40,20,0.25)'; g.beginPath(); g.arc(x + 2, y + 3, 5, 0, TAU); g.fill();
        g.fillStyle = '#4a4440'; g.beginPath(); g.arc(x, y, 4.5, 0, TAU); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.4)'; g.beginPath(); g.arc(x - 1.4, y - 1.4, 1.5, 0, TAU); g.fill();
      }
    }
  }

  function buildShadowSprite() {
    const w = L.sw, h = L.sh, b = Math.round(w * 0.12);
    const c = mk(w + 2 * b, h + 2 * b), g = c.getContext('2d');
    g.shadowColor = 'rgba(40,25,10,0.5)'; g.shadowBlur = b * 0.55; g.shadowOffsetX = 10000;
    g.fillStyle = '#000'; g.fillRect(b - 10000, b, w, h);
    shadowSprite = { c, b };
  }

  // ---------------------------------------------------------------- marbling model
  let polys = [];       // { v: Float64Array(x,y,...), n, paint }  normalized tub coords (R = 1)
  let baseInk = null;   // 水面全体を覆った色
  let inkDirty = true, geomDirty = false, cullReq = false, totalV = 0;
  let clearX = null;    // 紙を剥がした範囲 (x <= clearX) のインクを消す
  // 描き直しが必要な範囲 (正規化座標)。null = 全体
  let dirtyAll = true, dx0 = 1e9, dy0 = 1e9, dx1 = -1e9, dy1 = -1e9;
  function markAll() { dirtyAll = true; inkDirty = true; }
  function markRect(x0, y0, x1, y1) {
    if (x0 < dx0) dx0 = x0; if (y0 < dy0) dy0 = y0; if (x1 > dx1) dx1 = x1; if (y1 > dy1) dy1 = y1;
    inkDirty = true;
  }
  let scratch = new Float64Array(1 << 15);

  function inflate(px, py, dA) {
    for (let k = 0; k < polys.length; k++) {
      const p = polys[k], v = p.v, m = p.n * 2;
      for (let i = 0; i < m; i += 2) {
        const dx = v[i] - px, dy = v[i + 1] - py, d2 = dx * dx + dy * dy;
        if (d2 < 1e-14) continue;
        const s = Math.sqrt(1 + dA / d2);
        v[i] = px + dx * s; v[i + 1] = py + dy * s;
      }
    }
    geomDirty = true; dirtyAll = true;
  }
  const SIG = 0.075, SIG_INV = 1 / (SIG * SIG), SIG_LIM = 9 * SIG * SIG;
  function drag(px, py, vx, vy) {
    for (let k = 0; k < polys.length; k++) {
      const p = polys[k], v = p.v, m = p.n * 2;
      for (let i = 0; i < m; i += 2) {
        const dx = v[i] - px, dy = v[i + 1] - py, d2 = dx * dx + dy * dy;
        if (d2 > SIG_LIM) continue;
        const f = Math.exp(-d2 * SIG_INV);
        v[i] += vx * f; v[i + 1] += vy * f;
      }
    }
    geomDirty = true;
    const r = 3 * SIG + Math.abs(vx) + Math.abs(vy) + 0.01;
    markRect(px - r, py - r, px + r, py + r);
  }
  function dragPath(x0, y0, x1, y1, k) {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    if (len < 1e-6) return;
    const n = Math.ceil(len / 0.007), sx = dx / n, sy = dy / n;
    for (let i = 0; i < n; i++) drag(x0 + sx * (i + 0.5), y0 + sy * (i + 0.5), sx * k, sy * k);
  }

  function refineAll() {
    const t0 = performance.now();
    refineInner();
    prof.refine += performance.now() - t0;
  }
  function refineInner() {
    let tot = 0;
    for (const p of polys) tot += p.n;
    const kq = Math.max(1, tot / 22000);
    const mxI = 0.0115 * kq, mnI = 0.0035 * kq, mxO = 0.12, mnO = 0.035;
    totalV = 0;
    for (const p of polys) { refinePoly(p, mxI, mnI, mxO, mnO); totalV += p.n; }
    geomDirty = false; inkDirty = true;
  }
  function refinePoly(p, mxI, mnI, mxO, mnO) {
    const v = p.v, n = p.n, O2 = 1.1 * 1.1;
    const mxI2 = mxI * mxI, mnI2 = mnI * mnI, mxO2 = mxO * mxO, mnO2 = mnO * mnO;
    let extra = 0, need = false;
    for (let i = 0; i < n; i++) {
      const a = i * 2, b = ((i + 1) % n) * 2;
      const x0 = v[a], y0 = v[a + 1], x1 = v[b], y1 = v[b + 1];
      const dx = x1 - x0, dy = y1 - y0, d2 = dx * dx + dy * dy;
      const out = x0 * x0 + y0 * y0 > O2 && x1 * x1 + y1 * y1 > O2;
      if (d2 > (out ? mxO2 : mxI2)) { need = true; extra += Math.ceil(Math.sqrt(d2) / (out ? mxO : mxI)); }
      else if (n > 16 && d2 < (out ? mnO2 : mnI2)) need = true;
    }
    if (!need) return;
    const cap = (n + extra + 4) * 2;
    if (scratch.length < cap) scratch = new Float64Array(Math.ceil(cap * 1.5));
    const s = scratch;
    let o = 0, lx = v[0], ly = v[1];
    s[o++] = lx; s[o++] = ly;
    for (let i = 1; i <= n; i++) {
      const j = (i % n) * 2, x = v[j], y = v[j + 1];
      const dx = x - lx, dy = y - ly, d2 = dx * dx + dy * dy;
      const out = lx * lx + ly * ly > O2 && x * x + y * y > O2;
      if (i < n && n > 16 && d2 < (out ? mnO2 : mnI2)) continue;
      const mx = out ? mxO : mxI;
      if (d2 > mx * mx) {
        const k = Math.ceil(Math.sqrt(d2) / mx);
        for (let m = 1; m < k; m++) { s[o++] = lx + dx * m / k; s[o++] = ly + dy * m / k; }
      }
      if (i === n) break;
      s[o++] = x; s[o++] = y; lx = x; ly = y;
    }
    if (o < 16) return;
    if (p.v.length < o) p.v = new Float64Array(Math.ceil(o * 1.3));
    p.v.set(s.subarray(0, o)); p.n = o / 2;
  }
  // 0: 水面と交わる, 1: 水面全体を覆う, 2: 水面の外
  function classify(p) {
    const v = p.v, n = p.n, R2 = 1.01 * 1.01;
    for (let i = 0; i < n; i++) {
      const a = i * 2, b = ((i + 1) % n) * 2, x0 = v[a], y0 = v[a + 1];
      if (x0 * x0 + y0 * y0 < R2) return 0;
      const dx = v[b] - x0, dy = v[b + 1] - y0, l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? clamp(-(x0 * dx + y0 * dy) / l2, 0, 1) : 0;
      const qx = x0 + dx * t, qy = y0 + dy * t;
      if (qx * qx + qy * qy < R2) return 0;
    }
    let inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const yi = v[i * 2 + 1], yj = v[j * 2 + 1];
      if ((yi > 0) !== (yj > 0)) {
        const xi = v[i * 2], xj = v[j * 2];
        if (0 < (xj - xi) * (0 - yi) / (yj - yi) + xi) inside = !inside;
      }
    }
    return inside ? 1 : 2;
  }
  function cull() {
    for (let i = polys.length - 1; i >= 0; i--) {
      if (classify(polys[i]) === 1) { baseInk = polys[i].paint; polys.splice(0, i + 1); break; }
    }
    for (let i = polys.length - 1; i >= 0; i--) if (classify(polys[i]) === 2) polys.splice(i, 1);
    markAll();
  }
  function tracePoly(g, p) {
    const v = p.v, n = p.n;
    g.beginPath(); g.moveTo(v[0], v[1]);
    for (let i = 2; i < n * 2; i += 2) g.lineTo(v[i], v[i + 1]);
    g.closePath();
  }
  function circlePoly(x, y, r, n, paint) {
    const v = new Float64Array(n * 2);
    for (let i = 0; i < n; i++) { const a = i / n * TAU; v[i * 2] = x + Math.cos(a) * r; v[i * 2 + 1] = y + Math.sin(a) * r; }
    return { v, n, paint };
  }
  // 1滴ごとの濃さのばらつき (薄いほど明るく)
  function tint(paint, k) {
    if (paint.i === 4) k *= 1.6;
    if (paint.i === 3) k *= 0.3;
    const c = paint.rgb.map(v => v + (250 - v) * k);
    return { i: paint.i, rgb: c, css: rgb(c), edge: paint.edge, mix: paint.mix };
  }
  function hasInk() { return polys.length > 0 || baseInk !== null; }
  function polyArea(p) {
    const v = p.v, n = p.n; let s = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) s += (v[j * 2] - v[i * 2]) * (v[j * 2 + 1] + v[i * 2 + 1]);
    return Math.abs(s) / 2;
  }
  function inPoly(p, x, y) {
    const v = p.v, n = p.n; let inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const yi = v[i * 2 + 1], yj = v[j * 2 + 1];
      if ((yi > y) !== (yj > y) && x < (v[j * 2] - v[i * 2]) * (y - yi) / (yj - yi) + v[i * 2]) inside = !inside;
    }
    return inside;
  }
  // その場所で一番上に見えている絵の具
  function paintAt(x, y) {
    for (let k = polys.length - 1; k >= 0; k--) if (inPoly(polys[k], x, y)) return polys[k].paint;
    return baseInk;
  }
  // 水面の絵の具の量 (広がりにくさ・沈む目安)。水面全体を覆った色は 1
  function inkLoad() { let s = baseInk ? 1 : 0; for (const p of polys) s += p.a || 0; return s; }
  const SINK_LOAD = 0.82;

  // ---------------------------------------------------------------- 濁り (模様が崩れて混ざった所)
  // 水面を 48x48 の升目で持ち、色と濃さを覚える。描く時はなめらかに拡大する。
  const MN = 48, mudA = new Float32Array(MN * MN), mudR = new Float32Array(MN * MN), mudG = new Float32Array(MN * MN), mudB = new Float32Array(MN * MN);
  let mudC = null, mudImg = null, mudDirty = false, mudSum = 0, mudDrawnAt = 0;
  function initMud() { mudC = mk(MN, MN); mudImg = mudC.getContext('2d').createImageData(MN, MN); }
  const cellOf = v => clamp(Math.floor((v + 1) / 2 * MN), 0, MN - 1);
  // まわりに見えている色を混ぜた濁り色 (色が多いほど茶色っぽく)
  function inkMixAt(x, y, rad) {
    const seen = [], ids = new Set();
    for (const [a, b] of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6], [0.42, 0.42], [-0.42, -0.42]]) {
      const px = x + a * rad, py = y + b * rad;
      if (px * px + py * py > 1) continue;
      const p = paintAt(px, py);
      if (p) { seen.push(p); ids.add(p.i); }
    }
    if (!seen.length) return null;
    const a = [0, 0, 0];
    for (const p of seen) for (let j = 0; j < 3; j++) a[j] += Math.log((p.rgb[j] + 10) / 265);
    const c = a.map(v => Math.exp(v / seen.length) * 265 - 10);
    return muddy(c, ids.size >= 3 ? 0.5 : ids.size === 2 ? 0.32 : 0.12);
  }
  function addMud(x, y, rad, amt, col) {
    if (!col) col = inkMixAt(x, y, rad);
    if (!col) return false;
    const c0 = cellOf(x - rad), c1 = cellOf(x + rad), r0 = cellOf(y - rad), r1 = cellOf(y + rad);
    for (let j = r0; j <= r1; j++) for (let i = c0; i <= c1; i++) {
      const qx = (i + 0.5) / MN * 2 - 1, qy = (j + 0.5) / MN * 2 - 1;
      const d2 = ((qx - x) * (qx - x) + (qy - y) * (qy - y)) / (rad * rad);
      if (d2 > 1 || qx * qx + qy * qy > 1.1) continue;
      const k = amt * (1 - d2) * (0.75 + Math.random() * 0.5);
      const idx = j * MN + i, a0 = mudA[idx], na = Math.min(1, a0 + k * (1 - a0));
      const w = na > 1e-4 ? k * (1 - a0) / na : 1;
      mudR[idx] = lerp(mudR[idx], col[0], w); mudG[idx] = lerp(mudG[idx], col[1], w); mudB[idx] = lerp(mudB[idx], col[2], w);
      mudA[idx] = na;
    }
    mudDirty = true;
    return true;
  }
  function mudAt(x, y) { return mudA[cellOf(y) * MN + cellOf(x)]; }
  function mudColAt(x, y) { const i = cellOf(y) * MN + cellOf(x); return [mudR[i], mudG[i], mudB[i]]; }
  function clearMud() { mudA.fill(0); mudDirty = true; }
  function updateMudCanvas() {
    mudDirty = false; mudDrawnAt = now;
    const d = mudImg.data; let sum = 0;
    for (let j = 0; j < MN; j++) for (let i = 0; i < MN; i++) {
      let wa = 0, wr = 0, wg = 0, wb = 0, ws = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const ii = i + a, jj = j + b;
        if (ii < 0 || jj < 0 || ii >= MN || jj >= MN) continue;
        const k = (a ? 1 : 2) * (b ? 1 : 2), idx = jj * MN + ii, m = mudA[idx] * k;
        wa += m; ws += k; wr += mudR[idx] * m; wg += mudG[idx] * m; wb += mudB[idx] * m;
      }
      const o = (j * MN + i) * 4, al = wa / ws;
      sum += mudA[j * MN + i];
      if (wa > 1e-4) { d[o] = wr / wa; d[o + 1] = wg / wa; d[o + 2] = wb / wa; }
      d[o + 3] = Math.min(0.9, al * 1.1) * 255;
    }
    mudSum = sum / (MN * MN * 0.785);
    mudC.getContext('2d').putImageData(mudImg, 0, 0);
  }
  // 濁りを描く (g の座標は水面の正規化座標 = 半径 1)
  function drawMudN(g) {
    if (mudSum < 0.002) return;
    g.drawImage(mudC, -1, -1, 2, 2);
  }

  function renderInk() {
    const t0 = performance.now();
    renderInkInner();
    prof.ink += performance.now() - t0; prof.inkN++;
  }
  // 紙を剥がしている間は模様が動かないので、描いた結果を写しておいて使い回す
  let inkCache = null, inkFrozen = false, lastFullInk = 0;
  function freezeInk() {
    clearX = null; dirtyAll = true; renderInkInner();
    if (!inkCache || inkCache.width !== IS) inkCache = mk(IS, IS);
    const g = inkCache.getContext('2d'); g.clearRect(0, 0, IS, IS); g.drawImage(inkC, 0, 0);
    inkFrozen = true; clearX = -L.pw / 2;
  }
  function renderInkInner() {
    if (inkFrozen && inkCache && inkCache.width === IS) {
      inkDirty = false; dirtyAll = false;
      const g = ictx, S = IS, k = S / (2 * EXT);
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S, S); g.drawImage(inkCache, 0, 0);
      if (clearX !== null) {
        g.setTransform(k, 0, 0, k, S / 2, S / 2);
        clearPeeled(g);
        g.setTransform(1, 0, 0, 1, 0, 0);
      }
      return;
    }
    inkFrozen = false;
    inkDirty = false;
    const g = ictx, S = IS, k = S / (2 * EXT);
    const part = !dirtyAll && dx1 > dx0 && (dx1 - dx0) * (dy1 - dy0) < 2.5;
    g.save();
    if (part) {
      // 指でなぞった周りだけ描き直す
      const px0 = Math.max(0, Math.floor((dx0 + EXT) * k) - 2), py0 = Math.max(0, Math.floor((dy0 + EXT) * k) - 2);
      const px1 = Math.min(S, Math.ceil((dx1 + EXT) * k) + 2), py1 = Math.min(S, Math.ceil((dy1 + EXT) * k) + 2);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.beginPath(); g.rect(px0, py0, px1 - px0, py1 - py0); g.clip();
      g.clearRect(px0, py0, px1 - px0, py1 - py0);
    } else { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S, S); }
    dirtyAll = false; dx0 = dy0 = 1e9; dx1 = dy1 = -1e9;
    g.setTransform(k, 0, 0, k, S / 2, S / 2);
    if (baseInk) { g.fillStyle = baseInk.css; g.fillRect(-EXT, -EXT, 2 * EXT, 2 * EXT); }
    g.lineJoin = 'round'; g.lineWidth = 1.1 / k;
    const edges = totalV < 14000;
    for (const p of polys) {
      tracePoly(g, p); g.fillStyle = p.paint.css; g.fill();
      if (edges) { g.strokeStyle = p.paint.edge; g.stroke(); }
    }
    // 膜のむら: ところどころ薄くして水が透ける
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 0.16;
    g.drawImage(filmC, 0, 0, S, S);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.setTransform(k, 0, 0, k, S / 2, S / 2);
    if (clearX !== null) clearPeeled(g);
    g.restore();
  }
  // 剥がした所 (紙の置き場所・向きに合わせて) のインクを消す
  let clearT = { ox: 0, oy: 0, rot: 0 };
  function clearPeeled(g) {
    g.save();
    g.translate(clearT.ox, clearT.oy); g.rotate(clearT.rot);
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,0.86)';
    const x0 = -L.pw / 2 - 0.012;
    g.fillRect(x0, -L.ph / 2 - 0.012, clearX - x0, L.ph + 0.024);
    g.restore();
  }

  // 紙に写し取る (水面を上から見た模様の鏡像になる)。pl = 紙の置き場所 {ox, oy, rot} (水面の正規化座標)
  function sheetXf(g, pl) {
    const w = SW, h = SH, k = w / L.pw, c = Math.cos(pl.rot), s = Math.sin(pl.rot);
    g.setTransform(-k * c, -k * s, -k * s, k * c, w / 2 + k * (c * pl.ox + s * pl.oy), h / 2 + k * (s * pl.ox - c * pl.oy));
  }
  function makeSheet(src, base, pl, withMud) {
    pl = pl || { ox: 0, oy: 0, rot: 0 };
    const w = SW, h = SH;
    const c = mk(w, h), g = c.getContext('2d');
    const dp = decklePath(w, h, false);
    g.save(); g.clip(dp);
    g.drawImage(washi, 0, 0, w, h);
    const k = w / L.pw;
    sheetXf(g, pl);
    // 水に触れた所だけ写る (はみ出した所は白いまま、水の縁の跡が付く)
    g.save();
    g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.clip();
    g.globalAlpha = 0.9;
    if (base) { g.fillStyle = base.css; g.fillRect(-2, -2, 4, 4); }
    for (const p of src) { tracePoly(g, p); g.fillStyle = p.paint.css; g.fill(); }
    g.globalAlpha = 0.3; g.lineWidth = 1 / k; g.lineJoin = 'round';
    for (const p of src) { tracePoly(g, p); g.strokeStyle = p.paint.edge; g.stroke(); }
    if (withMud) { g.globalAlpha = 0.95; drawMudN(g); }
    g.restore();
    g.lineWidth = 2.2 / k; g.strokeStyle = 'rgba(150,135,105,0.28)';
    g.beginPath(); g.arc(0, 0, 1.002, 0, TAU); g.stroke();
    g.setTransform(1, 0, 0, 1, 0, 0);
    // 解析用 (どれだけ写ったか)
    const an = analyzeSheet(c);
    // 和紙の地合いが絵の具越しに見える
    g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.4; g.drawImage(washi, 0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
    // 染み込みのむら
    for (let i = 0; i < 22; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = (0.05 + Math.random() * 0.18) * w;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(250,246,236,${0.04 + Math.random() * 0.06})`); gr.addColorStop(1, 'rgba(250,246,236,0)');
      g.globalAlpha = 1; g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    // 気泡で写らなかった小さな白い点
    const nb = 2 + (Math.random() * 5 | 0);
    for (let i = 0; i < nb; i++) {
      const x = (0.08 + Math.random() * 0.84) * w, y = (0.08 + Math.random() * 0.84) * h, r = (1.2 + Math.random() * 3.5) * w / 600;
      g.fillStyle = 'rgba(246,242,232,0.92)';
      g.beginPath(); g.ellipse(x, y, r, r * (0.6 + Math.random() * 0.4), Math.random() * TAU, 0, TAU); g.fill();
    }
    g.globalAlpha = 0.5; g.drawImage(fibers, 0, 0, w, h); g.globalAlpha = 1;
    g.restore();
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(120,100,70,0.2)'; g.stroke(dp);
    const sh = { c, back: null, an };
    makeBack(sh);
    return sh;
  }
  // 裏面 (薄く透けた模様)
  function makeBack(sh) {
    const w = SW, h = SH, bk = mk(w, h), b = bk.getContext('2d');
    b.save(); b.clip(decklePath(w, h, true));
    b.drawImage(washi, 0, 0, w, h);
    b.globalCompositeOperation = 'multiply'; b.globalAlpha = 0.28;
    b.translate(w, 0); b.scale(-1, 1); b.drawImage(sh.c, 0, 0, w, h);
    b.restore();
    sh.back = bk;
  }
  // 写った面積と色数を小さく縮めて数える
  let anC = null;
  function analyzeSheet(c) {
    const aw = 40, ah = 30;
    if (!anC) anC = mk(aw, ah);
    const g = anC.getContext('2d');
    g.clearRect(0, 0, aw, ah); g.drawImage(c, 0, 0, aw, ah);
    let d;
    try { d = g.getImageData(0, 0, aw, ah).data; } catch (_) { return { ink: 0.5, sat: 0.3 }; }
    let ink = 0, n = 0, sat = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 200) continue;
      n++;
      const r = d[i], gg = d[i + 1], b = d[i + 2];
      if (Math.abs(r - 243) + Math.abs(gg - 238) + Math.abs(b - 226) > 48) {
        ink++;
        const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
        sat += mx > 0 ? (mx - mn) / mx : 0;
      }
    }
    return { ink: n ? ink / n : 0, sat: ink ? sat / ink : 0 };
  }

  // ---------------------------------------------------------------- game state
  const drops = [], glides = [], ripples = [], brushes = [], drips = [], dishFx = [], leaving = [];
  const hung = [];
  const ptrs = new Map();
  let nextDish = 0, lockDish = -1, brushMix = null, lastDish = { i: -1, t: -9 };
  let scene = 'tub', cam = 0, camFrom = 0, camTo = 0, camT0 = 0, camDur = 1.6;
  let paper = null, carry = null;
  let roundStart = null, roundDrops = 0, lastInput = 0, demoCount = 0, lastDemo = -99, sceneShownAt = 0;
  let hintT0 = null, nudgeT = -9, wallReadyAt = 0, wallAutoAt = 0;
  let now = 0, lastT = 0, lastDraw = 0, lastActive = 0, strokeSpeed = 0;
  // 分岐のための状態
  const waves = [], winds = [], windFx = [], sinking = [], clouds = [], puddles = [], splashes = [], scattered = [], sparks = [], recentDrops = [], knockFx = [];
  const agit = new Float32Array(144);
  let multiT = -9, knockE = 0, lastKnockT = -9, fanE = 0, lastFanT = -9, shakeT0 = -9, shakeDur = 0, shakeAmp = 0, lastScrubMud = 0, lastSinkT = -99;
  const fan = { sw: 0, sv: 0, lift: 0, hold: null, holdT0: 0, nextPuff: 0 };
  let skim = { mode: 'rest', x: 0, y: 0, ang: 0, len: 100, t0: -9, dirt: [], amt: 0, gx: 0, gy: 0, vx: 0, vy: 0 };
  const boxBalls = [];
  let wipe = null, lastWipeSnd = 0, totalSkims = 0;
  const log = []; // 確認用: 起きた出来事
  const note = (k, x) => { log.push({ k, t: +now.toFixed(2), x }); if (log.length > 300) log.shift(); };
  let round = newRound();
  function newRound() {
    return { drops: 0, colors: new Set(), pos: [], spot: 0, mixDrops: 0, mudDrops: 0, sinks: 0, holds: 0, bigHolds: 0,
      strokeLen: 0, swirl: 0, comb: 0, knocks: 0, waveKnocks: 0, sloshes: 0, puffs: 0, windPuffs: 0, gales: 0, skims: 0, scrub: 0 };
  }

  const PT = { fly: 1.0, lay: 1.4, soak: 0.9, wait: 1.5, peel: 1.5, rise: 0.8, flip: 0.9, show: 2.6, carry: 1.9 };
  const NEXT = { fly: 'lay', lay: 'soak', soak: 'wait', wait: 'peel', peel: 'rise', rise: 'flip', flip: 'show', show: 'carry', carry: null };
  const AUTO_PAPER = 44;   // 最初に水面に触れてからこの秒数で紙が自動で来る (転機を60秒以内に)
  const DIAG = Math.PI / 2 - Math.atan2(1.0, 1.32); // ひし形に吊るす角度 (対角線が縦になる)
  const normAng = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };

  function addRipple(x, y, rMax, life, a) { ripples.push({ x, y, rMax, life, a, t0: now }); if (ripples.length > 60) ripples.shift(); }
  function spark(x, y, n, col, spd) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = (0.4 + Math.random()) * (spd || 120);
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, t0: now, life: 0.6 + Math.random() * 0.6, col: col || '255,230,150', s: 2 + Math.random() * 3 });
    }
    if (sparks.length > 160) sparks.splice(0, sparks.length - 160);
  }

  function addDrop(nx, ny, paint, held) {
    const r = Math.hypot(nx, ny);
    if (r > 0.9) { nx *= 0.9 / r; ny *= 0.9 / r; }
    const load = inkLoad(), over = load > SINK_LOAD;
    // 濁った所に落とすと色がくすむ
    const m = mudAt(nx, ny);
    if (m > 0.12) paint = blendPaint(paint, mudColAt(nx, ny), Math.min(0.7, m * 0.8));
    const r0 = 0.018;
    inflate(nx, ny, r0 * r0);
    const poly = circlePoly(nx, ny, r0, 40, tint(paint, Math.random() * 0.12));
    polys.push(poly);
    // 水面が混んでくると広がりにくくなり、入れすぎると沈む
    const f = clamp(1.6 - load, 0.3, 1);
    const sz = 0.115 + Math.random() * 0.035;
    const target = over ? 0.028 * 0.028 : sz * sz * f;
    poly.a = target;
    const d = { x: nx, y: ny, area: r0 * r0, target, held: held && !over, t0: now, lastRip: now, poly, f, sink: over, paint0: paint, brush: null, muddied: false };
    drops.push(d);
    const rs = Math.sqrt(target);
    addRipple(nx, ny, rs * 2.4 + 0.05, 1.2, 0.9);
    addRipple(nx, ny, rs * 1.5 + 0.03, 0.8, 0.5);
    if (over) sPlop(); else sPlip(0.85 + Math.random() * 0.35);
    roundDrops++;
    round.drops++; round.colors.add(paint.i);
    let near = 1;
    for (const q of round.pos) if (Math.hypot(q[0] - nx, q[1] - ny) < 0.1) near++;
    round.spot = Math.max(round.spot, near); round.pos.push([nx, ny]); if (round.pos.length > 80) round.pos.shift();
    // 一度にたくさんの色 (3 本指以上で同時に) → 混ざって濁った色に
    recentDrops.push(d);
    while (recentDrops.length && now - recentDrops[0].t0 > 0.22) recentDrops.shift();
    if (recentDrops.length >= 3 && !over && now - multiT < 0.6) {
      const mp = mixPaints(recentDrops.map(q => q.paint0));
      if (mp.mix >= 3) {
        for (const q of recentDrops) {
          if (!q.muddied) { round.mudDrops++; q.muddied = true; addMud(q.x, q.y, 0.13, 0.22, mp.rgb); }
          q.poly.paint = tint(mp, Math.random() * 0.05);
          if (q.brush) q.brush.paint = mp;
        }
        if (recentDrops.length === 3) { sMudSplat(); note('slap', recentDrops.length); }
      }
    }
    return d;
  }
  function brushDrop(nx, ny, held) {
    const i = nextDish;
    let paint = PAINTS[i];
    if (brushMix && brushMix.cols.length >= 2) {
      paint = mixPaints(brushMix.cols.map(k => PAINTS[k]));
      if (paint.mix >= 3) round.mudDrops++; else round.mixDrops++;
      note(paint.mix >= 3 ? 'mixMud' : 'mix', brushMix.cols.slice());
    }
    brushMix = null;
    const d = addDrop(nx, ny, paint, held);
    const b = { dish: i, x: d.x, y: d.y, t0: now, ph: 'down', drop: d, tb: 0, paint: d.muddied ? d.poly.paint : paint };
    brushes.push(b); d.brush = b;
    nextDish = lockDish >= 0 ? lockDish : (i + 1) % PAINTS.length;
    return d;
  }
  // 入れすぎた絵の具は広がらずに沈み、水が少し曇る
  function startSink(d) {
    round.sinks++; lastSinkT = now;
    sinking.push({ poly: d.poly, x: d.x, y: d.y, t0: now });
    clouds.push({ x: d.x, y: d.y, c: d.poly.paint.rgb, t0: now });
    if (clouds.length > 24) clouds.shift();
    addMud(d.x, d.y, 0.16, 0.1, muddy(d.poly.paint.rgb, 0.3));
    note('sink');
  }
  function finishDrops() {
    for (const d of drops) {
      if (d.sink) { const k = polys.indexOf(d.poly); if (k >= 0) polys.splice(k, 1); continue; }
      if (d.target > d.area) inflate(d.x, d.y, d.target - d.area);
    }
    for (const s of sinking) { const k = polys.indexOf(s.poly); if (k >= 0) polys.splice(k, 1); }
    drops.length = 0; sinking.length = 0;
    refineAll(); cull();
  }

  function resetRound() {
    polys = []; baseInk = null; drops.length = 0; glides.length = 0; clearX = null; inkFrozen = false;
    markAll(); geomDirty = false; totalV = 0;
    roundStart = null; roundDrops = 0; demoCount = 0; hintT0 = null;
    round = newRound(); clearMud();
    waves.length = 0; winds.length = 0; sinking.length = 0; clouds.length = 0; recentDrops.length = 0;
    agit.fill(0); knockE = 0; fanE = 0; brushMix = null;
  }

  // ---------------------------------------------------------------- input
  const toN = (x, y) => [(x - L.cx) / L.R, (y - L.cy) / L.R];
  function distSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
    return Math.hypot(px - ax - dx * t, py - ay - dy * t);
  }
  function inRotRect(x, y, cx, cy, rot, hw, hh) {
    const dx = x - cx, dy = y - cy, c = Math.cos(-rot), s = Math.sin(-rot);
    return Math.abs(dx * c - dy * s) < hw && Math.abs(dx * s + dy * c) < hh;
  }
  function hitDish(x, y) {
    let best = -1, bd = 1e9;
    L.dishes.forEach((d, i) => { const q = Math.hypot(x - d.x, y - d.y); if (q < d.r * 1.55 && q < bd) { bd = q; best = i; } });
    return best;
  }
  function hitStack(x, y) {
    const s = L.stack, w = L.pw * L.R, h = L.ph * L.R;
    return inRotRect(x, y, s.x, s.y, s.rot, w / 2 + 24, h / 2 + 24);
  }
  function hitFan(x, y) {
    const f = L.fan, hx = f.x - Math.cos(f.ang) * f.r * 2.0, hy = f.y - Math.sin(f.ang) * f.r * 2.0;
    return Math.hypot(x - f.x, y - f.y) < f.r * 1.2 || distSeg(x, y, f.x, f.y, hx, hy) < f.r * 0.35;
  }
  function hitSkim(x, y) {
    if (skim.mode !== 'rest') return false;
    const c = Math.cos(skim.ang), s = Math.sin(skim.ang), h = skim.len / 2;
    return distSeg(x, y, skim.x - c * h, skim.y - s * h, skim.x + c * h, skim.y + s * h) < L.skimW * 0.5 + 22;
  }
  const pudXY = q => [L.cx + q.nx * L.R, L.cy + q.ny * L.R];
  function hitPuddle(x, y) {
    for (let i = puddles.length - 1; i >= 0; i--) { const q = puddles[i], [px, py] = pudXY(q); if (Math.hypot(x - px, y - py) < q.rr * L.R * 1.2 + 12) return i; }
    return -1;
  }
  function hitScattered(x, y) {
    for (let i = scattered.length - 1; i >= 0; i--) {
      const q = scattered[i];
      if (q.ph !== 'rest') continue;
      const p = scatterPose(q);
      if (inRotRect(x, y, p.x, p.y, p.rot, L.pw * L.R * p.sc / 2 + 14, L.ph * L.R * p.sc / 2 + 14)) return i;
    }
    return -1;
  }
  function selectDish(i) {
    const quick = now - lastDish.t < 0.55;
    if (quick && lastDish.i === i) {
      // 同じ皿を続けて 2 回 → その色に決める (もう一度 2 回で元に戻る)
      lockDish = lockDish === i ? -1 : i; brushMix = null; nextDish = i;
      sLock(lockDish >= 0); note(lockDish >= 0 ? 'lock' : 'unlock', i);
      lastDish = { i: -1, t: -9 };
    } else if (quick && lastDish.i >= 0) {
      // 違う皿を続けて → 筆の中で色が混ざる (3 色以上は濁った色)
      if (!brushMix) brushMix = { cols: [lastDish.i] };
      if (!brushMix.cols.includes(i)) brushMix.cols.push(i);
      nextDish = brushMix.cols[0];
      sMixTick(brushMix.cols.length);
      lastDish = { i, t: now };
    } else {
      brushMix = null; nextDish = i;
      if (lockDish >= 0 && lockDish !== i) lockDish = -1;
      sTock();
      lastDish = { i, t: now };
    }
    dishFx.push({ i, t0: now });
  }

  function onDown(e) {
    e.preventDefault();
    audioUnlock();
    lastInput = now; lastActive = now;
    const x = e.clientX, y = e.clientY, id = e.pointerId;
    if (scene === 'wall') { wallDown(x, y); return; }
    if (scene !== 'tub') return;
    const cap = () => { try { cvs.setPointerCapture(id); } catch (_) { /* noop */ } };
    if (paper) {
      if (paper.ph !== 'fly') { cap(); ptrs.set(id, { mode: 'paper', sx: x, sy: y, lx: x, ly: y, t0: now, lt: performance.now() / 1000, moved: 0, vx: 0, vy: 0 }); }
      return;
    }
    if (carry) return;
    let i = hitScattered(x, y);
    if (i >= 0) { tidyScattered(i); return; }
    i = inRotRect(x, y, L.stack.x, L.stack.y, L.stack.rot, L.pw * L.R / 2, L.ph * L.R / 2) ? -1 : hitPuddle(x, y);
    if (i >= 0) { cap(); ptrs.set(id, { mode: 'wipe', sx: x, sy: y, lx: x, ly: y, t0: now, moved: 0 }); wipe = { x, y, t: now, on: true, ang: 0 }; return; }
    if (hitFan(x, y)) { cap(); ptrs.set(id, { mode: 'fan', t0: now }); fanDown(id); return; }
    if (hitSkim(x, y)) { cap(); ptrs.set(id, { mode: 'skim', lt: performance.now() / 1000 }); skimGrab(x, y); return; }
    const di = hitDish(x, y);
    if (di >= 0) { selectDish(di); return; }
    const [nx, ny] = toN(x, y), r = Math.hypot(nx, ny);
    if (r < 1.02) {
      cap();
      // 3 本以上の指で同時に (手のひらでばん) → 色がいっぺんに落ちて混ざる
      let fingers = 1; for (const q of ptrs.values()) if (q.mode === 'pending' || q.mode === 'drop' || q.mode === 'stroke') fingers++;
      if (fingers >= 3) multiT = now;
      ptrs.set(id, { mode: 'pending', t0: now, sx: x, sy: y, x: nx, y: ny, lx: nx, ly: ny, vx: 0, vy: 0, lt: performance.now() / 1000, acc: 0, drop: null, len: 0, turn: 0, la: null });
      if (roundStart === null) roundStart = now;
      return;
    }
    // ふちをトンと叩く (指を離した時)。ふちから水へなぞり始めたら、かき混ぜになる
    if (r < 1.25) { cap(); ptrs.set(id, { mode: 'rim', t0: now, sx: x, sy: y, ang: Math.atan2(ny, nx) }); if (roundStart === null) roundStart = now; return; }
    if (hitStack(x, y)) { cap(); ptrs.set(id, { mode: 'stack', sx: x, sy: y, t0: now }); }
  }
  function onMove(e) {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    const tm = performance.now();
    onMoveInner(p, e);
    prof.move += performance.now() - tm;
  }
  function onMoveInner(p, e) {
    e.preventDefault();
    lastInput = now;
    const list = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
    if (list.length) for (const ev of list) moveTo(p, ev.clientX, ev.clientY, ev.timeStamp);
    else moveTo(p, e.clientX, e.clientY, e.timeStamp);
  }
  function moveTo(p, x, y, ts) {
    const t = (ts > 0 ? ts : performance.now()) / 1000;
    switch (p.mode) {
      case 'pending': case 'drop': case 'stroke': moveWater(p, x, y, t); break;
      case 'wipe': moveWipe(p, x, y); break;
      case 'skim': moveSkim(p, x, y, t); break;
      case 'stack': if (Math.hypot(x - p.sx, y - p.sy) > 14) startCarry(p, x, y, t); break;
      case 'rim': {
        const [nx, ny] = toN(x, y);
        if (Math.hypot(x - p.sx, y - p.sy) > 14 && Math.hypot(nx, ny) < 1) {
          Object.assign(p, { mode: 'stroke', sx: x, sy: y, x: nx, y: ny, lx: nx, ly: ny, vx: 0, vy: 0, lt: t, acc: 0, drop: null, len: 0, turn: 0, la: null });
        }
        break;
      }
      case 'carry': moveCarry(p, x, y, t); break;
      case 'paper': movePaper(p, x, y, t); break;
    }
  }
  function moveWater(p, x, y, t) {
    let [nx, ny] = toN(x, y);
    const dist = Math.hypot(x - p.sx, y - p.sy);
    if (p.mode === 'pending' && dist > 14) p.mode = 'stroke';
    else if (p.mode === 'drop' && dist > 34) { p.mode = 'stroke'; if (p.drop) p.drop.held = false; }
    const r = Math.hypot(nx, ny);
    if (r > 0.995) { nx *= 0.995 / r; ny *= 0.995 / r; }
    if (p.mode === 'stroke') {
      dragPath(p.lx, p.ly, nx, ny, 0.8);
      const dt = Math.max(0.006, t - p.lt), seg = Math.hypot(nx - p.lx, ny - p.ly);
      p.vx = lerp(p.vx, (nx - p.lx) / dt, 0.35); p.vy = lerp(p.vy, (ny - p.ly) / dt, 0.35);
      p.acc += seg;
      if (p.acc > 0.055) { p.acc = 0; addRipple(nx, ny, 0.075, 0.6, 0.45); }
      strokeSpeed = Math.max(strokeSpeed, seg / dt);
      if (seg > 0.006) {
        const a = Math.atan2(ny - p.ly, nx - p.lx);
        if (p.la !== null) { let da = a - p.la; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU; p.turn += da; }
        p.la = a; p.len += seg;
      }
      scrub(nx, ny, seg, seg / dt);
    }
    p.lx = nx; p.ly = ny; p.lt = t;
    if (p.mode === 'pending') { p.x = nx; p.y = ny; }
  }
  // 同じ所を強くこすり続けると模様が崩れて濁る (ゆっくりなら崩れない)
  function scrub(x, y, seg, sp) {
    if (sp < 1.0 || !hasInk()) return;
    const i = clamp(Math.floor((x + 1) * 6), 0, 11), j = clamp(Math.floor((y + 1) * 6), 0, 11), k = j * 12 + i;
    agit[k] += seg * sp;
    if (agit[k] > 2.6 && now - lastScrubMud > 0.06) {
      lastScrubMud = now;
      if (addMud(x, y, 0.16, 0.06 * Math.min(3, agit[k] - 2.1))) { round.scrub++; if (round.scrub === 1) note('scrub'); }
    }
  }
  function onUp(e) {
    audioUnlock(); // iOS は指を離した時に音が解禁されることがある
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    ptrs.delete(e.pointerId);
    lastInput = now;
    endPointer(p, e.type === 'pointercancel');
  }
  function endPointer(p, cancel) {
    switch (p.mode) {
      case 'pending': if (!cancel) brushDrop(p.x, p.y, false); break;
      case 'drop':
        if (p.drop) { p.drop.held = false; round.holds++; if (p.drop.target > 0.045) round.bigHolds++; }
        break;
      case 'stroke': {
        const sp = Math.hypot(p.vx, p.vy);
        if (!cancel && sp > 0.08 && performance.now() / 1000 - p.lt < 0.1) {
          const k = Math.min(1, 1.4 / sp) * 0.6;
          glides.push({ x: p.lx, y: p.ly, vx: p.vx * k, vy: p.vy * k });
        }
        round.strokeLen += p.len; round.swirl = Math.max(round.swirl, Math.abs(p.turn));
        if (p.len > 0.9 && Math.abs(p.turn) < 1.6) round.comb++;
        break;
      }
      case 'rim': if (!cancel && now - p.t0 < 0.8) knock(p.ang); break;
      case 'wipe': endWipe(p, cancel); break;
      case 'fan': fan.hold = null; break;
      case 'skim': skimRelease(); break;
      case 'stack': if (!cancel) { if (hasInk()) startPaper(false); else { nudgeT = now; sRustle(0.5); } } break;
      case 'carry': carryRelease(p, cancel); break;
      case 'paper': paperUp(p, cancel); break;
    }
  }
  function cancelPointers() { const list = [...ptrs.values()]; ptrs.clear(); for (const p of list) endPointer(p, true); }
  cvs.addEventListener('pointerdown', onDown, { passive: false });
  cvs.addEventListener('pointermove', onMove, { passive: false });
  cvs.addEventListener('pointerup', onUp);
  cvs.addEventListener('pointercancel', onUp);
  cvs.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('dblclick', e => e.preventDefault());
  document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  document.addEventListener('visibilitychange', () => {
    if (!AC) return;
    if (document.hidden) AC.suspend(); else AC.resume();
  });
  let resizeTimer = 0;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(layout, 120); });

  // ---------------------------------------------------------------- たらいを叩く (波・大揺れ)
  function shake(dur, amp) { if (now - shakeT0 < shakeDur && amp < shakeAmp * (1 - (now - shakeT0) / shakeDur)) return; shakeT0 = now; shakeDur = dur; shakeAmp = amp; }
  function knock(ang) {
    knockE = knockE * Math.exp(-(now - lastKnockT) * 0.9) + 1; lastKnockT = now;
    const sx = Math.cos(ang), sy = Math.sin(ang);
    round.knocks++;
    shake(0.3, 1.5 + Math.min(3, knockE * 0.8));
    sKnock(0.85 + Math.random() * 0.3);
    knockFx.push({ ang, t0: now });
    addRipple(sx * 0.99, sy * 0.99, 2.1, 1.4, 0.75);
    addRipple(sx * 0.99, sy * 0.99, 1.2, 1.0, 0.4);
    if (knockE >= 3.4) { slosh(ang); knockE = 1.8; return; }
    if (hasInk()) {
      round.waveKnocks++;
      waves.push({ sx, sy, t0: now, A: 0.045 + Math.random() * 0.015, k: TAU / (0.2 + Math.random() * 0.07), ph: Math.random() * TAU, c: 2.0, dur: 1.25 });
    }
    note('knock');
  }
  function applyWave(w) {
    const age = now - w.t0;
    if (age < 0) return;
    const dx = -w.sx, dy = -w.sy, px = -dy, py = dx, front = w.c * age, wd = 0.22;
    const norm = w.c * w.dt / (wd * 1.7725);
    for (let k = 0; k < polys.length; k++) {
      const p = polys[k], v = p.v, m = p.n * 2;
      for (let i = 0; i < m; i += 2) {
        const rx = v[i] - w.sx, ry = v[i + 1] - w.sy, u = rx * dx + ry * dy, q = (u - front) / wd;
        if (q > 2.6 || q < -2.6) continue;
        const g = Math.exp(-q * q) * norm, amp = w.A * Math.exp(-u * 0.45);
        const s = Math.sin(w.k * u + w.ph) * amp * g, f = amp * 0.6 * g * Math.exp(-u * 1.5);
        v[i] += px * s + dx * f; v[i + 1] += py * s + dy * f;
      }
    }
    geomDirty = true; dirtyAll = true;
  }
  // 続けて強く叩くと大きく揺れて、模様が崩れて混ざり、水がこぼれる
  function slosh(ang) {
    round.sloshes++;
    const sx = Math.cos(ang), sy = Math.sin(ang);
    shake(0.9, 7); sSlosh();
    for (let i = 0; i < 4; i++) addRipple((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, 0.5 + Math.random() * 0.4, 1.2, 0.7);
    if (hasInk()) {
      waves.push({ sx, sy, t0: now, A: 0.12, k: TAU / 0.7, ph: Math.random() * TAU, c: 1.6, dur: 1.5 });
      waves.push({ sx: -sx, sy: -sy, t0: now + 0.5, A: 0.09, k: TAU / 0.5, ph: Math.random() * TAU, c: 1.6, dur: 1.5 });
      for (let i = 0; i < 3; i++) {
        const a = ang + Math.PI + (Math.random() - 0.5) * 1.8;
        glides.push({ x: sx * 0.6 + (Math.random() - 0.5) * 0.5, y: sy * 0.6 + (Math.random() - 0.5) * 0.5, vx: Math.cos(a) * 2.4, vy: Math.sin(a) * 2.4 });
      }
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        addMud(lerp(sx * 0.75, -sx * 0.4, t) + (Math.random() - 0.5) * 0.35, lerp(sy * 0.75, -sy * 0.4, t) + (Math.random() - 0.5) * 0.35, 0.32, 0.32);
      }
    }
    spill(ang);
    note('slosh');
  }
  function spill(ang) {
    const n = 2 + (Math.random() < 0.5 ? 1 : 0), col = inkMixAt(Math.cos(ang) * 0.8, Math.sin(ang) * 0.8, 0.25);
    for (let k = 0; k < n; k++) {
      let a = ang + (k - (n - 1) / 2) * 0.5 + (Math.random() - 0.5) * 0.2, x = 0, y = 0, tries = 0;
      do {
        const dist = L.R * (1.3 + Math.random() * 0.2);
        x = clamp(L.cx + Math.cos(a) * dist, 30, L.W - 30); y = clamp(L.cy + Math.sin(a) * dist, 30, L.H - 30);
        a += 0.33; tries++;
      } while (tries < 10 && (L.dishes.some(d => Math.hypot(d.x - x, d.y - y) < d.r * 2.3) || hitStack(x, y) || hitFan(x, y) || Math.hypot(x - L.box.x, y - L.box.y) < L.box.s * 1.2));
      const rr = 0.085 + Math.random() * 0.05;
      const [nx, ny] = toN(x, y);
      const near = puddles.find(q => Math.hypot(q.nx - nx, q.ny - ny) < q.rr + rr);
      if (near) { near.amt = Math.min(1.5, near.amt + 0.5); near.rr = Math.min(0.2, near.rr * 1.12); }
      else if (puddles.length < 7) {
        const pts = []; for (let i = 0; i < 16; i++) pts.push(0.78 + Math.random() * 0.34);
        puddles.push({ nx, ny, rr, amt: 1, born: now + 0.3, col, pts, rot: Math.random() * TAU });
      }
      for (let i = 0; i < 5; i++) splashes.push({ a: ang, tx: nx + (Math.random() - 0.5) * rr, ty: ny + (Math.random() - 0.5) * rr, t0: now + Math.random() * 0.12, h: 0.1 + Math.random() * 0.15, r: 2 + Math.random() * 3 });
    }
  }

  // ---------------------------------------------------------------- うちわ (そよ風・強風)
  function fanN() { const [x, y] = toN(L.fan.x, L.fan.y), l = Math.hypot(x, y); return [x / l, y / l]; }
  function fanDown(id) { fan.hold = id; fan.holdT0 = now; fan.nextPuff = now + 0.45; puff(1); }
  function puff(s) {
    fanE = fanE * Math.exp(-(now - lastFanT) * 0.75) + s; lastFanT = now;
    fan.sv += 7 + s * 4; fan.lift = 1;
    const [ex, ey] = fanN(), px = -ey, py = ex;
    round.puffs++;
    if (hasInk()) { round.windPuffs++; winds.push({ ex, ey, t0: now + 0.08, dur: 0.8, S: 0.15 * s, ph: Math.random() * TAU }); }
    windFx.push({ t0: now, s });
    for (let i = 0; i < 3; i++) { const o = (i - 1) * 0.3 + (Math.random() - 0.5) * 0.1; addRipple(ex * 0.8 + px * o, ey * 0.8 + py * o, 0.07 + 0.03 * s, 0.7, 0.35); }
    sPuff(s);
    note('puff');
    if (fanE >= 3.6) { gale(); fanE = 1.6; }
  }
  function applyWind(w) {
    const age = now - w.t0;
    if (age < 0) return;
    const u = clamp(age / w.dur, 0, 1);
    const amt = w.S * Math.sin(Math.PI * u) * Math.PI / (2 * w.dur) * w.dt;
    const dx = -w.ex, dy = -w.ey, px = -dy, py = dx;
    for (let k = 0; k < polys.length; k++) {
      const p = polys[k], v = p.v, m = p.n * 2;
      for (let i = 0; i < m; i += 2) {
        const rx = v[i] - w.ex, ry = v[i + 1] - w.ey, uu = rx * dx + ry * dy, vv = rx * px + ry * py;
        const f = Math.exp(-vv * vv * 1.2 - uu * 0.6) * (1 + 0.85 * Math.sin(vv * 11 + w.ph)) * amt;
        v[i] += dx * f + px * f * vv * 0.5; v[i + 1] += dy * f + py * f * vv * 0.5;
      }
    }
    geomDirty = true; dirtyAll = true;
  }
  // 強くあおぎすぎ → 模様が崩れて混ざり、紙の束が飛ぶ
  function gale() {
    round.gales++;
    sGale(); shake(0.5, 3);
    const [ex, ey] = fanN(), px = -ey, py = ex;
    if (hasInk()) {
      winds.push({ ex, ey, t0: now, dur: 1.1, S: 0.4, ph: Math.random() * TAU });
      for (let i = 0; i < 3; i++) {
        const o = (Math.random() - 0.5) * 0.9;
        glides.push({ x: ex * 0.7 + px * o, y: ey * 0.7 + py * o, vx: -ex * 1.8 + px * (Math.random() - 0.5) * 2.4, vy: -ey * 1.8 + py * (Math.random() - 0.5) * 2.4 });
      }
      for (let i = 0; i < 7; i++) { const t = i / 6, o = (Math.random() - 0.5) * 0.9; addMud(ex * lerp(0.75, -0.3, t) + px * o, ey * lerp(0.75, -0.3, t) + py * o, 0.3, 0.33); }
    }
    for (let i = 0; i < 6; i++) addRipple((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2, 0.15 + Math.random() * 0.2, 0.9, 0.6);
    scatterSheets(2 + (Math.random() < 0.5 ? 1 : 0));
    note('gale');
  }

  // ---------------------------------------------------------------- 飛び散った紙 (タップで束に戻す)
  function scatterSheets(n) {
    const free = L.spots.map((_, i) => i).filter(i => !scattered.some(q => q.spot === i));
    for (let k = 0; k < n && free.length; k++) {
      const spot = free.splice(Math.random() * free.length | 0, 1)[0];
      scattered.push({ spot, ph: 'fly', t0: now + k * 0.15, sc: 0.72, wob: Math.random() * TAU });
    }
    sRustle(1.2);
  }
  function scatterPose(q) {
    const s = L.stack, sp = L.spots[q.spot], tx = sp[0] * L.W, ty = sp[1] * L.H, tr = sp[2], e = now - q.t0;
    if (q.ph === 'fly') {
      const k = eIO(clamp(e / 1.2, 0, 1));
      return { x: lerp(s.x, tx, k), y: lerp(s.y, ty, k) - Math.sin(k * Math.PI) * L.R * 0.35, rot: lerp(s.rot, tr, k) + Math.sin(k * 9 + q.wob) * 0.3 * (1 - k), z: Math.sin(k * Math.PI), sc: lerp(1, q.sc, k) };
    }
    if (q.ph === 'back') {
      const k = eIO(clamp(e / 0.6, 0, 1));
      return { x: lerp(tx, s.x, k), y: lerp(ty, s.y, k) - Math.sin(k * Math.PI) * L.R * 0.25, rot: lerp(tr, s.rot, k), z: Math.sin(k * Math.PI) * 0.6, sc: lerp(q.sc, 1, k) };
    }
    const fl = Math.pow(Math.max(0, Math.sin(now * 1.3 + q.wob)), 8) * 0.05; // ときどき端がぴらっとめくれる
    return { x: tx, y: ty, rot: tr + fl, z: fl * 3, sc: q.sc };
  }
  function tidyScattered(i) { const q = scattered[i]; q.ph = 'back'; q.t0 = now; sRustle(0.7); note('tidy'); }

  // ---------------------------------------------------------------- 水たまりを布巾でふく
  function moveWipe(p, x, y) {
    const d = Math.hypot(x - p.lx, y - p.ly);
    p.moved += d; p.lx = x; p.ly = y;
    if (wipe) { wipe.x = x; wipe.y = y; wipe.t = now; wipe.ang += d * 0.015; }
    for (const q of puddles) { const [px, py] = pudXY(q); if (Math.hypot(x - px, y - py) < q.rr * L.R + 34) q.amt -= d / (q.rr * L.R * 6); }
    if (d > 2 && now - lastWipeSnd > 0.14) { lastWipeSnd = now; sWipe(0.6); }
  }
  function endWipe(p, cancel) {
    if (!cancel && p.moved < 14) {
      for (const q of puddles) { const [px, py] = pudXY(q); if (Math.hypot(p.sx - px, p.sy - py) < q.rr * L.R * 1.2 + 12) q.amt -= 0.36; }
      sWipe(1);
    }
    if (wipe) { wipe.on = false; wipe.t = now; }
  }

  // ---------------------------------------------------------------- すくい紙 (水面の絵の具と濁りを寄せて取る)
  function skimRest() {
    skim.mode = 'rest'; skim.x = L.skim.x; skim.y = L.skim.y; skim.ang = L.skim.ang; skim.len = L.skimLen; skim.dirt = []; skim.amt = 0;
  }
  function skimGrab(x, y) {
    Object.assign(skim, { mode: 'drag', gx: skim.x - x, gy: skim.y - y, t0: now, amt: 0, dirt: [], vx: 0, vy: 0 });
    sRustle(0.5);
  }
  function moveSkim(p, x, y, t) {
    const dt = Math.max(0.008, t - p.lt);
    p.lt = t;
    const nx = x + skim.gx, ny = y + skim.gy;
    skim.vx = lerp(skim.vx, (nx - skim.x) / dt, 0.3); skim.vy = lerp(skim.vy, (ny - skim.y) / dt, 0.3);
    const sp = Math.hypot(skim.vx, skim.vy);
    if (sp > 80) {
      // 進む向きに対して横向きになる (ちりとりのように)
      let da = Math.atan2(skim.vy, skim.vx) + Math.PI / 2 - skim.ang;
      while (da > Math.PI / 2) da -= Math.PI; while (da < -Math.PI / 2) da += Math.PI;
      skim.ang += da * Math.min(1, dt * 7);
    }
    const [ax, ay] = toN(skim.x, skim.y), [bx, by] = toN(nx, ny);
    skim.x = nx; skim.y = ny;
    skimSweep(ax, ay, bx, by, skim.ang);
  }
  function skimSweep(ax, ay, bx, by, ang) {
    const tx = Math.cos(ang), ty = Math.sin(ang), hl = skim.len / L.R / 2, hw = L.skimW / L.R / 2;
    let nx = -ty, ny = tx, mn = (bx - ax) * nx + (by - ay) * ny;
    if (mn < 0) { nx = -nx; ny = -ny; mn = -mn; }
    if (mn < 1e-5 || Math.hypot(bx, by) > 1 + hl) return;
    const onWater = Math.hypot(bx, by) < 1 + hl * 0.9;
    if (!onWater) return;
    if (baseInk) { const bp = circlePoly(0, 0, 1.06, 240, baseInk); bp.a = 1; polys.unshift(bp); baseInk = null; }
    const hit = (x, y) => {
      if (x * x + y * y > 1.3) return false;
      const rx = x - bx, ry = y - by, al = rx * tx + ry * ty;
      if (al > hl || al < -hl) return false;
      const dn = rx * nx + ry * ny;
      return dn <= hw && dn >= -hw - mn - 0.004;
    };
    let moved = 0;
    for (const p of polys) {
      const v = p.v, m = p.n * 2;
      let any = false;
      for (let i = 0; i < m; i += 2) if (hit(v[i], v[i + 1])) { any = true; break; }
      if (!any) continue;
      const a0 = polyArea(p);
      let c = 0;
      for (let i = 0; i < m; i += 2) {
        if (!hit(v[i], v[i + 1])) continue;
        const rx = v[i] - bx, ry = v[i + 1] - by, dn = rx * nx + ry * ny, push = hw + 0.004 - dn;
        v[i] += nx * push; v[i + 1] += ny * push; c++;
      }
      const a1 = polyArea(p);
      if (a0 > 1e-9 && p.a) p.a *= clamp(a1 / a0, 0, 1);
      moved += c;
      if (c > 4) addDirt(p.paint.rgb, c * Math.max(0.2, (a0 - a1) * 40));
    }
    // 濁りもいっしょに吸い取る
    let mudGot = 0;
    for (let j = 0; j < MN; j++) for (let i = 0; i < MN; i++) {
      const idx = j * MN + i;
      if (mudA[idx] < 0.01) continue;
      const qx = (i + 0.5) / MN * 2 - 1, qy = (j + 0.5) / MN * 2 - 1;
      if (!hit(qx, qy)) continue;
      mudGot += mudA[idx];
      if (mudA[idx] > 0.15) addDirt([mudR[idx], mudG[idx], mudB[idx]], mudA[idx] * 3);
      mudA[idx] *= 0.12; mudDirty = true;
    }
    for (let i = clouds.length - 1; i >= 0; i--) if (hit(clouds[i].x, clouds[i].y)) clouds.splice(i, 1);
    if (moved || mudGot) { geomDirty = true; markAll(); skim.amt += moved * 0.0004 + mudGot * 0.02; }
    strokeSpeed = Math.max(strokeSpeed, mn * 60);
  }
  function addDirt(c, w) {
    const d = skim.dirt.find(q => Math.abs(q.c[0] - c[0]) + Math.abs(q.c[1] - c[1]) + Math.abs(q.c[2] - c[2]) < 40);
    if (d) d.w += w; else if (skim.dirt.length < 9) skim.dirt.push({ c: c.slice(), w, x: Math.random(), y: Math.random() });
  }
  function skimRelease() {
    // つぶれて細くなった切れ端と、外へ押し出した絵の具を片付ける
    for (let i = polys.length - 1; i >= 0; i--) if (polyArea(polys[i]) < 6e-4) polys.splice(i, 1);
    cull();
    if (skim.amt > 0.02) {
      round.skims++; totalSkims++;
      Object.assign(skim, { mode: 'toss', t0: now, fx: skim.x, fy: skim.y, fa: skim.ang });
      sCrumple(); note('skim');
      if (!hasInk() && mudSum < 0.02) cleanSparkle();
    } else Object.assign(skim, { mode: 'back', t0: now, fx: skim.x, fy: skim.y, fa: skim.ang });
  }
  function cleanSparkle() {
    for (let i = 0; i < 10; i++) { const a = Math.random() * TAU, r = Math.random() * 0.85; spark(L.cx + Math.cos(a) * r * L.R, L.cy + Math.sin(a) * r * L.R, 2, '255,255,255', 60); }
    sChime([0, 4, 7], 0.05);
  }
  function skimPose() {
    const e = now - skim.t0;
    if (skim.mode === 'back') {
      const k = eIO(e / 0.35);
      let da = L.skim.ang - skim.fa; while (da > Math.PI / 2) da -= Math.PI; while (da < -Math.PI / 2) da += Math.PI;
      return { x: lerp(skim.fx, L.skim.x, k), y: lerp(skim.fy, L.skim.y, k), ang: skim.fa + da * k, ball: 0, z: Math.sin(k * Math.PI) * 0.5 };
    }
    if (skim.mode === 'toss') {
      // くしゃっと丸めて、くずかごへぽいっ
      const k1 = clamp(e / 0.3, 0, 1), k2 = eIO((e - 0.3) / 0.6);
      const bx = L.box.x, by = L.box.y - L.box.s * 0.15;
      return { x: lerp(skim.fx, bx, k2), y: lerp(skim.fy, by, k2) - Math.sin(k2 * Math.PI) * L.R * 0.5, ang: skim.fa + k2 * 6, ball: sm(k1), z: 1 };
    }
    if (skim.mode === 'enter') {
      const k = eIO(e / 0.5), sx = L.land ? -L.skimLen * 0.6 : L.skim.x, sy = L.land ? L.skim.y : L.H + L.skimLen * 0.3;
      return { x: lerp(sx, L.skim.x, k), y: lerp(sy, L.skim.y, k), ang: L.skim.ang, ball: 0, z: 0 };
    }
    return { x: skim.x, y: skim.y, ang: skim.ang, ball: 0, z: skim.mode === 'drag' ? 0.6 : 0 };
  }

  // ---------------------------------------------------------------- 紙を持って好きな所・向きに置く
  function startCarry(p, x, y, t) {
    const s = L.stack, c = Math.cos(-s.rot), sn = Math.sin(-s.rot), dx = p.sx - s.x, dy = p.sy - s.y;
    p.mode = 'carry';
    carry = { x: s.x, y: s.y, rot: s.rot, gx: dx * c - dy * sn, gy: dx * sn + dy * c, vx: 0, vy: 0, lt: t, t0: now, back: null };
    sRustle(0.6);
    moveCarry(p, x, y, t);
  }
  function moveCarry(p, x, y, t) {
    const C = carry;
    if (!C || C.back !== null) return;
    const dt = Math.max(0.008, t - C.lt); C.lt = t;
    const c = Math.cos(C.rot), s = Math.sin(C.rot);
    const lx = C.gx * c - C.gy * s, ly = C.gx * s + C.gy * c;
    const vx = (x - (C.x + lx)) / dt, vy = (y - (C.y + ly)) / dt;
    C.vx = lerp(C.vx, vx, 0.3); C.vy = lerp(C.vy, vy, 0.3);
    // つまんだ所に引っぱられて、紙の真ん中が後ろについてくるように回る
    const rr = L.R * 0.25;
    const w = clamp((lx * vy - ly * vx) / (lx * lx + ly * ly + rr * rr) * 0.9, -5, 5);
    C.rot += w * dt;
    const c2 = Math.cos(C.rot), s2 = Math.sin(C.rot);
    C.x = x - (C.gx * c2 - C.gy * s2); C.y = y - (C.gx * s2 + C.gy * c2);
  }
  function carryRelease(p, cancel) {
    const C = carry;
    if (!C) return;
    const [ox, oy] = toN(C.x, C.y), sp = Math.hypot(C.vx, C.vy) / L.R;
    if (!cancel && Math.hypot(ox, oy) < 1.0 && scene === 'tub' && !paper) {
      carry = null;
      startPaper(false, { ox, oy, rot: C.rot, speed: sp });
    } else { C.back = now; C.fx = C.x; C.fy = C.y; C.frot = normAng(C.rot); sRustle(0.4); }
  }

  // ---------------------------------------------------------------- paper sequence
  function startPaper(auto, place) {
    if (paper || scene !== 'tub') return;
    cancelPointers();
    glides.length = 0;
    const P = paper = { ph: 'fly', t0: now, auto, sheet: null, slot: 0, liftReq: false, early: false, nextDrip: 0,
      ox: 0, oy: 0, rot: 0, speed: 0, placed: !!place, bubbles: [], nb: 0, soakT0: 0, soakTime: 0, yank: null, res: null, info: null, quirks: [], rub: 0 };
    hintT0 = null;
    if (place) {
      P.ox = place.ox; P.oy = place.oy; P.rot = normAng(place.rot); P.speed = place.speed;
      const sp = place.speed;
      P.nb = sp > 3 ? 3 + Math.min(3, Math.floor(sp - 3)) : sp > 1.5 ? 1 + (Math.random() < 0.5 ? 1 : 0) : (Math.random() < 0.2 ? 1 : 0);
      enterPhase('lay');
      if (sp > 3) { sSplash(); for (let i = 0; i < 5; i++) addRipple(P.ox + (Math.random() - 0.5) * 0.8, P.oy + (Math.random() - 0.5) * 0.6, 0.2, 0.8, 0.7); }
      note('place', { ox: +P.ox.toFixed(2), oy: +P.oy.toFixed(2), rot: +P.rot.toFixed(2), sp: +sp.toFixed(2) });
    } else {
      P.nb = auto ? 0 : (Math.random() < 0.15 ? 1 : 0);
      sRustle(0.9);
      note(auto ? 'autoPaper' : 'paper');
    }
  }
  function enterPhase(ph) {
    const P = paper;
    P.ph = ph; P.t0 = now;
    if (ph === 'lay') {
      P.round = round;
      finishDrops();
      sSwish(1.2);
    } else if (ph === 'soak') {
      // 紙が水面で静止している間に写し取りを作る (動きの少ない瞬間なので一瞬の負荷が目立たない)
      P.soakT0 = now;
      if (mudDirty) updateMudCanvas();
      P.sheet = makeSheet(polys, baseInk, P, true);
      P.info = paperInfo(P);
      for (let i = 0; i < P.nb; i++) P.bubbles.push({ x: (Math.random() - 0.5) * L.pw * 0.78, y: (Math.random() - 0.5) * L.ph * 0.72, r: 0.035 + Math.random() * 0.035, t0: now + i * 0.12, gone: false });
      if (P.nb) sBubble();
    } else if (ph === 'peel') {
      P.soakTime = now - P.soakT0;
      applyQuirks(P);
      P.res = judge(P);
      note('judge', P.res);
      clearT = { ox: P.ox, oy: P.oy, rot: P.rot };
      clearX = -L.pw / 2; freezeInk(); markAll();
      sPeel(P.yank ? 2 : 1);
    } else if (ph === 'show') {
      reveal(P);
    } else if (ph === 'carry') {
      if (hung.length >= L.slots.length) { const old = hung.shift(); leaving.push({ h: old, t0: now }); }
      P.slot = hung.length;
      scene = 'toWall'; setCam(1, PT.carry);
      sRustle(0.6);
    }
  }
  function updatePaper() {
    const P = paper;
    if (!P) return;
    const e = now - P.t0;
    if (P.ph === 'peel') { clearX = -L.pw / 2 + L.pw * sm(e / peelDur(P)); markAll(); }
    if ((P.ph === 'rise' || P.ph === 'flip' || P.ph === 'show') && now > P.nextDrip) {
      // 持ち上げた紙からしずくが落ちて水面に輪ができる
      P.nextDrip = now + 0.18 + Math.random() * 0.4;
      const hp = P.ph === 'rise' ? { X: L.cx + P.ox * L.R, Y: L.cy + P.oy * L.R, w: L.pw * L.R } : heldPose();
      const hh = hp.w * L.ph / L.pw;
      const sx = hp.X + (Math.random() - 0.5) * hp.w * 0.9, sy = hp.Y + hh / 2 * (0.6 + Math.random() * 0.4);
      const [nx, ny] = toN(sx, sy);
      if (nx * nx + ny * ny < 0.9) { addRipple(nx, ny, 0.06 + Math.random() * 0.05, 0.9, 0.7); if (Math.random() < 0.5) sPlip(1.7 + Math.random() * 0.5, 0.25); }
    }
    let done = e >= (P.ph === 'peel' ? peelDur(P) : PT[P.ph]);
    if (P.ph === 'wait') done = P.liftReq || (P.auto ? e >= PT.wait : now - P.soakT0 >= 10.5);
    if (P.ph === 'soak' && P.liftReq && e >= (P.early ? 0.1 : P.yank ? 0.3 : PT.soak)) { enterPhase('peel'); return; }
    if (!done) return;
    if (P.ph === 'carry') {
      const sl = L.slots[P.slot], r = P.res;
      const h = { sheet: P.sheet, x: sl.x, y: sl.y, t: now, wet0: 1, ph: Math.random() * TAU, pinT: now, nextDrip: now + 1.2, a: 1,
        th: r.rot, seal: r.type, grade: r.grade, quirks: r.quirks, sw: 0, swv: 0, open: [false, false], dang: 0, dangV: 0, fall: null };
      hung.push(h);
      P.sheet.back = null;
      paper = null; scene = 'wall';
      resetRound();
      wallReadyAt = now + 1.0; wallAutoAt = now + 16;
      sClick(0.02); sClick(0.2);
      unlock(r);
      save();
      return;
    }
    enterPhase(NEXT[P.ph]);
  }
  const peelDur = P => (P.yank ? 0.42 : PT.peel);
  function setCam(to, dur) { camFrom = cam; camTo = to; camT0 = now; camDur = dur; }
  function goTub() {
    if (scene !== 'wall') return;
    scene = 'toTub'; setCam(0, 1.5);
    resetRound();
    sceneShownAt = now + 1.5;
  }
  // 紙の座標 (紙の中心が原点・紙の向き) へ
  function toPaper(x, y) {
    const P = paper, [nx, ny] = toN(x, y), dx = nx - P.ox, dy = ny - P.oy, c = Math.cos(P.rot), s = Math.sin(P.rot);
    return [dx * c + dy * s, -dx * s + dy * c];
  }
  function bubbleAt(x, y) {
    const [lx, ly] = toPaper(x, y);
    for (const b of paper.bubbles) if (!b.gone && Math.hypot(lx - b.x, ly - b.y) < b.r + 0.05) return b;
    return null;
  }
  function popBubble(b) {
    b.gone = true; b.popT = now;
    const P = paper, c = Math.cos(P.rot), s = Math.sin(P.rot);
    const x = P.ox + b.x * c - b.y * s, y = P.oy + b.x * s + b.y * c;
    if (x * x + y * y < 1) addRipple(x, y, 0.08, 0.6, 0.6);
    sBubblePop(1);
    note('pop');
  }
  function movePaper(p, x, y, t) {
    const dt = Math.max(0.008, t - p.lt), dx = x - p.lx, dy = y - p.ly;
    p.vx = lerp(p.vx, dx / dt, 0.4); p.vy = lerp(p.vy, dy / dt, 0.4);
    p.moved += Math.hypot(dx, dy); p.lx = x; p.ly = y; p.lt = t;
    const P = paper;
    if (!P || !(P.ph === 'soak' || P.ph === 'wait')) return;
    // なでて泡を紙の端へ押し出す
    const [lx, ly] = toPaper(x, y), [px, py] = toPaper(x - dx, y - dy), mx = lx - px, my = ly - py;
    P.rub += Math.hypot(mx, my);
    for (const b of P.bubbles) {
      if (b.gone || Math.hypot(lx - b.x, ly - b.y) > b.r + 0.08) continue;
      b.x += mx * 1.15; b.y += my * 1.15; b.push = now;
      if (Math.abs(b.x) > L.pw / 2 - b.r * 0.3 || Math.abs(b.y) > L.ph / 2 - b.r * 0.3) popBubble(b);
    }
  }
  function paperUp(p, cancel) {
    const P = paper;
    if (!P || cancel || !(P.ph === 'lay' || P.ph === 'soak' || P.ph === 'wait')) return;
    const dur = now - p.t0, sp = Math.hypot(p.vx, p.vy) / L.R;
    if (p.moved < 16 && dur < 0.6) {
      const b = P.ph !== 'lay' && bubbleAt(p.sx, p.sy);
      if (b) { b.r *= 0.6; b.push = now; sBubblePop(0.5); if (b.r < 0.022) popBubble(b); return; }
      P.liftReq = true;
      if (P.ph === 'lay') { P.early = true; note('early'); }
      return;
    }
    if (sp > 2.2 && P.ph !== 'lay') {
      // はじくように引っぱる → ずるっと剥がれて筋が付く
      P.liftReq = true; P.yank = { x: p.vx, y: p.vy };
      note('yank');
    }
  }

  // ---------------------------------------------------------------- 写り方の違い・結果の判定
  function paperInfo(P) {
    const c = Math.cos(P.rot), s = Math.sin(P.rot);
    let inW = 0, muddyN = 0, tot = 0;
    for (let j = 0; j < 9; j++) for (let i = 0; i < 12; i++) {
      const lx = ((i + 0.5) / 12 - 0.5) * L.pw, ly = ((j + 0.5) / 9 - 0.5) * L.ph;
      const x = P.ox + lx * c - ly * s, y = P.oy + lx * s + ly * c;
      tot++;
      if (x * x + y * y > 1) continue;
      inW++;
      if (mudAt(x, y) > 0.3) muddyN++;
      else { const pa = paintAt(x, y); if (pa && pa.i === -2) muddyN += 0.8; } // 一度にたくさん落として濁った色
    }
    const ids = new Set();
    if (baseInk) ids.add(baseInk.i);
    for (const p of polys) {
      const v = p.v;
      for (let i = 0; i < p.n; i += 3) {
        const dx = v[i * 2] - P.ox, dy = v[i * 2 + 1] - P.oy, lx = dx * c + dy * s, ly = -dx * s + dy * c;
        if (Math.abs(lx) < L.pw / 2 && Math.abs(ly) < L.ph / 2 && v[i * 2] * v[i * 2] + v[i * 2 + 1] * v[i * 2 + 1] < 1) { ids.add(p.paint.i); break; }
      }
    }
    const an = P.sheet.an;
    return { ink: an.ink, sat: an.sat, out: 1 - inW / tot, mud: inW ? muddyN / inW : 0, colors: ids.size };
  }
  function applyQuirks(P) {
    const sh = P.sheet, g = sh.c.getContext('2d'), w = SW, h = SH, st = P.soakTime, q = P.quirks, k = w / L.pw;
    g.save(); g.globalCompositeOperation = 'source-atop';
    if (st < 0.5) {
      // 持ち上げるのが早すぎ → 薄く、まだらに
      q.push('usui');
      g.globalAlpha = 0.5; g.drawImage(washi, 0, 0, w, h);
      for (let i = 0; i < 12; i++) {
        const x = Math.random() * w, y = Math.random() * h, r = (0.08 + Math.random() * 0.16) * w;
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(246,242,232,0.7)'); gr.addColorStop(1, 'rgba(246,242,232,0)');
        g.globalAlpha = 1; g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
    } else if (st > 7) {
      // 長く置きすぎ → 水を吸いすぎて、にじんでぼやける
      q.push('nijimi');
      const kk = clamp((st - 7) / 3, 0.5, 1), sm2 = mk(w / 12, h / 12);
      sm2.getContext('2d').drawImage(sh.c, 0, 0, w / 12, h / 12);
      g.globalAlpha = 0.8 * kk; g.drawImage(sm2, -w * 0.015, -h * 0.015, w * 1.03, h * 1.03);
      g.globalAlpha = 0.35 * kk; g.drawImage(sm2, w * 0.01, h * 0.012, w, h);
      g.globalAlpha = 0.5; g.lineWidth = w * 0.006; g.strokeStyle = 'rgba(160,140,110,0.5)';
      for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, w * (0.1 + Math.random() * 0.15), h * (0.1 + Math.random() * 0.15), Math.random() * TAU, 0, TAU); g.stroke(); }
    }
    // 泡が残っていた所は白く抜ける
    const left = P.bubbles.filter(b => !b.gone);
    if (left.length) {
      q.push('awa');
      g.globalAlpha = 1;
      for (const b of left) {
        const u = w / 2 - k * b.x, v = h / 2 + k * b.y, r = b.r * k;
        const gr = g.createRadialGradient(u, v, r * 0.6, u, v, r * 1.05);
        gr.addColorStop(0, 'rgba(244,240,229,0.97)'); gr.addColorStop(1, 'rgba(244,240,229,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(u, v, r * 1.05, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(150,135,110,0.35)'; g.lineWidth = Math.max(1, w * 0.002); g.beginPath(); g.arc(u, v, r * 0.85, 0, TAU); g.stroke();
      }
    }
    // はじいて剥がした → 引きずった筋
    if (P.yank) {
      q.push('zuru');
      const c = Math.cos(P.rot), s = Math.sin(P.rot), yx = P.yank.x * c + P.yank.y * s, yy = -P.yank.x * s + P.yank.y * c, l = Math.hypot(yx, yy) || 1;
      const dx = -yx / l, dy = yy / l, tmp = mk(w, h);
      tmp.getContext('2d').drawImage(sh.c, 0, 0);
      for (let i = 1; i <= 10; i++) { g.globalAlpha = 0.15 * (1 - i / 11); g.drawImage(tmp, -dx * i * w * 0.013, -dy * i * w * 0.013); }
      g.globalAlpha = 0.25; g.lineWidth = Math.max(1, w * 0.003);
      for (let i = 0; i < 14; i++) {
        const x = Math.random() * w, y = Math.random() * h, L2 = w * (0.1 + Math.random() * 0.25);
        g.strokeStyle = 'rgba(250,248,240,0.8)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x - dx * L2, y - dy * L2); g.stroke();
      }
    }
    g.restore();
    if (P.info.out > 0.15) q.push('tsuki');
    if (Math.abs(normAng(P.rot)) > 2.45) q.push('sakasa'); // 紙をさかさまに置いた → 壁でも、はんこも、さかさま
    if (q.length) makeBack(sh);
  }
  const SUMI = new Set([0, 3, 4]);
  function judge(P) {
    const R0 = P.round, I = P.info, q = P.quirks, left = P.bubbles.filter(b => !b.gone).length;
    let type;
    const onlySumi = [...R0.colors].every(i => SUMI.has(i)) && R0.colors.has(4) && R0.colors.size >= 2;
    if (I.ink < 0.05) type = 'shiro';
    else if (I.mud > 0.24 || (R0.mudDrops >= 3 && I.mud > 0.08) || (R0.scrub >= 6 && I.mud > 0.08)) type = 'doro';
    else if (R0.sloshes + R0.gales > 0) type = 'arashi';
    else if (I.colors <= 1 && I.ink > 0.3) type = 'issyoku';
    else if (onlySumi && R0.drops >= 4) type = 'sumi';
    else if (R0.spot >= 7 && R0.strokeLen < 1.5 && !R0.waveKnocks && !R0.windPuffs) type = 'nenrin';
    else if (R0.waveKnocks >= 1) type = 'nami';
    else if (R0.windPuffs >= 1) type = 'kaze';
    else if (R0.swirl > 4.5) type = 'uzu';
    else if (R0.comb >= 3) type = 'kushi';
    else if (R0.bigHolds >= 2) type = 'botan';
    else if (R0.mixDrops >= 2) type = 'maze';
    else if (R0.drops >= 6 && R0.strokeLen < 0.6) type = 'potsu';
    else type = 'nagare';
    // 置いた向きで干し方が変わる (横・縦・ひし形)
    const a = normAng(P.rot), ah = Math.abs(normAng(a * 2) / 2) * 180 / Math.PI;
    const style = ah < 22 ? 0 : ah > 68 ? 1 : 2;
    const cand = style === 0 ? [0, Math.PI, -Math.PI] : style === 1 ? [Math.PI / 2, -Math.PI / 2] : [DIAG, -DIAG, Math.PI - DIAG, DIAG - Math.PI];
    // さかさまに置いた紙は、紙の上を上にして干す → 水面で見た模様がさかさまに見える
    const want = q.includes('sakasa') ? a - Math.PI : a;
    let th = cand[0];
    for (const c of cand) if (Math.abs(normAng(c - want)) < Math.abs(normAng(th - want))) th = c;
    if (Math.abs(th - a) > Math.PI) th += th < a ? TAU : -TAU;
    // 出来ばえ (大成功 / 普通 / いまいち)
    let sc = 0.35 + 0.3 * clamp(I.ink / 0.45, 0, 1) + 0.15 * clamp((I.colors - 1) / 3, 0, 1);
    if (['nenrin', 'nami', 'kaze', 'uzu', 'kushi', 'sumi', 'botan', 'maze'].includes(type)) sc += 0.15;
    if (P.soakTime >= 1 && P.soakTime <= 5.5) sc += 0.1;
    sc -= I.mud * 1.1;
    if (q.includes('usui')) sc -= 0.4;
    if (q.includes('nijimi')) sc -= 0.3;
    sc -= 0.09 * Math.min(4, left);
    if (q.includes('zuru')) sc -= 0.06;
    if (q.includes('tsuki')) sc -= 0.04;
    if (type === 'shiro') sc -= 0.5;
    if (type === 'arashi') sc -= 0.12;
    const grade = sc >= 0.84 ? 2 : sc >= 0.5 ? 1 : 0;
    return { type, quirks: q.slice(), style, grade, score: +sc.toFixed(2), rot: th, ink: +I.ink.toFixed(2), mud: +I.mud.toFixed(2), out: +I.out.toFixed(2), colors: I.colors, soak: +P.soakTime.toFixed(1) };
  }
  // 見せる時の演出 (文字なし: 花丸・丸・しずく と 印)
  function reveal(P) {
    const r = P.res;
    P.stampT = now + 0.55;
    const hp = heldPose();
    if (r.grade === 2) { sChime([0, 4, 7, 12], 0.09); for (let i = 0; i < 4; i++) setTimeout(() => spark(hp.X + (Math.random() - 0.5) * hp.w, hp.Y + (Math.random() - 0.5) * hp.w * 0.6, 10, '255,215,110', 220), i * 160); }
    else if (r.grade === 1) { sChime([0, 7], 0.12); spark(hp.X, hp.Y - hp.w * 0.3, 8, '255,235,170', 140); }
    else sBoing();
  }

  // ---------------------------------------------------------------- 紙の姿勢 (側面から見た曲がり) を計算
  function paperProfile(pose) {
    const pw = L.pw, s = pose.s, th = Math.max(1e-4, pose.th), z0 = pose.z0, Nc = 18, pts = [];
    const xc = -pw / 2 + s * pw;
    const Lc = pose.mode === 'lay' ? (1 - s) * pw : s * pw;
    const dir = pose.mode === 'lay' ? 1 : -1;
    const kap = th / Math.max(Lc, 1e-4);
    for (let i = 0; i <= Nc; i++) {
      const w = Lc * i / Nc, a = kap * w;
      const dx = kap > 1e-3 ? Math.sin(a) / kap : w, dz = kap > 1e-3 ? (1 - Math.cos(a)) / kap : 0;
      pts.push({ x: xc + dir * dx, z: z0 + dz, a });
    }
    let flat = null;
    if (z0 < 1e-4) {
      if (pose.mode === 'lay' && s > 0) flat = [-pw / 2, xc];
      if (pose.mode === 'peel' && s < 1) flat = [xc, pw / 2];
    }
    // 紙のどの範囲 (左端からの長さ) が持ち上がっているか
    const u0 = pose.mode === 'lay' ? s * pw : 0, u1 = pose.mode === 'lay' ? pw : s * pw;
    return { pts, flat, dir, u0, u1, elevated: Lc > 1e-4 };
  }
  function tubPose() {
    const P = paper, e = now - P.t0, ox = P.ox, oy = P.oy, rot = P.rot;
    switch (P.ph) {
      case 'fly': {
        const k = eIO(e / PT.fly), s = L.stack;
        return { ox: lerp((s.x - L.cx) / L.R, ox, k), oy: lerp((s.y - L.cy) / L.R, oy, k), rot: lerp(s.rot, rot, k),
          z0: Math.sin(Math.PI * k) * 0.42 * (1 - k * 0.3), th: 0.9 * sm((k - 0.3) / 0.7) + 1e-4, s: 0, mode: 'lay' };
      }
      case 'lay': {
        const s = eIO(e / (P.speed > 3 ? 0.7 : PT.lay));
        return { ox, oy, rot, z0: 0, th: 0.9 * (1 - s) + 0.05, s, mode: 'lay' };
      }
      case 'soak': return { ox, oy, rot, z0: 0, th: 0.05, s: 1, mode: 'lay' };
      case 'wait': {
        const q = Math.max(0, Math.sin((e - 0.3) * 4.2)) * (e > 0.3 ? 1 : 0);
        return { ox, oy, rot, z0: 0, th: 0.5, s: 0.035 * q + 0.001, mode: 'peel' };
      }
      case 'peel': { const s = sm(e / peelDur(P)); return { ox, oy, rot, z0: 0, th: 0.35 + 1.0 * s, s: Math.max(0.002, s), mode: 'peel' }; }
      case 'rise': { const k = eIO(e / PT.rise); return { ox, oy, rot, z0: 0.45 * k, th: 1.35 * (1 - k) + 1e-4, s: 1, mode: 'peel' }; }
    }
    return null;
  }
  // 壁に吊るした時の大きさと形 (th = 紙の向き)
  function hungGeom(th) {
    const c = Math.abs(Math.cos(th)), s = Math.abs(Math.sin(th));
    const ev = L.sw * s + L.sh * c, eh = L.sw * c + L.sh * s;
    const k = Math.min(1, L.rowH * 0.86 / ev, L.sw * 1.08 / eh);
    const dw = eh * k, dh = ev * k, one = s > 0.2 && c > 0.2;
    return { w: L.sw * k, h: L.sh * k, cy: dh / 2, dw, dh, one, pins: one ? [0] : [-0.34 * dw, 0.34 * dw] };
  }
  function showWidth(th) {
    const c = Math.abs(Math.cos(th)), s = Math.abs(Math.sin(th));
    return L.pw * Math.min(L.W * 0.66 / (L.pw * c + L.ph * s), L.H * 0.7 / (L.pw * s + L.ph * c));
  }
  function heldPose() {
    const P = paper, e = now - P.t0, th = P.res ? P.res.rot : 0;
    const w0 = L.pw * L.R * (1 + 0.45 * 0.45), showW = showWidth(th);
    const sx = L.W / 2, sy = L.H * 0.48, px = L.cx + P.ox * L.R, py = L.cy + P.oy * L.R;
    if (P.ph === 'flip') { const k = eIO(e / PT.flip); return { X: lerp(px, sx, k), Y: lerp(py, sy, k), w: lerp(w0, showW, k), flip: k, rot: lerp(P.rot, th, k), tilt: Math.sin(k * Math.PI) * 0.04, lift: 1 }; }
    if (P.ph === 'show') {
      const wob = P.res.grade === 0 ? Math.sin(e * 10) * Math.exp(-e * 2.2) * 0.06 : 0;
      return { X: sx, Y: sy + Math.sin(e * 2.2) * 2, w: showW, flip: 1, rot: th, tilt: Math.sin(e * 1.6) * 0.008 + wob, lift: 1 };
    }
    const k = eIO(e / PT.carry), sl = L.slots[P.slot], hg = hungGeom(th);
    return { X: lerp(sx, sl.x, k), Y: lerp(sy, sl.y - L.sh * 0.03 + hg.cy, k), w: lerp(showW, hg.w, k), flip: 1, rot: th, tilt: Math.sin(k * Math.PI) * -0.05, lift: lerp(1, 0.3, k) };
  }

  // ---------------------------------------------------------------- update
  function update(dt) {
    // 押しっぱなしで動かない指 → 筆が水面に触れて絵の具が広がる
    for (const p of ptrs.values()) if (p.mode === 'pending' && now - p.t0 >= 0.11) { p.drop = brushDrop(p.x, p.y, true); p.mode = 'drop'; }
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      if (d.held && now - d.t0 > 0.22) { d.target = Math.min(d.target + 0.03 * dt * d.f, 0.09 * d.f); d.poly.a = d.target; }
      const na = d.area + (d.target - d.area) * (1 - Math.exp(-dt * 8));
      const dA = na - d.area;
      if (dA > 1e-9) { inflate(d.x, d.y, dA); d.area = na; }
      if (d.held && now - d.lastRip > 0.5) { d.lastRip = now; addRipple(d.x, d.y, Math.sqrt(d.area) * 1.6, 0.9, 0.35); }
      if (!d.held && d.target - d.area < 2e-5) {
        inflate(d.x, d.y, d.target - d.area); drops.splice(i, 1); cullReq = true;
        if (d.sink) startSink(d);
      }
    }
    // 沈んでいく絵の具 (水面から消えていく)
    for (let i = sinking.length - 1; i >= 0; i--) {
      const s = sinking[i], k = polys.indexOf(s.poly);
      if (k < 0) { sinking.splice(i, 1); continue; }
      const f = Math.exp(-dt * 3.5), v = s.poly.v;
      for (let j = 0; j < s.poly.n * 2; j += 2) { v[j] = s.x + (v[j] - s.x) * f; v[j + 1] = s.y + (v[j + 1] - s.y) * f; }
      markAll();
      if (now - s.t0 > 1.2) { polys.splice(k, 1); sinking.splice(i, 1); }
    }
    for (let i = waves.length - 1; i >= 0; i--) { const w = waves[i]; w.dt = dt; applyWave(w); if (now - w.t0 > w.dur) waves.splice(i, 1); }
    for (let i = winds.length - 1; i >= 0; i--) { const w = winds[i]; w.dt = dt; applyWind(w); if (now - w.t0 > w.dur) winds.splice(i, 1); }
    for (let i = glides.length - 1; i >= 0; i--) {
      const g = glides[i];
      const nx = g.x + g.vx * dt, ny = g.y + g.vy * dt;
      dragPath(g.x, g.y, nx, ny, 0.8);
      g.x = nx; g.y = ny;
      const f = Math.exp(-dt * 6); g.vx *= f; g.vy *= f;
      if (Math.hypot(g.vx, g.vy) < 0.03 || g.x * g.x + g.y * g.y > 0.97) glides.splice(i, 1);
    }
    if (geomDirty) refineAll();
    if (cullReq && drops.length === 0) { cullReq = false; cull(); }
    for (let i = 0; i < agit.length; i++) agit[i] *= Math.exp(-dt * 0.5);
    if (mudDirty && now - mudDrawnAt > 0.05) updateMudCanvas();

    // 筆
    for (let i = brushes.length - 1; i >= 0; i--) {
      const b = brushes[i], age = now - b.t0;
      if (b.ph === 'down' && age > 0.09) b.ph = 'touch';
      if (b.ph === 'touch' && age > 0.28 && !(b.drop && b.drop.held && drops.includes(b.drop))) { b.ph = 'back'; b.tb = now; }
      if (b.ph === 'back' && now - b.tb > 0.34) { brushes.splice(i, 1); dishFx.push({ i: b.dish, t0: now }); }
    }
    for (let i = ripples.length - 1; i >= 0; i--) if (now - ripples[i].t0 > ripples[i].life) ripples.splice(i, 1);
    for (let i = dishFx.length - 1; i >= 0; i--) if (now - dishFx[i].t0 > 0.6) dishFx.splice(i, 1);
    for (let i = knockFx.length - 1; i >= 0; i--) if (now - knockFx[i].t0 > 0.45) knockFx.splice(i, 1);
    for (let i = windFx.length - 1; i >= 0; i--) if (now - windFx[i].t0 > 0.9) windFx.splice(i, 1);
    for (let i = clouds.length - 1; i >= 0; i--) if (now - clouds[i].t0 > 9) clouds.splice(i, 1);
    for (let i = splashes.length - 1; i >= 0; i--) if (now - splashes[i].t0 > 0.6) splashes.splice(i, 1);
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 160 * dt; s.vx *= Math.exp(-dt * 2);
      if (now - s.t0 > s.life) sparks.splice(i, 1);
    }

    // うちわ
    if (fan.hold !== null && now >= fan.nextPuff) {
      const ht = now - fan.holdT0;
      puff(0.75 + ht * 0.35);
      fan.nextPuff = now + Math.max(0.17, 0.45 - ht * 0.1);
    }
    fan.sv += (-fan.sw * 80 - fan.sv * 7) * dt; fan.sw += fan.sv * dt;
    fan.lift *= Math.exp(-dt * 3);

    // 水たまり・散らばった紙・すくい紙・持っている紙
    for (let i = puddles.length - 1; i >= 0; i--) {
      if (puddles[i].amt <= 0.04) {
        const [x, y] = pudXY(puddles[i]);
        spark(x, y, 8, '220,240,255', 90); sChime([7, 12], 0.06); puddles.splice(i, 1); note('wiped');
      }
    }
    for (let i = scattered.length - 1; i >= 0; i--) {
      const q = scattered[i], e = now - q.t0;
      if (q.ph === 'fly' && e > 1.2) q.ph = 'rest';
      if (q.ph === 'back' && e > 0.6) { scattered.splice(i, 1); sTock(); }
    }
    if (skim.mode === 'toss' && now - skim.t0 > 0.9) {
      boxBalls.push({ c: skim.dirt.length ? skim.dirt.reduce((a, b) => (b.w > a.w ? b : a)).c : [230, 225, 210], c2: skim.dirt.length > 1 ? skim.dirt[1].c : null, x: Math.random(), r: Math.random() * TAU });
      if (boxBalls.length > 7) boxBalls.shift();
      sClick(0); skim.mode = 'enter'; skim.t0 = now; skim.dirt = []; skim.amt = 0; skim.x = L.skim.x; skim.y = L.skim.y; skim.ang = L.skim.ang;
    }
    if ((skim.mode === 'back' && now - skim.t0 > 0.35) || (skim.mode === 'enter' && now - skim.t0 > 0.5)) skimRest();
    if (carry && carry.back !== null && now - carry.back > 0.4) carry = null;
    if (wipe && !wipe.on && now - wipe.t > 0.5) wipe = null;

    // たらいの揺れ
    // カメラ
    if (cam !== camTo) {
      const k = eIO((now - camT0) / camDur);
      cam = lerp(camFrom, camTo, k);
      if (k >= 1) { cam = camTo; if (scene === 'toTub') scene = 'tub'; }
    }
    updatePaper();

    // ヒントと自動進行 (文字を使わずに誘う)
    if (scene === 'tub' && !paper) {
      if (roundStart === null && ptrs.size === 0 && demoCount < 2 && now - Math.max(lastInput, sceneShownAt, lastDemo) > 5.5) {
        lastDemo = now; demoCount++;
        const a = Math.random() * TAU, r = 0.15 + Math.random() * 0.3;
        brushDrop(Math.cos(a) * r, Math.sin(a) * r, false);
      }
      if (roundStart !== null) {
        const t = now - roundStart;
        if (hintT0 === null && (t > 16 || roundDrops >= 9)) hintT0 = now;
        // 指が離れている時に紙が来る (触り続けていても 47 秒で来る → 60 秒以内に写し取りまで)
        if (hasInk() && !NOAUTO && !carry && ((t > AUTO_PAPER && ptrs.size === 0) || t > AUTO_PAPER + 3)) startPaper(true);
      }
    }
    if (scene === 'wall' && now > wallAutoAt) goTub();

    // 干している紙
    updateHung(dt);
    for (let i = leaving.length - 1; i >= 0; i--) if (now - leaving[i].t0 > 0.8) leaving.splice(i, 1);
    for (let i = drips.length - 1; i >= 0; i--) {
      const d = drips[i];
      if (d.ph === 'grow' && now - d.t0 > 0.7) { d.ph = 'fall'; d.t0 = now; }
      else if (d.ph === 'fall') {
        d.vy += 2200 * dt; d.y += d.vy * dt;
        if (d.y > L.H * 0.955) { d.ph = 'splash'; d.t0 = now; d.y = L.H * 0.955; if (scene === 'wall') sPlip(2.2, 0.12); }
      } else if (d.ph === 'splash' && now - d.t0 > 0.35) drips.splice(i, 1);
    }
    if (drips.length > 40) drips.splice(0, drips.length - 40);
    for (let i = newSeals.length - 1; i >= 0; i--) {
      const q = newSeals[i];
      if (!q.snd && now >= q.t) {
        q.snd = true;
        if (scene === 'wall') { sStamp(); const [x, y] = boardPos(SEALS.indexOf(q.id)); spark(x, y, 10, '255,215,110', 110); }
      }
      if (now - q.t > 3) newSeals.splice(i, 1);
    }
    if (paper && paper.ph === 'show' && !paper.stamped && now >= paper.stampT) { paper.stamped = true; sStamp(); }
    updateBoardParty();

    // 水をかく音
    if (AC && swishG) {
      const target = ptrs.size ? clamp(strokeSpeed * 0.03, 0, 0.06) : 0;
      swishG.gain.setTargetAtTime(target, AC.currentTime, 0.06);
    }
    strokeSpeed *= Math.exp(-dt * 10);
  }
  const wetOf = h => h.wet0 * Math.exp(-(now - h.t) / 13);
  const swayOf = h => (Math.sin(now * 1.25 + h.ph) * (1.2 + 3.5 * wetOf(h)) + Math.sin(now * 2.1 + h.ph * 1.7) * 0.5) * (L.sw / 300);


  // ---------------------------------------------------------------- drawing
  function drawBrush(x, y, ang, lift, paint, alpha) {
    const R = L.R, len = R * 0.42, w = R * 0.036;
    const ca = Math.cos(ang), sa = Math.sin(ang), up = lift * R * 0.05;
    const zt = lift * 0.25, ze = zt + 0.2;
    ctx.save();
    ctx.globalAlpha = alpha * 0.26; ctx.strokeStyle = '#000'; ctx.lineCap = 'round'; ctx.lineWidth = w * 0.85;
    ctx.beginPath();
    ctx.moveTo(x + ca * len * 0.05 + 0.3 * zt * R, y + sa * len * 0.05 + 0.42 * zt * R);
    ctx.lineTo(x + ca * len + 0.3 * ze * R, y + sa * len + 0.42 * ze * R);
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y - up); ctx.rotate(ang);
    const hl = len * 0.2, fe = len * 0.26;
    let gr = ctx.createLinearGradient(0, 0, hl, 0);
    gr.addColorStop(0, paint.css); gr.addColorStop(0.45, paint.css); gr.addColorStop(0.75, '#e9dfc6'); gr.addColorStop(1, '#d6c9ac');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(hl * 0.3, -w * 0.62, hl, -w * 0.46); ctx.lineTo(hl, w * 0.46);
    ctx.quadraticCurveTo(hl * 0.3, w * 0.62, 0, 0); ctx.fill();
    ctx.strokeStyle = 'rgba(60,45,30,0.35)'; ctx.lineWidth = 0.8; ctx.stroke();
    ctx.fillStyle = '#2b1d14'; ctx.fillRect(hl - 0.5, -w * 0.5, fe - hl + 0.5, w);
    ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(hl, -w * 0.32, fe - hl, w * 0.14);
    gr = ctx.createLinearGradient(0, -w * 0.6, 0, w * 0.6);
    gr.addColorStop(0, '#9b7740'); gr.addColorStop(0.4, '#ead4a0'); gr.addColorStop(1, '#86642f');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.moveTo(fe, -w * 0.42); ctx.lineTo(len, -w * 0.5); ctx.lineTo(len, w * 0.5); ctx.lineTo(fe, w * 0.42); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(90,60,25,0.55)';
    ctx.fillRect(len * 0.55, -w * 0.47, Math.max(1, w * 0.12), w * 0.94);
    ctx.fillRect(len * 0.86, -w * 0.49, Math.max(1, w * 0.12), w * 0.98);
    ctx.fillStyle = '#7a5a2a'; ctx.beginPath(); ctx.ellipse(len, 0, w * 0.12, w * 0.5, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function restPose(i) {
    const d = L.dishes[i], ang = d.a + 0.45;
    return { x: d.x - Math.cos(ang) * d.r * 0.2, y: d.y - Math.sin(ang) * d.r * 0.2, ang };
  }
  function drawBrushes() {
    const out = new Set(brushes.map(b => b.dish));
    const mixP = brushMix && brushMix.cols.length >= 2 ? mixPaints(brushMix.cols.map(k => PAINTS[k])) : null;
    for (let i = 0; i < PAINTS.length; i++) {
      if (out.has(i)) continue;
      const rp = restPose(i), sel = i === nextDish && !paper;
      const lift = sel ? 0.45 + 0.12 * Math.sin(now * 3.2) : 0;
      drawBrush(rp.x, rp.y, rp.ang, lift, sel && mixP ? mixP : PAINTS[i], 1);
    }
    for (const b of brushes) {
      const rp = restPose(b.dish), d = L.dishes[b.dish], pt = b.paint || PAINTS[b.dish];
      const X = L.cx + b.x * L.R, Y = L.cy + b.y * L.R;
      const touchAng = Math.atan2(d.y - Y, d.x - X);
      if (b.ph === 'down') { const k = (now - b.t0) / 0.09; drawBrush(X, Y, touchAng, 0.6 * (1 - k), pt, clamp(k * 1.5, 0, 1)); }
      else if (b.ph === 'touch') drawBrush(X, Y, touchAng, 0, pt, 1);
      else {
        const k = eIO((now - b.tb) / 0.34);
        let da = rp.ang - touchAng; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
        drawBrush(lerp(X, rp.x, k), lerp(Y, rp.y, k), touchAng + da * k, Math.sin(k * Math.PI) * 0.7, k > 0.8 ? PAINTS[b.dish] : pt, 1);
      }
    }
  }
  // 色を決めた皿 (金の輪) と、混ぜている皿 (小さな輪)
  function drawDishMarks() {
    if (lockDish >= 0) {
      const d = L.dishes[lockDish];
      ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(now * 0.8);
      ctx.strokeStyle = 'rgba(255,214,120,0.85)'; ctx.lineWidth = Math.max(2, d.r * 0.1); ctx.setLineDash([d.r * 0.32, d.r * 0.22]);
      ctx.beginPath(); ctx.arc(0, 0, d.r * 1.22, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
    }
    if (brushMix) {
      brushMix.cols.forEach((i, n) => {
        const d = L.dishes[i], k = 0.5 + 0.5 * Math.sin(now * 6 + n);
        ctx.strokeStyle = `rgba(255,255,255,${0.35 + 0.35 * k})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r * (1.12 + 0.06 * k), 0, TAU); ctx.stroke();
      });
    }
  }

  function drawRipples() {
    const R = L.R;
    ctx.lineWidth = Math.max(1, R * 0.006);
    for (const r of ripples) {
      const a = (now - r.t0) / r.life;
      if (a >= 1 || a < 0) continue;
      const rad = r.rMax * eOut(a) * R, al = r.a * (1 - a) * (1 - a);
      const X = L.cx + r.x * R, Y = L.cy + r.y * R;
      ctx.strokeStyle = `rgba(255,255,255,${al * 0.35})`; ctx.beginPath(); ctx.arc(X - 0.6, Y - 0.8, rad, 0, TAU); ctx.stroke();
      ctx.strokeStyle = `rgba(0,0,0,${al * 0.2})`; ctx.beginPath(); ctx.arc(X + 0.8, Y + 1.0, rad * 0.97, 0, TAU); ctx.stroke();
    }
  }
  function drawWater() {
    const { cx, cy, R } = L;
    // 模様が複雑な時、全体の描き直しは 30 回/秒まで (なぞった周りの部分描き直しは毎フレーム)
    if (inkDirty && !(dirtyAll && totalV > 9000 && now - lastFullInk < 1 / 32 && !inkFrozen)) {
      if (dirtyAll) lastFullInk = now;
      renderInk();
    }
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip();
    ctx.drawImage(waterBase, cx - R, cy - R, 2 * R, 2 * R);
    // 沈んだ絵の具が水の中で雲のように広がって薄れていく
    for (const c of clouds) {
      const e = now - c.t0, rad = (0.05 + 0.22 * eOut(e / 3)) * R, al = 0.4 * (1 - e / 9) * Math.min(1, e * 2);
      if (al <= 0) continue;
      const X = cx + c.x * R, Y = cy + c.y * R + e * R * 0.01, gr = ctx.createRadialGradient(X, Y, 0, X, Y, rad);
      gr.addColorStop(0, rgb(c.c, al)); gr.addColorStop(1, rgb(c.c, 0));
      ctx.fillStyle = gr; ctx.fillRect(X - rad, Y - rad, 2 * rad, 2 * rad);
    }
    if (hasInk()) { ctx.globalAlpha = 0.93; ctx.drawImage(inkC, cx - EXT * R, cy - EXT * R, 2 * EXT * R, 2 * EXT * R); ctx.globalAlpha = 1; }
    if (mudSum > 0.002) { ctx.globalAlpha = 0.95; ctx.drawImage(mudC, cx - R, cy - R, 2 * R, 2 * R); ctx.globalAlpha = 1; }
    drawRipples();
    let energy = 0;
    for (const r of ripples) energy += r.a * Math.max(0, 1 - (now - r.t0) / r.life);
    const wob = Math.min(1, energy) * Math.sin(now * 9) * R * 0.006 + Math.sin(now * 0.37) * R * 0.004;
    ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = 0.22;
    ctx.drawImage(specC, cx - R + wob, cy - R - wob * 0.5, 2 * R, 2 * R);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.drawImage(waterOver, cx - R, cy - R, 2 * R, 2 * R);
    ctx.restore();
  }
  function drawDishFx() {
    for (const f of dishFx) {
      const d = L.dishes[f.i], k = (now - f.t0) / 0.6;
      ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - k)})`; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r * (0.15 + 0.45 * eOut(k)), 0, TAU); ctx.stroke();
    }
  }
  function drawStackTop() {
    if (paper || carry) return;
    let f = 0;
    let slide = 0;
    if (hintT0 !== null) {
      // 一番上の紙が「使って」とたらいの方へ少しすべり出て戻る
      const c = (now - hintT0) % 2.8;
      f = c < 1.2 ? Math.sin(c / 1.2 * Math.PI) : 0; slide = f;
    }
    if (now - nudgeT < 0.6) f = Math.max(f, Math.sin((now - nudgeT) / 0.6 * Math.PI) * 0.8);
    if (f <= 0.001) return;
    const s = L.stack, w = L.pw * L.R, h = L.ph * L.R;
    const vx = L.cx - s.x, vy = L.cy - s.y, vl = Math.hypot(vx, vy) || 1, sd = slide * L.R * 0.16;
    ctx.save();
    ctx.translate(s.x - f * 3 + vx / vl * sd, s.y - f * 7 + vy / vl * sd); ctx.rotate(s.rot + f * 0.03);
    ctx.shadowColor = `rgba(0,0,0,${0.25 + f * 0.25})`; ctx.shadowBlur = (6 + f * 14) * L.dpr;
    ctx.shadowOffsetX = (2 + f * 6) * L.dpr; ctx.shadowOffsetY = (3 + f * 9) * L.dpr;
    ctx.drawImage(washi, -w / 2, -h / 2, w, h);
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = `rgba(255,255,255,${f * 0.1})`; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = 'rgba(130,110,80,0.35)'; ctx.lineWidth = 1; ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  }
  // 紙を一枚、影付きで置く (散らばった紙・持っている紙)
  function drawLooseSheet(x, y, rot, sc, z, alpha) {
    const w = L.pw * L.R * sc, h = L.ph * L.R * sc, b = shadowSprite.b * w / L.sw;
    ctx.save(); ctx.globalAlpha = alpha * (0.5 + 0.25 * z);
    ctx.translate(x + L.R * 0.05 * (0.3 + z), y + L.R * 0.07 * (0.3 + z)); ctx.rotate(rot);
    ctx.drawImage(shadowSprite.c, -w / 2 - b, -h / 2 - b, w + 2 * b, h + 2 * b);
    ctx.restore();
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y); ctx.rotate(rot);
    const k = 1 + z * 0.06; ctx.scale(k, k);
    ctx.drawImage(washi, -w / 2, -h / 2, w, h);
    ctx.strokeStyle = 'rgba(130,110,80,0.35)'; ctx.lineWidth = 1; ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  }
  function drawScattered() {
    for (const q of scattered) {
      if (now < q.t0) continue;
      const p = scatterPose(q);
      drawLooseSheet(p.x, p.y, p.rot, p.sc, p.z, 1);
    }
  }
  function drawCarry() {
    const C = carry;
    if (!C) return;
    let x = C.x, y = C.y, rot = C.rot, z = 1;
    if (C.back !== null) { const k = eIO((now - C.back) / 0.4), s = L.stack; x = lerp(C.fx, s.x, k); y = lerp(C.fy, s.y, k); rot = lerp(C.frot, s.rot, k); z = 1 - k; }
    else z = clamp((now - C.t0) / 0.2, 0, 1);
    drawLooseSheet(x, y, rot, 1 + 0.04 * z, z, 1);
  }

  // ---------------------------------------------------------------- 紙 (水面の上)
  function drawBubbles(P) {
    const R = L.R;
    for (const b of P.bubbles) {
      let k = clamp((now - b.t0) / 0.3, 0, 1);
      const x = b.x * R, y = b.y * R;
      if (b.gone) {
        const e = now - b.popT;
        if (e > 0.35) continue;
        ctx.strokeStyle = `rgba(255,255,255,${0.7 * (1 - e / 0.35)})`; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y, b.r * R * (1 + e * 3), 0, TAU); ctx.stroke();
        continue;
      }
      if (k <= 0) continue;
      const r = b.r * R * eOut(k), sq = b.push && now - b.push < 0.25 ? 1 + 0.18 * Math.sin((now - b.push) * 40) * (1 - (now - b.push) / 0.25) : 1;
      ctx.fillStyle = 'rgba(40,40,30,0.13)';
      ctx.beginPath(); ctx.ellipse(x + r * 0.2, y + r * 0.25, r * sq, r / sq, 0, 0, TAU); ctx.fill();
      const gr = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.5, 'rgba(250,248,240,0.35)'); gr.addColorStop(1, 'rgba(240,236,226,0.05)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(x, y, r * sq, r / sq, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1; ctx.stroke();
    }
  }
  function drawPaperPose(pose, soak, sheet, P, wetDark) {
    const R = L.R, ph = L.ph, hh = ph / 2, pw = L.pw;
    const prof = paperProfile(pose), pts = prof.pts;
    const ox = L.cx + pose.ox * R, oy = L.cy + pose.oy * R, rot = pose.rot, cr = Math.cos(rot), sr = Math.sin(rot);
    // 紙の向きの座標で描く (影の向きだけは画面の右下のまま)
    const Pl = (x, y, z) => { const k = 1 + 0.45 * z; return [x * R * k, y * R * k]; };
    const shx = (0.3 * cr + 0.42 * sr) * R, shy = (-0.3 * sr + 0.42 * cr) * R;
    const Sl = (x, y, z) => [x * R + shx * z, y * R + shy * z];
    ctx.save(); ctx.translate(ox, oy); ctx.rotate(rot);
    if (prof.elevated) {
      // 予めぼかした影の板を、持ち上がった部分の影の範囲に引き伸ばして置く (毎フレームのぼかしを避ける)
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, zm = 0;
      for (const p of pts) {
        for (const yy of [-hh, hh]) { const q = Sl(p.x, yy, p.z); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
        zm = Math.max(zm, p.z);
      }
      const sp = shadowSprite, bx = (x1 - x0) / L.sw * sp.b, by = (y1 - y0) / L.sh * sp.b;
      ctx.globalAlpha = clamp(0.5 + zm * 0.4, 0.5, 0.85);
      ctx.drawImage(sp.c, x0 - bx, y0 - by, x1 - x0 + 2 * bx, y1 - y0 + 2 * by);
      ctx.globalAlpha = 1;
    }
    // 水面に貼りついた部分 (濡れて透ける)
    if (prof.flat) {
      const [a, b] = prof.flat;
      ctx.save();
      ctx.beginPath(); ctx.rect(a * R, -hh * R, (b - a) * R, ph * R); ctx.clip();
      ctx.globalAlpha = 0.9; ctx.drawImage(washi, -pw / 2 * R, -hh * R, pw * R, ph * R);
      ctx.globalAlpha = 1; ctx.fillStyle = 'rgba(70,80,80,0.08)'; ctx.fillRect(a * R, -hh * R, (b - a) * R, ph * R);
      if (soak > 0) {
        // 水面の模様と濁りが紙に染み込んで見えてくる (水に触れている所だけ)
        ctx.save(); ctx.rotate(-rot); ctx.translate(-ox, -oy);
        ctx.beginPath(); ctx.arc(L.cx, L.cy, R, 0, TAU); ctx.clip();
        ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = soak;
        if (hasInk()) ctx.drawImage(inkC, L.cx - EXT * R, L.cy - EXT * R, 2 * EXT * R, 2 * EXT * R);
        if (mudSum > 0.002) ctx.drawImage(mudC, L.cx - R, L.cy - R, 2 * R, 2 * R);
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
        if (wetDark > 0) { ctx.fillStyle = `rgba(70,78,76,${wetDark})`; ctx.fillRect(L.cx - R, L.cy - R, 2 * R, 2 * R); }
        ctx.restore();
      }
      // 濡れた和紙の繊維と、しっとりした艶
      ctx.globalAlpha = 0.55; ctx.drawImage(fibers, -pw / 2 * R, -hh * R, pw * R, ph * R); ctx.globalAlpha = 1;
      const sg = ctx.createLinearGradient(-pw / 2 * R, -hh * R, pw / 2 * R, hh * R);
      sg.addColorStop(0, 'rgba(255,255,255,0.16)'); sg.addColorStop(0.45, 'rgba(255,255,255,0.02)'); sg.addColorStop(1, 'rgba(0,0,0,0.06)');
      ctx.fillStyle = sg; ctx.fillRect(a * R, -hh * R, (b - a) * R, ph * R);
      if (P) drawBubbles(P);
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,250,0.55)'; ctx.lineWidth = 1.5;
      ctx.strokeRect(a * R + 0.75, -hh * R + 0.75, (b - a) * R - 1.5, ph * R - 1.5);
      ctx.strokeStyle = 'rgba(20,20,15,0.35)'; ctx.lineWidth = 1; ctx.strokeRect(a * R - 0.5, -hh * R - 0.5, (b - a) * R + 1, ph * R + 1);
    }
    if (!prof.elevated) { ctx.restore(); return; }
    // 持ち上がっている部分
    const top = pts.map(p => Pl(p.x, -hh, p.z)), bot = pts.map(p => Pl(p.x, hh, p.z));
    let bx0 = 1e9, bx1 = -1e9, by0 = 1e9, by1 = -1e9;
    for (const q of top.concat(bot)) { bx0 = Math.min(bx0, q[0]); bx1 = Math.max(bx1, q[0]); by0 = Math.min(by0, q[1]); by1 = Math.max(by1, q[1]); }
    ctx.save();
    ctx.beginPath();
    top.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
    for (let i = bot.length - 1; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
    ctx.closePath();
    ctx.save(); ctx.clip();
    const u0 = prof.u0 / pw, u1 = prof.u1 / pw;
    if (u1 - u0 > 0.002 && bx1 - bx0 > 0.5) {
      ctx.drawImage(washi, SW * u0, 0, SW * (u1 - u0), SH, bx0, by0, bx1 - bx0, by1 - by0);
      if (sheet && pose.mode === 'peel') {
        // 裏から薄く透ける模様 (水面と同じ向き)
        ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.3;
        ctx.translate(bx0 + bx1, 0); ctx.scale(-1, 1);
        ctx.drawImage(sheet.c, SW * (1 - u1), 0, SW * (u1 - u0), SH, bx0, by0, bx1 - bx0, by1 - by0);
        ctx.restore();
      }
    }
    // 曲がりの陰影 (光は左上から)
    const cxs = pts.map(p => Pl(p.x, 0, p.z)[0]), X0 = cxs[0], XN = cxs[cxs.length - 1];
    if (Math.abs(XN - X0) > 1) {
      const gW = ctx.createLinearGradient(X0, 0, XN, 0), gB = ctx.createLinearGradient(X0, 0, XN, 0);
      let last = 0;
      for (let i = 0; i < pts.length; i++) {
        const t = clamp(Math.max((cxs[i] - X0) / (XN - X0), last), 0, 1); last = t;
        const a = pts[i].a, d = prof.dir * 0.45 * Math.sin(a) + 0.89 * Math.cos(a) - 0.89;
        gW.addColorStop(t, `rgba(255,255,255,${d > 0 ? Math.min(0.45, d * 0.9) : 0})`);
        gB.addColorStop(t, `rgba(30,24,14,${d < 0 ? Math.min(0.3, -d * 0.45) : 0})`);
      }
      ctx.fillStyle = gW; ctx.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
      ctx.fillStyle = gB; ctx.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(120,100,70,0.4)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
    ctx.restore();
  }
  function drawPaperTub() {
    const P = paper;
    if (!P || !(P.ph in { fly: 1, lay: 1, soak: 1, wait: 1, peel: 1, rise: 1 })) return;
    const pose = tubPose(), e = now - P.t0;
    let soak = 0.4, wet = 0;
    if (P.ph === 'soak') soak = lerp(0.4, 0.75, sm(e / PT.soak));
    else if (P.ph === 'wait' || P.ph === 'peel') soak = 0.75;
    if ((P.ph === 'wait' || P.ph === 'peel') && P.soakT0) {
      // 長く置くほど水を吸って、灰色っぽく透けてくる
      const st = (P.ph === 'peel' ? P.soakTime : now - P.soakT0);
      soak = lerp(soak, 0.95, sm((st - 4) / 5)); wet = sm((st - 5) / 5) * 0.2;
    }
    drawPaperPose(pose, soak, P.sheet, P, wet);
  }
  function drawFront(sh, w, h, wet, x, y) {
    ctx.drawImage(sh.c, x, y, w, h);
    if (wet > 0.02) {
      const a = ctx.globalAlpha;
      ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = a * wet * 0.4; ctx.drawImage(sh.c, x, y, w, h);
      ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = a * wet * 0.6;
      const gr = ctx.createLinearGradient(x, y, x + w, y + h);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.05)');
      gr.addColorStop(0.42, 'rgba(255,255,255,0.3)'); gr.addColorStop(0.52, 'rgba(255,255,255,0.05)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gr; ctx.fillRect(x + w * 0.012, y + h * 0.012, w * 0.976, h * 0.976);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = a;
    }
  }
  function dispSize(w, h, th) { const c = Math.abs(Math.cos(th)), s = Math.abs(Math.sin(th)); return [w * c + h * s, w * s + h * c]; }
  function drawHeldPaper() {
    const P = paper;
    if (!P || !P.sheet || !(P.ph === 'flip' || P.ph === 'show' || P.ph === 'carry')) return;
    const hp = heldPose(), w = hp.w, h = w * L.ph / L.pw;
    const fx = Math.cos(hp.flip * Math.PI), ax = Math.max(0.002, Math.abs(fx));
    const b = shadowSprite.b * w / L.sw;
    ctx.save(); ctx.translate(hp.X, hp.Y);
    ctx.save(); ctx.translate(w * 0.08 * hp.lift, w * 0.11 * hp.lift); ctx.rotate(hp.rot + hp.tilt); ctx.globalAlpha = 0.6;
    ctx.drawImage(shadowSprite.c, -w / 2 * ax - b, -h / 2 - b, w * ax + 2 * b, h + 2 * b);
    ctx.restore();
    ctx.rotate(hp.rot + hp.tilt);
    ctx.scale(ax, 1);
    if (fx > 0 && P.sheet.back) ctx.drawImage(P.sheet.back, -w / 2, -h / 2, w, h);
    else drawFront(P.sheet, w, h, 1, -w / 2, -h / 2);
    ctx.restore();
    if (P.res && (P.ph === 'show' || P.ph === 'carry')) {
      const [dw, dh] = dispSize(w, h, P.res.rot), k = P.ph === 'carry' ? 1 : clamp((now - P.stampT) / 0.22, 0, 1);
      if (now < P.stampT && P.ph === 'show') return;
      const s = w * 0.12;
      ctx.save(); ctx.translate(hp.X, hp.Y); ctx.rotate(hp.tilt);
      drawMarks(P.res.seal || P.res.type, P.res.grade, P.res.rot, dw, dh, s, k, P.ph === 'show' ? now - P.stampT : 9, P.res.quirks.includes('sakasa'));
      ctx.restore();
    }
  }
  // 紙の上の印と出来ばえの印 (中心が原点・吊るした向きの外形 dw x dh)
  function drawMarks(type, grade, th, dw, dh, s, k, age, flip) {
    const one = Math.abs(Math.sin(th)) > 0.2 && Math.abs(Math.cos(th)) > 0.2;
    const sx = one ? 0 : dw / 2 - s * 0.95, sy = one ? dh / 2 - s * 1.5 : dh / 2 - s * 0.95;
    const gx = one ? 0 : -dw / 2 + s * 1.15, gy = one ? -dh / 2 + s * 2.3 : dh / 2 - s * 1.1; // 洗濯ばさみに重ならない左下
    const z = 1 + 1.4 * (1 - eOut(k));
    if (flip) { ctx.save(); ctx.translate(-sx, -sy); ctx.rotate(Math.PI); drawSeal(ctx, type, 0, 0, s * z, k); ctx.restore(); } // はんこもさかさま (左上に逆向き)
    else drawSeal(ctx, type, sx, sy, s * z, k);
    if (age > 0.25) {
      const g = clamp((age - 0.25) / 0.7, 0, 1);
      if (grade === 2) drawHanamaru(gx, gy, s * 1.05, g);
      else if (grade === 1) drawMaru(gx, gy, s * 0.8, g);
      else drawShizuku(gx, gy, s * 0.6, g);
    }
  }
  function drawHanamaru(x, y, s, p) {
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = 'rgba(214,48,52,0.9)'; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.5, s * 0.08);
    // うずまき
    const n = 60, m = Math.floor(n * clamp(p * 1.6, 0, 1));
    ctx.beginPath();
    for (let i = 0; i <= m; i++) { const t = i / n, a = t * TAU * 2.2 - 1, r = s * (0.08 + 0.38 * t); i ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    ctx.stroke();
    // 花びら
    const q = clamp((p - 0.55) / 0.45, 0, 1);
    if (q > 0) {
      ctx.beginPath();
      const np = 7, steps = Math.floor(np * 12 * q);
      for (let i = 0; i <= steps; i++) { const a = i / (np * 12) * TAU, r = s * (0.62 + 0.1 * Math.abs(Math.sin(a * np / 2))); i ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawMaru(x, y, s, p) {
    ctx.save(); ctx.strokeStyle = 'rgba(214,48,52,0.85)'; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.5, s * 0.1);
    ctx.beginPath(); ctx.arc(x, y, s * 0.55, -1.8, -1.8 + TAU * 0.96 * clamp(p * 1.4, 0, 1)); ctx.stroke(); ctx.restore();
  }
  function drawShizuku(x, y, s, p) {
    const b = Math.sin(clamp(p, 0, 1) * Math.PI) * s * 0.3;
    ctx.save(); ctx.translate(x, y - b); ctx.globalAlpha = clamp(p * 3, 0, 1);
    ctx.fillStyle = 'rgba(120,170,220,0.85)';
    ctx.beginPath(); ctx.moveTo(0, -s * 0.7); ctx.quadraticCurveTo(s * 0.55, 0, 0, s * 0.45); ctx.quadraticCurveTo(-s * 0.55, 0, 0, -s * 0.7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.ellipse(-s * 0.12, s * 0.05, s * 0.07, s * 0.14, 0.3, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // ---------------------------------------------------------------- 印 (結果の種類) の絵
  const SEAL_ICON = {
    nagare: g => { g.beginPath(); g.moveTo(-0.5, 0.35); g.bezierCurveTo(-0.1, 0.4, 0.1, -0.4, 0.5, -0.35); g.stroke(); },
    potsu: g => { for (const [x, y] of [[-0.3, -0.25], [0.28, -0.3], [0, 0.05], [-0.32, 0.32], [0.3, 0.3]]) { g.beginPath(); g.arc(x, y, 0.1, 0, TAU); g.fill(); } },
    nenrin: g => { for (const r of [0.12, 0.28, 0.44]) { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); } },
    uzu: g => { g.beginPath(); for (let i = 0; i <= 40; i++) { const t = i / 40, a = t * TAU * 2.2, r = 0.05 + 0.42 * t; i ? g.lineTo(Math.cos(a) * r, Math.sin(a) * r) : g.moveTo(Math.cos(a) * r, Math.sin(a) * r); } g.stroke(); },
    kushi: g => { g.beginPath(); g.moveTo(-0.45, -0.3); g.lineTo(0.45, -0.3); for (let i = 0; i < 5; i++) { const x = -0.4 + i * 0.2; g.moveTo(x, -0.3); g.lineTo(x, 0.4); } g.stroke(); },
    nami: g => { for (const y0 of [-0.18, 0.2]) { g.beginPath(); for (let i = 0; i <= 20; i++) { const x = -0.48 + i * 0.048; g.lineTo(x, y0 + Math.sin(i / 20 * TAU * 1.5) * 0.13); } g.stroke(); } },
    kaze: g => { for (const [y, l] of [[-0.25, 0.8], [0.02, 0.95], [0.28, 0.7]]) { g.beginPath(); g.moveTo(-0.48, y); g.lineTo(-0.48 + l * 0.7, y); g.arc(-0.48 + l * 0.7, y - 0.1, 0.1, Math.PI / 2, -Math.PI * 0.9, true); g.stroke(); } },
    botan: g => { for (let i = 0; i < 5; i++) { const a = i / 5 * TAU - Math.PI / 2; g.beginPath(); g.arc(Math.cos(a) * 0.25, Math.sin(a) * 0.25, 0.17, 0, TAU); g.stroke(); } g.beginPath(); g.arc(0, 0, 0.09, 0, TAU); g.fill(); },
    maze: g => { g.beginPath(); g.arc(-0.15, 0, 0.3, 0, TAU); g.stroke(); g.beginPath(); g.arc(0.15, 0, 0.3, 0, TAU); g.stroke(); },
    sumi: g => { g.beginPath(); g.arc(0, 0, 0.42, 0, TAU); g.stroke(); g.beginPath(); g.arc(0, 0, 0.42, Math.PI / 2, -Math.PI / 2); g.arc(0, -0.21, 0.21, -Math.PI / 2, Math.PI / 2, true); g.arc(0, 0.21, 0.21, -Math.PI / 2, Math.PI / 2); g.fill(); },
    issyoku: g => { g.beginPath(); g.arc(0, 0, 0.38, 0, TAU); g.fill(); },
    arashi: g => { g.beginPath(); g.moveTo(-0.45, -0.1); for (let i = 1; i <= 6; i++) g.lineTo(-0.45 + i * 0.15, i % 2 ? 0.3 : -0.1); g.stroke(); g.beginPath(); g.arc(0, -0.3, 0.12, 0, TAU * 0.8); g.stroke(); },
    doro: g => { g.beginPath(); g.moveTo(-0.45, 0.1); g.bezierCurveTo(-0.45, -0.3, -0.1, -0.15, 0.05, -0.3); g.bezierCurveTo(0.3, -0.45, 0.5, -0.1, 0.42, 0.15); g.bezierCurveTo(0.35, 0.42, -0.1, 0.3, -0.25, 0.38); g.bezierCurveTo(-0.45, 0.42, -0.45, 0.25, -0.45, 0.1); g.fill(); },
    shiro: g => { g.strokeRect(-0.36, -0.28, 0.72, 0.56); },
    usui: g => { g.setLineDash([0.12, 0.1]); g.beginPath(); g.arc(0, 0, 0.38, 0, TAU); g.stroke(); g.setLineDash([]); },
    nijimi: g => { g.beginPath(); g.arc(0, 0, 0.22, 0, TAU); g.fill(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; g.beginPath(); g.arc(Math.cos(a) * 0.38, Math.sin(a) * 0.38, 0.05, 0, TAU); g.fill(); } },
    awa: g => { for (const [x, y, r] of [[-0.2, 0.15, 0.22], [0.25, -0.05, 0.15], [0.05, -0.32, 0.1]]) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); } },
    zuru: g => { for (const y of [-0.25, 0, 0.25]) { g.beginPath(); g.moveTo(-0.45, y); g.lineTo(0.25, y); g.stroke(); g.beginPath(); g.arc(0.32, y, 0.08, 0, TAU); g.fill(); } },
    tsuki: g => { g.beginPath(); g.arc(0, 0, 0.4, -Math.PI / 2, Math.PI / 2); g.arc(-0.14, 0, 0.42, Math.PI * 0.39, -Math.PI * 0.39, true); g.fill(); },
    tate: g => { g.strokeRect(-0.2, -0.42, 0.4, 0.84); },
    hishi: g => { g.beginPath(); g.moveTo(0, -0.45); g.lineTo(0.36, 0); g.lineTo(0, 0.45); g.lineTo(-0.36, 0); g.closePath(); g.stroke(); },
    sakasa: g => { g.beginPath(); g.arc(0, 0.02, 0.32, Math.PI * 0.15, Math.PI * 1.75); g.stroke(); const a = Math.PI * 1.75, x = Math.cos(a) * 0.32, y = 0.02 + Math.sin(a) * 0.32; g.beginPath(); g.moveTo(x + 0.17, y - 0.05); g.lineTo(x - 0.03, y - 0.16); g.lineTo(x + 0.02, y + 0.12); g.closePath(); g.fill(); },
  };
  const SEALS = Object.keys(SEAL_ICON);
  function drawSeal(g, id, x, y, s, alpha) {
    if (alpha <= 0) return;
    g.save(); g.translate(x, y); g.globalAlpha *= alpha;
    rrect(g, -s / 2, -s / 2, s, s, s * 0.14);
    g.fillStyle = 'rgba(196,48,40,0.92)'; g.fill();
    g.strokeStyle = 'rgba(120,20,15,0.5)'; g.lineWidth = Math.max(1, s * 0.03); g.stroke();
    g.scale(s * 0.8, s * 0.8);
    g.strokeStyle = 'rgba(255,248,236,0.95)'; g.fillStyle = 'rgba(255,248,236,0.95)'; g.lineWidth = 0.09; g.lineCap = 'round'; g.lineJoin = 'round';
    (SEAL_ICON[id] || SEAL_ICON.nagare)(g);
    g.restore();
  }

  // ---------------------------------------------------------------- 机の上の道具
  function buildFanSprite() {
    const r = L.fan.r, pad = Math.ceil(r * 0.12), sc = Math.min(L.dpr, 2);
    const w = Math.ceil((2 * r + 2 * pad) * sc), h = Math.ceil((r * 3.15 + 2 * pad) * sc);
    const c = mk(w, h), g = c.getContext('2d');
    g.scale(sc, sc);
    const cx = r + pad, cy = r + pad;
    // 柄 (竹)
    let gr = g.createLinearGradient(cx - r * 0.09, 0, cx + r * 0.09, 0);
    gr.addColorStop(0, '#a37b3d'); gr.addColorStop(0.5, '#e0c27f'); gr.addColorStop(1, '#8a6430');
    g.fillStyle = gr; rrect(g, cx - r * 0.085, cy + r * 0.6, r * 0.17, r * 2.45, r * 0.06); g.fill();
    g.fillStyle = 'rgba(90,60,25,0.6)'; g.fillRect(cx - r * 0.085, cy + r * 1.6, r * 0.17, r * 0.05); g.fillRect(cx - r * 0.085, cy + r * 2.4, r * 0.17, r * 0.05);
    // 面 (和紙)
    g.save(); g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.clip();
    g.fillStyle = '#f4efe2'; g.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    // 青い波と赤いお日さま
    g.fillStyle = '#d8473e'; g.beginPath(); g.arc(cx + r * 0.3, cy - r * 0.35, r * 0.22, 0, TAU); g.fill();
    for (let k = 0; k < 3; k++) {
      g.fillStyle = ['#3d6fb4', '#2e5a9a', '#244a85'][k];
      g.beginPath(); g.moveTo(cx - r, cy + r);
      for (let x = -1; x <= 1.001; x += 0.05) g.lineTo(cx + x * r, cy + r * (0.12 + k * 0.25) + Math.sin(x * 7 + k * 1.3) * r * 0.08);
      g.lineTo(cx + r, cy + r); g.closePath(); g.fill();
    }
    // 骨
    g.strokeStyle = 'rgba(150,115,60,0.35)'; g.lineWidth = Math.max(0.6, r * 0.012);
    for (let i = 0; i < 26; i++) { const a = Math.PI * 0.1 + i / 25 * Math.PI * 0.8; g.beginPath(); g.moveTo(cx, cy + r * 0.62); g.lineTo(cx - Math.cos(a) * r * 1.4, cy + r * 0.62 - Math.sin(a) * r * 1.6); g.stroke(); }
    g.restore();
    g.strokeStyle = '#b88d4c'; g.lineWidth = Math.max(1.5, r * 0.05); g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(255,240,210,0.5)'; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, r * 0.97, Math.PI * 1.05, Math.PI * 1.6); g.stroke();
    fanSprite = { c, cx, cy, w: w / sc, h: h / sc };
  }
  let fanSprite = null;
  function drawFan() {
    const f = L.fan, S = fanSprite;
    if (!S) return;
    // ときどき「あおいでね」と小さく揺れる
    const idle = Math.max(0, Math.sin(now * 0.9)) ** 12 * 0.06;
    const rot = f.ang + Math.PI / 2, lift = fan.lift;
    const px = f.x - Math.cos(f.ang) * f.r * 2.6, py = f.y - Math.sin(f.ang) * f.r * 2.6; // 柄の端を軸に揺れる
    ctx.save(); ctx.globalAlpha = 0.28;
    ctx.translate(px, py); ctx.rotate(fan.sw * 0.25 + idle); ctx.translate(-px, -py);
    ctx.translate(f.x + f.r * (0.1 + lift * 0.15), f.y + f.r * (0.15 + lift * 0.2)); ctx.rotate(rot);
    ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(0, 0, f.r, 0, TAU); ctx.fill(); ctx.fillRect(-f.r * 0.08, f.r * 0.6, f.r * 0.16, f.r * 2.4);
    ctx.restore();
    ctx.save();
    ctx.translate(px, py); ctx.rotate(fan.sw * 0.25 + idle); ctx.translate(-px, -py);
    ctx.translate(f.x, f.y); ctx.rotate(rot); ctx.scale(1 + lift * 0.06, 1 + lift * 0.06);
    ctx.drawImage(S.c, -S.cx, -S.cy, S.w, S.h);
    ctx.restore();
    // 風の筋
    for (const w of windFx) {
      const k = (now - w.t0) / 0.9, a = (1 - k) * 0.45 * Math.min(1.5, w.s);
      if (a <= 0) continue;
      const dx = Math.cos(f.ang), dy = Math.sin(f.ang), px2 = -dy, py2 = dx;
      ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = 2; ctx.lineCap = 'round';
      for (let i = -1; i <= 1; i++) {
        const s0 = f.r * (1.1 + k * 2.2), s1 = s0 + f.r * (0.8 + 0.3 * w.s), o = i * f.r * 0.45;
        ctx.beginPath();
        ctx.moveTo(f.x + dx * s0 + px2 * o, f.y + dy * s0 + py2 * o);
        ctx.quadraticCurveTo(f.x + dx * (s0 + s1) / 2 + px2 * (o + f.r * 0.15), f.y + dy * (s0 + s1) / 2 + py2 * (o + f.r * 0.15), f.x + dx * s1 + px2 * o, f.y + dy * s1 + py2 * o);
        ctx.stroke();
      }
    }
  }
  function drawSkim() {
    const p = skimPose(), len = skim.len, w = L.skimW;
    let wig = 0;
    if (skim.mode === 'rest' && (mudSum > 0.03 || now - lastSinkT < 10)) wig = Math.sin(now * 9) * Math.max(0, Math.sin(now * 2.2)) * 0.05;
    const z = p.z;
    if (p.ball > 0.999) { drawBall(p.x, p.y, w * 0.9, skim.dirt, p.ang); return; }
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.ang + wig);
    const sx = 1 - p.ball * 0.85, sy = 1 + p.ball * 0.6;
    ctx.scale(sx, sy);
    // 影
    ctx.fillStyle = `rgba(0,0,0,${0.22 + z * 0.1})`; ctx.fillRect(-len / 2 + 3 + z * 8, -w / 2 + 4 + z * 10, len, w);
    // 細長い和紙 (ふちがふわっと破れた紙。端が少しめくれている)
    const edge = (sgn) => { for (let i = 0; i <= 24; i++) { const x = -len / 2 + len * i / 24, yy = sgn * (w / 2 + Math.sin(i * 2.3 + sgn) * w * 0.035 + Math.sin(i * 5.1) * w * 0.02); i ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy); } };
    const strip = () => { ctx.beginPath(); edge(-1); for (let i = 24; i >= 0; i--) { const x = -len / 2 + len * i / 24, yy = w / 2 + Math.sin(i * 1.9 + 2) * w * 0.035 + Math.cos(i * 4.3) * w * 0.02; ctx.lineTo(x, yy); } ctx.closePath(); };
    let gr = ctx.createLinearGradient(0, -w / 2, 0, w / 2);
    gr.addColorStop(0, '#fbf7ec'); gr.addColorStop(0.55, '#f1ead8'); gr.addColorStop(1, '#ddd3bc');
    strip(); ctx.fillStyle = gr; ctx.fill();
    ctx.save(); strip(); ctx.clip();
    ctx.strokeStyle = 'rgba(150,135,105,0.28)'; ctx.lineWidth = 1;
    for (let i = 0; i < 9; i++) { const x = -len / 2 + len * ((i * 0.37) % 1), y0 = (((i * 0.61) % 1) - 0.5) * w * 0.7; ctx.beginPath(); ctx.moveTo(x, y0); ctx.quadraticCurveTo(x + len * 0.03, y0 + w * 0.2, x + len * 0.06, y0 - w * 0.05); ctx.stroke(); }
    for (const d of skim.dirt) {
      const a = Math.min(0.85, 0.25 + d.w * 0.02), x = (d.x - 0.5) * len * 0.9, rw = len * (0.08 + Math.min(0.2, d.w * 0.004));
      ctx.fillStyle = rgb(d.c, a); ctx.beginPath(); ctx.ellipse(x, (d.y - 0.5) * w * 0.4, rw, w * 0.5, 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
    // めくれた端
    ctx.fillStyle = 'rgba(255,253,245,0.95)'; ctx.beginPath(); ctx.moveTo(len / 2 - w * 1.1, -w / 2); ctx.lineTo(len / 2, -w / 2); ctx.lineTo(len / 2 - w * 0.2, w * 0.25); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(140,125,95,0.35)'; ctx.beginPath(); ctx.moveTo(len / 2 - w * 1.1, -w / 2); ctx.lineTo(len / 2 - w * 0.2, w * 0.25); ctx.stroke();
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(140,125,95,0.3)'; strip(); ctx.stroke();
    ctx.restore();
  }
  function drawBall(x, y, r, dirt, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(r * 0.2, r * 0.3, r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e6e0d1'; ctx.beginPath();
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, rr = r * (0.85 + 0.15 * Math.sin(i * 2.7)); i ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
    (dirt || []).slice(0, 3).forEach((d, i) => { ctx.fillStyle = rgb(d.c, 0.7); ctx.beginPath(); ctx.arc(Math.cos(i * 2.1) * r * 0.35, Math.sin(i * 2.1) * r * 0.35, r * 0.4, 0, TAU); ctx.fill(); });
    ctx.strokeStyle = 'rgba(110,100,85,0.6)'; ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(Math.cos(i * 1.7) * r * 0.7, Math.sin(i * 1.7) * r * 0.7); ctx.lineTo(Math.cos(i * 1.7 + 2) * r * 0.2, Math.sin(i * 1.7 + 2) * r * 0.2); ctx.stroke(); }
    ctx.restore();
  }
  function drawBox() {
    const b = L.box, s = b.s;
    ctx.save(); ctx.translate(b.x, b.y);
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(s * 0.1, s * 0.14, s * 0.6, s * 0.6, 0, 0, TAU); ctx.fill();
    // 竹かご
    let gr = ctx.createRadialGradient(-s * 0.2, -s * 0.2, s * 0.1, 0, 0, s * 0.6);
    gr.addColorStop(0, '#c9a463'); gr.addColorStop(1, '#8a6633');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, s * 0.58, 0, TAU); ctx.fill();
    ctx.fillStyle = '#5b4020'; ctx.beginPath(); ctx.arc(0, 0, s * 0.46, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(60,40,15,0.5)'; ctx.lineWidth = 1;
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; ctx.beginPath(); ctx.moveTo(Math.cos(a) * s * 0.47, Math.sin(a) * s * 0.47); ctx.lineTo(Math.cos(a) * s * 0.58, Math.sin(a) * s * 0.58); ctx.stroke(); }
    boxBalls.forEach((q, i) => {
      const a = q.r + i * 2.3, rr = s * 0.24 * Math.sqrt((i % 4) / 4);
      drawBall(Math.cos(a) * rr, Math.sin(a) * rr, s * 0.17, [{ c: q.c }].concat(q.c2 ? [{ c: q.c2 }] : []), a);
    });
    ctx.strokeStyle = 'rgba(255,235,190,0.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, s * 0.56, Math.PI * 1.05, Math.PI * 1.6); ctx.stroke();
    ctx.restore();
  }
  function drawPuddles() {
    for (const q of puddles) {
      const k = clamp((now - q.born) / 0.4, 0, 1);
      if (k <= 0) continue;
      const [x, y] = pudXY(q), r = q.rr * L.R * Math.sqrt(clamp(q.amt, 0, 1.5)) * eOut(k);
      if (r < 1) continue;
      ctx.save(); ctx.translate(x, y); ctx.rotate(q.rot);
      ctx.beginPath();
      const n = q.pts.length;
      for (let i = 0; i <= n; i++) {
        const a = i / n * TAU, rr = r * q.pts[i % n];
        const a1 = (i + 0.5) / n * TAU, r1 = r * (q.pts[i % n] + q.pts[(i + 1) % n]) / 2;
        if (!i) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.quadraticCurveTo(Math.cos(a1 - 0.5 / n * TAU) * r1 * 1.05, Math.sin(a1 - 0.5 / n * TAU) * r1 * 1.05, Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fillStyle = q.col ? rgb(q.col, 0.32) : 'rgba(40,60,70,0.25)'; ctx.fill();
      ctx.strokeStyle = 'rgba(20,12,6,0.3)'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.restore();
      // つやの光
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.beginPath(); ctx.ellipse(x - r * 0.3, y - r * 0.35, r * 0.28, r * 0.1, -0.5, 0, TAU); ctx.fill();
      if (Math.sin(now * 2 + q.rot * 5) > 0.97) spark(x - r * 0.3, y - r * 0.35, 1, '255,255,255', 20);
    }
    // こぼれて飛ぶしずく
    for (const s of splashes) {
      const k = (now - s.t0) / 0.5;
      if (k < 0 || k > 1) continue;
      const ax = L.cx + Math.cos(s.a) * L.R * 1.02, ay = L.cy + Math.sin(s.a) * L.R * 1.02, bx = L.cx + s.tx * L.R, by = L.cy + s.ty * L.R;
      const x = lerp(ax, bx, k), y = lerp(ay, by, k) - Math.sin(k * Math.PI) * s.h * L.R;
      ctx.fillStyle = 'rgba(210,225,232,0.75)'; ctx.beginPath(); ctx.arc(x, y, s.r, 0, TAU); ctx.fill();
    }
  }
  function drawWipe() {
    if (!wipe) return;
    const a = wipe.on ? 1 : 1 - (now - wipe.t) / 0.5;
    if (a <= 0) return;
    const s = L.R * 0.17;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(wipe.x, wipe.y); ctx.rotate(Math.sin(wipe.ang * 3) * 0.3 - 0.2);
    ctx.fillStyle = 'rgba(0,0,0,0.2)'; rrect(ctx, -s + 4, -s * 0.8 + 6, 2 * s, 1.6 * s, s * 0.3); ctx.fill();
    ctx.fillStyle = '#eef2f4'; rrect(ctx, -s, -s * 0.8, 2 * s, 1.6 * s, s * 0.3); ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = 'rgba(70,120,180,0.35)';
    for (let i = -3; i <= 3; i++) { ctx.fillRect(i * s * 0.3 - s * 0.06, -s, s * 0.12, 2 * s); ctx.fillRect(-s, i * s * 0.3 - s * 0.06, 2 * s, s * 0.12); }
    ctx.restore();
    ctx.strokeStyle = 'rgba(70,120,180,0.6)'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1; rrect(ctx, -s * 0.85, -s * 0.66, 1.7 * s, 1.32 * s, s * 0.22); ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
  }
  function drawKnockFx() {
    for (const k of knockFx) {
      const e = (now - k.t0) / 0.45, a = 1 - e, R = L.R;
      const x = L.cx + Math.cos(k.ang) * R * 1.09, y = L.cy + Math.sin(k.ang) * R * 1.09;
      ctx.strokeStyle = `rgba(255,240,210,${0.7 * a})`; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(L.cx, L.cy, R * 1.09, k.ang - 0.12, k.ang + 0.12); ctx.stroke();
      for (let i = -1; i <= 1; i++) {
        const b = k.ang + i * 0.5, s0 = R * (0.1 + e * 0.08), s1 = s0 + R * 0.06;
        ctx.beginPath(); ctx.moveTo(x + Math.cos(b) * s0, y + Math.sin(b) * s0); ctx.lineTo(x + Math.cos(b) * s1, y + Math.sin(b) * s1); ctx.stroke();
      }
    }
  }
  function drawSparks() {
    for (const s of sparks) {
      const k = (now - s.t0) / s.life;
      if (k < 0 || k > 1) continue;
      ctx.fillStyle = `rgba(${s.col},${(1 - k) * 0.9})`;
      const r = s.s * (1 - k * 0.5);
      ctx.beginPath(); ctx.moveTo(s.x, s.y - r * 2); ctx.lineTo(s.x + r * 0.5, s.y - r * 0.5); ctx.lineTo(s.x + r * 2, s.y); ctx.lineTo(s.x + r * 0.5, s.y + r * 0.5);
      ctx.lineTo(s.x, s.y + r * 2); ctx.lineTo(s.x - r * 0.5, s.y + r * 0.5); ctx.lineTo(s.x - r * 2, s.y); ctx.lineTo(s.x - r * 0.5, s.y - r * 0.5); ctx.closePath(); ctx.fill();
    }
  }

  // ---------------------------------------------------------------- 壁 (物干し)
  function drawPin(x, y, k, alpha, open) {
    if (k <= 0) return;
    const len = Math.max(26, L.sh * 0.2), wd = Math.max(8, L.sw * 0.045);
    const top = y - len * 0.42 - (1 - k) * len * 0.7;
    ctx.save(); ctx.globalAlpha = alpha * Math.min(1, k * 2);
    if (open) { ctx.translate(x, top + len * 0.2); ctx.rotate(-0.5); ctx.translate(-x, -(top + len * 0.2)); }
    ctx.fillStyle = 'rgba(40,25,10,0.22)'; rrect(ctx, x - wd / 2 + 3, top + 4, wd, len, wd * 0.3); ctx.fill();
    const gr = ctx.createLinearGradient(x - wd / 2, 0, x + wd / 2, 0);
    gr.addColorStop(0, '#b98a53'); gr.addColorStop(0.45, '#ead0a0'); gr.addColorStop(1, '#a87a45');
    ctx.fillStyle = gr; rrect(ctx, x - wd / 2, top, wd, len, wd * 0.3); ctx.fill();
    ctx.strokeStyle = 'rgba(90,55,25,0.6)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, top + len * 0.52); ctx.lineTo(x + (open ? wd * 0.35 : 0), top + len); ctx.stroke();
    ctx.fillStyle = '#8a8e93'; ctx.fillRect(x - wd * 0.58, top + len * 0.34, wd * 1.16, len * 0.1);
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(x - wd * 0.58, top + len * 0.34, wd * 1.16, len * 0.025);
    ctx.restore();
  }
  const hungTop = h => h.y - L.sh * 0.03;
  function drawHungSheet(h, g, wet, alpha) {
    const b = shadowSprite.b * g.w / L.sw;
    ctx.save(); ctx.translate(g.w * 0.03, g.cy + g.h * 0.045); ctx.rotate(h.th); ctx.globalAlpha = alpha * 0.85;
    ctx.drawImage(shadowSprite.c, -g.w / 2 - b, -g.h / 2 - b, g.w + 2 * b, g.h + 2 * b);
    ctx.restore();
    ctx.save(); ctx.translate(0, g.cy); ctx.rotate(h.th); ctx.globalAlpha = alpha;
    drawFront(h.sheet, g.w, g.h, wet, -g.w / 2, -g.h / 2);
    // 乾くにつれて和紙がわずかに波打つ (縦の明暗のうねり)
    const dry = 1 - wet;
    if (dry > 0.05) {
      const cg = ctx.createLinearGradient(-g.w / 2, 0, g.w / 2, 0);
      for (let i = 0; i <= 6; i++) cg.addColorStop(i / 6, i % 2 ? `rgba(255,255,255,${0.07 * dry})` : `rgba(60,40,20,${0.05 * dry})`);
      ctx.fillStyle = cg; ctx.fillRect(-g.w / 2 + g.w * 0.01, -g.h / 2 + g.h * 0.01, g.w * 0.98, g.h * 0.98);
    }
    ctx.restore();
    if (h.seal) { ctx.save(); ctx.translate(0, g.cy); ctx.globalAlpha = alpha; drawMarks(h.seal, h.grade, h.th, g.dw, g.dh, g.w * 0.1, 1, 9, h.quirks.includes('sakasa')); ctx.restore(); }
  }
  function drawHung(h, alpha) {
    const g = hungGeom(h.th), wet = wetOf(h), top = hungTop(h);
    if (h.fall) {
      const F = h.fall;
      let x = F.x, y = F.y, rot = F.rot;
      if (F.ph === 'up') { const k = eIO((now - F.t0) / 0.7); x = lerp(F.fx, h.x, k); y = lerp(F.fy, top + g.cy, k) - Math.sin(k * Math.PI) * L.H * 0.08; rot = lerp(F.frot, 0, k); }
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.translate(0, -g.cy);
      drawHungSheet(h, g, wet, alpha);
      ctx.restore();
      h._bb = { x0: x - g.dw * 0.6, y0: y - g.dh * 0.6, x1: x + g.dw * 0.6, y1: y + g.dh * 0.6 };
      h._pins = null;
      for (let i = 0; i < g.pins.length; i++) drawPin(h.x + g.pins[i], top + 2, 1, alpha, true);
      return;
    }
    const openN = (h.open[0] ? 1 : 0) + (h.open[1] ? 1 : 0);
    ctx.save(); ctx.translate(h.x, top);
    if (!g.one && openN === 1) {
      const pv = h.open[0] ? g.pins[1] : g.pins[0];
      ctx.translate(pv, 0); ctx.rotate(h.dang + h.sw); ctx.translate(-pv, 0);
    } else if (g.one) ctx.rotate(h.sw + Math.sin(now * 1.1 + h.ph) * 0.012 * (1 + 3 * wet));
    else ctx.transform(1, 0, swayOf(h) / g.dh + h.sw * 0.5, 1, 0, 0);
    drawHungSheet(h, g, wet, alpha);
    ctx.restore();
    const k1 = eOut((now - h.pinT) / 0.3), k2 = eOut((now - h.pinT - 0.18) / 0.3);
    h._pins = [];
    for (let i = 0; i < g.pins.length; i++) {
      const x = h.x + g.pins[i];
      drawPin(x, top + 2, i ? k2 : k1, alpha, h.open[i]);
      h._pins.push({ x, y: top + 2, i });
    }
    h._bb = { x0: h.x - g.dw / 2, y0: top, x1: h.x + g.dw / 2, y1: top + g.dh };
  }
  function updateHung(dt) {
    for (let i = 0; i < hung.length; i++) {
      const h = hung[i], sl = L.slots[Math.min(i, L.slots.length - 1)];
      const f = 1 - Math.exp(-dt * 4);
      h.x += (sl.x - h.x) * f; h.y += (sl.y - h.y) * f;
      const g = hungGeom(h.th);
      // たたくと揺れる / 片方の洗濯ばさみを外すとぶら下がる
      h.swv += (-h.sw * (g.one ? 9 : 18) - h.swv * 1.6) * dt; h.sw += h.swv * dt;
      h.sw = clamp(h.sw, -1.2, 1.2);
      const openN = (h.open[0] ? 1 : 0) + (h.open[1] ? 1 : 0);
      const target = !g.one && openN === 1 ? (h.open[0] ? -0.85 : 0.85) : 0;
      h.dangV += ((target - h.dang) * 30 - h.dangV * 3.2) * dt; h.dang += h.dangV * dt;
      if (h.fall) {
        const F = h.fall, e = now - F.t0;
        if (F.ph === 'fall') {
          F.vy = Math.min(F.vy + 900 * dt, 300); F.y += F.vy * dt;
          F.x = F.x0 + Math.sin(e * 3.2 + F.p) * L.sw * 0.18 * Math.min(1, e);
          F.rot = F.r0 + Math.sin(e * 2.6 + F.p) * 0.55;
          if (F.y >= F.floorY) { F.y = F.floorY; F.ph = 'floor'; F.t0 = now; sPat(); }
        } else if (F.ph === 'floor') F.rot = lerp(F.rot, F.rest, 1 - Math.exp(-dt * 6));
        else if (F.ph === 'up' && e > 0.7) { h.fall = null; h.open = [false, false]; h.pinT = now; h.dang = 0; h.dangV = 0; h.sw = 0; sClick(0); sClick(0.15); note('repin'); }
        continue;
      }
      const wet = wetOf(h);
      if (wet > 0.22 && openN === 0 && now > h.nextDrip) {
        h.nextDrip = now + 0.6 + Math.random() * 1.8 / wet;
        const x = g.one ? h.x + (Math.random() - 0.5) * g.dw * 0.08 : h.x + (Math.random() - 0.5) * g.dw * 0.8 + swayOf(h);
        drips.push({ x, y: hungTop(h) + g.dh - 1, r: (2.2 + Math.random() * 1.6) * L.sw / 300, t0: now, ph: 'grow', vy: 0 });
      }
    }
  }
  function startFall(h) {
    const g = hungGeom(h.th), top = hungTop(h);
    const r0 = h.dang * 0.5;
    h.fall = { ph: 'fall', t0: now, x0: h.x, x: h.x, y: top + g.cy, vy: 0, rot: r0, r0, p: Math.random() * TAU, floorY: L.H * 0.955 - g.dh * 0.45, rest: (Math.random() - 0.5) * 0.3 };
    sFlutter(); note('fall');
  }
  function inBB(b, x, y) { return b && x > b.x0 - 10 && x < b.x1 + 10 && y > b.y0 - 10 && y < b.y1 + 10; }
  function wallDown(x, y) {
    wallAutoAt = now + 16;
    // 洗濯ばさみ: 外す / 留める
    for (const h of hung) {
      if (h.fall || !h._pins) continue;
      for (const p of h._pins) {
        if (Math.hypot(x - p.x, y - p.y) < Math.max(24, L.sh * 0.14)) {
          const g = hungGeom(h.th);
          if (g.one) { h.open[0] = true; startFall(h); }
          else { h.open[p.i] = !h.open[p.i]; if (h.open[0] && h.open[1]) startFall(h); else note(h.open[p.i] ? 'unpin' : 'pin'); }
          sClick(0);
          return;
        }
      }
    }
    // 落ちた紙を拾う → 元の場所に戻る
    for (const h of hung) {
      if (h.fall && h.fall.ph === 'floor' && inBB(h._bb, x, y)) {
        Object.assign(h.fall, { ph: 'up', t0: now, fx: h.fall.x, fy: h.fall.y, frot: h.fall.rot });
        sRustle(0.8); return;
      }
    }
    // 紙をたたくと揺れる
    for (const h of hung) {
      if (!h.fall && inBB(h._bb, x, y)) { h.swv += (x < h.x ? -1 : 1) * (2.5 + Math.random()); sRustle(0.45); note('swing'); return; }
    }
    // 印の板: たたいた印がぴょんと跳ねる
    if (y < L.board.y + L.board.h / 2 + 10) {
      const k = boardHit(x, y);
      if (k >= 0) { boardHop[SEALS[k]] = now; if (seen[SEALS[k]]) sStamp(); else sTock(); return; }
    }
    if (now > wallReadyAt) goTub();
  }
  // 見つけた印を並べる板
  const boardHop = {};
  function boardPos(k) {
    const B = L.board, row = Math.floor(k / B.perRow), col = k % B.perRow, cnt = Math.min(B.perRow, SEALS.length - row * B.perRow);
    return [L.W / 2 + (col - (cnt - 1) / 2) * B.gap, B.y + (row - (B.nr - 1) / 2) * B.s * 1.12];
  }
  function boardHit(x, y) {
    for (let k = 0; k < SEALS.length; k++) { const [bx, by] = boardPos(k); if (Math.abs(x - bx) < L.board.gap / 2 && Math.abs(y - by) < L.board.s * 0.7) return k; }
    return -1;
  }
  function drawBoard() {
    const B = L.board, x0 = L.W / 2 - B.w / 2, y0 = B.y - B.h / 2;
    ctx.fillStyle = 'rgba(60,40,20,0.18)'; rrect(ctx, x0 + 3, y0 + 5, B.w, B.h, B.s * 0.2); ctx.fill();
    const gr = ctx.createLinearGradient(0, y0, 0, y0 + B.h);
    gr.addColorStop(0, '#f6f0e2'); gr.addColorStop(1, '#e6dcc6');
    ctx.fillStyle = gr; rrect(ctx, x0, y0, B.w, B.h, B.s * 0.2); ctx.fill();
    ctx.strokeStyle = 'rgba(150,120,80,0.35)'; ctx.lineWidth = 1; ctx.stroke();
    if (SEALS.every(id => seen[id] > 0) && (!boardParty || boardParty.done)) {
      // 全部そろった板は金のふち
      ctx.strokeStyle = 'rgba(214,170,70,0.9)'; ctx.lineWidth = Math.max(2, B.s * 0.08);
      rrect(ctx, x0 + 2, y0 + 2, B.w - 4, B.h - 4, B.s * 0.18); ctx.stroke();
    }
    for (let k = 0; k < SEALS.length; k++) {
      const id = SEALS[k], [x, y] = boardPos(k), ns = newSeals.find(q => q.id === id);
      const got = seen[id] > 0 && !(ns && now < ns.t);
      let s = B.s, dy = 0;
      const hop = boardHop[id];
      if (hop !== undefined && now >= hop && now - hop < 0.5) dy = -Math.sin((now - hop) / 0.5 * Math.PI) * B.s * 0.35;
      if (ns && now >= ns.t) { const e = now - ns.t; s *= 1 + 0.8 * Math.exp(-e * 4) * Math.abs(Math.cos(e * 10)); }
      if (got) {
        drawSeal(ctx, id, x, y + dy, s * 0.92, 1);
        // 何回見つけたか (点、3 つまで)
        const n = Math.min(3, seen[id]);
        for (let i = 0; i < n; i++) { ctx.fillStyle = 'rgba(196,48,40,0.7)'; ctx.beginPath(); ctx.arc(x + (i - (n - 1) / 2) * B.s * 0.16, y + B.s * 0.58, B.s * 0.05, 0, TAU); ctx.fill(); }
      } else {
        ctx.strokeStyle = 'rgba(150,120,90,0.35)'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1.2;
        rrect(ctx, x - s * 0.42, y + dy - s * 0.42, s * 0.84, s * 0.84, s * 0.12); ctx.stroke(); ctx.setLineDash([]);
      }
    }
  }
  function drawDrips() {
    for (const d of drips) {
      if (d.ph === 'splash') {
        const k = (now - d.t0) / 0.35;
        ctx.strokeStyle = `rgba(200,215,225,${0.5 * (1 - k)})`; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r * (1 + k * 3), d.r * (0.3 + k * 0.6), 0, 0, TAU); ctx.stroke();
        continue;
      }
      const r = d.ph === 'grow' ? d.r * eOut((now - d.t0) / 0.7) : d.r;
      if (r < 0.3) continue;
      const st = d.ph === 'fall' ? 1 + Math.min(0.6, d.vy / 1500) : 1;
      ctx.fillStyle = 'rgba(205,218,226,0.6)'; ctx.strokeStyle = 'rgba(70,80,92,0.4)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.ellipse(d.x, d.y + r * 0.4, r * 0.8, r * st, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(d.x - r * 0.25, d.y + r * 0.1, r * 0.25, 0, TAU); ctx.fill();
    }
  }

  function drawTubScene() {
    const e = now - shakeT0;
    let sx = 0, sy = 0;
    if (e < shakeDur) { const a = shakeAmp * (1 - e / shakeDur); sx = Math.sin(now * 57) * a; sy = Math.cos(now * 43) * a * 0.6; }
    ctx.save(); ctx.translate(sx, sy);
    ctx.drawImage(bgTub, 0, 0, L.W, L.H);
    drawPuddles();
    drawDishMarks();
    drawDishFx();
    drawBox();
    drawStackTop();
    drawScattered();
    drawFan();
    if (skim.mode !== 'drag') drawSkim();
    drawWater();
    drawKnockFx();
    drawBrushes();
    if (skim.mode === 'drag') drawSkim();
    drawPaperTub();
    drawCarry();
    drawWipe();
    ctx.restore();
  }
  function drawWallScene() {
    ctx.drawImage(bgWall, 0, 0, L.W, L.H);
    // 窓の外の木の葉ごしの光がゆっくり揺れる
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const x = L.W * (0.12 + 0.19 * i) + Math.sin(now * 0.23 + i * 1.7) * L.W * 0.04;
      const y = L.H * (0.55 + 0.25 * Math.sin(i * 2.1)) + Math.cos(now * 0.19 + i) * L.H * 0.03;
      const r = L.H * (0.12 + 0.05 * Math.sin(i * 3.3));
      const a = 0.035 + 0.02 * Math.sin(now * 0.5 + i * 2);
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(255,236,190,${a})`); gr.addColorStop(1, 'rgba(255,236,190,0)');
      ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    ctx.restore();
    drawBoard();
    for (const l of leaving) drawHung(l.h, 1 - (now - l.t0) / 0.8);
    for (const h of hung) if (!h.fall) drawHung(h, 1);
    for (const h of hung) if (h.fall) drawHung(h, 1);
    drawDrips();
  }
  function draw() {
    ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    // 画面の移動量はデバイスピクセルに揃える (背景の再サンプリングを避ける)
    const off = Math.round(cam * L.H * L.dpr) / L.dpr;
    if (cam < 0.999) { ctx.save(); ctx.translate(0, off); drawTubScene(); ctx.restore(); }
    if (cam > 0.001) { ctx.save(); ctx.translate(0, off - L.H); drawWallScene(); ctx.restore(); }
    drawHeldPaper();
    drawSparks();
    if (DEBUG) drawDebug();
  }
  function drawDebug() {
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(4, 4, 300, 74);
    ctx.fillStyle = '#fff'; ctx.font = '12px monospace';
    ctx.fillText(`fps ${stats.fps.toFixed(0)}  ms ${stats.avg.toFixed(2)} max ${stats.max.toFixed(1)}`, 10, 20);
    ctx.fillText(`polys ${polys.length} verts ${totalV} load ${inkLoad().toFixed(2)} mud ${mudSum.toFixed(3)}`, 10, 36);
    ctx.fillText(`scene ${scene} paper ${paper ? paper.ph : '-'} t ${roundStart === null ? '-' : (now - roundStart).toFixed(1)}`, 10, 52);
    ctx.fillText(`knockE ${knockE.toFixed(1)} fanE ${fanE.toFixed(1)}`, 10, 68);
  }

  // ---------------------------------------------------------------- 結果の記録と保存
  const SAVE_KEY = 'f55-suminagashi-v2';
  const seen = {}, newSeals = [];
  function unlock(r) {
    const ids = [r.type, ...r.quirks, r.style === 1 ? 'tate' : r.style === 2 ? 'hishi' : null].filter(Boolean);
    let d = 1.0;
    for (const id of ids) {
      if (!seen[id]) { newSeals.push({ id, t: now + d, snd: false }); d += 0.5; }
      seen[id] = (seen[id] || 0) + 1;
    }
    // 印が全部そろった → 板のお祝い (金のふち。そろった時だけ印がつぎつぎ跳ねる)
    if (!boardParty && newSeals.length && SEALS.every(id => seen[id])) boardParty = { t: now + d + 0.4, done: false };
  }
  let boardParty = null;
  function updateBoardParty() {
    const bp = boardParty;
    if (!bp || bp.done || now < bp.t || scene !== 'wall') return;
    bp.done = true;
    SEALS.forEach((id, k) => { boardHop[id] = now + k * 0.07; });
    sChime([0, 4, 7, 12, 16], 0.11);
    for (let k = 0; k < SEALS.length; k += 2) { const [x, y] = boardPos(k); setTimeout(() => spark(x, y, 8, '255,215,110', 120), k * 70); }
    note('board');
  }
  function sheetJPEG(sh) {
    const w = 480, h = Math.round(w * SH / SW), c = mk(w, h), g = c.getContext('2d');
    g.fillStyle = '#f3eee2'; g.fillRect(0, 0, w, h); g.drawImage(sh.c, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.82);
  }
  function save() {
    try {
      const prints = hung.filter(h => h.seal).slice(-6).map(h => ({ img: h.img || (h.img = sheetJPEG(h.sheet)), th: h.th, seal: h.seal, grade: h.grade, quirks: h.quirks }));
      localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 2, seen, prints, balls: boxBalls.map(b => ({ c: b.c, c2: b.c2, r: b.r })) }));
    } catch (_) { /* 保存できなくても遊べる */ }
  }
  function load() {
    let data = null;
    try { data = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (_) { data = null; }
    if (!data || data.v !== 2) return;
    Object.assign(seen, data.seen || {});
    for (const b of (data.balls || []).slice(-7)) boxBalls.push(b);
    const prints = (data.prints || []).slice(-6);
    Promise.all(prints.map(p => new Promise(res => {
      const im = new Image();
      im.onload = () => res({ p, im }); im.onerror = () => res(null); im.src = p.img;
    }))).then(list => {
      const items = list.filter(Boolean).map(({ p, im }) => {
        const c = mk(SW, SH), g = c.getContext('2d');
        g.save(); g.clip(decklePath(SW, SH, false)); g.drawImage(im, 0, 0, SW, SH); g.restore();
        return { sheet: { c, back: null }, img: p.img, x: 0, y: 0, t: -1000, wet0: 0, ph: Math.random() * TAU, pinT: -10, nextDrip: Infinity, a: 1,
          th: p.th || 0, seal: p.seal, grade: p.grade, quirks: p.quirks || [], sw: 0, swv: 0, open: [false, false], dang: 0, dangV: 0, fall: null };
      });
      if (!items.length) return;
      const samples = hung.filter(h => !h.seal), mine = hung.filter(h => h.seal), all = items.concat(mine).slice(-L.slots.length);
      hung.length = 0;
      hung.push(...samples.slice(0, Math.max(0, L.slots.length - all.length)), ...all);
      hung.forEach((h, i) => { const s = L.slots[i]; h.x = s.x; h.y = s.y; });
    });
  }

  // ---------------------------------------------------------------- sound (WebAudio で合成)
  let AC = null, master = null, noiseBuf = null, swishG = null;
  function audioUnlock() {
    try {
      if (!AC) {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return;
        AC = new C();
        master = AC.createGain(); master.gain.value = 0.7; master.connect(AC.destination);
        const len = AC.sampleRate * 1.5 | 0;
        noiseBuf = AC.createBuffer(1, len, AC.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        const src = AC.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
        const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 650; bp.Q.value = 0.7;
        swishG = AC.createGain(); swishG.gain.value = 0;
        src.connect(bp); bp.connect(swishG); swishG.connect(master); src.start();
      }
      if (AC.state === 'suspended') AC.resume();
    } catch (_) { /* 音が出なくても遊べる */ }
  }
  function envGain(t, a, peak, d) {
    const g = AC.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    g.connect(master); return g;
  }
  function sPlip(p = 1, vol = 1) {
    if (!AC) return;
    const t = AC.currentTime, o = AC.createOscillator();
    o.type = 'sine'; o.frequency.setValueAtTime(330 * p, t); o.frequency.exponentialRampToValueAtTime(950 * p, t + 0.08);
    o.connect(envGain(t, 0.006, 0.09 * vol, 0.14)); o.start(t); o.stop(t + 0.2);
  }
  function sNoise(t, dur, f, q, peak, attack, type) {
    const s = AC.createBufferSource(); s.buffer = noiseBuf;
    const bf = AC.createBiquadFilter(); bf.type = type || 'bandpass'; bf.frequency.value = f; bf.Q.value = q;
    s.connect(bf); bf.connect(envGain(t, attack, peak, dur)); s.start(t, Math.random() * 0.3); s.stop(t + attack + dur + 0.05);
  }
  function sTock() {
    if (!AC) return;
    const t = AC.currentTime;
    for (const [f, v] of [[1750, 0.05], [2640, 0.025]]) { const o = AC.createOscillator(); o.frequency.value = f; o.connect(envGain(t, 0.003, v, 0.12)); o.start(t); o.stop(t + 0.16); }
  }
  function sRustle(v) { if (AC) sNoise(AC.currentTime, 0.35 * v + 0.2, 2400, 0.5, 0.035 * v, 0.06); }
  function sSwish(v) { if (AC) sNoise(AC.currentTime, 0.8 * v, 1200, 0.6, 0.045, 0.3); }
  function sPeel() {
    if (!AC) return;
    const t = AC.currentTime;
    sNoise(t, 1.2, 900, 0.5, 0.03, 0.2);
    for (let i = 0; i < 16; i++) sNoise(t + 0.1 + i * 0.08 + Math.random() * 0.04, 0.03, 2600 + Math.random() * 2000, 1.4, 0.015 + Math.random() * 0.02, 0.004);
  }
  function sTone(f0, f1, dur, vol, type, delay) {
    if (!AC) return;
    const t = AC.currentTime + (delay || 0), o = AC.createOscillator();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    o.connect(envGain(t, 0.005, vol, dur)); o.start(t); o.stop(t + dur + 0.05);
  }
  const sPlop = () => { sTone(260, 110, 0.28, 0.1); if (AC) sNoise(AC.currentTime, 0.15, 400, 0.8, 0.02, 0.01); };   // とぷん (沈む)
  const sMudSplat = () => { if (!AC) return; sNoise(AC.currentTime, 0.3, 520, 0.8, 0.05, 0.01); sTone(210, 120, 0.22, 0.07); };
  const sLock = on => { sTone(on ? 880 : 700, on ? 1320 : 470, 0.12, 0.05); if (on) sTone(1320, 1320, 0.2, 0.03, 'sine', 0.1); };
  const sMixTick = n => sTone(560 + n * 120, 660 + n * 140, 0.09, 0.05, 'triangle');
  function sKnock(p) {
    if (!AC) return;
    sTone(200 * p, 150 * p, 0.14, 0.16, 'triangle'); sTone(470 * p, 420 * p, 0.06, 0.05);
    sNoise(AC.currentTime, 0.03, 1800, 1, 0.04, 0.002);
  }
  function sSlosh() {
    if (!AC) return;
    const t = AC.currentTime;
    sNoise(t, 0.9, 380, 0.7, 0.08, 0.08); sNoise(t + 0.25, 0.7, 900, 0.6, 0.04, 0.1); sNoise(t + 0.5, 0.5, 1600, 0.8, 0.02, 0.05);
  }
  const sPuff = s => { if (AC) sNoise(AC.currentTime, 0.22 + 0.08 * s, 850, 0.5, 0.028 * Math.min(2.2, s), 0.05); };
  const sGale = () => { if (AC) { sNoise(AC.currentTime, 1.3, 650, 0.4, 0.07, 0.15); sNoise(AC.currentTime + 0.2, 1.0, 2400, 0.6, 0.03, 0.1); } };
  const sWipe = v => { if (AC) sNoise(AC.currentTime, 0.12, 2600, 0.8, 0.022 * v, 0.02); };
  const sCrumple = () => { if (AC) for (let i = 0; i < 7; i++) sNoise(AC.currentTime + i * 0.035, 0.03, 2500 + Math.random() * 2500, 1.2, 0.03, 0.003); };
  function sChime(semis, gap) { semis.forEach((n, i) => sTone(784 * Math.pow(2, n / 12), 784 * Math.pow(2, n / 12), 0.55, 0.045, 'sine', i * gap)); }
  const sSplash = () => { if (AC) sNoise(AC.currentTime, 0.35, 1400, 0.7, 0.05, 0.01); };
  const sBubble = () => { sTone(480, 820, 0.09, 0.035); sTone(560, 900, 0.08, 0.03, 'sine', 0.12); };
  const sBubblePop = v => sTone(900, 1700, 0.05, 0.06 * v);
  const sBoing = () => { sTone(330, 262, 0.32, 0.055); sTone(262, 294, 0.3, 0.04, 'sine', 0.18); };
  const sStamp = () => { sTone(320, 190, 0.09, 0.12, 'triangle'); if (AC) sNoise(AC.currentTime, 0.05, 1100, 0.9, 0.03, 0.003); };
  const sFlutter = () => { if (AC) for (let i = 0; i < 6; i++) sNoise(AC.currentTime + i * 0.16, 0.12, 2000 + Math.random() * 1200, 0.7, 0.018, 0.04); };
  const sPat = () => { sTone(130, 85, 0.12, 0.07); if (AC) sNoise(AC.currentTime, 0.08, 700, 0.8, 0.02, 0.005); };
  function sClick(delay) {
    if (!AC) return;
    const t = AC.currentTime + delay;
    sNoise(t, 0.04, 3200, 1.2, 0.06, 0.002);
    const o = AC.createOscillator(); o.frequency.value = 1300; o.connect(envGain(t, 0.002, 0.03, 0.05)); o.start(t); o.stop(t + 0.08);
  }

  // ---------------------------------------------------------------- 見本の紙 (最初から2枚干してある)
  function dropInstant(x, y, r, paint) {
    inflate(x, y, r * r);
    polys.push(circlePoly(x, y, r, Math.max(40, Math.ceil(TAU * r / 0.008)), paint));
    refineAll();
  }
  function strokeInstant(pts, k) {
    for (let j = 1; j < pts.length; j++) {
      const [x0, y0] = pts[j - 1], [x1, y1] = pts[j];
      const segs = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.05);
      for (let i = 0; i < segs; i++) {
        dragPath(lerp(x0, x1, i / segs), lerp(y0, y1, i / segs), lerp(x0, x1, (i + 1) / segs), lerp(y0, y1, (i + 1) / segs), k);
        refineAll();
      }
    }
  }
  function makeSamples() {
    const keep = [polys, baseInk, totalV];
    const P = i => tint(PAINTS[i], Math.random() * 0.08);
    // 見本1: 同心円の輪をゆるく渦にした墨流し
    polys = []; baseInk = null;
    for (let i = 0; i < 16; i++) dropInstant(0.02, 0.0, 0.074, P([0, 3, 4, 3][i % 4]));
    for (let i = 0; i < 8; i++) dropInstant(-0.46, -0.24, 0.05, P([2, 3, 0, 3][i % 4]));
    for (let i = 0; i < 8; i++) dropInstant(0.47, 0.25, 0.05, P([6, 3, 1, 3][i % 4]));
    const arc = [];
    for (let a = 0; a <= 5.2; a += 0.25) arc.push([0.02 + Math.cos(a) * 0.17, Math.sin(a) * 0.17]);
    strokeInstant(arc, 0.8);
    strokeInstant([[-0.8, 0.12], [-0.35, -0.12], [0.05, 0.1], [0.4, -0.1], [0.8, 0.08]], 0.75);
    const a = makeSheet(polys, baseInk);
    // 見本2: 石目の上を往復に櫛を通した模様
    polys = []; baseInk = null;
    const cols = [0, 1, 2, 6, 5, 4, 1, 0, 2, 6, 5, 0, 1, 4, 2, 6, 0, 5, 1, 2];
    let n = 0;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) {
      const x = -0.62 + c * 0.31 + (r % 2) * 0.1, y = -0.42 + r * 0.28;
      dropInstant(x, y, 0.1, P(cols[n % cols.length])); n++;
      dropInstant(x, y, 0.05, P(3));
    }
    for (let i = 0; i < 6; i++) { const x = -0.6 + i * 0.24; strokeInstant(i % 2 ? [[x, 0.6], [x, -0.6]] : [[x, -0.6], [x, 0.6]], 0.7); }
    for (let i = 0; i < 9; i++) { const y = -0.44 + i * 0.11; strokeInstant(i % 2 ? [[0.8, y], [-0.8, y]] : [[-0.8, y], [0.8, y]], 0.3); }
    const b = makeSheet(polys, baseInk);
    [polys, baseInk, totalV] = keep; markAll();
    [a, b].forEach((sh, i) => {
      sh.back = null;
      const sl = L.slots[i];
      hung.splice(i, 0, { sheet: sh, x: sl.x, y: sl.y, t: -1000, wet0: 0, ph: Math.random() * TAU, pinT: -10, nextDrip: Infinity, a: 1,
        th: 0, seal: null, grade: 1, quirks: [], sw: 0, swv: 0, open: [false, false], dang: 0, dangV: 0, fall: null });
    });
  }

  // ---------------------------------------------------------------- main loop
  const stats = { frames: 0, fps: 60, avg: 0, max: 0, hist: [], drawn: 0, by: {} };
  const prof = { ink: 0, inkN: 0, refine: 0, move: 0, upd: 0, draw: 0 };
  let fpsT = 0, fpsN = 0;
  function loop(ts) {
    requestAnimationFrame(loop);
    const t = ts / 1000;
    if (!lastT) lastT = t;
    const dt = clamp(t - lastT, 0, 0.05);
    lastT = t; now = t;
    const t0 = performance.now();
    update(dt);
    prof.upd += performance.now() - t0;
    const busy = ptrs.size || drops.length || glides.length || paper || scene === 'toWall' || scene === 'toTub' ||
      brushes.length || ripples.length || dishFx.length || hintT0 !== null || now - nudgeT < 0.7;
    if (busy || now - lastInput < 1) lastActive = now;
    const idle = now - lastActive > 1.5;
    // 120Hz の画面でも描画は 60fps まで。操作がない時はさらに間引く
    if (now - lastDraw < (idle ? (scene === 'wall' ? 1 / 30 : 1 / 15) : 1 / 66)) return;
    lastDraw = now;
    const td = performance.now();
    draw();
    prof.draw += performance.now() - td;
    const ms = performance.now() - t0;
    const key = paper ? 'paper:' + paper.ph : 'scene:' + scene;
    const bk = stats.by[key] || (stats.by[key] = { n: 0, sum: 0, max: 0 });
    bk.n++; bk.sum += ms; bk.max = Math.max(bk.max, ms);
    stats.frames++; stats.drawn++;
    stats.avg = stats.avg * 0.95 + ms * 0.05;
    stats.hist.push(ms); if (stats.hist.length > 600) stats.hist.shift();
    stats.max = Math.max(...stats.hist.slice(-120));
    fpsN++;
    if (t - fpsT > 0.5) { stats.fps = fpsN / (t - fpsT); fpsT = t; fpsN = 0; }
  }

  layout();
  requestAnimationFrame(loop);
  let sampleMs = 0;
  setTimeout(() => { const t0 = performance.now(); makeSamples(); sampleMs = performance.now() - t0; load(); }, 60);

  // テスト・確認用 (遊びには影響しない)
  window.__f55 = {
    stats,
    state: () => ({ scene, cam, paper: paper ? paper.ph : null, polys: polys.length, verts: totalV, hung: hung.length,
      roundStart, t: now, nextDish, drops: drops.length, hint: hintT0 !== null, baseInk: baseInk ? baseInk.i : null,
      load: +inkLoad().toFixed(2), mud: +mudSum.toFixed(3), lock: lockDish, mix: brushMix ? brushMix.cols.slice() : null,
      puddles: puddles.length, scattered: scattered.length, skim: skim.mode, carry: !!carry, bubbles: paper ? paper.bubbles.filter(b => !b.gone).length : 0,
      res: paper && paper.res ? paper.res : null, seen: Object.assign({}, seen), balls: boxBalls.length,
      round: Object.assign({}, round, { colors: [...round.colors], pos: round.pos.length }) }),
    log, seals: SEALS,
    geo: () => ({ W: L.W, H: L.H, cx: L.cx, cy: L.cy, R: L.R, fan: L.fan, skim: { x: skim.x, y: skim.y, ang: skim.ang, len: skim.len }, box: L.box,
      stack: L.stack, dishes: L.dishes.map(d => [d.x, d.y]), puddles: puddles.map(q => pudXY(q)), scattered: scattered.map(q => { const p = scatterPose(q); return [p.x, p.y]; }),
      hung: hung.map(h => ({ bb: h._bb, pins: h._pins, fall: h.fall ? h.fall.ph : null, open: h.open.slice(), seal: h.seal, grade: h.grade, th: h.th })),
      paper: paper ? { ox: paper.ox, oy: paper.oy, rot: paper.rot, bubbles: paper.bubbles.filter(b => !b.gone).map(b => { const c = Math.cos(paper.rot), s = Math.sin(paper.rot); return [L.cx + (paper.ox + b.x * c - b.y * s) * L.R, L.cy + (paper.oy + b.x * s + b.y * c) * L.R]; }) } : null }),
    // 確認用: 紙をちょうどの位置・角度に置く (ドラッグで置くのと同じ処理)
    place: (ox, oy, rot, speed) => { if (scene === 'tub' && !paper) startPaper(false, { ox, oy, rot, speed: speed || 0 }); },
    seeAll: (but) => { for (const id of SEALS) if (id !== but) seen[id] = seen[id] || 1; },
    sheetURL: i => hung[i] && hung[i].sheet.c.toDataURL('image/png'),
    prof,
    sampleMs: () => sampleMs,
    resetStats: () => { for (const k in prof) prof[k] = 0; stats.by = {}; stats.hist.length = 0; stats.avg = 0; stats.max = 0; stats.drawn = 0; },
  };
})();
