// Branch test for f53 (Playwright + Chromium): plays every kind of outcome with real pointer input.
// usage: node f53/tools/branches.js [outdir] [only]
//   e.g. node f53/tools/branches.js f53-shots          (all scenarios)
//        node f53/tools/branches.js f53-shots lid      (one scenario)
// Each scenario runs in a fresh page (fresh localStorage), saves screenshots and prints PASS/FAIL.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const [out = 'f53-shots', only = ''] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const URL = 'file://' + path.join(__dirname, '..', 'index.html');

const scenarios = {};
const S = (name, fn, opts) => { scenarios[name] = { fn, opts: opts || {} }; };

// helpers bound per page
function mk(page) {
  const st = (expr) => page.evaluate(expr);
  const L = () => page.evaluate(() => window.__geode.layout);
  const center = async () => { const l = await L(); return { l, cx: l.cx, cy: l.contactY - l.R * 0.92, R: l.R }; };
  const at = async (lx, ly) => page.evaluate(([a, b]) => window.__geode.toScreen(a, b), [lx, ly]);
  const hold = async (x, y, ms, after = 380) => { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(ms); await page.mouse.up(); await page.waitForTimeout(after); };
  const drag = async (pts, step = 16) => {
    await page.mouse.move(pts[0][0], pts[0][1]); await page.mouse.down();
    for (let i = 1; i < pts.length; i++) { await page.mouse.move(pts[i][0], pts[i][1], { steps: 6 }); await page.waitForTimeout(step); }
    await page.mouse.up();
  };
  const shot = (n) => page.screenshot({ path: path.join(out, n + '.png') });
  const waitState = (s, ms = 15000) => page.waitForFunction((x) => window.__geode.state === x, s, { timeout: ms });
  return { st, L, center, at, hold, drag, shot, waitState };
}

S('weak', async (page, h) => {
  const { cx, cy } = await h.center();
  for (let i = 0; i < 9; i++) await h.hold(cx + (i % 3 - 1) * 40, cy + (i % 2) * 30, 50, 420);
  await page.waitForTimeout(600);
  await h.shot('weak_taps');
  const r = await h.st(() => ({ s: __geode.state, V: __geode.g.FV.e, H: __geode.g.FH.e, hint: __geode.g.hint }));
  return [r.s === 'tap' && r.V + r.H <= 0.31 && r.hint > 0.2, r];
});

S('sing', async (page, h) => {
  const { cx, cy } = await h.center();
  for (let i = 0; i < 11; i++) await h.hold(cx + (i % 2) * 30, cy, 30, 110);
  await page.waitForTimeout(150);
  await h.shot('sing_glow');
  const r = await h.st(() => ({ s: __geode.state, sang: __geode.g.sang, res: __geode.res }));
  return [r.sang && r.s === 'tap', r];
});

S('great', async (page, h) => {
  const { cx, cy, R } = await h.center();
  for (let i = 0; i < 5 && (await h.st(() => __geode.state)) === 'tap'; i++) await h.hold(cx + (i % 3 - 1) * R * 0.25, cy + (i - 2) * R * 0.22, 800, 450);
  await h.waitState('reveal');
  await page.waitForTimeout(2500);
  await h.shot('great_reveal');
  const r = await h.st(() => ({ k: __geode.g.splitKind, q: __geode.g.quality }));
  return [r.k === 'V' && r.q === 'great', r];
});

S('ok', async (page, h) => {
  const { cx, cy, R } = await h.center();
  for (let i = 0; i < 9 && (await h.st(() => __geode.state)) === 'tap'; i++) await h.hold(cx + (i % 3 - 1) * R * 0.25, cy + (i % 5 - 2) * R * 0.2, 300, 420);
  await h.waitState('reveal');
  await page.waitForTimeout(2000);
  await h.shot('ok_reveal');
  const r = await h.st(() => ({ k: __geode.g.splitKind, q: __geode.g.quality }));
  return [r.k === 'V' && r.q === 'ok', r];
});

