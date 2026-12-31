/**
 * procedural_textures.js
 * 実行時生成プロシージャルIBL環境マップ＋4チャンネルPBRテクスチャ群（高速LUT最適化版）
 * - PMREM用工場光学環境マップ（Equirectangular 512×256）
 * - 3×3 Sobel接空間法線マップ（normalMap）・キャビティAOマップ（aoMap）・ラフネスマップ（roughnessMap）・アルベドマップ（map）
 * - 全素材カテゴリの光学分離（鋳鉄縞鋼板床 1024^2、非周期ウェザリング煉瓦壁 1024^2、コンクリート腰壁、黒染め砂型鋳鉄、
 *   ヘアライン切削鋼、鍛造経年真鍮、重厚オーク古材、キャンバスゴムベルト、クリアコート成形樹脂5色、
 *   専用強化ガラス、回転灯フレネルレンズ、ワイヤー入り表舞台バックライト拡散板、粘性冷却オイル水面、煤垂れデカール、長方形/放射接地AO）
 * - 文字・数字・記号・矢印は一切描画しない。
 */
(function (root, factory) {
  root.ProceduralTextures = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function hash2D(ix, iy, seed) {
    let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function valueNoisePeriodic(x, y, periodX, periodY, seed) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);

    const x0 = ((xi % periodX) + periodX) % periodX;
    const x1 = (x0 + 1) % periodX;
    const y0 = ((yi % periodY) + periodY) % periodY;
    const y1 = (y0 + 1) % periodY;

    const a = hash2D(x0, y0, seed);
    const b = hash2D(x1, y0, seed);
    const c = hash2D(x0, y1, seed);
    const d = hash2D(x1, y1, seed);

    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  function fbmPeriodic(u, v, baseFreq, octaves, seed) {
    let sum = 0;
    let amp = 0.5;
    let freq = baseFreq;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * valueNoisePeriodic(u * freq, v * freq, freq, freq, seed + i * 97);
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  }

  // 高速周期FBMルックアップテーブル
  function buildFbmLut(lutSize, baseFreq, octaves, seed) {
    const arr = new Float32Array(lutSize * lutSize);
    const inv = 1 / lutSize;
    for (let y = 0; y < lutSize; y++) {
      const v = y * inv;
      const rowOff = y * lutSize;
      for (let x = 0; x < lutSize; x++) {
        arr[rowOff + x] = fbmPeriodic(x * inv, v, baseFreq, octaves, seed);
      }
    }
    return arr;
  }

  // 高周波梨地・木目導管・ヘアライン用 2D周期ノイズLUT
  function buildValueLut(lutW, lutH, freqX, freqY, seed) {
    const arr = new Float32Array(lutW * lutH);
    const invW = 1 / lutW;
    const invH = 1 / lutH;
    for (let y = 0; y < lutH; y++) {
      const fy = y * invH * freqY;
      const rowOff = y * lutW;
      for (let x = 0; x < lutW; x++) {
        arr[rowOff + x] = valueNoisePeriodic(x * invW * freqX, fy, freqX, freqY, seed);
      }
    }
    return arr;
  }

  function sampleLut(lut, lutSize, u, v) {
    const mask = lutSize - 1;
    const fx = u * lutSize;
    const fy = v * lutSize;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const x0 = ix & mask;
    const x1 = (ix + 1) & mask;
    const y0 = (iy & mask) * lutSize;
    const y1 = ((iy + 1) & mask) * lutSize;
    const a = lut[y0 + x0];
    const b = lut[y0 + x1];
    const c = lut[y1 + x0];
    const d = lut[y1 + x1];
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  }

  // 共有高周波ノイズタイル（複数テクスチャ間で再利用して起動を<300msに高速化）
  let sharedFineTile256 = null;
  function getSharedFineTile() {
    if (!sharedFineTile256) {
      sharedFineTile256 = buildValueLut(256, 256, 96, 96, 4242);
    }
    return sharedFineTile256;
  }

  function clampByte(v) {
    return v < 0 ? 0 : v > 255 ? 255 : v | 0;
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
  }

  function makeCanvasTexture(canvas, isColor, repeatX, repeatY) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.anisotropy = 4;
    if (isColor) {
      if (THREE.SRGBColorSpace) {
        tex.colorSpace = THREE.SRGBColorSpace;
      } else if (THREE.sRGBEncoding) {
        tex.encoding = THREE.sRGBEncoding;
      }
    }
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * 3×3 Sobelフィルタによる接空間法線マップ生成（浮動小数点ハイト配列またはCanvas入力両対応）
   */
  function heightToNormalCanvas(heightSource, strength, explicitSize) {
    let s, hBuf;
    if (heightSource instanceof Float32Array) {
      s = explicitSize || Math.round(Math.sqrt(heightSource.length));
      hBuf = heightSource;
    } else {
      s = heightSource.width;
      const ctxSrc = heightSource.getContext('2d');
      const srcData = ctxSrc.getImageData(0, 0, s, s).data;
      hBuf = new Float32Array(s * s);
      const inv255 = 1 / 255;
      for (let i = 0, n = s * s; i < n; i++) {
        hBuf[i] = srcData[i * 4] * inv255;
      }
    }

    const cNorm = document.createElement('canvas');
    cNorm.width = cNorm.height = s;
    const ctxN = cNorm.getContext('2d');
    const imgN = ctxN.createImageData(s, s);
    const dN = imgN.data;
    const mask = s - 1;
    const isPow2 = (s & mask) === 0;
    const amp = strength !== undefined ? strength : 2.2;

    for (let y = 0; y < s; y++) {
      const ym1 = isPow2 ? ((y - 1) & mask) * s : (((y - 1 + s) % s) * s);
      const y0 = y * s;
      const yp1 = isPow2 ? ((y + 1) & mask) * s : (((y + 1) % s) * s);

      for (let x = 0; x < s; x++) {
        const xm1 = isPow2 ? ((x - 1) & mask) : ((x - 1 + s) % s);
        const xp1 = isPow2 ? ((x + 1) & mask) : ((x + 1) % s);

        const tl = hBuf[ym1 + xm1];
        const tc = hBuf[ym1 + x];
        const tr = hBuf[ym1 + xp1];
        const ml = hBuf[y0 + xm1];
        const mr = hBuf[y0 + xp1];
        const bl = hBuf[yp1 + xm1];
        const bc = hBuf[yp1 + x];
        const br = hBuf[yp1 + xp1];

        const dX = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
        const dY = (bl + 2 * bc + br) - (tl + 2 * tc + tr);

        const nx = -dX * amp;
        const ny = dY * amp;
        const nz = 1.0;
        const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);

        const idx = (y0 + x) * 4;
        dN[idx] = clampByte((nx * invLen * 0.5 + 0.5) * 255);
        dN[idx + 1] = clampByte((ny * invLen * 0.5 + 0.5) * 255);
        dN[idx + 2] = clampByte((nz * invLen * 0.5 + 0.5) * 255);
        dN[idx + 3] = 255;
      }
    }
    ctxN.putImageData(imgN, 0, 0);
    return cNorm;
  }

  function allocatePbrBuffers(size) {
    const cMap = document.createElement('canvas');
    const cRough = document.createElement('canvas');
    const cAo = document.createElement('canvas');
    cMap.width = cRough.width = cAo.width = size;
    cMap.height = cRough.height = cAo.height = size;
    return {
      size: size,
      cMap: cMap,
      cRough: cRough,
      cAo: cAo,
      ctxMap: cMap.getContext('2d'),
      ctxRough: cRough.getContext('2d'),
      ctxAo: cAo.getContext('2d'),
      heightBuf: new Float32Array(size * size)
    };
  }

  function packPbrTextures(bufs, normalStrength, repeatX, repeatY) {
    const cNormal = heightToNormalCanvas(bufs.heightBuf, normalStrength, bufs.size);
    return {
      map: makeCanvasTexture(bufs.cMap, true, repeatX, repeatY),
      normalMap: makeCanvasTexture(cNormal, false, repeatX, repeatY),
      roughnessMap: makeCanvasTexture(bufs.cRough, false, repeatX, repeatY),
      aoMap: makeCanvasTexture(bufs.cAo, false, repeatX, repeatY)
    };
  }

  /**
   * 0. プロシージャルPMREM環境マップ用 Equirectangular テクスチャ（512×256）
   */
  function createWorkshopEnvTexture(width, height) {
    const w = width || 512;
    const h = height || 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    const d = img.data;

    const lamps = [
      { u: 0.23, v: 0.27, rad: 0.11, r: 255, g: 214, b: 154, boost: 1.35 },
      { u: 0.52, v: 0.22, rad: 0.095, r: 255, g: 210, b: 148, boost: 1.45 },
      { u: 0.79, v: 0.28, rad: 0.11, r: 255, g: 206, b: 142, boost: 1.30 }
    ];

    for (let y = 0; y < h; y++) {
      const v = y / (h - 1);
      const elev = (0.5 - v) * Math.PI;
      const cosE = Math.cos(elev);
      const horizBand = Math.exp(-Math.pow((v - 0.50) / 0.11, 2));
      const winElev = v < 0.48 ? Math.exp(-Math.pow((v - 0.31) / 0.055, 2)) : 0;
      const skyBand = v < 0.48 ? smoothstep(0.42, 0.08, v) : 0;
      const floorT = v >= 0.48 ? smoothstep(0.50, 0.92, v) : 0;

      for (let x = 0; x < w; x++) {
        const u = x / w;
        const az = u * Math.PI * 2;

        let r, g, b;
        if (v < 0.48) {
          const trussRib = 0.65 + 0.35 * Math.cos(az * 6.0);
          r = 22 + skyBand * 72 * trussRib;
          g = 30 + skyBand * 94 * trussRib;
          b = 42 + skyBand * 116 * trussRib;

          const winMullion = Math.sin(u * Math.PI * 2 * 16) > -0.65 ? 1.0 : 0.28;
          const sideMask = Math.pow(Math.abs(Math.sin(az)), 1.6);
          const winGlow = winElev * winMullion * sideMask;
          r += winGlow * 96;
          g += winGlow * 132;
          b += winGlow * 164;
        } else {
          r = 24 * (1 - floorT) + 11 * floorT;
          g = 26 * (1 - floorT) + 15 * floorT;
          b = 32 * (1 - floorT) + 21 * floorT;
        }

        const stageDir = Math.max(0, Math.cos(az - Math.PI));
        const brickDir = 1.0 - stageDir * 0.7;
        r += horizBand * (brickDir * 82 + stageDir * 68);
        g += horizBand * (brickDir * 48 + stageDir * 138);
        b += horizBand * (brickDir * 32 + stageDir * 168);

        for (let i = 0; i < lamps.length; i++) {
          const L = lamps[i];
          let du = Math.abs(u - L.u);
          if (du > 0.5) du = 1.0 - du;
          const dv = v - L.v;
          const dist2 = du * du * cosE * cosE + dv * dv;
          const maxD = L.rad * 2.6;
          if (dist2 < maxD * maxD) {
            const r2 = L.rad * L.rad;
            const halo = Math.exp(-dist2 / (r2 * 0.85));
            const core = Math.exp(-dist2 / (r2 * 0.11));
            r += (L.r * halo * 0.65 + 255 * core * 0.85) * L.boost;
            g += (L.g * halo * 0.65 + 244 * core * 0.85) * L.boost;
            b += (L.b * halo * 0.65 + 218 * core * 0.85) * L.boost;
          }
        }

        const idx = (y * w + x) * 4;
        d[idx] = clampByte(r);
        d[idx + 1] = clampByte(g);
        d[idx + 2] = clampByte(b);
        d[idx + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    if (THREE.SRGBColorSpace) {
      tex.colorSpace = THREE.SRGBColorSpace;
    } else if (THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * 1. 鋳鉄縞鋼板床（1024×1024）
   */
  function createIronFloorTextures(size, repeatX, repeatY) {
    const s = size || 1024;
    const b = allocatePbrBuffers(s);
    const imgM = b.ctxMap.createImageData(s, s);
    const imgR = b.ctxRough.createImageData(s, s);
    const imgA = b.ctxAo.createImageData(s, s);
    const dM = imgM.data;
    const dR = imgR.data;
    const dA = imgA.data;
    const hBuf = b.heightBuf;

    const grimeLut = buildFbmLut(128, 6, 4, 101);
    const fineTile = getSharedFineTile();
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const pv = (v * 4) % 1;
      const seamV = Math.min(pv, 1 - pv);
      const cellV = (v * 20) % 1;
      const cellRow = Math.floor(v * 20);
      const fineRow = (y & 255) * 256;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = y * s + x;
        const idx = pIdx * 4;

        const grime = sampleLut(grimeLut, 128, u, v);
        const fine = fineTile[fineRow + (x & 255)];

        const cellU = (u * 20) % 1;
        const parity = ((Math.floor(u * 20) + cellRow) & 1) === 0;
        const du = cellU - 0.5;
        const dv = cellV - 0.5;
        const rotA = parity ? (du + dv) * 0.7071 : (du - dv) * 0.7071;
        const rotB = parity ? (du - dv) * 0.7071 : (du + dv) * 0.7071;
        const lugDist = (rotA * rotA) / 0.115 + (rotB * rotB) / 0.017;
        const lug = lugDist < 1.0 ? Math.sqrt(1.0 - lugDist) : 0.0;
        const lugCrown = lug > 0.62 ? (lug - 0.62) / 0.38 : 0.0;

        const pu = (u * 4) % 1;
        const seamDist = Math.min(pu, 1 - pu, seamV);
        const plateSeam = seamDist < 0.011 ? 1.0 - seamDist / 0.011 : 0.0;

        const oilPool = grime < 0.31 ? smoothstep(0.31, 0.14, grime) : 0.0;
        const drySoot = grime > 0.58 ? smoothstep(0.58, 0.88, grime) : 0.0;

        const baseLum =
          32 +
          fine * 12 +
          lug * 26 +
          lugCrown * 24 -
          drySoot * 13 -
          oilPool * 14 -
          plateSeam * 18;

        dM[idx] = clampByte(baseLum * 0.95 + oilPool * 7);
        dM[idx + 1] = clampByte(baseLum * 0.99 + oilPool * 5);
        dM[idx + 2] = clampByte(baseLum * 1.06);
        dM[idx + 3] = 255;

        hBuf[pIdx] = clamp01(0.42 + lug * 0.46 - plateSeam * 0.34 + (fine - 0.5) * 0.08);

        let rough = 0.72 + drySoot * 0.18 + (fine - 0.5) * 0.08;
        rough = rough * (1 - lugCrown) + 0.27 * lugCrown;
        rough = rough * (1 - oilPool * 0.85) + 0.14 * (oilPool * 0.85);
        const rByte = clampByte(rough * 255);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rByte;
        dR[idx + 3] = 255;

        const aoVal = clampByte((0.68 + lug * 0.30 - plateSeam * 0.48 - drySoot * 0.12) * 255);
        dA[idx] = dA[idx + 1] = dA[idx + 2] = aoVal;
        dA[idx + 3] = 255;
      }
    }

    b.ctxMap.putImageData(imgM, 0, 0);
    b.ctxRough.putImageData(imgR, 0, 0);
    b.ctxAo.putImageData(imgA, 0, 0);
    return packPbrTextures(b, 2.8, repeatX || 4, repeatY || 3.5);
  }

  /**
   * 2. 工場煉瓦・モルタル壁（1024×1024）：24段×12列の非周期トーン煉瓦・欠け角・白華・漆喰補修・煤
   */
  function createBrickWallTextures(size, repeatX, repeatY) {
    const s = size || 1024;
    const b = allocatePbrBuffers(s);
    const imgM = b.ctxMap.createImageData(s, s);
    const imgR = b.ctxRough.createImageData(s, s);
    const imgA = b.ctxAo.createImageData(s, s);
    const dM = imgM.data;
    const dR = imgR.data;
    const dA = imgA.data;
    const hBuf = b.heightBuf;

    const macroLut = buildFbmLut(128, 4, 4, 303);
    const plasterLut = buildFbmLut(128, 3, 3, 317);
    const fineTile = getSharedFineTile();
    const rows = 24;
    const cols = 12;
    const invS = 1 / s;

    // 24×12煉瓦セルごとの固有トーンを事前計算
    const cellTone = new Float32Array(rows * cols);
    const cellHue = new Float32Array(rows * cols);
    const cellChip = new Float32Array(rows * cols);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const ci = r * cols + c;
        cellTone[ci] = hash2D(c, r, 505);
        cellHue[ci] = hash2D(c, r, 619);
        cellChip[ci] = hash2D(c, r, 733);
      }
    }

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const rowF = v * rows;
      const rowIdx = Math.floor(rowF);
      const localV = rowF - rowIdx;
      const stagger = (rowIdx & 1) * 0.5;
      const sootBand = 0.16 * Math.pow(Math.cos(v * Math.PI * 2) * 0.5 + 0.5, 2.2);
      const fineRow = ((y + 73) & 255) * 256;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = y * s + x;
        const idx = pIdx * 4;

        const macro = sampleLut(macroLut, 128, u, v);
        const plasterNoise = sampleLut(plasterLut, 128, u, v);
        const grain = fineTile[fineRow + ((x + 41) & 255)];

        const colF = u * cols + stagger;
        const colIdx = ((Math.floor(colF) % cols) + cols) % cols;
        const localU = colF - Math.floor(colF);

        const cKey = rowIdx * cols + colIdx;
        const brickTone = cellTone[cKey];
        const brickHue = cellHue[cKey];
        const brickChip = cellChip[cKey];

        const chipWarp =
          brickChip > 0.72 && localU > 0.78 && localV > 0.68
            ? (localU - 0.78) * (localV - 0.68) * 1.8
            : 0;
        const mu = 0.042 + (grain - 0.5) * 0.012 + chipWarp;
        const mv = 0.085 + (grain - 0.5) * 0.022 + chipWarp;
        const isMortar =
          localU < mu || localU > 1.0 - mu || localV < mv || localV > 1.0 - mv;

        const plasterPatch = smoothstep(0.73, 0.81, plasterNoise);
        const efflo =
          macro > 0.66 && plasterNoise < 0.42
            ? smoothstep(0.66, 0.84, macro) * 0.42
            : 0;

        let rCol, gCol, bCol, hVal, roughVal, aoVal;

        if (isMortar) {
          const mLum = (40 + grain * 18 + macro * 12) * (1 - sootBand);
          rCol = mLum * 0.98;
          gCol = mLum * 0.95;
          bCol = mLum * 0.90;
          hVal = 0.20 + grain * 0.11;
          roughVal = 0.95;
          aoVal = 0.44 + grain * 0.12;
        } else {
          const soot = clamp01((1 - macro) * 0.42 + sootBand);
          let brR = 88 + brickTone * 44 + (brickHue - 0.5) * 20 + grain * 15;
          let brG = 48 + brickTone * 24 + (brickHue - 0.5) * 8 + grain * 11;
          let brB = 38 + brickTone * 16 - (brickHue - 0.5) * 6 + grain * 9;

          if (brickTone < 0.14) {
            brR *= 0.64;
            brG *= 0.68;
            brB *= 0.76;
          }

          rCol = brR * (1 - soot) + efflo * 115;
          gCol = brG * (1 - soot) + efflo * 112;
          bCol = brB * (1 - soot) + efflo * 106;

          const edgeBevel = Math.min(
            (localU - mu) * 14,
            (1 - mu - localU) * 14,
            (localV - mv) * 9,
            (1 - mv - localV) * 9,
            1.0
          );
          const tilt = (brickHue - 0.5) * 0.08 * (localV - 0.5);
          hVal = 0.46 + edgeBevel * 0.34 + (grain - 0.5) * 0.14 + tilt;
          roughVal = clamp01(0.88 + (grain - 0.5) * 0.12 + efflo * 0.06);
          aoVal = 0.62 + edgeBevel * 0.36 - soot * 0.16;
        }

        if (plasterPatch > 0.001) {
          const pLum = (56 + grain * 20 + macro * 10) * (1 - sootBand * 0.8);
          rCol = rCol * (1 - plasterPatch) + pLum * 0.96 * plasterPatch;
          gCol = gCol * (1 - plasterPatch) + pLum * 0.95 * plasterPatch;
          bCol = bCol * (1 - plasterPatch) + pLum * 0.92 * plasterPatch;
          hVal = hVal * (1 - plasterPatch * 0.82) + (0.66 + (grain - 0.5) * 0.1) * (plasterPatch * 0.82);
          roughVal = roughVal * (1 - plasterPatch) + 0.93 * plasterPatch;
          aoVal = aoVal * (1 - plasterPatch) + 0.82 * plasterPatch;
        }

        dM[idx] = clampByte(rCol);
        dM[idx + 1] = clampByte(gCol);
        dM[idx + 2] = clampByte(bCol);
        dM[idx + 3] = 255;

        hBuf[pIdx] = clamp01(hVal);

        const rByte = clampByte(roughVal * 255);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rByte;
        dR[idx + 3] = 255;

        const aByte = clampByte(clamp01(aoVal) * 255);
        dA[idx] = dA[idx + 1] = dA[idx + 2] = aByte;
        dA[idx + 3] = 255;
      }
    }

    b.ctxMap.putImageData(imgM, 0, 0);
    b.ctxRough.putImageData(imgR, 0, 0);
    b.ctxAo.putImageData(imgA, 0, 0);
    return packPbrTextures(b, 3.1, repeatX || 1, repeatY || 1);
  }

  /**
   * 3. コンクリート腰壁・基礎パネル（512×512）
   */
  function createConcreteDadoTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const imgM = b.ctxMap.createImageData(s, s);
    const imgR = b.ctxRough.createImageData(s, s);
    const imgA = b.ctxAo.createImageData(s, s);
    const dM = imgM.data;
    const dR = imgR.data;
    const dA = imgA.data;
    const hBuf = b.heightBuf;

    const blotchLut = buildFbmLut(128, 5, 4, 1401);
    const fineTile = getSharedFineTile();
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const formLine = Math.min((v * 4) % 1, 1 - ((v * 4) % 1)) < 0.014 ? 1 : 0;
      const bottomGrime = smoothstep(0.55, 0.98, v) * 0.35;
      const fineRow = ((y + 19) & 255) * 256;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = y * s + x;
        const idx = pIdx * 4;

        const blotch = sampleLut(blotchLut, 128, u, v);
        const pit = fineTile[fineRow + ((x + 113) & 255)];
        const pinhole = pit < 0.18 ? (0.18 - pit) * 3.5 : 0;
        const panelJoint = Math.min((u * 2) % 1, 1 - ((u * 2) % 1)) < 0.012 ? 1 : 0;

        const lum =
          (42 + blotch * 22 + pit * 10 - pinhole * 18 - formLine * 10 - panelJoint * 16) *
          (1 - bottomGrime);

        dM[idx] = clampByte(lum * 0.98);
        dM[idx + 1] = clampByte(lum * 1.0);
        dM[idx + 2] = clampByte(lum * 1.04);
        dM[idx + 3] = 255;

        hBuf[pIdx] = clamp01(
          0.56 + (blotch - 0.5) * 0.14 + (pit - 0.5) * 0.16 - pinhole * 0.32 - formLine * 0.18 - panelJoint * 0.3
        );

        const rByte = clampByte((0.86 + pinhole * 0.08 - bottomGrime * 0.15) * 255);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rByte;
        dR[idx + 3] = 255;

        const aByte = clampByte((0.86 - pinhole * 0.42 - panelJoint * 0.45 - bottomGrime * 0.22) * 255);
        dA[idx] = dA[idx + 1] = dA[idx + 2] = aByte;
        dA[idx + 3] = 255;
      }
    }

    b.ctxMap.putImageData(imgM, 0, 0);
    b.ctxRough.putImageData(imgR, 0, 0);
    b.ctxAo.putImageData(imgA, 0, 0);
    return packPbrTextures(b, 2.2, repeatX || 1, repeatY || 1);
  }

  /**
   * 4. 黒染め砂型鋳鉄（512×512）：darkCastIronMat 専用
   */
  function createDarkCastIronTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const imgM = b.ctxMap.createImageData(s, s);
    const imgR = b.ctxRough.createImageData(s, s);
    const imgA = b.ctxAo.createImageData(s, s);
    const dM = imgM.data;
    const dR = imgR.data;
    const dA = imgA.data;
    const hBuf = b.heightBuf;

    const oxideLut = buildFbmLut(128, 6, 3, 1701);
    const fineTile = getSharedFineTile();
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const r1 = (y & 255) * 256;
      const r2 = ((y * 2 + 57) & 255) * 256;
      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = y * s + x;
        const idx = pIdx * 4;

        const sand1 = fineTile[r1 + (x & 255)];
        const sand2 = fineTile[r2 + ((x * 2 + 31) & 255)];
        const oxide = sampleLut(oxideLut, 128, u, v);
        const sand = sand1 * 0.55 + sand2 * 0.45;
        const pit = sand < 0.22 ? (0.22 - sand) * 2.6 : 0;
        const rub = oxide > 0.66 ? (oxide - 0.66) * 1.9 : 0;

        const r = 36 + oxide * 14 + sand * 11 + rub * 26 - pit * 14;
        const g = 42 + oxide * 15 + sand * 12 + rub * 28 - pit * 15;
        const bl = 50 + oxide * 17 + sand * 14 + rub * 32 - pit * 16;

        dM[idx] = clampByte(r);
        dM[idx + 1] = clampByte(g);
        dM[idx + 2] = clampByte(bl);
        dM[idx + 3] = 255;

        hBuf[pIdx] = clamp01(0.52 + (sand - 0.5) * 0.34 - pit * 0.32 + (oxide - 0.5) * 0.12);

        const rough = clamp01(0.76 + (0.5 - sand) * 0.14 + pit * 0.14 - rub * 0.26);
        const rByte = clampByte(rough * 255);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rByte;
        dR[idx + 3] = 255;

        const aByte = clampByte(clamp01(0.88 - pit * 0.42) * 255);
        dA[idx] = dA[idx + 1] = dA[idx + 2] = aByte;
        dA[idx + 3] = 255;
      }
    }

    b.ctxMap.putImageData(imgM, 0, 0);
    b.ctxRough.putImageData(imgR, 0, 0);
    b.ctxAo.putImageData(imgA, 0, 0);
    return packPbrTextures(b, 2.3, repeatX || 2, repeatY || 2);
  }

  /**
   * 5. ヘアライン切削鋼（512×512）：周波数192の異方性ヘアライン＋油膜ムラ
   */
  function createBrushedSteelTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const imgM = b.ctxMap.createImageData(s, s);
    const imgR = b.ctxRough.createImageData(s, s);
    const imgA = b.ctxAo.createImageData(s, s);
    const dM = imgM.data;
    const dR = imgR.data;
    const dA = imgA.data;
    const hBuf = b.heightBuf;

    const oilLut = buildFbmLut(128, 6, 3, 810);
    const hairLut = buildValueLut(64, 256, 10, 192, 809);
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const streak192 = valueNoisePeriodic(0.35, v * 192, 4, 192, 808);
      const hRow = (y & 255) * 64;
      const hRow2 = ((y * 2 + 13) & 255) * 64;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = y * s + x;
        const idx = pIdx * 4;

        const brush = hairLut[hRow + ((x >> 3) & 63)];
        const fineScratch = hairLut[hRow2 + ((x >> 2) & 63)];
        const oilFilm = sampleLut(oilLut, 128, u, v);

        const hairline = brush * 0.62 + streak192 * 0.38;
        const lum = 132 + hairline * 44 + (oilFilm - 0.5) * 26 + (fineScratch - 0.5) * 14;

        dM[idx] = clampByte(lum * 0.94 + oilFilm * 6);
        dM[idx + 1] = clampByte(lum * 0.99);
        dM[idx + 2] = clampByte(lum * 1.07);
        dM[idx + 3] = 255;

        hBuf[pIdx] = clamp01(0.5 + (hairline - 0.5) * 0.38 + (fineScratch - 0.5) * 0.14);

        const rough = clamp01(0.22 + (1 - oilFilm) * 0.16 + (0.5 - hairline) * 0.1);
        const rByte = clampByte(rough * 255);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rByte;
        dR[idx + 3] = 255;

        const aByte = clampByte(clamp01(0.86 + hairline * 0.14) * 255);
        dA[idx] = dA[idx + 1] = dA[idx + 2] = aByte;
        dA[idx + 3] = 255;
      }
    }

    b.ctxMap.putImageData(imgM, 0, 0);
    b.ctxRough.putImageData(imgR, 0, 0);
    b.ctxAo.putImageData(imgA, 0, 0);
    return packPbrTextures(b, 1.65, repeatX || 2, repeatY || 2);
  }

  /**
   * 6. 鍛造・経年真鍮（512×512）：agedBrassMat
   */
  function createAgedBrassTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const imgM = b.ctxMap.createImageData(s, s);
    const imgR = b.ctxRough.createImageData(s, s);
    const imgA = b.ctxAo.createImageData(s, s);
    const dM = imgM.data;
    const dR = imgR.data;
    const dA = imgA.data;
    const hBuf = b.heightBuf;

    const hammerLut = buildFbmLut(128, 12, 3, 901);
    const patinaLut = buildFbmLut(128, 5, 3, 913);
    const fineTile = getSharedFineTile();
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const fRow = ((y + 91) & 255) * 256;
      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = y * s + x;
        const idx = pIdx * 4;

        const hammer = sampleLut(hammerLut, 128, u, v);
        const patina = sampleLut(patinaLut, 128, u, v);
        const polish = fineTile[fRow + ((x + 67) & 255)];

        const crown = smoothstep(0.38, 0.82, hammer);
        const cavity = 1.0 - crown;
        const verdigris = hammer < 0.29 && patina < 0.48 ? smoothstep(0.29, 0.12, hammer) : 0;
        const oxideBrown = cavity * (0.35 + (1 - patina) * 0.45);

        let r = 196 * crown + 96 * (1 - crown) + polish * 16;
        let g = 152 * crown + 68 * (1 - crown) + polish * 13;
        let bl = 68 * crown + 34 * (1 - crown) + polish * 8;

        r = r * (1 - verdigris * 0.55) + 64 * (verdigris * 0.55);
        g = g * (1 - verdigris * 0.55) + 124 * (verdigris * 0.55);
        bl = bl * (1 - verdigris * 0.55) + 104 * (verdigris * 0.55);

        dM[idx] = clampByte(r);
        dM[idx + 1] = clampByte(g);
        dM[idx + 2] = clampByte(bl);
        dM[idx + 3] = 255;

        hBuf[pIdx] = clamp01(0.35 + crown * 0.48 + (polish - 0.5) * 0.08 - verdigris * 0.12);

        const rough = clamp01(0.20 * crown + 0.76 * cavity + verdigris * 0.12 + (polish - 0.5) * 0.06);
        const rByte = clampByte(rough * 255);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rByte;
        dR[idx + 3] = 255;

        const aByte = clampByte(clamp01(0.95 - oxideBrown * 0.35 - verdigris * 0.25) * 255);
        dA[idx] = dA[idx + 1] = dA[idx + 2] = aByte;
        dA[idx + 3] = 255;
      }
    }

    b.ctxMap.putImageData(imgM, 0, 0);
    b.ctxRough.putImageData(imgR, 0, 0);
    b.ctxAo.putImageData(imgA, 0, 0);
    return packPbrTextures(b, 1.85, repeatX || 1, repeatY || 1);
  }

  /**
   * 7. 重厚オーク古材（512×512）：oakWoodMat
   */
  function createOakWoodTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const imgM = b.ctxMap.createImageData(s, s);
    const imgR = b.ctxRough.createImageData(s, s);
    const imgA = b.ctxAo.createImageData(s, s);
    const dM = imgM.data;
    const dR = imgR.data;
    const dA = imgA.data;
    const hBuf = b.heightBuf;

    const warpLut = buildFbmLut(128, 4, 3, 606);
    const oilSheenLut = buildFbmLut(128, 5, 3, 631);
    const vesselLut = buildValueLut(256, 128, 128, 24, 707);
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const plankIdx = Math.floor(v * 4);
      const pv = (v * 4) % 1;
      const plankSeam = Math.min(pv, 1 - pv) < 0.014 ? 1.0 - Math.min(pv, 1 - pv) / 0.014 : 0.0;
      const plankTone = hash2D(plankIdx, 3, 647);
      const vRow = ((y >> 2) & 127) * 256;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = y * s + x;
        const idx = pIdx * 4;

        const warp = sampleLut(warpLut, 128, u, v) * 0.28;
        const sheen = sampleLut(oilSheenLut, 128, u, v);
        const ringCoord = v * 10.0 + plankTone * 2.3 + warp * 5.8 + Math.sin((u + plankTone) * Math.PI * 2) * 0.2;
        const ring = 0.5 + 0.5 * Math.sin(ringCoord * Math.PI * 2);
        const vessel = vesselLut[vRow + (x & 255)];
        const pore = vessel < 0.24 ? (0.24 - vessel) * 3.0 : 0.0;

        const woodFactor = ring * 0.62 + vessel * 0.38;
        const toneMul = 0.88 + plankTone * 0.24;
        const r = (92 + woodFactor * 52 - pore * 24 - plankSeam * 52) * toneMul;
        const g = (58 + woodFactor * 35 - pore * 17 - plankSeam * 36) * toneMul;
        const bl = (32 + woodFactor * 20 - pore * 10 - plankSeam * 22) * toneMul;

        dM[idx] = clampByte(r);
        dM[idx + 1] = clampByte(g);
        dM[idx + 2] = clampByte(bl);
        dM[idx + 3] = 255;

        hBuf[pIdx] = clamp01(0.55 + ring * 0.16 + (vessel - 0.5) * 0.18 - pore * 0.26 - plankSeam * 0.42);

        const rough = clamp01(0.45 + (1 - sheen) * 0.26 + pore * 0.14 + plankSeam * 0.12);
        const rByte = clampByte(rough * 255);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rByte;
        dR[idx + 3] = 255;

        const aByte = clampByte(clamp01(0.92 - pore * 0.32 - plankSeam * 0.54) * 255);
        dA[idx] = dA[idx + 1] = dA[idx + 2] = aByte;
        dA[idx + 3] = 255;
      }
    }

    b.ctxMap.putImageData(imgM, 0, 0);
    b.ctxRough.putImageData(imgR, 0, 0);
    b.ctxAo.putImageData(imgA, 0, 0);
    return packPbrTextures(b, 2.1, repeatX || 1, repeatY || 1);
  }

  /**
   * 8. キャンバスゴムベルト（512×512）：rubberBeltMat
   */
  function createCanvasRubberBeltTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const imgM = b.ctxMap.createImageData(s, s);
    const imgR = b.ctxRough.createImageData(s, s);
    const imgA = b.ctxAo.createImageData(s, s);
    const dM = imgM.data;
    const dR = imgR.data;
    const dA = imgA.data;
    const hBuf = b.heightBuf;

    const wearLut = buildFbmLut(128, 7, 3, 1005);
    const scuffLut = buildFbmLut(128, 18, 2, 1031);
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const weft = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 72);
      const centerBand = v > 0.09 && v < 0.91;
      const absV = Math.abs(v - 0.5);

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = y * s + x;
        const idx = pIdx * 4;

        const warp = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 72);
        const weave = (warp + weft) * 0.5;
        const wear = sampleLut(wearLut, 128, u, v);
        const scuffN = sampleLut(scuffLut, 128, u, v);

        const chevPhase = (u * 8 + absV * 3.1) % 1;
        let rib = 0;
        if (centerBand && chevPhase < 0.24) {
          rib = Math.sin((chevPhase / 0.24) * Math.PI);
        }

        const whiteScuff =
          scuffN > 0.68 && wear > 0.52 && absV < 0.34
            ? (scuffN - 0.68) * 2.2
            : 0;

        const base = 28 + weave * 12 + rib * 18 + wear * 12 + whiteScuff * 48;
        dM[idx] = clampByte(base * 1.02);
        dM[idx + 1] = clampByte(base * 1.0);
        dM[idx + 2] = clampByte(base * 0.98);
        dM[idx + 3] = 255;

        hBuf[pIdx] = clamp01(0.32 + weave * 0.14 + rib * 0.48 - whiteScuff * 0.05);

        const rough = clamp01(0.88 - rib * 0.12 + (weave - 0.5) * 0.08 + whiteScuff * 0.06);
        const rByte = clampByte(rough * 255);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rByte;
        dR[idx + 3] = 255;

        const aByte = clampByte(clamp01(0.72 + rib * 0.26 + weave * 0.06) * 255);
        dA[idx] = dA[idx + 1] = dA[idx + 2] = aByte;
        dA[idx + 3] = 255;
      }
    }

    b.ctxMap.putImageData(imgM, 0, 0);
    b.ctxRough.putImageData(imgR, 0, 0);
    b.ctxAo.putImageData(imgA, 0, 0);
    return packPbrTextures(b, 2.6, repeatX || 3, repeatY || 1);
  }

  /**
   * 9. 成形樹脂・釉薬セラミック塊（主役ブロック5色、各512×512）
   */
  function createMoldedResinTextures(size, baseHex, seedOffset) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const imgM = b.ctxMap.createImageData(s, s);
    const imgR = b.ctxRough.createImageData(s, s);
    const imgA = b.ctxAo.createImageData(s, s);
    const dM = imgM.data;
    const dR = imgR.data;
    const dA = imgA.data;
    const hBuf = b.heightBuf;

    const baseR = (baseHex >> 16) & 255;
    const baseG = (baseHex >> 8) & 255;
    const baseB = baseHex & 255;
    const off = seedOffset || 0;
    const seed = 1200 + off * 41;
    const mottlingLut = buildFbmLut(64, 6, 3, seed + 11);
    const fineTile = getSharedFineTile();
    const ox = (off * 53) & 255;
    const oy = (off * 89) & 255;
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const dv = Math.min(v, 1 - v);
      const dyCenter = v - 0.5;
      const fRow = ((y + oy) & 255) * 256;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = y * s + x;
        const idx = pIdx * 4;

        const stipple = fineTile[fRow + ((x + ox) & 255)];
        const mottling = sampleLut(mottlingLut, 64, u, v);

        const borderDist = Math.min(u, 1 - u, dv);
        let groove = 0.0;
        if (borderDist > 0.115 && borderDist < 0.165) {
          const t = (borderDist - 0.115) / 0.05;
          groove = -Math.sin(t * Math.PI);
        } else if (borderDist <= 0.115) {
          groove = 0.28 * smoothstep(0.02, 0.09, borderDist);
        }

        const dxCenter = u - 0.5;
        const rad2 = dxCenter * dxCenter + dyCenter * dyCenter;
        let ringGroove = 0;
        if (rad2 > 0.0576 && rad2 < 0.075625) {
          const rad = Math.sqrt(rad2);
          ringGroove = -0.65 * Math.sin(((rad - 0.24) / 0.035) * Math.PI);
        }

        const totalGroove = groove + ringGroove;
        const cavityDark = totalGroove < 0 ? totalGroove * 0.24 : totalGroove * 0.11;
        const shade = 0.92 + (mottling - 0.5) * 0.16 + (stipple - 0.5) * 0.05 + cavityDark;
        const hiAdd = totalGroove > 0 ? totalGroove * 18 : 0;

        dM[idx] = clampByte(baseR * shade + hiAdd);
        dM[idx + 1] = clampByte(baseG * shade + hiAdd);
        dM[idx + 2] = clampByte(baseB * shade + hiAdd);
        dM[idx + 3] = 255;

        hBuf[pIdx] = clamp01(0.54 + (stipple - 0.5) * 0.11 + totalGroove * 0.28 + (mottling - 0.5) * 0.06);

        const rough = clamp01(0.28 + stipple * 0.12 + (totalGroove < 0 ? -totalGroove * 0.22 : -totalGroove * 0.06));
        const rByte = clampByte(rough * 255);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rByte;
        dR[idx + 3] = 255;

        const ao = clamp01(0.96 + (totalGroove < 0 ? totalGroove * 0.45 : 0));
        const aByte = clampByte(ao * 255);
        dA[idx] = dA[idx + 1] = dA[idx + 2] = aByte;
        dA[idx + 3] = 255;
      }
    }

    b.ctxMap.putImageData(imgM, 0, 0);
    b.ctxRough.putImageData(imgR, 0, 0);
    b.ctxAo.putImageData(imgA, 0, 0);
    return packPbrTextures(b, 2.0, 1, 1);
  }

  /**
   * 10. 専用強化ガラス（512×512）：ストック槽点検窓・計器窓専用
   */
  function createIndustrialGlassTextures(size) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const imgM = b.ctxMap.createImageData(s, s);
    const imgR = b.ctxRough.createImageData(s, s);
    const imgA = b.ctxAo.createImageData(s, s);
    const dM = imgM.data;
    const dR = imgR.data;
    const dA = imgA.data;
    const hBuf = b.heightBuf;

    const smudgeLut = buildFbmLut(64, 5, 3, 2101);
    const fineTile = getSharedFineTile();
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const dv = Math.min(v, 1 - v);
      const dRow = ((y + 37) & 255) * 256;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = y * s + x;
        const idx = pIdx * 4;

        const edgeDist = Math.min(u, 1 - u, dv);
        const edgeVignette = 1.0 - smoothstep(0.015, 0.16, edgeDist);
        const smudge = sampleLut(smudgeLut, 64, u, v);
        const sx = ((x + (y >> 1)) & 255);
        const sy = (((y >> 2) - (x >> 3)) & 255) * 256;
        const microScratch = fineTile[sy + sx];
        const scratchLine = microScratch > 0.87 ? (microScratch - 0.87) * 4.2 : 0;
        const droplet = fineTile[dRow + ((x + 149) & 255)];
        const mist = edgeVignette * (0.55 + droplet * 0.45);

        dM[idx] = clampByte(186 - mist * 65 + scratchLine * 32);
        dM[idx + 1] = clampByte(214 - mist * 58 + scratchLine * 34);
        dM[idx + 2] = clampByte(228 - mist * 52 + scratchLine * 36);
        dM[idx + 3] = 255;

        hBuf[pIdx] = clamp01(0.5 + scratchLine * 0.14 + mist * (droplet - 0.5) * 0.18);

        const rough = clamp01(0.05 + smudge * 0.07 + mist * 0.42 + scratchLine * 0.25);
        const rByte = clampByte(rough * 255);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rByte;
        dR[idx + 3] = 255;

        const aByte = clampByte(clamp01(1.0 - edgeVignette * 0.35) * 255);
        dA[idx] = dA[idx + 1] = dA[idx + 2] = aByte;
        dA[idx + 3] = 255;
      }
    }

    b.ctxMap.putImageData(imgM, 0, 0);
    b.ctxRough.putImageData(imgR, 0, 0);
    b.ctxAo.putImageData(imgA, 0, 0);
    return packPbrTextures(b, 1.1, 1, 1);
  }

  /**
   * 11. 回転灯フレネルレンズ専用テクスチャ（512×512）
   */
  function createFresnelBeaconTextures(size) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const imgM = b.ctxMap.createImageData(s, s);
    const imgR = b.ctxRough.createImageData(s, s);
    const imgA = b.ctxAo.createImageData(s, s);
    const dM = imgM.data;
    const dR = imgR.data;
    const dA = imgA.data;
    const hBuf = b.heightBuf;
    const invS = 1 / s;

    const vertRibLut = new Float32Array(s);
    for (let x = 0; x < s; x++) {
      vertRibLut[x] = 0.5 + 0.5 * Math.cos(x * invS * Math.PI * 2 * 36);
    }

    for (let y = 0; y < s; y++) {
      const fresnelRing = ((y * invS) * 14) % 1;
      const ringComp = (1.0 - fresnelRing) * 0.45;
      for (let x = 0; x < s; x++) {
        const pIdx = y * s + x;
        const idx = pIdx * 4;
        const vertRib = vertRibLut[x];
        const prismH = vertRib * 0.55 + ringComp;

        dM[idx] = clampByte(228 + vertRib * 24);
        dM[idx + 1] = clampByte(142 + vertRib * 26);
        dM[idx + 2] = clampByte(32 + vertRib * 14);
        dM[idx + 3] = 255;

        hBuf[pIdx] = clamp01(0.2 + prismH * 0.65);

        const rByte = clampByte((0.08 + (1 - vertRib) * 0.08) * 255);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rByte;
        dR[idx + 3] = 255;

        dA[idx] = dA[idx + 1] = dA[idx + 2] = 245;
        dA[idx + 3] = 255;
      }
    }

    b.ctxMap.putImageData(imgM, 0, 0);
    b.ctxRough.putImageData(imgR, 0, 0);
    b.ctxAo.putImageData(imgA, 0, 0);
    return packPbrTextures(b, 2.5, 1, 1);
  }

  /**
   * 12. 表舞台バックライト拡散板（512×512）：網入り曇りガラス＋セル単位放射emissiveMap
   */
  function createFrostedBacklightTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const cEmissive = document.createElement('canvas');
    cEmissive.width = cEmissive.height = s;
    const ctxE = cEmissive.getContext('2d');

    const imgM = b.ctxMap.createImageData(s, s);
    const imgR = b.ctxRough.createImageData(s, s);
    const imgA = b.ctxAo.createImageData(s, s);
    const imgE = ctxE.createImageData(s, s);
    const dM = imgM.data;
    const dR = imgR.data;
    const dA = imgA.data;
    const dE = imgE.data;
    const hBuf = b.heightBuf;

    const frostLut = buildFbmLut(64, 18, 3, 2301);
    const fineTile = getSharedFineTile();
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const dy = (v - 0.5) * 2.0;
      const absDy = Math.abs(dy);
      const fRow = ((y + 123) & 255) * 256;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = y * s + x;
        const idx = pIdx * 4;

        const frost = sampleLut(frostLut, 64, u, v);
        const fineFrost = fineTile[fRow + ((x + 77) & 255)];

        const wA = Math.abs(((u + v) * 8) % 1 - 0.5);
        const wB = Math.abs(((u - v + 2) * 8) % 1 - 0.5);
        const wire = (wA < 0.032 || wB < 0.032) ? 1.0 : 0.0;

        const dx = (u - 0.5) * 2.0;
        const boxDist = Math.max(Math.abs(dx), absDy);
        const radialDist = Math.sqrt(dx * dx + dy * dy);
        const frameShadow = smoothstep(0.98, 0.72, boxDist);
        const centerGlow = clamp01((1.0 - radialDist * 0.58) * frameShadow);

        const wireDim = 1.0 - wire * 0.68;
        const lum = (118 + frost * 38 + fineFrost * 18) * frameShadow * wireDim + 18;

        dM[idx] = clampByte(lum * 0.72);
        dM[idx + 1] = clampByte(lum * 0.96);
        dM[idx + 2] = clampByte(lum * 1.08);
        dM[idx + 3] = 255;

        const em = centerGlow * wireDim * (0.86 + frost * 0.22);
        dE[idx] = clampByte(116 * em);
        dE[idx + 1] = clampByte(212 * em);
        dE[idx + 2] = clampByte(242 * em);
        dE[idx + 3] = 255;

        hBuf[pIdx] = clamp01(0.45 + (fineFrost - 0.5) * 0.22 + wire * 0.18);

        const rByte = clampByte(clamp01(0.44 + fineFrost * 0.16 - wire * 0.1) * 255);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rByte;
        dR[idx + 3] = 255;

        const aByte = clampByte(clamp01(0.35 + frameShadow * 0.65) * 255);
        dA[idx] = dA[idx + 1] = dA[idx + 2] = aByte;
        dA[idx + 3] = 255;
      }
    }

    b.ctxMap.putImageData(imgM, 0, 0);
    b.ctxRough.putImageData(imgR, 0, 0);
    b.ctxAo.putImageData(imgA, 0, 0);
    ctxE.putImageData(imgE, 0, 0);

    const packed = packPbrTextures(b, 1.35, repeatX || 5, repeatY || 6);
    packed.emissiveMap = makeCanvasTexture(cEmissive, true, repeatX || 5, repeatY || 6);
    return packed;
  }

  /**
   * 13. 床下冷却オイル水面（512×512）：coolantWaterMat
   */
  function createCoolantWaterTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const imgM = b.ctxMap.createImageData(s, s);
    const imgR = b.ctxRough.createImageData(s, s);
    const imgA = b.ctxAo.createImageData(s, s);
    const dM = imgM.data;
    const dR = imgR.data;
    const dA = imgA.data;
    const hBuf = b.heightBuf;

    const fbmLut = buildFbmLut(64, 7, 4, 1501);
    const sheenLut = buildFbmLut(64, 4, 3, 1531);
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = y * s + x;
        const idx = pIdx * 4;

        const w1 = Math.sin((u * 5 + v * 3) * Math.PI * 2);
        const w2 = Math.cos((u * 3 - v * 6) * Math.PI * 2);
        const fbm = sampleLut(fbmLut, 64, u, v);
        const film = sampleLut(sheenLut, 64, u, v);
        const ripple = 0.5 + 0.22 * w1 * w2 + (fbm - 0.5) * 0.48;

        const phase = film * 14.0;
        const iridR = 0.5 + 0.5 * Math.sin(phase);
        const iridG = 0.5 + 0.5 * Math.sin(phase + 2.1);
        const iridB = 0.5 + 0.5 * Math.sin(phase + 4.2);

        dM[idx] = clampByte(12 + ripple * 16 + iridR * 12);
        dM[idx + 1] = clampByte(34 + ripple * 34 + iridG * 14);
        dM[idx + 2] = clampByte(42 + ripple * 42 + iridB * 18);
        dM[idx + 3] = 255;

        hBuf[pIdx] = clamp01(0.3 + ripple * 0.45);

        const rByte = clampByte(clamp01(0.05 + (1 - ripple) * 0.07) * 255);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rByte;
        dR[idx + 3] = 255;

        dA[idx] = dA[idx + 1] = dA[idx + 2] = 240;
        dA[idx + 3] = 255;
      }
    }

    b.ctxMap.putImageData(imgM, 0, 0);
    b.ctxRough.putImageData(imgR, 0, 0);
    b.ctxAo.putImageData(imgA, 0, 0);
    return packPbrTextures(b, 1.45, repeatX || 3, repeatY || 1.5);
  }

  /**
   * 14. 煤・油垂れウェザリングデカール（256×256）
   */
  function createGrimeDecalTexture(size) {
    const s = size || 256;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(s, s);
    const d = img.data;
    const invS = 1 / s;
    const streakLut = buildFbmLut(64, 6, 3, 3101);
    const fineTile = getSharedFineTile();

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const vertFade = Math.sin(Math.pow(v, 0.72) * Math.PI);
      const fRow = (y & 255) * 256;
      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const idx = (y * s + x) * 4;

        const horizMask = Math.sin(u * Math.PI);
        const streak = sampleLut(streakLut, 64, (u * 2.0) % 1, v);
        const fine = fineTile[fRow + (x & 255)];
        const dripReach = 0.25 + streak * 0.75;
        const dripMask = v < dripReach ? (1.0 - v / dripReach) : 0.0;

        const alpha = clamp01(horizMask * vertFade * (dripMask * 0.78 + streak * 0.28) * (0.7 + fine * 0.45));
        d[idx] = 10;
        d[idx + 1] = 11;
        d[idx + 2] = 13;
        d[idx + 3] = clampByte(alpha * 215);
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = makeCanvasTexture(c, true, 1, 1);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  /**
   * 15. 放射ソフト接地AOデカール（256×256）
   */
  function createContactShadowTexture(size) {
    const s = size || 256;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(s * 0.5, s * 0.5, s * 0.05, s * 0.5, s * 0.5, s * 0.5);
    g.addColorStop(0.0, 'rgba(5, 7, 10, 0.88)');
    g.addColorStop(0.48, 'rgba(5, 7, 10, 0.48)');
    g.addColorStop(1.0, 'rgba(5, 7, 10, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    const tex = makeCanvasTexture(c, true, 1, 1);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  /**
   * 16. 長方形ソフト接地AOデカール（256×256）
   */
  function createRectContactShadowTexture(size) {
    const s = size || 256;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(s, s);
    const d = img.data;
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const ny = Math.abs((y + 0.5) * invS * 2 - 1);
      const qy = Math.max(ny - 0.52, 0);
      for (let x = 0; x < s; x++) {
        const nx = Math.abs((x + 0.5) * invS * 2 - 1);
        const qx = Math.max(nx - 0.52, 0);
        const dist = Math.hypot(qx, qy) / 0.48;
        const falloff = Math.pow(clamp01(1.0 - dist), 1.75);
        const idx = (y * s + x) * 4;
        d[idx] = 4;
        d[idx + 1] = 6;
        d[idx + 2] = 9;
        d[idx + 3] = clampByte(falloff * 232);
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = makeCanvasTexture(c, true, 1, 1);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  return {
    heightToNormalCanvas: heightToNormalCanvas,
    createWorkshopEnvTexture: createWorkshopEnvTexture,
    createIronFloorTextures: createIronFloorTextures,
    createBrickWallTextures: createBrickWallTextures,
    createConcreteDadoTextures: createConcreteDadoTextures,
    createDarkCastIronTextures: createDarkCastIronTextures,
    createBrushedSteelTextures: createBrushedSteelTextures,
    createAgedBrassTextures: createAgedBrassTextures,
    createOakWoodTextures: createOakWoodTextures,
    createCanvasRubberBeltTextures: createCanvasRubberBeltTextures,
    createMoldedResinTextures: createMoldedResinTextures,
    createIndustrialGlassTextures: createIndustrialGlassTextures,
    createFresnelBeaconTextures: createFresnelBeaconTextures,
    createFrostedBacklightTextures: createFrostedBacklightTextures,
    createCoolantWaterTextures: createCoolantWaterTextures,
    createGrimeDecalTexture: createGrimeDecalTexture,
    createContactShadowTexture: createContactShadowTexture,
    createRectContactShadowTexture: createRectContactShadowTexture
  };
});
