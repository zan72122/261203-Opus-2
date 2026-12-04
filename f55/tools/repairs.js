// f55 墨流し — 「直す遊び」の確認: 失敗の後を、子どもの操作で元に戻せるか
// 使い方: node f55/tools/repairs.js [出力フォルダ]
// すくい紙で濁り・沈みを取る / 布巾で水たまりをふく / 飛んだ紙を拾う / 落ちた紙を拾ってもう一度干す
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const OUT = path.resolve(process.argv[2] || 'f55-repairs');
const W = 1194, H = 834;
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html') + '?noauto';
const sleep = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL);
  await sleep(900);
  const st = () => page.evaluate(() => window.__f55.state());
  const geo = () => page.evaluate(() => window.__f55.geo());
  const g = await geo();
  const P = (x, y) => [g.cx + x * g.R, g.cy + y * g.R];
  const shot = n => page.screenshot({ path: path.join(OUT, n + '.png') });
  const drag = async (pts, steps = 12, wait = 16) => {
    await page.mouse.move(pts[0][0], pts[0][1]); await page.mouse.down();
    for (let i = 1; i < pts.length; i++) for (let k = 1; k <= steps; k++) { await page.mouse.move(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k / steps, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k / steps); await sleep(wait); }
    await page.mouse.up();
  };
  const tapN = async (x, y) => { const [a, b] = P(x, y); await page.mouse.click(a, b); };
  const out = {};
  const pick = s => ({ polys: s.polys, load: s.load, mud: s.mud, puddles: s.puddles, scattered: s.scattered, skim: s.skim, balls: s.balls, sinks: s.round.sinks });

  // 1) こすりすぎて濁った水面 → すくい紙で寄せて取る
  for (const [a, b] of [[0, 0], [0.3, 0.2], [-0.3, -0.2], [0.2, -0.4], [-0.2, 0.4]]) { await tapN(a, b); await sleep(250); }
  for (let i = 0; i < 6; i++) await drag([P(-0.5, -0.1), P(0.5, 0.1), P(-0.5, 0)], 6, 8);
  await sleep(500);
  out.muddy = pick(await st());
  await shot('r1_muddy');
  let gg = await geo();
  // すくい紙をつかんで、水面の上から下へ (2 回)
  for (let pass = 0; pass < 2; pass++) {
    gg = await geo();
    await page.mouse.move(gg.skim.x, gg.skim.y); await page.mouse.down();
    const path1 = [[gg.skim.x, gg.skim.y], P(0, -1.15), P(0, -0.5), P(0, 0.3), P(0, 1.2)];
    for (let i = 1; i < path1.length; i++) for (let k = 1; k <= 14; k++) { await page.mouse.move(path1[i - 1][0] + (path1[i][0] - path1[i - 1][0]) * k / 14, path1[i - 1][1] + (path1[i][1] - path1[i - 1][1]) * k / 14); await sleep(16); if (pass === 0 && i === 3 && k === 7) await shot('r1_skim_mid'); }
    await page.mouse.up();
    await sleep(1400);
  }
  out.skimmed = pick(await st());
  await shot('r1_skimmed');

  // 2) たくさん落としすぎて沈む → 雲のような濁り → すくい紙
  for (let i = 0; i < 52; i++) { await tapN(0.05 * Math.sin(i), 0.05 * Math.cos(i)); await sleep(70); }
  await sleep(2500);
  out.sunk = pick(await st());
  await shot('r2_sunk');
  for (let pass = 0; pass < 2; pass++) {
    gg = await geo();
    await drag([[gg.skim.x, gg.skim.y], P(-1.15, 0), P(-0.3, 0), P(0.4, 0), P(1.2, 0)], 14, 16);
    await sleep(1400);
  }
  out.sunkSkimmed = pick(await st());
  await shot('r2_skimmed');

  // 3) ふちを何度も叩く → ざぶん、こぼれた水たまり → 布巾でふく
  for (let i = 0; i < 5; i++) { await page.mouse.click(g.cx - g.R * 1.1, g.cy + 10); await sleep(180); }
  await sleep(1500);
  out.spilled = pick(await st());
  await shot('r3_puddles');
  gg = await geo();
  for (const [x, y] of gg.puddles) {
    await page.mouse.move(x, y); await page.mouse.down();
    for (let k = 0; k < 30; k++) { await page.mouse.move(x + Math.sin(k) * 40, y + Math.cos(k * 0.7) * 10); await sleep(16); }
    await page.mouse.up(); await sleep(100);
  }
  await shot('r3_wiping');
  await sleep(1500);
  out.wiped = pick(await st());

  // 4) うちわを何度もあおぐ → 強い風で紙が飛ぶ → 拾う (タップ)
  for (let i = 0; i < 6; i++) { await page.mouse.click(g.fan.x, g.fan.y); await sleep(150); }
  await sleep(1500);
  out.blown = pick(await st());
  await shot('r4_scattered');
  gg = await geo();
  // 画面の端からはみ出した紙は、見えている所をタップする
  for (const [x, y] of gg.scattered.slice().reverse()) { await page.mouse.click(Math.min(W - 25, Math.max(25, x)), Math.min(H - 25, Math.max(25, y))); await sleep(400); }
  await sleep(1200);
  out.tidied = pick(await st());

  // 5) 一枚つくって壁へ → 洗濯ばさみを外す → 落ちる → 拾ってもう一度
  for (const [a, b] of [[0, 0], [0.3, 0.2], [-0.3, -0.2]]) { await tapN(a, b); await sleep(250); }
  gg = await geo();
  await page.mouse.click(Math.max(60, gg.stack.x + g.R * 0.5), gg.stack.y);
  { const t0 = Date.now(); while (Date.now() - t0 < 15000 && (await st()).paper !== 'soak') await sleep(80); }
  await sleep(1800); await page.mouse.click(g.cx, g.cy);
  { const t0 = Date.now(); while (Date.now() - t0 < 25000 && (await st()).scene !== 'wall') await sleep(150); }
  await sleep(2500);
  gg = await geo();
  const last = gg.hung[gg.hung.length - 1];
  for (const p of last.pins) { await page.mouse.click(p.x, p.y); await sleep(300); }
  await sleep(1800);
  gg = await geo();
  out.fallen = gg.hung.map(h => h.fall);
  await shot('r5_fallen');
  const f = gg.hung.find(h => h.fall === 'floor');
  if (f) { await page.mouse.click((f.bb.x0 + f.bb.x1) / 2, (f.bb.y0 + f.bb.y1) / 2); await sleep(2200); }
  gg = await geo();
  out.repinned = gg.hung.map(h => h.fall);
  await shot('r5_repinned');

  out.events = (await page.evaluate(() => window.__f55.log.map(e => e.k))).join(',');
  out.errors = errors.length ? errors : 'none';
  console.log(JSON.stringify(out, null, 1));
  fs.writeFileSync(path.join(OUT, 'repairs.json'), JSON.stringify(out, null, 2));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
