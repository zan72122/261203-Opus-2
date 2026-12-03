// f64 カービングキャンドル — シーン2：カービング
//   温度（ランプで温める／扇風機で冷ます／時間で冷める）でできばえが変わる。
//   押している長さ＝彫る深さ。熱すぎると「くたっ」、冷えすぎると「ぱきっ」。どちらも直せる。
(function () {
  'use strict';
  const F = window.F64;
  const TAU = Math.PI * 2;
  const L = F.L;
  const SP = F.sp;
  const bt = F.bt;
  const SWEET = 0.5; // 右手前

  // 温度のめやす（0 = つめたい … 1 = とけそう）
  const H = (F.HEAT = { failHot: 0.8, mehHot: 0.66, okHot: 0.56, okCold: 0.38, mehCold: 0.28, failCold: 0.18 });
  // 彫ったときの温度 → できばえ
  function judge(h) {
    if (h >= H.failHot) return { q: 0, fail: 'hot', dr: 1, pf: 1, crk: 0 };
    if (h >= H.mehHot) return { q: 1, dr: 0.42, pf: 1, crk: 0 };
    if (h >= H.okHot) return { q: 2, dr: 0.12, pf: 1, crk: 0 };
    if (h >= H.okCold) return { q: 3, dr: 0, pf: 1, crk: 0 };
    if (h >= H.mehCold) return { q: 2, dr: 0, pf: 0.84, crk: 0 };
    if (h >= H.failCold) return { q: 1, dr: 0, pf: 0.68, crk: 1 };
    return { q: 0, fail: 'cold', dr: 0, pf: 1, crk: 0 };
  }
  F.judgeHeat = judge;
  // 押している時間 → 深さ（0..1.6、1 で芯に届く）
  const DF = [[0, 0.18], [0.35, 0.42], [0.9, 0.72], [1.7, 1.07], [2.3, 1.6]];
  function depthFrac(t) {
    for (let k = 1; k < DF.length; k++) {
      if (t <= DF[k][0]) return F.lerp(DF[k - 1][1], DF[k][1], (t - DF[k - 1][0]) / (DF[k][0] - DF[k - 1][0]));
    }
    return DF[DF.length - 1][1];
  }
  function depthLevel(t) {
    return t < 0.35 ? 0 : t < 0.9 ? 1 : t < 1.7 ? 2 : 3;
  }
  const AIM_MAX = 2.3;

  const Peel = (F.PeelScene = {
    enter(arg) {
      const cd = (this.cd = arg.cd);
      cd.makePetals();
      cd.buildTextures();
      cd.wet = 0;
      cd.flat = 0; // 底の丸い滴だまりは、自分で切り落とす
      this.heat = arg.heat !== undefined ? arg.heat : 0.6;
      this.from = { cx: arg.cx, topY: arg.topY, sc: arg.sc };
      this.swing0 = arg.swing || 0;
      this.t = 0;
      this.phase = 'zoom';
      this.pt = 0;
      this.rot = 0;
      this.idle = 0;
      this.aim = null;
      this.cutting = null;
      this.queued = null;
      this.sparks = [];
      this.puffs = [];
      this.drops = [];
      this.crumbs = [];
      this.winds = [];
      this.pieces = [];
      this.nub = null;
      this.trim = null;
      this.knifeA = 0;
      this.knifeX = 0;
      this.knifeY = 0;
      this.sweep = -1;
      this.curlCount = 0;
      this.firstCutAt = -1;
      this.hotT = 0;
      this.coldT = 0;
      this.hint = null;
      this.lamp = { on: 0, held: false, glow: 0, pulse: 0 };
      this.fan = { on: 0, held: false, spin: 0, ang: 0, pulse: 0 };
      this.texK = 0;
      this.lay();
    },
    lay() {
      const W = L.W, Hh = L.H, m = L.m;
      const r = (this.toolR = m * 0.064);
      const ty = L.tableY;
      const lx = L.port ? W * 0.12 : W * 0.1, fx = L.port ? W * 0.88 : W * 0.9;
      Object.assign(this.lamp, { x: lx, base: ty + Hh * 0.035, hx: lx + r * 0.35, hy: ty - r * 1.6 });
      Object.assign(this.fan, { x: fx, base: ty + Hh * 0.035, hx: fx - r * 0.1, hy: ty - r * 1.6 });
      this.th = { x: m * 0.075, y0: Hh * 0.1, y1: Hh * 0.44, w: m * 0.032 };
    },
    resize() {
      this.lay();
    },
    view() {
      const e = this.phase === 'zoom' ? F.easeInOut(this.pt) : 1;
      return {
        cx: F.lerp(this.from.cx, L.peelCx, e),
        topY: F.lerp(this.from.topY, L.peelTopY, e),
        sc: F.lerp(this.from.sc, L.peelSc, e),
        rot: this.rot,
        sweep: this.sweep,
      };
    },
    remaining() {
      let n = 0;
      for (const p of this.cd.petals) if (p.state === 0 && !p.aiming) n++;
      return n;
    },
    busy() {
      if (this.aim || this.cutting || this.trim) return true;
      for (const p of this.cd.petals) if (p.state === 1 || p.state === 2) return true;
      for (const pc of this.pieces) if (pc.fly || !pc.land) return true;
      return false;
    },
    droopy() {
      for (const p of this.cd.petals) if (p.state === 3 && p.drT > 0.3) return p;
      return null;
    },
    pickPetal(tier) {
      let best = null, bd = 1e9;
      for (const p of this.cd.petals) {
        if (p.state !== 0 || p.aiming) continue;
        if (tier !== undefined && p.kind !== tier) continue;
        const a = F.wrapAngle(p.phi - this.rot);
        const c = Math.cos(a);
        const d = Math.abs(F.wrapAngle(a - SWEET)) + (c < 0.15 ? 3 : 0);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      return best;
    },

    // ---------------- 入力 ----------------
    onDown(x, y) {
      this.idle = 0;
      if (this.phase !== 'carve') return;
      if (this.hitTool(this.lamp, x, y)) return this.pressTool('lamp');
      if (this.hitTool(this.fan, x, y)) return this.pressTool('fan');
      const pc = this.hitPiece(x, y);
      if (pc) return this.tapPiece(pc);
      const v = this.view();
      // 底の滴だまり
      const R = this.cd.Rvis * v.sc;
      const by = v.topY + v.sc * F.CE;
      if (this.cd.flat < 0.5 && !this.trim && Math.abs(x - v.cx) < R * 1.6 && y > by - v.sc * 0.07 && y < by + v.sc * 0.14) {
        return this.startTrim();
      }
      this.tapCandle(x, y, false);
    },
    tapCandle(x, y, instant) {
      const v = this.view();
      const hp = this.hitPetal(x, y, v);
      if (hp) return this.retap(hp);
      if (this.aim || this.cutting) {
        this.queued = { x, y };
        return;
      }
      const np = this.chooseUncut(x, y, v);
      if (np) {
        this.startAim(np);
        if (instant) this.commit();
        return;
      }
      // 全部めくれたあとは、触ったところのいちばん近い花びら
      const R = this.cd.Rvis * v.sc;
      if (Math.abs(x - v.cx) < R + v.sc * 0.4 && y > v.topY - v.sc * 0.1 && y < v.topY + v.sc * 1.1) {
        const near = this.nearestPetal(x, y, v);
        if (near) this.retap(near);
      }
    },
    onMove() {},
    onUp() {
      this.lamp.held = false;
      this.fan.held = false;
      if (this.aim && !this.aim.auto) this.commit();
    },
    hitTool(tl, x, y) {
      const r = this.toolR;
      if (Math.hypot(x - tl.hx, y - tl.hy) < r * 1.7) return true;
      return Math.abs(x - tl.x) < r * 1.0 && y > tl.hy && y < tl.base + r * 0.5;
    },
    pressTool(name) {
      const tl = this[name];
      tl.held = true;
      tl.on = Math.min(4, tl.on + 0.9);
      tl.pulse = 0;
      tl.taps = (tl.taps || 0) + 1;
      if (name === 'lamp') {
        F.audio.warm();
        F.discover('lamp');
      } else {
        F.audio.fan();
        F.discover('fan');
      }
    },
    hitPiece(x, y) {
      let best = null, bd = L.m * 0.085;
      for (const pc of this.pieces) {
        if (pc.fly) continue;
        const d = Math.hypot(x - pc.x, y - pc.y);
        if (d < bd) {
          bd = d;
          best = pc;
        }
      }
      return best;
    },
    gridPt(p, fj) {
      const j = Math.round(F.TEXINFO.NS * fj);
      const id = j * (F.TEXINFO.NT + 1) + F.TEXINFO.NT / 2;
      return { x: p.gx[id], y: p.gy[id], z: p.wz[id] };
    },
    hitPetal(x, y, v) {
      const R = this.cd.Rvis * v.sc;
      const inBody = Math.abs(x - v.cx) < R;
      const thr = Math.max(L.m * 0.055, v.sc * 0.085);
      let best = null, bd = thr;
      for (const p of this.cd.petals) {
        if (p.state !== 3) continue;
        for (const fj of [0.2, 0.4, 0.6, 0.8, 0.95]) {
          const q = this.gridPt(p, fj);
          if (inBody && q.z < -0.02) continue;
          const d = Math.hypot(x - q.x, y - q.y);
          if (d < bd) {
            bd = d;
            best = p;
          }
        }
      }
      return best;
    },
    nearestPetal(x, y, v) {
      let best = null, bd = 1e9;
      for (const p of this.cd.petals) {
        if (p.state !== 3) continue;
        const q = this.gridPt(p, 0.5);
        const d = Math.hypot(x - q.x, y - q.y) + (q.z < 0 ? v.sc * 0.2 : 0);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      return best;
    },
    chooseUncut(x, y, v) {
      const R = this.cd.Rvis * v.sc;
      const onBody = Math.abs(x - v.cx) < R * 1.35 && y > v.topY - v.sc * 0.05 && y < v.topY + v.sc * (F.CE + 0.05);
      if (!onBody) return this.pickPetal();
      const my = 1 - (y - v.topY) / (v.sc * F.CE);
      const tier = my >= 0.5 ? 0 : 1;
      const at = Math.asin(F.clamp((x - v.cx) / R, -1, 1));
      let best = null, bd = 1e9;
      for (let pass = 0; pass < 2 && !best; pass++) {
        for (const p of this.cd.petals) {
          if (p.state !== 0 || p.aiming) continue;
          if (pass === 0 && p.kind !== tier) continue;
          const a = F.wrapAngle(p.phi - this.rot);
          if (Math.cos(a) < -0.3) continue;
          const d = Math.abs(F.wrapAngle(a - at));
          if (d < bd) {
            bd = d;
            best = p;
          }
        }
      }
      return best || this.pickPetal();
    },

    // ---------------- 彫る ----------------
    startAim(p, auto) {
      p.aiming = true;
      this.aim = { p, t: 0, lvl: 0, rings: 0, auto: auto || 0 };
    },
    commit() {
      const a = this.aim;
      if (!a) return;
      this.aim = null;
      const p = a.p;
      p.aiming = false;
      p.dl = depthLevel(a.t);
      const j = judge(this.heat);
      p.q = j.q;
      p.drT = j.dr;
      p.pf = j.pf;
      p.crk0 = j.crk;
      p.fail = j.fail || '';
      p.spT = 0;
      p.fixed = 0;
      p.state = 1;
      p.cut = 0;
      p.lift = 0;
      this.cutting = p;
      if (this.firstCutAt < 0) this.firstCutAt = F.clock;
      F.audio.slice();
      F.discover(['shallow', 'normal', 'deep', 'hole'][p.dl]);
      if (p.dl === 3) {
        F.audio.poke();
        this.addCrumbs(this.knifeX, this.knifeY, 10, [255, 250, 240]);
      }
    },
    breakOff(p, why) {
      const v = this.view();
      let q;
      if (p.state === 3 || p.state === 1) q = this.gridPt(p, p.state === 1 ? 0.75 : 0.4);
      if (!q || !isFinite(q.x) || (q.x === 0 && q.y === 0)) q = F.surfacePoint(this.cd, v, p.phi, p.yb + p.L * 0.6);
      p.state = 4;
      p.off = why;
      p.P = 0;
      p.dr = p.drT = 0;
      p.spv = p.spT = 0;
      p.q = 0;
      const cd = this.cd, n = cd.layers.length;
      const nc = [2, 4, 6, 7][p.dl];
      const cols = [];
      for (let k = 0; k < nc; k++) cols.push(k < n ? F.WAX[cd.layers[n - 1 - k]] : F.CORE);
      const dir = q.x < v.cx ? -1 : 1;
      this.pieces.push({
        p,
        x: q.x,
        y: q.y,
        vx: dir * L.m * (0.12 + Math.random() * 0.15),
        vy: -L.m * 0.25,
        rot: Math.random() * TAU,
        rv: (Math.random() - 0.5) * 9,
        land: false,
        bounce: 0,
        ty: L.tableY + L.H * (0.035 + Math.random() * 0.06),
        r: v.sc * 0.06 * (p.kind === 0 ? 1 : 0.9),
        cols,
        fly: null,
        hop: 0,
        hopV: 0,
        hopY: 0,
        dir,
      });
      if (why === 'crack') {
        F.audio.crack();
        this.addCrumbs(q.x, q.y, 12, [250, 250, 255]);
        this.lamp.pulse = 2;
        F.discover('crack');
      } else {
        F.audio.popOff();
        F.discover('pop');
      }
    },
    // もう一度さわった花びら（状態と温度で結果が変わる）
    retap(p) {
      if (p.state !== 3) return;
      const h = this.heat;
      if (p.drT > 0.3) {
        if (h < H.mehHot) {
          // くたっとした花びらを巻き直す（修理）
          p.drT = 0;
          p.q = Math.max(p.q, 2);
          p.fixed++;
          p.wob = 0.35;
          F.audio.curl(this.curlCount++);
          F.sparks.add(this.sparks, p.tipX, p.tipY, 8, L.m * 0.3, null);
          F.discover('fix');
        } else {
          // まだ熱くてぷるん
          p.wob = 0.6;
          F.audio.knock();
          this.addPuff(p.tipX, p.tipY, 3);
          this.fan.pulse = 2;
        }
        return;
      }
      if (h >= H.failHot) {
        p.drT = 1;
        p.q = 0;
        p.wob = 0.4;
        F.audio.droop();
        F.discover('droop');
        this.fan.pulse = 2;
        return;
      }
      if (h < H.failCold) return this.breakOff(p, 'crack');
      if (p.spT < 2) {
        p.spT++;
        p.wob = 0.25;
        F.audio.spiral();
        F.sparks.add(this.sparks, p.tipX, p.tipY, 4, L.m * 0.2, null);
        F.discover('spiral');
        return;
      }
      this.breakOff(p, 'pop');
    },
    tapPiece(pc) {
      if (pc.fly) return;
      if (this.heat >= H.mehCold) {
        pc.fly = { t: 0, x0: pc.x, y0: pc.y };
        F.audio.pop();
      } else {
        // 冷えていてくっつかない → こつん（ランプが光って知らせる）
        pc.hopV = -L.m * 0.5;
        F.audio.knock();
        this.lamp.pulse = 2;
        const v = this.view();
        for (let k = 0; k < 4; k++) this.addFlake(v);
      }
    },
    startTrim() {
      this.trim = { t: 0 };
      F.audio.slice();
    },

    // ---------------- 粒 ----------------
    addPuff(x, y, n) {
      for (let k = 0; k < n; k++) {
        this.puffs.push({
          x: x + (Math.random() - 0.5) * L.m * 0.04,
          y,
          vx: (Math.random() - 0.5) * L.m * 0.03,
          vy: -L.m * (0.06 + Math.random() * 0.05),
          life: 0,
          dur: 1.6 + Math.random(),
          size: L.m * (0.06 + Math.random() * 0.05),
        });
      }
    },
    addCrumbs(x, y, n, col) {
      for (let k = 0; k < n; k++) {
        const a = Math.random() * TAU;
        const sp = L.m * (0.1 + Math.random() * 0.25);
        this.crumbs.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - L.m * 0.2, life: 0, dur: 0.9 + Math.random() * 0.5, s: L.m * (0.004 + Math.random() * 0.005), col });
      }
    },
    addFlake(v) {
      const R = this.cd.Rvis * v.sc;
      this.crumbs.push({
        x: v.cx + (Math.random() - 0.5) * R * 2.2,
        y: v.topY + Math.random() * v.sc * F.CE,
        vx: 0,
        vy: -L.m * 0.02,
        life: 0,
        dur: 1.2,
        s: L.m * 0.008,
        col: [200, 228, 255],
        flake: true,
      });
    },

    // ---------------- 更新 ----------------
    update(dt) {
      this.t += dt;
      this.idle += dt;
      const cd = this.cd;
      const v = this.view();
      F.sparks.upd(this.sparks, dt);
      if (this.phase === 'zoom') {
        this.pt += dt / 1.3;
        this.swing0 *= Math.pow(0.05, dt);
        F.bgDirty = true;
        // 深さ別の切り口を 1 フレームに 1 つずつ先に作っておく
        if (this.texK < 4) cd.texLevel(this.texK++);
        if (this.pt >= 1) {
          this.pt = 0;
          this.phase = 'carve';
          this.idle = 0;
          F.dropBG('dip');
          F.bgDirty = true;
        }
      }
      this.updHeat(dt);
      this.updTools(dt, v);
      // 底を切る
      if (this.trim) {
        this.trim.t += dt / 0.7;
        if (this.trim.t >= 0.55 && cd.flat < 0.5) {
          this.nub = { x: v.cx, y: v.topY + v.sc * F.CE, vy: 0, rotv: 2.5, rot: 0, r: cd.Rvis * v.sc * 0.75, land: false, a: 1 };
          cd.flat = 1;
          F.discover('trim');
        }
        if (this.trim.t >= 1) {
          this.trim = null;
          this.idle = Math.max(this.idle, 1.6);
        }
      }
      if (this.nub) {
        const n = this.nub;
        if (!n.land) {
          n.vy += L.H * 2.4 * dt;
          n.y += n.vy * dt;
          n.rot += n.rotv * dt;
          if (n.y > L.tableY + L.H * 0.04) {
            n.y = L.tableY + L.H * 0.04;
            n.land = true;
            F.audio.drip();
          }
        } else n.a = Math.max(0, n.a - dt * 0.6);
      }
      // 回転
      let spin = 0.24;
      if (this.aim) {
        const a = F.wrapAngle(this.aim.p.phi - this.rot);
        spin = Math.cos(a) < 0.2 ? 1.4 : 0.1;
      }
      if (this.phase === 'glaze' || this.phase === 'admire' || this.phase === 'out') spin = 0.45;
      this.rot += spin * dt;
      // 押している間：ナイフがだんだん深く入る
      if (this.aim) {
        const a = this.aim;
        a.t += dt;
        const n = cd.layers.length;
        const rings = Math.min(n + 1, Math.floor(depthFrac(a.t) * n + 1e-6));
        if (rings > a.rings) {
          a.rings = rings;
          F.audio.tick(rings);
        }
        const lvl = depthLevel(a.t);
        if (lvl !== a.lvl) {
          a.lvl = lvl;
          if (lvl === 2) F.sparks.add(this.sparks, this.knifeX, this.knifeY, 4, L.m * 0.15, null);
        }
        if (a.auto && a.t >= a.auto) this.commit();
        else if (a.t >= AIM_MAX) this.commit();
      }
      // 放置の判定（動いている間は放置ではない）
      if (this.busy()) this.idle = Math.min(this.idle, 0.3);
      this.hint = this.phase === 'carve' ? this.computeHint(v) : null;
      if (this.phase === 'carve' && this.hint && this.hint.auto && this.idle > 3.0) this.doAuto(this.hint);
      // 切る・めくる
      for (const p of cd.petals) {
        if (p.state === 1) {
          p.cut = Math.min(1, p.cut + dt / 0.5);
          p.lift = 0.5 * p.cut;
          if (p.fail === 'cold' && p.cut >= 0.42) {
            this.cutting = null;
            this.breakOff(p, 'crack');
            this.afterCut();
            continue;
          }
          if (p.cut >= 1) {
            p.state = 2;
            p.t = 0;
            this.cutting = null;
            F.audio.curl(this.curlCount++);
            this.afterCut();
          }
        } else if (p.state === 2) {
          p.t += dt / 1.05;
          p.P = 0.04 + 0.96 * F.easeOutBack(p.t, 1.6);
          p.lift = 0.5 * Math.max(0, 1 - p.t * 2.2);
          if (p.t > 0.45) p.dr += (p.drT - p.dr) * Math.min(1, dt * 2.5);
          if (p.t >= 1) {
            p.state = 3;
            p.P = 1;
            p.lift = 0;
            p.crk = p.crk0 || 0;
            this.feedback(p);
          }
        } else if (p.state === 3) {
          const ddr = (p.drT - p.dr) * Math.min(1, dt * 2.5);
          p.dr += ddr;
          p.spv += (p.spT - p.spv) * Math.min(1, dt * 4);
          if (Math.abs(ddr) > dt * 0.4) p.wob = Math.max(p.wob, 0.15);
          // 垂れた花びらの先から、熱いロウがぽたり
          if (p.dr > 0.5 && this.heat > 0.6 && Math.random() < dt * 1.2) this.addDrop(p.tipX, p.tipY, cd.outer());
        }
        p.wob *= Math.exp(-dt * 2.6);
        if (p.wob < 0.005) p.wob = 0;
      }
      // かけら
      this.updPieces(dt, v);
      // ナイフ
      if (this.cutting) {
        const p = this.cutting;
        const pt = F.surfacePoint(cd, v, p.phi, p.yb + (1 - p.cut) * p.L);
        this.knifeX = pt.x;
        this.knifeY = pt.y;
        this.knifeA = Math.min(1, this.knifeA + dt * 8);
      } else if (this.aim) {
        const p = this.aim.p;
        const pt = F.surfacePoint(cd, v, p.phi, p.yb + p.L);
        const a = F.wrapAngle(p.phi - this.rot);
        const push = Math.min(1.2, depthFrac(this.aim.t)) * cd.Rvis * v.sc * 0.35;
        this.knifeX = pt.x - Math.sin(a) * push;
        this.knifeY = pt.y + v.sc * 0.004;
        this.knifeA = Math.min(1, this.knifeA + dt * 8);
      } else if (this.knifeA > 0) {
        this.knifeA = Math.max(0, this.knifeA - dt * 5);
        this.knifeX += L.m * 0.5 * dt;
        this.knifeY -= L.m * 0.35 * dt;
      }
      this.updParticles(dt, v);
      // 終わり：全部切り終えて少し待つ → つや出し → 余韻へ
      if (this.phase === 'carve') {
        if (this.remaining() === 0 && !this.busy()) {
          const fix = this.pieces.length > 0 || this.droopy();
          if (this.idle > (fix ? 4.8 : 2.2)) {
            this.phase = 'glaze';
            this.pt = 0;
            F.audio.shine();
          }
        }
      } else if (this.phase === 'glaze') {
        this.pt += dt / 1.8;
        this.sweep = -0.1 + this.pt * 1.4;
        cd.gloss = F.smooth(this.pt);
        if (Math.random() < dt * 14) {
          F.sparks.add(this.sparks, v.cx + (Math.random() - 0.5) * v.sc * 0.5, v.topY + v.sc * (this.sweep * 0.95) * F.CE, 1, L.m * 0.1, null);
        }
        if (this.pt >= 1) {
          this.sweep = -1;
          this.phase = 'admire';
          this.pt = 0;
        }
      } else if (this.phase === 'admire') {
        this.pt += dt;
        if (this.pt > 1.6) {
          this.phase = 'out';
          this.pt = 0;
        }
      } else if (this.phase === 'out') {
        this.pt += dt / 0.9;
        F.fade = F.smooth(this.pt);
        if (this.pt >= 1) {
          if (cd.flat < 0.5) F.discover('noTrim');
          F.go('finale', { cd, pieces: this.pieces.length });
        }
      }
    },
    afterCut() {
      if (this.queued) {
        const q = this.queued;
        this.queued = null;
        this.tapCandle(q.x, q.y, true);
      }
    },
    feedback(p) {
      if (p.fail === 'hot') {
        F.audio.droop();
        this.addDrop(p.tipX, p.tipY, this.cd.outer());
        this.addPuff(p.tipX, p.tipY, 3);
        this.fan.pulse = 2;
        F.discover('droop');
      } else if (p.q === 3) {
        F.audio.great();
        F.sparks.add(this.sparks, p.tipX, p.tipY, 16, L.m * 0.42, null);
        F.discover('great');
      } else if (p.q === 2) {
        F.sparks.add(this.sparks, p.tipX, p.tipY, 7, L.m * 0.3, null);
        F.discover('ok');
      } else {
        F.audio.meh();
        F.sparks.add(this.sparks, p.tipX, p.tipY, 2, L.m * 0.15, null);
        F.discover('meh');
      }
    },
    updHeat(dt) {
      const cd = this.cd;
      let h = this.heat;
      h += ((0.04 - h) * dt) / 30;
      const lampOn = this.lamp.held || this.lamp.on > 0;
      const fanOn = this.fan.held || this.fan.on > 0;
      if (lampOn) h += 0.26 * dt;
      if (fanOn) h -= 0.3 * dt;
      h = F.clamp(h, 0, 1.15);
      this.heat = h;
      cd.hot = F.smooth((h - 0.64) / 0.24);
      cd.frost = F.smooth((0.3 - h) / 0.2);
      cd.wet = cd.hot * 0.55;
      if (this.phase !== 'carve') return;
      // 熱くなりすぎると、巻いた花びらが順にくたっ
      if (h > 0.86) {
        this.hotT += dt;
        if (this.hotT > 0.9) {
          this.hotT = 0;
          const list = cd.petals.filter((p) => p.state === 3 && p.drT < 0.5);
          if (list.length) {
            const p = list[(Math.random() * list.length) | 0];
            p.drT = 1;
            p.q = 0;
            p.wob = 0.3;
            F.audio.droop();
            F.discover('wilt');
          }
        }
      } else this.hotT = -0.3;
      // 冷えすぎると、細いヒビがピキッ（温めると消える）
      if (h < 0.1) {
        this.coldT += dt;
        if (this.coldT > 0.9) {
          this.coldT = 0;
          const list = cd.petals.filter((p) => p.state === 3 && p.crk < 0.5);
          if (list.length) {
            const p = list[(Math.random() * list.length) | 0];
            p.crk = 1;
            p.crkCold = true;
            F.audio.crack();
            F.discover('frost');
          }
        }
      } else this.coldT = 0.5;
      if (h > 0.45) {
        for (const p of cd.petals) {
          if (p.state !== 3 || p.crk <= 0) continue;
          p.crk = Math.max(0, p.crk - dt * 0.5);
          if (p.crk === 0) {
            if (p.q === 1 && !p.crkCold) {
              p.q = 2;
              p.fixed++;
              F.discover('heal');
            }
            p.crkCold = false;
          }
        }
      }
    },
    updTools(dt, v) {
      const lp = this.lamp, fn = this.fan;
      lp.on = Math.max(0, lp.on - dt);
      fn.on = Math.max(0, fn.on - dt);
      lp.pulse = Math.max(0, lp.pulse - dt);
      fn.pulse = Math.max(0, fn.pulse - dt);
      const lOn = lp.held || lp.on > 0, fOn = fn.held || fn.on > 0;
      lp.glow += ((lOn ? 1 : 0) - lp.glow) * Math.min(1, dt * 6);
      fn.spin += ((fOn ? 1 : 0) - fn.spin) * Math.min(1, dt * (fOn ? 4 : 1.2));
      fn.ang += fn.spin * 22 * dt;
      if (fOn && Math.random() < dt * 14) {
        const r = this.toolR;
        this.winds.push({ x: fn.hx - r * 0.4, y: fn.hy + (Math.random() - 0.5) * r * 1.4, life: 0, dur: 0.9 + Math.random() * 0.4, len: L.m * (0.04 + Math.random() * 0.05), snow: Math.random() < 0.35 });
      }
      // 熱いときは湯気、冷たいときは小さな霜のきらめき
      const cd = this.cd;
      if (this.phase !== 'zoom') {
        if (Math.random() < dt * cd.hot * 7) {
          const R = cd.Rvis * v.sc;
          this.addPuff(v.cx + (Math.random() - 0.5) * R * 1.8, v.topY + Math.random() * v.sc * 0.6, 1);
        }
        if (Math.random() < dt * cd.frost * 3) this.addFlake(v);
      }
    },
    addDrop(x, y, col) {
      if (!isFinite(x) || !isFinite(y)) return;
      this.drops.push({ x, y, vy: 0, col, r: L.m * 0.007 });
    },
    updPieces(dt, v) {
      const cd = this.cd;
      for (let i = this.pieces.length - 1; i >= 0; i--) {
        const pc = this.pieces[i];
        if (pc.fly) {
          const f = pc.fly;
          f.t += dt / 0.6;
          const p = pc.p;
          const tg = F.surfacePoint(cd, v, p.phi, p.yb + p.L * 0.25);
          const e = F.easeInOut(Math.min(1, f.t));
          const cxp = (f.x0 + tg.x) / 2, cyp = Math.min(f.y0, tg.y) - L.m * 0.2;
          pc.x = (1 - e) * (1 - e) * f.x0 + 2 * (1 - e) * e * cxp + e * e * tg.x;
          pc.y = (1 - e) * (1 - e) * f.y0 + 2 * (1 - e) * e * cyp + e * e * tg.y;
          pc.rot += dt * 6;
          if (f.t >= 1) {
            // ぺたっ → もう一度くるんと巻く
            this.pieces.splice(i, 1);
            p.state = 2;
            p.t = 0;
            p.P = 0.04;
            p.cut = 1;
            p.lift = 0;
            p.drT = p.dr = 0;
            p.spT = p.spv = 0;
            p.pf = 1;
            p.crk = p.crk0 = 0;
            p.fail = '';
            p.q = 2;
            p.fixed++;
            p.off = '';
            F.audio.stick();
            F.sparks.add(this.sparks, tg.x, tg.y, 8, L.m * 0.3, null);
            F.discover('stick');
          }
          continue;
        }
        if (!pc.land) {
          pc.vy += L.H * 2.2 * dt;
          pc.x += pc.vx * dt;
          pc.y += pc.vy * dt;
          pc.rot += pc.rv * dt;
          if (pc.y >= pc.ty) {
            pc.y = pc.ty;
            if (pc.bounce < 1 && pc.vy > L.H * 0.3) {
              pc.vy = -pc.vy * 0.3;
              pc.vx *= 0.5;
              pc.bounce++;
              F.audio.knock();
            } else {
              pc.land = true;
              pc.rv = 0;
            }
          }
        }
        // こつん（はねる）
        pc.hopV += L.H * 2.4 * dt;
        pc.hopY = Math.min(0, pc.hopY + pc.hopV * dt);
        if (pc.hopY >= 0) pc.hopV = 0;
        pc.x = F.clamp(pc.x, L.m * 0.05, L.W - L.m * 0.05);
      }
    },
    updParticles(dt, v) {
      const fOn = this.fan.held || this.fan.on > 0;
      for (let i = this.puffs.length - 1; i >= 0; i--) {
        const s = this.puffs[i];
        s.life += dt / s.dur;
        if (fOn) s.vx -= L.m * 0.8 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.life >= 1) this.puffs.splice(i, 1);
      }
      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i];
        d.vy += L.H * 2.4 * dt;
        d.y += d.vy * dt;
        if (d.y > L.tableY + L.H * 0.02) {
          this.drops.splice(i, 1);
          F.audio.drip();
        }
      }
      for (let i = this.crumbs.length - 1; i >= 0; i--) {
        const c = this.crumbs[i];
        c.life += dt / c.dur;
        if (!c.flake) c.vy += L.H * 1.6 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        if (c.life >= 1) this.crumbs.splice(i, 1);
      }
      for (let i = this.winds.length - 1; i >= 0; i--) {
        const w = this.winds[i];
        w.life += dt / w.dur;
        w.x -= L.m * 0.55 * dt;
        if (w.life >= 1) this.winds.splice(i, 1);
      }
    },
    // ヒント（何をすればいいか）。auto のものは放置すると自動で行う
    computeHint(v) {
      if (this.busy()) return null;
      const cd = this.cd, h = this.heat;
      const work = this.remaining() > 0 || cd.flat < 0.5;
      const dp = this.droopy();
      const pc = this.pieces[0];
      if (!work && !dp && !pc) return null;
      const lampH = { kind: 'tap', x: this.lamp.hx, y: this.lamp.hy, tool: 'lamp', auto: work };
      const fanH = { kind: 'tap', x: this.fan.hx, y: this.fan.hy, tool: 'fan', auto: work };
      if (h >= H.failHot || (work && h >= H.mehHot) || (dp && !work && h >= H.mehHot)) return fanH;
      if (h < H.failCold || (work && h < H.mehCold) || (pc && !work && h < H.mehCold)) return lampH;
      // 底の滴だまり（彫り終えたあとは自動では切らない＝切らずに終えると、灯したとき傾く）
      if (cd.flat < 0.5) return { kind: 'tap', x: v.cx, y: v.topY + v.sc * (F.CE + 0.02), trim: true, auto: this.remaining() > 0 };
      if (this.remaining() > 0) {
        const p = this.pickPetal();
        const top = F.surfacePoint(cd, v, p.phi, p.yb + p.L * 0.97);
        return { kind: 'hold', x: top.x, y: top.y, p, auto: true };
      }
      if (pc) return { kind: 'tap', x: pc.x, y: pc.y + pc.hopY };
      const q = this.gridPt(dp, 0.6);
      return { kind: 'tap', x: q.x, y: q.y };
    },
    doAuto(hn) {
      if (hn.tool) {
        this.pressTool(hn.tool);
        this[hn.tool].held = false;
        this.idle = 1.6;
      } else if (hn.trim) {
        this.startTrim();
      } else if (hn.kind === 'hold') {
        this.startAim(hn.p, 1.2);
        this.idle = 0;
      }
    },

    // ---------------- 描画 ----------------
    drawBG(gb) {
      const W = L.W, Hh = L.H;
      let e = 1;
      if (this.phase === 'zoom') {
        e = F.easeInOut(this.pt);
        if (F.bg.dip) gb.drawImage(F.getBG('dip'), 0, 0, W, Hh);
        gb.globalAlpha = e;
        gb.drawImage(F.getBG('peel'), 0, 0, W, Hh);
        gb.globalAlpha = 1;
      } else {
        gb.drawImage(F.getBG('peel'), 0, 0, W, Hh);
      }
      gb.globalAlpha = e;
      this.drawLampBody(gb);
      this.drawFanBody(gb);
      gb.globalAlpha = 1;
    },
    draw(g) {
      const W = L.W, Hh = L.H, m = L.m;
      const cd = this.cd;
      const v = this.view();
      const za = this.phase === 'zoom' ? this.pt : 1;
      // 机の上の影
      const bl = F.getBlob();
      const sw = cd.Rvis * v.sc * 5.2;
      g.globalAlpha = 0.5 * za;
      g.drawImage(bl, v.cx - sw / 2, L.tableY + Hh * 0.01, sw, Hh * 0.06);
      g.globalAlpha = 1;
      // 切り落とした底
      if (this.nub && this.nub.a > 0) {
        const n = this.nub;
        g.save();
        g.globalAlpha = n.a;
        g.translate(n.x, n.y);
        g.rotate(n.rot);
        g.fillStyle = F.rgb(F.shade(cd.outer(), 0.85));
        g.beginPath();
        g.ellipse(0, 0, n.r, n.r * 0.45, 0, 0, Math.PI);
        g.closePath();
        g.fill();
        g.fillStyle = F.rgb(F.shade(cd.outer(), 1.1));
        F.ellipse(g, 0, 0, n.r, n.r * 0.22);
        g.fill();
        g.restore();
      }
      // 机の上のかけら
      for (const pc of this.pieces) if (!pc.fly) this.drawPiece(g, pc);
      // 道具の動く部分
      this.drawToolsLive(g, v, za);
      // 吊るし
      const hookY = v.topY - v.sc * 0.1;
      g.strokeStyle = '#2b2522';
      g.lineWidth = Math.max(1.5, m * 0.003);
      g.beginPath();
      g.moveTo(v.cx, -5);
      g.lineTo(v.cx, hookY - v.sc * 0.035);
      g.stroke();
      const hr = Math.max(4, v.sc * 0.022);
      g.strokeStyle = '#b8bbc0';
      g.lineWidth = Math.max(1.6, v.sc * 0.007);
      g.beginPath();
      g.arc(v.cx, hookY, hr, Math.PI * 1.5, Math.PI * 0.95, false);
      g.stroke();
      g.save();
      if (Math.abs(this.swing0) > 0.0005) {
        g.translate(v.cx, hookY);
        g.rotate(this.swing0);
        g.translate(-v.cx, -hookY);
      }
      v.wickTop = hookY;
      cd.burnt = false;
      F.renderCandle(g, cd, v, bt());
      g.setTransform(F.TDPR, 0, 0, F.TDPR, 0, 0);
      g.restore();
      // 底を切るナイフ
      if (this.trim) {
        const k = F.easeInOut(this.trim.t / 0.6);
        const y = v.topY + v.sc * (F.CE - 0.02);
        const x = F.lerp(v.cx - v.sc * 0.35, v.cx + v.sc * 0.3, k);
        F.drawKnife(g, x, y, -1.45, v.sc * 0.3, F.clamp(1.2 - this.trim.t, 0, 1));
      }
      // 深さの目印（押している間、届いた層の色が的のように広がる）
      if (this.aim) this.drawDepthRings(g, this.knifeX, this.knifeY, this.aim.t, 1);
      if (this.knifeA > 0.01) F.drawKnife(g, this.knifeX, this.knifeY, this.aim ? 0.05 : 0.22, v.sc * 0.32, this.knifeA);
      // 飛んで戻るかけら
      for (const pc of this.pieces) if (pc.fly) this.drawPiece(g, pc);
      // 粒
      this.drawParticles(g);
      F.sparks.draw(g, this.sparks);
      // 温度計
      this.drawThermo(g, za);
      // ヒント
      this.drawHint(g, v);
    },
    drawDepthRings(g, x, y, t, alpha) {
      const cd = this.cd, n = cd.layers.length;
      const fr = depthFrac(t);
      const rings = Math.min(n + 1, Math.floor(fr * n + 1e-6));
      const step = L.m * 0.0105;
      const ox = x + L.m * 0.065, oy = y - L.m * 0.05;
      g.save();
      g.globalAlpha = alpha;
      const R0 = step * (rings + 1.2);
      g.fillStyle = 'rgba(0,0,0,0.28)';
      g.beginPath();
      g.arc(ox + 2, oy + 3, R0 + step * 0.5, 0, TAU);
      g.fill();
      // 外側の色から順に内側へ
      for (let k = 0; k <= rings; k++) {
        const r = step * (rings + 1.2 - k);
        const c = k < n ? F.WAX[cd.layers[n - 1 - k]] : F.CORE;
        g.fillStyle = F.rgb(c);
        g.beginPath();
        g.arc(ox, oy, r, 0, TAU);
        g.fill();
      }
      if (depthLevel(t) === 3) {
        // 穴：まん中がぽっかり
        const pr = step * (1.2 + 0.4 * Math.sin(this.t * 12));
        g.fillStyle = '#2a1a12';
        g.beginPath();
        g.arc(ox, oy, pr, 0, TAU);
        g.fill();
      } else if (depthLevel(t) === 2) {
        g.globalCompositeOperation = 'lighter';
        const s = step * 4 * (1 + 0.15 * Math.sin(this.t * 10));
        g.drawImage(SP.spark, ox - s, oy - s, s * 2, s * 2);
        g.globalCompositeOperation = 'source-over';
      }
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.lineWidth = Math.max(1.5, L.m * 0.003);
      g.beginPath();
      g.arc(ox, oy, R0, 0, TAU);
      g.stroke();
      g.restore();
    },
    drawPiece(g, pc) {
      const r = pc.r;
      const w = r * 0.17;
      g.save();
      g.translate(pc.x, pc.y + pc.hopY);
      // 影
      if (pc.land && !pc.fly) {
        g.globalAlpha = 0.35;
        g.drawImage(F.getBlob(), -r * 1.3, r * 0.2 - pc.hopY * 0.3, r * 2.6, r * 0.6);
        g.globalAlpha = 1;
      }
      g.rotate(pc.rot);
      g.lineCap = 'round';
      const a0 = -0.4 * pc.dir, a1 = a0 + Math.PI * 1.25 * pc.dir;
      const ccw = pc.dir < 0;
      for (let k = 0; k < pc.cols.length; k++) {
        g.strokeStyle = F.rgb(k === 0 ? F.shade(pc.cols[0], 0.9) : pc.cols[k]);
        g.lineWidth = w * (k === 0 ? 1.5 : 1.05);
        g.beginPath();
        g.arc(0, 0, Math.max(1, r - k * w * 0.95), a0, a1, ccw);
        g.stroke();
      }
      g.strokeStyle = 'rgba(255,255,255,0.45)';
      g.lineWidth = w * 0.35;
      g.beginPath();
      g.arc(0, 0, r + w * 0.25, a0 + 0.3 * pc.dir, a0 + 1.6 * pc.dir, ccw);
      g.stroke();
      g.restore();
    },
    drawParticles(g) {
      for (const s of this.puffs) {
        const a = Math.sin(Math.PI * s.life) * 0.32;
        if (a <= 0.005) continue;
        g.globalAlpha = a;
        const sz = s.size * (0.6 + s.life * 1.2);
        g.drawImage(SP.steam, s.x - sz / 2, s.y - sz / 2, sz, sz);
      }
      g.globalAlpha = 1;
      for (const d of this.drops) {
        g.fillStyle = F.rgb(F.shade(d.col, 0.95));
        g.beginPath();
        g.ellipse(d.x, d.y, d.r, d.r * 1.5, 0, 0, TAU);
        g.fill();
      }
      for (const c of this.crumbs) {
        const a = c.flake ? Math.sin(Math.PI * c.life) : 1 - c.life;
        g.globalAlpha = Math.max(0, a);
        if (c.flake) {
          // 小さな雪の結晶
          g.strokeStyle = F.rgb(c.col);
          g.lineWidth = Math.max(1, c.s * 0.25);
          for (let k = 0; k < 3; k++) {
            const an = (k * Math.PI) / 3 + c.life;
            g.beginPath();
            g.moveTo(c.x - Math.cos(an) * c.s, c.y - Math.sin(an) * c.s);
            g.lineTo(c.x + Math.cos(an) * c.s, c.y + Math.sin(an) * c.s);
            g.stroke();
          }
        } else {
          g.fillStyle = F.rgb(c.col);
          g.fillRect(c.x - c.s / 2, c.y - c.s / 2, c.s, c.s);
        }
      }
      g.globalAlpha = 1;
    },

    // ---- ランプ（あたためる）と扇風機（ひやす）----
    drawLampBody(g) {
      const lp = this.lamp, r = this.toolR;
      const x = lp.x, by = lp.base;
      // 台
      g.fillStyle = 'rgba(0,0,0,0.3)';
      F.ellipse(g, x + r * 0.1, by + r * 0.12, r * 1.2, r * 0.32);
      g.fill();
      let lg = g.createLinearGradient(x - r, 0, x + r, 0);
      lg.addColorStop(0, '#5a2a1c');
      lg.addColorStop(0.45, '#d4674a');
      lg.addColorStop(1, '#6e2c1c');
      g.fillStyle = lg;
      F.ellipse(g, x, by, r * 1.05, r * 0.3);
      g.fill();
      // 首
      g.strokeStyle = '#7d8086';
      g.lineWidth = r * 0.16;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x, by);
      g.quadraticCurveTo(x - r * 0.5, (by + lp.hy) / 2, lp.hx - r * 0.55, lp.hy + r * 0.1);
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.lineWidth = r * 0.05;
      g.beginPath();
      g.moveTo(x - r * 0.04, by);
      g.quadraticCurveTo(x - r * 0.54, (by + lp.hy) / 2, lp.hx - r * 0.58, lp.hy + r * 0.08);
      g.stroke();
      // かさ（右を向いたおわん）
      const hx = lp.hx, hy = lp.hy;
      lg = g.createLinearGradient(0, hy - r, 0, hy + r);
      lg.addColorStop(0, '#f08a64');
      lg.addColorStop(0.5, '#c9452a');
      lg.addColorStop(1, '#7a2414');
      g.fillStyle = lg;
      g.beginPath();
      g.moveTo(hx - r * 0.75, hy - r * 0.35);
      g.quadraticCurveTo(hx - r * 0.2, hy - r * 0.95, hx + r * 0.55, hy - r * 0.9);
      g.lineTo(hx + r * 0.55, hy + r * 0.9);
      g.quadraticCurveTo(hx - r * 0.2, hy + r * 0.95, hx - r * 0.75, hy + r * 0.35);
      g.closePath();
      g.fill();
      // 口（内側）
      g.fillStyle = '#f6e6c8';
      F.ellipse(g, hx + r * 0.55, hy, r * 0.28, r * 0.9);
      g.fill();
      g.fillStyle = '#fff8e8';
      F.ellipse(g, hx + r * 0.6, hy, r * 0.16, r * 0.42);
      g.fill();
    },
    drawFanBody(g) {
      const fn = this.fan, r = this.toolR;
      const x = fn.x, by = fn.base;
      g.fillStyle = 'rgba(0,0,0,0.3)';
      F.ellipse(g, x - r * 0.1, by + r * 0.12, r * 1.2, r * 0.32);
      g.fill();
      let lg = g.createLinearGradient(x - r, 0, x + r, 0);
      lg.addColorStop(0, '#2e5f80');
      lg.addColorStop(0.5, '#8ec6e6');
      lg.addColorStop(1, '#2f5a78');
      g.fillStyle = lg;
      F.ellipse(g, x, by, r * 1.05, r * 0.3);
      g.fill();
      g.strokeStyle = '#7d8086';
      g.lineWidth = r * 0.18;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x, by);
      g.lineTo(x + r * 0.1, fn.hy + r * 0.2);
      g.stroke();
      // モーター
      lg = g.createLinearGradient(0, fn.hy - r * 0.5, 0, fn.hy + r * 0.5);
      lg.addColorStop(0, '#b9dff2');
      lg.addColorStop(1, '#3f7799');
      g.fillStyle = lg;
      F.ellipse(g, fn.hx + r * 0.45, fn.hy, r * 0.5, r * 0.42);
      g.fill();
    },
    drawToolsLive(g, v, za) {
      const lp = this.lamp, fn = this.fan, r = this.toolR;
      g.save();
      g.globalAlpha = za;
      // ランプの光（あたたかい光の帯が、ろうそくへ）
      if (lp.glow > 0.02) {
        g.globalCompositeOperation = 'lighter';
        const tx = v.cx - this.cd.Rvis * v.sc, ty = v.topY + v.sc * 0.7;
        const lg = g.createLinearGradient(lp.hx, 0, tx, 0);
        lg.addColorStop(0, 'rgba(255,170,80,' + (0.32 * lp.glow).toFixed(3) + ')');
        lg.addColorStop(1, 'rgba(255,140,60,0)');
        g.fillStyle = lg;
        g.beginPath();
        g.moveTo(lp.hx + r * 0.55, lp.hy - r * 0.8);
        g.lineTo(tx, ty - v.sc * 0.45);
        g.lineTo(tx, ty + v.sc * 0.25);
        g.lineTo(lp.hx + r * 0.55, lp.hy + r * 0.8);
        g.closePath();
        g.fill();
        const s = r * (3.2 + 0.3 * Math.sin(this.t * 9));
        g.globalAlpha = za * lp.glow;
        g.drawImage(SP.glow, lp.hx + r * 0.6 - s / 2, lp.hy - s / 2, s, s);
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = za;
      }
      // 扇風機の羽根（横から見た円を細い楕円に）
      const hx = fn.hx, hy = fn.hy;
      g.fillStyle = 'rgba(180,220,245,0.8)';
      for (let k = 0; k < 3; k++) {
        const an = fn.ang + (k * TAU) / 3;
        const bx = hx + Math.cos(an) * r * 0.12, byy = hy + Math.sin(an) * r * 0.48;
        g.beginPath();
        g.ellipse(bx, byy, r * 0.08, r * 0.38, an, 0, TAU);
        g.fill();
      }
      if (fn.spin > 0.3) {
        g.fillStyle = 'rgba(200,235,255,' + (0.25 * fn.spin).toFixed(3) + ')';
        F.ellipse(g, hx, hy, r * 0.22, r * 0.86);
        g.fill();
      }
      // あみ
      g.strokeStyle = '#d8e9f2';
      g.lineWidth = Math.max(1.5, r * 0.06);
      F.ellipse(g, hx, hy, r * 0.3, r * 0.95);
      g.stroke();
      g.lineWidth = Math.max(1, r * 0.025);
      for (let k = -2; k <= 2; k++) {
        g.beginPath();
        g.moveTo(hx + k * r * 0.1, hy - r * 0.92 * Math.sqrt(1 - (k * 0.33) * (k * 0.33)));
        g.lineTo(hx + k * r * 0.1, hy + r * 0.92 * Math.sqrt(1 - (k * 0.33) * (k * 0.33)));
        g.stroke();
      }
      g.fillStyle = '#5b9cc2';
      F.ellipse(g, hx, hy, r * 0.08, r * 0.16);
      g.fill();
      // 風の筋と小さな雪
      for (const w of this.winds) {
        const a = Math.sin(Math.PI * w.life) * 0.6;
        if (w.snow) {
          g.fillStyle = 'rgba(230,245,255,' + a.toFixed(3) + ')';
          g.beginPath();
          g.arc(w.x, w.y + Math.sin(w.life * 9) * r * 0.1, r * 0.06, 0, TAU);
          g.fill();
        } else {
          g.strokeStyle = 'rgba(210,235,255,' + (a * 0.8).toFixed(3) + ')';
          g.lineWidth = Math.max(1.5, r * 0.05);
          g.beginPath();
          g.moveTo(w.x, w.y);
          g.quadraticCurveTo(w.x - w.len * 0.5, w.y - r * 0.12 * Math.sin(w.life * 6), w.x - w.len, w.y);
          g.stroke();
        }
      }
      // 知らせ（ぽわっと光る輪）
      for (const tl of [lp, fn]) {
        if (tl.pulse <= 0) continue;
        const ph = (tl.pulse * 1.5) % 1;
        g.strokeStyle = 'rgba(255,250,230,' + (0.7 * (1 - ph) * Math.min(1, tl.pulse)).toFixed(3) + ')';
        g.lineWidth = Math.max(2, r * 0.07);
        g.beginPath();
        g.arc(tl.hx, tl.hy, r * (1.1 + ph * 0.7), 0, TAU);
        g.stroke();
      }
      g.restore();
    },
    // 温度計（上：湯気＝あつい／下：雪＝つめたい／緑の帯と星＝ちょうどいい）
    drawThermo(g, za) {
      const T = this.th, m = L.m;
      const x = T.x, y0 = T.y0, y1 = T.y1, w = T.w;
      const hy = (h) => F.lerp(y1, y0, F.clamp(h / 1.1, 0, 1));
      g.save();
      g.globalAlpha = za;
      // ガラス
      g.fillStyle = 'rgba(255,255,255,0.16)';
      F.roundRect(g, x - w * 0.75, y0 - w * 0.6, w * 1.5, y1 - y0 + w * 1.4, w * 0.75);
      g.fill();
      // めもりの色帯
      const bands = [
        [1.1, H.failHot, [240, 90, 60]],
        [H.failHot, H.mehHot, [250, 160, 60]],
        [H.mehHot, H.okCold, [120, 205, 110]],
        [H.okCold, H.failCold, [130, 195, 240]],
        [H.failCold, 0, [80, 130, 230]],
      ];
      for (const b of bands) {
        g.fillStyle = F.rgb(b[2], 0.35);
        g.fillRect(x - w * 0.5, hy(b[0]), w, hy(b[1]) - hy(b[0]));
      }
      // ちょうどいい帯は明るく
      g.fillStyle = 'rgba(140,240,130,0.45)';
      g.fillRect(x - w * 0.5, hy(H.okHot), w, hy(H.okCold) - hy(H.okHot));
      // 中身
      const h = this.heat;
      const col = h >= H.failHot ? [240, 80, 50] : h >= H.mehHot ? [250, 150, 50] : h >= H.okCold ? [90, 200, 90] : h >= H.failCold ? [110, 185, 240] : [70, 120, 230];
      g.fillStyle = F.rgb(col);
      const top = hy(h);
      F.roundRect(g, x - w * 0.28, top, w * 0.56, y1 - top + w * 0.5, w * 0.28);
      g.fill();
      g.beginPath();
      g.arc(x, y1 + w * 0.75, w * 0.85, 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.beginPath();
      g.arc(x - w * 0.28, y1 + w * 0.5, w * 0.25, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.7)';
      g.lineWidth = Math.max(1.5, w * 0.1);
      F.roundRect(g, x - w * 0.5, y0 - w * 0.3, w, y1 - y0 + w * 0.6, w * 0.5);
      g.stroke();
      // 星（ちょうどいい）
      const sy = (hy(H.okHot) + hy(H.okCold)) / 2;
      drawStar(g, x + w * 1.25, sy, w * 0.55, h >= H.okCold && h < H.okHot ? '#ffe680' : 'rgba(255,230,128,0.45)');
      // 湯気（上）
      g.strokeStyle = 'rgba(255,140,90,0.9)';
      g.lineWidth = Math.max(1.5, w * 0.14);
      g.lineCap = 'round';
      for (let k = -1; k <= 1; k++) {
        const sx = x + k * w * 0.45;
        g.beginPath();
        g.moveTo(sx, y0 - w * 0.8);
        g.bezierCurveTo(sx - w * 0.3, y0 - w * 1.1, sx + w * 0.3, y0 - w * 1.4, sx, y0 - w * 1.8);
        g.stroke();
      }
      // 雪（下）
      const fx = x, fy = y1 + w * 2.6, fr = w * 0.6;
      g.strokeStyle = 'rgba(170,210,255,0.95)';
      for (let k = 0; k < 3; k++) {
        const an = (k * Math.PI) / 3 + Math.PI / 2;
        g.beginPath();
        g.moveTo(fx - Math.cos(an) * fr, fy - Math.sin(an) * fr);
        g.lineTo(fx + Math.cos(an) * fr, fy + Math.sin(an) * fr);
        g.stroke();
      }
      g.restore();
      void m;
    },
    drawHint(g, v) {
      const hn = this.hint;
      if (!hn || this.idle < 1.5) return;
      const m = L.m;
      const a = F.clamp((this.idle - 1.5) * 2, 0, 1);
      if (hn.kind === 'hold') {
        // 押したまま待つ手：的がだんだん広がる
        const ph = (this.idle - 1.5) % 2.2;
        const press = Math.min(1, ph * 4);
        F.drawHand(g, hn.x + m * 0.01, hn.y + m * 0.02 + press * m * 0.008, m * 0.13, a, -0.3);
        if (ph > 0.2) this.drawDepthRings(g, hn.x, hn.y, Math.min(1.5, (ph - 0.2) * 1.1), a * 0.85);
        return;
      }
      const ph = (this.idle * 1.4) % 1;
      const press = ph < 0.3 ? Math.sin((ph / 0.3) * Math.PI) : 0;
      if (ph < 0.6) {
        g.strokeStyle = 'rgba(255,255,255,' + (0.6 * a * (1 - ph / 0.6)).toFixed(3) + ')';
        g.lineWidth = 3;
        const rr = m * (0.02 + (ph / 0.6) * 0.06);
        F.ellipse(g, hn.x, hn.y, rr, rr * 0.8);
        g.stroke();
      }
      F.drawHand(g, hn.x, hn.y + press * m * 0.012, m * 0.12, a, -0.3);
    },
  });

  function drawStar(g, x, y, r, col) {
    g.fillStyle = col;
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const an = -Math.PI / 2 + (k * Math.PI) / 5;
      const rr = k % 2 ? r * 0.45 : r;
      if (k === 0) g.moveTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr);
      else g.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr);
    }
    g.closePath();
    g.fill();
  }
  F.drawStar = drawStar;
})();
