// f64 カービングキャンドル — メインループ・入力・シーン切り替え
(function () {
  'use strict';
  const F = window.F64;
  // 下層：静止した背景（必要なときだけ描き直す） / 上層：動くもの（毎フレーム）
  const bgCanvas = document.getElementById('bg');
  const bctx = bgCanvas.getContext('2d', { alpha: false });
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  F.canvas = canvas;
  F.ctx = ctx;
  F.bctx = bctx;
  F.bgDirty = true;
  F.fade = 0;
  F.clock = 0;
  F.DPR = 1; // 下層（背景・スプライト）の解像度
  F.TDPR = 1; // 上層（動くもの）の解像度。重いときだけ自動で下げる
  let topScale = 1; // 1 → 0.62 まで

  const params = new URLSearchParams(location.search);
  const SPEED = parseFloat(params.get('speed') || '1') || 1;
  const MAXPX = parseFloat(params.get('maxpx') || '0') || 3.6e6; // 描画ピクセル上限（iPad 向け）

  let scene = null;
  let sceneName = '';
  const scenes = { dip: F.DipScene, peel: F.PeelScene, finale: F.FinaleScene };

  F.go = function (name, arg) {
    sceneName = name;
    scene = scenes[name];
    if (name === 'dip') {
      F.fade = 0;
      F.dropBG('finale');
      F.clock = 0;
      stats.firstCut = -1;
    }
    if (name === 'peel') F.getBG('peel');
    if (name === 'finale') F.dropBG('peel');
    F.bgDirty = true;
    scene.enter(arg);
  };

  function resize() {
    const W = Math.max(320, window.innerWidth);
    const H = Math.max(320, window.innerHeight);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (W * H * dpr * dpr > MAXPX) dpr = Math.sqrt(MAXPX / (W * H));
    F.DPR = dpr;
    F.TDPR = Math.max(Math.min(1, dpr), dpr * topScale);
    for (const c of [bgCanvas, canvas]) {
      const d = c === canvas ? F.TDPR : dpr;
      c.width = Math.round(W * d);
      c.height = Math.round(H * d);
      c.style.width = W + 'px';
      c.style.height = H + 'px';
    }
    F.bgDirty = true;
    F.layout(W, H);
    if (scene && scene.resize) scene.resize();
  }

  // ---- 計測 ----
  const stats = (F.stats = { frames: 0, work: [], firstCut: -1, bgDraws: 0, downgrades: 0 });

  // 実際のフレーム間隔を見て、重ければ上層の解像度を段階的に下げる（iPad 向けの保険）
  let slowT = 0, okT = 0;
  function adapt(realDt) {
    if (document.hidden || realDt > 0.25) return;
    if (realDt > 0.024) {
      slowT += realDt;
      okT = 0;
    } else {
      okT += realDt;
      if (okT > 1) slowT = Math.max(0, slowT - 0.5);
    }
    if (slowT > 1.5 && topScale > 0.63) {
      slowT = 0;
      topScale = Math.max(0.62, topScale * 0.85);
      stats.downgrades++;
      F.TDPR = Math.max(Math.min(1, F.DPR), F.DPR * topScale);
      canvas.width = Math.round(F.L.W * F.TDPR);
      canvas.height = Math.round(F.L.H * F.TDPR);
    }
  }

  let last = performance.now();
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    adapt(dt);
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    dt *= SPEED;
    const t0 = performance.now();
    F.clock += dt;
    scene.update(dt);
    if (F.bgDirty) {
      F.bgDirty = false;
      bctx.setTransform(F.DPR, 0, 0, F.DPR, 0, 0);
      bctx.globalAlpha = 1;
      bctx.globalCompositeOperation = 'source-over';
      scene.drawBG(bctx);
      stats.bgDraws++;
    }
    ctx.setTransform(F.TDPR, 0, 0, F.TDPR, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, F.L.W, F.L.H);
    scene.draw(ctx);
    if (F.fade > 0.001) {
      ctx.setTransform(F.TDPR, 0, 0, F.TDPR, 0, 0);
      ctx.fillStyle = 'rgba(12,7,5,' + F.fade.toFixed(3) + ')';
      ctx.fillRect(0, 0, F.L.W, F.L.H);
    }
    const w = performance.now() - t0;
    stats.frames++;
    stats.work.push(w);
    if (stats.work.length > 600) stats.work.shift();
    if (stats.firstCut < 0 && F.PeelScene.firstCutAt >= 0 && sceneName === 'peel') stats.firstCut = F.PeelScene.firstCutAt;
    requestAnimationFrame(frame);
  }

  // ---- 入力（どこを触ってもよい） ----
  function pos(e) {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  let downId = null;
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    F.audio.init();
    if (downId !== null && downId !== e.pointerId) {
      // 2本目の指もタップとして扱う
      const p = pos(e);
      scene.onDown(p[0], p[1]);
      return;
    }
    downId = e.pointerId;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err) {}
    const p = pos(e);
    scene.onDown(p[0], p[1]);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== downId) return;
    const p = pos(e);
    scene.onMove(p[0], p[1]);
  });
  const up = (e) => {
    if (e.pointerId !== downId) return;
    downId = null;
    scene.onUp();
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
  document.addEventListener('visibilitychange', () => {
    if (!F.audio.ctx) return;
    if (document.hidden) F.audio.ctx.suspend();
    else F.audio.ctx.resume();
  });
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));

  // ---- 起動 ----
  F.buildSprites();
  resize();
  F.go('dip');
  requestAnimationFrame((t) => {
    last = t;
    frame(t);
  });

  // ---- 検証用フック（画面には何も出ない） ----
  window.__f64 = {
    scene: () => sceneName,
    state: () => {
      const s = { scene: sceneName, clock: F.clock, fade: F.fade, dpr: +F.DPR.toFixed(2), tdpr: +F.TDPR.toFixed(2) };
      if (sceneName === 'dip') {
        s.layers = F.DipScene.cd.layers.slice();
        s.phase = F.DipScene.phase;
      }
      if (sceneName === 'peel') {
        const P = F.PeelScene;
        s.phase = P.phase;
        s.petals = P.cd.petals.map((p) => p.state);
        s.detail = P.cd.petals.map((p) => ({ st: p.state, dl: p.dl, q: p.q, dr: +p.drT.toFixed(2), sp: p.spT, crk: +p.crk.toFixed(2), fx: p.fixed }));
        s.firstCut = P.firstCutAt;
        s.heat = +P.heat.toFixed(3);
        s.pieces = P.pieces.map((pc) => [Math.round(pc.x), Math.round(pc.y + pc.hopY)]);
        s.trimmed = P.cd.flat >= 0.5;
        s.lamp = [Math.round(P.lamp.hx), Math.round(P.lamp.hy)];
        s.fan = [Math.round(P.fan.hx), Math.round(P.fan.hy)];
        s.rot = P.rot;
        s.view = P.view();
        s.hint = P.hint ? { kind: P.hint.kind, x: Math.round(P.hint.x), y: Math.round(P.hint.y), tool: P.hint.tool || '' } : null;
      }
      if (sceneName === 'finale' && F.FinaleScene.info) s.finale = F.FinaleScene.info();
      s.found = F.disc.run.slice();
      return s;
    },
    log: () => F.disc.log.slice(),
    setHeat: (h) => {
      if (sceneName === 'peel') F.PeelScene.heat = h;
      if (sceneName === 'dip') F.DipScene.heat = h;
    },
    // 花びら k の画面上の位置（検証用）
    petalPt: (k, fj) => {
      const P = F.PeelScene;
      const p = P.cd.petals[k];
      if (p.state === 0) {
        const q = F.surfacePoint(P.cd, P.view(), p.phi, p.yb + p.L * 0.9);
        return [q.x, q.y, q.z];
      }
      const q = P.gridPt(p, fj || 0.5);
      return [q.x, q.y, q.z];
    },
    perf: () => {
      const a = stats.work.slice().sort((x, y) => x - y);
      const avg = a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
      return { n: a.length, avg: +avg.toFixed(2), p95: +(a[Math.floor(a.length * 0.95)] || 0).toFixed(2), max: +(a[a.length - 1] || 0).toFixed(2) };
    },
    resetPerf: () => {
      stats.work.length = 0;
    },
    stats,
  };
})();
