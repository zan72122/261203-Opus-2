// f59 砂鉄と磁石 — the play around the sculpture:
//  lumps of packed sand (after the "too close" clump), sand spilt on the table,
//  iron things hidden in the sand, the shelf they go to, badges for patterns, and the save.
(function () {
  'use strict';
  const F = window.F59, V = F.view, S = F.sand, A = F.art;
  const clamp = F.clamp;
  const P = F.play = {};
  const au = () => F.audio;
  const SAVE_KEY = 'f59-satetsu-v1';

  P.lumps = [];      // {x, y, z, vx, vy, vz, mass, v, hop, air, rot}
  P.specks = [];     // sand on the table {x, y, s, m}
  P.tre = [];        // iron things {type, x, y, z, depth, st, t, hh, ...}
  P.fx = [];         // sparkles {x, y, z, vx, vy, vz, life, max, sz, col}
  P.hops = {};       // shelf/badge key → remaining hop time
  P.ver = 1;         // bump when the table (shelf, badges, specks) must be redrawn
  P.clump = 0; P.clump0 = 0; P.lumpRef = 60;
  P.prints = [];     // footprints made since the last flattening [{x, y}]
  P.jumpE = 0;       // how excited the sand is from fast knocking
  P.knocks = [];
  P.save = { found: {}, badges: {} };
  P.out = {};        // a shelf thing that was put back into the sand
  P.events = [];     // for the test hook

  // ---------------- flying grains ----------------
  const PN = 900;
  const pa = P.parts = {
    n: 0, x: new Float32Array(PN), y: new Float32Array(PN), z: new Float32Array(PN),
    vx: new Float32Array(PN), vy: new Float32Array(PN), vz: new Float32Array(PN),
    m: new Float32Array(PN), s: new Float32Array(PN), k: new Uint8Array(PN), life: new Float32Array(PN),
  };
  // kinds: 0 spilt grain (lands on the table → speck), 1 grain pulled back to the magnet,
  //        2 grain falling into the tray (→ sand), 3 splash (just for looks)
  function addPart(kind, x, y, z, vx, vy, vz, m, s) {
    if (pa.n >= PN) return -1;
    const i = pa.n++;
    pa.k[i] = kind; pa.x[i] = x; pa.y[i] = y; pa.z[i] = z; pa.vx[i] = vx; pa.vy[i] = vy; pa.vz[i] = vz;
    pa.m[i] = m; pa.s[i] = s; pa.life[i] = 0;
    return i;
  }
  P.addPart = addPart;
  function surfZ(x, y) { return V.inside(x, y, 0) ? S.sampleM(x, y) * V.t0 : 0; }
  function rmPart(i) {
    const j = --pa.n;
    if (i === j) return;
    pa.k[i] = pa.k[j]; pa.x[i] = pa.x[j]; pa.y[i] = pa.y[j]; pa.z[i] = pa.z[j];
    pa.vx[i] = pa.vx[j]; pa.vy[i] = pa.vy[j]; pa.vz[i] = pa.vz[j]; pa.m[i] = pa.m[j]; pa.s[i] = pa.s[j]; pa.life[i] = pa.life[j];
  }
  P.splash = function (x, y, n, sp) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = sp * (0.3 + Math.random());
      addPart(3, x, y, surfZ(x, y) + 0.002, Math.cos(a) * v * 0.5, Math.sin(a) * v * 0.5, 0.25 + Math.random() * sp * 2.2, 0, 0.8 + Math.random() * 1.2);
    }
  };

  // ---------------- sparkles ----------------
  P.sparkle = function (x, y, z, n, spread, col, up) {
    for (let i = 0; i < n && P.fx.length < 260; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * spread;
      P.fx.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 0.8, z: z + Math.random() * 0.02,
        vx: Math.cos(a) * 0.05 * Math.random(), vy: Math.sin(a) * 0.04 * Math.random(), vz: (up || 0.08) * (0.4 + Math.random()),
        life: 0, max: 0.6 + Math.random() * 0.9, sz: 0.6 + Math.random() * 1.0, col: col || 0 });
    }
  };

  // ---------------- save ----------------
  function load() {
    try {
      const j = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (j && j.found && j.badges) P.save = { found: j.found, badges: j.badges };
    } catch (_) { /* ignore */ }
  }
  function store() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(P.save)); } catch (_) { /* ignore */ }
  }
  P.store = store;
  P.reset = function () { P.save = { found: {}, badges: {} }; store(); P.ver++; };

  // ---------------- shelf / badge places (world, on the table in front of the tray) ----------------
  P.slot = function (i) { return { x: 0.055 + i * 0.071, y: -0.103 }; };
  P.bslot = function (i) { return { x: 0.04 + i * 0.0575, y: -0.17 }; };
  P.foundCount = function () { let n = 0; for (const k of A.TTYPES) if (P.save.found[k]) n++; return n; };

  // badges for the patterns made; grade 1 いまいち / 2 ふつう / 3 大成功
  P.award = function (kind, grade) {
    const b = P.save.badges;
    const i = A.BTYPES.indexOf(kind);
    const bs = P.bslot(i);
    P.events.push(kind + ':' + grade);
    if (!b[kind] || grade > b[kind]) {
      const first = !b[kind];
      b[kind] = grade; store(); P.ver++;
      P.hops['b' + kind] = 0.6;
      P.sparkle(bs.x, bs.y, 0.01, first ? 16 : 10, 0.02, grade === 3 ? 1 : 0, 0.1);
      if (au().ok) au().badge(grade);
    } else {
      P.hops['b' + kind] = 0.45;
      P.sparkle(bs.x, bs.y, 0.01, 4, 0.015, 0, 0.06);
    }
  };

  // ---------------- lumps ----------------
  P.addLump = function (x, y, z, vx, vy, vz, mass) {
    if (P.lumps.length > 26) {
      // too many: the smallest one melts back into the sand
      let mi = 0;
      for (let i = 1; i < P.lumps.length; i++) if (P.lumps[i].mass < P.lumps[mi].mass) mi = i;
      const l = P.lumps[mi];
      if (V.inside(l.x, l.y, 0)) S.addDisc(l.x, l.y, 0.03, l.mass);
      P.lumps.splice(mi, 1);
    }
    P.lumps.push({ x, y, z, vx, vy, vz, mass, v: (Math.random() * 4) | 0, hop: 0, air: true, rot: Math.random() * 6.28, sq: 0 });
  };
  function crumble(l, frac) {
    const d = l.mass * frac;
    l.mass -= d;
    if (V.inside(l.x, l.y, 0)) S.addDisc(l.x, l.y, 0.032, d);
    if (l.mass < P.lumpRef * 0.12) {
      if (V.inside(l.x, l.y, 0)) S.addDisc(l.x, l.y, 0.03, l.mass);
      l.mass = 0;
    }
  }
  P.lumpScale = function (l) { return clamp(Math.sqrt(l.mass / P.lumpRef), 0.3, 1.5); };

  // ---------------- the clump on the magnet ----------------
  // the poles touched the sand: it all jumps up and sticks
  P.makeClump = function (M) {
    const a = A.MAG.a;
    const got = S.takeSeg(M.x - a, M.x + a, M.y, 0.11, 0.14, 0.9);
    P.clump = P.clump0 = Math.max(got, 120);
    P.lumpRef = P.clump0 / 6;
    for (let i = 0; i < 40; i++) {
      const x = M.x + (Math.random() - 0.5) * 0.3, y = M.y + (Math.random() - 0.5) * 0.2;
      if (V.inside(x, y, 0.01)) addPart(3, x, y, surfZ(x, y), (M.x - x) * 1.5, (M.y - y) * 1.5, 0.5 + Math.random() * 0.4, 0, 1 + Math.random());
    }
    // anything held falls back
    for (const t of P.tre) if (t.st === 'held') dropHeld(t, M);
  };
  function lumpFrom(M, side, mass, spread) {
    const a = A.MAG.a;
    const x = M.x + side * a * (0.6 + Math.random() * 0.4), y = M.y + (Math.random() - 0.5) * 0.02;
    P.addLump(x, y, Math.max(0.01, M.z - 0.005), M.vx * 0.4 + side * spread * (0.4 + Math.random()), M.vy * 0.4 + (Math.random() - 0.5) * spread, 0.05, mass);
  }
  // one tap: one lump drops ("ぽろっ")
  P.knockLump = function (M) {
    if (P.clump <= 0) return false;
    const mass = Math.min(P.clump, P.clump0 / 6 * (0.85 + Math.random() * 0.3));
    P.clump -= mass;
    lumpFrom(M, Math.random() < 0.5 ? -1 : 1, mass, 0.15);
    if (P.clump < P.clump0 * 0.08) { if (P.clump > 0) lumpFrom(M, 1, P.clump, 0.1); P.clump = 0; }
    au().ok && au().drop();
    return true;
  };
  // fast taps / a flip while clumped: it bursts and scatters everywhere ("ぽふっ")
  P.burstClump = function (M) {
    if (P.clump <= 0) return;
    const n = 9 + ((Math.random() * 4) | 0);
    const per = P.clump / n;
    for (let i = 0; i < n; i++) {
      const ang = i / n * Math.PI * 2 + Math.random() * 0.4;
      const sp = 0.25 + Math.random() * 0.35;
      const a = A.MAG.a;
      P.addLump(M.x + Math.cos(ang) * a * 0.6, M.y + Math.sin(ang) * 0.02, Math.max(0.01, M.z), Math.cos(ang) * sp, Math.sin(ang) * sp * 0.8, 0.35 + Math.random() * 0.3, per * (0.6 + Math.random() * 0.8));
    }
    P.clump = 0;
    P.sparkle(M.x, M.y, M.z, 12, 0.08, 0, 0.12);
    au().ok && au().burst();
    P.award('scatter', 2);
  };
  // shaking the heavy magnet: a lump flies off in the direction of the swing
  P.shakeLump = function (M, dir) {
    if (P.clump <= 0) return;
    const mass = Math.min(P.clump, P.clump0 / 7);
    P.clump -= mass;
    lumpFrom(M, dir, mass, 0.35);
    if (P.clump < P.clump0 * 0.08) { if (P.clump > 0) lumpFrom(M, -dir, P.clump, 0.1); P.clump = 0; }
    au().ok && au().drop();
  };

  // ---------------- knocking the tray ----------------
  P.knock = function (t, wx, wy, strong) {
    const k = P.knocks;
    const prev = k.length ? k[k.length - 1] : -9;
    const gap = t - prev;
    k.push(t); if (k.length > 6) k.shift();
    if (gap > 1.4) { k.length = 0; k.push(t); }
    // sand levels a little; lumps hop and crumble; buried things work their way up
    S.knock(0.2, 3);
    S.settle(0.05);
    for (const l of P.lumps) { l.hop = 1; crumble(l, 0.34); l.vx += (Math.random() - 0.5) * 0.05; l.vy += (Math.random() - 0.5) * 0.05; }
    P.lumps = P.lumps.filter((l) => l.mass > 0);
    for (const tr of P.tre) if (tr.st === 'sand') { tr.depth = Math.max(0, tr.depth - 0.08); tr.hop = 1; }
    P.knockN = (P.knockN || 0) + 1;
    if (P.knockN >= 3) { P.prints.length = 0; P.knockN = 0; }
    // fast knocking: the sand gets excited and jumps out over the near rim
    if (gap < 0.27) P.jumpE += 1; else P.jumpE = Math.max(0, P.jumpE - 0.5);
    let res = 'tap';
    if (P.jumpE >= 3) { P.spill(Math.min(3, P.jumpE - 2)); res = 'spill'; }
    else if (k.length >= 4) {
      // a steady rhythm draws ripples from where you knocked
      const iv = [];
      for (let i = k.length - 3; i < k.length; i++) iv.push(k[i] - k[i - 1]);
      const mu = (iv[0] + iv[1] + iv[2]) / 3;
      let sd = 0; for (const v of iv) sd += (v - mu) * (v - mu); sd = Math.sqrt(sd / 3) / mu;
      if (mu > 0.28 && mu < 1.1) {
        let grade = sd < 0.12 ? 3 : (sd < 0.25 ? 2 : (sd < 0.42 ? 1 : 0));
        if (grade > 0) {
          const ex = clamp(wx, 0.05, V.W - 0.05), ey = clamp(wy, 0.02, V.D - 0.02);
          const rmax = grade === 3 ? 0.75 : (grade === 2 ? 0.5 : 0.3);
          S.ripple(ex, ey, rmax, 0.05, grade === 3 ? 0.38 : (grade === 2 ? 0.26 : 0.15));
          P.award('ripple', grade);
          res = 'ripple' + grade;
          k.length = 0;
          P.prints.length = 0;
          if (grade === 3) P.sparkle(ex, ey, 0.01, 10, 0.2, 1, 0.08);
        }
      }
    }
    return res;
  };
  // long press on the rim: the tray hums and everything settles flat
  P.vibrate = function (dt) {
    S.knock(0.22, 2);
    S.settle(Math.min(0.5, 1.1 * dt));
    for (const l of P.lumps) { crumble(l, Math.min(1, 1.6 * dt)); l.hop = Math.max(l.hop, 0.4 + 0.3 * Math.random()); }
    P.lumps = P.lumps.filter((l) => l.mass > 0);
    for (const tr of P.tre) if (tr.st === 'sand') tr.depth = Math.max(0, tr.depth - 0.32 * dt);
    P.prints.length = 0;
  };

  // ---------------- spilling over the near rim ----------------
  P.spill = function (power) {
    const n = Math.round(26 * power);
    let first = !P.save.badges.spill;
    for (let i = 0; i < n; i++) {
      const x = 0.08 + Math.random() * (V.W - 0.16), y = 0.01 + Math.random() * 0.045;
      const got = S.takeSeg(x, x, y + 0.02, 0.02, 0.35, 0.18);
      addPart(0, x, y, surfZ(x, y), (Math.random() - 0.5) * 0.08, -(0.16 + Math.random() * 0.1), 0.45 + Math.random() * 0.15, got + 0.02, 1 + Math.random() * 1.4);
    }
    au().ok && au().spill(power);
    P.award('spill', 2);
    if (first) P.events.push('firstSpill');
  };

  // ---------------- iron things in the sand ----------------
  function inSand() { return P.tre.filter((t) => t.st === 'sand' || t.st === 'sink').length; }
  function pickType() {
    const busy = new Set(P.tre.map((t) => t.type));
    const free = A.TTYPES.filter((k) => !busy.has(k) && !P.out[k]);
    const unfound = free.filter((k) => !P.save.found[k]);
    const pool = unfound.length ? unfound : free;
    return pool.length ? pool[(Math.random() * pool.length) | 0] : null;
  }
  P.spawn = function (avoidX, avoidY) {
    const type = pickType();
    if (!type) return;
    for (let tries = 0; tries < 40; tries++) {
      const x = 0.12 + Math.random() * (V.W - 0.24), y = 0.1 + Math.random() * (V.D - 0.2);
      if (avoidX !== undefined && Math.hypot(x - avoidX, y - avoidY) < 0.25) continue;
      let ok = true;
      for (const t of P.tre) if ((t.st === 'sand') && Math.hypot(t.x - x, t.y - y) < 0.18) ok = false;
      if (!ok) continue;
      P.tre.push({ type, x, y, z: 0, depth: 0.55 + Math.random() * 0.4, st: 'sand', t: 0, hh: false, rot: (Math.random() - 0.5) * 1.2, hop: 0, hint: 0 });
      return;
    }
  };
  function dropHeld(t, M) {
    t.st = 'fall'; t.x = M.x; t.y = M.y; t.z = Math.max(0.01, M.z - 0.012);
    t.vx = M.vx * 0.3 + (Math.random() - 0.5) * 0.1; t.vy = M.vy * 0.3; t.vz = 0.15; t.t = 0;
  }
  P.dropHeld = function (M) {
    let did = false;
    for (const t of P.tre) if (t.st === 'held') { dropHeld(t, M); did = true; }
    if (did) au().ok && au().clink(0.6);
    return did;
  };
  P.held = function () { for (const t of P.tre) if (t.st === 'held' || t.st === 'jump') return t; return null; };
  // the climax happened while something was hanging from the magnet → it comes home spiky
  P.spiky = function () { const t = P.held(); if (t && !t.hh) { t.hh = true; return true; } return false; };

  // put a found thing back into the sand (dragged from the shelf)
  P.bury = function (type, x, y, hh) {
    P.out[type] = true; P.ver++;
    P.tre.push({ type, x, y, z: 0, depth: 0, st: 'sink', t: 0, hh: !!hh, rot: (Math.random() - 0.5) * 1.2, hop: 0, hint: 0 });
    S.addDisc(x, y, 0.03, 4);
    P.splash(x, y, 8, 0.15);
    au().ok && au().drop();
  };

  // ---------------- per frame ----------------
  P.update = function (dt, st, mg) {
    const M = st.mag, a = A.MAG.a;
    const red = st.side > 0, clumped = P.clump > 0;
    const live = st.holding || st.stamp || st.fingerUp;
    // --- particles
    const G = 2.6;
    for (let i = pa.n - 1; i >= 0; i--) {
      const k = pa.k[i];
      pa.life[i] += dt;
      if (k === 1) {
        // pulled back to the nearer pole tip
        const tx = M.x + (pa.x[i] < M.x ? -a : a), ty = M.y, tz = M.z + 0.01;
        const dx = tx - pa.x[i], dy = ty - pa.y[i], dz = tz - pa.z[i];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6;
        const sp = 0.9 + pa.life[i] * 1.5;
        pa.vx[i] += (dx / d * sp - pa.vx[i]) * Math.min(1, dt * 6);
        pa.vy[i] += (dy / d * sp - pa.vy[i]) * Math.min(1, dt * 6);
        pa.vz[i] += (dz / d * sp + 0.25 - pa.vz[i]) * Math.min(1, dt * 6);
        if (d < 0.02 || pa.life[i] > 2.5 || !red || clumped) { pa.k[i] = 2; pa.vx[i] *= 0.2; pa.vy[i] *= 0.2; pa.vz[i] = 0; }
      } else if (k !== 1) pa.vz[i] -= G * dt;
      pa.x[i] += pa.vx[i] * dt; pa.y[i] += pa.vy[i] * dt; pa.z[i] += pa.vz[i] * dt;
      if (k !== 1 && pa.vz[i] < 0) {
        const x = pa.x[i], y = pa.y[i];
        const inT = V.inside(x, y, 0);
        const zs = inT ? S.sampleM(x, y) * V.t0 : 0;
        const overRim = !inT && V.inside(x, y, -V.rimW - 0.01);
        const zfloor = overRim ? V.wallH : zs;
        if (pa.z[i] <= zfloor) {
          if (inT) {
            if (pa.m[i] > 0) S.addDisc(x, y, 0.012, pa.m[i]);
            rmPart(i); continue;
          } else if (overRim) {
            // landed on the rim: slide off toward the outside
            pa.z[i] = V.wallH; pa.vz[i] = 0.05; pa.vy[i] -= 0.1;
          } else {
            if (k === 3) { rmPart(i); continue; }
            // spilt sand stays in a strip just in front of the rim (not over the shelf)
            if (P.specks.length < 700) P.specks.push({ x: clamp(x, 0.0, V.W), y: clamp(y, -0.064, -0.044) - Math.random() * 0.004, s: pa.s[i], m: pa.m[i] });
            else S.addDisc(0.5, 0.1, 0.05, pa.m[i]);
            P.ver++;
            rmPart(i); continue;
          }
        }
      }
      if (pa.life[i] > 6) { if (pa.m[i] > 0) S.addDisc(clamp(pa.x[i], 0.05, V.W - 0.05), clamp(pa.y[i], 0.05, V.D - 0.05), 0.02, pa.m[i]); rmPart(i); }
    }
    // --- spilt sand on the table: a red magnet near the near rim pulls it back; a blue one pushes it away
    if (P.specks.length && !clumped && live && M.y < 0.32 && V.inside(M.x, M.y, 0)) {
      const near = M.z < 0.22;
      let moved = false;
      for (let i = P.specks.length - 1; i >= 0; i--) {
        const s = P.specks[i];
        const dx = s.x - M.x, dy = s.y - M.y, d = Math.hypot(dx, dy);
        if (!near || d > 0.3) continue;
        if (red) {
          if (Math.random() < dt * (5 - d * 10)) {
            addPart(1, s.x, s.y, 0.001, 0, 0, 0.3, s.m, s.s);
            P.specks.splice(i, 1); moved = true;
          }
        } else if (d < 0.24) {
          const f = (0.24 - d) * 0.6 * dt / (d + 0.02);
          s.x = clamp(s.x + dx * f, -0.02, V.W + 0.02); s.y = clamp(s.y + dy * f, -0.068, -0.044); moved = true;
        }
      }
      if (moved) P.ver++;
      if (moved && red && P.specks.length === 0) {
        P.sparkle(M.x, Math.max(0.02, M.y), 0.02, 14, 0.1, 1, 0.1);
        au().ok && au().tidy();
        P.events.push('spillClean');
      }
    }
    P.pull = 0;
    for (let i = 0; i < pa.n; i++) if (pa.k[i] === 1) P.pull++;
    // --- lumps
    let lumpMove = false;
    for (const l of P.lumps) {
      if (l.hop > 0) { l.hop = Math.max(0, l.hop - dt * 3); lumpMove = true; }
      if (l.air) {
        l.vz -= G * dt;
        l.x += l.vx * dt; l.y += l.vy * dt; l.z += l.vz * dt;
        if (!V.inside(l.x, l.y, 0.03)) {
          // bounce off the inner wall
          if (l.x < 0.03 || l.x > V.W - 0.03) l.vx = -l.vx * 0.4;
          if (l.y < 0.03 || l.y > V.D - 0.03) l.vy = -l.vy * 0.4;
          l.x = clamp(l.x, 0.031, V.W - 0.031); l.y = clamp(l.y, 0.031, V.D - 0.031);
        }
        const zs = S.sampleM(l.x, l.y) * V.t0;
        if (l.z <= zs) {
          l.z = zs;
          if (l.vz < -0.35) { l.vz = -l.vz * 0.32; l.vx *= 0.6; l.vy *= 0.6; P.splash(l.x, l.y, 3, 0.1); au().ok && au().plop(Math.min(1, -l.vz)); }
          else { l.air = false; l.vz = 0; l.sq = 1; P.splash(l.x, l.y, 4, 0.08); }
        }
        lumpMove = true;
      } else {
        // a magnet nearby: red drags lumps a little toward it, blue rolls them away
        const dx = l.x - M.x, dy = l.y - M.y, d = Math.hypot(dx, dy);
        if (live && !clumped && d < 0.16 && M.z < 0.15) {
          const f = (0.16 - d) * (red ? -0.35 : 1.4) / (d + 0.03);
          l.vx += dx * f * dt * 3; l.vy += dy * f * dt * 3;
        }
        l.vx *= Math.max(0, 1 - dt * 5); l.vy *= Math.max(0, 1 - dt * 5);
        if (Math.abs(l.vx) + Math.abs(l.vy) > 0.003) {
          l.x = clamp(l.x + l.vx * dt, 0.031, V.W - 0.031); l.y = clamp(l.y + l.vy * dt, 0.031, V.D - 0.031);
          l.rot += (l.vx - l.vy) * dt * 20; lumpMove = true;
        }
        l.z = S.sampleM(l.x, l.y) * V.t0;
        if (l.sq > 0) { l.sq = Math.max(0, l.sq - dt * 4); lumpMove = true; }
      }
    }
    P.lumpMove = lumpMove;
    // --- iron things
    const hints = mg.hints || (mg.hints = []);
    hints.length = 0;
    let need = 3;
    for (const t of P.tre) {
      t.t += dt;
      if (t.hop > 0) t.hop = Math.max(0, t.hop - dt * 3);
      if (t.st === 'sink') {
        t.depth = Math.min(0.45, t.t * 0.75);
        if (t.depth >= 0.45) t.st = 'sand';
      }
      if (t.st === 'sand') {
        const dx = t.x - M.x, dy = t.y - M.y, d = Math.hypot(dx, dy);
        t.hint = 0;
        if (live && !clumped && M.z < 0.22 && d < 0.2) {
          if (red) {
            t.hint = (1 - d / 0.2) * F.smooth(0.22, 0.1, M.z) * (1 - 0.45 * t.depth);
            hints.push({ x: t.x, y: t.y, amp: t.hint });
            // hovering above it slowly pulls it up through the sand
            if (t.hint > 0.25) t.depth = Math.max(0, t.depth - dt * 0.16 * t.hint);
            if (t.hint > 0.3 && Math.random() < dt * 6 * t.hint) P.splash(t.x + (Math.random() - 0.5) * 0.03, t.y + (Math.random() - 0.5) * 0.03, 1, 0.08);
            // close enough: it jumps up and sticks ("カチン")
            const reach = 0.055 + 0.075 * (1 - t.depth);
            const dp = Math.min(Math.hypot(t.x - (M.x - a), dy), Math.hypot(t.x - (M.x + a), dy), Math.abs(dy) + Math.max(0, Math.abs(dx) - a));
            if (M.z < reach && dp < 0.062 && !P.held()) {
              t.st = 'jump'; t.t = 0; t.x0 = t.x; t.y0 = t.y; t.z0 = surfZ(t.x, t.y);
              P.splash(t.x, t.y, 14, 0.2);
              S.footprint(t.x, t.y, 0.03, 0.25);
              P.events.push('pick:' + t.type);
            }
          } else if (d < 0.14 && M.z < 0.16) {
            // blue: the sand runs off it and it slides away from the magnet
            t.depth = Math.max(0, t.depth - dt * 0.9 * (1 - d / 0.14));
            const f = (0.14 - d) * 0.5 * dt / (d + 0.01);
            t.x = clamp(t.x + dx * f, 0.06, V.W - 0.06); t.y = clamp(t.y + dy * f, 0.06, V.D - 0.06);
          }
        }
      } else if (t.st === 'jump') {
        if (t.t >= 0.28) { t.st = 'held'; t.t = 0; au().ok && au().clink(1); P.sparkle(M.x, M.y, M.z, 8, 0.03, 1, 0.06); }
      } else if (t.st === 'held') {
        t.x = M.x; t.y = M.y;
        // back home → off to the shelf
        if (!st.holding && !st.stamp && Math.hypot(M.x - V.home.x, M.y - V.home.y) < 0.06 && M.z < 0.12) {
          t.st = 'shelf'; t.t = 0; t.x0 = M.x; t.y0 = M.y; t.z0 = M.z + 0.012;
          const sl = P.slot(A.TTYPES.indexOf(t.type)); t.x1 = sl.x; t.y1 = sl.y;
        }
      } else if (t.st === 'shelf') {
        if (t.t >= 0.75) {
          t.st = 'done';
          const f = P.save.found[t.type];
          const first = !f;
          P.save.found[t.type] = { n: (f ? f.n : 0) + 1, hh: !!((f && f.hh) || t.hh) };
          P.out[t.type] = false;
          store(); P.ver++;
          P.hops['t' + t.type] = 0.7;
          P.sparkle(t.x1, t.y1, 0.01, first ? 22 : 10, 0.03, 1, 0.12);
          au().ok && au().place(first);
          if (t.hh) P.award('hedgehog', 2);
          P.events.push('shelf:' + t.type + (t.hh ? ':hh' : ''));
          if (first && P.foundCount() === A.TTYPES.length) P.complete = 3.5;
        }
      } else if (t.st === 'fall') {
        t.vz -= G * dt; t.x += t.vx * dt; t.y += t.vy * dt; t.z += t.vz * dt;
        t.x = clamp(t.x, 0.06, V.W - 0.06); t.y = clamp(t.y, 0.06, V.D - 0.06);
        const zs = surfZ(t.x, t.y);
        if (t.z <= zs) { t.st = 'sand'; t.depth = 0.08; t.hop = 1; t.t = 0; P.splash(t.x, t.y, 10, 0.15); }
      }
    }
    P.tre = P.tre.filter((t) => t.st !== 'done');
    // keep three things hidden in the sand
    const n = inSand() + P.tre.filter((t) => t.st === 'fall').length;
    P.spawnT = (P.spawnT || 0) + dt;
    if (n < need && P.spawnT > 2.5) { P.spawnT = 0; P.spawn(M.x, M.y); }
    // --- sparkles & hops
    for (let i = P.fx.length - 1; i >= 0; i--) {
      const f = P.fx[i];
      f.life += dt;
      if (f.life >= f.max) { P.fx.splice(i, 1); continue; }
      f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.vz *= 1 - dt * 1.5;
    }
    let hopping = false;
    for (const k in P.hops) {
      P.hops[k] -= dt;
      if (P.hops[k] <= 0) { delete P.hops[k]; P.ver++; } else hopping = true;
    }
    P.hopping = hopping;
    if (P.complete > 0) {
      const before = P.complete;
      P.complete -= dt;
      // the whole shelf does a little wave and sparkles
      for (let i = 0; i < A.TTYPES.length; i++) {
        const tt = 3.5 - i * 0.18;
        if (before > tt && P.complete <= tt) { P.hops['t' + A.TTYPES[i]] = 0.6; const sl = P.slot(i); P.sparkle(sl.x, sl.y, 0.02, 8, 0.03, 1, 0.14); }
      }
      if (before > 3.4 && P.complete <= 3.4) { au().ok && au().fanfare(); P.events.push('complete'); }
    }
    P.jumpE = Math.max(0, P.jumpE - dt * 1.2);
  };

  // footprints for the "dots" pattern
  P.notePrint = function (x, y) {
    for (const p of P.prints) if (Math.hypot(p.x - x, p.y - y) < 0.07) return 0;
    P.prints.push({ x, y });
    if (P.prints.length === 6) {
      let mind = 9;
      for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) mind = Math.min(mind, Math.hypot(P.prints[i].x - P.prints[j].x, P.prints[i].y - P.prints[j].y));
      const grade = mind > 0.16 ? 3 : (mind > 0.1 ? 2 : 1);
      for (const p of P.prints) P.sparkle(p.x, p.y, 0.01, grade === 3 ? 5 : 3, 0.03, grade === 3 ? 1 : 0, 0.07);
      P.award('dots', grade);
      return grade;
    }
    return 0;
  };

  P.init = function () {
    load();
    P.tre.length = 0;
    for (let i = 0; i < 3; i++) P.spawn(V.home.x, V.home.y);
  };
})();
