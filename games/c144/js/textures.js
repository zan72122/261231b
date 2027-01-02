/* しびれあしで おしょうこう 3D — 実行時プロシージャルPBRテクスチャ生成モジュール
 * Sobelタンジェント空間法線マップ（normalMap）＋粗さマップ（roughnessMap）＋アルベド／発光マップ（全16種）
 */
(function () {
  'use strict';

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeCanvas(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  }

  // 3×3 Sobelフィルタによるシームレス・タンジェント空間法線マップ生成
  function heightToNormalCanvas(heightCanvas, strength) {
    const w = heightCanvas.width;
    const h = heightCanvas.height;
    const srcCtx = heightCanvas.getContext('2d');
    const src = srcCtx.getImageData(0, 0, w, h).data;

    const outCanvas = makeCanvas(w);
    const outCtx = outCanvas.getContext('2d');
    const outImg = outCtx.createImageData(w, h);
    const dst = outImg.data;
    const k = (strength || 2.0) / 255.0;
    const wm = w - 1;
    const hm = h - 1;
    const isPow2 = (w & wm) === 0 && (h & hm) === 0;

    for (let y = 0; y < h; y++) {
      const ym = (y === 0 ? h - 1 : y - 1) * w;
      const yc = y * w;
      const yp = (y === h - 1 ? 0 : y + 1) * w;
      for (let x = 0; x < w; x++) {
        const xm = x === 0 ? w - 1 : x - 1;
        const xp = x === w - 1 ? 0 : x + 1;
        const tl = src[(ym + xm) << 2];
        const t  = src[(ym + x)  << 2];
        const tr = src[(ym + xp) << 2];
        const l  = src[(yc + xm) << 2];
        const r  = src[(yc + xp) << 2];
        const bl = src[(yp + xm) << 2];
        const b  = src[(yp + x)  << 2];
        const br = src[(yp + xp) << 2];

        const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
        const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

        let nx = -dX * k;
        let ny = dY * k;
        let nz = 1.0;
        const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
        nx *= invLen;
        ny *= invLen;
        nz *= invLen;

        const idx = (y * w + x) << 2;
        dst[idx]     = ((nx * 0.5 + 0.5) * 255) | 0;
        dst[idx + 1] = ((ny * 0.5 + 0.5) * 255) | 0;
        dst[idx + 2] = ((nz * 0.5 + 0.5) * 255) | 0;
        dst[idx + 3] = 255;
      }
    }
    outCtx.putImageData(outImg, 0, 0);
    return outCanvas;
  }

  let globalAniso = 8;

  function toTexture(canvas, isColor, repeatX, repeatY, clampEdge) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.wrapT = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.anisotropy = globalAniso;
    if (isColor) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  // 1. 畳表（熟成い草織り目・異方性反射対応）1024×1024・repeat(1, 1)
  function createTatamiTextures() {
    const size = 1024;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(101);

    // 熟成い草ベース（中央：琥珀若草 #848b48 → 外縁：青みが残る深若草 #637338）
    const baseGrad = col.createRadialGradient(size * 0.5, size * 0.5, size * 0.08, size * 0.5, size * 0.5, size * 0.68);
    baseGrad.addColorStop(0.0, '#848b48');
    baseGrad.addColorStop(0.58, '#758240');
    baseGrad.addColorStop(1.0, '#637338');
    col.fillStyle = baseGrad;
    col.fillRect(0, 0, size, size);

    hgt.fillStyle = '#808080';
    hgt.fillRect(0, 0, size, size);
    rough.fillStyle = '#c8c8c8';
    rough.fillRect(0, 0, size, size);

    // 短辺256目（reedH = 4px）：蒲鉾断面ハイト＋1本ごとの色相・明度ゆらぎ（±14）
    const reedH = 4;
    for (let y = 0; y < size; y += reedH) {
      const ny = (y - size * 0.5) / (size * 0.5);
      const centerSun = Math.max(0, 1 - ny * ny * 0.85);
      const shade = (rand() - 0.5) * 28;
      const hueShift = (rand() - 0.5) * 10;

      const r = Math.max(66, Math.min(164, 108 + centerSun * 24 + shade + hueShift));
      const g = Math.max(82, Math.min(172, 120 + centerSun * 20 + shade * 0.92));
      const b = Math.max(38, Math.min(104, 58 + centerSun * 14 + shade * 0.55 - hueShift * 0.4));

      col.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},0.68)`;
      col.fillRect(0, y, size, 3);
      // 繊維ハイライト細線と谷の影
      col.fillStyle = 'rgba(182, 188, 118, 0.22)';
      col.fillRect(0, y + 1, size, 1);
      col.fillStyle = 'rgba(38, 48, 18, 0.46)';
      col.fillRect(0, y + 3, size, 1);

      // 非対称蒲鉾断面（隣り合う畳を180度回転した際に目向き反射差が出る）
      hgt.fillStyle = '#b4b4b4';
      hgt.fillRect(0, y, size, 1);
      hgt.fillStyle = '#eeeeee';
      hgt.fillRect(0, y + 1, size, 1);
      hgt.fillStyle = '#9c9c9c';
      hgt.fillRect(0, y + 2, size, 1);
      hgt.fillStyle = '#2c2c2c';
      hgt.fillRect(0, y + 3, size, 1);

      // 繊維頂部 roughness 0.68 (173)、谷間 0.95 (242)
      const crestR = (173 + (rand() - 0.5) * 16) | 0;
      rough.fillStyle = `rgb(${crestR},${crestR},${crestR})`;
      rough.fillRect(0, y, size, 3);
      rough.fillStyle = 'rgb(242,242,242)';
      rough.fillRect(0, y + 3, size, 1);
    }

    // 縦方向の経糸（たていと）締め筋：32px間隔・幅3px
    for (let x = 14; x < size; x += 32) {
      col.fillStyle = 'rgba(42, 52, 22, 0.26)';
      col.fillRect(x, 0, 3, size);
      col.fillStyle = 'rgba(164, 170, 108, 0.12)';
      col.fillRect(x + 3, 0, 1, size);

      hgt.fillStyle = 'rgba(36, 36, 36, 0.48)';
      hgt.fillRect(x, 0, 3, size);

      rough.fillStyle = 'rgba(232, 232, 232, 0.55)';
      rough.fillRect(x, 0, 3, size);
    }

    // 中央の歩行・正座擦れ領域に微かな植物蝋の艶（roughness 0.62 相当 ≈ 158）
    const wearG = rough.createRadialGradient(size * 0.5, size * 0.5, size * 0.05, size * 0.5, size * 0.5, size * 0.44);
    wearG.addColorStop(0.0, 'rgba(142, 142, 142, 0.34)');
    wearG.addColorStop(1.0, 'rgba(175, 175, 175, 0.0)');
    rough.fillStyle = wearG;
    rough.fillRect(0, 0, size, size);

    const normC = heightToNormalCanvas(hgtC, 2.8);
    return {
      map: toTexture(colC, true, 1, 1),
      normalMap: toTexture(normC, false, 1, 1),
      bumpMap: toTexture(hgtC, false, 1, 1),
      roughnessMap: toTexture(roughC, false, 1, 1)
    };
  }

  // 2. 畳縁専用・金襴亀甲菱小菊連続文様 512×512
  function createTatamiBeriTextures() {
    const size = 512;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(155);

    // 濃紺緑の綾織り地 (#172922)
    col.fillStyle = '#172922';
    col.fillRect(0, 0, size, size);
    hgt.fillStyle = '#686868';
    hgt.fillRect(0, 0, size, size);
    // 地糸 roughness 0.84 (214)
    rough.fillStyle = 'rgb(214,214,214)';
    rough.fillRect(0, 0, size, size);

    // 綾織り斜め畝
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        const diag = ((x + y) >> 2) % 3 === 0;
        if (diag) {
          col.fillStyle = 'rgba(38, 66, 54, 0.45)';
          col.fillRect(x, y, 3, 3);
          hgt.fillStyle = '#888888';
          hgt.fillRect(x, y, 3, 3);
        }
      }
    }

    // 64px周期の亀甲菱・小菊連続文様（金茶 #c89e46 ＋ 浅葱 #3c6e5a）
    const step = 64;
    for (let cy = 0; cy <= size; cy += step) {
      for (let cx = 0; cx <= size; cx += step) {
        for (let pass = 0; pass < 2; pass++) {
          const px = cx + (pass === 1 ? step * 0.5 : 0);
          const py = cy + (pass === 1 ? step * 0.5 : 0);
          const rOuter = step * 0.42;
          const rInner = step * 0.25;

          // 外菱（浅葱縁）
          col.strokeStyle = '#3c6e5a';
          col.lineWidth = 3.2;
          col.beginPath();
          col.moveTo(px, py - rOuter);
          col.lineTo(px + rOuter, py);
          col.lineTo(px, py + rOuter);
          col.lineTo(px - rOuter, py);
          col.closePath();
          col.stroke();

          hgt.strokeStyle = '#b4b4b4';
          hgt.lineWidth = 3.2;
          hgt.beginPath();
          hgt.moveTo(px, py - rOuter);
          hgt.lineTo(px + rOuter, py);
          hgt.lineTo(px, py + rOuter);
          hgt.lineTo(px - rOuter, py);
          hgt.closePath();
          hgt.stroke();

          // 内菱と金糸小菊（金茶 #c89e46 / roughness 0.34 = 87）
          col.strokeStyle = '#d4aa4f';
          col.lineWidth = 2.4;
          col.beginPath();
          col.moveTo(px, py - rInner);
          col.lineTo(px + rInner, py);
          col.lineTo(px, py + rInner);
          col.lineTo(px - rInner, py);
          col.closePath();
          col.stroke();

          hgt.strokeStyle = '#e8e8e8';
          hgt.lineWidth = 2.4;
          hgt.beginPath();
          hgt.moveTo(px, py - rInner);
          hgt.lineTo(px + rInner, py);
          hgt.lineTo(px, py + rInner);
          hgt.lineTo(px - rInner, py);
          hgt.closePath();
          hgt.stroke();

          rough.strokeStyle = 'rgb(87,87,87)';
          rough.lineWidth = 2.8;
          rough.beginPath();
          rough.moveTo(px, py - rInner);
          rough.lineTo(px + rInner, py);
          rough.lineTo(px, py + rInner);
          rough.lineTo(px - rInner, py);
          rough.closePath();
          rough.stroke();

          // 中央8弁小菊花芯
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            const kx = px + Math.cos(a) * 6.5;
            const ky = py + Math.sin(a) * 6.5;
            col.fillStyle = '#e2ba5e';
            col.beginPath(); col.arc(kx, ky, 2.3, 0, Math.PI * 2); col.fill();
            hgt.fillStyle = '#f2f2f2';
            hgt.beginPath(); hgt.arc(kx, ky, 2.3, 0, Math.PI * 2); hgt.fill();
            rough.fillStyle = 'rgb(82,82,82)';
            rough.beginPath(); rough.arc(kx, ky, 2.5, 0, Math.PI * 2); rough.fill();
          }
          col.fillStyle = '#ffe08a';
          col.beginPath(); col.arc(px, py, 3.0, 0, Math.PI * 2); col.fill();
        }
      }
    }

    // 両端の耳織り金線
    [10, size - 14].forEach((ex) => {
      col.fillStyle = '#c89e46';
      col.fillRect(ex, 0, 4, size);
      hgt.fillStyle = '#ececec';
      hgt.fillRect(ex, 0, 4, size);
      rough.fillStyle = 'rgb(86,86,86)';
      rough.fillRect(ex, 0, 4, size);
    });

    // わずかな織り糸ノイズ
    for (let i = 0; i < 900; i++) {
      const x = rand() * size, y = rand() * size;
      col.fillStyle = 'rgba(255,235,170,0.08)';
      col.fillRect(x, y, 2, 1);
    }

    const normC = heightToNormalCanvas(hgtC, 2.0);
    return {
      map: toTexture(colC, true, 1, 1),
      normalMap: toTexture(normC, false, 1, 1),
      bumpMap: toTexture(hgtC, false, 1, 1),
      roughnessMap: toTexture(roughC, false, 1, 1)
    };
  }

  // 3. お堂の拭漆・蝋引き欅板床（6列乱尺継ぎ目・蝋艶帯・歩行擦り傷320本）1024×1024・repeat(6, 10)
  function createWoodFloorTextures() {
    const size = 1024;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(202);

    col.fillStyle = '#4f2812';
    col.fillRect(0, 0, size, size);
    hgt.fillStyle = '#888888';
    hgt.fillRect(0, 0, size, size);
    rough.fillStyle = 'rgb(96,96,96)';
    rough.fillRect(0, 0, size, size);

    const numCols = 6;
    const colW = size / numCols; // ~170.67px
    const jointOffsets = [290, 680, 430, 750, 340, 560];

    for (let c = 0; c < numCols; c++) {
      const px = Math.round(c * colW);
      const pw = Math.round((c + 1) * colW) - px;
      const jy = jointOffsets[c];

      // 乱尺の上板・下板それぞれに明度差 ±18% を与える
      const segments = [[0, jy], [jy, size]];
      segments.forEach(([y0, y1]) => {
        const vFactor = 0.84 + rand() * 0.34;
        const rBase = Math.min(126, Math.max(54, (82 * vFactor) | 0));
        const gBase = Math.min(74, Math.max(26, (43 * vFactor) | 0));
        const bBase = Math.min(40, Math.max(11, (20 * vFactor) | 0));

        col.fillStyle = `rgb(${rBase},${gBase},${bBase})`;
        col.fillRect(px, y0, pw - 3, y1 - y0);

        // 板中央の蝋引き艶帯（グレースケール 46〜70 = 実効 roughness 0.18〜0.28）と端の埃溜まり（175 = 0.68）
        const rg = rough.createLinearGradient(px, 0, px + pw, 0);
        rg.addColorStop(0.0, 'rgb(168,168,168)');
        rg.addColorStop(0.18, 'rgb(64,64,64)');
        rg.addColorStop(0.50, 'rgb(48,48,48)');
        rg.addColorStop(0.82, 'rgb(66,66,66)');
        rg.addColorStop(1.0, 'rgb(175,175,175)');
        rough.fillStyle = rg;
        rough.fillRect(px, y0, pw - 3, y1 - y0);

        // 古欅の板目曲線 50本／枚
        col.save();
        hgt.save();
        rough.save();
        col.beginPath(); col.rect(px, y0, pw - 3, y1 - y0); col.clip();
        hgt.beginPath(); hgt.rect(px, y0, pw - 3, y1 - y0); hgt.clip();
        rough.beginPath(); rough.rect(px, y0, pw - 3, y1 - y0); rough.clip();

        const knotX = px + pw * (0.28 + rand() * 0.44);
        const knotY = y0 + (y1 - y0) * (0.25 + rand() * 0.5);

        for (let i = 0; i < 50; i++) {
          const xStart = px + (i / 50) * pw + (rand() - 0.5) * 8;
          const amp = 5 + rand() * 16;
          const freq = 0.008 + rand() * 0.014;
          const phase = rand() * Math.PI * 2;
          const isDark = i % 3 !== 1;
          const lw = 0.9 + rand() * 1.9;

          col.strokeStyle = isDark ? 'rgba(34, 14, 5, 0.36)' : 'rgba(136, 78, 38, 0.24)';
          col.lineWidth = lw;
          hgt.strokeStyle = isDark ? 'rgba(58, 58, 58, 0.34)' : 'rgba(168, 168, 168, 0.24)';
          hgt.lineWidth = lw;
          rough.strokeStyle = isDark ? 'rgba(112, 112, 112, 0.25)' : 'rgba(52, 52, 52, 0.22)';
          rough.lineWidth = lw + 0.6;

          col.beginPath(); hgt.beginPath(); rough.beginPath();
          for (let y = y0; y <= y1; y += 12) {
            const dyK = (y - knotY) / 68;
            const knotPull = Math.exp(-dyK * dyK) * (xStart < knotX ? -10 : 10);
            const xx = xStart + Math.sin(y * freq + phase) * amp + knotPull;
            if (y === y0) {
              col.moveTo(xx, y); hgt.moveTo(xx, y); rough.moveTo(xx, y);
            } else {
              col.lineTo(xx, y); hgt.lineTo(xx, y); rough.lineTo(xx, y);
            }
          }
          col.stroke(); hgt.stroke(); rough.stroke();
        }

        // 木節（節穴の濃色渦）
        if (rand() > 0.35) {
          const kg = col.createRadialGradient(knotX, knotY, 1, knotX, knotY, 11);
          kg.addColorStop(0.0, 'rgba(26, 10, 3, 0.72)');
          kg.addColorStop(0.6, 'rgba(52, 22, 8, 0.32)');
          kg.addColorStop(1.0, 'rgba(68, 34, 14, 0.0)');
          col.fillStyle = kg;
          col.beginPath(); col.ellipse(knotX, knotY, 8, 14, 0, 0, Math.PI * 2); col.fill();
        }

        col.restore();
        hgt.restore();
        rough.restore();
      });

      // 横方向の乱尺板継ぎ目（目地溝3px＋木口暗色）
      col.fillStyle = '#1b0b04';
      col.fillRect(px, jy - 1, pw, 3);
      col.fillStyle = 'rgba(28, 12, 5, 0.38)';
      col.fillRect(px, jy - 5, pw, 11);
      hgt.fillStyle = '#1a1a1a';
      hgt.fillRect(px, jy - 1, pw, 3);
      rough.fillStyle = 'rgb(180,180,180)';
      rough.fillRect(px, jy - 3, pw, 7);

      // 縦方向の板間目地溝 3px
      col.fillStyle = '#1c0b04';
      col.fillRect(px + pw - 3, 0, 3, size);
      hgt.fillStyle = '#181818';
      hgt.fillRect(px + pw - 3, 0, 3, size);
      rough.fillStyle = 'rgb(178,178,178)';
      rough.fillRect(px + pw - 3, 0, 3, size);
    }

    // 歩行擦り傷・引き傷 320本（長さ18〜65px、幅1〜2px、微小凹み＋roughness 155）
    for (let s = 0; s < 320; s++) {
      const sx = rand() * size;
      const sy = rand() * size;
      const sLen = 18 + rand() * 47;
      const sAng = (rand() - 0.5) * Math.PI * 0.85 + (rand() > 0.35 ? Math.PI * 0.5 : 0);
      const ex = sx + Math.cos(sAng) * sLen;
      const ey = sy + Math.sin(sAng) * sLen;
      const sw = 1.0 + rand() * 1.1;

      col.strokeStyle = rand() > 0.4 ? 'rgba(132, 86, 50, 0.24)' : 'rgba(32, 14, 6, 0.26)';
      col.lineWidth = sw;
      col.beginPath(); col.moveTo(sx, sy); col.lineTo(ex, ey); col.stroke();

      hgt.strokeStyle = 'rgba(42, 42, 42, 0.48)';
      hgt.lineWidth = sw;
      hgt.beginPath(); hgt.moveTo(sx, sy); hgt.lineTo(ex, ey); hgt.stroke();

      rough.strokeStyle = 'rgba(155, 155, 155, 0.65)';
      rough.lineWidth = sw + 0.6;
      rough.beginPath(); rough.moveTo(sx, sy); rough.lineTo(ex, ey); rough.stroke();
    }

    const normC = heightToNormalCanvas(hgtC, 2.2);
    return {
      map: toTexture(colC, true, 6, 10),
      normalMap: toTexture(normC, false, 6, 10),
      bumpMap: toTexture(hgtC, false, 6, 10),
      roughnessMap: toTexture(roughC, false, 6, 10)
    };
  }

  // 4. 丸柱・梁用の継ぎ目なし通し柾目古材（下部手擦れ艶＆経年黒ずみつき）1024×1024
  function createPillarWoodTextures() {
    const size = 1024;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(258);

    // 上部〜下部（V < 0.22 すなわち canvas y > 0.78*size）の経年黒ずみグラデーション
    const vg = col.createLinearGradient(0, 0, 0, size);
    vg.addColorStop(0.0, '#4a2915');
    vg.addColorStop(0.55, '#59331a');
    vg.addColorStop(0.78, '#4e2b16');
    vg.addColorStop(1.0, '#2c160a');
    col.fillStyle = vg;
    col.fillRect(0, 0, size, size);

    hgt.fillStyle = '#848484';
    hgt.fillRect(0, 0, size, size);

    // 下部手擦れ領域は艶やかに（roughness低め）
    const rg = rough.createLinearGradient(0, 0, 0, size);
    rg.addColorStop(0.0, 'rgb(138,138,138)');
    rg.addColorStop(0.76, 'rgb(120,120,120)');
    rg.addColorStop(1.0, 'rgb(74,74,74)');
    rough.fillStyle = rg;
    rough.fillRect(0, 0, size, size);

    // 継ぎ目なしの連続縦柾目・年輪曲線 180本
    for (let i = 0; i < 180; i++) {
      const bx = (i / 180) * size + (rand() - 0.5) * 6;
      const amp = 3 + Math.sin((i / 180) * Math.PI * 4) * 11;
      const freq = (Math.PI * 2) / size; // 上下シームレス周期
      const mult = 1 + ((rand() * 3) | 0);
      const ph = rand() * Math.PI * 2;
      const lw = 1.0 + rand() * 2.0;
      const dark = i % 2 === 0;

      col.strokeStyle = dark ? 'rgba(32, 15, 6, 0.34)' : 'rgba(122, 74, 40, 0.24)';
      col.lineWidth = lw;
      hgt.strokeStyle = dark ? 'rgba(56, 56, 56, 0.32)' : 'rgba(166, 166, 166, 0.24)';
      hgt.lineWidth = lw;

      col.beginPath(); hgt.beginPath();
      for (let y = 0; y <= size; y += 16) {
        const xx = bx + Math.sin(y * freq * mult + ph) * amp;
        if (y === 0) { col.moveTo(xx, y); hgt.moveTo(xx, y); }
        else { col.lineTo(xx, y); hgt.lineTo(xx, y); }
      }
      col.stroke(); hgt.stroke();
    }

    // 古材特有の微細な縦干割れ筋 14本
    for (let c = 0; c < 14; c++) {
      const cx = rand() * size;
      const cy = rand() * size * 0.7;
      const clen = 90 + rand() * 220;
      col.strokeStyle = 'rgba(20, 8, 3, 0.48)';
      col.lineWidth = 1.4;
      col.beginPath(); col.moveTo(cx, cy); col.lineTo(cx + (rand() - 0.5) * 6, cy + clen); col.stroke();
      hgt.strokeStyle = 'rgba(24, 24, 24, 0.62)';
      hgt.lineWidth = 1.6;
      hgt.beginPath(); hgt.moveTo(cx, cy); hgt.lineTo(cx + (rand() - 0.5) * 6, cy + clen); hgt.stroke();
    }

    const normC = heightToNormalCanvas(hgtC, 2.0);
    return {
      map: toTexture(colC, true, 1, 1),
      normalMap: toTexture(normC, false, 1, 1),
      bumpMap: toTexture(hgtC, false, 1, 1),
      roughnessMap: toTexture(roughC, false, 1, 1)
    };
  }

  // 5. 黒漆・溜塗漆（須弥壇・焼香台・脇机・高杯）512×512
  function createUrushiLacquerTextures() {
    const size = 512;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(312);

    // 溜塗の漆黒 (#160804) と縁に微かに透ける朱漆 (#3b0d08)
    const g = col.createRadialGradient(size * 0.5, size * 0.5, size * 0.12, size * 0.5, size * 0.5, size * 0.68);
    g.addColorStop(0.0, '#160804');
    g.addColorStop(0.75, '#1e0905');
    g.addColorStop(1.0, '#3b0d08');
    col.fillStyle = g;
    col.fillRect(0, 0, size, size);

    hgt.fillStyle = '#808080';
    hgt.fillRect(0, 0, size, size);
    // 鏡面に近い roughness 0.08〜0.16 (20〜41)
    rough.fillStyle = 'rgb(26,26,26)';
    rough.fillRect(0, 0, size, size);

    // 職人漆刷毛の極微細うねり
    for (let y = 0; y < size; y += 4) {
      const wv = 128 + Math.sin((y / size) * Math.PI * 16) * 10 + (rand() - 0.5) * 6;
      hgt.fillStyle = `rgb(${wv | 0},${wv | 0},${wv | 0})`;
      hgt.fillRect(0, y, size, 3);
      const rv = (22 + rand() * 18) | 0;
      rough.fillStyle = `rgba(${rv},${rv},${rv},0.45)`;
      rough.fillRect(0, y, size, 3);
    }

    const normC = heightToNormalCanvas(hgtC, 0.6);
    return {
      map: toTexture(colC, true, 1, 1),
      normalMap: toTexture(normC, false, 1, 1),
      bumpMap: toTexture(hgtC, false, 1, 1),
      roughnessMap: toTexture(roughC, false, 1, 1)
    };
  }

  // 6. 正絹ちりめん・江戸小紋／麻の葉地紋（中庸明度ベース #a8a29a で濃色着物の白浮き防止）512×512
  function createKimonoCrepeTextures() {
    const size = 512;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(415);

    col.fillStyle = '#a8a29a';
    col.fillRect(0, 0, size, size);
    hgt.fillStyle = '#808080';
    hgt.fillRect(0, 0, size, size);
    // シボ地 roughness 0.88 (224)
    rough.fillStyle = 'rgb(224,224,224)';
    rough.fillRect(0, 0, size, size);

    // 2px粒状の正絹ちりめんシボ凹凸
    for (let y = 0; y < size; y += 2) {
      for (let x = 0; x < size; x += 2) {
        const j = (rand() - 0.5) * 28;
        const cv = Math.max(132, Math.min(198, 166 + j)) | 0;
        col.fillStyle = `rgb(${cv},${cv - 2},${cv - 6})`;
        col.fillRect(x, y, 2, 2);
        const hv = Math.max(40, Math.min(220, 128 + j * 2.4)) | 0;
        hgt.fillStyle = `rgb(${hv},${hv},${hv})`;
        hgt.fillRect(x, y, 2, 2);
      }
    }

    // 控えめな麻の葉・江戸小紋の織り地紋（明度差±10%、地紋のみ光沢 roughness 0.58 = 148）
    const step = 48;
    col.strokeStyle = 'rgba(196, 190, 182, 0.34)';
    col.lineWidth = 1.5;
    hgt.strokeStyle = 'rgba(188, 188, 188, 0.45)';
    hgt.lineWidth = 1.6;
    rough.strokeStyle = 'rgb(148,148,148)';
    rough.lineWidth = 2.0;

    for (let gy = 0; gy <= size + step; gy += step) {
      for (let gx = 0; gx <= size + step; gx += step) {
        const ox = gx + (((gy / step) & 1) ? step * 0.5 : 0);
        const r = step * 0.48;
        for (let k = 0; k < 6; k++) {
          const a1 = (k / 6) * Math.PI * 2;
          const a2 = ((k + 1) / 6) * Math.PI * 2;
          const x1 = ox + Math.cos(a1) * r, y1 = gy + Math.sin(a1) * r;
          const x2 = ox + Math.cos(a2) * r, y2 = gy + Math.sin(a2) * r;

          [col, hgt, rough].forEach((ctx) => {
            ctx.beginPath();
            ctx.moveTo(ox, gy); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2);
            ctx.stroke();
          });
        }
      }
    }

    const normC = heightToNormalCanvas(hgtC, 1.9);
    return {
      map: toTexture(colC, true, 2, 2),
      normalMap: toTexture(normC, false, 2, 2),
      bumpMap: toTexture(hgtC, false, 2, 2),
      roughnessMap: toTexture(roughC, false, 2, 2)
    };
  }

  // 7. 紬・袴織り地（横節糸スラブ入りマット平織り）512×512
  function createTsumugiWeaveTextures() {
    const size = 512;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(468);

    col.fillStyle = '#9e9890';
    col.fillRect(0, 0, size, size);
    hgt.fillStyle = '#7c7c7c';
    hgt.fillRect(0, 0, size, size);
    rough.fillStyle = 'rgb(228,228,228)';
    rough.fillRect(0, 0, size, size);

    // 縦横の平織り目
    for (let y = 0; y < size; y += 3) {
      const yv = (154 + (rand() - 0.5) * 18) | 0;
      col.fillStyle = `rgb(${yv},${yv - 3},${yv - 7})`;
      col.fillRect(0, y, size, 2);
      hgt.fillStyle = y % 6 === 0 ? '#a4a4a4' : '#646464';
      hgt.fillRect(0, y, size, 2);
    }
    for (let x = 0; x < size; x += 4) {
      col.fillStyle = 'rgba(72, 68, 64, 0.14)';
      col.fillRect(x, 0, 2, size);
      hgt.fillStyle = 'rgba(155, 155, 155, 0.24)';
      hgt.fillRect(x, 0, 2, size);
    }

    // 紬特有の不規則な横節糸（スラブ糸）
    for (let s = 0; s < 280; s++) {
      const sx = rand() * size;
      const sy = rand() * size;
      const sl = 16 + rand() * 68;
      const bright = rand() > 0.42;
      col.fillStyle = bright ? 'rgba(208, 202, 192, 0.42)' : 'rgba(98, 92, 86, 0.36)';
      col.fillRect(sx, sy, sl, 2.2);
      hgt.fillStyle = '#dedede';
      hgt.fillRect(sx, sy, sl, 2.2);
      rough.fillStyle = 'rgb(208,208,208)';
      rough.fillRect(sx, sy, sl, 2.2);
    }

    const normC = heightToNormalCanvas(hgtC, 2.1);
    return {
      map: toTexture(colC, true, 2, 2),
      normalMap: toTexture(normC, false, 2, 2),
      bumpMap: toTexture(hgtC, false, 2, 2),
      roughnessMap: toTexture(roughC, false, 2, 2)
    };
  }

  // 8. 金襴緞子・七宝花菱唐草織り（金糸 roughness 0.28 / 地布 0.85 分離）512×512
  function createKinranBrocadeTextures() {
    const size = 512;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(303);

    col.fillStyle = '#9e968c';
    col.fillRect(0, 0, size, size);
    hgt.fillStyle = '#6c6c6c';
    hgt.fillRect(0, 0, size, size);
    // 布地 roughness 0.85 (217)
    rough.fillStyle = 'rgb(217,217,217)';
    rough.fillRect(0, 0, size, size);

    // 細かな緞子綾織り地
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        const v = 154 + ((x + y) % 8 === 0 ? 14 : -12) + (rand() - 0.5) * 10;
        col.fillStyle = `rgb(${v | 0},${(v - 4) | 0},${(v - 9) | 0})`;
        col.fillRect(x, y, 3, 3);
        const bv = (x + y) % 8 === 0 ? 128 : 88;
        hgt.fillStyle = `rgb(${bv},${bv},${bv})`;
        hgt.fillRect(x, y, 3, 3);
      }
    }

    // 明瞭な金糸の七宝つなぎ＋中央花菱文様（#ffe79e / roughness 0.28 = 71）
    const step = 64;
    col.strokeStyle = 'rgba(255, 231, 158, 0.78)';
    col.lineWidth = 2.8;
    hgt.strokeStyle = '#ececec';
    hgt.lineWidth = 2.8;
    rough.strokeStyle = 'rgb(71,71,71)';
    rough.lineWidth = 3.2;

    for (let cy = 0; cy <= size; cy += step) {
      for (let cx = 0; cx <= size; cx += step) {
        [col, hgt, rough].forEach((ctx) => {
          ctx.beginPath();
          ctx.arc(cx, cy, step * 0.5, 0, Math.PI * 2);
          ctx.stroke();
        });

        // 七宝の中央に4弁の金糸花菱を織り込む
        const fx = cx + step * 0.5;
        const fy = cy + step * 0.5;
        for (let p = 0; p < 4; p++) {
          const a = (p / 4) * Math.PI * 2;
          const px = fx + Math.cos(a) * 8.5;
          const py = fy + Math.sin(a) * 8.5;
          col.fillStyle = '#ffe79e';
          col.beginPath(); col.ellipse(px, py, 5.2, 2.8, a, 0, Math.PI * 2); col.fill();
          hgt.fillStyle = '#f5f5f5';
          hgt.beginPath(); hgt.ellipse(px, py, 5.2, 2.8, a, 0, Math.PI * 2); hgt.fill();
          rough.fillStyle = 'rgb(68,68,68)';
          rough.beginPath(); rough.ellipse(px, py, 5.6, 3.2, a, 0, Math.PI * 2); rough.fill();
        }
        col.fillStyle = '#fff3c4';
        col.beginPath(); col.arc(fx, fy, 3.0, 0, Math.PI * 2); col.fill();
      }
    }

    const normC = heightToNormalCanvas(hgtC, 2.2);
    return {
      map: toTexture(colC, true, 2, 2),
      normalMap: toTexture(normC, false, 2, 2),
      bumpMap: toTexture(hgtC, false, 2, 2),
      roughnessMap: toTexture(roughC, false, 2, 2)
    };
  }

  // 9. 深紅の緋毛氈フェルト（24,000本短繊維法線・高粗度）1024×1024
  function createRedMosenTextures() {
    const size = 1024;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(404);

    const g = col.createRadialGradient(size * 0.5, size * 0.5, size * 0.08, size * 0.5, size * 0.5, size * 0.72);
    g.addColorStop(0.0, '#961820');
    g.addColorStop(1.0, '#7d1117');
    col.fillStyle = g;
    col.fillRect(0, 0, size, size);

    hgt.fillStyle = '#808080';
    hgt.fillRect(0, 0, size, size);
    // roughness 0.90〜0.98 (230〜250)
    rough.fillStyle = 'rgb(240,240,240)';
    rough.fillRect(0, 0, size, size);

    for (let pass = 0; pass < 2; pass++) {
      const bright = pass === 0;
      col.strokeStyle = bright ? 'rgba(176, 34, 42, 0.30)' : 'rgba(76, 8, 12, 0.34)';
      col.lineWidth = 1.4;
      hgt.strokeStyle = bright ? 'rgba(196, 196, 196, 0.38)' : 'rgba(62, 62, 62, 0.38)';
      hgt.lineWidth = 1.4;
      col.beginPath();
      hgt.beginPath();
      for (let i = 0; i < 12000; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const len = 4 + rand() * 10;
        const ang = rand() * Math.PI * 2;
        const ex = x + Math.cos(ang) * len;
        const ey = y + Math.sin(ang) * len;
        col.moveTo(x, y); col.lineTo(ex, ey);
        hgt.moveTo(x, y); hgt.lineTo(ex, ey);
      }
      col.stroke();
      hgt.stroke();
    }

    // 外周の織り縁ライン
    col.strokeStyle = '#520a0e';
    col.lineWidth = 22;
    col.strokeRect(18, 18, size - 36, size - 36);
    hgt.strokeStyle = '#b4b4b4';
    hgt.lineWidth = 14;
    hgt.strokeRect(20, 20, size - 40, size - 40);

    const normC = heightToNormalCanvas(hgtC, 2.2);
    return {
      map: toTexture(colC, true, 1, 1),
      normalMap: toTexture(normC, false, 2, 2),
      bumpMap: toTexture(hgtC, false, 2, 2),
      roughnessMap: toTexture(roughC, false, 2, 2)
    };
  }

  // 10. 本金箔押し・古色仕上げ（128px箔継ぎ目・微細箔押し皺・凹部古色アンバー）512×512
  function createGoldLeafTextures() {
    const size = 512;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(501);

    col.fillStyle = '#f2c449';
    col.fillRect(0, 0, size, size);
    hgt.fillStyle = '#848484';
    hgt.fillRect(0, 0, size, size);
    // 鏡面に近い roughness 0.12〜0.24 (31〜61)
    rough.fillStyle = 'rgb(42,42,42)';
    rough.fillRect(0, 0, size, size);

    // 128×128px ごとの金箔四角ピースと箔継ぎ目のわずかな重なり段差
    const leaf = 128;
    for (let ly = 0; ly < size; ly += leaf) {
      for (let lx = 0; lx < size; lx += leaf) {
        const tint = (rand() - 0.5) * 14;
        col.fillStyle = `rgb(${(242 + tint) | 0},${(196 + tint * 0.8) | 0},${(74 + tint * 0.4) | 0})`;
        col.fillRect(lx, ly, leaf, leaf);

        const rv = (34 + rand() * 20) | 0;
        rough.fillStyle = `rgb(${rv},${rv},${rv})`;
        rough.fillRect(lx, ly, leaf, leaf);

        // 箔重なり縁ライン
        col.strokeStyle = 'rgba(255, 236, 152, 0.34)';
        col.lineWidth = 2;
        col.strokeRect(lx + 1, ly + 1, leaf - 2, leaf - 2);
        hgt.strokeStyle = '#a6a6a6';
        hgt.lineWidth = 2;
        hgt.strokeRect(lx + 1, ly + 1, leaf - 2, leaf - 2);
      }
    }

    // 微細な箔押し皺と古色アンバー (#704810) の斑むら
    for (let i = 0; i < 420; i++) {
      const x = rand() * size, y = rand() * size;
      const len = 8 + rand() * 24;
      const a = rand() * Math.PI * 2;
      hgt.strokeStyle = rand() > 0.5 ? 'rgba(162,162,162,0.28)' : 'rgba(98,98,98,0.28)';
      hgt.lineWidth = 1.2;
      hgt.beginPath(); hgt.moveTo(x, y); hgt.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); hgt.stroke();
    }
    for (let i = 0; i < 180; i++) {
      const x = rand() * size, y = rand() * size, r = 6 + rand() * 18;
      const pg = col.createRadialGradient(x, y, 1, x, y, r);
      pg.addColorStop(0.0, 'rgba(112, 72, 16, 0.22)');
      pg.addColorStop(1.0, 'rgba(112, 72, 16, 0.0)');
      col.fillStyle = pg;
      col.beginPath(); col.arc(x, y, r, 0, Math.PI * 2); col.fill();

      rough.fillStyle = 'rgba(64,64,64,0.28)';
      rough.beginPath(); rough.arc(x, y, r * 0.8, 0, Math.PI * 2); rough.fill();
    }

    const normC = heightToNormalCanvas(hgtC, 0.9);
    return {
      map: toTexture(colC, true, 2, 2),
      normalMap: toTexture(normC, false, 2, 2),
      bumpMap: toTexture(hgtC, false, 2, 2),
      roughnessMap: toTexture(roughC, false, 2, 2)
    };
  }

  // 11a. 彫金真鍮・錺金具（槌目 normalMap つき）512×512
  function createHammeredBrassTextures() {
    const size = 512;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(505);

    const grad = col.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#ecc050');
    grad.addColorStop(0.5, '#cf982b');
    grad.addColorStop(1, '#e4b444');
    col.fillStyle = grad;
    col.fillRect(0, 0, size, size);

    hgt.fillStyle = '#848484';
    hgt.fillRect(0, 0, size, size);
    rough.fillStyle = 'rgb(74,74,74)';
    rough.fillRect(0, 0, size, size);

    for (let i = 0; i < 680; i++) {
      const x = rand() * size, y = rand() * size, r = 6 + rand() * 13;
      const rg = hgt.createRadialGradient(x - r * 0.22, y - r * 0.22, 1, x, y, r);
      rg.addColorStop(0, 'rgba(215, 215, 215, 0.42)');
      rg.addColorStop(1, 'rgba(72, 72, 72, 0.0)');
      hgt.fillStyle = rg;
      hgt.beginPath(); hgt.arc(x, y, r, 0, Math.PI * 2); hgt.fill();

      col.fillStyle = i % 2 === 0 ? 'rgba(255, 236, 168, 0.16)' : 'rgba(130, 86, 14, 0.15)';
      col.beginPath(); col.arc(x, y, r * 0.85, 0, Math.PI * 2); col.fill();

      const rv = (60 + rand() * 42) | 0;
      rough.fillStyle = `rgba(${rv},${rv},${rv},0.32)`;
      rough.beginPath(); rough.arc(x, y, r, 0, Math.PI * 2); rough.fill();
    }

    const normC = heightToNormalCanvas(hgtC, 2.4);
    return {
      map: toTexture(colC, true, 2, 2),
      normalMap: toTexture(normC, false, 2, 2),
      bumpMap: toTexture(hgtC, false, 2, 2),
      roughnessMap: toTexture(roughC, false, 2, 2)
    };
  }

  // 11b. 宣徳青銅・古銅香炉（黒緑青銅 #28332c〜#414f46・灰と煤の斑模様）512×512
  function createBronzePatinaTextures() {
    const size = 512;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(558);

    col.fillStyle = '#323f37';
    col.fillRect(0, 0, size, size);
    hgt.fillStyle = '#808080';
    hgt.fillRect(0, 0, size, size);
    // roughness 0.30〜0.56 (76〜143)
    rough.fillStyle = 'rgb(96,96,96)';
    rough.fillRect(0, 0, size, size);

    for (let i = 0; i < 520; i++) {
      const x = rand() * size, y = rand() * size, r = 8 + rand() * 26;
      const isPatina = rand() > 0.45;
      const cg = col.createRadialGradient(x, y, 1, x, y, r);
      cg.addColorStop(0.0, isPatina ? 'rgba(65, 84, 72, 0.36)' : 'rgba(28, 34, 30, 0.42)');
      cg.addColorStop(1.0, 'rgba(48, 60, 52, 0.0)');
      col.fillStyle = cg;
      col.beginPath(); col.arc(x, y, r, 0, Math.PI * 2); col.fill();

      const rv = isPatina ? 138 : 78;
      rough.fillStyle = `rgba(${rv},${rv},${rv},0.35)`;
      rough.beginPath(); rough.arc(x, y, r, 0, Math.PI * 2); rough.fill();

      const hv = isPatina ? 148 : 108;
      hgt.fillStyle = `rgba(${hv},${hv},${hv},0.26)`;
      hgt.beginPath(); hgt.arc(x, y, r * 0.7, 0, Math.PI * 2); hgt.fill();
    }

    const normC = heightToNormalCanvas(hgtC, 2.0);
    return {
      map: toTexture(colC, true, 1, 1),
      normalMap: toTexture(normC, false, 1, 1),
      bumpMap: toTexture(hgtC, false, 1, 1),
      roughnessMap: toTexture(roughC, false, 1, 1)
    };
  }

  // 12. 採光障子和紙（横竹ひご完全除去・楮繊維3,200本・軒影縦グラデ・庭木ボケ影・桟際陰影）512×512
  function createShojiWashiTextures() {
    const size = 512;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(701);

    // 上部が軒影で落ち着いた飴色 (#b89568)、中央〜下部が温かい琥珀乳白 (#fff0cf)
    const vg = col.createLinearGradient(0, 0, 0, size);
    vg.addColorStop(0.0, '#b89568');
    vg.addColorStop(0.32, '#e2c598');
    vg.addColorStop(0.68, '#fff0cf');
    vg.addColorStop(1.0, '#f4dfb8');
    col.fillStyle = vg;
    col.fillRect(0, 0, size, size);

    hgt.fillStyle = '#828282';
    hgt.fillRect(0, 0, size, size);
    rough.fillStyle = 'rgb(206,206,206)';
    rough.fillRect(0, 0, size, size);

    // 障子外の庭木の淡いボケ影ムラ
    for (let b = 0; b < 18; b++) {
      const bx = rand() * size;
      const by = rand() * size * 0.72;
      const br = 36 + rand() * 68;
      const bg = col.createRadialGradient(bx, by, 4, bx, by, br);
      bg.addColorStop(0.0, 'rgba(128, 96, 58, 0.16)');
      bg.addColorStop(1.0, 'rgba(128, 96, 58, 0.0)');
      col.fillStyle = bg;
      col.beginPath(); col.arc(bx, by, br, 0, Math.PI * 2); col.fill();
    }

    // 手漉き楮繊維 3,200本（バッチ描画で高速化）
    for (let pass = 0; pass < 2; pass++) {
      const count = pass === 0 ? 2150 : 1050;
      col.strokeStyle = pass === 0 ? 'rgba(255, 252, 242, 0.38)' : 'rgba(196, 162, 112, 0.26)';
      col.lineWidth = 1.1;
      hgt.strokeStyle = 'rgba(168, 168, 168, 0.28)';
      hgt.lineWidth = 1.1;
      col.beginPath();
      hgt.beginPath();
      for (let i = 0; i < count; i++) {
        const x = rand() * size, y = rand() * size;
        const a = rand() * Math.PI * 2, l = 6 + rand() * 18;
        const ex = x + Math.cos(a) * l, ey = y + Math.sin(a) * l;
        col.moveTo(x, y); col.lineTo(ex, ey);
        hgt.moveTo(x, y); hgt.lineTo(ex, ey);
      }
      col.stroke();
      hgt.stroke();
    }

    // 四辺の紙継ぎ・桟際ビネット陰影
    const edge = 28;
    col.strokeStyle = 'rgba(126, 92, 52, 0.22)';
    col.lineWidth = edge;
    col.strokeRect(edge * 0.5, edge * 0.5, size - edge, size - edge);

    const normC = heightToNormalCanvas(hgtC, 1.1);
    return {
      map: toTexture(colC, true, 1, 1),
      normalMap: toTexture(normC, false, 1, 1),
      bumpMap: toTexture(hgtC, false, 1, 1),
      roughnessMap: toTexture(roughC, false, 1, 1)
    };
  }

  // 13. 丸提灯専用・内部火袋透過マップ（火芯白熱 #fff6cf → 上下口輪 #5e2006 急減衰 ＋ 竹ひご18本遮光 ＋ 丸紋）512×512
  function createChochinWashiTextures() {
    const size = 512;
    const colC = makeCanvas(size), emiC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), emi = emiC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(733);

    // アルベド和紙ベース
    const cg = col.createLinearGradient(0, 0, 0, size);
    cg.addColorStop(0.0, '#c89658');
    cg.addColorStop(0.22, '#f2d49c');
    cg.addColorStop(0.50, '#fff3d1');
    cg.addColorStop(0.78, '#f2d49c');
    cg.addColorStop(1.0, '#b88246');
    col.fillStyle = cg;
    col.fillRect(0, 0, size, size);

    // 内部ろうそく火芯の放射透過グラデーション（V=0.42〜0.58白熱 → 上下口輪 V<0.15, V>0.85 深い茜茶 #5e2006）
    const eg = emi.createLinearGradient(0, 0, 0, size);
    eg.addColorStop(0.00, '#3d1203');
    eg.addColorStop(0.14, '#5e2006');
    eg.addColorStop(0.30, '#bd5612');
    eg.addColorStop(0.43, '#ffcb6b');
    eg.addColorStop(0.50, '#fff6cf');
    eg.addColorStop(0.57, '#ffcb6b');
    eg.addColorStop(0.72, '#b84f10');
    eg.addColorStop(0.86, '#5e2006');
    eg.addColorStop(1.00, '#381002');
    emi.fillStyle = eg;
    emi.fillRect(0, 0, size, size);

    // 横方向にも火芯の柔らかい濃淡揺らぎを付与
    for (let cx of [size * 0.25, size * 0.75]) {
      const coreG = emi.createRadialGradient(cx, size * 0.50, 8, cx, size * 0.50, size * 0.26);
      coreG.addColorStop(0.0, 'rgba(255, 252, 224, 0.55)');
      coreG.addColorStop(1.0, 'rgba(255, 190, 80, 0.0)');
      emi.fillStyle = coreG;
      emi.fillRect(0, 0, size, size);
    }

    hgt.fillStyle = '#7e7e7e';
    hgt.fillRect(0, 0, size, size);
    rough.fillStyle = 'rgb(192,192,192)';
    rough.fillRect(0, 0, size, size);

    // 和紙繊維（バッチ描画）
    col.strokeStyle = 'rgba(255, 248, 230, 0.35)';
    col.lineWidth = 1.0;
    emi.strokeStyle = 'rgba(180, 95, 24, 0.14)';
    emi.lineWidth = 1.0;
    col.beginPath();
    emi.beginPath();
    for (let i = 0; i < 2000; i++) {
      const x = rand() * size, y = rand() * size;
      const a = rand() * Math.PI * 2, l = 5 + rand() * 15;
      const ex = x + Math.cos(a) * l, ey = y + Math.sin(a) * l;
      col.moveTo(x, y); col.lineTo(ex, ey);
      emi.moveTo(x, y); emi.lineTo(ex, ey);
    }
    col.stroke();
    emi.stroke();

    // 家紋風の品格ある丸に花菱紋シルエット（前後2面）
    [size * 0.25, size * 0.75].forEach((mx) => {
      const my = size * 0.48;
      [col, emi].forEach((ctx, isEmi) => {
        ctx.save();
        ctx.strokeStyle = isEmi ? 'rgba(58, 18, 4, 0.72)' : 'rgba(62, 24, 12, 0.68)';
        ctx.fillStyle = isEmi ? 'rgba(58, 18, 4, 0.68)' : 'rgba(62, 24, 12, 0.64)';
        ctx.lineWidth = 4.5;
        ctx.beginPath(); ctx.arc(mx, my, 34, 0, Math.PI * 2); ctx.stroke();
        for (let p = 0; p < 4; p++) {
          const a = (p / 4) * Math.PI * 2 + Math.PI * 0.25;
          const px = mx + Math.cos(a) * 13;
          const py = my + Math.sin(a) * 13;
          ctx.beginPath(); ctx.ellipse(px, py, 9.5, 5.2, a, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      });
    });

    // 18本の細い竹ひご螺旋横骨（幅3px、暗い茶黒で emissiveMap を遮光し立体蛇腹ハイトを作る）
    const numRibs = 18;
    for (let r = 1; r <= numRibs; r++) {
      const ry = (r / (numRibs + 1)) * size;
      // 蛇腹の膨らみグラデ
      const prevY = ((r - 1) / (numRibs + 1)) * size;
      const pleatG = hgt.createLinearGradient(0, prevY, 0, ry);
      pleatG.addColorStop(0.0, '#444444');
      pleatG.addColorStop(0.5, '#d6d6d6');
      pleatG.addColorStop(1.0, '#444444');
      hgt.fillStyle = pleatG;
      hgt.fillRect(0, prevY, size, ry - prevY);

      // 竹ひご骨遮光ライン（わずかに螺旋傾斜）
      col.strokeStyle = 'rgba(54, 28, 10, 0.78)';
      col.lineWidth = 3.0;
      col.beginPath(); col.moveTo(0, ry - 2); col.lineTo(size, ry + 2); col.stroke();

      emi.strokeStyle = 'rgba(38, 12, 3, 0.84)';
      emi.lineWidth = 3.2;
      emi.beginPath(); emi.moveTo(0, ry - 2); emi.lineTo(size, ry + 2); emi.stroke();

      rough.strokeStyle = 'rgb(120,120,120)';
      rough.lineWidth = 3.0;
      rough.beginPath(); rough.moveTo(0, ry - 2); rough.lineTo(size, ry + 2); rough.stroke();
    }

    const normC = heightToNormalCanvas(hgtC, 1.8);
    return {
      map: toTexture(colC, true, 1, 1),
      emissiveMap: toTexture(emiC, true, 1, 1),
      normalMap: toTexture(normC, false, 1, 1),
      bumpMap: toTexture(hgtC, false, 1, 1),
      roughnessMap: toTexture(roughC, false, 1, 1)
    };
  }

  // 14a. 貫入青磁・白磁（花立・抹香鉢・湯呑み・茶菓子皿）512×512
  function createCeramicGlazeTextures() {
    const size = 512;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(606);

    const g = col.createLinearGradient(0, 0, 0, size);
    g.addColorStop(0, '#e4f0e7');
    g.addColorStop(0.65, '#c2d8c9');
    g.addColorStop(1, '#9ab3a2');
    col.fillStyle = g;
    col.fillRect(0, 0, size, size);

    hgt.fillStyle = '#888888';
    hgt.fillRect(0, 0, size, size);
    rough.fillStyle = 'rgb(38,38,38)';
    rough.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 6) {
      hgt.fillStyle = y % 12 === 0 ? 'rgba(156,156,156,0.22)' : 'rgba(104,104,104,0.22)';
      hgt.fillRect(0, y, size, 3);
    }

    col.strokeStyle = 'rgba(74, 94, 84, 0.26)';
    col.lineWidth = 1.1;
    hgt.strokeStyle = 'rgba(58, 58, 58, 0.36)';
    hgt.lineWidth = 1.1;
    for (let i = 0; i < 105; i++) {
      let x = rand() * size, y = rand() * size;
      col.beginPath(); hgt.beginPath();
      col.moveTo(x, y); hgt.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        x += (rand() - 0.5) * 46;
        y += (rand() - 0.5) * 46;
        col.lineTo(x, y); hgt.lineTo(x, y);
      }
      col.stroke(); hgt.stroke();
    }

    for (let i = 0; i < 380; i++) {
      const x = rand() * size, y = rand() * size;
      col.fillStyle = 'rgba(72, 58, 46, 0.24)';
      col.fillRect(x, y, 2, 2);
      rough.fillStyle = 'rgba(92, 92, 92, 0.35)';
      rough.fillRect(x, y, 3, 3);
    }

    const normC = heightToNormalCanvas(hgtC, 1.3);
    return {
      map: toTexture(colC, true, 1, 1),
      normalMap: toTexture(normC, false, 1, 1),
      bumpMap: toTexture(hgtC, false, 1, 1),
      roughnessMap: toTexture(roughC, false, 1, 1)
    };
  }

  // 14b. 竹籠網代編み（手荷物カゴ）512×512
  function createBambooWickerTextures() {
    const size = 512;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(808);

    col.fillStyle = '#6c4922';
    col.fillRect(0, 0, size, size);
    hgt.fillStyle = '#363636';
    hgt.fillRect(0, 0, size, size);
    rough.fillStyle = 'rgb(154,154,154)';
    rough.fillRect(0, 0, size, size);

    const cell = 16;
    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        const horiz = ((x / cell + y / cell) & 1) === 0;
        const shade = (rand() - 0.5) * 26;
        col.fillStyle = horiz
          ? `rgb(${(188 + shade) | 0},${(142 + shade * 0.8) | 0},${(76 + shade * 0.5) | 0})`
          : `rgb(${(162 + shade) | 0},${(116 + shade * 0.8) | 0},${(58 + shade * 0.5) | 0})`;
        if (horiz) {
          col.fillRect(x + 1, y + 3, cell - 2, cell - 6);
          hgt.fillStyle = '#e0e0e0';
          hgt.fillRect(x + 1, y + 3, cell - 2, cell - 6);
          rough.fillStyle = 'rgb(112,112,112)';
          rough.fillRect(x + 2, y + 5, cell - 4, cell - 10);
        } else {
          col.fillRect(x + 3, y + 1, cell - 6, cell - 2);
          hgt.fillStyle = '#bababa';
          hgt.fillRect(x + 3, y + 1, cell - 6, cell - 2);
          rough.fillStyle = 'rgb(124,124,124)';
          rough.fillRect(x + 5, y + 2, cell - 10, cell - 4);
        }
      }
    }

    const normC = heightToNormalCanvas(hgtC, 2.4);
    return {
      map: toTexture(colC, true, 2, 2),
      normalMap: toTexture(normC, false, 2, 2),
      bumpMap: toTexture(hgtC, false, 2, 2),
      roughnessMap: toTexture(roughC, false, 2, 2)
    };
  }

  // 14c. 聚楽土壁（落ち着いた砂壁色 #9c886b・上端と隅の煤け陰影つき）512×512
  function createPlasterWallTextures() {
    const size = 512;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(909);

    const vg = col.createLinearGradient(0, 0, 0, size);
    vg.addColorStop(0.0, '#685842');
    vg.addColorStop(0.28, '#8d7a5e');
    vg.addColorStop(0.75, '#9c886b');
    vg.addColorStop(1.0, '#7c6a51');
    col.fillStyle = vg;
    col.fillRect(0, 0, size, size);

    hgt.fillStyle = '#808080';
    hgt.fillRect(0, 0, size, size);
    rough.fillStyle = 'rgb(228,228,228)';
    rough.fillRect(0, 0, size, size);

    // 聚楽砂粒と藁すさ繊維
    for (let i = 0; i < 7500; i++) {
      const x = rand() * size, y = rand() * size, r = 1 + rand() * 3.0;
      const d = (rand() - 0.5) * 30;
      col.fillStyle = `rgba(${(156 + d) | 0},${(136 + d) | 0},${(107 + d) | 0},0.42)`;
      col.fillRect(x, y, r, r);
      const bv = (128 + d * 1.7) | 0;
      hgt.fillStyle = `rgb(${bv},${bv},${bv})`;
      hgt.fillRect(x, y, r, r);
    }
    for (let s = 0; s < 360; s++) {
      const x = rand() * size, y = rand() * size, l = 5 + rand() * 11, a = rand() * Math.PI * 2;
      col.strokeStyle = 'rgba(192, 170, 128, 0.25)';
      col.lineWidth = 1.0;
      col.beginPath(); col.moveTo(x, y); col.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); col.stroke();
    }

    const normC = heightToNormalCanvas(hgtC, 1.8);
    return {
      map: toTexture(colC, true, 2, 1),
      normalMap: toTexture(normC, false, 2, 1),
      bumpMap: toTexture(hgtC, false, 2, 1),
      roughnessMap: toTexture(roughC, false, 2, 1)
    };
  }

  // 14d. 木彫・和人形肌＆果皮・香煙表面 512×512
  function createCraftDollTextures() {
    const size = 512;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(1010);

    col.fillStyle = '#f6e2cf';
    col.fillRect(0, 0, size, size);
    hgt.fillStyle = '#808080';
    hgt.fillRect(0, 0, size, size);
    rough.fillStyle = 'rgb(162,162,162)';
    rough.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 3) {
      const s = (rand() - 0.5) * 9;
      col.fillStyle = `rgba(${(246 + s) | 0},${(226 + s) | 0},${(208 + s) | 0},0.34)`;
      col.fillRect(0, y, size, 2);
      const bv = (128 + s * 1.8) | 0;
      hgt.fillStyle = `rgb(${bv},${bv},${bv})`;
      hgt.fillRect(0, y, size, 2);
    }
    for (let i = 0; i < 1600; i++) {
      const x = rand() * size, y = rand() * size, rad = 4 + rand() * 12;
      const rg = rough.createRadialGradient(x, y, 1, x, y, rad);
      rg.addColorStop(0, 'rgba(186,186,186,0.22)');
      rg.addColorStop(1, 'rgba(140,140,140,0)');
      rough.fillStyle = rg;
      rough.beginPath(); rough.arc(x, y, rad, 0, Math.PI * 2); rough.fill();
    }

    const normC = heightToNormalCanvas(hgtC, 0.8);
    return {
      map: toTexture(colC, true, 1, 1),
      normalMap: toTexture(normC, false, 1, 1),
      bumpMap: toTexture(hgtC, false, 1, 1),
      roughnessMap: toTexture(roughC, false, 1, 1)
    };
  }

  // 14e. 白川御影石・石灯籠＆砂利テクスチャ（境内庭園・礎石用）512×512
  function createStoneGraniteTextures() {
    const size = 512;
    const colC = makeCanvas(size), hgtC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), hgt = hgtC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(1122);

    col.fillStyle = '#8b877f';
    col.fillRect(0, 0, size, size);
    hgt.fillStyle = '#808080';
    hgt.fillRect(0, 0, size, size);
    rough.fillStyle = 'rgb(218,218,218)';
    rough.fillRect(0, 0, size, size);

    for (let i = 0; i < 9000; i++) {
      const x = rand() * size, y = rand() * size, r = 1.2 + rand() * 3.8;
      const v = (132 + (rand() - 0.5) * 68) | 0;
      col.fillStyle = `rgba(${v},${v - 2},${v - 5},0.55)`;
      col.fillRect(x, y, r, r);
      hgt.fillStyle = `rgb(${v},${v},${v})`;
      hgt.fillRect(x, y, r, r);
    }
    // 苔むした緑陰影斑
    for (let m = 0; m < 45; m++) {
      const mx = rand() * size, my = rand() * size, mr = 14 + rand() * 32;
      const mg = col.createRadialGradient(mx, my, 2, mx, my, mr);
      mg.addColorStop(0.0, 'rgba(58, 78, 42, 0.34)');
      mg.addColorStop(1.0, 'rgba(58, 78, 42, 0.0)');
      col.fillStyle = mg;
      col.beginPath(); col.arc(mx, my, mr, 0, Math.PI * 2); col.fill();
    }

    const normC = heightToNormalCanvas(hgtC, 2.3);
    return {
      map: toTexture(colC, true, 3, 3),
      normalMap: toTexture(normC, false, 3, 3),
      bumpMap: toTexture(hgtC, false, 3, 3),
      roughnessMap: toTexture(roughC, false, 3, 3)
    };
  }

  // 15. 乗算合成（MultiplyBlending）専用ソフト接地影 512×512
  // 全面 #ffffff（乗算値1.0）から中心 rgb(62, 38, 22) → 中間 rgb(145, 108, 82) → 外周 rgb(255, 255, 255)
  function createContactAOTexture() {
    const size = 512;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);

    const g = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.02, size * 0.5, size * 0.5, size * 0.48);
    g.addColorStop(0.00, 'rgb(62, 38, 22)');
    g.addColorStop(0.50, 'rgb(145, 108, 82)');
    g.addColorStop(0.82, 'rgb(218, 202, 190)');
    g.addColorStop(1.00, 'rgb(255, 255, 255)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    return toTexture(c, true, 1, 1, true);
  }

  window.ShibireTextures = {
    heightToNormalCanvas,
    buildAll(maxAnisotropy) {
      if (maxAnisotropy && maxAnisotropy > 0) {
        globalAniso = Math.min(8, maxAnisotropy);
      }
      const tatami = createTatamiTextures();
      const tatamiBeri = createTatamiBeriTextures();
      const woodFloor = createWoodFloorTextures();
      const pillarWood = createPillarWoodTextures();
      const urushiLacquer = createUrushiLacquerTextures();
      const kimonoCrepe = createKimonoCrepeTextures();
      const tsumugiWeave = createTsumugiWeaveTextures();
      const kinranBrocade = createKinranBrocadeTextures();
      const mosen = createRedMosenTextures();
      const goldLeaf = createGoldLeafTextures();
      const hammeredBrass = createHammeredBrassTextures();
      const bronzePatina = createBronzePatinaTextures();
      const shojiWashi = createShojiWashiTextures();
      const chochinWashi = createChochinWashiTextures();
      const ceramic = createCeramicGlazeTextures();
      const bamboo = createBambooWickerTextures();
      const plaster = createPlasterWallTextures();
      const doll = createCraftDollTextures();
      const stoneGranite = createStoneGraniteTextures();
      const contactAO = createContactAOTexture();

      return {
        tatami,
        tatamiBeri,
        woodFloor,
        pillarWood,
        urushiLacquer,
        kimonoCrepe,
        tsumugiWeave,
        kinranBrocade,
        mosen,
        goldLeaf,
        hammeredBrass,
        bronzePatina,
        shojiWashi,
        chochinWashi,
        ceramic,
        bamboo,
        plaster,
        doll,
        stoneGranite,
        contactAO,
        // 旧キー互換エイリアス
        wood: pillarWood,
        brocade: kinranBrocade,
        gold: hammeredBrass,
        washi: shojiWashi
      };
    }
  };
})();
