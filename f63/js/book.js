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
  ox0: 0,         // 本の置き場所（机の上での x のずれ）
  ox: 0,          // いまの背の位置（ox0 + 裏返しの分）
  rev: false,     // 本を裏返して「うしろから」読んでいる（さかさまの世界）
  Wc: 1.035,      // 表紙の幅
  half: 0,        // 途中で止めているときのぷるぷる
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
    if (!BOOK.rev && BOOK.split <= N - 2) mv = { from: BOOK.split, to: BOOK.split, phi: BOOK.peek };
    else if (BOOK.rev && BOOK.split >= 1) mv = { from: BOOK.split - 1, to: BOOK.split - 1, phi: 180 - BOOK.peek };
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
    if (b + 1 < N) { th[b] = p; gutterAdjust(b, b + 1, p); }
  } else if (a > 0 && a < N) {
    th[a - 1] = 180; gutterAdjust(a - 1, a, 180);
  }
  // 本の置き場所：まるごと裏返すときは本の真ん中を軸にその場でくるりと返る
  let ox = BOOK.ox0 + (BOOK.rev ? BOOK.Wc : 0);
  if (mv && mv.flip) ox = BOOK.ox0 + BOOK.Wc * (1 - Math.cos(mv.phi * D2R)) / 2;
  BOOK.ox = ox;
  if (ox) for (const f of BOOK.frames) { f.back = [f.back[0] + ox, f.back[1], f.back[2]]; f.front = [f.front[0] + ox, f.front[1], f.front[2]]; }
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
   Face: {art, O, S, V}  点 = O + s*S + v*V（s:横, v:上）
   しかけの状態（pc.st）で姿勢が変わる：やぶれ・かたむき・しわ・押しつぶし・ジャンプ・すべり・大きさ・さかさま */
