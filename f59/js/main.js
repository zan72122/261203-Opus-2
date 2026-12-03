// f59 砂鉄と磁石 — main loop, input and the story
//  開始: flat black sea → 中盤: magnet comes close, sand rustles and bristles
//  転機: sand stands up all at once (crowns on the poles + field-line mountain ranges)
//  余韻: let go → it collapses
//  + branches: where / how many times / how fast / in which order you touch changes what happens
//    (footprints, lines, swirls, flip → the sand runs away, fireworks, flower, too close → a clump,
//     knocking the tray → ripples / levelling / spilling, iron things hidden in the sand)
(function () {
  'use strict';
  const F = window.F59, V = F.view, S = F.sand, A = F.art, Rn = F.render, AU = F.audio, P = F.play;
  const clamp = F.clamp, smooth = F.smooth;
  const TAU = Math.PI * 2;

  const qs = new URLSearchParams(location.search);
  const DEBUG = qs.has('debug');
  const dbgEl = document.getElementById('dbg');
  if (DEBUG) dbgEl.style.display = 'block';
  if (qs.has('fresh')) { try { localStorage.removeItem('f59-satetsu-v1'); } catch (_) { /* ignore */ } }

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
    firstT: -1, relT: 0, idleT: 0, grabT: 0,
    charge: 0, nClimax: 0, cState: 'none', ct: 0, ht: 0,
    climax: 0, climaxRise: 0, crownAmt: 0, crownR: 0.03, crownGain: 0.05, agit: 0, hint: 0,
    mag: { x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, tilt: 0, tv: 0 },
    // branches
    side: 1, fAng: 0, fTgt: 0, flips: [], spinT: 0, spinOver: false,
    stamp: null, pump: 0, lastTapT: -9, lastTapX: 0, lastTapY: 0,
    sink: 0, q: 1, grade: 0, rough0: 0, spdAcc: 0, spdN: 0, droop: 0,
    repel: 0, repR: 0.03, fCharge: 0, fSpd: 0, fN: 0, fState: 'none', flower: 0, fGrade: 0, fallOut: null,
    clumpIdle: 0, swAcc: 0, swHead: null, swT: 0, swSpd: 0, swN: 0, still: 0,
    clumpGrow: 0, hoverX: 0, hoverY: 0, lumpTaps: [], lastVx: 0, swingT: 0,
    vibr: 0, postT: 0, jolt: 0, knockAg: 0, wake: 0, burstT: 0, carry: false, drag: null,
    prevPole: null, outcomes: {},
  };
  F.state = st;

  const mg = {
    x: 0, y: 0, zf: 0.2, P: 1, a: A.MAG.a, R: 0.024,
    align: 0, alignV: 15, rangeL: 0.38, rangeW: 0.038, rangeWave: 0.11, far: 0, farR: 0, gain: 0.03,
    level: 0.02, settle: 0, c0: 0.5, c1: 1.2, cmax: 2.0, vmax: 11, G0: 4, Gh: 22,
    sign: 1, repel: 0, repR: 0.05, repV: 9, flower: 0, flowerR: 0.1, flowerN: 8, flowerRot: 0, brk: 0, hints: [],
  };
  F.mg = mg;

  // remember every kind of result reached (for the checks and the progress notes)
  function outcome(k) { st.outcomes[k] = (st.outcomes[k] || 0) + 1; }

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
    V.proj(0.3, -0.1, 0);
    const shelfS = V.ps * dpr;
    A.makeLumps(sref);
    A.makeTreasures(shelfS * 1.05);
    A.makeBadges(0.024 * shelfS);
    const bg = cv.bg.getContext('2d');
    A.drawBackground(bg, dpr);
    const fg = cv.fg.getContext('2d');
    fg.setTransform(1, 0, 0, 1, 0, 0); fg.clearRect(0, 0, cv.fg.width, cv.fg.height);
    fg.setTransform(dpr, 0, 0, dpr, 0, 0);
    A.drawTray(fg, true);
    Rn.lastTop = null;
    Rn.init(cv, dpr, quality);
    P.ver++;
    built = true;
    if (keep) return;
    const M = st.mag;
    M.x = V.home.x; M.y = V.home.y; M.z = 0; M.vx = M.vy = M.vz = 0; M.tilt = M.tv = 0;
    release(); st.pointers.clear();
    st.cState = 'none'; st.climax = 0; st.charge = Math.min(st.charge, 6);
    P.lumps.length = 0; P.specks.length = 0; P.clump = 0; P.parts.n = 0;
    P.init();
    built = true;
  }

  // ---------------- hit tests ----------------
  function magBox() {
    const M = st.mag, MS = A.magnet;
    const onTable = !V.inside(M.x, M.y, -0.01);
    V.proj(M.x, M.y, (onTable ? 0 : V.t0) + Math.max(0, M.z));
    const k = V.ps / MS.s * dpr;
    const w = MS.c.width * k, hUp = MS.ay * k, hDn = (MS.c.height - MS.ay) * k;
    const extra = P.clump > 0 ? 0.07 * V.ps : 0.015 * V.ps;
    return { x0: V.px - w * 0.55, x1: V.px + w * 0.55, y0: V.py - hUp * 1.04, y1: V.py + hDn + extra, cx: V.px, cy: V.py - hUp * 0.45 };
  }
  function hitMagnet(x, y) {
    const b = magBox();
    return x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1;
  }
  function hitShelf(x, y) {
    for (let i = 0; i < A.TTYPES.length; i++) {
      const k = A.TTYPES[i];
      if (!P.save.found[k] || P.out[k]) continue;
      const s = P.slot(i);
      V.proj(s.x, s.y, 0.006);
      if (Math.hypot(x - V.px, y - V.py) < 0.036 * V.ps) return { type: k };
    }
    for (let i = 0; i < A.BTYPES.length; i++) {
      const k = A.BTYPES[i];
      if (!P.save.badges[k]) continue;
      const s = P.bslot(i);
      V.proj(s.x, s.y, 0);
      if (Math.hypot(x - V.px, y - V.py) < 0.026 * V.ps) return { badge: k };
    }
    return null;
  }
  function onSand(x, y, inset) {
    V.unproj(x, y, V.t0);
    return V.inside(V.wx, V.wy, inset || 0);
  }

  // ---------------- input ----------------
  function drive(rec) {
    rec.kind = 'sand';
    st.pid = rec.id; st.sx = rec.x; st.sy = rec.y;
    if (!st.holding) st.grabT = st.t;
    st.holding = true; st.idleT = 0; st.fingerUp = false; st.lingerT = 0;
    if (st.firstT < 0) st.firstT = st.t;
    st.stamp = null;
  }
  stage.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    AU.init();
    const rec = { id: e.pointerId, t0: st.t, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, kind: '', moved: 0 };
    st.pointers.set(e.pointerId, rec);
    st.idleT = 0; st.wake = Math.max(st.wake, 1);
    try { stage.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    // the magnet can be tapped when it rests at home, while another finger holds it, or when it hangs heavy
    const M = st.mag;
    const atHome = Math.hypot(M.x - V.home.x, M.y - V.home.y) < 0.04 && M.z < 0.06;
    if ((atHome || st.holding || st.fingerUp || P.clump > 0) && hitMagnet(rec.x, rec.y)) { rec.kind = 'mag'; return; }
    const sh = hitShelf(rec.x, rec.y);
    if (sh) {
      rec.kind = 'shelf'; rec.item = sh;
      const key = sh.type ? 't' + sh.type : 'b' + sh.badge;
      P.hops[key] = 0.5; AU.hop(sh.type ? 7 + A.TTYPES.indexOf(sh.type) : 12);
      if (sh.type && P.save.found[sh.type].hh) { const sl = P.slot(A.TTYPES.indexOf(sh.type)); P.sparkle(sl.x, sl.y, 0.01, 4, 0.02, 0, 0.06); }
      return;
    }
    if (onSand(rec.x, rec.y, 0)) { drive(rec); return; }
    // the rim or the table: knock the tray
    rec.kind = 'rim';
    knockAt(rec.x, rec.y);
  }, { passive: false });

  stage.addEventListener('pointermove', (e) => {
    const rec = st.pointers.get(e.pointerId);
    if (!rec) return;
    rec.x = e.clientX; rec.y = e.clientY;
    rec.moved = Math.max(rec.moved, Math.hypot(rec.x - rec.x0, rec.y - rec.y0));
    if (rec.kind === 'mag' && rec.moved > 14) drive(rec);
    else if (rec.kind === 'rim' && rec.moved > 20 && onSand(rec.x, rec.y, 0.04)) { stopVibr(rec); drive(rec); }
    else if (rec.kind === 'shelf' && rec.item.type && rec.moved > 12 && !st.drag) {
      st.drag = { type: rec.item.type, hh: P.save.found[rec.item.type].hh, x: rec.x, y: rec.y, id: rec.id };
      P.out[rec.item.type] = true; P.ver++;
    }
    if (st.drag && st.drag.id === rec.id) { st.drag.x = rec.x; st.drag.y = rec.y; }
    if (e.pointerId === st.pid) { st.sx = rec.x; st.sy = rec.y; }
  }, { passive: true });

  function up(e) {
    const rec = st.pointers.get(e.pointerId);
    if (!rec) return;
    st.pointers.delete(e.pointerId);
    const dur = st.t - rec.t0;
    if (rec.kind === 'mag') {
      if (dur < 0.32 && rec.moved < 14) tapMagnet();
      return;
    }
    if (rec.kind === 'rim') { stopVibr(rec); return; }
    if (rec.kind === 'shelf') {
      if (st.drag && st.drag.id === rec.id) {
        const d = st.drag; st.drag = null;
        if (onSand(d.x, d.y, 0.06)) {
          V.unproj(d.x, d.y, V.t0);
          P.bury(d.type, V.wx, V.wy, d.hh); outcome('bury');
        } else { P.out[d.type] = false; P.ver++; P.hops['t' + d.type] = 0.5; AU.hop(5); }
      }
      return;
    }
    if (e.pointerId !== st.pid) return;
    if (st.pointers.size > 0) {
      // another finger still on the sand takes over
      for (const [id, p] of st.pointers) if (p.kind === 'sand') { st.pid = id; st.sx = p.x; st.sy = p.y; return; }
    }
    const quick = dur < 0.3 && rec.moved < 22;
    if (quick && st.cState === 'none' && P.clump <= 0 && st.spinT <= 0) {
      // a child who only ever taps still gets the big sculpture: after a while of tapping,
      // a lone tap makes the magnet stay down there by itself and the sand stands up
      const need = st.nClimax === 0 ? 10 : 8;
      const ready = st.side > 0 && st.t - st.lastTapT > 0.35 &&
        (st.nClimax === 0 ? st.t - st.firstT > 28 : st.charge >= 16);
      if (ready) {
        st.pid = null; st.fingerUp = true; st.lingerT = 5.5;
        st.charge = Math.max(st.charge, need); outcome('tapRise');
        return;
      }
      startStamp(); return;
    }
    if (st.cState === 'rise' || (st.cState === 'hold' && st.ht < 1.2)) {
      // a quick tap that set off the turn still gets to see the sculpture:
      // the magnet waits a moment in place, then goes back and the sand collapses
      st.pid = null; st.fingerUp = true;
      st.lingerT = (st.cState === 'rise' ? Math.max(0, 1.7 - st.ct) : 0) + 2.2;
    } else release();
  }
  function release() {
    if (st.holding && P.clump > 0) { st.hoverX = st.mag.x; st.hoverY = st.mag.y; }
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
    if (document.hidden) { release(); st.pointers.clear(); st.vibr = 0; AU.setHum && AU.setHum(0); }
    else if (AU.ctx && AU.ctx.state !== 'running') AU.ctx.resume();
  });
  let rsT = 0;
  window.addEventListener('resize', () => { clearTimeout(rsT); rsT = setTimeout(() => build(false), 150); });

  // ---------------- touching the magnet itself: turn it over (or knock the clump) ----------------
  function tapMagnet() {
    const M = st.mag;
    if (st.firstT < 0) st.firstT = st.t;
    if (P.clump > 0) {
      // the clump: one tap = one lump; quick taps burst it
      const lt = st.lumpTaps;
      lt.push(st.t); while (lt.length && st.t - lt[0] > 0.9) lt.shift();
      if (lt.length >= 3) { P.burstClump(M); lt.length = 0; outcome('burst'); }
      else { P.knockLump(M); outcome('lumpTap'); M.vz += 0.25; M.tv += (Math.random() - 0.5) * 3; }
      if (P.clump <= 0) clumpGone();
      return;
    }
    // turn over: red ↔ blue
    st.fTgt += Math.PI;
    st.flips.push(st.t); while (st.flips.length && st.t - st.flips[0] > 1.7) st.flips.shift();
    const big = st.flips.length >= 3;
    if (big) {
      // keep tapping → it spins like a top
      st.fTgt += TAU; st.spinT = 1.4; st.flips.length = 0;
      st.spinOver = V.inside(M.x, M.y, 0.06);
      P.award('spin', 2); outcome('spin');
    }
    if (M.z < 0.02) M.vz += big ? 0.9 : 0.55;
    AU.flip(big);
    const willBe = Math.round(st.fTgt / Math.PI) % 2 === 0 ? 1 : -1;
    if (P.dropHeld(M)) outcome('dropTreasure');
    if (willBe < 0 && (st.cState === 'rise' || st.cState === 'hold')) fireworks();
    if (willBe > 0 && st.fState !== 'none') { st.fState = 'none'; st.fallOut = { x: M.x, y: M.y, amt: 1, t: 0 }; }
    outcome(willBe < 0 ? 'flipBlue' : 'flipRed');
  }

  // turned over while the sculpture stands: the spikes fly outward like fireworks
  function fireworks() {
    const M = st.mag;
    st.cState = 'burst'; st.ct = 0; st.nClimax++; st.charge = 0;
    st.fallOut = { x: M.x, y: M.y, amt: 1, t: 0 };
    S.rays(M.x, M.y, 0.05, 0.2 + 0.16 * st.q, 14, 0.45 + 0.25 * st.q, Math.random() * 6);
    for (let i = 0; i < 46 && P.fx.length < 260; i++) {
      const a = i / 46 * TAU, sp = 0.25 + Math.random() * 0.25;
      P.fx.push({ x: M.x, y: M.y, z: 0.03, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.8, vz: 0.05 + Math.random() * 0.1, life: 0, max: 0.7 + Math.random() * 0.5, sz: 0.8 + Math.random(), col: i & 1 });
    }
    AU.pop();
    P.award('fire', st.grade || 2); outcome('fireworks');
  }

  // ---------------- knocking the tray ----------------
  function knockAt(x, y) {
    if (st.firstT < 0) st.firstT = st.t;
    V.unproj(x, y, V.t0);
    const res = P.knock(st.t, V.wx, V.wy);
    st.jolt = 1; st.knockAg = 1; st.wake = 2.5;
    // the jolt also shakes a lump off a clumped magnet
    if (P.clump > 0) { P.knockLump(st.mag); st.mag.tv += (Math.random() - 0.5) * 3; outcome('lumpKnock'); if (P.clump <= 0) clumpGone(); }
    AU.knock(res === 'spill' ? 1 : 0.6);
    outcome('knock'); if (res !== 'tap') outcome(res);
    st.rimRec = null;
  }
  function stopVibr(rec) {
    if (rec.vib) { rec.vib = false; st.vibr = Math.max(0, st.vibr - 1); if (!st.vibr) AU.setHum(0); }
  }

  // ---------------- a quick tap on the sand: the magnet dips once ("ちょん") ----------------
  function startStamp() {
    const M = st.mag;
    V.unproj(st.sx, st.sy - V.cssH * 0.045, 0);
    const x = clamp(V.wx, 0.085, V.W - 0.085), y = clamp(V.wy, 0.045, V.D - 0.045);
    // the same spot again and again, quickly → the magnet gets pumped lower and lower
    if (st.t - st.lastTapT < 0.5 && Math.hypot(x - st.lastTapX, y - st.lastTapY) < 0.07) st.pump++;
    else st.pump = 0;
    st.lastTapT = st.t; st.lastTapX = x; st.lastTapY = y;
    const step = st.nClimax === 0 ? 0.0085 : 0.0105;
    const dip = Math.max(0.0, 0.052 - step * st.pump);
    st.stamp = { x, y, t: 0, dip, dipT: 0, done: false };
    st.holding = false; st.pid = null; st.relT = 0;
    M.tv += (Math.random() - 0.5) * 0.5;
  }
  function imprint() {
    const M = st.mag, a = A.MAG.a, s = st.stamp;
    if (!V.inside(M.x, M.y, 0.02)) return;
    if (st.side > 0) {
      let peak = 0;
      const base = S.avg(M.x, M.y, 0.1);
      for (const sg of [-1, 1]) peak = Math.max(peak, S.footprint(M.x + sg * a, M.y, 0.021, 0.2));
      peak -= base;
      AU.stamp(peak);
      if (peak > 2.7) {
        // piled too high: it tips over ("ころん")
        const ang = Math.random() * TAU;
        for (const sg of [-1, 1]) S.topple(M.x + sg * a, M.y, 0.02, ang + sg * 0.6);
        AU.topple(); outcome('topple');
        P.splash(M.x, M.y, 10, 0.12);
      } else {
        outcome('footprint');
        const g = P.notePrint(M.x, M.y);
        if (g) { AU.twinkle(); outcome('dots' + g); }
      }
    } else {
      // blue: a little pond opens where it dips
      const got = S.takeSeg(M.x - a * 0.8, M.x + a * 0.8, M.y, 0.03, 0.12, 0.7);
      for (let i = 0; i < 8; i++) {
        const an = i / 8 * TAU;
        S.addDisc(M.x + Math.cos(an) * (a + 0.035), M.y + Math.sin(an) * 0.05, 0.022, got / 8);
      }
      AU.whoosh(); outcome('bluePrint');
    }
    P.splash(M.x, M.y, 6, 0.1);
    s.done = true;
  }

  // ---------------- too close: everything jumps up and sticks ----------------
  function makeClump() {
    const M = st.mag;
    P.makeClump(M);
    st.clumpGrow = 0; st.sink = 0;
    if (st.cState !== 'none') { st.nClimax++; st.charge = 0; }
    st.cState = 'none'; st.climax = 0; st.fState = 'none'; st.flower = 0;
    st.stamp = null; st.pump = 0;
    st.hoverX = M.x; st.hoverY = M.y;
    M.vz = 0.4;
    AU.clump();
    P.award('clump', 2); outcome('clump');
  }
  function clumpGone() {
    const M = st.mag;
    M.vz += 0.6;
    AU.light();
    P.sparkle(M.x, M.y, M.z + 0.03, 14, 0.06, 1, 0.1);
    outcome('clumpFixed');
  }

  // ---------------- magnet motion ----------------
  function updateMagnet(dt) {
    const M = st.mag;
    const clumped = P.clump > 0;
    let tx, ty, tz, k = 40, kz = 34;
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
      const base = F.lerp(0.17, 0.082, approach) - 0.022 * st.climax - 0.072 * st.sink;
      tz = base + Math.min(0.12, Math.max(0, dist - 0.05) * 0.7) + Math.min(0.025, speed * 0.03);
      if (st.cState === 'rise' && st.ct < 0.35) tz += 0.012 * Math.sin(st.ct / 0.35 * Math.PI);
      if (clumped) tz = Math.max(tz, 0.095);
      k = clumped ? 45 : 75; kz = 26;
    } else if (st.stamp) {
      const s = st.stamp;
      s.t += dt;
      tx = s.x; ty = s.y;
      const dist = Math.hypot(tx - M.x, ty - M.y);
      k = 95; kz = 90;
      if (!s.done && (dist > 0.025 && s.t < 0.45)) tz = 0.12;
      else if (!s.done) {
        tz = s.dip - 0.01; s.dipT += dt;
        if (M.z < s.dip + 0.012 || s.dipT > 0.22) imprint();
      } else {
        tz = 0.12; s.upT = (s.upT || 0) + dt;
        if (s.upT > 0.18) st.stamp = null;
      }
    } else if (clumped) {
      // too heavy to fly home: it hangs where it was let go, swaying
      tx = st.hoverX; ty = st.hoverY;
      tz = 0.1 + 0.006 * Math.sin(st.t * 2.1);
      k = 30;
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
    if (st.spinT > 0) tz = Math.max(tz, 0.05 + 0.03 * Math.sin(Math.min(1, st.spinT / 1.4) * Math.PI));
    const c = 2 * Math.sqrt(k) * 0.92;
    M.vx += ((tx - M.x) * k - M.vx * c) * dt;
    M.vy += ((ty - M.y) * k - M.vy * c) * dt;
    M.x += M.vx * dt; M.y += M.vy * dt;
    const cz = 2 * Math.sqrt(kz) * 0.95;
    M.vz += ((tz - M.z) * kz - M.vz * cz) * dt;
    M.z += M.vz * dt;
    if (M.z < 0) {
      if (M.vz < -0.08) AU.clack(-M.vz * 2);
      M.z = 0; M.vz = 0;
    }
    // swing like something held from above (heavier with the clump)
    const tiltT = clamp(-M.vx * (clumped ? 0.5 : 0.32), -0.32, 0.32) + (clumped && !st.holding ? 0.05 * Math.sin(st.t * 1.7) : 0);
    M.tv += ((tiltT - M.tilt) * (clumped ? 30 : 55) - M.tv * (clumped ? 4 : 8)) * dt;
    M.tilt += M.tv * dt;
    // turning over (visual angle chases the target; the face that shows is the side that acts)
    const fs = st.spinT > 0 ? 16 : 9;
    if (st.fAng < st.fTgt) st.fAng = Math.min(st.fTgt, st.fAng + fs * dt);
    st.side = (Math.floor((st.fAng + Math.PI / 2) / Math.PI) % 2 === 0) ? 1 : -1;
    if (st.spinT > 0) {
      st.spinT -= dt;
      if (st.spinOver && st.spinT <= 0 && V.inside(M.x, M.y, 0.06)) {
        S.swirl(M.x, M.y, 0.17, 0.45, 3); outcome('spinSwirl');
        P.sparkle(M.x, M.y, 0.01, 12, 0.12, 0, 0.08);
      }
    }
    // shaking the clumped magnet makes lumps fly off
    if (clumped && st.holding) {
      st.swingT += dt;
      if (Math.abs(st.lastVx) > 0.45 && Math.sign(M.vx) !== Math.sign(st.lastVx) && st.swingT > 0.12) {
        P.shakeLump(M, Math.sign(st.lastVx)); st.swingT = 0; outcome('shake');
        if (P.clump <= 0) clumpGone();
      }
      if (Math.abs(M.vx) > 0.2) st.lastVx = M.vx;
    } else st.lastVx = 0;
    // left alone, the clump is never stuck: it wobbles, then lumps drop off one by one
    if (clumped && !st.pointers.size) {
      st.clumpIdle += dt;
      if (st.clumpIdle > 5) { M.tv += Math.sin(st.t * 9) * dt * 2.2; }
      if (st.clumpIdle > 6.5) {
        st.clumpIdle = 5; P.knockLump(M); M.vz += 0.15; outcome('lumpSelf');
        if (P.clump <= 0) clumpGone();
      }
    } else st.clumpIdle = 0;
  }

  // ---------------- the story ----------------
  function collapse() {
    st.cState = 'collapse'; st.charge = 0; st.nClimax++; st.sink = 0; st.postT = 1.8;
    AU.collapse(true);
  }
  function gradeOf(score) { return score > 0.68 ? 3 : (score > 0.36 ? 2 : 1); }
  function updateStory(dt) {
    const M = st.mag, clumped = P.clump > 0;
    if (st.firstT >= 0 && !clumped && st.side > 0) st.charge += dt * (st.holding ? 1 : 0.35);
    const need = st.nClimax === 0 ? 10 : 8;
    const forced = st.nClimax === 0 && st.firstT >= 0 && (st.t - st.firstT) > 36;
    V.unproj(st.sx, st.sy - V.cssH * 0.045, 0);
    const tdist = Math.hypot(clamp(V.wx, 0.085, V.W - 0.085) - M.x, clamp(V.wy, 0.045, V.D - 0.045) - M.y);
    const near = tdist < 0.12;
    const speed = Math.hypot(M.vx, M.vy);
    st.climaxRise = 0;
    switch (st.cState) {
      case 'none':
        st.climax = Math.max(0, st.climax - dt * 1.5);
        if (st.holding && !clumped && st.side > 0 && st.spinT <= 0 && (st.charge >= need || forced) && M.z < 0.15 && near && (st.t - st.grabT) > 0.5) {
          st.cState = 'rise'; st.ct = 0; AU.rise();
          // how good it can get: flat, well-levelled sand helps
          // (measured around the magnet, outside the heaps it is pulling up right now)
          let r = S.rough(M.x, M.y, 0.32, 0.15);
          for (const l of P.lumps) if (Math.hypot(l.x - M.x, l.y - M.y) < 0.3) r += 0.04;
          st.rough0 = r; st.spdAcc = 0; st.spdN = 0; st.grade = 0; st.droop = 0;
          st.q = 1 - 0.55 * clamp((r - 0.05) / 0.2, 0, 1);
        }
        break;
      case 'rise':
        st.ct += dt;
        st.climax = smooth(0.15, 1.5, st.ct);
        st.climaxRise = 1;
        st.spdAcc += speed; st.spdN++;
        if (!st.holding) collapse();
        else if (st.ct > 1.7) {
          st.cState = 'hold'; st.ht = 0;
          // grade: was the sand flat, and was the magnet held still while it rose?
          const avg = st.spdAcc / Math.max(1, st.spdN);
          const score = 1 - 0.55 * clamp((st.rough0 - 0.05) / 0.2, 0, 1) - 0.6 * clamp((avg - 0.025) / 0.17, 0, 1);
          st.grade = gradeOf(score);
          st.q = clamp(score, 0.15, 1);
          AU.grade(st.grade);
          P.award('crown', st.grade); outcome('crown' + st.grade);
          if (st.grade === 3) for (const sg of [-1, 1]) P.sparkle(M.x + sg * A.MAG.a, M.y, 0.05, 14, 0.06, 1, 0.12);
          if (st.grade === 1) st.droop = 0.01;
          if (P.spiky()) { outcome('hedgehog'); P.sparkle(M.x, M.y, M.z, 10, 0.04, 0, 0.08); }
        }
        break;
      case 'hold':
        st.climax = 1; st.ht += dt;
        if (st.droop > 0) st.droop = Math.min(1, st.droop + dt * 1.2);
        // overdoing it: held perfectly still for long, the magnet slowly sinks toward the sand
        if (st.ht > 7 && speed < 0.06 && tdist < 0.05) st.sink = Math.min(1, st.sink + dt / 4.5);
        else st.sink = Math.max(0, st.sink - dt * 1.5);
        if (!st.holding) collapse();
        else if (st.ht > 24 && st.sink <= 0) st.cState = 'fade';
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
      case 'burst':
        st.ct += dt;
        st.climax = Math.max(0, st.climax - dt * 3);
        if (st.climax <= 0 && st.ct > 0.6) st.cState = 'none';
        break;
    }
    if (st.cState !== 'hold') st.sink = Math.max(0, st.sink - dt * 1.5);
    // too close → clump (the poles touch the sand)
    if (!clumped && st.side > 0 && (st.holding || st.stamp) && V.inside(M.x, M.y, 0.02) && M.z < 0.014) makeClump();
    if (clumped) st.clumpGrow = Math.min(1, st.clumpGrow + dt * 3);

    // ---- blue side: the sand runs away; held still it opens into a flower ----
    const blueLow = st.side < 0 && !clumped && (st.holding || st.fingerUp) && M.z < 0.135 && V.inside(M.x, M.y, 0.02);
    st.repel += ((blueLow ? 1 : 0) - st.repel) * Math.min(1, dt * (blueLow ? 2.5 : 4));
    if (blueLow) {
      if (st.repel > 0.3 && !st.repelSnd) { AU.whoosh(); st.repelSnd = true; outcome('repel'); }
      st.repR = Math.min(0.115, st.repR + dt * 0.03);
      if (speed < 0.18) { st.fCharge += dt; st.fSpd += speed; st.fN++; } else st.fCharge = Math.max(0, st.fCharge - dt * 2);
      if (st.fState === 'none' && st.fCharge > 4.2) {
        const avg = st.fSpd / Math.max(1, st.fN);
        const score = 1 - 0.7 * clamp((avg - 0.02) / 0.12, 0, 1) - 0.4 * clamp((S.rough(M.x, M.y, 0.2) - 0.1) / 0.3, 0, 1);
        st.fGrade = gradeOf(score);
        st.fState = 'bloom';
        mg.flowerN = st.fGrade === 3 ? 10 : (st.fGrade === 2 ? 8 : 5);
        AU.twinkle(); P.award('flower', st.fGrade); outcome('flower' + st.fGrade);
        if (st.fGrade === 3) P.sparkle(M.x, M.y, 0.03, 16, 0.12, 1, 0.1);
      }
    } else {
      st.repelSnd = false;
      st.repR = Math.max(0.03, st.repR - dt * 0.05);
      st.fCharge = 0; st.fSpd = 0; st.fN = 0;
      if (st.fState !== 'none') { st.fState = 'none'; st.fallOut = { x: M.x, y: M.y, amt: 1, t: 0 }; AU.collapse(false); }
    }
    st.flower += ((st.fState !== 'none' ? 1 : 0) - st.flower) * Math.min(1, dt * (st.fState !== 'none' ? 1.6 : 3));
    if (st.fallOut) { st.fallOut.t += dt; if (st.fallOut.t > 1.5) st.fallOut = null; }

    // ---- drawing with the magnet: slow drags leave two lines, circles make a swirl ----
    const drawing = st.holding && !clumped && st.cState === 'none' && st.side > 0 && M.z < 0.115 && V.inside(M.x, M.y, 0.03);
    const a = A.MAG.a;
    if (drawing && st.prevPole) {
      const dx = M.x - st.prevPole.x, dy = M.y - st.prevPole.y;
      const dd = Math.hypot(dx, dy);
      if (dd > 1e-5 && dd < 0.05) {
        const sp = dd / Math.max(1e-4, dt);
        const frac = smooth(0.115, 0.075, M.z) * (sp < 0.5 ? 1 : Math.max(0, 1.5 - 2 * sp)) * 0.8;
        if (frac > 0.01) for (const sg of [-1, 1]) S.carry(st.prevPole.x + sg * a, st.prevPole.y, dx, dy, 0.02, frac, 0.16);
        st.drawLen = (st.drawLen || 0) + (frac > 0.3 ? dd : 0);
        if (st.drawLen > 0.5) { st.drawLen = 0; outcome('lines'); }
      }
    }
    st.prevPole = { x: M.x, y: M.y };
    if (st.holding && !clumped && V.inside(M.x, M.y, 0.03)) {
      if (speed > 0.07) {
        const h = Math.atan2(M.vy, M.vx);
        if (st.swHead !== null) {
          let d = h - st.swHead; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
          st.swAcc += d;
        }
        st.swHead = h; st.swT += dt; st.swSpd += speed; st.swN++; st.still = 0;
        if (Math.abs(st.swAcc) > TAU * 1.05) {
          const avg = st.swSpd / Math.max(1, st.swN);
          const g = (M.z < 0.115 && avg < 0.45) ? 3 : (avg < 0.75 ? 2 : 1);
          P.award('swirl', g); AU.twinkle(); outcome('swirl' + g);
          P.sparkle(M.x, M.y, 0.02, g === 3 ? 14 : 6, 0.14, g === 3 ? 1 : 0, 0.08);
          st.swAcc = 0; st.swT = 0; st.swSpd = 0; st.swN = 0;
        }
        if (st.swT > 7) { st.swAcc *= 0.5; st.swT = 0; st.swSpd = 0; st.swN = 0; }
      } else {
        st.still += dt;
        if (st.still > 0.7) { st.swAcc = 0; st.swHead = null; st.swT = 0; st.swSpd = 0; st.swN = 0; }
      }
    } else { st.swAcc = 0; st.swHead = null; }

    if (!st.holding) st.relT += dt;
    // idle hint (no words): after a few quiet seconds the resting magnet invites a touch
    if (!st.holding && !st.vibr) st.idleT += dt;
    const atHome = Math.hypot(M.x - V.home.x, M.y - V.home.y) < 0.02;
    const wantHint = atHome && st.idleT > (st.firstT < 0 ? 2.5 : 7);
    st.hint += ((wantHint ? 1 : 0) - st.hint) * Math.min(1, dt * 2);
  }

  function buildMg(dt) {
    const M = st.mag, cl = st.climax, clumped = P.clump > 0;
    mg.x = M.x; mg.y = M.y;
    const onTray = V.inside(M.x, M.y, -0.05);
    mg.zf = Math.max(0.004, M.z + (onTray ? 0 : 0.05));
    const q = st.q;
    // the clump hides the poles: almost no pull reaches the sand
    mg.P = clumped ? 0.12 : 1 + 1.6 * cl * (0.7 + 0.3 * q);
    if (st.side < 0 && !clumped) mg.P = 0.8;
    mg.sign = st.side; mg.repel = st.repel; mg.repR = st.repR;
    mg.flower = st.flower; mg.flowerR = st.repR + 0.035; mg.flowerRot = st.t * 0.25;
    const near = smooth(0.17, 0.08, M.z) * (st.holding ? 1 : 0);
    mg.align = st.side > 0 ? cl : 0;
    mg.rangeL = 0.16 + 0.24 * q; mg.brk = clamp(1.25 - 1.4 * q, 0, 0.9);
    // the whole sea bristles at the turn, then calms so the sculpture stands out
    mg.far = cl * (st.cState === 'rise' ? 1 : 0.45 + 0.55 * Math.exp(-st.ht / 1.6)) * (0.5 + 0.5 * q);
    if (st.cState === 'rise') mg.farR = 0.55 * Math.max(0, st.ct - 0.2);
    else if (cl > 0) mg.farR = Math.max(mg.farR, 1);
    else mg.farR = 0;
    mg.gain = (0.03 + 0.02 * cl) * (st.side > 0 ? 1 : 0.7);
    mg.level = st.holding ? 0.003 : 0;
    mg.settle = st.postT > 0 ? 0.22 : 0;
    // a stronger magnet pulls faster but not from farther away (no big empty hole)
    mg.vmax = 8 * (1 - 0.75 * cl);
    mg.G0 = 4 * mg.P * mg.P;
    mg.alignV = 10;
    st.crownAmt = st.side > 0 ? cl : 0;
    st.crownR = 0.034 + 0.016 * cl;
    st.crownGain = (0.04 + 0.07 * cl) * (0.55 + 0.6 * q) * (1 + 0.25 * st.sink);
    const speed = Math.hypot(M.vx, M.vy);
    st.knockAg = Math.max(0, st.knockAg - dt * 2.5);
    const agT = Math.min(1, speed * 1.5 + st.climaxRise * 0.8 + near * 0.25 + st.sink * 0.6 + st.knockAg * 0.8 + (st.vibr ? 0.7 : 0));
    st.agit += (agT - st.agit) * Math.min(1, dt * 4);
  }

  // ---------------- loop ----------------
  let lastJ = '';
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
    // a long press on the rim: the tray hums and shakes everything flat
    for (const [, r] of st.pointers) {
      if (r.kind === 'rim' && !r.vib && st.t - r.t0 > 0.42) { r.vib = true; st.vibr++; AU.setHum(1, 150); outcome('vibrate'); }
      // pressing on the magnet for a moment picks it up
      if (r.kind === 'mag' && st.t - r.t0 > 0.32) drive(r);
    }
    if (st.vibr) { P.vibrate(dt); st.wake = 1.5; }
    updateMagnet(dt);
    updateStory(dt);
    buildMg(dt);
    P.update(dt, st, mg);
    AU.setHum && !st.vibr && AU.setHum(st.sink * 0.5, 110 + st.sink * 90);
    st.wake -= dt;
    // resting (magnet back on the table, nothing moving): nothing to simulate
    const M = st.mag;
    const resting = !st.holding && !st.stamp && st.relT > 12 && st.wake <= 0 && P.clump <= 0 && st.fAng >= st.fTgt && st.spinT <= 0 &&
      Math.hypot(M.x - V.home.x, M.y - V.home.y) < 0.02;
    if (!resting) {
      S.field(mg);
      S.ridges(mg, st.t);
      S.velocity(mg);
      const sub = 3;
      for (let i = 0; i < sub; i++) { S.advect(dt / sub); S.relax(mg); }
      if (mg.settle > 0) S.settle(mg.settle * dt);
      // after a collapse the heaps slump into soft mounds (a trace stays until the tray is shaken)
      if (st.postT > 0) { st.postT -= dt; S.knock(0.14, 1); }
      S.target(mg);
    } else S.activity = 0;
    // stage jolt for knocks, a fine tremble while humming
    st.jolt = Math.max(0, st.jolt - dt * 9);
    let jx = 0, jy = 0;
    if (st.jolt > 0) { jy = 3 * Math.sin(st.jolt * 9) * st.jolt; jx = 1.2 * Math.sin(st.jolt * 13) * st.jolt; }
    if (st.vibr) { jx += (Math.random() - 0.5) * 1.6; jy += (Math.random() - 0.5) * 1.6; }
    const js = (jx || jy) ? 'translate(' + jx.toFixed(1) + 'px,' + jy.toFixed(1) + 'px)' : '';
    if (js !== lastJ) { stage.style.transform = js; lastJ = js; }
    const t1 = performance.now();
    Rn.frame(dt, st.t, mg, st);
    const t2 = performance.now();
    AU.update(dt, S.activity, st.climaxRise + (st.cState === 'collapse' ? 0.6 : 0) + P.pull * 0.01, st.holding);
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
        '\n' + st.cState + ' charge ' + st.charge.toFixed(1) + ' z ' + st.mag.z.toFixed(3) + ' side ' + st.side + ' grade ' + st.grade +
        ' clump ' + P.clump.toFixed(0) + ' lumps ' + P.lumps.length + ' specks ' + P.specks.length;
    }
  }

  // test hook for headless checks
  window.__f59 = {
    st, mg, perf, S, R: Rn, P, V, get quality() { return quality; },
    scr(x, y, z) { V.proj(x, y, z || 0); return [V.px, V.py]; },
    magCenter() { const b = magBox(); return [b.cx, b.cy]; },
  };

  build();
  requestAnimationFrame(frame);
})();
