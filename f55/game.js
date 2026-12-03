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

    // 物干し (壁) のスロット
    const cols = L.land ? 3 : 2, rows = L.land ? 2 : 3;
    const mx = W * 0.05, cellW = (W - 2 * mx) / cols;
    const topY = H * (L.land ? 0.085 : 0.07), rowH = (H * 0.93 - topY) / rows;
    let sw = cellW * 0.82, sh = sw * L.ph / L.pw;
    if (sh > rowH * 0.74) { sh = rowH * 0.74; sw = sh * L.pw / L.ph; }
    L.sw = sw; L.sh = sh; L.ropes = []; L.slots = [];
    for (let r = 0; r < rows; r++) {
      L.ropes.push({ y0: topY + r * rowH, sag: H * 0.014 });
      for (let c = 0; c < cols; c++) { const x = mx + cellW * (c + 0.5); L.slots.push({ x, y: ropeY(r, x), row: r }); }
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
    return { i: paint.i, rgb: c, css: rgb(c), edge: paint.edge };
  }
  function hasInk() { return polys.length > 0 || baseInk !== null; }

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
        g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,0.86)';
        const x0 = -L.pw / 2 - 0.012;
        g.fillRect(x0, -L.ph / 2 - 0.012, clearX - x0, L.ph + 0.024);
        g.globalCompositeOperation = 'source-over'; g.setTransform(1, 0, 0, 1, 0, 0);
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
    if (clearX !== null) {
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,0.86)';
      const x0 = -L.pw / 2 - 0.012;
      g.fillRect(x0, -L.ph / 2 - 0.012, clearX - x0, L.ph + 0.024);
      g.globalCompositeOperation = 'source-over';
    }
    g.restore();
  }

  // 紙に写し取る (水面を上から見た模様の鏡像になる)
  function makeSheet(src, base) {
    const w = SW, h = SH;
    const c = mk(w, h), g = c.getContext('2d');
    const dp = decklePath(w, h, false);
    g.save(); g.clip(dp);
    g.drawImage(washi, 0, 0, w, h);
    const k = w / L.pw;
    g.setTransform(-k, 0, 0, k, w / 2, h / 2);
    g.globalAlpha = 0.9;
    if (base) { g.fillStyle = base.css; g.fillRect(-2, -2, 4, 4); }
    for (const p of src) { tracePoly(g, p); g.fillStyle = p.paint.css; g.fill(); }
    g.globalAlpha = 0.3; g.lineWidth = 1 / k; g.lineJoin = 'round';
    for (const p of src) { tracePoly(g, p); g.strokeStyle = p.paint.edge; g.stroke(); }
    g.setTransform(1, 0, 0, 1, 0, 0);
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
    // 裏面 (薄く透けた模様)
    const bk = mk(w, h), b = bk.getContext('2d');
    b.save(); b.clip(decklePath(w, h, true));
    b.drawImage(washi, 0, 0, w, h);
    b.globalCompositeOperation = 'multiply'; b.globalAlpha = 0.28;
    b.translate(w, 0); b.scale(-1, 1); b.drawImage(c, 0, 0, w, h);
    b.restore();
    return { c, back: bk };
  }

  // ---------------------------------------------------------------- game state
  const drops = [], glides = [], ripples = [], brushes = [], drips = [], dishFx = [], leaving = [];
  const hung = [];
  const ptrs = new Map();
  let nextDish = 0;
  let scene = 'tub', cam = 0, camFrom = 0, camTo = 0, camT0 = 0, camDur = 1.6;
  let paper = null;
  let roundStart = null, roundDrops = 0, lastInput = 0, demoCount = 0, lastDemo = -99, sceneShownAt = 0;
  let hintT0 = null, nudgeT = -9, wallReadyAt = 0, wallAutoAt = 0;
  let now = 0, lastT = 0, lastDraw = 0, lastActive = 0, strokeSpeed = 0;

  const PT = { fly: 1.0, lay: 1.4, soak: 0.9, wait: 1.5, peel: 1.5, rise: 0.8, flip: 0.9, show: 1.8, carry: 1.9 };
  const NEXT = { fly: 'lay', lay: 'soak', soak: 'wait', wait: 'peel', peel: 'rise', rise: 'flip', flip: 'show', show: 'carry', carry: null };
  const AUTO_PAPER = 46;   // 最初に水面に触れてからこの秒数で紙が自動で来る (転機を60秒以内に)

  function addRipple(x, y, rMax, life, a) { ripples.push({ x, y, rMax, life, a, t0: now }); if (ripples.length > 60) ripples.shift(); }

  function addDrop(nx, ny, paint, held) {
    const r = Math.hypot(nx, ny);
    if (r > 0.9) { nx *= 0.9 / r; ny *= 0.9 / r; }
    const r0 = 0.018;
    inflate(nx, ny, r0 * r0);
    polys.push(circlePoly(nx, ny, r0, 40, tint(paint, Math.random() * 0.12)));
    const sz = 0.115 + Math.random() * 0.035;
    const d = { x: nx, y: ny, area: r0 * r0, target: sz * sz, held, t0: now, lastRip: now };
    drops.push(d);
    addRipple(nx, ny, sz * 2.4, 1.2, 0.9);
    addRipple(nx, ny, sz * 1.5, 0.8, 0.5);
    sPlip(0.85 + Math.random() * 0.35);
    roundDrops++;
    return d;
  }
  function brushDrop(nx, ny, held) {
    const i = nextDish;
    const d = addDrop(nx, ny, PAINTS[i], held);
    brushes.push({ dish: i, x: d.x, y: d.y, t0: now, ph: 'down', drop: d, tb: 0 });
    nextDish = (nextDish + 1) % PAINTS.length;
    return d;
  }
  function finishDrops() {
    for (const d of drops) if (d.target > d.area) inflate(d.x, d.y, d.target - d.area);
    drops.length = 0;
    refineAll(); cull();
  }

  function resetRound() {
    polys = []; baseInk = null; drops.length = 0; glides.length = 0; clearX = null; inkFrozen = false;
    markAll(); geomDirty = false; totalV = 0;
    roundStart = null; roundDrops = 0; demoCount = 0; hintT0 = null;
  }

  // ---------------------------------------------------------------- input
  const toN = (x, y) => [(x - L.cx) / L.R, (y - L.cy) / L.R];
  function hitDish(x, y) {
    let best = -1, bd = 1e9;
    L.dishes.forEach((d, i) => { const q = Math.hypot(x - d.x, y - d.y); if (q < d.r * 1.55 && q < bd) { bd = q; best = i; } });
    return best;
  }
  function hitStack(x, y) {
    const s = L.stack, w = L.pw * L.R, h = L.ph * L.R;
    const dx = x - s.x, dy = y - s.y, c = Math.cos(-s.rot), sn = Math.sin(-s.rot);
    const lx = dx * c - dy * sn, ly = dx * sn + dy * c;
    return Math.abs(lx) < w / 2 + 24 && Math.abs(ly) < h / 2 + 24;
  }
  function selectDish(i) {
    nextDish = i;
    dishFx.push({ i, t0: now });
    sTock();
  }

  function onDown(e) {
    e.preventDefault();
    audioUnlock();
    lastInput = now; lastActive = now;
    const x = e.clientX, y = e.clientY;
    if (scene === 'wall') { if (now > wallReadyAt) goTub(); return; }
    if (scene !== 'tub') return;
    if (paper) { if (paper.ph === 'soak' || paper.ph === 'wait') paper.liftReq = true; return; }
    const di = hitDish(x, y);
    if (di >= 0) { selectDish(di); return; }
    const [nx, ny] = toN(x, y);
    if (nx * nx + ny * ny < 1.12 * 1.12) {
      try { cvs.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
      ptrs.set(e.pointerId, { mode: 'pending', t0: now, sx: x, sy: y, x: nx, y: ny, lx: nx, ly: ny, vx: 0, vy: 0, lt: now, acc: 0, drop: null });
      if (roundStart === null) roundStart = now;
      return;
    }
    if (hitStack(x, y)) {
      if (hasInk()) startPaper(false); else { nudgeT = now; sRustle(0.5); }
    }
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
    let [nx, ny] = toN(x, y);
    const dist = Math.hypot(x - p.sx, y - p.sy);
    if (p.mode === 'pending' && dist > 14) p.mode = 'stroke';
    else if (p.mode === 'drop' && dist > 34) { p.mode = 'stroke'; if (p.drop) p.drop.held = false; }
    const r = Math.hypot(nx, ny);
    if (r > 0.995) { nx *= 0.995 / r; ny *= 0.995 / r; }
    const t = (ts > 0 ? ts : performance.now()) / 1000;
    if (p.mode === 'stroke') {
      dragPath(p.lx, p.ly, nx, ny, 0.8);
      const dt = Math.max(0.006, t - p.lt), seg = Math.hypot(nx - p.lx, ny - p.ly);
      p.vx = lerp(p.vx, (nx - p.lx) / dt, 0.35); p.vy = lerp(p.vy, (ny - p.ly) / dt, 0.35);
      p.acc += seg;
      if (p.acc > 0.055) { p.acc = 0; addRipple(nx, ny, 0.075, 0.6, 0.45); }
      strokeSpeed = Math.max(strokeSpeed, seg / dt);
    }
    p.lx = nx; p.ly = ny; p.lt = t;
    if (p.mode === 'pending') { p.x = nx; p.y = ny; }
  }
  function onUp(e) {
    audioUnlock(); // iOS は指を離した時に音が解禁されることがある
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    ptrs.delete(e.pointerId);
    lastInput = now;
    if (p.mode === 'pending') brushDrop(p.x, p.y, false);
    else if (p.mode === 'drop') { if (p.drop) p.drop.held = false; }
    else if (p.mode === 'stroke') {
      const sp = Math.hypot(p.vx, p.vy);
      if (sp > 0.08 && performance.now() / 1000 - p.lt < 0.1) {
        const k = Math.min(1, 1.4 / sp) * 0.6;
        glides.push({ x: p.lx, y: p.ly, vx: p.vx * k, vy: p.vy * k });
      }
    }
  }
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

  // ---------------------------------------------------------------- paper sequence
  function startPaper(auto) {
    if (paper || scene !== 'tub') return;
    for (const p of ptrs.values()) if (p.drop) p.drop.held = false;
    ptrs.clear(); glides.length = 0;
    paper = { ph: 'fly', t0: now, auto, sheet: null, slot: 0, liftReq: false, nextDrip: 0 };
    hintT0 = null;
    sRustle(0.9);
  }
  function enterPhase(ph) {
    const P = paper;
    P.ph = ph; P.t0 = now;
    if (ph === 'lay') {
      finishDrops();
      sSwish(1.2);
    } else if (ph === 'soak') {
      // 紙が水面で静止している間に写し取りを作る (動きの少ない瞬間なので一瞬の負荷が目立たない)
      P.sheet = makeSheet(polys, baseInk);
    } else if (ph === 'peel') {
      clearX = -L.pw / 2; freezeInk(); markAll();
      sPeel();
    } else if (ph === 'carry') {
      if (hung.length >= L.slots.length) { const old = hung.shift(); leaving.push({ h: old, t0: now }); }
      P.slot = hung.length;
      scene = 'toWall'; setCam(1, PT.carry);
      sRustle(0.6);
    }
  }
  function updatePaper(dt) {
    const P = paper;
    if (!P) return;
    const e = now - P.t0;
    if (P.ph === 'peel') { clearX = -L.pw / 2 + L.pw * sm(e / PT.peel); markAll(); }
    if ((P.ph === 'rise' || P.ph === 'flip' || P.ph === 'show') && now > P.nextDrip) {
      // 持ち上げた紙からしずくが落ちて水面に輪ができる
      P.nextDrip = now + 0.18 + Math.random() * 0.4;
      const hp = P.ph === 'rise' ? { X: L.cx, Y: L.cy, w: L.pw * L.R } : heldPose();
      const hh = hp.w * L.ph / L.pw;
      const sx = hp.X + (Math.random() - 0.5) * hp.w * 0.9, sy = hp.Y + hh / 2 * (0.6 + Math.random() * 0.4);
      const [nx, ny] = toN(sx, sy);
      if (nx * nx + ny * ny < 0.9) { addRipple(nx, ny, 0.06 + Math.random() * 0.05, 0.9, 0.7); if (Math.random() < 0.5) sPlip(1.7 + Math.random() * 0.5, 0.25); }
    }
    let done = e >= PT[P.ph];
    if (P.ph === 'wait') done = P.liftReq || e >= PT.wait;
    if (P.ph === 'soak' && P.liftReq && e >= PT.soak) { enterPhase('peel'); return; }
    if (!done) return;
    if (P.ph === 'carry') {
      const sl = L.slots[P.slot];
      hung.push({ sheet: P.sheet, x: sl.x, y: sl.y, t: now, wet0: 1, ph: Math.random() * TAU, pinT: now, nextDrip: now + 1.2, a: 1 });
      P.sheet.back = null;
      paper = null; scene = 'wall';
      resetRound();
      wallReadyAt = now + 1.0; wallAutoAt = now + 16;
      sClick(0.02); sClick(0.2);
      return;
    }
    enterPhase(NEXT[P.ph]);
  }
  function setCam(to, dur) { camFrom = cam; camTo = to; camT0 = now; camDur = dur; }
  function goTub() {
    if (scene !== 'wall') return;
    scene = 'toTub'; setCam(0, 1.5);
    resetRound();
    sceneShownAt = now + 1.5;
  }

  // 紙の姿勢 (側面から見た曲がり) を計算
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
    const P = paper, e = now - P.t0;
    switch (P.ph) {
      case 'fly': {
        const k = eIO(e / PT.fly), s = L.stack;
        return { ox: lerp((s.x - L.cx) / L.R, 0, k), oy: lerp((s.y - L.cy) / L.R, 0, k), rot: lerp(s.rot, 0, k),
          z0: Math.sin(Math.PI * k) * 0.42 * (1 - k * 0.3), th: 0.9 * sm((k - 0.3) / 0.7) + 1e-4, s: 0, mode: 'lay' };
      }
      case 'lay': { const s = eIO(e / PT.lay); return { ox: 0, oy: 0, rot: 0, z0: 0, th: 0.9 * (1 - s) + 0.05, s, mode: 'lay' }; }
      case 'soak': return { ox: 0, oy: 0, rot: 0, z0: 0, th: 0.05, s: 1, mode: 'lay' };
      case 'wait': {
        const q = Math.max(0, Math.sin((e - 0.3) * 4.2)) * (e > 0.3 ? 1 : 0);
        return { ox: 0, oy: 0, rot: 0, z0: 0, th: 0.5, s: 0.035 * q + 0.001, mode: 'peel' };
      }
      case 'peel': { const s = sm(e / PT.peel); return { ox: 0, oy: 0, rot: 0, z0: 0, th: 0.35 + 1.0 * s, s: Math.max(0.002, s), mode: 'peel' }; }
      case 'rise': { const k = eIO(e / PT.rise); return { ox: 0, oy: 0, rot: 0, z0: 0.45 * k, th: 1.35 * (1 - k) + 1e-4, s: 1, mode: 'peel' }; }
    }
    return null;
  }
  function heldPose() {
    const P = paper, e = now - P.t0;
    const w0 = L.pw * L.R * (1 + 0.45 * 0.45);
    const showW = Math.min(L.W * 0.66, L.H * 0.68 * L.pw / L.ph);
    const sx = L.W / 2, sy = L.H * 0.48;
    if (P.ph === 'flip') { const k = eIO(e / PT.flip); return { X: lerp(L.cx, sx, k), Y: lerp(L.cy, sy, k), w: lerp(w0, showW, k), flip: k, tilt: Math.sin(k * Math.PI) * 0.04, lift: 1 }; }
    if (P.ph === 'show') return { X: sx, Y: sy + Math.sin(e * 2.2) * 2, w: showW, flip: 1, tilt: Math.sin(e * 1.6) * 0.008, lift: 1 };
    const k = eIO(e / PT.carry), sl = L.slots[P.slot];
    return { X: lerp(sx, sl.x, k), Y: lerp(sy, sl.y - L.sh * 0.03 + L.sh / 2, k), w: lerp(showW, L.sw, k), flip: 1, tilt: Math.sin(k * Math.PI) * -0.05, lift: lerp(1, 0.3, k) };
  }

  // ---------------------------------------------------------------- update
  function update(dt) {
    // 押しっぱなしで動かない指 → 筆が水面に触れて絵の具が広がる
    for (const p of ptrs.values()) if (p.mode === 'pending' && now - p.t0 >= 0.11) { p.drop = brushDrop(p.x, p.y, true); p.mode = 'drop'; }
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      if (d.held && now - d.t0 > 0.22) d.target = Math.min(d.target + 0.03 * dt, 0.3 * 0.3);
      const na = d.area + (d.target - d.area) * (1 - Math.exp(-dt * 8));
      const dA = na - d.area;
      if (dA > 1e-9) { inflate(d.x, d.y, dA); d.area = na; }
      if (d.held && now - d.lastRip > 0.5) { d.lastRip = now; addRipple(d.x, d.y, Math.sqrt(d.area) * 1.6, 0.9, 0.35); }
      if (!d.held && d.target - d.area < 2e-5) { inflate(d.x, d.y, d.target - d.area); drops.splice(i, 1); cullReq = true; }
    }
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

    // 筆
    for (let i = brushes.length - 1; i >= 0; i--) {
      const b = brushes[i], age = now - b.t0;
      if (b.ph === 'down' && age > 0.09) b.ph = 'touch';
      if (b.ph === 'touch' && age > 0.28 && !(b.drop && b.drop.held && drops.includes(b.drop))) { b.ph = 'back'; b.tb = now; }
      if (b.ph === 'back' && now - b.tb > 0.34) { brushes.splice(i, 1); dishFx.push({ i: b.dish, t0: now }); }
    }
    for (let i = ripples.length - 1; i >= 0; i--) if (now - ripples[i].t0 > ripples[i].life) ripples.splice(i, 1);
    for (let i = dishFx.length - 1; i >= 0; i--) if (now - dishFx[i].t0 > 0.6) dishFx.splice(i, 1);

    // カメラ
    if (cam !== camTo) {
      const k = eIO((now - camT0) / camDur);
      cam = lerp(camFrom, camTo, k);
      if (k >= 1) { cam = camTo; if (scene === 'toTub') scene = 'tub'; }
    }
    updatePaper(dt);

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
        // 指が離れている時に紙が来る (触り続けていても 49 秒で来る → 60 秒以内に写し取りまで)
        if (hasInk() && !NOAUTO && ((t > AUTO_PAPER && ptrs.size === 0) || t > AUTO_PAPER + 3)) startPaper(true);
      }
    }
    if (scene === 'wall' && now > wallAutoAt) goTub();

    // 干している紙
    for (let i = 0; i < hung.length; i++) {
      const h = hung[i], sl = L.slots[Math.min(i, L.slots.length - 1)];
      const f = 1 - Math.exp(-dt * 4);
      h.x += (sl.x - h.x) * f; h.y += (sl.y - h.y) * f;
      const wet = wetOf(h);
      if (wet > 0.22 && now > h.nextDrip) {
        h.nextDrip = now + 0.6 + Math.random() * 1.8 / wet;
        drips.push({ x: h.x + (Math.random() - 0.5) * L.sw * 0.8 + swayOf(h), y: h.y - L.sh * 0.03 + L.sh - 1, r: (2.2 + Math.random() * 1.6) * L.sw / 300, t0: now, ph: 'grow', vy: 0 });
      }
    }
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
    for (let i = 0; i < PAINTS.length; i++) {
      if (out.has(i)) continue;
      const rp = restPose(i);
      const lift = i === nextDish && !paper ? 0.45 + 0.12 * Math.sin(now * 3.2) : 0;
      drawBrush(rp.x, rp.y, rp.ang, lift, PAINTS[i], 1);
    }
    for (const b of brushes) {
      const rp = restPose(b.dish), d = L.dishes[b.dish];
      const X = L.cx + b.x * L.R, Y = L.cy + b.y * L.R;
      const touchAng = Math.atan2(d.y - Y, d.x - X);
      if (b.ph === 'down') { const k = (now - b.t0) / 0.09; drawBrush(X, Y, touchAng, 0.6 * (1 - k), PAINTS[b.dish], clamp(k * 1.5, 0, 1)); }
      else if (b.ph === 'touch') drawBrush(X, Y, touchAng, 0, PAINTS[b.dish], 1);
      else {
        const k = eIO((now - b.tb) / 0.34);
        let da = rp.ang - touchAng; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
        drawBrush(lerp(X, rp.x, k), lerp(Y, rp.y, k), touchAng + da * k, Math.sin(k * Math.PI) * 0.7, PAINTS[b.dish], 1);
      }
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
    if (hasInk()) { ctx.globalAlpha = 0.93; ctx.drawImage(inkC, cx - EXT * R, cy - EXT * R, 2 * EXT * R, 2 * EXT * R); ctx.globalAlpha = 1; }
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
    if (paper) return;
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

  function drawPaperPose(pose, soak, sheet) {
    const R = L.R, ph = L.ph, hh = ph / 2, pw = L.pw;
    const prof = paperProfile(pose), pts = prof.pts;
    const ox = L.cx + pose.ox * R, oy = L.cy + pose.oy * R, cr = Math.cos(pose.rot), sr = Math.sin(pose.rot);
    const P = (x, y, z) => { const k = 1 + 0.45 * z, lx = x * R * k, ly = y * R * k; return [ox + lx * cr - ly * sr, oy + lx * sr + ly * cr]; };
    const S = (x, y, z) => { const lx = x * R, ly = y * R; return [ox + lx * cr - ly * sr + 0.3 * z * R, oy + lx * sr + ly * cr + 0.42 * z * R]; };
    // 影
    if (prof.elevated) {
      // 予めぼかした影の板を、持ち上がった部分の影の範囲に引き伸ばして置く (毎フレームのぼかしを避ける)
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, zm = 0;
      for (const p of pts) {
        for (const yy of [-hh, hh]) { const q = S(p.x, yy, p.z); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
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
      ctx.save(); ctx.translate(ox, oy); ctx.rotate(pose.rot);
      ctx.beginPath(); ctx.rect(a * R, -hh * R, (b - a) * R, ph * R); ctx.clip();
      ctx.globalAlpha = 0.9; ctx.drawImage(washi, -pw / 2 * R, -hh * R, pw * R, ph * R);
      ctx.globalAlpha = 1; ctx.fillStyle = 'rgba(70,80,80,0.08)'; ctx.fillRect(a * R, -hh * R, (b - a) * R, ph * R);
      if (hasInk() && soak > 0) {
        // 水面の模様が紙に染み込んで見えてくる
        ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = soak;
        ctx.drawImage(inkC, L.cx - ox - EXT * R, L.cy - oy - EXT * R, 2 * EXT * R, 2 * EXT * R);
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      }
      // 濡れた和紙の繊維と、しっとりした艶
      ctx.globalAlpha = 0.55; ctx.drawImage(fibers, -pw / 2 * R, -hh * R, pw * R, ph * R); ctx.globalAlpha = 1;
      const sg = ctx.createLinearGradient(-pw / 2 * R, -hh * R, pw / 2 * R, hh * R);
      sg.addColorStop(0, 'rgba(255,255,255,0.16)'); sg.addColorStop(0.45, 'rgba(255,255,255,0.02)'); sg.addColorStop(1, 'rgba(0,0,0,0.06)');
      ctx.fillStyle = sg; ctx.fillRect(a * R, -hh * R, (b - a) * R, ph * R);
      ctx.restore();
      ctx.save(); ctx.translate(ox, oy); ctx.rotate(pose.rot);
      ctx.strokeStyle = 'rgba(255,255,250,0.55)'; ctx.lineWidth = 1.5;
      ctx.strokeRect(a * R + 0.75, -hh * R + 0.75, (b - a) * R - 1.5, ph * R - 1.5);
      ctx.strokeStyle = 'rgba(20,20,15,0.35)'; ctx.lineWidth = 1; ctx.strokeRect(a * R - 0.5, -hh * R - 0.5, (b - a) * R + 1, ph * R + 1);
      ctx.restore();
    }
    if (!prof.elevated) return;
    // 持ち上がっている部分
    const top = pts.map(p => P(p.x, -hh, p.z)), bot = pts.map(p => P(p.x, hh, p.z));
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
    const cxs = pts.map(p => P(p.x, 0, p.z)[0]), X0 = cxs[0], XN = cxs[cxs.length - 1];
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
  }
  function drawPaperTub() {
    const P = paper;
    if (!P || !(P.ph in { fly: 1, lay: 1, soak: 1, wait: 1, peel: 1, rise: 1 })) return;
    const pose = tubPose(), e = now - P.t0;
    let soak = 0.4;
    if (P.ph === 'soak') soak = lerp(0.4, 0.75, sm(e / PT.soak));
    else if (P.ph === 'wait' || P.ph === 'peel') soak = 0.75;
    drawPaperPose(pose, soak, P.sheet);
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
  function drawHeldPaper() {
    const P = paper;
    if (!P || !P.sheet || !(P.ph === 'flip' || P.ph === 'show' || P.ph === 'carry')) return;
    const hp = heldPose(), w = hp.w, h = w * L.ph / L.pw;
    const fx = Math.cos(hp.flip * Math.PI), ax = Math.max(0.002, Math.abs(fx));
    const sc = w / L.sw, b = shadowSprite.b * sc;
    ctx.save(); ctx.translate(hp.X, hp.Y); ctx.rotate(hp.tilt);
    ctx.globalAlpha = 0.6;
    ctx.drawImage(shadowSprite.c, -w / 2 * ax - b + w * 0.08 * hp.lift, -h / 2 - b + w * 0.11 * hp.lift, w * ax + 2 * b, h + 2 * b);
    ctx.globalAlpha = 1;
    ctx.scale(ax, 1);
    if (fx > 0 && P.sheet.back) ctx.drawImage(P.sheet.back, -w / 2, -h / 2, w, h);
    else drawFront(P.sheet, w, h, 1, -w / 2, -h / 2);
    ctx.restore();
  }

  function drawPin(x, y, k, alpha) {
    if (k <= 0) return;
    const len = Math.max(26, L.sh * 0.2), wd = Math.max(8, L.sw * 0.045);
    const top = y - len * 0.42 - (1 - k) * len * 0.7;
    ctx.save(); ctx.globalAlpha = alpha * Math.min(1, k * 2);
    ctx.fillStyle = 'rgba(40,25,10,0.22)'; rrect(ctx, x - wd / 2 + 3, top + 4, wd, len, wd * 0.3); ctx.fill();
    const gr = ctx.createLinearGradient(x - wd / 2, 0, x + wd / 2, 0);
    gr.addColorStop(0, '#b98a53'); gr.addColorStop(0.45, '#ead0a0'); gr.addColorStop(1, '#a87a45');
    ctx.fillStyle = gr; rrect(ctx, x - wd / 2, top, wd, len, wd * 0.3); ctx.fill();
    ctx.strokeStyle = 'rgba(90,55,25,0.6)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, top + len * 0.52); ctx.lineTo(x, top + len); ctx.stroke();
    ctx.fillStyle = '#8a8e93'; ctx.fillRect(x - wd * 0.58, top + len * 0.34, wd * 1.16, len * 0.1);
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(x - wd * 0.58, top + len * 0.34, wd * 1.16, len * 0.025);
    ctx.restore();
  }
  function drawHung(h, alpha) {
    const w = L.sw, hh = L.sh, wet = wetOf(h), top = h.y - hh * 0.03;
    const sk = swayOf(h) / hh, b = shadowSprite.b;
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(h.x, top);
    ctx.save(); ctx.transform(1, 0, sk * 0.7, 1, 0, 0); ctx.globalAlpha = alpha * 0.85;
    ctx.drawImage(shadowSprite.c, -w / 2 - b + w * 0.03, -b + hh * 0.045, w + 2 * b, hh + 2 * b);
    ctx.restore();
    ctx.transform(1, 0, sk, 1, 0, 0);
    drawFront(h.sheet, w, hh, wet, -w / 2, 0);
    // 乾くにつれて和紙がわずかに波打つ (縦の明暗のうねり)
    const dry = 1 - wet;
    if (dry > 0.05) {
      const cg = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
      for (let i = 0; i <= 6; i++) cg.addColorStop(i / 6, i % 2 ? `rgba(255,255,255,${0.07 * dry})` : `rgba(60,40,20,${0.05 * dry})`);
      ctx.fillStyle = cg; ctx.fillRect(-w / 2 + w * 0.01, hh * 0.01, w * 0.98, hh * 0.98);
    }
    ctx.restore();
    const k1 = eOut((now - h.pinT) / 0.3), k2 = eOut((now - h.pinT - 0.18) / 0.3);
    drawPin(h.x - w * 0.34, top + 2, k1, alpha); drawPin(h.x + w * 0.34, top + 2, k2, alpha);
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
    ctx.drawImage(bgTub, 0, 0, L.W, L.H);
    drawDishFx();
    drawStackTop();
    drawWater();
    drawBrushes();
    drawPaperTub();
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
    for (const l of leaving) drawHung(l.h, 1 - (now - l.t0) / 0.8);
    for (const h of hung) drawHung(h, 1);
    drawDrips();
  }
  function draw() {
    ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    // 画面の移動量はデバイスピクセルに揃える (背景の再サンプリングを避ける)
    const off = Math.round(cam * L.H * L.dpr) / L.dpr;
    if (cam < 0.999) { ctx.save(); ctx.translate(0, off); drawTubScene(); ctx.restore(); }
    if (cam > 0.001) { ctx.save(); ctx.translate(0, off - L.H); drawWallScene(); ctx.restore(); }
    drawHeldPaper();
    if (DEBUG) drawDebug();
  }
  function drawDebug() {
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(4, 4, 250, 58);
    ctx.fillStyle = '#fff'; ctx.font = '12px monospace';
    ctx.fillText(`fps ${stats.fps.toFixed(0)}  ms ${stats.avg.toFixed(2)} max ${stats.max.toFixed(1)}`, 10, 20);
    ctx.fillText(`polys ${polys.length} verts ${totalV}`, 10, 36);
    ctx.fillText(`scene ${scene} paper ${paper ? paper.ph : '-'} t ${roundStart === null ? '-' : (now - roundStart).toFixed(1)}`, 10, 52);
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
      hung.splice(i, 0, { sheet: sh, x: sl.x, y: sl.y, t: -1000, wet0: 0, ph: Math.random() * TAU, pinT: -10, nextDrip: Infinity, a: 1 });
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
  setTimeout(() => { const t0 = performance.now(); makeSamples(); sampleMs = performance.now() - t0; }, 60);

  // テスト・確認用 (遊びには影響しない)
  window.__f55 = {
    stats,
    state: () => ({ scene, cam, paper: paper ? paper.ph : null, polys: polys.length, verts: totalV, hung: hung.length,
      roundStart, t: now, nextDish, drops: drops.length, hint: hintT0 !== null, baseInk: baseInk ? baseInk.i : null }),
    sheetURL: i => hung[i] && hung[i].sheet.c.toDataURL('image/png'),
    prof,
    sampleMs: () => sampleMs,
    resetStats: () => { for (const k in prof) prof[k] = 0; stats.by = {}; stats.hist.length = 0; stats.avg = 0; stats.max = 0; stats.drawn = 0; },
  };
})();