S('meh_and_wipe', async (page, h) => {
  const { cx, cy, R } = await h.center();
  // flanks first (towards a lid), then finish the middle line with mid blows -> a messy split
  for (const [lx, ly] of [[-0.6, 0.0], [0.62, 0.1], [-0.58, 0.25]]) { const [x, y] = await h.at(lx, ly); await h.hold(x, y, 300, 420); }
  for (let i = 0; i < 10 && (await h.st(() => __geode.state)) === 'tap'; i++) await h.hold(cx + (i % 2 - 0.5) * R * 0.3, cy + (i % 5 - 2) * R * 0.22, 300, 420);
  await h.waitState('reveal');
  await page.waitForTimeout(2500);
  await h.shot('meh_dusty');
  const q = await h.st(() => __geode.g.quality);
  for (const key of ['L', 'R']) {
    const c = await page.evaluate((k) => window.__geode.faceCenter(k), key);
    if (!c) continue;
    const pts = [];
    for (let i = 0; i < 26; i++) pts.push([c[0] + Math.sin(i * 1.3) * R * 0.45, c[1] + Math.cos(i * 0.9) * R * 0.45]);
    await h.drag(pts, 25);
  }
  await page.waitForTimeout(1200);
  await h.shot('meh_clean');
  const r = await h.st(() => ({ q: __geode.g.quality, cleaned: __geode.g.cleaned }));
  return [q === 'meh' && r.cleaned, { q, ...r }];
});

S('lid', async (page, h) => {
  for (let i = 0; i < 6 && (await h.st(() => __geode.state)) === 'tap'; i++) {
    const [x, y] = await h.at(i % 2 ? 0.6 : -0.6, (i % 3 - 1) * 0.15);
    await h.hold(x, y, 700, 450);
  }
  await h.waitState('split');
  await page.waitForTimeout(900);
  await h.shot('lid_flying');
  await h.waitState('reveal');
  await page.waitForTimeout(2200);
  await h.shot('lid_reveal');
  const k = await h.st(() => __geode.g.splitKind);
  // tap the lid: it hops back on; tap again: it pops off
  let c = await page.evaluate(() => window.__geode.pieceCenter('lid'));
  await h.hold(c[0], c[1], 60, 1600);
  await h.shot('lid_closed');
  const closed = await h.st(() => __geode.g.lidU);
  const { cx, cy } = await h.center();
  await h.hold(cx, cy, 60, 1700);
  const reopened = await h.st(() => __geode.g.lidU);
  return [k === 'H' && closed === 0 && reopened === 1, { k, closed, reopened }];
});

S('window_lantern', async (page, h) => {
  const spots = [[-0.3, -0.35], [0.32, 0.25], [-0.25, 0.4]];
  let wins = [];
  for (const [lx, ly] of spots) {
    for (let i = 0; i < 4; i++) {
      const w = await h.st(() => __geode.g.wins);
      if (w > wins.length) break;
      const [x, y] = await h.at(lx, ly);
      await h.hold(x, y, 650, 420);
    }
    wins.push(await h.st(() => __geode.g.wins));
    if (wins.length === 1) { await page.waitForTimeout(300); await h.shot('window_one'); }
  }
  await page.waitForTimeout(3600);
  await h.shot('lantern');
  const r = await h.st(() => ({ s: __geode.state, wins: __geode.g.wins, lantern: __geode.g.lantern, btn: !!__geode.btn, shelf: __geode.shelf.map((e) => e.k) }));
  return [r.lantern && r.s === 'tap' && r.btn && r.shelf.includes('L'), { wins, ...r }];
});

