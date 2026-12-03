// f54 藍染め — 余韻：青空の干し場
'use strict';
(function (F) {
  const Y = F.Yard = {};

  Y.layout = function (W, H) {
    const cw = Math.min(W * 0.46, H * 0.36);
    const g = {
      W, H, cw, ch: cw * (1.40 / 1.26),
      cx: W / 2, poleY: H * 0.2, horizon: H * 0.6,
      sin: 0, cos: 1, F: H * 2.6,
    };
    g.cy = g.poleY;
    g.groundY = H * 0.86; // 布の真下の地面（画面座標）
    g.postX = cw * 0.92;
    g.proj = function (x, y, z, o) {
      const s = g.F / (g.F + z);
      o[0] = g.cx + x * s; o[1] = g.cy + y * s; o[2] = s; return o;
    };
    // 地面上の点 (x, z) → 画面
    g.ground = function (x, z, o) {
      const D = H * 1.2, s = D / (D + z);
      o[0] = g.cx + x * s; o[1] = g.horizon + (g.groundY - g.horizon) * s; return o;
    };
    return g;
  };

  function ridge(x, H, base, amp, f, seed) {
    return base - amp * (0.55 * F.fbm(x * f + seed, seed * 0.37, 5) + 0.45 * Math.abs(Math.sin(x * f * 0.9 + seed)));
  }

  Y.buildBackground = function (g, dpr) {
    const W = g.W, H = g.H;
    const c = F.canvas(W * dpr, H * dpr), x = c.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rnd = F.rng(4);
    // 空
    let gr = x.createLinearGradient(0, 0, 0, g.horizon);
    gr.addColorStop(0, '#2f6fbf'); gr.addColorStop(0.45, '#5f98d4'); gr.addColorStop(0.85, '#a9cbe6'); gr.addColorStop(1, '#d6e6ef');
    x.fillStyle = gr; x.fillRect(0, 0, W, g.horizon + 2);
    // 太陽のにじみ（左上）
    const sx = W * 0.12, sy = H * 0.06;
    gr = x.createRadialGradient(sx, sy, 0, sx, sy, Math.max(W, H) * 0.55);
    gr.addColorStop(0, 'rgba(255,252,235,0.85)'); gr.addColorStop(0.08, 'rgba(255,246,215,0.45)'); gr.addColorStop(0.35, 'rgba(255,240,210,0.12)'); gr.addColorStop(1, 'rgba(255,240,210,0)');
    x.fillStyle = gr; x.fillRect(0, 0, W, g.horizon);
    // 遠い山・近い山
    const layers = [
      [g.horizon - H * 0.07, H * 0.12, 1.6 / W, 11, '#9db4c8', '#b7c9d6'],
      [g.horizon - H * 0.025, H * 0.085, 2.4 / W, 23, '#6f8e93', '#86a2a3'],
      [g.horizon + H * 0.005, H * 0.05, 4.0 / W, 37, '#4f6e58', '#5c7c62'],
    ];
    for (const [base, amp, f, seed, c0, c1] of layers) {
      x.beginPath(); x.moveTo(0, H);
      for (let px = 0; px <= W; px += 4) x.lineTo(px, ridge(px, H, base, amp, f * 1.0, seed));
      x.lineTo(W, H); x.closePath();
      gr = x.createLinearGradient(0, base - amp, 0, g.horizon + H * 0.02);
      gr.addColorStop(0, c0); gr.addColorStop(1, c1);
      x.fillStyle = gr; x.fill();
    }
    // 木立
    for (let i = 0; i < 70; i++) {
      const px = rnd() * W, py = g.horizon + H * 0.01 + rnd() * H * 0.01, r = H * (0.008 + rnd() * 0.014);
      x.fillStyle = rnd() < 0.5 ? '#3d5a3a' : '#466645';
      x.beginPath(); x.ellipse(px, py - r * 0.6, r, r * 1.2, 0, 0, 6.283); x.fill();
    }
    // 野原
    gr = x.createLinearGradient(0, g.horizon, 0, H);
    gr.addColorStop(0, '#87a35a'); gr.addColorStop(0.3, '#6f9046'); gr.addColorStop(1, '#4e6f30');
    x.fillStyle = gr; x.fillRect(0, g.horizon + H * 0.012, W, H);
    // 草の質感
    for (let i = 0; i < 2600; i++) {
      const py = g.horizon + H * 0.015 + Math.pow(rnd(), 0.7) * (H - g.horizon);
      const px = rnd() * W, d = (py - g.horizon) / (H - g.horizon);
      const l = (2 + 10 * d) * (H / 1000);
      x.strokeStyle = rnd() < 0.5 ? 'rgba(160,190,100,0.25)' : 'rgba(40,70,25,0.25)';
      x.lineWidth = 0.6 + d;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + (rnd() - 0.4) * l * 0.4, py - l); x.stroke();
    }
    // 物干しの柱の根元の影（柱そのものは雲より手前なので毎フレーム描く）
    for (const s of [-1, 1]) {
      const px = g.cx + s * g.postX, bot = g.groundY + H * 0.01, pw = Math.max(10, g.cw * 0.07);
      x.fillStyle = 'rgba(30,22,14,0.35)';
      x.beginPath(); x.ellipse(px + pw * 0.4, bot, pw * 1.6, pw * 0.35, 0, 0, 6.283); x.fill();
    }
    return c;
  };

  // 雲の絵は、ふくらみが切れないよう周りに余白をとって描く
  const CPX = 0.15, CPY = 0.6;
  Y.buildCloud = function (seed, w, h, s) {
    s = s || 1;
    const c = F.canvas(w * (1 + 2 * CPX) * s, h * (1 + CPY + 0.1) * s), x = c.getContext('2d'), rnd = F.rng(seed);
    x.scale(s, s);
    x.translate(w * CPX, h * CPY);
    const blobs = [];
    for (let i = 0; i < 26; i++) {
      const u = rnd(), px = w * (0.12 + 0.76 * u), r = h * (0.16 + 0.26 * Math.sin(u * Math.PI) * (0.6 + 0.4 * rnd()));
      blobs.push([px, h * 0.72 - r * (0.6 + rnd() * 0.5), r]);
    }
    // 影側
    for (const [px, py, r] of blobs) {
      const gr = x.createRadialGradient(px, py + r * 0.25, 0, px, py + r * 0.25, r);
      gr.addColorStop(0, 'rgba(196,208,224,0.9)'); gr.addColorStop(1, 'rgba(196,208,224,0)');
      x.fillStyle = gr; x.beginPath(); x.arc(px, py + r * 0.25, r, 0, 6.283); x.fill();
    }
    // 日の当たる側
    for (const [px, py, r] of blobs) {
      const gr = x.createRadialGradient(px - r * 0.2, py - r * 0.3, 0, px - r * 0.1, py - r * 0.15, r * 0.9);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.6, 'rgba(250,250,252,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = gr; x.beginPath(); x.arc(px, py, r, 0, 6.283); x.fill();
    }
    return c;
  };

  Y.makeState = function (g) {
    const rnd = F.rng(31), grass = [];
    const n = Math.round(110 * Math.min(1.6, g.W / 800));
    for (let i = 0; i < n; i++) {
      const y = g.H * (0.86 + rnd() * 0.16);
      grass.push({ x: rnd() * g.W, y, h: g.H * (0.03 + rnd() * 0.05) * (0.6 + (y / g.H - 0.86) * 3), ph: rnd() * 6.28, c: rnd() < 0.5 ? '#5f8a3a' : (rnd() < 0.5 ? '#7da24c' : '#46692a'), lean: (rnd() - 0.3) * 0.3 });
    }
    grass.sort((a, b) => a.y - b.y);
    const clouds = [];
    for (let i = 0; i < 4; i++) {
      const cw = g.W * (0.28 + rnd() * 0.2), ch = cw * 0.38;
      clouds.push({ seed: 10 + i * 7, x: rnd() * (g.W + cw) - cw, y: g.H * (0.04 + rnd() * 0.2), w: cw, h: ch, v: g.W * (0.004 + rnd() * 0.006) });
    }
    return { t: 0, grass, clouds, gust: 0, gustDir: 1, gustT: 2 + rnd() * 3, wind: 0, leaves: [], leafT: 0.5, birds: [], birdT: 3 };
  };

  Y.update = function (st, g, dt) {
    st.t += dt;
    st.gustT -= dt;
    if (st.gustT <= 0) { st.gust = Math.max(st.gust, 0.6 + Math.random() * 0.6); st.gustDir = 1; st.gustT = 3 + Math.random() * 5; }
    st.gust *= Math.exp(-dt * 0.7);
    st.wind = 0.45 + 0.25 * Math.sin(st.t * 0.37) + 0.15 * Math.sin(st.t * 1.13 + 1) + st.gust;
    for (const c of st.clouds) {
      c.x += c.v * dt;
      if (c.x - c.w * 0.2 > g.W) c.x = -c.w * 1.2;
    }
    // 風に運ばれる葉
    st.leafT -= dt * (0.4 + st.wind);
    if (st.leafT <= 0 && st.leaves.length < 10) {
      st.leafT = 1.2 + Math.random() * 2.5;
      const s = Math.min(g.W, g.H) * (0.008 + Math.random() * 0.008);
      st.leaves.push({ x: -20, y: g.H * (0.15 + Math.random() * 0.7), vx: 0, vy: 0, a: Math.random() * 6.28, va: (Math.random() - 0.5) * 6, s, ph: Math.random() * 6.28,
        c: ['#8aa04a', '#b5a24a', '#6f8f3a', '#c79a4a'][(Math.random() * 4) | 0] });
    }
    for (let i = st.leaves.length - 1; i >= 0; i--) {
      const l = st.leaves[i];
      const tvx = g.W * (0.05 + 0.16 * st.wind), tvy = Math.sin(st.t * 2.3 + l.ph) * g.H * 0.04 + g.H * 0.012;
      l.vx += (tvx - l.vx) * Math.min(1, dt * 2); l.vy += (tvy - l.vy) * Math.min(1, dt * 2);
      l.x += l.vx * dt; l.y += l.vy * dt; l.a += l.va * dt * (0.5 + st.wind);
      if (l.x > g.W + 30 || l.y > g.H + 30) st.leaves.splice(i, 1);
    }
    // 遠くを渡る鳥
    st.birdT -= dt;
    if (st.birdT <= 0) {
      st.birdT = 14 + Math.random() * 16;
      const n = 2 + ((Math.random() * 3) | 0), y0 = g.H * (0.08 + Math.random() * 0.18), dir = Math.random() < 0.5 ? 1 : -1;
      for (let k = 0; k < n; k++) st.birds.push({ x: dir > 0 ? -30 - k * 40 : g.W + 30 + k * 40, y: y0 + (Math.random() - 0.5) * g.H * 0.04, v: dir * g.W * (0.035 + Math.random() * 0.01), ph: Math.random() * 6.28, s: Math.min(g.W, g.H) * (0.007 + Math.random() * 0.004) });
    }
    for (let i = st.birds.length - 1; i >= 0; i--) {
      const b = st.birds[i]; b.x += b.v * dt; b.y += Math.sin(st.t * 0.8 + b.ph) * 4 * dt;
      if (b.x < -80 || b.x > g.W + 80) st.birds.splice(i, 1);
    }
  };

  Y.drawLeaves = function (ctx, g, st) {
    for (const l of st.leaves) {
      ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.a);
      ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(l.a * 0.7 + l.ph))); // ひらひら
      ctx.fillStyle = l.c;
      ctx.beginPath(); ctx.moveTo(-l.s, 0); ctx.quadraticCurveTo(0, -l.s * 0.55, l.s, 0); ctx.quadraticCurveTo(0, l.s * 0.55, -l.s, 0); ctx.fill();
      ctx.strokeStyle = 'rgba(60,70,30,0.6)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(-l.s, 0); ctx.lineTo(l.s, 0); ctx.stroke();
      ctx.restore();
    }
  };

  Y.drawBirds = function (ctx, g, st) {
    ctx.strokeStyle = 'rgba(40,50,70,0.75)'; ctx.lineCap = 'round';
    for (const b of st.birds) {
      const f = Math.sin(st.t * 9 + b.ph), s = b.s;
      ctx.lineWidth = Math.max(1, s * 0.22);
      ctx.beginPath();
      ctx.moveTo(b.x - s, b.y - f * s * 0.5); ctx.quadraticCurveTo(b.x - s * 0.4, b.y - s * 0.3 - f * s * 0.2, b.x, b.y);
      ctx.quadraticCurveTo(b.x + s * 0.4, b.y - s * 0.3 - f * s * 0.2, b.x + s, b.y - f * s * 0.5);
      ctx.stroke();
    }
  };

  // 雲は1つずつ小さなキャンバス要素にして、背景と手前の層のあいだに置き、CSS で動かす
  // （大きな半透明の絵を毎フレーム描き直さないので軽い）
  Y.mountClouds = function (st, dpr, before) {
    Y.unmountClouds(st);
    for (const c of st.clouds) {
      const cv = Y.buildCloud(c.seed, c.w, c.h, dpr);
      const s = cv.style;
      s.position = 'fixed'; s.left = '0'; s.top = '0'; s.pointerEvents = 'none';
      s.width = (c.w * (1 + 2 * CPX)) + 'px'; s.height = (c.h * (1 + CPY + 0.1)) + 'px';
      s.willChange = 'transform';
      before.parentNode.insertBefore(cv, before);
      c.el = cv; c.tx = null;
    }
  };
  Y.unmountClouds = function (st) {
    if (!st) return;
    for (const c of st.clouds) if (c.el) { c.el.remove(); c.el.width = 1; c.el = null; }
  };
  Y.drawSky = function (ctx, g, st) {
    for (const c of st.clouds) {
      if (!c.el) continue;
      const tx = Math.round((c.x - c.w * CPX) * 4) / 4, ty = Math.round((c.y - c.h * CPY) * 4) / 4;
      if (tx === c.tx) continue;
      c.tx = tx;
      c.el.style.transform = 'translate3d(' + tx + 'px,' + ty + 'px,0)';
    }
  };

  // 物干しの柱（丸太）。雲や鳥より手前
  Y.drawPosts = function (ctx, g) {
    const H = g.H, pw = Math.max(10, g.cw * 0.07);
    const top = g.poleY - g.cw * 0.06, bot = g.groundY + H * 0.01;
    for (const s of [-1, 1]) {
      const px = g.cx + s * g.postX;
      const gr = ctx.createLinearGradient(px - pw / 2, 0, px + pw / 2, 0);
      gr.addColorStop(0, '#8a6e4c'); gr.addColorStop(0.4, '#6b5236'); gr.addColorStop(1, '#3a2b1b');
      ctx.fillStyle = gr; ctx.fillRect(px - pw / 2, top, pw, bot - top);
      // 切り口（上の端）
      ctx.fillStyle = '#9c8260'; ctx.beginPath(); ctx.ellipse(px, top, pw / 2, pw * 0.12, 0, 0, 6.283); ctx.fill();
      ctx.strokeStyle = 'rgba(40,28,16,0.35)'; ctx.lineWidth = 1;
      for (let k = 0; k < 5; k++) {
        const f = (k * 0.618 + (s > 0 ? 0.31 : 0.07)) % 1, xx = px - pw / 2 + (0.08 + 0.84 * f) * pw;
        ctx.beginPath(); ctx.moveTo(xx, top + 5); ctx.lineTo(xx + (f - 0.5) * 3, bot); ctx.stroke();
      }
    }
  };

  Y.drawGrass = function (ctx, g, st) {
    ctx.lineCap = 'round';
    const t = st.t, w = st.wind;
    for (const b of st.grass) {
      const sway = (Math.sin(t * 2.1 + b.ph + b.x * 0.01) * 0.1 + Math.sin(t * 5.3 + b.ph) * 0.03 + w * 0.2) * b.h;
      const bw = Math.max(1.5, b.h * 0.05);
      const tx = b.x + b.lean * b.h + sway, ty = b.y - b.h + Math.abs(sway) * 0.25;
      const mx = b.x + b.lean * b.h * 0.5 + sway * 0.3, my = b.y - b.h * 0.55;
      ctx.fillStyle = b.c;
      ctx.beginPath(); ctx.moveTo(b.x - bw, b.y);
      ctx.quadraticCurveTo(mx - bw * 0.5, my, tx, ty);
      ctx.quadraticCurveTo(mx + bw * 0.5, my, b.x + bw, b.y);
      ctx.closePath(); ctx.fill();
    }
  };

  // 竿（布の上に描く）
  Y.drawPole = function (ctx, g, clothTop) {
    const y = g.poleY, rr = Math.max(4, g.cw * 0.028);
    const x0 = g.cx - g.postX - g.cw * 0.3, x1 = g.cx + g.postX + g.cw * 0.3;
    if (clothTop) {
      ctx.fillStyle = clothTop;
      ctx.fillRect(g.cx - g.cw / 2, y - rr * 1.25, g.cw, rr * 2.4);
    }
    const lg = ctx.createLinearGradient(0, y - rr, 0, y + rr);
    lg.addColorStop(0, '#e3d7a0'); lg.addColorStop(0.4, '#bba868'); lg.addColorStop(1, '#6a5a2c');
    ctx.fillStyle = lg;
    ctx.fillRect(x0, y - rr, x1 - x0, rr * 2);
    if (clothTop) {
      ctx.fillStyle = clothTop;
      ctx.fillRect(g.cx - g.cw / 2, y - rr * 1.15, g.cw, rr * 1.5);
      const sg = ctx.createLinearGradient(0, y - rr * 1.2, 0, y + rr * 0.4);
      sg.addColorStop(0, 'rgba(255,255,255,0.22)'); sg.addColorStop(1, 'rgba(0,0,0,0.2)');
      ctx.fillStyle = sg; ctx.fillRect(g.cx - g.cw / 2, y - rr * 1.15, g.cw, rr * 1.5);
    }
    // 柱に縛った縄
    for (const s of [-1, 1]) {
      const px = g.cx + s * g.postX;
      ctx.strokeStyle = '#9c8458'; ctx.lineWidth = Math.max(1.5, rr * 0.35);
      for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(px - rr * 1.5, y - rr + k * rr * 0.7); ctx.lineTo(px + rr * 1.5, y + rr + k * rr * 0.7); ctx.stroke(); }
    }
    // 節
    ctx.strokeStyle = 'rgba(90,70,30,0.7)'; ctx.lineWidth = Math.max(1, rr * 0.3);
    for (const f of [-0.85, -0.62, 0.62, 0.85]) {
      const px = g.cx + f * (x1 - x0) / 2;
      ctx.beginPath(); ctx.moveTo(px, y - rr); ctx.lineTo(px, y + rr); ctx.stroke();
    }
  };

  // 布の影（太陽は左上の少し奥）
  const G = [0, 0];
  // 布の影：太陽は左上・やや手前。布の真下より少し奥・右に、ふちのぼけた影が落ちる
  Y.drawShadow = function (ctx, g, cloth, alpha) {
    const n = cloth.n, p = cloth.p;
    let x0 = 1e9, x1 = -1e9, zs = 0;
    for (let i = 0; i < n; i++) { const x = p[i * 3]; if (x < x0) x0 = x; if (x > x1) x1 = x; zs += p[i * 3 + 2]; }
    const zm = zs / n;
    const hw = (x1 - x0) * 0.5, cxw = (x0 + x1) * 0.5;
    g.ground(cxw + g.cw * 0.35, zm + g.cw * 0.9, G);
    const sx = G[0], sy = G[1];
    g.ground(cxw + g.cw * 0.35 + hw, zm + g.cw * 0.9, G);
    const rx = Math.abs(G[0] - sx) * 1.05, ry = Math.max(6, rx * 0.12);
    ctx.save();
    ctx.translate(sx, sy); ctx.scale(1, ry / rx);
    const gr = ctx.createRadialGradient(0, 0, rx * 0.25, 0, 0, rx);
    gr.addColorStop(0, 'rgba(26,48,26,' + (0.30 * alpha).toFixed(3) + ')');
    gr.addColorStop(0.7, 'rgba(26,48,26,' + (0.16 * alpha).toFixed(3) + ')');
    gr.addColorStop(1, 'rgba(26,48,26,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, rx, 0, 6.283); ctx.fill();
    ctx.restore();
  };

  // やり直しのしるし（白い布が竿にかかった絵）
  Y.drawRestart = function (ctx, g, a, pulse) {
    if (a <= 0) return;
    const r = Math.max(30, Math.min(g.W, g.H) * 0.05);
    const x = g.W - r * 1.6, y = g.H - r * 1.6;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(20,40,70,0.35)';
    ctx.beginPath(); ctx.arc(x, y, r * (1 + 0.05 * pulse), 0, 6.283); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
    ctx.stroke();
    // 竿
    ctx.strokeStyle = '#e8dcae'; ctx.lineWidth = r * 0.1; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - r * 0.55, y - r * 0.42); ctx.lineTo(x + r * 0.55, y - r * 0.42); ctx.stroke();
    // 白い布
    ctx.fillStyle = '#f6f3ea';
    ctx.beginPath();
    ctx.moveTo(x - r * 0.36, y - r * 0.4);
    ctx.lineTo(x + r * 0.36, y - r * 0.4);
    ctx.quadraticCurveTo(x + r * 0.42, y, x + r * 0.34, y + r * 0.5);
    ctx.quadraticCurveTo(x, y + r * 0.44, x - r * 0.36, y + r * 0.52);
    ctx.quadraticCurveTo(x - r * 0.44, y, x - r * 0.36, y - r * 0.4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(160,150,130,0.5)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x - r * 0.08, y - r * 0.35); ctx.quadraticCurveTo(x - r * 0.12, y + r * 0.1, x - r * 0.06, y + r * 0.45); ctx.stroke();
    ctx.restore();
    return { x, y, r };
  };
})(window.F54);
