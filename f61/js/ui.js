'use strict';
// f61 — UI: eyepiece iris, focus dial (knob), stage lamps, hint hand, back-to-leaf button
(function () {
  const N = window.F61;
  const TAU = N.TAU, smooth = N.smooth, clamp = N.clamp, lerp = N.lerp;
  const U = (N.ui = {});
  const LAMP_COLORS = [[123, 220, 76], [198, 232, 106], [159, 240, 216], [255, 111, 181], [95, 245, 154], [165, 139, 255]];
  U.LAMP_COLORS = LAMP_COLORS;

  let K = null; // knob sprites

  U.layout = function (V) {
    const m = Math.min(V.W, V.H);
    U.Rd = clamp(0.105 * m, 54, 112);
    const mg = 0.03 * m + 8;
    U.dx = V.W - U.Rd - mg - 6;
    U.dy = V.H - U.Rd - mg - 6;
    U.Rb = U.Rd * 0.5;
    U.bx = mg + U.Rb + 6;
    U.by = V.H - mg - U.Rb - 6;
    makeKnob(U.Rd, V.rs);
    U.glow = N.radialSprite(128, [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']]);
    U.lampSprites = LAMP_COLORS.map((c) => N.radialSprite(96, [[0, 'rgba(255,255,255,1)'], [0.18, N.rgba(N.mix(c, N.WHITE, 0.5), 1)], [0.45, N.rgba(c, 0.55)], [1, N.rgba(c, 0)]]));
  };

  function makeKnob(Rd, rs) {
    const o = Rd * 1.3, s = Math.ceil(o * 2 * rs);
    const mk = () => { const c = N.mkCanvas(s, s), g = c.getContext('2d'); g.scale(rs, rs); return [c, g]; };
    // static base: shadow + dark metal ring
    const [b, gb] = mk();
    {
      const sg = gb.createRadialGradient(o, o + Rd * 0.1, Rd * 0.8, o, o + Rd * 0.1, Rd * 1.28);
      sg.addColorStop(0, 'rgba(0,0,0,0.55)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
      gb.fillStyle = sg; gb.fillRect(0, 0, o * 2, o * 2);
      const gr = gb.createLinearGradient(o - Rd, o - Rd, o + Rd, o + Rd);
      gr.addColorStop(0, '#6a6f7a'); gr.addColorStop(0.5, '#30333b'); gr.addColorStop(1, '#141519');
      gb.fillStyle = gr; gb.beginPath(); gb.arc(o, o, Rd, 0, TAU); gb.fill();
    }
    // rotating: ridges + cap + indicator
    const [r, gr2] = mk();
    {
      const n = 60;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU, a2 = a + (0.5 / n) * TAU;
        gr2.strokeStyle = 'rgba(255,255,255,0.22)'; gr2.lineWidth = Rd * 0.028;
        gr2.beginPath(); gr2.moveTo(o + Math.cos(a) * Rd * 0.8, o + Math.sin(a) * Rd * 0.8); gr2.lineTo(o + Math.cos(a) * Rd * 0.985, o + Math.sin(a) * Rd * 0.985); gr2.stroke();
        gr2.strokeStyle = 'rgba(0,0,0,0.4)';
        gr2.beginPath(); gr2.moveTo(o + Math.cos(a2) * Rd * 0.8, o + Math.sin(a2) * Rd * 0.8); gr2.lineTo(o + Math.cos(a2) * Rd * 0.985, o + Math.sin(a2) * Rd * 0.985); gr2.stroke();
      }
      const cg = gr2.createRadialGradient(o, o, Rd * 0.05, o, o, Rd * 0.76);
      cg.addColorStop(0, '#cfd3db'); cg.addColorStop(0.7, '#9aa0ab'); cg.addColorStop(1, '#5b606a');
      gr2.fillStyle = cg; gr2.beginPath(); gr2.arc(o, o, Rd * 0.76, 0, TAU); gr2.fill();
      // brushed concentric rings
      for (let k = 0; k < 18; k++) {
        gr2.strokeStyle = k % 2 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)';
        gr2.lineWidth = Rd * 0.012;
        gr2.beginPath(); gr2.arc(o, o, Rd * (0.08 + k * 0.038), 0, TAU); gr2.stroke();
      }
      // grip marks (three short arcs) + indicator jewel
      gr2.strokeStyle = 'rgba(40,44,52,0.55)'; gr2.lineWidth = Rd * 0.05; gr2.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const a = -Math.PI / 2 + (k * TAU) / 3 + Math.PI / 3;
        gr2.beginPath(); gr2.arc(o, o, Rd * 0.56, a - 0.28, a + 0.28); gr2.stroke();
      }
      const ix = o, iy = o - Rd * 0.53, ir = Rd * 0.12;
      const ig = gr2.createRadialGradient(ix - ir * 0.3, iy - ir * 0.35, ir * 0.05, ix, iy, ir);
      ig.addColorStop(0, '#fff6cf'); ig.addColorStop(0.45, '#ffb22e'); ig.addColorStop(1, '#b85d00');
      gr2.fillStyle = ig; gr2.beginPath(); gr2.arc(ix, iy, ir, 0, TAU); gr2.fill();
      gr2.strokeStyle = 'rgba(80,40,0,0.5)'; gr2.lineWidth = Rd * 0.015; gr2.stroke();
    }
    // static light overlay
    const [l, gl] = mk();
    {
      const hg = gl.createLinearGradient(o - Rd, o - Rd, o + Rd * 0.5, o + Rd * 0.5);
      hg.addColorStop(0, 'rgba(255,255,255,0.5)'); hg.addColorStop(0.45, 'rgba(255,255,255,0.06)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
      gl.strokeStyle = hg; gl.lineWidth = Rd * 0.035;
      gl.beginPath(); gl.arc(o, o, Rd * 0.985, 0, TAU); gl.stroke();
      gl.beginPath(); gl.arc(o, o, Rd * 0.765, 0, TAU); gl.stroke();
      const sg = gl.createRadialGradient(o - Rd * 0.28, o - Rd * 0.32, 0, o - Rd * 0.2, o - Rd * 0.2, Rd * 0.75);
      sg.addColorStop(0, 'rgba(255,255,255,0.55)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.1)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      gl.fillStyle = sg; gl.beginPath(); gl.arc(o, o, Rd * 0.76, 0, TAU); gl.fill();
      const dg = gl.createRadialGradient(o + Rd * 0.3, o + Rd * 0.35, 0, o + Rd * 0.3, o + Rd * 0.35, Rd * 0.8);
      dg.addColorStop(0, 'rgba(0,0,0,0.25)'); dg.addColorStop(1, 'rgba(0,0,0,0)');
      gl.fillStyle = dg; gl.beginPath(); gl.arc(o, o, Rd * 0.76, 0, TAU); gl.fill();
    }
    K = { b, r, l, o };
  }

  U.eyeRadius = function (V, z) {
    const Rfull = Math.hypot(V.W, V.H) * 0.53;
    let R = lerp(Rfull, V.rEye, N.easeInOut(smooth(0.15, 1.7, z)));
    R = lerp(R, Rfull, N.easeInOut(smooth(12.2, 13.7, z)));
    return R;
  };

  // the eyepiece mask only changes while the iris moves: keep it cached
  const eye = { c: null, R: -1, dark: -1, w: 0, h: 0 };
  U.drawEyepiece = function (ctx, V, z, dark) {
    const R = U.eyeRadius(V, z);
    const Rfull = Math.hypot(V.W, V.H) * 0.53;
    if (R >= Rfull - 1) return R;
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    if (!eye.c) eye.c = N.mkCanvas(cw, ch);
    if (eye.w !== cw || eye.h !== ch) { eye.c.width = cw; eye.c.height = ch; eye.w = cw; eye.h = ch; eye.R = -1; }
    if (Math.abs(eye.R - R) > 0.4 || eye.dark !== dark) {
      const g = eye.c.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, cw, ch);
      g.setTransform(V.rs, 0, 0, V.rs, 0, 0);
      paintEyepiece(g, V, R, Rfull, dark);
      eye.R = R; eye.dark = dark;
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(eye.c, 0, 0);
    ctx.restore();
    return R;
  };
  function paintEyepiece(ctx, V, R, Rfull, dark) {
    const cx = V.cx, cy = V.cy;
    // inner vignette (lens falloff)
    const g = ctx.createRadialGradient(cx, cy, R * 0.8, cx, cy, R * 1.002);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.6, 'rgba(0,0,0,' + (0.18 + 0.1 * dark) + ')');
    g.addColorStop(1, 'rgba(0,0,0,0.92)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.01, 0, TAU); ctx.fill();
    // body of the microscope around the field stop
    const bg = ctx.createRadialGradient(cx, cy, R, cx, cy, Rfull);
    bg.addColorStop(0, '#17181d');
    bg.addColorStop(0.08, '#0c0d10');
    bg.addColorStop(1, '#050506');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.rect(0, 0, V.W, V.H);
    ctx.arc(cx, cy, R, 0, TAU, true);
    ctx.fill('evenodd');
    // thin metallic rim
    ctx.strokeStyle = 'rgba(120,125,135,0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, R + 3, 0, TAU); ctx.stroke();
  }

  U.hitDial = function (x, y) { return Math.hypot(x - U.dx, y - U.dy) < U.Rd * 1.75; };
  U.hitRestart = function (x, y) { return U.restartA > 0.5 && Math.hypot(x - U.bx, y - U.by) < U.Rb * 1.6; };

  U.drawDial = function (ctx, angle, t, hint, glowAmt) {
    const o = K.o, d = o * 2, x = U.dx, y = U.dy, Rd = U.Rd;
    // affordance ring (rotating dashes when hinting)
    const ringA = 0.18 + 0.5 * hint * (0.6 + 0.4 * Math.sin(t * 4));
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = 'rgba(255,240,200,' + ringA + ')';
    ctx.lineWidth = Rd * 0.06;
    ctx.lineCap = 'round';
    const n = 14, off = t * 1.3;
    for (let k = 0; k < n; k++) {
      const a = off + (k / n) * TAU;
      ctx.beginPath(); ctx.arc(0, 0, Rd * 1.17, a, a + (TAU / n) * 0.45); ctx.stroke();
    }
    ctx.restore();
    if (glowAmt > 0.01) {
      ctx.globalAlpha = glowAmt;
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(U.glow, x - Rd * 1.6, y - Rd * 1.6, Rd * 3.2, Rd * 3.2);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(K.b, x - o, y - o, d, d);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.drawImage(K.r, -o, -o, d, d);
    ctx.restore();
    ctx.drawImage(K.l, x - o, y - o, d, d);
  };

  // stage lamps on an arc beside the dial
  U.drawLamps = function (ctx, lit, t) {
    const Rd = U.Rd, n = lit.length;
    for (let k = 0; k < n; k++) {
      const a = (198 + (k * 66) / (n - 1)) * Math.PI / 180;
      const x = U.dx + Math.cos(a) * Rd * 1.5, y = U.dy + Math.sin(a) * Rd * 1.5;
      const r = Rd * 0.085;
      ctx.fillStyle = '#1b1c21';
      ctx.beginPath(); ctx.arc(x, y, r * 1.35, 0, TAU); ctx.fill();
      const L = lit[k];
      if (L > 0) {
        const pulse = 1 + 0.15 * Math.sin(t * 3 + k);
        const pop = L < 1 ? 1 + 1.6 * Math.sin(L * Math.PI) : 1;
        const s = r * 4.2 * pulse * pop;
        ctx.globalAlpha = Math.min(1, L * 1.5);
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(U.lampSprites[k], x - s, y - s, 2 * s, 2 * s);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = 'rgba(90,92,100,0.6)';
        ctx.beginPath(); ctx.arc(x, y, r * 0.8, 0, TAU); ctx.fill();
      }
    }
  };

  function handPath(ctx) {
    // fingertip at (0,0); hand extends towards +y
    ctx.beginPath();
    ctx.moveTo(-7, 6);
    ctx.arc(0, 6, 7, Math.PI, 0);
    ctx.lineTo(7, 34);
    ctx.quadraticCurveTo(10, 30, 15, 31);
    ctx.quadraticCurveTo(21, 31, 21, 37);
    ctx.quadraticCurveTo(25, 34, 29, 37);
    ctx.quadraticCurveTo(32, 40, 31, 45);
    ctx.quadraticCurveTo(35, 46, 35, 52);
    ctx.lineTo(34, 64);
    ctx.quadraticCurveTo(32, 80, 18, 84);
    ctx.lineTo(0, 84);
    ctx.quadraticCurveTo(-12, 80, -16, 66);
    ctx.lineTo(-25, 47);
    ctx.quadraticCurveTo(-28, 39, -21, 37);
    ctx.quadraticCurveTo(-15, 36, -11, 44);
    ctx.lineTo(-7, 50);
    ctx.closePath();
  }

  U.handPath = handPath;
  U.drawHint = function (ctx, t, a) {
    if (a <= 0.01) return;
    const Rd = U.Rd;
    const ph = t * 2.4;
    const r = Rd * 0.62;
    const fx = U.dx + Math.cos(ph) * r, fy = U.dy + Math.sin(ph) * r;
    // glowing trail arc (clockwise motion)
    ctx.save();
    ctx.globalAlpha = a;
    ctx.lineCap = 'round';
    for (let k = 0; k < 12; k++) {
      const a0 = ph - 0.12 * (k + 1), a1 = ph - 0.12 * k;
      ctx.strokeStyle = 'rgba(255,245,210,' + (0.75 * (1 - k / 12)) + ')';
      ctx.lineWidth = Rd * 0.1 * (1 - k / 14);
      ctx.beginPath(); ctx.arc(U.dx, U.dy, r, a0, a1); ctx.stroke();
    }
    // touch ripple
    const rp = (t * 1.6) % 1;
    ctx.strokeStyle = 'rgba(255,255,255,' + 0.6 * (1 - rp) + ')';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(fx, fy, Rd * (0.1 + 0.25 * rp), 0, TAU); ctx.stroke();
    // hand
    const sc = Rd / 95;
    ctx.translate(fx, fy);
    ctx.rotate(-0.45);
    ctx.scale(sc, sc);
    ctx.translate(3, 4);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    handPath(ctx); ctx.fill();
    ctx.translate(-3, -4);
    ctx.fillStyle = '#fffaf2';
    handPath(ctx); ctx.fill();
    ctx.strokeStyle = 'rgba(70,60,50,0.75)';
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  };

  U.restartA = 0;
  U.drawRestart = function (ctx, t, a) {
    U.restartA = a;
    if (a <= 0.01) return;
    const x = U.bx, y = U.by, r = U.Rb * (1 + 0.06 * Math.sin(t * 3));
    ctx.save();
    ctx.globalAlpha = a;
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, '#f6f2e6'); g.addColorStop(1, '#c9bfa8');
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.arc(x + 2, y + 4, r, 0, TAU); ctx.fill();
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    // leaf icon
    ctx.translate(x, y);
    ctx.rotate(-0.7);
    const s = r * 0.62;
    const lg = ctx.createLinearGradient(-s * 0.5, 0, s * 0.5, 0);
    lg.addColorStop(0, '#3f8a2a'); lg.addColorStop(1, '#6cc046');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.bezierCurveTo(s * 0.75, -s * 0.45, s * 0.6, s * 0.5, 0, s * 0.82);
    ctx.bezierCurveTo(-s * 0.6, s * 0.5, -s * 0.75, -s * 0.45, 0, -s);
    ctx.fill();
    ctx.strokeStyle = '#d9eeb0'; ctx.lineWidth = Math.max(1.5, s * 0.07); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -s * 0.75); ctx.lineTo(0, s * 1.15); ctx.stroke();
    ctx.lineWidth = Math.max(1, s * 0.045);
    for (let k = 0; k < 3; k++) {
      const yy = -s * 0.4 + k * s * 0.33;
      ctx.beginPath(); ctx.moveTo(0, yy + s * 0.12); ctx.lineTo(s * 0.32, yy - s * 0.05); ctx.moveTo(0, yy + s * 0.12); ctx.lineTo(-s * 0.32, yy - s * 0.05); ctx.stroke();
    }
    ctx.restore();
  };
})();
