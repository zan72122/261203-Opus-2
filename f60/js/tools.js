'use strict';
// 道具と小物：水たまり（あふれ）・スポンジ・崩れた羊毛のかけら・氷・ニードル
(function () {
  const M = F60.U;
  const { clamp, lerp, smooth, css, canvas, TAU } = M;

  // ---------------------------------------------------------------- 水たまり
  class Puddles {
    constructor() { this.blobs = []; this.total = 0; this.dirty = true; this.cv = null; this.k = 1 / 3; this.over = 0; this.trickleT = 0; }
    resize(W, H) {
      this.W = W; this.H = H;
      const free = (c) => { if (c) { c.width = 1; c.height = 1; } };
      free(this.cv); free(this.cvW); free(this.cvD); free(this.cvC);
      this.cv = canvas(W * this.k, H * this.k); this.cvW = canvas(W * this.k, H * this.k); this.cvD = canvas(W * this.k, H * this.k);
      this.cvC = canvas(W * this.k, H * this.k); // 3枚を重ねた完成形（毎フレームはこれを1回描くだけ）
      this.dirty = true;
    }
    clear() { this.blobs = []; this.total = 0; this.dirty = true; this.over = 0; }
    add(x, y, v, U) {
      let best = null, bd = 1e9;
      for (const b of this.blobs) { const d = Math.hypot(b.x - x, b.y - y) - b.r; if (d < bd) { bd = d; best = b; } }
      if (best && bd < U * 1.2) { best.v += v; best.x = lerp(best.x, x, 0.02); best.y = lerp(best.y, y, 0.02); }
      else if (this.blobs.length < 26) this.blobs.push({ x, y, v, r: U * 1.5, ph: Math.random() * TAU, age: 0 });
      else if (best) best.v += v;
      this.dirty = true;
    }
    // 吸い取る：吸った量を返す
    take(x, y, rad, amt) {
      let got = 0;
      for (const b of this.blobs) {
        if (Math.hypot(b.x - x, b.y - y) < b.r + rad) { const t = Math.min(b.v, amt); b.v -= t; got += t; }
      }
      if (got) this.dirty = true;
      return got;
    }
    // その場所が水たまりにかかっているか（0..1）と一番近いかたまり
    coverAt(x, y, rad) {
      let c = 0, nb = null;
      for (const b of this.blobs) {
        const d = Math.hypot(b.x - x, b.y - y);
        const o = clamp((b.r + rad - d) / (rad * 1.2), 0, 1) * Math.min(1, b.v);
        if (o > c) { c = o; nb = b; }
      }
      return [c, nb];
    }
    update(dt, U, rect, fx, Snd) {
      let tot = 0;
      for (const b of this.blobs) tot += b.v;
      this.total = tot;
      // たくさんになると広がってあふれる
      const spread = 1 + clamp((tot - 5) * 0.1, 0, 0.7);
      this.over = clamp((tot - 5) / 4, 0, 1);
      for (let i = this.blobs.length - 1; i >= 0; i--) {
        const b = this.blobs[i];
        b.v = Math.max(0, b.v - dt * 0.012); // ゆっくり乾く
        const tr = U * (2 + Math.sqrt(b.v) * 5.2) * spread;
        const nr = lerp(b.r, tr, 1 - Math.exp(-dt * 2.5));
        // 描き直しは見た目が変わるくらい変わったときだけ（毎フレーム描き直さない）
        if (b.pr === undefined || Math.abs(nr - b.pr) > U * 0.12) this.dirty = true;
        b.r = nr; b.ph += dt; b.age += dt;
        if (b.v < 0.02 && b.r < U * 2.2 && b.age > 1) { this.blobs.splice(i, 1); this.dirty = true; }
      }
      // あふれ：マットのふちから水がこぼれる
      if (this.over > 0) {
        for (const b of this.blobs) {
          const ex = [rect.x - (b.x - b.r), (b.x + b.r) - (rect.x + rect.w), rect.y - (b.y - b.r), (b.y + b.r) - (rect.y + rect.h)];
          for (let s = 0; s < 4; s++) {
            if (ex[s] > 0 && Math.random() < dt * 6 * this.over) {
              const px = s === 0 ? rect.x : s === 1 ? rect.x + rect.w : b.x + (Math.random() - 0.5) * b.r;
              const py = s === 2 ? rect.y : s === 3 ? rect.y + rect.h : b.y + (Math.random() - 0.5) * b.r;
              const vx = s === 0 ? -60 : s === 1 ? 60 : (Math.random() - 0.5) * 30, vy = s === 2 ? -60 : s === 3 ? 60 : (Math.random() - 0.5) * 30;
              fx.addDrop(px, py, vx, vy, 40, U * (0.25 + Math.random() * 0.3));
              this.trickleT -= 1;
            }
          }
        }
        this.trickleT += dt * 5;
        if (this.trickleT > 1) { this.trickleT = 0; Snd.trickle(); }
      }
    }
    render(ctx, dpr) {
      if (!this.blobs.length) return;
      const k = this.k, cw = this.cv.width, ch = this.cv.height;
      // 描き直しは多くても 1 秒に 20 回まで
      const now = performance.now();
      if (this.dirty && (!this.bb || now - (this.lastPaint || 0) > 50)) {
        this.dirty = false; this.lastPaint = now;
        const paint = (cv, col) => {
          const x = cv.getContext('2d');
          x.setTransform(1, 0, 0, 1, 0, 0);
          x.clearRect(0, 0, cw, ch);
          x.globalCompositeOperation = 'source-over';
          for (const b of this.blobs) {
            b.pr = b.r;
            const X = b.x * k, Y = b.y * k, R = b.r * k * (1 + Math.sin(b.ph * 1.3) * 0.015);
            const g = x.createRadialGradient(X, Y, 0, X, Y, R);
            g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.78, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
            x.fillStyle = g; x.beginPath(); x.arc(X, Y, R, 0, TAU); x.fill();
          }
          x.globalCompositeOperation = 'source-in';
          x.fillStyle = col; x.fillRect(0, 0, cw, ch);
          x.globalCompositeOperation = 'source-over';
        };
        paint(this.cv, 'rgb(175,208,222)');
        paint(this.cvW, 'rgb(255,255,255)');
        paint(this.cvD, 'rgb(60,85,100)');
        const o = Math.max(2, Math.min(this.W, this.H) * 0.004) * k;
        const x = this.cvC.getContext('2d');
        x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, cw, ch);
        x.globalAlpha = 0.2; x.drawImage(this.cvD, o, o * 1.3);
        x.globalAlpha = 0.28; x.drawImage(this.cvW, -o, -o);
        x.globalAlpha = 0.3; x.drawImage(this.cv, 0, 0);
        x.globalAlpha = 1;
        // 描く範囲（水たまりのあるところだけ）
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const b of this.blobs) { x0 = Math.min(x0, b.x - b.r); y0 = Math.min(y0, b.y - b.r); x1 = Math.max(x1, b.x + b.r); y1 = Math.max(y1, b.y + b.r); }
        const pad = 6 / k;
        this.bb = [clamp(x0 - pad, 0, this.W), clamp(y0 - pad, 0, this.H), clamp(x1 + pad, 0, this.W), clamp(y1 + pad, 0, this.H)];
      }
      const bb = this.bb; if (!bb || bb[2] <= bb[0] || bb[3] <= bb[1]) return;
      ctx.drawImage(this.cvC, bb[0] * k, bb[1] * k, (bb[2] - bb[0]) * k, (bb[3] - bb[1]) * k, bb[0], bb[1], bb[2] - bb[0], bb[3] - bb[1]);
    }
  }

  // ---------------------------------------------------------------- スポンジ
  function spongeSprite(w, h, ss) {
    const c = canvas(w * ss + 4, h * ss + 4), x = c.getContext('2d');
    x.scale(ss, ss); x.translate(2 / ss, 2 / ss);
    const r = M.rng(77);
    const rr = Math.min(w, h) * 0.22;
    F60.Scene.roundRect(x, 0, 0, w, h, rr);
    const g = x.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#ffe58a'); g.addColorStop(0.6, '#f6c944'); g.addColorStop(1, '#d9a52b');
    x.fillStyle = g; x.fill();
    x.save(); x.clip();
    // 下側の緑のこすり面
    x.fillStyle = '#4fa36a'; x.fillRect(0, h * 0.78, w, h * 0.3);
    x.fillStyle = 'rgba(255,255,255,0.15)'; x.fillRect(0, h * 0.78, w, h * 0.04);
    // 穴
    for (let i = 0; i < 70; i++) {
      const px = r() * w, py = r() * h * 0.76, pr = 0.6 + r() * r() * w * 0.05;
      x.fillStyle = 'rgba(150,100,20,0.35)'; x.beginPath(); x.arc(px, py, pr, 0, TAU); x.fill();
      x.fillStyle = 'rgba(255,250,210,0.5)'; x.beginPath(); x.arc(px - pr * 0.3, py - pr * 0.3, pr * 0.4, 0, TAU); x.fill();
    }
    x.restore();
    x.strokeStyle = 'rgba(120,80,10,0.35)'; x.lineWidth = 1; F60.Scene.roundRect(x, 0, 0, w, h, rr); x.stroke();
    return c;
  }
  class Sponge {
    constructor(U, ss) {
      this.U = U; this.w = U * 10; this.h = U * 6.6;
      this.img = spongeSprite(this.w, this.h, ss); this.ss = ss;
      this.x = -U * 20; this.y = 0; this.hx = 0; this.hy = 0; this.vis = 0; this.want = false;
      this.held = null; this.load = 0; this.sq = 0; this.squeezeT = 0; this.away = 0; this.dripT = 0;
    }
    dispose() { if (this.img) { this.img.width = 1; this.img.height = 1; } }
    setHome(x, y) { this.hx = x; this.hy = y; if (this.vis <= 0) { this.x = x - this.U * 25; this.y = y + this.U * 10; } }
    hit(x, y) { return this.vis > 0.5 && Math.abs(x - this.x) < this.w * 0.75 && Math.abs(y - this.y) < this.h * 0.8; }
    update(dt, fx, Snd) {
      const U = this.U;
      this.vis = clamp(this.vis + (this.want || this.held ? 1 : -1) * dt * 2, 0, 1);
      if (!this.held) {
        const k = 1 - Math.exp(-dt * 6);
        this.x += (this.hx - this.x) * k; this.y += (this.hy - this.y) * k;
        // 家に帰ったらしぼる
        if (this.load > 0.08 && Math.hypot(this.hx - this.x, this.hy - this.y) < U * 2 && this.squeezeT <= 0) { this.squeezeT = 0.7; Snd.squish(); }
      }
      if (this.squeezeT > 0) {
        this.squeezeT -= dt;
        this.sq = Math.sin((1 - this.squeezeT / 0.7) * Math.PI) * 0.35;
        this.load = Math.max(0, this.load - dt * 2);
        if (Math.random() < dt * 30) fx.addDrop(this.x + (Math.random() - 0.5) * this.w * 0.6, this.y + this.h * 0.3, (Math.random() - 0.5) * 40, 30 + Math.random() * 40, 60, U * (0.2 + Math.random() * 0.25));
        if (Math.random() < dt * 8) Snd.drip();
      } else this.sq *= Math.exp(-dt * 8);
      // いっぱいだとぽたぽた
      if (this.load > 0.85) {
        this.dripT += dt;
        if (this.dripT > 0.25) { this.dripT = 0; fx.addDrop(this.x + (Math.random() - 0.5) * this.w * 0.5, this.y + this.h * 0.35, 0, 20, 30, U * 0.3); }
      }
    }
    drawDish(ctx) {
      if (this.vis <= 0.01) return;
      const U = this.U, x = this.hx, y = this.hy + this.h * 0.15;
      ctx.save();
      ctx.globalAlpha = this.vis;
      ctx.fillStyle = 'rgba(30,20,10,0.22)';
      ctx.beginPath(); ctx.ellipse(x + U * 0.8, y + U * 1.2, this.w * 0.78, this.h * 0.7, 0, 0, TAU); ctx.fill();
      const g = ctx.createRadialGradient(x - U * 2, y - U * 2, U, x, y, this.w * 0.8);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.7, '#e8eef2'); g.addColorStop(1, '#b8c4cc');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, this.w * 0.75, this.h * 0.68, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#6f9cc4'; ctx.lineWidth = U * 0.35;
      ctx.beginPath(); ctx.ellipse(x, y, this.w * 0.72, this.h * 0.65, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    draw(ctx) {
      if (this.vis <= 0.01) return;
      const U = this.U;
      const lift = this.held ? 1 : 0;
      ctx.save();
      ctx.globalAlpha = this.vis * 0.3;
      ctx.fillStyle = 'rgb(30,20,10)';
      F60.Scene.roundRect(ctx, this.x - this.w / 2 + U * (0.6 + lift), this.y - this.h / 2 + U * (0.9 + lift * 1.5), this.w, this.h, this.h * 0.25); ctx.fill();
      ctx.globalAlpha = this.vis;
      ctx.translate(this.x, this.y - lift * U * 0.8);
      ctx.scale(1 + this.sq * 0.5, 1 - this.sq);
      const iw = this.img.width / this.ss, ih = this.img.height / this.ss;
      ctx.drawImage(this.img, -iw / 2, -ih / 2, iw, ih);
      // 水を吸うと色が濃くなる
      if (this.load > 0.02) {
        ctx.globalAlpha = this.vis * this.load * 0.45;
        ctx.fillStyle = 'rgb(140,100,30)';
        F60.Scene.roundRect(ctx, -this.w / 2, -this.h / 2, this.w, this.h, this.h * 0.22); ctx.fill();
        ctx.globalAlpha = this.vis * this.load * 0.5;
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.arc(-this.w * 0.3 + k * this.w * 0.15, -this.h * 0.25 + (k % 2) * this.h * 0.2, U * 0.35, 0, TAU); ctx.fill(); }
      }
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------- 崩れたかけら
  class Pieces {
    constructor() { this.list = []; }
    clear() { this.list = []; }
    add(p) { this.list.push(Object.assign({ vx: 0, vy: 0, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 2, hop: 0, hv: 0, held: null, sq: 0, born: 0 }, p)); }
    countOf(t) { let n = 0; for (const p of this.list) if (p.tuft === t) n++; return n; }
    hit(x, y) {
      let best = null, bd = 1e9;
      for (const p of this.list) { const d = Math.hypot(p.x - x, p.y - y); if (d < p.r * 1.3 && d < bd) { bd = d; best = p; } }
      return best;
    }
    sibling(p) {
      let best = null, bd = 1e9;
      for (const q of this.list) { if (q === p || q.tuft !== p.tuft) continue; const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = q; } }
      return best;
    }
    // ぴょんと仲間のほうへ
    hopTo(p, U) {
      const q = this.sibling(p);
      p.hv = 1.8; p.sq = -0.2;
      if (!q) return;
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1;
      const s = Math.min(d * 2.6, U * 90);
      p.vx = dx / d * s; p.vy = dy / d * s;
    }
    update(dt, U, rect, gather, onJoin) {
      const L = this.list;
      for (const p of L) {
        p.born += dt;
        if (!p.held) {
          p.x += p.vx * dt; p.y += p.vy * dt;
          const fr = Math.exp(-dt * (p.hop > 0 ? 1 : 3.2));
          p.vx *= fr; p.vy *= fr;
          // 放っておくと、ゆっくり集まる
          if (gather) {
            const q = this.sibling(p);
            if (q) { const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1; p.vx += dx / d * U * 30 * dt; p.vy += dy / d * U * 30 * dt; }
          }
        }
        p.rot += p.vr * dt; p.vr *= Math.exp(-dt * 2);
        if (p.hv !== 0 || p.hop > 0) { p.hv -= dt * 9; p.hop += p.hv * dt; if (p.hop <= 0) { p.hop = 0; p.hv = 0; p.sq = 0.25; } }
        p.sq *= Math.exp(-dt * 7);
        p.x = clamp(p.x, rect.x + p.r * 0.5, rect.x + rect.w - p.r * 0.5);
        p.y = clamp(p.y, rect.y + p.r * 0.5, rect.y + rect.h - p.r * 0.5);
      }
      // くっつく
      for (let i = 0; i < L.length; i++) {
        for (let j = i + 1; j < L.length; j++) {
          const a = L[i], b = L[j];
          if (a.tuft !== b.tuft || a.born < 0.6 || b.born < 0.6) continue;
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < (a.r + b.r) * 0.62) {
            const wa = a.r * a.r, wb = b.r * b.r;
            a.x = (a.x * wa + b.x * wb) / (wa + wb); a.y = (a.y * wa + b.y * wb) / (wa + wb);
            a.r = Math.sqrt(wa + wb) * 0.92; a.vx *= 0.3; a.vy *= 0.3; a.sq = 0.3;
            if (b.held) { b.held.piece = a; a.held = b.held; }
            L.splice(j, 1);
            onJoin(a, this.countOf(a.tuft));
            return; // 1フレームに1つ
          }
        }
      }
    }
    draw(ctx) {
      const sh = F60.S.shared.shadow;
      for (const p of this.list) {
        const img = p.tuft.cloudWet || p.tuft.cloudDry;
        if (!img) continue;
        const r = p.r, h = p.hop;
        ctx.globalAlpha = 0.35 - Math.min(0.2, h * 0.15);
        ctx.drawImage(sh, p.x + r * 0.1 - r * 1.05, p.y + r * 0.2 - r * 0.9, r * 2.1, r * 1.8);
        ctx.globalAlpha = Math.min(1, p.born * 3);
        ctx.save(); ctx.translate(p.x, p.y - h * r * 0.8); ctx.rotate(p.rot); ctx.scale(1 + p.sq, 1 - p.sq);
        const s = r * 1.5;
        ctx.drawImage(img, -s, -s, s * 2, s * 2);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
  }

  // ---------------------------------------------------------------- 氷（冷たい水差しをふると落ちる）
  class Ice {
    constructor() { this.list = []; }
    clear() { this.list = []; }
    add(x, y, vx, vy, U) { if (this.list.length < 10) this.list.push({ x, y, vx, vy, s: U * (2 + Math.random() * 0.7), rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 6, life: 0, hitT: 0 }); }
    hit(x, y) { for (const c of this.list) if (Math.hypot(c.x - x, c.y - y) < c.s * 1.4) return c; return null; }
    update(dt, U, rect, tufts, Snd, onMelt) {
      for (let i = this.list.length - 1; i >= 0; i--) {
        const c = this.list[i];
        c.life += dt; c.hitT -= dt;
        c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt;
        const fr = Math.exp(-dt * 0.7); c.vx *= fr; c.vy *= fr; c.vr *= Math.exp(-dt * 1.2);
        const sp = Math.hypot(c.vx, c.vy);
        // マットのふちで跳ね返る
        if (c.x < rect.x + c.s) { c.x = rect.x + c.s; c.vx = Math.abs(c.vx) * 0.7; if (sp > U * 8) Snd.clink(0.6); }
        if (c.x > rect.x + rect.w - c.s) { c.x = rect.x + rect.w - c.s; c.vx = -Math.abs(c.vx) * 0.7; if (sp > U * 8) Snd.clink(0.6); }
        if (c.y < rect.y + c.s) { c.y = rect.y + c.s; c.vy = Math.abs(c.vy) * 0.7; if (sp > U * 8) Snd.clink(0.6); }
        if (c.y > rect.y + rect.h - c.s) { c.y = rect.y + rect.h - c.s; c.vy = -Math.abs(c.vy) * 0.7; if (sp > U * 8) Snd.clink(0.6); }
        // 羊毛に当たる：跳ね返って、くっついていると冷やす
        for (const t of tufts) {
          if (t.broken || t.alpha < 0.5) continue;
          const dx = c.x - t.x, dy = c.y - t.y, d = Math.hypot(dx, dy) || 1, mn = t.visR() + c.s * 0.8;
          if (d < mn) {
            const nx = dx / d, ny = dy / d;
            c.x = t.x + nx * mn; c.y = t.y + ny * mn;
            const vn = c.vx * nx + c.vy * ny;
            if (vn < 0) { c.vx -= 1.7 * vn * nx; c.vy -= 1.7 * vn * ny; if (-vn > U * 6 && c.hitT <= 0) { Snd.clink(0.8); c.hitT = 0.15; t.squash = 0.3; } }
            if (!t.done && !t.shock) t.cold += dt * 0.22;
          }
        }
        // とける
        c.s -= dt * U * 0.035;
        if (c.s < U * 0.7) { onMelt(c); this.list.splice(i, 1); }
      }
    }
    draw(ctx, U) {
      for (const c of this.list) {
        const s = c.s;
        ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot);
        ctx.fillStyle = 'rgba(40,60,80,0.18)'; F60.Scene.roundRect(ctx, -s + U * 0.3, -s + U * 0.45, s * 2, s * 2, s * 0.35); ctx.fill();
        const g = ctx.createLinearGradient(-s, -s, s, s);
        g.addColorStop(0, 'rgba(250,254,255,0.85)'); g.addColorStop(0.5, 'rgba(205,232,250,0.55)'); g.addColorStop(1, 'rgba(160,205,240,0.7)');
        ctx.fillStyle = g; F60.Scene.roundRect(ctx, -s, -s, s * 2, s * 2, s * 0.35); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = Math.max(1, s * 0.08); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.9)'; F60.Scene.roundRect(ctx, -s * 0.7, -s * 0.7, s * 0.7, s * 0.28, s * 0.14); ctx.fill();
        ctx.restore();
      }
    }
  }

  // ---------------------------------------------------------------- ニードル（ちくっ）
  class Needles {
    constructor() { this.list = []; }
    clear() { this.list = []; }
    add(x, y, combo) { if (this.list.length > 6) this.list.shift(); this.list.push({ x, y, t: 0, combo, a: -0.9 + (Math.random() - 0.5) * 0.3 }); }
    update(dt) { for (let i = this.list.length - 1; i >= 0; i--) { const n = this.list[i]; n.t += dt; if (n.t > 0.42) this.list.splice(i, 1); } }
    draw(ctx, U) {
      for (const n of this.list) {
        const t = n.t;
        const press = t < 0.08 ? t / 0.08 : 1 - smooth(0.08, 0.3, t);
        const a = 1 - smooth(0.25, 0.42, t);
        const L = U * 8, ux = Math.cos(n.a), uy = Math.sin(n.a);
        const back = U * 1.6 * (1 - press);
        const tx = n.x + ux * back, ty = n.y + uy * back;
        ctx.save();
        ctx.globalAlpha = a;
        // 影
        ctx.strokeStyle = 'rgba(30,20,10,0.25)'; ctx.lineWidth = U * 0.25; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(n.x + U * 0.3, n.y + U * 0.4); ctx.lineTo(tx + ux * L + U * 1.2, ty + uy * L + U * 1.6); ctx.stroke();
        // 針
        ctx.strokeStyle = '#cfd6dc'; ctx.lineWidth = U * 0.22;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + ux * L * 0.62, ty + uy * L * 0.62); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = U * 0.08;
        ctx.beginPath(); ctx.moveTo(tx + ux * U * 0.5, ty + uy * U * 0.5); ctx.lineTo(tx + ux * L * 0.6, ty + uy * L * 0.6); ctx.stroke();
        // 持ち手（まるい木の玉）
        const hx = tx + ux * L * 0.8, hy = ty + uy * L * 0.8;
        ctx.strokeStyle = '#e98a6a'; ctx.lineWidth = U * 1.3;
        ctx.beginPath(); ctx.moveTo(tx + ux * L * 0.6, ty + uy * L * 0.6); ctx.lineTo(hx, hy); ctx.stroke();
        const g = ctx.createRadialGradient(hx + ux * U - U * 0.4, hy + uy * U - U * 0.4, U * 0.2, hx + ux * U, hy + uy * U, U * 1.4);
        g.addColorStop(0, '#f3d3a6'); g.addColorStop(1, '#b9844e');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(hx + ux * U, hy + uy * U, U * 1.35, 0, TAU); ctx.fill();
        // ちくっの星（連打で大きく）
        if (press > 0.6 && n.combo >= 2) {
          ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = U * 0.2;
          const rr = U * (0.8 + Math.min(n.combo, 6) * 0.25) * press;
          for (let k = 0; k < 6; k++) { const aa = k / 6 * TAU; ctx.beginPath(); ctx.moveTo(n.x + Math.cos(aa) * rr * 0.4, n.y + Math.sin(aa) * rr * 0.4); ctx.lineTo(n.x + Math.cos(aa) * rr, n.y + Math.sin(aa) * rr); ctx.stroke(); }
        }
        ctx.restore();
      }
    }
  }

  F60.Tools = { Puddles, Sponge, Pieces, Ice, Needles };
})();