S('shatter_mend', async (page, h) => {
  const { cx, cy, R } = await h.center();
  await h.hold(cx, cy, 2100, 300);
  await page.waitForTimeout(500);
  await h.shot('shatter_fly');
  await page.waitForTimeout(2200);
  await h.shot('shatter_rest');
  const s0 = await h.st(() => __geode.state);
  // sweep every piece towards the middle (repeat until mended)
  for (let round = 0; round < 12 && (await h.st(() => __geode.state)) === 'shatter'; round++) {
    const pos = await page.evaluate(() => window.__geode.shardPos());
    const l = await h.L();
    for (const [x, y] of pos) {
      if (Math.hypot(x - l.cx, (y - l.contactY) * 1.6) < l.R * 0.6) continue;
      await h.drag([[x + (x - l.cx) * 0.08, y + (y - l.contactY) * 0.08], [lerp(x, l.cx, 0.5), lerp(y, l.contactY, 0.5)], [lerp(x, l.cx, 0.95), lerp(y, l.contactY, 0.95)]], 20);
    }
    await page.waitForTimeout(700);
    if (round === 1) await h.shot('shatter_sweeping');
  }
  await h.waitState('tap', 8000);
  await page.waitForTimeout(600);
  await h.shot('mended');
  const seams = await h.st(() => __geode.g.kintsugi.length);
  // now split the mended stone
  for (let i = 0; i < 6 && (await h.st(() => __geode.state)) === 'tap'; i++) await h.hold(cx + (i % 3 - 1) * R * 0.25, cy + (i - 2) * R * 0.22, 750, 450);
  await h.waitState('reveal');
  await page.waitForTimeout(2200);
  await h.shot('kintsugi_reveal');
  const r = await h.st(() => ({ mended: __geode.g.mended, shelf: __geode.shelf.map((e) => e.gold) }));
  return [s0 === 'shatter' && seams > 4 && r.mended === 1 && r.shelf.includes(1), { s0, seams, ...r }];
});

S('strong_on_cracked', async (page, h) => {
  const { cx, cy, R } = await h.center();
  for (let i = 0; i < 3; i++) await h.hold(cx + (i - 1) * R * 0.25, cy + (i - 1) * R * 0.3, 900, 450);
  const e = await h.st(() => __geode.g.FV.e);
  await h.hold(cx, cy - R * 0.1, 1400, 400);
  const r = await h.st(() => __geode.state);
  return [e >= 0.6 && r === 'shatter', { e, r }];
});

S('roll_sound_loose', async (page, h) => {
  const { cx, cy, R } = await h.center();
  for (let i = 0; i < 9; i++) {
    await h.drag([[cx - R * 0.5, cy], [cx + R * 0.6, cy]], 8);
    await page.waitForTimeout(250);
    if (i === 2) await h.shot('rolling');
  }
  await page.waitForTimeout(2500);
  const turns = await h.st(() => __geode.g.rollTurns);
  for (let i = 0; i < 6 && (await h.st(() => __geode.state)) === 'tap'; i++) await h.hold(cx + (i % 3 - 1) * R * 0.25, cy + (i - 2) * R * 0.22, 800, 450);
  await h.waitState('reveal');
  await page.waitForTimeout(1500);
  await h.shot('loose_gems');
  const r = await h.st(() => ({ gems: __geode.gems, looseN: __geode.g.looseN }));
  return [turns > 5 && r.gems > 10, { turns, ...r }];
});

S('window_roll_pour', async (page, h) => {
  for (let i = 0; i < 4 && (await h.st(() => __geode.g.wins)) < 1; i++) { const [x, y] = await h.at(-0.2, 0.3); await h.hold(x, y, 650, 420); }
  const { cx, cy, R } = await h.center();
  for (let i = 0; i < 8; i++) { await h.drag([[cx - R * 0.5, cy - R * 0.2], [cx + R * 0.7, cy - R * 0.2]], 8); await page.waitForTimeout(200); }
  await page.waitForTimeout(1500);
  await h.shot('window_pour');
  const r = await h.st(() => ({ s: __geode.state, poured: __geode.g.poured, gems: __geode.gems }));
  return [r.poured > 0 && r.gems > 0, r];
});

S('crack_then_roll', async (page, h) => {
  const { cx, cy, R } = await h.center();
  for (let i = 0; i < 4; i++) await h.hold(cx + (i % 3 - 1) * R * 0.25, cy + (i - 1.5) * R * 0.3, 500, 420);
  const e = await h.st(() => __geode.g.FV.e);
  for (let i = 0; i < 4 && (await h.st(() => __geode.state)) === 'tap'; i++) { await h.drag([[cx - R * 0.5, cy], [cx + R * 0.6, cy]], 8); await page.waitForTimeout(300); }
  await h.waitState('split', 8000);
  await page.waitForTimeout(1200);
  await h.shot('roll_split');
  const r = await h.st(() => ({ zone: __geode.g.splitZone, q: __geode.g.quality }));
  return [e >= 0.7 && r.zone === 'roll', { e, ...r }];
});

