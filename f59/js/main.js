// f59 砂鉄と磁石 — main loop, input and the little story
//  開始: flat black sea → 中盤: magnet comes close, sand rustles and bristles
//  転機: sand stands up all at once (crowns on the poles + field-line mountain ranges)
//  余韻: let go → it collapses and levels back to flat
(function () {
  'use strict';
  const F = window.F59, V = F.view, S = F.sand, A = F.art, Rn = F.render, AU = F.audio;
  const clamp = F.clamp, smooth = F.smooth;

  const qs = new URLSearchParams(location.search);
  const DEBUG = qs.has('debug');
  const dbgEl = document.getElementById('dbg');
  if (DEBUG) dbgEl.style.display = 'block';

  const cv = {
    bg: document.getElementById('cv-bg'),
    main: document.getElementById('cv-main'),
    fg: document.getElementById('cv-fg'),
    top: document.getElementById('cv-top'),
  };
  const stage = document.getElementById('stage');

  const st = {
    t: 0, last: -1,
    holding: false, fingerUp: false, lingerT: 0, pid: null, sx: 0, sy: 0, pointers: new Map(),
    firstT: -1, relT: 0, idleT: 0,
    charge: 0, nClimax: 0, cState: 'none', ct: 0, ht: 0,
    climax: 0, climaxRise: 0, crownAmt: 0, crownR: 0.03, crownGain: 0.05, agit: 0, hint: 0,
    mag: { x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, tilt: 0, tv: 0 },
  };
  F.state = st;

  const mg = {
    x: 0, y: 0, zf: 0.2, P: 1, a: A.MAG.a, R: 0.024,
    align: 0, alignV: 15, rangeL: 0.38, rangeW: 0.038, rangeWave: 0.11, far: 0, farR: 0, gain: 0.03,
    level: 0.02, settle: 0, c0: 0.5, c1: 1.2, cmax: 2.0, vmax: 11, G0: 4, Gh: 22,
  };
  F.mg = mg;

  let dpr = 1, quality = 2, built = false;
  const perf = { acc: 0, n: 0, sim: 0, ren: 0, frame: 0, slow: 0, fps: 60, ftAcc: 0, ftN: 0 };
  F.perf = perf;

  function pickDpr() {
    const dd = window.devicePixelRatio || 1;
    if (quality >= 2) return Math.min(dd, 2);
    if (quality === 1) return Math.min(dd, 1.5);
    return Math.min(dd, 1.15);
  }

  let lastW = 0, lastH = 0;
  // keep = true: only the pixel density changed (adaptive quality) → keep the sand and the magnet as they are
  function build(keep) {
    const w = Math.max(320, window.innerWidth), h = Math.max(240, window.innerHeight);
    if (keep !== true || w !== lastW || h !== lastH) keep = false;
    lastW = w; lastH = h;
    dpr = pickDpr();
    V.layout(w, h);
    for (const k in cv) {
      cv[k].width = Math.round(w * dpr);
      cv[k].height = Math.round(h * dpr);
    }
    if (!keep) S.init(V.W, V.D, 150);
    A.makeGrain();
    A.makeNeedles(6);
    V.proj(V.W / 2, V.D / 2, 0.1);
    const sref = V.ps * dpr * 1.15;
    A.makeMagnet(sref);
    A.makeMagnetShadows(sref);
    const bg = cv.bg.getContext('2d');
    A.drawBackground(bg, dpr);
    const fg = cv.fg.getContext('2d');
    fg.setTransform(1, 0, 0, 1, 0, 0); fg.clearRect(0, 0, cv.fg.width, cv.fg.height);
    fg.setTransform(dpr, 0, 0, dpr, 0, 0);
    A.drawTray(fg, true);
    Rn.lastTop = null;
    Rn.init(cv, dpr, quality);
    built = true;
    if (keep) return;
    const M = st.mag;
    M.x = V.home.x; M.y = V.home.y; M.z = 0; M.vx = M.vy = M.vz = 0; M.tilt = M.tv = 0;
    release(); st.pointers.clear();
    st.cState = 'none'; st.climax = 0; st.charge = Math.min(st.charge, 6);
    built = true;
  }

  // ---------------- input (any touch anywhere moves the magnet there) ----------------
  function setPointer(e) { st.sx = e.clientX; st.sy = e.clientY; }
  stage.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    AU.init();
    st.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    st.pid = e.pointerId; setPointer(e);
    if (!st.holding) st.grabT = st.t;
    st.holding = true; st.idleT = 0; st.fingerUp = false; st.lingerT = 0;
    if (st.firstT < 0) st.firstT = st.t;
    try { stage.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  }, { passive: false });
  stage.addEventListener('pointermove', (e) => {
    if (!st.pointers.has(e.pointerId)) return;
    st.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.pointerId === st.pid) setPointer(e);
  }, { passive: true });
  function up(e) {
    if (!st.pointers.has(e.pointerId)) return;
    st.pointers.delete(e.pointerId);
    if (e.pointerId === st.pid) {
      if (st.pointers.size > 0) {
        let last = null;
        for (const [id, p] of st.pointers) last = [id, p];
        st.pid = last[0]; st.sx = last[1].x; st.sy = last[1].y;
      } else if (st.cState === 'rise' || (st.cState === 'hold' && st.ht < 1.2)) {
        // a quick tap that set off the turn still gets to see the sculpture:
        // the magnet waits a moment in place, then goes back and the sand collapses
        st.pid = null; st.fingerUp = true;
        st.lingerT = (st.cState === 'rise' ? Math.max(0, 1.7 - st.ct) : 0) + 2.2;
      } else release();
    }
  }
  function release() {
    st.holding = false; st.pid = null; st.relT = 0; st.fingerUp = false; st.lingerT = 0;
  }
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('lostpointercapture', up);
  const stop = (e) => { e.preventDefault(); };
  document.addEventListener('touchstart', (e) => { AU.init(); stop(e); }, { passive: false });
  document.addEventListener('touchmove', stop, { passive: false });
  document.addEventListener('touchend', (e) => { AU.init(); stop(e); }, { passive: false });
  document.addEventListener('gesturestart', stop, { passive: false });
  document.addEventListener('contextmenu', stop);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { release(); st.pointers.clear(); }
    else if (AU.ctx && AU.ctx.state !== 'running') AU.ctx.resume();
  });
  let rsT = 0;
  window.addEventListener('resize', () => { clearTimeout(rsT); rsT = setTimeout(() => build(false), 150); });

  // ---------------- magnet motion ----------------
  function updateMagnet(dt) {
    const M = st.mag;
    let tx, ty, tz;
    if (st.holding) {
      // the footprint sits a little above the fingertip so the sand stays visible
      V.unproj(st.sx, st.sy - V.cssH * 0.045, 0);
      tx = clamp(V.wx, 0.085, V.W - 0.085);
      ty = clamp(V.wy, 0.045, V.D - 0.045);
      const dist = Math.hypot(tx - M.x, ty - M.y);
      const speed = Math.hypot(M.vx, M.vy);
      // descend slowly after grabbing ("近づける")
      const held = st.t - st.grabT;
      const approach = smooth(0, 2.2, held);
      const base = F.lerp(0.17, 0.082, approach) - 0.022 * st.climax;
      tz = base + Math.min(0.12, Math.max(0, dist - 0.05) * 0.7) + Math.min(0.025, speed * 0.03);
      if (st.cState === 'rise' && st.ct < 0.35) tz += 0.012 * Math.sin(st.ct / 0.35 * Math.PI);
    } else {
      tx = V.home.x; ty = V.home.y;
      const dist = Math.hypot(tx - M.x, ty - M.y);
      tz = dist > 0.015 ? Math.min(0.26, 0.11 + dist * 0.5) : 0;
      // idle invitation: a small hop now and then
      if (dist < 0.015 && st.hint > 0.5) {
        const ph = st.t % 3.2;
        if (ph < 0.5) tz = 0.03 * Math.sin(ph / 0.5 * Math.PI);
      }
    }
    const k = st.holding ? 75 : 40, c = 2 * Math.sqrt(k) * 0.92;
    M.vx += ((tx - M.x) * k - M.vx * c) * dt;
    M.vy += ((ty - M.y) * k - M.vy * c) * dt;
    M.x += M.vx * dt; M.y += M.vy * dt;
    const kz = st.holding ? 26 : 34, cz = 2 * Math.sqrt(kz) * 0.95;
    M.vz += ((tz - M.z) * kz - M.vz * cz) * dt;
    M.z += M.vz * dt;
    if (M.z < 0) {
      if (M.vz < -0.08) AU.clack(-M.vz * 2);
      M.z = 0; M.vz = 0;
    }
    // swing like something held from above
    const tiltT = clamp(-M.vx * 0.32, -0.28, 0.28);
    M.tv += ((tiltT - M.tilt) * 55 - M.tv * 8) * dt;
    M.tilt += M.tv * dt;
  }

  // ---------------- the story ----------------
  function collapse() {
    st.cState = 'collapse'; st.charge = 0; st.nClimax++;
    AU.collapse(true);
  }
  function updateStory(dt) {
    const M = st.mag;
    if (st.firstT >= 0) st.charge += dt * (st.holding ? 1 : 0.35);
    const need = st.nClimax === 0 ? 10 : 8;
    const forced = st.nClimax === 0 && st.firstT >= 0 && (st.t - st.firstT) > 36;
    V.unproj(st.sx, st.sy - V.cssH * 0.045, 0);
    const near = Math.hypot(clamp(V.wx, 0.085, V.W - 0.085) - M.x, clamp(V.wy, 0.045, V.D - 0.045) - M.y) < 0.12;
    st.climaxRise = 0;
    switch (st.cState) {
      case 'none':
        st.climax = Math.max(0, st.climax - dt * 1.5);
        if (st.holding && (st.charge >= need || forced) && M.z < 0.15 && near && (st.t - st.grabT) > 0.5) {
          st.cState = 'rise'; st.ct = 0; AU.rise();
        }
        break;
      case 'rise':
        st.ct += dt;
        st.climax = smooth(0.15, 1.5, st.ct);
        st.climaxRise = 1;
        if (!st.holding) collapse();
        else if (st.ct > 1.7) { st.cState = 'hold'; st.ht = 0; }
        break;
      case 'hold':
        st.climax = 1; st.ht += dt;
        if (!st.holding) collapse();
        else if (st.ht > 20) st.cState = 'fade';
        break;
      case 'fade':
        st.climax -= dt / 3;
        if (!st.holding) collapse();
        else if (st.climax <= 0) { st.climax = 0; st.cState = 'none'; st.charge = 0; st.nClimax++; }
        break;
      case 'collapse':
        st.climax -= dt * 2.4;
        if (st.climax <= 0) { st.climax = 0; st.cState = 'none'; }
        break;
    }
    if (!st.holding) st.relT += dt;
    // idle hint (no words): after a few quiet seconds the resting magnet invites a touch
    if (!st.holding) st.idleT += dt;
    const atHome = Math.hypot(M.x - V.home.x, M.y - V.home.y) < 0.02;
    const wantHint = atHome && st.idleT > (st.firstT < 0 ? 2.5 : 7);
    st.hint += ((wantHint ? 1 : 0) - st.hint) * Math.min(1, dt * 2);
  }

  function buildMg(dt) {
    const M = st.mag, cl = st.climax;
    mg.x = M.x; mg.y = M.y;
    const onTray = V.inside(M.x, M.y, -0.05);
    mg.zf = Math.max(0.004, M.z + (onTray ? 0 : 0.05));
    mg.P = 1 + 1.6 * cl;
    const near = smooth(0.17, 0.08, M.z) * (st.holding ? 1 : 0);
    mg.align = cl;
    // the whole sea bristles at the turn, then calms so the sculpture stands out
    mg.far = cl * (st.cState === 'rise' ? 1 : 0.45 + 0.55 * Math.exp(-st.ht / 1.6));
    if (st.cState === 'rise') mg.farR = 0.55 * Math.max(0, st.ct - 0.2);
    else if (cl > 0) mg.farR = Math.max(mg.farR, 1);
    else mg.farR = 0;
    mg.gain = 0.03 + 0.02 * cl;
    mg.level = st.holding ? 0.012 : (st.relT < 0.3 ? 0.03 : 0.12);
    mg.settle = st.holding ? 0 : 0.45 * smooth(0.3, 1.4, st.relT);
    // a stronger magnet pulls faster but not from farther away (no big empty hole)
    mg.vmax = 8 * (1 - 0.75 * cl);
    mg.G0 = 4 * mg.P * mg.P;
    mg.alignV = 10;
    st.crownAmt = cl;
    st.crownR = 0.034 + 0.016 * cl;
    st.crownGain = 0.04 + 0.07 * cl;
    const speed = Math.hypot(M.vx, M.vy);
    const agT = Math.min(1, speed * 1.5 + st.climaxRise * 0.8 + near * 0.25);
    st.agit += (agT - st.agit) * Math.min(1, dt * 4);
  }

  // ---------------- loop ----------------
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!built) return;
    const now = ts / 1000;
    let dt = st.last < 0 ? 1 / 60 : now - st.last;
    st.last = now;
    if (dt > 0.05) dt = 0.05; if (dt < 0) dt = 0;
    st.t += dt;
    const t0 = performance.now();
    if (st.fingerUp) { st.lingerT -= dt; if (st.lingerT <= 0) release(); }
    updateMagnet(dt);
    updateStory(dt);
    buildMg(dt);
    // resting (magnet back on the table, sea long since flat): nothing to simulate
    const resting = !st.holding && st.relT > 12 && Math.hypot(st.mag.x - V.home.x, st.mag.y - V.home.y) < 0.02;
    if (!resting) {
      S.field(mg);
      S.ridges(mg, st.t);
      S.velocity(mg);
      const sub = 3;
      for (let i = 0; i < sub; i++) { S.advect(dt / sub); S.relax(mg); }
      if (mg.settle > 0) S.settle(mg.settle * dt);
      S.target(mg);
    } else S.activity = 0;
    const t1 = performance.now();
    Rn.frame(dt, st.t, mg, st);
    const t2 = performance.now();
    AU.update(dt, S.activity, st.climaxRise + (st.cState === 'collapse' ? 0.6 : 0), st.holding);
    // stats & adaptive quality
    perf.sim += t1 - t0; perf.ren += t2 - t1; perf.n++;
    perf.ftAcc += dt; perf.ftN++;
    if (perf.ftAcc > 2) {
      perf.fps = perf.ftN / perf.ftAcc;
      perf.simMs = perf.sim / perf.n; perf.renMs = perf.ren / perf.n;
      // drop quality only when frames are really slow because of our own work
      // (not for the 30 fps cap of a power-saving mode, not for a single hiccup)
      const work = perf.simMs + perf.renMs;
      const slow = perf.fps < 40 && (work > 7 || perf.fps < 26);
      perf.slow = slow ? perf.slow + 1 : 0;
      if (perf.slow >= 2 && quality > 0 && st.t > 4 && !qs.has('noadapt')) { quality--; perf.slow = 0; perf.drops = (perf.drops || 0) + 1; build(true); }
      perf.sim = perf.ren = 0; perf.n = 0; perf.ftAcc = 0; perf.ftN = 0;
    }
    if (DEBUG) {
      dbgEl.textContent = 'fps ' + perf.fps.toFixed(1) + '  sim ' + (perf.simMs || 0).toFixed(2) + 'ms  ren ' + (perf.renMs || 0).toFixed(2) +
        'ms\nq' + quality + ' dpr' + dpr + ' spr ' + Rn.stats.sprites + ' hair ' + Rn.stats.hairs +
        '\n' + st.cState + ' charge ' + st.charge.toFixed(1) + ' z ' + st.mag.z.toFixed(3) + ' maxE ' + S.maxE.toFixed(2) + ' act ' + S.activity.toFixed(2);
    }
  }

  // test hook for headless checks
  window.__f59 = { st, mg, perf, S, R: Rn, get quality() { return quality; } };

  build();
  requestAnimationFrame(frame);
})();
