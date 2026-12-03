'use strict';
/* =========================================================
   f63 — 描画（素の Canvas 2D のみ）
   ・透視投影は点ごとに計算（テクスチャの歪みなし）
   ・板どうしは「背まわりの扇」の順序で、しかけは平面テスト＋トポロジカルソート
   ・影は低解像度キャンバスに描いて拡大（自然にぼける）
   ========================================================= */
const R = { cv: null, ctx: null, W: 1, H: 1, dpr: 1, k: 1, sh: null, shx: null, shf: 6, tex: null, texInfo: null, hits: [] };
const cam = { pos: [0, 0, 0], se: 0, ce: 1, F: 1000, cx: 0, cy: 0, elev: 0.9 };
const LIGHT = vnorm([-0.42, -0.5, 0.76]);
const AMB = 0.5, DIF = 0.62;
const LAMP = [-0.5, 0.2];
let PAPER_BACK = 0, CLOTH_EDGE = 0, LEAF_EDGE = 0, LEAF_LINE = 0, CLOTH_SPINE = 0;

function lampF(x, y) { const dx = x - LAMP[0], dy = y - LAMP[1]; return clamp(1.1 - 0.1 * Math.sqrt(dx * dx + dy * dy), 0.82, 1.08); }

/* ---------- カメラ ---------- */
function camSet(fr) {
  cam.elev = fr.elev; cam.se = Math.sin(fr.elev); cam.ce = Math.cos(fr.elev);
  cam.pos = [fr.x, fr.ty - fr.D * cam.ce, fr.tz + fr.D * cam.se];
  cam.cx = R.W / 2 + fr.shx * R.W; cam.cy = R.H / 2 + fr.shy * R.H;
}
function camP(p) {
  const dx = p[0] - cam.pos[0], dy = p[1] - cam.pos[1], dz = p[2] - cam.pos[2];
  return [dx, dy * cam.se + dz * cam.ce, dy * cam.ce - dz * cam.se];
}
function camD(v) { return [v[0], v[1] * cam.se + v[2] * cam.ce, v[1] * cam.ce - v[2] * cam.se]; }
function proj(p) { const c = camP(p); const z = Math.max(c[2], 0.05); return [cam.cx + cam.F * c[0] / z, cam.cy - cam.F * c[1] / z, z]; }
function bboxOf(pts) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of pts) { const s = proj(p); if (s[0] < x0) x0 = s[0]; if (s[0] > x1) x1 = s[0]; if (s[1] < y0) y0 = s[1]; if (s[1] > y1) y1 = s[1]; }
  return [x0, y0, x1, y1];
}
function fitFrame(pts, camX, elev, ty, tz, mx, my, biasY) {
  const fr = { x: camX, ty, tz, D: 5, elev, shx: 0, shy: 0 };
  let lo = 0.3, hi = 60;
  for (let it = 0; it < 36; it++) {
    fr.D = (lo + hi) / 2; fr.shx = 0; fr.shy = 0; camSet(fr);
    const bb = bboxOf(pts);
    if (bb[2] - bb[0] <= R.W * (1 - 2 * mx) && bb[3] - bb[1] <= R.H * (1 - 2 * my)) hi = fr.D; else lo = fr.D;
  }
  fr.D = hi; camSet(fr);
  const bb = bboxOf(pts);
  fr.shx = (R.W / 2 - (bb[0] + bb[2]) / 2) / R.W;
  fr.shy = (R.H / 2 - (bb[1] + bb[3]) / 2) / R.H + (biasY || 0);
  return fr;
}
function lerpFrame(a, b, t) {
  const o = {};
  for (const k in a) o[k] = lerp(a[k], b[k], t);
  return o;
}

