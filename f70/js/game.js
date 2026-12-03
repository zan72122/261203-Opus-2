/* f70 金継ぎ — 本体（状態遷移・入力・描画）
   流れ: intro → assemble（かけらを合わせる）→ joined → lacquer（漆）
         → brush（金粉を掃く）→ flash（稲妻のように光る）→ after（余韻）→ outro → 次の器 */
(function () {
  'use strict';
  const F = window.F70, A = F.Audio;
  const TAU = Math.PI * 2;
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d', { alpha: false });
  const QS = new URLSearchParams(location.search);

  const WC = [0.03, 0.018, 0.012, 0.0075]; // 線の太さ（器半径=1）
  const BRUSH_R = 0.19;
  const FRONT_SPEED = 1.7;

  let W = 0, H = 0, pr = 1;
  let bg = null, bgDim = null;
  const SPR = {};
  const DIM_MAX = 0.5;

  const G = (F.G = {
    seed: QS.has('seed') ? parseInt(QS.get('seed'), 10) || 1 : 1 + ((Math.random() * 1e6) | 0),
    pal: QS.has('pal') ? Math.abs(parseInt(QS.get('pal'), 10) || 0) % F.PALETTES.length : 0,
    t: 0, phase: 'boot', pt: 0,
    R0: 100, bc: { x: 0, y: 0 }, zoom: 1, zoomTo: 1, zoomRate: 1,
    geo: null, tex: null, pieces: [], strands: [], chip: null, specks: [],
    paths: null, pathsDirty: true,
    fronts: [], parts: [], motes: [], sched: [],
    lastInput: 0, lacFront: -1, coverage: 0, totLen: 1, maxD0: 1, lastLit: -9, lastChime: -9,
    brush: { x: 0, y: 0, tx: 0, ty: 0, vx: 0, tilt: 0, on: false, press: 0, vis: 0 },
    brushT0: 0, demo: null, hint: 0, hintPiece: null,
    flashT0: 0, flashSp: 1, bloom: 0, dim: 0, fade: 1, beamA: 0, lightAz: F.BOWL_LIGHT.az,
    nextStar: 0, perf: { n: 0, sum: 0, max: 0, bakeMs: 0, tableMs: 0 },
  });
  const ptrs = new Map();
  // 筆の通り道に残る金粉のもや（器座標 [-1,1] を HZ px に）
  const HZ = 320;
  let haze = null, hazeG = null, hazeAmt = 0;

  // ---------------- レイアウト ----------------
  function layout() {
    W = Math.max(320, window.innerWidth);
    H = Math.max(320, window.innerHeight);
    const dpr = window.devicePixelRatio || 1;
    pr = Math.min(dpr, 2);
    const BUDGET = 4.2e6; // 描画ピクセル数の上限（iPad Pro 12.9" では約1.7倍に抑える）
    if (W * H * pr * pr > BUDGET) pr = Math.sqrt(BUDGET / (W * H));
    cv.width = Math.round(W * pr);
    cv.height = Math.round(H * pr);
    cv.style.width = W + 'px';
    cv.style.height = H + 'px';
    const m = Math.min(W, H);
    G.R0 = m * 0.25;
    G.bc.x = W / 2;
    G.bc.y = H / 2 + m * 0.01;
    const t0 = performance.now();
    bg = F.bakeTable(W, H, Math.min(1, pr), 7);
    if (bgDim) { bgDim.width = 0; bgDim.height = 0; }
    bgDim = null;
    G.perf.tableMs = Math.round(performance.now() - t0);
    if (G.pieces.length) computeScatter();
  }

  function texSize() {
    const want = 2 * G.R0 * 1.34 * pr;
    return want > 900 ? 1024 : want > 640 ? 768 : 512;
  }

  // ---------------- 新しい器 ----------------
  // Safari は不要になったキャンバスのメモリをすぐ返さないので、大きさ0にして解放する
  function releaseCanvases() {
    const free = (c) => { if (c) { c.width = 0; c.height = 0; } };
    if (G.tex) { free(G.tex.canvas); free(G.tex.flat); }
    for (const p of G.pieces) { free(p.sprite); free(p.spriteIn); free(p.side); free(p.shadow); }
  }

  function newGame(seed, pal) {
    releaseCanvases();
    G.seed = seed;
    G.pal = pal;
    const t0 = performance.now();
    G.geo = F.makeGeometry(seed);
    G.tex = F.bakeBowl(texSize(), F.PALETTES[pal], seed, G.geo);
    const spr = F.bakePieces(G.tex, G.geo);
    G.perf.bakeMs = Math.round(performance.now() - t0);
    G.pieces = G.geo.pieces.map((pc, i) => Object.assign({}, pc, spr[i], {
      id: i, state: 'scattered', x: 0, y: 0, rot: 0, ft: 0, landT: -9, sx: 0, sy: 0, srot: 0,
    }));
    G.strands = prepStrands(G.geo);
    const cs = G.strands[G.geo.chip.strand];
    const chipPath = new Path2D();
    G.geo.chip.fill.forEach((p, i) => (i ? chipPath.lineTo(p[0], p[1]) : chipPath.moveTo(p[0], p[1])));
    chipPath.closePath();
    G.chip = {
      path: chipPath, center: G.geo.chip.center, lit: -1,
      d0: cs.d0[cs.n - 1] + 0.05, inner: G.geo.chip.inner,
    };
    makeSpecks();
    G.fronts = []; G.parts = []; G.sched = []; G.motes = [];
    G.paths = null; G.pathsDirty = true;
    G.lacFront = -1; G.coverage = 0; G.demo = null; G.hint = 0;
    G.bloom = 0; G.dim = 0; G.beamA = 0;
    G.zoom = G.zoomTo = 1;
    G.brush.vis = 0; G.brush.on = false;
    if (!haze) { haze = F.mkCanvas(HZ, HZ); hazeG = haze.getContext('2d'); }
    hazeG.clearRect(0, 0, HZ, HZ);
    hazeAmt = 0;
    computeScatter();
    setPhase('intro');
  }

  function prepStrands(geo) {
    const S = geo.strands.map((s, idx) => {
      const n = s.pts.length;
      const xy = new Float32Array(n * 2);
      s.pts.forEach((p, i) => { xy[2 * i] = p[0]; xy[2 * i + 1] = p[1]; });
      const seg = new Float32Array(n - 1), dir = new Float32Array((n - 1) * 2);
      let len = 0;
      for (let i = 0; i < n - 1; i++) {
        const dx = xy[2 * i + 2] - xy[2 * i], dy = xy[2 * i + 3] - xy[2 * i + 1];
        const L = Math.hypot(dx, dy) || 1e-6;
        seg[i] = L; dir[2 * i] = dx / L; dir[2 * i + 1] = dy / L; len += L;
      }
      const cls = new Uint8Array(n - 1);
      for (let k = 0; k < n - 1; k++) cls[k] = s.kind === 0 ? 0 : 1 + Math.min(2, Math.floor((3 * k) / (n - 1)));
      return {
        idx, n, xy, seg, dir, cls, len, kind: s.kind, parent: s.parent, at: s.at, hub: s.hub, chip: s.chip,
        lit: new Float64Array(n).fill(-1), d0: new Float32Array(n), childAt: {},
      };
    });
    for (const s of S) {
      if (s.parent >= 0) (S[s.parent].childAt[s.at] = S[s.parent].childAt[s.at] || []).push(s);
    }
    // 衝撃点からの道のり（稲妻が走る順番）
    for (const s of S) {
      const base = s.parent < 0 ? 0 : S[s.parent].d0[s.at];
      s.d0[0] = base;
      for (let k = 1; k < s.n; k++) s.d0[k] = s.d0[k - 1] + s.seg[k - 1];
    }
    G.totLen = S.reduce((a, s) => a + s.len, 0);
    G.maxD0 = S.reduce((a, s) => Math.max(a, s.d0[s.n - 1]), 0);
    return S;
  }

  function makeSpecks() {
    const rnd = F.mulberry(G.seed + 99);
    G.specks = [];
    for (let i = 0; i < 260; i++) {
      let x = rnd() * G.totLen, s = 0;
      while (s < G.strands.length - 1 && x > G.strands[s].len) { x -= G.strands[s].len; s++; }
      const st = G.strands[s];
      const k = Math.min(st.n - 2, Math.floor(rnd() * (st.n - 1)));
      const w = WC[st.cls[k]] * 0.4 * (rnd() * 2 - 1);
      const t = rnd();
      G.specks.push({
        s: st, k,
        x: st.xy[2 * k] + (st.xy[2 * k + 2] - st.xy[2 * k]) * t - st.dir[2 * k + 1] * w,
        y: st.xy[2 * k + 1] + (st.xy[2 * k + 3] - st.xy[2 * k + 1]) * t + st.dir[2 * k] * w,
        ph: rnd() * TAU, sp: 1.5 + rnd() * 3,
      });
    }
  }

  // ---------------- かけらの散らばり ----------------
  function computeScatter() {
    const R0 = G.R0, cx = G.bc.x, cy = G.bc.y;
    const rnd = F.mulberry(G.seed * 31 + 7);
    const ps = G.pieces;
    for (const p of ps) {
      let a = Math.atan2(p.cy, p.cx);
      if (Math.hypot(p.cx, p.cy) < 0.1) a = rnd() * TAU;
      a += (rnd() - 0.5) * 0.3;
      const D = R0 * 1.05 + p.ext * R0 * 0.9;
      p.sx = cx + Math.cos(a) * D * (W > H ? 1.3 : 1);
      p.sy = cy + Math.sin(a) * D * (H > W ? 1.2 : 1);
      p.srot = (rnd() * 2 - 1) * 0.65;
    }
    for (let it = 0; it < 80; it++) {
      for (let i = 0; i < ps.length; i++) {
        const a = ps[i], ea = a.ext * R0 * 0.8;
        for (let j = i + 1; j < ps.length; j++) {
          const b = ps[j], eb = b.ext * R0 * 0.8;
          let dx = b.sx - a.sx, dy = b.sy - a.sy;
          const d = Math.hypot(dx, dy) || 0.01;
          if (d < ea + eb) {
            const push = (ea + eb - d) * 0.5;
            dx /= d; dy /= d;
            a.sx -= dx * push; a.sy -= dy * push; b.sx += dx * push; b.sy += dy * push;
          }
        }
        const dx = a.sx - cx, dy = a.sy - cy, d = Math.hypot(dx, dy) || 0.01;
        const need = R0 * 0.98 + ea * 0.85;
        if (d < need) { const push = (need - d) * 0.5; a.sx += (dx / d) * push; a.sy += (dy / d) * push; }
        const mx = a.ext * R0 * 0.72 + 6;
        a.sx = F.clamp(a.sx, mx, W - mx);
        a.sy = F.clamp(a.sy, mx, H - mx);
      }
    }
    for (const p of ps) if (p.state === 'scattered') { p.x = p.sx; p.y = p.sy; p.rot = p.srot; }
    makeCrumbs(rnd);
  }

  // 割れたときに飛んだ小さな破片と粉（触れない飾り）
  function makeCrumbs(rnd) {
    const R0 = G.R0, pal = F.PALETTES[G.pal];
    G.crumbs = [];
    for (let i = 0; i < 9; i++) {
      const p = G.pieces[Math.floor(rnd() * G.pieces.length)];
      const a = rnd() * TAU, d = p.ext * R0 * (0.75 + rnd() * 0.5);
      const x = p.sx + Math.cos(a) * d, y = p.sy + Math.sin(a) * d;
      if (Math.hypot(x - G.bc.x, y - G.bc.y) < R0 * 1.12 || x < 10 || y < 10 || x > W - 10 || y > H - 10) continue;
      const sz = R0 * (0.022 + rnd() * 0.04);
      const n = 4 + Math.floor(rnd() * 3);
      const pts = [];
      for (let k = 0; k < n; k++) {
        const t = (k / n) * TAU + rnd() * 0.5;
        const r = sz * (0.55 + rnd() * 0.6);
        pts.push([x + Math.cos(t) * r, y + Math.sin(t) * r]);
      }
      const m = 0.55 + rnd() * 0.4;
      const col = pal.mid.map((c, j) => Math.round(Math.min(255, (c * 0.6 + pal.thin[j] * 0.4) * m)));
      G.crumbs.push({ pts, sz, col: `rgb(${col[0]},${col[1]},${col[2]})` });
    }
    G.grains = [];
    for (let i = 0; i < 26; i++) {
      const p = G.pieces[Math.floor(rnd() * G.pieces.length)];
      const a = rnd() * TAU, d = p.ext * R0 * (0.4 + rnd() * 0.9);
      G.grains.push([p.sx + Math.cos(a) * d, p.sy + Math.sin(a) * d, 0.6 + rnd() * 1.3]);
    }
  }

  function drawCrumbs() {
    const ph = PH_ORDER[G.phase];
    const a = ph <= 3 ? 1 : ph === 4 ? Math.max(0, 1 - G.pt / 1.2) : 0;
    if (a <= 0 || !G.crumbs) return;
    ctx.globalAlpha = a;
    const path = (pts, dx, dy) => {
      ctx.beginPath();
      pts.forEach((q, i) => (i ? ctx.lineTo(q[0] + dx, q[1] + dy) : ctx.moveTo(q[0] + dx, q[1] + dy)));
      ctx.closePath();
    };
    for (const c of G.crumbs) {
      const o = c.sz * 0.35;
      ctx.fillStyle = 'rgba(0,0,0,0.32)'; path(c.pts, o * 1.2, o * 1.6); ctx.fill();
      ctx.fillStyle = 'rgb(160,130,100)'; path(c.pts, 0, o * 0.8); ctx.fill();
      ctx.fillStyle = c.col; path(c.pts, 0, 0); ctx.fill();
      ctx.strokeStyle = 'rgba(230,205,170,0.7)'; ctx.lineWidth = 1; ctx.stroke();
    }
    ctx.fillStyle = 'rgba(205,180,150,0.55)';
    ctx.beginPath();
    for (const g of G.grains) ctx.rect(g[0], g[1], g[2], g[2]);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // ---------------- 状態遷移 ----------------
  function setPhase(p) {
    G.phase = p;
    G.pt = 0;
    G.pathsDirty = true;
    if (p === 'assemble') G.lastInput = G.t;
    if (p === 'joined') { A.join(); G.zoomTo = 1.15; G.zoomRate = 1.4; }
    if (p === 'lacquer') A.lacquer();
    if (p === 'brush') {
      G.brushT0 = G.t;
      G.lastInput = G.t;
      G.brush.x = G.bc.x + G.R0 * 2.4;
      G.brush.y = G.bc.y + G.R0 * 0.9;
      G.brush.vis = 0;
      A.brushStart();
    }
    if (p === 'after') { G.zoomTo = 1.3; G.zoomRate = 0.4; initMotes(); }
  }

  function placedFrac() {
    let a = 0, t = 0;
    for (const p of G.pieces) { t += p.area; if (p.state === 'placed') a += p.area; }
    return t ? a / t : 0;
  }

  function launch(p) {
    p.state = 'flying';
    p.ft = 0;
    p.fx = p.x; p.fy = p.y; p.frot = p.rot;
    const hx = G.bc.x + p.cx * G.R0, hy = G.bc.y + p.cy * G.R0;
    p.fdur = 0.55 + Math.min(0.35, Math.hypot(hx - p.x, hy - p.y) / (G.R0 * 6));
    A.whoosh();
  }

  function flyState(p) {
    const t = p.ft, e = F.easeInOut(t);
    const hx = G.bc.x + p.cx * G.R0, hy = G.bc.y + p.cy * G.R0;
    const mx = (p.fx + hx) / 2, my = (p.fy + hy) / 2 - G.R0 * 0.35;
    const u = 1 - e;
    return {
      x: u * u * p.fx + 2 * u * e * mx + e * e * hx,
      y: u * u * p.fy + 2 * u * e * my + e * e * hy,
      rot: p.frot * (1 - F.easeOut(t)),
      lift: Math.sin(Math.PI * t),
    };
  }

  // ---------------- 金の伝わり ----------------
  function dmax() { return 0.5 + Math.max(0, G.t - G.brushT0 - 8) * 0.08; }

  function spawnFront(s, k, dir, budget) {
    if (budget <= 0 || G.fronts.length > 48) return;
    const nk = k + dir;
    if (nk < 0 || nk >= s.n || s.lit[nk] >= 0) return;
    G.fronts.push({ s, k, dir, acc: 0, budget });
  }

  function onIgnite(s, k, budget) {
    const now = G.t;
    G.lastLit = now;
    if (k === 0) {
      if (s.hub) {
        for (const o of G.strands) {
          if (o.hub && o !== s && o.lit[0] < 0) { o.lit[0] = now; spawnFront(o, 0, 1, budget); }
        }
      } else if (s.parent >= 0) {
        const p = G.strands[s.parent];
        if (p.lit[s.at] < 0) {
          p.lit[s.at] = now;
          onIgnite(p, s.at, budget);
          spawnFront(p, s.at, 1, budget);
          spawnFront(p, s.at, -1, budget);
        }
      }
    }
    const ch = s.childAt[k];
    if (ch) for (const c of ch) if (c.lit[0] < 0) { c.lit[0] = now; spawnFront(c, 0, 1, budget); }
    if (s.chip && k === s.n - 1) igniteChip();
  }

  function igniteChip() {
    if (G.chip.lit >= 0) return;
    G.chip.lit = G.t;
    G.lastLit = G.t;
    const c = G.chip.center;
    burstStars(G.bc.x + c[0] * G.R0, G.bc.y + c[1] * G.R0, 5);
  }

  function applyBrush(x0, y0, x1, y1) {
    const R0 = G.R0;
    const ax = (x0 - G.bc.x) / R0, ay = (y0 - G.bc.y) / R0;
    const bx = (x1 - G.bc.x) / R0, by = (y1 - G.bc.y) / R0;
    if (Math.min(Math.hypot(ax, ay), Math.hypot(bx, by)) > 1.25 && Math.hypot(bx - ax, by - ay) < 0.3) return;
    const rr = BRUSH_R * BRUSH_R, now = G.t, D = dmax();
    let newly = 0;
    for (const s of G.strands) {
      const xy = s.xy, lit = s.lit;
      let any = false;
      for (let k = 0; k < s.n; k++) {
        if (lit[k] >= 0) continue;
        if (F.distToSeg2(xy[2 * k], xy[2 * k + 1], ax, ay, bx, by) < rr) {
          lit[k] = now; any = true; newly++;
        }
      }
      if (!any) continue;
      for (let k = 0; k < s.n; k++) {
        if (lit[k] !== now) continue;
        onIgnite(s, k, D);
        if (k > 0 && lit[k - 1] < 0) spawnFront(s, k, -1, D);
        if (k < s.n - 1 && lit[k + 1] < 0) spawnFront(s, k, 1, D);
      }
    }
    const c = G.chip.center;
    if (G.chip.lit < 0 && F.distToSeg2(c[0], c[1], ax, ay, bx, by) < (BRUSH_R + 0.05) * (BRUSH_R + 0.05)) {
      igniteChip(); newly++;
    }
    if (newly) {
      G.pathsDirty = true;
      if (now - G.lastChime > 0.16) { G.lastChime = now; A.ignite(G.coverage); }
    }
  }

  // 線から少し外れたタップでも、近くのひびに金を走らせる
  function tapAssist(x, y) {
    const lx = (x - G.bc.x) / G.R0, ly = (y - G.bc.y) / G.R0;
    if (Math.hypot(lx, ly) > 1.15) return;
    let best = null, bk = 0, bd = 0.5 * 0.5;
    for (const s of G.strands) {
      for (let k = 0; k < s.n; k++) {
        const dx = s.xy[2 * k] - lx, dy = s.xy[2 * k + 1] - ly;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = s; bk = k; }
      }
    }
    if (!best || Math.sqrt(bd) < BRUSH_R * 0.9 || best.lit[bk] >= 0) return;
    const D = dmax();
    best.lit[bk] = G.t;
    onIgnite(best, bk, D);
    spawnFront(best, bk, -1, D);
    spawnFront(best, bk, 1, D);
    G.pathsDirty = true;
    if (G.t - G.lastChime > 0.16) { G.lastChime = G.t; A.ignite(G.coverage); }
  }

  function updateFronts(dt) {
    const now = G.t;
    let any = false;
    for (const f of G.fronts) {
      let move = FRONT_SPEED * dt;
      f.dead = false;
      while (move > 0) {
        const s = f.s, nk = f.k + f.dir;
        if (nk < 0 || nk >= s.n || s.lit[nk] >= 0) { f.dead = true; break; }
        const L = s.seg[Math.min(f.k, nk)];
        if (f.acc + move < L) { f.acc += move; break; }
        move -= L - f.acc;
        f.acc = 0;
        f.k = nk;
        f.budget -= L;
        s.lit[nk] = now;
        any = true;
        onIgnite(s, nk, f.budget);
        if (f.budget <= 0) { f.dead = true; break; }
      }
      if (!f.dead && Math.random() < 0.35) {
        const p = frontPos(f);
        addPart({
          x: G.bc.x + p[0] * G.R0, y: G.bc.y + p[1] * G.R0,
          vx: (Math.random() - 0.5) * 90, vy: (Math.random() - 0.5) * 90,
          life: 0.35, max: 0.35, size: 5 + Math.random() * 6, kind: 1,
        });
      }
    }
    G.fronts = G.fronts.filter((f) => !f.dead);
    if (any) G.pathsDirty = true;
  }

  function frontPos(f) {
    const s = f.s, nk = f.k + f.dir;
    const L = s.seg[Math.min(f.k, Math.max(0, Math.min(s.n - 1, nk)))] || 1;
    const t = nk >= 0 && nk < s.n ? f.acc / L : 0;
    const j = nk >= 0 && nk < s.n ? nk : f.k;
    return [s.xy[2 * f.k] + (s.xy[2 * j] - s.xy[2 * f.k]) * t, s.xy[2 * f.k + 1] + (s.xy[2 * j + 1] - s.xy[2 * f.k + 1]) * t];
  }

  function updateCoverage() {
    const now = G.t;
    let lit = 0;
    for (const s of G.strands) {
      for (let k = 0; k < s.n - 1; k++) {
        const a = s.lit[k], b = s.lit[k + 1];
        if (a >= 0 && b >= 0 && a <= now && b <= now) lit += s.seg[k];
      }
    }
    G.coverage = lit / G.totLen;
  }

  function startFlash() {
    const now = G.t;
    const sp = (G.maxD0 + 0.1) / 1.3;
    G.flashSp = sp;
    G.flashT0 = now;
    for (const s of G.strands) for (let k = 0; k < s.n; k++) if (s.lit[k] < 0) s.lit[k] = now + s.d0[k] / sp;
    if (G.chip.lit < 0) G.chip.lit = now + G.chip.d0 / sp;
    G.fronts.length = 0;
    G.demo = null;
    G.sched = [];
    const rnd = F.mulberry(G.seed + 5);
    for (let i = 0; i < 44; i++) {
      const s = G.strands[Math.floor(rnd() * G.strands.length)];
      const k = Math.floor(rnd() * s.n);
      G.sched.push({ t: now + s.d0[k] / sp, x: s.xy[2 * k], y: s.xy[2 * k + 1] });
    }
    A.brushStop();
    A.flash();
    setPhase('flash');
  }

  // 手本の動き（しばらく触られないとき）
  function makeDemo() {
    const cand = [];
    for (const s of G.strands) {
      if (s.kind !== 0) continue;
      for (let k = 2; k < s.n - 2; k += 3) if (s.lit[k] < 0) cand.push([s, k]);
    }
    if (!cand.length) return null;
    const [s, k] = cand[Math.floor(Math.random() * cand.length)];
    const x = s.xy[2 * k], y = s.xy[2 * k + 1];
    const kk = Math.min(s.n - 2, k);
    let dx = s.dir[2 * kk], dy = s.dir[2 * kk + 1];
    const R0 = G.R0;
    const p0 = [x - dx * 0.32, y - dy * 0.32], p1 = [x + dx * 0.32, y + dy * 0.32];
    const clampR = (p) => { const r = Math.hypot(p[0], p[1]); return r > 0.95 ? [p[0] * 0.95 / r, p[1] * 0.95 / r] : p; };
    const a = clampR(p0), b = clampR(p1);
    return {
      t: 0, dur: 2.6,
      x0: G.bc.x + a[0] * R0, y0: G.bc.y + a[1] * R0,
      x1: G.bc.x + b[0] * R0, y1: G.bc.y + b[1] * R0,
      on: false,
    };
  }

  // ---------------- 粒子 ----------------
  function addPart(o) { if (G.parts.length < 420) G.parts.push(o); }

  function burstStars(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = 20 + Math.random() * 60;
      addPart({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.7 + Math.random() * 0.5, max: 1.2,
        size: 16 + Math.random() * 22, kind: 2, rot: Math.random() * TAU,
      });
    }
  }

  function stampHaze(x0, y0, x1, y1) {
    const R0 = G.R0, k = HZ / 2.2;
    const ax = ((x0 - G.bc.x) / R0 + 1.1) * k, ay = ((y0 - G.bc.y) / R0 + 1.1) * k;
    const bx = ((x1 - G.bc.x) / R0 + 1.1) * k, by = ((y1 - G.bc.y) / R0 + 1.1) * k;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (0.04 * k)));
    const rad = 0.11 * k;
    for (let i = 0; i < n; i++) {
      const t = (i + 1) / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      const g = hazeG.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, 'rgba(236,190,84,0.075)');
      g.addColorStop(1, 'rgba(236,190,84,0)');
      hazeG.fillStyle = g;
      hazeG.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    hazeAmt = 1;
  }

  function drawHaze(dt) {
    if (hazeAmt <= 0) return;
    // ゆっくり拭き取られる
    hazeG.globalCompositeOperation = 'destination-out';
    hazeG.fillStyle = `rgba(0,0,0,${Math.min(1, dt * (G.phase === 'brush' ? 0.45 : 1.6))})`;
    hazeG.fillRect(0, 0, HZ, HZ);
    hazeG.globalCompositeOperation = 'source-over';
    if (G.phase !== 'brush') hazeAmt -= dt * 0.5;
    const R0 = G.R0;
    ctx.save();
    ctx.beginPath();
    ctx.arc(G.bc.x, G.bc.y, R0 * 0.998, 0, TAU);
    ctx.clip();
    ctx.drawImage(haze, G.bc.x - 1.1 * R0, G.bc.y - 1.1 * R0, 2.2 * R0, 2.2 * R0);
    ctx.restore();
  }

  function emitDust(x, y, speed) {
    const n = Math.min(5, 1 + Math.floor(speed / 5));
    const R0 = G.R0;
    for (let i = 0; i < n; i++) {
      addPart({
        x: x + (Math.random() - 0.5) * R0 * 0.12, y: y + (Math.random() - 0.5) * R0 * 0.12,
        vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40 + 12,
        life: 0.4 + Math.random() * 0.7, max: 1.1, size: 1 + Math.random() * 1.8, kind: 0,
      });
    }
  }

  function updateParticles(dt) {
    const P = G.parts;
    const drag = Math.max(0, 1 - dt * 2.5);
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.life -= dt;
      if (p.life <= 0) { P[i] = P[P.length - 1]; P.pop(); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= drag; p.vy *= drag;
    }
    for (const m of G.motes) {
      m.x += (m.vx + Math.sin(G.t * 0.7 + m.ph) * 4) * dt;
      m.y += (m.vy + Math.cos(G.t * 0.5 + m.ph) * 3) * dt;
      const R = G.R0 * 2.2;
      if (m.x < G.bc.x - R) m.x += 2 * R; if (m.x > G.bc.x + R) m.x -= 2 * R;
      if (m.y < G.bc.y - R) m.y += 2 * R; if (m.y > G.bc.y + R) m.y -= 2 * R;
    }
  }

  function initMotes() {
    G.motes = [];
    const R = G.R0 * 2.2;
    for (let i = 0; i < 46; i++) {
      G.motes.push({
        x: G.bc.x + (Math.random() * 2 - 1) * R, y: G.bc.y + (Math.random() * 2 - 1) * R,
        vx: 3 + Math.random() * 6, vy: -2 - Math.random() * 5, ph: Math.random() * TAU, s: 2 + Math.random() * 5,
      });
    }
  }

  // ---------------- 更新 ----------------
  function update(dt) {
    G.t += dt;
    G.pt += dt;
    const now = G.t;
    G.zoom += (G.zoomTo - G.zoom) * Math.min(1, dt * G.zoomRate);

    switch (G.phase) {
      case 'intro':
        G.fade = Math.max(0, 1 - G.pt / 0.8);
        if (G.pt > 0.9) setPhase('assemble');
        break;

      case 'assemble': {
        let anyFlying = false;
        for (const p of G.pieces) {
          if (p.state !== 'flying') continue;
          anyFlying = true;
          p.ft += dt / p.fdur;
          if (p.ft >= 1) {
            p.ft = 1;
            p.state = 'placed';
            p.landT = now;
            A.clink(0.9 + 0.2 * Math.random());
            burstStars(G.bc.x + p.cx * G.R0, G.bc.y + p.cy * G.R0, 2);
          }
        }
        const next = G.pieces.find((p) => p.state === 'scattered');
        G.hintPiece = next || null;
        const idle = now - G.lastInput;
        const showHint = !anyFlying && next && idle > 2.6;
        G.hint = showHint ? Math.min(1, G.hint + dt * 3) : Math.max(0, G.hint - dt * 4);
        // 触られないときは手本の手が置いてみせる（60秒以内に転機へ）
        if (next && !anyFlying && (idle > 9 || (now > 32 && idle > 1.2))) {
          launch(next);
          G.lastInput = now - 6;
        }
        if (!next && !anyFlying) setPhase('joined');
        break;
      }

      case 'joined':
        if (G.pt > 0.8) setPhase('lacquer');
        break;

      case 'lacquer':
        G.lacFront = (G.pt / 1.4) * (G.maxD0 + 0.08);
        G.pathsDirty = true;
        if (G.pt > 1.8) setPhase('brush');
        break;

      case 'brush':
        updateBrushPhase(dt);
        break;

      case 'flash': {
        G.pathsDirty = true;
        G.bloom = F.smooth(0.2, 1.4, G.pt);
        G.dim = DIM_MAX * F.smooth(0.3, 2.2, G.pt);
        G.brush.vis = Math.max(0, G.brush.vis - dt * 2);
        for (let i = G.sched.length - 1; i >= 0; i--) {
          const s = G.sched[i];
          if (now >= s.t) {
            burstStars(G.bc.x + s.x * G.R0, G.bc.y + s.y * G.R0, 1);
            G.sched.splice(i, 1);
          }
        }
        if (G.pt > 3.0) setPhase('after');
        break;
      }

      case 'after':
        G.bloom = 0.75 + 0.25 * Math.sin(now * 1.3);
        G.dim = DIM_MAX;
        G.beamA = Math.min(1, G.beamA + dt * 0.5);
        G.lightAz = F.BOWL_LIGHT.az + 0.55 * Math.sin((now - G.flashT0) * 0.45);
        if (now > G.nextStar) {
          G.nextStar = now + 0.18 + Math.random() * 0.35;
          spawnGlintStar();
        }
        break;

      case 'outro':
        G.fade = Math.min(1, G.pt / 0.7);
        if (G.pt > 0.75) newGame(G.seed + 1, (G.pal + 1) % F.PALETTES.length);
        break;
    }
    updateParticles(dt);
  }

  function updateBrushPhase(dt) {
    const now = G.t, B = G.brush, R0 = G.R0;
    B.vis = Math.min(1, B.vis + dt * 2.5);
    let active = null;
    for (const p of ptrs.values()) active = p;
    const ox = B.x, oy = B.y;

    if (active) {
      G.demo = null;
      B.on = true;
      B.x = active.x; B.y = active.y;
      for (const p of ptrs.values()) {
        applyBrush(p.px, p.py, p.x, p.y);
        p.px = p.x; p.py = p.y;
      }
    } else {
      const idle = now - G.lastInput;
      if (!G.demo && idle > 3.2) G.demo = makeDemo();
      if (G.demo) {
        const d = G.demo;
        d.t += dt;
        let tx, ty;
        if (d.t < 0.6) {
          const e = F.easeInOut(d.t / 0.6);
          tx = F.lerp(d.sx === undefined ? (d.sx = B.x) : d.sx, d.x0, e);
          ty = F.lerp(d.sy === undefined ? (d.sy = B.y) : d.sy, d.y0, e);
          d.on = false;
        } else if (d.t < 2.0) {
          const e = F.easeInOut((d.t - 0.6) / 1.4);
          tx = F.lerp(d.x0, d.x1, e); ty = F.lerp(d.y0, d.y1, e);
          d.on = true;
        } else { tx = d.x1; ty = d.y1; d.on = false; }
        B.x = tx; B.y = ty;
        B.on = d.on;
        if (d.on) applyBrush(ox, oy, B.x, B.y);
        if (d.t > d.dur) { G.demo = null; G.lastInput = now - 1.2; }
      } else {
        B.on = false;
        if (idle > 2.0) {
          const rx = G.bc.x + R0 * 1.3, ry = G.bc.y + R0 * 0.45;
          const k = Math.min(1, dt * 3);
          B.x += (rx - B.x) * k; B.y += (ry - B.y) * k;
        } else if (B.vis < 1) {
          const rx = G.bc.x + R0 * 1.3, ry = G.bc.y + R0 * 0.45;
          const k = Math.min(1, dt * 5);
          B.x += (rx - B.x) * k; B.y += (ry - B.y) * k;
        }
      }
    }
    const vx = (B.x - ox) / Math.max(dt, 1e-3);
    B.vx += (vx - B.vx) * Math.min(1, dt * 10);
    B.tilt = F.clamp(B.vx / (R0 * 14), -0.35, 0.35);
    B.press += ((B.on ? 1 : 0) - B.press) * Math.min(1, dt * 12);
    const speed = Math.hypot(B.x - ox, B.y - oy);
    if (B.on) {
      emitDust(B.x, B.y, speed);
      stampHaze(ox, oy, B.x, B.y);
      A.brushLevel(Math.min(1, 0.25 + speed / (R0 * 0.06)));
    } else A.brushLevel(0);

    updateFronts(dt);
    updateCoverage();
    const bt = now - G.brushT0;
    if ((G.coverage > 0.86 && G.chip.lit >= 0) || G.coverage > 0.95 || bt > 22 || now > 50) startFlash();
  }

  function spawnGlintStar() {
    // 光を受けて強く光る継ぎ目の上に星
    const hx = Math.cos(G.lightAz), hy = Math.sin(G.lightAz);
    let best = null, bv = 0;
    for (let i = 0; i < 24; i++) {
      const s = G.strands[Math.floor(Math.random() * G.strands.length)];
      const k = Math.floor(Math.random() * (s.n - 1));
      const o = 1 - Math.abs(s.dir[2 * k] * hx + s.dir[2 * k + 1] * hy);
      const v = o * o * o * (0.4 + beamI(s.xy[2 * k], s.xy[2 * k + 1]));
      if (v > bv) { bv = v; best = [s.xy[2 * k], s.xy[2 * k + 1]]; }
    }
    if (best && bv > 0.35) {
      addPart({
        x: G.bc.x + best[0] * G.R0, y: G.bc.y + best[1] * G.R0, vx: 0, vy: 0,
        life: 0.9, max: 0.9, size: 18 + Math.random() * 20, kind: 2, rot: Math.random() * 0.6,
      });
      if (Math.random() < 0.25) A.glint();
    }
  }

  // 差し込む光の帯（器座標）
  const BEAM_DIR = (() => { const l = Math.hypot(1, 0.55); return [1 / l, 0.55 / l]; })();
  function beamC() { return 1.45 * Math.sin((G.t - G.flashT0) * 0.42 - 1.2); }
  function beamI(x, y) {
    if (G.beamA <= 0) return 0;
    const e = (x * BEAM_DIR[0] + y * BEAM_DIR[1] - beamC()) / 0.42;
    return Math.exp(-e * e) * G.beamA;
  }

  // ---------------- 入力 ----------------
  function toWorld(sx, sy) {
    const z = G.zoom;
    return { x: (sx - W / 2) / z + W / 2, y: (sy - H / 2) / z + H / 2 };
  }

  function pickPiece(x, y) {
    let best = null, bd = 1e9;
    for (const p of G.pieces) {
      if (p.state !== 'scattered') continue;
      const d = Math.hypot(p.x - x, p.y - y) - p.ext * G.R0 * 0.5;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  function replayHit(sx, sy) {
    const b = replayPos();
    return Math.hypot(sx - b.x, sy - b.y) < 72;
  }
  function replayPos() { return { x: W - 70, y: H - 70 }; }

  function onDown(e) {
    e.preventDefault();
    A.unlock();
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* 無視 */ }
    const w = toWorld(e.clientX, e.clientY);
    ptrs.set(e.pointerId, { x: w.x, y: w.y, px: w.x, py: w.y });
    G.lastInput = G.t;
    switch (G.phase) {
      case 'intro':
      case 'assemble': {
        const p = pickPiece(w.x, w.y);
        if (p) launch(p);
        break;
      }
      case 'brush':
        G.demo = null;
        G.brush.x = w.x; G.brush.y = w.y;
        tapAssist(w.x, w.y);
        break;
      case 'after':
        if (G.pt > 4.5 && replayHit(e.clientX, e.clientY)) {
          A.soft();
          setPhase('outro');
        } else {
          burstStars(w.x, w.y, Math.hypot(w.x - G.bc.x, w.y - G.bc.y) < G.R0 * 1.1 ? 6 : 3);
          A.tapBell();
        }
        break;
    }
  }
  function onMove(e) {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    const w = toWorld(e.clientX, e.clientY);
    p.x = w.x; p.y = w.y;
    G.lastInput = G.t;
  }
  function onUp(e) {
    A.unlock(); // iOS は指を離したとき（touchend）でないと音を許可しないことがある
    ptrs.delete(e.pointerId);
    G.lastInput = G.t;
  }

  cv.addEventListener('pointerdown', onDown, { passive: false });
  cv.addEventListener('pointermove', onMove, { passive: false });
  cv.addEventListener('pointerup', onUp);
  cv.addEventListener('pointercancel', onUp);
  cv.addEventListener('lostpointercapture', onUp);
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('touchend', () => A.unlock(), { passive: true });
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('visibilitychange', () => { if (document.hidden) A.suspend(); });

  let rsT = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rsT);
    rsT = setTimeout(() => { layout(); }, 160);
  });

  // ---------------- 描画 ----------------
  function buildBuckets(fn) {
    const out = [[null, null, null], [null, null, null], [null, null, null], [null, null, null]];
    for (const s of G.strands) {
      const xy = s.xy;
      let pb = -1, pc = -1;
      for (let k = 0; k < s.n - 1; k++) {
        const b = fn(s, k);
        if (b < 0) { pb = -1; continue; }
        const c = s.cls[k];
        let P = out[c][b];
        if (!P) P = out[c][b] = new Path2D();
        if (b !== pb || c !== pc) P.moveTo(xy[2 * k], xy[2 * k + 1]);
        P.lineTo(xy[2 * k + 2], xy[2 * k + 3]);
        pb = b; pc = c;
      }
    }
    return out;
  }

  const PH_ORDER = { boot: 0, intro: 1, assemble: 2, joined: 3, lacquer: 4, brush: 5, flash: 6, after: 7, outro: 8 };

  function segState(s, k) {
    const ph = PH_ORDER[G.phase];
    if (ph < 4) return 0;
    if (ph === 4) return s.d0[k + 1] <= G.lacFront ? 1 : 0;
    const now = G.t, a = s.lit[k], b = s.lit[k + 1];
    return a >= 0 && b >= 0 && a <= now && b <= now ? 2 : 1;
  }

  function st(p, dx, dy) {
    ctx.translate(dx, dy);
    ctx.stroke(p);
    ctx.translate(-dx, -dy);
  }

  // 金の地色：部屋の明暗が映り込んだように濃淡を交互に置く
  const GOLD_STOPS = [
    [0, '#6e4c10'], [0.12, '#b8862a'], [0.22, '#f2cf6c'], [0.3, '#c8952f'], [0.4, '#7c5813'],
    [0.5, '#d6a640'], [0.58, '#fbe39a'], [0.66, '#c08a2a'], [0.78, '#80591a'], [0.88, '#deb04c'], [1, '#6a480e'],
  ];
  function goldGradient() {
    const a = 0.7 + (G.phase === 'after' ? 0.6 * Math.sin((G.t - G.flashT0) * 0.3) : 0);
    const gx = Math.cos(a), gy = Math.sin(a);
    const g = ctx.createLinearGradient(-gx, -gy, gx, gy);
    for (const [o, c] of GOLD_STOPS) g.addColorStop(o, c);
    return g;
  }

  function drawLines() {
    const now = G.t, ph = PH_ORDER[G.phase];
    if (G.pathsDirty || !G.paths) { G.paths = buildBuckets(segState); G.pathsDirty = false; }
    const P = G.paths;
    ctx.save();
    ctx.translate(G.bc.x, G.bc.y);
    ctx.scale(G.R0, G.R0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, 1.002, 0, TAU);
    ctx.clip();

    // 割れ目（まだ漆の前）
    if (P[0][0]) {
      ctx.strokeStyle = 'rgba(255,244,228,0.16)';
      ctx.lineWidth = 0.0065;
      st(P[0][0], 0.0025, 0.003);
      ctx.strokeStyle = 'rgba(14,8,4,0.92)';
      ctx.lineWidth = 0.0055;
      ctx.stroke(P[0][0]);
    }

    drawChip(ph, now);

    // 弁柄漆
    for (let c = 0; c < 4; c++) {
      const p = P[c][1];
      if (!p) continue;
      const w = WC[c];
      ctx.strokeStyle = 'rgba(20,6,2,0.45)'; ctx.lineWidth = w * 1.15; st(p, w * 0.12, w * 0.18);
      ctx.strokeStyle = '#3f1c10'; ctx.lineWidth = w; ctx.stroke(p);
      ctx.strokeStyle = '#6a3320'; ctx.lineWidth = w * 0.55; st(p, -w * 0.1, -w * 0.12);
      ctx.strokeStyle = 'rgba(255,210,180,0.32)'; ctx.lineWidth = w * 0.18; st(p, -w * 0.24, -w * 0.28);
    }

    // 金
    let anyGold = false;
    const gg = goldGradient();
    for (let c = 0; c < 4; c++) {
      const p = P[c][2];
      if (!p) continue;
      anyGold = true;
      const w = WC[c];
      ctx.strokeStyle = 'rgba(24,12,2,0.55)'; ctx.lineWidth = w * 1.25; st(p, w * 0.14, w * 0.2);
      ctx.strokeStyle = 'rgba(70,38,8,0.9)'; ctx.lineWidth = w * 1.12; ctx.stroke(p);
      ctx.strokeStyle = gg; ctx.lineWidth = w; ctx.stroke(p);
      ctx.strokeStyle = 'rgba(70,40,6,0.35)'; ctx.lineWidth = w * 0.42; st(p, w * 0.2, w * 0.24);
      ctx.strokeStyle = 'rgba(255,226,140,0.38)'; ctx.lineWidth = w * 0.46; st(p, -w * 0.16, -w * 0.2);
      ctx.strokeStyle = 'rgba(255,250,226,0.8)'; ctx.lineWidth = w * 0.13; st(p, -w * 0.24, -w * 0.29);
    }

    if (anyGold) {
      ctx.globalCompositeOperation = 'lighter';
      // にじむ光
      const bl = G.bloom * F.PALETTES[G.pal].bloom;
      if (bl > 0.01) {
        for (let c = 0; c < 4; c++) {
          const p = P[c][2];
          if (!p) continue;
          const w = WC[c];
          ctx.strokeStyle = `rgba(255,190,80,${0.05 * bl})`; ctx.lineWidth = w * 4.5; ctx.stroke(p);
          ctx.strokeStyle = `rgba(255,214,130,${0.08 * bl})`; ctx.lineWidth = w * 2.2; ctx.stroke(p);
        }
      }
      // 向きによるきらめき（光の方向に直交する所が光る）
      const hx = Math.cos(G.lightAz), hy = Math.sin(G.lightAz);
      const after = G.phase === 'after' || G.phase === 'outro';
      const GB = buildBuckets((s, k) => {
        const a = s.lit[k], b = s.lit[k + 1];
        if (a < 0 || b < 0 || a > now || b > now) return -1;
        let o = 1 - Math.abs(s.dir[2 * k] * hx + s.dir[2 * k + 1] * hy);
        o = o * o * o;
        const v = after ? o * (0.38 + 0.95 * beamI(s.xy[2 * k], s.xy[2 * k + 1])) : o * 0.55;
        return v > 0.7 ? 2 : v > 0.45 ? 1 : v > 0.25 ? 0 : -1;
      });
      const al = [0.22, 0.42, 0.78];
      for (let c = 0; c < 4; c++) {
        for (let b = 0; b < 3; b++) {
          const p = GB[c][b];
          if (!p) continue;
          const w = WC[c];
          ctx.strokeStyle = `rgba(255,246,214,${al[b]})`;
          ctx.lineWidth = w * 0.45;
          st(p, -w * 0.18, -w * 0.22);
          if (b === 2 && after) {
            ctx.strokeStyle = 'rgba(255,220,150,0.12)';
            ctx.lineWidth = w * 3;
            ctx.stroke(p);
          }
        }
      }
      // 金粉のつぶ
      ctx.fillStyle = 'rgba(255,250,225,0.85)';
      ctx.beginPath();
      const sz = 0.0045;
      for (const sp of G.specks) {
        const a = sp.s.lit[sp.k];
        if (a < 0 || a > now) continue;
        if (Math.sin(now * sp.sp + sp.ph) < 0.55) continue;
        ctx.rect(sp.x - sz / 2, sp.y - sz / 2, sz, sz);
      }
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }

    // 金が走った直後の熱い光
    if (now - G.lastLit < 0.7 || G.phase === 'flash') {
      const HB = buildBuckets((s, k) => {
        const a = s.lit[k], b = s.lit[k + 1];
        if (a < 0 || b < 0 || a > now || b > now) return -1;
        const age = now - Math.max(a, b);
        return age < 0.12 ? 2 : age < 0.3 ? 1 : age < 0.6 ? 0 : -1;
      });
      ctx.globalCompositeOperation = 'lighter';
      const al = [0.22, 0.45, 0.85];
      for (let c = 0; c < 4; c++) {
        for (let b = 0; b < 3; b++) {
          const p = HB[c][b];
          if (!p) continue;
          const w = WC[c];
          ctx.strokeStyle = `rgba(255,200,110,${al[b] * 0.16})`; ctx.lineWidth = w * 2.8; ctx.stroke(p);
          ctx.strokeStyle = `rgba(255,240,190,${al[b]})`; ctx.lineWidth = w * 1.25; ctx.stroke(p);
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // 稲妻の脈動（全体が光る瞬間）：先端がまぶしく走り、通った後もしばらく輝く
    if (G.phase === 'flash') {
      const pos = (now - G.flashT0) * G.flashSp;
      if (pos < G.maxD0 + 1.6) {
        const PB = buildBuckets((s, k) => {
          const e = pos - s.d0[k];
          const v = e < 0 ? Math.exp(-(e * e) / 0.0025) : Math.exp(-e / 0.5);
          return v > 0.75 ? 2 : v > 0.4 ? 1 : v > 0.15 ? 0 : -1;
        });
        ctx.globalCompositeOperation = 'lighter';
        const al = [0.3, 0.6, 1];
        for (let c = 0; c < 4; c++) {
          for (let b = 0; b < 3; b++) {
            const p = PB[c][b];
            if (!p) continue;
            const w = WC[c];
            ctx.strokeStyle = `rgba(255,200,110,${al[b] * 0.12})`; ctx.lineWidth = w * 4.2; ctx.stroke(p);
            ctx.strokeStyle = `rgba(255,232,170,${al[b] * 0.45})`; ctx.lineWidth = w * 1.9; ctx.stroke(p);
            ctx.strokeStyle = `rgba(255,253,242,${al[b]})`; ctx.lineWidth = w * 0.75; ctx.stroke(p);
          }
        }
        // 先端の光の玉
        for (const s of G.strands) {
          if (pos < s.d0[0] || pos > s.d0[s.n - 1]) continue;
          let k = 0;
          while (k < s.n - 1 && s.d0[k] < pos) k++;
          const r = s.kind === 0 ? 0.2 : 0.12;
          ctx.drawImage(SPR.glow, s.xy[2 * k] - r / 2, s.xy[2 * k + 1] - r / 2, r, r);
        }
        ctx.globalCompositeOperation = 'source-over';
      }
    }

    // 走る金の先頭
    if (G.fronts.length) {
      ctx.globalCompositeOperation = 'lighter';
      for (const f of G.fronts) {
        const p = frontPos(f);
        ctx.drawImage(SPR.glow, p[0] - 0.08, p[1] - 0.08, 0.16, 0.16);
        ctx.drawImage(SPR.glow, p[0] - 0.03, p[1] - 0.03, 0.06, 0.06);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
  }

  function drawChip(ph, now) {
    const ch = G.chip;
    const lac = ph >= 5 || (ph === 4 && G.lacFront >= ch.d0);
    const ga = ch.lit >= 0 && ch.lit <= now ? Math.min(1, (now - ch.lit) / 0.4) : 0;
    if (!lac && ga <= 0) return;
    const c = ch.center;
    ctx.fillStyle = '#3f1a0e';
    ctx.fill(ch.path);
    let g = ctx.createRadialGradient(c[0] - 0.02, c[1] - 0.025, 0, c[0], c[1], 0.12);
    g.addColorStop(0, 'rgba(255,170,140,0.4)');
    g.addColorStop(1, 'rgba(120,40,20,0)');
    ctx.fillStyle = g;
    ctx.fill(ch.path);
    if (ga > 0) {
      ctx.globalAlpha = ga;
      ctx.fillStyle = goldGradient();
      ctx.fill(ch.path);
      g = ctx.createRadialGradient(c[0] - 0.025, c[1] - 0.03, 0, c[0] - 0.01, c[1] - 0.01, 0.1);
      g.addColorStop(0, 'rgba(255,250,215,0.75)');
      g.addColorStop(0.5, 'rgba(255,230,150,0.2)');
      g.addColorStop(1, 'rgba(255,220,140,0)');
      ctx.fillStyle = g;
      ctx.fill(ch.path);
      ctx.strokeStyle = 'rgba(90,58,12,0.55)';
      ctx.lineWidth = 0.005;
      ctx.stroke(ch.path);
      const age = now - ch.lit;
      if (age < 0.6 || G.bloom > 0.01) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.max(0, 1 - age / 0.6) * 0.8 + G.bloom * 0.12;
        ctx.fillStyle = 'rgba(255,236,180,1)';
        ctx.fill(ch.path);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.globalAlpha = 1;
    }
  }

  function makeDimBg() {
    const c = F.mkCanvas(bg.width, bg.height), g = c.getContext('2d');
    const k = bg.width / W;
    g.drawImage(bg, 0, 0);
    const gr = g.createRadialGradient(G.bc.x * k, G.bc.y * k, G.R0 * 1.15 * k, G.bc.x * k, G.bc.y * k, Math.max(W, H) * 0.8 * k);
    gr.addColorStop(0, 'rgba(8,5,3,0)');
    gr.addColorStop(1, `rgba(8,5,3,${DIM_MAX})`);
    g.fillStyle = gr;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  function drawBowlShadow(alpha) {
    const bs = SPR.bowlShadow, R0 = G.R0;
    const size = bs.span * R0;
    ctx.globalAlpha = alpha;
    ctx.drawImage(bs.canvas, G.bc.x - size / 2, G.bc.y - size / 2, size, size);
    ctx.globalAlpha = 1;
  }

  function drawBowl() {
    const T = G.tex, k = G.R0 / T.Rp;
    ctx.drawImage(T.canvas, G.bc.x - T.c * k, G.bc.y - T.c * k, T.S * k, T.S * k);
  }

  // かけら一枚
  function drawPiece(p, x, y, rot, lift, flat, alpha, inMix) {
    const T = G.tex, k = G.R0 / T.Rp, R0 = G.R0;
    const ox = (p.x0 - T.c - p.cx * T.Rp) * k, oy = (p.y0 - T.c - p.cy * T.Rp) * k;
    const w = p.w * k, h = p.h * k;
    ctx.globalAlpha = alpha;
    if (flat) {
      // 影
      const so = 0.035 * R0 + lift * 0.3 * R0;
      ctx.save();
      ctx.translate(x + so * 0.65, y + so * 0.85);
      ctx.rotate(rot);
      const sc = 1 + lift * 0.05;
      ctx.scale(sc, sc);
      ctx.globalAlpha = alpha * (0.55 - lift * 0.25);
      const ss = p.shScale;
      ctx.drawImage(p.shadow, ox - (p.shPad / ss) * k, oy - (p.shPad / ss) * k, (p.shadow.width / ss) * k, (p.shadow.height / ss) * k);
      ctx.restore();
      ctx.globalAlpha = alpha;
    }
    ctx.save();
    ctx.translate(x, y - lift * 0.05 * R0);
    ctx.rotate(rot);
    const s = 1 + lift * 0.1;
    ctx.scale(s, s);
    if (flat) {
      // 厚み（素地の断面）
      const th = 0.032 * R0 * (1 - lift * 0.3);
      const lx = Math.sin(rot) * th, ly = Math.cos(rot) * th;
      ctx.drawImage(p.side, ox + lx, oy + ly, w, h);
      ctx.drawImage(p.side, ox + lx * 0.5, oy + ly * 0.5, w, h);
    }
    if (inMix === undefined || inMix < 1) ctx.drawImage(p.sprite, ox, oy, w, h);
    if (inMix > 0) {
      ctx.globalAlpha = alpha * inMix;
      ctx.drawImage(p.spriteIn, ox, oy, w, h);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawAssembly() {
    const now = G.t, R0 = G.R0;
    // 器のあった場所（うっすら）
    ctx.strokeStyle = 'rgba(255,236,210,0.07)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(G.bc.x, G.bc.y, R0, 0, TAU);
    ctx.stroke();
    // 次のかけらの行き先をほのかに
    if (G.hint > 0 && G.hintPiece) {
      const p = G.hintPiece;
      const a = G.hint * (0.16 + 0.1 * Math.sin(now * 5));
      ctx.globalCompositeOperation = 'lighter';
      drawPiece(p, G.bc.x + p.cx * R0, G.bc.y + p.cy * R0, 0, 0, false, a, 1);
      ctx.globalCompositeOperation = 'source-over';
    }
    for (const p of G.pieces) {
      if (p.state !== 'placed') continue;
      const age = now - p.landT;
      drawPiece(p, G.bc.x + p.cx * R0, G.bc.y + p.cy * R0, 0, 0, false, 1, F.smooth(0.05, 0.6, age));
      if (age < 0.45) {
        ctx.globalCompositeOperation = 'lighter';
        drawPiece(p, G.bc.x + p.cx * R0, G.bc.y + p.cy * R0, 0, 0, false, 0.3 * (1 - age / 0.45), 1);
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    let i = 0;
    for (const p of G.pieces) {
      if (p.state !== 'scattered') { i++; continue; }
      let a = 1, x = p.x, y = p.y;
      if (G.phase === 'intro') {
        const q = F.clamp((G.pt - i * 0.07) / 0.45, 0, 1);
        a = q;
        y -= (1 - F.easeOut(q)) * R0 * 0.08;
      }
      drawPiece(p, x, y, p.rot, 0, true, a);
      i++;
    }
    for (const p of G.pieces) {
      if (p.state !== 'flying') continue;
      const f = flyState(p);
      drawPiece(p, f.x, f.y, f.rot, f.lift, true, 1);
    }
  }

  function drawBeam(onBowl) {
    if (G.beamA <= 0.01) return;
    const R0 = G.R0, c = beamC();
    ctx.save();
    ctx.translate(G.bc.x, G.bc.y);
    ctx.scale(R0, R0);
    if (onBowl) { ctx.beginPath(); ctx.arc(0, 0, 0.995, 0, TAU); ctx.clip(); }
    ctx.rotate(Math.atan2(BEAM_DIR[1], BEAM_DIR[0]));
    const g = ctx.createLinearGradient(c - 0.6, 0, c + 0.6, 0);
    const a = (onBowl ? 0.2 : 0.11) * G.beamA;
    g.addColorStop(0, 'rgba(255,226,180,0)');
    g.addColorStop(0.5, `rgba(255,232,192,${a})`);
    g.addColorStop(1, 'rgba(255,226,180,0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.fillRect(c - 0.6, -6, 1.2, 12);
    if (onBowl) {
      // 口縁の玉縁に光が乗る
      ctx.rotate(-Math.atan2(BEAM_DIR[1], BEAM_DIR[0]));
      const k = Math.atan2(BEAM_DIR[1], BEAM_DIR[0]);
      const g2 = ctx.createLinearGradient((c - 0.3) * Math.cos(k), (c - 0.3) * Math.sin(k), (c + 0.3) * Math.cos(k), (c + 0.3) * Math.sin(k));
      g2.addColorStop(0, 'rgba(255,246,225,0)');
      g2.addColorStop(0.5, `rgba(255,246,225,${0.55 * G.beamA})`);
      g2.addColorStop(1, 'rgba(255,246,225,0)');
      ctx.strokeStyle = g2;
      ctx.lineWidth = 0.014;
      ctx.beginPath();
      ctx.arc(0, 0, 0.962, Math.PI * 0.8, Math.PI * 1.9);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMotes() {
    if (!G.motes.length || G.beamA <= 0.01) return;
    ctx.globalCompositeOperation = 'lighter';
    for (const m of G.motes) {
      const a = beamI((m.x - G.bc.x) / G.R0, (m.y - G.bc.y) / G.R0) * (0.5 + 0.5 * Math.sin(G.t * 1.7 + m.ph));
      if (a < 0.03) continue;
      ctx.globalAlpha = a * 0.7;
      ctx.drawImage(SPR.mote, m.x - m.s, m.y - m.s, m.s * 2, m.s * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawParticles() {
    const P = G.parts;
    if (!P.length) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgb(255,214,120)';
    for (const p of P) {
      const q = p.life / p.max;
      if (p.kind === 0) {
        ctx.globalAlpha = Math.min(1, q * 1.6) * 0.9;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      } else if (p.kind === 1) {
        ctx.globalAlpha = q;
        ctx.drawImage(SPR.glow, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      } else {
        const a = Math.sin(Math.PI * Math.min(1, q));
        ctx.globalAlpha = a;
        const s = p.size * (0.6 + 0.4 * a);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot + (1 - q) * 0.6);
        ctx.drawImage(SPR.star, -s / 2, -s / 2, s, s);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  // 筆（竹の軸・漆の口金・金粉をふくんだ穂先）
  let brushPaths = null, brushPathL = 0;
  function makeBrushPaths(L) {
    const hair = new Path2D();
    hair.moveTo(0, -0.005 * L);
    hair.bezierCurveTo(0.05 * L, 0.02 * L, 0.064 * L, 0.15 * L, 0.046 * L, 0.27 * L);
    hair.lineTo(-0.046 * L, 0.27 * L);
    hair.bezierCurveTo(-0.064 * L, 0.15 * L, -0.05 * L, 0.02 * L, 0, -0.005 * L);
    hair.closePath();
    const sil = new Path2D(hair);
    F.rrect(sil, -0.05 * L, 0.26 * L, 0.1 * L, 0.08 * L, 0.01 * L);
    F.rrect(sil, -0.036 * L, 0.33 * L, 0.072 * L, 0.98 * L, 0.03 * L);
    const fibers = new Path2D();
    const rnd = F.mulberry(4);
    for (let i = 0; i < 11; i++) {
      const x = (rnd() * 2 - 1) * 0.04 * L;
      fibers.moveTo(x, 0.265 * L);
      fibers.quadraticCurveTo(x * 1.2, 0.14 * L, x * 0.25, 0.02 * L + rnd() * 0.03 * L);
    }
    brushPaths = { hair, sil, fibers };
    brushPathL = L;
  }

  function drawBrushTool() {
    const B = G.brush;
    if (B.vis <= 0.01) return;
    const L = G.R0 * 0.95;
    if (!brushPaths || Math.abs(brushPathL - L) > 0.5) makeBrushPaths(L);
    const BP = brushPaths;
    const ang = -0.62 + B.tilt;
    const lift = 1 - B.press * 0.7;
    ctx.save();
    // 影
    ctx.save();
    ctx.translate(B.x + L * 0.09 * lift, B.y + L * 0.13 * lift);
    ctx.rotate(ang);
    ctx.globalAlpha = B.vis * 0.26;
    ctx.fillStyle = '#000';
    ctx.fill(BP.sil);
    ctx.restore();

    ctx.globalAlpha = B.vis;
    ctx.translate(B.x, B.y);
    ctx.rotate(ang);
    // 軸
    let g = ctx.createLinearGradient(-0.036 * L, 0, 0.036 * L, 0);
    g.addColorStop(0, '#6b4f27');
    g.addColorStop(0.3, '#d8bb7e');
    g.addColorStop(0.45, '#f0dca8');
    g.addColorStop(0.7, '#b08a4e');
    g.addColorStop(1, '#5e4320');
    ctx.fillStyle = g;
    ctx.beginPath();
    F.rrect(ctx, -0.036 * L, 0.33 * L, 0.072 * L, 0.98 * L, 0.03 * L);
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,48,20,0.85)';
    ctx.lineWidth = 0.012 * L;
    for (const ny of [0.66, 1.02]) {
      ctx.beginPath(); ctx.moveTo(-0.037 * L, ny * L); ctx.lineTo(0.037 * L, ny * L); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,240,200,0.5)';
    ctx.lineWidth = 0.006 * L;
    for (const ny of [0.675, 1.035]) {
      ctx.beginPath(); ctx.moveTo(-0.03 * L, ny * L); ctx.lineTo(0.03 * L, ny * L); ctx.stroke();
    }
    // 口金（漆）
    g = ctx.createLinearGradient(-0.05 * L, 0, 0.05 * L, 0);
    g.addColorStop(0, '#220904');
    g.addColorStop(0.35, '#7a2c18');
    g.addColorStop(0.5, '#b0533a');
    g.addColorStop(1, '#2a0d06');
    ctx.fillStyle = g;
    ctx.beginPath();
    F.rrect(ctx, -0.05 * L, 0.26 * L, 0.1 * L, 0.08 * L, 0.01 * L);
    ctx.fill();
    ctx.fillStyle = '#d4a845';
    ctx.fillRect(-0.05 * L, 0.325 * L, 0.1 * L, 0.008 * L);
    // 穂先
    g = ctx.createLinearGradient(0, 0, 0, 0.27 * L);
    g.addColorStop(0, '#c99a34');
    g.addColorStop(0.18, '#e8c66e');
    g.addColorStop(0.4, '#f4ead4');
    g.addColorStop(1, '#d6c8ae');
    ctx.fillStyle = g;
    ctx.fill(BP.hair);
    ctx.strokeStyle = 'rgba(150,120,80,0.35)';
    ctx.lineWidth = 0.004 * L;
    ctx.stroke(BP.fibers);
    // 穂先の金粉のかがやき
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = B.vis * (0.35 + 0.35 * B.press);
    ctx.drawImage(SPR.glow, -0.09 * L, -0.07 * L, 0.18 * L, 0.18 * L);
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  // 手本の手
  let handPath = null;
  function getHandPath() {
    if (handPath) return handPath;
    const p = new Path2D();
    F.rrect(p, -11, -1, 22, 66, 11);
    F.rrect(p, -14, 44, 60, 58, 20);
    p.moveTo(29, 48); p.ellipse(17, 48, 12, 10, 0, 0, TAU);
    p.moveTo(42, 53); p.ellipse(31, 53, 11, 10, 0, 0, TAU);
    p.moveTo(51, 62); p.ellipse(42, 62, 9, 9, 0, 0, TAU);
    p.moveTo(-6, 72); p.ellipse(-16, 72, 10, 22, -0.55, 0, TAU);
    F.rrect(p, -2, 92, 44, 40, 10);
    handPath = p;
    return p;
  }
  function drawHand(x, y, press, alpha) {
    if (alpha <= 0.01) return;
    const s = G.R0 * 0.0042;
    const p = getHandPath();
    ctx.save();
    ctx.translate(x, y);
    // 押したときの波紋
    if (press > 0.05) {
      ctx.strokeStyle = `rgba(255,255,255,${0.55 * press * alpha})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, G.R0 * (0.05 + 0.12 * (1 - press)), 0, TAU);
      ctx.stroke();
    }
    ctx.rotate(-0.42);
    const sc = s * (1 - 0.07 * press);
    ctx.scale(sc, sc);
    ctx.globalAlpha = alpha * 0.3;
    ctx.fillStyle = '#000';
    ctx.translate(6, 10); ctx.fill(p); ctx.translate(-6, -10);
    ctx.globalAlpha = alpha * 0.92;
    const g = ctx.createLinearGradient(-20, 0, 50, 0);
    g.addColorStop(0, '#fffaf3');
    g.addColorStop(1, '#ead9c4');
    ctx.fillStyle = g;
    ctx.fill(p);
    ctx.fillStyle = 'rgba(236,196,186,0.95)';
    ctx.beginPath();
    F.rrect(ctx, -6, 2, 12, 13, 5);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawReplay() {
    const a = Math.min(1, (G.pt - 4.5) / 0.8);
    if (a <= 0) return;
    const b = replayPos();
    const r = 34 * (1 + 0.05 * Math.sin(G.t * 3));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(18,10,5,0.55)';
    ctx.beginPath(); ctx.arc(b.x, b.y, r + 8, 0, TAU); ctx.fill();
    const g = ctx.createLinearGradient(b.x - r, b.y - r, b.x + r, b.y + r);
    g.addColorStop(0, '#f7df92'); g.addColorStop(0.5, '#b98a2e'); g.addColorStop(1, '#f0d07a');
    ctx.strokeStyle = g;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, TAU); ctx.stroke();
    // 回る矢印
    const rr = r * 0.52, a0 = -Math.PI * 0.3, a1 = Math.PI * 1.25;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(b.x, b.y, rr, a0, a1); ctx.stroke();
    const ex = b.x + Math.cos(a1) * rr, ey = b.y + Math.sin(a1) * rr;
    const tx = -Math.sin(a1), ty = Math.cos(a1);
    const nx = Math.cos(a1), ny = Math.sin(a1);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(ex + tx * 10, ey + ty * 10);
    ctx.lineTo(ex - nx * 9 - tx * 3, ey - ny * 9 - ty * 3);
    ctx.lineTo(ex + nx * 9 - tx * 3, ey + ny * 9 - ty * 3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function render() {
    const z = G.zoom, now = G.t, R0 = G.R0;
    ctx.setTransform(pr * z, 0, 0, pr * z, pr * (W / 2) * (1 - z), pr * (H / 2) * (1 - z));
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    // スポットライトのように周りを落とす（暗くした机は一度だけ作って使い回す）
    if (G.dim > 0.01 && !bgDim) bgDim = makeDimBg();
    if (G.dim >= DIM_MAX - 0.001) ctx.drawImage(bgDim, 0, 0, W, H);
    else {
      ctx.drawImage(bg, 0, 0, W, H);
      if (G.dim > 0.01) {
        ctx.globalAlpha = G.dim / DIM_MAX;
        ctx.drawImage(bgDim, 0, 0, W, H);
        ctx.globalAlpha = 1;
      }
    }

    if (G.phase !== 'boot' && G.tex) {
      drawBeam(false);
      drawCrumbs();
      const ph = PH_ORDER[G.phase];
      if (ph <= 2) {
        drawBowlShadow(0.2 + 0.8 * placedFrac());
        drawAssembly();
      } else {
        drawBowlShadow(1);
        drawBowl();
        drawHaze(G.frameDt || 0.016);
        drawBeam(true);
        drawLines();
        if (G.phase === 'flash') {
          const a = 0.3 * Math.sin(Math.PI * F.clamp(G.pt / 1.8, 0, 1));
          if (a > 0.005) {
            const g = ctx.createRadialGradient(G.bc.x, G.bc.y, 0, G.bc.x, G.bc.y, R0 * 1.7);
            g.addColorStop(0, `rgba(255,226,160,${a})`);
            g.addColorStop(1, 'rgba(255,200,120,0)');
            ctx.globalCompositeOperation = 'lighter';
            ctx.fillStyle = g;
            ctx.fillRect(G.bc.x - R0 * 1.7, G.bc.y - R0 * 1.7, R0 * 3.4, R0 * 3.4);
            ctx.globalCompositeOperation = 'source-over';
          }
        }
      }
      drawMotes();
      drawParticles();
      if (ph >= 5) drawBrushTool();
      // 手本の手
      if (G.phase === 'assemble' && G.hint > 0 && G.hintPiece) {
        const p = G.hintPiece;
        const q = (now % 1.5) / 1.5;
        const press = q > 0.4 && q < 0.62 ? Math.sin(((q - 0.4) / 0.22) * Math.PI) : 0;
        const bob = Math.max(0, Math.sin(q * TAU + 0.6)) * R0 * 0.06;
        drawHand(p.x + bob * 0.5, p.y + bob, press, G.hint);
      }
      if (G.phase === 'brush' && G.demo) {
        const d = G.demo;
        const a = Math.min(1, d.t / 0.3) * Math.min(1, Math.max(0, (d.dur - d.t) / 0.4));
        drawHand(G.brush.x, G.brush.y, d.on ? 0.6 : 0, a);
      }
    }

    ctx.setTransform(pr, 0, 0, pr, 0, 0);
    if (G.phase === 'after') drawReplay();
    if (G.fade > 0.003) {
      ctx.fillStyle = `rgba(10,6,4,${G.fade})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  // ---------------- ループ ----------------
  let lastTs = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    let dt = lastTs ? (ts - lastTs) / 1000 : 1 / 60;
    lastTs = ts;
    if (!(dt > 0)) dt = 1 / 60;
    if (dt > 0.05) dt = 0.05;
    const t0 = performance.now();
    G.frameDt = dt;
    update(dt);
    render();
    const el = performance.now() - t0;
    const P = G.perf;
    P.n++; P.sum += el; if (el > P.max) P.max = el;
  }

  // デバッグ・検証用
  F.debug = {
    phase: () => G.phase,
    piecesScreen() {
      const z = G.zoom;
      return G.pieces.filter((p) => p.state === 'scattered').map((p) => ({
        x: (p.x - W / 2) * z + W / 2, y: (p.y - H / 2) * z + H / 2,
      }));
    },
    bowlScreen() {
      const z = G.zoom;
      return { x: (G.bc.x - W / 2) * z + W / 2, y: (G.bc.y - H / 2) * z + H / 2, r: G.R0 * z };
    },
    resetPerf() { G.perf.n = 0; G.perf.sum = 0; G.perf.max = 0; },
    info() {
      return {
        phase: G.phase, t: +G.t.toFixed(2), coverage: +G.coverage.toFixed(3), pr: +pr.toFixed(3), W, H,
        tex: G.tex && G.tex.S, bakeMs: G.perf.bakeMs, tableMs: G.perf.tableMs,
        avgMs: +(G.perf.sum / Math.max(1, G.perf.n)).toFixed(2), maxMs: +G.perf.max.toFixed(2), frames: G.perf.n,
        parts: G.parts.length, fronts: G.fronts.length,
      };
    },
  };

  function boot() {
    layout();
    SPR.glow = F.bakeGlow();
    SPR.star = F.bakeStar();
    SPR.mote = F.bakeMote();
    SPR.bowlShadow = F.bakeBowlShadow();
    requestAnimationFrame(frame);
    setTimeout(() => newGame(G.seed, G.pal), 40);
  }
  boot();
})();
