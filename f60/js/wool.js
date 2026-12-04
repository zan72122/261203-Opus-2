'use strict';
// 羊毛のかたまり（ふわふわ → 濡れる → 転がして玉 → ぎゅっと縮む）
(function () {
  const M = F60.U;
  const { clamp, lerp, smooth, rng, mix, mul, lighten, css, wetColor, canvas, TAU } = M;
  const NP = 7; // 繊維1本あたりの点数
  const LOOSE = 1.45; // 転がし途中のゆるい玉の大きさ（仕上がりに対する比）

  // 繊維の生成（正規化座標：半径1 ≒ かたまりの半径）
  function pickCol(r, wts) { let u = r() * wts.sum; for (let i = 0; i < wts.length; i++) { u -= wts[i]; if (u <= 0) return i; } return 0; }
  function colWeights(nC, accentFrac) {
    const w = nC <= 1 ? [1] : nC === 2 ? [1 - accentFrac, accentFrac] : new Array(nC).fill(1);
    w.sum = w.reduce((a, b) => a + b, 0); return w;
  }
  function genFibers(r, n, bundles, wts) {
    const hasAccent = wts.length > 1;
    const out = [];
    const flow = r() * TAU;
    const bs = [];
    for (let b = 0; b < bundles; b++) {
      const rad = Math.pow(r(), 0.6) * 0.78, ang = r() * TAU;
      bs.push({
        cx: Math.cos(ang) * rad, cy: Math.sin(ang) * rad,
        dir: flow + r.gauss() * 0.75 + (r() < 0.25 ? Math.PI / 2 : 0),
        len: 0.35 + r() * 0.55, wid: 0.07 + r() * 0.2,
        col: pickCol(r, wts),
      });
    }
    for (let i = 0; i < n; i++) {
      const fly = r() < 0.13;
      let cx, cy, dir, L, A, K, ph, bend, col;
      if (!fly) {
        const b = bs[Math.floor(r() * bs.length)];
        const across = r.gauss() * b.wid, along = r.gauss() * 0.16 * b.len;
        const ux = Math.cos(b.dir), uy = Math.sin(b.dir);
        cx = b.cx + ux * along - uy * across; cy = b.cy + uy * along + ux * across;
        dir = b.dir + r.gauss() * 0.14;
        L = b.len * (0.55 + r() * 0.6);
        A = 0.014 + r() * 0.03; K = 1.0 + r() * 1.6;
        col = b.col;
        if (hasAccent && r() < 0.08) col = (col + 1 + Math.floor(r() * (wts.length - 1))) % wts.length;
      } else {
        const a = r() * TAU, rad = 0.55 + r() * 0.45;
        cx = Math.cos(a) * rad; cy = Math.sin(a) * rad;
        dir = a + (r() - 0.5) * 1.6;
        L = 0.25 + r() * 0.5; A = 0.03 + r() * 0.06; K = 1 + r() * 2.5;
        col = pickCol(r, wts);
      }
      ph = r() * TAU; bend = (r() - 0.5) * 0.5;
      const ux = Math.cos(dir), uy = Math.sin(dir);
      const pts = new Float32Array(NP * 2);
      for (let k = 0; k < NP; k++) {
        const s = k / (NP - 1) - 0.5;
        const along = s * L;
        const across = A * Math.sin(TAU * K * s + ph) + bend * (s * s * 4 - 1) * L * 0.25;
        pts[k * 2] = cx + ux * along - uy * across;
        pts[k * 2 + 1] = cy + uy * along + ux * across;
      }
      const u = r();
      out.push({ pts, col, shade: u < 0.27 ? 0 : u < 0.78 ? 1 : 2, fly, A, cx, cy });
    }
    return out;
  }

  // 円盤 → 球（ランベルト正積写像の逆）：中心は手前の極、ふちは裏側へ回り込む
  function toSphere(x, y, r, out, o) {
    const rr = Math.hypot(x, y);
    const rho = Math.min(rr / 1.22, 0.999);
    const th = 2 * Math.asin(rho);
    const ph = Math.atan2(y, x);
    let sx = Math.sin(th) * Math.cos(ph), sy = Math.sin(th) * Math.sin(ph), sz = Math.cos(th);
    // からまり
    sx += (r() - 0.5) * 0.07; sy += (r() - 0.5) * 0.07; sz += (r() - 0.5) * 0.07;
    const l = Math.hypot(sx, sy, sz);
    out[o] = sx / l; out[o + 1] = sy / l; out[o + 2] = sz / l;
  }

  const SHADE_K = [0.78, 1.0, 1.0];
  const SHADE_L = [0, 0, 0.28];
  const SHADE_A = [0.4, 0.45, 0.42];
  const SHADE_W = [1.05, 0.85, 0.62];

  class Tuft {
    constructor(o) {
      this.idx = o.idx;
      this.x = o.x; this.y = o.y; this.R = o.R; this.ballR = o.ballR;
      this.colors = o.colors; this.pattern = o.pattern; this.seed = o.seed;
      this.ss = o.ss; this.U = o.U;
      this.F = 0; this.wet = 0; this.shrink = 0; this.finalA = 0; this.squash = 0;
      this.gloss = 0; this.fiberA = 1; this.quiver = 0;
      this.M = [1, 0, 0, 0, 1, 0, 0, 0, 1];
      this.vx = 0; this.vy = 0; this.spin = 0;
      this.breath = Math.random() * TAU;
      this.blobs = []; this.compDirty = false; this.comp = null; this.wetDone = false;
      this.hop = 0; // 余韻での跳ね
      this.pullX = 0; this.pullY = 0; this.pullVX = 0; this.pullVY = 0; this.time = Math.random() * 10;
      this.alpha = 1;
      // ---- 遊びの状態（どう触ったかで結果が変わる）
      this.felt = 0;        // フェルト化の度合い（0:ばらばら 〜 0.85-1.12:ちょうど 〜 1.3超:カチカチ）
      this.water = 0;       // しみこみ過ぎの水（びしょびしょ）
      this.swell = 0;       // ふくらみ（お湯を注ぎつづけると）
      this.flat = 0;        // ぎゅーっと押した平たさ
      this.elong = 0; this.elongA = 0; // 往復こすりの伸び
      this.tens = [0, 0, 0]; // こすった向きの統計
      this.rough = 0;       // ごしごし強すぎ
      this.cold = 0; this.warm = 0;
      this.done = false; this.res = null; this.shock = null; this.broken = false; this.hat = false;
      this.finalR = o.ballR; this.shrinkBase = 0; this.loosenT = 1; this.loosenFrom = 0;
      this.mixN = o.mixN || 1; this.src = o.src || [o.colors[0]];
      this.group = null; this.gdx = 0; this.gdy = 0;
      this.combo = 0; this.lastPoke = -9; this.dimple = 0; this.dimX = 0; this.dimY = 0; this.hardHint = 0;
      this.pourStreak = 0; this.held = false; this.dryRub = 0;
      const r = rng(o.seed);
      this.r = r;
      const nC = Math.min(3, this.colors.length);
      this.nC = nC;
      this.wts = colWeights(nC, o.mixN > 1 ? 0.5 : 0.32);
      // 生きた繊維
      this.fibers = genFibers(r, o.nFibers || 240, 22, this.wts);
      const nf = this.fibers.length;
      this.sph = new Float32Array(nf * NP * 3);
      this.dispX = new Float32Array(nf); this.dispY = new Float32Array(nf);
      this.fwet = new Float32Array(nf);
      this.order = [];
      for (let i = 0; i < nf; i++) {
        const f = this.fibers[i];
        for (let k = 0; k < NP; k++) toSphere(f.pts[k * 2], f.pts[k * 2 + 1], r, this.sph, (i * NP + k) * 3);
      }
      // 描画グループ（色×濃淡）
      this.groups = [];
      for (let c = 0; c < nC; c++) for (let s = 0; s < 3; s++) this.groups.push({ c, s, list: [] });
      for (let i = 0; i < nf; i++) this.groups[this.fibers[i].col * 3 + this.fibers[i].shade].list.push(i);
      // 色テーブル [group][wetBucket]
      this.styles = this.groups.map((g) => {
        const base = this.colors[g.c] || this.colors[0];
        const dry = lighten(mul(base, SHADE_K[g.s]), SHADE_L[g.s]);
        const wt = lighten(mul(wetColor(base), g.s === 0 ? 0.92 : 1.02), SHADE_L[g.s] * 0.8);
        return [0, 1, 2].map((b) => {
          const t = b / 2;
          return { col: css(mix(dry, wt, t), SHADE_A[g.s] + t * (g.s === 0 ? 0.02 : 0.12)), w: SHADE_W[g.s] * (1 + t * 0.25) };
        });
      });
      this.wetPts = [];
      for (let i = 0; i < 40; i++) { const a = i * 2.39996, rr = Math.sqrt((i + 0.5) / 40) * 0.95; this.wetPts.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
      this.buildClouds();
      this.fuzzy = null; this.final = null;
    }

    // ふわふわの見た目（静止部分）を事前描画：綿のようなふくらみ＋細かく縮れた繊維
    buildClouds() {
      const R = this.R, ss = this.ss;
      const ext = 1.4;
      const S = Math.ceil(R * ext * 2 * ss);
      this.cloudExt = ext; this.cloudS = S;
      const rr = rng(this.seed + 77);
      const nC = this.nC, hasAcc = nC > 1, wts = this.wts;
      const puffs = [];
      for (let i = 0; i < 46; i++) {
        const rad = Math.pow(rr(), 0.75) * 0.7, a = rr() * TAU;
        puffs.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad * 0.94, r: (0.15 + rr() * 0.2) * (1.1 - rad * 0.45), col: pickCol(rr, wts), k: 0.93 + rr() * 0.14 });
      }
      const flow = rr() * TAU;
      const fib = [];
      const NF = 2100;
      for (let i = 0; i < NF; i++) {
        const fly = rr() < 0.09;
        let cx, cy, dir, L, A, K, col;
        if (!fly) {
          const p = puffs[Math.floor(rr() * puffs.length)];
          const a = rr() * TAU, d = Math.sqrt(rr()) * p.r * 1.15;
          cx = p.x + Math.cos(a) * d; cy = p.y + Math.sin(a) * d;
          dir = flow + rr.gauss() * 0.85;
          L = 0.16 + rr() * 0.4; A = 0.01 + rr() * 0.02; K = 2 + rr() * 3.5; col = p.col;
          if (hasAcc && rr() < 0.1) col = (col + 1 + Math.floor(rr() * (nC - 1))) % nC;
        } else {
          const a = rr() * TAU, rad = 0.66 + rr() * 0.36;
          cx = Math.cos(a) * rad; cy = Math.sin(a) * rad;
          dir = a + (rr() - 0.5) * 1.8; L = 0.22 + rr() * 0.42; A = 0.022 + rr() * 0.035; K = 1.5 + rr() * 2.5;
          col = pickCol(rr, wts);
        }
        fib.push({ cx, cy, dir, L, A, K, ph: rr() * TAU, bend: (rr() - 0.5) * 0.6, col, sh: rr(), fly });
      }
      this._cloudData = { puffs, fib };
      this.cloudDry = this.makeCloud(false);
      this.cloudWet = null;
    }
    ensureWetCloud() { if (!this.cloudWet) this.cloudWet = this.makeCloud(true); return this.cloudWet; }
    *wetCloudSteps() { if (!this.cloudWet) { const c = yield* this.makeCloudSteps(true); if (!this.cloudWet) this.cloudWet = c; } }
    makeCloud(wet) { return F60.S.runSteps(this.makeCloudSteps(wet)); }
    *makeCloudSteps(wet) {
      const { puffs, fib } = this._cloudData;
      const R = this.R, ss = this.ss, U = this.U, S = this.cloudS;
      const c = canvas(S, S), x = c.getContext('2d');
      x.translate(S / 2, S / 2);
      const K = R * ss * (wet ? 0.9 : 1);
      const cols = this.colors.slice(0, this.nC).map((q) => (wet ? wetColor(q) : q));
      // 下地
      let g = x.createRadialGradient(0, 0, 0, 0, 0, K * 0.9);
      g.addColorStop(0, css(cols[0], wet ? 0.88 : 0.8)); g.addColorStop(0.55, css(cols[0], wet ? 0.62 : 0.5)); g.addColorStop(1, css(cols[0], 0));
      x.fillStyle = g; x.fillRect(-K, -K, K * 2, K * 2);
      // ふくらみ：下側の影 → 上側の光
      for (const p of puffs) {
        const X = p.x * K, Y = p.y * K, Rr = p.r * K, col = mul(cols[p.col], p.k);
        g = x.createRadialGradient(X + Rr * 0.22, Y + Rr * 0.28, 0, X + Rr * 0.22, Y + Rr * 0.28, Rr);
        g.addColorStop(0, css(mul(col, 0.66), wet ? 0.45 : 0.42)); g.addColorStop(1, css(mul(col, 0.66), 0));
        x.fillStyle = g; x.fillRect(X - Rr, Y - Rr, Rr * 2.5, Rr * 2.5);
      }
      for (const p of puffs) {
        const X = p.x * K, Y = p.y * K, Rr = p.r * K, col = mul(cols[p.col], p.k);
        g = x.createRadialGradient(X - Rr * 0.22, Y - Rr * 0.28, 0, X - Rr * 0.1, Y - Rr * 0.12, Rr * 0.95);
        g.addColorStop(0, css(lighten(col, wet ? 0.05 : 0.26), wet ? 0.55 : 0.62)); g.addColorStop(0.55, css(lighten(col, 0.06), wet ? 0.34 : 0.34)); g.addColorStop(1, css(col, 0));
        x.fillStyle = g; x.fillRect(X - Rr * 1.3, Y - Rr * 1.3, Rr * 2.6, Rr * 2.6);
      }
      yield;
      // 繊維
      const NPc = 11;
      const pts = new Float32Array(NPc * 2);
      const sk = [0.74, 1.0, 1.0], sl = [0, 0.06, 0.38];
      const al = wet ? [0.3, 0.44, 0.34] : [0.32, 0.36, 0.42];
      const wd = wet ? [1.25, 1.0, 0.75] : [0.85, 0.68, 0.52];
      x.lineCap = 'round'; x.lineJoin = 'round';
      for (let pass = 0; pass < 3; pass++) {
        for (let ci = 0; ci < this.nC; ci++) {
          x.strokeStyle = css(lighten(mul(cols[ci], sk[pass]), sl[pass] * (wet ? 0.5 : 1)), al[pass]);
          x.lineWidth = wd[pass] * ss * (U / 10);
          x.beginPath();
          for (const f of fib) {
            const fp = f.sh < 0.28 ? 0 : f.sh < 0.8 ? 1 : 2;
            if (fp !== pass || f.col !== ci) continue;
            const ux = Math.cos(f.dir), uy = Math.sin(f.dir);
            const A = f.A * (wet ? 0.3 : 1), pull = wet && f.fly ? 0.74 : 1;
            for (let k = 0; k < NPc; k++) {
              const s2 = k / (NPc - 1) - 0.5, along = s2 * f.L;
              const across = A * Math.sin(TAU * f.K * s2 + f.ph) + f.bend * (s2 * s2 * 4 - 1) * f.L * 0.25;
              pts[k * 2] = (f.cx + ux * along - uy * across) * K * pull;
              pts[k * 2 + 1] = (f.cy + uy * along + ux * across) * K * pull;
            }
            x.moveTo(pts[0], pts[1]);
            for (let k = 1; k < NPc - 1; k++) x.quadraticCurveTo(pts[k * 2], pts[k * 2 + 1], (pts[k * 2] + pts[k * 2 + 2]) / 2, (pts[k * 2 + 1] + pts[k * 2 + 3]) / 2);
            x.lineTo(pts[(NPc - 1) * 2], pts[(NPc - 1) * 2 + 1]);
          }
          x.stroke();
          yield;
        }
      }
      // かたまり全体の立体感（羊毛の上だけに陰影）
      x.globalCompositeOperation = 'source-atop';
      g = x.createLinearGradient(-K * 0.8, -K * 0.9, K * 0.8, K * 0.9);
      g.addColorStop(0, wet ? 'rgba(255,255,255,0.12)' : 'rgba(255,250,240,0.2)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(25,10,30,0.24)');
      x.fillStyle = g; x.fillRect(-S / 2, -S / 2, S, S);
      x.globalCompositeOperation = 'source-over';
      if (wet) {
        // ぬれたつや：繊維に沿った細い光と石けん水の膜
        x.strokeStyle = 'rgba(255,255,255,0.3)';
        x.lineWidth = 0.6 * ss * (U / 10);
        x.beginPath();
        for (let i = 0; i < fib.length; i += 7) {
          const f = fib[i]; if (f.fly) continue;
          const ux = Math.cos(f.dir), uy = Math.sin(f.dir);
          const X = f.cx * K - ss, Y = f.cy * K - ss, L = f.L * K * 0.3;
          x.moveTo(X - ux * L, Y - uy * L); x.lineTo(X + ux * L, Y + uy * L);
        }
        x.stroke();
        g = x.createRadialGradient(-K * 0.3, -K * 0.35, 0, 0, 0, K * 0.85);
        g.addColorStop(0, 'rgba(255,255,255,0.18)'); g.addColorStop(0.6, 'rgba(255,255,255,0.05)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g; x.beginPath(); x.arc(0, 0, K * 0.85, 0, TAU); x.fill();
      }
      return c;
    }

    // ジョブキュー用：玉スプライト
    *fuzzySteps() { if (this.fuzzy) return; const f = yield* F60.S.renderFeltSteps({ shape: 'ball', r: this.ballR * LOOSE, colors: this.colors, pattern: this.colors[1] ? this.pattern : 'solid', fuzz: 1, seed: this.seed + 5, ss: this.ss }); if (!this.fuzzy && !this.disposed) this.fuzzy = f; }
    buildFuzzy() {
      if (this.fuzzy) return;
      this.fuzzy = F60.S.renderFelt({ shape: 'ball', r: this.ballR * LOOSE, colors: this.colors, pattern: this.colors[1] ? this.pattern : 'solid', fuzz: 1, seed: this.seed + 5, ss: this.ss });
    }

    // ------------------------------------------------ 濡らす
    pour(wx, wy, amount) {
      const lx = (wx - this.x) / this.R, ly = (wy - this.y) / this.R;
      const d = Math.hypot(lx, ly);
      if (d > 1.5) return 0;
      let best = null, bd = 1e9;
      for (const b of this.blobs) { const dd = Math.hypot(b.x - lx, b.y - ly); if (dd < bd) { bd = dd; best = b; } }
      if (best && bd < Math.max(0.22, best.r * 0.55)) {
        best.r = Math.min(2.0, best.r + amount * 1.6);
        best.x = lerp(best.x, lx, 0.04); best.y = lerp(best.y, ly, 0.04);
        best.wick = 1;
      } else if (this.blobs.length < 14) {
        this.blobs.push({ x: lx, y: ly, r: 0.18 + amount, wick: 1 });
      } else if (best) best.r = Math.min(1.7, best.r + amount);
      this.compDirty = true;
      return 1;
    }
    soakAll(dt) {
      // 自然に染みわたる
      let any = false;
      for (const b of this.blobs) {
        if (b.wick > 0 && b.r < 1.3) { b.r += dt * 0.22 * b.wick; b.wick = Math.max(0, b.wick - dt * 0.25); any = true; }
      }
      if (any) this.compDirty = true;
    }
    recomputeWet() {
      let cov = 0;
      for (const p of this.wetPts) cov += this.wetAt(p[0], p[1]);
      this.wet = cov / this.wetPts.length;
      const fb = this.fibers;
      for (let i = 0; i < fb.length; i++) this.fwet[i] = this.wetAt(fb[i].cx, fb[i].cy);
      if (this.wet > 0.985 && !this.wetDone) { this.wetDone = true; this.comp = null; }
    }
    wetAt(x, y) {
      let w = 0;
      for (const b of this.blobs) {
        const d = Math.hypot(x - b.x, y - b.y);
        const v = 1 - smooth(b.r * 0.7, b.r, d);
        if (v > w) w = v;
      }
      return w;
    }
    forceWet(v) {
      // 強制的に全体を濡らす（自動進行の保険）
      if (v >= 1) { this.blobs = [{ x: 0, y: 0, r: 2, wick: 0 }]; }
      this.compDirty = true;
    }
    updateComp(tmp) {
      if (!this.compDirty || this.wetDone) return;
      this.compDirty = false;
      this.recomputeWet();
      if (this.wetDone) return;
      const S = this.cloudS;
      if (!this.comp) { this.comp = canvas(S, S); this.mask = canvas(Math.ceil(S / 3), Math.ceil(S / 3)); }
      const mk = this.mask.getContext('2d'), ms = this.mask.width;
      mk.clearRect(0, 0, ms, ms);
      const k = ms / 2 / this.cloudExt;
      for (const b of this.blobs) {
        const X = ms / 2 + b.x * k, Y = ms / 2 + b.y * k, Rr = b.r * k;
        const g = mk.createRadialGradient(X, Y, 0, X, Y, Rr);
        g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.68, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        mk.fillStyle = g; mk.fillRect(X - Rr, Y - Rr, Rr * 2, Rr * 2);
      }
      const tx = tmp.getContext('2d');
      tx.globalCompositeOperation = 'copy';
      tx.drawImage(this.ensureWetCloud(), 0, 0, S, S, 0, 0, S, S);
      tx.globalCompositeOperation = 'destination-in';
      tx.drawImage(this.mask, 0, 0, ms, ms, 0, 0, S, S);
      tx.globalCompositeOperation = 'source-over';
      const cx = this.comp.getContext('2d');
      cx.globalCompositeOperation = 'copy';
      cx.drawImage(this.cloudDry, 0, 0);
      cx.globalCompositeOperation = 'destination-out';
      cx.drawImage(this.mask, 0, 0, ms, ms, 0, 0, S, S);
      cx.globalCompositeOperation = 'source-over';
      cx.drawImage(tmp, 0, 0, S, S, 0, 0, S, S);
    }

    // ------------------------------------------------ 指による毛の引っぱり
    tug(px, py, vx, vy, rad, dt) {
      const R = this.R;
      const lim = rad + R * 1.3;
      if (Math.abs(px - this.x) > lim || Math.abs(py - this.y) > lim) return 0;
      const fb = this.fibers;
      const k = (1 - smooth(0.25, 0.8, this.F)) * dt * 0.9;
      let hit = 0;
      for (let i = 0; i < fb.length; i++) {
        const fx = this.x + fb[i].cx * R + this.dispX[i], fy = this.y + fb[i].cy * R + this.dispY[i];
        const d = Math.hypot(fx - px, fy - py);
        if (d < rad) {
          const w = (1 - d / rad); const ww = w * w * (fb[i].fly ? 1.6 : 1) * (1 - this.fwet[i] * 0.6);
          this.dispX[i] += vx * k * ww; this.dispY[i] += vy * k * ww;
          hit++;
        }
      }
      // かたまり全体もやわらかく伸びる（ばねで戻る）
      const dc = Math.hypot(px - this.x, py - this.y);
      if (dc < R * 1.15 && this.F < 0.3) {
        const w = (1 - dc / (R * 1.15)) * (1 - this.wet * 0.5);
        this.pullVX += vx * dt * 2.2 * w; this.pullVY += vy * dt * 2.2 * w;
      }
      return hit;
    }

    // ------------------------------------------------ 転がす
    roll(vx, vy, w, dt) {
      const rs = this.sphereR();
      const sp = Math.hypot(vx, vy) * w;
      if (sp < 1e-3) return 0;
      const ang = sp * dt / rs * 0.9;
      // ω = (-vy, vx, 0)/|v|
      const ax = -vy / Math.hypot(vx, vy), ay = vx / Math.hypot(vx, vy);
      this.rotate(ax, ay, 0, ang);
      return sp;
    }
    rotate(ax, ay, az, ang) {
      const c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
      const R = [t * ax * ax + c, t * ax * ay - s * az, t * ax * az + s * ay,
        t * ax * ay + s * az, t * ay * ay + c, t * ay * az - s * ax,
        t * ax * az - s * ay, t * ay * az + s * ax, t * az * az + c];
      const m = this.M, o = new Array(9);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = R[i * 3] * m[j] + R[i * 3 + 1] * m[3 + j] + R[i * 3 + 2] * m[6 + j];
      // 正規直交化（ずれ防止）
      this.M = o;
    }

    // 状態による大きさ：ふくらみ・平たさ・締まりすぎ
    sizeK() {
      return (1 + this.swell * 0.75) * (1 - clamp(this.felt - 1.0, 0, 0.45) * 0.6) * (1 + this.flat * 0.3);
    }
    sphereR() {
      const F = this.F;
      const base = lerp(this.R * 0.78, this.ballR * LOOSE, smooth(0, 1, F)) * this.sizeK();
      if (this.loosenT < 1) return lerp(this.loosenFrom, base, M.easeInOut(this.loosenT));
      if (this.shrink <= 0) return base;
      return this.shrinkR(this.shrinkBase || base);
    }
    shrinkR(base) {
      // ぎゅっ：ふわ玉 → 一度縮みすぎてから ぷっくり戻る
      const s = this.shrink;
      const target = this.finalR;
      // ふくらんで（ため）→ 一気に縮む
      if (s < 0.12) return base * (1 + 0.05 * Math.sin(s / 0.12 * Math.PI / 2));
      if (s < 0.45) return lerp(base * 1.05, target * 0.86, M.easeInOut((s - 0.12) / 0.33));
      const t = (s - 0.45) / 0.55;
      return target * (0.86 + 0.14 * M.easeOutBack(t, 3.2));
    }

    update(dt, time) {
      this.breath += dt * 1.3; this.time += dt;
      // 伸びのばね（少しはずんで戻る）
      const kS = 38, dS = 7.5;
      this.pullVX += (-kS * this.pullX - dS * this.pullVX) * dt; this.pullVY += (-kS * this.pullY - dS * this.pullVY) * dt;
      this.pullX += this.pullVX * dt; this.pullY += this.pullVY * dt;
      const pm = Math.hypot(this.pullX, this.pullY), pmax = this.R * 0.45;
      if (pm > pmax) { this.pullX *= pmax / pm; this.pullY *= pmax / pm; }
      const kd = Math.exp(-dt * 1.7);
      const fb = this.fibers;
      for (let i = 0; i < fb.length; i++) { this.dispX[i] *= kd; this.dispY[i] *= kd; }
      this.soakAll(dt);
      this.x += this.vx * dt; this.y += this.vy * dt;
      const kv = Math.exp(-dt * 5);
      this.vx *= kv; this.vy *= kv;
      // 惰性の回転
      if (Math.abs(this.spin) > 0.001) { this.rotate(0, 0, 1, this.spin * dt); this.spin *= Math.exp(-dt * 3); }
      if (this.quiver > 0) this.quiver = Math.max(0, this.quiver - dt);
      if (this.squash > 0) this.squash = Math.max(0, this.squash - dt * 2.5);
      if (this.dimple > 0) this.dimple = Math.max(0, this.dimple - dt * 0.8);
    }

    // ------------------------------------------------ 描画
    drawShadow(ctx) {
      const sh = F60.S.shared.shadow;
      const w = smooth(0.15, 0.85, this.F);
      const Rc = this.R;
      const rs = this.sphereR();
      const lift = this.hop;
      ctx.globalAlpha = this.alpha * lerp(0.22, 0.55, w) * (1 - lift * 0.5);
      const sr = lerp(Rc * 1.15, rs * 1.05, w) * (1 + lift * 0.4);
      const ox = lerp(Rc * 0.04, rs * 0.22, w) + lift * rs * 0.6, oy = lerp(Rc * 0.06, rs * 0.3, w) + lift * rs * 0.8;
      ctx.drawImage(sh, this.x + ox - sr, this.y + oy - sr * 0.92, sr * 2, sr * 1.84);
      if (w > 0.3) {
        ctx.globalAlpha = this.alpha * (w - 0.3) * 0.9 * (1 - lift);
        const cr = rs * 0.72;
        ctx.drawImage(sh, this.x + rs * 0.08 - cr, this.y + rs * 0.14 - cr * 0.8, cr * 2, cr * 1.6);
      }
      ctx.globalAlpha = 1;
    }

    draw(ctx, q) {
      if (this.alpha <= 0.005) return;
      const F = this.F;
      const w = smooth(0.0, 1.0, F);
      const R = this.R;
      const br = 1 + Math.sin(this.breath) * 0.012 * (1 - w);
      const qv = this.quiver > 0 ? Math.sin(this.quiver * 70) * 0.025 * this.quiver : 0;
      let sq = this.squash > 0 ? Math.sin(this.squash * Math.PI) * 0.12 : 0;
      if (this.swell > 0.05 && !this.done) sq += Math.sin(this.time * 5.2) * 0.035 * this.swell;
      const lift = 1 + this.hop * 0.35;
      const sw = (1 + this.swell * 0.75) * (1 + this.flat * 0.3);
      const Rc = R * br * (1 - this.wet * 0.08) * lift * sw;
      const rs = this.sphereR() * (1 + qv) * lift;
      const sx = (1 + sq) * (1 + qv * 0.5), sy = (1 - sq) * (1 - qv * 0.5);
      const X = this.x, Y = this.y - this.hop * rs * 0.9;
      const A = this.alpha;
      const fin = this.finalA;
      ctx.save();
      ctx.translate(X, Y);
      if (sq || qv) ctx.scale(sx, sy);
      // 往復こすりの伸び（固まった形はスプライトに焼き込み済み）
      const el = this.elong * (1 - fin);
      const elT = el > 0.01;
      if (elT) { ctx.save(); ctx.rotate(this.elongA); ctx.scale(1 + el * 0.42, 1 - el * 0.18); ctx.rotate(-this.elongA); }
      // 引っぱられた伸び
      const pm = Math.hypot(this.pullX, this.pullY);
      let stretched = false;
      if (pm > 0.5) {
        stretched = true;
        const pa = Math.atan2(this.pullY, this.pullX), e = pm / R;
        ctx.save();
        ctx.translate(this.pullX * 0.4, this.pullY * 0.4);
        ctx.rotate(pa); ctx.scale(1 + e * 0.7, 1 - e * 0.18); ctx.rotate(-pa);
      }
      // 1) ふわふわ雲
      const cloudA = (1 - smooth(0.12, 0.62, F)) * A * (1 - fin);
      if (cloudA > 0.01) {
        const img = this.wetDone ? this.ensureWetCloud() : (this.comp && this.blobs.length ? this.comp : this.cloudDry);
        const sc = lerp(1, rs / R, smooth(0, 0.7, F));
        const hs = R * this.cloudExt * Rc / R * sc / (F > 0 ? 1 : 1);
        ctx.globalAlpha = cloudA;
        if (img) ctx.drawImage(img, -hs, -hs, hs * 2, hs * 2);
      }
      if (stretched) ctx.restore();
      // 2) ふわ玉
      const fuzzA = smooth(0.18, 0.62, F) * (1 - fin) * A;
      if (fuzzA > 0.01 && this.fuzzy) {
        const fs = this.fuzzy.size / 2 * rs / (this.ballR * LOOSE);
        ctx.globalAlpha = fuzzA;
        ctx.drawImage(this.fuzzy.img, -fs, -fs, fs * 2, fs * 2);
        // ぼうし（しぼんだ）のてっぺん
        if (this.hat) {
          const cs2 = fs * 0.56;
          ctx.globalAlpha = fuzzA * 0.5;
          ctx.drawImage(F60.S.shared.shadow, -cs2 * 0.95 + rs * 0.05, -cs2 * 0.95 + rs * 0.07, cs2 * 1.9, cs2 * 1.9);
          ctx.globalAlpha = fuzzA;
          ctx.drawImage(this.fuzzy.img, -cs2, -cs2, cs2 * 2, cs2 * 2);
        }
      }
      // 3) 生きた繊維
      const fa = this.fiberA * A * (1 - fin * 0.85);
      if (fa > 0.02) this.drawFibers(ctx, q, Rc, rs, w, fa);
      // 4) 球の陰影（ふわ玉のときだけ）：平たいと弱く
      const shA = smooth(0.2, 0.75, F) * (1 - fin) * 0.8 * A * (1 - this.flat * 0.65);
      if (shA > 0.01) {
        const sh = F60.S.shared.shade, s = rs * 1.04;
        ctx.globalAlpha = shA;
        ctx.drawImage(sh, -s, -s, s * 2, s * 2);
      }
      const wetSheen = smooth(0.3, 0.9, F) * Math.min(1.4, this.wet + this.water * 0.4) * 0.28 * (1 - fin) * (1 - this.flat * 0.5);
      if (wetSheen > 0.01) {
        const g = F60.S.shared.gloss, s = rs;
        ctx.globalAlpha = Math.min(1, wetSheen) * A;
        ctx.drawImage(g, -s, -s, s * 2, s * 2);
      }
      if (elT) ctx.restore();
      // 5) 固まった玉
      if (fin > 0.01 && this.final) {
        const fs = this.final.size / 2 * rs / this.final.r;
        ctx.globalAlpha = fin * A;
        ctx.drawImage(this.final.img, -fs, -fs, fs * 2, fs * 2);
        const gl = this.gloss;
        if (gl > 0.01) {
          ctx.globalAlpha = Math.min(1, gl) * A * fin;
          ctx.drawImage(this.final.gloss, -fs, -fs, fs * 2, fs * 2);
          if (gl > 1) { ctx.globalAlpha = Math.min(1, gl - 1) * A * fin; ctx.drawImage(this.final.gloss, -fs, -fs, fs * 2, fs * 2); }
        }
      }
      // 6) ふくらみ：石けんの膜
      if (this.swell > 0.04) {
        const s = rs * 1.1;
        ctx.globalAlpha = Math.min(1, this.swell * 1.1) * A * (this.res && this.res.kind === 'balloon' ? 0.35 : 1);
        ctx.drawImage(F60.S.shared.soap, -s, -s, s * 2, s * 2);
        ctx.globalAlpha = this.swell * 0.45 * A * (1 - fin);
        ctx.drawImage(F60.S.shared.gloss, -rs, -rs, rs * 2, rs * 2);
      }
      // 7) つつかれたくぼみ
      if (this.dimple > 0.02) {
        ctx.globalAlpha = this.dimple * 0.5 * A;
        ctx.strokeStyle = 'rgba(40,25,20,0.55)'; ctx.lineWidth = rs * 0.035;
        ctx.beginPath(); ctx.arc(this.dimX * rs, this.dimY * rs, rs * 0.08 * (1.4 - this.dimple * 0.4), 0, TAU); ctx.stroke();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    drawFibers(ctx, q, Rc, rs, w, alpha) {
      const fb = this.fibers, sph = this.sph, m = this.M;
      const dX = this.dispX, dY = this.dispY;
      const zCut = lerp(-2, -0.04, smooth(0.25, 0.7, w));
      const dispK = 1 - w;
      const pxs = new Float32Array(NP * 2);
      const scaleU = this.U / 10;
      const sway = this.U * 0.35 * (1 - this.wet) * (1 - w);
      const pmg = Math.hypot(this.pullX, this.pullY) || 1;
      const pX = this.pullX * (1 - w), pY = this.pullY * (1 - w);
      const pDirX = this.pullX / pmg * 0.7, pDirY = this.pullY / pmg * 0.7;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.globalAlpha = alpha;
      const uniformWet = this.wetDone ? 2 : -1;
      for (let gi = 0; gi < this.groups.length; gi++) {
        const list = this.groups[gi].list;
        if (!list.length) continue;
        const n = Math.max(1, Math.floor(list.length * q));
        for (let b = 0; b < 3; b++) {
          if (uniformWet >= 0 && b !== uniformWet) continue;
          const st = this.styles[gi][b];
          let started = false;
          for (let li = 0; li < n; li++) {
            const i = list[li];
            if (uniformWet < 0) {
              const fw = this.fwet[i];
              const bb = fw < 0.33 ? 0 : fw < 0.7 ? 1 : 2;
              if (bb !== b) continue;
            }
            const f = fb[i];
            // 中央点の奥行きで裏側を省く
            if (w > 0.25) {
              const o = (i * NP + 3) * 3;
              const z = m[6] * sph[o] + m[7] * sph[o + 1] + m[8] * sph[o + 2];
              if (z < zCut) continue;
            }
            const wetK = 1 - this.fwet[i] * (f.fly ? 0.28 : 0.1);
            let ddx = dX[i] * dispK, ddy = dY[i] * dispK;
            // そよぐ飛び毛＋かたまりの伸びに追従
            let swx = 0, swy = 0;
            if (f.fly && sway > 0) { swx = Math.sin(this.time * 1.7 + i) * sway; swy = Math.cos(this.time * 1.3 + i * 1.7) * sway; }
            ddx += pX * (0.5 + f.cx * pDirX); ddy += pY * (0.5 + f.cy * pDirY);
            for (let k = 0; k < NP; k++) {
              const fx = f.pts[k * 2] * Rc * wetK, fy = f.pts[k * 2 + 1] * Rc * wetK;
              let x = fx, y = fy;
              if (w > 0) {
                const o = (i * NP + k) * 3;
                const a = sph[o], bq = sph[o + 1], c = sph[o + 2];
                const px = (m[0] * a + m[1] * bq + m[2] * c) * rs;
                const py = (m[3] * a + m[4] * bq + m[5] * c) * rs;
                x = fx + (px - fx) * w; y = fy + (py - fy) * w;
              }
              const kw = 0.45 + k * 0.09;
              pxs[k * 2] = x + ddx * kw + swx * kw; pxs[k * 2 + 1] = y + ddy * kw + swy * kw;
            }
            if (!started) { ctx.beginPath(); started = true; }
            ctx.moveTo(pxs[0], pxs[1]);
            for (let k = 1; k < NP - 1; k++) {
              ctx.quadraticCurveTo(pxs[k * 2], pxs[k * 2 + 1], (pxs[k * 2] + pxs[k * 2 + 2]) * 0.5, (pxs[k * 2 + 1] + pxs[k * 2 + 3]) * 0.5);
            }
            ctx.lineTo(pxs[(NP - 1) * 2], pxs[(NP - 1) * 2 + 1]);
          }
          if (started) {
            ctx.strokeStyle = st.col;
            ctx.lineWidth = st.w * scaleU * (1 - w * 0.25);
            ctx.stroke();
          }
        }
      }
    }

    // iOS Safari はキャンバスのメモリをすぐ返さないので、明示的に小さくする
    dispose() {
      const free = (c) => { if (c) { c.width = 1; c.height = 1; } };
      free(this.cloudDry); free(this.cloudWet); free(this.comp); free(this.mask);
      if (this.fuzzy) { free(this.fuzzy.img); free(this.fuzzy.gloss); }
      if (this.final) { free(this.final.img); free(this.final.gloss); }
      this.disposed = true;
      this.cloudDry = this.cloudWet = this.comp = this.mask = this.fuzzy = this.final = null;
    }

    // 画面上の見かけの半径（当たり判定用）
    visR() { return lerp(this.R * 0.95, this.sphereR(), smooth(0.1, 0.8, this.F)); }
  }

  F60.Tuft = Tuft;
})();
