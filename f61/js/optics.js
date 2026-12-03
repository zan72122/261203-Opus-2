'use strict';
// f61 — optics: what the eyepiece does to the picture
// (slide askew / swap, defocus blur, glow, hidden focal planes, too much / too little light, disco)
(function () {
  const N = window.F61;
  const TAU = N.TAU, smooth = N.smooth, clamp = N.clamp, hash = N.hash;
  const O = (N.optics = {});
  let tmp = null, s1 = null, s2 = null, s3 = null;
  const A = {};

  O.init = function () {
    tmp = N.mkCanvas(8, 8); s1 = N.mkCanvas(8, 8); s2 = N.mkCanvas(8, 8); s3 = N.mkCanvas(8, 8);
    makePalisade();
    makeDust();
    A.bokeh = N.radialSprite(96, [[0, 'rgba(255,255,255,0.55)'], [0.78, 'rgba(255,255,255,0.7)'], [0.9, 'rgba(255,255,255,0.95)'], [1, 'rgba(255,255,255,0)']]);
    A.spot = N.radialSprite(128, [[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,0.45)'], [1, 'rgba(255,255,255,0)']]);
    A.tint = {};
  };
  function fit(c, w, h) { if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); } }
  function tinted(col) {
    const k = col.join(',');
    if (A.tint[k]) return A.tint[k];
    const c = N.mkCanvas(96, 96), g = c.getContext('2d');
    g.drawImage(A.bokeh, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = N.rgba(col); g.fillRect(0, 0, 96, 96);
    A.tint[k] = c;
    return c;
  }

  // ------------------------------------------------------------ hidden layer assets
  // palisade cells seen from above: round cells ringed with chloroplasts
  function makePalisade() {
    const n = 8, sp = 28, Pd = n * sp, px = 512, c = N.mkCanvas(px, px), g = c.getContext('2d');
    g.fillStyle = '#eef6d2'; g.fillRect(0, 0, px, px);
    g.scale(px / Pd, px / Pd);
    const cells = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i + 0.5 + (j % 2) * 0.5 + (hash(i, j, 501) - 0.5) * 0.25) * sp, y = (j + 0.5 + (hash(i, j, 502) - 0.5) * 0.25) * sp * 0.98;
      cells.push([x, y, 11.2 * (0.9 + 0.2 * hash(i, j, 503)), hash(i, j, 504)]);
    }
    for (const ox of [-Pd, 0, Pd]) for (const oy of [-Pd, 0, Pd]) for (const q of cells) {
      const x = q[0] + ox, y = q[1] + oy, r = q[2];
      if (x < -r * 2 || x > Pd + r * 2 || y < -r * 2 || y > Pd + r * 2) continue;
      const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
      gr.addColorStop(0, '#f6ffdc'); gr.addColorStop(0.75, '#cbe9a2'); gr.addColorStop(1, '#93c96a');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(70,110,45,0.75)'; g.lineWidth = 0.9; g.stroke();
      const m = 11;
      for (let k = 0; k < m; k++) {
        const a = (k / m) * TAU + q[3] * 2, rr = r * 0.74;
        const bx = x + Math.cos(a) * rr, by = y + Math.sin(a) * rr;
        const bg = g.createRadialGradient(bx - 0.6, by - 0.6, 0.2, bx, by, 2.4);
        bg.addColorStop(0, '#d9ff9c'); bg.addColorStop(0.5, '#5fb83c'); bg.addColorStop(1, '#2e7d26');
        g.fillStyle = bg;
        g.beginPath(); g.ellipse(bx, by, 2.5, 1.7, a + Math.PI / 2, 0, TAU); g.fill();
      }
      // nucleus
      g.fillStyle = 'rgba(150,170,120,0.45)';
      g.beginPath(); g.ellipse(x + (q[3] - 0.5) * r * 0.5, y + 0.2 * r, 2.6, 2.1, 0, 0, TAU); g.fill();
    }
    A.pali = N.leaf.mips(c);
    A.paliPeriod = Pd;
  }
  // fluffy dust on the cover glass
  function makeDust() {
    A.dust = [];
    for (let s = 0; s < 3; s++) {
      const sz = 256, c = N.mkCanvas(sz, sz), g = c.getContext('2d');
      const rnd = N.mulberry(900 + s);
      g.translate(sz / 2, sz / 2);
      const core = g.createRadialGradient(0, 0, 0, 0, 0, sz * 0.22);
      core.addColorStop(0, 'rgba(120,110,100,0.35)'); core.addColorStop(1, 'rgba(120,110,100,0)');
      g.fillStyle = core; g.beginPath(); g.arc(0, 0, sz * 0.22, 0, TAU); g.fill();
      g.lineCap = 'round';
      for (let k = 0; k < 70; k++) {
        let a = rnd() * TAU, r = rnd() * sz * 0.08;
        let x = Math.cos(a) * r, y = Math.sin(a) * r;
        g.beginPath(); g.moveTo(x, y);
        const len = sz * (0.12 + 0.28 * rnd()), steps = 10;
        let dir = a + (rnd() - 0.5);
        for (let q = 0; q < steps; q++) {
          dir += (rnd() - 0.5) * 0.9;
          x += Math.cos(dir) * len / steps; y += Math.sin(dir) * len / steps;
          g.lineTo(x, y);
        }
        const dk = rnd();
        g.strokeStyle = dk < 0.3 ? 'rgba(70,60,55,0.55)' : 'rgba(150,140,130,0.45)';
        g.lineWidth = 0.6 + rnd() * 1.4;
        g.stroke();
      }
      A.dust.push(c);
    }
  }

  // ------------------------------------------------------------ the pipeline
  // all drawing happens inside the eyepiece box (device px), clip already set by the caller
  O.xform = function (ctx, cv, box, V, xf) {
    if (!xf) return;
    fit(tmp, box.w, box.h);
    const tg = tmp.getContext('2d');
    tg.globalCompositeOperation = 'copy';
    tg.drawImage(cv, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
    tg.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = xf.edge ? '#e7e3d6' : xf.swap ? '#d8cdb8' : '#121317';
    ctx.fillRect(box.x, box.y, box.w, box.h);
    const cx = V.cx * V.rs, cy = V.cy * V.rs;
    ctx.translate(cx + xf.dx * V.rs, cy + xf.dy * V.rs);
    ctx.rotate(xf.rot);
    ctx.translate(-cx, -cy);
    ctx.drawImage(tmp, 0, 0, box.w, box.h, box.x, box.y, box.w, box.h);
    if (xf.edge) {
      // the slide sits crooked: its edge shows inside the field
      const sg = xf.rot >= 0 ? 1 : -1, R = V.rEye * V.rs, ex = cx - sg * R * 0.58;
      const x0 = sg > 0 ? ex - R * 3 : ex, w = R * 3;
      ctx.fillStyle = 'rgba(232,229,218,0.93)';
      ctx.fillRect(x0, cy - R * 3, w, R * 6);
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(ex - 2 * V.rs, cy - R * 3, 4 * V.rs, R * 6);
      ctx.fillStyle = 'rgba(110,120,125,0.55)'; ctx.fillRect(ex + sg * 3 * V.rs - V.rs, cy - R * 3, 2.5 * V.rs, R * 6);
    }
    ctx.restore();
  };

  // defocus blur by down- and up-sampling; glow reuses the soft copy
  O.blur = function (ctx, cv, box, amt, glow) {
    if (amt < 0.015 && glow < 0.01) return;
    const w1 = Math.max(4, Math.ceil(box.w / 4)), h1 = Math.max(4, Math.ceil(box.h / 4));
    const w2 = Math.max(2, Math.ceil(w1 / 4)), h2 = Math.max(2, Math.ceil(h1 / 4));
    fit(s1, w1, h1); fit(s2, w2, h2); fit(s3, w1, h1);
    const g1 = s1.getContext('2d'), g2 = s2.getContext('2d'), g3 = s3.getContext('2d');
    g1.imageSmoothingQuality = 'high';
    g1.globalCompositeOperation = 'copy'; g1.drawImage(cv, box.x, box.y, box.w, box.h, 0, 0, w1, h1);
    g2.globalCompositeOperation = 'copy'; g2.drawImage(s1, 0, 0, w1, h1, 0, 0, w2, h2);
    g3.globalCompositeOperation = 'copy'; g3.drawImage(s2, 0, 0, w2, h2, 0, 0, w1, h1);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const a1 = Math.min(1, amt * 2.4), a2 = smooth(0.3, 1, amt);
    if (a1 > 0.01) { ctx.globalAlpha = a1; ctx.drawImage(s1, 0, 0, w1, h1, box.x, box.y, box.w, box.h); }
    if (a2 > 0.01) { ctx.globalAlpha = a2; ctx.drawImage(s3, 0, 0, w1, h1, box.x, box.y, box.w, box.h); }
    if (glow > 0.01) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = glow;
      ctx.drawImage(s3, 0, 0, w1, h1, box.x, box.y, box.w, box.h);
    }
    ctx.restore();
  };

  // deeper focal plane in the leaf: the palisade layer under the skin
  O.drawDeep = function (ctx, V, z, P, a) {
    if (a < 0.01) return;
    const Sx = V.k0 * Math.exp(z), th = V.theta, T = N.leaf.target;
    const chain = A.pali, per = A.paliPeriod;
    // device px per tile px for the largest mip
    let m = V.rs * Sx * (per / chain[0].width), img = chain[0];
    for (const c of chain) { const mm = V.rs * Sx * (per / c.width); if (mm >= 0.75 || c === chain[chain.length - 1]) { img = c; m = mm; if (mm >= 0.75) break; } }
    const cs = Math.cos(th), sn = Math.sin(th);
    const rT = [cs * T[0] - sn * T[1], sn * T[0] + cs * T[1]];
    const e = V.rs * (V.cx - Sx * P[0] - Sx * rT[0]), f = V.rs * (V.cy - Sx * P[1] - Sx * rT[1]);
    ctx.save();
    ctx.globalAlpha = a * 0.96;
    ctx.setTransform(m * cs, m * sn, -m * sn, m * cs, e, f);
    // the visible box, mapped back into pattern pixels
    const R = (Math.hypot(V.W, V.H) * V.rs) / m;
    const cxp = (cs * (V.cx * V.rs - e) + sn * (V.cy * V.rs - f)) / m, cyp = (-sn * (V.cx * V.rs - e) + cs * (V.cy * V.rs - f)) / m;
    ctx.fillStyle = N.leaf.pat(ctx, img);
    ctx.fillRect(cxp - R, cyp - R, 2 * R, 2 * R);
    ctx.restore();
  };

  // shallower focal plane: fluff on the cover glass
  const DUST = [[-0.4, -0.22, 0.5, 0], [0.36, 0.3, 0.36, 1], [0.12, -0.52, 0.22, 2], [-0.12, 0.5, 0.17, 0], [0.55, -0.12, 0.12, 2]];
  O.drawSurf = function (ctx, V, a, t) {
    if (a < 0.01) return;
    const R = V.rEye;
    ctx.save();
    for (const d of DUST) {
      const x = V.cx + d[0] * R + Math.sin(t * 0.2 + d[0] * 9) * R * 0.01, y = V.cy + d[1] * R;
      const s = d[2] * R;
      ctx.save();
      ctx.translate(x, y); ctx.rotate(t * 0.03 + d[1] * 5);
      ctx.globalAlpha = a * 0.95;
      ctx.drawImage(A.dust[d[3]], -s, -s, 2 * s, 2 * s);
      if (a < 0.8) { ctx.globalAlpha = (1 - a) * a * 0.9; ctx.drawImage(A.dust[d[3]], -s * 1.25, -s * 1.25, 2.5 * s, 2.5 * s); }
      ctx.restore();
    }
    ctx.restore();
  };

  // luminous things far out of focus turn into soft coloured discs
  O.drawBokeh = function (ctx, V, amt, t, pal) {
    if (amt < 0.02) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 14; k++) {
      const a = hash(k, 1, 611) * TAU + t * 0.05 * (hash(k, 2, 611) - 0.5), r = Math.sqrt(hash(k, 3, 611)) * V.rEye * 0.85;
      const x = V.cx + Math.cos(a) * r, y = V.cy + Math.sin(a) * r;
      const s = V.rEye * (0.08 + 0.12 * hash(k, 4, 611)) * (0.5 + amt);
      ctx.globalAlpha = 0.16 * amt;
      ctx.drawImage(tinted(pal[k % pal.length]), x - s, y - s, 2 * s, 2 * s);
    }
    ctx.restore();
  };

  O.exposure = function (ctx, V, box, o) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (o.dark > 0.005) {
      // never a full blackout: a dim, night-blue view keeps shapes faintly visible
      ctx.fillStyle = 'rgba(6,8,24,' + Math.min(0.85, o.dark * 0.86) + ')';
      ctx.fillRect(box.x, box.y, box.w, box.h);
    }
    if (o.white > 0.005) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255,248,230,' + 0.5 * o.white + ')';
      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgba(255,253,246,' + 0.8 * o.white + ')';
      ctx.fillRect(box.x, box.y, box.w, box.h);
      const cx = V.cx * V.rs, cy = V.cy * V.rs, R = V.rEye * V.rs * 1.1;
      ctx.globalAlpha = o.white;
      ctx.drawImage(A.spot, cx - R, cy - R, 2 * R, 2 * R);
    }
    ctx.restore();
  };

  // flicking the lamp on and off quickly: a little party
  const DCOL = [[255, 80, 160], [80, 200, 255], [255, 220, 60], [120, 255, 120], [190, 110, 255], [255, 140, 60]];
  O.drawDisco = function (ctx, V, amt, t) {
    if (amt <= 0) return;
    const a = Math.min(1, amt / 0.6);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < DCOL.length; k++) {
      const ang = t * (1.6 + k * 0.23) + k * 1.05, r = V.rEye * (0.35 + 0.25 * Math.sin(t * 1.3 + k));
      const x = V.cx + Math.cos(ang) * r, y = V.cy + Math.sin(ang * 1.1) * r, s = V.rEye * 0.5;
      ctx.globalAlpha = 0.33 * a * (0.6 + 0.4 * Math.sin(t * 9 + k * 2));
      ctx.drawImage(tinted(DCOL[k]), x - s, y - s, 2 * s, 2 * s);
    }
    // mirror-ball speckles
    ctx.fillStyle = '#fff';
    for (let k = 0; k < 40; k++) {
      const ang = hash(k, 9, 71) * TAU + t * 0.9, r = Math.sqrt(hash(k, 8, 71)) * V.rEye;
      ctx.globalAlpha = a * 0.7 * Math.max(0, Math.sin(t * 6 + k));
      ctx.beginPath(); ctx.arc(V.cx + Math.cos(ang) * r, V.cy + Math.sin(ang) * r, 2.5, 0, TAU); ctx.fill();
    }
    ctx.restore();
  };

  // little celebrations when something is fixed
  O.drawFx = function (ctx, V, fx, t) {
    const star = N.cells.A.star;
    const ring = (amt, col, n, rr) => {
      if (amt <= 0) return;
      const p = 1 - amt;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU + p * 1.6, r = V.rEye * (rr + 0.12 * p);
        const s = 26 * Math.sin(Math.PI * Math.min(1, p * 1.4 + 0.05));
        ctx.globalAlpha = Math.min(1, amt * 1.5);
        ctx.drawImage(star, V.cx + Math.cos(a) * r - s, V.cy + Math.sin(a) * r - s, 2 * s, 2 * s);
      }
      if (col) {
        ctx.strokeStyle = N.rgba(col, 0.5 * amt);
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.arc(V.cx, V.cy, V.rEye * (0.9 + 0.1 * p), 0, TAU); ctx.stroke();
      }
      ctx.restore();
    };
    ring(fx.pin, [255, 250, 220], 10, 0.82);
    ring(fx.clean, [200, 240, 255], 14, 0.5);
    ring(fx.clack, [255, 230, 180], 8, 0.7);
    ring(fx.light, [255, 240, 170], 12, 0.62);
  };
})();
