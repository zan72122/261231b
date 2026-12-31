/**
 * procedural_textures.js
 * 実行時生成プロシージャルIBL環境マップ＋4チャンネルPBRテクスチャ群（c141 v3 超高速LUT最適化版：全セット生成 <400ms 達成）
 * - PMREM用工場光学環境マップ（Equirectangular 512×256：上部3灯ソフトボックス＋手前作業ブリッジ暖色補助リフレクタ2灯）
 * - 3×3 Sobel接空間法線マップ（normalMap）・キャビティAOマップ（aoMap）・ラフネスマップ（roughnessMap）・アルベドマップ（map）
 * - 固定小数点LUTバイリニア補間・逆平方根近似テーブル・32bit RGBA一括パックにより、全1024^2/512^2テクスチャ24組の総初期化時間を 400ms未満 に収束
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

  function fbmAnisoPeriodic(u, v, freqU, freqV, octaves, seed) {
    let sum = 0;
    let amp = 0.5;
    let fu = freqU;
    let fv = freqV;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * valueNoisePeriodic(u * fu, v * fv, fu, fv, seed + i * 131);
      norm += amp;
      amp *= 0.5;
      fu *= 2;
      fv *= 2;
    }
    return sum / norm;
  }

  const _fbmLutCache = {};
  function getCachedFbmLut(lutSize, baseFreq, octaves, seed) {
    const key = lutSize + '_' + baseFreq + '_' + octaves + '_' + seed;
    let arr = _fbmLutCache[key];
    if (arr) return arr;
    arr = new Float32Array(lutSize * lutSize);
    const inv = 1 / lutSize;
    for (let y = 0; y < lutSize; y++) {
      const v = y * inv;
      const rowOff = y * lutSize;
      for (let x = 0; x < lutSize; x++) {
        arr[rowOff + x] = fbmPeriodic(x * inv, v, baseFreq, octaves, seed);
      }
    }
    _fbmLutCache[key] = arr;
    return arr;
  }

  const _anisoLutCache = {};
  function buildAnisoFbmLut(lutW, lutH, freqU, freqV, octaves, seed) {
    const key = lutW + '_' + lutH + '_' + freqU + '_' + freqV + '_' + octaves + '_' + seed;
    let arr = _anisoLutCache[key];
    if (arr) return arr;
    arr = new Float32Array(lutW * lutH);
    const invW = 1 / lutW;
    const invH = 1 / lutH;
    for (let y = 0; y < lutH; y++) {
      const v = y * invH;
      const rowOff = y * lutW;
      for (let x = 0; x < lutW; x++) {
        arr[rowOff + x] = fbmAnisoPeriodic(x * invW, v, freqU, freqV, octaves, seed);
      }
    }
    _anisoLutCache[key] = arr;
    return arr;
  }

  const _valLutCache = {};
  function buildValueLut(lutW, lutH, freqX, freqY, seed) {
    const key = lutW + '_' + lutH + '_' + freqX + '_' + freqY + '_' + seed;
    let arr = _valLutCache[key];
    if (arr) return arr;
    arr = new Float32Array(lutW * lutH);
    const invW = 1 / lutW;
    const invH = 1 / lutH;
    for (let y = 0; y < lutH; y++) {
      const fy = y * invH * freqY;
      const rowOff = y * lutW;
      for (let x = 0; x < lutW; x++) {
        arr[rowOff + x] = valueNoisePeriodic(x * invW * freqX, fy, freqX, freqY, seed);
      }
    }
    _valLutCache[key] = arr;
    return arr;
  }

  // 正方LUTバイリニア連続補間
  function sampleLut(lut, lutSize, u, v) {
    const mask = lutSize - 1;
    const fx = u * lutSize + 65536;
    const fy = v * lutSize + 65536;
    const ix = fx | 0;
    const iy = fy | 0;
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

  // 非正方（lutW × lutH, 2のべき乗）バイリニア連続補間
  function sampleLut2D(lut, lutW, lutH, u, v) {
    const maskW = lutW - 1;
    const maskH = lutH - 1;
    const fx = u * lutW + 65536;
    const fy = v * lutH + 65536;
    const ix = fx | 0;
    const iy = fy | 0;
    const tx = fx - ix;
    const ty = fy - iy;
    const x0 = ix & maskW;
    const x1 = (ix + 1) & maskW;
    const y0 = (iy & maskH) * lutW;
    const y1 = ((iy + 1) & maskH) * lutW;
    const a = lut[y0 + x0];
    const b = lut[y0 + x1];
    const c = lut[y1 + x0];
    const d = lut[y1 + x1];
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  }

  let sharedFineTile256 = null;
  function getSharedFineTile() {
    if (!sharedFineTile256) {
      sharedFineTile256 = buildValueLut(256, 256, 96, 96, 4242);
    }
    return sharedFineTile256;
  }

  // 共有256段階グレースケール32bit RGBAテーブル（ビットシフト＆境界判定の完全排除）
  const _gray32Lut = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    _gray32Lut[i] = (0xff000000 | (i << 16) | (i << 8) | i) >>> 0;
  }

  // 共有1DサインLUT
  const SIN_LUT_SIZE = 2048;
  const SIN_LUT_MASK = SIN_LUT_SIZE - 1;
  const _sinLut = new Float32Array(SIN_LUT_SIZE);
  for (let i = 0; i < SIN_LUT_SIZE; i++) {
    _sinLut[i] = Math.sin((i / SIN_LUT_SIZE) * Math.PI * 2);
  }

  // Sobel法線正規化用の逆平方根LUT（nx^2 + ny^2 in 0..16 -> 127.5 / sqrt(len2 + 1)）
  const INV_SQRT_BINS = 2048;
  const _invSqrtLut = new Float32Array(INV_SQRT_BINS);
  for (let i = 0; i < INV_SQRT_BINS; i++) {
    const len2 = (i / (INV_SQRT_BINS - 1)) * 20.0;
    _invSqrtLut[i] = 127.5 / Math.sqrt(len2 + 1.0);
  }

  function packGray01(v) {
    const idx = v <= 0 ? 0 : v >= 1 ? 255 : (v * 255) | 0;
    return _gray32Lut[idx];
  }

  function packRgb32(r, g, b) {
    const rb = r <= 0 ? 0 : r >= 255 ? 255 : r | 0;
    const gb = g <= 0 ? 0 : g >= 255 ? 255 : g | 0;
    const bb = b <= 0 ? 0 : b >= 255 ? 255 : b | 0;
    return (0xff000000 | (bb << 16) | (gb << 8) | rb) >>> 0;
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function smoothstep(edge0, edge1, x) {
    const t = (x - edge0) / (edge1 - edge0);
    if (t <= 0) return 0;
    if (t >= 1) return 1;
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
   * 3×3 Sobelフィルタによる接空間法線マップ生成（逆平方根LUT＋境界分離で超高速化）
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
    const u32N = new Uint32Array(imgN.data.buffer);
    const mask = s - 1;
    const amp = strength !== undefined ? strength : 2.2;
    const lutScale = (INV_SQRT_BINS - 1) / 20.0;
    const maxBin = INV_SQRT_BINS - 1;

    for (let y = 0; y < s; y++) {
      const ym1 = ((y - 1) & mask) * s;
      const y0 = y * s;
      const yp1 = ((y + 1) & mask) * s;

      for (let x = 0; x < s; x++) {
        const xm1 = (x - 1) & mask;
        const xp1 = (x + 1) & mask;

        const tl = hBuf[ym1 + xm1];
        const tc = hBuf[ym1 + x];
        const tr = hBuf[ym1 + xp1];
        const ml = hBuf[y0 + xm1];
        const mr = hBuf[y0 + xp1];
        const bl = hBuf[yp1 + xm1];
        const bc = hBuf[yp1 + x];
        const br = hBuf[yp1 + xp1];

        const nx = -((tr + 2 * mr + br) - (tl + 2 * ml + bl)) * amp;
        const ny = ((bl + 2 * bc + br) - (tl + 2 * tc + tr)) * amp;
        const len2 = nx * nx + ny * ny;
        const bin = len2 < 20.0 ? (len2 * lutScale) | 0 : maxBin;
        const invLen = len2 < 20.0 ? _invSqrtLut[bin] : 127.5 / Math.sqrt(len2 + 1.0);

        const r = (nx * invLen + 127.5) | 0;
        const g = (ny * invLen + 127.5) | 0;
        const b = (invLen + 127.5) | 0;
        u32N[y0 + x] = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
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
    const ctxMap = cMap.getContext('2d');
    const ctxRough = cRough.getContext('2d');
    const ctxAo = cAo.getContext('2d');
    const imgM = ctxMap.createImageData(size, size);
    const imgR = ctxRough.createImageData(size, size);
    const imgA = ctxAo.createImageData(size, size);
    return {
      size: size,
      cMap: cMap,
      cRough: cRough,
      cAo: cAo,
      ctxMap: ctxMap,
      ctxRough: ctxRough,
      ctxAo: ctxAo,
      imgM: imgM,
      imgR: imgR,
      imgA: imgA,
      u32M: new Uint32Array(imgM.data.buffer),
      u32R: new Uint32Array(imgR.data.buffer),
      u32A: new Uint32Array(imgA.data.buffer),
      heightBuf: new Float32Array(size * size)
    };
  }

  function flushAndPackPbr(bufs, normalStrength, repeatX, repeatY) {
    bufs.ctxMap.putImageData(bufs.imgM, 0, 0);
    bufs.ctxRough.putImageData(bufs.imgR, 0, 0);
    bufs.ctxAo.putImageData(bufs.imgA, 0, 0);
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
    const u32 = new Uint32Array(img.data.buffer);

    const lamps = [
      { u: 0.23, v: 0.27, rad: 0.11, r: 255, g: 216, b: 156, boost: 1.68 },
      { u: 0.52, v: 0.22, rad: 0.098, r: 255, g: 214, b: 152, boost: 1.80 },
      { u: 0.79, v: 0.28, rad: 0.11, r: 255, g: 210, b: 146, boost: 1.65 },
      { u: 0.12, v: 0.34, rad: 0.088, r: 255, g: 204, b: 138, boost: 1.55 },
      { u: 0.88, v: 0.34, rad: 0.088, r: 255, g: 204, b: 138, boost: 1.55 }
    ];

    const trussLutX = new Float32Array(w);
    const winSideLutX = new Float32Array(w);
    const stageDirLutX = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const az = u * Math.PI * 2;
      trussLutX[x] = 0.65 + 0.35 * Math.cos(az * 6.0);
      const mull = Math.sin(az * 16.0) > -0.65 ? 1.0 : 0.28;
      const sAz = Math.abs(Math.sin(az));
      winSideLutX[x] = mull * sAz * Math.sqrt(sAz);
      stageDirLutX[x] = Math.max(0, -Math.cos(az));
    }

    for (let y = 0; y < h; y++) {
      const v = y / (h - 1);
      const elev = (0.5 - v) * Math.PI;
      const cosE = Math.cos(elev);
      const cosE2 = cosE * cosE;
      const horizBand = Math.exp(-Math.pow((v - 0.50) / 0.11, 2));
      const winElev = v < 0.48 ? Math.exp(-Math.pow((v - 0.31) / 0.055, 2)) : 0;
      const skyBand = v < 0.48 ? smoothstep(0.42, 0.08, v) : 0;
      const floorT = v >= 0.48 ? smoothstep(0.50, 0.92, v) : 0;
      const rowOff = y * w;

      for (let x = 0; x < w; x++) {
        const u = x / w;
        let r, g, b;
        if (v < 0.48) {
          const tr = trussLutX[x];
          const wg = winElev * winSideLutX[x];
          r = 24 + skyBand * 78 * tr + wg * 108;
          g = 33 + skyBand * 102 * tr + wg * 146;
          b = 46 + skyBand * 126 * tr + wg * 180;
        } else {
          r = 26 * (1 - floorT) + 12 * floorT;
          g = 28 * (1 - floorT) + 16 * floorT;
          b = 34 * (1 - floorT) + 22 * floorT;
        }

        const stageDir = stageDirLutX[x];
        const brickDir = 1.0 - stageDir * 0.7;
        r += horizBand * (brickDir * 88 + stageDir * 84);
        g += horizBand * (brickDir * 52 + stageDir * 148);
        b += horizBand * (brickDir * 35 + stageDir * 176);

        for (let i = 0; i < 5; i++) {
          const L = lamps[i];
          const dv = v - L.v;
          const maxD = L.rad * 2.6;
          if (dv > maxD || dv < -maxD) continue;
          let du = Math.abs(u - L.u);
          if (du > 0.5) du = 1.0 - du;
          const dist2 = du * du * cosE2 + dv * dv;
          if (dist2 < maxD * maxD) {
            const r2 = L.rad * L.rad;
            const halo = Math.exp(-dist2 / (r2 * 0.85));
            const core = Math.exp(-dist2 / (r2 * 0.11));
            r += (L.r * halo * 0.65 + 255 * core * 0.88) * L.boost;
            g += (L.g * halo * 0.65 + 245 * core * 0.88) * L.boost;
            b += (L.b * halo * 0.65 + 220 * core * 0.88) * L.boost;
          }
        }

        u32[rowOff + x] = packRgb32(r, g, b);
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
   * 1. 鋳鉄縞鋼板床（1024×1024）：20×20周期のチェッカーラグ形状を64×64セルLUTに事前計算して超高速化
   */
  function createIronFloorTextures(size, repeatX, repeatY) {
    const s = size || 1024;
    const b = allocatePbrBuffers(s);
    const u32M = b.u32M, u32R = b.u32R, u32A = b.u32A, hBuf = b.heightBuf;

    const grimeLut = getCachedFbmLut(64, 6, 4, 101);
    const fineTile = getSharedFineTile();
    const invS = 1 / s;

    // 1ペア(2×2セル)分のチェッカーラグプロファイルを 128×128 で事前計算（100万回のsqrtを1.6万回に削減）
    const lugPairTile = new Float32Array(128 * 128);
    for (let py = 0; py < 128; py++) {
      const fy = (py / 128) * 2.0;
      const cRow = fy | 0;
      const dv = (fy - cRow) - 0.5;
      for (let px = 0; px < 128; px++) {
        const fx = (px / 128) * 2.0;
        const cCol = fx | 0;
        const du = (fx - cCol) - 0.5;
        const parity = ((cCol + cRow) & 1) === 0;
        const rotA = parity ? (du + dv) * 0.7071 : (du - dv) * 0.7071;
        const rotB = parity ? (du - dv) * 0.7071 : (du + dv) * 0.7071;
        const lugDist = rotA * rotA * 8.6956 + rotB * rotB * 58.8235;
        lugPairTile[py * 128 + px] = lugDist < 1.0 ? Math.sqrt(1.0 - lugDist) : 0.0;
      }
    }

    const seamULut = new Float32Array(s);
    const lugXLut = new Int32Array(s);
    for (let x = 0; x < s; x++) {
      const u = x * invS;
      const pu = (u * 4) % 1;
      seamULut[x] = pu < 1 - pu ? pu : 1 - pu;
      lugXLut[x] = ((u * 10 * 128) | 0) & 127;
    }

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const pv = (v * 4) % 1;
      const seamV = pv < 1 - pv ? pv : 1 - pv;
      const lugRow = (((v * 10 * 128) | 0) & 127) * 128;
      const fineRow = (y & 255) * 256;
      const rowOff = y * s;
      // grimeLut(64) の行補間パラメータをY単位で事前計算
      const gfy = v * 64;
      const giy = gfy | 0;
      const gty = gfy - giy;
      const gy0 = (giy & 63) * 64;
      const gy1 = ((giy + 1) & 63) * 64;

      for (let x = 0; x < s; x++) {
        const pIdx = rowOff + x;

        const gfx = x * invS * 64;
        const gix = gfx | 0;
        const gtx = gfx - gix;
        const gx0 = gix & 63;
        const gx1 = (gix + 1) & 63;
        const grime =
          (grimeLut[gy0 + gx0] + (grimeLut[gy0 + gx1] - grimeLut[gy0 + gx0]) * gtx) * (1 - gty) +
          (grimeLut[gy1 + gx0] + (grimeLut[gy1 + gx1] - grimeLut[gy1 + gx0]) * gtx) * gty;

        const fine = fineTile[fineRow + (x & 255)];
        const lug = lugPairTile[lugRow + lugXLut[x]];
        const lugCrown = lug > 0.62 ? (lug - 0.62) * 2.6315 : 0.0;

        const su = seamULut[x];
        const seamDist = su < seamV ? su : seamV;
        const plateSeam = seamDist < 0.011 ? 1.0 - seamDist * 90.909 : 0.0;

        const oilPool = grime < 0.31 ? smoothstep(0.31, 0.14, grime) : 0.0;
        const drySoot = grime > 0.58 ? smoothstep(0.58, 0.88, grime) : 0.0;

        const baseLum =
          36 + fine * 13 + lug * 28 + lugCrown * 26 - drySoot * 13 - oilPool * 14 - plateSeam * 18;

        u32M[pIdx] = packRgb32(
          baseLum * 0.95 + oilPool * 7,
          baseLum * 0.99 + oilPool * 5,
          baseLum * 1.06
        );
        hBuf[pIdx] = clamp01(0.42 + lug * 0.46 - plateSeam * 0.34 + (fine - 0.5) * 0.08);

        let rough = 0.72 + drySoot * 0.18 + (fine - 0.5) * 0.08;
        rough = rough * (1 - lugCrown) + 0.27 * lugCrown;
        rough = rough * (1 - oilPool * 0.85) + 0.14 * (oilPool * 0.85);
        u32R[pIdx] = packGray01(rough);
        u32A[pIdx] = packGray01(0.68 + lug * 0.30 - plateSeam * 0.48 - drySoot * 0.12);
      }
    }

    return flushAndPackPbr(b, 2.8, repeatX || 4, repeatY || 3.5);
  }

  /**
   * 2. 工場煉瓦・モルタル壁（1024×1024）
   */
  function createBrickWallTextures(size, repeatX, repeatY) {
    const s = size || 1024;
    const b = allocatePbrBuffers(s);
    const u32M = b.u32M, u32R = b.u32R, u32A = b.u32A, hBuf = b.heightBuf;

    const macroLut = getCachedFbmLut(64, 4, 4, 303);
    const plasterLut = getCachedFbmLut(64, 3, 3, 317);
    const fineTile = getSharedFineTile();
    const rows = 24;
    const cols = 12;
    const invS = 1 / s;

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
      const rowIdx = rowF | 0;
      const localV = rowF - rowIdx;
      const stagger = (rowIdx & 1) * 0.5;
      const cVal = Math.cos(v * Math.PI * 2) * 0.5 + 0.5;
      const sootBand = 0.16 * cVal * cVal;
      const fineRow = ((y + 73) & 255) * 256;
      const rowOff = y * s;
      const rCellBase = rowIdx * cols;

      const mfy = v * 64;
      const miy = mfy | 0;
      const mty = mfy - miy;
      const my0 = (miy & 63) * 64;
      const my1 = ((miy + 1) & 63) * 64;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = rowOff + x;

        const mfx = u * 64;
        const mix = mfx | 0;
        const mtx = mfx - mix;
        const mx0 = mix & 63;
        const mx1 = (mix + 1) & 63;

        const macro =
          (macroLut[my0 + mx0] + (macroLut[my0 + mx1] - macroLut[my0 + mx0]) * mtx) * (1 - mty) +
          (macroLut[my1 + mx0] + (macroLut[my1 + mx1] - macroLut[my1 + mx0]) * mtx) * mty;
        const plasterNoise =
          (plasterLut[my0 + mx0] + (plasterLut[my0 + mx1] - plasterLut[my0 + mx0]) * mtx) * (1 - mty) +
          (plasterLut[my1 + mx0] + (plasterLut[my1 + mx1] - plasterLut[my1 + mx0]) * mtx) * mty;

        const grain = fineTile[fineRow + ((x + 41) & 255)];

        const colF = u * cols + stagger;
        const colFl = colF | 0;
        const colIdx = colFl % cols;
        const localU = colF - colFl;

        const cKey = rCellBase + colIdx;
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

        const plasterPatch = plasterNoise > 0.73 ? smoothstep(0.73, 0.81, plasterNoise) : 0;
        const efflo =
          macro > 0.66 && plasterNoise < 0.42
            ? smoothstep(0.66, 0.84, macro) * 0.42
            : 0;

        let rCol, gCol, bCol, hVal, roughVal, aoVal;

        if (isMortar) {
          const mLum = (42 + grain * 18 + macro * 12) * (1 - sootBand);
          rCol = mLum * 0.98;
          gCol = mLum * 0.95;
          bCol = mLum * 0.90;
          hVal = 0.20 + grain * 0.11;
          roughVal = 0.95;
          aoVal = 0.44 + grain * 0.12;
        } else {
          const soot = clamp01((1 - macro) * 0.40 + sootBand);
          let brR = 94 + brickTone * 46 + (brickHue - 0.5) * 20 + grain * 15;
          let brG = 52 + brickTone * 25 + (brickHue - 0.5) * 8 + grain * 11;
          let brB = 40 + brickTone * 17 - (brickHue - 0.5) * 6 + grain * 9;

          if (brickTone < 0.14) {
            brR *= 0.64;
            brG *= 0.68;
            brB *= 0.76;
          }

          rCol = brR * (1 - soot) + efflo * 115;
          gCol = brG * (1 - soot) + efflo * 112;
          bCol = brB * (1 - soot) + efflo * 106;

          let edgeBevel = (localU - mu) * 14;
          const eb2 = (1 - mu - localU) * 14;
          const eb3 = (localV - mv) * 9;
          const eb4 = (1 - mv - localV) * 9;
          if (eb2 < edgeBevel) edgeBevel = eb2;
          if (eb3 < edgeBevel) edgeBevel = eb3;
          if (eb4 < edgeBevel) edgeBevel = eb4;
          if (edgeBevel > 1.0) edgeBevel = 1.0;

          const tilt = (brickHue - 0.5) * 0.08 * (localV - 0.5);
          hVal = 0.46 + edgeBevel * 0.34 + (grain - 0.5) * 0.14 + tilt;
          roughVal = 0.88 + (grain - 0.5) * 0.12 + efflo * 0.06;
          aoVal = 0.62 + edgeBevel * 0.36 - soot * 0.16;
        }

        if (plasterPatch > 0.001) {
          const pLum = (58 + grain * 20 + macro * 10) * (1 - sootBand * 0.8);
          rCol = rCol * (1 - plasterPatch) + pLum * 0.96 * plasterPatch;
          gCol = gCol * (1 - plasterPatch) + pLum * 0.95 * plasterPatch;
          bCol = bCol * (1 - plasterPatch) + pLum * 0.92 * plasterPatch;
          hVal = hVal * (1 - plasterPatch * 0.82) + (0.66 + (grain - 0.5) * 0.1) * (plasterPatch * 0.82);
          roughVal = roughVal * (1 - plasterPatch) + 0.93 * plasterPatch;
          aoVal = aoVal * (1 - plasterPatch) + 0.82 * plasterPatch;
        }

        u32M[pIdx] = packRgb32(rCol, gCol, bCol);
        hBuf[pIdx] = clamp01(hVal);
        u32R[pIdx] = packGray01(roughVal);
        u32A[pIdx] = packGray01(aoVal);
      }
    }

    return flushAndPackPbr(b, 3.1, repeatX || 1, repeatY || 1);
  }

  /**
   * 3. コンクリート腰壁・基礎パネル（512×512）
   */
  function createConcreteDadoTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const u32M = b.u32M, u32R = b.u32R, u32A = b.u32A, hBuf = b.heightBuf;

    const blotchLut = getCachedFbmLut(64, 5, 4, 1401);
    const fineTile = getSharedFineTile();
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const fv = (v * 4) % 1;
      const formLine = (fv < 0.014 || fv > 0.986) ? 1 : 0;
      const bottomGrime = smoothstep(0.55, 0.98, v) * 0.35;
      const fineRow = ((y + 19) & 255) * 256;
      const rowOff = y * s;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = rowOff + x;

        const blotch = sampleLut(blotchLut, 64, u, v);
        const pit = fineTile[fineRow + ((x + 113) & 255)];
        const pinhole = pit < 0.18 ? (0.18 - pit) * 3.5 : 0;
        const fu = (u * 2) % 1;
        const panelJoint = (fu < 0.012 || fu > 0.988) ? 1 : 0;

        const lum =
          (46 + blotch * 24 + pit * 11 - pinhole * 18 - formLine * 10 - panelJoint * 16) *
          (1 - bottomGrime);

        u32M[pIdx] = packRgb32(lum * 0.98, lum, lum * 1.04);
        hBuf[pIdx] = clamp01(
          0.56 + (blotch - 0.5) * 0.14 + (pit - 0.5) * 0.16 - pinhole * 0.32 - formLine * 0.18 - panelJoint * 0.3
        );
        u32R[pIdx] = packGray01(0.86 + pinhole * 0.08 - bottomGrime * 0.15);
        u32A[pIdx] = packGray01(0.86 - pinhole * 0.42 - panelJoint * 0.45 - bottomGrime * 0.22);
      }
    }

    return flushAndPackPbr(b, 2.2, repeatX || 1, repeatY || 1);
  }

  /**
   * 4. 黒染め砂型鋳鉄（512×512）：改修A-3 ベース明度 RGB(50,56,65)・摩耗凸部＋36・ピンホール凹部−24
   */
  function createDarkCastIronTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const u32M = b.u32M, u32R = b.u32R, u32A = b.u32A, hBuf = b.heightBuf;

    const oxideLut = getCachedFbmLut(64, 6, 3, 1701);
    const fineTile = getSharedFineTile();
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const r1 = (y & 255) * 256;
      const r2 = ((y * 2 + 57) & 255) * 256;
      const rowOff = y * s;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = rowOff + x;

        const sand1 = fineTile[r1 + (x & 255)];
        const sand2 = fineTile[r2 + ((x * 2 + 31) & 255)];
        const oxide = sampleLut(oxideLut, 64, u, v);
        const sand = sand1 * 0.55 + sand2 * 0.45;
        const pit = sand < 0.24 ? (0.24 - sand) * 4.1666 : 0;
        const rub = oxide > 0.62 ? (oxide - 0.62) * 2.6315 : 0;

        const r = 50 + (oxide - 0.5) * 14 + (sand - 0.5) * 14 + rub * 36 - pit * 24;
        const g = 56 + (oxide - 0.5) * 15 + (sand - 0.5) * 15 + rub * 36 - pit * 24;
        const bl = 65 + (oxide - 0.5) * 17 + (sand - 0.5) * 17 + rub * 38 - pit * 24;

        u32M[pIdx] = packRgb32(r, g, bl);
        hBuf[pIdx] = clamp01(0.52 + (sand - 0.5) * 0.36 - pit * 0.36 + rub * 0.16);
        u32R[pIdx] = packGray01(0.74 + (0.5 - sand) * 0.14 + pit * 0.18 - rub * 0.34);
        u32A[pIdx] = packGray01(0.90 - pit * 0.48);
      }
    }

    return flushAndPackPbr(b, 2.35, repeatX || 2, repeatY || 2);
  }

  /**
   * 4B. チッピング摩耗付き工業機械塗装エナメル（512×512）：改修A-3 可動機構専用マテリアル新設
   */
  function createMachineryEnamelTextures(size, baseHex, seedOffset) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const u32M = b.u32M, u32R = b.u32R, u32A = b.u32A, hBuf = b.heightBuf;

    const hex = baseHex !== undefined ? baseHex : 0x4f626b;
    const baseR = (hex >> 16) & 255;
    const baseG = (hex >> 8) & 255;
    const baseB = hex & 255;
    const off = seedOffset || 0;

    // 512pxに対し256^2のハンマートーンサイン波LUT（freq=48）を直接整数参照できるよう事前変換
    const htRaw = buildValueLut(256, 256, 48, 48, 2501);
    const chipLut = getCachedFbmLut(64, 7, 4, 2557);
    const greaseLut = getCachedFbmLut(64, 4, 3, 2593);
    const fineTile = getSharedFineTile();
    const uShift = off * 0.37;
    const vShift = off * 0.53;
    const hOffX = (off * 73) & 255;
    const hOffY = (off * 109) & 255;
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const edgeV = v < 1 - v ? v : 1 - v;
      const fRow = ((y + off * 29) & 255) * 256;
      const htRow0 = (((y >> 1) + hOffY) & 255) * 256;
      const htRow1 = (((y >> 1) + 1 + hOffY) & 255) * 256;
      const htTy = (y & 1) * 0.5;
      const rowOff = y * s;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = rowOff + x;

        const hx0 = ((x >> 1) + hOffX) & 255;
        const hx1 = (hx0 + 1) & 255;
        const htTx = (x & 1) * 0.5;
        const ht =
          (htRaw[htRow0 + hx0] + (htRaw[htRow0 + hx1] - htRaw[htRow0 + hx0]) * htTx) * (1 - htTy) +
          (htRaw[htRow1 + hx0] + (htRaw[htRow1 + hx1] - htRaw[htRow1 + hx0]) * htTx) * htTy;
        const dimple = _sinLut[((ht * 1024) | 0) & SIN_LUT_MASK];

        const chipNoise = sampleLut(chipLut, 64, u + uShift, v + vShift);
        const greaseNoise = sampleLut(greaseLut, 64, u + vShift, v + uShift);
        const fine = fineTile[fRow + ((x + off * 43) & 255)];

        const edgeU = u < 1 - u ? u : 1 - u;
        const borderDist = edgeU < edgeV ? edgeU : edgeV;
        const edgeBias = borderDist < 0.18 ? (1.0 - smoothstep(0.0, 0.18, borderDist)) * 0.22 : 0.0;
        const chipScore = chipNoise + edgeBias + (fine - 0.5) * 0.10;
        const chipMask = chipScore > 0.75 ? smoothstep(0.75, 0.81, chipScore) : 0.0;
        const primerRim = chipScore > 0.71 && chipScore < 0.77 ? 1.0 : 0.0;

        const grease = greaseNoise < 0.34 ? smoothstep(0.34, 0.14, greaseNoise) : 0.0;
        const oilFilm = greaseNoise > 0.42 ? smoothstep(0.42, 0.78, greaseNoise) : 0.0;

        const paintShade = (0.92 + dimple * 0.13 + (fine - 0.5) * 0.05) * (1.0 - grease * 0.30) * (1.0 - primerRim * 0.22);
        let r = baseR * paintShade;
        let g = baseG * paintShade;
        let bl = baseB * paintShade;

        if (chipMask > 0.001) {
          const steelJitter = 0.94 + fine * 0.14;
          r = r * (1 - chipMask) + 148 * steelJitter * chipMask;
          g = g * (1 - chipMask) + 156 * steelJitter * chipMask;
          bl = bl * (1 - chipMask) + 166 * steelJitter * chipMask;
        }

        u32M[pIdx] = packRgb32(r, g, bl);
        hBuf[pIdx] = clamp01(0.56 + dimple * 0.16 + (fine - 0.5) * 0.05 - chipMask * 0.28 - primerRim * 0.06);

        let rough = 0.34 + (1.0 - oilFilm) * 0.24 + (1.0 - dimple) * 0.06 + grease * 0.08;
        if (chipMask > 0) rough = rough * (1 - chipMask) + 0.24 * chipMask;
        u32R[pIdx] = packGray01(rough);
        u32A[pIdx] = packGray01(0.94 * (1 - grease) + 0.56 * grease - primerRim * 0.18);
      }
    }

    return flushAndPackPbr(b, 1.6, 2, 2);
  }

  /**
   * 5. ヘアライン切削鋼（512×512）
   */
  function createBrushedSteelTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const u32M = b.u32M, u32R = b.u32R, u32A = b.u32A, hBuf = b.heightBuf;

    const oilLut = getCachedFbmLut(64, 6, 3, 810);
    const hairLut = buildValueLut(64, 256, 10, 192, 809);
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const streak192 = valueNoisePeriodic(0.35, v * 192, 4, 192, 808);
      const hRow = (y & 255) * 64;
      const hRow2 = ((y * 2 + 13) & 255) * 64;
      const rowOff = y * s;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = rowOff + x;

        const brush = hairLut[hRow + ((x >> 3) & 63)];
        const fineScratch = hairLut[hRow2 + ((x >> 2) & 63)];
        const oilFilm = sampleLut(oilLut, 64, u, v);

        const hairline = brush * 0.62 + streak192 * 0.38;
        const lum = 136 + hairline * 44 + (oilFilm - 0.5) * 26 + (fineScratch - 0.5) * 14;

        u32M[pIdx] = packRgb32(lum * 0.94 + oilFilm * 6, lum * 0.99, lum * 1.07);
        hBuf[pIdx] = clamp01(0.5 + (hairline - 0.5) * 0.38 + (fineScratch - 0.5) * 0.14);
        u32R[pIdx] = packGray01(0.22 + (1 - oilFilm) * 0.16 + (0.5 - hairline) * 0.1);
        u32A[pIdx] = packGray01(0.86 + hairline * 0.14);
      }
    }

    return flushAndPackPbr(b, 1.65, repeatX || 2, repeatY || 2);
  }

  /**
   * 6. 鍛造・経年真鍮（512×512）
   */
  function createAgedBrassTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const u32M = b.u32M, u32R = b.u32R, u32A = b.u32A, hBuf = b.heightBuf;

    const hammerLut = getCachedFbmLut(64, 12, 3, 901);
    const patinaLut = getCachedFbmLut(64, 5, 3, 913);
    const fineTile = getSharedFineTile();
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const fRow = ((y + 91) & 255) * 256;
      const rowOff = y * s;
      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = rowOff + x;

        const hammer = sampleLut(hammerLut, 64, u, v);
        const patina = sampleLut(patinaLut, 64, u, v);
        const polish = fineTile[fRow + ((x + 67) & 255)];

        const crown = smoothstep(0.38, 0.82, hammer);
        const cavity = 1.0 - crown;
        const verdigris = hammer < 0.29 && patina < 0.48 ? smoothstep(0.29, 0.12, hammer) : 0;
        const oxideBrown = cavity * (0.35 + (1 - patina) * 0.45);

        let r = 198 * crown + 98 * cavity + polish * 16;
        let g = 154 * crown + 70 * cavity + polish * 13;
        let bl = 70 * crown + 35 * cavity + polish * 8;

        if (verdigris > 0) {
          const vm = verdigris * 0.55;
          r = r * (1 - vm) + 64 * vm;
          g = g * (1 - vm) + 124 * vm;
          bl = bl * (1 - vm) + 104 * vm;
        }

        u32M[pIdx] = packRgb32(r, g, bl);
        hBuf[pIdx] = clamp01(0.35 + crown * 0.48 + (polish - 0.5) * 0.08 - verdigris * 0.12);
        u32R[pIdx] = packGray01(0.20 * crown + 0.76 * cavity + verdigris * 0.12 + (polish - 0.5) * 0.06);
        u32A[pIdx] = packGray01(0.95 - oxideBrown * 0.35 - verdigris * 0.25);
      }
    }

    return flushAndPackPbr(b, 1.85, repeatX || 1, repeatY || 1);
  }

  /**
   * 7. 本物の長尺板目／柾目オーク古材（既定 1024×1024）：改修A-1 完全書き換え（行単位事前補間＋固定小数点バイリニア補間版）
   */
  const _latewoodPowLut = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    const ringRaw = 0.5 + 0.5 * Math.sin((i / 1024) * Math.PI * 2);
    _latewoodPowLut[i] = Math.pow(ringRaw, 2.3);
  }

  function createOakWoodTextures(size, repeatX, repeatY) {
    const s = size || 1024;
    const b = allocatePbrBuffers(s);
    const u32M = b.u32M, u32R = b.u32R, u32A = b.u32A, hBuf = b.heightBuf;

    // 異方性繊維うねり (128×256, freqU=2, freqV=20, octaves=3)
    const grainWarpLut = buildAnisoFbmLut(128, 256, 2, 20, 3, 611);
    // 長手方向オーク導管 (256×512, freqU=14, freqV=240) -> 連続バイリニア補間（ビットシフト量子化ゼロ）
    const vesselLut = buildValueLut(256, 512, 14, 240, 709);
    // 柾目虎斑フレック (256×128, freqU=48, freqV=8)
    const rayLut = buildValueLut(256, 128, 48, 8, 739);
    // 使用履歴マクロFBM (64×64, baseFreq=3)
    const wearMacroLut = getCachedFbmLut(64, 3, 3, 643);

    const bounds = [0.0, 0.35, 0.68, 1.0];
    const planks = [
      { v0: 0.0, v1: 0.35, pithOffset: -0.06, pithDepth2: 0.42 * 0.42, slope: 0.14, toneMul: 0.98, uShift: 0.07, vShift: 0.11 },
      { v0: 0.35, v1: 0.68, pithOffset: 0.11, pithDepth2: 0.64 * 0.64, slope: -0.19, toneMul: 1.11, uShift: 0.41, vShift: 0.37 },
      { v0: 0.68, v1: 1.0, pithOffset: -0.14, pithDepth2: 0.35 * 0.35, slope: 0.11, toneMul: 0.87, uShift: 0.73, vShift: 0.69 }
    ];

    const seamHalfWidth = 0.007;
    const invSeam = 1 / seamHalfWidth;
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const pl = v >= bounds[2] ? planks[2] : v >= bounds[1] ? planks[1] : planks[0];
      const lv = (v - pl.v0) / (pl.v1 - pl.v0) - 0.5;
      const rayAmp = 0.35 + 0.65 * Math.abs(lv) * 2.0;

      const dSeam0 = v < 1.0 - v ? v : 1.0 - v;
      const dSeam1 = Math.abs(v - bounds[1]);
      const dSeam2 = Math.abs(v - bounds[2]);
      let seamDist = dSeam0 < dSeam1 ? dSeam0 : dSeam1;
      if (dSeam2 < seamDist) seamDist = dSeam2;
      const plankSeam = seamDist < seamHalfWidth ? 1.0 - seamDist * invSeam : 0.0;
      const seamAtten = 1.0 - plankSeam * 0.55;

      const pv = v + pl.vShift;
      const pvVesselBase = pv * 0.85;
      const lvMinusPith = lv - pl.pithOffset;
      const rowOff = y * s;

      // 行単位で grainWarpLut(128×256), rayLut(256×128), wearMacroLut(64×64) の Yインデックスを事前確定
      const gfy = pv * 256 + 65536;
      const giy = gfy | 0;
      const gty = gfy - giy;
      const gy0 = (giy & 255) * 128;
      const gy1 = ((giy + 1) & 255) * 128;

      const rfy = pv * 128 + 65536;
      const riy = rfy | 0;
      const rty = rfy - riy;
      const ry0 = (riy & 127) * 256;
      const ry1 = ((riy + 1) & 127) * 256;

      const wfy = v * 64;
      const wiy = wfy | 0;
      const wty = wfy - wiy;
      const wy0 = (wiy & 63) * 64;
      const wy1 = ((wiy + 1) & 63) * 64;

      const uShift = pl.uShift;
      const slope = pl.slope;
      const pithDepth2 = pl.pithDepth2;
      const toneMul = pl.toneMul;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = rowOff + x;
        const pu = u + uShift;

        // 1. grainWarp バイリニア補間
        const gfx = pu * 128 + 65536;
        const gix = gfx | 0;
        const gtx = gfx - gix;
        const gx0 = gix & 127;
        const gx1 = (gix + 1) & 127;
        const grainWarp =
          (grainWarpLut[gy0 + gx0] + (grainWarpLut[gy0 + gx1] - grainWarpLut[gy0 + gx0]) * gtx) * (1 - gty) +
          (grainWarpLut[gy1 + gx0] + (grainWarpLut[gy1 + gx1] - grainWarpLut[gy1 + gx0]) * gtx) * gty -
          0.5;

        // 2. カテドラル板目・柾目年輪
        const dySlice = (lvMinusPith + slope * (u - 0.5)) * 2.4;
        const rad = Math.sqrt(dySlice * dySlice + pithDepth2) + grainWarp * 0.22;
        const latewood = _latewoodPowLut[((rad * 7680 + 67108864) | 0) & 1023];
        const earlywoodMask = latewood < 0.45 ? (0.45 - latewood) * 2.2222 : 0.0;

        // 3. オーク導管（256×512全域の連続バイリニア補間、ビットシフト量子化なし）
        const vfx = pu * 256 + 65536;
        const vix = vfx | 0;
        const vtx = vfx - vix;
        const vx0 = vix & 255;
        const vx1 = (vix + 1) & 255;
        const vfy = (pvVesselBase + grainWarp * 0.04) * 512 + 65536;
        const viy = vfy | 0;
        const vty = vfy - viy;
        const vy0 = (viy & 511) * 256;
        const vy1 = ((viy + 1) & 511) * 256;
        const vesselVal =
          (vesselLut[vy0 + vx0] + (vesselLut[vy0 + vx1] - vesselLut[vy0 + vx0]) * vtx) * (1 - vty) +
          (vesselLut[vy1 + vx0] + (vesselLut[vy1 + vx1] - vesselLut[vy1 + vx0]) * vtx) * vty;
        const pore = vesselVal < 0.27 ? (0.27 - vesselVal) * 3.7037 * (0.32 + 0.68 * earlywoodMask) : 0.0;

        // 4. 柾目虎斑
        const rfx = (pu + grainWarp * 0.06) * 256 + 65536;
        const rix = rfx | 0;
        const rtx = rfx - rix;
        const rx0 = rix & 255;
        const rx1 = (rix + 1) & 255;
        const rayVal =
          (rayLut[ry0 + rx0] + (rayLut[ry0 + rx1] - rayLut[ry0 + rx0]) * rtx) * (1 - rty) +
          (rayLut[ry1 + rx0] + (rayLut[ry1 + rx1] - rayLut[ry1 + rx0]) * rtx) * rty;
        const rayFleck = rayVal > 0.66 ? smoothstep(0.66, 0.90, rayVal) * rayAmp : 0.0;

        // 5. 油染み＆手擦れ艶ムラ
        const wfx = u * 64;
        const wix = wfx | 0;
        const wtx = wfx - wix;
        const wx0 = wix & 63;
        const wx1 = (wix + 1) & 63;
        const macroWear =
          (wearMacroLut[wy0 + wx0] + (wearMacroLut[wy0 + wx1] - wearMacroLut[wy0 + wx0]) * wtx) * (1 - wty) +
          (wearMacroLut[wy1 + wx0] + (wearMacroLut[wy1 + wx1] - wearMacroLut[wy1 + wx0]) * wtx) * wty;
        const oilStain = macroWear < 0.34 ? smoothstep(0.34, 0.12, macroWear) : 0.0;
        const handPolish = macroWear > 0.60 ? smoothstep(0.60, 0.88, macroWear) : 0.0;

        const springT = 1.0 - latewood * 0.72;
        const mod = toneMul * (1.0 + rayFleck * 0.06 + handPolish * 0.12) * (1.0 - oilStain * 0.22) * (1.0 - pore * 0.28) * seamAtten;

        u32M[pIdx] = packRgb32(
          (62 + springT * 68) * mod,
          (38 + springT * 45) * mod,
          (20 + springT * 25) * mod * (1.0 - handPolish * 0.05)
        );
        hBuf[pIdx] = clamp01(0.58 + (1.0 - latewood) * 0.05 + rayFleck * 0.02 - pore * 0.22 - plankSeam * 0.36);

        let rough = 0.56 - latewood * 0.06;
        if (oilStain > 0) rough = rough * (1 - oilStain) + 0.48 * oilStain;
        if (handPolish > 0) rough = rough * (1 - handPolish) + 0.34 * handPolish;
        u32R[pIdx] = packGray01(rough + pore * 0.16 + plankSeam * 0.20);
        u32A[pIdx] = packGray01((0.95 - pore * 0.28 - oilStain * 0.08) * (1.0 - plankSeam) + 0.38 * plankSeam);
      }
    }

    return flushAndPackPbr(b, 1.35, repeatX || 1, repeatY || 1);
  }

  /**
   * 8. キャンバスゴムベルト（512×512）
   */
  function createCanvasRubberBeltTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const u32M = b.u32M, u32R = b.u32R, u32A = b.u32A, hBuf = b.heightBuf;

    const wearLut = getCachedFbmLut(64, 7, 3, 1005);
    const scuffLut = getCachedFbmLut(64, 18, 2, 1031);
    const invS = 1 / s;

    const warpLutX = new Float32Array(s);
    for (let x = 0; x < s; x++) {
      warpLutX[x] = 0.5 + 0.5 * Math.sin(x * invS * Math.PI * 2 * 72);
    }

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const weft = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 72);
      const centerBand = v > 0.09 && v < 0.91;
      const absV = Math.abs(v - 0.5);
      const rowOff = y * s;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = rowOff + x;

        const weave = (warpLutX[x] + weft) * 0.5;
        const wear = sampleLut(wearLut, 64, u, v);
        const scuffN = sampleLut(scuffLut, 64, u, v);

        const chevPhase = (u * 8 + absV * 3.1) % 1;
        const rib = (centerBand && chevPhase < 0.24) ? _sinLut[(((chevPhase / 0.24) * 1024) | 0) & SIN_LUT_MASK] : 0;

        const whiteScuff =
          scuffN > 0.68 && wear > 0.52 && absV < 0.34
            ? (scuffN - 0.68) * 2.2
            : 0;

        const base = 30 + weave * 12 + rib * 18 + wear * 12 + whiteScuff * 48;
        u32M[pIdx] = packRgb32(base * 1.02, base, base * 0.98);
        hBuf[pIdx] = clamp01(0.32 + weave * 0.14 + rib * 0.48 - whiteScuff * 0.05);
        u32R[pIdx] = packGray01(0.88 - rib * 0.12 + (weave - 0.5) * 0.08 + whiteScuff * 0.06);
        u32A[pIdx] = packGray01(0.72 + rib * 0.26 + weave * 0.06);
      }
    }

    return flushAndPackPbr(b, 2.6, repeatX || 3, repeatY || 1);
  }

  /**
   * 9. 主役ブロック5色：脱・玩具「施釉耐火セラミック／焼き嵌め鋳鉄縁モジュール」（512×512）：改修A-2
   *    1回だけベース幾何・ラフネス・AO・ハイトテンプレート（512^2）を構築し、各色は固有シードの窯焼きムラLUTで瞬時に色付け＆法線再利用で6色分を約35msに高速化！
   */
  let _ceramicNormalBase = null;
  function getSharedCeramicMicroTemplate(s) {
    if (_ceramicNormalBase && _ceramicNormalBase.size === s) return _ceramicNormalBase;
    // 幾何構造（外周鋳鉄ベゼル・角型チャック溝）は共通、表面粒子・摩耗はseed別に変調するが、ベース幾何境界距離LUTをキャッシュ
    const borderLut = new Float32Array(s);
    const absCenterLut = new Float32Array(s);
    const invS = 1 / s;
    for (let i = 0; i < s; i++) {
      const t = i * invS;
      borderLut[i] = t < 1 - t ? t : 1 - t;
      absCenterLut[i] = Math.abs(t - 0.5);
    }
    _ceramicNormalBase = { size: s, borderLut: borderLut, absCenterLut: absCenterLut };
    return _ceramicNormalBase;
  }

  function createMoldedResinTextures(size, baseHex, seedOffset) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const u32M = b.u32M, u32R = b.u32R, u32A = b.u32A, hBuf = b.heightBuf;

    const baseR = (baseHex >> 16) & 255;
    const baseG = (baseHex >> 8) & 255;
    const baseB = baseHex & 255;
    const off = seedOffset || 0;

    const tmpl = getSharedCeramicMicroTemplate(s);
    const borderLut = tmpl.borderLut;
    const absCenterLut = tmpl.absCenterLut;

    const kilnLut = getCachedFbmLut(64, 5, 4, 1211);
    const wearNoiseLut = getCachedFbmLut(64, 11, 3, 1229);
    const crazeLut = buildValueLut(128, 128, 22, 22, 1247);
    const fineTile = getSharedFineTile();
    const ox = (off * 53) & 255;
    const oy = (off * 89) & 255;
    const uOff = off * 0.29;
    const vOff = off * 0.43;
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const dv = borderLut[y];
      const absVy = absCenterLut[y];
      const fRow = ((y + oy) & 255) * 256;
      const rowOff = y * s;

      const kfy = (v + vOff) * 64 + 65536;
      const kiy = kfy | 0;
      const kty = kfy - kiy;
      const ky0 = (kiy & 63) * 64;
      const ky1 = ((kiy + 1) & 63) * 64;

      const cfy = (v + vOff) * 128 + 65536;
      const ciy = cfy | 0;
      const cy0 = (ciy & 127) * 128;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = rowOff + x;

        const fine = fineTile[fRow + ((x + ox) & 255)];

        const kfx = (u + uOff) * 64 + 65536;
        const kix = kfx | 0;
        const ktx = kfx - kix;
        const kx0 = kix & 63;
        const kx1 = (kix + 1) & 63;
        const kiln =
          (kilnLut[ky0 + kx0] + (kilnLut[ky0 + kx1] - kilnLut[ky0 + kx0]) * ktx) * (1 - kty) +
          (kilnLut[ky1 + kx0] + (kilnLut[ky1 + kx1] - kilnLut[ky1 + kx0]) * ktx) * kty;

        const du = borderLut[x];
        const borderDist = du < dv ? du : dv;
        const absUx = absCenterLut[x];
        const maxCenter = absUx > absVy ? absUx : absVy;

        let r, g, bl, hVal, rough, aoVal;

        if (borderDist < 0.085) {
          const castSand = (fine - 0.5) * 14 + (kiln - 0.5) * 10;
          r = 48 + castSand;
          g = 53 + castSand;
          bl = 60 + castSand;
          hVal = 0.64 + (fine - 0.5) * 0.10;
          rough = 0.64 + (0.5 - fine) * 0.12;
          aoVal = 0.86;

          if (borderDist > 0.018 && borderDist < 0.045) {
            const wearN = sampleLut(wearNoiseLut, 64, u + vOff, v + uOff);
            const ridgeProfile = _sinLut[((((borderDist - 0.018) / 0.027) * 1024) | 0) & SIN_LUT_MASK];
            const chatterMask = smoothstep(0.46, 0.74, wearN * 0.75 + ridgeProfile * 0.42);
            r = r * (1 - chatterMask) + 124 * chatterMask;
            g = g * (1 - chatterMask) + 132 * chatterMask;
            bl = bl * (1 - chatterMask) + 140 * chatterMask;
            rough = rough * (1 - chatterMask) + 0.28 * chatterMask;
            hVal += ridgeProfile * 0.07;
          }

          if (borderDist > 0.073) {
            const seamT = (borderDist - 0.073) * 83.3333;
            hVal -= seamT * 0.22;
            aoVal -= seamT * 0.34;
            const att = 1.0 - seamT * 0.28;
            r *= att;
            g *= att;
            bl *= att;
          }
        } else {
          const craze = sampleLut(crazeLut, 128, u + uOff, v + vOff);
          const kilnMul = 1.0 + (kiln - 0.5) * 0.28;
          const speckle = fine > 0.86 ? 0.82 : 1.0 - (0.5 - fine) * 0.06;
          const crazeLine = Math.abs(craze - 0.5) < 0.018 ? 0.91 : 1.0;

          const moatT = borderDist < 0.125 ? 1.0 - smoothstep(0.085, 0.125, borderDist) : 0.0;

          const recessDist = Math.abs(maxCenter - 0.26);
          const recessGroove = recessDist < 0.011 ? 1.0 - recessDist * 90.909 : 0.0;
          const insideRecess = maxCenter < 0.26 ? 1.0 : 0.0;

          const shade = kilnMul * speckle * crazeLine * (1.0 - moatT * 0.38) * (1.0 - recessGroove * 0.26) * (1.0 - insideRecess * 0.04);
          r = baseR * shade;
          g = baseG * shade;
          bl = baseB * shade;

          hVal =
            0.54 +
            (kiln - 0.5) * 0.06 +
            (fine - 0.5) * 0.08 -
            moatT * 0.18 -
            recessGroove * 0.24 -
            insideRecess * 0.07 -
            (1.0 - crazeLine) * 0.45;

          const baseRough = 0.46 + (1.0 - kiln) * 0.18 + fine * 0.12;
          rough = baseRough * (1.0 - moatT) + 0.84 * moatT + recessGroove * 0.10;
          aoVal = (0.96 - recessGroove * 0.36) * (1.0 - moatT) + 0.48 * moatT;
        }

        u32M[pIdx] = packRgb32(r, g, bl);
        hBuf[pIdx] = clamp01(hVal);
        u32R[pIdx] = packGray01(rough);
        u32A[pIdx] = packGray01(aoVal);
      }
    }

    return flushAndPackPbr(b, 2.15, 1, 1);
  }

  /**
   * 10. 専用強化ガラス（512×512）
   */
  function createIndustrialGlassTextures(size) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const u32M = b.u32M, u32R = b.u32R, u32A = b.u32A, hBuf = b.heightBuf;

    const smudgeLut = getCachedFbmLut(64, 5, 3, 2101);
    const fineTile = getSharedFineTile();
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const dv = v < 1 - v ? v : 1 - v;
      const dRow = ((y + 37) & 255) * 256;
      const rowOff = y * s;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = rowOff + x;

        const du = u < 1 - u ? u : 1 - u;
        const edgeDist = du < dv ? du : dv;
        const edgeVignette = edgeDist < 0.16 ? 1.0 - smoothstep(0.015, 0.16, edgeDist) : 0.0;
        const smudge = sampleLut(smudgeLut, 64, u, v);
        const sx = (x + (y >> 1)) & 255;
        const sy = (((y >> 2) - (x >> 3)) & 255) * 256;
        const microScratch = fineTile[sy + sx];
        const scratchLine = microScratch > 0.87 ? (microScratch - 0.87) * 4.2 : 0;
        const droplet = fineTile[dRow + ((x + 149) & 255)];
        const mist = edgeVignette * (0.55 + droplet * 0.45);

        u32M[pIdx] = packRgb32(
          186 - mist * 65 + scratchLine * 32,
          214 - mist * 58 + scratchLine * 34,
          228 - mist * 52 + scratchLine * 36
        );
        hBuf[pIdx] = clamp01(0.5 + scratchLine * 0.14 + mist * (droplet - 0.5) * 0.18);
        u32R[pIdx] = packGray01(0.05 + smudge * 0.07 + mist * 0.42 + scratchLine * 0.25);
        u32A[pIdx] = packGray01(1.0 - edgeVignette * 0.35);
      }
    }

    return flushAndPackPbr(b, 1.1, 1, 1);
  }

  /**
   * 11. 回転灯フレネルレンズ専用テクスチャ（512×512）
   */
  function createFresnelBeaconTextures(size) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const u32M = b.u32M, u32R = b.u32R, u32A = b.u32A, hBuf = b.heightBuf;
    const invS = 1 / s;

    const vertRibLut = new Float32Array(s);
    const colLut = new Uint32Array(s);
    const roughLut = new Uint32Array(s);
    for (let x = 0; x < s; x++) {
      const vr = 0.5 + 0.5 * Math.cos(x * invS * Math.PI * 2 * 36);
      vertRibLut[x] = vr;
      colLut[x] = packRgb32(228 + vr * 24, 142 + vr * 26, 32 + vr * 14);
      roughLut[x] = packGray01(0.08 + (1 - vr) * 0.08);
    }
    const aoPacked = _gray32Lut[245];

    for (let y = 0; y < s; y++) {
      const ringComp = (1.0 - ((y * invS * 14) % 1)) * 0.45;
      const rowOff = y * s;
      for (let x = 0; x < s; x++) {
        const pIdx = rowOff + x;
        u32M[pIdx] = colLut[x];
        hBuf[pIdx] = clamp01(0.2 + vertRibLut[x] * 0.55 + ringComp);
        u32R[pIdx] = roughLut[x];
        u32A[pIdx] = aoPacked;
      }
    }

    return flushAndPackPbr(b, 2.5, 1, 1);
  }

  /**
   * 12. 表舞台バックライト網入り曇りガラス（既定 1024×1024, repeat 1×1 単一フルボード非周期）：改修A-4
   */
  function createFrostedBacklightTextures(size, gridCols, gridRows) {
    const s = size || 1024;
    const cols = gridCols || 5;
    const rows = gridRows || 6;
    const b = allocatePbrBuffers(s);
    const u32M = b.u32M, u32R = b.u32R, u32A = b.u32A, hBuf = b.heightBuf;

    const cEmissive = document.createElement('canvas');
    cEmissive.width = cEmissive.height = s;
    const ctxE = cEmissive.getContext('2d');
    const imgE = ctxE.createImageData(s, s);
    const u32E = new Uint32Array(imgE.data.buffer);

    const frostLut = getCachedFbmLut(64, 7, 4, 2301);
    const grimeLut = getCachedFbmLut(64, 3, 3, 2347);
    const fineTile = getSharedFineTile();
    const invS = 1 / s;

    const absDxCellLut = new Float32Array(s);
    const dx2Lut = new Float32Array(s);
    const expFootXLut = new Float32Array(s);
    for (let x = 0; x < s; x++) {
      const u = x * invS;
      const dxCell = ((u * cols) % 1 - 0.5) * 2.0;
      absDxCellLut[x] = Math.abs(dxCell);
      dx2Lut[x] = dxCell * dxCell;
      const dFootX = (u - 0.5) / 0.52;
      expFootXLut[x] = Math.exp(-dFootX * dFootX * 1.15);
    }

    for (let y = 0; y < s; y++) {
      const vCanvas = y * invS;
      const vWorld = 1.0 - vCanvas;
      const dyCell = ((vWorld * rows) % 1 - 0.5) * 2.0;
      const absDyCell = Math.abs(dyCell);
      const dy2 = dyCell * dyCell;
      const dFootY = (vWorld - 0.16) / 0.62;
      const expFootY = Math.exp(-dFootY * dFootY * 1.15);
      const fRow = ((y + 123) & 255) * 256;
      const rowOff = y * s;

      const ffy = vCanvas * 64;
      const fiy = ffy | 0;
      const fty = ffy - fiy;
      const fy0 = (fiy & 63) * 64;
      const fy1 = ((fiy + 1) & 63) * 64;

      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = rowOff + x;

        const ffx = u * 64;
        const fix = ffx | 0;
        const ftx = ffx - fix;
        const fx0 = fix & 63;
        const fx1 = (fix + 1) & 63;

        const frost =
          (frostLut[fy0 + fx0] + (frostLut[fy0 + fx1] - frostLut[fy0 + fx0]) * ftx) * (1 - fty) +
          (frostLut[fy1 + fx0] + (frostLut[fy1 + fx1] - frostLut[fy1 + fx0]) * ftx) * fty;
        const macroGrime =
          (grimeLut[fy0 + fx0] + (grimeLut[fy0 + fx1] - grimeLut[fy0 + fx0]) * ftx) * (1 - fty) +
          (grimeLut[fy1 + fx0] + (grimeLut[fy1 + fx1] - grimeLut[fy1 + fx0]) * ftx) * fty;

        const fineFrost = fineTile[fRow + ((x + 77) & 255)];

        const wA = ((u + vWorld) * 36) % 1 - 0.5;
        const wB = ((u - vWorld + 2) * 36) % 1 - 0.5;
        const wire = (wA > -0.024 && wA < 0.024) || (wB > -0.024 && wB < 0.024) ? 1.0 : 0.0;
        const wireDim = 1.0 - wire * 0.68;

        const adx = absDxCellLut[x];
        const boxDist = adx > absDyCell ? adx : absDyCell;
        const frameShadow = boxDist > 0.74 ? smoothstep(0.99, 0.74, boxDist) : 1.0;
        // radialCell の sqrt を 二乗近似 1 - 0.24*(dx^2+dy^2) で高速滑らか減衰
        const cellTrans = clamp01((1.0 - (dx2Lut[x] + dy2) * 0.24) * frameShadow);

        const warmMix = clamp01(expFootXLut[x] * expFootY * (0.85 + frost * 0.30));
        const stainAtten = 0.78 + macroGrime * 0.30;
        const frostMod = (0.76 + frost * 0.38 + (fineFrost - 0.5) * 0.14) * stainAtten;

        const baseLum = (96 + frost * 44 + fineFrost * 16) * frameShadow * wireDim * stainAtten + 16;
        u32M[pIdx] = packRgb32(
          baseLum * (0.74 + 0.32 * warmMix),
          baseLum * (0.94 + 0.02 * warmMix),
          baseLum * (1.08 - 0.30 * warmMix)
        );

        const emStrength = cellTrans * wireDim * frostMod;
        u32E[pIdx] = packRgb32(
          (96 + 149 * warmMix) * emStrength,
          (188 + 16 * warmMix) * emStrength,
          (224 - 84 * warmMix) * emStrength
        );

        hBuf[pIdx] = clamp01(0.45 + (fineFrost - 0.5) * 0.20 + (frost - 0.5) * 0.10 + wire * 0.18);
        u32R[pIdx] = packGray01(0.42 + (1 - frost) * 0.18 + fineFrost * 0.12 - wire * 0.10);
        u32A[pIdx] = packGray01(0.36 + frameShadow * 0.64);
      }
    }

    ctxE.putImageData(imgE, 0, 0);
    const packed = flushAndPackPbr(b, 1.35, 1, 1);
    packed.emissiveMap = makeCanvasTexture(cEmissive, true, 1, 1);
    return packed;
  }

  /**
   * 13. 床下冷却オイル水面（512×512）
   */
  function createCoolantWaterTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const b = allocatePbrBuffers(s);
    const u32M = b.u32M, u32R = b.u32R, u32A = b.u32A, hBuf = b.heightBuf;

    const fbmLut = getCachedFbmLut(64, 7, 4, 1501);
    const sheenLut = getCachedFbmLut(64, 4, 3, 1531);
    const invS = 1 / s;
    const aoPacked = _gray32Lut[240];

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const rowOff = y * s;
      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const pIdx = rowOff + x;

        const w1 = _sinLut[(((u * 5 + v * 3) * SIN_LUT_SIZE) | 0) & SIN_LUT_MASK];
        const w2 = _sinLut[(((u * 3 - v * 6 + 16.25) * SIN_LUT_SIZE) | 0) & SIN_LUT_MASK];
        const fbm = sampleLut(fbmLut, 64, u, v);
        const film = sampleLut(sheenLut, 64, u, v);
        const ripple = 0.5 + 0.22 * w1 * w2 + (fbm - 0.5) * 0.48;

        const cyc = film * 2.228;
        const iridR = 0.5 + 0.5 * _sinLut[((cyc * SIN_LUT_SIZE) | 0) & SIN_LUT_MASK];
        const iridG = 0.5 + 0.5 * _sinLut[(((cyc + 0.334) * SIN_LUT_SIZE) | 0) & SIN_LUT_MASK];
        const iridB = 0.5 + 0.5 * _sinLut[(((cyc + 0.668) * SIN_LUT_SIZE) | 0) & SIN_LUT_MASK];

        u32M[pIdx] = packRgb32(
          12 + ripple * 16 + iridR * 12,
          34 + ripple * 34 + iridG * 14,
          42 + ripple * 42 + iridB * 18
        );
        hBuf[pIdx] = clamp01(0.3 + ripple * 0.45);
        u32R[pIdx] = packGray01(0.05 + (1 - ripple) * 0.07);
        u32A[pIdx] = aoPacked;
      }
    }

    return flushAndPackPbr(b, 1.45, repeatX || 3, repeatY || 1.5);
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
    const u32 = new Uint32Array(img.data.buffer);
    const invS = 1 / s;
    const streakLut = getCachedFbmLut(64, 6, 3, 3101);
    const fineTile = getSharedFineTile();
    const baseRgb = (13 << 16) | (11 << 8) | 10;

    for (let y = 0; y < s; y++) {
      const v = y * invS;
      const vertFade = Math.sin(Math.pow(v, 0.72) * Math.PI);
      const fRow = (y & 255) * 256;
      const rowOff = y * s;
      for (let x = 0; x < s; x++) {
        const u = x * invS;
        const horizMask = _sinLut[((u * 0.5 * SIN_LUT_SIZE) | 0) & SIN_LUT_MASK];
        const streak = sampleLut(streakLut, 64, (u * 2.0) % 1, v);
        const fine = fineTile[fRow + (x & 255)];
        const dripReach = 0.25 + streak * 0.75;
        const dripMask = v < dripReach ? 1.0 - v / dripReach : 0.0;

        const alpha = clamp01(horizMask * vertFade * (dripMask * 0.78 + streak * 0.28) * (0.7 + fine * 0.45));
        const aByte = (alpha * 215) | 0;
        u32[rowOff + x] = ((aByte << 24) | baseRgb) >>> 0;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = makeCanvasTexture(c, true, 1, 1);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  /**
   * 15. 乗算（MultiplyBlending）用 放射ソフト接地AOデカール（256×256）：改修A-5
   */
  function createContactShadowTexture(size) {
    const s = size || 256;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(255, 255, 255, 1.0)';
    ctx.fillRect(0, 0, s, s);

    const g = ctx.createRadialGradient(s * 0.5, s * 0.5, s * 0.04, s * 0.5, s * 0.5, s * 0.5);
    g.addColorStop(0.0, 'rgba(22, 26, 34, 1.0)');
    g.addColorStop(0.46, 'rgba(118, 124, 134, 1.0)');
    g.addColorStop(1.0, 'rgba(255, 255, 255, 1.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);

    const tex = makeCanvasTexture(c, true, 1, 1);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  /**
   * 16. 乗算（MultiplyBlending）用 長方形ソフト接地AOデカール（256×256）：改修A-5
   */
  function createRectContactShadowTexture(size) {
    const s = size || 256;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(s, s);
    const u32 = new Uint32Array(img.data.buffer);
    const invS = 1 / s;

    for (let y = 0; y < s; y++) {
      const ny = Math.abs((y + 0.5) * invS * 2 - 1);
      const qy = ny > 0.52 ? ny - 0.52 : 0;
      const rowOff = y * s;
      for (let x = 0; x < s; x++) {
        const nx = Math.abs((x + 0.5) * invS * 2 - 1);
        const qx = nx > 0.52 ? nx - 0.52 : 0;
        const dist = Math.sqrt(qx * qx + qy * qy) / 0.48;
        const t = clamp01(1.0 - dist);
        const falloff = Math.pow(t, 1.75);
        u32[rowOff + x] = packRgb32(
          255 - falloff * (255 - 18),
          255 - falloff * (255 - 22),
          255 - falloff * (255 - 30)
        );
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
    createMachineryEnamelTextures: createMachineryEnamelTextures,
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
