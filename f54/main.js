// f54 藍染め — 進行・入力・描画ループ
//
// あそび方（文字なし）
//   布を触る … タップ＝糸でくくる（同じ所をもう一度で巻き数↑）／長押し＝くしゃっ（とても長いと変な形）
//              ぐるぐる＝ねじる（うずまき）／横になぞる＝帯（しま）／下へ引く＝自分の手で浸す（途中まで＝ぼかし）
//   甕を触る … 布を沈める。浸している間：タップ＝引き上げ、連打＝もみ込む、長押し＝押さえる（やりすぎ注意）
//              上へなぞる＝自分で引き上げる（ゆっくり＝きれい、さっと＝むら・こぼれる）
//   くくり目 … 染めたあとにタップでほどく → 模様があらわれる
//   手桶     … タップ＝水をかけて洗う（濃すぎ・むらを直す）。引っぱって離すとそこへかける
//   撹拌棒   … かき混ぜる（藍が元気に）／落ちた布を拾う
//   竿の端   … つつくと揺れる。3回で布が甕に落ちる
//   こぼれた液 … こすってふく
//   お日さま … 外の干し場へ
'use strict';
(function (F) {
  const WS = F.Workshop, YD = F.Yard, A = F.Audio, PR = F.Props, J = F.Judge, SB = F.Shibori;
  WS.dynamicStick = true;
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  // 動かない背景は下の層のキャンバスに一度だけ描く（毎フレーム描き直さないので軽い）
  const bgCanvas = document.getElementById('bg');
  const bgCtx = bgCanvas.getContext('2d', { alpha: false });

  const Q = new URLSearchParams(location.search);
  const OFF = (Q.get('no') || '').split(',');
  const on = (k) => OFF.indexOf(k) < 0;
  const NX = 19, NY = 22;
  const DIP_CAP = [1.0, 0.55, 0.42, 0.36, 0.32, 0.3];
  const ASP = 0.9;

  let W = 0, H = 0, dpr = 1, maxPix = 3.4e6, level = 0;
  let gW = null, gY = null, gP = null;
  const asset = {};
  let liq = null, yst = null;
  const cloth = new F.Cloth(NX, NY, 3);
  const binder = new SB.Binder(cloth);
  const props = PR.make();

  // 進行
  let scene = 'shop';
  let state = 'intro', st = 0; // st = その状態での経過時間
  let idle = 0, dips = 0, rodK = 0, rodBob = 0, bobV = 0, kickY = 0, excess = 0, time = 0;
  let fadeA = 1, fadeCol = '0,0,0';
  let lastSub = 0, subN = 0, entrySplash = false, rippleAcc = 0, popAcc = 0, dripAcc = 0, ambAcc = 3;
  let wantRaise = false, bloomed = false, restartA = 0, restartBtn = null, yardT = 0, birdT = 4;
  const pushers = [];
  // 浸しの記録
  let inDip = false, soakT = 0, soakIdle = 0, momi = 0, lastSoakTap = -9, pendRaise = -1, holdSoak = false;
  let kBoost = 0, depth = 1, early = false, lowerFrom = 0;
  let raiseFrom = 0, raiseDur = 2.1, raiseKind = 'normal', handFrom = '', handK0 = 0, handY0 = 0, handStart = null, handTarget = 0;
  const kHist = [];
  // 竿・甕・水
  let tiltA = 0, tiltV = 0, tiltTaps = 0, tiltLast = -9, tiltHold = 0, tiltSide = 1;
  let vat = 1, water = 0; // vat=藍の元気さ, water=しずくが水っぽいか（洗った後）
  let flags = {}, result = null, workId = 0, reevalT = -1, rubSnd = 0, crinkT = 0;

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
    gW = WS.layout(W, H); gY = YD.layout(W, H); gP = PR.layout(gW);
    asset.shopBuilt = false; asset.yardBuilt = false;
    if (scene === 'shop') buildShop(); else buildYard();
    if (oldW && scene === 'shop') {
      cloth.rescale(gW.R / oldW.R, 0, rodYNow(), 0);
      if (liq && oldW.R !== gW.R) { liq = WS.makeLiquidState(gW); }
      const f = gW.R / oldW.R;
      for (const p of props.puddles) { p.x *= f; p.z *= f; p.r *= f; }
    } else if (oldY && scene === 'yard') {
      cloth.rescale(gY.cw / oldY.cw, 0, 0, 0);
      if (oldY.W !== gY.W || oldY.H !== gY.H) { const e = yst; yst = YD.makeState(gY); YD.carry(e, yst); }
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
    cloth.whiten(); binder.reset();
    dips = 0; rodK = 0; rodBob = 0; bobV = 0; kickY = 0; excess = 0; water = 0;
    tiltA = 0; tiltV = 0; tiltTaps = 0; tiltHold = 0; inDip = false; holdSoak = false; pendRaise = -1;
    flags = { slow: 0, fast: 0, washes: 0, earlyWash: 0, earlyDip: 0, overSoak: 0, dropped: false, prewet: false, partial: 0, momi: 0, wipes: 0, stir: 0, dilute: 0, binds: 0, knead: 0, dips: 0 };
    result = null; workId = 0;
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
    cloth.free = false; cloth.repin = 1; cloth.tilt = 0;
    cloth.hang(0, 0, 0, gY.cw, gY.ch);
    for (let i = 0; i < 160; i++) { YD.update(yst, gY, 1 / 120); cloth.computeNormals(); cloth.step(1 / 120, yardEnv()); }
    setState('yard');
    fadeCol = '246,242,232';
    yardT = 0; restartA = 0;
    A.windStart();
    // 仕上がりを見立てて記録し、干し場の様子を決める
    cloth.prepare({ cx: gY.cx, cy: gY.poleY, sin: 0, cos: 1, F: gY.F, L: LIGHT_YARD, amb: 0.74, dif: 0.72, spec: 0.32, trans: 0.45, tint: [1, 0.985, 0.96] });
    result = J.evaluate(cloth, binder, flags);
    YD.setGallery(yst, J.works());
    workId = J.saveWork(cloth, result, 0);
    YD.setEnding(yst, gY, result, cloth, spotsOf());
  }
  // ちょうちょがとまる所：ほどいた模様の中心
  function spotsOf() { return binder.list.filter((b) => b.state === 'open' && b.tot > 0.02).map((b) => b.center); }

  function setState(s) { state = s; st = 0; idle = 0; }

  // ---------------------------------------------------------------- 物理の環境
  const liqBox = { y: 0, x: 0, z: 0, r: 0, fx: 0, fz: 0 };
  function shopEnv(t) {
    const R = gW.R;
    liqBox.y = gW.surfY; liqBox.r = gW.R; liqBox.fx = Math.sin(t * 1.7) * R * 0.3; liqBox.fz = Math.cos(t * 1.3) * R * 0.3;
    if (props.stick.mode === 'stir' && props.stick.t > 0.4 && props.stick.t < 2.1) {
      const a = (props.stick.t - 0.5) * 5.5; liqBox.fx += -Math.sin(a) * R * 1.2; liqBox.fz += Math.cos(a) * R * 1.0;
    }
    return {
      g: 12 * gW.clothH, damp: 0.994, aero: 1.6, drag: 0.05,
      wx: Math.sin(t * 0.37) * R * 0.08, wy: 0, wz: Math.sin(t * 0.23 + 1) * R * 0.1,
      liq: liqBox, iters: 8, float: state === 'drop' || (state === 'fish' && st < 0.9),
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

  // ---------------------------------------------------------------- 当たり判定
  const PP = [0, 0, 0];
  function clothUp() { return scene === 'shop' && (state === 'ready' || state === 'air' || state === 'intro') && !cloth.free; }
  function clothHit(x, y) {
    const r = SB.uvAt(cloth, x, y);
    if (r.d > Math.max(18, r.cell * 0.95)) return null;
    if (scene === 'shop' && cloth.p[r.k * 3 + 1] > gW.surfY) return null; // 液の中
    return r;
  }
  function inVat(x, y) {
    gW.proj(0, gW.surfY, 0, PP);
    const rx = gW.R * PP[2], ry = gW.R * gW.sin * PP[2];
    return ((x - PP[0]) / rx) ** 2 + ((y - PP[1]) / ry) ** 2 < 1.05;
  }
  function rodEndHit(x, y) {
    if (cloth.free || rodYNow() > gW.surfY) return 0;
    const b = cloth.bounds(), half = (b[2] - b[0]) / 2, cx = (b[0] + b[2]) / 2;
    for (const s of [-1, 1]) {
      const off = s * gW.rodHalf * 0.86;
      gW.proj(cloth.ax + off * Math.cos(tiltA), rodYNow() + off * Math.sin(tiltA), 0, PP);
      if (Math.hypot(PP[0] - x, PP[1] - y) < Math.max(34, gW.R * 0.13) && Math.abs(x - cx) > half * 0.8) return s;
    }
    return 0;
  }
  function clothScreenH() { const b = cloth.bounds(); return Math.max(40, b[3] - b[1]); }

  // ---------------------------------------------------------------- 入力
  let ptr = null;
  function toLocal(e) { return [e.clientX, e.clientY]; }
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    A.init();
    const [x, y] = toLocal(e);
    if (ptr) { quickTap(x, y); return; } // 2本目の指は、ふつうのタップとして扱う
    ptr = { id: e.pointerId, x, y, x0: x, y0: y, t0: time, moved: 0, len: 0, turn: 0, lastAng: null, revs: 0, lastSx: 0, mode: null, sx: 0, sy: 0, n: 0, samples: [[time, x, y]] };
    try { canvas.setPointerCapture(e.pointerId); } catch (er) { }
    onDown(ptr);
  }, { passive: false });
  canvas.addEventListener('pointermove', (e) => {
    if (!ptr || e.pointerId !== ptr.id) return;
    e.preventDefault();
    const [x, y] = toLocal(e);
    const dx = x - ptr.x, dy = y - ptr.y, l = Math.hypot(dx, dy);
    ptr.x = x; ptr.y = y; ptr.len += l;
    ptr.moved = Math.max(ptr.moved, Math.hypot(x - ptr.x0, y - ptr.y0));
    ptr.sx += x; ptr.sy += y; ptr.n++;
    if (l > 3) {
      const a = Math.atan2(dy, dx);
      if (ptr.lastAng != null) { let da = a - ptr.lastAng; while (da > Math.PI) da -= 6.283; while (da < -Math.PI) da += 6.283; ptr.turn += da; }
      ptr.lastAng = a;
      const sx = Math.sign(dx);
      if (Math.abs(dx) > 2.5) { if (ptr.lastSx && sx !== ptr.lastSx) ptr.revs++; ptr.lastSx = sx; }
    }
    ptr.samples.push([time, x, y]);
    while (ptr.samples.length > 2 && time - ptr.samples[0][0] > 0.15) ptr.samples.shift();
    onMove(ptr, dx, dy, l);
  }, { passive: false });
  // iOS では指を離したときの方が確実に音を出せるので、そこでも準備する
  const up = (e) => {
    A.init();
    if (ptr && e.pointerId === ptr.id) { const p = ptr; ptr = null; onUp(p, e.type === 'pointercancel'); }
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('touchend', () => A.init(), { passive: true });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());

  const isTap = (p) => time - p.t0 < 0.45 && p.moved < 16;

  function clothCenter() {
    const b = cloth.bounds();
    return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, b];
  }

  function puff(x, y, s) {
    const R = scene === 'shop' ? gW.R : gY.cw * 0.8;
    const hit = cloth.push(x, y, 0, 0, R * 0.5, 1, R * 0.10 * s);
    if (!hit) {
      const [cx, cy] = clothCenter();
      const dir = x < cx ? 1 : -1;
      cloth.push(cx, cy, dir * R * 0.04 * s, 0, R * 1.2, 0.8, R * 0.05 * s);
    }
  }

  function onDown(p) {
    idle = 0;
    const x = p.x, y = p.y;
    if (state === 'toYard' || state === 'toShop' || (state === 'intro' && st < 0.4)) { p.mode = 'none'; return; }
    if (scene === 'yard') {
      const b = binder.hit(x, y);
      if (b) { p.mode = 'knob'; p.b = b; return; }
      if (restartBtn && restartA > 0.6 && Math.hypot(x - restartBtn.x, y - restartBtn.y) < restartBtn.r * 1.5) { p.mode = 'restart'; return; }
      p.mode = 'yard';
      yst.gust = Math.min(2.2, yst.gust + 0.9);
      const [cx] = clothCenter();
      puff(x, y, x < cx ? 1.4 : 1.0);
      YD.poke(yst, x, y);
      return;
    }
    // 店
    if (PR.hitSun(gP, x, y) && canLeave()) { p.mode = 'sun'; return; }
    if (PR.hitBucket(gP, x, y)) { p.mode = 'aim'; A.scoop(props.level < 0.12); return; }
    const pd = PR.hitPuddle(props, gW, x, y);
    if (pd && !(clothUp() && clothHit(x, y))) { p.mode = 'wipe'; p.pd = pd; return; }
    if (PR.stickHit(props, gW, gP, x, y)) { p.mode = 'stick'; return; }
    const re = (state === 'ready' || state === 'air' || state === 'soak') ? rodEndHit(x, y) : 0;
    if (re) { p.mode = 'rod'; p.side = re; return; }
    const kb = (state === 'ready' || state === 'air') ? binder.hit(x, y) : null;
    if (kb) { p.mode = 'knob'; p.b = kb; return; }
    if (state === 'drop') { p.mode = 'fish'; return; }
    if (state === 'soak' || state === 'lower') { p.mode = 'soak'; return; }
    if (state === 'ready' || state === 'intro') {
      const h = clothHit(x, y);
      if (h) { p.mode = 'cloth'; p.uv = h; return; }
      p.mode = 'dip'; return;
    }
    if (state === 'air') {
      if (clothHit(x, y)) { p.mode = 'airpush'; puff(x, y, 1); return; }
      p.mode = 'dip'; return;
    }
    p.mode = 'push';
  }

  function onMove(p, dx, dy, l) {
    idle = 0;
    const R = scene === 'shop' ? gW.R : gY.cw * 0.8;
    const x = p.x, y = p.y;
    switch (p.mode) {
      case 'yard':
        cloth.push(x, y, dx * 0.55, dy * 0.55, R * 0.4, 1, l * 0.25);
        yst.gust = Math.min(2.2, yst.gust + l / (R * 4));
        break;
      case 'cloth': {
        // 少し動かしただけでは決めない。まっすぐ下へ引いたら「手で浸す」、それ以外は「なぞる」
        cloth.push(x, y, dx * 0.4, dy * 0.4, R * 0.35, 1, l * 0.15);
        if (p.moved < 16) break;
        const ddx = x - p.x0, ddy = y - p.y0;
        if (Math.abs(ddx) > Math.abs(ddy) * 0.5 || ddy < 0 || p.len > p.moved * 1.25) { p.mode = 'stroke'; break; }
        if (p.moved > 40 && ddy > 0 && Math.abs(ddy) > 3 * Math.abs(ddx) && state !== 'intro') beginHand('ready', p);
        break;
      }
      case 'stroke': {
        cloth.push(x, y, dx * 0.4, dy * 0.4, R * 0.35, 1, l * 0.15);
        if (p.revs >= 2) rubAt(x, y, l);
        break;
      }
      case 'crumple': break;
      case 'airpush': case 'push':
        cloth.push(x, y, dx * 0.55, dy * 0.55, R * 0.4, 1, l * 0.25);
        if (p.mode === 'airpush' && p.revs >= 2) rubAt(x, y, l);
        break;
      case 'soak':
        if (p.moved > 14) {
          if (y - p.y0 < 0) beginHand('soak', p);
          else { p.mode = 'press'; holdSoak = true; }
        }
        break;
      case 'hand': {
        const span = H * 0.42;
        handTarget = F.clamp(handK0 + (y - handY0) / span, 0, 1.02);
        if (inDip && handFrom === 'soak' && !handStart && handTarget < depth - 0.04) handStart = { t: time, k: rodK };
        break;
      }
      case 'wipe': {
        const pd = PR.hitPuddle(props, gW, x, y) || p.pd;
        if (props.puddles.indexOf(pd) < 0) break;
        const r = PR.wipe(props, gW, pd, l, x, y);
        rubSnd -= l; if (rubSnd < 0) { rubSnd = 40; A.rub(); }
        if (r === 'clean') { A.sparkle(); flags.wipes++; binder.sparks.push({ x, y, age: 0, life: 0.7, s: 14 }); }
        break;
      }
      case 'aim': p.ax = x; p.ay = y; break;
    }
  }

  function onHold(p, dt) {
    const held = time - p.t0;
    if (p.mode === 'cloth' && p.moved < 16 && held > 0.5 && state === 'ready' && binder.list.length < 14) {
      p.mode = 'crumple';
      p.b = binder.add('crumple', { u: p.uv.u, v: p.uv.v, r: 0.1, growing: true, seed: (time * 37) % 100 });
      A.tie(1);
    }
    if (p.mode === 'crumple' && p.b) {
      const r = Math.min(0.36, 0.1 + 0.13 * (held - 0.5));
      if (Math.abs(r - p.b.r) > 0.015) binder.grow(p.b, r);
      crinkT -= dt; if (crinkT < 0) { crinkT = 0.12; A.crinkle(); }
      // ぎゅーっと押し続けると、布ごとしぼって変な形に
      if (held > 2.7) {
        binder.remove(p.b);
        p.b = binder.add('ball', { u: 0.5, v: 0.42, r: 0.5, seed: (time * 13) % 100 });
        flags.binds++;
        A.tie(3); setTimeout(() => A.tie(4), 120); setTimeout(() => A.tie(5), 240);
        p.mode = 'done';
      }
    }
    if (p.mode === 'soak' && p.moved < 14 && held > 0.38 && state === 'soak') { p.mode = 'press'; holdSoak = true; }
    if (p.mode === 'press') { holdSoak = state === 'soak'; soakIdle = 0; }
  }

  let lastMode = '';
  function onUp(p, cancel) {
    const x = p.x, y = p.y, tap = isTap(p) && !cancel;
    lastMode = p.mode + (tap ? ':tap' : ':' + (time - p.t0).toFixed(2) + '/' + p.moved.toFixed(0));
    switch (p.mode) {
      case 'restart': if (tap) setState('toShop'); break;
      case 'knob': if (tap) knobAction(p.b); break;
      case 'sun': if (tap && PR.hitSun(gP, x, y)) goYard(); break;
      case 'aim': {
        const far = p.moved > 40;
        const to = far ? [x, y] : defaultTarget();
        const ok = PR.throwWater(props, gP, to, waterHit);
        if (!ok) A.scoop(true);
        break;
      }
      case 'stick': if (tap) { if (state === 'drop') fish(); else if (state === 'ready' || state === 'air') stir(); } break;
      case 'rod': if (tap) tiltRod(p.side); break;
      case 'fish': if (tap) fish(); break;
      case 'dip': if (time - p.t0 < 1.5 && p.moved < 40) { if (state === 'ready' || state === 'intro') beginLower(1); else if (state === 'air') beginLower(1); } break;
      case 'cloth': if (tap) addRing(p.uv); break;
      case 'crumple': if (p.b) { binder.finish(p.b); flags.binds++; A.tie(2); } break;
      case 'stroke': strokeEnd(p); break;
      case 'soak': if (tap) soakTap(); break;
      case 'press': holdSoak = false; soakIdle = Math.max(0, 6 - 3); break;
      case 'hand': handRelease(p); break;
      case 'airpush': if (tap) puff(x, y, 1); break;
    }
  }

  // 2本目の指のタップ
  function quickTap(x, y) {
    if (scene === 'yard') { yst.gust = Math.min(2.2, yst.gust + 0.6); puff(x, y, 1); return; }
    if (state === 'soak') soakTap();
    else if (state === 'air') puff(x, y, 1);
  }

  function canLeave() { return scene === 'shop' && (state === 'ready' || state === 'air') && !cloth.free; }
  function goYard() { if (canLeave()) { setState('toYard'); A.sparkle(); } }

  // ---------------------------------------------------------------- 絞り
  function addRing(uv) {
    if (state !== 'ready' && state !== 'intro') return;
    if (binder.list.length >= 14) { puff(ptrX, ptrY, 1); return; }
    binder.add('ring', { u: uv.u, v: Math.max(0.06, uv.v), r: 0.075, seed: (time * 53) % 100 });
    flags.binds++;
    A.tie(1);
    cloth.push(ptrX, ptrY, 0, 0, gW.R * 0.2, 1, -gW.R * 0.02);
  }
  let ptrX = 0, ptrY = 0;
  function knobAction(b) {
    const P = binder.screenOf(b);
    if (b.state !== 'tied') return;
    if (b.dipped === 0 && b.tot < 0.02) {
      // まだ染めていない：巻き数を増やす。いっぱいなら外す（やり直し）
      if (b.kind === 'ring' && b.wraps < 3) { binder.addWrap(b); A.tie(b.wraps); }
      else { binder.untie(b, P.x, P.y, P.rs); binder.remove(b); A.untie(); }
      return;
    }
    binder.untie(b, P.x, P.y, P.rs);
    A.untie();
    if (scene === 'yard') reevalT = 1.0;
  }
  function strokeEnd(p) {
    if (state !== 'ready' || binder.list.length >= 14) return;
    const ch = clothScreenH();
    if (Math.abs(p.turn) > 4.4 && p.len > ch * 0.5 && p.n > 6) {
      // ぐるぐる → うずまき
      const cx = p.sx / p.n, cy = p.sy / p.n;
      const uv = SB.uvAt(cloth, cx, cy);
      let rr = 0; for (const s of p.samples) rr += Math.hypot(s[1] - cx, s[2] - cy); rr /= p.samples.length;
      const r = F.clamp(Math.max(rr, p.len / (Math.abs(p.turn) + 1)) / ch * 1.1, 0.16, 0.42);
      binder.add('spiral', { u: uv.u, v: Math.max(0.1, uv.v), r, dir: p.turn > 0 ? 1 : -1, seed: (time * 31) % 100 });
      flags.binds++; A.tie(2); setTimeout(() => A.tie(3), 110);
      return;
    }
    if (p.revs >= 2) return; // こすっただけ
    const b = cloth.bounds();
    if (p.moved > (b[2] - b[0]) * 0.3) {
      const a = SB.uvAt(cloth, p.x0, p.y0), e = SB.uvAt(cloth, p.x, p.y);
      const ang = Math.atan2(e.v - a.v, (e.u - a.u) * ASP);
      binder.add('band', { u: (a.u + e.u) / 2, v: F.clamp((a.v + e.v) / 2, 0.08, 0.95), r: 0.05, ang, seed: (time * 17) % 100 });
      flags.binds++; A.tie(1); setTimeout(() => A.tie(2), 90);
    }
  }
  // 濡れた布をこする
  function rubAt(x, y, l) {
    const h = clothHit(x, y); if (!h) return;
    const k = h.k; if (cloth.W[k] < 0.25) return;
    const got = cloth.scrub(h.u, h.v, 0.2, Math.min(1, l / 60));
    rubSnd -= l; if (rubSnd < 0) { rubSnd = 45; A.rub(); PR.splashAt(props, x, y, 2, 0.4); }
    if (got > 0) water = Math.max(water, 0.6);
  }

  // ---------------------------------------------------------------- 浸す
  function meanW() { let s = 0; for (let i = 0; i < cloth.n; i++) s += cloth.W[i]; return s / cloth.n; }
  function startDip() {
    cloth.beginDip();
    const wet = meanW() > 0.35;
    early = cloth.meanL() > 0.12;
    if (wet && dips === 0 && cloth.meanI() < 0.05) flags.prewet = true;
    for (let i = 0; i < cloth.n; i++) {
      let up = cloth.upN[i]; if (wet) up = 1 + (up - 1) * 0.3;
      cloth.cap[i] = DIP_CAP[Math.min(cloth.dipN[i], DIP_CAP.length - 1)] * up * vat * (early ? 0.5 : 1);
    }
    if (early) flags.earlyDip++;
    inDip = true; soakT = 0; soakIdle = 0; momi = 0; pendRaise = -1; holdSoak = false; water = 0; kBoost = 0;
    entrySplash = false; bloomed = false;
  }
  function beginLower(d) {
    if (cloth.free) return;
    startDip();
    depth = d || 1; lowerFrom = rodK;
    wantRaise = false;
    setState('lower');
  }
  function beginHand(from, p) {
    p.mode = 'hand';
    handFrom = from; handK0 = rodK; handY0 = p.y; handTarget = rodK; handStart = null;
    if (from === 'soak') { holdSoak = false; pendRaise = -1; }
    setState('hand');
  }
  function handRelease(p) {
    // 指の速さ（上向きが負）
    const s0 = p.samples[0], s1 = p.samples[p.samples.length - 1];
    const vy = s1[0] - s0[0] > 0.01 ? (s1[2] - s0[2]) / (s1[0] - s0[0]) : 0;
    if (inDip) {
      if (subN > 0) {
        if (vy < -H * 1.3 && handTarget < handK0 + 0.02) { raiseKind = 'fast'; beginRaise(0.3); return; }
        if (handFrom === 'soak' && handStart && rodK < depth - 0.08) {
          const sp = (handStart.k - rodK) / Math.max(0.05, time - handStart.t);
          raiseKind = sp > 1.5 ? 'fast' : sp < 0.33 ? 'slow' : 'normal';
          beginRaise(F.clamp(rodK / Math.max(0.2, sp), 0.3, 3.5)); return;
        }
        depth = rodK > 0.9 ? 1 : Math.max(0.2, rodK);
        if (depth < 0.95) flags.partial++;
        setState('soak'); soakIdle = 0;
        return;
      }
      finishDip(); setState('air'); return;
    }
    if (state === 'hand') setState(dips > 0 && cloth.meanL() > 0.03 ? 'air' : 'ready');
  }
  function soakTap() {
    if (state === 'lower') { if (st > 0.4) wantRaise = true; return; }
    if (state !== 'soak') return;
    soakIdle = 0;
    if (pendRaise >= 0) { pendRaise = -1; momi += 2; momiKick(); }
    else if (time - lastSoakTap < 0.5 && momi > 0) { momi++; momiKick(); }
    else pendRaise = 0.3;
    lastSoakTap = time;
  }
  // もみ込む：布を液の中でゆする
  function momiKick() {
    const R = gW.R;
    bobV += R * 1.6; kBoost = 0.6; flags.momi++;
    WS.addRipple(liq, (Math.random() - 0.5) * gW.clothW * 0.8, (Math.random() - 0.5) * R * 0.2, 0.9, R * 0.6, 1.4);
    for (let k = 0; k < 3; k++) WS.addPop(liq, (Math.random() - 0.5) * gW.clothW, (Math.random() - 0.5) * R * 0.3, R * (0.01 + Math.random() * 0.02));
    A.blub(); if (momi > 8) A.blub();
  }
  function beginRaise(dur) {
    raiseFrom = rodK; raiseDur = dur || (0.6 + 1.5 * depth);
    pendRaise = -1; holdSoak = false;
    setState('raise');
    A.pour(Math.min(2.6, raiseDur + 0.5));
    if (raiseKind === 'fast') {
      A.splash(1.3);
      const R = gW.R;
      for (let k = 0; k < 10; k++) liq.splash.push({ x: (Math.random() - 0.5) * gW.clothW, y: gW.surfY, z: (Math.random() - 0.5) * R * 0.3, vx: (Math.random() - 0.5) * R * 1.4, vy: -R * (1.2 + Math.random() * 1.6), vz: -Math.random() * R * 1.0, r: R * (0.008 + Math.random() * 0.01), age: 0 });
    }
  }
  // 布が液から出きったとき
  function finishDip() {
    if (!inDip) return;
    inDip = false;
    cloth.endDip();
    const dropped = state === 'fish';
    binder.onDipEnd({ soakT, momi, dropped });
    dips++;
    const seed = (time * 7.3) % 50;
    if (dropped) { cloth.mura(0.65, seed); raiseKind = 'normal'; }
    if (raiseKind === 'fast') { cloth.mura(0.6, seed); flags.fast++; PR.spill(props, gW, 2, false); liq.disturb = 1; }
    else if (raiseKind === 'slow') { cloth.even(0.6); flags.slow++; }
    if (early) cloth.mura(0.32, seed + 11);
    if (momi >= 3 && momi <= 16) { cloth.even(0.3); flags.knead++; }
    if (soakT > 8) flags.overSoak++;
    flags.dips = dips;
    excess = 1; water = 0;
    raiseKind = 'normal';
  }

  // ---------------------------------------------------------------- 竿・落とす・拾う・かき混ぜる
  function tiltRod(side) {
    if (time - tiltLast > 5) tiltTaps = 0;
    tiltTaps++; tiltLast = time;
    A.knock(tiltTaps);
    if (tiltTaps >= 3 && (state === 'ready' || state === 'air')) { dropCloth(side); tiltTaps = 0; return; }
    tiltV += side * (0.9 + tiltTaps * 0.7);
  }
  function dropCloth(side) {
    tiltSide = side; tiltHold = 0.7; tiltA = side * 0.1;
    setState('drop');
    flags.dropped = true;
    A.slip();
  }
  function fish() {
    if (state !== 'drop' || !cloth.free) return;
    let sx = 0, sz = 0;
    for (let i = 0; i < cloth.n; i++) { sx += cloth.p[i * 3]; sz += cloth.p[i * 3 + 2]; }
    const R = gW.R;
    let cx = sx / cloth.n, cz = sz / cloth.n; const d = Math.hypot(cx, cz); if (d > R * 0.6) { cx *= R * 0.6 / d; cz *= R * 0.6 / d; }
    props.stick.target = [cx, gW.surfY, cz];
    PR.stickGo(props, 'fish');
    A.knock(0); setTimeout(() => A.splash(0.5), 500);
    rodK = 0; tiltA = 0; tiltV = 0; tiltHold = 0;
    setState('fish');
  }
  function stir() {
    if (props.stick.mode !== 'floor') return;
    PR.stickGo(props, 'stir'); A.stir();
    vat = Math.min(1.25, vat + 0.22); flags.stir++;
  }

  // ---------------------------------------------------------------- 水
  function defaultTarget() {
    if (clothUp() || state === 'hand') {
      const c = clothCenter();
      return [c[0] + (Math.random() - 0.5) * (c[2][2] - c[2][0]) * 0.4, c[1] + (Math.random() - 0.6) * (c[2][3] - c[2][1]) * 0.4];
    }
    gW.proj(0, gW.surfY, 0, PP); return [PP[0] + (Math.random() - 0.5) * gW.R * 0.4, PP[1]];
  }
  function waterHit(x, y, amt) {
    if (scene !== 'shop' || state === 'toYard') return;
    const h = (state === 'ready' || state === 'air' || state === 'soak' || state === 'hand' || state === 'raise') && !cloth.free ? clothHit(x, y) : null;
    const R = gW.R;
    if (h) {
      if (cloth.meanL() > 0.1) flags.earlyWash++;
      const got = cloth.rinse(h.u, h.v, 0.42, amt);
      binder.onRinse(h.u, h.v, 0.42, amt);
      cloth.push(x, y, 0, 0, R * 0.5, 1, R * 0.08 * amt);
      excess = Math.max(excess, 0.55 * amt); water = got > 0.05 ? 0.8 : 1;
      flags.washes++;
      A.water(amt);
    } else if (inVat(x, y)) {
      vat = Math.max(0.5, vat - 0.09 * amt); flags.dilute++;
      const wx = (x - gW.cx) / (gW.R) * R, wz = 0;
      WS.addRipple(liq, F.clamp(wx, -R * 0.8, R * 0.8), wz, 1.0, R * 0.7, 1.6);
      pushers.push({ x: wx, z: 0, r: R * 0.5, s: R * 12 });
      liq.disturb = Math.max(liq.disturb, 0.5);
      A.water(amt * 0.8);
    } else {
      A.water(amt * 0.5);
    }
  }

  // ---------------------------------------------------------------- 更新
  function update(dt) {
    time += dt; st += dt; idle += dt;
    if (ptr) { ptrX = ptr.x; ptrY = ptr.y; onHold(ptr, dt); }
    binder.update(dt);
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
    PR.update(props, gW, gP, dt);
    // 進行
    switch (state) {
      case 'intro': if (st > 1.2) setState('ready'); rodK = 0; break;
      case 'ready':
        rodK += (0 - rodK) * Math.min(1, dt * 4);
        if (dips === 0 && idle > 14 && !ptr) beginLower(1);
        else if (dips > 0 && idle > 16 && !ptr && !binder.tied()) setState('toYard');
        else if (dips > 0 && idle > 26 && !ptr) setState('toYard');
        break;
      case 'lower': {
        rodK = F.lerp(lowerFrom, depth, F.easeInOut(st / 1.7));
        if (st >= 1.7) { rodK = depth; setState('soak'); if (wantRaise) pendRaise = 0.6; }
        break;
      }
      case 'soak': {
        const tk = depth + (holdSoak ? 0.07 : 0);
        rodK += (tk - rodK) * Math.min(1, dt * 5);
        soakIdle += dt;
        if (pendRaise >= 0) { pendRaise -= dt; if (pendRaise < 0) { raiseKind = 'normal'; beginRaise(); } }
        else if (soakIdle > 6 && !holdSoak && !ptr) { raiseKind = 'normal'; beginRaise(); }
        break;
      }
      case 'hand': {
        rodK += (handTarget - rodK) * Math.min(1, dt * 14);
        if (!inDip && subN > 0) startDip();
        if (inDip && handFrom === 'soak' && !handStart && rodK < depth - 0.04) handStart = { t: time, k: rodK };
        if (inDip && subN === 0 && soakT > 0.25) {
          if (handStart) { const sp = (handStart.k - rodK) / Math.max(0.05, time - handStart.t); raiseKind = sp > 1.5 ? 'fast' : sp < 0.33 ? 'slow' : 'normal'; }
          else raiseKind = 'normal';
          if (raiseKind === 'fast') { A.splash(1.1); }
          finishDip();
          bloomed = false;
        }
        if (!inDip && dips > 0 && handFrom === 'soak') handTarget = Math.min(handTarget, 0.15);
        break;
      }
      case 'raise': {
        rodK = raiseFrom * (1 - F.easeInOut(st / raiseDur));
        if (inDip && subN === 0 && st > 0.1) finishDip();
        if (st >= raiseDur) { rodK = 0; if (inDip) finishDip(); setState('air'); }
        break;
      }
      case 'air': {
        rodK += (0 - rodK) * Math.min(1, dt * 4);
        const ml = cloth.meanL();
        if (!bloomed && st > 0.3) { bloomed = true; A.bloom(Math.min(3, dips - 1)); }
        if (st > 5 && ml < 0.035) setState('ready');
        if (st > 40) setState('ready');
        break;
      }
      case 'drop': {
        rodK = 0;
        // 竿が傾いてから少しして布が外れ、液の中へ落ちる（ゲーム時間で数える）
        if (!cloth.free && st > 0.22) { cloth.free = true; startDip(); }
        if (idle > 14 && !ptr) fish();
        break;
      }
      case 'fish': {
        if (st > 0.9 && cloth.free) { cloth.startRepin(); }
        if (!cloth.free && cloth.repin < 1) cloth.repin = Math.min(1, cloth.repin + dt / 1.3);
        if (st > 2.3) { if (inDip) finishDip(); flags.dropped = true; setState('air'); excess = 1; }
        break;
      }
    }
    // 浸しの時間（布が液に入っている間）と、漬けすぎで濃くなる
    if (inDip && subN > 0) soakT += dt;
    const capMul = 1 + F.clamp((soakT - 6) * 0.2, 0, 1.5);
    kBoost = Math.max(0, kBoost - dt);
    // 竿の傾き（ばね）。落とすときはしばらく傾いたまま
    if (tiltHold > 0) { tiltHold -= dt; tiltA += (tiltSide * 0.42 - tiltA) * Math.min(1, dt * 10); tiltV = 0; }
    else { tiltV += (-tiltA * 34 - tiltV * 2.6) * dt; tiltA += tiltV * dt; }
    cloth.tilt = tiltA;
    // 竿の小さな揺れ（染め手が液の中で布を動かす）
    const bobT = state === 'soak' ? Math.min(1, st) : 0;
    // もみ込んだときの上下のはずみ（ばね）
    bobV += (-kickY * 60 - bobV * 7) * dt; kickY += bobV * dt;
    rodBob = bobT * (Math.sin(time * 2.2) * 0.05 + Math.sin(time * 3.7) * 0.02) * R * (holdSoak ? 0.4 : 1) + kickY;
    // 引き上げた直後は、染め手が布を軽くゆすって空気に当てる
    const shake = state === 'air' && st < 3.2 ? Math.sin(st * 6.2) * R * 0.045 * Math.exp(-st * 0.85) * Math.min(1, st * 3) : 0;
    cloth.ax = Math.sin(time * 1.6) * R * 0.05 * bobT + shake;
    cloth.ay = rodYNow();
    cloth.az = 0;

    // 布の物理
    const steps = Math.min(4, Math.max(1, Math.round(dt * 120)));
    const env = shopEnv(time);
    for (let i = 0; i < steps; i++) { cloth.computeNormals(); cloth.step(dt / steps, env); }
    cloth.updateDye(dt, { ox: 0.30, dry: 0.004, capMul, kUp: kBoost > 0 ? 2.6 : 1.25 });

    // 液面との出入り
    subN = 0;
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
    // 撹拌棒
    if (props.stick.mode !== 'floor') {
      const tip = PR.stickTip(props, gW, gP);
      if (tip[1] > gW.surfY - 0.05 * R && Math.hypot(tip[0], tip[2]) < R) {
        pushers.push({ x: tip[0], z: tip[2], r: R * 0.3, s: R * 10 });
        if (Math.random() < dt * 8) WS.addRipple(liq, tip[0], tip[2], 0.6, R * 0.4, 1.0);
        if (props.stick.mode === 'stir' && Math.random() < dt * 5) WS.addPop(liq, tip[0] + (Math.random() - 0.5) * R * 0.3, tip[2], R * 0.015);
      }
    }
    const dSub = subN - lastSub;
    if (dSub > 0 && !entrySplash) {
      entrySplash = true;
      const big = state === 'drop';
      A.splash(big ? 1.5 : 1);
      liq.disturb = 1;
      if (big) PR.spill(props, gW, 2, true);
      for (let k = 0; k < 7; k++) {
        const x = (k / 6 - 0.5) * gW.clothW * 0.9;
        WS.addRipple(liq, x, (Math.random() - 0.5) * R * 0.05, 1.2, R * (0.5 + Math.random() * 0.3), 2.0);
        for (let m = 0; m < (big ? 5 : 3); m++) liq.splash.push({ x, y: gW.surfY, z: 0, vx: (Math.random() - 0.5) * R * 0.6, vy: -R * (0.8 + Math.random() * 1.2) * (big ? 1.4 : 1), vz: -Math.random() * R * 0.4, r: R * (0.006 + Math.random() * 0.006), age: 0 });
      }
    }
    lastSub = subN;
    // 布が出入りしている間は波紋
    rippleAcc += dt;
    const moving = state === 'lower' || state === 'raise' || state === 'soak' || state === 'hand' || state === 'drop';
    if (moving && crossings.length && rippleAcc > (state === 'soak' || state === 'drop' ? 0.5 : 0.22)) {
      rippleAcc = 0;
      const c = crossings[(Math.random() * crossings.length) | 0];
      WS.addRipple(liq, c[0], c[1], state === 'soak' ? 0.4 : 0.7, R * 0.4, 1.5);
    }
    // 布から抜ける空気の泡（長く浸すほど、押さえるほど多い）
    popAcc += dt;
    if ((state === 'soak' || state === 'drop' || ((state === 'lower' || state === 'hand') && subN > 0))) {
      let rate = state === 'soak' || state === 'drop' ? Math.max(0.12, 0.05 + st * 0.06) : 0.05;
      if (holdSoak) rate = 0.05;
      if (soakT > 7) rate = Math.min(rate, 0.07);
      if (popAcc > rate) {
        popAcc = 0;
        WS.addPop(liq, cloth.ax + (Math.random() - 0.5) * gW.clothW, (Math.random() - 0.5) * R * 0.3, R * (0.008 + Math.random() * 0.02 + (soakT > 7 ? 0.01 : 0)));
        if (Math.random() < (holdSoak ? 0.5 : 0.25)) A.blub();
      }
    }
    // 甕の発酵の泡（ときどき）
    ambAcc -= dt;
    if (ambAcc < 0) {
      ambAcc = (2.5 + Math.random() * 4) / Math.max(0.5, vat);
      const a = Math.random() * 6.28, d = Math.random() * R * 0.7;
      WS.addPop(liq, Math.cos(a) * d, Math.sin(a) * d, R * 0.012);
    }
    liq.disturb *= Math.exp(-dt * 0.6);
    // 藍の華の大きさ＝甕の元気さ（水を入れると小さく、かき混ぜると大きく）
    vat += (1 - vat) * dt * 0.01;
    const show = Math.round(F.clamp(0.3 + (vat - 0.55) / 0.45 * 0.7, 0.3, 1) * 20) / 20;
    liq.show = show;

    // しずく
    excess *= Math.exp(-dt / 4.5);
    if (state === 'raise' || state === 'air' || state === 'ready' || state === 'fish' || state === 'hand') {
      const rate = excess * 46 + (cloth.W[cloth.n - 1] > 0.5 ? 1.2 : 0);
      dripAcc += dt * rate;
      while (dripAcc > 1) {
        dripAcc -= 1;
        const i = (cloth.ny - 1) * nx + ((Math.random() * nx) | 0);
        const k = i * 3;
        if (p[k + 1] < gW.surfY - 0.02 * R && cloth.W[i] > 0.3) {
          WS.addDrop(liq, p[k], p[k + 1] + R * 0.01, p[k + 2], R * 0.2, R * (0.005 + Math.random() * 0.006 + excess * 0.005), water > 0.5 ? 'rgba(120,150,195,0.7)' : null);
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
    YD.updateEnding(yst, gY, dt, cloth);
    if (yst.chimeNow) { yst.chimeNow = false; A.chime(yst.end ? yst.end.grade : 1); }
    // 干し場でほどいたら、見立て直して記録を書きかえる
    if (reevalT >= 0) {
      reevalT -= dt;
      if (reevalT < 0) {
        const prev = result;
        result = J.evaluate(cloth, binder, flags);
        workId = J.saveWork(cloth, result, workId);
        if (!prev || prev.type !== result.type || prev.grade !== result.grade) YD.setEnding(yst, gY, result, cloth, spotsOf());
      }
    }
  }

  // ---------------------------------------------------------------- 描画
  const LIGHT_SHOP = norm([-0.55, -0.62, -0.56]);
  const LIGHT_YARD = norm([-0.5, -0.62, -0.6]);
  function norm(v) { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }
  const clipBox = { y: 0, x: 0, z: 0, r: 0, wob: null };

  const flap = { col: '', back: '', x0: 0, x1: 0 };
  function topColor() {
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
    PR.drawFloor(ctx, g, gP, props, time);
    clipBox.y = g.surfY; clipBox.r = R; clipBox.wob = (x, z) => Math.sin(x / R * 9 + time * 3) * R * 0.004;
    const view = {
      cx: g.cx, cy: g.cy, sin: g.sin, cos: g.cos, F: g.F, L: LIGHT_SHOP,
      amb: 0.40, dif: 0.74, spec: 0.36, trans: 0.18, tint: [1.0, 0.965, 0.91],
      clip: clipBox, seam: 1.1, smooth: !Q.get('grad') && LEVELS[level].tex,
    };
    cloth.prepare(view);
    if (on('cloth')) drawClothLayer(view, on('grain') && LEVELS[level].grain);
    WS.drawFrontLip(ctx, g, asset.front);
    binder.drawKnobs(ctx, g.surfY, time);
    WS.drawRod(ctx, g, rodYNow(), cloth.ax, cloth.drawn > 0 && !cloth.free && cloth.repin >= 1 ? topColor() : null, tiltA);
    drawStreams(g);
    WS.drawDrops(ctx, g, liq);
    PR.drawStick(ctx, g, gP, props, time);
    if (on('dust')) WS.drawDust(ctx, g, liq, asset.dust);
    binder.drawParts(ctx);
    PR.drawFx(ctx, g, gP, props, time);
    drawAim();
    const leave = canLeave();
    PR.drawSun(ctx, gP, leave ? 0.95 : 0.35, leave && dips > 0 && state === 'ready' && idle > 3 ? 1 : 0, time);
    drawHint();
  }

  function drawAim() {
    if (!ptr || ptr.mode !== 'aim' || ptr.moved < 40) return;
    const fx = gP.bTop[0], fy = gP.bTop[1];
    ctx.strokeStyle = 'rgba(210,235,245,0.5)'; ctx.lineWidth = 3; ctx.setLineDash([6, 10]);
    const mx = (fx + ptr.x) / 2, my = Math.min(fy, ptr.y) - 60 - Math.hypot(ptr.x - fx, ptr.y - fy) * 0.25;
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.quadraticCurveTo(mx, my, ptr.x, ptr.y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(210,235,245,0.35)'; ctx.beginPath(); ctx.arc(ptr.x, ptr.y, 16, 0, 6.283); ctx.fill();
  }

  // 引き上げた直後、布のすその低いところから液が細い筋になって流れ落ちる
  const SP = [0, 0, 0], SQ = [0, 0, 0];
  function drawStreams(g) {
    if (excess < 0.35 || cloth.drawn === 0 || cloth.free) return;
    const nx = cloth.nx, p = cloth.p, base = (cloth.ny - 1) * nx, R = g.R;
    const a = Math.min(1, (excess - 0.35) * 2.2);
    const wc = water > 0.5;
    streamN = 0;
    ctx.lineCap = 'round';
    for (let i = 1; i < nx - 1; i++) {
      const k = (base + i) * 3, kl = k - 3, kr = k + 3;
      if (!(p[k + 1] >= p[kl + 1] && p[k + 1] >= p[kr + 1])) continue;
      if (p[k + 1] > g.surfY - 0.02 * R) continue;
      g.proj(p[k], p[k + 1], p[k + 2], SP);
      g.proj(p[k], g.surfY, p[k + 2], SQ);
      const wob = Math.sin(time * 23 + i) * 0.8; streamN++;
      const w0 = Math.max(1.6, R * 0.014 * (0.4 + 0.6 * a)), w1 = w0 * 0.35;
      const len = (SQ[1] - SP[1]) * (0.75 + 0.25 * a);
      const gr = ctx.createLinearGradient(0, SP[1], 0, SP[1] + len);
      if (wc) { gr.addColorStop(0, 'rgba(150,175,215,0.8)'); gr.addColorStop(0.7, 'rgba(150,175,215,' + (0.4 + 0.3 * a).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(150,175,215,0)'); }
      else { gr.addColorStop(0, 'rgba(150,152,70,0.95)'); gr.addColorStop(0.7, 'rgba(140,146,66,' + (0.5 + 0.4 * a).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(140,146,66,0)'); }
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

  // 次にできることを、やわらかい光の輪で知らせる（文字は使わない）
  function drawHint() {
    let show = false, x = 0, y = 0, sinceK = 2.2;
    const vatPt = () => { gW.proj(0, gW.surfY, -gW.R * 0.55, PP); return [PP[0], PP[1]]; };
    if (ptr) return;
    if (state === 'ready' && dips === 0 && idle > 2.2) {
      // 最初は甕（沈める）。くくった後も甕
      [x, y] = vatPt(); show = true;
    } else if (state === 'ready' && dips > 0 && idle > 3) {
      const tied = binder.list.find((b) => b.state === 'tied' && b.tot > 0.02);
      if (tied && ((time / 3) | 0) % 2 === 0) { const P = binder.screenOf(tied); x = P.x; y = P.y; }
      else if (((time / 3) | 0) % 3 === 1) { [x, y] = vatPt(); }
      else { x = gP.sun.x; y = gP.sun.y; }
      show = true; sinceK = 3;
    } else if (state === 'soak' && st > 2.6 && !holdSoak) {
      gW.proj(0, gW.surfY, 0, PP); x = PP[0]; y = PP[1] - gW.R * 0.3; show = true; sinceK = 0;
    } else if (state === 'drop' && idle > 2) {
      gW.proj(gP.stick0[0], gP.stick0[1], gP.stick0[2], PP); x = PP[0] + gW.R * 0.1; y = PP[1] + gW.R * 0.1; show = true;
    } else if (state === 'ready' && props.puddles.length && idle > 8 && ((time / 4) | 0) % 2) {
      const pd = props.puddles[0]; gW.proj(pd.x, 0, pd.z, PP); x = PP[0]; y = PP[1]; show = true; sinceK = 8;
    }
    if (!show) return;
    hintRing(x, y, gW.R, sinceK);
  }
  function hintRing(x, y, R, sinceK) {
    for (let k = 0; k < 2; k++) {
      const ph = ((time * 0.65 + k * 0.5) % 1);
      const r = R * (0.06 + ph * 0.22), a = 0.42 * (1 - ph) * Math.min(1, (idle - sinceK) * 1.5 + (state === 'soak' ? 1 : 0));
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
    YD.drawRainbow(ctx, g, yst);
    YD.drawGallery(ctx, g, yst, time);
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
    YD.drawStars(ctx, g, yst, cloth, time);
    binder.drawKnobs(ctx, null, time);
    // 干し場でも、くくったままの所があれば光の輪で知らせる（ほどける）
    if (!ptr && state === 'yard' && idle > 4) {
      const tied = binder.list.find((b) => b.state === 'tied');
      if (tied) { const P = binder.screenOf(tied); hintRing(P.x, P.y, g.cw * 0.8, 4); }
    }
    YD.drawPole(ctx, g, topColor().col);
    YD.drawVisitors(ctx, g, yst, cloth, time);
    YD.drawGrass(ctx, g, yst);
    YD.drawLeaves(ctx, g, yst);
    binder.drawParts(ctx);
    restartBtn = YD.drawRestart(ctx, g, restartA, Math.sin(time * 3));
  }

  // ---------------------------------------------------------------- ループ
  const LEVELS = [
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
    get cloth() { return cloth; }, get view() { return lastView; }, get liq() { return liq; }, get binder() { return binder; },
    get props() { return props; }, get flags() { return flags; }, get result() { return result; }, get vat() { return vat; },
    get soakT() { return soakT; }, get lastMode() { return lastMode; }, get layout() { return { gW, gY, gP }; }, get tilt() { return tiltA; },
    get restartBtn() { return restartBtn; }, get yard() { return yst; },
    evaluate: () => J.evaluate(cloth, binder, flags),
    tap: (x, y) => { const X = x == null ? W / 2 : x, Y = y == null ? H / 2 : y; const p = { id: -1, x: X, y: Y, x0: X, y0: Y, t0: time, moved: 0, len: 0, turn: 0, revs: 0, mode: null, sx: 0, sy: 0, n: 0, samples: [[time, X, Y]] }; onDown(p); if (p.mode === 'none') return p.mode; onUp(p); return p.mode; },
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
    step: (sec) => { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { update(1 / 60); if (i % 6 === 5) render(); } render(); },
  };
})(window.F54);