/* ---------- 机（木目テクスチャ） ---------- */
const TEX = { X0: -4.5, X1: 4.5, Y0: -3.2, Y1: 6.0, ppu: 112 };
function makeTableTex() {
  const tw = Math.round((TEX.X1 - TEX.X0) * TEX.ppu), th = Math.round((TEX.Y1 - TEX.Y0) * TEX.ppu);
  const c = document.createElement('canvas'); c.width = tw; c.height = th;
  const g = c.getContext('2d');
  const rnd = RNG(77);
  const plank = 0.62 * TEX.ppu;
  const bases = ['#8a5a36', '#93603a', '#7f5232', '#8d5d37', '#97663f'];
  for (let y = 0, i = 0; y < th; y += plank, i++) {
    g.fillStyle = bases[i % bases.length]; g.fillRect(0, y, tw, plank + 1);
    // 木目
    for (let k = 0; k < 70; k++) {
      const yy = y + rnd() * plank, amp = 2 + rnd() * 6, fr = 0.002 + rnd() * 0.006, ph = rnd() * 6;
      g.strokeStyle = rnd() < 0.5 ? 'rgba(60,30,12,' + (0.05 + rnd() * 0.12) + ')' : 'rgba(190,140,90,' + (0.04 + rnd() * 0.08) + ')';
      g.lineWidth = 0.6 + rnd() * 1.8;
      g.beginPath();
      for (let x = 0; x <= tw; x += 16) { const v = yy + Math.sin(x * fr + ph) * amp + Math.sin(x * fr * 3.1 + ph) * amp * 0.3; if (x === 0) g.moveTo(x, v); else g.lineTo(x, v); }
      g.stroke();
    }
    // ふし
    for (let k = 0; k < 2; k++) {
      const kx = rnd() * tw, ky = y + plank * (0.25 + rnd() * 0.5);
      for (let r = 14; r > 2; r -= 3) { g.strokeStyle = 'rgba(55,28,10,0.18)'; g.lineWidth = 1.2; g.beginPath(); g.ellipse(kx, ky, r * 2.6, r * 0.7, 0, 0, 6.283); g.stroke(); }
    }
    // 板のつなぎ目
    g.fillStyle = 'rgba(35,18,8,0.55)'; g.fillRect(0, y, tw, 2);
    g.fillStyle = 'rgba(255,220,170,0.10)'; g.fillRect(0, y + 2, tw, 1.5);
  }
  // 細かい粒
  const id = g.getImageData(0, 0, tw, th), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 14; d[i] += n; d[i + 1] += n * 0.8; d[i + 2] += n * 0.6; }
  g.putImageData(id, 0, 0);
  R.tex = c;
  // Safari ではキャンバスを元にした drawImage が重くなりやすいので、ImageBitmap に変換して使う
  if (window.createImageBitmap) createImageBitmap(c).then(b => { R.tex = b; R.tbKey = ''; }).catch(() => {});
}

// 机（背面の低解像度キャンバス R.tb に描く。木目テクスチャ自体が画面より粗いので見た目は変わらない）
function drawTable(fade) {
  const tb = R.tb, ctx = R.tbx, sc = tb.height / R.H;
  // カメラが動いていなければ描き直さない
  const key = cam.pos.join() + ',' + cam.se + ',' + cam.cx + ',' + cam.cy + ',' + cam.F + ',' + tb.width + ',' + tb.height + ',' + fade;
  if (key === R.tbKey) return;
  R.tbKey = key;
  ctx.setTransform(tb.width / R.W, 0, 0, sc, 0, 0);
  const tex = R.tex, F = cam.F, se = cam.se, ce = cam.ce;
  ctx.fillStyle = '#5a3820'; ctx.fillRect(0, 0, R.W, R.H);
  const band = 2 / sc;
  const tw = tex.width, th = tex.height, ppu = TEX.ppu;
  const Cx = cam.pos[0], Cy = cam.pos[1], Cz = cam.pos[2];
  const Yat = yc => { const dz = ce * yc - se; if (dz >= -1e-4) return null; const t = -Cz / dz; return [Cy + t * (se * yc + ce), t]; };
  for (let sy = 0; sy < R.H; sy += band) {
    const a = Yat((cam.cy - sy) / F), b = Yat((cam.cy - sy - band) / F), m = Yat((cam.cy - sy - band / 2) / F);
    if (!a || !b || !m) continue;
    let v0 = (TEX.Y1 - a[0]) * ppu, v1 = (TEX.Y1 - b[0]) * ppu;
    if (v1 < 0 || v0 > th) continue;
    v0 = clamp(v0, 0, th - 1); v1 = clamp(v1, v0 + 0.5, th);
    const t = m[1];
    const X0 = Cx + t * (0 - cam.cx) / F, X1 = Cx + t * (R.W - cam.cx) / F;
    let u0 = (X0 - TEX.X0) * ppu, u1 = (X1 - TEX.X0) * ppu;
    let dx0 = 0, dx1 = R.W;
    if (u0 < 0) { dx0 = cam.cx + F * (TEX.X0 - Cx) / t; u0 = 0; }
    if (u1 > tw) { dx1 = cam.cx + F * (TEX.X1 - Cx) / t; u1 = tw; }
    if (u1 - u0 < 1 || dx1 - dx0 < 1) continue;
    ctx.drawImage(tex, u0, v0, u1 - u0, v1 - v0, dx0, sy, dx1 - dx0, band + 0.6);
  }
  // ランプの光だまり（世界座標の机の一点を中心に）
  const c = proj([LAMP[0], LAMP[1], 0]);
  const ex = proj([LAMP[0] + 2.6, LAMP[1], 0]), ey = proj([LAMP[0], LAMP[1] + 2.6, 0]);
  const rx = Math.max(10, Math.abs(ex[0] - c[0])), ry = Math.max(10, Math.abs(ey[1] - c[1]) * 1.25);
  ctx.save();
  ctx.translate(c[0], c[1]); ctx.scale(1, ry / rx);
  const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  gr.addColorStop(0, 'rgba(255,214,150,0.16)');
  gr.addColorStop(0.32, 'rgba(255,200,140,0.02)');
  gr.addColorStop(0.62, 'rgba(20,8,0,0.30)');
  gr.addColorStop(1, 'rgba(10,4,0,0.72)');
  ctx.fillStyle = gr;
  ctx.fillRect(-rx * 3, -rx * 3, rx * 6, rx * 6);
  ctx.restore();
  // 画面のふち（レンズのけられ）も机にだけかける
  const g = ctx.createRadialGradient(R.W / 2, R.H * 0.45, Math.min(R.W, R.H) * 0.35, R.W / 2, R.H * 0.5, Math.max(R.W, R.H) * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, R.W, R.H);
  if (fade > 0) { ctx.fillStyle = 'rgba(12,7,4,' + fade + ')'; ctx.fillRect(0, 0, R.W, R.H); }
}

