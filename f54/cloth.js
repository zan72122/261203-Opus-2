// f54 藍染め — 布（3D Verlet）と染料のモデル
//
// 染料の考え方（実際の藍染めの化学に沿って）
//   L … 布に吸われた「還元された藍（ロイコ体）」。黄緑色で水に溶けている状態。
//   I … 空気中の酸素で酸化して不溶になった「藍（インディゴ）」。青。
//   W … 濡れ具合。濡れた布は暗く・鮮やかに見え、乾くと少し明るく落ち着く。
// 液に浸すと L が増え、空気に触れると L → I に変わる（黄緑 → 緑 → 青 → 藍）。
'use strict';
(function (F) {
  const clamp255 = (v) => (v > 255 ? 255 : v < 0 ? 0 : v | 0);
  const BASE_R = 0.955, BASE_G = 0.947, BASE_B = 0.918; // さらしの木綿
  const FR = 0.09, FG = 0.09, FB = 0.11; // 濃く染まっても残る表面の反射

  // 染料量 → 反射率（ベール＝ランベルトの近似。濃くなるほど青も吸って紺に沈む）。out は [r,g,b] 0..1
  F.dyeColor = function (I, L, W, out) {
    const ir = I > 0 ? Math.pow(I, 0.72) : 0, ig = I > 0 ? Math.pow(I, 0.81) : 0, ib = I > 0 ? Math.pow(I, 1.1) : 0;
    // 濡れると表面の白っぽい散乱が減り、色が深く沈む（白い布はほとんど変わらない）
    const wk = 1 + 0.35 * W, fk = 1 - 0.4 * W;
    const ar = (2.02 * ir + 0.2 * L) * wk;
    const ag = (1.29 * ig + 0.08 * L) * wk;
    const ab = (0.578 * ib + 0.72 * L) * wk;
    const dk = 1 - 0.07 * W;
    let r = (FR * fk + (BASE_R - FR * fk) * Math.exp(-ar)) * dk;
    let g = (FG * fk + (BASE_G - FG * fk) * Math.exp(-ag)) * dk;
    let b = (FB * fk + (BASE_B - FB * fk) * Math.exp(-ab)) * dk;
    out[0] = r < 0 ? 0 : r; out[1] = g < 0 ? 0 : g; out[2] = b < 0 ? 0 : b;
    return out;
  };

  class Cloth {
    constructor(nx, ny, seed) {
      this.nx = nx; this.ny = ny;
      const n = this.n = nx * ny;
      this.p = new Float32Array(n * 3);
      this.o = new Float32Array(n * 3);
      this.nrm = new Float32Array(n * 3);
      this.L = new Float32Array(n);
      this.I = new Float32Array(n);
      this.W = new Float32Array(n);
      this.U = new Float32Array(n);
      this.upN = new Float32Array(n);
      this.oxN = new Float32Array(n);
      this.air = new Float32Array(n);
      this.E = new Float32Array(n); // 液から出てからの時間
      this.sub = new Uint8Array(n);
      this.im = new Float32Array(n); // 1/質量（0＝固定）
      this.cr = new Float32Array(n); this.cg = new Float32Array(n); this.cb = new Float32Array(n);
      this.sx = new Float32Array(n); this.sy = new Float32Array(n); this.sd = new Float32Array(n);
      this.w = 100; this.h = 100;
      this.gather = 0.9; this.wave = 0.018;
      this.ax = 0; this.ay = 0; this.az = 0; // 上辺の中心（竿）
      this.seed = seed || 1;
      this._buildConstraints();
      this._buildNoise();
      const cells = (nx - 1) * (ny - 1);
      this.order = new Array(cells);
      this.qd = new Float32Array(cells);
      this.qa = new Uint8Array(cells); // 0=描画しない, 1=全体, 2=切り取り
      this.tmp = [0, 0, 0];
      this.poly = new Float32Array(8 * 3);
      this.poly2 = new Float32Array(8 * 3);
      for (let i = 0; i < n; i++) this.im[i] = (i < nx) ? 0 : 1;
      // 追加：浸した回数（頂点ごと）・今回の浸しで吸える上限・光の当たり具合（模様の重ね描き用）
      this.dipN = new Uint8Array(n);
      this.cap = new Float32Array(n).fill(1);
      this.SH = new Float32Array(n); this.TRN = new Float32Array(n); this.SPC = new Float32Array(n);
      this.fl = new Float32Array(n); // 浮いたときの浮きやすさのむら
      { const r = F.rng(77 + (seed | 0)); for (let i = 0; i < n; i++) this.fl[i] = 0.55 + r() * 0.9; }
      // 竿との関係：free=竿から外れて落ちた / repin<1=竿にかけ直している途中 / tilt=竿の傾き
      this.free = false; this.repin = 1; this.pinFrom = new Float32Array(nx * 3); this.tilt = 0;
      this.bindFn = null; // 絞り（糸でくくった所）を引き寄せる
      this.overlayFn = null; // 模様（絞りで白く残った所）の重ね描き
      this._tint = [1, 1, 1];
    }

    _buildConstraints() {
      const nx = this.nx, ny = this.ny, list = [];
      const id = (i, j) => j * nx + i;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        if (i < nx - 1) list.push(id(i, j), id(i + 1, j), 0);
        if (j < ny - 1) list.push(id(i, j), id(i, j + 1), 1);
        if (i < nx - 1 && j < ny - 1) {
          list.push(id(i, j), id(i + 1, j + 1), 2);
          list.push(id(i + 1, j), id(i, j + 1), 2);
        }
        if (i < nx - 2) list.push(id(i, j), id(i + 2, j), 3);
        if (j < ny - 2) list.push(id(i, j), id(i, j + 2), 4);
      }
      const m = list.length / 3;
      this.cA = new Uint16Array(m); this.cB = new Uint16Array(m);
      this.cK = new Uint8Array(m); this.cR = new Float32Array(m); this.cS = new Float32Array(m);
      for (let k = 0; k < m; k++) {
        this.cA[k] = list[k * 3]; this.cB[k] = list[k * 3 + 1]; this.cK[k] = list[k * 3 + 2];
        this.cS[k] = [1, 1, 0.55, 0.10, 0.10][this.cK[k]];
      }
      this.cm = m;
    }

    _buildNoise() {
      const nx = this.nx, ny = this.ny, s = this.seed * 7.31;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i, u = i / (nx - 1), v = j / (ny - 1);
        const edge = Math.min(u, 1 - u, v, 1 - v);
        const hem = edge < 0.035 ? 1 : 0;
        // 吸い込みのむら（手染めらしい、ごく僅かな濃淡）
        this.upN[k] = (0.90 + 0.2 * F.fbm(u * 5.5 + s, v * 6.5 - s, 3)) * (hem ? 1.10 : 1);
        // 酸化の速さ：縁や角は空気に触れやすく早い、下は液が溜まって遅い
        const eb = 1 + 1.1 * Math.exp(-edge * 11);
        const nz = F.fbm(u * 2.6 - s, v * 2.9 + s * 0.5, 4);
        this.oxN[k] = (0.45 + 1.1 * nz) * eb * (1.25 - 0.55 * v);
      }
    }

    setSize(w, h) {
      this.w = w; this.h = h;
      const dx = w / (this.nx - 1), dy = h / (this.ny - 1), dd = Math.hypot(dx, dy);
      const R = [dx, dy, dd, dx * 2, dy * 2];
      for (let k = 0; k < this.cm; k++) this.cR[k] = R[this.cK[k]];
    }

    // 竿の位置から真下に垂らした形に置く
    hang(ax, ay, az, w, h) {
      this.setSize(w, h);
      this.ax = ax; this.ay = ay; this.az = az;
      const nx = this.nx, ny = this.ny, p = this.p, o = this.o;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = (j * nx + i) * 3, u = i / (nx - 1), v = j / (ny - 1);
        p[k] = ax + (u - 0.5) * w * this.gather;
        p[k + 1] = ay + v * h * 0.97;
        p[k + 2] = az + Math.sin(u * Math.PI * 5 + 0.6) * w * this.wave * (1 - v * 0.5) + Math.sin(u * 13 + v * 5) * h * 0.012 * v;
        o[k] = p[k]; o[k + 1] = p[k + 1]; o[k + 2] = p[k + 2];
      }
    }

    // 寸法だけ変える（画面回転時）：竿からの相対位置を拡大縮小
    rescale(f, ax, ay, az) {
      const p = this.p, o = this.o;
      for (let i = 0; i < this.n; i++) {
        const k = i * 3;
        p[k] = ax + (p[k] - this.ax) * f; p[k + 1] = ay + (p[k + 1] - this.ay) * f; p[k + 2] = az + (p[k + 2] - this.az) * f;
        o[k] = ax + (o[k] - this.ax) * f; o[k + 1] = ay + (o[k + 1] - this.ay) * f; o[k + 2] = az + (o[k + 2] - this.az) * f;
      }
      this.setSize(this.w * f, this.h * f);
      this.ax = ax; this.ay = ay; this.az = az;
    }

    whiten() {
      this.L.fill(0); this.I.fill(0); this.W.fill(0); this.U.fill(0); this.air.fill(0); this.E.fill(0);
      this.dipN.fill(0); this.cap.fill(1); this.free = false; this.repin = 1; this.tilt = 0;
    }

    beginDip() { this.U.fill(0); }

    computeNormals() {
      const nx = this.nx, ny = this.ny, p = this.p, nr = this.nrm;
      for (let j = 0; j < ny; j++) {
        const j0 = j > 0 ? j - 1 : j, j1 = j < ny - 1 ? j + 1 : j;
        for (let i = 0; i < nx; i++) {
          const i0 = i > 0 ? i - 1 : i, i1 = i < nx - 1 ? i + 1 : i;
          const a = (j * nx + i0) * 3, b = (j * nx + i1) * 3, c = (j0 * nx + i) * 3, d = (j1 * nx + i) * 3;
          const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
          const vx = p[d] - p[c], vy = p[d + 1] - p[c + 1], vz = p[d + 2] - p[c + 2];
          let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
          const l = Math.hypot(x, y, z) || 1;
          const k = (j * nx + i) * 3;
          nr[k] = x / l; nr[k + 1] = y / l; nr[k + 2] = z / l;
        }
      }
    }

    // env: {g, damp, wx, wy, wz, aero, gust(i,t)?, liq:{y, r} | null, t, iters}
    step(dt, env) {
      const n = this.n, p = this.p, o = this.o, nr = this.nrm, im = this.im, W = this.W;
      const dt2 = dt * dt, idt = 1 / dt;
      const nx = this.nx;
      const liq = env.liq;
      // 固定点（上辺）を竿に合わせる。少し寄せてかけるので、自然なひだができる
      const gs = this.gather, gw = this.w * this.wave;
      const ct = Math.cos(this.tilt), stl = Math.sin(this.tilt);
      const rp = this.repin < 1 ? F.easeInOut(this.repin) : 1, pf = this.pinFrom;
      for (let i = 0; i < nx; i++) {
        const k = i * 3, u = i / (nx - 1);
        if (this.free) { im[i] = 1; continue; }
        im[i] = 0;
        const off = (u - 0.5) * this.w * gs;
        let tx = this.ax + off * ct, ty = this.ay + off * stl, tz = this.az + Math.sin(u * Math.PI * 5 + 0.6) * gw;
        if (rp < 1) { tx = pf[k] + (tx - pf[k]) * rp; ty = pf[k + 1] + (ty - pf[k + 1]) * rp; tz = pf[k + 2] + (tz - pf[k + 2]) * rp; }
        p[k] = tx; p[k + 1] = ty; p[k + 2] = tz;
        o[k] = p[k]; o[k + 1] = p[k + 1]; o[k + 2] = p[k + 2];
        let sb = 0;
        if (liq && p[k + 1] > liq.y) sb = 1;
        this.sub[i] = sb;
      }
      const wf = env.windField;
      for (let i = 0; i < n; i++) {
        if (im[i] === 0) continue;
        const k = i * 3;
        const x = p[k], y = p[k + 1], z = p[k + 2];
        let vx = x - o[k], vy = y - o[k + 1], vz = z - o[k + 2];
        let sub = 0;
        if (liq && y > liq.y) {
          const dxl = x - liq.x, dzl = z - liq.z;
          if (dxl * dxl + dzl * dzl < liq.r * liq.r) sub = 1;
        }
        this.sub[i] = sub;
        let ax = 0, ay = env.g, az = 0, damp = env.damp;
        if (sub) {
          damp = 0.88; ay = env.g * 0.06;
          ax = liq.fx || 0; az = liq.fz || 0;
          if (env.float) {
            // 落ちた布：液面のすぐ下に浮かぶ（ところどころ液面から顔を出す）
            const dpt = (y - liq.y) / (liq.r * 0.1);
            ay = env.g * (0.05 - 0.3 * (dpt < 1.5 ? dpt : 1.5) * this.fl[i]);
            damp = 0.9;
          }
        } else {
          // 空気抵抗と風：面の向きに働く
          let wx = env.wx, wy = env.wy, wz = env.wz;
          if (wf) { const r = wf(x, y, z); wx += r[0]; wy += r[1]; wz += r[2]; }
          const rx = wx - vx * idt, ry = wy - vy * idt, rz = wz - vz * idt;
          const nX = nr[k], nY = nr[k + 1], nZ = nr[k + 2];
          const dn = rx * nX + ry * nY + rz * nZ;
          const a = env.aero * (1 - 0.55 * W[i]);
          ax += a * dn * nX + env.drag * rx; ay += a * dn * nY + env.drag * ry; az += a * dn * nZ + env.drag * rz;
          ay += env.g * 0.25 * W[i]; // 濡れると重い
        }
        o[k] = x; o[k + 1] = y; o[k + 2] = z;
        p[k] = x + vx * damp + ax * dt2;
        p[k + 1] = y + vy * damp + ay * dt2;
        p[k + 2] = z + vz * damp + az * dt2;
      }
      // 拘束
      const cA = this.cA, cB = this.cB, cR = this.cR, cS = this.cS, m = this.cm;
      const iters = env.iters || 8;
      for (let it = 0; it < iters; it++) {
        for (let c = 0; c < m; c++) {
          const a = cA[c], b = cB[c];
          const wa = im[a], wb = im[b], ws = wa + wb;
          if (ws === 0) continue;
          const ka = a * 3, kb = b * 3;
          const dx = p[kb] - p[ka], dy = p[kb + 1] - p[ka + 1], dz = p[kb + 2] - p[ka + 2];
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
          let diff = (d - cR[c]) / d;
          // 曲げ用は縮むときだけ弱く
          if (cS[c] < 0.5 && diff < 0) diff *= 0.4;
          const s = diff * cS[c] / ws;
          const ex = dx * s, ey = dy * s, ez = dz * s;
          p[ka] += ex * wa; p[ka + 1] += ey * wa; p[ka + 2] += ez * wa;
          p[kb] -= ex * wb; p[kb + 1] -= ey * wb; p[kb + 2] -= ez * wb;
        }
        if (this.bindFn) this.bindFn(p, im, it, iters);
      }
      // 甕の中では壁の内側に留める
      if (liq) {
        const rr = liq.r * 0.9;
        for (let i = 0; i < n; i++) {
          if (!this.sub[i]) continue;
          const k = i * 3, dx = p[k] - liq.x, dz = p[k + 2] - liq.z, d = Math.hypot(dx, dz);
          if (d > rr) { p[k] = liq.x + dx * rr / d; p[k + 2] = liq.z + dz * rr / d; }
        }
      }
    }

    // 染料の時間変化。env: {dipCap, ox, dry, wick}
    updateDye(dt, env) {
      const n = this.n, L = this.L, I = this.I, W = this.W, U = this.U, sub = this.sub;
      const upN = this.upN, oxN = this.oxN, air = this.air;
      const kUp = 1 - Math.exp(-(env.kUp || 1.25) * dt);
      const airDecay = Math.exp(-dt * 0.9);
      for (let i = 0; i < n; i++) {
        if (sub[i]) {
          this.E[i] = 0;
          W[i] = Math.min(1, W[i] + dt * 5);
          const target = this.cap[i] * (env.capMul == null ? 1 : env.capMul) * (env.dipCap == null ? 1 : env.dipCap);
          if (U[i] < target) { const du = (target - U[i]) * kUp; U[i] += du; L[i] += du; }
        } else {
          const e = (this.E[i] += dt);
          if (L[i] > 1e-4) {
            // 出てすぐ（約1秒）は黄緑のまま。酸素が染み込むにつれて速くなる
            let ramp = (e - 0.9) / 2.8; ramp = ramp < 0 ? 0 : ramp > 1 ? 1 : ramp * ramp * (3 - 2 * ramp);
            const k = env.ox * oxN[i] * (ramp + 2.6 * air[i]);
            const d = L[i] * (1 - Math.exp(-k * dt));
            L[i] -= d; I[i] += d;
          }
          if (W[i] > 0) W[i] = Math.max(0, W[i] - env.dry * dt * (1 + air[i]));
        }
        air[i] *= airDecay;
      }
    }

    meanL() { let s = 0; for (let i = 0; i < this.n; i++) s += this.L[i]; return s / this.n; }
    meanI() { let s = 0; for (let i = 0; i < this.n; i++) s += this.I[i]; return s / this.n; }
    meanU() { let s = 0; for (let i = 0; i < this.n; i++) s += this.U[i]; return s / this.n; }

    // 浸し終わり：液に入った頂点の「浸した回数」を数える
    endDip() {
      let s = 0;
      for (let i = 0; i < this.n; i++) { s += this.U[i]; if (this.U[i] > 0.04) this.dipN[i] = Math.min(250, this.dipN[i] + 1); }
      return s / this.n;
    }

    // 竿にかけ直し始める（今の上辺の位置から竿の位置へ）
    startRepin() {
      for (let i = 0; i < this.nx * 3; i++) this.pinFrom[i] = this.p[i];
      this.free = false; this.repin = 0;
    }

    // 水で洗う：(u0,v0) を中心に。水は下へ流れるので下側に長く効く。
    // 空気に触れる前の黄緑の藍（L）は水でよく落ちる。濃さのむらもならされる
    rinse(u0, v0, rad, amt) {
      const nx = this.nx, ny = this.ny, I = this.I, L = this.L, W = this.W;
      let mean = 0; for (let i = 0; i < this.n; i++) mean += I[i]; mean /= this.n;
      let got = 0;
      for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i, du = (i / (nx - 1) - u0) / rad;
        let dv = (j / (ny - 1) - v0) / rad; if (dv > 0) dv *= 0.45;
        const d2 = du * du + dv * dv; if (d2 > 1) continue;
        const f = (1 - d2) * (1 - d2) * amt;
        const dI = I[k] * f * 0.2; I[k] -= dI; got += dI;
        I[k] += (mean - I[k]) * f * 0.22;
        const dL = L[k] * Math.min(1, f * 1.8); L[k] -= dL; got += dL;
        W[k] = Math.min(1, W[k] + f * 3);
        this.air[k] = Math.min(1.5, this.air[k] + f);
      }
      return got;
    }

    // こする：触ったところを中心に、濡れていればむらをならし少し落とす
    scrub(u0, v0, rad, amt) {
      const nx = this.nx, ny = this.ny, I = this.I, W = this.W;
      let s = 0, n = 0;
      for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i, du = (i / (nx - 1) - u0) / rad, dv = (j / (ny - 1) - v0) / rad;
        if (du * du + dv * dv < 1) { s += I[k]; n++; }
      }
      if (!n) return 0;
      const m = s / n; let got = 0;
      for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i, du = (i / (nx - 1) - u0) / rad, dv = (j / (ny - 1) - v0) / rad, d2 = du * du + dv * dv;
        if (d2 >= 1 || W[k] < 0.25) continue;
        const f = (1 - d2) * amt * W[k];
        const d = I[k] * f * 0.06; I[k] -= d; got += d;
        I[k] += (m - I[k]) * f * 0.35;
      }
      return got;
    }

    // 色むら：引き上げが速すぎた・急いで重ねたとき、吸ったばかりの藍（L）に濃淡のしみと、すそへ流れた筋ができる
    mura(m, seed) {
      const nx = this.nx, ny = this.ny, L = this.L;
      for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i, u = i / (nx - 1), v = j / (ny - 1);
        const nz = F.fbm(u * 2.6 + seed, v * 3.1 - seed * 0.7, 3);
        let mult = 1 + m * (nz * 2 - 1) * 1.5;
        mult += m * 0.7 * Math.pow(0.5 + 0.5 * Math.sin(u * 21 + seed * 3), 6) * v;
        L[k] *= Math.max(0.12, mult);
      }
    }

    // ならす：むらを弱める（ていねいに引き上げた・もみ込んだ）
    even(k) {
      const L = this.L, n = this.n; let s = 0, c = 0;
      for (let i = this.nx; i < n; i++) if (this.U[i] > 0.04) { s += L[i]; c++; }
      if (!c) return; const m = s / c;
      for (let i = this.nx; i < n; i++) if (this.U[i] > 0.04) L[i] += (m - L[i]) * k;
    }

    // 仕上がりの数字：平均の濃さ、むら（ばらつき）、上下の差
    stats() {
      const nx = this.nx, ny = this.ny, I = this.I, L = this.L;
      let s = 0, s2 = 0, n = 0, top = 0, nt = 0, bot = 0, nb = 0;
      for (let j = 1; j < ny; j++) for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i, v = I[k] + L[k];
        s += v; s2 += v * v; n++;
        if (j < ny / 3) { top += v; nt++; } else if (j > ny * 2 / 3) { bot += v; nb++; }
      }
      const m = s / n, sd = Math.sqrt(Math.max(0, s2 / n - m * m));
      return { mean: m, cv: m > 0.02 ? sd / m : 0, top: top / nt, bot: bot / nb };
    }

    // 画面上の点 (sx,sy) の近くを手でなでる・風を送る
    push(px, py, dx, dy, rad, str, dzs) {
      const n = this.n, p = this.p, sx = this.sx, sy = this.sy, im = this.im, r2 = rad * rad;
      let hit = 0;
      for (let i = 0; i < n; i++) {
        if (im[i] === 0) continue;
        const ex = sx[i] - px, ey = sy[i] - py, d2 = ex * ex + ey * ey;
        if (d2 > r2) continue;
        const f = (1 - d2 / r2) * str;
        const k = i * 3;
        p[k] += dx * f; p[k + 1] += dy * f * 0.4; p[k + 2] += (dzs || 0) * f;
        this.air[i] = Math.min(1.5, this.air[i] + f * 0.6);
        hit++;
      }
      return hit;
    }

    // 投影と色計算
    // view: {cx, cy, sin, cos, F, L:[x,y,z], amb, dif, spec, trans, tint:[r,g,b], clip:{y,x,z,r,wob(x,z)} | null}
    prepare(view) {
      const n = this.n, p = this.p, nr = this.nrm;
      const sx = this.sx, sy = this.sy, sd = this.sd;
      const cx = view.cx, cy = view.cy, sn = view.sin, cs = view.cos, FF = view.F;
      for (let i = 0; i < n; i++) {
        const k = i * 3, x = p[k], y = p[k + 1], z = p[k + 2];
        const d = y * sn + z * cs, s = FF / (FF + d);
        sx[i] = cx + x * s; sy[i] = cy + (y * cs - z * sn) * s; sd[i] = d;
      }
      this.computeNormals();
      const Lx = view.L[0], Ly = view.L[1], Lz = view.L[2];
      // 視線（カメラ方向）
      const Vx = 0, Vy = -sn, Vz = -cs;
      let Hx = Lx + Vx, Hy = Ly + Vy, Hz = Lz + Vz; const hl = Math.hypot(Hx, Hy, Hz) || 1; Hx /= hl; Hy /= hl; Hz /= hl;
      const out = this.tmp, tr = view.tint[0], tg = view.tint[1], tb = view.tint[2];
      const amb = view.amb, dif = view.dif, spc = view.spec, trs = view.trans;
      const L = this.L, I = this.I, W = this.W;
      for (let i = 0; i < n; i++) {
        const k = i * 3;
        let nX = nr[k], nY = nr[k + 1], nZ = nr[k + 2];
        if (nX * Vx + nY * Vy + nZ * Vz < 0) { nX = -nX; nY = -nY; nZ = -nZ; }
        const ndl = nX * Lx + nY * Ly + nZ * Lz;
        F.dyeColor(I[i], L[i], W[i], out);
        let sh = amb + dif * (ndl > 0 ? ndl : 0);
        // 縦方向の柔らかな明暗（上ほど少し明るい）
        let r = out[0] * sh * tr, g = out[1] * sh * tg, b = out[2] * sh * tb;
        if (ndl < 0 && trs > 0) {
          // 裏から光が抜ける（布の透け）
          const t = -ndl * trs;
          r += out[0] * out[0] * t * tr * 1.2; g += out[1] * out[1] * t * tg * 1.2; b += out[2] * out[2] * t * tb * 1.2;
        }
        const nh = nX * Hx + nY * Hy + nZ * Hz;
        let s = 0;
        if (nh > 0 && spc > 0) {
          s = Math.pow(nh, 28) * spc * (0.25 + 0.75 * W[i]);
          r += s; g += s; b += s;
        }
        this.cr[i] = r; this.cg[i] = g; this.cb[i] = b;
        this.SH[i] = sh; this.TRN[i] = (ndl < 0 && trs > 0) ? -ndl * trs : 0; this.SPC[i] = s;
      }
      this._tint[0] = tr; this._tint[1] = tg; this._tint[2] = tb;
    }

    // 染料を fi/fl 倍にしたときの色（光の当たり方は prepare で求めたもの）を RGBA に書く。flat=光なし（記録用の絵）
    shade(fi, fl, d8, flat) {
      const n = this.n, I = this.I, L = this.L, W = this.W, out = this.tmp;
      const tr = this._tint[0], tg = this._tint[1], tb = this._tint[2];
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        if (flat) {
          F.dyeColor(I[i] * fi, L[i] * fl, 0, out);
          d8[o] = clamp255(out[0] * 255); d8[o + 1] = clamp255(out[1] * 255); d8[o + 2] = clamp255(out[2] * 255); d8[o + 3] = 255;
          continue;
        }
        F.dyeColor(I[i] * fi, L[i] * fl, W[i], out);
        const sh = this.SH[i], t = this.TRN[i] * 1.2, s = this.SPC[i];
        d8[o] = clamp255((out[0] * sh * tr + out[0] * out[0] * t * tr + s) * 255);
        d8[o + 1] = clamp255((out[1] * sh * tg + out[1] * out[1] * t * tg + s) * 255);
        d8[o + 2] = clamp255((out[2] * sh * tb + out[2] * out[2] * t * tb + s) * 255);
        d8[o + 3] = 255;
      }
    }

    // 平らに広げた布の絵（光なし）を out のキャンバスに描く（作品の記録用）
    snapshot(out) {
      if (!this._texOK(out.getContext('2d'))) return false;
      const K = this.K;
      this.shade(1, 1, this.img.data, true);
      this.tcx.putImageData(this.img, 0, 0);
      this.bcx.clearRect(0, 0, this.big.width, this.big.height);
      this.bcx.drawImage(this.tc, 0, 0, this.big.width, this.big.height);
      if (this.overlayFn) this.overlayFn(this.bcx, this, true);
      const ox = out.getContext('2d');
      ox.imageSmoothingEnabled = true;
      ox.drawImage(this.big, K * 0.5, K * 0.5, (this.nx - 1) * K, (this.ny - 1) * K, 0, 0, out.width, out.height);
      return true;
    }

    // 角が液面より下か
    _isUnder(k, clip) {
      const p = this.p;
      const x = p[k * 3], y = p[k * 3 + 1], z = p[k * 3 + 2];
      if (y <= clip.y + clip.wob(x, z)) return false;
      const dx = x - clip.x, dz = z - clip.z;
      return dx * dx + dz * dz < clip.r * clip.r * 1.05;
    }

    draw(ctx, view) {
      const nx = this.nx, ny = this.ny, sx = this.sx, sy = this.sy, sd = this.sd;
      const clip = view.clip;
      const order = this.order, qd = this.qd, qa = this.qa;
      let q = 0;
      for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
        const c = j * (nx - 1) + i;
        const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1;
        let mode = 1;
        if (clip) {
          const u = (this._isUnder(a, clip) ? 1 : 0) + (this._isUnder(b, clip) ? 1 : 0) + (this._isUnder(d, clip) ? 1 : 0) + (this._isUnder(e, clip) ? 1 : 0);
          if (u === 4) { qa[c] = 0; continue; }
          if (u > 0) mode = 2;
        }
        qa[c] = mode;
        qd[c] = sd[a] + sd[b] + sd[d] + sd[e];
        order[q++] = c;
      }
      if (order.length !== q) order.length = q;
      order.sort((m, k) => qd[k] - qd[m]);
      this.drawn = q;
      ctx.lineJoin = 'round';
      ctx.lineWidth = view.seam || 1;
      if (this._texOK(ctx) && view.smooth !== false) this._drawTextured(ctx, view, q);
      else this._drawGradient(ctx, view, q);
    }

    // 頂点の色を小さな画像にして、四角ごとにアフィン変換で貼る（なめらかな陰影）
    _texOK(ctx) {
      if (this._tex === undefined) {
        try {
          const t = document.createElement('canvas'); t.width = 2; t.height = 2;
          const p = ctx.createPattern(t, 'no-repeat');
          this._tex = !!(p && p.setTransform && window.DOMMatrix);
          if (this._tex) {
            const K = this.K = 12;
            this.tc = F.canvas(this.nx, this.ny); this.tcx = this.tc.getContext('2d');
            this.img = this.tcx.createImageData(this.nx, this.ny);
            this.big = F.canvas(this.nx * K, this.ny * K); this.bcx = this.big.getContext('2d');
            this.bcx.imageSmoothingEnabled = true;
            this.mat = new DOMMatrix();
          }
        } catch (e) { this._tex = false; }
      }
      return this._tex;
    }

    _drawTextured(ctx, view, q) {
      const nx = this.nx, n = this.n, d8 = this.img.data, K = this.K;
      const cr = this.cr, cg = this.cg, cb = this.cb, sx = this.sx, sy = this.sy, qa = this.qa, order = this.order;
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        d8[o] = clamp255(cr[i] * 255); d8[o + 1] = clamp255(cg[i] * 255); d8[o + 2] = clamp255(cb[i] * 255); d8[o + 3] = 255;
      }
      this.tcx.putImageData(this.img, 0, 0);
      this.bcx.clearRect(0, 0, this.big.width, this.big.height);
      this.bcx.drawImage(this.tc, 0, 0, this.big.width, this.big.height);
      if (this.overlayFn) this.overlayFn(this.bcx, this, false);
      // 2種類の描き方：
      //  ほぼ平行四辺形の四角 … 座標系ごとアフィン変換して矩形を塗る（速い）
      //  ねじれた四角・液面で切れる四角 … 四隅を結ぶ形を塗る（正確）
      const pat = ctx.createPattern(this.big, 'no-repeat');
      const patR = ctx.createPattern(this.big, 'no-repeat');
      // 今の座標変換（古いブラウザで取得できないときは速い方法を使わない）
      const B = ctx.getTransform ? ctx.getTransform() : null;
      const bA = B ? B.a : 1, bB = B ? B.b : 0, bC = B ? B.c : 0, bD = B ? B.d : 1, bE = B ? B.e : 0, bF = B ? B.f : 0;
      const M = this.mat, iK = 1 / K, grow = (view.seam || 1) * 0.75;
      const tol = !B ? -1 : view.fastTol == null ? 0.4 : view.fastTol;
      let cur = 0; // 1: 矩形方式, 2: 形方式
      for (let t = 0; t < q; t++) {
        const c = order[t];
        const i = c % (nx - 1), j = (c - i) / (nx - 1);
        const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1;
        // 四隅に最もよく合うアフィン変換（テクスチャ座標 → 画面）
        const ux = (sx[b] - sx[a] + sx[e] - sx[d]) * 0.5 * iK, uy = (sy[b] - sy[a] + sy[e] - sy[d]) * 0.5 * iK;
        const vx = (sx[d] - sx[a] + sx[e] - sx[b]) * 0.5 * iK, vy = (sy[d] - sy[a] + sy[e] - sy[b]) * 0.5 * iK;
        const cx = (sx[a] + sx[b] + sx[d] + sx[e]) * 0.25, cy = (sy[a] + sy[b] + sy[d] + sy[e]) * 0.25;
        const tx = (i + 1) * K, ty = (j + 1) * K; // 四角の中心（テクスチャ上）
        const me = cx - (ux * tx + vx * ty), mf = cy - (uy * tx + vy * ty);
        if (qa[c] === 1) {
          const wx = (sx[a] - sx[b] + sx[e] - sx[d]) * 0.25, wy = (sy[a] - sy[b] + sy[e] - sy[d]) * 0.25;
          const lu = Math.sqrt(ux * ux + uy * uy), lv = Math.sqrt(vx * vx + vy * vy);
          if (wx * wx + wy * wy < tol * tol && lu > 0.05 && lv > 0.05) {
            if (cur !== 1) { ctx.fillStyle = patR; cur = 1; }
            ctx.setTransform(bA * ux + bC * uy, bB * ux + bD * uy, bA * vx + bC * vy, bB * vx + bD * vy,
              bA * me + bC * mf + bE, bB * me + bD * mf + bF);
            const gu = grow / lu, gv = grow / lv;
            ctx.fillRect((i + 0.5) * K - gu, (j + 0.5) * K - gv, K + 2 * gu, K + 2 * gv);
            continue;
          }
        }
        if (cur !== 2) { if (B) ctx.setTransform(bA, bB, bC, bD, bE, bF); ctx.fillStyle = pat; ctx.strokeStyle = pat; cur = 2; }
        M.a = ux; M.b = uy; M.c = vx; M.d = vy; M.e = me; M.f = mf;
        pat.setTransform(M);
        ctx.beginPath();
        if (qa[c] === 1) {
          // 線で縁どる代わりに四隅を少し外へ広げて、すき間をふさぐ
          this._quadGrow(ctx, cx, cy, sx[a], sy[a], sx[b], sy[b], sx[e], sy[e], sx[d], sy[d], grow);
          ctx.fill();
        } else {
          this._clipPath(ctx, view, a, b, e, d);
          ctx.closePath();
          ctx.fill(); ctx.stroke();
        }
      }
      if (B) ctx.setTransform(bA, bB, bC, bD, bE, bF);
    }

    _quadGrow(ctx, cx, cy, x0, y0, x1, y1, x2, y2, x3, y3, gr) {
      let dx = x0 - cx, dy = y0 - cy, l = gr / (Math.sqrt(dx * dx + dy * dy) + 1e-6);
      ctx.moveTo(x0 + dx * l, y0 + dy * l);
      dx = x1 - cx; dy = y1 - cy; l = gr / (Math.sqrt(dx * dx + dy * dy) + 1e-6);
      ctx.lineTo(x1 + dx * l, y1 + dy * l);
      dx = x2 - cx; dy = y2 - cy; l = gr / (Math.sqrt(dx * dx + dy * dy) + 1e-6);
      ctx.lineTo(x2 + dx * l, y2 + dy * l);
      dx = x3 - cx; dy = y3 - cy; l = gr / (Math.sqrt(dx * dx + dy * dy) + 1e-6);
      ctx.lineTo(x3 + dx * l, y3 + dy * l);
      ctx.closePath();
    }

    _drawGradient(ctx, view, q) {
      const nx = this.nx, sx = this.sx, sy = this.sy, qa = this.qa, order = this.order;
      const cr = this.cr, cg = this.cg, cb = this.cb, smooth = view.flat !== true;
      for (let t = 0; t < q; t++) {
        const c = order[t];
        const i = c % (nx - 1), j = (c - i) / (nx - 1);
        const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1;
        // 左右（または上下）の色の違いが大きい面は、なめらかにつなぐ
        const lr = (cr[a] + cr[d]) * 127.5, lg = (cg[a] + cg[d]) * 127.5, lb = (cb[a] + cb[d]) * 127.5;
        const rr = (cr[b] + cr[e]) * 127.5, rg = (cg[b] + cg[e]) * 127.5, rb = (cb[b] + cb[e]) * 127.5;
        const tr = (cr[a] + cr[b]) * 127.5, tg = (cg[a] + cg[b]) * 127.5, tb = (cb[a] + cb[b]) * 127.5;
        const br = (cr[d] + cr[e]) * 127.5, bg = (cg[d] + cg[e]) * 127.5, bb = (cb[d] + cb[e]) * 127.5;
        const dh = Math.abs(lr - rr) + Math.abs(lg - rg) + Math.abs(lb - rb);
        const dv = Math.abs(tr - br) + Math.abs(tg - bg) + Math.abs(tb - bb);
        let col;
        if (!smooth || (dh < 7 && dv < 7)) {
          col = 'rgb(' + clamp255((lr + rr) * 0.5) + ',' + clamp255((lg + rg) * 0.5) + ',' + clamp255((lb + rb) * 0.5) + ')';
        } else if (dh * 2.5 >= dv) {
          col = ctx.createLinearGradient((sx[a] + sx[d]) * 0.5, (sy[a] + sy[d]) * 0.5, (sx[b] + sx[e]) * 0.5, (sy[b] + sy[e]) * 0.5);
          col.addColorStop(0, 'rgb(' + clamp255(lr) + ',' + clamp255(lg) + ',' + clamp255(lb) + ')');
          col.addColorStop(1, 'rgb(' + clamp255(rr) + ',' + clamp255(rg) + ',' + clamp255(rb) + ')');
        } else {
          col = ctx.createLinearGradient((sx[a] + sx[b]) * 0.5, (sy[a] + sy[b]) * 0.5, (sx[d] + sx[e]) * 0.5, (sy[d] + sy[e]) * 0.5);
          col.addColorStop(0, 'rgb(' + clamp255(tr) + ',' + clamp255(tg) + ',' + clamp255(tb) + ')');
          col.addColorStop(1, 'rgb(' + clamp255(br) + ',' + clamp255(bg) + ',' + clamp255(bb) + ')');
        }
        ctx.beginPath();
        if (qa[c] === 1) {
          ctx.moveTo(sx[a], sy[a]); ctx.lineTo(sx[b], sy[b]); ctx.lineTo(sx[e], sy[e]); ctx.lineTo(sx[d], sy[d]);
        } else {
          this._clipPath(ctx, view, a, b, e, d);
        }
        ctx.closePath();
        ctx.fillStyle = col; ctx.strokeStyle = col;
        ctx.fill(); ctx.stroke();
      }
    }

    // 液面で切り取った四角形を描く（ワールド座標で切ってから投影）
    _clipPath(ctx, view, a, b, e, d) {
      const p = this.p, clip = view.clip, P = this.poly, Q = this.poly2;
      const ids = [a, b, e, d];
      for (let s = 0; s < 4; s++) { const k = ids[s] * 3; P[s * 3] = p[k]; P[s * 3 + 1] = p[k + 1]; P[s * 3 + 2] = p[k + 2]; }
      let m = 0;
      for (let s = 0; s < 4; s++) {
        const s2 = (s + 1) % 4;
        const x1 = P[s * 3], y1 = P[s * 3 + 1], z1 = P[s * 3 + 2];
        const x2 = P[s2 * 3], y2 = P[s2 * 3 + 1], z2 = P[s2 * 3 + 2];
        const h1 = clip.y + clip.wob(x1, z1), h2 = clip.y + clip.wob(x2, z2);
        const in1 = y1 <= h1, in2 = y2 <= h2;
        if (in1) { Q[m * 3] = x1; Q[m * 3 + 1] = y1; Q[m * 3 + 2] = z1; m++; }
        if (in1 !== in2) {
          const t = (h1 - y1) / ((y2 - y1) - (h2 - h1));
          Q[m * 3] = x1 + (x2 - x1) * t; Q[m * 3 + 1] = y1 + (y2 - y1) * t; Q[m * 3 + 2] = z1 + (z2 - z1) * t; m++;
        }
      }
      const cx = view.cx, cy = view.cy, sn = view.sin, cs = view.cos, FF = view.F;
      for (let s = 0; s < m; s++) {
        const x = Q[s * 3], y = Q[s * 3 + 1], z = Q[s * 3 + 2];
        const dd = y * sn + z * cs, sc = FF / (FF + dd);
        const X = cx + x * sc, Y = cy + (y * cs - z * sn) * sc;
        if (s === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
      }
    }

    // 輪郭（影や布地の質感用）
    outline(ctx) {
      const nx = this.nx, ny = this.ny, sx = this.sx, sy = this.sy;
      ctx.moveTo(sx[0], sy[0]);
      for (let i = 1; i < nx; i++) ctx.lineTo(sx[i], sy[i]);
      for (let j = 1; j < ny; j++) ctx.lineTo(sx[j * nx + nx - 1], sy[j * nx + nx - 1]);
      for (let i = nx - 2; i >= 0; i--) ctx.lineTo(sx[(ny - 1) * nx + i], sy[(ny - 1) * nx + i]);
      for (let j = ny - 2; j > 0; j--) ctx.lineTo(sx[j * nx], sy[j * nx]);
      ctx.closePath();
    }

    bounds() {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let i = 0; i < this.n; i++) {
        const x = this.sx[i], y = this.sy[i];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      return [x0, y0, x1, y1];
    }
  }
  F.Cloth = Cloth;
})(window.F54);
