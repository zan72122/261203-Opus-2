/* f70 金継ぎ — 仕上がりごとの余韻（色のテーマ・特徴で演出が変わる）・星・棚（保存）
   テーマ: kin 金 / gin 銀 / momo 桃 / sora 空 / midori 緑 / niji 虹 / mix 二色 */
(function () {
  'use strict';
  const F = window.F70;
  const TAU = Math.PI * 2;
  const E = (F.End = {});
  const KEY = 'f70-kintsugi-shelf-v1';
  const THEMES = ['kin', 'gin', 'momo', 'sora', 'midori', 'niji', 'mix'];
  let parts = [], nextFx = 0, nextBadge = 0, badgeI = 0, twinPath = null;

  // ---------------- 保存（棚） ----------------
  E.load = function () {
    try {
      const o = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (o && Array.isArray(o.list)) return o;
    } catch (e) { /* 読めなければ空 */ }
    return { list: [], n: 0 };
  };
  E.save = function (res) {
    const G = F.G;
    const o = E.load();
    const b = (res.thick ? 1 : 0) | (res.prints ? 2 : 0) | (res.doodle ? 4 : 0) | (res.drips ? 8 : 0) |
      (res.sparse ? 16 : 0) | (res.dull ? 32 : 0) | (res.worn ? 64 : 0) | (res.spills ? 128 : 0);
    o.list.unshift({ p: G.pal, tp: G.yobi ? G.twinPal : -1, th: res.theme, c: res.cols, g: res.grade, b, s: G.seed % 1000 });
    o.list = o.list.slice(0, 10);
    o.n = (o.n || 0) + 1;
    try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* 保存できなくても遊べる */ }
    G.shelf = o;
    G.shelfT = G.t;
  };

  // ---------------- 余韻の始まり ----------------
  E.start = function (res) {
    const G = F.G;
    parts = [];
    nextFx = G.t + 0.6;
    nextBadge = G.t + 1.2;
    badgeI = 0;
    twinPath = null;
    if (G.yobi) {
      twinPath = new Path2D();
      G.yobi.poly.forEach((p, i) => {
        const r = Math.hypot(p[0], p[1]), s = r > 0.99 ? 0.99 / r : 1;
        if (i) twinPath.lineTo(p[0] * s, p[1] * s); else twinPath.moveTo(p[0] * s, p[1] * s);
      });
      twinPath.closePath();
    }
    // 光の色（テーマで変わる）
    const C = F.Look.COLORS;
    G.beamCol = res.theme === 'gin' ? [215, 228, 255] : res.theme === 'kin' ? [255, 232, 192]
      : res.theme === 'niji' ? [255, 240, 230] : C[res.cols[0]].glow.map((v, i) => v * 0.45 + [255, 232, 192][i] * 0.55);
  };

  E.update = function (dt) {
    const G = F.G, res = G.result;
    if (!res) return;
    const now = G.t, R0 = G.R0, W = F.V.W, H = F.V.H;
    if (G.phase === 'after' && now > nextFx) {
      const th = res.theme;
      if (th === 'momo') {
        nextFx = now + 0.22;
        parts.push({ k: 'petal', x: Math.random() * W, y: -20, vx: 12 + Math.random() * 20, vy: 30 + Math.random() * 25, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 2, s: 7 + Math.random() * 6, life: 12 });
      } else if (th === 'sora') {
        nextFx = now + 0.3;
        const a = Math.random() * TAU, r = Math.random() * 0.8;
        parts.push({ k: 'bubble', x: G.bc.x + Math.cos(a) * r * R0, y: G.bc.y + Math.sin(a) * r * R0, vx: 0, vy: -18 - Math.random() * 20, ph: Math.random() * TAU, s: 4 + Math.random() * 8, life: 5 });
        if (Math.random() < 0.25) parts.push({ k: 'ring', x: G.bc.x + Math.cos(a) * r * R0 * 0.6, y: G.bc.y + Math.sin(a) * r * R0 * 0.6, s: 0, life: 1.6, max: 1.6 });
      } else if (th === 'midori') {
        nextFx = now + 0.4;
        parts.push({ k: 'leaf', x: -20, y: Math.random() * H * 0.8, vx: 30 + Math.random() * 25, vy: 6 + Math.random() * 10, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 2.5, s: 9 + Math.random() * 6, life: 14 });
      } else if (th === 'gin') {
        nextFx = now + 0.25;
        parts.push({ k: 'twinkle', x: Math.random() * W, y: Math.random() * H, s: 6 + Math.random() * 10, life: 1.4, max: 1.4 });
      } else if (th === 'niji' || th === 'mix') {
        nextFx = now + 0.35;
        const cols = res.cols;
        const a = Math.random() * TAU, r = (1.15 + Math.random() * 0.5) * R0;
        F.fx.burstStars(G.bc.x + Math.cos(a) * r, G.bc.y + Math.sin(a) * r, 2, cols[Math.floor(Math.random() * cols.length)]);
      } else {
        nextFx = now + (res.grade >= 3 ? 0.9 : 2.5);
        if (res.grade >= 3) {
          // 大成功の金：まわりで小さな花火
          const a = Math.random() * TAU, r = (1.25 + Math.random() * 0.4) * R0;
          F.fx.burstStars(G.bc.x + Math.cos(a) * r, G.bc.y + Math.sin(a) * r, 6);
        }
      }
    }
    // 特徴ごとのきらめき
    if (G.phase === 'after' && now > nextBadge) {
      nextBadge = now + 0.45;
      badgeTwinkle();
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      if (p.life <= 0 || p.y > H + 30 || p.x > W + 30 || p.y < -60) { parts.splice(i, 1); continue; }
      if (p.k === 'petal' || p.k === 'leaf') {
        p.x += (p.vx + Math.sin(now * 1.3 + p.rot) * 14) * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      } else if (p.k === 'bubble') {
        p.x += Math.sin(now * 2 + p.ph) * 10 * dt; p.y += p.vy * dt;
      }
    }
  };

  function badgeTwinkle() {
    const G = F.G, res = G.result, R0 = G.R0, K = F.K;
    const kinds = [];
    if (res.prints) kinds.push('prints');
    if (res.drips) kinds.push('drips');
    if (res.doodle) kinds.push('doodle');
    if (res.spills) kinds.push('spills');
    if (!kinds.length) return;
    const k = kinds[badgeI++ % kinds.length];
    const at = (x, y, n, col) => F.fx.burstStars(G.bc.x + x * R0, G.bc.y + y * R0, n, col);
    if (k === 'prints' || k === 'drips') {
      const list = (k === 'prints' ? G.prints : G.drips).filter((m) => m.gold >= K.G_MIN);
      if (list.length) { const m = list[Math.floor(Math.random() * list.length)]; at(m.x, m.y, 2, m.col); F.Audio.glint(); }
    } else if (k === 'doodle') {
      const d = G.doodles.filter((s) => s.n > 2);
      if (d.length) {
        const s = d[Math.floor(Math.random() * d.length)];
        const i = Math.floor(((G.t * 0.7) % 1) * (s.n - 1));
        if (s.gold[i] >= K.G_MIN) at(s.xy[2 * i], s.xy[2 * i + 1], 2, s.col[i]);
      }
    } else if (k === 'spills' && G.spills.length) {
      const m = G.spills[Math.floor(Math.random() * G.spills.length)];
      at(m.x + (Math.random() - 0.5) * m.r, m.y + (Math.random() - 0.5) * m.r, 1, m.col);
    }
  }

  // ---------------- 描画：器の後ろ（虹） ----------------
  E.drawBack = function (ctx) {
    const G = F.G, res = G.result;
    if (!res || res.theme !== 'niji' || (G.phase !== 'after' && G.phase !== 'outro')) return;
    const a = Math.min(1, G.pt / 2) * 0.32;
    const R0 = G.R0;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineWidth = R0 * 0.09;
    const cols = F.Look.COLORS;
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = F.Look.css(cols[5 + i].base, a);
      ctx.beginPath();
      ctx.arc(G.bc.x, G.bc.y + R0 * 0.35, R0 * (1.75 - i * 0.085), Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
    }
    ctx.restore();
  };

  // ---------------- 描画：器の上（花びら・泡・葉、呼び継ぎのかけらの縁） ----------------
  E.drawFront = function (ctx) {
    const G = F.G, res = G.result;
    if (!res) return;
    const now = G.t, R0 = G.R0;
    if (twinPath && (G.phase === 'after' || G.phase === 'flash')) {
      ctx.save();
      ctx.translate(G.bc.x, G.bc.y);
      ctx.scale(R0, R0);
      ctx.globalCompositeOperation = 'lighter';
      const q = 0.5 + 0.5 * Math.sin(now * 2.2);
      ctx.strokeStyle = `rgba(255,236,190,${0.12 + 0.18 * q})`;
      ctx.lineWidth = 0.02;
      ctx.lineJoin = 'round';
      ctx.stroke(twinPath);
      ctx.restore();
    }
    for (const p of parts) {
      if (p.k === 'petal') {
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.globalAlpha = Math.min(1, p.life);
        ctx.fillStyle = '#f6b8cf';
        ctx.beginPath();
        ctx.moveTo(0, -p.s);
        ctx.quadraticCurveTo(p.s * 0.9, -p.s * 0.2, 0, p.s);
        ctx.quadraticCurveTo(-p.s * 0.9, -p.s * 0.2, 0, -p.s);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,230,240,0.7)';
        ctx.beginPath(); ctx.ellipse(-p.s * 0.15, -p.s * 0.2, p.s * 0.2, p.s * 0.45, 0, 0, TAU); ctx.fill();
        ctx.restore();
      } else if (p.k === 'leaf') {
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.globalAlpha = Math.min(1, p.life);
        ctx.fillStyle = '#6fb46a';
        ctx.beginPath(); ctx.ellipse(0, 0, p.s, p.s * 0.45, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(230,255,220,0.7)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(-p.s, 0); ctx.lineTo(p.s, 0); ctx.stroke();
        ctx.restore();
      } else if (p.k === 'bubble') {
        ctx.globalAlpha = Math.min(1, p.life) * 0.8;
        ctx.strokeStyle = 'rgba(200,235,255,0.85)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, TAU); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.beginPath(); ctx.arc(p.x - p.s * 0.35, p.y - p.s * 0.35, p.s * 0.25, 0, TAU); ctx.fill();
      } else if (p.k === 'ring') {
        const q = 1 - p.life / p.max;
        ctx.globalAlpha = (1 - q) * 0.6;
        ctx.strokeStyle = 'rgba(190,225,255,1)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, R0 * 0.08 + q * R0 * 0.35, (R0 * 0.08 + q * R0 * 0.35) * 0.8, 0, 0, TAU); ctx.stroke();
      } else if (p.k === 'twinkle') {
        const q = p.life / p.max;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.sin(Math.PI * q) * 0.8;
        ctx.drawImage(F.SPR.star, p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.globalAlpha = 1;
    }
  };

  // ---------------- 描画：画面（星と棚） ----------------
  function starPath(ctx, x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
      if (i) ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
  }
  E.drawScreen = function (ctx) {
    const G = F.G, res = G.result;
    if (!res || G.phase !== 'after') return;
    const W = F.V.W, H = F.V.H, now = G.t;
    // 星（出来ばえ）：もらった数だけ出る。空の枠は描かない
    const n = res.grade;
    const big = n >= 3 ? 30 : 26;
    for (let i = 0; i < n; i++) {
      const t0 = 0.4 + i * 0.5;
      const q = (G.pt - t0) / 0.45;
      if (q <= 0) continue;
      if (!G.starSnd[i]) { G.starSnd[i] = true; F.Audio.star(i); }
      const pop = q < 1 ? 1 + 0.35 * Math.sin(Math.PI * q) : 1;
      const x = W / 2 + (i - (n - 1) / 2) * big * 2.6, y = 50 + Math.sin(now * 2 + i) * 3;
      const r = big * pop * Math.min(1, q * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      starPath(ctx, x + 3, y + 4, r); ctx.fill();
      const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
      const C = F.Look.COLORS[res.cols[i % res.cols.length] === 5 ? 5 + i * 2 : res.cols[i % res.cols.length]];
      for (const [o, c] of C.stops) g.addColorStop(o, c);
      ctx.fillStyle = g;
      starPath(ctx, x, y, r); ctx.fill();
      ctx.strokeStyle = 'rgba(255,250,225,0.8)'; ctx.lineWidth = 2;
      ctx.stroke();
    }
    drawShelf(ctx, W, H, now);
  };

  // 棚：これまでに直した器（新しい順）
  function drawShelf(ctx, W, H, now) {
    const G = F.G, o = G.shelf;
    if (!o || !o.list.length) return;
    const a = Math.min(1, (G.pt - 1.5) / 0.8);
    if (a <= 0) return;
    const r = 17, gap = 46, n = o.list.length;
    const x0 = 24, y = H - 56;
    ctx.save();
    ctx.globalAlpha = a;
    // 板
    const pw = n * gap + 16;
    const g = ctx.createLinearGradient(0, y + r * 0.6, 0, y + r * 0.6 + 12);
    g.addColorStop(0, '#8a5a32'); g.addColorStop(1, '#4a2c16');
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x0 - 8 + 3, y + r * 0.6 + 4, pw, 12);
    ctx.fillStyle = g;
    ctx.fillRect(x0 - 8, y + r * 0.6, pw, 10);
    o.list.forEach((e, i) => {
      const x = x0 + r + i * gap;
      let s = 1;
      if (i === 0 && G.shelfT !== undefined) {
        const q = (G.pt - 1.8) / 0.5;
        s = q <= 0 ? 0 : q < 1 ? 1 + 0.4 * Math.sin(Math.PI * q) : 1;
      }
      if (s > 0) miniBowl(ctx, x, y - 2, r * s, e, i, now);
    });
    ctx.restore();
  }

  function miniBowl(ctx, x, y, r, e, idx, now) {
    const pal = F.PALETTES[e.p % F.PALETTES.length];
    const C = F.Look.COLORS;
    const css = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(x + 2, y + r * 0.85, r * 0.95, r * 0.3, 0, 0, TAU); ctx.fill();
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
    g.addColorStop(0, css(pal.thin)); g.addColorStop(0.6, css(pal.mid)); g.addColorStop(1, css(pal.deep));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = css(pal.rim); ctx.lineWidth = 1.5; ctx.stroke();
    if (e.tp >= 0) {
      const tp = F.TWIN_PALETTES[e.tp % F.TWIN_PALETTES.length];
      ctx.fillStyle = css(tp.mid);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r * 0.96, 0.3 + e.s, 1.3 + e.s); ctx.closePath(); ctx.fill();
    }
    // 継ぎ目
    const rnd = F.mulberry(e.s * 13 + 7);
    const nL = 4;
    ctx.lineCap = 'round';
    for (let i = 0; i < nL; i++) {
      const a = (i / nL) * TAU + rnd() * 0.8;
      const ci = e.c[i % e.c.length];
      const cc = C[ci === 5 ? 5 + i : ci].base;
      // くすんだ器は、にごった色で
      ctx.strokeStyle = e.b & 32 ? `rgb(${(cc[0] * 0.55 + 50) | 0},${(cc[1] * 0.5 + 40) | 0},${(cc[2] * 0.45 + 30) | 0})` : css(cc);
      ctx.lineWidth = e.b & 1 ? 2.8 : 1.5;
      ctx.setLineDash(e.b & 16 ? [1.5, 2.5] : []);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 1; k <= 3; k++) {
        const rr = (k / 3) * r * 0.95, aa = a + (rnd() - 0.5) * 0.5;
        ctx.lineTo(x + Math.cos(aa) * rr, y + Math.sin(aa) * rr);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (e.b & 4) { // 落書き
      ctx.strokeStyle = css(C[e.c[0] === 5 ? 6 : e.c[0]].base); ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.arc(x + r * 0.35, y - r * 0.3, r * 0.22, 0, TAU * 0.8); ctx.stroke();
    }
    if (e.b & 2) { // 指紋
      ctx.strokeStyle = css(C[e.c[0] === 5 ? 7 : e.c[0]].base); ctx.lineWidth = 0.8;
      for (let k = 1; k <= 3; k++) { ctx.beginPath(); ctx.ellipse(x - r * 0.4, y + r * 0.35, k * 1.5, k * 1.8, 0, 0, TAU); ctx.stroke(); }
    }
    // 星（小さな点）
    for (let i = 0; i < e.g; i++) {
      ctx.fillStyle = '#f4d47a';
      starPath(ctx, x + (i - (e.g - 1) / 2) * 9, y + r + 15, 4);
      ctx.fill();
    }
    if (idx === 0) {
      const ga = ctx.globalAlpha;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = ga * (0.3 + 0.2 * Math.sin(now * 3));
      ctx.drawImage(F.SPR.glow, x - r * 1.6, y - r * 1.6, r * 3.2, r * 3.2);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = ga;
    }
  }

  E.THEMES = THEMES;
})();
