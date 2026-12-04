'use strict';
// 羊毛フェルト：進行管理・入力・遊びの分岐・描画ループ
(function () {
  const M = F60.U, S = F60.S, SC = F60.Scene, Snd = F60.Sound, RS = F60.Res, TL = F60.Tools;
  const { clamp, lerp, smooth, rng, TAU } = M;
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d', { alpha: false });
  const params = new URLSearchParams(location.search);
  const DEBUG = params.has('debug');

  const G = F60.G = { W: 0, H: 0, dpr: 1, U: 10, ss: 1 };
  const N_TUFT = 7;
  // 時間設計（秒）：どんなに放っておいても最初の「ぎゅっ」は 46 秒前後までに必ず来る
  const T = { fluffMin: 4.5, fluffMax: 8.5, fluffHoldMax: 16, pourMin: 4.5, pourMax: 15, rollMin: 4, turnBy: 46, rollMax: 150 };
  const PENT = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5];

  let seed = params.has('seed') ? (parseInt(params.get('seed'), 10) || 1) : ((Date.now() % 100000) + 1);
  let mat = null, bgCanvas = null, wetTmp = null, wetQueue = [];
  let trayLay = null, trayBg = null, trayA = 0;
  let tufts = [], items = [], dispSpecs = [], dispSprites = [], pastRecs = [], pastSprites = [];
  let saved = RS.load();
  const fx = new F60.FX();
  const puddles = new TL.Puddles(), pieces = new TL.Pieces(), ice = new TL.Ice(), needles = new TL.Needles();
  let sponge = null, hot = null, cold = null;
  let state = 'fluff', stateT = 0, sessT = 0, frame = 0, clock = 0;
  let quality = 1, emaDt = 1 / 60, perfAcc = 0, fpsShow = 60;
  const pointers = new Map();
  let lastInput = 99, touchAmt = 0, pourHold = 0, lastDrag = 0;
  let jobs = [];
  let tmpCanvas = null;
  let fade = 1, fadeTarget = 0, onFaded = null;
  let replay = { a: 0, x: 0, y: 0, r: 0 };
  let guide = { a: 0, x: 0, y: 0, ang: 0, t: 0, vx: 0, vy: 0, px: 0, py: 0, target: null };
  let timeScale = params.has('speed') ? parseFloat(params.get('speed')) || 1 : 1;
  let splashAcc = 0, rippleAcc = 0, foamAcc = 0, soapAcc = 0, fluffSnd = 0, autoTarget = -1, autoAng = 0;
  let compRR = 0, pourTotal = 0, idleT = 0;
  let paused = false, workMs = 0;
  let finishing = false, coldTarget = null, hotTarget = null, demoPending = false, doneT = 0, shockCount = 0;
  let merging = [], tuftSeq = 100, spongeKeep = 0, iceRefill = 0, shakeT = 0, pukuT = 0, squishT = 0, hintT = 0, autoCoolT = 0;
  let ending = 'plain', endFxT = 0;
  const FLAGS = {};
  const PROF = {};
  function prof(k, t0) { const d = performance.now() - t0; k = state + ':' + k; const o = PROF[k] || (PROF[k] = { sum: 0, max: 0, n: 0 }); o.sum += d; o.max = Math.max(o.max, d); o.n++; o.avg = +(o.sum / o.n).toFixed(2); }
  const marks = {}; // 検証用タイムスタンプ
  const log = [];   // 検証用：起きた出来事
  function ev(s) { log.push([+sessT.toFixed(2), s]); if (log.length > 300) log.shift(); }

  // ------------------------------------------------------------ 置き場所
  function spots() {
    const U = G.U, rb = U * 8.6;
    return { hot: [G.W - rb * 1.4, rb * 1.3, -0.75], cold: [G.W - rb * 1.4, G.H - rb * 1.3, 0.75], sponge: [U * 10, G.H - U * 9], rb };
  }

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
    puddles.resize(W, H);
    if (tufts.length && oldW) {
      const k = G.U / oldU;
      for (const t of tufts) {
        t.x = clamp(t.x * W / oldW, mat.rect.x + t.R * 0.5, mat.rect.x + mat.rect.w - t.R * 0.5);
        t.y = clamp(t.y * H / oldH, mat.rect.y + t.R * 0.5, mat.rect.y + mat.rect.h - t.R * 0.5);
        t.R *= k; t.ballR *= k; t.finalR *= k; t.U = G.U; t.gdx *= k; t.gdy *= k;
      }
      for (const j of [hot, cold]) if (j) { j.U = G.U; j.rb = G.U * 8.6; j.streamLen = G.U * 5.5; }
      puddles.clear();
    }
    if (sponge) { sponge.dispose(); sponge = new TL.Sponge(G.U, G.ss); const sp = spots(); sponge.setHome(sp.sponge[0], sp.sponge[1]); }
    trayLay = SC.trayLayout(W, H, G.U, N_TUFT);
    freeCanvas(trayBg); trayBg = null;
    if (state === 'after') { trayBg = SC.buildTray(W, H, G.U, dpr, trayLay, seed); retargetItems(); }
    else if (tufts.length) jobs.push(trayJob);
  }

  // ------------------------------------------------------------ セッション
  function freeCanvas(c) { if (c) { c.width = 1; c.height = 1; } }
  function freeSpr(s) { if (s) { freeCanvas(s.img); freeCanvas(s.gloss); } }
  function newSession(sd) {
    // 前回のスプライトを解放
    for (const t of tufts) t.dispose();
    for (const d of dispSprites) freeSpr(d);
    for (const d of pastSprites) if (d) { if (d.parts) d.parts.forEach((q) => freeSpr(q.spr)); freeSpr(d.spr); }
    for (const o of items) if (o.fixSprite) freeSpr(o.fixSprite);
    freeCanvas(trayBg); trayBg = null;
    seed = sd;
    const r = rng(seed);
    const specs = SC.sessionColors(r, N_TUFT);
    const R = G.U * 13.2;
    const rect = mat.rect;
    const inner = { x: rect.x + G.U * 2, y: rect.y + G.U * 2, w: rect.w - G.U * 4, h: rect.h - G.U * 4 };
    const sp = spots();
    const avoid = [[sp.hot[0], sp.hot[1], sp.rb * 1.6], [sp.cold[0], sp.cold[1], sp.rb * 1.6], [sp.sponge[0], sp.sponge[1], G.U * 8]];
    const pos = SC.layoutTufts(inner, N_TUFT, R, r, avoid);
    tufts = specs.map((spc, i) => {
      const Ri = R * (0.88 + r() * 0.24);
      return new F60.Tuft({ idx: i, x: pos[i][0], y: pos[i][1], R: Ri, ballR: Ri * 0.47, colors: spc.colors, pattern: spc.pattern, seed: seed * 13 + i * 101, ss: G.ss, U: G.U, nFibers: 190 });
    });
    ensureTmp();
    jobs = [];
    for (const t of tufts) jobs.push(() => t.wetCloudSteps());
    for (const t of tufts) jobs.push(() => t.fuzzySteps());
    jobs.push(trayJob);
    // 前に作った作品（保存）→ 箱のあいたマスに並ぶ
    const cs = trayLay.cs;
    const nCells = trayLay.cells.length;
    pastRecs = saved.slice(0, nCells - 1);
    pastSprites = new Array(pastRecs.length).fill(null);
    pastRecs.forEach((rec, i) => jobs.push(function* () { pastSprites[i] = yield* pastSpriteSteps(rec, cs, seed * 7 + i * 31); }));
    // 展示品（足りないぶん）
    const nDisp = Math.max(0, nCells - 1 - pastRecs.length);
    dispSpecs = SC.displaySpecs(rng(seed + 999), nDisp);
    dispSprites = new Array(nDisp).fill(null);
    dispSpecs.forEach((spc, i) => jobs.push(function* () {
      const rr = spc.shape === 'ball' ? cs * (0.27 + rng(spc.seed)() * 0.09) : cs * 0.39;
      dispSprites[i] = yield* S.renderFeltSteps({ shape: spc.shape, r: rr, colors: spc.colors, pattern: spc.pattern, fuzz: 0, seed: spc.seed, ss: G.ss, rot: spc.rot });
    }));
    fx.clear(); puddles.clear(); pieces.clear(); ice.clear(); needles.clear();
    // 前のセッションの指はつかんでいたものを放す
    pointers.clear(); if (sponge) sponge.held = null;
    hot = new SC.Jug(G.U, 'hot'); cold = new SC.Jug(G.U, 'cold'); cold.ice = 4;
    for (const j of [hot, cold]) { j.px = j.tx = G.W + G.U * 30; j.py = j.ty = -G.U * 30; }
    cold.py = cold.ty = G.H + G.U * 30;
    if (sponge) sponge.dispose();
    sponge = new TL.Sponge(G.U, G.ss); sponge.setHome(sp.sponge[0], sp.sponge[1]);
    items = []; trayA = 0; merging = [];
    resetBg();
    replay.a = 0; guide.a = 0; guide.target = null;
    sessT = 0; touchAmt = 0; lastInput = 0; pourTotal = 0; pourHold = 0; lastDrag = 0;
    finishing = false; coldTarget = null; hotTarget = null; demoPending = false; doneT = 0; shockCount = 0; spongeKeep = 0; autoCoolT = 0;
    ending = 'plain'; endFxT = 0;
    for (const k in marks) delete marks[k];
    log.length = 0;
    for (const p of pointers.values()) { p.kind = 'none'; p.tuft = null; }
    setState('fluff');
  }
  function ensureTmp() {
    let maxS = 0; for (const t of tufts) maxS = Math.max(maxS, t.cloudS);
    if (!tmpCanvas || tmpCanvas.width < maxS) { freeCanvas(tmpCanvas); tmpCanvas = M.canvas(maxS, maxS); }
  }

  function setState(s) {
    state = s; stateT = 0;
    marks[s] = sessT;
    ev('state:' + s);
    if (s === 'pour') {
      hot.vis = 0; hot.mode = 'free';
      hot.px = G.W + G.U * 10; hot.py = -G.U * 20;
      hot.tx = G.W * 0.62; hot.ty = G.H * 0.4;
      Snd.whoosh();
      for (const p of pointers.values()) if (p.kind === 'tuft' || p.kind === 'none') { p.kind = 'pourjug'; if (p.tuft) p.tuft = null; }
    } else if (s === 'roll') {
      hot.pouring = false; lastDrag = 0;
      Snd.setPour(0);
      // 注いでいた指はそのまま「転がす指」になる（水差しは自分ですみへ戻る）
      for (const p of pointers.values()) if (p.kind === 'pourjug') { p.kind = 'none'; p.ax = undefined; }
    } else if (s === 'after') {
      Snd.setPour(0); Snd.setRoll(0);
      enterAfter();
    }
  }

  // ------------------------------------------------------------ 結果のスプライト
  function finalJob(t, res) {
    return function* () {
      const spr = yield* S.renderFeltSteps(RS.spriteOpts(res, t.seed + 5 + shockCount * 17, G.ss));
      if (t.disposed || t.res !== res) { freeSpr(spr); return; }
      if (t.final && t.final !== spr) { const old = t.final; t.final = spr; freeSpr(old); } else t.final = spr;
    };
  }
  // 保存された作品のスプライト
  function* pastSpriteSteps(rec, cs, sd) {
    const base = cs * 0.37;
    if (rec.k === 'dango' && rec.parts) {
      const parts = [];
      for (let i = 0; i < rec.parts.length; i++) {
        const pr = rec.parts[i], res = RS.fromRecord(pr);
        const spr = yield* S.renderFeltSteps(RS.spriteOpts(Object.assign(res, { r: base * (pr.rr || 0.8) }), sd + i * 3, G.ss));
        parts.push({ spr, dx: pr.dx * cs, dy: pr.dy * cs, r: base * (pr.rr || 0.8), gloss: pr.gl || 0.9 });
      }
      return { parts, rec };
    }
    if (rec.k === 'broken') {
      const spr = yield* S.renderFeltSteps({ shape: 'ball', r: base * 0.42, colors: rec.c, pattern: rec.c.length > 1 ? 'marble' : 'solid', fuzz: 1, seed: sd, ss: G.ss });
      return { spr, pile: true, rec };
    }
    const res = RS.fromRecord(rec);
    const spr = yield* S.renderFeltSteps(RS.spriteOpts(Object.assign(res, { r: base * (rec.rr || 1) }), sd, G.ss));
    return { spr, rec };
  }

  // ------------------------------------------------------------ 余韻：箱に並べる
  function trayScale() { return trayLay.cs * 0.37 / (G.U * 13.2 * 0.47); }
  function enterAfter() {
    // 動きの途中のものをおさめる
    for (const m of merging) finishMerge(m);
    merging = [];
    runJobs(1e9);
    if (!trayBg) trayBg = SC.buildTray(G.W, G.H, G.U, G.dpr, trayLay, seed);
    const cs = trayLay.cs, ts = trayScale();
    const list = [];
    const used = new Set();
    const recs = [];
    let nGreat = 0, nFail = 0, hasSheep = false, hasBalloon = false;
    for (const t of tufts) {
      if (t.mergeTo || used.has(t)) continue;
      // だんご（固まってからくっつけた）
      if (t.group && t.group.members.length > 1) {
        const mem = t.group.members.filter((m) => tufts.includes(m) && m.final && !m.broken && m.res);
        if (mem.length > 1) {
          mem.forEach((m) => used.add(m));
          let cx = 0, cy = 0; mem.forEach((m) => { cx += m.gdx; cy += m.gdy; }); cx /= mem.length; cy /= mem.length;
          let parts = mem.map((m) => ({ spr: m.final, r: m.finalR * ts, dx: (m.gdx - cx) * ts, dy: (m.gdy - cy) * ts, gloss: m.res.gloss }));
          let ext = 0; parts.forEach((p) => { ext = Math.max(ext, Math.hypot(p.dx, p.dy) + p.r); });
          const fit = Math.min(1, cs * 0.47 / ext);
          parts.forEach((p) => { p.r *= fit; p.dx *= fit; p.dy *= fit; });
          mem.forEach((m) => { if (m.res.q === 2) nGreat++; if (m.res.q < 0) nFail++; });
          const rec = { k: 'dango', c: [mem[0].colors[0]].map((c) => c.map(Math.round)), parts: mem.map((m, i) => RS.toRecord(Object.assign({}, m.res, { rr: parts[i].r / (cs * 0.37) }), { dx: +(parts[i].dx / cs).toFixed(3), dy: +(parts[i].dy / cs).toFixed(3) })) };
          recs.push(rec);
          list.push({ kind: 'mine', rk: 'dango', parts, tuft: mem[0], hue: M.hue(mem[0].colors[0]), r: ext * fit, gloss: 1, rec });
          continue;
        }
      }
      used.add(t);
      if (t.broken || !t.final || !t.res || t.res.kind === 'broken') {
        nFail++;
        const rec = { k: 'broken', c: t.colors.slice(0, 3).map((c) => c.map(Math.round)) };
        recs.push(rec);
        const it = { kind: 'mine', rk: 'broken', tuft: t, hue: M.hue(t.colors[0]), r: cs * 0.34, gloss: 0, fixable: 'broken', fixN: 0, rec, pileImg: t.cloudWet || t.cloudDry };
        const fres = { kind: 'ball', q: 1, shape: 'ball', profile: null, r: cs * 0.36, colors: t.colors.slice(0, 3), pattern: t.colors.length > 1 ? 'marble' : 'solid', fuzz: 0, rot: 0, gloss: 1 };
        it.fixRes = fres;
        jobs.push(function* () { it.fixSprite = yield* S.renderFeltSteps(RS.spriteOpts(fres, t.seed + 91, G.ss)); });
        list.push(it);
        continue;
      }
      const res = t.res, k = res.kind;
      if (res.q === 2) nGreat++;
      if (res.q < 0) nFail++;
      if (k === 'sheep') hasSheep = true;
      if (k === 'balloon') hasBalloon = true;
      // ひつじは頭としっぽの分だけ小さめに（マスからはみ出さない）
      const cap = k === 'balloon' ? cs * 0.5 : k === 'sheep' ? cs * 0.3 : k === 'disc' ? cs * 0.42 : cs * 0.45;
      const r = Math.min(cap, t.finalR * ts);
      const rec = RS.toRecord(Object.assign({}, res, { rr: r / (cs * 0.37) }));
      recs.push(rec);
      const it = { kind: 'mine', rk: k, q: res.q, sprite: t.final, tuft: t, hue: M.hue(t.colors[0]), r, gloss: res.gloss, rec };
      if (k === 'hard') {
        it.fixable = 'hard'; it.rub = 0;
        const fres = Object.assign({}, res, { kind: 'ball', q: 1, shape: 'ball', dense: false, bright: false, r: cs * 0.37, gloss: 1 });
        it.fixRes = fres;
        jobs.push(function* () { it.fixSprite = yield* S.renderFeltSteps(RS.spriteOpts(fres, t.seed + 93, G.ss)); });
      }
      if (k === 'sheep') it.sheep = { dir: 1, phase: Math.random() * 10, mode: 'sit', timer: 2.5, walk: 0, head: 1, blink: 0, nod: 0 };
      if (k === 'balloon') { it.bob = Math.random() * TAU; it.float = 0; }
      list.push(it);
    }
    // 保存（新しい順）
    saved = recs.concat(saved).slice(0, 30);
    RS.save(saved);
    // 前に作った作品 → 展示品の順にあいたマスへ
    const free = trayLay.cells.length - list.length;
    let nPast = 0;
    pastSprites.forEach((ps) => {
      if (!ps || nPast >= free) return;
      nPast++;
      const rec = ps.rec;
      const it = { kind: 'past', rk: rec.k, hue: M.hue(rec.c[0] || [128, 128, 128]), gloss: 0.6 };
      if (ps.parts) { it.parts = ps.parts; it.r = cs * 0.4; }
      else if (ps.pile) { it.pileSpr = ps.spr; it.r = cs * 0.34; }
      else { it.sprite = ps.spr; it.r = rec.k === 'sheep' ? Math.min(ps.spr.r, cs * 0.3) : ps.spr.r; }
      if (rec.k === 'sheep') it.sheep = { dir: Math.random() < 0.5 ? -1 : 1, phase: Math.random() * 10, mode: 'sit', timer: 4 + Math.random() * 4, walk: 0, head: 1, blink: 0, nod: 0 };
      if (rec.k === 'balloon') { it.bob = Math.random() * TAU; it.float = 0; }
      list.push(it);
    });
    dispSpecs.forEach((sp, i) => {
      const spr = dispSprites[i];
      if (!spr || list.length >= trayLay.cells.length) return;
      list.push({ kind: 'disp', rk: sp.shape, sprite: spr, hue: M.hue(sp.colors[0]), r: spr.r, gloss: 0.5 });
    });
    // 色相順に並べて虹のように
    list.forEach((it) => { if (it.hue < 0) it.hue = 400; });
    list.sort((a, b) => a.hue - b.hue);
    const cells = trayLay.cells;
    let mineK = 0;
    items = list.slice(0, cells.length).map((it, k) => {
      const c = cells[k];
      const o = Object.assign(it, {
        x: c.x, y: c.y, cx: c.x, cy: c.y, h: 0, hv: 0, sq: 0, alpha: 1, landed: false,
        pitch: 392 * Math.pow(2, Math.floor((it.hue % 360) / 360 * 8) * 2 / 12), cell: k,
      });
      if (it.kind === 'mine') {
        const t = it.tuft;
        o.sx = t.x; o.sy = t.y; o.fly = 0; o.delay = 0.45 + mineK * 0.14; mineK++;
        o.dur = 0.95; o.scale0 = clamp(t.sphereR() / Math.max(1, it.r), 0.5, 3);
        o.x = t.x; o.y = t.y;
      } else {
        o.delay = 0.15 + Math.random() * 1.1; o.alpha = 0; o.h = 0.5; o.fly = -1;
      }
      return o;
    });
    // 終わり方（作ったものによって変わる）
    if (hasSheep) ending = 'sheep';
    else if (hasBalloon) ending = 'balloon';
    else if (nGreat >= 3 && nFail === 0) ending = 'sparkle';
    else if (nFail >= 2) ending = 'fluffy';
    else ending = 'plain';
    marks.ending = ending;
    ev('ending:' + ending + ' great=' + nGreat + ' fail=' + nFail);
    // 道具は片づける
    puddles.clear(); ice.clear(); pieces.clear();
    sponge.want = false;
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
  // 急ぎのジョブ（今動いている途中のジョブの次に入れる）
  function urgent(fn) { if (jobs.length && typeof jobs[0] !== 'function') jobs.splice(1, 0, fn); else jobs.unshift(fn); }

  // ------------------------------------------------------------ 入力
  function onDown(e) { e.preventDefault(); Snd.init(); pDown(e.pointerId, e.clientX, e.clientY); }
  function onMove(e) { if (!pointers.has(e.pointerId)) return; e.preventDefault(); pMove(e.pointerId, e.clientX, e.clientY); }
  function onUp(e) { if (!pointers.has(e.pointerId)) return; pUp(e.pointerId); Snd.init(); }
  cv.addEventListener('pointerdown', onDown, { passive: false });
  window.addEventListener('pointermove', onMove, { passive: false });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('touchend', () => Snd.init(), { passive: true });
  ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu'].forEach((evn) => document.addEventListener(evn, (e) => e.preventDefault(), { passive: false }));
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  window.addEventListener('resize', () => { clearTimeout(resize._t); resize._t = setTimeout(resize, 120); });
  document.addEventListener('visibilitychange', () => { paused = document.hidden; if (paused) { Snd.setPour(0); Snd.setRoll(0); } });

  function live(t) { return t && !t.mergeTo && !t.broken && t.alpha > 0.5 && !t.disposed; }
  function nearestTuft(x, y, filt) {
    let best = null, bd = 1e9;
    for (const t of tufts) { if (!live(t) || (filt && !filt(t))) continue; const d = Math.hypot(t.x - x, t.y - y) - t.visR(); if (d < bd) { bd = d; best = t; } }
    return [best, bd];
  }
  function heldBy(kind) { for (const p of pointers.values()) if (p.kind === kind) return p; return null; }
  function jugHit(j, x, y) { if (!j || j.vis < 0.5) return false; const b = j.body(); return Math.hypot(b[0] - x, b[1] - y) < j.rb * 1.2; }

  function pDown(id, x, y) {
    const p = { id, x, y, fx: x, fy: y, vx: 0, vy: 0, t0: clock, moved: 0, sx: x, sy: y, still: 0, kind: 'none', tuft: null, offX: 0, offY: 0, cT: 0, cO: null, flattening: false };
    pointers.set(id, p);
    lastInput = 0;
    const U = G.U;
    if (fx.popAt(x, y, U * 3)) Snd.pop();
    if (fade > 0.3) return;
    if (state === 'after') { p.kind = 'after'; afterDown(p); return; }
    // 道具を先に
    if (sponge.hit(x, y) && !sponge.held) { p.kind = 'sponge'; sponge.held = p; Snd.squish(); return; }
    // 水差しが自分で動いている（おてつだい中・もどる途中）ときは、下の羊毛をさわるほうを優先
    const tuftUnder = () => { const r = nearestTuft(x, y); return r[0] && r[1] < U * 1.5; };
    const jugOk = (j) => j.settled() || !tuftUnder();
    if (state === 'roll' && jugHit(hot, x, y) && !heldBy('hot') && jugOk(hot)) { p.kind = 'hot'; hot.mode = 'held'; hotTarget = null; ev('grab:hot'); return; }
    if (state === 'roll' && jugHit(cold, x, y) && !heldBy('cold') && jugOk(cold)) { p.kind = 'cold'; cold.mode = 'held'; coldTarget = null; ev('grab:cold'); return; }
    if (state === 'roll') {
      const pc = pieces.hit(x, y);
      if (pc && !pc.held) { p.kind = 'piece'; p.piece = pc; pc.held = p; pc.sq = -0.2; Snd.pofu(500); return; }
      const ic = ice.hit(x, y);
      if (ic) { p.kind = 'ice'; p.ice = ic; ic.vr += (Math.random() < 0.5 ? -1 : 1) * 8; Snd.clink(1); return; }
    }
    if (state === 'pour') { p.kind = 'pourjug'; return; }
    // 羊毛
    const [t, d] = nearestTuft(x, y);
    if (t && d < U * 1.5) {
      p.kind = 'tuft'; p.tuft = t; p.offX = t.x - x; p.offY = t.y - y;
      if (state === 'roll') {
        t.squash = Math.max(t.squash, 0.25);
        for (let k = 0; k < 2; k++) fx.addFoam(x + (Math.random() - 0.5) * U * 4, y + (Math.random() - 0.5) * U * 4, U * (1.4 + Math.random() * 1.6), Math.hypot(t.x - x, t.y - y) < t.visR() ? t : null);
        Snd.blip(0.05);
      }
    }
    if (state === 'fluff') fluffTap(x, y);
  }
  function pMove(id, x, y) {
    const p = pointers.get(id);
    if (!p) return;
    const dd = Math.hypot(x - p.x, y - p.y);
    p.moved += dd;
    p.x = x; p.y = y;
    lastInput = 0;
    if (state === 'after') afterMove(p, dd);
  }
  function pUp(id) {
    const p = pointers.get(id);
    if (!p) return;
    pointers.delete(id);
    const dur = clock - p.t0, tap = dur < 0.32 && p.moved < G.U * 2.2;
    if (p.kind === 'tuft' && p.tuft) {
      const t = p.tuft;
      if (state === 'roll' && live(t)) {
        if (tap) poke(t, p.x, p.y);
        if (p.flattening) releaseFlat(t);
        t.vx = p.vx * 0.3; t.vy = p.vy * 0.3;
      } else if (state === 'fluff') { t.vx = p.vx * 0.2; t.vy = p.vy * 0.2; }
    } else if (p.kind === 'hot') { if (hot.mode === 'held') hot.mode = 'park'; }
    else if (p.kind === 'cold') { if (cold.mode === 'held') cold.mode = 'park'; }
    else if (p.kind === 'sponge') { sponge.held = null; }
    else if (p.kind === 'piece' && p.piece) { const pc = p.piece; pc.held = null; if (tap) { pieces.hopTo(pc, G.U); Snd.pofu(420); } else { pc.vx = p.vx * 0.4; pc.vy = p.vy * 0.4; } }
    else if (p.kind === 'ice' && p.ice) { p.ice.vx = p.vx * 0.8; p.ice.vy = p.vy * 0.8; }
    else if (p.kind === 'after') afterUp(p, tap);
  }

  // ふわふわのときに触った瞬間の反応（どこを触っても何かが起きる）
  function fluffTap(x, y) {
    const U = G.U;
    const [t, d] = nearestTuft(x, y);
    if (t && d < U * 10) {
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
      for (let k = 0; k < 3; k++) fx.addWisp(x + (Math.random() - 0.5) * U * 4, y + (Math.random() - 0.5) * U * 4, t.colors[Math.floor(Math.random() * t.nC)], U, (Math.random() - 0.5) * 200, (Math.random() - 0.5) * 200);
      Snd.fluff();
    }
    touchAmt += 0.6;
  }

  // ------------------------------------------------------------ 遊びの操作：ちくちく（タップ）
  function poke(t, x, y) {
    const U = G.U;
    if (t.broken) return;
    const rapid = clock - t.lastPoke < 0.42;
    t.combo = rapid ? t.combo + 1 : 0;
    t.lastPoke = clock; t.touchT = clock;
    lastInput = 0;
    if (t.done && t.res && t.res.kind === 'sheep') { t.squash = 0.6; t.nod = 1; Snd.mee(300 + Math.random() * 60); ev('poke:sheep'); return; }
    needles.add(x, y, t.combo);
    if (t.done && t.res && t.res.kind === 'hard') { Snd.kotsun(); t.squash = 0.25; ev('poke:hard'); return; }
    Snd.chiku(Math.min(t.combo, 8));
    // ふくらんだのをつつくと → ぷしゅー（ぼうしに）
    if (t.swell > 0.3 && !t.done && !t.shock) { deflate(t); return; }
    const amt = rapid ? 0.055 + Math.min(t.combo, 6) * 0.006 : 0.035;
    t.felt += amt;
    t.F = Math.min(0.97, t.F + 0.03);
    const rs = Math.max(1, t.sphereR());
    t.dimple = 1; t.dimX = clamp((x - t.x) / rs, -0.8, 0.8); t.dimY = clamp((y - t.y) / rs, -0.8, 0.8);
    t.squash = Math.max(t.squash, 0.3);
    if (t.combo >= 3) fx.addGlint(x, y, U * (1.6 + Math.min(t.combo, 8) * 0.25), 0);
    ev('poke felt=' + t.felt.toFixed(2) + ' combo=' + t.combo);
    // 固まったあとに刺しすぎると → カチカチ
    if (t.done && t.felt > 1.3) { ev('overneedle'); shock(t, true); }
  }
  function deflate(t) {
    const U = G.U;
    t.hat = true; t.flat = Math.max(t.flat, 0.55);
    t.deflating = 1;
    Snd.pushu();
    for (let k = 0; k < 6; k++) fx.addSoap(t.x + (Math.random() - 0.5) * t.visR(), t.y + (Math.random() - 0.5) * t.visR(), U * (1.4 + Math.random() * 2.2));
    for (let k = 0; k < 16; k++) { const a = Math.random() * TAU, s = 80 + Math.random() * 160; fx.addDrop(t.x + Math.cos(a) * t.visR() * 0.6, t.y + Math.sin(a) * t.visR() * 0.6, Math.cos(a) * s, Math.sin(a) * s, 150, U * 0.3); }
    t.water = Math.max(0, t.water - 1.2);
    ev('deflate→hat');
  }
  // ぎゅーっと長押し：やわらかいと平たく、かたいと戻る
  function flattenTick(t, dt, p) {
    if (t.done || t.shock) { p.sqT = (p.sqT || 0) - dt; if (p.sqT <= 0) { t.squash = 0.45; p.sqT = 0.5; } return; }
    if (!p.flattening) { p.flattening = true; Snd.gyu(); ev('press'); }
    t.flat = Math.min(1, t.flat + dt * 0.9);
    t.springBack = false;
    if (t.swell > 0) t.swell = Math.max(0, t.swell - dt * 0.5);
    t.water = Math.max(0, t.water - dt * 0.8);
    if (Math.random() < dt * 10) { const a = Math.random() * TAU, r = t.visR(); fx.addFoam(t.x + Math.cos(a) * r, t.y + Math.sin(a) * r, G.U * (1.2 + Math.random() * 1.6), t); }
  }
  function releaseFlat(t) {
    if (t.done || t.shock) return;
    if (t.felt >= 0.75 && !t.hat) { t.springBack = true; Snd.boyon(); ev('press:spring-back'); }
    else { Snd.pofu(200); t.squash = 0.3; ev('press:stays-flat ' + t.flat.toFixed(2)); }
  }

  // ------------------------------------------------------------ 転がす（felt が進む）
  function rollTuft(t, vx, vy, w, dt, player) {
    const U = G.U;
    if (!live(t) || w <= 0) return 0;
    const spRaw = Math.hypot(vx, vy);
    const sp = Math.min(spRaw, U * 250);
    if (sp < 1) return 0;
    const k = Math.min(1, U * 250 / spRaw);
    const s = t.roll(vx * k, vy * k, w, dt);
    if (t.done || t.shock) return s;
    const wetK = smooth(0.25, 0.85, t.wet);
    const soggy = t.water > 1.4;
    t.F = Math.min(0.97, t.F + s * dt / (U * 290));
    if (t.felt < 1.2) {
      let gain = s * dt / (U * 170) * wetK * (soggy ? 0.45 : 1);
      if (t.felt > 1.0) gain *= 0.25;
      t.felt = Math.min(1.2, t.felt + gain);
    }
    if (player && w > 0.5) {
      t.touchT = clock;
      // ごしごし強すぎ ↔ やさしく
      if (sp > U * 85) {
        t.rough = Math.min(1, t.rough + dt * 0.6);
        // ごしごし強すぎると毛羽が立って飛ぶ
        if (Math.random() < dt * 6 * t.rough) fx.addWisp(t.x + (Math.random() - 0.5) * t.visR() * 2, t.y + (Math.random() - 0.5) * t.visR() * 2, t.colors[Math.floor(Math.random() * t.nC)], U, vx * 0.3, vy * 0.3);
        if (t.rough > 0.6 && !t.roughLogged) { t.roughLogged = true; ev('rough'); }
      }
      else if (sp > U * 20) t.rough = Math.max(0, t.rough - dt * 0.22);
      // こすった向き：ぐるぐる → まる、いったりきたり → のびる
      const ux = vx / spRaw, uy = vy / spRaw, dk = Math.exp(-dt * 1.1);
      const tn = t.tens;
      tn[0] = tn[0] * dk + ux * ux * dt; tn[1] = tn[1] * dk + uy * uy * dt; tn[2] = tn[2] * dk + ux * uy * dt;
      const tr = tn[0] + tn[1];
      if (tr > 0.25) {
        const an = Math.sqrt((tn[0] - tn[1]) * (tn[0] - tn[1]) + 4 * tn[2] * tn[2]) / tr;
        const ang = 0.5 * Math.atan2(2 * tn[2], tn[0] - tn[1]);
        if (an > 0.72) {
          if (t.elong < 0.05) t.elongA = ang; else t.elongA += angD(ang, t.elongA) * Math.min(1, dt * 2);
          t.elong = Math.min(1, t.elong + dt * 0.2 * (an - 0.6) / 0.4 * (t.felt < 0.9 ? 1 : 0.4));
        } else if (an < 0.45) t.elong = Math.max(0, t.elong - dt * 0.16);
      }
    }
    // ふくらみ・水は転がすと押し出される
    if (t.swell > 0) { t.swell = Math.max(0, t.swell - s * dt / (U * 700)); if (Math.random() < dt * 6) fx.addFoam(t.x + (Math.random() - 0.5) * t.visR() * 2, t.y + (Math.random() - 0.5) * t.visR() * 2, U * (1.6 + Math.random() * 2), t); }
    if (t.water > 0) t.water = Math.max(0, t.water - s * dt / (U * 1200));
    // 平たいのも、転がしつづけるとまるく戻っていく
    if (t.flat > 0 && !t.hat && w > 0.5) t.flat = Math.max(0, t.flat - s * dt / (U * 1500));
    // 乾いたまま：固まらずに毛が飛ぶ
    if (wetK < 0.3 && player && sp > U * 15) {
      t.dryRub += dt;
      if (Math.random() < dt * 9) fx.addWisp(t.x + (Math.random() - 0.5) * t.visR() * 2, t.y + (Math.random() - 0.5) * t.visR() * 2, t.colors[Math.floor(Math.random() * t.nC)], U, vx, vy);
      if (hot.isParked()) hot.wig = 1;
      if (t.dryRub > 0.8 && !t.dryLogged) { t.dryLogged = true; ev('dry-rub'); }
    }
    return s;
  }
  function angD(a, b) { let d = a - b; while (d > Math.PI / 2) d -= Math.PI; while (d < -Math.PI / 2) d += Math.PI; return d; }

  // ------------------------------------------------------------ 冷たい水で「ぎゅっ」
  function shock(t, re) {
    const res = RS.evaluate(t);
    t.cold = 0;
    if (res.kind === 'broken') { breakApart(t); return; }
    if (!marks.firstShock) marks.firstShock = sessT;
    autoCoolT = 0;
    t.res = res;
    t.shock = { t: 0, popped: false, re: !!(re && t.final), res };
    t.shrinkBase = t.sphereR(); t.shrink = 0.0001;
    t.finalR = res.r; t.loosenT = 1;
    t.done = false; t.quiver = 0.5; t.sheepA = 0;
    urgent(finalJob(t, res));
    ev('shock:' + res.kind + ' q=' + res.q + ' felt=' + t.felt.toFixed(2));
  }
  function updateShock(t, dt) {
    const U = G.U, sh = t.shock;
    if (sh.t < 0.27 || (t.final && (!sh.re || t.final.r === sh.res.r || t.finalReady))) sh.t += dt;
    t.shrink = clamp(sh.t / 0.72, 0.0001, 1);
    t.fiberA = Math.min(t.fiberA, 1 - smooth(0.2, 0.62, t.shrink));
    t.finalA = sh.re ? 1 : (t.final ? smooth(0.38, 0.6, t.shrink) : 0);
    t.F = Math.min(1, t.F + dt * 0.8);
    const res = sh.res;
    if (t.shrink >= 0.45 && !sh.popped) {
      sh.popped = true;
      if (!marks.firstPop) marks.firstPop = sessT;
      const p = PENT[shockCount % PENT.length];
      shockCount++;
      if (res.q === 0) Snd.meh(p); else Snd.kyu(p);
      if (res.kind === 'hard') setTimeout(() => Snd.kotsun(), 160);
      if (res.q === 2) setTimeout(() => Snd.kira(), 220);
      if (res.kind === 'balloon') Snd.boyon();
      if (res.kind === 'sheep') setTimeout(() => Snd.mee(330), 420);
      t.squash = 1; t.gloss = res.q === 2 ? 2.2 : res.kind === 'hard' ? 0.6 : 1.6; t.spin = 0;
      fx.burstFoam(t, U);
      const r = res.r;
      const nd = res.q === 0 ? 6 : 14;
      for (let k = 0; k < nd; k++) {
        const a = k / nd * TAU + Math.random() * 0.3, s = 120 + Math.random() * 160;
        fx.addDrop(t.x + Math.cos(a) * r, t.y + Math.sin(a) * r, Math.cos(a) * s, Math.sin(a) * s, 140 + Math.random() * 120, U * (0.2 + Math.random() * 0.25));
      }
      fx.addRipple(t.x, t.y, r * 2.4, 0.4);
      fx.addGlint(t.x - r * 0.4, t.y - r * 0.45, U * 4.5, 0.05);
      if (res.q === 2) for (let k = 0; k < 3; k++) fx.addGlint(t.x + (Math.random() - 0.5) * r * 1.6, t.y + (Math.random() - 0.5) * r * 1.6, U * 3, 0.15 + k * 0.12);
      if (res.q === 0) for (let k = 0; k < 5; k++) fx.addWisp(t.x + (Math.random() - 0.5) * r * 2, t.y + (Math.random() - 0.5) * r * 2, t.colors[0], U, (Math.random() - 0.5) * 80, (Math.random() - 0.5) * 80);
      if (Math.random() < 0.7) fx.addSoap(t.x + r * 0.8, t.y - r * 0.6, U * (1.4 + Math.random()));
    }
    if (sh.popped) t.gloss = lerp(t.gloss, res.gloss, 1 - Math.exp(-dt * 2.2));
    if (res.kind === 'sheep' && sh.popped) t.sheepA = Math.min(1, (t.sheepA || 0) + dt * 2.5);
    if (sh.t >= 1.12) {
      t.shock = null; t.done = true; t.shrink = 1; t.fiberA = 0; t.finalA = 1;
      t.swell = res.kind === 'balloon' ? Math.max(t.swell, 0.5) : 0;
      if (res.kind !== 'balloon') t.deflating = 0;
      t.warm = 0;
      ev('done:' + res.kind);
    }
  }
  // お湯をかけるとゆるむ（やり直し）
  function unshock(t) {
    const U = G.U;
    const wasHard = t.res && t.res.kind === 'hard';
    t.loosenFrom = t.sphereR(); t.loosenT = 0;
    t.done = false; t.shock = null; t.shrink = 0; t.shrinkBase = 0;
    t.felt = wasHard ? 0.95 : Math.max(0.45, Math.min(t.felt, 1.1) - 0.2);
    if (!(t.res && t.res.kind === 'balloon')) t.swell = 0;
    t.res = null; t.F = 0.95; t.sheepA = 0; t.warm = 0; t.rough *= 0.5;
    Snd.pofu(260);
    for (let k = 0; k < 4; k++) fx.addSteam(t.x + (Math.random() - 0.5) * t.visR(), t.y + (Math.random() - 0.5) * t.visR(), U * (2 + Math.random() * 2), null);
    ev('loosen' + (wasHard ? ':hard-fixed' : ''));
  }
  // ほろほろ崩れる
  function breakApart(t) {
    const U = G.U;
    const rs = t.sphereR();
    leaveGroup(t);
    t.broken = true; t.alpha = 0; t.shock = null; t.cold = 0; t.done = false; t.res = null;
    Snd.horo();
    fx.burstFoam(t, U);
    const n = rs > U * 9 ? 4 : 3;
    for (let k = 0; k < n; k++) {
      const a = k / n * TAU + Math.random() * 0.6;
      pieces.add({ tuft: t, x: t.x + Math.cos(a) * rs * 0.35, y: t.y + Math.sin(a) * rs * 0.35, vx: Math.cos(a) * U * (30 + Math.random() * 25), vy: Math.sin(a) * U * (30 + Math.random() * 25), r: rs * 0.5 });
    }
    for (let k = 0; k < 10; k++) fx.addWisp(t.x + (Math.random() - 0.5) * rs, t.y + (Math.random() - 0.5) * rs, t.colors[Math.floor(Math.random() * t.nC)], U, (Math.random() - 0.5) * 160, (Math.random() - 0.5) * 160);
    fx.addRipple(t.x, t.y, rs * 2, 0.3);
    ev('broken');
  }
  function restoreTuft(t, x, y) {
    t.broken = false; t.alpha = 1; t.x = x; t.y = y; t.vx = 0; t.vy = 0;
    t.felt = 0.3; t.F = 0.45; t.shrink = 0; t.shrinkBase = 0; t.finalA = 0; t.fiberA = 1; t.loosenT = 1;
    t.done = false; t.res = null; t.shock = null; t.squash = 1; t.rough = 0; t.flat = 0; t.elong *= 0.5; t.cold = 0;
    Snd.pofu(392); Snd.kyu(784);
    fx.addGlint(x, y - t.visR() * 0.5, G.U * 3, 0);
    ev('restored');
  }

  // ------------------------------------------------------------ 混ぜる・くっつける
  function mergeTufts(a, b) {
    const U = G.U;
    const n = a.mixN + b.mixN;
    const src = a.src.concat(b.src);
    const colors = RS.mixColors(src);
    const wa = a.R * a.R, wb = b.R * b.R;
    const R = Math.min(U * 13.2 * 1.45, Math.sqrt(wa + wb) * 0.88);
    const x = (a.x * wa + b.x * wb) / (wa + wb), y = (a.y * wa + b.y * wb) / (wa + wb);
    tuftSeq++;
    const nt = new F60.Tuft({ idx: tuftSeq, x, y, R, ballR: R * 0.47, colors, pattern: 'marble', seed: seed * 31 + tuftSeq * 977, ss: G.ss, U, nFibers: 190, mixN: n, src });
    nt.F = Math.max(a.F, b.F) * 0.9;
    nt.felt = (a.felt * wa + b.felt * wb) / (wa + wb) * 0.85;
    nt.water = a.water + b.water; nt.swell = Math.max(a.swell, b.swell) * 0.5; nt.rough = (a.rough + b.rough) / 2;
    const wet = (a.wet * wa + b.wet * wb) / (wa + wb);
    if (wet > 0.5) { nt.forceWet(1); nt.recomputeWet(); urgent(() => nt.wetCloudSteps()); }
    if (nt.F > 0.12) urgent(() => nt.fuzzySteps());
    nt.alpha = 0;
    a.mergeTo = nt; b.mergeTo = nt;
    merging.push({ a, b, nt, t: 0 });
    tufts.push(nt);
    ensureTmp();
    Snd.pofu(n >= 4 ? 220 : 330);
    ev('mix:' + n);
    return nt;
  }
  function finishMerge(m) {
    const { a, b, nt } = m;
    tufts = tufts.filter((q) => q !== a && q !== b);
    for (const p of pointers.values()) if (p.tuft === a || p.tuft === b) { p.tuft = nt; p.offX = 0; p.offY = 0; }
    if (guide.target === a || guide.target === b) guide.target = null;
    a.dispose(); b.dispose();
    nt.alpha = 1; nt.squash = 1; nt.quiver = 0.4;
    for (let k = 0; k < 8; k++) fx.addWisp(nt.x + (Math.random() - 0.5) * nt.R, nt.y + (Math.random() - 0.5) * nt.R, nt.colors[Math.floor(Math.random() * nt.nC)], G.U, (Math.random() - 0.5) * 160, (Math.random() - 0.5) * 160);
  }
  function updateMerges(dt) {
    for (let i = merging.length - 1; i >= 0; i--) {
      const m = merging[i];
      m.t += dt;
      const k = clamp(m.t / 0.35, 0, 1);
      for (const o of [m.a, m.b]) { const f = 1 - Math.exp(-dt * 10); o.x = lerp(o.x, m.nt.x, f); o.y = lerp(o.y, m.nt.y, f); o.alpha = 1 - k; o.squash = 0.5; }
      if (m.t >= 0.35 && (m.nt.F <= 0.12 || m.nt.fuzzy)) { finishMerge(m); merging.splice(i, 1); }
    }
  }
  // かたまってからくっつける → だんご
  function stick(a, b) {
    const ga = a.group, gb = b.group;
    if (ga && ga === gb) return false;
    const size = (ga ? ga.members.length : 1) + (gb ? gb.members.length : 1);
    if (size > 4) return false;
    let g = gb;
    if (!g) { g = { members: [b] }; b.group = g; b.gdx = 0; b.gdy = 0; }
    const dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy) || 1;
    const dist = (a.visR() + b.visR()) * 0.84;
    const ax = b.gdx + dx / d * dist, ay = b.gdy + dy / d * dist;
    if (ga) {
      const ox = a.gdx, oy = a.gdy;
      for (const m of ga.members) { m.gdx = ax + (m.gdx - ox); m.gdy = ay + (m.gdy - oy); m.group = g; g.members.push(m); }
    } else { a.gdx = ax; a.gdy = ay; a.group = g; g.members.push(a); }
    a.squash = 0.8; b.squash = 0.8;
    Snd.pofu(440 + size * 40);
    for (let k = 0; k < 4; k++) fx.addFoam((a.x + b.x) / 2 + (Math.random() - 0.5) * G.U * 3, (a.y + b.y) / 2 + (Math.random() - 0.5) * G.U * 3, G.U * 1.8, null);
    ev('stick:' + g.members.length);
    return true;
  }
  function leaveGroup(t) {
    const g = t.group; if (!g) return;
    g.members = g.members.filter((m) => m !== t);
    t.group = null;
    if (g.members.length === 1) { g.members[0].group = null; g.members = []; }
  }
  function join(t, o) {
    if (!t.done && !o.done && !t.shock && !o.shock && t.felt < 0.35 && o.felt < 0.35 && !t.group && !o.group && t.swell < 0.3 && o.swell < 0.3) return !!mergeTufts(t, o);
    return stick(t, o);
  }
  function enforceGroups() {
    const seen = new Set();
    for (const t of tufts) {
      const g = t.group;
      if (!g || seen.has(g)) continue;
      seen.add(g);
      g.members = g.members.filter((m) => tufts.includes(m) && !m.broken);
      if (g.members.length < 2) { g.members.forEach((m) => { m.group = null; }); continue; }
      let ax = 0, ay = 0, wsum = 0;
      for (const m of g.members) { const w = m.held ? 10 : 1; ax += (m.x - m.gdx) * w; ay += (m.y - m.gdy) * w; wsum += w; }
      ax /= wsum; ay /= wsum;
      for (const m of g.members) { m.x = ax + m.gdx; m.y = ay + m.gdy; }
    }
  }

  // ------------------------------------------------------------ お湯をかける
  function applyHot(dt, manual) {
    const U = G.U;
    const j = hot;
    if (!(j.pouring && j.tilt > 0.35)) { for (const t of tufts) t.pourStreak = Math.max(0, t.pourStreak - dt * 2); return false; }
    const ix = j.px, iy = j.py;
    let hitT = null, hd = 1e9;
    for (const t of tufts) { if (!live(t)) continue; const d = Math.hypot(t.x - ix, t.y - iy); if (d < t.visR() * 0.95 && d < hd) { hd = d; hitT = t; } }
    let onWool = false;
    for (const t of tufts) if (live(t) && !t.done && !t.shock && t.pour(ix, iy, dt * 0.85)) onWool = true;
    for (const t of tufts) if (t !== hitT) t.pourStreak = Math.max(0, t.pourStreak - dt * 2);
    if (hitT) {
      const t = hitT;
      t.warm += dt; t.cold = 0;
      if (manual) t.pourStreak += dt;
      if (t.wet > 0.9 && !t.done) t.water = Math.min(3, t.water + dt * 0.45);
      // 同じところに注ぎつづけると → ぷくーっとふくらむ
      if (manual && t.pourStreak > 2.2 && !t.done && !t.shock && !t.hat) {
        const before = t.swell;
        t.swell = Math.min(1, t.swell + dt * 0.32);
        pukuT -= dt;
        if (pukuT <= 0) { pukuT = 0.22; Snd.puku(t.swell); fx.addSoap(t.x + (Math.random() - 0.5) * t.visR(), t.y - t.visR() * 0.5, U * (1 + Math.random() * 1.5)); }
        if (before < 0.5 && t.swell >= 0.5) ev('swell');
      }
      if (t.done && t.warm > 0.7) unshock(t);
    } else {
      puddles.add(ix, iy, dt * (manual ? 1 : 0.3), U);
    }
    addMatWet(ix, iy, U * 7, 0.18);
    pourFx(ix, iy, dt, onWool, false);
    return true;
  }
  function pourFx(ix, iy, dt, onWool, isCold) {
    const U = G.U;
    splashAcc += dt; rippleAcc += dt; foamAcc += dt; soapAcc += dt;
    while (splashAcc > 0.035) {
      splashAcc -= 0.035;
      for (let k = 0; k < 2; k++) {
        const a = Math.random() * TAU, s = 60 + Math.random() * 170;
        fx.addDrop(ix, iy, Math.cos(a) * s, Math.sin(a) * s, 120 + Math.random() * 180, U * (0.18 + Math.random() * 0.3));
      }
    }
    if (rippleAcc > 0.16) { rippleAcc = 0; fx.addRipple(ix, iy, U * (5 + Math.random() * 4), onWool ? 0.18 : 0.4); }
    if (foamAcc > (isCold ? 0.25 : 0.1)) {
      foamAcc = 0;
      const [t, d] = nearestTuft(ix, iy);
      fx.addFoam(ix + (Math.random() - 0.5) * U * 5, iy + (Math.random() - 0.5) * U * 5, U * (2 + Math.random() * 2.5), t && d < 0 ? t : null);
    }
    if (soapAcc > 0.7 && !isCold) { soapAcc = 0; fx.addSoap(ix + (Math.random() - 0.5) * U * 4, iy + (Math.random() - 0.5) * U * 4, U * (1.4 + Math.random() * 2)); }
    if (Math.random() < dt * 8) Snd.blip(0.035);
  }
  // 冷たい水をかける
  function applyCold(dt) {
    const U = G.U, j = cold;
    if (!(j.pouring && j.tilt > 0.35)) return false;
    const ix = j.px, iy = j.py;
    let hitT = null, hd = 1e9;
    for (const t of tufts) { if (!live(t)) continue; const d = Math.hypot(t.x - ix, t.y - iy); if (d < t.visR() * 0.95 && d < hd) { hd = d; hitT = t; } }
    if (hitT) {
      hitT.warm = 0;
      if (!hitT.done && !hitT.shock) { hitT.cold += dt; if (hitT.cold > 0.2) shock(hitT); }
    } else puddles.add(ix, iy, dt * 0.5, U);
    addMatWet(ix, iy, U * 6, 0.12);
    pourFx(ix, iy, dt, !!hitT, true);
    return true;
  }

  // ------------------------------------------------------------ 更新
  function update(dt) {
    sessT += dt; stateT += dt; lastInput += dt; frame++; clock += dt;
    const U = G.U;
    // 指の速度
    const anyDown = pointers.size > 0;
    for (const p of pointers.values()) {
      const vx = (p.x - p.fx) / dt, vy = (p.y - p.fy) / dt;
      const mv = Math.hypot(p.x - p.fx, p.y - p.fy);
      p.vx = lerp(p.vx, vx, 0.5); p.vy = lerp(p.vy, vy, 0.5);
      p.fx = p.x; p.fy = p.y;
      void mv;
      // 「じっと押している」：0.5秒ほぼ同じ場所
      if (p.ax === undefined || Math.hypot(p.x - p.ax, p.y - p.ay) > U * 1.3) { p.ax = p.x; p.ay = p.y; p.still = 0; } else p.still += dt;
    }
    for (const t of tufts) t.held = false;
    for (const p of pointers.values()) if (p.tuft) { p.tuft.held = true; p.tuft.touchT = clock; }

    if (state === 'fluff') updateFluff(dt, anyDown);
    else if (state === 'pour') updatePour(dt, anyDown);
    else if (state === 'roll') updateRoll(dt, anyDown);
    else if (state === 'after') updateAfter(dt);

    if (state !== 'after') {
      updateMerges(dt);
      for (const t of tufts) {
        if (t.held && state !== 'pour') { t.vx = 0; t.vy = 0; }
        t.update(dt, sessT);
        if (t.springBack) { t.flat = Math.max(0, t.flat - dt * 2.4); if (t.flat <= 0) t.springBack = false; }
        if (t.deflating > 0 && !t.done) { t.deflating = Math.max(0, t.deflating - dt * 2); t.swell = Math.max(0, t.swell - dt * 2.2); }
        if (t.loosenT < 1) t.loosenT = Math.min(1, t.loosenT + dt / 0.6);
        if (!t.done && !t.shock && t.finalA > 0) { t.finalA = Math.max(0, t.finalA - dt * 2); t.fiberA = Math.min(1, t.fiberA + dt * 2); }
        if (t.nod > 0) t.nod = Math.max(0, t.nod - dt * 2);
        // 乾いたままでは玉にならない（ばらけて戻る）
        if (t.wet < 0.5 && !t.done && !t.shock && state === 'roll') { const cap = t.felt + 0.3; if (t.F > cap) t.F -= (t.F - cap) * Math.min(1, dt * 1.5); }
        if (t.shock) updateShock(t, dt);
      }
      relax(dt);
      enforceGroups();
      let p0 = performance.now();
      // 濡れの合成は1フレーム1つまで（順番に）
      for (let k = 0; k < tufts.length; k++) {
        const t = tufts[(compRR + k) % tufts.length];
        if (t.compDirty && !t.wetDone && frame - (t.lastComp || 0) >= 3) { t.lastComp = frame; t.updateComp(tmpCanvas); compRR = (compRR + k + 1) % tufts.length; break; }
      }
      prof('comp', p0);
      // 水たまり → 羊毛がぬれる／びしょびしょ、あふれると浮いてただよう
      puddles.update(dt, U, mat.rect, fx, Snd);
      if (puddles.blobs.length) {
        for (const t of tufts) {
          if (!live(t)) continue;
          const [c, b] = puddles.coverAt(t.x, t.y, t.visR() * 0.8);
          if (c < 0.05) continue;
          if (!t.wetDone && !t.done) { const dx = b.x - t.x, dy = b.y - t.y, d = Math.hypot(dx, dy) || 1; t.pour(t.x + dx / d * t.R * 0.5, t.y + dy / d * t.R * 0.5, dt * 0.35 * c); }
          else if (!t.done && !t.shock) t.water = Math.min(2.5, t.water + dt * 0.12 * c);
          b.v = Math.max(0, b.v - dt * 0.03 * c);
          if (puddles.over > 0 && !t.held) { t.vx += Math.sin(clock * 0.7 + t.idx) * U * 8 * dt * puddles.over; t.vy += Math.cos(clock * 0.6 + t.idx * 1.3) * U * 8 * dt * puddles.over; }
        }
      }
      updateSponge(dt);
    }
    // 水差し
    updateJugs(dt);
    fx.update(dt, () => Snd.blip(0.03));
    needles.update(dt);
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
    const wantGuide = (state === 'fluff' && lastInput > 2.5 && stateT > 1.5) || (state === 'roll' && lastDrag > 2.2 && guide.target);
    guide.a += ((wantGuide ? 1 : 0) - guide.a) * (1 - Math.exp(-dt * 3));
    guide.t += dt;
    replay.a += ((state === 'after' && stateT > 6.5 ? 1 : 0) - replay.a) * (1 - Math.exp(-dt * 2.5));
    replay.r = U * 4.2; replay.x = G.W - U * 7; replay.y = G.H - U * 7;
  }

  function updateJugs(dt) {
    const U = G.U, sp = spots();
    for (const j of [hot, cold]) {
      if (!j) continue;
      const showHot = j === hot && (state === 'pour' || state === 'roll');
      const showCold = j === cold && state === 'roll' && stateT > T.rollMin;
      if (showHot || showCold) {
        j.vis = Math.min(1, j.vis + dt * 1.6);
        if (state === 'roll' && j.mode !== 'held' && j.mode !== 'auto') { const s = j === hot ? sp.hot : sp.cold; j.park(s[0], s[1], s[2]); }
        if (j.mode === 'park') j.pouring = false;
      } else {
        j.vis = Math.max(0, j.vis - dt * 1.4); j.mode = 'free'; j.pouring = false;
        j.tx = G.W + U * 25; j.ty = j === hot ? -U * 25 : G.H + U * 25;
      }
      j.update(dt, G.W, G.H);
    }
    if (hot.vis > 0.3 && Math.random() < dt * 7) {
      const b = hot.body();
      fx.addSteam(b[0] + (Math.random() - 0.5) * hot.rb * 0.9, b[1] + (Math.random() - 0.5) * hot.rb * 0.9, U * (2 + Math.random() * 2.2), hot);
    }
    if (cold.vis > 0.5 && Math.random() < dt * 0.8) { const b = cold.body(); fx.addGlint(b[0] + (Math.random() - 0.5) * cold.rb, b[1] + (Math.random() - 0.5) * cold.rb, U * 1.6, 0); }
    // 冷たい水差しは置いておくと氷がもどる
    if (cold.isParked() && cold.ice < 4) { iceRefill += dt; if (iceRefill > 5) { iceRefill = 0; cold.ice++; } }
    const pv = Math.max(hot.pouring ? hot.tilt : 0, cold.pouring ? cold.tilt : 0);
    Snd.setPour(pv > 0.35 ? 1 : 0);
  }

  function updateSponge(dt) {
    const U = G.U;
    let soggy = false;
    for (const t of tufts) if (live(t) && t.water > 1.0 && !t.done) soggy = true;
    const need = puddles.total > 0.8 || soggy;
    if (need) spongeKeep = 4; else spongeKeep -= dt;
    sponge.want = (state === 'pour' || state === 'roll') && (spongeKeep > 0 || sponge.load > 0.05);
    const p = sponge.held;
    if (p) {
      const k = 1 - Math.exp(-dt * 16);
      sponge.x = lerp(sponge.x, p.x, k); sponge.y = lerp(sponge.y, p.y, k);
      let got = 0;
      if (sponge.load < 1) {
        got += puddles.take(sponge.x, sponge.y, sponge.w * 0.45, dt * 2.5);
        for (const t of tufts) {
          if (!live(t)) continue;
          if (Math.hypot(t.x - sponge.x, t.y - sponge.y) < t.visR() + sponge.w * 0.3) {
            if (t.water > 0) { const dw = Math.min(t.water, dt * 1.5); t.water -= dw; got += dw; }
            if (t.swell > 0 && !t.done && !t.shock) { t.swell = Math.max(0, t.swell - dt * 0.6); got += dt * 0.3; }
          }
        }
        sponge.load = Math.min(1, sponge.load + got * 0.25);
      }
      if (got > 0) { squishT -= dt; if (squishT <= 0) { squishT = 0.35; Snd.squish(); if (!marks.sponge) { marks.sponge = sessT; ev('sponge'); } } }
    }
    sponge.update(dt, fx, Snd);
  }

  function relax(dt) {
    const rect = mat.rect;
    const k = Math.min(1, dt * 5);
    const loose = state === 'fluff' || state === 'pour';
    for (let i = 0; i < tufts.length; i++) {
      const a = tufts[i]; if (!live(a)) continue;
      for (let j = i + 1; j < tufts.length; j++) {
        const b = tufts[j]; if (!live(b)) continue;
        if (a.group && a.group === b.group) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
        const minD = (a.visR() + b.visR()) * (loose ? 0.7 : 1.02);
        if (d < minD) {
          // つかんでいる方は動きにくい
          const ma = a.held ? 6 : 1, mb = b.held ? 6 : 1;
          const sa = (1 / ma) / (1 / ma + 1 / mb), sb = 1 - sa;
          const push = (minD - d) * k * (a.held || b.held ? 0.5 : 1);
          a.x -= dx / d * push * sa; a.y -= dy / d * push * sa; b.x += dx / d * push * sb; b.y += dy / d * push * sb;
        }
      }
    }
    const sp = spots();
    for (const t of tufts) {
      if (!live(t)) continue;
      // 置いてある水差しの下にはもぐらない
      if (state === 'roll') for (const [j, s] of [[hot, sp.hot], [cold, sp.cold]]) {
        if (!j.isParked() || j.vis < 0.5 || t.held) continue;
        const dx = t.x - s[0], dy = t.y - s[1], d = Math.hypot(dx, dy) || 1, mn = j.rb * 1.15 + t.visR() * 0.6;
        if (d < mn) { t.x += dx / d * (mn - d) * k; t.y += dy / d * (mn - d) * k; }
      }
      const r = t.visR() * (loose ? 0.6 : 1.0);
      t.x = clamp(t.x, rect.x + r, rect.x + rect.w - r);
      t.y = clamp(t.y, rect.y + r, rect.y + rect.h - r);
    }
  }

  function updateFluff(dt, anyDown) {
    const U = G.U;
    let holding = false;
    for (const p of pointers.values()) {
      const sp = Math.hypot(p.vx, p.vy);
      if (p.kind === 'tuft' && live(p.tuft)) {
        // つかんで運ぶ（ほかの羊毛に重ねると混ざる）
        holding = true;
        const t = p.tuft;
        p.offX *= Math.exp(-dt * 2); p.offY *= Math.exp(-dt * 2);
        const f = 1 - Math.exp(-dt * 8);
        const ox = t.x, oy = t.y;
        t.x = lerp(t.x, p.x + p.offX, f); t.y = lerp(t.y, p.y + p.offY, f);
        t.pullVX += (t.x - ox) / dt * dt * 0.8; t.pullVY += (t.y - oy) / dt * dt * 0.8;
        let over = null;
        for (const o of tufts) {
          if (o === t || !live(o)) continue;
          if (Math.hypot(o.x - p.x, o.y - p.y) < o.visR() * 0.7 || Math.hypot(o.x - t.x, o.y - t.y) < (o.visR() + t.visR()) * 0.42) { over = o; break; }
        }
        if (over && over === p.cO) { p.cT += dt; if (p.cT > 0.3) { p.cT = -1; mergeTufts(t, over); } }
        else { p.cO = over; p.cT = 0; }
        if (sp > 60) touchAmt += dt * 0.5;
      }
      let hit = 0;
      for (const t of tufts) if (live(t)) hit += t.tug(p.x, p.y, p.vx, p.vy, U * 10, dt);
      if (hit && sp > 120) {
        touchAmt += dt;
        if (Math.random() < dt * sp / 160) {
          const [t] = nearestTuft(p.x, p.y);
          if (t) fx.addWisp(p.x, p.y, t.colors[Math.floor(Math.random() * t.nC)], U, p.vx, p.vy);
        }
        fluffSnd -= dt;
        if (fluffSnd <= 0) { Snd.fluff(); fluffSnd = 0.22 + Math.random() * 0.2; }
      }
      if (p.kind !== 'tuft') {
        for (const t of tufts) {
          if (!live(t)) continue;
          const d = Math.hypot(t.x - p.x, t.y - p.y);
          if (d < t.R) { t.vx += p.vx * dt * 0.6; t.vy += p.vy * dt * 0.6; }
        }
      }
    }
    if (anyDown) touchAmt += dt * 0.5;
    const ready = stateT > T.fluffMax || (stateT > T.fluffMin && touchAmt > 3);
    if ((ready && !holding && !merging.length) || stateT > T.fluffHoldMax) setState('pour');
  }

  function updatePour(dt, anyDown) {
    const U = G.U;
    let manual = false;
    const p = heldBy('pourjug');
    if (p && hot.vis > 0.4) {
      hot.tx = p.x; hot.ty = p.y; manual = true; hot.pouring = true;
      pourHold = 0.9;
    } else if (pourHold > 0) {
      // 指を離しても少しのあいだ注ぎつづける（タップだけでも水がかかる）
      pourHold -= dt; manual = true; hot.pouring = true;
    } else if (lastInput > 2.0 && stateT > 1.4) {
      // 自動で注ぐ：いちばん乾いている羊毛へ
      if (autoTarget < 0 || !tufts[autoTarget] || !live(tufts[autoTarget]) || tufts[autoTarget].wet > 0.96) {
        let best = -1, bw = 2;
        tufts.forEach((t, i) => { if (live(t) && t.wet < bw) { bw = t.wet; best = i; } });
        autoTarget = best;
      }
      const t = tufts[autoTarget];
      if (t) {
        autoAng += dt * 2.4;
        hot.tx = t.x + Math.cos(autoAng) * t.R * 0.42; hot.ty = t.y + Math.sin(autoAng) * t.R * 0.42;
        hot.pouring = Math.hypot(hot.px - hot.tx, hot.py - hot.ty) < t.R * 1.2;
      }
    } else hot.pouring = false;
    if (!manual && lastInput <= 2.0) hot.pouring = false;
    if (applyHot(dt, manual)) pourTotal += dt;
    // 進み具合
    const allWet = tufts.every((t) => !live(t) || t.wet > 0.78);
    if ((stateT > 7.5 || sessT > T.turnBy - T.rollMin - 14) && (lastInput > 2 || (!p && stateT > 9))) {
      // 保険（放っておいた・トントンしているだけのとき）：残りを一気に染み込ませる
      for (const t of tufts) {
        if (live(t) && t.wet < 0.97) {
          if (!t.blobs.length) t.blobs.push({ x: 0, y: 0, r: 0.2, wick: 1 });
          for (const b of t.blobs) b.r = Math.min(2, b.r + dt * 0.9);
          t.compDirty = true;
        }
      }
    }
    if ((allWet && stateT > T.pourMin && !p) || stateT > T.pourMax) {
      // 放っておいた子・ほとんどぬれた羊毛は仕上げる（触っている子の乾いた羊毛はそのまま）
      for (const t of tufts) { if (live(t) && !t.wetDone && (lastInput > 2 || t.wet > 0.55)) { t.forceWet(1); t.recomputeWet(); } }
      setState('roll');
    }
  }

  function updateRoll(dt, anyDown) {
    const U = G.U;
    for (const t of tufts) if (live(t) && !t.fuzzy && t.F > 0.12) t.buildFuzzy();
    let maxSp = 0;
    lastDrag += dt;
    // ---- 指ごとの操作
    for (const p of pointers.values()) {
      const sp = Math.hypot(p.vx, p.vy);
      if (sp > U * 25 && p.kind !== 'hot' && p.kind !== 'cold') lastDrag = 0;
      if (p.kind === 'tuft') {
        const t = p.tuft;
        if (!live(t)) { p.kind = 'none'; p.tuft = null; continue; }
        p.offX *= Math.exp(-dt * 3); p.offY *= Math.exp(-dt * 3);
        const f = 1 - Math.exp(-dt * 14);
        t.x = lerp(t.x, p.x + p.offX, f); t.y = lerp(t.y, p.y + p.offY, f);
        const s = rollTuft(t, p.vx, p.vy, 1, dt, true);
        maxSp = Math.max(maxSp, Math.min(sp, U * 250));
        // まわりも少しだけ
        for (const o of tufts) {
          if (o === t || !live(o)) continue;
          const d = Math.hypot(o.x - p.x, o.y - p.y), vr = o.visR();
          const prox = 1 - smooth(vr * 0.7, vr * 2.2, d);
          if (prox > 0.01) rollTuft(o, p.vx, p.vy, prox * 0.2, dt, false);
        }
        // 泡が押し出される
        if (sp > 80 && Math.random() < dt * sp / 120 && t.wet > 0.3) {
          fx.addFoam(p.x + (Math.random() - 0.5) * U * 3, p.y + (Math.random() - 0.5) * U * 3, U * (1.6 + Math.random() * 2) * (t.water > 1.4 ? 1.5 : 1), t);
          if (Math.random() < 0.15) fx.addSoap(p.x, p.y, U * (1 + Math.random() * 1.6));
          if (Math.random() < 0.3) Snd.blip(0.04);
          addMatWet(p.x, p.y, U * 6, 0.06);
        }
        void s;
        // ぎゅーっと長押し
        if (p.still > 0.5 && clock - p.t0 > 0.55 && p.moved < U * 30) flattenTick(t, dt, p);
        // ほかの玉にぎゅっと押しつける → 混ざる／くっつく
        let over = null;
        for (const o of tufts) {
          if (o === t || !live(o) || (t.group && o.group === t.group)) continue;
          if (Math.hypot(o.x - t.x, o.y - t.y) < (o.visR() + t.visR()) * 0.86) { over = o; break; }
        }
        if (over && over === p.cO) { p.cT += dt; if (p.cT > 0.4) { p.cT = -1.5; join(t, over); } }
        else { p.cO = over; if (p.cT > 0) p.cT = 0; else p.cT += dt; }
      } else if (p.kind === 'none') {
        // 玉のそばをこする：近くの玉がころがる
        maxSp = Math.max(maxSp, Math.min(sp, U * 250));
        for (const t of tufts) {
          if (!live(t)) continue;
          const d = Math.hypot(t.x - p.x, t.y - p.y), vr = t.visR();
          const prox = 1 - smooth(vr * 0.7, vr * 2.6, d);
          if (prox < 0.02) continue;
          rollTuft(t, p.vx, p.vy, prox * 0.8, dt, prox > 0.6);
          const sc = Math.min(1, U * 250 / Math.max(1, sp));
          t.vx += (p.vx * sc * 0.45 - t.vx) * prox * Math.min(1, dt * 5);
          t.vy += (p.vy * sc * 0.45 - t.vy) * prox * Math.min(1, dt * 5);
          const cr = ((t.x - p.x) * p.vy - (t.y - p.y) * p.vx) / (d * d + vr * vr);
          t.spin += cr * prox * dt * 0.6;
        }
      } else if (p.kind === 'piece' && p.piece) {
        const f = 1 - Math.exp(-dt * 14);
        p.piece.x = lerp(p.piece.x, p.x, f); p.piece.y = lerp(p.piece.y, p.y, f);
      } else if (p.kind === 'ice' && p.ice) {
        const f = 1 - Math.exp(-dt * 14);
        p.ice.x = lerp(p.ice.x, p.x, f); p.ice.y = lerp(p.ice.y, p.y, f); p.ice.vx = 0; p.ice.vy = 0;
      }
    }
    Snd.setRoll(maxSp / (U * 120));
    // ---- 水差し
    const hp = heldBy('hot'), cp = heldBy('cold');
    let manualHot = false;
    if (hp) { hot.mode = 'held'; hot.tx = hp.x; hot.ty = hp.y; hot.pouring = hot.vis > 0.4; manualHot = true; }
    else if (hotTarget && live(hotTarget) && hotTarget.wet < 0.96) {
      // 乾いた羊毛が残っていて、放っておいたとき：お湯が自分で注ぎにいく
      autoAng += dt * 2.4;
      hot.mode = 'auto'; hot.tx = hotTarget.x + Math.cos(autoAng) * hotTarget.R * 0.4; hot.ty = hotTarget.y + Math.sin(autoAng) * hotTarget.R * 0.4;
      hot.pouring = Math.hypot(hot.px - hot.tx, hot.py - hot.ty) < hotTarget.R;
    } else { hotTarget = null; if (hot.mode !== 'held') hot.mode = 'park'; hot.pouring = false; }
    applyHot(dt, manualHot);
    if (cp) {
      cold.mode = 'held'; cold.tx = cp.x; cold.ty = cp.y; cold.pouring = cold.vis > 0.4;
      // ふると氷がこぼれる
      if (Math.hypot(cp.vx, cp.vy) > U * 230) { shakeT += dt; if (shakeT > 0.14 && cold.ice > 0) { shakeT = 0; cold.ice--; ice.add(cold.px, cold.py, cp.vx * 0.5, cp.vy * 0.5, U); Snd.clink(1); if (!marks.ice) { marks.ice = sessT; ev('ice'); } } }
      else shakeT = Math.max(0, shakeT - dt);
    } else if (coldTarget) {
      if (!live(coldTarget) || coldTarget.done || coldTarget.shock || coldTarget.held) coldTarget = null;
      else {
        cold.mode = 'auto';
        cold.tx = coldTarget.x + Math.cos(clock * 3) * coldTarget.R * 0.2; cold.ty = coldTarget.y + Math.sin(clock * 3) * coldTarget.R * 0.2;
        cold.pouring = Math.hypot(cold.px - cold.tx, cold.py - cold.ty) < coldTarget.visR() * 0.9;
        if (demoPending && coldTarget.felt < 0.72) coldTarget.felt = 0.72;
      }
    } else { if (cold.mode !== 'held') cold.mode = 'park'; cold.pouring = false; }
    applyCold(dt);
    // ---- 小物
    ice.update(dt, U, mat.rect, tufts.filter(live), Snd, (c) => puddles.add(c.x, c.y, 0.4, U));
    for (const t of tufts) if (live(t) && !t.done && !t.shock && t.cold > 0.25 && !cp && !(coldTarget === t)) { ev('ice-chill'); shock(t); }
    const pendN = tufts.filter((t) => live(t) && !t.done && !t.shock).length;
    pieces.update(dt, U, mat.rect, (lastInput > 4 || finishing) && pendN > 0, (pc, cnt) => {
      Snd.pofu(300 + (4 - cnt) * 70);
      if (cnt === 1) { pieces.list = pieces.list.filter((q) => q !== pc); if (pc.held) { pc.held.kind = 'none'; pc.held.piece = null; } restoreTuft(pc.tuft, pc.x, pc.y); }
    });
    // ---- 見本の指（放っておく・トントンするだけのときは自分で転がす）
    const pend = tufts.filter((t) => live(t) && !t.done && !t.shock);
    if (!anyDown && lastDrag > 2.2 && pend.length) {
      if (!guide.target || !pend.includes(guide.target) || guide.t > 3.2) {
        guide.t = 0;
        let best = null, bf = 9;
        for (const t of pend) if (t.felt < bf) { bf = t.felt; best = t; }
        guide.target = best;
      }
      const t = guide.target;
      guide.ang += dt * 5.2;
      const rr = t.visR() * 0.45;
      const nx = t.x + Math.cos(guide.ang) * rr, ny = t.y + Math.sin(guide.ang) * rr;
      guide.vx = (nx - guide.px) / dt; guide.vy = (ny - guide.py) / dt;
      if (Math.hypot(guide.vx, guide.vy) > U * 300) { guide.vx = 0; guide.vy = 0; }
      guide.px = nx; guide.py = ny; guide.x = nx; guide.y = ny;
      rollTuft(t, guide.vx, guide.vy, 0.55, dt, false);
    } else { guide.t = 0; if (anyDown) guide.target = null; }
    // ---- 放っておいたときの自動（いつも少しずつ進む）
    // （トントンしているだけ・こすっていないときも、見本の指といっしょに少しずつ進む）
    const idle = lastInput > 2.2 || lastDrag > 2.5;
    for (const t of pend) {
      const wk = smooth(0.25, 0.85, t.wet);
      if (idle && !t.held && stateT > 8) { t.F = Math.min(0.97, t.F + dt * 0.04); if (t.felt < 0.92) t.felt = Math.min(0.92, t.felt + dt * 0.045 * wk); }
      if (finishing) { t.F = Math.min(0.97, t.F + dt * 0.3); if (t.felt < 0.92) t.felt = Math.min(0.92, t.felt + dt * 0.3 * wk); }
      if (stateT > T.rollMax - 10 && t.felt < 0.9) t.felt = Math.min(0.92, t.felt + dt * 0.2);
      // 乾いている羊毛が残っていたら、お湯が手伝う
      // （夢中でさわっている子でも、しばらくしたら触っていない羊毛にはお湯が手伝いに行く）
      if (!hotTarget && !hp && t.wet < 0.6 && !t.held && (lastInput > 3 || finishing || stateT > 9)) hotTarget = t;
    }
    // ---- 冷たい水差し：さそう・見本・しあげ
    const ready = pend.length > 0 && pend.every((t) => t.felt >= 0.8);
    hintT += dt;
    if (cold.isParked() && cold.vis > 0.9 && hintT > 2.6 && (ready || stateT > 14) && (lastInput > 1.2 || lastDrag > 2)) { hintT = 0; cold.wig = 1; }
    if (!marks.firstShock && sessT > T.turnBy && !cp && !coldTarget && pend.length) {
      // 最初の「ぎゅっ」は必ず見せる
      demoPending = true;
      let best = null, bf = -1;
      for (const t of pend) if (!t.held && t !== hotTarget && t.felt > bf) { bf = t.felt; best = t; }
      coldTarget = best;
      if (best) ev('demo');
    }
    if (marks.firstShock) demoPending = false;
    // 夢中で別のことをしていても：できあがって、しばらく触っていない玉は冷たい水差しが自分で冷やしにくる
    autoCoolT += dt;
    if (!cp && !coldTarget && !finishing && autoCoolT > 4.5 && stateT > 10) {
      let best = null, bf = marks.firstShock ? 0.85 : 0.75;
      for (const t of pend) if (!t.held && clock - (t.touchT || 0) > 4 && t !== hotTarget && t.wet >= 0.7 && t.felt >= bf) { bf = t.felt; best = t; }
      if (best) { coldTarget = best; autoCoolT = 0; ev('auto-cool'); }
    }
    const wantFinish = (lastInput > 6 && stateT > 9) || (ready && lastInput > 3.5 && stateT > T.rollMin + 2) || stateT > T.rollMax;
    if (!finishing && wantFinish && (pend.length || pieces.list.length)) { finishing = true; ev('finishing'); }
    if (finishing && lastInput < 0.2 && stateT < T.rollMax) finishing = false;
    if (finishing && !cp && !coldTarget) {
      let best = null, bd = 1e9;
      for (const t of pend) { if (t.held || t.felt < 0.8 || t.wet < 0.7) continue; const d = Math.hypot(t.x - cold.px, t.y - cold.py); if (d < bd) { bd = d; best = t; } }
      coldTarget = best;
    }
    // ---- 箱へ
    // ほわほわのかけらが残っていても、ほかが全部できて放っておかれたら箱へ（箱でも直せる）
    const allFinal = tufts.every((t) => t.mergeTo || t.done || t.broken) && (!pieces.list.length || lastInput > 5) && !merging.length && !tufts.some((t) => t.shock);
    if (allFinal && tufts.length) { doneT += dt; if ((doneT > 2.4 && lastInput > 1.5) || doneT > 12) setState('after'); }
    else doneT = 0;
    if (stateT > T.rollMax + 25) setState('after');
  }

  // ------------------------------------------------------------ 余韻（箱）
  function itemAt(x, y, rad) {
    let best = null, bd = 1e9;
    for (const o of items) { const d = Math.hypot(o.x - x, o.y - y); if (d < bd) { bd = d; best = o; } }
    return best && bd < (rad || trayLay.cs * 0.6) ? best : null;
  }
  function afterDown(p) {
    const { x, y } = p;
    if (replay.a > 0.6 && Math.hypot(x - replay.x, y - replay.y) < replay.r * 1.6) {
      Snd.note(523, 0.15);
      fadeTarget = 1;
      onFaded = () => { newSession((seed * 7 + 13) % 100000 + 1); fadeTarget = 0; };
      return;
    }
    p.item = itemAt(x, y);
  }
  function afterMove(p, dd) {
    // カチカチをこすると、ほぐれて戻る
    const o = itemAt(p.x, p.y, trayLay.cs * 0.55);
    if (o && o.fixable === 'hard' && o.landed) {
      o.rub = (o.rub || 0) + dd;
      o.sq = Math.sin(o.rub * 0.08) * 0.08;
      if (Math.random() < 0.2) fx.addWisp(o.x, o.y, o.fixRes.colors[0], G.U, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60);
      if (o.rub > G.U * 45 && o.fixSprite) fixItem(o);
    }
  }
  function afterUp(p, tap) {
    if (!tap) return;
    const best = p.item && Math.hypot(p.item.x - p.x, p.item.y - p.y) < trayLay.cs * 0.7 ? p.item : itemAt(p.x, p.y);
    if (!best || !best.landed || best.h > 0.05 && !best.bob && best.bob !== 0) return;
    if (best.fixable === 'broken') {
      // ほわほわを何回もトントン → ころんと玉にもどる
      best.fixN++;
      best.sq = 0.3; Snd.pofu(300 + best.fixN * 60);
      fx.addWisp(best.x, best.y, best.fixRes.colors[0], G.U, (Math.random() - 0.5) * 80, -40);
      if (best.fixN >= 4 && best.fixSprite) fixItem(best);
      return;
    }
    if (best.rk === 'hard') { best.hv = 1.2; best.landed = false; best.sq = -0.1; Snd.kotsun(); return; }
    if (best.sheep) { best.hv = 2.2; best.landed = false; best.sheep.nod = 1; Snd.mee(300 + Math.random() * 80); return; }
    if (best.bob !== undefined) { best.float = 1; best.hv = 0; Snd.boyon(); return; }
    best.hv = 2.6; best.landed = false; best.sq = -0.25;
    Snd.note(best.pitch, 0.16);
    for (const o of items) {
      if (o === best) continue;
      const d = Math.hypot(o.x - best.x, o.y - best.y);
      if (d < trayLay.cs * 1.5 && o.landed) o.sq = 0.12;
    }
  }
  function fixItem(o) {
    o.sprite = o.fixSprite; o.fixSprite = null;
    o.rk = 'ball'; o.fixable = null; o.pileImg = null;
    o.r = o.fixRes.r * 0.95; o.gloss = 1;
    o.hv = 2; o.landed = false; o.sq = -0.3;
    Snd.pofu(392); setTimeout(() => Snd.kyu(784), 120);
    fx.addGlint(o.x - o.r * 0.4, o.y - o.r * 0.5, G.U * 3.5, 0.1);
    if (o.rec) { const rec = RS.toRecord(Object.assign({}, o.fixRes, { rr: o.r / (trayLay.cs * 0.37) })); for (const k in o.rec) delete o.rec[k]; Object.assign(o.rec, rec); RS.save(saved); }
    ev('tray-fix');
  }

  function updateAfter(dt) {
    const U = G.U, cs = trayLay.cs;
    trayA = Math.min(1, trayA + dt / 1.3);
    // ときどき、どれかがふるっと揺れる（余韻）
    idleT += dt;
    if (stateT > 4 && idleT > 1.8 + Math.random() * 1.5) {
      idleT = 0;
      const cand = items.filter((o) => o.landed && o.h === 0 && o.sq === 0 && !o.sheep);
      if (cand.length) cand[Math.floor(Math.random() * cand.length)].sq = 0.06;
    }
    // 終わり方ごとの演出
    endFxT += dt;
    if (stateT > 2.5) {
      if (ending === 'sparkle' && endFxT > 0.5) {
        endFxT = 0;
        const g = items.filter((o) => o.kind === 'mine' && o.q === 2);
        if (g.length) { const o = g[Math.floor(Math.random() * g.length)]; fx.addGlint(o.x + (Math.random() - 0.5) * o.r, o.y - o.r * 0.4, U * 3, 0); }
        if (Math.random() < 0.3) fx.addSoap(trayLay.x + Math.random() * trayLay.w, trayLay.y + trayLay.h, U * (1.5 + Math.random() * 2));
        if (stateT < 3.2) Snd.shimmer();
      } else if (ending === 'balloon' && endFxT > 2.6) {
        // ふうせんが順番にふわーっと浮かぶ
        endFxT = 0;
        const g = items.filter((o) => o.bob !== undefined && !(o.float > 0));
        if (g.length) { const o = g[Math.floor(Math.random() * g.length)]; o.float = 1; Snd.boyon(); }
        fx.addSoap(trayLay.x + Math.random() * trayLay.w, trayLay.y + trayLay.h * (0.3 + Math.random() * 0.7), U * (1.5 + Math.random() * 2.5));
      } else if (ending === 'fluffy' && endFxT > 1.1) {
        endFxT = 0;
        const g = items.filter((o) => o.fixable === 'broken');
        if (g.length) { const o = g[Math.floor(Math.random() * g.length)]; o.sq = 0.1; fx.addWisp(o.x, o.y, o.fixRes.colors[0], U, (Math.random() - 0.5) * 50, -30); }
      }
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
      if (o.kind !== 'mine' && o.fly < 0) {
        if (stateT > o.delay) { o.alpha = Math.min(1, o.alpha + dt * 3); o.fly = 1; o.hv = 0; }
        continue;
      }
      if (o.kind !== 'mine' && o.alpha < 1) o.alpha = Math.min(1, o.alpha + dt * 3);
      // ひつじはお散歩する
      if (o.sheep && o.landed) {
        const s = o.sheep;
        s.phase += dt; s.blink -= dt; if (s.blink < -3 - Math.random() * 3) s.blink = 0.15;
        s.nod = Math.max(0, s.nod - dt * 2);
        s.timer -= dt;
        if (s.mode === 'sit' && s.timer < 0 && stateT > 3) {
          // 箱の外（テーブルの上）へお散歩して、また自分のマスへ帰る
          const L = trayLay, gapT = L.y, gapB = G.H - (L.y + L.h), gapL = L.x, gapR = G.W - (L.x + L.w);
          const opts = [];
          if (gapT > o.r * 0.9) opts.push([L.x + o.r * 1.5 + Math.random() * (L.w - o.r * 3), gapT * 0.5]);
          if (gapB > o.r * 0.9) opts.push([L.x + o.r * 1.5 + Math.random() * Math.max(1, L.w - o.r * 3 - U * 14), L.y + L.h + gapB * 0.5]);
          if (gapL > o.r * 1.6) opts.push([gapL * 0.5, L.y + o.r * 1.5 + Math.random() * (L.h - o.r * 3)]);
          if (gapR > o.r * 1.6) opts.push([L.x + L.w + gapR * 0.5, L.y + o.r * 1.5 + Math.random() * Math.max(1, L.h - o.r * 3 - U * 14)]);
          if (!opts.length) opts.push([o.cx + (Math.random() - 0.5) * cs * 0.2, o.cy + (Math.random() - 0.5) * cs * 0.2]);
          const pick = opts[Math.floor(Math.random() * opts.length)];
          s.tx = pick[0]; s.ty = pick[1]; s.mode = 'walk';
          if (Math.random() < 0.5) Snd.mee(330 + Math.random() * 60);
        } else if (s.mode === 'sit' && s.timer < 0) s.timer = 1;
        if (s.mode === 'walk') {
          const tx = s.going === 'home' ? o.cx : s.tx, ty = s.going === 'home' ? o.cy : s.ty;
          const dx = tx - o.x, dy = ty - o.y, d = Math.hypot(dx, dy);
          if (Math.abs(dx) > 2) s.dir = dx > 0 ? 1 : -1;
          s.walk = Math.min(1, s.walk + dt * 4);
          const v = cs * 0.7;
          if (d < v * dt * 1.5) {
            if (s.going === 'home') { s.mode = 'sit'; s.going = null; s.timer = 4 + Math.random() * 4; o.x = o.cx; o.y = o.cy; }
            else if ((s.wait = (s.wait === undefined ? 1.6 + Math.random() * 1.5 : s.wait) - dt) < 0) { s.going = 'home'; s.wait = undefined; }
            else { s.walk = Math.max(0, s.walk - dt * 8); s.nod = Math.max(s.nod, Math.sin(s.phase * 3) > 0.6 ? 1 : 0); }
          } else { o.x += dx / d * v * dt; o.y += dy / d * v * dt; }
          o.hop = Math.abs(Math.sin(s.phase * 9)) * 0.06 * s.walk;
          for (const q of items) if (q !== o && q.landed && q.sq === 0 && Math.hypot(q.x - o.x, q.y - o.y) < cs * 0.55) q.sq = 0.1;
        } else { s.walk = Math.max(0, s.walk - dt * 4); o.hop = 0; }
      }
      // ふうせんはぷかぷか
      if (o.bob !== undefined) {
        o.bob += dt;
        if (o.float > 0) { o.float = Math.max(0, o.float - dt * 0.35); }
        o.h = 0.22 + Math.sin(o.bob * 1.6) * 0.07 + Math.sin(Math.min(1, o.float) * Math.PI) * 1.6;
        o.landed = true;
        o.sq *= Math.exp(-dt * 7);
        continue;
      }
      // 跳ねる
      if (!o.landed || o.h > 0 || o.hv !== 0) {
        o.hv -= dt * 9; o.h += o.hv * dt;
        if (o.h <= 0) {
          o.h = 0;
          if (Math.abs(o.hv) > 0.8) { o.sq = Math.min(0.35, Math.abs(o.hv) * 0.1); o.hv = -o.hv * 0.32; if (o.kind !== 'mine' && !o.landed) Snd.thud(0.25); }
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
    if (trayA < 1) ctx.drawImage(bgCanvas, 0, 0);
    if (state === 'after' && trayBg) {
      ctx.globalAlpha = M.easeInOut(trayA);
      ctx.drawImage(trayBg, 0, 0);
      ctx.globalAlpha = 1;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let r0 = performance.now();
    prof('r:bg', r0); r0 = performance.now();
    if (state !== 'after') {
      puddles.render(ctx, dpr);
      prof('r:puddle', r0); r0 = performance.now();
      fx.drawUnder(ctx);
      sponge.drawDish(ctx);
      for (const t of tufts) if (t.alpha > 0.01) t.drawShadow(ctx);
      pieces.draw(ctx);
      prof('r:under', r0); r0 = performance.now();
      const order = tufts.slice().sort((a, b) => (a.held - b.held) || (a.F - b.F) || (a.y - b.y));
      if (!FLAGS.noTufts) for (const t of order) {
        const sheep = t.res && t.res.kind === 'sheep' && (t.sheepA || 0) > 0.01;
        const so = sheep ? { dir: t.x < G.W / 2 ? 1 : -1, head: t.sheepA, phase: clock, nod: t.nod || 0, light: '#e2ddd5' } : null;
        if (sheep) RS.sheepBack(ctx, t.x, t.y, t.sphereR(), so);
        t.draw(ctx, quality);
        if (sheep) RS.sheepFront(ctx, t.x, t.y, t.sphereR(), so);
      }
      prof('r:tufts', r0); r0 = performance.now();
      ice.draw(ctx, U);
      if (!FLAGS.noFX) fx.drawFoam(ctx);
    } else {
      fx.drawFoam(ctx);
      drawItems();
    }
    for (const j of [hot, cold]) {
      if (j && j.vis > 0) { j.drawShadow(ctx); j.drawStream(ctx, U); j.draw(ctx, U); }
    }
    if (state !== 'after') sponge.draw(ctx);
    needles.draw(ctx, U);
    prof('r:tools', r0); r0 = performance.now();
    if (!FLAGS.noFX) fx.drawOver(ctx);
    prof('r:fx', r0);
    drawGuide();
    drawReplay();
    if (fade > 0.002) {
      ctx.globalAlpha = Math.min(1, fade);
      ctx.fillStyle = '#2b1d12'; ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    if (DEBUG) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(4, 4, 420, 22);
      ctx.fillStyle = '#fff'; ctx.font = '13px monospace';
      ctx.fillText(state + ' t=' + sessT.toFixed(1) + ' fps=' + fpsShow.toFixed(0) + ' q=' + quality.toFixed(2) + ' jobs=' + jobs.length + (finishing ? ' fin' : ''), 10, 20);
    }
  }

  function itemR(o) { return o.r * (o.kind === 'mine' && o.fly < 1 ? lerp(o.scale0, 1, M.easeInOut(o.fly)) : 1); }
  function drawItems() {
    const sh = S.shared.shadow;
    const top = (o) => (o.sheep && o.sheep.mode === 'walk' ? 2 : 0) + (o.bob !== undefined ? 1 : 0);
    const list = items.slice().sort((a, b) => top(a) - top(b));
    // 影
    for (const o of list) {
      if (o.alpha <= 0) continue;
      const r = itemR(o);
      const h = o.h + (o.hop || 0);
      ctx.globalAlpha = o.alpha * (0.55 - Math.min(0.3, h * 0.25));
      const sr = r * (1.05 + h * 0.3);
      ctx.drawImage(sh, o.x + r * 0.2 + h * r * 0.5 - sr, o.y + r * 0.28 + h * r * 0.6 - sr * 0.9, sr * 2, sr * 1.8);
      if (h < 0.2) {
        ctx.globalAlpha = o.alpha * 0.6 * (1 - h * 5);
        const cr = r * 0.7;
        ctx.drawImage(sh, o.x + r * 0.08 - cr, o.y + r * 0.16 - cr * 0.75, cr * 2, cr * 1.5);
      }
    }
    for (const o of list) {
      if (o.alpha <= 0) continue;
      const r = itemR(o);
      const h = o.h + (o.hop || 0);
      const lift = 1 + h * 0.22;
      const sq = o.sq;
      ctx.save();
      ctx.translate(o.x, o.y - h * r * 0.9);
      ctx.globalAlpha = o.alpha;
      if (o.sheep) RS.sheepBack(ctx, 0, 0, r * lift, Object.assign({ alpha: o.alpha }, o.sheep));
      ctx.scale(1 + sq, 1 - sq);
      if (o.parts) {
        // だんご：串を通す
        const ps = o.parts;
        let ax = 0, ay = 0; ps.forEach((p) => { ax += p.dx; ay += p.dy; }); ax /= ps.length; ay /= ps.length;
        let a = 0; let best = -1; for (const p of ps) { const d = Math.hypot(p.dx - ax, p.dy - ay); if (d > best) { best = d; a = Math.atan2(p.dy - ay, p.dx - ax); } }
        const L = best + r * 0.45;
        ctx.strokeStyle = '#c99a62'; ctx.lineWidth = Math.max(2, r * 0.07); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(ax - Math.cos(a) * L, ay - Math.sin(a) * L); ctx.lineTo(ax + Math.cos(a) * L, ay + Math.sin(a) * L); ctx.stroke();
        for (const p of ps) {
          const s = p.spr.size / 2 * p.r / p.spr.r * lift;
          ctx.drawImage(p.spr.img, p.dx * lift - s, p.dy * lift - s, s * 2, s * 2);
          ctx.globalAlpha = o.alpha * Math.min(1, p.gloss || 1);
          ctx.drawImage(p.spr.gloss, p.dx * lift - s, p.dy * lift - s, s * 2, s * 2);
          ctx.globalAlpha = o.alpha;
        }
      } else if (o.pileImg || o.pileSpr) {
        // ほわほわの山（トントンすると玉にもどる）
        const spread = 1 - Math.min(3, o.fixN || 0) * 0.15;
        for (let k = 0; k < 3; k++) {
          const a = k / 3 * TAU + 0.6, dx = Math.cos(a) * r * 0.42 * spread, dy = Math.sin(a) * r * 0.42 * spread;
          if (o.pileImg) { const s = r * 0.62 * 1.4; ctx.drawImage(o.pileImg, dx - s, dy - s, s * 2, s * 2); }
          else { const s = o.pileSpr.size / 2 * (r * 0.5) / o.pileSpr.r; ctx.drawImage(o.pileSpr.img, dx - s, dy - s, s * 2, s * 2); }
        }
      } else if (o.sprite) {
        const spr = o.sprite;
        const k = r / spr.r * lift;
        const s = spr.size / 2 * k;
        ctx.drawImage(spr.img, -s, -s, s * 2, s * 2);
        ctx.globalAlpha = o.alpha * Math.min(1, o.gloss);
        ctx.drawImage(spr.gloss, -s, -s, s * 2, s * 2);
        if (o.gloss > 1) { ctx.globalAlpha = o.alpha * (o.gloss - 1); ctx.drawImage(spr.gloss, -s, -s, s * 2, s * 2); }
        ctx.globalAlpha = o.alpha;
      }
      ctx.scale(1 / (1 + sq), 1 / (1 - sq));
      if (o.sheep) RS.sheepFront(ctx, 0, 0, r * lift, Object.assign({ alpha: o.alpha }, o.sheep));
      if (o.bob !== undefined) RS.balloonString(ctx, 0, 0, r * lift, stateT, o.alpha);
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
      const t = tufts.find(live);
      if (t) {
        for (let k = 0; k < 3; k++) {
          const ph = ((guide.t * 0.8 + k / 3) % 1);
          ctx.strokeStyle = 'rgba(255,255,255,' + (0.5 * (1 - ph)).toFixed(3) + ')';
          ctx.lineWidth = U * 0.4;
          ctx.beginPath(); ctx.arc(t.x, t.y, U * (2 + ph * 7), 0, TAU); ctx.stroke();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath(); ctx.arc(t.x, t.y, U * 1.8, 0, TAU); ctx.fill();
      }
    } else if (state === 'roll' && guide.target && live(guide.target)) {
      const t = guide.target;
      const rr = t.visR() * 0.45;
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
    const rawDt = (ts - last) / 1000; last = ts;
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
    get marks() { return Object.assign({}, marks); }, get log() { return log.slice(); }, get ending() { return ending; },
    tufts: () => tufts.filter((t) => !t.mergeTo).map((t) => ({ x: t.x, y: t.y, r: t.visR(), F: +t.F.toFixed(3), felt: +t.felt.toFixed(3), wet: +t.wet.toFixed(2), water: +t.water.toFixed(2), swell: +t.swell.toFixed(2), flat: +t.flat.toFixed(2), elong: +t.elong.toFixed(2), rough: +t.rough.toFixed(2), mixN: t.mixN, done: t.done, broken: t.broken, hat: t.hat, kind: t.res ? t.res.kind : null, q: t.res ? t.res.q : null, group: t.group ? t.group.members.length : 0, shrink: t.shrink })),
    items: () => items.map((o) => ({ kind: o.kind, rk: o.rk, q: o.q, x: o.x, y: o.y, r: o.r, fixable: o.fixable || null })),
    tools: () => ({ hot: hot.body(), hotMode: hot.mode, cold: cold.body(), coldMode: cold.mode, coldVis: cold.vis, ice: ice.list.length, coldIce: cold.ice, puddle: +puddles.total.toFixed(2), over: puddles.over, sponge: [sponge.x, sponge.y], spongeVis: sponge.vis, spongeLoad: sponge.load, pieces: pieces.list.map((p) => [p.x, p.y]) }),
    saved: () => saved.slice(),
    clearSaved() { saved = []; RS.save(saved); },
    speed(k) { timeScale = k; },
    // 検証用：指を入れる・動かす・離す
    down(id, x, y) { pDown(id, x, y); },
    move(id, x, y) { pMove(id, x, y); },
    up(id) { pUp(id); },
    pointer(id) { const p = pointers.get(id); return p ? { kind: p.kind, vx: p.vx, vy: p.vy, still: p.still } : null; },
    touch(id, x, y, down) { if (down === false) { pUp(id); return; } if (!pointers.has(id)) pDown(id, x, y); else pMove(id, x, y); },
    // 指定時間ぶんを即座に進める（描画なし）
    advance(sec, step) { step = step || 1 / 60; for (let t = 0; t < sec; t += step) update(step); render(); },
    tick(sec) { for (let t = 0; t < sec - 1e-9; t += 1 / 60) update(1 / 60); },
    goto(s) { setState(s); },
    setQuality(q) { quality = q; },
    newSession(sd) { newSession(sd); },
    get G() { return G; },
    get replay() { return { x: replay.x, y: replay.y, a: replay.a }; },
  };

  resize();
  newSession(seed);
  requestAnimationFrame(loop);
})();
