// f64 カービングキャンドル — シーン2：カービング（旧版・置き換え予定）
(function () {
  'use strict';
  const F = window.F64;
  const TAU = Math.PI * 2;
  const L = F.L;
  const SP = F.sp;
  const bt = F.bt;
  // =========================================================
  // シーン2：めくる（カービング）
  const SWEET = 0.5; // 右手前
  const Peel = (F.PeelScene = {
    enter(arg) {
      const cd = (this.cd = arg.cd);
      cd.makePetals();
      cd.buildTextures();
      cd.wet = 0;
      this.from = { cx: arg.cx, topY: arg.topY, sc: arg.sc };
      this.swing0 = arg.swing || 0;
      this.t = 0;
      this.phase = 'zoom';
      this.pt = 0;
      this.rot = 0;
      this.spin = 0.24;
      this.idle = 0;
      this.pendingCut = 0;
      this.cutting = null;
      this.sparks = [];
      this.nub = null;
      this.knifeA = 0;
      this.knifeX = 0;
      this.knifeY = 0;
      this.sweep = -1;
      this.flame = 0;
      this.dragY = null;
      this.curlCount = 0;
      this.doneT = 0;
      this.firstCutAt = -1;
    },
    resize() {},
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
      for (const p of this.cd.petals) if (p.state === 0) n++;
      return n;
    },
    pickPetal() {
      let best = null, bd = 1e9;
      for (const p of this.cd.petals) {
        if (p.state !== 0) continue;
        const a = F.wrapAngle(p.phi - this.rot);
        if (Math.cos(a) < 0.15) continue;
        const d = Math.abs(F.wrapAngle(a - SWEET));
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      return best;
    },
    startCut(p) {
      p.state = 1;
      p.cut = 0;
      p.lift = 0;
      this.cutting = p;
      if (this.firstCutAt < 0) this.firstCutAt = F.clock;
      F.audio.slice();
    },
    onDown(x, y) {
      this.idle = 0;
      this.dragY = y;
      this.dragX = x;
      if (this.phase !== 'carve') return;
      if (this.remaining() === 0) return;
      if (this.cutting) {
        this.pendingCut = Math.min(1, this.pendingCut + 1);
      } else {
        this.pendingCut = 1;
      }
    },
    onMove(x, y) {
      if (this.dragY === null) return;
      const d = Math.hypot(x - this.dragX, y - this.dragY);
      this.dragX = x;
      this.dragY = y;
      this.idle = 0;
      if (this.cutting && this.cutting.state === 1) this.cutting.cut = Math.min(1, this.cutting.cut + d / (L.H * 0.3));
    },
    onUp() {
      this.dragY = null;
    },
    update(dt) {
      this.t += dt;
      this.idle += dt;
      const cd = this.cd;
      F.sparks.upd(this.sparks, dt);
      if (this.phase === 'zoom') {
        this.pt += dt / 1.3;
        this.swing0 *= Math.pow(0.05, dt);
        F.bgDirty = true; // 背景を切り替え中
        if (this.pt >= 1) {
          this.pt = 0;
          this.phase = 'trim';
          F.dropBG('dip');
          F.audio.slice();
        }
      } else if (this.phase === 'trim') {
        // 底の丸い滴だまりを切り落とす
        this.pt += dt / 0.7;
        if (this.pt >= 0.55 && !this.nub) {
          const v = this.view();
          this.nub = { x: v.cx, y: v.topY + v.sc * F.CE, vy: 0, rotv: 2.5, rot: 0, r: cd.Rvis * v.sc * 0.75, land: false, a: 1 };
          cd.flat = 1;
        }
        if (this.pt >= 1) {
          this.pt = 0;
          this.phase = 'carve';
          this.idle = 0;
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
        } else {
          n.a = Math.max(0, n.a - dt * 0.6);
        }
      }
      // 回転
      let spin = this.spin;
      if (this.phase === 'carve' && this.pendingCut && !this.cutting && !this.pickPetal()) spin = 1.8;
      if (this.phase === 'glaze' || this.phase === 'admire' || this.phase === 'out') spin = 0.45;
      this.rot += spin * dt;
      // 放置したらヒント→自動
      // 切っている・めくれている間は「放置」とみなさない
      for (const p of cd.petals) if (p.state === 1 || p.state === 2) this.idle = Math.min(this.idle, 0.3);
      if (this.phase === 'carve' && !this.cutting && !this.pendingCut && this.remaining() > 0 && this.idle > 4) {
        this.pendingCut = 1;
        this.idle = 0;
      }
      if (this.phase === 'carve' && this.pendingCut && !this.cutting) {
        const p = this.pickPetal();
        if (p) {
          this.pendingCut = 0;
          this.startCut(p);
        }
      }
      // 切る・めくる
      for (const p of cd.petals) {
        if (p.state === 1) {
          p.cut = Math.min(1, p.cut + dt / 0.5);
          p.lift = 0.5 * p.cut;
          if (p.cut >= 1) {
            p.state = 2;
            p.t = 0;
            this.cutting = null;
            F.audio.curl(this.curlCount++);
          }
        } else if (p.state === 2) {
          p.t += dt / 1.05;
          p.P = 0.04 + 0.96 * F.easeOutBack(p.t, 1.6);
          p.lift = 0.5 * Math.max(0, 1 - p.t * 2.2);
          if (p.t >= 1) {
            p.state = 3;
            p.P = 1;
            p.lift = 0;
            p.sparkle = true;
          }
        }
      }
      // ナイフの位置
      if (this.cutting) {
        const p = this.cutting;
        const v = this.view();
        const pt = F.surfacePoint(cd, v, p.phi, p.yb + (1 - p.cut) * p.L);
        this.knifeX = pt.x;
        this.knifeY = pt.y;
        this.knifeA = Math.min(1, this.knifeA + dt * 8);
      } else if (this.knifeA > 0) {
        // 切り終えたら外へ引き抜きながら消える
        this.knifeA = Math.max(0, this.knifeA - dt * 5);
        this.knifeX += L.m * 0.5 * dt;
        this.knifeY -= L.m * 0.35 * dt;
      }
      // すべてめくれた → つや出し → 点火 → 余韻へ
      if (this.phase === 'carve' && this.remaining() === 0 && !this.cutting) {
        let allDone = true;
        for (const p of cd.petals) if (p.state !== 3) allDone = false;
        if (allDone) {
          this.doneT += dt;
          if (this.doneT > 0.7) {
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
          const v = this.view();
          F.sparks.add(this.sparks, v.cx + (Math.random() - 0.5) * v.sc * 0.5, v.topY + v.sc * (this.sweep * 0.95) * F.CE, 1, L.m * 0.1, null);
        }
        if (this.pt >= 1) {
          this.sweep = -1;
          this.phase = 'admire';
          this.pt = 0;
        }
      } else if (this.phase === 'admire') {
        // できあがりをひと回り眺める
        this.pt += dt;
        if (this.pt > 1.6) {
          this.phase = 'out';
          this.pt = 0;
        }
      } else if (this.phase === 'out') {
        this.pt += dt / 0.9;
        F.fade = F.smooth(this.pt);
        if (this.pt >= 1) F.go('finale', { cd });
      }
    },
    drawBG(gb) {
      const W = L.W, H = L.H;
      if (this.phase === 'zoom') {
        const e = F.easeInOut(this.pt);
        if (F.bg.dip) gb.drawImage(F.getBG('dip'), 0, 0, W, H);
        gb.globalAlpha = e;
        gb.drawImage(F.getBG('peel'), 0, 0, W, H);
        gb.globalAlpha = 1;
      } else {
        gb.drawImage(F.getBG('peel'), 0, 0, W, H);
      }
    },
    draw(g) {
      const W = L.W, H = L.H;
      const cd = this.cd;
      const v = this.view();
      // 机の上の影
      const bl = F.getBlob();
      const sw = cd.Rvis * v.sc * 5.2;
      g.globalAlpha = 0.5 * (this.phase === 'zoom' ? this.pt : 1);
      g.drawImage(bl, v.cx - sw / 2, L.tableY + H * 0.01, sw, H * 0.06);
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
      // 吊るし
      const hookY = v.topY - v.sc * 0.1;
      g.strokeStyle = '#2b2522';
      g.lineWidth = Math.max(1.5, L.m * 0.003);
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
      if (this.phase === 'trim') {
        const k = F.easeInOut(this.pt / 0.6);
        const y = v.topY + v.sc * (F.CE - 0.02);
        const x = F.lerp(v.cx - v.sc * 0.35, v.cx + v.sc * 0.3, k);
        F.drawKnife(g, x, y, -1.45, v.sc * 0.3, F.clamp(1.2 - this.pt, 0, 1));
      }
      // 切っているナイフ
      if (this.knifeA > 0.01) {
        F.drawKnife(g, this.knifeX, this.knifeY, 0.22, v.sc * 0.32, this.knifeA);
      }
      // めくれた花びらのきらめき
      for (const p of cd.petals) {
        if (p.sparkle) {
          p.sparkle = false;
          F.sparks.add(this.sparks, p.tipX, p.tipY, 9, L.m * 0.35, null);
        }
      }
      F.sparks.draw(g, this.sparks);
      // ヒント：ろうそくの上をなぞる手
      if (this.phase === 'carve' && !this.cutting && this.remaining() > 0 && this.idle > 2.0) {
        const a = F.clamp((this.idle - 2.0) * 2, 0, 1);
        const ph = (this.idle * 0.7) % 1;
        const p = this.pickPetal() || cd.petals[0];
        const top = F.surfacePoint(cd, v, p.phi, p.yb + p.L * 0.95);
        const bot = F.surfacePoint(cd, v, p.phi, p.yb + p.L * 0.1);
        const k = F.easeInOut(F.clamp(ph / 0.7, 0, 1));
        const hx = F.lerp(top.x, bot.x, k), hy = F.lerp(top.y, bot.y, k);
        const fa = a * (ph < 0.8 ? 1 : 1 - (ph - 0.8) / 0.2);
        g.strokeStyle = 'rgba(255,250,235,' + (0.55 * fa).toFixed(3) + ')';
        g.lineWidth = Math.max(3, L.m * 0.008);
        g.lineCap = 'round';
        g.setLineDash([L.m * 0.012, L.m * 0.018]);
        g.beginPath();
        g.moveTo(top.x, top.y);
        g.lineTo(hx, hy);
        g.stroke();
        g.setLineDash([]);
        F.drawHand(g, hx, hy, L.m * 0.13, fa, -0.3);
      }
    },
  });

})();
