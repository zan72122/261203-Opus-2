// f55 墨流し — 分岐の確認: 操作の違いで別の結果 (印・写り方・干し方・出来ばえ) になるかを一つずつ試す
// 使い方: node f55/tools/branches.js [出力フォルダ] [シナリオ名,...]
// 各シナリオは新しいページ (保存データなし) で、実際のマウス／タッチ操作で遊ぶ。
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const OUT = path.resolve(process.argv[2] || 'f55-branches');
const ONLY = process.argv[3] ? process.argv[3].split(',') : null;
const W = 1194, H = 834;
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html') + '?noauto';
const sleep = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

function helpers(page, g) {
  const P = (x, y) => [g.cx + x * g.R, g.cy + y * g.R];
  const st = () => page.evaluate(() => window.__f55.state());
  const geo = () => page.evaluate(() => window.__f55.geo());
  const click = async (x, y) => { await page.mouse.click(x, y); };
  const tap = async (nx, ny) => { const [x, y] = P(nx, ny); await page.mouse.click(x, y); };
  const drops = async (pts, gap = 260) => { for (const [a, b] of pts) { await tap(a, b); await sleep(gap); } };
  const hold = async (nx, ny, ms) => { const [x, y] = P(nx, ny); await page.mouse.move(x, y); await page.mouse.down(); await sleep(ms); await page.mouse.up(); };
  const stroke = async (pts, steps = 20, wait = 16) => {
    const [x0, y0] = P(...pts[0]); await page.mouse.move(x0, y0); await page.mouse.down();
    for (let i = 1; i < pts.length; i++) {
      const [xa, ya] = P(...pts[i - 1]), [xb, yb] = P(...pts[i]);
      for (let k = 1; k <= steps; k++) { await page.mouse.move(xa + (xb - xa) * k / steps, ya + (yb - ya) * k / steps); await sleep(wait); }
    }
    await page.mouse.up();
  };
  const stackXY = () => [Math.max(60, g.stack.x + g.R * 0.5), g.stack.y];
  const tapStack = async () => { const [x, y] = stackXY(); await click(x, y); };
  const dish = async i => { const [x, y] = g.dishes[i]; await click(x, y); };
  const knock = async (ang) => { await click(g.cx + Math.cos(ang) * g.R * 1.1, g.cy + Math.sin(ang) * g.R * 1.1); };
  const fan = async () => { await click(g.fan.x, g.fan.y); };
  const waitPaper = async ph => { const t0 = Date.now(); while (Date.now() - t0 < 20000) { const s = await st(); if (s.paper === ph) return true; await sleep(60); } return false; };
  // 紙が水面に置かれてから ms 後に持ち上げる (タップ)
  const liftAfter = async ms => { await waitPaper('soak'); await sleep(ms); await click(g.cx, g.cy); };
  const waitWall = async () => { const t0 = Date.now(); while (Date.now() - t0 < 25000) { const s = await st(); if (s.scene === 'wall') return s; await sleep(150); } return null; };
  return { P, st, geo, click, tap, drops, hold, stroke, stackXY, tapStack, dish, knock, fan, waitPaper, liftAfter, waitWall };
}

