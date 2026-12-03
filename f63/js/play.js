'use strict';
/* =========================================================
   f63 — 遊びのしくみ
   ・開く速さで結果が変わる：ていねい＝大成功／ふつう／はやい＝かたむく（いまいち）／はやすぎ＝紙がやぶれそう（失敗）
   ・失敗は直せる：やぶれ→テープ、かたむき→トンでまっすぐ、しわしわ→なでなで
   ・しかけごとの反応（どこ・何回・どんな間隔・どの順番で触るか）
   ・見つけた結果はスタンプとして保存（localStorage）
   ========================================================= */
const PLAY = (function () {
  const GREAT_V = 115, CROOK_V = 245, TEAR_V = 380;   // 見開きの開き角の速さ（度/秒）
  const SAVE_KEY = 'f63_popbook_v2';
  const STAMPS = ['great', 'crook', 'tear', 'crumple', 'half', 'stand', 'rev', 'spring', 'tough', 'windmill', 'fireworks', 'ship', 'whale', 'sand', 'snowman', 'head', 'deer', 'endGold', 'endTape', 'endRev'];
  const TAPE_COLS = ['#f7a8b8', '#9ee0c8', '#ffe08a', '#a8d8f7', '#cdb4f0', '#ffc59a'];
  const G = {
    save: { stamps: {}, stars: 0, tapes: 0, revs: 0, pcs: {} },
    sp: [], fx: [], fly: [], newStamp: {}, dirty: false, saveT: 0,
    run: { great: new Set(), repairs: 0 }, groundSnow: 0, disp: 0, last: null, pressing: null, hintIx: 0,
    events: [],
  };
  const rnd = Math.random;
  const pick = a => a[(rnd() * a.length) | 0];
  const now0 = () => performance.now() / 1000;

  /* ---------- 保存 ---------- */
  function load() {
    try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (s && s.stamps) G.save = Object.assign(G.save, s); } catch (e) { }
    for (const sp of BOOK.spreads) for (const pc of sp.pieces) {
      const d = G.save.pcs[pc.id]; if (!d) continue;
      const st = pc.st;
      if (d.tear) tearPiece(pc, 0, true, d.tearTilt, d.ripSide);
      if (d.tape) { st.tape = []; for (const t of d.tape) addStrip(pc, t, true); }
      if (st.tear) st.tapeCount = (st.tape || []).length;
      if (d.crumple) { st.crumple = d.crumple; pc.crArt = makeCrumple(pc); }
      if (d.lit) { st.lit = 1; tg(st, 'lit', 1); }
      if (d.off) { st.off = 1; st.back = 0; }
      if (d.headOff) { st.headOff = 1; st.roll = 0.16; st.back = 0; }
      if (d.scale) { st.scale = d.scale; tg(st, 'scale', d.scale); }
      if (d.squash !== undefined) { st.squash = d.squash; tg(st, 'squash', d.squash); }
      if (d.on) { st.on = 1; tg(st, 'on', 1); }
    }
    buildCover();
  }
  function persist(pc) {
    const st = pc.st, d = {};
    if (st.tear) { d.tear = 1; d.tearTilt = st.tearTilt; d.ripSide = st.ripSide; }
    if (st.tape && st.tape.length) d.tape = st.tape.map(t => t.p);
    if (st.crumple > 0.02) d.crumple = +st.crumple.toFixed(2);
    if (st.tg && st.tg.lit) d.lit = 1;
    if (st.off) d.off = 1;
    if (st.headOff) d.headOff = 1;
    if (st.tg && st.tg.scale && st.tg.scale !== 1) d.scale = st.tg.scale;
    if (st.tg && st.tg.squash !== undefined && st.tg.squash < 1) d.squash = st.tg.squash;
    if (st.tg && st.tg.on) d.on = 1;
    if (Object.keys(d).length) G.save.pcs[pc.id] = d; else delete G.save.pcs[pc.id];
    G.dirty = true;
  }
  function flush() {
    if (!G.dirty) return; G.dirty = false;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(G.save)); } catch (e) { }
  }
  function stamp(id, at) {
    ev(id, at);
    if (G.save.stamps[id]) return false;
    G.save.stamps[id] = Date.now(); G.newStamp[id] = now0(); G.dirty = true;
    setTimeout(auPon, 250);
    return true;
  }
  function ev(name, at) { G.events.push({ name, t: +now0().toFixed(2) }); if (G.events.length > 60) G.events.shift(); }

  /* ---------- 小さな道具 ---------- */
  function tg(st, key, v) { (st.tg || (st.tg = {}))[key] = v; if (st[key] === undefined) st[key] = key === 'scale' || key === 'squash' ? 1 : 0; }
  const RATE = { lit: 7, glow: 1.6, bonus: 3.2, stand: 8, press: 12, scale: 4, squash: 5, dive: 5, on: 5, back: 2.6 };
  function spanAt(outl, v) {
    let lo = 1e9, hi = -1e9;
    for (const q of outl) for (let i = 0, n = q.length; i < n; i++) {
      const a = q[i], b = q[(i + 1) % n];
      if ((a[1] - v) * (b[1] - v) <= 0 && a[1] !== b[1]) { const x = a[0] + (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]); if (x < lo) lo = x; if (x > hi) hi = x; }
    }
    return lo < hi ? [lo, hi] : null;
  }
  function ripV(pc) { const b = pc.bounds; return b[1] + (b[3] - b[1]) * 0.42; }
  function pieceH(pc) { return pc.bounds[3] - pc.bounds[1]; }
  function visibleSpreads() { const out = []; for (let k = 0; k < BOOK.spreads.length; k++) if (BOOK.theta[k] > 1.2) out.push(k); return out; }
  function curSpread() {
    if (BOOK.mv) { let best = -1, bt = 0; for (let k = 0; k < BOOK.spreads.length; k++) if (BOOK.theta[k] > bt) { bt = BOOK.theta[k]; best = k; } return best; }
    const k = BOOK.split - 1; return k >= 0 && k < BOOK.spreads.length ? k : -1;
  }
  function findKind(k, kind) { const sp = BOOK.spreads[k]; return sp ? sp.pieces.filter(p => p.kind === kind) : []; }
  function damaged(pc) { const st = pc.st; return !!(st.tear || st.crook || st.crumple > 0.02); }
  function spreadDamaged(k) { return BOOK.spreads[k].pieces.some(damaged); }
  function anyDamage() { return BOOK.spreads.some((sp, k) => spreadDamaged(k)); }
  function wobble(pc, a, f, tau) { pc.wob = { t: now0(), a: a || 10, f: f || 2.6, p: 0, tau: tau || 0.32 }; }
  function hop(pc, h, d) { pc.st.hopT = now0(); pc.st.hopH = h || 0.05; pc.st.hopD = d || 0.45; }
  function recentTaps(pc, win) { const t = now0(); pc.taps = (pc.taps || []).filter(x => t - x < win); return pc.taps.length; }
  function slideTo(pc, dx, dy, dur, then) { const st = pc.st; st.sl = { x0: st.dx || 0, y0: st.dy || 0, x1: dx, y1: dy, t0: now0(), dur, then }; }

  /* ---------- 重ね絵（やぶれ・しわ・テープ） ---------- */
  function makeRip(pc, side) {
    const a = new Art(), v = ripV(pc), sp = spanAt(pc.outl, v) || [pc.bounds[0], pc.bounds[2]];
    const w = sp[1] - sp[0], len = w * 0.58, edge = side > 0 ? sp[1] : sp[0];
    const pts = []; const n = Math.max(4, Math.round(len / 0.012));
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push([edge - side * len * t, v + (i % 2 ? 0.007 : -0.005) * (1 - t * 0.5)]); }
    a.fill('#3a2a1a88', S.poly(edge + side * 0.003, v + 0.02, edge - side * 0.05, v + 0.001, edge + side * 0.003, v - 0.017));
    a.line('#3a2a1a70', 0.007, [pts.map(([x, y]) => [x, y - 0.005])]);
    a.line('#fffaf0', 0.009, [pts]);
    return a.compile();
  }
  function makeCrumple(pc) {
    const a = new Art(), b = pc.bounds, h = b[3] - b[1];
    const dark = [], light = [];
    const r = RNG(pc.i * 13 + pc.k * 7 + 1);
    for (const f of [0.16, 0.34, 0.52, 0.7, 0.86]) {
      const v = b[1] + h * f, sp = spanAt(pc.outl, v); if (!sp) continue;
      const x0 = sp[0] + 0.008, x1 = sp[1] - 0.008; if (x1 - x0 < 0.02) continue;
      const n = Math.max(3, Math.round((x1 - x0) / 0.022)); const L = [];
      for (let i = 0; i <= n; i++) L.push([lerp(x0, x1, i / n), v + (r() - 0.5) * 0.022]);
      dark.push(L); light.push(L.map(([x, y]) => [x, y + 0.004]));
    }
    a.line('#3a2a1a55', 0.0045, dark);
    a.line('#ffffff66', 0.003, light);
    return a.compile();
  }
  // テープ1枚。p = [s, v, ang, colorIdx, pattern]
  function stripArt(pc, p) {
    const [s0, v0, ang, ci, pat] = p;
    const a = new Art(), L = clamp(pieceH(pc) * 0.38, 0.06, 0.11), w = 0.034;
    const shape = [];
    const teeth = 4;
    for (let i = 0; i <= teeth; i++) shape.push([-w / 2 + w * i / teeth, -L / 2 + (i % 2 ? 0.004 : 0)]);
    for (let i = 0; i <= teeth; i++) shape.push([w / 2 - w * i / teeth, L / 2 - (i % 2 ? 0.004 : 0)]);
    const T = q => S.tf(q, s0, v0, 1, 1, ang);
    const col = TAPE_COLS[ci % TAPE_COLS.length];
    a.fill(col + 'dd', T(shape));
    if (pat === 0) { const L2 = []; for (let y = -L / 2 + 0.01; y < L / 2 - 0.006; y += 0.014) L2.push([[-w / 2, y], [w / 2, y + 0.012]]); a.line('#ffffffaa', 0.004, L2.map(T)); }
    else if (pat === 1) { const d = []; for (let y = -L / 2 + 0.012; y < L / 2 - 0.006; y += 0.016) d.push(S.circ((Math.round(y * 100) % 2 ? -1 : 1) * w * 0.2, y, 0.0045, 6)); a.fill('#ffffffcc', d.map(T)); }
    else { const d = []; for (let y = -L / 2 + 0.016; y < L / 2 - 0.01; y += 0.028) d.push(S.star(0, y, 0.009, 0.004, 5)); a.fill('#fff6d0', d.map(T)); }
    a.line('#ffffff70', 0.003, [T([[-w / 2 + 0.002, -L / 2 + 0.004], [-w / 2 + 0.002, L / 2 - 0.004]])]);
    return a.compile();
  }
  function addStrip(pc, p, silent) {
    const st = pc.st; st.tape = st.tape || [];
    st.tape.push({ p, art: stripArt(pc, p) });
  }
  function nextStripParams(pc, neat) {
    const st = pc.st, n = (st.tape || []).length, v = ripV(pc), side = st.ripSide || 1;
    const sp = spanAt(pc.outl, v) || [pc.bounds[0], pc.bounds[2]];
    const w = sp[1] - sp[0];
    const edge = side > 0 ? sp[1] : sp[0];
    const s = clamp(edge - side * (0.022 + (n % 4) * Math.max(0.03, w * 0.18)), sp[0] + 0.015, sp[1] - 0.015);
    const ang = neat ? (rnd() - 0.5) * 0.25 : (rnd() - 0.5) * 1.3;
    return [+s.toFixed(4), +(v + (rnd() - 0.5) * 0.01).toFixed(4), +ang.toFixed(3), (rnd() * TAPE_COLS.length) | 0, (rnd() * 3) | 0];
  }

  /* ---------- こわれる・なおる ---------- */
  function tearPiece(pc, now, silent, tilt, side) {
    const st = pc.st;
    st.tear = 1; st.crook = null;
    st.ripSide = side || (rnd() < 0.5 ? -1 : 1);
    st.tearTilt = tilt !== undefined ? tilt : (rnd() < 0.5 ? -1 : 1) * (12 + rnd() * 7);
    pc.ripArt = makeRip(pc, st.ripSide);
    if (!silent) {
      auRip(); persist(pc); ev('tear:' + pc.kind);
      const p = pcPoint(pc, 0, ripV(pc));
      if (p) for (let i = 0; i < 7; i++) fx('bit', p, [(rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.2, 0.2 + rnd() * 0.3], { life: 1.2, g: 0.9, size: 0.008 });
    }
  }
  function crookPiece(pc) {
    const st = pc.st;
    st.crook = [(rnd() < 0.5 ? -1 : 1) * (5 + rnd() * 7), (rnd() < 0.5 ? -1 : 1) * (15 + rnd() * 8)];
    ev('crook:' + pc.kind);
  }
  function fixedOne(pc, kind) {
    G.run.repairs++;
    persist(pc);
    const k = pc.k;
    if (!spreadDamaged(k)) {
      // ぜんぶ直った
      setTimeout(() => auChime(k), 200);
      const c = pcPoint(pc, 0, pieceH(pc) * 0.6);
      if (c) burst(c, 14, 'spark');
      ev('allfixed:' + k);
    }
  }
  function applyTape(pc, neat) {
    const st = pc.st;
    addStrip(pc, nextStripParams(pc, neat));
    auTape();
    const p = pcPoint(pc, 0, ripV(pc)); if (p) burst(p, 5, 'spark', 0.25);
    wobble(pc, 4, 3);
    const need = neat ? 1 : 2;
    st.tapeCount = (st.tapeCount || 0) + 1;
    if (st.tear && st.tapeCount >= need) {
      st.tear = 0; st.tapeCount = 0;
      setTimeout(() => { auBoing(); wobble(pc, 16, 2.4, 0.4); }, 160);
      stamp('tear', p); fixedOne(pc, 'tape');
    } else persist(pc);
  }
  function smoothOut(pc, amt) {
    const st = pc.st; if (!(st.crumple > 0)) return;
    const before = st.crumple;
    st.crumple = Math.max(0, st.crumple - amt);
    if (Math.floor(before * 8) !== Math.floor(st.crumple * 8)) { auSqueak(); const p = pcPoint(pc, (rnd() - 0.5) * 0.08, pieceH(pc) * (0.3 + rnd() * 0.5)); if (p) fx('spark', p, [0, 0, 0.15], { life: 0.6, size: 0.012 }); }
    if (st.crumple <= 0.02) {
      st.crumple = 0; pc.crArt = null;
      auBoing(); wobble(pc, 14, 2.6);
      stamp('crumple'); fixedOne(pc, 'rub');
    } else persist(pc);
  }

  /* ---------- パーティクル（世界座標） ---------- */
  function fx(type, p, v, o) {
    if (G.fx.length > 420) G.fx.shift();
    o = o || {};
    G.fx.push({ type, p: p.slice(), v: v.slice(), age: 0, life: o.life || 1, g: o.g || 0, size: o.size || 0.01, col: o.col, rot: rnd() * 6, vr: (rnd() - 0.5) * 8, floor: o.floor, drag: o.drag || 0 });
  }
  function burst(p, n, type, sp, cols) {
    sp = sp || 0.5;
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283, e = rnd() * 1.2;
      fx(type, p, [Math.cos(a) * Math.cos(e) * sp, Math.sin(a) * Math.cos(e) * sp * 0.6, Math.sin(e) * sp + 0.1], { life: 0.8 + rnd() * 0.6, g: 0.3, size: 0.011 + rnd() * 0.008, col: cols ? pick(cols) : undefined, drag: 1.2 });
    }
  }
  function stepFX(dt) {
    const L = G.fx;
    for (let i = L.length - 1; i >= 0; i--) {
      const f = L[i];
      f.age += dt;
      if (f.age > f.life) { L.splice(i, 1); continue; }
      if (f.drag) { const k = Math.exp(-f.drag * dt); f.v[0] *= k; f.v[1] *= k; f.v[2] *= k; }
      f.v[2] -= f.g * dt;
      f.p[0] += f.v[0] * dt; f.p[1] += f.v[1] * dt; f.p[2] += f.v[2] * dt;
      if (f.floor !== undefined && f.p[2] < f.floor) { f.p[2] = f.floor; f.v[2] = -f.v[2] * 0.3; f.v[0] *= 0.5; f.v[1] *= 0.5; }
      f.rot += f.vr * dt;
    }
  }
  function heartPath(c, x, y, r) {
    c.moveTo(x, y + r * 0.9);
    c.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.7, y - r * 1.3, x, y - r * 0.45);
    c.bezierCurveTo(x + r * 0.7, y - r * 1.3, x + r * 1.6, y - r * 0.2, x, y + r * 0.9);
  }
  function starPath(c, x, y, r, k, rot) {
    k = k || 4;
    for (let i = 0; i < k * 2; i++) { const rr = i % 2 ? r * 0.38 : r, a = rot + i * Math.PI / k; if (i) c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else c.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    c.closePath();
  }
  // こわれた紙のまわりに、やさしく光る輪（「ここをなおしてね」）
  function drawNeeds(ctx, now) {
    if (BOOK.mv && !BOOK.half) return;
    const k = curSpread(); if (k < 0) return;
    const sc = R.dpr * R.k;
    for (const pc of BOOK.spreads[k].pieces) {
      const st = pc.st;
      let rgb = null;
      if (st.tear) rgb = '255,150,175'; else if (st.crook) rgb = '255,226,122'; else if (st.crumple > 0.02) rgb = '160,215,255';
      if (!rgb || !pc.fr) continue;
      const c = pcPoint(pc, 0, pieceH(pc) * 0.45); if (!c) continue;
      const s = proj(c), w = Math.max(pc.bounds[2] - pc.bounds[0], pieceH(pc));
      const r = Math.max(22 * sc, w * 0.62 * cam.F / s[2]);
      const u = (now * 0.9 + pc.i * 0.13) % 1;
      ctx.save();
      ctx.lineWidth = 3 * sc; ctx.strokeStyle = 'rgba(' + rgb + ',' + (0.75 * (1 - u)) + ')';
      ctx.beginPath(); ctx.arc(s[0], s[1], r * (0.85 + u * 0.35), 0, 6.283); ctx.stroke();
      ctx.lineWidth = 2 * sc; ctx.strokeStyle = 'rgba(' + rgb + ',0.35)'; ctx.setLineDash([6 * sc, 7 * sc]); ctx.lineDashOffset = -now * 20 * sc;
      ctx.beginPath(); ctx.arc(s[0], s[1], r, 0, 6.283); ctx.stroke();
      ctx.restore();
    }
  }
  function drawFX(ctx, now) {
    drawNeeds(ctx, now);
    // 灯台・ランタンのひかり
    for (const k of visibleSpreads()) for (const pc of BOOK.spreads[k].pieces) {
      const st = pc.st;
      if (!(st.on > 0.02) || !pc.fr) continue;
      if (pc.kind === 'lighthouse') drawBeam(ctx, pc, now, st.on * smooth(60, 150, BOOK.theta[k]));
      if (pc.kind === 'lantern') drawGlow(ctx, pcPoint(pc, 0, 0.19), 0.12, st.on * smooth(100, 170, BOOK.theta[k]), '255,214,110');
    }
    const L = G.fx; if (!L.length) return;
    ctx.save();
    for (const f of L) {
      const s = proj(f.p); if (s[2] < 0.1) continue;
      const px = cam.F / s[2], r = Math.max(1, f.size * px);
      const u = f.age / f.life, al = u < 0.15 ? u / 0.15 : 1 - smooth(0.6, 1, u);
      ctx.globalAlpha = al;
      ctx.beginPath();
      switch (f.type) {
        case 'spark': ctx.fillStyle = f.col || '#ffe27a'; starPath(ctx, s[0], s[1], r * 1.4, 4, f.rot); ctx.fill(); break;
        case 'drop': ctx.fillStyle = f.col || '#bfe6ff'; ctx.arc(s[0], s[1], r, 0, 6.283); ctx.fill(); break;
        case 'smoke': ctx.globalAlpha = al * 0.55; ctx.fillStyle = '#dfe4ee'; ctx.arc(s[0], s[1], r * (1 + u * 2.2), 0, 6.283); ctx.fill(); break;
        case 'snow': ctx.fillStyle = '#ffffff'; ctx.arc(s[0], s[1], r, 0, 6.283); ctx.fill(); break;
        case 'conf': ctx.translate(s[0], s[1]); ctx.rotate(f.rot); ctx.fillStyle = f.col || '#f7a8b8'; ctx.fillRect(-r, -r * 0.5, r * 2, r); ctx.setTransform(1, 0, 0, 1, 0, 0); break;
        case 'heart': ctx.fillStyle = f.col || '#ff8fa8'; heartPath(ctx, s[0], s[1], r * 1.3); ctx.fill(); break;
        case 'leaf': ctx.fillStyle = f.col || '#6cae4f'; ctx.ellipse(s[0], s[1], r * 1.3, r * 0.6, f.rot, 0, 6.283); ctx.fill(); break;
        case 'apple': ctx.fillStyle = f.col || '#e8534a'; ctx.arc(s[0], s[1], r, 0, 6.283); ctx.fill(); break;
        case 'bit': ctx.translate(s[0], s[1]); ctx.rotate(f.rot); ctx.fillStyle = '#fffaf0'; ctx.fillRect(-r, -r * 0.6, r * 2, r * 1.2); ctx.setTransform(1, 0, 0, 1, 0, 0); break;
        case 'sand': ctx.fillStyle = f.col || '#e2c68e'; ctx.arc(s[0], s[1], r, 0, 6.283); ctx.fill(); break;
        case 'fw': ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = f.col || '#ffd36a'; ctx.arc(s[0], s[1], r, 0, 6.283); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; break;
        case 'meteor': {
          const t = proj([f.p[0] - f.v[0] * 0.12, f.p[1] - f.v[1] * 0.12, f.p[2] - f.v[2] * 0.12]);
          ctx.strokeStyle = '#fff6c8'; ctx.lineWidth = r; ctx.moveTo(t[0], t[1]); ctx.lineTo(s[0], s[1]); ctx.stroke();
          ctx.beginPath(); ctx.fillStyle = '#ffffff'; ctx.arc(s[0], s[1], r * 1.2, 0, 6.283); ctx.fill(); break;
        }
        case 'bird': {
          const w = Math.sin(f.age * 14) * 0.6;
          ctx.strokeStyle = f.col || '#4b5d72'; ctx.lineWidth = Math.max(1, r * 0.35);
          ctx.moveTo(s[0] - r * 2, s[1] - r * w); ctx.quadraticCurveTo(s[0] - r, s[1] - r * 0.6, s[0], s[1]); ctx.quadraticCurveTo(s[0] + r, s[1] - r * 0.6, s[0] + r * 2, s[1] - r * w); ctx.stroke(); break;
        }
      }
    }
    ctx.restore();
  }
  function drawGlow(ctx, p, rad, a, rgb) {
    if (!p || a <= 0.01) return;
    const s = proj(p), r = rad * cam.F / s[2];
    const g = ctx.createRadialGradient(s[0], s[1], 0, s[0], s[1], r);
    g.addColorStop(0, 'rgba(' + rgb + ',' + (0.55 * a) + ')'); g.addColorStop(0.35, 'rgba(' + rgb + ',' + (0.22 * a) + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(s[0] - r, s[1] - r, r * 2, r * 2); ctx.restore();
  }
  function drawBeam(ctx, pc, now, a) {
    const L = pcPoint(pc, 0, 0.517); if (!L || a <= 0.01) return;
    drawGlow(ctx, L, 0.2, a, '255,236,150');
    const s = proj(L);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const off of [0, Math.PI]) {
      const an = now * 1.3 + off;
      const d = [Math.cos(an), Math.sin(an) * 0.6, 0];
      const e1 = proj(vadd(L, [d[0] * 0.9 - d[1] * 0.12, d[1] * 0.9 + d[0] * 0.12, 0.02])), e2 = proj(vadd(L, [d[0] * 0.9 + d[1] * 0.12, d[1] * 0.9 - d[0] * 0.12, 0.02]));
      const front = 0.45 + 0.55 * Math.max(0, -Math.sin(an));
      const g = ctx.createLinearGradient(s[0], s[1], (e1[0] + e2[0]) / 2, (e1[1] + e2[1]) / 2);
      g.addColorStop(0, 'rgba(255,240,170,' + (0.42 * a * front) + ')'); g.addColorStop(1, 'rgba(255,240,170,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(e1[0], e1[1]); ctx.lineTo(e2[0], e2[1]); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  /* ---------- 開く速さの判定 ---------- */
  function newOp() { return { vmax: 0, inWin: false, tore: 0, crooked: 0, tough: 0, last: 0, done: false }; }
  function trackOpen(dt, now) {
    const nS = BOOK.spreads.length;
    for (let k = 0; k < nS; k++) {
      const T = G.sp[k] || (G.sp[k] = { prev: BOOK.theta[k], ema: 0, op: newOp(), maxTh: 0 });
      const th = BOOK.theta[k];
      const v = dt > 0 ? (th - T.prev) / dt : 0; T.prev = th;
      T.ema += (v - T.ema) * (1 - Math.exp(-dt / 0.09));
      if (th > T.maxTh) T.maxTh = th;
      if (th >= 96 && th <= 172 && v > 0) {
        T.op.inWin = true;
        if (T.ema > T.op.vmax) T.op.vmax = T.ema;
        damageCheck(k, T, th, now);
      }
      if (th < 20 && T.maxTh > 60) { onClosed(k); T.maxTh = th; T.op = newOp(); }
    }
  }
  function damageCheck(k, T, th, now) {
    const op = T.op, e = T.ema;
    if (now - op.last < 0.1) return;
    const cand = BOOK.spreads[k].pieces.filter(p => p.type === 'f' && !p.bonus && th >= p.t0 - 2 && !p.st.tear);
    if (!cand.length) return;
    if (e > TEAR_V) {
      const allow = e > TEAR_V * 1.5 ? 3 : e > TEAR_V * 1.2 ? 2 : 1;
      if (op.tore + op.tough >= allow) return;
      op.last = now;
      // 大きい紙・手前の紙ほどやぶれやすい（見てわかるように）。テープで直した紙はねらわれやすいが…
      const taped = p => !!(p.st.tape && p.st.tape.length);
      const wt = p => pieceH(p) * (p.bounds[2] - p.bounds[0]) * (p.y < 0 ? 4 : p.y < 0.25 ? 1.5 : 0.3) * (taped(p) ? 3 : 1);
      let tot = 0; for (const p of cand) tot += wt(p);
      let r = rnd() * tot, sel = cand[0];
      for (const p of cand) { r -= wt(p); if (r <= 0) { sel = p; break; } }
      if (taped(sel)) {
        // …テープで補強した紙はやぶれない（「ぺちっ」と耐えてキラッ）
        op.tough++; wobble(sel, 8, 4); auPat();
        const c = pcPoint(sel, 0, ripV(sel)); if (c) burst(c, 6, 'spark', 0.3, ['#ffe27a', '#ffffff']);
        ev('tough:' + sel.kind); stamp('tough', c); return;
      }
      tearPiece(sel, now); op.tore++;
    } else if (e > CROOK_V && op.tore === 0) {
      const allow = e > CROOK_V * 1.3 ? 2 : 1;
      if (op.crooked >= allow) return;
      const c2 = cand.filter(p => !p.st.crook);
      if (!c2.length) return;
      const front = c2.filter(p => p.y < 0.25);
      op.last = now; crookPiece(pick(front.length ? front : c2)); op.crooked++;
    }
  }
  function onLanded(k, now) {
    const T = G.sp[k]; if (!T || T.op.done) return null;
    const op = T.op; op.done = true;
    let q = 'normal';
    if (op.tore) q = 'tear';
    else if (op.crooked) q = 'crook';
    else if (op.inWin && op.vmax < GREAT_V) q = 'great';
    G.last = { k, q, vmax: Math.round(op.vmax), rev: BOOK.rev };
    ev('open:' + k + ':' + q);
    const ctr = spreadCenter(k);
    if (q === 'great') {
      G.run.great.add(k);
      for (const pc of BOOK.spreads[k].pieces) { if (pc.glowL) tg(pc.st, 'glow', 1); if (pc.bonus) { tg(pc.st, 'bonus', 1); pc.st.jumpT = now + 1 + rnd(); } }
      if (ctr) { burst(vadd(ctr, [0, 0.1, 0.4]), 34, 'spark', 0.8, ['#ffe27a', '#fff3b8', '#ffd0e0']); }
      setTimeout(auSparkle, 100); setTimeout(() => auChime(k), 450);
      if (k === 0) for (let i = 0; i < 5; i++) setTimeout(() => bird(k), 600 + i * 260);
      if (k === 2) for (let i = 0; i < 3; i++) setTimeout(() => meteor(k), 900 + i * 900);
      stamp('great', ctr);
    } else if (q === 'normal') setTimeout(() => auChime(k), 120);
    else if (q === 'crook') { auBoop(300); setTimeout(() => auBoop(260), 140); }
    if (BOOK.rev) { setTimeout(auBoing, 300); stamp('rev', ctr); }
    return q;
  }
  function onClosed(k) {
    let crumpled = 0;
    for (const pc of BOOK.spreads[k].pieces) {
      const st = pc.st;
      if (st.crook) { st.crook = null; st.crumple = 1; pc.crArt = makeCrumple(pc); crumpled++; persist(pc); }
      if (st.tg) { if (st.tg.glow) st.tg.glow = 0; if (st.tg.bonus) st.tg.bonus = 0; if (st.tg.stand) st.tg.stand = 0; }
      st.glow = 0; st.bonus = 0; st.stand = 0;
    }
    if (crumpled) { auCrumble(); ev('crumple:' + k + ':' + crumpled); }
  }
  function spreadCenter(k) {
    const F = BOOK.frames, Lb = F[k], Rb = F[k + 1];
    if (!Lb || !Rb) return null;
    return vscl(vadd(Lb.back, Rb.front), 0.5);
  }

  /* ---------- 状態のアニメーション ---------- */
  function stepPieces(dt, now) {
    for (const sp of BOOK.spreads) for (const pc of sp.pieces) {
      const st = pc.st;
      if (st.tg) for (const key in st.tg) {
        const t = st.tg[key], r = RATE[key] || 5;
        if (st[key] === undefined) st[key] = 0;
        st[key] += (t - st[key]) * (1 - Math.exp(-dt * r));
        if (Math.abs(st[key] - t) < 0.002) st[key] = t;
      }
      if (st.hopT !== undefined) { const u = (now - st.hopT) / st.hopD; st.hop = u >= 0 && u < 1 ? Math.sin(u * Math.PI) * st.hopH : 0; if (u >= 1) st.hopT = undefined; }
      if (st.twT !== undefined) { const u = (now - st.twT) / 0.75; st.twirl = u < 1 ? easeInOut(clamp(u, 0, 1)) : 0; if (u >= 1) st.twT = undefined; }
      if (st.rockA) { st.rockA *= Math.exp(-dt / 1.6); if (Math.abs(st.rockA) < 0.2) st.rockA = 0; }
      if (st.shake) { st.shake *= Math.exp(-dt / 0.25); if (st.shake < 0.02) st.shake = 0; }
      if (st.spin) { st.ang = (st.ang || 0) + st.spin * dt; st.spin *= Math.exp(-dt / 2.4); if (st.spin < 0.05) st.spin = 0; }
      if (st.sl) {
        const u = clamp((now - st.sl.t0) / st.sl.dur, 0, 1), e = easeInOut(u);
        st.dx = lerp(st.sl.x0, st.sl.x1, e); st.dy = lerp(st.sl.y0, st.sl.y1, e);
        if (u >= 1) { const f = st.sl.then; st.sl = null; if (f) f(); }
      }
      if (st.snow !== undefined && st.snow < 1) st.snow = Math.min(1, st.snow + dt / 28);
      if (st.backAnim) { st.back = Math.min(1, (st.back || 0) + dt * 2.2); if (st.back >= 1) { st.backAnim = 0; st.back = 0; if (pc.kind === 'windmill') { st.off = 0; st.ang = 0; } else { st.headOff = 0; st.roll = 0; } auPat(); wobble(pc, 10, 3); persist(pc); fixedOne(pc, 'part'); } }
      if (st.rollV) { st.roll = (st.roll || 0) + st.rollV * dt; st.rollV *= Math.exp(-dt / 0.5); if (Math.abs(st.rollV) < 0.01) st.rollV = 0; }
      if (st.diveT !== undefined) { const u = now - st.diveT; tg(st, 'dive', u < 1.4 ? 1 : 0); if (u > 1.4 && !st.diveSplash) { st.diveSplash = 1; auSplash(true); const p = pcPoint(pc, 0, 0.05); if (p) for (let i = 0; i < 22; i++) fx('drop', p, [(rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.3, 0.5 + rnd() * 0.5], { life: 1.1, g: 1.6, size: 0.01 }); } if (u > 2.2) { st.diveT = undefined; st.diveSplash = 0; } }
      // ごほうびのイルカはときどき跳ねる
      if (pc.bonus && st.bonus > 0.9 && st.jumpT && now > st.jumpT) { hop(pc, 0.09, 0.7); wobble(pc, 14, 1.6, 0.5); st.jumpT = now + 2.2 + rnd() * 2; const p = pcPoint(pc, 0, 0.01); if (p) for (let i = 0; i < 8; i++) fx('drop', p, [(rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.2, 0.4 + rnd() * 0.3], { life: 0.9, g: 1.4, size: 0.008 }); }
    }
  }

  /* ---------- しかけごとの反応 ---------- */
  function bird(k) {
    const c = spreadCenter(k); if (!c) return;
    const y = c[1] + 0.45 + rnd() * 0.1, z = c[2] + 0.45 + rnd() * 0.2, dir = rnd() < 0.5 ? -1 : 1;
    fx('bird', [c[0] - dir * 1.1, y, z], [dir * (0.5 + rnd() * 0.2), 0, 0.03], { life: 4.5, size: 0.016, col: k === 1 ? '#5a4a6a' : '#4b5d72' });
  }
  function meteor(k) {
    const c = spreadCenter(k); if (!c) return;
    const x = c[0] + (rnd() - 0.2) * 0.8;
    fx('meteor', [x, c[1] + 0.55, c[2] + 0.75], [-0.9 - rnd() * 0.4, 0, -0.35], { life: 0.9, size: 0.006 });
    setTimeout(() => auTone('sine', 2200, 1400, 0.4, 0.03), 50);
  }
  function fireworks(k) {
    const keep = findKind(k, 'keep')[0];
    const base = keep && pcPoint(keep, 0, 0.8);
    if (!base) return;
    const cols = [['#ff8fa8', '#ffd0e0'], ['#ffd36a', '#fff3b8'], ['#8fd3ff', '#d6f0ff'], ['#b6f08a', '#e6ffd0'], ['#cdb4f0', '#f0e4ff']];
    for (let i = 0; i < 6; i++) setTimeout(() => {
      const p = vadd(base, [(rnd() - 0.5) * 1.0, 0.05 + rnd() * 0.1, 0.15 + rnd() * 0.3]);
      const c = pick(cols);
      for (let j = 0; j < 26; j++) { const a = j / 26 * 6.283; fx('fw', p, [Math.cos(a) * 0.38, 0, Math.sin(a) * 0.38], { life: 1.2, g: 0.25, size: 0.009, col: c[j % 2], drag: 1.5 }); }
      auFirework();
    }, i * 380);
  }
  function tapPiece(fc, info) {
    const pc = fc.pc, st = pc.st, now = now0();
    info = info || {};
    const prevT = pc.taps && pc.taps.length ? pc.taps[pc.taps.length - 1] : -9;
    const gap = now - prevT;   // 前にこのしかけをトンしてからの間隔
    (pc.taps || (pc.taps = [])).push(now);
    const n = recentTaps(pc, 1.6);
    const at = pcPoint(pc, 0, pieceH(pc) * 0.6);
    ev('tap:' + pc.kind + ':' + n);
    // ---- まず「直す」
    if (st.tear) { sendTape(pc, gap > 0.35); return gap > 0.35 ? 'tape' : 'tape-messy'; }
    if (st.crumple > 0.02) { smoothOut(pc, 0.34); return 'iron'; }
    if (st.crook) {
      st.crook = null; auBoing(); wobble(pc, 14, 2.8);
      if (at) burst(at, 6, 'spark', 0.3);
      stamp('crook', at); fixedOne(pc, 'straight'); return 'straight';
    }
    if (fc.part === 'blades' && st.off) { st.backAnim = 1; st.back = 0; auWhoosh(0.5, 0.2); return 'blades-back'; }
    if (fc.part === 'head' && st.headOff) { st.backAnim = 1; st.back = 0; auBoop(400); return 'head-back'; }
    // ---- 途中で止めた本：起きかけの紙をトンとすると、その紙だけ立つ
    if (info.held && pc.type === 'f' && (pc.psi || 0) < pc.lean * D2R * 0.9 && !(st.stand > 0.9)) {
      tg(st, 'stand', 1); st.stand = Math.max(st.stand || 0, 0.05); auPop(0.25); auBoop(600); wobble(pc, 10, 3);
      stamp('stand', at); return 'stand';
    }
    switch (pc.kind) {
      case 'house': {
        const on = !(st.tg && st.tg.lit);
        tg(st, 'lit', on ? 1 : 0); auClick(on); wobble(pc, 4, 3); persist(pc);
        const hs = findKind(pc.k, 'house');
        if (on && hs.every(h => h.st.tg && h.st.tg.lit)) { setTimeout(() => fireworks(pc.k), 300); stamp('fireworks', at); return 'fireworks'; }
        return on ? 'light-on' : 'light-off';
      }
      case 'windmill': {
        if (st.off) { st.backAnim = 1; st.back = 0; auWhoosh(0.5, 0.2); return 'blades-back'; }
        st.spin = (st.spin || 0) + 6.5;
        auWhoosh(0.35, 0.12);
        if (st.spin > 27) {
          // まわしすぎ：羽がぽーんと外れて台紙に落ちる
          st.off = 1; st.back = 0; st.spin = 0; st.ang = 0;
          auBoop(700); setTimeout(() => auThump(0.25), 380);
          const p = pcPoint(pc, 0, 0.245); if (p) burst(p, 8, 'bit', 0.4);
          persist(pc); stamp('windmill', p); return 'blades-off';
        }
        return n >= 3 ? 'spin-fast' : 'spin';
      }
      case 'tree': case 'bush': case 'palm': {
        wobble(pc, 12, 3.2); auNoise(0.25, 0.08, 'bandpass', 1800, 900, 1);
        const top = pcPoint(pc, 0, pieceH(pc) * 0.7);
        if (top) for (let i = 0; i < (pc.kind === 'bush' ? 5 : 6); i++) fx(pc.kind === 'bush' ? 'heart' : 'leaf', vadd(top, [(rnd() - 0.5) * 0.08, 0, 0]), [(rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.1, 0.05 + rnd() * 0.1], { life: 1.6, g: 0.15, size: 0.009, col: pc.kind === 'bush' ? '#ffb0c4' : undefined, drag: 1 });
        if ((pc.fruit || pc.kind === 'palm') && top) fx('apple', top, [(rnd() - 0.5) * 0.1, -0.05, 0.1], { life: 2.2, g: 1.2, size: 0.011, col: pc.kind === 'palm' ? '#6b4a30' : '#e8534a', floor: top[2] - pieceH(pc) * 0.65 });
        return 'shake';
      }
      case 'sheep': {
        auBleat();
        if (n >= 3) { st.twT = now; hop(pc, 0.07, 0.75); return 'twirl'; }
        hop(pc, 0.04, 0.4); return 'hop';
      }
      case 'sky': {
        if (pc.k === 2) { meteor(pc.k); if (n >= 3) { meteor(pc.k); setTimeout(() => meteor(pc.k), 300); } return 'meteor'; }
        bird(pc.k); if (n >= 3) { bird(pc.k); bird(pc.k); } auTone('sine', 1800, 2400, 0.12, 0.025); return 'birds';
      }
      case 'keep': case 'walls': { auBell(); st.shake = 1; if (n >= 3) bird(pc.k); return 'bell'; }
      case 'bridge': case 'wave': case 'rock': {
        st.shake = 1; auSplash(false);
        const p = pcPoint(pc, (rnd() - 0.5) * 0.4, 0.04);
        if (p) for (let i = 0; i < 9; i++) fx('drop', p, [(rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.2, 0.35 + rnd() * 0.3], { life: 0.9, g: 1.4, size: 0.008 });
        return 'splash';
      }
      case 'lighthouse': {
        const on = !(st.tg && st.tg.on);
        tg(st, 'on', on ? 1 : 0); auClick(on); if (on) auTone('sine', 440, 660, 0.5, 0.05); st.shake = 0.6; persist(pc);
        return on ? 'beacon-on' : 'beacon-off';
      }
      case 'ship': {
        const lh = findKind(pc.k, 'lighthouse')[0];
        const lit = lh && lh.st.tg && lh.st.tg.on;
        // うろうろ中でも、灯台がついていれば帰り道に切りかえる
        if (st.sl && !(st.trip === 'wander' && lit)) return 'busy';
        st.rockA = 8;
        if (st.home) {
          st.trip = 'back'; slideTo(pc, 0, 0, 2.6, () => { st.home = 0; st.trip = null; auHorn(); });
          auWhoosh(1, 0.15); return 'sail-back';
        }
        if (lit) {
          // 灯台のあかりをつけてから船をトン → 灯台のそばへ帰ってくる
          st.trip = 'home';
          slideTo(pc, 0.36, -0.06, 3.2, () => {
            st.home = 1; st.trip = null; auHorn(); const p = pcPoint(pc, 0, 0.2);
            if (p) for (let i = 0; i < 6; i++) fx('heart', p, [(rnd() - 0.5) * 0.15, 0, 0.15 + rnd() * 0.1], { life: 1.8, size: 0.012, drag: 0.5 });
            stamp('ship', p);
          });
          auWhoosh(1.2, 0.15); return 'sail-home';
        }
        // 暗いと、ちょっと沖へ出てうろうろ戻ってくる
        st.trip = 'wander'; slideTo(pc, -0.18, 0.12, 1.6, () => slideTo(pc, 0, 0, 1.8, () => { st.trip = null; }));
        auWhoosh(0.8, 0.12); return 'wander';
      }
      case 'whale': {
        const p = pcPoint(pc, 0, 0.14);
        if (n >= 6) { st.diveT = now; auPoof(); return 'dive'; }
        if (n === 3) {
          auSplash(true); wobble(pc, 10, 2);
          if (p) for (let i = 0; i < 40; i++) fx('drop', p, [(rnd() - 0.5) * 0.35, (rnd() - 0.5) * 0.2, 0.9 + rnd() * 0.5], { life: 1.6, g: 1.3, size: 0.01, col: pick(['#bfe6ff', '#ffffff', '#ffd0e0', '#fff3b8', '#c8f0d0']) });
          stamp('whale', p); return 'fountain';
        }
        auSplash(false); wobble(pc, 5, 3);
        if (p) for (let i = 0; i < 12; i++) fx('drop', p, [(rnd() - 0.5) * 0.15, (rnd() - 0.5) * 0.1, 0.45 + rnd() * 0.25], { life: 1, g: 1.3, size: 0.008 });
        return 'spout';
      }
      case 'boat': case 'dolphin': { st.rockA = 10; hop(pc, 0.03, 0.4); auSplash(false); return 'bob'; }
      case 'parasol': { st.twT = now; auWhoosh(0.4, 0.1); return 'twirl'; }
      case 'crab': {
        if (st.sl) return 'busy';
        const far = n >= 3 ? 0.16 : 0.07, d = rnd() < 0.5 ? -1 : 1;
        slideTo(pc, d * far, 0, 0.35, () => slideTo(pc, -d * far * 0.5, 0, 0.35, () => slideTo(pc, 0, 0, 0.3)));
        auTone('square', 900, 700, 0.05, 0.02); auTone('square', 900, 700, 0.05, 0.02, 0.12);
        return n >= 3 ? 'run' : 'scuttle';
      }
      case 'sandcastle': {
        const sq = st.tg && st.tg.squash !== undefined ? st.tg.squash : 1;
        const p = pcPoint(pc, 0, 0.06);
        if (sq < 1) {
          // くずれた砂の城：ゆっくりトン、トンで積み直す（あわてると、またくずれる）
          if (gap < 0.3) { tg(st, 'squash', Math.max(0.3, sq - 0.15)); auCrumble(); if (p) burst(p, 6, 'sand', 0.3); persist(pc); return 'too-fast'; }
          const nv = Math.min(1, sq + 0.24); tg(st, 'squash', nv); auPat();
          if (p) burst(p, 3, 'sand', 0.2);
          if (nv >= 1) { auChime(1); if (p) burst(p, 12, 'spark', 0.4); stamp('sand', p); fixedOne(pc, 'rebuild'); return 'rebuilt'; }
          persist(pc); return 'rebuild';
        }
        if (recentTaps(pc, 0.95) >= 4) {
          // 連打すると砂の城がくずれる
          tg(st, 'squash', 0.3); auCrumble(); if (p) for (let i = 0; i < 18; i++) fx('sand', p, [(rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.2, 0.2 + rnd() * 0.3], { life: 1.2, g: 1.2, size: 0.007, floor: p[2] - 0.06 });
          persist(pc); return 'crumble';
        }
        wobble(pc, 6, 3); if (p) burst(p, 3, 'sand', 0.2); return 'pat';
      }
      case 'fir': {
        if (st.snow === undefined || st.snow > 0.6) {
          st.snow = 0; G.groundSnow = Math.min(4, G.groundSnow + 1);
          auPoof(); wobble(pc, 12, 3);
          const top = pcPoint(pc, 0, pieceH(pc) * 0.6);
          if (top) for (let i = 0; i < 22; i++) fx('snow', vadd(top, [(rnd() - 0.5) * 0.1, 0, (rnd() - 0.3) * 0.15]), [(rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.05, -0.05 - rnd() * 0.1], { life: 1.6, g: 0.25, size: 0.007 });
          return 'snowfall';
        }
        wobble(pc, 8, 3); auNoise(0.2, 0.05, 'bandpass', 1500, 800, 1); return 'shake';
      }
      case 'snowman': {
        if (st.headOff) { st.backAnim = 1; st.back = 0; auBoop(400); return 'head-back'; }
        if (n >= 5) {
          // トントンしすぎ：頭がころころ転がっていく
          st.headOff = 1; st.roll = 0; st.rollV = 0.55; st.back = 0; auBoop(500); setTimeout(() => auBoop(380), 150);
          persist(pc); stamp('head', at); return 'head-off';
        }
        if (G.groundSnow > 0) {
          // 木をゆらして雪を落としてから → 雪だるまが大きくなる
          const sc = Math.min(1.7, (st.tg && st.tg.scale || 1) + 0.16 * G.groundSnow); G.groundSnow = 0;
          tg(st, 'scale', sc); auPoof(); setTimeout(auBoing, 120); wobble(pc, 6, 2);
          if (at) burst(at, 10, 'snow', 0.3);
          persist(pc); if (sc >= 1.45) stamp('snowman', at); return 'grow';
        }
        wobble(pc, 10, 3.4); auBoop(500); return 'wiggle';
      }
      case 'lantern': {
        const on = !(st.tg && st.tg.on); tg(st, 'on', on ? 1 : 0); auClick(on); wobble(pc, 4, 3); persist(pc);
        return on ? 'lamp-on' : 'lamp-off';
      }
      case 'deer': {
        const ln = findKind(pc.k, 'lantern')[0];
        const lamp = ln && ln.st.tg && ln.st.tg.on;
        // にげている途中でも、ランタンがついていれば寄ってくる
        if (st.sl && !(st.trip === 'shy' && lamp)) return 'busy';
        if (lamp) {
          if (st.near) { st.trip = 'back'; slideTo(pc, 0, 0, 1.6, () => { st.near = 0; st.trip = null; }); return 'walk-back'; }
          st.trip = 'come';
          // ランタンをつけてから → しかが灯りのそばへ寄ってくる
          slideTo(pc, -0.13, 0.03, 2.2, () => {
            st.near = 1; st.trip = null; hop(pc, 0.02, 0.3); const p = pcPoint(pc, -0.08, 0.16);
            if (p) for (let i = 0; i < 5; i++) fx('heart', p, [(rnd() - 0.5) * 0.12, 0, 0.12 + rnd() * 0.08], { life: 1.6, size: 0.011, drag: 0.5 });
            auChime(2); stamp('deer', p);
          });
          return 'come';
        }
        st.trip = 'shy'; hop(pc, 0.03, 0.35);
        slideTo(pc, 0.12, 0.02, 0.5, () => slideTo(pc, 0.12, 0.02, 0.6, () => slideTo(pc, 0, 0, 1.2, () => { st.trip = null; })));
        auTone('sine', 700, 900, 0.1, 0.04);
        return 'shy';
      }
      case 'cabin': {
        const p = pcPoint(pc, 0.08, 0.38);
        if (p) for (let i = 0; i < 3 + Math.min(4, n); i++) setTimeout(() => fx('smoke', vadd(p, [(rnd() - 0.5) * 0.02, 0, 0]), [0.03 + rnd() * 0.03, 0, 0.12 + rnd() * 0.05], { life: 2.4, size: 0.018 }), i * 180);
        st.shake = 0.6; auNoise(0.4, 0.04, 'lowpass', 500, 200); return 'smoke';
      }
      case 'mount': {
        st.shake = 0.8; auPoof(); const p = pcPoint(pc, (rnd() - 0.5) * 0.5, 0.25);
        if (p) for (let i = 0; i < 10; i++) fx('snow', p, [(rnd() - 0.5) * 0.15, -0.05, 0.05], { life: 1.4, g: 0.3, size: 0.007 });
        return 'snowslide';
      }
    }
    wobble(pc, 8, 3); auPop(0.2); return 'wobble';
  }
  // テープを台から飛ばして貼る
  function sendTape(pc, neat, from) {
    if (G.fly.some(f => f.pc === pc)) { if (G.fly.length < 4) G.fly.push({ pc, t: -0.18, dur: 0.42, neat, from }); return; }
    G.fly.push({ pc, t: 0, dur: 0.42, neat, from });
    auNoise(0.2, 0.06, 'bandpass', 1800, 3200, 2);
  }
  function tapDispenser() {
    const k = curSpread(); if (k < 0) return false;
    const torn = BOOK.spreads[k].pieces.filter(p => p.st.tear);
    if (!torn.length) return false;
    sendTape(torn[0], true); return true;
  }
  function stepFly(dt) {
    for (let i = G.fly.length - 1; i >= 0; i--) {
      const f = G.fly[i]; f.t += dt;
      if (f.t >= f.dur) { G.fly.splice(i, 1); if (f.pc.st.tear || true) applyTape(f.pc, f.neat); }
    }
  }
  /* 長押し：紙をぎゅっと押しつぶす → はなすと「びよーん」 */
  function pressStart(fc) {
    const pc = fc.pc, st = pc.st;
    if (st.tear) { applyTape(pc, true); auTone('sine', 300, 260, 0.2, 0.05); ev('press-tape'); return 'firm-tape'; }
    if (pc.type !== 'f' || fc.part) { tapPiece(fc, {}); return 'tap'; }
    tg(st, 'press', 1); G.pressing = pc; auNoise(0.25, 0.06, 'lowpass', 600, 300);
    return 'press';
  }
  function pressEnd() {
    const pc = G.pressing; if (!pc) return; G.pressing = null;
    const st = pc.st; const deep = st.press > 0.7;
    tg(st, 'press', 0); st.press = 0;
    if (deep) {
      wobble(pc, 34, 2.1, 0.55); hop(pc, 0.09, 0.55); auBoing();
      const p = pcPoint(pc, 0, pieceH(pc)); if (p) burst(p, 8, 'spark', 0.5);
      stamp('spring', p);
    } else wobble(pc, 10, 3);
  }
  function rub(fc, dist, pageW) {
    const pc = fc.pc; if (!(pc.st.crumple > 0)) return false;
    smoothOut(pc, dist / (pageW * 0.45));
    return true;
  }
  function isRubbable(fc) { return fc && fc.pc && fc.pc.st.crumple > 0.02; }

  /* ---------- 途中で止めた・裏返した・終わり方 ---------- */
  function onHalf() { auCreak(); stamp('half'); }
  function onFlipped() { auFlip(); ev('flipped'); }
  function onClosedBook(kind) {
    // kind: 'end'（最後まで読んで閉じた） 'rev'（うしろから読んで表紙まで戻った）
    const c = vadd(BOOK.frames[0].front, [BOOK.Wc * 0.5, 0, 0.05]);
    if (kind === 'rev') {
      G.save.revs = Math.min(3, (G.save.revs || 0) + 1); buildCover();
      for (let i = 0; i < 30; i++) fx('conf', vadd(c, [(rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.8, 0.1]), [(rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.3, 0.5 + rnd() * 0.5], { life: 2.2, g: 0.7, size: 0.012, col: pick(TAPE_COLS) });
      auSparkle(); stamp('endRev', c); G.dirty = true; return 'endRev';
    }
    let res = 'endNormal';
    if (G.run.great.size >= BOOK.spreads.length && !anyDamage()) {
      G.save.stars = Math.min(5, (G.save.stars || 0) + 1); buildCover();
      for (let i = 0; i < 46; i++) fx('spark', vadd(c, [(rnd() - 0.5) * 0.8, (rnd() - 0.5) * 1.1, 0.05]), [(rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3, 0.3 + rnd() * 0.5], { life: 1.8, g: 0.1, size: 0.014, col: pick(['#ffe27a', '#fff3b8', '#ffffff']) });
      auFanfare(); stamp('endGold', c); res = 'endGold';
    } else if (G.run.repairs > 0) {
      G.save.tapes = Math.min(3, (G.save.tapes || 0) + 1); buildCover();
      for (let i = 0; i < 16; i++) fx('heart', vadd(c, [(rnd() - 0.5) * 0.7, (rnd() - 0.5) * 0.9, 0.05]), [(rnd() - 0.5) * 0.1, 0, 0.2 + rnd() * 0.2], { life: 1.8, size: 0.013, drag: 0.4 });
      auSparkle(); setTimeout(() => auChime(1), 300); stamp('endTape', c); res = 'endTape';
    } else setTimeout(() => auChime(0), 150);
    G.dirty = true; ev(res);
    return res;
  }
  function resetRun() { G.run = { great: new Set(), repairs: 0 }; }
  // 表紙・裏表紙に貼られるごほうびシール
  function buildCover() {
    const b0 = BOOK.boards[0], bN = BOOK.boards[BOOK.boards.length - 1];
    if (!b0) return;
    const w = b0.w, hy = b0.h / 2;
    const a = new Art();
    const n = G.save.stars || 0;
    for (let i = 0; i < n; i++) {
      const x = 0.33 + i * 0.11, y = hy - 0.17;
      a.fill('#fff6d8', S.star(x, y, 0.042, 0.019, 5));
      a.fill(PAL.gold, S.star(x, y, 0.034, 0.015, 5), { gold: 1 });
      a.fill('#fff3b8', S.star(x - 0.006, y + 0.006, 0.012, 0.006, 5), { gold: 1 });
    }
    const t = G.save.tapes || 0;
    const spots = [[w - 0.12, hy - 0.1, -0.75], [0.2, -hy + 0.12, 0.75], [w - 0.13, -hy + 0.13, 0.7]];
    for (let i = 0; i < t; i++) {
      const [x, y, r] = spots[i];
      const q = S.tf(S.rect(-0.13, -0.025, 0.26, 0.05), x, y, 1, 1, r);
      a.fill(TAPE_COLS[i] + 'ee', q);
      const d = []; for (let j = -2; j <= 2; j++) d.push(S.tf(heartPts(j * 0.05, 0, 0.01), x, y, 1, 1, r));
      a.fill('#ffffffcc', d);
    }
    b0.frontEx = a.L.length ? a.compile() : null;
    const bb = new Art();
    for (let i = 0; i < (G.save.revs || 0); i++) {
      const x = -0.3 - i * 0.2, y = 0.25;
      bb.fill('#e8eef8', S.circ(x, y, 0.06, 24)); bb.fill(PAL.cloth, S.circ(x + 0.025, y + 0.02, 0.05, 24));
      bb.fill('#e8eef8', S.star(x - 0.01, y - 0.12, 0.022, 0.009, 5));
    }
    bN.backEx = bb.L.length ? bb.compile() : null;
  }
  function heartPts(cx, cy, r) {
    const p = []; for (let i = 0; i < 16; i++) { const t = i / 16 * 6.283; p.push([cx + r * 1.0 * Math.pow(Math.sin(t), 3), cy + r * (0.8 * Math.cos(t) - 0.3 * Math.cos(2 * t) - 0.15 * Math.cos(3 * t))]); }
    return p;
  }

  /* ---------- 画面の飾り：スタンプ帳とテープ台 ---------- */
  function uiS() { return R.dpr * R.k * clamp(Math.min(R.cssW, R.cssH) / 800, 0.85, 1.3); }
  function stampPos(i) { const s = uiS(); return [26 * s + i * 29 * s, R.H - 26 * s, 11.5 * s]; }
  function dispPos() { const s = uiS(); return [R.W - 76 * s, R.H - 62 * s, 46 * s]; }
  function drawUI(ctx, now, dt) {
    // テープ台
    const k = curSpread();
    const need = k >= 0 && !BOOK.mv && BOOK.spreads[k].pieces.some(p => p.st.tear);
    G.disp += ((need || G.fly.length ? 1 : 0) - G.disp) * (1 - Math.exp(-dt * 6));
    if (G.disp > 0.01) drawDispenser(ctx, now);
    for (const f of G.fly) drawFlying(ctx, f);
    // スタンプ帳
    const s = uiS();
    ctx.save();
    for (let i = 0; i < STAMPS.length; i++) {
      const id = STAMPS[i], [x, y, r] = stampPos(i);
      const got = G.save.stamps[id];
      if (!got) { ctx.beginPath(); ctx.arc(x, y, r * 0.8, 0, 6.283); ctx.fillStyle = 'rgba(255,240,220,0.08)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,240,220,0.22)'; ctx.lineWidth = 1.2 * s; ctx.stroke(); continue; }
      let sc = 1; const t0 = G.newStamp[id];
      if (t0) { const u = now - t0; if (u < 1.2) sc = 1 + 0.9 * Math.exp(-u * 4) * Math.abs(Math.sin(u * 9)) + (u < 0.15 ? -0.6 * (1 - u / 0.15) : 0); else delete G.newStamp[id]; }
      ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
      ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fillStyle = '#fbf3e2'; ctx.fill();
      ctx.lineWidth = 1.6 * s; ctx.strokeStyle = '#c9a25a'; ctx.stroke();
      drawIcon(ctx, id, r * 0.72, s);
      ctx.restore();
      if (t0 && now - t0 < 1.2) { const u = (now - t0) / 1.2; ctx.beginPath(); ctx.arc(x, y, r * (1 + u * 2.2), 0, 6.283); ctx.strokeStyle = 'rgba(255,226,122,' + (1 - u) + ')'; ctx.lineWidth = 2 * s; ctx.stroke(); }
    }
    ctx.restore();
  }
  function drawDispenser(ctx, now) {
    const [x, y, r] = dispPos(), s = r / 46, a = G.disp;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(x + (1 - a) * 120 * s, y);
    const bob = Math.sin(now * 3) * 2 * s; ctx.translate(0, bob);
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 10 * s; ctx.shadowOffsetY = 4 * s;
    ctx.fillStyle = '#7fb3d9'; ctx.beginPath(); ctx.moveTo(-40 * s, 28 * s); ctx.lineTo(40 * s, 28 * s); ctx.quadraticCurveTo(46 * s, 28 * s, 44 * s, 18 * s); ctx.lineTo(36 * s, -8 * s); ctx.quadraticCurveTo(30 * s, -26 * s, 8 * s, -26 * s); ctx.lineTo(-28 * s, -26 * s); ctx.quadraticCurveTo(-44 * s, -26 * s, -44 * s, -8 * s); ctx.lineTo(-44 * s, 20 * s); ctx.quadraticCurveTo(-44 * s, 28 * s, -40 * s, 28 * s); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#9fcbeb'; ctx.fillRect(-40 * s, 18 * s, 80 * s, 6 * s);
    // テープのロール
    ctx.beginPath(); ctx.arc(-6 * s, -6 * s, 21 * s, 0, 6.283); ctx.fillStyle = 'rgba(247,168,184,0.9)'; ctx.fill();
    ctx.beginPath(); ctx.arc(-6 * s, -6 * s, 11 * s, 0, 6.283); ctx.fillStyle = '#fbf3e2'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2 * s; ctx.beginPath(); ctx.arc(-6 * s, -6 * s, 16 * s, 3.6, 5.2); ctx.stroke();
    // 刃と出ているテープ
    ctx.fillStyle = 'rgba(247,168,184,0.9)'; ctx.beginPath(); ctx.moveTo(14 * s, -14 * s); ctx.lineTo(36 * s, -10 * s); ctx.lineTo(37 * s, -2 * s); ctx.lineTo(16 * s, -4 * s); ctx.fill();
    ctx.fillStyle = '#5b6b78'; ctx.beginPath(); for (let i = 0; i <= 5; i++) ctx.lineTo(34 * s + (i % 2) * 4 * s, -14 * s + i * 3 * s); ctx.lineTo(30 * s, 2 * s); ctx.lineTo(30 * s, -14 * s); ctx.fill();
    // さそう波紋
    const u = (now * 0.8) % 1; ctx.beginPath(); ctx.arc(0, 0, r * (0.9 + u * 0.5), 0, 6.283); ctx.strokeStyle = 'rgba(255,255,255,' + 0.35 * (1 - u) + ')'; ctx.lineWidth = 2.5 * s; ctx.stroke();
    ctx.restore();
  }
  function drawFlying(ctx, f) {
    if (f.t < 0) return;
    const p = pcPoint(f.pc, 0, ripV(f.pc)); if (!p) return;
    const e = proj(p), [x0, y0] = f.from || dispPos();
    const u = easeInOut(clamp(f.t / f.dur, 0, 1));
    const x = lerp(x0, e[0], u), y = lerp(y0, e[1], u) - Math.sin(u * Math.PI) * 80 * uiS();
    const s = uiS();
    ctx.save(); ctx.translate(x, y); ctx.rotate(u * 3 - 0.5);
    ctx.fillStyle = 'rgba(247,168,184,0.92)'; ctx.fillRect(-7 * s, -16 * s, 14 * s, 32 * s);
    ctx.fillStyle = 'rgba(255,255,255,0.8)'; for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.arc(0, i * 9 * s, 2.2 * s, 0, 6.283); ctx.fill(); }
    ctx.restore();
  }
  function drawIcon(c, id, r, s) {
    c.save(); c.lineJoin = 'round'; c.lineCap = 'round'; c.lineWidth = Math.max(1, 1.6 * s);
    const P = (col) => { c.fillStyle = col; };
    switch (id) {
      case 'great': P('#e8b830'); c.beginPath(); starPath(c, 0, 0, r, 5, -Math.PI / 2); c.fill(); break;
      case 'crook': c.rotate(0.35); P('#f3d98a'); c.fillRect(-r * 0.5, -r * 0.1, r, r * 0.8); P('#cf5a43'); c.beginPath(); c.moveTo(-r * 0.7, -r * 0.1); c.lineTo(0, -r * 0.8); c.lineTo(r * 0.7, -r * 0.1); c.fill(); break;
      case 'tear': c.rotate(-0.6); P('#f7a8b8'); c.fillRect(-r * 0.35, -r, r * 0.7, r * 2); P('#ffffff'); for (let i = -1; i <= 1; i++) { c.beginPath(); c.arc(0, i * r * 0.55, r * 0.12, 0, 6.283); c.fill(); } break;
      case 'crumple': P('#efe7d3'); c.fillRect(-r * 0.7, -r * 0.7, r * 1.4, r * 1.4); c.strokeStyle = '#8a7a66'; c.beginPath(); for (const yy of [-0.35, 0.05, 0.45]) { c.moveTo(-r * 0.6, yy * r); for (let i = 1; i <= 4; i++) c.lineTo(-r * 0.6 + i * r * 0.3, (yy + (i % 2 ? -0.15 : 0.15)) * r); } c.stroke(); break;
      case 'half': c.strokeStyle = '#26456f'; c.lineWidth = 2.2 * s; c.beginPath(); c.moveTo(-r * 0.9, r * 0.2); c.lineTo(0, r * 0.6); c.lineTo(r * 0.6, -r * 0.6); c.stroke(); P('#5fa34a'); c.beginPath(); c.moveTo(-r * 0.2, r * 0.45); c.lineTo(r * 0.05, -r * 0.1); c.lineTo(r * 0.25, r * 0.5); c.fill(); break;
      case 'stand': P('#5fa34a'); c.beginPath(); c.moveTo(-r * 0.5, r * 0.6); c.lineTo(0, -r * 0.8); c.lineTo(r * 0.5, r * 0.6); c.fill(); P('#8b5e3c'); c.fillRect(-r * 0.1, r * 0.5, r * 0.2, r * 0.35); break;
      case 'rev': c.rotate(Math.PI); P('#f3d98a'); c.fillRect(-r * 0.5, -r * 0.1, r, r * 0.8); P('#4d77b8'); c.beginPath(); c.moveTo(-r * 0.7, -r * 0.1); c.lineTo(0, -r * 0.8); c.lineTo(r * 0.7, -r * 0.1); c.fill(); break;
      case 'spring': c.strokeStyle = '#7a8796'; c.lineWidth = 2 * s; c.beginPath(); c.moveTo(-r * 0.5, r * 0.8); for (let i = 0; i < 6; i++) c.lineTo((i % 2 ? -0.5 : 0.5) * r, r * 0.8 - (i + 1) * r * 0.27); c.stroke(); P('#e8534a'); c.beginPath(); c.arc(0, -r * 0.85, r * 0.25, 0, 6.283); c.fill(); break;
      case 'tough': P('#9ee0c8'); c.fillRect(-r * 0.8, -r * 0.25, r * 1.6, r * 0.5); P('#e8b830'); c.beginPath(); starPath(c, 0, 0, r * 0.45, 5, -Math.PI / 2); c.fill(); break;
      case 'windmill': c.strokeStyle = '#8a6040'; c.lineWidth = 2.4 * s; c.beginPath(); c.moveTo(-r * 0.8, -r * 0.8); c.lineTo(r * 0.8, r * 0.8); c.moveTo(r * 0.8, -r * 0.8); c.lineTo(-r * 0.8, r * 0.8); c.stroke(); P('#6a4732'); c.beginPath(); c.arc(0, 0, r * 0.2, 0, 6.283); c.fill(); break;
      case 'fireworks': ['#ff8fa8', '#ffd36a', '#8fd3ff', '#b6f08a'].forEach((col, i) => { c.strokeStyle = col; c.beginPath(); for (let j = 0; j < 3; j++) { const a = (i * 3 + j) / 12 * 6.283; c.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3); c.lineTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9); } c.stroke(); }); break;
      case 'ship': P('#7a4a32'); c.beginPath(); c.moveTo(-r * 0.8, r * 0.3); c.lineTo(r * 0.8, r * 0.3); c.lineTo(r * 0.5, r * 0.7); c.lineTo(-r * 0.5, r * 0.7); c.fill(); P('#fbf6e9'); c.beginPath(); c.moveTo(0, -r * 0.8); c.lineTo(r * 0.5, r * 0.2); c.lineTo(0, r * 0.2); c.fill(); P('#ff8fa8'); c.beginPath(); heartPath(c, -r * 0.45, -r * 0.35, r * 0.28); c.fill(); break;
      case 'whale': P('#3f6f9f'); c.beginPath(); c.ellipse(0, r * 0.35, r * 0.8, r * 0.4, 0, 0, 6.283); c.fill(); P('#8fd3ff'); for (const [xx, yy] of [[0, -0.2], [-0.3, -0.55], [0.3, -0.55], [0, -0.8]]) { c.beginPath(); c.arc(xx * r, yy * r, r * 0.16, 0, 6.283); c.fill(); } break;
      case 'sand': P('#e8cf98'); c.fillRect(-r * 0.7, 0, r * 1.4, r * 0.6); c.fillRect(-r * 0.25, -r * 0.6, r * 0.5, r * 0.7); P('#d2b67c'); for (const xx of [-0.8, 0.7, 0.85]) { c.beginPath(); c.arc(xx * r, r * 0.75, r * 0.12, 0, 6.283); c.fill(); } break;
      case 'snowman': P('#ffffff'); c.beginPath(); c.arc(0, r * 0.35, r * 0.55, 0, 6.283); c.arc(0, -r * 0.45, r * 0.38, 0, 6.283); c.fill(); c.strokeStyle = '#b8c6dc'; c.stroke(); P('#f08a3a'); c.fillRect(0, -r * 0.5, r * 0.3, r * 0.1); break;
      case 'head': P('#ffffff'); c.beginPath(); c.arc(r * 0.2, r * 0.2, r * 0.5, 0, 6.283); c.fill(); c.strokeStyle = '#b8c6dc'; c.stroke(); c.beginPath(); c.moveTo(-r * 0.9, 0); c.lineTo(-r * 0.45, 0); c.moveTo(-r * 0.85, r * 0.35); c.lineTo(-r * 0.4, r * 0.35); c.stroke(); break;
      case 'deer': P('#3d3f4c'); c.fillRect(-r * 0.08, -r * 0.2, r * 0.16, r); P('#ffd46a'); c.beginPath(); c.arc(0, -r * 0.4, r * 0.35, 0, 6.283); c.fill(); P('#ff8fa8'); c.beginPath(); heartPath(c, r * 0.55, r * 0.2, r * 0.25); c.fill(); break;
      case 'endGold': P('#26456f'); c.fillRect(-r * 0.6, -r * 0.8, r * 1.2, r * 1.6); P('#e8b830'); c.beginPath(); starPath(c, 0, 0, r * 0.5, 5, -Math.PI / 2); c.fill(); break;
      case 'endTape': P('#26456f'); c.fillRect(-r * 0.6, -r * 0.8, r * 1.2, r * 1.6); c.rotate(-0.7); P('#f7a8b8'); c.fillRect(-r * 0.9, -r * 0.2, r * 1.8, r * 0.4); break;
      case 'endRev': P('#26456f'); c.fillRect(-r * 0.6, -r * 0.8, r * 1.2, r * 1.6); c.strokeStyle = '#ffe27a'; c.lineWidth = 2 * s; c.beginPath(); c.arc(0, 0, r * 0.4, 0.3, 5.5); c.stroke(); P('#ffe27a'); c.beginPath(); c.moveTo(r * 0.55, -r * 0.05); c.lineTo(r * 0.25, -r * 0.2); c.lineTo(r * 0.45, r * 0.15); c.fill(); break;
    }
    c.restore();
  }
  function uiHit(x, y) {
    if (G.disp > 0.5) { const [dx, dy, r] = dispPos(); if (Math.hypot(x - dx, y - dy) < r * 1.2) return 'disp'; }
    const [sx, sy, sr] = stampPos(0);
    if (y > sy - sr * 2 && x < stampPos(STAMPS.length - 1)[0] + sr * 2) return 'stamps';
    return null;
  }

  /* ---------- 毎フレーム ---------- */
  function update(dt, now) {
    trackOpen(dt, now);
    stepPieces(dt, now);
    stepFX(dt);
    stepFly(dt);
    G.saveT += dt; if (G.saveT > 0.8) { G.saveT = 0; flush(); }
  }
  function busy() {
    if (G.fx.length || G.fly.length || G.pressing) return true;
    if (G.disp > 0.01) return true;
    for (const id in G.newStamp) return true;
    for (const k of visibleSpreads()) for (const pc of BOOK.spreads[k].pieces) {
      const st = pc.st;
      if (st.sl || st.spin || st.hopT !== undefined || st.twT !== undefined || st.rockA || st.shake || st.backAnim || st.rollV || st.diveT !== undefined || st.tear || st.crook || st.crumple > 0.02 || (st.on > 0.02)) return true;
      if (pc.bonus && st.bonus > 0.01) return true;
      if (st.glow > 0.01) return true;
      if (st.tg) for (const key in st.tg) if (Math.abs(st[key] - st.tg[key]) > 0.003) return true;
    }
    return false;
  }
  // ヒント用：トンとできるしかけ（壊れているものを優先）
  function hintPiece() {
    const k = curSpread(); if (k < 0) return null;
    const ps = BOOK.spreads[k].pieces.filter(p => p.fr && !p.bonus && (p.type === 'f' || p.kind === 'lighthouse' || p.kind === 'keep' || p.kind === 'cabin'));
    const bad = ps.filter(damaged);
    if (bad.length) return bad[0];
    if (!ps.length) return null;
    G.hintIx = (G.hintIx + 1) % ps.length;
    return ps[(G.hintIx * 7) % ps.length];
  }

  return {
    G, STAMPS, load, update, drawFX, drawUI, uiHit, busy, tapPiece, tapDispenser, pressStart, pressEnd, rub, isRubbable,
    onLanded, onHalf, onFlipped, onClosedBook, resetRun, curSpread, hintPiece, pieceH, flush,
    reset: () => { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } },
    thresholds: { GREAT_V, CROOK_V, TEAR_V },
  };
})();
