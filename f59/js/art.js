// f59 砂鉄と磁石 — procedural art (all Canvas 2D, nothing external)
(function () {
  'use strict';
  const F = window.F59, V = F.view;
  const A = F.art = {};

  // magnet geometry (world units)
  const MAG = A.MAG = { a: 0.07, wl: 0.054, zA: 0.1, th: 0.046, tipH: 0.033 };
  MAG.ro = MAG.a + MAG.wl / 2; MAG.ri = MAG.a - MAG.wl / 2;

  function mk(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
    return c;
  }
  A.mk = mk;

  // seeded random so the art is the same every time
  let seed = 12345;
  function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  A.rnd = rnd;

  // ---------- fine grain overlay (device pixels) ----------
  A.makeGrain = function () {
    const n = 256, c = mk(n, n), g = c.getContext('2d');
    const img = g.createImageData(n, n), d = img.data;
    for (let i = 0; i < n * n; i++) {
      const r = rnd();
      let v = 0, al = 0;
      if (r < 0.16) { v = 0; al = 40 + rnd() * 60; }
      else if (r < 0.22) { v = 150 + rnd() * 70; al = 18 + rnd() * 34; }
      else if (r < 0.225) { v = 235; al = 70 + rnd() * 60; }
      d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v + (v > 0 ? 6 : 0); d[i * 4 + 3] = al;
    }
    g.putImageData(img, 0, 0);
    A.grainTile = c;
  };

  // ---------- iron-sand needle sprites ----------
  // tip at top (y≈0), base line at BASEF*h, a soft skirt below it
  A.NEEDLE_W = 48; A.NEEDLE_H = 200; A.BASEF = 0.9;
  A.makeNeedles = function (count) {
    const out = [];
    const sw = A.NEEDLE_W, sh = A.NEEDLE_H, baseY = sh * A.BASEF;
    // one rough-edged needle (a chain of grains) from base (bx,by) to tip (tx,ty)
    function needle(g, bx, by, tx, ty, hw, main) {
      const steps = 34, L = [], R = [];
      const dx = tx - bx, dy = ty - by, len = Math.hypot(dx, dy);
      const nx = -dy / len, ny = dx / len;
      const ph = rnd() * 9;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps; // 0 tip → 1 base
        const px = tx - dx * t, py = ty - dy * t;
        const prof = Math.pow(t, 1.15);
        const rough = 1 + 0.16 * Math.sin(t * 31 + ph) * t + (rnd() - 0.5) * 0.22;
        const w = hw * prof * rough + 0.45;
        L.push([px - nx * w, py - ny * w]);
        R.push([px + nx * w * (0.9 + rnd() * 0.2), py + ny * w]);
      }
      g.beginPath();
      g.moveTo(L[0][0], L[0][1]);
      for (let i = 1; i < L.length; i++) g.lineTo(L[i][0], L[i][1]);
      for (let i = R.length - 1; i >= 0; i--) g.lineTo(R[i][0], R[i][1]);
      g.closePath();
      const cx = (bx + tx) / 2;
      const gr = g.createLinearGradient(cx - hw * 1.1, 0, cx + hw * 1.1, 0);
      gr.addColorStop(0, main ? '#77777f' : '#5a5a61');
      gr.addColorStop(0.28, '#45454b');
      gr.addColorStop(0.5, '#232327');
      gr.addColorStop(0.78, '#111113');
      gr.addColorStop(1, '#060607');
      g.fillStyle = gr;
      g.fill();
      // metallic streak on the lit flank
      g.beginPath();
      for (let i = 3; i < L.length - 2; i++) {
        const p = L[i], q = R[i];
        const x = p[0] + (q[0] - p[0]) * 0.22, y = p[1] + (q[1] - p[1]) * 0.22;
        if (i === 3) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.strokeStyle = main ? 'rgba(185,188,198,0.30)' : 'rgba(160,162,172,0.22)';
      g.lineWidth = Math.max(0.8, hw * 0.16);
      g.stroke();
      return { L, R };
    }
    for (let v = 0; v < count; v++) {
      const c = mk(sw, sh), g = c.getContext('2d');
      const cx = sw / 2 + (rnd() - 0.5) * 2;
      // sub-needles behind the main one (a natural tuft)
      const subs = 1 + (rnd() * 3 | 0);
      for (let s = 0; s < subs; s++) {
        const side = (s % 2 === 0 ? -1 : 1) * (rnd() < 0.5 ? 1 : 1);
        const bx = cx + side * sw * (0.06 + rnd() * 0.12);
        const tx = cx + side * sw * (0.18 + rnd() * 0.16);
        const ty = sh * (0.30 + rnd() * 0.32);
        needle(g, bx, baseY + 2, tx, ty, sw * (0.11 + rnd() * 0.07), false);
      }
      const tip = needle(g, cx, baseY + 3, cx + (rnd() - 0.5) * sw * 0.12, 2, sw * (0.27 + rnd() * 0.05), true);
      // grains + glints inside the main needle
      g.save();
      g.beginPath();
      g.moveTo(tip.L[0][0], tip.L[0][1]);
      for (let i = 1; i < tip.L.length; i++) g.lineTo(tip.L[i][0], tip.L[i][1]);
      for (let i = tip.R.length - 1; i >= 0; i--) g.lineTo(tip.R[i][0], tip.R[i][1]);
      g.closePath(); g.clip();
      for (let i = 0; i < 520; i++) {
        const x = rnd() * sw, y = rnd() * sh;
        const lit = x < cx ? (1 - (x - cx + sw * 0.3) / (sw * 0.3)) : 0;
        if (rnd() < 0.6) g.fillStyle = 'rgba(0,0,0,' + (0.25 + rnd() * 0.4).toFixed(2) + ')';
        else g.fillStyle = 'rgba(' + (125 + lit * 80 | 0) + ',' + (126 + lit * 80 | 0) + ',' + (134 + lit * 84 | 0) + ',' + (0.1 + Math.max(0, lit) * 0.4 * rnd()).toFixed(2) + ')';
        const s = 0.8 + rnd() * 1.4;
        g.fillRect(x, y, s, s);
      }
      for (let i = 0; i < 6; i++) {
        const idx = 2 + (rnd() * (tip.L.length - 6) | 0);
        const p = tip.L[idx], q = tip.R[idx];
        const x = p[0] + (q[0] - p[0]) * (0.1 + rnd() * 0.25);
        g.fillStyle = 'rgba(220,224,234,' + (0.35 + rnd() * 0.4).toFixed(2) + ')';
        g.fillRect(x, p[1], 1 + rnd() * 1.2, 1 + rnd() * 1.4);
      }
      g.restore();
      // a few loose strands along the needle (not regular bristles)
      g.lineCap = 'butt';
      for (let i = 0; i < 7; i++) {
        const side = rnd() < 0.5 ? tip.L : tip.R;
        const idx = 8 + (rnd() * (side.length - 12) | 0);
        const p = side[idx];
        const dir = side === tip.L ? -1 : 1;
        const len = 3 + rnd() * 6;
        g.strokeStyle = side === tip.L ? 'rgba(80,80,88,0.6)' : 'rgba(6,6,7,0.8)';
        g.lineWidth = 0.6 + rnd() * 0.6;
        g.beginPath();
        g.moveTo(p[0], p[1]);
        g.lineTo(p[0] + dir * len * 0.35, p[1] - len);
        g.stroke();
      }
      // fade the skirt into the sand
      g.globalCompositeOperation = 'destination-in';
      const mg = g.createLinearGradient(0, 0, 0, sh);
      mg.addColorStop(0, 'rgba(0,0,0,1)');
      mg.addColorStop(A.BASEF - 0.015, 'rgba(0,0,0,1)');
      mg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = mg; g.fillRect(0, 0, sw, sh);
      g.globalCompositeOperation = 'source-over';
      out.push(c);
    }
    A.needles = out;
  };

  // ---------- horseshoe magnet ----------
  function uPath(g, ro, ri, zA) {
    g.beginPath();
    g.moveTo(-ro, 0); g.lineTo(-ro, zA);
    g.arc(0, zA, ro, Math.PI, 0, true);
    g.lineTo(ro, 0); g.lineTo(ri, 0); g.lineTo(ri, zA);
    g.arc(0, zA, ri, 0, Math.PI, false);
    g.lineTo(-ri, 0);
    g.closePath();
  }
  function cPath(g, a, zA, z0) {
    g.beginPath();
    g.moveTo(-a, z0); g.lineTo(-a, zA);
    g.arc(0, zA, a, Math.PI, 0, true);
    g.lineTo(a, z0);
  }

  // two faces: red (表, pulls) and blue (裏, the sand runs away)
  const PAL = {
    red: { top: ['#ef6a6e', '#cf3036', '#8c1016'], hi: 'rgba(255,190,190,0.55)',
      face: ['#7d0c12', '#a3121a', '#c21c25', '#d8333b', '#ea5f64', 'rgba(255,215,215,0.85)'], seam: 'rgba(40,0,0,0.55)' },
    blue: { top: ['#7fa2f2', '#3b62d0', '#142c86'], hi: 'rgba(200,215,255,0.6)',
      face: ['#0f2266', '#16308a', '#2446b0', '#3a5fcc', '#6d8ee6', 'rgba(220,230,255,0.85)'], seam: 'rgba(0,10,40,0.55)' },
  };
  function makeMagnetSprite(s, pal) {
    const M = MAG, ce = Math.cos(V.EL), se = Math.sin(V.EL);
    const pad = 0.012 * s;
    const w = 2 * M.ro * s + 2 * pad;
    const h = ((M.zA + M.ro) * ce + M.th * se) * s + 2 * pad;
    const c = mk(w, h), g = c.getContext('2d');
    const ax = w / 2, ay = h - pad - (M.th / 2) * se * s;
    // top surface (extrusion from back face to front face)
    const layers = 22;
    for (let i = layers; i >= 1; i--) {
      const y = -M.th / 2 + M.th * (i / layers);
      g.setTransform(s, 0, 0, -s * ce, ax, ay - y * se * s);
      uPath(g, M.ro, M.ri, M.zA);
      const tg = g.createLinearGradient(0, M.zA + M.ro, 0, M.zA);
      tg.addColorStop(0, pal.top[0]);
      tg.addColorStop(0.5, pal.top[1]);
      tg.addColorStop(1, pal.top[2]);
      g.fillStyle = tg;
      g.fill();
    }
    // back-top edge highlight
    g.setTransform(s, 0, 0, -s * ce, ax, ay - (M.th / 2) * se * s);
    g.beginPath(); g.arc(0, M.zA, M.ro - 0.002, Math.PI * 0.92, Math.PI * 0.08, true);
    g.strokeStyle = pal.hi; g.lineWidth = 0.003; g.stroke();
    // front face
    g.setTransform(s, 0, 0, -s * ce, ax, ay + (M.th / 2) * se * s);
    g.lineCap = 'butt'; g.lineJoin = 'round';
    const f = pal.face;
    const strokes = [
      [M.wl, f[0], 0, 0],
      [M.wl * 0.9, f[1], 0, 0],
      [M.wl * 0.7, f[2], -0.002, 0.001],
      [M.wl * 0.46, f[3], -0.005, 0.002],
      [M.wl * 0.22, f[4], -0.009, 0.003],
      [M.wl * 0.07, f[5], -0.012, 0.004],
    ];
    for (const st of strokes) {
      g.save(); g.translate(st[2], st[3]);
      cPath(g, M.a, M.zA, 0);
      g.strokeStyle = st[1]; g.lineWidth = st[0]; g.stroke();
      g.restore();
    }
    // silver pole tips
    g.save();
    g.beginPath(); g.rect(-M.ro - 0.01, -0.01, 2 * M.ro + 0.02, M.tipH + 0.01); g.clip();
    const sst = [
      [M.wl, '#4c5057', 0],
      [M.wl * 0.88, '#80858e', 0],
      [M.wl * 0.62, '#b4b9c1', -0.003],
      [M.wl * 0.36, '#dde1e6', -0.006],
      [M.wl * 0.12, '#ffffff', -0.010],
    ];
    for (const st of sst) {
      g.save(); g.translate(st[2], 0);
      cPath(g, M.a, M.zA, 0);
      g.strokeStyle = st[1]; g.lineWidth = st[0]; g.stroke();
      g.restore();
    }
    g.restore();
    // seam between paint and steel
    g.fillStyle = pal.seam;
    g.fillRect(-M.a - M.wl / 2, M.tipH - 0.0012, M.wl, 0.0024);
    g.fillRect(M.a - M.wl / 2, M.tipH - 0.0012, M.wl, 0.0024);
    // soft occlusion on the inner sides of the legs
    const og = g.createLinearGradient(-M.ri, 0, -M.ri + 0.012, 0);
    og.addColorStop(0, 'rgba(0,0,0,0.28)'); og.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = og; g.fillRect(-M.ri, M.tipH, 0.012, M.zA - M.tipH);
    const og2 = g.createLinearGradient(M.ri, 0, M.ri - 0.012, 0);
    og2.addColorStop(0, 'rgba(0,0,0,0.28)'); og2.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = og2; g.fillRect(M.ri - 0.012, M.tipH, 0.012, M.zA - M.tipH);
    g.setTransform(1, 0, 0, 1, 0, 0);
    return { c, ax, ay, s };
  }
  A.makeMagnet = function (s) {
    A.magnet = makeMagnetSprite(s, PAL.red);
    A.magnetB = makeMagnetSprite(s, PAL.blue);
    A.makeClump(s);
  };

  // ---------- the "too close" clump: a fuzzy ball of iron sand hanging from both poles ----------
  // drawn in the magnet's front view; anchor (ax, ay) = magnet footprint centre at z = 0
  A.makeClump = function (s) {
    const M = MAG, ce = Math.cos(V.EL);
    const W = (2 * M.ro + 0.07) * s, H = (M.tipH + 0.11) * ce * s + 0.04 * s;
    const c = mk(W, H), g = c.getContext('2d');
    const ax = W / 2, ay = (M.tipH + 0.03) * ce * s + 0.02 * s;
    const X = (x) => ax + x * s, Z = (z) => ay - z * ce * s;
    // blobs: [x, z, rx, rz]
    const blobs = [[-M.a, 0.006, 0.052, 0.042], [M.a, 0.006, 0.052, 0.042], [0, -0.01, 0.085, 0.036], [-0.03, -0.03, 0.05, 0.03], [0.035, -0.028, 0.05, 0.03]];
    // body
    for (const b of blobs) {
      const gr = g.createRadialGradient(X(b[0] - b[2] * 0.35), Z(b[1] + b[3] * 0.4), 0, X(b[0]), Z(b[1]), b[2] * s * 1.1);
      gr.addColorStop(0, '#4a4a52'); gr.addColorStop(0.45, '#202024'); gr.addColorStop(1, '#0b0b0d');
      g.fillStyle = gr;
      g.beginPath(); g.ellipse(X(b[0]), Z(b[1]), b[2] * s, b[3] * ce * s, 0, 0, Math.PI * 2); g.fill();
    }
    // fuzz: short strands sticking out of the outline (field lines leaving the ball)
    g.lineCap = 'round';
    for (let i = 0; i < 900; i++) {
      const b = blobs[(rnd() * blobs.length) | 0];
      const an = rnd() * Math.PI * 2;
      const px = b[0] + Math.cos(an) * b[2] * (0.82 + rnd() * 0.2), pz = b[1] + Math.sin(an) * b[3] * (0.82 + rnd() * 0.2);
      // skip strands that start deep inside another blob
      let inside = false;
      for (const o of blobs) {
        if (o === b) continue;
        const dx = (px - o[0]) / o[2], dz = (pz - o[1]) / o[3];
        if (dx * dx + dz * dz < 0.7) { inside = true; break; }
      }
      if (inside) continue;
      const len = (0.006 + rnd() * 0.014) * (an > Math.PI ? 1.4 : 1);
      const ex = Math.cos(an) * len, ez = Math.sin(an) * len;
      g.strokeStyle = rnd() < 0.75 ? 'rgba(12,12,14,0.9)' : 'rgba(120,122,132,0.6)';
      g.lineWidth = 0.6 + rnd() * 1.4 * s / 900;
      g.beginPath(); g.moveTo(X(px), Z(pz)); g.lineTo(X(px + ex), Z(pz + ez)); g.stroke();
    }
    // a few longer spikes pointing down/out
    for (let i = 0; i < 26; i++) {
      const b = blobs[(rnd() * blobs.length) | 0];
      const an = Math.PI * (1.05 + rnd() * 0.9);
      const px = b[0] + Math.cos(an) * b[2] * 0.9, pz = b[1] + Math.sin(an) * b[3] * 0.9;
      const len = 0.012 + rnd() * 0.016;
      g.fillStyle = '#121214';
      const nx = -Math.sin(an), nz = Math.cos(an), hw = 0.0035;
      g.beginPath();
      g.moveTo(X(px + nx * hw), Z(pz + nz * hw));
      g.lineTo(X(px + Math.cos(an) * len), Z(pz + Math.sin(an) * len));
      g.lineTo(X(px - nx * hw), Z(pz - nz * hw));
      g.closePath(); g.fill();
    }
    // grains + glints
    for (let i = 0; i < 500; i++) {
      const b = blobs[(rnd() * blobs.length) | 0];
      const an = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * 0.9;
      const px = b[0] + Math.cos(an) * b[2] * rr, pz = b[1] + Math.sin(an) * b[3] * rr;
      const lit = Math.cos(an - 2.4) * rr;
      g.fillStyle = rnd() < 0.55 ? 'rgba(0,0,0,0.45)' : 'rgba(170,172,184,' + (0.08 + Math.max(0, lit) * 0.35).toFixed(2) + ')';
      const sz = 0.6 + rnd() * 1.6;
      g.fillRect(X(px), Z(pz), sz, sz);
    }
    for (let i = 0; i < 14; i++) {
      const b = blobs[(rnd() * 2) | 0];
      g.fillStyle = 'rgba(235,238,246,' + (0.4 + rnd() * 0.4).toFixed(2) + ')';
      g.fillRect(X(b[0] - b[2] * 0.4 + rnd() * b[2] * 0.4), Z(b[1] + b[3] * 0.2 + rnd() * b[3] * 0.4), 1.3, 1.3);
    }
    A.clump = { c, ax, ay, s, pz: 0.012 };   // pz: the point it shrinks toward (pole tips)
  };

  // ---------- loose lumps of packed sand lying in the tray (top view at 45°) ----------
  A.makeLumps = function (s) {
    const out = [];
    const R0 = 0.024;                 // world radius at mass 1
    const sz = R0 * 2.8 * s;
    for (let v = 0; v < 4; v++) {
      const c = mk(sz, sz), g = c.getContext('2d');
      const cx = sz / 2, cy = sz * 0.56, r = R0 * s;
      // contact shadow
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.beginPath(); g.ellipse(cx + r * 0.15, cy + r * 0.22, r * 1.15, r * 0.62, 0, 0, Math.PI * 2); g.fill();
      // irregular body: several overlapping knobs
      const knobs = 5 + (rnd() * 3 | 0);
      for (let k = 0; k < knobs; k++) {
        const an = rnd() * Math.PI * 2, d = k === 0 ? 0 : r * (0.3 + rnd() * 0.35);
        const kx = cx + Math.cos(an) * d, ky = cy + Math.sin(an) * d * 0.62 - r * 0.15;
        const kr = r * (k === 0 ? 0.85 : 0.45 + rnd() * 0.25);
        const gr = g.createRadialGradient(kx - kr * 0.35, ky - kr * 0.5, 0, kx, ky, kr * 1.1);
        gr.addColorStop(0, '#55555d'); gr.addColorStop(0.5, '#232327'); gr.addColorStop(1, '#0c0c0e');
        g.fillStyle = gr;
        g.beginPath(); g.ellipse(kx, ky, kr, kr * 0.82, 0, 0, Math.PI * 2); g.fill();
      }
      // fuzz
      g.lineCap = 'round';
      for (let i = 0; i < 160; i++) {
        const an = rnd() * Math.PI * 2;
        const px = cx + Math.cos(an) * r * (0.75 + rnd() * 0.2), py = cy - r * 0.12 + Math.sin(an) * r * 0.6 * (0.75 + rnd() * 0.2);
        const len = r * (0.12 + rnd() * 0.25);
        g.strokeStyle = rnd() < 0.8 ? 'rgba(10,10,12,0.85)' : 'rgba(130,132,142,0.55)';
        g.lineWidth = 0.7 + rnd() * 0.8;
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(an) * len * 0.6, py + Math.sin(an) * len * 0.4 - len * 0.5); g.stroke();
      }
      for (let i = 0; i < 70; i++) {
        const an = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * r * 0.8;
        g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.5)' : 'rgba(190,192,204,' + (0.12 + rnd() * 0.3).toFixed(2) + ')';
        g.fillRect(cx + Math.cos(an) * rr, cy - r * 0.15 + Math.sin(an) * rr * 0.6, 1.2, 1.2);
      }
      out.push(c);
    }
    A.lumps = { c: out, ax: sz / 2, ay: sz * 0.56, s, R0 };
  };

  // ---------- hidden iron things (drawn upright, ~5 cm) ----------
  // unit = world units; each entry draws centred on (0,0) and returns nothing
  function metal(g, x0, y0, x1, y1, light, mid, dark) {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, light); gr.addColorStop(0.45, mid); gr.addColorStop(1, dark);
    return gr;
  }
  const STEEL = ['#f4f6fa', '#a9afb9', '#5b616c'];
  const TDEF = {
    clip(g) {
      g.lineCap = 'round'; g.lineJoin = 'round';
      const p = () => {
        g.beginPath();
        g.moveTo(0.006, 0.02); g.lineTo(0.006, -0.018);
        g.arc(0, -0.018, 0.006, 0, Math.PI, true);
        g.lineTo(-0.006, 0.024); g.arc(0, 0.024, 0.0085, Math.PI, 0, true);
        g.lineTo(0.0085, -0.024); g.arc(0, -0.024, 0.0085, 0, Math.PI, true);
        g.lineTo(-0.0085, 0.012);
      };
      p(); g.strokeStyle = '#4a505a'; g.lineWidth = 0.0042; g.stroke();
      p(); g.strokeStyle = metal(g, -0.01, -0.03, 0.01, 0.03, ...STEEL); g.lineWidth = 0.0028; g.stroke();
    },
    screw(g) {
      g.fillStyle = metal(g, -0.01, 0, 0.01, 0, ...STEEL);
      g.beginPath(); g.moveTo(-0.0045, -0.016); g.lineTo(0.0045, -0.016); g.lineTo(0.0035, 0.024); g.lineTo(0, 0.031); g.lineTo(-0.0035, 0.024); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(60,64,72,0.85)'; g.lineWidth = 0.0014;
      for (let y = -0.013; y < 0.026; y += 0.0042) { g.beginPath(); g.moveTo(-0.0048, y); g.lineTo(0.0048, y + 0.0022); g.stroke(); }
      g.fillStyle = metal(g, -0.012, -0.03, 0.012, -0.016, ...STEEL);
      g.beginPath(); g.ellipse(0, -0.019, 0.012, 0.0075, 0, Math.PI, 0); g.lineTo(0.012, -0.016); g.lineTo(-0.012, -0.016); g.closePath(); g.fill();
      g.strokeStyle = '#3c414a'; g.lineWidth = 0.0018; g.beginPath(); g.moveTo(-0.006, -0.022); g.lineTo(0.006, -0.022); g.stroke();
    },
    key(g) {
      const col = metal(g, -0.015, -0.03, 0.015, 0.03, '#c9ccd6', '#7d8494', '#3d4250');
      g.fillStyle = col;
      g.beginPath(); g.arc(0, -0.018, 0.014, 0, Math.PI * 2); g.arc(0, -0.018, 0.0062, 0, Math.PI * 2, true); g.fill('evenodd');
      g.fillRect(-0.0032, -0.006, 0.0064, 0.04);
      g.fillRect(0.0028, 0.02, 0.009, 0.005); g.fillRect(0.0028, 0.028, 0.0065, 0.006);
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 0.0012;
      g.beginPath(); g.arc(0, -0.018, 0.011, Math.PI * 1.1, Math.PI * 1.6); g.stroke();
    },
    bell(g) {
      g.strokeStyle = '#a8842a'; g.lineWidth = 0.003;
      g.beginPath(); g.arc(0, -0.024, 0.0045, Math.PI * 0.85, Math.PI * 2.15); g.stroke();
      const gr = g.createRadialGradient(-0.007, -0.01, 0.001, 0, 0, 0.024);
      gr.addColorStop(0, '#fff3b8'); gr.addColorStop(0.35, '#f0c541'); gr.addColorStop(0.8, '#b8861a'); gr.addColorStop(1, '#7a5508');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 0.021, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(120,80,0,0.7)'; g.lineWidth = 0.0016;
      g.beginPath(); g.ellipse(0, -0.002, 0.021, 0.004, 0, 0, Math.PI); g.stroke();
      g.fillStyle = '#4a3200';
      g.beginPath(); g.ellipse(0, 0.011, 0.0028, 0.0028, 0, 0, Math.PI * 2); g.fill();
      g.fillRect(-0.0011, 0.011, 0.0022, 0.009);
    },
    nut(g) {
      g.fillStyle = metal(g, -0.02, -0.02, 0.02, 0.02, ...STEEL);
      g.beginPath();
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 6; g.lineTo(Math.cos(a) * 0.02, Math.sin(a) * 0.02); }
      g.closePath(); g.arc(0, 0, 0.0085, 0, Math.PI * 2, true); g.fill('evenodd');
      g.strokeStyle = 'rgba(50,55,62,0.7)'; g.lineWidth = 0.0013;
      g.beginPath(); g.arc(0, 0, 0.0085, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = 'rgba(70,75,85,0.55)'; g.lineWidth = 0.0012;
      g.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 6; g.lineTo(Math.cos(a) * 0.02, Math.sin(a) * 0.02); } g.closePath(); g.stroke();
    },
    cap(g) {
      g.fillStyle = '#9a7a24';
      g.beginPath();
      for (let i = 0; i < 42; i++) { const a = i / 42 * Math.PI * 2, r = (i & 1) ? 0.0215 : 0.0245; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      g.closePath(); g.fill();
      const gr = g.createRadialGradient(-0.006, -0.007, 0.001, 0, 0, 0.02);
      gr.addColorStop(0, '#ff8a80'); gr.addColorStop(0.6, '#d8262e'); gr.addColorStop(1, '#8e0f16');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 0.019, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(255,230,150,0.9)'; g.lineWidth = 0.0018;
      g.beginPath(); g.arc(0, 0, 0.0125, 0, Math.PI * 2); g.stroke();
      g.fillStyle = 'rgba(255,240,200,0.95)';
      g.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, r = (i & 1) ? 0.0036 : 0.0085; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill();
    },
    spoon(g) {
      g.fillStyle = metal(g, -0.012, -0.03, 0.012, 0.03, ...STEEL);
      g.beginPath(); g.ellipse(0, -0.017, 0.011, 0.015, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(-0.0022, -0.004); g.lineTo(0.0022, -0.004); g.lineTo(0.0042, 0.032); g.arc(0, 0.032, 0.0042, 0, Math.PI); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.beginPath(); g.ellipse(-0.004, -0.021, 0.0028, 0.006, -0.3, 0, Math.PI * 2); g.fill();
    },
    star(g) {
      const p = (r0, r1) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, r = (i & 1) ? r1 : r0; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); };
      g.lineJoin = 'round';
      p(0.026, 0.011); g.strokeStyle = '#4b515b'; g.lineWidth = 0.0058; g.stroke();
      p(0.026, 0.011); g.strokeStyle = metal(g, -0.026, -0.026, 0.026, 0.026, ...STEEL); g.lineWidth = 0.0038; g.stroke();
    },
    car(g) {
      g.fillStyle = '#1d1d22';
      g.beginPath(); g.arc(-0.017, 0.009, 0.0068, 0, Math.PI * 2); g.arc(0.017, 0.009, 0.0068, 0, Math.PI * 2); g.fill();
      const gr = g.createLinearGradient(0, -0.02, 0, 0.01);
      gr.addColorStop(0, '#ff7a6a'); gr.addColorStop(0.5, '#e0302a'); gr.addColorStop(1, '#93141a');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(-0.031, 0.008); g.lineTo(-0.031, -0.002); g.quadraticCurveTo(-0.03, -0.008, -0.022, -0.009);
      g.lineTo(-0.013, -0.01); g.lineTo(-0.007, -0.02); g.lineTo(0.011, -0.02); g.lineTo(0.018, -0.01);
      g.lineTo(0.028, -0.008); g.quadraticCurveTo(0.032, -0.006, 0.032, 0.0); g.lineTo(0.032, 0.008); g.closePath(); g.fill();
      g.fillStyle = '#bfe3ff';
      g.beginPath(); g.moveTo(-0.01, -0.0105); g.lineTo(-0.006, -0.0175); g.lineTo(0.001, -0.0175); g.lineTo(0.001, -0.0105); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(0.003, -0.0105); g.lineTo(0.003, -0.0175); g.lineTo(0.0095, -0.0175); g.lineTo(0.0145, -0.0105); g.closePath(); g.fill();
      g.fillStyle = '#c9ccd4';
      g.beginPath(); g.arc(-0.017, 0.009, 0.0028, 0, Math.PI * 2); g.arc(0.017, 0.009, 0.0028, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffe58a'; g.fillRect(0.029, -0.005, 0.003, 0.003);
    },
  };
  A.TTYPES = ['clip', 'screw', 'key', 'bell', 'nut', 'cap', 'spoon', 'star', 'car'];
  A.makeTreasures = function (s) {
    const out = {};
    const sz = 0.075 * s;
    for (const k of A.TTYPES) {
      const c = mk(sz, sz), g = c.getContext('2d');
      g.setTransform(s, 0, 0, s, sz / 2, sz / 2);
      TDEF[k](g);
      g.setTransform(1, 0, 0, 1, 0, 0);
      // silhouette (an empty place on the shelf)
      const sil = mk(sz, sz), sg = sil.getContext('2d');
      sg.drawImage(c, 0, 0);
      sg.globalCompositeOperation = 'source-in';
      sg.fillStyle = 'rgba(52,30,12,0.34)'; sg.fillRect(0, 0, sz, sz);
      // hedgehog version: little iron-sand spikes all around the outline
      const hh = mk(sz, sz), hg = hh.getContext('2d');
      const d = g.getImageData(0, 0, c.width, c.height).data;
      const W = c.width, H = c.height;
      hg.lineCap = 'round';
      for (let i = 0; i < 1400; i++) {
        const x = (rnd() * W) | 0, y = (rnd() * H) | 0;
        if (d[(y * W + x) * 4 + 3] < 120) continue;
        // edge test: a transparent neighbour a few px away
        let ex = 0, ey = 0, edge = false;
        for (const o of [[4, 0], [-4, 0], [0, 4], [0, -4]]) {
          const xx = x + o[0], yy = y + o[1];
          if (xx < 0 || yy < 0 || xx >= W || yy >= H || d[(yy * W + xx) * 4 + 3] < 40) { ex += o[0]; ey += o[1]; edge = true; }
        }
        if (!edge) continue;
        const l = Math.hypot(ex, ey) || 1, len = sz * (0.04 + rnd() * 0.06);
        hg.strokeStyle = rnd() < 0.8 ? 'rgba(14,14,16,0.92)' : 'rgba(120,122,132,0.7)';
        hg.lineWidth = 0.8 + rnd() * 1.1;
        hg.beginPath(); hg.moveTo(x, y); hg.lineTo(x + ex / l * len, y + ey / l * len - len * 0.25); hg.stroke();
      }
      hg.drawImage(c, 0, 0);
      out[k] = { c, sil, hh, s, half: sz / 2 };
    }
    A.treasures = out;
  };

  // ---------- badges for the patterns you made (white enamel coins with an iron-sand picture) ----------
  A.BTYPES = ['crown', 'flower', 'fire', 'dots', 'swirl', 'ripple', 'clump', 'scatter', 'spill', 'spin', 'hedgehog'];
  function spike(g, x, y, ang, len, w) {
    const ex = Math.sin(ang) * len, ey = -Math.cos(ang) * len;
    g.beginPath(); g.moveTo(x - w * Math.cos(ang), y - w * Math.sin(ang)); g.lineTo(x + ex, y + ey); g.lineTo(x + w * Math.cos(ang), y + w * Math.sin(ang)); g.closePath(); g.fill();
  }
  const BDEF = {
    crown(g) {
      g.fillStyle = '#18181b';
      g.beginPath(); g.ellipse(0, 0.35, 0.75, 0.14, 0, 0, Math.PI * 2); g.fill();
      for (let i = -6; i <= 6; i++) { const x = i * 0.11, h = 0.28 + 0.3 * Math.pow(Math.cos(i * 0.55), 2) + ((i === -3 || i === 3) ? 0.25 : 0); spike(g, x, 0.36, i * 0.04, h, 0.045); }
      g.fillStyle = '#d23038'; g.beginPath(); g.arc(0, -0.25, 0.3, Math.PI, 0); g.lineTo(0.17, -0.25); g.arc(0, -0.25, 0.17, 0, Math.PI, true); g.closePath(); g.fill();
    },
    flower(g) {
      g.fillStyle = '#18181b';
      for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; spike(g, Math.cos(a) * 0.33, Math.sin(a) * 0.33, a + Math.PI / 2, 0.42, 0.09); }
      g.strokeStyle = '#18181b'; g.lineWidth = 0.1; g.beginPath(); g.arc(0, 0, 0.3, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#3d62d0'; g.beginPath(); g.arc(0, 0, 0.13, 0, Math.PI * 2); g.fill();
    },
    fire(g) {
      g.fillStyle = '#18181b';
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; spike(g, Math.cos(a) * 0.18, Math.sin(a) * 0.18, a + Math.PI / 2, (i & 1) ? 0.5 : 0.68, 0.05); }
      g.fillStyle = '#f0c541'; g.beginPath(); g.arc(0, 0, 0.12, 0, Math.PI * 2); g.fill();
    },
    dots(g) {
      g.fillStyle = '#18181b';
      for (const p of [[-0.4, -0.3], [0.05, -0.45], [0.45, -0.15], [-0.25, 0.25], [0.25, 0.4], [-0.55, 0.05], [0.55, 0.3]]) {
        g.beginPath(); g.arc(p[0], p[1], 0.1, 0, Math.PI * 2); g.fill();
      }
    },
    swirl(g) {
      g.strokeStyle = '#18181b'; g.lineWidth = 0.1; g.lineCap = 'round';
      g.beginPath(); for (let a = 0; a < Math.PI * 5; a += 0.15) { const r = 0.05 + a * 0.042; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.stroke();
    },
    ripple(g) {
      g.strokeStyle = '#18181b'; g.lineWidth = 0.085;
      for (let i = 1; i <= 4; i++) { g.beginPath(); g.arc(-0.75, 0.75, i * 0.33, -Math.PI / 2, 0); g.stroke(); }
    },
    clump(g) {
      g.fillStyle = '#d23038'; g.fillRect(-0.4, -0.75, 0.22, 0.45); g.fillRect(0.18, -0.75, 0.22, 0.45);
      g.fillStyle = '#18181b';
      g.beginPath(); g.ellipse(0, -0.05, 0.6, 0.42, 0, 0, Math.PI * 2); g.fill();
      for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; spike(g, Math.cos(a) * 0.5, -0.05 + Math.sin(a) * 0.36, a + Math.PI / 2, 0.2, 0.05); }
    },
    scatter(g) {
      g.fillStyle = '#18181b';
      for (const p of [[-0.45, -0.35, 0.16], [0.4, -0.4, 0.12], [0.1, 0.05, 0.2], [-0.35, 0.4, 0.13], [0.5, 0.35, 0.15], [-0.05, -0.55, 0.09]]) {
        g.beginPath(); g.arc(p[0], p[1], p[2], 0, Math.PI * 2); g.fill();
      }
    },
    spill(g) {
      g.fillStyle = '#18181b'; g.fillRect(-0.75, -0.2, 1.5, 0.12);
      for (let i = 0; i < 26; i++) { const a = rnd() * Math.PI, r = 0.1 + rnd() * 0.55; g.beginPath(); g.arc(Math.cos(a) * r * 1.2, -0.02 + Math.sin(a) * r, 0.035 + rnd() * 0.03, 0, Math.PI * 2); g.fill(); }
    },
    spin(g) {
      g.strokeStyle = '#18181b'; g.lineWidth = 0.08; g.lineCap = 'round';
      g.beginPath(); g.ellipse(0, 0.15, 0.62, 0.28, 0, 0.2, Math.PI * 1.7); g.stroke();
      g.fillStyle = '#18181b'; spike(g, 0.6, 0.02, 0.4, 0.22, 0.1);
      g.fillStyle = '#d23038'; g.beginPath(); g.arc(0, -0.15, 0.28, Math.PI, 0); g.lineTo(0.28, 0.25); g.lineTo(0.12, 0.25); g.lineTo(0.12, -0.15); g.arc(0, -0.15, 0.12, 0, Math.PI, true); g.lineTo(-0.12, 0.25); g.lineTo(-0.28, 0.25); g.closePath(); g.fill();
      g.fillStyle = '#3d62d0'; g.fillRect(-0.28, 0.12, 0.16, 0.13); g.fillRect(0.12, 0.12, 0.16, 0.13);
    },
    hedgehog(g) {
      g.fillStyle = '#18181b';
      for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2; spike(g, Math.cos(a) * 0.26, Math.sin(a) * 0.26, a + Math.PI / 2, 0.32, 0.06); }
      g.fillStyle = '#f0c541'; g.beginPath(); g.arc(0, 0, 0.28, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#4a3200'; g.beginPath(); g.arc(0, 0.12, 0.05, 0, Math.PI * 2); g.fill();
    },
  };
  A.makeBadges = function (px) {
    const out = {};
    const sz = Math.ceil(px * 2.4), r = px;
    for (const k of A.BTYPES) {
      const mkOne = (grade) => {
        const c = mk(sz, sz), g = c.getContext('2d');
        const cx = sz / 2, cy = sz / 2;
        g.fillStyle = 'rgba(40,20,5,0.35)';
        g.beginPath(); g.ellipse(cx + r * 0.08, cy + r * 0.12, r * 1.04, r * 1.0, 0, 0, Math.PI * 2); g.fill();
        const rimCol = grade === 3 ? '#e2b13a' : (grade === 2 ? '#1d2c5a' : '#8a7a6a');
        g.fillStyle = rimCol; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
        const gr = g.createRadialGradient(cx - r * 0.3, cy - r * 0.35, 0, cx, cy, r);
        gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#dfe2e8');
        g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, r * 0.82, 0, Math.PI * 2); g.fill();
        g.save(); g.beginPath(); g.arc(cx, cy, r * 0.8, 0, Math.PI * 2); g.clip();
        g.setTransform(r * 0.72, 0, 0, r * 0.72, cx, cy);
        BDEF[k](g);
        g.restore();
        if (grade === 3) {
          g.fillStyle = '#fff6c8';
          g.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, rr = (i & 1) ? r * 0.08 : r * 0.24; g.lineTo(cx + r * 0.68 + Math.cos(a) * rr, cy - r * 0.68 + Math.sin(a) * rr); } g.closePath(); g.fill();
        }
        return c;
      };
      out[k] = [null, mkOne(1), mkOne(2), mkOne(3)];
    }
    // an empty place
    const e = mk(sz, sz), eg = e.getContext('2d');
    eg.fillStyle = 'rgba(52,30,12,0.22)'; eg.beginPath(); eg.arc(sz / 2, sz / 2, r * 0.92, 0, Math.PI * 2); eg.fill();
    eg.strokeStyle = 'rgba(255,230,190,0.18)'; eg.lineWidth = 1.5; eg.beginPath(); eg.arc(sz / 2, sz / 2, r * 0.92, 0.2, 1.6); eg.stroke();
    A.badges = { b: out, empty: e, half: sz / 2, r };
  };

  // ground shadow of the magnet (sheared along the light), three softness levels
  A.makeMagnetShadows = function (s) {
    const M = MAG, se = Math.sin(V.EL);
    const SX = V.SX, SY = V.SY;
    const ext = (M.zA + M.ro);
    const pad = 0.06 * s;
    const w = (2 * M.ro + SX * ext) * s + 2 * pad;
    const h = (SY * ext * se + M.th * se) * s + 2 * pad;
    const ax = pad + M.ro * s, ay = h - pad - (M.th / 2) * se * s;
    const solid = mk(w, h), sg = solid.getContext('2d');
    for (let i = 0; i <= 6; i++) {
      const y = -M.th / 2 + M.th * i / 6;
      sg.setTransform(s, 0, SX * s, -SY * se * s, ax, ay - y * se * s);
      uPath(sg, M.ro, M.ri, M.zA);
      sg.fillStyle = '#000'; sg.fill();
    }
    sg.setTransform(1, 0, 0, 1, 0, 0);
    const out = [];
    for (const b of [0.004, 0.012, 0.028]) {
      const c = mk(w, h), g = c.getContext('2d');
      const off = w + 50;
      g.shadowColor = 'rgba(0,0,0,1)';
      g.shadowBlur = b * s;
      g.shadowOffsetX = off;
      g.drawImage(solid, -off, 0);
      out.push(c);
    }
    A.shadow = { c: out, ax, ay, s };
  };

  // ---------- static background: wooden table + enamel tray ----------
  A.drawBackground = function (g, dpr) {
    const W = V.cssW, H = V.cssH;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // wood base
    const bgG = g.createLinearGradient(0, 0, 0, H);
    bgG.addColorStop(0, '#8e6440');
    bgG.addColorStop(0.5, '#a5774c');
    bgG.addColorStop(1, '#93673f');
    g.fillStyle = bgG; g.fillRect(0, 0, W, H);
    // visible table area in world coordinates
    V.unproj(0, 0, 0); const yTop = V.wy;
    V.unproj(0, H, 0); const yBot = V.wy;
    V.unproj(0, H, 0); const xl = V.wx; V.unproj(W, H, 0); const xr = V.wx;
    V.unproj(0, 0, 0); const xl2 = V.wx; V.unproj(W, 0, 0); const xr2 = V.wx;
    const xa = Math.min(xl, xl2) - 0.1, xb = Math.max(xr, xr2) + 0.1;
    // plank colour bands
    const plank = 0.21;
    let pi = 0;
    for (let y = Math.floor(yBot / plank) * plank; y < yTop + plank; y += plank, pi++) {
      const tone = (pi * 37 % 7) / 7;
      V.proj(xa, y, 0); const p0x = V.px, p0y = V.py;
      V.proj(xb, y, 0); const p1x = V.px, p1y = V.py;
      V.proj(xb, y + plank, 0); const p2x = V.px, p2y = V.py;
      V.proj(xa, y + plank, 0); const p3x = V.px, p3y = V.py;
      g.beginPath(); g.moveTo(p0x, p0y); g.lineTo(p1x, p1y); g.lineTo(p2x, p2y); g.lineTo(p3x, p3y); g.closePath();
      g.fillStyle = tone < 0.5 ? 'rgba(70,40,15,' + (0.04 + tone * 0.12).toFixed(3) + ')' : 'rgba(255,220,170,' + ((tone - 0.5) * 0.12).toFixed(3) + ')';
      g.fill();
      // seam
      g.beginPath(); g.moveTo(p0x, p0y); g.lineTo(p1x, p1y);
      g.strokeStyle = 'rgba(40,22,8,0.45)'; g.lineWidth = 1.4; g.stroke();
      g.beginPath(); g.moveTo(p0x, p0y - 1.2); g.lineTo(p1x, p1y - 1.2);
      g.strokeStyle = 'rgba(255,225,180,0.10)'; g.lineWidth = 1; g.stroke();
    }
    // grain lines
    for (let y = yBot; y < yTop; y += 0.0042) {
      const ph = rnd() * 10, ph2 = rnd() * 10, amp = 0.002 + rnd() * 0.004;
      g.beginPath();
      let first = true;
      for (let x = xa; x <= xb; x += 0.035) {
        const yy = y + amp * Math.sin(x * 2.3 + ph) + 0.0015 * Math.sin(x * 9.1 + ph2);
        V.proj(x, yy, 0);
        if (first) { g.moveTo(V.px, V.py); first = false; } else g.lineTo(V.px, V.py);
      }
      const dark = rnd() < 0.75;
      g.strokeStyle = dark ? 'rgba(75,42,16,' + (0.04 + rnd() * 0.12).toFixed(3) + ')' : 'rgba(255,226,180,' + (0.03 + rnd() * 0.06).toFixed(3) + ')';
      g.lineWidth = 0.5 + rnd() * 1.4;
      g.stroke();
    }
    // window light from upper-left, vignette
    const lg = g.createRadialGradient(W * 0.15, H * 0.05, 0, W * 0.15, H * 0.05, Math.max(W, H) * 0.9);
    lg.addColorStop(0, 'rgba(255,240,215,0.20)'); lg.addColorStop(1, 'rgba(255,240,215,0)');
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
    const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(20,10,0,0.38)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);

    A.drawTray(g, false);
  };

  // tray body. foreground=true → only the near lip that hides the sand behind it
  A.drawTray = function (g, foreground) {
    const r = V.rimW, R = V.cornerR + r, hw = V.wallH;
    const outerTop = V.rrPts(-r, -r, V.W + r, V.D + r, R, hw, 12);
    const innerTop = V.rrPts(0, 0, V.W, V.D, V.cornerR, hw, 12);
    if (!foreground) {
      // contact shadow on the table (light from front-left → shadow goes back-right)
      const base = V.rrPts(-r + 0.004, -r + 0.004, V.W + r + 0.012, V.D + r + 0.02, R, 0, 12);
      g.save();
      g.shadowColor = 'rgba(25,12,0,0.55)';
      g.shadowBlur = 26;
      g.shadowOffsetX = 9; g.shadowOffsetY = -4;
      V.polyPath(g, base); g.fillStyle = 'rgba(60,35,15,0.9)'; g.fill();
      g.restore();
    }
    // outer wall (extrusion)
    const steps = 9;
    for (let i = 0; i <= steps; i++) {
      const z = hw * i / steps;
      const pts = V.rrPts(-r, -r, V.W + r, V.D + r, R, z, 12);
      V.polyPath(g, pts);
      const k = i / steps;
      const c = Math.round(188 + 40 * k);
      g.fillStyle = 'rgb(' + c + ',' + (c + 3) + ',' + (c + 7) + ')';
      g.fill();
    }
    // rim top
    V.polyPath(g, outerTop);
    g.fillStyle = '#f4f5f7'; g.fill();
    // navy rolled edge (classic enamel tray)
    g.lineJoin = 'round';
    V.polyPath(g, outerTop);
    g.strokeStyle = '#1d2c5a'; g.lineWidth = Math.max(2, 0.0065 * V.F); g.stroke();
    const rimMid = V.rrPts(-r * 0.62, -r * 0.62, V.W + r * 0.62, V.D + r * 0.62, V.cornerR + r * 0.62, hw + 0.001, 12);
    V.polyPath(g, rimMid);
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1.2; g.stroke();
    if (foreground) {
      // cut the opening, keep only the near half
      g.save();
      g.globalCompositeOperation = 'destination-out';
      V.polyPath(g, innerTop); g.fill();
      V.proj(V.W / 2, V.D * 0.5, hw);
      g.fillRect(-10, -10, V.cssW + 20, V.py + 10);
      g.restore();
      return;
    }
    // inner walls
    V.polyPath(g, innerTop);
    const wg = g.createLinearGradient(innerTop[0] - V.F, 0, innerTop[0] + V.F * 0.3, 0);
    wg.addColorStop(0, '#d6d9de'); wg.addColorStop(1, '#eceef1');
    g.fillStyle = '#dfe2e6'; g.fill();
    // far wall is a little shaded (light from the front)
    V.proj(0, V.D, hw); const fy0 = V.py; V.proj(0, V.D, 0); const fy1 = V.py;
    const fwg = g.createLinearGradient(0, fy0, 0, fy1);
    fwg.addColorStop(0, 'rgba(255,255,255,0.35)'); fwg.addColorStop(1, 'rgba(120,125,135,0.25)');
    g.save(); V.polyPath(g, innerTop); g.clip(); g.fillStyle = fwg; g.fillRect(0, fy0 - 2, V.cssW, fy1 - fy0 + 30);
    g.restore();
    // floor
    const floor = V.rrPts(0, 0, V.W, V.D, V.cornerR, 0, 12);
    V.polyPath(g, floor); g.fillStyle = '#e6e8eb'; g.fill();
    g.save(); V.polyPath(g, floor); g.clip();
    V.polyPath(g, floor); g.strokeStyle = 'rgba(60,65,75,0.35)'; g.lineWidth = 6; g.filter = 'none'; g.stroke();
    g.restore();
  };
})();
