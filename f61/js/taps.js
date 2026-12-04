'use strict';
// f61 — taps on the leaf: stomata yawn (and sneeze), cells boing, jewel cells ring like a
// xylophone (and pop into stars when tapped quickly), bubbles inside the cell, ripples in the pattern
(function () {
  const N = window.F61;
  const TAU = N.TAU, clamp = N.clamp, smooth = N.smooth, hash = N.hash;
  const T = (N.taps = {});
  const stomata = [], boings = [], jewels = new Map(), bubbles = [], rings = [];
  let melody = [];
  T.bubbles = bubbles;

  function scrToWorld(V, z, x, y) {
    const Sc = V.k0 * Math.exp(z), P = V.cam(z);
    return [P[0] + (x - V.cx) / Sc, P[1] + (y - V.cy) / Sc];
  }
  function worldToScr(V, z, wx, wy) {
    const Sc = V.k0 * Math.exp(z), P = V.cam(z);
    return [V.cx + (wx - P[0]) * Sc, V.cy + (wy - P[1]) * Sc];
  }
  function addBubbles(x, y, n, big, spread, dir) {
    for (let k = 0; k < n; k++) {
      const a = (dir === undefined ? Math.random() * TAU : dir + (Math.random() - 0.5) * spread);
      const sp = (big ? 110 : 60) + Math.random() * (big ? 170 : 80);
      bubbles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20, r: (big ? 10 : 7) + Math.random() * (big ? 16 : 9), t: -k * 0.04, life: 1.1 + Math.random() * 0.9, wob: Math.random() * TAU });
    }
    if (bubbles.length > 140) bubbles.splice(0, bubbles.length - 140);
  }

  // ------------------------------------------------------------ taps
  T.leaf = function (S, V, x, y) {
    const z = S.z, PL = N.play, t = S.t;
    const ZE = N.Z_EVENT;
    if (S.ev.state === 1) return false;
    // the pattern world: ripples
    if (z >= 11.6) {
      rings.push({ x, y, t0: t, k: Math.floor(Math.random() * 11) });
      N.audio.note(4 + Math.floor(Math.random() * 6), 0.07);
      return true;
    }
    // inside the cell: the green beads breathe out bubbles, more in a bright light
    if (z >= 7.55) {
      const L = PL.lightOut(S);
      const n = L <= 0.02 ? 1 : Math.round(2 + 9 * L);
      addBubbles(x, y, n, false, TAU);
      N.audio.puru();
      return true;
    }
    // the jewel cells: a xylophone
    if (S.ev.state === 2 && z >= ZE - 0.1) {
      const w = scrToWorld(V, z, x, y);
      const c = N.cells.cellAt(w[0], w[1]);
      const key = c.i + ',' + c.j;
      let j = jewels.get(key);
      if (!j) { j = { c, taps: [], flash: -9, pop: -9 }; jewels.set(key, j); }
      const ci = N.cells.PAL.indexOf(c.jw.col);
      if (t - j.pop < 2.4) { N.audio.note(ci + 6, 0.04); return true; } // still growing back
      j.flash = t;
      j.taps.push(t);
      while (j.taps.length && t - j.taps[0] > 2.6) j.taps.shift();
      N.audio.note(ci + 2 + Math.min(4, j.taps.length - 1), 0.1);
      // the same cell, quickly, five times: pop!
      if (j.taps.length >= 5) {
        j.taps.length = 0; j.pop = t;
        N.audio.poof();
        const sp = worldToScr(V, z, c.sx, c.sy);
        j.parts = [];
        for (let k = 0; k < 18; k++) {
          const a = (k / 18) * TAU + Math.random() * 0.3, s = 120 + Math.random() * 220;
          j.parts.push({ x: sp[0], y: sp[1], vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 8 + Math.random() * 10, rot: Math.random() * 3 });
        }
        PL.discover(S, 'gem', Math.min(2, PL.grade(S, 'leaf') + 1), 0.55);
      }
      // five different colours one after another: a rainbow ring
      melody.push({ ci, t });
      melody = melody.filter((m) => t - m.t < 6);
      const seen = new Set();
      for (let k = melody.length - 1; k >= 0; k--) seen.add(melody[k].ci);
      if (seen.size >= 5) {
        melody = [];
        rings.push({ x: V.cx, y: V.cy, t0: t + 0.15, k: -1 });
        N.audio.grade(2);
      }
      for (const [k, v] of jewels) if (t - v.flash > 3 && t - v.pop > 3) jewels.delete(k);
      return true;
    }
    // the skin of the leaf: stomata and cells
    if (z >= 3.4 && S.ev.state === 0 && z < ZE) {
      const w = scrToWorld(V, z, x, y);
      const l = N.leaf.toLocal(V, w[0], w[1]);
      const EPI = N.leaf.EPI, Sc = V.k0 * Math.exp(z);
      const tol = Math.max(19, 34 / Sc);
      const i0 = Math.floor((l[0] - EPI.ox) / EPI.sp), j0 = Math.floor((l[1] - EPI.oy) / EPI.sp);
      let best = null, bd = Infinity, cell = null, cd = Infinity;
      for (let di = -2; di <= 2; di++) for (let dj = -2; dj <= 2; dj++) {
        const i = i0 + di, j = j0 + dj, s = EPI.site(i, j), d = Math.hypot(s[0] - l[0], s[1] - l[1]);
        if (d < cd) { cd = d; cell = [i, j]; }
        if (N.leaf.isStoma(i, j) && d < tol && d < bd) { bd = d; best = [i, j, s]; }
      }
      if (best) {
        const key = best[0] + ',' + best[1];
        let st = stomata.find((q) => q.key === key);
        if (!st) {
          st = { key, i: best[0], j: best[1], lx: best[2][0], ly: best[2][1], ang: hash(best[0], best[1], 98) * Math.PI, a: 12 * (0.9 + 0.22 * hash(best[0], best[1], 97)), taps: [], t0: -9, sneeze: false };
          stomata.push(st);
        }
        st.taps.push(t);
        while (st.taps.length && t - st.taps[0] > 1.8) st.taps.shift();
        const sneeze = st.taps.length >= 3;
        st.t0 = t; st.sneeze = sneeze; st.emitted = false;
        if (sneeze) { st.taps.length = 0; N.audio.poof(); S.shake = Math.max(S.shake, 0.18); }
        else N.audio.puru();
        PL.discover(S, 'yawn', Math.min(sneeze ? 2 : 1, PL.grade(S, 'leaf') + (sneeze ? 1 : 0)), sneeze ? 0.45 : 0.6);
        if (stomata.length > 8) stomata.shift();
        return true;
      }
      if (cell && z >= 3.9) {
        boings.push({ i: cell[0], j: cell[1], t0: t });
        if (boings.length > 10) boings.shift();
        N.audio.note(Math.floor(hash(cell[0], cell[1], 5) * 7), 0.06);
        return true;
      }
    }
    return false;
  };

  // ------------------------------------------------------------ drawing
  let lastT = 0;
  T.drawLeaf = function (ctx, V, z, P, t) {
    const dt = clamp(t - lastT, 0, 0.05); lastT = t;
    const S = N.S, Sc = V.k0 * Math.exp(z), rs = V.rs;
    ctx.save();
    ctx.setTransform(rs, 0, 0, rs, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    // stomata yawning
    if (z > 3.0 && z < 5.7 && stomata.length) {
      for (let k = stomata.length - 1; k >= 0; k--) {
        const st = stomata[k], e = t - st.t0, dur = st.sneeze ? 1.9 : 1.5;
        if (e > dur + 1.5) { stomata.splice(k, 1); continue; }
        if (e > dur) continue;
        const open = st.sneeze ? (e < 0.55 ? N.easeInOut(e / 0.55) : 1 - smooth(0.9, dur, e)) : Math.sin(Math.PI * clamp(e / dur, 0, 1));
        const wpt = N.leaf.toWorld(V, st.lx, st.ly);
        const sx = V.cx + (wpt[0] - P[0]) * Sc, sy = V.cy + (wpt[1] - P[1]) * Sc;
        ctx.save();
        // a soft ring shows where it happened
        ctx.strokeStyle = 'rgba(255,255,236,' + 0.55 * open + ')'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(sx, sy, st.a * Sc * (1.25 + 0.5 * open) + 6, 0, TAU); ctx.stroke();
        const puff = 1 + (st.sneeze ? 0.55 : 0.35) * open;
        ctx.translate(sx, sy); ctx.rotate(V.theta + st.ang); ctx.scale(Sc * puff, Sc * puff);
        const a = st.a, b = a * 0.78, sw = st.sneeze ? 0.22 : 0.12;
        ctx.fillStyle = 'rgba(214,242,178,' + 0.75 * Math.min(1, open * 2) + ')';
        ctx.beginPath(); ctx.ellipse(0, 0, a * (1 + 0.06 * open), b * (1 + sw * open), 0, 0, TAU); ctx.fill();
        const pl = a * 0.64 * (1 + 0.1 * open), pw = 1.8 + (st.sneeze ? 7.5 : 5.5) * open;
        ctx.beginPath();
        ctx.moveTo(-pl, 0); ctx.quadraticCurveTo(0, -pw * 1.5, pl, 0); ctx.quadraticCurveTo(0, pw * 1.5, -pl, 0);
        ctx.fillStyle = 'rgba(240,252,226,0.95)'; ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-pl * 0.88, 0); ctx.quadraticCurveTo(0, -pw, pl * 0.88, 0); ctx.quadraticCurveTo(0, pw, -pl * 0.88, 0);
        ctx.fillStyle = '#2f4a26'; ctx.fill();
        ctx.strokeStyle = 'rgba(40,70,30,0.85)'; ctx.lineWidth = 1.6 / Math.max(1, Sc / 6);
        ctx.beginPath(); ctx.ellipse(0, 0, a * (1 + 0.06 * open), b * (1 + sw * open), 0, 0, TAU); ctx.stroke();
        ctx.restore();
        // breathe out bubbles once the pore is wide open
        if (!st.emitted && open > 0.8) {
          st.emitted = true;
          const n = st.sneeze ? 18 : 6;
          addBubbles(sx, sy, n, st.sneeze, st.sneeze ? TAU : 1.3, st.sneeze ? undefined : -Math.PI / 2);
          N.audio.puru();
        }
      }
    }
    // pavement cells: boing
    if (z > 3.8 && z < 5.6 && boings.length) {
      ctx.save();
      const c = Math.cos(V.theta), s = Math.sin(V.theta), T0 = N.leaf.target;
      ctx.translate(V.cx - P[0] * Sc, V.cy - P[1] * Sc); ctx.scale(Sc, Sc);
      ctx.transform(c, s, -s, c, 0, 0); ctx.translate(-T0[0], -T0[1]);
      for (let k = boings.length - 1; k >= 0; k--) {
        const b = boings[k], e = t - b.t0;
        if (e > 0.8) { boings.splice(k, 1); continue; }
        const cl = N.leaf.EPI.cell(b.i, b.j), env = 1 - e / 0.8;
        const sq = 1 + 0.09 * Math.sin(e * 22) * env;
        ctx.save();
        ctx.translate(cl.sx, cl.sy); ctx.scale(sq, 2 - sq); ctx.translate(-cl.sx, -cl.sy);
        ctx.beginPath();
        ctx.moveTo(cl.P[0][0], cl.P[0][1]);
        for (let q = 1; q < cl.P.length; q++) ctx.lineTo(cl.P[q][0], cl.P[q][1]);
        ctx.closePath();
        ctx.fillStyle = 'rgba(255,255,226,' + 0.4 * env + ')'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,236,' + 0.9 * env + ')'; ctx.lineWidth = 4.5 / Sc; ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
    // jewel cells: flash, pop, grow back
    if (jewels.size && S.ev.state === 2 && z > N.Z_EVENT - 0.2 && z < 7.9) {
      for (const j of jewels.values()) {
        const c = j.c, col = c.jw.col;
        const ef = t - j.flash, ep = t - j.pop;
        ctx.save();
        ctx.translate(V.cx - P[0] * Sc, V.cy - P[1] * Sc); ctx.scale(Sc, Sc);
        if (ep >= 0 && ep < 2.6) {
          // covered hole, then a new cell grows from the middle
          const cover = ep < 0.12 ? ep / 0.12 : 1 - smooth(1.6, 2.6, ep);
          ctx.fillStyle = 'rgba(5,4,12,' + cover + ')'; ctx.fill(c.jw.path);
          const g = smooth(0.7, 2.0, ep);
          if (g > 0) {
            ctx.save();
            ctx.translate(c.sx, c.sy); ctx.scale(g, g); ctx.translate(-c.sx, -c.sy);
            ctx.fillStyle = N.rgba(col, 0.92 * cover); ctx.fill(c.jw.path);
            ctx.globalCompositeOperation = 'lighter';
            ctx.fillStyle = 'rgba(255,255,255,' + 0.25 * cover * (1 - g) + ')'; ctx.fill(c.jw.path);
            ctx.strokeStyle = 'rgba(255,255,255,' + 0.7 * cover + ')'; ctx.lineWidth = 3 / Sc; ctx.stroke(c.jw.path);
            ctx.restore();
          }
        } else if (ef >= 0 && ef < 0.6) {
          const a = 1 - ef / 0.6;
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = N.rgba(col, 0.75 * a); ctx.fill(c.jw.path);
          ctx.strokeStyle = 'rgba(255,255,255,' + 0.7 * a + ')'; ctx.lineWidth = 3 / Sc; ctx.stroke(c.jw.path);
        }
        ctx.restore();
        // stars flying out
        if (j.parts && ep < 1.6) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          for (const p of j.parts) {
            const damp = Math.exp(-dt * 2.2);
            p.vx *= damp; p.vy *= damp; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += dt * 3;
            const a = 1 - smooth(0.8, 1.6, ep);
            ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
            N.ctl.star4(ctx, 0, 0, p.r, N.rgba([Math.min(255, col[0] + 60), Math.min(255, col[1] + 60), Math.min(255, col[2] + 60)], a));
            ctx.restore();
          }
          ctx.restore();
        }
      }
    }
    // bubbles
    if (bubbles.length) {
      for (let k = bubbles.length - 1; k >= 0; k--) {
        const b = bubbles[k];
        b.t += dt;
        if (b.t < 0) continue;
        if (b.t > b.life) { bubbles.splice(k, 1); continue; }
        const damp = Math.exp(-dt * 2.4);
        b.vx *= damp; b.vy = b.vy * damp - 26 * dt; b.x += b.vx * dt + Math.sin(t * 5 + b.wob) * 12 * dt; b.y += b.vy * dt;
        const p = b.t / b.life, r = b.r * (0.5 + 0.7 * Math.min(1, p * 3));
        const a = 1 - smooth(0.8, 1, p);
        ctx.fillStyle = 'rgba(235,255,250,' + 0.14 * a + ')';
        ctx.strokeStyle = 'rgba(245,255,250,' + 0.75 * a + ')'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,' + 0.85 * a + ')';
        ctx.beginPath(); ctx.arc(b.x - r * 0.35, b.y - r * 0.38, r * 0.22, 0, TAU); ctx.fill();
      }
    }
    // ripples / rainbow rings
    if (rings.length) {
      ctx.globalCompositeOperation = 'lighter';
      for (let k = rings.length - 1; k >= 0; k--) {
        const g = rings[k], e = t - g.t0;
        if (e > 1.6) { rings.splice(k, 1); continue; }
        if (e < 0) continue;
        const a = 1 - e / 1.6, PAL = N.cells.PAL;
        if (g.k < 0) {
          const r = V.rEye * 1.2 * N.easeOutCubic(e / 1.6);
          for (let q = 0; q < 7; q++) {
            ctx.strokeStyle = N.rgba(PAL[q], 0.42 * a); ctx.lineWidth = 9;
            ctx.beginPath(); ctx.arc(g.x, g.y, Math.max(1, r - q * 9), 0, TAU); ctx.stroke();
          }
        } else {
          for (let q = 0; q < 3; q++) {
            const r = 20 + (e * 190) - q * 26;
            if (r <= 2) continue;
            ctx.strokeStyle = N.rgba(PAL[(g.k + q * 3) % PAL.length], 0.5 * a); ctx.lineWidth = 5;
            ctx.beginPath(); ctx.arc(g.x, g.y, r, 0, TAU); ctx.stroke();
          }
        }
      }
    }
    ctx.restore();
  };
  T.clear = function () { stomata.length = 0; boings.length = 0; jewels.clear(); bubbles.length = 0; rings.length = 0; melody = []; };
})();
