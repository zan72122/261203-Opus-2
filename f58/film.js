// f58 ビスマス結晶 — 薄膜干渉（酸化ビスマス膜）の色と、映り込む環境光
// すべて計算で作る（外部画像なし）。
'use strict';
var F58 = window.F58 || (window.F58 = {});

(function () {
  // ---- 乱数（シード付き） ----
  F58.rng = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // ---- CIE 1931 等色関数の近似 (Wyman et al. 2013) ----
  function g(x, mu, s1, s2) {
    var t = (x - mu) / (x < mu ? s1 : s2);
    return Math.exp(-0.5 * t * t);
  }
  function cmf(l) {
    var x = 1.056 * g(l, 599.8, 37.9, 31.0) + 0.362 * g(l, 442.0, 16.0, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2);
    var y = 0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1);
    var z = 1.217 * g(l, 437.0, 11.8, 36.0) + 0.681 * g(l, 459.0, 26.0, 13.8);
    return [x, y, z];
  }
  function xyz2rgb(X, Y, Z) {
    return [
      3.2406 * X - 1.5372 * Y - 0.4986 * Z,
      -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
      0.0557 * X - 0.2040 * Y + 1.0570 * Z
    ];
  }

  // ---- 膜（Bi2O3, n≈2.4）＋ 下地（ビスマス, N≈1.9+3.4i）の反射率 ----
  var N_FILM = 2.4;
  var MAX_D = 320;          // nm（実効膜厚 d·cosθt）
  var LUT_N = 640;
  var lut = new Float32Array(LUT_N * 3);

  (function buildLUT() {
    var n1 = 1.0, n2 = N_FILM, n3r = 1.9, n3i = 3.4;
    var r12 = (n1 - n2) / (n1 + n2);
    // r23 = (n2 - N3)/(n2 + N3)
    var ar = n2 - n3r, ai = -n3i, br = n2 + n3r, bi = n3i;
    var den = br * br + bi * bi;
    var r23r = (ar * br + ai * bi) / den, r23i = (ai * br - ar * bi) / den;

    var lambdas = [];
    for (var l = 380; l <= 780; l += 5) lambdas.push(l);
    var cm = lambdas.map(cmf);
    // 白（完全反射）の RGB を求めてホワイトバランス
    var W = [0, 0, 0];
    for (var i = 0; i < lambdas.length; i++) { W[0] += cm[i][0]; W[1] += cm[i][1]; W[2] += cm[i][2]; }
    var Wrgb = xyz2rgb(W[0], W[1], W[2]);

    for (var k = 0; k < LUT_N; k++) {
      var d = (k / (LUT_N - 1)) * MAX_D;
      var X = 0, Y = 0, Z = 0;
      for (var j = 0; j < lambdas.length; j++) {
        var lam = lambdas[j];
        var ph = 4 * Math.PI * n2 * d / lam;
        var c = Math.cos(ph), s = Math.sin(ph);
        // e = r23 * exp(i ph)
        var er = r23r * c - r23i * s, ei = r23r * s + r23i * c;
        var numr = r12 + er, numi = ei;
        var dr = 1 + r12 * er, di = r12 * ei;
        var R = (numr * numr + numi * numi) / (dr * dr + di * di);
        X += R * cm[j][0]; Y += R * cm[j][1]; Z += R * cm[j][2];
      }
      var rgb = xyz2rgb(X, Y, Z);
      for (var q = 0; q < 3; q++) {
        var v = rgb[q] / Wrgb[q];
        lut[k * 3 + q] = v;
      }
    }
    // 彩度を少し持ち上げる（実物の写真の鮮やかさに寄せる）＋ ビスマス特有のわずかなピンクがかった銀
    for (var k2 = 0; k2 < LUT_N; k2++) {
      var r = lut[k2 * 3], gg = lut[k2 * 3 + 1], b = lut[k2 * 3 + 2];
      var Lm = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
      var sat = 1.35;
      r = Lm + (r - Lm) * sat; gg = Lm + (gg - Lm) * sat; b = Lm + (b - Lm) * sat;
      lut[k2 * 3] = Math.max(0.012, r * 1.02);
      lut[k2 * 3 + 1] = Math.max(0.012, gg * 0.985);
      lut[k2 * 3 + 2] = Math.max(0.012, b * 0.99);
    }
  })();

  F58.FILM_MAX_D = MAX_D;
  // d: 実効膜厚 nm, out: 長さ3の配列に線形RGB反射率を書き込む
  F58.film = function (d, out) {
    var x = d / MAX_D * (LUT_N - 1);
    if (x < 0) x = 0;
    if (x > LUT_N - 1.001) x = LUT_N - 1.001;
    var i = x | 0, f = x - i, i3 = i * 3;
    out[0] = lut[i3] + (lut[i3 + 3] - lut[i3]) * f;
    out[1] = lut[i3 + 1] + (lut[i3 + 4] - lut[i3 + 1]) * f;
    out[2] = lut[i3 + 2] + (lut[i3 + 5] - lut[i3 + 2]) * f;
    return out;
  };
  // 屈折後の cosθt（色の角度変化を少し強調するため実効屈折率は低め）
  var N_ANG = 1.75;
  F58.cosT = function (cosI) {
    var s2 = (1 - cosI * cosI) / (N_ANG * N_ANG);
    return Math.sqrt(Math.max(0, 1 - s2));
  };

  // ---- 環境（鏡面に映る世界） ----
  // env パラメータは main から設定： key ライト方向・強さ、全体の明るさ
  var E = F58.env = {
    key: [-0.35, 0.55, 0.76], keyI: 5.0,
    fill: [0.8, -0.3, 0.5], fillI: 0.9,
    sky: [0.34, 0.34, 0.37], ground: [0.045, 0.04, 0.045], horizon: 0.22,
    warm: 0.0 // コンロの炎の照り返し
  };
  F58.setKey = function (x, y, z) {
    var l = Math.sqrt(x * x + y * y + z * z) || 1;
    E.key[0] = x / l; E.key[1] = y / l; E.key[2] = z / l;
  };
  // 反射方向 (rx,ry,rz) の放射輝度を out に
  F58.envAt = function (rx, ry, rz, out) {
    var t = rz * 0.5 + 0.5;
    t = t * t * (3 - 2 * t);
    var r = E.ground[0] + (E.sky[0] - E.ground[0]) * t;
    var gg = E.ground[1] + (E.sky[1] - E.ground[1]) * t;
    var b = E.ground[2] + (E.sky[2] - E.ground[2]) * t;
    var hz = (rz - 0.08) / 0.16;
    var band = E.horizon * Math.exp(-hz * hz);
    r += band; gg += band * 0.97; b += band * 0.92;
    var k = rx * E.key[0] + ry * E.key[1] + rz * E.key[2];
    if (k > 0) {
      var k2 = k * k, k4 = k2 * k2, k8 = k4 * k4, k16 = k8 * k8, k32 = k16 * k16;
      var kv = E.keyI * (k32 * k16 * 1.6 + k8 * 0.32 + k2 * 0.05);
      r += kv; gg += kv * 0.98; b += kv * 0.94;
    }
    var f = rx * E.fill[0] + ry * E.fill[1] + rz * E.fill[2];
    if (f > 0) {
      var f2 = f * f, f4 = f2 * f2, f8 = f4 * f4;
      var fv = E.fillI * (f8 * 0.9 + f2 * 0.08);
      r += fv * 0.85; gg += fv * 0.93; b += fv * 1.05;
    }
    if (E.warm > 0 && rz < 0) {
      var w = E.warm * (-rz);
      r += w * 0.25; gg += w * 0.35; b += w * 0.9; // 青い炎の照り返し
    }
    out[0] = r; out[1] = gg; out[2] = b;
    return out;
  };

  // ---- トーンマップ → CSS 色 ----
  var GAM = new Uint8Array(4097);
  for (var i = 0; i <= 4096; i++) {
    var v = i / 4096;
    var s = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    GAM[i] = Math.round(Math.max(0, Math.min(1, s)) * 255);
  }
  F58.exposure = 1.0;
  function tm(x) {
    x = 1 - Math.exp(-x * F58.exposure);
    return GAM[(x * 4096) | 0];
  }
  F58.tm8 = tm;
  F58.rgbStr = function (r, g, b, a) {
    if (a === undefined || a >= 1) return 'rgb(' + tm(r) + ',' + tm(g) + ',' + tm(b) + ')';
    return 'rgba(' + tm(r) + ',' + tm(g) + ',' + tm(b) + ',' + a.toFixed(3) + ')';
  };
  F58.lin8 = function (r, g, b) { return [tm(r), tm(g), tm(b)]; };
})();
