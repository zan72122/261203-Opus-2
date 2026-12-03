'use strict';
// f61 — the extra controls: specimen tray, lamp (slider + bulb), focus knob,
// album (discoveries), stage lamps with grades, flying photos, helper hands
(function () {
  const N = window.F61;
  const TAU = N.TAU, smooth = N.smooth, clamp = N.clamp, hash = N.hash;
  const C = (N.ctl = {});
  C.WORLDS = ['leaf', 'hair', 'sugar'];
  C.LAMPCOL = {
    leaf: null, // filled from ui.LAMP_COLORS
    hair: [[214, 170, 110], [196, 136, 76], [236, 184, 96], [255, 214, 130], [255, 160, 220]],
    sugar: [[230, 245, 255], [170, 230, 255], [196, 206, 255], [150, 255, 236], [255, 226, 140]],
    finger: [[255, 206, 176], [255, 176, 150], [206, 232, 255], [160, 222, 255]],
  };
  const GOLD = [255, 205, 60], SILVER = [205, 216, 232], BRONZE = [214, 140, 80], BLUE = [130, 196, 255];
  C.ringCol = (g, mishap) => (mishap ? BLUE : g >= 2 ? GOLD : g === 1 ? SILVER : BRONZE);

  C.layout = function (V) {
    const U = N.ui, m = Math.min(V.W, V.H);
    C.land = V.W >= V.H * 1.05;
    C.ri = clamp(0.052 * m, 30, 54);         // tray item radius
    C.Rf = U.Rd * 0.6;                        // focus knob radius
    C.ra = C.ri * 0.86;                       // album button radius
    if (C.land) {
      const side = Math.max(70, V.cx - V.rEye);
      const lx = clamp(side / 2, C.ri + 12, 140), rx = V.W - lx;
      C.items = C.WORLDS.map((w, k) => ({ w, x: lx, y: V.H * 0.11 + k * C.ri * 2.45 }));
      C.bx = lx; C.by = V.H * 0.555;
      C.ty0 = V.H * 0.64; C.ty1 = V.H - Math.max(36, V.H * 0.07);
      C.fx = rx; C.fy = V.H * 0.13;
      C.ax = rx; C.ay = C.fy + C.Rf + C.ra + V.H * 0.06;
    } else {
      const side = Math.max(80, V.cy - V.rEye);
      const ty = clamp(side / 2, C.ri + 12, 150);
      C.items = C.WORLDS.map((w, k) => ({ w, x: V.W * 0.09 + k * C.ri * 2.45, y: ty }));
      C.fx = V.W - Math.max(C.Rf + 24, V.W * 0.1); C.fy = ty;
      C.ax = C.fx - C.Rf - C.ra - V.W * 0.07; C.ay = ty;
      // lamp at the lower left, outside the eyepiece
      C.bx = Math.max(C.ri + 16, V.W * 0.09);
      const dx = V.cx - C.bx, low = V.cy + Math.sqrt(Math.max(0, V.rEye * V.rEye - dx * dx));
      C.by = Math.max(low + C.ri * 1.4, V.H - side * 0.95);
      C.ty0 = C.by + C.ri * 1.55; C.ty1 = V.H - Math.max(30, side * 0.12);
      if (C.ty1 - C.ty0 < 90) C.ty0 = C.ty1 - 90;
    }
    C.tw = C.ri * 0.34; // track half width
    makeFocusKnob(C.Rf, V.rs);
    C.lampSpr = {};
  };

  // ------------------------------------------------------------ hit tests
  C.hitItem = function (x, y) { for (let k = 0; k < C.items.length; k++) { const it = C.items[k]; if (Math.hypot(x - it.x, y - it.y) < C.ri * 1.15) return k; } return -1; };
  C.hitBulb = (x, y) => Math.hypot(x - C.bx, y - C.by) < C.ri * 1.05;
  C.hitTrack = (x, y) => Math.abs(x - C.bx) < C.ri * 0.95 && y > C.ty0 - C.ri * 0.5 && y < C.ty1 + C.ri * 0.5;
  C.trackVal = (y) => clamp((C.ty1 - y) / (C.ty1 - C.ty0), 0, 1);
  C.hitFocus = (x, y) => Math.hypot(x - C.fx, y - C.fy) < C.Rf * 1.55;
  C.hitAlbum = (x, y) => Math.hypot(x - C.ax, y - C.ay) < C.ra * 1.25;

  // ------------------------------------------------------------ icons
  function leafIcon(ctx, s) {
    ctx.save(); ctx.rotate(-0.7);
    const lg = ctx.createLinearGradient(-s * 0.5, 0, s * 0.5, 0);
    lg.addColorStop(0, '#3f8a2a'); lg.addColorStop(1, '#6cc046');
    ctx.fillStyle = lg;
    ctx.beginPath(); ctx.moveTo(0, -s);
    ctx.bezierCurveTo(s * 0.75, -s * 0.45, s * 0.6, s * 0.5, 0, s * 0.82);
    ctx.bezierCurveTo(-s * 0.6, s * 0.5, -s * 0.75, -s * 0.45, 0, -s); ctx.fill();
    ctx.strokeStyle = '#d9eeb0'; ctx.lineWidth = Math.max(1.5, s * 0.07); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -s * 0.75); ctx.lineTo(0, s * 1.15); ctx.stroke();
    ctx.lineWidth = Math.max(1, s * 0.045);
    for (let k = 0; k < 3; k++) { const yy = -s * 0.4 + k * s * 0.33; ctx.beginPath(); ctx.moveTo(0, yy + s * 0.12); ctx.lineTo(s * 0.32, yy - s * 0.05); ctx.moveTo(0, yy + s * 0.12); ctx.lineTo(-s * 0.32, yy - s * 0.05); ctx.stroke(); }
    ctx.restore();
  }
  function hairIcon(ctx, s, t) {
    ctx.lineCap = 'round';
    const path = () => {
      ctx.beginPath();
      for (let k = 0; k <= 40; k++) {
        const u = k / 40, x = (u - 0.5) * 1.9 * s, y = Math.sin(u * TAU * 1.6 + 0.6 + (t || 0)) * s * 0.36 * Math.sin(Math.PI * u) + (u - 0.5) * s * 0.5;
        k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
    };
    path(); ctx.strokeStyle = '#3a2313'; ctx.lineWidth = Math.max(2.5, s * 0.16); ctx.stroke();
    ctx.save(); ctx.translate(-s * 0.03, -s * 0.05); path(); ctx.strokeStyle = 'rgba(214,160,104,0.8)'; ctx.lineWidth = Math.max(1, s * 0.05); ctx.stroke(); ctx.restore();
  }
  function cube(ctx, x, y, s, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    const h = s * 0.5;
    ctx.fillStyle = '#f4fbff'; ctx.beginPath(); ctx.moveTo(0, -h); ctx.lineTo(h, -h * 0.5); ctx.lineTo(0, 0); ctx.lineTo(-h, -h * 0.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#cde3f2'; ctx.beginPath(); ctx.moveTo(-h, -h * 0.5); ctx.lineTo(0, 0); ctx.lineTo(0, h); ctx.lineTo(-h, h * 0.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a9c8de'; ctx.beginPath(); ctx.moveTo(h, -h * 0.5); ctx.lineTo(0, 0); ctx.lineTo(0, h); ctx.lineTo(h, h * 0.5); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(70,100,130,0.6)'; ctx.lineWidth = Math.max(1, s * 0.05);
    ctx.beginPath(); ctx.moveTo(0, -h); ctx.lineTo(h, -h * 0.5); ctx.lineTo(h, h * 0.5); ctx.lineTo(0, h); ctx.lineTo(-h, h * 0.5); ctx.lineTo(-h, -h * 0.5); ctx.closePath(); ctx.moveTo(0, 0); ctx.lineTo(0, h); ctx.moveTo(0, 0); ctx.lineTo(h, -h * 0.5); ctx.moveTo(0, 0); ctx.lineTo(-h, -h * 0.5); ctx.stroke();
    ctx.restore();
  }
  function sugarIcon(ctx, s, t) {
    cube(ctx, -s * 0.32, s * 0.22, s * 0.8, 0.1);
    cube(ctx, s * 0.38, s * 0.3, s * 0.62, -0.25);
    cube(ctx, s * 0.05, -s * 0.38, s * 0.7, 0.35);
    const tw = 0.5 + 0.5 * Math.sin((t || 0) * 3);
    star4(ctx, s * 0.45, -s * 0.5, s * (0.22 + 0.12 * tw), 'rgba(255,255,255,0.95)');
  }
  function fingerIcon(ctx, s) {
    ctx.strokeStyle = 'rgba(200,150,120,0.9)'; ctx.lineWidth = Math.max(1.2, s * 0.07);
    for (let k = 1; k <= 5; k++) { ctx.beginPath(); ctx.ellipse(0, 0, s * 0.17 * k, s * 0.21 * k, 0.2, 0.3, TAU - 0.2); ctx.stroke(); }
  }
  function bulbIcon(ctx, s, on) {
    ctx.fillStyle = on ? '#ffe9a0' : '#9aa0aa';
    ctx.beginPath(); ctx.arc(0, -s * 0.2, s * 0.55, 0, TAU); ctx.fill();
    ctx.fillStyle = '#b8bcc4'; ctx.fillRect(-s * 0.28, s * 0.3, s * 0.56, s * 0.45);
  }
  function star4(ctx, x, y, s, col) {
    ctx.fillStyle = col;
    ctx.beginPath();
    for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4, r = k % 2 ? s * 0.22 : s; k ? ctx.lineTo(x + Math.sin(a) * r, y - Math.cos(a) * r) : ctx.moveTo(x + Math.sin(a) * r, y - Math.cos(a) * r); }
    ctx.closePath(); ctx.fill();
  }
  C.icon = function (ctx, id, s, t) {
    if (id === 'leaf' || id.startsWith('leaf') || id === 'pali' || id === 'yawn') leafIcon(ctx, s * 0.8);
    else if (id.startsWith('hair')) hairIcon(ctx, s * 0.8, t);
    else if (id.startsWith('sugar') || id === 'prism') sugarIcon(ctx, s * 0.75, t);
    else if (id.startsWith('finger')) fingerIcon(ctx, s);
    else if (id === 'pop' || id === 'disco' || id === 'white' || id === 'dark') bulbIcon(ctx, s * 0.7, id !== 'pop' && id !== 'dark');
    else { ctx.strokeStyle = 'rgba(200,200,210,0.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, s * 0.5, 0, TAU); ctx.stroke(); }
  };

  // ------------------------------------------------------------ tray
  C.drawTray = function (ctx, S, t, homeHint) {
    for (let k = 0; k < C.items.length; k++) {
      const it = C.items[k], sel = it.w === S.world, r = C.ri;
      const wob = it.wob ? Math.sin(it.wob * 30) * it.wob * 0.25 : 0;
      if (it.wob) it.wob = Math.max(0, it.wob - 1 / 60);
      const pulse = sel && homeHint > 0 ? 1 + 0.08 * homeHint * Math.sin(t * 5) : 1;
      ctx.save();
      ctx.translate(it.x, it.y); ctx.rotate(wob); ctx.scale(pulse, pulse);
      // dish
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.arc(2, 4, r, 0, TAU); ctx.fill();
      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r);
      g.addColorStop(0, sel ? '#fbf6e8' : '#d8d4ca'); g.addColorStop(1, sel ? '#cfc3a6' : '#8d8a82');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = sel ? 'rgba(255,236,170,0.95)' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = sel ? 4 : 2;
      ctx.beginPath(); ctx.arc(0, 0, r - 2, 0, TAU); ctx.stroke();
      if (sel && homeHint > 0) {
        ctx.strokeStyle = 'rgba(255,240,190,' + 0.6 * homeHint * (0.5 + 0.5 * Math.sin(t * 5)) + ')';
        ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, r * 1.22, 0, TAU); ctx.stroke();
      }
      ctx.globalAlpha = sel ? 1 : 0.8;
      C.icon(ctx, it.w, r * 0.72, t);
      ctx.restore();
    }
  };

  // ------------------------------------------------------------ lamp: slider + bulb
  C.drawLight = function (ctx, S, t) {
    const x = C.bx, y = C.by, r = C.ri * 0.62;
    const on = S.bulb === 1, broken = S.bulb === -1;
    const Lo = on ? S.L * S.flick : 0;
    // track
    const tw = C.tw, y0 = C.ty0, y1 = C.ty1;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    rr(ctx, x - tw - 3, y0 - tw - 3, 2 * tw + 6, y1 - y0 + 2 * tw + 6, tw + 3); ctx.fill();
    const tg = ctx.createLinearGradient(0, y0, 0, y1);
    tg.addColorStop(0, '#fff1b0'); tg.addColorStop(0.45, '#d7a44a'); tg.addColorStop(1, '#2a2622');
    ctx.fillStyle = tg; ctx.globalAlpha = 0.85;
    rr(ctx, x - tw, y0 - tw, 2 * tw, y1 - y0 + 2 * tw, tw); ctx.fill();
    ctx.globalAlpha = 1;
    // "just right" notch
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    const yn = y1 - 0.5 * (y1 - y0);
    ctx.fillRect(x - tw * 1.9, yn - 1.5, tw * 0.7, 3); ctx.fillRect(x + tw * 1.2, yn - 1.5, tw * 0.7, 3);
    // handle
    const hy = y1 - S.L * (y1 - y0), hr = C.ri * 0.48;
    const hg = ctx.createRadialGradient(x - hr * 0.3, hy - hr * 0.35, hr * 0.1, x, hy, hr);
    hg.addColorStop(0, '#ffffff'); hg.addColorStop(1, on ? '#e3b65a' : '#8a8f98');
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.arc(x + 2, hy + 3, hr, 0, TAU); ctx.fill();
    ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(x, hy, hr, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(80,60,30,0.5)'; ctx.lineWidth = 2; ctx.stroke();
    // sun / moon marks
    ctx.fillStyle = 'rgba(255,240,180,0.7)';
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; ctx.fillRect(x + tw * 2.6 + Math.cos(a) * 7 - 1, y0 + Math.sin(a) * 7 - 1, 2.5, 2.5); }
    ctx.beginPath(); ctx.arc(x + tw * 2.6, y0, 4, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(160,170,200,0.6)';
    ctx.beginPath(); ctx.arc(x + tw * 2.6, y1, 5, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(20,20,26,1)';
    ctx.beginPath(); ctx.arc(x + tw * 2.6 + 2.5, y1 - 1.5, 4.2, 0, TAU); ctx.fill();
    // bulb glow
    if (Lo > 0.01) {
      ctx.globalCompositeOperation = 'lighter';
      const s = r * (1.8 + 2.4 * Lo);
      ctx.globalAlpha = Math.min(1, 0.35 + Lo * 0.8);
      ctx.drawImage(N.ui.glow, x - s, y - s - r * 0.15, 2 * s, 2 * s);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    // bulb (screws in while being fixed)
    ctx.translate(x, y);
    if (broken) ctx.rotate(Math.sin(S.bulbFix * 1.3) * 0.25);
    ctx.fillStyle = '#9da2a9';
    rr(ctx, -r * 0.5, r * 0.55, r, r * 0.75, r * 0.15); ctx.fill();
    ctx.strokeStyle = 'rgba(60,64,70,0.8)'; ctx.lineWidth = 1.5;
    for (let k = 0; k < 3; k++) { const yy = r * (0.72 + k * 0.2) + (broken ? (S.bulbFix * 0.07 * r) % (0.2 * r) : 0); ctx.beginPath(); ctx.moveTo(-r * 0.5, yy); ctx.lineTo(r * 0.5, yy - r * 0.06); ctx.stroke(); }
    const bg = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
    if (broken) { bg.addColorStop(0, '#8b8f96'); bg.addColorStop(1, '#4b4e55'); }
    else if (on) { bg.addColorStop(0, '#fffdf0'); bg.addColorStop(0.5, N.rgba(N.mix([255, 226, 140], [255, 255, 250], Lo))); bg.addColorStop(1, '#e0a83a'); }
    else { bg.addColorStop(0, '#f3f4f6'); bg.addColorStop(1, '#a9adb5'); }
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.arc(0, 0, r, Math.PI * 0.72, Math.PI * 2.28); ctx.lineTo(r * 0.45, r * 0.6); ctx.lineTo(-r * 0.45, r * 0.6); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
    // filament
    ctx.strokeStyle = broken ? 'rgba(40,40,40,0.6)' : on ? 'rgba(255,170,40,0.95)' : 'rgba(110,110,110,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-r * 0.25, r * 0.5); ctx.lineTo(-r * 0.25, 0);
    if (!broken) { for (let k = 0; k <= 6; k++) ctx.lineTo(-r * 0.25 + (k * r * 0.5) / 6, k % 2 ? -r * 0.12 : r * 0.02); }
    else { ctx.lineTo(-r * 0.05, -r * 0.18); ctx.moveTo(r * 0.25, 0); ctx.lineTo(r * 0.08, -r * 0.1); }
    ctx.lineTo(r * 0.25, 0); ctx.lineTo(r * 0.25, r * 0.5); ctx.stroke();
    if (broken) {
      // a tiny crack and a little puff of smoke
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-r * 0.6, -r * 0.5); ctx.lineTo(-r * 0.3, -r * 0.3); ctx.lineTo(-r * 0.4, -r * 0.05); ctx.lineTo(-r * 0.1, r * 0.1); ctx.stroke();
      ctx.restore();
      drawSmoke(ctx, x, y - r, S.popT, r);
      ctx.save();
      // repair progress dots
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = k < S.bulbFix ? 'rgba(255,230,140,0.95)' : 'rgba(255,255,255,0.25)';
        ctx.beginPath(); ctx.arc(x - r * 0.7 + k * r * 0.7, y + r * 2.0, r * 0.16, 0, TAU); ctx.fill();
      }
    }
    if (S.bulbShine > 0) {
      ctx.restore(); ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU + t, rr2 = r * (1.4 + 1.5 * (1 - S.bulbShine));
        star4(ctx, x + Math.cos(a) * rr2, y + Math.sin(a) * rr2, r * 0.35 * S.bulbShine, 'rgba(255,240,180,' + S.bulbShine + ')');
      }
    }
    ctx.restore();
  };
  function drawSmoke(ctx, x, y, pt, r) {
    if (pt > 3) return;
    ctx.save();
    for (let k = 0; k < 6; k++) {
      const p = pt - k * 0.25;
      if (p < 0 || p > 2.2) continue;
      const a = (1 - p / 2.2) * 0.45;
      const yy = y - p * r * 1.6, xx = x + Math.sin(p * 3 + k) * r * 0.4, s = r * (0.35 + p * 0.5);
      const g = ctx.createRadialGradient(xx, yy, 0, xx, yy, s);
      g.addColorStop(0, 'rgba(225,225,230,' + a + ')'); g.addColorStop(1, 'rgba(225,225,230,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(xx, yy, s, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
    ctx.lineTo(x + w, y + h - r); ctx.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    ctx.lineTo(x + r, y + h); ctx.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    ctx.lineTo(x, y + r); ctx.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5); ctx.closePath();
  }

  // ------------------------------------------------------------ focus knob (brass)
  let FK = null;
  function makeFocusKnob(R, rs) {
    const o = R * 1.3, s = Math.ceil(o * 2 * rs);
    const mk = () => { const c = N.mkCanvas(s, s), g = c.getContext('2d'); g.scale(rs, rs); return [c, g]; };
    const [b, gb] = mk();
    const sg = gb.createRadialGradient(o, o + R * 0.1, R * 0.8, o, o + R * 0.1, R * 1.28);
    sg.addColorStop(0, 'rgba(0,0,0,0.55)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
    gb.fillStyle = sg; gb.fillRect(0, 0, o * 2, o * 2);
    const [r, g] = mk();
    const bg = g.createLinearGradient(o - R, o - R, o + R, o + R);
    bg.addColorStop(0, '#f4d98a'); bg.addColorStop(0.5, '#b88a35'); bg.addColorStop(1, '#6d4c17');
    g.fillStyle = bg; g.beginPath(); g.arc(o, o, R, 0, TAU); g.fill();
    for (let k = 0; k < 36; k++) {
      const a = (k / 36) * TAU;
      g.strokeStyle = k % 2 ? 'rgba(255,240,190,0.4)' : 'rgba(70,45,10,0.45)'; g.lineWidth = R * 0.05;
      g.beginPath(); g.moveTo(o + Math.cos(a) * R * 0.78, o + Math.sin(a) * R * 0.78); g.lineTo(o + Math.cos(a) * R * 0.98, o + Math.sin(a) * R * 0.98); g.stroke();
    }
    const cg = g.createRadialGradient(o - R * 0.2, o - R * 0.25, R * 0.05, o, o, R * 0.74);
    cg.addColorStop(0, '#fff3c8'); cg.addColorStop(0.7, '#d6ad5a'); cg.addColorStop(1, '#94692a');
    g.fillStyle = cg; g.beginPath(); g.arc(o, o, R * 0.74, 0, TAU); g.fill();
    // grip bar
    g.fillStyle = 'rgba(110,75,25,0.55)';
    g.beginPath(); g.ellipse(o, o - R * 0.5, R * 0.09, R * 0.14, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(o, o + R * 0.5, R * 0.09, R * 0.14, 0, 0, TAU); g.fill();
    FK = { b, r, o };
  }
  C.drawFocus = function (ctx, S, t, blur) {
    const x = C.fx, y = C.fy, R = C.Rf, o = FK.o;
    ctx.drawImage(FK.b, x - o, y - o, 2 * o, 2 * o);
    ctx.save(); ctx.translate(x, y); ctx.rotate(S.focusAng); ctx.drawImage(FK.r, -o, -o, 2 * o, 2 * o); ctx.restore();
    // a little lens in the middle shows how sharp the view is
    const lr = R * 0.36;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#1d3a5a';
    ctx.beginPath(); ctx.arc(0, 0, lr, 0, TAU); ctx.fill();
    const n = blur > 0.05 ? 3 : 1;
    for (let k = 0; k < n; k++) {
      const off = (k - (n - 1) / 2) * blur * lr * 0.35;
      ctx.globalAlpha = n > 1 ? 0.45 : 1;
      ctx.strokeStyle = '#bfe6ff'; ctx.lineWidth = Math.max(1.5, lr * 0.14 + blur * lr * 0.2);
      ctx.beginPath(); ctx.arc(off, 0, lr * 0.55, 0, TAU); ctx.stroke();
      ctx.fillStyle = '#e8f6ff';
      ctx.beginPath(); ctx.arc(off, 0, lr * 0.16, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, lr, 0, TAU); ctx.stroke();
    ctx.restore();
  };

  // ------------------------------------------------------------ stage lamps (graded)
  function lampSprite(col) {
    const k = col.join(',');
    if (!C.lampSpr[k]) C.lampSpr[k] = N.radialSprite(96, [[0, 'rgba(255,255,255,1)'], [0.18, N.rgba(N.mix(col, N.WHITE, 0.5), 1)], [0.45, N.rgba(col, 0.55)], [1, N.rgba(col, 0)]]);
    return C.lampSpr[k];
  }
  C.drawLamps = function (ctx, w, lit, gr, t) {
    const U = N.ui, Rd = U.Rd, n = lit.length;
    const cols = w === 'leaf' ? U.LAMP_COLORS : C.LAMPCOL[w];
    for (let k = 0; k < n; k++) {
      const a = (198 + (k * 66) / Math.max(1, n - 1)) * Math.PI / 180;
      const x = U.dx + Math.cos(a) * Rd * 1.5, y = U.dy + Math.sin(a) * Rd * 1.5;
      const r = Rd * 0.085;
      ctx.fillStyle = '#1b1c21';
      ctx.beginPath(); ctx.arc(x, y, r * 1.35, 0, TAU); ctx.fill();
      const L = lit[k], g = gr ? gr[k] : -1;
      if (L > 0) {
        const pulse = 1 + 0.15 * Math.sin(t * 3 + k);
        const pop = L < 1 ? 1 + 1.6 * Math.sin(L * Math.PI) : 1;
        const weak = g === 0 ? 0.55 : 1;
        const s = r * 4.2 * pulse * pop * weak;
        ctx.globalAlpha = Math.min(1, L * 1.5) * (g === 0 ? 0.7 : 1);
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(lampSprite(cols[k % cols.length]), x - s, y - s, 2 * s, 2 * s);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        if (g === 2) {
          ctx.save(); ctx.translate(x, y); ctx.rotate(t * 1.2 + k);
          star4(ctx, 0, 0, r * 2.2 * (0.85 + 0.15 * Math.sin(t * 4 + k)), 'rgba(255,228,120,0.85)');
          ctx.restore();
        } else if (g === 0) {
          ctx.strokeStyle = 'rgba(214,160,110,0.8)'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(x, y, r * 1.6, 0, TAU); ctx.stroke();
        }
      } else {
        ctx.fillStyle = 'rgba(90,92,100,0.6)';
        ctx.beginPath(); ctx.arc(x, y, r * 0.8, 0, TAU); ctx.fill();
      }
    }
  };

  // ------------------------------------------------------------ album button & overlay
  C.bumpAlbum = 0;
  C.drawAlbumButton = function (ctx, t) {
    const x = C.ax, y = C.ay, r = C.ra * (1 + 0.18 * Math.sin(Math.min(1, C.bumpAlbum) * Math.PI));
    C.bumpAlbum = Math.max(0, C.bumpAlbum - 1 / 50);
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; rr(ctx, -r + 2, -r * 0.8 + 4, 2 * r, 1.6 * r, r * 0.25); ctx.fill();
    const g = ctx.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, '#d0573f'); g.addColorStop(1, '#8a2c22');
    ctx.fillStyle = g; rr(ctx, -r, -r * 0.8, 2 * r, 1.6 * r, r * 0.25); ctx.fill();
    ctx.fillStyle = 'rgba(255,240,210,0.9)'; ctx.fillRect(-r * 0.92, -r * 0.72, r * 0.12, r * 1.44);
    // three photo circles on the cover
    const ids = P().SLOTS.filter((id) => P().disc[id]);
    for (let k = 0; k < 3; k++) {
      const cx = -r * 0.15 + (k - 1) * r * 0.52, cy = (k === 1 ? -0.12 : 0.18) * r, cr = r * 0.27;
      const id = ids[ids.length - 1 - k];
      ctx.fillStyle = 'rgba(255,250,240,0.95)';
      ctx.beginPath(); ctx.arc(cx, cy, cr + 2, 0, TAU); ctx.fill();
      const im = id ? P().thumb(id) : null;
      if (im) { ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, cr, 0, TAU); ctx.clip(); ctx.drawImage(im, cx - cr, cy - cr, 2 * cr, 2 * cr); ctx.restore(); }
      else { ctx.fillStyle = 'rgba(120,60,50,0.5)'; ctx.beginPath(); ctx.arc(cx, cy, cr, 0, TAU); ctx.fill(); }
    }
    // how many found: a row of tiny dots that fill up
    const n = P().count(), tot = P().SLOTS.length;
    for (let k = 0; k < tot; k++) {
      const col = k % 13, row = Math.floor(k / 13);
      ctx.fillStyle = k < n ? 'rgba(255,226,130,0.95)' : 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.arc(-r * 0.66 + col * r * 0.115, r * (0.52 + row * 0.13), r * 0.045, 0, TAU); ctx.fill();
    }
    ctx.restore();
  };
  const P = () => N.play;
  C.album = { open: false, t: 0 };
  C.albumGeom = function (V) {
    const n = 5, cell = Math.min(V.W, V.H) * 0.165, r = cell * 0.4;
    return { n, cell, r, x0: V.cx - (cell * (n - 1)) / 2, y0: V.cy - (cell * (n - 1)) / 2 };
  };
  C.drawAlbum = function (ctx, V, t) {
    const al = C.album;
    al.t = clamp(al.t + (al.open ? 1 : -1) / 14, 0, 1);
    if (al.t <= 0) return;
    const e = N.easeOutCubic(al.t);
    ctx.save();
    ctx.fillStyle = 'rgba(6,6,12,' + 0.82 * e + ')';
    ctx.fillRect(0, 0, V.W, V.H);
    const G = C.albumGeom(V);
    for (let k = 0; k < P().SLOTS.length; k++) {
      const id = P().SLOTS[k], d = P().disc[id];
      const i = k % G.n, j = Math.floor(k / G.n);
      const x = G.x0 + i * G.cell, y = G.y0 + j * G.cell;
      const r = G.r * (0.6 + 0.4 * e) * (d && d.g === 2 ? 1 + 0.03 * Math.sin(t * 3 + k) : 1);
      ctx.globalAlpha = e;
      if (d) {
        const col = C.ringCol(d.g, P().MISHAP[id]);
        ctx.fillStyle = N.rgba(col, 0.9);
        ctx.beginPath(); ctx.arc(x, y, r + 5, 0, TAU); ctx.fill();
        const im = P().thumb(id);
        ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
        if (im) ctx.drawImage(im, x - r, y - r, 2 * r, 2 * r);
        else { ctx.fillStyle = '#333'; ctx.fillRect(x - r, y - r, 2 * r, 2 * r); ctx.translate(x, y); C.icon(ctx, id, r * 0.7, t); }
        ctx.restore();
        if (d.g === 2 && !P().MISHAP[id]) { ctx.save(); ctx.translate(x + r * 0.72, y - r * 0.72); ctx.rotate(t); star4(ctx, 0, 0, r * 0.32, 'rgba(255,236,140,0.95)'); ctx.restore(); }
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        ctx.setLineDash([5, 6]);
        ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        ctx.save(); ctx.translate(x, y); ctx.globalAlpha = 0.18 * e; C.icon(ctx, id, r * 0.55, 0); ctx.restore();
      }
    }
    ctx.restore();
  };

  // photos flying from the eyepiece into the album
  C.drawFlies = function (ctx, V, dt) {
    for (const f of P().flies) {
      f.t += dt;
      const p = N.easeInOut(clamp((f.t - 0.15) / 0.95, 0, 1));
      const x = N.lerp(V.cx, C.ax, p), y = N.lerp(V.cy, C.ay, p) - Math.sin(Math.PI * p) * V.H * 0.12;
      const r = N.lerp(V.rEye * 0.32, C.ra * 0.5, p);
      const a = f.t < 0.15 ? f.t / 0.15 : 1 - smooth(1.0, 1.3, f.t);
      if (p >= 1 && !f.hit) { f.hit = true; C.bumpAlbum = 1; }
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = N.rgba(C.ringCol(f.g, P().MISHAP[f.id]), 1);
      ctx.beginPath(); ctx.arc(x, y, r + 5, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
      ctx.drawImage(f.c, x - r, y - r, 2 * r, 2 * r);
      ctx.restore();
    }
  };

  // ------------------------------------------------------------ helper hand
  // kind: spin | back | tap | up | down | rub
  C.drawHand = function (ctx, t, a, kind, x, y, r) {
    if (a <= 0.01) return;
    const U = N.ui;
    let fx = x, fy = y;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.lineCap = 'round';
    if (kind === 'spin' || kind === 'back') {
      const dir = kind === 'spin' ? 1 : -1, ph = dir * t * 2.4;
      fx = x + Math.cos(ph) * r; fy = y + Math.sin(ph) * r;
      for (let k = 0; k < 12; k++) {
        const a0 = ph - dir * 0.12 * (k + 1), a1 = ph - dir * 0.12 * k;
        ctx.strokeStyle = 'rgba(255,245,210,' + (0.75 * (1 - k / 12)) + ')';
        ctx.lineWidth = Math.max(3, r * 0.16) * (1 - k / 14);
        ctx.beginPath(); ctx.arc(x, y, r, Math.min(a0, a1), Math.max(a0, a1)); ctx.stroke();
      }
    } else if (kind === 'tap') {
      const p = (t * 1.4) % 1, press = p < 0.25 ? p / 0.25 : 0;
      fy = y - (1 - Math.sin(Math.PI * Math.min(1, p * 2))) * 0 - (p < 0.5 ? 0 : (p - 0.5) * 30);
      ctx.strokeStyle = 'rgba(255,255,255,' + 0.7 * (1 - p) + ')'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 10 + 40 * p, 0, TAU); ctx.stroke();
      void press;
    } else if (kind === 'up' || kind === 'down') {
      const p = (t * 0.8) % 1, e = N.easeInOut(p);
      fy = kind === 'up' ? y + r - 2 * r * e : y - r + 2 * r * e;
      ctx.strokeStyle = 'rgba(255,245,210,0.6)'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(x, kind === 'up' ? y + r : y - r); ctx.lineTo(x, fy); ctx.stroke();
    } else if (kind === 'rub') {
      fx = x + Math.sin(t * 7) * r;
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(x - r, y + 6); ctx.lineTo(x + r, y + 6); ctx.stroke();
    }
    const sc = Math.max(0.55, U.Rd / 95);
    ctx.translate(fx, fy);
    ctx.rotate(-0.45);
    ctx.scale(sc, sc);
    ctx.translate(3, 4);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    U.handPath(ctx); ctx.fill();
    ctx.translate(-3, -4);
    ctx.fillStyle = '#fffaf2';
    U.handPath(ctx); ctx.fill();
    ctx.strokeStyle = 'rgba(70,60,50,0.75)';
    ctx.lineWidth = 2.6; ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  };
  C.star4 = star4;
})();
