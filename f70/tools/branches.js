/* f70 分岐の確認: いろいろな遊び方を実際のポインタ操作で再現し、結果（星・テーマ・特徴・出来事）を出す。
   使い方: OUT=/tmp/shots BASE=file:///…/f70/index.html node f70/tools/branches.js [シナリオ名…]
   シナリオ名を省くと全部。 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const out = process.env.OUT || path.join(process.cwd(), 'shots');
const base = process.env.BASE || 'http://localhost:8765/f70/';
fs.mkdirSync(out, { recursive: true });

function helpers(page, name) {
  const wait = (ms) => page.waitForTimeout(ms);
  const dbg = (fn, arg) => page.evaluate(([f, a]) => window.F70.debug[f](a), [fn, arg]);
  const shot = (tag) => page.screenshot({ path: path.join(out, `${name}-${tag}.png`) });
  async function drag(pts, ms) {
    await page.mouse.move(pts[0].x, pts[0].y);
    await page.mouse.down();
    for (const p of pts.slice(1)) { await page.mouse.move(p.x, p.y); await wait(ms); }
    await page.mouse.up();
  }
  async function tap(p) { await page.mouse.click(p.x, p.y); }
  async function assemble() {
    await page.waitForFunction(() => window.F70.debug.phase() === 'assemble');
    await wait(200);
    for (let i = 0; i < 12; i++) {
      const ps = await dbg('piecesScreen');
      if (!ps.length) break;
      await tap(ps[0]);
      await wait(800);
    }
    await page.waitForFunction(() => window.F70.debug.phase() === 'work', null, { timeout: 20000 });
    await wait(700);
  }
  async function tool(id) { const s = await dbg('slot', id); await tap(s); await wait(150); }
  // ひびを全部なぞる（ms: 1点ごとの待ち＝速さ）
  async function traceAll(ms, step) {
    const paths = await dbg('crackPaths', step || 4);
    for (const p of paths) if (p.length > 1) await drag(p, ms);
  }
  return { wait, dbg, shot, drag, tap, assemble, tool, traceAll };
}

const SCEN = {
  // 正しい順番・ちょうどいいタイミング・たっぷり・磨く → 大成功の金
  async best(h) {
    await h.assemble();
    await h.traceAll(20);
    await h.shot('1-lacquer');
    await h.wait(3600);
    await h.tool('gold');
    await h.traceAll(26);
    await h.traceAll(26);
    await h.shot('2-gold');
    await h.wait(1900);
    await h.tool('cloth');
    await h.traceAll(22);
  },
  // 漆がぬれているうちに粉 → くすむ
  async wet(h) {
    await h.assemble();
    const paths = await h.dbg('crackPaths', 4);
    for (const p of paths) {
      if (p.length < 2) continue;
      await h.tool('lac');
      await h.drag(p, 14);
      await h.tool('gold');
      await h.drag(p, 22);
      await h.drag(p, 22);
    }
    await h.shot('1-dull');
    await h.wait(1900);
    await h.tool('cloth');
    await h.traceAll(22);
  },
  // 漆が乾きすぎてから、さっと一回だけ → まばらで地味
  async dry(h) {
    await h.assemble();
    await h.traceAll(14);
    // 手で机をぽんぽん（ほかのことをして待つ）→ その間に漆が乾きすぎる
    await h.tool('hand');
    for (let i = 0; i < 16; i++) { await h.tap({ x: 1150, y: 60 + (i % 4) * 30 }); await h.wait(1000); }
    await h.tool('gold');
    await h.traceAll(6, 6);
    await h.shot('1-sparse');
    await h.wait(1900);
    await h.tool('cloth');
    await h.traceAll(22);
    await h.traceAll(22);
  },
  // 順番違い：漆より先に粉 → こぼれる → 布で片付ける
  async order(h) {
    await h.assemble();
    await h.tool('gold');
    await h.traceAll(16);
    await h.shot('1-spilled');
    const c1 = await h.dbg('counts');
    await h.tool('cloth');
    const b = await h.dbg('bowlScreen');
    for (let i = 0; i < 6; i++) {
      await h.drag([{ x: b.x - b.r * 0.5, y: b.y - b.r * 0.2 }, { x: b.x + b.r * 0.5, y: b.y + b.r * 0.2 }, { x: b.x - b.r * 0.5, y: b.y + b.r * 0.25 }, { x: b.x + b.r * 0.5, y: b.y - b.r * 0.2 }], 30);
    }
    for (let a = 0; a < 6.3; a += 0.35) {
      const r = b.r * 1.3;
      await h.drag([{ x: b.x + Math.cos(a) * r, y: b.y + Math.sin(a) * r }, { x: b.x + Math.cos(a + 0.35) * r, y: b.y + Math.sin(a + 0.35) * r }], 20);
    }
    const c2 = await h.dbg('counts');
    return { spillsBefore: c1.spills, spillsAfter: c2.spills };
  },
  // 乾く前に手でさわる → 指紋、汚れた指で他をさわる → 汚れが広がる → 金をのせると金の指紋
  async prints(h) {
    await h.assemble();
    await h.traceAll(14);
    await h.tool('hand');
    const cp = await h.dbg('crackPoints', 2);
    await h.tap(cp[0]);
    await h.wait(150);
    const e = await h.dbg('emptySpot');
    await h.tap(e);
    await h.tap({ x: e.x + 30, y: e.y + 10 });
    await h.shot('1-prints');
    await h.wait(3000);
    await h.tool('gold');
    await h.traceAll(26);
    await h.traceAll(26);
    await h.drag([{ x: e.x - 50, y: e.y }, { x: e.x + 80, y: e.y + 10 }, { x: e.x - 40, y: e.y + 15 }, { x: e.x + 80, y: e.y }], 40);
    await h.wait(1900);
    await h.tool('cloth');
    await h.traceAll(22);
    return { counts: await h.dbg('counts') };
  },
  // 同じ所を何度もなぞる → 太くなる → たれる
  async thick(h) {
    await h.assemble();
    const paths = await h.dbg('crackPaths', 4);
    for (let i = 0; i < 9; i++) for (const p of paths) if (p.length > 1) await h.drag(p, 6);
    await h.shot('1-thick');
    const c = await h.dbg('counts');
    await h.wait(2500);
    await h.tool('gold');
    await h.traceAll(26);
    await h.traceAll(26);
    await h.wait(1900);
    await h.tool('cloth');
    await h.traceAll(22);
    return { dripsMade: c.drips };
  },
  // 色の粉：二回さわると桃色
  async pink(h) {
    await h.assemble();
    await h.traceAll(16);
    await h.wait(3400);
    await h.tool('color');
    await h.tool('color');
    await h.traceAll(26);
    await h.traceAll(26);
    await h.wait(1900);
    await h.tool('cloth');
    await h.traceAll(22);
  },
  // 色の粉を虹まで回す
  async niji(h) {
    await h.assemble();
    await h.traceAll(16);
    await h.wait(3400);
    for (let i = 0; i < 5; i++) await h.tool('color');
    await h.traceAll(26);
    await h.traceAll(26);
    await h.wait(1900);
    await h.tool('cloth');
    await h.traceAll(22);
  },
  // 継ぎ目の外に漆で落書き → 金の絵
  async doodle(h) {
    await h.assemble();
    await h.traceAll(16);
    const e = await h.dbg('emptySpot');
    const r = Math.min(e.d * 0.7, 0.2) * e.rpx;
    const circ = [];
    for (let a = 0; a <= 6.4; a += 0.3) circ.push({ x: e.x + Math.cos(a) * r, y: e.y + Math.sin(a) * r });
    await h.drag(circ, 25);
    await h.shot('1-doodle');
    await h.wait(3200);
    await h.tool('gold');
    await h.traceAll(26);
    await h.traceAll(26);
    await h.drag(circ, 25);
    await h.drag(circ, 25);
    await h.wait(1900);
    await h.tool('cloth');
    await h.traceAll(22);
    return { counts: await h.dbg('counts') };
  },
  // 粉が落ち着く前に布でこする → こすれる。強く磨きすぎ → はげる → 粉を足して直す
  async polish(h) {
    await h.assemble();
    await h.traceAll(16);
    await h.wait(3400);
    await h.tool('gold');
    await h.traceAll(26);
    await h.traceAll(26);
    await h.tool('cloth');
    const paths = await h.dbg('crackPaths', 4);
    await h.drag(paths[0], 10); // 早すぎ
    await h.wait(1900);
    // 速くごしごし
    for (let i = 0; i < 5; i++) await h.drag(paths[1], 3);
    const ev = await h.dbg('evaluate');
    await h.shot('1-worn');
    return { wornBeforeFlash: ev.worn };
  },
  // かけら：はじく→ずれる→タップで直す、ゆっくり運ぶ→ぴったり、連打→こつん、別の器のかけら→呼び継ぎ
  async pieces(h) {
    await h.dbg('phase');
    const page = h.page;
    await page.waitForFunction(() => window.F70.debug.phase() === 'assemble');
    await h.wait(300);
    let ps = await h.dbg('piecesScreen', true);
    // 別の器のかけらを選ぶ
    const tw = ps.find((p) => p.twin);
    await h.tap(tw);
    await h.wait(900);
    // ゆっくり運んで置く
    ps = await h.dbg('piecesScreen');
    let p = ps[0];
    const pts = [];
    for (let i = 0; i <= 20; i++) pts.push({ x: p.x + (p.home.x - p.x) * (i / 20), y: p.y + (p.home.y - p.y) * (i / 20) });
    await h.drag(pts, 30);
    await h.wait(200);
    await h.wait(700);
    // はじく
    ps = await h.dbg('piecesScreen');
    p = ps[0];
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    for (let i = 1; i <= 4; i++) await page.mouse.move(p.x + (p.home.x - p.x) * i * 0.08, p.y + (p.home.y - p.y) * i * 0.08);
    await page.mouse.up();
    await h.wait(900);
    await h.shot('1-crooked');
    const cr = await h.dbg('crookedScreen');
    // 連打
    ps = await h.dbg('piecesScreen');
    if (ps.length >= 2) { await h.tap(ps[0]); await h.wait(80); await h.tap(ps[1]); }
    await h.wait(1200);
    for (const c of cr) { for (let i = 0; i < 3; i++) { await h.tap(c); await h.wait(250); } }
    for (let i = 0; i < 10; i++) {
      ps = await h.dbg('piecesScreen');
      const c2 = await h.dbg('crookedScreen');
      for (const c of c2) await h.tap(c);
      if (!ps.length && !c2.length) break;
      if (ps.length) await h.tap(ps[0]);
      await h.wait(900);
    }
    await page.waitForFunction(() => window.F70.debug.phase() === 'work', null, { timeout: 20000 });
    await h.wait(600);
    await h.shot('2-work');
    await h.traceAll(16);
    await h.wait(3400);
    await h.tool('gold');
    await h.traceAll(26);
    await h.wait(1900);
    await h.tool('cloth');
    await h.traceAll(22);
  },
  // 長押し：漆だまり・粉どさっ・器が鳴る
  async hold(h) {
    await h.assemble();
    const page = h.page;
    const e = await h.dbg('emptySpot');
    await page.mouse.move(e.x, e.y); await page.mouse.down(); await h.wait(1500); await page.mouse.up();
    await h.tool('gold');
    await page.mouse.move(e.x + 20, e.y); await page.mouse.down(); await h.wait(1500); await page.mouse.up();
    await h.tool('hand');
    await page.mouse.move(e.x - 40, e.y + 30); await page.mouse.down(); await h.wait(1300); await page.mouse.up();
    await h.shot('1-hold');
    return { counts: await h.dbg('counts') };
  },
};

(async () => {
  const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCEN);
  const browser = await chromium.launch();
  const summary = [];
  for (const name of names) {
    const ctx = await browser.newContext({ viewport: { width: 1194, height: 834 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message + ' ' + (e.stack || '').split('\n')[1]));
    await page.goto(`${base}?seed=${1000 + names.indexOf(name) * 7}`);
    const h = helpers(page, name);
    h.page = page;
    const t0 = Date.now();
    let extra = null;
    try {
      extra = await SCEN[name](h);
      const ok = await page.waitForFunction(() => window.F70.debug.phase() === 'after', null, { timeout: 25000 }).then(() => true).catch(() => false);
      if (ok) { await h.wait(2600); await h.shot('9-after'); }
    } catch (e) { errors.push('scenario: ' + e.message); }
    const res = await h.dbg('result');
    const log = (await h.dbg('log')).filter((x) => !/^phase:(intro|assemble|joined)$/.test(x));
    const info = await h.dbg('info');
    const uniq = [...new Set(log)];
    summary.push({ name, phase: info.phase, res, extra, avgMs: info.avgMs, sec: ((Date.now() - t0) / 1000).toFixed(0), errors });
    console.log(`\n== ${name} (${((Date.now() - t0) / 1000).toFixed(0)}s) phase=${info.phase} avgMs=${info.avgMs}`);
    console.log('result', JSON.stringify(res));
    if (extra) console.log('extra', JSON.stringify(extra));
    console.log('events', uniq.join(' '));
    console.log('errors', errors.length ? errors : 'none');
    await ctx.close();
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
