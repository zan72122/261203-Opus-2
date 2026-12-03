'use strict';
/* =========================================================
   f63 — 絵本の絵（すべてコードで描くベクター図形）
   座標：見開き X∈[-1,1]（左右ページ）, Y∈[-0.65,0.65]（手前が -）
   しかけの絵：s=横（見る人から見て右が+）, v=上
   ========================================================= */
const PAL = {
  cloth: '#26456f', clothEdge: '#1f3a5f', clothSpine: '#213e66',
  paperBack: '#efe7d3', leafEdge: '#efe6d2', leafLine: '#b8a98c',
  gold: '#e0b95e',
};

/* ---------- 小物ヘルパ ---------- */
// 折れ線から帯（道・川）をつくる
function band(pts, w0, w1) {
  const L = [], Rr = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const w = lerp(w0, w1 === undefined ? w0 : w1, i / (n - 1)) / 2;
    L.push([pts[i][0] - dy * w, pts[i][1] + dx * w]); Rr.push([pts[i][0] + dy * w, pts[i][1] - dx * w]);
  }
  return L.concat(Rr.reverse());
}
// なめらかな曲線（Catmull-Rom）
function curve(ctrl, per) {
  per = per || 8; const out = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(j => 0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  out.push(ctrl[ctrl.length - 1].slice());
  return out;
}
function win(a, cx, y, w, h, o) {
  o = o || {};
  const f = o.frame || '#f6f0e2', g = o.glass || '#33435c', fw = w * 0.17;
  a.fill(f, o.arch ? S.arch(cx - w / 2 - fw, y - fw, w + 2 * fw, h + 2 * fw) : S.rect(cx - w / 2 - fw, y - fw, w + 2 * fw, h + 2 * fw));
  a.fill(g, o.arch ? S.arch(cx - w / 2, y, w, h) : S.rect(cx - w / 2, y, w, h), o.lit ? { em: 1 } : null);
  if (o.shine !== false && !o.lit) a.fill('#ffffff30', S.poly(cx - w / 2, y + h * 0.55, cx - w * 0.1, y + h * (o.arch ? 0.9 : 1), cx - w / 2, y + h * (o.arch ? 0.85 : 1)));
  if (o.cross) a.line(f, fw * 0.75, [[[cx, y], [cx, y + h * (o.arch ? 0.85 : 1)]], [[cx - w / 2, y + h * 0.5], [cx + w / 2, y + h * 0.5]]]);
  if (o.sill) {
    a.fill(o.sill, S.rect(cx - w / 2 - fw * 1.8, y - fw * 1.9, w + fw * 3.6, fw * 1.3));
    if (o.flowers) {
      const fl = [];
      for (let i = 0; i < 5; i++) fl.push(S.circ(cx - w / 2 - fw + i * (w + 2 * fw) / 4, y - fw * 0.4, fw * 0.75, 8));
      a.fill('#4f8a3c', S.rect(cx - w / 2 - fw * 1.4, y - fw * 1, w + fw * 2.8, fw * 0.9));
      a.fill(o.flowers, fl);
    }
  }
  if (o.shutters) {
    a.fill(o.shutters, [S.rect(cx - w / 2 - fw - w * 0.42, y - fw * 0.5, w * 0.4, h + fw), S.rect(cx + w / 2 + fw + w * 0.02, y - fw * 0.5, w * 0.4, h + fw)]);
  }
}
// 屋根（三角）と瓦の線
function gableRoof(a, x, y0, w, h, col, colD, tiles) {
  const tri = S.poly(x - w / 2, y0, x + w / 2, y0, x, y0 + h);
  a.sil(col, tri);
  a.fill(colD, S.poly(x - w / 2, y0, x + w / 2, y0, x + w / 2 - w * 0.03, y0 + h * 0.07, x - w / 2 + w * 0.03, y0 + h * 0.07));
  const lines = [];
  const n = tiles || 6;
  for (let k = 1; k < n; k++) { const v = y0 + h * k / n, half = w / 2 * (1 - k / n); lines.push([[x - half * 0.97, v], [x + half * 0.97, v]]); }
  a.line(colD, w * 0.012, lines);
  a.line(colD, w * 0.02, [[[x - w / 2, y0], [x, y0 + h], [x + w / 2, y0]]]);
}
function bricks(a, x0, y0, x1, y1, rh, bw, c, lw) {
  const L = []; let r = 0;
  for (let y = y0 + rh; y < y1 - 1e-6; y += rh) L.push([[x0, y], [x1, y]]);
  for (let y = y0; y < y1 - 1e-6; y += rh, r++) {
    const off = (r % 2) * bw / 2;
    for (let x = x0 + off + bw; x < x1 - 1e-6; x += bw) L.push([[x, y], [x, Math.min(y + rh, y1)]]);
  }
  a.line(c, lw, L);
}
function merlons(x0, x1, y, mw, mh) {
  const out = []; const n = Math.max(2, Math.round((x1 - x0) / (mw * 1.8)));
  const step = (x1 - x0 - mw) / (n - 1);
  for (let i = 0; i < n; i++) out.push(S.rect(x0 + i * step, y - 0.001, mw, mh + 0.001));
  return out;
}
function flag(a, x, y, h, col, dir) {
  dir = dir || 1;
  a.sil('#5b4a3c', S.rect(x - 0.0035, y - 0.01, 0.007, h + 0.01));
  a.sil(col, S.poly(x, y + h, x + dir * h * 0.75, y + h * 0.8, x, y + h * 0.58));
  a.fill('#00000018', S.poly(x, y + h * 0.79, x + dir * h * 0.75, y + h * 0.8, x, y + h * 0.58));
}
// 丸い木
function roundTree(a, x, w, h, seed, o) {
  o = o || {};
  const tw = w * 0.13, cy = h * 0.6, rx = w / 2, ry = h * 0.4;
  a.sil(o.trunk || '#8b5e3c', S.poly(x - tw / 2, 0, x + tw / 2, 0, x + tw * 0.35, h * 0.4, x - tw * 0.35, h * 0.4));
  const crown = S.blob(x, cy, rx, ry, seed, 0.16, 40);
  a.sil(o.leaf || '#5fa34a', crown);
  a.fill(o.leafD || '#4a8a3c', S.blob(x + rx * 0.18, cy - ry * 0.2, rx * 0.78, ry * 0.75, seed + 1, 0.14, 32));
  a.fill(o.leaf || '#5fa34a', S.blob(x - rx * 0.1, cy + ry * 0.12, rx * 0.72, ry * 0.7, seed + 2, 0.14, 32));
  a.fill(o.leafL || '#86c262', S.blob(x - rx * 0.28, cy + ry * 0.3, rx * 0.4, ry * 0.36, seed + 3, 0.14, 24));
  if (o.fruit) { const r = RNG(seed); const fr = []; for (let i = 0; i < 7; i++) { const an = r() * 6.28, rr = r() * 0.65; fr.push(S.circ(x + Math.cos(an) * rx * rr, cy + Math.sin(an) * ry * rr, w * 0.035, 8)); } a.fill(o.fruit, fr); }
}
// 針葉樹（雪つき可）
function firTree(a, x, w, h, o) {
  o = o || {};
  const tw = w * 0.12;
  a.sil(o.trunk || '#6b4a35', S.rect(x - tw / 2, 0, tw, h * 0.16));
  const tiers = o.tiers || 4;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const y0 = h * (0.1 + t * 0.66), y1 = h * (0.42 + t * 0.58);
    const hw = w / 2 * (1 - t * 0.62);
    const tri = S.poly(x - hw, y0, x + hw, y0, x, y1);
    a.sil(o.leaf || '#2f6b4f', tri);
    a.fill(o.leafD || '#25573f', S.poly(x, y0, x + hw, y0, x, y1));
    if (o.snow) {
      const sh = (y1 - y0) * 0.26;
      a.fill('#f6f9fc', S.poly(x - hw, y0, x - hw * 0.55, y0 + sh * 0.4, x - hw * 0.25, y0 + sh * 0.15, x, y0 + sh * 0.55, x + hw * 0.3, y0 + sh * 0.2, x + hw * 0.6, y0 + sh * 0.45, x + hw, y0, x + hw * 0.6, y0 + sh * 0.1, x, y0 + sh * 0.15, x - hw * 0.6, y0 + sh * 0.05));
      a.fill('#f6f9fc', S.poly(x - hw * 0.18, y1 - (y1 - y0) * 0.22, x + hw * 0.18, y1 - (y1 - y0) * 0.22, x, y1));
    }
  }
  if (o.lights) {
    const r = RNG(o.lights); const cs = ['#ffd75e', '#ff7b6b', '#8fd3ff', '#b6f08a'];
    for (let i = 0; i < 12; i++) {
      const t = r(), yy = h * (0.15 + t * 0.7), hw = w / 2 * (1 - (yy / h - 0.1) / 0.9 * 0.9) * 0.8;
      a.fill(cs[i % 4], S.circ(x + (r() * 2 - 1) * hw, yy, w * 0.028, 8), { em: 1 });
    }
  }
  if (o.star) a.sil('#ffd75e', S.star(x, h * 1.0, w * 0.1, w * 0.045, 5), { em: 1 });
}
function house(a, o) {
  const { x, w, h } = o; const wh = h * (o.wallFrac || 0.58);
  // 窓の位置を記録（あかりを灯す重ね絵に使う）
  const wn = (a, cx, y, ww, hh, op) => { if (o.wins) o.wins.push([cx, y, ww, hh, !!(op && op.arch)]); win(a, cx, y, ww, hh, op); };
  const wx = w * 0.84;
  if (o.chimney) {
    const cx = x + w * 0.22;
    a.sil(o.chim || '#a8644c', S.rect(cx - w * 0.055, wh + (h - wh) * 0.2, w * 0.11, (h - wh) * 0.72));
    a.fill('#6f3f31', S.rect(cx - w * 0.07, wh + (h - wh) * 0.86, w * 0.14, w * 0.04));
  }
  a.sil(o.wall, S.rect(x - wx / 2, 0, wx, wh));
  a.fill(o.wallD || '#00000012', S.rect(x - wx / 2, 0, wx, wh * 0.09));
  if (o.timber) {
    const tc = o.timber, lw = w * 0.022;
    a.line(tc, lw, [[[x - wx / 2, wh * 0.5], [x + wx / 2, wh * 0.5]], [[x - wx / 2 + lw / 2, 0], [x - wx / 2 + lw / 2, wh]], [[x + wx / 2 - lw / 2, 0], [x + wx / 2 - lw / 2, wh]],
    [[x - wx / 2, wh * 0.5], [x - wx * 0.22, wh]], [[x + wx / 2, wh * 0.5], [x + wx * 0.22, wh]], [[x, 0.0], [x, wh * 0.5]]]);
  }
  gableRoof(a, x, wh - 0.003, w, h - wh, o.roof, o.roofD, o.tiles);
  // 屋根の丸窓
  if (o.attic) wn(a, x, wh + (h - wh) * 0.22, w * 0.12, w * 0.12, { arch: true, glass: o.glass, frame: o.frame });
  // 窓とドア
  const ww = w * 0.15, wy = wh * 0.58;
  if (o.door !== false) {
    const dw = w * 0.17, dx = o.doorX === undefined ? x : x + o.doorX * w;
    a.fill('#5a3a28', S.arch(dx - dw / 2 - w * 0.015, 0, dw + w * 0.03, wh * 0.47 + w * 0.015));
    a.fill(o.doorC || '#8a5232', S.arch(dx - dw / 2, 0, dw, wh * 0.46));
    a.fill('#f3d27a', S.circ(dx + dw * 0.28, wh * 0.2, w * 0.012, 6));
    const wins = o.doorX === undefined ? [x - w * 0.27, x + w * 0.27] : [x - o.doorX * w * 0.9];
    for (const wx2 of wins) wn(a, wx2, wy * 0.42, ww, wh * 0.26, { cross: true, glass: o.glass, frame: o.frame, sill: o.sill || '#8d6a4a', flowers: o.flowers, shutters: o.shutters, lit: o.lit });
  }
  for (const wx2 of [x - w * 0.22, x + w * 0.22]) wn(a, wx2, wh * 0.64, ww * 0.9, wh * 0.22, { cross: true, glass: o.glass, frame: o.frame, shutters: o.shutters, lit: o.lit });
}

