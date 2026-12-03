'use strict';
/* =========================================================
   f63 — 本の構造と運動学
   ・ボード（表紙／厚紙ページ）は背（y軸）まわりに回転
   ・見開き k = ボード k の裏面（左ページ）＋ ボード k+1 の表面（右ページ）
   ・しかけ：V字折り（ノド＝背をまたぐ）とフラップ（ページ上で起き上がる）
   ========================================================= */
const BOOK = {
  W: 1.0, H: 1.3,
  boards: [],     // {t,w,h,cloth,front,back (compiled art)}
  spreads: [],    // {pieces:[...]}
  split: 0,       // 左側に積まれているボードの数（0=閉じている）
  mv: null,       // 回転中のグループ {from,to,phi(deg)}
  peek: 0,        // ヒント用のちょい持ち上げ角
  frames: [],     // 各ボードの姿勢
  theta: [],      // 各見開きの開き角（公称, deg）
};

/* ---- ボードの姿勢 ---- */
function setGroup(i0, i1, P, phi) {
  const B = BOOK.boards, F = BOOK.frames;
  const d = [Math.cos(phi), 0, Math.sin(phi)], n = [-Math.sin(phi), 0, Math.cos(phi)];
  let s = 0;
  for (let j = i1; j >= i0; j--) {
    const t = B[j].t;
    const back = [P[0] + n[0] * s, P[1], P[2] + n[2] * s];
    const front = [back[0] + n[0] * t, back[1], back[2] + n[2] * t];
    F[j] = { back, front, d, n, t, w: B[j].w, h: B[j].h, P, phi };
    s += t;
  }
}
function groupOf(j) {
  const st = BOOK.mvEff;
  if (st && j >= st.from && j <= st.to) return [st.from, st.to];
  return [j, j];
}
// ノド側を持ち上げて左右のページの高さをそろえる（外側の端は据え置き）
function raiseUnit(j, dz) {
  if (dz <= 1e-6) return;
  const [i0, i1] = groupOf(j);
  const F = BOOK.frames, fb = F[i1];
  const P = fb.back, w = BOOK.boards[i1].w;
  const outer = [P[0] + fb.d[0] * w, P[1], P[2] + fb.d[2] * w];
  const P2 = [P[0], P[1], P[2] + dz];
  const nd = vnorm(vsub(outer, P2));
  setGroup(i0, i1, P2, Math.atan2(nd[2], nd[0]));
}
function gutterAdjust(li, ri, theta) {
  const f = smooth(110, 178, theta);
  if (f <= 0) return;
  const F = BOOK.frames;
  const zl = F[li].back[2], zr = F[ri].front[2];
  if (zl < zr) raiseUnit(li, (zr - zl) * f); else raiseUnit(ri, (zl - zr) * f);
}

function computeFrames() {
  const B = BOOK.boards, N = B.length;
  let mv = BOOK.mv;
  if (!mv && BOOK.peek > 0.01) {
    // ヒント：次にめくる板をすこしだけ持ち上げる
    if (BOOK.split <= N - 2) mv = { from: BOOK.split, to: BOOK.split, phi: BOOK.peek };
  }
  BOOK.mvEff = mv;
  let a, b, phi;
  if (mv) { a = mv.from; b = mv.to; phi = mv.phi * D2R; } else { a = BOOK.split; b = BOOK.split - 1; phi = 0; }
  let TL = 0, TM = 0, TR = 0;
  for (let i = 0; i < a; i++) TL += B[i].t;
  for (let i = a; i <= b; i++) TM += B[i].t;
  for (let i = b + 1; i < N; i++) TR += B[i].t;
  if (a > 0) setGroup(0, a - 1, [0, 0, TL], Math.PI);
  setGroup(b + 1, N - 1, [0, 0, 0], 0);
  const th = BOOK.theta;
  for (let k = 0; k < N - 1; k++) th[k] = 0;
  if (a <= b) {
    const w = (1 - Math.cos(phi)) / 2;
    setGroup(a, b, [0, 0, lerp(TR, TL + TM, w)], phi);
    const p = mv.phi;
    if (a - 1 >= 0) { th[a - 1] = 180 - p; gutterAdjust(a - 1, a, 180 - p); }
    th[b] = p; gutterAdjust(b, b + 1, p);
  } else if (a > 0 && a < N) {
    th[a - 1] = 180; gutterAdjust(a - 1, a, 180);
  }
}

/* ---- 見開きのページ座標系 ---- */
function spreadPages(k) {
  const F = BOOK.frames, L = F[k], R = F[k + 1];
  return {
    OL: L.back, dL: L.d, nL: vscl(L.n, -1),
    OR: R.front, dR: R.d, nR: R.n,
  };
}

/* ---- しかけの面（Face）をつくる ----
   Face: {art, O, S, V}  点 = O + s*S + v*V（s:横, v:上） */
