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

  // ---------------------------------------------------------------- 仕上がりごとの干し場の様子
  // 大成功：ちょうちょが来て、小鳥が竿にとまり、きらきら。ふつう：小鳥がとまる。いまいち：静かな風だけ
  // まっくろ：布に星がまたたく（夜空みたい）。変な形のまま／お日さま模様：空に虹
  // うずまき：ときどき葉っぱがうずを巻く
  Y.carry = function (from, to) {
    if (!from) return;
    for (const k of ['end', 'endT', 'chimeAt', 'gal', 'bfly', 'perch', 'stars', 'rain', 'rainT', 'whirlT', 'spk', 'spots']) to[k] = from[k];
  };

  Y.setGallery = function (st, works) {
    st.gal = works.slice(-6).map((w) => { const im = new Image(); if (w.img) im.src = w.img; return { im, grade: w.grade, ph: Math.random() * 6.28 }; });
  };

  Y.setEnding = function (st, g, res, cloth, spots) {
    const prev = st.end;
    st.end = res; st.endT = 0; st.chimeAt = prev ? 0.3 : 1.4;
    st.spots = spots || [];
    const nb = res.grade === 2 ? 3 : (res.grade === 1 && st.spots.length ? 1 : 0);
    st.bfly = st.bfly || [];
    const cols = [['#f4d35e', '#e08e2b'], ['#f7f2f0', '#9db4d8'], ['#f0a6c1', '#c95a8a']];
    while (st.bfly.length < nb) {
      const side = Math.random() < 0.5 ? -1 : 1, c = cols[st.bfly.length % 3];
      st.bfly.push({ x: side < 0 ? -40 : g.W + 40, y: g.H * (0.3 + Math.random() * 0.3), vx: 0, vy: 0, ph: Math.random() * 6.28, c0: c[0], c1: c[1], s: Math.min(g.W, g.H) * 0.018, k: -1, rest: 0, t: Math.random() * 2, delay: 1.5 + st.bfly.length * 1.2 });
    }
    if (st.bfly.length > nb) st.bfly.length = nb;
    // 小鳥：ふつう以上はとまって休む。いまいちのときは来て首をかしげ、また飛んでいく
    const newBird = (curious) => ({ x: -30, y: g.H * 0.12, side: Math.random() < 0.5 ? -1 : 1, mode: 'in', t: 0, hop: 0, delay: res.grade === 2 ? 3 : curious ? 3.2 : 5, curious });
    if (res.grade >= 1) {
      if (!st.perch) st.perch = newBird(false);
      else { st.perch.curious = false; if (st.perch.mode === 'out') st.perch.mode = 'in'; }
    } else if (res.type === 'makkuro') st.perch = null;
    else if (!st.perch || !st.perch.curious) st.perch = newBird(true);
    st.stars = [];
    if (res.type === 'makkuro') for (let i = 0; i < 16; i++) st.stars.push({ k: cloth.nx * (2 + ((Math.random() * (cloth.ny - 3)) | 0)) + 1 + ((Math.random() * (cloth.nx - 2)) | 0), ph: Math.random() * 6.28, s: 0.6 + Math.random() * 0.8 });
    st.rain = res.type === 'teru' || res.type === 'taiyo' ? 1 : res.grade === 2 ? 0.45 : 0;
    st.rainT = st.rainT || 0;
    st.whirlT = res.type === 'uzu' ? 3 : -1;
    st.spk = [];
  };

  Y.updateEnding = function (st, g, dt, cloth) {
    if (!st.end) return;
    const prevT = st.endT; st.endT += dt;
    if (prevT < st.chimeAt && st.endT >= st.chimeAt) {
      st.chimeNow = true;
      const b = cloth.bounds(), n = (st.end.grade + 1) * 4;
      for (let i = 0; i < n; i++) st.spk.push({ x: b[0] + Math.random() * (b[2] - b[0]), y: b[1] + Math.random() * (b[3] - b[1]), age: -i * 0.07, life: 0.9, s: 8 + Math.random() * 10 * (st.end.grade + 1) / 2 });
    }
    for (let i = st.spk.length - 1; i >= 0; i--) { st.spk[i].age += dt; if (st.spk[i].age > st.spk[i].life) st.spk.splice(i, 1); }
    st.rainT += (st.rain - st.rainT) * Math.min(1, dt * 0.4);
    // ちょうちょ：布のとまる所（模様の白い所があればそこ）へ
    for (const f of st.bfly) {
      f.t += dt; f.delay -= dt; if (f.delay > 0) continue;
      if (f.k < 0 || f.rest < -2) {
        f.k = st.spots.length && Math.random() < 0.8 ? st.spots[(Math.random() * st.spots.length) | 0] : cloth.nx * (3 + ((Math.random() * (cloth.ny - 5)) | 0)) + 2 + ((Math.random() * (cloth.nx - 4)) | 0);
        f.rest = 0;
      }
      const tx = cloth.sx[f.k], ty = cloth.sy[f.k] - f.s * 0.3;
      const dx = tx - f.x, dy = ty - f.y, d = Math.hypot(dx, dy);
      if (d < 6 && f.rest >= 0) { f.rest += dt; f.x = tx; f.y = ty; if (f.rest > 3 + Math.random() * 0.02) f.rest = -0.0001; }
      else {
        const sp = Math.min(g.W * 0.22, d * 2 + 30);
        f.vx += ((dx / (d || 1)) * sp - f.vx) * Math.min(1, dt * 2); f.vy += ((dy / (d || 1)) * sp - f.vy) * Math.min(1, dt * 2);
        f.x += f.vx * dt + Math.sin(f.t * 7 + f.ph) * 0.8; f.y += f.vy * dt + Math.cos(f.t * 9 + f.ph) * 1.2;
        if (f.rest < 0) { f.rest -= dt; }
      }
    }
    // 小鳥：竿の上にとまる
    const pb = st.perch;
    if (pb) {
      pb.delay -= dt;
      if (pb.delay < 0) {
        pb.t += dt;
        const tx = g.cx + pb.side * (g.cw * 0.5 + (g.postX - g.cw * 0.5) * 0.5), ty = g.poleY - Math.max(4, g.cw * 0.028) - g.cw * 0.03;
        if (pb.mode === 'in') {
          if (pb.x < -20 && pb.side > 0) pb.x = g.W + 30;
          pb.x += (tx - pb.x) * Math.min(1, dt * 1.6); pb.y += (ty - pb.y) * Math.min(1, dt * 1.6) + Math.sin(pb.t * 12) * 0.6;
          if (Math.abs(tx - pb.x) < 2 && Math.abs(ty - pb.y) < 2) { pb.mode = 'sit'; pb.x = tx; pb.y = ty; pb.t = 0; }
        } else if (pb.mode === 'sit') {
          pb.hop = Math.max(0, pb.hop - dt * 3);
          if (Math.random() < dt * (pb.curious ? 0.6 : 0.25)) pb.hop = 1;
          if (pb.curious && pb.t > 4.8) { pb.mode = 'out'; pb.t = 0; }
        } else if (pb.mode === 'out') {
          pb.x += pb.side * g.W * 0.35 * dt; pb.y -= g.H * 0.12 * dt + Math.sin(pb.t * 12) * 0.6;
          if (pb.x < -60 || pb.x > g.W + 60 || pb.y < -60) st.perch = null;
        }
      }
    }
    // うずまき：葉っぱのうず
    if (st.whirlT >= 0) {
      st.whirlT -= dt;
      if (st.whirlT < 0) {
        st.whirlT = 7 + Math.random() * 4;
        const cx = g.cx + g.cw * (Math.random() < 0.5 ? -0.75 : 0.75), cy = g.H * 0.8;
        for (let k = 0; k < 9; k++) {
          const s = Math.min(g.W, g.H) * (0.008 + Math.random() * 0.006);
          st.leaves.push({ x: cx, y: cy, vx: 0, vy: 0, a: Math.random() * 6.28, va: 6, s, ph: Math.random() * 6.28, c: ['#8aa04a', '#b5a24a', '#6f8f3a', '#c79a4a'][k % 4], w: { cx, cy, a: k / 9 * 6.283, r: g.H * 0.02, t: 0 } });
        }
      }
      for (const l of st.leaves) {
        if (!l.w) continue;
        const w = l.w; w.t += dt; w.a += dt * 5; w.r += dt * g.H * 0.04; w.cy -= dt * g.H * 0.08;
        l.x = w.cx + Math.cos(w.a) * w.r; l.y = w.cy + Math.sin(w.a) * w.r * 0.45;
        if (w.t > 2.6) { l.vx = -Math.sin(w.a) * 80; l.vy = 0; l.w = null; }
      }
    }
  };

  // 触ったもの：ちょうちょは舞い上がり、小鳥はぴょんと跳ねる
  Y.poke = function (st, x, y) {
    for (const f of st.bfly || []) if (Math.hypot(f.x - x, f.y - y) < 60) { f.rest = -0.001; f.vy -= 260; f.vx += (f.x - x) * 4; f.k = -1; }
    const pb = st.perch; if (pb && pb.mode === 'sit' && Math.hypot(pb.x - x, pb.y - y) < 60) pb.hop = 1.5;
  };

  Y.drawRainbow = function (ctx, g, st) {
    const a = st.rainT || 0; if (a < 0.01) return;
    const cx = g.W * 0.62, cy = g.horizon + g.H * 0.12, r0 = Math.max(g.W, g.H) * 0.5;
    const cols = ['255,80,80', '255,170,60', '255,235,90', '110,210,110', '90,160,240', '150,110,220'];
    ctx.lineWidth = r0 * 0.025;
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = 'rgba(' + cols[i] + ',' + (0.22 * a).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(cx, cy, r0 - i * r0 * 0.025, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    }
  };

  // これまでの作品：遠くの物干しに小さく並ぶ
  Y.drawGallery = function (ctx, g, st, time) {
    const gal = st.gal; if (!gal || !gal.length) return;
    const fr = [0.05, 0.13, 0.21, 0.79, 0.87, 0.95];
    const w = Math.min(g.W, g.H) * 0.048, h = w * 1.1, ly = g.horizon - g.H * 0.075;
    // 物干し（左右ふたつ）
    ctx.strokeStyle = 'rgba(70,60,45,0.75)'; ctx.lineWidth = 1.5;
    for (const [a, b] of [[0.01, 0.25], [0.75, 0.99]]) {
      ctx.beginPath(); ctx.moveTo(g.W * a, ly); ctx.lineTo(g.W * b, ly); ctx.stroke();
      for (const e of [a, b]) { ctx.fillStyle = '#5b4a33'; ctx.fillRect(g.W * e - 1.5, ly - 3, 3, g.horizon + g.H * 0.012 - ly + 3); }
    }
    for (let i = 0; i < gal.length; i++) {
      const it = gal[gal.length - 1 - i], x = g.W * fr[i];
      ctx.save(); ctx.translate(x, ly);
      ctx.transform(1, 0, Math.sin(time * 1.3 + it.ph) * 0.12, 1, 0, 0);
      if (it.im.complete && it.im.naturalWidth) ctx.drawImage(it.im, -w / 2, 0, w, h);
      else { ctx.fillStyle = '#d8d4c8'; ctx.fillRect(-w / 2, 0, w, h); }
      const sg = ctx.createLinearGradient(0, 0, 0, h);
      sg.addColorStop(0, 'rgba(0,0,0,0.25)'); sg.addColorStop(0.2, 'rgba(0,0,0,0)'); sg.addColorStop(1, 'rgba(0,0,0,0.12)');
      ctx.fillStyle = sg; ctx.fillRect(-w / 2, 0, w, h);
      ctx.restore();
      if (it.grade === 2) {
        const a = 0.5 + 0.5 * Math.sin(time * 3 + it.ph);
        ctx.fillStyle = 'rgba(255,250,210,' + (0.75 * a).toFixed(3) + ')';
        star(ctx, x + w * 0.45, ly - 4, 4 + 2 * a);
      }
    }
  };
  function star(ctx, x, y, s) {
    ctx.beginPath();
    for (let k = 0; k < 8; k++) { const r = k % 2 ? s * 0.3 : s, an = k * Math.PI / 4; if (!k) ctx.moveTo(x + Math.cos(an) * r, y + Math.sin(an) * r); else ctx.lineTo(x + Math.cos(an) * r, y + Math.sin(an) * r); }
    ctx.closePath(); ctx.fill();
  }

  // まっくろな布にまたたく星
  Y.drawStars = function (ctx, g, st, cloth, time) {
    if (st.stars && st.stars.length) {
      for (const s of st.stars) {
        const a = 0.5 + 0.5 * Math.sin(time * 2.2 + s.ph);
        ctx.fillStyle = 'rgba(255,248,215,' + (0.85 * a).toFixed(3) + ')';
        star(ctx, cloth.sx[s.k], cloth.sy[s.k], (3 + 4 * a) * s.s * Math.min(g.W, g.H) / 900);
      }
    }
    for (const q of st.spk || []) {
      if (q.age < 0) continue;
      const t = q.age / q.life, a = Math.sin(t * Math.PI);
      ctx.fillStyle = 'rgba(255,252,225,' + (0.9 * a).toFixed(3) + ')';
      star(ctx, q.x, q.y - t * 20, q.s * (0.5 + t));
    }
  };

  Y.drawVisitors = function (ctx, g, st, cloth, time) {
    // 小鳥（すずめのような丸い鳥）
    const pb = st.perch;
    if (pb && pb.delay < 0) {
      const s = Math.max(8, g.cw * 0.045), x = pb.x, y = pb.y - Math.sin(Math.min(1, pb.hop) * Math.PI) * s * 0.8;
      const fl = pb.mode !== 'sit' ? Math.sin(pb.t * 22) : 0;
      // いまいちのとき：首をかしげる（からだごと小さく傾ける）
      const tilt = pb.curious && pb.mode === 'sit' ? Math.sin(pb.t * 2.4) * 0.32 * Math.min(1, pb.t * 2) : 0;
      ctx.save(); ctx.translate(x, y); ctx.scale(pb.side > 0 ? -1 : 1, 1); ctx.rotate(tilt);
      ctx.fillStyle = '#7a5434'; ctx.beginPath(); ctx.moveTo(s * 0.7, -s * 0.2); ctx.lineTo(s * 1.4, -s * 0.5); ctx.lineTo(s * 1.35, -s * 0.05); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8b6440'; ctx.beginPath(); ctx.ellipse(0, -s * 0.45, s * 0.85, s * 0.6, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#efe2c8'; ctx.beginPath(); ctx.ellipse(-s * 0.15, -s * 0.25, s * 0.55, s * 0.35, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#6e4a2c'; ctx.beginPath(); ctx.ellipse(s * 0.2, -s * 0.55 - fl * s * 0.4, s * 0.5, s * 0.28, -0.3 - fl * 0.6, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#9a7048'; ctx.beginPath(); ctx.arc(-s * 0.6, -s * 0.85, s * 0.42, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#f1e6cf'; ctx.beginPath(); ctx.arc(-s * 0.72, -s * 0.72, s * 0.2, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#1d1610'; ctx.beginPath(); ctx.arc(-s * 0.72, -s * 0.92, s * 0.08, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#e0a23c'; ctx.beginPath(); ctx.moveTo(-s * 0.98, -s * 0.86); ctx.lineTo(-s * 1.22, -s * 0.8); ctx.lineTo(-s * 0.98, -s * 0.74); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#a4733c'; ctx.lineWidth = Math.max(1, s * 0.08);
      ctx.beginPath(); ctx.moveTo(-s * 0.1, -s * 0.02); ctx.lineTo(-s * 0.1, s * 0.12); ctx.moveTo(s * 0.15, -s * 0.02); ctx.lineTo(s * 0.15, s * 0.12); ctx.stroke();
      ctx.restore();
    }
    // ちょうちょ
    for (const f of st.bfly || []) {
      if (f.delay > 0) continue;
      const flap = f.rest > 0 ? 0.55 + 0.45 * Math.abs(Math.sin(f.t * 2.5)) : Math.abs(Math.sin(f.t * 14 + f.ph));
      const s = f.s;
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(Math.sin(f.t * 3 + f.ph) * 0.2);
      for (const sd of [-1, 1]) {
        ctx.save(); ctx.scale(sd * (0.25 + 0.75 * flap), 1);
        ctx.fillStyle = f.c0; ctx.strokeStyle = f.c1; ctx.lineWidth = Math.max(1, s * 0.12);
        ctx.beginPath(); ctx.ellipse(s * 0.75, -s * 0.45, s * 0.8, s * 0.6, -0.5, 0, 6.283); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(s * 0.55, s * 0.45, s * 0.5, s * 0.42, 0.5, 0, 6.283); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = '#3a2f28'; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.12, s * 0.65, 0, 0, 6.283); ctx.fill();
      ctx.strokeStyle = '#3a2f28'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -s * 0.6); ctx.lineTo(-s * 0.3, -s * 1.1); ctx.moveTo(0, -s * 0.6); ctx.lineTo(s * 0.3, -s * 1.1); ctx.stroke();
      ctx.restore();
    }
  };
})(window.F54);