/* =========================================================
   表紙
   ========================================================= */
function coverArt(b) {
  const a = new Art(); const w = b.w, hy = b.h / 2;
  a.fill(PAL.cloth, S.rect(0, -hy, w, hy * 2));
  const wl = []; for (let y = -hy + 0.006; y < hy; y += 0.012) wl.push([[0, y], [w, y]]);
  a.line('#ffffff0b', 0.0025, wl);
  a.fill('#2e5180', S.rect(0, -hy, 0.056, hy * 2));
  a.fill('#18304f', S.rect(0.056, -hy, 0.013, hy * 2));
  const G = PAL.gold, g = { gold: 1 };
  const fx0 = 0.125, fx1 = w - 0.06, fy0 = -hy + 0.065, fy1 = hy - 0.065;
  a.line(G, 0.009, [S.rect(fx0, fy0, fx1 - fx0, fy1 - fy0)], { closed: true, gold: 1 });
  a.line(G, 0.0035, [S.rect(fx0 + 0.022, fy0 + 0.022, fx1 - fx0 - 0.044, fy1 - fy0 - 0.044)], { closed: true, gold: 1 });
  for (const [cx, cy] of [[fx0, fy0], [fx1, fy0], [fx0, fy1], [fx1, fy1]]) {
    a.fill(G, S.circ(cx, cy, 0.022, 14), g);
    a.fill(PAL.cloth, S.circ(cx, cy, 0.011, 10));
    a.fill(G, S.star(cx, cy, 0.007, 0.003, 4), g);
  }
  const ocx = (fx0 + fx1) / 2, ocy = 0.07, orx = 0.29, ory = 0.36;
  // 楕円の絵（貼り込み）
  a.fill(G, S.ell(ocx, ocy, orx + 0.02, ory + 0.02, 64), g);
  a.fill('#f4e8cb', S.ell(ocx, ocy, orx + 0.004, ory + 0.004, 64));
  a.fill('#b9def0', S.ell(ocx, ocy, orx - 0.012, ory - 0.012, 64));
  const irx = orx - 0.012, iry = ory - 0.012;
  const inside = (f, n) => {
    const p = []; n = n || 72;
    for (let i = 0; i < n; i++) {
      const an = i / n * Math.PI * 2; const x = ocx + Math.cos(an) * irx; let y = ocy + Math.sin(an) * iry;
      const fy = f(x); const lo = ocy - iry * Math.sqrt(Math.max(0, 1 - ((x - ocx) / irx) ** 2));
      if (y > fy) y = Math.max(fy, lo); p.push([x, y]);
    }
    return p;
  };
  a.fill('#ffd456', S.circ(ocx - 0.13, ocy + 0.19, 0.045, 20));
  a.fill('#ffffff', S.blob(ocx + 0.1, ocy + 0.22, 0.08, 0.03, 4, 0.2, 24));
  a.fill('#ffffff', S.blob(ocx - 0.05, ocy + 0.27, 0.06, 0.022, 9, 0.2, 24));
  a.fill('#9cc8a0', inside(x => ocy - 0.06 + Math.sin((x - ocx) * 14) * 0.03));
  // 小さなお城
  const cs = '#e9dcc0', cr = '#3f5f9e', cy0 = ocy - 0.09;
  a.fill(cs, [S.rect(ocx - 0.1, cy0, 0.2, 0.09), S.rect(ocx - 0.035, cy0, 0.07, 0.18), S.rect(ocx - 0.13, cy0, 0.05, 0.13), S.rect(ocx + 0.08, cy0, 0.05, 0.13)]);
  a.fill(cs, merlons(ocx - 0.1, ocx + 0.1, cy0 + 0.09, 0.016, 0.014));
  a.fill(cr, [S.poly(ocx - 0.045, cy0 + 0.18, ocx + 0.045, cy0 + 0.18, ocx, cy0 + 0.27), S.poly(ocx - 0.138, cy0 + 0.13, ocx - 0.072, cy0 + 0.13, ocx - 0.105, cy0 + 0.19), S.poly(ocx + 0.072, cy0 + 0.13, ocx + 0.138, cy0 + 0.13, ocx + 0.105, cy0 + 0.19)]);
  a.fill('#d8463b', [S.poly(ocx, cy0 + 0.27, ocx + 0.035, cy0 + 0.255, ocx, cy0 + 0.24)]);
  a.fill('#4a3c56', [S.arch(ocx - 0.018, cy0, 0.036, 0.05), S.arch(ocx - 0.008, cy0 + 0.11, 0.016, 0.03), S.arch(ocx - 0.112, cy0 + 0.07, 0.014, 0.025), S.arch(ocx + 0.098, cy0 + 0.07, 0.014, 0.025)]);
  a.fill('#7db06a', inside(x => ocy - 0.15 + Math.sin((x - ocx) * 9 + 1) * 0.025));
  a.fill('#5f9a55', inside(x => ocy - 0.23 + Math.sin((x - ocx) * 11 + 2) * 0.02));
  // 星
  for (let i = 0; i < 7; i++) {
    const an = Math.PI * (0.2 + i * 0.1);
    a.fill(G, S.star(ocx + Math.cos(an) * 0.38, ocy + Math.sin(an) * 0.46, i % 2 ? 0.014 : 0.022, i % 2 ? 0.006 : 0.009, 5), g);
  }
  // リボン（文字なし）
  const ry = ocy - ory - 0.1;
  a.fill('#b98f3e', [S.poly(ocx - 0.26, ry - 0.03, ocx - 0.2, ry - 0.03, ocx - 0.2, ry + 0.035, ocx - 0.26, ry + 0.035, ocx - 0.235, ry + 0.002), S.poly(ocx + 0.26, ry - 0.03, ocx + 0.2, ry - 0.03, ocx + 0.2, ry + 0.035, ocx + 0.26, ry + 0.035, ocx + 0.235, ry + 0.002)], g);
  a.fill(G, S.poly(ocx - 0.21, ry - 0.012, ocx, ry - 0.03, ocx + 0.21, ry - 0.012, ocx + 0.21, ry + 0.05, ocx, ry + 0.035, ocx - 0.21, ry + 0.05), g);
  a.line('#9a7430', 0.003, [[[ocx - 0.17, ry + 0.01], [ocx, ry - 0.005], [ocx + 0.17, ry + 0.01]], [[ocx - 0.17, ry + 0.025], [ocx, ry + 0.01], [ocx + 0.17, ry + 0.025]]]);
  // 下の飾り
  for (let i = -2; i <= 2; i++) a.fill(G, S.star(ocx + i * 0.07, fy0 + 0.065, 0.013, 0.005, 5), g);
  return a;
}
function backCoverArt(b) {
  const a = new Art(); const w = b.w, hy = b.h / 2;
  a.fill(PAL.cloth, S.rect(-w, -hy, w, hy * 2));
  return a;
}

/* =========================================================
   見開き1：お城と橋のある町（昼）
   ========================================================= */
