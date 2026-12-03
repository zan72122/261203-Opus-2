'use strict';
// 羊毛フェルト：進行管理・入力・描画ループ
(function () {
  const M = F60.U, S = F60.S, SC = F60.Scene, Snd = F60.Sound;
  const { clamp, lerp, smooth, rng, css, TAU } = M;
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d', { alpha: false });
  const params = new URLSearchParams(location.search);
  const DEBUG = params.has('debug');

  const G = F60.G = { W: 0, H: 0, dpr: 1, U: 10, ss: 1 };
  const N_TUFT = 7;
  // 時間設計（秒）：どんなに放っておいても転機は 47 秒前後で必ず来る
  const T = { fluffMin: 4.5, fluffMax: 8.5, pourMin: 4.5, pourMax: 15, rollMin: 7, rollMax: 20, turnBy: 46 };

  let seed = params.has('seed') ? (parseInt(params.get('seed'), 10) || 1) : ((Date.now() % 100000) + 1);
  let mat = null, bgCanvas = null, wetTmp = null, wetQueue = [];
  let trayLay = null, trayBg = null, trayA = 0;
  let tufts = [], items = [], dispSpecs = [], dispSprites = [];
  const fx = new F60.FX();
  let jug = null;
  let state = 'fluff', stateT = 0, sessT = 0, frame = 0;
  let quality = 1, emaDt = 1 / 60, perfAcc = 0, fpsShow = 60;
  const pointers = new Map();
  let lastInput = 99, touchAmt = 0, pourHold = 0, lastDrag = 0;
  let jobs = [];
  let tmpCanvas = null;
  let fade = 1, fadeTarget = 0, onFaded = null;
  let replay = { a: 0, x: 0, y: 0, r: 0 };
  let guide = { a: 0, x: 0, y: 0, ang: 0, idx: 0, t: 0, vx: 0, vy: 0, px: 0, py: 0 };
  let timeScale = params.has('speed') ? parseFloat(params.get('speed')) || 1 : 1;
  let splashAcc = 0, rippleAcc = 0, foamAcc = 0, soapAcc = 0, fluffSnd = 0, autoTarget = -1, autoAng = 0;
  let turnInfo = null, compRR = 0, pourTotal = 0, idleT = 0;
  let paused = false;
  let workMs = 0;
  const FLAGS = {};
  const PROF = {};
  function prof(k, t0) { const d = performance.now() - t0; k = state + ':' + k; const o = PROF[k] || (PROF[k] = { sum: 0, max: 0, n: 0 }); o.sum += d; o.max = Math.max(o.max, d); o.n++; o.avg = +(o.sum / o.n).toFixed(2); }
  const marks = {}; // 検証用タイムスタンプ

  // ------------------------------------------------------------ 画面サイズ
  function resize() {
    const W = Math.max(320, window.innerWidth), H = Math.max(320, window.innerHeight);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    const maxPix = 3.3e6; // iPad Pro でも重くなりすぎない上限
    if (W * H * dpr * dpr > maxPix) dpr = Math.sqrt(maxPix / (W * H));
    dpr = Math.max(0.75, dpr);
    const oldU = G.U, oldW = G.W, oldH = G.H;
    G.W = W; G.H = H; G.dpr = dpr; G.U = Math.min(W, H) / 100; G.ss = Math.min(dpr, 1.5);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    S.buildShared(G.ss);
    if (mat) { freeCanvas(mat.dry); freeCanvas(mat.wet); }
    mat = S.buildMat(W, H, G.U, dpr, 4242);
    resetBg();
    if (tufts.length && oldW) {
      const k = G.U / oldU;
      for (const t of tufts) {
        t.x = clamp(t.x * W / oldW, mat.rect.x + t.R * 0.5, mat.rect.x + mat.rect.w - t.R * 0.5);
        t.y = clamp(t.y * H / oldH, mat.rect.y + t.R * 0.5, mat.rect.y + mat.rect.h - t.R * 0.5);
        t.R *= k; t.ballR *= k; t.U = G.U;
      }
      if (jug) { jug.U = G.U; jug.rb = G.U * 8.6; jug.streamLen = G.U * 5.5; }
    }
    trayLay = SC.trayLayout(W, H, G.U, N_TUFT);
    freeCanvas(trayBg); trayBg = null;
    if (state === 'after') { trayBg = SC.buildTray(W, H, G.U, dpr, trayLay, seed); retargetItems(); }
    else if (tufts.length) jobs.push(trayJob);
  }

  // ------------------------------------------------------------ セッション
  function freeCanvas(c) { if (c) { c.width = 1; c.height = 1; } }
  function newSession(sd) {
    // 前回のスプライトを解放
    for (const t of tufts) t.dispose();
    for (const d of dispSprites) if (d) { freeCanvas(d.img); freeCanvas(d.gloss); }
    freeCanvas(trayBg); trayBg = null;
    seed = sd;
    const r = rng(seed);
    const specs = SC.sessionColors(r, N_TUFT);
    const R = G.U * 13.2;
    const rect = mat.rect;
    const inner = { x: rect.x + G.U * 2, y: rect.y + G.U * 2, w: rect.w - G.U * 4, h: rect.h - G.U * 4 };
    const pos = SC.layoutTufts(inner, N_TUFT, R, r);
    tufts = specs.map((sp, i) => {
      const Ri = R * (0.88 + r() * 0.24);
      return new F60.Tuft({ idx: i, x: pos[i][0], y: pos[i][1], R: Ri, ballR: Ri * 0.47, colors: sp.colors, pattern: sp.pattern, seed: seed * 13 + i * 101, ss: G.ss, U: G.U, nFibers: 190 });
    });
    let maxS = 0; for (const t of tufts) maxS = Math.max(maxS, t.cloudS);
    if (!tmpCanvas || tmpCanvas.width < maxS) tmpCanvas = M.canvas(maxS, maxS);
    jobs = [];
    for (const t of tufts) jobs.push(() => t.wetCloudSteps());
    for (const t of tufts) jobs.push(() => t.fuzzySteps());
    for (const t of tufts) jobs.push(() => t.finalSteps());
    jobs.push(trayJob);
    // 展示品
    const nDisp = trayLay.cells.length - N_TUFT;
    dispSpecs = SC.displaySpecs(rng(seed + 999), nDisp);
    dispSprites = new Array(nDisp).fill(null);
    dispSpecs.forEach((sp, i) => jobs.push(function* () {
      const cs = trayLay.cs;
      const rr = sp.shape === 'ball' ? cs * (0.27 + rng(sp.seed)() * 0.09) : cs * 0.39;
      dispSprites[i] = yield* S.renderFeltSteps({ shape: sp.shape, r: rr, colors: sp.colors, pattern: sp.pattern, fuzz: 0, seed: sp.seed, ss: G.ss, rot: sp.rot });
    }));
    fx.clear();
    jug = new SC.Jug(G.U);
    jug.px = jug.tx = G.W + G.U * 30; jug.py = jug.ty = -G.U * 30;
    items = []; trayA = 0;
    resetBg();
    replay.a = 0; guide.a = 0; turnInfo = null;
    sessT = 0; touchAmt = 0; lastInput = 0; pourTotal = 0; pourHold = 0; lastDrag = 0;
    for (const k in marks) delete marks[k];
    setState('fluff');
  }

  function setState(s) {
    state = s; stateT = 0;
    marks[s] = sessT;
    if (s === 'pour') {
      jug.vis = 0;
      const t0 = tufts[0];
      jug.px = G.W + G.U * 10; jug.py = -G.U * 20;
      jug.tx = G.W * 0.62; jug.ty = G.H * 0.4;
      Snd.whoosh();
    } else if (s === 'roll') {
      jug.pouring = false; lastDrag = 0;
      Snd.setPour(0);
    } else if (s === 'turn') {
      Snd.setRoll(0);
      for (const t of tufts) { if (!t.fuzzy) t.buildFuzzy(); if (!t.final) t.buildFinal(); }
      const order = tufts.slice().sort((a, b) => a.x - b.x);
      turnInfo = { order, popped: new Array(order.length).fill(false), shimmer: false };
      for (const t of tufts) t.quiver = 0.6;
    } else if (s === 'after') {
      enterAfter();
    }
  }

  // ------------------------------------------------------------ 余韻：箱に並べる
  function enterAfter() {
    // 未完成のスプライトはここで仕上げる
    runJobs(1e9);
    if (!trayBg) trayBg = SC.buildTray(G.W, G.H, G.U, G.dpr, trayLay, seed);
    const list = [];
    tufts.forEach((t) => {
      list.push({ kind: 'mine', tuft: t, sprite: t.final, hue: M.hue(t.colors[0]), r: Math.min(t.ballR, trayLay.cs * 0.37), gloss: 1.0 });
    });
    dispSpecs.forEach((sp, i) => {
      const spr = dispSprites[i];
      if (!spr) return;
      list.push({ kind: 'disp', sprite: spr, hue: M.hue(sp.colors[0]), r: spr.r, gloss: 0.5 });
    });
    // 色相順に並べて虹のように
    list.forEach((it) => { if (it.hue < 0) it.hue = 400; });
    list.sort((a, b) => a.hue - b.hue);
    const cells = trayLay.cells;
    const nMine = list.filter((i) => i.kind === 'mine').length;
    items = list.slice(0, cells.length).map((it, k) => {
      const c = cells[k];
      const o = {
        kind: it.kind, sprite: it.sprite, r: it.r, gloss: it.gloss, hue: it.hue,
        x: c.x, y: c.y, cx: c.x, cy: c.y, h: 0, hv: 0, sq: 0, alpha: 1, landed: false,
        pitch: 392 * Math.pow(2, Math.floor((it.hue % 360) / 360 * 8) * 2 / 12), cell: k,
      };
      if (it.kind === 'mine') {
        const t = it.tuft;
        o.sx = t.x; o.sy = t.y; o.fly = 0; o.delay = 0.45 + list.filter((q, j) => j < list.indexOf(it) && q.kind === 'mine').length * 0.14;
        o.dur = 0.95; o.scale0 = t.ballR / it.r;
        o.x = t.x; o.y = t.y;
      } else {
        o.delay = 0.15 + Math.random() * 1.1; o.alpha = 0; o.h = 0.5; o.fly = -1;
      }
      return o;
    });
    void nMine;
  }
  function retargetItems() {
    items.forEach((o) => {
      const c = trayLay.cells[o.cell]; if (!c) return;
      o.cx = c.x; o.cy = c.y; if (o.fly < 0 || o.fly >= 1) { o.x = c.x; o.y = c.y; }
    });
  }

  // ------------------------------------------------------------ マットの濡れ（背景に少しずつ焼き込む）
  function resetBg() {
    freeCanvas(bgCanvas);
    bgCanvas = M.canvas(cv.width, cv.height);
    bgCanvas.getContext('2d').drawImage(mat.dry, 0, 0);
    wetQueue = [];
  }
  function addMatWet(x, y, r, a) {
    if (wetQueue.length < 24) wetQueue.push([x, y, r, a]);
  }
  function flushWet() {
    if (!wetQueue.length || frame % 3) return;
    const d = G.dpr;
    const bx = bgCanvas.getContext('2d');
    for (const [x, y, r, a] of wetQueue.splice(0, 8)) {
      const X0 = Math.max(0, Math.floor((x - r) * d)), Y0 = Math.max(0, Math.floor((y - r) * d));
      const X1 = Math.min(bgCanvas.width, Math.ceil((x + r) * d)), Y1 = Math.min(bgCanvas.height, Math.ceil((y + r) * d));
      const w = X1 - X0, h = Y1 - Y0;
      if (w <= 0 || h <= 0) continue;
      if (!wetTmp || wetTmp.width < w || wetTmp.height < h) wetTmp = M.canvas(Math.max(w, wetTmp ? wetTmp.width : 0), Math.max(h, wetTmp ? wetTmp.height : 0));
      const tx = wetTmp.getContext('2d');
      tx.globalCompositeOperation = 'copy';
      tx.drawImage(mat.wet, X0, Y0, w, h, 0, 0, w, h);
      tx.globalCompositeOperation = 'destination-in';
      const cx = x * d - X0, cy = y * d - Y0;
      const g = tx.createRadialGradient(cx, cy, 0, cx, cy, r * d);
      g.addColorStop(0, 'rgba(0,0,0,' + a + ')'); g.addColorStop(0.6, 'rgba(0,0,0,' + (a * 0.6) + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
      tx.fillStyle = g; tx.fillRect(0, 0, w, h);
      tx.globalCompositeOperation = 'source-over';
      bx.drawImage(wetTmp, 0, 0, w, h, X0, Y0, w, h);
    }
  }

  // ------------------------------------------------------------ 下ごしらえのジョブ
  function trayJob() { return (function* () { trayBg = yield* SC.buildTraySteps(G.W, G.H, G.U, G.dpr, trayLay, seed); })(); }
  function runJobs(budget) {
    const t0 = performance.now();
    while (jobs.length && performance.now() - t0 < budget) {
      const j = jobs[0];
      if (typeof j === 'function') {
        const r = j();
        if (r && typeof r.next === 'function') jobs[0] = r; else jobs.shift();
        continue;
      }
      if (j.next().done) jobs.shift();
    }
  }

  // ------------------------------------------------------------ 入力
  function toXY(e) { return [e.clientX, e.clientY]; }
  function onDown(e) {
    e.preventDefault();
    Snd.init();
    const [x, y] = toXY(e);
    pointers.set(e.pointerId, { x, y, fx: x, fy: y, vx: 0, vy: 0, t0: performance.now(), moved: 0, sx: x, sy: y });
    lastInput = 0;
    tap(x, y, true);
  }
  function onMove(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    const [x, y] = toXY(e);
    p.moved += Math.hypot(x - p.x, y - p.y);
    p.x = x; p.y = y;
    lastInput = 0;
  }
  function onUp(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    Snd.init();
  }
  cv.addEventListener('pointerdown', onDown, { passive: false });
  window.addEventListener('pointermove', onMove, { passive: false });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('touchend', () => Snd.init(), { passive: true });
  ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu'].forEach((ev) => document.addEventListener(ev, (e) => e.preventDefault(), { passive: false }));
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  window.addEventListener('resize', () => { clearTimeout(resize._t); resize._t = setTimeout(resize, 120); });
  document.addEventListener('visibilitychange', () => { paused = document.hidden; if (paused) { Snd.setPour(0); Snd.setRoll(0); } });

  function nearestTuft(x, y) {
    let best = null, bd = 1e9;
    for (const t of tufts) { const d = Math.hypot(t.x - x, t.y - y) - t.visR(); if (d < bd) { bd = d; best = t; } }
    return [best, bd];
  }

  // タッチした瞬間の反応（どこを触っても何かが起きる）
  function tap(x, y) {
    const U = G.U;
    if (fx.popAt(x, y, U * 3)) Snd.pop();
    if (fade > 0.3) return;
    if (state === 'fluff') {
      const [t, d] = nearestTuft(x, y);
      if (t && d < U * 10) {
        // ふわっ
        const fb = t.fibers;
        for (let i = 0; i < fb.length; i++) {
          const fxp = t.x + fb[i].cx * t.R, fyp = t.y + fb[i].cy * t.R;
          const dd = Math.hypot(fxp - x, fyp - y);
          if (dd < U * 14) {
            const k = (1 - dd / (U * 14)) * U * 2.2;
            const a = Math.atan2(fyp - y, fxp - x);
            t.dispX[i] += Math.cos(a) * k; t.dispY[i] += Math.sin(a) * k;
          }
        }
        for (let k = 0; k < 3; k++) fx.addWisp(x + (Math.random() - 0.5) * U * 4, y + (Math.random() - 0.5) * U * 4, t.colors[Math.random() < 0.7 ? 0 : (t.colors[1] ? 1 : 0)], U, (Math.random() - 0.5) * 200, (Math.random() - 0.5) * 200);
        Snd.fluff();
      }
      touchAmt += 0.6;
    } else if (state === 'roll') {
      const [t] = nearestTuft(x, y);
      if (t) {
        t.spin += (Math.random() - 0.5) * 6; t.F = Math.min(0.97, t.F + 0.02); t.squash = 0.6; Snd.blip(0.06);
        for (let k = 0; k < 3; k++) fx.addFoam(x + (Math.random() - 0.5) * U * 4, y + (Math.random() - 0.5) * U * 4, U * (1.4 + Math.random() * 1.6), Math.hypot(t.x - x, t.y - y) < t.visR() ? t : null);
      }
    } else if (state === 'after') {
      if (replay.a > 0.6 && Math.hypot(x - replay.x, y - replay.y) < replay.r * 1.6) {
        Snd.note(523, 0.15);
        fadeTarget = 1;
        onFaded = () => { newSession((seed * 7 + 13) % 100000 + 1); fadeTarget = 0; };
        return;
      }
      let best = null, bd = 1e9;
      for (const o of items) { const d = Math.hypot(o.x - x, o.y - y); if (d < bd) { bd = d; best = o; } }
      if (best && bd < trayLay.cs * 1.2 && best.landed && best.h < 0.05) {
        best.hv = 2.6; best.landed = false; best.sq = -0.25;
        Snd.note(best.pitch, 0.16);
        // となりも少し揺れる
        for (const o of items) {
          if (o === best) continue;
          const d = Math.hypot(o.x - best.x, o.y - best.y);
          if (d < trayLay.cs * 1.5 && o.landed) { o.sq = 0.12; }
        }
      }
    }
  }

  // ------------------------------------------------------------ 更新
  function update(dt) {
    sessT += dt; stateT += dt; lastInput += dt; frame++;
    const U = G.U;
    // 指の速度
    let anyDown = pointers.size > 0;
    for (const p of pointers.values()) {
      const vx = (p.x - p.fx) / dt, vy = (p.y - p.fy) / dt;
      p.vx = lerp(p.vx, vx, 0.5); p.vy = lerp(p.vy, vy, 0.5);
      p.fx = p.x; p.fy = p.y;
    }

    if (state === 'fluff') updateFluff(dt, anyDown);
    else if (state === 'pour') updatePour(dt, anyDown);
    else if (state === 'roll') updateRoll(dt, anyDown);
    else if (state === 'turn') updateTurn(dt);
    else if (state === 'after') updateAfter(dt);

    if (state !== 'after') {
      for (const t of tufts) t.update(dt, sessT);
      relax(dt);
      let p0 = performance.now();
      // 濡れの合成は1フレーム1つまで（順番に）
      for (let k = 0; k < tufts.length; k++) {
        const t = tufts[(compRR + k) % tufts.length];
        if (t.compDirty && !t.wetDone && frame - (t.lastComp || 0) >= 3) { t.lastComp = frame; t.updateComp(tmpCanvas); compRR = (compRR + k + 1) % tufts.length; break; }
      }
      prof('comp', p0);
    }
    if (jug) {
      if (state !== 'pour') { jug.vis = Math.max(0, jug.vis - dt * 1.4); jug.tx = G.W + U * 25; jug.ty = -U * 25; }
      else jug.vis = Math.min(1, jug.vis + dt * 1.6);
      jug.update(dt, G.W, G.H);
      if (jug.vis > 0.3 && Math.random() < dt * 7) {
        const b = jug.body();
        fx.addSteam(b[0] + (Math.random() - 0.5) * jug.rb * 0.9, b[1] + (Math.random() - 0.5) * jug.rb * 0.9, U * (2 + Math.random() * 2.2), jug);
      }
    }
    fx.update(dt, () => Snd.blip(0.03));
    let p1 = performance.now();
    flushWet();
    prof('matwet', p1);
    p1 = performance.now();
    // 下ごしらえ（1フレームあたりの時間を決めて少しずつ）
    runJobs(emaDt < 1 / 40 ? 5 : 2.5);
    prof('jobs', p1);
    // フェード
    const fk = 1 - Math.exp(-dt * 4);
    fade += (fadeTarget - fade) * fk;
    if (fadeTarget === 1 && fade > 0.985 && onFaded) { const f = onFaded; onFaded = null; f(); }
    // ヒント
    const wantGuide = (state === 'fluff' && lastInput > 2.5 && stateT > 1.5) || (state === 'roll' && lastDrag > 2.2);
    guide.a += ((wantGuide ? 1 : 0) - guide.a) * (1 - Math.exp(-dt * 3));
    guide.t += dt;
    replay.a += ((state === 'after' && stateT > 6.5 ? 1 : 0) - replay.a) * (1 - Math.exp(-dt * 2.5));
    replay.r = U * 4.2; replay.x = G.W - U * 7; replay.y = G.H - U * 7;
  }

  function relax(dt) {
    const rect = mat.rect;
    const k = Math.min(1, dt * 5);
    const loose = state === 'fluff' || state === 'pour';
    for (let i = 0; i < tufts.length; i++) {
      for (let j = i + 1; j < tufts.length; j++) {
        const a = tufts[i], b = tufts[j];
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
        const minD = (a.visR() + b.visR()) * (loose ? 0.7 : 1.08);
        if (d < minD) {
          const push = (minD - d) * 0.5 * k;
          a.x -= dx / d * push; a.y -= dy / d * push; b.x += dx / d * push; b.y += dy / d * push;
        }
      }
    }
    for (const t of tufts) {
      const r = t.visR() * (loose ? 0.6 : 1.0);
      t.x = clamp(t.x, rect.x + r, rect.x + rect.w - r);
      t.y = clamp(t.y, rect.y + r, rect.y + rect.h - r);
    }
  }

  function updateFluff(dt, anyDown) {
    const U = G.U;
    for (const p of pointers.values()) {
      const sp = Math.hypot(p.vx, p.vy);
      let hit = 0;
      for (const t of tufts) hit += t.tug(p.x, p.y, p.vx, p.vy, U * 10, dt);
      if (hit && sp > 120) {
        touchAmt += dt;
        if (Math.random() < dt * sp / 160) {
          const [t] = nearestTuft(p.x, p.y);
          fx.addWisp(p.x, p.y, t.colors[Math.random() < 0.7 || !t.colors[1] ? 0 : 1], U, p.vx, p.vy);
        }
        fluffSnd -= dt;
        if (fluffSnd <= 0) { Snd.fluff(); fluffSnd = 0.22 + Math.random() * 0.2; }
      }
      // やさしく押される
      for (const t of tufts) {
        const d = Math.hypot(t.x - p.x, t.y - p.y);
        if (d < t.R) { t.vx += p.vx * dt * 0.6; t.vy += p.vy * dt * 0.6; }
      }
    }
    if (anyDown) touchAmt += dt * 0.5;
    if (stateT > T.fluffMax || (stateT > T.fluffMin && touchAmt > 3)) setState('pour');
  }

  function updatePour(dt, anyDown) {
    const U = G.U;
    let manual = false;
    if (anyDown && jug.vis > 0.4) {
      const p = pointers.values().next().value;
      jug.tx = p.x; jug.ty = p.y; manual = true; jug.pouring = true;
      pourHold = 0.9;
    } else if (pourHold > 0) {
      // 指を離しても少しのあいだ注ぎつづける（タップだけでも水がかかる）
      pourHold -= dt; manual = true; jug.pouring = true;
    } else if (lastInput > 2.0 && stateT > 1.4) {
      // 自動で注ぐ：いちばん乾いている羊毛へ
      if (autoTarget < 0 || !tufts[autoTarget] || tufts[autoTarget].wet > 0.96) {
        let best = -1, bw = 2;
        tufts.forEach((t, i) => { if (t.wet < bw) { bw = t.wet; best = i; } });
        autoTarget = best;
      }
      const t = tufts[autoTarget];
      if (t) {
        autoAng += dt * 2.4;
        jug.tx = t.x + Math.cos(autoAng) * t.R * 0.42; jug.ty = t.y + Math.sin(autoAng) * t.R * 0.42;
        jug.pouring = Math.hypot(jug.px - jug.tx, jug.py - jug.ty) < t.R * 1.2;
      }
    } else jug.pouring = false;
    if (!manual && lastInput <= 2.0) jug.pouring = false;
    if (jug.pouring && jug.tilt > 0.35) {
      const ix = jug.px, iy = jug.py;
      let onWool = false;
      for (const t of tufts) if (t.pour(ix, iy, dt * 0.85)) onWool = true;
      // マットの上を水が流れて、近くの羊毛のふちから染みていく
      pourTotal += dt;
      for (const t of tufts) {
        const dx = ix - t.x, dy = iy - t.y, d = Math.hypot(dx, dy);
        if (d < t.R * 1.4) continue;
        const reach = U * 50 + pourTotal * U * 9;
        if (d > reach) continue;
        const ex = t.x + dx / d * t.R * 0.45, ey = t.y + dy / d * t.R * 0.45;
        t.pour(ex, ey, dt * 0.45 * Math.sqrt(1 - d / reach));
      }
      addMatWet(ix, iy, U * 7, 0.18);
      splashAcc += dt; rippleAcc += dt; foamAcc += dt; soapAcc += dt;
      while (splashAcc > 0.035) {
        splashAcc -= 0.035;
        for (let k = 0; k < 2; k++) {
          const a = Math.random() * TAU, s = 60 + Math.random() * 170;
          fx.addDrop(ix, iy, Math.cos(a) * s, Math.sin(a) * s, 120 + Math.random() * 180, U * (0.18 + Math.random() * 0.3));
        }
      }
      if (rippleAcc > 0.16) { rippleAcc = 0; fx.addRipple(ix, iy, U * (5 + Math.random() * 4), onWool ? 0.18 : 0.4); }
      if (foamAcc > 0.1) {
        foamAcc = 0;
        const [t, d] = nearestTuft(ix, iy);
        fx.addFoam(ix + (Math.random() - 0.5) * U * 5, iy + (Math.random() - 0.5) * U * 5, U * (2 + Math.random() * 2.5), d < 0 ? t : null);
      }
      if (soapAcc > 0.7) { soapAcc = 0; fx.addSoap(ix + (Math.random() - 0.5) * U * 4, iy + (Math.random() - 0.5) * U * 4, U * (1.4 + Math.random() * 2)); }
      Snd.setPour(1);
      if (Math.random() < dt * 8) Snd.blip(0.035);
    } else Snd.setPour(0);
    // 進み具合
    const allWet = tufts.every((t) => t.wet > 0.9);
    if (stateT > T.pourMax - 3 || sessT > T.turnBy - T.rollMin - 4) {
      // 保険：残りを一気に染み込ませる
      for (const t of tufts) {
        if (t.wet < 0.97) {
          if (!t.blobs.length) t.blobs.push({ x: 0, y: 0, r: 0.2, wick: 1 });
          for (const b of t.blobs) b.r = Math.min(2, b.r + dt * 0.9);
          t.compDirty = true;
        }
      }
    }
    if ((allWet && stateT > T.pourMin) || stateT > T.pourMax) {
      for (const t of tufts) { if (!t.wetDone) { t.forceWet(1); t.recomputeWet(); } }
      setState('roll');
    }
  }

  function updateRoll(dt, anyDown) {
    const U = G.U;
    for (const t of tufts) if (!t.fuzzy && t.F > 0.12) t.buildFuzzy();
    let maxSp = 0;
    const K = U * 290;
    const rollers = [];
    lastDrag += dt;
    for (const p of pointers.values()) { rollers.push({ x: p.x, y: p.y, vx: p.vx, vy: p.vy, k: 1 }); if (Math.hypot(p.vx, p.vy) > U * 25) lastDrag = 0; }
    // 見本の指（放っておく・トントンするだけのときは自分で転がす）
    if (!anyDown && lastDrag > 2.2) {
      const t = tufts[guide.idx % tufts.length];
      guide.ang += dt * 5.2;
      const rr = t.visR() * 0.45;
      const nx = t.x + Math.cos(guide.ang) * rr, ny = t.y + Math.sin(guide.ang) * rr;
      guide.vx = (nx - guide.px) / dt; guide.vy = (ny - guide.py) / dt;
      if (Math.hypot(guide.vx, guide.vy) > U * 300) { guide.vx = 0; guide.vy = 0; }
      guide.px = nx; guide.py = ny;
      guide.x = nx; guide.y = ny;
      rollers.push({ x: nx, y: ny, vx: guide.vx, vy: guide.vy, k: 0.55 });
      if (guide.t > 3.2) { guide.t = 0; guide.idx++; }
    } else { guide.t = 0; }
    for (const p of rollers) {
      const sp = Math.min(Math.hypot(p.vx, p.vy), U * 250);
      if (sp > maxSp && p.k === 1) maxSp = sp;
      for (const t of tufts) {
        const d = Math.hypot(t.x - p.x, t.y - p.y);
        const vr = t.visR();
        const prox = 1 - smooth(vr * 0.7, vr * 2.6, d);
        const w = (0.3 + 0.7 * prox) * p.k;
        const vx = p.vx * Math.min(1, U * 250 / Math.max(1, sp)), vy = p.vy * Math.min(1, U * 250 / Math.max(1, sp));
        const s = t.roll(vx, vy, w, dt);
        t.F = Math.min(0.97, t.F + s * dt / K);
        if (prox > 0.05) {
          t.vx += (vx * 0.45 - t.vx) * prox * Math.min(1, dt * 5);
          t.vy += (vy * 0.45 - t.vy) * prox * Math.min(1, dt * 5);
          const cr = ((t.x - p.x) * vy - (t.y - p.y) * vx) / (d * d + vr * vr);
          t.spin += cr * prox * dt * 0.6;
        }
        // 泡が押し出される
        if (prox > 0.4 && sp > 80 && Math.random() < dt * sp / 120) {
          fx.addFoam(p.x + (Math.random() - 0.5) * U * 3, p.y + (Math.random() - 0.5) * U * 3, U * (1.6 + Math.random() * 2), t);
          if (Math.random() < 0.15) fx.addSoap(p.x, p.y, U * (1 + Math.random() * 1.6));
          if (Math.random() < 0.3 && p.k === 1) Snd.blip(0.04);
          addMatWet(p.x, p.y, U * 6, 0.06);
        }
      }
    }
    Snd.setRoll(maxSp / (U * 120));
    // 何もしなくても少しずつ、遅れている子は追いつく
    let sum = 0, mn = 1;
    for (const t of tufts) { sum += t.F; mn = Math.min(mn, t.F); }
    const avg = sum / tufts.length;
    for (const t of tufts) {
      let inc = dt * (lastDrag > 2.2 ? 0.04 : 0.012);
      if (t.F < avg - 0.08) inc += dt * 0.05;
      if (stateT > T.rollMax - 6 || sessT > T.turnBy - 6) inc += dt * 0.2;
      t.F = Math.min(0.97, t.F + inc);
    }
    if ((stateT > T.rollMin && (mn >= 0.86 || (avg > 0.88 && mn > 0.75))) || stateT > T.rollMax || sessT > T.turnBy) setState('turn');
  }

  function updateTurn(dt) {
    const U = G.U;
    const ti = turnInfo;
    const pent = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5];
    ti.order.forEach((t, i) => {
      t.F = Math.min(1, t.F + dt * 0.8);
      const st = 0.55 + i * 0.21;
      const tt = stateT - st;
      if (tt > 0) {
        t.shrink = clamp(tt / 0.72, 0, 1);
        t.fiberA = 1 - smooth(0.2, 0.62, t.shrink);
        t.finalA = smooth(0.38, 0.6, t.shrink);
        if (t.shrink >= 0.45 && !ti.popped[i]) {
          ti.popped[i] = true;
          if (!marks.firstPop) marks.firstPop = sessT;
          Snd.kyu(pent[i % pent.length]);
          t.squash = 1; t.gloss = 1.9; t.spin = 0;
          fx.burstFoam(t, U);
          const r = t.ballR;
          for (let k = 0; k < 14; k++) {
            const a = k / 14 * TAU + Math.random() * 0.3, s = 120 + Math.random() * 160;
            fx.addDrop(t.x + Math.cos(a) * r, t.y + Math.sin(a) * r, Math.cos(a) * s, Math.sin(a) * s, 140 + Math.random() * 120, U * (0.2 + Math.random() * 0.25));
          }
          fx.addRipple(t.x, t.y, r * 2.4, 0.4);
          fx.addGlint(t.x - r * 0.4, t.y - r * 0.45, U * 4.5, 0.05);
          if (Math.random() < 0.7) fx.addSoap(t.x + r * 0.8, t.y - r * 0.6, U * (1.4 + Math.random()));
        }
      } else {
        t.quiver = Math.max(t.quiver, 0.3);
      }
      if (ti.popped[i]) t.gloss = lerp(t.gloss, 1.05, 1 - Math.exp(-dt * 2.2));
    });
    const lastPop = 0.55 + (ti.order.length - 1) * 0.21 + 0.72 * 0.45;
    if (!ti.shimmer && stateT > lastPop + 0.45) {
      ti.shimmer = true;
      Snd.shimmer();
      ti.order.forEach((t, i) => fx.addGlint(t.x - t.ballR * 0.38, t.y - t.ballR * 0.45, U * 3.6, i * 0.08));
    }
    if (stateT > lastPop + 2.0) setState('after');
  }

  function updateAfter(dt) {
    const U = G.U;
    trayA = Math.min(1, trayA + dt / 1.3);
    // ときどき、どれかがふるっと揺れる（余韻）
    idleT += dt;
    if (stateT > 4 && idleT > 1.8 + Math.random() * 1.5) {
      idleT = 0;
      const cand = items.filter((o) => o.landed && o.h === 0 && o.sq === 0);
      if (cand.length) cand[Math.floor(Math.random() * cand.length)].sq = 0.06;
    }
    for (const o of items) {
      if (o.kind === 'mine' && o.fly >= 0 && o.fly < 1) {
        if (stateT > o.delay) {
          o.fly = Math.min(1, o.fly + dt / o.dur);
          const e = M.easeInOut(o.fly);
          o.x = lerp(o.sx, o.cx, e); o.y = lerp(o.sy, o.cy, e);
          o.h = Math.sin(o.fly * Math.PI) * 1.1;
          if (o.fly >= 1) { o.h = 0; o.landed = true; o.sq = 0.2; o.hv = 0.6; Snd.note(o.pitch, 0.13); }
        }
        continue;
      }
      if (o.kind === 'disp' && o.fly < 0) {
        if (stateT > o.delay) { o.alpha = Math.min(1, o.alpha + dt * 3); o.fly = 1; o.hv = 0; }
        continue;
      }
      if (o.kind === 'disp' && o.alpha < 1) o.alpha = Math.min(1, o.alpha + dt * 3);
      // 跳ねる
      if (!o.landed || o.h > 0 || o.hv !== 0) {
        o.hv -= dt * 9; o.h += o.hv * dt;
        if (o.h <= 0) {
          o.h = 0;
          if (Math.abs(o.hv) > 0.8) { o.sq = Math.min(0.35, Math.abs(o.hv) * 0.1); o.hv = -o.hv * 0.32; if (o.kind === 'disp' && !o.landed) Snd.thud(0.25); }
          else { o.hv = 0; o.landed = true; }
        }
      }
      o.sq *= Math.exp(-dt * 7);
      if (Math.abs(o.sq) < 0.002) o.sq = 0;
    }
  }

  // ------------------------------------------------------------ 描画
  function render() {
    const { W, H, dpr, U } = G;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    const matA = state === 'after' ? 1 : 1;
    if (trayA < 1) ctx.drawImage(bgCanvas, 0, 0);
    if (state === 'after' && trayBg) {
      ctx.globalAlpha = M.easeInOut(trayA);
      ctx.drawImage(trayBg, 0, 0);
      ctx.globalAlpha = 1;
    }
    void matA;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (state !== 'after') {
      fx.drawUnder(ctx);
      for (const t of tufts) t.drawShadow(ctx);
      const order = tufts.slice().sort((a, b) => a.F - b.F || a.y - b.y);
      if (!FLAGS.noTufts) for (const t of order) t.draw(ctx, quality);
      if (!FLAGS.noFX) fx.drawFoam(ctx);
    } else {
      fx.drawFoam(ctx);
      drawItems();
    }
    if (jug && jug.vis > 0) {
      jug.drawShadow(ctx);
      jug.drawStream(ctx, U);
      jug.draw(ctx, U);
    }
    if (!FLAGS.noFX) fx.drawOver(ctx);
    drawGuide();
    drawReplay();
    if (fade > 0.002) {
      ctx.globalAlpha = Math.min(1, fade);
      ctx.fillStyle = '#2b1d12'; ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    if (DEBUG) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(4, 4, 300, 22);
      ctx.fillStyle = '#fff'; ctx.font = '13px monospace';
      ctx.fillText(state + ' t=' + sessT.toFixed(1) + ' fps=' + fpsShow.toFixed(0) + ' q=' + quality.toFixed(2) + ' jobs=' + jobs.length, 10, 20);
    }
  }

  function drawItems() {
    const sh = S.shared.shadow;
    // 影
    for (const o of items) {
      if (o.alpha <= 0) continue;
      const r = o.r * (o.kind === 'mine' && o.fly < 1 ? lerp(o.scale0, 1, M.easeInOut(o.fly)) : 1);
      const h = o.h;
      ctx.globalAlpha = o.alpha * (0.55 - Math.min(0.3, h * 0.25));
      const sr = r * (1.05 + h * 0.3);
      ctx.drawImage(sh, o.x + r * 0.2 + h * r * 0.5 - sr, o.y + r * 0.28 + h * r * 0.6 - sr * 0.9, sr * 2, sr * 1.8);
      if (h < 0.2) {
        ctx.globalAlpha = o.alpha * 0.6 * (1 - h * 5);
        const cr = r * 0.7;
        ctx.drawImage(sh, o.x + r * 0.08 - cr, o.y + r * 0.16 - cr * 0.75, cr * 2, cr * 1.5);
      }
    }
    for (const o of items) {
      if (o.alpha <= 0) continue;
      const spr = o.sprite; if (!spr) continue;
      const r = o.r * (o.kind === 'mine' && o.fly < 1 ? lerp(o.scale0, 1, M.easeInOut(o.fly)) : 1);
      const lift = 1 + o.h * 0.22;
      const k = r / spr.r * lift;
      const s = spr.size / 2 * k;
      const sq = o.sq;
      ctx.save();
      ctx.translate(o.x, o.y - o.h * r * 0.9);
      ctx.scale(1 + sq, 1 - sq);
      ctx.globalAlpha = o.alpha;
      ctx.drawImage(spr.img, -s, -s, s * 2, s * 2);
      ctx.globalAlpha = o.alpha * o.gloss;
      ctx.drawImage(spr.gloss, -s, -s, s * 2, s * 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawGuide() {
    if (guide.a < 0.02) return;
    const U = G.U;
    ctx.save();
    ctx.globalAlpha = guide.a;
    if (state === 'fluff') {
      // 触ってみて：波紋
      const t = tufts[0];
      const [x, y] = [t.x, t.y];
      for (let k = 0; k < 3; k++) {
        const ph = ((guide.t * 0.8 + k / 3) % 1);
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.5 * (1 - ph)).toFixed(3) + ')';
        ctx.lineWidth = U * 0.4;
        ctx.beginPath(); ctx.arc(x, y, U * (2 + ph * 7), 0, TAU); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.arc(x, y, U * 1.8, 0, TAU); ctx.fill();
    } else if (state === 'roll') {
      const t = tufts[guide.idx % tufts.length];
      const rr = t.visR() * 0.45;
      ctx.lineCap = 'round';
      for (let k = 0; k < 14; k++) {
        const a = guide.ang - k * 0.12;
        ctx.fillStyle = 'rgba(255,255,255,' + (0.4 * (1 - k / 14)).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(t.x + Math.cos(a) * rr, t.y + Math.sin(a) * rr, U * (1.6 - k * 0.07), 0, TAU); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = U * 0.3;
      ctx.beginPath(); ctx.arc(guide.x, guide.y, U * 2.2, 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }

  function drawReplay() {
    if (replay.a < 0.02) return;
    const { x, y, r } = replay;
    const U = G.U;
    ctx.save();
    ctx.globalAlpha = replay.a;
    const pul = 1 + Math.sin(stateT * 3) * 0.04;
    ctx.translate(x, y); ctx.scale(pul, pul);
    ctx.fillStyle = 'rgba(30,20,10,0.25)';
    ctx.beginPath(); ctx.arc(U * 0.3, U * 0.5, r, 0, TAU); ctx.fill();
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.4, 0, 0, 0, r);
    g.addColorStop(0, '#fffdf6'); g.addColorStop(1, '#eadfc9');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    // ぐるっと矢印
    ctx.strokeStyle = '#c0573f'; ctx.lineWidth = r * 0.17; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, r * 0.5, -Math.PI * 0.35, Math.PI * 1.25); ctx.stroke();
    const a = -Math.PI * 0.35;
    const ax = Math.cos(a) * r * 0.5, ay = Math.sin(a) * r * 0.5;
    ctx.fillStyle = '#c0573f';
    ctx.beginPath();
    ctx.moveTo(ax + r * 0.26, ay - r * 0.05);
    ctx.lineTo(ax - r * 0.12, ay - r * 0.22);
    ctx.lineTo(ax - r * 0.02, ay + r * 0.2);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // ------------------------------------------------------------ ループ
  let last = 0;
  function loop(ts) {
    requestAnimationFrame(loop);
    if (!last) last = ts;
    let rawDt = (ts - last) / 1000; last = ts;
    if (paused) return;
    const dt = Math.min(rawDt, 1 / 20) * timeScale;
    emaDt = lerp(emaDt, Math.min(rawDt, 0.1), 0.05);
    perfAcc += rawDt;
    if (perfAcc > 1) {
      perfAcc = 0;
      fpsShow = 1 / emaDt;
      // 重い時は繊維の本数を減らす
      if (emaDt > 1 / 44 && quality > 0.4) quality = Math.max(0.4, quality - 0.1);
      else if (emaDt < 1 / 57 && quality < 1) quality = Math.min(1, quality + 0.05);
    }
    const w0 = performance.now();
    if (dt > 0) update(dt);
    const w1 = performance.now();
    render();
    prof('render', w1); prof('update', w0);
    workMs = lerp(workMs, performance.now() - w0, 0.05);
  }

  // ------------------------------------------------------------ 検証用フック
  window.F60dbg = {
    get state() { return state; }, get sessT() { return sessT; }, get stateT() { return stateT; },
    flags: FLAGS, resetProf() { for (const k in PROF) delete PROF[k]; },
    get quality() { return quality; }, get workMs() { return workMs; }, get prof() { return JSON.parse(JSON.stringify(PROF)); }, get fps() { return 1 / emaDt; }, get jobs() { return jobs.length; },
    get marks() { return Object.assign({}, marks); },
    tufts: () => tufts.map((t) => ({ x: t.x, y: t.y, F: t.F, wet: t.wet, shrink: t.shrink })),
    speed(k) { timeScale = k; },
    // 指定時間ぶんを即座に進める（描画なし）
    // 検証用：指を入れる（down=false で離す）
    touch(id, x, y, down) {
      if (down === false) { pointers.delete(id); return; }
      const p = pointers.get(id);
      if (!p) { pointers.set(id, { x, y, fx: x, fy: y, vx: 0, vy: 0, t0: 0, moved: 0, sx: x, sy: y }); lastInput = 0; tap(x, y); }
      else { p.x = x; p.y = y; lastInput = 0; }
    },
    advance(sec, step) { step = step || 1 / 60; for (let t = 0; t < sec; t += step) update(step); render(); },
    goto(s) { setState(s); },
    setQuality(q) { quality = q; },
  };

  resize();
  newSession(seed);
  requestAnimationFrame(loop);
})();
