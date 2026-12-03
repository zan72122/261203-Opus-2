// f54 藍染め — 店の道具：水の手桶と柄杓、撹拌棒、床にこぼれた液、外へ出るお日さま
'use strict';
(function (F) {
  const PR = F.Props = {};
  const P = [0, 0, 0], P2 = [0, 0, 0];

  // 床の上の画面座標 (sx, sy) → 世界の (x, z)
  function floorAt(g, sx, sy) {
    const dy = sy - g.cy;
    const z = -dy * g.F / (g.sin * g.F + dy * g.cos);
    const s = g.F / (g.F + z * g.cos);
    return [(sx - g.cx) / s, z];
  }

  PR.layout = function (g) {
    const W = g.W, H = g.H, R = g.R, land = W > H;
    const L = {};
    // 手桶：左下の床の上
    let [bx, bz] = floorAt(g, W * (land ? 0.12 : 0.17), H * (land ? 0.86 : 0.9));
    const rB = 0.34 * R, d = Math.hypot(bx, bz), need = g.collar + rB + 0.08 * R;
    if (d < need) { bx *= need / d; bz *= need / d; }
    L.bx = bx; L.bz = bz; L.rB = rB; L.hB = 0.4 * R;
    g.proj(bx, -L.hB, bz, P); L.bTop = [P[0], P[1], P[2]];
    g.proj(bx, 0, bz, P); L.bBot = [P[0], P[1], P[2]];
    // 筧（かけい）の口：手桶の真上
    g.proj(bx + rB * 0.25, -L.hB - 0.75 * R, bz, P); L.spout = [P[0], P[1]];
    // 撹拌棒：床に置いた位置（横向きはもとの背景と同じ。縦向きは画面の右下に見えるように）
    if (land) {
      L.stick0 = [0.95 * R, -0.03 * R, -1.55 * R];
      L.stick1 = [1.55 * R, -0.03 * R, -3.8 * R];
    } else {
      const [ax, az] = floorAt(g, W * 0.8, H * 0.865), [ex, ez] = floorAt(g, W * 0.99, H * 1.02);
      L.stick0 = [ax, -0.03 * R, az];
      L.stick1 = [ex, -0.03 * R, ez];
    }
    // お日さま（外へ出るしるし）：窓の光がさしてくる左上
    L.sun = { x: Math.max(52, W * 0.07), y: Math.max(52, H * 0.085), r: Math.max(26, Math.min(W, H) * 0.045) };
    return L;
  };

  PR.make = function () {
    return {
      level: 1, ladle: 0, throwT: -1, shots: [], spray: [], puddles: [], wipes: [],
      stick: { mode: 'floor', t: 0, tip: null, end: null, from: null }, trickle: 0,
    };
  };

  // ---------------------------------------------------------------- 手桶
  PR.hitBucket = function (L, x, y) {
    const t = L.bTop, b = L.bBot, rx = L.rB * t[2] * 1.35;
    return x > t[0] - rx && x < t[0] + rx && y > t[1] - rx * 0.9 && y < b[1] + rx * 0.4;
  };

  // 水を投げる。to=[x,y] 画面。届いたら onHit(x,y,amt)
  PR.throwWater = function (st, L, to, onHit) {
    if (st.throwT >= 0 && st.throwT < 0.25) return false;
    const amt = st.level > 0.12 ? 1 : 0.15;
    st.level = Math.max(0, st.level - (amt > 0.5 ? 0.2 : 0));
    st.throwT = 0;
    const fx = L.bTop[0] + L.rB * L.bTop[2] * 0.3, fy = L.bTop[1] - L.rB * 0.3;
    const dist = Math.hypot(to[0] - fx, to[1] - fy), dur = 0.32 + dist / 2600;
    st.shots.push({ fx, fy, tx: to[0], ty: to[1], t: 0, dur, h: 60 + dist * 0.35, amt, onHit, done: false });
    return amt > 0.5;
  };

  PR.splashAt = function (st, x, y, n, sc) {
    for (let k = 0; k < n; k++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, sp = (80 + Math.random() * 260) * (sc || 1);
      st.spray.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 1.5 + Math.random() * 3 * (sc || 1), age: 0, life: 0.5 + Math.random() * 0.5 });
    }
  };

  // ---------------------------------------------------------------- こぼれた液
  PR.spill = function (st, g, n, big) {
    const R = g.R;
    for (let k = 0; k < n; k++) {
      const a = Math.PI + 0.35 + Math.random() * (Math.PI - 0.7); // 手前側（z<0）
      const d = g.collar + (0.08 + Math.random() * 0.3) * R;
      st.puddles.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: (0.12 + Math.random() * 0.12) * R * (big ? 1.4 : 1), amt: 1, age: 0, seed: Math.random() * 100, grow: 0 });
    }
    if (st.puddles.length > 9) st.puddles.splice(0, st.puddles.length - 9);
  };
  PR.hitPuddle = function (st, g, x, y) {
    for (const p of st.puddles) {
      g.proj(p.x, 0, p.z, P);
      const rx = p.r * P[2] * 1.25, ry = rx * g.sin * 1.4 + 14;
      if (((x - P[0]) / (rx + 14)) ** 2 + ((y - P[1]) / ry) ** 2 < 1) return p;
    }
    return null;
  };
  // ふく：dist だけ指を動かした
  PR.wipe = function (st, g, p, dist, x, y) {
    g.proj(p.x, 0, p.z, P);
    const rs = p.r * P[2];
    p.amt -= dist / (rs * 7);
    st.wipes.push({ x, y, age: 0 });
    if (st.wipes.length > 30) st.wipes.shift();
    if (p.amt <= 0) {
      st.puddles.splice(st.puddles.indexOf(p), 1);
      return 'clean';
    }
    return 'wipe';
  };

  // ---------------------------------------------------------------- 撹拌棒
  PR.stickHit = function (st, g, L, x, y) {
    const s = st.stick;
    if (s.mode !== 'floor') return false;
    g.proj(L.stick0[0], L.stick0[1], L.stick0[2], P); g.proj(L.stick1[0], L.stick1[1], L.stick1[2], P2);
    // 画面に見えている部分だけ
    const ax = P[0], ay = P[1];
    let bx = P2[0], by = P2[1];
    const t = Math.min(1, (g.H - ay) / Math.max(1, by - ay)); bx = ax + (bx - ax) * t; by = ay + (by - ay) * t;
    const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy || 1;
    const u = F.clamp(((x - ax) * vx + (y - ay) * vy) / l2, 0, 1);
    return Math.hypot(ax + vx * u - x, ay + vy * u - y) < Math.max(30, g.R * 0.1);
  };
  // mode: 'stir'（かき混ぜる）/ 'fish'（落ちた布を拾う）
  PR.stickGo = function (st, mode) { st.stick.mode = mode; st.stick.t = 0; };

  // 棒の先と手元（世界座標）
  function stickPose(st, g, L, time) {
    const s = st.stick, R = g.R, t = s.t;
    const fl0 = L.stick0, fl1 = L.stick1;
    if (s.mode === 'floor') return [fl0, fl1, 0];
    const lift = (a, b, k) => [F.lerp(a[0], b[0], k), F.lerp(a[1], b[1], k), F.lerp(a[2], b[2], k)];
    const hold = [1.25 * R, -2.1 * R, -1.6 * R];
    if (s.mode === 'stir') {
      const go = F.easeInOut(t / 0.5), back = F.easeInOut((t - 2.1) / 0.5);
      const ang = (t - 0.5) * 5.5, cr = 0.42 * R * Math.min(1, Math.max(0, (t - 0.4) * 3));
      const tipIn = [Math.cos(ang) * cr, g.surfY + 0.25 * R, Math.sin(ang) * cr * 0.8];
      let tip = lift(fl0, tipIn, go), end = lift(fl1, [hold[0] + Math.cos(ang) * cr * 0.3, hold[1], hold[2]], go);
      if (t > 2.1) { tip = lift(tipIn, fl0, back); end = lift(end, fl1, back); }
      return [tip, end, Math.min(1, t * 2)];
    }
    // fish
    const tg = s.target || [0, g.surfY, 0];
    const go = F.easeInOut(t / 0.6);
    let tip = lift(fl0, [tg[0], g.surfY + 0.05 * R, tg[2]], go), end = lift(fl1, hold, go);
    if (t > 0.9) {
      // 布を引っかけて、竿の高さまで持ち上げる
      const k = F.easeInOut((t - 0.9) / 1.3);
      tip = lift([tg[0], g.surfY + 0.05 * R, tg[2]], [0, g.rodUp - 0.05 * R, -0.08 * R], k);
      end = lift(hold, [1.4 * R, -3.1 * R, -1.4 * R], k);
    }
    if (t > 2.3) {
      const k = F.easeInOut((t - 2.3) / 0.6);
      tip = lift([0, g.rodUp - 0.05 * R, -0.08 * R], fl0, k); end = lift([1.4 * R, -3.1 * R, -1.4 * R], fl1, k);
    }
    return [tip, end, 1];
  }
  PR.stickTip = function (st, g, L) { return stickPose(st, g, L, 0)[0]; };

  // ---------------------------------------------------------------- 更新
  PR.update = function (st, g, L, dt) {
    st.level = Math.min(1, st.level + dt * 0.05); // 筧から少しずつたまる
    st.trickle += dt;
    if (st.throwT >= 0) { st.throwT += dt; if (st.throwT > 0.7) st.throwT = -1; }
    for (let i = st.shots.length - 1; i >= 0; i--) {
      const s = st.shots[i]; s.t += dt;
      if (!s.done && s.t >= s.dur) {
        s.done = true;
        if (s.amt > 0.5) PR.splashAt(st, s.tx, s.ty, 14, 1); else PR.splashAt(st, s.tx, s.ty, 3, 0.5);
        if (s.onHit) s.onHit(s.tx, s.ty, s.amt);
      }
      if (s.t > s.dur + 0.1) st.shots.splice(i, 1);
    }
    for (let i = st.spray.length - 1; i >= 0; i--) {
      const q = st.spray[i]; q.age += dt; q.vy += 900 * dt; q.x += q.vx * dt; q.y += q.vy * dt;
      if (q.age > q.life) st.spray.splice(i, 1);
    }
    for (const p of st.puddles) { p.age += dt; p.grow = Math.min(1, p.grow + dt * 2.5); }
    for (let i = st.wipes.length - 1; i >= 0; i--) { st.wipes[i].age += dt; if (st.wipes[i].age > 0.6) st.wipes.splice(i, 1); }
    const s = st.stick;
    if (s.mode !== 'floor') {
      s.t += dt;
      if ((s.mode === 'stir' && s.t > 2.6) || (s.mode === 'fish' && s.t > 2.9)) { s.mode = 'floor'; s.t = 0; }
    }
  };

  // ---------------------------------------------------------------- 描く
  const PUD_X = new Float32Array(12), PUD_Y = new Float32Array(12);
  // 床の上のもの（液だまり・手桶）。布より先に
  PR.drawFloor = function (ctx, g, L, st, time) {
    const R = g.R;
    // こぼれた液：はじめ黄緑、空気に触れて青へ
    for (const p of st.puddles) {
      g.proj(p.x, 0, p.z, P);
      const ox = Math.min(1, p.age / 6), a = Math.max(0, Math.min(1, p.amt * 1.4)) * p.grow;
      const rx = p.r * P[2] * (0.6 + 0.4 * p.grow), ry = rx * g.sin * 1.05;
      const rnd = F.rng((p.seed * 1000) | 0);
      // なめらかな水たまり（点の中点を二次曲線でつなぐ）
      const N = 12, XS = PUD_X, YS = PUD_Y;
      for (let k = 0; k < N; k++) {
        const an = k / N * 6.283, w = 0.86 + 0.12 * Math.sin(an * 2 + p.seed) + 0.07 * Math.sin(an * 5 + p.seed * 2.3) + 0.1 * rnd();
        XS[k] = P[0] + Math.cos(an) * rx * w; YS[k] = P[1] + Math.sin(an) * ry * w;
      }
      ctx.beginPath();
      ctx.moveTo((XS[N - 1] + XS[0]) / 2, (YS[N - 1] + YS[0]) / 2);
      for (let k = 0; k < N; k++) { const n = (k + 1) % N; ctx.quadraticCurveTo(XS[k], YS[k], (XS[k] + XS[n]) / 2, (YS[k] + YS[n]) / 2); }
      ctx.closePath();
      const c = [F.lerp(110, 26, ox), F.lerp(118, 46, ox), F.lerp(52, 96, ox)];
      ctx.fillStyle = F.rgba(c[0], c[1], c[2], 0.78 * a); ctx.fill();
      ctx.fillStyle = 'rgba(255,240,210,' + (0.16 * a).toFixed(3) + ')';
      ctx.beginPath(); ctx.ellipse(P[0] - rx * 0.25, P[1] - ry * 0.3, rx * 0.35, ry * 0.18, -0.2, 0, 6.283); ctx.fill();
    }
    // 筧と水の筋
    const t = L.bTop, b = L.bBot, s = t[2], rx = L.rB * s, ry = rx * g.sin;
    {
      const sx = L.spout[0], sy = L.spout[1], pw = Math.max(6, R * 0.05 * s);
      const lg = ctx.createLinearGradient(0, sy - pw, 0, sy + pw);
      lg.addColorStop(0, '#9c9558'); lg.addColorStop(0.5, '#6d6a35'); lg.addColorStop(1, '#3c3a1c');
      ctx.fillStyle = lg; ctx.fillRect(-10, sy - pw / 2, sx + 10, pw);
      ctx.fillStyle = '#2e2c15'; ctx.beginPath(); ctx.ellipse(sx, sy, pw * 0.25, pw / 2, 0, 0, 6.283); ctx.fill();
      // 細い水の筋
      const wy = t[1] + ry * 0.2 - (1 - st.level) * 0;
      ctx.strokeStyle = 'rgba(200,225,235,0.55)'; ctx.lineWidth = Math.max(1.5, pw * 0.18);
      ctx.beginPath(); ctx.moveTo(sx, sy + pw * 0.2);
      ctx.quadraticCurveTo(sx + 2 + Math.sin(time * 9) * 1.2, (sy + wy) / 2, sx + 1, wy); ctx.stroke();
    }
    // 手桶：木の桶（奥の縁 → 水 → 胴 → 手前の縁）
    const cx = t[0];
    ctx.fillStyle = '#3a2a1a';
    ctx.beginPath(); ctx.ellipse(cx, t[1], rx, ry, 0, 0, 6.283); ctx.fill();
    // 水
    const wl = st.level, wy = F.lerp(b[1] - ry * 0.4, t[1] + ry * 0.12, 0.15 + 0.85 * wl);
    if (wl > 0.02) {
      ctx.save(); ctx.beginPath(); ctx.ellipse(cx, t[1], rx * 0.93, ry * 0.93, 0, 0, 6.283); ctx.clip();
      const wg = ctx.createLinearGradient(0, wy - ry, 0, wy + ry);
      wg.addColorStop(0, '#9fb9bf'); wg.addColorStop(1, '#4f6e78');
      ctx.fillStyle = wg; ctx.beginPath(); ctx.ellipse(cx, wy, rx * 0.93, ry * 0.9, 0, 0, 6.283); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.2;
      const rp = (time * 0.8) % 1;
      ctx.beginPath(); ctx.ellipse(cx + rx * 0.2, wy, rx * 0.5 * rp, ry * 0.5 * rp, 0, 0, 6.283); ctx.globalAlpha = 1 - rp; ctx.stroke(); ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(255,250,235,0.35)'; ctx.beginPath(); ctx.ellipse(cx - rx * 0.35, wy - ry * 0.3, rx * 0.25, ry * 0.12, 0, 0, 6.283); ctx.fill();
      ctx.restore();
    }
    // 胴
    const bg = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
    bg.addColorStop(0, '#5a4128'); bg.addColorStop(0.35, '#8a6942'); bg.addColorStop(0.7, '#6d5134'); bg.addColorStop(1, '#3b2a18');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.moveTo(cx - rx, t[1]); ctx.lineTo(cx - rx * 0.92, b[1]);
    ctx.ellipse(cx, b[1], rx * 0.92, ry * 0.92, 0, Math.PI, 0, true);
    ctx.lineTo(cx + rx, t[1]); ctx.ellipse(cx, t[1], rx, ry, 0, 0, Math.PI, false); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(30,20,10,0.45)'; ctx.lineWidth = 1;
    for (let k = 1; k < 9; k++) {
      const a = Math.PI * k / 9, x0 = cx - Math.cos(a) * rx, x1 = cx - Math.cos(a) * rx * 0.92;
      ctx.beginPath(); ctx.moveTo(x0, t[1] + Math.sin(a) * ry); ctx.lineTo(x1, b[1] + Math.sin(a) * ry * 0.92); ctx.stroke();
    }
    // たが（竹の輪）
    for (const f of [0.22, 0.78]) {
      const yy = F.lerp(t[1], b[1], f), rr = F.lerp(rx, rx * 0.92, f);
      ctx.strokeStyle = '#2f3a1e'; ctx.lineWidth = Math.max(3, R * 0.022 * s);
      ctx.beginPath(); ctx.ellipse(cx, yy, rr, ry * rr / rx, 0, 0.05, Math.PI - 0.05); ctx.stroke();
      ctx.strokeStyle = 'rgba(170,180,110,0.5)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(cx, yy - 1.5, rr, ry * rr / rx, 0, 0.3, Math.PI - 0.3); ctx.stroke();
    }
    ctx.strokeStyle = '#a07e52'; ctx.lineWidth = Math.max(2, R * 0.014 * s);
    ctx.beginPath(); ctx.ellipse(cx, t[1], rx, ry, 0, 0, Math.PI); ctx.stroke();
    // 柄杓
    let ang = -0.95, lift = 0;
    if (st.throwT >= 0) { const k = st.throwT / 0.35; ang = -0.95 - Math.sin(Math.min(1, k) * Math.PI) * 0.9; lift = Math.sin(Math.min(1, k) * Math.PI) * ry * 2.2; }
    const hx = cx + rx * 0.15, hy = t[1] - lift + ry * 0.1, hl = rx * 1.9;
    const ex = hx + Math.cos(ang) * hl * -1 * -1, ey = hy + Math.sin(ang) * hl;
    ctx.strokeStyle = '#c9b07a'; ctx.lineWidth = Math.max(3, rx * 0.08); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.fillStyle = '#b89b62';
    ctx.beginPath(); ctx.ellipse(hx - rx * 0.12, hy + ry * 0.05, rx * 0.2, rx * 0.12, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#6b5232'; ctx.beginPath(); ctx.ellipse(hx - rx * 0.12, hy - rx * 0.03, rx * 0.17, rx * 0.06, 0, 0, 6.283); ctx.fill();
  };

  // 撹拌棒（布や甕のふちより手前に描く）
  PR.drawStick = function (ctx, g, L, st, time) {
    const [tip, end, k] = stickPose(st, g, L, time);
    g.proj(tip[0], Math.min(tip[1], st.stick.mode === 'floor' ? tip[1] : g.surfY), tip[2], P);
    g.proj(end[0], end[1], end[2], P2);
    const R = g.R, w0 = 0.045 * R * P[2], w1 = 0.04 * R * P2[2];
    const ang = Math.atan2(P2[1] - P[1], P2[0] - P[0]), len = Math.hypot(P2[0] - P[0], P2[1] - P[1]);
    ctx.save(); ctx.translate(P[0], P[1]); ctx.rotate(ang);
    if (st.stick.mode === 'floor') {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.ellipse(len / 2 + 6, w0 * 0.9, len / 2, w0 * 0.9, 0, 0, 6.283); ctx.fill();
    }
    const sg = ctx.createLinearGradient(0, -w0, 0, w0);
    sg.addColorStop(0, '#9b8560'); sg.addColorStop(0.45, '#6e5a3c'); sg.addColorStop(1, '#2c2216');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.moveTo(0, -w0); ctx.lineTo(len, -w1); ctx.lineTo(len, w1); ctx.lineTo(0, w0); ctx.closePath(); ctx.fill();
    const dg = ctx.createLinearGradient(0, 0, Math.min(len, R * 1.2), 0);
    dg.addColorStop(0, 'rgba(18,28,58,0.95)'); dg.addColorStop(0.8, 'rgba(22,34,66,0.8)'); dg.addColorStop(1, 'rgba(22,34,66,0)');
    ctx.fillStyle = dg; ctx.fill();
    ctx.restore();
  };

  // 水しぶき・ふいた跡・お日さま
  PR.drawFx = function (ctx, g, L, st, time) {
    for (const s of st.shots) {
      if (s.done) continue;
      const k = s.t / s.dur, n = s.amt > 0.5 ? 9 : 3;
      for (let m = 0; m < n; m++) {
        const kk = Math.max(0, k - m * 0.035);
        const x = F.lerp(s.fx, s.tx, kk), y = F.lerp(s.fy, s.ty, kk) - Math.sin(kk * Math.PI) * s.h;
        const r = (s.amt > 0.5 ? 7 : 3) * (1 - m / n * 0.6);
        ctx.fillStyle = 'rgba(205,228,238,' + (0.8 - m * 0.06).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
      }
    }
    for (const q of st.spray) {
      const a = 1 - q.age / q.life;
      ctx.fillStyle = 'rgba(215,235,245,' + (0.8 * a).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, 6.283); ctx.fill();
    }
    // ぞうきん（ふいている指の下）
    if (st.wipes.length) {
      const w = st.wipes[st.wipes.length - 1];
      if (w.age < 0.25) {
        const s = Math.max(22, g.R * 0.1);
        ctx.save(); ctx.translate(w.x, w.y); ctx.rotate(Math.sin(time * 14) * 0.25);
        ctx.fillStyle = '#e9e2cf'; ctx.strokeStyle = 'rgba(120,110,90,0.6)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(-s, -s * 0.6); ctx.quadraticCurveTo(0, -s * 0.8, s, -s * 0.55); ctx.lineTo(s * 0.9, s * 0.6); ctx.quadraticCurveTo(0, s * 0.75, -s * 0.95, s * 0.55); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(40,60,110,0.35)'; ctx.beginPath(); ctx.ellipse(0, s * 0.3, s * 0.6, s * 0.25, 0, 0, 6.283); ctx.fill();
        ctx.restore();
      }
    }
  };

  // お日さま（外の光）。a=見えやすさ、pulse=促す
  PR.drawSun = function (ctx, L, a, pulse, time) {
    const s = L.sun, r = s.r * (1 + 0.08 * pulse * Math.sin(time * 4));
    ctx.save();
    ctx.globalAlpha = a;
    const gr = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 2.4);
    gr.addColorStop(0, 'rgba(255,236,170,0.55)'); gr.addColorStop(0.4, 'rgba(255,214,140,0.18)'); gr.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(s.x, s.y, r * 2.4, 0, 6.283); ctx.fill();
    ctx.strokeStyle = 'rgba(255,226,150,0.85)'; ctx.lineWidth = Math.max(2, r * 0.09); ctx.lineCap = 'round';
    for (let k = 0; k < 8; k++) {
      const an = k * Math.PI / 4 + time * 0.3;
      ctx.beginPath(); ctx.moveTo(s.x + Math.cos(an) * r * 0.78, s.y + Math.sin(an) * r * 0.78); ctx.lineTo(s.x + Math.cos(an) * r * 1.12, s.y + Math.sin(an) * r * 1.12); ctx.stroke();
    }
    const cg = ctx.createRadialGradient(s.x - r * 0.15, s.y - r * 0.15, 0, s.x, s.y, r * 0.6);
    cg.addColorStop(0, '#fff6d8'); cg.addColorStop(1, '#f6c766');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(s.x, s.y, r * 0.58, 0, 6.283); ctx.fill();
    ctx.restore();
  };
  PR.hitSun = function (L, x, y) { const s = L.sun; return Math.hypot(x - s.x, y - s.y) < s.r * 1.6; };
})(window.F54);
