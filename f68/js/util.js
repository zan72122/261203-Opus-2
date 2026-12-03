/* f68 枯山水の砂紋 — 共通ユーティリティ（乱数・ノイズ・補間） */
'use strict';
(function () {
  var F = window.F68 = window.F68 || {};
  var U = F.U = {};

  U.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  U.lerp = function (a, b, t) { return a + (b - a) * t; };
  U.smooth = function (e0, e1, x) {
    var t = (x - e0) / (e1 - e0);
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return t * t * (3 - 2 * t);
  };
  U.easeInOut = function (t) {
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };
  U.easeSine = function (t) {
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return 0.5 - 0.5 * Math.cos(Math.PI * t);
  };
  U.angLerp = function (a, b, t) {
    var d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  };

  // mulberry32
  U.rng = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // 整数格子ハッシュ → [0,1)
  U.hash = function (x, y, s) {
    var h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 982451653)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = h ^ (h >>> 16);
    return (h >>> 0) / 4294967296;
  };

  // 実座標のなめらかなバリューノイズ [0,1]
  U.vnoise = function (x, y, s) {
    var xi = Math.floor(x), yi = Math.floor(y);
    var fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    var a = U.hash(xi, yi, s), b = U.hash(xi + 1, yi, s);
    var c = U.hash(xi, yi + 1, s), d = U.hash(xi + 1, yi + 1, s);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };

  U.fbm = function (x, y, s, oct) {
    var v = 0, amp = 0.5, f = 1, tot = 0;
    for (var o = 0; o < oct; o++) {
      v += amp * U.vnoise(x * f, y * f, s + o * 101);
      tot += amp; amp *= 0.5; f *= 2.03;
    }
    return v / tot;
  };

  // 格子全体のノイズ場（高速版）。値はおよそ [-1,1]、格子間隔 sc（セル）
  U.noiseField = function (w, h, sc, seed) {
    var lw = Math.ceil(w / sc) + 3, lh = Math.ceil(h / sc) + 3;
    var lat = new Float32Array(lw * lh);
    var r = U.rng(seed);
    for (var i = 0; i < lat.length; i++) lat[i] = r() * 2 - 1;
    var out = new Float32Array(w * h);
    var inv = 1 / sc;
    var xi = new Int32Array(w), xf = new Float32Array(w);
    var x, y;
    for (x = 0; x < w; x++) {
      var gx = x * inv, ix = Math.floor(gx), f = gx - ix;
      xi[x] = ix; xf[x] = f * f * (3 - 2 * f);
    }
    for (y = 0; y < h; y++) {
      var gy = y * inv, iy = Math.floor(gy), fy = gy - iy;
      fy = fy * fy * (3 - 2 * fy);
      var r0 = iy * lw, r1 = r0 + lw, o = y * w;
      for (x = 0; x < w; x++) {
        var ix2 = xi[x], fx = xf[x];
        var a = lat[r0 + ix2], b = lat[r0 + ix2 + 1], c = lat[r1 + ix2], d = lat[r1 + ix2 + 1];
        var top = a + (b - a) * fx, bot = c + (d - c) * fx;
        out[o + x] = top + (bot - top) * fy;
      }
    }
    return out;
  };

  U.makeCanvas = function (w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0);
    return c;
  };
})();
