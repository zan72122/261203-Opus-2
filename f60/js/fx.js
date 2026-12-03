'use strict';
// 粒子エフェクト（しぶき・波紋・泡・シャボン玉・湯気・抜け毛・きらめき）
(function () {
  const M = F60.U;
  const { clamp, lerp, smooth, css, TAU } = M;

  class FX {
    constructor() { this.clear(); }
    clear() {
      this.drops = []; this.ripples = []; this.foam = []; this.soaps = []; this.steam = []; this.wisps = []; this.glints = [];
    }
    addDrop(x, y, vx, vy, vz, s) {
      if (this.drops.length > 160) this.drops.shift();
      this.drops.push({ x, y, vx, vy, z: 2, vz, s, life: 0 });
    }
    addRipple(x, y, maxR, a) {
      if (this.ripples.length > 40) this.ripples.shift();
      this.ripples.push({ x, y, r: maxR * 0.1, maxR, life: 0, dur: 0.9 + Math.random() * 0.5, a: a || 0.35 });
    }
    addFoam(x, y, s, tuft) {
      if (this.foam.length > 70) {
        // いちばん薄い泡を消す
        let mi = 0, ma = 9;
        for (let i = 0; i < this.foam.length; i++) if (this.foam[i].a < ma) { ma = this.foam[i].a; mi = i; }
        this.foam.splice(mi, 1);
      }
      const f = { x, y, s, rot: Math.random() * TAU, v: (Math.random() * 3) | 0, a: 0, ta: 0.6 + Math.random() * 0.35, life: 0, max: 7 + Math.random() * 6, tuft: null, ox: 0, oy: 0, vx: 0, vy: 0 };
      if (tuft) { f.tuft = tuft; const r = tuft.visR(); f.ox = (x - tuft.x) / r; f.oy = (y - tuft.y) / r; }
      this.foam.push(f);
    }
    addSoap(x, y, r) {
      if (this.soaps.length > 14) return;
      this.soaps.push({ x, y, r: 0, tr: r, vx: (Math.random() - 0.5) * 18, vy: (Math.random() - 0.5) * 18 - 6, life: 0, max: 3 + Math.random() * 5, wob: Math.random() * TAU });
    }
    // 湯気：水差しについて動き、上がりながら薄れる
    addSteam(x, y, s, src) {
      if (this.steam.length > 30) return;
      const ox = src ? x - src.body()[0] : 0, oy = src ? y - src.body()[1] : 0;
      this.steam.push({ x, y, ox, oy, src, vx: (Math.random() - 0.3) * 8, vy: -10 - Math.random() * 10, s, life: 0, max: 1.3 + Math.random() * 1.0 });
    }
    addWisp(x, y, color, U, vx, vy) {
      if (this.wisps.length > 36) this.wisps.shift();
      const pts = [];
      const n = 6, L = U * (2 + Math.random() * 4), a0 = Math.random() * TAU;
      let px = 0, py = 0, a = a0;
      for (let i = 0; i < n; i++) { pts.push(px, py); a += (Math.random() - 0.5) * 1.4; px += Math.cos(a) * L / n; py += Math.sin(a) * L / n; }
      this.wisps.push({ x, y, vx: vx * 0.3 + (Math.random() - 0.5) * 30, vy: vy * 0.3 + (Math.random() - 0.5) * 30 - 10, rot: 0, vr: (Math.random() - 0.5) * 2, pts, col: css(color, 0.7), life: 0, max: 2 + Math.random() * 1.5, w: 0.7 + Math.random() * 0.6 });
    }
    addGlint(x, y, s, delay) {
      if (this.glints.length > 40) return;
      this.glints.push({ x, y, s, life: -(delay || 0), max: 0.55 });
    }
    // 指でシャボン玉をつつく
    popAt(x, y, rad, sound) {
      let n = 0;
      for (const b of this.soaps) {
        if (b.life > 0.2 && Math.hypot(b.x - x, b.y - y) < b.r + rad) { b.life = b.max; n++; }
      }
      return n;
    }
    burstFoam(tuft, U) {
      for (const f of this.foam) {
        if (f.tuft !== tuft) continue;
        const r = tuft.visR();
        f.x = tuft.x + f.ox * r; f.y = tuft.y + f.oy * r;
        f.tuft = null;
        const dx = f.x - tuft.x, dy = f.y - tuft.y, d = Math.hypot(dx, dy) || 1;
        f.vx = dx / d * U * 9; f.vy = dy / d * U * 9;
        f.max = Math.min(f.max, f.life + 1.2);
      }
    }
    update(dt, onPop) {
      const g = 900;
      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i];
        d.life += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.vz -= g * dt; d.z += d.vz * dt;
        if (d.z <= 0) { this.drops.splice(i, 1); }
      }
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const r = this.ripples[i]; r.life += dt;
        if (r.life > r.dur) this.ripples.splice(i, 1);
      }
      for (let i = this.foam.length - 1; i >= 0; i--) {
        const f = this.foam[i]; f.life += dt;
        f.a = f.life < 0.3 ? f.ta * f.life / 0.3 : f.ta * (1 - smooth(f.max - 1.5, f.max, f.life));
        if (!f.tuft) { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= Math.exp(-dt * 4); f.vy *= Math.exp(-dt * 4); }
        if (f.life > f.max) this.foam.splice(i, 1);
      }
      for (let i = this.soaps.length - 1; i >= 0; i--) {
        const b = this.soaps[i]; b.life += dt; b.wob += dt * 3;
        b.r = lerp(b.r, b.tr * (1 + b.life * 0.06), Math.min(1, dt * 6));
        b.x += (b.vx + Math.sin(b.wob) * 6) * dt; b.y += b.vy * dt;
        if (b.life >= b.max) {
          this.soaps.splice(i, 1);
          for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; this.addDrop(b.x + Math.cos(a) * b.r, b.y + Math.sin(a) * b.r, Math.cos(a) * 60, Math.sin(a) * 60, 60, b.r * 0.12 + 1); }
          if (onPop) onPop(b);
        }
      }
      for (let i = this.steam.length - 1; i >= 0; i--) {
        const s = this.steam[i]; s.life += dt; s.ox += s.vx * dt; s.oy += s.vy * dt; s.vx *= 0.99;
        if (s.src) { const b = s.src.body(); s.x = b[0] + s.ox; s.y = b[1] + s.oy; } else { s.x += s.vx * dt; s.y += s.vy * dt; }
        if (s.life > s.max) this.steam.splice(i, 1);
      }
      for (let i = this.wisps.length - 1; i >= 0; i--) {
        const w = this.wisps[i]; w.life += dt; w.x += w.vx * dt; w.y += w.vy * dt; w.vx *= Math.exp(-dt * 1.2); w.vy *= Math.exp(-dt * 1.2); w.rot += w.vr * dt;
        if (w.life > w.max) this.wisps.splice(i, 1);
      }
      for (let i = this.glints.length - 1; i >= 0; i--) {
        const gl = this.glints[i]; gl.life += dt;
        if (gl.life > gl.max) this.glints.splice(i, 1);
      }
    }
    drawUnder(ctx) {
      // 波紋（濡れたマットの上）
      ctx.lineWidth = 1.2;
      for (const r of this.ripples) {
        const t = r.life / r.dur;
        const rr = lerp(r.maxR * 0.1, r.maxR, M.easeOutCubic(t));
        ctx.strokeStyle = 'rgba(255,255,255,' + (r.a * (1 - t)).toFixed(3) + ')';
        ctx.beginPath(); ctx.ellipse(r.x, r.y, rr, rr * 0.92, 0, 0, TAU); ctx.stroke();
      }
    }
    drawFoam(ctx) {
      const S = F60.S.shared;
      for (const f of this.foam) {
        if (f.a < 0.01) continue;
        let x = f.x, y = f.y;
        if (f.tuft) { const r = f.tuft.visR(); x = f.tuft.x + f.ox * r; y = f.tuft.y + f.oy * r - f.tuft.hop * r * 0.9; }
        const img = S.foam[f.v];
        ctx.globalAlpha = f.a * (f.tuft ? f.tuft.alpha : 1);
        ctx.save(); ctx.translate(x, y); ctx.rotate(f.rot);
        ctx.drawImage(img, -f.s, -f.s, f.s * 2, f.s * 2);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
    drawOver(ctx) {
      const S = F60.S.shared;
      // 抜け毛
      ctx.lineCap = 'round';
      for (const w of this.wisps) {
        const a = 1 - smooth(w.max * 0.5, w.max, w.life);
        ctx.globalAlpha = a;
        ctx.strokeStyle = w.col; ctx.lineWidth = w.w;
        ctx.save(); ctx.translate(w.x, w.y); ctx.rotate(w.rot);
        ctx.beginPath();
        for (let i = 0; i < w.pts.length; i += 2) { if (i) ctx.lineTo(w.pts[i], w.pts[i + 1]); else ctx.moveTo(w.pts[i], w.pts[i + 1]); }
        ctx.stroke(); ctx.restore();
      }
      // しぶき
      for (const d of this.drops) {
        const s = d.s * (1 + d.z * 0.004);
        ctx.globalAlpha = 0.9;
        ctx.drawImage(S.drop, d.x - s, d.y - s - d.z * 0.15, s * 2, s * 2);
      }
      // シャボン玉
      for (const b of this.soaps) {
        const wob = 1 + Math.sin(b.wob) * 0.04;
        ctx.globalAlpha = Math.min(1, b.life * 3);
        ctx.drawImage(S.soap, b.x - b.r * wob, b.y - b.r / wob, b.r * 2 * wob, b.r * 2 / wob);
      }
      // 湯気
      for (const s of this.steam) {
        const t = s.life / s.max;
        const sz = s.s * (0.6 + t * 1.6);
        ctx.globalAlpha = Math.sin(t * Math.PI) * 0.22 * (s.src ? s.src.vis : 1);
        ctx.drawImage(S.steam, s.x - sz, s.y - sz, sz * 2, sz * 2);
      }
      // きらめき
      for (const g of this.glints) {
        if (g.life < 0) continue;
        const t = g.life / g.max;
        const sz = g.s * Math.sin(t * Math.PI);
        ctx.globalAlpha = Math.sin(t * Math.PI);
        ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(t * 0.6);
        ctx.drawImage(S.glint, -sz, -sz, sz * 2, sz * 2);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
  }
  F60.FX = FX;
})();
