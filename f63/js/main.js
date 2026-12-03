'use strict';
/* =========================================================
   f63 — メインループ・操作・カメラ
   タップ：つぎへ ／ 横にスワイプ：ページを手でめくる（右へ＝もどる）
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

  const N = BOOK.boards.length;
  const APP = {
    last: 0, anim: null, drag: null, press: null, queue: null, idle: 0, everOpened: false, fade: 1,
    frClosed: null, frOpen: null, frameNo: 0, dts: [], kLock: Q.has('k'), statsT: 0,
    noDrift: Q.has('static'), noAuto: Q.has('noauto'), cool: 0, forceBusy: Q.has('busy'),
    stats: { fps: 0, ms: 0, k: 1, w: 0, h: 0 },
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

  function openness() {
    const mv = BOOK.mv;
    if (mv) {
      if (mv.from === 0 && mv.to === 0) return smooth(0, 150, mv.phi);
      if (mv.from === 0 && mv.to === N - 2) return smooth(0, 150, mv.phi);
      return 1;
    }
    return BOOK.split === 0 ? 0 : 1;
  }

  /* ---------- めくり・アニメーション ---------- */
  function finishMove() {
    const mv = BOOK.mv;
    if (mv.phi >= 179.9) BOOK.split = mv.to + 1; else BOOK.split = mv.from;
    BOOK.mv = null; APP.anim = null; APP.idle = 0; APP.cool = 0.35;
  }
  function landed(now) {
    // ひらいた見開きのフラップをぷるんと揺らす
    const k = BOOK.mv.phi >= 179.9 ? BOOK.mv.to : BOOK.mv.from - 1;
    auThump(0.45);
    if (k >= 0 && k < BOOK.spreads.length) {
      const r = RNG((now * 1000) | 0);
      for (const pc of BOOK.spreads[k].pieces) if (pc.type === 'f') pc.wob = { t: now + r() * 0.08, a: 5 + r() * 6, f: 2.3 + r() * 1.4, p: 0 };
      if (APP.anim && APP.anim.chime) setTimeout(() => auChime(k), 120);
    }
  }
  function curveTurn(u) {
    // ゆっくり持ち上げて → さっとめくり → そっと着地
    return 0.1 * smooth(0, 0.22, u) + 0.9 * easeInOut(smooth(0.1, 1, u));
  }
  function startTurn(dir) {
    if (APP.anim || APP.drag || APP.cool > 0) {
      // 動きの後半やひと休み中のタップは1回だけ覚えておき、終わりしだい実行する（押したのに動かない、を減らす）
      if (!APP.drag && (APP.cool > 0 || APP.anim.t > APP.anim.dur * 0.5)) APP.queue = { dir, t: performance.now() };
      return false;
    }
    APP.queue = null;
    const s = BOOK.split;
    let mv, target;
    if (dir > 0) {
      if (s <= N - 2) { mv = { from: s, to: s, phi: BOOK.peek || 0 }; target = 180; }
      else { mv = { from: 0, to: N - 2, phi: 180 }; target = 0; }
    } else {
      if (s >= 1) { mv = { from: s - 1, to: s - 1, phi: 180 }; target = 0; } else return false;
    }
    BOOK.peek = 0; BOOK.mv = mv;
    const closing = mv.to - mv.from > 0;
    APP.anim = { phi0: mv.phi, phi1: target, t: 0, dur: closing ? 2.0 : (s === 0 ? 2.5 : 2.2), curve: curveTurn, land: false, chime: target === 180 || (dir < 0 && s >= 2) };
    APP.idle = 0;
    if (target === 180 || dir < 0) APP.everOpened = true;
    auWhoosh(closing ? 1.2 : 1.0, 0.3);
    return true;
  }
  function stepAnim(dt, now) {
    const A = APP.anim; if (!A) return;
    A.t += dt;
    const u = Math.min(1, A.t / A.dur);
    const mv = BOOK.mv;
    let phi = lerp(A.phi0, A.phi1, A.curve(u));
    if (u >= 1) {
      if (!A.land) { A.land = true; A.tl = A.t; if (Math.abs(A.phi1 - A.phi0) > 30) landed(now); }
      const tau = A.t - A.tl;
      const sgn = A.phi1 > A.phi0 ? -1 : 1;
      const amp = Math.abs(A.phi1 - A.phi0) > 30 ? 4.5 : 1.5;
      phi = A.phi1 + sgn * amp * Math.exp(-tau / 0.1) * Math.abs(Math.sin(tau * Math.PI / 0.16));
      if (tau > 0.42) { mv.phi = A.phi1; finishMove(); return; }
    }
    mv.phi = clamp(phi, 0, 180);
  }

  /* ---------- 入力（タップ・ドラッグ） ---------- */
  function pageWidthPx() {
    const a = proj([0, 0, 0.1]), b = proj([1, 0, 0.1]);
    return Math.max(80, Math.abs(b[0] - a[0]));
  }
  function evPos(e) { return [e.clientX * R.dpr * R.k, e.clientY * R.dpr * R.k]; }
  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); auInit();
    // ページを指で動かしている最中は、ほかの指（手のひら等）を無視する
    if (APP.drag && APP.press && APP.press.id !== e.pointerId) return;
    try { cv.setPointerCapture(e.pointerId); } catch (_) { }
    const p = evPos(e);
    APP.press = { x: p[0], y: p[1], t: performance.now(), id: e.pointerId, hist: [[p[0], performance.now()]] };
    APP.idle = 0;
  });
  cv.addEventListener('pointermove', e => {
    const P = APP.press; if (!P || P.id !== e.pointerId) return;
    e.preventDefault();
    const p = evPos(e), now = performance.now();
    P.hist.push([p[0], now]); if (P.hist.length > 8) P.hist.shift();
    const dx = p[0] - P.x, dy = p[1] - P.y;
    if (!APP.drag) {
      const th = 14 * R.dpr * R.k;
      if (Math.abs(dx) > th && Math.abs(dx) > Math.abs(dy) * 0.8 && !APP.anim) {
        const s = BOOK.split, dir = dx < 0 ? 1 : -1;
        let mv = null;
        if (dir > 0 && s <= N - 2) mv = { from: s, to: s, phi: BOOK.peek || 0 };
        if (dir < 0 && s >= 1) mv = { from: s - 1, to: s - 1, phi: 180 };
        if (mv) {
          BOOK.peek = 0; BOOK.mv = mv; APP.queue = null;
          APP.drag = { dir, phi0: mv.phi, x0: p[0], wpx: pageWidthPx() * 1.7, whoosh: false };
          if (dir > 0 || s >= 1) APP.everOpened = true;
        }
      }
    }
    if (APP.drag) {
      const D = APP.drag;
      const d = (D.x0 - p[0]) / D.wpx * 180;
      BOOK.mv.phi = clamp(D.phi0 + d, 0, 180);
      if (!D.whoosh && Math.abs(d) > 20) { D.whoosh = true; auWhoosh(0.8, 0.22); }
    }
  });
  function endPress(e) {
    const P = APP.press; if (!P || P.id !== e.pointerId) return;
    APP.press = null; APP.idle = 0;
    if (APP.drag) {
      const D = APP.drag; APP.drag = null;
      const h = P.hist; let v = 0;
      if (h.length >= 2) { const a = h[0], b = h[h.length - 1]; const dtm = Math.max(16, b[1] - a[1]); v = -(b[0] - a[0]) / dtm * 1000 / D.wpx * 180; }
      const phi = BOOK.mv.phi;
      // 子どもの「めくりたい」を優先：意図した向きに少しでも動かせば（30°）めくり切る
      const want = D.dir > 0 ? 180 : 0, back = D.phi0;
      const moved = (phi - D.phi0) * (D.dir > 0 ? 1 : -1);
      const flick = v * (D.dir > 0 ? 1 : -1) > 110;
      let target = (moved > 30 || flick) ? want : back;
      if (moved < -10 && Math.abs(v) < 60) target = phi > 90 ? 180 : 0;
      const dist = Math.abs(target - phi);
      APP.anim = { phi0: phi, phi1: target, t: 0, dur: 0.25 + 0.75 * dist / 180, curve: u => easeOut(u), land: false, chime: target === 180 ? true : (D.dir < 0 && target === 0 && BOOK.mv.from >= 1) };
      if (dist < 1) { BOOK.mv.phi = target; finishMove(); }
      return;
    }
    // タップ＝つぎへ
    startTurn(+1);
  }
  // iOS ではタッチの「指を離した」ときに音を解禁できる
  cv.addEventListener('pointerup', e => { auInit(); endPress(e); });
  cv.addEventListener('pointercancel', e => { if (APP.press && APP.press.id === e.pointerId) { if (APP.drag) endPress(e); else APP.press = null; } });
  ['touchstart', 'touchmove', 'gesturestart', 'dblclick', 'contextmenu'].forEach(n => document.addEventListener(n, e => e.preventDefault(), { passive: false }));
  window.addEventListener('keydown', e => {
    auInit();
    if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter') startTurn(+1);
    if (e.key === 'ArrowLeft') startTurn(-1);
  });

  /* ---------- ヒント（文字を使わない） ---------- */
  const bump = (x, a, b) => (x <= a || x >= b) ? 0 : Math.sin((x - a) / (b - a) * Math.PI);
  function updateHints(dt) {
    BOOK.peek = 0;
    if (APP.anim || APP.drag || APP.press) return;
    const s = BOOK.split;
    const start = s === 0 ? 2.2 : 7;
    if (APP.idle > start && s <= N - 2) {
      const c = (APP.idle - start) % 3.4;
      BOOK.peek = 8 * bump(c, 0.5, 1.5) * (s === 0 ? 1 : 0.8);
    }
    if (s === 0 && !APP.everOpened && !APP.noAuto && APP.idle > 9) startTurn(+1);
  }
  function drawHint(now) {
    if (APP.anim || APP.drag || APP.press) return;
    const s = BOOK.split, start = s === 0 ? 2.2 : 7;
    if (APP.idle < start) return;
    const c = (APP.idle - start) % 3.4;
    const F = BOOK.frames;
    const top = s === 0 ? F[0] : F[Math.min(s, N - 1)];
    const base = top.front;
    const p0 = proj([base[0] + top.d[0] * 0.86, -0.36, base[2] + top.d[2] * 0.86 + 0.02]);
    const swipe = s <= N - 2 ? smooth(1.5, 2.6, c) : 0;
    const x = p0[0] - swipe * pageWidthPx() * 0.5, y = p0[1] + 10 * R.dpr * R.k;
    const alpha = Math.min(smooth(0.0, 0.4, c), 1 - smooth(2.7, 3.3, c)) * Math.min(1, (APP.idle - start) * 2);
    const press = c < 0.5 ? 0 : clamp((c - 0.5) / 0.7, 0, 1);
    drawHand(R.ctx, x, y, 1.05 * R.dpr * R.k * Math.max(0.8, Math.min(R.cssW, R.cssH) / 700), alpha * 0.92, press < 1 ? press : 0);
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

  /* ---------- 描画 ---------- */
  function render(now) {
    const k = openness();
    const fr = lerpFrame(APP.frClosed, APP.frOpen, easeInOut(k));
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
    drawHint(now);
    if (APP.fade > 0) { ctx.fillStyle = 'rgba(12,7,4,' + APP.fade + ')'; ctx.fillRect(0, 0, R.W, R.H); }
  }

  function wobbling(now) {
    const k = BOOK.split - 1;
    if (k < 0 || k >= BOOK.spreads.length) return false;
    for (const pc of BOOK.spreads[k].pieces) if (pc.wob && now - pc.wob.t < 2.2) return true;
    return false;
  }

  function loop(ts) {
    requestAnimationFrame(loop);
    const now = ts / 1000;
    let dt = APP.last ? now - APP.last : 0.016; APP.last = now;
    if (dt > 0.1) dt = 0.1;
    if (!APP.anim && !APP.drag && !APP.press) APP.idle += dt;
    if (APP.cool > 0) APP.cool -= dt;
    APP.fade = Math.max(0, APP.fade - dt / 1.3);
    stepAnim(dt, now);
    if (APP.queue && !APP.anim && !APP.drag && !APP.press && APP.cool <= 0) {
      const q = APP.queue; APP.queue = null;
      if (performance.now() - q.t < 1500) startTurn(q.dir);
    }
    updateHints(dt);
    computeFrames();
    // 静止中は 30fps に落として省電力
    const busy = APP.forceBusy || APP.anim || APP.drag || APP.fade > 0 || BOOK.peek > 0 || wobbling(now) || APP.press;
    APP.frameNo++;
    if (!busy && (APP.frameNo & 1)) return;
    const t0 = performance.now();
    render(now);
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
  requestAnimationFrame(loop);

  // テスト用フック
  window.__pop = {
    APP, BOOK, R, cam,
    turn: d => startTurn(d),
    state: () => ({ split: BOOK.split, mv: BOOK.mv && Object.assign({}, BOOK.mv), theta: BOOK.theta.slice(), k: R.k, ms: APP.stats.ms, fps: APP.stats.fps, W: R.W, H: R.H }),
    setPose: (from, to, phi) => { APP.anim = null; BOOK.mv = (from === null) ? null : { from, to, phi }; },
    setSplit: s => { APP.anim = null; BOOK.mv = null; BOOK.split = s; },
    renderMs: () => { const t = performance.now(); render(performance.now() / 1000); return performance.now() - t; },
  };
})();
