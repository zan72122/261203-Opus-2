/* f70 金継ぎ — 道具箱（文字なし・絵だけ）と、手に持った道具の絵
   道具: 漆の筆 / 金粉 / 色の粉（触るたびに色が変わる）/ 布 / 手 */
(function () {
  'use strict';
  const F = window.F70;
  const TAU = Math.PI * 2;
  const T = (F.Tray = {});
  T.TOOLS = ['lac', 'gold', 'color', 'cloth', 'hand'];
  T.COLOR_SEQ = [1, 2, 3, 4, 5]; // 銀 → 桃 → 空 → 緑 → 虹

  let slots = [];
  T.layout = function (W, H) {
    const land = W >= H;
    const n = T.TOOLS.length;
    const r = Math.max(34, Math.min(50, (land ? H : W) * 0.058));
    const gap = Math.min(r * 2.7, ((land ? H : W) - 60) / n);
    slots = T.TOOLS.map((id, i) => {
      const o = (i - (n - 1) / 2) * gap;
      return land ? { id, x: r + 26, y: H / 2 + o, r } : { id, x: W / 2 + o, y: H - r - 26, r };
    });
    T.land = land;
  };
  T.slot = (id) => slots.find((s) => s.id === id);

  T.hit = function (x, y) {
    const G = F.G;
    if (G.trayA < 0.6) return null;
    for (const s of slots) {
      const p = slotPos(s);
      if (Math.hypot(x - p.x, y - p.y) < s.r * 1.25) return s.id;
    }
    return null;
  };

  function slotPos(s) {
    const G = F.G;
    const off = (1 - F.easeOut(G.trayA)) * (s.r * 3 + 40);
    const sel = G.tool === s.id ? -s.r * 0.12 * (T.land ? 0 : 1) : 0;
    return T.land ? { x: s.x - off + (G.tool === s.id ? s.r * 0.14 : 0), y: s.y } : { x: s.x, y: s.y + off + sel };
  }
  T.slotPos = (id) => slotPos(T.slot(id));

  // ---------------- 道具箱 ----------------
  T.draw = function (ctx) {
    const G = F.G;
    if (G.trayA <= 0.01 || !slots.length) return;
    const now = G.t;
    // 黒漆のお盆
    const a = slots[0], b = slots[slots.length - 1];
    const pa = slotPos(a), pb = slotPos(b);
    const pad = a.r * 1.25;
    const x0 = Math.min(pa.x, pb.x) - pad, y0 = Math.min(pa.y, pb.y) - pad;
    const x1 = Math.max(pa.x, pb.x) + pad, y1 = Math.max(pa.y, pb.y) + pad;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); F.rrect(ctx, x0 + 5, y0 + 7, x1 - x0, y1 - y0, pad * 0.8); ctx.fill();
    let g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, '#2a1610'); g.addColorStop(0.5, '#170c08'); g.addColorStop(1, '#2a140c');
    ctx.fillStyle = g;
    ctx.beginPath(); F.rrect(ctx, x0, y0, x1 - x0, y1 - y0, pad * 0.8); ctx.fill();
    ctx.strokeStyle = 'rgba(214,170,80,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (const s of slots) {
      const p = slotPos(s);
      const sel = G.tool === s.id;
      const sug = G.suggest === s.id || (G.suggest === 'pow' && s.id === (G.tool === 'color' ? 'color' : 'gold'));
      // 次はこれ、のさそい（しばらく触らないと、やさしく光る）
      if (sug && !sel && G.idle > 2.2) {
        const q = (now * 0.9) % 1;
        ctx.strokeStyle = `rgba(255,220,140,${0.55 * (1 - q)})`;
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(p.x, p.y, s.r * (1.02 + q * 0.4), 0, TAU); ctx.stroke();
      }
      // 受け皿
      g = ctx.createRadialGradient(p.x - s.r * 0.3, p.y - s.r * 0.35, 0, p.x, p.y, s.r);
      g.addColorStop(0, sel ? '#5a3a22' : '#3a2416');
      g.addColorStop(1, sel ? '#2a160c' : '#1a0e08');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x, p.y, s.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = sel ? 'rgba(255,226,150,0.95)' : 'rgba(190,150,80,0.4)';
      ctx.lineWidth = sel ? 3.5 : 1.5;
      ctx.stroke();
      if (sel) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.35;
        ctx.drawImage(F.SPR.glow, p.x - s.r * 1.4, p.y - s.r * 1.4, s.r * 2.8, s.r * 2.8);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
      const bob = sug && G.idle > 2.2 ? Math.sin(now * 6) * s.r * 0.05 : 0;
      ICON[s.id](ctx, p.x, p.y + bob, s.r * 0.78, now);
      // 乾くのを待つ間は、金粉の皿のまわりに時計のような輪が満ちていく
      if (s.id === 'gold' && G.suggest === 'wait' && G.dryProg > 0) {
        ctx.strokeStyle = 'rgba(255,214,120,0.85)';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(p.x, p.y, s.r * 1.12, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, G.dryProg));
        ctx.stroke();
      }
    }
    ctx.restore();
  };

  // ---------------- アイコン ----------------
  function pot(ctx, x, y, r, top, mound) {
    // 小さな器（真横から少し上）
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(x + r * 0.08, y + r * 0.62, r * 0.7, r * 0.18, 0, 0, TAU); ctx.fill();
    let g = ctx.createLinearGradient(x - r * 0.7, 0, x + r * 0.7, 0);
    g.addColorStop(0, '#3a1a10'); g.addColorStop(0.4, '#7a3a24'); g.addColorStop(1, '#2a120a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.72, y - r * 0.05);
    ctx.quadraticCurveTo(x - r * 0.7, y + r * 0.6, x, y + r * 0.62);
    ctx.quadraticCurveTo(x + r * 0.7, y + r * 0.6, x + r * 0.72, y - r * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1e0d07';
    ctx.beginPath(); ctx.ellipse(x, y - r * 0.05, r * 0.72, r * 0.24, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(230,190,120,0.7)';
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.stroke();
    ctx.save();
    ctx.beginPath(); ctx.ellipse(x, y - r * 0.05, r * 0.66, r * 0.2, 0, 0, TAU); ctx.clip();
    ctx.fillStyle = top;
    ctx.fillRect(x - r, y - r * 0.4, r * 2, r * 0.8);
    ctx.restore();
    if (mound) {
      ctx.fillStyle = top;
      ctx.beginPath();
      ctx.moveTo(x - r * 0.5, y - r * 0.08);
      ctx.quadraticCurveTo(x - r * 0.1, y - r * 0.55, x + r * 0.45, y - r * 0.1);
      ctx.closePath();
      ctx.fill();
    }
  }
  function sparkle(ctx, x, y, s, now, ph) {
    const a = 0.5 + 0.5 * Math.sin(now * 4 + ph);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a;
    ctx.drawImage(F.SPR.star, x - s / 2, y - s / 2, s, s);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  function powderFill(ctx, x, y, r, col) {
    const C = F.Look.COLORS[col];
    const g = ctx.createLinearGradient(x - r * 0.6, y - r * 0.5, x + r * 0.6, y + r * 0.1);
    for (const [o, c] of C.stops) g.addColorStop(o, c);
    return g;
  }
  const ICON = {
    lac(ctx, x, y, r, now) {
      pot(ctx, x, y + r * 0.15, r * 0.95, '#6a2a16', false);
      // つやの光
      ctx.fillStyle = 'rgba(255,220,200,0.6)';
      ctx.beginPath(); ctx.ellipse(x - r * 0.2, y + r * 0.06, r * 0.16, r * 0.05, -0.2, 0, TAU); ctx.fill();
      // 筆
      ctx.save();
      ctx.translate(x + r * 0.15, y - r * 0.05);
      ctx.rotate(0.55);
      ctx.fillStyle = '#d8bb7e';
      ctx.fillRect(-r * 0.07, -r * 1.05, r * 0.14, r * 0.85);
      ctx.fillStyle = '#7a2c18';
      ctx.fillRect(-r * 0.09, -r * 0.24, r * 0.18, r * 0.12);
      ctx.fillStyle = '#4a1a0c';
      ctx.beginPath(); ctx.moveTo(-r * 0.09, -r * 0.12); ctx.quadraticCurveTo(0, r * 0.25, r * 0.09, -r * 0.12); ctx.fill();
      ctx.restore();
    },
    gold(ctx, x, y, r, now) {
      pot(ctx, x, y + r * 0.15, r * 0.95, powderFill(ctx, x, y, r, 0), true);
      sparkle(ctx, x + r * 0.15, y - r * 0.3, r * 0.6, now, 0);
      sparkle(ctx, x - r * 0.35, y - r * 0.05, r * 0.4, now, 2);
    },
    color(ctx, x, y, r, now) {
      const c = F.G.colorIdx;
      if (c === 5) {
        // 虹：しま模様の山
        pot(ctx, x, y + r * 0.15, r * 0.95, '#888', false);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(x - r * 0.55, y + r * 0.08);
        ctx.quadraticCurveTo(x - r * 0.1, y - r * 0.55, x + r * 0.5, y + r * 0.05);
        ctx.closePath();
        ctx.clip();
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = F.Look.css(F.Look.COLORS[5 + i].base, 1);
          ctx.fillRect(x - r * 0.6 + i * r * 0.19, y - r * 0.6, r * 0.2, r * 0.8);
        }
        ctx.restore();
      } else pot(ctx, x, y + r * 0.15, r * 0.95, powderFill(ctx, x, y, r, c), true);
      sparkle(ctx, x - r * 0.1, y - r * 0.3, r * 0.5, now, 1);
      // 次の色の小さな点（触ると変わる合図）
      const nx = T.COLOR_SEQ[(T.COLOR_SEQ.indexOf(c) + 1) % T.COLOR_SEQ.length];
      ctx.fillStyle = F.Look.css(F.Look.COLORS[nx === 5 ? 5 + Math.floor(now * 2) % 6 : nx].base, 0.9);
      ctx.beginPath(); ctx.arc(x + r * 0.72, y + r * 0.62, r * 0.13, 0, TAU); ctx.fill();
    },
    cloth(ctx, x, y, r, now) {
      drawCloth(ctx, x, y, r * 1.05, 0.2, 0);
    },
    hand(ctx, x, y, r, now) {
      const G = F.G;
      ctx.save();
      ctx.translate(x - r * 0.05, y - r * 0.75);
      const s = r / 62;
      ctx.scale(s, s);
      ctx.rotate(-0.15);
      const p = handPath();
      const g = ctx.createLinearGradient(-20, 0, 50, 0);
      g.addColorStop(0, '#fffaf3'); g.addColorStop(1, '#ead9c4');
      ctx.fillStyle = g;
      ctx.fill(p);
      ctx.fillStyle = G.finger && G.finger.n > 0
        ? (G.finger.ink === 0 ? 'rgba(110,40,20,0.95)' : F.Look.css(F.Look.COLORS[G.finger.col].base, 0.95))
        : 'rgba(236,196,186,0.95)';
      ctx.beginPath(); F.rrect(ctx, -6, 2, 12, 13, 5); ctx.fill();
      ctx.restore();
    },
  };

  // ---------------- 布 ----------------
  function drawCloth(ctx, x, y, r, rot, wob) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    blob(ctx, r * 0.08, r * 0.12, r, wob);
    ctx.fill();
    const g = ctx.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, '#3e5d94'); g.addColorStop(0.5, '#2a4478'); g.addColorStop(1, '#1d2f58');
    ctx.fillStyle = g;
    blob(ctx, 0, 0, r, wob);
    ctx.fill();
    // ひだ
    ctx.strokeStyle = 'rgba(160,190,235,0.45)';
    ctx.lineWidth = Math.max(1, r * 0.06);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.55, -r * 0.1); ctx.quadraticCurveTo(-r * 0.1, -r * 0.35, r * 0.5, -r * 0.2);
    ctx.moveTo(-r * 0.45, r * 0.25); ctx.quadraticCurveTo(0, r * 0.05, r * 0.45, r * 0.3);
    ctx.stroke();
    // 白い点の模様
    ctx.fillStyle = 'rgba(240,246,255,0.75)';
    for (const [dx, dy] of [[-0.3, -0.45], [0.25, -0.5], [-0.55, 0.15], [0.1, 0.05], [0.5, 0.1], [-0.15, 0.5], [0.35, 0.55]]) {
      ctx.beginPath(); ctx.arc(dx * r, dy * r, r * 0.06, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function blob(ctx, ox, oy, r, wob) {
    ctx.beginPath();
    const n = 10;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU;
      const rr = r * (0.82 + 0.1 * Math.sin(a * 3 + wob) + 0.06 * Math.cos(a * 5 - wob * 1.3));
      const px = ox + Math.cos(a) * rr * 1.1, py = oy + Math.sin(a) * rr * 0.85;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  // ---------------- 手 ----------------
  let hp = null;
  function handPath() {
    if (hp) return hp;
    const p = new Path2D();
    F.rrect(p, -11, -1, 22, 66, 11);
    F.rrect(p, -14, 44, 60, 58, 20);
    p.moveTo(29, 48); p.ellipse(17, 48, 12, 10, 0, 0, TAU);
    p.moveTo(42, 53); p.ellipse(31, 53, 11, 10, 0, 0, TAU);
    p.moveTo(51, 62); p.ellipse(42, 62, 9, 9, 0, 0, TAU);
    p.moveTo(-6, 72); p.ellipse(-16, 72, 10, 22, -0.55, 0, TAU);
    F.rrect(p, -2, 92, 44, 40, 10);
    hp = p;
    return p;
  }
  T.drawHand = function (ctx, x, y, press, alpha, ink) {
    if (alpha <= 0.01) return;
    const G = F.G;
    const s = G.R0 * 0.0042;
    const p = handPath();
    ctx.save();
    ctx.translate(x, y);
    if (press > 0.05) {
      ctx.strokeStyle = `rgba(255,255,255,${0.55 * press * alpha})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, G.R0 * (0.05 + 0.12 * (1 - press)), 0, TAU);
      ctx.stroke();
    }
    ctx.rotate(-0.42);
    const sc = s * (1 - 0.07 * press);
    ctx.scale(sc, sc);
    ctx.globalAlpha = alpha * 0.3;
    ctx.fillStyle = '#000';
    ctx.translate(6, 10); ctx.fill(p); ctx.translate(-6, -10);
    ctx.globalAlpha = alpha * 0.92;
    const g = ctx.createLinearGradient(-20, 0, 50, 0);
    g.addColorStop(0, '#fffaf3');
    g.addColorStop(1, '#ead9c4');
    ctx.fillStyle = g;
    ctx.fill(p);
    ctx.fillStyle = ink ? ink : 'rgba(236,196,186,0.95)';
    ctx.beginPath();
    F.rrect(ctx, -6, 2, 12, 13, 5);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  };

  // ---------------- 筆（竹の軸・口金・穂先） ----------------
  let brushPaths = null, brushPathL = 0;
  function makeBrushPaths(L) {
    const hair = new Path2D();
    hair.moveTo(0, -0.005 * L);
    hair.bezierCurveTo(0.05 * L, 0.02 * L, 0.064 * L, 0.15 * L, 0.046 * L, 0.27 * L);
    hair.lineTo(-0.046 * L, 0.27 * L);
    hair.bezierCurveTo(-0.064 * L, 0.15 * L, -0.05 * L, 0.02 * L, 0, -0.005 * L);
    hair.closePath();
    const sil = new Path2D(hair);
    F.rrect(sil, -0.05 * L, 0.26 * L, 0.1 * L, 0.08 * L, 0.01 * L);
    F.rrect(sil, -0.036 * L, 0.33 * L, 0.072 * L, 0.98 * L, 0.03 * L);
    const fibers = new Path2D();
    const rnd = F.mulberry(4);
    for (let i = 0; i < 11; i++) {
      const x = (rnd() * 2 - 1) * 0.04 * L;
      fibers.moveTo(x, 0.265 * L);
      fibers.quadraticCurveTo(x * 1.2, 0.14 * L, x * 0.25, 0.02 * L + rnd() * 0.03 * L);
    }
    brushPaths = { hair, sil, fibers };
    brushPathL = L;
  }

  // tip: [穂先の色, 穂先の根元の色, 光るか]
  function drawBrush(ctx, B, tip) {
    const G = F.G;
    const L = G.R0 * 0.95;
    if (!brushPaths || Math.abs(brushPathL - L) > 0.5) makeBrushPaths(L);
    const BP = brushPaths;
    const ang = -0.62 + B.tilt;
    const lift = 1 - B.press * 0.7;
    ctx.save();
    ctx.save();
    ctx.translate(B.x + L * 0.09 * lift, B.y + L * 0.13 * lift);
    ctx.rotate(ang);
    ctx.globalAlpha = B.vis * 0.26;
    ctx.fillStyle = '#000';
    ctx.fill(BP.sil);
    ctx.restore();

    ctx.globalAlpha = B.vis;
    ctx.translate(B.x, B.y);
    ctx.rotate(ang);
    let g = ctx.createLinearGradient(-0.036 * L, 0, 0.036 * L, 0);
    g.addColorStop(0, '#6b4f27'); g.addColorStop(0.3, '#d8bb7e'); g.addColorStop(0.45, '#f0dca8');
    g.addColorStop(0.7, '#b08a4e'); g.addColorStop(1, '#5e4320');
    ctx.fillStyle = g;
    ctx.beginPath();
    F.rrect(ctx, -0.036 * L, 0.33 * L, 0.072 * L, 0.98 * L, 0.03 * L);
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,48,20,0.85)';
    ctx.lineWidth = 0.012 * L;
    for (const ny of [0.66, 1.02]) {
      ctx.beginPath(); ctx.moveTo(-0.037 * L, ny * L); ctx.lineTo(0.037 * L, ny * L); ctx.stroke();
    }
    g = ctx.createLinearGradient(-0.05 * L, 0, 0.05 * L, 0);
    g.addColorStop(0, '#220904'); g.addColorStop(0.35, '#7a2c18'); g.addColorStop(0.5, '#b0533a'); g.addColorStop(1, '#2a0d06');
    ctx.fillStyle = g;
    ctx.beginPath();
    F.rrect(ctx, -0.05 * L, 0.26 * L, 0.1 * L, 0.08 * L, 0.01 * L);
    ctx.fill();
    ctx.fillStyle = '#d4a845';
    ctx.fillRect(-0.05 * L, 0.325 * L, 0.1 * L, 0.008 * L);
    g = ctx.createLinearGradient(0, 0, 0, 0.27 * L);
    g.addColorStop(0, tip[0]);
    g.addColorStop(0.2, tip[1]);
    g.addColorStop(0.45, '#f4ead4');
    g.addColorStop(1, '#d6c8ae');
    ctx.fillStyle = g;
    ctx.fill(BP.hair);
    ctx.strokeStyle = 'rgba(150,120,80,0.35)';
    ctx.lineWidth = 0.004 * L;
    ctx.stroke(BP.fibers);
    if (tip[2]) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = B.vis * (0.35 + 0.35 * B.press);
      ctx.drawImage(F.SPR.glow, -0.09 * L, -0.07 * L, 0.18 * L, 0.18 * L);
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  // 手に持っている道具を描く（器の上で指の位置に）
  T.drawTool = function (ctx) {
    const G = F.G, B = G.brush;
    if (B.vis <= 0.01) return;
    const tool = B.tool || G.tool;
    if (tool === 'lac') drawBrush(ctx, B, ['#4a1a0c', '#7a3420', false]);
    else if (tool === 'gold') drawBrush(ctx, B, ['#c99a34', '#e8c66e', true]);
    else if (tool === 'color') {
      const c = G.colorIdx === 5 ? 5 + Math.floor(G.t * 3) % 6 : G.colorIdx;
      const C = F.Look.COLORS[c];
      drawBrush(ctx, B, [F.Look.css(C.base.map((v) => v * 0.75), 1), F.Look.css(C.base, 1), true]);
    } else if (tool === 'cloth') {
      ctx.globalAlpha = B.vis;
      drawCloth(ctx, B.x + G.R0 * 0.02, B.y + G.R0 * 0.02, G.R0 * 0.2 * (1 - B.press * 0.08), -0.3 + B.tilt, G.t * 6 * B.press);
      ctx.globalAlpha = 1;
    } else if (tool === 'hand') {
      const f = G.finger;
      const ink = f.n > 0 ? (f.ink === 0 ? 'rgba(110,40,20,0.95)' : F.Look.css(F.Look.COLORS[f.col].base, 0.95)) : null;
      T.drawHand(ctx, B.x, B.y, B.press, B.vis, ink);
    }
  };
})();
