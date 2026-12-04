/*
 * f56 クラドニ図形 (Chladni figures) — あそびの分岐版
 * 黒い金属板の上の白い砂。叩くと鳴り、砂が跳ね、共鳴すると砂が節線に集まって模様になる。
 * 操作（どこを・何回・どんな間隔で・どの順番で）と板の状態（砂の量・ボルト・鳴っているか）で結果が変わる。
 *
 *   板の中ほどを叩く …… 鳴る。ゆっくり一定に叩くと線がくっきり（大成功）。連打すると音が大きすぎて砂が跳ね散る（失敗）
 *   板の中ほどを長押し … 手で押さえて止める（できかけの模様がそのまま固まる）
 *   板の端を長押し …… 指のまわりで模様が歪む（はなすと、びよよんと戻る）
 *   板をなぞる ………… 砂を掃く（板の外へ落とせる＝砂が多すぎる時の直し方／砂に絵がかける）
 *   台をなぞる ………… こぼれた砂を集めて瓶に戻す（片付け）
 *   台を叩く …………… コンと鳴り、板の砂がふるえる
 *   ボルト …………… 叩くと「ぼよん」と輪の模様。ゆるんだら叩いて締める／外れたナットは台から戻す
 *   瓶（白い砂・ふわふわの粉）… 持って板の上で傾けると注げる。叩くとぱらぱら。注ぎすぎると模様が埋もれる
 *   音板 …………… 音の高さ＝模様。2本同時で模様が混ざる。上り・下り・同じ音のリズム・長押し
 *
 * 描画は素の Canvas 2D のみ。音は Web Audio で合成。
 * レイヤー:
 *   #bg   : 台・板・座金（静的。リサイズ時だけ描く）
 *   #sand : 砂（板＋まわりの台。ImageData に直接書き、動いた時だけ putImageData）
 *   #ui   : ナット・音板・瓶・メダル棚・ヒント・きらめき（動きがある時だけ描く）
 */
