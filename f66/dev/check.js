// Headless check for f66 (not loaded by the game).
// usage: node f66/dev/check.js [outDir]
//  - screenshots of each scene (start / tilt / middle / pearl / afterglow) on iPad Pro sizes
//  - time until the pearl moment for several seeds and input styles (must be < 60 s)
//  - console / page errors
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const out = path.resolve(process.argv[2] || 'f66-check');
fs.mkdirSync(out, { recursive: true });
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const open = async (w, h, seed) => {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`${URL}?q=1&seed=${seed}`);
    await page.waitForFunction(() => window.__f66 && window.__f66.drops.length > 0);
    await page.evaluate(() => { window.__f66.paused = true; window.__f66.st.fade = 0; });
    return page;
  };

  // 1) scenes
  for (const [w, h, tag] of [[1366, 1024, 'land'], [1024, 1366, 'port']]) {
    const page = await open(w, h, 3);
    const snap = async (name) => { await page.evaluate(() => __f66.render()); await page.screenshot({ path: `${out}/${tag}_${name}.png` }); };
    await snap('1start');
    await page.evaluate(([w, h]) => { __f66.setPointer(w * 0.9, h * 0.55); __f66.advance(0.9); }, [w, h]);
    await snap('2tilt');
    await page.evaluate(([w, h]) => {
      const f = __f66; let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; let nx = 0, x = 0, y = 0;
      f.advance(9, (t) => { if (t > nx) { nx = t + 0.8 + r(); if (r() < 0.7) { x = r() * w; y = r() * h; } else x = -1; } if (x < 0) f.setPointer(null); else f.setPointer(x, y); });
      f.setPointer(null);
    }, [w, h]);
    await snap('3middle');
    await page.evaluate(() => { const f = __f66; let n = 0; while (f.st.phase === 'play' && n++ < 8000) f.advance(1 / 120); f.advance(1.2); });
    await snap('4pearl');
    await page.evaluate(() => __f66.advance(12));
    await snap('5after');
    await page.close();
  }

  // 2) timing of the pearl moment
  const styles = ['idle', 'random', 'circle', 'tapper'];
  const rows = [];
  for (const style of styles) {
    const times = [];
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const page = await open(1366, 1024, seed);
      const t = await page.evaluate((style) => {
        const f = __f66, W = innerWidth, H = innerHeight;
        let s = 12345; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; let nx = 0, x = 0, y = 0;
        f.advance(65, (t) => {
          if (f.st.phase !== 'play') { f.setPointer(null); return; }
          if (style === 'circle') f.setPointer(W / 2 + Math.cos(t * 1.3) * W * 0.3, H / 2 + Math.sin(t * 1.3) * H * 0.3);
          else if (style === 'random') { if (t > nx) { nx = t + 0.6 + r() * 1.2; if (r() < 0.6) { x = r() * W; y = r() * H; } else x = -1; } if (x < 0) f.setPointer(null); else f.setPointer(x, y); }
          else if (style === 'tapper') { if (t > nx) { nx = t + 0.8; f.tap(r() * W, r() * H); } }
        });
        return f.st.pearlAt;
      }, style);
      times.push(t);
      await page.close();
    }
    rows.push(`${style.padEnd(7)} ${times.map((t) => t.toFixed(1).padStart(5)).join(' ')}  max ${Math.max(...times).toFixed(1)}s`);
  }
  console.log('pearl moment (s) for seeds 1..6:\n' + rows.join('\n'));
  console.log('errors:', errors.length ? errors.join('\n') : 'none');
  console.log('screenshots in', out);
  await browser.close();
})();
