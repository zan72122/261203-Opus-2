// f59 砂鉄と磁石 — iron-sand simulation on a grid
//  m  : amount of sand per cell (1.0 = flat layer)
//  B  : magnetic field at the sand surface from a horseshoe magnet (two pole faces)
//  sand creeps toward strong field (∇|B|²), lines up along field lines at the climax,
//  avalanches when slopes are too steep (field lets it stand steeper), and slowly levels.
(function () {
  'use strict';
  const F = window.F59;
  const S = F.sand = {};

  S.init = function (W, D, NX) {
    S.W = W; S.D = D; S.NX = NX;
    S.NY = Math.max(16, Math.round(NX * D / W));
    S.cx = W / NX; S.cy = D / S.NY;
    const N = S.N = S.NX * S.NY;
    const f = () => new Float32Array(N);
    S.m = f(); S.vx = f(); S.vy = f();
    S.bx = f(); S.by = f(); S.bz = f(); S.E = f(); S.E2 = f();
    S.T = f(); S.R = f(); S.fx = f(); S.fy = f(); S.MB = f(); S.tmp = f();
    S.srcX = new Float32Array(14); S.srcY = new Float32Array(14); S.srcW = new Float32Array(14);
    S.rOn = false;
    let sum = 0;
    for (let j = 0; j < S.NY; j++) {
      for (let i = 0; i < NX; i++) {
        const x = (i + 0.5) * S.cx, y = (j + 0.5) * S.cy;
        const v = 1 + 0.03 * Math.sin(x * 8.3 + y * 3.1 + 0.7) + 0.026 * Math.sin(x * 3.9 - y * 9.7 + 1.9)
          + 0.014 * Math.sin(x * 15.1 + y * 12.3) + 0.01 * Math.sin(x * 31 - y * 23 + 2.2) + 0.008 * (Math.random() - 0.5);
        S.m[j * NX + i] = v; sum += v;
      }
    }
    const k = N / sum;
    for (let i = 0; i < N; i++) S.m[i] *= k;
    S.activity = 0; S.maxE = 0;
  };

  // ---- magnetic field at z=0 from the two pole faces at height zf ----
  S.field = function (mg) {
    const NX = S.NX, NY = S.NY, cx = S.cx, cy = S.cy;
    const bx = S.bx, by = S.by, bz = S.bz, E = S.E, E2 = S.E2;
    const zf = Math.max(0.006, mg.zf), zz = zf * zf + 0.00003;
    const K = mg.P * 0.0064;
    const a = mg.a, rr = mg.R * 0.7;
    const sx = S.srcX, sy = S.srcY, sw = S.srcW;
    const wc = 0.28, wr = (1 - wc) / 6;
    for (let p = 0; p < 2; p++) {
      const px = mg.x + (p ? a : -a), sg = p ? -1 : 1, o = p * 7;
      sx[o] = px; sy[o] = mg.y; sw[o] = sg * K * wc;
      for (let r = 0; r < 6; r++) {
        const th = r * Math.PI / 3 + 0.3;
        sx[o + 1 + r] = px + rr * Math.cos(th);
        sy[o + 1 + r] = mg.y + rr * Math.sin(th);
        sw[o + 1 + r] = sg * K * wr;
      }
    }
    const near2 = (mg.R * 5) * (mg.R * 5);
    const nX = sx[0], sX = sx[7], py = mg.y;
    let maxE = 0;
    for (let j = 0; j < NY; j++) {
      const y = (j + 0.5) * cy, dy = y - py, dy2 = dy * dy;
      let k = j * NX;
      for (let i = 0; i < NX; i++, k++) {
        const x = (i + 0.5) * cx;
        let Bx = 0, By = 0, Bz = 0;
        let dx = x - nX, d2 = dx * dx + dy2;
        if (d2 > near2) {
          const r2 = d2 + zz, inv = K / (r2 * Math.sqrt(r2));
          Bx += dx * inv; By += dy * inv; Bz -= zf * inv;
        } else {
          for (let q = 0; q < 7; q++) {
            const ex = x - sx[q], ey = y - sy[q], r2 = ex * ex + ey * ey + zz, inv = sw[q] / (r2 * Math.sqrt(r2));
            Bx += ex * inv; By += ey * inv; Bz -= zf * inv;
          }
        }
        dx = x - sX; d2 = dx * dx + dy2;
        if (d2 > near2) {
          const r2 = d2 + zz, inv = -K / (r2 * Math.sqrt(r2));
          Bx += dx * inv; By += dy * inv; Bz -= zf * inv;
        } else {
          for (let q = 7; q < 14; q++) {
            const ex = x - sx[q], ey = y - sy[q], r2 = ex * ex + ey * ey + zz, inv = sw[q] / (r2 * Math.sqrt(r2));
            Bx += ex * inv; By += ey * inv; Bz -= zf * inv;
          }
        }
        bx[k] = Bx; by[k] = By; bz[k] = Bz;
        const e2 = Bx * Bx + By * By + Bz * Bz;
        E2[k] = e2;
        const e = Math.sqrt(e2);
        E[k] = e;
        if (e > maxE) maxE = e;
      }
    }
    S.maxE = maxE;
  };

  // ---- mountain range along the magnet's axis (the strongest field path through both poles) ----
  //  a band of sand with peaks along it; the peaks rise and fall slowly ("波打つ山脈")
  S.ridges = function (mg, t) {
    const R = S.R;
    if (mg.align < 0.003) {
      if (S.rOn) { R.fill(0); S.rOn = false; }
      return;
    }
    S.rOn = true;
    const NX = S.NX, NY = S.NY, cx = S.cx, cy = S.cy;
    const L = mg.rangeL, W = mg.rangeW, brk = mg.brk || 0;
    const k = 2 * Math.PI / mg.rangeWave;
    for (let j = 0; j < NY; j++) {
      const y = (j + 0.5) * cy, dy = y - mg.y;
      let kk = j * NX;
      if (dy > 0.13 || dy < -0.13) { for (let i = 0; i < NX; i++) R[kk + i] = 0; continue; }
      for (let i = 0; i < NX; i++, kk++) {
        const x = (i + 0.5) * cx, dx = x - mg.x;
        const ax = dx < 0 ? -dx : dx;
        if (ax > L) { R[kk] = 0; continue; }
        const yc = 0.011 * Math.sin(dx * 17 + 0.8) * (ax / L);
        const w = W * (1 + 0.3 * Math.cos(dx * 29 + 1.3));
        const q = (dy - yc) / w;
        const band = Math.exp(-q * q);
        let crest = 0.5 + 0.5 * Math.cos(dx * k - t * 0.55);
        crest = 0.3 + 0.7 * crest * crest;   // peaks and saddles
        let f = (L - ax) / 0.1; f = f > 1 ? 1 : f * f * (3 - 2 * f);
        // a weak result: the range breaks into short pieces
        if (brk > 0) { const g = 0.5 + 0.5 * Math.sin(dx * 38 + 1.7); f *= 1 - brk * g * g * g; }
        R[kk] = band * crest * f;
      }
    }
  };

  // ---- sand velocity (cells / second) ----
  S.velocity = function (mg) {
    const NX = S.NX, NY = S.NY, E2 = S.E2, E = S.E, vx = S.vx, vy = S.vy, m = S.m, R = S.R;
    const i2x = 1 / (2 * S.cx), i2y = 1 / (2 * S.cy);
    const vmax = mg.vmax, G0 = mg.G0, Gh = mg.Gh;
    const al = S.rOn ? mg.align * mg.alignV : 0;
    const rep = mg.sign < 0 && mg.repel > 0.01;
    const repR = mg.repR || 0.05, repV = (mg.repV || 0) * mg.repel;
    const sx0 = mg.x - mg.a, sx1 = mg.x + mg.a, my = mg.y;
    FL = rep ? 0.1 : 0.32;
    let act = 0;
    vx.fill(0); vy.fill(0);
    for (let j = 1; j < NY - 1; j++) {
      let k = j * NX + 1;
      for (let i = 1; i < NX - 1; i++, k++) {
        let ux = 0, uy = 0;
        if (rep) {
          // blue side: the sand runs away from under the magnet (one oval pond, never two "eyes")
          const x = (i + 0.5) * S.cx, y = (j + 0.5) * S.cy;
          const qx = x < sx0 ? sx0 : (x > sx1 ? sx1 : x);
          const dx = x - qx, dy = y - my, d = Math.sqrt(dx * dx + dy * dy) + 1e-6;
          if (d < repR * 1.25) {
            let f = d < repR * 0.55 ? 1 : 1 - (d - repR * 0.55) / (repR * 0.7);
            if (f > 0) { f *= repV / d; ux = dx * f; uy = dy * f; }
          }
        } else {
          const gx = (E2[k + 1] - E2[k - 1]) * i2x, gy = (E2[k + NX] - E2[k - NX]) * i2y;
          const G = Math.sqrt(gx * gx + gy * gy);
          if (G > G0) {
            const s = vmax * (G - G0) / ((G - G0 + Gh) * G);
            ux = gx * s; uy = gy * s;
          }
        }
        if (al > 0) {
          const e = E[k] * 1.4;
          const st = al * (e > 1 ? 1 : e);
          ux += (R[k + 1] - R[k - 1]) * st;
          uy += (R[k + NX] - R[k - NX]) * st;
        }
        const mm = m[k];
        if (mm > 2.2) { const c = mm > 3.6 ? 0 : 1 - (mm - 2.2) / 1.4; ux *= c; uy *= c; }
        vx[k] = ux; vy[k] = uy;
        act += Math.sqrt(ux * ux + uy * uy) * (mm < 2 ? mm : 2);
      }
    }
    S.activity = act / S.N;
  };

  S.apply = function () {
    const NX = S.NX, NY = S.NY, m = S.m, fx = S.fx, fy = S.fy;
    for (let j = 0; j < NY; j++) {
      let k = j * NX;
      for (let i = 0; i < NX; i++, k++) {
        let d = fx[k] + fy[k];
        if (i > 0) d -= fx[k - 1];
        if (j > 0) d -= fy[k - NX];
        m[k] -= d;
      }
    }
  };

  // movable part of a cell's sand: the bottom ~0.3 stays put, so the tray is never scraped bare
  let FL = 0.32;
  function mob(m) {
    if (m <= FL) return 0;
    if (m < FL + 0.4) { const t = (m - FL) / 0.4; return m * t * t; }
    return m;
  }

  // upwind, mass-conserving advection
  S.advect = function (h) {
    const NX = S.NX, NY = S.NY, m = S.m, vx = S.vx, vy = S.vy, fx = S.fx, fy = S.fy;
    for (let j = 0; j < NY; j++) {
      let k = j * NX;
      for (let i = 0; i < NX - 1; i++, k++) {
        const u = (vx[k] + vx[k + 1]) * 0.5 * h;
        fx[k] = u > 0 ? u * mob(m[k]) : u * mob(m[k + 1]);
      }
      fx[k] = 0;
    }
    for (let j = 0; j < NY - 1; j++) {
      let k = j * NX;
      for (let i = 0; i < NX; i++, k++) {
        const u = (vy[k] + vy[k + NX]) * 0.5 * h;
        fy[k] = u > 0 ? u * mob(m[k]) : u * mob(m[k + NX]);
      }
    }
    const kl = (NY - 1) * NX;
    for (let i = 0; i < NX; i++) fy[kl + i] = 0;
    S.apply();
  };

  // avalanches (angle of repose, steeper where the field holds the grains) + gentle levelling
  S.relax = function (mg) {
    const NX = S.NX, NY = S.NY, m = S.m, E = S.E, fx = S.fx, fy = S.fy;
    const c0 = mg.c0, c1 = mg.c1, cmax = mg.cmax, ka = 0.13, Dl = mg.level;
    for (let j = 0; j < NY; j++) {
      let k = j * NX;
      for (let i = 0; i < NX - 1; i++, k++) {
        const d = m[k] - m[k + 1];
        const e = E[k] < E[k + 1] ? E[k] : E[k + 1];
        let c = c0 + c1 * e; if (c > cmax) c = cmax;
        const ad = d < 0 ? -d : d;
        let f = ad > c ? ka * (ad - c) * (d < 0 ? -1 : 1) : 0;
        const ef = e * 1.6;
        f += Dl * (1 - (ef > 1 ? 1 : ef)) * d;
        fx[k] = f;
      }
      fx[k] = 0;
    }
    for (let j = 0; j < NY - 1; j++) {
      let k = j * NX;
      for (let i = 0; i < NX; i++, k++) {
        const d = m[k] - m[k + NX];
        const e = E[k] < E[k + NX] ? E[k] : E[k + NX];
        let c = c0 + c1 * e; if (c > cmax) c = cmax;
        const ad = d < 0 ? -d : d;
        let f = ad > c ? ka * (ad - c) * (d < 0 ? -1 : 1) : 0;
        const ef = e * 1.6;
        f += Dl * (1 - (ef > 1 ? 1 : ef)) * d;
        fy[k] = f;
      }
    }
    const kl = (NY - 1) * NX;
    for (let i = 0; i < NX; i++) fy[kl + i] = 0;
    S.apply();
  };

  // relax toward the mean layer (mass conserving because the mean is exactly 1)
  S.mean = function () {
    const m = S.m, N = S.N;
    let sum = 0;
    for (let k = 0; k < N; k++) sum += m[k];
    return sum / N;
  };
  S.settle = function (rate) {
    const m = S.m, N = S.N;
    if (rate > 0.5) rate = 0.5;
    const mu = S.mean();
    for (let k = 0; k < N; k++) m[k] += (mu - m[k]) * rate;
  };

  // ================= local sand operations used by the play (all mass conserving) =================
  // iterate the cells within radius r of (x, y): fn(k, d, x, y)
  function each(x, y, r, fn) {
    const NX = S.NX, NY = S.NY, cx = S.cx, cy = S.cy;
    let i0 = Math.floor((x - r) / cx - 0.5), i1 = Math.ceil((x + r) / cx - 0.5);
    let j0 = Math.floor((y - r) / cy - 0.5), j1 = Math.ceil((y + r) / cy - 0.5);
    if (i0 < 0) i0 = 0; if (j0 < 0) j0 = 0; if (i1 > NX - 1) i1 = NX - 1; if (j1 > NY - 1) j1 = NY - 1;
    const r2 = r * r;
    for (let j = j0; j <= j1; j++) {
      const yy = (j + 0.5) * cy, dy = yy - y;
      for (let i = i0; i <= i1; i++) {
        const xx = (i + 0.5) * cx, dx = xx - x, d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        fn(j * NX + i, Math.sqrt(d2), xx, yy);
      }
    }
  }
  S.each = each;
  // add `amount` (in cell units) as a smooth round bump
  S.addDisc = function (x, y, r, amount) {
    if (amount <= 0) return;
    let wsum = 0;
    each(x, y, r, (k, d) => { const w = 1 - d / r; wsum += w * w; });
    if (wsum <= 0) {
      const i = Math.max(0, Math.min(S.NX - 1, (x / S.cx) | 0)), j = Math.max(0, Math.min(S.NY - 1, (y / S.cy) | 0));
      S.m[j * S.NX + i] += amount; return;
    }
    const m = S.m, f = amount / wsum;
    each(x, y, r, (k, d) => { const w = 1 - d / r; m[k] += f * w * w; });
  };
  // take sand away near the segment (x0..x1, y) leaving `keep`; returns the amount taken
  S.takeSeg = function (x0, x1, y, r, keep, frac) {
    const m = S.m;
    let got = 0;
    const xc = (x0 + x1) / 2, rr = r + (x1 - x0) / 2;
    each(xc, y, rr, (k, d, xx, yy) => {
      const qx = xx < x0 ? x0 : (xx > x1 ? x1 : xx);
      const e = Math.hypot(xx - qx, yy - y);
      if (e > r) return;
      let w = 1 - e / r; w = Math.sqrt(w);
      const a = Math.max(0, m[k] - keep) * frac * w;
      m[k] -= a; got += a;
    });
    return got;
  };
  // the poles drag their heap along: sand in a disc at (x0,y0) moves by (dx,dy)
  S.carry = function (x0, y0, dx, dy, r, frac, floor) {
    const m = S.m, NX = S.NX, NY = S.NY, cx = S.cx, cy = S.cy;
    each(x0, y0, r, (k, d, xx, yy) => {
      let w = 1 - d / r; w = w * (2 - w);
      const a = Math.max(0, m[k] - floor) * frac * w;
      if (a <= 0) return;
      let gx = (xx + dx) / cx - 0.5, gy = (yy + dy) / cy - 0.5;
      gx = gx < 0 ? 0 : (gx > NX - 1.001 ? NX - 1.001 : gx);
      gy = gy < 0 ? 0 : (gy > NY - 1.001 ? NY - 1.001 : gy);
      const i = gx | 0, j = gy | 0, fx = gx - i, fy = gy - j, q = j * NX + i;
      m[k] -= a;
      m[q] += a * (1 - fx) * (1 - fy); m[q + 1] += a * fx * (1 - fy);
      m[q + NX] += a * (1 - fx) * fy; m[q + NX + 1] += a * fx * fy;
    });
  };
  // a little "footprint": the sand of a ring gathers into a sharp mound. returns the mound's peak
  S.footprint = function (x, y, r, frac) {
    const m = S.m;
    let got = 0, peak = 0;
    each(x, y, r * 1.7, (k, d) => {
      if (d < r * 0.55) return;
      const w = d < r ? 1 : 1 - (d - r) / (r * 0.7);
      const a = Math.max(0, m[k] - 0.22) * frac * w;
      m[k] -= a; got += a;
    });
    let wsum = 0;
    const rc = r * 0.75;
    each(x, y, rc, (k, d) => { const w = 1 - d / rc; wsum += w * w; });
    if (wsum > 0) each(x, y, rc, (k, d) => { const w = 1 - d / rc; m[k] += got * w * w / wsum; if (m[k] > peak) peak = m[k]; });
    else S.addDisc(x, y, r, got);
    return peak;
  };
  S.avg = function (x, y, r) {
    let a = 0, n = 0;
    each(x, y, r, (k) => { a += S.m[k]; n++; });
    return n ? a / n : 1;
  };
  S.peak = function (x, y, r) {
    let p = 0;
    each(x, y, r, (k) => { if (S.m[k] > p) p = S.m[k]; });
    return p;
  };
  // a mound that got too tall tips over to one side
  S.topple = function (x, y, r, ang) {
    const got = S.takeSeg(x, x, y, r, 0.6, 0.6);
    const dx = Math.cos(ang), dy = Math.sin(ang);
    S.addDisc(x + dx * r * 1.3, y + dy * r * 1.3, r * 1.3, got * 0.6);
    S.addDisc(x + dx * r * 2.6, y + dy * r * 2.6, r * 1.1, got * 0.4);
  };
  // shaking the tray: slopes relax a bit everywhere (mass conserving diffusion)
  S.knock = function (k1, passes) {
    const NX = S.NX, NY = S.NY, m = S.m, fx = S.fx, fy = S.fy;
    for (let p = 0; p < passes; p++) {
      for (let j = 0; j < NY; j++) {
        let k = j * NX;
        for (let i = 0; i < NX - 1; i++, k++) fx[k] = (m[k] - m[k + 1]) * k1;
        fx[k] = 0;
      }
      for (let j = 0; j < NY - 1; j++) {
        let k = j * NX;
        for (let i = 0; i < NX; i++, k++) fy[k] = (m[k] - m[k + NX]) * k1;
      }
      const kl = (NY - 1) * NX;
      for (let i = 0; i < NX; i++) fy[kl + i] = 0;
      S.apply();
    }
  };
  // add a zero-mean pattern in a disc, keeping every cell above `lo`, then put the difference back
  function addPattern(x, y, r, fn, lo) {
    const m = S.m;
    let added = 0, n = 0;
    each(x, y, r, (k, d, xx, yy) => {
      const v = fn(d, Math.atan2(yy - y, xx - x));
      let nv = m[k] + v; if (nv < lo) nv = lo;
      added += nv - m[k]; m[k] = nv; n++;
    });
    if (n > 0 && added !== 0) {
      // spread the correction in proportion to the sand that is there
      let tot = 0;
      each(x, y, r, (k) => { tot += m[k]; });
      const f = 1 - added / tot;
      each(x, y, r, (k) => { m[k] *= f; });
    }
  }
  // concentric ripples ("さざなみ") from a point
  S.ripple = function (x, y, rmax, wl, amp) {
    const k = Math.PI * 2 / wl;
    addPattern(x, y, rmax, (d) => {
      const env = Math.min(1, d / 0.04) * (1 - d / rmax);
      return amp * env * Math.sin(d * k);
    }, 0.25);
  };
  // fireworks: the standing sand fell outward in rays
  S.rays = function (x, y, r0, r1, n, amp, rot) {
    addPattern(x, y, r1, (d, a) => {
      if (d < r0) return -amp * 0.4 * (1 - d / r0);
      const c = 0.5 + 0.5 * Math.cos((a + rot) * n);
      const env = Math.sin(Math.PI * (d - r0) / (r1 - r0));
      return amp * env * (c * c * c * c - 0.27);
    }, 0.2);
  };
  // a swirl imprinted by the spinning magnet
  S.swirl = function (x, y, r, amp, arms) {
    addPattern(x, y, r, (d, a) => {
      const env = Math.min(1, d / 0.03) * (1 - d / r);
      return amp * env * Math.sin(a * arms + d * 70);
    }, 0.2);
  };
  // roughness (how far from flat) around a point, optionally only in a ring r0..r
  S.rough = function (x, y, r, r0) {
    let s1 = 0, s2 = 0, n = 0;
    r0 = r0 || 0;
    each(x, y, r, (k, d) => { if (d < r0) return; const v = S.m[k]; s1 += v; s2 += v * v; n++; });
    if (!n) return 0;
    const mu = s1 / n;
    return Math.sqrt(Math.max(0, s2 / n - mu * mu));
  };

  // ---- spike target length (world units) per cell ----
  // box-blurred mass: a spike stands on the heap it grows out of, so a narrow heap still
  // carries a band of spikes on both sides (the heap's volume lives in the spikes)
  function blurMass(r) {
    const NX = S.NX, NY = S.NY, m = S.m, tmp = S.tmp, out = S.MB, inv = 1 / (2 * r + 1);
    for (let j = 0; j < NY; j++) {
      const o = j * NX;
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += m[o + (i < 0 ? 0 : i)];
      for (let i = 0; i < NX; i++) {
        tmp[o + i] = acc * inv;
        const ia = i + r + 1, ir = i - r;
        acc += m[o + (ia > NX - 1 ? NX - 1 : ia)] - m[o + (ir < 0 ? 0 : ir)];
      }
    }
    for (let i = 0; i < NX; i++) {
      let acc = 0;
      for (let j = -r; j <= r; j++) acc += tmp[(j < 0 ? 0 : j) * NX + i];
      for (let j = 0; j < NY; j++) {
        out[j * NX + i] = acc * inv;
        const ja = j + r + 1, jr = j - r;
        acc += tmp[(ja > NY - 1 ? NY - 1 : ja) * NX + i] - tmp[(jr < 0 ? 0 : jr) * NX + i];
      }
    }
  }

  S.target = function (mg) {
    blurMass(3);
    const NX = S.NX, NY = S.NY, cx = S.cx, cy = S.cy, E = S.E, m = S.m, T = S.T, R = S.R, MB = S.MB;
    const far = mg.far, farR = mg.farR, gain = mg.gain;
    const al = S.rOn ? mg.align : 0;
    const a = mg.a, nX = mg.x - a, sX = mg.x + a, py = mg.y, zf = mg.zf;
    const fl = mg.flower || 0, fR = mg.flowerR || 0.1, fN = mg.flowerN || 8, fRot = mg.flowerRot || 0;
    const fx0 = mg.x - a * 0.8, fx1 = mg.x + a * 0.8;
    for (let j = 0; j < NY; j++) {
      const y = (j + 0.5) * cy, dy = y - py, dy2 = dy * dy;
      let k = j * NX;
      for (let i = 0; i < NX; i++, k++) {
        const x = (i + 0.5) * cx;
        let e = E[k];
        if (far > 0) {
          const dx = x - mg.x, r2 = dx * dx + dy2;
          if (r2 < 0.3) {
            const r = Math.sqrt(r2);
            if (r < farR) {
              const edge = farR - r;
              const w = edge > 0.06 ? 1 : edge / 0.06;
              e += far * 1.5 * w * Math.exp(-r2 * 12);
            }
          }
        }
        let s = (e - 0.2) / 1.25; s = s < 0 ? 0 : (s > 1 ? 1 : s); s = s * s * (3 - 2 * s);
        const mb = MB[k] > m[k] ? MB[k] : m[k];
        let mt = (mb - 0.35) / 1.0; mt = mt < 0 ? 0 : (mt > 1.5 ? 1.5 : mt);
        // the range stands even where its heap is thin (the sand is up in the spikes)
        if (al > 0) { const fl = 0.8 * al * R[k]; if (mt < fl) mt = fl; }
        let tl = gain * s * mt;
        // soft ceiling; along the mountain range the ceiling itself rises and falls → wavy crest line
        let Tm = 0.052;
        if (al > 0) { const r = R[k]; tl *= 1 - 0.5 * al + 1.3 * al * r; Tm += al * (0.05 * r - 0.008); }
        if (fl > 0) {
          // blue "flower": petals of spikes standing on the pond's rim
          const qx = x < fx0 ? fx0 : (x > fx1 ? fx1 : x);
          const ex = x - qx, d = Math.sqrt(ex * ex + dy2);
          const q = (d - fR) / 0.03;
          if (q > -2.5 && q < 2.5) {
            let pe = 0.5 + 0.5 * Math.cos(Math.atan2(dy, x - mg.x) * fN + fRot);
            pe = pe * pe;
            const v = fl * Math.exp(-q * q) * (0.08 + 0.92 * pe) * 0.11;
            if (v > tl) tl = v;
            Tm += 0.07 * fl * pe;
          }
        }
        tl = Tm * (1 - Math.exp(-tl / Tm));
        const dN = (x - nX) * (x - nX) + dy2, dS = (x - sX) * (x - sX) + dy2;
        const cap = 0.8 * zf + 0.9 * Math.sqrt(dN < dS ? dN : dS);
        if (tl > cap && fl <= 0) tl = cap;
        T[k] = tl;
      }
    }
    // something iron hidden under the sand makes the spikes above it stand up ("ツンツン")
    const H = mg.hints;
    if (H && H.length) {
      for (let h = 0; h < H.length; h++) {
        const hp = H[h];
        if (hp.amp < 0.01) continue;
        each(hp.x, hp.y, 0.045, (k, d) => {
          const v = hp.amp * 0.026 * Math.exp(-(d * d) / (0.018 * 0.018));
          if (v > T[k]) T[k] = v;
        });
      }
    }
  };

  S.sampleM = function (x, y) {
    let gx = x / S.cx - 0.5, gy = y / S.cy - 0.5;
    gx = gx < 0 ? 0 : (gx > S.NX - 1.001 ? S.NX - 1.001 : gx);
    gy = gy < 0 ? 0 : (gy > S.NY - 1.001 ? S.NY - 1.001 : gy);
    const i = gx | 0, j = gy | 0, fx = gx - i, fy = gy - j, k = j * S.NX + i, m = S.m;
    return (m[k] * (1 - fx) + m[k + 1] * fx) * (1 - fy) + (m[k + S.NX] * (1 - fx) + m[k + S.NX + 1] * fx) * fy;
  };
  S.sampleE = function (x, y) {
    let gx = x / S.cx - 0.5, gy = y / S.cy - 0.5;
    gx = gx < 0 ? 0 : (gx > S.NX - 1.001 ? S.NX - 1.001 : gx);
    gy = gy < 0 ? 0 : (gy > S.NY - 1.001 ? S.NY - 1.001 : gy);
    const i = gx | 0, j = gy | 0, fx = gx - i, fy = gy - j, k = j * S.NX + i, E = S.E;
    return (E[k] * (1 - fx) + E[k + 1] * fx) * (1 - fy) + (E[k + S.NX] * (1 - fx) + E[k + S.NX + 1] * fx) * fy;
  };
})();
