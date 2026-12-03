// f64 カービングキャンドル — シーン3：余韻
//   並んだキャンドルに火が灯る。作ったときの結果（穴・垂れ・割れ・マーブル・底を切ったか）がそのまま残る。
//   ・穴があると、灯したとき光がもれて壁に光の水玉（ランタン）
//   ・底を切らなかったろうそくは傾いてゆらゆら → 足元をタップで切りそろえてまっすぐ
//   ・炎をトントン：1〜2回 ゆらっ／3〜4回 おどる／5回以上 ふっと消える → もう一度タップで灯る
//   ・できばえの星、見つけた結果のバッジ（保存される）
(function () {
  'use strict';
  const F = window.F64;
  const TAU = Math.PI * 2;
  const L = F.L;
  const SP = F.sp;

  const STORE = 'f64-carving-candles-v1';
  const FOUND = 'f64-carving-found-v1';
  const PRESETS = [
    { l: [6, 5, 4, 3, 2, 1, 0, 4], s: 1101 },
    { l: [0, 1, 2, 3, 4, 5, 6, 2], s: 2202 },
    { l: [2, 3, 4, 5, 6, 0, 1, 5], s: 3303 },
    { l: [4, 3, 2, 1, 0, 6, 5, 3], s: 4404 },
  ];
  function loadSaved() {
    try {
      const a = JSON.parse(localStorage.getItem(STORE) || '[]');
      return Array.isArray(a) ? a.filter((o) => o && Array.isArray(o.l) && o.l.length === 8) : [];
    } catch (e) {
      return [];
    }
  }
  function gradeOf(cd) {
    let sum = 0, n = 0;
    for (const p of cd.petals) {
      sum += p.state === 4 ? 0.5 : p.q;
      n++;
    }
    const sc = n ? sum / n : 2;
    return sc >= 2.6 ? 3 : sc >= 1.8 ? 2 : 1;
  }
  function saveOne(cd, grade) {
    try {
      const a = loadSaved();
      a.push({ l: cd.layers.slice(), s: cd.seed, m: cd.mix.slice(), p: cd.petalData(), t: cd.flat >= 0.5 ? 1 : 0, g: grade });
      while (a.length > 12) a.shift();
      localStorage.setItem(STORE, JSON.stringify(a));
    } catch (e) {}
  }
  function loadFound() {
    try {
      const a = JSON.parse(localStorage.getItem(FOUND) || '[]');
      return Array.isArray(a) ? a.filter((x) => typeof x === 'string') : [];
    } catch (e) {
      return [];
    }
  }
  function saveFound(a) {
    try {
      localStorage.setItem(FOUND, JSON.stringify(a));
    } catch (e) {}
  }
  // 見つけた結果 → バッジ
  const BADGES = ['great', 'deep', 'shallow', 'hole', 'marble', 'melt', 'water', 'droop', 'crack', 'spiral', 'pop', 'fix', 'tilt', 'dance', 'blowout'];
  const BADGE_OF = {
    great: 'great', deep: 'deep', shallow: 'shallow', hole: 'hole', lantern: 'hole',
    marble: 'marble', melt: 'melt', white: 'melt', water: 'water', sizzle: 'water',
    droop: 'droop', wilt: 'droop', crack: 'crack', frost: 'crack', spiral: 'spiral', pop: 'pop',
    fix: 'fix', stick: 'fix', heal: 'fix', noTrim: 'tilt', standUp: 'tilt',
    dance: 'dance', blowout: 'blowout', relight: 'blowout',
  };
  F.BADGES = BADGES;
  F.BADGE_OF = BADGE_OF;

  const Fin = (F.FinaleScene = {
    enter(arg) {
      const hero = arg.cd;
      hero.finishAll();
      this.grade = gradeOf(hero);
      const prev = loadSaved();
      saveOne(hero, this.grade);
      const others = prev.slice(-4).reverse();
      for (let k = 0; others.length < 4 && k < PRESETS.length; k++) others.push(PRESETS[k]);
      this.items = [];
      const order = [others[2], others[0], null, others[1], others[3]];
      for (let k = 0; k < 5; k++) {
        const o = order[k];
        let cd;
        if (o) {
          cd = new F.Candle(o.l, o.s, o.m);
          cd.makePetals();
          if (o.p) cd.applyPetalData(o.p);
          cd.finishAll();
          cd.flat = o.t === 0 ? 0 : 1;
          cd.buildTextures();
        } else cd = hero;
        cd.burnt = false;
        cd.hot = cd.frost = cd.wet = 0;
        // 主役から順に、となりへ火が移っていく
        const litAt = [2.5, 1.7, 0.9, 2.0, 2.8][k];
        this.items.push({ cd, hero: !o, k, litAt, lit: 0, out: false, taps: [], dance: 0, smoke: 0, trim: 0, tiltA: 0 });
      }
      this.pieces = arg.pieces || 0;
      this.t = 0;
      this.btnA = 0;
      this.idle = 0;
      this.sparks = [];
      this.baked = false; // 落ち着いたら、ろうそく・映り込み・壁の明かりを下層に焼き込む
      this.starT = [];
      // バッジ：前からあるもの／今回はじめてのもの
      const before = loadFound();
      const now = before.slice();
      this.fresh = [];
      for (const id of F.disc.run) {
        const b = BADGE_OF[id];
        if (b && now.indexOf(b) < 0) {
          now.push(b);
          this.fresh.push(b);
        }
      }
      this.found = now;
      this.badgeT = {};
      for (const b of before) this.badgeT[b] = -1; // すでに見えている
      saveFound(now);
      this.layoutItems();
    },
    // 余韻の場面で新しく見つけたもの
    note(id) {
      F.discover(id);
      const b = BADGE_OF[id];
      if (b && this.found.indexOf(b) < 0) {
        this.found.push(b);
        this.fresh.push(b);
        this.badgeT[b] = this.t + 0.2;
        saveFound(this.found);
      }
    },
    layoutItems() {
      const W = L.W, H = L.H;
      const heroSc = L.port ? Math.min(H * 0.34, W * 0.38) : Math.min(H * 0.42, W * 0.3);
      const xs = [0.12, 0.31, 0.5, 0.69, 0.88];
      const b0 = L.port ? 0.72 : 0.85, b1 = L.port ? 0.675 : 0.8, b2 = L.port ? 0.645 : 0.765;
      for (const it of this.items) {
        const k = it.k;
        const sc = it.hero ? heroSc : heroSc * (k === 1 || k === 3 ? 0.8 : 0.7);
        const base = H * (it.hero ? b0 : k === 1 || k === 3 ? b1 : b2);
        it.sc = sc;
        it.x = W * xs[k];
        it.base = base;
        it.rot = 0.35 + k * 0.9;
        this.sprite(it);
        it.flare = 0;
        it.seed = k * 1.7 + 0.3;
        it.bob = it.hero ? 1 : 0;
      }
      // 奥から描く
      this.drawOrder = this.items.slice().sort((a, b) => (a.hero ? 1 : 0) - (b.hero ? 1 : 0) || a.sc - b.sc);
      // バッジの並び
      const n = BADGES.length;
      this.bR = Math.max(11, L.m * 0.024);
      this.bGap = this.bR * 2.7;
      this.bY = L.H * 0.06;
      this.bX0 = L.W / 2 - ((n - 1) / 2) * this.bGap;
      // 新しいバッジは灯り終えたころ順に
      let k = 0;
      for (const b of this.fresh) if (this.badgeT[b] === undefined) this.badgeT[b] = 4.0 + 0.45 * k++;
    },
    sprite(it) {
      it.sp = F.candleSprite(it.cd, it.sc, F.DPR, it.rot);
      it.left = it.x - it.sp.cx;
      it.top = it.base - it.sp.baseY;
      it.fx0 = it.left + it.sp.wickX;
      it.fy0 = it.top + it.sp.wickY;
      it.tilt = it.cd.flat < 0.5 ? 1 : 0;
      it.holes = it.sp.holes.map((h) => ({ x: it.left + h.x, y: it.top + h.y, z: h.z, r: h.r }));
      this.flamePos(it);
    },
    // 傾いているろうそくは、足元を中心に回す
    tiltAng(it) {
      if (!it.tilt) return 0;
      return 0.15 + 0.035 * Math.sin(this.t * 1.7 + it.seed);
    },
    flamePos(it) {
      const a = this.tiltAng(it);
      const px = it.x, py = it.base;
      const dx = it.fx0 - px, dy = it.fy0 - py;
      it.fx = px + dx * Math.cos(a) - dy * Math.sin(a);
      it.fy = py + dx * Math.sin(a) + dy * Math.cos(a);
    },
    resize() {
      this.layoutItems();
      for (const it of this.items) if (it.lit > 0) it.lit = 1;
      this.baked = false;
    },
    onDown(x, y) {
      this.idle = 0;
      if (this.btnA > 0.5 && Math.hypot(x - L.btnX, y - L.btnY) < L.btnR * 1.5) {
        F.audio.pop();
        F.go('dip');
        return;
      }
      // いちばん近いろうそく
      let best = null, bd = 1e9;
      for (const it of this.items) {
        const d = Math.abs(it.x - x);
        if (d < bd) {
          bd = d;
          best = it;
        }
      }
      if (!best) return;
      const it = best;
      // 傾いたろうそくの足元 → 底を切りそろえてまっすぐ
      if (it.tilt && !it.trim && y > it.base - it.sc * 0.3 && Math.abs(x - it.x) < it.sc * 0.5) {
        it.trim = 0.001;
        F.audio.slice();
        return;
      }
      if (it.lit === 0 && !it.out) {
        it.litAt = this.t;
        return;
      }
      if (it.out) {
        if (this.t - it.outT < 0.8) return;
        // もう一度灯す
        it.out = false;
        it.lit = 0.001;
        it.taps.length = 0;
        F.audio.light();
        F.sparks.add(this.sparks, it.fx, it.fy, 8, L.m * 0.25, null);
        this.note('relight');
        this.unbake();
        return;
      }
      const now = this.t;
      it.taps.push(now);
      while (it.taps.length && now - it.taps[0] > 1.3) it.taps.shift();
      const n = it.taps.length;
      if (n >= 5) {
        // ふっ…と消える（細い煙がくるん）
        it.out = true;
        it.outT = this.t;
        it.lit = 0;
        it.smoke = 0.001;
        it.dance = 0;
        F.audio.blow();
        this.note('blowout');
        this.unbake();
      } else if (n >= 3) {
        it.dance = 1.6;
        it.flare = 1;
        F.audio.spiral();
        const cols = it.cd.layers.map((c) => F.WAX[c]);
        F.sparks.add(this.sparks, it.fx, it.fy - it.sc * 0.05, 10, L.m * 0.35, cols);
        this.note('dance');
      } else {
        it.flare = 1;
        F.audio.bell(it.k * 2 + 1);
        F.sparks.add(this.sparks, it.fx, it.fy - it.sc * 0.05, 6, L.m * 0.25, null);
      }
    },
    onMove() {},
    onUp() {},
    unbake() {
      if (this.baked) {
        this.baked = false;
        F.bgDirty = true;
      }
    },
    update(dt) {
      this.t += dt;
      this.idle += dt;
      if (F.fade > 0) F.fade = Math.max(0, F.fade - dt / 1.0);
      if (this.t > 3.6) this.btnA = Math.min(1, this.btnA + dt * 2);
      for (const it of this.items) {
        it.flare = Math.max(0, it.flare - dt * 1.2);
        it.bob = Math.max(0, it.bob - dt * 0.8);
        it.dance = Math.max(0, it.dance - dt);
        if (it.smoke > 0) {
          it.smoke += dt / 2.6;
          if (it.smoke >= 1) it.smoke = 0;
        }
        if (!it.out && this.t >= it.litAt && it.lit === 0) {
          it.lit = 0.001;
          if (it.hero) {
            F.audio.light();
            F.sparks.add(this.sparks, it.fx, it.fy, 10, L.m * 0.3, null);
          } else F.audio.bell(it.k * 2 + 2);
          if (it.k === 4) F.audio.chord();
          if (it.holes.length) this.note('lantern');
        }
        if (it.lit > 0) it.lit = Math.min(1, it.lit + dt / 0.7);
        // 足元を切りそろえる
        if (it.trim > 0) {
          it.trim += dt / 0.8;
          if (it.trim >= 0.6 && it.tilt) {
            it.cd.flat = 1;
            this.sprite(it);
            it.tilt = 0;
            it.straighten = 1;
            F.audio.thunk();
            F.sparks.add(this.sparks, it.x, it.base - it.sc * 0.1, 8, L.m * 0.25, null);
            this.note('standUp');
            this.unbake();
          }
          if (it.trim >= 1) it.trim = 0;
        }
        if (it.straighten > 0) it.straighten = Math.max(0, it.straighten - dt * 1.5);
        this.flamePos(it);
      }
      // 星（できばえ）がひとつずつ
      for (let k = 0; k < 3; k++) {
        const at = 3.3 + k * 0.4;
        if (this.starT[k] === undefined && this.t >= at && k < this.grade) {
          this.starT[k] = this.t;
          F.audio.tick(4 + k * 2);
        }
      }
      for (const b in this.badgeT) {
        const bt = this.badgeT[b];
        if (bt > 0 && this.t >= bt && !this['bs_' + b]) {
          this['bs_' + b] = 1;
          F.audio.pop();
          const i = BADGES.indexOf(b);
          F.sparks.add(this.sparks, this.bX0 + i * this.bGap, this.bY, 6, L.m * 0.2, null);
        }
      }
      if (this.t < 1.2 && Math.random() < dt * 20) {
        const h = this.items[2];
        F.sparks.add(this.sparks, h.x + (Math.random() - 0.5) * h.sc * 0.6, h.top + h.sp.baseY - h.sc * Math.random() * 0.8, 1, L.m * 0.15, null);
      }
      F.sparks.upd(this.sparks, dt);
      if (!this.baked && this.t > 3.6) {
        let all = true;
        for (const it of this.items) if ((it.lit < 1 && !it.out) || it.bob > 0 || it.trim > 0 || it.straighten > 0) all = false;
        if (all) {
          this.baked = true;
          F.bgDirty = true;
        }
      }
    },
    drawBG(gb) {
      gb.drawImage(F.getBG('finale'), 0, 0, L.W, L.H);
      if (this.baked) this.drawStatic(gb, true);
    },
    draw(g) {
      if (!this.baked) this.drawStatic(g, false);
      this.drawLive(g);
    },
    drawStatic(g, baked) {
      const W = L.W, H = L.H;
      const t = baked ? 0 : this.t;
      // 壁を照らす灯り
      g.save();
      g.globalCompositeOperation = 'lighter';
      for (const it of this.items) {
        if (it.lit <= 0 || it.out) continue;
        const s = it.sc * (2.4 + it.flare * 0.6) * (0.4 + 0.6 * F.smooth(it.lit));
        g.globalAlpha = (0.32 + 0.05 * F.wobble(t * 2.3, it.seed)) * F.smooth(it.lit);
        g.drawImage(SP.glow, it.fx0 - s / 2, it.fy0 - s * 0.5, s, s);
      }
      g.restore();
      // 机への映り込み（傾いたものは動くので上の層で）
      for (const it of this.drawOrder) {
        if (it.tilt) continue;
        this.drawReflection(g, it, 0);
      }
      // 映り込みを机の色でぼかす
      const ry0 = L.finTable + (H - L.finTable) * 0.3;
      const lg = g.createLinearGradient(0, ry0, 0, H);
      lg.addColorStop(0, 'rgba(30,18,10,0)');
      lg.addColorStop(1, 'rgba(20,12,7,0.85)');
      g.fillStyle = lg;
      g.fillRect(0, ry0, W, H - ry0);
      // ろうそく
      for (const it of this.drawOrder) {
        if (it.tilt) continue;
        const sp = it.sp;
        let dy = 0;
        if (it.hero && it.bob > 0) dy = -Math.sin(it.bob * Math.PI) * H * 0.02;
        if (it.straighten > 0) dy -= Math.sin(it.straighten * Math.PI) * H * 0.012;
        g.drawImage(sp.canvas, it.left, it.top + dy, sp.w, sp.h);
        if (it.hero && this.pieces) this.drawPiecesNear(g, it);
      }
    },
    drawReflection(g, it, ang) {
      const sp = it.sp;
      g.save();
      g.globalAlpha = 0.16;
      g.translate(0, it.base * 2 + it.sc * 0.03);
      g.scale(1, -1);
      if (ang) {
        g.translate(it.x, it.base);
        g.rotate(-ang);
        g.translate(-it.x, -it.base);
      }
      g.drawImage(sp.canvas, it.left, it.top, sp.w, sp.h);
      g.restore();
    },
    // 割れて取れた花びらのかけらを、ろうそくのそばに
    drawPiecesNear(g, it) {
      const cd = it.cd, n = cd.layers.length;
      let k = 0;
      for (const p of cd.petals) {
        if (p.state !== 4) continue;
        const side = k % 2 ? 1 : -1;
        const x = it.x + side * it.sc * (0.36 + 0.09 * ((k / 2) | 0));
        const y = it.base + it.sc * (0.02 + 0.015 * (k % 3));
        const r = it.sc * 0.045;
        const w = r * 0.2;
        g.save();
        g.translate(x, y);
        g.rotate(side * 0.5 + k);
        g.lineCap = 'round';
        const nc = [2, 4, 6, 7][p.dl];
        for (let j = 0; j < nc; j++) {
          const c = j < n ? F.WAX[cd.layers[n - 1 - j]] : F.CORE;
          g.strokeStyle = F.rgb(F.shade(c, 0.85));
          g.lineWidth = w * (j === 0 ? 1.5 : 1.05);
          g.beginPath();
          g.arc(0, 0, Math.max(1, r - j * w * 0.95), -0.4, 3.5);
          g.stroke();
        }
        g.restore();
        k++;
      }
    },
    drawLive(g) {
      const t = this.t, H = L.H;
      // 傾いたろうそく（ゆらゆら）
      for (const it of this.drawOrder) {
        if (!it.tilt) continue;
        const a = this.tiltAng(it);
        this.drawReflection(g, it, a);
        g.save();
        g.translate(it.x, it.base);
        g.rotate(a);
        g.translate(-it.x, -it.base);
        g.drawImage(it.sp.canvas, it.left, it.top, it.sp.w, it.sp.h);
        g.restore();
        // 足元を切るナイフ
        if (it.trim > 0) {
          const k = F.easeInOut(it.trim / 0.6);
          F.drawKnife(g, F.lerp(it.x - it.sc * 0.4, it.x + it.sc * 0.35, k), it.base - it.sc * 0.02, -1.45, it.sc * 0.25, F.clamp(1.3 - it.trim, 0, 1));
        }
      }
      // 炎
      for (const it of this.drawOrder) {
        if (it.smoke > 0) this.drawSmoke(g, it);
        if (it.lit <= 0 || it.out) {
          if (it.out) this.drawWickTip(g, it);
          continue;
        }
        const k = F.easeOutBack(it.lit, 2.2);
        this.drawWickTip(g, it);
        g.save();
        g.globalCompositeOperation = 'lighter';
        const s = it.sc * 0.5 * k * (1 + it.dance * 0.2);
        g.globalAlpha = 0.5 * Math.min(1, it.lit * 2);
        g.drawImage(SP.glow, it.fx - s / 2, it.fy - s * 0.6, s, s);
        // 穴から光がもれる（ランタン）
        if (it.holes.length) {
          const fl = 0.75 + 0.25 * F.wobble(t * 3, it.seed);
          for (const h of it.holes) {
            const a = this.tiltAng(it);
            const hx = it.x + (h.x - it.x) * Math.cos(a) - (h.y - it.base) * Math.sin(a);
            const hy = it.base + (h.x - it.x) * Math.sin(a) + (h.y - it.base) * Math.cos(a);
            const li = F.smooth(it.lit);
            // 穴の中がぽうっと明るい
            g.globalAlpha = 0.75 * h.z * li * fl;
            g.fillStyle = 'rgb(255,170,70)';
            g.beginPath();
            g.ellipse(hx, hy, h.r * 0.75, h.r * 1.0, 0, 0, TAU);
            g.fill();
            const hs = h.r * 7 * fl * li;
            g.globalAlpha = 0.95 * h.z;
            g.drawImage(SP.glow, hx - hs / 2, hy - hs / 2, hs, hs);
            g.drawImage(SP.glow, hx - hs / 4, hy - hs / 4, hs / 2, hs / 2);
            // 壁に映る光の水玉
            const wx = hx + (hx - it.x) * 2.2, wy = hy - it.sc * (0.35 + 0.15 * h.z);
            const ws = it.sc * 0.6 * fl;
            g.globalAlpha = 0.4 * h.z * li;
            g.drawImage(SP.glow, wx - ws / 2, wy - ws / 2, ws, ws);
          }
        }
        g.restore();
        let fx = it.fx;
        if (it.dance > 0) fx += Math.sin(t * 13 + it.seed) * it.sc * 0.025 * Math.min(1, it.dance);
        F.drawFlame(g, fx, it.fy, it.sc * 0.085 * k * (1 + it.dance * 0.25), t + it.seed * 3, it.seed, Math.max(it.flare, it.dance * 0.6));
      }
      F.sparks.draw(g, this.sparks);
      // できばえの星
      const hero = this.items[2];
      for (let k = 0; k < 3; k++) {
        const x = hero.x + (k - 1) * hero.sc * 0.16;
        const y = hero.top - hero.sc * 0.02 - (k === 1 ? hero.sc * 0.04 : 0);
        const st = this.starT[k];
        if (st === undefined) {
          if (this.t > 3.3) F.drawStar(g, x, y, hero.sc * 0.05, 'rgba(255,240,200,0.18)');
          continue;
        }
        const e = F.easeOutBack(Math.min(1, (this.t - st) / 0.4), 2.5);
        F.drawStar(g, x, y, hero.sc * 0.06 * e, '#ffd75a');
        F.drawStar(g, x - hero.sc * 0.008, y - hero.sc * 0.01, hero.sc * 0.025 * e, 'rgba(255,255,230,0.8)');
      }
      // 見つけたバッジ
      this.drawBadges(g);
      // もう一回ボタン
      if (this.btnA > 0) this.drawButton(g);
      void H;
    },
    drawWickTip(g, it) {
      g.strokeStyle = '#2a1e18';
      g.lineWidth = Math.max(1.3, it.sc * 0.011);
      g.lineCap = 'round';
      g.beginPath();
      const a = this.tiltAng(it);
      g.moveTo(it.fx - Math.sin(a) * it.sc * 0.03 - it.sc * 0.004, it.fy + Math.cos(a) * it.sc * 0.03);
      g.lineTo(it.fx, it.fy);
      g.stroke();
    },
    drawSmoke(g, it) {
      const s = it.smoke;
      for (let k = 0; k < 6; k++) {
        const q = s - k * 0.07;
        if (q <= 0) continue;
        const y = it.fy - q * it.sc * 0.9;
        const x = it.fx + Math.sin(q * 9 + k) * it.sc * 0.05 * q;
        const sz = it.sc * (0.06 + q * 0.18);
        g.globalAlpha = 0.32 * (1 - s) * (1 - k / 6);
        g.drawImage(SP.steam, x - sz / 2, y - sz / 2, sz, sz);
      }
      g.globalAlpha = 1;
    },
    drawBadges(g) {
      const r = this.bR;
      for (let i = 0; i < BADGES.length; i++) {
        const b = BADGES[i];
        const x = this.bX0 + i * this.bGap, y = this.bY;
        const bt = this.badgeT[b];
        const have = this.found.indexOf(b) >= 0 && (bt === -1 || (bt !== undefined && this.t >= bt));
        if (!have) {
          g.strokeStyle = 'rgba(255,240,220,0.22)';
          g.lineWidth = Math.max(1.2, r * 0.12);
          g.beginPath();
          g.arc(x, y, r * 0.8, 0, TAU);
          g.stroke();
          continue;
        }
        const e = bt > 0 ? F.easeOutBack(Math.min(1, (this.t - bt) / 0.45), 2.6) : 1;
        const rr = r * e;
        const fresh = this.fresh.indexOf(b) >= 0;
        if (fresh) {
          g.save();
          g.globalCompositeOperation = 'lighter';
          g.globalAlpha = 0.35 + 0.15 * Math.sin(this.t * 4 + i);
          g.drawImage(SP.glow, x - rr * 2, y - rr * 2, rr * 4, rr * 4);
          g.restore();
        }
        g.fillStyle = 'rgba(255,248,235,0.95)';
        g.beginPath();
        g.arc(x, y, rr, 0, TAU);
        g.fill();
        g.strokeStyle = fresh ? '#ffd75a' : 'rgba(200,160,110,0.9)';
        g.lineWidth = Math.max(1.5, r * 0.14);
        g.stroke();
        g.save();
        g.translate(x, y);
        g.scale(e, e);
        drawIcon(g, b, r * 0.62, this.t);
        g.restore();
      }
    },
    drawButton(g) {
      const a = this.btnA;
      const x = L.btnX, y = L.btnY, r = L.btnR * (1 + 0.05 * Math.sin(this.t * 3.2));
      g.save();
      g.globalAlpha = a;
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.beginPath();
      g.arc(x + r * 0.06, y + r * 0.1, r, 0, TAU);
      g.fill();
      const rg = g.createRadialGradient(x - r * 0.3, y - r * 0.4, 0, x, y, r);
      rg.addColorStop(0, '#fffaf0');
      rg.addColorStop(1, '#f1d9b4');
      g.fillStyle = rg;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
      // 白い芯のろうそく（＝もういちど）
      const cw = r * 0.2, ch = r * 0.78;
      const cy = y + r * 0.08;
      g.fillStyle = '#f8f3e7';
      g.strokeStyle = 'rgba(90,60,40,0.6)';
      g.lineWidth = Math.max(1.2, r * 0.05);
      F.roundRect(g, x - cw / 2, cy - ch / 2, cw, ch, cw * 0.4);
      g.fill();
      g.stroke();
      g.strokeStyle = '#5b4636';
      g.beginPath();
      g.moveTo(x, cy - ch / 2);
      g.lineTo(x, cy - ch / 2 - r * 0.14);
      g.stroke();
      // くるっと矢印
      g.strokeStyle = '#d0682c';
      g.lineWidth = Math.max(2, r * 0.1);
      g.lineCap = 'round';
      g.beginPath();
      g.arc(x, y, r * 0.66, -Math.PI * 0.2, Math.PI * 1.15);
      g.stroke();
      const ea = Math.PI * 1.15;
      const ex = x + Math.cos(ea) * r * 0.66, ey = y + Math.sin(ea) * r * 0.66;
      g.fillStyle = '#d0682c';
      g.beginPath();
      g.moveTo(ex + r * 0.17, ey + r * 0.05);
      g.lineTo(ex - r * 0.12, ey + r * 0.14);
      g.lineTo(ex - r * 0.02, ey - r * 0.18);
      g.closePath();
      g.fill();
      g.restore();
      // ヒント
      if (this.idle > 6) {
        const ph = (this.idle * 1.4) % 1;
        const press = ph < 0.3 ? Math.sin((ph / 0.3) * Math.PI) : 0;
        F.drawHand(g, x + r * 0.2, y + r * 0.2 + press * L.m * 0.01, L.m * 0.11, F.clamp((this.idle - 6) * 2, 0, 1), -0.3);
      }
    },
  });

  // ---- バッジの絵（文字なし） ----
  function arcs(g, r, cols, a0, a1) {
    g.lineCap = 'round';
    const w = r / (cols.length + 0.6);
    for (let k = 0; k < cols.length; k++) {
      g.strokeStyle = cols[k];
      g.lineWidth = w * 0.95;
      g.beginPath();
      g.arc(0, r * 0.35, r - k * w, a0, a1);
      g.stroke();
    }
  }
  function drawIcon(g, b, r, t) {
    const R = '#e2263a', O = '#f7801c', Y = '#face28', G = '#3ab052', B = '#267ad6', P = '#8c50c8';
    g.lineJoin = 'round';
    g.lineCap = 'round';
    switch (b) {
      case 'great':
        F.drawStar(g, 0, 0, r * 1.05, '#ffcf3a');
        break;
      case 'deep':
        arcs(g, r * 1.05, [R, O, Y, G, B, P], Math.PI, TAU);
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(0, r * 0.35, r * 0.16, Math.PI, TAU);
        g.fill();
        break;
      case 'shallow':
        arcs(g, r * 1.05, [P, B], Math.PI, TAU);
        break;
      case 'hole':
        g.fillStyle = '#f2c46a';
        g.beginPath();
        g.arc(0, 0, r * 0.95, 0, TAU);
        g.fill();
        g.fillStyle = '#3a2418';
        g.beginPath();
        g.ellipse(0, 0, r * 0.42, r * 0.55, 0, 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(255,220,120,0.9)';
        g.beginPath();
        g.arc(0, r * 0.12, r * 0.18, 0, TAU);
        g.fill();
        break;
      case 'marble':
        g.fillStyle = B;
        g.beginPath();
        g.arc(0, 0, r, 0, TAU);
        g.fill();
        g.fillStyle = Y;
        g.beginPath();
        g.arc(0, -r * 0.5, r * 0.5, Math.PI / 2, -Math.PI / 2, false);
        g.arc(0, r * 0.5, r * 0.5, -Math.PI / 2, Math.PI / 2, true);
        g.arc(0, 0, r, Math.PI / 2, -Math.PI / 2, false);
        g.fill();
        break;
      case 'melt':
        g.fillStyle = O;
        F.roundRect(g, -r * 0.35, -r * 0.95, r * 0.7, r * 1.2, r * 0.25);
        g.fill();
        g.beginPath();
        g.moveTo(-r * 0.12, r * 0.3);
        g.quadraticCurveTo(-r * 0.28, r * 0.75, 0, r * 0.95);
        g.quadraticCurveTo(r * 0.28, r * 0.75, r * 0.12, r * 0.3);
        g.fill();
        break;
      case 'water':
        g.fillStyle = '#5fb2e6';
        g.beginPath();
        g.moveTo(0, -r * 0.95);
        g.quadraticCurveTo(r * 0.85, r * 0.1, r * 0.55, r * 0.6);
        g.arc(0, r * 0.35, r * 0.6, 0.4, Math.PI - 0.4);
        g.quadraticCurveTo(-r * 0.85, r * 0.1, 0, -r * 0.95);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.8)';
        g.beginPath();
        g.arc(-r * 0.22, r * 0.3, r * 0.15, 0, TAU);
        g.fill();
        break;
      case 'droop':
        g.strokeStyle = P;
        g.lineWidth = r * 0.3;
        g.beginPath();
        g.moveTo(-r * 0.7, -r * 0.6);
        g.quadraticCurveTo(r * 0.5, -r * 0.8, r * 0.45, r * 0.3);
        g.stroke();
        g.fillStyle = P;
        g.beginPath();
        g.arc(r * 0.45, r * 0.75, r * 0.17, 0, TAU);
        g.fill();
        break;
      case 'crack':
        g.fillStyle = '#9fc8ef';
        g.beginPath();
        g.arc(0, 0, r, 0, TAU);
        g.fill();
        g.strokeStyle = '#ffffff';
        g.lineWidth = r * 0.2;
        g.beginPath();
        g.moveTo(-r * 0.2, -r * 0.95);
        g.lineTo(r * 0.15, -r * 0.3);
        g.lineTo(-r * 0.2, r * 0.15);
        g.lineTo(r * 0.2, r * 0.95);
        g.stroke();
        break;
      case 'spiral':
        g.strokeStyle = '#e8569a';
        g.lineWidth = r * 0.22;
        g.beginPath();
        for (let k = 0; k <= 40; k++) {
          const a = (k / 40) * TAU * 2.2 + t * 0.6;
          const rr = r * (0.1 + (k / 40) * 0.85);
          if (k === 0) g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        g.stroke();
        break;
      case 'pop':
        g.strokeStyle = G;
        g.lineWidth = r * 0.3;
        g.beginPath();
        g.arc(r * 0.1, r * 0.1, r * 0.5, -0.5, 3.6);
        g.stroke();
        g.strokeStyle = 'rgba(120,90,60,0.7)';
        g.lineWidth = r * 0.12;
        for (const dx of [-0.7, -0.35]) {
          g.beginPath();
          g.moveTo(r * dx, -r * 0.95);
          g.lineTo(r * dx, -r * 0.55);
          g.stroke();
        }
        break;
      case 'fix':
        g.fillStyle = '#f06292';
        g.beginPath();
        g.moveTo(0, r * 0.9);
        g.bezierCurveTo(-r * 1.3, -r * 0.1, -r * 0.5, -r * 1.1, 0, -r * 0.4);
        g.bezierCurveTo(r * 0.5, -r * 1.1, r * 1.3, -r * 0.1, 0, r * 0.9);
        g.fill();
        break;
      case 'tilt':
        g.save();
        g.rotate(0.35);
        g.fillStyle = Y;
        F.roundRect(g, -r * 0.3, -r * 0.9, r * 0.6, r * 1.5, r * 0.2);
        g.fill();
        g.restore();
        g.strokeStyle = 'rgba(120,90,60,0.8)';
        g.lineWidth = r * 0.12;
        g.beginPath();
        g.moveTo(-r, r * 0.85);
        g.lineTo(r, r * 0.85);
        g.stroke();
        break;
      case 'dance':
        F.drawFlame(g, 0, r * 0.75, r * 1.5, t * 3, 1.3, 0.6);
        break;
      case 'blowout':
        g.strokeStyle = 'rgba(140,140,150,0.9)';
        g.lineWidth = r * 0.2;
        g.beginPath();
        g.moveTo(0, r * 0.9);
        g.bezierCurveTo(-r * 0.7, r * 0.3, r * 0.7, -r * 0.1, 0, -r * 0.5);
        g.bezierCurveTo(-r * 0.4, -r * 0.8, r * 0.2, -r * 1.0, r * 0.3, -r * 0.8);
        g.stroke();
        break;
    }
  }
})();