/* ---------- アートの投影と描画 ---------- */
function projectArt(art, O, S, V) {
  const oc = camP(O), sc = camD(S), vc = camD(V);
  const pts = art.pts, sp = art.sp, n = art.n, F = cam.F, cx = cam.cx, cy = cam.cy;
  for (let i = 0, j = 0; i < n; i++, j += 2) {
    const s = pts[j], v = pts[j + 1];
    const x = oc[0] + s * sc[0] + v * vc[0], y = oc[1] + s * sc[1] + v * vc[1];
    let z = oc[2] + s * sc[2] + v * vc[2]; if (z < 0.05) z = 0.05;
    sp[j] = cx + F * x / z; sp[j + 1] = cy - F * y / z;
  }
}
function pathPolys(ctx, sp, polys, close) {
  for (let q = 0; q < polys.length; q++) {
    const st = polys[q][0], cnt = polys[q][1];
    let j = st * 2;
    ctx.moveTo(sp[j], sp[j + 1]);
    for (let i = 1; i < cnt; i++) { j += 2; ctx.lineTo(sp[j], sp[j + 1]); }
    if (close) ctx.closePath();
  }
}
function paintArt(ctx, art, front, bright, scale, spec, edge) {
  const sp = art.sp;
  if (!front) {
    ctx.beginPath(); pathPolys(ctx, sp, art.outline, true);
    ctx.fillStyle = shade(PAPER_BACK, bright); ctx.fill();
    return;
  }
  if (edge) {
    // 厚紙の切り口（白い芯がうっすら見える）：先に太めに描いて絵で覆い、外周にだけ細い縁を残す
    ctx.beginPath(); pathPolys(ctx, sp, art.outline, true);
    ctx.strokeStyle = shade(PAPER_BACK, Math.min(1.2, bright * 1.05));
    ctx.lineWidth = Math.max(1.2, 0.0034 * scale); ctx.stroke();
  }
  const L = art.layers;
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    ctx.beginPath(); pathPolys(ctx, sp, l.polys, l.k === 0 || l.closed);
    const b = l.em ? 1 : (l.gold ? bright + spec : bright);
    if (l.k === 0) { ctx.fillStyle = shade(l.c, b); ctx.fill(); }
    else { ctx.strokeStyle = shade(l.c, b); ctx.lineWidth = Math.max(0.5, l.w * scale); ctx.stroke(); }
  }
}
// 面の情報（法線・見える側・明るさ）
function prepFace(fc) {
  let N = vnorm(vcross(fc.S, fc.V));
  if (fc.flipN) N = vscl(N, -1);
  const toC = vsub(cam.pos, fc.O);
  fc.N = N;
  fc.front = vdot(N, toC) > 0;
  const bd = fc.art.bounds;
  const cs = (bd[0] + bd[2]) / 2, cv = (bd[1] + bd[3]) / 2;
  const C = [fc.O[0] + fc.S[0] * cs + fc.V[0] * cv, fc.O[1] + fc.S[1] * cs + fc.V[1] * cv, fc.O[2] + fc.S[2] * cs + fc.V[2] * cv];
  fc.C = C;
  const nl = vdot(N, LIGHT) * (fc.front ? 1 : -1);
  fc.b = (AMB + DIF * Math.max(0, nl)) * lampF(C[0], C[1]);
  const cc = camP(C);
  fc.depth = cc[2];
  fc.scale = cam.F / Math.max(0.05, cc[2]);
  fc.spec = 0;
}
function goldSpec(fc) {
  const Vd = vnorm(vsub(cam.pos, fc.C));
  const Hh = vnorm(vadd(LIGHT, Vd));
  const nh = Math.max(0, vdot(fc.N, Hh) * (fc.front ? 1 : -1));
  return 0.15 + 0.9 * Math.pow(nh, 28);
}

