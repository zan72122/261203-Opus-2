// f64 カービングキャンドル — シーン1：ロウに浸す
(function () {
  'use strict';
  const F = window.F64;
  const TAU = Math.PI * 2;
  const L = F.L;
  const SP = F.sp;
  const bt = F.bt;
  const drawHanger = F.drawHanger;
  // =========================================================
  // シーン1：ロウに浸す
  const Dip = (F.DipScene = {
    enter() {
      this.cd = new F.Candle([], (Math.random() * 1e9) | 0);
      this.cd.Rvis = this.cd.radius();
      this.x = L.W * 0.5;
      this.lower = 0; // 0..1 下げ具合
      this.phase = 'idle';
      this.pt = 0;
      this.vat = -1;
      this.fromX = this.x;
      this.queue = [];
      this.time = 0;
      this.idle = 0;
      this.ripples = [];
      this.drops = [];
      this.steam = [];
      this.sparks = [];
      this.hang = 0; // 吊るし下がった滴の成長
      this.dripT = 0;
      this.dotPop = [0, 0, 0, 0, 0, 0, 0, 0];
      this.dotGone = []; // 溶けて消えていく丸
      this.vatGlow = [0, 0, 0, 0, 0, 0, 0, 0];
      this.doneT = -1;
      this.heat = 0.3; // ろうそくの温度
      this.lastOp = ''; // 'wax' | 'water'
      this.cur = null; // いま浸している依頼 { i, busy }
      this.press = null; // 押したままの槽
      this.soak = 0;
      this.meltT = 0;
      this.melted = 0;
      this.swirls = [];
      this.cpuffs = [];
      this.bubbles = [];
      this.swing = 0;
      this.swingV = 0;
      this.lastDripSnd = 0;
      for (let i = 0; i < 7; i++) for (let k = 0; k < 3; k++) this.spawnSteam(i, Math.random());
    },
    resize() {
      this.x = F.clamp(this.x, 0, L.W);
    },
    // これから増える層の数（水は数えない）
    pending() {
      let n = this.cd.layers.length;
      for (const q of this.queue) if (q.i < 7) n++;
      if (this.phase !== 'idle' && this.cur && this.cur.i < 7 && (this.phase === 'move' || this.phase === 'down')) n++;
      return n;
    },
    suggest() {
      const used = this.cd.layers;
      for (let k = 0; k < 7; k++) if (used.indexOf(k) < 0) return k;
      return used.length % 7;
    },
    request(i) {
      if (i < 7 && this.pending() >= 8) return;
      if (i === 7 && this.doneT > 0.9) return;
      if (this.queue.length >= 2) return;
      // 前の浸しが終わらないうちに次をたのむ＝連打（熱いまま重ねる→色がまざる）
      const busy = this.phase !== 'idle' || this.queue.length > 0;
      this.queue.push({ i, busy });
      this.vatGlow[i] = 1;
      F.audio.pop();
    },
    onDown(x, y) {
      this.idle = 0;
      let best = 0, bd = 1e9;
      for (let i = 0; i < 8; i++) {
        const d = Math.abs(L.vatX[i] - x);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      this.press = { i: best };
      if (this.doneT >= 0 && best < 7) return;
      this.request(best);
    },
    onMove() {},
    onUp() {
      this.press = null;
    },
    spawnSteam(i, life) {
      this.steam.push({
        x: L.vatX[i] + (Math.random() - 0.5) * L.vatRX * 1.1,
        y: L.vatY + (Math.random() - 0.3) * L.vatRY,
        vx: (Math.random() - 0.5) * L.m * 0.01,
        vy: -L.H * (0.03 + Math.random() * 0.025),
        life: life || 0,
        dur: 3 + Math.random() * 2,
        size: L.vatRX * (0.6 + Math.random() * 0.5),
        vat: i,
      });
    },
    liqY() {
      return L.vatY + L.liqDY;
    },
    topY() {
      const maxDrop = this.liqY() - L.dipTopY - L.dipSc * 0.03;
      return L.dipTopY + maxDrop * this.lower;
    },
    bottomY() {
      return this.topY() + L.dipSc * F.CE;
    },
    update(dt) {
      this.time += dt;
      this.idle += dt;
      const cd = this.cd;
      // 槽の光
      for (let i = 0; i < 8; i++) this.vatGlow[i] = Math.max(0, this.vatGlow[i] - dt * 1.5);
      for (let k = 0; k < 8; k++) this.dotPop[k] = Math.max(0, this.dotPop[k] - dt * 2);
      for (let k = this.dotGone.length - 1; k >= 0; k--) {
        this.dotGone[k].life += dt / 0.8;
        if (this.dotGone[k].life >= 1) this.dotGone.splice(k, 1);
      }
      // 揺れ（移動で振り子のように）
      this.swingV += (-this.swing * 30 - this.swingV * 3.2) * dt;
      this.swing += this.swingV * dt;
      // 温度：空気中ではゆっくり冷める
      const inLiquid = this.phase === 'hold' || (this.phase === 'down' && this.bottomY() > this.liqY());
      if (!inLiquid) this.heat += ((0.04 - this.heat) * dt) / 25;
      cd.hot = F.smooth((this.heat - 0.8) / 0.25);
      cd.frost = F.smooth((0.22 - this.heat) / 0.16) * (cd.layers.length ? 1 : 0.4);
      // 太さはなめらかに（溶けると細くなる）
      cd.Rvis += (cd.radius() - cd.Rvis) * Math.min(1, dt * 5);
      // 自動進行（ヒント→自動で浸す）
      if (this.phase === 'idle' && !this.queue.length && cd.layers.length < 8 && this.doneT < 0) {
        if (this.idle > 5 || (this.time > 30 && this.idle > 0.5)) {
          this.request(this.suggest());
          this.idle = 0;
        }
      }
      // 動作
      if (this.phase === 'idle' && this.queue.length) {
        this.cur = this.queue.shift();
        this.vat = this.cur.i;
        this.phase = 'move';
        this.pt = 0;
        this.fromX = this.x;
        this.moveDur = 0.25 + (Math.abs(L.vatX[this.vat] - this.x) / L.W) * 0.8;
        this.soak = 0;
        this.meltT = 0;
        this.melted = 0;
      }
      const water = this.vat === 7;
      if (this.phase === 'move') {
        this.pt += dt / this.moveDur;
        const e = F.easeInOut(this.pt);
        const nx = F.lerp(this.fromX, L.vatX[this.vat], e);
        this.swingV -= ((nx - this.x) / Math.max(dt, 1e-3)) * 0.0006 * dt * 60;
        this.x = nx;
        if (this.pt >= 1) {
          this.phase = 'down';
          this.pt = 0;
        }
      } else if (this.phase === 'down') {
        this.pt += dt / 0.6;
        const before = this.bottomY() > this.liqY();
        this.lower = F.easeInOut(this.pt);
        if (!before && this.bottomY() > this.liqY()) {
          if (water) {
            F.audio.splash();
            if (this.heat > 0.5 && cd.layers.length) {
              // 熱いロウを水に入れると、じゅっ（湯気がもくもく）
              F.audio.sizzle();
              this.addCPuff(10);
              F.discover('sizzle');
            }
          } else F.audio.plunge();
          this.addRipple(3);
        }
        if (this.pt >= 1) {
          this.phase = 'hold';
          this.pt = 0;
          if (water) {
            this.heat = Math.min(this.heat, 0.12);
            this.lastOp = 'water';
            cd.wet = 0;
            F.discover('water');
          } else {
            // 連打で、前のロウが熱いうちに重ねると色がまざってマーブルに
            let mixWith = -1;
            const n = cd.layers.length;
            if (this.cur && this.cur.busy && this.lastOp === 'wax' && n > 0 && cd.layers[n - 1] !== this.vat) {
              mixWith = cd.layers[n - 1];
              F.discover('marble');
            }
            cd.addLayer(this.vat, mixWith);
            cd.wet = 1;
            this.heat = Math.min(1.05, Math.max(this.heat, 0.66) + (this.cur && this.cur.busy ? 0.12 : 0));
            this.lastOp = 'wax';
            this.dotPop[cd.layers.length - 1] = 1;
          }
          this.addRipple(2);
        }
      } else if (this.phase === 'hold') {
        // 押したままなら、浸したまま
        const held = this.press && this.press.i === this.vat;
        if (held) {
          this.soak += dt;
          this.pt = Math.min(this.pt + dt / 0.35, 0.99);
          if (water) {
            this.heat = Math.max(0, this.heat - dt * 0.2);
            if (Math.random() < dt * 6) this.bubbles.push({ x: this.x + (Math.random() - 0.5) * L.dipSc * 0.25, life: 0, vat: 7 });
          } else {
            this.heat = Math.min(1.1, this.heat + dt * 0.12);
            // 少し持ち上げて、細くなっていくのが見えるように
            this.lower = 1 - 0.32 * F.smooth((this.soak - 0.5) / 0.8);
            if (this.soak > 1.0) {
              // 長く浸けすぎると、外側の層からとけて細くなっていく
              this.meltT += dt;
              if (this.meltT > 0.8 && cd.layers.length > 0) {
                this.meltT = 0;
                const k = cd.layers.length - 1;
                const c = cd.layers[k];
                cd.popLayer();
                this.melted++;
                this.dotGone.push({ k, c, life: 0 });
                this.swirls.push({ vat: this.vat, col: F.WAX[c], life: 0 });
                F.audio.melt();
                if (this.melted >= 2) F.discover('melt');
                if (cd.layers.length === 0) F.discover('white');
              }
            }
          }
        } else this.pt += dt / 0.35;
        if (this.pt >= 1) {
          this.phase = 'up';
          this.pt = 0;
          this.upFrom = this.lower;
          F.audio.lift();
          // とけたあとは、この槽の色をひと皮まとって上がる
          if (!water && this.melted > 0) {
            cd.addLayer(this.vat, -1);
            this.dotPop[cd.layers.length - 1] = 1;
          }
        }
      } else if (this.phase === 'up') {
        this.pt += dt / 0.8;
        this.lower = (this.upFrom === undefined ? 1 : this.upFrom) * (1 - F.easeInOut(this.pt));
        if (!water) cd.wet = 1;
        if (this.pt >= 1) {
          this.phase = 'idle';
          this.lower = 0;
          this.idle = 0;
          this.hang = water ? 0 : 0.2;
          this.dripT = 0;
          this.cur = null;
        }
      }
      if (this.phase !== 'up' && this.phase !== 'hold' && this.phase !== 'down') cd.wet = Math.max(0, cd.wet - dt / 2.6);
      // 底から垂れる滴
      if (cd.wet > 0.25 && this.bottomY() < this.liqY() - 2) {
        this.hang += dt * 2.2;
        if (this.hang >= 1) {
          this.hang = 0.15;
          this.drops.push({ x: this.x, y: this.bottomY() + L.dipSc * 0.02, vy: 0, col: cd.outer(), r: L.dipSc * 0.011, vat: this.vat });
        }
      } else {
        this.hang = Math.max(0, this.hang - dt);
      }
      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i];
        d.vy += L.H * 2.6 * dt;
        d.y += d.vy * dt;
        if (d.y >= this.liqY()) {
          this.drops.splice(i, 1);
          if (d.vat >= 0) this.ripples.push({ x: d.x, vat: d.vat, r: 0, life: 0, dur: 0.7, w: 0.6 });
          if (this.time - this.lastDripSnd > 0.12) {
            F.audio.drip();
            this.lastDripSnd = this.time;
          }
        }
      }
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const r = this.ripples[i];
        r.life += dt / r.dur;
        if (r.life >= 1) this.ripples.splice(i, 1);
      }
      // 湯気
      for (let i = this.steam.length - 1; i >= 0; i--) {
        const s = this.steam[i];
        s.life += dt / s.dur;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.life >= 1) {
          const v = s.vat;
          this.steam.splice(i, 1);
          this.spawnSteam(v, 0);
        }
      }
      F.sparks.upd(this.sparks, dt);
      // 8回浸したら次へ
      if (cd.layers.length >= 8 && this.phase === 'idle') {
        if (this.doneT < 0) {
          this.doneT = 0;
          F.sparks.add(this.sparks, this.x, L.dipTopY + L.dipSc * 0.5, 18, L.m * 0.5, null);
          F.audio.shine();
        }
        this.doneT += dt;
        if (this.doneT > 1.4 && cd.wet < 0.55 && !this.queue.length) {
          F.go('peel', { cd, cx: this.x, topY: this.topY(), sc: L.dipSc, swing: this.swing, heat: this.heat });
        }
      } else if (this.doneT >= 0 && cd.layers.length < 8) this.doneT = -1;
      // 熱い・冷たいのしるし
      if (cd.hot > 0.05 && Math.random() < dt * cd.hot * 6) this.addCPuff(1);
      for (let i = this.cpuffs.length - 1; i >= 0; i--) {
        const c = this.cpuffs[i];
        c.life += dt / c.dur;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        if (c.life >= 1) this.cpuffs.splice(i, 1);
      }
      for (let i = this.swirls.length - 1; i >= 0; i--) {
        this.swirls[i].life += dt / 1.6;
        if (this.swirls[i].life >= 1) this.swirls.splice(i, 1);
      }
      for (let i = this.bubbles.length - 1; i >= 0; i--) {
        this.bubbles[i].life += dt / 0.6;
        if (this.bubbles[i].life >= 1) this.bubbles.splice(i, 1);
      }
    },
    addCPuff(n) {
      const R = this.cd.Rvis * L.dipSc;
      for (let k = 0; k < n; k++) {
        this.cpuffs.push({
          x: this.x + (Math.random() - 0.5) * R * 2.4,
          y: Math.min(this.liqY(), this.topY() + Math.random() * L.dipSc * 0.8),
          vx: (Math.random() - 0.5) * L.m * 0.03,
          vy: -L.m * (0.08 + Math.random() * 0.08),
          life: 0,
          dur: 1.2 + Math.random() * 0.8,
          size: L.m * (0.05 + Math.random() * 0.06),
        });
      }
    },
    addRipple(n) {
      for (let k = 0; k < n; k++) this.ripples.push({ x: this.x, vat: this.vat, r: 0, life: -k * 0.18, dur: 0.9, w: 1 });
    },
    drawBG(gb) {
      gb.drawImage(F.getBG('dip'), 0, 0, L.W, L.H);
    },
    draw(g) {
      const W = L.W, H = L.H;
      const t = this.time;
      // 槽のゆらめき・選択の光
      for (let i = 0; i < 8; i++) {
        const x = L.vatX[i], ly = this.liqY();
        g.globalAlpha = 0.18;
        const hx = x - L.vatRX * 0.25 + Math.sin(t * 0.7 + i) * L.vatRX * 0.08;
        g.drawImage(SP.hl, hx - L.vatRX * 0.3, ly - L.vatRY * 0.45, L.vatRX * 0.6, L.vatRY * 0.4);
        if (this.vatGlow[i] > 0) {
          g.globalAlpha = this.vatGlow[i] * 0.9;
          g.strokeStyle = '#fff6dc';
          g.lineWidth = Math.max(2, L.vatRY * 0.12);
          F.ellipse(g, x, L.vatY, L.vatRX * 1.1, L.vatRY * 1.14);
          g.stroke();
        }
      }
      g.globalAlpha = 1;
      // 波紋
      for (const r of this.ripples) {
        if (r.life < 0 || r.vat < 0) continue;
        const vx = L.vatX[r.vat];
        const R0 = this.cd.Rvis * L.dipSc;
        const rad = R0 * 1.1 + r.life * L.vatRX * 0.8 * r.w;
        g.save();
        F.ellipse(g, vx, this.liqY(), L.vatRX * 0.99, L.vatRY * 0.88);
        g.clip();
        g.strokeStyle = 'rgba(255,255,255,' + (0.45 * (1 - r.life)).toFixed(3) + ')';
        g.lineWidth = Math.max(1, L.vatRY * 0.06);
        F.ellipse(g, r.x, this.liqY(), rad, rad * L.vatRatio);
        g.stroke();
        g.restore();
      }
      // ろうそく
      const cd = this.cd;
      const sc = L.dipSc;
      const topY = this.topY();
      const cx = this.x;
      const hookY = topY - sc * 0.1;
      drawHanger(g, cx, L.railY, hookY, sc);
      const ly = this.liqY();
      const inVat = this.bottomY() > ly - 1;
      g.save();
      if (inVat) {
        const Rp = cd.Rvis * sc * 1.06;
        const clip = new Path2D();
        clip.rect(-10, -10, W + 20, ly + 10);
        clip.ellipse(cx, ly, Rp, Rp * L.vatRatio, 0, 0, TAU);
        g.clip(clip);
      }
      // 揺れ
      if (Math.abs(this.swing) > 0.0005) {
        g.translate(cx, hookY);
        g.rotate(this.swing);
        g.translate(-cx, -hookY);
      }
      const v = { cx, topY, sc, rot: 0, wickTop: hookY };
      F.renderCandle(g, cd, v, bt());
      g.setTransform(F.TDPR, 0, 0, F.TDPR, 0, 0);
      // 吊り下がる滴
      if (this.hang > 0.05 && !inVat) {
        const by = this.bottomY() + sc * 0.004;
        const hr = sc * 0.012 * Math.min(1, this.hang);
        g.fillStyle = F.rgb(F.shade(cd.outer(), 0.9));
        g.beginPath();
        g.moveTo(cx - hr * 0.6, by - hr * 0.2);
        g.quadraticCurveTo(cx, by - hr * 0.6, cx + hr * 0.6, by - hr * 0.2);
        g.arc(cx, by + hr * 0.6 * this.hang, hr, -0.2, Math.PI + 0.2);
        g.closePath();
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.7)';
        g.beginPath();
        g.arc(cx - hr * 0.35, by + hr * 0.4 * this.hang, hr * 0.25, 0, TAU);
        g.fill();
      }
      // ぬれたロウを伝う筋
      if (cd.wet > 0.05 && !inVat) {
        g.save();
        g.clip(F.bodyPath(cd, v));
        g.globalAlpha = cd.wet * 0.55;
        const R = cd.Rvis * sc;
        for (let k = 0; k < 4; k++) {
          const ph = (t * 0.45 + k * 0.27) % 1;
          const sx = cx + R * (-0.6 + k * 0.38);
          const sy = topY + sc * (0.1 + ph * 0.85);
          g.drawImage(SP.hl, sx - R * 0.08, sy - sc * 0.04, R * 0.16, sc * 0.08);
        }
        g.restore();
      }
      g.restore();
      // 液面とのふち
      if (inVat && this.topY() < ly) {
        const Rp = cd.Rvis * sc;
        const col = this.vat === 7 ? F.WATER : F.WAX[this.vat];
        g.strokeStyle = F.rgb(F.shade(col, 1.3), 0.85);
        g.lineWidth = Math.max(1.5, Rp * 0.12);
        F.ellipse(g, cx, ly, Rp * 1.12, Rp * 1.12 * L.vatRatio);
        g.stroke();
      }
      // 落ちる滴
      for (const d of this.drops) {
        g.fillStyle = F.rgb(F.shade(d.col, 0.92));
        g.beginPath();
        g.ellipse(d.x, d.y, d.r, d.r * (1.2 + Math.min(1, d.vy / H) * 0.8), 0, 0, TAU);
        g.fill();
      }
      // 湯気
      for (const s of this.steam) {
        const a = Math.sin(Math.PI * s.life) * 0.24;
        if (a <= 0.005) continue;
        g.globalAlpha = a;
        const sz = s.size * (0.6 + s.life * 1.2);
        g.drawImage(SP.steam, s.x - sz / 2, s.y - sz / 2, sz, sz);
      }
      // とけたロウが槽の中でうずを巻く
      for (const w of this.swirls) {
        const vx = L.vatX[w.vat], ly2 = this.liqY();
        g.save();
        F.ellipse(g, vx, ly2, L.vatRX * 0.99, L.vatRY * 0.88);
        g.clip();
        g.globalAlpha = 0.75 * (1 - w.life);
        g.strokeStyle = F.rgb(w.col);
        g.lineWidth = Math.max(2, L.vatRY * 0.16);
        const rr = L.vatRX * (0.25 + w.life * 0.6);
        g.beginPath();
        g.ellipse(vx, ly2, rr, rr * L.vatRatio, 0, w.life * 4, w.life * 4 + Math.PI * 1.4);
        g.stroke();
        g.restore();
      }
      // 水の中のあわ
      for (const b of this.bubbles) {
        g.globalAlpha = 0.8 * (1 - b.life);
        g.strokeStyle = '#ffffff';
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(b.x, this.liqY() - b.life * L.vatRY * 0.6, L.m * 0.006 * (1 + b.life), 0, TAU);
        g.stroke();
      }
      // ろうそくから立つ湯気（熱い・水でじゅっ）
      for (const c of this.cpuffs) {
        const a = Math.sin(Math.PI * c.life) * 0.4;
        if (a <= 0.005) continue;
        g.globalAlpha = a;
        const sz = c.size * (0.6 + c.life * 1.3);
        g.drawImage(SP.steam, c.x - sz / 2, c.y - sz / 2, sz, sz);
      }
      g.globalAlpha = 1;
      F.sparks.draw(g, this.sparks);
      this.drawDots(g);
      // ヒント
      if (this.phase === 'idle' && !this.queue.length && this.idle > 2.2 && cd.layers.length < 8) {
        const i = this.suggest();
        const a = F.clamp((this.idle - 2.2) * 2, 0, 1);
        const ph = (this.idle * 1.4) % 1;
        const press = ph < 0.3 ? Math.sin((ph / 0.3) * Math.PI) : 0;
        const hx = L.vatX[i], hy = L.vatY + L.vatRY * 0.2 + press * L.m * 0.012;
        if (ph < 0.6) {
          g.strokeStyle = 'rgba(255,255,255,' + (0.6 * a * (1 - ph / 0.6)).toFixed(3) + ')';
          g.lineWidth = 3;
          const rr = L.m * (0.02 + (ph / 0.6) * 0.06);
          F.ellipse(g, L.vatX[i], L.vatY + L.vatRY * 0.2, rr, rr * 0.6);
          g.stroke();
        }
        F.drawHand(g, hx, hy, L.m * 0.13, a, -0.3);
      }
    },
    drawDots(g) {
      const n = 8;
      const cx = L.W / 2;
      for (let k = 0; k < n; k++) {
        const x = cx + (k - (n - 1) / 2) * L.dotGap;
        const y = L.dotY;
        const lay = this.cd.layers[k];
        if (lay === undefined) {
          g.strokeStyle = 'rgba(255,240,220,0.35)';
          g.lineWidth = Math.max(1.5, L.dotR * 0.18);
          g.beginPath();
          g.arc(x, y, L.dotR * 0.82, 0, TAU);
          g.stroke();
        } else {
          const s = L.dotR * (1 + this.dotPop[k] * 0.45);
          this.dot(g, x, y, s, F.WAX[lay]);
          const mx = this.cd.mix[k];
          if (mx >= 0) {
            // マーブル：半分がまざった色
            g.save();
            g.beginPath();
            g.arc(x, y, s, -Math.PI * 0.75, Math.PI * 0.25);
            g.closePath();
            g.clip();
            this.dot(g, x, y, s, F.WAX[mx]);
            g.restore();
          }
        }
      }
      // とけて消えていく丸（ふわっと上へ）
      for (const d of this.dotGone) {
        const x = cx + (d.k - (n - 1) / 2) * L.dotGap;
        g.globalAlpha = 1 - d.life;
        this.dot(g, x, L.dotY - d.life * L.dotR * 2, L.dotR * (1 - d.life * 0.6), F.WAX[d.c]);
        g.globalAlpha = 1;
      }
    },
    dot(g, x, y, s, col) {
      const rg = g.createRadialGradient(x - s * 0.35, y - s * 0.35, 0, x, y, s);
      rg.addColorStop(0, F.rgb(F.shade(col, 1.35)));
      rg.addColorStop(0.6, F.rgb(col));
      rg.addColorStop(1, F.rgb(F.shade(col, 0.7)));
      g.fillStyle = rg;
      g.beginPath();
      g.arc(x, y, s, 0, TAU);
      g.fill();
    },
  });

})();
