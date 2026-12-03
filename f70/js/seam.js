/* f70 金継ぎ — 継ぎ目の状態と道具の効き方
   継ぎ目の各点が「漆の厚み・塗った時刻（乾き具合）・粉の量・粉の色・くすみ・磨き」を持つ。
   同じ操作でも、その点の状態（ぬれている／ちょうどいい／乾きすぎ、粉の量、磨き具合）で結果が変わる。
   座標はすべて器の中心を原点、器の半径を 1 とした器座標。 */
(function () {
  'use strict';
  const F = window.F70;
  const TAU = Math.PI * 2;
  const K = (F.K = {
    T_WET: 4.5, //   塗ってからこの秒数は、まだぬれている（さわると指紋・粉がくすむ）
    T_DRY: 14, //    これを過ぎると乾きすぎ（粉がつきにくい）
    T_SET: 1.6, //   粉をまいてから落ち着くまで（それまでに拭くとこすれる）
    LAC_R: 0.15, POW_R: 0.19, CLOTH_R: 0.21, HAND_R: 0.09,
    LAYER: 0.8, //   漆が一段厚くなるまでのなぞり量
    G_MIN: 0.12, //  これ以上で「粉がついた」
    G_THIN: 0.5, //  これ未満は地味（まばら）
    G_RICH: 1.0, //  これ以上はたっぷり
    POL_OK: 0.55, // 磨けた
    DOODLE_MAX: 10, DOODLE_CAP: 240,
  });
  const S = (F.Seam = { K });
  const SPEED = { lac: 1.15, pow: 1.7, pol: 2.4 };
  const A = () => F.Audio;
  const fx = () => F.fx;

  // 乾き具合: -1 漆なし / 0 ぬれ / 1 ちょうどいい / 2 乾きすぎ
  function stage(t, now) {
    if (t < -50) return -1;
    const a = now - t;
    return a < K.T_WET ? 0 : a < K.T_DRY ? 1 : 2;
  }
  S.stage = stage;

  function addState(s, n) {
    s.lac = new Float32Array(n);
    s.lacE = new Float32Array(n);
    s.lacT = new Float64Array(n).fill(-99);
    s.gold = new Float32Array(n);
    s.goldT = new Float64Array(n).fill(-99);
    s.dull = new Float32Array(n);
    s.col = new Uint8Array(n);
    s.pol = new Float32Array(n);
    s.pv = new Int32Array(n); // 最後に通った粉の前線の番号（同じ前線が二度入らないように）
  }

  S.init = function () {
    const G = F.G;
    for (const s of G.strands) { addState(s, s.n); s.links = {}; }
    // つながり（衝撃点・枝の付け根）を前もって作る
    const hubs = G.strands.filter((s) => s.hub);
    for (const s of hubs) s.links[0] = hubs.filter((o) => o !== s).map((o) => [o, 0]);
    for (const s of G.strands) {
      if (s.parent < 0 || s.hub) continue;
      const p = G.strands[s.parent];
      (s.links[0] = s.links[0] || []).push([p, s.at]);
      (p.links[s.at] = p.links[s.at] || []).push([s, 0]);
    }
    G.cracks = G.strands.slice();
    G.crackLen = G.cracks.reduce((a, s) => a + s.len, 0);
    Object.assign(G.chip, { lac: 0, lacT: -99, gold: 0, goldT: -99, dull: 0, col: 0, pol: 0 });
    G.prints = []; G.drips = []; G.spills = []; G.doodles = [];
    G.finger = { ink: -1, col: 0, n: 0 }; // ink: -1 きれい / 0 漆がついた / 1 粉がついた
    G.spillAcc = 0; G.flyAcc = 0; G.lastDrip = -9; G.lastSpillSnd = -9; G.fid = 0;
    G.ev = {}; // その場の出来事（音・きらめきを間引く）
  };

  function ev(name, gap) {
    const G = F.G;
    if (G.t - (G.ev[name] || -9) < gap) return false;
    G.ev[name] = G.t;
    return true;
  }

  // ---------------- 落書き（継ぎ目の外に引いた漆） ----------------
  function newDoodle(x, y) {
    const G = F.G;
    if (G.doodles.length >= K.DOODLE_MAX) return null;
    const C = K.DOODLE_CAP;
    const s = {
      idx: G.strands.length, n: 1, xy: new Float32Array(C * 2), seg: new Float32Array(C), dir: new Float32Array(C * 2),
      cls: new Uint8Array(C).fill(1), len: 0, kind: 2, parent: -1, at: 0, hub: false, chip: false,
      d0: new Float32Array(C), links: {}, doodle: true,
    };
    addState(s, C);
    s.xy[0] = x; s.xy[1] = y;
    s.d0[0] = Math.hypot(x - G.geo.P0[0], y - G.geo.P0[1]);
    s.lac[0] = 1; s.lacT[0] = G.t;
    G.strands.push(s);
    G.doodles.push(s);
    return s;
  }
  function extendDoodle(s, x, y) {
    const now = F.G.t;
    const i = s.n - 1;
    const px = s.xy[2 * i], py = s.xy[2 * i + 1];
    const L = Math.hypot(x - px, y - py);
    if (L < 0.024) return true;
    if (s.n >= K.DOODLE_CAP) return false;
    const m = Math.min(Math.ceil(L / 0.03), K.DOODLE_CAP - s.n);
    for (let j = 1; j <= m; j++) {
      const t = j / m, k = s.n;
      const qx = px + (x - px) * t, qy = py + (y - py) * t;
      const lx = s.xy[2 * k - 2], ly = s.xy[2 * k - 1];
      const sl = Math.hypot(qx - lx, qy - ly) || 1e-6;
      s.xy[2 * k] = qx; s.xy[2 * k + 1] = qy;
      s.seg[k - 1] = sl;
      s.dir[2 * k - 2] = (qx - lx) / sl; s.dir[2 * k - 1] = (qy - ly) / sl;
      s.d0[k] = s.d0[k - 1] + sl;
      s.len += sl;
      s.lac[k] = 1; s.lacT[k] = now;
      s.n++;
    }
    F.G.pathsDirty = true;
    return true;
  }
  S.endDoodle = function (P) {
    const G = F.G, s = P.doodle;
    P.doodle = null;
    if (s && s.n < 2) removeDoodle(s);
  };
  function removeDoodle(s) {
    const G = F.G;
    G.doodles = G.doodles.filter((d) => d !== s);
    G.strands = G.strands.filter((d) => d !== s);
    G.fronts = G.fronts.filter((f) => f.s !== s);
    G.pathsDirty = true;
  }

  // ---------------- 走る漆・粉・光（前線） ----------------
  // 粉の前線は、まだ粉のない所に加えて、薄い所（前線の量より少ない所）も足しながら走る
  function canEnter(kind, s, k, f) {
    if (kind === 'lac') return s.lac[k] === 0 && !s.doodle;
    if (kind === 'pow') return s.lac[k] > 0 && s.pv[k] !== f.id && s.gold[k] < Math.min(K.G_THIN, f.amt * 0.85);
    return s.gold[k] >= K.G_MIN && F.G.t - s.goldT[k] >= K.T_SET && s.pol[k] < K.POL_OK;
  }

  function enter(kind, s, k, f) {
    const G = F.G, now = G.t;
    if (kind === 'lac') { s.lac[k] = 1; s.lacT[k] = now; s.lacE[k] = 0; }
    else if (kind === 'pow') { s.pv[k] = f.id; deposit(s, k, Math.max(0, f.amt - s.gold[k] * 0.5), f.col, true); }
    else s.pol[k] = Math.max(s.pol[k], 0.62);
    G.pathsDirty = true;
    const L = s.links[k];
    if (L) {
      for (const [o, ok] of L) {
        if (!canEnter(kind, o, ok, f)) continue;
        enter(kind, o, ok, f);
        spawn(kind, o, ok, 1, f);
        spawn(kind, o, ok, -1, f);
      }
    }
    if (s.chip && k === s.n - 1) chipApply(kind, f.amt, f.col);
  }

  function spawn(kind, s, k, dir, f) {
    const G = F.G;
    if (f.budget <= 0 || G.fronts.length > 60) return;
    const nk = k + dir;
    if (nk < 0 || nk >= s.n) return;
    if (!canEnter(kind, s, nk, f)) {
      if (kind === 'pow' && s.lac[nk] === 0) dropPowder(s.xy[2 * nk], s.xy[2 * nk + 1], f.amt * 0.25, f.col);
      return;
    }
    G.fronts.push({ kind, s, k, dir, acc: 0, budget: f.budget, amt: f.amt, col: f.col, demo: f.demo, id: f.id });
  }

  S.updateFronts = function (dt) {
    const G = F.G;
    let n = 0;
    for (const f of G.fronts) {
      let move = SPEED[f.kind] * dt;
      f.dead = false;
      while (move > 0) {
        const s = f.s, nk = f.k + f.dir;
        if (nk < 0 || nk >= s.n || !canEnter(f.kind, s, nk, f)) {
          f.dead = true;
          if (f.kind === 'pow' && nk >= 0 && nk < s.n && s.lac[nk] === 0) dropPowder(s.xy[2 * nk], s.xy[2 * nk + 1], f.amt * 0.25, f.col);
          break;
        }
        const L = s.seg[Math.min(f.k, nk)];
        if (f.acc + move < L) { f.acc += move; break; }
        move -= L - f.acc;
        f.acc = 0;
        f.k = nk;
        f.budget -= L;
        if (f.kind === 'pow') f.amt *= Math.exp(-L / (f.demo ? 5 : 1.3));
        enter(f.kind, s, nk, f);
        if (f.budget <= 0 || (f.kind === 'pow' && f.amt < 0.14)) { f.dead = true; break; }
      }
      if (!f.dead && f.kind !== 'lac' && Math.random() < 0.3 && n++ < 12) {
        const p = S.frontPos(f);
        fx().addPart({
          x: G.bc.x + p[0] * G.R0, y: G.bc.y + p[1] * G.R0,
          vx: (Math.random() - 0.5) * 90, vy: (Math.random() - 0.5) * 90,
          life: 0.35, max: 0.35, size: 5 + Math.random() * 6, kind: 1,
        });
      }
    }
    G.fronts = G.fronts.filter((f) => !f.dead);
  };

  S.frontPos = function (f) {
    const s = f.s, nk = f.k + f.dir;
    const ok = nk >= 0 && nk < s.n;
    const L = (ok ? s.seg[Math.min(f.k, nk)] : 1) || 1;
    const t = ok ? f.acc / L : 0;
    const j = ok ? nk : f.k;
    return [s.xy[2 * f.k] + (s.xy[2 * j] - s.xy[2 * f.k]) * t, s.xy[2 * f.k + 1] + (s.xy[2 * j + 1] - s.xy[2 * f.k + 1]) * t];
  };

  // ---------------- 粉をのせる（乾き具合で結果が変わる） ----------------
  function colorAt(color, d0) { return color === 5 ? 5 + (Math.floor(d0 * 4.5) % 6) : color; }
  S.colorAt = colorAt;

  function stickOf(lac, lacT, pol) {
    if (lac <= 0) return { stick: 0, wet: false };
    if (pol > 1.5) return { stick: 0.85, wet: false }; // はげた所は下の漆がまだ粉を受けとめる
    const st = stage(lacT, F.G.t);
    return st === 0 ? { stick: 0.85, wet: true } : st === 1 ? { stick: 1, wet: false } : { stick: 0.3, wet: false };
  }

  function deposit(s, k, amt, color, viaFront) {
    const G = F.G;
    const { stick, wet } = stickOf(s.lac[k], s.lacT[k], s.pol[k]);
    const a = amt * stick;
    G.spillAcc += (amt - a) * (viaFront ? 0.25 : 0.8);
    if (a <= 0.001) return 0;
    const g0 = s.gold[k];
    s.gold[k] = Math.min(1.6, g0 + a);
    s.dull[k] = (s.dull[k] * g0 + (wet ? a : 0)) / (g0 + a);
    if (s.pol[k] > 1.5) s.pol[k] = 0.35;
    if (a > 0.025 || g0 < K.G_MIN) s.col[k] = colorAt(color, s.d0[k]);
    s.goldT[k] = G.t;
    G.lastGold = G.t;
    return a;
  }

  // 器や机の上の物（指紋・たれ）に粉をのせる
  function depositMess(m, amt, color) {
    const G = F.G;
    if (m.ink === 1 && m.gold >= K.G_MIN && G.t - m.goldT > K.T_SET) return 0;
    const { stick, wet } = stickOf(1, m.lacT, m.pol);
    const a = amt * stick;
    if (a <= 0.001) return 0;
    const g0 = m.gold;
    m.gold = Math.min(1.6, g0 + a);
    m.dull = (m.dull * g0 + (wet ? a : 0)) / (g0 + a);
    if (a > 0.025 || g0 < K.G_MIN) m.col = colorAt(color, Math.hypot(m.x, m.y) * 3);
    m.goldT = G.t;
    G.lastGold = G.t;
    return a;
  }

  function chipApply(kind, amt, color) {
    const c = F.G.chip, now = F.G.t;
    if (kind === 'lac') { if (c.lac === 0) { c.lac = 1; c.lacT = now; } }
    else if (kind === 'pow') { if (c.lac > 0 && c.gold < K.G_MIN) depositChip(amt, color); }
    else if (c.gold >= K.G_MIN && now - c.goldT >= K.T_SET) c.pol = Math.max(c.pol, 0.62);
  }
  function depositChip(amt, color) {
    const c = F.G.chip;
    const { stick, wet } = stickOf(c.lac, c.lacT, c.pol);
    const a = amt * stick;
    if (a <= 0.001) return;
    const g0 = c.gold;
    const first = g0 < K.G_MIN;
    c.gold = Math.min(1.6, g0 + a);
    c.dull = (c.dull * g0 + (wet ? a : 0)) / (g0 + a);
    if (c.pol > 1.5) c.pol = 0.35;
    if (a > 0.025 || first) c.col = colorAt(color, 2.2);
    c.goldT = F.G.t;
    F.G.lastGold = F.G.t;
    if (first && c.gold >= K.G_MIN) {
      const G = F.G;
      fx().burstStars(G.bc.x + c.center[0] * G.R0, G.bc.y + c.center[1] * G.R0, 5);
    }
  }

  // ---------------- こぼれた粉 ----------------
  // 器の中でつかなかった粉は見込み（底）へすべり落ち、速く払った粉は机へ飛ぶ
  function addSpill(x, y, amt, color) {
    const G = F.G;
    const col = color === 5 ? 5 + Math.floor(Math.random() * 6) : color;
    for (const m of G.spills) {
      if (m.col === col && Math.hypot(m.x - x, m.y - y) < 0.13) {
        m.amt = Math.min(2, m.amt + amt);
        m.r = Math.min(0.14, 0.05 + m.amt * 0.05);
        m.dirt = Math.max(m.dirt, Math.min(1.6, 0.6 + m.amt * 0.5));
        return m;
      }
    }
    if (G.spills.length >= 26) return null;
    const m = { x, y, amt, r: 0.05 + amt * 0.05, col, dirt: Math.min(1.6, 0.6 + amt * 0.5), t: G.t };
    G.spills.push(m);
    return m;
  }
  function dropPowder(x, y, amt, color) {
    const G = F.G;
    G.spillAcc += amt;
    if (Math.random() < 0.5) {
      const r = Math.hypot(x, y) || 1;
      fx().addPart({
        x: G.bc.x + x * G.R0, y: G.bc.y + y * G.R0, vx: (-x / r) * 30, vy: (-y / r) * 30,
        life: 0.6, max: 0.6, size: 1.5 + Math.random() * 1.5, kind: 3, col: color,
      });
    }
  }
  S.settleSpills = function (color) {
    const G = F.G;
    if (G.spillAcc > 0.3) {
      const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 0.3;
      addSpill(Math.cos(a) * r, Math.sin(a) * r, G.spillAcc * 0.6, color);
      G.spillAcc = 0;
      if (ev('spill', 0.5)) A().spill();
    }
    if (G.flyAcc > 0.4) {
      const a = G.flyDir === undefined ? Math.random() * TAU : G.flyDir + (Math.random() - 0.5) * 0.8;
      const r = 1.16 + Math.random() * 0.3;
      addSpill(Math.cos(a) * r, Math.sin(a) * r, G.flyAcc * 0.5, color);
      G.flyAcc = 0;
      if (ev('spill', 0.5)) A().spill();
    }
  };

  // ---------------- 漆のたれ・たまり ----------------
  function drip(x, y, pool) {
    const G = F.G, now = G.t;
    if (G.drips.length >= 16) return null;
    if (!pool && now - G.lastDrip < 0.3) return null;
    G.lastDrip = now;
    const r = Math.hypot(x, y) || 1;
    const d = {
      x, y, ox: x, oy: y, r: pool ? 0.02 : 0.022 + Math.random() * 0.012,
      lacT: now, gold: 0, goldT: -99, col: 0, dull: 0, pol: 0, dirt: 1, ink: 0,
      vx: -x / r, vy: -y / r, slide: pool ? 0 : 1.6 + Math.random() * 0.8, hold: !!pool,
    };
    G.drips.push(d);
    A().drip();
    return d;
  }
  S.updateDrips = function (dt) {
    const G = F.G;
    for (const d of G.drips) {
      if (d.hold || d.slide <= 0 || stage(d.lacT, G.t) !== 0) continue;
      const step = dt * 0.07 * Math.min(1, d.slide);
      d.x += d.vx * step; d.y += d.vy * step;
      d.slide -= dt;
      if (Math.hypot(d.x, d.y) < 0.16) d.slide = 0;
    }
  };

  // ---------------- 指紋 ----------------
  function addPrint(x, y, ink, col, a, lacT, rot, el) {
    const G = F.G;
    if (G.prints.length >= 36) G.prints.shift();
    const m = {
      x, y, ink, col, a, lacT, rot: rot === undefined ? -0.35 + Math.random() * 0.7 : rot, el: el || 1,
      s: 0.052 + Math.random() * 0.008,
      gold: ink === 1 ? 0.62 : 0, goldT: ink === 1 ? G.t : -99, dull: 0, pol: 0, dirt: 1,
    };
    G.prints.push(m);
    return m;
  }

  // ---------------- 道具 ----------------
  // 漆の筆: 継ぎ目をなぞると漆が流れる。同じ所を何度もなぞると太くなり、やりすぎるとたれる。
  // 継ぎ目から離れた所をなぞると、そこに漆の線（落書き）が引ける。
  S.lacStroke = function (ax, ay, bx, by, P) {
    const G = F.G, now = G.t;
    const travel = Math.hypot(bx - ax, by - ay);
    const rr = K.LAC_R * K.LAC_R;
    let hit = false, thick = false, covered = false;
    const born = [];
    for (const s of G.strands) {
      if (s === P.doodle) continue;
      for (let k = 0; k < s.n; k++) {
        if (F.distToSeg2(s.xy[2 * k], s.xy[2 * k + 1], ax, ay, bx, by) >= rr) continue;
        if (!s.doodle) hit = true;
        if (s.lac[k] === 0) {
          if (s.doodle) continue;
          born.push(s, k);
          continue;
        }
        if (s.gold[k] > 0) {
          s.gold[k] = Math.max(0, s.gold[k] - travel * 3);
          if (s.gold[k] < K.G_MIN) { s.gold[k] = 0; s.pol[k] = 0; s.dull[k] = 0; covered = true; }
        }
        s.lacT[k] = now;
        s.lacE[k] += travel;
        if (s.lacE[k] >= K.LAYER) {
          s.lacE[k] -= K.LAYER;
          if (s.lac[k] < 3) { s.lac[k] += 1; thick = true; }
          else drip(s.xy[2 * k], s.xy[2 * k + 1], false);
        }
        G.pathsDirty = true;
      }
    }
    // 欠け
    const c = G.chip;
    if (F.distToSeg2(c.center[0], c.center[1], ax, ay, bx, by) < (K.LAC_R + 0.04) * (K.LAC_R + 0.04)) {
      if (c.lac === 0) { c.lac = 1; c.lacT = now; }
      else { c.lacT = now; if (c.gold > 0 && travel > 0) { c.gold = Math.max(0, c.gold - travel * 3); if (c.gold < K.G_MIN) { c.gold = 0; c.pol = 0; } } }
      hit = true;
      G.pathsDirty = true;
    }
    const f = { budget: P.demo ? 3 : 0.3 + (P.speed < 2 ? 0.35 : P.speed < 5 ? 0.2 : 0.05), amt: 1, col: 0 };
    for (let i = 0; i < born.length; i += 2) {
      const s = born[i], k = born[i + 1];
      if (s.lac[k] !== 0) continue;
      enter('lac', s, k, f);
      spawn('lac', s, k, 1, f);
      spawn('lac', s, k, -1, f);
    }
    // 落書き
    const rb = Math.hypot(bx, by);
    if (!hit && rb < 0.93 && !P.demo && travel > 0) {
      if (!P.doodle) P.doodle = newDoodle(Math.hypot(ax, ay) < 0.93 ? ax : bx, Math.hypot(ax, ay) < 0.93 ? ay : by);
      if (P.doodle && !extendDoodle(P.doodle, bx, by)) S.endDoodle(P);
    } else if (P.doodle && (hit || rb >= 0.93)) S.endDoodle(P);
    // 濡れた所を速くなぞると、しぶきが飛ぶ（やりすぎ）
    if (P.speed > 7 && travel > 0.05 && rb < 0.9 && Math.random() < 0.08) {
      const a = Math.random() * TAU;
      const d = drip(bx + Math.cos(a) * 0.08, by + Math.sin(a) * 0.08, true);
      if (d) { d.hold = false; d.r = 0.012; d.slide = 0.6; }
    }
    if (thick && ev('thick', 0.25)) A().glint();
    if (covered && ev('cover', 0.4)) A().smear();
    return { hit, born: born.length > 0 };
  };

  // 漆の筆を同じ所で長押し → 漆だまり
  S.lacHold = function (x, y, P, dt) {
    if (Math.hypot(x, y) > 0.95) return;
    if (!P.pool) P.pool = drip(x, y, true);
    if (P.pool) {
      P.pool.r = Math.min(0.075, P.pool.r + dt * 0.03);
      P.pool.lacT = F.G.t;
    }
  };
  S.lacRelease = function (P) {
    if (P.pool) { P.pool.hold = false; P.pool.slide = 1.2; P.pool = null; }
    if (P.doodle) S.endDoodle(P);
  };

  // 漆の筆で継ぎ目の近くをちょんと触る → 一番近いひびから漆が流れ出す
  S.lacTap = function (x, y) {
    const n = nearest(x, y, 0.45, (s, k) => !s.doodle);
    if (!n || n.s.lac[n.k] > 0) return false;
    const f = { budget: 0.45, amt: 1, col: 0 };
    enter('lac', n.s, n.k, f);
    spawn('lac', n.s, n.k, 1, f);
    spawn('lac', n.s, n.k, -1, f);
    return true;
  };

  function nearest(x, y, R, pred) {
    const G = F.G;
    let best = null, bd = R * R;
    for (const s of G.strands) {
      for (let k = 0; k < s.n; k++) {
        if (pred && !pred(s, k)) continue;
        const dx = s.xy[2 * k] - x, dy = s.xy[2 * k + 1] - y;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = { s, k, d: Math.sqrt(d) }; }
      }
    }
    return best;
  }
  S.nearest = nearest;

  // 粉の筆: 漆の上だけに粉がつく。ゆっくり＝たっぷり、速い＝少なく飛び散る。
  S.powStroke = function (ax, ay, bx, by, P, color) {
    const G = F.G;
    const travel = Math.hypot(bx - ax, by - ay);
    if (travel <= 0) return;
    const rate = P.speed < 1.5 ? 2.0 : P.speed < 4 ? 1.6 : 1.0;
    const R = K.POW_R, rr = R * R;
    let onLac = false, onBare = false;
    const born = [];
    for (const s of G.strands) {
      for (let k = 0; k < s.n; k++) {
        const d2 = F.distToSeg2(s.xy[2 * k], s.xy[2 * k + 1], ax, ay, bx, by);
        if (d2 >= rr) continue;
        const amt = travel * rate * (1 - (0.5 * Math.sqrt(d2)) / R);
        if (s.lac[k] === 0) { if (!s.doodle) { onBare = true; G.spillAcc += amt * 0.35; } continue; }
        onLac = true;
        const g0 = s.gold[k];
        deposit(s, k, amt, color, false);
        if (g0 < K.G_MIN && s.gold[k] >= K.G_MIN) born.push(s, k);
        G.pathsDirty = true;
      }
    }
    const c = G.chip;
    if (c.lac > 0 && F.distToSeg2(c.center[0], c.center[1], ax, ay, bx, by) < (R + 0.05) * (R + 0.05)) {
      depositChip(travel * rate, color);
      onLac = true;
      G.pathsDirty = true;
    }
    for (const m of G.prints.concat(G.drips)) {
      if (F.distToSeg2(m.x, m.y, ax, ay, bx, by) < rr) {
        const g0 = m.gold;
        depositMess(m, travel * rate, color);
        if (g0 < K.G_MIN && m.gold >= K.G_MIN) {
          fx().burstStars(G.bc.x + m.x * G.R0, G.bc.y + m.y * G.R0, 1);
          onLac = true;
        }
      }
    }
    for (let i = 0; i < born.length; i += 2) {
      const s = born[i], k = born[i + 1];
      const f = { budget: P.demo ? 3 : 0.55, col: color, demo: P.demo, id: ++G.fid };
      f.amt = P.demo ? 1.0 : Math.min(0.95, Math.max(0.45, s.gold[k])) * 0.9;
      s.pv[k] = f.id;
      const L = s.links[k];
      if (L) for (const [o, ok] of L) if (canEnter('pow', o, ok, f)) { enter('pow', o, ok, f); spawn('pow', o, ok, 1, f); spawn('pow', o, ok, -1, f); }
      if (s.chip && k === s.n - 1) chipApply('pow', f.amt, color);
      spawn('pow', s, k, 1, f);
      spawn('pow', s, k, -1, f);
    }
    const rb = Math.hypot(bx, by);
    if (!onLac && rb < 1) G.spillAcc += travel * 0.25;
    if (P.speed > 4.5 || rb > 1.02) { G.flyAcc += travel * (rb > 1.02 ? 0.6 : 0.35); G.flyDir = Math.atan2(by, bx); }
    if ((onBare || (!onLac && rb < 1)) && ev('bare', 0.6)) A().spill();
    S.settleSpills(color);
    return born.length > 0;
  };

  // 粉の筆で長押し → 粉をどさっと出しすぎる（こぼれる）
  S.powHold = function (x, y, P, dt, color) {
    const G = F.G;
    G.spillAcc += dt * 0.9;
    if (Math.random() < 0.4) {
      fx().addPart({
        x: G.bc.x + x * G.R0, y: G.bc.y + y * G.R0, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60,
        life: 0.7, max: 0.7, size: 1.5 + Math.random() * 2, kind: 3, col: color,
      });
    }
    S.settleSpills(color);
  };

  // 粉の筆でちょんと触る → 一番近い漆の継ぎ目へ粉が走る（漆がないとこぼれる）
  S.powTap = function (x, y, color) {
    const G = F.G;
    if (Math.hypot(x, y) > 1.15) return false;
    const n = nearest(x, y, 0.5, (s, k) => !s.doodle || s.lac[k] > 0);
    if (!n) return false;
    const s = n.s, k = n.k;
    if (s.lac[k] === 0) {
      dropPowder(s.xy[2 * k], s.xy[2 * k + 1], 0.35, color);
      S.settleSpills(color);
      if (ev('bare', 0.4)) A().spill();
      return false;
    }
    if (s.gold[k] >= K.G_MIN) return false;
    deposit(s, k, 0.55, color, false);
    if (s.gold[k] < K.G_MIN) return false;
    const f = { budget: 0.5, col: color, amt: Math.min(0.9, s.gold[k]) * 0.9, id: ++G.fid };
    s.pv[k] = f.id;
    spawn('pow', s, k, 1, f);
    spawn('pow', s, k, -1, f);
    G.pathsDirty = true;
    return true;
  };

  // 布: 汚れを拭く／落ち着いた粉を磨く。粉が落ち着く前に拭くとこすれ、強くこすりすぎると金がはげる。
  S.clothStroke = function (ax, ay, bx, by, P) {
    const G = F.G, now = G.t;
    const travel = Math.hypot(bx - ax, by - ay);
    if (travel <= 0) return;
    const hard = P.speed > 5;
    const R = K.CLOTH_R, rr = R * R;
    let smear = false, worn = false, thinned = false, erased = false, shine = false;
    const bornPol = [];
    for (const s of G.strands.slice()) {
      let changed = false;
      for (let k = 0; k < s.n; k++) {
        if (F.distToSeg2(s.xy[2 * k], s.xy[2 * k + 1], ax, ay, bx, by) >= rr) continue;
        if (s.gold[k] >= K.G_MIN) {
          if (now - s.goldT[k] < K.T_SET) {
            const d = Math.min(s.gold[k], travel * 1.6);
            s.gold[k] -= d;
            G.spillAcc += d * 0.8;
            if (s.gold[k] < K.G_MIN) s.gold[k] = 0;
            smear = true;
          } else {
            const p0 = s.pol[k];
            s.pol[k] += travel * (hard ? 2.8 : 1.6);
            if (p0 < K.POL_OK && s.pol[k] >= K.POL_OK) { bornPol.push(s, k); shine = true; }
            if (s.pol[k] > (hard ? 1.2 : 1.7)) {
              s.gold[k] = Math.max(0.16, s.gold[k] - travel * (hard ? 1.8 : 0.9));
              s.pol[k] = Math.min(s.pol[k], 2.4);
              worn = true;
            }
          }
          changed = true;
        } else if (s.lac[k] > 0) {
          if (s.doodle) {
            s.lacE[k] -= travel * 2.2;
            if (s.lacE[k] < -0.35) { s.lac[k] = 0; erased = true; }
            changed = true;
          } else if (s.lac[k] > 1 && stage(s.lacT[k], now) <= 1) {
            s.lacE[k] -= travel * 1.4;
            if (s.lacE[k] < -0.5) { s.lac[k] -= 1; s.lacE[k] = 0; thinned = true; }
            changed = true;
          }
        }
      }
      if (changed) G.pathsDirty = true;
      if (s.doodle && changed) {
        let any = false;
        for (let k = 0; k < s.n; k++) if (s.lac[k] > 0) { any = true; break; }
        if (!any) removeDoodle(s);
      }
    }
    const c = G.chip;
    if (c.gold >= K.G_MIN && F.distToSeg2(c.center[0], c.center[1], ax, ay, bx, by) < rr) {
      if (now - c.goldT < K.T_SET) { c.gold = Math.max(0, c.gold - travel * 1.6); smear = true; }
      else { const p0 = c.pol; c.pol += travel * (hard ? 2.8 : 1.6); if (p0 < K.POL_OK && c.pol >= K.POL_OK) shine = true; }
      G.pathsDirty = true;
    }
    // 汚れ（指紋・たれ・こぼれた粉）を拭く
    let cleaned = 0;
    const wipe = (list, keepGold) => list.filter((m) => {
      if (F.distToSeg2(m.x, m.y, ax, ay, bx, by) >= (R + (m.r || 0)) * (R + (m.r || 0))) return true;
      const gilded = keepGold && m.gold >= K.G_MIN && now - m.goldT >= K.T_SET;
      m.dirt -= travel * (gilded ? 0.9 : 2.4);
      if (gilded) m.pol = Math.min(2, m.pol + travel * 1.6);
      if (m.dirt > 0) return true;
      cleaned++;
      fx().burstStars(G.bc.x + m.x * G.R0, G.bc.y + m.y * G.R0, 2);
      return false;
    });
    G.prints = wipe(G.prints, true);
    G.drips = wipe(G.drips, true);
    G.spills = wipe(G.spills, false);
    const f = { budget: P.demo ? 3 : 0.45, amt: 1, col: 0 };
    for (let i = 0; i < bornPol.length; i += 2) {
      const s = bornPol[i], k = bornPol[i + 1];
      spawn('pol', s, k, 1, f);
      spawn('pol', s, k, -1, f);
      const L = s.links[k];
      if (L) for (const [o, ok] of L) if (canEnter('pol', o, ok, f)) { enter('pol', o, ok, f); spawn('pol', o, ok, 1, f); spawn('pol', o, ok, -1, f); }
    }
    S.settleSpills(0);
    if (cleaned && ev('clean', 0.15)) A().squeak();
    if (smear && ev('smear', 0.35)) A().smear();
    if (shine && ev('shine', 0.2)) A().kiran();
    if (worn && ev('worn', 0.6)) A().smear();
    if ((thinned || erased) && ev('thin', 0.3)) A().squeak();
    return { smear, worn, cleaned };
  };

  // 手: さわる。ぬれた漆→指紋がつき、指にも漆がつく（そのまま他を触ると汚れが広がる）。
  S.handDown = function (x, y) {
    const G = F.G, now = G.t;
    const rb = Math.hypot(x, y);
    if (rb > 1.03) return 'table';
    const n = nearest(x, y, K.HAND_R, (s, k) => s.lac[k] > 0);
    let mess = null;
    for (const m of G.drips.concat(G.prints)) {
      if (m.ink === 0 && m.gold < K.G_MIN && stage(m.lacT, now) <= 1 && Math.hypot(m.x - x, m.y - y) < (m.r || m.s) + 0.03) mess = m;
    }
    if (n) {
      const s = n.s, k = n.k;
      if (s.gold[k] >= K.G_MIN) {
        if (now - s.goldT[k] < K.T_SET) {
          // 落ち着く前の粉をさわる → 指に粉がつき、そこはこすれる
          for (const o of G.strands) {
            for (let j = 0; j < o.n; j++) {
              if (o.gold[j] < K.G_MIN) continue;
              if (Math.hypot(o.xy[2 * j] - x, o.xy[2 * j + 1] - y) < K.HAND_R * 1.3) o.gold[j] = Math.max(0.14, o.gold[j] - 0.4);
            }
          }
          G.finger = { ink: 1, col: s.col[k], n: 2 };
          G.pathsDirty = true;
          return 'smudge';
        }
        return s.pol[k] >= K.POL_OK ? 'shine' : 'tap';
      }
      const st = stage(s.lacT[k], now);
      if (st <= 1) {
        addPrint(x, y, 0, 0, st === 0 ? 1 : 0.6, s.lacT[k]);
        G.finger = { ink: 0, col: 0, n: st === 0 ? 3 : 1 };
        return 'print';
      }
      return 'tap';
    }
    if (mess) {
      addPrint(x, y, 0, 0, 1, mess.lacT);
      G.finger = { ink: 0, col: 0, n: 3 };
      return 'print';
    }
    if (G.finger.n > 0) {
      addPrint(x, y, G.finger.ink, G.finger.col, 0.85, now);
      G.finger.n -= 1;
      return 'print';
    }
    return 'poke';
  };

  // 汚れた指でなでると、指のあとが伸びる
  S.handDrag = function (ax, ay, bx, by, P) {
    const G = F.G, now = G.t;
    const travel = Math.hypot(bx - ax, by - ay);
    P.smearAcc = (P.smearAcc || 0) + travel;
    if (P.smearAcc < 0.075) return false;
    P.smearAcc = 0;
    if (Math.hypot(bx, by) > 1) return false;
    const n = nearest(bx, by, K.HAND_R, (s, k) => s.lac[k] > 0 && s.gold[k] < K.G_MIN && stage(s.lacT[k], now) === 0);
    if (n) G.finger = { ink: 0, col: 0, n: Math.max(G.finger.n, 2) };
    if (G.finger.n <= 0) return false;
    addPrint(bx, by, G.finger.ink, G.finger.col, 0.7, now, Math.atan2(by - ay, bx - ax) + Math.PI / 2, 1.5);
    G.finger.n -= 0.5;
    if (G.finger.n <= 0) G.finger.ink = -1;
    return true;
  };

  // ---------------- 集計 ----------------
  S.stats = function () {
    const G = F.G, now = G.t;
    let L = 0, lac = 0, gl = 0, wet = 0, unset = 0, pol = 0, bare = 0;
    for (const s of G.cracks) {
      for (let k = 0; k < s.n - 1; k++) {
        const l = s.seg[k];
        L += l;
        if (s.lac[k] <= 0 || s.lac[k + 1] <= 0) continue;
        lac += l;
        const g = Math.min(s.gold[k], s.gold[k + 1]);
        if (g >= K.G_MIN) {
          gl += l;
          if (now - Math.max(s.goldT[k], s.goldT[k + 1]) < K.T_SET) unset += l;
          if (Math.min(s.pol[k], s.pol[k + 1]) >= K.POL_OK) pol += l;
        } else {
          bare += l;
          if (stage(Math.max(s.lacT[k], s.lacT[k + 1]), now) === 0) wet += l;
        }
      }
    }
    L = L || 1;
    return {
      lac: lac / L, gold: gl / L, unset: unset / L, pol: pol / L,
      wetShare: bare > 0 ? wet / bare : 0, bare: bare / L,
      mess: G.prints.filter((m) => m.gold < K.G_MIN).length + G.drips.filter((m) => m.gold < K.G_MIN).length + G.spills.length,
    };
  };

  // 次にやるとよいこと（道具箱で光らせる・手本の手が見せる）
  S.suggest = function (st) {
    if (st.lac < 0.9) return 'lac';
    if (st.gold < st.lac * 0.85) return st.wetShare > 0.5 ? 'wait' : 'pow';
    if (st.unset > 0.08) return 'wait';
    return 'cloth';
  };

  // 仕上がりの判定（星の数・色のテーマ・特徴）
  S.evaluate = function () {
    const G = F.G;
    let L = 0, gl = 0, q = 0, thick = 0, dull = 0, sparse = 0, pol = 0, worn = 0;
    const colLen = new Float32Array(11);
    for (const s of G.cracks) {
      for (let k = 0; k < s.n - 1; k++) {
        const l = s.seg[k];
        L += l;
        if (s.lac[k] > 0 && s.lac[k + 1] > 0 && Math.max(s.lac[k], s.lac[k + 1]) >= 2) thick += l;
        const g = Math.min(s.gold[k], s.gold[k + 1]);
        if (g < K.G_MIN) continue;
        gl += l;
        const amtQ = g < K.G_THIN ? 0.45 : g < K.G_RICH ? 0.84 : 1;
        const p = (s.pol[k] + s.pol[k + 1]) / 2;
        const polQ = p < 0.3 ? 0.72 : p < K.POL_OK ? 0.86 : p > 1.6 ? 0.8 : 1;
        const d = (s.dull[k] + s.dull[k + 1]) / 2;
        q += l * amtQ * polQ * (1 - 0.45 * d);
        if (d > 0.5) dull += l;
        if (g < K.G_THIN) sparse += l;
        if (p >= K.POL_OK) pol += l;
        if (p > 1.5) worn += l;
        colLen[s.col[k]] += l;
      }
    }
    let doodle = 0;
    for (const s of G.doodles) for (let k = 0; k < s.n - 1; k++) if (Math.min(s.gold[k], s.gold[k + 1]) >= K.G_MIN) doodle += s.seg[k];
    const raw = (list) => list.filter((m) => m.gold < K.G_MIN).length;
    const printsGold = G.prints.length - raw(G.prints), dripsGold = G.drips.length - raw(G.drips);
    const mess = raw(G.prints) + raw(G.drips) + G.spills.length;
    L = L || 1;
    const g0 = gl || 1;
    // 色のテーマ
    let rainbow = 0;
    for (let c = 5; c < 11; c++) rainbow += colLen[c];
    const solid = [0, 1, 2, 3, 4].map((c) => [c, colLen[c]]).sort((a, b) => b[1] - a[1]);
    const used = solid.filter((x) => x[1] > g0 * 0.12).length + (rainbow > g0 * 0.12 ? 1 : 0);
    let theme, cols;
    if (rainbow >= g0 * 0.35 || used >= 3) { theme = 'niji'; cols = [5, 7, 9]; }
    else if (solid[0][1] >= g0 * 0.6) { theme = ['kin', 'gin', 'momo', 'sora', 'midori'][solid[0][0]]; cols = [solid[0][0]]; }
    else { theme = 'mix'; cols = [solid[0][0], solid[1][0]]; }
    const score = q / L - Math.min(0.25, mess * 0.03);
    const grade = score >= 0.74 ? 3 : score >= 0.46 ? 2 : 1;
    return {
      cover: gl / L, score: +score.toFixed(3), grade, theme, cols,
      thick: thick / L >= 0.3, dull: dull / g0 >= 0.4, sparse: sparse / g0 >= 0.4, worn: worn / g0 >= 0.25,
      polish: pol / g0, prints: printsGold, drips: dripsGold, doodle: doodle >= 0.3, spills: G.spills.length,
      mess, yobi: !!G.yobi, fits: G.fits || 0,
    };
  };
})();
