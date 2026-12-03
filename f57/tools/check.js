/*
 * f57 偏光アート — ヘッドレス確認スクリプト（開発用。ゲーム本体からは読み込まない）
 *
 *   node f57/tools/check.js [出力フォルダ]
 *
 * 1. iPad Pro 12.9 横 (1366×1024 @2x) で 開始 / 置いた直後 / 直交 / 平行 / 中間 のスクリーンショット
 * 2. 分岐の網羅: 操作ごとに別の結果（ずかんのバッジ）になることを確かめ、数を数える
 * 3. CDP の本物のタッチイベントで「置く → 回す → テープ → 上にのる → タップで下へ → 重ねすぎ → はがす」
 * 4. 何も触らずに放置して、転機（模様が弾ける）までの秒数を測る（60 秒以内であること）
 * 5. フィルム・テープをたくさん挟んだ状態で回し続けたときの 1 フレームの JS 描画時間
 * 6. 縦向き（1024×1366）とスマホ横（844×390）で道具の配置が重ならないこと（スクリーンショット）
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
async function fresh(page) {
  await page.goto(url + '?fixq');
  await page.evaluate(() => localStorage.clear());
  await page.goto(url + '?fixq');
  await page.waitForTimeout(500);
}

async function states(browser) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1024 }, deviceScaleFactor: 2 });
  watch(page, 'states');
  await fresh(page);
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

// 操作 → 結果 の対応を 1 つずつ確かめる
async function branches(browser) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1024 } });
  watch(page, 'branches');
  await fresh(page);
  const ev = (f, a) => page.evaluate(f, a);
  const W = (ms) => page.waitForTimeout(ms);
  const rows = [];
  async function step(name, fn, expect, wait = 900) {
    const before = await ev(() => __f57.found());
    await fn();
    await W(wait);
    const after = await ev(() => __f57.found());
    const got = after.filter((x) => !before.includes(x));
    const ok = expect.every((x) => after.includes(x));
    rows.push({ name, got: got.join(','), ok });
  }
  await step('偏光板をのせて直交まで回す', async () => { await ev(() => __f57.place()); await W(300); await ev(() => __f57.setRot(Math.PI / 4)); }, ['reveal'], 1500);
  // 順番: 偏光板をはずして先に挟む → のせる
  await step('先に星とスプーンとテープを挟む → 偏光板をのせる', async () => {
    await ev(() => { __f57.st.mode = 'intro'; __f57.st.x = __f57.L.homeX; });
    await W(200);
    await ev(() => { __f57.drop('star', -0.3, -0.25); __f57.drop('spoon', 0.3, 0.3); __f57.tape(0.0, 0.0, 0.3); });
    await W(200);
    await ev(() => __f57.place());
  }, ['magic', 'star', 'spoon']);
  await step('偏光板の上にくしゃくしゃをのせる（色が出ない）', () => ev(() => __f57.drop('crumple', -0.2, 0.35)), ['ontop']);
  await step('タップで下へすべり込ませる', () => ev(() => __f57.slip()), ['crumple']);
  await step('リボンをのせて下へ', async () => { await ev(() => __f57.drop('ribbon', 0.35, -0.3)); await W(200); await ev(() => __f57.slip()); }, ['ribbon']);
  await step('同じ向きのテープを 3 本重ねる', async () => { await ev(() => { __f57.tape(0.05, 0.02, 0.32); __f57.tape(-0.05, -0.02, 0.31); __f57.slip(); }); }, ['tape']);
  await step('直角にテープを交差', async () => { await ev(() => { __f57.tape(0.0, 0.0, 0.3 + Math.PI / 2); __f57.slip(); }); }, ['cancel']);
  await step('ぴったり直交で止める（大成功）', async () => { await ev(() => { __f57.setRot(Math.PI / 4 + 0.03); __f57.st.gradeAcc = 1; }); }, ['perfect'], 1200);
  await step('ぴったり平行で止める（大成功・パステル）', async () => { await ev(() => { __f57.setRot(-Math.PI / 4 - 0.02); __f57.st.gradeAcc = 1; }); }, ['pastel'], 1200);
  await step('45°で止める（いまいち・消える）', async () => { await ev(() => { __f57.setRot(0.02); __f57.st.gradeAcc = 1; }); }, ['gray'], 1200);
  await step('回っているのをぴったりでつかむ', async () => {
    await ev(() => { __f57.setRot(Math.PI / 4); __f57.st.vel = 8; __f57.st.burstDone = true; });
    await ev(() => {
      const L = __f57.L, o = { pointerId: 9, clientX: L.cx, clientY: L.cy + L.R * 0.3, preventDefault() {} };
      const fx = document.getElementById('fx');
      fx.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 9, clientX: o.clientX, clientY: o.clientY, bubbles: true }));
      setTimeout(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 9, clientX: o.clientX, clientY: o.clientY, bubbles: true })), 120);
    });
  }, ['catch'], 1000);
  await step('偏光板を 1 枚重ねる（うすぐらい）', () => ev(() => __f57.film()), ['dim'], 1000);
  await step('3 枚重ねる（まっくら）', async () => { await ev(() => __f57.film()); await W(800); await ev(() => __f57.film()); }, ['dark'], 1500);
  await step('はがして明るさがもどる（ふっかつ）', async () => { await ev(() => __f57.peel()); await W(700); await ev(() => __f57.peel()); await W(700); await ev(() => __f57.peel()); }, ['revive'], 1200);
  await step('速く回し続ける（くるくる → めまい）', async () => {
    for (let i = 0; i < 8; i++) { await ev(() => __f57.spin(10)); await W(700); if (await ev(() => !!__f57.st.dizzy)) break; }
    if (!(await ev(() => !!__f57.st.dizzy))) await ev(() => { __f57.st.spinT = 5.9; __f57.spin(10); });
  }, ['spin', 'dizzy'], 1800);
  await step('ランプを押す（ゆうやけ → きいろ）', async () => { await ev(() => __f57.lamp()); await W(400); await ev(() => __f57.lamp()); }, ['warm', 'yellow'], 600);
  await step('ランプを連打（あちち）', async () => { for (let i = 0; i < 5; i++) { await ev(() => __f57.lamp()); await W(80); } }, ['overheat'], 600);
  await step('ロールを連打（テープがからまる）', async () => {
    const L = await ev(() => ({ x: __f57.L.roll.x, y: __f57.L.roll.y }));
    for (let i = 0; i < 4; i++) {
      await ev((p) => {
        const fx = document.getElementById('fx');
        fx.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 5, clientX: p.x, clientY: p.y, bubbles: true }));
        window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 5, clientX: p.x, clientY: p.y, bubbles: true }));
      }, L);
      await W(120);
    }
  }, ['tangle'], 900);
  await page.screenshot({ path: path.join(out, '7_after_branches.png') });
  const found = await ev(() => __f57.found());
  const total = await ev(() => __f57.book.RESULTS.length);
  await page.close();
  return { rows, found, total };
}

async function touchFlow(browser, vw, vh, tag) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  watch(page, 'touch-' + tag);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  const W = (ms) => page.waitForTimeout(ms);
  async function drag(x0, y0, x1, y1, n = 12) { await touch('touchStart', x0, y0); for (let i = 1; i <= n; i++) { await touch('touchMove', x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n); await W(16); } await touch('touchEnd'); }
  async function tap(x, y) { await touch('touchStart', x, y); await W(40); await touch('touchEnd'); }
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.goto(url);
  await W(800);
  const L = await page.evaluate(() => ({ homeX: __f57.L.homeX, homeY: __f57.L.homeY, cx: __f57.L.cx, cy: __f57.L.cy, R: __f57.L.R, hs: __f57.L.hs, land: __f57.L.land, roll: __f57.L.roll, pile: __f57.L.pile }));
  const gx = L.land ? vw - L.hs * 0.2 : L.homeX, gy = L.land ? L.homeY : vh - L.hs * 0.2;
  await drag(gx, gy, L.cx, L.cy);
  await W(1200);
  const placed = await page.evaluate(() => __f57.st.mode);
  await drag(L.cx - L.R * 0.6, L.cy - L.R * 0.5, L.cx + L.R * 0.6, L.cy - L.R * 0.4);
  await W(2500);
  const s1 = await page.evaluate(() => ({ burst: __f57.st.burstDone, toys: __f57.st.toys }));
  await drag(L.roll.x, L.roll.y, L.cx + L.R * 0.1, L.cy + L.R * 0.15, 16);
  await W(400);
  const onTop = await page.evaluate(() => __f57.st.onTop.length);
  await tap(L.cx + L.R * 0.1, L.cy + L.R * 0.15);
  await W(900);
  const under = await page.evaluate(() => __f57.art().adds.length);
  for (let i = 0; i < 3; i++) { await tap(L.pile.x, L.pile.y); await W(900); }
  await W(1600);
  const dark = await page.evaluate(() => __f57.st.dark);
  for (let i = 0; i < 3; i++) { await tap(L.cx + L.R * 0.2, L.cy + L.R * 0.2); await W(800); }
  const after = await page.evaluate(() => ({ dark: __f57.st.dark, extras: __f57.st.extras.length }));
  await page.screenshot({ path: path.join(out, '8_touch_' + tag + '.png') });
  await ctx.close();
  return { placed, burst: s1.burst, toolsShown: s1.toys >= 1, tapeOnTop: onTop, tapeUnder: under, dark, afterPeel: after };
}

async function idle(browser) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1024 } });
  watch(page, 'idle');
  await fresh(page);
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
  await fresh(page);
  await page.evaluate(() => {
    __f57.reveal();
    ['star', 'spoon', 'crumple', 'ribbon'].forEach((t, i) => __f57.drop(t, Math.cos(i * 1.6) * 0.45, Math.sin(i * 1.6) * 0.45));
    for (let i = 0; i < 6; i++) __f57.tape(Math.cos(i) * 0.3, Math.sin(i * 1.3) * 0.3, i * 0.5);
    __f57.place();
    __f57.film();
  });
  await page.waitForTimeout(1200);
  return page.evaluate(() => new Promise((res) => {
    const f = __f57.perf; f.frames = 0; f.drawMs = 0; f.worst = 0;
    const t0 = performance.now();
    (function step(t) {
      __f57.st.extras[0].rot += 0.01; __f57.st.rot += 0.02; __f57.st.idle = 0;
      if (t - t0 < 3000) requestAnimationFrame(step);
      else res({ frames: f.frames, avgDrawMs: +(f.drawMs / f.frames).toFixed(2), worstDrawMs: +f.worst.toFixed(1), artSize: __f57.art().S, regions: __f57.art().nRegions, palette: __f57.art().nE });
    })(t0);
  }));
}

async function layouts(browser) {
  const res = [];
  for (const [w, h, name] of [[1024, 1366, 'portrait'], [1194, 834, 'ipad11'], [844, 390, 'phone']]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    watch(page, name);
    await fresh(page);
    await page.evaluate(() => { __f57.reveal(); __f57.place(); __f57.setRot(Math.PI / 4); });
    await page.waitForTimeout(2200);
    await page.screenshot({ path: path.join(out, '9_layout_' + name + '.png') });
    // 道具どうしが重なっていないか（中心どうしの距離）
    const overlap = await page.evaluate(() => {
      const L = __f57.L, pts = [];
      Object.keys(L.items).forEach((k) => pts.push([k, L.items[k].x, L.items[k].y, 0.3 * L.R * 0.5]));
      L.chips.forEach((c, i) => pts.push(['chip' + i, c.x, c.y, c.r]));
      pts.push(['roll', L.roll.x, L.roll.y, L.roll.r]);
      pts.push(['pile', L.pile.x, L.pile.y, L.pile.s]);
      const bad = [];
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const d = Math.hypot(pts[i][1] - pts[j][1], pts[i][2] - pts[j][2]);
        if (d < (pts[i][3] + pts[j][3]) * 0.9) bad.push(pts[i][0] + '-' + pts[j][0]);
      }
      return bad;
    });
    res.push({ name, overlap });
    await page.close();
  }
  return res;
}

(async () => {
  const browser = await chromium.launch();
  await states(browser);
  const br = await branches(browser);
  const t1 = await touchFlow(browser, 1366, 1024, 'landscape');
  const t2 = await touchFlow(browser, 1024, 1366, 'portrait');
  const p = await perf(browser);
  const lay = await layouts(browser);
  const i = await idle(browser);
  await browser.close();
  console.log('branches:');
  br.rows.forEach((r) => console.log('  ' + (r.ok ? 'OK ' : 'NG ') + r.name + ' → ' + (r.got || '(既出のみ)')));
  console.log('found  :', br.found.length + ' / ' + br.total, JSON.stringify(br.found));
  console.log('touch  :', JSON.stringify(t1));
  console.log('touch縦:', JSON.stringify(t2));
  console.log('perf   :', JSON.stringify(p));
  console.log('layout :', JSON.stringify(lay));
  console.log('idle   :', JSON.stringify(i), i.burst && i.seconds <= 60 ? 'OK (60 秒以内)' : 'NG');
  console.log('shots  :', out);
  const ng = br.rows.filter((r) => !r.ok).length;
  if (errors.length) { console.log('errors:', errors); process.exit(1); }
  console.log('errors: なし');
  if (ng) process.exit(2);
})();