function scene1() {
  const p = new Art();
  p.fill('#a8d371', S.rect(-1, -0.65, 2, 1.3));
  // 奥のパッチワークの畑
  const rnd = RNG(11);
  const cols = ['#bddc7f', '#9fce68', '#d3e293', '#acd474', '#dfdc8f', '#93c55f', '#c8de86'];
  const gx = [], gy = [0.3, 0.42, 0.54, 0.65];
  for (let i = 0; i <= 10; i++) gx.push(-1 + i * 0.2);
  const J = (i, j) => [gx[i] + (i > 0 && i < 10 ? (RNG(i * 31 + j)() - 0.5) * 0.08 : 0), gy[j] + (j > 0 && j < 3 ? (RNG(i * 7 + j * 13)() - 0.5) * 0.05 : 0)];
  const hed = [];
  for (let i = 0; i < 10; i++) for (let j = 0; j < 3; j++) {
    const q = [J(i, j), J(i + 1, j), J(i + 1, j + 1), J(i, j + 1)];
    p.fill(cols[(i * 3 + j * 5) % cols.length], q);
    if ((i + j) % 3 === 0) {
      const L = []; for (let t = 0.15; t < 0.9; t += 0.14) L.push([[lerp(q[0][0], q[3][0], t), lerp(q[0][1], q[3][1], t)], [lerp(q[1][0], q[2][0], t), lerp(q[1][1], q[2][1], t)]]);
      p.line('#00000014', 0.004, L);
    }
    hed.push(q.concat([q[0]]));
  }
  p.line('#6f9f46', 0.007, hed);
  const tr = [];
  for (let i = 0; i < 26; i++) { const x = -0.95 + rnd() * 1.9, y = 0.34 + rnd() * 0.28; tr.push(S.circ(x, y, 0.014 + rnd() * 0.01, 10)); }
  p.fill('#5e9448', tr);
  // お城の丘と中庭
  p.fill('#c3d98d', S.blob(0, 0.26, 0.64, 0.2, 5, 0.06, 44));
  p.fill('#dccfaa', S.ell(0, 0.26, 0.46, 0.13, 36));
  const cob = []; for (let i = 0; i < 60; i++) { const an = rnd() * 6.28, rr = Math.sqrt(rnd()); cob.push(S.ell(Math.cos(an) * 0.42 * rr, 0.26 + Math.sin(an) * 0.11 * rr, 0.012, 0.006, 8)); }
  p.fill('#c9b98f', cob);
  // 川とお堀
  const rc = [];
  for (let i = 0; i <= 14; i++) { const Y = 0.03 - i * 0.68 / 14; rc.push([0.05 * Math.sin((0.03 - Y) * 5), Y]); }
  rc[rc.length - 1][1] = -0.66;
  const riverBank = band(rc, 0.36, 0.46), river = band(rc, 0.3, 0.4), riverDeep = band(rc, 0.12, 0.18);
  p.fill('#dccb92', [riverBank, S.rrect(-0.56, -0.05, 1.12, 0.15, 0.07, 5)]);
  p.fill('#7fc4e2', [river, S.rrect(-0.53, -0.025, 1.06, 0.1, 0.05, 5)]);
  p.fill('#6ab4d8', riverDeep);
  const rip = [];
  for (let i = 0; i < 22; i++) { const Y = -0.08 - rnd() * 0.55, X = 0.05 * Math.sin((0.03 - Y) * 5) + (rnd() - 0.5) * 0.18; rip.push(S.arc(X, Y, 0.025, 0.008, 0.3, 2.8, 6)); }
  for (let i = 0; i < 6; i++) { const X = -0.45 + rnd() * 0.9; rip.push(S.arc(X, 0.03, 0.025, 0.007, 0.3, 2.8, 6)); }
  p.line('#ffffffb0', 0.004, rip);
  // 道
  const roadL = curve([[-0.4, -0.14], [-0.58, -0.08], [-0.76, 0.0], [-1.02, 0.06]]);
  const roadR = curve([[0.4, -0.14], [0.6, -0.08], [0.8, -0.02], [1.02, 0.04]]);
  const br = [curve([[-0.6, -0.08], [-0.6, 0.06], [-0.58, 0.19]]), curve([[-0.52, -0.1], [-0.44, -0.2], [-0.36, -0.3]]), curve([[0.6, -0.08], [0.6, 0.06], [0.58, 0.19]]), curve([[0.52, -0.1], [0.45, -0.2], [0.38, -0.3]]), curve([[0.8, -0.03], [0.8, -0.1]])];
  p.fill('#c9b07a', [band(roadL, 0.09), band(roadR, 0.09), ...br.map(b => band(b, 0.06))]);
  p.fill('#e6d3a0', [band(roadL, 0.075), band(roadR, 0.075), ...br.map(b => band(b, 0.046))]);
  const pebbles = [];
  for (const rd of [roadL, roadR]) for (let i = 0; i < 14; i++) { const q = rd[(rnd() * rd.length) | 0]; pebbles.push(S.ell(q[0] + (rnd() - 0.5) * 0.05, q[1] + (rnd() - 0.5) * 0.04, 0.008, 0.005, 7)); }
  p.fill('#cdb582', pebbles);
  // 花
  const fcols = ['#f2f0e8', '#f7d24c', '#ef7b8a', '#e85a4f', '#b88ae0'];
  const flw = fcols.map(() => []);
  const inRiver = (x, y) => y < 0.12 && Math.abs(x - 0.05 * Math.sin((0.03 - y) * 5)) < 0.26;
  for (let c = 0; c < 26; c++) {
    const cx = -0.95 + rnd() * 1.9, cy = -0.6 + rnd() * 0.85;
    if (inRiver(cx, cy)) continue;
    const k = (rnd() * fcols.length) | 0;
    for (let i = 0; i < 6; i++) { const x = cx + (rnd() - 0.5) * 0.07, y = cy + (rnd() - 0.5) * 0.04; if (!inRiver(x, y)) flw[k].push(S.circ(x, y, 0.007, 7)); }
  }
  fcols.forEach((c, i) => p.fill(c, flw[i]));
  const tufts = [];
  for (let i = 0; i < 50; i++) { const x = -0.97 + rnd() * 1.94, y = -0.62 + rnd() * 0.5; if (inRiver(x, y)) continue; tufts.push([[x - 0.012, y + 0.02], [x, y], [x + 0.003, y + 0.026]], [[x, y], [x + 0.014, y + 0.018]]); }
  p.line('#78ad4c', 0.004, tufts);
  // アヒルと小舟
  for (const [x, y, s] of [[0.02, -0.34, 1], [0.08, -0.4, 0.8], [-0.04, -0.27, 0.7]]) {
    p.fill('#fbfbf5', S.ell(x, y, 0.024 * s, 0.013 * s, 12));
    p.fill('#fbfbf5', S.circ(x - 0.02 * s, y + 0.012 * s, 0.009 * s, 10));
    p.fill('#f0a43a', S.poly(x - 0.028 * s, y + 0.012 * s, x - 0.04 * s, y + 0.009 * s, x - 0.028 * s, y + 0.006 * s));
  }
  p.fill('#9a6a44', S.poly(-0.08, -0.55, 0.03, -0.55, 0.05, -0.525, -0.1, -0.525));
  p.fill('#7a4f30', S.rect(-0.07, -0.528, 0.11, 0.008));

  const pieces = [];
  // ---- 背景の空（V字折り・ほぼ平ら）
  {
    const a = new Art();
    const top = []; let s = 0.97; const r2 = RNG(3);
    top.push([0.97, 0.34]);
    while (s > -0.97) {
      const r = 0.035 + r2() * 0.045, base = 0.35 + r2() * 0.05; const c = Math.max(-0.97 + r, s - r);
      for (let i = 0; i <= 8; i++) { const an = i / 8 * Math.PI; top.push([c + Math.cos(an) * r, base + Math.sin(an) * r * 1.05]); }
      s = c - r * 0.75; if (c <= -0.97 + r + 1e-6) break;
    }
    top.push([-0.97, 0.34]);
    const panel = [[-0.97, 0], [0.97, 0], ...top];
    a.sil('#bfe2f2', panel);
    a.fill('#d6eef6', S.rect(-0.97, 0, 1.94, 0.2));
    a.fill('#e7f5f8', S.rect(-0.97, 0, 1.94, 0.1));
    // 太陽
    const rays = [];
    for (let i = 0; i < 14; i++) { const an = i / 14 * 6.283; rays.push(S.poly(-0.62 + Math.cos(an) * 0.058, 0.25 + Math.sin(an) * 0.058, -0.62 + Math.cos(an + 0.12) * 0.085, 0.25 + Math.sin(an + 0.12) * 0.085, -0.62 + Math.cos(an + 0.24) * 0.058, 0.25 + Math.sin(an + 0.24) * 0.058)); }
    a.fill('#ffcf45', rays);
    a.fill('#ffd955', S.circ(-0.62, 0.25, 0.05, 24));
    a.fill('#fff0a0', S.circ(-0.635, 0.265, 0.025, 16));
    // 雲の帯
    a.fill('#fbfbf7', curve([[0.97, 0.3], [0.5, 0.32], [0, 0.3], [-0.5, 0.33], [-0.97, 0.31]], 10).concat(top.slice().reverse()));
    a.fill('#ffffff', [S.blob(0.35, 0.24, 0.09, 0.03, 21, 0.25, 30), S.blob(-0.25, 0.27, 0.07, 0.025, 22, 0.25, 30), S.blob(0.75, 0.2, 0.06, 0.022, 23, 0.25, 30)]);
    // 遠い山と丘
    a.fill('#a8c8dc', curve([[-0.97, 0.06], [-0.8, 0.14], [-0.62, 0.1], [-0.4, 0.19], [-0.15, 0.12], [0.1, 0.17], [0.38, 0.11], [0.62, 0.18], [0.8, 0.12], [0.97, 0.15]], 6).concat([[0.97, 0], [-0.97, 0]]));
    a.fill('#97c486', curve([[-0.97, 0.08], [-0.7, 0.11], [-0.45, 0.07], [-0.2, 0.1], [0.05, 0.07], [0.3, 0.11], [0.55, 0.07], [0.8, 0.1], [0.97, 0.08]], 6).concat([[0.97, 0], [-0.97, 0]]));
    a.fill('#7fb56c', curve([[-0.97, 0.04], [-0.6, 0.055], [-0.3, 0.035], [0, 0.05], [0.3, 0.035], [0.65, 0.055], [0.97, 0.04]], 6).concat([[0.97, 0], [-0.97, 0]]));
    const tt = []; const r3 = RNG(9);
    for (let i = 0; i < 30; i++) { const x = -0.92 + r3() * 1.84, y = 0.03 + r3() * 0.05; tt.push(S.poly(x - 0.01, y, x + 0.01, y, x, y + 0.03)); }
    a.fill('#5d9550', tt);
    const birds = [];
    for (const [x, y, s] of [[0.2, 0.3, 1], [0.27, 0.32, 0.8], [0.13, 0.33, 0.7], [-0.35, 0.22, 0.8]]) birds.push([[x - 0.02 * s, y + 0.008 * s], [x - 0.008 * s, y + 0.006 * s], [x, y], [x + 0.008 * s, y + 0.006 * s], [x + 0.02 * s, y + 0.008 * s]]);
    a.line('#4b5d72', 0.004, birds);
    pieces.push({ type: 'v', y0: 0.5, alpha: 85, art: a, kind: 'sky', glow: rainbowArt() });
  }
  // ---- 城壁と塔（V字折り）
  {
    const a = new Art();
    const st = '#e6dbc5', stD = '#cbbd9f', mo = '#b5a385';
    a.sil(st, S.rect(-0.4, 0, 0.8, 0.2));
    a.sil(st, merlons(-0.4, 0.4, 0.2, 0.032, 0.032));
    bricks(a, -0.4, 0, 0.4, 0.2, 0.025, 0.05, mo, 0.0025);
    // 旗の垂れ幕
    for (const x of [-0.3, 0.3]) {
      a.fill('#c8423a', S.poly(x - 0.03, 0.18, x + 0.03, 0.18, x + 0.03, 0.07, x, 0.05, x - 0.03, 0.07));
      a.fill('#f2c94c', S.circ(x, 0.12, 0.014, 10));
    }
    for (const x of [-0.12, 0.12]) a.fill('#3d3448', S.rect(x - 0.006, 0.08, 0.012, 0.05));
    // 内側の四角い塔
    for (const x of [-0.22, 0.22]) {
      a.sil(st, S.rect(x - 0.055, 0, 0.11, 0.3));
      a.sil(st, merlons(x - 0.062, x + 0.062, 0.3, 0.024, 0.028));
      a.fill('#00000010', S.rect(x + 0.02, 0, 0.035, 0.3));
      bricks(a, x - 0.055, 0.2, x + 0.055, 0.3, 0.025, 0.04, mo, 0.0025);
      a.fill('#d6c8ac', S.rect(x - 0.062, 0.285, 0.124, 0.015));
      win(a, x, 0.21, 0.026, 0.05, { arch: true, glass: '#3d3448', frame: '#d4c4a3' });
    }
    // 外側の丸い塔＋とんがり屋根
    for (const x of [-0.47, 0.47]) {
      a.sil(st, S.rect(x - 0.075, 0, 0.15, 0.35));
      a.fill(stD, S.rect(x + 0.03, 0, 0.045, 0.35));
      a.fill('#ffffff30', S.rect(x - 0.06, 0, 0.025, 0.35));
      bricks(a, x - 0.075, 0, x + 0.075, 0.33, 0.028, 0.05, mo, 0.0025);
      a.fill('#d4c4a3', S.rect(x - 0.085, 0.33, 0.17, 0.022));
      a.sil('#4f72b6', S.poly(x - 0.098, 0.345, x + 0.098, 0.345, x, 0.53));
      a.fill('#3e5c97', S.poly(x + 0.004, 0.53, x + 0.098, 0.345, x + 0.03, 0.345));
      a.line('#3a5590', 0.003, [[[x - 0.07, 0.395], [x + 0.07, 0.395]], [[x - 0.045, 0.44], [x + 0.045, 0.44]], [[x - 0.022, 0.485], [x + 0.022, 0.485]]]);
      flag(a, x, 0.525, 0.06, '#e2463c', x < 0 ? -1 : 1);
      win(a, x, 0.2, 0.03, 0.06, { arch: true, glass: '#3d3448', frame: '#d4c4a3' });
      win(a, x, 0.07, 0.022, 0.04, { arch: true, glass: '#3d3448', frame: '#d4c4a3' });
    }
    pieces.push({ type: 'v', y0: 0.32, alpha: 82, art: a, kind: 'walls' });
  }
  // ---- 天守（角が手前を向くV字折り）
  {
    const a = new Art();
    const st = '#efe5d0', mo = '#bba98b';
    a.sil(st, S.rect(-0.19, 0, 0.38, 0.46));
    bricks(a, -0.19, 0, 0.19, 0.46, 0.028, 0.055, mo, 0.0028);
    a.fill('#d9cbae', S.rect(-0.2, 0.44, 0.4, 0.025));
    a.sil(st, merlons(-0.2, 0.2, 0.465, 0.03, 0.03));
    // 屋根（四角すい）
    a.sil('#c9553e', S.poly(-0.215, 0.49, 0.215, 0.49, 0, 0.76));
    a.line('#a23f2d', 0.004, [[[-0.17, 0.54], [0.17, 0.54]], [[-0.13, 0.59], [0.13, 0.59]], [[-0.09, 0.64], [0.09, 0.64]], [[-0.05, 0.69], [0.05, 0.69]]]);
    a.fill('#a23f2d', S.poly(-0.215, 0.49, 0.215, 0.49, 0.2, 0.505, -0.2, 0.505));
    flag(a, 0, 0.755, 0.075, '#f2c94c', 1);
    for (const x of [-0.1, 0.1]) {
      win(a, x, 0.27, 0.05, 0.1, { arch: true, glass: '#384a6e', frame: '#d7c7a6', cross: true });
      win(a, x, 0.1, 0.03, 0.06, { arch: true, glass: '#384a6e', frame: '#d7c7a6' });
      a.fill('#d23f3a', S.poly(x - 0.035, 0.24, x + 0.035, 0.24, x + 0.035, 0.235, x - 0.035, 0.235));
    }
    pieces.push({ type: 'v', y0: 0.12, alpha: 40, art: a, kind: 'keep' });
  }
  // ---- 石の橋（V字折り）
  {
    const a = new Art();
    const W = 0.43, top = 0.2;
    const arches = [[-0.275, 0.06], [0, 0.105], [0.275, 0.06]];
    const pts = [[-W, 0]];
    for (const [c, r] of arches) {
      pts.push([c - r, 0], [c - r, 0.02]);
      for (let i = 1; i < 14; i++) { const an = Math.PI - i / 14 * Math.PI; pts.push([c + Math.cos(an) * r, 0.02 + Math.sin(an) * r]); }
      pts.push([c + r, 0.02], [c + r, 0]);
    }
    pts.push([W, 0], [W, top], [-W, top]);
    a.sil('#d8c8a5', pts);
    // 石積み
    const L = [];
    for (let y = 0.035; y < 0.15; y += 0.03) L.push([[-W, y], [W, y]]);
    a.line('#b8a47e', 0.003, L);
    const vs = [];
    for (const [c, r] of arches) for (let i = 0; i <= 8; i++) { const an = Math.PI - i / 8 * Math.PI; vs.push([[c + Math.cos(an) * r, 0.02 + Math.sin(an) * r], [c + Math.cos(an) * (r + 0.026), 0.02 + Math.sin(an) * (r + 0.026)]]); }
    a.line('#a8946e', 0.003, vs);
    // アーチの縁どり
    for (const [c, r] of arches) a.fill('#c4b18a', S.arc(c, 0.02, r + 0.026, r + 0.026, 0, Math.PI, 14).concat(S.arc(c, 0.02, r, r, Math.PI, 0, 14)));
    // 欄干
    a.fill('#c9b690', S.rect(-W, 0.15, 2 * W, 0.016));
    a.fill('#e7dabb', S.rect(-W, 0.19, 2 * W, 0.012));
    const bal = []; for (let x = -W + 0.015; x < W - 0.01; x += 0.03) bal.push(S.rect(x, 0.166, 0.012, 0.024));
    a.fill('#cdbb95', bal);
    // 街灯
    for (const x of [-0.39, 0.39]) {
      a.sil('#4b4a50', S.rect(x - 0.004, top, 0.008, 0.07));
      a.sil('#4b4a50', S.poly(x - 0.016, top + 0.068, x + 0.016, top + 0.068, x + 0.01, top + 0.1, x - 0.01, top + 0.1));
      a.fill('#ffe08a', S.rect(x - 0.009, top + 0.073, 0.018, 0.022), { em: 1 });
      a.sil('#4b4a50', S.poly(x - 0.018, top + 0.1, x + 0.018, top + 0.1, x, top + 0.115));
    }
    // こけ
    a.fill('#7fae5a', [S.blob(-0.4, 0.02, 0.03, 0.018, 4, 0.3, 16), S.blob(0.12, 0.012, 0.025, 0.012, 5, 0.3, 16), S.blob(0.4, 0.02, 0.03, 0.02, 6, 0.3, 16)]);
    pieces.push({ type: 'v', y0: -0.1, alpha: 86, art: a, kind: 'bridge' });
  }
  // ---- 家々（フラップ）
  const H = (x, y, w, h, o, t0) => {
    const a = new Art(), wins = []; house(a, Object.assign({ x: 0, w, h, wins }, o));
    pieces.push({ type: 'f', x, y, art: a, t0: t0 || 100, t1: (t0 || 100) + 66, kind: 'house', lit: litArt(wins) });
  };
  H(-0.58, 0.2, 0.25, 0.31, { wall: '#f6ead0', roof: '#cf5a43', roofD: '#a5402f', timber: '#7a4e33', chimney: 1, flowers: '#e8506a', sill: '#7a4e33', shutters: null }, 96);
  H(-0.85, 0.33, 0.18, 0.28, { wall: '#f3d98a', roof: '#4d77b8', roofD: '#3a5c93', chimney: 1, shutters: '#4d77b8', wallFrac: 0.62 }, 104);
  H(-0.36, -0.3, 0.2, 0.21, { wall: '#f5c7bd', roof: '#e08b3a', roofD: '#b96a26', flowers: '#f7d24c', doorX: 0.18 }, 112);
  H(0.58, 0.2, 0.25, 0.32, { wall: '#dbeaf0', roof: '#c64a3d', roofD: '#9c362b', chimney: 1, shutters: '#3f8a6a', flowers: '#ef7b8a', attic: 1 }, 98);
  H(0.85, 0.34, 0.17, 0.26, { wall: '#efe2c9', roof: '#7a5a46', roofD: '#5b4131', timber: '#6b4630', wallFrac: 0.6 }, 106);
  H(0.37, -0.3, 0.2, 0.2, { wall: '#fff2d6', roof: '#6c8f4e', roofD: '#527039', doorX: -0.18, flowers: '#b88ae0' }, 114);
  // 風車
  {
    const a = new Art();
    a.sil('#f2ebdb', S.poly(-0.06, 0, 0.06, 0, 0.038, 0.24, -0.038, 0.24));
    a.fill('#00000012', S.poly(0.015, 0, 0.06, 0, 0.038, 0.24, 0.01, 0.24));
    a.fill('#b9a586', S.poly(-0.06, 0, 0.06, 0, 0.057, 0.03, -0.057, 0.03));
    a.sil('#b84a3b', S.poly(-0.048, 0.235, 0.048, 0.235, 0.03, 0.27, 0, 0.285, -0.03, 0.27));
    a.fill('#6a4732', S.arch(-0.014, 0, 0.028, 0.06));
    win(a, 0, 0.13, 0.018, 0.03, { arch: true, glass: '#3a465e', frame: '#d8ccb4' });
    // 羽根は別の部品（くるくる回る・外れることがある）
    const bl = new Art();
    for (let i = 0; i < 4; i++) {
      const an = 0.35 + i * Math.PI / 2;
      const sail = S.tf(S.rect(0.012, -0.018, 0.13, 0.036), 0, 0, 1, 1, an);
      bl.sil('#efe2c2', sail);
      const lat = [];
      for (let t = 0.03; t < 0.14; t += 0.025) lat.push(S.tf([[t, -0.018], [t, 0.018]], 0, 0, 1, 1, an));
      lat.push(S.tf([[0.01, 0], [0.142, 0]], 0, 0, 1, 1, an));
      bl.line('#8a6040', 0.0035, lat);
      bl.line('#8a6040', 0.003, [S.tf(S.rect(0.012, -0.018, 0.13, 0.036), 0, 0, 1, 1, an)], { closed: true });
    }
    bl.sil('#6a4732', S.circ(0, 0, 0.013, 12));
    a.fill('#6a4732', S.circ(0, 0.245, 0.01, 10));
    pieces.push({ type: 'f', x: 0.8, y: -0.1, art: a, t0: 108, t1: 172, kind: 'windmill', parts: { blades: { art: bl, pivot: [0, 0.245] } } });
  }
  // 木
  const T = (x, y, w, h, seed, o, t0) => { const a = new Art(); roundTree(a, 0, w, h, seed, o); pieces.push({ type: 'f', x, y, art: a, t0: t0 || 110, t1: (t0 || 110) + 62, kind: 'tree', fruit: !!o.fruit }); };
  T(-0.82, -0.1, 0.17, 0.26, 31, {}, 106);
  T(-0.62, -0.42, 0.13, 0.16, 32, { leaf: '#6cae4f', fruit: '#e8534a' }, 118);
  T(0.62, -0.43, 0.14, 0.19, 33, { leaf: '#5aa04a' }, 118);
  T(-0.97 + 0.07, 0.5, 0.12, 0.18, 34, {}, 102);
  T(0.93, 0.52, 0.11, 0.17, 35, { leaf: '#6aac52' }, 102);
  // 手前の花の茂み
  {
    for (const [x, y, sd, fc] of [[-0.3, -0.52, 41, '#ef6a7a'], [0.3, -0.53, 42, '#f7d24c']]) {
      const a = new Art();
      a.sil('#5c9e46', S.blob(0, 0.035, 0.1, 0.045, sd, 0.2, 36, 0.75));
      a.fill('#4c8a3a', S.blob(0.02, 0.025, 0.08, 0.03, sd + 1, 0.2, 30, 0.7));
      const r = RNG(sd); const fl = [];
      for (let i = 0; i < 12; i++) fl.push(S.circ((r() - 0.5) * 0.16, 0.02 + r() * 0.05, 0.008, 8));
      a.fill(fc, fl);
      pieces.push({ type: 'f', x, y, art: a, t0: 122, t1: 176, kind: 'bush' });
    }
  }
  // ひつじ
  for (const [x, y, sd] of [[0.18, -0.47, 51], [0.5, -0.56, 52]]) {
    const a = new Art();
    a.sil('#2f2a28', [S.rect(-0.022, 0, 0.007, 0.025), S.rect(0.015, 0, 0.007, 0.025)]);
    a.sil('#f7f3ea', S.blob(0, 0.04, 0.042, 0.025, sd, 0.25, 30));
    a.sil('#2f2a28', S.ell(-0.045, 0.05, 0.014, 0.012, 12));
    a.fill('#ffffff', S.circ(-0.049, 0.053, 0.0035, 6));
    pieces.push({ type: 'f', x, y, art: a, t0: 126, t1: 176, kind: 'sheep' });
  }
  return { print: p, pieces };
}

