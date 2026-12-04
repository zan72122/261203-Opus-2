/*
 * optics.js — 偏光の物理（ジョーンズ計算 + 分光積分）
 *
 * ライトボックス（下の偏光板つき）→ セロハン層 → 上の偏光板（検光子）→ 目
 * という光路を、波長ごとにジョーンズ行列で計算し、CIE等色関数で積分して色にする。
 *
 * 上の偏光板の角度 φ に対する透過光は、どんな重なり方の領域でも
 *   I(φ) = P·cos²φ + Q·sin²φ + R·sin2φ
 * の形になる（P,Q,R は領域ごとの定数）。これを RGB 3ch 分まとめて前計算しておけば、
 * 毎フレームの色計算は 1 領域あたり掛け算数回で済む。
 */
(function (root) {
  'use strict';

  var WL = [];
  for (var w = 380; w <= 730; w += 5) WL.push(w);
  var NW = WL.length;

  // CIE 1931 2° 等色関数（Wyman, Sloan, Shirley 2013 の区分ガウス近似）
  function g(x, mu, s1, s2) {
    var t = (x - mu) / (x < mu ? s1 : s2);
    return Math.exp(-0.5 * t * t);
  }
  function xBar(l) { return 1.056 * g(l, 599.8, 37.9, 31.0) + 0.362 * g(l, 442.0, 16.0, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2); }
  function yBar(l) { return 0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1); }
  function zBar(l) { return 1.217 * g(l, 437.0, 11.8, 36.0) + 0.681 * g(l, 459.0, 26.0, 13.8); }

  // 光源: 白色LEDのライトボックス（青色LED + 蛍光体）
  function ledSPD(l) {
    return 0.95 * Math.exp(-0.5 * Math.pow((l - 452) / 10.5, 2)) +
      0.78 * Math.exp(-0.5 * Math.pow((l - 560) / 52, 2)) +
      0.30 * Math.exp(-0.5 * Math.pow((l - 625) / 38, 2));
  }
  // 参考用: 黒体放射 (6500K)
  function planck(l, T) {
    var lm = l * 1e-9;
    return 1 / (Math.pow(lm, 5) * (Math.exp(1.4388e-2 / (lm * T)) - 1));
  }

  // 偏光板（ヨウ素系PVA）: k1 = 透過軸方向の強度透過率, k2 = 直交方向の漏れ
  // 直交ニコルで真っ黒にならず、わずかに紺〜紫が残るのが本物らしさ。
  function k1(l) { return 0.875 - 0.16 * Math.exp(-Math.pow((l - 395) / 38, 2)) - 0.03 * Math.exp(-Math.pow((l - 720) / 30, 2)); }
  function k2(l) {
    return 0.0012 + 0.030 * Math.exp(-Math.pow((l - 392) / 26, 2)) +
      0.022 * Math.exp(-Math.pow((l - 735) / 34, 2)) + 0.002 * Math.exp(-Math.pow((l - 450) / 30, 2));
  }

  // 複屈折の波長分散（短波長ほど少し大きい）
  var DISP = 0.07;

  // 波長ごとの RGB 重み（下の偏光板だけを通った光 = 白 に正規化）
  var WR = new Float64Array(NW), WG = new Float64Array(NW), WB = new Float64Array(NW);
  var K1 = new Float64Array(NW), K2 = new Float64Array(NW), DSP = new Float64Array(NW);
  var TWO_PI_OVER_L = new Float64Array(NW);

  // 光源: 0 = 白色LED / 1 = ゆうやけ色の電球 (2700K) / 2 = きいろランプ（黄色LED: ほぼ単色 579nm）
  var LIGHTS = [
    function (l) { return ledSPD(l); },
    function (l) { return planck(l, 2700); },
    function (l) { return 0.012 * ledSPD(l) + Math.exp(-0.5 * Math.pow((l - 579) / 5.0, 2)); }
  ];
  var REF = [1, 1, 1];      // 白色LEDで「白」になるホワイトバランス
  var LIGHT_RGB = [1, 1, 1]; // 偏光板なしで見たライトボックスの色（線形）
  var lightKind = 0;

  function weights(spd, out) {
    for (var i = 0; i < NW; i++) {
      var l = WL[i];
      var s = spd(l);
      var X = s * xBar(l), Y = s * yBar(l), Z = s * zBar(l);
      // XYZ -> linear sRGB
      out[0][i] = 3.2406 * X - 1.5372 * Y - 0.4986 * Z;
      out[1][i] = -0.9689 * X + 1.8758 * Y + 0.0415 * Z;
      out[2][i] = 0.0557 * X - 0.2040 * Y + 1.0570 * Z;
    }
  }
  function plainOf(w) {
    var o = [0, 0, 0];
    for (var i = 0; i < NW; i++) {
      var plain = (K1[i] + K2[i]) / 2;
      o[0] += w[0][i] * plain; o[1] += w[1][i] * plain; o[2] += w[2][i] * plain;
    }
    return o;
  }

  (function init() {
    var i;
    for (i = 0; i < NW; i++) {
      var l = WL[i];
      K1[i] = k1(l); K2[i] = k2(l);
      DSP[i] = 1 + DISP * ((550 / l) * (550 / l) - 1);
      TWO_PI_OVER_L[i] = 2 * Math.PI / l;
    }
    var w = [WR, WG, WB];
    weights(LIGHTS[0], w);
    REF = plainOf(w);
    for (i = 0; i < NW; i++) { WR[i] /= REF[0]; WG[i] /= REF[1]; WB[i] /= REF[2]; }
  })();

  // 光源を切り替える（以後の basis() はこの光で計算される）
  function setLight(k) {
    k = ((k | 0) % LIGHTS.length + LIGHTS.length) % LIGHTS.length;
    lightKind = k;
    var w = [WR, WG, WB], i;
    weights(LIGHTS[k], w);
    for (i = 0; i < NW; i++) { WR[i] /= REF[0]; WG[i] /= REF[1]; WB[i] /= REF[2]; }
    var p = plainOf(w);
    // いちばん強いチャンネルが 1 になるように（白飛びさせない）
    var m = Math.max(p[0], p[1], p[2]);
    for (i = 0; i < NW; i++) { WR[i] /= m; WG[i] /= m; WB[i] /= m; }
    LIGHT_RGB = [Math.max(0, p[0] / m), Math.max(0, p[1] / m), Math.max(0, p[2] / m)];
    return k;
  }

  /**
   * layers: [{th: 遅相軸の角度(rad, 画面座標), gam: レタデーション(nm @550nm)}, ...] 下から順
   * out: Float32Array, off から 9 個 [Pr,Pg,Pb, Qr,Qg,Qb, Rr,Rg,Rb] を書く
   */
  function basis(layers, out, off) {
    var Pr = 0, Pg = 0, Pb = 0, Qr = 0, Qg = 0, Qb = 0, Rr = 0, Rg = 0, Rb = 0;
    var nL = layers.length, j, i;
    var cs = new Float64Array(nL), c2 = new Float64Array(nL), s2 = new Float64Array(nL), gm = new Float64Array(nL);
    for (j = 0; j < nL; j++) {
      var c = Math.cos(layers[j].th), s = Math.sin(layers[j].th);
      cs[j] = c * s; c2[j] = c * c; s2[j] = s * s; gm[j] = layers[j].gam;
    }
    for (i = 0; i < NW; i++) {
      // M = 単位行列
      var a0r = 1, a0i = 0, a1r = 0, a1i = 0, b0r = 0, b0i = 0, b1r = 1, b1i = 0; // [[a0,a1],[b0,b1]]
      for (j = 0; j < nL; j++) {
        var d = gm[j] * DSP[i] * TWO_PI_OVER_L[i];
        var er = Math.cos(d), ei = -Math.sin(d);
        // J = [[c2+s2 e, cs(1-e)], [cs(1-e), s2+c2 e]]
        var j00r = c2[j] + s2[j] * er, j00i = s2[j] * ei;
        var j01r = cs[j] * (1 - er), j01i = -cs[j] * ei;
        var j11r = s2[j] + c2[j] * er, j11i = c2[j] * ei;
        // M' = J * M
        var n0r = j00r * a0r - j00i * a0i + j01r * b0r - j01i * b0i;
        var n0i = j00r * a0i + j00i * a0r + j01r * b0i + j01i * b0r;
        var n1r = j00r * a1r - j00i * a1i + j01r * b1r - j01i * b1i;
        var n1i = j00r * a1i + j00i * a1r + j01r * b1i + j01i * b1r;
        var m0r = j01r * a0r - j01i * a0i + j11r * b0r - j11i * b0i;
        var m0i = j01r * a0i + j01i * a0r + j11r * b0i + j11i * b0r;
        var m1r = j01r * a1r - j01i * a1i + j11r * b1r - j11i * b1i;
        var m1i = j01r * a1i + j01i * a1r + j11r * b1i + j11i * b1r;
        a0r = n0r; a0i = n0i; a1r = n1r; a1i = n1i; b0r = m0r; b0i = m0i; b1r = m1r; b1i = m1i;
      }
      // 入射 x 偏光 → (a0, b0)、入射 y 偏光 → (a1, b1)
      var ax = a0r * a0r + a0i * a0i, ay = b0r * b0r + b0i * b0i, cr = a0r * b0r + a0i * b0i;
      var bx = a1r * a1r + a1i * a1i, by = b1r * b1r + b1i * b1i, dr = a1r * b1r + a1i * b1i;
      var q1 = K1[i], q2 = K2[i], wx = q1 / 2, wy = q2 / 2;
      var P = wx * (q1 * ax + q2 * ay) + wy * (q1 * bx + q2 * by);
      var Q = wx * (q1 * ay + q2 * ax) + wy * (q1 * by + q2 * bx);
      var R = (q1 - q2) * (wx * cr + wy * dr);
      Pr += P * WR[i]; Pg += P * WG[i]; Pb += P * WB[i];
      Qr += Q * WR[i]; Qg += Q * WG[i]; Qb += Q * WB[i];
      Rr += R * WR[i]; Rg += R * WG[i]; Rb += R * WB[i];
    }
    out[off] = Pr; out[off + 1] = Pg; out[off + 2] = Pb;
    out[off + 3] = Qr; out[off + 4] = Qg; out[off + 5] = Qb;
    out[off + 6] = Rr; out[off + 7] = Rg; out[off + 8] = Rb;
  }

  // sRGB ガンマ LUT（線形 0..1 を 4096 段で）
  var LUT_N = 4096;
  var GAMMA_LUT = new Uint8Array(LUT_N + 1);
  (function () {
    for (var i = 0; i <= LUT_N; i++) {
      var v = i / LUT_N;
      var e = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
      GAMMA_LUT[i] = Math.max(0, Math.min(255, Math.round(e * 255)));
    }
  })();
  function enc(v) {
    if (!(v > 0)) return 0;
    if (v >= 1) return 255;
    return GAMMA_LUT[(v * LUT_N) | 0];
  }
  // 高輝度側をなだらかに丸める（白飛び防止）
  function shoulder(x) {
    if (x <= 0.78) return x;
    var t = x - 0.78;
    return 0.78 + 0.22 * (1 - Math.exp(-t / 0.22));
  }

  root.Optics = {
    WL: WL,
    basis: basis,
    enc: enc,
    shoulder: shoulder,
    ledSPD: ledSPD,
    planck: planck,
    setLight: setLight,
    lightCount: LIGHTS.length,
    light: function () { return lightKind; },
    lightRGB: function () { return LIGHT_RGB; },
    // 偏光板（透過軸どうしの角度 d）を 1 枚通るときの RGB 透過率（ほぼ偏光した光に対して）
    sheetT: function (d) {
      var c = Math.cos(d), s2 = Math.sin(d);
      c *= c; s2 *= s2;
      return [0.872 * c + 0.0035 * s2, 0.874 * c + 0.0022 * s2, 0.80 * c + 0.022 * s2];
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
