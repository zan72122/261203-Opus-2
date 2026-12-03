/* 影絵劇場 f67 — 共通ユーティリティ（数学・行列・形状ビルダー） */
(function () {
  'use strict';
  var F = (window.F67 = window.F67 || {});

  F.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  F.lerp = function (a, b, t) { return a + (b - a) * t; };
  F.sstep = function (a, b, x) {
    var t = (x - a) / (b - a);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t * t * (3 - 2 * t);
  };
  F.ease = function (t) {
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };
  F.rng = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  // なめらかな揺らぎ（-1..1 付近）
  F.wob = function (t, s) {
    return 0.5 * Math.sin(t + s) + 0.3 * Math.sin(t * 2.17 + s * 1.7) + 0.2 * Math.sin(t * 0.61 + s * 2.3);
  };

  // ---- 2D アフィン行列 [a,b,c,d,e,f]（canvas の setTransform と同じ並び）----
  var M = (F.M = {});
  M.I = function () { return [1, 0, 0, 1, 0, 0]; };
  M.mul = function (m, n) {
    return [
      m[0] * n[0] + m[2] * n[1],
      m[1] * n[0] + m[3] * n[1],
      m[0] * n[2] + m[2] * n[3],
      m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4],
      m[1] * n[4] + m[3] * n[5] + m[5]
    ];
  };
  M.tr = function (x, y) { return [1, 0, 0, 1, x, y]; };
  M.trs = function (x, y, r, sx, sy) {
    var c = Math.cos(r), s = Math.sin(r);
    return [c * sx, s * sx, -s * sy, c * sy, x, y];
  };
  // ピボット (px,py) まわりの回転・拡縮
  M.piv = function (px, py, r, sx, sy) {
    return M.mul(M.tr(px, py), M.mul(M.trs(0, 0, r, sx, sy === undefined ? sx : sy), M.tr(-px, -py)));
  };
  M.ap = function (m, x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; };
  M.set = function (g, m) { g.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]); };

  // ---- 形状（多角形・円の和集合）。向きを揃えて nonzero 塗りで和集合になる ----
  function Shape() {
    this.items = [];
    this.bb = [Infinity, Infinity, -Infinity, -Infinity];
    this._p = null;
  }
  Shape.prototype._pt = function (x, y) {
    var b = this.bb;
    if (x < b[0]) b[0] = x;
    if (y < b[1]) b[1] = y;
    if (x > b[2]) b[2] = x;
    if (y > b[3]) b[3] = y;
  };
  Shape.prototype.poly = function (a) {
    var n = a.length, area = 0, i;
    for (i = 0; i < n; i += 2) {
      var j = (i + 2) % n;
      area += a[i] * a[j + 1] - a[j] * a[i + 1];
    }
    if (area < 0) {
      var r = [];
      for (i = n - 2; i >= 0; i -= 2) r.push(a[i], a[i + 1]);
      a = r;
    }
    this.items.push({ t: 0, a: a });
    for (i = 0; i < a.length; i += 2) this._pt(a[i], a[i + 1]);
    this._p = null;
    return this;
  };
  Shape.prototype.circle = function (x, y, r) {
    this.items.push({ t: 1, x: x, y: y, r: r });
    this._pt(x - r, y - r);
    this._pt(x + r, y + r);
    this._p = null;
    return this;
  };
  Shape.prototype.ellipse = function (x, y, rx, ry, rot) {
    this.items.push({ t: 2, x: x, y: y, rx: rx, ry: ry, rot: rot || 0 });
    var m = Math.max(rx, ry);
    this._pt(x - m, y - m);
    this._pt(x + m, y + m);
    this._p = null;
    return this;
  };
  // 輪（外円 − 内円）
  Shape.prototype.ring = function (x, y, r0, r1) {
    this.items.push({ t: 3, x: x, y: y, r0: r0, r1: r1 });
    this._pt(x - r0, y - r0);
    this._pt(x + r0, y + r0);
    this._p = null;
    return this;
  };
  Shape.prototype.add = function (other) {
    for (var i = 0; i < other.items.length; i++) this.items.push(other.items[i]);
    var b = other.bb;
    this._pt(b[0], b[1]);
    this._pt(b[2], b[3]);
    this._p = null;
    return this;
  };
  Shape.prototype.emit = function (p) {
    for (var k = 0; k < this.items.length; k++) {
      var it = this.items[k];
      if (it.t === 0) {
        var a = it.a;
        p.moveTo(a[0], a[1]);
        for (var i = 2; i < a.length; i += 2) p.lineTo(a[i], a[i + 1]);
        p.closePath();
      } else if (it.t === 1) {
        p.moveTo(it.x + it.r, it.y);
        p.arc(it.x, it.y, it.r, 0, Math.PI * 2, false);
        p.closePath();
      } else if (it.t === 2) {
        p.moveTo(it.x + it.rx * Math.cos(it.rot), it.y + it.rx * Math.sin(it.rot));
        p.ellipse(it.x, it.y, it.rx, it.ry, it.rot, 0, Math.PI * 2, false);
        p.closePath();
      } else {
        p.moveTo(it.x + it.r0, it.y);
        p.arc(it.x, it.y, it.r0, 0, Math.PI * 2, false);
        p.closePath();
        p.moveTo(it.x + it.r1, it.y);
        p.arc(it.x, it.y, it.r1, 0, Math.PI * 2, true);
        p.closePath();
      }
    }
    return p;
  };
  Shape.prototype.path = function () {
    if (!this._p) this._p = this.emit(new Path2D());
    return this._p;
  };
  F.Shape = Shape;

  // ---- ペン（曲線を点列に） ----
  function Pen(x, y) { this.a = [x, y]; }
  Pen.prototype.l = function (x, y) { this.a.push(x, y); return this; };
  Pen.prototype.q = function (cx, cy, x, y, n) {
    n = n || 8;
    var a = this.a, x0 = a[a.length - 2], y0 = a[a.length - 1];
    for (var i = 1; i <= n; i++) {
      var t = i / n, u = 1 - t;
      a.push(u * u * x0 + 2 * u * t * cx + t * t * x, u * u * y0 + 2 * u * t * cy + t * t * y);
    }
    return this;
  };
  Pen.prototype.c = function (ax, ay, bx, by, x, y, n) {
    n = n || 10;
    var a = this.a, x0 = a[a.length - 2], y0 = a[a.length - 1];
    for (var i = 1; i <= n; i++) {
      var t = i / n, u = 1 - t;
      a.push(
        u * u * u * x0 + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * x,
        u * u * u * y0 + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * y
      );
    }
    return this;
  };
  Pen.prototype.arc = function (cx, cy, r, a0, a1, n, ry) {
    n = n || 12;
    ry = ry === undefined ? r : ry;
    for (var i = 0; i <= n; i++) {
      var t = a0 + ((a1 - a0) * i) / n;
      this.a.push(cx + Math.cos(t) * r, cy + Math.sin(t) * ry);
    }
    return this;
  };
  F.Pen = Pen;

  // ---- 先細りの枝（2次曲線の芯線） ----
  F.limb = function (sh, x0, y0, x1, y1, w0, w1, bend, caps) {
    var dx = x1 - x0, dy = y1 - y0, L = Math.sqrt(dx * dx + dy * dy) || 1e-6;
    var nx = -dy / L, ny = dx / L;
    var cx = (x0 + x1) / 2 + nx * (bend || 0) * L, cy = (y0 + y1) / 2 + ny * (bend || 0) * L;
    var N = 7, left = [], right = [];
    for (var i = 0; i <= N; i++) {
      var t = i / N, u = 1 - t;
      var px = u * u * x0 + 2 * u * t * cx + t * t * x1;
      var py = u * u * y0 + 2 * u * t * cy + t * t * y1;
      var tx = 2 * u * (cx - x0) + 2 * t * (x1 - cx), ty = 2 * u * (cy - y0) + 2 * t * (y1 - cy);
      var tl = Math.sqrt(tx * tx + ty * ty) || 1;
      var qx = -ty / tl, qy = tx / tl, w = (w0 + (w1 - w0) * t) / 2;
      left.push(px + qx * w, py + qy * w);
      right.push(px - qx * w, py - qy * w);
    }
    var a = left.slice();
    for (var j = right.length - 2; j >= 0; j -= 2) a.push(right[j], right[j + 1]);
    sh.poly(a);
    if (caps !== false) {
      if (w1 > 0.0015) sh.circle(x1, y1, w1 / 2);
      if (w0 > 0.0015) sh.circle(x0, y0, w0 / 2);
    }
    return [x1, y1];
  };

  // 色ユーティリティ
  F.rgb = function (r, g, b) {
    return 'rgb(' + ((F.clamp(r, 0, 1) * 255) | 0) + ',' + ((F.clamp(g, 0, 1) * 255) | 0) + ',' + ((F.clamp(b, 0, 1) * 255) | 0) + ')';
  };
  F.rgba = function (r, g, b, a) {
    return 'rgba(' + ((F.clamp(r, 0, 1) * 255) | 0) + ',' + ((F.clamp(g, 0, 1) * 255) | 0) + ',' + ((F.clamp(b, 0, 1) * 255) | 0) + ',' + F.clamp(a, 0, 1).toFixed(3) + ')';
  };
  F.canvas = function (w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, w | 0);
    c.height = Math.max(1, h | 0);
    return c;
  };
  // iPad の Safari は古いキャンバスをすぐ解放しないので、明示的に 0 にする
  F.free = function (c) {
    if (c) { c.width = 0; c.height = 0; }
  };
})();
