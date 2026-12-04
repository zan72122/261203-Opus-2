'use strict';
// f61 顕微鏡ズーム — main loop, camera, input, stage blending
(function () {
  const N = window.F61;
  const TAU = N.TAU, smooth = N.smooth, clamp = N.clamp;
  const qs = new URLSearchParams(location.search);
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d', { alpha: false });
  const layer = document.createElement('canvas');
  const lctx = layer.getContext('2d');
  const V = (N.V = { W: 0, H: 0, rs: 1, k0: 1, cx: 0, cy: 0, rEye: 0, theta: 0, C0: [0, 0], texQ: 1, cam: null });
  const PIX_BUDGET = qs.has('budget') ? +qs.get('budget') : 2.3e6;
  let qScale = 1;
  const PL = N.play, C = N.ctl;

  const Z_EVENT = 5.45;      // the turning point (jewel cells)
  const GAIN = 0.075;        // zoom (ln units) per radian of dial
  N.Z_EVENT = Z_EVENT;

  const sched = new N.Scheduler();
  const pyrA = new N.Pyramid({ name: 'A', z0: 0, z1: 4.2, fullBase: true, fullBaseUntil: 2.3, draw: (c, w, s, l) => N.leaf.drawA(c, w, s, l) });
  const pyrC = new N.Pyramid({ name: 'C', z0: 3.45, z1: 6.0, draw: (c, w, s, l) => N.leaf.drawC(c, w, s, l) });
  const pyrD = new N.Pyramid({ name: 'D', z0: 5.2, z1: 8.0, draw: (c, w, s, l) => N.cells.drawD(c, w, s, l) });
  sched.add(pyrA); sched.add(pyrC); sched.add(pyrD);

  const S = (N.S = {
    z: 0, pending: 0, zv: 0, dial: 0, t: 0, lastInput: 0, everTouched: false,
    ev: { state: 0, t: 0, chimed: false, g: 1 },
    rev: null, lit: [1, 0, 0, 0, 0, 0], gTime: 0, tickAcc: 0,
  });
  PL.init(S);

  const viewOf = (w, z) => (w === 'leaf' ? { S: V.k0 * Math.exp(z), P: V.cam(z) } : N.alt.view(z));
  N.viewOf = viewOf;

  // ------------------------------------------------------------ layout
  function layout() {
    V.W = Math.max(320, window.innerWidth);
    V.H = Math.max(320, window.innerHeight);
    const dpr = window.devicePixelRatio || 1;
    V.rs = Math.max(0.6, Math.min(dpr, Math.sqrt(PIX_BUDGET / (V.W * V.H))) * qScale);
    cv.width = Math.round(V.W * V.rs); cv.height = Math.round(V.H * V.rs);
    cv.style.width = V.W + 'px'; cv.style.height = V.H + 'px';
    layer.width = cv.width; layer.height = cv.height;
    V.cx = V.W / 2; V.cy = V.H / 2;
    V.rEye = 0.47 * Math.min(V.W, V.H);
    const land = V.W >= V.H * 1.05;
    V.theta = land ? -0.36 : -1.17;
    N.leaf.build(V.theta);
    const c = Math.cos(V.theta), s = Math.sin(V.theta);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const pts = N.leaf.outline.concat([[-0.17 * N.leaf.L, 0]]);
    for (const p of pts) {
      const x = c * p[0] - s * p[1], y = s * p[0] + c * p[1];
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    V.k0 = Math.min((V.W * 0.84) / (x1 - x0), (V.H * 0.84) / (y1 - y0));
    const T = N.leaf.target;
    const qT = [c * T[0] - s * T[1], s * T[0] + c * T[1]];
    const shX = land ? -0.04 * V.W : -0.02 * V.W, shY = land ? -0.02 * V.H : -0.04 * V.H;
    V.C0 = [(x0 + x1) / 2 - qT[0] - shX / V.k0, (y0 + y1) / 2 - qT[1] - shY / V.k0];
    V.cam = (z) => { const f = Math.exp(-2 * z); return [V.C0[0] * f, V.C0[1] * f]; };
    const sw = [V.C0[0] - (0.12 * V.W) / V.k0, V.C0[1] - (0.3 * V.H) / V.k0];
    V.sheenLocal = [c * sw[0] + s * sw[1] + T[0], -s * sw[0] + c * sw[1] + T[1]];
    pyrA.layout(V); pyrC.layout(V); pyrD.layout(V);
    N.ui.layout(V);
    C.layout(V);
    N.alt.layout(V);
    if (N.cells.layout) N.cells.layout(V);
    if (N.deep.layout) N.deep.layout(V);
    // the first view must exist before the first frame
    const l0 = pyrA.levels[0];
    while (l0.state < 2) pyrA.work(l0);
  }

  // ------------------------------------------------------------ input
  const ptrs = new Map();
  function canZoom() { return !S.rev && !S.swap; }
  // turning forward: zoom in
  function feedIn(rot) {
    if (!canZoom()) return;
    S.lastZoom = S.t;
    S.spinIn += rot;
    if (S.bump) { if (rot > 0.05) N.audio.knock(); return; }
    if (S.z >= PL.zMax(S) - 0.03) { N.audio.stop(); return; }
    S.pending = Math.min(S.pending + rot * GAIN, 1.0);
    S.tickAcc += rot;
    if (S.tickAcc > 0.32) { S.tickAcc = 0; N.audio.tick(S.z); }
    if (N.cells.onSpin) N.cells.onSpin(rot);
  }
  // turning backwards: zoom out (and lift the lens if it touched the slide)
  function feedOut(rot) {
    if (!canZoom()) return;
    S.lastZoom = S.t;
    if (S.bump) S.fo -= rot * 0.3;
    if (S.z <= 0.005 && S.pending <= 0) { N.audio.stop(); return; }
    if (S.ev.state === 1) return;
    S.pending = Math.max(S.pending - rot * GAIN * 0.8, -1.0);
    S.tickAcc += rot;
    if (S.tickAcc > 0.32) { S.tickAcc = 0; N.audio.tick(Math.max(0, S.z - 2)); }
  }
  function angDiff(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
  function fingerVisible() {
    const f = S.finger;
    if (!f) return false;
    if (f.kind === 'haze' || f.centered) return true;
    return 1 - smooth(f.z0 + 1.4, f.z0 + 2.4, S.z) > 0.15;
  }
  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    N.audio.unlock();
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    const x = e.clientX, y = e.clientY;
    S.lastInput = S.t; S.everTouched = true;
    if (C.album.open) { C.album.open = false; N.audio.open(); ptrs.set(e.pointerId, { role: 'none' }); return; }
    if (C.hitAlbum(x, y)) { C.album.open = true; N.audio.open(); ptrs.set(e.pointerId, { role: 'none' }); return; }
    const it = C.hitItem(x, y);
    if (it >= 0) { trayTap(it); ptrs.set(e.pointerId, { role: 'none' }); return; }
    if (C.hitBulb(x, y)) { PL.bulbTap(S); ptrs.set(e.pointerId, { role: 'none' }); return; }
    if (C.hitTrack(x, y)) { PL.setLight(S, C.trackVal(y)); ptrs.set(e.pointerId, { role: 'slider' }); return; }
    if (C.hitFocus(x, y)) { ptrs.set(e.pointerId, { role: 'focus', x, y, t0: S.t, moved: 0, ang: Math.atan2(y - C.fy, x - C.fx) }); return; }
    const onDial = N.ui.hitDial(x, y);
    ptrs.set(e.pointerId, { role: onDial ? 'dial' : 'view', x, y, t0: S.t, moved: 0, ang: Math.atan2(y - N.ui.dy, x - N.ui.dx), pressed: false });
  }, { passive: false });
  cv.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    if (p.role === 'none') return;
    const x = e.clientX, y = e.clientY;
    S.lastInput = S.t;
    if (p.role === 'slider') { PL.setLight(S, C.trackVal(y)); return; }
    if (p.role === 'focus') {
      const a = Math.atan2(y - C.fy, x - C.fx), da = angDiff(a - p.ang);
      p.ang = a; p.moved += Math.hypot(x - p.x, y - p.y); p.x = x; p.y = y;
      PL.focusTurn(S, da);
      return;
    }
    const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy);
    p.moved += d;
    if (S.rev || S.swap) { p.x = x; p.y = y; return; }
    if (p.role === 'dial') {
      const a = Math.atan2(y - N.ui.dy, x - N.ui.dx);
      const da = angDiff(a - p.ang);
      p.ang = a;
      S.dial += da;
      if (da >= 0) feedIn(da); else feedOut(-da);
    } else if (fingerVisible() && p.moved > 10) {
      S.finger.lastWipe = [x, y];
      PL.wipe(S, dx, dy);
    } else if (S.askew && p.moved > 10) {
      PL.pushDrag(S, d);
    } else if (p.moved > 10) {
      const rot = d / N.ui.Rd;
      S.dial += rot * 0.6;
      feedIn(rot * 0.75);
    }
    p.x = x; p.y = y;
  }, { passive: false });
  function up(e) {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    ptrs.delete(e.pointerId);
    if (p.role === 'focus' && p.moved < 12 && S.t - p.t0 < 0.45) { PL.focusTap(S); return; }
    if (p.role !== 'view' && p.role !== 'dial') return;
    if (!S.rev && !S.swap && !p.pressed && p.moved < 14 && S.t - p.t0 < 0.4) tapView(p.x, p.y, p.role === 'dial');
  }
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => {
    e.preventDefault(); N.audio.unlock(); S.lastInput = S.t; S.everTouched = true;
    const r = Math.abs(e.deltaY) * 0.004;
    if (e.deltaY >= 0) { S.dial += r; feedIn(r); } else { S.dial -= r; feedOut(r); }
  }, { passive: false });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === ' ') { S.lastInput = S.t; S.dial += 0.4; feedIn(0.4); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { S.lastInput = S.t; S.dial -= 0.4; feedOut(0.4); }
  });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('dblclick', (e) => e.preventDefault());

  // a quick tap somewhere in the view
  function tapView(x, y, onDial) {
    let handled = false;
    if (!onDial) {
      if (S.askew) { PL.push(S); return; }
      const w = PL.eff(S);
      if (w === 'finger') handled = N.alt.tapFinger(S.finger, V, viewOf(S.world, S.z), x, y);
      else if (w === 'leaf') handled = N.taps ? N.taps.leaf(S, V, x, y) : false;
      else handled = N.alt.tap(w, V, S.z, x, y);
    }
    // a small helpful nudge forward, smaller when the tap did something else
    if (!S.bump && S.z < PL.zMax(S) - 0.05) {
      S.pending = Math.min(S.pending + (handled ? 0.03 : 0.16), 1.0);
      S.dialKick = (S.dialKick || 0) + (handled ? 0.2 : 0.9);
      S.lastZoom = S.t;
    }
    if (!handled) { N.audio.tick(S.z); if (N.cells.onSpin) N.cells.onSpin(1.5); }
  }

  // specimen tray
  function trayTap(k) {
    const w = C.WORLDS[k];
    C.items[k].wob = 0.5;
    if (S.rev || S.swap) return;
    if (w === S.world) {
      // the same specimen again: back to the start
      if (S.z > 0.35) startReverse(); else N.audio.knock();
      return;
    }
    // changing the slide is smooth from low power, but rushing it while zoomed in knocks it crooked
    if (S.z < 1.0) startSwap(w, false);
    else startReverse({ fast: true, then: w });
  }
  function startSwap(w, askew) {
    S.swap = { t: 0, to: w, askew, switched: false };
    S.pending = 0; S.zv = 0;
    N.audio.swish();
  }

  function startReverse(opt) {
    opt = opt || {};
    const dur = opt.fast ? 0.95 : clamp(1.6 + S.z * 0.3, 2.2, 6);
    S.rev = { z0: S.z, t: 0, dur, then: opt.then || null };
    S.pending = 0; S.zv = 0;
    N.audio.whoosh(S.rev.dur);
  }
  function resetRun() {
    S.ev = { state: 0, t: 0, chimed: false, g: 1 };
    PL.resetLamps(S, S.world);
    if (S.finger) PL.resetLamps(S, 'finger');
    S.gTime = 0; S.lastInput = S.t; S.lastZoom = S.t; S.t0Cycle = S.t;
  }

  // ------------------------------------------------------------ update
  const autoplay = qs.has('auto') ? +qs.get('auto') || 0.3 : 0;
  let lastUpg = 0;
  function update(dt) {
    S.t += dt;
    PL.update(dt, S, V);
    if (S.swap) {
      const sw = S.swap;
      sw.t += dt;
      if (sw.t >= 0.5 && !sw.switched) {
        sw.switched = true;
        S.world = sw.to; S.z = 0; S.pending = 0; S.zv = 0; S.finger = null;
        N.alt.clearFx(); N.taps.clear();
        resetRun();
      }
      if (sw.t >= 1) { S.swap = null; if (sw.askew) PL.makeAskew(S, V); }
      return;
    }
    if (S.rev) {
      S.rev.t += dt;
      const p = S.rev.t / S.rev.dur;
      S.z = S.rev.z0 * (1 - N.easeInOut(p));
      S.dial -= dt * 6 * Math.sin(Math.PI * clamp(p, 0, 1));
      if (p >= 1) {
        const then = S.rev.then;
        S.z = 0; S.rev = null;
        resetRun();
        if (then) startSwap(then, true);
      }
      return;
    }
    const eff = PL.eff(S);
    if (S.dialKick) { const k = Math.min(S.dialKick, dt * 6); S.dial += k; S.dialKick -= k; }
    // gentle assistance: nobody needs precise control
    const idle = S.t - Math.max(S.lastZoom || 0, 0);
    const tc = S.t - (S.t0Cycle || 0);
    let auto = autoplay;
    const th = PL.LAMPS[eff];
    const cap = eff === 'leaf' ? 99 : th[th.length - 1] + 0.05;
    if (!S.bump && !C.album.open && S.z < cap) {
      if (idle > 5.5) auto = Math.max(auto, 0.1);
      if (eff === 'leaf' && S.world === 'leaf' && tc > 20 && S.z < Z_EVENT) auto = Math.max(auto, (Z_EVENT + 0.03 - S.z) / Math.max(4, 52 - tc));
    } else auto = 0;
    if (auto > 0) { S.pending = Math.min(1, Math.max(0, S.pending) + auto * dt); S.dial += (auto * dt) / GAIN * 0.5; }
    // turning point event (only while looking at the leaf itself)
    if (S.ev.state === 0 && S.z >= Z_EVENT && eff === 'leaf' && S.world === 'leaf') {
      S.ev.state = 1; S.ev.t = 0; N.audio.dim();
    }
    if (S.ev.state === 1) {
      S.ev.t += dt;
      if (S.ev.t >= 0.75 && !S.ev.chimed) {
        S.ev.chimed = true;
        S.ev.g = PL.grade(S, 'leaf');
        N.audio.ignite();
        if (S.ev.g !== 1) N.audio.grade(S.ev.g);
        if (N.cells.burst) N.cells.burst(S.ev.g);
      }
      if (S.ev.t >= 3.2) S.ev.state = 2;
    }
    // zooming back out past the turning point lets it happen again
    if (S.ev.state === 2 && S.z < Z_EVENT - 0.75) S.ev = { state: 0, t: 0, chimed: false, g: 1 };
    let vmax = 0.34;
    if (S.z > 7.0) vmax = 0.42;
    if (S.z > 11.6) vmax = 0.36;
    if (S.world !== 'leaf' || eff !== 'leaf') vmax = 0.36;
    if (S.ev.state === 1) { vmax = 0.04; if (S.pending < 0) S.pending = 0; }
    if (S.bump && S.pending > 0) S.pending = 0;
    const target = clamp(S.pending * 3.2, -vmax, vmax);
    S.zv += (target - S.zv) * (1 - Math.exp(-dt * 5));
    let dz = S.zv * dt;
    if (dz > 0) dz = Math.min(dz, Math.max(0, S.pending)); else dz = Math.max(dz, Math.min(0, S.pending));
    S.z += dz; S.pending -= dz;
    const zMax = PL.zMax(S);
    if (S.z < 0) { S.z = 0; S.pending = Math.max(0, S.pending); S.zv = Math.max(0, S.zv); }
    if (S.z > zMax) { S.z = zMax; S.pending = Math.min(0, S.pending); S.zv = Math.min(0, S.zv); }
    // stage lamps, graded
    const lit = S.litW[eff], gr = S.grW[eff];
    S.lit = lit;
    for (let k = 1; k < th.length; k++) {
      const evLamp = eff === 'leaf' && k === 3;
      const on = evLamp ? (S.ev.state >= 1 && S.ev.t > 0.75) || S.ev.state === 2 : S.z >= th[k];
      const id = PL.lampId(eff, k);
      if (on && lit[k] === 0) {
        lit[k] = 0.001;
        const g = evLamp ? S.ev.g : PL.grade(S, eff);
        gr[k] = g;
        if (!evLamp) { N.audio.stage(k); if (g !== 1) N.audio.grade(g); }
        if (id) PL.discover(S, id, g, evLamp ? 1.9 : 0.45);
      } else if (on && lit[k] >= 1 && gr[k] < 2 && S.t - lastUpg > 1.2) {
        // fixing the light or the focus while still there makes it better
        const next = k + 1 < th.length ? (eff === 'leaf' && k + 1 === 3 ? Z_EVENT : th[k + 1]) : 99;
        const lo = evLamp ? Z_EVENT : th[k];
        if (S.z >= lo && S.z < next && (!evLamp || S.ev.state === 2)) {
          const g = PL.grade(S, eff);
          if (g > gr[k]) { gr[k] = g; lastUpg = S.t; N.audio.grade(g); if (id) PL.discover(S, id, g, 0.3); }
        }
      }
      if (lit[k] > 0 && lit[k] < 1) lit[k] = Math.min(1, lit[k] + dt * 1.2);
    }
    if (S.z > 12.3 && eff === 'leaf') S.gTime += dt; else S.gTime = 0;
    // after a long, quiet stay in the pattern world, drift home by itself
    if (S.gTime > 20 && S.t - S.lastInput > 75) startReverse();
    // pressing and holding on the glass leaves a fingerprint
    for (const p of ptrs.values()) {
      if (p.role !== 'view' || p.pressed) continue;
      if (p.moved < 18 && S.t - p.t0 > 0.75) {
        p.pressed = true;
        const f = S.finger;
        if (!f || f.a < 0.6) PL.pressFinger(S, V, p.x, p.y, viewOf(S.world, S.z));
        else { f.a = 1; N.audio.munyu(); }
      }
    }
  }

  // ------------------------------------------------------------ draw
  // pixels outside the eyepiece field are hidden, so stages only paint
  // inside this box (device pixels)
  const box = { x: 0, y: 0, w: 1, h: 1 };
  function setBox(R) {
    const x0 = Math.max(0, Math.floor((V.cx - R - 4) * V.rs)), y0 = Math.max(0, Math.floor((V.cy - R - 4) * V.rs));
    const x1 = Math.min(cv.width, Math.ceil((V.cx + R + 4) * V.rs)), y1 = Math.min(cv.height, Math.ceil((V.cy + R + 4) * V.rs));
    box.x = x0; box.y = y0; box.w = Math.max(1, x1 - x0); box.h = Math.max(1, y1 - y0);
  }
  function clipBox(c) {
    c.beginPath();
    c.rect(box.x / V.rs, box.y / V.rs, box.w / V.rs, box.h / V.rs);
    c.clip();
  }
  function withAlpha(a, fn) {
    if (a >= 0.999) { fn(ctx); return; }
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.clearRect(box.x, box.y, box.w, box.h);
    lctx.setTransform(V.rs, 0, 0, V.rs, 0, 0);
    lctx.globalAlpha = 1; lctx.globalCompositeOperation = 'source-over';
    lctx.save();
    clipBox(lctx);
    fn(lctx);
    lctx.restore();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = a;
    ctx.drawImage(layer, box.x, box.y, box.w, box.h, box.x, box.y, box.w, box.h);
    ctx.restore();
  }
  function eyeR(z, eff) {
    if (eff === 'leaf') return N.ui.eyeRadius(V, z);
    const Rfull = Math.hypot(V.W, V.H) * 0.53;
    return N.lerp(Rfull, V.rEye, N.easeInOut(smooth(0.15, 1.7, z)));
  }

  let lastDrawInfo = '';
  function drawLeaf(z, t, ev, info) {
    const P = V.cam(z);
    let evOn = ev.state >= 1;
    let dimA = ev.state === 1 ? smooth(0, 0.75, ev.t) : ev.state === 2 ? 1 : 0;
    let reveal = ev.state === 1 ? N.easeOutCubic((ev.t - 0.75) / 2.0) : ev.state === 2 ? 1 : 0;
    if (S.rev || (ev.state === 2 && z < Z_EVENT)) {
      // going home: the jewel world closes back into the leaf it came from
      const r = smooth(Z_EVENT - 0.7, Z_EVENT - 0.05, z);
      reveal = r; dimA = r; evOn = r > 0;
    }
    const aC = smooth(3.5, 4.3, z);
    const aE = smooth(7.2, 7.9, z), aF = smooth(9.25, 9.95, z), aG = smooth(11.3, 12.0, z);
    if (aG < 1) {
      if (z < 4.35 && reveal < 1) { pyrA.render(ctx, V, z, P); info.push('A'); }
      if (aC > 0 && reveal < 1 && z < 6.4) { withAlpha(aC, (c) => pyrC.render(c, V, z, P)); info.push('C'); }
      if (dimA > 0 && reveal < 1) {
        ctx.fillStyle = 'rgba(2,2,6,' + 0.94 * dimA + ')';
        ctx.fillRect(0, 0, V.W, V.H);
      }
      if (evOn && reveal > 0 && aE < 1 && z < 8.2) {
        if (reveal < 1) {
          ctx.save();
          ctx.beginPath(); ctx.arc(V.cx, V.cy, V.rEye * 1.25 * reveal, 0, TAU); ctx.clip();
          pyrD.render(ctx, V, z, P);
          ctx.restore();
        } else pyrD.render(ctx, V, z, P);
        N.cells.drawDOverlay(ctx, V, z, P, t, reveal);
        info.push('D');
      }
      const fCovers = aF >= 0.999 && N.deep.coversView(V, z, P, N.ui.eyeRadius(V, z));
      if (aE > 0 && z < 10.6 && !fCovers) { withAlpha(aE, (c) => N.cells.drawE(c, V, z, P, t)); info.push('E'); }
      if (aF > 0) { withAlpha(aF, (c) => N.deep.drawF(c, V, z, P, t)); info.push('F'); }
    }
    if (aG > 0) { withAlpha(aG, (c) => N.deep.drawG(c, V, z, t)); info.push('G'); }
    if (ev.state === 1) N.cells.drawIgnition(ctx, V, ev.t, reveal);
    if (N.taps && N.taps.drawLeaf) N.taps.drawLeaf(ctx, V, z, P, t);
  }

  let lastFrameT = 0;
  function draw() {
    const z = S.z, t = S.t, ev = S.ev;
    const fdom = PL.fingerDom(S), eff = PL.eff(S), o = PL.o;
    ctx.setTransform(V.rs, 0, 0, V.rs, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, V.W, V.H);
    const info = [];
    const R = eyeR(z, eff);
    setBox(R);
    ctx.save();
    clipBox(ctx);
    try {
      if (fdom < 0.999) {
        if (S.world === 'leaf') drawLeaf(z, t, ev, info);
        else { N.alt.draw(ctx, V, S.world, z, t, o); info.push(S.world); }
      }
      ctx.setTransform(V.rs, 0, 0, V.rs, 0, 0);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      if (S.finger) { N.alt.drawFinger(ctx, V, S.finger, viewOf(S.world, z), z, t, fdom, o); info.push('f'); }
    } catch (err) {
      // never leave the canvas state broken: unwind and carry on
      if (!N.drawErr) { N.drawErr = err; console.error(err); }
      for (let k = 0; k < 40; k++) ctx.restore();
      ctx.save(); clipBox(ctx);
    }
    // what the optics do to the picture
    N.optics.xform(ctx, cv, box, V, PL.viewXform(S, V));
    ctx.setTransform(V.rs, 0, 0, V.rs, 0, 0);
    N.optics.blur(ctx, cv, box, o.blur, o.glow);
    if (o.deep > 0.01) N.optics.drawDeep(ctx, V, z, V.cam(z), o.deep);
    ctx.setTransform(V.rs, 0, 0, V.rs, 0, 0);
    if (o.luminous && o.blurFo > 0.4) N.optics.drawBokeh(ctx, V, (o.blurFo - 0.4) / 0.6, t, N.cells.PAL);
    if (o.surf > 0.01) N.optics.drawSurf(ctx, V, o.surf, t);
    N.optics.exposure(ctx, V, box, o);
    N.optics.drawDisco(ctx, V, o.disco, t);
    N.optics.drawFx(ctx, V, PL.fx, t);
    ctx.restore();
    // eyepiece
    const dark = eff === 'leaf' && z > 5.3 ? 1 : 0;
    N.ui.drawEyepiece(ctx, V, z, dark);
    // UI
    const dt = clamp(t - lastFrameT, 0, 0.05); lastFrameT = t;
    const idle = t - S.lastInput;
    const hint = pickHint(idle);
    const hintA = hint && hint[0] === 'dial' ? hint[1] : 0;
    C.drawTray(ctx, S, t, smooth(6, 7.5, S.gTime));
    C.drawLight(ctx, S, t);
    C.drawFocus(ctx, S, t, o.blurFo);
    C.drawLamps(ctx, eff, S.litW[eff], S.grW[eff], t);
    N.ui.drawDial(ctx, S.dial, t, hintA, Math.min(0.35, Math.max(0, S.zv) * 1.2));
    C.drawAlbumButton(ctx, t);
    if (hint) {
      if (hint[0] === 'dial') C.drawHand(ctx, t, hint[1], 'spin', N.ui.dx, N.ui.dy, N.ui.Rd * 0.62);
      else C.drawHand(ctx, t, hint[1], hint[0], hint[2], hint[3], hint[4]);
    }
    // a ring grows under a finger pressed on the glass
    for (const p of ptrs.values()) {
      if (p.role !== 'view' || p.pressed || p.moved > 18) continue;
      const k = smooth(0.2, 0.75, t - p.t0);
      if (k <= 0) continue;
      ctx.strokeStyle = 'rgba(255,236,210,' + 0.7 * k + ')'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x, p.y, 18 + 26 * k, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke();
    }
    C.drawFlies(ctx, V, dt);
    C.drawAlbum(ctx, V, t);
    lastDrawInfo = info.join('');
  }
  // the helper hand points at what would help right now
  function pickHint(idle) {
    if (S.rev || S.swap || C.album.open) return null;
    const o = PL.o, U = N.ui, R = V.rEye;
    const a = smooth(2.6, 3.4, idle);
    if (a > 0) {
      if (S.bump || o.far > 0.5) return ['back', a, U.dx, U.dy, U.Rd * 0.62];
      if (S.bulb === -1) return ['tap', a, C.bx, C.by];
      if (S.askew) return ['tap', a, V.cx + R * 0.15, V.cy + R * 0.1];
      if (S.finger && S.finger.kind === 'haze') return ['rub', a, V.cx, V.cy + R * 0.25, R * 0.25];
      const mid = (C.ty0 + C.ty1) / 2, half = (C.ty1 - C.ty0) * 0.38;
      if (!o.luminous && o.dark > 0.6) return ['up', a, C.bx, mid, half];
      if (o.white > 0.5) return ['down', a, C.bx, mid, half];
      // show the way back to sharp: turn the focus knob the other way
      if (o.blurFo > 0.35 && o.deep < 0.5 && o.surf < 0.5) return [S.fo > 0 ? 'back' : 'spin', a, C.fx, C.fy, C.Rf * 0.62];
    }
    const eff = PL.eff(S), th = PL.LAMPS[eff];
    const a0 = !S.everTouched ? smooth(1.2, 2.2, S.t) : smooth(5, 6, S.t - Math.max(S.lastInput, S.lastZoom || 0));
    const more = eff === 'leaf' ? S.z < Z_EVENT + 0.5 : S.z < th[th.length - 1];
    return more && a0 > 0 ? ['dial', a0] : null;
  }

  // ------------------------------------------------------------ loop
  const stats = { frames: 0, drawMs: 0, acc: 0, fps: 0, lastFps: 0, slow: 0, maxDraw: 0 };
  N.stats = stats;
  const showFps = qs.has('fps');
  let last = performance.now();
  let running = true;
  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    update(dt);
    const t0 = performance.now();
    draw();
    PL.afterDraw(S, V, cv);
    const t1 = performance.now();
    const dm = t1 - t0;
    stats.drawMs = stats.drawMs * 0.95 + dm * 0.05;
    if (dm > stats.maxDraw) stats.maxDraw = dm;
    const quiet = S.t - S.lastInput > 1.5 && Math.abs(S.zv) < 0.02 && !S.rev;
    if (S.world === 'leaf') sched.step(S.z, S.rev || S.zv < -0.01 ? -1 : 1, quiet ? 14 : 7);
    stats.frames++;
    stats.acc += dt;
    if (stats.acc >= 1) {
      stats.fps = stats.frames / stats.acc;
      // adaptive quality: if the device struggles, render fewer pixels
      if (stats.fps < 40 && stats.acc > 0) stats.slow++; else stats.slow = Math.max(0, stats.slow - 1);
      if (stats.slow >= 3 && qScale > 0.7 && !qs.has('fixq')) { qScale *= 0.85; stats.slow = 0; softResize(); }
      stats.frames = 0; stats.acc = 0;
    }
    if (showFps) {
      ctx.setTransform(V.rs, 0, 0, V.rs, 0, 0);
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(4, 4, 360, 20);
      ctx.fillStyle = '#0f0'; ctx.font = '12px monospace';
      ctx.fillText('fps ' + stats.fps.toFixed(0) + ' draw ' + stats.drawMs.toFixed(1) + 'ms z ' + S.z.toFixed(2) + ' fo ' + S.fo.toFixed(2) + ' E ' + PL.o.E.toFixed(2) + ' ' + lastDrawInfo, 8, 18);
    }
    requestAnimationFrame(frame);
  }
  function softResize() {
    // only the output resolution changes; textures stay
    const dpr = window.devicePixelRatio || 1;
    V.rs = Math.max(0.6, Math.min(dpr, Math.sqrt(PIX_BUDGET / (V.W * V.H))) * qScale);
    cv.width = Math.round(V.W * V.rs); cv.height = Math.round(V.H * V.rs);
    layer.width = cv.width; layer.height = cv.height;
  }

  let resizeT = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => {
      if (Math.abs(window.innerWidth - V.W) < 2 && Math.abs(window.innerHeight - V.H) < 2) return;
      layout();
    }, 200);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { running = false; N.audio.suspend(); }
    else if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  });

  // ------------------------------------------------------------ test hooks
  N.test = {
    setZ(z, evDone) {
      S.z = z; S.pending = 0; S.zv = 0; S.everTouched = true; S.lastInput = S.t; S.lastZoom = S.t;
      if (evDone && z >= Z_EVENT && S.world === 'leaf') S.ev = { state: 2, t: 9, chimed: true, g: 1 };
    },
    world(w) { S.world = w; S.z = 0; S.finger = null; resetRun(); },
    pending() { return sched.pending(S.z); },
    pump(ms) { const t0 = performance.now(); while (performance.now() - t0 < ms && sched.pending(S.z) > 0) sched.step(S.z, 1, 50); return sched.pending(S.z); },
    sched, S, V, tray: trayTap, tap: tapView, feedIn, feedOut, startReverse,
    info: () => lastDrawInfo,
    // average cost of one fully rasterised frame (ms)
    bench(n) {
      ctx.getImageData(0, 0, 1, 1);
      const t0 = performance.now();
      for (let i = 0; i < n; i++) { S.t += 1 / 60; draw(); ctx.getImageData(0, 0, 1, 1); }
      return (performance.now() - t0) / n;
    },
  };

  // ------------------------------------------------------------ start
  N.leaf.initAssets();
  if (N.cells.init) N.cells.init();
  if (N.deep.init) N.deep.init();
  N.optics.init();
  N.alt.init();
  layout();
  if (qs.has('w')) N.test.world(qs.get('w'));
  if (qs.has('z')) N.test.setZ(+qs.get('z'), true);
  if (qs.has('clear')) PL.clearAlbum();
  S.lastInput = 0;
  requestAnimationFrame((t) => { last = t; requestAnimationFrame(frame); });
})();
