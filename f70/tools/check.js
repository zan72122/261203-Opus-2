/* f70 ヘッドレス確認スクリプト
   使い方: (リポジトリのルートで) python3 -m http.server 8765 &
           OUT=/tmp/shots node f70/tools/check.js [land11|port129|land129] [seed]
   各場面のスクリーンショットと、フレーム処理時間・事前描画時間を出力する。 */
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
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const t0 = Date.now();
  await page.goto(`${base}?seed=${seed}&pal=${pal}`);
  const wait = (ms) => page.waitForTimeout(ms);
  const info = () => page.evaluate(() => window.F70.debug.info());
  const shot = async (name) => {
    await page.screenshot({ path: path.join(out, `${preset}-${name}.png`), scale: shotScale });
    const i = await info();
    console.log(name.padEnd(14), JSON.stringify(i));
  };
  await page.waitForFunction(() => window.F70 && window.F70.debug && window.F70.debug.phase() === 'assemble', null, { timeout: 15000 });
  await wait(300);
  await shot('01-start');

  // かけらを合わせる
  let pieces = await page.evaluate(() => window.F70.debug.piecesScreen());
  const total = pieces.length;
  for (let i = 0; i < Math.min(2, total); i++) {
    await page.mouse.click(pieces[i].x, pieces[i].y);
    await wait(250);
  }
  await wait(200);
  await shot('02-mid');
  await wait(800);
  for (;;) {
    pieces = await page.evaluate(() => window.F70.debug.piecesScreen());
    if (!pieces.length) break;
    // 器の外の適当な場所をタップしても一番近いかけらが飛ぶ
    await page.mouse.click(pieces[0].x + 30, pieces[0].y - 20);
    await wait(380);
  }
  await page.waitForFunction(() => window.F70.debug.phase() === 'lacquer', null, { timeout: 10000 });
  await wait(700);
  await shot('03-lacquer');
  await page.waitForFunction(() => window.F70.debug.phase() === 'brush', null, { timeout: 10000 });
  await wait(900);
  await shot('04-brush');

  // 金粉を掃く（なぞる）
  const b = await page.evaluate(() => window.F70.debug.bowlScreen());
  await page.mouse.move(b.x - b.r * 0.8, b.y - b.r * 0.3);
  await page.mouse.down();
  const steps = 26;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    await page.mouse.move(b.x - b.r * 0.8 + t * b.r * 1.5, b.y - b.r * 0.3 + Math.sin(t * 6) * b.r * 0.25);
    await wait(16);
  }
  await shot('05-gilding');
  await page.mouse.up();
  await wait(500);
  await shot('06-gilded-part');
  // もう何回か掃く
  const sweeps = [[-0.6, 0.5, 0.7, 0.4], [0.1, -0.85, 0.2, 0.85], [-0.85, -0.1, 0.85, 0.1], [0.6, -0.6, -0.4, 0.7], [-0.5, -0.7, 0.6, -0.2]];
  for (const s of sweeps) {
    const ph = await page.evaluate(() => window.F70.debug.phase());
    if (ph !== 'brush') break;
    await page.mouse.move(b.x + s[0] * b.r, b.y + s[1] * b.r);
    await page.mouse.down();
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      await page.mouse.move(b.x + (s[0] + (s[2] - s[0]) * t) * b.r, b.y + (s[1] + (s[3] - s[1]) * t) * b.r);
      await wait(16);
    }
    await page.mouse.up();
    await wait(450);
  }
  await page.waitForFunction(() => window.F70.debug.phase() === 'flash', null, { timeout: 30000 });
  await wait(450);
  await shot('07-flash');
  await page.waitForFunction(() => window.F70.debug.phase() === 'after', null, { timeout: 10000 });
  await page.evaluate(() => window.F70.debug.resetPerf());
  await wait(2500);
  await shot('08-after');
  await wait(3200);
  await shot('09-after-late');
  const elapsed = (Date.now() - t0) / 1000;
  // 次の器へ
  const vp = PRESETS[preset].viewport;
  await page.mouse.click(vp.width - 70, vp.height - 70);
  await page.waitForFunction(() => window.F70.debug.phase() === 'assemble', null, { timeout: 15000 });
  await wait(400);
  await shot('10-replay');
  console.log('elapsed(s)', elapsed.toFixed(1));
  console.log('errors', errors.length ? errors : 'none');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