/* ---------- しかけの前後関係 ---------- */
function faceKeys(fc) {
  const art = fc.art, pts = art.pts, idx = art.keyIdx, n = idx.length, O = fc.O, S = fc.S, V = fc.V;
  const w = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const s = pts[idx[i] * 2], v = pts[idx[i] * 2 + 1];
    w[i * 3] = O[0] + s * S[0] + v * V[0]; w[i * 3 + 1] = O[1] + s * S[1] + v * V[1]; w[i * 3 + 2] = O[2] + s * S[2] + v * V[2];
  }
  fc.wk = w;
  // 画面上の外接矩形
  const sp = art.sp; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < n; i++) { const x = sp[idx[i] * 2], y = sp[idx[i] * 2 + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  fc.bb = [x0, y0, x1, y1];
}
function sideTest(A, B) {
  const N = A.N, O = A.O;
  const sc = (vdot(N, vsub(cam.pos, O)) > 0) ? 1 : -1;
  let pos = 0, neg = 0; const w = B.wk, eps = 0.003;
  for (let i = 0; i < w.length; i += 3) {
    const d = ((w[i] - O[0]) * N[0] + (w[i + 1] - O[1]) * N[1] + (w[i + 2] - O[2]) * N[2]) * sc;
    if (d > eps) pos++; else if (d < -eps) neg++;
    if (pos && neg) return 0;
  }
  if (pos) return 1; if (neg) return -1; return 0;
}
function cmpFaces(A, B) {
  let s = sideTest(A, B); if (s === 1) return -1; if (s === -1) return 1;
  s = sideTest(B, A); if (s === 1) return 1; if (s === -1) return -1;
  return 0;
}
function sortFaces(fs) {
  const n = fs.length; if (n < 2) return fs;
  const adj = fs.map(() => []), indeg = new Int32Array(n);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = fs[i].bb, b = fs[j].bb;
    if (a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1]) continue;
    const r = cmpFaces(fs[i], fs[j]);
    if (r < 0) { adj[i].push(j); indeg[j]++; } else if (r > 0) { adj[j].push(i); indeg[i]++; }
  }
  const used = new Uint8Array(n), out = [];
  for (let k = 0; k < n; k++) {
    let best = -1, bd = -1e9;
    for (let i = 0; i < n; i++) if (!used[i] && indeg[i] === 0 && fs[i].depth > bd) { bd = fs[i].depth; best = i; }
    if (best < 0) for (let i = 0; i < n; i++) if (!used[i] && fs[i].depth > bd) { bd = fs[i].depth; best = i; }
    used[best] = 1; out.push(fs[best]);
    for (const j of adj[best]) indeg[j]--;
  }
  return out;
}

