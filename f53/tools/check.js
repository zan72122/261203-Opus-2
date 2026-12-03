// Headless check for f53 (Playwright + Chromium).
// usage: node f53/tools/check.js [width] [height] [dpr] [outdir]   (PERF=0 to time JS only)
// Plays through: start -> held mallet blows (good power) -> split -> reveal, then a second stone that is
// rolled and hit too hard (shatter state, the heaviest drawing), saves screenshots, prints frame-time stats and errors.
// ?perf=1 forces rasterisation every frame so the numbers include drawing cost (software rendering in headless).
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
(async () => {
  const [w = 1194, h = 834, dpr = 2, out = 'f53-shots'] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const url = 'file://' + path.join(__dirname, '..', 'index.html') + '?seed=42' + (process.env.PERF === '0' ? '' : '&perf=1');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr, hasTouch: true });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => {
    // the perf hook itself reads back the main canvas every frame; that warning is expected in this mode only
    if (/willReadFrequently/.test(m.text())) return;
    if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text());
  });
  await page.goto(url);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(out, '1_start.png') });
  const L = await page.evaluate(() => window.__geode.layout);
  // a "good" blow is a press held ~0.8 s (quick taps are now the gentle, never-splitting tap)
  const hold = async (x, y, ms) => { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(ms); await page.mouse.up(); await page.waitForTimeout(500); };
  for (let i = 0; i < 3; i++) await hold(L.cx + (i - 1) * 30, L.contactY - L.R * (1.1 + 0.15 * i), 800);
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(out, '2_cracks.png') });
  for (let i = 0; i < 6 && (await page.evaluate(() => window.__geode.state)) === 'tap'; i++) await hold(L.cx, L.contactY - L.R, 800);
  await page.waitForFunction(() => window.__geode.state === 'reveal', null, { timeout: 20000 });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(out, '3_reveal.png') });
  // next stone: roll it, then a full-swing blow -> shatter
  await page.waitForFunction(() => window.__geode.btn, null, { timeout: 30000 });
  const B = await page.evaluate(() => window.__geode.btn);
  await page.mouse.click(B.x, B.y);
  await page.waitForFunction(() => window.__geode.state === 'tap' && window.__geode.jobs.length === 0, null, { timeout: 20000 });
  await page.waitForTimeout(600);
  for (let i = 0; i < 3; i++) {
    await page.mouse.move(L.cx - L.R * 0.5, L.contactY - L.R); await page.mouse.down();
    for (let j = 1; j <= 8; j++) { await page.mouse.move(L.cx - L.R * 0.5 + L.R * 1.1 * j / 8, L.contactY - L.R); await page.waitForTimeout(16); }
    await page.mouse.up(); await page.waitForTimeout(300);
  }
  await page.screenshot({ path: path.join(out, '4_rolling.png') });
  await page.waitForTimeout(1500);
  await hold(L.cx, L.contactY - L.R, 2200);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(out, '5_shatter.png') });
  const S = await page.evaluate(() => window.__geode.stats);
  const byState = {};
  for (const [k, v] of Object.entries(S.byState)) byState[k] = { frames: v.n, avgMs: +(v.sum / v.n).toFixed(2), maxMs: +v.max.toFixed(1) };
  console.log(JSON.stringify({ size: w + 'x' + h + '@' + dpr, gen: S.gen, jobStepMaxMs: +S.stepMax.toFixed(1), byState }, null, 1));
  console.log('errors:', errs.length ? errs : 'none');
  await browser.close();
  process.exit(errs.length ? 1 : 0);
})();
