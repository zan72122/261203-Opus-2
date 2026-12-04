// f54 藍染め — 仕上がりの見立てと、作品の記録（localStorage）
//
// 仕上がりの種類（type）と出来（grade: 0=いまいち 1=ふつう 2=大成功）
//   shiro    まっしろ（染めずに干した）
//   kukuri   くくったまま（ほどいていない）       teru   変な形にしぼったまま（キャンディ）
//   taiyo    お日さま模様（変な形をほどいた）
//   futairo  ふたいろ（ほどいてから重ねた・染めてからくくった）
//   kanoko   白い輪   shima しま   uzu うずまき   kumo くもの巣   iroiro いろいろな模様
//   kieta    模様が消えた（漬けすぎ）
//   otoshita 落としてまだらになった
//   bokashi  ぼかし（途中まで浸した）
//   makkuro  濃すぎてまっくろ
//   mura     色むら
//   usui     色が落ちた・うすい
//   asagi    あさぎ（水色）  ai 藍  kon 紺
'use strict';
(function (F) {
  const J = F.Judge = {};
  const KEY = 'f54.works.v1', FOUND = 'f54.found.v1';

  J.evaluate = function (cloth, binder, flags) {
    const s = cloth.stats(), sm = binder.summary();
    const m = s.mean, cv = s.cv, grad = m > 0.05 ? (s.bot - s.top) / m : 0;
    const clearKinds = Object.keys(sm.kinds);
    let type, grade = 1;
    const bok = grad > 0.65 && s.top < s.bot * 0.55;
    if (m < 0.08) type = sm.tied ? 'kukuri' : 'shiro';
    else if (sm.tiedBall) type = 'teru';
    else if (sm.tied) type = 'kukuri';
    else if (sm.ball && sm.clear) type = 'taiyo';
    else if (sm.clear && sm.twoTone && sm.cmax > 0.75) type = 'futairo';
    else if (sm.clear && sm.twoTone && sm.cmax <= 0.75 && sm.clear >= sm.faded) type = 'futairo';
    else if (sm.clear && clearKinds.length >= 3) type = 'iroiro';
    else if (sm.clear) {
      let best = null, bn = 0;
      for (const k of clearKinds) if (sm.kinds[k] > bn) { bn = sm.kinds[k]; best = k; }
      type = { ring: 'kanoko', band: 'shima', spiral: 'uzu', crumple: 'kumo', ball: 'taiyo' }[best] || 'kanoko';
    }
    else if (sm.open && sm.faded) type = 'kieta';
    else if (flags.dropped && cv > 0.14) type = 'otoshita';
    else if (bok) type = 'bokashi';
    else if (m > 2.5) type = 'makkuro';
    else if (cv > 0.2) type = 'mura';
    else if (m < 0.42) type = 'usui';
    else if (m < 0.85) type = 'asagi';
    else if (m < 1.6) type = 'ai';
    else type = 'kon';

    // 出来
    const evenOK = bok ? true : cv < (sm.clear ? 0.17 : 0.13);
    const depthOK = m >= 0.7 && m <= 2.35;
    if (['shiro', 'kieta', 'makkuro', 'usui', 'mura'].indexOf(type) >= 0) grade = 0;
    else if (type === 'otoshita') grade = cv > 0.3 ? 0 : 1;
    else if (type === 'kukuri' || type === 'teru') grade = 1;
    else if (type === 'bokashi') {
      // ぼかしはムラではない。下の濃さがちょうどよく、上がしっかり白ければ大成功
      const okBot = s.bot >= 0.8 && s.bot <= 2.6;
      grade = s.bot > 3.2 ? 0 : okBot && s.top < s.bot * 0.35 && ((flags.slow || 0) + (flags.prewet ? 1 : 0) + (flags.partial >= 2 ? 1 : 0)) >= 1 ? 2 : 1;
    }
    else if (m > 2.5 || m < 0.42 || cv > 0.22) grade = 0;
    else {
      const neat = evenOK && depthOK && (!sm.open || sm.cmin >= 0.5);
      // 腕前：ゆっくり引き上げた・先に水でぬらした・模様がくっきり・何度も重ねて深い色・ほどよくもんだ
      // （放っておいて漬けすぎた濃さは腕前に数えない）
      const skill = (flags.slow || 0) + (flags.prewet ? 1 : 0) + (sm.clear ? 1 : 0) + ((flags.dips || 0) >= 2 && m >= 1.3 ? 1 : 0) + (bok ? 1 : 0) + (flags.knead || 0);
      const soaky = (flags.overSoak || 0) > 0 && !sm.clear;
      grade = neat && skill >= 1 && !(flags.earlyDip > 1) && !soaky ? 2 : 1;
      if (type === 'asagi' && !sm.clear && !flags.slow && !flags.prewet) grade = 1;
    }
    return { type, grade, mean: m, cv, grad, sm };
  };

  // ---------------------------------------------------------------- 記録
  function load(k, d) { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
  function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }

  J.works = function () { const w = load(KEY, []); return Array.isArray(w) ? w : []; };
  J.found = function () { const f = load(FOUND, {}); return f && typeof f === 'object' ? f : {}; };

  // 平らにした布の絵と、仕上がりを記録する。id が同じなら上書き（干し場でほどいたとき）
  J.saveWork = function (cloth, res, id) {
    const c = F.canvas(60, 66);
    let img = '';
    if (cloth.snapshot(c)) { try { img = c.toDataURL('image/jpeg', 0.82); } catch (e) { img = ''; } }
    const list = J.works();
    const rec = { id: id || Date.now(), img, type: res.type, grade: res.grade };
    const i = list.findIndex((w) => w.id === rec.id);
    if (i >= 0) list[i] = rec; else list.push(rec);
    while (list.length > 8) list.shift();
    if (!store(KEY, list)) { while (list.length > 2) { list.shift(); if (store(KEY, list)) break; } }
    const f = J.found(); f[res.type] = Math.max(f[res.type] || 0, res.grade + 1); store(FOUND, f);
    return rec.id;
  };
})(window.F54);