/* ---------- 影 ---------- */
function shadowBegin() {
  const s = R.shx; s.setTransform(1, 0, 0, 1, 0, 0); s.clearRect(0, 0, R.sh.width, R.sh.height);
  s.fillStyle = '#000';
}
function castPoints(s, fc, Q, N, LN, k) {
  const art = fc.art, pts = art.pts, O = fc.O, S = fc.S, V = fc.V;
  const F = cam.F, se = cam.se, ce = cam.ce, cp = cam.pos, cx = cam.cx, cy = cam.cy;
  for (const ol of art.outline) {
    const st = ol[0], cnt = ol[1];
    for (let i = 0; i < cnt; i++) {
      const j = (st + i) * 2, sv = pts[j], vv = pts[j + 1];
      let px = O[0] + sv * S[0] + vv * V[0], py = O[1] + sv * S[1] + vv * V[1], pz = O[2] + sv * S[2] + vv * V[2];
      let dist = (px - Q[0]) * N[0] + (py - Q[1]) * N[1] + (pz - Q[2]) * N[2]; if (dist < 0) dist = 0;
      const m = dist / LN; px -= LIGHT[0] * m; py -= LIGHT[1] * m; pz -= LIGHT[2] * m;
      const dx = px - cp[0], dy = py - cp[1], dz = pz - cp[2];
      const yc = dy * se + dz * ce; let zc = dy * ce - dz * se; if (zc < 0.05) zc = 0.05;
      const sx = (cx + F * dx / zc) * k, sy = (cy - F * yc / zc) * k;
      if (i === 0) s.moveTo(sx, sy); else s.lineTo(sx, sy);
    }
    s.closePath();
  }
}
function castQuad(s, q, Q, N, LN, k) {
  for (let i = 0; i < q.length; i++) {
    let p = q[i];
    let dist = vdot(vsub(p, Q), N); if (dist < 0) dist = 0;
    p = vmad(p, LIGHT, -dist / LN);
    const sp = proj(p);
    if (i === 0) s.moveTo(sp[0] * k, sp[1] * k); else s.lineTo(sp[0] * k, sp[1] * k);
  }
  s.closePath();
}
function shadowComposite(ctx, alpha, bb) {
  const k = R.shf;
  let x0 = Math.max(0, Math.floor(bb[0] / k) - 2), y0 = Math.max(0, Math.floor(bb[1] / k) - 2);
  let x1 = Math.min(R.sh.width, Math.ceil(bb[2] / k) + 2), y1 = Math.min(R.sh.height, Math.ceil(bb[3] / k) + 2);
  if (x1 - x0 < 1 || y1 - y0 < 1) return;
  ctx.globalAlpha = alpha;
  ctx.drawImage(R.sh, x0, y0, x1 - x0, y1 - y0, x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k);
  ctx.globalAlpha = 1;
}

/* ---------- 板（表紙・厚紙ページ） ---------- */
function boardCorners(f, base, y) { return (r) => [base[0] + f.d[0] * r, y, base[2] + f.d[2] * r]; }
function quadVisible(q) {
  const N = vcross(vsub(q[1], q[0]), vsub(q[3], q[0]));
  return { vis: vdot(N, vsub(cam.pos, q[0])) > 0, N: vnorm(N) };
}
function fillQuad(ctx, q, color) {
  ctx.beginPath();
  for (let i = 0; i < q.length; i++) { const p = proj(q[i]); if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); }
  ctx.closePath(); ctx.fillStyle = color; ctx.fill();
}
function drawBoard(ctx, i) {
  const f = BOOK.frames[i], b = BOOK.boards[i];
  const w = f.w, h = f.h, y0 = -h / 2, y1 = h / 2;
  const P = (base, r, y) => [base[0] + f.d[0] * r, y, base[2] + f.d[2] * r];
  const edgeCol = b.cloth ? CLOTH_EDGE : LEAF_EDGE;
  // 小口（手前・外側・奥）
  const faces = [
    [P(f.back, 0, y0), P(f.back, w, y0), P(f.front, w, y0), P(f.front, 0, y0)],   // 手前
    [P(f.back, w, y0), P(f.back, w, y1), P(f.front, w, y1), P(f.front, w, y0)],   // 外側
    [P(f.back, w, y1), P(f.back, 0, y1), P(f.front, 0, y1), P(f.front, w, y1)],   // 奥
  ];
  for (let e = 0; e < faces.length; e++) {
    const q = faces[e];
    const v = quadVisible(q);
    if (!v.vis) continue;
    const nl = Math.max(0, vdot(v.N, LIGHT));
    const br = (AMB + DIF * nl) * lampF(q[0][0], q[0][1]);
    fillQuad(ctx, q, shade(edgeCol, br));
    if (!b.cloth) {
      // 厚紙の層（貼り合わせの線）
      ctx.beginPath();
      for (const t of [0.22, 0.5, 0.78]) {
        const a = vadd(vscl(q[0], 1 - t), vscl(q[3], t)), c = vadd(vscl(q[1], 1 - t), vscl(q[2], t));
        const pa = proj(a), pc = proj(c); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pc[0], pc[1]);
      }
      ctx.strokeStyle = shade(LEAF_LINE, br); ctx.lineWidth = Math.max(0.5, 0.6 * R.dpr * R.k); ctx.stroke();
    }
  }
  // 大きな面（表・裏）
  const sides = [
    { art: b.front, O: f.front, S: f.d, V: YAX },
    { art: b.back, O: f.back, S: vscl(f.d, -1), V: YAX },
  ];
  for (const fc of sides) {
    prepFace(fc);
    if (!fc.front) continue;
    if (fc.art.layers.some(l => l.gold)) fc.spec = goldSpec(fc);
    // ページ面は中心で明るさが決まるとムラが出ないので面全体で一定
    projectArt(fc.art, fc.O, fc.S, fc.V);
    paintArt(ctx, fc.art, true, fc.b, fc.scale, fc.spec);
    const ov = fc.art === b.front ? b.frontEx : b.backEx;
    if (ov) { projectArt(ov, fc.O, fc.S, fc.V); paintArt(ctx, ov, true, fc.b, fc.scale, fc.spec); }
  }
}

