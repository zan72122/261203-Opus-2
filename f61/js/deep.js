'use strict';
// f61 — deeper: inside the chloroplast (stage F) and the endless world of patterns (stage G)
(function () {
  const N = window.F61;
  const TAU = N.TAU, smooth = N.smooth, clamp = N.clamp, hash = N.hash;
  const DP = (N.deep = {});
  const PITCH = 0.024, DISC_H = 0.017, MEM = 0.0042; // µm (thylakoid stack geometry)
  const MEMC = '#86f7b4', LUMC = '#1f8f62', STROMA = '#06231a';
  const A = {};
  let grana = null, lam = null, globs = null, ribo = null, starch = null;

  function rrect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
    ctx.lineTo(x + w, y + h - r);
    ctx.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    ctx.lineTo(x + r, y + h);
    ctx.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    ctx.lineTo(x, y + r);
    ctx.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    ctx.closePath();
  }
  function stack(ctx, gr) {
    const n = gr.n, w = gr.w;
    ctx.beginPath();
    for (let i = 0; i < n; i++) { const y = (i - (n - 1) / 2) * PITCH; rrect(ctx, -w / 2, y - DISC_H / 2, w, DISC_H, DISC_H / 2); }
    ctx.fillStyle = MEMC; ctx.fill();
    ctx.beginPath();
    for (let i = 0; i < n; i++) { const y = (i - (n - 1) / 2) * PITCH; rrect(ctx, -w / 2 + MEM, y - DISC_H / 2 + MEM, w - 2 * MEM, DISC_H - 2 * MEM, (DISC_H - 2 * MEM) / 2); }
    ctx.fillStyle = LUMC; ctx.fill();
  }

  DP.init = function () {
    const k = N.cells.tchl;
    const rnd = N.mulberry(777);
    grana = N.cells.GRANA.map((q, i) => ({ x: q[0] * k.l / 2, y: q[1] * k.w / 2, n: i === 0 ? 11 : 5 + Math.floor(hash(i, 0, 701) * 9), w: i === 0 ? 0.44 : 0.36 + 0.14 * hash(i, 0, 702), i }));
    // stroma lamellae joining neighbouring stacks
    lam = new Path2D();
    for (const e of N.cells.GEDGES) {
      const a = grana[e[0]], b = grana[e[1]];
      const dir = Math.sign(b.x - a.x) || 1;
      for (const o of [-1, 1]) {
        const ya = a.y + o * PITCH * (1 + Math.floor(hash(e[0], e[1], 703 + o) * 2)), yb = b.y + o * PITCH * (1 + Math.floor(hash(e[0], e[1], 705 + o) * 2));
        const xa = a.x + dir * a.w / 2, xb = b.x - dir * b.w / 2;
        lam.moveTo(xa, ya);
        lam.bezierCurveTo(xa + dir * 0.12, ya, xb - dir * 0.12, yb, xb, yb);
      }
    }
    const inside = (x, y, m) => (x * x) / Math.pow(k.l / 2 - m, 2) + (y * y) / Math.pow(k.w / 2 - m, 2) < 1;
    const clear = (x, y, r) => grana.every((g) => Math.abs(x - g.x) > g.w / 2 + r || Math.abs(y - g.y) > (g.n * PITCH) / 2 + r);
    globs = [];
    for (let t = 0; globs.length < 16 && t < 2000; t++) {
      const x = (rnd() - 0.5) * k.l, y = (rnd() - 0.5) * k.w, r = 0.03 + 0.035 * rnd();
      if (inside(x, y, 0.15) && clear(x, y, r + 0.03)) globs.push([x, y, r]);
    }
    ribo = [];
    for (let t = 0; ribo.length < 170 && t < 5000; t++) {
      const x = (rnd() - 0.5) * k.l, y = (rnd() - 0.5) * k.w;
      if (inside(x, y, 0.08) && clear(x, y, 0.02)) ribo.push([x, y, 0.009 + 0.006 * rnd(), rnd() * TAU]);
    }
    for (let t = 0; t < 2000; t++) {
      const x = (rnd() - 0.5) * k.l * 0.8, y = (rnd() - 0.5) * k.w * 0.8;
      if (inside(x, y, 0.45) && clear(x, y, 0.4) && Math.hypot(x, y) > 0.8) { starch = [x, y, 0.42, 0.22, rnd() * 0.6 - 0.3]; break; }
    }
    // pre-rendered stacks for distant grana
    A.stacks = {};
    for (let n = 5; n <= 14; n++) {
      const w = 0.5, pxu = 560, cw = Math.ceil(w * pxu * 1.3), ch = Math.ceil((n * PITCH + 0.06) * pxu * 1.3);
      const c = N.mkCanvas(cw, ch), g = c.getContext('2d');
      g.translate(cw / 2, ch / 2); g.scale(pxu, pxu);
      g.shadowColor = 'rgba(120,255,170,0.6)'; g.shadowBlur = 14;
      stack(g, { n, w });
      A.stacks[n] = { c, pxu, w };
    }
    A.dot = N.radialSprite(32, [[0, 'rgba(210,255,230,1)'], [0.35, 'rgba(160,255,200,0.5)'], [1, 'rgba(160,255,200,0)']]);
    A.glob = N.radialSprite(64, [[0, '#fff4c2'], [0.35, '#ffc94a'], [0.7, 'rgba(230,150,30,0.6)'], [1, 'rgba(230,150,30,0)']]);
    makeMotifs();
  };

  // ------------------------------------------------------------ stage F
  // true when the eyepiece field lies wholly inside the chloroplast,
  // so whatever is drawn beneath it cannot be seen
  DP.coversView = function (V, z, P, Rpx) {
    const S = V.k0 * Math.exp(z), k = N.cells.tchl;
    const ax = k.l / 2, ay = k.w / 2, r = (Rpx + 6) / S;
    const dx = P[0] - k.x, dy = P[1] - k.y, c = Math.cos(-k.a), s = Math.sin(-k.a);
    const u = Math.abs(c * dx - s * dy) + r, v = Math.abs(s * dx + c * dy) + r;
    return (u * u) / (ax * ax) + (v * v) / (ay * ay) <= 1;
  };
  DP.drawF = function (ctx, V, z, P, t) {
    const S = V.k0 * Math.exp(z);
    const k = N.cells.tchl;
    const ax = k.l / 2, ay = k.w / 2;
    const vr = Math.hypot(V.W, V.H) / 2 / S; // visible radius (µm)
    ctx.save();
    ctx.setTransform(V.rs * S, 0, 0, V.rs * S, V.rs * (V.cx - P[0] * S), V.rs * (V.cy - P[1] * S));
    ctx.translate(k.x, k.y);
    ctx.rotate(k.a);
    // envelope glow
    ctx.strokeStyle = 'rgba(140,255,190,0.12)'; ctx.lineWidth = 0.08;
    ctx.beginPath(); ctx.ellipse(0, 0, ax, ay, 0, 0, TAU); ctx.stroke();
    ctx.save();
    ctx.beginPath(); ctx.ellipse(0, 0, ax, ay, 0, 0, TAU); ctx.clip();
    const g = ctx.createRadialGradient(-ax * 0.2, -ay * 0.3, 0, 0, 0, ax);
    g.addColorStop(0, '#1d6648'); g.addColorStop(0.5, '#0d3a2b'); g.addColorStop(1, STROMA);
    ctx.fillStyle = g;
    ctx.fillRect(-vr, -vr, 2 * vr, 2 * vr);
    // starch grain
    if (starch) {
      ctx.save(); ctx.translate(starch[0], starch[1]); ctx.rotate(starch[4]);
      const sg = ctx.createRadialGradient(-starch[2] * 0.3, -starch[3] * 0.3, 0, 0, 0, starch[2]);
      sg.addColorStop(0, 'rgba(255,255,245,0.85)'); sg.addColorStop(0.7, 'rgba(220,240,230,0.45)'); sg.addColorStop(1, 'rgba(200,230,220,0.15)');
      ctx.fillStyle = sg; ctx.beginPath(); ctx.ellipse(0, 0, starch[2], starch[3], 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
    // ribosomes: tiny glittering specks
    ctx.globalCompositeOperation = 'lighter';
    for (const r of ribo) {
      if (Math.abs(r[0]) > vr + 0.05 || Math.abs(r[1]) > vr + 0.05) continue;
      const s = r[2] * 2.2 * (0.8 + 0.2 * Math.sin(t * 2 + r[3]));
      ctx.globalAlpha = 0.6;
      ctx.drawImage(A.dot, r[0] - s, r[1] - s, 2 * s, 2 * s);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    // lamellae
    ctx.strokeStyle = 'rgba(110,240,165,0.55)';
    ctx.lineWidth = 0.008;
    ctx.stroke(lam);
    // plastoglobuli
    for (const q of globs) ctx.drawImage(A.glob, q[0] - q[2] * 1.4, q[1] - q[2] * 1.4, q[2] * 2.8, q[2] * 2.8);
    // grana
    for (const gr of grana) {
      const hh = (gr.n * PITCH) / 2;
      if (Math.abs(gr.x) - gr.w / 2 > vr || Math.abs(gr.y) - hh > vr) continue;
      if (gr.w * S > 240 || gr.i === 0 && S > 400) {
        ctx.save(); ctx.translate(gr.x, gr.y);
        ctx.fillStyle = 'rgba(120,255,170,0.08)';
        ctx.beginPath(); rrect(ctx, -gr.w / 2 - 0.02, -hh - 0.02, gr.w + 0.04, hh * 2 + 0.04, 0.03); ctx.fill();
        stack(ctx, gr);
        ctx.restore();
      } else {
        const sp = A.stacks[gr.n], sc = gr.w / sp.w;
        const dw = (sp.c.width / sp.pxu) * sc, dh = (sp.c.height / sp.pxu) * (1);
        ctx.drawImage(sp.c, gr.x - dw / 2, gr.y - dh / 2, dw, dh);
      }
    }
    ctx.restore(); // clip
    // double envelope membrane
    ctx.strokeStyle = 'rgba(175,255,205,0.85)';
    ctx.lineWidth = 0.009;
    ctx.beginPath(); ctx.ellipse(0, 0, ax - 0.004, ay - 0.004, 0, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, ax - 0.03, ay - 0.03, 0, 0, TAU); ctx.stroke();
    ctx.restore();
  };

  // ------------------------------------------------------------ stage G: motifs
  // each motif: lattice tile in "units"; lattice point at the tile origin
  const MOT = [];
  function makeMotif(Wu, Hu, units, drawFn, pts, bg) {
    const mips = units.map((u) => {
      const c = N.mkCanvas(Math.round(Wu * u), Math.round(Hu * u)), g = c.getContext('2d');
      g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
      g.scale(c.width / Wu, c.height / Hu);
      drawFn(g, u);
      return { c, unit: c.width / Wu };
    });
    return { Wu, Hu, mips, pts };
  }
  function glowDot(g, x, y, r, col, a) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, N.rgba(col, a)); gr.addColorStop(1, N.rgba(col, 0));
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  function makeMotifs() {
    // M1 — thylakoid membranes with embedded protein complexes (aligned to the last granum)
    MOT[0] = makeMotif(2, 1, [384, 192, 96, 48, 24], (g) => {
      const h = DISC_H / PITCH, m = MEM / PITCH, y0 = 0.5 - h / 2, y1 = 0.5 + h / 2;
      g.fillStyle = MEMC; g.fillRect(-1, y0, 4, h);
      g.fillStyle = LUMC; g.fillRect(-1, y0 + m, 4, h - 2 * m);
      // membrane sheen
      g.fillStyle = 'rgba(230,255,240,0.35)'; g.fillRect(-1, y0 + m * 0.15, 4, m * 0.25); g.fillRect(-1, y1 - m * 0.45, 4, m * 0.2);
      const prot = [[0.35, y0 + m / 2, 0.2, 0.15, [255, 205, 80]], [1.25, y0 + m / 2, 0.13, 0.12, [110, 225, 255]], [0.82, y1 - m / 2, 0.19, 0.14, [255, 190, 70]], [1.7, y1 - m / 2, 0.11, 0.11, [255, 140, 200]]];
      for (const p of prot) for (const dx of [-2, 0, 2]) {
        glowDot(g, p[0] + dx, p[1], p[2] * 2.2, p[4], 0.45);
        const gr = g.createRadialGradient(p[0] + dx - p[2] * 0.3, p[1] - p[3] * 0.3, 0.005, p[0] + dx, p[1], p[2]);
        gr.addColorStop(0, N.rgba(N.mix(p[4], N.WHITE, 0.7))); gr.addColorStop(0.6, N.rgba(p[4])); gr.addColorStop(1, N.rgba(N.mul(p[4], 0.6)));
        g.fillStyle = gr; g.beginPath(); g.ellipse(p[0] + dx, p[1], p[2], p[3], 0, 0, TAU); g.fill();
      }
    }, [[0.35, 0.5 - DISC_H / PITCH / 2 + MEM / PITCH / 2], [0.82, 0.5 + DISC_H / PITCH / 2 - MEM / PITCH / 2], [1.25, 0.5 - DISC_H / PITCH / 2 + MEM / PITCH / 2]], STROMA);
    // M2 — light-harvesting trimers on a hexagonal lattice
    const S3 = Math.sqrt(3);
    const hexPts = [];
    for (let j = -1; j <= 2; j++) for (let i = -1; i <= 2; i++) { hexPts.push([i, j * S3]); hexPts.push([i + 0.5, j * S3 + S3 / 2]); }
    MOT[1] = makeMotif(1, S3, [512, 256, 128, 64, 32], (g) => {
      for (const p of hexPts) glowDot(g, p[0], p[1], 0.55, [40, 160, 255], 0.22);
      for (const p of hexPts) {
        for (let k = 0; k < 3; k++) {
          const a = -Math.PI / 2 + (k * TAU) / 3, x = p[0] + Math.cos(a) * 0.19, y = p[1] + Math.sin(a) * 0.19;
          const gr = g.createRadialGradient(x - 0.06, y - 0.06, 0.01, x, y, 0.19);
          gr.addColorStop(0, '#c8ffd6'); gr.addColorStop(0.45, '#2fd07e'); gr.addColorStop(1, '#0d6d4a');
          g.fillStyle = gr; g.beginPath(); g.arc(x, y, 0.185, 0, TAU); g.fill();
          for (let q = 0; q < 3; q++) {
            const b = a + (q - 1) * 0.9, xx = x + Math.cos(b) * 0.09, yy = y + Math.sin(b) * 0.09;
            glowDot(g, xx, yy, 0.05, [230, 255, 120], 0.95);
          }
        }
        glowDot(g, p[0], p[1], 0.09, [255, 220, 110], 1);
      }
    }, hexPts.filter((p) => p[0] >= 0 && p[0] < 1 && p[1] >= 0 && p[1] < S3), '#050b1c');
    // M3 — chlorophyll molecules (porphyrin rings with magnesium at the heart)
    const sqPts = [];
    for (let j = -1; j <= 3; j++) for (let i = -1; i <= 3; i++) sqPts.push([i, j, ((i + j) % 2 + 2) % 2]);
    MOT[2] = makeMotif(2, 2, [512, 256, 128, 64, 32], (g) => {
      for (const p of sqPts) glowDot(g, p[0], p[1], 0.5, [150, 60, 255], 0.2);
      for (const p of sqPts) {
        g.save(); g.translate(p[0], p[1]); g.rotate(p[2] ? Math.PI / 4 : 0);
        g.strokeStyle = '#4fe3ff'; g.lineWidth = 0.035;
        g.beginPath(); g.arc(0, 0, 0.29, 0, TAU); g.stroke();
        for (let k = 0; k < 4; k++) {
          const a = (k * TAU) / 4, x = Math.cos(a) * 0.27, y = Math.sin(a) * 0.27;
          g.save(); g.translate(x, y); g.rotate(a);
          g.beginPath();
          for (let q = 0; q < 5; q++) { const b = (q * TAU) / 5 + Math.PI; const px = Math.cos(b) * 0.085, py = Math.sin(b) * 0.085; q ? g.lineTo(px, py) : g.moveTo(px, py); }
          g.closePath();
          g.fillStyle = 'rgba(80,220,255,0.35)'; g.fill();
          g.strokeStyle = '#a8f4ff'; g.lineWidth = 0.022; g.stroke();
          g.restore();
          g.strokeStyle = 'rgba(150,170,255,0.9)'; g.lineWidth = 0.02;
          g.beginPath(); g.moveTo(Math.cos(a) * 0.19, Math.sin(a) * 0.19); g.lineTo(Math.cos(a) * 0.07, Math.sin(a) * 0.07); g.stroke();
          glowDot(g, Math.cos(a) * 0.19, Math.sin(a) * 0.19, 0.045, [140, 160, 255], 1);
        }
        glowDot(g, 0, 0, 0.17, [255, 80, 200], 0.55);
        glowDot(g, 0, 0, 0.07, [255, 210, 245], 1);
        g.restore();
      }
    }, sqPts.filter((p) => p[0] >= 0 && p[0] < 2 && p[1] >= 0 && p[1] < 2), '#0a0618');
    // M4 — a honeycomb of atoms
    const hc = [];
    for (let j = -2; j <= 3; j++) for (let i = -2; i <= 3; i++) hc.push([i * S3 + (j % 2 ? S3 / 2 : 0), j * 1.5]);
    MOT[3] = makeMotif(S3, 3, [384, 192, 96, 48, 24], (g) => {
      for (const p of hc) {
        glowDot(g, p[0], p[1], 0.9, [255, 170, 60], 0.13);
      }
      g.strokeStyle = '#ffcf6e'; g.lineWidth = 0.07; g.lineJoin = 'round';
      for (const p of hc) {
        g.beginPath();
        for (let k = 0; k <= 6; k++) { const a = Math.PI / 6 + (k * TAU) / 6; const x = p[0] + Math.cos(a), y = p[1] + Math.sin(a); k ? g.lineTo(x, y) : g.moveTo(x, y); }
        g.stroke();
      }
      for (const p of hc) for (let k = 0; k < 6; k++) {
        const a = Math.PI / 6 + (k * TAU) / 6;
        glowDot(g, p[0] + Math.cos(a), p[1] + Math.sin(a), 0.22, [255, 230, 150], 0.9);
        g.fillStyle = '#fffbe6'; g.beginPath(); g.arc(p[0] + Math.cos(a), p[1] + Math.sin(a), 0.07, 0, TAU); g.fill();
      }
    }, (() => { const o = []; for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + (k * TAU) / 6; o.push([Math.cos(a), Math.sin(a)]); } return o; })(), '#08061c');
    A.star = N.cells.A.star;
  }
  DP.MOT = MOT;

  function pickMip(M, dev) {
    for (let k = M.mips.length - 1; k >= 0; k--) if (M.mips[k].unit >= dev * 0.85) return M.mips[k];
    return M.mips[0];
  }
  function drawMotif(ctx, V, M, unitCss, ang, op, a, oy) {
    const dev = unitCss * V.rs;
    const mip = pickMip(M, dev);
    const k = dev / mip.unit;
    const c = Math.cos(ang), s = Math.sin(ang);
    ctx.setTransform(k * c, k * s, -k * s, k * c, V.cx * V.rs, V.cy * V.rs);
    ctx.translate(0, -oy * mip.unit);
    ctx.globalAlpha = a;
    ctx.globalCompositeOperation = op;
    ctx.fillStyle = N.leaf.pat(ctx, mip.c);
    const R = (Math.hypot(V.W, V.H) * V.rs) / 2 / k + mip.unit * 2;
    ctx.fillRect(-R, -R + oy * mip.unit, 2 * R, 2 * R);
  }

  const ZC0 = 12.4, STEP = 2.2, U0 = 120;
  const GSP = [];
  let lastT = 0;
  DP.drawG = function (ctx, V, z, t) {
    const dt = clamp(t - lastT, 0, 0.05); lastT = t;
    const ang0 = N.cells.tchl.a;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#03030a';
    ctx.fillRect(0, 0, V.W * V.rs + 2, V.H * V.rs + 2);
    const n0 = Math.max(0, Math.ceil((z - 1.6 - ZC0) / STEP)), n1 = Math.floor((z + 1.6 - ZC0) / STEP);
    let first = true, dom = null, domA = 0;
    for (let n = n0; n <= n1; n++) {
      const zc = ZC0 + n * STEP, d = z - zc;
      let a = (n === 0 ? 1 : smooth(-1.55, -0.85, d)) * (1 - smooth(0.85, 1.55, d));
      if (a <= 0.003) continue;
      const M = n === 0 ? MOT[0] : MOT[1 + ((n - 1) % 3)];
      const unitCss = n === 0 ? PITCH * V.k0 * Math.exp(z) : U0 * Math.exp(d);
      const ang = n === 0 ? ang0 : ang0 + n * 0.7 + 0.1 * d;
      const oy = n === 0 ? 0.5 : 0;
      drawMotif(ctx, V, M, unitCss, ang, first ? 'source-over' : 'lighter', a, oy);
      if (a > domA) { domA = a; dom = { M, unitCss, ang, oy }; }
      first = false;
    }
    // gentle breathing glow of the main pattern
    if (dom) {
      const br = 0.1 + 0.08 * Math.sin(t * 1.3);
      drawMotif(ctx, V, dom.M, dom.unitCss, dom.ang, 'lighter', br * domA, dom.oy);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    // twinkles locked to the lattice
    if (dom && dom.M.pts.length) {
      if (GSP.length < 26 && Math.random() < dt * 9) {
        const M = dom.M, u = dom.unitCss;
        const p = M.pts[Math.floor(Math.random() * M.pts.length)];
        const rr = V.rEye * 1.4 / u;
        const ti = Math.round((Math.random() * 2 - 1) * rr / M.Wu), tj = Math.round((Math.random() * 2 - 1) * rr / M.Hu);
        const lx = p[0] + ti * M.Wu, ly = p[1] + tj * M.Hu - dom.oy;
        const c = Math.cos(dom.ang), s = Math.sin(dom.ang);
        const x = V.cx + (c * lx - s * ly) * u, y = V.cy + (s * lx + c * ly) * u;
        if (x > -20 && x < V.W + 20 && y > -20 && y < V.H + 20) GSP.push({ x, y, t: 0, life: 0.8 + Math.random() * 0.8, s: 14 + Math.random() * 18, z0: z });
      }
      ctx.setTransform(V.rs, 0, 0, V.rs, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      for (let k = GSP.length - 1; k >= 0; k--) {
        const g = GSP[k];
        g.t += dt;
        if (g.t > g.life) { GSP.splice(k, 1); continue; }
        const f = Math.exp(z - g.z0);
        const x = V.cx + (g.x - V.cx) * f, y = V.cy + (g.y - V.cy) * f;
        const a = Math.sin((Math.PI * g.t) / g.life), sz = g.s * (0.5 + 0.5 * a);
        ctx.globalAlpha = a * 0.9;
        ctx.drawImage(A.star, x - sz, y - sz, 2 * sz, 2 * sz);
      }
    }
    ctx.restore();
  };
})();
