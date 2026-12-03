// Headless check for f53 (Playwright + Chromium).
// usage: node f53/tools/check.js [width] [height] [dpr] [outdir]
// Plays through: start -> 10 taps -> split -> reveal, saves screenshots, prints frame-time stats and errors.
// ?perf=1 forces rasterisation every frame so the numbers include drawing cost (software rendering in headless).
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
(async () => {
  const [w = 1194, h = 834, dpr = 2, out = 'f53-shots'] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const url = 'file://' + path.join(__dirname, '..', 'index.html') + '?seed=42&perf=1';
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
  for (let i = 0; i < 9; i++) { await page.mouse.click(L.cx + (i % 3 - 1) * 60, L.contactY - L.R); await page.waitForTimeout(350); }
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(out, '2_cracks.png') });
  await page.mouse.click(L.cx, L.contactY - L.R);
  await page.waitForFunction(() => window.__geode.state === 'reveal', null, { timeout: 20000 });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(out, '3_reveal.png') });
  const S = await page.evaluate(() => window.__geode.stats);
  const byState = {};
  for (const [k, v] of Object.entries(S.byState)) byState[k] = { frames: v.n, avgMs: +(v.sum / v.n).toFixed(2), maxMs: +v.max.toFixed(1) };
  console.log(JSON.stringify({ size: w + 'x' + h + '@' + dpr, gen: S.gen, jobStepMaxMs: +S.stepMax.toFixed(1), byState }, null, 1));
  console.log('errors:', errs.length ? errs : 'none');
  await browser.close();
  process.exit(errs.length ? 1 : 0);
})();
