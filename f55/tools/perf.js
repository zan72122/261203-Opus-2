// f55 墨流し — 負荷確認 (重い状態を作ってから指でなぞり続ける)
// 使い方: node f55/tools/perf.js [幅] [高さ] [dpr] [--throttle=N]
'use strict';
const path = require('path');
const { chromium } = require('playwright');
const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const thr = process.argv.find(f => f.startsWith('--throttle='));
const W = +(args[0] || 1194), H = +(args[1] || 834), DPR = +(args[2] || 2), THROTTLE = thr ? +thr.split('=')[1] : 1;
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('file://' + path.resolve(__dirname, '..', 'index.html') + '?noauto');
  await sleep(1000);
  if (THROTTLE > 1) { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE }); }
  const land = W >= H, R = land ? Math.min(H * 0.4, W * 0.285) : Math.min(W * 0.4, H * 0.285);
  const cx = land ? W * 0.5 + R * 0.03 : W * 0.5, cy = land ? H * 0.5 : H * 0.44;
  const P = (nx, ny) => [cx + nx * R, cy + ny * R];
  const stroke = async (pts, steps, wait = 16) => {
    const [x0, y0] = P(...pts[0]); await page.mouse.move(x0, y0); await page.mouse.down();
    for (let i = 1; i < pts.length; i++) {
      const [xa, ya] = P(...pts[i - 1]), [xb, yb] = P(...pts[i]);
      for (let k = 1; k <= steps; k++) { await page.mouse.move(xa + (xb - xa) * k / steps, ya + (yb - ya) * k / steps); await sleep(wait); }
    }
    await page.mouse.up();
  };
  const measure = async (label, fn) => {
    await page.evaluate(() => window.__f55.resetStats());
    const t0 = Date.now();
    await fn();
    const secs = (Date.now() - t0) / 1000;
    const r = await page.evaluate(() => {
      const f = window.__f55, h = f.stats.hist.slice().sort((a, b) => a - b), q = p => h[Math.min(h.length - 1, Math.floor(h.length * p))] || 0;
      const n = Math.max(1, h.length), pr = f.prof;
      return { frames: h.length, p50: q(0.5), p95: q(0.95), max: h[h.length - 1] || 0,
        perFrame: { upd: pr.upd / n, draw: pr.draw / n, ink: pr.ink / Math.max(1, pr.inkN), refine: pr.refine / n }, move: pr.move, inkN: pr.inkN, st: f.state() };
    });
    r.fps = r.frames / secs;
    console.log(label, JSON.stringify(r));
  };
  await measure('taps', async () => {
    for (let i = 0; i < 30; i++) { const a = i * 2.4, r = 0.1 + (i % 5) * 0.15; const [x, y] = P(Math.cos(a) * r, Math.sin(a) * r); await page.mouse.click(x, y); await sleep(70); }
    await sleep(800);
  });
  await measure('strokes', async () => {
    for (let i = 0; i < 6; i++) await stroke([[-0.85, -0.6 + i * 0.24], [0.85, -0.5 + i * 0.24]], 30);
    for (let i = 0; i < 4; i++) await stroke([[Math.cos(i) * 0.7, Math.sin(i) * 0.7], [0, 0], [-Math.cos(i) * 0.7, -Math.sin(i) * 0.7]], 20);
  });
  await measure('more-taps', async () => {
    for (let i = 0; i < 20; i++) { const a = i * 1.7, r = 0.1 + (i % 4) * 0.2; const [x, y] = P(Math.cos(a) * r, Math.sin(a) * r); await page.mouse.click(x, y); await sleep(70); }
    await sleep(800);
  });
  await measure('long-stroke', async () => {
    const pts = []; for (let a = 0; a < 12; a += 0.3) pts.push([Math.cos(a) * (0.2 + a * 0.05), Math.sin(a) * (0.2 + a * 0.05)]);
    await stroke(pts, 4);
  });
  await measure('idle', async () => { await sleep(3000); });
  // 紙の一連の流れ (フェーズごと)
  await page.evaluate(() => window.__f55.resetStats());
  { const sx = land ? cx - R * 1.2 - 40 : W * 0.36, sy = land ? cy + R * 0.12 : cy - R * 1.2 - 40; await page.mouse.click(Math.max(10, sx), Math.max(10, sy)); }
  await sleep(16000);
  const by = await page.evaluate(() => window.__f55.stats.by);
  for (const [k, v] of Object.entries(by)) console.log('phase', k.padEnd(14), 'frames', String(v.n).padStart(4), 'avg', (v.sum / v.n).toFixed(2).padStart(6), 'max', v.max.toFixed(1));
  await page.screenshot({ path: path.resolve(process.env.SHOT || 'perf.png'), scale: 'css' });
  console.log('errors', errors.length ? errors : 'none');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
