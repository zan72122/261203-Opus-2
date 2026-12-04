/* f70 金継ぎ — 静的な絵の事前描画（机・器・かけら・影・光の粒）
   すべて Canvas 2D のピクセル演算とパスのみで作る。外部画像は使わない。 */
(function () {
  'use strict';
  const F = window.F70;
  const TAU = Math.PI * 2;

  function mk(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }
  F.mkCanvas = mk;

  // 釉薬の色（厚い所 deep / 中間 mid / 薄い所 thin / 口縁 rim / 鉄点 speck）
  F.PALETTES = [
    { // 瑠璃釉
      deep: [20, 46, 94], mid: [36, 86, 134], thin: [96, 150, 162], rim: [128, 82, 52], speck: [22, 16, 12],
      streak: 0.05, speckN: 150, speckA: 0.75, rimAmt: 0.85, gloss: 1.0, amb: 1.0, bloom: 1.0,
    },
    { // 志野（白）
      deep: [236, 229, 216], mid: [228, 214, 194], thin: [214, 150, 104], rim: [194, 108, 64], speck: [96, 60, 42],
      streak: 0.05, speckN: 170, speckA: 0.6, rimAmt: 0.9, gloss: 0.8, amb: 1.35, bloom: 0.35,
    },
    { // 天目（黒に禾目）
      deep: [20, 14, 11], mid: [40, 27, 19], thin: [128, 78, 40], rim: [100, 60, 32], speck: [150, 104, 56],
      streak: 0.38, speckN: 70, speckA: 0.45, rimAmt: 0.8, gloss: 1.1, amb: 1.0, bloom: 1.1,
    },
  ];
  // 呼び継ぎ用（別の器のかけら）。本体の器には使わない色
  F.TWIN_PALETTES = [
    { // 織部（緑）
      deep: [20, 64, 42], mid: [42, 104, 64], thin: [150, 152, 98], rim: [130, 84, 50], speck: [18, 30, 18],
      streak: 0.12, speckN: 90, speckA: 0.6, rimAmt: 0.85, gloss: 1.0, amb: 1.05, bloom: 0.9,
    },
    { // 赤楽（朱）
      deep: [124, 42, 26], mid: [170, 72, 44], thin: [216, 152, 110], rim: [120, 70, 44], speck: [60, 24, 16],
      streak: 0.06, speckN: 120, speckA: 0.5, rimAmt: 0.8, gloss: 0.85, amb: 1.1, bloom: 0.8,
    },
    { // 黄瀬戸（黄）
      deep: [178, 140, 62], mid: [206, 172, 96], thin: [224, 202, 150], rim: [150, 100, 56], speck: [90, 70, 40],
      streak: 0.08, speckN: 140, speckA: 0.5, rimAmt: 0.85, gloss: 0.8, amb: 1.2, bloom: 0.45,
    },
  ];

  // ---------- 机（木目） ----------
  F.bakeTable = function (W, H, scale, seed) {
    const w = Math.max(1, Math.round(W * scale)), h = Math.max(1, Math.round(H * scale));
    const cv = mk(w, h), g = cv.getContext('2d');
    const img = g.createImageData(w, h), d = img.data;
    const N = F.makeNoise(F.mulberry(seed));
    const rnd = F.mulberry(seed + 3);
    const m = Math.min(W, H);
    const plankH = 0.46 * m;
    const yOff = H / 2 + m * 0.36; // 継ぎ目が器の真下に来ないように
    const tones = [], offs = [];
    for (let i = 0; i < 64; i++) { tones.push(0.86 + rnd() * 0.24); offs.push(rnd() * 50); }
    const inv = 1 / scale;
    for (let y = 0; y < h; y++) {
      const Y = (y + 0.5) * inv;
      const pf = (Y - yOff) / plankH;
      const pl = Math.floor(pf);
      const pv = pf - pl;
      const pi = ((pl % 64) + 64) % 64;
      const tone = tones[pi], po = offs[pi];
      const seamPx = Math.min(pv, 1 - pv) * plankH * scale;
      const vv = Y / m;
      for (let x = 0; x < w; x++) {
        const X = (x + 0.5) * inv;
        const uu = X / m;
        const warp = N.fbm(uu * 1.4 + po, vv * 6.5 + po, 3);
        const ring = 0.5 + 0.5 * Math.sin((vv * 24 + warp * 4.6 + po * 0.37) * TAU);
        const late = ring * ring * ring;
        const fib = N.n2(uu * 5 + po, vv * 240 + po);
        const pore = N.n2(uu * 40 + po, vv * 520);
        let k = tone * (1 - 0.26 * late) * (0.9 + 0.14 * fib);
        if (pore > 0.86) k *= 1 - (pore - 0.86) * 2.2;
        let r = 104 * k, gg = 66 * k, b = 40 * k;
        // 板の継ぎ目
        if (seamPx < 1.6) { const s = 0.35 + 0.4 * (seamPx / 1.6); r *= s; gg *= s; b *= s; }
        else if (pv < 0.5 && seamPx < 3.2) { r *= 1.07; gg *= 1.07; b *= 1.07; }
        // 窓からの光だまりと周辺減光
        const lx = (X - W * 0.26) / m, ly = (Y - H * 0.2) / m;
        const pool = Math.exp(-(lx * lx + ly * ly) / 0.5);
        const vx = (X / W - 0.5) * 2, vy = (Y / H - 0.5) * 2;
        const vr = vx * vx * 0.8 + vy * vy;
        const vig = 1 - 0.42 * Math.min(1, vr * vr * 0.55 + vr * 0.25);
        const lf = (0.42 + 0.72 * pool) * vig;
        // 塗装のつや（窓の映り込み、木目に沿って伸びる）
        const sx = (X - W * 0.16) / (0.42 * m), sy = (Y - H * 0.12) / (0.2 * m);
        const sheen = Math.exp(-(sx * sx + sy * sy)) * (0.75 + 0.25 * fib) * 42;
        d[(y * w + x) * 4] = r * lf + sheen;
        d[(y * w + x) * 4 + 1] = gg * lf + sheen * 0.92;
        d[(y * w + x) * 4 + 2] = b * lf + sheen * 0.8;
        d[(y * w + x) * 4 + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return cv;
  };

  // ---------- 器（真上から見た茶碗） ----------
  F.BOWL_LIGHT = (function () {
    let x = -0.52, y = -0.66, z = 0.78;
    const l = Math.hypot(x, y, z);
    return { x: x / l, y: y / l, z: z / l, az: Math.atan2(y, x) };
  })();

  // clip = [x0, y0, x1, y1]（ピクセル）を渡すと、その範囲だけ計算する（呼び継ぎのかけら用）
  F.bakeBowl = function (S, pal, seed, geo, clip) {
    // 2枚つくる: canvas = 器として組まれた状態（口縁の影あり）/ flat = 机に転がったかけら用（口縁の影なし）
    const cv = mk(S, S), g = cv.getContext('2d');
    const cvF = mk(S, S), gF = cvF.getContext('2d');
    const img = g.createImageData(S, S), d = img.data;
    const imgF = gF.createImageData(S, S), dF = imgF.data;
    const N = F.makeNoise(F.mulberry(seed * 13 + 5));
    const c = S / 2, Rp = S / 2 - 3, inv = 1 / Rp;
    const rb = 0.4, rl = 0.925, Hw = 0.78, pw = 1.85, lipH = 0.035;
    const rc = (rl + 1) / 2, rw = (1 - rl) / 2, Htop = Hw + lipH;
    const L = F.BOWL_LIGHT, Lx = L.x, Ly = L.y, Lz = L.z;
    const Lh = Math.hypot(Lx, Ly), Lhx = Lx / Lh, Lhy = Ly / Lh, tanE = Lz / Lh;
    let Hx = Lx, Hy = Ly, Hz = Lz + 1;
    { const l = Math.hypot(Hx, Hy, Hz); Hx /= l; Hy /= l; Hz /= l; }
    // 窓の座標系
    const e1x = -Ly / Lh, e1y = Lx / Lh;
    const e2x = -Lz * e1y, e2y = Lz * e1x, e2z = Lx * e1y - Ly * e1x;
    const dr = pal.deep[0], dg = pal.deep[1], db = pal.deep[2];
    const mr = pal.mid[0], mg = pal.mid[1], mb = pal.mid[2];
    const tr = pal.thin[0], tg = pal.thin[1], tb = pal.thin[2];
    const Rr = pal.rim[0], Rg = pal.rim[1], Rb = pal.rim[2];
    const sm = F.smooth;
    const lim2 = (1 + 2 * inv) * (1 + 2 * inv);
    const ringPh = N.n2(3.3, 7.1) * 6;

    for (let y = 0; y < S; y++) {
      const v = (y + 0.5 - c) * inv;
      for (let x = 0; x < S; x++) {
        const i4 = (y * S + x) * 4;
        if (clip && (x < clip[0] || x > clip[2] || y < clip[1] || y > clip[3])) continue;
        const u = (x + 0.5 - c) * inv;
        const r2 = u * u + v * v;
        if (r2 > lim2) { d[i4 + 3] = 0; dF[i4 + 3] = 0; continue; }
        const r = Math.sqrt(r2) + 1e-7;
        const dx = u / r, dy = v / r;

        // 高さと傾き（見込み → 胴 → 口縁の玉縁）
        let h, dh;
        if (r < rb) {
          const q = r / rb;
          h = -0.02 * (1 - q * q); dh = (0.04 * q) / rb;
        } else if (r < rl) {
          const s = (r - rb) / (rl - rb);
          h = Hw * Math.pow(s, pw);
          dh = (Hw * pw * Math.pow(s, pw - 1)) / (rl - rb);
          // ろくろ目
          const ph = r * 62 + N.n2(dx * 2.5 + 11, dy * 2.5) * 5 + ringPh;
          const ramp = Math.sin(Math.PI * s) * 0.0026;
          h += ramp * Math.sin(ph);
          dh += ramp * 62 * Math.cos(ph);
        } else {
          let s = (r - rc) / rw;
          if (s > 0.985) s = 0.985; else if (s < -0.985) s = -0.985;
          const q = Math.sqrt(1 - s * s);
          h = Hw + lipH * q;
          dh = (-lipH * s) / (q * rw);
        }
        // 釉面のわずかな波打ち（映り込みを歪ませる）
        const wx = N.n2(u * 7 + 21.7, v * 7 + 3.1) - 0.5;
        const wy = N.n2(u * 7 + 8.9, v * 7 + 17.3) - 0.5;
        let nx = -dh * dx + wx * 0.16, ny = -dh * dy + wy * 0.16, nz = 1;
        const nl = 1 / Math.sqrt(nx * nx + ny * ny + 1);
        nx *= nl; ny *= nl; nz *= nl;

        // 口縁が内側に落とす影
        let sh = 1;
        if (r < rl) {
          const b = u * Lhx + v * Lhy;
          const disc = b * b - (r2 - rl * rl);
          const dist = -b + Math.sqrt(disc > 0 ? disc : 0);
          sh = sm(Htop - 0.14, Htop + 0.06, h + dist * tanE);
        }

        // 釉の厚み（見込みに溜まり、口縁で薄く、垂れ筋が走る）
        const dn = N.fbm(dx * 2.3 + r * 0.9 + 5.3, dy * 2.3 - r * 0.7 + 1.7, 3);
        const st = N.n2(dx * 46 + r * 2.2 + 3.3, dy * 46 - r * 1.1 + 8.1);
        const st2 = N.n2(dx * 150 + r * 4, dy * 150 + 2.2);
        let t;
        if (r < rb) t = 1.0 + (dn - 0.5) * 0.3;
        else if (r < rl) {
          const s = (r - rb) / (rl - rb);
          t = 1.0 - 0.72 * s + (dn - 0.5) * 0.95 * Math.min(1, s * 2.5);
        } else t = 0.2 + (dn - 0.5) * 0.4;
        const pe = r - rb - 0.03;
        t += 0.22 * Math.exp(-(pe * pe) / 0.0012);

        let cr, cg, cb;
        if (t < 0.5) {
          const k = t < 0 ? 0 : t / 0.5;
          cr = tr + (mr - tr) * k; cg = tg + (mg - tg) * k; cb = tb + (mb - tb) * k;
        } else {
          const k = t > 1 ? 1 : (t - 0.5) / 0.5;
          cr = mr + (dr - mr) * k; cg = mg + (dg - mg) * k; cb = mb + (db - mb) * k;
        }
        // 禾目のような細い筋
        const sv = sm(0.5, 0.92, st * 0.6 + st2 * 0.4) * pal.streak * (r > rb ? 1 : 0.35);
        cr += (tr - cr) * sv; cg += (tg - cg) * sv; cb += (tb - cb) * sv;
        // 口縁の土見せ（釉が切れて褐色に）
        const rimK = sm(0.95, 0.995, r + (N.n2(dx * 24 + 1, dy * 24 + 2) - 0.5) * 0.035) * pal.rimAmt;
        cr += (Rr - cr) * rimK; cg += (Rg - cg) * rimK; cb += (Rb - cb) * rimK;

        // 陰影
        const hh = h > 0 ? h / Htop : 0;
        const ao = 0.55 + 0.45 * Math.sqrt(hh);
        let ndl = nx * Lx + ny * Ly + nz * Lz;
        ndl = ndl > 0 ? ndl : 0;
        const dif = 0.9 * ndl * (0.72 + 0.28 * ao);
        const amb = 0.33 * ao * pal.amb;
        const shs = 0.32 + 0.68 * sh;
        const litS = amb + dif * shs;
        const litF = amb * 1.12 + dif;

        // 釉の映り込み（窓・天井・ハイライト）
        const rz = 2 * nz * nz - 1, rx = 2 * nz * nx, ry = 2 * nz * ny;
        let win = 0;
        if (rx * Lx + ry * Ly + rz * Lz > 0.45) {
          const wa = rx * e1x + ry * e1y;
          const wb = rx * e2x + ry * e2y + rz * e2z;
          const aa = wa < 0 ? -wa : wa, bb = wb < 0 ? -wb : wb;
          win = sm(0.36, 0.22, aa) * sm(0.44, 0.28, bb);
          if (win > 0) {
            const wb2 = wb + 0.04;
            const mu = Math.max(sm(0.03, 0.01, aa), sm(0.03, 0.01, wb2 < 0 ? -wb2 : wb2));
            win *= 1 - 0.55 * mu;
          }
        }
        const nh = nx * Hx + ny * Hy + nz * Hz;
        const bl = nh > 0.9 ? Math.pow(nh, 140) : 0;
        const om = 1 - nz;
        const fres = 0.04 + 0.96 * om * om * om * om * om;
        const room = (0.24 + 0.35 * (rz > 0 ? rz : 0)) * ao;
        const g0 = pal.gloss;
        const specS = ((win * 0.62 + bl * 0.6) * sh + fres * room) * g0;
        const specF = (win * 0.62 + bl * 0.6 + fres * room) * g0;

        let a = (1 - r) * Rp + 0.5;
        a = (a < 0 ? 0 : a > 1 ? 1 : a) * 255;
        d[i4] = cr * litS + specS * 255;
        d[i4 + 1] = cg * litS + specS * 246;
        d[i4 + 2] = cb * litS + specS * 226;
        d[i4 + 3] = a;
        dF[i4] = cr * litF + specF * 255;
        dF[i4 + 1] = cg * litF + specF * 246;
        dF[i4 + 2] = cb * litF + specF * 226;
        dF[i4 + 3] = a;
      }
    }
    g.putImageData(img, 0, 0);
    gF.putImageData(imgF, 0, 0);

    // 枝ひび・欠けを両方に入れる
    const hair = [];
    for (const s of geo.strands) {
      if (s.kind !== 1) continue;
      const p = new Path2D();
      p.moveTo(s.pts[0][0], s.pts[0][1]);
      for (let i = 1; i < s.pts.length; i++) p.lineTo(s.pts[i][0], s.pts[i][1]);
      hair.push(p);
    }
    const cut = new Path2D();
    geo.chip.cut.forEach((p, i) => (i ? cut.lineTo(p[0], p[1]) : cut.moveTo(p[0], p[1])));
    cut.closePath();
    const inner = new Path2D();
    geo.chip.inner.forEach((p, i) => (i ? inner.lineTo(p[0], p[1]) : inner.moveTo(p[0], p[1])));
    // 鉄点・ピンホール（丸い小さな点）
    const rs = F.mulberry(seed * 7 + 3);
    const dots = [];
    for (let i = 0; i < pal.speckN; i++) {
      const rr = Math.sqrt(rs()) * 0.985, a = rs() * TAU;
      dots.push([Math.cos(a) * rr, Math.sin(a) * rr, (0.45 + rs() * rs() * 1.6) * inv * (S / 1024), 0.3 + 0.7 * rs()]);
    }
    const sc = pal.speck;
    for (const gg of [g, gF]) {
      gg.save();
      gg.setTransform(Rp, 0, 0, Rp, c, c);
      for (const dt of dots) {
        gg.fillStyle = `rgba(${sc[0]},${sc[1]},${sc[2]},${dt[3] * pal.speckA})`;
        gg.beginPath();
        gg.arc(dt[0], dt[1], dt[2] * 1.2, 0, TAU);
        gg.fill();
      }
      gg.lineCap = 'round';
      gg.lineJoin = 'round';
      for (const p of hair) {
        gg.strokeStyle = 'rgba(255,246,232,0.13)';
        gg.lineWidth = 2.4 * inv;
        gg.translate(0.9 * inv, 1.1 * inv); gg.stroke(p); gg.translate(-0.9 * inv, -1.1 * inv);
        gg.strokeStyle = 'rgba(16,10,6,0.72)';
        gg.lineWidth = 1.3 * inv;
        gg.stroke(p);
      }
      gg.globalCompositeOperation = 'destination-out';
      gg.fill(cut);
      gg.globalCompositeOperation = 'source-atop';
      gg.strokeStyle = 'rgba(206,176,140,0.95)';
      gg.lineWidth = 3.4 * inv;
      gg.stroke(inner);
      gg.restore();
    }
    return { canvas: cv, flat: cvF, S, c, Rp };
  };

  // ---------- かけらのスプライト ----------
  F.pieceBox = function (tex, pc) {
    const { c, Rp } = tex;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p of pc.poly) {
      const r = Math.hypot(p[0], p[1]);
      const s = r > 1.01 ? 1.01 / r : 1;
      const X = c + p[0] * s * Rp, Y = c + p[1] * s * Rp;
      if (X < x0) x0 = X; if (X > x1) x1 = X;
      if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
    }
    return [Math.floor(x0) - 3, Math.floor(y0) - 3, Math.ceil(x1) + 3, Math.ceil(y1) + 3];
  };

  F.bakePieces = function (tex, geo, only) {
    const { canvas, flat, c, Rp } = tex;
    const list = only === undefined ? geo.pieces : [geo.pieces[only]];
    return list.map((pc) => {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const p of pc.poly) {
        const r = Math.hypot(p[0], p[1]);
        const s = r > 1.01 ? 1.01 / r : 1;
        const X = c + p[0] * s * Rp, Y = c + p[1] * s * Rp;
        if (X < x0) x0 = X; if (X > x1) x1 = X;
        if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
      }
      x0 = Math.floor(x0) - 3; y0 = Math.floor(y0) - 3;
      x1 = Math.ceil(x1) + 3; y1 = Math.ceil(y1) + 3;
      const w = x1 - x0, h = y1 - y0;
      const path = new Path2D();
      pc.poly.forEach((p, i) => {
        const X = c - x0 + p[0] * Rp, Y = c - y0 + p[1] * Rp;
        if (i) path.lineTo(X, Y); else path.moveTo(X, Y);
      });
      path.closePath();

      // 器に収まった状態のかけら（口縁の影あり）
      const spIn = mk(w, h), gi = spIn.getContext('2d');
      gi.drawImage(canvas, -x0, -y0);
      gi.globalCompositeOperation = 'destination-in';
      gi.fill(path);

      const sp = mk(w, h), g = sp.getContext('2d');
      g.drawImage(flat, -x0, -y0);
      g.globalCompositeOperation = 'destination-in';
      g.fill(path);
      // 割れた断面のふち
      g.globalCompositeOperation = 'source-atop';
      g.lineJoin = 'round';
      g.strokeStyle = 'rgba(40,26,16,0.35)';
      g.lineWidth = 5;
      g.stroke(path);
      g.strokeStyle = 'rgba(222,196,160,0.9)';
      g.lineWidth = 2.4;
      g.stroke(path);

      // 厚み用シルエット
      const side = mk(w, h), gs = side.getContext('2d');
      gs.drawImage(sp, 0, 0);
      gs.globalCompositeOperation = 'source-in';
      gs.fillStyle = 'rgb(150,121,92)';
      gs.fillRect(0, 0, w, h);

      // 影（半分の解像度でぼかし）
      const ss = 0.5, blur = 9, pad = blur * 2;
      const sw = Math.ceil(w * ss) + pad * 2, sh = Math.ceil(h * ss) + pad * 2;
      const shd = mk(sw, sh), gh = shd.getContext('2d');
      const OFF = sw + 200;
      gh.shadowColor = 'rgba(0,0,0,1)';
      gh.shadowBlur = blur;
      gh.shadowOffsetX = OFF;
      gh.drawImage(side, pad - OFF, pad, w * ss, h * ss);

      return { sprite: sp, spriteIn: spIn, side, shadow: shd, x0, y0, w, h, shScale: ss, shPad: pad };
    });
  };

  // ---------- 器全体の落ち影 ----------
  F.bakeBowlShadow = function () {
    const S = 384, cv = mk(S, S), g = cv.getContext('2d');
    const u = S / 2.8; // 器半径 1 = u px、中心 S/2
    const c = S / 2;
    // 光源と反対（右下）にずれた影
    let gr = g.createRadialGradient(c + 0.16 * u, c + 0.21 * u, 0, c + 0.16 * u, c + 0.21 * u, 1.16 * u);
    gr.addColorStop(0, 'rgba(0,0,0,0.62)');
    gr.addColorStop(0.7, 'rgba(0,0,0,0.5)');
    gr.addColorStop(0.86, 'rgba(0,0,0,0.22)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    // 接地のかげり
    gr = g.createRadialGradient(c + 0.02 * u, c + 0.03 * u, 0.9 * u, c + 0.02 * u, c + 0.03 * u, 1.1 * u);
    gr.addColorStop(0, 'rgba(0,0,0,0.35)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(c, c, 1.12 * u, 0, TAU); g.fill();
    return { canvas: cv, span: 2.8 };
  };

  // ---------- 光の粒 ----------
  F.bakeGlow = function () {
    const S = 64, cv = mk(S, S), g = cv.getContext('2d');
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, 'rgba(255,255,245,1)');
    gr.addColorStop(0.18, 'rgba(255,240,190,0.85)');
    gr.addColorStop(0.45, 'rgba(255,196,90,0.28)');
    gr.addColorStop(1, 'rgba(255,170,60,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    return cv;
  };

  F.bakeStar = function () {
    const S = 96, cv = mk(S, S), g = cv.getContext('2d');
    const c = S / 2;
    let gr = g.createRadialGradient(c, c, 0, c, c, c * 0.5);
    gr.addColorStop(0, 'rgba(255,255,240,0.95)');
    gr.addColorStop(0.3, 'rgba(255,236,170,0.4)');
    gr.addColorStop(1, 'rgba(255,210,120,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'lighter';
    for (const [len, wid, rot] of [[c, 2.2, 0], [c, 2.2, Math.PI / 2], [c * 0.55, 1.4, Math.PI / 4], [c * 0.55, 1.4, -Math.PI / 4]]) {
      g.save();
      g.translate(c, c);
      g.rotate(rot);
      gr = g.createLinearGradient(-len, 0, len, 0);
      gr.addColorStop(0, 'rgba(255,240,200,0)');
      gr.addColorStop(0.5, 'rgba(255,252,236,1)');
      gr.addColorStop(1, 'rgba(255,240,200,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(-len, 0); g.lineTo(0, -wid); g.lineTo(len, 0); g.lineTo(0, wid);
      g.closePath();
      g.fill();
      g.restore();
    }
    return cv;
  };

  F.bakeMote = function () {
    const S = 32, cv = mk(S, S), g = cv.getContext('2d');
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, 'rgba(255,244,222,0.9)');
    gr.addColorStop(0.4, 'rgba(255,236,205,0.35)');
    gr.addColorStop(1, 'rgba(255,230,200,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    return cv;
  };

  // ---------- 指紋（うず巻きの輪）。fill は色（文字列）かグラデーションを作る関数 ----------
  F.bakePrint = function (fill) {
    const S = 96, cv = mk(S, S), g = cv.getContext('2d');
    const c = S / 2;
    const rnd = F.mulberry(11);
    g.lineCap = 'round';
    g.strokeStyle = '#fff';
    for (let i = 0; i < 7; i++) {
      const rx = 4 + i * 5, ry = rx * 1.22;
      const gap = 0.45 + rnd() * 0.7, a0 = rnd() * TAU;
      g.lineWidth = 2.7;
      g.beginPath();
      g.ellipse(c, c + 1, rx, ry, 0, a0 + gap * 0.5, a0 + TAU - gap * 0.5);
      g.stroke();
    }
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = typeof fill === 'function' ? fill(g, S) : fill;
    g.fillRect(0, 0, S, S);
    return cv;
  };

  // ---------- こぼれた粉のかたまり ----------
  F.bakeDust = function (rgb) {
    const S = 64, cv = mk(S, S), g = cv.getContext('2d');
    const c = S / 2;
    const gr = g.createRadialGradient(c, c, 0, c, c, c);
    gr.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.75)`);
    gr.addColorStop(0.5, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.35)`);
    gr.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    const rnd = F.mulberry(rgb[0] * 7 + rgb[2]);
    const lt = rgb.map((v) => Math.min(255, v + 70));
    g.fillStyle = `rgba(${lt[0]},${lt[1]},${lt[2]},0.9)`;
    for (let i = 0; i < 46; i++) {
      const a = rnd() * TAU, r = Math.sqrt(rnd()) * c * 0.8, s = 0.8 + rnd() * 1.6;
      g.fillRect(c + Math.cos(a) * r, c + Math.sin(a) * r, s, s);
    }
    return cv;
  };
})();
