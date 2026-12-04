/* 影絵劇場 f67 — あそび（余韻の舞台を「操る劇」にする）
 *  人形の影をつかんで動かす／下へ引くとランプに近づく（大きくなる → 近すぎるとぼやける・ゆげ）
 *  長押しで人形を回す（逆さま・たおれる）／タップの回数でぴょん・ふりむく・くるくる・バタン
 *  影を重ねると合体（しかに乗る・頭にうさぎ・しかうさぎ）／ランプを叩く・揺らすと影が踊る（やりすぎると電球がゆるむ）
 *  終わり方：お城（ひとり・しかに乗って・うさぎと）・月のうさぎ・ダンスパーティー・さかさま世界
 *  幕が閉じて星の数（大成功／ふつう／いまいち）とシール帳。シールは localStorage に保存。 */
(function () {
  'use strict';
  var F = window.F67, C = F.C, M = F.M;
  var P = (F.play = {});
  var K = null; // main.js から受け取る道具（視点・ランプ・状態）
  var pups = [], PK = {}, grabs = {}, fx = [];
  var TAU = Math.PI * 2, HP = Math.PI / 2;
  var A = function () { return F.audio; };

  // ------------------------------------------------------------ 保存（シール帳）
  var SAVE_KEY = 'f67-kagee-v1';
  var save = { got: {}, shows: 0 };
  try {
    var raw = window.localStorage && localStorage.getItem(SAVE_KEY);
    if (raw) { var sv = JSON.parse(raw); if (sv && typeof sv.got === 'object') save = { got: sv.got, shows: sv.shows || 0 }; }
  } catch (e) { /* 保存できなくても遊べる */ }
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* noop */ } }

  // 結果の一覧（kind: end=終わり方, good=上手, fun=イタズラ, oops=失敗）
  var RES = [
    { id: 'castle', kind: 'end' }, { id: 'castleRide', kind: 'end' }, { id: 'castleHug', kind: 'end' },
    { id: 'moon', kind: 'end' }, { id: 'party', kind: 'end' }, { id: 'world', kind: 'end' },
    { id: 'giant', kind: 'good' }, { id: 'ride', kind: 'good' }, { id: 'hug', kind: 'good' }, { id: 'dance', kind: 'good' },
    { id: 'chimera', kind: 'fun' }, { id: 'upside', kind: 'fun' }, { id: 'fly', kind: 'fun' }, { id: 'peek', kind: 'fun' }, { id: 'spin', kind: 'fun' },
    { id: 'blob', kind: 'oops' }, { id: 'steam', kind: 'oops' }, { id: 'fall', kind: 'oops' }, { id: 'bulb', kind: 'oops' }, { id: 'bonk', kind: 'oops' }
  ];
  var RK = {};
  RES.forEach(function (r, i) { r.i = i; RK[r.id] = r; });
  var show = newShow();
  function newShow() { return { got: {}, order: [], last: {} }; }

  // ------------------------------------------------------------ 光と影の幾何
  function lampL() { return K ? K.lamp.z : C.L_SHOW; }
  function lampBX() { return K ? K.lamp.bx : 0; }
  function Mc(z) { var L = lampL(); return L / Math.max(0.012, L - z); }
  // 足もとの影が地面の帯の影に乗るように、近づけた人形は少し下げて持つ
  function baseY(o, x, z) { return C.LY + (Mc(o.z) / Mc(z)) * (F.groundY(x) - C.LY); }
  function sshOf(o, z) {
    var m = Mc(z), k = m / o.Ms;
    return [k, 0, 0, k, lampBX() * (1 - m), C.LY * (1 - k)];
  }
  // 影のぼけ具合（ぼけ幅 ÷ 影の高さ）と大きさ（ふだんの何倍か）
  // 電球のすぐそばでは、ガラスのにじみ全体が光源になる＝影がぼやける（人形の大きさに合わせて、どれも「灰色のもや」になる程度）
  var NEAR = 0.07;
  function extraR(o) { return o.pup ? 0.04 * o.pup.h * F.sstep(0.16, NEAR, lampL() - o.st.z) : 0; }
  P.extraR = extraR;
  function blurRatio(o) {
    var z = o.st.z, m = Mc(z), k = m / o.Ms;
    return (2 * (C.R_SRC + extraR(o)) * (m - 1)) / (o.pup.h * k);
  }
  function sizeRatio(o) { return Mc(o.st.z) / Mc(o.z); }
  function lrOf(o, r) {
    var B = o.pup.box, c = o.pup.ctr;
    return (B[1] - c[1]) + Math.abs(Math.cos(r)) * (B[3] - B[1]) / 2 + Math.abs(Math.sin(r)) * (B[2] - B[0]) / 2;
  }
  function angDiff(a, b) { var d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
  function upright(st) { return Math.cos(st.rot) > 0.7; }
  function upsideDown(st) { return Math.cos(st.rot) < -0.7; }

  // ------------------------------------------------------------ 人形の状態
  function initPup(o) {
    var st = o.st, p = o.pup;
    st.init = 1; st.x = p.homeX; st.lift = 0; st.vy = 0; st.z = o.z; st.rot = 0; st.rotT = 0; st.tilt = 0;
    st.face = p.face; st.sx = p.face; st.ctl = 'auto'; st.link = null; st.touchT = 99; st.taps = [];
    st.heat = 0; st.blobT = 0; st.giantT = 0; st.spin = 0; st.spinPh = 0; st.dance = 0; st.dph = 0;
    st.walking = false; st.mode = 'idle'; st.timer = 0; st.ph = 0; st.legA = 0; st.armA = -0.04; st.swing = 0;
    st.raise = 0; st.paused = false; st.hop = -1; st.rest = 0; st.ear = 0; st.graze = 0; st.look = 0; st.walk = 0;
    st.yoff = 0; st.fallen = false; st.vx = 0; st.lastX = st.x; st.dropH = 0; st.hopDX = 0; st.noLink = 0;
    st.vis = true; st.rotating = false; st.steaming = false; st.blobbed = false; st.giantDone = false; st.droop = 0;
    st.floaty = 0; st.doorT = 0; st.doorCool = 0; st.moonT = 0; st.justRel = 0; st.relSpeed = 0; st.shV = 0;
    st.riding = false; st.kick = false; st.paddle = false; st.fly = null; st.dizzyFall = false; st.wig = 0;
  }
  function compose(o, st) {
    var c = o.pup.ctr, r = st.rot + st.tilt + st.droop + st.wig;
    var by = baseY(o, st.x, st.z) + st.lift + (st.yoff || 0) + lrOf(o, r);
    var sx = Math.abs(st.sx) < 0.05 ? (st.sx < 0 ? -0.05 : 0.05) : st.sx;
    st.m = M.mul(M.tr(st.x, by), M.mul(M.piv(c[0] * sx, c[1], r, 1, 1), [sx, 0, 0, 1, 0, 0]));
  }
  function composeLink(o, st) {
    var L = st.link, to = L.to.st;
    st.m = M.mul(to.m, M.mul(M.tr(L.off[0], L.off[1]), M.piv(0, 0, st.wig, 1)));
    st.z = to.z; st.x = st.m[4]; st.vis = to.vis;
    st.rot = to.rot; st.sx = to.sx >= 0 ? 1 : -1;
  }

  P.pupUpdate = function (o, st, S, dt) {
    if (!st.init) initPup(o);
    st.touchT += dt;
    if (S.phase !== 'play') {
      st.walking = false; st.raise = 0;
      o.anim(st, S, dt);
      compose(o, st);
      return;
    }
    st.noLink = Math.max(0, st.noLink - dt);
    st.justRel = Math.max(0, st.justRel - dt);
    st.wig *= Math.max(0, 1 - dt * 6);
    if (st.ctl === 'link') {
      st.walking = false;
      st.riding = st.link.type === 'ride';
      o.anim(st, S, dt);
      return; // 位置は post で親から決める
    }
    st.riding = false;
    if (st.ctl === 'auto') {
      o.auto(st, S, dt);
      st.z += (o.z - st.z) * Math.min(1, dt * 1.0);
    } else if (st.ctl === 'held') {
      var k = Math.min(1, dt * 16);
      st.x += (st.tx - st.x) * k; st.lift += (st.tl - st.lift) * k; st.z += (st.tz - st.z) * k;
      st.vy = 0;
    } else if (st.ctl === 'fly' && st.fly) {
      var b = st.fly.bird.st;
      st.fly.t += dt;
      if (!b.vis || st.fly.t > 3.2) { st.ctl = 'free'; st.fly = null; st.floaty = 2.0; st.dropH = 0; }
      else { var bs = M.ap(sshOf(st.fly.bird, st.fly.bird.z), b.bx, b.by); placeShadow(o, bs[0] + st.fly.dx, bs[1] - 0.1, st.z); }
    } else if (st.ctl === 'free' || st.ctl === 'fall') {
      if (st.ctl === 'free' && st.touchT > 9 && S.idleT > 4 && !fin) {
        st.ctl = 'auto';
        if (o.resume) o.resume(st);
      }
      if (st.ctl === 'fall' && st.touchT > 30 && !fin) standUp(o, st, true);
    }
    // 重力（ぴょん・落下）
    if (st.ctl !== 'held' && st.ctl !== 'fin' && st.ctl !== 'fly') {
      if (st.lift > 0 || st.vy > 0) {
        var gr = st.floaty > 0 ? 0.9 : 4.2;
        st.floaty = Math.max(0, st.floaty - dt);
        st.vy -= gr * dt;
        if (st.floaty > 0) st.vy = Math.max(st.vy, -0.25);
        st.lift += st.vy * dt;
        st.x += (st.hopDX || 0) * dt;
        if (st.lift <= 0) land(o, st);
      } else st.lift = 0;
    }
    var vx = (st.x - st.lastX) / Math.max(dt, 1e-4);
    st.lastX = st.x;
    st.vx += (vx - st.vx) * Math.min(1, dt * 8);
    if (st.ctl !== 'auto' && st.ctl !== 'fin') st.walking = Math.abs(st.vx) > 0.05 && st.lift < 0.02 && !st.fallen && upright(st);
    // 向き（くるくる回る時は紙をひらひら回すように）
    if (st.spin > 0) {
      st.spin -= dt; st.spinPh += dt * 15;
      st.sx = st.face * Math.cos(st.spinPh);
      if (st.spin <= 0) {
        st.spinPh = 0;
        if (st.dizzyFall) { st.dizzyFall = false; fallOver(o, st); }
      }
    } else st.sx += (st.face - st.sx) * Math.min(1, dt * 6);
    if (!st.rotating) st.rot += angDiff(st.rotT, st.rot) * Math.min(1, dt * 7);
    st.droop += ((st.steaming ? 0.28 * (st.face > 0 ? -1 : 1) : 0) - st.droop) * Math.min(1, dt * 2);
    var zmax = lampL() - NEAR;
    if (st.z > zmax) st.z = zmax;
    if (st.z < 0.3) st.z = 0.3;
    st.x = F.clamp(st.x, -1.7, 1.7);
    // ダンス（ランプの揺れに合わせて跳ねる）
    var dOn = (danceOn() || (fin && fin.kind === 'party')) && !st.fallen;
    st.dance += ((dOn ? 1 : 0) - st.dance) * Math.min(1, dt * 3);
    st.dph = dancePh * 2 + o.pup.h * 9;
    st.kick = upsideDown(st) && !st.fallen && (st.walking || st.ctl === 'auto');
    st.paddle = o.pup.kind === 'deer' && upsideDown(st) && !st.fallen;
    o.anim(st, S, dt);
    if (st.dance > 0.01) {
      st.yoff += st.dance * 0.022 * Math.abs(Math.sin(st.dph));
      st.tilt = st.dance * 0.12 * Math.sin(st.dph * 0.5);
    } else if (o.pup.kind !== 'rabbit') st.tilt *= Math.max(0, 1 - dt * 5);
    compose(o, st);
  };

  function land(o, st) {
    var h = st.dropH || 0;
    st.lift = 0; st.vy = 0; st.hopDX = 0; st.dropH = 0;
    if (st.ctl === 'fin') return;
    if (h > 0.3 && !st.fallen) { A().thud(); fallOver(o, st); }
    else if (h > 0.06) { A().pon(); st.wig = 0.15; }
  }
  function fallOver(o, st) {
    if (st.fallen) return;
    if (st.ctl === 'link') unlink(o);
    st.fallen = true; st.ctl = 'fall'; st.touchT = 0;
    var n = Math.round(st.rot / HP);
    if (n % 2 === 0) n += (st.face > 0 ? 1 : -1);
    st.rotT = n * HP;
    A().thud();
    var c = shadowCenter(o);
    result('fall', 0, c[0], c[1]);
    addFx({ type: 'swirl', o: o, dur: 3.2 });
  }
  function standUp(o, st, quiet) {
    st.fallen = false; st.ctl = 'free'; st.touchT = 0;
    st.rotT = Math.round(st.rot / TAU) * TAU;
    st.vy = 0.7; st.dropH = 0; st.hopDX = 0;
    if (!quiet) { A().boing(1.2); fixedFx(o); }
  }
  function fixedFx(o) {
    var c = shadowTop(o);
    for (var i = 0; i < 5; i++) addFx({ type: 'spark', x: c[0] + (Math.random() - 0.5) * 0.2, y: c[1] + Math.random() * 0.1, dur: 0.8 + Math.random() * 0.4, d: i * 0.06 });
    A().sparkle();
  }

  // 影の位置から人形の位置を決める（影の足もとを (wx,wy) に）
  function placeShadow(o, wx, wy, z) {
    var st = o.st, m = Mc(z), k = m / o.Ms;
    var x = (wx - lampBX() * (1 - m)) / k, y = (wy - C.LY * (1 - k)) / k;
    st.x = x; st.z = z;
    st.lift = y - baseY(o, x, z) - (st.yoff || 0) - lrOf(o, st.rot + st.tilt + st.droop);
  }

  // ------------------------------------------------------------ 影の箱（世界座標・幕の面）
  function shadowBox(o) {
    var T = M.mul(sshOf(o, o.st.z), o.st.m), B = o.pup.box;
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (var i = 0; i < 4; i++) {
      var q = M.ap(T, i & 1 ? B[2] : B[0], i & 2 ? B[3] : B[1]);
      if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0];
      if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1];
    }
    return [x0, y0, x1, y1];
  }
  function shadowCenter(o) { var b = shadowBox(o); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; }
  function shadowTop(o) { var b = shadowBox(o); return [(b[0] + b[2]) / 2, b[3]]; }
  // 実物（机の上）の箱（キャンバス座標）
  function physBox(o) {
    var T = M.mul(K.physOf(o), o.st.m), B = o.pup.box, z = o.st.z;
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (var i = 0; i < 4; i++) {
      var w = M.ap(T, i & 1 ? B[2] : B[0], i & 2 ? B[3] : B[1]), q = K.vPt(w[0], w[1], z);
      if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0];
      if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1];
    }
    return [x0, y0, x1, y1];
  }
  function pxBox(b) {
    var p = K.vPt(b[0], b[3], 0), q = K.vPt(b[2], b[1], 0);
    return [p[0], p[1], q[0], q[1]];
  }
  function overlapFrac(a, b) {
    var ix = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), iy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
    if (ix <= 0 || iy <= 0) return 0;
    var aa = (a[2] - a[0]) * (a[3] - a[1]), ab = (b[2] - b[0]) * (b[3] - b[1]);
    return (ix * iy) / Math.max(1e-6, Math.min(aa, ab));
  }

  // ------------------------------------------------------------ 合体（影を重ねる）
  var LINKS = {
    ride: { off: [-0.012, 0.118] }, // 女の子がしかの背中に
    hug: { off: [0.012, 0.212] }, // うさぎが女の子の頭に
    chimera: { off: [0.072, 0.172] } // うさぎがしかの頭に＝しかうさぎ
  };
  function pairType(a, b) {
    var ka = a.pup.kind, kb = b.pup.kind;
    if (ka === 'child' && kb === 'deer') return ['ride', a, b];
    if (ka === 'deer' && kb === 'child') return ['ride', b, a];
    if (ka === 'rabbit' && kb === 'child') return ['hug', a, b];
    if (ka === 'child' && kb === 'rabbit') return ['hug', b, a];
    if (ka === 'rabbit' && kb === 'deer') return ['chimera', a, b];
    if (ka === 'deer' && kb === 'rabbit') return ['chimera', b, a];
    return null;
  }
  function rootOf(o) { var r = o, n = 0; while (r.st.ctl === 'link' && n++ < 4) r = r.st.link.to; return r; }
  function passengers(o) { var out = []; for (var i = 0; i < pups.length; i++) if (pups[i].st.ctl === 'link' && rootOf(pups[i]) === o) out.push(pups[i]); return out; }
  function doLink(type, pas, base) {
    var st = pas.st, off = LINKS[type].off;
    // 上手さ：重ねた位置が、ぴったりの位置からどれだけずれているか
    var want = M.ap(base.st.m, off[0], off[1]), d = Math.hypot(want[0] - st.m[4], want[1] - st.m[5]);
    var grade = d < 0.06 ? 3 : d < 0.13 ? 2 : 1;
    // 持っている指は離す
    for (var id in grabs) if (grabs[id].o === pas) { grabs[id].linked = true; grabs[id].moved = false; grabs[id].px0 = grabs[id].px; grabs[id].py0 = grabs[id].py; }
    st.ctl = 'link'; st.link = { to: base, type: type, off: off };
    st.fallen = false; st.rotating = false; st.spin = 0; st.lift = 0; st.vy = 0;
    st.wig = 0.25; base.st.wig = -0.12;
    base.st.touchT = 0; st.touchT = 0;
    A().pop(1.2);
    var c = shadowTop(base);
    if (type === 'chimera') { result('chimera', 2, c[0], c[1]); A().giggle(); }
    else result(type, grade, c[0], c[1]);
  }
  function unlink(o) {
    var st = o.st;
    if (st.ctl !== 'link') return;
    var to = st.link.to;
    var r = to.st.rot;
    st.ctl = 'free'; st.link = null; st.noLink = 1.3;
    st.rot = st.rotT = r; st.face = to.st.face >= 0 ? (o.pup.face > 0 ? 1 : -1) * (to.st.sx >= 0 ? 1 : -1) * (to.pup.face > 0 ? 1 : 1) : st.face;
    st.face = to.st.sx >= 0 ? 1 : -1; st.sx = st.face;
    st.z = to.st.z; st.x = st.m[4];
    st.lift = Math.max(0, st.m[5] - baseY(o, st.x, st.z) - lrOf(o, st.rot));
    st.dropH = 0; st.vy = 0.4;
    A().pop(0.8);
  }

  // ------------------------------------------------------------ 結果・お客さんの反応
  function result(id, grade, wx, wy) {
    var r = RK[id];
    if (!r) return;
    var S = K.S, last = show.last[id] || -99;
    var repeat = S.t - last < 5;
    show.last[id] = S.t;
    var g = r.kind === 'oops' ? 0 : r.kind === 'fun' ? 2 : Math.max(1, Math.min(3, grade | 0));
    if (!(id in show.got)) show.order.push(id);
    show.got[id] = Math.max(show.got[id] || 0, g);
    var isNew = !(id in save.got);
    save.got[id] = Math.max(save.got[id] || 0, g);
    if (isNew || g > 0) persist();
    stats.results++;
    if (repeat && r.kind !== 'end') return;
    if (wx === undefined) { wx = 0; wy = 1.6; }
    if (r.kind === 'good' || r.kind === 'end') {
      for (var i = 0; i < g; i++) addFx({ type: 'rstar', x: wx + (i - (g - 1) / 2) * 0.12, y: wy + 0.08, dur: 2.2, d: i * 0.18, big: g === 3 });
      if (g === 3) for (var j = 0; j < 8; j++) addFx({ type: 'spark', x: wx + (Math.random() - 0.5) * 0.5, y: wy + Math.random() * 0.3, dur: 1, d: 0.2 + j * 0.07 });
      A().applause(g);
      if (g === 3) A().sparkle();
    } else if (r.kind === 'fun') {
      for (var h = 0; h < 3; h++) addFx({ type: 'heart', x: wx + (h - 1) * 0.1, y: wy + 0.05, dur: 1.9, d: h * 0.15 });
      A().giggle();
      A().applause(1);
    } else {
      addFx({ type: 'dots', x: wx, y: wy + 0.08, dur: 2.2 });
      A().oops();
    }
    addFx({ type: 'badge', id: id, x: wx, y: Math.min(2.0, wy + 0.17), dur: 1.6, fresh: isNew });
  }

  function addFx(f) { f.t = -(f.d || 0); fx.push(f); if (fx.length > 160) fx.shift(); }

  // ------------------------------------------------------------ ランプ（揺れ・ダンス・ゆるむ電球）
  var lampFx = { imps: [], danceT: 0, danceDone: false, overT: 0, prevVx: 0, lastSign: 0, flick: 1, fixN: 0, smokeT: 0 };
  var dancePh = 0;
  var OM = TAU * 1.15;
  function danceOn() { return lampFx.danceT > 1.0 && !K.lamp.loose; }
  function lampPhys(dt) {
    var lamp = K.lamp, S = K.S;
    if (lamp.wa === undefined) { lamp.wa = 0; lamp.wv = 0; lamp.loose = 0; }
    var ax = (lamp.vx - lampFx.prevVx) / Math.max(dt, 1e-4);
    lampFx.prevVx = lamp.vx;
    if (S.phase === 'play' && !(fin && fin.kind === 'party')) {
      var n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
      for (var i = 0; i < n; i++) {
        lamp.wv += (-OM * OM * lamp.wa - 2 * 0.09 * OM * lamp.wv - F.clamp(ax, -12, 12) * 2.6) * h;
        lamp.wa += lamp.wv * h;
      }
      if (lamp.wa > 0.6) { lamp.wa = 0.6; lamp.wv = Math.min(0, lamp.wv); }
      if (lamp.wa < -0.6) { lamp.wa = -0.6; lamp.wv = Math.max(0, lamp.wv); }
      // 引きずって左右にゆさゆさ揺らしたら、それも「揺らす」に数える
      var sg = lamp.vx > 0.12 ? 1 : lamp.vx < -0.12 ? -1 : 0;
      if (sg && sg !== lampFx.lastSign) { if (lampFx.lastSign) impulse(); lampFx.lastSign = sg; }
    } else if (fin && fin.kind === 'party') {
      lamp.wa = 0.26 * Math.sin(fin.t * TAU * 0.95); lamp.wv = 0.26 * TAU * 0.95 * Math.cos(fin.t * TAU * 0.95);
    } else { lamp.wa *= 0.9; lamp.wv *= 0.9; }
    var E = lamp.wa * lamp.wa + (lamp.wv / OM) * (lamp.wv / OM);
    lampFx.E = E;
    dancePh = Math.atan2(lamp.wa, lamp.wv / OM);
    // ゆるんだ電球：ちらちら（暗くはしない）
    var jig = 0;
    if (lamp.loose) {
      var t = S.t;
      lampFx.flick = 0.66 + 0.2 * Math.sin(t * 23) * Math.sin(t * 7.3) + 0.12 * Math.sin(t * 41);
      jig = 0.004 * Math.sin(t * 31);
      lampFx.smokeT -= dt;
      if (lampFx.smokeT <= 0) { lampFx.smokeT = 0.5 + Math.random() * 0.6; addFx({ type: 'smoke', dur: 2.2, s: 0.6 + Math.random() * 0.5 }); }
      if (Math.random() < dt * 1.2) A().crackle();
    } else lampFx.flick += (1 - lampFx.flick) * Math.min(1, dt * 6);
    lamp.bx = lamp.x + Math.sin(lamp.wa) * 0.11 + jig;
    lamp.flick = lampFx.flick;
    if (S.phase !== 'play') return;
    // ダンスとやりすぎ
    var now = S.t, imps = lampFx.imps;
    while (imps.length && now - imps[0] > 4) imps.shift();
    var recent = 0;
    for (var j = 0; j < imps.length; j++) if (now - imps[j] < 1.5) recent++;
    if (!lamp.loose && !fin) {
      if (E > 0.012) lampFx.danceT += dt; else lampFx.danceT = Math.max(0, lampFx.danceT - dt * 0.8);
      if (lampFx.danceT > 1.0 && Math.random() < dt * 2) addFx({ type: 'note', x: (Math.random() - 0.5) * 1.6, y: 1.9 + Math.random() * 0.15, dur: 1.6 });
      if (lampFx.danceT > 4 && !lampFx.danceDone) { lampFx.danceDone = true; result('dance', rhythmGrade(), 0, 1.75); }
      if (lampFx.danceT > 8) startFinale('party', rhythmGrade());
      if (lampFx.danceT < 0.3) lampFx.danceDone = false;
      if (E > 0.24) lampFx.overT += dt; else lampFx.overT = Math.max(0, lampFx.overT - dt * 0.6);
      if (lampFx.overT > 1.7 || recent >= 8) loosen();
    }
    A().setTempo(danceOn() || (fin && fin.kind === 'party') ? 0.42 : 0.75);
  }
  function impulse() { lampFx.imps.push(K.S.t); }
  function rhythmGrade() {
    var t = lampFx.imps, iv = [];
    for (var i = Math.max(1, t.length - 6); i < t.length; i++) iv.push(t[i] - t[i - 1]);
    if (iv.length < 3) return 2;
    var m = 0, v = 0;
    for (var j = 0; j < iv.length; j++) m += iv[j];
    m /= iv.length;
    for (var k = 0; k < iv.length; k++) v += (iv[k] - m) * (iv[k] - m);
    var cv = Math.sqrt(v / iv.length) / Math.max(0.01, m);
    if (cv < 0.25 && m > 0.22 && m < 1.1) return 3;
    if (cv < 0.5) return 2;
    return 1;
  }
  function loosen() {
    var lamp = K.lamp;
    lamp.loose = 1; lampFx.fixN = 0; lampFx.overT = 0; lampFx.danceT = 0; lampFx.imps.length = 0;
    A().crackle(); A().pop(0.6);
    for (var i = 0; i < 3; i++) addFx({ type: 'smoke', dur: 2.4, d: i * 0.25, s: 1 });
    result('bulb', 0, lampBX(), 1.25);
  }
  function lampTap() {
    var lamp = K.lamp, S = K.S;
    if (lamp.loose) {
      // ゆるんだ電球をきゅっきゅっと締める
      lampFx.fixN++;
      addFx({ type: 'twist', dur: 0.6 });
      A().twist(lampFx.fixN);
      if (lampFx.fixN >= 3) {
        lamp.loose = 0; lampFx.fixN = 0;
        var b = K.vPt(lamp.bx, C.LY, lamp.z);
        for (var i = 0; i < 6; i++) addFx({ type: 'pspark', px: b[0], py: b[1], a: i / 6 * TAU, dur: 0.8 });
        A().sparkle(); A().chime(7, 0.1);
      }
      return;
    }
    var dir = Math.abs(lamp.wv) > 0.4 ? (lamp.wv > 0 ? 1 : -1) : (lampFx.tapDir = -(lampFx.tapDir || 1));
    lamp.wv += 1.5 * dir * Math.max(0.15, 1 - (lampFx.E || 0) / 0.16);
    impulse();
    A().pon();
    lamp.tapT = S.t;
  }

  // ------------------------------------------------------------ 入力
  function cssPx(v) { return v * K.pxScale(); }
  function hitLamp(px, py) {
    var lamp = K.lamp, b = K.vPt(lamp.bx, C.LY, lamp.z), base = K.vPt(lamp.x, C.TABLE_Y, lamp.z);
    var R = Math.max(cssPx(62), 0.1 * K.vA(lamp.z));
    var vx = base[0] - b[0], vy = base[1] - b[1], L2 = vx * vx + vy * vy;
    var t = L2 > 0 ? F.clamp(((px - b[0]) * vx + (py - b[1]) * vy) / L2, 0, 1) : 0;
    return Math.hypot(px - (b[0] + vx * t), py - (b[1] + vy * t)) < R;
  }
  function hitTest(px, py) {
    if (hitBook(px, py)) return { type: 'book' };
    if (hitLamp(px, py)) return { type: 'lamp' };
    var best = null, bs = Infinity, pad = cssPx(34), H = K.H();
    for (var i = 0; i < pups.length; i++) {
      var o = pups[i];
      if (o.st.vis === false) continue;
      var boxes = [pxBox(shadowBox(o)), physBox(o)];
      for (var j = 0; j < 2; j++) {
        var b = boxes[j];
        if (j === 0 && b[3] > K.Ytb()) b[3] = Math.max(b[1] + 4, K.Ytb());
        if (px < b[0] - pad || px > b[2] + pad || py < b[1] - pad || py > b[3] + pad) continue;
        var cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, dg = Math.hypot(b[2] - b[0], b[3] - b[1]) + pad;
        var sc = Math.hypot(px - cx, py - cy) / dg + 0.35 * dg / H;
        if (sc < bs) { bs = sc; best = o; }
      }
    }
    if (best) return { type: 'pup', o: best };
    // 空の物（月・星）
    for (var k = 0; k < K.scene.length; k++) {
      var s = K.scene[k];
      if (s.st.vis === false || !(s.id === 'moon' || s.id.indexOf('star') === 0)) continue;
      var c = K.vPt(s.st.m[4], s.st.m[5], 0), r = (s.id === 'moon' ? 0.15 : 0.08) * K.vA(0) + pad * 0.5;
      if (Math.hypot(px - c[0], py - c[1]) < r) return { type: s.id === 'moon' ? 'moon' : 'star', o: s };
    }
    return { type: 'empty' };
  }
  function toWorld(px, py) { var a = K.vA(0), v = K.view; return [C.CAM.x + (px - v.cx) / a, C.CAM.y - (py - v.cy) / a]; }

  function setHeld(o, g) {
    var st = o.st;
    st.ctl = 'held'; st.tx = st.x; st.tl = Math.max(0, st.lift); st.tz = st.z; st.vy = 0; st.hopDX = 0;
    var w = toWorld(g.px, g.py), m = Mc(st.z), k = m / o.Ms;
    g.offX = st.x - (w[0] - lampBX() * (1 - m)) / k;
  }

  P.down = function (id, px, py) {
    var S = K.S;
    if (cur.state !== 'open') { curtainTap(); return 'done'; }
    if (fin) { addFx({ type: 'pspark', px: px, py: py, a: Math.random() * TAU, dur: 0.6 }); return 'done'; }
    var h = hitTest(px, py);
    var g = { type: h.type, o: h.o, t0: S.t, px0: px, py0: py, px: px, py: py, moved: false, rot: false, speed: 0 };
    grabs[id] = g;
    if (h.type === 'book') { openBook(); delete grabs[id]; return 'done'; }
    if (h.type === 'lamp' || h.type === 'empty') return 'lamp';
    stats.touches++;
    if (h.type === 'pup') {
      var st = h.o.st;
      g.prev = st.ctl;
      st.touchT = 0;
      if (st.ctl === 'link') g.linked = true;
      else if (st.ctl !== 'fall') setHeld(h.o, g);
      return 'done';
    }
    if (h.type === 'star') {
      h.o.st.boost = (h.o.st.boost || 0) + 9;
      A().chime(3 + ((Math.random() * 6) | 0), 0.07);
      return 'done';
    }
    if (h.type === 'moon') { g.mx0 = S.moonDX || 0; return 'done'; }
    return 'done';
  };
  P.move = function (id, px, py) {
    var g = grabs[id];
    if (!g) return;
    var dpx = px - g.px, dpy = py - g.py;
    g.px = px; g.py = py;
    if (!g.moved && Math.hypot(px - g.px0, py - g.py0) > cssPx(12)) g.moved = true;
    if (g.type === 'pup') dragPup(g, dpx, dpy);
    else if (g.type === 'moon') {
      K.S.moonDX = F.clamp(g.mx0 + (px - g.px0) / K.vA(0), -1.3, 0.45);
      K.S.moonSwing = 0;
    }
  };
  function dragPup(g, dpx, dpy) {
    var o = g.o, st = o.st;
    if (g.linked) {
      if (st.ctl !== 'link') return;
      if (Math.hypot(g.px - g.px0, g.py - g.py0) > cssPx(40)) { unlink(o); setHeld(o, g); g.linked = false; }
      else return;
    }
    if (st.ctl === 'fall') {
      if (!g.moved) return;
      standUp(o, st, true); A().boing(1.1); setHeld(o, g);
    }
    if (st.ctl !== 'held') return;
    var w = toWorld(g.px, g.py), m = Mc(st.tz), k = m / o.Ms;
    st.tx = F.clamp((w[0] - lampBX() * (1 - m)) / k + g.offX, -1.65, 1.65);
    var dwy = -dpy / K.vA(0), zmax = lampL() - NEAR, zRate = (zmax - o.z) / (0.34 * K.H());
    if (dwy > 0) {
      if (st.tz > o.z + 1e-4) st.tz = Math.max(o.z, st.tz - -dpy * zRate);
      else st.tl = Math.min(1.25, st.tl + dwy / k);
    } else if (dwy < 0) {
      if (st.tl > 1e-4) st.tl = Math.max(0, st.tl + dwy / k);
      else st.tz = Math.min(zmax, st.tz + dpy * zRate);
    }
    var sp = Math.hypot(dpx, dpy) / K.vA(0) / Math.max(1 / 60, K.dt());
    g.speed += (sp - g.speed) * 0.25;
  }
  P.up = function (id, px, py) {
    var g = grabs[id];
    delete grabs[id];
    if (!g) return;
    var S = K.S, dur = S.t - g.t0;
    if (g.type === 'lamp' || g.type === 'empty') {
      if (!g.moved && dur < 0.4) {
        if (g.type === 'lamp') lampTap();
        else A().touch(px / K.W());
      }
      return;
    }
    if (g.type === 'moon') {
      if (!g.moved && dur < 0.4) { K.S.moonSwing = 0.05; A().chime(5, 0.06); moonTapT = 0.6; }
      return;
    }
    if (g.type !== 'pup') return;
    var o = g.o, st = o.st;
    if (g.linked) {
      if (!g.moved && dur < 0.45 && st.ctl === 'link') { st.wig = 0.3; rootOf(o).st.wig = -0.15; A().pop(1.4); hopGroup(rootOf(o)); }
      return;
    }
    if (g.rot) { g.rot = false; finishRotate(o, st); return; }
    if (st.ctl === 'fall') { if (!g.moved && dur < 0.6) standUp(o, st); return; }
    if (!g.moved && dur < 0.42) { tapPup(o, st, g); return; }
    if (st.ctl === 'held') {
      st.ctl = 'free'; st.dropH = st.lift; st.vy = 0;
      st.relSpeed = g.speed; st.justRel = 0.3; st.touchT = 0;
    }
  };
  function hopGroup(o) {
    var st = o.st;
    if (st.ctl === 'link' || st.ctl === 'fin' || st.lift > 0.01) return;
    if (st.ctl === 'auto' || st.ctl === 'held') st.ctl = 'free';
    st.vy = 0.95; st.dropH = 0; st.hopDX = st.face * 0.1;
    A().hop(0.9);
  }
  function restore(o, st, g) {
    if (st.ctl === 'held') st.ctl = g.prev === 'auto' ? 'auto' : 'free';
  }
  function tapPup(o, st, g) {
    var S = K.S;
    restore(o, st, g);
    // 熱くなった人形：パタパタあおいで冷ます
    if (st.heat > 0.45) {
      st.heat = Math.max(0, st.heat - 0.36);
      st.z = Math.max(o.z, st.z - 0.03);
      addFx({ type: 'fan', o: o, dur: 0.6 });
      A().swish();
      return;
    }
    // ぼやけた影：とんとん叩くと一歩ずつ下がってピントが合う
    if (blurRatio(o) > 0.22) {
      st.z = Math.max(o.z, st.z - 0.06);
      A().chime(Math.round(8 - 8 * Math.min(1, blurRatio(o))), 0.06);
      st.wig = 0.2;
      return;
    }
    // おまかせで城の前に来た女の子：ランタンが高い時に触るほど上手に入れる
    if (o.pup.kind === 'child' && g.prev === 'auto' && st.mode === 'pause' && st.autoDoor && upright(st)) {
      var r = st.raise || 0;
      startFinale('castle', r > 0.75 ? 3 : r > 0.45 ? 2 : 1);
      return;
    }
    var now = S.t;
    st.taps.push(now);
    while (st.taps.length > 1 && now - st.taps[st.taps.length - 2] > 0.55) st.taps.shift();
    while (st.taps.length && now - st.taps[0] > 2.2) st.taps.shift();
    var n = st.taps.length;
    if (st.ctl === 'auto' && n >= 2) st.ctl = 'free';
    if (n === 1) {
      if (st.lift < 0.01) {
        st.vy = o.pup.kind === 'rabbit' ? 1.15 : o.pup.kind === 'deer' ? 1.05 : 0.95;
        st.dropH = 0; st.hopDX = st.face * (o.pup.kind === 'rabbit' ? 0.16 : 0.1);
        A().hop(upsideDown(st) ? 0.7 : o.pup.kind === 'rabbit' ? 1.3 : 1);
      }
    } else if (n === 2) {
      st.face = -st.face;
      A().swish();
    } else if (n <= 4) {
      st.spin = 0.75; st.spinPh = 0;
      A().whee(true);
      if (n === 3) { var c = shadowTop(o); result('spin', 2, c[0], c[1]); }
    } else {
      st.spin = 1.4; st.spinPh = 0; st.dizzyFall = true; st.taps.length = 0;
      addFx({ type: 'swirl', o: o, dur: 3.5 });
      A().whee(false);
    }
  }
  function finishRotate(o, st) {
    st.rotating = false;
    var n = Math.round(st.rot / HP), q = ((n % 4) + 4) % 4;
    st.rotT = n * HP;
    st.ctl = 'free'; st.touchT = 0; st.dropH = 0;
    var c = shadowTop(o);
    if (q === 2) {
      if (!st.wasUpside) result('upside', 2, c[0], c[1]);
      st.wasUpside = true;
      A().boing(0.8);
    } else if (q === 0) {
      if (st.wasUpside) { fixedFx(o); st.wasUpside = false; }
      A().pop(1);
    } else {
      st.rot = st.rotT;
      st.fallen = false;
      fallOver(o, st);
    }
  }

  // ------------------------------------------------------------ 毎フレーム（人形の更新の前）
  var moonTapT = 0, stats = { results: 0, touches: 0 };
  P.pre = function (dt) {
    var S = K.S;
    lampPhys(dt);
    if (S.phase !== 'play') return;
    // 長押しで回す
    for (var id in grabs) {
      var g = grabs[id];
      if (g.type !== 'pup') continue;
      var st = g.o.st;
      // 指が止まれば速さも 0 へ（move が来ない間も減る）
      if (g.speed) g.speed *= Math.exp(-dt * 6);
      if (!g.rot && !g.moved && !g.linked && st.ctl === 'held' && S.t - g.t0 > 0.5) {
        g.rot = true; st.rotating = true; g.dir = st.face > 0 ? 1 : -1;
        addFx({ type: 'ring', o: g.o, g: g, dur: 99 });
        A().whee(true);
      }
      if (g.rot) {
        st.rot += g.dir * dt * Math.PI / 1.15;
        g.rotTick = (g.rotTick || 0) + dt;
        if (g.rotTick > 0.57) { g.rotTick = 0; A().twist(Math.round(st.rot / HP) & 3); }
      }
    }
    if (S.moonSwing) S.moonSwing *= Math.max(0, 1 - dt * 1.5);
    if (moonTapT > 0) { moonTapT -= dt; S.moonSwing = 0.05 * Math.sin(moonTapT * 18) * moonTapT; }
    if (fin) runFinale(dt);
    if (cur.state !== 'open') runCurtain(dt);
  };

  // ------------------------------------------------------------ 毎フレーム（人形の更新の後）：重なり・大きさ・扉・月などを調べる
  var pairT = {}, worldT = 0;
  P.post = function (dt) {
    var S = K.S, i, j;
    // つながった人形の位置
    for (var pass = 0; pass < 2; pass++)
      for (i = 0; i < pups.length; i++) if (pups[i].st.ctl === 'link') composeLink(pups[i], pups[i].st);
    // 扉
    S.doorWant = false;
    if (S.phase !== 'play') return;
    var ch = PK.child;
    if (ch.st.ctl === 'auto' && ch.st.autoDoor) S.doorWant = true;
    if (fin) { if (fin.door) S.doorWant = true; updateFx(dt); return; }
    if (cur.state !== 'open') { updateFx(dt); return; }
    var boxes = {};
    for (i = 0; i < pups.length; i++) boxes[pups[i].id] = shadowBox(pups[i]);
    // 重ねて合体
    for (i = 0; i < pups.length; i++) for (j = i + 1; j < pups.length; j++) {
      var a = pups[i], b = pups[j], pt = pairType(a, b), key = a.id + b.id;
      if (!pt) continue;
      var pas = pt[1], base = pt[2];
      var ok = pas.st.ctl !== 'link' && !pas.st.fallen && !base.st.fallen && pas.st.noLink <= 0 && base.st.noLink <= 0 &&
        base.st.ctl !== 'fin' && pas.st.ctl !== 'fin' && pas.st.ctl !== 'fly' && base.st.ctl !== 'fly' &&
        !(base.st.ctl === 'link' && base.st.link.to === pas) && sizeRatio(pas) < 1.5 && sizeRatio(base) < 1.5 &&
        (pas.st.ctl === 'held' || pas.st.justRel > 0 || base.st.ctl === 'held' || base.st.justRel > 0);
      // 同じ親に同じ種類が2つ付かないように
      if (ok && pt[0] === 'chimera' && passengers(base).indexOf(pas) >= 0) ok = false;
      if (ok && pt[0] === 'hug' && pas.st.ctl === 'link') ok = false;
      if (ok && overlapFrac(boxes[pas.id], boxes[base.id]) > 0.28) {
        // 持ったまま素通りしただけでは合体しない：上で止める（ゆっくり）か、離した時だけ
        if (heldSpeed(pas) < 0.3 && heldSpeed(base) < 0.3) pairT[key] = (pairT[key] || 0) + dt;
        if (pairT[key] > 0.45 || pas.st.justRel > 0 || base.st.justRel > 0) { doLink(pt[0], pas, base); pairT[key] = 0; }
      } else pairT[key] = 0;
    }
    // 大きさ・ぼけ・熱
    for (i = 0; i < pups.length; i++) {
      var o = pups[i], st = o.st;
      if (st.ctl === 'link') continue;
      var br = blurRatio(o), sr = sizeRatio(o), c;
      if (br > 0.26) {
        st.blobT += dt;
        if (st.blobT > 0.6 && !st.blobbed) { st.blobbed = true; c = shadowTop(o); result('blob', 0, F.clamp(c[0], -1, 1), Math.min(c[1], 1.9)); }
      } else {
        st.blobT = 0;
        if (st.blobbed && br < 0.16) { st.blobbed = false; fixedFx(o); A().chime(9, 0.09); }
      }
      if (sr > 1.55 && br < 0.24 && !st.blobbed) {
        st.giantT += dt;
        if (st.giantT > 1.0 && !st.giantDone) {
          st.giantDone = true; c = shadowTop(o);
          result('giant', br < 0.14 ? 3 : br < 0.19 ? 2 : 1, F.clamp(c[0], -1, 1), Math.min(c[1], 1.9));
        }
      } else if (sr < 1.3) { st.giantT = 0; st.giantDone = false; }
      var near = lampL() - st.z;
      if (near < NEAR + 0.015) st.heat += dt / 2.4; else st.heat -= dt / (st.ctl === 'held' ? 9 : 7);
      st.heat = F.clamp(st.heat, 0, 1.3);
      if (st.heat >= 1 && !st.steaming) { st.steaming = true; c = shadowTop(o); result('steam', 0, F.clamp(c[0], -1, 1), Math.min(c[1], 1.9)); }
      if (st.steaming && st.heat < 0.2) { st.steaming = false; fixedFx(o); }
      if (st.steaming && Math.random() < dt * 5) addFx({ type: 'steam', o: o, dur: 1.6, dx: (Math.random() - 0.5) });
      if (st.steaming && Math.random() < dt * 2.5) addFx({ type: 'sweat', o: o, dur: 1.0, dx: Math.random() < 0.5 ? -1 : 1 });
    }
    // 扉の前（女の子、またはしかに乗った女の子）
    var walker = rootOf(ch), wb = shadowBox(walker), door = doorWorld();
    var dx = (wb[0] + wb[2]) / 2 - door[0];
    var atDoor = Math.abs(dx) < 0.2 && ch.st.vis !== false && walker.st.lift < 0.12 && walker.st.ctl !== 'auto';
    ch.st.doorCool = Math.max(0, ch.st.doorCool - dt);
    if (atDoor && ch.st.doorCool <= 0) {
      ch.st.doorT += dt;
      if (ch.st.doorT > 0.4 && upright(ch.st) && !ch.st.fallen && sizeRatio(walker) < 1.45) S.doorWant = true;
      var settled = walker.st.ctl !== 'held' && (walker.st.justRel > 0 || ch.st.doorT > 1.2);
      if (settled && walker.st.lift < 0.02) doorCheck(ch, walker);
    } else ch.st.doorT = 0;
    // 月（うさぎを持ち上げて月に入れる）
    var rb = PK.rabbit, moon = objById('moon');
    if (moon && moon.st.vis !== false && rb.st.vis !== false) {
      var mc = M.ap(sshOf(moon, moon.z), moon.st.m[4], moon.st.m[5]), rc = shadowCenter(rb);
      var dist = Math.hypot(rc[0] - mc[0], rc[1] - mc[1]), R = 0.126;
      if (dist < 0.8 * R && sizeRatio(rb) < 1.5) {
        rb.st.moonT += dt;
        if ((rb.st.ctl !== 'held' && rb.st.ctl !== 'link') || rb.st.moonT > 1.0 || rb.st.justRel > 0) {
          startFinale('moon', dist < 0.3 * R ? 3 : dist < 0.55 * R ? 2 : 1, { up: upsideDown(rb.st) });
        }
      } else rb.st.moonT = 0;
      // 女の子やしかを月に当てると、月がゆらり
      for (i = 0; i < pups.length; i++) {
        if (pups[i] === rb) continue;
        var pc = shadowCenter(pups[i]);
        if (Math.hypot(pc[0] - mc[0], pc[1] - mc[1]) < R && !pups[i].st.mooned) { pups[i].st.mooned = true; moonTapT = 0.8; A().chime(6, 0.05); }
        else if (Math.hypot(pc[0] - mc[0], pc[1] - mc[1]) > 1.6 * R) pups[i].st.mooned = false;
      }
    }
    // 鳥につかまって飛ぶ
    for (i = 0; i < K.scene.length; i++) {
      var bd = K.scene[i];
      if (bd.id.indexOf('bird') !== 0 || !bd.st.vis) continue;
      for (j = 0; j < pups.length; j++) {
        var po = pups[j], ps = po.st;
        if (ps.ctl === 'link' || ps.ctl === 'fly' || ps.ctl === 'fin' || ps.fallen || ps.lift < 0.2) continue;
        var bx = boxes[po.id], bs = M.ap(sshOf(bd, bd.z), bd.st.bx, bd.st.by);
        if (bs[0] > bx[0] - 0.08 && bs[0] < bx[2] + 0.08 && bs[1] > bx[1] - 0.1 && bs[1] < bx[3] + 0.14) {
          for (var gid in grabs) if (grabs[gid].o === po) delete grabs[gid];
          ps.ctl = 'fly'; ps.rotating = false;
          var tp = shadowTop(po);
          ps.fly = { bird: bd, t: 0, dx: 0.02 };
          result('fly', 2, tp[0], tp[1]);
          A().whee(true);
        }
      }
    }
    // 3人とも逆さま → さかさま世界
    var allUp = true;
    for (i = 0; i < pups.length; i++) { var q = pups[i].st; if (!upsideDown(q) || q.fallen || q.rotating || q.vis === false) allUp = false; }
    if (allUp) { worldT += dt; if (worldT > 1.0) startFinale('world', pups.every(function (p) { return p.st.ctl !== 'link'; }) ? 3 : 2); }
    else worldT = 0;
    updateFx(dt);
  };
  function heldSpeed(o) { for (var id in grabs) if (grabs[id].o === o) return grabs[id].speed || 0; return 0; }
  function objById(id) { for (var i = 0; i < K.scene.length; i++) if (K.scene[i].id === id) return K.scene[i]; return null; }
  function doorWorld() {
    var c = objById('castle');
    return M.ap(M.mul(sshOf(c, c.z), c.st.m), c.door[0], c.door[1]);
  }
  function doorCheck(ch, walker) {
    var st = ch.st, c = doorWorld();
    st.doorT = 0;
    if (!upright(st) || st.fallen) {
      // 逆さまでは入れない：ごつん、と押し戻される
      st.doorCool = 3;
      var w = walker.st;
      if (w.ctl === 'auto') w.ctl = 'free';
      w.vy = 0.8; w.dropH = 0; w.hopDX = -0.25 * (w.face || 1);
      A().boing(0.6);
      for (var i = 0; i < 4; i++) addFx({ type: 'spark', x: c[0] + (Math.random() - 0.5) * 0.1, y: c[1] - 0.05 + Math.random() * 0.1, dur: 0.6, d: i * 0.05 });
      result('bonk', 0, c[0], c[1] + 0.1);
      return;
    }
    if (sizeRatio(walker) > 1.45) {
      // 大きすぎて入れない：窓をのぞく
      st.doorCool = 5;
      st.wig = 0.4;
      peekT = 2.8;
      result('peek', 2, c[0], c[1] + 0.3);
      return;
    }
    if (blurRatio(walker) > 0.22) return;
    var ride = walker !== ch, hug = PK.rabbit.st.ctl === 'link' && rootOf(PK.rabbit) === walker;
    var sp = walker.st.relSpeed || 0;
    var grade = sp < 0.6 ? 3 : sp < 1.4 ? 2 : 1;
    if (lampFx.E > 0.02) grade--;
    if (ride && hug) grade++;
    startFinale(ride ? 'castleRide' : hug ? 'castleHug' : 'castle', F.clamp(grade, 1, 3));
  }

  // ------------------------------------------------------------ 終わり方（フィナーレ）
  var fin = null;
  function startFinale(kind, grade, opt) {
    if (fin || cur.state !== 'open') return;
    fin = { kind: kind, t: 0, grade: grade, opt: opt || {}, door: false, done: false };
    for (var id in grabs) delete grabs[id];
    for (var i = 0; i < pups.length; i++) { pups[i].st.rotating = false; pups[i].st.spin = 0; }
    K.S.idleT = 0;
    var ch = PK.child, rb = PK.rabbit;
    if (kind.indexOf('castle') === 0) {
      var walker = rootOf(ch);
      fin.walker = walker;
      fin.group = [walker].concat(passengers(walker));
      fin.door = true;
      walker.st.ctl = 'fin';
      var sc = shadowBox(walker);
      fin.s0 = [(sc[0] + sc[2]) / 2 - (walker.st.m[4] - walker.st.x) * 0, sc[1]];
      fin.z0 = walker.st.z;
      fin.fw = (Math.random() * 3) | 0;
      A().fanfare(0);
    } else if (kind === 'moon') {
      if (rb.st.ctl === 'link') unlink(rb);
      rb.st.ctl = 'fin';
      fin.rz = rb.st.z;
      A().fanfare(1);
    } else if (kind === 'party') {
      A().fanfare(2);
    } else if (kind === 'world') {
      A().whee(true); A().fanfare(3);
    }
    result(kind, grade, 0, 1.75);
  }
  function runFinale(dt) {
    var S = K.S, t = (fin.t += dt), i;
    if (fin.kind.indexOf('castle') === 0) {
      var w = fin.walker, ws = w.st, door = doorWorld();
      var foot = [door[0], door[1] - 0.064];
      if (t < 1.6) {
        var u = F.ease(t / 1.6);
        ws.walking = true;
        ws.face = foot[0] > fin.s0[0] ? 1 : -1;
        placeShadowBottom(w, F.lerp(fin.s0[0], foot[0], u), fin.s0[1], fin.z0);
      } else if (t < 3.4) {
        var v = F.ease((t - 1.6) / 1.8), z = F.lerp(fin.z0, 0.42, v);
        ws.walking = true;
        placeShadowBottom(w, foot[0], F.lerp(fin.s0[1], foot[1], Math.min(1, v * 1.4)), z);
      } else if (!fin.inside) {
        fin.inside = true;
        for (i = 0; i < fin.group.length; i++) fin.group[i].st.vis = false;
        fin.door = false;
        A().chime(7, 0.1);
      }
      if (t > 3.8 && !fin.fwDone) {
        fin.fwT = (fin.fwT || 0) - dt;
        if (fin.fwT <= 0) {
          fin.fwT = 0.55 + Math.random() * 0.4;
          var bx = door[0] + (Math.random() - 0.5) * 1.2, by = 1.55 + Math.random() * 0.4;
          var cols = [[1, 0.8, 0.3], [1, 0.6, 0.66], [0.66, 0.8, 1], [1, 0.58, 0.18]];
          addFx({ type: 'fw', x: bx, y: by, dur: 1.6, col: cols[(Math.random() * cols.length) | 0], n: 14 + fin.grade * 4 });
          A().pon(); A().sparkle();
        }
      }
      if (t > 8.2) endFinale();
    } else if (fin.kind === 'moon') {
      var rb = PK.rabbit, moon = objById('moon');
      S.moonLift = t < 2 ? 0 : 0.9 * F.ease((t - 2) / 5.5);
      var mc = M.ap(sshOf(moon, moon.z), moon.st.m[4], moon.st.m[5]);
      var zz = F.lerp(fin.rz, 0.85, Math.min(1, t / 1.5));
      rb.st.z = zz;
      var k = Mc(zz) / rb.Ms;
      var off = fin.opt.up ? 0.06 : -0.06;
      placeShadow(rb, mc[0] - 0.004 * k, mc[1] + off * k - 0.008, zz);
      rb.st.ear = 0.25 * Math.sin(t * 6);
      PK.child.st.raise = 0.8;
      if (Math.random() < dt * 4) addFx({ type: 'spark', x: (Math.random() - 0.5) * 2, y: 1.4 + Math.random() * 0.7, dur: 0.9 });
      if (t > 8) endFinale();
    } else if (fin.kind === 'party') {
      if (Math.random() < dt * 14) addFx({ type: 'confetti', x: (Math.random() - 0.5) * 2.3, y: 2.15, dur: 2.6, col: Math.random() });
      if (Math.random() < dt * 3) addFx({ type: 'note', x: (Math.random() - 0.5) * 1.8, y: 1.85 + Math.random() * 0.2, dur: 1.6 });
      for (i = 0; i < pups.length; i++) {
        var p = pups[i].st;
        if (p.ctl === 'link' || p.ctl === 'fin') continue;
        if (p.lift < 0.005 && Math.random() < dt * 0.9) { p.vy = 0.8; p.dropH = 0; }
      }
      if (t > 7.5) endFinale();
    } else if (fin.kind === 'world') {
      S.worldRot = Math.PI * F.ease(Math.min(1, (t - 0.4) / 2.4));
      for (i = 0; i < pups.length; i++) {
        var q = pups[i].st;
        if (q.ctl !== 'link' && q.lift < 0.005 && Math.random() < dt * 0.8) { q.vy = 0.7; q.dropH = 0; }
      }
      if (Math.random() < dt * 4) addFx({ type: 'spark', x: (Math.random() - 0.5) * 2, y: 1.3 + Math.random() * 0.8, dur: 0.9 });
      if (t > 7) endFinale();
    }
  }
  // 影の「いちばん下」を (wx, wy) に置く
  function placeShadowBottom(o, wx, wy, z) {
    o.st.z = z;
    compose(o, o.st);
    var b = shadowBox(o), a = M.ap(M.mul(sshOf(o, z), o.st.m), 0, 0);
    placeShadow(o, wx + (a[0] - (b[0] + b[2]) / 2), wy + (a[1] - b[1]), z);
  }
  function endFinale() {
    if (!fin || fin.done) return;
    fin.done = true;
    startCurtain(false);
  }

  // ------------------------------------------------------------ 幕（カーテンコール）とシール帳
  var cur = { state: 'open', k: 0, t: 0, book: false, grade: 0, endId: null, newIds: [] };
  function startCurtain(book) {
    cur.state = 'closing'; cur.t = 0; cur.book = !!book;
    cur.grade = fin ? fin.grade : 0; cur.endId = fin ? fin.kind : null;
    cur.showGot = show.order.slice();
    A().swish();
  }
  function openBook() { if (cur.state === 'open' && !fin) startCurtain(true); }
  function runCurtain(dt) {
    cur.t += dt;
    if (cur.state === 'closing') {
      cur.k = Math.min(1, cur.t / 1.5);
      if (cur.k >= 1) {
        cur.state = 'closed'; cur.t = 0;
        if (!cur.book) { save.shows++; persist(); resetStage(); A().applause(Math.max(1, cur.grade)); }
      }
    } else if (cur.state === 'closed') {
      cur.k = 1;
      if (cur.t > (cur.book ? 30 : 11)) curtainOpen();
    } else if (cur.state === 'opening') {
      cur.k = Math.max(0, 1 - cur.t / 1.5);
      if (cur.k <= 0) { cur.state = 'open'; cur.k = 0; }
    }
  }
  function curtainTap() {
    if (cur.state === 'closed' && cur.t > (cur.book ? 0.6 : 1.8)) curtainOpen();
  }
  function curtainOpen() { cur.state = 'opening'; cur.t = 0; A().swish(); }
  function resetStage() {
    var S = K.S;
    fin = null;
    for (var i = 0; i < pups.length; i++) { var st = pups[i].st; st.init = 0; P.pupUpdate(pups[i], st, S, 0); }
    S.moonLift = 0; S.worldRot = 0; S.moonDX = 0; S.doorWant = false;
    K.lamp.loose = 0; K.lamp.wa = 0; K.lamp.wv = 0;
    lampFx.danceT = 0; lampFx.imps.length = 0; lampFx.overT = 0; lampFx.danceDone = false;
    fx.length = 0; worldT = 0; pairT = {}; peekT = 0;
    show = newShow();
  }

  // ------------------------------------------------------------ エフェクトの時間
  var peekT = 0;
  function updateFx(dt) {
    if (peekT > 0) peekT -= dt;
    for (var i = fx.length - 1; i >= 0; i--) {
      var f = fx[i];
      f.t += dt;
      if (f.type === 'ring' && f.g && !f.g.rot) { fx.splice(i, 1); continue; }
      if (f.t > f.dur) fx.splice(i, 1);
    }
  }

  // ------------------------------------------------------------ 描画
  function star(g, x, y, R, r, rot) {
    g.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = rot + (i * Math.PI) / 5 - Math.PI / 2, rr = i % 2 ? r : R;
      if (i === 0) g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath();
  }
  function heart(g, x, y, s) {
    g.beginPath();
    g.moveTo(x, y + s * 0.9);
    g.bezierCurveTo(x - s * 1.3, y + s * 0.1, x - s * 0.7, y - s * 0.95, x, y - s * 0.35);
    g.bezierCurveTo(x + s * 0.7, y - s * 0.95, x + s * 1.3, y + s * 0.1, x, y + s * 0.9);
    g.closePath();
  }
  // 幕に映る演出（光として足す）
  P.drawScreen = function (g) {
    var S = K.S;
    if (S.phase !== 'play') return;
    var a0 = K.vA(0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    // お城のフィナーレ：窓に明かり／大きすぎてのぞいた時：中の人が窓を次々に点けたり消したり
    var castleOn = fin && fin.kind.indexOf('castle') === 0 && fin.t > 3.0;
    if (castleOn || peekT > 0) {
      var c = objById('castle'), T = M.mul(sshOf(c, c.z), c.st.m);
      g.globalCompositeOperation = 'lighter';
      for (var i = 0; i < c.windows.length; i++) {
        var on = castleOn ? F.sstep(3.0 + i * 0.22, 3.4 + i * 0.22, fin.t) * (0.75 + 0.25 * Math.sin(S.t * 5 + i * 2))
          : Math.min(1, peekT * 2) * Math.max(0, Math.sin((2.8 - peekT) * 7 - i * 1.3));
        if (on < 0.01) continue;
        var w = M.ap(T, c.windows[i][0], c.windows[i][1]), p = K.vPt(w[0], w[1], 0), R = a0 * 0.09;
        var gr = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], R);
        gr.addColorStop(0, F.rgba(1, 0.85, 0.5, 0.5 * on));
        gr.addColorStop(1, 'rgba(255,190,90,0)');
        g.fillStyle = gr;
        g.fillRect(p[0] - R, p[1] - R, R * 2, R * 2);
      }
      g.globalCompositeOperation = 'source-over';
    }
    for (var k = 0; k < fx.length; k++) {
      var f = fx[k];
      if (f.t < 0) continue;
      var u = f.t / f.dur;
      if (f.type === 'fw') {
        g.globalCompositeOperation = 'lighter';
        var p0 = K.vPt(f.x, f.y, 0), rr = a0 * 0.28 * F.ease(Math.min(1, u * 1.6)), al = (1 - u) * 0.9;
        for (var j = 0; j < f.n; j++) {
          var an = (j / f.n) * TAU + f.x * 3, qx = p0[0] + Math.cos(an) * rr, qy = p0[1] + Math.sin(an) * rr + a0 * 0.05 * u * u;
          g.fillStyle = F.rgba(f.col[0], f.col[1], f.col[2], al);
          star(g, qx, qy, a0 * 0.012, a0 * 0.005, an);
          g.fill();
        }
        g.globalCompositeOperation = 'source-over';
      } else if (f.type === 'confetti') {
        var pc = K.vPt(f.x + 0.05 * Math.sin(f.t * 3 + f.col * 9), f.y - 1.3 * u, 0);
        var cc = f.col < 0.33 ? [1, 0.8, 0.3] : f.col < 0.66 ? [1, 0.6, 0.66] : [0.66, 0.8, 1];
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = F.rgba(cc[0], cc[1], cc[2], 0.55 * (1 - u));
        g.beginPath(); g.ellipse(pc[0], pc[1], a0 * 0.012, a0 * 0.006, f.t * 4 + f.col * 6, 0, TAU); g.fill();
        g.globalCompositeOperation = 'source-over';
      }
    }
  };

  // 机の上（実物まわり）の演出：ゆげ・あおぎ・電球の煙・ねじる
  P.drawTable = function (g) {
    if (K.S.phase !== 'play') return;
    var lamp = K.lamp;
    g.setTransform(1, 0, 0, 1, 0, 0);
    for (var k = 0; k < fx.length; k++) {
      var f = fx[k];
      if (f.t < 0) continue;
      var u = f.t / f.dur;
      if (f.type === 'steam' && f.o) {
        var b = physBox(f.o), s = (b[2] - b[0]) * 0.5 + 6;
        var x = (b[0] + b[2]) / 2 + f.dx * s * 0.6 + Math.sin(f.t * 5 + f.dx * 9) * s * 0.15, y = b[1] - u * s * 2.2;
        g.fillStyle = 'rgba(245,240,232,' + (0.35 * (1 - u)).toFixed(3) + ')';
        g.beginPath(); g.arc(x, y, s * (0.15 + 0.35 * u), 0, TAU); g.fill();
      } else if (f.type === 'fan' && f.o) {
        var fb = physBox(f.o), cx = (fb[0] + fb[2]) / 2, cy = (fb[1] + fb[3]) / 2, rs = (fb[2] - fb[0]) * 0.8 + 12;
        g.strokeStyle = 'rgba(220,235,255,' + (0.7 * (1 - u)).toFixed(3) + ')';
        g.lineWidth = Math.max(1.5, rs * 0.06);
        g.lineCap = 'round';
        for (var w = 0; w < 3; w++) {
          g.beginPath();
          g.arc(cx - rs * 0.9 + u * rs * 0.4, cy - rs * 0.3 + w * rs * 0.3, rs * 0.35, -0.6, 0.6);
          g.stroke();
        }
      } else if (f.type === 'smoke') {
        var so = K.vPt(lamp.bx, 0.83, lamp.z), a = K.vA(lamp.z);
        var sx = so[0] + a * 0.012 * Math.sin(f.t * 3) + a * 0.03 * u, sy = so[1] - a * 0.12 * u;
        g.fillStyle = 'rgba(200,195,190,' + (0.32 * (1 - u) * (f.s || 1)).toFixed(3) + ')';
        g.beginPath(); g.arc(sx, sy, a * (0.008 + 0.025 * u), 0, TAU); g.fill();
      } else if (f.type === 'twist') {
        var bp = K.vPt(lamp.bx, C.LY, lamp.z), ra = K.vA(lamp.z) * 0.06;
        g.strokeStyle = 'rgba(255,240,200,' + (0.8 * (1 - u)).toFixed(3) + ')';
        g.lineWidth = Math.max(2, ra * 0.12);
        g.beginPath(); g.arc(bp[0], bp[1], ra, -0.5 + u * 2, 1.6 + u * 2); g.stroke();
        var ea = 1.6 + u * 2, ex = bp[0] + Math.cos(ea) * ra, ey = bp[1] + Math.sin(ea) * ra;
        g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex - ra * 0.3, ey - ra * 0.05); g.lineTo(ex + ra * 0.02, ey - ra * 0.3); g.closePath();
        g.fillStyle = g.strokeStyle; g.fill();
      }
    }
  };

  // 画面の上にかぶせる演出（星・ハート・…・目まわり・汗・シール）
  P.drawOverlay = function (g) {
    var S = K.S;
    if (S.phase !== 'play') return;
    var a0 = K.vA(0), H = K.H(), W = K.W();
    g.setTransform(1, 0, 0, 1, 0, 0);
    // ゆるんだ電球は、なおし方（トントン）をそっと見せる
    if (K.lamp.loose && cur.state === 'open') {
      var bp = K.vPt(K.lamp.bx, C.LY, K.lamp.z), pr = K.vA(K.lamp.z) * 0.07, ph = (S.t * 1.2) % 1;
      g.strokeStyle = 'rgba(255,235,190,' + (0.45 * (1 - ph)).toFixed(3) + ')';
      g.lineWidth = Math.max(2, pr * 0.1);
      g.beginPath(); g.arc(bp[0], bp[1], pr * (1 + ph), 0, TAU); g.stroke();
    }
    for (var k = 0; k < fx.length; k++) {
      var f = fx[k];
      if (f.t < 0) continue;
      var u = f.t / f.dur, p, al;
      if (f.type === 'rstar') {
        p = K.vPt(f.x, f.y + 0.25 * F.ease(Math.min(1, u * 1.5)), 0);
        al = u < 0.75 ? 1 : 1 - (u - 0.75) / 0.25;
        var R = a0 * (f.big ? 0.05 : 0.04) * (0.6 + 0.4 * F.ease(Math.min(1, u * 4)));
        g.globalCompositeOperation = 'lighter';
        var gl = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], R * 2.4);
        gl.addColorStop(0, F.rgba(1, 0.85, 0.4, 0.45 * al)); gl.addColorStop(1, 'rgba(255,200,80,0)');
        g.fillStyle = gl; g.fillRect(p[0] - R * 2.4, p[1] - R * 2.4, R * 4.8, R * 4.8);
        g.globalCompositeOperation = 'source-over';
        star(g, p[0], p[1], R, R * 0.45, Math.sin(f.t * 3) * 0.2);
        g.fillStyle = F.rgba(1, 0.84, 0.3, al); g.fill();
        g.strokeStyle = F.rgba(0.6, 0.4, 0.1, al * 0.8); g.lineWidth = Math.max(1, R * 0.08); g.stroke();
      } else if (f.type === 'heart') {
        p = K.vPt(f.x + 0.03 * Math.sin(f.t * 5 + f.x * 20), f.y + 0.3 * u, 0);
        al = 1 - u * u;
        heart(g, p[0], p[1], a0 * 0.028 * (0.7 + 0.3 * Math.min(1, u * 5)));
        g.fillStyle = F.rgba(1, 0.55, 0.65, 0.9 * al); g.fill();
      } else if (f.type === 'dots') {
        p = K.vPt(f.x, f.y, 0);
        for (var d = 0; d < 3; d++) {
          var on = F.sstep(d * 0.15, d * 0.15 + 0.1, u) * (1 - F.sstep(0.8, 1, u));
          if (on <= 0) continue;
          g.fillStyle = F.rgba(0.97, 0.95, 0.9, 0.85 * on);
          g.beginPath(); g.arc(p[0] + (d - 1) * a0 * 0.045, p[1] - Math.sin(f.t * 4 + d) * a0 * 0.006, a0 * 0.014, 0, TAU); g.fill();
          g.strokeStyle = F.rgba(0.3, 0.25, 0.2, 0.4 * on); g.lineWidth = 1.5; g.stroke();
        }
      } else if (f.type === 'spark') {
        p = K.vPt(f.x, f.y + 0.05 * u, 0);
        al = Math.sin(Math.PI * Math.min(1, u));
        var sr = a0 * 0.022 * al;
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = F.rgba(1, 0.95, 0.75, al);
        g.beginPath();
        g.moveTo(p[0], p[1] - sr); g.quadraticCurveTo(p[0], p[1], p[0] + sr, p[1]); g.quadraticCurveTo(p[0], p[1], p[0], p[1] + sr);
        g.quadraticCurveTo(p[0], p[1], p[0] - sr, p[1]); g.quadraticCurveTo(p[0], p[1], p[0], p[1] - sr);
        g.fill();
        g.globalCompositeOperation = 'source-over';
      } else if (f.type === 'pspark') {
        var dd = 30 * K.pxScale() * F.ease(u), xx = f.px + Math.cos(f.a) * dd, yy = f.py + Math.sin(f.a) * dd;
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = F.rgba(1, 0.92, 0.7, 1 - u);
        g.beginPath(); g.arc(xx, yy, 4 * K.pxScale() * (1 - u) + 1, 0, TAU); g.fill();
        g.globalCompositeOperation = 'source-over';
      } else if (f.type === 'note') {
        p = K.vPt(f.x + 0.04 * Math.sin(f.t * 4), f.y + 0.2 * u, 0);
        al = Math.sin(Math.PI * u) * 0.8;
        var ns = a0 * 0.022;
        g.fillStyle = F.rgba(1, 0.9, 0.6, al); g.strokeStyle = F.rgba(1, 0.9, 0.6, al);
        g.beginPath(); g.ellipse(p[0], p[1], ns * 0.55, ns * 0.4, -0.4, 0, TAU); g.fill();
        g.lineWidth = Math.max(1.5, ns * 0.15);
        g.beginPath(); g.moveTo(p[0] + ns * 0.5, p[1]); g.lineTo(p[0] + ns * 0.5, p[1] - ns * 1.6); g.lineTo(p[0] + ns * 1.1, p[1] - ns * 1.2); g.stroke();
      } else if ((f.type === 'swirl' || f.type === 'sweat' || f.type === 'ring') && f.o) {
        if (f.o.st.vis === false) continue;
        var b = shadowBox(f.o), top = K.vPt((b[0] + b[2]) / 2, Math.min(b[3], 2.05), 0), bw = (b[2] - b[0]) * a0;
        if (f.type === 'swirl') {
          for (var s = 0; s < 3; s++) {
            var an = f.t * 4 + s * TAU / 3, rx = Math.max(a0 * 0.04, bw * 0.3);
            var sx = top[0] + Math.cos(an) * rx, sy = top[1] - a0 * 0.025 + Math.sin(an) * rx * 0.3;
            star(g, sx, sy, a0 * 0.014, a0 * 0.006, an);
            g.fillStyle = F.rgba(1, 0.88, 0.4, 0.9 * (1 - F.sstep(0.8, 1, u))); g.fill();
          }
        } else if (f.type === 'sweat') {
          var dx = top[0] + f.dx * Math.max(a0 * 0.035, bw * 0.35), dy = top[1] + a0 * 0.02 + u * a0 * 0.05, ds = a0 * 0.012;
          g.fillStyle = F.rgba(0.7, 0.88, 1, 0.85 * (1 - u));
          g.beginPath(); g.moveTo(dx, dy - ds * 1.6); g.quadraticCurveTo(dx + ds, dy, dx, dy + ds); g.quadraticCurveTo(dx - ds, dy, dx, dy - ds * 1.6); g.fill();
        } else {
          var c = K.vPt((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, 0), rr = Math.max(a0 * 0.07, Math.hypot(b[2] - b[0], b[3] - b[1]) * a0 * 0.55);
          var ra = f.o.st.rot;
          g.strokeStyle = 'rgba(255,240,200,0.55)';
          g.lineWidth = Math.max(2, a0 * 0.006);
          g.beginPath(); g.arc(c[0], c[1], rr, -ra - 1.2, -ra + 0.9); g.stroke();
          var ea = -ra + 0.9, ex = c[0] + Math.cos(ea) * rr, ey = c[1] + Math.sin(ea) * rr, as = a0 * 0.02;
          g.fillStyle = 'rgba(255,240,200,0.7)';
          g.beginPath(); g.moveTo(ex + as * Math.cos(ea + 1.57), ey + as * Math.sin(ea + 1.57));
          g.lineTo(ex + as * Math.cos(ea), ey + as * Math.sin(ea)); g.lineTo(ex - as * Math.cos(ea), ey - as * Math.sin(ea)); g.closePath(); g.fill();
        }
      } else if (f.type === 'badge') {
        var bk = bookPos(), s0 = K.vPt(f.x, f.y, 0), e = F.ease(F.clamp((u - 0.45) / 0.55, 0, 1));
        var bxp = F.lerp(F.clamp(s0[0], W * 0.1, W * 0.9), bk[0], e), byp = F.lerp(F.clamp(s0[1], H * 0.12, H * 0.8), bk[1], e);
        var br = Math.min(W, H) * (f.fresh ? 0.05 : 0.035) * (u < 0.15 ? F.ease(u / 0.15) : 1) * (1 - 0.6 * e);
        drawBadge(g, f.id, bxp, byp, br, show.got[f.id] || save.got[f.id] || 0, true);
        if (u > 0.95) bookPulse = 1;
      }
    }
    drawHint(g);
  };

  // ------------------------------------------------------------ ヒント（文字なし：光る指先のおばけ）
  var hintI = 0, hintT0 = -1;
  function drawHint(g) {
    var S = K.S;
    if (fin || cur.state !== 'open' || S.idleT < 9 || Object.keys(grabs).length) { hintT0 = -1; return; }
    if (hintT0 < 0) { hintT0 = S.t; hintI = pickHint(); }
    var t = S.t - hintT0, per = 3.2;
    if (t > per * 2) { hintT0 = S.t; hintI = pickHint(); t = 0; }
    var u = (t % per) / per, a0 = K.vA(0), pts, press = false, tapN = 0;
    var ch = PK.child, rb = PK.rabbit, de = PK.deer;
    if (hintI === 0 && ch.st.vis !== false) {
      var cb = shadowBox(ch), dw = doorWorld();
      pts = [K.vPt((cb[0] + cb[2]) / 2, (cb[1] + cb[3]) / 2, 0), K.vPt(dw[0], (cb[1] + cb[3]) / 2, 0)];
    } else if (hintI === 1) {
      var rbx = shadowBox(rb), p0 = K.vPt((rbx[0] + rbx[2]) / 2, (rbx[1] + rbx[3]) / 2, 0);
      pts = [p0, [p0[0], p0[1] + (K.H() - p0[1]) * 0.55]];
    } else if (hintI === 2) {
      var bp = K.vPt(K.lamp.bx, C.LY, K.lamp.z);
      pts = [bp, bp]; tapN = 3;
    } else {
      var db = shadowBox(de), dp = K.vPt((db[0] + db[2]) / 2, (db[1] + db[3]) / 2, 0);
      pts = [dp, dp]; press = true;
    }
    if (!pts) return;
    var e = F.ease(F.clamp((u - 0.2) / 0.6, 0, 1));
    var x = F.lerp(pts[0][0], pts[1][0], e), y = F.lerp(pts[0][1], pts[1][1], e);
    var al = Math.sin(Math.PI * Math.min(1, u * 1.1)) * 0.55, R = a0 * 0.03;
    if (tapN) { var tu = (u * tapN) % 1; R *= 1 - 0.3 * Math.sin(Math.PI * tu); }
    g.globalCompositeOperation = 'lighter';
    var gr = g.createRadialGradient(x, y, 0, x, y, R * 2.2);
    gr.addColorStop(0, F.rgba(1, 0.97, 0.9, al)); gr.addColorStop(0.5, F.rgba(1, 0.9, 0.75, al * 0.4)); gr.addColorStop(1, 'rgba(255,220,180,0)');
    g.fillStyle = gr; g.fillRect(x - R * 2.2, y - R * 2.2, R * 4.4, R * 4.4);
    if (press && u > 0.2) {
      g.strokeStyle = F.rgba(1, 0.92, 0.75, al * 0.8); g.lineWidth = Math.max(2, a0 * 0.005);
      g.beginPath(); g.arc(x, y, R * 2.6, -HP, -HP + TAU * F.clamp((u - 0.2) / 0.6, 0, 1)); g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
  }
  function pickHint() {
    var order = [];
    if (!save.got.castle && !save.got.castleRide && !save.got.castleHug) order.push(0);
    if (!save.got.giant && !save.got.blob) order.push(1);
    if (!save.got.dance && !save.got.bulb) order.push(2);
    if (!save.got.upside) order.push(3);
    if (!order.length) order = [0, 1, 2, 3];
    hintI = (hintI + 1) % 4;
    for (var i = 0; i < 4; i++) { var c = (hintI + i) % 4; if (order.indexOf(c) >= 0) return c; }
    return order[0];
  }

  // ------------------------------------------------------------ シール（ミニ影絵）
  var badgeCache = {}, bookPulse = 0;
  var ICON_ST = { legA: 0.25, armA: 0.15, swing: -0.1, ear: 0.05, graze: 0, look: 0, walk: 0.6, ph: 0.8, door: 0, t: 0, wind: 0.5, flap: 0.7, nod: 0, dance: 0 };
  function sil(g, id, x, y, s, rot, flip, alpha) {
    var o = objById(id);
    if (!o) return;
    var c = o.pup ? o.pup.ctr : id === 'castle' ? [0, 0.5] : [0, 0];
    var T = M.mul([1, 0, 0, 1, x, y], M.mul(M.piv(0, 0, rot || 0, 1), M.mul([s * (flip || 1), 0, 0, -s, 0, 0], M.tr(-c[0], -c[1]))));
    for (var i = 0; i < o.parts.length; i++) {
      var p = o.parts[i], sh = p.dyn ? p.dyn(ICON_ST) : p.sh;
      if (!sh) continue;
      M.set(g, p.xf ? M.mul(T, p.xf(ICON_ST)) : T);
      g.fillStyle = p.kind === 'cello' ? p.tcss : p.kind === 'trace' ? 'rgba(60,60,75,' + (0.35 * (alpha || 1)).toFixed(2) + ')' : 'rgba(26,21,18,' + (alpha || 1) + ')';
      g.fill(sh.path());
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  function iconNote(g, x, y, s) {
    g.fillStyle = '#2b2219'; g.strokeStyle = '#2b2219'; g.lineWidth = Math.max(1, s * 0.22);
    g.beginPath(); g.ellipse(x, y, s * 0.55, s * 0.4, -0.4, 0, TAU); g.fill();
    g.beginPath(); g.moveTo(x + s * 0.5, y); g.lineTo(x + s * 0.5, y - s * 1.6); g.lineTo(x + s * 1.1, y - s * 1.2); g.stroke();
  }
  // 1つのシールの絵（半径 1 の円の中、上が +y）
  function iconScene(g, id, cx, cy, R) {
    function S_(oid, x, y, s, rot, flip, al) { sil(g, oid, cx + x * R, cy - y * R, s * R, rot ? -rot : 0, flip, al); }
    var castle = function () { S_('castle', 0.05, 0.12, 1.25); };
    switch (id) {
      case 'castle': castle(); S_('child', -0.42, -0.42, 2.3); break;
      case 'castleRide': castle(); S_('deer', -0.3, -0.38, 2.0); S_('child', -0.33, -0.06, 2.0); break;
      case 'castleHug': castle(); S_('child', -0.5, -0.42, 2.2); S_('rabbit', -0.48, -0.04, 2.2); break;
      case 'moon': S_('moon', 0, 0.05, 5.5); S_('rabbit', 0.0, 0.02, 3.2); break;
      case 'party':
        S_('child', -0.5, -0.1, 2.6, 0.2); S_('rabbit', 0.05, -0.25, 3.0, -0.2); S_('deer', 0.48, -0.05, 2.4, 0.15, -1);
        var cc = ['#f5c84a', '#f29aa6', '#9cc4f2'];
        for (var q = 0; q < 9; q++) {
          g.fillStyle = cc[q % 3];
          g.beginPath(); g.ellipse(cx + Math.cos(q * 2.4) * R * 0.62, cy - R * (0.45 + 0.2 * Math.sin(q * 1.7)), R * 0.06, R * 0.035, q, 0, TAU); g.fill();
        }
        break;
      case 'world': S_('castle', 0.0, 0.42, 1.05, Math.PI); S_('child', -0.36, -0.38, 2.4); S_('rabbit', -0.02, -0.5, 2.6); S_('moon', 0.42, -0.36, 2.0, Math.PI); break;
      case 'giant': S_('child', 0.15, 0.0, 6.0); S_('child', -0.55, -0.48, 1.8); break;
      case 'ride': S_('deer', 0.0, -0.15, 3.4, 0, -1); S_('child', 0.04, 0.18, 3.4, 0, -1); break;
      case 'hug': S_('child', 0, -0.2, 4.0); S_('rabbit', 0.04, 0.42, 4.0); break;
      case 'dance': S_('child', -0.35, -0.05, 3.2, 0.25); S_('rabbit', 0.35, -0.2, 3.6, -0.25); iconNote(g, cx + R * 0.05, cy - R * 0.5, R * 0.13); iconNote(g, cx + R * 0.45, cy - R * 0.62, R * 0.1); break;
      case 'chimera': S_('deer', 0, -0.12, 3.6, 0, -1); S_('rabbit', -0.26, 0.27, 3.6, 0, -1); break;
      case 'upside': S_('deer', 0, 0.02, 3.0, Math.PI, -1); break;
      case 'fly':
        S_('bird0', 0.02, 0.38, 6.5);
        g.strokeStyle = 'rgba(26,21,18,0.8)'; g.lineWidth = Math.max(1, R * 0.03);
        g.beginPath(); g.moveTo(cx + R * 0.02, cy - R * 0.33); g.lineTo(cx + R * 0.02, cy - R * 0.05); g.stroke();
        S_('rabbit', 0.0, -0.3, 3.6, 0.15); break;
      case 'peek': S_('castle', 0.15, -0.1, 0.9); S_('child', -0.4, 0.0, 6.5); break;
      case 'spin': S_('child', 0, 0, 4.2, 0, 0.35); break;
      case 'blob':
        var bg = g.createRadialGradient(cx, cy, 0, cx, cy, R * 0.85);
        bg.addColorStop(0, 'rgba(40,34,30,0.6)'); bg.addColorStop(0.6, 'rgba(40,34,30,0.35)'); bg.addColorStop(1, 'rgba(40,34,30,0)');
        g.fillStyle = bg; g.beginPath(); g.arc(cx, cy, R * 0.85, 0, TAU); g.fill();
        break;
      case 'steam':
        S_('rabbit', 0, -0.15, 4.5, 0.3);
        g.strokeStyle = 'rgba(120,115,110,0.6)'; g.lineWidth = R * 0.08; g.lineCap = 'round';
        for (var w = 0; w < 3; w++) { g.beginPath(); g.moveTo(cx + (w - 1) * R * 0.25, cy - R * 0.25); g.quadraticCurveTo(cx + (w - 1) * R * 0.25 + R * 0.12, cy - R * 0.45, cx + (w - 1) * R * 0.25, cy - R * 0.62); g.stroke(); }
        break;
      case 'fall': S_('deer', 0, -0.25, 3.4, HP, -1); break;
      case 'bulb':
        g.save(); g.translate(cx, cy); g.rotate(0.35);
        g.fillStyle = 'rgba(255,220,150,0.95)'; g.beginPath(); g.arc(0, -R * 0.1, R * 0.36, 0, TAU); g.fill();
        g.fillStyle = '#2b2219'; g.fillRect(-R * 0.17, R * 0.22, R * 0.34, R * 0.3);
        g.restore();
        g.fillStyle = 'rgba(150,145,140,0.6)';
        g.beginPath(); g.arc(cx + R * 0.35, cy - R * 0.52, R * 0.12, 0, TAU); g.arc(cx + R * 0.5, cy - R * 0.68, R * 0.08, 0, TAU); g.fill();
        break;
      case 'bonk': S_('castle', 0.2, 0.05, 0.95); S_('child', -0.45, -0.1, 2.8, Math.PI); break;
    }
  }
  function drawBadge(g, id, x, y, R, grade, got) {
    var key = id + '|' + (got ? 1 : 0) + '|' + Math.round(R);
    var c = badgeCache[key];
    if (!c) {
      var S2 = Math.ceil(R * 2.6) + 4;
      c = F.canvas(S2, S2);
      var b = c.getContext('2d'), cx = S2 / 2, cy = S2 / 2, r = RK[id];
      var rim = r.kind === 'oops' ? [0.55, 0.72, 0.9] : r.kind === 'fun' ? [0.95, 0.55, 0.65] : [0.85, 0.65, 0.25];
      if (got) {
        var bgr = b.createRadialGradient(cx, cy - R * 0.2, 0, cx, cy, R);
        bgr.addColorStop(0, '#fbf5e6'); bgr.addColorStop(1, '#e8dcc0');
        b.fillStyle = bgr;
        b.beginPath(); b.arc(cx, cy, R, 0, TAU); b.fill();
        b.save(); b.beginPath(); b.arc(cx, cy, R * 0.94, 0, TAU); b.clip();
        iconScene(b, id, cx, cy, R);
        b.restore();
        b.setTransform(1, 0, 0, 1, 0, 0);
        b.strokeStyle = F.rgb(rim[0], rim[1], rim[2]); b.lineWidth = Math.max(2, R * 0.1);
        b.beginPath(); b.arc(cx, cy, R * 0.97, 0, TAU); b.stroke();
      } else {
        b.fillStyle = 'rgba(60,20,20,0.55)';
        b.beginPath(); b.arc(cx, cy, R, 0, TAU); b.fill();
        b.strokeStyle = 'rgba(230,190,140,0.35)'; b.lineWidth = Math.max(1.5, R * 0.06);
        b.setLineDash([R * 0.15, R * 0.12]);
        b.beginPath(); b.arc(cx, cy, R * 0.9, 0, TAU); b.stroke();
        b.setLineDash([]);
      }
      c = badgeCache[key] = c;
    }
    g.drawImage(c, x - c.width / 2, y - c.height / 2);
    if (got && grade > 0 && RK[id].kind !== 'fun') {
      for (var i = 0; i < grade; i++) {
        star(g, x + (i - (grade - 1) / 2) * R * 0.42, y + R * 0.98, R * 0.2, R * 0.09, 0);
        g.fillStyle = '#f5c84a'; g.fill();
        g.strokeStyle = 'rgba(110,70,20,0.8)'; g.lineWidth = Math.max(1, R * 0.03); g.stroke();
      }
    } else if (got && RK[id].kind === 'fun') {
      heart(g, x, y + R * 0.98, R * 0.17);
      g.fillStyle = '#f28aa0'; g.fill();
    }
  }

  // 机の隅のパンフレット（触るとシール帳）
  function bookPos() {
    var W = K.W(), H = K.H(), s = Math.min(W, H) * 0.075;
    return [s * 1.5, H - s * 1.6, s];
  }
  function hitBook(px, py) {
    if (K.S.phase !== 'play') return false;
    var b = bookPos();
    return Math.abs(px - b[0]) < b[2] * 1.3 && Math.abs(py - b[1]) < b[2] * 1.3;
  }
  P.drawBook = function (g, dt) {
    if (K.S.phase !== 'play') return;
    var b = bookPos(), s = b[2], n = 0;
    for (var id in save.got) if (RK[id]) n++;
    bookPulse = Math.max(0, bookPulse - dt * 1.5);
    var sc = 1 + 0.18 * Math.sin(Math.PI * bookPulse);
    g.setTransform(sc, 0, 0, sc, b[0], b[1]);
    g.rotate(-0.12);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(-s * 0.72 + s * 0.08, -s * 0.95 + s * 0.1, s * 1.44, s * 1.9);
    g.fillStyle = '#7e1a1f';
    g.fillRect(-s * 0.72, -s * 0.95, s * 1.44, s * 1.9);
    g.fillStyle = '#efe4c8';
    g.fillRect(-s * 0.6, -s * 0.82, s * 1.2, s * 1.64);
    star(g, 0, -s * 0.42, s * 0.3, s * 0.13, 0);
    g.fillStyle = '#d9a640'; g.fill();
    // 集めたシールの数を、小さな丸で
    for (var i = 0; i < RES.length; i++) {
      var cx = -s * 0.42 + (i % 5) * s * 0.21, cy = s * 0.02 + Math.floor(i / 5) * s * 0.18;
      g.fillStyle = save.got[RES[i].id] !== undefined ? (RES[i].kind === 'oops' ? '#7fa8d8' : RES[i].kind === 'fun' ? '#e98aa0' : '#d9a640') : 'rgba(80,60,50,0.25)';
      g.beginPath(); g.arc(cx, cy, s * 0.07, 0, TAU); g.fill();
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (n === 0) return;
  };

  // 幕（赤いビロード）と、閉じた幕の上のシール帳
  var curtainImg = null;
  function buildCurtain() {
    F.free(curtainImg);
    var W = K.W(), H = K.H(), w = Math.ceil(W * 0.53);
    curtainImg = F.canvas(w, H);
    var g = curtainImg.getContext('2d');
    g.fillStyle = 'rgb(140,22,28)';
    g.fillRect(0, 0, w, H);
    var nf = 9;
    for (var i = 0; i < nf; i++) {
      var x0 = (i / nf) * w, fw = w / nf;
      var gr = g.createLinearGradient(x0, 0, x0 + fw, 0);
      gr.addColorStop(0, 'rgba(30,0,5,0.45)'); gr.addColorStop(0.45, 'rgba(255,150,150,0.18)'); gr.addColorStop(0.6, 'rgba(255,170,170,0.1)'); gr.addColorStop(1, 'rgba(30,0,5,0.45)');
      g.fillStyle = gr; g.fillRect(x0, 0, fw, H);
    }
    var hem = H * 0.025;
    g.fillStyle = 'rgb(200,160,72)'; g.fillRect(0, H - hem * 1.8, w, hem * 0.5);
    var bt = g.createLinearGradient(0, H * 0.75, 0, H);
    bt.addColorStop(0, 'rgba(0,0,0,0)'); bt.addColorStop(1, 'rgba(20,0,0,0.35)');
    g.fillStyle = bt; g.fillRect(0, H * 0.75, w, H * 0.25);
  }
  P.layout = function () { buildCurtain(); badgeCache = {}; };
  P.drawCurtain = function (g) {
    if (cur.state === 'open' || !curtainImg) return;
    var W = K.W(), H = K.H(), e = F.ease(cur.k), w = curtainImg.width;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(curtainImg, -w + e * w, 0);
    g.save(); g.translate(W + w - e * w, 0); g.scale(-1, 1); g.drawImage(curtainImg, 0, 0); g.restore();
    if (cur.state === 'closed' || (cur.state === 'opening' && cur.k > 0.85)) drawCard(g, cur.state === 'closed' ? cur.t : 9);
  };
  function drawCard(g, t) {
    var W = K.W(), H = K.H(), cw = Math.min(W * 0.86, H * 1.2), ch = Math.min(H * 0.84, cw * 0.78);
    var x0 = (W - cw) / 2, y0 = (H - ch) / 2, ap = F.ease(Math.min(1, t / 0.5));
    g.globalAlpha = ap;
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.fillRect(x0 + cw * 0.015, y0 + cw * 0.015, cw, ch);
    g.fillStyle = '#efe4c8';
    g.fillRect(x0, y0, cw, ch);
    g.strokeStyle = '#b88a3a'; g.lineWidth = Math.max(2, cw * 0.006);
    g.strokeRect(x0 + cw * 0.015, y0 + cw * 0.015, cw - cw * 0.03, ch - cw * 0.03);
    var top = y0 + ch * 0.05;
    if (!cur.book && cur.endId) {
      // きょうの結末と、星（大成功 3 / ふつう 2 / いまいち 1）
      var bR = ch * 0.1;
      drawBadge(g, cur.endId, x0 + cw * 0.3, top + bR * 1.05, bR, cur.grade, true);
      for (var i = 0; i < 3; i++) {
        var on = i < cur.grade, pop = F.ease(F.clamp((t - 0.5 - i * 0.35) / 0.3, 0, 1));
        var sx = x0 + cw * 0.5 + i * ch * 0.13, sy = top + bR * 1.05, sr = ch * 0.055 * (on ? 0.6 + 0.4 * pop : 1);
        star(g, sx, sy, sr, sr * 0.45, 0);
        g.fillStyle = on && pop > 0 ? '#f2be3c' : 'rgba(120,90,60,0.2)'; g.fill();
        if (on && pop > 0) { g.strokeStyle = 'rgba(110,70,20,0.8)'; g.lineWidth = Math.max(1, sr * 0.06); g.stroke(); }
      }
      top += bR * 2.5;
    } else top += ch * 0.04;
    // シール帳 5×4
    var cols = 5, rows = 4, gw = cw * 0.86, gh = y0 + ch * 0.95 - top, cellW = gw / cols, cellH = gh / rows;
    var R = Math.min(cellW, cellH) * 0.36;
    for (var k = 0; k < RES.length; k++) {
      var r = RES[k], cx = x0 + (cw - gw) / 2 + (k % cols + 0.5) * cellW, cy = top + (Math.floor(k / cols) + 0.45) * cellH;
      var got = save.got[r.id] !== undefined, fresh = cur.showGot && cur.showGot.indexOf(r.id) >= 0 && !cur.book;
      var sc = 1;
      if (fresh) {
        var idx = cur.showGot.indexOf(r.id), pt = t - 1.2 - idx * 0.3;
        sc = pt < 0 ? 0.85 : 1 + 0.25 * Math.sin(Math.PI * Math.min(1, pt / 0.35)) * (pt < 0.35 ? 1 : 0);
        if (pt > 0 && pt < 0.6) {
          g.globalCompositeOperation = 'lighter';
          var gl = g.createRadialGradient(cx, cy, 0, cx, cy, R * 1.6);
          gl.addColorStop(0, 'rgba(255,220,140,' + (0.5 * (1 - pt / 0.6)).toFixed(3) + ')'); gl.addColorStop(1, 'rgba(255,200,100,0)');
          g.fillStyle = gl; g.fillRect(cx - R * 1.6, cy - R * 1.6, R * 3.2, R * 3.2);
          g.globalCompositeOperation = 'source-over';
        }
        if (Math.abs(pt) < 0.02) A().chime(4 + idx % 5, 0.06);
      }
      drawBadge(g, r.id, cx, cy, R * sc, save.got[r.id] || 0, got);
    }
    g.globalAlpha = 1;
  }

  // ------------------------------------------------------------ 初期化
  P.init = function (core) {
    K = core;
    pups = []; PK = {};
    for (var i = 0; i < K.scene.length; i++) if (K.scene[i].pup) { pups.push(K.scene[i]); PK[K.scene[i].pup.kind] = K.scene[i]; }
  };
  P.busy = function () { return !!fin || cur.state !== 'open'; };
  P.covered = function () { return cur.state === 'closed'; };
  P.grabbing = function () { for (var k in grabs) return true; return false; };
  P.state = function () {
    var o = {};
    pups.forEach(function (p) {
      var st = p.st;
      o[p.pup.kind] = { ctl: st.ctl, x: +st.x.toFixed(3), lift: +st.lift.toFixed(3), z: +st.z.toFixed(3), rot: +st.rot.toFixed(2), blur: +blurRatio(p).toFixed(3), size: +sizeRatio(p).toFixed(2), heat: +st.heat.toFixed(2), link: st.link ? st.link.type : null, vis: st.vis };
    });
    return { pups: o, fin: fin ? { kind: fin.kind, t: +fin.t.toFixed(2), grade: fin.grade } : null, cur: cur.state, show: show.got, save: save.got, lamp: { loose: K.lamp.loose, E: +(lampFx.E || 0).toFixed(3), danceT: +lampFx.danceT.toFixed(2) }, fx: fx.length };
  };
  P.shadowPx = function (kind) { var b = pxBox(shadowBox(PK[kind])); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, b]; };
  P.doorPx = function () { var d = doorWorld(); return K.vPt(d[0], d[1], 0); };
  P.moonPx = function () { var m = objById('moon'); return K.vPt(m.st.m[4], m.st.m[5], 0); };
  P.forceFinale = startFinale;
  P.resetSave = function () { save = { got: {}, shows: 0 }; persist(); };
})();
