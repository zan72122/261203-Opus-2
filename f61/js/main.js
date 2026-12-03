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
    ev: { state: 0, t: 0, chimed: false },
    rev: null, lit: [1, 0, 0, 0, 0, 0], gTime: 0, tickAcc: 0,
  });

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
    if (N.cells.layout) N.cells.layout(V);
    if (N.deep.layout) N.deep.layout(V);
    // the first view must exist before the first frame
    const l0 = pyrA.levels[0];
    while (l0.state < 2) pyrA.work(l0);
  }

  // ------------------------------------------------------------ input
  const ptrs = new Map();
  function feed(rot) {
    S.pending = Math.min(S.pending + rot * GAIN, 1.0);
    S.tickAcc += rot;
    if (S.tickAcc > 0.32) { S.tickAcc = 0; N.audio.tick(S.z); }
    if (N.cells.onSpin) N.cells.onSpin(rot);
  }
  function angDiff(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    N.audio.unlock();
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    const x = e.clientX, y = e.clientY;
    S.lastInput = S.t; S.everTouched = true;
    if (N.ui.hitRestart(x, y) && !S.rev) { startReverse(); return; }
    ptrs.set(e.pointerId, { x, y, t0: S.t, moved: 0, onDial: N.ui.hitDial(x, y), ang: Math.atan2(y - N.ui.dy, x - N.ui.dx) });
  }, { passive: false });
  cv.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    const x = e.clientX, y = e.clientY;
    const d = Math.hypot(x - p.x, y - p.y);
    p.moved += d;
    if (S.rev) { p.x = x; p.y = y; return; }
    S.lastInput = S.t;
    if (p.onDial) {
      const a = Math.atan2(y - N.ui.dy, x - N.ui.dx);
      const da = angDiff(a - p.ang);
      p.ang = a;
      S.dial += da;
      feed(Math.abs(da));
    } else {
      const rot = d / N.ui.Rd;
      S.dial += rot * 0.6;
      feed(rot * 0.75);
    }
    p.x = x; p.y = y;
  }, { passive: false });
  function up(e) {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    ptrs.delete(e.pointerId);
    if (!S.rev && p.moved < 14 && S.t - p.t0 < 0.4) {
      // a tap: small helpful nudge
      S.pending = Math.min(S.pending + 0.16, 1.0);
      S.dialKick = (S.dialKick || 0) + 0.9;
      N.audio.tick(S.z);
      if (N.cells.onSpin) N.cells.onSpin(1.5);
    }
  }
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); N.audio.unlock(); S.lastInput = S.t; S.everTouched = true; S.dial += Math.abs(e.deltaY) * 0.004; feed(Math.abs(e.deltaY) * 0.004); }, { passive: false });
  window.addEventListener('keydown', (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === ' ') { S.lastInput = S.t; S.dial += 0.4; feed(0.4); } });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('dblclick', (e) => e.preventDefault());

  function startReverse() {
    S.rev = { z0: S.z, t: 0, dur: clamp(1.6 + S.z * 0.3, 2.2, 6) };
    S.pending = 0; S.zv = 0;
    N.audio.whoosh(S.rev.dur);
  }

  // ------------------------------------------------------------ update
  const autoplay = qs.has('auto') ? +qs.get('auto') || 0.3 : 0;
  function update(dt) {
    S.t += dt;
    if (S.rev) {
      S.rev.t += dt;
      const p = S.rev.t / S.rev.dur;
      S.z = S.rev.z0 * (1 - N.easeInOut(p));
      S.dial -= dt * 6 * Math.sin(Math.PI * clamp(p, 0, 1));
      if (p >= 1) {
        S.z = 0; S.rev = null; S.ev = { state: 0, t: 0, chimed: false };
        S.lit = [1, 0, 0, 0, 0, 0]; S.gTime = 0; S.lastInput = S.t; S.t0Cycle = S.t;
      }
      return;
    }
    // press-and-hold also zooms
    for (const p of ptrs.values()) {
      if (p.moved < 20 && S.t - p.t0 > 0.35) { S.pending = Math.min(1, S.pending + 0.3 * dt); S.dial += 1.6 * dt; S.lastInput = S.t; S.tickAcc += 1.6 * dt; if (S.tickAcc > 0.32) { S.tickAcc = 0; N.audio.tick(S.z); } }
    }
    if (S.dialKick) { const k = Math.min(S.dialKick, dt * 6); S.dial += k; S.dialKick -= k; }
    // gentle assistance: nobody needs precise control
    const idle = S.t - S.lastInput;
    const tc = S.t - (S.t0Cycle || 0);
    let auto = autoplay;
    if (idle > 5.5) auto = Math.max(auto, 0.1);
    if (tc > 20 && S.z < Z_EVENT) auto = Math.max(auto, (Z_EVENT + 0.03 - S.z) / Math.max(4, 52 - tc));
    if (auto > 0) { S.pending = Math.min(1, S.pending + auto * dt); S.dial += (auto * dt) / GAIN * 0.5; }
    // turning point event
    if (S.ev.state === 0 && S.z >= Z_EVENT) { S.ev.state = 1; S.ev.t = 0; N.audio.dim(); }
    if (S.ev.state === 1) {
      S.ev.t += dt;
      if (S.ev.t >= 0.75 && !S.ev.chimed) { S.ev.chimed = true; N.audio.ignite(); if (N.cells.burst) N.cells.burst(); }
      if (S.ev.t >= 3.2) S.ev.state = 2;
    }
    let vmax = 0.34;
    if (S.z > 7.0) vmax = 0.42;
    if (S.z > 11.6) vmax = 0.36;
    if (S.ev.state === 1) vmax = 0.04;
    const target = Math.min(vmax, S.pending * 3.2);
    S.zv += (target - S.zv) * (1 - Math.exp(-dt * 5));
    const dz = Math.min(S.zv * dt, S.pending);
    S.z += dz; S.pending -= dz;
    if (S.z > 40) S.z = 40;
    // stage lamps
    const th = [0, 1.8, 3.9, -1, 7.6, 11.8];
    for (let k = 1; k < 6; k++) {
      const on = k === 3 ? S.ev.state >= 1 && S.ev.t > 0.75 || S.ev.state === 2 : S.z >= th[k];
      if (on && S.lit[k] === 0) { S.lit[k] = 0.001; if (k !== 3) N.audio.stage(k); }
      if (S.lit[k] > 0 && S.lit[k] < 1) S.lit[k] = Math.min(1, S.lit[k] + dt * 1.2);
    }
    if (S.z > 12.3) S.gTime += dt; else S.gTime = 0;
    // after a long, quiet stay in the pattern world, drift home by itself
    if (S.gTime > 20 && idle > 75) startReverse();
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

  let lastDrawInfo = '';
  function draw() {
    const z = S.z, P = V.cam(z), t = S.t, ev = S.ev;
    ctx.setTransform(V.rs, 0, 0, V.rs, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, V.W, V.H);
    let evOn = ev.state >= 1;
    let dimA = ev.state === 1 ? smooth(0, 0.75, ev.t) : ev.state === 2 ? 1 : 0;
    let reveal = ev.state === 1 ? N.easeOutCubic((ev.t - 0.75) / 2.0) : ev.state === 2 ? 1 : 0;
    if (S.rev) {
      // going home: the jewel world closes back into the leaf it came from
      const r = smooth(Z_EVENT - 0.7, Z_EVENT - 0.05, z);
      reveal = r; dimA = r; evOn = r > 0;
    }
    const aC = smooth(3.5, 4.3, z);
    const aE = smooth(7.2, 7.9, z), aF = smooth(9.25, 9.95, z), aG = smooth(11.3, 12.0, z);
    const info = [];
    setBox(N.ui.eyeRadius(V, z));
    ctx.save();
    clipBox(ctx);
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
    ctx.restore();
    // eyepiece
    const dark = z > 5.3 ? 1 : 0;
    N.ui.drawEyepiece(ctx, V, z, dark);
    // UI
    const idle = t - S.lastInput;
    const hintA = S.rev ? 0 : (!S.everTouched ? smooth(1.2, 2.2, t) : smooth(5, 6, idle)) * (z < Z_EVENT + 0.5 ? 1 : 0.0);
    N.ui.drawLamps(ctx, S.lit, t);
    N.ui.drawDial(ctx, S.dial, t, hintA, Math.min(0.35, S.zv * 1.2));
    N.ui.drawHint(ctx, t, hintA);
    N.ui.drawRestart(ctx, t, S.rev ? 0 : smooth(6, 7.5, S.gTime));
    lastDrawInfo = info.join('');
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
    const t1 = performance.now();
    const dm = t1 - t0;
    stats.drawMs = stats.drawMs * 0.95 + dm * 0.05;
    if (dm > stats.maxDraw) stats.maxDraw = dm;
    const quiet = S.t - S.lastInput > 1.5 && S.zv < 0.02 && !S.rev;
    sched.step(S.z, S.rev ? -1 : 1, quiet ? 14 : 7);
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
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(4, 4, 300, 20);
      ctx.fillStyle = '#0f0'; ctx.font = '12px monospace';
      ctx.fillText('fps ' + stats.fps.toFixed(0) + ' draw ' + stats.drawMs.toFixed(1) + 'ms z ' + S.z.toFixed(2) + ' rs ' + V.rs.toFixed(2) + ' ' + lastDrawInfo, 8, 18);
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
      S.z = z; S.pending = 0; S.zv = 0; S.everTouched = true; S.lastInput = S.t;
      if (evDone && z >= Z_EVENT) S.ev = { state: 2, t: 9, chimed: true };
    },
    pending() { return sched.pending(S.z); },
    pump(ms) { const t0 = performance.now(); while (performance.now() - t0 < ms && sched.pending(S.z) > 0) sched.step(S.z, 1, 50); return sched.pending(S.z); },
    sched, S, V,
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
  layout();
  if (qs.has('z')) N.test.setZ(+qs.get('z'), true);
  S.lastInput = 0;
  requestAnimationFrame((t) => { last = t; requestAnimationFrame(frame); });
})();