const YAX = [0, 1, 0];
function rotSV(S, V, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [[S[0] * c + V[0] * s, S[1] * c + V[1] * s, S[2] * c + V[2] * s], [-S[0] * s + V[0] * c, -S[1] * s + V[1] * c, -S[2] * s + V[2] * c]];
}
function pieceFaces(k, out, now) {
  const sp = BOOK.spreads[k];
  if (!sp) return;
  const th = BOOK.theta[k];
  if (th < 1.2) return;
  const pg = spreadPages(k);
  const up = BOOK.rev;
  for (const pc of sp.pieces) {
    const st = pc.st;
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
      let O = vscl(vadd(vL, vR), 0.5), V = c;
      // たたいたときの小さなふるえ
      if (st.shake > 0) O = vmad(O, YAX, Math.sin(now * 40) * 0.004 * st.shake);
      if (up) { O = vmad(O, c, pc.top); V = vscl(c, -1); }
      const SL = vscl(gL, -1);
      pc.fr = { O, SL, SR: gR, V };
      const fl = { art: pc.artL, O, S: SL, V, pc, spread: k, flipN: up };
      const fr = { art: pc.artR, O, S: gR, V, pc, spread: k, flipN: up };
      if (pc.glowL && st.glow > 0.01) { fl.ex = [{ art: pc.glowL, alpha: st.glow * (0.8 + 0.2 * Math.sin(now * 2.2)) }]; fr.ex = [{ art: pc.glowR, alpha: st.glow * (0.8 + 0.2 * Math.sin(now * 2.2 + 1)) }]; }
      out.push(fl, fr);
      continue;
    }
    // フラップ：手前に伏せて寝ている紙が起き上がる
    const left = pc.x < 0;
    const Op = left ? pg.OL : pg.OR, dP = left ? pg.dL : pg.dR, nP = left ? pg.nL : pg.nR;
    const X = pc.x + (st.dx || 0), Y = pc.y + (st.dy || 0);
    const r = Math.max(0.07, left ? -X : X);
    let H = [Op[0] + dP[0] * r, Op[1] + Y, Op[2] + dP[2] * r];
    const Sx = left ? vscl(dP, -1) : dP;
    let rise = easeOut(smooth(pc.t0, pc.t1, th));
    if (pc.bonus) rise *= st.bonus || 0;
    if (st.stand > rise) rise = st.stand;
    if (rise <= 0.001 && pc.bonus) continue;
    let lean = pc.lean;
    if (st.crumple) lean += 22 * st.crumple;   // しわしわの紙はうしろへくたっと
    let psi = rise * lean, tilt = 0;
    if (st.crook) { psi += st.crook[0] * rise; tilt += st.crook[1] * rise; }
    if (st.tear) { psi = rise * (lean + 36) + Math.sin(now * 15 + pc.i) * 2.5 * rise; tilt += (st.tearTilt + Math.sin(now * 2.1 + pc.i) * 2) * rise; }
    if (st.press) psi *= 1 - st.press;
    if (st.dive) psi *= 1 - st.dive;
    // 途中で止めた本：起き上がりかけの紙が「立とうか、どうしようか」とぷるぷる
    if (BOOK.half > 0 && rise > 0.02 && rise < 0.98) psi += Math.sin(now * 9 + pc.i * 1.7) * 9 * BOOK.half * (1 - rise) * rise;
    if (pc.wob) {
      const dt = now - pc.wob.t;
      if (dt > 0 && dt < 2.5) psi += pc.wob.a * Math.exp(-dt / (pc.wob.tau || 0.32)) * Math.sin(dt * pc.wob.f * 6.283 + pc.wob.p) * Math.max(rise, 0.3);
    }
    if (st.rockA) tilt += st.rockA * Math.sin(now * 3.1 + pc.i);
    if (st.twirl > 0) tilt += st.twirl * 6.283 / D2R;
    psi *= D2R;
    let V = [-YAX[0] * Math.cos(psi) + nP[0] * Math.sin(psi), -Math.cos(psi) + nP[1] * Math.sin(psi), nP[2] * Math.sin(psi)];
    let S = Sx;
    pc.psi = psi;
    if (st.hop) H = vmad(H, nP, st.hop);
    if (tilt) {
      // 傾く側の下の角を軸に回す（紙が台紙にめりこまないように）
      const t = tilt * D2R, ps = tilt > 0 ? pc.bounds[0] : pc.bounds[2];
      const [S2, V2] = rotSV(S, V, t);
      H = vadd(vmad(H, S, ps), vscl(S2, -ps));
      S = S2; V = V2;
    }
    const sc = st.scale || 1, sq = st.squash === undefined ? 1 : st.squash;
    if (sc !== 1 || sq !== 1) { S = vscl(S, sc); V = vscl(V, sc * sq); }
    if (up) { H = vmad(H, V, pc.top); V = vscl(V, -1); }
    pc.fr = { O: H, S, V, nP, Sx, page: { Op, dP, left } };
    const art = (pc.alt && st.snow !== undefined && st.snow < 0.5) ? pc.alt : pc.art;
    const fc = { art, O: H, S, V, pc, spread: k, flipN: up };
    // 重ね絵（あかり・しわ・やぶれ・テープ）
    let ex = null;
    if (pc.lit && st.lit > 0.01) (ex = ex || []).push({ art: pc.lit, alpha: st.lit });
    if (st.crumple > 0.01 && pc.crArt) (ex = ex || []).push({ art: pc.crArt, alpha: Math.min(1, st.crumple * 1.2) });
    if (st.tear && pc.ripArt) (ex = ex || []).push({ art: pc.ripArt, alpha: 1 });
    if (st.tape && st.tape.length) for (const tp of st.tape) (ex = ex || []).push({ art: tp.art, alpha: 1 });
    fc.ex = ex;
    // 部品（風車の羽・雪だるまの頭）
    if (pc.parts) {
      const kids = [];
      const bl = pc.parts.blades;
      if (bl) {
        if (!st.off) {
          const [S2, V2] = rotSV(S, V, -(st.ang || 0));
          kids.push({ art: bl.art, O: vadd(vmad(H, S, bl.pivot[0]), vscl(V, bl.pivot[1])), S: S2, V: V2, pc, part: 'blades', flipN: up });
        } else {
          // 外れた羽は台紙の上にぺたんと落ちている（ofs: 0=落ちた位置 → 1=元の位置へ戻る途中）
          const f = st.back || 0;
          const land = [Op[0] + dP[0] * (r + 0.13), Op[1] + Y - 0.1, Op[2] + dP[2] * (r + 0.13)];
          const hub = vadd(vmad(H, S, bl.pivot[0]), vscl(V, bl.pivot[1]));
          let O2 = vadd(vscl(land, 1 - f), vscl(hub, f));
          O2 = vmad(O2, nP, 0.003 + Math.sin(f * Math.PI) * 0.12);
          const [Sa, Va] = rotSV(Sx, YAX, 0.6 + (st.ang || 0));
          const [Sb, Vb] = rotSV(S, V, -(st.ang || 0));
          const mix = (a, b) => vadd(vscl(a, 1 - f), vscl(b, f));
          out.push({ art: bl.art, O: O2, S: mix(Sa, Sb), V: mix(Va, Vb), pc, part: 'blades', spread: k });
        }
      }
      const hd = pc.parts.head;
      if (hd) {
        if (!st.headOff) kids.push({ art: hd.art, O: vadd(vmad(H, S, hd.pivot[0]), vscl(V, hd.pivot[1])), S, V, pc, part: 'head', flipN: up });
        else {
          // ころがった頭：台紙の上に立ってころころ
          const f = st.back || 0, d = st.roll || 0;
          const R0 = 0.042 * sc;
          const ground = vmad(vmad(H, Sx, d), nP, R0);
          const hub = vadd(vmad(H, S, hd.pivot[0]), vscl(V, hd.pivot[1]));
          let O2 = vadd(vscl(ground, 1 - f), vscl(hub, f));
          O2 = vmad(O2, nP, Math.sin(f * Math.PI) * 0.1);
          const [Sa, Va] = rotSV(vscl(Sx, sc), vscl(nP, sc), (1 - f) * (-d / R0));
          out.push({ art: hd.art, O: O2, S: Sa, V: Va, pc, part: 'head', spread: k });
        }
      }
      fc.kids = kids.length ? kids : null;
    }
    out.push(fc);
  }
}
// しかけの上の1点（世界座標）
function pcPoint(pc, s, v) {
  const f = pc.fr; if (!f) return null;
  if (pc.type === 'v') return vadd(vmad(f.O, s < 0 ? f.SL : f.SR, Math.abs(s)), vscl(f.V, v));
  return vadd(vmad(f.O, f.S, s), vscl(f.V, v));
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
  BOOK.spreads = scenes.map((sc, k) => {
    const pieces = sc.pieces.map((p, i) => {
      p.k = k; p.i = i; p.id = k + ':' + i;
      if (p.type === 'v') {
        p.artL = p.art.clipX(-1).compile(); p.artR = p.art.clipX(1).compile();
        p.top = Math.max(p.artL.bounds[3], p.artR.bounds[3]);
        p.bounds = [p.artL.bounds[0], 0, p.artR.bounds[2], p.top];
        if (p.glow) { p.glowL = p.glow.clipX(-1).compile(); p.glowR = p.glow.clipX(1).compile(); }
      } else {
        p.outl = p.art.O;
        p.art = p.art.compile(); p.lean = p.lean || 90; p.t0 = p.t0 || 96; p.t1 = p.t1 || 168;
        p.bounds = p.art.bounds.slice(); p.top = p.bounds[3];
        if (p.alt) p.alt = p.alt.compile();
        if (p.lit) p.lit = p.lit.compile();
        if (p.parts) for (const n in p.parts) p.parts[n].art = p.parts[n].art.compile();
      }
      p.st = {};
      return p;
    });
    return { pieces, k };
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