const YAX = [0, 1, 0];
function pieceFaces(k, out, now) {
  const sp = BOOK.spreads[k];
  if (!sp) return;
  const th = BOOK.theta[k];
  if (th < 1.2) return;
  const pg = spreadPages(k);
  for (const pc of sp.pieces) {
    if (pc.type === 'v') {
      const ca = Math.cos(pc.alpha * D2R), sa = Math.sin(pc.alpha * D2R);
      const gL = [ca * YAX[0] + sa * pg.dL[0], ca + sa * pg.dL[1], sa * pg.dL[2]];
      const gR = [sa * pg.dR[0], ca + sa * pg.dR[1], sa * pg.dR[2]];
      let c = vcross(gL, gR);
      const cl = vlen(c);
      if (cl < 1e-5) continue;
      c = vscl(c, 1 / cl);
      const into = vadd(pg.nL, pg.nR);
      if (vdot(c, into) < 0) c = vscl(c, -1);
      const vL = vmad(pg.OL, YAX, pc.y0), vR = vmad(pg.OR, YAX, pc.y0);
      const O = vscl(vadd(vL, vR), 0.5);
      out.push({ art: pc.artL, O, S: vscl(gL, -1), V: c, pc, spread: k });
      out.push({ art: pc.artR, O, S: gR, V: c, pc, spread: k });
    } else {
      // フラップ：手前に伏せて寝ている紙が起き上がる
      const left = pc.x < 0;
      const Op = left ? pg.OL : pg.OR, dP = left ? pg.dL : pg.dR, nP = left ? pg.nL : pg.nR;
      const r = Math.abs(pc.x);
      const H = [Op[0] + dP[0] * r, Op[1] + pc.y, Op[2] + dP[2] * r];
      const Sx = left ? vscl(dP, -1) : dP;
      let rise = easeOut(smooth(pc.t0, pc.t1, th));
      let psi = rise * pc.lean;
      if (pc.wob) {
        const dt = now - pc.wob.t;
        if (dt > 0 && dt < 2.5) psi += pc.wob.a * Math.exp(-dt / 0.32) * Math.sin(dt * pc.wob.f * 6.283 + pc.wob.p) * rise;
      }
      psi *= D2R;
      const V = [-YAX[0] * Math.cos(psi) + nP[0] * Math.sin(psi), -Math.cos(psi) + nP[1] * Math.sin(psi), nP[2] * Math.sin(psi)];
      pc.psi = psi;
      out.push({ art: pc.art, O: H, S: Sx, V, pc, spread: k });
    }
  }
}

/* ---- 本の組み立て ---- */
function buildBook() {
  const W = BOOK.W, H = BOOK.H;
  const scenes = SCENES.map(fn => fn());
  const nSp = scenes.length;
  const N = nSp + 1;
  const COVER = { t: 0.034, w: W + 0.035, h: H + 0.04, cloth: true };
  const LEAF = { t: 0.068, w: W, h: H, cloth: false };
  const boards = [];
  for (let i = 0; i < N; i++) boards.push(Object.assign({}, (i === 0 || i === N - 1) ? COVER : LEAF));
  // 面のアート
  for (let i = 0; i < N; i++) {
    const b = boards[i];
    // 表（右ページ / 表紙）
    if (i === 0) b.front = coverArt(b).compile();
    else b.front = pageArt(scenes[i - 1].print, +1, b).compile();
    // 裏（左ページ / 裏表紙）
    if (i === N - 1) b.back = backCoverArt(b).compile();
    else b.back = pageArt(scenes[i].print, -1, b).compile();
  }
  BOOK.boards = boards;
  BOOK.spreads = scenes.map(sc => {
    const pieces = sc.pieces.map(p => {
      if (p.type === 'v') { p.artL = p.art.clipX(-1).compile(); p.artR = p.art.clipX(1).compile(); }
      else { p.art = p.art.compile(); p.lean = p.lean || 90; p.t0 = p.t0 || 96; p.t1 = p.t1 || 168; }
      return p;
    });
    return { pieces };
  });
  BOOK.frames = new Array(N);
  BOOK.theta = new Array(N - 1).fill(0);
  computeFrames();
}

// 見開き印刷（spread座標）を片側ページへ。表紙の内側は布の縁を残す
// ノドの陰の濃さ D(d) = 0.26·(1 − d/0.13)^3 を、幅の違う半透明の帯の重なりで近似する
const GUTTER = (() => {
  const n = 16, WMAX = 0.13, D = d => 0.26 * Math.pow(Math.max(0, 1 - d / WMAX), 3);
  const w = []; for (let i = 0; i < n; i++) w.push(WMAX * Math.pow((i + 1) / n, 1.7));
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = D(i ? w[i - 1] : 0) - D(w[i]);
    const h = Math.max(1, Math.round(a * 255)).toString(16).padStart(2, '0');
    out.push([w[i], '#000000' + h]);
  }
  return out;
})();
function pageArt(print, side, board) {
  const a = new Art();
  const half = print.clipRect(-1, -0.65, 1, 0.65).clipX(side);
  if (board.cloth) {
    const w = board.w, h = board.h;
    a.fill(PAL.cloth, side > 0 ? S.rect(0, -h / 2, w, h) : S.rect(-w, -h / 2, w, h));
  }
  a.L.push(...half.L);
  // ノドの陰（紙が背に向かって沈み込む）
  // 細い帯を重ねてなめらかな濃淡にする（1段あたりの濃さの差を小さくして段差を見せない）
  for (const [ww, c] of GUTTER) a.fill(c, side > 0 ? S.rect(0, -0.65, ww, 1.3) : S.rect(-ww, -0.65, ww, 1.3));
  return a;
}