S('knock', async (page, h) => {
  const { l, cx } = await h.center();
  const y = l.contactY + l.R * 0.35;
  await page.mouse.click(cx - l.R * 1.3, y); await page.waitForTimeout(60);
  await h.shot('knock_hop');
  const h1 = await h.st(() => __geode.g && window.__geode.layout && 1);
  await page.mouse.click(cx - l.R * 1.2, y); await page.waitForTimeout(150);
  await page.mouse.click(cx - l.R * 1.25, y); await page.waitForTimeout(250);
  const om = await h.st(() => Math.abs(__geode.roll.om) + Math.abs(__geode.roll.th));
  return [h1 === 1 && om > 0.5, { om }];
});

S('close_reopen', async (page, h) => {
  const { cx, cy, R } = await h.center();
  for (let i = 0; i < 6 && (await h.st(() => __geode.state)) === 'tap'; i++) await h.hold(cx + (i % 3 - 1) * R * 0.25, cy + (i - 2) * R * 0.22, 800, 450);
  await h.waitState('reveal');
  await page.waitForTimeout(1500);
  const c = await page.evaluate(() => window.__geode.pieceCenter('L'));
  await h.drag([[c[0] - R * 0.3, c[1]], [c[0] + R * 0.2, c[1]], [c[0] + R * 0.6, c[1]]], 30);
  await page.waitForTimeout(1800);
  await h.shot('closed_again');
  const closed = await h.st(() => __geode.g.openS);
  await h.hold(cx, cy, 60, 1800);
  const opened = await h.st(() => __geode.g.openS);
  return [closed <= 0.5 && opened >= 2.2, { closed, opened }];
});

S('idle', async (page, h) => {
  await page.waitForFunction(() => window.__geode.state === 'reveal', null, { timeout: 40000 });
  const t = await h.st(() => __geode.T);
  await page.waitForTimeout(1000);
  await h.shot('idle_reveal');
  return [t < 60, { t }];
}, { q: '&speed=2' });

S('restart_shelf', async (page, h) => {
  const { cx, cy, R } = await h.center();
  for (let i = 0; i < 6 && (await h.st(() => __geode.state)) === 'tap'; i++) await h.hold(cx + (i % 3 - 1) * R * 0.25, cy + (i - 2) * R * 0.22, 800, 450);
  await h.waitState('reveal');
  await page.waitForFunction(() => !!window.__geode.btn, null, { timeout: 15000 });
  const b = await h.st(() => __geode.btn);
  await page.mouse.click(b.x, b.y);
  await h.waitState('tap', 8000);
  await page.waitForTimeout(1500);
  await h.shot('next_stone');
  const r = await h.st(() => ({ pal: __geode.g.pal.id, shelf: JSON.parse(localStorage.getItem('f53-geode-shelf-v1') || '[]').length }));
  return [r.pal !== 'ame' && r.shelf === 1, r];
});

function lerp(a, b, t) { return a + (b - a) * t; }

(async () => {
  const browser = await chromium.launch();
  let fails = 0;
  for (const [name, sc] of Object.entries(scenarios)) {
    if (only && !only.split(',').includes(name)) continue;
    const page = await browser.newPage({ viewport: { width: 1194, height: 834 }, deviceScaleFactor: 1, hasTouch: true });
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
    await page.goto(URL + '?seed=42' + (sc.opts.q || ''));
    await page.evaluate(() => localStorage.clear());
    await page.waitForFunction(() => window.__geode && window.__geode.state === 'tap', null, { timeout: 10000 });
    await page.waitForTimeout(1500);
    let ok = false, info = null;
    try { [ok, info] = await sc.fn(page, mk(page)); } catch (e) { info = 'EXC ' + e.message.split('\n')[0]; }
    if (errs.length) ok = false;
    if (!ok) fails++;
    console.log((ok ? 'PASS ' : 'FAIL ') + name.padEnd(18) + JSON.stringify(info) + (errs.length ? ' errors: ' + errs.slice(0, 3).join(' | ') : ''));
    await page.close();
  }
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
