// f54 藍染め — 絞り（糸でくくった所に藍が入らず、白く模様が残る）
//
// くくり方（操作）と模様
//   ring    … 布をタップ：くくった所が白い輪になる。同じ所をもう一度タップで巻き数が増え、輪が二重・三重に
//   band    … 布を横・ななめになぞる：ひだを寄せて帯にくくる → しま模様
//   spiral  … 布の上でぐるぐる：ねじってくくる → うずまき
//   crumple … 長押し：くしゃっとまとめてくくる → くもの巣のような白い筋（押す長さで大きく）
//   ball    … とても長く押す：布ごとぎゅっとしぼって変な形（キャンディ）に → 大きなお日さま模様
//
// 染料の考え方：くくった所は、くくったまま浸した分だけ藍が入らない（漬けすぎるとしみ込む＝模様が消える）。
// 布の各頂点の藍（cloth.I/L）は「くくっていない所」の値で、模様の所は (1 - r) 倍の色を重ね描きする。
//   r = 1 - (くくった所が受け取った藍) / (まわりが受け取った藍)
'use strict';
(function (F) {
  const S = F.Shibori = {};
  const K = 12; // cloth の布目テクスチャの拡大率と同じ

  const sstep = (a, b, x) => { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
  const ASP = 0.9; // 布の横/縦（1.26/1.40）。模様の円が円に見えるよう横を縮めて測る

  // 画面の点 → 布の (u,v)。いちばん近い頂点のまわりの四角で逆算
  S.uvAt = function (cl, x, y) {
    const nx = cl.nx, ny = cl.ny, sx = cl.sx, sy = cl.sy;
    let best = -1, bd = 1e18;
    for (let i = 0; i < cl.n; i++) { const dx = sx[i] - x, dy = sy[i] - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
    const bi = best % nx, bj = (best - bi) / nx;
    let ru = bi / (nx - 1), rv = bj / (ny - 1);
    for (const [di, dj] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
      const i = bi + di, j = bj + dj;
      if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) continue;
      const a = j * nx + i, b = a + 1, d = a + nx;
      const e1x = sx[b] - sx[a], e1y = sy[b] - sy[a], e2x = sx[d] - sx[a], e2y = sy[d] - sy[a];
      const det = e1x * e2y - e1y * e2x; if (Math.abs(det) < 1e-6) continue;
      const px = x - sx[a], py = y - sy[a];
      const s = (px * e2y - py * e2x) / det, t = (e1x * py - e1y * px) / det;
      if (s > -0.15 && s < 1.15 && t > -0.15 && t < 1.15) { ru = (i + F.clamp(s, 0, 1)) / (nx - 1); rv = (j + F.clamp(t, 0, 1)) / (ny - 1); break; }
    }
    // 画面上で布の網目ひとつ分の大きさ（当たり判定の目安）
    const nb = bi < nx - 1 ? best + 1 : best - 1;
    const cell = Math.hypot(sx[nb] - sx[best], sy[nb] - sy[best]);
    return { u: ru, v: rv, d: Math.sqrt(bd), k: best, cell };
  };

  class Binder {
    constructor(cloth) {
      this.c = cloth; this.list = []; this.ver = 1; this.levels = []; this.levVer = 0; this.nextId = 1;
      this.parts = []; // ほどいた糸が飛ぶ
      this.sparks = [];
      const nx = cloth.nx, ny = cloth.ny;
      this.BW = nx * K; this.BH = ny * K;
      this.tc = F.canvas(nx, ny); this.tcx = this.tc.getContext('2d');
      this.img = this.tcx.createImageData(nx, ny);
      this.tmp = F.canvas(this.BW, this.BH); this.tmx = this.tmp.getContext('2d');
      this.tmx.imageSmoothingEnabled = true;
      this.pool = [];
      cloth.bindFn = (p, im) => this.apply(p, im);
      cloth.overlayFn = (bcx, cl, flat) => this.overlay(bcx, cl, flat);
    }

    reset() { for (const b of this.list) this._free(b); this.list.length = 0; this.parts.length = 0; this.sparks.length = 0; this.ver++; }
    _free(b) { if (b.mask) { this.pool.push(b.mask); b.mask = null; } }

    tied() { let n = 0; for (const b of this.list) if (b.state === 'tied') n++; return n; }
    has(kind) { for (const b of this.list) if (b.kind === kind) return true; return false; }

    // ---------------------------------------------------------------- くくる
    add(kind, o) {
      const b = {
        id: this.nextId++, kind, u: o.u, v: o.v, r: o.r || 0.08, wraps: o.wraps || 1,
        ang: o.ang || 0, dir: o.dir || 1, seed: o.seed != null ? o.seed : Math.random() * 100,
        state: 'tied', t: 0, s: 0, dipped: 0, tot: 0, got: 0, pre: 0, lastProt: 0, reveal: 0, growing: !!o.growing,
        mask: null, members: null, offs: null,
      };
      this._members(b);
      if (!b.growing) { this._mask(b); this._pre(b); }
      this.list.push(b);
      this.ver++;
      return b;
    }

    // 巻き数を増やす（染める前だけ）
    addWrap(b) {
      b.wraps++; b.r *= 1.3; b.s = Math.max(0.3, b.s - 0.4);
      this._members(b); this._mask(b); this._pre(b); this.ver++;
    }
    grow(b, r) { b.r = r; this._members(b); }
    finish(b) { b.growing = false; this._mask(b); this._pre(b); this.ver++; }
    // くくる前にもう染まっていた分（染めてからくくると、そこはその色のまま残る＝ふたいろ）
    _pre(b) {
      if (b.tot > 0.02) return;
      const c = this.c; let s = 0, n = 0;
      for (let m = 0; m < b.members.length; m++) { const i = b.members[m], w = b.wts[m]; s += (c.I[i] + c.L[i]) * w; n += w; }
      b.pre = n ? s / n : 0;
    }
    remove(b) { const i = this.list.indexOf(b); if (i >= 0) this.list.splice(i, 1); this._free(b); this.ver++; }

    // ほどく：糸が飛んで、模様があらわれる
    untie(b, X, Y, rs) {
      b.state = 'open'; b.reveal = 0; this.ver++;
      const col = this._threadCol(b);
      const n = b.kind === 'band' || b.kind === 'ball' ? 7 : 4;
      for (let k = 0; k < n; k++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
        const sp = (120 + Math.random() * 160) * (rs > 20 ? 1 : 0.8);
        this.parts.push({ x: X + (Math.random() - 0.5) * rs, y: Y + (Math.random() - 0.5) * rs * 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14, s: Math.max(8, rs * (0.5 + Math.random() * 0.4)), age: 0, life: 1.1 + Math.random() * 0.4, col });
      }
      if (b.tot > 0.02) for (let k = 0; k < 6; k++) this.sparks.push({ x: X + (Math.random() - 0.5) * rs * 2, y: Y + (Math.random() - 0.5) * rs * 2, age: -k * 0.06, life: 0.7, s: 6 + Math.random() * 8 });
      // 布がふわっと開く
      const c = this.c, p = c.p, o = c.o;
      if (b.members) for (let m = 0; m < b.members.length; m++) {
        const i = b.members[m]; if (c.im[i] === 0) continue;
        o[i * 3 + 2] += c.h * 0.006 * b.wts[m];
      }
    }

    // 頂点の選び方と、くくったときに引き寄せる先（布の上の元の位置からの相対）
    _members(b) {
      const c = this.c, nx = c.nx, ny = c.ny, ids = [], wts = [], ox = [], oy = [], oz = [];
      const rnd = F.rng((b.seed * 1000) | 0);
      // 中心の頂点
      const ci = Math.round(F.clamp(b.u, 0, 1) * (nx - 1)), cj = Math.max(1, Math.round(F.clamp(b.v, 0, 1) * (ny - 1)));
      b.center = cj * nx + ci;
      const u0 = ci / (nx - 1), v0 = cj / (ny - 1);
      if (b.kind === 'ball') {
        const vN = 0.42; b.v = vN; b.u = 0.5;
        const nj = Math.round(vN * (ny - 1)); b.center = nj * nx + Math.round((nx - 1) / 2);
        for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) {
          const u = i / (nx - 1), v = j / (ny - 1);
          let s, w, z = 0;
          if (v <= vN) { const t = v / vN; s = 1 - 0.9 * t * t * (3 - 2 * t); w = 0.35 + 0.65 * t; z = -Math.sin(Math.PI * t) * Math.cos(Math.PI * (u - 0.5)) * 0.16; }
          else { const t = (v - vN) / 0.3; s = 0.1 + 0.55 * Math.min(1, t); w = Math.max(0, 1 - t * 0.9); z = 0; }
          if (Math.abs(v - vN) < 0.05) { s = 0.08; w = 1; }
          if (w <= 0.02) continue;
          ids.push(j * nx + i); wts.push(w);
          ox.push((u - 0.5) * s); oy.push(v - vN); oz.push(z);
        }
      } else if (b.kind === 'band') {
        const ca = Math.cos(b.ang), sa = Math.sin(b.ang), hw = b.r;
        for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) {
          const u = i / (nx - 1), v = j / (ny - 1);
          const dx = (u - u0) * ASP, dy = v - v0;
          const t = dx * ca + dy * sa, sp = -dx * sa + dy * ca;
          const q = Math.abs(sp) / (hw * 1.9);
          if (q > 1) continue;
          const w = 1 - q * q;
          // ひだを寄せる：横（帯と直角）はほぼ0へ、帯の向きには少し縮める
          const tt = t * 0.9, ss = sp * 0.3;
          ids.push(j * nx + i); wts.push(w);
          ox.push((tt * ca - ss * sa) / ASP); oy.push(tt * sa + ss * ca); oz.push(-(sp > 0 ? 1 : -1) * Math.min(0.04, Math.abs(sp) * 0.4));
        }
      } else {
        const R = b.r * (b.kind === 'ring' ? 1.25 : 1.05);
        for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) {
          const u = i / (nx - 1), v = j / (ny - 1);
          const dx = (u - u0) * ASP, dy = v - v0, d = Math.hypot(dx, dy), q = d / R;
          if (q > 1 && !(i === ci && j === cj)) continue;
          const w = Math.max(0.15, 1 - q * q);
          let tx = dx, ty = dy, tz = 0;
          if (b.kind === 'ring') {
            const sh = 0.5 + 0.35 * q; tx *= sh; ty *= sh; tz = -(1 - q) * (1 - q) * R * (0.5 + 0.12 * b.wraps);
          } else if (b.kind === 'spiral') {
            const a = b.dir * 1.3 * (1 - q), sh = 0.62 + 0.3 * q, ca = Math.cos(a), sa = Math.sin(a);
            tx = (dx * ca - dy * sa) * sh; ty = (dx * sa + dy * ca) * sh; tz = -(1 - q) * R * 0.3;
          } else { // crumple
            const sh = 0.55 + 0.3 * q;
            tx = dx * sh + (rnd() - 0.5) * R * 0.18; ty = dy * sh + (rnd() - 0.5) * R * 0.18; tz = -(rnd() * 0.8 + 0.2) * R * 0.35 * (1 - q * 0.6);
          }
          ids.push(j * nx + i); wts.push(w);
          ox.push(tx / ASP); oy.push(ty); oz.push(tz);
        }
      }
      b.members = Int32Array.from(ids); b.wts = Float32Array.from(wts);
      b.ox = Float32Array.from(ox); b.oy = Float32Array.from(oy); b.oz = Float32Array.from(oz);
    }

    // 布の物理に加える：くくった所を、中心の頂点から見た決まった位置へ引き寄せる
    apply(p, im) {
      const c = this.c, W = c.w * c.gather, H = c.h, o = c.o;
      for (const b of this.list) {
        if (b.state !== 'tied' || b.s <= 0) continue;
        const cc = b.center * 3, Cx = p[cc], Cy = p[cc + 1], Cz = p[cc + 2];
        const k = (b.kind === 'ball' ? 0.16 : b.kind === 'band' ? 0.1 : 0.12) * b.s;
        const mem = b.members, wts = b.wts, ox = b.ox, oy = b.oy, oz = b.oz;
        for (let m = 0; m < mem.length; m++) {
          const i = mem[m]; if (im[i] === 0 || i === b.center) continue;
          const q = i * 3, f = k * wts[m];
          // 引き寄せた分は前の位置も一緒に動かす（速さを生まない＝布が暴れない）
          const ex = (Cx + ox[m] * W - p[q]) * f, ey = (Cy + oy[m] * H - p[q + 1]) * f, ez = (Cz + oz[m] * H - p[q + 2]) * f;
          p[q] += ex; p[q + 1] += ey; p[q + 2] += ez;
          o[q] += ex * 0.92; o[q + 1] += ey * 0.92; o[q + 2] += ez * 0.92;
        }
      }
    }

    // ---------------------------------------------------------------- 模様の形（白く残る度合い 0..1）
    _mask(b) {
      const c = this.c, nx = c.nx, ny = c.ny, BW = this.BW, BH = this.BH;
      let cv = b.mask || this.pool.pop();
      if (!cv) cv = F.canvas(BW, BH);
      const x = cv.getContext('2d');
      x.clearRect(0, 0, BW, BH);
      const im = x.createImageData(BW, BH), d = im.data;
      const s = b.seed, u0 = b.u, v0 = b.v;
      // 影響する範囲（テクセル）
      let rr = b.kind === 'band' || b.kind === 'ball' ? 9 : b.r * 1.35;
      const tx0 = b.kind === 'band' || b.kind === 'ball' ? 0 : Math.max(0, Math.floor(((u0 - rr / ASP) * (nx - 1) + 0.5) * K));
      const tx1 = b.kind === 'band' || b.kind === 'ball' ? BW : Math.min(BW, Math.ceil(((u0 + rr / ASP) * (nx - 1) + 0.5) * K));
      const ty0 = b.kind === 'band' || b.kind === 'ball' ? 0 : Math.max(0, Math.floor(((v0 - rr) * (ny - 1) + 0.5) * K));
      const ty1 = b.kind === 'band' || b.kind === 'ball' ? BH : Math.min(BH, Math.ceil(((v0 + rr) * (ny - 1) + 0.5) * K));
      const ca = Math.cos(b.ang), sa = Math.sin(b.ang);
      for (let ty = ty0; ty < ty1; ty++) {
        const v = ((ty + 0.5) / K - 0.5) / (ny - 1);
        for (let tx = tx0; tx < tx1; tx++) {
          const u = ((tx + 0.5) / K - 0.5) / (nx - 1);
          const dx = (u - u0) * ASP, dy = v - v0;
          let a = 0;
          if (b.kind === 'ring') {
            const R = b.r, rho = Math.hypot(dx, dy) / R, th = Math.atan2(dy, dx);
            if (rho < 1.3) {
              const N = 18 + b.wraps * 5;
              const cr = 0.5 + 0.5 * Math.sin(th * N + 2.5 * F.noise2(th * 3 + s, s));
              const edge = 1 + 0.2 * (cr - 0.5) + 0.12 * (F.noise2(th * 5 + s * 2, 3) - 0.5);
              a = sstep(edge, edge * 0.6, rho) * sstep(0.06, 0.2, rho);
              for (let k2 = 1; k2 < b.wraps; k2++) {
                const rk = 0.15 + 0.85 * k2 / b.wraps, ln = Math.exp(-Math.pow((rho - rk) / 0.05, 2));
                a *= 1 - 0.85 * ln * (0.7 + 0.3 * cr);
              }
              a *= 1 - 0.4 * Math.pow(cr, 10) * sstep(0.25, 0.7, rho);
            }
          } else if (b.kind === 'band') {
            const t = dx * ca + dy * sa, sp = -dx * sa + dy * ca, w = b.r;
            const edge = w * (1 + 0.55 * (F.fbm(t * 28 + s, s * 0.3, 3) - 0.5) * 2);
            a = sstep(edge, edge * 0.45, Math.abs(sp));
            const cr = Math.pow(0.5 + 0.5 * Math.sin(t * 95 + 5 * F.noise2(t * 12 + s, 1.7)), 7);
            a *= 1 - 0.55 * cr * sstep(0.15 * w, 0.9 * w, Math.abs(sp));
            a *= 1 - 0.75 * Math.exp(-Math.pow(sp / (w * 0.1), 2));
          } else if (b.kind === 'spiral') {
            const R = b.r, rho = Math.hypot(dx, dy) / R, th = Math.atan2(dy, dx);
            if (rho < 1.25) {
              const ph = th * 3 + b.dir * rho * 6.9 + 0.7 * (F.noise2(rho * 4 + s, th + s) - 0.5);
              const arm = 0.5 + 0.5 * Math.cos(ph);
              a = sstep(0.5, 0.78, arm);
              a *= sstep(1.02, 0.78, rho + 0.12 * (F.noise2(th * 4 + s, 7) - 0.5));
              a *= sstep(0.03, 0.12, rho);
              a *= 1 - 0.35 * Math.pow(0.5 + 0.5 * Math.sin(th * 44 + rho * 9), 10);
            }
          } else if (b.kind === 'crumple') {
            const R = b.r, rho = Math.hypot(dx, dy) / R;
            if (rho < 1.35) {
              const f = 7 / Math.max(0.12, R) * 0.32;
              const n1 = F.fbm(dx * f * 4 + s, dy * f * 4 - s, 4);
              const ridge = 1 - Math.abs(2 * n1 - 1);
              const n2 = F.fbm(dx * f * 9 - s, dy * f * 9 + s * 0.5, 3);
              const ridge2 = 1 - Math.abs(2 * n2 - 1);
              const fall = sstep(1.05, 0.55, rho + 0.3 * (F.noise2(dx * 9 + s, dy * 9) - 0.5));
              a = Math.max(sstep(0.8, 0.95, ridge), 0.8 * sstep(0.86, 0.97, ridge2), 0.22 * sstep(0.55, 0.75, n2)) * fall;
            }
          } else if (b.kind === 'ball') {
            const ddx = (u - 0.5) * ASP, ddy = v - 0.52, rho = Math.hypot(ddx, ddy) / 0.62, th = Math.atan2(ddy, ddx);
            const ray = 0.5 + 0.5 * Math.cos(th * 16 + 1.6 * F.noise2(th * 2 + s, rho * 2));
            a = sstep(0.55, 0.85, ray) * sstep(1.25, 0.32, rho);
            a = Math.max(a, sstep(0.22, 0.13, rho));
            a *= 1 - 0.85 * Math.exp(-Math.pow((rho - 0.3) / 0.035, 2));
            a *= 1 - 0.7 * Math.exp(-Math.pow((rho - 0.8) / 0.03, 2)) * sstep(0.3, 0.6, ray);
          }
          if (a > 0.004) {
            const o = (ty * BW + tx) * 4;
            d[o] = 255; d[o + 1] = 255; d[o + 2] = 255; d[o + 3] = a > 1 ? 255 : (a * 255) | 0;
          }
        }
      }
      x.putImageData(im, 0, 0);
      b.mask = cv;
    }

    // ---------------------------------------------------------------- 染めの記録
    // info: {soakT, momi, dropped}
    leakOf(b, info) {
      let lk = { ring: 0.03, band: 0.07, spiral: 0.08, crumple: 0.2, ball: 0.1 }[b.kind] || 0.05;
      if (b.kind === 'ring') lk /= b.wraps;
      const os = F.clamp((info.soakT - 6) / 5, 0, 1); // 漬けすぎ：くくった所にもしみ込む
      lk += os * 0.9 * (1 - 0.12 * (b.wraps - 1));
      lk += Math.max(0, (info.momi || 0) - 8) * 0.03; // もみすぎ
      if (info.dropped) lk += 0.25;
      return F.clamp(lk, 0, 0.97);
    }
    onDipEnd(info) {
      const c = this.c, U = c.U;
      for (const b of this.list) {
        if (b.growing) continue;
        let s = 0, n = 0;
        for (let m = 0; m < b.members.length; m++) { const w = b.wts[m]; s += U[b.members[m]] * w; n += w; }
        const amt = n ? s / n : 0;
        if (amt < 0.02) { if (b.state !== 'tied') b.lastProt = 0; continue; }
        b.tot += amt;
        if (b.state === 'tied') { const lk = this.leakOf(b, info); b.got += amt * lk; b.lastProt = 1 - lk; b.dipped++; }
        else { b.got += amt; b.lastProt = 0; }
      }
      this.ver++;
    }
    onRinse(u0, v0, rad, amt) {
      for (const b of this.list) {
        const du = (b.u - u0) / rad, dv = (b.v - v0) / rad * (b.v > v0 ? 0.45 : 1);
        let f = b.kind === 'band' || b.kind === 'ball' ? amt * 0.6 : Math.max(0, 1 - du * du - dv * dv) * amt;
        if (f <= 0) continue;
        b.got *= 1 - f * 0.32; b.tot *= 1 - f * 0.2; b.pre *= 1 - f * 0.2;
        b.lastProt = b.lastProt + (1 - b.lastProt) * f * 0.6;
      }
      this.ver++;
    }
    contrast(b) { return b.tot > 0.02 ? F.clamp(1 - (b.pre + b.got) / (b.pre + b.tot), 0, 1) : 0; }

    // ---------------------------------------------------------------- 重ね描き
    _levels() {
      let anim = false;
      for (const b of this.list) if (b.state === 'open' && b.reveal < 1) anim = true;
      if (!anim && this.levVer === this.ver) return;
      this.levVer = this.ver;
      for (const lv of this.levels) this.pool.push(lv.mask);
      this.levels.length = 0;
      const BW = this.BW, BH = this.BH;
      for (const b of this.list) {
        if (b.state !== 'open' || b.reveal <= 0 || !b.mask) continue;
        const r = this.contrast(b), rl = b.lastProt;
        if (r < 0.02 && rl < 0.02) continue;
        let lv = null;
        for (const l of this.levels) if (Math.abs(l.r - r) < 0.05 && Math.abs(l.rl - rl) < 0.1) { lv = l; break; }
        if (!lv) {
          if (this.levels.length >= 5) { // 多すぎるときは一番近い段にまとめる
            let bd = 9; for (const l of this.levels) { const dd = Math.abs(l.r - r) + Math.abs(l.rl - rl) * 0.5; if (dd < bd) { bd = dd; lv = l; } }
          } else {
            let m = this.pool.pop(); if (!m) m = F.canvas(BW, BH);
            const mx = m.getContext('2d'); mx.globalAlpha = 1; mx.clearRect(0, 0, BW, BH);
            lv = { r, rl, mask: m, mx };
            this.levels.push(lv);
          }
        }
        lv.mx.globalAlpha = F.smooth(b.reveal);
        lv.mx.drawImage(b.mask, 0, 0);
        lv.mx.globalAlpha = 1;
      }
    }

    overlay(bcx, cl, flat) {
      this._levels();
      if (!this.levels.length) return;
      const BW = this.BW, BH = this.BH, t = this.tmx;
      for (const lv of this.levels) {
        cl.shade(1 - lv.r, 1 - lv.rl, this.img.data, flat);
        this.tcx.putImageData(this.img, 0, 0);
        t.globalCompositeOperation = 'copy';
        t.drawImage(this.tc, 0, 0, BW, BH);
        t.globalCompositeOperation = 'destination-in';
        t.drawImage(lv.mask, 0, 0);
        t.globalCompositeOperation = 'source-over';
        bcx.drawImage(this.tmp, 0, 0);
      }
    }

    // ---------------------------------------------------------------- 時間
    update(dt) {
      for (const b of this.list) {
        b.t += dt;
        if (b.state === 'tied') b.s = Math.min(1, b.s + dt * 2.2);
        else if (b.reveal < 1) b.reveal = Math.min(1, b.reveal + dt / 0.8);
      }
      for (let i = this.parts.length - 1; i >= 0; i--) {
        const q = this.parts[i]; q.age += dt;
        q.vy += 520 * dt; q.vx *= Math.exp(-dt * 1.2); q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt;
        if (q.age > q.life) this.parts.splice(i, 1);
      }
      for (let i = this.sparks.length - 1; i >= 0; i--) { const q = this.sparks[i]; q.age += dt; if (q.age > q.life) this.sparks.splice(i, 1); }
    }

    // ---------------------------------------------------------------- 画面の位置・当たり判定
    _screen(b) {
      const c = this.c, k = b.center, nx = c.nx;
      const j = (k - (k % nx)) / nx, k2 = j < c.ny - 1 ? k + nx : k - nx;
      const cell = Math.hypot(c.sx[k2] - c.sx[k], c.sy[k2] - c.sy[k]) || 1;
      return { x: c.sx[k], y: c.sy[k], rs: Math.max(10, b.r * (c.ny - 1) * cell), cell };
    }
    // 帯の糸が通る画面上の点（左右の端から端まで）
    _bandPts(b) {
      const c = this.c, nx = c.nx, ny = c.ny, pts = [];
      const ca = Math.cos(b.ang), sa = Math.sin(b.ang);
      for (let s = -1.2; s <= 1.2001; s += 0.1) {
        const u = b.u + s * ca / ASP, v = b.v + s * sa;
        if (u < 0 || u > 1 || v < 0.02 || v > 1) continue;
        const fi = u * (nx - 1), fj = v * (ny - 1);
        const i = Math.min(nx - 2, Math.floor(fi)), j = Math.min(ny - 2, Math.floor(fj)), a = fi - i, e = fj - j;
        const k = j * nx + i;
        const X = (c.sx[k] * (1 - a) + c.sx[k + 1] * a) * (1 - e) + (c.sx[k + nx] * (1 - a) + c.sx[k + nx + 1] * a) * e;
        const Y = (c.sy[k] * (1 - a) + c.sy[k + 1] * a) * (1 - e) + (c.sy[k + nx] * (1 - a) + c.sy[k + nx + 1] * a) * e;
        pts.push(X, Y);
      }
      return pts;
    }
    hit(x, y, onlyTied) {
      let best = null, bd = 1e9;
      for (const b of this.list) {
        if (b.growing || (onlyTied && b.state !== 'tied') || b.state !== 'tied') continue;
        const P = this._screen(b);
        let d;
        if (b.kind === 'band') {
          const pts = this._bandPts(b); d = 1e9;
          for (let i = 0; i < pts.length; i += 2) d = Math.min(d, Math.hypot(pts[i] - x, pts[i + 1] - y));
          d -= 10;
        } else d = Math.hypot(P.x - x, P.y - y) - Math.max(34, P.rs * (b.kind === 'ring' ? 0.8 : 0.6));
        if (d < bd) { bd = d; best = b; }
      }
      return bd < 8 ? best : null;
    }
    screenOf(b) { return this._screen(b); }

    _threadCol(b) {
      const k = Math.min(1, b.dipped / 2);
      return [F.lerp(241, 52, Math.min(1, b.dipped) * 0.75 + k * 0.25), F.lerp(233, 70, Math.min(1, b.dipped) * 0.75 + k * 0.25), F.lerp(212, 118, Math.min(1, b.dipped) * 0.75 + k * 0.25)];
    }

    // くくった所の糸（布の上に描く）。中心が液面（世界の高さ surfY）より下なら描かない
    drawKnobs(ctx, surfY, time) {
      for (const b of this.list) {
        if (b.state !== 'tied' || b.growing) continue;
        if (surfY != null && this.c.p[b.center * 3 + 1] > surfY - this.c.h * 0.06) continue;
        const P = this._screen(b);
        const tc = this._threadCol(b), col = F.rgb(tc[0], tc[1], tc[2]), dark = F.rgba(tc[0] * 0.45, tc[1] * 0.45, tc[2] * 0.45, 0.9);
        const pop = Math.min(1, b.t * 4), s = (0.6 + 0.4 * F.easeOut(pop)) * (1 + 0.15 * Math.sin(Math.min(1, b.t * 3) * Math.PI));
        ctx.lineCap = 'round';
        if (b.kind === 'band') {
          const pts = this._bandPts(b);
          if (pts.length < 4) continue;
          const lw = Math.max(2.5, P.cell * 0.16);
          ctx.strokeStyle = dark; ctx.lineWidth = lw + 2;
          ctx.beginPath(); for (let i = 0; i < pts.length; i += 2) { if (!i) ctx.moveTo(pts[i], pts[i + 1]); else ctx.lineTo(pts[i], pts[i + 1]); } ctx.stroke();
          ctx.strokeStyle = col; ctx.lineWidth = lw;
          ctx.stroke();
          // 巻いた糸の目
          ctx.lineWidth = Math.max(1.5, lw * 0.5);
          for (let i = 2; i < pts.length - 2; i += 4) {
            const dx = pts[i + 2] - pts[i - 2], dy = pts[i + 3] - pts[i - 1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, h = lw * 1.3;
            ctx.strokeStyle = dark; ctx.beginPath(); ctx.moveTo(pts[i] - nx * h, pts[i + 1] - ny * h); ctx.lineTo(pts[i] + nx * h, pts[i + 1] + ny * h); ctx.stroke();
          }
          continue;
        }
        let rs = P.rs * s;
        if (b.kind === 'ball') {
          // 首のところにリボン
          const R = Math.max(14, P.cell * 1.6) * s;
          const X = P.x, Y = P.y;
          ctx.fillStyle = col; ctx.strokeStyle = dark; ctx.lineWidth = 2;
          for (const sd of [-1, 1]) {
            ctx.beginPath(); ctx.moveTo(X, Y);
            ctx.bezierCurveTo(X + sd * R * 1.6, Y - R * 1.1, X + sd * R * 1.9, Y + R * 0.9, X, Y);
            ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(X + sd * R * 0.2, Y + R * 0.2);
            ctx.quadraticCurveTo(X + sd * R * 0.6, Y + R * 1.2, X + sd * R * 0.9, Y + R * 1.9 + Math.sin(time * 3 + sd) * R * 0.1);
            ctx.lineWidth = R * 0.32; ctx.strokeStyle = dark; ctx.stroke(); ctx.lineWidth = R * 0.22; ctx.strokeStyle = col; ctx.stroke();
            ctx.lineWidth = 2; ctx.strokeStyle = dark;
          }
          ctx.beginPath(); ctx.arc(X, Y, R * 0.32, 0, 6.283); ctx.fillStyle = col; ctx.fill(); ctx.stroke();
          continue;
        }
        // つまんでくくった布のふくらみ（布の色で、上が明るく下に影）
        const kr = Math.min(P.cell * (b.kind === 'ring' ? 1.0 + 0.25 * b.wraps : 1.5), b.kind === 'ring' ? rs * (0.34 + 0.06 * b.wraps) : rs * 0.5);
        const ck = b.center, cr = this.c.cr[ck] * 255, cg = this.c.cg[ck] * 255, cb = this.c.cb[ck] * 255;
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        ctx.beginPath(); ctx.ellipse(P.x + kr * 0.15, P.y + kr * 0.55, kr * 1.05, kr * 0.5, 0, 0, 6.283); ctx.fill();
        let g = ctx.createRadialGradient(P.x - kr * 0.35, P.y - kr * 0.55, kr * 0.1, P.x, P.y - kr * 0.1, kr * 1.15);
        g.addColorStop(0, F.rgb(Math.min(255, cr * 1.18 + 14), Math.min(255, cg * 1.18 + 14), Math.min(255, cb * 1.18 + 14)));
        g.addColorStop(0.7, F.rgb(cr * 0.95, cg * 0.95, cb * 0.95)); g.addColorStop(1, F.rgb(cr * 0.7, cg * 0.7, cb * 0.7));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(P.x - kr * 0.95, P.y + kr * 0.35);
        ctx.bezierCurveTo(P.x - kr * 1.05, P.y - kr * 0.6, P.x - kr * 0.35, P.y - kr * 1.25, P.x + kr * 0.05, P.y - kr * 1.2);
        ctx.bezierCurveTo(P.x + kr * 0.55, P.y - kr * 1.1, P.x + kr * 1.05, P.y - kr * 0.5, P.x + kr * 0.95, P.y + kr * 0.35);
        ctx.quadraticCurveTo(P.x, P.y + kr * 0.6, P.x - kr * 0.95, P.y + kr * 0.35);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 1; ctx.stroke();
        // ひだ
        ctx.strokeStyle = 'rgba(0,0,0,0.10)';
        ctx.beginPath(); ctx.moveTo(P.x - kr * 0.3, P.y + kr * 0.3); ctx.quadraticCurveTo(P.x - kr * 0.2, P.y - kr * 0.5, P.x, P.y - kr * 1.0); ctx.moveTo(P.x + kr * 0.35, P.y + kr * 0.3); ctx.quadraticCurveTo(P.x + kr * 0.3, P.y - kr * 0.4, P.x + kr * 0.1, P.y - kr * 1.0); ctx.stroke();
        const lw = Math.max(2, kr * 0.16);
        if (b.kind === 'ring' || b.kind === 'crumple') {
          const n = b.kind === 'ring' ? b.wraps : 2;
          for (let k = 0; k < n; k++) {
            const yy = P.y + (k - (n - 1) / 2) * lw * 1.6 + kr * 0.15, hw = kr * (0.95 - 0.08 * Math.abs(k - (n - 1) / 2));
            ctx.strokeStyle = dark; ctx.lineWidth = lw + 2;
            ctx.beginPath(); ctx.ellipse(P.x, yy, hw, hw * 0.28, 0, 0.15, Math.PI - 0.15); ctx.stroke();
            ctx.strokeStyle = col; ctx.lineWidth = lw;
            ctx.beginPath(); ctx.ellipse(P.x, yy, hw, hw * 0.28, 0, 0.15, Math.PI - 0.15); ctx.stroke();
          }
          if (b.kind === 'crumple') {
            ctx.strokeStyle = col; ctx.lineWidth = lw;
            ctx.beginPath(); ctx.moveTo(P.x - kr * 0.6, P.y - kr * 0.7); ctx.lineTo(P.x + kr * 0.5, P.y + kr * 0.8); ctx.stroke();
          }
          // 結び目のしっぽ
          ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.5, lw * 0.7);
          ctx.beginPath(); ctx.moveTo(P.x + kr * 0.8, P.y + kr * 0.3); ctx.quadraticCurveTo(P.x + kr * 1.2, P.y + kr * 0.5, P.x + kr * 1.25, P.y + kr * 0.95); ctx.stroke();
        } else if (b.kind === 'spiral') {
          ctx.strokeStyle = dark; ctx.lineWidth = lw + 2;
          for (const a of [0.6, 2.2]) { ctx.beginPath(); ctx.moveTo(P.x - Math.cos(a) * kr, P.y - Math.sin(a) * kr); ctx.lineTo(P.x + Math.cos(a) * kr, P.y + Math.sin(a) * kr); ctx.stroke(); }
          ctx.strokeStyle = col; ctx.lineWidth = lw;
          for (const a of [0.6, 2.2]) { ctx.beginPath(); ctx.moveTo(P.x - Math.cos(a) * kr, P.y - Math.sin(a) * kr); ctx.lineTo(P.x + Math.cos(a) * kr, P.y + Math.sin(a) * kr); ctx.stroke(); }
          ctx.beginPath(); ctx.arc(P.x, P.y, kr * 0.35, 0, 6.283); ctx.stroke();
        }
      }
    }

    drawParts(ctx) {
      for (const q of this.parts) {
        const a = 1 - q.age / q.life;
        ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.rot);
        ctx.strokeStyle = F.rgba(q.col[0], q.col[1], q.col[2], a); ctx.lineWidth = 2.2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-q.s / 2, 0); ctx.bezierCurveTo(-q.s / 4, -q.s / 3, q.s / 4, q.s / 3, q.s / 2, 0); ctx.stroke();
        ctx.restore();
      }
      for (const q of this.sparks) {
        if (q.age < 0) continue;
        const t = q.age / q.life, a = Math.sin(t * Math.PI), s = q.s * (0.5 + t);
        ctx.fillStyle = 'rgba(255,252,230,' + (0.85 * a).toFixed(3) + ')';
        ctx.beginPath();
        for (let k = 0; k < 8; k++) { const r = k % 2 ? s * 0.25 : s, an = k * Math.PI / 4 + t; if (!k) ctx.moveTo(q.x + Math.cos(an) * r, q.y + Math.sin(an) * r); else ctx.lineTo(q.x + Math.cos(an) * r, q.y + Math.sin(an) * r); }
        ctx.closePath(); ctx.fill();
      }
    }

    // 仕上がりの判定用のまとめ
    summary() {
      const r = { tied: 0, open: 0, kinds: {}, cmin: 1, cmax: 0, faded: 0, clear: 0, twoTone: false, ball: false, tiedBall: false };
      const cs = [];
      for (const b of this.list) {
        if (b.growing) continue;
        if (b.state === 'tied') { r.tied++; if (b.kind === 'ball') r.tiedBall = true; continue; }
        if (b.tot < 0.02) continue; // 染める前にほどいた
        r.open++;
        const c = this.contrast(b); cs.push(c);
        r.kinds[b.kind] = (r.kinds[b.kind] || 0) + 1;
        if (b.kind === 'ball') r.ball = true;
        r.cmin = Math.min(r.cmin, c); r.cmax = Math.max(r.cmax, c);
        if (c < 0.3) r.faded++; else r.clear++;
        if (c > 0.22 && c < 0.75) r.twoTone = true;
      }
      if (!cs.length) { r.cmin = 0; }
      return r;
    }
  }
  S.Binder = Binder;
})(window.F54);
