/*
 * f57 偏光アート — ヘッドレス確認スクリプト（開発用。ゲーム本体からは読み込まない）
 *
 *   node f57/tools/check.js [出力フォルダ]
 *
 * 1. iPad Pro 12.9 横 (1366×1024 @2x) で 開始 / 置いた直後 / 直交 / 平行 / 中間 のスクリーンショット
 * 2. CDP の本物のタッチイベントで「ドラッグで置く → 雑なスワイプで回す → タップ」を確認
 * 3. 何も触らずに放置して、転機（模様が弾ける）までの秒数を測る（60 秒以内であること）
 * 4. 動き続けているときの 1 フレームの JS 描画時間を測る
 * コンソールエラーがあれば最後に表示し、終了コード 1 を返す。
 */
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const out = path.resolve(process.argv[2] || 'f57-check');
fs.mkdirSync(out, { recursive: true });
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
const errors = [];

function watch(page, tag) {
  page.on('pageerror', (e) => errors.push(`[${tag}] ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${tag}] ${m.text()}`); });
}

async function states(browser) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1024 }, deviceScaleFactor: 2 });
  watch(page, 'states');
  await page.goto(url + '?fixq');
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(out, '1_start.png') });
  await page.evaluate(() => __f57.place());
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(out, '2_placed.png') });
  const shots = [['3_crossed', Math.PI / 4], ['4_parallel', -Math.PI / 4], ['5_between', Math.PI / 8]];
  for (const [name, rot] of shots) {
    await page.evaluate((r) => __f57.setRot(r), rot);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(out, name + '.png') });
  }
  await page.close();
}

async function touchFlow(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  watch(page, 'touch');
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  await page.goto(url);
  await page.waitForTimeout(800);
  const L = await page.evaluate(() => ({ homeX: __f57.L.homeX, cx: __f57.L.cx, cy: __f57.L.cy, R: __f57.L.R, hs: __f57.L.hs }));
  const gx = L.homeX, gy = 1366 - L.hs * 0.25;
  await touch('touchStart', gx, gy);
  for (let i = 1; i <= 8; i++) { await touch('touchMove', gx + (L.cx - gx) * i * 0.05, gy + (L.cy - gy) * i * 0.05); await page.waitForTimeout(16); }
  await touch('touchEnd');
  await page.waitForTimeout(1200);
  const placed = await page.evaluate(() => __f57.st.mode);
  await touch('touchStart', L.cx - L.R * 0.6, L.cy - L.R * 0.5);
  for (let i = 1; i <= 12; i++) { await touch('touchMove', L.cx - L.R * 0.6 + i * L.R * 0.1, L.cy - L.R * 0.5 + i * 3); await page.waitForTimeout(16); }
  await touch('touchEnd');
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => ({ mode: __f57.st.mode, rot: __f57.st.rot, burst: __f57.st.burstDone }));
  await page.screenshot({ path: path.join(out, '6_touch_portrait.png') });
  await ctx.close();
  return { afterDrag: placed, ...r };
}

async function idle(browser) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1024 } });
  watch(page, 'idle');
  await page.goto(url);
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    if (await page.evaluate(() => __f57.st.burstDone)) break;
    await page.waitForTimeout(250);
  }
  const sec = (Date.now() - t0) / 1000;
  const ok = await page.evaluate(() => __f57.st.burstDone);
  await page.close();
  return { burst: ok, seconds: +sec.toFixed(1) };
}

async function perf(browser) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1024 }, deviceScaleFactor: 2 });
  watch(page, 'perf');
  await page.goto(url + '?fixq');
  await page.waitForTimeout(500);
  await page.evaluate(() => __f57.place());
  await page.waitForTimeout(300);
  return page.evaluate(() => new Promise((res) => {
    const f = __f57.perf; f.frames = 0; f.drawMs = 0; f.worst = 0;
    const t0 = performance.now();
    (function step(t) {
      __f57.st.rot += 0.02; __f57.st.idle = 0;
      if (t - t0 < 3000) requestAnimationFrame(step);
      else res({ frames: f.frames, avgDrawMs: +(f.drawMs / f.frames).toFixed(2), worstDrawMs: +f.worst.toFixed(1), artSize: __f57.art().S, regions: __f57.art().nRegions });
    })(t0);
  }));
}

(async () => {
  const browser = await chromium.launch();
  await states(browser);
  const t = await touchFlow(browser);
  const p = await perf(browser);
  const i = await idle(browser);
  await browser.close();
  console.log('touch :', JSON.stringify(t));
  console.log('perf  :', JSON.stringify(p));
  console.log('idle  :', JSON.stringify(i), i.burst && i.seconds <= 60 ? 'OK (60 秒以内)' : 'NG');
  console.log('shots :', out);
  if (errors.length) { console.log('errors:', errors); process.exit(1); }
  console.log('errors: なし');
})();
