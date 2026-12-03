// f64 カービングキャンドル — シーン3：余韻
(function () {
  'use strict';
  const F = window.F64;
  const TAU = Math.PI * 2;
  const L = F.L;
  const SP = F.sp;
  const bt = F.bt;
  const drawHanger = F.drawHanger;
  // =========================================================
  // シーン3：余韻（並んだキャンドル）
  const STORE = 'f64-carving-candles-v1';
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
  function saveOne(cd) {
    try {
      const a = loadSaved();
      a.push({ l: cd.layers.slice(), s: cd.seed });
      while (a.length > 12) a.shift();
      localStorage.setItem(STORE, JSON.stringify(a));
    } catch (e) {}
  }

  const Fin = (F.FinaleScene = {
    enter(arg) {
      const hero = arg.cd;
      const prev = loadSaved();
      saveOne(hero);
      const others = prev.slice(-4).reverse();
      for (let k = 0; others.length < 4 && k < PRESETS.length; k++) others.push(PRESETS[k]);
      this.items = [];
      const order = [others[2], others[0], null, others[1], others[3]];
      for (let k = 0; k < 5; k++) {
        const o = order[k];
        let cd;
        if (o) {
          cd = new F.Candle(o.l, o.s);
          cd.finishAll();
          cd.buildTextures();
        } else {
          cd = hero;
          cd.finishAll();
        }
        cd.burnt = false;
        // 主役から順に、となりへ火が移っていく
        const litAt = [2.5, 1.7, 0.9, 2.0, 2.8][k];
        this.items.push({ cd, hero: !o, k, litAt, lit: 0 });
      }
      this.t = 0;
      this.btnA = 0;
      this.idle = 0;
      this.sparks = [];
      this.baked = false; // 全部灯ったら、ろうそく・映り込み・壁の明かりを下層に焼き込む
      this.layoutItems();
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
        it.sp = F.candleSprite(it.cd, sc, F.DPR, 0.35 + k * 0.9);
        it.left = it.x - it.sp.cx;
        it.top = base - it.sp.baseY;
        it.fx = it.left + it.sp.wickX;
        it.fy = it.top + it.sp.wickY;
        it.flare = 0;
        it.seed = k * 1.7 + 0.3;
        it.bob = it.hero ? 1 : 0;
      }
      // 奥から描く
      this.drawOrder = this.items.slice().sort((a, b) => (a.hero ? 1 : 0) - (b.hero ? 1 : 0) || a.sc - b.sc);
    },
    resize() {
      this.layoutItems();
      for (const it of this.items) if (it.lit > 0) it.lit = 1;
    },
    onDown(x, y) {
      this.idle = 0;
      if (this.btnA > 0.5 && Math.hypot(x - L.btnX, y - L.btnY) < L.btnR * 1.5) {
        F.audio.pop();
        F.go('dip');
        return;
      }
      // いちばん近いろうそくの炎がゆらっ
      let best = null, bd = 1e9;
      for (const it of this.items) {
        const d = Math.abs(it.x - x);
        if (d < bd) {
          bd = d;
          best = it;
        }
      }
      if (best) {
        if (best.lit === 0) best.litAt = this.t;
        best.flare = 1;
        F.audio.bell(best.k * 2 + 1);
        F.sparks.add(this.sparks, best.fx, best.fy - best.sc * 0.05, 6, L.m * 0.25, null);
      }
    },
    onMove() {},
    onUp() {},
    update(dt) {
      this.t += dt;
      this.idle += dt;
      if (F.fade > 0) F.fade = Math.max(0, F.fade - dt / 1.0);
      if (this.t > 3.6) this.btnA = Math.min(1, this.btnA + dt * 2);
      for (const it of this.items) {
        it.flare = Math.max(0, it.flare - dt * 1.2);
        it.bob = Math.max(0, it.bob - dt * 0.8);
        if (this.t >= it.litAt && it.lit === 0) {
          it.lit = 0.001;
          if (it.hero) {
            F.audio.light();
            F.sparks.add(this.sparks, it.fx, it.fy, 10, L.m * 0.3, null);
          } else F.audio.bell(it.k * 2 + 2);
          if (it.k === 4) F.audio.chord();
        }
        if (it.lit > 0) it.lit = Math.min(1, it.lit + dt / 0.7);
      }
      if (this.t < 1.2 && Math.random() < dt * 20) {
        const h = this.items[2];
        F.sparks.add(this.sparks, h.x + (Math.random() - 0.5) * h.sc * 0.6, h.top + h.sp.baseY - h.sc * Math.random() * 0.8, 1, L.m * 0.15, null);
      }
      F.sparks.upd(this.sparks, dt);
      if (!this.baked && this.t > 3.6) {
        let all = true;
        for (const it of this.items) if (it.lit < 1 || it.bob > 0) all = false;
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
        if (it.lit <= 0) continue;
        const s = it.sc * (2.4 + it.flare * 0.6) * (0.4 + 0.6 * F.smooth(it.lit));
        g.globalAlpha = (0.32 + 0.05 * F.wobble(t * 2.3, it.seed)) * F.smooth(it.lit);
        g.drawImage(SP.glow, it.fx - s / 2, it.fy - s * 0.5, s, s);
      }
      g.restore();
      // 机への映り込み
      for (const it of this.drawOrder) {
        const sp = it.sp;
        const baseY = it.top + sp.baseY;
        g.save();
        g.globalAlpha = 0.16;
        g.translate(0, baseY * 2 + it.sc * 0.03);
        g.scale(1, -1);
        g.drawImage(sp.canvas, it.left, it.top, sp.w, sp.h);
        g.restore();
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
        const sp = it.sp;
        let dy = 0;
        if (it.hero && it.bob > 0) dy = -Math.sin(it.bob * Math.PI) * H * 0.02;
        g.drawImage(sp.canvas, it.left, it.top + dy, sp.w, sp.h);
      }
    },
    drawLive(g) {
      const t = this.t;
      // 炎のまわりの明かり（小さくゆらぐ）
      for (const it of this.drawOrder) {
        if (it.lit <= 0) continue;
        const k = F.easeOutBack(it.lit, 2.2);
        // こげた芯の先
        g.strokeStyle = '#2a1e18';
        g.lineWidth = Math.max(1.3, it.sc * 0.011);
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(it.fx - it.sc * 0.004, it.fy + it.sc * 0.03);
        g.lineTo(it.fx, it.fy);
        g.stroke();
        g.save();
        g.globalCompositeOperation = 'lighter';
        const s = it.sc * 0.5 * k;
        g.globalAlpha = 0.5 * Math.min(1, it.lit * 2);
        g.drawImage(SP.glow, it.fx - s / 2, it.fy - s * 0.6, s, s);
        g.restore();
        F.drawFlame(g, it.fx, it.fy, it.sc * 0.085 * k, t + it.seed * 3, it.seed, it.flare);
      }
      F.sparks.draw(g, this.sparks);
      // もう一回ボタン
      if (this.btnA > 0) this.drawButton(g);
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
})();
