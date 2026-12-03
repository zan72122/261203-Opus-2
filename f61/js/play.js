'use strict';
// f61 — play: light, focus, mishaps, pranks, grades and the discovery album (saved)
(function () {
  const N = window.F61;
  const clamp = N.clamp, smooth = N.smooth;
  const P = (N.play = {});
  const KEY = 'f61.album.v1';

  // ------------------------------------------------------------ worlds
  // lamp thresholds (zoom, ln units) for every specimen world
  P.LAMPS = {
    leaf: [0, 1.8, 3.9, -1, 7.6, 11.8],
    hair: [0, 2.8, 5.0, 7.0, 8.6],
    sugar: [0, 2.4, 4.2, 6.4, 9.0],
    finger: [0, 2.6, 4.4, 6.4],
  };
  // album id for a lamp (null: lamp only)
  P.lampId = function (w, k) {
    if (w === 'leaf') return k >= 1 ? 'leaf' + k : null;
    if (w === 'finger') return k >= 1 ? 'finger' + k : null;
    return k >= 2 ? w + (k - 1) : null;
  };
  P.SLOTS = [
    'leaf1', 'leaf2', 'leaf3', 'leaf4', 'leaf5',
    'hair1', 'hair2', 'hair3', 'sugar1', 'sugar2',
    'sugar3', 'prism', 'finger1', 'finger2', 'finger3',
    'pali', 'dust', 'gem', 'yawn', 'disco',
    'pop', 'bump', 'white', 'dark', 'far',
  ];
  // mishaps are collected too, but have no quality
  P.MISHAP = { pop: 1, bump: 1, white: 1, dark: 1, far: 1 };

  // ------------------------------------------------------------ state
  P.init = function (S) {
    Object.assign(S, {
      world: 'leaf',
      L: 0.5, bulb: 1, bulbFix: 0, heat: 0, toggles: [], disco: 0, popT: 99, bulbShine: 0, flick: 1,
      fo: 0, focusAng: 0, focusLock: 0, spinRate: 0, spinIn: 0, ftAcc: 0,
      bump: false, bumpA: 0, shake: 0,
      finger: null, askew: null, swap: null,
      lastZoom: 0, lastFix: 0,
    });
    S.litW = {}; S.grW = {};
    for (const w in P.LAMPS) resetLamps(S, w);
    S.lit = S.litW.leaf;
    P.fx = { pin: 0, clean: 0, light: 0, clack: 0, sparkRing: 0, ringCol: [255, 245, 200] };
    P.o = { blur: 0, E: 1, dark: 0, white: 0, glow: 0, deep: 0, surf: 0, far: 0, prism: 0, rainbow: 0, luminous: false, disco: 0 };
    load();
  };
  function resetLamps(S, w) {
    const n = P.LAMPS[w].length;
    S.litW[w] = new Array(n).fill(0); S.litW[w][0] = 1;
    S.grW[w] = new Array(n).fill(-1);
  }
  P.resetLamps = resetLamps;

  // ------------------------------------------------------------ fingerprint dominance & effective world
  P.fingerDom = function (S) {
    const f = S.finger;
    if (!f || f.kind !== 'print' || !f.centered) return 0;
    return smooth(f.zr - 0.6, f.zr + 0.35, S.z) * smooth(0.12, 0.55, f.a);
  };
  P.eff = function (S) { return P.fingerDom(S) > 0.5 ? 'finger' : S.world; };
  P.zMax = function (S) {
    const w = P.eff(S);
    if (w === 'finger') return S.finger.zd + 2.2;
    if (w === 'hair') return 11.2;
    if (w === 'sugar') return 12.0;
    return 40;
  };
  function far(S, w) {
    const z = S.z;
    if (w === 'hair') return smooth(9.9, 10.8, z);
    if (w === 'sugar') return smooth(10.7, 11.6, z);
    if (w === 'finger') return smooth(S.finger.zd + 1.0, S.finger.zd + 1.9, z);
    return 0;
  }
  function luminous(S, w) {
    if (w === 'leaf') return S.ev.state >= 1 || S.z > N.Z_EVENT + 0.4;
    if (w === 'sugar') return S.z > 8.6;
    return false;
  }
  function need(S, w) {
    if (w === 'hair' || w === 'sugar') return 0.45 + 0.02 * Math.min(S.z, 10);
    return 0.5;
  }
  P.lightOut = function (S) { return S.bulb === 1 ? S.L * S.flick : 0; };

  // ------------------------------------------------------------ grade: 2 great, 1 good, 0 not quite
  P.grade = function (S, w) {
    const o = P.o;
    const lum = o.luminous;
    let g = 2;
    const Elo = lum ? -1 : 0.7, Ehi = lum ? 1.25 : 1.42;
    if (o.blur > 0.14 || o.E < Elo || o.E > Ehi || S.spinRate > 10.5 || S.askew) g = 1;
    if (o.blur > 0.5 || o.dark > 0.55 || o.white > 0.4 || S.bump || (S.askew && S.askew.k > 0.5)) g = 0;
    // the hair's last secret only sparkles in rainbow colours under a strong light
    if (w === 'hair' && S.z >= P.LAMPS.hair[4] - 0.01 && g === 2 && o.rainbow < 0.45) g = 1;
    return g;
  };

  // ------------------------------------------------------------ light / bulb
  P.setLight = function (S, v) {
    S.L = clamp(v, 0, 1);
    if (S.bulb === 0) { S.bulb = 1; N.audio.click(true); }
  };
  P.bulbTap = function (S) {
    if (S.bulb === -1) {
      S.bulbFix++;
      N.audio.screw(S.bulbFix);
      if (S.bulbFix >= 3) {
        S.bulb = 1; S.bulbFix = 0; S.L = 0.5; S.heat = 0; S.bulbShine = 1; S.popT = 99;
        N.audio.lightOn(); P.fx.light = 1; S.lastFix = S.t;
      }
      return;
    }
    S.bulb = S.bulb === 1 ? 0 : 1;
    N.audio.click(S.bulb === 1);
    S.toggles.push(S.t);
    while (S.toggles.length && S.t - S.toggles[0] > 3.2) S.toggles.shift();
    const n = S.toggles.length;
    if (n >= 11) { P.popBulb(S); return; }
    if (n >= 4) {
      if (S.disco <= 0) { P.discover(S, 'disco', 1, 0.6); }
      S.disco = Math.max(S.disco, 3.6);
      N.audio.disco();
    }
  };
  P.popBulb = function (S) {
    S.bulb = -1; S.bulbFix = 0; S.popT = 0; S.heat = 0; S.disco = 0; S.toggles.length = 0;
    N.audio.pop();
    P.discover(S, 'pop', 1, 0.25);
  };

  // ------------------------------------------------------------ focus
  P.focusTurn = function (S, da) {
    S.focusAng += da;
    S.lastInput = S.t;
    if (S.bump) {
      // stuck against the slide: only lifting the lens (turning back) helps
      if (da < 0) S.fo += da * 0.45; else if (Math.abs(da) > 0.02) N.audio.knock();
      return;
    }
    if (S.focusLock > 0) { S.focusLock -= Math.abs(da); return; }
    const prev = S.fo;
    S.fo = clamp(S.fo + da * 0.32, -3, 2.8);
    S.ftAcc += Math.abs(da);
    if (S.ftAcc > 0.18) { S.ftAcc = 0; N.audio.focusTick(); }
    if (prev !== 0 && (Math.sign(prev) !== Math.sign(S.fo) || Math.abs(S.fo) < 0.045)) snapFocus(S, prev);
  };
  P.focusTap = function (S) {
    if (S.bump) { S.fo -= 0.4; N.audio.knock(); return; }
    const prev = S.fo;
    S.fo *= 0.5;
    N.audio.focusTick();
    if (Math.abs(S.fo) < 0.08 && prev !== 0) snapFocus(S, prev);
  };
  function snapFocus(S, prev) {
    S.fo = 0; S.focusLock = 0.45;
    if (Math.abs(prev) > 0.22) { N.audio.pin(); P.fx.pin = 1; S.lastFix = S.t; }
  }

  // ------------------------------------------------------------ fingerprint
  P.pressFinger = function (S, V, sx, sy, view) {
    const S0 = view.S, Pc = view.P;
    const wx = Pc[0] + (sx - V.cx) / S0, wy = Pc[1] + (sy - V.cy) / S0;
    const tx = V.cx - Pc[0] * S0, ty = V.cy - Pc[1] * S0; // target on screen
    const haze = S0 * 450 > 55; // already zoomed in: the print is just a smear on the glass
    const centered = !haze && Math.hypot(sx - tx, sy - ty) < V.rEye * 0.5;
    const f = N.alt.makeFinger(S, view, wx, wy, centered, haze);
    f.sx = sx; f.sy = sy;
    S.finger = f;
    N.audio.munyu();
    if (f.kind === 'print' && f.centered) resetLamps(S, 'finger');
  };
  P.wipe = function (S, dx, dy) {
    const f = S.finger;
    if (!f) return;
    const d = Math.hypot(dx, dy);
    if (d < 0.5) return;
    // back-and-forth rubbing cleans fastest
    const ax = Math.abs(dx) > Math.abs(dy) ? 0 : 1, sg = Math.sign(ax ? dy : dx);
    f.rub += d;
    if (f.dir && sg !== f.dir && f.rub > 18) { f.a -= 0.16; f.rub = 0; N.audio.squeak(); f.wipeT = 0.35; }
    f.dir = sg;
    f.a -= d / 5200;
    if (f.a <= 0.04) {
      S.finger = null;
      N.audio.clean(); P.fx.clean = 1; S.lastFix = S.t;
    }
  };

  // ------------------------------------------------------------ slide askew
  P.makeAskew = function (S, V) {
    const sg = Math.random() < 0.5 ? -1 : 1;
    S.askew = { rot: 0.16 * sg, dx: 0.14 * V.rEye * sg, dy: 0.08 * V.rEye, k: 1, acc: 0 };
    S.shake = 0.5;
    N.audio.bump();
  };
  P.push = function (S) {
    const a = S.askew;
    if (!a) return;
    a.k = Math.max(0, a.k * 0.58 - 0.04);
    N.audio.knock();
    S.shake = Math.max(S.shake, 0.12);
    if (a.k < 0.12) { S.askew = null; N.audio.clack(); P.fx.clack = 1; S.lastFix = S.t; }
  };
  P.pushDrag = function (S, d) {
    const a = S.askew;
    if (!a) return;
    a.acc += d;
    if (a.acc > 110) { a.acc = 0; P.push(S); }
  };

  // view transform (askew / slide swap / shake), screen space
  P.viewXform = function (S, V) {
    let rot = 0, dx = 0, dy = 0;
    if (S.askew) { const k = N.easeInOut(S.askew.k); rot += S.askew.rot * k; dx += S.askew.dx * k; dy += S.askew.dy * k; }
    if (S.swap) {
      const t = S.swap.t, W = V.W * 1.08;
      if (t < 0.5) dx -= W * Math.pow(t / 0.5, 2);
      else dx += W * Math.pow(1 - (t - 0.5) / 0.5, 2);
    }
    if (S.shake > 0) { dx += Math.sin(S.t * 63) * S.shake * 14; dy += Math.cos(S.t * 51) * S.shake * 8; }
    if (!rot && !dx && !dy) return null;
    return { rot, dx, dy, edge: !!S.askew, swap: !!S.swap };
  };

  // ------------------------------------------------------------ per-frame update
  let holdWhite = 0, holdDark = 0, holdDeep = 0, holdSurf = 0, holdPrism = 0, lastUp = 0;
  P.update = function (dt, S, V) {
    const t = S.t;
    // spin speed of the zoom input (rad/s)
    const inst = S.spinIn / Math.max(dt, 1e-3);
    S.spinRate += (inst - S.spinRate) * (1 - Math.exp(-dt * (inst > S.spinRate ? 6 : 2.5)));
    S.spinIn = 0;
    // fast zooming makes the focus drift (lens creeps down)
    if (!S.bump && !S.rev && !S.swap) {
      const over = Math.max(0, S.spinRate - 8);
      if (over > 0) S.fo = Math.min(2.8, S.fo + Math.pow(over, 1.25) * 0.035 * dt);
    }
    // the lens touches the slide
    if (!S.bump && S.fo >= 2.5) {
      S.bump = true; S.pending = Math.min(S.pending, 0); S.zv = Math.min(S.zv, 0); S.shake = 0.6;
      N.audio.bump();
      P.discover(S, 'bump', 1, 0.3);
    }
    if (S.bump && S.fo < 2.1) { S.bump = false; N.audio.open(); S.lastFix = t; }
    S.bumpA += ((S.bump ? 1 : 0) - S.bumpA) * (1 - Math.exp(-dt * 6));
    S.shake = Math.max(0, S.shake - dt * 1.4);
    // a little child who waits a long time gets help
    const idle = t - S.lastInput;
    if (idle > 14) {
      if (S.bump) S.fo -= dt * 0.25;
      else if (Math.abs(S.fo) > 0.02) { const s = Math.sign(S.fo); S.fo -= s * dt * 0.16; if (Math.sign(S.fo) !== s) S.fo = 0; }
      if (S.askew && idle > 18) { S.askew.k -= dt * 0.25; if (S.askew.k < 0.12) S.askew = null; }
      if (S.bulb !== 1 && idle > 18) { S.bulb = 1; S.bulbFix = 0; if (S.L < 0.2) S.L = 0.5; }
      if (S.L > 0.85 && idle > 18) S.L -= dt * 0.08;
      if (S.L < 0.15 && idle > 18) S.L += dt * 0.08;
    }
    if (S.focusLock > 0 && idle > 0.6) S.focusLock = 0;
    // bulb: heat, flicker, disco
    if (S.bulb === 1 && S.L > 0.9) S.heat += dt; else S.heat = Math.max(0, S.heat - dt * 0.7);
    S.flick = 1;
    if (S.heat > 3) {
      S.flick = 0.75 + 0.35 * Math.random();
      if (Math.random() < dt * 4) N.audio.buzz();
    }
    if (S.heat > 5.5) P.popBulb(S);
    S.popT += dt;
    S.disco = Math.max(0, S.disco - dt);
    S.bulbShine = Math.max(0, S.bulbShine - dt * 0.8);
    for (const k in P.fx) if (typeof P.fx[k] === 'number') P.fx[k] = Math.max(0, P.fx[k] - dt * 0.9);
    // fingerprint animation
    const f = S.finger;
    if (f) { f.t += dt; if (f.wipeT) f.wipeT = Math.max(0, f.wipeT - dt); }

    // ---- optics for this frame
    const o = P.o, w = P.eff(S);
    o.world = w;
    o.luminous = luminous(S, w);
    o.far = far(S, w);
    const Le = P.lightOut(S);
    o.E = Le / need(S, w);
    const bFo = smooth(0.08, 0.95, Math.abs(S.fo));
    o.blurFo = bFo;
    o.blur = Math.max(bFo, o.far * 0.85, S.bumpA * 0.8);
    let dark = o.luminous ? 0.5 * (1 - smooth(0.05, 0.55, o.E)) : 1 - smooth(0.12, 0.62, o.E);
    dark = Math.max(dark, o.far * 0.9, S.bumpA * 0.72);
    o.dark = dark;
    let w0 = 1.45, w1 = 2.0;
    if (o.luminous) { w0 = 1.22; w1 = 1.85; }
    const prismZone = w === 'sugar' && S.z > 2.2 && S.z < 6.8;
    if (prismZone) { w0 = 1.72; w1 = 2.1; }
    o.white = smooth(w0, w1, o.E) * (S.bulb === 1 ? 1 : 0);
    o.glow = o.luminous ? 0.12 + 0.5 * clamp((0.85 - o.E) / 0.85, 0, 1) : 0;
    o.prism = prismZone ? smooth(1.1, 1.38, o.E) * (1 - o.white) * (1 - bFo) : 0;
    o.rainbow = w === 'hair' ? smooth(1.05, 1.3, o.E) * (1 - o.white) * smooth(5.6, 6.6, S.z) : 0;
    // hidden focal planes
    const deepOk = S.world === 'leaf' && w === 'leaf' && S.ev.state === 0 ? smooth(2.4, 3.0, S.z) * (1 - smooth(5.0, 5.4, S.z)) : 0;
    o.deep = deepOk * (1 - smooth(0.2, 0.62, Math.abs(S.fo - 1.75)));
    o.surf = 1 - smooth(0.2, 0.62, Math.abs(S.fo + 1.75));
    o.disco = S.disco;

    // ---- discoveries that depend on how the view looks
    holdWhite = o.white > 0.85 ? holdWhite + dt : 0;
    holdDark = !o.luminous && o.dark > 0.85 && !S.bump && o.far < 0.5 ? holdDark + dt : 0;
    holdDeep = o.deep > 0.8 ? holdDeep + dt : 0;
    holdSurf = o.surf > 0.8 ? holdSurf + dt : 0;
    holdPrism = o.prism > 0.7 ? holdPrism + dt : 0;
    if (holdWhite > 1.0) { holdWhite = -99; P.discover(S, 'white', 1, 0); }
    if (holdDark > 1.2) { holdDark = -99; P.discover(S, 'dark', 1, 0); }
    if (holdDeep > 0.5) { holdDeep = -99; P.discover(S, 'pali', 2, 0); }
    if (holdSurf > 0.5) { holdSurf = -99; P.discover(S, 'dust', 2, 0); }
    if (holdPrism > 0.5) { holdPrism = -99; P.discover(S, 'prism', P.o.prism > 0.9 ? 2 : 1, 0); }
    if (o.white < 0.3 && holdWhite < 0) holdWhite = 0;
    if (o.dark < 0.3 && holdDark < 0) holdDark = 0;
    if (o.deep < 0.3 && holdDeep < 0) holdDeep = 0;
    if (o.surf < 0.3 && holdSurf < 0) holdSurf = 0;
    if (o.prism < 0.3 && holdPrism < 0) holdPrism = 0;
    if (o.far > 0.7 && !P.has('far')) P.discover(S, 'far', 1, 0);
    lastUp = t;
  };

  // ------------------------------------------------------------ album
  P.disc = {};
  let saved = null;
  function load() {
    try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { saved = null; }
    P.disc = (saved && saved.disc) || {};
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ v: 1, disc: P.disc })); } catch (e) { /* storage full or blocked: keep going */ }
  }
  P.has = (id) => !!P.disc[id];
  P.count = () => P.SLOTS.reduce((n, id) => n + (P.disc[id] ? 1 : 0), 0);
  const queue = [];
  P.flies = [];
  // record a discovery (or a better result for one already found)
  P.discover = function (S, id, g, delay) {
    const cur = P.disc[id];
    if (cur && cur.g >= g) return false;
    P.disc[id] = { g, img: cur ? cur.img : null, n: (cur ? cur.n : 0) + 1 };
    queue.push({ id, at: S.t + (delay || 0) });
    save();
    return true;
  };
  // grab a thumbnail of the view once the frame is drawn
  P.afterDraw = function (S, V, cv) {
    for (let k = queue.length - 1; k >= 0; k--) {
      const q = queue[k];
      if (S.t < q.at) continue;
      queue.splice(k, 1);
      const side = V.rEye * 1.3, sz = 112;
      const c = N.mkCanvas(sz, sz), g = c.getContext('2d');
      try {
        g.drawImage(cv, (V.cx - side / 2) * V.rs, (V.cy - side / 2) * V.rs, side * V.rs, side * V.rs, 0, 0, sz, sz);
        const d = P.disc[q.id];
        if (d) { d.img = c.toDataURL('image/jpeg', 0.72); save(); }
      } catch (e) { /* tainted or unsupported: keep the entry without a picture */ }
      P.flies.push({ c, t: 0, id: q.id, g: P.disc[q.id] ? P.disc[q.id].g : 1 });
      N.audio.photo();
    }
    for (let k = P.flies.length - 1; k >= 0; k--) if (P.flies[k].t > 1.3) P.flies.splice(k, 1);
  };
  // images for the album (decoded lazily)
  const imgCache = {};
  P.thumb = function (id) {
    const d = P.disc[id];
    if (!d || !d.img) return null;
    let im = imgCache[id];
    if (!im || im.src !== d.img) { im = new Image(); im.src = d.img; imgCache[id] = im; }
    return im.complete && im.naturalWidth ? im : null;
  };
  P.clearAlbum = function () { P.disc = {}; save(); };
})();
