'use strict';
// 結果の判定（どう作ったかで何ができるか）・ひつじ等の飾りの描画・作品の保存
(function () {
  const M = F60.U;
  const { clamp, lerp, smooth, mix, lighten, mul, css, TAU } = M;

  // 結果の種類（PROGRESS.md と同じ並び）
  // ball/marble：q=2 大成功 / 1 ふつう / 0 いまいち
  // broken：ほろほろ崩れる（刺し足りない・早すぎ） / hard：カチカチ小粒（刺しすぎ）
  // sheep：4つ以上混ぜた灰色 → ひつじ / balloon：お湯でふくらませて冷やす / hat：ふくらませてつつく
  // disc：長押しでぺったんこ / egg・capsule：往復こすりで伸びる / dango：固まってからくっつける（グループ）
  function evaluate(t) {
    let kind;
    if (t.swell > 0.45) kind = 'balloon';
    else if (t.felt < 0.4) kind = 'broken';
    else if (t.felt > 1.3) kind = 'hard';
    else if (t.mixN >= 4) kind = 'sheep';
    else if (t.hat) kind = 'hat';
    else if (t.flat > 0.5) kind = 'disc';
    else if (t.elong > 0.72) kind = 'capsule';
    else if (t.elong > 0.4) kind = 'egg';
    else kind = t.mixN > 1 ? 'marble' : 'ball';
    const f = t.felt;
    let q = f < 0.62 ? 0 : f < 0.85 ? 1 : f <= 1.12 ? 2 : 1;
    if (t.rough > 0.6) q--;
    if (t.wet < 0.7) q--;
    q = clamp(q, 0, 2);
    if (kind === 'hard' || kind === 'broken') q = -1;
    const B = t.ballR;
    const o = {
      kind, q, shape: 'ball', profile: null, r: B, fuzz: 0, dense: false, bright: q === 2, rot: 0,
      colors: t.colors.slice(0, 3), pattern: t.colors.length > 1 ? (t.pattern || 'marble') : 'solid',
      gloss: q === 2 ? 1.25 : q === 1 ? 1.0 : 0.7,
    };
    if (q === 0 && (kind === 'ball' || kind === 'marble')) { o.shape = 'lumpy'; o.fuzz = 0.65; o.r = B * 1.04; }
    if (q === 1 && f > 1.12) o.r = B * 0.9;
    // ごしごし強すぎ：けばけば
    if (t.rough > 0.6 && o.fuzz < 0.55) { o.fuzz = 0.55; o.gloss = Math.min(o.gloss, 0.8); }
    switch (kind) {
      case 'hard': o.r = B * 0.6; o.dense = true; o.bright = false; o.gloss = 0.45; break;
      case 'sheep': o.r = B * 1.05; o.fuzz = Math.max(o.fuzz, 0.35); break;
      case 'balloon': o.r = B * 1.65; o.bright = true; o.gloss = 1.3; o.fuzz = q === 0 ? 0.5 : 0; break;
      case 'hat': o.profile = 'hat'; o.r = B * 1.32; break;
      case 'disc': o.profile = 'flat'; o.r = B * 1.3; break;
      case 'egg': o.shape = 'egg'; o.r = B * 1.08; o.rot = t.elongA - Math.PI / 2; break;
      case 'capsule': o.shape = 'capsule'; o.r = B * 1.18; o.rot = t.elongA - Math.PI / 2; break;
    }
    return o;
  }
  function spriteOpts(res, seed, ss, scale) {
    return {
      shape: res.shape, profile: res.profile, r: res.r * (scale || 1), colors: res.colors, pattern: res.pattern,
      fuzz: res.fuzz, dense: res.dense, bright: res.bright, rot: res.rot, seed, ss,
    };
  }

  // 4色以上を混ぜると灰色っぽく（元の色がちらっと残る）
  function greyPalette(src) {
    let a = [0, 0, 0];
    for (const c of src) a = [a[0] + c[0], a[1] + c[1], a[2] + c[2]];
    a = a.map((v) => v / src.length);
    const l = a[0] * 0.299 + a[1] * 0.587 + a[2] * 0.114;
    let g = mix(a, [l, l, l], 0.72);
    const gl = g[0] * 0.299 + g[1] * 0.587 + g[2] * 0.114;
    g = mul(g, 150 / Math.max(40, gl));
    const acc = mix(src[src.length - 1], [l, l, l], 0.35);
    return [g, lighten(g, 0.42), acc];
  }
  function mixColors(src) {
    if (src.length >= 4) return greyPalette(src);
    const out = [];
    for (const c of src) if (!out.some((q) => Math.abs(q[0] - c[0]) + Math.abs(q[1] - c[1]) + Math.abs(q[2] - c[2]) < 30)) out.push(c);
    return out.slice(0, 3);
  }

  // ---------------------------------------------------------------- ひつじ（灰色の玉から）
  // 体（フェルト玉）の後ろに描く：足としっぽ
  function sheepBack(ctx, x, y, r, o) {
    const dir = o.dir || 1, wk = o.walk || 0, ph = o.phase || 0, a = o.head === undefined ? 1 : o.head;
    if (a <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = (o.alpha === undefined ? 1 : o.alpha) * Math.min(1, a * 1.5);
    ctx.fillStyle = '#3d3632';
    for (let k = 0; k < 4; k++) {
      const side = k < 2 ? -1 : 1, front = k % 2 ? 1 : -1;
      const sw = Math.sin(ph * 9 + k * Math.PI * 0.5 + (front > 0 ? Math.PI : 0)) * wk * r * 0.1;
      const lx = x + (front * 0.42 * r + sw) * dir, ly = y + side * 0.62 * r + r * 0.18;
      ctx.beginPath(); ctx.ellipse(lx, ly, r * 0.13 * a, r * 0.2 * a, 0, 0, TAU); ctx.fill();
    }
    // しっぽ
    ctx.fillStyle = o.light || '#d9d4cc';
    ctx.beginPath(); ctx.arc(x - dir * r * 0.98, y - r * 0.05, r * 0.16 * a, 0, TAU); ctx.fill();
    ctx.restore();
  }
  // 体の前に描く：頭・耳・目
  function sheepFront(ctx, x, y, r, o) {
    const dir = o.dir || 1, a = o.head === undefined ? 1 : o.head, ph = o.phase || 0;
    if (a <= 0.01) return;
    const bob = Math.sin(ph * 2.2) * r * 0.03 + (o.nod || 0) * r * 0.08;
    const hx = x + dir * r * (0.62 + 0.3 * a), hy = y + r * 0.12 + bob;
    const hr = r * 0.4 * (0.4 + 0.6 * a);
    ctx.save();
    ctx.globalAlpha = (o.alpha === undefined ? 1 : o.alpha) * Math.min(1, a * 1.5);
    // 影
    ctx.fillStyle = 'rgba(30,20,10,0.18)';
    ctx.beginPath(); ctx.ellipse(hx + r * 0.05, hy + hr * 0.25, hr * 0.95, hr * 0.8, 0, 0, TAU); ctx.fill();
    // 耳
    ctx.fillStyle = '#4a423d';
    for (const s of [-1, 1]) {
      ctx.save(); ctx.translate(hx - dir * hr * 0.15, hy + s * hr * 0.7); ctx.rotate(s * 0.5 * dir + (o.ear || 0) * s);
      ctx.beginPath(); ctx.ellipse(0, 0, hr * 0.28, hr * 0.5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#d99a9a'; ctx.beginPath(); ctx.ellipse(0, 0, hr * 0.13, hr * 0.32, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#4a423d';
      ctx.restore();
    }
    // 顔
    const g = ctx.createRadialGradient(hx - hr * 0.3, hy - hr * 0.35, hr * 0.1, hx, hy, hr);
    g.addColorStop(0, '#6b625b'); g.addColorStop(1, '#3a332f');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(hx, hy, hr * 0.92, hr * 0.8, 0, 0, TAU); ctx.fill();
    // 頭の毛
    ctx.fillStyle = o.light || '#e2ddd5';
    for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(hx - dir * hr * 0.55, hy + (k - 1) * hr * 0.32, hr * 0.3, 0, TAU); ctx.fill(); }
    // 目
    const blink = (o.blink || 0) > 0;
    for (const s of [-1, 1]) {
      const ex = hx + dir * hr * 0.2, ey = hy + s * hr * 0.32;
      if (blink) { ctx.strokeStyle = '#1b1715'; ctx.lineWidth = hr * 0.08; ctx.beginPath(); ctx.moveTo(ex - hr * 0.1, ey); ctx.lineTo(ex + hr * 0.1, ey); ctx.stroke(); continue; }
      ctx.fillStyle = '#fbfaf6'; ctx.beginPath(); ctx.arc(ex, ey, hr * 0.2, 0, TAU); ctx.fill();
      ctx.fillStyle = '#1b1715'; ctx.beginPath(); ctx.arc(ex + dir * hr * 0.05, ey, hr * 0.11, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex + dir * hr * 0.02, ey - hr * 0.05, hr * 0.04, 0, TAU); ctx.fill();
    }
    // はな
    ctx.fillStyle = 'rgba(230,150,150,0.8)';
    ctx.beginPath(); ctx.ellipse(hx + dir * hr * 0.72, hy, hr * 0.1, hr * 0.16, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // ふうせんのひも
  function balloonString(ctx, x, y, r, t, a) {
    ctx.save();
    ctx.globalAlpha = a === undefined ? 1 : a;
    ctx.strokeStyle = 'rgba(250,245,235,0.9)'; ctx.lineWidth = Math.max(1, r * 0.035); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x + r * 0.05, y + r * 0.96);
    ctx.bezierCurveTo(x + r * 0.35 + Math.sin(t * 2) * r * 0.1, y + r * 1.3, x - r * 0.25, y + r * 1.5, x + r * 0.1 + Math.sin(t * 1.6) * r * 0.12, y + r * 1.85);
    ctx.stroke();
    ctx.fillStyle = 'rgba(245,235,215,0.95)';
    ctx.beginPath(); ctx.moveTo(x - r * 0.08, y + r * 1.02); ctx.lineTo(x + r * 0.14, y + r * 1.02); ctx.lineTo(x + r * 0.03, y + r * 0.9); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // ---------------------------------------------------------------- 保存（作った作品は次の箱に並ぶ）
  const KEY = 'f60.felt.v2';
  function load() {
    try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function save(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 30))); } catch (e) { /* 保存できなくても遊べる */ }
  }
  const rc = (c) => [Math.round(c[0]), Math.round(c[1]), Math.round(c[2])];
  // 結果 → 保存用の小さな記録
  function toRecord(res, extra) {
    return Object.assign({
      k: res.kind, q: res.q, sh: res.shape, pr: res.profile || null, c: res.colors.map(rc), p: res.pattern,
      rot: +(res.rot || 0).toFixed(2), fz: res.fuzz, dn: res.dense ? 1 : 0, br: res.bright ? 1 : 0, rr: +(res.rr || 1).toFixed(2), gl: res.gloss,
    }, extra || {});
  }
  function fromRecord(rec) {
    return { kind: rec.k, q: rec.q, shape: rec.sh || 'ball', profile: rec.pr || null, colors: rec.c, pattern: rec.p || 'solid', rot: rec.rot || 0, fuzz: rec.fz || 0, dense: !!rec.dn, bright: !!rec.br, rr: rec.rr || 1, gloss: rec.gl || 0.8 };
  }

  F60.Res = { evaluate, spriteOpts, mixColors, greyPalette, sheepBack, sheepFront, balloonString, load, save, toRecord, fromRecord };
})();
