// f59 砂鉄と磁石 — per-frame rendering
(function () {
  'use strict';
  const F = window.F59, V = F.view, S = F.sand, A = F.art;
  const R = F.render = {};
  const clamp = F.clamp;

  const MAXREC = 8000;
  const HAIR_PX = 7;          // shorter spikes are drawn as batched strokes
  const CROWN_N = 22;         // spikes in each pole cluster (16 ring + 6 inner)

  R.init = function (cv, dpr, quality) {
    R.cv = cv; R.dpr = dpr;
    R.ctx = cv.main.getContext('2d');
    R.tctx = cv.top.getContext('2d');
    R.cw = cv.main.width; R.ch = cv.main.height;
    // ---- low-res sand buffer + screen→sand lookup table ----
    const bs = R.bs = quality > 1 ? 2.5 : 3;
    const bw = R.bw = Math.ceil(V.cssW / bs), bh = R.bh = Math.ceil(V.cssH / bs);
    R.buf = A.mk(bw, bh);
    R.bctx = R.buf.getContext('2d');
    R.img = R.bctx.createImageData(bw, bh);
    R.d32 = new Uint32Array(R.img.data.buffer);
    const NP = bw * bh;
    R.lk = new Int32Array(NP); R.lfx = new Float32Array(NP); R.lfy = new Float32Array(NP);
    R.nz = new Float32Array(NP); R.fs = new Float32Array(NP);
    // only scan rows/cols that can contain the tray
    let jmin = bh, jmax = 0;
    for (let j = 0; j < bh; j++) {
      for (let i = 0; i < bw; i++) {
        const p = j * bw + i;
        V.unproj((i + 0.5) * bs, (j + 0.5) * bs, V.t0);
        const x = V.wx, y = V.wy;
        if (x < -0.03 || x > V.W + 0.03 || y < -0.03 || y > V.D + 0.03) { R.lk[p] = -1; continue; }
        if (j < jmin) jmin = j; if (j > jmax) jmax = j;
        let gx = x / S.cx - 0.5, gy = y / S.cy - 0.5;
        gx = clamp(gx, 0, S.NX - 1.001); gy = clamp(gy, 0, S.NY - 1.001);
        const i0 = gx | 0, j0 = gy | 0;
        R.lk[p] = j0 * S.NX + i0; R.lfx[p] = gx - i0; R.lfy[p] = gy - j0;
        R.nz[p] = Math.random();
        const dw = Math.min(x, V.W - x, y, V.D - y);
        R.fs[p] = 0.80 + 0.20 * F.smooth(-0.005, 0.06, dw);
      }
    }
    R.jmin = jmin; R.jmax = jmax;
    R.CL = new Float32Array(S.N);
    R.floor = V.rrPts(0, 0, V.W, V.D, V.cornerR, V.t0, 12);
    R.grain = R.ctx.createPattern(A.grainTile, 'repeat');
    // ---- needle anchors (jittered hex grid, sorted far → near) ----
    const sp = quality > 1 ? 0.0124 : (quality > 0 ? 0.014 : 0.0162), dyRow = sp * 0.866, pts = [];
    for (let r = 0; ; r++) {
      const y = V.D - (r + 0.5) * dyRow;
      if (y < 0) break;
      const off = (r & 1) ? sp * 0.5 : 0;
      for (let x = sp * 0.5 + off; x < V.W; x += sp) {
        const jx = x + (Math.random() - 0.5) * sp * 0.65, jy = y + (Math.random() - 0.5) * dyRow * 0.6;
        if (!V.inside(jx, jy, 0.007)) continue;
        pts.push([jx, jy]);
      }
    }
    pts.sort((p, q) => q[1] - p[1]);
    const n = R.nA = pts.length;
    const fa = () => new Float32Array(n);
    R.ax = fa(); R.ay = fa(); R.ak = new Int32Array(n);
    R.w0 = fa(); R.w1 = fa(); R.w2 = fa(); R.w3 = fa();
    R.len = fa(); R.dX = fa(); R.dY = fa(); R.dZ = fa(); R.fall = fa(); R.fdx = fa(); R.fdy = fa();
    R.r1 = fa(); R.r2 = fa(); R.r3 = fa(); R.vr = new Uint8Array(n);
    for (let a = 0; a < n; a++) {
      const x = pts[a][0], y = pts[a][1];
      R.ax[a] = x; R.ay[a] = y;
      let gx = clamp(x / S.cx - 0.5, 0, S.NX - 1.001), gy = clamp(y / S.cy - 0.5, 0, S.NY - 1.001);
      const i0 = gx | 0, j0 = gy | 0, fx = gx - i0, fy = gy - j0;
      R.ak[a] = j0 * S.NX + i0;
      R.w0[a] = (1 - fx) * (1 - fy); R.w1[a] = fx * (1 - fy); R.w2[a] = (1 - fx) * fy; R.w3[a] = fx * fy;
      R.dZ[a] = 1;
      const ang = Math.random() * Math.PI * 2;
      R.fdx[a] = Math.cos(ang) * 0.95; R.fdy[a] = Math.sin(ang) * 0.95;
      R.r1[a] = Math.random(); R.r2[a] = Math.random(); R.r3[a] = Math.random();
      R.vr[a] = (Math.random() * A.needles.length) | 0;
    }
    // ---- pole clusters (crowns) ----
    R.crowns = [0, 1].map(() => {
      const c = { x: -1, y: -1, vx: 0, vy: 0, len: new Float32Array(CROWN_N), fall: new Float32Array(CROWN_N),
        ang: new Float32Array(CROWN_N), rad: new Float32Array(CROWN_N), r1: new Float32Array(CROWN_N),
        fdx: new Float32Array(CROWN_N), fdy: new Float32Array(CROWN_N), vr: new Uint8Array(CROWN_N) };
      for (let i = 0; i < CROWN_N; i++) {
        if (i < 16) { c.ang[i] = i / 16 * Math.PI * 2 + (Math.random() - 0.5) * 0.12; c.rad[i] = 0.95 + Math.random() * 0.1; }
        else { c.ang[i] = (i - 16) / 6 * Math.PI * 2 + Math.random(); c.rad[i] = i === 16 ? 0 : 0.3 + Math.random() * 0.25; }
        c.r1[i] = Math.random();
        const fa2 = c.ang[i] + (Math.random() - 0.5);
        c.fdx[i] = Math.cos(fa2); c.fdy[i] = Math.sin(fa2);
        c.vr[i] = (Math.random() * A.needles.length) | 0;
      }
      return c;
    });
    // ---- draw records ----
    R.rBX = new Float32Array(MAXREC); R.rBY = new Float32Array(MAXREC);
    R.rTX = new Float32Array(MAXREC); R.rTY = new Float32Array(MAXREC);
    R.rW = new Float32Array(MAXREC); R.rV = new Uint8Array(MAXREC);
    R.keys = new Float64Array(MAXREC);
    R.hair = new Float32Array(MAXREC * 4 * 2);
    // ---- glints ----
    R.gl = { n: 0, x: new Float32Array(160), y: new Float32Array(160), life: new Float32Array(160), max: new Float32Array(160), sz: new Float32Array(160) };
    R.stats = { sprites: 0, hairs: 0, drawn: true };
    R.pm = new Float32Array(S.N); R.pt = new Float32Array(S.N); R.force = true; R.glWas = false;
  };

  // ---------------- sand surface shading ----------------
  function shadeCells(mg) {
    const NX = S.NX, NY = S.NY, m = S.m, T = S.T, CL = R.CL;
    const hs = V.t0 * 2.4;
    const ix = hs / (2 * S.cx), iy = hs / (2 * S.cy);
    const Lx = V.L[0], Ly = V.L[1], Lz = V.L[2];
    let hx = Lx, hy = Ly - Math.cos(V.EL), hz = Lz + Math.sin(V.EL);
    const hl = Math.hypot(hx, hy, hz); hx /= hl; hy /= hl; hz /= hl;
    for (let j = 0; j < NY; j++) {
      const jm = j > 0 ? -NX : 0, jp = j < NY - 1 ? NX : 0;
      let k = j * NX;
      for (let i = 0; i < NX; i++, k++) {
        const im = i > 0 ? -1 : 0, ip = i < NX - 1 ? 1 : 0;
        const gx = (m[k + ip] - m[k + im]) * ix * (ip - im === 2 ? 1 : 2);
        const gy = (m[k + jp] - m[k + jm]) * iy * (jp - jm === 2 * NX ? 1 : 2);
        const nz = 1 / Math.sqrt(1 + gx * gx + gy * gy), nx = -gx * nz, ny = -gy * nz;
        let dif = nx * Lx + ny * Ly + nz * Lz; if (dif < 0) dif = 0;
        let sp = nx * hx + ny * hy + nz * hz; if (sp < 0) sp = 0;
        sp = sp * sp; sp = sp * sp; sp = sp * sp; sp = sp * sp; // ^16
        let fur = T[k] * 55; if (fur > 1) fur = 1;
        let L = 15 + 46 * dif + 70 * sp * (1 - 0.6 * fur);
        L *= 1 - 0.32 * fur;
        CL[k] = L;
      }
    }
  }

  function drawSandBuffer() {
    const d32 = R.d32, lk = R.lk, lfx = R.lfx, lfy = R.lfy, nz = R.nz, fs = R.fs, m = S.m, CL = R.CL, NX = S.NX;
    const bw = R.bw;
    const p0 = R.jmin * bw, p1 = (R.jmax + 1) * bw;
    for (let p = p0; p < p1; p++) {
      const k = lk[p];
      if (k < 0) { d32[p] = 0; continue; }
      const fx = lfx[p], fy = lfy[p];
      const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
      const k2 = k + NX;
      const mm = m[k] * w0 + m[k + 1] * w1 + m[k2] * w2 + m[k2 + 1] * w3;
      const L = CL[k] * w0 + CL[k + 1] * w1 + CL[k2] * w2 + CL[k2 + 1] * w3;
      let cov = (mm - 0.06 + 0.07 * (nz[p] - 0.5)) * 2.1;
      cov = cov < 0 ? 0 : (cov > 1 ? 1 : cov);
      cov = cov * (2 - cov);
      const f = fs[p];
      const tr = 226 * f, tg = 229 * f, tb = 233 * f;
      const r = tr + (L * 0.95 - tr) * cov;
      const g = tg + (L * 0.97 - tg) * cov;
      const b = tb + (L * 1.04 - tb) * cov;
      d32[p] = 0xff000000 | ((b | 0) << 16) | ((g | 0) << 8) | (r | 0);
    }
    R.bctx.putImageData(R.img, 0, 0, 0, R.jmin, bw, R.jmax - R.jmin + 1);
  }

  // ---------------- spikes ----------------
  let nRec = 0, nHair = 0;
  function pushSprite(bx, by, tx, ty, w, v, depth) {
    if (nRec >= MAXREC) return;
    R.rBX[nRec] = bx; R.rBY[nRec] = by; R.rTX[nRec] = tx; R.rTY[nRec] = ty; R.rW[nRec] = w; R.rV[nRec] = v;
    R.keys[nRec] = Math.floor((10 - depth) * 10000) * 8192 + nRec;
    nRec++;
  }
  function pushHair(bx, by, tx, ty) {
    if (nHair >= MAXREC * 2) return;
    const o = nHair * 4;
    R.hair[o] = bx; R.hair[o + 1] = by; R.hair[o + 2] = tx; R.hair[o + 3] = ty;
    nHair++;
  }
  function emit(x, y, zb, ex, ey, ez, L, v, wf, depth) {
    V.proj(x, y, zb);
    const bx = V.px, by = V.py, ps = V.ps;
    V.proj(x + ex * L, y + ey * L, zb + ez * L);
    const tx = V.px, ty = V.py;
    const dx = tx - bx, dy = ty - by;
    const pl = dx * dx + dy * dy;
    if (pl < 4) return;
    if (pl < HAIR_PX * HAIR_PX) { pushHair(bx, by, tx, ty); return; }
    let w = L * wf * ps; if (w < 2) w = 2;
    pushSprite(bx, by, tx, ty, w, v, depth);
  }

  function updateAnchors(dt, t, mg, st) {
    const n = R.nA, T = S.T, bxA = S.bx, byA = S.by, bzA = S.bz, m = S.m, NX = S.NX, t0 = V.t0;
    const ax = R.ax, ay = R.ay, ak = R.ak, w0 = R.w0, w1 = R.w1, w2 = R.w2, w3 = R.w3;
    const len = R.len, dX = R.dX, dY = R.dY, dZ = R.dZ, fall = R.fall, fdx = R.fdx, fdy = R.fdy;
    const r1 = R.r1, r2 = R.r2, r3 = R.r3, vr = R.vr;
    const sm = Math.min(1, dt * 7);
    const agit = st.agit;
    const ca = st.crownAmt, Rc = st.crownR;
    const c0 = R.crowns[0], c1 = R.crowns[1];
    const rise = 0.6 + 1.6 * st.climax;
    const wf = 0.27 + 0.05 * st.climax;   // climax spikes are fatter clumps
    for (let a = 0; a < n; a++) {
      const k = ak[a], k2 = k + NX;
      const W0 = w0[a], W1 = w1[a], W2 = w2[a], W3 = w3[a];
      let tgt = (T[k] * W0 + T[k + 1] * W1 + T[k2] * W2 + T[k2 + 1] * W3) * (0.65 + 0.7 * r1[a]);
      const x = ax[a], y = ay[a];
      if (ca > 0.01 && tgt > 0) {
        let ddx = x - c0.x, ddy = y - c0.y, d2 = ddx * ddx + ddy * ddy;
        ddx = x - c1.x; ddy = y - c1.y; const d3 = ddx * ddx + ddy * ddy;
        const d = Math.sqrt(d2 < d3 ? d2 : d3);
        const sm2 = F.smooth(Rc * 0.75, Rc * 1.35, d);
        tgt *= 1 - ca * (1 - sm2);
      }
      let L = len[a];
      if (tgt > L) L += (tgt - L) * Math.min(1, dt * (2.5 + 6 * r2[a]) * rise);
      else L += (tgt - L) * Math.min(1, dt * (2.2 + 3 * r2[a]));
      let fl = fall[a];
      if (tgt < L * 0.55 && L > 0.003) { fl += dt * (1.5 + 2.5 * r3[a]); if (fl > 1) fl = 1; }
      else if (fl > 0) { fl -= dt * 2.2; if (fl < 0) fl = 0; }
      len[a] = L; fall[a] = fl;
      if (L < 0.0012) { if (L < 0.0004) { dX[a] = 0; dY[a] = 0; dZ[a] = 1; } continue; }
      // field direction (point the needle up along the field line)
      let bx = bxA[k] * W0 + bxA[k + 1] * W1 + bxA[k2] * W2 + bxA[k2 + 1] * W3;
      let by = byA[k] * W0 + byA[k + 1] * W1 + byA[k2] * W2 + byA[k2 + 1] * W3;
      let bz = bzA[k] * W0 + bzA[k + 1] * W1 + bzA[k2] * W2 + bzA[k2 + 1] * W3;
      if (bz < 0) { bx = -bx; by = -by; bz = -bz; }
      const bl = Math.sqrt(bx * bx + by * by + bz * bz) + 1e-9;
      bx /= bl; by /= bl; bz /= bl;
      // chains in a nearly horizontal field have no "up" side → stand them straight (no seam)
      const lam = bz * 2.4 > 1 ? 0.36 : bz * 2.4 * 0.36;
      bx *= lam; by *= lam; bz = 1;
      { const nl = 1 / Math.sqrt(bx * bx + by * by + 1); bx *= nl; by *= nl; bz = nl; }
      const fieldOn = bl > 0.05 ? 1 : bl / 0.05;
      bx *= fieldOn; by *= fieldOn; bz = bz * fieldOn + (1 - fieldOn);
      dX[a] += (bx - dX[a]) * sm; dY[a] += (by - dY[a]) * sm; dZ[a] += (bz - dZ[a]) * sm;
      let ex = dX[a], ey = dY[a], ez = dZ[a];
      if (agit > 0) {
        const ph = r1[a] * 40;
        ex += agit * 0.07 * Math.sin(t * 5.3 + ph);
        ey += agit * 0.05 * Math.sin(t * 4.1 + ph * 1.3);
      }
      if (fl > 0) {
        const f2 = fl * fl * (3 - 2 * fl);
        ex = ex * (1 - f2) + fdx[a] * f2; ey = ey * (1 - f2) + fdy[a] * f2; ez = ez * (1 - f2) + 0.18 * f2;
      }
      const el = 1 / (Math.sqrt(ex * ex + ey * ey + ez * ez) + 1e-9);
      const zb = (m[k] * W0 + m[k + 1] * W1 + m[k2] * W2 + m[k2 + 1] * W3) * t0;
      emit(x, y, zb, ex * el, ey * el, ez * el, L * (1 - 0.3 * fl), vr[a], wf, y);
    }
  }

  // pole clusters: a ring of tall spikes rising around each leg (the "crown") + a few under the pole
  function updateCrowns(dt, t, mg, st) {
    const MAG = A.MAG;
    const ca = st.crownAmt, Rc = st.crownR, t0 = V.t0;
    const zf = mg.zf;
    for (let p = 0; p < 2; p++) {
      const c = R.crowns[p];
      const px = mg.x + (p ? MAG.a : -MAG.a), py = mg.y;
      let maxL = 0;
      for (let i = 0; i < CROWN_N; i++) if (c.len[i] > maxL) maxL = c.len[i];
      if (c.x < -0.5 || maxL < 0.002) { c.x = px; c.y = py; c.vx = 0; c.vy = 0; }
      else if (st.holding) {
        // the cluster lags a little behind the pole (sand is heavy)
        const k = 140, d = 2 * Math.sqrt(k) * 0.75;
        c.vx += ((px - c.x) * k - c.vx * d) * dt; c.vy += ((py - c.y) * k - c.vy * d) * dt;
        c.x += c.vx * dt; c.y += c.vy * dt;
      }
      // once let go, the sand stays where it is and the crown collapses in place
      const e = S.sampleE(c.x, c.y);
      let s = (e - 0.22) / 1.0; s = s < 0 ? 0 : (s > 1 ? 1 : s); s = s * s * (3 - 2 * s);
      const H = st.crownGain * Math.sqrt(s);
      const qx = st.holding ? px : c.x, qy = st.holding ? py : c.y;   // where the pole pulls from
      const lagx = (c.x - qx) * 6, lagy = (c.y - qy) * 6;
      for (let i = 0; i < CROWN_N; i++) {
        const ring = i < 16;
        const rr = ring ? Rc * c.rad[i] : Rc * 0.5 * c.rad[i];
        const ca2 = Math.cos(c.ang[i]), sa2 = Math.sin(c.ang[i]);
        const bxp = c.x + ca2 * rr, byp = c.y + sa2 * rr;
        const inTray = V.inside(bxp, byp, 0.01);
        const mm = inTray ? S.sampleM(bxp, byp) : 0;
        let mt = (mm - 0.3) / 1.0; mt = mt < 0 ? 0 : (mt > 1.4 ? 1.4 : mt);
        const zb = mm * t0;
        let tgt;
        if (ring) {
          // beside the leg: rises past the pole face, a real crown with alternating tall/short points
          if (inTray && mt < 0.9 * ca) mt = 0.9 * ca;
          const pt = (i & 1) ? 0.74 : 1;
          tgt = H * mt * (0.55 + 0.45 * ca) * pt * (0.92 + 0.16 * c.r1[i]);
          const cap = Math.min(0.1, zf * 1.5) * pt;
          if (tgt > cap) tgt = cap * (0.9 + 0.1 * c.r1[i]);
        } else {
          tgt = H * mt * (0.8 - 0.25 * ca) * (0.7 + 0.5 * c.r1[i]);
          const cap = Math.max(0, zf - zb) * 0.85;
          if (tgt > cap) tgt = cap;
        }
        let L = c.len[i];
        if (tgt > L) L += (tgt - L) * Math.min(1, dt * (2.4 + 3 * c.r1[i]) * (0.7 + 1.3 * st.climax));
        else L += (tgt - L) * Math.min(1, dt * 2.6);
        let fl = c.fall[i];
        if (tgt < L * 0.55 && L > 0.004) { fl += dt * (1.6 + 2 * c.r1[i]); if (fl > 1) fl = 1; }
        else if (fl > 0) { fl -= dt * 2; if (fl < 0) fl = 0; }
        c.len[i] = L; c.fall[i] = fl;
        if (L < 0.0015) continue;
        let ex, ey, ez;
        if (ring) {
          // field lines spread out from the pole → the points flare outward like a crown
          ex = ca2 * 0.2 - lagx * 0.04; ey = sa2 * 0.2 - lagy * 0.04; ez = 1;
        } else {
          const txp = qx + ca2 * MAG.wl * 0.3 * c.rad[i], typ = qy + sa2 * MAG.wl * 0.25 * c.rad[i];
          ex = (txp - bxp) - lagx * 0.04; ey = (typ - byp) - lagy * 0.04; ez = Math.max(0.02, zf - zb);
        }
        let el = 1 / Math.sqrt(ex * ex + ey * ey + ez * ez);
        ex *= el; ey *= el; ez *= el;
        if (st.agit > 0) { ex += st.agit * 0.05 * Math.sin(t * 4.7 + i * 2.1); }
        if (fl > 0) {
          const f2 = fl * fl * (3 - 2 * fl);
          ex = ex * (1 - f2) + c.fdx[i] * f2; ey = ey * (1 - f2) + c.fdy[i] * f2; ez = ez * (1 - f2) + 0.18 * f2;
        }
        el = 1 / Math.sqrt(ex * ex + ey * ey + ez * ez);
        emit(bxp, byp, zb, ex * el, ey * el, ez * el, L * (1 - 0.3 * fl), c.vr[i], ring ? 0.3 : 0.28, byp);
      }
    }
  }

  function drawHairs(ctx) {
    if (nHair <= 0) return;
    const h = R.hair, dpr = R.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'butt';
    ctx.beginPath();
    for (let i = 0; i < nHair; i++) {
      const o = i * 4;
      ctx.moveTo(h[o], h[o + 1]); ctx.lineTo(h[o + 2], h[o + 3]);
    }
    ctx.strokeStyle = 'rgba(12,12,14,0.82)'; ctx.lineWidth = 1.25; ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < nHair; i++) {
      const o = i * 4;
      const mx = (h[o] + h[o + 2]) * 0.5, my = (h[o + 1] + h[o + 3]) * 0.5;
      ctx.moveTo(mx - 0.5, my); ctx.lineTo(h[o + 2] - 0.4, h[o + 3]);
    }
    ctx.strokeStyle = 'rgba(140,142,152,0.42)'; ctx.lineWidth = 0.7; ctx.stroke();
  }

  function sortSprites() {
    if (nRec > 0) R.keys.subarray(0, nRec).sort();
  }
  // index of the first sprite whose depth is in front of y
  function splitAt(y) {
    const key = Math.floor((10 - y) * 10000) * 8192;
    let lo = 0, hi = nRec;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (R.keys[mid] < key) lo = mid + 1; else hi = mid; }
    return lo;
  }
  function drawSprites(ctx, q0, q1) {
    const dpr = R.dpr;
    const spr = A.needles, sw = A.NEEDLE_W, sh = A.NEEDLE_H, bf = A.BASEF;
    const isw = 1 / sw, ish = 1 / (sh * bf);
    const keys = R.keys;
    for (let q = q0; q < q1; q++) {
      const i = keys[q] % 8192;
      const bx = R.rBX[i] * dpr, by = R.rBY[i] * dpr;
      const ux = (R.rTX[i] - R.rBX[i]) * dpr, uy = (R.rTY[i] - R.rBY[i]) * dpr;
      const L = Math.sqrt(ux * ux + uy * uy) + 1e-6;
      const w = R.rW[i] * dpr;
      const px = -uy / L, py = ux / L;
      ctx.setTransform(px * w * isw, py * w * isw, -ux * ish, -uy * ish, bx, by);
      ctx.drawImage(spr[R.rV[i]], -sw * 0.5, -sh * bf);
    }
  }

  function updateGlints(dt, mg, st) {
    const G = R.gl;
    // age
    let j = 0;
    for (let i = 0; i < G.n; i++) {
      G.life[i] -= dt;
      if (G.life[i] > 0) {
        G.x[j] = G.x[i]; G.y[j] = G.y[i]; G.life[j] = G.life[i]; G.max[j] = G.max[i]; G.sz[j] = G.sz[i]; j++;
      }
    }
    G.n = j;
    const rate = Math.min(70, S.activity * 40 + st.agit * 22 + st.climaxRise * 60);
    let spawn = rate * dt;
    while (spawn > 0 && G.n < 160) {
      if (spawn < 1 && Math.random() > spawn) break;
      spawn -= 1;
      const r = 0.03 + Math.random() * (0.12 + 0.35 * st.climax);
      const a = Math.random() * Math.PI * 2;
      const x = mg.x + Math.cos(a) * r, y = mg.y + Math.sin(a) * r * 0.8;
      if (!V.inside(x, y, 0.01)) continue;
      const mm = S.sampleM(x, y);
      if (mm < 0.5) continue;
      V.proj(x, y, mm * V.t0 + Math.random() * 0.01);
      const i = G.n++;
      G.x[i] = V.px; G.y[i] = V.py; G.max[i] = G.life[i] = 0.12 + Math.random() * 0.3; G.sz[i] = 0.8 + Math.random() * 1.6;
    }
  }
  function drawGlints(ctx) {
    const G = R.gl;
    if (!G.n) return;
    ctx.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
    for (let i = 0; i < G.n; i++) {
      const t = G.life[i] / G.max[i];
      const al = Math.sin(t * Math.PI) * 0.85;
      const s = G.sz[i] * (0.6 + 0.6 * Math.sin(t * Math.PI));
      ctx.fillStyle = 'rgba(230,234,245,' + al.toFixed(3) + ')';
      ctx.fillRect(G.x[i] - s, G.y[i] - 0.35, s * 2, 0.7);
      ctx.fillRect(G.x[i] - 0.35, G.y[i] - s, 0.7, s * 2);
    }
  }

  // ---------------- magnet layer ----------------
  // ---------------- magnet ----------------
  let topBox = null;
  function growBox(b, x, y, w, h) {
    if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y;
    if (x + w > b[2]) b[2] = x + w; if (y + h > b[3]) b[3] = y + h;
  }
  function drawShadow(g, st, box) {
    const dpr = R.dpr, M = st.mag, SH = A.shadow;
    const onTable = !V.inside(M.x, M.y, -0.01);
    const zSurf = onTable ? 0 : V.t0;
    const zf = Math.max(0, M.z);
    V.proj(M.x + V.SX * zf, M.y + V.SY * zf, zSurf);
    const sc = V.ps * dpr / SH.s;
    const blurI = zf < 0.02 ? 0 : (zf < 0.09 ? 1 : 2);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 0.34 * (1 - F.smooth(0.0, 0.42, zf)) + 0.06;
    const c = SH.c[blurI];
    const w = c.width * sc, h = c.height * sc;
    const x = V.px * dpr - SH.ax * sc, y = V.py * dpr - SH.ay * sc;
    g.drawImage(c, x, y, w, h);
    g.globalAlpha = 1;
    if (box) growBox(box, x, y, w, h);
  }
  function drawMagnet(g, st, box) {
    const dpr = R.dpr, M = st.mag, MAG = A.MAG, MS = A.magnet;
    const onTable = !V.inside(M.x, M.y, -0.01);
    const zSurf = onTable ? 0 : V.t0;
    const zf = Math.max(0, M.z);
    V.proj(M.x, M.y, zSurf + zf);
    const unit = V.ps * dpr;
    const ms = unit / MS.s;
    const mx = V.px * dpr, my = V.py * dpr;
    const pivotH = (MAG.zA + MAG.ro) * Math.cos(V.EL) * unit;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.save();
    g.translate(mx, my - pivotH);
    g.rotate(M.tilt);
    g.translate(0, pivotH);
    g.drawImage(MS.c, -MS.ax * ms, -MS.ay * ms, MS.c.width * ms, MS.c.height * ms);
    // hint (no words): a soft ring around the resting magnet
    if (st.hint > 0.01) {
      const ph = (st.t * 0.8) % 1;
      g.strokeStyle = 'rgba(255,250,235,' + (0.5 * st.hint * (1 - ph)).toFixed(3) + ')';
      g.lineWidth = 2.5 * dpr;
      g.beginPath();
      g.ellipse(0, -pivotH * 0.5, (0.085 + 0.05 * ph) * unit, (0.065 + 0.04 * ph) * unit, 0, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();
    if (box) {
      const mw = MS.c.width * ms, mh = MS.c.height * ms;
      growBox(box, mx - mw, my - mh * 1.7, mw * 2, mh * 2.6);
    }
  }

  // ---------------- frame ----------------
  R.frame = function (dt, t, mg, st) {
    const ctx = R.ctx, dpr = R.dpr, M = st.mag;
    nRec = 0; nHair = 0;
    updateAnchors(dt, t, mg, st);
    updateCrowns(dt, t, mg, st);
    updateGlints(dt, mg, st);
    const overTray = M.y > 0.012 && M.x > 0.02 && M.x < V.W - 0.02 && M.y < V.D;
    // the main layer is redrawn only when something on it changed (a resting sea costs nothing)
    let dirty = R.force || overTray || nRec > 0 || nHair > 0 || R.gl.n > 0 || R.glWas;
    const m = S.m, T = S.T, pm = R.pm, pt = R.pt, N = S.N;
    if (!dirty) {
      for (let k = 0; k < N; k++) {
        const a = m[k] - pm[k], b = T[k] - pt[k];
        if (a > 3e-4 || a < -3e-4 || b > 1e-5 || b < -1e-5) { dirty = true; break; }
      }
    }
    R.glWas = R.gl.n > 0;
    R.force = false;
    R.stats.sprites = nRec; R.stats.hairs = nHair; R.stats.drawn = dirty;
    if (dirty) {
      pm.set(m); pt.set(T);
      shadeCells(mg);
      drawSandBuffer();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, R.cw, R.ch);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.save();
      V.polyPath(ctx, R.floor);
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(R.buf, 0, 0, R.bw, R.bh, 0, 0, R.bw * R.bs, R.bh * R.bs);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = R.grain;
      ctx.fillRect(0, 0, R.cw, R.ch);
      ctx.restore();
      sortSprites();
    }
    // the magnet is drawn between the spikes behind it and the ones in front of it
    const tg = R.tctx;
    tg.setTransform(1, 0, 0, 1, 0, 0);
    if (topBox) tg.clearRect(topBox[0] - 4, topBox[1] - 4, topBox[2] - topBox[0] + 8, topBox[3] - topBox[1] + 8);
    else tg.clearRect(0, 0, R.cw, R.ch);
    topBox = null;
    if (overTray) {
      drawShadow(ctx, st, null);
      drawHairs(ctx);
      const sp = splitAt(M.y - 0.006);
      drawSprites(ctx, 0, sp);
      drawMagnet(ctx, st, null);
      drawSprites(ctx, sp, nRec);
    } else {
      if (dirty) { drawHairs(ctx); drawSprites(ctx, 0, nRec); }
      topBox = [1e9, 1e9, -1e9, -1e9];
      drawShadow(tg, st, topBox);
      drawMagnet(tg, st, topBox);
    }
    if (dirty) drawGlints(ctx);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  };
})();
