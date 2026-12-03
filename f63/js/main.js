'use strict';
/* =========================================================
   f63 — メインループ・操作・カメラ
   ・タップ：つぎへ（動いている最中にトントンすると急いでめくる＝はやすぎると紙がやぶれそうに）
   ・長押し：そーっと開く（指をはなすと途中で止まる＝中途半端な立体）
   ・横にスワイプ：手でめくる（ゆっくり＝大成功、はやすぎ＝やぶれそう）
   ・閉じた本を右へスワイプ：本を裏返して「うしろから」開く（さかさまの世界）
   ・しかけをトン／長押し／なでなで：しかけごとの反応・修理
   ========================================================= */
(function () {
  const Q = new URLSearchParams(location.search);
  const cv = document.getElementById('c');
  // 机は背面の低解像度キャンバスに描き、CSS で拡大する（拡大はブラウザの合成処理なので軽い）。本のキャンバスは透明にして重ねる
  const tc = document.createElement('canvas');
  document.body.insertBefore(tc, cv);
  R.tb = tc; R.tbx = tc.getContext('2d', { alpha: false });
  const ctx = cv.getContext('2d');
  R.cv = cv; R.ctx = ctx;
  R.sh = document.createElement('canvas'); R.shx = R.sh.getContext('2d');

  PAPER_BACK = col(PAL.paperBack); CLOTH_EDGE = col(PAL.clothEdge); LEAF_EDGE = col(PAL.leafEdge);
  LEAF_LINE = col(PAL.leafLine); CLOTH_SPINE = col(PAL.clothSpine);
  buildBook();
  makeTableTex();
  if (Q.has('reset')) PLAY.reset();
  PLAY.load();

  const N = BOOK.boards.length;
  const APP = {
    last: 0, anim: null, drag: null, press: null, queue: null, idle: 0, everOpened: false, fade: 1,
    frClosed: null, frOpen: null, frameNo: 0, dts: [], kLock: Q.has('k'), statsT: 0,
    noDrift: Q.has('static'), noAuto: Q.has('noauto'), cool: 0, forceBusy: Q.has('busy'),
    stats: { fps: 0, ms: 0, k: 1, w: 0, h: 0 },
    held: null, slide: null, hintPc: null, hintCycle: -1, now: 0,
  };
  R.k = Q.has('k') ? clamp(parseFloat(Q.get('k')) || 1, 0.4, 1) : 1;

  /* ---------- 画面サイズと構図 ---------- */
  function resize() {
    R.dpr = Math.min(window.devicePixelRatio || 1, 2);
    R.cssW = Math.max(1, window.innerWidth); R.cssH = Math.max(1, window.innerHeight);
    cv.style.width = tc.style.width = R.cssW + 'px'; cv.style.height = tc.style.height = R.cssH + 'px';
    applyScale();
  }
  function applyScale() {
    const s = R.dpr * R.k;
    R.W = Math.max(1, Math.round(R.cssW * s)); R.H = Math.max(1, Math.round(R.cssH * s));
    cv.width = R.W; cv.height = R.H;
    // 机の解像度は CSS ピクセルの 0.6 倍程度で十分（木目テクスチャ自体が画面より粗い）
    const ts = Math.min(1, 0.6 / s);
    tc.width = Math.max(1, Math.round(R.W * ts)); tc.height = Math.max(1, Math.round(R.H * ts));
    R.shf = Math.max(4, Math.round(5 * s));
    R.sh.width = Math.ceil(R.W / R.shf) + 2; R.sh.height = Math.ceil(R.H / R.shf) + 2;
    computeFramings();
    APP.stats.w = R.W; APP.stats.h = R.H; APP.stats.k = R.k;
  }
  function computeFramings() {
    cam.F = 0.5 * Math.min(R.W, R.H) / Math.tan(16 * D2R);
    const portrait = R.H > R.W * 1.05;
    const cp = [];
    for (const x of [-0.05, 1.04]) for (const y of [-0.68, 0.68]) for (const z of [0, 0.21]) cp.push([x, y, z]);
    APP.frClosed = fitFrame(cp, 1.5, 47 * D2R, 0.0, 0.05, portrait ? 0.1 : 0.2, portrait ? 0.22 : 0.15, 0.0);
    const op = [];
    for (const x of [-1.04, 1.04]) for (const y of [-0.68, 0.68]) op.push([x, y, 0]);
    for (const x of [-0.95, 0, 0.95]) op.push([x, 0.5, 0.56]);
    op.push([0, 0.12, 0.8]);
    APP.frOpen = fitFrame(op, 0.0, 49 * D2R, 0.05, 0.1, portrait ? 0.03 : 0.04, portrait ? 0.12 : 0.04, portrait ? 0.0 : 0.012);
  }
  window.addEventListener('resize', resize);
  resize();

  // 開き具合（カメラの寄せ方）
  function openness() {
    const mv = BOOK.mv;
    if (mv) {
      if (mv.flip) return 0;
      if (mv.from === 0 && mv.to === 0) return smooth(0, 150, mv.phi);
      if (mv.from === N - 1) return smooth(0, 150, 180 - mv.phi);
      if (mv.from === 0 && mv.to === N - 2) return smooth(0, 150, mv.phi);
      return 1;
    }
    return BOOK.split === 0 || BOOK.split === N ? 0 : 1;
  }
  // 閉じた本の左端（机の上の位置）
  function closedX() {
    const mv = BOOK.mv;
    if (mv && mv.flip) return BOOK.ox0;
    if (mv) return mv.from === N - 1 ? BOOK.ox - BOOK.Wc : BOOK.ox;
    return BOOK.split === N ? BOOK.ox - BOOK.Wc : BOOK.ox;
  }
  const tapDir = () => BOOK.rev ? -1 : 1;

  /* ---------- めくり ---------- */
  // dir>0：ふつうに読む向き。閉じた本で dir<0 は「本を裏返す」（イタズラ）
  function makeMove(dir) {
    const s = BOOK.split;
    if (BOOK.rev) {
      if (dir > 0) {
        if (s <= N - 1) return { mv: { from: s, to: s, phi: 0 }, target: 180 };
        return { mv: { from: 0, to: N - 1, phi: 180, flip: true }, target: 0 };
      }
      if (s >= 1) return { mv: { from: s - 1, to: s - 1, phi: 180 - (BOOK.peek || 0) }, target: 0 };
      return null;
    }
    if (dir > 0) {
      if (s <= N - 2) return { mv: { from: s, to: s, phi: BOOK.peek || 0 }, target: 180 };
      return { mv: { from: 0, to: N - 2, phi: 180 }, target: 0 };
    }
    if (s >= 1) return { mv: { from: s - 1, to: s - 1, phi: 180 }, target: 0 };
    return { mv: { from: 0, to: N - 1, phi: 0, flip: true }, target: 180 };
  }
  const dirOf = (mv, target) => (target === 180 ? 1 : -1) * (mv.flip ? -1 : 1);
  const progressOf = (mv, target) => target === 180 ? mv.phi : 180 - mv.phi;
  function setProgress(mv, target, p) { mv.phi = target === 180 ? p : 180 - p; }
  // タップでめくるときの速さ：ゆっくり持ち上げて → さっとめくり → そっと着地（しかけが起きる 95°〜 はゆっくり）
  function turnSpeed(p) {
    if (p < 30) return 45 + p * 5;
    if (p < 95) return 220;
    return lerp(185, 45, (p - 95) / 85);
  }
  function beginAnim(kind, mv, target, rate, sp) {
    APP.anim = { kind, dir: dirOf(mv, target), target, rate: rate || 1, taps: 0, land: false, sp: sp || 0, tl: 0, vland: 0 };
    APP.idle = 0; APP.everOpened = true;
  }
  function startTurn(dir, opt) {
    opt = opt || {};
    if (APP.drag || APP.slide) return false;
    const A = APP.anim;
    if (A) {
      // めくっている最中のトン：急がせる（トントントンで速くなりすぎると、紙がやぶれそうになる）
      if ((A.kind === 'auto' || A.kind === 'release') && !A.land && A.dir === dir && !BOOK.mv.flip) {
        A.rate = Math.min(4, A.rate + 0.65); A.taps++; auWhoosh(0.35, 0.16);
        return true;
      }
      if (A.land) APP.queue = { dir, t: performance.now() };
      return false;
    }
    if (APP.cool > 0) { APP.queue = { dir, t: performance.now() }; return false; }
    APP.queue = null;
    if (APP.held) return resumeHeld(opt.hold);
    const m = makeMove(dir); if (!m) return false;
    BOOK.peek = 0; BOOK.mv = m.mv;
    beginAnim(opt.hold ? 'hold' : 'auto', m.mv, m.target, 1);
    if (m.mv.flip) auFlip(); else auWhoosh(m.mv.to - m.mv.from > 0 ? 1.2 : 1.0, opt.hold ? 0.15 : 0.3);
    return true;
  }
  function resumeHeld(hold) {
    const H = APP.held; APP.held = null;
    beginAnim(hold ? 'hold' : 'auto', BOOK.mv, H.target, 1);
    auWhoosh(0.7, 0.2);
    return true;
  }
  function enterHeld(target) {
    APP.anim = null; APP.held = { target };
    PLAY.onHalf();
  }
  function revealed(mv, target) {
    if (mv.flip) return -1;
    if (mv.to - mv.from > 0) return -1;
    return target === 180 ? mv.to : mv.from - 1;
  }
  function landed(now) {
    const mv = BOOK.mv, A = APP.anim;
    auThump(clamp(0.25 + A.vland / 600, 0.3, 0.7));
    const k = revealed(mv, A.target);
    if (k >= 0 && k < BOOK.spreads.length) {
      const r = RNG((now * 1000) | 0);
      for (const pc of BOOK.spreads[k].pieces) if (pc.type === 'f') pc.wob = { t: now + r() * 0.08, a: 5 + r() * 6 + Math.min(10, A.vland / 60), f: 2.3 + r() * 1.4, p: 0 };
      PLAY.onLanded(k, now);
    }
  }
  function finishMove() {
    const mv = BOOK.mv, done = mv.phi >= 179.9, wasRev = BOOK.rev;
    if (mv.flip) { BOOK.split = done ? N : 0; BOOK.rev = done; }
    else BOOK.split = done ? mv.to + 1 : mv.from;
    BOOK.mv = null; APP.anim = null; APP.idle = 0; APP.cool = 0.35; APP.held = null;
    if (mv.flip && done) PLAY.onFlipped();
    // 終わり方（エンディング）
    if (!mv.flip && mv.to - mv.from > 0 && !done) PLAY.onClosedBook('end');
    if (wasRev && !mv.flip && BOOK.split === 0) {
      // うしろから読んで表紙まで戻ってきた → 本をもとの場所へずずっと戻す
      BOOK.rev = false; BOOK.ox0 += BOOK.Wc; APP.slide = { t: 0, from: BOOK.ox0 };
      PLAY.onClosedBook('rev'); setTimeout(auSlide, 500);
    }
    if (BOOK.split === 0 || BOOK.split === N) PLAY.resetRun();
  }
  function stepAnim(dt, now) {
    const A = APP.anim; if (!A) return;
    const mv = BOOK.mv;
    if (!A.land) {
      const p = progressOf(mv, A.target);
      let v;
      if (A.kind === 'hold') { A.sp = Math.min(52, A.sp + dt * 150); v = A.sp; }
      else if (A.kind === 'release') { const rem = 180 - p; v = Math.max(40, A.sp * (rem > 45 ? 1 : 0.3 + 0.7 * rem / 45)) * A.rate; }
      else v = turnSpeed(p) * A.rate;
      const np = Math.min(180, p + v * dt);
      setProgress(mv, A.target, np);
      if (np >= 180) { A.land = true; A.tl = 0; A.vland = v; landed(now); }
    } else {
      A.tl += dt;
      const sgn = A.target === 180 ? -1 : 1;
      const amp = clamp(A.vland / 50, 1.2, 7);
      mv.phi = clamp(A.target + sgn * amp * Math.exp(-A.tl / 0.1) * Math.abs(Math.sin(A.tl * Math.PI / 0.16)), 0, 180);
      if (A.tl > 0.42) { mv.phi = A.target; finishMove(); }
    }
  }

  /* ---------- 入力 ---------- */
  function pageWidthPx() {
    const a = proj([BOOK.ox, 0, 0.1]), b = proj([BOOK.ox + 1, 0, 0.1]);
    return Math.max(80, Math.abs(b[0] - a[0]));
  }
  function evPos(e) { return [e.clientX * R.dpr * R.k, e.clientY * R.dpr * R.k]; }
  // しかけを触れる状態か（開いて止まっている・途中で止めている）
  function canTouchPieces() { return !APP.drag && (!APP.anim) && (APP.held || (!BOOK.mv && BOOK.split >= 1 && BOOK.split <= N - 1)); }
  function pieceAt(p) { return canTouchPieces() ? hitTest(p[0], p[1], 26 * R.dpr * R.k) : null; }

  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); auInit();
    // ページを指で動かしている最中は、ほかの指（手のひらなど）を無視する
    if ((APP.drag || (APP.press && (APP.press.rub || APP.press.pressing))) && APP.press && APP.press.id !== e.pointerId) return;
    if (APP.press && APP.press.pressing) PLAY.pressEnd();
    try { cv.setPointerCapture(e.pointerId); } catch (_) { }
    const p = evPos(e), t = performance.now();
    const ui = PLAY.uiHit(p[0], p[1]);
    const fc = ui ? null : pieceAt(p);
    APP.press = { x: p[0], y: p[1], t, id: e.pointerId, hist: [[p[0], t]], ui, fc, long: false, moved: false, rub: PLAY.isRubbable(fc) ? fc : null, lastMove: t, lastPt: p, rubbed: 0, pressing: false };
    APP.idle = 0;
  });
  function startDrag(fdir, p) {
    let mv = null, pd = 0;
    if (APP.anim && APP.anim.kind === 'hold' && !APP.anim.land) { mv = BOOK.mv; APP.anim = null; }
    else if (APP.anim) return;
    else if (APP.held) { mv = BOOK.mv; APP.held = null; }
    if (!mv) {
      const m = makeMove(fdir);
      if (!m) return;
      mv = m.mv; BOOK.peek = 0; BOOK.mv = mv; APP.queue = null;
      pd = m.target === 180 ? 1 : -1;
      if (mv.flip) auFlip();
    }
    APP.drag = { phi0: mv.phi, x0: p[0], wpx: pageWidthPx() * 1.7, whoosh: false, sgn: mv.flip ? -1 : 1, pd };
    APP.everOpened = true;
  }
  cv.addEventListener('pointermove', e => {
    const P = APP.press; if (!P || P.id !== e.pointerId) return;
    e.preventDefault();
    const p = evPos(e), now = performance.now();
    P.hist.push([p[0], now]); if (P.hist.length > 8) P.hist.shift();
    const dx = p[0] - P.x, dy = p[1] - P.y, th = 14 * R.dpr * R.k;
    const step = Math.hypot(p[0] - P.lastPt[0], p[1] - P.lastPt[1]);
    if (step > 2.5 * R.dpr * R.k) P.lastMove = now;
    if (Math.hypot(dx, dy) > th) P.moved = true;
    // しわしわの紙をなでなで
    if (P.rub) { PLAY.rub(P.rub, step, pageWidthPx()); P.rubbed += step; P.lastPt = p; return; }
    P.lastPt = p;
    if (P.pressing) { if (Math.hypot(dx, dy) > th * 3) { PLAY.pressEnd(); P.pressing = false; } return; }
    if (!APP.drag && P.moved && !P.ui) {
      if (Math.abs(dx) > th && Math.abs(dx) > Math.abs(dy) * 0.8) startDrag(dx < 0 ? 1 : -1, p);
    }
    if (APP.drag) {
      const D = APP.drag;
      const d = D.sgn * (D.x0 - p[0]) / D.wpx * 180;
      BOOK.mv.phi = clamp(D.phi0 + d, 0, 180);
      if (!D.whoosh && Math.abs(d) > 20) { D.whoosh = true; auWhoosh(0.8, 0.22); }
    }
  });
  function releaseDrag(P, now) {
    const D = APP.drag; APP.drag = null;
    const h = P.hist; let v = 0;
    if (h.length >= 2) { const a = h[0], b = h[h.length - 1]; const dtm = Math.max(16, b[1] - a[1]); v = -D.sgn * (b[0] - a[0]) / dtm * 1000 / D.wpx * 180; }
    if (now - P.lastMove > 120) v = 0;
    const mv = BOOK.mv, phi = mv.phi;
    const still = now - P.lastMove;
    // 指を止めてからはなす → 本はその角度で止まる（中途半端な立体のイタズラ）
    if (still > 550 && phi > 14 && phi < 166 && !mv.flip) { enterHeld(D.pd ? (D.pd > 0 ? 180 : 0) : (phi - D.phi0 >= 0 ? 180 : 0)); return; }
    let pd = D.pd || Math.sign(phi - D.phi0) || (phi > 90 ? 1 : -1);
    const want = pd > 0 ? 180 : 0, back = D.phi0;
    const moved = (phi - D.phi0) * pd;
    const flick = v * pd > 110;
    // 子どもの「めくりたい」を優先：意図した向きに少しでも動かせば（30°）めくり切る
    let target = (moved > 30 || flick || !D.pd) ? want : back;
    if (moved < -10 && Math.abs(v) < 60) target = phi > 90 ? 180 : 0;
    const toward = target >= phi ? 1 : -1;
    const sp = clamp(v * toward, 60, 1100);
    beginAnim('release', mv, target, 1, sp);
  }
  function releaseHold() {
    const A = APP.anim, mv = BOOK.mv;
    const p = progressOf(mv, A.target);
    if (p > 14 && p < 166 && !mv.flip) enterHeld(A.target);
    else { A.kind = 'release'; A.sp = 50; }
  }
  function doTap(P, now) {
    if (P.ui === 'disp') { if (!PLAY.tapDispenser()) auPon(); return; }
    if (P.ui === 'stamps') { auPon(); return; }
    const fc = P.fc || pieceAt([P.x, P.y]);
    if (fc) { PLAY.tapPiece(fc, { held: !!APP.held }); return; }
    startTurn(tapDir());
  }
  function endPress(e) {
    const P = APP.press; if (!P || P.id !== e.pointerId) return;
    APP.press = null; APP.idle = 0;
    const now = performance.now();
    if (P.pressing) { PLAY.pressEnd(); return; }
    if (P.rub) { if (P.rubbed < 12 * R.dpr * R.k && !P.long) PLAY.tapPiece(P.rub, { held: !!APP.held }); return; }
    if (APP.anim && APP.anim.kind === 'hold' && !APP.anim.land) { releaseHold(); return; }
    if (APP.drag) { releaseDrag(P, now); return; }
    if (P.long) return;
    doTap(P, now);
  }
  // iOS ではタッチの「指を離した」ときに音を解禁できる
  cv.addEventListener('pointerup', e => { auInit(); endPress(e); });
  cv.addEventListener('pointercancel', e => {
    const P = APP.press;
    if (P && P.id === e.pointerId) { if (APP.drag || P.pressing || (APP.anim && APP.anim.kind === 'hold')) endPress(e); else APP.press = null; }
  });
  ['touchstart', 'touchmove', 'gesturestart', 'dblclick', 'contextmenu'].forEach(n => document.addEventListener(n, e => e.preventDefault(), { passive: false }));
  window.addEventListener('keydown', e => {
    auInit();
    if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter') startTurn(tapDir());
    if (e.key === 'ArrowLeft') startTurn(-tapDir());
  });
  // 長押しの判定
  function checkLong() {
    const P = APP.press;
    if (!P || P.long || P.moved || APP.drag || P.rub || P.ui) return;
    if (performance.now() - P.t < 420) return;
    P.long = true;
    if (P.fc && !APP.anim) { const r = PLAY.pressStart(P.fc); if (r === 'press') P.pressing = true; return; }
    if (APP.anim || APP.slide || APP.cool > 0) return;
    if (APP.held) resumeHeld(true); else startTurn(tapDir(), { hold: true });
  }

  /* ---------- ヒント（文字を使わない） ---------- */
  const bump = (x, a, b) => (x <= a || x >= b) ? 0 : Math.sin((x - a) / (b - a) * Math.PI);
  function hintStart() { return BOOK.split === 0 ? 2.2 : 7; }
  function hintMode() {
    // 開いた見開きでは「ページをめくる手」と「しかけをトンする手」を交互に
    const s = BOOK.split, open = s >= 1 && s <= N - 1;
    const cyc = Math.floor((APP.idle - hintStart()) / 3.4);
    if (open && cyc % 2 === 1) {
      if (APP.hintCycle !== cyc) { APP.hintCycle = cyc; APP.hintPc = PLAY.hintPiece(); }
      if (APP.hintPc) return 'piece';
    }
    return 'swipe';
  }
  function canTurnMore() { const s = BOOK.split; return BOOK.rev ? s >= 1 : s <= N - 2; }
  function updateHints(dt) {
    BOOK.peek = 0;
    if (APP.anim || APP.drag || APP.press || APP.held || APP.slide) return;
    const s = BOOK.split;
    const start = hintStart();
    if (APP.idle > start && canTurnMore() && hintMode() === 'swipe') {
      const c = (APP.idle - start) % 3.4;
      BOOK.peek = 8 * bump(c, 0.5, 1.5) * (s === 0 ? 1 : 0.8);
    }
    if (s === 0 && !APP.everOpened && !APP.noAuto && APP.idle > 9) startTurn(+1);
  }
  function drawHint(now) {
    if (APP.anim || APP.drag || APP.press || APP.held || APP.slide) return;
    const s = BOOK.split, start = hintStart();
    if (APP.idle < start) return;
    const c = (APP.idle - start) % 3.4;
    const alpha = Math.min(smooth(0.0, 0.4, c), 1 - smooth(2.7, 3.3, c)) * Math.min(1, (APP.idle - start) * 2);
    const press = c < 0.5 ? 0 : clamp((c - 0.5) / 0.7, 0, 1);
    const sc = 1.05 * R.dpr * R.k * Math.max(0.8, Math.min(R.cssW, R.cssH) / 700);
    if (hintMode() === 'piece') {
      const pc = APP.hintPc, p = pcPoint(pc, 0, PLAY.pieceH(pc) * 0.45);
      if (!p) return;
      const q = proj(p);
      drawHand(R.ctx, q[0], q[1], sc, alpha * 0.92, press < 1 ? press : 0);
      return;
    }
    const F = BOOK.frames;
    let x0, z0, dirx;
    if (BOOK.rev) { const top = F[Math.max(0, s - 1)]; x0 = BOOK.ox - 0.86; z0 = top.back[2] + 0.02; dirx = 1; }
    else { const top = F[Math.min(s, N - 1)]; x0 = BOOK.ox + 0.86; z0 = top.front[2] + 0.02; dirx = -1; }
    const p0 = proj([x0, -0.36, z0]);
    const swipe = canTurnMore() ? smooth(1.5, 2.6, c) : 0;
    const x = p0[0] + dirx * swipe * pageWidthPx() * 0.5, y = p0[1] + 10 * R.dpr * R.k;
    drawHand(R.ctx, x, y, sc, alpha * 0.92, press < 1 ? press : 0);
  }

  /* ---------- 描画 ---------- */
  function render(now, dt) {
    const k = openness();
    const fc = APP.frClosed, fo = APP.frOpen;
    const a = Object.assign({}, fc, { x: fc.x + closedX() }), b = Object.assign({}, fo, { x: fo.x + BOOK.ox });
    const fr = lerpFrame(a, b, easeInOut(k));
    if (!APP.noDrift) {
      fr.elev += Math.sin(now * 0.23) * 0.8 * D2R;
      fr.x += Math.sin(now * 0.17) * 0.035;
    }
    camSet(fr);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    drawTable(APP.fade);
    ctx.clearRect(0, 0, R.W, R.H);
    drawBookShadow(ctx);
    drawBook(ctx, now);
    PLAY.drawFX(ctx, now);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    drawHint(now);
    PLAY.drawUI(ctx, now, dt);
    if (APP.fade > 0) { ctx.fillStyle = 'rgba(12,7,4,' + APP.fade + ')'; ctx.fillRect(0, 0, R.W, R.H); }
  }

  function wobbling(now) {
    for (let k = 0; k < BOOK.spreads.length; k++) {
      if (BOOK.theta[k] < 1.2) continue;
      for (const pc of BOOK.spreads[k].pieces) if (pc.wob && now - pc.wob.t < 2.2) return true;
    }
    return false;
  }

  let rdt = 0;
  function loop(ts) {
    requestAnimationFrame(loop);
    const now = ts / 1000;
    let dt = APP.last ? now - APP.last : 0.016; APP.last = now;
    if (dt > 0.1) dt = 0.1;
    APP.now = now;
    if (!APP.anim && !APP.drag && !APP.press) APP.idle += dt;
    if (APP.cool > 0) APP.cool -= dt;
    APP.fade = Math.max(0, APP.fade - dt / 1.3);
    checkLong();
    stepAnim(dt, now);
    if (APP.slide) {
      APP.slide.t += dt; const u = clamp(APP.slide.t / 1.4, 0, 1);
      BOOK.ox0 = APP.slide.from * (1 - easeInOut(u));
      if (u >= 1) { BOOK.ox0 = 0; APP.slide = null; }
    }
    BOOK.half += ((APP.held ? 1 : 0) - BOOK.half) * (1 - Math.exp(-dt * 4));
    if (BOOK.half < 0.005) BOOK.half = 0;
    if (APP.queue && !APP.anim && !APP.drag && !APP.press && APP.cool <= 0) {
      const q = APP.queue; APP.queue = null;
      if (performance.now() - q.t < 1500) startTurn(q.dir);
    }
    updateHints(dt);
    computeFrames();
    PLAY.update(dt, now);
    // 静止中は 30fps に落として省電力
    const busy = APP.forceBusy || APP.anim || APP.drag || APP.fade > 0 || BOOK.peek > 0 || wobbling(now) || APP.press || APP.held || APP.slide || BOOK.half > 0 || PLAY.busy();
    APP.frameNo++;
    rdt += dt;
    if (!busy && (APP.frameNo & 1)) return;
    const t0 = performance.now();
    render(now, rdt); rdt = 0;
    popSounds();
    const ms = performance.now() - t0;
    // 負荷に応じて解像度を自動調整（iPad で重くならないように）
    APP.dts.push(busy ? dt : dt / 2); if (APP.dts.length > 40) APP.dts.shift();
    APP.statsT += dt;
    APP.stats.ms = APP.stats.ms * 0.9 + ms * 0.1;
    if (APP.statsT > 1.5 && !APP.kLock) {
      APP.statsT = 0;
      const avg = APP.dts.reduce((a, b) => a + b, 0) / APP.dts.length;
      APP.stats.fps = 1 / avg;
      if ((avg > 0.026 || APP.stats.ms > 20) && R.k > 0.6) { R.k = Math.max(0.6, R.k - 0.1); applyScale(); APP.dts.length = 0; }
      else if (avg < 0.0185 && APP.stats.ms < 8 && R.k < 1) { R.k = Math.min(1, R.k + 0.05); applyScale(); APP.dts.length = 0; }
    }
  }
  /* ---------- 紙が立つ音 ---------- */
  function popSounds() {
    for (let k = 0; k < BOOK.spreads.length; k++) {
      const th = BOOK.theta[k];
      for (const pc of BOOK.spreads[k].pieces) {
        if (pc.type !== 'f') continue;
        const ps = th > 1.2 ? (pc.psi || 0) : 0;
        if (pc.prev !== undefined && pc.prev < 0.8 && ps >= 0.8 && (APP.anim || APP.drag)) auPop(0.16 + Math.random() * 0.08);
        pc.prev = ps;
      }
    }
  }
  requestAnimationFrame(loop);
  window.addEventListener('pagehide', () => PLAY.flush());
  document.addEventListener('visibilitychange', () => { if (document.hidden) PLAY.flush(); });

  // テスト用フック
  function findPiece(k, kind, idx) { const ps = BOOK.spreads[k].pieces.filter(p => p.kind === kind); return ps[idx || 0]; }
  window.__pop = {
    APP, BOOK, R, cam, PLAY,
    turn: d => startTurn(d),
    state: () => ({ split: BOOK.split, rev: BOOK.rev, ox: +BOOK.ox.toFixed(3), mv: BOOK.mv && Object.assign({}, BOOK.mv), held: !!APP.held, theta: BOOK.theta.map(t => +t.toFixed(1)), k: R.k, ms: APP.stats.ms, fps: APP.stats.fps, W: R.W, H: R.H, last: PLAY.G.last, anim: APP.anim && APP.anim.kind }),
    setPose: (from, to, phi) => { APP.anim = null; BOOK.mv = (from === null) ? null : { from, to, phi }; },
    setSplit: s => { APP.anim = null; BOOK.mv = null; BOOK.split = s; },
    renderMs: () => { const t = performance.now(); render(performance.now() / 1000, 0.016); return performance.now() - t; },
    piece: findPiece,
    // しかけの画面上の位置（CSS ピクセル）
    piecePx: (k, kind, idx, fv) => { const pc = findPiece(k, kind, idx); const p = pc && pcPoint(pc, 0, PLAY.pieceH(pc) * (fv === undefined ? 0.5 : fv)); if (!p) return null; const q = proj(p); return [q[0] / (R.dpr * R.k), q[1] / (R.dpr * R.k)]; },
    tapPiece: (k, kind, idx) => { const pc = findPiece(k, kind, idx); return PLAY.tapPiece({ pc, art: pc.art }, { held: !!APP.held }); },
    events: () => PLAY.G.events.slice(),
  };
})();