'use strict';
(function () {
  const TAU = Math.PI * 2;
  const Q = new URLSearchParams(location.search);

  // ---------- 乱数（高速 xorshift） ----------
  let seed = ((Date.now() ^ 0x5bd1e995) >>> 0) || 1;
  if (Q.has('seed')) seed = (parseInt(Q.get('seed'), 10) >>> 0) || 1;
  function rnd() {
    seed ^= seed << 13; seed >>>= 0;
    seed ^= seed >>> 17;
    seed ^= seed << 5; seed >>>= 0;
    return seed / 4294967296;
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(TAU * rnd());

  // ---------- 板の振動モード ----------
  // 自由端の正方形板（中心支持）の近似固有関数:
  //   phi(p,q) = cos(p*pi*X)cos(q*pi*Y) + cos(q*pi*X)cos(p*pi*Y),  X,Y ∈ [-1,1]
  // 周波数の近いモード同士が混ざると、実物の写真に近い「星」「花」形になる。
  const MODES = [
    { t: [[1, 2, 1]],              f: 196.00 }, // G3  輪と菱形
    { t: [[0, 4, 1], [2, 3, -1]],  f: 261.63 }, // C4  四つ葉
    { t: [[2, 3, 1], [1, 4, -1]],  f: 293.66 }, // D4  花びら4枚
    { t: [[0, 5, 1], [3, 4, -1]],  f: 329.63 }, // E4  八芒星
    { t: [[1, 5, 1], [3, 4, -1]],  f: 392.00 }, // G4  花
    { t: [[1, 6, 1], [4, 5, -1]],  f: 440.00 }, // A4  星の花
    { t: [[1, 8, 1], [4, 7, -1]],  f: 523.25 }, // C5  細かい星
  ];
  const NB = MODES.length;
  const START_MODE = 3;
  const G = 384, G1 = G + 1; // 場のグリッド解像度
  const NODE_T = 0.12;       // 「線の上」とみなす振幅

  function finishField(fd) {
    const F = fd.F;
    let mx = 0;
    for (let k = 0; k < F.length; k++) { const a = Math.abs(F[k]); if (a > mx) mx = a; }
    const inv = 1 / mx;
    for (let k = 0; k < F.length; k++) F[k] *= inv;
    // 節線付近の傾きの平均（ドリフト速度の正規化用）と、線の近くの面積の割合（採点の基準）
    let sum = 0, n = 0, low = 0, tot = 0;
    for (let j = 1; j < G; j += 2) {
      for (let i = 1; i < G; i += 2) {
        const k = j * G1 + i, a = Math.abs(F[k]);
        tot++; if (a < NODE_T) low++;
        if (a < 0.06) {
          const gx = (F[k + 1] - F[k - 1]) * G * 0.5, gy = (F[k + G1] - F[k - G1]) * G * 0.5;
          sum += Math.hypot(gx, gy); n++;
        }
      }
    }
    fd.kn = n ? sum / n : 20;
    fd.a0 = low / tot;
  }

  function buildMode(m, idx) {
    const F = new Float32Array(G1 * G1);
    const tabs = {};
    const tab = (p) => {
      if (!tabs[p]) {
        const a = new Float32Array(G1);
        for (let i = 0; i <= G; i++) a[i] = Math.cos(p * Math.PI * (2 * i / G - 1));
        tabs[p] = a;
      }
      return tabs[p];
    };
    for (const [p, q, w] of m.t) {
      const cp = tab(p), cq = tab(q);
      for (let j = 0; j <= G; j++) {
        const cpj = cp[j], cqj = cq[j], row = j * G1;
        for (let i = 0; i <= G; i++) F[row + i] += w * (cp[i] * cqj + cq[i] * cpj);
      }
    }
    m.F = F; m.kind = 'mode'; m.idx = idx; m.key = 'm' + idx;
    finishField(m);
  }
  MODES.forEach(buildMode);

  // ボルトを叩いた時だけの「輪」の模様（板が中心からぼよんと波打つ）
  const RING = (() => {
    const F = new Float32Array(G1 * G1);
    for (let j = 0; j <= G; j++) {
      const Y = 2 * j / G - 1;
      for (let i = 0; i <= G; i++) {
        const X = 2 * i / G - 1;
        const r = Math.sqrt(X * X + Y * Y), a = Math.atan2(Y, X);
        const rr2 = r * (1 + 0.07 * Math.cos(4 * a));
        F[j * G1 + i] = Math.cos(3.4 * Math.PI * rr2 + 0.3);
      }
    }
    const fd = { F, f: 174.61, kind: 'ring', key: 'ring', idx: -1 };
    finishField(fd);
    return fd;
  })();

  // 2つの音を同時に鳴らすと模様が混ざる（場の重ね合わせ）
  const mixCache = new Map();
  function mixField(a, b) {
    if (a > b) { const t = a; a = b; b = t; }
    const key = 'x' + a + '_' + b;
    let fd = mixCache.get(key);
    if (fd) { mixCache.delete(key); mixCache.set(key, fd); return fd; }
    const Fa = MODES[a].F, Fb = MODES[b].F, F = new Float32Array(G1 * G1);
    for (let k = 0; k < F.length; k++) F[k] = Fa[k] + 0.9 * Fb[k];
    fd = { F, f: MODES[a].f, f2: MODES[b].f, kind: 'mix', key, idx: a, idx2: b };
    finishField(fd);
    mixCache.set(key, fd);
    while (mixCache.size > 8) {
      const k0 = mixCache.keys().next().value;
      if (S.fc && S.fc.key === k0 || S.fp && S.fp.key === k0) { const v = mixCache.get(k0); mixCache.delete(k0); mixCache.set(k0, v); break; }
      mixCache.delete(k0);
    }
    return fd;
  }

  // 双線形補間で 値(SF) と 勾配(SX,SY) を取る（x,y は板座標 0..1）
  let SF = 0, SX = 0, SY = 0;
  function samp(F, x, y) {
    let gx = x * G, gy = y * G;
    if (gx < 0) gx = 0; else if (gx > G - 0.0001) gx = G - 0.0001;
    if (gy < 0) gy = 0; else if (gy > G - 0.0001) gy = G - 0.0001;
    const i = gx | 0, j = gy | 0, fx = gx - i, fy = gy - j, k = j * G1 + i;
    const a = F[k], b = F[k + 1], c = F[k + G1], d = F[k + G1 + 1];
    const e = a - b - c + d;
    SF = a + (b - a) * fx + (c - a) * fy + e * fx * fy;
    SX = ((b - a) + e * fy) * G;
    SY = ((c - a) + e * fx) * G;
  }

  // 今の場（切り替え中は2つの場を混ぜる）。板の端を押さえている間は指のまわりが渦のように歪む。
  const FLD = { Fc: null, Fp: null, two: false, m: 1, m1: 0, E: 0 };
  const WP = { on: false, x: 0.5, y: 0.5, a: 0, inv: 1 / (0.26 * 0.26), r2: 0.62 * 0.62, pa: 0, pinv: 1 / (0.05 * 0.05) };
  function sampField(x, y) {
    let qx = x, qy = y, c = 1, s = 0, rot = false, pin = 1, pgx = 0, pgy = 0;
    if (WP.on) {
      const dx = x - WP.x, dy = y - WP.y, d2 = dx * dx + dy * dy;
      if (d2 < WP.r2) {
        const th = WP.a * Math.exp(-d2 * WP.inv);
        c = Math.cos(th); s = Math.sin(th); rot = true;
        qx = WP.x + dx * c - dy * s; qy = WP.y + dx * s + dy * c;
        if (WP.pa > 0.001) {
          const ep = WP.pa * Math.exp(-d2 * WP.pinv);
          pin = 1 - ep; const k = 2 * ep * WP.pinv; pgx = k * dx; pgy = k * dy;
        }
      }
    }
    samp(FLD.Fc, qx, qy);
    if (FLD.two) {
      const f = SF, fx = SX, fy = SY;
      samp(FLD.Fp, qx, qy);
      SF = f * FLD.m + SF * FLD.m1; SX = fx * FLD.m + SX * FLD.m1; SY = fy * FLD.m + SY * FLD.m1;
    }
    if (rot) { const ax = SX * c + SY * s, ay = -SX * s + SY * c; SX = ax; SY = ay; }
    if (pin !== 1) { SX = SX * pin + SF * pgx; SY = SY * pin + SF * pgy; SF *= pin; }
  }

  // ---------- 砂 ----------
  // 板の上にちょうどよい粒の数（IDEAL）は画面に合わせる。瓶にはその倍近くの砂がある（注ぎすぎると埋もれる）。
  function defaultIdeal() {
    const w = window.innerWidth || 1024, h = window.innerHeight || 768;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const s0 = Math.min(w, h) * 0.84;
    const l0 = clamp(s0 * Math.min(dpr, 1.15), 240, 1000);
    return Math.round(clamp(34000 * Math.pow(l0 / 1000, 1.6), 7000, 32000));
  }
  const IDEAL = clamp(parseInt(Q.get('n') || '0', 10) || defaultIdeal(), 2000, 40000);
  const NS = Math.round(IDEAL * 2.0);   // 白い砂の総数（板＋台＋瓶）
  const NF = Math.round(IDEAL * 0.3);   // ふわふわの粉の総数
  const N = NS + NF;
  const START_ON = Math.round(IDEAL * 0.92);
  const gx = new Float32Array(N), gy = new Float32Array(N), gz = new Float32Array(N);
  const gvx = new Float32Array(N), gvy = new Float32Array(N), gvz = new Float32Array(N);
  const gcol = new Uint8Array(N), gbig = new Uint8Array(N), gfat = new Uint8Array(N);
  const gst = new Uint8Array(N);   // 0: 板の上 / 1: 台にこぼれた / 2: 瓶の中
  const gtype = new Uint8Array(N); // 0: 白い砂 / 1: ふわふわの粉
  const gcell = new Int32Array(N).fill(-1);
  const OG = 512, CAP = 2;            // 混み具合グリッド（線に太さを出す）
  const occ = new Uint8Array(OG * OG);
  const RB = 0.03;                     // ボルト（ナット）半径
  const R_CLEAR = RB * 1.45;           // 座金の外周まで砂は乗らない
  const THR = 0.075;                   // 砂が跳ね始める振幅（重力加速度に相当）
  const GZ = 2.4;                      // 重力（板座標/s²）
  const HOPV = 0.14;                   // 跳ね上がり速度
  const DIFFV = 0.10;                  // 跳ねた時の横方向ランダム速度
  const DRIFT = 0.26;                  // 節線に向かう流れの強さ
  const RATE = 55;                     // 跳ねる頻度
  const EDGE_W = 0.085;                // 「板の端」とみなす幅
  const BR = 0.058;                    // 掃く指（はけ）の半径

  // 瓶（スタックで出し入れ）
  const jarStk = [new Int32Array(NS), new Int32Array(NF)], jarTop = [0, 0];
  const JAR_CAP = [NS - Math.round(IDEAL * 0.5), NF];
  function jarPush(i) {
    const c = gcell[i];
    if (c >= 0) { if (occ[c] > 0) occ[c]--; gcell[i] = -1; }
    gst[i] = 2; gz[i] = 0; gvz[i] = gvx[i] = gvy[i] = 0;
    const t = gtype[i];
    jarStk[t][jarTop[t]++] = i;
  }
  function jarPop(t) { return jarTop[t] > 0 ? jarStk[t][--jarTop[t]] : -1; }

  // 砂の色（白い砂。少しだけ色味のばらつき）＋ふわふわの粉（淡いピンク・藤色・桃色）
  const PAL_RGB = [
    [238, 234, 224], [250, 248, 241], [222, 216, 204], [200, 194, 182],
    [228, 214, 190], [255, 254, 250],
    [255, 186, 212], [210, 192, 255], [255, 210, 180],
  ];
  const PAL_W = [0.34, 0.26, 0.2, 0.1, 0.06, 0.04];
  const abgr = (r, g, b, a) => (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
  const PAL = PAL_RGB.map(([r, g, b]) => abgr(r, g, b, 255));
  const PAL_DIM = PAL_RGB.map(([r, g, b]) => abgr(r * 0.8, g * 0.8, b * 0.8, 255));
  const PAL_DIM2 = PAL_RGB.map(([r, g, b]) => abgr(r * 0.62, g * 0.62, b * 0.62, 255));
  const PAL_TBL = PAL_RGB.map(([r, g, b]) => abgr(r * 0.7, g * 0.66, b * 0.6, 255));
  const C_PILE = abgr(255, 254, 250, 255);
  const C_AIR = abgr(255, 255, 255, 255);
  const SH_GROUND = abgr(0, 0, 0, 120);
  const SH_AIR = abgr(0, 0, 0, 70);
  const PAL_CSS = PAL_RGB.map(([r, g, b]) => `rgb(${r},${g},${b})`);

  function pickColor() {
    let r = rnd();
    for (let k = 0; k < PAL_W.length; k++) { r -= PAL_W[k]; if (r <= 0) return k; }
    return 0;
  }

  function place(i) {
    let cx = (gx[i] * OG) | 0, cy = (gy[i] * OG) | 0;
    cx = cx < 0 ? 0 : cx >= OG ? OG - 1 : cx;
    cy = cy < 0 ? 0 : cy >= OG ? OG - 1 : cy;
    let c = cy * OG + cx;
    if (occ[c] >= CAP) {
      for (let t = 0; t < 5; t++) {
        const r = t < 3 ? 1 : 2;
        const nx = cx + ((rnd() * (2 * r + 1)) | 0) - r, ny = cy + ((rnd() * (2 * r + 1)) | 0) - r;
        if (nx < 0 || ny < 0 || nx >= OG || ny >= OG) continue;
        const nc = ny * OG + nx;
        if (occ[nc] < CAP) {
          c = nc; gx[i] = (nx + rnd()) / OG; gy[i] = (ny + rnd()) / OG;
          break;
        }
      }
    }
    if (occ[c] < 255) occ[c]++;
    gcell[i] = c;
  }

  function scatter() {
    occ.fill(0);
    const clumps = [];
    for (let k = 0; k < 9; k++) clumps.push([0.15 + 0.7 * rnd(), 0.15 + 0.7 * rnd(), 0.05 + 0.12 * rnd()]);
    jarTop[0] = jarTop[1] = 0;
    for (let i = 0; i < N; i++) {
      const fl = i >= NS;
      gtype[i] = fl ? 1 : 0;
      gcol[i] = fl ? 6 + ((rnd() * 3) | 0) : pickColor();
      gbig[i] = rnd() < 0.16 ? 1 : 0; gfat[i] = (rnd() * 256) | 0;
      gz[i] = 0; gvx[i] = gvy[i] = gvz[i] = 0; gcell[i] = -1;
      if (fl || i >= START_ON) { jarPush(i); continue; }
      let x = 0.5, y = 0.5;
      for (let tries = 0; tries < 30; tries++) {
        if (rnd() < 0.6) {
          x = 0.01 + 0.98 * rnd(); y = 0.01 + 0.98 * rnd();
        } else {
          const c = clumps[(rnd() * clumps.length) | 0];
          const r = c[2] * Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * 0.7, a = rnd() * TAU;
          x = c[0] + Math.cos(a) * r; y = c[1] + Math.sin(a) * r;
        }
        const dx = x - 0.5, dy = y - 0.5;
        if (x > 0.006 && x < 0.994 && y > 0.006 && y < 0.994 && dx * dx + dy * dy > R_CLEAR * R_CLEAR * 1.1) break;
      }
      gx[i] = x; gy[i] = y; gst[i] = 0;
      place(i);
    }
  }

  // ---------- 保存（見つけた結果・音板の金の星） ----------
  const SAVE_KEY = 'f56-chladni-v2';
  const NOSAVE = Q.has('nosave');
  const SAVE = { found: {}, stars: [0, 0, 0, 0, 0, 0, 0], finale: 0 };
  if (!NOSAVE) {
    try {
      const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (d && typeof d === 'object') {
        if (d.found && typeof d.found === 'object') for (const k in d.found) SAVE.found[k] = d.found[k] | 0;
        if (Array.isArray(d.stars)) for (let i = 0; i < NB; i++) SAVE.stars[i] = d.stars[i] ? 1 : 0;
        SAVE.finale = d.finale ? 1 : 0;
      }
    } catch (e) { /* 保存がなくても遊べる */ }
  }
  function save() {
    if (NOSAVE) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(SAVE)); } catch (e) { /* noop */ }
  }

  // 結果の種類（メダル棚の並び順）。cat: 0 できばえ / 1 しっぱい / 2 いたずら / 3 音の順番 / 4 おしまい
  const RESULTS = [
    ['great', 0], ['good', 0], ['meh', 0],
    ['splash', 1], ['buried', 1], ['tilt', 1],
    ['mix', 2], ['warp', 2], ['fluff', 2], ['freeze', 2], ['ring', 2], ['draw', 2],
    ['stairs', 3], ['slide', 3],
    ['clean', 4], ['finale', 4],
  ].map(([id, cat], k) => ({ id, cat, k }));
  const RES = {};
  for (const r of RESULTS) RES[r.id] = r;

  // ---------- 状態 ----------
  const S = {
    T: 0,
    firstTap: -1, lastTap: -10, lastTouch: 0, charge: 0,
    turned: false, turnT: -1,
    fc: MODES[START_MODE], fp: null, mix: 1, cur: START_MODE, cur2: -1,
    Esing: 0, singTarget: 0, singLvl: 1, singUntil: 0, Etap: 0, chaos: 0, riseTau: 0.55,
    revealT: -1, barTapped: false, lastBarTap: -100, lastBarI: -1, lastBarT: -10, seqT: -10,
    air: 0, moving: false,
    loud: 0, splashT: -10, splats: 0, spillUntil: 0,
    boltLv: 0, boltTurns: 0, boltRot: 0.21, boltRotTo: 0.21, boltLift: 0, nutWob: 0,
    tiltX: 0, tiltY: 1, tiltA: 0,
    damp: false, warpHold: false, warpA: 0, warpA0: 0, warpRelT: -10, warpStart: -10, warpRec: false,
    tremble: 0, crisp: 0, drive: 0, dirty: true, loudPeak: 0,
    evalPending: false, settleT: 0, evalNext: 0, evalMass: 0.92, lastGrade: '', lastGradeT: -10,
    plateSand: START_ON, plateFluff: 0, tableCnt: 0, mass: START_ON / IDEAL, massK: 1, fatP: 0,
    drawLen: 0, cleanArmed: true, blanket: 0, sweepV: 0, sweepAcc: 0,
    glowGold: 0, glowMeh: 0, glowBlue: 0, glowSand: 0, shine: -10,
    finaleT: -1, finaleStep: -1, finaleQueued: -1,
    pouring: 0,
  };
  const waves = [];      // 叩いた時に砂の上を広がる振動の輪（line: 上から下へ走る波）
  const ripples = [];    // 指の下に出る淡い輪（UI）
  const sparkles = [];   // きらめき（板座標）
  const flyers = [];     // 飛んでいくメダル・星・砂ぼこり（画面座標）
  const rises = [];      // 立ちのぼる光の粒（画面座標）
  const barGlow = new Float32Array(NB);
  const barWob = new Float32Array(NB);
  const slotGlow = new Float32Array(RESULTS.length);
  const tapHist = [];
  const barHist = [];
  const holdBars = new Map();
  const NUT = { state: 'on', x: 0, y: 0, fx: 0, fy: 0, tx: 0, ty: 0, t0: 0, dur: 0.6, px: 0.5, py: 1.05 };

  // ---------- キャンバス / レイアウト ----------
  const bgC = document.getElementById('bg'), bg = bgC.getContext('2d', { alpha: false });
  const sandC = document.getElementById('sand'), sandX = sandC.getContext('2d');
  const uiC = document.getElementById('ui'), ui = uiC.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  const P = { x: 0, y: 0, s: 0 };
  const BA = { x: 0, y: 0, w: 0, h: 0, land: true };
  const TA = { x: 0, y: 0, w: 0, h: 0, land: true };
  const bars = []; // {x,y,w,h,cx,cy} CSS px
  const slots = []; // メダル棚 {x,y,r}
  const JARS = [
    { type: 0, hx: 0, hy: 0, w: 0, h: 0, x: 0, y: 0, rot: 0, held: null, fx: 0, fy: 0, t0: 0, moved: false, wob: 0, acc: 0, pour: false, mx: 0, my: 0, lx: 0, ly: 0, emptyT: -10 },
    { type: 1, hx: 0, hy: 0, w: 0, h: 0, x: 0, y: 0, rot: 0, held: null, fx: 0, fy: 0, t0: 0, moved: false, wob: 0, acc: 0, pour: false, mx: 0, my: 0, lx: 0, ly: 0, emptyT: -10 },
  ];
  let barSprites = [], barGlowSprites = [], frameSprite = null, jarSprites = [];
  const medalSprites = {};
  let LP = 0, SW = 0, SH = 0, OX = 0, OY = 0, MX = 0.05, MY = 0.05, GAP = 20;
  let sandImg = null, sand32 = null;
  let sandDirty = true, uiDirty = true;

  function layout() {
    W = Math.max(1, window.innerWidth); H = Math.max(1, window.innerHeight);
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    const land = W >= H * 1.05;
    BA.land = land; TA.land = land;
    if (land) {
      const bw = clamp(W * 0.2, 120, 300);
      const tw = clamp(W * 0.11, 84, 160);
      const gap = clamp(W * 0.03, 14, 44);
      const s = Math.min(H * 0.86, (W - bw - tw - gap * 2) * 0.95);
      const total = tw + gap + s + gap + bw;
      const x0 = (W - total) / 2;
      P.s = s; P.x = x0 + tw + gap; P.y = (H - s) / 2;
      TA.x = x0; TA.y = P.y; TA.w = tw; TA.h = s;
      BA.x = P.x + s + gap; BA.w = bw; BA.y = P.y + s * 0.04; BA.h = s * 0.92;
      GAP = gap;
    } else {
      const bh = clamp(H * 0.18, 110, 280);
      const th = clamp(H * 0.1, 76, 150);
      const gap = clamp(H * 0.025, 12, 40);
      const s = Math.min(W * 0.92, (H - bh - th - gap * 2) * 0.95);
      const total = th + gap + s + gap + bh;
      const y0 = (H - total) / 2;
      P.s = s; P.x = (W - s) / 2; P.y = y0 + th + gap;
      TA.x = P.x; TA.y = y0; TA.w = s; TA.h = th;
      BA.y = P.y + s + gap; BA.h = bh; BA.x = P.x + s * 0.04; BA.w = s * 0.92;
      GAP = gap;
    }
    // 砂キャンバスは板より少し大きい（まわりの台にこぼれた砂も描く）
    const sideRoom = land ? GAP * 0.85 : (W - P.s) / 2 * 0.9;
    const vertRoom = land ? (H - P.s) / 2 * 0.9 : GAP * 0.85;
    MX = clamp(sideRoom / P.s, 0.025, 0.09); MY = clamp(vertRoom / P.s, 0.025, 0.11);
    LP = Math.round(clamp(P.s * Math.min(DPR, 1.15), 240, 1000));
    SW = Math.round(LP * (1 + 2 * MX)); SH = Math.round(LP * (1 + 2 * MY));
    OX = MX * LP; OY = MY * LP;
    for (const c of [bgC, uiC]) {
      c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
      c.style.width = W + 'px'; c.style.height = H + 'px';
    }
    sandC.width = SW; sandC.height = SH;
    const k = P.s / LP;
    sandC.style.left = (P.x - OX * k) + 'px'; sandC.style.top = (P.y - OY * k) + 'px';
    sandC.style.width = (SW * k) + 'px'; sandC.style.height = (SH * k) + 'px';
    sandImg = sandX.createImageData(SW, SH);
    sand32 = new Uint32Array(sandImg.data.buffer);
    // 台の砂を新しい余白の中へ
    for (let i = 0; i < N; i++) if (gst[i] === 1) { gx[i] = softOut(gx[i], MX); gy[i] = softOut(gy[i], MY); }
    layoutBars();
    layoutTools();
    if (NUT.state === 'table') { NUT.x = P.x + NUT.px * P.s; NUT.y = P.y + NUT.py * P.s; }
    renderBG();
    sandDirty = true; uiDirty = true;
  }

  // ---------- 背景（台・板・座金） ----------
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }

  function renderBG() {
    const c = bg;
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    const sv = seed; seed = 12345; // 背景は毎回同じ見た目に
    // 台（暗い木の実験台）
    c.fillStyle = '#17100c'; c.fillRect(0, 0, W, H);
    const lines = Math.round(H / 1.6);
    for (let k = 0; k < lines; k++) {
      const y0 = (k / lines) * H * 1.1 - H * 0.05;
      const amp = 2 + rnd() * 6, fr = 0.002 + rnd() * 0.004, ph = rnd() * TAU;
      const shade = rnd();
      c.strokeStyle = shade < 0.5 ? `rgba(70,46,30,${0.05 + rnd() * 0.10})` : `rgba(0,0,0,${0.08 + rnd() * 0.14})`;
      c.lineWidth = 0.6 + rnd() * 1.6;
      c.beginPath();
      for (let x = -20; x <= W + 40; x += 40) {
        const y = y0 + Math.sin(x * fr + ph) * amp + Math.sin(x * fr * 3.1 + ph * 2) * amp * 0.25;
        if (x === -20) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
    }
    c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1.2;
    for (const fy of [0.07, 0.93]) {
      c.beginPath(); c.moveTo(0, H * fy); c.lineTo(W, H * fy); c.stroke();
    }
    // 照明（スポットライトの光だまり）と周辺減光
    const cx = P.x + P.s * 0.5, cy = P.y + P.s * 0.5;
    let g = c.createRadialGradient(cx, cy - P.s * 0.1, P.s * 0.1, cx, cy, Math.max(W, H) * 0.85);
    g.addColorStop(0, 'rgba(255,214,170,0.13)');
    g.addColorStop(0.45, 'rgba(255,200,150,0.04)');
    g.addColorStop(1, 'rgba(0,0,0,0.55)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);

    // 板の影
    const s = P.s, r = Math.max(2, s * 0.007);
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.85)'; c.shadowBlur = s * 0.05;
    c.shadowOffsetX = s * 0.012; c.shadowOffsetY = s * 0.03;
    rr(c, P.x, P.y, s, s, r); c.fillStyle = '#000'; c.fill();
    c.restore();
    const th = Math.max(2, s * 0.0045);
    rr(c, P.x + th * 0.4, P.y + th, s, s, r);
    g = c.createLinearGradient(0, P.y + s - 2, 0, P.y + s + th);
    g.addColorStop(0, '#2e3134'); g.addColorStop(1, '#141517');
    c.fillStyle = g; c.fill();

    // 板の上面（黒い塗装の金属板）
    c.save();
    rr(c, P.x, P.y, s, s, r); c.clip();
    g = c.createLinearGradient(P.x, P.y, P.x + s, P.y + s);
    g.addColorStop(0, '#1b1c1e'); g.addColorStop(0.45, '#0d0e0f'); g.addColorStop(1, '#09090a');
    c.fillStyle = g; c.fillRect(P.x, P.y, s, s);
    const nl = Math.round(s * 0.9);
    for (let k = 0; k < nl; k++) {
      const y = P.y + rnd() * s;
      c.strokeStyle = rnd() < 0.5 ? `rgba(255,255,255,${0.008 + rnd() * 0.022})` : `rgba(0,0,0,${0.05 + rnd() * 0.08})`;
      c.lineWidth = 0.5 + rnd() * 0.8;
      const x0 = P.x + rnd() * s * 0.4 - s * 0.2, len = s * (0.3 + rnd() * 1.0);
      c.beginPath(); c.moveTo(x0, y); c.lineTo(x0 + len, y + (rnd() - 0.5) * 1.5); c.stroke();
    }
    for (let k = 0; k < 50; k++) {
      const x = P.x + rnd() * s, y = P.y + rnd() * s, a = rnd() * TAU, len = 3 + rnd() * s * 0.04;
      c.strokeStyle = `rgba(255,255,255,${0.02 + rnd() * 0.04})`; c.lineWidth = 0.5;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * len * 0.5 + (rnd() - 0.5) * 3, y + Math.sin(a) * len * 0.5 + (rnd() - 0.5) * 3, x + Math.cos(a) * len, y + Math.sin(a) * len); c.stroke();
    }
    c.save();
    c.translate(P.x + s * 0.3, P.y + s * 0.26); c.rotate(-0.62); c.scale(1, 0.42);
    g = c.createRadialGradient(0, 0, 0, 0, 0, s * 0.42);
    g.addColorStop(0, 'rgba(210,220,235,0.085)'); g.addColorStop(0.55, 'rgba(210,220,235,0.035)'); g.addColorStop(1, 'rgba(210,220,235,0)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, s * 0.42, 0, TAU); c.fill();
    c.restore();
    g = c.createLinearGradient(P.x, P.y + s, P.x + s, P.y);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.62, 'rgba(255,255,255,0)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.025)'); g.addColorStop(0.8, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(P.x, P.y, s, s);
    g = c.createRadialGradient(P.x + s / 2, P.y + s / 2, s * 0.45, P.x + s / 2, P.y + s / 2, s * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.35)');
    c.fillStyle = g; c.fillRect(P.x, P.y, s, s);
    c.restore();
    c.save();
    rr(c, P.x + 0.5, P.y + 0.5, s - 1, s - 1, r);
    g = c.createLinearGradient(P.x, P.y, P.x + s, P.y + s);
    g.addColorStop(0, 'rgba(255,255,255,0.34)'); g.addColorStop(0.5, 'rgba(255,255,255,0.10)'); g.addColorStop(1, 'rgba(255,255,255,0.05)');
    c.strokeStyle = g; c.lineWidth = 1; c.stroke();
    c.restore();

    drawWasher(c, cx, cy, s * RB);
    seed = sv;
  }

  // 座金とボルトの軸（ナットは UI 側で描く：ゆるむ・外れる・回るため）
  function drawWasher(c, cx, cy, rb) {
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.8)'; c.shadowBlur = rb * 0.5; c.shadowOffsetX = rb * 0.12; c.shadowOffsetY = rb * 0.25;
    c.beginPath(); c.arc(cx, cy, rb * 1.4, 0, TAU);
    const g = c.createRadialGradient(cx - rb * 0.5, cy - rb * 0.6, rb * 0.2, cx, cy, rb * 1.45);
    g.addColorStop(0, '#a9adb2'); g.addColorStop(0.55, '#6d7176'); g.addColorStop(1, '#3b3e42');
    c.fillStyle = g; c.fill();
    c.restore();
    c.beginPath(); c.arc(cx, cy, rb * 1.4 - 0.5, 0, TAU);
    c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 0.8; c.stroke();
    drawStud(c, cx, cy, rb);
  }
  function drawStud(c, cx, cy, rb) {
    c.beginPath(); c.arc(cx, cy, rb * 0.42, 0, TAU);
    const g2 = c.createRadialGradient(cx - rb * 0.12, cy - rb * 0.15, rb * 0.02, cx, cy, rb * 0.45);
    g2.addColorStop(0, '#a6aaaf'); g2.addColorStop(1, '#45484c');
    c.fillStyle = g2; c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.4)'; c.lineWidth = 0.7;
    for (let k = 1; k <= 3; k++) { c.beginPath(); c.arc(cx, cy, rb * 0.42 * k / 3.4, 0, TAU); c.stroke(); }
  }

  // 六角ナット（面ごとに明るさを変える）。lift: 浮き上がり（ゆるみ）
  function drawNut(c, cx, cy, rb, rot, lift) {
    const oy = -lift * rb * 0.5;
    const ncy = cy + oy;
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = rb * (0.25 + 0.6 * lift);
    c.shadowOffsetX = rb * (0.08 + 0.25 * lift); c.shadowOffsetY = rb * (0.15 + 0.7 * lift);
    c.beginPath();
    for (let k = 0; k < 6; k++) { const a = rot + k * TAU / 6; const x = cx + Math.cos(a) * rb, y = ncy + Math.sin(a) * rb; if (k) c.lineTo(x, y); else c.moveTo(x, y); }
    c.closePath(); c.fillStyle = '#55595e'; c.fill();
    c.restore();
    const lx = -0.6, ly = -0.8;
    for (let k = 0; k < 6; k++) {
      const a0 = rot + k * TAU / 6, a1 = a0 + TAU / 6, am = (a0 + a1) / 2;
      const lit = Math.cos(am) * lx + Math.sin(am) * ly;
      const v = Math.round(clamp(118 + lit * 70, 50, 200));
      c.beginPath();
      c.moveTo(cx + Math.cos(a0) * rb, ncy + Math.sin(a0) * rb);
      c.lineTo(cx + Math.cos(a1) * rb, ncy + Math.sin(a1) * rb);
      c.lineTo(cx + Math.cos(a1) * rb * 0.78, ncy + Math.sin(a1) * rb * 0.78);
      c.lineTo(cx + Math.cos(a0) * rb * 0.78, ncy + Math.sin(a0) * rb * 0.78);
      c.closePath(); c.fillStyle = `rgb(${v},${v + 3},${v + 7})`; c.fill();
    }
    c.beginPath();
    for (let k = 0; k < 6; k++) { const a = rot + k * TAU / 6; const x = cx + Math.cos(a) * rb * 0.78, y = ncy + Math.sin(a) * rb * 0.78; if (k) c.lineTo(x, y); else c.moveTo(x, y); }
    c.closePath();
    const g2 = c.createRadialGradient(cx - rb * 0.3, ncy - rb * 0.35, rb * 0.05, cx, ncy, rb * 0.8);
    g2.addColorStop(0, '#b9bdc2'); g2.addColorStop(1, '#6b6f74');
    c.fillStyle = g2; c.fill();
    // 穴からのぞく軸の先
    c.beginPath(); c.arc(cx, ncy, rb * 0.42, 0, TAU);
    c.fillStyle = lift > 0.05 ? '#2a2c2f' : '#5d6166'; c.fill();
    if (lift < 0.6) drawStud(c, cx, cy + oy * 0.3, rb);
  }

  // ---------- 音板（鉄琴）: 音の高さを選ぶ ----------
  const BAR_HUE = [2, 26, 48, 128, 196, 228, 276];
  function layoutBars() {
    bars.length = 0;
    for (let i = 0; i < NB; i++) {
      const lenK = 1 - 0.42 * i / (NB - 1);
      if (BA.land) {
        const sh = BA.h / NB, th = Math.min(sh * 0.62, BA.w * 0.3), len = BA.w * lenK;
        const cy = BA.y + BA.h - (i + 0.5) * sh, cx = BA.x + BA.w / 2;
        bars.push({ x: cx - len / 2, y: cy - th / 2, w: len, h: th, cx, cy });
      } else {
        const sw = BA.w / NB, th = Math.min(sw * 0.62, BA.h * 0.3), len = BA.h * lenK;
        const cx = BA.x + (i + 0.5) * sw, cy = BA.y + BA.h / 2;
        bars.push({ x: cx - th / 2, y: cy - len / 2, w: th, h: len, cx, cy });
      }
    }
    frameSprite = makeFrameSprite();
    barSprites = bars.map((b, i) => makeBarSprite(b, i, false));
    barGlowSprites = bars.map((b, i) => makeBarSprite(b, i, true));
  }

  function makeFrameSprite() {
    const n = bars.length, pad = 30;
    const cw = BA.w + pad * 2, ch = BA.h + pad * 2;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(cw * DPR); cv.height = Math.ceil(ch * DPR);
    const c = cv.getContext('2d');
    c.scale(DPR, DPR); c.translate(pad - BA.x, pad - BA.y);
    const b0 = bars[0], b1 = bars[n - 1];
    const land = BA.land;
    const th = land ? b0.h : b0.w;
    const railW = th * 0.42;
    const ext = (land ? BA.h : BA.w) / n * 0.55;
    const rails = [];
    for (const sgn of [-1, 1]) {
      if (land) {
        const xa = b0.cx + sgn * b0.w * 0.28, xb = b1.cx + sgn * b1.w * 0.28;
        const ya = b0.cy + ext, yb = b1.cy - ext;
        rails.push([xa + (xa - xb) * ext / (ya - yb), ya, xb - (xa - xb) * ext / (ya - yb), yb]);
      } else {
        const ya = b0.cy + sgn * b0.h * 0.28, yb = b1.cy + sgn * b1.h * 0.28;
        const xa = b0.cx - ext, xb = b1.cx + ext;
        rails.push([xa, ya - (yb - ya) * ext / (xb - xa), xb, yb + (yb - ya) * ext / (xb - xa)]);
      }
    }
    const seg = (x0, y0, x1, y1, w, style, shadow) => {
      c.save();
      if (shadow) { c.shadowColor = 'rgba(0,0,0,0.65)'; c.shadowBlur = w * 0.8; c.shadowOffsetX = w * 0.15; c.shadowOffsetY = w * 0.4; }
      c.strokeStyle = style; c.lineWidth = w; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
      c.restore();
    };
    const wood = '#5b3a22', woodLight = 'rgba(255,220,170,0.16)', felt = '#6e2427';
    const [r0, r1] = rails;
    seg(r0[0], r0[1], r1[0], r1[1], railW * 1.1, wood, true);
    seg(r0[2], r0[3], r1[2], r1[3], railW * 1.1, wood, true);
    for (const r of rails) {
      seg(r[0], r[1], r[2], r[3], railW, wood, true);
      seg(r[0], r[1], r[2], r[3], railW * 0.35, woodLight, false);
      seg(r[0], r[1], r[2], r[3], railW * 0.5, felt, false);
    }
    return { cv, pad, cw, ch };
  }

  function makeBarSprite(b, i, glow) {
    const pad = Math.max(b.w, b.h) * 0.25 + 12;
    const cw = b.w + pad * 2, ch = b.h + pad * 2;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(cw * DPR); cv.height = Math.ceil(ch * DPR);
    const c = cv.getContext('2d');
    c.scale(DPR, DPR);
    const x = pad, y = pad, w = b.w, h = b.h, r = Math.min(w, h) * 0.18;
    const hue = BAR_HUE[i];
    if (glow) {
      c.shadowColor = `hsla(${hue},90%,70%,0.95)`; c.shadowBlur = Math.min(w, h) * 0.9;
      rr(c, x, y, w, h, r); c.fillStyle = `hsla(${hue},90%,72%,0.9)`; c.fill();
      c.shadowBlur = 0;
      rr(c, x, y, w, h, r); c.fillStyle = 'rgba(255,255,255,0.35)'; c.fill();
      return { cv, pad, cw, ch };
    }
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.7)'; c.shadowBlur = Math.min(w, h) * 0.35;
    c.shadowOffsetX = Math.min(w, h) * 0.08; c.shadowOffsetY = Math.min(w, h) * 0.22;
    rr(c, x, y, w, h, r); c.fillStyle = `hsl(${hue},55%,40%)`; c.fill();
    c.restore();
    const horiz = w >= h;
    const g = horiz ? c.createLinearGradient(0, y, 0, y + h) : c.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, `hsl(${hue},70%,74%)`);
    g.addColorStop(0.18, `hsl(${hue},66%,60%)`);
    g.addColorStop(0.55, `hsl(${hue},60%,48%)`);
    g.addColorStop(1, `hsl(${hue},62%,32%)`);
    rr(c, x, y, w, h, r); c.fillStyle = g; c.fill();
    const g2 = horiz ? c.createLinearGradient(x, 0, x + w, 0) : c.createLinearGradient(0, y, 0, y + h);
    g2.addColorStop(0, 'rgba(255,255,255,0)'); g2.addColorStop(0.3, 'rgba(255,255,255,0.18)');
    g2.addColorStop(0.45, 'rgba(255,255,255,0)'); g2.addColorStop(1, 'rgba(255,255,255,0.06)');
    rr(c, x, y, w, h, r); c.fillStyle = g2; c.fill();
    rr(c, x + 0.5, y + 0.5, w - 1, h - 1, r); c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 1; c.stroke();
    const sr = Math.min(w, h) * 0.13;
    const pts = horiz ? [[x + w * 0.22, y + h / 2], [x + w * 0.78, y + h / 2]] : [[x + w / 2, y + h * 0.22], [x + w / 2, y + h * 0.78]];
    for (const [sx, sy] of pts) {
      const gg = c.createRadialGradient(sx - sr * 0.3, sy - sr * 0.4, sr * 0.1, sx, sy, sr);
      gg.addColorStop(0, '#f1f2f3'); gg.addColorStop(1, '#7c8085');
      c.beginPath(); c.arc(sx, sy, sr, 0, TAU); c.fillStyle = gg; c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.4)'; c.lineWidth = Math.max(0.8, sr * 0.22);
      c.beginPath(); c.moveTo(sx - sr * 0.6, sy); c.lineTo(sx + sr * 0.6, sy); c.stroke();
    }
    return { cv, pad, cw, ch };
  }

  function barStarPos(i) {
    const b = bars[i];
    if (BA.land) return { x: b.x + b.w - b.h * 0.5, y: b.cy, r: b.h * 0.34 };
    return { x: b.cx, y: b.y + b.w * 0.5, r: b.w * 0.34 };
  }

  function barsOn() { return S.revealT >= 0 && S.T >= S.revealT + 0.3; }
  function barAt(x, y) {
    if (!barsOn()) return -1;
    const m = 30;
    if (BA.land) {
      if (x < BA.x - m || y < BA.y - m || y > BA.y + BA.h + m) return -1;
      return clamp(Math.floor((BA.y + BA.h - y) / (BA.h / NB)), 0, NB - 1);
    }
    if (y < BA.y - m || x < BA.x - m || x > BA.x + BA.w + m) return -1;
    return clamp(Math.floor((x - BA.x) / (BA.w / NB)), 0, NB - 1);
  }

  // ---------- 道具（瓶）とメダル棚 ----------
  function layoutTools() {
    const n = RESULTS.length;
    if (TA.land) {
      const jh = Math.min(TA.h * 0.18, TA.w * 1.05), jw = jh * 0.72;
      for (let k = 0; k < 2; k++) {
        const j = JARS[k];
        j.w = jw; j.h = jh; j.hx = TA.x + TA.w / 2; j.hy = TA.y + jh * 0.55 + k * (jh * 1.16);
      }
      const top = TA.y + jh * 2.32 + 10, regionH = TA.y + TA.h - top;
      const cell = Math.min(TA.w / 2, regionH / 8);
      slots.length = 0;
      for (let k = 0; k < n; k++) {
        const col = k % 2, row = (k / 2) | 0;
        slots.push({ x: TA.x + TA.w / 2 + (col - 0.5) * cell, y: top + (row + 0.5) * cell, r: cell * 0.4 });
      }
    } else {
      const jh = TA.h * 0.94, jw = jh * 0.72;
      for (let k = 0; k < 2; k++) {
        const j = JARS[k];
        j.w = jw; j.h = jh; j.hx = TA.x + jw * 0.62 + k * jw * 1.3; j.hy = TA.y + TA.h / 2;
      }
      const left = TA.x + jw * 2.6 + 10, regionW = TA.x + TA.w - left;
      const cell = Math.min(TA.h / 2, regionW / 8);
      slots.length = 0;
      for (let k = 0; k < n; k++) {
        const col = k % 8, row = (k / 8) | 0;
        slots.push({ x: left + (col + 0.5) * cell, y: TA.y + TA.h / 2 + (row - 0.5) * cell, r: cell * 0.4 });
      }
    }
    for (const j of JARS) if (j.held === null) { j.x = j.hx; j.y = j.hy; }
    jarSprites = [makeJarSprite(0), makeJarSprite(1)];
    for (const k in medalSprites) delete medalSprites[k];
  }

  function jarPath(c, w, h) {
    // 口が上の、少し丸いガラス瓶（中心が原点）
    const bw = w / 2, top = -h / 2, nk = w * 0.32, nh = h * 0.12;
    c.beginPath();
    c.moveTo(-nk, top);
    c.lineTo(nk, top);
    c.lineTo(nk, top + nh);
    c.quadraticCurveTo(bw, top + nh, bw, top + nh + h * 0.16);
    c.lineTo(bw, h / 2 - w * 0.2);
    c.quadraticCurveTo(bw, h / 2, bw - w * 0.2, h / 2);
    c.lineTo(-bw + w * 0.2, h / 2);
    c.quadraticCurveTo(-bw, h / 2, -bw, h / 2 - w * 0.2);
    c.lineTo(-bw, top + nh + h * 0.16);
    c.quadraticCurveTo(-bw, top + nh, -nk, top + nh);
    c.closePath();
  }

  function makeJarSprite(type) {
    const j = JARS[type], w = j.w, h = j.h, pad = 8;
    const mk = () => { const cv = document.createElement('canvas'); cv.width = Math.ceil((w + pad * 2) * DPR); cv.height = Math.ceil((h + pad * 2) * DPR); const c = cv.getContext('2d'); c.scale(DPR, DPR); c.translate(w / 2 + pad, h / 2 + pad); return { cv, c }; };
    // 中身（いっぱいの状態。下から必要な分だけ切り出して描く）
    const fill = mk();
    {
      const c = fill.c;
      c.save(); jarPath(c, w * 0.9, h * 0.94); c.clip();
      const g = c.createLinearGradient(-w / 2, 0, w / 2, 0);
      if (type === 0) { g.addColorStop(0, '#cfc7b6'); g.addColorStop(0.4, '#f1ece0'); g.addColorStop(1, '#b8b0a0'); }
      else { g.addColorStop(0, '#e9a9c6'); g.addColorStop(0.4, '#ffd6e8'); g.addColorStop(1, '#c6b2ef'); }
      c.fillStyle = g; c.fillRect(-w, -h, w * 2, h * 2);
      const sv = seed; seed = 777 + type;
      for (let k = 0; k < w * h * 0.08; k++) {
        const ci = type === 0 ? pickColor() : 6 + ((rnd() * 3) | 0);
        c.fillStyle = PAL_CSS[ci];
        c.fillRect(-w / 2 + rnd() * w, -h / 2 + rnd() * h, 1.2, 1.2);
      }
      seed = sv;
      c.restore();
    }
    // ガラス
    const glass = mk();
    {
      const c = glass.c;
      jarPath(c, w, h);
      c.fillStyle = 'rgba(190,215,230,0.10)'; c.fill();
      c.lineWidth = Math.max(1.5, w * 0.035); c.strokeStyle = 'rgba(220,235,245,0.55)'; c.stroke();
      c.save(); jarPath(c, w, h); c.clip();
      const g = c.createLinearGradient(-w / 2, 0, w / 2, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.18, 'rgba(255,255,255,0.32)');
      g.addColorStop(0.3, 'rgba(255,255,255,0)'); g.addColorStop(0.82, 'rgba(255,255,255,0.08)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(-w, -h, w * 2, h * 2);
      c.restore();
      // 口の縁
      c.beginPath(); c.ellipse(0, -h / 2, w * 0.33, w * 0.06, 0, 0, TAU);
      c.strokeStyle = 'rgba(235,245,250,0.7)'; c.lineWidth = Math.max(1.5, w * 0.04); c.stroke();
      // ラベルの代わりの色リボン（文字なし）
      c.fillStyle = type === 0 ? 'rgba(240,235,220,0.55)' : 'rgba(255,170,205,0.6)';
      rr(c, -w * 0.5, h * 0.08, w, h * 0.1, 3); c.fill();
    }
    return { fill: fill.cv, glass: glass.cv, pad, w, h };
  }

  function toolsOn() { return S.revealT >= 0 && S.T >= S.revealT + 0.9; }
  function jarAt(x, y) {
    if (!toolsOn()) return -1;
    for (let k = 0; k < 2; k++) {
      const j = JARS[k];
      if (Math.abs(x - j.x) < j.w * 0.62 && Math.abs(y - j.y) < j.h * 0.6) return k;
    }
    return -1;
  }

  // ---------- 音（Web Audio 合成） ----------
  const A = { ctx: null, ok: false, bus: null, out: null, voices: [], singLP: null, sizzle: null, click: null, noise: null, pourG: null, sweepG: null,
    lastUpd: 0, lv: [-1, -1], sizLvl: -1, pourLvl: -1, swLvl: -1, lpf: -1, pf: 1, lastStrike: -1, lastBar: -1, lastTick: -1, strikeOut: null };

  function audioUnlock() {
    try {
      if (!A.ctx) {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return;
        A.ctx = new Ctor();
        buildAudio();
      }
      if (A.ctx.state !== 'running') A.ctx.resume();
      const b = A.ctx.createBuffer(1, 1, 22050), s = A.ctx.createBufferSource();
      s.buffer = b; s.connect(A.ctx.destination); s.start(0);
    } catch (e) { /* 音が出なくても遊べる */ }
  }

  function buildAudio() {
    const ac = A.ctx;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.25;
    const master = ac.createGain(); master.gain.value = 0.75;
    const tone = ac.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 7500; tone.Q.value = 0.4;
    master.connect(tone); tone.connect(comp); comp.connect(ac.destination);
    A.out = comp;
    const conv = ac.createConvolver(); conv.buffer = makeIR(ac, 2.6);
    const wet = ac.createGain(); wet.gain.value = 0.3;
    conv.connect(wet); wet.connect(master);
    const bus = ac.createGain(); bus.connect(master); bus.connect(conv);
    A.bus = bus;
    // 板が歌う音（共鳴）: 2声（混ぜた時は2つの音が同時に鳴る）
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = 0.3;
    lp.connect(bus); A.singLP = lp;
    A.voices = [makeVoice(S.fc.f), makeVoice(S.fc.f)];
    // 砂がはねる「シャラシャラ」音
    const len = ac.sampleRate * 2, nb = ac.createBuffer(1, len, ac.sampleRate), d = nb.getChannelData(0);
    let env = 0;
    for (let i = 0; i < len; i++) {
      if (rnd() < 0.012) env = 0.3 + rnd() * 0.7;
      env *= 0.93;
      d[i] = (rnd() * 2 - 1) * env;
    }
    const src = ac.createBufferSource(); src.buffer = nb; src.loop = true;
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2200;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 5200; bp.Q.value = 0.5;
    const sz = ac.createGain(); sz.gain.value = 0;
    src.connect(hp); hp.connect(bp); bp.connect(sz); sz.connect(bus); src.start();
    A.sizzle = sz;
    // 注ぐ音・掃く音（同じ粒々ノイズを別の帯域で）
    const pb = ac.createBiquadFilter(); pb.type = 'bandpass'; pb.frequency.value = 3600; pb.Q.value = 0.8;
    const pg = ac.createGain(); pg.gain.value = 0;
    src.connect(pb); pb.connect(pg); pg.connect(bus); A.pourG = pg;
    // 白色ノイズ（短い効果音用）
    const nl = Math.floor(ac.sampleRate * 1.2), wb = ac.createBuffer(1, nl, ac.sampleRate), wd = wb.getChannelData(0);
    for (let i = 0; i < nl; i++) wd[i] = rnd() * 2 - 1;
    A.noise = wb;
    const ws = ac.createBufferSource(); ws.buffer = wb; ws.loop = true;
    const sb = ac.createBiquadFilter(); sb.type = 'bandpass'; sb.frequency.value = 1700; sb.Q.value = 0.6;
    const sg = ac.createGain(); sg.gain.value = 0;
    ws.connect(sb); sb.connect(sg); sg.connect(bus); ws.start(); A.sweepG = sg;
    // 叩いた瞬間のカチッという音
    const cl = Math.floor(ac.sampleRate * 0.03), cb = ac.createBuffer(1, cl, ac.sampleRate), cd = cb.getChannelData(0);
    for (let i = 0; i < cl; i++) cd[i] = (rnd() * 2 - 1) * Math.pow(1 - i / cl, 3);
    A.click = cb;
    A.ok = true;
  }

  function makeVoice(f) {
    const ac = A.ctx;
    const g = ac.createGain(); g.gain.value = 0; g.connect(A.singLP);
    const oscs = [[1, 0.62], [1.0024, 0.15], [2.001, 0.08], [3.003, 0.025]].map(([r, a]) => {
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f * r;
      const og = ac.createGain(); og.gain.value = a;
      o.connect(og); og.connect(g); o.start();
      return { o, r };
    });
    return { g, oscs };
  }

  function makeIR(ac, sec) {
    const rate = ac.sampleRate, len = Math.floor(rate * sec);
    const buf = ac.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        lp = lp * 0.55 + (rnd() * 2 - 1) * 0.45;
        const att = i < rate * 0.012 ? i / (rate * 0.012) : 1;
        d[i] = lp * Math.pow(1 - t, 2.4) * att * 0.6;
      }
    }
    return buf;
  }

  function cleanup(nodes) { return () => { for (const n of nodes) { try { n.disconnect(); } catch (e) { /* noop */ } } }; }

  // 短い音のための部品
  function osc(f, t0, dur, vol, type, f1) {
    const ac = A.ctx, o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.006);
    g.gain.setTargetAtTime(0, t0 + 0.006, dur / 3.5);
    o.connect(g); g.connect(A.bus); o.start(t0); o.stop(t0 + dur * 1.4 + 0.05);
    o.onended = cleanup([o, g]);
  }
  function nz(t0, dur, vol, fc, q, type) {
    const ac = A.ctx, s = ac.createBufferSource(); s.buffer = A.noise;
    const f = ac.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = fc; f.Q.value = q || 0.7;
    const g = ac.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.01); g.gain.setTargetAtTime(0, t0 + 0.01, dur / 3);
    s.connect(f); f.connect(g); g.connect(A.bus); s.start(t0, rnd() * 0.4); s.stop(t0 + Math.min(0.75, dur * 1.5 + 0.05));
    s.onended = cleanup([s, f, g]);
  }
  function bell(f, t0, vol) {
    const ac = A.ctx, out = ac.createGain(); out.gain.value = 0.22 * vol; out.connect(A.bus);
    const R = [1, 2.756, 5.404], AM = [1, 0.28, 0.1], D = [1.6, 0.45, 0.2];
    const nodes = [out];
    let first = null;
    for (let k = 0; k < 3; k++) {
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f * R[k];
      const g = ac.createGain();
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(AM[k], t0 + 0.004);
      g.gain.setTargetAtTime(0, t0 + 0.004, D[k] / 3);
      o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + D[k] * 1.6 + 0.05);
      nodes.push(o, g); if (!k) first = o;
    }
    first.onended = cleanup(nodes);
  }
  function now() { return A.ok ? A.ctx.currentTime : 0; }

  // 金属板を叩いた音（非整数倍の部分音）
  function strikeSound(f0, vel, pan, bright) {
    if (!A.ok) return;
    const ac = A.ctx, t = ac.currentTime;
    if (t - A.lastStrike < 0.07) return;
    A.lastStrike = t;
    const out = ac.createGain(); out.gain.value = 0.3 * vel;
    let dest = out;
    if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = clamp(pan, -0.8, 0.8); out.connect(p); p.connect(A.bus); dest = p; }
    else out.connect(A.bus);
    A.strikeOut = out;
    const R = [1, 1.594, 2.136, 2.653, 3.156, 4.217], AM = [1, 0.62, 0.46, 0.33, 0.22, 0.12], D = [2.2, 1.5, 1.1, 0.8, 0.55, 0.35];
    const nodes = [out, dest];
    let lastOsc = null;
    for (let k = 0; k < R.length; k++) {
      const o = ac.createOscillator(); o.type = 'sine';
      o.frequency.value = f0 * R[k] * (1 + (rnd() - 0.5) * 0.006);
      const g = ac.createGain();
      const am = AM[k] * (k >= 3 ? 1 + bright : 1);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(am, t + 0.003);
      g.gain.setTargetAtTime(0, t + 0.003, D[k] / 3.2);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + D[k] * 1.5 + 0.05);
      nodes.push(o, g); lastOsc = o;
    }
    const cs = ac.createBufferSource(); cs.buffer = A.click;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600 + rnd() * 1200 + bright * 1500; bp.Q.value = 1.1;
    const cg = ac.createGain(); cg.gain.value = 0.35 * vel;
    cs.connect(bp); bp.connect(cg); cg.connect(out); cs.start(t);
    nodes.push(cs, bp, cg);
    lastOsc.onended = cleanup(nodes);
  }

  function barSound(f, vel, force) {
    if (!A.ok) return;
    const t = A.ctx.currentTime;
    if (!force && t - A.lastBar < 0.05) return;
    A.lastBar = t;
    bell(f, t, vel);
  }

  // いろいろな効果音（どれも小さめ・やわらかく）
  const SFX = {
    splash() { if (!A.ok) return; const t = now(); nz(t, 0.9, 0.28, 2600, 0.5); osc(300, t + 0.02, 0.55, 0.15, 'sine', 125); osc(230, t + 0.3, 0.45, 0.07, 'sine', 115); },
    pop() { if (!A.ok) return; const t = now(); osc(480, t, 0.1, 0.16, 'sine', 880); osc(260, t + 0.04, 0.25, 0.08); },
    roll() { if (!A.ok) return; const t = now(); for (let k = 0; k < 7; k++) osc(2200 + rnd() * 700, t + 0.05 + k * 0.07 * (1 + k * 0.18), 0.04, 0.05, 'triangle'); },
    nutBack() { if (!A.ok) return; const t = now(); osc(650, t, 0.14, 0.08, 'triangle', 1100); nz(t + 0.42, 0.05, 0.12, 3200, 2); osc(900, t + 0.42, 0.12, 0.06, 'triangle'); },
    squeak(k) { if (!A.ok) return; const t = now(); osc(780 + k * 130, t, 0.14, 0.06, 'triangle', 1150 + k * 160); },
    tight() { if (!A.ok) return; const t = now(); nz(t, 0.04, 0.2, 3500, 2); bell(1046.5, t + 0.05, 0.5); bell(1568, t + 0.17, 0.45); },
    tink() { if (!A.ok) return; const t = now(); osc(1800, t, 0.08, 0.05, 'triangle'); },
    boing() { if (!A.ok) return; const t = now(); osc(260, t, 0.5, 0.17, 'sine', 170); osc(340, t + 0.12, 0.35, 0.08, 'sine', 200); osc(200, t + 0.26, 0.4, 0.06, 'sine', 160); },
    knock() { if (!A.ok) return; const t = now(); osc(175, t, 0.13, 0.26, 'sine', 120); nz(t, 0.04, 0.18, 900, 1.2); },
    shaker() { if (!A.ok) return; const t = now(); for (let k = 0; k < 3; k++) nz(t + k * 0.08, 0.05, 0.11, 5200, 0.8); },
    empty() { if (!A.ok) return; const t = now(); osc(1300, t, 0.06, 0.05, 'triangle'); osc(1650, t + 0.09, 0.06, 0.04, 'triangle'); },
    tick() { if (!A.ok) return; const t = now(); if (t - A.lastTick < 0.09) return; A.lastTick = t; osc(1700 + rnd() * 900, t, 0.06, 0.025); },
    great(f) { if (!A.ok) return; const t = now(); [1, 1.26, 1.5, 2, 2.52].forEach((r, k) => bell(f * r, t + k * 0.09, 0.5)); },
    good(f) { if (!A.ok) return; const t = now(); bell(f, t, 0.45); bell(f * 1.5, t + 0.12, 0.35); },
    meh(f) { if (!A.ok) return; const t = now(); osc(f, t, 0.4, 0.06, 'sine', f * 0.95); osc(f * 0.84, t + 0.28, 0.5, 0.05, 'sine', f * 0.8); },
    buried() { if (!A.ok) return; const t = now(); nz(t, 0.5, 0.14, 420, 0.6, 'lowpass'); osc(130, t, 0.45, 0.09); },
    freeze() { if (!A.ok) return; const t = now(); osc(620, t, 0.09, 0.05, 'sine', 520); nz(t, 0.05, 0.06, 700, 0.8, 'lowpass'); },
    shine() { if (!A.ok) return; const t = now(); [1568, 1760, 2093, 2349, 2637, 3136].forEach((f, k) => bell(f, t + k * 0.06, 0.28)); },
    slide() { if (!A.ok) return; const t = now(); osc(1000, t, 0.75, 0.07, 'sine', 300); nz(t, 0.8, 0.1, 2400, 0.5); },
    stairs(f) { if (!A.ok) return; const t = now() + 0.25; [1, 1.25, 1.5, 2].forEach((r, k) => bell(f * r, t + k * 0.08, 0.4)); },
    star() { if (!A.ok) return; const t = now(); bell(2093, t, 0.3); bell(2637, t + 0.1, 0.25); },
    medal() { if (!A.ok) return; const t = now(); bell(1318.5, t, 0.22); bell(1975.5, t + 0.07, 0.18); },
    warp() { if (!A.ok) return; const t = now(); osc(S.fc.f * 2, t, 0.35, 0.04, 'triangle', S.fc.f * 1.8); },
    rattle() { if (!A.ok) return; const t = now(); for (let k = 0; k < 4; k++) osc(1400 + rnd() * 600, t + 0.02 + k * 0.035, 0.03, 0.045, 'triangle'); },
    finale() { if (!A.ok) return; const t = now(); [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => { bell(f, t + k * 0.05, 0.5); bell(f * 2, t + 0.6 + k * 0.12, 0.3); }); },
    sigh() { if (!A.ok) return; const t = now(); osc(520, t, 0.3, 0.04, 'sine', 470); },
  };

  function voiceGlide(k, f, tc) {
    if (!A.ok) return;
    const t = A.ctx.currentTime;
    for (const s of A.voices[k].oscs) s.o.frequency.setTargetAtTime(f * s.r, t, tc || 0.09);
  }
  function singGlide(fd) {
    voiceGlide(0, fd.f * A.pf);
    if (fd.f2) voiceGlide(1, fd.f2 * A.pf);
  }

  function updateAudio() {
    if (!A.ok) return;
    const t = A.ctx.currentTime;
    if (S.T - A.lastUpd < 0.045) return;
    A.lastUpd = S.T;
    const hum = S.turned ? 0 : 0.16 * Math.min(1, S.charge / 7) * Math.min(1, S.Etap / 0.5);
    const mk = S.massK;
    const lvl = Math.max(0.2 * S.Esing * (0.45 + 0.55 * mk), hum);
    const l2 = S.fc.kind === 'mix' ? lvl * 0.8 : 0;
    if (Math.abs(lvl - A.lv[0]) > 0.002) { A.voices[0].g.gain.setTargetAtTime(lvl, t, 0.06); A.lv[0] = lvl; }
    if (Math.abs(l2 - A.lv[1]) > 0.002) { A.voices[1].g.gain.setTargetAtTime(l2, t, 0.08); A.lv[1] = l2; }
    // こもった音（砂が多すぎる・手で押さえた）
    const lpf = 2600 * (0.2 + 0.8 * mk) * (S.damp ? 0.3 : 1);
    if (Math.abs(lpf - A.lpf) > 20) { A.singLP.frequency.setTargetAtTime(lpf, t, 0.08); A.lpf = lpf; }
    // 音程: 端を押さえると下がってゆらぐ。ボルトがゆるむと少し外れる
    const wa = Math.min(1.3, Math.abs(S.warpA));
    const pf = 1 - 0.035 * wa + (wa > 0.02 ? 0.008 * Math.sin(S.T * 28) : 0) - 0.014 * Math.min(1, S.tiltA);
    if (Math.abs(pf - A.pf) > 0.0008) {
      A.pf = pf;
      voiceGlide(0, S.fc.f * pf, 0.05);
      if (S.fc.f2) voiceGlide(1, S.fc.f2 * pf, 0.05);
    }
    const airFrac = S.air / IDEAL;
    const sz = Math.min(0.22, airFrac * 0.75) * (0.6 + 0.4 * Math.min(1, S.Esing + S.Etap));
    if (Math.abs(sz - A.sizLvl) > 0.002) { A.sizzle.gain.setTargetAtTime(sz, t, 0.05); A.sizLvl = sz; }
    const pl = S.pouring ? 0.2 : 0;
    if (Math.abs(pl - A.pourLvl) > 0.002) { A.pourG.gain.setTargetAtTime(pl, t, 0.06); A.pourLvl = pl; }
    const sw = Math.min(0.12, S.sweepV * 0.05);
    if (Math.abs(sw - A.swLvl) > 0.002) { A.sweepG.gain.setTargetAtTime(sw, t, 0.05); A.swLvl = sw; }
  }

  // ---------- 結果（見つけたものはメダル棚へ） ----------
  function found(id, fromX, fromY) {
    const r = RES[id];
    if (!r) return;
    const isNew = !SAVE.found[id];
    SAVE.found[id] = (SAVE.found[id] | 0) + 1;
    save();
    S.lastResult = id; S.lastResultT = S.T;
    const sl = slots[r.k];
    if (isNew) {
      const fx = fromX != null ? fromX : P.x + P.s / 2, fy = fromY != null ? fromY : P.y + P.s * 0.42;
      flyers.push({ kind: 'medal', id, x0: fx, y0: fy, x1: sl.x, y1: sl.y, t0: S.T, dur: 1.1, slot: r.k });
      SFX.medal();
    } else {
      slotGlow[r.k] = 1;
    }
    uiDirty = true;
  }

  // ---------- 操作 ----------
  function plateToCss(nx, ny) { return { x: P.x + nx * P.s, y: P.y + ny * P.s }; }

  function startSing(dur) {
    const T = S.T;
    if (S.Esing < 0.22 && S.dirty) { S.settleT = T; S.evalPending = true; }
    if (S.drawLen > 1.1) { found('draw'); S.drawLen = 0; }
    S.singTarget = 1; S.singUntil = Math.max(S.singUntil, T + (dur || 7));
  }

  function plateStrike(x, y, edge) {
    x = clamp(x, 0.02, 0.98); y = clamp(y, 0.02, 0.98);
    const T = S.T;
    if (S.firstTap < 0) S.firstTap = T;
    const gapT = T - S.lastTap;
    // 連打しすぎても転機が早く来すぎないように
    S.charge += clamp(gapT / 0.5, 0.25, 1);
    S.lastTap = T; S.lastTouch = T;
    S.Etap = Math.min(0.42, S.Etap + 0.24);
    S.drive = Math.min(1.1, S.drive + 0.32);
    // 埋もれるほど砂が多いと、叩くたびに砂山がくずれて線がぼやける
    if (S.mass > 1.45 && S.turned) blurSand(0.02);
    // 音の大きさ: 間隔が短いほど大きくなる（たまると砂が跳ね散る）
    S.loud += gapT < 0.2 ? 0.45 : gapT < 0.35 ? 0.32 : gapT < 0.6 ? 0.2 : 0.1;
    if (!S.turned) S.loud = Math.min(S.loud, 0.85);
    // ゆっくり一定のリズム → 線がくっきり
    tapHist.push(T); if (tapHist.length > 5) tapHist.shift();
    if (tapHist.length >= 4) {
      let mn = 9, mx = 0, ok = true;
      for (let k = tapHist.length - 3; k < tapHist.length; k++) {
        const g = tapHist[k] - tapHist[k - 1];
        if (g < 0.3 || g > 1.2) ok = false;
        mn = Math.min(mn, g); mx = Math.max(mx, g);
      }
      if (ok && mx / mn < 1.4) S.crisp = 1;
    }
    waves.push({ x, y, r0: 0, r1: 0, a: 1, r0s: 0, r1s: 0, line: false });
    if (waves.length > 6) waves.shift();
    ripples.push({ x: P.x + x * P.s, y: P.y + y * P.s, t: T });
    if (ripples.length > 8) ripples.shift();
    const ed = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)) * 2;
    strikeSound(S.fc.f * 0.5, 0.65 + 0.2 * ed + 0.25 * Math.min(1, S.loud), (x - 0.5) * 1.4, edge ? 0.8 : 0);
    if (S.boltLv > 0) SFX.rattle();
    if (S.turned) startSing();
    uiDirty = true;
  }

  function selectField(fd) {
    const T = S.T;
    if (fd !== S.fc) {
      S.fp = S.fc; S.fc = fd; S.mix = 0;
      S.Esing *= 0.45;
      S.chaos = 1;   // 共鳴が移り変わる間、砂は激しく跳ねて板じゅうに広がる
      singGlide(fd);
      S.settleT = T; S.evalPending = true; S.dirty = true;
    } else if (S.Esing < 0.22 && S.dirty) { S.settleT = T; S.evalPending = true; }
    if (S.drawLen > 1.1) { found('draw'); S.drawLen = 0; }
    S.singTarget = 1; S.singUntil = Math.max(S.singUntil, T + 7);
  }

  function barDown(i, pid) {
    const T = S.T;
    S.lastTouch = T;
    barGlow[i] = 1; barWob[i] = 1;
    if (S.finaleT >= 0) { barSound(MODES[i].f * 2, 0.6); return; } // おしまいの演奏中は音だけ
    S.barTapped = true;
    // 2本同時 → 模様が混ざる
    let other = -1;
    for (const [id, q] of pointers) if (id !== pid && q.mode === 'bar' && q.bar !== i) { other = q.bar; break; }
    if (other < 0 && S.lastBarI >= 0 && S.lastBarI !== i && T - S.lastBarT < 0.16) other = S.lastBarI;
    barSound(MODES[i].f * 2, 1, other >= 0);
    if (T - S.lastBarT < 0.25) S.loud += 0.3;
    S.drive = Math.min(1.1, S.drive + 0.45);
    if (other >= 0) {
      selectField(mixField(i, other));
      S.cur = i; S.cur2 = other; barGlow[other] = 1;
    } else {
      selectField(MODES[i]);
      S.cur = i; S.cur2 = -1;
    }
    S.lastBarI = i; S.lastBarT = T; S.lastBarTap = T;
    barSeq(i);
    holdBars.set(pid, { i, t0: T });
    uiDirty = true;
  }
  function barSlide(i, pid) {
    const T = S.T;
    S.lastTouch = T;
    barGlow[i] = 1; barWob[i] = 1;
    barSound(MODES[i].f * 2, 1);
    if (S.finaleT >= 0) return;
    selectField(MODES[i]); S.cur = i; S.cur2 = -1;
    S.lastBarI = i; S.lastBarT = T; S.lastBarTap = T;
    barSeq(i);
    holdBars.set(pid, { i, t0: T });
    uiDirty = true;
  }
  function barSeq(i) {
    const T = S.T, h = barHist;
    h.push({ i, t: T }); if (h.length > 8) h.shift();
    const n = h.length;
    if (n < 3) return;
    const a = h[n - 3], b = h[n - 2], c = h[n - 1];
    const fast = c.t - b.t < 0.9 && b.t - a.t < 0.9;
    if (fast && b.i === a.i + 1 && c.i === b.i + 1 && T - S.seqT > 2) { S.seqT = T; stairs(); }
    else if (fast && b.i === a.i - 1 && c.i === b.i - 1 && T - S.seqT > 2) { S.seqT = T; slideDown(); }
    if (a.i === b.i && b.i === c.i) {
      const g1 = b.t - a.t, g2 = c.t - b.t;
      if (g1 > 0.28 && g2 > 0.28 && g1 < 1.3 && g2 < 1.3 && Math.max(g1, g2) / Math.min(g1, g2) < 1.45) S.crisp = 1;
    }
  }

  // 音階を上ると光の粒が立ちのぼり、模様がくっきり
  function stairs() {
    S.crisp = 1;
    for (let k = 0; k < 36; k++) {
      rises.push({ x: P.x + P.s * (0.1 + 0.8 * rnd()), y: P.y + P.s * (0.75 + 0.3 * rnd()), vx: (rnd() - 0.5) * 20, vy: -(90 + rnd() * 160), t: S.T + rnd() * 0.8, life: 1.2 + rnd() * 0.8, hue: BAR_HUE[(rnd() * NB) | 0] });
    }
    SFX.stairs(S.fc.f * 2);
    found('stairs');
  }
  // 音階を下ると、上から下へ波が走って砂がさーっと跳ねる
  function slideDown() {
    waves.push({ line: true, x: 0, y: 0, r0: -0.05, r1: -0.05, a: 1, r0s: 0, r1s: 0 });
    SFX.slide();
    found('slide');
  }

  // ボルト: 締まっている時は「ぼよん」（輪の模様）、ゆるんだ時は叩くたびに回って締まる
  function boltTap() {
    const T = S.T;
    S.lastTouch = T;
    if (S.boltLv === 2) { SFX.tink(); S.nutWob = 0.6; return; }
    if (S.boltLv === 1) {
      S.boltTurns++; S.boltRotTo += TAU / 6; S.nutWob = 0.5;
      SFX.squeak(S.boltTurns);
      if (S.boltTurns >= 3) {
        S.boltLv = 0; S.splats = 0; S.boltTurns = 0; S.dirty = true;
        SFX.tight();
        for (let k = 0; k < 14; k++) { const a = k / 14 * TAU; sparkles.push({ x: 0.5 + Math.cos(a) * RB * 2.2, y: 0.5 + Math.sin(a) * RB * 2.2, t: T + k * 0.02, life: 0.7, s: 1.2 }); }
      }
      uiDirty = true;
      return;
    }
    if (!S.turned) { plateStrike(0.5 + RB * 2, 0.5 + RB * 2, false); return; }
    S.nutWob = 1;
    SFX.boing();
    S.loud += 0.15;
    waves.push({ x: 0.5, y: 0.5, r0: 0, r1: 0, a: 1.2, r0s: 0, r1s: 0, line: false });
    S.cur = -1; S.cur2 = -1;
    selectField(RING);
    uiDirty = true;
  }

  function loosenBolt(lv) {
    if (lv === 1) {
      S.boltLv = 1; S.boltTurns = 0;
      const a = (Math.floor(rnd() * 4) + 0.5) * TAU / 4;
      S.tiltX = Math.cos(a); S.tiltY = Math.sin(a);
      SFX.pop();
      found('tilt');
    } else if (lv === 2) {
      // ナットが外れて台に転がる
      S.boltLv = 2; S.boltTurns = 0;
      const side = S.tiltY >= 0 ? 1 : -1;
      NUT.px = clamp(0.5 + S.tiltX * 0.3 + (rnd() - 0.5) * 0.1, 0.15, 0.85);
      NUT.py = side > 0 ? 1 + Math.max(0.035, MY * 0.55) : -Math.max(0.035, MY * 0.55);
      NUT.state = 'fly'; NUT.t0 = S.T; NUT.dur = 0.75;
      NUT.fx = P.x + P.s / 2; NUT.fy = P.y + P.s / 2;
      NUT.tx = P.x + NUT.px * P.s; NUT.ty = P.y + NUT.py * P.s;
      SFX.pop(); setTimeout(() => SFX.roll(), 600);
    }
    uiDirty = true;
  }
  function nutAt(x, y) {
    if (NUT.state !== 'table') return false;
    return Math.hypot(x - NUT.x, y - NUT.y) < Math.max(34, P.s * RB * 2.2);
  }
  function nutReturn() {
    NUT.state = 'back'; NUT.t0 = S.T; NUT.dur = 0.55;
    NUT.fx = NUT.x; NUT.fy = NUT.y; NUT.tx = P.x + P.s / 2; NUT.ty = P.y + P.s / 2;
    SFX.nutBack();
    S.lastTouch = S.T;
  }

  // 大きすぎる音 → 砂が跳ね散る（失敗）。くり返すとボルトがゆるみ、さらにナットが外れる
  function splatter() {
    const T = S.T;
    S.splashT = T; S.splats++;
    S.spillUntil = T + 1.8;
    S.loud = 0.25; S.Esing = 0; S.singTarget = 0; S.singUntil = T; S.chaos = 0; S.Etap = 0; S.drive = 0;
    S.evalPending = false; S.crisp = 0;
    waves.length = 0;
    for (let i = 0; i < N; i++) {
      if (gst[i] !== 0 || gz[i] > 0) continue;
      const fl = gtype[i] === 1;
      if (rnd() > (fl ? 0.97 : 0.9)) continue;
      const dx = gx[i] - 0.5, dy = gy[i] - 0.5, r = Math.hypot(dx, dy) + 1e-4;
      const ang = rnd() * TAU, sp = (0.12 + 0.42 * rnd()) * (fl ? 1.3 : 1);
      gvx[i] = Math.cos(ang) * sp + dx / r * 0.12;
      gvy[i] = Math.sin(ang) * sp + dy / r * 0.12;
      gvz[i] = HOPV * (2.0 + 2.0 * rnd()) * (fl ? 0.7 : 1);
      lift(i);
    }
    SFX.splash();
    S.glowBlue = 1; S.dirty = true;
    found('splash');
    if (S.splats >= 2 && S.boltLv === 0) loosenBolt(1);
    else if (S.splats >= 3 && S.boltLv === 1) loosenBolt(2);
    sandDirty = true; uiDirty = true;
  }

  // 手で押さえて止める
  function startDamp(p) {
    p.mode = 'damp';
    const T = S.T;
    if (!S.damp && S.turned && S.Esing > 0.3 && (T - S.settleT < 2.4 || S.chaos > 0.05 || S.mix < 1) && S.evalPending) {
      found('freeze', p.x, p.y);
      SFX.freeze();
      S.evalPending = false;
    }
    S.damp = true;
    S.singTarget = 0; S.singUntil = T; S.Etap = 0; S.loud *= 0.3;
    if (A.ok && A.strikeOut) { try { A.strikeOut.gain.setTargetAtTime(0, A.ctx.currentTime, 0.05); } catch (e) { /* noop */ } }
    uiDirty = true;
  }
  function endDamp() {
    for (const q of pointers.values()) if (q.mode === 'damp') return;
    S.damp = false;
  }

  // 板の端を押さえる → 指のまわりで模様が歪む
  function startWarp(p) {
    p.mode = 'warp';
    S.warpHold = true; S.warpStart = S.T; S.warpRec = false; S.warpA0 = 0;
    setWarpCenter(p.x, p.y);
    SFX.warp();
  }
  function setWarpCenter(cx, cy) {
    const nx = clamp((cx - P.x) / P.s, 0, 1), ny = clamp((cy - P.y) / P.s, 0, 1);
    WP.x = nx + (0.5 - nx) * 0.1; WP.y = ny + (0.5 - ny) * 0.1;
  }
  function endWarp() {
    for (const q of pointers.values()) if (q.mode === 'warp') return;
    S.warpHold = false; S.warpRelT = S.T; S.warpA0 = S.warpA;
    S.settleT = S.T + 1.2; S.evalPending = true; S.dirty = true;
  }
  function updateWarp(dt) {
    const T = S.T;
    if (S.warpHold) {
      S.warpA += (1.25 - S.warpA) * (1 - Math.exp(-dt / 0.45));
      WP.pa = Math.min(0.95, WP.pa + dt * 1.6);
      S.singTarget = 1; S.singUntil = Math.max(S.singUntil, T + 2);
      if (!S.warpRec && T - S.warpStart > 1.4 && S.Esing > 0.3) {
        S.warpRec = true;
        const c = plateToCss(WP.x, WP.y);
        found('warp', c.x, c.y);
      }
    } else if (S.warpA0 !== 0) {
      const t = T - S.warpRelT;
      S.warpA = S.warpA0 * Math.exp(-t / 0.5) * Math.cos(t * 9);
      WP.pa *= Math.exp(-dt / 0.2);
      if (t > 2.6) { S.warpA = 0; S.warpA0 = 0; WP.pa = 0; }
    }
    WP.a = S.warpA;
    WP.on = Math.abs(S.warpA) > 0.01 || WP.pa > 0.01;
  }

  // 台を叩く → コン。板の砂がふるえる
  function tableKnock(x, y) {
    SFX.knock();
    S.tremble = Math.min(1.2, S.tremble + 0.7);
    ripples.push({ x, y, t: S.T, wood: true });
    if (ripples.length > 8) ripples.shift();
    S.lastTouch = S.T;
    uiDirty = true;
  }

  // ---------- 掃く・集める ----------
  function softOut(v, m) {
    if (v < 0) { v = Math.min(v, -0.006); return -m * 0.94 * (1 - Math.exp(v / (m * 0.5))); }
    if (v > 1) { v = Math.max(v, 1.006); return 1 + m * 0.94 * (1 - Math.exp(-(v - 1) / (m * 0.5))); }
    return v;
  }
  function toTable(i, x, y) {
    const c = gcell[i]; if (c >= 0) { if (occ[c] > 0) occ[c]--; gcell[i] = -1; }
    if (x >= 0 && x <= 1 && y >= 0 && y <= 1) { // 念のため（板の上なら一番近い縁の外へ）
      const d = [x, 1 - x, y, 1 - y], m = Math.min(d[0], d[1], d[2], d[3]);
      if (m === d[0]) x = -0.01; else if (m === d[1]) x = 1.01; else if (m === d[2]) y = -0.01; else y = 1.01;
    }
    gx[i] = softOut(x, MX); gy[i] = softOut(y, MY);
    gz[i] = 0; gvz[i] = 0; gvx[i] = gvy[i] = 0; gst[i] = 1;
  }
  let collectFx = 0;
  function sweepSeg(cx0, cy0, cx1, cy1) {
    const x0 = (cx0 - P.x) / P.s, y0 = (cy0 - P.y) / P.s, x1 = (cx1 - P.x) / P.s, y1 = (cy1 - P.y) / P.s;
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    if (len < 1e-4) return;
    const ux = dx / len, uy = dy / len, r = BR, r2 = r * r;
    const minx = Math.min(x0, x1) - r, maxx = Math.max(x0, x1) + r, miny = Math.min(y0, y1) - r, maxy = Math.max(y0, y1) + r;
    let moved = 0, plateLen = 0, collected = 0;
    for (let i = 0; i < N; i++) {
      const st = gst[i];
      if (st === 2 || gz[i] > 0) continue;
      const x = gx[i], y = gy[i];
      if (x < minx || x > maxx || y < miny || y > maxy) continue;
      const t = clamp((x - x0) * ux + (y - y0) * uy, 0, len);
      const ex = x - (x0 + ux * t), ey = y - (y0 + uy * t);
      if (ex * ex + ey * ey > r2) continue;
      if (st === 1) { // 台の砂は集めて瓶へ
        jarPush(i); collected++;
        continue;
      }
      // 板の砂ははけの前へ押し出す（山になって進む）
      const lat = clamp((x - x1) * -uy + (y - y1) * ux, -r, r);
      const fwd = r * (0.82 + 0.4 * rnd());
      let nx = x1 + ux * fwd - uy * lat * 1.05, ny = y1 + uy * fwd + ux * lat * 1.05;
      const c = gcell[i]; if (c >= 0) { if (occ[c] > 0) occ[c]--; gcell[i] = -1; }
      if (nx < 0 || nx > 1 || ny < 0 || ny > 1) {
        toTable(i, nx + ux * 0.012 * rnd(), ny + uy * 0.012 * rnd());
      } else {
        const bx = nx - 0.5, by = ny - 0.5, br2 = bx * bx + by * by;
        if (br2 < R_CLEAR * R_CLEAR) { const rr0 = Math.sqrt(br2) || 1e-4, nr = R_CLEAR * (1.02 + 0.2 * rnd()); nx = 0.5 + bx / rr0 * nr; ny = 0.5 + by / rr0 * nr; }
        gx[i] = nx; gy[i] = ny; place(i);
      }
      moved++;
    }
    if (x1 > 0 && x1 < 1 && y1 > 0 && y1 < 1) plateLen = len;
    if (moved > 30 && S.Esing < 0.2) S.drawLen += plateLen;
    S.sweepAcc += len;
    if (moved || collected) { sandDirty = true; }
    if (collected) {
      collectFx += collected;
      SFX.tick();
      const j = JARS[collected && gtype[jarStk[1][Math.max(0, jarTop[1] - 1)]] === 1 && jarTop[1] > 0 && rnd() < 0.3 ? 1 : 0];
      while (collectFx > 25 && flyers.length < 70) {
        collectFx -= 25;
        flyers.push({ kind: 'dust', x0: cx1 + (rnd() - 0.5) * 30, y0: cy1 + (rnd() - 0.5) * 30, x1: j.x, y1: j.y - j.h * 0.4, t0: S.T, dur: 0.5 + rnd() * 0.3 });
      }
    }
    if (moved > 30) S.dirty = true;
    if (moved > 0 && S.Esing > 0.3) { S.settleT = S.T; S.evalPending = true; }
  }

  // ---------- 瓶 ----------
  const POUR_ROT = -1.2;
  function grabJar(k, pid, x, y) {
    const j = JARS[k];
    j.held = pid; j.t0 = S.T; j.fx = x; j.fy = y; j.moved = false; j.acc = 0;
    S.lastTouch = S.T;
  }
  function releaseJar(k, tap) {
    const j = JARS[k];
    j.held = null; j.pour = false;
    if (tap) sprinkle(k);
  }
  function pourGrains(type, nx, ny, n, spread, h) {
    let made = 0;
    for (let k = 0; k < n; k++) {
      const i = jarPop(type);
      if (i < 0) break;
      gst[i] = 0; gcell[i] = -1;
      gx[i] = nx + gauss() * spread; gy[i] = ny + gauss() * spread;
      gz[i] = h * (0.5 + rnd()); gvz[i] = -0.04 * rnd();
      gvx[i] = (rnd() - 0.5) * 0.02; gvy[i] = (rnd() - 0.5) * 0.02;
      made++;
    }
    if (made) { sandDirty = true; S.dirty = true; }
    return made;
  }
  function sprinkle(k) {
    const j = JARS[k];
    j.wob = 1;
    if (jarTop[j.type] <= 0) { SFX.empty(); j.emptyT = S.T; return; }
    SFX.shaker();
    let cx = 0.5, cy = 0.5;
    for (let t = 0; t < 10; t++) { cx = 0.2 + 0.6 * rnd(); cy = 0.2 + 0.6 * rnd(); if (Math.hypot(cx - 0.5, cy - 0.5) > 0.12) break; }
    const n = j.type === 0 ? Math.round(IDEAL * 0.1) : Math.round(NF * 0.22);
    const made = pourGrains(j.type, cx, cy, n, 0.13, 0.05);
    const c = plateToCss(cx, cy);
    for (let q = 0; q < 14; q++) flyers.push({ kind: 'grain', type: j.type, x0: j.x, y0: j.y - j.h * 0.45, x1: c.x + gauss() * P.s * 0.08, y1: c.y + gauss() * P.s * 0.08, t0: S.T + q * 0.012, dur: 0.32 + rnd() * 0.12 });
    if (made && S.Esing > 0.3) { S.settleT = S.T; S.evalPending = true; }
  }
  function jarTick(dt) {
    const T = S.T;
    S.pouring = 0;
    for (const j of JARS) {
      let tx = j.hx, ty = j.hy, tr = 0;
      j.pour = false;
      if (j.held !== null) {
        const over = j.fx > P.x - P.s * MX && j.fx < P.x + P.s * (1 + MX) + j.w && j.fy > P.y - P.s * MY && j.fy < P.y + P.s * (1 + MY) + j.h * 0.6;
        const holdT = T - j.t0;
        tr = (over && (j.moved || holdT > 0.3)) ? POUR_ROT : -0.25;
        // 指で瓶の下のほうを持つ
        tx = j.fx; ty = j.fy - j.h * 0.18;
        if (j.moved || holdT > 0.25) {
          const tauP = 0.05;
          j.x += (tx - j.x) * (1 - Math.exp(-dt / tauP)); j.y += (ty - j.y) * (1 - Math.exp(-dt / tauP));
        }
        j.rot += (tr - j.rot) * (1 - Math.exp(-dt / 0.09));
        // 口の位置と、砂が落ちる所
        const th = j.rot;
        j.mx = j.x + Math.sin(th) * j.h / 2; j.my = j.y - Math.cos(th) * j.h / 2;
        j.lx = j.mx - 4; j.ly = j.my + Math.max(18, j.h * 0.22);
        if (Math.abs(j.rot - POUR_ROT) < 0.35 && over) {
          const nx = (j.lx - P.x) / P.s, ny = (j.ly - P.y) / P.s;
          if (nx > -MX && nx < 1 + MX && ny > -MY && ny < 1 + MY) {
            if (jarTop[j.type] > 0) {
              const rate = j.type === 0 ? IDEAL * 0.24 : NF * 0.4;
              j.acc += rate * dt;
              const n = Math.floor(j.acc); j.acc -= n;
              if (n > 0) {
                const made = pourGrains(j.type, nx, ny, n, 0.028, 0.02);
                if (made && S.Esing > 0.3) { S.settleT = T; S.evalPending = true; }
              }
              j.pour = true; S.pouring = 1;
            } else if (T - j.emptyT > 0.6) { SFX.empty(); j.emptyT = T; j.wob = 0.6; }
          }
        }
      } else {
        j.x += (tx - j.x) * (1 - Math.exp(-dt / 0.12)); j.y += (ty - j.y) * (1 - Math.exp(-dt / 0.12));
        j.rot += (tr - j.rot) * (1 - Math.exp(-dt / 0.12));
      }
      j.wob *= Math.exp(-dt / 0.35);
    }
  }

  // ---------- ポインタ ----------
  const pointers = new Map();
  function onDown(e) {
    e.preventDefault();
    audioUnlock();
    const x = e.clientX, y = e.clientY, T = S.T;
    const p = { mode: '', x0: x, y0: y, x, y, lx: x, ly: y, t0: T, struck: false, moved: false, bar: -1, jar: -1, edge: false };
    pointers.set(e.pointerId, p);
    S.lastTouch = T;
    const j = jarAt(x, y);
    if (j >= 0 && JARS[j].held === null) { p.mode = 'jar'; p.jar = j; grabJar(j, e.pointerId, x, y); return; }
    const b = barAt(x, y);
    if (b >= 0) { p.mode = 'bar'; p.bar = b; barDown(b, e.pointerId); return; }
    if (nutAt(x, y)) { p.mode = 'nut'; nutReturn(); return; }
    const nx = (x - P.x) / P.s, ny = (y - P.y) / P.s;
    if (Math.hypot(nx - 0.5, ny - 0.5) < RB * 1.9 && NUT.state !== 'fly' && NUT.state !== 'back') { p.mode = 'bolt'; boltTap(); return; }
    if (nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1) {
      p.mode = 'plate';
      p.edge = Math.min(nx, ny, 1 - nx, 1 - ny) < EDGE_W;
      return; // 叩く音はすぐ後で（なぞる＝掃くになったら叩かない）
    }
    p.mode = 'table';
    tableKnock(x, y);
  }
  function strikeP(p) {
    p.struck = true;
    plateStrike((p.x0 - P.x) / P.s, (p.y0 - P.y) / P.s, p.edge);
  }
  function pointerTick() {
    const T = S.T;
    for (const p of pointers.values()) {
      if (p.mode !== 'plate') continue;
      const held = T - p.t0;
      if (!p.struck && held >= 0.09) strikeP(p);
      if (p.struck && S.turned && S.finaleT < 0 && held >= (p.edge ? 0.24 : 0.4)) {
        if (p.edge) startWarp(p); else startDamp(p);
      }
    }
  }
  function onMove(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    const x = e.clientX, y = e.clientY;
    const dist = Math.hypot(x - p.x0, y - p.y0);
    switch (p.mode) {
      case 'jar': {
        const j = JARS[p.jar]; j.fx = x; j.fy = y;
        if (dist > 12) { p.moved = true; j.moved = true; }
        break;
      }
      case 'bar': {
        const b = barAt(x, y);
        if (b >= 0 && b !== p.bar) { holdBars.delete(e.pointerId); p.bar = b; barSlide(b, e.pointerId); }
        break;
      }
      case 'plate': case 'table':
        if (dist > 11) { p.mode = 'sweep'; p.moved = true; sweepSeg(p.x0, p.y0, x, y); }
        break;
      case 'sweep':
        sweepSeg(p.lx, p.ly, x, y);
        break;
      case 'warp':
        setWarpCenter(x, y);
        break;
      default: break;
    }
    p.lx = x; p.ly = y; p.x = x; p.y = y;
    S.lastTouch = S.T;
    uiDirty = true;
  }
  function onUp(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    switch (p.mode) {
      case 'plate': if (!p.struck) strikeP(p); break;
      case 'jar': releaseJar(p.jar, !p.moved && S.T - p.t0 < 0.35); break;
      case 'bar': holdBars.delete(e.pointerId); break;
      case 'damp': endDamp(); break;
      case 'warp': endWarp(); break;
      default: break;
    }
    uiDirty = true;
  }
  uiC.addEventListener('pointerdown', onDown, { passive: false });
  uiC.addEventListener('pointermove', onMove, { passive: false });
  uiC.addEventListener('pointerup', onUp);
  uiC.addEventListener('pointercancel', onUp);
  window.addEventListener('touchend', audioUnlock, { passive: true });
  window.addEventListener('click', audioUnlock);
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('visibilitychange', () => {
    if (!A.ctx) return;
    try { if (document.hidden) A.ctx.suspend(); else A.ctx.resume(); } catch (e) { /* noop */ }
  });

  // ---------- シミュレーション ----------
  function turn() {
    S.turned = true; S.turnT = S.T;
    S.singTarget = 1; S.singUntil = S.T + 10;
    S.riseTau = 1.5; // 最初の共鳴はゆっくり立ち上がる（砂が集まっていく様子が見える）
    S.revealT = S.T + 4;
    S.settleT = S.T + 1.5; S.evalPending = true;
    S.drive = Math.max(S.drive, 0.8);
    if (S.drawLen > 1.1) { found('draw'); S.drawLen = 0; }
    singGlide(S.fc);
  }

  function step(dt) {
    S.T += dt;
    const T = S.T;
    pointerTick();

    // 転機: 何度か叩くと板が共鳴して歌い出す（最初の操作がなくても 40 秒で必ず起きる）
    if (!S.turned) {
      const tapped = S.firstTap >= 0;
      if ((tapped && S.charge >= 7 && T - S.firstTap >= 7) || (tapped && T - S.firstTap >= 30) || T >= 40) turn();
    }

    // 音の大きさ（たまりすぎると跳ね散る）
    S.loud *= Math.exp(-dt / 1.3);
    for (const h of holdBars.values()) {
      const held = T - h.t0;
      if (held > 0.6 && S.finaleT < 0) {
        // 音板の長押し: 鳴りつづけて線がくっきり。でも長すぎると大きくなりすぎる
        S.singTarget = 1; S.singUntil = Math.max(S.singUntil, T + 2.5);
        barGlow[h.i] = Math.max(barGlow[h.i], 0.75);
        S.crisp = Math.max(S.crisp, 0.7);
        S.drive = Math.max(S.drive, 1);
        if (held > 3) S.loud = Math.max(S.loud, (held - 3) * 0.42);
      }
    }
    if (S.turned && S.loud >= 1.55 && T - S.splashT > 2.5 && S.finaleT < 0) splatter();
    if (T - S.settleT < 0.05) S.loudPeak = S.loud; else if (S.loud > S.loudPeak) S.loudPeak = S.loud;
    // 共鳴の強さ: 1回だけなら弱く（線が太くぼやける）、何回か叩くと強く、大きすぎると暴れる
    S.drive *= Math.exp(-dt / 3.2);
    S.singLvl = 0.5 + 0.45 * Math.min(1, S.drive) + 0.6 * smooth(0.45, 1.5, S.loud);

    if (S.turned && T > S.singUntil) S.singTarget = 0;
    const tgt = S.damp ? 0 : S.singTarget * S.singLvl;
    const tau = S.damp ? 0.12 : tgt > S.Esing ? S.riseTau : 1.3;
    if (S.turned && T - S.turnT > 4) S.riseTau = 0.55;
    S.chaos *= Math.exp(-dt / 0.45);
    if (S.chaos < 0.01) S.chaos = 0;
    S.Esing += (tgt - S.Esing) * (1 - Math.exp(-dt / tau));
    if (S.Esing < 0.002 && tgt === 0) S.Esing = 0;
    S.Etap *= Math.exp(-dt / 0.42);
    if (S.Etap < 0.003) S.Etap = 0;
    if (S.damp) S.Etap = 0;
    if (S.mix < 1) { S.mix = Math.min(1, S.mix + dt / 0.9); }
    S.crisp *= Math.exp(-dt / 8);
    S.tremble *= Math.exp(-dt / 0.25); if (S.tremble < 0.02) S.tremble = 0;
    updateWarp(dt);

    // ボルトとナット
    S.boltRot += (S.boltRotTo - S.boltRot) * (1 - Math.exp(-dt / 0.08));
    const liftTo = S.boltLv === 0 ? 0 : S.boltLv === 1 ? 1 - S.boltTurns / 3 * 0.75 : 1;
    S.boltLift += (liftTo - S.boltLift) * (1 - Math.exp(-dt / 0.12));
    const tiltTo = S.boltLv === 0 ? 0 : S.boltLv === 1 ? 1 : 2.2;
    S.tiltA += (tiltTo - S.tiltA) * (1 - Math.exp(-dt / 0.4));
    if (S.tiltA < 0.002) S.tiltA = 0;
    if (S.tiltA > 0.3 && S.Esing > 0.2) S.dirty = true;
    S.nutWob *= Math.exp(-dt / 0.4);
    if (NUT.state === 'fly' && T - NUT.t0 >= NUT.dur) { NUT.state = 'table'; NUT.x = NUT.tx; NUT.y = NUT.ty; }
    if (NUT.state === 'back' && T - NUT.t0 >= NUT.dur) { NUT.state = 'on'; S.boltLv = 1; S.boltTurns = 0; S.nutWob = 1; }

    for (let k = waves.length - 1; k >= 0; k--) {
      const w = waves[k];
      w.r0 = w.r1; w.r1 += (w.line ? 1.35 : 1.25) * dt;
      w.r0s = w.r0 * w.r0; w.r1s = w.r1 * w.r1;
      if (w.r0 > (w.line ? 1.05 : 1.45)) waves.splice(k, 1);
    }

    jarTick(dt);
    simulateSand(dt);
    S.sweepV += (S.sweepAcc / Math.max(dt, 1e-3) - S.sweepV) * 0.3; S.sweepAcc = 0;
    if ((++censusN) % 6 === 0) census();
    evaluateTick();
    finaleTick();
    updateFx(dt);
    updateAudio();
  }
  let censusN = 0;

  function lift(i) {
    const c = gcell[i];
    if (c >= 0) { if (occ[c] > 0) occ[c]--; gcell[i] = -1; }
    gz[i] = 1e-6;
  }

  function land(i) {
    gz[i] = 0; gvz[i] = 0;
    let x = gx[i], y = gy[i];
    if (x < 0 || x > 1 || y < 0 || y > 1) {
      // 板の外へ: ふだんは縁で跳ね返ることが多いが、大きすぎる音・傾き・ふわふわの粉は落ちやすい
      let pf = gtype[i] ? 0.3 : 0.05;
      if (S.T < S.spillUntil || S.loud > 1) pf = 1;
      if (S.tiltA > 0.05) { const dn = (x - 0.5) * S.tiltX + (y - 0.5) * S.tiltY; if (dn > 0) pf = Math.max(pf, 0.8); }
      if (rnd() < pf) { toTable(i, x, y); return; }
      if (x < 0) x = -x; else if (x > 1) x = 2 - x;
      if (y < 0) y = -y; else if (y > 1) y = 2 - y;
      x = clamp(x, 0.002, 0.998); y = clamp(y, 0.002, 0.998);
    }
    // 線の近くに落ちた粒は勢いで線の中心へ転がり込む（線が二重にならない）
    if (gtype[i] === 0 && FLD.E > THR && FLD.Fc && S.T > S.spillUntil) {
      sampField(x, y);
      const g2 = SX * SX + SY * SY;
      if (g2 > 1) {
        const n = SF / g2;
        const dist = Math.abs(SF) / Math.sqrt(g2);
        if (dist < 0.025) {
          const k = (S.turned ? Math.min(0.97, 0.55 + 0.4 * rnd() + 0.22 * S.crisp) : 0.15 * rnd()) * (1 - S.chaos);
          x -= n * SX * k; y -= n * SY * k;
          x = clamp(x, 0.002, 0.998); y = clamp(y, 0.002, 0.998);
        }
      }
    }
    const dx = x - 0.5, dy = y - 0.5, r2 = dx * dx + dy * dy;
    if (r2 < R_CLEAR * R_CLEAR) {
      const r = Math.sqrt(r2) || 1e-4, nr = R_CLEAR * (1.02 + 0.2 * rnd());
      x = 0.5 + dx / r * nr; y = 0.5 + dy / r * nr;
    }
    gx[i] = x; gy[i] = y;
    gst[i] = 0;
    place(i);
  }

  function simulateSand(dt) {
    const mk = S.massK;
    const E = (S.Esing + S.Etap) * mk;
    const nw = waves.length, trem = S.tremble;
    const thrF = THR * 0.55;
    const active = E > thrF || nw > 0 || S.chaos > 0 || trem > 0.02;
    const fc = S.fc, Fc = fc.F;
    const two = !!S.fp && S.mix < 0.999;
    const Fp = two ? S.fp.F : null, m = S.mix, m1 = 1 - m;
    FLD.Fc = Fc; FLD.Fp = Fp; FLD.two = two; FLD.m = m; FLD.m1 = m1; FLD.E = E;
    const kn = two ? fc.kn * m + S.fp.kn * m1 : fc.kn;
    const ch = S.chaos;
    // 転機の前（叩いているだけ）は、模様へ向かう流れはごく弱い。砂が多すぎると重くて流れない
    const dk = DRIFT * Math.min(E, 1.2) / kn * (S.turned ? 1 : 0.05) * (1 - 0.85 * ch) * mk;
    const diff = (S.turned ? DIFFV : DIFFV * 0.2) * (1 - 0.4 * S.crisp);
    // 模様が切り替わる間の激しい跳ね（重く積もった砂はあまり跳ねない）
    const chS = ch * 0.55 * Math.min(1, E + 0.3) * mk;
    const chV = ch * 0.32 * mk;
    const launchK = RATE * dt;
    const g = GZ * dt, gF = GZ * 0.42 * dt, dragF = Math.exp(-dt * 2.5);
    const tA = S.tiltA, tvx = S.tiltX * tA * 0.085, tvy = S.tiltY * tA * 0.085;
    const tax = S.tiltX * tA * 0.5 * dt, tay = S.tiltY * tA * 0.5 * dt;
    const warp = WP.on;
    const maxS = Math.max(E - THR, chS), maxF = Math.max(E - thrF, chS);
    const qS = maxS <= 0 ? 0 : Math.min(1, maxS * launchK * 4), qF = maxF <= 0 ? 0 : Math.min(1, maxF * launchK * 3);
    let air = 0, moved = false;

    for (let i = 0; i < N; i++) {
      const st = gst[i];
      if (st === 2) continue;
      if (gz[i] > 0 || gvz[i] > 0) {
        // 空中
        air++;
        if (gtype[i]) { gvz[i] -= gF; gvx[i] *= dragF; gvy[i] *= dragF; } else gvz[i] -= g;
        gvx[i] += tax; gvy[i] += tay;
        gz[i] += gvz[i] * dt;
        gx[i] += gvx[i] * dt;
        gy[i] += gvy[i] * dt;
        if (gz[i] <= 0) land(i);
        moved = true;
        continue;
      }
      if (st === 1 || !active) continue;
      const x = gx[i], y = gy[i];
      const fl = gtype[i];
      // 揺れが弱い時は、跳ねる判定を間引いて（確率は同じになるよう補正して）軽くする
      const q = fl ? qF : qS;
      let sampled = false, f = 0, fx = 0, fy = 0;
      if (q > 0 && (q >= 1 || rnd() < q)) {
        if (warp) sampField(x, y);
        else if (two) {
          samp(Fc, x, y);
          const f0 = SF, fx0 = SX, fy0 = SY;
          samp(Fp, x, y);
          SF = f0 * m + SF * m1; SX = fx0 * m + SX * m1; SY = fy0 * m + SY * m1;
        } else samp(Fc, x, y);
        f = SF; fx = SX; fy = SY; sampled = true;
        const af = f < 0 ? -f : f;
        const lk = launchK / (q < 1 ? q : 1);
        if (fl) {
          // ふわふわの粉: 軽いので小さな揺れでも舞い、いちばん大きく揺れる所（腹）へ集まる
          let s = af * E - thrF;
          if (chS > s) s = chS;
          if (s > 0 && rnd() < s * lk * 0.7) {
            const v = Math.min(1.5, s / (1 - thrF));
            gvz[i] = HOPV * 0.42 * (0.3 + 0.7 * Math.sqrt(v)) * (0.6 + 0.8 * rnd());
            const ang = rnd() * TAU, sp = (diff * 0.5 * v + chV) * (0.3 + rnd());
            gvx[i] = Math.cos(ang) * sp + dk * 1.4 * f * fx + tvx;
            gvy[i] = Math.sin(ang) * sp + dk * 1.4 * f * fy + tvy;
            lift(i);
            moved = true;
            continue;
          }
        } else {
          let s = af * E - THR;
          if (chS > s) s = chS;
          if (s > 0 && rnd() < s * lk) {
            const v = s / (1 - THR);
            const sv = Math.sqrt(v);
            gvz[i] = HOPV * (0.25 + 0.75 * sv) * (0.6 + 0.8 * rnd());
            const ang = rnd() * TAU, sp = (diff * v + chV) * (0.3 + rnd());
            gvx[i] = Math.cos(ang) * sp - dk * f * fx + tvx;
            gvy[i] = Math.sin(ang) * sp - dk * f * fy + tvy;
            lift(i);
            moved = true;
            continue;
          }
        }
      }
      // 叩いた振動の輪（音階を下った時は横一列の波）が通り過ぎた粒は小さく跳ねる
      let hopped = false;
      for (let k = 0; k < nw; k++) {
        const w = waves[k];
        let amp, d = 0, dx = 0, dy = 0;
        if (w.line) {
          if (y < w.r0 || y >= w.r1) continue;
          amp = 0.7;
        } else {
          dx = x - w.x; dy = y - w.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < w.r0s || d2 >= w.r1s) continue;
          d = Math.sqrt(d2);
          amp = w.a * (0.18 + 0.82 * Math.exp(-d / 0.13));
        }
        if (amp < 0.25 && rnd() > amp * 3) continue;
        if (!sampled) { sampField(x, y); f = SF; fx = SX; fy = SY; sampled = true; }
        gvz[i] = 0.3 * amp * (0.5 + 0.9 * rnd());
        const ang = rnd() * TAU, sp = 0.025 * amp * rnd();
        const sg = gtype[i] ? -1 : 1;
        gvx[i] = Math.cos(ang) * sp - sg * dk * f * fx * 0.6 + (d > 1e-4 ? dx / d : 0) * 0.012 * amp + tvx;
        gvy[i] = Math.sin(ang) * sp - sg * dk * f * fy * 0.6 + (d > 1e-4 ? dy / d : 0) * 0.012 * amp + tvy + (w.line ? 0.02 : 0);
        lift(i);
        moved = true; hopped = true;
        break;
      }
      // 台を叩いた時のふるえ
      if (!hopped && trem > 0.02 && rnd() < trem * dt * 5) {
        gvz[i] = 0.035 * trem * (0.4 + rnd());
        gvx[i] = (rnd() - 0.5) * 0.012 + tvx * 0.5; gvy[i] = (rnd() - 0.5) * 0.012 + tvy * 0.5;
        lift(i);
        moved = true;
      }
    }
    S.air = air;
    S.moving = moved;
    if (moved) sandDirty = true;
  }

  // 数の集計（砂の量・こぼれた量・片付いたか）
  // 砂が多すぎる時、叩くと砂山がくずれて広がる
  function blurSand(r) {
    for (let i = 0; i < N; i++) {
      if (gst[i] !== 0 || gz[i] > 0 || gtype[i]) continue;
      const c = gcell[i]; if (c >= 0) { if (occ[c] > 0) occ[c]--; gcell[i] = -1; }
      gx[i] = clamp(gx[i] + (rnd() - 0.5) * 2 * r, 0.003, 0.997); gy[i] = clamp(gy[i] + (rnd() - 0.5) * 2 * r, 0.003, 0.997);
      place(i);
    }
    sandDirty = true; S.dirty = true;
  }

  function census() {
    let ps = 0, pf = 0, tb = 0;
    for (let i = 0; i < N; i++) {
      const st = gst[i];
      if (st === 0) { if (gtype[i]) pf++; else ps++; }
      else if (st === 1) tb++;
    }
    S.plateSand = ps; S.plateFluff = pf; S.tableCnt = tb;
    S.mass = (ps + pf * 0.35) / IDEAL;
    S.massK = S.mass > 1.2 ? 1 / (1 + 7 * (S.mass - 1.2)) : 1;
    const fp = smooth(1.15, 1.85, S.mass);
    if (Math.abs(fp - S.fatP) > 0.01) { S.fatP = fp; sandDirty = true; }
    const bl = smooth(1.22, 1.7, S.mass);
    if (Math.abs(bl - S.blanket) > 0.01) { S.blanket = bl; sandDirty = true; }
    if (S.evalPending === false && Math.abs(S.mass - S.evalMass) > 0.15 && S.Esing > 0.3) { S.settleT = S.T; S.evalPending = true; S.dirty = true; }
    // ぜんぶ片付けた → 板がぴかぴかに光る（おしまいの一つ）
    if (S.turned && S.cleanArmed && ps + pf < IDEAL * 0.012 && tb < IDEAL * 0.01) {
      S.cleanArmed = false; S.shine = S.T;
      SFX.shine(); found('clean');
    }
    if (!S.cleanArmed && ps + pf > IDEAL * 0.3) S.cleanArmed = true;
  }

  // ---------- できばえ（大成功／ふつう／いまいち）と特別な結果 ----------
  function measure(th) {
    th = th || NODE_T;
    let n = 0, on = 0, nf = 0, fon = 0;
    const stp = Math.max(1, Math.floor(N / 7000));
    for (let i = (rnd() * stp) | 0; i < N; i += stp) {
      if (gst[i] !== 0 || gz[i] > 0) continue;
      sampField(gx[i], gy[i]);
      const af = Math.abs(SF);
      if (gtype[i]) { nf++; if (af > 0.5) fon++; } else { n++; if (af < th) on++; }
    }
    const a0 = th === NODE_T ? S.fc.a0 : areaFrac(S.fc, th);
    const lf = n ? on / n : 0;
    return { lf, lift: (lf - a0) / (1 - a0), n, nf, ff: nf ? fon / nf : 0 };
  }
  function areaFrac(fd, th) {
    const key = 'a' + th;
    if (fd[key] != null) return fd[key];
    let low = 0, tot = 0;
    for (let j = 1; j < G; j += 2) for (let i = 1; i < G; i += 2) { tot++; if (Math.abs(fd.F[j * G1 + i]) < th) low++; }
    return (fd[key] = low / tot);
  }
  function evaluateTick() {
    const T = S.T;
    if (T < S.evalNext) return;
    S.evalNext = T + 0.25;
    if (!S.turned || !S.evalPending || S.damp || S.finaleT >= 0) return;
    if (S.Esing < 0.45 || S.chaos > 0.05 || S.mix < 1 || T - S.settleT < 2.7) return;
    if (S.warpHold || Math.abs(S.warpA) > 0.15) return;
    evaluate();
  }
  const G_GREAT = 0.9, G_GOOD = 0.75;
  function evaluate() {
    const T = S.T;
    S.evalPending = false; S.evalMass = S.mass; S.dirty = false;
    if (S.mass > 1.45) {
      // 砂が多すぎて模様が見えない（失敗）
      S.glowSand = 1; SFX.buried(); found('buried');
      S.lastGrade = 'buried'; S.lastGradeT = T;
      return;
    }
    const m = measure();
    if (m.n < 30 && m.nf < 30) return; // 板に砂がほとんどない時は採点しない
    if (window.__f56dbg) window.__f56dbg.push({ T, fc: S.fc.key, mass: S.mass, loud: S.loudPeak, crisp: S.crisp, drive: S.drive, Es: S.Esing, m05: measure(0.05).lift, m08: measure(0.08).lift, m12: m.lift });
    const m8 = measure(0.08);
    // 線の細さ（くっきり具合）＋リズムよく鳴らせたか − うるさすぎた − 砂の量の過不足
    let score = m8.lift + 0.08 * S.crisp - 0.3 * smooth(0.6, 1.4, S.loudPeak);
    if (S.mass < 0.6) score -= 0.08 + 0.5 * (0.6 - S.mass) / 0.6;   // 砂が少なすぎると線がうすい
    if (S.mass > 1.2) score -= 0.4 * (S.mass - 1.2);                 // 多めだと線が太い
    if (S.boltLv > 0) score = Math.min(score, 0.6);                   // 傾いた板ではきれいにならない
    const grade = m.n < 30 ? 'good' : score >= G_GREAT ? 'great' : score >= G_GOOD ? 'good' : 'meh';
    S.lastGrade = grade; S.lastGradeT = T; S.lastScore = score; S.lastLift = m.lift;
    if (S.fc.kind === 'mix') found('mix');
    if (S.fc.kind === 'ring') found('ring');
    if (m.nf > 40 && m.ff > 0.42) found('fluff');
    celebrate(grade);
  }
  function lineGrain() {
    for (let t = 0; t < 30; t++) {
      const i = (rnd() * N) | 0;
      if (gst[i] !== 0 || gz[i] > 0 || gtype[i]) continue;
      const c = gcell[i];
      if (c < 0 || occ[c] < 2) continue;
      return i;
    }
    return -1;
  }
  function celebrate(grade) {
    const T = S.T, f = S.fc.f * 2;
    found(grade);
    if (grade === 'great') {
      S.glowGold = 1; SFX.great(f);
      for (let k = 0; k < 46; k++) { const i = lineGrain(); if (i >= 0) sparkles.push({ x: gx[i], y: gy[i], t: T + rnd() * 0.9, life: 0.6 + rnd() * 0.7, s: 0.9 + rnd() * 0.9, gold: true }); }
      if (S.fc.kind === 'mode' && !SAVE.stars[S.fc.idx]) {
        const sp = barStarPos(S.fc.idx);
        SAVE.stars[S.fc.idx] = 1; save();
        flyers.push({ kind: 'star', x0: P.x + P.s / 2, y0: P.y + P.s / 2, x1: sp.x, y1: sp.y, t0: T + 0.4, dur: 1.0 });
        setTimeout(() => SFX.star(), 1300);
        if (SAVE.stars.every(Boolean) && !SAVE.finale) S.finaleQueued = T + 3.2;
      }
    } else if (grade === 'good') {
      SFX.good(f);
      for (let k = 0; k < 12; k++) { const i = lineGrain(); if (i >= 0) sparkles.push({ x: gx[i], y: gy[i], t: T + rnd() * 0.6, life: 0.6 + rnd() * 0.5, s: 0.8 + rnd() * 0.6 }); }
    } else {
      S.glowMeh = 1; SFX.meh(f * 0.5);
    }
    uiDirty = true;
  }

  // ---------- おしまい: 7つの音すべてで大成功 → 板が全部の模様を順に歌う ----------
  function finaleTick() {
    const T = S.T;
    if (S.finaleQueued > 0 && T >= S.finaleQueued && S.finaleT < 0 && !pointers.size) {
      S.finaleQueued = -1; S.finaleT = T; S.finaleStep = -1;
    }
    if (S.finaleT < 0) return;
    const t = T - S.finaleT;
    const k = Math.floor((t - 0.4) / 0.85);
    if (k >= 0 && k <= NB && k > S.finaleStep) {
      S.finaleStep = k;
      const i = k < NB ? k : START_MODE;
      selectField(MODES[i]); S.cur = i; S.cur2 = -1;
      barGlow[i] = 1; barWob[i] = 1;
      barSound(MODES[i].f * 2, 0.8, true);
      S.evalPending = false;
      if (k === NB) {
        SFX.finale(); S.glowGold = 1;
        for (let q = 0; q < 70; q++) rises.push({ x: P.x + P.s * rnd(), y: P.y + P.s * (0.4 + 0.6 * rnd()), vx: (rnd() - 0.5) * 40, vy: -(60 + rnd() * 200), t: T + rnd() * 1.5, life: 1.4 + rnd(), hue: BAR_HUE[(rnd() * NB) | 0] });
        SAVE.finale = 1; save();
        found('finale');
        S.singUntil = T + 9;
      }
    }
    if (t > 0.4 + (NB + 1) * 0.85 + 3) { S.finaleT = -1; S.evalPending = false; }
  }

  // ---------- 効果（UI 側の時間変化） ----------
  function updateFx(dt) {
    const T = S.T;
    for (let k = 0; k < NB; k++) {
      barGlow[k] *= Math.exp(-dt / 0.5);
      barWob[k] *= Math.exp(-dt / 0.35);
    }
    for (let k = 0; k < slotGlow.length; k++) slotGlow[k] *= Math.exp(-dt / 0.6);
    S.glowGold *= Math.exp(-dt / 1.4); S.glowMeh *= Math.exp(-dt / 1.0);
    S.glowBlue *= Math.exp(-dt / 1.2); S.glowSand *= Math.exp(-dt / 1.6);
    for (let k = ripples.length - 1; k >= 0; k--) if (T - ripples[k].t > 0.9) ripples.splice(k, 1);
    for (let k = sparkles.length - 1; k >= 0; k--) if (T - sparkles[k].t > sparkles[k].life) sparkles.splice(k, 1);
    for (let k = flyers.length - 1; k >= 0; k--) {
      const f = flyers[k];
      if (T - f.t0 > f.dur) {
        if (f.kind === 'medal') { slotGlow[f.slot] = 1; }
        flyers.splice(k, 1);
      }
    }
    for (let k = rises.length - 1; k >= 0; k--) if (T - rises[k].t > rises[k].life) rises.splice(k, 1);
    // 余韻: 模様ができた後、静かにきらめく
    if (S.turned && T - S.turnT > 4 && sparkles.length < 9) {
      const rate = S.Esing > 0.3 ? 2 : 5;
      if (rnd() < rate * dt) {
        const i = lineGrain();
        if (i >= 0) sparkles.push({ x: gx[i], y: gy[i], t: T, life: 0.6 + rnd() * 0.7, s: 0.7 + rnd() * 0.8 });
      }
    }
    // 音が大きすぎる時は板ががたがた揺れる
    const shake = S.turned ? smooth(0.9, 1.5, S.loud) : 0;
    const sh = shake > 0.01 ? `translate(${((rnd() - 0.5) * 3 * shake).toFixed(2)}px,${((rnd() - 0.5) * 3 * shake).toFixed(2)}px)` : '';
    if (sh !== lastShake) { sandC.style.transform = sh; lastShake = sh; }
  }
  let lastShake = '';

  // ---------- 描画 ----------
  function renderSand() {
    const buf = sand32, Wd = SW, wm = SW - 3, hm = SH - 3, Lp = LP, ox = OX, oy = OY;
    buf.fill(0);
    const fatT = (S.fatP * 255) | 0, fatT2 = (S.fatP * 140) | 0;
    // 1) 影（右下にわずかに落ちる。空中の粒は影が離れる）
    for (let i = 0; i < N; i++) {
      if (gst[i] === 2) continue;
      let px = (gx[i] * Lp + ox) | 0, py = (gy[i] * Lp + oy) | 0;
      const z = gz[i];
      let col = SH_GROUND;
      if (z > 0) {
        const o = z * Lp;
        px += (o * 0.45) | 0; py += (o * 0.6) | 0; col = SH_AIR;
      }
      px += 1; py += 1;
      if (px < 0 || py < 0 || px > wm || py > hm) continue;
      const k = py * Wd + px;
      if (buf[k] === 0) buf[k] = col;
      if (gbig[i] || gtype[i]) { const k2 = k + Wd + 1; if (buf[k2] === 0) buf[k2] = col; }
    }
    // 2) 粒。重なると明るく（砂山）、空中の粒は少し上に見えて白く光る
    for (let i = 0; i < N; i++) {
      const st = gst[i];
      if (st === 2) continue;
      const px = (gx[i] * Lp + ox) | 0;
      let py = (gy[i] * Lp + oy) | 0;
      const z = gz[i], ci = gcol[i], fl = gtype[i];
      let c = st === 1 ? PAL_TBL[ci] : PAL[ci];
      if (z > 0) { py -= (z * Lp * 1.1) | 0; if (!fl) c = C_AIR; }
      if (px < 0 || py < 0 || px > wm || py > hm) continue;
      const k = py * Wd + px;
      const cur = buf[k];
      buf[k] = (cur >>> 24) === 255 && !fl ? C_PILE : c;
      if (fl) {
        // ふわふわの粉は少し大きく、やわらかく
        const d = st === 1 ? PAL_TBL[ci] : PAL_DIM[ci];
        if ((buf[k + 1] >>> 24) !== 255) buf[k + 1] = d;
        if ((buf[k + Wd] >>> 24) !== 255) buf[k + Wd] = d;
        if (z > 0.002) buf[k + Wd + 1] = c;
      } else if (z > 0.0025) {
        buf[k + 1] = C_AIR; buf[k + Wd] = PAL[ci]; buf[k + Wd + 1] = PAL_DIM[ci];
      } else if (st === 0 && gfat[i] < fatT) {
        // 砂が多すぎる時は、厚く積もって板が見えなくなる
        buf[k + 1] = PAL[ci]; buf[k + Wd] = PAL_DIM[ci]; buf[k + Wd + 1] = PAL[ci];
        if (gfat[i] < fatT2) { buf[k + 2] = PAL_DIM[ci]; buf[k + 2 * Wd] = PAL[ci]; buf[k + 2 * Wd + 1] = PAL_DIM[ci]; buf[k + Wd + 2] = PAL_DIM2[ci]; buf[k + 2 * Wd + 2] = PAL_DIM[ci]; }
      } else if (gbig[i]) {
        const dc = st === 1 ? PAL_TBL[ci] : PAL_DIM[ci];
        if ((buf[k + 1] >>> 24) !== 255) buf[k + 1] = dc;
        if ((buf[k + Wd] >>> 24) !== 255) buf[k + Wd] = dc;
        if ((buf[k + Wd + 1] >>> 24) !== 255) buf[k + Wd + 1] = PAL_DIM2[ci];
      }
    }
    sandX.putImageData(sandImg, 0, 0);
    if (S.blanket > 0.01) drawBlanket();
  }

  // 厚く積もった砂の層（板座標 32×32 の粗い密度を、ぼかして砂色でかぶせる＝模様が見えにくくなる）
  const BLG = 32, blDen = new Float32Array(BLG * BLG), blTmp = new Float32Array(BLG * BLG);
  let blC = null, blX = null, blImg = null;
  function drawBlanket() {
    if (!blC) { blC = document.createElement('canvas'); blC.width = blC.height = BLG; blX = blC.getContext('2d'); blImg = blX.createImageData(BLG, BLG); }
    blDen.fill(0);
    for (let i = 0; i < N; i++) {
      if (gst[i] !== 0 || gtype[i]) continue;
      const cx = (gx[i] * BLG) | 0, cy = (gy[i] * BLG) | 0;
      if (cx < 0 || cy < 0 || cx >= BLG || cy >= BLG) continue;
      blDen[cy * BLG + cx]++;
    }
    // 2回ぼかす（格子が見えないように）
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < BLG; y++) for (let x = 0; x < BLG; x++) {
        let sum = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= BLG || yy >= BLG) continue;
          sum += blDen[yy * BLG + xx]; n++;
        }
        blTmp[y * BLG + x] = sum / n;
      }
      blDen.set(blTmp);
    }
    const norm = 1 / (IDEAL / (BLG * BLG)), d = blImg.data, a0 = S.blanket;
    for (let k = 0; k < BLG * BLG; k++) {
      const v = smooth(0.3, 1.6, blDen[k] * norm);
      const a = a0 * (0.3 + 0.55 * v);
      d[k * 4] = 214 + (k * 7 % 13); d[k * 4 + 1] = 205 + (k * 5 % 11); d[k * 4 + 2] = 188 + (k * 3 % 9); d[k * 4 + 3] = (a * 255) | 0;
    }
    blX.putImageData(blImg, 0, 0);
    sandX.save();
    sandX.imageSmoothingEnabled = true;
    sandX.drawImage(blC, OX, OY, LP, LP);
    sandX.restore();
  }

  function easeOut(t) { return 1 - (1 - t) * (1 - t) * (1 - t); }

  function drawPulse(cx, cy, ph, sc, alpha) {
    // 「ここをさわってね」の輪（文字なし）
    const t = ph % 1;
    const r = (8 + 46 * easeOut(t)) * sc;
    ui.lineWidth = 3 * sc;
    ui.strokeStyle = `rgba(255,255,255,${(1 - t) * 0.55 * alpha})`;
    ui.beginPath(); ui.arc(cx, cy, r, 0, TAU); ui.stroke();
    const t2 = (ph + 0.5) % 1, r2 = (8 + 46 * easeOut(t2)) * sc;
    ui.strokeStyle = `rgba(255,255,255,${(1 - t2) * 0.35 * alpha})`;
    ui.beginPath(); ui.arc(cx, cy, r2, 0, TAU); ui.stroke();
    const press = 0.5 + 0.5 * Math.cos(t * TAU);
    ui.fillStyle = `rgba(255,255,255,${(0.18 + 0.22 * press) * alpha})`;
    ui.beginPath(); ui.arc(cx, cy, (9 + 4 * press) * sc, 0, TAU); ui.fill();
  }

  function starPath(c, x, y, r, rot) {
    c.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = rot - Math.PI / 2 + k * Math.PI / 5, rr0 = k % 2 ? r * 0.45 : r;
      const px = x + Math.cos(a) * rr0, py = y + Math.sin(a) * rr0;
      if (k) c.lineTo(px, py); else c.moveTo(px, py);
    }
    c.closePath();
  }

  function rim(rgb, a, sc, wide) {
    if (a < 0.01) return;
    ui.save();
    ui.shadowColor = `rgba(${rgb},${0.9 * a})`; ui.shadowBlur = (wide ? 30 : 20) * sc;
    ui.strokeStyle = `rgba(${rgb},${0.75 * a})`; ui.lineWidth = (wide ? 5 : 3) * sc;
    rr(ui, P.x - 3, P.y - 3, P.s + 6, P.s + 6, 7); ui.stroke();
    ui.restore();
  }

  function drawPlateFx(sc) {
    const T = S.T, s = P.s;
    // 傾き（低い側が暗く、高い側が明るい）
    if (S.tiltA > 0.01) {
      const a = Math.min(1.4, S.tiltA);
      const cx = P.x + s / 2, cy = P.y + s / 2;
      const g = ui.createLinearGradient(cx - S.tiltX * s / 2, cy - S.tiltY * s / 2, cx + S.tiltX * s / 2, cy + S.tiltY * s / 2);
      g.addColorStop(0, `rgba(255,240,220,${0.09 * a})`); g.addColorStop(0.45, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${0.42 * a})`);
      ui.fillStyle = g; ui.fillRect(P.x, P.y, s, s);
      // 浮いた側の縁が光る
      ui.save();
      ui.strokeStyle = `rgba(255,255,255,${0.18 * a})`; ui.lineWidth = 2;
      ui.beginPath();
      if (Math.abs(S.tiltX) > 0.3) { const ex = S.tiltX > 0 ? P.x : P.x + s; ui.moveTo(ex, P.y); ui.lineTo(ex, P.y + s); }
      if (Math.abs(S.tiltY) > 0.3) { const ey = S.tiltY > 0 ? P.y : P.y + s; ui.moveTo(P.x, ey); ui.lineTo(P.x + s, ey); }
      ui.stroke(); ui.restore();
    }
    // 縁の光: 大きすぎる音（橙）・大成功（金）・いまいち（灰青）・跳ね散り（水色）・埋もれ（砂色）
    if (S.turned) rim('255,150,70', smooth(0.75, 1.5, S.loud), sc, true);
    rim('255,214,120', S.glowGold, sc, true);
    rim('150,170,200', S.glowMeh * 0.7, sc, false);
    rim('140,200,240', S.glowBlue * 0.8, sc, false);
    rim('235,220,190', S.glowSand * 0.8, sc, true);
    // 手で押さえている影
    for (const p of pointers.values()) {
      if (p.mode !== 'damp') continue;
      const r = s * 0.1;
      const g = ui.createRadialGradient(p.x + 6, p.y + 10, r * 0.1, p.x + 6, p.y + 10, r);
      g.addColorStop(0, 'rgba(0,0,0,0.34)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ui.fillStyle = g; ui.beginPath(); ui.arc(p.x + 6, p.y + 10, r, 0, TAU); ui.fill();
    }
    // ぴかぴか（全部片付けた）
    const st = T - S.shine;
    if (st >= 0 && st < 2.2) {
      ui.save();
      rr(ui, P.x, P.y, s, s, 4); ui.clip();
      const u = st / 1.4, bx = P.x - s * 0.6 + u * s * 2.2;
      const g = ui.createLinearGradient(bx - s * 0.25, P.y, bx + s * 0.25, P.y + s * 0.3);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${0.32 * (1 - st / 2.2)})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      ui.fillStyle = g; ui.fillRect(P.x, P.y, s, s);
      ui.restore();
      for (let k = 0; k < 4; k++) {
        const a = Math.sin(clamp((st - k * 0.2) / 1.2, 0, 1) * Math.PI);
        const x = P.x + s * (k % 2 ? 0.82 : 0.18), y = P.y + s * (k < 2 ? 0.2 : 0.8);
        ui.fillStyle = `rgba(255,255,255,${0.85 * a})`;
        starPath(ui, x, y, 14 * sc * a, 0); ui.fill();
      }
    }
  }

  function drawBoltUI(sc) {
    const T = S.T, cx = P.x + P.s / 2, cy = P.y + P.s / 2, rb = P.s * RB;
    const wob = S.nutWob * Math.sin(T * 40) * 0.12;
    if (NUT.state === 'on') {
      drawNut(ui, cx, cy, rb * (1 + S.nutWob * 0.08 * Math.sin(T * 31)), S.boltRot + wob, S.boltLift);
    } else {
      let x = NUT.x, y = NUT.y, lift = 0.4;
      if (NUT.state === 'fly' || NUT.state === 'back') {
        const u = clamp((T - NUT.t0) / NUT.dur, 0, 1);
        x = NUT.fx + (NUT.tx - NUT.fx) * u; y = NUT.fy + (NUT.ty - NUT.fy) * u - Math.sin(u * Math.PI) * P.s * 0.12;
        lift = 0.4 + Math.sin(u * Math.PI);
      }
      drawNut(ui, x, y, rb, S.boltRot + T * (NUT.state === 'table' ? 0 : 9), lift);
    }
  }

  function drawBars(sc) {
    const T = S.T;
    if (S.revealT < 0 || T <= S.revealT) return;
    const fe = easeOut(clamp((T - S.revealT) / 0.9, 0, 1));
    ui.globalAlpha = fe;
    ui.drawImage(frameSprite.cv, BA.x - frameSprite.pad, BA.y - frameSprite.pad, frameSprite.cw, frameSprite.ch);
    ui.globalAlpha = 1;
    for (let i = 0; i < bars.length; i++) {
      const t = clamp((T - S.revealT - i * 0.13) / 0.9, 0, 1);
      if (t <= 0) continue;
      const e = easeOut(t), b = bars[i], sp = barSprites[i];
      let ox = 0, oy = 0;
      if (BA.land) ox = (1 - e) * 40; else oy = (1 - e) * 40;
      const wob = barWob[i] * Math.sin(T * 75) * 2.2 * sc;
      if (BA.land) oy += wob; else ox += wob;
      ui.globalAlpha = e;
      ui.drawImage(sp.cv, b.x - sp.pad + ox, b.y - sp.pad + oy, sp.cw, sp.ch);
      let gl = barGlow[i];
      if ((i === S.cur || i === S.cur2) && S.barTapped) gl = Math.max(gl, 0.18 + 0.22 * S.Esing);
      const shimmer = clamp(1 - Math.abs(T - S.revealT - i * 0.13 - 0.5) / 0.35, 0, 1) * 0.7;
      gl = Math.max(gl, shimmer);
      if (gl > 0.01) {
        const gs = barGlowSprites[i];
        ui.globalAlpha = e * gl;
        ui.globalCompositeOperation = 'lighter';
        ui.drawImage(gs.cv, b.x - gs.pad + ox, b.y - gs.pad + oy, gs.cw, gs.ch);
        ui.globalCompositeOperation = 'source-over';
      }
      // 大成功した音板には金の星
      if (SAVE.stars[i] && !flyers.some((f) => f.kind === 'star' && T - f.t0 < f.dur && Math.abs(f.x1 - barStarPos(i).x) < 1 && Math.abs(f.y1 - barStarPos(i).y) < 1)) {
        const st = barStarPos(i);
        const tw = S.finaleT >= 0 || T - S.lastGradeT < 2 ? 0.15 * Math.sin(T * 8 + i) : 0;
        ui.globalAlpha = e;
        ui.fillStyle = '#ffd86b'; ui.strokeStyle = 'rgba(120,70,0,0.6)'; ui.lineWidth = 1;
        starPath(ui, st.x + ox, st.y + oy, st.r * (1 + tw), 0.1); ui.fill(); ui.stroke();
      }
    }
    ui.globalAlpha = 1;
  }

  function drawTools(sc) {
    const T = S.T;
    if (S.revealT < 0 || T <= S.revealT + 0.5) return;
    const fe = easeOut(clamp((T - S.revealT - 0.5) / 0.9, 0, 1));
    // メダル棚
    for (let k = 0; k < slots.length; k++) {
      const sl = slots[k], r = RESULTS[k];
      const t = clamp((T - S.revealT - 0.5 - k * 0.04) / 0.6, 0, 1);
      if (t <= 0) continue;
      ui.globalAlpha = easeOut(t);
      const flying = flyers.some((f) => f.kind === 'medal' && f.slot === k);
      if (SAVE.found[r.id] && !flying) {
        const sp = medalSprite(r.id, sl.r);
        const gl = slotGlow[k];
        const s2 = 1 + gl * 0.18;
        ui.drawImage(sp.cv, sl.x - sp.half * s2, sl.y - sp.half * s2, sp.half * 2 * s2, sp.half * 2 * s2);
        if (gl > 0.02) {
          ui.strokeStyle = `rgba(255,255,255,${0.6 * gl})`; ui.lineWidth = 2;
          ui.beginPath(); ui.arc(sl.x, sl.y, sl.r * (1.1 + (1 - gl) * 0.5), 0, TAU); ui.stroke();
        }
      } else {
        ui.strokeStyle = 'rgba(255,255,255,0.13)'; ui.lineWidth = 1.5;
        ui.setLineDash([3, 4]);
        ui.beginPath(); ui.arc(sl.x, sl.y, sl.r * 0.9, 0, TAU); ui.stroke();
        ui.setLineDash([]);
      }
    }
    ui.globalAlpha = 1;
    // 瓶
    for (const j of JARS) {
      const sp = jarSprites[j.type];
      let ox = 0, oy = 0;
      if (TA.land) ox = -(1 - fe) * 50; else oy = -(1 - fe) * 50;
      // 瓶の影
      ui.globalAlpha = fe * (j.held !== null ? 0.6 : 1);
      ui.fillStyle = 'rgba(0,0,0,0.35)';
      ui.beginPath(); ui.ellipse(j.x + ox + j.w * 0.1, j.y + oy + j.h * 0.5 + (j.held !== null ? 26 : 2), j.w * 0.5, j.w * 0.12, 0, 0, TAU); ui.fill();
      ui.globalAlpha = fe;
      ui.save();
      ui.translate(j.x + ox, j.y + oy);
      const shake = j.wob * Math.sin(T * 38) * 0.22;
      ui.rotate(j.rot + shake);
      const fill = jarTop[j.type] / JAR_CAP[j.type];
      const fh = clamp(fill, 0, 1) * (sp.h * 0.9);
      if (fh > 0.5) {
        const sy = sp.pad + sp.h * 0.97 - fh;
        ui.drawImage(sp.fill, 0, sy * DPR, sp.fill.width, (fh + sp.h * 0.03) * DPR, -sp.w / 2 - sp.pad, -sp.h / 2 - sp.pad + sy, sp.w + sp.pad * 2, fh + sp.h * 0.03);
      }
      ui.drawImage(sp.glass, -sp.w / 2 - sp.pad, -sp.h / 2 - sp.pad, sp.w + sp.pad * 2, sp.h + sp.pad * 2);
      ui.restore();
      // 注いでいる砂の流れ
      if (j.pour) {
        const col = j.type === 0 ? '245,240,228' : '255,190,220';
        for (let q = 0; q < 12; q++) {
          const u = ((T * 2.6 + q / 12) % 1);
          const x = j.mx + (j.lx - j.mx) * u + Math.sin(q * 7.1 + T * 13) * 1.5, y = j.my + (j.ly - j.my) * u;
          ui.fillStyle = `rgba(${col},${0.9 - 0.4 * u})`;
          ui.fillRect(x - 1, y - 1, 2.2, 2.2);
        }
      }
    }
    ui.globalAlpha = 1;
  }

  // メダル（文字を使わず、絵で何の結果かわかるように）
  const CAT_COL = [null, ['#c6e9fa', '#4d8fb8'], ['#e3d6ff', '#7a60c2'], ['#c4f2dd', '#3b9a78'], ['#ffd5e4', '#cf5582']];
  function medalSprite(id, r) {
    const key = id + '_' + Math.round(r);
    if (medalSprites[key]) return medalSprites[key];
    const half = r + 4, cv = document.createElement('canvas');
    cv.width = Math.ceil(half * 2 * DPR); cv.height = Math.ceil(half * 2 * DPR);
    const c = cv.getContext('2d');
    c.scale(DPR, DPR); c.translate(half, half);
    const res = RES[id];
    let c0, c1;
    if (id === 'great') { c0 = '#ffe9a3'; c1 = '#c88a1c'; }
    else if (id === 'good') { c0 = '#f2f5f8'; c1 = '#8f99a4'; }
    else if (id === 'meh') { c0 = '#e8c3a0'; c1 = '#8b5c38'; }
    else [c0, c1] = CAT_COL[res.cat];
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.55)'; c.shadowBlur = r * 0.25; c.shadowOffsetY = r * 0.12;
    const g = c.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    g.addColorStop(0, c0); g.addColorStop(1, c1);
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
    c.restore();
    c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 1.2;
    c.beginPath(); c.arc(0, 0, r * 0.86, 0, TAU); c.stroke();
    medalIcon(c, id, r * 0.66);
    medalSprites[key] = { cv, half };
    return medalSprites[key];
  }
  function medalIcon(c, id, r) {
    const ink = 'rgba(45,32,22,0.78)';
    c.strokeStyle = ink; c.fillStyle = ink;
    c.lineWidth = Math.max(1.3, r * 0.12); c.lineCap = 'round'; c.lineJoin = 'round';
    const dot = (x, y, rr0) => { c.beginPath(); c.arc(x, y, rr0, 0, TAU); c.fill(); };
    switch (id) {
      case 'great': // くっきりした星の模様
        for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; c.beginPath(); c.moveTo(Math.cos(a) * r, Math.sin(a) * r); c.lineTo(-Math.cos(a) * r, -Math.sin(a) * r); c.stroke(); }
        c.beginPath(); c.arc(0, 0, r * 0.5, 0, TAU); c.stroke();
        break;
      case 'good':
        c.beginPath(); c.moveTo(-r, 0); c.lineTo(r, 0); c.moveTo(0, -r); c.lineTo(0, r); c.stroke();
        c.beginPath(); c.arc(0, 0, r * 0.55, 0, TAU); c.stroke();
        break;
      case 'meh': // ぼんやりした点々
        for (let k = 0; k < 9; k++) { const a = k * 2.4, rr0 = r * (0.2 + 0.7 * ((k * 37) % 10) / 10); dot(Math.cos(a) * rr0, Math.sin(a) * rr0, r * 0.1); }
        break;
      case 'splash': // 跳ね散る砂
        dot(0, r * 0.15, r * 0.22);
        for (let k = 0; k < 7; k++) { const a = -Math.PI + k * Math.PI / 6; dot(Math.cos(a) * r * 0.8, r * 0.15 + Math.sin(a) * r * 0.75, r * 0.11); }
        break;
      case 'buried': // 砂山
        c.beginPath(); c.moveTo(-r, r * 0.45); c.quadraticCurveTo(0, -r * 0.9, r, r * 0.45); c.closePath(); c.fill();
        break;
      case 'tilt': // 傾いた板とナット
        c.save(); c.rotate(-0.35); c.strokeRect(-r * 0.85, -r * 0.2, r * 1.7, r * 0.4); c.restore();
        c.beginPath(); for (let k = 0; k < 6; k++) { const a = k * TAU / 6; const x = r * 0.55 + Math.cos(a) * r * 0.28, y = r * 0.6 + Math.sin(a) * r * 0.28; if (k) c.lineTo(x, y); else c.moveTo(x, y); } c.closePath(); c.fill();
        break;
      case 'mix': // 2つの輪が重なる
        c.beginPath(); c.arc(-r * 0.32, 0, r * 0.58, 0, TAU); c.stroke();
        c.strokeStyle = 'rgba(160,40,110,0.8)'; c.beginPath(); c.arc(r * 0.32, 0, r * 0.58, 0, TAU); c.stroke();
        break;
      case 'warp': // うず
        c.beginPath();
        for (let k = 0; k <= 40; k++) { const a = k * 0.42, rr0 = r * k / 40; const x = Math.cos(a) * rr0, y = Math.sin(a) * rr0; if (k) c.lineTo(x, y); else c.moveTo(x, y); }
        c.stroke();
        break;
      case 'fluff': // 水玉
        c.fillStyle = 'rgba(230,90,150,0.85)';
        dot(-r * 0.45, -r * 0.35, r * 0.28); dot(r * 0.45, -r * 0.3, r * 0.22); dot(-r * 0.1, r * 0.45, r * 0.3); dot(r * 0.55, r * 0.5, r * 0.16);
        break;
      case 'freeze': // 手のひら
        c.beginPath(); c.arc(0, r * 0.25, r * 0.48, 0, TAU); c.fill();
        for (let k = 0; k < 4; k++) { const x = -r * 0.42 + k * r * 0.28; c.beginPath(); c.moveTo(x, r * 0.05); c.lineTo(x, -r * (0.55 + (k === 1 || k === 2 ? 0.25 : 0.1))); c.stroke(); }
        c.beginPath(); c.moveTo(r * 0.4, r * 0.35); c.lineTo(r * 0.85, r * 0.0); c.stroke();
        break;
      case 'ring':
        for (let k = 1; k <= 3; k++) { c.beginPath(); c.arc(0, 0, r * k / 3, 0, TAU); c.stroke(); }
        break;
      case 'draw': // なぞった線
        c.beginPath(); c.moveTo(-r, r * 0.3);
        c.bezierCurveTo(-r * 0.4, -r * 0.9, r * 0.1, r * 0.9, r * 0.9, -r * 0.4); c.stroke();
        break;
      case 'stairs':
        c.beginPath(); c.moveTo(-r, r * 0.8);
        for (let k = 0; k < 4; k++) { c.lineTo(-r + k * r * 0.5, r * 0.8 - (k + 1) * r * 0.4); c.lineTo(-r + (k + 1) * r * 0.5, r * 0.8 - (k + 1) * r * 0.4); }
        c.stroke();
        break;
      case 'slide':
        c.beginPath(); c.moveTo(-r, -r * 0.8); c.quadraticCurveTo(-r * 0.2, r * 0.9, r, r * 0.7); c.stroke();
        dot(-r * 0.75, -r * 0.55, r * 0.15);
        break;
      case 'clean': // ぴかぴか
        c.fillStyle = 'rgba(255,255,255,0.95)';
        c.beginPath();
        for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, rr0 = k % 2 ? r * 0.28 : r; const x = Math.cos(a) * rr0, y = Math.sin(a) * rr0; if (k) c.lineTo(x, y); else c.moveTo(x, y); }
        c.closePath(); c.fill(); c.strokeStyle = 'rgba(160,60,100,0.6)'; c.lineWidth = 1; c.stroke();
        break;
      case 'finale': // 7色の弧と星
        for (let k = 0; k < NB; k++) {
          const a = Math.PI + k * Math.PI / (NB - 1);
          c.fillStyle = `hsl(${BAR_HUE[k]},75%,55%)`;
          dot(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85 + r * 0.3, r * 0.16);
        }
        c.fillStyle = '#ffd86b'; starPath(c, 0, r * 0.25, r * 0.42, 0); c.fill();
        break;
      default: break;
    }
  }

  function drawFlyers(sc) {
    const T = S.T;
    for (const f of flyers) {
      const u = clamp((T - f.t0) / f.dur, 0, 1);
      if (T < f.t0) continue;
      const e = f.kind === 'dust' || f.kind === 'grain' ? u : easeOut(u);
      const arc = f.kind === 'grain' ? 0.25 : 0.18;
      const x = f.x0 + (f.x1 - f.x0) * e, y = f.y0 + (f.y1 - f.y0) * e - Math.sin(e * Math.PI) * Math.hypot(f.x1 - f.x0, f.y1 - f.y0) * arc;
      if (f.kind === 'medal') {
        const sl = slots[f.slot], sp = medalSprite(f.id, sl.r);
        const s2 = 1 + Math.sin(u * Math.PI) * 1.3;
        ui.drawImage(sp.cv, x - sp.half * s2, y - sp.half * s2, sp.half * 2 * s2, sp.half * 2 * s2);
      } else if (f.kind === 'star') {
        const r = barStarPos(0).r * (1 + Math.sin(u * Math.PI) * 1.6);
        ui.fillStyle = '#ffd86b'; ui.strokeStyle = 'rgba(120,70,0,0.6)'; ui.lineWidth = 1;
        starPath(ui, x, y, r, u * 6); ui.fill(); ui.stroke();
      } else if (f.kind === 'dust') {
        ui.fillStyle = `rgba(250,245,232,${0.9 * (1 - u * 0.5)})`;
        ui.fillRect(x - 1.5, y - 1.5, 3, 3);
      } else if (f.kind === 'grain') {
        ui.fillStyle = f.type ? 'rgba(255,190,220,0.95)' : 'rgba(250,245,232,0.95)';
        ui.fillRect(x - 1.3, y - 1.3, 2.6, 2.6);
      }
    }
    for (const p of rises) {
      if (T < p.t) continue;
      const t = T - p.t, u = t / p.life, a = Math.sin(u * Math.PI);
      const x = p.x + p.vx * t, y = p.y + p.vy * t + 30 * t * t;
      ui.fillStyle = `hsla(${p.hue},90%,78%,${0.85 * a})`;
      starPath(ui, x, y, 4.5 * sc * (0.5 + a), t * 3); ui.fill();
    }
  }

  function drawBrush(p, sc) {
    // 掃いている指の下に小さなはけ
    const dx = p.x - p.lx, dy = p.y - p.ly;
    const ang = Math.atan2(dy, dx) || 0;
    const r = BR * P.s;
    ui.save();
    ui.translate(p.x, p.y); ui.rotate(ang);
    ui.fillStyle = 'rgba(214,180,120,0.55)';
    rr(ui, -r * 0.35, -r, r * 0.5, r * 2, r * 0.2); ui.fill();
    ui.strokeStyle = 'rgba(120,80,40,0.5)'; ui.lineWidth = 1;
    for (let k = -4; k <= 4; k++) { ui.beginPath(); ui.moveTo(-r * 0.3, k * r * 0.22); ui.lineTo(r * 0.15, k * r * 0.22); ui.stroke(); }
    ui.fillStyle = 'rgba(120,78,44,0.7)';
    rr(ui, -r * 0.75, -r * 0.7, r * 0.42, r * 1.4, r * 0.15); ui.fill();
    ui.restore();
  }

  // ヒント（文字を使わない）。困った時は直し方を、ふだんは次に試せることを示す
  let hintOn = false;
  function drawHints(sc) {
    const T = S.T;
    hintOn = false;
    if (pointers.size) return;
    if (!S.turned) {
      const idle = S.firstTap < 0 ? T - 1.2 : T - S.lastTap - 8;
      if (idle > 0) { hintOn = true; drawPulse(P.x + P.s * 0.66, P.y + P.s * 0.7, (T * 0.55) % 1, sc, Math.min(1, idle / 0.8)); }
      return;
    }
    if (S.revealT < 0 || S.finaleT >= 0) return;
    const quiet = T - S.lastTouch;
    const ph = (T * 0.55) % 1;
    const fix = (q) => { hintOn = true; return Math.min(1, (quiet - q) / 0.8); };
    if (quiet > 4) {
      if (NUT.state === 'table') { drawPulse(NUT.x, NUT.y, ph, sc * 0.8, fix(4)); return; }
      if (S.boltLv === 1 && NUT.state === 'on') { drawPulse(P.x + P.s / 2, P.y + P.s / 2, ph, sc * 0.8, fix(4)); return; }
      if (S.mass > 1.45 && T - S.lastGradeT < 30) { ghostSweep(0.3, 0.55, 1.05, 0.55, sc, fix(4)); return; }
    }
    if (quiet > 6) {
      if (S.tableCnt > IDEAL * 0.04) {
        if (!hintGrain || gst[hintGrain] !== 1) { hintGrain = 0; for (let t = 0; t < 60; t++) { const i = (rnd() * N) | 0; if (gst[i] === 1) { hintGrain = i; break; } } }
        if (hintGrain) {
          const c = plateToCss(gx[hintGrain], gy[hintGrain]);
          const horiz = gy[hintGrain] < 0 || gy[hintGrain] > 1;
          ghostSweepCss(c.x - (horiz ? 50 : 0), c.y - (horiz ? 0 : 50), c.x + (horiz ? 50 : 0), c.y + (horiz ? 0 : 50), sc, fix(6));
          return;
        }
      }
      if (S.mass < 0.35 && jarTop[0] > 0) { drawPulse(JARS[0].hx, JARS[0].hy, ph, sc * 0.8, fix(6)); return; }
    }
    const quietSince = Math.max(S.singUntil + 5, S.revealT + 3, S.lastBarTap + 25);
    if (T > quietSince && (!S.barTapped || T > S.lastBarTap + 25)) {
      hintOn = true;
      const a = Math.min(1, (T - quietSince) / 0.8);
      const cur = S.cur >= 0 ? S.cur : START_MODE;
      const target = cur < NB - 1 ? cur + 1 : cur - 1;
      const b = bars[target];
      drawPulse(b.cx, b.cy, ph, sc * 0.8, a);
    }
  }
  let hintGrain = 0;
  function ghostSweep(ax, ay, bx, by, sc, a) {
    const A0 = plateToCss(ax, ay), B0 = plateToCss(bx, by);
    ghostSweepCss(A0.x, A0.y, B0.x, B0.y, sc, a);
  }
  function ghostSweepCss(ax, ay, bx, by, sc, a) {
    const u = 0.5 - 0.5 * Math.cos(S.T * 2.2);
    const x = ax + (bx - ax) * u, y = ay + (by - ay) * u;
    ui.fillStyle = `rgba(255,255,255,${0.35 * a})`;
    ui.beginPath(); ui.arc(x, y, 12 * sc, 0, TAU); ui.fill();
    ui.strokeStyle = `rgba(255,255,255,${0.2 * a})`; ui.lineWidth = 3 * sc;
    ui.beginPath(); ui.moveTo(ax, ay); ui.lineTo(x, y); ui.stroke();
  }

  function renderUI() {
    const T = S.T;
    ui.setTransform(DPR, 0, 0, DPR, 0, 0);
    ui.clearRect(0, 0, W, H);
    const sc = clamp(P.s / 800, 0.55, 1.3);
    drawPlateFx(sc);
    drawBoltUI(sc);
    drawBars(sc);
    drawTools(sc);
    // 指の下の淡い輪
    for (const r of ripples) {
      const t = (T - r.t) / 0.9;
      ui.strokeStyle = r.wood ? `rgba(255,210,160,${0.2 * (1 - t)})` : `rgba(255,255,255,${0.22 * (1 - t)})`;
      ui.lineWidth = 2 * sc;
      ui.beginPath(); ui.arc(r.x, r.y, (10 + 70 * easeOut(t)) * sc, 0, TAU); ui.stroke();
    }
    for (const p of pointers.values()) if (p.mode === 'sweep') drawBrush(p, sc);
    drawHints(sc);
    // きらめき（砂粒が光を受けて光る）
    for (const sp of sparkles) {
      if (T < sp.t) continue;
      const t = (T - sp.t) / sp.life;
      const a = Math.sin(t * Math.PI);
      const x = P.x + sp.x * P.s, y = P.y + sp.y * P.s, r = (2.2 + 2.8 * a) * sp.s * sc * (sp.gold ? 1.5 : 1);
      ui.strokeStyle = sp.gold ? `rgba(255,220,130,${0.85 * a})` : `rgba(255,255,255,${0.75 * a})`;
      ui.lineWidth = sp.gold ? 1.2 : 0.8;
      ui.beginPath(); ui.moveTo(x - r, y); ui.lineTo(x + r, y); ui.moveTo(x, y - r); ui.lineTo(x, y + r); ui.stroke();
      ui.fillStyle = `rgba(255,255,255,${0.9 * a})`;
      ui.beginPath(); ui.arc(x, y, 0.9, 0, TAU); ui.fill();
    }
    drawFlyers(sc);
  }

  function uiAnimating() {
    const T = S.T;
    if (ripples.length || sparkles.length || flyers.length || rises.length || hintOn || pointers.size) return true;
    if (S.revealT >= 0 && T > S.revealT && T < S.revealT + 3) return true;
    for (let k = 0; k < NB; k++) if (barGlow[k] > 0.01 || barWob[k] > 0.01) return true;
    for (let k = 0; k < slotGlow.length; k++) if (slotGlow[k] > 0.02) return true;
    if (S.barTapped && S.Esing > 0.002) return true;
    if (!S.turned) return true; // ヒント待ち（軽い）
    if (S.glowGold > 0.01 || S.glowMeh > 0.01 || S.glowBlue > 0.01 || S.glowSand > 0.01 || S.loud > 0.7) return true;
    if (Math.abs(S.boltRotTo - S.boltRot) > 0.002 || S.nutWob > 0.01 || NUT.state === 'fly' || NUT.state === 'back') return true;
    if (Math.abs(S.tiltA - (S.boltLv === 0 ? 0 : S.boltLv === 1 ? 1 : 2.2)) > 0.01) return true;
    if (Math.abs(S.boltLift - (S.boltLv === 0 ? 0 : S.boltLv === 1 ? 1 - S.boltTurns / 3 * 0.75 : 1)) > 0.01) return true;
    for (const j of JARS) if (j.held !== null || j.wob > 0.01 || Math.abs(j.x - j.hx) > 0.5 || Math.abs(j.y - j.hy) > 0.5 || Math.abs(j.rot) > 0.01) return true;
    if (T - S.shine < 2.3 || S.finaleT >= 0) return true;
    return false;
  }

  // ---------- ループ ----------
  const perf = { sim: 0, sand: 0, ui: 0, frames: 0, slowSand: false };
  let lastNow = 0, frameNo = 0;
  function frame(nowMs) {
    requestAnimationFrame(frame);
    if (!lastNow) { lastNow = nowMs; return; }
    const dms = nowMs - lastNow;
    if (dms < 13) return; // 120Hz 画面でも 60fps 相当に抑える
    lastNow = nowMs;
    const dt = Math.min(dms / 1000, 0.05);
    frameNo++;
    const t0 = performance.now();
    step(dt);
    const t1 = performance.now();
    if (sandDirty && (!perf.slowSand || (frameNo & 1) === 0)) { renderSand(); sandDirty = false; }
    const t2 = performance.now();
    const anim = uiAnimating();
    const lightOnly = anim && !ripples.length && !pointers.size && !flyers.length && S.Esing < 0.01 && !(S.revealT >= 0 && S.T < S.revealT + 3);
    if (uiDirty || (anim && (!lightOnly || (frameNo & 1) === 0))) { renderUI(); uiDirty = anim; }
    const t3 = performance.now();
    const k = 0.05;
    perf.sim += (t1 - t0 - perf.sim) * k;
    perf.sand += (t2 - t1 - perf.sand) * k;
    perf.ui += (t3 - t2 - perf.ui) * k;
    perf.frames++;
    if (perf.frames > 90 && perf.sim + perf.sand + perf.ui > 13) perf.slowSand = true;
  }

  // ---------- 起動 ----------
  scatter();
  layout();
  census();
  let rsT = 0;
  window.addEventListener('resize', () => { clearTimeout(rsT); rsT = setTimeout(layout, 120); });
  window.addEventListener('orientationchange', () => { clearTimeout(rsT); rsT = setTimeout(layout, 300); });
  renderSand(); sandDirty = false;
  renderUI();
  requestAnimationFrame(frame);

  // ヘッドレス検証用（遊びには影響しない）
  const fakeE = (id, x, y) => ({ preventDefault() {}, clientX: x, clientY: y, pointerId: id });
  window.__f56 = {
    S, perf, MODES, N, IDEAL, SAVE, JARS, NUT,
    plate(nx, ny) { return plateToCss(nx, ny); },
    tapPlate(nx, ny) { plateStrike(nx, ny, false); },
    down(id, x, y) { onDown(fakeE(id, x, y)); },
    move(id, x, y) { onMove(fakeE(id, x, y)); },
    up(id, x, y) { onUp(fakeE(id, x, y)); },
    tapBar(i) { const b = bars[i]; const p = fakeE(99, b.cx, b.cy); onDown(p); onUp(p); },
    bar(i) { return { x: bars[i].cx, y: bars[i].cy }; },
    jar(k) { return { x: JARS[k].hx, y: JARS[k].hy }; },
    slot(k) { return slots[k]; },
    sim(sec) { const n = Math.round(sec * 60); for (let k = 0; k < n; k++) step(1 / 60); renderSand(); sandDirty = false; renderUI(); },
    bench(frames) {
      const t0 = performance.now();
      for (let k = 0; k < frames; k++) { step(1 / 60); renderSand(); }
      return (performance.now() - t0) / frames;
    },
    benchParts(frames) {
      const t = { sand: 0, census: 0, rest: 0 };
      for (let k = 0; k < frames; k++) {
        const t0 = performance.now(); simulateSand(1 / 60); const t1 = performance.now(); census(); const t2 = performance.now();
        S.T += 1 / 60; S.chaos *= Math.exp(-1 / 60 / 0.45); if (S.mix < 1) S.mix = Math.min(1, S.mix + 1 / 60 / 0.9);
        t.sand += t1 - t0; t.census += t2 - t1;
      }
      for (const k in t) t[k] = +(t[k] / frames).toFixed(2);
      return t;
    },
    benchSplit(frames) {
      let a = 0, b2 = 0;
      for (let k = 0; k < frames; k++) { const t0 = performance.now(); step(1 / 60); const t1 = performance.now(); renderSand(); a += t1 - t0; b2 += performance.now() - t1; }
      return { sim: a / frames, sand: b2 / frames };
    },
    benchUI(frames) { const t0 = performance.now(); for (let k = 0; k < frames; k++) renderUI(); return (performance.now() - t0) / frames; },
    measure(th) { return measure(th); },
    audioProbe() {
      if (!A.ok) return null;
      if (!A.an) { A.an = A.ctx.createAnalyser(); A.an.fftSize = 2048; A.bus.connect(A.an); }
      const d = new Float32Array(A.an.fftSize); A.an.getFloatTimeDomainData(d);
      let s = 0; for (const v of d) s += v * v;
      return { state: A.ctx.state, rms: Math.sqrt(s / d.length) };
    },
    unlock() { audioUnlock(); },
    near(nx, ny, r) {
      let n = 0, air = 0, zmax = 0, zsum = 0;
      for (let i = 0; i < N; i++) { if (gst[i] === 2) continue; const dx = gx[i] - nx, dy = gy[i] - ny; if (dx * dx + dy * dy < r * r) { n++; if (gz[i] > 0) { air++; zsum += gz[i]; if (gz[i] > zmax) zmax = gz[i]; } } }
      return { n, air, zmax, zavg: air ? zsum / air : 0 };
    },
    layoutInfo() { return { W, H, DPR, P: { ...P }, LP, SW, SH, MX, MY, bars: bars.map((b) => ({ cx: b.cx, cy: b.cy })), jars: JARS.map((j) => ({ x: j.hx, y: j.hy, w: j.w, h: j.h })) }; },
    stats() {
      census();
      let air = 0;
      for (let i = 0; i < N; i++) if (gst[i] !== 2 && gz[i] > 0) air++;
      return { air, plateSand: S.plateSand, plateFluff: S.plateFluff, table: S.tableCnt, jar: [jarTop[0], jarTop[1]], mass: +S.mass.toFixed(3), T: +S.T.toFixed(2), turned: S.turned, fc: S.fc.key, Esing: +S.Esing.toFixed(3), loud: +S.loud.toFixed(3), boltLv: S.boltLv, grade: S.lastGrade, score: S.lastScore, lift: S.lastLift, found: { ...SAVE.found }, stars: SAVE.stars.slice(), warpA: S.warpA, damp: S.damp, crisp: +S.crisp.toFixed(2) };
    },
    reset() { for (const k in SAVE.found) delete SAVE.found[k]; SAVE.stars.fill(0); SAVE.finale = 0; save(); },
  };
})();
