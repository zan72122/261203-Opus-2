/* f70 金継ぎ — 継ぎ目の見た目（漆のぬれ・乾き、太さ、粉の色と量、くすみ、磨き）と
   指紋・漆のたれ・こぼれた粉の描画。器座標（中心原点・半径1）で描く。 */
(function () {
  'use strict';
  const F = window.F70;
  const K = F.K;
  const TAU = Math.PI * 2;
  const WC = [0.03, 0.018, 0.012, 0.0075]; // 線の太さ（器半径=1）
  const TH = [1, 1.6, 2.3]; //                漆の厚みごとの太さ
  const Look = (F.Look = { WC });

  // ---------------- 粉の色（0金 1銀 2桃 3空 4緑 5〜10虹） ----------------
  const GOLD_STOPS = [
    [0, '#6e4c10'], [0.12, '#b8862a'], [0.22, '#f2cf6c'], [0.3, '#c8952f'], [0.4, '#7c5813'],
    [0.5, '#d6a640'], [0.58, '#fbe39a'], [0.66, '#c08a2a'], [0.78, '#80591a'], [0.88, '#deb04c'], [1, '#6a480e'],
  ];
  const SILVER_STOPS = [
    [0, '#585e66'], [0.12, '#9aa2ac'], [0.22, '#eef2f6'], [0.3, '#aab2bc'], [0.4, '#646b74'],
    [0.5, '#bac2cc'], [0.58, '#ffffff'], [0.66, '#a2aab4'], [0.78, '#6a717a'], [0.88, '#cad2da'], [1, '#565b62'],
  ];
  const hex = (c) => '#' + c.map((v) => Math.round(F.clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  function metal(base) {
    const dark = base.map((v) => v * 0.45), light = mix(base, [255, 255, 255], 0.62);
    const D = hex(dark), M = hex(base), Lt = hex(light), M2 = hex(mix(base, light, 0.4)), D2 = hex(mix(dark, base, 0.45));
    return [[0, D], [0.12, M], [0.22, Lt], [0.3, M2], [0.4, D2], [0.5, M], [0.58, Lt], [0.66, M2], [0.78, D2], [0.88, M], [1, D]];
  }
  const RAINBOW = [[236, 84, 78], [242, 152, 60], [240, 208, 70], [96, 196, 108], [80, 142, 228], [156, 110, 226]];
  const COLORS = [
    { stops: GOLD_STOPS, base: [214, 166, 64], glow: [255, 200, 110] },
    { stops: SILVER_STOPS, base: [196, 204, 214], glow: [210, 226, 255] },
    { stops: metal([236, 140, 182]), base: [236, 140, 182], glow: [255, 170, 210] },
    { stops: metal([110, 176, 236]), base: [110, 176, 236], glow: [150, 205, 255] },
    { stops: metal([110, 192, 122]), base: [110, 192, 122], glow: [160, 230, 160] },
  ].concat(RAINBOW.map((b) => ({ stops: metal(b), base: b, glow: mix(b, [255, 255, 255], 0.35) })));
  Look.COLORS = COLORS;
  Look.css = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

  // 漆の色（ぬれ／ちょうど／乾き）
  const LAC = [
    { body: '#5c2516', inner: '#8c3e24', hi: 'rgba(255,228,205,0.7)' },
    { body: '#47190d', inner: '#65301c', hi: 'rgba(255,210,180,0.26)' },
    { body: '#2b120a', inner: '#3d1b10', hi: 'rgba(255,210,180,0.08)' },
  ];
  Look.LAC = LAC;

  // ---------------- スプライト（指紋・粉） ----------------
  const printSpr = new Map(), dustSpr = new Map();
  function printSprite(key) {
    if (printSpr.has(key)) return printSpr.get(key);
    let sp;
    if (key === 'w') sp = F.bakePrint('rgb(112,44,24)');
    else if (key === 't') sp = F.bakePrint('rgb(76,28,15)');
    else if (key === 'd') sp = F.bakePrint('rgb(44,20,11)');
    else {
      const stops = COLORS[key].stops;
      sp = F.bakePrint((g, S) => {
        const gr = g.createLinearGradient(0, 0, S, S);
        for (const [o, c] of stops) gr.addColorStop(o, c);
        return gr;
      });
    }
    printSpr.set(key, sp);
    return sp;
  }
  function dustSprite(col) {
    if (!dustSpr.has(col)) dustSpr.set(col, F.bakeDust(COLORS[col].base));
    return dustSpr.get(col);
  }

  // ---------------- 継ぎ目を状態ごとにまとめる ----------------
  // key: cls(2bit) | 厚み(2bit)<<2 | 種類(2bit)<<4 | …
  //  種類0 ひび / 1 漆: 乾き<<6 / 2 粉: 量<<6 くすみ<<8 磨き<<9 色<<10
  function segKey(s, k, now) {
    const la = s.lac[k], lb = s.lac[k + 1];
    const cls = s.cls[k];
    if (la <= 0 || lb <= 0) return s.doodle ? -1 : cls;
    // 厚みは前後の点もならして見る（段差で数珠のように見えないように）
    let L = Math.max(la, lb);
    for (let j = Math.max(0, k - 2); j <= Math.min(s.n - 1, k + 3); j++) if (s.lac[j] > L) L = s.lac[j];
    const th = Math.min(2, L - 1) | 0;
    const g = Math.min(s.gold[k], s.gold[k + 1]);
    if (g >= K.G_MIN) {
      const amt = g < K.G_THIN ? 0 : g < K.G_RICH ? 1 : 2;
      const dull = s.dull[k] + s.dull[k + 1] > 1 ? 1 : 0;
      const pol = Math.min(s.pol[k], s.pol[k + 1]) >= K.POL_OK ? 1 : 0;
      return cls | (th << 2) | (2 << 4) | (amt << 6) | (dull << 8) | (pol << 9) | (s.col[k] << 10);
    }
    const st = F.Seam.stage(Math.max(s.lacT[k], s.lacT[k + 1]), now);
    return cls | (th << 2) | (1 << 4) | (Math.max(0, st) << 6);
  }

  function build(now) {
    const map = new Map();
    for (const s of F.G.strands) {
      const xy = s.xy;
      let pk = -2, P = null;
      for (let k = 0; k < s.n - 1; k++) {
        const key = segKey(s, k, now);
        if (key < 0) { pk = -2; continue; }
        if (key !== pk) {
          P = map.get(key);
          if (!P) { P = new Path2D(); map.set(key, P); }
          P.moveTo(xy[2 * k], xy[2 * k + 1]);
        }
        P.lineTo(xy[2 * k + 2], xy[2 * k + 3]);
        pk = key;
      }
    }
    const out = { crack: [], lac: [], gold: [] };
    for (const [key, p] of map) {
      const t = (key >> 4) & 3;
      (t === 0 ? out.crack : t === 1 ? out.lac : out.gold).push([key, p]);
    }
    // 太い線を先に描いて、細い線が上に乗るように
    const byW = (a, b) => (a[0] & 3) - (b[0] & 3) || ((b[0] >> 2) & 3) - ((a[0] >> 2) & 3);
    out.lac.sort(byW);
    out.gold.sort(byW);
    return out;
  }

  // 条件に合う線だけを、(cls, 段階) ごとにまとめる
  function buildBuckets(fn) {
    const out = [[null, null, null], [null, null, null], [null, null, null], [null, null, null]];
    for (const s of F.G.strands) {
      const xy = s.xy;
      let pb = -1, pc = -1;
      for (let k = 0; k < s.n - 1; k++) {
        const b = fn(s, k);
        if (b < 0) { pb = -1; continue; }
        const c = s.cls[k];
        let P = out[c][b];
        if (!P) P = out[c][b] = new Path2D();
        if (b !== pb || c !== pc) P.moveTo(xy[2 * k], xy[2 * k + 1]);
        P.lineTo(xy[2 * k + 2], xy[2 * k + 3]);
        pb = b; pc = c;
      }
    }
    return out;
  }
  Look.buildBuckets = buildBuckets;

  function st(ctx, p, dx, dy) {
    ctx.translate(dx, dy);
    ctx.stroke(p);
    ctx.translate(-dx, -dy);
  }

  const gradCache = new Map();
  function grad(ctx, col, ang) {
    const key = col * 1000 + Math.round(ang * 100);
    if (gradCache.has(key)) return gradCache.get(key);
    const gx = Math.cos(ang), gy = Math.sin(ang);
    const g = ctx.createLinearGradient(-gx, -gy, gx, gy);
    for (const [o, c] of COLORS[col].stops) g.addColorStop(o, c);
    if (gradCache.size > 200) gradCache.clear();
    gradCache.set(key, g);
    return g;
  }
  Look.grad = grad;
  function gradAngle() {
    const G = F.G;
    return 0.7 + (G.phase === 'after' ? 0.6 * Math.sin((G.t - G.flashT0) * 0.3) : 0);
  }

  // ---------------- 継ぎ目を描く ----------------
  Look.drawSeam = function (ctx) {
    const G = F.G, now = G.t;
    if (G.pathsDirty || !G.paths || now - G.pathsT > 0.12) {
      G.paths = build(now);
      G.pathsDirty = false;
      G.pathsT = now;
    }
    const P = G.paths;
    const ang = gradAngle();
    ctx.save();
    ctx.translate(G.bc.x, G.bc.y);
    ctx.scale(G.R0, G.R0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, 1.002, 0, TAU);
    ctx.clip();

    // ひび（まだ漆の前）
    for (const [, p] of P.crack) {
      ctx.strokeStyle = 'rgba(255,244,228,0.16)';
      ctx.lineWidth = 0.0065;
      st(ctx, p, 0.0025, 0.003);
      ctx.strokeStyle = 'rgba(14,8,4,0.92)';
      ctx.lineWidth = 0.0055;
      ctx.stroke(p);
    }

    drawChip(ctx, now, ang);

    // 漆
    for (const [key, p] of P.lac) {
      const w = WC[key & 3] * TH[(key >> 2) & 3];
      const sg = (key >> 6) & 3, L = LAC[sg];
      ctx.strokeStyle = 'rgba(20,6,2,0.45)'; ctx.lineWidth = w * 1.15; st(ctx, p, w * 0.12, w * 0.18);
      ctx.strokeStyle = L.body; ctx.lineWidth = w; ctx.stroke(p);
      ctx.strokeStyle = L.inner; ctx.lineWidth = w * 0.55; st(ctx, p, -w * 0.1, -w * 0.12);
      ctx.strokeStyle = L.hi; ctx.lineWidth = w * (sg === 0 ? 0.24 : 0.18);
      if (sg === 0) {
        // ぬれた漆は光が流れるようにてかる
        ctx.setLineDash([0.028, 0.05]);
        ctx.lineDashOffset = -now * 0.07;
        st(ctx, p, -w * 0.24, -w * 0.28);
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(255,236,220,0.25)';
        ctx.lineWidth = w * 0.12;
      }
      st(ctx, p, -w * 0.24, -w * 0.28);
    }

    // 粉
    for (const [key, p] of P.gold) {
      const w = WC[key & 3] * TH[(key >> 2) & 3];
      const amt = (key >> 6) & 3, dull = (key >> 8) & 1, pol = (key >> 9) & 1, col = key >> 10;
      const gg = grad(ctx, col, ang);
      ctx.strokeStyle = 'rgba(24,12,2,0.55)'; ctx.lineWidth = w * 1.25; st(ctx, p, w * 0.14, w * 0.2);
      if (amt === 0) {
        // まばら（粉が少ない・乾きすぎ・はげた）: 漆の地に粉の点が散る、地味な線
        ctx.strokeStyle = '#3a170c'; ctx.lineWidth = w; ctx.stroke(p);
        ctx.strokeStyle = '#55261a'; ctx.lineWidth = w * 0.5; st(ctx, p, -w * 0.1, -w * 0.12);
        ctx.setLineDash([w * 0.35, w * 1.15]);
        ctx.strokeStyle = gg; ctx.lineWidth = w * 0.78; ctx.stroke(p);
        ctx.setLineDash([w * 0.18, w * 2.1]);
        ctx.lineDashOffset = w * 0.7;
        ctx.strokeStyle = 'rgba(255,246,220,0.55)'; ctx.lineWidth = w * 0.42; ctx.stroke(p);
        ctx.setLineDash([]);
        ctx.lineDashOffset = 0;
        continue;
      }
      ctx.strokeStyle = 'rgba(70,38,8,0.9)'; ctx.lineWidth = w * 1.12; ctx.stroke(p);
      ctx.strokeStyle = gg; ctx.lineWidth = w; ctx.stroke(p);
      if (dull) {
        // ぬれた漆に粉が沈んで、にごった色
        ctx.strokeStyle = 'rgba(66,30,12,0.52)'; ctx.lineWidth = w * 0.96; ctx.stroke(p);
        ctx.strokeStyle = 'rgba(255,226,170,0.14)'; ctx.lineWidth = w * 0.4; st(ctx, p, -w * 0.16, -w * 0.2);
        continue;
      }
      ctx.strokeStyle = 'rgba(70,40,6,0.35)'; ctx.lineWidth = w * 0.42; st(ctx, p, w * 0.2, w * 0.24);
      ctx.strokeStyle = `rgba(255,236,170,${pol ? 0.42 : 0.22})`; ctx.lineWidth = w * 0.46; st(ctx, p, -w * 0.16, -w * 0.2);
      ctx.strokeStyle = `rgba(255,252,232,${pol ? 0.9 : amt === 2 ? 0.45 : 0.3})`; ctx.lineWidth = w * 0.13; st(ctx, p, -w * 0.24, -w * 0.29);
    }

    if (P.gold.length) drawGoldLight(ctx, now, P);
    drawHot(ctx, now);
    drawFlashPulse(ctx, now);
    drawFronts(ctx);
    ctx.restore();
  };

  function drawGoldLight(ctx, now, P) {
    const G = F.G;
    ctx.globalCompositeOperation = 'lighter';
    // にじむ光（稲妻のあと）
    const bl = G.bloom * F.PALETTES[G.pal].bloom * (G.result ? [0.55, 0.55, 1, 1.25][G.result.grade] : 1);
    if (bl > 0.01) {
      for (const [key, p] of P.gold) {
        const w = WC[key & 3] * TH[(key >> 2) & 3];
        const c = COLORS[key >> 10].glow;
        const k = ((key >> 6) & 3) === 0 ? 0.45 : 1;
        ctx.strokeStyle = Look.css(c, 0.05 * bl * k); ctx.lineWidth = w * 4.5; ctx.stroke(p);
        ctx.strokeStyle = Look.css(mix(c, [255, 255, 255], 0.3), 0.08 * bl * k); ctx.lineWidth = w * 2.2; ctx.stroke(p);
      }
    }
    // 向きによるきらめき（磨いた所だけ）
    const hx = Math.cos(G.lightAz), hy = Math.sin(G.lightAz);
    const after = G.phase === 'after' || G.phase === 'outro';
    const GB = buildBuckets((s, k) => {
      if (Math.min(s.gold[k], s.gold[k + 1]) < K.G_THIN) return -1;
      if (Math.min(s.pol[k], s.pol[k + 1]) < K.POL_OK) return -1;
      let o = 1 - Math.abs(s.dir[2 * k] * hx + s.dir[2 * k + 1] * hy);
      o = o * o * o;
      const v = after ? o * (0.38 + 0.95 * F.beamI(s.xy[2 * k], s.xy[2 * k + 1])) : o * 0.55;
      return v > 0.7 ? 2 : v > 0.45 ? 1 : v > 0.25 ? 0 : -1;
    });
    const al = [0.22, 0.42, 0.78];
    for (let c = 0; c < 4; c++) {
      for (let b = 0; b < 3; b++) {
        const p = GB[c][b];
        if (!p) continue;
        const w = WC[c];
        ctx.strokeStyle = `rgba(255,246,214,${al[b]})`;
        ctx.lineWidth = w * 0.45;
        st(ctx, p, -w * 0.18, -w * 0.22);
        if (b === 2 && after) {
          ctx.strokeStyle = 'rgba(255,220,150,0.12)';
          ctx.lineWidth = w * 3;
          ctx.stroke(p);
        }
      }
    }
    // 粉のつぶ（たっぷりの所ほど多い）
    ctx.fillStyle = 'rgba(255,250,225,0.85)';
    ctx.beginPath();
    const sz = 0.0045;
    for (const sp of G.specks) {
      const s = sp.s;
      if (s.gold[sp.k] < K.G_THIN) continue;
      if (Math.sin(now * sp.sp + sp.ph) < (s.gold[sp.k] >= K.G_RICH ? 0.35 : 0.65)) continue;
      ctx.rect(sp.x - sz / 2, sp.y - sz / 2, sz, sz);
    }
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  // 粉がついた直後の熱い光
  function drawHot(ctx, now) {
    const G = F.G;
    if (now - G.lastGold > 0.7) return;
    const HB = buildBuckets((s, k) => {
      if (Math.min(s.gold[k], s.gold[k + 1]) < K.G_MIN) return -1;
      const age = now - Math.max(s.goldT[k], s.goldT[k + 1]);
      return age < 0.12 ? 2 : age < 0.3 ? 1 : age < 0.6 ? 0 : -1;
    });
    ctx.globalCompositeOperation = 'lighter';
    const al = [0.22, 0.45, 0.85];
    for (let c = 0; c < 4; c++) {
      for (let b = 0; b < 3; b++) {
        const p = HB[c][b];
        if (!p) continue;
        const w = WC[c];
        ctx.strokeStyle = `rgba(255,200,110,${al[b] * 0.16})`; ctx.lineWidth = w * 2.8; ctx.stroke(p);
        ctx.strokeStyle = `rgba(255,240,190,${al[b] * 0.7})`; ctx.lineWidth = w * 1.1; ctx.stroke(p);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // 稲妻の脈動：粉のついた所だけを、衝撃点から先端がまぶしく走る
  function drawFlashPulse(ctx, now) {
    const G = F.G;
    if (G.phase !== 'flash') return;
    const pos = (now - G.flashT0) * G.flashSp;
    if (pos > G.maxD0 + 1.6) return;
    const gr = G.result ? G.result.grade : 2;
    const tint = COLORS[G.result ? G.result.cols[0] : 0].glow;
    const PB = buildBuckets((s, k) => {
      if (Math.min(s.gold[k], s.gold[k + 1]) < K.G_MIN) return -1;
      const e = pos - s.d0[k];
      const v = e < 0 ? Math.exp(-(e * e) / 0.0025) : Math.exp(-e / 0.5);
      return v > 0.75 ? 2 : v > 0.4 ? 1 : v > 0.15 ? 0 : -1;
    });
    ctx.globalCompositeOperation = 'lighter';
    const al = [0.3, 0.6, 1].map((a) => a * (gr <= 1 ? 0.55 : 1));
    for (let c = 0; c < 4; c++) {
      for (let b = 0; b < 3; b++) {
        const p = PB[c][b];
        if (!p) continue;
        const w = WC[c];
        ctx.strokeStyle = Look.css(tint, al[b] * 0.12); ctx.lineWidth = w * 4.2; ctx.stroke(p);
        ctx.strokeStyle = Look.css(mix(tint, [255, 255, 255], 0.5), al[b] * 0.45); ctx.lineWidth = w * 1.9; ctx.stroke(p);
        ctx.strokeStyle = `rgba(255,253,242,${al[b]})`; ctx.lineWidth = w * 0.75; ctx.stroke(p);
      }
    }
    // 先端の光の玉
    for (const s of G.strands) {
      if (pos < s.d0[0] || pos > s.d0[s.n - 1]) continue;
      let k = 0;
      while (k < s.n - 1 && s.d0[k] < pos) k++;
      if (s.gold[k] < K.G_MIN) continue;
      const r = (s.kind === 0 ? 0.2 : 0.12) * (gr <= 1 ? 0.7 : 1);
      ctx.drawImage(F.SPR.glow, s.xy[2 * k] - r / 2, s.xy[2 * k + 1] - r / 2, r, r);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawFronts(ctx) {
    const G = F.G;
    if (!G.fronts.length) return;
    for (const f of G.fronts) {
      const p = F.Seam.frontPos(f);
      if (f.kind === 'lac') {
        // 流れる漆の先：ぬれた丸い玉
        ctx.fillStyle = '#7a321c';
        ctx.beginPath(); ctx.arc(p[0], p[1], 0.016, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,230,210,0.75)';
        ctx.beginPath(); ctx.arc(p[0] - 0.005, p[1] - 0.006, 0.005, 0, TAU); ctx.fill();
        continue;
      }
      ctx.globalCompositeOperation = 'lighter';
      const r = f.kind === 'pol' ? 0.11 : 0.16;
      ctx.globalAlpha = f.kind === 'pol' ? 0.7 : 1;
      ctx.drawImage(F.SPR.glow, p[0] - r / 2, p[1] - r / 2, r, r);
      ctx.drawImage(F.SPR.glow, p[0] - 0.03, p[1] - 0.03, 0.06, 0.06);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  // ---------------- 欠け ----------------
  function drawChip(ctx, now, ang) {
    const ch = F.G.chip;
    if (!ch.lac && ch.gold < K.G_MIN) return;
    const c = ch.center;
    const sg = Math.max(0, F.Seam.stage(ch.lacT, now));
    ctx.fillStyle = LAC[sg].body;
    ctx.fill(ch.path);
    let g = ctx.createRadialGradient(c[0] - 0.02, c[1] - 0.025, 0, c[0], c[1], 0.12);
    g.addColorStop(0, sg === 0 ? 'rgba(255,190,160,0.55)' : 'rgba(255,170,140,0.3)');
    g.addColorStop(1, 'rgba(120,40,20,0)');
    ctx.fillStyle = g;
    ctx.fill(ch.path);
    if (ch.gold < K.G_MIN) return;
    const ga = Math.min(1, (now - ch.goldT) / 0.4 + 0.3);
    ctx.globalAlpha = ch.gold < K.G_THIN ? 0.55 : ga;
    ctx.fillStyle = grad(ctx, ch.col, ang);
    ctx.fill(ch.path);
    if (ch.dull > 0.5) { ctx.fillStyle = 'rgba(66,30,12,0.5)'; ctx.fill(ch.path); }
    else {
      g = ctx.createRadialGradient(c[0] - 0.025, c[1] - 0.03, 0, c[0] - 0.01, c[1] - 0.01, 0.1);
      const a = ch.pol >= K.POL_OK ? 0.8 : 0.35;
      g.addColorStop(0, `rgba(255,250,215,${a})`);
      g.addColorStop(0.5, `rgba(255,230,150,${a * 0.25})`);
      g.addColorStop(1, 'rgba(255,220,140,0)');
      ctx.fillStyle = g;
      ctx.fill(ch.path);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(90,58,12,0.55)';
    ctx.lineWidth = 0.005;
    ctx.stroke(ch.path);
    const bl = F.G.bloom;
    if (bl > 0.01 && ch.dull <= 0.5) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = bl * 0.12;
      ctx.fillStyle = Look.css(COLORS[ch.col].glow, 1);
      ctx.fill(ch.path);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
  }

  // ---------------- 指紋・たれ（器の中） ----------------
  Look.drawMarks = function (ctx) {
    const G = F.G, now = G.t;
    if (!G.prints.length && !G.drips.length) return;
    ctx.save();
    ctx.translate(G.bc.x, G.bc.y);
    ctx.scale(G.R0, G.R0);
    ctx.beginPath();
    ctx.arc(0, 0, 0.995, 0, TAU);
    ctx.clip();
    for (const d of G.drips) drawDrip(ctx, d, now);
    for (const m of G.prints) {
      const gilded = m.gold >= K.G_MIN;
      const sg = Math.max(0, F.Seam.stage(m.lacT, now));
      const key = gilded ? m.col : ['w', 't', 'd'][sg];
      const sp = printSprite(key);
      const a = Math.min(1, m.dirt * 1.6) * (gilded ? (m.gold < K.G_THIN ? 0.6 : 1) : m.a * 0.9);
      if (a <= 0.01) continue;
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.rot);
      ctx.globalAlpha = a;
      const w = m.s * 2, h = m.s * 2 * m.el;
      ctx.drawImage(sp, -w / 2, -h / 2, w, h);
      if (gilded && m.pol >= K.POL_OK) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a * (0.25 + 0.2 * Math.sin(now * 3 + m.x * 9));
        ctx.drawImage(sp, -w / 2, -h / 2, w, h);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  };

  function drawDrip(ctx, d, now) {
    const gilded = d.gold >= K.G_MIN;
    const sg = Math.max(0, F.Seam.stage(d.lacT, now));
    const a = Math.min(1, d.dirt * 1.6);
    if (a <= 0.01) return;
    ctx.globalAlpha = a;
    const body = gilded ? null : LAC[sg].body;
    const fill = gilded ? grad(ctx, d.col, 0.7) : body;
    // 流れたあと（細くなる尾）
    const dx = d.x - d.ox, dy = d.y - d.oy, L = Math.hypot(dx, dy);
    if (L > 0.01) {
      const nx = -dy / L, ny = dx / L;
      const w0 = d.r * 0.3, w1 = d.r * 0.85;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(d.ox + nx * w0, d.oy + ny * w0);
      ctx.lineTo(d.x + nx * w1, d.y + ny * w1);
      ctx.lineTo(d.x - nx * w1, d.y - ny * w1);
      ctx.lineTo(d.ox - nx * w0, d.oy - ny * w0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(20,6,2,0.4)';
    ctx.beginPath(); ctx.arc(d.x + d.r * 0.15, d.y + d.r * 0.22, d.r, 0, TAU); ctx.fill();
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, TAU); ctx.fill();
    if (gilded && d.dull > 0.5) { ctx.fillStyle = 'rgba(66,30,12,0.5)'; ctx.fill(); }
    const hiA = gilded ? (d.pol >= K.POL_OK ? 0.95 : 0.6) : [0.75, 0.3, 0.1][sg];
    ctx.fillStyle = `rgba(255,246,230,${hiA})`;
    ctx.beginPath(); ctx.arc(d.x - d.r * 0.32, d.y - d.r * 0.36, d.r * 0.28, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // ---------------- こぼれた粉（器の底と机） ----------------
  Look.drawSpills = function (ctx) {
    const G = F.G;
    if (!G.spills.length) return;
    ctx.save();
    ctx.translate(G.bc.x, G.bc.y);
    ctx.scale(G.R0, G.R0);
    for (const m of G.spills) {
      const a = Math.min(1, m.dirt) * Math.min(1, 0.4 + m.amt);
      if (a <= 0.01) continue;
      ctx.globalAlpha = a;
      const r = m.r * (0.6 + 0.4 * Math.min(1, m.dirt));
      ctx.drawImage(dustSprite(m.col), m.x - r, m.y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  };
})();