/* =========================================================
   見開き2：灯台のある夕暮れの海
   ========================================================= */
function scene2() {
  const p = new Art();
  const rnd = RNG(201);
  p.fill('#3f78b0', S.rect(-1, -0.65, 2, 1.3));
  p.fill('#4f8cc2', S.rect(-1, -0.65, 2, 0.95));
  p.fill('#62a2d2', S.rect(-1, -0.65, 2, 0.62));
  p.fill('#7bb8de', S.rect(-1, -0.65, 2, 0.44));
  // 砂浜
  const shore = curve([[-1, -0.3], [-0.6, -0.26], [-0.2, -0.33], [0.2, -0.27], [0.6, -0.32], [1, -0.27]], 8);
  p.fill('#d9c08a', shore.concat([[1, -0.65], [-1, -0.65]]));
  p.fill('#f1dcaa', shore.map(([x, y]) => [x, y - 0.035]).concat([[1, -0.65], [-1, -0.65]]));
  p.line('#ffffffd0', 0.006, [shore.map(([x, y]) => [x, y + 0.004])]);
  // 波線
  const wl = [];
  for (let i = 0; i < 46; i++) { const x = -0.95 + rnd() * 1.9, y = -0.22 + rnd() * 0.85; wl.push(S.arc(x, y, 0.03, 0.01, 0.4, 2.7, 6)); }
  p.line('#ffffff70', 0.004, wl);
  // 夕日の光の道
  const gl = []; for (let i = 0; i < 16; i++) { const y = 0.6 - i * 0.05; gl.push(S.rect(0.33 - 0.04 + rnd() * 0.08 - (0.6 - y) * 0.15, y, 0.05 + rnd() * 0.08, 0.008)); }
  p.fill('#ffcf8a', gl);
  // 貝・ヒトデ・足あと
  p.fill('#f08a5c', [S.star(-0.7, -0.5, 0.03, 0.012, 5, 0.3), S.star(0.75, -0.56, 0.024, 0.01, 5, 1.1)]);
  p.fill('#f6d6dc', [S.ell(-0.2, -0.58, 0.018, 0.012, 10), S.ell(0.15, -0.48, 0.014, 0.01, 10), S.ell(0.6, -0.45, 0.016, 0.011, 10)]);
  const fp = []; for (let i = 0; i < 7; i++) fp.push(S.ell(-0.1 + i * 0.045, -0.6 + (i % 2) * 0.025 + i * 0.012, 0.009, 0.013, 8));
  p.fill('#cdb07a', fp);
  p.fill('#e9584e', S.rect(-0.95, -0.62, 0.22, 0.12));
  p.fill('#ffffff', [S.rect(-0.95, -0.6, 0.22, 0.02), S.rect(-0.95, -0.56, 0.22, 0.02), S.rect(-0.95, -0.52, 0.22, 0.02)]);

  const pieces = [];
  // ---- 夕焼けの空（背景）
  {
    const a = new Art();
    const top = []; let s = 0.97; const r2 = RNG(5);
    top.push([0.97, 0.36]);
    while (s > -0.97) { const r = 0.04 + r2() * 0.05, base = 0.37 + r2() * 0.05; const c = Math.max(-0.97 + r, s - r); for (let i = 0; i <= 8; i++) { const an = i / 8 * Math.PI; top.push([c + Math.cos(an) * r, base + Math.sin(an) * r]); } s = c - r * 0.75; if (c <= -0.97 + r + 1e-6) break; }
    top.push([-0.97, 0.36]);
    a.sil('#8e78b6', [[-0.97, 0], [0.97, 0], ...top]);
    a.fill('#c58bb5', S.rect(-0.97, 0, 1.94, 0.33));
    a.fill('#f0a0a0', S.rect(-0.97, 0, 1.94, 0.25));
    a.fill('#f8b77a', S.rect(-0.97, 0, 1.94, 0.17));
    a.fill('#fcd795', S.rect(-0.97, 0, 1.94, 0.1));
    // 夕日
    a.fill('#ffb05a', S.circ(0.33, 0.08, 0.12, 36));
    a.fill('#ff8f4a', S.circ(0.33, 0.08, 0.095, 32));
    a.fill('#ff7a45', S.circ(0.33, 0.08, 0.075, 28));
    // 雲
    a.fill('#f6c2c8', [S.blob(-0.5, 0.26, 0.16, 0.035, 61, 0.3, 36), S.blob(0.62, 0.3, 0.13, 0.03, 62, 0.3, 36), S.blob(0.05, 0.22, 0.1, 0.025, 63, 0.3, 30)]);
    a.fill('#fde0d8', [S.blob(-0.52, 0.27, 0.1, 0.02, 64, 0.3, 30), S.blob(0.6, 0.31, 0.08, 0.018, 65, 0.3, 30)]);
    a.fill('#b9a1d6', curve([[0.97, 0.33], [0.4, 0.35], [-0.2, 0.34], [-0.97, 0.35]], 6).concat(top.slice().reverse()));
    // 水平線の海と遠くの島
    a.fill('#7b6fa6', curve([[-0.97, 0.05], [-0.85, 0.09], [-0.72, 0.1], [-0.6, 0.07], [-0.5, 0.05]], 5).concat([[-0.5, 0.04], [-0.97, 0.04]]));
    a.fill('#4b6aa3', S.rect(-0.97, 0, 1.94, 0.05));
    const gls = []; for (let i = 0; i < 9; i++) gls.push(S.rect(0.25 + r2() * 0.16, 0.006 + i * 0.005, 0.03 + r2() * 0.04, 0.0025));
    a.fill('#ffd08a', gls);
    // 遠くの帆船
    a.fill('#5d4f7d', [S.poly(-0.25, 0.05, -0.17, 0.05, -0.18, 0.04, -0.24, 0.04), S.poly(-0.215, 0.052, -0.215, 0.1, -0.19, 0.055)]);
    // かもめ
    const birds = [];
    for (const [x, y, s] of [[-0.2, 0.28, 1], [-0.1, 0.31, 0.8], [0.1, 0.3, 0.9], [0.75, 0.22, 0.7]]) birds.push([[x - 0.022 * s, y + 0.01 * s], [x - 0.009 * s, y + 0.006 * s], [x, y], [x + 0.009 * s, y + 0.006 * s], [x + 0.022 * s, y + 0.01 * s]]);
    a.line('#5a4a6a', 0.004, birds);
    pieces.push({ type: 'v', y0: 0.52, alpha: 85, art: a, kind: 'sky' });
  }
  // ---- 奥の波
  const waves = (y0, alpha, W, h, c, cD, foam, seed, n) => {
    const a = new Art(); const pts = [[-W, 0], [W, 0]];
    const k = n || 14;
    for (let i = 0; i <= k * 6; i++) {
      const t = i / (k * 6), x = W - t * 2 * W, ph = (t * k) % 1;
      const y = h * (0.62 + 0.38 * Math.pow(Math.sin(ph * Math.PI), 0.7)) + (ph > 0.75 ? h * 0.18 * (ph - 0.75) * 4 : 0);
      pts.push([x, y]);
    }
    a.sil(c, pts);
    a.fill(cD, S.rect(-W, 0, 2 * W, h * 0.35));
    const cr = [];
    for (let i = 0; i < k; i++) { const x = W - (i + 0.5) / k * 2 * W; cr.push(S.arc(x, h * 0.62, W / k * 0.8, h * 0.3, 0.2, 2.9, 8)); }
    a.line(foam, h * 0.08, cr);
    const sp = []; const r = RNG(seed);
    for (let i = 0; i < k * 2; i++) sp.push(S.circ(-W + r() * 2 * W, h * (0.2 + r() * 0.3), h * 0.04, 6));
    a.fill('#ffffff90', sp);
    pieces.push({ type: 'v', y0, alpha, art: a, kind: 'wave' });
  };
  waves(0.38, 84, 0.93, 0.11, '#2f6aa6', '#2a5d92', '#bfe0f2', 71, 13);
  // ---- 岩の島
  {
    const a = new Art();
    const rock = curve([[-0.32, 0], [-0.3, 0.06], [-0.22, 0.1], [-0.12, 0.13], [0, 0.15], [0.12, 0.13], [0.2, 0.11], [0.29, 0.06], [0.32, 0]], 5);
    a.sil('#7d7f86', rock);
    a.fill('#6a6c74', curve([[0.02, 0.0], [0.08, 0.08], [0.18, 0.1], [0.29, 0.05], [0.32, 0]], 5));
    a.fill('#94969c', [S.poly(-0.25, 0.05, -0.15, 0.1, -0.08, 0.08, -0.18, 0.04), S.poly(0.05, 0.12, 0.12, 0.11, 0.08, 0.07)]);
    a.fill('#7aa35a', [S.blob(-0.18, 0.1, 0.05, 0.015, 7, 0.3, 18), S.blob(0.16, 0.11, 0.04, 0.012, 8, 0.3, 18)]);
    a.fill('#ffffff', [S.blob(-0.28, 0.01, 0.05, 0.015, 9, 0.4, 20), S.blob(0.27, 0.012, 0.06, 0.016, 10, 0.4, 20), S.blob(0.05, 0.005, 0.05, 0.01, 11, 0.4, 20)]);
    // 小屋
    a.sil('#f4efe6', S.rect(0.14, 0.1, 0.07, 0.05));
    a.sil('#c44d3e', S.poly(0.13, 0.148, 0.22, 0.148, 0.175, 0.185));
    a.fill('#3c4a66', S.rect(0.16, 0.115, 0.014, 0.018));
    pieces.push({ type: 'v', y0: 0.07, alpha: 80, art: a, kind: 'rock' });
  }
  // ---- 灯台（角が手前のV字折り）
  {
    const a = new Art();
    const W0 = 0.085, W1 = 0.06, Ht = 0.46;
    const body = S.poly(-W0, 0, W0, 0, W1, Ht, -W1, Ht);
    a.sil('#f7f3ea', body);
    for (let i = 0; i < 4; i++) {
      const y0 = Ht * (0.12 + i * 0.24), y1 = y0 + Ht * 0.12;
      const w0 = lerp(W0, W1, y0 / Ht), w1 = lerp(W0, W1, y1 / Ht);
      a.fill('#d6443a', S.poly(-w0, y0, w0, y0, w1, y1, -w1, y1));
    }
    a.fill('#ffffff40', S.poly(-W0 * 0.8, 0, -W0 * 0.45, 0, -W1 * 0.45, Ht, -W1 * 0.8, Ht));
    for (const y of [0.15, 0.3]) win(a, 0.03, y, 0.016, 0.026, { arch: true, glass: '#2f3b55', frame: '#e8e2d4' });
    a.fill('#6a4a3a', S.arch(-0.035, 0, 0.03, 0.05));
    // 回廊・灯室・屋根
    a.sil('#3b3f4a', S.rect(-0.085, Ht, 0.17, 0.018));
    a.line('#3b3f4a', 0.004, [[[-0.085, Ht + 0.045], [0.085, Ht + 0.045]], [[-0.08, Ht + 0.018], [-0.08, Ht + 0.045]], [[-0.04, Ht + 0.018], [-0.04, Ht + 0.045]], [[0.04, Ht + 0.018], [0.04, Ht + 0.045]], [[0.08, Ht + 0.018], [0.08, Ht + 0.045]]]);
    a.out(S.rect(-0.085, Ht + 0.015, 0.17, 0.035));
    a.sil('#2f333d', S.rect(-0.05, Ht + 0.018, 0.1, 0.08));
    a.fill('#ffe27a', S.rect(-0.04, Ht + 0.024, 0.08, 0.066), { em: 1 });
    a.fill('#fff6c8', S.rect(-0.018, Ht + 0.03, 0.036, 0.05), { em: 1 });
    a.line('#2f333d', 0.004, [[[0, Ht + 0.024], [0, Ht + 0.09]]]);
    a.sil('#c8463b', S.arc(0, Ht + 0.098, 0.06, 0.055, 0, Math.PI, 12));
    a.sil('#3b3f4a', S.rect(-0.004, Ht + 0.15, 0.008, 0.03));
    a.sil('#3b3f4a', S.circ(0, Ht + 0.185, 0.008, 8));
    // 灯りのにじみ（半透明のトレーシングペーパー）
    a.fill('#fff1a855', S.circ(0, Ht + 0.057, 0.085, 28), { em: 1 });
    a.fill('#fff4c066', S.circ(0, Ht + 0.057, 0.055, 24), { em: 1 });
    a.out(S.circ(0, Ht + 0.057, 0.085, 28));
    pieces.push({ type: 'v', y0: 0.18, alpha: 45, art: a, kind: 'lighthouse' });
  }
  waves(-0.07, 86, 0.9, 0.09, '#3d82be', '#356fa6', '#e8f6ff', 72, 12);
  waves(-0.24, 87, 0.78, 0.065, '#6bb2dd', '#5aa0cd', '#ffffff', 73, 11);
  // ---- 帆船
  {
    const a = new Art();
    a.sil('#7a4a32', S.poly(-0.12, 0.045, 0.13, 0.045, 0.1, 0, -0.09, 0));
    a.fill('#5d3624', S.rect(-0.12, 0.035, 0.25, 0.012));
    a.fill('#f2d36b', [S.circ(-0.05, 0.022, 0.008, 8), S.circ(0, 0.022, 0.008, 8), S.circ(0.05, 0.022, 0.008, 8)]);
    a.sil('#5d3c2a', [S.rect(-0.004, 0.04, 0.008, 0.3), S.rect(-0.07, 0.04, 0.006, 0.2)]);
    a.sil('#fbf6e9', S.poly(0.008, 0.08, 0.11, 0.08, 0.008, 0.31));
    a.sil('#f4ecd8', S.poly(-0.008, 0.09, -0.008, 0.29, -0.06, 0.1));
    a.sil('#f4ecd8', S.poly(-0.074, 0.07, -0.074, 0.22, -0.11, 0.075));
    a.fill('#e5d9bf', S.poly(0.008, 0.08, 0.05, 0.08, 0.008, 0.18));
    flag(a, 0, 0.34, 0.035, '#e2463c', 1);
    pieces.push({ type: 'f', x: -0.6, y: 0.18, art: a, t0: 100, t1: 166, kind: 'ship' });
  }
  // ---- くじら
  {
    const a = new Art();
    const body = curve([[-0.15, 0.0], [-0.16, 0.05], [-0.1, 0.11], [0.0, 0.13], [0.09, 0.1], [0.14, 0.04], [0.15, 0.0]], 6);
    a.sil('#3f6f9f', body);
    a.fill('#cfe3ee', curve([[-0.14, 0.0], [-0.12, 0.03], [-0.04, 0.045], [0.06, 0.035], [0.13, 0.0]], 5));
    a.sil('#3f6f9f', S.poly(0.14, 0.03, 0.2, 0.09, 0.22, 0.06, 0.19, 0.04, 0.22, 0.015));
    a.fill('#ffffff', S.circ(-0.08, 0.07, 0.011, 10)); a.fill('#1f2a38', S.circ(-0.08, 0.068, 0.006, 8));
    a.line('#2a4f75', 0.004, [S.arc(-0.1, 0.045, 0.03, 0.015, Math.PI * 1.1, Math.PI * 1.9, 6)]);
    a.fill('#f39aa5', S.ell(-0.055, 0.045, 0.012, 0.007, 8));
    // 潮ふき
    const sp = curve([[-0.02, 0.12], [-0.03, 0.18], [-0.07, 0.22], [-0.09, 0.25], [-0.05, 0.27], [-0.01, 0.24], [0.0, 0.29], [0.02, 0.24], [0.06, 0.27], [0.09, 0.25], [0.07, 0.22], [0.03, 0.18], [0.02, 0.12]], 4);
    a.sil('#cde9f7', sp);
    a.fill('#ffffff', [S.circ(-0.06, 0.245, 0.012, 8), S.circ(0.0, 0.26, 0.012, 8), S.circ(0.06, 0.245, 0.012, 8)]);
    a.sil('#5fa5d6', S.blob(0, 0.012, 0.19, 0.02, 81, 0.3, 30, 0.5));
    pieces.push({ type: 'f', x: 0.58, y: 0.14, art: a, t0: 104, t1: 168, kind: 'whale' });
  }
  // ---- 小さな漁船
  {
    const a = new Art();
    a.sil('#e8b23c', S.poly(-0.07, 0.04, 0.08, 0.04, 0.06, 0, -0.05, 0));
    a.sil('#f6f1e6', S.rect(-0.03, 0.04, 0.05, 0.04));
    a.sil('#c8463b', S.poly(-0.035, 0.08, 0.025, 0.08, -0.005, 0.1));
    a.fill('#3b4a66', S.rect(-0.02, 0.05, 0.015, 0.015));
    a.sil('#5d3c2a', S.rect(0.045, 0.04, 0.005, 0.1));
    flag(a, 0.0475, 0.13, 0.025, '#4aa0d8', 1);
    pieces.push({ type: 'f', x: 0.87, y: 0.3, art: a, t0: 106, t1: 168, kind: 'boat' });
  }
  // ---- 砂の城・パラソル・カニ・ヤシ
  {
    const a = new Art();
    const sd = '#e8cf98', sdD = '#d2b67c';
    a.sil(sd, S.poly(-0.1, 0, 0.1, 0, 0.09, 0.05, -0.09, 0.05));
    a.sil(sd, [S.rect(-0.085, 0.05, 0.05, 0.06), S.rect(0.035, 0.05, 0.05, 0.06), S.rect(-0.03, 0.05, 0.06, 0.09)]);
    a.sil(sd, [...merlons(-0.088, -0.032, 0.11, 0.012, 0.015), ...merlons(0.032, 0.088, 0.11, 0.012, 0.015), ...merlons(-0.033, 0.033, 0.14, 0.012, 0.015)]);
    a.fill(sdD, [S.rect(0.06, 0.05, 0.025, 0.06), S.rect(0.01, 0.05, 0.02, 0.09), S.poly(0.04, 0, 0.1, 0, 0.09, 0.05, 0.035, 0.05)]);
    a.fill('#8f7448', [S.arch(-0.012, 0.05, 0.024, 0.04), S.arch(-0.065, 0.07, 0.012, 0.02), S.arch(0.055, 0.07, 0.012, 0.02)]);
    flag(a, 0, 0.155, 0.04, '#3da5d9', 1);
    a.fill('#f6d6dc', [S.ell(-0.05, 0.025, 0.01, 0.007, 8), S.ell(0.03, 0.02, 0.009, 0.006, 8)]);
    pieces.push({ type: 'f', x: -0.42, y: -0.42, art: a, t0: 118, t1: 174, kind: 'sandcastle' });
  }
  {
    const a = new Art();
    a.sil('#f4efe6', S.rect(-0.004, 0, 0.008, 0.2));
    const top = S.arc(0, 0.19, 0.12, 0.07, 0, Math.PI, 18);
    const und = []; for (let i = 0; i <= 6; i++) { const x = 0.12 - i * 0.04; und.push([x, 0.19 - 0.012 * Math.sin(i * Math.PI)]); }
    a.sil('#e64f45', top.concat(und.slice(1, -1)));
    for (let i = 0; i < 3; i++) { const a0 = Math.PI * (i * 2 + 1) / 6, a1 = Math.PI * (i * 2 + 2) / 6; a.fill('#ffffff', [[0, 0.19], [Math.cos(a0) * 0.12, 0.19 + Math.sin(a0) * 0.07], ...S.arc(0, 0.19, 0.12, 0.07, a0, a1, 4).slice(1), [Math.cos(a1) * 0.12, 0.19]]); }
    a.sil('#f4efe6', S.circ(0, 0.262, 0.008, 8));
    pieces.push({ type: 'f', x: 0.52, y: -0.4, art: a, t0: 120, t1: 174, kind: 'parasol' });
  }
  {
    const a = new Art();
    a.sil('#e0503f', S.ell(0, 0.028, 0.035, 0.022, 16));
    a.sil('#e0503f', [S.circ(-0.048, 0.05, 0.012, 8), S.circ(0.048, 0.05, 0.012, 8), S.rect(-0.046, 0.025, 0.008, 0.02), S.rect(0.038, 0.025, 0.008, 0.02)]);
    a.sil('#e0503f', [S.rect(-0.04, 0, 0.006, 0.02), S.rect(0.034, 0, 0.006, 0.02), S.rect(-0.025, 0, 0.006, 0.015), S.rect(0.019, 0, 0.006, 0.015)]);
    a.sil('#ffffff', [S.circ(-0.012, 0.055, 0.008, 8), S.circ(0.012, 0.055, 0.008, 8)]);
    a.fill('#222', [S.circ(-0.012, 0.055, 0.004, 6), S.circ(0.012, 0.055, 0.004, 6)]);
    a.line('#8a2a22', 0.003, [S.arc(0, 0.03, 0.012, 0.008, Math.PI * 1.15, Math.PI * 1.85, 6)]);
    pieces.push({ type: 'f', x: 0.22, y: -0.54, art: a, t0: 128, t1: 176, kind: 'crab' });
  }
  {
    const a = new Art();
    const trunk = curve([[0.0, 0], [0.02, 0.12], [0.05, 0.24], [0.06, 0.3]], 6);
    a.sil('#9a7048', band(trunk, 0.03, 0.02));
    const rr = [];
    for (let i = 0; i < 6; i++) rr.push([[trunk[i * 3][0] - 0.013, trunk[i * 3][1]], [trunk[i * 3][0] + 0.013, trunk[i * 3][1] + 0.006]]);
    a.line('#7a5434', 0.004, rr);
    const top = [0.06, 0.3];
    for (const [an, l] of [[0.3, 0.14], [0.9, 0.12], [1.6, 0.1], [2.3, 0.13], [2.85, 0.14], [-0.3, 0.1]]) {
      const lf = [];
      for (let i = 0; i <= 8; i++) { const t = i / 8; lf.push([top[0] + Math.cos(an) * l * t, top[1] + Math.sin(an) * l * t - 0.08 * l * t * t * 3]); }
      a.sil('#3f9a55', band(lf, 0.04, 0.004));
      a.line('#2f7a43', 0.003, [lf]);
    }
    a.sil('#6b4a30', [S.circ(0.05, 0.29, 0.012, 8), S.circ(0.07, 0.288, 0.011, 8)]);
    pieces.push({ type: 'f', x: -0.84, y: -0.36, art: a, t0: 110, t1: 170, kind: 'palm' });
  }
  // ---- イルカ（ていねいに開いたときだけ海から跳び出すごほうび）
  for (const [x, y, dir] of [[-0.3, -0.13, 1], [0.3, -0.17, -1]]) {
    const a = new Art();
    const body = curve([[-0.1, 0.02], [-0.06, 0.07], [0.02, 0.1], [0.09, 0.085], [0.12, 0.07], [0.09, 0.06], [0.03, 0.05], [-0.04, 0.03], [-0.09, 0.0]], 5).map(([px, py]) => [px * dir, py]);
    a.sil('#7d9fc4', body);
    a.fill('#c9dbee', curve([[-0.07, 0.03], [0.0, 0.055], [0.08, 0.065], [0.03, 0.05], [-0.04, 0.03]], 4).map(([px, py]) => [px * dir, py]));
    a.sil('#7d9fc4', S.poly(-0.1 * dir, 0.02, -0.14 * dir, 0.05, -0.135 * dir, 0.0));
    a.sil('#6a8cb3', S.poly(0.0, 0.095, 0.03 * dir, 0.13, 0.035 * dir, 0.09));
    a.fill('#1f2a38', S.circ(0.075 * dir, 0.078, 0.006, 8));
    a.sil('#a9d4f0', S.blob(0, 0.008, 0.13, 0.016, 90 + x * 10, 0.4, 26, 0.5));
    pieces.push({ type: 'f', x, y, art: a, t0: 120, t1: 170, kind: 'dolphin', bonus: true, lean: 80 });
  }
  return { print: p, pieces };
}

