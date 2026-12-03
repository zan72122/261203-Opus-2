// f55 墨流し — ヘッドレス確認スクリプト
// 使い方: node f55/tools/check.js [出力フォルダ] [幅] [高さ] [dpr] [--auto] [--throttle=N]
// iPad Pro 11" (2020) の横向き 1194x834 / DPR 2 が既定。
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const flags = process.argv.slice(2).filter(a => a.startsWith('--'));
const OUT = path.resolve(args[0] || 'f55-shots');
const W = +(args[1] || 1194), H = +(args[2] || 834), DPR = +(args[3] || 2);
const AUTO = flags.includes('--auto');
const thr = flags.find(f => f.startsWith('--throttle='));
const THROTTLE = thr ? +thr.split('=')[1] : 1;
fs.mkdirSync(OUT, { recursive: true });

const url = 'file://' + path.resolve(__dirname, '..', 'index.html') + (flags.includes('--noauto') ? '?noauto' : '');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  if (THROTTLE > 1) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  }
  await page.goto(url);
  await sleep(1200);
  const st = () => page.evaluate(() => window.__f55.state());
  const perf = () => page.evaluate(() => {
    const h = window.__f55.stats.hist.slice();
    h.sort((a, b) => a - b);
    const q = p => h.length ? h[Math.min(h.length - 1, Math.floor(h.length * p))] : 0;
    return { n: h.length, avg: h.reduce((a, b) => a + b, 0) / Math.max(1, h.length), p50: q(0.5), p95: q(0.95), max: h[h.length - 1] || 0, fps: window.__f55.stats.fps };
  });
  const resetPerf = () => page.evaluate(() => window.__f55.resetStats());
  const shot = async name => { await page.screenshot({ path: path.join(OUT, name + '.png'), scale: 'css' }); };
  const geo = await page.evaluate(() => ({ W: innerWidth, H: innerHeight }));
  const land = geo.W >= geo.H;
  const R = land ? Math.min(H * 0.4, W * 0.285) : Math.min(W * 0.4, H * 0.285);
  const cx = land ? W * 0.5 + R * 0.03 : W * 0.5, cy = land ? H * 0.5 : H * 0.44;
  const P = (nx, ny) => [cx + nx * R, cy + ny * R];
  const report = { size: [W, H, DPR], throttle: THROTTLE, steps: [] };
  const log = async (label, extra) => { const s = await st(); report.steps.push({ label, ...s, ...(extra || {}) }); console.log(label, JSON.stringify(s), extra ? JSON.stringify(extra) : ''); };

  await shot('01_start');
  await log('start');
  for (const i of [0, 1]) {
    const d = await page.evaluate(i => window.__f55.sheetURL(i), i);
    if (d) fs.writeFileSync(path.join(OUT, `sample${i}.png`), Buffer.from(d.split(',')[1], 'base64'));
  }

  if (AUTO) {
    // 1回だけ触れて放置 → 60秒以内に紙が来て写し取りまで進むか
    const [x, y] = P(0.1, 0.05);
    await page.mouse.click(x, y);
    const t0 = Date.now();
    let paperAt = null, liftAt = null;
    while (Date.now() - t0 < 70000) {
      const s = await st();
      if (!paperAt && s.paper) paperAt = (Date.now() - t0) / 1000;
      if (!liftAt && (s.paper === 'peel' || s.paper === 'rise' || s.paper === 'flip')) liftAt = (Date.now() - t0) / 1000;
      if (s.scene === 'wall') break;
      await sleep(250);
    }
    await log('auto', { paperAt, liftAt, endAt: (Date.now() - t0) / 1000 });
    await shot('auto_end');
  } else {
    // 1) ぽとぽと垂らす
    await resetPerf();
    const taps = [[0, 0], [0, 0], [0, 0], [0.02, 0.01], [-0.45, -0.3], [-0.45, -0.3], [0.5, 0.35], [0.5, 0.35], [0.45, -0.4], [-0.4, 0.45], [0, 0]];
    for (const [a, b] of taps) { const [x, y] = P(a, b); await page.mouse.click(x, y); await sleep(260); }
    await sleep(700);
    await shot('02_drops');
    await log('drops', { perf: await perf() });
    // 2) 長押しで大きく広がる
    { const [x, y] = P(-0.1, 0.5); await page.mouse.move(x, y); await page.mouse.down(); await sleep(1300); await page.mouse.up(); }
    await sleep(600);
    await shot('03_hold');
    // 3) 指でなぞる
    await resetPerf();
    const stroke = async (pts, steps) => {
      const [x0, y0] = P(...pts[0]);
      await page.mouse.move(x0, y0); await page.mouse.down();
      for (let i = 1; i < pts.length; i++) {
        const [xa, ya] = P(...pts[i - 1]), [xb, yb] = P(...pts[i]);
        for (let k = 1; k <= steps; k++) { await page.mouse.move(xa + (xb - xa) * k / steps, ya + (yb - ya) * k / steps); await sleep(16); }
      }
      await page.mouse.up();
    };
    await stroke([[-0.8, -0.2], [0.8, -0.1]], 40);
    await stroke([[0.8, 0.2], [-0.8, 0.25]], 40);
    await shot('04_stroke_mid');
    await stroke([[-0.3, -0.8], [-0.2, 0], [-0.3, 0.8]], 25);
    await stroke([[0.3, 0.8], [0.25, 0], [0.35, -0.8]], 25);
    await stroke([[-0.6, 0.6], [-0.2, 0.2], [0.2, 0.4], [0.6, 0.0], [0.3, -0.5]], 15);
    await sleep(800);
    await shot('05_strokes');
    await log('strokes', { perf: await perf() });
    // 4) さらに多めに (負荷確認)
    await resetPerf();
    for (let i = 0; i < 12; i++) { const a = i * 2.4, r = 0.2 + (i % 4) * 0.15; const [x, y] = P(Math.cos(a) * r, Math.sin(a) * r); await page.mouse.click(x, y); await sleep(120); }
    for (let i = 0; i < 6; i++) await stroke([[-0.85, -0.6 + i * 0.24], [0.85, -0.5 + i * 0.24]], 30);
    for (let i = 0; i < 4; i++) await stroke([[Math.cos(i) * 0.7, Math.sin(i) * 0.7], [0, 0], [-Math.cos(i) * 0.7, -Math.sin(i) * 0.7]], 20);
    await sleep(800);
    await shot('06_heavy');
    await log('heavy', { perf: await perf() });
    // 5) 紙をのせて持ち上げる
    await resetPerf();
    // 紙の束をタップ (見えている所)
    const gs = (await page.evaluate(() => window.__f55.geo())).stack;
    const sx = land ? Math.max(60, gs.x + R * 0.5) : gs.x, sy = land ? gs.y : Math.max(60, gs.y + R * 0.3);
    await page.mouse.click(sx, sy);
    await sleep(500); await shot('07_paper_fly');
    await sleep(1100); await shot('08_paper_lay');
    await sleep(1200); await shot('09_paper_soak');
    await log('soak');
    await page.mouse.click(cx, cy); // 持ち上げる
    await sleep(1600); await shot('10_paper_peel');
    await sleep(1000); await shot('11_paper_rise');
    await sleep(1300); await shot('12_paper_show');
    await log('show');
    await sleep(1600); await shot('13_carry');
    await sleep(1800); await shot('14_wall');
    await log('wall', { perf: await perf() });
    await sleep(5000); await shot('15_wall_dry');
    { const n = (await st()).hung; const d = await page.evaluate(i => window.__f55.sheetURL(i), n - 1); if (d) fs.writeFileSync(path.join(OUT, 'made.png'), Buffer.from(d.split(',')[1], 'base64')); }
    // 6) たらいに戻る
    await page.mouse.click(W / 2, H / 2);
    await sleep(2000); await shot('16_back');
    await log('back');
    // 7) 放置 (デモの滴)
    await sleep(7000); await shot('17_idle');
    await log('idle', { perf: await perf() });
  }
  report.errors = errors;
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log('errors:', errors.length ? errors : 'none');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
