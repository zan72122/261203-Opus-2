'use strict';
// f61 — the leaf: geometry, reflected-light leaf (stage A) and bright-field epidermis (stage C)
(function () {
  const N = window.F61;
  const smooth = N.smooth, clamp = N.clamp, hash = N.hash, lerp = N.lerp, TAU = N.TAU;
  const L = 80000, HW = 21500; // µm
  const LF = (N.leaf = { L, HW });

  function hw(t, side) {
    if (t <= 0 || t >= 1) return 0;
    const s = Math.sin(Math.PI * Math.pow(t, 0.716));
    let f = Math.pow(Math.max(s, 0), 0.85);
    f *= 1 - 0.34 * smooth(0.58, 1.0, t); // acuminate tip
    return HW * f * (side > 0 ? 1 : 0.95);
  }
  function mid(t) { return 1500 * Math.sin(Math.PI * t) + 250 * Math.sin(2 * Math.PI * t + 0.4) - 250 * Math.sin(0.4); }
  const NT = 34, T0 = 0.1, T1 = 0.975;
  function tooth(t, side) {
    if (t <= T0 || t >= T1) return 0;
    const ph = side > 0 ? 0 : 0.37;
    const p = ((t - T0) / (T1 - T0)) * NT + ph, k = Math.floor(p), x = p - k;
    const env = smooth(0.1, 0.24, t) * (1 - smooth(0.86, 0.975, t));
    const d = 360 * env * (0.75 + 0.5 * hash(k, side > 0 ? 1 : 2, 3));
    // convex back rising out of the sinus to a forward-pointing tip, short concave front
    const XT = 0.78;
    if (x < XT) return -d * Math.pow(1 - x / XT, 1.7);
    return -d * Math.pow((x - XT) / (1 - XT), 0.75);
  }
  function edgeV0(t, side) { return mid(t) + side * hw(t, side); }
  // margin point with the tooth applied along the margin's normal
  function edgeP(t, side) {
    const y = (u) => mid(u) + side * hw(u, side);
    const e = 2e-4, dy = (y(Math.min(1, t + e)) - y(Math.max(0, t - e))) / (2 * e * L);
    const n = 1 / Math.hypot(1, dy), th = tooth(t, side);
    return [t * L - side * dy * n * th, y(t) + side * n * th];
  }
  LF.hw = hw; LF.mid = mid;

  function sideOutline(side) {
    const pts = [];
    const ph = side > 0 ? 0 : 0.37;
    const push = (t) => pts.push(edgeP(t, side));
    for (let i = 0; i <= 30; i++) push(T0 * Math.pow(i / 30, 1.4));
    const XS = [0.0005, 0.04, 0.1, 0.18, 0.28, 0.4, 0.54, 0.68, 0.78, 0.82, 0.87, 0.93, 0.97, 0.995];
    for (let k = 0; k <= NT + 1; k++) for (const x of XS) {
      const t = T0 + ((k + x - ph) / NT) * (T1 - T0);
      if (t > T0 && t < T1) push(t);
    }
    for (let i = 0; i <= 24; i++) push(T1 + ((1 - T1) * i) / 24);
    return pts;
  }

  // ---- geometry build ----
  const outline = sideOutline(1).concat(sideOutline(-1).reverse());
  LF.outline = outline;
  LF.path = new Path2D();
  outline.forEach((p, i) => (i ? LF.path.lineTo(p[0], p[1]) : LF.path.moveTo(p[0], p[1])));
  LF.path.closePath();

  // petiole
  const pet = [];
  for (let k = 0; k <= 16; k++) {
    const s = k / 16;
    pet.push([-s * 0.17 * L + 400, -900 * Math.sin(s * 2.2) * s, lerp(1750, 1150, s)]);
  }
  function ribbon(pts, wfn, off) {
    // pts: [[x,y],...], wfn(k) width; off: lateral offset fn(k) (+ = left normal)
    const n = pts.length, Lp = [], Rp = [];
    for (let k = 0; k < n; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1];
      const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      const nx = -ty, ny = tx, w = wfn(k) / 2, o = off ? off(k, nx, ny) : 0;
      Lp.push([pts[k][0] + nx * (o + w), pts[k][1] + ny * (o + w)]);
      Rp.push([pts[k][0] + nx * (o - w), pts[k][1] + ny * (o - w)]);
    }
    const p = new Path2D();
    Lp.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])));
    for (let k = n - 1; k >= 0; k--) p.lineTo(Rp[k][0], Rp[k][1]);
    p.closePath();
    return p;
  }
  const petPts = pet.map((q) => [q[0], q[1]]);
  LF.petPath = ribbon(petPts, (k) => pet[k][2]);

  // midrib
  const midPts = [];
  for (let k = 0; k <= 70; k++) { const t = (k / 70) * 0.985; midPts.push([t * L, mid(t)]); }
  const midW = (k) => lerp(950, 110, Math.pow(k / 70, 0.8));

  // secondary veins
  const SEC = { 1: [], '-1': [] };
  const secList = [];
  for (const side of [1, -1]) {
    for (let i = 0; i < 9; i++) {
      const t0 = 0.055 + i * 0.094 + (side < 0 ? 0.035 : 0);
      const R = 0.24 * (1 - i / 12);
      const pts = [];
      for (let k = 0; k <= 28; k++) {
        const s = k / 28;
        const t = t0 + R * (0.6 * s + 0.4 * s * s);
        if (t > 0.972) break;
        const lam = 0.9 * s;
        pts.push([t * L, mid(t) + side * lam * hw(t, side), s]);
      }
      const v = { side, i, pts, w0: 300 * (1 - i * 0.05), w1: 75 };
      SEC[side].push(v);
      secList.push(v);
    }
  }
  function secAt(v, s) {
    const n = v.pts.length - 1;
    const f = clamp(s * 28, 0, n), k = Math.min(n - 1, Math.floor(f)), u = f - k;
    if (n < 1) return [v.pts[0][0], v.pts[0][1]];
    const a = v.pts[k], b = v.pts[k + 1];
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  }
  // order 3 polylines: loops, intersecondaries, percurrent tertiaries
  const ter = [];
  const inter = [];
  for (const side of [1, -1]) {
    const arr = SEC[side];
    for (let i = 0; i < arr.length - 1; i++) {
      const A = arr[i], B = arr[i + 1];
      if (A.pts.length < 4 || B.pts.length < 4) continue;
      // loop near margin
      const e = A.pts[A.pts.length - 1], tgt = secAt(B, 0.78);
      const cx = (e[0] + tgt[0]) / 2 + 400, cy = (e[1] + tgt[1]) / 2 + side * 900;
      const lp = [];
      for (let k = 0; k <= 10; k++) {
        const s = k / 10;
        lp.push([(1 - s) * (1 - s) * e[0] + 2 * s * (1 - s) * cx + s * s * tgt[0], (1 - s) * (1 - s) * e[1] + 2 * s * (1 - s) * cy + s * s * tgt[1]]);
      }
      ter.push(lp);
      // percurrent tertiaries
      const m = 8;
      for (let j = 1; j <= m; j++) {
        const s = (j / (m + 1)) * 0.92;
        const a = secAt(A, s), b = secAt(B, clamp(s * 0.86 + 0.06, 0, 1));
        const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
        const jit = (hash(i, j, side > 0 ? 51 : 52) - 0.5) * 0.4 * len;
        const mx = (a[0] + b[0]) / 2 - (dy / len) * jit, my = (a[1] + b[1]) / 2 + (dx / len) * jit;
        const tp = [];
        for (let k = 0; k <= 8; k++) {
          const u = k / 8;
          tp.push([(1 - u) * (1 - u) * a[0] + 2 * u * (1 - u) * mx + u * u * b[0], (1 - u) * (1 - u) * a[1] + 2 * u * (1 - u) * my + u * u * b[1]]);
        }
        ter.push(tp);
      }
      // intersecondary
      const tm = (A.pts[0][0] + B.pts[0][0]) / 2 / L;
      const ip = [];
      for (let k = 0; k <= 8; k++) {
        const s = (k / 8) * 0.42;
        const t = tm + 0.1 * (0.6 * s + 0.4 * s * s);
        ip.push([t * L, mid(t) + side * s * 0.9 * hw(t, side)]);
      }
      inter.push(ip);
    }
  }

  // bounding box of the leaf (local)
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const p of outline.concat(petPts)) { bx0 = Math.min(bx0, p[0]); by0 = Math.min(by0, p[1]); bx1 = Math.max(bx1, p[0]); by1 = Math.max(by1, p[1]); }
  LF.bbox = { x0: bx0 - 1500, y0: by0 - 1500, x1: bx1 + 1500, y1: by1 + 1500 };

  // target (zoom point) in leaf-local coords
  {
    const t = 0.43, side = 1;
    LF.target = [t * L + 1200, mid(t) + side * 0.47 * hw(t, side)];
  }

  // higher-order networks (leaf-local, infinite deterministic)
  const Q4 = new N.JGrid(820, 0.85, 41);
  const Q5 = new N.JGrid(330, 0.9, 43);
  const EPI = new N.JGrid(52, 0.9, 7);
  const PALI = new N.JGrid(28, 0.8, 21);
  LF.EPI = EPI;
  const isStoma = (i, j) => hash(i, j, 99) < 0.11;

  // ---- static paths (built per layout because highlights depend on light dir) ----
  let P = null;
  LF.build = function (theta) {
    // world light comes from upper-left; express in local coords
    const wl = [-0.55, -0.835];
    const c = Math.cos(-theta), s = Math.sin(-theta);
    const ll = [c * wl[0] - s * wl[1], s * wl[0] + c * wl[1]];
    LF.lightLocal = ll;
    const toLight = (k, nx, ny, w) => (nx * ll[0] + ny * ll[1] > 0 ? 1 : -1) * w;
    P = {};
    // midrib
    P.midBody = ribbon(midPts, midW);
    P.midGroove = ribbon(midPts, (k) => midW(k) * 2.3);
    P.midHi = ribbon(midPts, (k) => midW(k) * 0.22, (k, nx, ny) => toLight(k, nx, ny, midW(k) * 0.2));
    P.midSh = ribbon(midPts, (k) => midW(k) * 0.3, (k, nx, ny) => -toLight(k, nx, ny, midW(k) * 0.28));
    // secondaries
    P.secBody = new Path2D(); P.secGroove = new Path2D(); P.secHi = new Path2D();
    for (const v of secList) {
      if (v.pts.length < 3) continue;
      const pts = v.pts.map((q) => [q[0], q[1]]);
      const n = pts.length - 1;
      const wf = (k) => lerp(v.w0, v.w1, k / n);
      P.secBody.addPath(ribbon(pts, wf));
      P.secGroove.addPath(ribbon(pts, (k) => wf(k) * 2.6));
      P.secHi.addPath(ribbon(pts, (k) => wf(k) * 0.25, (k, nx, ny) => toLight(k, nx, ny, wf(k) * 0.22)));
    }
    // soft cast shadow of the whole leaf, pre-blurred once (world offset/blur
    // are fixed, so every texture level shows the same shadow)
    {
      const b = LF.bbox, bw = b.x1 - b.x0 + 12000, bh = b.y1 - b.y0 + 12000;
      const W = 1024, k = W / bw, H = Math.ceil(bh * k);
      const c = LF.shadowC || N.mkCanvas(W, H);
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      const ow = [800, 1400], ox = Math.cos(-theta) * ow[0] - Math.sin(-theta) * ow[1], oy = Math.sin(-theta) * ow[0] + Math.cos(-theta) * ow[1];
      const BIG = 4 * W;
      g.setTransform(k, 0, 0, k, (-b.x0 + 6000) * k - BIG, (-b.y0 + 6000) * k);
      g.shadowColor = 'rgba(55,30,8,0.72)';
      g.shadowBlur = 2200 * k;
      g.shadowOffsetX = ox * k + BIG;
      g.shadowOffsetY = oy * k;
      g.fillStyle = '#000';
      g.fill(LF.path);
      g.fill(LF.petPath);
      LF.shadowC = c;
      LF.shadowR = { x: b.x0 - 6000, y: b.y0 - 6000, w: bw, h: bh };
    }
    // tertiary (stroked)
    P.ter = new Path2D();
    for (const tp of ter) tp.forEach((q, i) => (i ? P.ter.lineTo(q[0], q[1]) : P.ter.moveTo(q[0], q[1])));
    // intersecondaries taper away into the vein mesh: three segments, thinner each time
    P.inter = [new Path2D(), new Path2D(), new Path2D()];
    for (const ip of inter) {
      for (let s = 0; s < 3; s++) {
        const a = s * 3, b = Math.min(ip.length - 1, a + 3);
        P.inter[s].moveTo(ip[a][0], ip[a][1]);
        for (let i = a + 1; i <= b; i++) P.inter[s].lineTo(ip[i][0], ip[i][1]);
      }
    }
  };

  // ---- shared pre-rendered assets ----
  const A = {};
  LF.initAssets = function () {
    A.noise = mips(N.noiseTile(256, 4, 5, 11, 1.25));
    A.noiseF = mips(N.noiseTile(128, 8, 3, 12, 1.5));
    A.puff = N.radialSprite(128, [[0, 'rgba(255,255,230,0.55)'], [0.55, 'rgba(255,255,230,0.18)'], [1, 'rgba(255,255,230,0)']]);
    // epidermal bump: light top-left, darker rim (mean ~ neutral for 'overlay')
    {
      const s = 96, c = N.mkCanvas(s, s), g = c.getContext('2d');
      const gr = g.createRadialGradient(s * 0.38, s * 0.36, s * 0.02, s * 0.5, s * 0.5, s * 0.5);
      gr.addColorStop(0, 'rgba(255,255,235,0.95)');
      gr.addColorStop(0.16, 'rgba(240,255,200,0.55)');
      gr.addColorStop(0.55, 'rgba(128,128,128,0)');
      gr.addColorStop(0.9, 'rgba(0,25,0,0.35)');
      gr.addColorStop(1, 'rgba(0,25,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      A.bump = c;
    }
    // periodic stand-in for far-away epidermal bumps (8x8 cells)
    {
      const n = 8, sp = 52, P = n * sp, px = 256, c = N.mkCanvas(px, px), g = c.getContext('2d');
      g.fillStyle = '#808080'; g.fillRect(0, 0, px, px);
      g.scale(px / P, px / P);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = (i + 0.5 + (hash(i, j, 401) - 0.5) * 0.8) * sp, y = (j + 0.5 + (hash(i, j, 402) - 0.5) * 0.8) * sp, r = sp * 0.62;
        for (const ox of [-P, 0, P]) for (const oy of [-P, 0, P]) g.drawImage(A.bump, x + ox - r, y + oy - r, 2 * r, 2 * r);
      }
      A.bumpPat = mips(c);
    }
    A.blob = N.radialSprite(64, [[0, 'rgba(38,112,32,0.85)'], [0.45, 'rgba(45,120,38,0.5)'], [1, 'rgba(50,125,40,0)']]);
    // out-of-focus palisade layer (periodic, 20x20 blurred cells)
    {
      const n = 20, sp = 28, P = n * sp, px = 512, c = N.mkCanvas(px, px), g = c.getContext('2d');
      g.fillStyle = '#b9d996'; g.fillRect(0, 0, px, px);
      g.scale(px / P, px / P);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = (i + 0.5 + (hash(i, j, 411) - 0.5) * 0.8) * sp, y = (j + 0.5 + (hash(i, j, 412) - 0.5) * 0.8) * sp;
        const r = 19 * (0.85 + 0.3 * hash(i, j, 5));
        g.globalAlpha = 0.4 + 0.4 * hash(i, j, 6);
        for (const ox of [-P, 0, P]) for (const oy of [-P, 0, P]) g.drawImage(A.blob, x + ox - r, y + oy - r, 2 * r, 2 * r);
      }
      A.blobPat = mips(c);
    }
    // periodic stand-ins for vein meshes that are thinner than a pixel
    A.q5Pat = netTile(16, 330, 0.9, 143, 512, [['rgba(20,50,12,0.2)', 46], ['rgba(150,200,100,0.5)', 18]]);
    A.q4Pat = netTile(8, 820, 0.85, 141, 256, [['rgba(20,50,12,0.25)', 95], ['rgba(160,205,105,0.6)', 36]]);
    A.lens = N.radialSprite(64, [[0, 'rgba(250,255,240,0.55)'], [0.6, 'rgba(240,255,225,0.2)'], [1, 'rgba(240,255,225,0)']]);
  };
  const patCache = new WeakMap();
  function pat(ctx, img) {
    let m = patCache.get(ctx);
    if (!m) { m = new Map(); patCache.set(ctx, m); }
    let p = m.get(img);
    if (!p) { p = ctx.createPattern(img, 'repeat'); m.set(img, p); }
    return p;
  }
  LF.pat = pat;
  // pattern fill with a mip chain so every texture level shows the same thing
  function mips(img) {
    const out = [img];
    let c = img;
    while (c.width > 16) {
      const n = N.mkCanvas(c.width / 2, c.height / 2), g = n.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(c, 0, 0, n.width, n.height);
      out.push(n); c = n;
    }
    return out;
  }
  LF.mips = mips;
  function netTile(n, sp, jit, seed, px, layers) {
    const P = n * sp, grid = new N.JGrid(sp, jit, seed), base = N.JGrid.prototype.site;
    grid.site = function (i, j) {
      const mi = ((i % n) + n) % n, mj = ((j % n) + n) % n, s0 = base.call(this, mi, mj);
      return [s0[0] + (i - mi) * sp, s0[1] + (j - mj) * sp];
    };
    const c = N.mkCanvas(px, px), g = c.getContext('2d');
    g.scale(px / P, px / P);
    const net = netPath(grid, { x0: 0, y0: 0, x1: P, y1: P }, false)[0];
    for (const l of layers) { g.strokeStyle = l[0]; g.lineWidth = l[1]; g.stroke(net); }
    return mips(c);
  }
  function noiseFill(ctx, la, chain, period, alpha, op, sc) {
    let img = chain[chain.length - 1];
    for (const m of chain) if ((period * sc) / m.width >= 0.7) { img = m; break; }
    const k = period / img.width;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = op;
    ctx.scale(k, k);
    ctx.fillStyle = pat(ctx, img);
    ctx.fillRect(la.x0 / k, la.y0 / k, (la.x1 - la.x0) / k, (la.y1 - la.y0) / k);
    ctx.restore();
  }
  function hit(a, b) { return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0; }

  // Voronoi network edges into a path (local coords)
  function netPath(grid, la, veinlets) {
    const p = new Path2D();
    grid.forRange(la.x0 - grid.sp, la.y0 - grid.sp, la.x1 + grid.sp, la.y1 + grid.sp, (i, j) => {
      const c = grid.cell(i, j);
      const Pp = c.P;
      p.moveTo(Pp[0][0], Pp[0][1]);
      for (let k = 1; k < Pp.length; k++) p.lineTo(Pp[k][0], Pp[k][1]);
      p.closePath();
    });
    let vl = null;
    if (veinlets) {
      vl = new Path2D();
      grid.forRange(la.x0 - grid.sp, la.y0 - grid.sp, la.x1 + grid.sp, la.y1 + grid.sp, (i, j) => {
        if (hash(i, j, 61) > 0.62) return;
        const c = grid.cell(i, j);
        const k = Math.floor(hash(i, j, 62) * c.P.length);
        const a = c.P[k], b = c.P[(k + 1) % c.P.length];
        const sx = (a[0] + b[0]) / 2, sy = (a[1] + b[1]) / 2;
        const f = 0.45 + 0.35 * hash(i, j, 63);
        const ex = sx + (c.sx - sx) * f + (hash(i, j, 64) - 0.5) * c.R * 0.4;
        const ey = sy + (c.sy - sy) * f + (hash(i, j, 65) - 0.5) * c.R * 0.4;
        vl.moveTo(sx, sy);
        vl.quadraticCurveTo((sx + ex) / 2 + (hash(i, j, 66) - 0.5) * c.R * 0.3, (sy + ey) / 2, ex, ey);
        if (hash(i, j, 67) < 0.5) {
          vl.moveTo((sx + ex) / 2, (sy + ey) / 2);
          vl.lineTo(ex + (hash(i, j, 68) - 0.5) * c.R * 0.6, ey + (hash(i, j, 69) - 0.5) * c.R * 0.6);
        }
      });
    }
    return [p, vl];
  }

  // ------------------------------------------------------------------
  // Stage A — the real leaf on a wooden table (reflected light)
  // ------------------------------------------------------------------
  function drawTable(ctx, wr, sc) {
    const V = N.V;
    const R = (Math.hypot(V.W, V.H) * 0.6) / V.k0;
    const g = ctx.createRadialGradient(V.C0[0] - V.W * 0.12 / V.k0, V.C0[1] - V.H * 0.18 / V.k0, R * 0.05, V.C0[0], V.C0[1], R);
    g.addColorStop(0, '#ecd5b0');
    g.addColorStop(0.55, '#d6b688');
    g.addColorStop(1, '#a98257');
    ctx.fillStyle = g;
    ctx.fillRect(wr.x0, wr.y0, wr.x1 - wr.x0, wr.y1 - wr.y0);
    if (sc < 0.2) {
      // wood grain: long, nearly parallel fibres that flow together
      const G = 700;
      const k0 = Math.floor(wr.y0 / G) - 4, k1 = Math.floor(wr.y1 / G) + 4;
      const step = Math.max(400, 2.5 / sc);
      for (let k = k0; k <= k1; k++) {
        const h1 = hash(k, 0, 5), h2 = hash(k, 1, 5), h3 = hash(k, 2, 5);
        const base = k * G + (h1 - 0.5) * G * 0.8;
        ctx.beginPath();
        let first = true;
        for (let x = wr.x0 - 2000; x <= wr.x1 + 2000; x += step) {
          const y = base + 1400 * Math.sin(x * 0.000032 + base * 0.00004) + 260 * Math.sin(x * 0.00011 + k * 0.05) + 40 * Math.sin(x * 0.0009 + k * 1.9);
          if (first) { ctx.moveTo(x, y); first = false; } else ctx.lineTo(x, y);
        }
        if (h3 < 0.3) { ctx.lineWidth = 40 + 70 * h1; ctx.strokeStyle = 'rgba(115,72,35,' + (0.16 + 0.16 * h2) + ')'; }
        else if (h3 < 0.75) { ctx.lineWidth = 150 + 500 * h1; ctx.strokeStyle = 'rgba(160,110,62,' + (0.04 + 0.07 * h2) + ')'; }
        else { ctx.lineWidth = 200 + 600 * h1; ctx.strokeStyle = 'rgba(255,240,215,' + (0.05 + 0.07 * h2) + ')'; }
        ctx.stroke();
      }
    }
    const la = wr;
    noiseFill(ctx, la, A.noise, 30000, 0.3, 'soft-light', sc);
    noiseFill(ctx, la, A.noise, 3000, 0.18, 'soft-light', sc);
  }

  LF.drawTable = drawTable;
  // the table as seen at zoom 0 (full screen, device pixels), for the other specimens
  LF.tableCanvas = function (V) {
    const w = Math.ceil(V.W * V.rs), h = Math.ceil(V.H * V.rs);
    if (LF._tc && LF._tc.width === w && LF._tc.height === h) return LF._tc;
    const c = LF._tc || N.mkCanvas(w, h);
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    const sc = V.rs * V.k0;
    g.setTransform(sc, 0, 0, sc, V.rs * V.cx - V.C0[0] * sc, V.rs * V.cy - V.C0[1] * sc);
    const wr = { x0: V.C0[0] - V.cx / V.k0, y0: V.C0[1] - V.cy / V.k0, x1: V.C0[0] + V.cx / V.k0, y1: V.C0[1] + V.cy / V.k0 };
    drawTable(g, wr, sc);
    LF._tc = c;
    return c;
  };
  // screen point -> leaf-local coordinates (for taps on the epidermis)
  LF.toLocal = function (V, wx, wy) {
    const c = Math.cos(-V.theta), s = Math.sin(-V.theta);
    return [c * wx - s * wy + LF.target[0], s * wx + c * wy + LF.target[1]];
  };
  LF.toWorld = function (V, lx, ly) {
    const x = lx - LF.target[0], y = ly - LF.target[1], c = Math.cos(V.theta), s = Math.sin(V.theta);
    return [c * x - s * y, s * x + c * y];
  };
  LF.isStoma = (i, j) => isStoma(i, j);

  function coveredByBlade(la) {
    if (la.x1 - la.x0 > 4000 || la.y1 - la.y0 > 4000) return false;
    const t0 = la.x0 / L, t1 = la.x1 / L;
    if (t0 < 0.02 || t1 > 0.98) return false;
    for (let k = 0; k <= 16; k++) {
      const t = t0 + ((t1 - t0) * k) / 16;
      if (edgeV0(t, 1) - 800 < la.y1 || edgeV0(t, -1) + 800 > la.y0) return false;
    }
    return true;
  }
  function drawLeafA(ctx, wr, sc, lv) {
    const V = N.V;
    const la = N.localAABB(wr, V.theta, LF.target[0], LF.target[1]);
    const covered = coveredByBlade(la); // table and cast shadow hidden under the blade
    if (!covered) drawTable(ctx, wr, sc);
    const sr = LF.shadowR;
    const inShadow = !covered && hit(la, { x0: sr.x, y0: sr.y, x1: sr.x + sr.w, y1: sr.y + sr.h });
    if (!inShadow && !hit(la, LF.bbox)) return;
    ctx.save();
    ctx.rotate(V.theta);
    ctx.translate(-LF.target[0], -LF.target[1]);
    const ll = LF.lightLocal;
    // --- cast shadow on the table
    if (inShadow) ctx.drawImage(LF.shadowC, sr.x, sr.y, sr.w, sr.h);
    if (!hit(la, LF.bbox)) { ctx.restore(); return; }
    // --- petiole
    if (!covered) {
      const g = ctx.createLinearGradient(0, -1200, 0, 1200);
      g.addColorStop(0, '#8fb259');
      g.addColorStop(0.45, '#b9cf7c');
      g.addColorStop(1, '#5f8a35');
      ctx.fillStyle = g;
      ctx.fill(LF.petPath);
    }
    // --- blade
    ctx.save();
    ctx.clip(LF.path);
    const bright = ll[1] < 0 ? -1 : 1; // which half faces the light
    {
      const g = ctx.createLinearGradient(0, -HW, 0, HW);
      const cB = '#4f9137', cM = '#3d7d2c', cD = '#2e6623';
      if (bright < 0) { g.addColorStop(0, '#3f8030'); g.addColorStop(0.3, cB); g.addColorStop(0.5, cM); g.addColorStop(0.72, cD); g.addColorStop(1, '#2a5e20'); }
      else { g.addColorStop(0, '#2a5e20'); g.addColorStop(0.28, cD); g.addColorStop(0.5, cM); g.addColorStop(0.7, cB); g.addColorStop(1, '#3f8030'); }
      ctx.fillStyle = g;
      ctx.fillRect(la.x0, la.y0, la.x1 - la.x0, la.y1 - la.y0);
      const g2 = ctx.createLinearGradient(0, 0, L, 0);
      g2.addColorStop(0, 'rgba(170,185,70,0.35)');
      g2.addColorStop(0.22, 'rgba(160,180,70,0)');
      g2.addColorStop(0.8, 'rgba(10,40,10,0)');
      g2.addColorStop(1, 'rgba(10,40,10,0.25)');
      ctx.fillStyle = g2;
      ctx.fillRect(la.x0, la.y0, la.x1 - la.x0, la.y1 - la.y0);
    }
    // quilted panels between secondaries
    ctx.globalCompositeOperation = 'soft-light';
    for (const side of [1, -1]) {
      const arr = SEC[side];
      for (let i = 0; i < arr.length - 1; i++) {
        for (const s of [0.3, 0.62]) {
          const a = secAt(arr[i], s), b = secAt(arr[i + 1], s);
          const r = Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.75;
          const x = (a[0] + b[0]) / 2 + ll[0] * r * 0.15, y = (a[1] + b[1]) / 2 + ll[1] * r * 0.15;
          if (x + r < la.x0 || x - r > la.x1 || y + r < la.y0 || y - r > la.y1) continue;
          ctx.globalAlpha = 0.55;
          ctx.drawImage(A.puff, x - r, y - r, 2 * r, 2 * r);
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    // mottling
    noiseFill(ctx, la, A.noise, 26000, 0.3, 'soft-light', sc);
    noiseFill(ctx, la, A.noise, 4700, 0.22, 'soft-light', sc);
    noiseFill(ctx, la, A.noiseF, 870, 0.16, 'soft-light', sc);

    // --- veins (fine to coarse) ---
    const vis = (w) => w * sc > 0.12;
    // quinary + veinlets + quaternary networks
    if (vis(18) && 18 * sc < 2) noiseFill(ctx, la, A.q5Pat, 5280, 1, 'source-over', sc);
    else if (vis(18)) {
      const nets = netPath(Q5, la, vis(12));
      ctx.strokeStyle = 'rgba(20,50,12,0.2)';
      ctx.lineWidth = 46; ctx.stroke(nets[0]);
      ctx.strokeStyle = 'rgba(150,200,100,0.5)';
      ctx.lineWidth = 18; ctx.stroke(nets[0]);
      if (nets[1]) { ctx.strokeStyle = 'rgba(140,195,95,0.45)'; ctx.lineWidth = 12; ctx.stroke(nets[1]); }
    }
    if (vis(36) && 36 * sc < 1) noiseFill(ctx, la, A.q4Pat, 6560, 1, 'source-over', sc);
    else if (vis(36)) {
      const n4 = netPath(Q4, la, false)[0];
      ctx.strokeStyle = 'rgba(20,50,12,0.25)';
      ctx.lineWidth = 95; ctx.stroke(n4);
      ctx.strokeStyle = 'rgba(160,205,105,0.6)';
      ctx.lineWidth = 36; ctx.stroke(n4);
    }
    // tertiaries
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(18,45,10,0.25)'; ctx.lineWidth = 170; ctx.stroke(P.ter);
    for (let k = 0; k < 3; k++) { ctx.lineWidth = [170, 130, 90][k]; ctx.stroke(P.inter[k]); }
    ctx.lineWidth = 66;
    ctx.strokeStyle = 'rgba(150,196,95,0.85)'; ctx.lineWidth = 66; ctx.stroke(P.ter);
    for (let k = 0; k < 3; k++) { ctx.lineWidth = [72, 50, 30][k]; ctx.stroke(P.inter[k]); }
    // secondaries
    ctx.fillStyle = 'rgba(16,40,8,0.28)'; ctx.fill(P.secGroove);
    ctx.fillStyle = '#b3cf73'; ctx.fill(P.secBody);
    ctx.fillStyle = 'rgba(245,255,210,0.55)'; ctx.fill(P.secHi);
    // midrib
    ctx.fillStyle = 'rgba(16,40,8,0.3)'; ctx.fill(P.midGroove);
    ctx.fillStyle = '#cbdc8c'; ctx.fill(P.midBody);
    ctx.fillStyle = 'rgba(90,120,40,0.45)'; ctx.fill(P.midSh);
    ctx.fillStyle = 'rgba(250,255,225,0.7)'; ctx.fill(P.midHi);

    // --- epidermal cells as tiny glossy bumps
    const cellPx = 52 * sc;
    if (cellPx < 9) {
      if (cellPx > 0.6) noiseFill(ctx, la, A.bumpPat, 416, 0.7, 'overlay', sc);
    } else {
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.7;
      const st = [];
      const r = 52 * 0.62;
      EPI.forRange(la.x0 - 60, la.y0 - 60, la.x1 + 60, la.y1 + 60, (i, j) => {
        const s0 = EPI.site(i, j);
        ctx.drawImage(A.bump, s0[0] - r, s0[1] - r, 2 * r, 2 * r);
        if (isStoma(i, j)) st.push([i, j, s0]);
      });
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      const ea = smooth(14, 26, cellPx);
      if (ea > 0.04) {
        const edges = new Path2D();
        EPI.forRange(la.x0 - 60, la.y0 - 60, la.x1 + 60, la.y1 + 60, (i, j) => {
          const Pp = EPI.cell(i, j).P;
          edges.moveTo(Pp[0][0], Pp[0][1]);
          for (let k = 1; k < Pp.length; k++) edges.lineTo(Pp[k][0], Pp[k][1]);
          edges.closePath();
        });
        ctx.strokeStyle = 'rgba(20,55,12,' + 0.28 * ea + ')';
        ctx.lineWidth = 2.4;
        ctx.stroke(edges);
      }
      for (const s1 of st) {
        const p = s1[2], ang = hash(s1[0], s1[1], 98) * Math.PI;
        ctx.save();
        ctx.translate(p[0], p[1]); ctx.rotate(ang);
        ctx.fillStyle = 'rgba(200,235,160,0.25)';
        ctx.beginPath(); ctx.ellipse(0, 0, 12, 9.5, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(15,40,10,0.35)';
        ctx.beginPath(); ctx.ellipse(0, 0, 7, 1.6, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }

    // sheen (waxy cuticle)
    {
      const sl = V.sheenLocal, r = L * 0.45;
      const g = ctx.createRadialGradient(sl[0], sl[1], 0, sl[0], sl[1], r);
      g.addColorStop(0, 'rgba(255,255,240,0.2)');
      g.addColorStop(0.5, 'rgba(255,255,240,0.07)');
      g.addColorStop(1, 'rgba(255,255,240,0)');
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = g;
      ctx.fillRect(la.x0, la.y0, la.x1 - la.x0, la.y1 - la.y0);
      ctx.globalCompositeOperation = 'source-over';
    }
    // margin rim
    ctx.strokeStyle = 'rgba(25,55,15,0.5)';
    ctx.lineWidth = 170; ctx.stroke(LF.path);
    ctx.strokeStyle = 'rgba(200,228,140,0.4)';
    ctx.lineWidth = 55; ctx.stroke(LF.path);
    ctx.restore(); // clip
    ctx.restore();
  }
  LF.drawA = drawLeafA;

  // ------------------------------------------------------------------
  // Stage C — bright-field microscope view of the epidermis
  // ------------------------------------------------------------------
  function wavyEdge(p, ax, ay, bx, by, h1, h2) {
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    if (len < 0.5) { p.moveTo(ax, ay); p.lineTo(bx, by); return; }
    const nx = -dy / len, ny = dx / len;
    const m = Math.max(1, Math.round((len / 13) * (0.8 + 0.5 * h1)));
    const amp = Math.min(len * 0.2, 4.6) * (0.55 + 0.7 * h2);
    const segs = Math.max(4, m * 5);
    p.moveTo(ax, ay);
    for (let k = 1; k <= segs; k++) {
      const s = k / segs;
      const w = Math.sin(Math.PI * m * s) * amp * Math.pow(Math.sin(Math.PI * s), 0.5);
      p.lineTo(ax + dx * s + nx * w, ay + dy * s + ny * w);
    }
  }

  function drawStoma(ctx, c, i, j, sc) {
    const ang = hash(i, j, 98) * Math.PI;
    const a = 12 * (0.9 + 0.22 * hash(i, j, 97)), b = a * 0.78;
    ctx.save();
    ctx.translate(c.sx, c.sy);
    ctx.rotate(ang);
    // guard cells
    const g = ctx.createRadialGradient(-a * 0.2, -b * 0.3, 1, 0, 0, a * 1.1);
    g.addColorStop(0, '#d8f0b0');
    g.addColorStop(1, '#9fcf78');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 0, a, b, 0, 0, TAU); ctx.fill();
    // chloroplasts in guard cells
    ctx.fillStyle = '#4c9a36';
    for (let side = -1; side <= 1; side += 2) {
      for (let k = 0; k < 5; k++) {
        const u = -0.62 + k * 0.31;
        const x = u * a, y = side * b * (0.55 - 0.12 * Math.abs(u));
        ctx.beginPath(); ctx.ellipse(x, y, 1.6, 1.2, 0.3 * side, 0, TAU); ctx.fill();
      }
    }
    // thickened ventral walls + pore
    const pl = a * 0.64, pw = 2.0;
    ctx.beginPath();
    ctx.moveTo(-pl, 0); ctx.quadraticCurveTo(0, -pw * 2.2, pl, 0); ctx.quadraticCurveTo(0, pw * 2.2, -pl, 0);
    ctx.fillStyle = 'rgba(236,250,220,0.95)'; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-pl * 0.9, 0); ctx.quadraticCurveTo(0, -pw, pl * 0.9, 0); ctx.quadraticCurveTo(0, pw, -pl * 0.9, 0);
    ctx.fillStyle = '#34512a'; ctx.fill();
    // polar walls
    ctx.strokeStyle = 'rgba(45,75,35,0.8)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-pl, 0); ctx.lineTo(-a, 0); ctx.moveTo(pl, 0); ctx.lineTo(a, 0); ctx.stroke();
    // outline
    ctx.strokeStyle = 'rgba(245,255,230,0.5)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(0, 0, a, b, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(40,70,30,0.9)'; ctx.lineWidth = 1.7; ctx.stroke();
    ctx.restore();
  }

  function drawEpiC(ctx, wr, sc, lv) {
    const V = N.V;
    ctx.save();
    ctx.rotate(V.theta);
    ctx.translate(-LF.target[0], -LF.target[1]);
    const la = N.localAABB(wr, V.theta, LF.target[0], LF.target[1]);
    // out-of-focus palisade layer beneath (periodic blurred texture)
    noiseFill(ctx, la, A.blobPat, 560, 1, 'source-over', sc);
    noiseFill(ctx, la, A.noise, 1500, 0.3, 'soft-light', sc);
    noiseFill(ctx, la, A.noise, 9000, 0.3, 'soft-light', sc);
    // out-of-focus veins (soft lighter channels)
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const n4 = netPath(Q4, la, false)[0];
    const n5 = netPath(Q5, la, false)[0];
    for (const w of [150, 105, 70, 40]) { ctx.strokeStyle = 'rgba(236,250,206,0.09)'; ctx.lineWidth = w; ctx.stroke(n4); }
    for (const w of [70, 45, 25]) { ctx.strokeStyle = 'rgba(236,250,210,0.08)'; ctx.lineWidth = w; ctx.stroke(n5); }
    for (const w of [320, 220, 140]) { ctx.strokeStyle = 'rgba(240,252,214,0.1)'; ctx.lineWidth = w; ctx.stroke(P.ter); }
    // epidermal pavement cells
    const walls = new Path2D();
    const st = [];
    const nuc = [];
    EPI.forRange(la.x0 - 60, la.y0 - 60, la.x1 + 60, la.y1 + 60, (i, j) => {
      const c = EPI.cell(i, j);
      const r = c.R * 0.95;
      ctx.globalAlpha = 0.5;
      ctx.drawImage(A.lens, c.sx - r, c.sy - r, 2 * r, 2 * r);
      const Pp = c.P, Lb = c.Lb;
      for (let k = 0; k < Pp.length; k++) {
        const nb = N.JGrid.nbOf(i, j, Lb[k]);
        if (nb[0] < i || (nb[0] === i && nb[1] < j)) continue;
        const a = Pp[k], b = Pp[(k + 1) % Pp.length];
        const lo = Math.min(i * 100003 + j, nb[0] * 100003 + nb[1]), hi = Math.max(i * 100003 + j, nb[0] * 100003 + nb[1]);
        wavyEdge(walls, a[0], a[1], b[0], b[1], hash(lo, hi, 71), hash(lo, hi, 72));
      }
      if (isStoma(i, j)) st.push([c, i, j]);
      else if (hash(i, j, 81) < 0.35) nuc.push(c);
    });
    ctx.globalAlpha = 1;
    // faint nuclei
    if (sc * 52 > 40) {
      ctx.fillStyle = 'rgba(120,140,105,0.22)';
      ctx.strokeStyle = 'rgba(70,95,60,0.3)';
      ctx.lineWidth = 0.7;
      for (const c of nuc) {
        const x = c.sx + (hash(c.i, c.j, 82) - 0.5) * c.R * 0.6, y = c.sy + (hash(c.i, c.j, 83) - 0.5) * c.R * 0.6;
        ctx.beginPath(); ctx.ellipse(x, y, 4, 3.3, hash(c.i, c.j, 84) * 3, 0, TAU); ctx.fill(); ctx.stroke();
      }
    }
    ctx.strokeStyle = 'rgba(246,255,232,0.5)'; ctx.lineWidth = 4.6; ctx.stroke(walls);
    ctx.strokeStyle = 'rgba(40,72,32,0.82)'; ctx.lineWidth = Math.max(1.5, 0.9 / sc); ctx.stroke(walls);
    for (const s of st) drawStoma(ctx, s[0], s[1], s[2], sc);
    ctx.restore();
  }
  LF.drawC = drawEpiC;
})();
