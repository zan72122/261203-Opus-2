/* f70 ヘッドレス確認スクリプト（画面ごとのスクリーンショットと処理時間）
   使い方: OUT=/tmp/shots BASE=file:///…/f70/index.html node f70/tools/check.js [land11|port11|land129|port129] [seed] [pal]
   流れ: かけらを合わせる → 漆でなぞる → 少し待つ → 金粉 → 布で磨く → 稲妻 → 棚 → もう一回
   CPU=4 を付けると CPU を 4 倍遅くして測る（iPad の余裕の目安）。 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const PRESETS = {
  land11: { viewport: { width: 1194, height: 834 }, deviceScaleFactor: 2 }, // iPad Pro 11" (2020) 横
  port11: { viewport: { width: 834, height: 1194 }, deviceScaleFactor: 2 },
  land129: { viewport: { width: 1366, height: 1024 }, deviceScaleFactor: 2 }, // iPad Pro 12.9" (2020) 横
  port129: { viewport: { width: 1024, height: 1366 }, deviceScaleFactor: 2 },
};

(async () => {
  const preset = process.argv[2] || 'land11';
  const seed = process.argv[3] || '12345';
  const pal = process.argv[4] || '0';
  const out = process.env.OUT || path.join(process.cwd(), 'shots');
  const base = process.env.BASE || 'http://localhost:8765/f70/';
  const shotScale = process.env.SCALE ? 'device' : 'css';
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext(Object.assign({ hasTouch: true }, PRESETS[preset]));
  const page = await ctx.newPage();
  if (process.env.CPU) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.CPU });
  }
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const t0 = Date.now();
  await page.goto(`${base}?seed=${seed}&pal=${pal}`);
  const wait = (ms) => page.waitForTimeout(ms);
  const dbg = (fn, arg) => page.evaluate(([f, a]) => window.F70.debug[f](a), [fn, arg]);
  const shot = async (name) => {
    await page.screenshot({ path: path.join(out, `${preset}-${name}.png`), scale: shotScale });
    const i = await dbg('info');
    console.log(name.padEnd(14), JSON.stringify(i));
    await dbg('resetPerf');
  };
  async function drag(pts, ms) {
    await page.mouse.move(pts[0].x, pts[0].y);
    await page.mouse.down();
    for (const p of pts.slice(1)) { await page.mouse.move(p.x, p.y); await wait(ms); }
    await page.mouse.up();
  }
  async function traceAll(ms) {
    const paths = await dbg('crackPaths', 4);
    for (const p of paths) if (p.length > 1) await drag(p, ms);
  }
  async function tool(id) { const s = await dbg('slot', id); await page.mouse.click(s.x, s.y); await wait(150); }

  await page.waitForFunction(() => window.F70 && window.F70.debug && window.F70.debug.phase() === 'assemble', null, { timeout: 15000 });
  await wait(300);
  await shot('01-start');

  // かけらを合わせる（器の外の適当な場所をタップしても一番近いかけらが飛ぶ）
  for (let i = 0; i < 30; i++) {
    const ps = await dbg('piecesScreen');
    if (!ps.length) break;
    await page.mouse.click(ps[0].x + 30, ps[0].y - 20);
    await wait(i === 1 ? 450 : 750);
    if (i === 1) await shot('02-mid');
  }
  await page.waitForFunction(() => window.F70.debug.phase() === 'work', null, { timeout: 40000 });
  await wait(900);
  await shot('03-work');

  // 漆でなぞる
  await traceAll(18);
  await shot('04-lacquer');
  await wait(3600);
  await shot('05-dry');
  // 金粉
  await tool('gold');
  await traceAll(24);
  await shot('06-gold');
  await traceAll(24);
  await wait(1900);
  // 布で磨く
  await tool('cloth');
  // 磨いている途中で稲妻になったら、そこで手を止めて撮る
  for (const p of await dbg('crackPaths', 4)) {
    if (p.length > 1) await drag(p, 22);
    if ((await dbg('phase')) !== 'work') break;
  }
  console.log('stats', JSON.stringify(await dbg('stats')));
  await page.waitForFunction(() => /flash|after/.test(window.F70.debug.phase()), null, { timeout: 30000 });
  await wait(250);
  await shot('07-flash');
  await page.waitForFunction(() => window.F70.debug.phase() === 'after', null, { timeout: 15000 });
  await wait(2500);
  await shot('08-after');
  await wait(3200);
  await shot('09-after-late');
  const elapsed = (Date.now() - t0) / 1000;
  console.log('result', JSON.stringify(await dbg('result')));
  // 次の器へ
  const vp = PRESETS[preset].viewport;
  // もう一回ボタンは少し経ってから効く
  for (let i = 0; i < 40 && (await dbg('phase')) === 'after'; i++) {
    await page.mouse.click(vp.width - 70, vp.height - 70);
    await wait(500);
  }
  await page.waitForFunction(() => window.F70.debug.phase() === 'assemble', null, { timeout: 15000 });
  await wait(400);
  await shot('10-replay');
  console.log('elapsed(s)', elapsed.toFixed(1));
  console.log('errors', errors.length ? errors : 'none');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
