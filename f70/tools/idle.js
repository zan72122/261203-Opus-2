/* f70 無操作の確認: 何もしないで60秒以内に稲妻まで届くか、エラーがないか。
   使い方: OUT=/tmp/shots BASE=file:///…/f70/index.html node f70/tools/idle.js [seed] [ts] */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
(async () => {
  const seed = process.argv[2] || '12345';
  const ts = +(process.argv[3] || 1);
  const out = process.env.OUT || path.join(process.cwd(), 'shots');
  const base = process.env.BASE || 'http://localhost:8765/f70/';
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1194, height: 834 }, deviceScaleFactor: 1, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + e.stack));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(`${base}?seed=${seed}&ts=${ts}`);
  const seen = {};
  const t0 = Date.now();
  let shotN = 0;
  for (;;) {
    await page.waitForTimeout(250);
    const i = await page.evaluate(() => window.F70.debug && window.F70.debug.info()).catch(() => null);
    if (!i) continue;
    if (!seen[i.phase]) {
      seen[i.phase] = i.t;
      console.log('phase', i.phase.padEnd(9), 'game t', i.t, 'tool', i.tool, 'suggest', i.suggest);
      await page.screenshot({ path: path.join(out, `idle-${String(++shotN).padStart(2, '0')}-${i.phase}.png`) });
    }
    if (i.phase === 'work' && Math.floor(i.t) % 4 === 0 && !seen['w' + Math.floor(i.t)]) {
      seen['w' + Math.floor(i.t)] = 1;
      await page.screenshot({ path: path.join(out, `idle-w${Math.floor(i.t)}.png`) });
      console.log('  work t', i.t, 'tool', i.tool, 'suggest', i.suggest, JSON.stringify(await page.evaluate(() => window.F70.debug.stats())));
    }
    if (seen.after && i.t - seen.after > 6) break;
    if ((Date.now() - t0) / 1000 > 100 / ts + 20) { console.log('TIMEOUT'); break; }
  }
  await page.screenshot({ path: path.join(out, 'idle-end.png') });
  console.log('result', JSON.stringify(await page.evaluate(() => window.F70.debug.result())));
  console.log('log', JSON.stringify(await page.evaluate(() => window.F70.debug.log())));
  console.log('errors', errors.length ? errors.slice(0, 5) : 'none');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
