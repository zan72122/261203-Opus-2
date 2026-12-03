/* f53 ジオード割り — plain Canvas 2D only (no images / fonts / libraries) */
'use strict';
(() => {
  // =====================================================================
  //  utilities
  // =====================================================================
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (e0, e1, x) => { let t = (x - e0) / (e1 - e0); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const now = () => performance.now();

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const qs = new URLSearchParams(location.search);
  const DEBUG = qs.has('debug');
  const SPEED = parseFloat(qs.get('speed')) || 1; // test hook only
  const PERF = qs.has('perf');
  const SMQ = qs.get('smq') || 'low';
  const SKIP = (qs.get('skip') || '').split(',');      // test hook: profile by switching parts off                // per-frame resampling quality (baking always uses 'high')                       // test hook: force raster each frame and time it
  let nextSeed = qs.has('seed') ? (parseInt(qs.get('seed'), 10) || 1) : ((Math.random() * 2147483646) | 0) + 1;

  // linear <-> sRGB
  const LUT = new Uint8ClampedArray(4097);
  for (let i = 0; i <= 4096; i++) {
    const v = i / 4096;
    LUT[i] = Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
  }
  const enc = (v) => LUT[v <= 0 ? 0 : v >= 1 ? 4096 : (v * 4096) | 0];
  const rgb = (r, g, b) => 'rgb(' + enc(r) + ',' + enc(g) + ',' + enc(b) + ')';
  const rgba = (r, g, b, a) => 'rgba(' + enc(r) + ',' + enc(g) + ',' + enc(b) + ',' + a.toFixed(3) + ')';

  function mk(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }

  // =====================================================================
  //  Perlin noise (seeded)
  // =====================================================================
  function makeNoise(rand) {
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
    const P = new Uint8Array(512);
    for (let i = 0; i < 512; i++) P[i] = p[i & 255];
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    function g3(h, x, y, z) {
      switch (h & 15) {
        case 0: return x + y; case 1: return -x + y; case 2: return x - y; case 3: return -x - y;
        case 4: return x + z; case 5: return -x + z; case 6: return x - z; case 7: return -x - z;
        case 8: return y + z; case 9: return -y + z; case 10: return y - z; case 11: return -y - z;
        case 12: return y + x; case 13: return -y + z; case 14: return y - x; default: return -y - z;
      }
    }
    function g2(h, x, y) {
      switch (h & 7) {
        case 0: return x + y; case 1: return -x + y; case 2: return x - y; case 3: return -x - y;
        case 4: return x; case 5: return -x; case 6: return y; default: return -y;
      }
    }
    function n3(x, y, z) {
      let X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
      x -= X; y -= Y; z -= Z; X &= 255; Y &= 255; Z &= 255;
      const u = fade(x), v = fade(y), w = fade(z);
      const A = P[X] + Y, AA = P[A] + Z, AB = P[A + 1] + Z, B = P[X + 1] + Y, BA = P[B] + Z, BB = P[B + 1] + Z;
      const x1 = x - 1, y1 = y - 1, z1 = z - 1;
      const a0 = g3(P[AA], x, y, z), a1 = g3(P[BA], x1, y, z);
      const b0 = g3(P[AB], x, y1, z), b1 = g3(P[BB], x1, y1, z);
      const c0 = g3(P[AA + 1], x, y, z1), c1 = g3(P[BA + 1], x1, y, z1);
      const d0 = g3(P[AB + 1], x, y1, z1), d1 = g3(P[BB + 1], x1, y1, z1);
      const l1 = a0 + u * (a1 - a0), l2 = b0 + u * (b1 - b0), l3 = c0 + u * (c1 - c0), l4 = d0 + u * (d1 - d0);
      const m1 = l1 + v * (l2 - l1), m2 = l3 + v * (l4 - l3);
      return m1 + w * (m2 - m1);
    }
    function n2(x, y) {
      let X = Math.floor(x), Y = Math.floor(y);
      x -= X; y -= Y; X &= 255; Y &= 255;
      const u = fade(x), v = fade(y);
      const a = g2(P[P[X] + Y], x, y), b = g2(P[P[X + 1] + Y], x - 1, y);
      const c = g2(P[P[X] + Y + 1], x, y - 1), d = g2(P[P[X + 1] + Y + 1], x - 1, y - 1);
      const l1 = a + u * (b - a), l2 = c + u * (d - c);
      return l1 + v * (l2 - l1);
    }
    return { n3, n2 };
  }

  // =====================================================================
  //  canvas / layout
  // =====================================================================
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d', { alpha: false });
  let W = 0, H = 0, DPR = 1;
  const SQ = 0.92;              // vertical squash of the stone (slightly oval)
  const LY = { R: 100, cx: 0, contactY: 0, tableY: 0 };
  const TAPS_NEED = 10;
  const THETA_F = 1.26;         // final opening angle of each half (~72deg)
  const AUTO_START = 18;        // s: after this, the stone cracks by itself if left alone
  const AUTO_EVERY = 2.2;

  const stats = { byState: {}, stepMax: 0, frames: 0, jsMs: 0, jsMax: 0, gen: {}, fpsT: 0, fpsN: 0, fps: 0, bgMs: 0 };

  function computeR(w, h) { return Math.min(w * 0.225, h * 0.275); }
  function layout() {
    LY.R = computeR(W, H);
    LY.cx = W / 2;
    const land = W > H * 1.1;
    LY.tableY = H * (land ? 0.44 : 0.4);
    LY.contactY = H * (land ? 0.775 : 0.66);
  }

  // =====================================================================
  //  job queue (spreads heavy procedural generation across frames)
  // =====================================================================
  let jobs = [];
  function addJob(name, it) { jobs.push({ name, it, ms: 0 }); }
  function stepJob() {
    const j = jobs[0];
    const t0 = now();
    const r = j.it.next();
    const dtj = now() - t0;
    j.ms += dtj;
    if (dtj > stats.stepMax) { stats.stepMax = dtj; stats.stepMaxJob = j.name; }
    if (r.done) { jobs.shift(); stats.gen[j.name] = Math.round(j.ms); }
  }
  function runJobs(budget) {
    const t0 = now();
    while (jobs.length && now() - t0 < budget) stepJob();
  }
  function finishJobsNamed(names) {
    let guard = 100000;
    while (jobs.length && guard-- > 0) {
      if (!jobs.some((j) => names.indexOf(j.name) >= 0)) break;
      stepJob();
    }
  }

  // =====================================================================
  //  sprites (shadow, dust, sparkle, glow)
  // =====================================================================
  const SPR = {};
  function buildSprites() {
    // soft black blob
    let c = mk(128, 128), x = c.getContext('2d');
    let gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.35, 'rgba(0,0,0,0.75)');
    gr.addColorStop(0.7, 'rgba(0,0,0,0.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128); SPR.shadow = c;
    // dust puff
    c = mk(64, 64); x = c.getContext('2d');
    gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(206,198,186,0.9)'); gr.addColorStop(0.5, 'rgba(190,182,170,0.35)'); gr.addColorStop(1, 'rgba(180,172,160,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64); SPR.dust = c;
    // white bruise
    c = mk(32, 32); x = c.getContext('2d');
    gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(236,230,220,0.95)'); gr.addColorStop(0.6, 'rgba(220,214,204,0.35)'); gr.addColorStop(1, 'rgba(220,214,204,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 32, 32); SPR.bruise = c;
    // sparkle star
    const S = 128, h = S / 2;
    c = mk(S, S); x = c.getContext('2d');
    gr = x.createRadialGradient(h, h, 0, h, h, h * 0.5);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.15, 'rgba(250,235,255,0.85)');
    gr.addColorStop(0.45, 'rgba(200,150,255,0.22)'); gr.addColorStop(1, 'rgba(160,90,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, S, S);
    x.globalCompositeOperation = 'lighter';
    const ray = (ang, len, wid, a) => {
      x.save(); x.translate(h, h); x.rotate(ang);
      const lg = x.createLinearGradient(-len, 0, len, 0);
      lg.addColorStop(0, 'rgba(220,180,255,0)'); lg.addColorStop(0.5, 'rgba(255,250,255,' + a + ')'); lg.addColorStop(1, 'rgba(220,180,255,0)');
      x.fillStyle = lg;
      x.beginPath(); x.moveTo(-len, 0); x.quadraticCurveTo(0, -wid, len, 0); x.quadraticCurveTo(0, wid, -len, 0); x.fill();
      x.restore();
    };
    ray(0, h, 3.2, 0.95); ray(Math.PI / 2, h, 3.2, 0.95); ray(Math.PI / 4, h * 0.5, 1.8, 0.55); ray(-Math.PI / 4, h * 0.5, 1.8, 0.55);
    SPR.star = c;
    // purple glow
    c = mk(128, 128); x = c.getContext('2d');
    gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(150,80,230,0.55)'); gr.addColorStop(0.4, 'rgba(120,60,200,0.22)'); gr.addColorStop(1, 'rgba(90,40,170,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128); SPR.glow = c;
    // warm light spot
    c = mk(128, 128); x = c.getContext('2d');
    gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,236,205,0.55)'); gr.addColorStop(0.3, 'rgba(255,226,190,0.2)'); gr.addColorStop(1, 'rgba(255,220,180,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128); SPR.warm = c;
  }

  // =====================================================================
  //  background: dark wall + wooden table (per-pixel, baked once per resize)
  // =====================================================================
  let BG = null;
  const bgNoise = makeNoise(mulberry32(90210));
  function buildBackground() {
    const t0 = now();
    const bs = Math.min(DPR, Math.sqrt(520000 / (W * H)));
    const bw = Math.ceil(W * bs), bh = Math.ceil(H * bs);
    const small = mk(bw, bh), sx = small.getContext('2d');
    const img = sx.createImageData(bw, bh), d = img.data;
    const nz = bgNoise;
    const tableY = LY.tableY, contactY = LY.contactY, cx = LY.cx;
    const yH = tableY - H * 1.5;          // virtual horizon (far above)
    const pw = 0.24;                       // plank width (world units)
    const lx = cx - W * 0.12, ly = contactY - H * 0.1;
    for (let py = 0; py < bh; py++) {
      const Y = (py + 0.5) / bs;
      for (let px = 0; px < bw; px++) {
        const X = (px + 0.5) / bs;
        let r, g, b;
        const i = (py * bw + px) * 4;
        if (Y < tableY) {
          // plaster wall, dim warm light from upper left
          const n = nz.n2(X * 0.012, Y * 0.012) * 0.5 + nz.n2(X * 0.05, Y * 0.05) * 0.22 + nz.n2(X * 0.3, Y * 0.3) * 0.08;
          const dx = (X - W * 0.28) / (W * 0.6), dy = (Y - H * 0.02) / (H * 0.55);
          const lp = Math.exp(-(dx * dx + dy * dy));
          let k = 1 + 0.18 * n;
          k *= 1 - 0.55 * sstep(tableY - H * 0.09, tableY, Y);
          r = (0.016 + 0.045 * lp) * k; g = (0.014 + 0.037 * lp) * k; b = (0.013 + 0.03 * lp) * k;
        } else {
          const z = (contactY - yH) / (Y - yH);           // ~1 at the stone, larger far away
          const Xw = ((X - cx) / H) * z * 1.15 + 0.07;
          const Zw = z * 3.0;
          const pi = Math.floor(Xw / pw);
          const a = Xw - pi * pw;
          const h1 = Math.sin(pi * 127.1) * 43758.5453, ps = h1 - Math.floor(h1);
          const h2 = Math.sin(pi * 311.7) * 23421.631, ps2 = h2 - Math.floor(h2);
          const warp = nz.n2(a * 5 + ps * 17, Zw * 0.22 + ps * 9) * 2.6 + nz.n2(a * 22 + ps * 5, Zw * 0.8) * 0.7;
          const ring = 0.5 + 0.5 * Math.sin(a * 95 + warp * 3.2 + ps * 30);
          const ringS = ring * ring * ring;
          const streak = 0.5 + 0.5 * nz.n2(a * 650 + ps * 40, Zw * 2.2);
          const pores = nz.n2(a * 1400, Zw * 30 + ps * 3);
          const t = clamp(ringS * 0.55 + streak * 0.32 + pores * 0.1, 0, 1);
          const tone = 0.8 + 0.35 * ps2;
          r = lerp(0.1, 0.05, t) * tone; g = lerp(0.054, 0.025, t) * tone; b = lerp(0.028, 0.012, t) * tone;
          // seams between planks (anti-aliased in screen px)
          const dist = Math.min(a, pw - a) * H / (z * 1.15);
          const seam = 1 - 0.8 * (1 - sstep(0.2, 1.6, dist));
          // lighting: warm pool around the stone, darker towards wall and front
          const ex = (X - lx) / (W * 0.55), ey = (Y - ly) / (H * 0.42);
          let li = 0.22 + 1.25 * Math.exp(-(ex * ex + ey * ey));
          li *= 0.45 + 0.55 * sstep(tableY, tableY + H * 0.14, Y);
          li *= 1 - 0.35 * sstep(H * 0.86, H * 1.02, Y);
          // faint satin sheen near the back
          const sheen = 0.035 * Math.exp(-Math.pow((Y - (tableY + H * 0.05)) / (H * 0.05), 2)) * (0.6 + 0.4 * Math.exp(-Math.pow((X - W * 0.3) / (W * 0.35), 2)));
          r = r * li * seam + sheen; g = g * li * seam + sheen * 0.9; b = b * li * seam + sheen * 0.8;
          // contact line with the wall
          const ao = 1 - 0.6 * (1 - sstep(0, H * 0.012, Y - tableY));
          r *= ao; g *= ao; b *= ao;
        }
        d[i] = enc(r); d[i + 1] = enc(g); d[i + 2] = enc(b); d[i + 3] = 255;
      }
    }
    sx.putImageData(img, 0, 0);
    BG = mk(cv.width, cv.height);
    const b = BG.getContext('2d');
    b.imageSmoothingEnabled = true; b.imageSmoothingQuality = 'high';
    b.drawImage(small, 0, 0, BG.width, BG.height);
    // film grain (tile pattern) at device resolution
    const tile = mk(96, 96), tx = tile.getContext('2d');
    const ti = tx.createImageData(96, 96), td = ti.data, rr = mulberry32(7);
    for (let i = 0; i < td.length; i += 4) {
      const v = rr() < 0.5 ? 0 : 255;
      td[i] = td[i + 1] = td[i + 2] = v; td[i + 3] = Math.floor(rr() * 9);
    }
    tx.putImageData(ti, 0, 0);
    b.fillStyle = b.createPattern(tile, 'repeat');
    b.fillRect(0, 0, BG.width, BG.height);
    // vignette
    const vg = b.createRadialGradient(BG.width * 0.5, BG.height * 0.6, Math.min(BG.width, BG.height) * 0.25, BG.width * 0.5, BG.height * 0.55, Math.max(BG.width, BG.height) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.6)');
    b.fillStyle = vg; b.fillRect(0, 0, BG.width, BG.height);
    stats.bgMs = Math.round(now() - t0);
  }

  // =====================================================================
  //  geode data
  // =====================================================================
  const EN = 512;
  function tab(arr, phi) {
    let a = (phi + Math.PI) / TAU; a -= Math.floor(a);
    const f = a * EN, i = f | 0;
    return arr[i] + (arr[i + 1] - arr[i]) * (f - i);
  }
  const LAYER_EL_SIDE = 0.58, LAYER_EL_FRONT = 1.32, NLAY = 8;
  function lightVec(az, el) {
    const ce = Math.cos(el);
    return [Math.cos(az) * ce, Math.sin(az) * ce, Math.sin(el)];
  }
  function layerLight(k) {
    return k === NLAY ? lightVec(-2.2, LAYER_EL_FRONT) : lightVec(-Math.PI + k * TAU / NLAY, LAYER_EL_SIDE);
  }

  let geo = null;
  function genRadius() {
    const r = Math.max(computeR(W, H), computeR(H, W)) * DPR * 1.08;
    return Math.round(clamp(r, 120, 420));
  }

  function newGeode(sd) {
    const rand = mulberry32(sd);
    const nz = makeNoise(rand);
    const o = [rand() * 60, rand() * 60, rand() * 60];
    const g = {
      seed: sd, rand, nz, o,
      edge: new Float32Array(EN + 1), cav: new Float32Array(EN + 1),
      taps: 0, cracks: [], impacts: [], fissShown: 0, fissTarget: 0,
      stone: null, face: null, crys: null, layers: new Array(NLAY + 1).fill(null),
      ext: null, Rp: genRadius(), appear: 0,
    };
    g.height = (x, y, z) => {
      const a = nz.n3(x * 2.1 + o[0], y * 2.1 + o[1], z * 2.1 + o[2]);
      const b = nz.n3(x * 4.7 + o[1], y * 4.7 + o[2], z * 4.7 + o[0]);
      const c = nz.n3(x * 10.5 + o[2], y * 10.5 + o[0], z * 10.5 + o[1]);
      const d = nz.n3(x * 27 + 3.3, y * 27 + 1.7, z * 27 + o[0]);
      return 0.5 * Math.abs(a) + 0.28 * Math.abs(b) + 0.14 * Math.abs(c) + 0.045 * d;
    };
    for (let i = 0; i < EN; i++) {
      const a = (i / EN) * TAU - Math.PI;
      const c = Math.cos(a), s = Math.sin(a);
      g.edge[i] = 1 + 0.05 * nz.n3(c * 1.2 + o[0], s * 1.2, 4.1) + 0.028 * nz.n3(c * 2.6, s * 2.6 + o[1], 8.3) + 0.085 * (g.height(c, s, 0) - 0.3);
      g.cav[i] = 0.75 + 0.045 * nz.n3(c * 1.4 + 11, s * 1.4 + o[2], 2.2) + 0.012 * nz.n3(c * 5, s * 5, 7.7);
    }
    g.edge[EN] = g.edge[0]; g.cav[EN] = g.cav[0];
    g.eTop = tab(g.edge, -Math.PI / 2); g.eBot = tab(g.edge, Math.PI / 2);
    makeFissure(g);
    buildOutline(g);
    jobs = [];
    addJob('stone', genStone(g));
    addJob('face', genFace(g));
    addJob('crys', genCrystals(g));
    const order = [NLAY, 1, 3, 0, 2, 4, 7, 5, 6];
    for (const k of order) addJob('layer' + k, genLayer(g, k));
    return g;
  }

  function buildOutline(g) {
    if (!g) return;
    const R = LY.R, p = new Path2D(), N = 160;
    const pts = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU - Math.PI;
      const e = tab(g.edge, a);
      pts.push([Math.cos(a) * e * R, Math.sin(a) * e * R * SQ]);
    }
    p.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < N; i++) p.lineTo(pts[i][0], pts[i][1]);
    p.closePath();
    g.outline = p;
    g.outlinePts = pts;
  }

  // ---------------------------------------------------------------------
  //  stone exterior: bumpy grey rock with per-pixel lighting
  // ---------------------------------------------------------------------
  function* genStone(g) {
    const Rp = g.Rp, nz = g.nz, o = g.o;
    const S = (Math.ceil(Rp * 1.16) * 2), c = S / 2, N = S * S;
    const hb = new Float32Array(N), cb = new Uint8Array(N), mb = new Uint8Array(N), sb = new Uint8Array(N);
    const RY = Rp * SQ;
    for (let py = 0; py < S; py++) {
      const y = (py + 0.5 - c) / RY;
      for (let px = 0; px < S; px++) {
        const x = (px + 0.5 - c) / Rp;
        const r = Math.sqrt(x * x + y * y);
        if (r > 1.25) continue;
        const phi = Math.atan2(y, x), e = tab(g.edge, phi);
        let q = r / e;
        if (q > 1.035) continue;
        const k = q > 0.998 ? 0.998 / q : 1;
        const u = (x / e) * k, v = (y / e) * k;
        const w = Math.sqrt(Math.max(0, 1 - u * u - v * v));
        const a = nz.n3(u * 2.1 + o[0], v * 2.1 + o[1], w * 2.1 + o[2]);
        const b = nz.n3(u * 4.7 + o[1], v * 4.7 + o[2], w * 4.7 + o[0]);
        const cc = nz.n3(u * 10.5 + o[2], v * 10.5 + o[0], w * 10.5 + o[1]);
        const dd = nz.n3(u * 27 + 3.3, v * 27 + 1.7, w * 27 + o[0]);
        const i = py * S + px;
        hb[i] = 0.5 * Math.abs(a) + 0.28 * Math.abs(b) + 0.14 * Math.abs(cc) + 0.045 * dd;
        cb[i] = 255 * (sstep(0, 0.2, Math.abs(a)) * 0.55 + sstep(0, 0.16, Math.abs(b)) * 0.3 + sstep(0, 0.12, Math.abs(cc)) * 0.15);
        const m = nz.n3(u * 1.3 + 40, v * 1.3 + o[0], w * 1.3);
        mb[i] = 127.5 + 127 * clamp(m * 1.6, -1, 1);
        const sp = nz.n3(u * 70 + 9, v * 70, w * 70 + o[1]);
        sb[i] = 127.5 + 127 * clamp(sp * 1.4, -1, 1);
      }
      if ((py & 7) === 7) yield;
    }
    const cvs = mk(S, S), cx2 = cvs.getContext('2d');
    const img = cx2.createImageData(S, S), D = img.data;
    // light: upper-left-front, warm
    let Lx = -0.5, Ly = -0.66, Lz = 0.56;
    const ln = Math.hypot(Lx, Ly, Lz); Lx /= ln; Ly /= ln; Lz /= ln;
    let Hx = Lx, Hy = Ly, Hz = Lz + 1; const hn = Math.hypot(Hx, Hy, Hz); Hx /= hn; Hy /= hn; Hz /= hn;
    const K = 0.1;
    const rowL = new Float32Array(S), rowR = new Float32Array(S);
    for (let py = 1; py < S - 1; py++) {
      const y = (py + 0.5 - c) / RY;
      let minX = 1e9, maxX = -1e9;
      for (let px = 1; px < S - 1; px++) {
        const x = (px + 0.5 - c) / Rp;
        const r = Math.sqrt(x * x + y * y);
        if (r > 1.2) continue;
        const phi = Math.atan2(y, x), e = tab(g.edge, phi);
        const q = r / e;
        const alpha = clamp((1 - q) * Rp * e + 0.5, 0, 1);
        if (alpha <= 0) continue;
        if (alpha > 0.5) { if (px < minX) minX = px; if (px > maxX) maxX = px; }
        const k = q > 0.998 ? 0.998 / q : 1;
        const u = (x / e) * k, v = (y / e) * k;
        const w = Math.sqrt(Math.max(0, 1 - u * u - v * v));
        const i = py * S + px;
        let gx = (hb[i + 1] - hb[i - 1]) * 0.5 * Rp, gy = (hb[i + S] - hb[i - S]) * 0.5 * RY;
        gx = clamp(gx, -6, 6); gy = clamp(gy, -6, 6);
        let nx = u - K * gx, ny = v - K * gy, nzv = w + 0.08;
        const nl = Math.sqrt(nx * nx + ny * ny + nzv * nzv); nx /= nl; ny /= nl; nzv /= nl;
        const crease = cb[i] / 255;
        const ao = 0.42 + 0.58 * crease;
        const ndl = nx * Lx + ny * Ly + nzv * Lz;
        const diff = Math.max(0, (ndl + 0.12) / 1.12);
        const sky = 0.5 - 0.5 * ny;
        const bounce = Math.max(0, ny);
        const ndh = Math.max(0, nx * Hx + ny * Hy + nzv * Hz);
        const spec = 0.045 * Math.pow(ndh, 14) * crease;
        // albedo
        const m = mb[i] / 255 - 0.5, sp = sb[i] / 255 - 0.5;
        let ar = 0.17, ag = 0.166, ab = 0.158;
        const brown = (clamp(0.3 + m * 1.2, 0, 1) * 0.6 + (1 - crease) * 0.4) * 0.65;
        ar = lerp(ar, 0.155, brown); ag = lerp(ag, 0.13, brown); ab = lerp(ab, 0.1, brown);
        const tone = 0.85 + m * 0.45;
        ar *= tone; ag *= tone; ab *= tone;
        if (sp > 0.32) { const f = 1 + (sp - 0.32) * 4.5; ar *= f; ag *= f; ab *= f; }
        else if (sp < -0.36) { const f = 1 - (-0.36 - sp) * 3.5; ar *= f; ag *= f; ab *= f; }
        // grounding: the lowest part is occluded by the table
        const ground = 1 - 0.55 * sstep(0.45, 1.0, v) * (1 - 0.5 * w);
        const lit = diff * 1.45 * (0.5 + 0.5 * ao);
        let R_ = ar * (lit * 1.0 + (0.16 * sky + 0.05) * ao * 0.9 + 0.14 * bounce * ao) * ground + spec;
        let G_ = ag * (lit * 0.95 + (0.17 * sky + 0.05) * ao * 0.92 + 0.10 * bounce * ao) * ground + spec;
        let B_ = ab * (lit * 0.88 + (0.2 * sky + 0.05) * ao * 1.0 + 0.07 * bounce * ao) * ground + spec;
        const j = i * 4;
        D[j] = enc(R_); D[j + 1] = enc(G_); D[j + 2] = enc(B_); D[j + 3] = Math.round(alpha * 255);
      }
      rowL[py] = minX < 1e9 ? c - minX : 0; rowR[py] = maxX > -1e9 ? maxX - c : 0;
      if ((py & 7) === 7) yield;
    }
    cx2.putImageData(img, 0, 0);
    g.stone = { cvs, S, c, Rp, rowL, rowR };
  }

  // ---------------------------------------------------------------------
  //  broken face: rind, chalcedony bands, quartz palisade (static)
  // ---------------------------------------------------------------------
  function* genFace(g) {
    const Rp = g.Rp, nz = g.nz, o = g.o;
    const S = (Math.ceil(Rp * 1.16) * 2), c = S / 2, RY = Rp * SQ;
    const cvs = mk(S, S), cx2 = cvs.getContext('2d');
    const img = cx2.createImageData(S, S), D = img.data;
    const P1b = 0.08, P2b = 0.016;
    const rough = (x, y) => nz.n2(x * 14 + o[0], y * 14) * 0.55 + nz.n2(x * 36, y * 36 + o[1]) * 0.33 + nz.n2(x * 95 + 7, y * 95) * 0.05;
    const eps = 0.004;
    for (let py = 0; py < S; py++) {
      const y = (py + 0.5 - c) / RY;
      for (let px = 0; px < S; px++) {
        const x = (px + 0.5 - c) / Rp;
        const r = Math.sqrt(x * x + y * y);
        if (r > 1.2) continue;
        const phi = Math.atan2(y, x), e = tab(g.edge, phi);
        const q = r / e;
        const aa = 1 / (Rp * e);
        const alpha = clamp((1 - q) / aa + 0.5, 0, 1);
        if (alpha <= 0) continue;
        const qc = tab(g.cav, phi);
        const wob = 0.008 * nz.n2(Math.cos(phi) * 9 + o[0], Math.sin(phi) * 9 + r * 6) + 0.004 * nz.n2(phi * 30, r * 20);
        const d = q - qc + wob;
        const bw = 0.75 + 0.5 * (0.5 + 0.5 * nz.n2(Math.cos(phi) * 2.5 + 20, Math.sin(phi) * 2.5 + o[1]));
        const P1 = P1b * bw, P2 = P1 + P2b * (0.6 + 0.8 * (0.5 + 0.5 * nz.n2(Math.cos(phi) * 4 + 3, Math.sin(phi) * 4)));
        let R_, G_, B_, shade = 1;
        if (d < 0) {
          R_ = 0.03; G_ = 0.008; B_ = 0.05;
        } else if (d < P1) {
          // quartz palisade: violet where the crystals point inward, milky white at their roots
          const t = d / P1;
          const col = nz.n2(phi * 120 + o[2], d * 5) * 0.65 + nz.n2(phi * 330, d * 3 + 4) * 0.35;
          const f = 0.78 + 0.42 * col;
          const tp = sstep(0.0, 1.0, t + col * 0.12);
          R_ = lerp(0.36, 0.52, tp); G_ = lerp(0.24, 0.5, tp); B_ = lerp(0.5, 0.56, tp);
          if (tp < 0.5) { const u = tp / 0.5; R_ = lerp(0.16, 0.36, u); G_ = lerp(0.03, 0.24, u); B_ = lerp(0.3, 0.5, u); }
          shade = f * (0.8 + 0.25 * t);
        } else if (d < P2) {
          // thin chalcedony layer (translucent blue-grey bands)
          const t = (d - P1) / (P2 - P1);
          const band = 0.5 + 0.5 * Math.sin(t * Math.PI * 5 + 2.5 * nz.n2(phi * 6, d * 40 + o[0]));
          R_ = lerp(0.2, 0.34, band); G_ = lerp(0.22, 0.37, band); B_ = lerp(0.27, 0.42, band);
        } else {
          // rind: rough broken basalt-like rock, weathered skin at the outside
          const t = (d - P2) / Math.max(0.001, 1 - qc - P2);
          const h0 = rough(x, y), hx = rough(x + eps, y), hy = rough(x, y + eps);
          const lgt = clamp(((h0 - hx) * 0.6 + (h0 - hy) * 0.75) / eps * 0.016, -0.35, 0.35);
          const grain = nz.n2(x * 260 + o[1], y * 260) * 0.6 + nz.n2(x * 110, y * 110 + 9) * 0.4;
          const f = (0.85 + 0.22 * nz.n2(x * 6 + 3, y * 6 + o[2])) * (0.9 + 0.22 * grain);
          R_ = 0.135 * f; G_ = 0.123 * f; B_ = 0.11 * f;
          const skin = sstep(0.75, 1.0, t);
          R_ = lerp(R_, 0.075, skin); G_ = lerp(G_, 0.068, skin); B_ = lerp(B_, 0.06, skin);
          shade = 1 + lgt;
        }
        // soft band edges
        const e1 = Math.abs(d) / aa, e2 = Math.abs(d - P1) / aa, e3 = Math.abs(d - P2) / aa;
        const edgeDark = 1 - 0.2 * (1 - sstep(0, 1.5, Math.min(e2, e3))) - 0.45 * (1 - sstep(0, 1.4, e1));
        const rim = 1 - 0.4 * sstep(0.95, 1.0, q);
        const k = edgeDark * rim * shade;
        const j = (py * S + px) * 4;
        D[j] = enc(R_ * k); D[j + 1] = enc(G_ * k); D[j + 2] = enc(B_ * k); D[j + 3] = Math.round(alpha * 255);
      }
      if ((py & 7) === 7) yield;
    }
    cx2.putImageData(img, 0, 0);
    g.face = { cvs, S, c };
  }

  // ---------------------------------------------------------------------
  //  amethyst crystals: 3D hexagonal pyramids lining a hemispherical bowl
  // ---------------------------------------------------------------------
  const DZ = 0.8;    // bowl depth ratio
  const PERSP = 0.3; // deeper points appear a little smaller
  function* genCrystals(g) {
    const rnd = g.rand, Rp = g.Rp;
    const S = (Math.ceil(Rp * 1.16) * 2), c = S / 2, RY = Rp * SQ;
    // variable radius dart-throwing on the hemisphere (overlap allowed -> dense druse)
    const acc = [];
    let tries = 0;
    const MAXT = 11000;
    while (tries < MAXT) {
      for (let k = 0; k < 250 && tries < MAXT; k++, tries++) {
        const z0 = -Math.pow(rnd(), 0.85);
        const ang = rnd() * TAU, rr = Math.sqrt(Math.max(0, 1 - z0 * z0));
        const x = rr * Math.cos(ang), y = rr * Math.sin(ang), z = z0 * DZ;
        const deep = -z0;
        const big = rnd() < 0.18 ? 1.6 : 1;
        const rad = 0.043 * (0.65 + 0.7 * deep) * (0.7 + 0.55 * rnd()) * big;
        let ok = true;
        for (let j = 0; j < acc.length; j++) {
          const b = acc[j];
          const dx = b.x - x, dy = b.y - y, dz = b.z - z, md = (b.rad + rad) * 0.64;
          if (dx * dx + dy * dy + dz * dz < md * md) { ok = false; break; }
        }
        if (ok) acc.push({ x, y, z, rad, deep });
      }
      yield;
    }
    acc.sort((a, b) => a.z - b.z); // deepest first (painter's order)
    const crys = [];
    const facets = [];
    for (const s of acc) {
      const phi = Math.atan2(s.y, s.x);
      const sc = tab(g.cav, phi) * tab(g.edge, phi); // cavity radius at this angle (in R units)
      // inward axis (ellipsoid normal), strongly perturbed: real crystals grow in all directions
      let ax = -s.x, ay = -s.y, az = -s.z / (DZ * DZ);
      let n = Math.hypot(ax, ay, az); ax /= n; ay /= n; az /= n;
      ax += (rnd() - 0.5) * 0.9; ay += (rnd() - 0.5) * 0.9; az += (rnd() - 0.5) * 0.5 + 0.1;
      n = Math.hypot(ax, ay, az); ax /= n; ay /= n; az /= n;
      let ux, uy, uz;
      if (Math.abs(az) < 0.9) { ux = -ay; uy = ax; uz = 0; } else { ux = 0; uy = -az; uz = ay; }
      n = Math.hypot(ux, uy, uz); ux /= n; uy /= n; uz /= n;
      const vx = ay * uz - az * uy, vy = az * ux - ax * uz, vz = ax * uy - ay * ux;
      const w = s.rad * (1.05 + 0.3 * rnd());
      const rim = 1 - s.deep;
      const hp = w * (1.45 + 0.9 * rnd());
      const lp = w * (0.3 + 1.8 * rim * rim + 0.4 * rnd());
      const Bx = s.x + ax * lp, By = s.y + ay * lp, Bz = s.z + az * lp;
      // apex slightly off-axis -> unequal faces like a real rhombohedral termination
      const ox = (rnd() - 0.5) * 0.55 * w, oy = (rnd() - 0.5) * 0.55 * w;
      const Ax = Bx + ax * hp + ux * ox + vx * oy, Ay = By + ay * hp + uy * ox + vy * oy, Az = Bz + az * hp + uz * ox + vz * oy;
      const rot = rnd() * TAU;
      const V = [], Vb = [];
      for (let k = 0; k < 6; k++) {
        const t = rot + k * Math.PI / 3 + (rnd() - 0.5) * 0.25;
        const rk = w * (k % 2 ? 0.85 + 0.15 * rnd() : 1);
        const ct = Math.cos(t) * rk, st = Math.sin(t) * rk;
        const px = ux * ct + vx * st, py = uy * ct + vy * st, pz = uz * ct + vz * st;
        V.push([Bx + px, By + py, Bz + pz]);
        Vb.push([s.x + px, s.y + py, s.z + pz]);
      }
      const pr = (P) => { const f = 1 / (1 - P[2] * PERSP); return [c + P[0] * sc * f * Rp, c + P[1] * sc * f * RY]; };
      const faces = [];
      // prism sides
      for (let k = 0; k < 6; k++) {
        const a = Vb[k], b = Vb[(k + 1) % 6], cc = V[(k + 1) % 6], d = V[k];
        let nx = (a[0] + b[0]) / 2 - s.x, ny = (a[1] + b[1]) / 2 - s.y, nzv = (a[2] + b[2]) / 2 - s.z;
        n = Math.hypot(nx, ny, nzv); nx /= n; ny /= n; nzv /= n;
        if (nzv <= 0.03) continue;
        const pa = pr(a), pb = pr(b), pc = pr(cc), pd = pr(d);
        const g0 = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2], g1 = [(pc[0] + pd[0]) / 2, (pc[1] + pd[1]) / 2];
        faces.push({ pts: [pa, pb, pc, pd], n: [nx, ny, nzv], g: [g0, g1], kind: 0, j: 0.8 + 0.35 * rnd(), st: 0 });
      }
      // pyramid
      const pA = pr([Ax, Ay, Az]);
      for (let k = 0; k < 6; k++) {
        const a = V[k], b = V[(k + 1) % 6];
        const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
        const e2x = Ax - a[0], e2y = Ay - a[1], e2z = Az - a[2];
        let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nzv = e1x * e2y - e1y * e2x;
        const mx = (a[0] + b[0] + Ax) / 3 - Bx, my = (a[1] + b[1] + Ay) / 3 - By, mz = (a[2] + b[2] + Az) / 3 - Bz;
        if (nx * mx + ny * my + nzv * mz < 0) { nx = -nx; ny = -ny; nzv = -nzv; }
        n = Math.hypot(nx, ny, nzv); nx /= n; ny /= n; nzv /= n;
        if (nzv <= 0.02) continue;
        const pa = pr(a), pb = pr(b);
        const g0 = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2];
        faces.push({ pts: [pa, pb, pA], n: [nx, ny, nzv], g: [g0, pA], kind: 1, j: 0.78 + 0.4 * rnd(), st: rnd() < 0.14 ? 0.3 + 0.7 * rnd() : 0 });
        const fx = (pa[0] + pb[0] + pA[0] * 1.4) / 3.4, fy = (pa[1] + pb[1] + pA[1] * 1.4) / 3.4;
        const f3 = 1 / (1 - Az * PERSP);
        facets.push({ x: fx, y: fy, nx, ny, nz: nzv, mx: (a[0] + b[0] + Ax) / 3, my: (a[1] + b[1] + Ay) / 3, mz: (a[2] + b[2] + Az) / 3, w: w * sc * f3, ph: rnd() * TAU });
      }
      const ridges = [];
      for (let k = 0; k < 6; k++) { const pv = pr(V[k]); ridges.push(pv[0], pv[1]); }
      const sat = clamp(0.5 + 0.5 * s.deep + (rnd() - 0.5) * 0.45, 0.22, 1);
      const hue = (rnd() - 0.5);
      crys.push({ faces, ridges, apex: pA, mid: [Bx + ax * hp * 0.4, By + ay * hp * 0.4, Bz + az * hp * 0.4], deep: s.deep, sat, hue });
    }
    // cavity clip path, layer bounds
    const N = 200, cavPts = [];
    let maxR = 0;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU - Math.PI;
      const rr = (tab(g.cav, a) + 0.006) * tab(g.edge, a);
      maxR = Math.max(maxR, rr);
      cavPts.push([c + Math.cos(a) * rr * Rp, c + Math.sin(a) * rr * RY]);
    }
    const half = Math.ceil(maxR * Rp) + 3;
    const box = { x0: c - half, y0: Math.floor(c - maxR * RY) - 3, w: half * 2, h: Math.ceil(maxR * RY) * 2 + 6 };
    const F = facets.length, fa = {
      n: F, x: new Float32Array(F), y: new Float32Array(F), nx: new Float32Array(F), ny: new Float32Array(F), nz: new Float32Array(F),
      mx: new Float32Array(F), my: new Float32Array(F), mz: new Float32Array(F), w: new Float32Array(F), ph: new Float32Array(F),
    };
    facets.forEach((f, i) => { fa.x[i] = f.x; fa.y[i] = f.y; fa.nx[i] = f.nx; fa.ny[i] = f.ny; fa.nz[i] = f.nz; fa.mx[i] = f.mx; fa.my[i] = f.my; fa.mz[i] = f.mz; fa.w[i] = f.w; fa.ph[i] = f.ph; });
    g.crys = { list: crys, cavPts, box, S, c, facets: fa };
    stats.crystals = crys.length; stats.facets = F;
  }

  function bowlShadow(mx, my, mz, l) {
    if (l[2] <= 0.02) return 0;
    const t = -mz / l[2];
    const ex = mx + t * l[0], ey = my + t * l[1];
    const rr = Math.sqrt(ex * ex + ey * ey);
    return 1 - sstep(0.8, 1.15, rr);
  }

  function* genLayer(g, k) {
    while (!g.crys) yield;
    const C = g.crys, box = C.box;
    const cvs = mk(box.w, box.h), x = cvs.getContext('2d', { willReadFrequently: true });
    x.translate(-box.x0, -box.y0);
    const l = layerLight(k);
    let hx = l[0], hy = l[1], hz = l[2] + 1; const hn = Math.hypot(hx, hy, hz); hx /= hn; hy /= hn; hz /= hn;
    x.beginPath();
    C.cavPts.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])));
    x.closePath();
    x.clip();
    // dark depths
    const cx0 = C.c, cy0 = C.c, rr = box.w / 2;
    const bg = x.createRadialGradient(cx0 - l[0] * rr * 0.3, cy0 - l[1] * rr * 0.3, 0, cx0, cy0, rr);
    bg.addColorStop(0, 'rgb(30,8,44)'); bg.addColorStop(0.7, 'rgb(16,4,26)'); bg.addColorStop(1, 'rgb(8,2,13)');
    x.fillStyle = bg;
    x.fillRect(box.x0, box.y0, box.w, box.h);
    x.lineJoin = 'round';
    const lw = Math.max(0.5, g.Rp / 520);
    let cnt = 0;
    for (const cr of C.list) {
      const shHard = bowlShadow(cr.mid[0], cr.mid[1], cr.mid[2], l);
      const sh = 0.2 + 0.8 * shHard;  // light scattered inside the bowl fills the rim shadow a little
      const ao = 0.35 + 0.65 * (1 - cr.deep * 0.85);
      const s = cr.sat;
      // albedo: pale/white at the root -> deep violet at the tip (colour zoning)
      const tr = lerp(0.5, 0.17 + cr.hue * 0.06, s), tg = lerp(0.42, 0.016, s), tb = lerp(0.64, 0.4 - cr.hue * 0.05, s);
      const br = lerp(0.6, 0.3, s), bgc = lerp(0.52, 0.13, s), bb = lerp(0.7, 0.5, s);
      let specMax = 0;
      for (const f of cr.faces) {
        const n = f.n;
        const ndl = n[0] * l[0] + n[1] * l[1] + n[2] * l[2];
        const diff = Math.max(0, ndl) * sh;
        const ndh = Math.max(0, n[0] * hx + n[1] * hy + n[2] * hz);
        const spec = (Math.pow(ndh, 60) * 1.1 + Math.pow(ndh, 10) * 0.05) * shHard;
        if (spec > specMax) specMax = spec;
        const trans = (Math.max(0, -ndl) * 0.4 + 0.1) * sh;
        const amb = 0.045 * ao;
        const kd = (f.kind ? 1.35 : 0.85) * diff * f.j;
        const ts = trans * (0.4 + 0.6 * s);
        const lc = (ar, ag, ab, sp) => [
          ar * (amb * 1.0 + kd) + ts * 0.32 + sp,
          ag * (amb * 0.8 + kd * 0.95) + ts * 0.07 + sp * 0.95,
          ab * (amb * 1.3 + kd * 0.92) + ts * 0.42 + sp,
        ];
        const c0 = lc(br, bgc, bb, spec * 0.7), c1 = lc(tr, tg, tb, spec);
        const gr = x.createLinearGradient(f.g[0][0], f.g[0][1], f.g[1][0], f.g[1][1]);
        gr.addColorStop(0, rgb(c0[0], c0[1], c0[2]));
        if (f.st > 0) {
          // a window-like reflection streak across the face
          const k2 = f.st * (0.25 + 0.75 * sh);
          gr.addColorStop(0.42, rgb(lerp(c0[0], c1[0], 0.42) + k2 * 0.5, lerp(c0[1], c1[1], 0.42) + k2 * 0.45, lerp(c0[2], c1[2], 0.42) + k2 * 0.55));
        }
        gr.addColorStop(1, rgb(c1[0], c1[1], c1[2]));
        x.fillStyle = gr;
        const p = f.pts;
        x.beginPath(); x.moveTo(p[0][0], p[0][1]);
        for (let i = 1; i < p.length; i++) x.lineTo(p[i][0], p[i][1]);
        x.closePath(); x.fill();
      }
      const ra = clamp(0.03 + 0.5 * specMax + 0.05 * sh, 0, 0.7);
      x.strokeStyle = 'rgba(250,232,255,' + ra.toFixed(3) + ')';
      x.lineWidth = lw;
      x.beginPath();
      const R2 = cr.ridges, A = cr.apex;
      for (let i = 0; i < 12; i += 2) { x.moveTo(A[0], A[1]); x.lineTo(R2[i], R2[i + 1]); }
      x.stroke();
      if (++cnt % 50 === 0) { x.getImageData(0, 0, 1, 1); yield; } // rasterise in small slices
    }
    // inner shadow along the rim (the cut edge occludes the bowl)
    x.globalCompositeOperation = 'source-atop';
    const ig = x.createRadialGradient(cx0, cy0, rr * 0.6, cx0, cy0, rr * 1.0);
    ig.addColorStop(0, 'rgba(8,0,14,0)'); ig.addColorStop(1, 'rgba(8,0,14,0.3)');
    x.fillStyle = ig; x.fillRect(box.x0, box.y0, box.w, box.h);
    x.getImageData(0, 0, 1, 1); // force rasterisation now (so the cost is paid inside the job budget)
    g.layers[k] = cvs;
  }

  // ---------------------------------------------------------------------
  //  fissure (future split line) and crack networks
  // ---------------------------------------------------------------------
  function makeFissure(g) {
    const r = g.rand, n = 60;
    const xs = new Float32Array(n + 1);
    xs[0] = (r() - 0.5) * 0.1; xs[n] = (r() - 0.5) * 0.1;
    const md = (i0, i1, amp) => {
      if (i1 - i0 < 2) return;
      const m = (i0 + i1) >> 1;
      xs[m] = (xs[i0] + xs[i1]) / 2 + (r() - 0.5) * amp;
      md(i0, m, amp * 0.56); md(m, i1, amp * 0.56);
    };
    md(0, n, 0.2);
    const y0 = -g.eTop * 1.04, y1 = g.eBot * 1.04;
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push([xs[i], lerp(y0, y1, i / n) + (i > 0 && i < n ? (r() - 0.5) * 0.012 : 0)]);
    g.fiss = mkPoly(pts);
    g.fissRev = mkPoly(pts.slice().reverse());
    g.fissMaxX = Math.max(...xs.map(Math.abs));
  }
  function mkPoly(pts) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { pts, cum, L: cum[cum.length - 1] };
  }
  function fissXAt(g, y) {
    const p = g.fiss.pts;
    for (let i = 1; i < p.length; i++) {
      if (p[i][1] >= y) { const t = (y - p[i - 1][1]) / (p[i][1] - p[i - 1][1] || 1); return lerp(p[i - 1][0], p[i][0], clamp(t, 0, 1)); }
    }
    return p[p.length - 1][0];
  }

  function makeCracks(g, x, y, t0) {
    const r = g.rand;
    const nb = 2 + (r() < 0.35 ? 1 : 0);
    const toward = fissXAt(g, y) > x ? 0 : Math.PI;
    for (let b = 0; b < nb; b++) {
      let a = r() * TAU;
      if (b === 0) a = toward + (r() - 0.5) * 1.3;
      branch(g, x, y, a, 0.14 + r() * 0.22, 2.1 + r() * 0.9, t0 + b * 0.04, 0);
    }
    // tiny star fractures at the impact point
    const ns = 3 + Math.floor(r() * 2);
    for (let k = 0; k < ns; k++) {
      const a = (k / ns) * TAU + r() * 0.9, L = 0.014 + r() * 0.022;
      g.cracks.push({ poly: mkPoly([[x, y], [x + Math.cos(a) * L, y + Math.sin(a) * L]]), w: 0.8, born: t0, dur: 0.05 });
    }
  }
  function branch(g, x, y, a, len, w, born, depth) {
    const r = g.rand, pts = [[x, y]], spawns = [];
    let L = 0;
    const a0 = a;
    while (L < len) {
      a = a0 + (a - a0) * 0.6 + (r() - 0.5) * 0.75;
      const st = 0.022 + r() * 0.03;
      x += Math.cos(a) * st; y += Math.sin(a) * st;
      pts.push([x, y]); L += st;
      if (x * x + y * y > 1.15) break;
      if (depth < 1 && L > 0.05 && r() < 0.1) spawns.push([x, y, a + (r() < 0.5 ? -1 : 1) * (0.6 + r() * 0.7), L]);
    }
    const dur = 0.06 + L * 0.85;
    g.cracks.push({ poly: mkPoly(pts), w, born, dur });
    for (const s of spawns) branch(g, s[0], s[1], s[2], len * (0.3 + r() * 0.35), w * 0.55, born + dur * (s[3] / L), depth + 1);
  }

  // draws the visible part [0, sMax] of a polyline as a tapered dark fissure with a lit lip
  const _L = [], _Rr = [];
  function crackShape(x, poly, sMax, wFn, sx, sy) {
    const p = poly.pts, cum = poly.cum;
    _L.length = 0; _Rr.length = 0;
    let lastX = 0, lastY = 0, n = 0;
    for (let i = 0; i < p.length; i++) {
      let px, py, s = cum[i];
      if (s > sMax) {
        if (i === 0) break;
        const t = (sMax - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
        px = lerp(p[i - 1][0], p[i][0], t); py = lerp(p[i - 1][1], p[i][1], t); s = sMax;
      } else { px = p[i][0]; py = p[i][1]; }
      // direction
      const j0 = Math.max(0, i - 1), j1 = Math.min(p.length - 1, i + 1);
      let dx = (p[j1][0] - p[j0][0]) * sx, dy = (p[j1][1] - p[j0][1]) * sy;
      const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
      const w = wFn(s) * 0.5;
      const X = px * sx, Y = py * sy;
      _L.push(X - dy * w, Y + dx * w); _Rr.push(X + dy * w, Y - dx * w);
      lastX = X; lastY = Y; n++;
      if (s >= sMax) break;
    }
    if (n < 2) return null;
    x.moveTo(_L[0], _L[1]);
    for (let i = 2; i < _L.length; i += 2) x.lineTo(_L[i], _L[i + 1]);
    x.lineTo(lastX, lastY);
    for (let i = _Rr.length - 2; i >= 0; i -= 2) x.lineTo(_Rr[i], _Rr[i + 1]);
    x.closePath();
    return n;
  }
  function crackLip(x, poly, sMax, wFn, sx, sy, off) {
    const p = poly.pts, cum = poly.cum;
    let started = false;
    for (let i = 0; i < p.length; i++) {
      let px, py, s = cum[i];
      if (s > sMax) {
        if (i === 0) break;
        const t = (sMax - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
        px = lerp(p[i - 1][0], p[i][0], t); py = lerp(p[i - 1][1], p[i][1], t); s = sMax;
      } else { px = p[i][0]; py = p[i][1]; }
      const o = wFn(s) * 0.5 + off;
      const X = px * sx + o * 0.6, Y = py * sy + o * 0.8;
      if (!started) { x.moveTo(X, Y); started = true; } else x.lineTo(X, Y);
      if (s >= sMax) break;
    }
  }

  // draw all cracks + fissure in stone-local px coordinates (origin = stone centre)
  function drawCracks(x, g, t, Rpx, unitPx, glow) {
    x.setLineDash([]);
    const sx = Rpx, sy = Rpx * SQ;
    const ws = unitPx; // width scale (px per "crack width unit")
    // fissure pieces
    const fs = g.fissShown;
    const items = [];
    if (fs > 0.001) {
      const L = g.fiss.L, half = fs * 0.5 * L;
      const wf = (s) => ws * 3.0 * (0.35 + 0.65 * Math.sin(Math.PI * clamp(s / L, 0, 1))) * (0.5 + 0.5 * fs);
      const wr = (s) => wf(L - s);
      items.push([g.fiss, Math.min(L, half + 0.0001), wf]);
      items.push([g.fissRev, Math.min(L, half + 0.0001), wr]);
    }
    for (const c of g.cracks) {
      const p = clamp((t - c.born) / c.dur, 0, 1);
      if (p <= 0) continue;
      const L = c.poly.L, sMax = p * L, w0 = c.w;
      const wf = (s) => ws * w0 * (1 - 0.8 * (s / L)) * (0.4 + 0.6 * clamp((sMax - s) / 0.03 + 0.2, 0, 1));
      items.push([c.poly, sMax, wf]);
    }
    // soft shading around the cracks (gives them depth)
    x.strokeStyle = 'rgba(30,24,20,0.16)';
    x.lineWidth = ws * 3.2; x.lineJoin = 'round'; x.lineCap = 'round';
    x.beginPath();
    for (const it of items) crackLip(x, it[0], it[1], () => 0, sx, sy, 0);
    x.stroke();
    // lit lips (lower-right edge of each crack catches the light)
    x.strokeStyle = 'rgba(214,206,192,0.30)';
    x.lineWidth = Math.max(0.6, ws * 0.7);
    x.beginPath();
    for (const it of items) crackLip(x, it[0], it[1], it[2], sx, sy, ws * 0.45);
    x.stroke();
    // dark gaps
    x.fillStyle = 'rgba(24,19,16,0.86)';
    x.beginPath();
    for (const it of items) crackShape(x, it[0], it[1], it[2], sx, sy);
    x.fill();
    // purple glimpse inside the main fissure
    if (glow > 0.01 && fs > 0.001) {
      x.save();
      x.globalCompositeOperation = 'lighter';
      x.strokeStyle = 'rgba(160,80,255,' + (0.5 * glow).toFixed(3) + ')';
      x.lineWidth = ws * (1.0 + 2.2 * glow);
      x.lineCap = 'round';
      if (glow < 0.9) x.setLineDash([ws * 2, ws * 9, ws * 1, ws * 15, ws * 3, ws * 11]);
      x.beginPath();
      const L = g.fiss.L, half = fs * 0.5 * L;
      const center = (s) => 0;
      crackLip(x, g.fiss, half, center, sx, sy, 0);
      crackLip(x, g.fissRev, half, center, sx, sy, 0);
      x.stroke();
      x.strokeStyle = 'rgba(235,210,255,' + (0.55 * glow).toFixed(3) + ')';
      x.lineWidth = ws * 0.7;
      x.stroke();
      x.setLineDash([]);
      x.restore();
    }
  }

  // =====================================================================
  //  particles
  // =====================================================================
  const parts = [];
  function spawnChips(x, y, n, power, floorY) {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
      const v = (120 + Math.random() * 260) * power;
      const sz = (1.5 + Math.random() * 3.5) * (LY.R / 250) * (power > 1.2 ? 1.4 : 1);
      const pts = [];
      const m = 4 + ((Math.random() * 3) | 0);
      for (let k = 0; k < m; k++) { const t = (k / m) * TAU; const rr = sz * (0.6 + Math.random() * 0.6); pts.push(Math.cos(t) * rr, Math.sin(t) * rr); }
      const shade = 70 + Math.random() * 70;
      parts.push({ type: 0, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 18, pts, life: 2.6 + Math.random(), age: 0, floor: floorY + Math.random() * LY.R * 0.25, col: 'rgb(' + (shade | 0) + ',' + ((shade * 0.96) | 0) + ',' + ((shade * 0.9) | 0) + ')' });
    }
  }
  function spawnDust(x, y, n, power) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = (15 + Math.random() * 60) * power;
      parts.push({ type: 1, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 15, r: (6 + Math.random() * 10) * (LY.R / 250) * power, grow: 18 + Math.random() * 24, life: 0.9 + Math.random() * 0.9, age: 0, a: 0.35 + Math.random() * 0.25 });
    }
  }
  function spawnGlints(x, y, n, spread) {
    for (let i = 0; i < n; i++) {
      parts.push({ type: 2, x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * spread * 1.4, vx: (Math.random() - 0.5) * 30, vy: -10 - Math.random() * 30, s: (10 + Math.random() * 22) * (LY.R / 250), life: 0.5 + Math.random() * 0.9, age: 0, delay: Math.random() * 0.5 });
    }
  }
  function updateParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.age += dt;
      if (p.age > p.life) { parts.splice(i, 1); continue; }
      if (p.type === 0) {
        p.vy += 1500 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        if (p.y > p.floor && p.vy > 0) { p.y = p.floor; p.vy *= -0.32; p.vx *= 0.55; p.vr *= 0.5; if (Math.abs(p.vy) < 40) { p.vy = 0; p.vx *= 0.8; p.vr = 0; } }
      } else if (p.type === 1) {
        p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 2.2 * dt; p.vy *= 1 - 2.2 * dt; p.vy -= 6 * dt; p.r += p.grow * dt;
      } else {
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
    }
  }
  function drawParts(x) {
    for (const p of parts) {
      if (p.delay > 0) continue;
      const lt = p.age / p.life;
      if (p.type === 0) {
        x.globalAlpha = 1 - sstep(0.75, 1, lt);
        x.save(); x.translate(p.x, p.y); x.rotate(p.rot);
        x.fillStyle = p.col; x.beginPath();
        x.moveTo(p.pts[0], p.pts[1]);
        for (let k = 2; k < p.pts.length; k += 2) x.lineTo(p.pts[k], p.pts[k + 1]);
        x.closePath(); x.fill(); x.restore();
      } else if (p.type === 1) {
        x.globalAlpha = p.a * (1 - lt) * (1 - lt);
        x.drawImage(SPR.dust, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      }
    }
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'lighter';
    for (const p of parts) {
      if (p.type !== 2 || p.delay > 0) continue;
      const lt = p.age / p.life, a = Math.sin(Math.PI * lt);
      x.globalAlpha = a;
      const s = p.s * (0.6 + 0.4 * a);
      x.drawImage(SPR.star, p.x - s, p.y - s, s * 2, s * 2);
    }
    x.globalCompositeOperation = 'source-over';
    x.globalAlpha = 1;
  }

  // =====================================================================
  //  audio (synthesised with WebAudio, no files)
  // =====================================================================
  let AC = null, master = null, noiseBuf = null, verb = null;
  function initAudio() {
    try {
      if (!AC) {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return;
        AC = new C();
        master = AC.createGain(); master.gain.value = 0.9;
        const comp = AC.createDynamicsCompressor();
        master.connect(comp); comp.connect(AC.destination);
        noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        // simple feedback delay as "room"
        const dl = AC.createDelay(); dl.delayTime.value = 0.11;
        const fb = AC.createGain(); fb.gain.value = 0.32;
        const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3800;
        verb = AC.createGain(); verb.gain.value = 0.5;
        verb.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(master);
        // unlock (iOS)
        const b = AC.createBuffer(1, 1, 22050), s = AC.createBufferSource(); s.buffer = b; s.connect(AC.destination); s.start(0);
      }
      if (AC.state === 'suspended') AC.resume();
    } catch (e) { AC = null; }
  }
  function nburst(t, dur, type, freq, q, gain, dest) {
    if (!AC) return;
    const s = AC.createBufferSource(); s.buffer = noiseBuf;
    const f = AC.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const gn = AC.createGain();
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(gain, t + 0.003);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(gn); gn.connect(dest || master);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  function thump(t, f0, f1, dur, gain) {
    if (!AC) return;
    const o = AC.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const gn = AC.createGain();
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gn); gn.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function sTap(power) {
    if (!AC) return;
    const t = AC.currentTime + 0.005;
    thump(t, 210 + Math.random() * 40, 90, 0.14, 0.5 * power);
    nburst(t, 0.06, 'bandpass', 2400 + Math.random() * 900, 1.3, 0.55 * power);
    nburst(t, 0.03, 'highpass', 5000, 0.7, 0.25 * power);
  }
  function sCrackle(n, span, vol) {
    if (!AC) return;
    const t = AC.currentTime + 0.02;
    for (let i = 0; i < n; i++) nburst(t + Math.random() * span, 0.008 + Math.random() * 0.025, 'highpass', 2500 + Math.random() * 4000, 0.8, (0.05 + Math.random() * 0.18) * vol);
  }
  function chime(t, f, vol, dur) {
    if (!AC) return;
    const o = AC.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const o2 = AC.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2.76;
    const gn = AC.createGain(), g2 = AC.createGain(); g2.gain.value = 0.18;
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gn); o2.connect(g2); g2.connect(gn); gn.connect(master); gn.connect(verb);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
  const PENTA = [0, 2, 4, 7, 9];
  const noteF = (n) => 440 * Math.pow(2, n / 12);
  function sSplit() {
    if (!AC) return;
    const t = AC.currentTime + 0.01;
    nburst(t, 0.28, 'lowpass', 1800, 0.7, 0.9);
    nburst(t, 0.12, 'bandpass', 3200, 1.1, 0.7);
    thump(t, 150, 55, 0.35, 0.8);
    sCrackle(14, 0.25, 1);
    for (let i = 0; i < 7; i++) {
      const n = PENTA[i % 5] + 12 * Math.floor(i / 5) + 15;
      chime(t + 0.55 + i * 0.085, noteF(n), 0.12, 1.8);
    }
  }
  let lastChime = 0;
  function sSparkle(vol) {
    if (!AC) return;
    const t = AC.currentTime;
    if (t - lastChime < 0.13) return;
    lastChime = t;
    const n = PENTA[(Math.random() * 5) | 0] + 12 * (1 + ((Math.random() * 2) | 0)) + 15;
    chime(t + 0.01, noteF(n), 0.05 * vol, 1.4);
  }

  // =====================================================================
  //  game state
  // =====================================================================
  let state = 'intro', stateT = 0, T = 0;
  let lastHit = -10, autoHits = 0;
  let splitT = 0, revealT = 0, outroT = 0;
  const wob = { a: 0, va: 0, s: 0, vs: 0, x: 0, vx: 0 };
  let light = { az: -2.3, el: 0.78, taz: -2.3, tel: 0.78 };
  let pointer = { down: false, x: 0, y: 0, t: 0 };
  let flash = 0;
  let lastInteract = 0;
  let btnShow = 0;
  let firstHitDone = false;

  function stoneCY(g) { return LY.contactY - LY.R * SQ * g.eBot; }

  function setState(s) { state = s; stateT = 0; }

  function hit(px, py, auto) {
    const g = geo;
    if (!g || !g.stone) return;
    const R = LY.R, cy = stoneCY(g);
    let x = (px - LY.cx) / R, y = (py - cy) / (R * SQ);
    if (auto) {
      const a = Math.random() * TAU, rr = 0.25 + Math.random() * 0.45;
      x = Math.cos(a) * rr; y = Math.sin(a) * rr * 0.9;
    }
    const r = Math.hypot(x, y), lim = 0.76;
    if (r > lim) { x *= lim / r; y *= lim / r; }
    if (g.impacts.length) {
      // choose a nearby spot that is not already cracked (children tap the same place a lot)
      let best = null, bs = -1e9;
      for (let k = 0; k < 10; k++) {
        const rr2 = k === 0 ? 0 : 0.12 + Math.random() * 0.35, aa = Math.random() * TAU;
        let cx2 = x + Math.cos(aa) * rr2, cy2 = y + Math.sin(aa) * rr2;
        const m = Math.hypot(cx2, cy2); if (m > lim) { cx2 *= lim / m; cy2 *= lim / m; }
        let md = 9;
        for (const im of g.impacts) md = Math.min(md, Math.hypot(im.x - cx2, im.y - cy2));
        const sc = Math.min(md, 0.3) - 0.35 * rr2;
        if (sc > bs) { bs = sc; best = [cx2, cy2]; }
      }
      x = best[0]; y = best[1];
    }
    x += (Math.random() - 0.5) * 0.05; y += (Math.random() - 0.5) * 0.05;
    g.taps++;
    lastHit = T;
    firstHitDone = true;
    g.impacts.push({ x, y, s: 0.035 + Math.random() * 0.02, t: T });
    makeCracks(g, x, y, T);
    g.fissTarget = clamp((g.taps - 1) / (TAPS_NEED - 1), 0, 1);
    const side = x < 0 ? -1 : 1;
    wob.va += -side * (auto ? 0.12 : 0.22);
    wob.vs -= auto ? 1.2 : 2.2;
    wob.vx += side * (auto ? -10 : -24);
    const sx = LY.cx + x * R, sy = cy + y * R * SQ;
    spawnChips(sx, sy, auto ? 3 : 5, 1, LY.contactY);
    spawnDust(sx, sy, auto ? 4 : 7, 1);
    sTap(auto ? 0.6 : 1);
    sCrackle(4 + g.taps, 0.2, 0.7);
  }

  function startSplit() {
    const g = geo;
    finishJobsNamed(['stone', 'face', 'crys', 'layer' + NLAY, 'layer1', 'layer3']);
    // bake cracks into a copy of the stone sprite for the halves
    const st = g.stone;
    const ext = mk(st.S, st.S), ex = ext.getContext('2d');
    ex.drawImage(st.cvs, 0, 0);
    ex.save(); ex.translate(st.c, st.c);
    const sc = st.Rp / LY.R;
    ex.save(); ex.scale(sc, sc);
    ex.clip(g.outline);
    drawImpacts(ex, g, 1);
    drawCracks(ex, g, T + 100, LY.R, LY.R / 250, 0);
    ex.restore(); ex.restore();
    g.ext = ext;
    setState('split');
    splitT = 0;
  }

  // ---------------------------------------------------------------------
  //  update
  // ---------------------------------------------------------------------
  function update(dt) {
    T += dt; stateT += dt;
    const g = geo;
    // spring wobble
    wob.va += (-wob.a * 260 - wob.va * 11) * dt; wob.a += wob.va * dt;
    wob.vs += (-wob.s * 420 - wob.vs * 16) * dt; wob.s += wob.vs * dt;
    wob.vx += (-wob.x * 300 - wob.vx * 14) * dt; wob.x += wob.vx * dt;
    wob.a = clamp(wob.a, -0.06, 0.06);
    updateParts(dt);
    flash = Math.max(0, flash - dt * 2.2);

    if (state === 'intro') {
      if (g.stone) { setState('tap'); g.appear = 0; }
    } else if (state === 'tap') {
      g.appear = Math.min(1, g.appear + dt / 0.8);
      g.fissShown = Math.min(g.fissTarget, g.fissShown + dt * 0.9);
      if (stateT > AUTO_START && T - lastHit > AUTO_EVERY && g.taps < TAPS_NEED) { hit(0, 0, true); autoHits++; }
      if (g.taps >= TAPS_NEED && g.fissShown >= 0.999) {
        const grown = g.cracks.every((c) => T - c.born >= c.dur);
        if (grown || T - lastHit > 1.2) startSplit();
      }
    } else if (state === 'split') {
      const prev = splitT;
      splitT += dt;
      const s = splitT;
      if (prev < 0.02 && s >= 0.02) sCrackle(18, 0.35, 0.9);
      if (prev < 0.36 && s >= 0.36) {
        sSplit();
        flash = 0.7;
        const cy = stoneCY(g);
        for (let k = 0; k < 6; k++) {
          const y = cy + (k / 5 - 0.5) * 1.6 * LY.R * SQ;
          spawnChips(LY.cx, y, 4, 1.5, LY.contactY);
          spawnDust(LY.cx, y, 3, 1.4);
        }
        spawnGlints(LY.cx, cy, 14, LY.R * 0.3);
      }
      if (prev < 1.78 && s >= 1.78) {
        // landing
        spawnDust(LY.cx - LY.R * 1.12, LY.contactY, 5, 1.1);
        spawnDust(LY.cx + LY.R * 1.12, LY.contactY, 5, 1.1);
        if (AC) thump(AC.currentTime, 120, 60, 0.18, 0.35);
      }
      if (prev < 1.95 && s >= 1.95) {
        const cy = stoneCY(g);
        spawnGlints(LY.cx - LY.R * 1.12, cy, 10, LY.R * 1.2);
        spawnGlints(LY.cx + LY.R * 1.12, cy, 10, LY.R * 1.2);
      }
      if (s >= 2.2) { setState('reveal'); revealT = 0; }
    } else if (state === 'reveal') {
      revealT += dt;
      // light: slow orbit, or follow the finger
      if (pointer.down) {
        const mx = LY.cx, my = stoneCY(g);
        const dx = (pointer.x - mx) / (LY.R * 2.2), dy = (pointer.y - my) / (LY.R * 1.6);
        const d = Math.hypot(dx, dy);
        light.taz = Math.atan2(dy, dx);
        light.tel = lerp(1.32, 0.42, clamp(d, 0, 1));
      } else if (T - lastInteract > 2.5) {
        const tt = revealT * 0.22;
        light.taz = -2.3 + 0.75 * Math.sin(tt) + 0.25 * Math.sin(tt * 2.3 + 1);
        light.tel = 0.78 + 0.22 * Math.sin(tt * 1.37 + 0.5);
      }
      let daz = light.taz - light.az;
      daz = Math.atan2(Math.sin(daz), Math.cos(daz));
      const k = 1 - Math.exp(-dt * (pointer.down ? 7 : 2.5));
      light.az += daz * k; light.el += (light.tel - light.el) * k;
      btnShow = revealT > 10 ? Math.min(1, btnShow + dt * 1.5) : 0;
    } else if (state === 'outro') {
      outroT += dt;
      if (outroT > 0.6 && !geo.next) {
        geo.next = true;
        parts.length = 0;
        geo = newGeode(nextSeed = (nextSeed * 16807) % 2147483647 || 7);
        runJobs(40);
        setState('intro');
        firstHitDone = false; lastHit = -10; autoHits = 0; btnShow = 0;
        light = { az: -2.3, el: 0.78, taz: -2.3, tel: 0.78 };
      }
    }
  }

  // ---------------------------------------------------------------------
  //  drawing
  // ---------------------------------------------------------------------
  function drawImpacts(x, g, a) {
    const R = LY.R;
    x.globalAlpha = 0.55 * a;
    for (const im of g.impacts) {
      const s = im.s * R;
      x.drawImage(SPR.bruise, im.x * R - s, im.y * R * SQ - s * SQ, s * 2, s * 2 * SQ);
    }
    x.globalAlpha = 1;
  }

  function drawShadow(cx, cy, w, h, a) {
    ctx.globalAlpha = a;
    ctx.drawImage(SPR.shadow, cx - w / 2, cy - h / 2, w, h);
    ctx.globalAlpha = 1;
  }

  function drawStone(g) {
    const R = LY.R, st = g.stone, k = R / st.Rp;
    const cy = stoneCY(g);
    const ap = easeOut(g.appear);
    // shadows on the table
    drawShadow(LY.cx + R * 0.32, LY.contactY - R * 0.1, R * 2.6, R * 0.62, 0.42 * ap);
    drawShadow(LY.cx + R * 0.05, LY.contactY - R * 0.015, R * 1.5, R * 0.22, 0.75 * ap);
    // subtle shake right before the split
    let jx = 0, jy = 0;
    if (state === 'split') { const s = Math.min(1, splitT / 0.36); jx = (Math.random() - 0.5) * 3 * s; jy = (Math.random() - 0.5) * 1.5 * s; }
    ctx.save();
    const bottom = R * SQ * g.eBot;
    ctx.translate(LY.cx + wob.x + jx, cy + bottom + jy);
    ctx.rotate(wob.a);
    ctx.scale(1 + wob.s * 0.01, 1 - wob.s * 0.012);
    ctx.translate(0, -bottom);
    ctx.globalAlpha = ap;
    ctx.drawImage(st.cvs, -st.c * k, -st.c * k, st.S * k, st.S * k);
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.clip(g.outline);
    drawImpacts(ctx, g, ap);
    let glow = sstep(0.72, 1, g.fissShown) * 0.55;
    if (state === 'split') glow = 0.5 + 1.5 * Math.min(1, splitT / 0.36);
    glow *= 0.85 + 0.15 * Math.sin(T * 9);
    drawCracks(ctx, g, T, R, R / 250, glow);
    ctx.restore();
    ctx.restore();
  }

  // weights of the pre-lit crystal layers for a given light direction
  function layerWeights(g, az, el) {
    const wf = clamp((el - LAYER_EL_SIDE) / (LAYER_EL_FRONT - LAYER_EL_SIDE), 0, 1);
    let a = (az + Math.PI) / (TAU / NLAY);
    a = ((a % NLAY) + NLAY) % NLAY;
    const i0 = Math.floor(a) % NLAY, i1 = (i0 + 1) % NLAY, f = a - Math.floor(a);
    let list = [[i0, (1 - wf) * (1 - f)], [i1, (1 - wf) * f], [NLAY, wf]];
    for (const e of list) e[1] *= sstep(0.04, 0.14, e[1]);
    list = list.filter((e) => e[1] > 0.002 && g.layers[e[0]]);
    if (!list.length) {
      // fallback to whatever is ready (nearest available)
      for (const kk of [NLAY, i0, i1, 1, 3, 0, 2, 4, 7, 5, 6]) if (g.layers[kk]) return [[kk, 1]];
      return [];
    }
    list.sort((p, q) => q[1] - p[1]);
    return list;
  }

  const sparkBuf = [];
  function drawFaceContent(g, mirror, l3, az, el, k, alpha, sparkle) {
    const C = g.crys;
    if (C) {
      const lw = layerWeights(g, mirror ? Math.PI - az : az, el);
      let acc = 0;
      const b = C.box;
      for (const [idx, w] of lw) {
        if (SKIP.indexOf('layers') >= 0) break;
        acc += w;
        ctx.globalAlpha = alpha * (w / acc);
        ctx.drawImage(g.layers[idx], (b.x0 - C.c) * k, (b.y0 - C.c) * k, b.w * k, b.h * k);
      }
      ctx.globalAlpha = 1;
      // directional falloff across the whole broken face (only while turning; at rest it is baked in the cache)
      const lm = mirror ? [-l3[0], l3[1], l3[2]] : l3, R = LY.R;
      if (!g.hc && SKIP.indexOf('grad') < 0) {
        const fl = 1 - lm[2] * 0.7;
        const gr = ctx.createLinearGradient(lm[0] * R, lm[1] * R * SQ, -lm[0] * R, -lm[1] * R * SQ);
        gr.addColorStop(0, 'rgba(255,236,214,' + (0.06 * fl).toFixed(3) + ')');
        gr.addColorStop(0.5, 'rgba(0,0,0,0)');
        gr.addColorStop(1, 'rgba(0,0,0,' + (0.34 * fl).toFixed(3) + ')');
        ctx.fillStyle = gr; ctx.fill(g.outline);
      }
      if (sparkle > 0.01 && SKIP.indexOf('spark') < 0) drawSparkles(g, lm, k, sparkle);
    }
  }

  function drawSparkles(g, l, k, amt) {
    const F = g.crys.facets, c = g.crys.c;
    let hx = l[0], hy = l[1], hz = l[2] + 1; const hn = Math.hypot(hx, hy, hz); hx /= hn; hy /= hn; hz /= hn;
    sparkBuf.length = 0;
    for (let i = 0; i < F.n; i++) {
      const ndh = F.nx[i] * hx + F.ny[i] * hy + F.nz[i] * hz;
      if (ndh < 0.985) continue;
      const sh = bowlShadow(F.mx[i], F.my[i], F.mz[i], l);
      if (sh <= 0.05) continue;
      const v = Math.pow(ndh, 160) * sh;
      if (v > 0.06) sparkBuf.push(i, v);
    }
    // keep the strongest few
    const n = sparkBuf.length / 2;
    const idx = [];
    for (let i = 0; i < n; i++) idx.push(i);
    idx.sort((a, b) => sparkBuf[b * 2 + 1] - sparkBuf[a * 2 + 1]);
    const lim = Math.min(n, 36);
    ctx.globalCompositeOperation = 'lighter';
    const base = LY.R * 0.11;
    for (let j = 0; j < lim; j++) {
      const i = sparkBuf[idx[j] * 2], v = sparkBuf[idx[j] * 2 + 1];
      const tw = 0.7 + 0.3 * Math.sin(T * 7 + F.ph[i] * 5);
      const s = base * (0.35 + 0.9 * Math.min(1, v)) * tw * (0.6 + F.w[i] * 8);
      ctx.globalAlpha = clamp(v * 1.4, 0, 1) * amt;
      ctx.drawImage(SPR.star, (F.x[i] - c) * k - s, (F.y[i] - c) * k - s, s * 2, s * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    return lim;
  }

  // static part of one half (exterior dome turned by theta + the broken face image), drawn into context x
  function drawHalfBase(x, g, side, theta) {
    const R = LY.R, st = g.stone, k = R / st.Rp, c = st.c;
    const sinT = Math.sin(theta), cosT = Math.cos(theta);
    const s = cosT > 1e-3 ? (1 - sinT) / cosT : 0;
    // ---- exterior dome, drawn in strips so it appears to turn away ----
    x.save();
    x.clip(g.outline); // never outside the stone's silhouette
    x.beginPath();
    const op = g.outlinePts, N = op.length;
    const startI = Math.round(N * 0.25), endI = Math.round(N * 0.75); // top (-pi/2) and bottom (+pi/2)
    if (side < 0) {
      for (let i = startI; i >= 0; i--) x.lineTo(op[i][0], op[i][1]);
      for (let i = N - 1; i >= endI; i--) x.lineTo(op[i][0], op[i][1]);
    } else {
      for (let i = startI; i <= endI; i++) x.lineTo(op[i][0], op[i][1]);
    }
    const fp = g.fiss.pts;
    for (let i = fp.length - 1; i >= 0; i--) {
      const yy = fp[i][1] * R * SQ;
      const row = clamp(Math.round(c + yy / k), 0, st.S - 1);
      const Lr = (side < 0 ? st.rowL[row] : st.rowR[row]) * k;
      x.lineTo(fp[i][0] * R * s + side * Lr * sinT, yy);
    }
    x.closePath();
    x.clip();
    const strips = 90, top = c - R * SQ * g.eTop / k - 2, bot = c + R * SQ * g.eBot / k + 2;
    const sh = (bot - top) / strips;
    const fx = g.fissMaxX * st.Rp + 3;
    for (let j = 0; j < strips; j++) {
      const y0 = top + j * sh, mid = clamp(Math.round(y0 + sh / 2), 0, st.S - 1);
      const Lr = side < 0 ? st.rowL[mid] : st.rowR[mid];
      if (Lr <= 0) continue;
      let sx0, sw;
      if (side < 0) { sx0 = c - Lr - 5; sw = Lr + 5 + fx; } else { sx0 = c - fx; sw = Lr + 5 + fx; }
      const dx = (sx0 - c) * k * s + side * Lr * k * sinT;
      x.drawImage(g.ext, sx0, y0, sw, sh + 1, dx, (y0 - c) * k, Math.max(0.01, sw * k * s), (sh + 1) * k);
    }
    if (sinT > 0.01) { x.fillStyle = 'rgba(0,0,0,' + (0.35 * sinT).toFixed(3) + ')'; x.fillRect(-R * 1.3, -R * 1.3, R * 2.6, R * 2.6); }
    x.restore();
    if (sinT > 0.004) {
      const fc = g.face;
      x.save();
      x.scale(sinT * (side < 0 ? 1 : -1), 1);
      x.drawImage(fc.cvs, -fc.c * k, -fc.c * k, fc.S * k, fc.S * k);
      x.restore();
    }
  }

  // once the halves rest, their static part is baked once and reused every frame
  function halfCache(g, side) {
    const key = W + 'x' + H + '@' + DPR.toFixed(3);
    if (!g.hc || g.hc.key !== key) g.hc = { key, c: {} };
    let e = g.hc.c[side];
    if (!e) {
      const R = LY.R, zs = DPR * 1.06;
      const hw = R * Math.max(g.eTop, g.eBot, 1.0) * 1.16, top = R * SQ * g.eTop * 1.08, bot = R * SQ * g.eBot * 1.04;
      const cvs = mk(hw * 2 * zs, (top + bot) * zs), x = cvs.getContext('2d');
      x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
      x.setTransform(zs, 0, 0, zs, hw * zs, top * zs);
      drawHalfBase(x, g, side, THETA_F);
      // static light falloff across the broken face (key light from the upper left)
      const l3 = lightVec(-2.3, 0.78), lm = side > 0 ? [-l3[0], l3[1], l3[2]] : l3, fl = 1 - lm[2] * 0.7;
      x.save(); x.scale(Math.sin(THETA_F) * (side < 0 ? 1 : -1), 1);
      const gr = x.createLinearGradient(lm[0] * R, lm[1] * R * SQ, -lm[0] * R, -lm[1] * R * SQ);
      gr.addColorStop(0, 'rgba(255,236,214,' + (0.06 * fl).toFixed(3) + ')');
      gr.addColorStop(0.5, 'rgba(0,0,0,0)');
      gr.addColorStop(1, 'rgba(0,0,0,' + (0.3 * fl).toFixed(3) + ')');
      x.fillStyle = gr; x.fill(g.outline);
      x.restore();
      e = g.hc.c[side] = { cvs, x0: -hw, y0: -top, w: hw * 2, h: top + bot };
    }
    return e;
  }

  // one half of the geode. side: -1 = left, +1 = right
  function drawHalf(g, side, px, py, theta, tilt, useCache, sparkle) {
    const R = LY.R, k = R / g.stone.Rp;
    const sinT = Math.sin(theta);
    const bottom = R * SQ * g.eBot;
    ctx.save();
    ctx.translate(px, py + bottom); ctx.rotate(tilt); ctx.translate(0, -bottom);
    if (useCache) { const e = halfCache(g, side); if (SKIP.indexOf('cache') < 0) ctx.drawImage(e.cvs, e.x0, e.y0, e.w, e.h); }
    else drawHalfBase(ctx, g, side, theta);
    if (sinT > 0.004) {
      ctx.save();
      ctx.scale(sinT * (side < 0 ? 1 : -1), 1);
      const l3 = lightVec(light.az, light.el);
      drawFaceContent(g, side > 0, l3, light.az, light.el, k, 1, sparkle * sstep(0.6, 0.95, sinT));
      const dark = (1 - sinT) * 0.85;
      if (dark > 0.01) { ctx.fillStyle = 'rgba(6,4,8,' + dark.toFixed(3) + ')'; ctx.fill(g.outline); }
      ctx.restore();
    }
    ctx.restore();
  }

  function splitPose(g, s) {
    // returns {theta, d (pivot offset), lift, tilt, gap}
    const R = LY.R;
    let theta = 0, d = 0, lift = 0, tilt = 0;
    if (s < 0.36) { d = 0; }
    else if (s < 0.6) {
      const u = easeOut((s - 0.36) / 0.24);
      d = u * R * 0.07; tilt = u * 0.06; theta = 0.28 * u;
    } else if (s < 1.78) {
      const u = (s - 0.6) / 1.18, e = easeInOut(u);
      theta = lerp(0.28, THETA_F, e);
      const emax = Math.max(g.eTop, g.eBot, 1.05);
      d = Math.max(lerp(R * 0.07, R * 1.12, e), R * emax * Math.sin(theta) * 1.03);
      lift = R * 0.14 * Math.sin(Math.PI * u);
      tilt = 0.06 * (1 - e) - 0.05 * Math.sin(Math.PI * u);
    } else {
      const u = Math.min(1, (s - 1.78) / 0.42);
      theta = THETA_F; d = R * 1.12;
      lift = -R * 0.012 * Math.sin(Math.PI * u) * (1 - u);
      tilt = 0.012 * Math.sin(Math.PI * u * 2) * (1 - u);
    }
    return { theta, d, lift, tilt };
  }

  function drawHalves(g, pose, sparkle, useCache) {
    const R = LY.R, cy = stoneCY(g);
    const { theta, d, lift, tilt } = pose;
    // shadows
    const sw = R * (1.7 + 0.5 * Math.sin(theta)), sa = 0.55 - 0.15 * (lift / (R * 0.14));
    for (const side of [-1, 1]) {
      const x0 = LY.cx + side * d;
      drawShadow(x0 + R * 0.28, LY.contactY - R * 0.08, sw * 1.2, R * 0.55, 0.36);
      drawShadow(x0 + R * 0.05, LY.contactY - R * 0.015, sw * 0.8, R * 0.2, clamp(sa, 0.2, 0.7));
    }
    // dark gap glow while the halves are still close
    if (theta < 0.7 && d > 0.5) {
      const a = (1 - theta / 0.7);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.3 * a;
      ctx.drawImage(SPR.glow, LY.cx - R * 0.35, cy - R * 0.9, R * 0.7, R * 1.8);
      ctx.restore();
    }
    drawHalf(g, -1, LY.cx - d, cy - lift, theta, -tilt, useCache, sparkle);
    drawHalf(g, 1, LY.cx + d, cy - lift, theta, tilt, useCache, sparkle);
  }

  function drawRevealGlow(g, amt) {
    const R = LY.R, cy = stoneCY(g);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 0.85 + 0.15 * Math.sin(T * 0.9);
    ctx.globalAlpha = 0.26 * amt * pulse;
    for (const side of [-1, 1]) {
      const x0 = LY.cx + side * R * 1.12;
      ctx.drawImage(SPR.glow, x0 - R * 1.4, LY.contactY - R * 0.4, R * 2.8, R * 0.8);
    }
    ctx.restore();
  }

  // pointing hand hint (no text)
  function drawHand(x, y, a, press) {
    const sc = LY.R / 250;
    ctx.save();
    ctx.translate(x, y + press * 10 * sc);
    ctx.scale(sc * 1.05, sc * 1.05);
    ctx.rotate(-0.35);
    ctx.globalAlpha = a;
    // ripple
    if (press > 0.6) {
      const rp = (press - 0.6) / 0.4;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.6 * (1 - rp)).toFixed(3) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 10 + rp * 36, 0, TAU); ctx.stroke();
    }
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeStyle = 'rgba(60,50,45,0.55)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    // index finger
    ctx.moveTo(-9, 6); ctx.lineTo(-9, 40);
    // palm left side + thumb
    ctx.quadraticCurveTo(-26, 34, -32, 46); ctx.quadraticCurveTo(-34, 54, -22, 62);
    ctx.lineTo(-12, 76); ctx.quadraticCurveTo(-4, 100, 18, 100);
    ctx.lineTo(34, 100); ctx.quadraticCurveTo(52, 98, 52, 76);
    ctx.lineTo(52, 50); ctx.quadraticCurveTo(52, 42, 44, 42); ctx.quadraticCurveTo(36, 42, 36, 50);
    ctx.quadraticCurveTo(36, 38, 27, 38); ctx.quadraticCurveTo(19, 38, 19, 46);
    ctx.quadraticCurveTo(19, 36, 10, 36); ctx.quadraticCurveTo(9, 36, 9, 37);
    ctx.lineTo(9, 6); ctx.arc(0, 6, 9, 0, Math.PI, true);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function drawButton(a) {
    if (a <= 0) return;
    const r = Math.max(26, Math.min(W, H) * 0.045);
    const x = W - r * 1.7, y = H - r * 1.7;
    ctx.save();
    ctx.globalAlpha = a * 0.85;
    ctx.fillStyle = 'rgba(20,16,26,0.55)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(235,225,255,0.85)';
    ctx.lineWidth = r * 0.13; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x, y, r * 0.5, -Math.PI * 0.35, Math.PI * 1.35); ctx.stroke();
    // arrow head
    const ang = -Math.PI * 0.35, hx = x + Math.cos(ang) * r * 0.5, hy = y + Math.sin(ang) * r * 0.5;
    ctx.fillStyle = 'rgba(235,225,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(hx + r * 0.22, hy - r * 0.02); ctx.lineTo(hx - r * 0.12, hy - r * 0.24); ctx.lineTo(hx - r * 0.06, hy + r * 0.2);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    return { x, y, r };
  }
  function buttonHit(px, py) {
    if (state !== 'reveal' || btnShow < 0.5) return false;
    const r = Math.max(26, Math.min(W, H) * 0.045);
    const x = W - r * 1.7, y = H - r * 1.7;
    return Math.hypot(px - x, py - y) < r * 1.5;
  }

  function draw() {
    const g = geo;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    let zoom = 1;
    if (state === 'reveal') {
      const zmax = clamp(0.97 * W / (4.3 * LY.R) - 1, 0, 0.05); // never push the halves off screen
      zoom = 1 + zmax * easeInOut(Math.min(1, revealT / 18));
    }
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = SMQ;
    // background stays put (1:1 blit); only the foreground dollies in -> cheap and gives depth
    if (BG) ctx.drawImage(BG, 0, 0);
    const zx = LY.cx, zy = g ? stoneCY(g) : H / 2;
    ctx.setTransform(DPR * zoom, 0, 0, DPR * zoom, DPR * (zx - zx * zoom), DPR * (zy - zy * zoom));
    if (!g) return;
    if ((state === 'tap' || state === 'intro') && g.stone) drawStone(g);
    if (state === 'split') {
      if (splitT < 0.36) drawStone(g);
      else drawHalves(g, splitPose(g, splitT), sstep(1.4, 2.0, splitT), false);
    }
    if (state === 'reveal' || state === 'outro') {
      const amt = sstep(0, 1.5, revealT);
      if (SKIP.indexOf('glow') < 0) drawRevealGlow(g, amt);
      drawHalves(g, splitPose(g, 9), 1, true);
    }
    drawParts(ctx);
    // finger light spot
    if (state === 'reveal' && pointer.down) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.18;
      const s = LY.R * 0.7;
      ctx.drawImage(SPR.warm, pointer.x - s, pointer.y - s, s * 2, s * 2);
      ctx.restore();
    }
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (flash > 0) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = flash * 0.5;
      const s = LY.R * 2.4;
      ctx.drawImage(SPR.glow, LY.cx - s, stoneCY(g) - s, s * 2, s * 2);
      ctx.restore();
    }
    // hint hand
    if (state === 'tap') {
      const idle = T - Math.max(lastHit, lastInteract);
      const want = (!firstHitDone && stateT > 1.4) || (firstHitDone && idle > 5);
      g.hint = clamp((g.hint || 0) + (want ? 0.03 : -0.08), 0, 1);
      if (g.hint > 0) {
        const cyc = (T * 0.8) % 1;
        const press = cyc < 0.5 ? 0 : Math.sin((cyc - 0.5) / 0.5 * Math.PI) > 0 ? (cyc - 0.5) / 0.5 : 0;
        drawHand(LY.cx + LY.R * 0.32, stoneCY(g) + LY.R * 0.12, g.hint * 0.9, press);
      }
    }
    if (state === 'reveal') drawButton(btnShow);
    if (state === 'outro') {
      ctx.fillStyle = 'rgba(0,0,0,' + clamp(outroT / 0.6, 0, 1).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    if (DEBUG) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(4, 4, 250, 66);
      ctx.fillStyle = '#9f9'; ctx.font = '12px monospace';
      ctx.fillText(state + ' t=' + stateT.toFixed(1) + ' taps=' + (g.taps) + ' auto=' + autoHits, 10, 20);
      ctx.fillText('fps ' + stats.fps + ' js ' + stats.jsMs.toFixed(2) + 'ms max ' + stats.jsMax.toFixed(1), 10, 36);
      ctx.fillText('jobs ' + jobs.length + ' dpr ' + DPR.toFixed(2) + ' Rp ' + g.Rp + ' cr ' + (stats.crystals || 0), 10, 52);
    }
  }

  // =====================================================================
  //  input
  // =====================================================================
  function onDown(e) {
    e.preventDefault();
    initAudio();
    const px = e.clientX, py = e.clientY;
    pointer.down = true; pointer.x = px; pointer.y = py; pointer.id = e.pointerId;
    lastInteract = T;
    if (state === 'tap') {
      if (T - lastHit > 0.12 && geo.taps < TAPS_NEED) hit(px, py, false);
    } else if (state === 'reveal') {
      if (buttonHit(px, py)) { setState('outro'); outroT = 0; sCrackle(3, 0.1, 0.3); return; }
      sSparkle(1);
      spawnGlints(px, py, 3, 30);
    }
  }
  function onMove(e) {
    if (!pointer.down) return;
    const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
    pointer.x = e.clientX; pointer.y = e.clientY;
    lastInteract = T;
    if (state === 'reveal' && Math.hypot(dx, dy) > 3) {
      if (Math.random() < 0.25) sSparkle(0.7);
      if (Math.random() < 0.35) spawnGlints(pointer.x, pointer.y, 1, 16);
    }
  }
  function onUp() { pointer.down = false; }
  cv.addEventListener('pointerdown', onDown, { passive: false });
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('touchend', () => initAudio(), { passive: true });

  // =====================================================================
  //  main loop
  // =====================================================================
  let lastTs = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    const t0 = now();
    let dt = lastTs ? (ts - lastTs) / 1000 : 0.016;
    lastTs = ts;
    dt = clamp(dt, 0, 0.05) * SPEED;
    update(dt);
    draw();
    if (PERF) ctx.getImageData(0, 0, 1, 1);
    const js = now() - t0;
    const bs = stats.byState[state] || (stats.byState[state] = { n: 0, sum: 0, max: 0 });
    bs.n++; bs.sum += js; if (js > bs.max && bs.n > 5) bs.max = js;
    runJobs(state === 'intro' ? 30 : state === 'tap' ? 9 : 4);
    stats.frames++;
    stats.jsMs = stats.jsMs * 0.95 + js * 0.05;
    if (stats.frames > 30) stats.jsMax = Math.max(stats.jsMax, js);
    stats.fpsN++;
    if (ts - stats.fpsT > 1000) { stats.fps = stats.fpsN; stats.fpsN = 0; stats.fpsT = ts; }
  }

  let rzTimer = 0;
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    let d = Math.min(window.devicePixelRatio || 1, 2);
    const maxPix = 3.0e6;
    if (W * H * d * d > maxPix) d = Math.sqrt(maxPix / (W * H));
    DPR = d;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    layout();
    buildBackground();
    buildOutline(geo);
  }
  window.addEventListener('resize', () => { clearTimeout(rzTimer); rzTimer = setTimeout(resize, 120); });

  buildSprites();
  resize();
  geo = newGeode(nextSeed);
  requestAnimationFrame(frame);

  // test / debug hooks
  window.__geode = {
    get state() { return state; },
    get stateT() { return stateT; },
    get taps() { return geo ? geo.taps : 0; },
    get autoHits() { return autoHits; },
    get jobs() { return jobs.map((j) => j.name); },
    stats, layout: LY,
    get T() { return T; },
    get dpr() { return DPR; },
    finishJobs() { while (jobs.length) stepJob(); },
    setLight(az, el) { light.az = light.taz = az; light.el = light.tel = el; lastInteract = T + 1e6; },
  };
})();
