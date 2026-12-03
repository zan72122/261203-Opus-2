/* f70 金継ぎ — 割れ方（ひび・かけら・欠け）の生成
   座標は器の中心を原点、器の外縁半径を 1 とした正規化座標。 */
(function () {
  'use strict';
  const F = window.F70;
  const TAU = Math.PI * 2;

  // 稲妻状のジグザグ歩行（S から T へ）
  function walk(rand, S, T, step, dev) {
    const pts = [[S[0], S[1]]];
    let x = S[0], y = S[1];
    let side = rand() < 0.5 ? 1 : -1;
    for (let guard = 0; guard < 140; guard++) {
      const dx = T[0] - x, dy = T[1] - y;
      const d = Math.hypot(dx, dy);
      if (d < step * 1.3) break;
      const base = Math.atan2(dy, dx);
      if (rand() < 0.78) side = -side;
      const a = base + side * (0.12 + (dev - 0.12) * rand());
      const s = step * (0.6 + 0.8 * rand());
      x += Math.cos(a) * s;
      y += Math.sin(a) * s;
      pts.push([x, y]);
    }
    pts.push([T[0], T[1]]);
    return pts;
  }

  // 各区間の中点を少しずらして角を増やす
  function jitterSub(rand, pts, amt) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const L = Math.hypot(dx, dy);
      if (L > 0.02) {
        const off = (rand() * 2 - 1) * amt * L;
        out.push([(a[0] + b[0]) / 2 - (dy / L) * off, (a[1] + b[1]) / 2 + (dx / L) * off]);
      }
      out.push(b);
    }
    return out;
  }

  // 角を保ったまま等間隔に細分
  function densify(pts, sp) {
    const out = [[pts[0][0], pts[0][1]]];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.ceil(L / sp));
      for (let k = 1; k <= n; k++) {
        const t = k / n;
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return out;
  }

  function polyLen(p) {
    let s = 0;
    for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    return s;
  }

  function crosses(A, B, skip) {
    for (let i = 0; i < A.length - 1; i++) {
      for (let j = 0; j < B.length - 1; j++) {
        if (skip && skip(i, j)) continue;
        if (F.segIntersect(A[i][0], A[i][1], A[i + 1][0], A[i + 1][1], B[j][0], B[j][1], B[j + 1][0], B[j + 1][1])) return true;
      }
    }
    return false;
  }

  function minDist(A, B, filterA) {
    let m = 1e9;
    for (let i = 0; i < A.length; i++) {
      if (filterA && !filterA(A[i], i)) continue;
      for (let j = 0; j < B.length - 1; j++) {
        const d = F.distToSeg2(A[i][0], A[i][1], B[j][0], B[j][1], B[j + 1][0], B[j + 1][1]);
        if (d < m) m = d;
      }
    }
    return Math.sqrt(m);
  }

  const outside = (pts, lim) => {
    for (let k = 1; k < pts.length - 1; k++) if (Math.hypot(pts[k][0], pts[k][1]) > lim) return true;
    return false;
  };

  function tryMake(rand) {
    const rr = (a, b) => a + (b - a) * rand();
    const P0 = [rr(-0.2, 0.2), rr(-0.2, 0.2)]; // 衝撃点
    const n = rand() < 0.5 ? 4 : 5;
    const sp = TAU / n, rot = rand() * TAU;
    const ang = [];
    for (let i = 0; i < n; i++) ang.push(rot + i * sp + rr(-0.2, 0.2) * sp);

    // 放射状の主ひび
    const coarse = [];
    for (let i = 0; i < n; i++) {
      const T = [Math.cos(ang[i]), Math.sin(ang[i])];
      let c = walk(rand, P0, [T[0] * 0.9, T[1] * 0.9], 0.085, 0.62);
      c.push(T);
      c = jitterSub(rand, c, 0.1);
      if (outside(c, 0.965)) return null;
      coarse.push(c);
    }
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (crosses(coarse[i], coarse[j], (a, b) => a === 0 && b === 0)) return null;
        const f = (p) => Math.hypot(p[0] - P0[0], p[1] - P0[1]) > 0.15;
        if (minDist(coarse[i], coarse[j], f) < 0.07) return null;
      }
    }
    const rad = coarse.map((c) => densify(c, 0.012));

    // 一番大きいかけらを二つに割る副ひび
    let wi = 0, best = -1;
    for (let i = 0; i < n; i++) {
      const span = (i === n - 1 ? ang[0] + TAU : ang[i + 1]) - ang[i];
      if (span > best) { best = span; wi = i; }
    }
    const A = rad[wi];
    const Bn = (wi + 1) % n;
    const qi = Math.floor(A.length * rr(0.45, 0.6));
    const Q = A[qi];
    const phi = ang[wi] + best * rr(0.42, 0.58);
    let sec = walk(rand, Q, [Math.cos(phi) * 0.9, Math.sin(phi) * 0.9], 0.075, 0.55);
    sec.push([Math.cos(phi), Math.sin(phi)]);
    sec = jitterSub(rand, sec, 0.1);
    if (outside(sec, 0.965)) return null;
    if (crosses(sec, coarse[wi], (a) => a === 0)) return null;
    for (let i = 0; i < n; i++) if (i !== wi && crosses(sec, coarse[i])) return null;
    if (minDist(sec, coarse[wi], (p) => Math.hypot(p[0] - Q[0], p[1] - Q[1]) > 0.14) < 0.07) return null;
    if (minDist(sec, coarse[Bn], null) < 0.08) return null;
    {
      const tx = A[qi + 1][0] - A[qi][0], ty = A[qi + 1][1] - A[qi][1];
      if (tx * (sec[1][1] - Q[1]) - ty * (sec[1][0] - Q[0]) <= 0) return null;
    }
    const secD = densify(sec, 0.012);

    // 分かれきらなかった細いひび（枝）
    const mains = rad.concat([secD]);
    const mainCoarse = coarse.concat([sec]);
    const lens = mains.map(polyLen);
    const totL = lens.reduce((a, b) => a + b, 0);
    const branches = [];
    const nb = 4 + Math.floor(rand() * 3);
    for (let tries = 0; branches.length < nb && tries < 80; tries++) {
      let x = rand() * totL, s = 0;
      while (x > lens[s] && s < mains.length - 1) { x -= lens[s]; s++; }
      const P = mains[s];
      const k = Math.floor(P.length * rr(0.18, 0.8));
      if (k < 1 || k >= P.length - 1) continue;
      const st = P[k];
      const tx = P[k + 1][0] - P[k - 1][0], ty = P[k + 1][1] - P[k - 1][1];
      const a = Math.atan2(ty, tx) + (rand() < 0.5 ? 1 : -1) * rr(0.55, 1.15);
      const L = rr(0.1, 0.24);
      const E = [st[0] + Math.cos(a) * L, st[1] + Math.sin(a) * L];
      if (Math.hypot(E[0], E[1]) > 0.86) continue;
      let br = walk(rand, st, E, 0.035, 0.65);
      br = jitterSub(rand, br, 0.15);
      let ok = true;
      for (const p of br) if (Math.hypot(p[0], p[1]) > 0.88) { ok = false; break; }
      for (let m = 0; m < mainCoarse.length && ok; m++) {
        if (crosses(br, mainCoarse[m], m === s ? (i) => i === 0 : null)) ok = false;
      }
      for (const ob of branches) if (ok && crosses(br, ob.c)) ok = false;
      for (let m = 0; m < mainCoarse.length && ok; m++) {
        const f = m === s ? (p) => Math.hypot(p[0] - st[0], p[1] - st[1]) > 0.07 : null;
        if (minDist(br, mainCoarse[m], f) < 0.04) ok = false;
      }
      for (const ob of branches) if (ok && minDist(br, ob.c, null) < 0.05) ok = false;
      if (!ok) continue;
      branches.push({ c: br, d: densify(br, 0.012), parent: s, at: k });
    }

    // 縁の欠け（金で埋める）
    const j = Math.floor(rand() * n);
    const th = ang[j] + rr(-0.035, 0.035), wa = rr(0.085, 0.11), dep = rr(0.06, 0.085);
    const inner = [];
    const NI = 12;
    for (let m = 0; m <= NI; m++) {
      const t = m / NI;
      const a = th - wa + 2 * wa * t;
      let rr_ = 1 - dep * Math.pow(Math.sin(Math.PI * t), 0.7);
      if (m > 0 && m < NI) rr_ += rr(-0.006, 0.006);
      inner.push([Math.cos(a) * rr_, Math.sin(a) * rr_]);
    }
    const outer = (R) => {
      const o = [];
      const N = 10;
      for (let m = N; m >= 0; m--) {
        const a = th - wa + (2 * wa * m) / N;
        o.push([Math.cos(a) * R, Math.sin(a) * R]);
      }
      return o;
    };
    const chipFill = inner.concat(outer(1.0));
    const chipCut = inner.concat(outer(1.08));
    const Rj = rad[j];
    let cut = Rj.length;
    for (let m = Math.floor(Rj.length * 0.6); m < Rj.length; m++) {
      if (F.pointInPoly(Rj[m][0], Rj[m][1], chipFill)) { cut = m + 1; break; }
    }
    if (wi === j && qi >= cut - 3) return null;
    for (let b = branches.length - 1; b >= 0; b--) {
      if (branches[b].parent === j && branches[b].at >= cut - 2) branches.splice(b, 1);
    }

    // かけらの多角形（縁は少し外側まで取る）
    const R2 = 1.07;
    const arc = (a0, a1) => {
      const o = [];
      const N = Math.max(2, Math.ceil((a1 - a0) / 0.05));
      for (let m = 0; m <= N; m++) {
        const a = a0 + ((a1 - a0) * m) / N;
        o.push([Math.cos(a) * R2, Math.sin(a) * R2]);
      }
      return o;
    };
    const polys = [];
    for (let i = 0; i < n; i++) {
      const A_ = rad[i], B_ = rad[(i + 1) % n];
      const a0 = ang[i], a1 = i === n - 1 ? ang[0] + TAU : ang[i + 1];
      if (i === wi) {
        polys.push(A_.slice(qi).concat(arc(a0, phi), secD.slice(1).reverse()));
        polys.push(A_.slice(0, qi + 1).concat(secD.slice(1), arc(phi, a1), B_.slice(1).reverse()));
      } else {
        polys.push(A_.concat(arc(a0, a1), B_.slice(1).reverse()));
      }
    }
    const pieces = polys.map((poly) => {
      // 重心は外縁を r=1 に収めた形で計算
      const q = poly.map((p) => {
        const r = Math.hypot(p[0], p[1]);
        return r > 1 ? [p[0] / r, p[1] / r] : p;
      });
      let A2 = 0, cx = 0, cy = 0;
      for (let i = 0, k = q.length - 1; i < q.length; k = i++) {
        const cr = q[k][0] * q[i][1] - q[i][0] * q[k][1];
        A2 += cr; cx += (q[k][0] + q[i][0]) * cr; cy += (q[k][1] + q[i][1]) * cr;
      }
      cx /= 3 * A2; cy /= 3 * A2;
      let ext = 0;
      for (const p of q) ext = Math.max(ext, Math.hypot(p[0] - cx, p[1] - cy));
      return { poly, cx, cy, area: Math.abs(A2) / 2, ext };
    });
    for (const pc of pieces) if (pc.area < 0.16) return null;

    const strands = [];
    for (let i = 0; i < n; i++) {
      strands.push({ pts: i === j ? rad[i].slice(0, cut) : rad[i], kind: 0, parent: -1, at: 0, hub: true, chip: i === j });
    }
    strands.push({ pts: secD, kind: 0, parent: wi, at: qi, hub: false, chip: false });
    for (const b of branches) strands.push({ pts: b.d, kind: 1, parent: b.parent, at: b.at, hub: false, chip: false });

    return {
      P0, n, ang, strands, pieces,
      chip: {
        fill: chipFill, cut: chipCut, inner, strand: j,
        center: [Math.cos(th) * (1 - dep * 0.45), Math.sin(th) * (1 - dep * 0.45)],
      },
    };
  }

  F.makeGeometry = function (seed) {
    for (let attempt = 0; attempt < 400; attempt++) {
      const g = tryMake(F.mulberry((seed * 7919 + attempt * 104729 + 1) >>> 0));
      if (g) { g.attempts = attempt + 1; return g; }
    }
    throw new Error('geometry failed');
  };
})();
