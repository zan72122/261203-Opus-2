// f54 藍染め — 紺屋（こうや）の土間と藍甕
'use strict';
(function (F) {
  const WS = F.Workshop = {};
  const TH = 28 * Math.PI / 180;

  WS.layout = function (W, H) {
    const R = Math.min(W * 0.36, H * 0.27);
    const g = {
      W, H, R, cx: W / 2, cy: H * 0.6,
      sin: Math.sin(TH), cos: Math.cos(TH), F: H * 2.4,
      lipTop: -0.065 * R, surfY: 0.06 * R, lipOut: 1.2 * R, collar: 1.46 * R,
      clothW: 1.26 * R, clothH: 1.40 * R,
      rodHalf: 0.78 * R, rodR: 0.034 * R,
    };
    g.rodUp = -(g.clothH + 0.30 * R);
    g.rodDown = g.surfY + 0.26 * R;
    g.zWall = 3.1 * R;
    g.proj = function (x, y, z, o) {
      const d = y * g.sin + z * g.cos, s = g.F / (g.F + d);
      o[0] = g.cx + x * s; o[1] = g.cy + (y * g.cos - z * g.sin) * s; o[2] = s;
      return o;
    };
    return g;
  };

  const P = [0, 0, 0], P2 = [0, 0, 0];

  function ringPath(ctx, g, r, y, n, rev) {
    for (let k = 0; k <= n; k++) {
      const a = (rev ? -1 : 1) * k / n * Math.PI * 2;
      g.proj(Math.cos(a) * r, y, Math.sin(a) * r, P);
      if (k === 0) ctx.moveTo(P[0], P[1]); else ctx.lineTo(P[0], P[1]);
    }
  }
  WS.ringPath = ringPath;

  // ---------------------------------------------------------------- 背景
  WS.buildBackground = function (g, dpr, liqC) {
    const W = g.W, H = g.H, R = g.R;
    const c = F.canvas(W * dpr, H * dpr), x = c.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rnd = F.rng(54);

    // 壁（土壁）
    g.proj(0, 0, g.zWall, P); const wallBase = P[1];
    g.wallBase = wallBase;
    let gr = x.createLinearGradient(0, 0, 0, wallBase);
    gr.addColorStop(0, '#1b1511'); gr.addColorStop(0.6, '#2a2119'); gr.addColorStop(1, '#2f251b');
    x.fillStyle = gr; x.fillRect(0, 0, W, wallBase + 1);
    // 土壁の斑
    for (let i = 0; i < 900; i++) {
      const px = rnd() * W, py = rnd() * wallBase, r = 2 + rnd() * 10 * (R / 300);
      x.fillStyle = rnd() < 0.5 ? 'rgba(80,62,44,0.06)' : 'rgba(10,8,6,0.07)';
      x.beginPath(); x.arc(px, py, r, 0, 6.283); x.fill();
    }
    // 柱
    const pillars = [-2.6 * R, 2.5 * R];
    for (const px of pillars) {
      g.proj(px, 0, g.zWall, P);
      const pw = 0.26 * R * P[2];
      const lg = x.createLinearGradient(P[0] - pw / 2, 0, P[0] + pw / 2, 0);
      lg.addColorStop(0, '#1a120c'); lg.addColorStop(0.35, '#3a2a1c'); lg.addColorStop(1, '#140e09');
      x.fillStyle = lg; x.fillRect(P[0] - pw / 2, 0, pw, wallBase);
      x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 1;
      for (let k = 0; k < 7; k++) {
        const xx = P[0] - pw / 2 + rnd() * pw;
        x.beginPath(); x.moveTo(xx, 0); x.bezierCurveTo(xx + 3, wallBase * 0.3, xx - 3, wallBase * 0.6, xx + 2, wallBase); x.stroke();
      }
    }
    // 腰板（壁の下の板）
    const wainH = 0.55 * R * 0.75;
    x.fillStyle = '#21180f'; x.fillRect(0, wallBase - wainH, W, wainH);
    x.strokeStyle = 'rgba(0,0,0,0.35)'; x.lineWidth = 1;
    for (let xx = 0; xx < W; xx += 0.22 * R) { x.beginPath(); x.moveTo(xx, wallBase - wainH); x.lineTo(xx, wallBase); x.stroke(); }
    x.fillStyle = 'rgba(255,220,170,0.05)'; x.fillRect(0, wallBase - wainH, W, 2);

    // 壁に掛かった藍の布（奥で静か）
    const hangs = [[-1.85 * R, 0.8, [26, 41, 72]], [-1.42 * R, 0.66, [52, 84, 128]], [1.62 * R, 0.9, [20, 30, 56]]];
    for (const [hx, len, col] of hangs) {
      g.proj(hx, 0, g.zWall - 0.02 * R, P);
      const top = wallBase * 0.2, bw = 0.3 * R * P[2], bh = (wallBase - top) * len * 0.78;
      const x0 = P[0] - bw / 2, x1 = P[0] + bw / 2, N = 48;
      // ひだ：横方向になめらかな明暗（細かい段にならないよう多めの色止め）
      const fg = x.createLinearGradient(x0, 0, x1, 0);
      for (let k = 0; k <= N; k++) {
        const u = k / N;
        let f = 0.74 + 0.24 * Math.sin(u * Math.PI * 3.2 + hx) + 0.07 * Math.sin(u * 17 + hx * 0.3);
        f *= 0.86 + 0.14 * Math.sin(Math.PI * u); // 両端は少し陰る
        fg.addColorStop(u, F.rgb(col[0] * f, col[1] * f, col[2] * f));
      }
      // 布の形：上は棒に沿ってまっすぐ、すそはひだに合わせてゆるく波打つ
      x.beginPath(); x.moveTo(x0, top); x.lineTo(x1, top);
      for (let k = N; k >= 0; k--) {
        const u = k / N;
        x.lineTo(x0 + u * bw, top + bh * (0.985 + 0.012 * Math.sin(u * Math.PI * 3.2 + hx + 1.2)));
      }
      x.closePath();
      x.fillStyle = fg; x.fill();
      x.save(); x.clip();
      const sg = x.createLinearGradient(0, top, 0, top + bh);
      sg.addColorStop(0, 'rgba(0,0,0,0.3)'); sg.addColorStop(0.25, 'rgba(0,0,0,0)'); sg.addColorStop(0.8, 'rgba(0,0,0,0.05)'); sg.addColorStop(1, 'rgba(0,0,0,0.25)');
      x.fillStyle = sg; x.fillRect(x0, top, bw, bh * 1.02);
      x.restore();
      // 竹の棒
      const rg = x.createLinearGradient(0, top - 3, 0, top + 3);
      rg.addColorStop(0, '#6a5532'); rg.addColorStop(1, '#3a2c18');
      x.fillStyle = rg; x.fillRect(P[0] - bw * 0.62, top - 3, bw * 1.24, 5.5);
      // 壁に落ちる淡い影
      const shg = x.createLinearGradient(0, top + bh * 0.97, 0, top + bh + 0.08 * R);
      shg.addColorStop(0, 'rgba(0,0,0,0.22)'); shg.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = shg; x.fillRect(x0 + 2, top + bh * 0.97, bw, 0.08 * R + bh * 0.03);
    }

    // 床（板の間）
    gr = x.createLinearGradient(0, wallBase, 0, H);
    gr.addColorStop(0, '#22180f'); gr.addColorStop(0.5, '#33251a'); gr.addColorStop(1, '#2a1e14');
    x.fillStyle = gr; x.fillRect(0, wallBase, W, H - wallBase);
    // 板目（奥へ向かう線）
    const boardW = 0.34 * R;
    for (let bx = -14; bx <= 14; bx++) {
      const X = bx * boardW;
      g.proj(X, 0, g.zWall, P); g.proj(X, 0, -4 * R, P2);
      x.strokeStyle = 'rgba(8,5,3,0.55)'; x.lineWidth = 1.2;
      x.beginPath(); x.moveTo(P[0], P[1]); x.lineTo(P2[0], P2[1]); x.stroke();
      // 木目
      for (let k = 0; k < 3; k++) {
        const off = (0.2 + rnd() * 0.6) * boardW;
        g.proj(X + off, 0, g.zWall, P); g.proj(X + off + (rnd() - 0.5) * 0.05 * R, 0, -4 * R, P2);
        x.strokeStyle = rnd() < 0.5 ? 'rgba(70,50,32,0.25)' : 'rgba(10,6,3,0.22)';
        x.lineWidth = 0.8;
        x.beginPath(); x.moveTo(P[0], P[1]); x.lineTo(P2[0], P2[1]); x.stroke();
      }
    }
    // 床の藍のしみ（こぼれた液の跡）
    for (let i = 0; i < 9; i++) {
      const a = rnd() * 6.283, rr = (1.55 + rnd() * 1.2) * R;
      stain(x, g, Math.cos(a) * rr, Math.sin(a) * rr * 0.8, (0.08 + rnd() * 0.16) * R, rnd, 0.16);
    }

    // 隣の甕（木の蓋をしたもの）
    for (const [vx, vz] of [[-2.45 * R, 2.15 * R], [2.4 * R, 2.25 * R]]) {
      drawLid(x, g, vx, vz, R * 0.72, rnd);
    }

    // 甕のまわりの漆喰（三和土）
    x.beginPath(); ringPathAt(x, g, g.collar, 0, 0, 0, 72); x.closePath();
    gr = x.createRadialGradient(g.cx, g.cy, R, g.cx, g.cy, g.collar * 1.1);
    gr.addColorStop(0, '#3d342a'); gr.addColorStop(1, '#2c241b');
    x.fillStyle = gr; x.fill();
    x.strokeStyle = 'rgba(0,0,0,0.5)'; x.lineWidth = 1.5; x.stroke();
    // 漆喰のざらつき
    x.save(); x.beginPath(); ringPathAt(x, g, g.collar, 0, 0, 0, 72); x.closePath(); x.clip();
    for (let i = 0; i < 1400; i++) {
      const a = rnd() * 6.283, rr = g.lipOut + rnd() * (g.collar - g.lipOut);
      g.proj(Math.cos(a) * rr, 0, Math.sin(a) * rr, P);
      x.fillStyle = rnd() < 0.5 ? 'rgba(120,105,85,0.10)' : 'rgba(0,0,0,0.12)';
      x.fillRect(P[0], P[1], 1 + rnd() * 1.5, 1);
    }
    for (let i = 0; i < 7; i++) {
      const a = rnd() * 6.283, rr = g.lipOut + (0.1 + rnd() * 0.6) * (g.collar - g.lipOut);
      stain(x, g, Math.cos(a) * rr, Math.sin(a) * rr, (0.05 + rnd() * 0.08) * R, rnd, 0.3);
    }
    x.restore();

    // 甕の内側の壁（奥側が見える）
    x.save();
    x.beginPath(); ringPath(x, g, R, g.lipTop + 0.03 * R, 72); x.closePath(); x.clip();
    gr = x.createLinearGradient(0, g.cy - R * g.sin, 0, g.cy + R * g.sin);
    gr.addColorStop(0, '#120d09'); gr.addColorStop(1, '#070504');
    x.fillStyle = gr; x.fillRect(g.cx - R * 1.3, g.cy - R, R * 2.6, R * 2);
    // 液面のすぐ上の藍の跡（潮の跡のような帯）
    x.lineWidth = 0.05 * R;
    x.strokeStyle = 'rgba(40,44,86,0.55)';
    x.beginPath(); ringPath(x, g, R * 0.995, g.surfY - 0.02 * R, 72); x.stroke();
    x.lineWidth = 0.02 * R;
    x.strokeStyle = 'rgba(120,80,50,0.35)';
    x.beginPath(); ringPath(x, g, R * 0.995, g.surfY - 0.045 * R, 72); x.stroke();
    x.restore();

    // 液面（膜・映り込み）
    if (liqC) WS.bakeLiquid(x, g, liqC);

    // 甕の口（釉薬の縁）
    drawLip(x, g);

    // 床に置いた撹拌棒（先が藍に染まっている）。動かせるようにしたので、ふだんは Props 側で毎フレーム描く
    if (!WS.dynamicStick) {
      g.proj(0.95 * R, -0.03 * R, -1.55 * R, P); g.proj(1.55 * R, -0.03 * R, -3.8 * R, P2);
      const w0 = 0.045 * R * P[2], w1 = 0.04 * R * P2[2];
      const ang = Math.atan2(P2[1] - P[1], P2[0] - P[0]), len = Math.hypot(P2[0] - P[0], P2[1] - P[1]);
      x.save(); x.translate(P[0], P[1]); x.rotate(ang);
      x.fillStyle = 'rgba(0,0,0,0.35)';
      x.beginPath(); x.ellipse(len / 2 + 6, w0 * 0.9, len / 2, w0 * 0.9, 0, 0, 6.283); x.fill();
      const sg = x.createLinearGradient(0, -w0, 0, w0);
      sg.addColorStop(0, '#9b8560'); sg.addColorStop(0.45, '#6e5a3c'); sg.addColorStop(1, '#2c2216');
      x.fillStyle = sg;
      x.beginPath(); x.moveTo(0, -w0); x.lineTo(len, -w1); x.lineTo(len, w1); x.lineTo(0, w0); x.closePath(); x.fill();
      const dg = x.createLinearGradient(0, 0, len * 0.45, 0);
      dg.addColorStop(0, 'rgba(18,28,58,0.95)'); dg.addColorStop(0.8, 'rgba(22,34,66,0.8)'); dg.addColorStop(1, 'rgba(22,34,66,0)');
      x.fillStyle = dg; x.fill();
      x.restore();
    }

    // 天井の梁
    const beamY = H * 0.035;
    gr = x.createLinearGradient(0, beamY - 0.12 * R, 0, beamY + 0.12 * R);
    gr.addColorStop(0, '#0e0906'); gr.addColorStop(0.45, '#2c1f14'); gr.addColorStop(1, '#0b0705');
    x.fillStyle = gr; x.fillRect(0, 0, W, beamY + 0.12 * R);
    g.beamY = beamY + 0.08 * R;

    // 差し込む光（左上の窓から）— 小さく描いて引き伸ばし、ふちをぼかす
    {
      const k = 0.125, bc = F.canvas(W * k, H * k), bx = bc.getContext('2d');
      bx.setTransform(k, 0, 0, k, 0, 0);
      const beams = [[-0.1, 0.42, 0.16], [0.08, 0.3, 0.11], [0.24, 0.22, 0.075]];
      for (const [off, wid, al] of beams) {
        const x0 = W * (off - 0.15), x1 = x0 + W * wid;
        const lg = bx.createLinearGradient(0, 0, W * 0.8, H);
        lg.addColorStop(0, 'rgba(255,226,170,' + al + ')'); lg.addColorStop(0.7, 'rgba(255,214,150,' + (al * 0.5) + ')'); lg.addColorStop(1, 'rgba(255,210,150,0)');
        bx.fillStyle = lg;
        bx.beginPath(); bx.moveTo(x0, 0); bx.lineTo(x1, 0); bx.lineTo(x1 + W * 0.85, H); bx.lineTo(x0 + W * 0.6, H); bx.closePath(); bx.fill();
      }
      const bc2 = F.canvas(W * k * 0.5, H * k * 0.5);
      bc2.getContext('2d').drawImage(bc, 0, 0, bc2.width, bc2.height);
      x.save();
      // 暗い液面には光の筋をのせない（光は液に吸い込まれる）
      x.beginPath(); x.rect(0, 0, W, H); ringPath(x, g, R * 0.995, g.surfY, 96); x.clip('evenodd');
      x.globalCompositeOperation = 'lighter';
      x.imageSmoothingEnabled = true;
      x.drawImage(bc2, 0, 0, W, H);
      x.restore();
    }
    // 床に落ちた光だまり
    x.save();
    x.beginPath(); x.rect(0, 0, W, H); ringPath(x, g, R * 0.995, g.surfY, 96); x.clip('evenodd');
    x.globalCompositeOperation = 'lighter';
    g.proj(-0.6 * R, 0, -1.6 * R, P);
    const pool = x.createRadialGradient(P[0], P[1], 0, P[0], P[1], R * 1.8);
    pool.addColorStop(0, 'rgba(255,214,150,0.10)'); pool.addColorStop(1, 'rgba(255,214,150,0)');
    x.fillStyle = pool; x.beginPath(); x.ellipse(P[0], P[1], R * 1.8, R * 0.7, -0.25, 0, 6.283); x.fill();
    x.restore();

    // 周辺減光
    const vg = x.createRadialGradient(W * 0.5, H * 0.58, Math.min(W, H) * 0.25, W * 0.5, H * 0.55, Math.max(W, H) * 0.8);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.6)');
    x.fillStyle = vg; x.fillRect(0, 0, W, H);
    return c;
  };

  // 不規則な藍のしみ（小さな楕円を重ねる）
  function stain(x, g, ox, oz, size, rnd, al) {
    const n = 10 + (rnd() * 10 | 0);
    for (let k = 0; k < n; k++) {
      const a = rnd() * 6.283, d = Math.pow(rnd(), 0.6) * size;
      g.proj(ox + Math.cos(a) * d, 0, oz + Math.sin(a) * d, P);
      const r = size * (0.15 + rnd() * 0.45) * P[2];
      x.fillStyle = 'rgba(' + (14 + rnd() * 8 | 0) + ',' + (20 + rnd() * 10 | 0) + ',' + (40 + rnd() * 20 | 0) + ',' + (al * (0.4 + rnd() * 0.6)).toFixed(3) + ')';
      x.beginPath(); x.ellipse(P[0], P[1], r, r * g.sin * (0.8 + rnd() * 0.6), rnd() * 0.6 - 0.3, 0, 6.283); x.fill();
    }
  }

  function ringPathAt(ctx, g, r, y, ox, oz, n) {
    for (let k = 0; k <= n; k++) {
      const a = k / n * Math.PI * 2;
      g.proj(ox + Math.cos(a) * r, y, oz + Math.sin(a) * r, P);
      if (k === 0) ctx.moveTo(P[0], P[1]); else ctx.lineTo(P[0], P[1]);
    }
  }

  function drawLid(x, g, ox, oz, r, rnd) {
    // 甕の縁
    x.beginPath(); ringPathAt(x, g, r * 1.18, 0, ox, oz, 48); x.closePath();
    x.fillStyle = '#1c140e'; x.fill();
    // 木の蓋
    x.beginPath(); ringPathAt(x, g, r * 1.08, -0.07 * r, ox, oz, 48); x.closePath();
    x.save(); x.clip();
    g.proj(ox, -0.07 * r, oz, P);
    const gr = x.createLinearGradient(P[0] - r, P[1] - r * 0.4, P[0] + r, P[1] + r * 0.4);
    gr.addColorStop(0, '#5a4329'); gr.addColorStop(1, '#3a2a1a');
    x.fillStyle = gr; x.fillRect(P[0] - r * 1.5, P[1] - r, r * 3, r * 2);
    // 板の継ぎ目
    for (let k = -3; k <= 3; k++) {
      g.proj(ox + k * r * 0.3, -0.07 * r, oz - r * 1.2, P); g.proj(ox + k * r * 0.3, -0.07 * r, oz + r * 1.2, P2);
      x.strokeStyle = 'rgba(15,9,5,0.6)'; x.lineWidth = 1.2;
      x.beginPath(); x.moveTo(P[0], P[1]); x.lineTo(P2[0], P2[1]); x.stroke();
    }
    // 桟
    for (const kz of [-0.45, 0.45]) {
      g.proj(ox - r * 1.1, -0.09 * r, oz + kz * r, P); g.proj(ox + r * 1.1, -0.09 * r, oz + kz * r, P2);
      x.strokeStyle = '#2a1d12'; x.lineWidth = r * 0.1 * P[2] * g.sin * 2;
      x.beginPath(); x.moveTo(P[0], P[1]); x.lineTo(P2[0], P2[1]); x.stroke();
    }
    x.restore();
    x.beginPath(); ringPathAt(x, g, r * 1.08, -0.07 * r, ox, oz, 48); x.closePath();
    x.strokeStyle = 'rgba(0,0,0,0.45)'; x.lineWidth = 2; x.stroke();
  }

  // 甕の口の縁：丸みのある釉薬の焼き物。少しずつ角度を変えて陰影を付ける
  function lipShade(a, t) {
    // t: 0=内側の縁, 1=外側の縁。断面の法線
    const ang = (t - 0.45) * 2.4;
    const nr = Math.sin(ang), ny = -Math.cos(ang);
    const nx = Math.cos(a) * nr, nz = Math.sin(a) * nr;
    const Lx = -0.55, Ly = -0.62, Lz = -0.56;
    const ll = Math.hypot(Lx, Ly, Lz);
    const ndl = Math.max(0, (nx * Lx + ny * Ly + nz * Lz) / ll);
    const Vx = 0, Vy = -Math.sin(TH), Vz = -Math.cos(TH);
    let Hx = Lx / ll + Vx, Hy = Ly / ll + Vy, Hz = Lz / ll + Vz; const hl = Math.hypot(Hx, Hy, Hz);
    const nh = Math.max(0, (nx * Hx + ny * Hy + nz * Hz) / hl);
    // 奥の窓の映り込み（上を向いた面ほど）
    const sky = Math.max(0, -ny) * Math.max(0, Math.sin(a));
    return [ndl, Math.pow(nh, 14), sky];
  }
  // 縁の模様と陰影を（角度, 断面）の帯に1画素ずつ計算しておく。四角ごとに貼るのでモザイクにならない
  let lipTex = null;
  const LIP_NA = 1440, LIP_NT = 40;
  function lipTexture() {
    if (lipTex) return lipTex;
    const c = F.canvas(LIP_NA + 1, LIP_NT), cx = c.getContext('2d');
    const img = cx.createImageData(LIP_NA + 1, LIP_NT), d8 = img.data;
    for (let q = 0; q < LIP_NT; q++) {
      const t = q / (LIP_NT - 1);
      const inner = 1 - F.smooth(F.clamp((t - 0.4) / 0.25, 0, 1));
      for (let p = 0; p <= LIP_NA; p++) {
        const a = p / LIP_NA * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const sh = lipShade(a, t), dd = sh[0], s = sh[1], sky = sh[2];
        // 焦げ茶の釉薬（むら）、ところどころに藍がこびりつく
        const stain = F.fbm(ca * 4 + 10, sa * 4 + t * 1.5, 4);
        const glz = F.fbm(ca * 9 + 3, sa * 9 + t * 3, 3);
        const fine = F.noise2(ca * 60 + t * 7, sa * 60 - t * 5);
        let r = 26 + 46 * dd + 12 * glz + 4 * fine, gg = 19 + 32 * dd + 8 * glz + 3 * fine, bb = 14 + 22 * dd + 6 * glz + 2 * fine;
        let k2 = F.clamp((stain - 0.52) / 0.14, 0, 1); k2 = k2 * k2 * (3 - 2 * k2) * inner;
        if (k2 > 0) { r = F.lerp(r, 17 + 6 * dd, k2); gg = F.lerp(gg, 23 + 8 * dd, k2); bb = F.lerp(bb, 44 + 14 * dd, k2); }
        r += 120 * s + 30 * sky; gg += 108 * s + 28 * sky; bb += 92 * s + 26 * sky;
        const o = (q * (LIP_NA + 1) + p) * 4;
        d8[o] = r > 255 ? 255 : r; d8[o + 1] = gg > 255 ? 255 : gg; d8[o + 2] = bb > 255 ? 255 : bb; d8[o + 3] = 255;
      }
    }
    cx.putImageData(img, 0, 0);
    lipTex = c;
    return c;
  }

  function drawLip(x, g, frontOnly) {
    const R = g.R, n = 240, bands = 14;
    const h = (t) => g.lipTop * Math.pow(Math.sin(Math.PI * F.clamp((t + 0.08) / 1.08, 0, 1)), 0.7);
    const tex = lipTexture();
    const pat = (window.DOMMatrix && x.createPattern) ? x.createPattern(tex, 'no-repeat') : null;
    const du = LIP_NA / n, dv = (LIP_NT - 1) / bands, M = pat && pat.setTransform ? new DOMMatrix() : null;
    const A = [0, 0], B = [0, 0], E = [0, 0], D = [0, 0];
    for (let b = 0; b < bands; b++) {
      const t0 = b / bands, t1 = (b + 1) / bands;
      const r0 = F.lerp(R, g.lipOut, t0), r1 = F.lerp(R, g.lipOut, t1);
      const y0 = h(t0), y1 = h(t1);
      for (let k = 0; k < n; k++) {
        const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2;
        if (frontOnly && Math.sin((a0 + a1) / 2) > 0.02) continue;
        g.proj(Math.cos(a0) * r0, y0, Math.sin(a0) * r0, P); A[0] = P[0]; A[1] = P[1];
        g.proj(Math.cos(a1) * r0, y0, Math.sin(a1) * r0, P); B[0] = P[0]; B[1] = P[1];
        g.proj(Math.cos(a1) * r1, y1, Math.sin(a1) * r1, P); E[0] = P[0]; E[1] = P[1];
        g.proj(Math.cos(a0) * r1, y1, Math.sin(a0) * r1, P); D[0] = P[0]; D[1] = P[1];
        const cx = (A[0] + B[0] + E[0] + D[0]) * 0.25, cy = (A[1] + B[1] + E[1] + D[1]) * 0.25;
        if (M) {
          const ux = (B[0] - A[0] + E[0] - D[0]) * 0.5 / du, uy = (B[1] - A[1] + E[1] - D[1]) * 0.5 / du;
          const vx = (D[0] - A[0] + E[0] - B[0]) * 0.5 / dv, vy = (D[1] - A[1] + E[1] - B[1]) * 0.5 / dv;
          const tx = (k + 0.5) * du + 0.5, ty = (b + 0.5) * dv + 0.5;
          M.a = ux; M.b = uy; M.c = vx; M.d = vy; M.e = cx - (ux * tx + vx * ty); M.f = cy - (uy * tx + vy * ty);
          pat.setTransform(M);
          x.fillStyle = pat;
        } else {
          const sh = lipShade((a0 + a1) / 2, (t0 + t1) / 2);
          x.fillStyle = F.rgb(26 + 46 * sh[0] + 120 * sh[1] + 30 * sh[2], 19 + 32 * sh[0] + 108 * sh[1] + 28 * sh[2], 14 + 22 * sh[0] + 92 * sh[1] + 26 * sh[2]);
        }
        // 四隅を少し外へ広げてすき間（細い筋）を防ぐ
        x.beginPath();
        growTo(x, cx, cy, A, true); growTo(x, cx, cy, B); growTo(x, cx, cy, E); growTo(x, cx, cy, D);
        x.closePath(); x.fill();
      }
    }
    // 内側の縁の暗い線と、外側の土との境目
    x.strokeStyle = 'rgba(0,0,0,0.5)'; x.lineWidth = 1.2;
    x.beginPath(); ringPath(x, g, R, 0.005 * R, 160); x.stroke();
    x.strokeStyle = 'rgba(0,0,0,0.3)'; x.lineWidth = 1.6;
    x.beginPath(); ringPath(x, g, g.lipOut, 0, 160); x.stroke();
  }
  function growTo(x, cx, cy, Pt, first) {
    const dx = Pt[0] - cx, dy = Pt[1] - cy, l = 0.6 / (Math.sqrt(dx * dx + dy * dy) + 1e-6);
    if (first) x.moveTo(Pt[0] + dx * l, Pt[1] + dy * l); else x.lineTo(Pt[0] + dx * l, Pt[1] + dy * l);
  }

  // 布より手前に来る縁。形だけ描いて、色は仕上がった背景（光の筋・周辺減光込み）から写す
  // 必要な帯の高さだけのキャンバスに描く（全画面の大きさを作らない）
  WS.buildFrontLip = function (g, dpr, bg) {
    g.proj(0, 0, -g.lipOut, P);
    const y0 = Math.floor((g.cy - 8) * dpr) / dpr, y1 = P[1] + 4;
    const out = F.canvas(g.W * dpr, (y1 - y0) * dpr), o = out.getContext('2d');
    o.setTransform(dpr, 0, 0, dpr, 0, -y0 * dpr);
    drawLip(o, g, true);
    if (bg) {
      o.setTransform(1, 0, 0, 1, 0, 0);
      o.globalCompositeOperation = 'source-in';
      o.drawImage(bg, 0, Math.round(y0 * dpr), out.width, out.height, 0, 0, out.width, out.height);
      o.globalCompositeOperation = 'source-over';
    }
    out.y0 = y0; out.h = out.height / dpr; out.w = out.width / dpr;
    return out;
  };

  // ---------------------------------------------------------------- 液面テクスチャ
  WS.buildLiquid = function (g, dpr) {
    const R = g.R;
    const N = 300;
    const img = F.canvas(N, N), ix = img.getContext('2d');
    const data = ix.createImageData(N, N), d = data.data;
    for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
      const u = px / (N - 1) * 2 - 1, v = py / (N - 1) * 2 - 1;
      const rr = Math.hypot(u, v);
      const n1 = F.fbm(u * 2.1 + 3, v * 2.1 - 1, 4);
      const n2 = F.fbm(u * 4.3 - 7, v * 4.3 + 2, 3);
      const ridge = 1 - Math.abs(2 * F.fbm(u * 5.5 + 1.7, v * 5.5 + 9.1, 3) - 1);
      // 基本はほとんど黒に近い、緑がかった茶
      let r = 15, gg = 17, b = 13;
      // 金気（かなけ）の膜：銅色・赤紫・群青が入り混じる
      const film = F.smooth((n2 - 0.35) * 2.2) * (0.35 + 0.65 * F.smooth((rr - 0.35) * 1.6));
      const hue = n1 * 3.2;
      const pal = [[118, 70, 36], [96, 52, 92], [44, 60, 122], [92, 92, 44], [118, 70, 36]];
      const hi = Math.floor(hue) % 4, hf = hue - Math.floor(hue);
      const c0 = pal[hi], c1 = pal[hi + 1];
      const fr = F.lerp(c0[0], c1[0], hf), fg = F.lerp(c0[1], c1[1], hf), fb = F.lerp(c0[2], c1[2], hf);
      // 金属のような膜は、光を映す向き（奥）ほど照って見える
      const sheen = Math.exp(-((u + 0.15) * (u + 0.15) * 1.6 + (v - 0.5) * (v - 0.5) * 5));
      const fk = film * (0.36 + 0.5 * sheen);
      r = F.lerp(r, fr, fk); gg = F.lerp(gg, fg, fk); b = F.lerp(b, fb, fk);
      // 膜のひび
      if (ridge > 0.94) { const k = (ridge - 0.94) * 16; r = F.lerp(r, 9, k * 0.35); gg = F.lerp(gg, 10, k * 0.35); b = F.lerp(b, 11, k * 0.35); }
      // 奥の窓の映り込み
      const ref = Math.exp(-((u + 0.3) * (u + 0.3) * 4 + (v - 0.66) * (v - 0.66) * 26));
      r += 52 * ref; gg += 50 * ref; b += 46 * ref;
      const o = (py * N + px) * 4;
      d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = 255;
    }
    ix.putImageData(data, 0, 0);
    // 楕円に押しつぶして配置
    const rx = R * 1.06, ry = R * 1.06 * g.sin;
    const c = F.canvas(rx * 2 * dpr, ry * 2 * dpr), x = c.getContext('2d');
    x.imageSmoothingEnabled = true;
    x.save(); x.translate(0, c.height); x.scale(1, -1); // 奥(z+)を上に
    x.drawImage(img, 0, 0, c.width, c.height);
    x.restore();
    c.rx = rx; c.ry = ry;
    return c;
  };

  // 藍の華の泡：中は暗く透け、膜の縁に虹色（銅色〜赤紫）の照り、窓の光が細く映る
  WS.buildBubbleSprites = function () {
    const vars = [
      // [中の色, 縁の色(上), 縁の色(下), 照り]
      [[34, 34, 74], [150, 118, 214], [214, 148, 86], 1.0],
      [[40, 30, 70], [190, 110, 176], [226, 162, 92], 0.9],
      [[28, 38, 74], [110, 144, 214], [186, 140, 104], 0.85],
    ];
    return vars.map((v) => {
      const S = 64, c = F.canvas(S, S), x = c.getContext('2d');
      const r = S / 2 - 1, m = S / 2;
      const cs = (a, al) => 'rgba(' + a[0] + ',' + a[1] + ',' + a[2] + ',' + al + ')';
      // 中（下の泡や液がうっすら透ける）
      let gr = x.createRadialGradient(m, m * 1.06, r * 0.1, m, m, r);
      gr.addColorStop(0, cs(v[0], 0.5)); gr.addColorStop(0.72, cs(v[0], 0.62));
      gr.addColorStop(0.9, cs([v[0][0] + 20, v[0][1] + 14, v[0][2] + 30], 0.85)); gr.addColorStop(1, cs(v[0], 0));
      x.fillStyle = gr; x.beginPath(); x.arc(m, m, r, 0, 6.283); x.fill();
      // 膜の縁（上は赤紫〜青、下は銅色）
      const lg = x.createLinearGradient(m - r * 0.7, m - r * 0.7, m + r * 0.7, m + r * 0.7);
      lg.addColorStop(0, cs(v[1], 0.85)); lg.addColorStop(0.55, cs([70, 80, 140], 0.45)); lg.addColorStop(1, cs(v[2], 0.8));
      x.strokeStyle = lg; x.lineWidth = r * 0.09;
      x.beginPath(); x.arc(m, m, r * 0.9, 0, 6.283); x.stroke();
      // 下側に抜けた光（屈折）
      x.strokeStyle = cs(v[2], 0.28); x.lineWidth = r * 0.16; x.lineCap = 'round';
      x.beginPath(); x.arc(m, m, r * 0.7, 0.35, 1.25); x.stroke();
      // 窓の映り込み（細い三日月）とするどい光
      x.strokeStyle = 'rgba(255,246,230,' + (0.5 * v[3]).toFixed(2) + ')'; x.lineWidth = r * 0.1;
      x.beginPath(); x.arc(m, m, r * 0.74, 3.55, 4.35); x.stroke();
      x.fillStyle = 'rgba(255,252,244,' + (0.95 * v[3]).toFixed(2) + ')';
      x.beginPath(); x.ellipse(m - r * 0.36, m - r * 0.44, r * 0.075, r * 0.05, -0.6, 0, 6.283); x.fill();
      return c;
    });
  };
  // 泡の下に広がる細かい泡の層（くっつくと一つの塊に見える）
  WS.buildFoamBase = function () {
    const S = 64, c = F.canvas(S, S), x = c.getContext('2d');
    const gr = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, 'rgba(28,28,62,0.85)'); gr.addColorStop(0.5, 'rgba(46,36,76,0.55)'); gr.addColorStop(0.8, 'rgba(118,84,62,0.16)'); gr.addColorStop(1, 'rgba(40,30,40,0)');
    x.fillStyle = gr; x.fillRect(0, 0, S, S);
    return c;
  };

  WS.buildDustSprite = function () {
    const S = 16, c = F.canvas(S, S), x = c.getContext('2d');
    const gr = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, 'rgba(255,236,200,1)'); gr.addColorStop(1, 'rgba(255,236,200,0)');
    x.fillStyle = gr; x.fillRect(0, 0, S, S);
    return c;
  };

  // ---------------------------------------------------------------- 液面の動き
  WS.makeLiquidState = function (g) {
    const R = g.R, rnd = F.rng(7);
    const foam = [];
    for (let i = 0; i < 330; i++) {
      // 中心ほど大きく密に。小さい泡が大半
      const a = rnd() * 6.283, d = Math.pow(rnd(), 1.1) * 0.27 * R;
      const big = 1 - d / (0.27 * R);
      const r = (0.006 + 0.019 * big * big * Math.pow(rnd(), 1.6) + 0.004 * rnd()) * R;
      const hx = Math.cos(a) * d * 1.1, hz = Math.sin(a) * d * 0.85 - 0.05 * R;
      foam.push({ hx, hz, x: hx, z: hz, vx: 0, vz: 0, r, ph: rnd() * 6.28 });
    }
    // 泡どうしが触れ合うように詰める
    for (let it = 0; it < 80; it++) {
      for (let i = 0; i < foam.length; i++) {
        const a = foam[i];
        a.hx *= 0.995; a.hz = (a.hz + 0.05 * R) * 0.995 - 0.05 * R;
        for (let j = i + 1; j < foam.length; j++) {
          const b = foam[j], dx = b.hx - a.hx, dz = b.hz - a.hz, want = (a.r + b.r) * 0.9;
          const d2 = dx * dx + dz * dz;
          if (d2 < want * want) {
            const d = Math.sqrt(d2) || 0.001, push = (want - d) / d * 0.5;
            const wa = b.r / (a.r + b.r), wb = a.r / (a.r + b.r);
            a.hx -= dx * push * wa; a.hz -= dz * push * wa; b.hx += dx * push * wb; b.hz += dz * push * wb;
          }
        }
      }
    }
    for (const f of foam) {
      f.x = f.hx; f.z = f.hz; f.v = (rnd() * 3) | 0;
      // こんもり盛り上がる（中心ほど高い）
      const dd = Math.hypot(f.hx / 1.1, (f.hz + 0.05 * R) / 0.85) / (0.3 * R);
      f.lift = Math.max(0, 1 - dd * dd) * 0.035 * R;
    }
    // 外側に散った細かい泡
    for (let i = 0; i < 14; i++) {
      const a = rnd() * 6.283, d = (0.32 + rnd() * 0.4) * R;
      const hx = Math.cos(a) * d, hz = Math.sin(a) * d;
      foam.push({ hx, hz, x: hx, z: hz, vx: 0, vz: 0, r: (0.004 + rnd() * 0.006) * R, ph: rnd() * 6.28, v: (rnd() * 3) | 0 });
    }
    return { foam, ripples: [], drops: [], splash: [], pops: [], dust: makeDust(g), t: 0, disturb: 0 };
  };

  function makeDust(g) {
    const rnd = F.rng(99), a = [];
    for (let i = 0; i < 46; i++) a.push({ x: rnd() * g.W, y: rnd() * g.H, vx: (rnd() - 0.5) * 6, vy: (rnd() - 0.3) * 4, s: 0.6 + rnd() * 1.8, ph: rnd() * 6.28 });
    return a;
  }

  WS.addRipple = function (st, x, z, amp, speed, life) {
    if (st.ripples.length > 30) st.ripples.shift();
    st.ripples.push({ x, z, r: 0, v: speed, age: 0, life: life || 1.6, amp });
  };

  WS.addDrop = function (st, x, y, z, vy, r, c) {
    if (st.drops.length > 80) return;
    st.drops.push({ x, y, z, vx: 0, vy: vy || 0, vz: 0, r, c });
  };

  // ev: {onDrip(x,z,big)}
  WS.update = function (st, g, dt, pushers, ev) {
    st.t += dt;
    const R = g.R;
    // 波紋
    for (let i = st.ripples.length - 1; i >= 0; i--) {
      const w = st.ripples[i]; w.age += dt; w.r += w.v * dt; w.v *= Math.exp(-dt * 0.4);
      if (w.age > w.life) st.ripples.splice(i, 1);
    }
    // 泡の動き：ふるさとへ戻ろうとし、布に押される
    let vmax = 0;
    for (const b of st.foam) {
      let ax = (b.hx - b.x) * 1.6, az = (b.hz - b.z) * 1.6;
      for (const p of pushers) {
        const dx = b.x - p.x, dz = b.z - p.z, d2 = dx * dx + dz * dz, rr = p.r * p.r;
        if (d2 < rr) {
          const d = Math.sqrt(d2) || 1, f = (1 - d / p.r) * p.s;
          ax += dx / d * f; az += dz / d * f;
        }
      }
      // ねばりのある液なので、泡の揺れはすぐおさまる
      b.vx = (b.vx + ax * dt) * Math.exp(-dt * 3.2);
      b.vz = (b.vz + az * dt) * Math.exp(-dt * 3.2);
      b.x += b.vx * dt; b.z += b.vz * dt;
      const sp = Math.abs(b.vx) + Math.abs(b.vz); if (sp > vmax) vmax = sp;
      const d = Math.hypot(b.x, b.z), lim = R * 0.95 - b.r;
      if (d > lim) { b.x *= lim / d; b.z *= lim / d; }
    }
    st.foamStill = vmax < R * 0.004 ? (st.foamStill || 0) + dt : 0;
    st.foamV = vmax;
    // しずく
    for (let i = st.drops.length - 1; i >= 0; i--) {
      const p = st.drops[i];
      p.vy += 3.2 * R * 6 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y >= g.surfY) {
        const inside = Math.hypot(p.x, p.z) < R;
        if (inside) {
          WS.addRipple(st, p.x, p.z, 0.5 + p.r / (0.02 * R) * 0.3, R * 0.5, 1.1);
          const n = p.r > 0.012 * R ? 3 : 1;
          for (let k = 0; k < n; k++) {
            const a = Math.random() * 6.283;
            st.splash.push({ x: p.x, y: g.surfY, z: p.z, vx: Math.cos(a) * R * 0.25, vy: -R * (0.6 + Math.random() * 0.6), vz: Math.sin(a) * R * 0.25, r: p.r * 0.35, age: 0 });
          }
          if (ev && ev.onDrip) ev.onDrip(p.x, p.z, p.r / R);
        }
        st.drops.splice(i, 1);
      }
    }
    for (let i = st.splash.length - 1; i >= 0; i--) {
      const p = st.splash[i];
      p.vy += 3.2 * R * 6 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.age += dt;
      if (p.y > g.surfY && p.vy > 0) st.splash.splice(i, 1);
    }
    // 液面に浮く小さな泡がはじける
    for (let i = st.pops.length - 1; i >= 0; i--) {
      const p = st.pops[i]; p.age += dt;
      if (p.age > p.life) { WS.addRipple(st, p.x, p.z, 0.25, R * 0.25, 0.7); st.pops.splice(i, 1); }
    }
    // ちり
    for (const d of st.dust) {
      d.x += (d.vx + Math.sin(st.t * 0.3 + d.ph) * 3) * dt;
      d.y += (d.vy + Math.cos(st.t * 0.23 + d.ph) * 2) * dt;
      if (d.x < -10) d.x = g.W + 10; if (d.x > g.W + 10) d.x = -10;
      if (d.y < -10) d.y = g.H + 10; if (d.y > g.H + 10) d.y = -10;
    }
  };

  WS.addPop = function (st, x, z, r) {
    if (st.pops.length > 40) return;
    st.pops.push({ x, z, r, age: 0, life: 0.4 + Math.random() * 1.4 });
  };

  // 液面（甕の中）を描く。clothCb は液面より後・縁より前に呼ぶ
  // 液面の静かな部分（膜・映り込み）は背景に焼き込む
  WS.bakeLiquid = function (x, g, liqC) {
    const R = g.R;
    x.save();
    x.beginPath(); ringPath(x, g, R * 0.995, g.surfY, 96); x.closePath(); x.clip();
    g.proj(0, g.surfY, 0, P);
    const cx = P[0], cy = P[1], s = P[2];
    x.drawImage(liqC, cx - liqC.rx * s, cy - liqC.ry * s, liqC.rx * 2 * s, liqC.ry * 2 * s);
    x.restore();
  };

  function drawFoam(ctx, g, foam, bubbles, base, ox, oy, lite, show) {
    const R = g.R;
    foam.sort((a, b) => b.z - a.z);
    if (show != null && show < 1) foam = foam.filter((b) => Math.hypot(b.hx, b.hz + 0.05 * R) < show * 0.3 * R || b.r < 0.005 * R);
    if (base) {
      const minR = lite ? 0.016 * R : 0.008 * R;
      for (const b of foam) {
        if (b.r < minR) continue;
        g.proj(b.x, g.surfY, b.z, P);
        const br = b.r * P[2] * 2.2;
        ctx.drawImage(base, P[0] - ox - br, P[1] - oy - br * g.sin * 1.3, br * 2, br * 2 * g.sin * 1.3);
      }
    }
    for (const b of foam) {
      g.proj(b.x, g.surfY - (b.lift || 0), b.z, P);
      const br = b.r * P[2];
      ctx.drawImage(bubbles[b.v], P[0] - ox - br, P[1] - oy - br * 1.45, br * 2, br * 1.8);
    }
  }

  WS.drawLiquid = function (ctx, g, st, bubbles, base, dpr) {
    const bubble = bubbles[0];
    const R = g.R;
    g.proj(0, g.surfY, 0, P);
    const cx = P[0], cy = P[1], s = P[2];
    const busy = st.ripples.length > 0 || st.disturb > 0.01;
    if (busy) {
      ctx.save();
      ctx.beginPath(); ringPath(ctx, g, R * 0.995, g.surfY, 48); ctx.closePath(); ctx.clip();
    }
    // 乱れ（布が入ると膜が割れて暗い液が見える）
    if (st.disturb > 0.01) {
      ctx.fillStyle = 'rgba(8,10,8,' + (0.45 * st.disturb).toFixed(3) + ')';
      ctx.beginPath(); ctx.ellipse(cx, cy, R * 0.8 * s, R * 0.8 * g.sin * s, 0, 0, 6.283); ctx.fill();
    }
    // 波紋
    const lw = Math.max(1, R * 0.006);
    for (const w of st.ripples) {
      const fl = 1 - w.age / w.life, a = w.amp * fl * fl * Math.min(1, w.age * 8);
      if (a <= 0.03) continue;
      g.proj(w.x, g.surfY, w.z, P);
      const rx = w.r * P[2], ry = w.r * g.sin * P[2];
      ctx.lineWidth = lw * 2.2;
      ctx.strokeStyle = 'rgba(0,0,0,' + (0.3 * a).toFixed(3) + ')';
      ctx.beginPath(); ctx.ellipse(P[0], P[1] + lw, rx * 0.99, ry * 0.99, 0, 0, 6.283); ctx.stroke();
      ctx.lineWidth = lw * 1.2;
      ctx.strokeStyle = 'rgba(225,212,190,' + (0.15 * a).toFixed(3) + ')';
      ctx.beginPath(); ctx.ellipse(P[0], P[1] - lw * 0.6, rx, ry, 0, 0, 6.283); ctx.stroke();
    }
    if (busy) ctx.restore();
    // 小さな泡
    for (const p of st.pops) {
      g.proj(p.x, g.surfY, p.z, P);
      const r = p.r * P[2] * Math.min(1, p.age * 6);
      ctx.drawImage(bubble, P[0] - r, P[1] - r * 0.9, r * 2, r * 1.8);
    }
    // 藍の華（泡の集まり）。ほぼ止まっている間は一枚の絵にしておき、泡が少し（0.6px）動いたら描き直す（軽くするため）
    const fc = st.foamCache || (st.foamCache = { c: null, ok: false, px: null, pz: null });
    const foam = st.foam;
    if ((st.foamV || 0) > R * 0.03) {
      fc.ok = false;
      drawFoam(ctx, g, foam, bubbles, base, 0, 0, true, st.show);
    } else {
      const settled = st.foamStill > 0.4;
      let need = !fc.ok || (settled && fc.lite) || fc.show !== st.show;
      if (!need) {
        const tol = 0.6;
        for (let i = 0; i < foam.length; i++) {
          if (Math.abs(foam[i].x - fc.px[i]) > tol || Math.abs(foam[i].z - fc.pz[i]) > tol) { need = true; break; }
        }
      }
      if (need) {
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const b of foam) {
          g.proj(b.x, g.surfY - (b.lift || 0), b.z, P);
          const r = b.r * P[2] * 2.3;
          x0 = Math.min(x0, P[0] - r); x1 = Math.max(x1, P[0] + r); y0 = Math.min(y0, P[1] - r * 1.5); y1 = Math.max(y1, P[1] + r);
        }
        x0 -= 2; y0 -= 2; x1 += 2; y1 += 2;
        const cw = Math.ceil((x1 - x0) * dpr), ch = Math.ceil((y1 - y0) * dpr);
        if (!fc.c) fc.c = F.canvas(cw, ch);
        fc.c.width = cw; fc.c.height = ch;
        const fx = fc.c.getContext('2d');
        fx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawFoam(fx, g, foam, bubbles, base, x0, y0, !settled, st.show); fc.show = st.show;
        if (!fc.px || fc.px.length !== foam.length) { fc.px = new Float32Array(foam.length); fc.pz = new Float32Array(foam.length); }
        // drawFoam は奥から順に並べ替えるので、並べ替えた後の位置を覚える
        for (let i = 0; i < foam.length; i++) { fc.px[i] = foam[i].x; fc.pz[i] = foam[i].z; }
        fc.x = x0; fc.y = y0; fc.w = cw / dpr; fc.h = ch / dpr; fc.ok = true; fc.lite = !settled;
      }
      ctx.drawImage(fc.c, fc.x, fc.y, fc.w, fc.h);
    }
  };

  WS.drawFrontLip = function (ctx, g, frontC) {
    ctx.drawImage(frontC, 0, frontC.y0, frontC.w, frontC.h);
  };

  WS.drawDrops = function (ctx, g, st) {
    const R = g.R;
    for (const p of st.drops) {
      g.proj(p.x, p.y, p.z, P);
      const r = p.r * P[2], stretch = 1 + Math.min(2.2, p.vy / (R * 3));
      ctx.fillStyle = p.c || 'rgba(132,138,64,0.85)';
      ctx.beginPath(); ctx.ellipse(P[0], P[1], r, r * stretch, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(255,250,220,0.75)';
      ctx.beginPath(); ctx.arc(P[0] - r * 0.3, P[1] - r * stretch * 0.3, r * 0.35, 0, 6.283); ctx.fill();
    }
    for (const p of st.splash) {
      g.proj(p.x, p.y, p.z, P);
      const r = Math.max(0.6, p.r * P[2]);
      ctx.fillStyle = 'rgba(120,124,70,0.8)';
      ctx.beginPath(); ctx.arc(P[0], P[1], r, 0, 6.283); ctx.fill();
    }
  };

  WS.drawDust = function (ctx, g, st, sprite) {
    const W = g.W, H = g.H;
    for (const d of st.dust) {
      // 光の帯の中だけ見える
      const u = (d.x - W * 0.85 * (d.y / H)) / W; // 帯の座標
      const inBeam = Math.exp(-Math.pow((u + 0.02) / 0.22, 2));
      const tw = 0.5 + 0.5 * Math.sin(st.t * 1.7 + d.ph * 3);
      const a = inBeam * (0.25 + 0.45 * tw);
      if (a < 0.03) continue;
      ctx.globalAlpha = a;
      const s = d.s * 2.2;
      ctx.drawImage(sprite, d.x - s, d.y - s, s * 2, s * 2);
    }
    ctx.globalAlpha = 1;
  };

  // 竹竿と吊り縄
  WS.drawRod = function (ctx, g, rodY, rodX, clothTop, tilt, noRope) {
    const R = g.R, surfY = g.surfY;
    tilt = tilt || 0;
    const under = rodY > surfY;
    // 縄
    ctx.lineCap = 'round';
    if (!noRope) for (const sx of [-0.72, 0.72]) {
      const xw = rodX + sx * g.rodHalf;
      g.proj(xw, Math.min(rodY + Math.sin(tilt) * sx * g.rodHalf, surfY), 0, P);
      const top = g.beamY;
      const lx = P[0];
      ctx.strokeStyle = '#3a2d1b'; ctx.lineWidth = Math.max(2, R * 0.016);
      ctx.beginPath(); ctx.moveTo(lx, top); ctx.lineTo(P[0], P[1]); ctx.stroke();
      ctx.strokeStyle = 'rgba(190,160,110,0.75)'; ctx.lineWidth = Math.max(1, R * 0.007);
      ctx.beginPath(); ctx.moveTo(lx - 0.5, top); ctx.lineTo(P[0] - 0.5, P[1]); ctx.stroke();
    }
    if (under) return;
    if (tilt) {
      // 傾いた竿：回転して描く
      g.proj(rodX, rodY, 0, P);
      ctx.save(); ctx.translate(P[0], P[1]); ctx.rotate(tilt * 0.95); ctx.translate(-P[0], -P[1]);
      WS.drawRod(ctx, g, rodY, rodX, clothTop, 0, true);
      ctx.restore();
      return;
    }
    g.proj(rodX - g.rodHalf, rodY, 0, P); const x0 = P[0], y0 = P[1], s = P[2];
    g.proj(rodX + g.rodHalf, rodY, 0, P2); const x1 = P2[0];
    const rr = g.rodR * s;
    // 布の折り返し（竿にかけた部分）
    if (clothTop) {
      const a = clothTop.x0, b = clothTop.x1;
      ctx.fillStyle = clothTop.back;
      ctx.beginPath();
      ctx.moveTo(a, y0 - rr * 1.2); ctx.lineTo(b, y0 - rr * 1.2); ctx.lineTo(b, y0 + rr); ctx.lineTo(a, y0 + rr); ctx.closePath();
      ctx.fill();
    }
    // 竹
    const lg = ctx.createLinearGradient(0, y0 - rr, 0, y0 + rr);
    lg.addColorStop(0, '#d9c98f'); lg.addColorStop(0.35, '#b39f5e'); lg.addColorStop(1, '#5d4f26');
    ctx.fillStyle = lg;
    ctx.beginPath(); ctx.moveTo(x0, y0 - rr); ctx.lineTo(x1, y0 - rr); ctx.arc(x1, y0, rr, -Math.PI / 2, Math.PI / 2); ctx.lineTo(x0, y0 + rr); ctx.arc(x0, y0, rr, Math.PI / 2, Math.PI * 1.5); ctx.closePath(); ctx.fill();
    if (clothTop) {
      // 竿にかけて手前に折り返した布
      const a = clothTop.x0, b = clothTop.x1;
      ctx.fillStyle = clothTop.col;
      ctx.beginPath(); ctx.moveTo(a + 1, y0 - rr * 1.12); ctx.lineTo(b - 1, y0 - rr * 1.12);
      ctx.quadraticCurveTo(b + rr * 0.3, y0 - rr * 0.2, b, y0 + rr * 0.9);
      ctx.lineTo(a, y0 + rr * 0.9); ctx.quadraticCurveTo(a - rr * 0.3, y0 - rr * 0.2, a + 1, y0 - rr * 1.12); ctx.closePath(); ctx.fill();
      const sg = ctx.createLinearGradient(0, y0 - rr * 1.12, 0, y0 + rr * 0.9);
      sg.addColorStop(0, 'rgba(255,255,255,0.20)'); sg.addColorStop(0.45, 'rgba(255,255,255,0)'); sg.addColorStop(1, 'rgba(0,0,0,0.28)');
      ctx.fillStyle = sg; ctx.fill();
    }
    // 節
    ctx.strokeStyle = 'rgba(70,55,25,0.8)'; ctx.lineWidth = Math.max(1, rr * 0.25);
    for (const k of [-0.93, 0.9]) {
      g.proj(rodX + k * g.rodHalf, rodY, 0, P);
      ctx.beginPath(); ctx.moveTo(P[0], y0 - rr); ctx.lineTo(P[0], y0 + rr); ctx.stroke();
    }
  };
})(window.F54);