/* =========================================================
   見開き3：雪の夜の山小屋
   ========================================================= */
function scene3() {
  const p = new Art();
  const rnd = RNG(301);
  p.fill('#dfe7f3', S.rect(-1, -0.65, 2, 1.3));
  p.fill('#cdd8ea', S.rect(-1, 0.3, 2, 0.35));
  const sh = [];
  for (let i = 0; i < 18; i++) sh.push(S.blob(-0.95 + rnd() * 1.9, -0.6 + rnd() * 1.1, 0.08 + rnd() * 0.08, 0.025 + rnd() * 0.02, 400 + i, 0.2, 24));
  p.fill('#d0dbec', sh);
  // 凍った池
  p.fill('#9fbfe0', S.blob(0.42, -0.28, 0.2, 0.09, 31, 0.08, 40));
  p.fill('#b8d3ec', S.blob(0.4, -0.27, 0.16, 0.065, 32, 0.08, 36));
  p.line('#ffffffc0', 0.004, [[[0.3, -0.25], [0.4, -0.3]], [[0.45, -0.24], [0.52, -0.28]], [[0.35, -0.3], [0.38, -0.32]]]);
  // 小道と足あと
  const path = curve([[0, -0.66], [-0.05, -0.45], [0.02, -0.25], [0, -0.05]], 8);
  p.fill('#cbd5e6', band(path, 0.1, 0.07));
  const fp = []; for (let i = 0; i < 10; i++) { const q = path[Math.min(path.length - 1, i * 2 + 1)]; fp.push(S.ell(q[0] + (i % 2 ? 0.015 : -0.015), q[1], 0.008, 0.012, 8)); }
  p.fill('#b4c0d6', fp);
  // 雪の上の星のきらめき
  const tw = []; for (let i = 0; i < 40; i++) tw.push(S.star(-0.97 + rnd() * 1.94, -0.62 + rnd() * 1.2, 0.008, 0.002, 4));
  p.fill('#ffffff', tw);
  // そり
  p.fill('#b5473c', S.rect(-0.24, -0.56, 0.12, 0.035));
  p.line('#6b4a35', 0.005, [[[-0.26, -0.565], [-0.1, -0.565], [-0.08, -0.55]]]);

  const pieces = [];
  // ---- 夜空（背景）
  {
    const a = new Art();
    const W = 0.97, Ht = 0.5;
    const top = curve([[W, Ht - 0.02], [0.5, Ht + 0.01], [0, Ht - 0.02], [-0.5, Ht + 0.01], [-W, Ht - 0.02]], 8);
    a.sil('#1c2752', [[-W, 0], [W, 0], ...top]);
    a.fill('#24336a', S.rect(-W, 0, 2 * W, 0.4));
    a.fill('#2e4280', S.rect(-W, 0, 2 * W, 0.24));
    // オーロラ
    const au = curve([[-W, 0.3], [-0.5, 0.36], [-0.1, 0.31], [0.3, 0.38], [W, 0.33]], 8);
    a.fill('#5fd3a844', band(au, 0.07, 0.05));
    a.fill('#8fe6c033', band(au.map(([x, y]) => [x, y + 0.03]), 0.04, 0.03));
    // 月
    const moon = S.circ(-0.55, 0.37, 0.08, 36);
    a.fill('#fbe9a8', moon, { em: 1 });
    a.fill('#24336a', S.circ(-0.517, 0.394, 0.07, 32));
    // 星
    const st = []; const r2 = RNG(17);
    for (let i = 0; i < 46; i++) { const x = -0.93 + r2() * 1.86, y = 0.18 + r2() * 0.29; if (Math.hypot(x + 0.55, y - 0.37) < 0.12) continue; const r = 0.006 + r2() * 0.012; st.push(S.star(x, y, r, r * 0.42, 5, r2())); }
    a.fill('#ffe58a', st, { em: 1 });
    // 雪山
    const mt = curve([[-W, 0.12], [-0.75, 0.22], [-0.6, 0.15], [-0.42, 0.26], [-0.22, 0.16], [0, 0.24], [0.2, 0.14], [0.42, 0.27], [0.62, 0.16], [0.8, 0.21], [W, 0.13]], 5);
    a.fill('#56699a', mt.concat([[W, 0], [-W, 0]]));
    const caps = [];
    for (const [x, y] of [[-0.42, 0.26], [0, 0.24], [0.42, 0.27], [-0.75, 0.22], [0.8, 0.21]]) caps.push(S.poly(x - 0.06, y - 0.05, x - 0.03, y - 0.035, x, y - 0.05, x + 0.03, y - 0.03, x + 0.065, y - 0.05, x, y + 0.002));
    a.fill('#e9eef8', caps);
    a.fill('#7d91bd', curve([[-W, 0.06], [-0.5, 0.09], [0, 0.06], [0.5, 0.09], [W, 0.06]], 6).concat([[W, 0], [-W, 0]]));
    pieces.push({ type: 'v', y0: 0.5, alpha: 85, art: a, kind: 'sky', glow: auroraArt() });
  }
  // ---- 雪山（中景）
  {
    const a = new Art();
    const W = 0.78;
    const peaks = [[-W, 0], [-0.62, 0.17], [-0.48, 0.1], [-0.3, 0.3], [-0.12, 0.13], [0.0, 0.2], [0.14, 0.12], [0.33, 0.33], [0.52, 0.12], [0.66, 0.2], [W, 0]];
    a.sil('#6f82b0', peaks);
    // 雪の冠
    const snow = [];
    for (let i = 1; i < peaks.length - 1; i++) {
      const [x, y] = peaks[i]; if (y < 0.15) continue;
      const d = y * 0.35;
      snow.push(S.poly(x - d * 0.9, y - d, x - d * 0.45, y - d * 0.75, x - d * 0.1, y - d * 0.95, x + d * 0.35, y - d * 0.7, x + d * 0.85, y - d, x, y));
    }
    a.fill('#f3f6fb', snow);
    // 影側
    const shd = [];
    for (let i = 1; i < peaks.length - 1; i++) { const [x, y] = peaks[i]; const n = peaks[i + 1]; shd.push(S.poly(x, y, n[0], n[1], (x + n[0]) / 2 - 0.02, 0)); }
    a.fill('#00000022', shd);
    a.fill('#8aa0c8', curve([[-W, 0.0], [-W, 0.05], [-0.4, 0.07], [0, 0.05], [0.4, 0.07], [W, 0.05], [W, 0]], 6));
    pieces.push({ type: 'v', y0: 0.33, alpha: 83, art: a, kind: 'mount' });
  }
  // ---- 山小屋（角が手前のV字折り）
  {
    const a = new Art();
    const lg = '#8c5b3c', lgD = '#6f4630', Wd = 0.15, wh = 0.17;
    a.sil(lg, S.rect(-Wd, 0, Wd * 2, wh));
    const logs = []; for (let y = 0.02; y < wh; y += 0.025) logs.push([[-Wd, y], [Wd, y]]);
    a.line(lgD, 0.005, logs);
    // 煙
    a.sil('#c9d1e2', [S.circ(0.08, 0.39, 0.022, 12), S.circ(0.1, 0.43, 0.028, 12), S.circ(0.075, 0.475, 0.032, 12), S.circ(0.1, 0.52, 0.026, 12)]);
    a.fill('#dfe5f0', [S.circ(0.075, 0.395, 0.014, 10), S.circ(0.095, 0.44, 0.018, 10), S.circ(0.07, 0.48, 0.02, 10)]);
    // 煙突
    a.sil('#8b8f9c', S.rect(0.06, 0.25, 0.04, 0.12));
    a.fill('#f6f9fc', S.rect(0.055, 0.36, 0.05, 0.015));
    // 屋根と雪
    a.sil('#7a3b32', S.poly(-Wd - 0.03, wh - 0.005, Wd + 0.03, wh - 0.005, 0, 0.34));
    a.sil('#f6f9fc', S.poly(-Wd - 0.035, wh + 0.005, -Wd - 0.015, wh - 0.012, 0, 0.32, Wd + 0.015, wh - 0.012, Wd + 0.035, wh + 0.005, 0, 0.352));
    const ic = []; for (let x = -Wd - 0.02; x < Wd + 0.02; x += 0.022) ic.push(S.poly(x, wh - 0.004, x + 0.01, wh - 0.004, x + 0.005, wh - 0.018 - (Math.abs(Math.sin(x * 90)) * 0.012)));
    a.fill('#e8f0fb', ic);
    // 窓（あかり）とドア
    for (const x of [-0.08, 0.075]) {
      a.fill('#ffd76a44', S.rect(x - 0.04, 0.045, 0.08, 0.1), { em: 1 });
      win(a, x, 0.06, 0.045, 0.06, { cross: true, glass: '#ffc94d', frame: '#f1e6cf', lit: true, sill: '#f6f9fc' });
    }
    a.fill('#5a3726', S.rect(-0.02, 0, 0.04, 0.12));
    a.fill('#3f7a4a', S.circ(0, 0.09, 0.014, 12));
    a.fill('#7a3b32', S.circ(0, 0.09, 0.007, 8));
    pieces.push({ type: 'v', y0: 0.04, alpha: 45, art: a, kind: 'cabin' });
  }
  // ---- もみの木
  const FT = (x, y, w, h, o, t0) => {
    const a = new Art(); firTree(a, 0, w, h, Object.assign({ snow: true }, o));
    const b = new Art(); firTree(b, 0, w, h, Object.assign({}, o, { snow: false }));
    pieces.push({ type: 'f', x, y, art: a, alt: b, t0: t0 || 104, t1: (t0 || 104) + 64, kind: 'fir' });
  };
  FT(-0.52, 0.17, 0.19, 0.36, { lights: 5 }, 100);
  FT(-0.8, 0.31, 0.21, 0.42, {}, 98);
  FT(-0.3, -0.24, 0.14, 0.26, {}, 112);
  FT(0.52, 0.2, 0.19, 0.38, { star: true, lights: 9 }, 100);
  FT(0.82, 0.33, 0.21, 0.44, {}, 98);
  FT(0.8, -0.18, 0.15, 0.28, {}, 112);
  FT(-0.93, -0.1, 0.12, 0.24, {}, 108);
  // ---- 雪だるま
  {
    const a = new Art();
    a.sil('#f8fbff', S.circ(0, 0.055, 0.058, 24));
    a.fill('#dfe7f4', S.circ(0.018, 0.045, 0.04, 20));
    a.sil('#6b4a35', [band([[-0.05, 0.11], [-0.09, 0.15], [-0.1, 0.17]], 0.008), band([[0.05, 0.11], [0.09, 0.14], [0.11, 0.17]], 0.008)]);
    a.sil('#f8fbff', S.ell(0, 0.105, 0.03, 0.012, 14));
    a.fill('#d6403a', S.rect(-0.04, 0.1, 0.08, 0.016));
    a.sil('#d6403a', S.poly(0.02, 0.105, 0.035, 0.105, 0.045, 0.06, 0.03, 0.06));
    a.fill('#222', [S.circ(0, 0.07, 0.005, 6), S.circ(0, 0.045, 0.005, 6)]);
    // 頭（ころがることがある部品）：中心 (0, 0.14) を原点に
    const hd = new Art(), hy = -0.14;
    hd.sil('#f8fbff', S.circ(0, 0, 0.042, 20));
    hd.fill('#e6edf7', S.circ(0.012, -0.008, 0.028, 16));
    hd.sil('#2e2f3a', S.rect(-0.03, 0.17 + hy, 0.06, 0.012));
    hd.sil('#2e2f3a', S.rect(-0.02, 0.18 + hy, 0.04, 0.04));
    hd.fill('#c8463b', S.rect(-0.02, 0.183 + hy, 0.04, 0.008));
    hd.fill('#222', [S.circ(-0.014, 0.15 + hy, 0.005, 6), S.circ(0.014, 0.15 + hy, 0.005, 6)]);
    hd.fill('#f08a3a', S.poly(0, 0.14 + hy, 0.035, 0.135 + hy, 0, 0.13 + hy));
    hd.line('#222', 0.003, [S.arc(0, 0.135 + hy, 0.013, 0.01, Math.PI * 1.2, Math.PI * 1.8, 5)]);
    pieces.push({ type: 'f', x: -0.6, y: -0.32, art: a, t0: 116, t1: 172, kind: 'snowman', parts: { head: { art: hd, pivot: [0, 0.14] } } });
  }
  // ---- ランタンの柱
  {
    const a = new Art();
    a.sil('#3d3f4c', S.rect(-0.005, 0, 0.01, 0.17));
    a.sil('#3d3f4c', S.poly(-0.022, 0.165, 0.022, 0.165, 0.016, 0.21, -0.016, 0.21));
    a.fill('#ffd46a', S.rect(-0.014, 0.172, 0.028, 0.032), { em: 1 });
    a.sil('#3d3f4c', S.poly(-0.026, 0.21, 0.026, 0.21, 0, 0.23));
    a.fill('#f6f9fc', S.poly(-0.026, 0.21, 0.026, 0.21, 0, 0.232, -0.02, 0.215));
    pieces.push({ type: 'f', x: 0.25, y: -0.5, art: a, t0: 124, t1: 176, kind: 'lantern' });
  }
  // ---- しか（シルエットに近いやさしい形）
  {
    const a = new Art();
    const bc = '#a8714a';
    a.sil(bc, [S.rect(-0.05, 0, 0.01, 0.06), S.rect(-0.03, 0, 0.01, 0.06), S.rect(0.03, 0, 0.01, 0.06), S.rect(0.05, 0, 0.01, 0.06)]);
    a.sil(bc, S.ell(0, 0.07, 0.07, 0.03, 18));
    a.sil(bc, S.poly(-0.06, 0.07, -0.045, 0.09, -0.07, 0.14, -0.09, 0.13));
    a.sil(bc, S.ell(-0.085, 0.14, 0.022, 0.015, 12));
    a.fill('#f4e6d2', [S.circ(0.01, 0.08, 0.006, 6), S.circ(0.03, 0.075, 0.005, 6), S.circ(-0.01, 0.072, 0.005, 6), S.ell(0.065, 0.075, 0.01, 0.012, 8)]);
    a.fill('#222', [S.circ(-0.09, 0.145, 0.004, 6), S.circ(-0.106, 0.138, 0.004, 6)]);
    a.sil('#6b4a35', [band([[-0.08, 0.152], [-0.085, 0.18], [-0.1, 0.2]], 0.006), band([[-0.084, 0.17], [-0.07, 0.19]], 0.005), band([[-0.07, 0.152], [-0.06, 0.18], [-0.045, 0.2]], 0.006)]);
    pieces.push({ type: 'f', x: 0.5, y: -0.47, art: a, t0: 122, t1: 176, kind: 'deer' });
  }
  return { print: p, pieces };
}

