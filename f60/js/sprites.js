'use strict';
// オフスクリーンに一度だけ描くスプライト群（背景・フェルト玉・泡など）
F60.S = (function () {
  const M = F60.U;
  const { clamp, lerp, smooth, rng, mix, mul, lighten, css, saturate, canvas, TAU } = M;

  // 光源（画面座標：x右, y下, z手前）
  const L = (function () { const v = [-0.48, -0.62, 0.62]; const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; })();
  const Hv = (function () { const v = [L[0], L[1], L[2] + 1]; const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; })();

  // ---------------------------------------------------------------- 木のテーブル
  function drawWood(ctx, x0, y0, w, h, U, seed, opt) {
    opt = opt || {};
    const r = rng(seed);
    const nz = M.noise2(seed + 11);
    const base = opt.base || [188, 140, 92];
    const ph = (opt.plank || 21) * U;
    ctx.save();
    ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
    let py = y0 - r() * ph * 0.7;
    let pi = 0;
    while (py < y0 + h) {
      const tone = 0.9 + r() * 0.16;
      const pc = mul(saturate(base, 0.9 + r() * 0.25), tone);
      ctx.fillStyle = css(pc); ctx.fillRect(x0, py, w, ph);
      // 板ごとの濃淡（長手方向のゆらぎ）
      for (let k = 0; k < 4; k++) {
        const gx = x0 + r() * w, gw = w * (0.3 + r() * 0.6);
        const g = ctx.createLinearGradient(gx - gw / 2, 0, gx + gw / 2, 0);
        const cc = r() < 0.5 ? [255, 225, 185] : [70, 40, 15];
        g.addColorStop(0, css(cc, 0)); g.addColorStop(0.5, css(cc, 0.05 + r() * 0.05)); g.addColorStop(1, css(cc, 0));
        ctx.fillStyle = g; ctx.fillRect(x0, py, w, ph);
      }
      // 木目線
      const lines = Math.floor(ph / (0.42 * U));
      const off = r() * 1000;
      const step = Math.max(6, U * 0.9);
      for (let j = 0; j < lines; j++) {
        const yy = py + ((j + r() * 0.8) / lines) * ph;
        const dark = r() < 0.78;
        ctx.strokeStyle = dark ? css(mul(pc, 0.55 + r() * 0.25), 0.08 + r() * 0.2) : css(lighten(pc, 0.3), 0.06 + r() * 0.1);
        ctx.lineWidth = 0.35 + r() * r() * 2.4;
        ctx.beginPath();
        const amp = U * (1.2 + r() * 1.5), jit = r() * 100;
        for (let x = x0 - step; x <= x0 + w + step; x += step) {
          const y = yy + (nz(x * 0.0035 + off, j * 0.06 + pi * 3) - 0.5) * amp * 2 + (nz(x * 0.02 + jit, j) - 0.5) * U * 0.25;
          if (x === x0 - step) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      // 導管（細かい点線）
      ctx.fillStyle = css(mul(pc, 0.45), 0.18);
      const pores = Math.floor(w * ph / (U * U * 1.6));
      for (let k = 0; k < pores; k++) {
        const px = x0 + r() * w, pyy = py + r() * ph;
        ctx.fillRect(px, pyy, 1 + r() * U * 0.5, 0.6 + r() * 0.5);
      }
      // 板の継ぎ目
      ctx.fillStyle = 'rgba(40,22,8,0.55)'; ctx.fillRect(x0, py + ph - 1.6, w, 1.6);
      ctx.fillStyle = 'rgba(255,235,205,0.12)'; ctx.fillRect(x0, py + ph, w, 1);
      py += ph; pi++;
    }
    // ニス光沢＋周辺減光
    const W = x0 + w, H = y0 + h;
    let g = ctx.createRadialGradient(x0 + w * 0.3, y0 + h * 0.2, 0, x0 + w * 0.3, y0 + h * 0.2, Math.max(w, h) * 0.8);
    g.addColorStop(0, 'rgba(255,240,215,0.10)'); g.addColorStop(1, 'rgba(255,240,215,0)');
    ctx.fillStyle = g; ctx.fillRect(x0, y0, w, h);
    g = ctx.createRadialGradient(x0 + w / 2, y0 + h / 2, Math.min(w, h) * 0.35, x0 + w / 2, y0 + h / 2, Math.hypot(w, h) * 0.62);
    g.addColorStop(0, 'rgba(30,15,5,0)'); g.addColorStop(1, 'rgba(30,15,5,0.38)');
    ctx.fillStyle = g; ctx.fillRect(x0, y0, W - x0, H - y0);
    ctx.restore();
  }

  // ---------------------------------------------------------------- プチプチ（気泡緩衝材）
  function bubbleSprite(br, dpr, wet) {
    const s = Math.ceil(br * 2.7 * dpr);
    const c = canvas(s, s), x = c.getContext('2d');
    x.scale(dpr, dpr);
    const o = s / dpr / 2;
    x.translate(o, o);
    // 接地の影
    let g = x.createRadialGradient(br * 0.18, br * 0.22, br * 0.7, br * 0.18, br * 0.22, br * 1.22);
    g.addColorStop(0, 'rgba(40,28,15,0.16)'); g.addColorStop(1, 'rgba(40,28,15,0)');
    x.fillStyle = g; x.beginPath(); x.arc(br * 0.18, br * 0.22, br * 1.22, 0, TAU); x.fill();
    // 本体
    g = x.createRadialGradient(-br * 0.3, -br * 0.35, br * 0.05, 0, 0, br);
    g.addColorStop(0, wet ? 'rgba(255,255,255,0.30)' : 'rgba(255,255,255,0.26)');
    g.addColorStop(0.6, 'rgba(240,246,250,0.10)');
    g.addColorStop(1, wet ? 'rgba(200,215,230,0.24)' : 'rgba(205,215,225,0.18)');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, br, 0, TAU); x.fill();
    // 輪郭
    x.strokeStyle = 'rgba(120,130,140,0.22)'; x.lineWidth = br * 0.07;
    x.beginPath(); x.arc(0, 0, br * 0.97, 0, TAU); x.stroke();
    // 右下の暗い屈折
    x.strokeStyle = 'rgba(30,25,20,0.13)'; x.lineWidth = br * 0.14; x.lineCap = 'round';
    x.beginPath(); x.arc(0, 0, br * 0.78, 0.05, 1.6); x.stroke();
    // 左上のハイライト
    x.strokeStyle = wet ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.42)'; x.lineWidth = br * (wet ? 0.17 : 0.13);
    x.beginPath(); x.arc(0, 0, br * 0.74, Math.PI * 1.08, Math.PI * 1.62); x.stroke();
    x.fillStyle = wet ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.72)';
    x.beginPath(); x.arc(-br * 0.38, -br * 0.42, br * (wet ? 0.15 : 0.1), 0, TAU); x.fill();
    x.strokeStyle = 'rgba(255,255,255,0.25)'; x.lineWidth = br * 0.08;
    x.beginPath(); x.arc(0, 0, br * 0.72, 0.4, 1.0); x.stroke();
    if (wet) {
      // 水のメニスカス
      x.strokeStyle = 'rgba(255,255,255,0.32)'; x.lineWidth = br * 0.1;
      x.beginPath(); x.arc(0, 0, br * 1.08, Math.PI * 0.9, Math.PI * 1.9); x.stroke();
      x.strokeStyle = 'rgba(255,255,255,0.2)';
      x.beginPath(); x.arc(0, 0, br * 1.1, 0.1, 1.2); x.stroke();
    }
    return c;
  }

  function filmPath(ctx, rect, U, seed) {
    const r = rng(seed);
    const pts = [];
    const segs = 40;
    const jit = () => (r() - 0.5) * U * 0.5;
    for (let i = 0; i <= segs; i++) pts.push([rect.x + rect.w * i / segs, rect.y + jit()]);
    for (let i = 1; i <= segs; i++) pts.push([rect.x + rect.w + jit(), rect.y + rect.h * i / segs]);
    for (let i = 1; i <= segs; i++) pts.push([rect.x + rect.w - rect.w * i / segs, rect.y + rect.h + jit()]);
    for (let i = 1; i < segs; i++) pts.push([rect.x + jit(), rect.y + rect.h - rect.h * i / segs]);
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
  }

  function buildMat(W, H, U, dpr, seed) {
    const dry = canvas(W * dpr, H * dpr);
    const x = dry.getContext('2d');
    x.scale(dpr, dpr);
    drawWood(x, 0, 0, W, H, U, seed);
    const m = U * 3.2;
    const rect = { x: m, y: m, w: W - m * 2, h: H - m * 2 };
    // フィルムの影
    x.save();
    x.shadowColor = 'rgba(30,15,5,0.35)'; x.shadowBlur = U * 0.8; x.shadowOffsetX = U * 0.15; x.shadowOffsetY = U * 0.25;
    filmPath(x, rect, U, seed + 1);
    x.fillStyle = 'rgba(235,240,244,0.16)'; x.fill();
    x.restore();
    // 気泡
    const br = U * 0.92, sp = U * 2.18, rh = sp * 0.866;
    const bs = bubbleSprite(br, dpr, false), bw = bs.width / dpr;
    const bsw = bubbleSprite(br, dpr, true);
    const cells = [];
    for (let j = 0, yy = rect.y + sp * 0.6; yy < rect.y + rect.h - sp * 0.4; yy += rh, j++) {
      for (let xx = rect.x + sp * 0.6 + (j % 2) * sp * 0.5; xx < rect.x + rect.w - sp * 0.4; xx += sp) cells.push([xx, yy]);
    }
    x.save();
    filmPath(x, rect, U, seed + 1); x.clip();
    for (const c of cells) x.drawImage(bs, c[0] - bw / 2, c[1] - bw / 2, bw, bw);
    // しわ（ゆるい反射）
    const r = rng(seed + 5);
    for (let i = 0; i < 6; i++) {
      x.strokeStyle = 'rgba(255,255,255,' + (0.03 + r() * 0.05).toFixed(3) + ')';
      x.lineWidth = U * (0.6 + r() * 2);
      x.beginPath();
      const sx = rect.x + r() * rect.w, sy = rect.y + r() * rect.h;
      x.moveTo(sx, sy);
      x.bezierCurveTo(sx + (r() - 0.5) * W * 0.5, sy + (r() - 0.5) * H * 0.5, sx + (r() - 0.5) * W * 0.6, sy + (r() - 0.5) * H * 0.6, sx + (r() - 0.5) * W * 0.8, sy + (r() - 0.5) * H * 0.8);
      x.stroke();
    }
    x.restore();
    // 縁の光
    filmPath(x, rect, U, seed + 1);
    x.strokeStyle = 'rgba(255,255,255,0.4)'; x.lineWidth = 1.2; x.stroke();
    x.save(); x.translate(U * 0.5, U * 0.5);
    x.strokeStyle = 'rgba(255,255,255,0.10)'; x.lineWidth = U * 0.5;
    x.strokeRect(rect.x + U * 0.6, rect.y + U * 0.6, rect.w - U * 2.2, rect.h - U * 2.2);
    x.restore();

    // 濡れたバージョン
    const wet = canvas(W * dpr, H * dpr);
    const y = wet.getContext('2d');
    y.drawImage(dry, 0, 0);
    y.scale(dpr, dpr);
    y.save();
    filmPath(y, rect, U, seed + 1); y.clip();
    y.fillStyle = 'rgba(25,40,55,0.13)'; y.fillRect(0, 0, W, H);
    for (const c of cells) y.drawImage(bsw, c[0] - bw / 2, c[1] - bw / 2, bw, bw);
    // 気泡の間の水滴
    const r2 = rng(seed + 9);
    const nd = Math.floor(rect.w * rect.h / (U * U * 9));
    for (let i = 0; i < nd; i++) {
      const c = cells[Math.floor(r2() * cells.length)];
      if (!c) break;
      const a = r2() * TAU, d = sp * 0.52;
      const dx = c[0] + Math.cos(a) * d, dy = c[1] + Math.sin(a) * d, rr = U * (0.12 + r2() * 0.3);
      y.fillStyle = 'rgba(30,45,60,0.16)'; y.beginPath(); y.arc(dx + rr * 0.15, dy + rr * 0.2, rr, 0, TAU); y.fill();
      y.fillStyle = 'rgba(255,255,255,0.75)'; y.beginPath(); y.arc(dx - rr * 0.3, dy - rr * 0.35, rr * 0.35, 0, TAU); y.fill();
    }
    // 大きな水膜の反射
    for (let i = 0; i < 5; i++) {
      const cx = rect.x + r2() * rect.w, cy = rect.y + r2() * rect.h, rr = U * (8 + r2() * 14);
      const g = y.createRadialGradient(cx, cy, 0, cx, cy, rr);
      g.addColorStop(0, 'rgba(255,255,255,0.05)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      y.fillStyle = g; y.fillRect(cx - rr, cy - rr, rr * 2, rr * 2);
    }
    y.restore();
    return { dry, wet, rect };
  }

  // ---------------------------------------------------------------- 形（単位円 ~ 半径1）
  const SHAPES = {
    ball(t) { return [Math.cos(t), Math.sin(t)]; },
    egg(t) { return [0.78 * Math.sin(t) * (1 - 0.1 * Math.cos(t)), -Math.cos(t) * 0.98]; },
    heart(t) {
      const s = Math.sin(t);
      const x = 16 * s * s * s, y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      return [x / 16.5, y / 16.5 + 0.08];
    },
    star(t) {
      const a = t - Math.PI / 2;
      const rr = 0.5 + 0.5 * Math.pow(Math.abs(Math.cos(2.5 * t)), 2.6);
      return [Math.cos(a) * rr * 1.05, Math.sin(a) * rr * 1.05 + 0.04];
    },
    flower(t) {
      const rr = 0.6 + 0.4 * Math.pow(Math.abs(Math.cos(2.5 * t)), 0.55);
      return [Math.cos(t) * rr, Math.sin(t) * rr];
    },
    drop(t) { return [0.82 * Math.sin(t) * Math.sin(t / 2), -Math.cos(t) * 0.98 + 0.0]; },
    // こっぺぱん（細長いカプセル）：縦長
    capsule(t) {
      const c = Math.cos(t), s = Math.sin(t), n = 2.7;
      return [0.6 * Math.sign(s) * Math.pow(Math.abs(s), 2 / n), -Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * 0.99];
    },
    // でこぼこ（いまいち）
    lumpy(t) {
      const rr = 0.93 + 0.05 * Math.sin(3 * t + 0.7) + 0.035 * Math.sin(5 * t + 2.1) + 0.02 * Math.sin(8 * t);
      return [Math.cos(t) * rr, Math.sin(t) * rr];
    },
  };
  function shapePath(ctx, shape, s) {
    const f = SHAPES[shape] || SHAPES.ball;
    ctx.beginPath();
    const N = 160;
    for (let i = 0; i <= N; i++) {
      const p = f(i / N * TAU);
      if (i === 0) ctx.moveTo(p[0] * s, p[1] * s); else ctx.lineTo(p[0] * s, p[1] * s);
    }
    ctx.closePath();
  }

  // 距離変換（外側ピクセルまでの近似ユークリッド距離）
  function distanceField(inside, w, h) {
    const N = w * h, nx = new Int16Array(N), ny = new Int16Array(N), d = new Float32Array(N);
    const BIG = 1e9;
    for (let i = 0; i < N; i++) {
      if (inside[i]) { nx[i] = -30000; ny[i] = -30000; d[i] = BIG; }
      else { nx[i] = i % w; ny[i] = (i / w) | 0; d[i] = 0; }
    }
    const test = (i, j, x, y) => {
      if (nx[j] === -30000) return;
      const dx = x - nx[j], dy = y - ny[j], dd = dx * dx + dy * dy;
      if (dd < d[i]) { d[i] = dd; nx[i] = nx[j]; ny[i] = ny[j]; }
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!d[i]) continue;
      if (x > 0) test(i, i - 1, x, y);
      if (y > 0) { test(i, i - w, x, y); if (x > 0) test(i, i - w - 1, x, y); if (x < w - 1) test(i, i - w + 1, x, y); }
    }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x; if (!d[i]) continue;
      if (x < w - 1) test(i, i + 1, x, y);
      if (y < h - 1) { test(i, i + w, x, y); if (x < w - 1) test(i, i + w + 1, x, y); if (x > 0) test(i, i + w - 1, x, y); }
    }
    for (let i = 0; i < N; i++) d[i] = d[i] >= BIG ? 0 : Math.sqrt(d[i]);
    return d;
  }

  function rotMat(r) {
    // ランダム回転行列（模様の向き）
    const a = r() * TAU, b = Math.acos(2 * r() - 1), c = r() * TAU;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
    return [ca * cc - sa * cb * sc, -ca * sc - sa * cb * cc, sa * sb,
      sa * cc + ca * cb * sc, -sa * sc + ca * cb * cc, -ca * sb,
      sb * sc, sb * cc, cb];
  }
  function randUnit(r) { const z = 2 * r() - 1, a = r() * TAU, s = Math.sqrt(1 - z * z); return [s * Math.cos(a), s * Math.sin(a), z]; }

  // 模様：物体座標 P → 色
  function makePattern(pattern, colors, r) {
    const c0 = colors[0], c1 = colors[1] || colors[0], c2 = colors[2] || c1;
    const a1 = randUnit(r), a2 = randUnit(r), a3 = randUnit(r);
    const p1 = r() * TAU, p2 = r() * TAU;
    const dots = [];
    for (let i = 0; i < 9; i++) dots.push({ d: randUnit(r), rad: 0.28 + r() * 0.16, c: i % 3 === 2 ? c2 : c1 });
    const dot = (P, Q) => P[0] * Q[0] + P[1] * Q[1] + P[2] * Q[2];
    return function (P, jit) {
      switch (pattern) {
        case 'marble': {
          const f = Math.sin(2.6 * dot(P, a1) + 1.6 * Math.sin(2.4 * dot(P, a2) + p2) + p1 + jit * 0.9);
          const g = Math.sin(3.2 * dot(P, a3) + 1.3 * Math.sin(2.1 * dot(P, a1) + p1) + jit * 0.9);
          let c = mix(c0, c1, smooth(0.05, 0.4, f));
          if (colors[2]) c = mix(c, c2, smooth(0.45, 0.8, g));
          return c;
        }
        case 'stripe': {
          const v = Math.sin(dot(P, a1) * 7.5 + 0.5 * Math.sin(dot(P, a2) * 3 + p1) + jit * 0.6);
          let c = mix(c0, c1, smooth(0.35, 0.7, v));
          if (colors[2]) c = mix(c, c2, smooth(0.35, 0.7, -v) * 0.9);
          return c;
        }
        case 'dots': {
          let c = c0;
          for (const d of dots) {
            const cosang = dot(P, d.d) + jit * 0.06;
            c = mix(c, d.c, smooth(Math.cos(d.rad), Math.cos(d.rad * 0.75), cosang));
          }
          return c;
        }
        case 'swirl': {
          const lat = dot(P, a1), u = dot(P, a2), v = dot(P, a3);
          const f = Math.sin(Math.atan2(v, u) * 2 + lat * 4.5 + jit * 0.8);
          return mix(c0, c1, smooth(-0.15, 0.25, f));
        }
        case 'half': {
          const f = dot(P, a1) + 0.18 * Math.sin(dot(P, a2) * 5 + p1) + jit * 0.12;
          return mix(c0, c1, smooth(-0.1, 0.1, f));
        }
        default: return c0;
      }
    };
  }

  // ---------------------------------------------------------------- フェルト（玉・形）
  // opts: {shape, r(css), colors, pattern, fuzz(0..1), seed, ss, rot}
  // 重いので少しずつ進められるジェネレータにしてある
  function* renderFeltSteps(opts) {
    const r = rng(opts.seed || 1);
    const ss = opts.ss || 1;
    const R = opts.r;
    const fuzz = opts.fuzz || 0;
    const pad = R * (0.18 + fuzz * 0.32);
    const cssSize = (R + pad) * 2;
    const S = Math.ceil(cssSize * ss);
    const c = canvas(S, S), x = c.getContext('2d');
    const cx = S / 2, cy = S / 2, Rp = R * ss;
    const isBall = (!opts.shape || opts.shape === 'ball') && !opts.profile;
    const prof = opts.profile || 'dome';
    const dense = !!opts.dense, bright = !!opts.bright;
    // マスク
    x.save(); x.translate(cx, cy); if (opts.rot) x.rotate(opts.rot);
    x.fillStyle = '#fff'; shapePath(x, opts.shape || 'ball', Rp); x.fill(); x.restore();
    const md = x.getImageData(0, 0, S, S);
    const mask = new Uint8Array(S * S);
    for (let i = 0; i < S * S; i++) mask[i] = md.data[i * 4 + 3];
    const inside = new Uint8Array(S * S);
    for (let i = 0; i < S * S; i++) inside[i] = mask[i] > 127 ? 1 : 0;
    let dist = null, hgt = null, b = Rp;
    if (!isBall) {
      dist = distanceField(inside, S, S);
      let mx = 0; for (let i = 0; i < S * S; i++) if (dist[i] > mx) mx = dist[i];
      b = mx * 1.0;
      hgt = new Float32Array(S * S);
      for (let i = 0; i < S * S; i++) {
        if (!inside[i] && mask[i] < 8) continue;
        const t = 1 - Math.min((dist[i] + 0.5) / b, 1);
        if (prof === 'flat') hgt[i] = b * 0.4 * Math.sqrt(Math.max(0, 1 - Math.pow(t, 5)));
        else if (prof === 'hat') {
          const dome = t < 0.52 ? b * 0.95 * Math.sqrt(Math.max(0, 1 - (t / 0.52) * (t / 0.52))) : 0;
          const brim = b * 0.2 * Math.sqrt(Math.max(0, 1 - Math.pow(t, 6))) * (1 - 0.35 * Math.exp(-Math.pow((t - 0.56) / 0.06, 2)));
          hgt[i] = Math.max(dome, brim);
        } else hgt[i] = b * Math.sqrt(Math.max(0, 1 - t * t));
      }
    }
    const rot = rotMat(r);
    const pat = makePattern(opts.pattern, opts.colors, r);
    const nz = M.noise2((opts.seed || 1) * 3 + 1);
    const img = x.createImageData(S, S), D = img.data;
    const gl = canvas(S, S), gx = gl.getContext('2d'), gimg = gx.createImageData(S, S), G = gimg.data;
    const NX = new Float32Array(S * S), NY = new Float32Array(S * S), NZ = new Float32Array(S * S);
    const LC = new Float32Array(S * S * 3); // 陰影込みの色（繊維描画用）
    const softPx = Math.max(1, fuzz * 0.16 * Rp);
    const ambient = 0.34;
    for (let py = 0; py < S; py++) {
      if ((py & 31) === 31) yield;
      for (let px = 0; px < S; px++) {
        const i = py * S + px;
        const ma = mask[i];
        if (ma === 0) continue;
        let nxv, nyv, nzv;
        const ux = (px + 0.5 - cx) / Rp, uy = (py + 0.5 - cy) / Rp;
        if (isBall) {
          const d2 = ux * ux + uy * uy;
          const z = Math.sqrt(Math.max(0.0001, 1 - Math.min(d2, 1)));
          nxv = ux; nyv = uy; nzv = z;
          const l = Math.hypot(nxv, nyv, nzv); nxv /= l; nyv /= l; nzv /= l;
        } else {
          const hx = (hgt[i + (px < S - 1 ? 1 : 0)] - hgt[i - (px > 0 ? 1 : 0)]) * 0.5;
          const hy = (hgt[i + (py < S - 1 ? S : 0)] - hgt[i - (py > 0 ? S : 0)]) * 0.5;
          nxv = -hx; nyv = -hy; nzv = 1;
          const l = Math.hypot(nxv, nyv, nzv); nxv /= l; nyv /= l; nzv /= l;
        }
        NX[i] = nxv; NY[i] = nyv; NZ[i] = nzv;
        // 物体座標
        const hz = isBall ? nzv : hgt[i] / b;
        const ox = isBall ? nxv : ux * (Rp / b) * 0.9, oy = isBall ? nyv : uy * (Rp / b) * 0.9, oz = hz;
        const P = [rot[0] * ox + rot[1] * oy + rot[2] * oz, rot[3] * ox + rot[4] * oy + rot[5] * oz, rot[6] * ox + rot[7] * oy + rot[8] * oz];
        const jit = (nz(px * 0.09, py * 0.09) - 0.5) * 2 * (0.5 + fuzz * 0.6);
        let col = pat(P, jit);
        // 照明（ラップライティングでやわらかく）
        const ndl = nxv * L[0] + nyv * L[1] + nzv * L[2];
        const diff = clamp((ndl + 0.42) / 1.42, 0, 1);
        let k = ambient + (1 - ambient) * diff * 1.08;
        if (dense) k *= 0.84; else if (bright) k *= 1.04;
        // 縁の暗がり（繊維の重なり）と照り返し
        k *= 0.72 + 0.28 * Math.sqrt(nzv);
        const bounce = Math.max(0, nxv * 0.4 + nyv * 0.75) * (1 - nzv) * 0.18;
        const grain = 1 + (nz(px * 0.55 + 31, py * 0.55 + 17) - 0.5) * (0.14 + fuzz * 0.1 + (dense ? 0.22 : 0)) + (r() - 0.5) * (dense ? 0.12 : 0.06);
        const sat = (1 + (1 - diff) * 0.22) * (bright ? 1.08 : dense ? 0.9 : 1);
        col = saturate(col, sat);
        let R0 = col[0] * k * grain + 255 * bounce * 0.3, G0 = col[1] * k * grain + 230 * bounce * 0.25, B0 = col[2] * k * grain + 200 * bounce * 0.2;
        LC[i * 3] = R0; LC[i * 3 + 1] = G0; LC[i * 3 + 2] = B0;
        let a = ma;
        if (fuzz > 0) {
          const dd = isBall ? (1 - Math.hypot(ux, uy)) * Rp : dist[i];
          const e = smooth(0, softPx, dd + (nz(px * 0.3, py * 0.3) - 0.5) * softPx * 1.4);
          a = ma * (0.35 + 0.65 * e);
        }
        D[i * 4] = clamp(R0, 0, 255); D[i * 4 + 1] = clamp(G0, 0, 255); D[i * 4 + 2] = clamp(B0, 0, 255); D[i * 4 + 3] = a;
        // 光沢（別レイヤー）
        const ndh = Math.max(0, nxv * Hv[0] + nyv * Hv[1] + nzv * Hv[2]);
        const fres = Math.pow(1 - nzv, 3) * Math.max(0, -nxv * 0.6 - nyv * 0.8) * 0.45;
        // 繊維でこまかく割れたサテンのつや（ぬれた羊毛の光り方）
        const glint = 0.35 + 1.1 * nz(px * 0.42 + 9, py * 0.42 + 5) * (0.5 + r());
        const spec = ((0.32 * Math.pow(ndh, 7) + 0.42 * Math.pow(ndh, 40) * glint) * (0.75 + 0.25 * glint) + fres) * (dense ? 0.45 : bright ? 1.15 : 1);
        G[i * 4] = 255; G[i * 4 + 1] = 255; G[i * 4 + 2] = 255; G[i * 4 + 3] = clamp(spec * 255, 0, 255) * (ma / 255);
      }
    }
    x.putImageData(img, 0, 0);
    gx.putImageData(gimg, 0, 0);

    // 繊維のテクスチャ
    const insideList = [];
    const edgeList = [];
    for (let py = 1; py < S - 1; py++) for (let px = 1; px < S - 1; px++) {
      const i = py * S + px;
      if (!inside[i]) continue;
      if (!inside[i - 1] || !inside[i + 1] || !inside[i - S] || !inside[i + S]) edgeList.push(i);
      else if ((px + py) % 2 === 0) insideList.push(i);
    }
    x.lineCap = 'round';
    x.globalCompositeOperation = 'source-atop';
    const area = insideList.length * 2;
    const nF = Math.min(5000, Math.floor(area / (fuzz > 0.5 ? 9 : 14)));
    const lenK = (fuzz > 0.5 ? 0.22 : 0.09) * Rp;
    for (let n = 0; n < nF && insideList.length; n++) {
      if (n % 700 === 699) yield;
      const i = insideList[Math.floor(r() * insideList.length)];
      const px = i % S, py = (i / S) | 0;
      const nxv = NX[i], nyv = NY[i], nzv = NZ[i];
      // 接平面上のランダム方向
      let tx = r() - 0.5, ty = r() - 0.5, tz = r() - 0.5;
      const dd = tx * nxv + ty * nyv + tz * nzv; tx -= dd * nxv; ty -= dd * nyv; tz -= dd * nzv;
      const tl = Math.hypot(tx, ty) || 1;
      const len = lenK * (0.4 + r() * 0.9) * Math.hypot(tx, ty) / Math.max(0.2, Math.hypot(tx, ty, tz));
      const ex = tx / tl * len, ey = ty / tl * len;
      const k = 0.82 + r() * 0.42;
      x.strokeStyle = css([LC[i * 3] * k, LC[i * 3 + 1] * k, LC[i * 3 + 2] * k], 0.22 + r() * 0.3);
      x.lineWidth = (0.45 + r() * 0.7) * ss;
      const bend = (r() - 0.5) * len * 0.8;
      x.beginPath();
      x.moveTo(px - ex / 2, py - ey / 2);
      x.quadraticCurveTo(px - ty / tl * bend, py + tx / tl * bend, px + ex / 2, py + ey / 2);
      x.stroke();
    }
    // カチカチ：細かいしわ
    if (dense) {
      const nW = Math.floor(insideList.length / 40);
      for (let n = 0; n < nW && insideList.length; n++) {
        const i = insideList[Math.floor(r() * insideList.length)];
        const px = i % S, py = (i / S) | 0, a = r() * TAU, l = Rp * (0.05 + r() * 0.08);
        x.strokeStyle = css([LC[i * 3] * 0.55, LC[i * 3 + 1] * 0.55, LC[i * 3 + 2] * 0.55], 0.35);
        x.lineWidth = 0.6 * ss;
        x.beginPath(); x.moveTo(px - Math.cos(a) * l, py - Math.sin(a) * l);
        x.quadraticCurveTo(px + Math.sin(a) * l * 0.5, py - Math.cos(a) * l * 0.5, px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
      }
    }
    // 輪郭の毛羽
    x.globalCompositeOperation = 'source-over';
    const nH = Math.floor(edgeList.length * (fuzz > 0.5 ? 0.9 : 0.35));
    const hl = (fuzz > 0.5 ? 0.2 : 0.055) * Rp;
    for (let n = 0; n < nH && edgeList.length; n++) {
      const i = edgeList[Math.floor(r() * edgeList.length)];
      const px = i % S, py = (i / S) | 0;
      let ox = NX[i], oy = NY[i]; const ol = Math.hypot(ox, oy) || 1; ox /= ol; oy /= ol;
      const ang = Math.atan2(oy, ox) + (r() - 0.5) * 1.6;
      const len = hl * (0.3 + r() * r() * 1.4);
      const sx = px - ox * len * 0.4, sy = py - oy * len * 0.4;
      const ex = px + Math.cos(ang) * len, ey = py + Math.sin(ang) * len;
      // 縁の毛羽は光を受けて明るく見える
      const k = 1.15 + r() * 0.35;
      x.strokeStyle = css([LC[i * 3] * k + 20, LC[i * 3 + 1] * k + 18, LC[i * 3 + 2] * k + 15], (fuzz > 0.5 ? 0.28 : 0.16) + r() * (fuzz > 0.5 ? 0.25 : 0.14));
      x.lineWidth = (0.35 + r() * 0.4) * ss;
      x.beginPath(); x.moveTo(sx, sy);
      x.quadraticCurveTo(px + (r() - 0.5) * len, py + (r() - 0.5) * len, ex, ey);
      x.stroke();
    }
    return { img: c, gloss: gl, size: cssSize, r: R };
  }
  function runSteps(g) { let v; while (!(v = g.next()).done); return v.value; }
  function renderFelt(opts) { return runSteps(renderFeltSteps(opts)); }

  // ---------------------------------------------------------------- 共有の小さなスプライト
  const shared = {};
  function buildShared(ss) {
    // 影
    let s = Math.ceil(128 * ss), c = canvas(s, s), x = c.getContext('2d');
    let g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(25,15,5,0.55)'); g.addColorStop(0.45, 'rgba(25,15,5,0.32)'); g.addColorStop(1, 'rgba(25,15,5,0)');
    x.fillStyle = g; x.fillRect(0, 0, s, s);
    shared.shadow = c;
    // 球の陰影オーバーレイ（ふわふわ玉用）
    s = Math.ceil(256 * ss); c = canvas(s, s); x = c.getContext('2d');
    const h = s / 2;
    // 外円はキャンバス内に収める（はみ出すと四角い切れ目が出る）
    g = x.createRadialGradient(h - h * 0.3, h - h * 0.36, 0, h, h, h * 0.99);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(10,5,15,0.05)'); g.addColorStop(0.8, 'rgba(10,5,15,0.28)'); g.addColorStop(0.93, 'rgba(10,5,15,0.4)'); g.addColorStop(1, 'rgba(10,5,15,0)');
    x.fillStyle = g; x.fillRect(0, 0, s, s);
    g = x.createRadialGradient(h - h * 0.38, h - h * 0.44, 0, h - h * 0.38, h - h * 0.44, h * 0.55);
    g.addColorStop(0, 'rgba(255,250,240,0.22)'); g.addColorStop(1, 'rgba(255,250,240,0)');
    x.fillStyle = g; x.fillRect(0, 0, s, s);
    shared.shade = c;
    // 汎用の光沢（球）
    s = Math.ceil(256 * ss); c = canvas(s, s); x = c.getContext('2d');
    const gd = x.createImageData(s, s), GD = gd.data;
    for (let py = 0; py < s; py++) for (let px = 0; px < s; px++) {
      const ux = (px + 0.5 - h) / h, uy = (py + 0.5 - h) / h, d2 = ux * ux + uy * uy;
      if (d2 >= 1) continue;
      const nzv = Math.sqrt(1 - d2);
      const ndh = Math.max(0, ux * Hv[0] + uy * Hv[1] + nzv * Hv[2]);
      const fres = Math.pow(1 - nzv, 3) * Math.max(0, -ux * 0.6 - uy * 0.8) * 0.45;
      const gn = 0.4 + Math.random() * 1.0;
      const spec = 0.32 * Math.pow(ndh, 7) + 0.4 * Math.pow(ndh, 40) * gn + fres;
      const i = (py * s + px) * 4;
      GD[i] = GD[i + 1] = GD[i + 2] = 255; GD[i + 3] = clamp(spec * 255 * clamp((1 - Math.sqrt(d2)) * h, 0, 1), 0, 255);
    }
    x.putImageData(gd, 0, 0);
    shared.gloss = c;
    // 泡のかたまり ×3
    shared.foam = [];
    for (let k = 0; k < 3; k++) {
      s = Math.ceil(96 * ss); c = canvas(s, s); x = c.getContext('2d');
      const r = rng(100 + k);
      x.scale(ss, ss);
      const n = 70 + k * 15;
      for (let i = 0; i < n; i++) {
        const a = r() * TAU, d = Math.pow(r(), 0.7) * 34;
        const bx = 48 + Math.cos(a) * d, by = 48 + Math.sin(a) * d * 0.85;
        const br = (1.2 + r() * r() * 5.5) * (1 - d / 60);
        x.fillStyle = 'rgba(255,255,255,0.32)';
        x.beginPath(); x.arc(bx, by, br, 0, TAU); x.fill();
        x.strokeStyle = 'rgba(150,165,180,0.35)'; x.lineWidth = 0.5;
        x.stroke();
        x.fillStyle = 'rgba(255,255,255,0.95)';
        x.beginPath(); x.arc(bx - br * 0.35, by - br * 0.4, br * 0.28, 0, TAU); x.fill();
      }
      shared.foam.push(c);
    }
    // シャボン玉
    s = Math.ceil(96 * ss); c = canvas(s, s); x = c.getContext('2d');
    x.scale(ss, ss);
    g = x.createRadialGradient(48, 48, 20, 48, 48, 44);
    g.addColorStop(0, 'rgba(255,255,255,0.02)'); g.addColorStop(0.8, 'rgba(220,240,255,0.08)'); g.addColorStop(1, 'rgba(255,255,255,0.22)');
    x.fillStyle = g; x.beginPath(); x.arc(48, 48, 44, 0, TAU); x.fill();
    const hues = ['rgba(255,120,200,0.35)', 'rgba(120,220,255,0.35)', 'rgba(255,230,120,0.32)', 'rgba(140,255,170,0.3)', 'rgba(180,140,255,0.35)'];
    x.lineWidth = 2.4;
    for (let i = 0; i < 10; i++) {
      x.strokeStyle = hues[i % hues.length];
      x.beginPath(); x.arc(48, 48, 42.5, i / 10 * TAU, (i + 1.1) / 10 * TAU); x.stroke();
    }
    x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 3.5; x.lineCap = 'round';
    x.beginPath(); x.arc(48, 48, 33, Math.PI * 1.12, Math.PI * 1.42); x.stroke();
    x.fillStyle = 'rgba(255,255,255,0.9)'; x.beginPath(); x.arc(30, 28, 3.2, 0, TAU); x.fill();
    x.strokeStyle = 'rgba(255,255,255,0.35)'; x.lineWidth = 2;
    x.beginPath(); x.arc(48, 48, 34, 0.25, 0.75); x.stroke();
    shared.soap = c;
    // 水滴
    s = Math.ceil(32 * ss); c = canvas(s, s); x = c.getContext('2d');
    x.scale(ss, ss);
    g = x.createRadialGradient(13, 13, 1, 16, 16, 14);
    g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.35, 'rgba(225,240,250,0.55)'); g.addColorStop(0.85, 'rgba(120,150,170,0.35)'); g.addColorStop(1, 'rgba(120,150,170,0)');
    x.fillStyle = g; x.beginPath(); x.arc(16, 16, 14, 0, TAU); x.fill();
    shared.drop = c;
    // 湯気
    s = Math.ceil(64 * ss); c = canvas(s, s); x = c.getContext('2d');
    g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.5)'); g.addColorStop(0.5, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, s, s);
    shared.steam = c;
    // きらめき
    s = Math.ceil(64 * ss); c = canvas(s, s); x = c.getContext('2d');
    x.translate(s / 2, s / 2);
    g = x.createRadialGradient(0, 0, 0, 0, 0, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.15, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(-s / 2, -s / 2, s, s);
    x.fillStyle = 'rgba(255,255,255,0.8)';
    for (let k = 0; k < 2; k++) {
      x.beginPath(); x.ellipse(0, 0, s * 0.48, s * 0.035, k * Math.PI / 2, 0, TAU); x.fill();
    }
    shared.glint = c;
    return shared;
  }

  return { drawWood, buildMat, renderFelt, renderFeltSteps, runSteps, buildShared, shared, shapePath, L };
})();