const RING = [[0.1, 0.05], [-0.35, -0.2], [0.4, 0.3], [-0.2, 0.4], [0.35, -0.35]];
const S = {
  nagare: async h => { await h.drops(RING); await h.stroke([[-0.6, 0.1], [0.0, -0.15], [0.6, 0.1]], 25); await h.tapStack(); await h.liftAfter(2000); },
  potsu: async h => { await h.drops([[0, 0], [0.5, 0.1], [-0.5, -0.1], [0.1, 0.55], [-0.1, -0.55], [0.45, -0.45], [-0.45, 0.45]]); await h.tapStack(); await h.liftAfter(2000); },
  nenrin: async h => { await h.drops(Array(9).fill([0.05, 0]), 380); await h.tapStack(); await h.liftAfter(2200); },
  uzu: async h => {
    await h.drops(RING);
    const pts = []; for (let a = 0; a <= Math.PI * 4.2; a += 0.3) pts.push([Math.cos(a) * (0.2 + a * 0.03), Math.sin(a) * (0.2 + a * 0.03)]);
    await h.stroke(pts, 4); await h.tapStack(); await h.liftAfter(2000);
  },
  kushi: async h => {
    await h.drops(RING);
    for (const y of [-0.4, 0, 0.4]) await h.stroke([[-0.85, y], [0.85, y]], 30, 20);
    await h.tapStack(); await h.liftAfter(2000);
  },
  nami: async h => { await h.drops(RING); await h.knock(0); await sleep(1300); await h.knock(Math.PI / 2); await sleep(1500); await h.tapStack(); await h.liftAfter(2000); },
  kaze: async h => { await h.drops(RING); for (let i = 0; i < 3; i++) { await h.fan(); await sleep(900); } await sleep(800); await h.tapStack(); await h.liftAfter(2000); },
  botan: async h => { await h.hold(-0.3, 0, 1600); await sleep(300); await h.hold(0.35, 0.1, 1600); await sleep(500); await h.tapStack(); await h.liftAfter(2000); },
  maze: async h => {
    for (const [a, b, p] of [[0, 1, [-0.3, 0]], [2, 1, [0.3, 0.1]], [0, 2, [0, -0.4]]]) { await h.dish(a); await sleep(150); await h.dish(b); await sleep(200); await h.tap(...p); await sleep(400); }
    await h.tapStack(); await h.liftAfter(2000);
  },
  sumi: async h => {
    await h.dish(4); await sleep(120); await h.dish(4); await sleep(300);
    await h.drops([[0, 0], [0, 0]], 350);
    await h.dish(3); await sleep(120); await h.dish(3); await sleep(300);
    await h.drops([[0, 0], [0.02, 0]], 350);
    await h.dish(4); await sleep(120); await h.dish(4); await sleep(300);
    await h.drops([[0.4, 0.2], [-0.4, -0.2]], 350);
    await h.tapStack(); await h.liftAfter(2000);
  },
  issyoku: async h => {
    await h.dish(0); await sleep(120); await h.dish(0); await sleep(300);
    await h.drops(RING.concat([[0, -0.6], [0.6, 0]]));
    await h.hold(0, 0.1, 2500);
    await h.tapStack(); await h.liftAfter(2000);
  },
  arashi: async h => { await h.drops(RING); for (let i = 0; i < 5; i++) { await h.knock(Math.PI); await sleep(200); } await sleep(1600); await h.tapStack(); await h.liftAfter(2000); },
  doro_scrub: async h => {
    await h.drops(RING.concat([[0, 0], [0.1, 0.1]]));
    for (let i = 0; i < 6; i++) await h.stroke([[-0.5, -0.1], [0.5, 0.1], [-0.5, 0.0]], 6, 8);
    await h.tapStack(); await h.liftAfter(2000);
  },
  doro_slap: async (h, page) => {
    // 手のひらでばん (5 本の指で同時に)
    const cdp = await page.context().newCDPSession(page);
    for (let k = 0; k < 3; k++) {
      const pts = [[-0.3, -0.1], [-0.1, -0.25], [0.12, -0.2], [0.3, 0.0], [0.0, 0.25]].map(([a, b], i) => { const [x, y] = h.P(a + k * 0.05, b + k * 0.08); return { x, y, id: i + 1 }; });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts });
      await sleep(60);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(700);
    }
    await h.tapStack(); await h.liftAfter(2000);
  },
  shiro: async (h, page) => { await page.evaluate(() => window.__f55.place(0, 0, 0, 0.5)); await h.liftAfter(2000); },
  usui: async h => { await h.drops(RING); await h.tapStack(); await h.waitPaper('lay'); await sleep(400); await h.click(h.P(0, 0)[0], h.P(0, 0)[1]); },
  nijimi: async h => { await h.drops(RING); await h.tapStack(); await h.waitPaper('soak'); /* 置きっぱなし */ },
  awa: async (h, page) => {
    await h.drops(RING);
    // 束から紙をつかんで、水面へ投げるように置く
    const [sx, sy] = h.stackXY();
    await page.mouse.move(sx, sy); await page.mouse.down();
    for (let k = 1; k <= 6; k++) { await page.mouse.move(sx + k * 15, sy - k * 2); await sleep(30); }
    for (let k = 1; k <= 3; k++) { await page.mouse.move(sx + 90 + k * 110, sy - 12 - k * 4); await sleep(16); }
    await page.mouse.up();
    await h.liftAfter(2000);
  },
  awa_rubbed: async (h, page) => {
    await h.drops(RING);
    await page.evaluate(() => window.__f55.place(0, 0, 0.05, 5));
    await h.waitPaper('soak'); await sleep(500);
    // 泡をなでて端へ押し出す
    for (let r = 0; r < 4; r++) {
      const gg = await h.geo();
      for (const [bx, by] of gg.paper.bubbles) {
        await page.mouse.move(bx - 10, by); await page.mouse.down();
        for (let k = 1; k <= 14; k++) { await page.mouse.move(bx - 10 + k * 22, by + (by > g0.cy ? k * 6 : -k * 6)); await sleep(14); }
        await page.mouse.up(); await sleep(80);
      }
    }
    await sleep(300); await h.click(h.P(0, 0)[0], h.P(0, 0)[1]);
  },
  zuru: async (h, page) => {
    await h.drops(RING); await h.tapStack(); await h.waitPaper('soak'); await sleep(1500);
    const [x, y] = h.P(-0.3, 0); await page.mouse.move(x, y); await page.mouse.down();
    for (let k = 1; k <= 5; k++) { await page.mouse.move(x + k * 60, y - k * 10); await sleep(12); }
    await page.mouse.up();
  },
  tsuki: async (h, page) => { await h.drops(RING.concat([[0.6, 0.2], [0.5, -0.3]])); await page.evaluate(() => window.__f55.place(0.62, 0.1, 0, 0.3)); await h.liftAfter(2000); },
  tate: async (h, page) => { await h.drops(RING); await h.stroke([[-0.6, 0], [0.6, 0]], 20); await page.evaluate(() => window.__f55.place(0, 0.02, 1.52, 0.3)); await h.liftAfter(2000); },
  hishi: async (h, page) => { await h.drops(RING); await h.stroke([[0, -0.6], [0, 0.6]], 20); await page.evaluate(() => window.__f55.place(0.02, 0, -0.8, 0.3)); await h.liftAfter(2000); },
  sakasa: async (h, page) => { await h.drops(RING); await page.evaluate(() => window.__f55.place(0, 0, 3.05, 0.3)); await h.liftAfter(2000); },
  carry_real: async (h, page) => {
    // 本当のドラッグで紙を回しながら運ぶ (円を描くように)
    await h.drops(RING);
    const [sx, sy] = h.stackXY();
    await page.mouse.move(sx, sy); await page.mouse.down();
    const cx = g0.cx, cy = g0.cy;
    for (let k = 1; k <= 40; k++) { const t = k / 40; await page.mouse.move(lerp(sx, cx + 120, t) + Math.sin(t * 6) * 60, lerp(sy, cy - 100, t) + Math.cos(t * 6) * 80 - 80); await sleep(22); }
    for (let k = 0; k < 15; k++) { await sleep(25); await page.mouse.move(cx + 120 + Math.sin(k) * 0.5, cy - 100); }
    await page.mouse.up();
    await h.liftAfter(2000);
  },
};
const lerp = (a, b, t) => a + (b - a) * t;
let g0 = null;

