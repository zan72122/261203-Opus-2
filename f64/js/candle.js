// f64 カービングキャンドル — ろうそくの3Dモデルと描画（素の Canvas 2D のみ）
//
// ろうそくは y 軸まわりの回転体（高さ 1 のモデル単位）。
// カメラは少し上から見下ろす正射影。
//   画面X = cx + sc * x
//   画面Y = topY + sc * ((1 - y) * CE + z * SE)
// 層（ロウの色）は内側→外側の順に layers に入る。
// 「めくる」花びらは、外側の層を斜めにそいだ帯（リボン）として扱い、
//   ・帯の裏（切り口）と、ろうそく本体の溝には
//     切り込みの深さに応じた「入れ子のアーチ状の虹縞」が出る。
//   ・その模様を小さなテクスチャに焼き、曲がった帯の格子にアフィン貼り付けする。
(function () {
  'use strict';
  const F = window.F64;

  const WAX = (F.WAX = [
    [226, 38, 52], // あか
    [247, 128, 28], // だいだい
    [250, 206, 40], // きいろ
    [58, 176, 82], // みどり
    [38, 122, 214], // あお
    [140, 80, 200], // むらさき
    [242, 108, 170], // ももいろ
  ]);
  const CORE = (F.CORE = [248, 243, 231]);

  const EL = 0.24;
  const SE = Math.sin(EL);
  const CE = Math.cos(EL);
  F.SE = SE;
  F.CE = CE;

  function n3(x, y, z) {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  }
  const LIT = n3(-0.45, 0.62, 0.64);
  const VIEW = [0, SE, CE];
  const HALF = n3(LIT[0] + VIEW[0], LIT[1] + VIEW[1], LIT[2] + VIEW[2]);

  // テクスチャと格子の分割
  const TW = 64, TH = 144, K = 32, PAD = 2;
  const NS = 24, NT = 4; // 花びら（長さ方向×幅方向）
  const GNS = 8, GNT = 4; // 溝
  const CW = TW / NT, CH = TH / NS, GCH = TH / GNS;
  // 彫る深さ（芯までの厚み (Rf-rc) に対する割合）: 0 あさい / 1 ふつう / 2 ふかい（芯の白がのぞく）/ 3 ふかすぎ（穴）
  const DEPTHS = (F.DEPTHS = [0.46, 0.74, 1.07, 1.62]);
  const LSTEP = TW + PAD;
  const GRID = (NS + 1) * (NT + 1);

  // ---- 共通スプライト ----
  let blob = null;
  function getBlob() {
    if (blob) return blob;
    blob = F.mkCanvas(64, 64);
    const g = blob.getContext('2d');
    const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(0,0,0,0.9)');
    rg.addColorStop(0.5, 'rgba(0,0,0,0.45)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 64, 64);
    return blob;
  }
  F.getBlob = getBlob;

  // =========================================================
  class Candle {
    constructor(layers, seed, mix) {
      this.layers = layers ? layers.slice() : [];
      // マーブル（前の色とまざった層）: 層ごとに -1 または まざった色
      this.mix = [];
      for (let i = 0; i < this.layers.length; i++) this.mix.push(mix && mix[i] !== undefined ? mix[i] : -1);
      this.seed = seed || ((Math.random() * 1e9) | 0);
      this.rc = 0.05; // 白い芯の半径
      this.Rf = 0.14; // 仕上がり半径
      this.nMax = 8;
      this.th = (this.Rf - this.rc) / this.nMax;
      this.Rvis = this.radius();
      this.flat = 0; // 0: 浸したままの丸い底 / 1: 切りそろえた平らな底
      this.gloss = 0; // つや
      this.wet = 0; // ぬれた光沢
      this.petals = [];
      this.tex = null;
      this.burnt = false;
      this.frost = 0; // 冷えて白っぽい
      this.hot = 0; // 熱くてやわらかい
    }
    addLayer(c, mixWith) {
      this.layers.push(c);
      this.mix.push(mixWith === undefined ? -1 : mixWith);
    }
    popLayer() {
      this.mix.pop();
      return this.layers.pop();
    }
    radius() {
      return this.rc + this.layers.length * this.th;
    }
    outer() {
      return this.layers.length ? WAX[this.layers[this.layers.length - 1]] : CORE;
    }

    makePetals() {
      const r = F.rng(this.seed);
      const j = (a) => 1 + (r() * 2 - 1) * a;
      const base = r() * Math.PI * 2;
      this.petals = [];
      // 上段：くるんと輪になるカール
      for (let i = 0; i < 4; i++) {
        this.petals.push({
          kind: 0,
          phi: base + (i * Math.PI) / 2 + (r() - 0.5) * 0.1,
          yb: 0.5 + (r() - 0.5) * 0.03,
          L: 0.37 * j(0.05),
          psi: 0.74,
          a1: 1.25 * j(0.08),
          a2: 4.3 * j(0.07),
        });
      }
      // 下段：外へ咲き開いて、先がくるんと反り返る花びら（ユリのよう）
      for (let i = 0; i < 4; i++) {
        this.petals.push({
          kind: 1,
          phi: base + Math.PI / 4 + (i * Math.PI) / 2 + (r() - 0.5) * 0.1,
          yb: 0.17 + (r() - 0.5) * 0.02,
          L: 0.33 * j(0.05),
          psi: 0.74,
          a1: 1.35 * j(0.07),
          a2: 0.95 * j(0.1),
          a3: 3.2 * j(0.08),
          q: 2.6,
        });
      }
      for (let k = 0; k < this.petals.length; k++) {
        const p = this.petals[k];
        p.id = k;
        p.state = 0; // 0:未 1:切っている 2:めくれている 3:完了 4:とれた（机の上のかけら）
        p.cut = 0;
        p.dl = 2; // 彫る深さ
        p.dr = 0; // 垂れ（くたっ）
        p.drT = 0;
        p.spv = 0; // 巻きすぎ（くるくる）
        p.spT = 0;
        p.pf = 1; // 硬さ（冷えていると巻きが小さい）
        p.crk = 0; // 細いヒビ
        p.wob = 0; // ぷるん
        p.q = 3; // できばえ 3:大成功 2:ふつう 1:いまいち 0:失敗のまま
        p.fixed = 0; // 直した回数
        p.off = '';
        p.P = 0;
        p.lift = 0;
        p.t = 0;
        p.cu = new Float32Array(NS + 1);
        p.cv = new Float32Array(NS + 1);
        p.cal = new Float32Array(NS + 1);
        p.wx = new Float32Array(GRID);
        p.wy = new Float32Array(GRID);
        p.wz = new Float32Array(GRID);
        p.gx = new Float32Array(GRID);
        p.gy = new Float32Array(GRID);
        // 切り口側の面（厚みぶん内側）
        p.kx = new Float32Array(GRID);
        p.ky = new Float32Array(GRID);
        p.kz = new Float32Array(GRID);
        p.hx = new Float32Array(GRID);
        p.hy = new Float32Array(GRID);
        p.tipX = 0;
        p.tipY = 0;
      }
    }

    // すべての花びらを開いた完成状態に
    finishAll() {
      if (!this.petals.length) this.makePetals();
      for (const p of this.petals) {
        if (p.state !== 4) p.state = 3;
        p.P = 1;
        p.lift = 0;
        p.cut = 1;
        p.dr = p.drT;
        p.spv = p.spT;
        p.wob = 0;
      }
      if (this.flat < 0.5) this.flat = 0;
      else this.flat = 1;
      this.gloss = 1;
      this.Rvis = this.radius();
    }

    // 花びらの結果を保存用の小さな配列に
    petalData() {
      return this.petals.map((p) => [p.state === 4 ? 1 : 0, p.dl, +p.drT.toFixed(2), p.spT, +p.pf.toFixed(2), +p.crk.toFixed(2), p.q, p.fixed]);
    }
    applyPetalData(a) {
      if (!this.petals.length) this.makePetals();
      if (!Array.isArray(a)) return;
      for (let k = 0; k < this.petals.length && k < a.length; k++) {
        const p = this.petals[k], d = a[k];
        if (!Array.isArray(d)) continue;
        p.state = d[0] ? 4 : 3;
        p.off = d[0] ? 'crack' : '';
        p.dl = F.clamp(d[1] | 0, 0, 3);
        p.drT = p.dr = +d[2] || 0;
        p.spT = p.spv = +d[3] || 0;
        p.pf = d[4] === undefined ? 1 : +d[4];
        p.crk = +d[5] || 0;
        p.q = d[6] === undefined ? 3 : d[6] | 0;
        p.fixed = d[7] | 0;
      }
    }
    // 層の色（i: 内側から数えた番号）。マーブル層は前の色とうずを巻く
    layerColor(i, t, s) {
      const c = this.layers[i];
      const m = this.mix[i];
      if (m === undefined || m < 0) return WAX[c];
      const v = Math.sin(t * 7.5 + s * 15 + 2.6 * Math.sin(s * 8 - t * 4 + i) + i * 1.7);
      return v > 0.1 ? WAX[m] : WAX[c];
    }

    // 形（深さに関係しない部分）と外側の面だけ先に作る。切り口・溝は深さごとに必要になったとき作る
    buildTextures() {
      const N = TW * TH;
      const SS = 3;
      const alpha = new Float32Array(N);
      const cutM = new Float32Array(N);
      const outM = new Float32Array(N);
      const grvM = new Float32Array(N);
      for (let py = 0; py < TH; py++) {
        for (let px = 0; px < TW; px++) {
          let a = 0;
          for (let sy = 0; sy < SS; sy++) {
            const s = (py + (sy + 0.5) / SS) / TH;
            const f = Math.pow(1 - s, 0.8);
            for (let sx = 0; sx < SS; sx++) {
              const t = ((px + (sx + 0.5) / SS) / TW) * 2 - 1;
              if (f - t * t > 0) a++;
            }
          }
          const idx = py * TW + px;
          alpha[idx] = a / (SS * SS);
          const t = ((px + 0.5) / TW) * 2 - 1;
          const s = (py + 0.5) / TH;
          const ed = Math.sqrt(Math.pow(1 - s, 0.8)) - Math.abs(t);
          cutM[idx] = 1.0 + 0.07 * s;
          outM[idx] = (0.95 + 0.1 * s) * (0.84 + 0.16 * F.smooth(ed / 0.12));
          grvM[idx] = (0.78 + 0.22 * F.smooth(ed / 0.22)) * (0.92 + 0.08 * s);
        }
      }
      const outC = new Float32Array(N * 3);
      const oc = this.outer();
      for (let i = 0; i < N; i++) {
        outC[i * 3] = oc[0];
        outC[i * 3 + 1] = oc[1];
        outC[i * 3 + 2] = oc[2];
      }
      const emptyMask = (ns, nt) => {
        const m = new Uint8Array(ns * nt);
        const ch = TH / ns, cw = TW / nt;
        for (let j = 0; j < ns; j++) {
          for (let i = 0; i < nt; i++) {
            let sum = 0;
            for (let py = j * ch; py < (j + 1) * ch; py++) {
              for (let px = i * cw; px < (i + 1) * cw; px++) sum += alpha[py * TW + px];
            }
            m[j * nt + i] = sum > 0.01 ? 0 : 1;
          }
        }
        return m;
      };
      this._tb = { alpha, cutM, grvM };
      this.tex = {
        outer: atlas(outC, alpha, outM, K),
        empty: emptyMask(NS, NT),
        gempty: emptyMask(GNS, GNT),
        cut: [],
        groove: [],
        lv: this,
      };
      // 余韻のスプライト用：使う深さだけ
      for (const p of this.petals) if (p.state !== 0) this.texLevel(p.dl);
      if (!this.petals.length || !this.tex.cut[2]) this.texLevel(2);
    }

    // 深さ dl の切り口（花びらの裏）と溝（本体のめくれた跡）のテクスチャ
    texLevel(dl) {
      const tex = this.tex;
      if (!tex) return null;
      if (tex.cut[dl]) return tex;
      const N = TW * TH;
      const SS = 3;
      const n = this.layers.length;
      const th = this.th;
      const D = (this.Rf - this.rc) * DEPTHS[dl];
      const holeThr = n * th + this.rc * 0.3;
      const tb = this._tb;
      const cutC = new Float32Array(N * 3);
      const grvC = new Float32Array(N * 3);
      for (let py = 0; py < TH; py++) {
        for (let px = 0; px < TW; px++) {
          let r = 0, g = 0, b = 0, a = 0, hr = 0, hg = 0, hb = 0, hn = 0;
          for (let sy = 0; sy < SS; sy++) {
            const s = (py + (sy + 0.5) / SS) / TH;
            const f = Math.pow(1 - s, 0.8);
            for (let sx = 0; sx < SS; sx++) {
              const t = ((px + (sx + 0.5) / SS) / TW) * 2 - 1;
              const e = f - t * t;
              if (e <= 0) continue;
              const dd = D * e;
              const k = Math.floor(dd / th);
              const c = k < n ? this.layerColor(n - 1 - k, t, s) : CORE;
              r += c[0];
              g += c[1];
              b += c[2];
              a++;
              const hq = dl === 3 ? 1 - Math.pow((s - 0.4) / 0.21, 2) - Math.pow(t / 0.34, 2) : -1;
              if (hq > 0 && dd > holeThr * 0.5) {
                // 穴：芯の向こうまで彫りぬいた暗いすきま（溝のまん中にぽっかり）
                const bey = F.smooth(hq * 2.4);
                hr += F.lerp(96, 26, bey);
                hg += F.lerp(64, 16, bey);
                hb += F.lerp(46, 12, bey);
                hn++;
              } else {
                hr += c[0] * 0.94 + 15.3;
                hg += c[1] * 0.94 + 15.3;
                hb += c[2] * 0.94 + 15.3;
              }
            }
          }
          const idx = py * TW + px;
          if (a) {
            cutC[idx * 3] = (r / a) * 0.94 + 255 * 0.06;
            cutC[idx * 3 + 1] = (g / a) * 0.94 + 255 * 0.06;
            cutC[idx * 3 + 2] = (b / a) * 0.94 + 255 * 0.06;
            grvC[idx * 3] = hr / a;
            grvC[idx * 3 + 1] = hg / a;
            grvC[idx * 3 + 2] = hb / a;
          }
        }
      }
      tex.cut[dl] = atlas(cutC, tb.alpha, tb.cutM, K);
      tex.groove[dl] = atlas(grvC, tb.alpha, tb.grvM, 1);
      return tex;
    }
    // 花びらの切り口の厚み（見た目）
    depthOf(p) {
      return (this.Rf - this.rc) * Math.min(DEPTHS[p.dl], 1.12);
    }
  }
  // 明るさ別に並べたテクスチャ（levels 段）
  function atlas(col, alpha, mulArr, levels) {
    const cv = F.mkCanvas(levels * LSTEP, TH);
    const g = cv.getContext('2d');
    const img = g.createImageData(cv.width, TH);
    const d = img.data;
    for (let L = 0; L < levels; L++) {
      const bL = levels === 1 ? 1 : 0.4 + (L * 0.88) / (levels - 1);
      for (let py = 0; py < TH; py++) {
        for (let px = 0; px < TW; px++) {
          const idx = py * TW + px;
          const al = alpha[idx];
          if (!al) continue;
          const o = (py * cv.width + L * LSTEP + px) * 4;
          const c0 = col[idx * 3], c1 = col[idx * 3 + 1], c2 = col[idx * 3 + 2];
          const m = mulArr[idx] * bL;
          if (m <= 1) {
            d[o] = c0 * m;
            d[o + 1] = c1 * m;
            d[o + 2] = c2 * m;
          } else {
            const w = Math.min(1, (m - 1) * 1.4);
            d[o] = c0 + (255 - c0) * w;
            d[o + 1] = c1 + (255 - c1) * w;
            d[o + 2] = c2 + (255 - c2) * w;
          }
          d[o + 3] = al * 255;
        }
      }
    }
    g.putImageData(img, 0, 0);
    return cv;
  }
  F.Candle = Candle;

  // ---- 花びらの曲がり方 ----
  // α(s)：帯の接線が「真上」から外側へ倒れる角度。根元から先へ順にめくれる。
  //   spv: 巻きすぎ（くるくる）/ pf: 硬さ（冷えて巻きが小さい）/ dr: 熱くて垂れる / wob: ぷるん
  function petalAlpha(p, s, P, lift) {
    let f;
    if (P <= 1) f = F.clamp(P * 1.7 - 0.7 * s, 0, 1);
    else f = P;
    const sp = p.spv || 0;
    const sh =
      p.kind === 0
        ? p.a1 * (1 - Math.exp(-s / 0.07)) + p.a2 * (1 + 0.8 * sp) * Math.pow(s, 1.4 - 0.12 * sp)
        : p.a1 * (1 - Math.exp(-s / 0.09)) - p.a2 * Math.pow(s, 1.3) + p.a3 * (1 + 0.9 * sp) * Math.pow(s, p.q - 0.3 * sp);
    let al = f * sh * (p.pf === undefined ? 1 : p.pf) + lift * 0.45 * s * s;
    const dr = p.dr || 0;
    if (dr > 0.001) {
      const hang =
        p.kind === 0
          ? 1.15 * (1 - Math.exp(-s / 0.05)) + 1.8 * F.smooth(s / 0.42)
          : 1.3 * (1 - Math.exp(-s / 0.05)) + 1.0 * F.smooth(s / 0.4);
      al += (hang * Math.min(1, f * 1.4) - al) * dr;
    }
    if (p.wob) al += p.wob * s * Math.sin(F.clock * 14 + p.id * 1.9);
    return al;
  }

  // ---- 本体の輪郭（半径プロファイル） ----
  function domeH(cd) {
    return Math.min(0.08, 0.025 + 0.45 * cd.Rvis);
  }
  function bottomR(cd) {
    return F.lerp(cd.Rvis * 0.9, 0.012, cd.flat);
  }
  function profileR(cd, y) {
    const R = cd.Rvis;
    const dome = domeH(cd);
    const taper = 1 + 0.035 * (1 - y);
    if (y > 1 - dome) {
      const q = (y - (1 - dome)) / dome;
      return Math.max(0.006, R * taper * Math.sqrt(Math.max(0, 1 - q * q)));
    }
    const rr = bottomR(cd);
    if (y < rr) {
      const q = 1 - y / rr;
      return R * taper - rr * (1 - Math.sqrt(Math.max(0, 1 - q * q)));
    }
    return R * taper;
  }
  F.profileR = profileR;

  const _ys = [];
  function bodyPath(cd, v) {
    const sc = v.sc, cx = v.cx, topY = v.topY;
    const dome = domeH(cd), rr = bottomR(cd);
    _ys.length = 0;
    for (let k = 0; k <= 10; k++) _ys.push(1 - dome + dome * Math.cos((k / 10) * Math.PI * 0.5));
    for (let k = 1; k <= 3; k++) _ys.push(F.lerp(1 - dome, rr, k / 4));
    for (let k = 0; k <= 10; k++) _ys.push(rr * (1 - Math.sin((k / 10) * Math.PI * 0.5)));
    const path = new Path2D();
    // 右側（上→下）
    for (let k = 0; k < _ys.length; k++) {
      const y = _ys[k];
      const X = cx + sc * profileR(cd, y);
      const Y = topY + sc * (1 - y) * CE;
      if (k === 0) path.moveTo(X, Y);
      else path.lineTo(X, Y);
    }
    // 底の手前側のふち（楕円の下半分）
    const r0 = profileR(cd, 0);
    const Y0 = topY + sc * CE;
    for (let k = 1; k < 12; k++) {
      const th = (k / 12) * Math.PI;
      path.lineTo(cx + sc * r0 * Math.cos(th), Y0 + sc * r0 * SE * Math.sin(th));
    }
    // 左側（下→上）
    for (let k = _ys.length - 1; k >= 0; k--) {
      const y = _ys[k];
      path.lineTo(cx - sc * profileR(cd, y), topY + sc * (1 - y) * CE);
    }
    path.closePath();
    return path;
  }
  F.bodyPath = bodyPath;

  // ---- 1マス分のテクスチャを平行四辺形に貼る ----
  function drawCell(g, img, sx, sy, sw, sh, x00, y00, x01, y01, x10, y10, x11, y11, bt) {
    const tx = (x01 - x00 + x11 - x10) * 0.5, ty = (y01 - y00 + y11 - y10) * 0.5;
    const ux = (x10 - x00 + x11 - x01) * 0.5, uy = (y10 - y00 + y11 - y01) * 0.5;
    const det = tx * uy - ty * ux;
    if (det > -0.03 && det < 0.03) return;
    const mx = (x00 + x01 + x10 + x11) * 0.25, my = (y00 + y01 + y10 + y11) * 0.25;
    // 隣のマスとの隙間を埋めるため、相対＋絶対(約0.7px)で少し大きめに貼る
    const lt = Math.abs(tx) + Math.abs(ty), lu = Math.abs(ux) + Math.abs(uy);
    const et = 1.04 + 1.4 / (lt > 1 ? lt : 1);
    const eu = 1.04 + 1.4 / (lu > 1 ? lu : 1);
    const ox = mx - (tx * et + ux * eu) * 0.5, oy = my - (ty * et + uy * eu) * 0.5;
    const s = bt.s;
    g.setTransform((s * tx * et) / sw, (s * ty * et) / sw, (s * ux * eu) / sh, (s * uy * eu) / sh, s * ox + bt.ox, s * oy + bt.oy);
    g.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  }

  // ---- 花びらの格子を組み立てて四角形リストにする ----
  const quads = [];
  let nq = 0;
  const backList = [], frontList = [];
  function newQuad() {
    if (nq >= quads.length) quads.push({});
    return quads[nq++];
  }
  const byDepth = (a, b) => a.depth - b.depth;

  function buildQuads(cd, v) {
    const R = cd.Rvis, sc = v.sc, cx = v.cx, topY = v.topY;
    const tex = cd.tex;
    const gl = cd.gloss;
    const specPow = 8 + 34 * gl;
    const specAmt = 0.08 + 0.45 * gl;
    const sweepOn = v.sweep !== undefined && v.sweep > -0.1 && v.sweep < 1.3;
    const sweepY = sweepOn ? topY + sc * (-0.15 + 1.4 * v.sweep) * CE : 0;
    const sweepW = sc * 0.09;
    for (let pi = 0; pi < cd.petals.length; pi++) {
      const p = cd.petals[pi];
      if (p.state === 0 || p.state === 4) continue;
      cd.texLevel(p.dl);
      const D = cd.depthOf(p);
      const cutImg = tex.cut[p.dl];
      const a = p.phi - v.rot;
      const sa = Math.sin(a), ca = Math.cos(a);
      const P = p.P, lift = p.lift;
      // 中心線を積分
      let u = 0, w = 0;
      const sub = 3, ds = 1 / (NS * sub);
      p.cu[0] = 0;
      p.cv[0] = 0;
      p.cal[0] = petalAlpha(p, 0, P, lift);
      for (let j = 0; j < NS; j++) {
        for (let k = 0; k < sub; k++) {
          const s = (j * sub + k + 0.5) * ds;
          const al = petalAlpha(p, s, P, lift);
          u += p.L * ds * Math.sin(al);
          w += p.L * ds * Math.cos(al);
        }
        p.cu[j + 1] = u;
        p.cv[j + 1] = w;
        p.cal[j + 1] = petalAlpha(p, (j + 1) / NS, P, lift);
      }
      // 格子点（帯は元の円柱の弧の断面を保ったまま曲がる）
      // 外側の面と、切り込みの深さ d だけ内側にある切り口の面の2枚
      for (let j = 0; j <= NS; j++) {
        const al = p.cal[j];
        const Nu = Math.cos(al), Nv = -Math.sin(al);
        const fs = Math.pow(1 - j / NS, 0.8);
        for (let i = 0; i <= NT; i++) {
          const t = -1 + (2 * i) / NT;
          const ang = t * p.psi;
          const sn = Math.sin(ang), cs = Math.cos(ang);
          const lw = R * sn;
          const dl = -R * (1 - cs);
          const rr = R + p.cu[j] + dl * Nu;
          const lv = p.cv[j] + dl * Nv;
          const x = rr * sa + lw * ca;
          const z = rr * ca - lw * sa;
          const y = p.yb + lv;
          const id = j * (NT + 1) + i;
          p.wx[id] = x;
          p.wy[id] = y;
          p.wz[id] = z;
          p.gx[id] = cx + sc * x;
          p.gy[id] = topY + sc * ((1 - y) * CE + z * SE);
          // 面の法線 = cos(ang)*N + sin(ang)*接線方向
          const d = D * Math.max(0, fs - t * t);
          const nr = cs * Nu, ny = cs * Nv;
          const kx = x - d * (nr * sa + sn * ca);
          const kz = z - d * (nr * ca - sn * sa);
          const ky = y - d * ny;
          p.kx[id] = kx;
          p.ky[id] = ky;
          p.kz[id] = kz;
          p.hx[id] = cx + sc * kx;
          p.hy[id] = topY + sc * ((1 - ky) * CE + kz * SE);
        }
      }
      const tipId = Math.round(NS * 0.8) * (NT + 1) + NT / 2;
      p.tipX = p.gx[tipId];
      p.tipY = p.gy[tipId];
      p.tipZ = p.wz[tipId];
      // マスごとに面の向き・明るさを決める（外側の面 → 切り口の面）
      for (let side = 0; side < 2; side++) {
        const WX = side ? p.kx : p.wx, WY = side ? p.ky : p.wy, WZ = side ? p.kz : p.wz;
        const GX = side ? p.hx : p.gx, GY = side ? p.hy : p.gy;
      for (let j = 0; j < NS; j++) {
        for (let i = 0; i < NT; i++) {
          if (tex.empty[j * NT + i]) continue;
          const i00 = j * (NT + 1) + i, i01 = i00 + 1, i10 = i00 + NT + 1, i11 = i10 + 1;
          const dtx = (WX[i01] - WX[i00] + WX[i11] - WX[i10]) * 0.5;
          const dty = (WY[i01] - WY[i00] + WY[i11] - WY[i10]) * 0.5;
          const dtz = (WZ[i01] - WZ[i00] + WZ[i11] - WZ[i10]) * 0.5;
          const dsx = (WX[i10] - WX[i00] + WX[i11] - WX[i01]) * 0.5;
          const dsy = (WY[i10] - WY[i00] + WY[i11] - WY[i01]) * 0.5;
          const dsz = (WZ[i10] - WZ[i00] + WZ[i11] - WZ[i01]) * 0.5;
          let nx = dty * dsz - dtz * dsy;
          let ny = dtz * dsx - dtx * dsz;
          let nz = dtx * dsy - dty * dsx;
          const nl = Math.hypot(nx, ny, nz) || 1;
          nx /= nl;
          ny /= nl;
          nz /= nl;
          const facing = nx * VIEW[0] + ny * VIEW[1] + nz * VIEW[2];
          let img;
          if (side === 0) {
            if (facing < 0) continue;
            img = tex.outer;
          } else {
            if (facing >= 0) continue;
            img = cutImg;
            nx = -nx;
            ny = -ny;
            nz = -nz;
          }
          const diff = nx * LIT[0] + ny * LIT[1] + nz * LIT[2];
          const wrap = Math.max(0, (diff + 0.45) / 1.45);
          let I = 0.42 + 0.68 * wrap;
          const sp = Math.max(0, nx * HALF[0] + ny * HALF[1] + nz * HALF[2]);
          I += Math.pow(sp, specPow) * specAmt;
          // 斜め後ろ向き（真横）ほど少し暗く
          I *= 0.86 + 0.14 * Math.min(1, Math.abs(facing) * 2.5);
          const q = newQuad();
          q.x00 = GX[i00]; q.y00 = GY[i00];
          q.x01 = GX[i01]; q.y01 = GY[i01];
          q.x10 = GX[i10]; q.y10 = GY[i10];
          q.x11 = GX[i11]; q.y11 = GY[i11];
          if (sweepOn) {
            const dy = (q.y00 + q.y11) * 0.5 - sweepY;
            I += 0.5 * Math.exp(-(dy * dy) / (sweepW * sweepW));
          }
          let lev = Math.round(((I - 0.4) / 0.88) * (K - 1));
          lev = lev < 0 ? 0 : lev > K - 1 ? K - 1 : lev;
          q.img = img;
          q.sx = lev * LSTEP + i * CW;
          q.sy = j * CH;
          const zc = (WZ[i00] + WZ[i01] + WZ[i10] + WZ[i11]) * 0.25;
          const yc = (WY[i00] + WY[i01] + WY[i10] + WY[i11]) * 0.25;
          q.z = zc;
          q.depth = zc * CE + yc * SE;
        }
      }
      }
    }
  }

  function drawQuadList(g, list, bt) {
    for (let k = 0; k < list.length; k++) {
      const q = list[k];
      drawCell(g, q.img, q.sx, q.sy, CW, CH, q.x00, q.y00, q.x01, q.y01, q.x10, q.y10, q.x11, q.y11, bt);
    }
  }

  // ---- 本体の溝（めくった跡） ----
  function drawGrooves(g, cd, v, bt) {
    const R = cd.Rvis * 0.998, sc = v.sc, cx = v.cx, topY = v.topY;
    const tex = cd.tex;
    for (let pi = 0; pi < cd.petals.length; pi++) {
      const p = cd.petals[pi];
      if (p.state === 0) continue;
      const a0 = p.phi - v.rot;
      if (Math.cos(a0) < -Math.sin(p.psi) - 0.1) continue;
      const gimg = cd.texLevel(p.dl).groove[p.dl];
      for (let j = 0; j < GNS; j++) {
        const y0 = p.yb + (j / GNS) * p.L;
        const y1 = p.yb + ((j + 1) / GNS) * p.L;
        for (let i = 0; i < GNT; i++) {
          if (tex.gempty[j * GNT + i]) continue;
          const t0 = -1 + (2 * i) / GNT, t1 = -1 + (2 * (i + 1)) / GNT;
          const b0 = a0 + t0 * p.psi, b1 = a0 + t1 * p.psi;
          if (Math.cos((b0 + b1) * 0.5) < -0.2) continue;
          const s0 = Math.sin(b0), c0 = Math.cos(b0), s1 = Math.sin(b1), c1 = Math.cos(b1);
          drawCell(
            g, gimg, i * CW, j * GCH, CW, GCH,
            cx + sc * R * s0, topY + sc * ((1 - y0) * CE + R * c0 * SE),
            cx + sc * R * s1, topY + sc * ((1 - y0) * CE + R * c1 * SE),
            cx + sc * R * s0, topY + sc * ((1 - y1) * CE + R * c0 * SE),
            cx + sc * R * s1, topY + sc * ((1 - y1) * CE + R * c1 * SE),
            bt
          );
        }
      }
    }
    g.setTransform(bt.s, 0, 0, bt.s, bt.ox, bt.oy);
  }

  // ---- ヒビ（本体） ----
  const _sp = {};
  function surf(cd, v, phi, y) {
    return F.surfacePoint(cd, v, phi, y, _sp);
  }
  function drawBodyCrack(g, cd, v, p) {
    const sc = v.sc;
    const lines = [
      [[0, 0.02], [0.12, -0.03], [0.05, -0.08], [0.2, -0.13]],
      [[0, 0.02], [-0.16, 0.0], [-0.22, -0.06]],
      [[0.04, p.L * 0.5], [0.3, p.L * 0.55], [0.36, p.L * 0.68]],
    ];
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let pass = 0; pass < 2; pass++) {
      g.strokeStyle = pass ? 'rgba(255,255,255,0.9)' : 'rgba(60,35,25,0.45)';
      g.lineWidth = Math.max(1.2, sc * (pass ? 0.005 : 0.011));
      for (const ln of lines) {
        g.beginPath();
        for (let k = 0; k < ln.length; k++) {
          const q = surf(cd, v, p.phi + ln[k][0] * (p.id & 1 ? -1 : 1), p.yb + ln[k][1]);
          if (k === 0) g.moveTo(q.x, q.y);
          else g.lineTo(q.x, q.y);
        }
        g.stroke();
      }
    }
  }
  // ---- 花びらのヒビ（冷えたまま彫ったとき） ----
  function lerpGrid(p, j, ti, out) {
    const j0 = Math.floor(j), fj = j - j0;
    const i0 = Math.floor(ti), fi = ti - i0;
    const a = j0 * (NT + 1) + i0, b = a + 1, c = a + NT + 1, d = c + 1;
    out.x = (p.gx[a] * (1 - fi) + p.gx[b] * fi) * (1 - fj) + (p.gx[c] * (1 - fi) + p.gx[d] * fi) * fj;
    out.y = (p.gy[a] * (1 - fi) + p.gy[b] * fi) * (1 - fj) + (p.gy[c] * (1 - fi) + p.gy[d] * fi) * fj;
    out.z = (p.wz[a] * (1 - fi) + p.wz[b] * fi) * (1 - fj) + (p.wz[c] * (1 - fi) + p.wz[d] * fi) * fj;
    return out;
  }
  const _lp = {};
  function drawPetalCracks(g, cd, v) {
    for (const p of cd.petals) {
      if (p.state !== 3 || p.crk < 0.03) continue;
      const pts = [[2.2, 0.6], [2.8, 1.4], [2.3, 2.1], [3.1, 2.9], [2.6, 3.5]];
      const pts2 = [[5.2, 1.0], [5.9, 1.9], [5.4, 2.8]];
      for (let pass = 0; pass < 2; pass++) {
        g.strokeStyle = pass ? 'rgba(255,255,255,' + (0.9 * p.crk).toFixed(3) + ')' : 'rgba(50,30,20,' + (0.45 * p.crk).toFixed(3) + ')';
        g.lineWidth = Math.max(1.2, v.sc * (pass ? 0.0045 : 0.009));
        for (const set of [pts, pts2]) {
          g.beginPath();
          let ok = true;
          for (let k = 0; k < set.length; k++) {
            const q = lerpGrid(p, set[k][0], set[k][1], _lp);
            if (q.z < -0.03) ok = false;
            if (k === 0) g.moveTo(q.x, q.y);
            else g.lineTo(q.x, q.y);
          }
          if (ok) g.stroke();
        }
      }
    }
  }

  // ---- 本体 ----
  function drawBody(g, cd, v, bt) {
    const sc = v.sc, cx = v.cx, topY = v.topY, R = cd.Rvis;
    const path = bodyPath(cd, v);
    let oc = cd.outer();
    // 溶けたばかりのロウは濃く透けて見え、冷えると白っぽく不透明になる
    if (cd.wet > 0) oc = F.mix(oc, F.shade(oc, 0.74), cd.wet * 0.85);
    g.fillStyle = F.rgb(oc);
    g.fill(path);
    g.save();
    g.clip(path);
    if (cd.tex && cd.petals.length) {
      drawGrooves(g, cd, v, bt);
      // めくった花びらの落とす影
      const b = getBlob();
      for (let pi = 0; pi < cd.petals.length; pi++) {
        const p = cd.petals[pi];
        if (p.state === 0 || p.state === 4 || p.P < 0.08) continue;
        const a = p.phi - v.rot;
        const c = Math.cos(a);
        if (c <= 0.02) continue;
        const y = p.yb - (p.kind === 0 ? 0.07 : 0.05);
        const X = cx + sc * R * Math.sin(a);
        const Y = topY + sc * ((1 - y) * CE + R * c * SE);
        const wd = sc * R * Math.sin(p.psi) * 2.4 * (0.3 + 0.7 * c);
        const ht = sc * (p.kind === 0 ? 0.2 : 0.13);
        g.globalAlpha = 0.38 * Math.min(1, p.P) * c;
        g.drawImage(b, X - wd / 2, Y - ht / 2, wd, ht);
      }
      g.globalAlpha = 1;
      // 割れて取れた花びらのまわりの細いヒビ
      for (let pi = 0; pi < cd.petals.length; pi++) {
        const p = cd.petals[pi];
        if (p.state !== 4 || p.off !== 'crack') continue;
        if (Math.cos(p.phi - v.rot) < 0.05) continue;
        drawBodyCrack(g, cd, v, p);
      }
    }
    // 冷えると白っぽく粉をふいたように、熱いと内側からほんのり赤く
    if (cd.frost > 0.01) {
      g.fillStyle = 'rgba(226,238,255,' + (0.34 * cd.frost).toFixed(3) + ')';
      g.fillRect(cx - R * sc * 1.1, topY - sc * 0.1, R * sc * 2.2, sc * (CE + 0.2));
    }
    if (cd.hot > 0.01) {
      g.fillStyle = 'rgba(255,120,50,' + (0.12 * cd.hot).toFixed(3) + ')';
      g.fillRect(cx - R * sc * 1.1, topY - sc * 0.1, R * sc * 2.2, sc * (CE + 0.2));
    }
    // 円柱の陰影
    const xr = R * 1.04 * sc;
    const lg = g.createLinearGradient(cx - xr, 0, cx + xr, 0);
    lg.addColorStop(0, 'rgba(0,0,0,0.42)');
    lg.addColorStop(0.1, 'rgba(0,0,0,0.2)');
    lg.addColorStop(0.27, 'rgba(255,255,255,0.07)');
    lg.addColorStop(0.36, 'rgba(255,255,255,0.15)');
    lg.addColorStop(0.48, 'rgba(255,255,255,0.03)');
    lg.addColorStop(0.68, 'rgba(0,0,0,0.1)');
    lg.addColorStop(0.88, 'rgba(0,0,0,0.3)');
    lg.addColorStop(0.96, 'rgba(0,0,0,0.2)');
    lg.addColorStop(1, 'rgba(0,0,0,0.32)');
    g.fillStyle = lg;
    const yTop = topY - sc * 0.05, yBot = topY + sc * (CE + 0.1);
    g.fillRect(cx - xr - 2, yTop, xr * 2 + 4, yBot - yTop);
    // 天面（上から見える面）は明るく、手前のふちは楕円の弧
    const dome = domeH(cd);
    const rimY = topY + sc * dome * CE * 0.85;
    const rx = R * sc * 0.99, ry = R * sc * SE * 0.99;
    const tg = g.createLinearGradient(0, topY - ry, 0, rimY + ry);
    tg.addColorStop(0, 'rgba(255,255,255,0.2)');
    tg.addColorStop(1, 'rgba(255,255,255,0.06)');
    g.fillStyle = tg;
    g.beginPath();
    g.moveTo(cx - rx - 2, topY - sc * 0.06);
    g.lineTo(cx + rx + 2, topY - sc * 0.06);
    g.lineTo(cx + rx + 2, rimY);
    g.ellipse(cx, rimY, rx + 2, ry, 0, 0, Math.PI, false);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.lineWidth = Math.max(1, sc * 0.004);
    g.beginPath();
    g.ellipse(cx, rimY, rx, ry, 0, Math.PI * 0.08, Math.PI * 0.92, false);
    g.stroke();
    const hx = cx - R * sc * 0.28, hy = topY + sc * dome * 0.55;
    const hr = R * sc * 1.1;
    const rg = g.createRadialGradient(hx, hy, 0, hx, hy, hr);
    rg.addColorStop(0, 'rgba(255,255,255,0.22)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg;
    g.fillRect(hx - hr, hy - hr, hr * 2, hr * 2);
    // 足元の暗がり
    const ag = g.createLinearGradient(0, topY + sc * CE * 0.8, 0, topY + sc * (CE + R * SE));
    ag.addColorStop(0, 'rgba(0,0,0,0)');
    ag.addColorStop(1, 'rgba(0,0,0,0.22)');
    g.fillStyle = ag;
    g.fillRect(cx - xr - 2, topY + sc * CE * 0.8, xr * 2 + 4, sc * 0.3);
    // つや（つや出し・ぬれ）
    const spec = 0.1 + 0.38 * cd.gloss + 0.42 * cd.wet;
    const sg = g.createLinearGradient(cx - xr * 0.7, 0, cx - xr * 0.18, 0);
    sg.addColorStop(0, 'rgba(255,255,255,0)');
    sg.addColorStop(0.45, 'rgba(255,255,255,' + spec.toFixed(3) + ')');
    sg.addColorStop(0.62, 'rgba(255,255,255,' + (spec * 0.5).toFixed(3) + ')');
    sg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sg;
    g.fillRect(cx - xr * 0.7, yTop, xr * 0.52, yBot - yTop);
    if (cd.gloss > 0 || cd.wet > 0) {
      const rim = 0.18 * Math.max(cd.gloss, cd.wet);
      const rgr = g.createLinearGradient(cx + xr * 0.72, 0, cx + xr, 0);
      rgr.addColorStop(0, 'rgba(255,255,255,0)');
      rgr.addColorStop(0.6, 'rgba(255,255,255,' + rim.toFixed(3) + ')');
      rgr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = rgr;
      g.fillRect(cx + xr * 0.72, yTop, xr * 0.3, yBot - yTop);
    }
    // つや出しの光の帯
    if (v.sweep !== undefined && v.sweep > -0.1 && v.sweep < 1.3) {
      const sy = topY + sc * (-0.15 + 1.4 * v.sweep) * CE;
      const bw = sc * 0.12;
      const bg = g.createLinearGradient(0, sy - bw, 0, sy + bw);
      bg.addColorStop(0, 'rgba(255,255,255,0)');
      bg.addColorStop(0.5, 'rgba(255,255,255,0.45)');
      bg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = bg;
      g.fillRect(cx - xr - 2, sy - bw, xr * 2 + 4, bw * 2);
    }
    g.restore();
  }

  // ---- 芯 ----
  function drawWick(g, cd, v) {
    const x = v.cx, y0 = v.topY + 0.01 * v.sc, y1 = v.wickTop;
    const lw = Math.max(1.3, 0.011 * v.sc);
    g.lineCap = 'round';
    if (cd.burnt) {
      const mid = F.lerp(y0, y1, 0.45);
      g.strokeStyle = '#e9dfcc';
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(x, y0);
      g.lineTo(x, mid);
      g.stroke();
      g.strokeStyle = '#2a1e18';
      g.beginPath();
      g.moveTo(x, mid);
      g.quadraticCurveTo(x + lw * 0.6, F.lerp(mid, y1, 0.6), x + lw * 1.1, y1);
      g.stroke();
    } else {
      g.strokeStyle = '#efe7d6';
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(x, y0);
      g.lineTo(x, y1);
      g.stroke();
      g.strokeStyle = 'rgba(120,100,80,0.35)';
      g.lineWidth = lw * 0.35;
      g.beginPath();
      g.moveTo(x + lw * 0.25, y0);
      g.lineTo(x + lw * 0.25, y1);
      g.stroke();
    }
  }

  // =========================================================
  // メイン描画
  // v = { cx, topY, sc, rot, wickTop, sweep }
  // bt = 画面への変換 { s, ox, oy }（CSS px → デバイス px）
  F.renderCandle = function (g, cd, v, bt) {
    nq = 0;
    backList.length = 0;
    frontList.length = 0;
    const has = cd.tex && cd.petals.length;
    if (has) {
      buildQuads(cd, v);
      // 本体の後ろに完全に隠れる小片は描かない
      const hx0 = v.cx - v.sc * cd.Rvis * 0.96, hx1 = v.cx + v.sc * cd.Rvis * 0.96;
      const hy0 = v.topY + v.sc * (domeH(cd) + 0.01), hy1 = v.topY + v.sc * CE * 0.98;
      for (let k = 0; k < nq; k++) {
        const q = quads[k];
        if (q.z < 0) {
          if (
            q.x00 > hx0 && q.x00 < hx1 && q.x01 > hx0 && q.x01 < hx1 &&
            q.x10 > hx0 && q.x10 < hx1 && q.x11 > hx0 && q.x11 < hx1 &&
            q.y00 > hy0 && q.y00 < hy1 && q.y01 > hy0 && q.y01 < hy1 &&
            q.y10 > hy0 && q.y10 < hy1 && q.y11 > hy0 && q.y11 < hy1
          ) continue;
          backList.push(q);
        } else frontList.push(q);
      }
      backList.sort(byDepth);
      frontList.sort(byDepth);
    }
    g.setTransform(bt.s, 0, 0, bt.s, bt.ox, bt.oy);
    if (v.wickTop !== undefined) drawWick(g, cd, v);
    if (backList.length) {
      drawQuadList(g, backList, bt);
      g.setTransform(bt.s, 0, 0, bt.s, bt.ox, bt.oy);
    }
    drawBody(g, cd, v, bt);
    if (frontList.length) {
      drawQuadList(g, frontList, bt);
      g.setTransform(bt.s, 0, 0, bt.s, bt.ox, bt.oy);
    }
    if (has) drawPetalCracks(g, cd, v);
    return backList.length + frontList.length;
  };

  // 表面上の点（ナイフ位置など）
  F.surfacePoint = function (cd, v, phi, y, out) {
    const a = phi - v.rot;
    const R = cd.Rvis;
    out = out || {};
    out.x = v.cx + v.sc * R * Math.sin(a);
    out.y = v.topY + v.sc * ((1 - y) * CE + R * Math.cos(a) * SE);
    out.z = Math.cos(a);
    return out;
  };

  // 完成したろうそくを静止画スプライトにする（余韻の棚用）
  F.candleSprite = function (cd, sc, dpr, rot) {
    const w = sc * 1.25, h = sc * 1.42;
    const cv = F.mkCanvas(w * dpr, h * dpr);
    const g = cv.getContext('2d');
    const cx = w / 2, topY = sc * 0.13;
    const baseY = topY + sc * CE;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 机の上の影
    const R = cd.Rvis;
    const sh = getBlob();
    g.globalAlpha = 0.55;
    g.drawImage(sh, cx - sc * 0.42, baseY - sc * 0.03, sc * 0.84, sc * 0.16);
    g.globalAlpha = 1;
    // 受け皿（真鍮）
    const srx = sc * (R + 0.07), sry = srx * SE * 1.15;
    const sy = baseY + sc * 0.012;
    let gr = g.createLinearGradient(cx - srx, 0, cx + srx, 0);
    gr.addColorStop(0, '#6d4b1f');
    gr.addColorStop(0.3, '#d8b26a');
    gr.addColorStop(0.5, '#f3dda0');
    gr.addColorStop(0.75, '#a77a35');
    gr.addColorStop(1, '#5a3c17');
    g.fillStyle = gr;
    F.ellipse(g, cx, sy + sc * 0.018, srx, sry);
    g.fill();
    gr = g.createLinearGradient(0, sy - sry, 0, sy + sry);
    gr.addColorStop(0, '#7a5826');
    gr.addColorStop(1, '#e2c17c');
    g.fillStyle = gr;
    F.ellipse(g, cx, sy, srx * 0.97, sry * 0.94);
    g.fill();
    g.fillStyle = 'rgba(60,40,15,0.35)';
    F.ellipse(g, cx, sy, srx * 0.8, sry * 0.75);
    g.fill();
    const v = { cx, topY, sc, rot: rot || 0, wickTop: topY - sc * 0.06 };
    F.renderCandle(g, cd, v, { s: dpr, ox: 0, oy: 0 });
    // 彫りぬいた穴の位置（灯すと光がもれる）
    const holes = [];
    for (const p of cd.petals) {
      if (p.dl !== 3 || p.state === 0) continue;
      const q = F.surfacePoint(cd, v, p.phi, p.yb + p.L * 0.4);
      if (q.z > 0.05) holes.push({ x: q.x, y: q.y, z: q.z, r: p.L * 0.12 * sc });
    }
    return { canvas: cv, w, h, cx, topY, baseY, holes, wickX: cx + Math.max(1.3, 0.011 * sc) * 1.1, wickY: v.wickTop };
  };

  F.TEXINFO = { TW, TH, K, NS, NT };
})();
