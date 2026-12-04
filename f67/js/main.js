/* 影絵劇場 f67 — 本体（光と影の計算・描画・入力・進行） */
(function () {
  'use strict';
  var F = window.F67, C = F.C, M = F.M;

  var canvas = document.getElementById('stage');
  var ctx = canvas.getContext('2d', { alpha: false });
  var W = 0, H = 0, cssW = 0, cssH = 0, pxScale = 1;
  var view = { f: 1, cx: 0, cy: 0 };
  var albedo, light, lctx, LW = 1, LH = 1, LBS = 0.5, scr, sctx, pingA, pingB, pactx, pbctx, SCR = 600;
  var Ytb = 0;
  var QUAL = [2.6e6, 1.9e6, 1.35e6, 0.95e6], qLevel = 0;
  var scene = F.buildScene();
  var S = {
    t: 0, phase: 'intro', exploreT: 0, revealT: -1, tp: -1, closeT: 0, house: 1, lampI: 0,
    doorWant: false, idleT: 0, everTouched: false, releasedT: 99, fade: 1
  };
  var lamp = { x: C.START.x, z: C.START.z, vx: 0, vz: 0, tx: C.START.x, tz: C.START.z, bx: C.START.x, wa: 0, wv: 0, loose: 0, flick: 1 };
  var pointer = { active: false, id: -1, px: 0, py: 0, rel: null };
  var P = F.play;
  // 人形は奥行き（z）を動かせる。動かした時は st.z を使う
  function zOf(o) { return o.st.z || o.z; }
  var ripples = [], motes = [];
  var KEXP = 6.2, WARM = [1.0, 0.87, 0.68];
  var STOPS = [0, 0.15, 0.3, 0.45, 0.6, 0.8, 1.0, 1.3, 1.7, 2.2, 3.0, 4.2, 6.0];

  // ------------------------------------------------------------ 視点
  function vA(z) { return view.f / (C.CAM.z - z); }
  function vPt(x, y, z) {
    var a = vA(z);
    return [view.cx + a * (x - C.CAM.x), view.cy - a * (y - C.CAM.y)];
  }
  function vMat(z, s) {
    var a = vA(z);
    return [s * a, 0, 0, -s * a, s * (view.cx - a * C.CAM.x), s * (view.cy + a * C.CAM.y)];
  }
  function physOf(o) { var k = 1 / o.Ms; return [k, 0, 0, k, 0, C.LY * (1 - k)]; }

  function layout() {
    cssW = Math.max(1, window.innerWidth);
    cssH = Math.max(1, window.innerHeight);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    pxScale = Math.max(0.5, Math.min(dpr, Math.sqrt(QUAL[qLevel] / (cssW * cssH))));
    W = Math.round(cssW * pxScale);
    H = Math.round(cssH * pxScale);
    canvas.width = W;
    canvas.height = H;
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    var rx0 = -0.37, rx1 = 0.37, ry0 = -0.19, ry1 = 0.455;
    var f = Math.min(W / (rx1 - rx0), H / (ry1 - ry0));
    view.f = f;
    view.cx = W / 2 - (f * (rx0 + rx1)) / 2;
    view.cy = H / 2 - (f * (ry0 + ry1)) / 2;
    F.free(albedo); F.free(light); F.free(pingA); F.free(pingB);
    if (P.layout && coreReady) P.layout();
    albedo = F.canvas(W, H);
    F.drawStage(albedo.getContext('2d'), view, W, H);
    LW = Math.ceil(W * LBS);
    LH = Math.ceil(H * LBS);
    light = F.canvas(LW, LH);
    lctx = light.getContext('2d');
    scr = scr || F.canvas(SCR, SCR);
    sctx = scr.getContext('2d');
    pingA = F.canvas(Math.ceil(LW / 2) + 12, Math.ceil(LH / 2) + 12);
    pingB = F.canvas(Math.ceil(LW / 2) + 12, Math.ceil(LH / 2) + 12);
    pactx = pingA.getContext('2d');
    pbctx = pingB.getContext('2d');
    Ytb = vPt(0, C.TABLE_Y, 0)[1];
    buildSprites();
  }

  // ------------------------------------------------------------ 光
  function tone(E) {
    return [1 - Math.exp(-KEXP * E * WARM[0]), 1 - Math.exp(-KEXP * E * WARM[1]), 1 - Math.exp(-KEXP * E * WARM[2])];
  }
  function toneCss(E) { var c = tone(E); return F.rgb(c[0], c[1], c[2]); }

  // which: 0=全部, 1=静止した部品だけ（スプライト用）, 2=動く部品だけ
  function drawParts(g, o, T, mode, paperCss, traceCss, which) {
    var parts = o.parts, st = o.st, clipped = false;
    which = which || 0;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], live = !!(p.dyn || p.live);
      if ((which === 1 && live) || (which === 2 && !live)) continue;
      if (p.clip && !clipped && o.clipPath) {
        g.save();
        M.set(g, T);
        g.clip(o.clipPath, 'evenodd');
        clipped = true;
      } else if (!p.clip && clipped) {
        g.restore();
        clipped = false;
      }
      var sh = p.dyn ? p.dyn(st) : p.sh;
      var useXf = p.xf && !(which === 1 && o.spriteXf);
      M.set(g, useXf ? M.mul(T, p.xf(st)) : T);
      if (mode === 0) g.fillStyle = p.kind === 'paper' ? '#000' : p.tcss;
      else g.fillStyle = p.kind === 'paper' ? paperCss : p.kind === 'trace' ? traceCss : p.vcss;
      g.fill(sh.path());
    }
    if (clipped) g.restore();
  }

  // 静止した切り絵は、影用（透過率の画像・解像度の段違い）と見た目用をビットマップにしておく
  function buildSprites() {
    var a0L = vA(0) * LBS;
    for (var i = 0; i < scene.length; i++) {
      var o = scene[i];
      if (!o.sprite) continue;
      if (o.ssprite) for (var q0 = 0; q0 < o.ssprite.length; q0++) F.free(o.ssprite[q0].c);
      if (o.vsprite) F.free(o.vsprite.c);
      var bb = o.bb, spx = a0L * 1.7 * 1.15, lv = [];
      while (lv.length < 7) {
        var w = Math.ceil((bb[2] - bb[0]) * spx) + 4, h = Math.ceil((bb[3] - bb[1]) * spx) + 4;
        if (w > 2400 || h > 2400) { spx *= 0.5; continue; }
        var c = F.canvas(w, h), g = c.getContext('2d');
        g.fillStyle = '#fff';
        g.fillRect(0, 0, w, h);
        drawParts(g, o, [spx, 0, 0, -spx, 2 - bb[0] * spx, 2 + bb[3] * spx], 0, null, null, 1);
        lv.push({ c: c, spx: spx, inv: [1 / spx, 0, 0, -1 / spx, bb[0] - 2 / spx, bb[3] + 2 / spx] });
        if (w < 24 || h < 24) break;
        spx *= 0.5;
      }
      o.ssprite = lv;
      // 見た目用
      var Tv = M.mul(vMat(o.z, 1), M.mul(physOf(o), o.st.m));
      var minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
      for (var k = 0; k < 4; k++) {
        var q = M.ap(Tv, k & 1 ? bb[2] : bb[0], k & 2 ? bb[3] : bb[1]);
        minx = Math.min(minx, q[0]); maxx = Math.max(maxx, q[0]); miny = Math.min(miny, q[1]); maxy = Math.max(maxy, q[1]);
      }
      var tb = vPt(0, C.TABLE_Y - 0.01, o.z + 0.03)[1];
      maxy = Math.max(maxy, tb);
      if (o.rail) { var r0 = vPt(-1.75 / o.Ms - 0.04, C.TABLE_Y, o.z)[0], r1 = vPt(1.75 / o.Ms + 0.04, C.TABLE_Y, o.z)[0]; minx = Math.min(minx, r0); maxx = Math.max(maxx, r1); }
      minx = Math.floor(minx - 6); miny = Math.floor(miny - 6); maxx = Math.ceil(maxx + 6); maxy = Math.ceil(maxy + 6);
      var vc = F.canvas(maxx - minx, maxy - miny), vg = vc.getContext('2d');
      vg.translate(-minx, -miny);
      drawObjView(vg, o, 1, [1, 0, 0, 1, -minx, -miny], 1, 1.0);
      o.vsprite = { c: vc, x: minx, y: miny };
    }
  }

  // 切り絵1枚ぶんの影を、ボケ量に応じた低解像度で描いて光バッファに乗算する
  function shadowObj(o) {
    var L = lamp.z, Mc = L / Math.max(0.012, L - zOf(o)), k = Mc / o.Ms;
    var Ssh = [k, 0, 0, k, lamp.bx * (1 - Mc), C.LY * (1 - k)];
    var base = M.mul(vMat(0, LBS), WROT ? M.mul(WROT, Ssh) : Ssh);
    var T = M.mul(base, o.st.m);
    var bb = o.bb, minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (var i = 0; i < 4; i++) {
      var q = M.ap(T, i & 1 ? bb[2] : bb[0], i & 2 ? bb[3] : bb[1]);
      if (q[0] < minx) minx = q[0]; if (q[0] > maxx) maxx = q[0];
      if (q[1] < miny) miny = q[1]; if (q[1] > maxy) maxy = q[1];
    }
    var blur = 2 * (C.R_SRC + (o.pup ? P.extraR(o) : 0)) * (Mc - 1) * vA(0) * LBS;
    var pad = blur + 2, ytb = Ytb * LBS;
    var x0 = Math.max(0, Math.floor(minx - pad)), x1 = Math.min(LW, Math.ceil(maxx + pad));
    var y0 = Math.max(0, Math.floor(miny - pad)), y1 = Math.min(ytb, Math.ceil(maxy + pad));
    if (o.sticks) y1 = Math.min(ytb, Math.max(y1, ytb));
    if (x1 - x0 < 1 || y1 - y0 < 1) return;
    var bw = x1 - x0, bh = y1 - y0;
    var ds = Math.max(1, blur / 1.4, bw / (SCR - 4), bh / (SCR - 4));
    var sw = Math.ceil(bw / ds) + 2, sh = Math.ceil(bh / ds) + 2;
    var g = sctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#fff';
    g.fillRect(0, 0, sw, sh);
    var toS = [1 / ds, 0, 0, 1 / ds, 1 - x0 / ds, 1 - y0 / ds], Tl = M.mul(toS, T);
    if (o.ssprite) {
      var want = (k * vA(0) * LBS) / ds, lv = o.ssprite, li = 0;
      while (li + 1 < lv.length && lv[li + 1].spx >= want) li++;
      M.set(g, M.mul(o.spriteXf ? M.mul(Tl, o.spriteXf(o.st)) : Tl, lv[li].inv));
      g.drawImage(lv[li].c, 0, 0);
      drawParts(g, o, Tl, 0, null, null, 2);
    } else drawParts(g, o, Tl, 0);
    if (o.sticks && !WROT && !(o.pup && (Math.abs(Math.sin(o.st.rot)) > 0.75 || o.st.ctl === 'link'))) {
      M.set(g, M.mul(toS, base));
      g.fillStyle = '#000';
      for (var k2 = 0; k2 < o.sticks.length; k2++) {
        var s = stickShow(o, k2);
        g.fillRect(s[0] - s[3] / 2, s[2], s[3], s[1] - s[2]);
      }
    }
    upsample(scr, ds, sw, sh, x0, y0, bw, bh);
  }
  // 低解像度の影を 2 倍ずつ拡大していく（双線形の重ねがけ＝なめらかなガウス状のボケ）
  function upsample(src, ds, sw, sh, x0, y0, bw, bh) {
    var d = ds, cur = src, cw = sw, ch = sh, flip = 0;
    if (ds >= 2) {
      var dn = Math.pow(2, Math.ceil(Math.log(ds) / Math.LN2 - 1e-6) - 1);
      if (dn < 1) dn = 1;
      while (dn >= 1.999) {
        var buf = flip ? pingB : pingA, g = flip ? pbctx : pactx, r = d / dn;
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalCompositeOperation = 'source-over';
        g.drawImage(cur, 0, 0, cw, ch, 1 - r, 1 - r, cw * r, ch * r);
        cur = buf; d = dn; cw = Math.ceil(bw / dn) + 2; ch = Math.ceil(bh / dn) + 2;
        flip ^= 1;
        dn /= 2;
      }
    }
    lctx.drawImage(cur, 1, 1, bw / d, bh / d, x0, y0, bw, bh);
  }
  function stickShow(o, k) {
    var sp = o.sticks[k];
    if (o.pup && Math.cos(o.st.rot) < 0) sp = o.pup.stickAlt;
    var p = M.ap(o.st.m, sp[0], sp[1]);
    return [p[0], p[1], C.LY + (C.TABLE_Y + (o.blocks ? 0.02 : 0.012) - C.LY) * o.Ms, (o.blocks ? 0.005 : 0.0034) * o.Ms];
  }

  // さかさま世界：幕に写る影の世界ぜんぶを、幕の中ほどを軸にくるりと半回転
  var WROT = null;
  function renderLight(I) {
    var g = lctx, L = lamp.z, lx = lamp.bx, ytb = Ytb * LBS, i;
    WROT = S.worldRot > 0.002 ? M.piv(0, 1.44, S.worldRot, 1) : null;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = '#000';
    g.fillRect(0, 0, LW, LH);
    if (I > 0.002) {
      // 幕・枠・幕まわり（z≒0 の面）：点光源の照度 E = I·L/(ρ²+L²)^1.5
      var c = vPt(lx, C.LY, 0), a0 = vA(0) * LBS, Rm = STOPS[STOPS.length - 1];
      var gr = g.createRadialGradient(c[0] * LBS, c[1] * LBS, 0, c[0] * LBS, c[1] * LBS, Rm * L * a0);
      for (i = 0; i < STOPS.length; i++) {
        var rho = STOPS[i] * L, E = (I * L) / Math.pow(rho * rho + L * L, 1.5);
        gr.addColorStop(STOPS[i] / Rm, toneCss(E));
      }
      g.fillStyle = gr;
      g.fillRect(0, 0, LW, Math.ceil(ytb));
      g.save();
      g.beginPath();
      g.rect(0, 0, LW, ytb);
      g.clip();
      g.globalCompositeOperation = 'multiply';
      if (!DBG.noShadow) for (i = 0; i < scene.length; i++) if (scene[i].st.vis !== false && (!DBG.only || DBG.only === scene[i].id)) shadowObj(scene[i]);
      g.restore();
      // 机の上の光
      g.save();
      g.beginPath();
      g.rect(0, ytb, LW, LH - ytb);
      g.clip();
      var h = C.LY - C.TABLE_Y, foot = vPt(lx, C.TABLE_Y, lamp.z);
      var ax = vA(lamp.z), az = (view.f * (C.CAM.y - C.TABLE_Y)) / Math.pow(C.CAM.z - lamp.z, 2);
      g.setTransform(ax * LBS, 0, 0, az * LBS, foot[0] * LBS, foot[1] * LBS);
      var R = 1.8, tg = g.createRadialGradient(0, 0, 0, 0, 0, R);
      for (i = 0; i <= 12; i++) {
        var r = R * Math.pow(i / 12, 1.7), Et = (0.3 * I * h) / Math.pow(r * r + h * h, 1.5);
        tg.addColorStop(r / R, toneCss(Et));
      }
      g.fillStyle = tg;
      g.fillRect(-12, -12, 24, 24);
      g.setTransform(1, 0, 0, 1, 0, 0);
      // 切り絵が机に落とす影（幕の根元まで伸びる）
      g.fillStyle = 'rgba(0,0,0,0.5)';
      for (i = 0; i < scene.length; i++) {
        var o = scene[i];
        if (!o.tableShadow || o.st.vis === false) continue;
        var Mc = lamp.z / (lamp.z - o.z), xa = o.tableShadow[0] / o.Ms, xb = o.tableShadow[1] / o.Ms;
        var p1 = vPt(xa, C.TABLE_Y, o.z), p2 = vPt(xb, C.TABLE_Y, o.z);
        var p3 = vPt(lx + (xb - lx) * Mc, C.TABLE_Y, 0), p4 = vPt(lx + (xa - lx) * Mc, C.TABLE_Y, 0);
        g.beginPath();
        g.moveTo(p1[0] * LBS, p1[1] * LBS); g.lineTo(p2[0] * LBS, p2[1] * LBS);
        g.lineTo(p3[0] * LBS, p3[1] * LBS); g.lineTo(p4[0] * LBS, p4[1] * LBS);
        g.closePath();
        g.fill();
      }
      g.restore();
    }
    // 部屋の明かり（客電）
    g.globalCompositeOperation = 'lighter';
    var amb = 0.035 + 0.27 * S.house;
    g.fillStyle = F.rgb(amb * 0.97, amb * 0.94, amb * 0.88);
    g.fillRect(0, 0, LW, LH);
    g.globalCompositeOperation = 'source-over';
  }

  // ------------------------------------------------------------ 手前の物（切り絵の実物・台・ランプ）
  function woodCss(lit) { return F.rgb(0.42 * lit, 0.27 * lit, 0.15 * lit); }
  function litAt(I, x, y, z) {
    var dx = x - lamp.bx, dy = y - C.LY, dz = Math.max(0.02, lamp.z - z), r2 = dx * dx + dy * dy + dz * dz;
    var E = (I * Math.max(0.15, dz / Math.sqrt(r2))) / r2;
    var t = tone(E * 0.6), amb = 0.05 + 0.3 * S.house;
    return Math.min(1.15, t[0] + amb);
  }
  function drawBox(g, xc, w, z, d, h, lit) {
    var TY = C.TABLE_Y, x0 = xc - w / 2, x1 = xc + w / 2;
    var a = vPt(x0, TY + h, z - d / 2), b = vPt(x1, TY + h, z - d / 2), c = vPt(x1, TY + h, z + d / 2), e = vPt(x0, TY + h, z + d / 2);
    var f1 = vPt(x0, TY, z + d / 2), f2 = vPt(x1, TY, z + d / 2);
    g.fillStyle = woodCss(lit * 0.55);
    g.beginPath(); g.moveTo(e[0], e[1]); g.lineTo(c[0], c[1]); g.lineTo(f2[0], f2[1]); g.lineTo(f1[0], f1[1]); g.closePath(); g.fill();
    g.fillStyle = woodCss(lit * 0.9);
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.lineTo(e[0], e[1]); g.closePath(); g.fill();
  }

  // 切り絵の実物（机の上）を描く。pre: 画面座標への前置行列（スプライト作成時のずらし）
  function drawObjView(g, o, I, pre, which, litFix) {
    var st = o.st, Ph = physOf(o), oz = zOf(o), base = M.mul(pre, M.mul(vMat(oz, 1), Ph));
    var cx = (o.bb[0] + o.bb[2]) / 2 / o.Ms, cy = C.LY + ((o.bb[1] + o.bb[3]) / 2 - C.LY) / o.Ms;
    if (o.pup) { cx = st.m[4] / o.Ms; cy = C.LY + (st.m[5] - C.LY) / o.Ms; }
    var lit = litFix || litAt(I, cx, cy, oz), a = vA(oz);
    if (which !== 2) {
      M.set(g, pre);
      if (o.rail) drawBox(g, 0, 3.5 / o.Ms + 0.04, o.z, 0.03, 0.018, lit);
      if (o.thread) {
        var t0 = M.ap(st.m, o.thread[0], o.thread[1]), tp = M.ap(base, t0[0], t0[1]);
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.strokeStyle = F.rgba(0.85 * lit, 0.8 * lit, 0.72 * lit, 0.35);
        g.lineWidth = Math.max(0.6, 0.0012 * a);
        g.beginPath(); g.moveTo(tp[0], tp[1]); g.lineTo(tp[0], -10); g.stroke();
      }
      if (o.sticks && !(o.pup && (Math.abs(Math.sin(st.rot)) > 0.75 || st.ctl === 'link'))) {
        for (var k = 0; k < o.sticks.length; k++) {
          var s2 = stickShow(o, k), top = M.ap(base, s2[0], s2[1]), bot = M.ap(base, s2[0], s2[2]);
          M.set(g, pre);
          if (o.blocks) drawBox(g, s2[0] / o.Ms, 0.045, o.z, 0.035, 0.02, lit);
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.strokeStyle = woodCss(lit * 1.1);
          g.lineWidth = Math.max(1, (o.blocks ? 0.006 : 0.0045) * a);
          g.beginPath(); g.moveTo(top[0], top[1]); g.lineTo(bot[0], bot[1]); g.stroke();
        }
      }
    }
    var paper = F.rgb(0.085 * lit, 0.075 * lit, 0.07 * lit);
    var trace = F.rgba(0.8 * lit, 0.77 * lit, 0.71 * lit, 0.5);
    drawParts(g, o, M.mul(base, st.m), 1, paper, trace, which);
  }

  var order = scene.slice();
  function drawDiorama(I) {
    var g = ctx, I3 = [1, 0, 0, 1, 0, 0];
    order.sort(function (a, b) { return zOf(a) - zOf(b); });
    for (var i = 0; i < order.length; i++) {
      var o = order[i];
      if (o.st.vis === false) continue;
      if (o.vsprite) {
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.drawImage(o.vsprite.c, o.vsprite.x, o.vsprite.y);
        drawObjView(g, o, I, I3, 2, 1.0);
      } else drawObjView(g, o, I, I3, 0);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  function drawLamp(I) {
    var g = ctx, lx = lamp.x, lz = lamp.z, a = vA(lz), TY = C.TABLE_Y, bx = lamp.bx;
    var base = vPt(lx, TY, lz), bulb = vPt(bx, C.LY, lz);
    var elev = (C.CAM.y - TY) / (C.CAM.z - lz), fs = elev / Math.sqrt(1 + elev * elev);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    // コード
    var c1 = vPt(lx + 0.04, TY + 0.004, lz + 0.3), c2 = vPt(lx + 0.4, TY + 0.004, lz + 0.55), c3 = vPt(lx + 0.6, TY + 0.004, Math.min(C.CAM.z - 0.3, lz + 1.3));
    g.strokeStyle = '#17110d';
    g.lineWidth = Math.max(1.5, 0.007 * a);
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(base[0], base[1]); g.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], c3[0], c3[1]); g.stroke();
    // 台座の影と台座
    var br = 0.058 * a;
    g.fillStyle = 'rgba(10,5,0,0.45)';
    g.beginPath(); g.ellipse(base[0], base[1] + 0.006 * a, br * 1.18, br * fs * 1.25, 0, 0, Math.PI * 2); g.fill();
    var litB = 0.35 + 0.65 * Math.min(1, I) + 0.2 * S.house;
    g.fillStyle = woodCss(litB * 0.45);
    g.beginPath(); g.ellipse(base[0], base[1] - 0.004 * a, br, br * fs, 0, 0, Math.PI * 2); g.fill();
    g.fillRect(base[0] - br, base[1] - 0.016 * a, br * 2, 0.012 * a);
    var tg = g.createRadialGradient(base[0], base[1] - 0.02 * a, 0, base[0], base[1] - 0.02 * a, br);
    tg.addColorStop(0, woodCss(litB * 1.25));
    tg.addColorStop(1, woodCss(litB * 0.7));
    g.fillStyle = tg;
    g.beginPath(); g.ellipse(base[0], base[1] - 0.016 * a, br, br * fs, 0, 0, Math.PI * 2); g.fill();
    // 真鍮の柱（揺れると傾く）
    var top = vPt(lx + (bx - lx) * 0.55, 0.8, lz), rw = 0.0075 * a;
    var bg = g.createLinearGradient(base[0] - rw, 0, base[0] + rw, 0);
    bg.addColorStop(0, 'rgb(90,62,25)'); bg.addColorStop(0.4, F.rgb(0.75 * litB, 0.58 * litB, 0.28 * litB)); bg.addColorStop(1, 'rgb(70,48,20)');
    g.strokeStyle = bg;
    g.lineWidth = rw;
    g.lineCap = 'butt';
    g.beginPath(); g.moveTo(base[0], base[1] - 0.016 * a); g.lineTo(top[0], top[1]); g.stroke();
    // ソケット（ゆるむと電球ごと少し傾く）
    var s0 = vPt(lx + (bx - lx) * 0.55, 0.798, lz), s1 = vPt(bx, 0.838, lz), sw = 0.036 * a;
    var tilt = (lamp.wa || 0) * 0.6 + (lamp.loose ? 0.32 : 0);
    g.save();
    g.translate(s0[0], s0[1]); g.rotate(tilt); g.translate(-s0[0], -s0[1]);
    s1 = [s0[0], s1[1]]; bulb = [s0[0], bulb[1]];
    var sg = g.createLinearGradient(s0[0] - sw / 2, 0, s0[0] + sw / 2, 0);
    sg.addColorStop(0, '#0d0a08'); sg.addColorStop(0.35, '#3a2e26'); sg.addColorStop(1, '#0d0a08');
    g.fillStyle = sg;
    g.beginPath();
    g.moveTo(s0[0] - sw * 0.42, s0[1]); g.lineTo(s0[0] + sw * 0.42, s0[1]);
    g.lineTo(s1[0] + sw / 2, s1[1]); g.lineTo(s1[0] - sw / 2, s1[1]); g.closePath(); g.fill();
    // 電球（ガラス）
    var r = 0.031 * a, on = Math.min(1, I);
    var neck = vPt(lx, 0.838, lz);
    g.beginPath();
    g.moveTo(neck[0] - sw * 0.42, neck[1]);
    g.quadraticCurveTo(bulb[0] - r * 0.55, bulb[1] + r * 0.9, bulb[0] - r, bulb[1]);
    g.arc(bulb[0], bulb[1], r, Math.PI, 0, false);
    g.quadraticCurveTo(bulb[0] + r * 0.55, bulb[1] + r * 0.9, neck[0] + sw * 0.42, neck[1]);
    g.closePath();
    var gg = g.createRadialGradient(bulb[0], bulb[1] + r * 0.1, 0, bulb[0], bulb[1], r * 1.2);
    gg.addColorStop(0, F.rgba(1, 0.97, 0.86, 0.35 + 0.65 * on));
    gg.addColorStop(0.5, F.rgba(1, 0.85, 0.6, 0.25 + 0.6 * on));
    gg.addColorStop(1, F.rgba(0.85, 0.7, 0.5, 0.25 + 0.3 * on));
    g.fillStyle = gg;
    g.fill();
    g.strokeStyle = F.rgba(1, 0.95, 0.85, 0.3 + 0.3 * on);
    g.lineWidth = Math.max(0.7, 0.002 * a);
    g.stroke();
    // フィラメント
    g.strokeStyle = F.rgba(1, 0.98, 0.9, 0.4 + 0.6 * on);
    g.lineWidth = Math.max(0.8, 0.0025 * a);
    g.beginPath();
    for (var k = 0; k <= 8; k++) {
      var fx = bulb[0] - r * 0.4 + (r * 0.8 * k) / 8, fy = bulb[1] - r * 0.05 + (k % 2 ? -1 : 1) * r * 0.12;
      if (k === 0) g.moveTo(fx, fy); else g.lineTo(fx, fy);
    }
    g.stroke();
    g.restore();
    // にじみ（ブルーム）
    if (on > 0.01) {
      g.globalCompositeOperation = 'lighter';
      var b1 = g.createRadialGradient(bulb[0], bulb[1], 0, bulb[0], bulb[1], r * 4.5);
      b1.addColorStop(0, F.rgba(1, 0.95, 0.85, 0.75 * on));
      b1.addColorStop(0.25, F.rgba(1, 0.8, 0.55, 0.28 * on));
      b1.addColorStop(1, 'rgba(255,170,90,0)');
      g.fillStyle = b1;
      g.fillRect(bulb[0] - r * 4.5, bulb[1] - r * 4.5, r * 9, r * 9);
      var b2 = g.createRadialGradient(bulb[0], bulb[1], 0, bulb[0], bulb[1], a * 0.42);
      b2.addColorStop(0, F.rgba(1, 0.75, 0.45, 0.13 * on));
      b2.addColorStop(1, 'rgba(255,150,80,0)');
      g.fillStyle = b2;
      g.fillRect(bulb[0] - a * 0.42, bulb[1] - a * 0.42, a * 0.84, a * 0.84);
      g.globalCompositeOperation = 'source-over';
    }
  }

  function drawScreenGlow(I) {
    var g = ctx, c = vPt(lamp.bx, C.LY, 0), a0 = vA(0), E0 = I / (lamp.z * lamp.z);
    var s = Math.max(0, 1 - Math.exp(-KEXP * E0) - 0.8) * 0.45;
    if (s < 0.004) return;
    var R = lamp.z * 0.7 * a0;
    var gr = g.createRadialGradient(c[0], c[1], 0, c[0], c[1], R);
    gr.addColorStop(0, F.rgba(1, 0.96, 0.88, s));
    gr.addColorStop(1, 'rgba(255,230,200,0)');
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = gr;
    g.fillRect(c[0] - R, c[1] - R, R * 2, R * 2);
    g.globalCompositeOperation = 'source-over';
  }

  function initMotes() {
    var r = F.rng(99);
    for (var i = 0; i < 70; i++) motes.push({ x: (r() - 0.5) * 2.4, y: 0.78 + r() * 1.35, z: 0.3 + r() * 2.9, p: r() * 6.28, s: 0.4 + r() });
  }
  function updateMotes(dt) {
    for (var i = 0; i < motes.length; i++) {
      var m = motes[i];
      m.x += 0.012 * Math.sin(S.t * 0.13 + m.p) * dt;
      m.y += (0.008 * Math.sin(S.t * 0.09 + m.p * 2) - 0.003) * dt;
      m.z += 0.01 * Math.sin(S.t * 0.07 + m.p * 3) * dt;
      if (m.y < 0.76) m.y += 1.35;
    }
  }
  function drawDust(I) {
    if (I < 0.01) return;
    var g = ctx;
    g.globalCompositeOperation = 'lighter';
    for (var i = 0; i < motes.length; i++) {
      var m = motes[i];
      if (m.z > C.CAM.z - 0.4) continue;
      var dx = m.x - lamp.bx, dy = m.y - C.LY, dz = m.z - lamp.z, r2 = dx * dx + dy * dy + dz * dz;
      var b = (I * 0.0016 * m.s) / (r2 + 0.003) * (0.55 + 0.45 * Math.sin(S.t * 0.7 + m.p));
      if (b < 0.012) continue;
      var p = vPt(m.x, m.y, m.z), sz = Math.max(0.9, 0.0016 * vA(m.z));
      g.fillStyle = F.rgba(1, 0.88, 0.7, Math.min(0.75, b));
      g.fillRect(p[0] - sz / 2, p[1] - sz / 2, sz, sz);
    }
    g.globalCompositeOperation = 'source-over';
  }

  // 「ライトを奥へ」のヒント（文字なし）：光の輪と、奥へすべる光のゆうれい
  function drawHints() {
    if (S.phase !== 'explore') return;
    var show = S.everTouched ? F.sstep(3.5, 5, S.idleT) : F.sstep(2.2, 3.2, S.t);
    if (show < 0.01) return;
    var g = ctx, lp = vPt(lamp.x, C.LY, lamp.z), a = vA(lamp.z), t = S.t;
    g.globalCompositeOperation = 'lighter';
    for (var k = 0; k < 2; k++) {
      var u = (t * 0.55 + k * 0.5) % 1;
      g.strokeStyle = F.rgba(1, 0.86, 0.62, 0.32 * (1 - u) * show);
      g.lineWidth = Math.max(1.5, 0.007 * a);
      g.beginPath(); g.arc(lp[0], lp[1], a * (0.05 + 0.12 * u), 0, Math.PI * 2); g.stroke();
    }
    var gu = (t % 3.4) / 2.3;
    if (gu <= 1) {
      var tzz = 1.34, txx = 0;
      for (var j = 0; j < 7; j++) {
        var e = F.ease(Math.max(0, gu - j * 0.035));
        var gz = F.lerp(lamp.z, tzz, e), gx = F.lerp(lamp.x, txx, e), p = vPt(gx, C.LY, gz), ga = vA(gz);
        var al = Math.sin(Math.PI * Math.min(1, gu)) * show * (j === 0 ? 0.55 : 0.16 * (1 - j / 7));
        var R = ga * (j === 0 ? 0.06 : 0.025);
        var gr = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], R);
        gr.addColorStop(0, F.rgba(1, 0.92, 0.75, al));
        gr.addColorStop(1, 'rgba(255,200,130,0)');
        g.fillStyle = gr;
        g.fillRect(p[0] - R, p[1] - R, R * 2, R * 2);
      }
    }
    g.globalCompositeOperation = 'source-over';
  }
  function drawRipples(dt) {
    var g = ctx;
    g.globalCompositeOperation = 'lighter';
    for (var i = ripples.length - 1; i >= 0; i--) {
      var r = ripples[i];
      r.t += dt;
      if (r.t > 0.7) { ripples.splice(i, 1); continue; }
      var u = r.t / 0.7, R = Math.min(W, H) * (0.02 + 0.05 * u);
      g.strokeStyle = F.rgba(1, 0.9, 0.7, 0.28 * (1 - u));
      g.lineWidth = Math.max(1.5, Math.min(W, H) * 0.004);
      g.beginPath(); g.arc(r.x, r.y, R, 0, Math.PI * 2); g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
  }

  // ------------------------------------------------------------ 進行
  function mapPointer(px, py, play) {
    var u = (px - view.cx) / view.f, v = (py - view.cy) / view.f, h = C.CAM.y - C.LY, z;
    z = v > 0.0001 ? C.CAM.z - h / v : -1;
    z = F.clamp(z, play ? C.ZMIN + 0.005 : C.EXPLORE_ZMIN, C.ZMAX);
    var x = C.CAM.x + u * (C.CAM.z - z);
    if (play) {
      x = 0.16 * Math.tanh(x / 0.16);
      z = C.ZMIN + 0.005 + 0.55 * (1 - Math.exp(-(z - C.ZMIN) / 0.55));
    } else x = F.clamp(x, -C.XMAX, C.XMAX);
    return [x, z];
  }

  function startReveal() {
    S.phase = 'reveal';
    S.revealT = 0;
    F.audio.reveal();
    F.audio.startBox(2.6);
  }

  var padTick = 0;
  function update(dt) {
    S.t += dt;
    if (!pointer.active) { S.releasedT += dt; if (!P.grabbing()) S.idleT += dt; }
    if (S.phase === 'intro') {
      var u = S.t - 1.0;
      S.lampI = u < 0 ? 0 : u < 0.07 ? 0.9 : u < 0.15 ? 0.1 : u < 0.24 ? 0.8 : u < 0.3 ? 0.35 : Math.min(1, 0.75 + u);
      if (S.t > 1.9) { S.phase = 'explore'; S.lampI = 1; }
    } else if (S.phase === 'explore') {
      S.exploreT += dt;
      if (lamp.z < 1.52) S.closeT += dt;
      else S.closeT = Math.max(0, S.closeT - dt * 0.5);
      if ((S.closeT > 1.0 && S.t > 7) || S.t > 34) startReveal();
    } else if (S.phase === 'reveal') {
      if (S.revealT > 6.5) { S.phase = 'play'; S.tp = 0; }
    }
    if (S.revealT >= 0) S.revealT += dt;
    if (S.phase === 'play') S.tp += dt;
    S.house += ((S.revealT >= 0 ? 0 : 1) - S.house) * Math.min(1, dt * 0.75);
    S.fade = Math.max(0, 1 - S.t / 1.4);

    // ライトの目標位置
    var tx = lamp.tx, tz = lamp.tz, w = 6;
    if (S.phase === 'intro') { tx = C.START.x; tz = C.START.z; }
    else if (S.phase === 'explore') {
      if (pointer.active) { var p = mapPointer(pointer.px, pointer.py, false); tx = p[0]; tz = p[1]; }
      w = 5.5;
    } else if (S.phase === 'reveal') { tx = 0; tz = C.L_SHOW + 0.008; w = 2.2; }
    else {
      if (pointer.active && pointer.rel) {
        if (pointer.rel.moved) {
          var q = mapPointer(pointer.px, pointer.py, true);
          tx = F.clamp(pointer.rel.tx + q[0] - pointer.rel.mx, -0.16, 0.16);
          tz = F.clamp(pointer.rel.tz + q[1] - pointer.rel.mz, C.ZMIN + 0.005, C.ZMIN + 0.555);
          w = 3.2;
        }
      } else if (pointer.active) { var q2 = mapPointer(pointer.px, pointer.py, true); tx = q2[0]; tz = q2[1]; w = 3.2; }
      else if (S.releasedT < 6 || P.busy()) { w = 2.0; }
      else {
        tx = 0.012 * Math.sin(S.tp * 0.23) + 0.006 * Math.sin(S.tp * 0.61 + 1);
        tz = C.L_SHOW + 0.022 + 0.02 * Math.sin(S.tp * 0.17);
        w = S.releasedT < 4 ? 1.3 : 2.0;
      }
    }
    lamp.tx = tx; lamp.tz = tz;
    var n = Math.max(1, Math.ceil(dt / 0.008)), hh = dt / n;
    for (var i = 0; i < n; i++) {
      lamp.vx += (w * w * (tx - lamp.x) - 2 * w * lamp.vx) * hh;
      lamp.vz += (w * w * (tz - lamp.z) - 2 * w * lamp.vz) * hh;
      lamp.x += lamp.vx * hh;
      lamp.z += lamp.vz * hh;
    }
    if (lamp.z < C.ZMIN) { lamp.z = C.ZMIN; lamp.vz = Math.max(0, lamp.vz); }

    P.pre(dt);
    for (var j = 0; j < scene.length; j++) if (scene[j].update) scene[j].update(scene[j].st, S, dt);
    P.post(dt);
    updateMotes(dt);

    padTick -= dt;
    if (padTick <= 0 && F.audio.ready) {
      padTick = 0.12;
      var close = F.clamp((C.ZMAX - lamp.z) / (C.ZMAX - C.L_SHOW), 0, 1);
      F.audio.pad(close, S.phase === 'explore' || S.phase === 'intro');
    }
  }

  var lastDt = 0.016, DBG = {};
  function render(dt) {
    var I = S.lampI * (1 + 0.007 * F.wob(S.t * 7.3, 0.4)) * (lamp.flick || 1);
    if (P.covered()) { P.drawCurtain(ctx); return; }
    if (!DBG.noLight) renderLight(I);
    var g = ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    if (!DBG.noComposite) {
      g.drawImage(albedo, 0, 0);
      g.globalCompositeOperation = 'multiply';
      g.drawImage(light, 0, 0, W * LBS, H * LBS, 0, 0, W, H);
    }
    g.globalCompositeOperation = 'source-over';
    if (DBG.noComposite) { g.globalCompositeOperation = 'source-over'; }
    drawScreenGlow(I);
    P.drawScreen(g);
    if (!DBG.noDiorama) drawDiorama(I);
    P.drawTable(g);
    drawLamp(I);
    drawDust(I);
    drawHints();
    P.drawOverlay(g);
    drawRipples(dt);
    P.drawBook(g, dt);
    P.drawCurtain(g);
    if (S.fade > 0) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = 'rgba(0,0,0,' + S.fade.toFixed(3) + ')';
      g.fillRect(0, 0, W, H);
    }
  }

  // ------------------------------------------------------------ 性能の見張り（重ければ解像度を下げる）
  var perf = { acc: 0, n: 0, cool: 3 };
  function watchPerf(frameDt) {
    perf.cool -= frameDt;
    if (perf.cool > 0) return;
    perf.acc += frameDt; perf.n++;
    if (perf.acc > 2.5) {
      var avg = perf.acc / perf.n;
      perf.acc = 0; perf.n = 0;
      if (avg > 1 / 40 && qLevel < QUAL.length - 1) {
        qLevel++;
        layout();
        perf.cool = 2;
      }
    }
  }

  // ------------------------------------------------------------ 入力
  function toCanvas(e) {
    var r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  }
  function down(id, px, py) {
    F.audio.unlock();
    S.everTouched = true; S.idleT = 0;
    if (S.phase === 'play') {
      // 余韻：人形・ランプ・月・星・パンフレットなど、触った物によって変わる
      var r = P.down(id, px, py);
      if (r !== 'lamp') return;
      if (pointer.active && pointer.id !== id) return;
      var q = mapPointer(px, py, true);
      pointer.active = true; pointer.id = id; pointer.px = px; pointer.py = py;
      pointer.rel = { mx: q[0], mz: q[1], tx: lamp.tx, tz: lamp.tz, x0: px, y0: py, moved: false };
      ripples.push({ x: px, y: py, t: 0 });
      return;
    }
    if (pointer.active) return;
    pointer.active = true; pointer.id = id; pointer.px = px; pointer.py = py; pointer.rel = null;
    ripples.push({ x: px, y: py, t: 0 });
    F.audio.touch(px / W);
  }
  function move(id, px, py) {
    if (S.phase === 'play') { P.move(id, px, py); if (P.grabbing()) S.idleT = 0; }
    if (!pointer.active || id !== pointer.id) return;
    pointer.px = px; pointer.py = py;
    if (pointer.rel && !pointer.rel.moved && Math.hypot(px - pointer.rel.x0, py - pointer.rel.y0) > 12 * pxScale) pointer.rel.moved = true;
    S.idleT = 0;
  }
  function release(id, px, py) {
    if (S.phase === 'play') P.up(id, px, py);
    if (id !== pointer.id || !pointer.active) return;
    pointer.active = false;
    pointer.rel = null;
    S.releasedT = 0;
  }
  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    var p = toCanvas(e);
    down(e.pointerId, p[0], p[1]);
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
  });
  canvas.addEventListener('pointermove', function (e) {
    var p = toCanvas(e);
    move(e.pointerId, p[0], p[1]);
  });
  function up(e) {
    var p = toCanvas(e);
    release(e.pointerId, p[0], p[1]);
    F.audio.unlock();
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  document.addEventListener('touchend', function () { F.audio.unlock(); }, { passive: true });
  document.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  document.addEventListener('dblclick', function (e) { e.preventDefault(); });
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  // 回転中は resize が何度も来るので、落ち着いてから一度だけ作り直す
  var resizeT = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeT);
    resizeT = setTimeout(layout, 140);
  });

  // ------------------------------------------------------------ ループ
  var last = 0, paused = false;
  function frame(now) {
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
    var raw = last ? (now - last) / 1000 : 0.016;
    last = now;
    if (!paused) {
      update(dt);
      render(dt);
      lastDt = dt;
      if (raw < 0.25) watchPerf(raw);
    }
    requestAnimationFrame(frame);
  }

  var coreReady = false;
  for (var j = 0; j < scene.length; j++) if (scene[j].update) scene[j].update(scene[j].st, S, 0);
  P.init({
    S: S, lamp: lamp, scene: scene, view: view, vPt: vPt, vA: vA, physOf: physOf,
    W: function () { return W; }, H: function () { return H; }, Ytb: function () { return Ytb; },
    pxScale: function () { return pxScale; }, dt: function () { return lastDt; }
  });
  coreReady = true;
  layout();
  initMotes();

  // 検証用フック（画面には何も出さない）
  F.debug = {
    S: S, lamp: lamp, scene: scene, view: view, flags: DBG,
    pause: function (v) { paused = v; },
    step: function (sec, fps) {
      var h = 1 / (fps || 30), n = Math.round(sec / h);
      for (var i = 0; i < n; i++) update(h);
      render(h);
    },
    setLamp: function (x, z) { lamp.x = lamp.tx = x; lamp.z = lamp.tz = z; lamp.vx = lamp.vz = 0; },
    press: function (px, py, id) { down(id || 1, px, py); },
    drag: function (px, py, id) { move(id || 1, px, py); },
    release: function (px, py, id) { release(id || 1, px === undefined ? pointer.px : px, py === undefined ? pointer.py : py); },
    play: P,
    bench: function (n) {
      var t0 = performance.now();
      for (var i = 0; i < n; i++) { update(1 / 60); render(1 / 60); }
      ctx.getImageData(0, 0, 1, 1);
      return (performance.now() - t0) / n;
    },
    scrURL: function () { return scr.toDataURL(); },
    lightURL: function () { return light.toDataURL(); },
    lightAt: function (px, py) { var d = lctx.getImageData(Math.round(px * LBS), Math.round(py * LBS), 1, 1).data; return [d[0], d[1], d[2]]; },
    info: function () { return { W: W, H: H, LW: LW, LH: LH, q: qLevel, pxScale: pxScale }; },
    quality: function (q) { qLevel = q; layout(); }
  };
  requestAnimationFrame(frame);
})();
