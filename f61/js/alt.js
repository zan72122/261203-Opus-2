'use strict';
// f61 — other things to put under the microscope:
// a hair, grains of sugar, and (by pressing a finger on the glass) a fingerprint
(function () {
  const N = window.F61;
  const TAU = N.TAU, smooth = N.smooth, clamp = N.clamp, hash = N.hash;
  const AL = (N.alt = {});
  const A = {};
  let kA0 = 0.01;

  AL.view = function (z) { return { S: kA0 * Math.exp(z), P: [0, 0] }; };
  AL.layout = function (V) { kA0 = Math.min(V.W * 0.78, V.H * 1.15) / 75000; AL.kA0 = kA0; };

  // ------------------------------------------------------------ shared pieces
  const SPEC = [[255, 60, 60], [255, 160, 40], [255, 240, 60], [80, 230, 90], [60, 200, 255], [90, 110, 255], [200, 90, 255]];
  const spec = (i) => SPEC[((i % SPEC.length) + SPEC.length) % SPEC.length];
  function spectral(ctx, x0, y0, x1, y1, a, ph) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    const n = SPEC.length, o = ((ph | 0) % n + n) % n;
    for (let k = 0; k <= 8; k++) { const c = SPEC[(k + o) % n]; g.addColorStop(k / 8, N.rgba(c, a)); }
    return g;
  }
  function brightField(ctx, V, a, tint) {
    if (a <= 0) return;
    const R = V.rEye * 1.15;
    const g = ctx.createRadialGradient(V.cx - R * 0.12, V.cy - R * 0.16, R * 0.05, V.cx, V.cy, R);
    g.addColorStop(0, tint ? tint[0] : '#fbf8ee'); g.addColorStop(0.65, tint ? tint[1] : '#ede6d4'); g.addColorStop(1, tint ? tint[2] : '#cfc5ad');
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = g; ctx.fillRect(0, 0, V.W, V.H); ctx.restore();
  }
  AL.brightField = brightField;
  function table(ctx, V, z) {
    const c = N.leaf.tableCanvas(V), f = Math.exp(z);
    ctx.drawImage(c, V.cx - V.cx * f, V.cy - V.cy * f, V.W * f, V.H * f);
  }
  // the glass slide, with a little drawing on its frosted end (no words)
  function slide(ctx, V, S, w) {
    ctx.save();
    ctx.translate(V.cx, V.cy); ctx.rotate(-0.035); ctx.scale(S, S);
    const W = 75000, H = 25000, r = 900;
    ctx.fillStyle = 'rgba(60,40,20,0.22)';
    rrect(ctx, -W / 2 + 500, -H / 2 + 700, W, H, r); ctx.fill();
    ctx.fillStyle = 'rgba(225,245,245,0.28)';
    rrect(ctx, -W / 2, -H / 2, W, H, r); ctx.fill();
    ctx.fillStyle = 'rgba(250,250,246,0.92)';
    rrect(ctx, -W / 2 + 600, -H / 2 + 600, 17000, H - 1200, r * 0.6); ctx.fill();
    // doodle on the label
    ctx.save(); ctx.translate(-W / 2 + 9100, 0); ctx.scale(9000, 9000);
    ctx.lineWidth = 0.08; ctx.lineCap = 'round';
    if (w === 'hair') { ctx.strokeStyle = '#7b4a26'; ctx.beginPath(); for (let k = 0; k <= 30; k++) { const u = k / 30; const x = (u - 0.5) * 1.4, y = Math.sin(u * 9) * 0.25; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke(); }
    else { ctx.fillStyle = '#9fd3ff'; for (let k = 0; k < 3; k++) { ctx.save(); ctx.translate((k - 1) * 0.42, (k % 2) * 0.2 - 0.1); ctx.rotate(k * 0.5); ctx.fillRect(-0.15, -0.15, 0.3, 0.3); ctx.restore(); } }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2.2 / S;
    rrect(ctx, -W / 2, -H / 2, W, H, r); ctx.stroke();
    ctx.strokeStyle = 'rgba(90,130,130,0.35)'; ctx.lineWidth = 1.2 / S;
    rrect(ctx, -W / 2 + 350, -H / 2 + 350, W - 700, H - 700, r * 0.7); ctx.stroke();
    // cover glass
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1.5 / S;
    ctx.strokeRect(-11000, -11000, 22000, 22000);
    ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fillRect(-11000, -11000, 22000, 22000);
    ctx.restore();
  }
  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  // sparkles that live on the specimen (world coords)
  const SPK = [];
  function sparkle(x, y, s, life) { if (SPK.length < 60) SPK.push({ x, y, s, t: 0, life: life || 0.9, rot: Math.random() }); }
  function drawSparkles(ctx, V, view, dt) {
    const star = N.cells.A.star;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let k = SPK.length - 1; k >= 0; k--) {
      const s = SPK[k];
      s.t += dt;
      if (s.t > s.life) { SPK.splice(k, 1); continue; }
      const p = s.t / s.life, a = Math.sin(Math.PI * p);
      const x = V.cx + (s.x - view.P[0]) * view.S, y = V.cy + (s.y - view.P[1]) * view.S, sz = s.s * (0.4 + 0.6 * a);
      ctx.globalAlpha = a;
      ctx.save(); ctx.translate(x, y); ctx.rotate(s.rot + p); ctx.drawImage(star, -sz, -sz, 2 * sz, 2 * sz); ctx.restore();
    }
    ctx.restore();
  }
  AL.clearFx = function () { SPK.length = 0; wig = null; };

  // ============================================================ HAIR
  const HW2 = 35; // half width (µm)
  const HAIR = (() => {
    const step = 100, n = 200, a0 = -0.45, pts = new Array(2 * n + 1);
    const kap = (s) => (0.00012 * Math.sin(s / 4300 + 1.0) + 0.00008 * Math.sin(s / 1900 + 0.3)) * smooth(800, 2600, Math.abs(s));
    pts[n] = [0, 0, a0, 0];
    for (const dir of [1, -1]) {
      let x = 0, y = 0, a = a0;
      for (let k = 1; k <= n; k++) {
        const s = dir * k * step;
        a += kap(s) * step * dir;
        x += Math.cos(a) * step * dir; y += Math.sin(a) * step * dir;
        pts[n + dir * k] = [x, y, a, s];
      }
    }
    return pts;
  })();
  const HA = HAIR[200][2];
  let wig = null;
  function hairLine(ctx, V, S, t, alpha) {
    if (alpha <= 0) return;
    const lw = Math.max(1.1, 2 * HW2 * S);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const pth = new Path2D();
    let first = true;
    for (const p of HAIR) {
      let x = p[0], y = p[1];
      if (wig) {
        const d = p[3] - wig.s0, tt = wig.t;
        const off = wig.amp * Math.sin(d / 1600 * TAU - tt * 9) * Math.exp(-Math.abs(d) / 7000) * Math.exp(-tt * 1.8);
        x += -Math.sin(p[2]) * off; y += Math.cos(p[2]) * off;
      }
      const sx = V.cx + x * S, sy = V.cy + y * S;
      if (first) { pth.moveTo(sx, sy); first = false; } else pth.lineTo(sx, sy);
    }
    ctx.strokeStyle = 'rgba(30,18,8,0.25)'; ctx.lineWidth = lw * 1.5 + 1;
    ctx.save(); ctx.translate(lw * 0.25 + 0.6, lw * 0.35 + 0.8); ctx.stroke(pth); ctx.restore();
    ctx.strokeStyle = '#3a2313'; ctx.lineWidth = lw; ctx.stroke(pth);
    if (lw > 2.2) {
      ctx.save(); ctx.translate(-lw * 0.16, -lw * 0.2);
      ctx.strokeStyle = 'rgba(214,164,112,0.65)'; ctx.lineWidth = lw * 0.26; ctx.stroke(pth);
      ctx.restore();
    }
    ctx.restore();
  }
  function hairBand(ctx, V, S, t, alpha, o) {
    if (alpha <= 0) return;
    const R = V.rEye * 1.12 / S;
    const s0 = -R, s1 = R;
    const u0 = -HW2, u1 = HW2;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(V.cx, V.cy); ctx.scale(S, S); ctx.rotate(HA);
    // shadow on the glass
    ctx.fillStyle = 'rgba(60,40,20,0.15)';
    ctx.fillRect(s0, u0 + 3, s1 - s0, u1 - u0 + 4);
    // body
    const g = ctx.createLinearGradient(0, u0, 0, u1);
    g.addColorStop(0, '#21120a'); g.addColorStop(0.1, '#4a2b16'); g.addColorStop(0.3, '#86552f'); g.addColorStop(0.45, '#a3713f');
    g.addColorStop(0.6, '#7c4d2b'); g.addColorStop(0.86, '#45280f'); g.addColorStop(1, '#1f1108');
    ctx.fillStyle = g;
    ctx.fillRect(s0, u0, s1 - s0, u1 - u0);
    ctx.save();
    ctx.beginPath(); ctx.rect(s0, u0, s1 - s0, u1 - u0); ctx.clip();
    // highlight stripe
    const hg = ctx.createLinearGradient(0, -24, 0, -10);
    hg.addColorStop(0, 'rgba(255,226,180,0)'); hg.addColorStop(0.5, 'rgba(255,226,180,0.32)'); hg.addColorStop(1, 'rgba(255,226,180,0)');
    ctx.fillStyle = hg; ctx.fillRect(s0, -24, s1 - s0, 14);
    // medulla (the soft core), with tiny bubbles
    if (S > 0.4 && S < 9) {
      for (let c = Math.floor(s0 / 25) - 1; c <= Math.ceil(s1 / 25); c++) {
        if (hash(c, 1, 41) > 0.72) continue;
        const len = 8 + 16 * hash(c, 2, 41), sc = c * 25 + hash(c, 3, 41) * 8, uc = (hash(c, 4, 41) - 0.5) * 3;
        ctx.fillStyle = 'rgba(48,26,12,' + 0.38 * (1 - smooth(2.5, 9, S)) + ')';
        ctx.beginPath(); ctx.ellipse(sc, uc, len / 2, 3.2, 0, 0, TAU); ctx.fill();
        if (S > 3 && S < 9) { ctx.fillStyle = 'rgba(255,236,210,0.28)'; ctx.beginPath(); ctx.ellipse(sc + len * 0.15, uc - 0.6, len * 0.12, 0.9, 0, 0, TAU); ctx.fill(); }
      }
    }
    // pigment granules
    if (S > 1.3 && S < 18) {
      ctx.fillStyle = 'rgba(40,20,8,' + 0.45 * (1 - smooth(6, 18, S)) + ')';
      const cs = 4;
      for (let c = Math.floor(s0 / cs); c <= Math.ceil(s1 / cs); c++) {
        for (let q = 0; q < 2; q++) {
          const sx = c * cs + hash(c, q, 51) * cs, ux = (hash(c, q, 52) - 0.5) * 58;
          ctx.beginPath(); ctx.ellipse(sx, ux, 1.2, 0.45, (hash(c, q, 53) - 0.5) * 0.4, 0, TAU); ctx.fill();
        }
      }
    }
    // cuticle scales (like roof tiles), visible once they are a few pixels apart
    const sp = 6, va = smooth(4.2, 8.5, sp * S);
    if (va > 0.03) {
      const k0 = Math.floor(s0 / sp) - 2, k1 = Math.ceil(s1 / sp) + 2;
      // far away there are hundreds of tiny scales: fewer points, no shading, one path
      const dense = k1 - k0 > 70;
      const nU = dense ? 8 : 26;
      const edge = (k) => {
        const pts = [];
        const sk = k * sp + (hash(k, 0, 31) - 0.5) * 1.6;
        for (let i = 0; i <= nU; i++) {
          const u = u0 - 1 + ((u1 - u0 + 2) * i) / nU;
          pts.push([sk + 0.9 * Math.sin(u * 0.22 + k * 1.7) + 0.6 * Math.sin(u * 0.53 + k) + 0.16 * u, u]);
        }
        return pts;
      };
      const NG = 4, groups = [];
      for (let m = 0; m < NG; m++) groups.push(new Path2D());
      const all = new Path2D();
      let prev = edge(k0);
      for (let k = k0; k <= k1; k++) {
        const e = k === k0 ? prev : edge(k);
        const p = groups[((k % NG) + NG) % NG];
        e.forEach((q, i) => { if (i) { p.lineTo(q[0], q[1]); all.lineTo(q[0], q[1]); } else { p.moveTo(q[0], q[1]); all.moveTo(q[0], q[1]); } });
        if (!dense && k > k0) {
          // shingle shading between two edges
          const x0 = prev[nU >> 1][0], x1 = e[nU >> 1][0];
          const sg = ctx.createLinearGradient(x0, 0, x1, 0);
          sg.addColorStop(0, 'rgba(255,228,190,' + 0.2 * va + ')'); sg.addColorStop(0.35, 'rgba(255,228,190,0)'); sg.addColorStop(1, 'rgba(25,12,4,' + 0.22 * va + ')');
          ctx.fillStyle = sg;
          ctx.beginPath();
          prev.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
          for (let i = e.length - 1; i >= 0; i--) ctx.lineTo(e[i][0], e[i][1]);
          ctx.closePath(); ctx.fill();
          // fine striations on big scales
          if (S > 14) {
            ctx.strokeStyle = 'rgba(255,230,200,' + 0.06 * va + ')'; ctx.lineWidth = 0.12;
            ctx.beginPath();
            for (let u = -34; u <= 34; u += 1.7) { ctx.moveTo(x0 + 0.4, u); ctx.lineTo(x1 - 0.5, u + 0.2); }
            ctx.stroke();
          }
        }
        // twinkles along the edges
        if (S > 2.5 && hash(k, Math.floor(t * 1.3), 5) < 0.12) {
          const ph = (t * 1.3) % 1, uu = (hash(k, Math.floor(t * 1.3), 6) - 0.5) * 60;
          const q = e[Math.round(((uu - u0 + 1) / (u1 - u0 + 2)) * nU)] || e[0];
          twk.push([q[0], q[1], Math.sin(Math.PI * ph) * (o.rainbow > 0.3 ? 1 : 0.6)]);
        }
        prev = e;
      }
      ctx.lineJoin = 'round';
      const lw = clamp(0.42 * S, 0.9, 4.5) / S;
      ctx.save(); ctx.translate(0.5, 0);
      ctx.strokeStyle = 'rgba(30,14,4,' + 0.42 * va + ')'; ctx.lineWidth = lw * 1.3; ctx.stroke(all);
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,226,186,' + 0.6 * va + ')'; ctx.lineWidth = lw; ctx.stroke(all);
      if (o.rainbow > 0.01) {
        // thin-film colours: rainbow bands that follow each scale's edge
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const bw = Math.min(0.7, 3.6 / Math.max(S, 1e-3) + 0.2);
        for (let q = 0; q < 4; q++) {
          ctx.translate(-bw, 0);
          for (let m = 0; m < NG; m++) {
            ctx.strokeStyle = N.rgba(spec(q * 2 + m * 3), 0.22 * o.rainbow * va);
            ctx.lineWidth = bw * 1.25;
            ctx.stroke(groups[m]);
          }
        }
        ctx.restore();
      }
    }
    ctx.restore(); // clip
    // outline
    ctx.strokeStyle = 'rgba(20,10,4,0.6)'; ctx.lineWidth = Math.max(0.6, 1.2 / S);
    ctx.beginPath(); ctx.moveTo(s0, u0); ctx.lineTo(s1, u0); ctx.moveTo(s0, u1); ctx.lineTo(s1, u1); ctx.stroke();
    ctx.restore();
  }
  const twk = [];
  function drawTwinkles(ctx, V, S, ang, scale) {
    if (!twk.length) return;
    const star = N.cells.A.star, c = Math.cos(ang), s = Math.sin(ang);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const q of twk) {
      const x = V.cx + (c * q[0] - s * q[1]) * S, y = V.cy + (s * q[0] + c * q[1]) * S, sz = scale * q[2];
      if (sz < 1) continue;
      ctx.globalAlpha = Math.min(1, q[2]);
      ctx.drawImage(star, x - sz, y - sz, 2 * sz, 2 * sz);
    }
    ctx.restore();
    twk.length = 0;
  }

  // ============================================================ SUGAR
  const GR = (() => {
    const rnd = N.mulberry(4242), out = [{ x: 0, y: 0, s: 520, r: 0.32 }];
    for (let t = 0; out.length < 11 && t < 400; t++) {
      const x = (rnd() - 0.5) * 15000, y = (rnd() - 0.5) * 11000;
      if (Math.hypot(x, y) < 1800) continue;
      if (out.some((g) => Math.hypot(g.x - x, g.y - y) < 1400)) continue;
      out.push({ x, y, s: 330 + rnd() * 320, r: rnd() * TAU });
    }
    return out;
  })();
  const PITCH = 0.55;
  // cube corners, projected (yaw then a fixed tilt towards the viewer)
  function cubeProj(g) {
    const h = g.s / 2, cy = Math.cos(g.r), sy = Math.sin(g.r), cp = Math.cos(PITCH), sp = Math.sin(PITCH);
    const P = [];
    for (const z of [h, -h]) for (const [x, y] of [[-h, -h], [h, -h], [h, h], [-h, h]]) {
      const X = cy * x - sy * y, Y = sy * x + cy * y;
      P.push([X, Y * cp - z * sp, Y * sp + z * cp]);
    }
    return P; // 0-3 top (z=+h), 4-7 bottom
  }
  const FACES = [[0, 1, 2, 3], [3, 2, 6, 7], [2, 1, 5, 6], [1, 0, 4, 5], [0, 3, 7, 4]];
  function crystal(ctx, V, g, S, o, t, detail) {
    const P = cubeProj(g);
    const X = (p) => V.cx + (g.x + p[0]) * S, Y = (p) => V.cy + (g.y + p[1]) * S;
    const px = g.s * S;
    ctx.save();
    // soft shadow
    ctx.fillStyle = 'rgba(70,60,40,0.14)';
    ctx.beginPath(); ctx.ellipse(X([0, 0]) + px * 0.08, Y([0, 0]) + px * 0.18, px * 0.62, px * 0.5, 0, 0, TAU); ctx.fill();
    const cols = ['rgba(250,253,255,0.86)', 'rgba(214,234,248,0.8)', 'rgba(188,216,238,0.8)', 'rgba(200,226,244,0.8)', 'rgba(220,238,250,0.8)'];
    const sil = new Path2D();
    for (let f = 0; f < FACES.length; f++) {
      const F = FACES[f];
      // facing the viewer?
      const a = P[F[0]], b = P[F[1]], c = P[F[2]];
      const cz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (cz <= 0) continue;
      ctx.beginPath();
      F.forEach((i, k) => (k ? ctx.lineTo(X(P[i]), Y(P[i])) : ctx.moveTo(X(P[i]), Y(P[i]))));
      ctx.closePath();
      const gg = ctx.createLinearGradient(X(P[F[0]]), Y(P[F[0]]), X(P[F[2]]), Y(P[F[2]]));
      gg.addColorStop(0, cols[f]); gg.addColorStop(1, f === 0 ? 'rgba(232,244,252,0.8)' : 'rgba(160,196,226,0.75)');
      ctx.fillStyle = gg; ctx.fill();
      sil.moveTo(X(P[F[0]]), Y(P[F[0]]));
      for (let k = 1; k < 4; k++) sil.lineTo(X(P[F[k]]), Y(P[F[k]]));
      sil.closePath();
      if (detail) {
        // inner reflections
        ctx.save(); ctx.clip();
        ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = Math.max(1, px * 0.012);
        const m = (i, j, u) => [X(P[i]) + (X(P[j]) - X(P[i])) * u, Y(P[i]) + (Y(P[j]) - Y(P[i])) * u];
        for (const u of [0.2, 0.33]) { const p0 = m(F[0], F[3], u), p1 = m(F[1], F[2], u); ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke(); }
        ctx.restore();
      }
    }
    // edges
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(46,66,92,0.78)'; ctx.lineWidth = Math.max(1, px * 0.022);
    ctx.stroke(sil);
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = Math.max(0.6, px * 0.007);
    ctx.stroke(sil);
    // rainbow fringes and a fan of light when the lamp is strong
    if (o.prism > 0.01) {
      // on the bright field, colours are laid down like ink (multiply) so they stay vivid
      ctx.globalCompositeOperation = 'multiply';
      const cx = X([0, 0]), cy = Y([0, 0]);
      for (let k = 0; k < SPEC.length; k++) {
        ctx.save(); ctx.translate((k - 3) * px * 0.007, (k - 3) * px * 0.005);
        ctx.strokeStyle = N.rgba(SPEC[k], 0.5 * o.prism); ctx.lineWidth = Math.max(1.2, px * 0.014);
        ctx.stroke(sil); ctx.restore();
      }
      const ang = -0.35, wb = 0.05, L0 = px * 0.3, L1 = px * 3.6;
      const ox = cx + px * 0.3, oy = cy - px * 0.05;
      for (let k = 0; k < SPEC.length; k++) {
        const a0 = ang + (k - 3.5) * wb, a1 = a0 + wb;
        const g = ctx.createRadialGradient(ox, oy, L0, ox, oy, L1);
        g.addColorStop(0, N.rgba(SPEC[k], 0.75 * o.prism)); g.addColorStop(0.7, N.rgba(SPEC[k], 0.55 * o.prism)); g.addColorStop(1, N.rgba(SPEC[k], 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(ox + Math.cos(a0) * L0 * 0.2, oy + Math.sin(a0) * L0 * 0.2);
        ctx.lineTo(ox + Math.cos(a0) * L1, oy + Math.sin(a0) * L1);
        ctx.lineTo(ox + Math.cos(a1) * L1, oy + Math.sin(a1) * L1);
        ctx.closePath(); ctx.fill();
      }
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255,255,255,' + 0.25 * o.prism + ')';
      ctx.beginPath(); ctx.arc(ox, oy, px * 0.06, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
    // corner glints
    if (detail) for (let k = 0; k < 4; k++) if (hash(k, Math.floor(t * 0.9 + g.r * 3), 77) < 0.35) twk2.push([X(P[k]), Y(P[k]), px * 0.09 * Math.sin(Math.PI * ((t * 0.9) % 1))]);
  }
  const twk2 = [];
  function grainDot(ctx, V, g, S, t) {
    const px = Math.max(2.2, g.s * S), x = V.cx + g.x * S, y = V.cy + g.y * S;
    ctx.save(); ctx.translate(x, y); ctx.rotate(g.r);
    ctx.fillStyle = 'rgba(60,50,40,0.25)'; ctx.fillRect(-px / 2 + 1, -px / 2 + 1.5, px, px);
    ctx.fillStyle = 'rgba(250,253,255,0.95)'; ctx.fillRect(-px / 2, -px / 2, px, px);
    ctx.strokeStyle = 'rgba(120,150,180,0.7)'; ctx.lineWidth = Math.max(0.6, px * 0.08); ctx.strokeRect(-px / 2, -px / 2, px, px);
    ctx.restore();
    const tw = hash(Math.floor(t * 0.8 + g.r * 5), 3, Math.round(g.s));
    if (tw < 0.4) twk2.push([x, y, Math.max(5, px * 0.9) * Math.sin(Math.PI * ((t * 0.8 + g.r * 5) % 1))]);
  }
  // growth steps on the top face
  function terraces(ctx, V, g, S, o, a) {
    if (a <= 0) return;
    const P = cubeProj(g);
    const X = (p, f) => V.cx + (g.x + p[0] * f) * S, Y = (p, f) => V.cy + (g.y + p[1] * f) * S;
    // the top face centre
    const cx = (P[0][0] + P[1][0] + P[2][0] + P[3][0]) / 4, cy = (P[0][1] + P[1][1] + P[2][1] + P[3][1]) / 4;
    const Q = [0, 1, 2, 3].map((i) => [P[i][0] - cx, P[i][1] - cy]);
    const R = V.rEye * 1.2;
    ctx.save();
    ctx.globalAlpha = a;
    // base fill so the face covers the view
    ctx.fillStyle = '#eef6fb'; ctx.fillRect(0, 0, V.W, V.H);
    ctx.translate(V.cx + (g.x + cx) * S - V.cx, V.cy + (g.y + cy) * S - V.cy);
    ctx.lineJoin = 'round';
    for (let k = 0; k < 40; k++) {
      const f = Math.pow(0.9, k) * (1 - 0.02 * hash(k, 1, 88));
      const pts = Q.map((q) => [V.cx + q[0] * f * S, V.cy + q[1] * f * S]);
      const big = Math.hypot(pts[0][0] - V.cx, pts[0][1] - V.cy);
      if (big > R * 6) continue;
      if (big < 3) break;
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath();
      const sh = 0.08 + 0.08 * hash(k, 2, 88);
      ctx.fillStyle = k % 2 ? 'rgba(150,192,224,' + sh + ')' : 'rgba(255,255,255,' + sh * 1.4 + ')';
      ctx.fill();
      ctx.save(); ctx.translate(3, 4);
      ctx.strokeStyle = 'rgba(60,92,128,0.42)'; ctx.lineWidth = 5; ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2.5; ctx.stroke();
      if (o.prism > 0.01 || o.E > 1.05) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = N.rgba(spec(k), 0.25 * Math.max(o.prism, smooth(1.05, 1.4, o.E)));
        ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
      }
    }
    ctx.restore();
    // tiny trapped bubbles
    ctx.save(); ctx.globalAlpha = a;
    for (let k = 0; k < 18; k++) {
      const bx = (hash(k, 1, 91) - 0.5) * 300, by = (hash(k, 2, 91) - 0.5) * 300, br = 1.5 + 5 * hash(k, 3, 91);
      const x = V.cx + bx * S, y = V.cy + by * S, r = br * S;
      if (r < 1.5 || x < -r || x > V.W + r || y < -r || y > V.H + r) continue;
      const bg = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
      bg.addColorStop(0, 'rgba(255,255,255,0.9)'); bg.addColorStop(0.7, 'rgba(220,235,245,0.3)'); bg.addColorStop(1, 'rgba(60,90,120,0.6)');
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  // the molecules: little rings holding hands (glowing lattice)
  function makeLattice() {
    const u = 256, c = N.mkCanvas(u * 2, u * 2), g = c.getContext('2d');
    g.fillStyle = '#060a22'; g.fillRect(0, 0, c.width, c.height);
    g.scale(u, u);
    const ring = (x, y, n, r, col, rot) => {
      g.save(); g.translate(x, y); g.rotate(rot);
      const gl = g.createRadialGradient(0, 0, 0, 0, 0, r * 2.2);
      gl.addColorStop(0, N.rgba(col, 0.28)); gl.addColorStop(1, N.rgba(col, 0));
      g.fillStyle = gl; g.beginPath(); g.arc(0, 0, r * 2.2, 0, TAU); g.fill();
      g.strokeStyle = N.rgba(N.mix(col, N.WHITE, 0.4), 0.95); g.lineWidth = 0.028;
      g.beginPath();
      for (let k = 0; k <= n; k++) { const a = (k / n) * TAU; k ? g.lineTo(Math.cos(a) * r, Math.sin(a) * r) : g.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      g.stroke();
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU, x2 = Math.cos(a) * r, y2 = Math.sin(a) * r;
        const dg = g.createRadialGradient(x2, y2, 0, x2, y2, 0.06);
        dg.addColorStop(0, 'rgba(255,255,255,1)'); dg.addColorStop(0.4, N.rgba(col, 0.9)); dg.addColorStop(1, N.rgba(col, 0));
        g.fillStyle = dg; g.beginPath(); g.arc(x2, y2, 0.06, 0, TAU); g.fill();
      }
      g.restore();
    };
    for (const ox of [0, 1, 2]) for (const oy of [0, 1, 2]) {
      const x = ox - 0.5 + (oy % 2) * 0.5, y = oy - 0.5;
      ring(x - 0.17, y, 6, 0.17, [120, 220, 255], 0);
      ring(x + 0.2, y + 0.06, 5, 0.14, [255, 150, 220], 0.3);
      g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 0.025;
      g.beginPath(); g.moveTo(x, y + 0.02); g.lineTo(x + 0.06, y + 0.04); g.stroke();
    }
    A.lat = N.leaf.mips(c);
  }
  function lattice(ctx, V, z, t, a) {
    if (a <= 0) return;
    const unit = 140 * Math.exp(z - 9.2);           // css px per lattice unit
    const chain = A.lat;
    let img = chain[0];
    for (const c of chain) { if ((c.width / 2) >= unit * V.rs * 0.8) img = c; }
    const k = (unit * V.rs) / (img.width / 2);
    const ang = 0.25 + 0.04 * (z - 9);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = a;
    ctx.translate(V.cx * V.rs, V.cy * V.rs); ctx.rotate(ang); ctx.scale(k, k);
    ctx.fillStyle = N.leaf.pat(ctx, img);
    const Rr = Math.hypot(V.W, V.H) * V.rs / k;
    ctx.fillRect(-Rr, -Rr, 2 * Rr, 2 * Rr);
    // gentle breathing glow
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a * (0.12 + 0.08 * Math.sin(t * 1.4));
    ctx.fillRect(-Rr, -Rr, 2 * Rr, 2 * Rr);
    ctx.restore();
    // twinkles
    for (let q = 0; q < 6; q++) {
      const ph = t * 0.7 + q * 0.37, f = ph % 1, id = Math.floor(ph);
      const r = Math.sqrt(hash(id, q, 501)) * V.rEye, an = hash(id, q, 502) * TAU;
      twk2.push([V.cx + Math.cos(an) * r, V.cy + Math.sin(an) * r, 26 * Math.sin(Math.PI * f) * a]);
    }
  }
  function drawTwk2(ctx) {
    const star = N.cells.A.star;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const q of twk2) { if (q[2] < 1) continue; ctx.globalAlpha = 0.9; ctx.drawImage(star, q[0] - q[2], q[1] - q[2], 2 * q[2], 2 * q[2]); }
    ctx.restore();
    twk2.length = 0;
  }

  // ============================================================ world drawing
  let lastT = 0;
  AL.draw = function (ctx, V, w, z, t, o) {
    const dt = clamp(t - lastT, 0, 0.05); lastT = t;
    const view = AL.view(z), S = view.S;
    if (wig) { wig.t += dt; if (wig.t > 2.5) wig = null; }
    // table and slide at low zoom, the bright microscope field above that
    const bf = smooth(0.5, 1.5, z);
    if (bf < 1) { table(ctx, V, z); slide(ctx, V, S, w); }
    if (w === 'sugar') {
      const latA = smooth(8.2, 9.1, z);
      brightField(ctx, V, bf * (1 - latA), ['#f6fbff', '#e4eef4', '#c3d0d8']);
      if (latA < 1) {
        const ta = smooth(5.3, 6.3, z);
        if (ta < 1) {
          for (const g of GR) {
            const px = g.s * S;
            const x = V.cx + g.x * S, y = V.cy + g.y * S;
            if (x < -px * 3 || x > V.W + px * 3 || y < -px * 3 || y > V.H + px * 3) continue;
            if (px < 14) grainDot(ctx, V, g, S, t);
            else crystal(ctx, V, g, S, o, t, px > 60);
          }
        }
        terraces(ctx, V, GR[0], S, o, ta * (1 - latA));
      }
      if (latA > 0) {
        ctx.save(); ctx.globalAlpha = latA; ctx.fillStyle = '#060a22'; ctx.fillRect(0, 0, V.W, V.H); ctx.restore();
        lattice(ctx, V, z, t, latA);
      }
      drawTwk2(ctx);
    } else if (w === 'hair') {
      brightField(ctx, V, bf);
      hairLine(ctx, V, S, t, 1 - smooth(4.3, 4.9, z));
      hairBand(ctx, V, S, t, smooth(3.5, 4.5, z), o);
      drawTwinkles(ctx, V, S, HA, 16 + 10 * o.rainbow);
    }
    drawSparkles(ctx, V, view, dt);
  };

  // taps on the specimen
  AL.tap = function (w, V, z, sx, sy) {
    const view = AL.view(z), S = view.S;
    const wx = (sx - V.cx) / S, wy = (sy - V.cy) / S;
    if (w === 'hair') {
      // nearest point on the hair
      let best = null, bd = Infinity;
      for (const p of HAIR) { const d = Math.hypot(p[0] - wx, p[1] - wy); if (d < bd) { bd = d; best = p; } }
      if (bd * S < 60 || bd < HW2 * 1.5) {
        if (z < 4.6) wig = { s0: best[3], t: 0, amp: Math.min(900, 36 / S) };
        for (let k = 0; k < 4; k++) sparkle(wx + (Math.random() - 0.5) * 30 / S, wy + (Math.random() - 0.5) * 30 / S, 16 + Math.random() * 14);
        N.audio.note(5 + Math.floor(Math.random() * 4));
        return true;
      }
    } else if (w === 'sugar') {
      for (const g of GR) {
        if (Math.hypot(g.x - wx, g.y - wy) < g.s * 0.9 + 25 / S || z > 5.3) {
          for (let k = 0; k < 6; k++) sparkle(wx + (Math.random() - 0.5) * 50 / S, wy + (Math.random() - 0.5) * 50 / S, 14 + Math.random() * 20);
          N.audio.note(7 + Math.floor(Math.random() * 5));
          return true;
        }
      }
    }
    return false;
  };

  // ============================================================ FINGERPRINT
  const SPR = 450;            // ridge spacing (µm)
  const NR = 18;              // ridges
  const PORE = 0.07 * SPR;    // pore droplet radius (µm)
  function ra(k, th) { return SPR * (k + 0.4) * (1 + 0.05 * Math.sin(3 * th + 0.3) + 0.02 * Math.sin(5 * th + 1)); }
  function rpt(f, k, th) {
    const a = ra(k, th), x = a * Math.cos(th), y = 1.25 * a * Math.sin(th);
    return [f.cx + f.cr * x - f.sr * y, f.cy + f.sr * x + f.cr * y];
  }
  AL.makeFinger = function (S, view, wx, wy, centered, haze) {
    const kb = view.S / Math.exp(S.z);
    const rot = 0.3 + (Math.random() - 0.5) * 0.5;
    const f = {
      kind: haze ? 'haze' : 'print', centered, a: 1, t: 0, rub: 0, dir: 0, wipeT: 0, z0: S.z,
      cr: Math.cos(rot), sr: Math.sin(rot), thT: 2.5, wob: [], kb,
      zr: Math.log(0.11 / kb), zp: Math.log(0.85 / kb), zd: Math.log((N.V.rEye / PORE) / kb),
    };
    if (centered) {
      const p = rpt({ cx: 0, cy: 0, cr: f.cr, sr: f.sr }, 4, f.thT);
      f.cx = -p[0]; f.cy = -p[1];
    } else { f.cx = wx; f.cy = wy; }
    N.play.LAMPS.finger = [0, f.zr + 0.15, f.zp, f.zd - 0.25];
    return f;
  };
  function makeFingerAssets() {
    // haze: a soft, oily, rainbow-tinted smear
    {
      const s = 512, c = N.mkCanvas(s, s), g = c.getContext('2d');
      g.translate(s / 2, s / 2); g.rotate(0.4);
      g.lineCap = 'round';
      for (let k = 1; k < 16; k++) {
        g.strokeStyle = N.rgba(spec(k), 0.22);
        g.lineWidth = 9;
        g.beginPath(); g.ellipse(0, 0, k * 15, k * 19, 0, 0, TAU); g.stroke();
        g.strokeStyle = 'rgba(255,250,235,0.42)'; g.lineWidth = 6;
        g.beginPath(); g.ellipse(4, 3, k * 15, k * 19, 0, 0, TAU); g.stroke();
      }
      const sm = N.mkCanvas(96, 96), sg = sm.getContext('2d');
      sg.drawImage(c, 0, 0, 96, 96);
      const out = N.mkCanvas(s, s), og = out.getContext('2d');
      og.imageSmoothingQuality = 'high';
      og.drawImage(sm, 0, 0, s, s);
      const rg = og.createRadialGradient(s / 2, s / 2, s * 0.05, s / 2, s / 2, s / 2);
      rg.addColorStop(0, 'rgba(255,252,240,0.3)'); rg.addColorStop(0.7, 'rgba(255,252,240,0.16)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
      og.fillStyle = rg; og.fillRect(0, 0, s, s);
      A.haze = out;
    }
    // a clear droplet
    {
      const s = 128, c = N.mkCanvas(s, s), g = c.getContext('2d'), r = s / 2;
      const gr = g.createRadialGradient(r, r, 0, r, r, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.12)'); gr.addColorStop(0.72, 'rgba(190,215,235,0.28)'); gr.addColorStop(0.93, 'rgba(70,100,130,0.6)'); gr.addColorStop(1, 'rgba(70,100,130,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(255,255,245,0.75)'; g.lineWidth = s * 0.06; g.lineCap = 'round';
      g.beginPath(); g.arc(r, r, r * 0.7, 0.35, 1.6); g.stroke();
      const hg = g.createRadialGradient(r * 0.66, r * 0.6, 0, r * 0.66, r * 0.6, r * 0.32);
      hg.addColorStop(0, 'rgba(255,255,255,0.95)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = hg; g.beginPath(); g.arc(r * 0.66, r * 0.6, r * 0.32, 0, TAU); g.fill();
      A.drop = c;
    }
  }
  AL.init = function () { makeFingerAssets(); makeLattice(); };

  // big droplet up close: you can see the lamp shining inside it
  function bigDrop(ctx, V, x, y, r, t, o) {
    ctx.save();
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(236,248,255,0.55)'); gr.addColorStop(0.75, 'rgba(196,222,240,0.45)'); gr.addColorStop(0.95, 'rgba(70,104,136,0.7)'); gr.addColorStop(1, 'rgba(70,104,136,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    // bright crescent where the light gathers
    ctx.strokeStyle = 'rgba(255,255,240,0.8)'; ctx.lineWidth = r * 0.07; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x, y, r * 0.72, 0.4, 1.55); ctx.stroke();
    // rainbow ring
    ctx.globalCompositeOperation = 'lighter';
    const rb = 0.35 + 0.65 * smooth(0.9, 1.35, o.E);
    for (let k = 0; k < SPEC.length; k++) {
      ctx.strokeStyle = N.rgba(SPEC[k], 0.22 * rb); ctx.lineWidth = r * 0.022;
      ctx.beginPath(); ctx.arc(x, y, r * (0.83 + k * 0.018), 0, TAU); ctx.stroke();
    }
    // the lamp, reflected
    const lx = x - r * 0.22, ly = y - r * 0.26, lr = r * 0.13;
    const lg = ctx.createRadialGradient(lx, ly, 0, lx, ly, lr * 2.6);
    lg.addColorStop(0, 'rgba(255,255,240,1)'); lg.addColorStop(0.35, 'rgba(255,240,190,0.7)'); lg.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(lx, ly, lr * 2.6, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,250,220,0.6)'; ctx.lineWidth = Math.max(1.5, r * 0.008);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU + t * 0.2;
      ctx.beginPath(); ctx.moveTo(lx + Math.cos(a) * lr * 1.3, ly + Math.sin(a) * lr * 1.3); ctx.lineTo(lx + Math.cos(a) * lr * (1.9 + 0.3 * Math.sin(t * 3 + k)), ly + Math.sin(a) * lr * (1.9 + 0.3 * Math.sin(t * 3 + k))); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    // highlight
    const hx = x - r * 0.42, hy = y - r * 0.45;
    const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, r * 0.22);
    hg.addColorStop(0, 'rgba(255,255,255,0.9)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg; ctx.beginPath(); ctx.ellipse(hx, hy, r * 0.26, r * 0.16, -0.6, 0, TAU); ctx.fill();
    ctx.restore();
    // floating sparkles
    for (let q = 0; q < 5; q++) {
      const ph = t * 0.6 + q * 0.41, f = ph % 1, id = Math.floor(ph);
      const rr = Math.sqrt(hash(id, q, 611)) * r * 0.7, an = hash(id, q, 612) * TAU;
      twk2.push([x + Math.cos(an) * rr, y + Math.sin(an) * rr, Math.min(30, r * 0.05) * Math.sin(Math.PI * f)]);
    }
  }

  AL.fingerDom = function (S) { return N.play.fingerDom(S); };
  AL.drawFinger = function (ctx, V, f, view, z, t, dom, o) {
    if (f.kind === 'haze') {
      const R = V.rEye * 1.25, a = f.a * smooth(0, 0.4, f.t);
      ctx.save();
      ctx.globalAlpha = a * 0.9;
      ctx.translate(V.cx, V.cy); ctx.rotate(0.3 + f.t * 0.02);
      ctx.drawImage(A.haze, -R, -R, 2 * R, 2 * R);
      ctx.restore();
      ctx.save(); ctx.fillStyle = 'rgba(250,248,240,' + 0.18 * a + ')'; ctx.fillRect(0, 0, V.W, V.H); ctx.restore();
      wipeMarks(ctx, V, f);
      return;
    }
    const S = view.S, Pc = view.P;
    let pa = f.a * (f.centered ? 1 : 1 - smooth(f.z0 + 1.4, f.z0 + 2.4, z));
    if (pa <= 0.005) return;
    if (dom > 0) {
      brightField(ctx, V, dom, ['#fbf7ee', '#eee5d2', '#cfc3a8']);
      ctx.save(); ctx.globalAlpha = dom * 0.12; ctx.fillStyle = '#7dbb5a'; ctx.fillRect(0, 0, V.W, V.H); ctx.restore();
    }
    const grow = smooth(0, 0.5, f.t);
    const spx = SPR * S, w = 0.5 * SPR;
    // which part of the print is in view (print-local, unrotated)
    const vx = Pc[0] - f.cx, vy = Pc[1] - f.cy;
    const lx = f.cr * vx + f.sr * vy, ly = -f.sr * vx + f.cr * vy;
    const rho = Math.hypot(lx, ly / 1.25), thc = Math.atan2(ly / 1.25, lx);
    const vr = (V.rEye * 1.15) / S;
    const path = new Path2D();
    const vis = [];
    for (let k = 1; k <= NR; k++) {
      if (k > NR * grow + 0.5) break;
      const rk = SPR * (k + 0.4);
      if (Math.abs(rk - rho) > vr * 1.3 + w + rk * 0.08) continue;
      let th0 = -Math.PI, th1 = Math.PI, n = 110;
      if (rho > 1e-6 && vr < rk * 0.9) { const d = Math.min(Math.PI, (vr * 1.4) / (rk * 0.85) + 0.03); th0 = thc - d; th1 = thc + d; n = 56; }
      for (let i = 0; i <= n; i++) {
        const th = th0 + ((th1 - th0) * i) / n, p = rpt(f, k, th);
        const sx = V.cx + (p[0] - Pc[0]) * S, sy = V.cy + (p[1] - Pc[1]) * S;
        i ? path.lineTo(sx, sy) : path.moveTo(sx, sy);
      }
      vis.push([k, th0, th1]);
    }
    const lw = Math.max(0.9, w * S);
    const dm = dom;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.globalAlpha = pa;
    ctx.strokeStyle = 'rgba(' + (40 + 70 * dm) + ',' + (30 + 60 * dm) + ',' + (20 + 40 * dm) + ',' + (0.2 + 0.25 * dm) + ')';
    ctx.lineWidth = lw * 1.1; ctx.stroke(path);
    ctx.strokeStyle = 'rgba(255,250,236,' + (0.3 + 0.6 * dm) + ')';
    ctx.lineWidth = lw * (0.85 - 0.15 * dm); ctx.stroke(path);
    if (lw > 3) {
      ctx.save(); ctx.translate(-lw * 0.14, -lw * 0.16);
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.35 + 0.5 * dm) + ')'; ctx.lineWidth = lw * 0.18; ctx.stroke(path);
      ctx.restore();
    }
    if (o.E > 1.05 || dm < 0.5) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = spectral(ctx, V.cx - V.rEye, V.cy - V.rEye, V.cx + V.rEye, V.cy + V.rEye, 0.12 + 0.2 * smooth(1.05, 1.4, o.E), Math.floor(t * 0.5));
      ctx.lineWidth = lw * 0.4; ctx.stroke(path);
      ctx.globalCompositeOperation = 'source-over';
    }
    // sweat pores: little dew drops along the ridges
    const rp = PORE * S;
    if (rp > 1.6) {
      let big = null;
      for (const v of vis) {
        const k = v[0], rk = SPR * (k + 0.4), dth = (SPR * 0.95) / rk;
        const ph = k === 4 ? f.thT : hash(k, 1, 301) * dth;
        const j0 = Math.ceil((v[1] - ph) / dth), j1 = Math.floor((v[2] - ph) / dth);
        for (let j = j0; j <= j1; j++) {
          if (hash(k, j, 302) < 0.22 && !(k === 4 && j === 0)) continue;
          const th = ph + j * dth, p = rpt(f, k, th);
          const x = V.cx + (p[0] - Pc[0]) * S, y = V.cy + (p[1] - Pc[1]) * S;
          let r = rp * (k === 4 && j === 0 ? 1 : 0.75 + 0.4 * hash(k, j, 303));
          if (x < -r || x > V.W + r || y < -r || y > V.H + r) continue;
          for (const wb of f.wob) if (wb.k === k && wb.j === j) r *= 1 + 0.22 * Math.sin(wb.t * 26) * Math.exp(-wb.t * 4);
          if (r > V.rEye * 0.45) { big = [x, y, r]; continue; }
          ctx.drawImage(A.drop, x - r, y - r, 2 * r, 2 * r);
        }
      }
      if (big) bigDrop(ctx, V, big[0], big[1], big[2], t, o);
    }
    ctx.restore();
    for (let k = f.wob.length - 1; k >= 0; k--) { f.wob[k].t += 1 / 60; if (f.wob[k].t > 1.2) f.wob.splice(k, 1); }
    drawTwk2(ctx);
    wipeMarks(ctx, V, f);
  };
  function wipeMarks(ctx, V, f) {
    if (!f.wipeT || !f.lastWipe) return;
    const a = f.wipeT / 0.35;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a * 0.8;
    const s = 22;
    ctx.drawImage(N.cells.A.star, f.lastWipe[0] - s, f.lastWipe[1] - s, 2 * s, 2 * s);
    ctx.restore();
  }
  // tap a dew drop and it wobbles
  AL.tapFinger = function (f, V, view, sx, sy) {
    if (!f || f.kind !== 'print') return false;
    const S = view.S, Pc = view.P, rp = PORE * S;
    if (rp < 6) return false;
    const wx = Pc[0] + (sx - V.cx) / S, wy = Pc[1] + (sy - V.cy) / S;
    const vx = wx - f.cx, vy = wy - f.cy;
    const lx = f.cr * vx + f.sr * vy, ly = -f.sr * vx + f.cr * vy;
    const rho = Math.hypot(lx, ly / 1.25), th = Math.atan2(ly / 1.25, lx);
    const k = Math.round(rho / SPR - 0.4);
    if (k < 1 || k > NR) return false;
    const rk = SPR * (k + 0.4), dth = (SPR * 0.95) / rk, ph = k === 4 ? f.thT : hash(k, 1, 301) * dth;
    const j = Math.round((th - ph) / dth);
    f.wob.push({ k, j, t: 0 });
    N.audio.puru();
    return true;
  };
})();
