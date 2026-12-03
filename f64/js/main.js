// f64 カービングキャンドル — メインループ・入力・シーン切り替え
(function () {
  'use strict';
  const F = window.F64;
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d', { alpha: false });
  F.canvas = canvas;
  F.ctx = ctx;
  F.fade = 0;
  F.clock = 0;
  F.DPR = 1;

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
    scene.enter(arg);
  };

  function resize() {
    const W = Math.max(320, window.innerWidth);
    const H = Math.max(320, window.innerHeight);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (W * H * dpr * dpr > MAXPX) dpr = Math.sqrt(MAXPX / (W * H));
    F.DPR = dpr;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    F.layout(W, H);
    if (scene && scene.resize) scene.resize();
  }

  // ---- 計測 ----
  const stats = (F.stats = { frames: 0, work: [], firstCut: -1 });

  let last = performance.now();
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    dt *= SPEED;
    const t0 = performance.now();
    F.clock += dt;
    scene.update(dt);
    ctx.setTransform(F.DPR, 0, 0, F.DPR, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    scene.draw(ctx);
    if (F.fade > 0.001) {
      ctx.setTransform(F.DPR, 0, 0, F.DPR, 0, 0);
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
      const s = { scene: sceneName, clock: F.clock, fade: F.fade, dpr: F.DPR };
      if (sceneName === 'dip') {
        s.layers = F.DipScene.cd.layers.slice();
        s.phase = F.DipScene.phase;
      }
      if (sceneName === 'peel') {
        s.phase = F.PeelScene.phase;
        s.petals = F.PeelScene.cd.petals.map((p) => p.state);
        s.firstCut = F.PeelScene.firstCutAt;
      }
      return s;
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