/* ---------- 背表紙の布 ---------- */
function drawSpine(ctx) {
  const F = BOOK.frames, N = F.length, f0 = F[0], fN = F[N - 1];
  const A = f0.front, B = fN.back;
  const gap = vlen(vsub(A, B));
  if (gap < 0.012) return;
  let out = vscl(vadd(f0.d, fN.d), -1);
  if (vlen(out) < 0.4) out = vadd(out, [0, 0, -0.8]);
  out = vnorm(out);
  const M = vscl(vadd(A, B), 0.5), C = vmad(M, out, gap * 0.45);
  const n = 8, pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
    pts.push([A[0] * a + C[0] * b + B[0] * c, 0, A[2] * a + C[2] * b + B[2] * c]);
  }
  const hy = BOOK.boards[0].h / 2, back = [], front = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[i + 1];
    const quad = [[p[0], -hy, p[2]], [q[0], -hy, q[2]], [q[0], hy, q[2]], [p[0], hy, p[2]]];
    const e = vsub(q, p);
    let Nn = vnorm(vcross(e, YAX));
    const mid = vscl(vadd(p, q), 0.5);
    if (vdot(Nn, vsub(mid, M)) < 0) Nn = vscl(Nn, -1);
    if (vdot(Nn, vsub(cam.pos, mid)) <= 0) { back.push(quad); continue; }
    front.push([quad, AMB + DIF * Math.max(0, vdot(Nn, LIGHT))]);
  }
  // 背の内側（開いたページの合わせ目のすき間から見える部分）は暗い紙の色で先に塗る
  for (const q of back) fillQuad(ctx, q, shade(LEAF_EDGE, 0.32));
  for (const [q, br] of front) fillQuad(ctx, q, shade(CLOTH_SPINE, br));
  // 背の手前の断面（奥の段＝ページ側も埋めてすき間を見せない）
  const hl = BOOK.boards[1] ? BOOK.boards[1].h / 2 : hy;
  fillQuad(ctx, pts.map(p => [p[0], -hl, p[2]]), shade(CLOTH_EDGE, 0.4));
  fillQuad(ctx, pts.map(p => [p[0], -hy, p[2]]), shade(CLOTH_EDGE, 0.62));
}

