'use strict';
// シーン部品：配色・配置・水差し・仕切り箱（余韻）
(function () {
  const M = F60.U;
  const { clamp, lerp, smooth, rng, mix, mul, lighten, css, hex, hue, canvas, TAU } = M;

  // 染めたメリノウールの色
  const PAL = {
    red: '#d8333d', coral: '#f17460', pink: '#ef8bb7', magenta: '#c93d86',
    orange: '#f4922a', yellow: '#f6cb37', lime: '#a8c83d', green: '#3e9c5a',
    teal: '#22a197', sky: '#4aa5df', blue: '#2f5eb6', navy: '#2c3e7e',
    purple: '#7b4cae', lilac: '#b38fd5', cream: '#f0e8d4', brown: '#8a5a3a',
  };
  const P = {}; for (const k in PAL) P[k] = hex(PAL[k]);
  const GROUPS = [['red', 'coral'], ['pink', 'magenta'], ['orange', 'yellow'], ['yellow', 'lime'], ['green', 'teal'], ['sky', 'teal'], ['blue', 'navy'], ['purple', 'lilac']];
  const ACC = {
    red: ['yellow', 'cream', 'orange', 'pink'], coral: ['cream', 'teal', 'yellow'], pink: ['cream', 'magenta', 'lilac'], magenta: ['pink', 'orange', 'purple'],
    orange: ['red', 'yellow', 'cream'], yellow: ['orange', 'lime', 'sky'], lime: ['green', 'yellow', 'cream'], green: ['lime', 'yellow', 'teal'],
    teal: ['sky', 'lime', 'cream'], sky: ['cream', 'blue', 'yellow'], blue: ['sky', 'cream', 'purple'], navy: ['sky', 'cream', 'yellow'],
    purple: ['lilac', 'pink', 'sky'], lilac: ['cream', 'purple', 'pink'], cream: ['brown', 'sky', 'pink'], brown: ['cream', 'orange'],
  };
  const PATTERNS = ['marble', 'swirl', 'half', 'stripe', 'dots'];

  function sessionColors(r, n) {
    const groups = GROUPS.slice();
    for (let i = groups.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = groups[i]; groups[i] = groups[j]; groups[j] = t; }
    const used = {};
    const out = [];
    for (let i = 0; i < n; i++) {
      const g = groups[i % groups.length];
      let name = r.pick(g);
      if (used[name]) name = g[0] === name ? g[1] : g[0];
      used[name] = 1;
      const withAcc = r() < 0.55;
      const acc = withAcc ? r.pick(ACC[name]) : null;
      out.push({ name, colors: acc ? [P[name], P[acc]] : [P[name]], pattern: acc ? r.pick(PATTERNS) : 'solid' });
    }
    // 色相順に並べる
    out.sort((a, b) => hue(a.colors[0]) - hue(b.colors[0]));
    return out;
  }

  // マット上に羊毛を配置（ゆるい重なりを許す）
  function layoutTufts(rect, n, R, r, avoid) {
    let best = null, bestScore = -1;
    const pad = R * 0.85;
    avoid = avoid || [];
    const avoidPen = (c) => { let m = 1e9; for (const a of avoid) m = Math.min(m, Math.hypot(c[0] - a[0], c[1] - a[1]) - a[2]); return m; };
    for (let tries = 0; tries < 60; tries++) {
      const pts = [];
      for (let i = 0; i < n; i++) {
        let p = null, bd = -1;
        for (let k = 0; k < 40; k++) {
          const c = [rect.x + pad + r() * (rect.w - pad * 2), rect.y + pad + r() * (rect.h - pad * 2)];
          let md = 1e9; for (const q of pts) md = Math.min(md, Math.hypot(q[0] - c[0], q[1] - c[1]));
          md = Math.min(md, avoidPen(c) * 2.2);
          // 右上（水差しの入口）を少しあける
          if (md > bd) { bd = md; p = c; }
        }
        pts.push(p);
      }
      let score = 1e9;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) score = Math.min(score, Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]));
      for (let i = 0; i < n; i++) score = Math.min(score, avoidPen(pts[i]) * 2.2);
      if (score > bestScore) { bestScore = score; best = pts; }
    }
    return best;
  }

  // ---------------------------------------------------------------- 水差し（ほうろう）
  const JUGC = {
    hot: { body: ['#fffefa', '#f2ede3', '#d6cfc1', '#a89f8f'], handle: '#e4ded2', rim: '#26375f', rim2: '#2a3b66', inner: ['#d9d4ca', '#f5f1ea'], water: ['rgba(236,242,242,0.97)', 'rgba(208,222,224,0.96)', 'rgba(178,196,200,0.95)'], stream: ['rgba(170,195,205,0.55)', 'rgba(240,248,250,0.8)', 'rgba(215,232,238,0.62)', 'rgba(150,180,195,0.5)'] },
    cold: { body: ['#e3f0fb', '#8db5e3', '#5585c5', '#2f5591'], handle: '#a9c7ea', rim: '#f2f6fb', rim2: '#dfe9f5', inner: ['#c9dcef', '#eef5fc'], water: ['rgba(214,236,252,0.96)', 'rgba(170,210,240,0.95)', 'rgba(120,175,225,0.95)'], stream: ['rgba(120,170,220,0.6)', 'rgba(225,242,255,0.85)', 'rgba(170,210,245,0.66)', 'rgba(100,150,210,0.55)'] },
  };
  class Jug {
    constructor(U, kind) {
      this.kind = kind || 'hot'; this.C = JUGC[this.kind];
      this.mode = 'free'; this.parkX = 0; this.parkY = 0; this.parkDir = -0.75; this.wig = 0; this.wigT = 0;
      this.U = U; this.rb = U * 8.6;
      this.px = 0; this.py = 0; // 注ぎ先
      this.tx = 0; this.ty = 0; // 目標
      this.dirA = -0.75; // 注ぎ先→本体 の向き
      this.vis = 0; this.tilt = 0; this.pouring = false; this.level = 1;
      this.t = 0; this.offX = 0; this.offY = 0;
      this.streamLen = U * 5.5;
    }
    place(W, H, x, y) {
      // 本体が画面に収まる向きを選ぶ
      const cands = [-0.75, -2.4, 0.75, 2.4, -1.57, 0];
      const need = this.rb * 1.1 + this.streamLen;
      let best = this.dirA, bs = -1e9;
      for (const a of cands) {
        const bx = x + Math.cos(a) * (need + this.rb * 0.9), by = y + Math.sin(a) * (need + this.rb * 0.9);
        const out = Math.max(0, this.rb - bx) + Math.max(0, bx + this.rb - W) + Math.max(0, this.rb * 0.6 - by) + Math.max(0, by + this.rb - H);
        const sc = -out * 10 - Math.abs(angDiff(a, this.dirA)) * 8 - (a === -0.75 ? 0 : 6);
        if (sc > bs) { bs = sc; best = a; }
      }
      return best;
    }
    // すみに置く
    park(bx, by, dir) { this.mode = 'park'; this.parkX = bx; this.parkY = by; this.parkDir = dir; this.pouring = false; }
    isParked() { return this.mode === 'park'; }
    // すみに置かれて止まっている（もどる途中ではない）
    settled() { return this.mode === 'park' && Math.hypot(this.tx - this.px, this.ty - this.py) < this.rb * 0.6; }
    update(dt, W, H) {
      this.t += dt;
      if (this.mode === 'park') {
        const L = this.streamLen * (0.6 + 0.4 * this.tilt) + this.rb * 1.16;
        this.tx = this.parkX - Math.cos(this.parkDir) * L; this.ty = this.parkY - Math.sin(this.parkDir) * L;
      }
      const k = 1 - Math.exp(-dt * (this.mode === 'park' ? 6 : 9));
      this.px += (this.tx - this.px) * k; this.py += (this.ty - this.py) * k;
      const want = this.mode === 'park' ? this.parkDir : this.place(W, H, this.px, this.py);
      this.dirA += angDiff(want, this.dirA) * (1 - Math.exp(-dt * 4));
      if (this.wig > 0) { this.wig = Math.max(0, this.wig - dt * 0.8); this.wigT += dt; }
      this.tilt += ((this.pouring ? 1 : 0) - this.tilt) * (1 - Math.exp(-dt * 7));
      if (this.pouring) this.level = Math.max(0.35, this.level - dt * 0.012);
      this.speed = Math.hypot(this.px - (this.lpx || this.px), this.py - (this.lpy || this.py)) / Math.max(dt, 1e-3);
      this.lpx = this.px; this.lpy = this.py;
    }
    // 注ぎ口の先端
    spout() {
      const c = Math.cos(this.dirA), s = Math.sin(this.dirA);
      const L = this.streamLen * (0.6 + 0.4 * this.tilt);
      return [this.px + c * L + this.offX, this.py + s * L + this.offY];
    }
    body() {
      const sp = this.spout();
      const c = Math.cos(this.dirA), s = Math.sin(this.dirA);
      return [sp[0] + c * this.rb * 1.16, sp[1] + s * this.rb * 1.16];
    }
    drawShadow(ctx) {
      if (this.vis <= 0) return;
      const b = this.body(), sh = F60.S.shared.shadow, r = this.rb * 1.5;
      ctx.globalAlpha = 0.33 * this.vis;
      ctx.drawImage(sh, b[0] + this.U * 6 - r, b[1] + this.U * 8 - r, r * 2, r * 2);
      ctx.globalAlpha = 1;
    }
    drawStream(ctx, U) {
      if (this.tilt < 0.05 || this.vis < 0.5) return;
      const sp = this.spout();
      const ex = this.px, ey = this.py;
      const dx = ex - sp[0], dy = ey - sp[1], len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const a = this.tilt;
      const N = 10;
      const left = [], right = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const wob = Math.sin(this.t * 23 + t * 9) * U * 0.18 * t + Math.sin(this.t * 37 + t * 15) * U * 0.08;
        const w = lerp(U * 1.05, U * 0.7, t) * a * (1 + 0.12 * Math.sin(this.t * 31 + t * 20));
        const cx = sp[0] + dx * t + nx * wob, cy = sp[1] + dy * t + ny * wob;
        left.push([cx + nx * w, cy + ny * w]); right.push([cx - nx * w, cy - ny * w]);
      }
      ctx.beginPath();
      left.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
      ctx.closePath();
      const g = ctx.createLinearGradient(sp[0] + nx * U, sp[1] + ny * U, sp[0] - nx * U, sp[1] - ny * U);
      const sc = this.C.stream;
      g.addColorStop(0, sc[0]); g.addColorStop(0.35, sc[1]); g.addColorStop(0.55, sc[2]); g.addColorStop(1, sc[3]);
      ctx.fillStyle = g; ctx.fill();
      // 芯のハイライト
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = U * 0.22 * a; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i <= N; i++) {
        const p = left[i], q = right[i];
        const x = lerp(p[0], q[0], 0.3), y = lerp(p[1], q[1], 0.3);
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke();
      // 流れの中の泡
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      for (let k = 0; k < 6; k++) {
        const t = ((this.t * 2.2 + k / 6) % 1);
        const x = sp[0] + dx * t + nx * Math.sin(k * 7.1) * U * 0.35, y = sp[1] + dy * t + ny * Math.sin(k * 7.1) * U * 0.35;
        ctx.beginPath(); ctx.arc(x, y, U * (0.12 + (k % 3) * 0.06), 0, TAU); ctx.fill();
      }
      // 着水点の白い泡立ち
      const gr = ctx.createRadialGradient(ex, ey, 0, ex, ey, U * 2.6 * a);
      gr.addColorStop(0, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.5, 'rgba(250,252,255,0.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(ex, ey, U * 2.6 * a, 0, TAU); ctx.fill();
    }
    draw(ctx, U) {
      if (this.vis <= 0) return;
      const b = this.body();
      const rb = this.rb * (1 + 0.04 * (1 - this.vis));
      const ang = this.dirA + Math.PI + (this.wig > 0 ? Math.sin(this.wigT * 18) * 0.12 * Math.min(1, this.wig * 2) : 0); // 注ぎ口方向（ローカル +x）
      const C = this.C;
      const tilt = this.tilt;
      const la = -2.3 - ang; // 画面の光の向き（ローカル）
      const lx = Math.cos(la), ly = Math.sin(la);
      // 口の形：円＋つまんだ注ぎ口
      const lipPath = (r0, lip, ox, sx) => {
        ctx.beginPath();
        for (let i = 0; i <= 72; i++) {
          const t = i / 72 * TAU;
          const c = Math.cos(t);
          const rr = r0 * (1 + lip * Math.pow(Math.max(0, c), 10));
          const X = ox + Math.cos(t) * rr * sx, Y = Math.sin(t) * rr;
          if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
        }
        ctx.closePath();
      };
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.vis * 1.5);
      ctx.translate(b[0], b[1]);
      ctx.rotate(ang);
      // 取っ手
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(60,50,40,0.25)'; ctx.lineWidth = rb * 0.24;
      ctx.beginPath(); ctx.arc(-rb * 1.0, rb * 0.04, rb * 0.42, Math.PI * 0.55, Math.PI * 1.45); ctx.stroke();
      ctx.strokeStyle = C.handle; ctx.lineWidth = rb * 0.19;
      ctx.beginPath(); ctx.arc(-rb * 1.02, 0, rb * 0.42, Math.PI * 0.55, Math.PI * 1.45); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = rb * 0.05;
      ctx.beginPath(); ctx.arc(-rb * 1.02, 0, rb * 0.44, Math.PI * 0.85, Math.PI * 1.2); ctx.stroke();
      ctx.strokeStyle = C.rim2; ctx.lineWidth = rb * 0.03;
      ctx.beginPath(); ctx.arc(-rb * 1.02, 0, rb * 0.515, Math.PI * 0.6, Math.PI * 1.4); ctx.stroke();
      // 本体（ほうろうの白）
      const sx = 1 - tilt * 0.06;
      let g = ctx.createRadialGradient(lx * rb * 0.45, ly * rb * 0.45, rb * 0.05, 0, 0, rb * 1.08);
      g.addColorStop(0, C.body[0]); g.addColorStop(0.55, C.body[1]); g.addColorStop(0.85, C.body[2]); g.addColorStop(1, C.body[3]);
      ctx.fillStyle = g; lipPath(rb, 0.18, 0, 1); ctx.fill();
      // 口の紺のふち
      const ir = rb * 0.8;
      const ox = tilt * rb * 0.06;
      ctx.fillStyle = C.rim; lipPath(ir + rb * 0.075, 0.36, ox, sx); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = rb * 0.02; ctx.stroke();
      // 中（内側の白い琺瑯と石けん水）
      ctx.save();
      lipPath(ir, 0.38, ox, sx); ctx.clip();
      g = ctx.createRadialGradient(ox - lx * ir * 0.4, -ly * ir * 0.4, ir * 0.2, ox, 0, ir * 1.1);
      g.addColorStop(0, C.inner[0]); g.addColorStop(1, C.inner[1]);
      ctx.fillStyle = g; ctx.fillRect(-rb * 1.5, -rb * 1.5, rb * 3, rb * 3);
      const wl = this.level;
      const wx = ox + tilt * ir * 0.3;
      g = ctx.createRadialGradient(wx - lx * ir * 0.3, -ly * ir * 0.3, 0, wx, 0, ir * (0.7 + wl * 0.4));
      g.addColorStop(0, C.water[0]); g.addColorStop(0.7, C.water[1]); g.addColorStop(1, C.water[2]);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(wx, 0, ir * (0.62 + wl * 0.4) * (1 + tilt * 0.25), ir * (0.62 + wl * 0.38), 0, 0, TAU); ctx.fill();
      const rr = rng(7);
      for (let i = 0; i < 30; i++) {
        const a = rr() * TAU, d = Math.sqrt(rr()) * ir * 0.8;
        const bx = wx + Math.cos(a) * d + Math.sin(this.t * 0.8 + i) * U * 0.15 + tilt * ir * 0.15, by = Math.sin(a) * d;
        const br = U * (0.22 + rr() * 0.6);
        ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.arc(bx, by, br, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(150,165,175,0.32)'; ctx.lineWidth = 0.6; ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(bx - br * 0.35, by - br * 0.35, br * 0.25, 0, TAU); ctx.fill();
      }
      // 氷
      if (this.kind === 'cold') {
        const nIce = this.ice === undefined ? 4 : this.ice;
        for (let i = 0; i < nIce; i++) {
          const a = i * 1.9 + 0.4, d = ir * (0.25 + (i % 2) * 0.22);
          const cx2 = wx + Math.cos(a) * d + Math.sin(this.t * 1.1 + i) * U * 0.25, cy2 = Math.sin(a) * d + Math.cos(this.t * 0.9 + i * 2) * U * 0.2;
          const cs2 = ir * 0.3;
          ctx.save(); ctx.translate(cx2, cy2); ctx.rotate(a + this.t * 0.2);
          ctx.fillStyle = 'rgba(80,120,170,0.18)'; roundRect(ctx, -cs2 / 2 + cs2 * 0.08, -cs2 / 2 + cs2 * 0.1, cs2, cs2, cs2 * 0.25); ctx.fill();
          ctx.fillStyle = 'rgba(245,252,255,0.75)'; roundRect(ctx, -cs2 / 2, -cs2 / 2, cs2, cs2, cs2 * 0.25); ctx.fill();
          ctx.strokeStyle = 'rgba(150,190,230,0.6)'; ctx.lineWidth = 1; ctx.stroke();
          ctx.fillStyle = 'rgba(255,255,255,0.95)'; roundRect(ctx, -cs2 * 0.36, -cs2 * 0.36, cs2 * 0.34, cs2 * 0.16, cs2 * 0.08); ctx.fill();
          ctx.restore();
        }
      }
      // 注ぎ口へ流れる水
      if (tilt > 0.05) {
        ctx.fillStyle = 'rgba(220,235,238,' + (0.85 * tilt).toFixed(3) + ')';
        ctx.beginPath(); ctx.ellipse(ir * 1.05, 0, ir * 0.35, ir * 0.12 * tilt + 1, 0, 0, TAU); ctx.fill();
      }
      // ふち内側の影
      g = ctx.createRadialGradient(ox, 0, ir * 0.72, ox, 0, ir * 1.05);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(40,40,50,0.32)');
      ctx.fillStyle = g; ctx.fillRect(-rb * 1.5, -rb * 1.5, rb * 3, rb * 3);
      ctx.restore();
      ctx.restore();
      // 本体のつや（画面座標で固定）
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.vis * 1.5) * 0.75;
      const hx = b[0] - rb * 0.58, hy = b[1] - rb * 0.62;
      g = ctx.createRadialGradient(hx, hy, 0, hx, hy, rb * 0.32);
      g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(hx, hy, rb * 0.32, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }
  function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; }

  // ---------------------------------------------------------------- 仕切り箱（余韻）
  function trayLayout(W, H, U, n) {
    const land = W >= H;
    const cols = land ? 6 : 4, rows = land ? 4 : 6;
    const m = U * 5;
    const frame = U * 2.4;
    // 右下に「もういちど」ボタンの場所をあける（長い辺の方向にずらす）
    const rsv = U * 9;
    const cs = Math.min((W - m * 2 - frame * 2 - (land ? rsv : 0)) / cols, (H - m * 2 - frame * 2 - (land ? 0 : rsv)) / rows);
    const tw = cs * cols + frame * 2, th = cs * rows + frame * 2;
    const tx = (W - tw) / 2 - (land ? rsv / 2 : 0), ty = (H - th) / 2 - (land ? 0 : rsv / 2);
    const cells = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) cells.push({ x: tx + frame + cs * (i + 0.5), y: ty + frame + cs * (j + 0.5) });
    return { cols, rows, cs, frame, x: tx, y: ty, w: tw, h: th, cells };
  }

  function buildTray(W, H, U, dpr, lay, seed) { return F60.S.runSteps(buildTraySteps(W, H, U, dpr, lay, seed)); }
  function* buildTraySteps(W, H, U, dpr, lay, seed) {
    const c = canvas(W * dpr, H * dpr), x = c.getContext('2d');
    x.scale(dpr, dpr);
    // テーブル
    F60.S.drawWood(x, 0, 0, W, H, U, seed + 3, { base: [150, 104, 66], plank: 26 });
    yield;
    const { cs, frame } = lay;
    const div = U * 0.75;
    // 外の影
    x.save();
    x.shadowColor = 'rgba(20,10,0,0.5)'; x.shadowBlur = U * 3; x.shadowOffsetX = U * 1.2; x.shadowOffsetY = U * 1.8;
    roundRect(x, lay.x, lay.y, lay.w, lay.h, U * 1.4); x.fillStyle = '#d9b98c'; x.fill();
    x.restore();
    // 箱の木地
    x.save(); roundRect(x, lay.x, lay.y, lay.w, lay.h, U * 1.4); x.clip();
    F60.S.drawWood(x, lay.x, lay.y, lay.w, lay.h, U, seed + 8, { base: [222, 186, 138], plank: 9 });
    x.restore();
    yield;
    // 各マス（麻布の底）
    const r = rng(seed + 21);
    const linen = canvas(Math.ceil(cs * dpr), Math.ceil(cs * dpr)), lx = linen.getContext('2d');
    lx.scale(dpr, dpr);
    lx.fillStyle = '#e4d8c0'; lx.fillRect(0, 0, cs, cs);
    for (let i = 0; i < cs; i += 1.6) {
      lx.fillStyle = 'rgba(120,95,60,' + (0.05 + r() * 0.08).toFixed(3) + ')'; lx.fillRect(0, i, cs, 0.7);
      lx.fillStyle = 'rgba(120,95,60,' + (0.04 + r() * 0.07).toFixed(3) + ')'; lx.fillRect(i, 0, 0.7, cs);
    }
    for (let i = 0; i < cs * 1.5; i++) {
      lx.fillStyle = r() < 0.5 ? 'rgba(255,250,235,0.25)' : 'rgba(90,70,40,0.12)';
      lx.fillRect(r() * cs, r() * cs, 1 + r() * 3, 0.8);
    }
    yield;
    for (const cell of lay.cells) {
      const x0 = cell.x - cs / 2 + div / 2, y0 = cell.y - cs / 2 + div / 2, s = cs - div;
      x.save();
      roundRect(x, x0, y0, s, s, U * 0.6); x.clip();
      x.drawImage(linen, x0, y0, s, s);
      // 壁の落とす影（左上の壁の影が底に落ちる）
      let g = x.createLinearGradient(x0, y0, x0 + s * 0.25, y0 + s * 0.25);
      g.addColorStop(0, 'rgba(60,35,10,0.42)'); g.addColorStop(1, 'rgba(60,35,10,0)');
      x.fillStyle = g; x.fillRect(x0, y0, s, s);
      g = x.createLinearGradient(x0 + s, y0 + s, x0 + s * 0.85, y0 + s * 0.85);
      g.addColorStop(0, 'rgba(255,240,215,0.25)'); g.addColorStop(1, 'rgba(255,240,215,0)');
      x.fillStyle = g; x.fillRect(x0, y0, s, s);
      x.restore();
      // 内壁（右下は光を受ける面、左上は暗い）
      x.lineWidth = 1.4;
      x.strokeStyle = 'rgba(70,40,15,0.45)';
      x.beginPath(); x.moveTo(x0, y0 + s - U * 0.6); x.lineTo(x0, y0 + U * 0.6); x.quadraticCurveTo(x0, y0, x0 + U * 0.6, y0); x.lineTo(x0 + s - U * 0.6, y0); x.stroke();
      x.strokeStyle = 'rgba(255,245,225,0.6)';
      x.beginPath(); x.moveTo(x0 + s, y0 + U * 0.6); x.lineTo(x0 + s, y0 + s - U * 0.6); x.quadraticCurveTo(x0 + s, y0 + s, x0 + s - U * 0.6, y0 + s); x.lineTo(x0 + U * 0.6, y0 + s); x.stroke();
    }
    // 外枠の面取り
    x.save();
    roundRect(x, lay.x + 1, lay.y + 1, lay.w - 2, lay.h - 2, U * 1.4);
    x.strokeStyle = 'rgba(255,240,215,0.55)'; x.lineWidth = 2; x.stroke();
    roundRect(x, lay.x + frame * 0.55, lay.y + frame * 0.55, lay.w - frame * 1.1, lay.h - frame * 1.1, U * 1);
    x.strokeStyle = 'rgba(90,55,20,0.25)'; x.lineWidth = 1.2; x.stroke();
    x.restore();
    return c;
  }
  function roundRect(x, X, Y, w, h, r) {
    x.beginPath();
    x.moveTo(X + r, Y); x.lineTo(X + w - r, Y); x.quadraticCurveTo(X + w, Y, X + w, Y + r);
    x.lineTo(X + w, Y + h - r); x.quadraticCurveTo(X + w, Y + h, X + w - r, Y + h);
    x.lineTo(X + r, Y + h); x.quadraticCurveTo(X, Y + h, X, Y + h - r);
    x.lineTo(X, Y + r); x.quadraticCurveTo(X, Y, X + r, Y);
    x.closePath();
  }

  // 展示用のフェルト作品（玉や形）
  function displaySpecs(r, n) {
    const names = Object.keys(PAL);
    const kinds = ['ball', 'ball', 'ball', 'heart', 'star', 'egg', 'flower', 'drop', 'ball', 'heart', 'star', 'flower'];
    const out = [];
    for (let i = 0; i < n; i++) {
      const kind = kinds[i % kinds.length];
      const nm = names[Math.floor(r() * names.length)];
      const pat = kind === 'ball' ? r.pick(['solid', 'marble', 'stripe', 'dots', 'swirl', 'half']) : r.pick(['solid', 'solid', 'marble', 'dots']);
      const cols = pat === 'solid' ? [P[nm]] : [P[nm], P[r.pick(ACC[nm])]];
      out.push({ shape: kind, colors: cols, pattern: pat, seed: Math.floor(r() * 1e6), rot: kind === 'ball' ? 0 : (r() - 0.5) * 0.5 });
    }
    return out;
  }

  F60.Scene = { PAL: P, sessionColors, layoutTufts, Jug, trayLayout, buildTray, buildTraySteps, displaySpecs, roundRect };
})();
