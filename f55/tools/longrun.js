// f55 墨流し — 長時間 (何周も遊ぶ) 確認: 物干しの入れ替わり・メモリ・エラー
// 使い方: node f55/tools/longrun.js [周回数]
'use strict';
const path = require('path');
const { chromium } = require('playwright');
const ROUNDS = +(process.argv[2] || 8);
const W = 1194, H = 834;
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--enable-precise-memory-info'] });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('file://' + path.resolve(__dirname, '..', 'index.html') + '?noauto');
  await sleep(1000);
  const R = Math.min(H * 0.4, W * 0.285), cx = W * 0.5 + R * 0.03, cy = H * 0.5;
  const P = (x, y) => [cx + x * R, cy + y * R];
  const st = () => page.evaluate(() => Object.assign(window.__f55.state(), { heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : -1 }));
  for (let r = 0; r < ROUNDS; r++) {
    for (let i = 0; i < 8; i++) { const a = i * 2.3 + r, d = 0.1 + (i % 3) * 0.2; const [x, y] = P(Math.cos(a) * d, Math.sin(a) * d); await page.mouse.click(x, y); await sleep(90); }
    const [x0, y0] = P(-0.7, -0.2 + r * 0.05); await page.mouse.move(x0, y0); await page.mouse.down();
    for (let k = 1; k <= 25; k++) { const [x, y] = P(-0.7 + 1.4 * k / 25, -0.2 + 0.3 * Math.sin(k / 4 + r)); await page.mouse.move(x, y); await sleep(16); }
    await page.mouse.up();
    await sleep(500);
    await page.mouse.click(40, cy + R * 0.12);
    const t0 = Date.now();
    while ((await st()).paper !== 'soak' && Date.now() - t0 < 8000) await sleep(100);
    await sleep(1500 + (r % 3) * 1200); // 少し待ってから持ち上げる
    await page.mouse.click(cx, cy);
    while ((await st()).scene !== 'wall' && Date.now() - t0 < 30000) await sleep(300);
    await sleep(1300);
    const s = await st();
    console.log('round', r + 1, 'scene', s.scene, 'hung', s.hung, 'heapMB', s.heap, 'secs', ((Date.now() - t0) / 1000).toFixed(1));
    if (r === ROUNDS - 1) await page.screenshot({ path: path.resolve(process.env.SHOT || 'longrun.png'), scale: 'css' });
    await page.mouse.click(W / 2, H / 2);
    await sleep(1800);
  }
  // 保存: 読み込み直しても干した紙と見つけた印が残っているか
  const before = await st();
  await page.reload(); await sleep(1500);
  const after = await st();
  console.log('reload hung', before.hung, '->', after.hung, 'seen', JSON.stringify(before.seen), '->', JSON.stringify(after.seen));
  console.log('errors', errors.length ? errors : 'none');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
