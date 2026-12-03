// f64 カービングキャンドル — 背景・小道具・3つのシーン
(function () {
  'use strict';
  const F = window.F64;
  const TAU = Math.PI * 2;
  const L = (F.L = {});
  const SP = (F.sp = {});

  // =========================================================
  // スプライト
  function radialSprite(size, stops) {
    const c = F.mkCanvas(size, size);
    const g = c.getContext('2d');
    const rg = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const s of stops) rg.addColorStop(s[0], s[1]);
    g.fillStyle = rg;
    g.fillRect(0, 0, size, size);
    return c;
  }
  function sparkSprite(n) {
    const c = F.mkCanvas(n, n);
    const g = c.getContext('2d');
    const h = n / 2;
    g.translate(h, h);
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, h * 0.45);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.3, 'rgba(255,250,220,0.7)');
    rg.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = rg;
    g.fillRect(-h, -h, n, n);
    for (let k = 0; k < 2; k++) {
      g.save();
      g.rotate((k * Math.PI) / 2);
      const lg = g.createLinearGradient(-h, 0, h, 0);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, 'rgba(255,255,240,0.95)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg;
      g.beginPath();
      g.moveTo(-h, 0);
      g.quadraticCurveTo(0, -n * 0.035, h, 0);
      g.quadraticCurveTo(0, n * 0.035, -h, 0);
      g.fill();
      g.restore();
    }
    return c;
  }
  F.buildSprites = function () {
    SP.steam = radialSprite(128, [
      [0, 'rgba(255,255,255,0.5)'],
      [0.45, 'rgba(255,255,255,0.2)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    SP.glow = radialSprite(256, [
      [0, 'rgba(255,214,140,0.85)'],
      [0.12, 'rgba(255,180,90,0.45)'],
      [0.4, 'rgba(255,140,60,0.13)'],
      [1, 'rgba(255,120,40,0)'],
    ]);
    SP.hl = radialSprite(64, [
      [0, 'rgba(255,255,255,0.85)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    SP.spark = sparkSprite(64);
  };

  // =========================================================
  // レイアウト
  F.layout = function (W, H) {
    L.W = W;
    L.H = H;
    L.m = Math.min(W, H);
    // ロウ浸し
    L.railY = H * 0.1;
    L.cabTop = H * 0.655;
    L.cabFront = H * 0.8;
    L.vatY = H * 0.728;
    const nV = 7;
    const margin = W * 0.04;
    L.vatSp = (W - margin * 2) / nV;
    L.vatX = [];
    for (let i = 0; i < nV; i++) L.vatX.push(margin + L.vatSp * (i + 0.5));
    L.vatRX = L.vatSp * 0.41;
    L.vatRY = Math.min(L.vatRX * 0.36, (L.cabFront - L.cabTop) * 0.36);
    L.vatRatio = L.vatRY / L.vatRX;
    L.liqDY = L.vatRY * 0.3;
    L.dipSc = Math.min(H * 0.36, (L.vatRX * 0.72) / (0.14 * 1.04));
    // ろうそくは槽のすぐ上に吊るす（縦長画面でも間延びしないように）
    L.dipTopY = Math.max(H * 0.2, L.cabTop - L.dipSc * F.CE - H * 0.075);
    L.railY = Math.max(H * 0.1, L.dipTopY - L.dipSc * 0.1 - H * 0.075);
    L.dotY = H * 0.045;
    L.dotR = Math.max(7, L.m * 0.016);
    L.dotGap = L.dotR * 3.1;
    // カービング
    L.peelSc = Math.min(H * 0.58, W * 0.6);
    L.peelTopY = H * 0.17;
    L.peelCx = W * 0.5;
    L.tableY = L.peelTopY + L.peelSc * F.CE + H * 0.07;
    // 余韻
    L.port = H > W * 1.1;
    L.finTable = L.port ? H * 0.56 : H * 0.69;
    L.btnR = Math.max(34, L.m * 0.055);
    L.btnX = W - L.btnR * 1.75;
    L.btnY = H - L.btnR * 1.75;
  };

  // =========================================================
  // 背景（オフスクリーンに一度だけ描く）
  const BG = (F.bg = {});
  F.getBG = function (name) {
    if (BG[name] && BG[name].w === L.W && BG[name].h === L.H && BG[name].dpr === F.DPR) return BG[name].c;
    const c = F.mkCanvas(L.W * F.DPR, L.H * F.DPR);
    const g = c.getContext('2d');
    g.setTransform(F.DPR, 0, 0, F.DPR, 0, 0);
    if (name === 'dip') drawDipBG(g);
    else if (name === 'peel') drawPeelBG(g);
    else drawFinaleBG(g);
    BG[name] = { c, w: L.W, h: L.H, dpr: F.DPR };
    return c;
  };
  F.dropBG = function (name) {
    if (BG[name]) {
      BG[name].c.width = 1;
      BG[name].c.height = 1;
      delete BG[name];
    }
  };

  // ぼかした背景（低解像度で描いてから引き伸ばす）
  function blurred(g, x, y, w, h, scale, drawFn) {
    const lw = Math.max(2, Math.ceil(w * scale)), lh = Math.max(2, Math.ceil(h * scale));
    const c = F.mkCanvas(lw, lh);
    const lg = c.getContext('2d');
    lg.scale(scale, scale);
    drawFn(lg, w, h);
    // 2 段階で拡大してなめらかに
    const c2 = F.mkCanvas(lw * 2, lh * 2);
    const g2 = c2.getContext('2d');
    g2.imageSmoothingEnabled = true;
    g2.drawImage(c, 0, 0, lw * 2, lh * 2);
    g.save();
    g.imageSmoothingEnabled = true;
    try {
      g.imageSmoothingQuality = 'high';
    } catch (e) {}
    g.drawImage(c2, x, y, w, h);
    g.restore();
  }

  // 工房の奥の壁と棚（ぼけた色とりどりのろうそく）
  function drawWall(g, W, H, floorY, dark) {
    const lg = g.createLinearGradient(0, 0, 0, floorY);
    lg.addColorStop(0, dark ? '#160e0b' : '#22160f');
    lg.addColorStop(0.6, dark ? '#2c1d16' : '#3d2a1f');
    lg.addColorStop(1, dark ? '#3e2a1f' : '#56402f');
    g.fillStyle = lg;
    g.fillRect(0, 0, W, floorY + 2);
    blurred(g, 0, 0, W, floorY, 1 / 10, (b, w, h) => {
      const r = F.rng(dark ? 77 : 31);
      // 棚板
      const shelves = [0.42, 0.78];
      for (const sy of shelves) {
        const y = h * sy;
        b.fillStyle = dark ? '#2a1a12' : '#4a3222';
        b.fillRect(0, y, w, h * 0.035);
        b.fillStyle = 'rgba(0,0,0,0.35)';
        b.fillRect(0, y + h * 0.035, w, h * 0.04);
        // ろうそく（丸い肩・ふくらんだ飾り・ときどき灯り）
        let x = r() * w * 0.04;
        while (x < w) {
          const ch = h * (0.09 + r() * 0.13);
          const cw = ch * (0.32 + r() * 0.22);
          const col = F.WAX[(r() * 7) | 0];
          const base = F.shade(col, dark ? 0.42 : 0.6);
          b.fillStyle = F.rgb(base);
          F.roundRect(b, x, y - ch, cw, ch, cw * 0.3);
          b.fill();
          // カービングの飾り（ふくらみ）
          if (r() < 0.75) {
            const c2 = F.WAX[(r() * 7) | 0];
            b.fillStyle = F.rgb(F.shade(c2, dark ? 0.45 : 0.62));
            b.beginPath();
            b.ellipse(x + cw / 2, y - ch * (0.35 + r() * 0.2), cw * 0.85, ch * 0.13, 0, 0, TAU);
            b.fill();
          }
          b.fillStyle = 'rgba(255,255,255,0.10)';
          b.fillRect(x + cw * 0.18, y - ch * 0.92, cw * 0.18, ch * 0.85);
          if (r() < 0.45) {
            const fx = x + cw / 2, fy = y - ch - h * 0.025;
            const fr = h * 0.05;
            const rg = b.createRadialGradient(fx, fy, 0, fx, fy, fr);
            rg.addColorStop(0, 'rgba(255,235,180,0.95)');
            rg.addColorStop(0.3, 'rgba(255,190,100,0.5)');
            rg.addColorStop(1, 'rgba(255,160,80,0)');
            b.fillStyle = rg;
            b.fillRect(fx - fr, fy - fr, fr * 2, fr * 2);
          }
          x += cw + w * (0.015 + r() * 0.045);
        }
      }
      // 灯り（ぼけた光の玉）
      for (let k = 0; k < 16; k++) {
        const bx = r() * w, by = r() * h * 0.85;
        const br = h * (0.04 + r() * 0.07);
        const rg = b.createRadialGradient(bx, by, 0, bx, by, br);
        const warm = r() < 0.7;
        rg.addColorStop(0, warm ? 'rgba(255,200,120,0.55)' : F.rgb(F.WAX[(r() * 7) | 0], 0.35));
        rg.addColorStop(0.7, warm ? 'rgba(255,170,90,0.18)' : 'rgba(255,255,255,0.05)');
        rg.addColorStop(1, 'rgba(255,170,90,0)');
        b.fillStyle = rg;
        b.fillRect(bx - br, by - br, br * 2, br * 2);
      }
    });
    // 暖かい光だまり
    const rg = g.createRadialGradient(W * 0.48, floorY * 0.45, 0, W * 0.48, floorY * 0.45, Math.max(W, H) * 0.6);
    rg.addColorStop(0, dark ? 'rgba(255,190,120,0.10)' : 'rgba(255,200,140,0.2)');
    rg.addColorStop(1, 'rgba(255,190,120,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, W, floorY);
  }

  function vignette(g, W, H, a) {
    const rg = g.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.35, W / 2, H * 0.45, Math.hypot(W, H) * 0.62);
    rg.addColorStop(0, 'rgba(0,0,0,0)');
    rg.addColorStop(1, 'rgba(0,0,0,' + a + ')');
    g.fillStyle = rg;
    g.fillRect(0, 0, W, H);
  }

  function drawDipBG(g) {
    const W = L.W, H = L.H;
    drawWall(g, W, H, L.cabTop, false);
    // レール
    const y = L.railY, h = Math.max(7, H * 0.014);
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.fillRect(0, y + h * 0.7, W, h * 0.9);
    for (const bx of [W * 0.07, W * 0.93]) {
      const lg = g.createLinearGradient(bx - h, 0, bx + h, 0);
      lg.addColorStop(0, '#3c3d40');
      lg.addColorStop(0.5, '#a9abaf');
      lg.addColorStop(1, '#3c3d40');
      g.fillStyle = lg;
      g.fillRect(bx - h * 0.6, 0, h * 1.2, y);
    }
    let lg = g.createLinearGradient(0, y - h / 2, 0, y + h / 2);
    lg.addColorStop(0, '#4d4f53');
    lg.addColorStop(0.3, '#eceef0');
    lg.addColorStop(0.55, '#a3a6ab');
    lg.addColorStop(1, '#36383b');
    g.fillStyle = lg;
    g.fillRect(0, y - h / 2, W, h);
    // 保温槽の天板（ヘアラインのステンレス）
    const t = L.cabTop, f = L.cabFront;
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, t - H * 0.012, W, H * 0.014);
    lg = g.createLinearGradient(0, t, 0, f);
    lg.addColorStop(0, '#7d7f83');
    lg.addColorStop(0.45, '#aeb0b4');
    lg.addColorStop(1, '#d6d8db');
    g.fillStyle = lg;
    g.fillRect(0, t, W, f - t);
    // 壁の灯りの映り込み
    let rg = g.createRadialGradient(W * 0.5, t, 0, W * 0.5, t, W * 0.55);
    rg.addColorStop(0, 'rgba(255,200,150,0.22)');
    rg.addColorStop(1, 'rgba(255,200,150,0)');
    g.fillStyle = rg;
    g.fillRect(0, t, W, f - t);
    const r = F.rng(7);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.05)';
      g.fillRect(r() * W - 100, t + r() * (f - t), 40 + r() * 260, 1);
    }
    // 手前のふち
    const lipH = Math.max(6, H * 0.018);
    lg = g.createLinearGradient(0, f, 0, f + lipH);
    lg.addColorStop(0, '#f6f7f8');
    lg.addColorStop(0.35, '#c5c7ca');
    lg.addColorStop(1, '#4a4c50');
    g.fillStyle = lg;
    g.fillRect(0, f, W, lipH);
    // 前面パネル
    lg = g.createLinearGradient(0, f + lipH, 0, H);
    lg.addColorStop(0, '#6a6c70');
    lg.addColorStop(1, '#25262a');
    g.fillStyle = lg;
    g.fillRect(0, f + lipH, W, H - f - lipH);
    for (let i = 0; i < 6; i++) {
      const x = (i + 0.3) * (W / 6);
      lg = g.createLinearGradient(x - W * 0.05, 0, x + W * 0.05, 0);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, 'rgba(255,255,255,0.05)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg;
      g.fillRect(x - W * 0.05, f + lipH, W * 0.1, H - f - lipH);
    }
    // 温度つまみ（色の目印つき）
    const ky = f + lipH + (H - f - lipH) * 0.45;
    const kr = Math.min(L.vatRX * 0.26, (H - f) * 0.26);
    for (let i = 0; i < 7; i++) {
      const x = L.vatX[i];
      g.fillStyle = 'rgba(0,0,0,0.35)';
      F.ellipse(g, x + kr * 0.12, ky + kr * 0.2, kr * 1.25, kr * 1.25);
      g.fill();
      g.fillStyle = F.rgb(F.WAX[i]);
      F.ellipse(g, x, ky, kr * 1.22, kr * 1.22);
      g.fill();
      rg = g.createRadialGradient(x - kr * 0.3, ky - kr * 0.4, 0, x, ky, kr);
      rg.addColorStop(0, '#fbfbfc');
      rg.addColorStop(0.6, '#a9acb0');
      rg.addColorStop(1, '#4d4f53');
      g.fillStyle = rg;
      F.ellipse(g, x, ky, kr, kr);
      g.fill();
      g.strokeStyle = 'rgba(40,40,44,0.8)';
      g.lineWidth = Math.max(1.5, kr * 0.14);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x, ky);
      g.lineTo(x + kr * 0.55, ky - kr * 0.55);
      g.stroke();
    }
    // 槽
    for (let i = 0; i < 7; i++) drawVat(g, i);
    vignette(g, W, H, 0.45);
  }

  function drawVat(g, i) {
    const x = L.vatX[i], y = L.vatY, rx = L.vatRX, ry = L.vatRY;
    const col = F.WAX[i];
    g.fillStyle = 'rgba(0,0,0,0.22)';
    F.ellipse(g, x, y + ry * 0.16, rx * 1.12, ry * 1.2);
    g.fill();
    let lg = g.createLinearGradient(0, y - ry * 1.1, 0, y + ry * 1.1);
    lg.addColorStop(0, '#5e6064');
    lg.addColorStop(0.45, '#c2c4c7');
    lg.addColorStop(0.82, '#f4f5f6');
    lg.addColorStop(1, '#85878b');
    g.fillStyle = lg;
    F.ellipse(g, x, y, rx * 1.075, ry * 1.1);
    g.fill();
    g.save();
    F.ellipse(g, x, y, rx, ry);
    g.clip();
    lg = g.createLinearGradient(0, y - ry, 0, y + ry);
    lg.addColorStop(0, '#202124');
    lg.addColorStop(0.5, '#4a4c50');
    lg.addColorStop(1, '#6e7074');
    g.fillStyle = lg;
    g.fillRect(x - rx, y - ry, rx * 2, ry * 2);
    // 溶けたロウ
    const ly = y + L.liqDY, lrx = rx * 0.99, lry = ry * 0.88;
    const rg = g.createRadialGradient(x - rx * 0.2, ly - lry * 0.35, 0, x, ly, lrx * 1.05);
    rg.addColorStop(0, F.rgb(F.shade(col, 1.12)));
    rg.addColorStop(0.5, F.rgb(F.shade(col, 0.95)));
    rg.addColorStop(1, F.rgb(F.shade(col, 0.58)));
    g.fillStyle = rg;
    F.ellipse(g, x, ly, lrx, lry);
    g.fill();
    // 奥の壁ぎわのメニスカス
    g.strokeStyle = F.rgb(F.shade(col, 1.35), 0.55);
    g.lineWidth = Math.max(1, ry * 0.06);
    g.beginPath();
    g.ellipse(x, ly, lrx * 0.985, lry * 0.97, 0, Math.PI * 1.06, Math.PI * 1.94);
    g.stroke();
    // 天井の灯りの映り込み
    g.save();
    g.translate(x - rx * 0.28, ly - lry * 0.25);
    g.scale(rx * 0.42, lry * 0.26);
    const hg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    hg.addColorStop(0, 'rgba(255,255,255,0.55)');
    hg.addColorStop(0.5, 'rgba(255,255,255,0.18)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hg;
    g.beginPath();
    g.arc(0, 0, 1, 0, TAU);
    g.fill();
    g.restore();
    g.restore();
    // 手前のふちの厚み
    g.strokeStyle = 'rgba(30,30,34,0.55)';
    g.lineWidth = Math.max(1.5, ry * 0.1);
    g.beginPath();
    g.ellipse(x, y, rx * 0.99, ry * 0.97, 0, Math.PI * 0.05, Math.PI * 0.95);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.8)';
    g.lineWidth = Math.max(1, ry * 0.07);
    g.beginPath();
    g.ellipse(x, y, rx * 1.04, ry * 1.06, 0, Math.PI * 0.12, Math.PI * 0.88);
    g.stroke();
  }

  // 木の机
  function drawTable(g, W, H, y, dark) {
    const lg = g.createLinearGradient(0, y, 0, H);
    lg.addColorStop(0, dark ? '#3a2416' : '#6b4429');
    lg.addColorStop(0.6, dark ? '#25170e' : '#4d2f1b');
    lg.addColorStop(1, dark ? '#140c07' : '#2a190e');
    g.fillStyle = lg;
    g.fillRect(0, y, W, H - y);
    const r = F.rng(dark ? 5 : 3);
    g.lineCap = 'round';
    for (let i = 0; i < 70; i++) {
      const yy = y + Math.pow(r(), 1.4) * (H - y);
      const k = (yy - y) / (H - y);
      g.strokeStyle = r() < 0.6 ? 'rgba(0,0,0,' + (0.06 + 0.08 * r()) + ')' : 'rgba(255,220,180,' + (0.03 + 0.04 * r()) + ')';
      g.lineWidth = 0.6 + k * 2.2 * r();
      g.beginPath();
      const x0 = r() * W - W * 0.2;
      const len = W * (0.2 + r() * 0.6);
      g.moveTo(x0, yy);
      g.bezierCurveTo(x0 + len * 0.3, yy + (r() - 0.5) * 6, x0 + len * 0.7, yy + (r() - 0.5) * 6, x0 + len, yy + (r() - 0.5) * 4);
      g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, y, W, Math.max(2, H * 0.004));
    g.fillStyle = 'rgba(255,220,180,0.10)';
    g.fillRect(0, y + Math.max(2, H * 0.004), W, Math.max(1, H * 0.002));
  }

  function drawPeelBG(g) {
    const W = L.W, H = L.H;
    drawWall(g, W, H, L.tableY, true);
    drawTable(g, W, H, L.tableY, false);
    // 机の上の暖かい光
    const rg = g.createRadialGradient(W * 0.5, L.tableY, 0, W * 0.5, L.tableY, W * 0.5);
    rg.addColorStop(0, 'rgba(255,200,140,0.16)');
    rg.addColorStop(1, 'rgba(255,200,140,0)');
    g.fillStyle = rg;
    g.fillRect(0, L.tableY, W, H - L.tableY);
    vignette(g, W, H, 0.55);
  }

  function drawFinaleBG(g) {
    const W = L.W, H = L.H;
    const y = L.finTable;
    const lg = g.createLinearGradient(0, 0, 0, y);
    lg.addColorStop(0, '#0d0809');
    lg.addColorStop(1, '#22140f');
    g.fillStyle = lg;
    g.fillRect(0, 0, W, y + 2);
    // 窓の外の夜（ぼけた星あかり）
    blurred(g, 0, 0, W, y, 1 / 10, (b, w, h) => {
      const r = F.rng(19);
      for (let k = 0; k < 22; k++) {
        const bx = r() * w, by = r() * h * 0.7;
        const br = h * (0.02 + r() * 0.05);
        const rg = b.createRadialGradient(bx, by, 0, bx, by, br);
        const c = r() < 0.6 ? [255, 190, 120] : F.WAX[(r() * 7) | 0];
        rg.addColorStop(0, F.rgb(c, 0.35));
        rg.addColorStop(1, F.rgb(c, 0));
        b.fillStyle = rg;
        b.fillRect(bx - br, by - br, br * 2, br * 2);
      }
    });
    drawTable(g, W, H, y, true);
    vignette(g, W, H, 0.6);
  }

  // =========================================================
  // 小道具
  // 指さしの手（ヒント）— 指先が (x,y)
  F.drawHand = function (g, x, y, s, alpha, rot) {
    if (alpha <= 0.01) return;
    g.save();
    g.globalAlpha = alpha;
    g.translate(x, y);
    g.rotate(rot === undefined ? -0.35 : rot);
    const lw = Math.max(1.5, s * 0.04);
    const shape = () => {
      g.beginPath();
      // 人差し指
      F.roundRect(g, -s * 0.11, 0, s * 0.22, s * 0.62, s * 0.11);
      g.moveTo(0, 0);
      // 手のひら
      F.roundRect(g, -s * 0.3, s * 0.42, s * 0.62, s * 0.56, s * 0.2);
    };
    g.translate(s * 0.04, s * 0.05);
    g.fillStyle = 'rgba(0,0,0,0.28)';
    shape();
    g.fill();
    g.translate(-s * 0.04, -s * 0.05);
    // 輪郭つき本体
    g.fillStyle = '#fff7ec';
    g.strokeStyle = 'rgba(70,45,30,0.75)';
    g.lineWidth = lw;
    F.roundRect(g, -s * 0.3, s * 0.42, s * 0.62, s * 0.56, s * 0.2);
    g.fill();
    g.stroke();
    // たたんだ指
    for (let k = 0; k < 3; k++) {
      F.roundRect(g, s * (0.02 + k * 0.1), s * 0.38, s * 0.11, s * 0.24, s * 0.055);
      g.fill();
      g.stroke();
    }
    // 親指
    g.beginPath();
    g.ellipse(-s * 0.3, s * 0.62, s * 0.09, s * 0.2, -0.6, 0, TAU);
    g.fill();
    g.stroke();
    F.roundRect(g, -s * 0.11, 0, s * 0.22, s * 0.62, s * 0.11);
    g.fill();
    g.stroke();
    // 爪
    g.fillStyle = 'rgba(240,200,190,0.9)';
    F.roundRect(g, -s * 0.06, s * 0.03, s * 0.12, s * 0.1, s * 0.05);
    g.fill();
    g.restore();
  };

  // ナイフ（刃先が (x,y)、刃は上へ）
  F.drawKnife = function (g, x, y, ang, s, alpha) {
    if (alpha <= 0.01) return;
    g.save();
    g.globalAlpha = alpha;
    g.translate(x, y);
    g.rotate(ang);
    g.scale(s, s);
    // 影
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath();
    g.moveTo(0.03, 0.02);
    g.lineTo(0.13, -0.9);
    g.lineTo(0.13, -1.62);
    g.lineTo(-0.02, -1.62);
    g.lineTo(-0.06, -0.9);
    g.closePath();
    g.fill();
    // 刃
    let lg = g.createLinearGradient(-0.1, 0, 0.08, 0);
    lg.addColorStop(0, '#6f7378');
    lg.addColorStop(0.35, '#f4f6f8');
    lg.addColorStop(0.6, '#b9bdc2');
    lg.addColorStop(1, '#7c8086');
    g.fillStyle = lg;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(-0.1, -0.45, -0.09, -0.9);
    g.lineTo(0.07, -0.9);
    g.lineTo(0.07, -0.32);
    g.quadraticCurveTo(0.055, -0.1, 0, 0);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 0.012;
    g.beginPath();
    g.moveTo(-0.005, -0.04);
    g.quadraticCurveTo(-0.09, -0.45, -0.08, -0.88);
    g.stroke();
    g.strokeStyle = 'rgba(40,44,50,0.6)';
    g.lineWidth = 0.01;
    g.beginPath();
    g.moveTo(0.068, -0.88);
    g.lineTo(0.068, -0.33);
    g.stroke();
    // つば
    lg = g.createLinearGradient(-0.12, 0, 0.1, 0);
    lg.addColorStop(0, '#6b4a1d');
    lg.addColorStop(0.4, '#e9c983');
    lg.addColorStop(1, '#7d5a26');
    g.fillStyle = lg;
    g.fillRect(-0.115, -0.97, 0.21, 0.08);
    // 柄（木）
    lg = g.createLinearGradient(-0.11, 0, 0.1, 0);
    lg.addColorStop(0, '#4a2a14');
    lg.addColorStop(0.35, '#9a6338');
    lg.addColorStop(0.6, '#7a4a26');
    lg.addColorStop(1, '#3e2210');
    g.fillStyle = lg;
    F.roundRect(g, -0.11, -1.62, 0.21, 0.66, 0.07);
    g.fill();
    g.strokeStyle = 'rgba(30,15,5,0.35)';
    g.lineWidth = 0.008;
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      g.moveTo(-0.06 + k * 0.05, -1.58);
      g.quadraticCurveTo(-0.04 + k * 0.05, -1.3, -0.065 + k * 0.05, -1.0);
      g.stroke();
    }
    g.fillStyle = '#e6d4a8';
    for (const ry of [-1.45, -1.13]) {
      g.beginPath();
      g.arc(-0.005, ry, 0.022, 0, TAU);
      g.fill();
    }
    g.restore();
  };

  // 炎
  F.drawFlame = function (g, x, y, s, t, seed, flare) {
    const fl = 1 + 0.08 * F.wobble(t * 1.6, seed) + (flare || 0) * 0.5;
    const sway = s * 0.12 * F.wobble(t * 1.1, seed + 3);
    const h = s * 1.0 * fl, w = s * 0.24 * (1 + (flare || 0) * 0.2);
    const tipx = x + sway, tipy = y - h;
    // 外炎
    let lg = g.createLinearGradient(0, y + s * 0.08, 0, tipy);
    lg.addColorStop(0, 'rgba(90,120,255,0.55)');
    lg.addColorStop(0.18, 'rgba(255,170,60,0.85)');
    lg.addColorStop(0.6, 'rgba(255,140,40,0.75)');
    lg.addColorStop(1, 'rgba(255,110,30,0)');
    g.fillStyle = lg;
    g.beginPath();
    g.moveTo(x, y + s * 0.1);
    g.bezierCurveTo(x - w * 1.2, y - h * 0.05, x - w * 0.7 + sway * 0.3, y - h * 0.6, tipx, tipy);
    g.bezierCurveTo(x + w * 0.7 + sway * 0.3, y - h * 0.6, x + w * 1.2, y - h * 0.05, x, y + s * 0.1);
    g.fill();
    // 内炎
    const h2 = h * 0.72, w2 = w * 0.62;
    lg = g.createLinearGradient(0, y, 0, y - h2);
    lg.addColorStop(0, 'rgba(255,255,255,0.0)');
    lg.addColorStop(0.15, 'rgba(255,250,225,0.95)');
    lg.addColorStop(0.7, 'rgba(255,230,140,0.9)');
    lg.addColorStop(1, 'rgba(255,200,90,0)');
    g.fillStyle = lg;
    g.beginPath();
    g.moveTo(x, y + s * 0.02);
    g.bezierCurveTo(x - w2 * 1.2, y - h2 * 0.1, x - w2 * 0.6 + sway * 0.25, y - h2 * 0.65, x + sway * 0.7, y - h2);
    g.bezierCurveTo(x + w2 * 0.6 + sway * 0.25, y - h2 * 0.65, x + w2 * 1.2, y - h2 * 0.1, x, y + s * 0.02);
    g.fill();
  };

  // ろうそくを吊るす台車・ひも・S字フック
  function drawHanger(g, x, railY, hookY, s) {
    const m = L.m;
    const cw = m * 0.05, ch = m * 0.03;
    // ひも
    g.strokeStyle = '#2b2522';
    g.lineWidth = Math.max(1.5, m * 0.003);
    g.beginPath();
    g.moveTo(x, railY + ch * 0.6);
    g.lineTo(x, hookY - s * 0.035);
    g.stroke();
    // 台車
    const lg = g.createLinearGradient(0, railY - ch * 0.5, 0, railY + ch * 0.7);
    lg.addColorStop(0, '#3a3b3f');
    lg.addColorStop(0.4, '#8c8f94');
    lg.addColorStop(1, '#2c2d30');
    g.fillStyle = lg;
    F.roundRect(g, x - cw / 2, railY - ch * 0.15, cw, ch * 0.8, ch * 0.2);
    g.fill();
    g.fillStyle = '#1f2023';
    for (const dx of [-cw * 0.28, cw * 0.28]) {
      g.beginPath();
      g.arc(x + dx, railY - ch * 0.42, ch * 0.3, 0, TAU);
      g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (const dx of [-cw * 0.28, cw * 0.28]) {
      g.beginPath();
      g.arc(x + dx - ch * 0.08, railY - ch * 0.5, ch * 0.09, 0, TAU);
      g.fill();
    }
    // S字フック
    const hr = Math.max(4, s * 0.022);
    g.strokeStyle = '#b8bbc0';
    g.lineWidth = Math.max(1.6, s * 0.007);
    g.beginPath();
    g.arc(x, hookY - hr * 1.6, hr, Math.PI * 0.5, Math.PI * 2.1, false);
    g.stroke();
    g.beginPath();
    g.arc(x, hookY, hr, Math.PI * 1.5, Math.PI * 0.95, false);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.6)';
    g.lineWidth = Math.max(0.8, s * 0.0025);
    g.beginPath();
    g.arc(x, hookY, hr, Math.PI * 1.6, Math.PI * 2.1, false);
    g.stroke();
  }
  F.drawHanger = drawHanger;

  // 汎用パーティクル（きらきら）
  function addSparks(list, x, y, n, spread, colors) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const sp = spread * (0.3 + Math.random() * 0.9);
      list.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - spread * 0.3,
        life: 0,
        dur: 0.6 + Math.random() * 0.6,
        size: L.m * (0.02 + Math.random() * 0.025),
        col: colors ? colors[(Math.random() * colors.length) | 0] : null,
      });
    }
  }
  function updSparks(list, dt) {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life += dt / p.dur;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy = p.vy * 0.96 + L.H * 0.12 * dt;
      if (p.life >= 1) list.splice(i, 1);
    }
  }
  function drawSparks(g, list) {
    if (!list.length) return;
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const p of list) {
      const a = Math.sin(Math.PI * Math.min(1, p.life)) * 0.95;
      const s = p.size * (0.6 + 0.6 * Math.sin(Math.PI * p.life));
      g.globalAlpha = a;
      if (p.col) {
        g.fillStyle = F.rgb(p.col);
        g.beginPath();
        g.arc(p.x, p.y, s * 0.22, 0, TAU);
        g.fill();
      }
      g.drawImage(SP.spark, p.x - s, p.y - s, s * 2, s * 2);
    }
    g.restore();
  }
  F.sparks = { add: addSparks, upd: updSparks, draw: drawSparks };

  const BT = { s: 1, ox: 0, oy: 0 };
  function bt() {
    BT.s = F.TDPR;
    return BT;
  }
  F.bt = bt;

  // =========================================================
  // シーン1：ロウに浸す
  const Dip = (F.DipScene = {
    enter() {
      this.cd = new F.Candle([], (Math.random() * 1e9) | 0);
      this.cd.Rvis = this.cd.radius();
      this.x = L.W * 0.5;
      this.lower = 0; // 0..1 下げ具合
      this.phase = 'idle';
      this.pt = 0;
      this.vat = -1;
      this.fromX = this.x;
      this.queue = [];
      this.time = 0;
      this.idle = 0;
      this.ripples = [];
      this.drops = [];
      this.steam = [];
      this.sparks = [];
      this.hang = 0; // 吊るし下がった滴の成長
      this.dripT = 0;
      this.dotPop = [0, 0, 0, 0, 0, 0, 0, 0];
      this.vatGlow = [0, 0, 0, 0, 0, 0, 0];
      this.doneT = -1;
      this.swing = 0;
      this.swingV = 0;
      this.lastDripSnd = 0;
      for (let i = 0; i < 7; i++) for (let k = 0; k < 3; k++) this.spawnSteam(i, Math.random());
    },
    resize() {
      this.x = F.clamp(this.x, 0, L.W);
    },
    pending() {
      return this.cd.layers.length + this.queue.length + (this.phase !== 'idle' ? 1 : 0);
    },
    suggest() {
      const used = this.cd.layers;
      for (let k = 0; k < 7; k++) if (used.indexOf(k) < 0) return k;
      return used.length % 7;
    },
    request(i) {
      if (this.pending() >= 8) return;
      if (this.queue.length >= 2) return;
      this.queue.push(i);
      this.vatGlow[i] = 1;
      F.audio.pop();
    },
    onDown(x, y) {
      this.idle = 0;
      if (this.doneT >= 0) return;
      let best = 0, bd = 1e9;
      for (let i = 0; i < 7; i++) {
        const d = Math.abs(L.vatX[i] - x);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      this.request(best);
    },
    onMove() {},
    onUp() {},
    spawnSteam(i, life) {
      this.steam.push({
        x: L.vatX[i] + (Math.random() - 0.5) * L.vatRX * 1.1,
        y: L.vatY + (Math.random() - 0.3) * L.vatRY,
        vx: (Math.random() - 0.5) * L.m * 0.01,
        vy: -L.H * (0.03 + Math.random() * 0.025),
        life: life || 0,
        dur: 3 + Math.random() * 2,
        size: L.vatRX * (0.6 + Math.random() * 0.5),
        vat: i,
      });
    },
    liqY() {
      return L.vatY + L.liqDY;
    },
    topY() {
      const maxDrop = this.liqY() - L.dipTopY - L.dipSc * 0.03;
      return L.dipTopY + maxDrop * this.lower;
    },
    bottomY() {
      return this.topY() + L.dipSc * F.CE;
    },
    update(dt) {
      this.time += dt;
      this.idle += dt;
      const cd = this.cd;
      // 槽の光
      for (let i = 0; i < 7; i++) this.vatGlow[i] = Math.max(0, this.vatGlow[i] - dt * 1.5);
      for (let k = 0; k < 8; k++) this.dotPop[k] = Math.max(0, this.dotPop[k] - dt * 2);
      // 揺れ（移動で振り子のように）
      this.swingV += (-this.swing * 30 - this.swingV * 3.2) * dt;
      this.swing += this.swingV * dt;
      // 自動進行（ヒント→自動で浸す）
      if (this.phase === 'idle' && !this.queue.length && cd.layers.length < 8 && this.doneT < 0) {
        if (this.idle > 5 || (this.time > 30 && this.idle > 0.5)) {
          this.request(this.suggest());
          this.idle = 0;
        }
      }
      // 動作
      if (this.phase === 'idle' && this.queue.length) {
        this.vat = this.queue.shift();
        this.phase = 'move';
        this.pt = 0;
        this.fromX = this.x;
        this.moveDur = 0.25 + (Math.abs(L.vatX[this.vat] - this.x) / L.W) * 0.8;
      }
      if (this.phase === 'move') {
        this.pt += dt / this.moveDur;
        const e = F.easeInOut(this.pt);
        const nx = F.lerp(this.fromX, L.vatX[this.vat], e);
        this.swingV -= ((nx - this.x) / Math.max(dt, 1e-3)) * 0.0006 * dt * 60;
        this.x = nx;
        if (this.pt >= 1) {
          this.phase = 'down';
          this.pt = 0;
        }
      } else if (this.phase === 'down') {
        this.pt += dt / 0.6;
        const before = this.bottomY() > this.liqY();
        this.lower = F.easeInOut(this.pt);
        if (!before && this.bottomY() > this.liqY()) {
          F.audio.plunge();
          this.addRipple(3);
        }
        if (this.pt >= 1) {
          this.phase = 'hold';
          this.pt = 0;
          cd.layers.push(this.vat);
          cd.Rvis = cd.radius();
          cd.wet = 1;
          this.dotPop[cd.layers.length - 1] = 1;
          this.addRipple(2);
        }
      } else if (this.phase === 'hold') {
        this.pt += dt / 0.35;
        if (this.pt >= 1) {
          this.phase = 'up';
          this.pt = 0;
          F.audio.lift();
        }
      } else if (this.phase === 'up') {
        this.pt += dt / 0.8;
        this.lower = 1 - F.easeInOut(this.pt);
        cd.wet = 1;
        if (this.pt >= 1) {
          this.phase = 'idle';
          this.lower = 0;
          this.idle = 0;
          this.hang = 0.2;
          this.dripT = 0;
        }
      }
      if (this.phase !== 'up' && this.phase !== 'hold' && this.phase !== 'down') cd.wet = Math.max(0, cd.wet - dt / 2.6);
      // 底から垂れる滴
      if (cd.wet > 0.25 && this.bottomY() < this.liqY() - 2) {
        this.hang += dt * 2.2;
        if (this.hang >= 1) {
          this.hang = 0.15;
          this.drops.push({ x: this.x, y: this.bottomY() + L.dipSc * 0.02, vy: 0, col: cd.outer(), r: L.dipSc * 0.011, vat: this.vat });
        }
      } else {
        this.hang = Math.max(0, this.hang - dt);
      }
      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i];
        d.vy += L.H * 2.6 * dt;
        d.y += d.vy * dt;
        if (d.y >= this.liqY()) {
          this.drops.splice(i, 1);
          if (d.vat >= 0) this.ripples.push({ x: d.x, vat: d.vat, r: 0, life: 0, dur: 0.7, w: 0.6 });
          if (this.time - this.lastDripSnd > 0.12) {
            F.audio.drip();
            this.lastDripSnd = this.time;
          }
        }
      }
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const r = this.ripples[i];
        r.life += dt / r.dur;
        if (r.life >= 1) this.ripples.splice(i, 1);
      }
      // 湯気
      for (let i = this.steam.length - 1; i >= 0; i--) {
        const s = this.steam[i];
        s.life += dt / s.dur;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.life >= 1) {
          const v = s.vat;
          this.steam.splice(i, 1);
          this.spawnSteam(v, 0);
        }
      }
      F.sparks.upd(this.sparks, dt);
      // 8回浸したら次へ
      if (cd.layers.length >= 8 && this.phase === 'idle') {
        if (this.doneT < 0) {
          this.doneT = 0;
          F.sparks.add(this.sparks, this.x, L.dipTopY + L.dipSc * 0.5, 18, L.m * 0.5, null);
          F.audio.shine();
        }
        this.doneT += dt;
        if (this.doneT > 1.4 && cd.wet < 0.55) {
          F.go('peel', { cd, cx: this.x, topY: this.topY(), sc: L.dipSc, swing: this.swing });
        }
      }
    },
    addRipple(n) {
      for (let k = 0; k < n; k++) this.ripples.push({ x: this.x, vat: this.vat, r: 0, life: -k * 0.18, dur: 0.9, w: 1 });
    },
    drawBG(gb) {
      gb.drawImage(F.getBG('dip'), 0, 0, L.W, L.H);
    },
    draw(g) {
      const W = L.W, H = L.H;
      const t = this.time;
      // 槽のゆらめき・選択の光
      for (let i = 0; i < 7; i++) {
        const x = L.vatX[i], ly = this.liqY();
        g.globalAlpha = 0.18;
        const hx = x - L.vatRX * 0.25 + Math.sin(t * 0.7 + i) * L.vatRX * 0.08;
        g.drawImage(SP.hl, hx - L.vatRX * 0.3, ly - L.vatRY * 0.45, L.vatRX * 0.6, L.vatRY * 0.4);
        if (this.vatGlow[i] > 0) {
          g.globalAlpha = this.vatGlow[i] * 0.9;
          g.strokeStyle = '#fff6dc';
          g.lineWidth = Math.max(2, L.vatRY * 0.12);
          F.ellipse(g, x, L.vatY, L.vatRX * 1.1, L.vatRY * 1.14);
          g.stroke();
        }
      }
      g.globalAlpha = 1;
      // 波紋
      for (const r of this.ripples) {
        if (r.life < 0 || r.vat < 0) continue;
        const vx = L.vatX[r.vat];
        const R0 = this.cd.Rvis * L.dipSc;
        const rad = R0 * 1.1 + r.life * L.vatRX * 0.8 * r.w;
        g.save();
        F.ellipse(g, vx, this.liqY(), L.vatRX * 0.99, L.vatRY * 0.88);
        g.clip();
        g.strokeStyle = 'rgba(255,255,255,' + (0.45 * (1 - r.life)).toFixed(3) + ')';
        g.lineWidth = Math.max(1, L.vatRY * 0.06);
        F.ellipse(g, r.x, this.liqY(), rad, rad * L.vatRatio);
        g.stroke();
        g.restore();
      }
      // ろうそく
      const cd = this.cd;
      const sc = L.dipSc;
      const topY = this.topY();
      const cx = this.x;
      const hookY = topY - sc * 0.1;
      drawHanger(g, cx, L.railY, hookY, sc);
      const ly = this.liqY();
      const inVat = this.bottomY() > ly - 1;
      g.save();
      if (inVat) {
        const Rp = cd.Rvis * sc * 1.06;
        const clip = new Path2D();
        clip.rect(-10, -10, W + 20, ly + 10);
        clip.ellipse(cx, ly, Rp, Rp * L.vatRatio, 0, 0, TAU);
        g.clip(clip);
      }
      // 揺れ
      if (Math.abs(this.swing) > 0.0005) {
        g.translate(cx, hookY);
        g.rotate(this.swing);
        g.translate(-cx, -hookY);
      }
      const v = { cx, topY, sc, rot: 0, wickTop: hookY };
      F.renderCandle(g, cd, v, bt());
      g.setTransform(F.TDPR, 0, 0, F.TDPR, 0, 0);
      // 吊り下がる滴
      if (this.hang > 0.05 && !inVat) {
        const by = this.bottomY() + sc * 0.004;
        const hr = sc * 0.012 * Math.min(1, this.hang);
        g.fillStyle = F.rgb(F.shade(cd.outer(), 0.9));
        g.beginPath();
        g.moveTo(cx - hr * 0.6, by - hr * 0.2);
        g.quadraticCurveTo(cx, by - hr * 0.6, cx + hr * 0.6, by - hr * 0.2);
        g.arc(cx, by + hr * 0.6 * this.hang, hr, -0.2, Math.PI + 0.2);
        g.closePath();
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.7)';
        g.beginPath();
        g.arc(cx - hr * 0.35, by + hr * 0.4 * this.hang, hr * 0.25, 0, TAU);
        g.fill();
      }
      // ぬれたロウを伝う筋
      if (cd.wet > 0.05 && !inVat) {
        g.save();
        g.clip(F.bodyPath(cd, v));
        g.globalAlpha = cd.wet * 0.55;
        const R = cd.Rvis * sc;
        for (let k = 0; k < 4; k++) {
          const ph = (t * 0.45 + k * 0.27) % 1;
          const sx = cx + R * (-0.6 + k * 0.38);
          const sy = topY + sc * (0.1 + ph * 0.85);
          g.drawImage(SP.hl, sx - R * 0.08, sy - sc * 0.04, R * 0.16, sc * 0.08);
        }
        g.restore();
      }
      g.restore();
      // 液面とのふち
      if (inVat && this.topY() < ly) {
        const Rp = cd.Rvis * sc;
        const col = F.WAX[this.vat];
        g.strokeStyle = F.rgb(F.shade(col, 1.3), 0.85);
        g.lineWidth = Math.max(1.5, Rp * 0.12);
        F.ellipse(g, cx, ly, Rp * 1.12, Rp * 1.12 * L.vatRatio);
        g.stroke();
      }
      // 落ちる滴
      for (const d of this.drops) {
        g.fillStyle = F.rgb(F.shade(d.col, 0.92));
        g.beginPath();
        g.ellipse(d.x, d.y, d.r, d.r * (1.2 + Math.min(1, d.vy / H) * 0.8), 0, 0, TAU);
        g.fill();
      }
      // 湯気
      for (const s of this.steam) {
        const a = Math.sin(Math.PI * s.life) * 0.24;
        if (a <= 0.005) continue;
        g.globalAlpha = a;
        const sz = s.size * (0.6 + s.life * 1.2);
        g.drawImage(SP.steam, s.x - sz / 2, s.y - sz / 2, sz, sz);
      }
      g.globalAlpha = 1;
      F.sparks.draw(g, this.sparks);
      this.drawDots(g);
      // ヒント
      if (this.phase === 'idle' && !this.queue.length && this.idle > 2.2 && cd.layers.length < 8) {
        const i = this.suggest();
        const a = F.clamp((this.idle - 2.2) * 2, 0, 1);
        const ph = (this.idle * 1.4) % 1;
        const press = ph < 0.3 ? Math.sin((ph / 0.3) * Math.PI) : 0;
        const hx = L.vatX[i], hy = L.vatY + L.vatRY * 0.2 + press * L.m * 0.012;
        if (ph < 0.6) {
          g.strokeStyle = 'rgba(255,255,255,' + (0.6 * a * (1 - ph / 0.6)).toFixed(3) + ')';
          g.lineWidth = 3;
          const rr = L.m * (0.02 + (ph / 0.6) * 0.06);
          F.ellipse(g, L.vatX[i], L.vatY + L.vatRY * 0.2, rr, rr * 0.6);
          g.stroke();
        }
        F.drawHand(g, hx, hy, L.m * 0.13, a, -0.3);
      }
    },
    drawDots(g) {
      const n = 8;
      const cx = L.W / 2;
      for (let k = 0; k < n; k++) {
        const x = cx + (k - (n - 1) / 2) * L.dotGap;
        const y = L.dotY;
        const lay = this.cd.layers[k];
        if (lay === undefined) {
          g.strokeStyle = 'rgba(255,240,220,0.35)';
          g.lineWidth = Math.max(1.5, L.dotR * 0.18);
          g.beginPath();
          g.arc(x, y, L.dotR * 0.82, 0, TAU);
          g.stroke();
        } else {
          const s = L.dotR * (1 + this.dotPop[k] * 0.45);
          const col = F.WAX[lay];
          const rg = g.createRadialGradient(x - s * 0.35, y - s * 0.35, 0, x, y, s);
          rg.addColorStop(0, F.rgb(F.shade(col, 1.35)));
          rg.addColorStop(0.6, F.rgb(col));
          rg.addColorStop(1, F.rgb(F.shade(col, 0.7)));
          g.fillStyle = rg;
          g.beginPath();
          g.arc(x, y, s, 0, TAU);
          g.fill();
        }
      }
    },
  });

  // =========================================================
  // シーン2：めくる（カービング）
  const SWEET = 0.5; // 右手前
  const Peel = (F.PeelScene = {
    enter(arg) {
      const cd = (this.cd = arg.cd);
      cd.makePetals();
      cd.buildTextures();
      cd.wet = 0;
      this.from = { cx: arg.cx, topY: arg.topY, sc: arg.sc };
      this.swing0 = arg.swing || 0;
      this.t = 0;
      this.phase = 'zoom';
      this.pt = 0;
      this.rot = 0;
      this.spin = 0.24;
      this.idle = 0;
      this.pendingCut = 0;
      this.cutting = null;
      this.sparks = [];
      this.nub = null;
      this.knifeA = 0;
      this.knifeX = 0;
      this.knifeY = 0;
      this.sweep = -1;
      this.flame = 0;
      this.dragY = null;
      this.curlCount = 0;
      this.doneT = 0;
      this.firstCutAt = -1;
    },
    resize() {},
    view() {
      const e = this.phase === 'zoom' ? F.easeInOut(this.pt) : 1;
      return {
        cx: F.lerp(this.from.cx, L.peelCx, e),
        topY: F.lerp(this.from.topY, L.peelTopY, e),
        sc: F.lerp(this.from.sc, L.peelSc, e),
        rot: this.rot,
        sweep: this.sweep,
      };
    },
    remaining() {
      let n = 0;
      for (const p of this.cd.petals) if (p.state === 0) n++;
      return n;
    },
    pickPetal() {
      let best = null, bd = 1e9;
      for (const p of this.cd.petals) {
        if (p.state !== 0) continue;
        const a = F.wrapAngle(p.phi - this.rot);
        if (Math.cos(a) < 0.15) continue;
        const d = Math.abs(F.wrapAngle(a - SWEET));
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      return best;
    },
    startCut(p) {
      p.state = 1;
      p.cut = 0;
      p.lift = 0;
      this.cutting = p;
      if (this.firstCutAt < 0) this.firstCutAt = F.clock;
      F.audio.slice();
    },
    onDown(x, y) {
      this.idle = 0;
      this.dragY = y;
      this.dragX = x;
      if (this.phase !== 'carve') return;
      if (this.remaining() === 0) return;
      if (this.cutting) {
        this.pendingCut = Math.min(1, this.pendingCut + 1);
      } else {
        this.pendingCut = 1;
      }
    },
    onMove(x, y) {
      if (this.dragY === null) return;
      const d = Math.hypot(x - this.dragX, y - this.dragY);
      this.dragX = x;
      this.dragY = y;
      this.idle = 0;
      if (this.cutting && this.cutting.state === 1) this.cutting.cut = Math.min(1, this.cutting.cut + d / (L.H * 0.3));
    },
    onUp() {
      this.dragY = null;
    },
    update(dt) {
      this.t += dt;
      this.idle += dt;
      const cd = this.cd;
      F.sparks.upd(this.sparks, dt);
      if (this.phase === 'zoom') {
        this.pt += dt / 1.3;
        this.swing0 *= Math.pow(0.05, dt);
        F.bgDirty = true; // 背景を切り替え中
        if (this.pt >= 1) {
          this.pt = 0;
          this.phase = 'trim';
          F.dropBG('dip');
          F.audio.slice();
        }
      } else if (this.phase === 'trim') {
        // 底の丸い滴だまりを切り落とす
        this.pt += dt / 0.7;
        if (this.pt >= 0.55 && !this.nub) {
          const v = this.view();
          this.nub = { x: v.cx, y: v.topY + v.sc * F.CE, vy: 0, rotv: 2.5, rot: 0, r: cd.Rvis * v.sc * 0.75, land: false, a: 1 };
          cd.flat = 1;
        }
        if (this.pt >= 1) {
          this.pt = 0;
          this.phase = 'carve';
          this.idle = 0;
        }
      }
      if (this.nub) {
        const n = this.nub;
        if (!n.land) {
          n.vy += L.H * 2.4 * dt;
          n.y += n.vy * dt;
          n.rot += n.rotv * dt;
          if (n.y > L.tableY + L.H * 0.04) {
            n.y = L.tableY + L.H * 0.04;
            n.land = true;
            F.audio.drip();
          }
        } else {
          n.a = Math.max(0, n.a - dt * 0.6);
        }
      }
      // 回転
      let spin = this.spin;
      if (this.phase === 'carve' && this.pendingCut && !this.cutting && !this.pickPetal()) spin = 1.8;
      if (this.phase === 'glaze' || this.phase === 'admire' || this.phase === 'out') spin = 0.45;
      this.rot += spin * dt;
      // 放置したらヒント→自動
      // 切っている・めくれている間は「放置」とみなさない
      for (const p of cd.petals) if (p.state === 1 || p.state === 2) this.idle = Math.min(this.idle, 0.3);
      if (this.phase === 'carve' && !this.cutting && !this.pendingCut && this.remaining() > 0 && this.idle > 4) {
        this.pendingCut = 1;
        this.idle = 0;
      }
      if (this.phase === 'carve' && this.pendingCut && !this.cutting) {
        const p = this.pickPetal();
        if (p) {
          this.pendingCut = 0;
          this.startCut(p);
        }
      }
      // 切る・めくる
      for (const p of cd.petals) {
        if (p.state === 1) {
          p.cut = Math.min(1, p.cut + dt / 0.5);
          p.lift = 0.5 * p.cut;
          if (p.cut >= 1) {
            p.state = 2;
            p.t = 0;
            this.cutting = null;
            F.audio.curl(this.curlCount++);
          }
        } else if (p.state === 2) {
          p.t += dt / 1.05;
          p.P = 0.04 + 0.96 * F.easeOutBack(p.t, 1.6);
          p.lift = 0.5 * Math.max(0, 1 - p.t * 2.2);
          if (p.t >= 1) {
            p.state = 3;
            p.P = 1;
            p.lift = 0;
            p.sparkle = true;
          }
        }
      }
      // ナイフの位置
      if (this.cutting) {
        const p = this.cutting;
        const v = this.view();
        const pt = F.surfacePoint(cd, v, p.phi, p.yb + (1 - p.cut) * p.L);
        this.knifeX = pt.x;
        this.knifeY = pt.y;
        this.knifeA = Math.min(1, this.knifeA + dt * 8);
      } else if (this.knifeA > 0) {
        // 切り終えたら外へ引き抜きながら消える
        this.knifeA = Math.max(0, this.knifeA - dt * 5);
        this.knifeX += L.m * 0.5 * dt;
        this.knifeY -= L.m * 0.35 * dt;
      }
      // すべてめくれた → つや出し → 点火 → 余韻へ
      if (this.phase === 'carve' && this.remaining() === 0 && !this.cutting) {
        let allDone = true;
        for (const p of cd.petals) if (p.state !== 3) allDone = false;
        if (allDone) {
          this.doneT += dt;
          if (this.doneT > 0.7) {
            this.phase = 'glaze';
            this.pt = 0;
            F.audio.shine();
          }
        }
      } else if (this.phase === 'glaze') {
        this.pt += dt / 1.8;
        this.sweep = -0.1 + this.pt * 1.4;
        cd.gloss = F.smooth(this.pt);
        if (Math.random() < dt * 14) {
          const v = this.view();
          F.sparks.add(this.sparks, v.cx + (Math.random() - 0.5) * v.sc * 0.5, v.topY + v.sc * (this.sweep * 0.95) * F.CE, 1, L.m * 0.1, null);
        }
        if (this.pt >= 1) {
          this.sweep = -1;
          this.phase = 'admire';
          this.pt = 0;
        }
      } else if (this.phase === 'admire') {
        // できあがりをひと回り眺める
        this.pt += dt;
        if (this.pt > 1.6) {
          this.phase = 'out';
          this.pt = 0;
        }
      } else if (this.phase === 'out') {
        this.pt += dt / 0.9;
        F.fade = F.smooth(this.pt);
        if (this.pt >= 1) F.go('finale', { cd });
      }
    },
    drawBG(gb) {
      const W = L.W, H = L.H;
      if (this.phase === 'zoom') {
        const e = F.easeInOut(this.pt);
        if (F.bg.dip) gb.drawImage(F.getBG('dip'), 0, 0, W, H);
        gb.globalAlpha = e;
        gb.drawImage(F.getBG('peel'), 0, 0, W, H);
        gb.globalAlpha = 1;
      } else {
        gb.drawImage(F.getBG('peel'), 0, 0, W, H);
      }
    },
    draw(g) {
      const W = L.W, H = L.H;
      const cd = this.cd;
      const v = this.view();
      // 机の上の影
      const bl = F.getBlob();
      const sw = cd.Rvis * v.sc * 5.2;
      g.globalAlpha = 0.5 * (this.phase === 'zoom' ? this.pt : 1);
      g.drawImage(bl, v.cx - sw / 2, L.tableY + H * 0.01, sw, H * 0.06);
      g.globalAlpha = 1;
      // 切り落とした底
      if (this.nub && this.nub.a > 0) {
        const n = this.nub;
        g.save();
        g.globalAlpha = n.a;
        g.translate(n.x, n.y);
        g.rotate(n.rot);
        g.fillStyle = F.rgb(F.shade(cd.outer(), 0.85));
        g.beginPath();
        g.ellipse(0, 0, n.r, n.r * 0.45, 0, 0, Math.PI);
        g.closePath();
        g.fill();
        g.fillStyle = F.rgb(F.shade(cd.outer(), 1.1));
        F.ellipse(g, 0, 0, n.r, n.r * 0.22);
        g.fill();
        g.restore();
      }
      // 吊るし
      const hookY = v.topY - v.sc * 0.1;
      g.strokeStyle = '#2b2522';
      g.lineWidth = Math.max(1.5, L.m * 0.003);
      g.beginPath();
      g.moveTo(v.cx, -5);
      g.lineTo(v.cx, hookY - v.sc * 0.035);
      g.stroke();
      const hr = Math.max(4, v.sc * 0.022);
      g.strokeStyle = '#b8bbc0';
      g.lineWidth = Math.max(1.6, v.sc * 0.007);
      g.beginPath();
      g.arc(v.cx, hookY, hr, Math.PI * 1.5, Math.PI * 0.95, false);
      g.stroke();
      g.save();
      if (Math.abs(this.swing0) > 0.0005) {
        g.translate(v.cx, hookY);
        g.rotate(this.swing0);
        g.translate(-v.cx, -hookY);
      }
      v.wickTop = hookY;
      cd.burnt = false;
      F.renderCandle(g, cd, v, bt());
      g.setTransform(F.TDPR, 0, 0, F.TDPR, 0, 0);
      g.restore();
      // 底を切るナイフ
      if (this.phase === 'trim') {
        const k = F.easeInOut(this.pt / 0.6);
        const y = v.topY + v.sc * (F.CE - 0.02);
        const x = F.lerp(v.cx - v.sc * 0.35, v.cx + v.sc * 0.3, k);
        F.drawKnife(g, x, y, -1.45, v.sc * 0.3, F.clamp(1.2 - this.pt, 0, 1));
      }
      // 切っているナイフ
      if (this.knifeA > 0.01) {
        F.drawKnife(g, this.knifeX, this.knifeY, 0.22, v.sc * 0.32, this.knifeA);
      }
      // めくれた花びらのきらめき
      for (const p of cd.petals) {
        if (p.sparkle) {
          p.sparkle = false;
          F.sparks.add(this.sparks, p.tipX, p.tipY, 9, L.m * 0.35, null);
        }
      }
      F.sparks.draw(g, this.sparks);
      // ヒント：ろうそくの上をなぞる手
      if (this.phase === 'carve' && !this.cutting && this.remaining() > 0 && this.idle > 2.0) {
        const a = F.clamp((this.idle - 2.0) * 2, 0, 1);
        const ph = (this.idle * 0.7) % 1;
        const p = this.pickPetal() || cd.petals[0];
        const top = F.surfacePoint(cd, v, p.phi, p.yb + p.L * 0.95);
        const bot = F.surfacePoint(cd, v, p.phi, p.yb + p.L * 0.1);
        const k = F.easeInOut(F.clamp(ph / 0.7, 0, 1));
        const hx = F.lerp(top.x, bot.x, k), hy = F.lerp(top.y, bot.y, k);
        const fa = a * (ph < 0.8 ? 1 : 1 - (ph - 0.8) / 0.2);
        g.strokeStyle = 'rgba(255,250,235,' + (0.55 * fa).toFixed(3) + ')';
        g.lineWidth = Math.max(3, L.m * 0.008);
        g.lineCap = 'round';
        g.setLineDash([L.m * 0.012, L.m * 0.018]);
        g.beginPath();
        g.moveTo(top.x, top.y);
        g.lineTo(hx, hy);
        g.stroke();
        g.setLineDash([]);
        F.drawHand(g, hx, hy, L.m * 0.13, fa, -0.3);
      }
    },
  });

  // =========================================================
  // シーン3：余韻（並んだキャンドル）
  const STORE = 'f64-carving-candles-v1';
  const PRESETS = [
    { l: [6, 5, 4, 3, 2, 1, 0, 4], s: 1101 },
    { l: [0, 1, 2, 3, 4, 5, 6, 2], s: 2202 },
    { l: [2, 3, 4, 5, 6, 0, 1, 5], s: 3303 },
    { l: [4, 3, 2, 1, 0, 6, 5, 3], s: 4404 },
  ];
  function loadSaved() {
    try {
      const a = JSON.parse(localStorage.getItem(STORE) || '[]');
      return Array.isArray(a) ? a.filter((o) => o && Array.isArray(o.l) && o.l.length === 8) : [];
    } catch (e) {
      return [];
    }
  }
  function saveOne(cd) {
    try {
      const a = loadSaved();
      a.push({ l: cd.layers.slice(), s: cd.seed });
      while (a.length > 12) a.shift();
      localStorage.setItem(STORE, JSON.stringify(a));
    } catch (e) {}
  }

  const Fin = (F.FinaleScene = {
    enter(arg) {
      const hero = arg.cd;
      const prev = loadSaved();
      saveOne(hero);
      const others = prev.slice(-4).reverse();
      for (let k = 0; others.length < 4 && k < PRESETS.length; k++) others.push(PRESETS[k]);
      this.items = [];
      const order = [others[2], others[0], null, others[1], others[3]];
      for (let k = 0; k < 5; k++) {
        const o = order[k];
        let cd;
        if (o) {
          cd = new F.Candle(o.l, o.s);
          cd.finishAll();
          cd.buildTextures();
        } else {
          cd = hero;
          cd.finishAll();
        }
        cd.burnt = false;
        // 主役から順に、となりへ火が移っていく
        const litAt = [2.5, 1.7, 0.9, 2.0, 2.8][k];
        this.items.push({ cd, hero: !o, k, litAt, lit: 0 });
      }
      this.t = 0;
      this.btnA = 0;
      this.idle = 0;
      this.sparks = [];
      this.baked = false; // 全部灯ったら、ろうそく・映り込み・壁の明かりを下層に焼き込む
      this.layoutItems();
    },
    layoutItems() {
      const W = L.W, H = L.H;
      const heroSc = L.port ? Math.min(H * 0.34, W * 0.38) : Math.min(H * 0.42, W * 0.3);
      const xs = [0.12, 0.31, 0.5, 0.69, 0.88];
      const b0 = L.port ? 0.72 : 0.85, b1 = L.port ? 0.675 : 0.8, b2 = L.port ? 0.645 : 0.765;
      for (const it of this.items) {
        const k = it.k;
        const sc = it.hero ? heroSc : heroSc * (k === 1 || k === 3 ? 0.8 : 0.7);
        const base = H * (it.hero ? b0 : k === 1 || k === 3 ? b1 : b2);
        it.sc = sc;
        it.x = W * xs[k];
        it.sp = F.candleSprite(it.cd, sc, F.DPR, 0.35 + k * 0.9);
        it.left = it.x - it.sp.cx;
        it.top = base - it.sp.baseY;
        it.fx = it.left + it.sp.wickX;
        it.fy = it.top + it.sp.wickY;
        it.flare = 0;
        it.seed = k * 1.7 + 0.3;
        it.bob = it.hero ? 1 : 0;
      }
      // 奥から描く
      this.drawOrder = this.items.slice().sort((a, b) => (a.hero ? 1 : 0) - (b.hero ? 1 : 0) || a.sc - b.sc);
    },
    resize() {
      this.layoutItems();
      for (const it of this.items) if (it.lit > 0) it.lit = 1;
    },
    onDown(x, y) {
      this.idle = 0;
      if (this.btnA > 0.5 && Math.hypot(x - L.btnX, y - L.btnY) < L.btnR * 1.5) {
        F.audio.pop();
        F.go('dip');
        return;
      }
      // いちばん近いろうそくの炎がゆらっ
      let best = null, bd = 1e9;
      for (const it of this.items) {
        const d = Math.abs(it.x - x);
        if (d < bd) {
          bd = d;
          best = it;
        }
      }
      if (best) {
        if (best.lit === 0) best.litAt = this.t;
        best.flare = 1;
        F.audio.bell(best.k * 2 + 1);
        F.sparks.add(this.sparks, best.fx, best.fy - best.sc * 0.05, 6, L.m * 0.25, null);
      }
    },
    onMove() {},
    onUp() {},
    update(dt) {
      this.t += dt;
      this.idle += dt;
      if (F.fade > 0) F.fade = Math.max(0, F.fade - dt / 1.0);
      if (this.t > 3.6) this.btnA = Math.min(1, this.btnA + dt * 2);
      for (const it of this.items) {
        it.flare = Math.max(0, it.flare - dt * 1.2);
        it.bob = Math.max(0, it.bob - dt * 0.8);
        if (this.t >= it.litAt && it.lit === 0) {
          it.lit = 0.001;
          if (it.hero) {
            F.audio.light();
            F.sparks.add(this.sparks, it.fx, it.fy, 10, L.m * 0.3, null);
          } else F.audio.bell(it.k * 2 + 2);
          if (it.k === 4) F.audio.chord();
        }
        if (it.lit > 0) it.lit = Math.min(1, it.lit + dt / 0.7);
      }
      if (this.t < 1.2 && Math.random() < dt * 20) {
        const h = this.items[2];
        F.sparks.add(this.sparks, h.x + (Math.random() - 0.5) * h.sc * 0.6, h.top + h.sp.baseY - h.sc * Math.random() * 0.8, 1, L.m * 0.15, null);
      }
      F.sparks.upd(this.sparks, dt);
      if (!this.baked && this.t > 3.6) {
        let all = true;
        for (const it of this.items) if (it.lit < 1 || it.bob > 0) all = false;
        if (all) {
          this.baked = true;
          F.bgDirty = true;
        }
      }
    },
    drawBG(gb) {
      gb.drawImage(F.getBG('finale'), 0, 0, L.W, L.H);
      if (this.baked) this.drawStatic(gb, true);
    },
    draw(g) {
      if (!this.baked) this.drawStatic(g, false);
      this.drawLive(g);
    },
    drawStatic(g, baked) {
      const W = L.W, H = L.H;
      const t = baked ? 0 : this.t;
      // 壁を照らす灯り
      g.save();
      g.globalCompositeOperation = 'lighter';
      for (const it of this.items) {
        if (it.lit <= 0) continue;
        const s = it.sc * (2.4 + it.flare * 0.6) * (0.4 + 0.6 * F.smooth(it.lit));
        g.globalAlpha = (0.32 + 0.05 * F.wobble(t * 2.3, it.seed)) * F.smooth(it.lit);
        g.drawImage(SP.glow, it.fx - s / 2, it.fy - s * 0.5, s, s);
      }
      g.restore();
      // 机への映り込み
      for (const it of this.drawOrder) {
        const sp = it.sp;
        const baseY = it.top + sp.baseY;
        g.save();
        g.globalAlpha = 0.16;
        g.translate(0, baseY * 2 + it.sc * 0.03);
        g.scale(1, -1);
        g.drawImage(sp.canvas, it.left, it.top, sp.w, sp.h);
        g.restore();
      }
      // 映り込みを机の色でぼかす
      const ry0 = L.finTable + (H - L.finTable) * 0.3;
      const lg = g.createLinearGradient(0, ry0, 0, H);
      lg.addColorStop(0, 'rgba(30,18,10,0)');
      lg.addColorStop(1, 'rgba(20,12,7,0.85)');
      g.fillStyle = lg;
      g.fillRect(0, ry0, W, H - ry0);
      // ろうそく
      for (const it of this.drawOrder) {
        const sp = it.sp;
        let dy = 0;
        if (it.hero && it.bob > 0) dy = -Math.sin(it.bob * Math.PI) * H * 0.02;
        g.drawImage(sp.canvas, it.left, it.top + dy, sp.w, sp.h);
      }
    },
    drawLive(g) {
      const t = this.t;
      // 炎のまわりの明かり（小さくゆらぐ）
      for (const it of this.drawOrder) {
        if (it.lit <= 0) continue;
        const k = F.easeOutBack(it.lit, 2.2);
        // こげた芯の先
        g.strokeStyle = '#2a1e18';
        g.lineWidth = Math.max(1.3, it.sc * 0.011);
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(it.fx - it.sc * 0.004, it.fy + it.sc * 0.03);
        g.lineTo(it.fx, it.fy);
        g.stroke();
        g.save();
        g.globalCompositeOperation = 'lighter';
        const s = it.sc * 0.5 * k;
        g.globalAlpha = 0.5 * Math.min(1, it.lit * 2);
        g.drawImage(SP.glow, it.fx - s / 2, it.fy - s * 0.6, s, s);
        g.restore();
        F.drawFlame(g, it.fx, it.fy, it.sc * 0.085 * k, t + it.seed * 3, it.seed, it.flare);
      }
      F.sparks.draw(g, this.sparks);
      // もう一回ボタン
      if (this.btnA > 0) this.drawButton(g);
    },
    drawButton(g) {
      const a = this.btnA;
      const x = L.btnX, y = L.btnY, r = L.btnR * (1 + 0.05 * Math.sin(this.t * 3.2));
      g.save();
      g.globalAlpha = a;
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.beginPath();
      g.arc(x + r * 0.06, y + r * 0.1, r, 0, TAU);
      g.fill();
      const rg = g.createRadialGradient(x - r * 0.3, y - r * 0.4, 0, x, y, r);
      rg.addColorStop(0, '#fffaf0');
      rg.addColorStop(1, '#f1d9b4');
      g.fillStyle = rg;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
      // 白い芯のろうそく（＝もういちど）
      const cw = r * 0.2, ch = r * 0.78;
      const cy = y + r * 0.08;
      g.fillStyle = '#f8f3e7';
      g.strokeStyle = 'rgba(90,60,40,0.6)';
      g.lineWidth = Math.max(1.2, r * 0.05);
      F.roundRect(g, x - cw / 2, cy - ch / 2, cw, ch, cw * 0.4);
      g.fill();
      g.stroke();
      g.strokeStyle = '#5b4636';
      g.beginPath();
      g.moveTo(x, cy - ch / 2);
      g.lineTo(x, cy - ch / 2 - r * 0.14);
      g.stroke();
      // くるっと矢印
      g.strokeStyle = '#d0682c';
      g.lineWidth = Math.max(2, r * 0.1);
      g.lineCap = 'round';
      g.beginPath();
      g.arc(x, y, r * 0.66, -Math.PI * 0.2, Math.PI * 1.15);
      g.stroke();
      const ea = Math.PI * 1.15;
      const ex = x + Math.cos(ea) * r * 0.66, ey = y + Math.sin(ea) * r * 0.66;
      g.fillStyle = '#d0682c';
      g.beginPath();
      g.moveTo(ex + r * 0.17, ey + r * 0.05);
      g.lineTo(ex - r * 0.12, ey + r * 0.14);
      g.lineTo(ex - r * 0.02, ey - r * 0.18);
      g.closePath();
      g.fill();
      g.restore();
      // ヒント
      if (this.idle > 6) {
        const ph = (this.idle * 1.4) % 1;
        const press = ph < 0.3 ? Math.sin((ph / 0.3) * Math.PI) : 0;
        F.drawHand(g, x + r * 0.2, y + r * 0.2 + press * L.m * 0.01, L.m * 0.11, F.clamp((this.idle - 6) * 2, 0, 1), -0.3);
      }
    },
  });
})();
