/* 影絵劇場 f67 — 舞台の寸法と切り絵（形・配置・うごき）
 *
 * 座標系（メートル）: 幕は z=0 の平面。x 右、y 上。客席の反対側（=操り手側）に
 * カメラがあり、z が大きいほどカメラに近い。切り絵は z=d の平面に立っている。
 * 点光源が (lx, LY, L) にあるとき、切り絵上の点 P の影は
 *    S = l + (P - l) * M,   M = L / (L - d)
 * で、半影（ボケ）の幅は 2R(M-1)。
 *
 * 切り絵の形は「ショー位置（lx=0, L=L_SHOW）のとき幕に映る影」の座標で作り、
 * 実物の大きさ・位置は 1/Ms で逆算する（P = S/Ms + l_show(1-1/Ms)）。
 */
(function () {
  'use strict';
  var F = window.F67, M = F.M, Shape = F.Shape, Pen = F.Pen;

  var C = (F.C = {
    SX0: -1.2, SX1: 1.2, SY0: 0.83, SY1: 2.15, // 幕（白布）
    TABLE_Y: 0.74, // 机の天板
    LY: 0.86, // 電球の高さ
    L_SHOW: 1.22, // ショーの時の電球の距離
    R_SRC: 0.0028, // 電球（フィラメント）の半径
    CAM: { x: 0, y: 1.6, z: 4.2 },
    ZMIN: 1.2,
    EXPLORE_ZMIN: 1.24,
    ZMAX: 2.48,
    XMAX: 0.75,
    START: { x: 0.08, z: 2.2 }
  });
  // 空のもの（月・雲・星・鳥）は幕に押し当てるように吊る＝影と実物がほぼ重なり、くっきり写る
  var Z = (C.Z = { sky: 0.02, bird: 0.035, chr: 0.85, back: 0.95, castle: 1.0, front: 1.1 });
  // 背景の切り絵の下端（ショー座標）。電球の高さ LY より少し下＝実物は机から浮いて棒で支える
  var BOT = C.LY - 0.035;
  function MsOf(z) { return C.L_SHOW / (C.L_SHOW - z); }
  F.MsOf = MsOf;
  // 机の天板（+lift）の高さに相当するショー座標の y
  function tableShowY(z, lift) { return C.LY + (C.TABLE_Y + (lift || 0) - C.LY) * MsOf(z); }

  // セロハン・トレーシングペーパーの透過色
  var AMBER = [1.0, 0.7, 0.28], LANT = [1.0, 0.58, 0.18], MOONC = [1.0, 0.88, 0.42],
    CLOUDC = [0.66, 0.8, 1.0], GOLD = [1.0, 0.8, 0.3], ROSE = [1.0, 0.62, 0.66],
    TRACE_FAR = [0.68, 0.69, 0.78], TRACE_NEAR = [0.5, 0.5, 0.58];

  var GROUND = 0.968;
  F.groundY = function (x) {
    return GROUND + 0.011 * Math.sin(x * 3.1 + 0.4) + 0.006 * Math.sin(x * 7.7 + 1.1);
  };

  // ---------------------------------------------------------------- 形の部品
  function leafCluster(sh, rnd, x, y, r) {
    var n = 3 + ((rnd() * 3) | 0);
    sh.circle(x, y, r * 0.8);
    for (var i = 0; i < n; i++) {
      var a = rnd() * Math.PI * 2, d = r * (0.45 + rnd() * 0.5);
      sh.circle(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, r * (0.42 + rnd() * 0.4));
    }
  }
  function branchTree(sh, rnd, x, y, len, ang, w, depth, o) {
    var x1 = x + Math.cos(ang) * len, y1 = y + Math.sin(ang) * len;
    F.limb(sh, x, y, x1, y1, w, w * o.taper, (rnd() - 0.5) * o.bend);
    if (depth <= 0) {
      leafCluster(sh, rnd, x1, y1, o.leaf * (0.8 + rnd() * 0.5));
      return;
    }
    var n = 2 + (rnd() < o.p3 ? 1 : 0);
    for (var k = 0; k < n; k++) {
      var off = (k - (n - 1) / 2) * o.spread + (rnd() - 0.5) * o.jit;
      var na = ang + off + (Math.PI / 2 - ang) * o.up + o.lean;
      branchTree(sh, rnd, x1, y1, len * (o.lr + (rnd() - 0.5) * 0.16), na, w * o.taper, depth - 1, o);
    }
    if (depth <= o.leafDepth) leafCluster(sh, rnd, x1, y1, o.leaf * 0.7);
  }
  function pine(sh, rnd, x, y, h, w, tiers, trunkW) {
    F.limb(sh, x, y - 0.03 * h, x, y + h * 0.96, trunkW || w * 0.1, w * 0.03, 0, false);
    for (var i = 0; i < tiers; i++) {
      var t0 = i / tiers;
      var by = y + h * (0.16 + 0.7 * t0), ty = Math.min(y + h, by + h * (0.34 - 0.12 * t0));
      var bw = w * 0.5 * (1 - 0.78 * t0) * (0.92 + rnd() * 0.16);
      var p = new Pen(x - bw, by - 0.02 * h);
      p.q(x - bw * 0.45, by + (ty - by) * 0.32, x, ty, 5);
      p.q(x + bw * 0.45, by + (ty - by) * 0.32, x + bw, by - 0.02 * h, 5);
      var nz = 6;
      for (var k = 1; k < nz; k++) {
        var u = 1 - k / nz;
        p.l(x - bw + 2 * bw * u, by - 0.02 * h + (k % 2 ? 0.035 * h * (0.5 + rnd()) : 0));
      }
      sh.poly(p.a);
    }
  }
  function roundTree(sh, rnd, x, y, h) {
    F.limb(sh, x, y - 0.01, x + (rnd() - 0.5) * 0.01, y + h * 0.55, h * 0.12, h * 0.07, 0.05);
    var cy = y + h * 0.66, r = h * 0.3;
    sh.circle(x, cy, r);
    for (var i = 0; i < 6; i++) {
      var a = (i / 6) * Math.PI * 2 + rnd();
      sh.circle(x + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.5, r * (0.5 + rnd() * 0.25));
    }
  }
  function tuft(sh, rnd, x, y, h, n, w) {
    for (var b = 0; b < n; b++) {
      var u = n > 1 ? b / (n - 1) - 0.5 : 0;
      var hh = h * (0.55 + rnd() * 0.45), lean = u * h * 0.9 + (rnd() - 0.5) * h * 0.2;
      F.limb(sh, x + u * w, y, x + u * w + lean, y + hh, w * 0.45, w * 0.03, (rnd() - 0.5) * 0.5, false);
    }
  }
  function flower(sh, x, y, h, r) {
    F.limb(sh, x, y, x + h * 0.08, y + h, r * 0.35, r * 0.25, 0.15, false);
    var cx = x + h * 0.08, cy = y + h;
    for (var i = 0; i < 5; i++) {
      var a = (i / 5) * Math.PI * 2 + 0.3;
      sh.circle(cx + Math.cos(a) * r * 0.75, cy + Math.sin(a) * r * 0.75, r * 0.55);
    }
    F.limb(sh, x + h * 0.04, y + h * 0.4, x + h * 0.35, y + h * 0.62, r * 0.4, r * 0.1, -0.3, false);
  }
  function archWin(sh, cx, by, w, h) {
    var r = w / 2, p = new Pen(cx - r, by);
    p.l(cx + r, by).l(cx + r, by + h - r).arc(cx, by + h - r, r, 0, Math.PI, 10);
    sh.poly(p.a);
  }
  function rect(sh, x0, y0, x1, y1) { sh.poly([x0, y0, x1, y0, x1, y1, x0, y1]); }
  function cone(sh, x0, x1, by, ty) {
    var cx = (x0 + x1) / 2, p = new Pen(x0, by);
    p.q(cx - (x1 - x0) * 0.12, by + (ty - by) * 0.45, cx, ty, 8);
    p.q(cx + (x1 - x0) * 0.12, by + (ty - by) * 0.45, x1, by, 8);
    sh.poly(p.a);
  }
  function merlons(sh, x0, x1, y, w, gap, h) {
    for (var x = x0; x + w <= x1 + 1e-6; x += w + gap) rect(sh, x, y - 0.004, x + w, y + h);
  }
  function starPoly(cx, cy, R, r, rot) {
    var a = [];
    for (var i = 0; i < 10; i++) {
      var ang = rot + (i * Math.PI) / 5 + Math.PI / 2, rr = i % 2 ? r : R;
      a.push(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr);
    }
    return a;
  }
  function cloudPoly(w, h, k, seed) {
    var a = [], N = 72;
    for (var i = 0; i < N; i++) {
      var th = (i / N) * Math.PI * 2;
      var s = Math.sin(th), c = Math.cos(th);
      var bump = s > -0.2 ? 1 + 0.16 * Math.pow(Math.abs(Math.sin(th * 3.5 + seed)), 0.7) : 1;
      var x = c * (w / 2) * bump, y = s * (h / 2) * bump;
      if (y < -h * 0.26) y = -h * 0.26 + (y + h * 0.26) * 0.25;
      a.push(x * k[0], y * k[1]);
    }
    return a;
  }
  function flagShape(px, py, len, hgt, t, ph, amp) {
    var sh = new Shape(), top = [], bot = [], N = 8;
    for (var i = 0; i <= N; i++) {
      var u = i / N, w = Math.sin(u * 4.2 - t * 4.6 + ph) * amp * u + Math.sin(u * 2.1 - t * 2.3 + ph) * amp * 0.5 * u;
      var x = px + u * len * (1 - 0.04 * Math.abs(Math.sin(t * 2 + ph)));
      top.push(x, py + w);
      bot.push(x, py - hgt * (1 - 0.3 * u) + w);
    }
    var a = top.slice();
    // 燕尾
    a.push(px + len * 0.82, py - hgt * 0.5 + top[top.length - 1] - py);
    for (var j = bot.length - 2; j >= 0; j -= 2) a.push(bot[j], bot[j + 1]);
    sh.poly(a);
    return sh;
  }
  function birdShape(flap) {
    var sh = new Shape();
    sh.ellipse(0, 0, 0.032, 0.011, 0.05);
    sh.circle(0.03, 0.007, 0.0105);
    sh.poly([0.038, 0.011, 0.054, 0.006, 0.038, 0.003]);
    sh.poly([-0.026, 0.003, -0.06, 0.013, -0.057, -0.006, -0.026, -0.006]);
    var tipY = 0.06 * flap, tipX = -0.028 + 0.01 * Math.abs(flap);
    var p = new Pen(-0.012, 0.002);
    p.q(-0.004, 0.004 + tipY * 0.55, tipX, 0.004 + tipY, 6);
    p.q(0.006, 0.004 + tipY * 0.4, 0.016, 0.002, 6);
    sh.poly(p.a);
    return sh;
  }

  // さかさま世界：空の物を自分の中心でくるりと回す
  function flipM(m, S, cx, cy) {
    var f = S.worldFlip || 0;
    return f > 0.001 ? M.mul(m, M.piv(cx || 0, cy || 0, Math.PI * F.ease(f), 1)) : m;
  }

  // ---------------------------------------------------------------- シーン構築
  F.buildScene = function () {
    var objs = [];
    function obj(o) {
      o.Ms = MsOf(o.z);
      o.st = { m: M.I(), vis: true };
      var bb = [Infinity, Infinity, -Infinity, -Infinity];
      for (var i = 0; i < o.parts.length; i++) {
        var p = o.parts[i];
        p.kind = p.kind || 'paper';
        if (p.t) p.tcss = F.rgb(p.t[0], p.t[1], p.t[2]);
        if (p.kind === 'cello') p.vcss = F.rgba(p.t[0], p.t[1] * 0.95, p.t[2] * 0.85, 0.42);
        if (p.sh) {
          var b = p.sh.bb;
          bb[0] = Math.min(bb[0], b[0]); bb[1] = Math.min(bb[1], b[1]);
          bb[2] = Math.max(bb[2], b[2]); bb[3] = Math.max(bb[3], b[3]);
        }
      }
      if (o.bbx) {
        bb[0] = Math.min(bb[0], o.bbx[0]); bb[1] = Math.min(bb[1], o.bbx[1]);
        bb[2] = Math.max(bb[2], o.bbx[2]); bb[3] = Math.max(bb[3], o.bbx[3]);
      }
      var mg = o.margin || 0.02;
      o.bb = [bb[0] - mg, bb[1] - mg, bb[2] + mg, bb[3] + mg];
      if (o.pup) o.update = function (st, S, dt) { F.play.pupUpdate(o, st, S, dt); };
      if (o.holes) {
        var cp = new Path2D();
        cp.rect(o.bb[0] - 1, o.bb[1] - 1, o.bb[2] - o.bb[0] + 2, o.bb[3] - o.bb[1] + 2);
        o.holes.emit(cp);
        o.clipPath = cp;
      }
      objs.push(o);
      return o;
    }

    // ============ 地面（人形と同じ深さ・細長い紙の帯をレールに立てる）
    (function () {
      var z = Z.chr, by = C.LY - 0.06, sh = new Shape(), rnd = F.rng(7);
      // 両端はなだらかに下げる（ライトが遠い時に帯の角が四角く見えないように）
      function top(x) { var e = Math.max(0, Math.abs(x) - 1.42); return F.groundY(x) - e * e * 1.6 - e * 0.15; }
      var p = new Pen(-1.85, by);
      for (var x = -1.85; x <= 1.851; x += 0.02) p.l(x, top(x));
      p.l(1.85, by);
      sh.poly(p.a);
      for (var i = 0; i < 72; i++) {
        var gx = -1.74 + i * 0.049 + (rnd() - 0.5) * 0.03, gy = top(gx) - 0.004;
        tuft(sh, rnd, gx, gy, 0.016 + rnd() * 0.028, 2 + ((rnd() * 3) | 0), 0.012);
        if (rnd() < 0.13 && Math.abs(gx) < 1.4) flower(sh, gx + 0.012, gy, 0.035 + rnd() * 0.02, 0.0085);
      }
      obj({ id: 'ground', z: z, parts: [{ sh: sh }], sprite: true, tableShadow: [-1.0, 1.0], rail: true, sticks: [[-1.25, by], [0, by], [1.25, by]] });
    })();

    // ============ 遠くの丘（トレーシングペーパー）
    (function () {
      var z = Z.back, by = BOT, sh = new Shape(), rnd = F.rng(21);
      function ridgeL(x) { return 1.02 + 0.24 * Math.exp(-Math.pow((x + 0.88) / 0.42, 2)) + 0.07 * Math.exp(-Math.pow((x + 1.45) / 0.3, 2)); }
      function ridgeR(x) { return 1.02 + 0.27 * Math.exp(-Math.pow((x - 1.02) / 0.38, 2)) + 0.05 * Math.exp(-Math.pow((x - 0.6) / 0.2, 2)); }
      var p = new Pen(-1.85, by), x;
      for (x = -1.85; x <= -0.18; x += 0.025) p.l(x, ridgeL(x));
      p.l(-0.18, by);
      sh.poly(p.a);
      p = new Pen(0.45, by);
      for (x = 0.45; x <= 1.85; x += 0.025) p.l(x, ridgeR(x));
      p.l(1.85, by);
      sh.poly(p.a);
      for (x = -1.7; x < -0.3; x += 0.055 + rnd() * 0.05) {
        if (rnd() < 0.6) pine(sh, rnd, x, ridgeL(x) - 0.01, 0.07 + rnd() * 0.07, 0.05 + rnd() * 0.02, 4);
        else roundTree(sh, rnd, x, ridgeL(x) - 0.01, 0.06 + rnd() * 0.05);
      }
      for (x = 0.6; x < 1.75; x += 0.055 + rnd() * 0.05) {
        if (rnd() < 0.6) pine(sh, rnd, x, ridgeR(x) - 0.01, 0.07 + rnd() * 0.08, 0.05 + rnd() * 0.02, 4);
        else roundTree(sh, rnd, x, ridgeR(x) - 0.01, 0.06 + rnd() * 0.05);
      }
      obj({
        id: 'hills', z: z, parts: [{ sh: sh, kind: 'trace', t: TRACE_FAR }], sprite: true,
        sticks: [[-1.25, BOT], [-0.55, BOT], [0.75, BOT], [1.45, BOT]], blocks: true, tableShadow: [-1.85, 1.85]
      });
    })();

    // ============ お城（丘はトレーシングペーパー、窓と門は琥珀色のセロハン）
    var castle = (function () {
      var z = Z.castle, AX = 0.16, AY = 1.04, bottom = BOT - AY;
      function hillV(u) {
        return 0.03 + 0.16 * Math.exp(-Math.pow(u / 0.5, 4)) + 0.05 * Math.exp(-Math.pow(u / 0.8, 2));
      }
      var hill = new Shape(), rnd = F.rng(5), u;
      var p = new Pen(-1.02, bottom);
      for (u = -1.02; u <= 1.081; u += 0.025) p.l(u, hillV(u));
      p.l(1.08, bottom);
      hill.poly(p.a);

      var trees = new Shape();
      roundTree(trees, rnd, -0.56, hillV(-0.56) - 0.012, 0.11);
      roundTree(trees, rnd, -0.47, hillV(-0.47) - 0.012, 0.075);
      pine(trees, rnd, -0.68, hillV(-0.68) - 0.01, 0.1, 0.055, 4);
      pine(trees, rnd, 0.54, hillV(0.54) - 0.012, 0.13, 0.06, 5);
      pine(trees, rnd, 0.64, hillV(0.64) - 0.012, 0.095, 0.05, 4);
      roundTree(trees, rnd, 0.73, hillV(0.73) - 0.012, 0.08);

      var body = new Shape();
      rect(body, -0.3, 0.16, 0.32, 0.39); // 城壁
      merlons(body, -0.3, 0.32, 0.39, 0.034, 0.03, 0.033);
      rect(body, -0.4, 0.14, -0.255, 0.585); // 左塔
      rect(body, -0.418, 0.575, -0.237, 0.6);
      cone(body, -0.425, -0.23, 0.598, 0.79);
      rect(body, 0.265, 0.14, 0.405, 0.545); // 右塔
      rect(body, 0.248, 0.535, 0.422, 0.56);
      cone(body, 0.24, 0.43, 0.558, 0.74);
      rect(body, -0.12, 0.35, 0.14, 0.7); // 天守
      merlons(body, -0.125, 0.145, 0.7, 0.03, 0.03, 0.03);
      cone(body, -0.14, 0.16, 0.725, 0.93);
      rect(body, -0.158, 0.55, -0.104, 0.79); // 小塔
      cone(body, -0.168, -0.094, 0.785, 0.875);
      rect(body, 0.124, 0.55, 0.178, 0.79);
      cone(body, 0.114, 0.188, 0.785, 0.875);
      // 旗竿
      rect(body, -0.3295, 0.77, -0.3255, 0.865);
      rect(body, 0.3335, 0.72, 0.3375, 0.81);
      rect(body, 0.008, 0.91, 0.012, 1.005);
      // 門前の階段
      for (var s = 0; s < 4; s++) rect(body, -0.06 - s * 0.012, 0.16 - s * 0.018, 0.08 + s * 0.012, 0.172 - s * 0.018);

      var holes = new Shape();
      archWin(holes, -0.05, 0.43, 0.036, 0.074);
      archWin(holes, 0.07, 0.43, 0.036, 0.074);
      holes.circle(0.01, 0.6, 0.026);
      archWin(holes, -0.3275, 0.41, 0.032, 0.066);
      archWin(holes, -0.3275, 0.26, 0.028, 0.052);
      archWin(holes, 0.335, 0.38, 0.032, 0.066);
      archWin(holes, 0.335, 0.24, 0.028, 0.052);
      archWin(holes, -0.19, 0.24, 0.03, 0.05);
      archWin(holes, 0.21, 0.24, 0.03, 0.05);
      archWin(holes, 0.01, 0.172, 0.086, 0.118); // 門
      archWin(holes, -0.142, 0.66, 0.018, 0.04);
      archWin(holes, 0.152, 0.66, 0.018, 0.04);

      var door = new Shape();
      rect(door, -0.04, 0.166, 0.06, 0.296);
      var flags = [
        { x: -0.3275, y: 0.865, len: 0.085, h: 0.04, ph: 0 },
        { x: 0.3355, y: 0.81, len: 0.075, h: 0.036, ph: 1.7 },
        { x: 0.01, y: 1.005, len: 0.1, h: 0.046, ph: 3.1 }
      ];
      var parts = [
        { sh: hill, kind: 'trace', t: TRACE_NEAR },
        { sh: trees },
        { sh: body, clip: true },
        { sh: holes, kind: 'cello', t: AMBER },
        { sh: door, live: true, xf: function (st) { return M.tr(0, 0.095 * st.door); } }
      ];
      flags.forEach(function (f) {
        parts.push({ dyn: function (st) { return flagShape(f.x, f.y, f.len, f.h, st.t, f.ph, 0.011 + 0.006 * st.wind); } });
      });
      return obj({
        id: 'castle', z: z, parts: parts, holes: holes, sprite: true, bbx: [-0.45, 0, 0.45, 1.06],
        windows: [[-0.05, 0.47], [0.07, 0.47], [0.01, 0.6], [-0.3275, 0.445], [-0.3275, 0.287], [0.335, 0.415],
          [0.335, 0.267], [-0.19, 0.266], [0.21, 0.266], [-0.142, 0.682], [0.152, 0.682]],
        door: [0.01, 0.23],
        sticks: [[-0.55, bottom], [0.6, bottom]], blocks: true, tableShadow: [AX - 1.0, AX + 1.05],
        update: function (st, S, dt) {
          st.t = S.t;
          st.wind = 0.5 + 0.5 * Math.sin(S.t * 0.31);
          st.door = (st.door || 0) + ((S.doorWant ? 1 : 0) - (st.door || 0)) * Math.min(1, dt * 1.6);
          st.m = M.tr(AX, AY);
        }
      });
    })();

    // ============ 手前の大きな木（光源に近い＝大きくぼやける）
    (function () {
      var z = Z.front, rnd = F.rng(31), sh = new Shape();
      var rx = -1.34;
      // 根元の土手と草
      var p = new Pen(-1.95, BOT);
      p.l(-1.95, 0.93).q(-1.4, 0.95, -1.12, 0.9, 8).q(-0.98, 0.87, -0.88, BOT + 0.005, 6);
      sh.poly(p.a);
      tuft(sh, rnd, -1.08, 0.885, 0.09, 6, 0.04);
      tuft(sh, rnd, -0.96, 0.865, 0.065, 5, 0.032);
      // 幹と太い枝
      F.limb(sh, rx, BOT, -1.27, 1.05, 0.2, 0.16, 0.03);
      F.limb(sh, -1.27, 1.05, -1.2, 1.5, 0.16, 0.12, -0.05);
      F.limb(sh, -1.2, 1.5, -0.95, 1.8, 0.1, 0.065, -0.12);
      F.limb(sh, -0.95, 1.8, -0.62, 1.98, 0.065, 0.035, -0.1);
      F.limb(sh, -0.62, 1.98, -0.45, 2.02, 0.035, 0.012, -0.1);
      F.limb(sh, -1.2, 1.5, -1.22, 2.25, 0.1, 0.05, 0.05);
      F.limb(sh, -1.25, 1.22, -1.0, 1.36, 0.06, 0.025, -0.2);
      var tw = { taper: 0.62, bend: 0.5, spread: 0.7, jit: 0.4, up: 0.1, lean: 0, lr: 0.72, p3: 0.3, leaf: 0.05, leafDepth: 0 };
      branchTree(sh, rnd, -0.95, 1.8, 0.16, 1.25, 0.04, 2, tw);
      branchTree(sh, rnd, -0.62, 1.98, 0.14, 0.55, 0.03, 2, tw);
      branchTree(sh, rnd, -1.21, 2.0, 0.16, 1.9, 0.04, 2, tw);
      // 葉のかたまり
      [[-0.48, 2.04, 0.075], [-0.62, 2.07, 0.1], [-0.79, 2.01, 0.11], [-0.95, 2.11, 0.13], [-1.1, 2.22, 0.15],
       [-1.3, 2.06, 0.16], [-0.76, 2.18, 0.1], [-1.34, 1.76, 0.12], [-1.05, 1.93, 0.1], [-0.99, 1.38, 0.065],
       [-0.6, 1.94, 0.045], [-0.86, 1.9, 0.05]].forEach(function (c) { leafCluster(sh, rnd, c[0], c[1], c[2]); });
      obj({
        id: 'treeL', z: z, parts: [{ sh: sh, xf: function (st) { return st.sway; } }], margin: 0.08,
        sprite: true, spriteXf: function (st) { return st.sway; },
        sticks: [[-1.3, BOT], [-0.95, BOT]], blocks: true, tableShadow: [-1.45, -0.9],
        update: function (st, S) {
          var a = 0.006 * Math.sin(S.t * 0.42) + 0.003 * Math.sin(S.t * 1.13 + 1);
          st.sway = M.piv(rx, BOT, a, 1);
          st.m = M.I();
        }
      });
    })();
    (function () {
      var z = Z.front, rnd = F.rng(41), sh = new Shape(), px = 1.17;
      var p = new Pen(0.86, BOT);
      p.q(0.98, 0.9, 1.15, 0.905, 6).q(1.5, 0.92, 1.95, 0.9, 6).l(1.95, BOT);
      sh.poly(p.a);
      tuft(sh, rnd, 0.98, 0.875, 0.08, 5, 0.04);
      tuft(sh, rnd, 0.9, 0.855, 0.06, 4, 0.03);
      F.limb(sh, px, BOT, px, 0.95, 0.11, 0.09, 0);
      pine(sh, rnd, px, 0.86, 1.47, 0.52, 8, 0.09);
      obj({
        id: 'treeR', z: z, parts: [{ sh: sh, xf: function (st) { return st.sway; } }], margin: 0.08,
        sprite: true, spriteXf: function (st) { return st.sway; },
        sticks: [[px, BOT], [0.95, BOT]], blocks: true, tableShadow: [0.9, 1.45],
        update: function (st, S) {
          var a = 0.005 * Math.sin(S.t * 0.37 + 2) + 0.0025 * Math.sin(S.t * 1.31);
          st.sway = M.piv(px, BOT, a, 1);
          st.m = M.I();
        }
      });
    })();

    // ============ 女の子（ランタンを持つ）
    var child = (function () {
      var leg = new Shape();
      F.limb(leg, 0, 0.082, 0.0, 0.008, 0.017, 0.012, 0);
      leg.ellipse(0.007, 0.0062, 0.0135, 0.0065, 0);
      var body = new Shape();
      var p = new Pen(-0.054, 0.058).q(-0.002, 0.049, 0.05, 0.06, 6).l(0.024, 0.14).q(0, 0.147, -0.026, 0.14, 4);
      body.poly(p.a);
      body.poly([-0.008, 0.138, 0.008, 0.138, 0.007, 0.162, -0.007, 0.162]);
      body.circle(0.002, 0.181, 0.027);
      body.circle(0.026, 0.177, 0.0065);
      body.circle(-0.027, 0.192, 0.015);
      body.ellipse(-0.002, 0.197, 0.029, 0.017, 0.25);
      body.poly([-0.03, 0.205, -0.052, 0.221, -0.049, 0.195]);
      body.poly([-0.03, 0.205, -0.02, 0.227, -0.012, 0.207]);
      var backArm = new Shape();
      F.limb(backArm, -0.004, 0.134, -0.03, 0.09, 0.013, 0.009, 0.1);
      var frontArm = new Shape();
      F.limb(frontArm, 0.006, 0.134, 0.05, 0.112, 0.013, 0.01, -0.1);
      F.limb(frontArm, 0.044, 0.104, 0.108, 0.212, 0.0065, 0.0045, 0);
      var lp = new Shape();
      F.limb(lp, 0, 0.002, 0, -0.027, 0.0026, 0.0026, 0, false);
      lp.poly([-0.019, -0.026, 0.019, -0.026, 0.016, -0.035, -0.016, -0.035]);
      lp.poly([-0.017, -0.078, 0.017, -0.078, 0.02, -0.087, -0.02, -0.087]);
      rect(lp, -0.018, -0.08, -0.012, -0.033);
      rect(lp, 0.012, -0.08, 0.018, -0.033);
      rect(lp, -0.0016, -0.08, 0.0016, -0.033);
      lp.circle(0, -0.09, 0.0035);
      var lc = new Shape();
      rect(lc, -0.0125, -0.0795, 0.0125, -0.0335);
      function armXf(st) { return M.piv(0.006, 0.134, st.armA, 1); }
      function lantXf(st) { return M.mul(armXf(st), M.trs(0.108, 0.212, st.swing, 1, 1)); }
      return obj({
        id: 'child', z: Z.chr, margin: 0.03, bbx: [-0.06, -0.01, 0.16, 0.26],
        parts: [
          { sh: backArm },
          { sh: leg, xf: function (st) { return M.piv(0, 0.082, -st.legA, 1); } },
          { sh: body },
          { sh: leg, xf: function (st) { return M.piv(0, 0.082, st.legA, 1); } },
          { sh: frontArm, xf: armXf },
          { sh: lc, kind: 'cello', t: LANT, xf: lantXf },
          { sh: lp, xf: lantXf }
        ],
        sticks: [[0.0, 0.03]],
        // 操作用の情報：箱（足もとが y=0）、回転の中心、逆さまの時の棒の位置、ふだんの場所
        pup: { kind: 'child', box: [-0.06, 0, 0.12, 0.23], ctr: [0.03, 0.115], stickAlt: [0.0, 0.2], homeX: -0.86, face: 1, h: 0.23 },
        // おまかせの動き（もとの劇）：城の前で止まってランタンを掲げ、扉が開く
        auto: function (st, S, dt) {
          var walking = false;
          st.face = 1;
          if (st.mode === 'idle') { st.mode = 'wait'; st.timer = 0; }
          if (st.mode === 'wait') { st.timer += dt; if (st.timer > 3) st.mode = 'walk'; }
          else if (st.mode === 'walk') {
            st.x += 0.066 * dt; walking = true;
            if (!st.paused && st.x > 0.0 && st.x < 0.12) { st.mode = 'pause'; st.timer = 0; }
            if (st.x > 1.62) { st.mode = 'away'; st.timer = 0; }
          } else if (st.mode === 'pause') {
            st.timer += dt;
            if (st.timer > 6.5) { st.mode = 'walk'; st.paused = true; }
          } else if (st.mode === 'away') {
            st.timer += dt;
            if (st.timer > 2.5) { st.x = -1.62; st.paused = false; st.mode = 'walk'; }
          }
          st.walking = walking;
          // ランタンをゆっくり上げ下げ（いちばん高い時に触ると上手に入れる）
          st.raise = st.mode === 'pause' ? F.sstep(0.3, 1.2, st.timer) * (1 - F.sstep(5.4, 6.3, st.timer)) * (0.6 + 0.4 * Math.sin((st.timer - 1.2) * 2.2)) : 0;
          st.autoDoor = st.mode === 'pause' && st.timer > 1.2 && st.timer < 5.6;
        },
        // 再開する時の調整（いまの場所から劇に戻る）
        resume: function (st) {
          st.mode = 'wait'; st.timer = 2.0;
          st.paused = st.x > 0.12;
          if (st.x > 1.62) { st.mode = 'away'; st.timer = 0; }
        },
        anim: function (st, S, dt) {
          if (st.walking) st.ph += dt * 6.2;
          var tl = st.walking ? 0.36 * Math.sin(st.ph) : 0;
          if (st.riding) tl = 0.55;
          if (st.dance > 0.01) tl = F.lerp(tl, 0.3 * Math.sin(st.dph), st.dance);
          if (st.kick) tl = 0.5 * Math.sin(S.t * 9);
          st.legA += (tl - st.legA) * Math.min(1, dt * 8);
          var arm = -0.04 + 0.6 * (st.raise || 0) + (st.walking ? 0.05 * Math.sin(st.ph * 2) : 0.02 * Math.sin(S.t * 0.9));
          if (st.dance > 0.01) arm = F.lerp(arm, 0.35 + 0.35 * Math.sin(st.dph * 0.5), st.dance);
          st.armA += (arm - st.armA) * Math.min(1, dt * 10);
          st.swing = -st.armA + (st.walking ? 0.16 : 0.05) * Math.sin(S.t * 2.7) + (st.swingK || 0);
          st.yoff = st.walking ? 0.004 * Math.abs(Math.sin(st.ph)) - 0.002 : -0.002;
        }
      });
    })();

    // ============ うさぎ（女の子についてぴょんぴょん）
    (function () {
      var sh = new Shape();
      sh.ellipse(-0.005, 0.03, 0.037, 0.026, 0.15);
      sh.ellipse(-0.019, 0.017, 0.023, 0.016, 0);
      sh.ellipse(-0.004, 0.004, 0.021, 0.0052, 0);
      sh.ellipse(0.027, 0.009, 0.008, 0.012, 0.2);
      sh.circle(0.033, 0.058, 0.019);
      sh.ellipse(0.049, 0.054, 0.009, 0.0075, 0);
      sh.circle(-0.043, 0.037, 0.011);
      var ears = new Shape();
      ears.ellipse(0.022, 0.093, 0.0078, 0.028, 0.32);
      ears.ellipse(0.035, 0.091, 0.0072, 0.027, 0.08);
      var rabbit = obj({
        id: 'rabbit', z: Z.chr, margin: 0.02, bbx: [-0.06, -0.01, 0.07, 0.13],
        parts: [{ sh: sh }, { sh: ears, xf: function (st) { return M.piv(0.03, 0.07, st.ear, 1); } }],
        sticks: [[-0.004, 0.02]],
        pup: { kind: 'rabbit', box: [-0.055, 0, 0.06, 0.12], ctr: [0.0, 0.055], stickAlt: [-0.004, 0.09], homeX: -0.56, face: 1, h: 0.12 },
        // おまかせ：女の子のあとをぴょんぴょんついていく
        auto: function (st, S, dt) {
          var c = child.st;
          st.face = 1;
          var target = (c.x !== undefined ? c.x : -0.86) - 0.3;
          if (target - st.x > 0.9 || target - st.x < -0.9) { st.x = target; st.hop = -1; }
          var yoff = 0;
          if (st.hop < 0) {
            st.rest -= dt;
            st.tilt *= 0.85;
            if (st.rest <= 0 && Math.abs(target - st.x) > 0.04) {
              st.hop = 0; st.hx0 = st.x; st.hx1 = st.x + F.clamp(target - st.x, -0.1, 0.1);
            }
          }
          if (st.hop >= 0) {
            st.hop += dt / 0.42;
            var h = Math.min(1, st.hop);
            st.x = F.lerp(st.hx0, st.hx1, F.ease(h));
            yoff = 0.032 * Math.sin(Math.PI * h);
            st.tilt = 0.25 * Math.cos(Math.PI * h) * Math.sin(Math.PI * h) * 2;
            if (st.hop >= 1) { st.hop = -1; st.rest = 0.12 + Math.random() * 0.2; }
          }
          st.ayoff = yoff;
        },
        resume: function (st) { st.hop = -1; st.rest = 0.3; },
        anim: function (st, S, dt) {
          st.ear = 0.12 * Math.max(0, Math.sin(S.t * 1.3)) * Math.max(0, Math.sin(S.t * 5.1));
          if (st.dance > 0.01) st.ear += st.dance * 0.25 * Math.sin(st.dph);
          if (st.ctl !== 'auto') { st.ayoff = 0; st.tilt *= 0.85; }
          st.yoff = (st.ayoff || 0) - 0.002;
        }
      });
    })();

    // ============ しか（右から来て草を食べる）
    (function () {
      var body = new Shape();
      body.ellipse(0, 0.135, 0.075, 0.035, 0);
      body.ellipse(0.048, 0.132, 0.036, 0.034, 0);
      body.ellipse(-0.05, 0.14, 0.035, 0.032, 0);
      body.ellipse(-0.082, 0.158, 0.013, 0.008, 0.6);
      var legF = new Shape(), legH = new Shape();
      F.limb(legF, 0, 0, 0.004, -0.06, 0.016, 0.01, 0.05);
      F.limb(legF, 0.004, -0.06, 0.0, -0.118, 0.01, 0.0075, -0.05);
      F.limb(legH, 0, 0, -0.012, -0.055, 0.02, 0.011, -0.1);
      F.limb(legH, -0.012, -0.055, 0.0, -0.118, 0.011, 0.0075, 0.08);
      var head = new Shape();
      F.limb(head, 0.05, 0.145, 0.09, 0.215, 0.036, 0.022, 0.08);
      head.ellipse(0.106, 0.222, 0.026, 0.0145, -0.35);
      head.ellipse(0.126, 0.212, 0.012, 0.0085, -0.45);
      head.ellipse(0.086, 0.243, 0.014, 0.0055, 0.55);
      F.limb(head, 0.097, 0.236, 0.09, 0.29, 0.0055, 0.003, 0.1);
      F.limb(head, 0.092, 0.262, 0.072, 0.28, 0.004, 0.0025, 0.1);
      F.limb(head, 0.091, 0.276, 0.108, 0.297, 0.0038, 0.0024, -0.1);
      function lg(px, py, ph, st) { return M.mul(M.tr(px, py), M.trs(0, 0, st.walk * 0.32 * Math.sin(st.ph + ph), 1, 1)); }
      obj({
        id: 'deer', z: Z.chr, margin: 0.03, bbx: [-0.1, -0.01, 0.14, 0.31],
        parts: [
          { sh: legH, xf: function (st) { return lg(-0.045, 0.12, Math.PI, st); } },
          { sh: legF, xf: function (st) { return lg(0.04, 0.12, 0, st); } },
          { sh: body },
          { sh: head, xf: function (st) { return M.piv(0.05, 0.145, -1.3 * st.graze + 0.05 * st.look + (st.nod || 0), 1); } },
          { sh: legH, xf: function (st) { return lg(-0.055, 0.12, 0, st); } },
          { sh: legF, xf: function (st) { return lg(0.052, 0.12, Math.PI, st); } }
        ],
        sticks: [[0, 0.11]],
        pup: { kind: 'deer', box: [-0.095, 0, 0.135, 0.3], ctr: [0.02, 0.15], stickAlt: [0.0, 0.2], homeX: 0.86, face: -1, h: 0.3 },
        // おまかせ：草を食べる → きょろきょろ → 向きを変えて少し歩く（舞台の右半分をうろうろ）
        auto: function (st, S, dt) {
          var walking = false, grazeT = 0;
          st.timer += dt;
          if (st.mode === 'idle') { st.mode = 'graze'; st.timer = 0; }
          if (st.mode === 'graze') { grazeT = F.sstep(0, 1.5, st.timer) * (1 - F.sstep(7, 8.5, st.timer)); if (st.timer > 9) { st.mode = 'look'; st.timer = 0; } }
          else if (st.mode === 'look') { st.look = Math.sin(st.timer * 1.6); if (st.timer > 3) { st.mode = 'turn'; st.timer = 0; st.face = -st.face; } }
          else if (st.mode === 'turn') { if (st.timer > 1.2) { st.mode = 'stroll'; st.timer = 0; st.walkFor = 2 + Math.random() * 2; } }
          else if (st.mode === 'stroll') {
            st.x += 0.05 * dt * st.face; walking = true;
            if ((st.face < 0 && st.x < 0.35) || (st.face > 0 && st.x > 1.12)) { st.face = -st.face; }
            if (st.timer > st.walkFor) { st.mode = 'graze'; st.timer = 0; }
          }
          if (st.mode !== 'look') st.look *= 0.9;
          st.grazeT = grazeT;
          st.walking = walking;
        },
        resume: function (st) { st.mode = 'look'; st.timer = 1.5; },
        anim: function (st, S, dt) {
          var gT = st.ctl === 'auto' ? (st.grazeT || 0) : 0;
          if (st.ctl !== 'auto') st.look *= 0.9;
          st.graze += (gT - st.graze) * Math.min(1, dt * 3);
          var w = st.walking ? 1 : st.paddle ? 1 : 0;
          st.walk += (w - st.walk) * Math.min(1, dt * 4);
          if (st.walking || st.paddle) st.ph += dt * (st.paddle ? 9 : 5.5);
          st.nod = st.dance > 0.01 ? st.dance * 0.18 * Math.sin(st.dph) : 0;
          st.yoff = st.walking ? 0.003 * Math.abs(Math.sin(st.ph)) : 0;
        }
      });
    })();

    // ============ 月（黄色いセロハンに、もちつきうさぎ）
    (function () {
      var R = 0.126, ring = new Shape();
      ring.ring(0, 0, R, R - 0.018);
      var disc = new Shape();
      disc.circle(0, 0, R - 0.017);
      var bun = new Shape();
      bun.ellipse(-0.03, -0.068, 0.03, 0.026, 0.1);
      bun.circle(-0.012, -0.035, 0.017);
      bun.ellipse(-0.022, -0.004, 0.0062, 0.022, -0.35);
      bun.ellipse(-0.01, -0.006, 0.0058, 0.021, -0.1);
      bun.circle(-0.058, -0.06, 0.009);
      F.limb(bun, 0.005, -0.06, 0.04, -0.03, 0.007, 0.006, 0);
      F.limb(bun, 0.028, -0.008, 0.056, -0.05, 0.004, 0.004, 0);
      bun.ellipse(0.028, -0.006, 0.012, 0.0075, -0.95);
      bun.poly([0.03, -0.112, 0.075, -0.112, 0.068, -0.075, 0.037, -0.075]);
      rect(bun, -0.07, -0.12, 0.09, -0.098);
      obj({
        id: 'moon', z: Z.sky, margin: 0.02,
        parts: [{ sh: disc, kind: 'cello', t: MOONC }, { sh: ring }, { sh: bun }],
        thread: [0, R],
        update: function (st, S) {
          var d = S.revealT >= 0 ? F.ease((S.revealT - 1.4) / 5.5) : 0;
          var y = F.lerp(3.6, 1.79, d) + (S.moonLift || 0), sw = 0.012 * Math.sin(S.t * 0.55) * d + (S.moonSwing || 0);
          st.m = flipM(M.trs(0.6 + (S.moonDX || 0) + sw, y, sw * 0.4, 1, 1), S);
          st.vis = d > 0;
        }
      });
    })();

    // ============ 雲（青いセロハン）
    [{ x: -0.42, y: 1.97, w: 0.36, h: 0.13, d: 2.6, seed: 1.0, amp: 0.16, f: 0.045 },
     { x: 0.98, y: 2.02, w: 0.3, h: 0.11, d: 3.6, seed: 2.6, amp: 0.1, f: 0.06 }].forEach(function (c, i) {
      var out = new Shape(), inn = new Shape();
      out.poly(cloudPoly(c.w, c.h, [1, 1], c.seed));
      inn.poly(cloudPoly(c.w, c.h, [1 - 0.032 / c.w, 1 - 0.032 / c.h], c.seed));
      obj({
        id: 'cloud' + i, z: Z.sky, holes: inn, margin: 0.02,
        parts: [{ sh: out, clip: true }, { sh: inn, kind: 'cello', t: CLOUDC }],
        thread: [0, c.h * 0.45],
        update: function (st, S) {
          var d = S.revealT >= 0 ? F.ease((S.revealT - c.d) / 5) : 0;
          var tp = Math.max(0, S.tp);
          var x = c.x + c.amp * Math.sin(tp * c.f + i);
          st.m = flipM(M.tr(x, F.lerp(3.7, c.y, d)), S);
          st.vis = d > 0;
        }
      });
    });

    // ============ 星（金色セロハン、糸でくるくる回る）
    [{ x: -0.3, y: 1.72, r: 0.058, d: 3.2, sp: 0.9, col: GOLD },
     { x: 0.36, y: 2.05, r: 0.05, d: 4.0, sp: 1.15, col: GOLD },
     { x: -0.02, y: 1.98, r: 0.042, d: 4.6, sp: 0.75, col: ROSE },
     { x: 0.92, y: 1.44, r: 0.045, d: 5.2, sp: 1.3, col: GOLD }].forEach(function (s, i) {
      var out = new Shape(), inn = new Shape();
      out.poly(starPoly(0, 0, s.r, s.r * 0.48, 0));
      inn.poly(starPoly(0, 0, s.r * 0.66, s.r * 0.31, 0));
      obj({
        id: 'star' + i, z: Z.sky, holes: inn, margin: 0.01,
        parts: [{ sh: out, clip: true }, { sh: inn, kind: 'cello', t: s.col }],
        thread: [0, s.r],
        update: function (st, S) {
          var d = S.revealT >= 0 ? F.ease((S.revealT - s.d) / 4.5) : 0;
          st.spinA = (st.spinA || 0) + (st.boost || 0) * 0.016;
          if (st.boost) st.boost *= 0.97;
          var sx = Math.cos(S.t * s.sp + i * 1.9 + st.spinA);
          sx = (sx >= 0 ? 1 : -1) * Math.max(0.06, Math.abs(sx));
          var y = F.lerp(3.5, s.y, d) + 0.008 * Math.sin(S.t * 0.8 + i);
          st.m = flipM(M.trs(s.x, y, 0, sx, 1), S);
          st.vis = d > 0;
        }
      });
    });

    // ============ 鳥（糸で吊るして横切る）
    [0, 1, 2].forEach(function (k) {
      obj({
        id: 'bird' + k, z: Z.bird, margin: 0.01, bbx: [-0.07, -0.075, 0.065, 0.075],
        parts: [{ dyn: function (st) { return birdShape(st.flap); } }],
        thread: [0.0, 0.01],
        update: function (st, S) {
          st.vis = false;
          if (S.phase !== 'play') return;
          var P = 21, u = (S.tp - 7 - k * 0.9) % P;
          if (S.tp - 7 - k * 0.9 < 0 || u > 14) return;
          st.vis = true;
          var x = 1.7 - (3.5 * u) / 14 + [0, 0.13, 0.24][k];
          var y = [1.74, 1.82, 1.69][k] + 0.035 * Math.sin(u * 0.9 + k * 2);
          st.flap = Math.sin(S.t * 8.5 + k * 1.3);
          st.m = flipM(M.trs(x, y + 0.008 * st.flap, 0.05 * Math.sin(u * 0.9 + k * 2), -1.45, 1.45), S);
          st.bx = x; st.by = y;
        }
      });
    });

    objs.sort(function (a, b) { return a.z - b.z; });
    return objs;
  };
})();
