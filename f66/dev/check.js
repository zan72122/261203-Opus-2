// Headless check for f66 (not loaded by the game).
// usage: node f66/dev/check.js [outDir] [--quick]
//  1) screenshots of each scene on iPad Pro sizes
//  2) time until the first pearl for several seeds and input styles (must be < 60 s) and its grade
//  3) scripted scenarios for every branch (failures, mischief, grades) -> which results were reached
//  4) console / page errors
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const out = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'f66-check');
const QUICK = process.argv.includes('--quick');
fs.mkdirSync(out, { recursive: true });
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');

// helpers injected into the page
const HELPERS = () => {
  const f = window.__f66;
  window.H = {
    // drag the can so that its water lands near leaf point (u,v), pour for sec seconds, let go
    pour(u, v, sec) {
      const c = f.can; f.down(11, c.x, c.y);
      const [tx, ty] = f.toLeafCss(u, v);
      for (let i = 0; i < 40; i++) {
        const gx = tx + c.size * 1.05, gy = ty - c.size * 0.1;
        f.move(11, c.x + (gx - c.x) * 0.25, c.y + (gy - c.y) * 0.25); f.advance(1 / 60);
      }
      f.advance(sec); f.up(11); f.advance(0.5);
    },
    // hold the can still somewhere (pond or a cup) for sec seconds
    dipAt(x, y, sec) {
      const c = f.can; f.down(12, c.x, c.y);
      for (let i = 0; i < 30; i++) { f.move(12, c.x + (x - c.x) * 0.3, c.y + (y - c.y) * 0.3); f.advance(1 / 60); }
      f.advance(sec); f.up(12); f.advance(0.3);
    },
    // carry a colour bead from cup k to leaf point (u,v) (or anywhere css x,y)
    bead(k, u, v, css) {
      const cp = f.cups[k]; f.down(13, cp.x, cp.y);
      const [x, y] = css || f.toLeafCss(u, v);
      f.move(13, x, y); f.advance(0.2); f.up(13); f.advance(0.4);
    },
    toPearl(max) { let n = 0; while (f.st.phase === 'play' && n++ < (max || 70) * 120) f.advance(1 / 120); return f.st.phase; },
    big() { f.render(); const d = f.largest(); return d ? [d.sx / f.scale, d.sy / f.scale, d] : null; },
    tapBig() { const b = H.big(); if (b) f.tap(b[0], b[1]); },
    ids() { return f.st.events.map((e) => e.id); },
  };
};

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const open = async (w, h, seed) => {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => errors.push(String(e.stack || e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`${URL}?q=${QUICK ? 0.5 : 1}&seed=${seed}`);
    await page.waitForFunction(() => window.__f66 && window.__f66.drops.length > 0);
    await page.evaluate(() => { window.__f66.paused = true; window.__f66.st.fade = 0; window.__f66.resetFound(); });
    await page.evaluate(HELPERS);
    return page;
  };
  const snapper = (page, tag) => async (name) => { await page.evaluate(() => __f66.render()); await page.screenshot({ path: `${out}/${tag}_${name}.png` }); };

  // 1) scenes
  if (!QUICK) for (const [w, h, tag] of [[1366, 1024, 'land'], [1024, 1366, 'port']]) {
    const page = await open(w, h, 3);
    const snap = snapper(page, tag);
    await snap('1start');
    await page.evaluate(([w, h]) => { __f66.setPointer(w * 0.9, h * 0.55); __f66.advance(0.9); }, [w, h]);
    await snap('2tilt');
    await page.evaluate(() => { __f66.setPointer(null); H.pour(0.1, 0.05, 1.2); });
    await snap('3pour');
    await page.evaluate(() => { H.toPearl(); __f66.advance(1.2); });
    await snap('4pearl');
    await page.evaluate(() => __f66.advance(12));
    await snap('5after');
    // failure and repair: a second can of water tips the leaf, push the raised side, rain refills it
    await page.evaluate(([w, h]) => {
      const f = __f66; H.dipAt(w - 60, h * 0.2, 2.2); H.pour(0.15, 0, 3.5);
      if (f.st.phase !== 'spill') { H.dipAt(w - 60, h * 0.2, 2.2); H.pour(0.3, 0, 3.5); }
      let n = 0; while (f.st.phase !== 'spill' && n++ < 3000) f.advance(1 / 120); f.advance(1.1);
    }, [w, h]);
    await snap('6spill');
    await page.evaluate(() => __f66.advance(0.5));
    await snap('6spill_b');
    await page.evaluate(() => { const f = __f66; let n = 0; while (f.st.phase !== 'tipped' && n++ < 3000) f.advance(1 / 120); n = 0; while (f.st.hint.alpha < 0.9 && n++ < 2400) f.advance(1 / 120); f.advance(0.8); });
    await snap('7tipped_hint');
    await page.evaluate(() => {
      const f = __f66, [x, y] = f.toLeafCss(-f.st.spillDir[0] * 0.6, -f.st.spillDir[1] * 0.6);
      for (let i = 0; i < 4; i++) { f.down(20, x, y); f.advance(0.15); f.up(20); f.advance(0.3); }
      let n = 0; while (!f.st.rain && n++ < 2400) f.advance(1 / 120); f.advance(1.6);
    });
    await snap('8rain');
    await page.close();
  }

  // 2) timing + grade of the first pearl
  const styles = ['idle', 'random', 'circle', 'tapper', 'gentle'];
  const rows = [];
  for (const style of styles) {
    const times = [], grades = [];
    for (const seed of QUICK ? [1, 2, 3] : [1, 2, 3, 4, 5, 6]) {
      const page = await open(1366, 1024, seed);
      const r = await page.evaluate((style) => {
        const f = __f66, W = innerWidth, H = innerHeight;
        let s = 12345; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; let nx = 0, x = 0, y = 0;
        f.advance(65, (t) => {
          if (f.st.phase !== 'play') { f.setPointer(null); return; }
          if (style === 'circle') f.setPointer(W / 2 + Math.cos(t * 1.3) * W * 0.3, H / 2 + Math.sin(t * 1.3) * H * 0.3);
          else if (style === 'gentle') f.setPointer(W / 2 + Math.cos(t * 0.9) * W * 0.22, H / 2 + Math.sin(t * 0.9) * H * 0.2);
          else if (style === 'random') { if (t > nx) { nx = t + 0.6 + r() * 1.2; if (r() < 0.6) { x = r() * W; y = r() * H; } else x = -1; } if (x < 0) f.setPointer(null); else f.setPointer(x, y); }
          else if (style === 'tapper') { if (t > nx) { nx = t + 0.8; f.tap(r() * W, r() * H); } }
        });
        const pe = f.st.events.find((e) => ['great', 'good', 'poor'].includes(e.id));
        return { t: f.st.pearlAt, g: pe ? pe.id : f.st.ending, lost: f.st.round.lost / f.VREF };
      }, style);
      times.push(r.t); grades.push(`${r.g}${r.lost > 0.005 ? `(-${(r.lost * 100).toFixed(0)}%)` : ''}`);
      await page.close();
    }
    rows.push(`${style.padEnd(7)} ${times.map((t) => t.toFixed(1).padStart(5)).join(' ')}  max ${Math.max(...times).toFixed(1)}s  ${grades.join(' ')}`);
  }
  console.log('first pearl (s) and its grade, seeds 1..:\n' + rows.join('\n'));

  // 3) scripted scenarios: each returns the results reached
  const scenarios = {
    // pouring one can into the middle: giant drop
    giant: () => { H.pour(0.05, 0.05, 4.5); H.toPearl(); __f66.advance(2); },
    // dipping the can in yellow, then pouring: a giant coloured jelly
    jelly: () => { const c = __f66.cups[1]; H.dipAt(c.x, c.y - __f66.can.size * 0.3, 1.2); H.pour(0, 0, 4.5); H.toPearl(); __f66.advance(2); },
    // two cans: far too much water -> the leaf tips and everything spills; push the raised side to right it; rain refills
    spill: () => {
      const f = __f66; H.pour(0.05, 0, 4.5);
      H.dipAt(innerWidth - 60, innerHeight * 0.2, 2.2); H.pour(0.2, 0, 4.5);
      let n = 0; while (f.st.phase !== 'tipped' && n++ < 2400) f.advance(1 / 120);
      const tipped = f.st.phase;
      f.advance(1);
      const [u, v] = [-f.st.spillDir[0] * 0.6, -f.st.spillDir[1] * 0.6], [x, y] = f.toLeafCss(u, v);
      for (let i = 0; i < 4; i++) { f.down(20, x, y); f.advance(0.15); f.up(20); f.advance(0.3); }
      const righted = f.st.phase;
      f.advance(12); H.toPearl(); f.advance(1);
      return { tipped, righted, after: f.st.phase, ending: f.st.ending };
    },
    // a lot of water at one edge, finger holding it there: tips sooner
    edgeTip: () => {
      const f = __f66; H.pour(0.6, 0, 3);
      const [x, y] = f.toLeafCss(0.95, 0); f.setPointer(x, y);
      let n = 0; while (f.st.phase === 'play' && n++ < 1800) f.advance(1 / 120);
      f.setPointer(null); return { phase: f.st.phase, t: n / 120 };
    },
    // shaking the leaf hard: drops fly off into the pond -> a small "poor" pearl
    scatter: () => {
      const f = __f66, W = innerWidth, H2 = innerHeight;
      f.advance(2.5);
      f.advance(5, (t) => { const k = Math.floor(t / 0.09) % 2; f.setPointer(k ? W * 0.97 : W * 0.03, H2 * (0.5 + 0.4 * Math.sin(t * 7))); });
      f.setPointer(null); const lost = f.st.round.lost / f.VREF;
      H.toPearl(); f.advance(1); return { lost, ending: f.st.ending };
    },
    // pink + blue beads -> purple gem
    gem: () => { H.bead(0, -0.3, 0.2); H.bead(2, 0.3, -0.2); H.bead(0, 0.1, 0.3); H.toPearl(); __f66.advance(1); return { ending: __f66.st.ending, col: __f66.largest().col && __f66.largest().col.rgb.map(Math.round) }; },
    // all three colours -> muddy marble
    mud: () => { H.bead(0, -0.3, 0.2); H.bead(1, 0.3, -0.2); H.bead(2, 0.1, 0.3); H.toPearl(); __f66.advance(1); return { ending: __f66.st.ending }; },
    // pearl first, then a colour bead dropped on it -> a ribbon of colour swirls inside
    marble: () => { H.toPearl(); __f66.advance(8); const b = H.big(); const f = __f66; const cp = f.cups[2]; f.down(13, cp.x, cp.y); f.move(13, b[0], b[1] - 0.08 * 0); f.advance(0.2); f.up(13); f.advance(1.0); },
    // steady taps each time the pearl lands -> it bounces higher and higher
    bounce: () => { H.toPearl(); __f66.advance(8); for (let i = 0; i < 7; i++) { H.tapBig(); __f66.advance(0.5); } __f66.advance(1); },
    // mistimed taps (while it is still up) never build up
    bounceMiss: () => { H.toPearl(); __f66.advance(8); let mx = 0, resets = 0, prev = 0; for (let i = 0; i < 10; i++) { H.tapBig(); const k = __f66.largest().combo; if (k < prev) resets++; prev = k; mx = Math.max(mx, k); __f66.advance(0.26); } return { maxCombo: mx, resets }; },
    // long press on the pearl -> squashed flat, then it jumps
    squash: () => { H.toPearl(); __f66.advance(8); const b = H.big(); __f66.down(21, b[0], b[1]); __f66.advance(1.4); const h = b[2].h; __f66.up(21); __f66.advance(0.05); return { flat: h, vz: __f66.largest().vz }; },
    // very fast taps -> the pearl bursts back into little drops
    split: () => { H.toPearl(); __f66.advance(8); for (let i = 0; i < 5; i++) { H.tapBig(); __f66.advance(0.1); } return { n: __f66.drops.length }; },
    // a colour bead into the pond / pouring from an empty can
    pond: () => { H.bead(0, 0, 0, [40, innerHeight * 0.3]); H.bead(2, 0, 0, [innerWidth - 40, 60]); return { inks: true }; },
    dry: () => { H.pour(0.0, 0.0, 4.5); H.pour(-0.3, 0.2, 2.0); },
  };
  const reached = new Set();
  const lines = [];
  for (const [name, fn] of Object.entries(scenarios)) {
    const page = await open(1366, 1024, 4);
    const res = await page.evaluate(`(${fn.toString()})()`);
    const ids = await page.evaluate(() => H.ids());
    ids.forEach((i) => reached.add(i));
    lines.push(`${name.padEnd(10)} -> ${[...new Set(ids)].join(',') || '-'} ${res ? JSON.stringify(res) : ''}`);
    if (!QUICK && ['giant', 'jelly', 'gem', 'mud', 'marble', 'scatter', 'squash'].includes(name)) {
      await page.evaluate(() => __f66.render()); await page.screenshot({ path: `${out}/sc_${name}.png` });
    }
    await page.close();
  }
  console.log('\nscenarios:\n' + lines.join('\n'));
  console.log(`\nresults reached: ${reached.size} -> ${[...reached].sort().join(' ')}`);
  console.log('errors:', errors.length ? errors.join('\n') : 'none');
  console.log('screenshots in', out);
  await browser.close();
})();