/* ---------- 見開き（ウェッジ）の中身：影 → しかけ ---------- */
function drawWedge(ctx, k, now) {
  if (BOOK.theta[k] < 1.2) return;
  const faces = [];
  pieceFaces(k, faces, now);
  for (const fc of faces) {
    prepFace(fc); projectArt(fc.art, fc.O, fc.S, fc.V); faceKeys(fc);
    if (fc.kids) for (const kd of fc.kids) { prepFace(kd); projectArt(kd.art, kd.O, kd.S, kd.V); }
  }
  // 影（このウェッジの2ページへ）
  const F = BOOK.frames, Lb = F[k], Rb = F[k + 1];
  const pages = [
    { O: Lb.back, S: vscl(Lb.d, -1), d: Lb.d, w: Lb.w, h: Lb.h, other: Rb, otherBase: Rb.front },
    { O: Rb.front, S: Rb.d, d: Rb.d, w: Rb.w, h: Rb.h, other: Lb, otherBase: Lb.back },
  ];
  const kk = 1 / R.shf;
  let any = false; let bb = [1e9, 1e9, -1e9, -1e9];
  shadowBegin();
  const s = R.shx;
  for (const pg of pages) {
    const N = vnorm(vcross(pg.S, YAX));
    if (vdot(N, vsub(cam.pos, pg.O)) <= 0) continue;
    const LN = vdot(LIGHT, N); if (LN < 0.03) continue;
    // ページ四隅
    const q = [[0, -pg.h / 2], [pg.w, -pg.h / 2], [pg.w, pg.h / 2], [0, pg.h / 2]].map(([r, y]) => [pg.O[0] + pg.d[0] * r, y, pg.O[2] + pg.d[2] * r]);
    s.save();
    s.beginPath();
    q.forEach((p, i) => { const sp = proj(p); if (sp[0] < bb[0]) bb[0] = sp[0]; if (sp[0] > bb[2]) bb[2] = sp[0]; if (sp[1] < bb[1]) bb[1] = sp[1]; if (sp[1] > bb[3]) bb[3] = sp[1]; if (i === 0) s.moveTo(sp[0] * kk, sp[1] * kk); else s.lineTo(sp[0] * kk, sp[1] * kk); });
    s.closePath(); s.clip();
    // 面ごとに塗る（投影で向きが反転した面どうしが打ち消し合わないように）
    for (const fc of faces) {
      s.beginPath(); castPoints(s, fc, pg.O, N, LN, kk); s.fill('nonzero');
      if (fc.kids) for (const kd of fc.kids) { s.beginPath(); castPoints(s, kd, pg.O, N, LN, kk); s.fill('nonzero'); }
    }
    // 向かいのページ（めくれている板）も影を落とす
    const o = pg.other, ob = pg.otherBase;
    const oq = [[0, -o.h / 2], [o.w, -o.h / 2], [o.w, o.h / 2], [0, o.h / 2]].map(([r, y]) => [ob[0] + o.d[0] * r, y, ob[2] + o.d[2] * r]);
    s.beginPath(); castQuad(s, oq, pg.O, N, LN, kk); s.fill('nonzero');
    s.restore();
    any = true;
  }
  if (any) shadowComposite(ctx, 0.3, bb);
  // しかけ本体
  const order = sortFaces(faces);
  for (const fc of order) {
    paintArt(ctx, fc.art, fc.front, fc.b, fc.scale, 0, true);
    if (fc.front && fc.ex) {
      for (const e of fc.ex) {
        projectArt(e.art, fc.O, fc.S, fc.V);
        ctx.globalAlpha = clamp(e.alpha, 0, 1);
        paintArt(ctx, e.art, true, fc.b, fc.scale, 0, false);
      }
      ctx.globalAlpha = 1;
    }
    R.hits.push(fc);
    if (fc.kids) for (const kd of fc.kids) { paintArt(ctx, kd.art, kd.front, kd.b, kd.scale, 0, true); R.hits.push(kd); }
  }
}