(async () => {
  const browser = await chromium.launch();
  const names = ONLY || Object.keys(S);
  const rows = [];
  for (const name of names) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: name === 'doro_slap' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(URL);
    await sleep(900);
    g0 = await page.evaluate(() => window.__f55.geo());
    const h = helpers(page, g0);
    const t0 = Date.now();
    let shot = false;
    const watcher = (async () => {
      while (Date.now() - t0 < 45000) {
        const s = await h.st().catch(() => null);
        if (!s) return;
        if (!shot && s.paper === 'show') { await sleep(1600); await page.screenshot({ path: path.join(OUT, name + '_show.png') }); shot = true; }
        if (s.scene === 'wall') return;
        await sleep(120);
      }
    })();
    try { await S[name](h, page); } catch (e) { errors.push('scenario: ' + e.message); }
    const end = await h.waitWall();
    await watcher;
    const lg = await page.evaluate(() => window.__f55.log.slice());
    const j = lg.filter(e => e.k === 'judge').pop();
    const r = j ? j.x : {};
    await sleep(2200);
    await page.screenshot({ path: path.join(OUT, name + '_wall.png') });
    const row = { name, type: r.type, quirks: (r.quirks || []).join('+'), style: r.style, grade: ['いまいち', '普通', '大成功'][r.grade], score: r.score, ink: r.ink, mud: r.mud, out: r.out, colors: r.colors, soak: r.soak,
      events: [...new Set(lg.map(e => e.k))].filter(k => k !== 'judge').join(','), seen: end ? Object.keys(end.seen).join(',') : '-', secs: ((Date.now() - t0) / 1000).toFixed(1), errors: errors.length ? errors : 'none' };
    rows.push(row);
    console.log(JSON.stringify(row));
    await ctx.close();
  }
  fs.writeFileSync(path.join(OUT, 'branches.json'), JSON.stringify(rows, null, 2));
  const types = new Set(rows.map(r => r.type)), quirks = new Set(rows.flatMap(r => (r.quirks || '').split('+').filter(Boolean)));
  console.log('distinct types:', types.size, [...types].join(' '), '| quirks:', [...quirks].join(' '), '| grades:', [...new Set(rows.map(r => r.grade))].join(' '));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
