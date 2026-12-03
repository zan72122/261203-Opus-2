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
  const PERF = qs.has('perf');                        // test hook: force raster each frame and time it
  const SMQ = qs.get('smq') || 'low';                 // per-frame resampling quality (baking always uses 'high')
  const SKIP = (qs.get('skip') || '').split(',');     // test hook: profile by switching parts off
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
  const rgbs = (c, a) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a === undefined ? 1 : +a.toFixed(3)) + ')';
  function makeStar(lite, tint) {
    const S = 128, h = S / 2;
    const c = mk(S, S), x = c.getContext('2d');
    const gr = x.createRadialGradient(h, h, 0, h, h, h * 0.5);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.15, rgbs(lite, 0.85));
    gr.addColorStop(0.45, rgbs([(lite[0] + tint[0]) / 2, (lite[1] + tint[1]) / 2, (lite[2] + tint[2]) / 2], 0.22)); gr.addColorStop(1, rgbs(tint, 0));
    x.fillStyle = gr; x.fillRect(0, 0, S, S);
    x.globalCompositeOperation = 'lighter';
    const ray = (ang, len, wid, a) => {
      x.save(); x.translate(h, h); x.rotate(ang);
      const lg = x.createLinearGradient(-len, 0, len, 0);
      lg.addColorStop(0, rgbs(lite, 0)); lg.addColorStop(0.5, 'rgba(255,252,250,' + a + ')'); lg.addColorStop(1, rgbs(lite, 0));
      x.fillStyle = lg;
      x.beginPath(); x.moveTo(-len, 0); x.quadraticCurveTo(0, -wid, len, 0); x.quadraticCurveTo(0, wid, -len, 0); x.fill();
      x.restore();
    };
    ray(0, h, 3.2, 0.95); ray(Math.PI / 2, h, 3.2, 0.95); ray(Math.PI / 4, h * 0.5, 1.8, 0.55); ray(-Math.PI / 4, h * 0.5, 1.8, 0.55);
    return c;
  }
  function makeGlow(col) {
    const c = mk(128, 128), x = c.getContext('2d');
    const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, rgbs(col, 0.55)); gr.addColorStop(0.4, rgbs([col[0] * 0.8, col[1] * 0.75, col[2] * 0.87], 0.22));
    gr.addColorStop(1, rgbs([col[0] * 0.6, col[1] * 0.5, col[2] * 0.74], 0));
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    return c;
  }

  // ---------------------------------------------------------------------
  //  what is inside: six kinds of crystal (colours are linear-light RGB)
  // ---------------------------------------------------------------------
  const PALS = [
    { id: 'ame', tip0: [0.5, 0.42, 0.64], tip1: [0.17, 0.016, 0.40], hv: [0.06, 0, -0.05], root0: [0.6, 0.52, 0.7], root1: [0.3, 0.13, 0.5],
      tr: [0.32, 0.07, 0.42], am: [1.0, 0.8, 1.3], bg: [[30, 8, 44], [16, 4, 26], [8, 2, 13]],
      p0: [0.16, 0.03, 0.3], p1: [0.36, 0.24, 0.5], p2: [0.52, 0.5, 0.56], glow: [150, 80, 230], lite: [235, 210, 255], gem: [176, 112, 236], note: 3 },
    { id: 'cit', tip0: [0.72, 0.6, 0.42], tip1: [0.62, 0.2, 0.012], hv: [0.05, 0.04, 0], root0: [0.82, 0.76, 0.62], root1: [0.68, 0.42, 0.1],
      tr: [0.48, 0.24, 0.03], am: [1.3, 1.0, 0.6], bg: [[44, 26, 6], [26, 14, 3], [13, 7, 2]],
      p0: [0.3, 0.14, 0.02], p1: [0.6, 0.42, 0.16], p2: [0.66, 0.6, 0.5], glow: [255, 170, 50], lite: [255, 236, 190], gem: [250, 184, 64], note: 5 },
    { id: 'sky', tip0: [0.5, 0.6, 0.78], tip1: [0.04, 0.16, 0.55], hv: [0, 0.04, 0.05], root0: [0.64, 0.72, 0.86], root1: [0.18, 0.34, 0.68],
      tr: [0.06, 0.2, 0.5], am: [0.7, 1.0, 1.4], bg: [[6, 16, 42], [3, 9, 26], [2, 4, 13]],
      p0: [0.03, 0.08, 0.3], p1: [0.24, 0.36, 0.55], p2: [0.5, 0.55, 0.6], glow: [80, 150, 255], lite: [210, 230, 255], gem: [110, 170, 250], note: 10 },
    { id: 'pink', tip0: [0.78, 0.52, 0.6], tip1: [0.55, 0.06, 0.2], hv: [0.05, 0, 0.04], root0: [0.85, 0.7, 0.75], root1: [0.66, 0.24, 0.38],
      tr: [0.48, 0.1, 0.22], am: [1.35, 0.8, 1.0], bg: [[42, 8, 22], [26, 4, 13], [13, 2, 6]],
      p0: [0.3, 0.04, 0.12], p1: [0.6, 0.3, 0.4], p2: [0.66, 0.55, 0.58], glow: [255, 100, 170], lite: [255, 220, 235], gem: [246, 128, 180], note: 8 },
    { id: 'ice', tip0: [0.8, 0.82, 0.85], tip1: [0.42, 0.46, 0.52], hv: [0.02, 0.02, 0.03], root0: [0.88, 0.88, 0.9], root1: [0.62, 0.64, 0.68],
      tr: [0.3, 0.32, 0.36], am: [1.0, 1.0, 1.1], bg: [[22, 24, 30], [12, 13, 17], [6, 6, 9]],
      p0: [0.22, 0.23, 0.26], p1: [0.5, 0.52, 0.56], p2: [0.66, 0.67, 0.7], glow: [200, 225, 255], lite: [245, 250, 255], gem: [214, 230, 246], note: 15 },
    { id: 'mint', tip0: [0.5, 0.72, 0.55], tip1: [0.02, 0.32, 0.1], hv: [0.02, 0.04, 0.03], root0: [0.7, 0.82, 0.72], root1: [0.16, 0.48, 0.28],
      tr: [0.05, 0.3, 0.12], am: [0.7, 1.3, 0.8], bg: [[6, 30, 14], [3, 18, 8], [2, 9, 4]],
      p0: [0.02, 0.12, 0.05], p1: [0.24, 0.48, 0.3], p2: [0.5, 0.6, 0.52], glow: [70, 220, 130], lite: [215, 255, 225], gem: [96, 214, 140], note: 7 },
  ];
  function palSpr(pal) {
    if (!pal.spr) pal.spr = { glow: makeGlow(pal.glow), star: makeStar(pal.lite, pal.glow) };
    return pal.spr;
  }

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
    SPR.star = makeStar([250, 235, 255], [160, 90, 255]);
    SPR.gold = makeStar([255, 244, 200], [255, 180, 40]);
    // purple glow
    SPR.glow = makeGlow([150, 80, 230]);
    SPR.goldGlow = makeGlow([255, 196, 90]);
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

  function newGeode(sd, palIdx) {
    const rand = mulberry32(sd);
    const nz = makeNoise(rand);
    const o = [rand() * 60, rand() * 60, rand() * 60];
    const g = {
      seed: sd, rand, nz, o, palIdx, pal: PALS[palIdx],
      edge: new Float32Array(EN + 1), cav: new Float32Array(EN + 1),
      taps: 0, cracks: [], impacts: [],
      stone: null, face: null, crys: null, layers: new Array(NLAY + 1).fill(null),
      ext: null, Rp: genRadius(), appear: 0,
      // play state of this stone
      spots: [], wins: 0, lantern: false, lanternT: 0,
      hits: { V: 0, H: 0 }, weakTotal: 0, rollTurns: 0, poured: 0,
      kintsugi: [], mended: 0, sang: false, splitPending: null, splitKind: '', quality: '',
      rollSplit: false, seamGlow: 0, looseN: 0, cleaned: false, dust: null, lastStage: 0,
      uid: sd.toString(36) + '-' + Math.random().toString(36).slice(2, 7),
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
    makeFissureH(g);
    buildOutline(g);
    jobs = [];
    addJob('stone', genStone(g));
    addJob('roll', genRoll(g));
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
    // the two pieces of a lid split (below / above the horizontal crack)
    const fp = g.FH.poly.pts, B = new Path2D(), A = new Path2D();
    B.moveTo(fp[0][0] * R - R * 0.2, fp[0][1] * R * SQ);
    A.moveTo(fp[0][0] * R - R * 0.2, fp[0][1] * R * SQ);
    for (const q of fp) { B.lineTo(q[0] * R, q[1] * R * SQ); A.lineTo(q[0] * R, q[1] * R * SQ); }
    const last = fp[fp.length - 1];
    B.lineTo(last[0] * R + R * 0.2, last[1] * R * SQ); B.lineTo(R * 1.4, R * 1.4); B.lineTo(-R * 1.4, R * 1.4); B.closePath();
    A.lineTo(last[0] * R + R * 0.2, last[1] * R * SQ); A.lineTo(R * 1.4, -R * 1.4); A.lineTo(-R * 1.4, -R * 1.4); A.closePath();
    const below = new Path2D(); below.addPath(B); const above = new Path2D(); above.addPath(A);
    g.lidPaths = { below, above };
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
    g.sbuf = { hb, cb, mb, sb };
  }

  // ---------------------------------------------------------------------
  //  the same stone, relit for rolled orientations (half resolution).
  //  sprite k is drawn turned by k*TAU/NROLL, so it is lit with the light turned back by that angle.
  // ---------------------------------------------------------------------
  const NROLL = 6;
  function* genRoll(g) {
    while (!g.sbuf) yield;
    const { hb, cb, mb, sb } = g.sbuf;
    const Rp = g.Rp, S = g.stone.S, c = S / 2, RY = Rp * SQ, S2 = S >> 1;
    let L0x = -0.5, L0y = -0.66, L0z = 0.56;
    const ln = Math.hypot(L0x, L0y, L0z); L0x /= ln; L0y /= ln; L0z /= ln;
    const K = 0.1;
    g.rollSpr = new Array(NROLL).fill(null);
    for (let k = 0; k < NROLL; k++) {
      const phi = k * TAU / NROLL, cp = Math.cos(phi), sp0 = Math.sin(phi);
      const Lx = cp * L0x + sp0 * L0y, Ly = -sp0 * L0x + cp * L0y, Lz = L0z;
      let Hx = Lx, Hy = Ly, Hz = Lz + 1; const hn = Math.hypot(Hx, Hy, Hz); Hx /= hn; Hy /= hn; Hz /= hn;
      const dnx = sp0, dny = cp; // screen "down" in the stone's own frame
      const cvs = mk(S2, S2), cx2 = cvs.getContext('2d');
      const img = cx2.createImageData(S2, S2), D = img.data;
      for (let qy = 1; qy < S2 - 1; qy++) {
        const py = qy * 2 + 1, y = (py - c) / RY;
        for (let qx = 1; qx < S2 - 1; qx++) {
          const px = qx * 2 + 1, x = (px - c) / Rp;
          const r = Math.sqrt(x * x + y * y);
          if (r > 1.2) continue;
          const phiA = Math.atan2(y, x), e = tab(g.edge, phiA);
          const q = r / e;
          const alpha = clamp((1 - q) * Rp * e * 0.5 + 0.5, 0, 1);
          if (alpha <= 0) continue;
          const kk = q > 0.998 ? 0.998 / q : 1;
          const u = (x / e) * kk, v = (y / e) * kk;
          const w = Math.sqrt(Math.max(0, 1 - u * u - v * v));
          const i = py * S + px;
          let gx = (hb[i + 1] - hb[i - 1]) * 0.5 * Rp, gy = (hb[i + S] - hb[i - S]) * 0.5 * RY;
          gx = clamp(gx, -6, 6); gy = clamp(gy, -6, 6);
          let nx = u - K * gx, ny = v - K * gy, nzv = w + 0.08;
          const nl = Math.sqrt(nx * nx + ny * ny + nzv * nzv); nx /= nl; ny /= nl; nzv /= nl;
          const crease = cb[i] / 255, ao = 0.42 + 0.58 * crease;
          const ndl = nx * Lx + ny * Ly + nzv * Lz;
          const diff = Math.max(0, (ndl + 0.12) / 1.12);
          const nd = nx * dnx + ny * dny;
          const sky = 0.5 - 0.5 * nd, bounce = Math.max(0, nd);
          const ndh = Math.max(0, nx * Hx + ny * Hy + nzv * Hz);
          const spec = 0.045 * Math.pow(ndh, 14) * crease;
          const m = mb[i] / 255 - 0.5, spk = sb[i] / 255 - 0.5;
          let ar = 0.17, ag = 0.166, ab = 0.158;
          const brown = (clamp(0.3 + m * 1.2, 0, 1) * 0.6 + (1 - crease) * 0.4) * 0.65;
          ar = lerp(ar, 0.155, brown); ag = lerp(ag, 0.13, brown); ab = lerp(ab, 0.1, brown);
          const tone = 0.85 + m * 0.45;
          ar *= tone; ag *= tone; ab *= tone;
          if (spk > 0.32) { const f = 1 + (spk - 0.32) * 4.5; ar *= f; ag *= f; ab *= f; }
          else if (spk < -0.36) { const f = 1 - (-0.36 - spk) * 3.5; ar *= f; ag *= f; ab *= f; }
          const ground = 1 - 0.55 * sstep(0.45, 1.0, u * dnx + v * dny) * (1 - 0.5 * w);
          const lit = diff * 1.45 * (0.5 + 0.5 * ao);
          const j = (qy * S2 + qx) * 4;
          D[j] = enc(ar * (lit + (0.16 * sky + 0.05) * ao * 0.9 + 0.14 * bounce * ao) * ground + spec);
          D[j + 1] = enc(ag * (lit * 0.95 + (0.17 * sky + 0.05) * ao * 0.92 + 0.10 * bounce * ao) * ground + spec);
          D[j + 2] = enc(ab * (lit * 0.88 + (0.2 * sky + 0.05) * ao + 0.07 * bounce * ao) * ground + spec);
          D[j + 3] = Math.round(alpha * 255);
        }
        if ((qy & 7) === 7) yield;
      }
      cx2.putImageData(img, 0, 0);
      g.rollSpr[k] = cvs;
      yield;
    }
    g.sbuf = null; // the big noise buffers are no longer needed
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
    const PL0 = g.pal.p0, PL1 = g.pal.p1, PL2 = g.pal.p2;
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
          R_ = lerp(PL1[0], PL2[0], tp); G_ = lerp(PL1[1], PL2[1], tp); B_ = lerp(PL1[2], PL2[2], tp);
          if (tp < 0.5) { const u = tp / 0.5; R_ = lerp(PL0[0], PL1[0], u); G_ = lerp(PL0[1], PL1[1], u); B_ = lerp(PL0[2], PL1[2], u); }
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
    const pal = g.pal;
    bg.addColorStop(0, rgbs(pal.bg[0])); bg.addColorStop(0.7, rgbs(pal.bg[1])); bg.addColorStop(1, rgbs(pal.bg[2]));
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
      const t0 = pal.tip0, t1 = pal.tip1, hv = pal.hv, r0 = pal.root0, r1 = pal.root1;
      const tr = lerp(t0[0], t1[0] + cr.hue * hv[0], s), tg = lerp(t0[1], t1[1] + cr.hue * hv[1], s), tb = lerp(t0[2], t1[2] + cr.hue * hv[2], s);
      const br = lerp(r0[0], r1[0], s), bgc = lerp(r0[1], r1[1], s), bb = lerp(r0[2], r1[2], s);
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
        const AM = pal.am, TR = pal.tr;
        const lc = (ar, ag, ab, sp) => [
          ar * (amb * AM[0] + kd) + ts * TR[0] + sp,
          ag * (amb * AM[1] + kd * 0.95) + ts * TR[1] + sp * 0.95,
          ab * (amb * AM[2] + kd * 0.92) + ts * TR[2] + sp,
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
      x.strokeStyle = rgbs([(pal.lite[0] + 255) / 2, (pal.lite[1] + 255) / 2, (pal.lite[2] + 255) / 2], ra);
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
    ig.addColorStop(0, rgbs(pal.bg[2], 0)); ig.addColorStop(1, rgbs(pal.bg[2], 0.3));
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
    g.FV = { poly: g.fiss, rev: g.fissRev, e: 0, shown: 0 };
  }
  // horizontal crack for a "lid" split: runs across the upper part of the stone
  function makeFissureH(g) {
    const r = g.rand, n = 48, ly = -0.3 + (r() - 0.5) * 0.06;
    const ys = new Float32Array(n + 1);
    ys[0] = (r() - 0.5) * 0.05; ys[n] = (r() - 0.5) * 0.05;
    const md = (i0, i1, amp) => {
      if (i1 - i0 < 2) return;
      const m = (i0 + i1) >> 1;
      ys[m] = (ys[i0] + ys[i1]) / 2 + (r() - 0.5) * amp;
      md(i0, m, amp * 0.56); md(m, i1, amp * 0.56);
    };
    md(0, n, 0.13);
    // where the line meets the silhouette
    let xL = -1, xR = 1;
    for (let i = 0; i < EN; i++) {
      const a = (i / EN) * TAU - Math.PI, e = g.edge[i];
      const yy = Math.sin(a) * e;
      if (Math.abs(yy - ly) < 0.02) { const xx = Math.cos(a) * e; if (xx < 0) xL = Math.max(xL, xx); else xR = Math.min(xR, xx); }
    }
    if (xL > -0.5) xL = -Math.sqrt(Math.max(0.3, 1 - ly * ly));
    if (xR < 0.5) xR = Math.sqrt(Math.max(0.3, 1 - ly * ly));
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push([lerp(xL * 1.05, xR * 1.05, i / n), ly + ys[i]]);
    const poly = mkPoly(pts);
    g.FH = { poly, rev: mkPoly(pts.slice().reverse()), e: 0, shown: 0 };
    g.lid = { y: ly, xL, xR, ex: (xL + xR) / 2, rx: (xR - xL) / 2, h: ly + g.eTop };
  }
  function fissYAt(g, x) {
    const p = g.FH.poly.pts;
    for (let i = 1; i < p.length; i++) {
      if (p[i][0] >= x) { const t = (x - p[i - 1][0]) / (p[i][0] - p[i - 1][0] || 1); return lerp(p[i - 1][1], p[i][1], clamp(t, 0, 1)); }
    }
    return p[p.length - 1][1];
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

  function makeCracks(g, x, y, t0, dir, pw) {
    const r = g.rand;
    pw = pw || 1;
    const nb = Math.round((2 + (r() < 0.35 ? 1 : 0)) * (pw > 1.1 ? 1.5 : pw < 0.7 ? 0.7 : 1));
    const toward = dir === 'H' ? (fissYAt(g, x) > y ? Math.PI / 2 : -Math.PI / 2) : (fissXAt(g, y) > x ? 0 : Math.PI);
    const ls = clamp(pw, 0.5, 1.4);
    for (let b = 0; b < nb; b++) {
      let a = r() * TAU;
      if (b === 0) a = toward + (r() - 0.5) * 1.3;
      branch(g, x, y, a, (0.14 + r() * 0.22) * ls, (2.1 + r() * 0.9) * (0.8 + 0.2 * ls), t0 + b * 0.04, 0);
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
    // fissure pieces (vertical split line and horizontal lid line)
    const items = [];
    for (const F of [g.FV, g.FH]) {
      const fs = F.shown;
      if (fs <= 0.001) continue;
      const L = F.poly.L, half = fs * 0.5 * L;
      const wf = (s) => ws * 3.0 * (0.35 + 0.65 * Math.sin(Math.PI * clamp(s / L, 0, 1))) * (0.5 + 0.5 * fs);
      const wr = (s) => wf(L - s);
      items.push([F.poly, Math.min(L, half + 0.0001), wf]);
      items.push([F.rev, Math.min(L, half + 0.0001), wr]);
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
    // coloured glimpse of the crystals inside the fissures
    const pal = g.pal;
    for (const F of [g.FV, g.FH]) {
      const fs = F.shown, gl = glow * sstep(0.7, 1, fs);
      if (gl <= 0.01 || fs <= 0.001) continue;
      x.save();
      x.globalCompositeOperation = 'lighter';
      x.strokeStyle = rgbs(pal.glow, 0.5 * Math.min(1, gl));
      x.lineWidth = ws * (1.0 + 2.2 * Math.min(1.4, gl));
      x.lineCap = 'round';
      if (gl < 0.9) x.setLineDash([ws * 2, ws * 9, ws * 1, ws * 15, ws * 3, ws * 11]);
      x.beginPath();
      const half = fs * 0.5 * F.poly.L;
      const center = () => 0;
      crackLip(x, F.poly, half, center, sx, sy, 0);
      crackLip(x, F.rev, half, center, sx, sy, 0);
      x.stroke();
      x.strokeStyle = rgbs(pal.lite, 0.55 * Math.min(1, gl));
      x.lineWidth = ws * 0.7;
      x.stroke();
      x.setLineDash([]);
      x.restore();
    }
  }

  // golden seams of a mended (kintsugi) stone, in stone-local px
  function drawSeams(x, g, Rpx, glow) {
    if (!g.kintsugi.length) return;
    const sx = Rpx, sy = Rpx * SQ, w = Math.max(1, Rpx / 110);
    x.lineJoin = 'round'; x.lineCap = 'round';
    x.beginPath();
    for (const sg of g.kintsugi) { x.moveTo(sg[0] * sx, sg[1] * sy); x.lineTo(sg[2] * sx, sg[3] * sy); }
    x.strokeStyle = 'rgba(70,46,10,0.55)'; x.lineWidth = w * 2.6; x.stroke();
    x.strokeStyle = 'rgb(206,158,52)'; x.lineWidth = w * 1.6; x.stroke();
    x.strokeStyle = 'rgba(255,236,170,0.85)'; x.lineWidth = w * 0.6; x.stroke();
    if (glow > 0.01) {
      x.save(); x.globalCompositeOperation = 'lighter';
      x.strokeStyle = 'rgba(255,200,90,' + (0.5 * Math.min(1, glow)).toFixed(3) + ')'; x.lineWidth = w * (2.5 + 3 * glow); x.stroke();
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
  function spawnGlints(x, y, n, spread, spr, slow) {
    for (let i = 0; i < n; i++) {
      parts.push({ type: 2, spr: spr || SPR.star, x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * spread * 1.4, vx: (Math.random() - 0.5) * 30, vy: (-10 - Math.random() * 30) * (slow ? 0.4 : 1), s: (10 + Math.random() * 22) * (LY.R / 250), life: (0.5 + Math.random() * 0.9) * (slow ? 2.2 : 1), age: 0, delay: Math.random() * (slow ? 1.5 : 0.5) });
    }
  }
  function spawnRing(x, y, size, col) {
    parts.push({ type: 3, x, y, r: size * 0.2, s: size, life: 0.55, age: 0, col: col || '255,244,226' });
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
      } else if (p.type === 2) {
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
      } else if (p.type === 3) {
        const rr = p.s * (0.2 + 0.8 * easeOut(lt));
        x.globalAlpha = 1;
        x.strokeStyle = 'rgba(' + p.col + ',' + (0.55 * (1 - lt)).toFixed(3) + ')';
        x.lineWidth = Math.max(1, p.s * 0.05 * (1 - lt));
        x.beginPath(); x.ellipse(p.x, p.y, rr, rr * 0.38, 0, 0, TAU); x.stroke();
      }
    }
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'lighter';
    for (const p of parts) {
      if (p.type !== 2 || p.delay > 0) continue;
      const lt = p.age / p.life, a = Math.sin(Math.PI * lt);
      x.globalAlpha = a;
      const s = p.s * (0.6 + 0.4 * a);
      x.drawImage(p.spr || SPR.star, p.x - s, p.y - s, s * 2, s * 2);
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
  function sSparkle(vol, base) {
    if (!AC) return;
    const t = AC.currentTime;
    if (t - lastChime < 0.13) return;
    lastChime = t;
    const n = PENTA[(Math.random() * 5) | 0] + 12 * (1 + ((Math.random() * 2) | 0)) + (base === undefined ? 15 : base);
    chime(t + 0.01, noteF(n), 0.05 * vol, 1.4);
  }

  // ---- more sounds (all soft; nothing scary) ----
  function sBoing() {
    if (!AC) return;
    const t = AC.currentTime + 0.01;
    const o = AC.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(480, t); o.frequency.exponentialRampToValueAtTime(250, t + 0.07);
    o.frequency.exponentialRampToValueAtTime(380, t + 0.15); o.frequency.exponentialRampToValueAtTime(290, t + 0.3);
    const gn = AC.createGain();
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.16, t + 0.01); gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    o.connect(gn); gn.connect(master); o.start(t); o.stop(t + 0.36);
  }
  function sKnock(v) {
    if (!AC) return;
    const t = AC.currentTime + 0.005;
    thump(t, 240, 130, 0.09, 0.5 * v);
    nburst(t, 0.05, 'bandpass', 800 + Math.random() * 200, 2.2, 0.5 * v);
  }
  function sPop() {
    if (!AC) return;
    const t = AC.currentTime + 0.005;
    thump(t, 380, 760, 0.07, 0.35);
    nburst(t, 0.05, 'bandpass', 1800, 1.5, 0.35);
    sCrackle(6, 0.12, 0.7);
  }
  function sArp(base, n, step, vol, dur, down) {
    if (!AC) return;
    const t = AC.currentTime + 0.02;
    for (let i = 0; i < n; i++) {
      const j = down ? n - 1 - i : i;
      chime(t + i * step, noteF(base + PENTA[j % 5] + 12 * Math.floor(j / 5)), vol, dur);
    }
  }
  function sNote(n, vol, dur) { if (AC) chime(AC.currentTime + 0.01, noteF(n), vol, dur || 1.2); }
  function sZone(z, base) {
    if (!AC) return;
    const t = AC.currentTime + 0.005;
    if (z === 'mid') chime(t, noteF(base + 12), 0.04, 0.4);
    else if (z === 'good') { chime(t, noteF(base + 19), 0.07, 0.8); chime(t + 0.06, noteF(base + 24), 0.05, 0.8); }
    else if (z === 'strong') chime(t, noteF(base + 26), 0.05, 0.4);
    else if (z === 'over') { // a soft wobbly "brrr": a warning, not a fright
      const o = AC.createOscillator(); o.type = 'triangle'; o.frequency.value = 180;
      const l = AC.createOscillator(), lg = AC.createGain(); l.frequency.value = 18; lg.gain.value = 30; l.connect(lg); lg.connect(o.frequency);
      const gn = AC.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.07, t + 0.03); gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      o.connect(gn); gn.connect(master); o.start(t); l.start(t); o.stop(t + 0.5); l.stop(t + 0.5);
    }
  }
  function sSplitQ(q, base) {
    if (!AC) return;
    const t = AC.currentTime + 0.01;
    const big = q === 'great' ? 1.15 : q === 'meh' ? 0.75 : 1;
    nburst(t, 0.28, 'lowpass', 1800, 0.7, 0.9 * big);
    nburst(t, 0.12, 'bandpass', 3200, 1.1, 0.7 * big);
    thump(t, 150, 55, 0.35, 0.8 * big);
    sCrackle(q === 'meh' ? 24 : 14, 0.3, 1);
    const n = q === 'great' ? 12 : q === 'meh' ? 3 : 7;
    for (let i = 0; i < n; i++) {
      const nn = PENTA[i % 5] + 12 * Math.floor(i / 5) + base + 12;
      chime(t + 0.55 + i * (q === 'great' ? 0.07 : 0.085), noteF(nn), q === 'meh' ? 0.08 : 0.12, 1.8);
    }
    if (q === 'great') for (let i = 0; i < 4; i++) chime(t + 1.45 + i * 0.12, noteF(base + 36 + PENTA[(i * 2) % 5]), 0.06, 2.2);
  }
  function sShatter(base) {
    if (!AC) return;
    const t = AC.currentTime + 0.01;
    nburst(t, 0.5, 'lowpass', 1300, 0.7, 0.7);
    nburst(t + 0.05, 0.35, 'bandpass', 2600, 0.9, 0.35);
    thump(t, 140, 50, 0.4, 0.6);
    sCrackle(26, 0.7, 0.9);
    for (let i = 0; i < 10; i++) chime(t + 0.25 + Math.random() * 0.9, noteF(base + 12 + PENTA[(Math.random() * 5) | 0] + 12 * ((Math.random() * 2) | 0)), 0.035, 0.9);
  }
  let lastSweep = 0;
  function sSweep(v) {
    if (!AC) return;
    const t = AC.currentTime;
    if (t - lastSweep < 0.07) return;
    lastSweep = t;
    nburst(t + 0.005, 0.09, 'highpass', 2600 + Math.random() * 1200, 0.6, 0.05 + 0.08 * v);
  }
  function sMend(base) {
    if (!AC) return;
    const t = AC.currentTime + 0.02;
    for (let i = 0; i < 9; i++) nburst(t + 0.15 + i * 0.1 + Math.random() * 0.03, 0.025, 'bandpass', 2200 + i * 150, 2, 0.25);
    for (let i = 0; i < 8; i++) chime(t + 1.1 + i * 0.07, noteF(base + 12 + PENTA[i % 5] + 12 * Math.floor(i / 5)), 0.08, 1.6);
  }
  function sLid() {
    if (!AC) return;
    const t = AC.currentTime + 0.005;
    thump(t, 260, 620, 0.09, 0.45);
    nburst(t, 0.08, 'bandpass', 1500, 1.2, 0.4);
  }
  function sClick() {
    if (!AC) return;
    const t = AC.currentTime + 0.005;
    nburst(t, 0.03, 'bandpass', 2800, 3, 0.4);
    thump(t, 300, 180, 0.06, 0.25);
  }
  function sJingle(base, n) {
    if (!AC) return;
    const t = AC.currentTime + 0.02;
    for (let i = 0; i < n; i++) {
      const dt0 = i * 0.06 + Math.random() * 0.05;
      nburst(t + dt0, 0.015, 'bandpass', 3000 + Math.random() * 2000, 3, 0.12);
      chime(t + dt0, noteF(base + 24 + PENTA[(Math.random() * 5) | 0] + 12 * ((Math.random() * 2) | 0)), 0.04, 0.7);
    }
  }
  function sRattle(stage, base) {
    if (!AC) return;
    const t = AC.currentTime + 0.005;
    if (stage === 1) nburst(t, 0.02 + Math.random() * 0.02, 'bandpass', 1400 + Math.random() * 1400, 2.5, 0.2);
    else if (stage === 2) { nburst(t, 0.015, 'bandpass', 2600, 3, 0.1); chime(t, noteF(base + 24 + PENTA[(Math.random() * 5) | 0]), 0.035, 0.5); }
    else chime(t, noteF(base + 24 + PENTA[(Math.random() * 5) | 0] + 12 * ((Math.random() * 2) | 0)), 0.045, 0.9);
  }
  // continuous voices: a rolling rumble and a soft hum (singing stone / lantern)
  let loops = null;
  function setLoops(rollAmt, rollFreq, humAmt, humBase) {
    if (!AC) return;
    if (!loops) {
      try {
        const src = AC.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
        const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 200; lp.Q.value = 0.8;
        const rg = AC.createGain(); rg.gain.value = 0;
        src.connect(lp); lp.connect(rg); rg.connect(master); src.start();
        const o1 = AC.createOscillator(), o2 = AC.createOscillator(), hg = AC.createGain();
        o1.type = 'sine'; o2.type = 'sine'; hg.gain.value = 0;
        const lfo = AC.createOscillator(), lg = AC.createGain(); lfo.frequency.value = 4.5; lg.gain.value = 2.5;
        lfo.connect(lg); lg.connect(o1.frequency); lg.connect(o2.frequency);
        o1.connect(hg); o2.connect(hg); hg.connect(master); hg.connect(verb);
        o1.start(); o2.start(); lfo.start();
        loops = { lp, rg, o1, o2, hg, key: -99, last: [0, 0, 0] };
      } catch (e) { loops = { dead: true }; }
    }
    if (loops.dead) return;
    const L = loops.last;
    if (Math.abs(L[0] - rollAmt) < 0.004 && Math.abs(L[1] - rollFreq) < 8 && Math.abs(L[2] - humAmt) < 0.002 && loops.key === humBase) return;
    L[0] = rollAmt; L[1] = rollFreq; L[2] = humAmt;
    const t = AC.currentTime;
    loops.rg.gain.setTargetAtTime(rollAmt, t, 0.06);
    loops.lp.frequency.setTargetAtTime(rollFreq, t, 0.06);
    loops.hg.gain.setTargetAtTime(humAmt, t, 0.12);
    if (loops.key !== humBase) {
      loops.key = humBase;
      loops.o1.frequency.setTargetAtTime(noteF(humBase), t, 0.05);
      loops.o2.frequency.setTargetAtTime(noteF(humBase + 7), t, 0.05);
    }
  }

  // =====================================================================
  //  collection shelf (saved): what each stone turned into
  // =====================================================================
  const SHELF_KEY = 'f53-geode-shelf-v1', SHELF_MAX = 12;
  let shelf = [];
  try { shelf = JSON.parse(localStorage.getItem(SHELF_KEY) || '[]'); if (!Array.isArray(shelf)) shelf = []; } catch (e) { shelf = []; }
  shelf = shelf.filter((e) => e && typeof e.k === 'string').slice(-SHELF_MAX);
  let shelfPop = { id: '', t: -10 };
  function saveShelf() { try { localStorage.setItem(SHELF_KEY, JSON.stringify(shelf)); } catch (e) { /* private mode etc. */ } }
  function recordResult(g, kind) {
    const e = {
      id: g.uid, k: kind || g.splitKind || 'L', c: g.palIdx, q: g.quality || '',
      gold: g.mended > 0 ? 1 : 0, loose: (g.poured > 0 || g.looseN > 0) ? 1 : 0, sang: g.sang ? 1 : 0,
      clean: g.cleaned ? 1 : 0, w: g.wins,
    };
    const i = shelf.findIndex((s) => s.id === g.uid);
    if (i >= 0) shelf[i] = e;
    else {
      shelf.push(e);
      while (shelf.length > SHELF_MAX) shelf.shift();
      shelfPop = { id: g.uid, t: T };
    }
    saveShelf();
  }

  // =====================================================================
  //  game state
  // =====================================================================
  let state = 'intro', stateT = 0, T = 0;
  let lastHit = -10, autoHits = 0;
  let splitT = 0, revealT = 0, outroT = 0, shatterT = 0, mendT = 0;
  const wob = { a: 0, va: 0, s: 0, vs: 0, x: 0, vx: 0 };
  let light = { az: -2.3, el: 0.78, taz: -2.3, tel: 0.78 };
  const pointer = { down: false, x: 0, y: 0, sx: 0, sy: 0, t0: 0, path: 0, closeSide: 0, onPiece: '' };
  let flash = 0, flashGold = 0;
  let lastInteract = 0;
  let btnShow = 0;
  let firstHitDone = false;
  let palLast = 0;
  let zoomS = 1, zoomX = 0, zoomY = 0;

  // the toy mallet: hold longer = raised higher = harder blow
  function powerOf(h) {
    if (h < 0.16) return 0.28;
    if (h < 0.5) return lerp(0.45, 0.8, (h - 0.16) / 0.34);
    if (h < 1.1) return lerp(0.8, 1.12, (h - 0.5) / 0.6);
    if (h < 1.75) return lerp(1.16, 1.42, (h - 1.1) / 0.65);
    return 1.6;
  }
  function zoneOf(p) { return p < 0.4 ? 'weak' : p < 0.8 ? 'mid' : p < 1.15 ? 'good' : p < 1.45 ? 'strong' : 'over'; }
  const mallet = { vis: 0, x: 0, y: 0, side: 1, ang: 0.4, ang0: 0, phase: 'off', t: 0, dur: 0.07, p: 0, zone: 'weak', h: 0 };
  let press = null;                                   // a finger resting on the stone
  const roll = { th: 0, om: 0, x: 0, vx: 0, drag: false, seg: 0 };
  const hop = { y: 0, vy: 0 };                        // the stone (or the pieces) jumping when the table is knocked
  let res = 0, resNote = 0, lastWeakT = -10, weakStreak = 0;
  let knocks = [];
  let gems = [];                                      // loose crystals on the table (world units, see gemScreen)
  let shards = null;                                  // pieces of a shattered stone
  let faceXf = {};                                    // transforms of visible broken faces (for wiping dust)

  function stoneCY(g) { return LY.contactY - LY.R * SQ * g.eBot; }
  function stoneCX() { return LY.cx + wob.x + roll.x; }
  function setState(s) { state = s; stateT = 0; }
  // screen <-> stone-local units (x across, y down; 1 = radius)
  function toLocal(px, py) {
    const g = geo, R = LY.R;
    const dx = px - stoneCX(), dy = py - (stoneCY(g) - hop.y * R);
    const c = Math.cos(roll.th), s = Math.sin(roll.th);
    return [(dx * c + dy * s) / R, (-dx * s + dy * c) / (R * SQ)];
  }
  function toScreen(lx, ly) {
    const g = geo, R = LY.R, X = lx * R, Y = ly * R * SQ;
    const c = Math.cos(roll.th), s = Math.sin(roll.th);
    return [stoneCX() + X * c - Y * s, stoneCY(g) - hop.y * R + X * s + Y * c];
  }
  function onStone(lx, ly, m) { return Math.hypot(lx, ly) < tab(geo.edge, Math.atan2(ly, lx)) * (m || 1); }
  function unzoom(px, py) { return [zoomX + (px - zoomX) / zoomS, zoomY + (py - zoomY) / zoomS]; }
  function nearestSpot(g, x, y, rad) {
    let best = null, bd = rad;
    for (const s of g.spots) { const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = s; } }
    return best;
  }
  const looseFrac = (g) => clamp((g.rollTurns - 1.2) / 3.8, 0, 1);
  const rollStage = (g) => (g.rollTurns < 1.2 ? 0 : g.rollTurns < 3 ? 1 : g.rollTurns < 5 ? 2 : 3);

  // =====================================================================
  //  loose crystals on the table
  // =====================================================================
  const GEM_SHAPE = [0, -1, 0.36, -0.56, 0.36, 0.62, 0, 0.82, -0.36, 0.62, -0.36, -0.56];
  function addGem(sx, sy, vx, vh, kind, col) {
    if (gems.length > 70) gems.shift();
    const R = LY.R, pal = geo.pal, c = col || pal.gem;
    const j = 0.82 + Math.random() * 0.3;
    const floorZ = clamp((sy - LY.contactY) / R + 0.05 + Math.random() * 0.35, -0.2, 0.55);
    gems.push({
      x: (sx - LY.cx) / R, z: floorZ, h: Math.max(0, floorZ - (sy - LY.contactY) / R), vx, vz: (Math.random() - 0.3) * 0.4, vh,
      rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 12, s: 0.035 + Math.random() * 0.03, kind, ph: Math.random() * TAU,
      cL: rgbs([Math.min(255, c[0] * j * 1.25 + 40), Math.min(255, c[1] * j * 1.25 + 40), Math.min(255, c[2] * j * 1.25 + 40)]),
      cM: rgbs([c[0] * j, c[1] * j, c[2] * j]), cD: rgbs([c[0] * j * 0.55, c[1] * j * 0.55, c[2] * j * 0.6]), base: pal.note,
    });
  }
  function pourGems(n, sx, sy, spread) {
    for (let i = 0; i < n; i++) addGem(sx + (Math.random() - 0.5) * spread, sy, (Math.random() - 0.5) * 2.2, 0.4 + Math.random() * 1.3, 'loose');
  }
  function floorBounds() {
    const R = LY.R;
    return { x0: -(W / 2) / R + 0.2, x1: (W / 2) / R - 0.2, z0: (LY.tableY + H * 0.07 - LY.contactY) / R, z1: (H - LY.contactY) / R - 0.12 };
  }
  function physBody(b, dt, fb) {
    b.vh -= 7.5 * dt;
    b.x += b.vx * dt; b.z += b.vz * dt; b.h += b.vh * dt; b.rot += b.vr * dt;
    // big pieces keep their whole body on screen (narrow portrait screens)
    const m = b.rad ? b.rad * 0.8 : 0;
    if (b.x < fb.x0 + m) { b.x = fb.x0 + m; b.vx = Math.abs(b.vx) * 0.5; }
    if (b.x > fb.x1 - m) { b.x = fb.x1 - m; b.vx = -Math.abs(b.vx) * 0.5; }
    if (b.z < fb.z0) { b.z = fb.z0; b.vz = Math.abs(b.vz) * 0.4; }
    if (b.z > fb.z1) { b.z = fb.z1; b.vz = -Math.abs(b.vz) * 0.4; }
    if (b.h <= 0) {
      b.h = 0;
      if (b.vh < -0.7) { b.vh *= -0.32; b.vx *= 0.6; b.vz *= 0.6; b.vr *= 0.5; return true; }
      b.vh = 0;
      const f = Math.max(0, 1 - 5 * dt);
      b.vx *= f; b.vz *= f; b.vr *= Math.max(0, 1 - 7 * dt);
    }
    return false;
  }
  function updateGems(dt) {
    const fb = floorBounds();
    for (const gm of gems) {
      if (gm.fly) continue;
      if (physBody(gm, dt, fb) && Math.random() < 0.5 && AC) nburst(AC.currentTime + 0.003, 0.012, 'bandpass', 4200 + Math.random() * 1500, 3, 0.05);
    }
  }
  function gemScreen(gm) { return [LY.cx + gm.x * LY.R, LY.contactY + (gm.z - gm.h) * LY.R]; }
  function drawGems() {
    if (!gems.length) return;
    const R = LY.R;
    gems.sort((a, b) => a.z - b.z);
    for (const gm of gems) {
      const s = gm.s * R, X = LY.cx + gm.x * R;
      const sh = 1 / (1 + gm.h * 4);
      drawShadow(X + s * 0.2, LY.contactY + gm.z * R + s * 0.25, s * 2.4 * sh, s * 0.8 * sh, 0.4 * sh * (gm.alpha === undefined ? 1 : gm.alpha));
    }
    for (const gm of gems) {
      const s = gm.s * R, [X, Y] = gemScreen(gm);
      ctx.save();
      ctx.globalAlpha = gm.alpha === undefined ? 1 : gm.alpha;
      ctx.translate(X, Y - s * 0.4); ctx.rotate(gm.rot); ctx.scale(s, s);
      const P = GEM_SHAPE;
      ctx.beginPath(); ctx.moveTo(P[0], P[1]);
      for (let i = 2; i < P.length; i += 2) ctx.lineTo(P[i], P[i + 1]);
      ctx.closePath(); ctx.fillStyle = gm.cM; ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, -1); ctx.lineTo(0.36, -0.56); ctx.lineTo(0.36, 0.62); ctx.lineTo(0, 0.82); ctx.closePath();
      ctx.fillStyle = gm.cL; ctx.fill();
      ctx.beginPath(); ctx.moveTo(-0.36, -0.56); ctx.lineTo(0, -1); ctx.lineTo(0, 0.82); ctx.lineTo(-0.36, 0.62); ctx.closePath();
      ctx.globalAlpha *= 0.5; ctx.fillStyle = gm.cD; ctx.fill();
      ctx.restore();
      const tw = Math.sin(T * 2.1 + gm.ph * 7);
      if (tw > 0.93) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = (tw - 0.93) / 0.07 * 0.9;
        const q = s * 1.6; ctx.drawImage(SPR.star, X - q + s * 0.15, Y - s * 0.9 - q, q * 2, q * 2); ctx.restore();
      }
    }
  }
  function gemAt(px, py) {
    const R = LY.R;
    for (let i = gems.length - 1; i >= 0; i--) {
      const gm = gems[i], [X, Y] = gemScreen(gm);
      if (Math.hypot(px - X, py - (Y - gm.s * R * 0.4)) < Math.max(26, gm.s * R * 1.6)) return gm;
    }
    return null;
  }
  function tapGem(gm) {
    gm.vh = 2 + Math.random() * 0.8; gm.vr = (Math.random() - 0.5) * 16; gm.vx += (Math.random() - 0.5) * 0.6;
    const [X, Y] = gemScreen(gm);
    spawnGlints(X, Y, 3, 20, palSpr(PALS.find((p) => p.note === gm.base) || geo.pal).star);
    sNote(gm.base + 24 + PENTA[(Math.random() * 5) | 0], 0.07, 1);
  }

  // =====================================================================
  //  hitting the stone
  // =====================================================================
  function hit(lx, ly, p, src) {
    const g = geo;
    if (!g || !g.stone || state !== 'tap' || g.splitPending) return;
    const r = Math.hypot(lx, ly), lim = 0.76;
    if (r > lim) { lx *= lim / r; ly *= lim / r; }
    lx += (Math.random() - 0.5) * 0.03; ly += (Math.random() - 0.5) * 0.03;
    const zone = zoneOf(p);
    const maxE = Math.max(g.FV.e, g.FH.e);
    lastHit = T; firstHitDone = true;
    const [sx, sy] = toScreen(lx, ly);
    const side = lx < 0 ? -1 : 1;
    // too hard: a blow at full swing, or a hard blow on an already cracked stone -> it crumbles
    if (zone === 'over' || (zone === 'strong' && maxE >= 0.6)) { startShatter(lx, ly); return; }
    if (zone === 'weak') { weakHit(g, lx, ly, sx, sy, side, src); return; }
    weakStreak = 0;
    g.taps++;
    const D = (zone === 'mid' ? 0.15 : zone === 'good' ? 0.24 : 0.34) * (src === 'auto' ? 0.88 : 1);
    // where: the flanks open a lid, the middle / top / bottom split it in two
    const dir = src === 'auto' ? 'V' : (Math.abs(lx) > 0.42 && Math.abs(ly) < 0.5 ? 'H' : 'V');
    const F = dir === 'V' ? g.FV : g.FH;
    let toDir = D;
    if (src !== 'auto') {
      // hitting the same spot again and again knocks a window into the shell
      const sp = nearestSpot(g, lx, ly, 0.17);
      if (sp && !sp.open && g.wins < 3) {
        sp.e += D * 1.3; sp.n++; toDir = D * 0.1;
        sp.x = lerp(sp.x, lx, 0.25); sp.y = lerp(sp.y, ly, 0.25);
        if (sp.e >= 0.55) openWindow(g, sp);
      } else if (sp && sp.open) {
        sp.r = Math.min(0.21, sp.r + 0.01); sp.flash = 0.7;
      } else if (!sp) g.spots.push({ x: lx, y: ly, e: D * 0.6, n: 1, open: false, r: 0, flash: 0 });
    }
    F.e = Math.min(1, F.e + toDir);
    g.hits[dir]++;
    g.impacts.push({ x: lx, y: ly, s: (0.03 + Math.random() * 0.02) * (0.75 + 0.35 * p), t: T });
    if (g.impacts.length > 40) g.impacts.shift();
    if (g.cracks.length < 260) makeCracks(g, lx, ly, T, dir, p);
    const k = src === 'auto' ? 0.55 : p;
    wob.va += -side * 0.22 * k; wob.vs -= 2.2 * k; wob.vx += side * -24 * k;
    spawnChips(sx, sy, Math.round(5 * k), 0.8 + 0.3 * k, LY.contactY);
    spawnDust(sx, sy, Math.round(7 * k), 0.8 + 0.3 * k);
    sTap(Math.min(1.3, 0.6 + 0.45 * k));
    sCrackle(4 + Math.round((g.FV.e + g.FH.e) * 6), 0.2, 0.7);
    if (zone === 'good' && src !== 'auto') spawnGlints(sx, sy, 3, LY.R * 0.12, SPR.gold);
    if (F.e >= 1) g.splitPending = { kind: dir, zone: src === 'auto' ? 'auto' : zone };
  }
  function weakHit(g, lx, ly, sx, sy, side, src) {
    g.weakTotal++;
    // a little tap on an open window: peek in
    const w = nearestSpot(g, lx, ly, 0.24);
    if (w && w.open) {
      w.flash = 1;
      spawnGlints(sx, sy, 6, LY.R * 0.14, palSpr(g.pal).star);
      sNote(g.pal.note + 24 + PENTA[(Math.random() * 5) | 0], 0.08, 1.4);
      wob.vs -= 0.6;
      return;
    }
    const rapid = T - lastWeakT < 0.36;
    lastWeakT = T;
    if (src === 'user') weakStreak++;
    if (rapid) res = Math.min(1.35, res + 0.17);
    if (g.impacts.length < 40) g.impacts.push({ x: lx, y: ly, s: 0.016 + Math.random() * 0.01, t: T });
    // weak blows only ever make hairline marks: the stone will not open this way
    const F = (Math.abs(lx) > 0.42 && Math.abs(ly) < 0.5) ? g.FH : g.FV;
    if (g.FV.e + g.FH.e < 0.3 && g.cracks.length < 200) {
      F.e = Math.min(0.3, F.e + 0.02);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * TAU + Math.random() * 1.2, L = 0.012 + Math.random() * 0.018;
        g.cracks.push({ poly: mkPoly([[lx, ly], [lx + Math.cos(a) * L, ly + Math.sin(a) * L]]), w: 0.6, born: T, dur: 0.05 });
      }
    }
    wob.va += -side * 0.05; wob.vs -= 0.7; wob.vx += -side * 5;
    spawnChips(sx, sy, 1, 0.5, LY.contactY);
    spawnDust(sx, sy, 2, 0.5);
    if (res > 0.25) {
      // quick little taps climb a scale, and the stone starts to hum and glow
      resNote = Math.min(11, resNote + 1);
      sNote(g.pal.note + 12 + PENTA[resNote % 5] + 12 * Math.floor(resNote / 5), 0.07, 0.9);
      sTap(0.25);
    } else { sTap(0.35); sBoing(); }
    if (res >= 1 && !g.sang) sing(g);
  }
  function sing(g) {
    g.sang = true; res = 1.35;
    sArp(g.pal.note + 12, 10, 0.09, 0.07, 1.6);
    const cy = stoneCY(g);
    spawnGlints(stoneCX(), cy, 22, LY.R * 1.6, palSpr(g.pal).star, true);
    flash = 0.35;
  }
  function autoHit() {
    const g = geo;
    // the stone cracks by itself along its middle when left alone (the 60-second promise)
    let best = null, bs = -1e9;
    for (let k = 0; k < 12; k++) {
      const x = (Math.random() - 0.5) * 0.5, y = (Math.random() - 0.5) * 1.2;
      let md = 9;
      for (const im of g.impacts) md = Math.min(md, Math.hypot(im.x - x, im.y - y));
      if (md > bs) { bs = md; best = [x, y]; }
    }
    hit(best[0], best[1], 0.7, 'auto');
  }
  function openWindow(g, sp) {
    sp.open = true; sp.r = 0.15 + Math.random() * 0.04; sp.t = T; sp.flash = 1;
    sp.shape = []; for (let i = 0; i < 14; i++) sp.shape.push(0.8 + Math.random() * 0.32);
    g.wins++;
    const [sx, sy] = toScreen(sp.x, sp.y);
    spawnChips(sx, sy, 9, 1.1, LY.contactY);
    spawnDust(sx, sy, 6, 0.9);
    spawnGlints(sx, sy, 10, LY.R * 0.2, palSpr(g.pal).star);
    sPop();
    sArp(g.pal.note + 12, 4, 0.07, 0.07, 1.2);
    if (g.wins >= 3 && !g.lantern) {
      g.lantern = true; g.lanternT = T;
      sArp(g.pal.note, 8, 0.12, 0.06, 2.4);
      recordResult(g, 'L');
    }
  }

  // =====================================================================
  //  too hard: the stone crumbles; sweep the pieces together to mend it
  // =====================================================================
  function bakeExt(g) {
    const st = g.stone;
    const ext = mk(st.S, st.S), ex = ext.getContext('2d');
    ex.drawImage(st.cvs, 0, 0);
    ex.save(); ex.translate(st.c, st.c);
    const sc = st.Rp / LY.R;
    ex.scale(sc, sc);
    ex.clip(g.outline);
    drawImpacts(ex, g, 1);
    drawCracks(ex, g, T + 100, LY.R, LY.R / 250, 0);
    drawSeams(ex, g, LY.R, 0);
    // windows stay as small dark holes in the shell
    for (const w of g.spots) {
      if (!w.open) continue;
      const p = windowPath(w, LY.R, 1);
      const wx = w.x * LY.R, wy = w.y * LY.R * SQ, gr = ex.createRadialGradient(wx, wy, 0, wx, wy, w.r * LY.R * 1.1);
      gr.addColorStop(0, rgbs(g.pal.gem, 0.95)); gr.addColorStop(1, rgbs(g.pal.bg[1]));
      ex.fillStyle = gr; ex.fill(p);
      ex.strokeStyle = rgbs(g.pal.gem, 0.6); ex.lineWidth = LY.R * 0.014; ex.stroke(p);
    }
    ex.restore();
    g.ext = ext;
  }
  function clipHalf(poly, ax, ay, nx, ny) {
    // keep the part of poly where (p - a) . n <= 0
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const P = poly[i], Q = poly[(i + 1) % poly.length];
      const dp = (P[0] - ax) * nx + (P[1] - ay) * ny, dq = (Q[0] - ax) * nx + (Q[1] - ay) * ny;
      if (dp <= 0) out.push(P);
      if ((dp <= 0) !== (dq <= 0)) { const t = dp / (dp - dq); out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]); }
    }
    return out;
  }
  function startShatter(lx, ly) {
    const g = geo, R = LY.R;
    finishJobsNamed(['stone']);
    roll.th = 0; roll.om = 0; roll.drag = false; press = null;
    bakeExt(g);
    const st = g.stone, k = R / st.Rp;
    // Voronoi cells over the silhouette (in local units, y unsquashed: screen = (x R, y R SQ))
    const seeds = [[lx * 0.5, ly * 0.5]];
    const n1 = 5, n2 = 6, a0 = Math.random() * TAU;
    for (let i = 0; i < n1; i++) { const a = a0 + i * TAU / n1 + (Math.random() - 0.5) * 0.5; seeds.push([Math.cos(a) * 0.45, Math.sin(a) * 0.45]); }
    for (let i = 0; i < n2; i++) { const a = a0 + (i + 0.5) * TAU / n2 + (Math.random() - 0.5) * 0.4; seeds.push([Math.cos(a) * 0.86, Math.sin(a) * 0.86]); }
    const outline = g.outlinePts.map((p) => [p[0] / R, p[1] / (R * SQ)]);
    shards = [];
    const seams = [];
    const fb = floorBounds();
    for (let i = 0; i < seeds.length; i++) {
      let cell = outline;
      const s = seeds[i];
      for (let j = 0; j < seeds.length && cell.length; j++) {
        if (j === i) continue;
        const o = seeds[j], mx = (s[0] + o[0]) / 2, my = (s[1] + o[1]) / 2;
        cell = clipHalf(cell, mx, my, o[0] - s[0], o[1] - s[1]);
      }
      if (cell.length < 3) continue;
      let cx = 0, cy = 0;
      for (const p of cell) { cx += p[0]; cy += p[1]; }
      cx /= cell.length; cy /= cell.length;
      // which edges are broken (inside the stone) rather than the stone's own skin
      const inner = cell.map((p, ii) => {
        const q = cell[(ii + 1) % cell.length], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
        return Math.hypot(mx, my) < tab(g.edge, Math.atan2(my, mx)) * 0.965;
      });
      // pre-render the piece (screen-sized, device pixels)
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const p of cell) { const X = p[0] * R, Y = p[1] * R * SQ; x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); }
      const pad = 3, cw = x1 - x0 + pad * 2, ch = y1 - y0 + pad * 2;
      const cvs = mk(cw * DPR, ch * DPR), x = cvs.getContext('2d');
      x.setTransform(DPR, 0, 0, DPR, (pad - x0) * DPR, (pad - y0) * DPR);
      const path = new Path2D();
      cell.forEach((p, ii) => (ii ? path.lineTo(p[0] * R, p[1] * R * SQ) : path.moveTo(p[0] * R, p[1] * R * SQ)));
      path.closePath();
      x.save(); x.clip(path);
      x.drawImage(g.ext, -st.c * k, -st.c * k, st.S * k, st.S * k);
      // the broken edges show the crystal lining
      x.lineCap = 'round';
      for (let e = 0; e < cell.length; e++) {
        if (!inner[e]) continue;
        const p = cell[e], q = cell[(e + 1) % cell.length];
        x.beginPath(); x.moveTo(p[0] * R, p[1] * R * SQ); x.lineTo(q[0] * R, q[1] * R * SQ);
        x.strokeStyle = 'rgba(40,34,30,0.9)'; x.lineWidth = R * 0.07; x.stroke();
        x.strokeStyle = rgbs(g.pal.gem, 0.95); x.lineWidth = R * 0.045; x.stroke();
        x.strokeStyle = rgbs(g.pal.lite, 0.8); x.lineWidth = R * 0.012; x.stroke();
        if (e < cell.length) seams.push([p[0], p[1], q[0], q[1]]);
      }
      x.restore();
      const ax = cx * R - x0 + pad, ay = cy * R * SQ - y0 + pad;
      const dl = Math.hypot(cx, cy * SQ) || 1, dx = cx / dl, dy = cy * SQ / dl;
      const sp = 0.9 + Math.random() * 1.3;
      const scy = stoneCY(g) + cy * R * SQ;
      shards.push({
        cvs, cw, ch, ax, ay, Rc: R, hx: cx, hy: cy,
        x: (LY.cx + cx * R - LY.cx) / R, z: 0.02 + Math.random() * 0.04, h: (LY.contactY - scy) / R,
        vx: dx * sp + (cx - lx) * 0.8, vz: (Math.random() - 0.35) * 1.3 + dy * 0.4, vh: 1.4 + Math.random() * 1.8 - dy * 0.5,
        rot: 0, vr: (Math.random() - 0.5) * 9, flat: 0, rad: Math.max(x1 - x0, y1 - y0) / (2 * R),
      });
    }
    // dedupe seams (shared edges appear twice)
    const seen = new Set();
    g.newSeams = seams.filter((s) => {
      const key = [s[0], s[1], s[2], s[3]].map((v) => v.toFixed(2)).join(',');
      const key2 = [s[2], s[3], s[0], s[1]].map((v) => v.toFixed(2)).join(',');
      if (seen.has(key) || seen.has(key2)) return false;
      seen.add(key); return true;
    });
    // crystal bits from inside
    const cy0 = stoneCY(g);
    for (let i = 0; i < 26; i++) addGem(LY.cx + (Math.random() - 0.5) * R * 1.2, cy0 + (Math.random() - 0.5) * R * 0.9, (Math.random() - 0.5) * 3.4, 0.8 + Math.random() * 2, 'shatter');
    for (let kk = 0; kk < 7; kk++) {
      const a = Math.random() * TAU;
      spawnChips(LY.cx + Math.cos(a) * R * 0.5, cy0 + Math.sin(a) * R * 0.4, 5, 1.6, LY.contactY);
      spawnDust(LY.cx + Math.cos(a) * R * 0.5, cy0 + Math.sin(a) * R * 0.4, 5, 1.6);
    }
    spawnGlints(LY.cx, cy0, 16, R * 1.2, palSpr(g.pal).star);
    sShatter(g.pal.note);
    flash = 0.45;
    wob.a = wob.va = wob.s = wob.vs = wob.x = wob.vx = 0;
    mallet.phase = 'fade';
    shatterT = 0; btnShow = 0;
    setState('shatter');
    void fb;
  }
  function shardScreen(s) { return [LY.cx + s.x * LY.R, LY.contactY + (s.z - s.h) * LY.R - s.rad * LY.R * 0.35 * s.flat]; }
  function gatherD(b) { return Math.hypot(b.x, b.z * 1.6); }
  function updateShards(dt) {
    if (!shards) return;
    const fb = floorBounds();
    const idle = T - lastInteract;
    for (const s of shards) {
      const landed = physBody(s, dt, fb);
      if (landed && AC && Math.random() < 0.7) nburst(AC.currentTime + 0.003, 0.03, 'bandpass', 1500 + Math.random() * 1500, 1.6, 0.12);
      if (s.h <= 0) s.flat = Math.min(1, s.flat + dt * 3);
      // pieces close to the pile slide in by themselves; if nobody is sweeping they all creep back slowly
      const d = gatherD(s);
      const pull = (d < 1.25 && d > 0.5 ? 0.35 : 0) + (idle > 8 && shatterT > 4 ? 0.45 : 0);
      if (pull > 0 && s.h <= 0.001 && d > 0.3) { s.x -= s.x / d * pull * dt; s.z -= s.z / d * pull * dt / 1.6; }
    }
    for (const gm of gems) {
      if (gm.kind !== 'shatter' || gm.h > 0) continue;
      const d = gatherD(gm);
      if (idle > 8 && shatterT > 4 && d > 0.4) { gm.x -= gm.x / d * 0.45 * dt; gm.z -= gm.z / d * 0.45 * dt / 1.6; }
    }
  }
  function sweepAt(px, py, dx, dy) {
    if (!shards) return;
    const R = LY.R, rad = R * 0.55;
    let moved = 0;
    const push = (b, sx, sy) => {
      const d = Math.hypot(px - sx, py - sy);
      if (d > rad) return;
      const f = 1 - d / rad * 0.5;
      b.x += dx / R * 0.95 * f; b.z += dy / R * 0.75 * f;
      if (b.h <= 0.001) b.vh = Math.max(b.vh, 0.25 + Math.random() * 0.2);
      moved += Math.hypot(dx, dy) * f;
    };
    for (const s of shards) { const [X, Y] = shardScreen(s); push(s, X, Y); }
    for (const gm of gems) { const [X, Y] = gemScreen(gm); push(gm, X, Y); }
    if (moved > 1) sSweep(Math.min(1, moved / 60));
  }
  function shardAt(px, py) {
    if (!shards) return null;
    let best = null, bd = 1e9;
    for (const s of shards) { const [X, Y] = shardScreen(s); const d = Math.hypot(px - X, py - Y); if (d < LY.R * 0.38 && d < bd) { bd = d; best = s; } }
    return best;
  }
  function allGathered() {
    if (!shards) return false;
    for (const s of shards) if (gatherD(s) > 0.8 || s.h > 0.02) return false;
    return true;
  }
  function startMend() {
    const g = geo;
    for (const s of shards) { const [X, Y] = shardScreen(s); s.m0 = [X, Y, s.rot, s.flat]; }
    for (const gm of gems) if (gm.kind === 'shatter') { gm.fly = gemScreen(gm); }
    mendT = 0;
    sMend(g.pal.note);
    setState('mend');
  }
  function finishMend() {
    const g = geo;
    g.kintsugi = g.kintsugi.concat(g.newSeams || []).slice(-80);
    g.newSeams = null;
    g.mended++;
    g.FV.e = g.FV.shown = g.FH.e = g.FH.shown = 0;
    g.cracks = []; g.impacts = []; g.spots = []; g.wins = 0; g.lantern = false;
    g.splitPending = null; g.hits = { V: 0, H: 0 }; g.taps = 0; g.rollAtCrack = undefined; g.rollSplit = false;
    g.seamGlow = 1.6; g.appear = 1;
    shards = null;
    gems = gems.filter((gm) => gm.kind !== 'shatter');
    flashGold = 0.9;
    spawnGlints(LY.cx, stoneCY(g), 18, LY.R * 1.4, SPR.gold);
    lastHit = T; weakStreak = 0; res = 0; btnShow = 0;
    setState('tap');
  }

  // =====================================================================
  //  splitting: in two halves (V) or a lid coming off (H)
  // =====================================================================
  function startSplit(kind, zone) {
    const g = geo;
    finishJobsNamed(['stone', 'face', 'crys', 'layer' + NLAY, 'layer1', 'layer3']);
    // quality: the last blow (golden ring = best) and whether the blows all worked on the same line
    const other = kind === 'V' ? g.hits.H : g.hits.V;
    let sc = zone === 'good' ? 2 : zone === 'roll' ? -1 : 1;
    sc += other === 0 ? 1 : other <= 2 ? 0 : -1;
    g.quality = sc >= 3 ? 'great' : sc >= 1 ? 'ok' : 'meh';
    g.splitKind = kind; g.splitZone = zone; g.splitPending = null;
    roll.th = 0; roll.om = 0; roll.drag = false; roll.x = 0; roll.vx = 0; press = null; hop.y = 0; hop.vy = 0;
    if (mallet.phase !== 'off') mallet.phase = 'fade';
    (kind === 'V' ? g.FV : g.FH).shown = 1;
    bakeExt(g);
    g.looseN = Math.max(0, Math.round(looseFrac(g) * 24) - g.poured);
    g.dust = null;
    if (g.quality === 'meh') makeDust(g, kind);
    g.openS = 2.2; g.openTgt = 2.2; g.lidU = 1; g.lidTgt = 1;
    res = 0;
    faceXf = {};
    setState('split');
    splitT = 0;
  }

  // dusty faces after a clumsy split: rub them clean
  function makeDust(g, kind) {
    const C = g.crys, S = C.S, N = 128;
    const keys = kind === 'V' ? ['L', 'R'] : ['hb', 'hl'];
    g.dust = {};
    keys.forEach((key, ki) => {
      const c = mk(N, N), x = c.getContext('2d');
      x.save(); x.scale(N / S, N / S);
      x.beginPath(); C.cavPts.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath(); x.clip();
      x.fillStyle = 'rgba(150,138,122,0.82)'; x.fillRect(0, 0, S, S);
      const r = mulberry32(g.seed + ki * 77 + 5);
      for (let i = 0; i < 120; i++) {
        const v = 110 + r() * 70;
        x.fillStyle = 'rgba(' + (v | 0) + ',' + ((v * 0.93) | 0) + ',' + ((v * 0.84) | 0) + ',' + (0.15 + r() * 0.35).toFixed(2) + ')';
        x.beginPath(); x.arc(r() * S, r() * S, S * (0.008 + r() * 0.045), 0, TAU); x.fill();
      }
      x.restore();
      const G = 10, grid = new Float32Array(G * G);
      let tot = 0;
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
        const xx = ((i + 0.5) / G * S - C.c) / g.Rp, yy = ((j + 0.5) / G * S - C.c) / (g.Rp * SQ), a = Math.atan2(yy, xx);
        if (Math.hypot(xx, yy) < tab(g.cav, a) * tab(g.edge, a) * 0.92) { grid[j * G + i] = 1; tot++; }
      }
      g.dust[key] = { cvs: c, N, G, grid, tot, left: tot, done: false, gone: 0 };
    });
  }
  function drawDust(g, key, k) {
    const d = g.dust && g.dust[key];
    if (!d || d.gone >= 1) return;
    const C = g.crys;
    ctx.globalAlpha = 1 - d.gone;
    ctx.drawImage(d.cvs, -C.c * k, -C.c * k, C.S * k, C.S * k);
    ctx.globalAlpha = 1;
  }
  function wipeAt(px, py) {
    const g = geo;
    if (!g.dust || !g.crys) return;
    const k = LY.R / g.stone.Rp, C = g.crys;
    let any = false;
    for (const key in g.dust) {
      const d = g.dust[key], xf = faceXf[key];
      if (!xf || d.done) continue;
      const inv = xf.inverse();
      const p = inv.transformPoint(new DOMPoint(px * DPR, py * DPR));
      const b = LY.R * 0.14;
      const p2 = inv.transformPoint(new DOMPoint((px + b) * DPR, py * DPR)), p3 = inv.transformPoint(new DOMPoint(px * DPR, (py + b) * DPR));
      const fx = p.x / k + C.c, fy = p.y / k + C.c;
      if (fx < 0 || fy < 0 || fx > C.S || fy > C.S) continue;
      const rx = Math.hypot(p2.x - p.x, p2.y - p.y) / k, ry = Math.hypot(p3.x - p.x, p3.y - p.y) / k;
      const sN = d.N / C.S, x = d.cvs.getContext('2d');
      x.globalCompositeOperation = 'destination-out';
      x.fillStyle = 'rgba(0,0,0,0.5)';
      x.beginPath(); x.ellipse(fx * sN, fy * sN, Math.max(2, rx * sN), Math.max(2, ry * sN), 0, 0, TAU); x.fill();
      x.globalCompositeOperation = 'source-over';
      const G = d.G;
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
        const v = d.grid[j * G + i];
        if (v <= 0) continue;
        const cx = (i + 0.5) / G * C.S, cy = (j + 0.5) / G * C.S;
        const ex = (cx - fx) / (rx + C.S / G * 0.5), ey = (cy - fy) / (ry + C.S / G * 0.5);
        if (ex * ex + ey * ey < 1) { d.grid[j * G + i] = v - 0.5; if (v - 0.5 <= 0.05) { d.grid[j * G + i] = 0; d.left--; } }
      }
      any = true;
      if (d.left <= d.tot * 0.15) {
        d.done = true;
        const q = xf.transformPoint(new DOMPoint(0, 0));
        spawnGlints(q.x / DPR, q.y / DPR, 16, LY.R * 0.9, palSpr(g.pal).star);
        sArp(g.pal.note + 12, 6, 0.06, 0.08, 1.4);
      }
    }
    if (any) sSweep(0.4);
    if (!g.cleaned && Object.values(g.dust).every((d) => d.done)) { g.cleaned = true; recordResult(g); }
  }

  function lidPose(g, u) {
    const R = LY.R, L = g.lid, e = easeInOut(clamp(u, 0, 1));
    const cy = stoneCY(g);
    const bx = LY.cx - R * 0.98 * e;
    const restX = LY.cx + R * 1.12, restY = LY.contactY - L.h * R * SQ - R * 0.01;
    const lx = lerp(LY.cx + L.ex * R, restX, e);
    const ly = lerp(cy + L.y * R * SQ, restY, e) - Math.sin(Math.PI * e) * R * 0.75;
    const flip = Math.PI * easeInOut(clamp(u * 1.08, 0, 1));
    const rot = Math.sin(Math.PI * e) * 0.35;
    return { bx, lx, ly, flip, rot, e };
  }
  function lidFromSplit(s) { return clamp((s - 0.36) / 1.3, 0, 1); }

  function closeGeode() {
    const g = geo;
    if (g.splitKind === 'V') g.openTgt = 0.5; else g.lidTgt = 0;
    sNote(g.pal.note + 12, 0.05, 0.8);
  }
  function openGeode() {
    const g = geo;
    if (g.splitKind === 'V') { g.openTgt = 2.2; g.openS = Math.max(g.openS, 0.62); } else { g.lidTgt = 1; sLid(); }
    sPop(); sArp(g.pal.note + 12, 5, 0.07, 0.08, 1.4);
    flash = 0.3;
    spawnGlints(LY.cx, stoneCY(g), 10, LY.R * 0.4, palSpr(g.pal).star);
  }

  // which piece is under the finger (reveal)
  function pieceAt(g, px, py) {
    const R = LY.R, cy = stoneCY(g);
    if (g.splitKind === 'V') {
      if (g.openS <= 0.6) return Math.hypot((px - LY.cx) / R, (py - cy) / (R * SQ)) < 1.05 ? 'S' : '';
      const P = splitPose(g, g.openS);
      if (Math.hypot(px - (LY.cx - P.d), py - (cy - P.lift)) < R * 1.05) return 'L';
      if (Math.hypot(px - (LY.cx + P.d), py - (cy - P.lift)) < R * 1.05) return 'R';
      return '';
    }
    if (g.lidU <= 0.01) return Math.hypot((px - LY.cx) / R, (py - cy) / (R * SQ)) < 1.05 ? 'S' : '';
    const P = lidPose(g, g.lidU), L = g.lid, lh = L.h * R * SQ;
    const lcy = P.ly + (Math.cos(P.flip) < 0 ? lh * 0.45 : -lh * 0.45);
    if (Math.abs(px - P.lx) < L.rx * R * 1.05 && Math.abs(py - lcy) < Math.max(lh * 0.75, R * 0.3)) return 'lid';
    if (Math.hypot(px - P.bx, py - cy) < R * 1.05) return 'bot';
    return '';
  }

  // =====================================================================
  //  table knock
  // =====================================================================
  function knock(px, py) {
    const g = geo, R = LY.R;
    sKnock(1);
    spawnRing(px, py, R * 0.55);
    spawnDust(px, py, 2, 0.4);
    knocks.push(T); knocks = knocks.filter((t) => T - t < 1.3);
    const d = Math.hypot((px - LY.cx) / R, (py - LY.contactY) / R * 1.6);
    const prox = clamp(1.8 - d * 0.7, 0, 1);
    if (state === 'tap' || state === 'reveal') {
      if (hop.y <= 0.001) hop.vy = Math.max(hop.vy, 0.6 + 1.0 * prox);
      wob.vs -= 1.2 * prox;
      if (state === 'tap' && knocks.length >= 3 && prox > 0.3) {
        // three quick knocks: the stone jumps and rolls away from the knocking hand
        hop.vy = 2.1; roll.om += (px < stoneCX() ? 1 : -1) * 6.5; knocks = [];
        sNote(g.pal.note + 19, 0.05, 0.6);
      }
    }
    for (const gm of gems) {
      const [X, Y] = gemScreen(gm), dd = Math.hypot(X - px, Y - py) / R;
      if (gm.h <= 0.01 && dd < 2.4) { gm.vh = (1.9 - dd * 0.6) * (0.7 + Math.random() * 0.5); gm.vr = (Math.random() - 0.5) * 10; }
    }
    if (shards) for (const s of shards) {
      const [X, Y] = shardScreen(s), dd = Math.hypot(X - px, Y - py) / R;
      if (s.h <= 0.01 && dd < 2) { s.vh = (1.2 - dd * 0.5) * 0.8; s.vr += (Math.random() - 0.5) * 3; }
    }
  }
  function hopShard(s) {
    s.vh = 2.2; s.vx = -s.x * 1.5; s.vz = -s.z * 1.5; s.vr = (Math.random() - 0.5) * 6;
    sNote(geo.pal.note + 19 + PENTA[(Math.random() * 5) | 0], 0.05, 0.6);
    sKnock(0.4);
  }

  // =====================================================================
  //  mallet
  // =====================================================================
  function updateMallet(dt) {
    const m = mallet;
    if (m.phase === 'charge') {
      if (!press || state !== 'tap') { m.phase = 'fade'; return; }
      m.h = T - press.t0;
      const p = powerOf(m.h), z = zoneOf(p);
      if (z !== m.zone) { if (m.h > 0.12) sZone(z, geo.pal.note); m.zone = z; }
      m.p = p;
      const tgt = 0.45 + 1.15 * sstep(0, 1.7, m.h);
      m.ang += (tgt - m.ang) * Math.min(1, dt * 14);
      m.vis = Math.min(1, m.vis + dt * 8);
    } else if (m.phase === 'swing') {
      m.t += dt;
      const u = Math.min(1, m.t / m.dur);
      m.ang = m.ang0 * (1 - u * u);
      m.vis = Math.min(1, m.vis + dt * 10);
      if (u >= 1) doImpact();
    } else if (m.phase === 'rebound') {
      m.t += dt;
      const b = m.zone === 'weak' ? 1 : 0.35;
      m.ang = b * 0.75 * Math.abs(Math.sin(m.t * 9)) * Math.exp(-m.t * 4);
      if (m.t > 0.45) m.phase = 'fade';
    } else if (m.phase === 'fade') {
      m.vis = Math.max(0, m.vis - dt * 5);
      if (m.vis <= 0) m.phase = 'off';
    }
  }
  function releaseMallet() {
    const m = mallet;
    m.phase = 'swing'; m.t = 0; m.ang0 = Math.max(0.3, m.ang);
    m.dur = m.zone === 'weak' ? 0.05 : 0.075 + 0.035 * Math.min(1, m.h);
  }
  function doImpact() {
    const m = mallet;
    m.phase = 'rebound'; m.t = 0;
    if (state !== 'tap' || !geo.stone) return;
    const [lx, ly] = toLocal(m.x, m.y);
    if (!onStone(lx, ly, 1.15)) { sKnock(0.5); return; }
    hit(lx, ly, m.p, 'user');
  }

  // =====================================================================
  //  rolling
  // =====================================================================
  function rollBy(dx, dtm) {
    const R = LY.R, g = geo;
    const dth = dx / (R * 0.8);
    roll.th += dth;
    g.rollTurns += Math.abs(dth) / TAU;
    roll.x = clamp(roll.x + dx * 0.3, -R * 0.9, R * 0.9);
    roll.om = clamp(lerp(roll.om, dth / dtm, 0.5), -25, 25);
  }
  function updateRoll(dt, g) {
    if (state !== 'tap') return;
    if (!roll.drag) {
      // a lumpy stone always rocks back onto its flat side
      roll.om += (-14 * Math.sin(roll.th) - 1.3 * roll.om) * dt;
      const dth = roll.om * dt;
      roll.th += dth;
      g.rollTurns += Math.abs(dth) / TAU;
      roll.vx += (-roll.x * 9 - roll.vx * 5) * dt; roll.x += roll.vx * dt;
      if (Math.abs(roll.om) < 0.04 && Math.cos(roll.th) > 0.9995) { roll.th = 0; roll.om = 0; }
    } else roll.om *= Math.max(0, 1 - dt * 6);
    roll.th = Math.atan2(Math.sin(roll.th), Math.cos(roll.th));
    const w = Math.abs(roll.om), stg = rollStage(g);
    if (stg !== g.lastStage) {
      if (stg > (g.lastStage || 0)) { sArp(g.pal.note + 12 * Math.min(2, stg), 3, 0.08, 0.05, 1); }
      g.lastStage = stg;
    }
    // the sound of what is loose inside: rumble -> rattle -> tinkle -> shimmering song
    if (stg > 0 && w > 0.8 && Math.random() < dt * w * [0, 1.6, 2.0, 2.4][stg]) sRattle(stg, g.pal.note);
    const seg = Math.floor(roll.th / (Math.PI / 3));
    if (seg !== roll.seg) { roll.seg = seg; if (w > 1.2 && AC) thump(AC.currentTime + 0.003, 110, 60, 0.08, Math.min(0.25, w * 0.03)); }
    // crystals fall out of an open window while it rolls
    if (g.wins && w > 1.2) {
      const avail = Math.round(looseFrac(g) * 24 + 3) - g.poured;
      if (avail > 0) {
        for (const s of g.spots) {
          if (!s.open) continue;
          const [sx, sy] = toScreen(s.x, s.y);
          if (sy - (stoneCY(g) - hop.y * LY.R) > LY.R * 0.2 && Math.random() < dt * w * 1.3) {
            addGem(sx, sy, (Math.random() - 0.5) * 1.4 + roll.om * 0.05, 0.3, 'loose');
            g.poured++;
            sRattle(3, g.pal.note);
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------------
  //  update
  // ---------------------------------------------------------------------
  function update(dt) {
    T += dt; stateT += dt;
    const g = geo;
    wob.va += (-wob.a * 260 - wob.va * 11) * dt; wob.a += wob.va * dt;
    wob.vs += (-wob.s * 420 - wob.vs * 16) * dt; wob.s += wob.vs * dt;
    wob.vx += (-wob.x * 300 - wob.vx * 14) * dt; wob.x += wob.vx * dt;
    wob.a = clamp(wob.a, -0.06, 0.06);
    updateParts(dt);
    updateGems(dt);
    flash = Math.max(0, flash - dt * 2.2);
    flashGold = Math.max(0, flashGold - dt * 1.2);
    updateMallet(dt);
    // hop
    hop.vy -= 9 * dt; hop.y += hop.vy * dt;
    if (hop.y <= 0) {
      if (hop.vy < -0.9 && (state === 'tap' || state === 'reveal')) {
        hop.vy *= -0.28;
        if (AC) thump(AC.currentTime + 0.003, 120, 60, 0.12, 0.25);
        spawnDust(stoneCX(), LY.contactY, 3, 0.7);
      } else hop.vy = 0;
      hop.y = 0;
    }
    if (T - lastWeakT > 0.5) res = Math.max(0, res - dt * 0.45);
    if (res < 0.1) resNote = 0;

    if (state === 'intro') {
      if (g.stone) { setState('tap'); g.appear = 0; }
    } else if (state === 'tap') {
      g.appear = Math.min(1, g.appear + dt / 0.8);
      for (const F of [g.FV, g.FH]) F.shown = Math.min(F.e, F.shown + dt * 1.1);
      g.seamGlow = Math.max(0, g.seamGlow - dt * 0.6);
      for (const w of g.spots) w.flash = Math.max(0, (w.flash || 0) - dt * 1.5);
      updateRoll(dt, g);
      // left alone, the stone cracks by itself (it opens within the first minute)
      const idle = T - Math.max(lastHit, lastInteract);
      if (!g.lantern && !g.splitPending && stateT > AUTO_START && idle > AUTO_EVERY && !press && Math.abs(roll.om) < 0.3) { autoHit(); autoHits++; }
      if (g.splitPending) {
        const F = g.splitPending.kind === 'V' ? g.FV : g.FH;
        if (F.shown >= 0.999 && mallet.phase !== 'swing') {
          const grown = g.cracks.every((c) => T - c.born >= c.dur);
          if (grown || T - lastHit > 1.0) startSplit(g.splitPending.kind, g.splitPending.zone);
        }
      } else {
        // a cracked stone that is rolled around falls apart by itself
        const mE = Math.max(g.FV.e, g.FH.e);
        if (mE >= 0.7 && g.rollAtCrack === undefined) g.rollAtCrack = g.rollTurns;
        if (g.rollAtCrack !== undefined && g.rollTurns - g.rollAtCrack > 1.0) g.rollSplit = true;
        if (g.rollSplit && !roll.drag && Math.abs(roll.om) < 1.2 && Math.cos(roll.th) > 0.99 && Math.abs(roll.x) < LY.R * 0.15) {
          const kind = g.FV.e >= g.FH.e ? 'V' : 'H';
          const F = kind === 'V' ? g.FV : g.FH;
          F.e = 1;
          startSplit(kind, 'roll');
        }
      }
      if (g.lantern) btnShow = T - g.lanternT > 3 ? Math.min(1, btnShow + dt * 1.5) : btnShow;
    } else if (state === 'split') {
      updateSplit(dt, g);
    } else if (state === 'reveal') {
      revealT += dt;
      updateLight(dt, g);
      if (g.splitKind === 'V') {
        if (g.openS !== g.openTgt) {
          const prev = g.openS;
          g.openS = g.openTgt > g.openS ? Math.min(g.openTgt, g.openS + dt * 1.5) : Math.max(g.openTgt, g.openS - dt * 1.7);
          if (prev > 0.6 && g.openS <= 0.6) {
            g.openS = g.openTgt = 0.5;
            sClick(); sCrackle(5, 0.15, 0.5);
            spawnDust(LY.cx, stoneCY(g), 5, 0.8);
          }
          if (prev < 1.78 && g.openS >= 1.78 && AC) thump(AC.currentTime, 120, 60, 0.18, 0.3);
        }
      } else if (g.lidU !== g.lidTgt) {
        const prev = g.lidU;
        g.lidU = g.lidTgt > g.lidU ? Math.min(1, g.lidU + dt / 1.2) : Math.max(0, g.lidU - dt / 1.1);
        if (prev > 0 && g.lidU <= 0) { sClick(); spawnDust(LY.cx, stoneCY(g) + g.lid.y * LY.R * SQ, 4, 0.7); }
        if (prev < 1 && g.lidU >= 1 && AC) { thump(AC.currentTime, 130, 60, 0.16, 0.3); spawnDust(LY.cx + LY.R * 1.12, LY.contactY, 4, 0.8); }
      }
      if (g.dust) for (const k in g.dust) { const d = g.dust[k]; if (d.done) d.gone = Math.min(1, d.gone + dt * 1.6); }
      if (g.quality === 'great' && Math.random() < dt * (revealT < 6 ? 5 : 1.2)) {
        const side = Math.random() < 0.5 ? -1 : 1;
        spawnGlints(LY.cx + side * LY.R * 1.1, stoneCY(g) - LY.R * 0.2, 1, LY.R * 1.6, SPR.gold, true);
      }
      if (g.sang && revealT > 2 && Math.random() < dt * 0.25) sArp(g.pal.note + 12, 4, 0.11, 0.04, 1.4);
      btnShow = revealT > 8 ? Math.min(1, btnShow + dt * 1.5) : 0;
    } else if (state === 'shatter') {
      shatterT += dt;
      updateShards(dt);
      if (shatterT > 1.6 && allGathered()) startMend();
      btnShow = shatterT > 30 ? Math.min(1, btnShow + dt * 1.5) : 0;
    } else if (state === 'mend') {
      mendT += dt;
      for (const gm of gems) if (gm.fly) gm.alpha = 1 - clamp((mendT - 0.2) / 0.8, 0, 1);
      if (mendT >= 1.6) finishMend();
    } else if (state === 'outro') {
      outroT += dt;
      if (outroT > 0.6 && !geo.next) {
        geo.next = true;
        parts.length = 0; gems = []; shards = null; faceXf = {};
        let pi = (Math.random() * (PALS.length - 1)) | 0;
        if (pi >= geo.palIdx) pi++;
        geo = newGeode(nextSeed = (nextSeed * 16807) % 2147483647 || 7, pi);
        runJobs(40);
        setState('intro');
        firstHitDone = false; lastHit = -10; autoHits = 0; btnShow = 0; weakStreak = 0; res = 0; resNote = 0;
        roll.th = roll.om = roll.x = roll.vx = 0; roll.drag = false; hop.y = hop.vy = 0; press = null;
        mallet.phase = 'off'; mallet.vis = 0;
        light = { az: -2.3, el: 0.78, taz: -2.3, tel: 0.78 };
      }
    }
    // continuous voices
    const gg = geo;
    const w = state === 'tap' ? Math.abs(roll.om) : 0, stg = rollStage(gg);
    let hum = Math.min(1, res) * 0.05;
    if (state === 'tap' && stg >= 3) hum = Math.max(hum, clamp(w / 6, 0, 1) * 0.045);
    if (state === 'tap' && gg.lantern) hum = Math.max(hum, 0.022);
    setLoops(state === 'tap' ? clamp(w / 7, 0, 1) * 0.32 : 0, 120 + w * 45 + stg * 40, hum, gg.pal.note);
  }

  function updateLight(dt, g) {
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
  }

  function updateSplit(dt, g) {
    const prev = splitT;
    splitT += dt;
    const s = splitT, q = g.quality, R = LY.R, cy = stoneCY(g);
    if (prev < 0.02 && s >= 0.02) sCrackle(18, 0.35, 0.9);
    if (prev < 0.36 && s >= 0.36) {
      if (g.splitKind === 'V') sSplitQ(q, g.pal.note); else { sLid(); sSplitQ(q, g.pal.note); }
      flash = q === 'great' ? 1 : q === 'meh' ? 0.4 : 0.7;
      if (q === 'great') flashGold = 0.9;
      const pw = q === 'meh' ? 1.9 : 1.5;
      for (let k = 0; k < 6; k++) {
        let x, y;
        if (g.splitKind === 'V') { x = LY.cx; y = cy + (k / 5 - 0.5) * 1.6 * R * SQ; }
        else { x = LY.cx + (k / 5 - 0.5) * 1.6 * R; y = cy + g.lid.y * R * SQ; }
        spawnChips(x, y, q === 'meh' ? 7 : 4, pw, LY.contactY);
        spawnDust(x, y, q === 'meh' ? 6 : 3, pw * 0.9);
      }
      spawnGlints(LY.cx, cy, q === 'great' ? 30 : q === 'meh' ? 6 : 14, R * 0.3, palSpr(g.pal).star);
      if (q === 'great') spawnGlints(LY.cx, cy, 18, R * 0.9, SPR.gold);
    }
    if (g.looseN > 0 && prev < 0.9 && s >= 0.9) {
      // crystals shaken loose by rolling tumble out
      if (g.splitKind === 'V') pourGems(g.looseN, LY.cx, cy + R * 0.2, R * 0.3);
      else pourGems(g.looseN, LY.cx - R * 0.7, cy + g.lid.y * R * SQ, R * 0.5);
      sJingle(g.pal.note, Math.min(14, g.looseN));
    }
    const land = g.splitKind === 'V' ? 1.78 : 1.66;
    if (prev < land && s >= land) {
      if (g.splitKind === 'V') {
        spawnDust(LY.cx - R * 1.12, LY.contactY, 5, 1.1);
        spawnDust(LY.cx + R * 1.12, LY.contactY, 5, 1.1);
      } else {
        spawnDust(LY.cx + R * 1.12, LY.contactY, 6, 1.1);
        spawnDust(LY.cx - R * 0.98, LY.contactY, 3, 0.9);
      }
      if (AC) thump(AC.currentTime, 120, 60, 0.18, 0.35);
    }
    if (prev < 1.95 && s >= 1.95) {
      const n = q === 'great' ? 18 : q === 'meh' ? 4 : 10, sp = palSpr(g.pal).star;
      spawnGlints(LY.cx - R * 1.1, cy, n, R * 1.2, sp);
      spawnGlints(LY.cx + R * 1.1, cy, n, R * 1.2, sp);
    }
    if (s >= 2.2) { setState('reveal'); revealT = 0; recordResult(g); }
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

  function windowPath(w, R, open) {
    const p = new Path2D(), n = w.shape.length;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, rr = w.r * w.shape[i] * open;
      const X = (w.x + Math.cos(a) * rr) * R, Y = (w.y + Math.sin(a) * rr) * R * SQ;
      if (i) p.lineTo(X, Y); else p.moveTo(X, Y);
    }
    p.closePath();
    return p;
  }
  // holes knocked into the shell: we look into the crystal cave through them
  function drawWindows(g, k) {
    const R = LY.R, pal = g.pal, C = g.crys;
    const lw = C ? layerWeights(g, -2.3, 0.78) : [];
    const sp = palSpr(pal);
    for (const w of g.spots) {
      if (!w.open) continue;
      const op = easeOut(clamp((T - w.t) / 0.25, 0, 1));
      const p = windowPath(w, R, op);
      ctx.save();
      ctx.clip(p);
      ctx.fillStyle = rgbs(pal.bg[1]); ctx.fill(p);
      if (C) {
        ctx.save();
        ctx.translate(-w.x * R * 0.22, -w.y * R * SQ * 0.22); // parallax: the far wall of the cave
        const b = C.box;
        let acc = 0;
        for (const [idx, wt] of lw) { acc += wt; ctx.globalAlpha = wt / acc; ctx.drawImage(g.layers[idx], (b.x0 - C.c) * k, (b.y0 - C.c) * k, b.w * k, b.h * k); }
        ctx.globalAlpha = 1;
        ctx.restore();
      }
      const X = w.x * R, Y = w.y * R * SQ, rr = w.r * R * 1.15;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clamp((g.lantern ? 0.5 : 0.22) + 0.4 * w.flash + 0.06 * Math.sin(T * 2 + w.x * 9), 0, 1);
      ctx.drawImage(sp.glow, X - rr * 1.6, Y - rr * 1.6, rr * 3.2, rr * 3.2);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      // thickness of the shell around the hole
      const ig = ctx.createRadialGradient(X, Y, rr * 0.45, X, Y, rr);
      ig.addColorStop(0, 'rgba(12,9,8,0)'); ig.addColorStop(0.75, 'rgba(12,9,8,0.45)'); ig.addColorStop(1, 'rgba(12,9,8,0.85)');
      ctx.fillStyle = ig; ctx.fill(p);
      ctx.restore();
      ctx.lineJoin = 'round';
      ctx.strokeStyle = rgbs(pal.p2.map((v) => enc(v)), 0.7); ctx.lineWidth = Math.max(1, R * 0.016); ctx.stroke(p);
      ctx.strokeStyle = 'rgba(30,24,20,0.7)'; ctx.lineWidth = Math.max(1, R * 0.006); ctx.stroke(p);
    }
  }
  function drawWindowLights(g) {
    if (!g.wins) return;
    const R = LY.R, sp = palSpr(g.pal);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const w of g.spots) {
      if (!w.open) continue;
      const X = w.x * R, Y = w.y * R * SQ;
      const a = (g.lantern ? 0.42 : 0.14) * (0.85 + 0.15 * Math.sin(T * 1.7 + w.x * 5)) + 0.3 * w.flash;
      const s = R * (g.lantern ? 0.85 : 0.45);
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.drawImage(sp.glow, X - s, Y - s, s * 2, s * 2);
      if (g.lantern) {
        // light beams
        ctx.save();
        ctx.translate(X, Y); ctx.rotate(Math.atan2(Y, X) + 0.08 * Math.sin(T * 0.7 + w.y * 4));
        ctx.globalAlpha = 0.2 + 0.05 * Math.sin(T * 1.3 + w.x * 7);
        ctx.drawImage(sp.glow, 0, -R * 0.32, R * 2.8, R * 0.64);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function drawStoneSprite(g, k) {
    const st = g.stone;
    let a = roll.th % TAU; if (a < 0) a += TAU;
    const d0 = Math.min(a, TAU - a);
    const wO = 1 - sstep(0.04, 0.25, d0);
    const RS = g.rollSpr, ga = ctx.globalAlpha;
    const X = -st.c * k, S = st.S * k;
    if (wO < 0.999 && RS) {
      const f = a / (TAU / NROLL), i0 = Math.floor(f) % NROLL, i1 = (i0 + 1) % NROLL, t = f - Math.floor(f);
      const A = RS[i0], B = RS[i1];
      if (A || B) {
        if (A && B) {
          ctx.drawImage(A, X, X, S, S);
          if (t > 0.01) { ctx.globalAlpha = ga * t; ctx.drawImage(B, X, X, S, S); }
        } else ctx.drawImage(A || B, X, X, S, S);
        if (wO > 0.01) { ctx.globalAlpha = ga * wO; ctx.drawImage(st.cvs, X, X, S, S); }
        ctx.globalAlpha = ga;
        return;
      }
    }
    ctx.drawImage(st.cvs, X, X, S, S);
  }

  function drawStone(g) {
    const R = LY.R, st = g.stone, k = R / st.Rp;
    const cy = stoneCY(g), cx = stoneCX();
    const ap = easeOut(g.appear);
    const hp = hop.y * R, sh = 1 / (1 + hop.y * 3);
    drawShadow(cx + R * 0.32, LY.contactY - R * 0.1, R * 2.6, R * 0.62, 0.42 * ap * sh);
    drawShadow(cx + R * 0.05, LY.contactY - R * 0.015, R * 1.5 * (0.7 + 0.3 * sh), R * 0.22, 0.75 * ap * sh);
    const sp = palSpr(g.pal);
    if (g.lantern || res > 0.05) {
      const a = g.lantern ? 0.32 + 0.05 * Math.sin(T * 1.3) : Math.min(1, res) * 0.25;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a;
      ctx.drawImage(sp.glow, cx - R * 2, LY.contactY - R * 0.5, R * 4, R);
      ctx.restore();
    }
    let jx = 0, jy = 0;
    if (state === 'split') { const s = Math.min(1, splitT / 0.36); jx = (Math.random() - 0.5) * 3 * s; jy = (Math.random() - 0.5) * 1.5 * s; }
    if (res > 0.3) { jx += (Math.random() - 0.5) * 1.6 * res; }
    ctx.save();
    const bottom = R * SQ * g.eBot;
    ctx.translate(cx + jx, cy + bottom + jy - hp);
    ctx.rotate(wob.a);
    ctx.scale(1 + wob.s * 0.01, 1 - wob.s * 0.012);
    ctx.translate(0, -bottom);
    ctx.rotate(roll.th);
    ctx.globalAlpha = ap;
    drawStoneSprite(g, k);
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.clip(g.outline);
    drawImpacts(ctx, g, ap);
    let glow = 0.55;
    if (state === 'split') glow = 0.5 + 1.5 * Math.min(1, splitT / 0.36);
    glow = Math.max(glow, Math.min(1.3, res * 1.3));
    glow *= 0.85 + 0.15 * Math.sin(T * 9);
    drawCracks(ctx, g, T, R, R / 250, glow);
    drawSeams(ctx, g, R, g.seamGlow);
    if (g.wins) drawWindows(g, k);
    if (res > 0.02) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, res) * 0.42 * (0.8 + 0.2 * Math.sin(T * 12));
      ctx.drawImage(sp.glow, -R * 1.25, -R * 1.25 * SQ, R * 2.5, R * 2.5 * SQ);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    }
    ctx.restore();
    drawWindowLights(g);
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
      const lm = mirror ? [-l3[0], l3[1], l3[2]] : l3, R = LY.R;
      if (!g.hc && SKIP.indexOf('grad') < 0) {
        const fl = 1 - lm[2] * 0.7;
        const gr = ctx.createLinearGradient(lm[0] * R, lm[1] * R * SQ, -lm[0] * R, -lm[1] * R * SQ);
        gr.addColorStop(0, 'rgba(255,236,214,' + (0.06 * fl * alpha).toFixed(3) + ')');
        gr.addColorStop(0.5, 'rgba(0,0,0,0)');
        gr.addColorStop(1, 'rgba(0,0,0,' + (0.34 * fl * alpha).toFixed(3) + ')');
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
    const n = sparkBuf.length / 2;
    const idx = [];
    for (let i = 0; i < n; i++) idx.push(i);
    idx.sort((a, b) => sparkBuf[b * 2 + 1] - sparkBuf[a * 2 + 1]);
    const lim = Math.min(n, 36);
    ctx.globalCompositeOperation = 'lighter';
    const base = LY.R * 0.11, star = palSpr(g.pal).star;
    for (let j = 0; j < lim; j++) {
      const i = sparkBuf[idx[j] * 2], v = sparkBuf[idx[j] * 2 + 1];
      const tw = 0.7 + 0.3 * Math.sin(T * 7 + F.ph[i] * 5);
      const s = base * (0.35 + 0.9 * Math.min(1, v)) * tw * (0.6 + F.w[i] * 8);
      ctx.globalAlpha = clamp(v * 1.4 * amt, 0, 1);
      ctx.drawImage(star, (F.x[i] - c) * k - s, (F.y[i] - c) * k - s, s * 2, s * 2);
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
    x.save();
    x.clip(g.outline);
    x.beginPath();
    const op = g.outlinePts, N = op.length;
    const startI = Math.round(N * 0.25), endI = Math.round(N * 0.75);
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
      const key = side < 0 ? 'L' : 'R';
      drawDust(g, key, k);
      faceXf[key] = ctx.getTransform();
      if (g.mended && sinT > 0.5) {
        // a mended stone keeps a thin golden rim on its broken face
        ctx.strokeStyle = 'rgba(214,170,70,' + (0.75 * sstep(0.5, 0.9, sinT)).toFixed(3) + ')';
        ctx.lineWidth = R * 0.016; ctx.stroke(g.outline);
      }
      const dark = (1 - sinT) * 0.85;
      if (dark > 0.01) { ctx.fillStyle = 'rgba(6,4,8,' + dark.toFixed(3) + ')'; ctx.fill(g.outline); }
      ctx.restore();
    }
    ctx.restore();
  }

  function splitPose(g, s) {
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

  function drawHalves(g, pose, sparkle, useCache, restF) {
    const R = LY.R, cy = stoneCY(g) - hop.y * R;
    const { theta, d, lift, tilt } = pose;
    // a clumsy split leaves the halves leaning and a little apart
    const meh = g.quality === 'meh' ? (restF || 0) : 0;
    const sw = R * (1.7 + 0.5 * Math.sin(theta)), sa = 0.55 - 0.15 * (lift / (R * 0.14));
    for (const side of [-1, 1]) {
      const x0 = LY.cx + side * (d + (side > 0 ? meh * R * 0.06 : 0));
      drawShadow(x0 + R * 0.28, LY.contactY - R * 0.08, sw * 1.2, R * 0.55, 0.36);
      drawShadow(x0 + R * 0.05, LY.contactY - R * 0.015, sw * 0.8, R * 0.2, clamp(sa, 0.2, 0.7));
    }
    if (theta < 0.7 && d > 0.5) {
      const a = (1 - theta / 0.7);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.3 * a;
      ctx.drawImage(palSpr(g.pal).glow, LY.cx - R * 0.35, cy - R * 0.9, R * 0.7, R * 1.8);
      ctx.restore();
    }
    drawHalf(g, -1, LY.cx - d, cy - lift, theta, -tilt - meh * 0.03, useCache, sparkle);
    drawHalf(g, 1, LY.cx + d + meh * R * 0.06, cy - lift, theta, tilt + meh * 0.075, useCache, sparkle);
  }

  // a broken face seen from above (lid split): squashed into an ellipse
  function drawCutFace(g, x, y, rxU, tr, sparkle, key, alpha) {
    const R = LY.R, k = R / g.stone.Rp, fc = g.face;
    if (!fc) return;
    ctx.save();
    ctx.translate(x, y); ctx.scale(rxU, rxU * tr / SQ);
    ctx.globalAlpha = alpha;
    ctx.drawImage(fc.cvs, -fc.c * k, -fc.c * k, fc.S * k, fc.S * k);
    ctx.globalAlpha = 1;
    const l3 = lightVec(light.az, light.el);
    drawFaceContent(g, false, l3, light.az, light.el, k, alpha, sparkle * alpha);
    drawDust(g, key, k);
    faceXf[key] = ctx.getTransform();
    if (g.mended) { ctx.strokeStyle = 'rgba(214,170,70,' + (0.75 * alpha).toFixed(3) + ')'; ctx.lineWidth = R * 0.02; ctx.stroke(g.outline); }
    ctx.restore();
  }
  function drawLidScene(g, u, sparkle, settle) {
    const R = LY.R, st = g.stone, k = R / st.Rp, L = g.lid;
    const P = lidPose(g, u);
    const cy = stoneCY(g) - hop.y * R;
    const lh = L.h * R * SQ;
    // shadows
    drawShadow(P.bx + R * 0.3, LY.contactY - R * 0.08, R * 2.4, R * 0.55, 0.38);
    drawShadow(P.bx + R * 0.05, LY.contactY - R * 0.015, R * 1.4, R * 0.2, 0.6);
    const air = clamp((LY.contactY - lh - P.ly) / (R * 0.8), 0, 1);
    if (u > 0.05) drawShadow(P.lx + R * 0.2, LY.contactY - R * 0.04, L.rx * R * 2.1 * (1 - 0.4 * air), R * 0.35, 0.34 * sstep(0.05, 0.5, u) * (1 - 0.5 * air));
    // glow from the open bowl
    if (u > 0.3) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.18 * sstep(0.3, 1, u) * (0.85 + 0.15 * Math.sin(T * 0.9));
      ctx.drawImage(palSpr(g.pal).glow, P.bx - R * 1.2, cy + L.y * R * SQ - R * 0.9, R * 2.4, R * 1.4);
      ctx.restore();
    }
    // bottom piece
    const tilt = settle ? 0.02 * Math.sin(settle * 14) * Math.exp(-settle * 4) : 0;
    const bottom = R * SQ * g.eBot;
    ctx.save();
    ctx.translate(P.bx, cy + bottom); ctx.rotate(tilt); ctx.translate(0, -bottom);
    ctx.save(); ctx.clip(g.lidPaths.below); ctx.drawImage(g.ext, -st.c * k, -st.c * k, st.S * k, st.S * k); ctx.restore();
    if (u > 0.01) drawCutFace(g, L.ex * R, L.y * R * SQ, L.rx, 0.3, sparkle, 'hb', Math.min(1, u * 5));
    ctx.restore();
    // the lid
    ctx.save();
    ctx.translate(P.lx, P.ly - hop.y * R * (u > 0.99 ? 1 : 0)); ctx.rotate(P.rot);
    const cf = Math.cos(P.flip);
    ctx.save();
    ctx.scale(1, cf); ctx.translate(-L.ex * R, -L.y * R * SQ);
    ctx.clip(g.lidPaths.above);
    ctx.drawImage(g.ext, -st.c * k, -st.c * k, st.S * k, st.S * k);
    if (cf < 0) { ctx.fillStyle = 'rgba(0,0,0,' + (0.38 * -cf).toFixed(3) + ')'; ctx.fill(g.outline); }
    ctx.restore();
    if (cf < 0.15) {
      const vis = sstep(0.15, -0.5, cf);
      drawCutFace(g, 0, 0, L.rx, 0.3 * clamp(-cf * 1.1, 0.05, 1), sparkle, 'hl', vis);
    }
    ctx.restore();
  }

  function drawRevealGlow(g, amt, xs) {
    const R = LY.R;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 0.85 + 0.15 * Math.sin(T * 0.9);
    ctx.globalAlpha = 0.26 * amt * pulse;
    const gl = palSpr(g.pal).glow;
    for (const x0 of xs) ctx.drawImage(gl, x0 - R * 1.4, LY.contactY - R * 0.4, R * 2.8, R * 0.8);
    ctx.restore();
  }

  // ---- shatter / mend drawing ----
  function drawShardAt(s, X, Y, rot, flat) {
    const sc = LY.R / s.Rc;
    ctx.save();
    ctx.translate(X, Y); ctx.rotate(rot); ctx.scale(sc, sc * (1 - 0.42 * flat));
    ctx.drawImage(s.cvs, -s.ax, -s.ay, s.cw, s.ch);
    ctx.restore();
  }
  function drawShatter() {
    const R = LY.R;
    // where the pieces should go: a soft ring on the table
    const a = sstep(1.2, 2.2, shatterT) * (0.22 + 0.1 * Math.sin(T * 3));
    if (a > 0.01) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,236,200,' + a.toFixed(3) + ')'; ctx.lineWidth = R * 0.018;
      ctx.setLineDash([R * 0.07, R * 0.05]); ctx.lineDashOffset = -T * R * 0.05;
      ctx.beginPath(); ctx.ellipse(LY.cx, LY.contactY, R * 0.8, R * 0.8 / 1.6, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    const list = shards.slice().sort((p, q) => p.z - q.z);
    for (const s of list) {
      const sh = 1 / (1 + s.h * 2.5);
      drawShadow(LY.cx + s.x * R + R * 0.05, LY.contactY + s.z * R, s.rad * R * 2.4 * sh, s.rad * R * 0.7 * sh, 0.45 * sh);
    }
    for (const s of list) { const [X, Y] = shardScreen(s); drawShardAt(s, X, Y, s.rot, s.flat); }
  }
  function drawMend() {
    const g = geo, R = LY.R, cy = stoneCY(g);
    shards.forEach((s, i) => {
      const u = easeInOut(clamp((mendT - i * 0.05) / 0.95, 0, 1));
      const hx = LY.cx + s.hx * R, hy = cy + s.hy * R * SQ;
      const X = lerp(s.m0[0], hx, u), Y = lerp(s.m0[1], hy, u) - Math.sin(Math.PI * u) * R * 0.45;
      let r0 = s.m0[2] % TAU; if (r0 > Math.PI) r0 -= TAU; if (r0 < -Math.PI) r0 += TAU;
      drawShardAt(s, X, Y, lerp(r0, 0, u), lerp(s.m0[3], 0, u));
    });
    for (const gm of gems) {
      if (!gm.fly) continue;
      const u = easeInOut(clamp(mendT / 0.9, 0, 1));
      gm.x = (lerp(gm.fly[0], LY.cx, u) - LY.cx) / R;
      gm.h = gm.z - (lerp(gm.fly[1], cy, u) - LY.contactY) / R;
    }
    if (mendT > 1.0) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = sstep(1.0, 1.6, mendT) * 0.5;
      const s = R * 1.5; ctx.drawImage(SPR.goldGlow, LY.cx - s, cy - s, s * 2, s * 2); ctx.restore();
    }
  }

  // ---- mallet, hints, shelf, button ----
  function rrect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  function drawMallet() {
    const m = mallet;
    if (m.vis <= 0.01) return;
    const R = LY.R, s = m.side;
    const L = R * 0.8, HH = R * 0.17, HW = R * 0.11, hw = R * 0.027;
    let ang = m.ang;
    if (m.phase === 'charge' && m.zone === 'over') ang += Math.sin(T * 55) * 0.035;
    ctx.save();
    ctx.globalAlpha = m.vis;
    ctx.translate(m.x + s * L, m.y - HH);
    ctx.rotate(s * ang);
    ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = R * 0.05; ctx.shadowOffsetY = R * 0.02;
    const hg = ctx.createLinearGradient(0, -hw, 0, hw);
    hg.addColorStop(0, 'rgb(190,140,88)'); hg.addColorStop(0.5, 'rgb(152,104,60)'); hg.addColorStop(1, 'rgb(104,68,38)');
    ctx.fillStyle = hg;
    if (s > 0) rrect(-L, -hw, L + R * 0.14, hw * 2, hw); else rrect(-R * 0.14, -hw, L + R * 0.14, hw * 2, hw);
    ctx.fill();
    ctx.translate(-s * L, 0);
    const gg = ctx.createLinearGradient(-HW, 0, HW, 0);
    gg.addColorStop(0, 'rgb(150,104,62)'); gg.addColorStop(0.35, 'rgb(222,178,118)'); gg.addColorStop(0.6, 'rgb(206,160,102)'); gg.addColorStop(1, 'rgb(128,86,48)');
    ctx.fillStyle = gg;
    rrect(-HW, -HH, HW * 2, HH * 2, HW * 0.45); ctx.fill();
    ctx.shadowColor = 'rgba(0,0,0,0)';
    ctx.fillStyle = 'rgba(96,60,30,0.45)';
    ctx.fillRect(-HW, -HH * 0.72, HW * 2, HH * 0.13); ctx.fillRect(-HW, HH * 0.59, HW * 2, HH * 0.13);
    ctx.fillStyle = 'rgba(255,240,210,0.25)';
    ctx.fillRect(-HW * 0.55, -HH * 0.9, HW * 0.25, HH * 1.8);
    ctx.restore();
  }
  function drawChargeRing() {
    if (mallet.phase !== 'charge' || !press) return;
    const R = LY.R, h = mallet.h, z = mallet.zone;
    const rr = R * (0.05 + 0.11 * sstep(0, 1.7, h));
    const col = z === 'weak' ? '255,255,255' : z === 'mid' ? '255,240,200' : z === 'good' ? '255,206,80' : z === 'strong' ? '255,160,80' : '255,120,150';
    let a = 0.75; if (z === 'over') a = 0.45 + 0.35 * Math.sin(T * 20);
    ctx.save();
    ctx.strokeStyle = 'rgba(' + col + ',' + a.toFixed(3) + ')'; ctx.lineWidth = R * 0.02;
    ctx.beginPath(); ctx.arc(mallet.x, mallet.y, rr, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(' + col + ',' + (a * 0.16).toFixed(3) + ')'; ctx.fill();
    if (z === 'good') {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const an = T * 3 + i * TAU / 3, q = R * 0.07;
        ctx.globalAlpha = 0.8;
        ctx.drawImage(SPR.gold, mallet.x + Math.cos(an) * rr - q, mallet.y + Math.sin(an) * rr - q, q * 2, q * 2);
      }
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
    ctx.moveTo(-9, 6); ctx.lineTo(-9, 40);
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
  // "press and hold until the ring turns gold"
  function drawHintHold(x, y, a) {
    const R = LY.R, cyc = (T % 2.4) / 2.4;
    let pr = 0, ring = 0;
    if (cyc < 0.12) pr = cyc / 0.12 * 0.5;
    else if (cyc < 0.7) { pr = 0.5; ring = (cyc - 0.12) / 0.58; }
    else if (cyc < 0.78) pr = 0.5 * (1 - (cyc - 0.7) / 0.08);
    if (ring > 0) {
      const col = ring < 0.6 ? '255,255,255' : '255,206,80';
      ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = 'rgba(' + col + ',0.85)'; ctx.lineWidth = R * 0.018;
      ctx.beginPath(); ctx.arc(x, y, R * (0.05 + 0.1 * ring), 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (cyc >= 0.78 && cyc < 0.98) {
      const u = (cyc - 0.78) / 0.2;
      ctx.save(); ctx.globalAlpha = a * (1 - u); ctx.strokeStyle = 'rgba(255,206,80,0.9)'; ctx.lineWidth = R * 0.012;
      ctx.beginPath(); ctx.arc(x, y, R * (0.15 + 0.2 * u), 0, TAU); ctx.stroke(); ctx.restore();
    }
    drawHand(x, y, a, pr);
  }
  function drawHintMove(x0, y0, x1, y1, a, period, back) {
    const cyc = (T % period) / period;
    let u = clamp(cyc / 0.8, 0, 1);
    if (back) u = 0.5 - 0.5 * Math.cos(u * TAU * 1.5);
    else u = easeInOut(u);
    drawHand(lerp(x0, x1, u), lerp(y0, y1, u), a * Math.sin(Math.PI * clamp(cyc / 0.9, 0, 1)), 0.4);
  }

  function shelfLayout() {
    const r = Math.max(11, Math.min(W, H) * 0.023);
    const sp = r * 2.9;
    const x0 = W / 2 - (SHELF_MAX - 1) * sp / 2;
    const y = Math.max(r * 2.6, LY.tableY * 0.2);
    return { r, sp, x0, y };
  }
  function drawIcon(e, x, y, r, sc) {
    const pal = PALS[e.c] || PALS[0], gc = pal.gem;
    const col = rgbs(gc), colL = rgbs([Math.min(255, gc[0] + 70), Math.min(255, gc[1] + 70), Math.min(255, gc[2] + 70)]);
    const stone = 'rgb(116,112,106)', stoneD = 'rgb(76,72,68)', gold = 'rgb(214,170,70)';
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
    const disc = (cx, cy, rx, ry, f) => { ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU); ctx.fillStyle = f; ctx.fill(); };
    if (e.k === 'V') {
      for (const s of [-1, 1]) {
        const cx = s * r * 0.58, cy = -r * 0.66;
        disc(cx + s * r * 0.08, cy, r * 0.5, r * 0.62, stoneD);
        disc(cx, cy, r * 0.46, r * 0.6, stone);
        disc(cx, cy, r * 0.32, r * 0.44, col);
        disc(cx - r * 0.08, cy - r * 0.12, r * 0.08, r * 0.1, colL);
        if (e.gold) { ctx.strokeStyle = gold; ctx.lineWidth = r * 0.09; ctx.beginPath(); ctx.ellipse(cx, cy, r * 0.39, r * 0.52, 0, 0, TAU); ctx.stroke(); }
        if (e.q === 'meh' && !e.clean) disc(cx + r * 0.05, cy + r * 0.05, r * 0.22, r * 0.26, 'rgba(160,148,130,0.6)');
      }
    } else if (e.k === 'H') {
      ctx.beginPath(); ctx.moveTo(-r * 0.85, -r * 0.75); ctx.quadraticCurveTo(-r * 0.85, 0, 0, 0); ctx.quadraticCurveTo(r * 0.85, 0, r * 0.85, -r * 0.75); ctx.closePath();
      ctx.fillStyle = stone; ctx.fill();
      disc(0, -r * 0.75, r * 0.85, r * 0.26, stoneD);
      disc(0, -r * 0.75, r * 0.66, r * 0.19, col);
      disc(-r * 0.2, -r * 0.8, r * 0.12, r * 0.05, colL);
      if (e.gold) { ctx.strokeStyle = gold; ctx.lineWidth = r * 0.08; ctx.beginPath(); ctx.ellipse(0, -r * 0.75, r * 0.74, r * 0.22, 0, 0, TAU); ctx.stroke(); }
      if (e.q === 'meh' && !e.clean) disc(r * 0.1, -r * 0.74, r * 0.4, r * 0.12, 'rgba(160,148,130,0.6)');
    } else if (e.k === 'L') {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.6;
      ctx.drawImage(palSpr(pal).glow, -r * 1.6, -r * 2.3, r * 3.2, r * 3.2); ctx.restore();
      disc(0, -r * 0.72, r * 0.78, r * 0.72, stone);
      for (let i = 0; i < 3; i++) { const a = -2.2 + i * 1.1; disc(Math.cos(a) * r * 0.4, -r * 0.72 + Math.sin(a) * r * 0.34 + r * 0.12, r * 0.15, r * 0.14, colL); }
      if (e.gold) { ctx.strokeStyle = gold; ctx.lineWidth = r * 0.07; ctx.beginPath(); ctx.moveTo(-r * 0.5, -r * 1.2); ctx.lineTo(-r * 0.1, -r * 0.8); ctx.lineTo(r * 0.3, -r * 1.0); ctx.stroke(); }
    } else {
      // a pile of pieces
      ctx.fillStyle = stone;
      ctx.beginPath(); ctx.moveTo(-r * 0.9, 0); ctx.lineTo(-r * 0.5, -r * 0.6); ctx.lineTo(-r * 0.1, 0); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-r * 0.2, 0); ctx.lineTo(r * 0.2, -r * 0.75); ctx.lineTo(r * 0.6, 0); ctx.fill();
      ctx.fillStyle = stoneD; ctx.beginPath(); ctx.moveTo(r * 0.45, 0); ctx.lineTo(r * 0.75, -r * 0.4); ctx.lineTo(r * 0.95, 0); ctx.fill();
      disc(-r * 0.05, -r * 0.18, r * 0.1, r * 0.16, col);
    }
    if (e.loose) { disc(r * 0.95, -r * 0.12, r * 0.12, r * 0.16, col); disc(r * 1.15, -r * 0.1, r * 0.09, r * 0.12, colL); }
    if (e.sang) {
      ctx.fillStyle = colL; ctx.strokeStyle = colL; ctx.lineWidth = r * 0.08;
      disc(-r * 1.0, -r * 1.05, r * 0.15, r * 0.11, colL);
      ctx.beginPath(); ctx.moveTo(-r * 0.87, -r * 1.05); ctx.lineTo(-r * 0.87, -r * 1.55); ctx.lineTo(-r * 0.68, -r * 1.42); ctx.stroke();
    }
    if (e.q === 'great') {
      ctx.globalCompositeOperation = 'lighter';
      const q = r * 0.75; ctx.drawImage(SPR.gold, r * 0.55 - q, -r * 1.45 - q, q * 2, q * 2);
    }
    ctx.restore();
  }
  function drawShelf() {
    const L = shelfLayout(), r = L.r;
    const x0 = L.x0 - L.sp * 0.62, w = (SHELF_MAX - 1) * L.sp + L.sp * 1.24;
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(x0 + r * 0.2, L.y + r * 0.3, w, r * 0.5);
    ctx.fillStyle = 'rgba(70,46,26,0.75)'; ctx.fillRect(x0, L.y, w, r * 0.32);
    ctx.fillStyle = 'rgba(160,118,74,0.35)'; ctx.fillRect(x0, L.y, w, r * 0.07);
    shelf.forEach((e, i) => {
      let sc = 1;
      if (e.id === shelfPop.id) { const u = (T - shelfPop.t) / 0.6; if (u < 1) sc = 1 + 0.5 * Math.sin(Math.PI * clamp(u, 0, 1)); }
      if (e.tapT && T - e.tapT < 0.5) sc *= 1 + 0.25 * Math.sin(Math.PI * (T - e.tapT) / 0.5);
      drawIcon(e, L.x0 + i * L.sp, L.y, r, sc);
    });
  }
  function shelfTap(px, py) {
    const L = shelfLayout();
    if (py > L.y + L.r * 0.6 || py < L.y - L.r * 2.4) return false;
    for (let i = 0; i < shelf.length; i++) {
      const x = L.x0 + i * L.sp;
      if (Math.abs(px - x) < L.sp * 0.5) {
        const e = shelf[i], pal = PALS[e.c] || PALS[0];
        e.tapT = T;
        sArp(pal.note + 12, e.sang ? 6 : 3, 0.07, 0.06, 1.2);
        spawnGlints(x, L.y - L.r * 0.8, 4, L.r * 1.5, palSpr(pal).star);
        return true;
      }
    }
    return false;
  }

  function btnGeom() { const r = Math.max(26, Math.min(W, H) * 0.045); return { x: W - r * 1.7, y: H - r * 1.7, r }; }
  function drawButton(a) {
    if (a <= 0) return;
    const { x, y, r } = btnGeom();
    ctx.save();
    ctx.globalAlpha = a * 0.85;
    ctx.fillStyle = 'rgba(20,16,26,0.55)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(235,225,255,0.85)';
    ctx.lineWidth = r * 0.13; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x, y, r * 0.5, -Math.PI * 0.35, Math.PI * 1.35); ctx.stroke();
    const ang = -Math.PI * 0.35, hx = x + Math.cos(ang) * r * 0.5, hy = y + Math.sin(ang) * r * 0.5;
    ctx.fillStyle = 'rgba(235,225,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(hx + r * 0.22, hy - r * 0.02); ctx.lineTo(hx - r * 0.12, hy - r * 0.24); ctx.lineTo(hx - r * 0.06, hy + r * 0.2);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function buttonHit(px, py) {
    if (btnShow < 0.5 || !(state === 'reveal' || state === 'shatter' || (state === 'tap' && geo.lantern))) return false;
    const { x, y, r } = btnGeom();
    return Math.hypot(px - x, py - y) < r * 1.5;
  }

  let outroFrom = 'reveal';
  function draw() {
    const g = geo;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const vs = state === 'outro' ? outroFrom : state;
    let zoom = 1;
    if (vs === 'reveal') {
      const zmax = clamp(0.97 * W / (4.3 * LY.R) - 1, 0, 0.05);
      zoom = 1 + zmax * easeInOut(Math.min(1, revealT / 18));
    }
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = SMQ;
    if (BG) ctx.drawImage(BG, 0, 0);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawShelf();
    const zx = LY.cx, zy = g ? stoneCY(g) : H / 2;
    zoomS = zoom; zoomX = zx; zoomY = zy;
    ctx.setTransform(DPR * zoom, 0, 0, DPR * zoom, DPR * (zx - zx * zoom), DPR * (zy - zy * zoom));
    if (!g) return;
    if ((vs === 'tap' || vs === 'intro') && g.stone) drawStone(g);
    if (vs === 'split') {
      if (splitT < 0.36) drawStone(g);
      else if (g.splitKind === 'V') drawHalves(g, splitPose(g, splitT), sstep(1.4, 2.0, splitT), false, sstep(1.6, 2.2, splitT));
      else drawLidScene(g, lidFromSplit(splitT), sstep(1.2, 1.9, splitT), splitT > 1.66 ? splitT - 1.66 : 0);
    }
    if (vs === 'reveal') {
      const amt = sstep(0, 1.5, revealT);
      if (g.splitKind === 'V') {
        if (g.openS <= 0.6) drawStone(g);
        else {
          const P = splitPose(g, g.openS);
          if (SKIP.indexOf('glow') < 0 && g.openS > 1.6) drawRevealGlow(g, amt * sstep(1.6, 2.2, g.openS), [LY.cx - P.d, LY.cx + P.d]);
          drawHalves(g, P, (g.quality === 'meh' ? 0.75 : 1) * (g.sang ? 1.2 : 1), g.openS >= 2.2, sstep(1.6, 2.2, g.openS));
        }
      } else {
        if (SKIP.indexOf('glow') < 0 && g.lidU > 0.5) drawRevealGlow(g, amt * sstep(0.5, 1, g.lidU), [LY.cx - LY.R * 0.98, LY.cx + LY.R * 1.12]);
        if (g.lidU <= 0) drawStone(g); else drawLidScene(g, g.lidU, (g.quality === 'meh' ? 0.75 : 1) * (g.sang ? 1.2 : 1), 0);
      }
    }
    if (vs === 'shatter' && shards) drawShatter();
    if (vs === 'mend' && shards) drawMend();
    drawGems();
    drawParts(ctx);
    if (vs === 'reveal' && pointer.down) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.18;
      const [ux, uy] = unzoom(pointer.x, pointer.y), s = LY.R * 0.7;
      ctx.drawImage(SPR.warm, ux - s, uy - s, s * 2, s * 2);
      ctx.restore();
    }
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (flash > 0) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = flash * 0.5;
      const s = LY.R * 2.4;
      ctx.drawImage(palSpr(g.pal).glow, LY.cx - s, stoneCY(g) - s, s * 2, s * 2);
      ctx.restore();
    }
    if (flashGold > 0) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = flashGold * 0.45;
      const s = LY.R * 2.2;
      ctx.drawImage(SPR.goldGlow, LY.cx - s, stoneCY(g) - s, s * 2, s * 2);
      ctx.restore();
    }
    if (vs === 'tap') { drawChargeRing(); drawMallet(); }
    else if (mallet.vis > 0.01) drawMallet();
    // hints (no text)
    const R = LY.R;
    if (state === 'tap' && !g.lantern) {
      const idle = T - Math.max(lastHit, lastInteract);
      const want = !press && ((!firstHitDone && stateT > 1.4) || (weakStreak >= 3 && idle > 0.5) || (firstHitDone && idle > 5));
      g.hint = clamp((g.hint || 0) + (want ? 0.03 : -0.08), 0, 1);
      if (g.hint > 0) drawHintHold(stoneCX() + R * 0.32, stoneCY(g) + R * 0.12, g.hint * 0.9);
    } else if (state === 'shatter' && shards) {
      const want = shatterT > 2.5 && T - lastInteract > 2.5;
      g.hint = clamp((g.hint || 0) + (want ? 0.03 : -0.08), 0, 1);
      if (g.hint > 0) {
        let far = null, fd = 0.8;
        for (const s of shards) { const d = gatherD(s); if (d > fd) { fd = d; far = s; } }
        if (far) { const [X, Y] = shardScreen(far); drawHintMove(X, Y + R * 0.1, lerp(X, LY.cx, 0.75), lerp(Y, LY.contactY, 0.75) + R * 0.1, g.hint * 0.9, 1.8, false); }
      }
    } else if (state === 'reveal' && g.dust) {
      const left = Object.keys(g.dust).find((k) => !g.dust[k].done && faceXf[k]);
      const want = left && revealT > 2.5 && T - lastInteract > 3;
      g.hint = clamp((g.hint || 0) + (want ? 0.03 : -0.08), 0, 1);
      if (g.hint > 0 && left) {
        const q = faceXf[left].transformPoint(new DOMPoint(0, 0)), X = q.x / DPR, Y = q.y / DPR;
        drawHintMove(X - R * 0.3, Y, X + R * 0.3, Y, g.hint * 0.9, 1.6, true);
      }
    }
    if (btnShow > 0) drawButton(btnShow);
    if (state === 'outro') {
      ctx.fillStyle = 'rgba(0,0,0,' + clamp(outroT / 0.6, 0, 1).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    if (DEBUG) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(4, 4, 330, 84);
      ctx.fillStyle = '#9f9'; ctx.font = '12px monospace';
      ctx.fillText(state + ' t=' + stateT.toFixed(1) + ' taps=' + g.taps + ' auto=' + autoHits + ' ' + g.pal.id, 10, 20);
      ctx.fillText('V ' + g.FV.e.toFixed(2) + ' H ' + g.FH.e.toFixed(2) + ' win ' + g.wins + ' roll ' + g.rollTurns.toFixed(1) + ' res ' + res.toFixed(2), 10, 36);
      ctx.fillText('fps ' + stats.fps + ' js ' + stats.jsMs.toFixed(2) + 'ms max ' + stats.jsMax.toFixed(1) + ' q ' + g.quality, 10, 52);
      ctx.fillText('jobs ' + jobs.length + ' dpr ' + DPR.toFixed(2) + ' Rp ' + g.Rp + ' mallet ' + mallet.zone, 10, 68);
    }
  }

  // =====================================================================
  //  input
  // =====================================================================
  function exitNow() {
    const g = geo;
    if (state === 'shatter') recordResult(g, 'P');
    else if (state === 'tap' && g.lantern) recordResult(g, 'L');
    else if (state === 'reveal') recordResult(g);
    outroFrom = state;
    setState('outro'); outroT = 0;
    sCrackle(3, 0.1, 0.3);
  }
  function onDown(e) {
    e.preventDefault();
    initAudio();
    const px = e.clientX, py = e.clientY;
    pointer.down = true; pointer.x = px; pointer.y = py; pointer.sx = px; pointer.sy = py; pointer.t0 = T; pointer.path = 0;
    pointer.id = e.pointerId; pointer.closeSide = 0; pointer.onPiece = '';
    lastInteract = T;
    const g = geo;
    if (!g) return;
    if (buttonHit(px, py)) { pointer.down = false; exitNow(); return; }
    if (shelfTap(px, py)) return;
    if (state === 'tap') {
      if (mallet.phase === 'swing') doImpact();
      const [lx, ly] = toLocal(px, py);
      if (g.stone && onStone(lx, ly, 1.12)) {
        press = { x: px, y: py, t0: T, rolling: false, lastT: now() };
        mallet.phase = 'charge'; mallet.x = px; mallet.y = py; mallet.side = px >= stoneCX() ? 1 : -1;
        mallet.h = 0; mallet.zone = 'weak'; mallet.p = 0.28;
        if (mallet.vis < 0.05) mallet.ang = 0.45;
      } else {
        const gm = gemAt(px, py);
        if (gm) tapGem(gm);
        else if (py > LY.tableY) knock(px, py);
      }
    } else if (state === 'shatter') {
      const s = shardAt(px, py);
      if (s) hopShard(s);
      else { const gm = gemAt(px, py); if (gm) tapGem(gm); }
    } else if (state === 'reveal') {
      const [ux, uy] = unzoom(px, py);
      const gm = gemAt(ux, uy);
      if (gm) { tapGem(gm); pointer.onPiece = 'gem'; return; }
      const piece = pieceAt(g, ux, uy);
      pointer.onPiece = piece;
      if (piece === 'L' || piece === 'R') pointer.closeSide = piece === 'L' ? -1 : 1;
      if (!piece && uy > LY.tableY + LY.R * 0.1) { knock(ux, uy); return; }
      sSparkle(1, g.pal.note + 12);
      spawnGlints(ux, uy, 3, 30, palSpr(g.pal).star);
      wipeAt(px, py);
    }
  }
  function onMove(e) {
    if (!pointer.down) return;
    const px = e.clientX, py = e.clientY;
    const dx = px - pointer.x, dy = py - pointer.y;
    pointer.x = px; pointer.y = py; pointer.path += Math.hypot(dx, dy);
    lastInteract = T;
    if (state === 'tap' && press) {
      if (!press.rolling) {
        const tx = px - press.x, ty = py - press.y;
        if (Math.abs(tx) > 16 || Math.hypot(tx, ty) > 28) {
          press.rolling = true; roll.drag = true;
          if (mallet.phase === 'charge') mallet.phase = 'fade';
          rollBy(tx, 0.05);
          press.lastT = now();
        }
      } else {
        const tn = now(), dtm = Math.max(0.008, (tn - press.lastT) / 1000);
        press.lastT = tn;
        rollBy(dx, dtm);
      }
    } else if (state === 'shatter') {
      sweepAt(px, py, dx, dy);
    } else if (state === 'reveal') {
      const g = geo;
      if (Math.hypot(dx, dy) > 3) {
        const [ux, uy] = unzoom(px, py);
        if (Math.random() < 0.25) sSparkle(0.7, g.pal.note + 12);
        if (Math.random() < 0.35) spawnGlints(ux, uy, 1, 16, palSpr(g.pal).star);
      }
      wipeAt(px, py);
      // drag a half back toward the other one: the geode closes up again
      if (g.splitKind === 'V' && pointer.closeSide && g.openS >= 2.15 && -pointer.closeSide * (px - pointer.sx) > LY.R * 0.55) {
        const d = g.dust && g.dust[pointer.closeSide < 0 ? 'L' : 'R'];
        if (!d || d.done) { closeGeode(); pointer.closeSide = 0; }
      }
    }
  }
  function onUp() {
    const was = pointer.down;
    pointer.down = false;
    if (press) {
      if (state === 'tap') {
        if (!press.rolling) {
          const h = T - press.t0;
          mallet.h = h; mallet.p = powerOf(h); mallet.zone = zoneOf(mallet.p);
          releaseMallet();
        } else roll.drag = false;
      }
      press = null;
      roll.drag = false;
    } else if (state === 'reveal' && was) {
      const g = geo;
      const tap = T - pointer.t0 < 0.45 && pointer.path < 24;
      if (tap) {
        if (pointer.onPiece === 'S' && ((g.splitKind === 'V' && g.openS <= 0.6) || (g.splitKind === 'H' && g.lidU <= 0.01))) openGeode();
        else if (g.splitKind === 'H' && pointer.onPiece === 'lid' && g.lidU >= 0.99) closeGeode();
      }
    }
  }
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
  geo = newGeode(nextSeed, qs.has('pal') ? clamp(parseInt(qs.get('pal'), 10) || 0, 0, PALS.length - 1) : 0);
  requestAnimationFrame(frame);

  // test / debug hooks
  window.__geode = {
    get state() { return state; },
    get stateT() { return stateT; },
    get taps() { return geo ? geo.taps : 0; },
    get autoHits() { return autoHits; },
    get jobs() { return jobs.map((j) => j.name); },
    get g() { return geo; },
    get roll() { return roll; },
    get mallet() { return mallet; },
    get res() { return res; },
    get gems() { return gems.length; },
    get shards() { return shards ? shards.length : 0; },
    get shelf() { return shelf; },
    get btn() { return btnShow > 0.5 ? btnGeom() : null; },
    stats, layout: LY,
    get T() { return T; },
    get dpr() { return DPR; },
    toScreen(lx, ly) { return toScreen(lx, ly); },
    finishJobs() { while (jobs.length) stepJob(); },
    setLight(az, el) { light.az = light.taz = az; light.el = light.tel = el; lastInteract = T + 1e6; },
    pieceCenter(name) {
      const g = geo, R = LY.R, cy = stoneCY(g);
      if (name === 'lid') { const P = lidPose(g, g.lidU); return [P.lx, P.ly + g.lid.h * R * SQ * 0.3]; }
      if (name === 'bot') { const P = lidPose(g, g.lidU); return [P.bx, cy]; }
      const P = splitPose(g, g.openS || 2.2);
      return [LY.cx + (name === 'L' ? -1 : 1) * P.d, cy];
    },
    shardPos() { return shards ? shards.map((s) => shardScreen(s)) : []; },
    faceCenter(key) { const xf = faceXf[key]; if (!xf) return null; const q = xf.transformPoint(new DOMPoint(0, 0)); return [q.x / DPR, q.y / DPR]; },
  };
})();
