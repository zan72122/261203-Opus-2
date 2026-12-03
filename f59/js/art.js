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

  A.makeMagnet = function (s) {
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
      tg.addColorStop(0, '#ef6a6e');
      tg.addColorStop(0.5, '#cf3036');
      tg.addColorStop(1, '#8c1016');
      g.fillStyle = tg;
      g.fill();
    }
    // back-top edge highlight
    g.setTransform(s, 0, 0, -s * ce, ax, ay - (M.th / 2) * se * s);
    g.beginPath(); g.arc(0, M.zA, M.ro - 0.002, Math.PI * 0.92, Math.PI * 0.08, true);
    g.strokeStyle = 'rgba(255,190,190,0.55)'; g.lineWidth = 0.003; g.stroke();
    // front face
    g.setTransform(s, 0, 0, -s * ce, ax, ay + (M.th / 2) * se * s);
    g.lineCap = 'butt'; g.lineJoin = 'round';
    const strokes = [
      [M.wl, '#7d0c12', 0, 0],
      [M.wl * 0.9, '#a3121a', 0, 0],
      [M.wl * 0.7, '#c21c25', -0.002, 0.001],
      [M.wl * 0.46, '#d8333b', -0.005, 0.002],
      [M.wl * 0.22, '#ea5f64', -0.009, 0.003],
      [M.wl * 0.07, 'rgba(255,215,215,0.85)', -0.012, 0.004],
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
    g.fillStyle = 'rgba(40,0,0,0.55)';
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
    A.magnet = { c, ax, ay, s };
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
