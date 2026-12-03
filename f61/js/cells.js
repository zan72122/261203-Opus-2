'use strict';
// f61 — the turning point: jewel-like glowing cells (stage D), inside a cell (stage E)
(function () {
  const N = window.F61;
  const TAU = N.TAU, smooth = N.smooth, clamp = N.clamp, hash = N.hash;
  const CL = (N.cells = {});
  const SP = 34, GAP = 1.7;
  // jewel tones (multicolour cell labelling under a fluorescence microscope)
  const PAL = [
    [236, 38, 98],   // ruby
    [48, 110, 245],  // sapphire
    [24, 206, 128],  // emerald
    [168, 86, 242],  // amethyst
    [255, 172, 42],  // topaz
    [44, 214, 226],  // aquamarine
    [255, 108, 178], // rose
    [246, 214, 52],  // citrine
    [112, 98, 252],  // tanzanite
    [152, 230, 62],  // peridot
    [255, 92, 58],   // fire opal
  ];
  CL.PAL = PAL;
  const LIGHT = [-0.6, -0.8];
  let G = null;
  const A = {};

  function cellData(i, j) {
    const c = G.cell(i, j);
    if (c.jw) return c;
    const d = Math.floor(hash(i, j, 77) * 3) - 1;
    const col = PAL[(((3 * i + 5 * j + d) % PAL.length) + PAL.length) % PAL.length];
    const Pin = c.P.map((p) => {
      const dx = p[0] - c.sx, dy = p[1] - c.sy, d = Math.hypot(dx, dy);
      const k = Math.max(0, 1 - GAP / d);
      return [c.sx + dx * k, c.sy + dy * k];
    });
    // rounded outline
    const path = new Path2D();
    const n = Pin.length;
    for (let k = 0; k < n; k++) {
      const a = Pin[k], b = Pin[(k + 1) % n], cN = Pin[(k + 2) % n];
      const p1 = [a[0] + (b[0] - a[0]) * 0.72, a[1] + (b[1] - a[1]) * 0.72];
      const p2 = [b[0] + (cN[0] - b[0]) * 0.28, b[1] + (cN[1] - b[1]) * 0.28];
      const p0 = [a[0] + (b[0] - a[0]) * 0.28, a[1] + (b[1] - a[1]) * 0.28];
      if (k === 0) path.moveTo(p0[0], p0[1]);
      path.lineTo(p1[0], p1[1]);
      path.quadraticCurveTo(b[0], b[1], p2[0], p2[1]);
    }
    path.closePath();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of Pin) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    // inner table polygon for gem facets
    const R = c.R;
    const Q = Pin.map((p) => [c.sx + (p[0] - c.sx) * 0.5 + LIGHT[0] * R * 0.05, c.sy + (p[1] - c.sy) * 0.5 + LIGHT[1] * R * 0.05]);
    c.jw = { col, Pin, path, Q, bb: { x0, y0, x1, y1 } };
    c.jw.chl = chlOf(c);
    return c;
  }

  function chlOf(c) {
    const Pin = c.jw.Pin, sx = c.sx, sy = c.sy;
    const Q = Pin.map((p) => [sx + (p[0] - sx) * 0.76, sy + (p[1] - sy) * 0.76]);
    let per = 0;
    const segL = [];
    for (let k = 0; k < Q.length; k++) { const a = Q[k], b = Q[(k + 1) % Q.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); segL.push(l); per += l; }
    const n = Math.max(8, Math.round(per / (5.4 + 0.8 * hash(c.i, c.j, 55))));
    const off = hash(c.i, c.j, 56);
    const out = [];
    for (let m = 0; m < n; m++) {
      let d = ((m + off) / n) * per, k = 0;
      while (k < segL.length - 1 && d > segL[k]) { d -= segL[k]; k++; }
      const a = Q[k], b = Q[(k + 1) % Q.length], u = clamp(d / segL[k], 0, 1);
      let x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u;
      const h = hash(c.i * 37 + m, c.j, 57);
      x += (sx - x) * 0.07 * h; y += (sy - y) * 0.07 * h;
      out.push({
        x, y,
        a: Math.atan2(b[1] - a[1], b[0] - a[0]) + (hash(c.i * 37 + m, c.j, 58) - 0.5) * 0.35,
        l: 4.0 * (0.9 + 0.22 * hash(c.i * 37 + m, c.j, 59)),
        w: 2.45 * (0.9 + 0.2 * hash(c.i * 37 + m, c.j, 60)),
        ph: hash(c.i * 37 + m, c.j, 61) * TAU,
      });
    }
    return out;
  }

  // ---------------------------------------------------------------- sprites
  function makeSprites() {
    // simple glowing chloroplast bead (for textures)
    {
      const w = 96, h = 64, c = N.mkCanvas(w, h), g = c.getContext('2d');
      const ax = w / 1.9 / 2 * 1.0, ay = h / 2.1 / 2 * 1.0;
      g.save(); g.translate(w / 2, h / 2); g.scale(1, ay / ax);
      const gg = g.createRadialGradient(0, 0, ax * 0.6, 0, 0, w / 2);
      gg.addColorStop(0, 'rgba(150,255,120,0.55)'); gg.addColorStop(1, 'rgba(120,255,100,0)');
      g.fillStyle = gg; g.fillRect(-w, -w, 2 * w, 2 * w);
      g.restore();
      g.save(); g.translate(w / 2, h / 2);
      const bg = g.createRadialGradient(-ax * 0.3, -ay * 0.35, 1, 0, 0, ax);
      bg.addColorStop(0, '#f2ffc4'); bg.addColorStop(0.5, '#8ae352'); bg.addColorStop(1, '#2b8c2d');
      g.fillStyle = bg;
      g.beginPath(); g.ellipse(0, 0, ax, ay, 0, 0, TAU); g.fill();
      for (const q of CL.GRANA) {
        g.fillStyle = 'rgba(35,120,45,0.3)';
        g.beginPath(); g.arc(q[0] * ax * 0.95, q[1] * ay * 0.95, ay * 0.15, 0, TAU); g.fill();
      }
      g.save(); g.translate(-ax * 0.3, -ay * 0.45); g.scale(1, 0.4);
      const hg = g.createRadialGradient(0, 0, 0, 0, 0, ax * 0.45);
      hg.addColorStop(0, 'rgba(255,255,255,0.7)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = hg; g.beginPath(); g.arc(0, 0, ax * 0.45, 0, TAU); g.fill();
      g.restore();
      g.strokeStyle = 'rgba(225,255,190,0.6)'; g.lineWidth = 1.2;
      g.beginPath(); g.ellipse(0, 0, ax - 0.6, ay - 0.6, 0, 0, TAU); g.stroke();
      g.restore();
      A.bead = c;
    }
    // detailed chloroplast (for close-ups)
    {
      const w = 640, h = 416, c = N.mkCanvas(w, h), g = c.getContext('2d');
      const ax = 256, ay = 150;
      g.save(); g.translate(w / 2, h / 2);
      g.save(); g.scale(1, ay / ax);
      const gg = g.createRadialGradient(0, 0, ax * 0.85, 0, 0, ax * 1.25);
      gg.addColorStop(0, 'rgba(150,255,120,0.5)'); gg.addColorStop(1, 'rgba(120,255,100,0)');
      g.fillStyle = gg; g.fillRect(-w, -w, 2 * w, 2 * w);
      g.restore();
      const bg = g.createRadialGradient(-ax * 0.3, -ay * 0.4, 4, 0, 0, ax);
      bg.addColorStop(0, '#d8fba8'); bg.addColorStop(0.45, '#72cf47'); bg.addColorStop(0.85, '#2c8a33'); bg.addColorStop(1, '#1d6c2b');
      g.fillStyle = bg;
      g.beginPath(); g.ellipse(0, 0, ax, ay, 0, 0, TAU); g.fill();
      // thin stroma lamellae linking the grana
      g.strokeStyle = 'rgba(210,255,170,0.28)'; g.lineWidth = 5; g.lineCap = 'round';
      for (const e of CL.GEDGES) { const a = CL.GRANA[e[0]], b = CL.GRANA[e[1]]; g.beginPath(); g.moveTo(a[0] * ax, a[1] * ay); g.lineTo(b[0] * ax, b[1] * ay); g.stroke(); }
      // grana seen from above: small raised glossy discs (never dark holes)
      const rg = 0.15 * ay;
      for (const q of CL.GRANA) {
        const x = q[0] * ax, y = q[1] * ay;
        const sh = g.createRadialGradient(x + rg * 0.2, y + rg * 0.28, rg * 0.6, x + rg * 0.2, y + rg * 0.28, rg * 1.35);
        sh.addColorStop(0, 'rgba(20,90,30,0.28)'); sh.addColorStop(1, 'rgba(20,90,30,0)');
        g.fillStyle = sh; g.beginPath(); g.arc(x + rg * 0.2, y + rg * 0.28, rg * 1.35, 0, TAU); g.fill();
        const gr = g.createRadialGradient(x - rg * 0.35, y - rg * 0.35, rg * 0.05, x, y, rg);
        gr.addColorStop(0, '#f4ffd0'); gr.addColorStop(0.45, '#a9ec6e'); gr.addColorStop(1, '#5fbf46');
        g.fillStyle = gr;
        g.beginPath(); g.arc(x, y, rg, 0, TAU); g.fill();
      }
      // envelope
      g.strokeStyle = 'rgba(235,255,205,0.85)'; g.lineWidth = 3.2;
      g.beginPath(); g.ellipse(0, 0, ax - 2, ay - 2, 0, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(20,80,30,0.6)'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(0, 0, ax - 7, ay - 7, 0, 0, TAU); g.stroke();
      // specular
      g.save(); g.translate(-ax * 0.35, -ay * 0.5); g.rotate(-0.25); g.scale(1, 0.35);
      const sg = g.createRadialGradient(0, 0, 0, 0, 0, ax * 0.38);
      sg.addColorStop(0, 'rgba(255,255,255,0.55)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = sg; g.beginPath(); g.arc(0, 0, ax * 0.38, 0, TAU); g.fill();
      g.restore();
      g.restore();
      A.chl = c;
    }
    A.spec = N.radialSprite(64, [[0, 'rgba(255,255,255,0.9)'], [0.4, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]);
    A.dot = N.radialSprite(32, [[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,255,240,0.6)'], [1, 'rgba(255,255,240,0)']]);
    A.neb = PAL.map((c) => N.radialSprite(64, [[0, N.rgba(N.mul(c, 0.55), 0.5)], [0.5, N.rgba(N.mul(c, 0.4), 0.18)], [1, N.rgba(c, 0)]]));
    // four-point star glint
    {
      const s = 128, c = N.mkCanvas(s, s), g = c.getContext('2d');
      g.translate(s / 2, s / 2);
      const gl = g.createRadialGradient(0, 0, 0, 0, 0, s / 2);
      gl.addColorStop(0, 'rgba(255,255,255,0.9)'); gl.addColorStop(0.12, 'rgba(255,250,235,0.45)'); gl.addColorStop(0.4, 'rgba(255,240,220,0.08)'); gl.addColorStop(1, 'rgba(255,240,220,0)');
      g.fillStyle = gl; g.fillRect(-s / 2, -s / 2, s, s);
      g.fillStyle = 'rgba(255,255,255,0.95)';
      for (let k = 0; k < 4; k++) {
        g.save(); g.rotate((k * Math.PI) / 2);
        g.beginPath(); g.moveTo(0, -s * 0.48); g.quadraticCurveTo(s * 0.025, -s * 0.06, s * 0.06, 0); g.lineTo(-s * 0.06, 0); g.quadraticCurveTo(-s * 0.025, -s * 0.06, 0, -s * 0.48); g.fill();
        g.restore();
      }
      A.star = c;
    }
  }

  // grana layout (normalised to the chloroplast ellipse), shared with stage F
  function makeGrana() {
    const rnd = N.mulberry(424242);
    const Lc = 4.4, Wc = 2.7, dmin = 0.6;
    const pts = [[0, 0]];
    let tries = 0;
    while (pts.length < 26 && tries < 4000) {
      tries++;
      const u = rnd() * 2 - 1, v = rnd() * 2 - 1;
      if (u * u + v * v > 0.68) continue;
      let ok = true;
      for (const p of pts) if (Math.hypot((p[0] - u) * Lc / 2, (p[1] - v) * Wc / 2) < dmin) { ok = false; break; }
      if (ok) pts.push([u, v]);
    }
    CL.GRANA = pts;
    // connect each granum with its two nearest neighbours (stroma lamellae)
    const E = [];
    const seen = new Set();
    pts.forEach((p, i) => {
      const d = pts.map((q, j) => [j, Math.hypot((p[0] - q[0]) * Lc / 2, (p[1] - q[1]) * Wc / 2)]).filter((a) => a[0] !== i).sort((a, b) => a[1] - b[1]);
      for (let k = 0; k < 2; k++) {
        const j = d[k][0], key = Math.min(i, j) + ',' + Math.max(i, j);
        if (!seen.has(key)) { seen.add(key); E.push([i, j]); }
      }
    });
    CL.GEDGES = E;
  }

  CL.init = function () {
    makeGrana();
    makeSprites();
    G = new N.JGrid(SP, 0.75, 31);
    const c = cellData(0, 0);
    const k = c.jw.chl[0];
    G = new N.JGrid(SP, 0.75, 31, -k.x, -k.y);
    CL.target = cellData(0, 0);
    CL.tchl = CL.target.jw.chl[0];
    CL.G = G;
    // cytoplasm granules streaming around the target cell
    const rnd = N.mulberry(99);
    CL.gran = [];
    for (let k = 0; k < 90; k++) CL.gran.push({ r: 0.35 + 0.6 * rnd(), a0: rnd() * TAU, w: (0.012 + 0.02 * rnd()) * (rnd() < 0.5 ? 1 : 0.8), s: 0.25 + 0.35 * rnd(), ph: rnd() * TAU });
  };

  // ---------------------------------------------------------------- one jewel cell
  function jewelCell(ctx, c, sc, tex, beadFn) {
    const jw = c.jw, col = jw.col, R = c.R, path = jw.path;
    if (tex) {
      ctx.save();
      ctx.shadowColor = N.rgba(col, 0.95);
      ctx.shadowBlur = Math.min(46, 7 * sc);
      ctx.fillStyle = N.rgba(N.mul(col, 0.35));
      ctx.fill(path);
      ctx.restore();
    } else {
      ctx.lineJoin = 'round';
      for (let k = 0; k < 8; k++) { ctx.strokeStyle = N.rgba(col, 0.045 + k * 0.006); ctx.lineWidth = 9 - k * 1.05; ctx.stroke(path); }
    }
    const g = ctx.createRadialGradient(c.sx - 0.32 * R, c.sy - 0.36 * R, 0.04 * R, c.sx - 0.05 * R, c.sy - 0.05 * R, 1.2 * R);
    g.addColorStop(0, N.rgba(N.mix(col, N.WHITE, 0.6)));
    g.addColorStop(0.35, N.rgba(N.mix(col, N.WHITE, 0.12)));
    g.addColorStop(0.75, N.rgba(N.mul(col, 0.7)));
    g.addColorStop(1, N.rgba(N.mul(col, 0.36)));
    ctx.fillStyle = g;
    ctx.fill(path);
    if (beadFn) beadFn(ctx, c);
    // gem facets
    ctx.save();
    ctx.clip(path);
    const P = jw.Pin, Q = jw.Q, n = P.length;
    for (let k = 0; k < n; k++) {
      const a = P[k], b = P[(k + 1) % n];
      let nx = b[1] - a[1], ny = -(b[0] - a[0]);
      const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      // make normal point outward
      const mx = (a[0] + b[0]) / 2 - c.sx, my = (a[1] + b[1]) / 2 - c.sy;
      if (nx * mx + ny * my < 0) { nx = -nx; ny = -ny; }
      const br = nx * LIGHT[0] + ny * LIGHT[1];
      ctx.fillStyle = br > 0 ? 'rgba(255,255,255,' + (0.17 * br) + ')' : 'rgba(0,0,20,' + (-0.2 * br) + ')';
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(Q[(k + 1) % n][0], Q[(k + 1) % n][1]); ctx.lineTo(Q[k][0], Q[k][1]);
      ctx.closePath(); ctx.fill();
    }
    ctx.beginPath();
    Q.forEach((q, k) => (k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = Math.max(0.25, 0.7 / sc); ctx.stroke();
    ctx.beginPath();
    for (let k = 0; k < n; k++) { ctx.moveTo(Q[k][0], Q[k][1]); ctx.lineTo(P[k][0], P[k][1]); }
    ctx.strokeStyle = 'rgba(255,255,255,0.13)'; ctx.stroke();
    ctx.restore();
    // rim light
    const rg = ctx.createLinearGradient(c.sx - R, c.sy - R, c.sx + 0.6 * R, c.sy + 0.6 * R);
    rg.addColorStop(0, 'rgba(255,255,255,0.9)'); rg.addColorStop(0.45, 'rgba(255,255,255,0.14)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = rg; ctx.lineWidth = 0.95;
    ctx.stroke(path);
    // specular glint
    ctx.save();
    ctx.translate(c.sx - 0.42 * R, c.sy - 0.46 * R);
    ctx.rotate(-0.7);
    ctx.globalAlpha = 0.85;
    ctx.drawImage(A.spec, -0.26 * R, -0.09 * R, 0.52 * R, 0.18 * R);
    ctx.restore();
  }

  function beadsTex(ctx, c) {
    for (const k of c.jw.chl) {
      ctx.save();
      ctx.translate(k.x, k.y); ctx.rotate(k.a);
      ctx.drawImage(A.bead, -k.l * 0.95, -k.w * 1.05, k.l * 1.9, k.w * 2.1);
      ctx.restore();
    }
  }

  // stage D texture drawing (pyramid)
  CL.drawD = function (ctx, wr, sc, lv) {
    ctx.fillStyle = '#05040c';
    ctx.fillRect(wr.x0, wr.y0, wr.x1 - wr.x0, wr.y1 - wr.y0);
    // deep nebula glow behind the cells
    const NS = 140;
    for (let j = Math.floor(wr.y0 / NS) - 2; j <= Math.floor(wr.y1 / NS) + 2; j++) {
      for (let i = Math.floor(wr.x0 / NS) - 2; i <= Math.floor(wr.x1 / NS) + 2; i++) {
        if (hash(i, j, 301) > 0.7) continue;
        const r = 90 + 80 * hash(i, j, 302);
        const x = (i + hash(i, j, 303)) * NS, y = (j + hash(i, j, 304)) * NS;
        ctx.drawImage(A.neb[Math.floor(hash(i, j, 305) * PAL.length)], x - r, y - r, 2 * r, 2 * r);
      }
    }
    G.forRange(wr.x0 - SP, wr.y0 - SP, wr.x1 + SP, wr.y1 + SP, (i, j) => {
      const c = cellData(i, j), b = c.jw.bb;
      if (b.x1 < wr.x0 - 8 || b.x0 > wr.x1 + 8 || b.y1 < wr.y0 - 8 || b.y0 > wr.y1 + 8) return;
      jewelCell(ctx, c, sc, true, beadsTex);
    });
  };

  // ---------------------------------------------------------------- sparkles over D
  const SPK = [];
  let spin = 0, spawnAcc = 0;
  CL.onSpin = function (rot) { spin = Math.min(6, spin + rot * 1.5); };
  function spawnAt(V, z, P, sx, sy, delay, big) {
    const S = V.k0 * Math.exp(z);
    const wx = P[0] + (sx - V.cx) / S, wy = P[1] + (sy - V.cy) / S;
    const i = Math.floor((wx - G.ox) / SP), j = Math.floor((wy - G.oy) / SP);
    // pick nearest site among neighbours
    let best = null, bd = Infinity;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const s = G.site(i + di, j + dj), d = Math.hypot(s[0] - wx, s[1] - wy);
      if (d < bd) { bd = d; best = [i + di, j + dj]; }
    }
    const c = cellData(best[0], best[1]);
    const v = c.jw.Pin[Math.floor(Math.random() * c.jw.Pin.length)];
    const f = 0.75 + Math.random() * 0.2;
    SPK.push({ x: c.sx + (v[0] - c.sx) * f, y: c.sy + (v[1] - c.sy) * f, t: -delay, life: 0.9 + Math.random() * 0.8, s: (big ? 34 : 18) + Math.random() * 22, rot: Math.random() * 0.8 });
  }
  let lastT = 0;
  CL.drawDOverlay = function (ctx, V, z, P, t, reveal) {
    const dt = clamp(t - lastT, 0, 0.05); lastT = t;
    spin *= Math.exp(-dt * 1.5);
    if (reveal >= 1) {
      spawnAcc += dt * (3.5 + spin * 3);
      while (spawnAcc > 1 && SPK.length < 60) {
        spawnAcc -= 1;
        const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * V.rEye * 0.95;
        spawnAt(V, z, P, V.cx + Math.cos(a) * r, V.cy + Math.sin(a) * r, 0, false);
      }
      if (spawnAcc > 1) spawnAcc = 0;
    }
    if (CL.pendingBurst) {
      const nb = [18, 42, 74][CL.pendingBurst - 1] || 42;
      CL.pendingBurst = 0;
      for (let k = 0; k < nb; k++) {
        const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * V.rEye;
        spawnAt(V, z, P, V.cx + Math.cos(a) * r, V.cy + Math.sin(a) * r, (r / (V.rEye * 1.25)) * 1.6, true);
      }
    }
    const S = V.k0 * Math.exp(z);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let k = SPK.length - 1; k >= 0; k--) {
      const s = SPK[k];
      s.t += dt;
      if (s.t > s.life) { SPK.splice(k, 1); continue; }
      if (s.t < 0) continue;
      const p = s.t / s.life, a = Math.sin(Math.PI * p);
      const x = V.cx + (s.x - P[0]) * S, y = V.cy + (s.y - P[1]) * S;
      const sz = s.s * (0.4 + 0.6 * a);
      ctx.globalAlpha = a;
      ctx.save(); ctx.translate(x, y); ctx.rotate(s.rot + p * 0.6);
      ctx.drawImage(A.star, -sz, -sz, 2 * sz, 2 * sz);
      ctx.restore();
    }
    ctx.restore();
  };
  // the jewel cell under a world point (used by taps)
  CL.cellAt = function (wx, wy) {
    const i = Math.floor((wx - G.ox) / SP), j = Math.floor((wy - G.oy) / SP);
    let best = null, bd = Infinity;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const s = G.site(i + di, j + dj), d = Math.hypot(s[0] - wx, s[1] - wy);
      if (d < bd) { bd = d; best = [i + di, j + dj]; }
    }
    return cellData(best[0], best[1]);
  };
  CL.burst = function (g) { CL.pendingBurst = (g === undefined ? 1 : g) + 1; };

  CL.drawIgnition = function (ctx, V, et, reveal) {
    if (et < 0.75 || reveal >= 1) return;
    const r = V.rEye * 1.25 * reveal;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const fade = 1 - smooth(0.7, 1, reveal);
    const widths = [46, 20, 7], al = [0.1, 0.22, 0.55];
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = 'rgba(255,238,205,' + al[k] * fade + ')';
      ctx.lineWidth = widths[k];
      ctx.beginPath(); ctx.arc(V.cx, V.cy, Math.max(1, r), 0, TAU); ctx.stroke();
    }
    // central flash
    const fl = 1 - smooth(0.75, 1.35, et);
    if (fl > 0) {
      ctx.globalAlpha = fl;
      const s = V.rEye * 0.9;
      ctx.drawImage(A.dot, V.cx - s, V.cy - s, 2 * s, 2 * s);
    }
    ctx.restore();
  };

  // ---------------------------------------------------------------- stage E (inside a cell, live)
  // smallest pre-shrunk chloroplast image that is still sharp at this size
  function chlFor(px) {
    if (!A.chlM) A.chlM = N.leaf.mips(A.chl);
    const m = A.chlM;
    for (let i = m.length - 1; i >= 0; i--) if (m[i].width >= px) return m[i];
    return m[0];
  }
  CL.drawE = function (ctx, V, z, P, t) {
    const S = V.k0 * Math.exp(z);
    const hw = V.W / 2 / S, hh = V.H / 2 / S;
    const wr = { x0: P[0] - hw, y0: P[1] - hh, x1: P[0] + hw, y1: P[1] + hh };
    ctx.save();
    ctx.fillStyle = '#05040c';
    ctx.fillRect(0, 0, V.W, V.H);
    ctx.setTransform(V.rs * S, 0, 0, V.rs * S, V.rs * (V.cx - P[0] * S), V.rs * (V.cy - P[1] * S));
    const jig = 1 - smooth(8.1, 9.0, z);
    const beads = (c2, c) => {
      for (const k of c.jw.chl) {
        const isT = c === CL.target && k === CL.tchl;
        const amp = isT ? 0.2 * jig : 0.2;
        const x = k.x + amp * Math.sin(t * 0.9 + k.ph), y = k.y + amp * Math.cos(t * 0.7 + k.ph * 1.3);
        const m = k.l;
        if (x + m < wr.x0 || x - m > wr.x1 || y + m < wr.y0 || y - m > wr.y1) continue;
        const a = k.a + (isT ? jig : 1) * 0.07 * Math.sin(t * 0.5 + k.ph);
        c2.save(); c2.translate(x, y); c2.rotate(a);
        c2.drawImage(chlFor(k.l * 1.25 * S * V.rs), -k.l * 0.625, -k.w * 0.6935, k.l * 1.25, k.w * 1.387);
        c2.restore();
      }
    };
    G.forRange(wr.x0 - SP, wr.y0 - SP, wr.x1 + SP, wr.y1 + SP, (i, j) => {
      const c = cellData(i, j), b = c.jw.bb;
      if (b.x1 < wr.x0 || b.x0 > wr.x1 || b.y1 < wr.y0 || b.y0 > wr.y1) return;
      jewelCell(ctx, c, S, false, beads);
    });
    // streaming granules inside the target cell
    const tc = CL.target;
    ctx.globalCompositeOperation = 'lighter';
    for (const g of CL.gran) {
      const a = g.a0 + t * g.w;
      const r = tc.R * (0.45 + 0.5 * g.r);
      const x = tc.sx + Math.cos(a) * r, y = tc.sy + Math.sin(a) * r;
      if (x < wr.x0 - 1 || x > wr.x1 + 1 || y < wr.y0 - 1 || y > wr.y1 + 1) continue;
      const s = g.s * (0.75 + 0.25 * Math.sin(t * 2 + g.ph));
      ctx.globalAlpha = 0.55;
      ctx.drawImage(A.dot, x - s, y - s, 2 * s, 2 * s);
    }
    ctx.restore();
  };
  CL.A = A;
})();
