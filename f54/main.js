// f54 藍染め — 進行・入力・描画ループ
'use strict';
(function (F) {
  const WS = F.Workshop, YD = F.Yard, A = F.Audio;
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  // 動かない背景は下の層のキャンバスに一度だけ描く（毎フレーム描き直さないので軽い）
  const bgCanvas = document.getElementById('bg');
  const bgCtx = bgCanvas.getContext('2d', { alpha: false });

  const Q = new URLSearchParams(location.search);
  const OFF = (Q.get('no') || '').split(',');
  const on = (k) => OFF.indexOf(k) < 0;
  const NX = 19, NY = 22;
  const DIP_CAP = [1.0, 0.5, 0.35];
  const MAX_DIPS = 3;

  let W = 0, H = 0, dpr = 1, maxPix = 3.4e6, level = 0;
  let gW = null, gY = null;
  const asset = {};
  let liq = null, yst = null;
  const cloth = new F.Cloth(NX, NY, 3);

  // 進行
  let scene = 'shop';
  let state = 'intro', st = 0; // st = その状態での経過時間
  let idle = 0, dips = 0, rodK = 0, rodBob = 0, excess = 0, time = 0;
  let fadeA = 1, fadeCol = '0,0,0';
  let lastSub = 0, entrySplash = false, rippleAcc = 0, popAcc = 0, dripAcc = 0, ambAcc = 3;
  let wantRaise = false, bloomed = false, restartA = 0, restartBtn = null, yardT = 0, birdT = 4;
  const pushers = [];

  // ---------------------------------------------------------------- 画面
  function resize() {
    const nw = window.innerWidth, nh = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (nw * nh * dpr * dpr > maxPix) dpr = Math.sqrt(maxPix / (nw * nh));
    for (const c of [canvas, bgCanvas]) {
      c.width = Math.round(nw * dpr); c.height = Math.round(nh * dpr);
      c.style.width = nw + 'px'; c.style.height = nh + 'px';
    }
    const oldW = gW, oldY = gY;
    W = nw; H = nh;
    gW = WS.layout(W, H); gY = YD.layout(W, H);
    asset.shopBuilt = false; asset.yardBuilt = false;
    if (scene === 'shop') buildShop(); else buildYard();
    if (oldW && scene === 'shop') {
      cloth.rescale(gW.R / oldW.R, 0, rodYNow(), 0);
      if (liq && oldW.R !== gW.R) liq = WS.makeLiquidState(gW);
    } else if (oldY && scene === 'yard') {
      cloth.rescale(gY.cw / oldY.cw, 0, 0, 0);
      if (oldY.W !== gY.W || oldY.H !== gY.H) yst = YD.makeState(gY);
    }
  }

  function buildShop() {
    if (asset.shopBuilt) return;
    asset.liq = WS.buildLiquid(gW, Math.min(dpr, 1.5));
    const bg = WS.buildBackground(gW, dpr, asset.liq);
    paintBg(bg);
    asset.front = WS.buildFrontLip(gW, dpr, bg);
    bg.width = 1;
    if (!asset.bubble) { asset.bubble = WS.buildBubbleSprites(); asset.foamBase = WS.buildFoamBase(); }
    if (!asset.dust) asset.dust = WS.buildDustSprite();
    asset.grain = buildGrain();
    asset.shopBuilt = true;
    if (!liq) liq = WS.makeLiquidState(gW);
  }
  function buildYard() {
    if (asset.yardBuilt) return;
    const bg = YD.buildBackground(gY, dpr);
    paintBg(bg); bg.width = 1;
    asset.grain = buildGrain();
    asset.yardBuilt = true;
    if (!yst) yst = YD.makeState(gY);
  }
  function paintBg(c) {
    bgCtx.setTransform(1, 0, 0, 1, 0, 0);
    bgCtx.drawImage(c, 0, 0, bgCanvas.width, bgCanvas.height);
  }
  function freeShop() { if (asset.front) { asset.front.width = 1; asset.front = null; } asset.shopBuilt = false; }
  function freeYard() { asset.yardBuilt = false; YD.unmountClouds(yst); cloudsFor = null; }
  let cloudsFor = null, cloudsDpr = 0;

  // 木綿の地合い（ごく弱い糸むら：ところどころ太い糸、細かなざらつき）
  function buildGrain() {
    const S = 128, c = F.canvas(S, S), x = c.getContext('2d'), rnd = F.rng(5);
    x.clearRect(0, 0, S, S);
    for (let i = 0; i < 1600; i++) { x.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)'; x.fillRect(rnd() * S, rnd() * S, 1, 1); }
    // 横糸の太いところ（ネップ・スラブ）
    for (let i = 0; i < 22; i++) {
      const y = rnd() * S, x0 = rnd() * S, l = 4 + rnd() * 14;
      x.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.045)';
      x.fillRect(x0, y, l, 0.6); if (x0 + l > S) x.fillRect(x0 - S, y, l, 0.6);
    }
    return ctx.createPattern(c, 'repeat');
  }

  // ---------------------------------------------------------------- 竿
  function rodYNow() { return F.lerp(gW.rodUp, gW.rodDown, rodK) + rodBob; }

  function startShop() {
    scene = 'shop';
    freeYard();
    buildShop();
    liq = WS.makeLiquidState(gW);
    cloth.whiten();
    dips = 0; rodK = 0; rodBob = 0; excess = 0;
    cloth.hang(0, rodYNow(), 0, gW.clothW, gW.clothH);
    for (let i = 0; i < 60; i++) cloth.step(1 / 120, shopEnv(0));
    setState('intro');
    fadeA = 1; fadeCol = '0,0,0';
  }

  function startYard() {
    scene = 'yard';
    freeShop();
    buildYard();
    yst = YD.makeState(gY);
    cloth.hang(0, 0, 0, gY.cw, gY.ch);
    for (let i = 0; i < 160; i++) { YD.update(yst, gY, 1 / 120); cloth.computeNormals(); cloth.step(1 / 120, yardEnv()); }
    setState('yard');
    fadeCol = '246,242,232';
    yardT = 0; restartA = 0;
    A.windStart();
  }

  function setState(s) { state = s; st = 0; idle = 0; }

  // ---------------------------------------------------------------- 物理の環境
  const liqBox = { y: 0, x: 0, z: 0, r: 0, fx: 0, fz: 0 };
  function shopEnv(t) {
    const R = gW.R;
    liqBox.y = gW.surfY; liqBox.r = gW.R; liqBox.fx = Math.sin(t * 1.7) * R * 0.3; liqBox.fz = Math.cos(t * 1.3) * R * 0.3;
    return {
      g: 12 * gW.clothH, damp: 0.994, aero: 1.6, drag: 0.05,
      wx: Math.sin(t * 0.37) * R * 0.08, wy: 0, wz: Math.sin(t * 0.23 + 1) * R * 0.1,
      liq: liqBox, iters: 8,
    };
  }
  const WF = [0, 0, 0];
  function yardEnv() {
    const t = yst.t, w = yst.wind, ch = gY.ch;
    return {
      g: 11 * ch, damp: 0.996, aero: 5.0, drag: 0.05,
      wx: w * ch * 1.7, wy: -w * ch * 0.08, wz: w * ch * 1.1,
      windField: (x, y, z) => {
        const a = w * ch * 1.5;
        WF[0] = (F.noise2(x / ch * 1.5 + t * 1.3, y / ch * 1.5) - 0.5) * a;
        WF[1] = (F.noise2(x / ch * 1.5 + 9, y / ch * 1.5 - t * 1.1) - 0.5) * a * 0.4;
        WF[2] = (F.noise2(x / ch * 1.2 - t * 1.6, y / ch * 1.2 + 4) - 0.5) * a * 1.6;
        return WF;
      },
      liq: null, iters: 8,
    };
  }

  // ---------------------------------------------------------------- 入力
  let ptr = null;
  function toLocal(e) { return [e.clientX, e.clientY]; }
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    A.init();
    const [x, y] = toLocal(e);
    ptr = { id: e.pointerId, x, y, x0: x, y0: y, t: 0 };
    try { canvas.setPointerCapture(e.pointerId); } catch (er) { }
    onTap(x, y);
  }, { passive: false });
  canvas.addEventListener('pointermove', (e) => {
    if (!ptr || e.pointerId !== ptr.id) return;
    e.preventDefault();
    const [x, y] = toLocal(e);
    const dx = x - ptr.x, dy = y - ptr.y;
    ptr.x = x; ptr.y = y;
    onDrag(x, y, dx, dy);
  }, { passive: false });
  // iOS では指を離したときの方が確実に音を出せるので、そこでも準備する
  const up = (e) => { A.init(); if (ptr && e.pointerId === ptr.id) ptr = null; };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('touchend', () => A.init(), { passive: true });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());

  function clothCenter() {
    const b = cloth.bounds();
    return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, b];
  }

  function puff(x, y, s) {
    const R = scene === 'shop' ? gW.R : gY.cw * 0.8;
    const hit = cloth.push(x, y, 0, 0, R * 0.5, 1, R * 0.10 * s);
    if (!hit) {
      // 布から離れたところを触っても、布にそよ風が届く
      const [cx, cy] = clothCenter();
      const dir = x < cx ? 1 : -1;
      cloth.push(cx, cy, dir * R * 0.04 * s, 0, R * 1.2, 0.8, R * 0.05 * s);
    }
  }

  function onTap(x, y) {
    idle = 0;
    if (scene === 'shop') {
      if (state === 'ready' || state === 'intro') { if (state === 'intro' && st < 0.5) return; beginLower(); }
      else if (state === 'soak' || (state === 'lower' && st > 0.4)) { wantRaise = true; }
      else if (state === 'air' || state === 'raise') { puff(x, y, 1); }
      else if (state === 'done') {
        if (dips < MAX_DIPS && st > 1.0) beginLower(); else puff(x, y, 1);
      }
    } else if (state === 'yard') {
      if (restartBtn && restartA > 0.6 && Math.hypot(x - restartBtn.x, y - restartBtn.y) < restartBtn.r * 1.5) {
        setState('toShop'); return;
      }
      yst.gust = Math.min(2.2, yst.gust + 0.9);
      const [cx] = clothCenter();
      puff(x, y, x < cx ? 1.4 : 1.0);
    }
  }

  function onDrag(x, y, dx, dy) {
    idle = 0;
    const R = scene === 'shop' ? gW.R : gY.cw * 0.8;
    const k = 0.55;
    cloth.push(x, y, dx * k, dy * k, R * 0.4, 1, Math.hypot(dx, dy) * 0.25);
    if (scene === 'yard') yst.gust = Math.min(2.2, yst.gust + Math.hypot(dx, dy) / (R * 4));
  }

  function beginLower() {
    cloth.beginDip();
    wantRaise = false;
    setState('lower');
    entrySplash = false;
    bloomed = false;
  }
  function beginRaise() {
    setState('raise');
    excess = 1;
    A.pour(2.6);
  }

  // ---------------------------------------------------------------- 更新
  function update(dt) {
    time += dt; st += dt; idle += dt;
    if (scene === 'shop') updateShop(dt); else updateYard(dt);
    // 画面のフェード
    const fadeOut = (state === 'toYard' || state === 'toShop');
    const target = fadeOut ? 1 : 0;
    const sp = fadeOut ? 0.8 : (state === 'intro' ? 0.9 : 0.7);
    fadeA += Math.sign(target - fadeA) * Math.min(Math.abs(target - fadeA), dt * sp);
    if (state === 'toYard') fadeCol = '246,242,232';
    if (state === 'toShop') fadeCol = '0,0,0';
    if (state === 'toYard' && fadeA >= 0.999) startYard();
    if (state === 'toShop' && fadeA >= 0.999) { A.windStop(); startShop(); }
  }

  function updateShop(dt) {
    const R = gW.R;
    // 進行
    switch (state) {
      case 'intro': if (st > 1.2) setState('ready'); break;
      case 'ready': rodK = 0; if (idle > 14) beginLower(); break;
      case 'lower': {
        rodK = F.easeInOut(st / 1.7);
        if (st >= 1.7) { rodK = 1; setState('soak'); }
        break;
      }
      case 'soak': rodK = 1; if (st > 6 || (wantRaise && st > 1.2)) beginRaise(); break;
      case 'raise': {
        rodK = 1 - F.easeInOut(st / 2.1);
        if (st >= 2.1) { rodK = 0; dips++; setState('air'); }
        break;
      }
      case 'air': {
        const ml = cloth.meanL();
        if (!bloomed && st > 0.3) { bloomed = true; A.bloom(dips - 1); }
        if (st > 5 && ml < 0.035) setState('done');
        break;
      }
      case 'done':
        if (dips >= MAX_DIPS && st > 3.5) setState('toYard');
        else if (idle > 11) setState('toYard');
        break;
    }
    // 竿の小さな揺れ（染め手が液の中で布を動かす）
    const bobT = state === 'soak' ? Math.min(1, st) : 0;
    rodBob = bobT * (Math.sin(time * 2.2) * 0.05 + Math.sin(time * 3.7) * 0.02) * R;
    // 引き上げた直後は、染め手が布を軽くゆすって空気に当てる
    const shake = state === 'air' && st < 3.2 ? Math.sin(st * 6.2) * R * 0.045 * Math.exp(-st * 0.85) * Math.min(1, st * 3) : 0;
    cloth.ax = Math.sin(time * 1.6) * R * 0.05 * bobT + shake;
    cloth.ay = rodYNow();
    cloth.az = 0;

    // 布の物理
    const steps = Math.min(4, Math.max(1, Math.round(dt * 120)));
    const env = shopEnv(time);
    for (let i = 0; i < steps; i++) { cloth.computeNormals(); cloth.step(dt / steps, env); }
    const cap = DIP_CAP[Math.min(dips, DIP_CAP.length - 1)];
    cloth.updateDye(dt, { dipCap: cap, ox: 0.30, dry: 0.004 });

    // 液面との出入り
    let subN = 0;
    for (let i = 0; i < cloth.n; i++) subN += cloth.sub[i];
    pushers.length = 0;
    const nx = cloth.nx, p = cloth.p;
    const crossings = [];
    for (let i = 0; i < nx; i += 2) {
      for (let j = 0; j < cloth.ny - 1; j++) {
        const a = (j * nx + i) * 3, b = ((j + 1) * nx + i) * 3;
        if ((p[a + 1] - gW.surfY) * (p[b + 1] - gW.surfY) <= 0) { crossings.push([p[a], p[a + 2]]); break; }
      }
    }
    for (const c of crossings) pushers.push({ x: c[0], z: c[1], r: R * 0.2, s: R * 7 });
    if (rodYNow() > gW.surfY) {
      for (const sx of [-0.72, 0.72]) pushers.push({ x: cloth.ax + sx * gW.rodHalf, z: 0, r: R * 0.14, s: R * 5 });
    }
    const dSub = subN - lastSub;
    if (dSub > 0 && !entrySplash) {
      entrySplash = true; A.splash(1);
      liq.disturb = 1;
      for (let k = 0; k < 7; k++) {
        const x = (k / 6 - 0.5) * gW.clothW * 0.9;
        WS.addRipple(liq, x, (Math.random() - 0.5) * R * 0.05, 1.2, R * (0.5 + Math.random() * 0.3), 2.0);
        for (let m = 0; m < 3; m++) liq.splash.push({ x, y: gW.surfY, z: 0, vx: (Math.random() - 0.5) * R * 0.6, vy: -R * (0.8 + Math.random() * 1.2), vz: -Math.random() * R * 0.4, r: R * (0.006 + Math.random() * 0.006), age: 0 });
      }
    }
    if (state === 'raise' && rodYNow() < gW.surfY && st < 0.9 && dSub < 0) {
      // 竿が出た瞬間
    }
    lastSub = subN;
    // 布が出入りしている間は波紋
    rippleAcc += dt;
    const moving = state === 'lower' || state === 'raise' || state === 'soak';
    if (moving && crossings.length && rippleAcc > (state === 'soak' ? 0.5 : 0.22)) {
      rippleAcc = 0;
      const c = crossings[(Math.random() * crossings.length) | 0];
      WS.addRipple(liq, c[0], c[1], state === 'soak' ? 0.4 : 0.7, R * 0.4, 1.5);
    }
    // 布から抜ける空気の泡
    popAcc += dt;
    if (state === 'soak' || (state === 'lower' && subN > 0)) {
      const rate = state === 'soak' ? Math.max(0.12, 0.05 + st * 0.06) : 0.05;
      if (popAcc > rate) {
        popAcc = 0;
        WS.addPop(liq, cloth.ax + (Math.random() - 0.5) * gW.clothW, (Math.random() - 0.5) * R * 0.3, R * (0.008 + Math.random() * 0.02));
        if (Math.random() < 0.25) A.blub();
      }
    }
    // 甕の発酵の泡（ときどき）
    ambAcc -= dt;
    if (ambAcc < 0) {
      ambAcc = 2.5 + Math.random() * 4;
      const a = Math.random() * 6.28, d = Math.random() * R * 0.7;
      WS.addPop(liq, Math.cos(a) * d, Math.sin(a) * d, R * 0.012);
    }
    liq.disturb *= Math.exp(-dt * 0.6);

    // しずく
    excess *= Math.exp(-dt / 4.5);
    if (state === 'raise' || state === 'air' || state === 'done') {
      const rate = excess * 46 + (cloth.W[cloth.n - 1] > 0.5 ? 1.2 : 0);
      dripAcc += dt * rate;
      while (dripAcc > 1) {
        dripAcc -= 1;
        const i = (cloth.ny - 1) * nx + ((Math.random() * nx) | 0);
        const k = i * 3;
        if (p[k + 1] < gW.surfY - 0.02 * R && cloth.W[i] > 0.3) {
          WS.addDrop(liq, p[k], p[k + 1] + R * 0.01, p[k + 2], R * 0.2, R * (0.005 + Math.random() * 0.006 + excess * 0.005));
        }
      }
    }
    WS.update(liq, gW, dt, pushers, { onDrip: (x, z, s) => A.drip(s) });
  }

  function updateYard(dt) {
    YD.update(yst, gY, dt);
    yardT += dt;
    const steps = Math.min(4, Math.max(1, Math.round(dt * 120)));
    const env = yardEnv();
    for (let i = 0; i < steps; i++) { cloth.computeNormals(); cloth.step(dt / steps, env); }
    cloth.updateDye(dt, { dipCap: 0, ox: 0.5, dry: 0.07 });
    A.windSet(Math.min(1, yst.wind / 1.6));
    birdT -= dt;
    if (birdT < 0) { birdT = 5 + Math.random() * 9; A.bird(); }
    if (state === 'yard' && yardT > 10) restartA = Math.min(1, restartA + dt * 0.6);
  }

  // ---------------------------------------------------------------- 描画
  const LIGHT_SHOP = norm([-0.55, -0.62, -0.56]);
  const LIGHT_YARD = norm([-0.5, -0.62, -0.6]);
  function norm(v) { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }
  const clipBox = { y: 0, x: 0, z: 0, r: 0, wob: null };

  const flap = { col: '', back: '', x0: 0, x1: 0 };
  function topColor() {
    // 竿にかけた折り返し部分の色（上辺の染まり具合に、正面からの光）
    let I = 0, L = 0, Wt = 0;
    for (let i = 0; i < cloth.nx; i++) { I += cloth.I[i]; L += cloth.L[i]; Wt += cloth.W[i]; }
    const n = cloth.nx, c = F.dyeColor(I / n, L / n, Wt / n, [0, 0, 0]);
    const k = scene === 'shop' ? 235 : 250;
    flap.col = F.rgb(Math.min(255, c[0] * k * 1.0), Math.min(255, c[1] * k * 0.97), Math.min(255, c[2] * k * 0.92));
    flap.back = F.rgb(c[0] * k * 0.55, c[1] * k * 0.53, c[2] * k * 0.5);
    flap.x0 = cloth.sx[0]; flap.x1 = cloth.sx[cloth.nx - 1];
    return flap;
  }

  function drawClothGrain(c, view) {
    if (!asset.grain) return;
    c.save();
    c.beginPath();
    cloth.outline(c);
    c.clip();
    const b = cloth.bounds();
    if (view.clip) {
      // 液面より上だけ
      const P = [0, 0, 0]; gW.proj(0, gW.surfY, 0, P);
      c.beginPath(); c.rect(0, 0, W, P[1] - gW.R * 0.02); c.clip();
      if (b[1] > P[1]) { c.restore(); return; }
    }
    const ox = cloth.sx[0], oy = cloth.sy[0];
    c.translate(ox, oy);
    c.fillStyle = asset.grain;
    c.globalAlpha = 0.8;
    c.fillRect(b[0] - ox, b[1] - oy, b[2] - b[0], b[3] - b[1]);
    c.restore();
  }

  // 布は布の大きさだけの別キャンバスに少し粗めの解像度で描き、拡大して重ねる。
  // 布の陰影はなめらかなので見た目はほぼ変わらず、いちばん重い「布の面の塗り」が半分以下になる
  const clothC = F.canvas(2, 2), cctx = clothC.getContext('2d');
  let lastView = null;
  function drawClothLayer(view, grain) {
    lastView = view;
    const b = cloth.bounds(), pad = 3;
    const x0 = Math.floor(Math.max(0, b[0] - pad)), y0 = Math.floor(Math.max(0, b[1] - pad));
    const x1 = Math.ceil(Math.min(W, b[2] + pad)), y1 = Math.ceil(Math.min(H, b[3] + pad));
    if (x1 <= x0 || y1 <= y0) { cloth.drawn = 0; return; }
    if (Q.get('direct')) { cloth.draw(ctx, view); if (cloth.drawn > 0 && grain) drawClothGrain(ctx, view); return; }
    const k = Math.min(dpr, +(Q.get('ck') || LEVELS[level].ck));
    const cw = Math.ceil((x1 - x0) * k), ch = Math.ceil((y1 - y0) * k);
    if (clothC.width < cw || clothC.height < ch) {
      clothC.width = Math.max(clothC.width, cw + 64); clothC.height = Math.max(clothC.height, ch + 64);
    }
    cctx.setTransform(1, 0, 0, 1, 0, 0);
    cctx.clearRect(0, 0, cw + 1, ch + 1);
    cctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
    cloth.draw(cctx, view);
    if (cloth.drawn === 0) return;
    if (grain) drawClothGrain(cctx, view);
    ctx.drawImage(clothC, 0, 0, cw, ch, x0, y0, cw / k, ch / k);
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (scene === 'shop') renderShop(); else renderYard();
    if (fadeA > 0.002) {
      ctx.fillStyle = 'rgba(' + fadeCol + ',' + fadeA.toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  function renderShop() {
    const g = gW, R = g.R;
    ctx.clearRect(0, 0, W, H);
    if (on('liq')) WS.drawLiquid(ctx, g, liq, asset.bubble, asset.foamBase, dpr);
    clipBox.y = g.surfY; clipBox.r = R; clipBox.wob = (x, z) => Math.sin(x / R * 9 + time * 3) * R * 0.004;
    const view = {
      cx: g.cx, cy: g.cy, sin: g.sin, cos: g.cos, F: g.F, L: LIGHT_SHOP,
      amb: 0.40, dif: 0.74, spec: 0.36, trans: 0.18, tint: [1.0, 0.965, 0.91],
      clip: clipBox, seam: 1.1, smooth: !Q.get('grad') && LEVELS[level].tex,
    };
    cloth.prepare(view);
    if (on('cloth')) drawClothLayer(view, on('grain') && LEVELS[level].grain);
    WS.drawFrontLip(ctx, g, asset.front);
    WS.drawRod(ctx, g, rodYNow(), cloth.ax, cloth.drawn > 0 ? topColor() : null);
    drawStreams(g);
    WS.drawDrops(ctx, g, liq);
    if (on('dust')) WS.drawDust(ctx, g, liq, asset.dust);
    drawHint();
  }

  // 引き上げた直後、布のすその低いところから液が細い筋になって流れ落ちる
  const SP = [0, 0, 0], SQ = [0, 0, 0];
  function drawStreams(g) {
    if (excess < 0.35 || cloth.drawn === 0) return;
    const nx = cloth.nx, p = cloth.p, base = (cloth.ny - 1) * nx, R = g.R;
    const a = Math.min(1, (excess - 0.35) * 2.2);
    streamN = 0;
    ctx.lineCap = 'round';
    for (let i = 1; i < nx - 1; i++) {
      const k = (base + i) * 3, kl = k - 3, kr = k + 3;
      // すその中で局所的に一番低いところ
      if (!(p[k + 1] >= p[kl + 1] && p[k + 1] >= p[kr + 1])) continue;
      if (p[k + 1] > g.surfY - 0.02 * R) continue;
      g.proj(p[k], p[k + 1], p[k + 2], SP);
      g.proj(p[k], g.surfY, p[k + 2], SQ);
      const wob = Math.sin(time * 23 + i) * 0.8; streamN++;
      // 上が太く、下に行くほど細くなって途切れがちになる液の筋
      const w0 = Math.max(1.6, R * 0.014 * (0.4 + 0.6 * a)), w1 = w0 * 0.35;
      const len = (SQ[1] - SP[1]) * (0.75 + 0.25 * a);
      const gr = ctx.createLinearGradient(0, SP[1], 0, SP[1] + len);
      gr.addColorStop(0, 'rgba(150,152,70,0.95)'); gr.addColorStop(0.7, 'rgba(140,146,66,' + (0.5 + 0.4 * a).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(140,146,66,0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.moveTo(SP[0] - w0 / 2, SP[1] - 1);
      ctx.quadraticCurveTo(SP[0] - w1 / 2 + wob, SP[1] + len * 0.5, SP[0] - w1 / 2 + wob * 0.6, SP[1] + len);
      ctx.lineTo(SP[0] + w1 / 2 + wob * 0.6, SP[1] + len);
      ctx.quadraticCurveTo(SP[0] + w1 / 2 + wob, SP[1] + len * 0.5, SP[0] + w0 / 2, SP[1] - 1);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(245,240,200,' + (0.2 + 0.3 * a).toFixed(3) + ')';
      ctx.lineWidth = Math.max(0.6, w1 * 0.4);
      ctx.beginPath(); ctx.moveTo(SP[0] - w0 * 0.2, SP[1]); ctx.lineTo(SP[0] - w1 * 0.2 + wob * 0.5, SP[1] + len * 0.6); ctx.stroke();
      if (Math.random() < dt60 * 0.15) WS.addRipple(liq, p[k], p[k + 2], 0.35 * a, R * 0.35, 0.8);
    }
  }
  let dt60 = 1, streamN = 0;

  function drawHint() {
    let show = false, x = 0, y = 0;
    if (state === 'ready' && idle > 2.2) { const c = clothCenter(); x = c[0]; y = c[1]; show = true; }
    else if (state === 'done' && dips < MAX_DIPS && st > 2.5 && idle > 2.5) { const c = clothCenter(); x = c[0]; y = c[1]; show = true; }
    else if (state === 'soak' && st > 2.6) { const P = [0, 0, 0]; gW.proj(0, gW.surfY, 0, P); x = P[0]; y = P[1] - gW.R * 0.3; show = true; }
    if (!show) return;
    const R = gW.R;
    for (let k = 0; k < 2; k++) {
      const ph = ((time * 0.65 + k * 0.5) % 1);
      const r = R * (0.06 + ph * 0.22), a = 0.42 * (1 - ph) * Math.min(1, (idle - 2.2) * 1.5 + (state === 'soak' ? 1 : 0));
      if (a <= 0) continue;
      ctx.strokeStyle = 'rgba(255,250,235,' + a.toFixed(3) + ')';
      ctx.lineWidth = Math.max(2, R * 0.012);
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.stroke();
    }
    const a2 = 0.28 * (0.6 + 0.4 * Math.sin(time * 4));
    ctx.fillStyle = 'rgba(255,250,235,' + a2.toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(x, y, R * 0.04, 0, 6.283); ctx.fill();
  }

  function renderYard() {
    const g = gY;
    ctx.clearRect(0, 0, W, H);
    if (cloudsFor !== yst || cloudsDpr !== dpr) {
      if (cloudsFor) YD.unmountClouds(cloudsFor);
      YD.mountClouds(yst, dpr, canvas); cloudsFor = yst; cloudsDpr = dpr;
    }
    YD.drawSky(ctx, g, yst);
    YD.drawBirds(ctx, g, yst);
    YD.drawPosts(ctx, g);
    YD.drawShadow(ctx, g, cloth, 1);
    const view = {
      cx: g.cx, cy: g.poleY, sin: 0, cos: 1, F: g.F, L: LIGHT_YARD,
      amb: 0.74, dif: 0.72, spec: 0.32, trans: 0.45, tint: [1.0, 0.985, 0.96],
      clip: null, seam: 1.1, smooth: !Q.get('grad') && LEVELS[level].tex,
    };
    cloth.prepare(view);
    drawClothLayer(view, LEVELS[level].grain);
    YD.drawPole(ctx, g, topColor().col);
    YD.drawGrass(ctx, g, yst);
    YD.drawLeaves(ctx, g, yst);
    restartBtn = YD.drawRestart(ctx, g, restartA, Math.sin(time * 3));
  }

  // ---------------------------------------------------------------- ループ
  // 重いときは段階的に軽くする（画面の解像度 → 布の地合い・布の解像度）
  const LEVELS = [
    // ck: 布を描く解像度（CSSピクセルあたり）。1 だと布目の模様が等倍で写せて速い
    { pix: 3.4e6, grain: true, tex: true, ck: 1.0 },
    { pix: 2.5e6, grain: true, tex: true, ck: 1.0 },
    { pix: 1.9e6, grain: false, tex: true, ck: 0.9 },
    { pix: 1.5e6, grain: false, tex: true, ck: 0.75 },
  ];
  level = Math.max(0, Math.min(3, +(Q.get('q') || 0)));
  maxPix = LEVELS[level].pix;
  let last = 0, perfAcc = 0, perfN = 0, perfSlow = 0, running = true, hold = 0;
  function frame(ts) {
    if (!running) return;
    const dt = last ? Math.min(0.05, (ts - last) / 1000) : 1 / 60;
    last = ts; dt60 = dt * 60 * 0.2;
    const t0 = performance.now();
    update(dt);
    render();
    const cost = performance.now() - t0;
    perfAcc += dt; perfN++;
    if (hold > 0) { hold -= dt; perfAcc = 0; perfN = 0; }
    if (perfAcc > 2.5) {
      const fps = perfN / perfAcc;
      const busy = state === 'toYard' || state === 'toShop' || state === 'intro';
      if (!busy && !Q.get('lock') && fps < 45 && level < LEVELS.length - 1) {
        perfSlow++;
        if (perfSlow >= 2) { level++; maxPix = LEVELS[level].pix; resize(); perfSlow = 0; hold = 1.5; }
      } else perfSlow = 0;
      F.stats = { fps, cost, dpr, level, pix: canvas.width * canvas.height, quads: cloth.drawn };
      perfAcc = 0; perfN = 0;
    }
    requestAnimationFrame(frame);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { running = false; if (A.ctx) A.ctx.suspend(); }
    else { if (!running) { running = true; last = 0; requestAnimationFrame(frame); } if (A.ctx) A.ctx.resume(); }
  });
  let rt = 0;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 120); });

  resize();
  startShop();
  requestAnimationFrame(frame);

  // 確認用
  F.debug = {
    get state() { return state; }, get scene() { return scene; }, get dips() { return dips; },
    meanL: () => cloth.meanL(), meanI: () => cloth.meanI(), get excess() { return excess; }, get streams() { return streamN; },
    get cloth() { return cloth; }, get view() { return lastView; }, get liq() { return liq; },
    tap: (x, y) => onTap(x == null ? W / 2 : x, y == null ? H / 2 : y),
    // n フレームを続けて描き、描画の実コスト（ラスタライズ込み）を ms/フレームで返す
    bench: (n, reps) => {
      n = n || 15; let best = 1e9;
      for (let r = 0; r < (reps || 6); r++) {
        const t0 = performance.now();
        for (let i = 0; i < n; i++) { update(1 / 60); render(); ctx.getImageData(0, 0, 1, 1); }
        best = Math.min(best, (performance.now() - t0) / n);
      }
      return best;
    },
  };
})(window.F54);