/* ---------- 画面上の点がどのしかけに当たるか ---------- */
function inPoly(sp, st, cnt, x, y) {
  let c = false;
  for (let i = 0, j = cnt - 1; i < cnt; j = i++) {
    const xi = sp[(st + i) * 2], yi = sp[(st + i) * 2 + 1], xj = sp[(st + j) * 2], yj = sp[(st + j) * 2 + 1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function faceHit(fc, x, y) {
  const sp = fc.art.sp;
  for (const [st, cnt] of fc.art.outline) if (inPoly(sp, st, cnt, x, y)) return true;
  return false;
}
// 正確でなくてよい：直接当たらなければ近くのしかけを選ぶ
function hitTest(x, y, slop) {
  const H = R.hits;
  for (let i = H.length - 1; i >= 0; i--) if (faceHit(H[i], x, y)) return H[i];
  let best = null, bd = slop * slop;
  for (let i = H.length - 1; i >= 0; i--) {
    const fc = H[i]; if (!fc.bb) continue;
    const cx = clamp(x, fc.bb[0], fc.bb[2]), cy = clamp(y, fc.bb[1], fc.bb[3]);
    const d = (cx - x) * (cx - x) + (cy - y) * (cy - y);
    if (d < bd && fc.pc.type === 'f') { bd = d; best = fc; }
  }
  return best;
}

/* ---------- 机に落ちる本の影 ---------- */
function hull2(p) {
  p = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  lo.pop(); up.pop(); return lo.concat(up);
}
function drawBookShadow(ctx) {
  shadowBegin();
  const s = R.shx, kk = 1 / R.shf, N = [0, 0, 1], LN = LIGHT[2], Q = [0, 0, 0];
  let bb = [1e9, 1e9, -1e9, -1e9];
  // 板は厚みのある直方体なので、8つの角の影の凸包を塗る（2枚の面を別々に塗ると角に切れ込みが出る）
  for (const f of BOOK.frames) {
    const sp = [];
    for (const base of [f.front, f.back]) for (const [r, y] of [[0, -f.h / 2], [f.w, -f.h / 2], [f.w, f.h / 2], [0, f.h / 2]]) {
      const p = [base[0] + f.d[0] * r, y, base[2] + f.d[2] * r];
      const q = proj(vmad(p, LIGHT, -Math.max(0, p[2]) / LN));
      sp.push(q);
      bb[0] = Math.min(bb[0], q[0]); bb[1] = Math.min(bb[1], q[1]); bb[2] = Math.max(bb[2], q[0]); bb[3] = Math.max(bb[3], q[1]);
    }
    const h = hull2(sp);
    s.beginPath();
    for (let i = 0; i < h.length; i++) { if (i) s.lineTo(h[i][0] * kk, h[i][1] * kk); else s.moveTo(h[i][0] * kk, h[i][1] * kk); }
    s.closePath(); s.fill();
  }
  shadowComposite(ctx, 0.42, [bb[0] - 40, bb[1] - 40, bb[2] + 40, bb[3] + 40]);
}

/* ---------- 本全体 ---------- */
function drawBook(ctx, now) {
  const F = BOOK.frames, N = F.length;
  const ang = F.map(f => { let a = Math.atan2(f.d[2], f.d[0]) / D2R; if (a < -90) a += 360; return a; });
  const gz = 0.07;
  R.hits.length = 0;
  const gamma = Math.atan2(cam.pos[2] - gz, cam.pos[0] - BOOK.ox) / D2R;
  let m = -1;
  for (let i = 0; i < N; i++) if (ang[i] > gamma) m = i;
  drawSpine(ctx);
  for (let i = N - 1; i >= m + 1; i--) { drawBoard(ctx, i); if (i - 1 >= m + 1) drawWedge(ctx, i - 1, now); }
  for (let i = 0; i <= m; i++) { drawBoard(ctx, i); if (i + 1 <= m) drawWedge(ctx, i, now); }
  if (m >= 0 && m + 1 < N) drawWedge(ctx, m, now);
}

/* ---------- ヒントの手（文字なし） ---------- */
function drawHand(ctx, x, y, s, alpha, press) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(-0.35);
  // 波紋
  if (press > 0) {
    ctx.beginPath(); ctx.arc(0, -2, 10 + press * 26, 0, 6.283);
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.7 * (1 - press)) + ')'; ctx.lineWidth = 3; ctx.stroke();
  }
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
  ctx.fillStyle = '#fffaf0'; ctx.strokeStyle = '#5b4a3a'; ctx.lineWidth = 2.2; ctx.lineJoin = 'round';
  ctx.beginPath();
  // 人さし指
  ctx.moveTo(-6, 34); ctx.lineTo(-6, 4); ctx.arc(0, 4, 6, Math.PI, 0); ctx.lineTo(6, 30);
  // 中指〜小指
  ctx.arc(11, 30, 5, Math.PI, 0); ctx.arc(21, 32, 5, Math.PI, 0); ctx.arc(30, 35, 4.6, Math.PI, 0);
  ctx.lineTo(35, 58); ctx.quadraticCurveTo(34, 74, 18, 76); ctx.lineTo(4, 76);
  // 親指
  ctx.quadraticCurveTo(-8, 74, -14, 58); ctx.lineTo(-22, 44); ctx.quadraticCurveTo(-24, 36, -16, 38); ctx.lineTo(-6, 48);
  ctx.closePath(); ctx.fill(); ctx.shadowColor = 'transparent'; ctx.stroke();
  ctx.restore();
}