/* ---------- 重ね絵（状態によって現れる絵） ---------- */
// 家の窓のあかり
function litArt(wins) {
  const a = new Art();
  for (const [cx, y, w, h, arch] of wins) a.fill('#ffe28a66', S.rect(cx - w * 0.9, y - h * 0.25, w * 1.8, h * 1.5), { em: 1 });
  for (const [cx, y, w, h, arch] of wins) a.fill('#ffd35a', arch ? S.arch(cx - w / 2, y, w, h) : S.rect(cx - w / 2, y, w, h), { em: 1 });
  for (const [cx, y, w, h] of wins) a.fill('#fff4c4', S.rect(cx - w * 0.22, y + h * 0.18, w * 0.44, h * 0.5), { em: 1 });
  return a;
}
// にじ（お城の空。ていねいに開いたときのごほうび）
function rainbowArt() {
  const a = new Art();
  const cs = ['#ef6f6c', '#f6a15a', '#f7d35c', '#8fd16d', '#69b7e6', '#9b86d9'];
  const cx = 0.12, cy = 0.0, r0 = 0.33, bw = 0.013;
  cs.forEach((c, i) => { const ro = r0 - i * bw, ri = ro - bw; a.fill(c + 'd0', S.arc(cx, cy, ro * 1.25, ro, 0.12, Math.PI - 0.12, 28).concat(S.arc(cx, cy, ri * 1.25, ri, Math.PI - 0.12, 0.12, 28)), { em: 1 }); });
  return a;
}
// オーロラ（雪の夜空。ていねいに開いたときのごほうび）
function auroraArt() {
  const a = new Art();
  const au = curve([[-0.95, 0.27], [-0.5, 0.35], [-0.1, 0.28], [0.3, 0.37], [0.95, 0.3]], 8);
  a.fill('#5fe3b0aa', band(au, 0.09, 0.07), { em: 1 });
  a.fill('#a6f5d0aa', band(au.map(([x, y]) => [x, y + 0.035]), 0.045, 0.035), { em: 1 });
  a.fill('#e59ad877', band(au.map(([x, y]) => [x, y + 0.075]), 0.04, 0.03), { em: 1 });
  const st = []; for (let i = 0; i < 18; i++) { const t = i / 17; st.push(S.rect(-0.9 + t * 1.8, 0.22 + Math.sin(t * 9) * 0.03, 0.006, 0.11)); }
  a.fill('#c8ffe455', st, { em: 1 });
  return a;
}

const SCENES = [scene1, scene2, scene3];
