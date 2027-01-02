/**
 * textures.js
 * 素材別高解像度プロシージャルPBRテクスチャスイート（使い回しゼロ・Sobel法線マップ自動生成対応）
 * - 高さマップから Sobel フィルタでタンジェント空間法線マップを生成する heightCanvasToNormalTexture を実装
 * - 全11種類の専用プロシージャル素材＋補助デカール（Contact AO sRGB対応・タイヤ足あと・赤白スパイラル・砂浜・虹滑走路）
 * - 文字・数字の描画は一切ゼロ（完全ノンバーバル）
 */
(function (global) {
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

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function wrapTex(canvas, repeatX, repeatY, isSRGB, clampEdge) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.wrapT = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    if (isSRGB && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * Canvas 高さマップ（グレースケール輝度）から Sobel 3x3 フィルタで
   * RGB タンジェント空間法線マップを生成する高速ヘルパー
   */
  function heightCanvasToNormalTexture(heightCanvas, strength, repeatX, repeatY, clampEdge) {
    const w = heightCanvas.width;
    const h = heightCanvas.height;
    const srcCtx = heightCanvas.getContext('2d');
    const srcData = srcCtx.getImageData(0, 0, w, h).data;

    const lum = new Float32Array(w * h);
    for (let i = 0, p = 0; i < lum.length; i++, p += 4) {
      lum[i] = (srcData[p] * 0.299 + srcData[p + 1] * 0.587 + srcData[p + 2] * 0.114) / 255.0;
    }

    const outCanvas = makeCanvas(w, h);
    const outCtx = outCanvas.getContext('2d');
    const outImg = outCtx.createImageData(w, h);
    const dst = outImg.data;
    const s = typeof strength === 'number' ? strength : 1.5;

    for (let y = 0; y < h; y++) {
      const ym1 = ((y - 1 + h) % h) * w;
      const y0 = y * w;
      const yp1 = ((y + 1) % h) * w;

      for (let x = 0; x < w; x++) {
        const xm1 = (x - 1 + w) % w;
        const xp1 = (x + 1) % w;

        const tl = lum[ym1 + xm1];
        const t = lum[ym1 + x];
        const tr = lum[ym1 + xp1];
        const l = lum[y0 + xm1];
        const r = lum[y0 + xp1];
        const bl = lum[yp1 + xm1];
        const b = lum[yp1 + x];
        const br = lum[yp1 + xp1];

        const dX = (tr + 2.0 * r + br) - (tl + 2.0 * l + bl);
        const dY = (bl + 2.0 * b + br) - (tl + 2.0 * t + tr);

        const nx = -dX * s;
        const ny = dY * s;
        const nz = 1.0;
        const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);

        const idx = (y0 + x) * 4;
        dst[idx] = Math.max(0, Math.min(255, Math.round((nx * invLen * 0.5 + 0.5) * 255)));
        dst[idx + 1] = Math.max(0, Math.min(255, Math.round((ny * invLen * 0.5 + 0.5) * 255)));
        dst[idx + 2] = Math.max(0, Math.min(255, Math.round((nz * invLen * 0.5 + 0.5) * 255)));
        dst[idx + 3] = 255;
      }
    }

    outCtx.putImageData(outImg, 0, 0);
    return wrapTex(outCanvas, repeatX || 1, repeatY || 1, false, clampEdge);
  }

  function roundRectPath(ctx, x, y, w, h, rad) {
    const r = Math.min(rad, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // ===========================================================================
  // 1. 刈り込みストライプ芝＆クローバー原っぱ（2048×2048）
  // ===========================================================================
  function createMeadowGrassTextureSuite() {
    const S = 2048;
    const rng = mulberry32(10101);
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    // 頂点カラー（ゾーン別色＆5m刈り込みベルト）と乗算して鮮やかに発色する明るい芝ベース
    col.fillStyle = '#B4E69C';
    col.fillRect(0, 0, S, S);
    hgt.fillStyle = '#7A7A7A';
    hgt.fillRect(0, 0, S, S);
    rgh.fillStyle = '#C8C8C8';
    rgh.fillRect(0, 0, S, S);

    // 5m幅相当の刈り込み目方向ベルトの微細明暗（縦ストライプの芝目倒れ）
    const beltCount = 4;
    const beltW = S / beltCount;
    for (let b = 0; b < beltCount; b++) {
      col.fillStyle = b % 2 === 0 ? 'rgba(255, 255, 235, 0.14)' : 'rgba(48, 118, 44, 0.14)';
      col.fillRect(b * beltW, 0, beltW, S);
      rgh.fillStyle = b % 2 === 0 ? 'rgba(176, 176, 176, 0.22)' : 'rgba(222, 222, 222, 0.22)';
      rgh.fillRect(b * beltW, 0, beltW, S);
    }

    // 土の微細パッチと濃淡クローバー群落（シームレスラップ描画）
    for (let i = 0; i < 480; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const r = 36 + rng() * 115;
      const tone = rng();
      const patchCol = tone < 0.36
        ? 'rgba(56, 134, 52, 0.26)'
        : tone < 0.76
          ? 'rgba(165, 232, 118, 0.24)'
          : 'rgba(146, 118, 72, 0.16)';

      for (let ox = -S; ox <= S; ox += S) {
        for (let oy = -S; oy <= S; oy += S) {
          if (x + ox + r < 0 || x + ox - r > S || y + oy + r < 0 || y + oy - r > S) continue;
          const g = col.createRadialGradient(x + ox, y + oy, 4, x + ox, y + oy, r);
          g.addColorStop(0, patchCol);
          g.addColorStop(1, 'rgba(180, 230, 156, 0)');
          col.fillStyle = g;
          col.beginPath();
          col.arc(x + ox, y + oy, r, 0, Math.PI * 2);
          col.fill();
        }
      }
    }

    // 8,500本の方向性芝ブレード（刈り込みベルトごとに葉の傾きが交互に変わる）
    for (let i = 0; i < 8500; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const beltIdx = Math.floor((x / S) * beltCount);
      const lean = beltIdx % 2 === 0 ? 0.26 : -0.26;
      const len = 11 + rng() * 22;
      const ang = -Math.PI * 0.5 + lean + (rng() - 0.5) * 0.68;
      const dx = Math.cos(ang) * len;
      const dy = Math.sin(ang) * len;
      const shade = rng();

      col.strokeStyle = shade < 0.30 ? '#5C9F50' : shade < 0.70 ? '#8FD474' : '#D9F7B8';
      col.lineWidth = 2.0 + rng() * 2.2;
      col.beginPath();
      col.moveTo(x, y);
      col.quadraticCurveTo(x + dx * 0.45, y + dy * 0.55, x + dx, y + dy);
      col.stroke();

      hgt.strokeStyle = shade > 0.48 ? '#C8C8C8' : '#484848';
      hgt.lineWidth = 2.1;
      hgt.beginPath();
      hgt.moveTo(x, y);
      hgt.lineTo(x + dx, y + dy);
      hgt.stroke();

      rgh.strokeStyle = shade > 0.62 ? '#9C9C9C' : '#E2E2E2';
      rgh.lineWidth = 2.0;
      rgh.beginPath();
      rgh.moveTo(x, y);
      rgh.lineTo(x + dx, y + dy);
      rgh.stroke();
    }

    // シロツメクサの三つ葉＆白い小花パッチ
    for (let i = 0; i < 420; i++) {
      const x = 18 + rng() * (S - 36);
      const y = 18 + rng() * (S - 36);
      const isWhite = rng() < 0.62;
      col.fillStyle = isWhite ? '#FFFDF2' : '#FFE66B';
      const pr = 2.8 + rng() * 3.4;
      col.beginPath();
      col.arc(x, y, pr, 0, Math.PI * 2);
      col.fill();

      hgt.fillStyle = '#E2E2E2';
      hgt.beginPath();
      hgt.arc(x, y, pr + 0.8, 0, Math.PI * 2);
      hgt.fill();
    }

    return {
      map: wrapTex(colC, 16, 7, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 1.45, 16, 7),
      roughnessMap: wrapTex(rghC, 16, 7, false)
    };
  }

  // 岸辺の川砂テクスチャ（512×512：ゾーン2池外周の明るい川砂ベージュ用）
  function createRiverSandTextureSuite() {
    const S = 512;
    const rng = mulberry32(15151);
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    col.fillStyle = '#E6D3A8';
    col.fillRect(0, 0, S, S);
    hgt.fillStyle = '#808080';
    hgt.fillRect(0, 0, S, S);
    rgh.fillStyle = '#CFCFCF';
    rgh.fillRect(0, 0, S, S);

    // 風紋・水際リップル筋
    for (let y = 0; y < S; y += 16) {
      col.strokeStyle = 'rgba(206, 182, 134, 0.35)';
      col.lineWidth = 4;
      hgt.strokeStyle = '#9C9C9C';
      hgt.lineWidth = 5;
      col.beginPath();
      hgt.beginPath();
      for (let x = 0; x <= S; x += 16) {
        const wy = y + Math.sin((x / S) * Math.PI * 4) * 4;
        if (x === 0) {
          col.moveTo(x, wy);
          hgt.moveTo(x, wy);
        } else {
          col.lineTo(x, wy);
          hgt.lineTo(x, wy);
        }
      }
      col.stroke();
      hgt.stroke();
    }

    // 川砂の鉱物粒と小石粒
    const grainCols = ['#F7EAD0', '#C9B082', '#B59B70', '#EFE0BC', '#9B896C'];
    for (let i = 0; i < 3600; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const rad = 1.0 + rng() * 2.4;
      col.fillStyle = grainCols[Math.floor(rng() * grainCols.length)];
      col.beginPath();
      col.arc(x, y, rad, 0, Math.PI * 2);
      col.fill();

      hgt.fillStyle = rng() < 0.5 ? '#A8A8A8' : '#606060';
      hgt.fillRect(x, y, 2, 2);
    }

    return {
      map: wrapTex(colC, 6, 5, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 1.15, 6, 5),
      roughnessMap: wrapTex(rghC, 6, 5, false)
    };
  }

  // ===========================================================================
  // 2. 杉・オーク無垢板目（1024×1024：6枚板・年輪曲線・導管溝・暗い板目地と木釘）
  // ===========================================================================
  function createWoodGrainTextureSuite() {
    const S = 1024;
    const rng = mulberry32(20202);
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    col.fillStyle = '#C98546';
    col.fillRect(0, 0, S, S);
    hgt.fillStyle = '#888888';
    hgt.fillRect(0, 0, S, S);
    rgh.fillStyle = '#B2B2B2';
    rgh.fillRect(0, 0, S, S);

    const planks = 6;
    const plankH = S / planks;
    const plankTones = ['#D28D4E', '#C17B3D', '#CB8647', '#B97236', '#D59254', '#C47E40'];

    for (let p = 0; p < planks; p++) {
      const y0 = p * plankH;
      col.fillStyle = plankTones[p % plankTones.length];
      col.fillRect(0, y0, S, plankH);

      // 板面の微妙な丸み（かまぼこ断面ハイライト）
      const bg = hgt.createLinearGradient(0, y0, 0, y0 + plankH);
      bg.addColorStop(0.0, '#4E4E4E');
      bg.addColorStop(0.12, '#969696');
      bg.addColorStop(0.88, '#969696');
      bg.addColorStop(1.0, '#4E4E4E');
      hgt.fillStyle = bg;
      hgt.fillRect(0, y0, S, plankH);

      // 柾目・板目の年輪曲線
      const knotX = (0.18 + rng() * 0.64) * S;
      const knotY = y0 + (0.28 + rng() * 0.44) * plankH;
      for (let l = 0; l < 110; l++) {
        const ly = y0 + 5 + (l / 110) * (plankH - 10);
        const amp = 2.4 + rng() * 5.5;
        const freq = (Math.PI * 2 * (1 + Math.floor(rng() * 2))) / S;
        const phase = rng() * Math.PI * 2;
        const dark = rng() < 0.52;

        col.strokeStyle = dark ? 'rgba(92, 45, 14, 0.34)' : 'rgba(244, 192, 128, 0.26)';
        col.lineWidth = 1.4 + rng() * 2.0;
        hgt.strokeStyle = dark ? '#646464' : '#ACACAC';
        hgt.lineWidth = 1.5;
        rgh.strokeStyle = dark ? '#CECECE' : '#949494';
        rgh.lineWidth = 1.5;

        col.beginPath();
        hgt.beginPath();
        rgh.beginPath();
        for (let x = 0; x <= S; x += 16) {
          const distKnot = Math.abs(x - knotX);
          const pinch = Math.exp(-(distKnot * distKnot) / 14000) * (ly < knotY ? -10 : 10);
          const yy = Math.max(y0 + 3, Math.min(y0 + plankH - 3, ly + Math.sin(x * freq + phase) * amp + pinch));
          if (x === 0) {
            col.moveTo(x, yy);
            hgt.moveTo(x, yy);
            rgh.moveTo(x, yy);
          } else {
            col.lineTo(x, yy);
            hgt.lineTo(x, yy);
            rgh.lineTo(x, yy);
          }
        }
        col.stroke();
        hgt.stroke();
        rgh.stroke();
      }

      // 導管の微細溝
      for (let v = 0; v < 180; v++) {
        const vx = rng() * S;
        const vy = y0 + 6 + rng() * (plankH - 12);
        const vlen = 12 + rng() * 28;
        col.fillStyle = 'rgba(72, 34, 10, 0.26)';
        col.fillRect(vx, vy, vlen, 1.5);
        hgt.fillStyle = '#4A4A4A';
        hgt.fillRect(vx, vy, vlen, 1.5);
      }

      // 暗い板継ぎ目シーム（明度14%前後）
      col.fillStyle = '#2A1508';
      col.fillRect(0, y0, S, 5);
      hgt.fillStyle = '#141414';
      hgt.fillRect(0, y0, S, 6);
      rgh.fillStyle = '#F2F2F2';
      rgh.fillRect(0, y0, S, 6);

      // 両端の木釘（ダボ）ディテール
      [42, S - 42].forEach((dx) => {
        const dy = y0 + plankH * 0.5;
        col.fillStyle = '#6A3818';
        col.beginPath();
        col.arc(dx, dy, 6.5, 0, Math.PI * 2);
        col.fill();
        col.strokeStyle = '#2A1508';
        col.lineWidth = 1.8;
        col.stroke();

        hgt.fillStyle = '#525252';
        hgt.beginPath();
        hgt.arc(dx, dy, 7.0, 0, Math.PI * 2);
        hgt.fill();
      });
    }

    return {
      map: wrapTex(colC, 2, 2, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 1.65, 2, 2),
      roughnessMap: wrapTex(rghC, 2, 2, false)
    };
  }

  // ===========================================================================
  // 3. 川原丸石・石垣積み（1024×1024：多色石材＋明度15%の深いモルタル目地暗部）
  // ===========================================================================
  function createStoneMasonryTextureSuite() {
    const S = 1024;
    const rng = mulberry32(30303);
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    // 明度15%の深いモルタル目地
    col.fillStyle = '#262320';
    col.fillRect(0, 0, S, S);
    hgt.fillStyle = '#181818';
    hgt.fillRect(0, 0, S, S);
    rgh.fillStyle = '#EFEFEF';
    rgh.fillRect(0, 0, S, S);

    const rows = 7;
    const rh = S / rows;
    const palette = [
      '#B5ABA0', '#C6B49A', '#969DA4', '#AFA596',
      '#CBBCA8', '#8C8881', '#BBAE9E', '#A2A7AC'
    ];

    for (let r = 0; r < rows; r++) {
      const y0 = r * rh;
      let xCursor = (r % 2 === 0) ? 0 : -82;
      while (xCursor < S) {
        const wStone = 148 + Math.floor(rng() * 76);
        const bx = xCursor + 7;
        const by = y0 + 7;
        const bw = wStone - 14;
        const bh = rh - 14;
        const rad = 22 + rng() * 14;
        const baseHex = palette[Math.floor(rng() * palette.length)];

        for (let ox = -S; ox <= S; ox += S) {
          if (bx + ox + bw < 0 || bx + ox > S) continue;

          roundRectPath(col, bx + ox, by, bw, bh, rad);
          col.fillStyle = baseHex;
          col.fill();

          // 石表面の自然な立体陰影グラデーション
          const sg = col.createRadialGradient(
            bx + ox + bw * 0.38, by + bh * 0.34, 6,
            bx + ox + bw * 0.5, by + bh * 0.5, Math.max(bw, bh) * 0.65
          );
          sg.addColorStop(0, 'rgba(255, 250, 240, 0.24)');
          sg.addColorStop(0.7, 'rgba(120, 110, 100, 0.0)');
          sg.addColorStop(1, 'rgba(25, 22, 18, 0.34)');
          col.fillStyle = sg;
          col.fill();

          // 丸みドーム高さマップ
          const hg = hgt.createRadialGradient(
            bx + ox + bw * 0.46, by + bh * 0.44, 6,
            bx + ox + bw * 0.5, by + bh * 0.5, Math.max(bw, bh) * 0.62
          );
          hg.addColorStop(0.0, '#F0F0F0');
          hg.addColorStop(0.68, '#BDBDBD');
          hg.addColorStop(1.0, '#454545');
          roundRectPath(hgt, bx + ox, by, bw, bh, rad);
          hgt.fillStyle = hg;
          hgt.fill();

          roundRectPath(rgh, bx + ox, by, bw, bh, rad);
          rgh.fillStyle = rng() < 0.5 ? '#A2A2A2' : '#BEBEBE';
          rgh.fill();
        }

        xCursor += wStone;
      }
    }

    // 鉱物粒子スペックル
    for (let i = 0; i < 3800; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const dark = rng() < 0.5;
      col.fillStyle = dark ? 'rgba(42, 38, 34, 0.20)' : 'rgba(255, 250, 242, 0.18)';
      col.fillRect(x, y, 2.5, 2.5);
      hgt.fillStyle = dark ? '#707070' : '#D6D6D6';
      hgt.fillRect(x, y, 2, 2);
    }

    return {
      map: wrapTex(colC, 2, 2, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 1.85, 2, 2),
      roughnessMap: wrapTex(rghC, 2, 2, false)
    };
  }

  // ===========================================================================
  // 4. 祝祭ダイヤ石畳タイル（1024×1024：クリーム×テラコッタローズ×ゴールド目地）
  // ===========================================================================
  function createFestivePlazaTileTextureSuite() {
    const S = 1024;
    const rng = mulberry32(41414);
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    // 落ち着いたウォームブロンズ・ゴールド目地ベース
    col.fillStyle = '#7A5B3E';
    col.fillRect(0, 0, S, S);
    hgt.fillStyle = '#242424';
    hgt.fillRect(0, 0, S, S);
    rgh.fillStyle = '#CFCFCF';
    rgh.fillRect(0, 0, S, S);

    const grid = 4;
    const step = S / grid;
    const half = step * 0.5;

    for (let gy = -1; gy <= grid + 1; gy++) {
      for (let gx = -1; gx <= grid + 1; gx++) {
        // 2種類のダイヤ（偶数頂点と半シフト頂点）で隙間なく平面充填
        for (let sub = 0; sub < 2; sub++) {
          const cx = gx * step + (sub === 1 ? half : 0);
          const cy = gy * step + (sub === 1 ? half : 0);
          const isCream = sub === 0;
          const inset = 6;
          const rx = half - inset;
          const ry = half - inset;

          const drawDiamond = (ctx) => {
            ctx.beginPath();
            ctx.moveTo(cx, cy - ry);
            ctx.lineTo(cx + rx, cy);
            ctx.lineTo(cx, cy + ry);
            ctx.lineTo(cx - rx, cy);
            ctx.closePath();
          };

          drawDiamond(col);
          col.fillStyle = isCream ? '#FFF5E2' : '#E38574';
          col.fill();
          col.lineWidth = 3.5;
          col.strokeStyle = '#D9B15F';
          col.stroke();

          // タイル中央の淡いハイライト
          const cg = col.createRadialGradient(cx, cy, 4, cx, cy, rx * 0.95);
          cg.addColorStop(0, isCream ? 'rgba(255,255,255,0.35)' : 'rgba(255,196,178,0.28)');
          cg.addColorStop(1, 'rgba(90,52,38,0.12)');
          col.fillStyle = cg;
          col.fill();

          drawDiamond(hgt);
          const hg = hgt.createRadialGradient(cx, cy, 8, cx, cy, rx);
          hg.addColorStop(0, '#E8E8E8');
          hg.addColorStop(0.82, '#C8C8C8');
          hg.addColorStop(1, '#585858');
          hgt.fillStyle = hg;
          hgt.fill();

          drawDiamond(rgh);
          rgh.fillStyle = isCream ? '#8A8A8A' : '#9C9C9C';
          rgh.fill();
        }
      }
    }

    // 大理石・テラコッタの微細粒子
    for (let i = 0; i < 2400; i++) {
      const x = rng() * S;
      const y = rng() * S;
      col.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(110,75,58,0.10)';
      col.fillRect(x, y, 2, 2);
    }

    return {
      map: wrapTex(colC, 11, 7, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 1.35, 11, 7),
      roughnessMap: wrapTex(rghC, 11, 7, false)
    };
  }

  // ===========================================================================
  // 5. ダイキャスト・クリアコート塗装（512×512：リベット枠ゼロ、微細パール粒子のみ）
  // ===========================================================================
  function createDiecastClearcoatTextureSuite() {
    const S = 512;
    const rng = mulberry32(50505);
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    const grad = col.createLinearGradient(0, 0, S, S);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.5, '#F6F8FB');
    grad.addColorStop(1, '#FFFFFF');
    col.fillStyle = grad;
    col.fillRect(0, 0, S, S);

    hgt.fillStyle = '#808080';
    hgt.fillRect(0, 0, S, S);
    rgh.fillStyle = '#343434';
    rgh.fillRect(0, 0, S, S);

    // 微細なメタリック・パールフレーク粒子
    for (let i = 0; i < 2400; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const bright = rng() < 0.55;
      col.fillStyle = bright ? 'rgba(255,255,255,0.35)' : 'rgba(218,226,236,0.22)';
      col.fillRect(x, y, 1.6, 1.6);

      hgt.fillStyle = bright ? '#8B8B8B' : '#767676';
      hgt.fillRect(x, y, 1.5, 1.5);

      rgh.fillStyle = bright ? '#262626' : '#444444';
      rgh.fillRect(x, y, 2, 2);
    }

    return {
      map: wrapTex(colC, 1, 1, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 0.45, 1, 1),
      roughnessMap: wrapTex(rghC, 1, 1, false)
    };
  }

  // ===========================================================================
  // 6. 異方性ヘアライン金属（512×512：クローム・真鍮ゴールド専用）
  // ===========================================================================
  function createBrushedMetalTextureSuite() {
    const S = 512;
    const rng = mulberry32(56565);
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    col.fillStyle = '#F2F5F9';
    col.fillRect(0, 0, S, S);
    hgt.fillStyle = '#808080';
    hgt.fillRect(0, 0, S, S);
    rgh.fillStyle = '#2E2E2E';
    rgh.fillRect(0, 0, S, S);

    for (let y = 0; y < S; y++) {
      const v = rng();
      col.fillStyle = v < 0.5
        ? `rgba(255, 255, 255, ${0.06 + rng() * 0.14})`
        : `rgba(182, 192, 206, ${0.05 + rng() * 0.12})`;
      col.fillRect(0, y, S, 1);

      hgt.fillStyle = v < 0.5 ? '#909090' : '#707070';
      hgt.fillRect(0, y, S, 1);

      rgh.fillStyle = v < 0.5 ? '#202020' : '#424242';
      rgh.fillRect(0, y, S, 1);
    }

    return {
      map: wrapTex(colC, 2, 2, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 0.75, 2, 2),
      roughnessMap: wrapTex(rghC, 2, 2, false)
    };
  }

  // ===========================================================================
  // 7. ダイヤキルト布＆織りクロス（512×512：ぷっくり膨らむクッション法線＋縫い目暗部）
  // ===========================================================================
  function createQuiltedFabricTextureSuite() {
    const S = 512;
    const rng = mulberry32(40404);
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    col.fillStyle = '#F7F2EC';
    col.fillRect(0, 0, S, S);
    hgt.fillStyle = '#787878';
    hgt.fillRect(0, 0, S, S);
    rgh.fillStyle = '#DCDCDC';
    rgh.fillRect(0, 0, S, S);

    // ダイヤごとのぷっくりクッション膨らみ高さマップ
    const grid = 4;
    const step = S / grid;
    const half = step * 0.5;
    for (let gy = -1; gy <= grid + 1; gy++) {
      for (let gx = -1; gx <= grid + 1; gx++) {
        for (let sub = 0; sub < 2; sub++) {
          const cx = gx * step + (sub === 1 ? half : 0);
          const cy = gy * step + (sub === 1 ? half : 0);
          const rad = half * 0.96;

          const pg = hgt.createRadialGradient(cx, cy, 4, cx, cy, rad);
          pg.addColorStop(0.0, '#F4F4F4');
          pg.addColorStop(0.65, '#C0C0C0');
          pg.addColorStop(1.0, '#363636');
          hgt.fillStyle = pg;
          hgt.beginPath();
          hgt.moveTo(cx, cy - half);
          hgt.lineTo(cx + half, cy);
          hgt.lineTo(cx, cy + half);
          hgt.lineTo(cx - half, cy);
          hgt.closePath();
          hgt.fill();

          const cg = col.createRadialGradient(cx, cy, 4, cx, cy, rad);
          cg.addColorStop(0.0, 'rgba(255,255,255,0.34)');
          cg.addColorStop(0.75, 'rgba(245,238,228,0.0)');
          cg.addColorStop(1.0, 'rgba(110,92,78,0.26)');
          col.fillStyle = cg;
          col.beginPath();
          col.moveTo(cx, cy - half);
          col.lineTo(cx + half, cy);
          col.lineTo(cx, cy + half);
          col.lineTo(cx - half, cy);
          col.closePath();
          col.fill();
        }
      }
    }

    // 縦横の糸織り目
    for (let i = 0; i < S; i += 4) {
      col.fillStyle = (i % 8 === 0) ? 'rgba(165, 150, 136, 0.16)' : 'rgba(255, 255, 255, 0.18)';
      col.fillRect(i, 0, 1.5, S);
      col.fillRect(0, i, S, 1.5);
    }

    // ダイヤ縫い目ステッチの沈み込み暗部
    col.strokeStyle = 'rgba(105, 88, 74, 0.62)';
    col.lineWidth = 2.6;
    col.setLineDash([7, 5]);
    hgt.strokeStyle = '#1E1E1E';
    hgt.lineWidth = 4.2;
    rgh.strokeStyle = '#F6F6F6';
    rgh.lineWidth = 4.0;

    for (let k = -S; k <= S * 2; k += step) {
      [col, hgt, rgh].forEach((ctx) => {
        ctx.beginPath();
        ctx.moveTo(k, 0);
        ctx.lineTo(k + S, S);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(k, S);
        ctx.lineTo(k + S, 0);
        ctx.stroke();
      });
    }
    col.setLineDash([]);

    for (let i = 0; i < 700; i++) {
      rgh.fillStyle = rng() < 0.5 ? '#CCCCCC' : '#EAEAEA';
      rgh.fillRect(rng() * S, rng() * S, 3, 3);
    }

    return {
      map: wrapTex(colC, 2, 2, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 1.75, 2, 2),
      roughnessMap: wrapTex(rghC, 2, 2, false)
    };
  }

  // ===========================================================================
  // 8. 鳥の羽毛レイヤー（512×512：羽軸と斜めに並ぶ柔らかい羽枝の重なり模様）
  // ===========================================================================
  function createFeatherLayerTextureSuite() {
    const S = 512;
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    col.fillStyle = '#FFFDF8';
    col.fillRect(0, 0, S, S);
    hgt.fillStyle = '#808080';
    hgt.fillRect(0, 0, S, S);
    rgh.fillStyle = '#C4C4C4';
    rgh.fillRect(0, 0, S, S);

    // うろこ状に重なる柔らかい羽毛レイヤー＋中央羽軸＋斜め羽枝
    const cols = 4;
    const rows = 5;
    const fw = S / cols;
    const fh = S / rows;

    for (let r = -1; r <= rows; r++) {
      const offX = (r % 2) * (fw * 0.5);
      for (let c = -1; c <= cols + 1; c++) {
        const cx = c * fw + offX;
        const cy = r * fh;

        // 羽毛1枚の重なりシルエット
        col.save();
        col.translate(cx, cy);
        col.beginPath();
        col.ellipse(0, fh * 0.55, fw * 0.48, fh * 0.72, 0, 0, Math.PI * 2);
        const fg = col.createLinearGradient(0, 0, 0, fh * 1.2);
        fg.addColorStop(0, '#EDE4D5');
        fg.addColorStop(0.4, '#FFFDF9');
        fg.addColorStop(1, '#FFFFFF');
        col.fillStyle = fg;
        col.fill();
        col.strokeStyle = 'rgba(186, 170, 148, 0.45)';
        col.lineWidth = 2.0;
        col.stroke();

        // 斜めに並ぶ羽枝（バーブ）
        for (let b = -6; b <= 6; b++) {
          const by = fh * 0.55 + b * (fh * 0.085);
          col.strokeStyle = 'rgba(205, 192, 172, 0.45)';
          col.lineWidth = 1.4;
          col.beginPath();
          col.moveTo(0, by);
          col.lineTo(-fw * 0.38, by + 12);
          col.moveTo(0, by);
          col.lineTo(fw * 0.38, by + 12);
          col.stroke();
        }
        // 羽軸
        col.strokeStyle = '#F3EAD8';
        col.lineWidth = 3.2;
        col.beginPath();
        col.moveTo(0, 0);
        col.lineTo(0, fh * 1.1);
        col.stroke();
        col.restore();

        // 高さマップ
        hgt.save();
        hgt.translate(cx, cy);
        hgt.beginPath();
        hgt.ellipse(0, fh * 0.55, fw * 0.46, fh * 0.70, 0, 0, Math.PI * 2);
        const hg = hgt.createRadialGradient(0, fh * 0.55, 4, 0, fh * 0.55, fw * 0.52);
        hg.addColorStop(0, '#DCDCDC');
        hg.addColorStop(0.8, '#9A9A9A');
        hg.addColorStop(1, '#4C4C4C');
        hgt.fillStyle = hg;
        hgt.fill();

        for (let b = -6; b <= 6; b++) {
          const by = fh * 0.55 + b * (fh * 0.085);
          hgt.strokeStyle = '#6E6E6E';
          hgt.lineWidth = 1.5;
          hgt.beginPath();
          hgt.moveTo(0, by);
          hgt.lineTo(-fw * 0.36, by + 12);
          hgt.moveTo(0, by);
          hgt.lineTo(fw * 0.36, by + 12);
          hgt.stroke();
        }
        hgt.strokeStyle = '#F2F2F2';
        hgt.lineWidth = 3.0;
        hgt.beginPath();
        hgt.moveTo(0, 0);
        hgt.lineTo(0, fh * 1.05);
        hgt.stroke();
        hgt.restore();
      }
    }

    return {
      map: wrapTex(colC, 1, 1, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 1.35, 1, 1),
      roughnessMap: wrapTex(rghC, 1, 1, false)
    };
  }

  // ===========================================================================
  // 9. ヘリンボーン深溝タイヤゴム ＆ ラテックスラバー（各512×512）
  // ===========================================================================
  function createTireRubberTextureSuite() {
    const S = 512;
    const rng = mulberry32(70707);
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    // タイヤ溝底の締まった暗部
    col.fillStyle = '#8C929C';
    col.fillRect(0, 0, S, S);
    hgt.fillStyle = '#242424';
    hgt.fillRect(0, 0, S, S);
    rgh.fillStyle = '#E4E4E4';
    rgh.fillRect(0, 0, S, S);

    const rows = 18;
    const stepY = S / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * stepY;
      col.fillStyle = '#E2E6EC';
      hgt.fillStyle = '#E6E6E6';
      rgh.fillStyle = '#B8B8B8';

      for (let c = 0; c < 6; c++) {
        const x = c * (S / 6);
        const wBlock = S / 6;
        [col, hgt, rgh].forEach((ctx) => {
          ctx.beginPath();
          ctx.moveTo(x + 5, y + 3);
          ctx.lineTo(x + wBlock * 0.46, y + 10);
          ctx.lineTo(x + wBlock * 0.46, y + stepY - 3);
          ctx.lineTo(x + 5, y + stepY - 10);
          ctx.closePath();
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(x + wBlock * 0.54, y + 10);
          ctx.lineTo(x + wBlock - 5, y + 3);
          ctx.lineTo(x + wBlock - 5, y + stepY - 10);
          ctx.lineTo(x + wBlock * 0.54, y + stepY - 3);
          ctx.closePath();
          ctx.fill();
        });
      }
    }

    // 乾いたゴムのざらつきマイクログレイン
    for (let i = 0; i < 2600; i++) {
      const x = rng() * S;
      const y = rng() * S;
      rgh.fillStyle = rng() < 0.5 ? '#CFCFCF' : '#A8A8A8';
      rgh.fillRect(x, y, 2, 2);
      hgt.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
      hgt.fillRect(x, y, 2, 2);
    }

    return {
      map: wrapTex(colC, 1, 3, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 2.0, 1, 3),
      roughnessMap: wrapTex(rghC, 1, 3, false)
    };
  }

  function createLatexRubberTextureSuite() {
    const S = 512;
    const rng = mulberry32(71717);
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    col.fillStyle = '#FFFFFF';
    col.fillRect(0, 0, S, S);
    hgt.fillStyle = '#808080';
    hgt.fillRect(0, 0, S, S);
    rgh.fillStyle = '#383838';
    rgh.fillRect(0, 0, S, S);

    // ゴム風船・平ゴムの滑らかな張り目微細リブ
    for (let y = 0; y < S; y += 8) {
      col.fillStyle = y % 16 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(225,230,238,0.10)';
      col.fillRect(0, y, S, 4);
      hgt.fillStyle = y % 16 === 0 ? '#888888' : '#787878';
      hgt.fillRect(0, y, S, 4);
    }
    for (let i = 0; i < 800; i++) {
      rgh.fillStyle = rng() < 0.5 ? '#2C2C2C' : '#4A4A4A';
      rgh.fillRect(rng() * S, rng() * S, 3, 3);
    }

    return {
      map: wrapTex(colC, 1, 1, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 0.4, 1, 1),
      roughnessMap: wrapTex(rghC, 1, 1, false)
    };
  }

  // ===========================================================================
  // 10. 2層水面（水底コースティクス河床 1024×1024 ＋ さざ波水面法線 512×512）
  // ===========================================================================
  function createPondBedCausticsTextureSuite() {
    const S = 1024;
    const rng = mulberry32(61616);
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    // 岸辺の浅瀬エメラルド (#3BC4C8) → 中央深みディープティール (#0E4863) 水深コントラスト
    const depthGrad = col.createRadialGradient(S * 0.5, S * 0.5, S * 0.06, S * 0.5, S * 0.5, S * 0.54);
    depthGrad.addColorStop(0.0, '#0E4863');
    depthGrad.addColorStop(0.45, '#156A8A');
    depthGrad.addColorStop(0.78, '#28A6B5');
    depthGrad.addColorStop(0.93, '#44C6C6');
    depthGrad.addColorStop(1.0, '#C7CE9E');
    col.fillStyle = depthGrad;
    col.fillRect(0, 0, S, S);

    hgt.fillStyle = '#747474';
    hgt.fillRect(0, 0, S, S);
    rgh.fillStyle = '#A8A8A8';
    rgh.fillRect(0, 0, S, S);

    // 水底に透けて見える丸小石群（浅瀬ほど鮮明に見える）
    const pebbleTones = ['rgba(210,195,160,0.42)', 'rgba(145,165,172,0.38)', 'rgba(92,128,136,0.40)', 'rgba(232,216,184,0.34)'];
    for (let i = 0; i < 650; i++) {
      const px = 28 + rng() * (S - 56);
      const py = 28 + rng() * (S - 56);
      const distCenter = Math.hypot(px - S * 0.5, py - S * 0.5) / (S * 0.5);
      const vis = 0.35 + Math.min(1, distCenter) * 0.65;
      const rx = 5 + rng() * 13;
      const ry = 4 + rng() * 10;
      const ang = rng() * Math.PI;

      col.save();
      col.globalAlpha = vis;
      col.translate(px, py);
      col.rotate(ang);
      col.fillStyle = pebbleTones[Math.floor(rng() * pebbleTones.length)];
      col.beginPath();
      col.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      col.fill();
      col.restore();

      hgt.save();
      hgt.translate(px, py);
      hgt.rotate(ang);
      hgt.fillStyle = '#A6A6A6';
      hgt.beginPath();
      hgt.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      hgt.fill();
      hgt.restore();
    }

    // 揺れる光の網目（コースティクス）
    col.save();
    col.globalCompositeOperation = 'screen';
    for (let c = 0; c < 130; c++) {
      const cx = rng() * S;
      const cy = rng() * S;
      const rad = 28 + rng() * 68;
      col.strokeStyle = 'rgba(145, 240, 255, 0.22)';
      col.lineWidth = 2.4 + rng() * 2.5;
      col.beginPath();
      for (let a = 0; a <= 24; a++) {
        const th = (a / 24) * Math.PI * 2;
        const wob = rad + Math.sin(th * 3 + c) * 7;
        const x = cx + Math.cos(th) * wob;
        const y = cy + Math.sin(th) * wob;
        if (a === 0) col.moveTo(x, y);
        else col.lineTo(x, y);
      }
      col.closePath();
      col.stroke();
    }
    col.restore();

    return {
      map: wrapTex(colC, 1, 1, true, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 1.1, 1, 1, true),
      roughnessMap: wrapTex(rghC, 1, 1, false, true)
    };
  }

  function createWaterRippleTextureSuite() {
    const S = 512;
    const rng = mulberry32(60606);
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    col.fillStyle = '#FFFFFF';
    col.fillRect(0, 0, S, S);
    rgh.fillStyle = '#141414';
    rgh.fillRect(0, 0, S, S);

    // 連続周期波干渉によるシームレスなさざ波高さマップ
    const img = hgt.createImageData(S, S);
    const d = img.data;
    const TAU = Math.PI * 2;
    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const w1 = Math.sin(TAU * (u * 3 + v * 2));
        const w2 = Math.sin(TAU * (u * -4 + v * 5) + 1.1);
        const w3 = Math.cos(TAU * (u * 7 + v * -3) + 2.3);
        const w4 = Math.sin(TAU * (u * 2 + v * 8) + 0.6);
        const hVal = 0.5 + (w1 * 0.34 + w2 * 0.28 + w3 * 0.20 + w4 * 0.18) * 0.45;
        const byte = Math.max(0, Math.min(255, Math.round(hVal * 255)));
        const idx = (y * S + x) * 4;
        d[idx] = byte;
        d[idx + 1] = byte;
        d[idx + 2] = byte;
        d[idx + 3] = 255;
      }
    }
    hgt.putImageData(img, 0, 0);

    // 微細な水面きらめきリング
    for (let i = 0; i < 65; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const rad = 16 + rng() * 34;
      for (let ox = -S; ox <= S; ox += S) {
        for (let oy = -S; oy <= S; oy += S) {
          if (x + ox + rad < 0 || x + ox - rad > S || y + oy + rad < 0 || y + oy - rad > S) continue;
          col.strokeStyle = 'rgba(220, 250, 255, 0.22)';
          col.lineWidth = 2.0;
          col.beginPath();
          col.arc(x + ox, y + oy, rad, 0, TAU);
          col.stroke();
        }
      }
    }

    return {
      map: wrapTex(colC, 5, 4, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 1.35, 5, 4),
      roughnessMap: wrapTex(rghC, 5, 4, false)
    };
  }

  // ===========================================================================
  // 11. お菓子3素材個別スイート（各 512×512：焼きスポンジ ／ 生クリーム ／ 苺果皮）
  // ===========================================================================
  function createBakedSpongeTextureSuite() {
    const S = 512;
    const rng = mulberry32(81818);
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    // 焼き目グラデーションのあるふんわりスポンジ生地
    const bg = col.createLinearGradient(0, 0, 0, S);
    bg.addColorStop(0.0, '#DF933B');
    bg.addColorStop(0.18, '#F6C265');
    bg.addColorStop(0.82, '#F7C66C');
    bg.addColorStop(1.0, '#D98C35');
    col.fillStyle = bg;
    col.fillRect(0, 0, S, S);

    hgt.fillStyle = '#9C9C9C';
    hgt.fillRect(0, 0, S, S);
    rgh.fillStyle = '#DEDEDE';
    rgh.fillRect(0, 0, S, S);

    // 細かなクラム粒子と気泡穴
    for (let i = 0; i < 3200; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const r = 1.2 + rng() * 3.0;
      const isPore = rng() < 0.36;
      col.fillStyle = isPore ? 'rgba(156, 92, 28, 0.36)' : 'rgba(255, 228, 158, 0.32)';
      col.beginPath();
      col.arc(x, y, r, 0, Math.PI * 2);
      col.fill();

      hgt.fillStyle = isPore ? '#3E3E3E' : '#C2C2C2';
      hgt.beginPath();
      hgt.arc(x, y, r, 0, Math.PI * 2);
      hgt.fill();
    }

    return {
      map: wrapTex(colC, 3, 1, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 1.4, 3, 1),
      roughnessMap: wrapTex(rghC, 3, 1, false)
    };
  }

  function createWhippedCreamTextureSuite() {
    const S = 512;
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    col.fillStyle = '#FFFDF7';
    col.fillRect(0, 0, S, S);
    hgt.fillStyle = '#888888';
    hgt.fillRect(0, 0, S, S);
    rgh.fillStyle = '#565656';
    rgh.fillRect(0, 0, S, S);

    // 星口金の滑らかな絞り畝（うね）模様
    const ridges = 12;
    const step = S / ridges;
    for (let i = 0; i < ridges; i++) {
      const y0 = i * step;
      const cg = col.createLinearGradient(0, y0, 0, y0 + step);
      cg.addColorStop(0.0, '#EFE6D8');
      cg.addColorStop(0.45, '#FFFFFF');
      cg.addColorStop(1.0, '#F2E9DC');
      col.fillStyle = cg;
      col.fillRect(0, y0, S, step);

      const hg = hgt.createLinearGradient(0, y0, 0, y0 + step);
      hg.addColorStop(0.0, '#4E4E4E');
      hg.addColorStop(0.5, '#DCDCDC');
      hg.addColorStop(1.0, '#4E4E4E');
      hgt.fillStyle = hg;
      hgt.fillRect(0, y0, S, step);
    }

    return {
      map: wrapTex(colC, 2, 2, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 1.05, 2, 2),
      roughnessMap: wrapTex(rghC, 2, 2, false)
    };
  }

  function createStrawberrySkinTextureSuite() {
    const S = 512;
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    // 瑞々しい熟れた苺の果皮ベース（チョコスプレー流用一切なし）
    const bg = col.createLinearGradient(0, 0, 0, S);
    bg.addColorStop(0.0, '#BD162C');
    bg.addColorStop(0.5, '#E32238');
    bg.addColorStop(1.0, '#F44350');
    col.fillStyle = bg;
    col.fillRect(0, 0, S, S);

    hgt.fillStyle = '#C8C8C8';
    hgt.fillRect(0, 0, S, S);
    rgh.fillStyle = '#282828';
    rgh.fillRect(0, 0, S, S);

    // 千鳥格子状に並ぶ種の窪み（ディンプル）と黄金色の種粒（痩果）
    const rows = 10;
    const cols = 10;
    const dx = S / cols;
    const dy = S / rows;

    for (let r = 0; r < rows; r++) {
      const shift = (r % 2) * (dx * 0.5);
      for (let c = 0; c < cols; c++) {
        const sx = (c * dx + shift) % S;
        const sy = (r + 0.5) * dy;

        for (let ox = -S; ox <= S; ox += S) {
          if (sx + ox + 24 < 0 || sx + ox - 24 > S) continue;
          const x = sx + ox;

          // 果肉の丸い窪み
          const dg = hgt.createRadialGradient(x, sy, 2, x, sy, 16);
          dg.addColorStop(0.0, '#323232');
          dg.addColorStop(0.55, '#727272');
          dg.addColorStop(1.0, '#C8C8C8');
          hgt.fillStyle = dg;
          hgt.beginPath();
          hgt.arc(x, sy, 16, 0, Math.PI * 2);
          hgt.fill();

          const cdg = col.createRadialGradient(x, sy, 1, x, sy, 14);
          cdg.addColorStop(0.0, 'rgba(115, 8, 22, 0.55)');
          cdg.addColorStop(1.0, 'rgba(227, 34, 56, 0)');
          col.fillStyle = cdg;
          col.beginPath();
          col.arc(x, sy, 14, 0, Math.PI * 2);
          col.fill();

          // 窪み中央の小さな種粒
          col.fillStyle = '#F7D560';
          col.beginPath();
          col.ellipse(x, sy, 2.8, 4.6, 0, 0, Math.PI * 2);
          col.fill();

          hgt.fillStyle = '#EAEAEA';
          hgt.beginPath();
          hgt.ellipse(x, sy, 2.6, 4.4, 0, 0, Math.PI * 2);
          hgt.fill();

          rgh.fillStyle = '#6E6E6E';
          rgh.beginPath();
          rgh.ellipse(x, sy, 3.2, 5.0, 0, 0, Math.PI * 2);
          rgh.fill();
        }
      }
    }

    return {
      map: wrapTex(colC, 1, 1, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 1.55, 1, 1),
      roughnessMap: wrapTex(rghC, 1, 1, false)
    };
  }

  // ===========================================================================
  // 補助テクスチャ群：赤白スパイラル支柱 ／ 虹滑走路 ／ sRGB Contact AO ／ 足あと
  // ===========================================================================
  function createSpiralCandyStripeTextureSuite() {
    const S = 512;
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    col.fillStyle = '#FFF9EE';
    col.fillRect(0, 0, S, S);
    hgt.fillStyle = '#909090';
    hgt.fillRect(0, 0, S, S);
    rgh.fillStyle = '#484848';
    rgh.fillRect(0, 0, S, S);

    // シームレスな45度斜め赤白スパイラル帯
    const bands = 4;
    const period = S / bands;
    col.fillStyle = '#E62E28';
    hgt.fillStyle = '#A8A8A8';
    for (let k = -S * 2; k <= S * 2; k += period) {
      [col, hgt].forEach((ctx) => {
        ctx.beginPath();
        ctx.moveTo(k, 0);
        ctx.lineTo(k + period * 0.5, 0);
        ctx.lineTo(k + period * 0.5 + S, S);
        ctx.lineTo(k + S, S);
        ctx.closePath();
        ctx.fill();
      });
    }

    return {
      map: wrapTex(colC, 1, 2, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 0.7, 1, 2),
      roughnessMap: wrapTex(rghC, 1, 2, false)
    };
  }

  function createRainbowRampTextureSuite() {
    const S = 512;
    const colC = makeCanvas(S, S);
    const hgtC = makeCanvas(S, S);
    const rghC = makeCanvas(S, S);
    const col = colC.getContext('2d');
    const hgt = hgtC.getContext('2d');
    const rgh = rghC.getContext('2d');

    const bands = ['#FF4D6D', '#FF922B', '#FFD43B', '#51CF66', '#339AF0', '#845EF7'];
    const bw = S / bands.length;
    bands.forEach((c, idx) => {
      col.fillStyle = c;
      col.fillRect(idx * bw, 0, bw + 1, S);
      hgt.fillStyle = idx % 2 === 0 ? '#A4A4A4' : '#888888';
      hgt.fillRect(idx * bw, 0, bw, S);
      hgt.fillStyle = '#3E3E3E';
      hgt.fillRect(idx * bw, 0, 4, S);
    });

    rgh.fillStyle = '#525252';
    rgh.fillRect(0, 0, S, S);

    for (let y = 32; y < S; y += 96) {
      col.strokeStyle = 'rgba(255, 255, 255, 0.38)';
      col.lineWidth = 10;
      col.beginPath();
      col.moveTo(40, y + 36);
      col.lineTo(S * 0.5, y);
      col.lineTo(S - 40, y + 36);
      col.stroke();

      hgt.strokeStyle = '#DCDCDC';
      hgt.lineWidth = 10;
      hgt.beginPath();
      hgt.moveTo(40, y + 36);
      hgt.lineTo(S * 0.5, y);
      hgt.lineTo(S - 40, y + 36);
      hgt.stroke();

      rgh.strokeStyle = '#2E2E2E';
      rgh.lineWidth = 10;
      rgh.beginPath();
      rgh.moveTo(40, y + 36);
      rgh.lineTo(S * 0.5, y);
      rgh.lineTo(S - 40, y + 36);
      rgh.stroke();
    }

    return {
      map: wrapTex(colC, 1, 3, true),
      normalMap: heightCanvasToNormalTexture(hgtC, 1.1, 1, 3),
      roughnessMap: wrapTex(rghC, 1, 3, false)
    };
  }

  // 接地部の接触影（Contact AO：256×256 sRGBEncoding 確定設定）
  function createContactAOTexture() {
    const S = 256;
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, S, S);
    const g = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.05, S * 0.5, S * 0.5, S * 0.49);
    g.addColorStop(0.0, 'rgba(22, 28, 20, 0.76)');
    g.addColorStop(0.48, 'rgba(38, 46, 32, 0.34)');
    g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  function createFootprintStampTexture() {
    const S = 512;
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, S, S);

    [150, 362].forEach((cx) => {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      for (let row = 0; row < 6; row++) {
        const yy = 75 + row * 62;
        roundRectPath(ctx, cx - 46, yy, 92, 38, 12);
        ctx.fill();
      }
    });

    const tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  function buildAllProceduralTextures() {
    return {
      meadow: createMeadowGrassTextureSuite(),
      sandShore: createRiverSandTextureSuite(),
      wood: createWoodGrainTextureSuite(),
      stone: createStoneMasonryTextureSuite(),
      plazaTile: createFestivePlazaTileTextureSuite(),
      diecastPaint: createDiecastClearcoatTextureSuite(),
      brushedMetal: createBrushedMetalTextureSuite(),
      fabric: createQuiltedFabricTextureSuite(),
      feather: createFeatherLayerTextureSuite(),
      rubber: createTireRubberTextureSuite(),
      latex: createLatexRubberTextureSuite(),
      pondBed: createPondBedCausticsTextureSuite(),
      water: createWaterRippleTextureSuite(),
      cakeSponge: createBakedSpongeTextureSuite(),
      cakeCream: createWhippedCreamTextureSuite(),
      strawberry: createStrawberrySkinTextureSuite(),
      spiralStripe: createSpiralCandyStripeTextureSuite(),
      rainbowRamp: createRainbowRampTextureSuite(),
      contactAO: createContactAOTexture(),
      footprint: createFootprintStampTexture()
    };
  }

  global.ProceduralTextures = {
    heightCanvasToNormalTexture,
    buildAllProceduralTextures
  };
})(window);
