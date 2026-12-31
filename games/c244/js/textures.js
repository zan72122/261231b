/* global THREE, window, document */
(function () {
  'use strict';

  /**
   * 高速・決定論的 2D 周期ノイズ＆3×3 Sobel 接線空間 normalMap 付き PBR テクスチャ生成モジュール
   * - bumpMap 依存と素材流用を全廃し、全12種の独立PBR素材に map / normalMap / roughnessMap を生成
   * - 山岳岩盤（紫緑迷彩を廃止し層理・節理クラックを持つ自然花崗閃緑岩・粘板岩へ刷新）
   * - 渓流水面（青い横縞を廃止し等方性微細さざ波法線＆深淵沢水へ刷新）
   * - 吹きガラス・鍛鉄・樹皮・立体月面・夜色藍鉄ウールクロス等を個別光学設計
   */
  const LUT_SIZE = 256;
  const LUT_MASK = LUT_SIZE - 1;
  const baseNoise = new Float32Array(LUT_SIZE * LUT_SIZE);

  (function initNoiseLUT() {
    for (let y = 0; y < LUT_SIZE; y++) {
      for (let x = 0; x < LUT_SIZE; x++) {
        let h = Math.imul(x + 37, 374761393) ^ Math.imul(y + 91, 668265263);
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        h = (h ^ (h >>> 16)) >>> 0;
        baseNoise[y * LUT_SIZE + x] = h / 4294967295;
      }
    }
  })();

  function sampleNoise(u, v) {
    const iu = Math.floor(u);
    const iv = Math.floor(v);
    const fx = u - iu;
    const fy = v - iv;
    const x0 = iu & LUT_MASK;
    const y0 = iv & LUT_MASK;
    const x1 = (x0 + 1) & LUT_MASK;
    const y1 = (y0 + 1) & LUT_MASK;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const row0 = y0 * LUT_SIZE;
    const row1 = y1 * LUT_SIZE;
    const n00 = baseNoise[row0 + x0];
    const n10 = baseNoise[row0 + x1];
    const n01 = baseNoise[row1 + x0];
    const n11 = baseNoise[row1 + x1];
    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  }

  function fbm(u, v, octaves) {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += sampleNoise(u * freq, v * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  }

  function ridgedFbm(u, v, octaves) {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      const n = 1.0 - Math.abs(sampleNoise(u * freq, v * freq) * 2.0 - 1.0);
      sum += (n * n) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  }

  function clampByte(v) {
    return v < 0 ? 0 : v > 255 ? 255 : v | 0;
  }

  function makeCanvasTexture(width, height, writerFn, repeatX, repeatY, isSRGB, maxAniso, clampEdge) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(width, height);
    writerFn(img.data, width, height);
    ctx.putImageData(img, 0, 0);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.wrapT = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.anisotropy = maxAniso || 4;
    if (isSRGB && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * 3×3 Sobel フィルタ（トーラス周期境界）による接線空間 normalMap 付き PBR テクスチャセット生成
   */
  function buildPBRTextureSet(size, repeatX, repeatY, normalStrength, maxAniso, pixelEval) {
    const total = size * size;
    const mask = size - 1;
    const colorBuf = new Uint8ClampedArray(total * 4);
    const roughBuf = new Uint8ClampedArray(total * 4);
    const normalBuf = new Uint8ClampedArray(total * 4);
    const heightBuf = new Float32Array(total);
    const out = { r: 0, g: 0, b: 0, h: 128, rough: 180 };

    const invSize = 1.0 / size;
    for (let y = 0; y < size; y++) {
      const ny = y * invSize;
      const rowOffset = y * size;
      for (let x = 0; x < size; x++) {
        const nx = x * invSize;
        pixelEval(nx, ny, out);
        const p = rowOffset + x;
        const idx = p * 4;

        colorBuf[idx] = clampByte(out.r);
        colorBuf[idx + 1] = clampByte(out.g);
        colorBuf[idx + 2] = clampByte(out.b);
        colorBuf[idx + 3] = 255;

        heightBuf[p] = out.h < 0 ? 0 : out.h > 255 ? 255 : out.h;

        const rg = clampByte(out.rough);
        roughBuf[idx] = rg;
        roughBuf[idx + 1] = rg;
        roughBuf[idx + 2] = rg;
        roughBuf[idx + 3] = 255;
      }
    }

    // 3×3 Sobel 勾配から接線空間法線 (R=+X, G=+Y, B=+Z) を算出
    const scale = (normalStrength || 1.5) / 255.0;
    for (let y = 0; y < size; y++) {
      const ym = ((y - 1) & mask) * size;
      const yc = y * size;
      const yp = ((y + 1) & mask) * size;
      for (let x = 0; x < size; x++) {
        const xm = (x - 1) & mask;
        const xp = (x + 1) & mask;

        const hTL = heightBuf[ym + xm];
        const hT = heightBuf[ym + x];
        const hTR = heightBuf[ym + xp];
        const hL = heightBuf[yc + xm];
        const hR = heightBuf[yc + xp];
        const hBL = heightBuf[yp + xm];
        const hB = heightBuf[yp + x];
        const hBR = heightBuf[yp + xp];

        const dhdu = (hTR + 2.0 * hR + hBR) - (hTL + 2.0 * hL + hBL);
        // CanvasTexture は flipY=true のため y-1 側が +V 方向
        const dhdv = (hTL + 2.0 * hT + hTR) - (hBL + 2.0 * hB + hBR);

        const nx = -dhdu * scale;
        const ny = -dhdv * scale;
        const nz = 1.0;
        const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);

        const idx = (yc + x) * 4;
        normalBuf[idx] = clampByte((nx * invLen * 0.5 + 0.5) * 255.0);
        normalBuf[idx + 1] = clampByte((ny * invLen * 0.5 + 0.5) * 255.0);
        normalBuf[idx + 2] = clampByte((nz * invLen * 0.5 + 0.5) * 255.0);
        normalBuf[idx + 3] = 255;
      }
    }

    const map = makeCanvasTexture(size, size, (dst) => dst.set(colorBuf), repeatX, repeatY, true, maxAniso, false);
    const normalMap = makeCanvasTexture(size, size, (dst) => dst.set(normalBuf), repeatX, repeatY, false, maxAniso, false);
    const roughnessMap = makeCanvasTexture(size, size, (dst) => dst.set(roughBuf), repeatX, repeatY, false, maxAniso, false);
    return { map, normalMap, roughnessMap };
  }

  /**
   * 1. 山岳自然岩盤 mountainRock（1024×1024, repeat(3,2), normalStrength=2.6）
   *    ※緑色ノイズ斑点の混入を厳禁。花崗閃緑岩・粘板岩の傾斜層理＋鋭い節理クラック＋微細鉱物脈
   */
  function generateMountainRockTextureSet(size, maxAniso) {
    return buildPBRTextureSet(size || 1024, 3, 2, 2.6, maxAniso, (u, v, out) => {
      const warpA = fbm(u * 6.0, v * 6.0, 3);
      const strataCoord = v * 9.0 + u * 1.5 + (warpA - 0.5) * 0.55;
      const strataWave = Math.sin(strataCoord * Math.PI * 2.0) * 0.5 + 0.5;
      const fineGrain = sampleNoise(u * 72.0, v * 64.0) * 0.55 + sampleNoise(u * 148.0, v * 136.0) * 0.45;

      // 鋭い節理クラック（Ridged ノイズ交差）
      const r1 = 1.0 - Math.abs(sampleNoise(u * 11.0 + warpA * 2.1, v * 9.0) * 2.0 - 1.0);
      const r2 = 1.0 - Math.abs(sampleNoise(u * 19.0 + 4.3, v * 17.0 - warpA * 1.8) * 2.0 - 1.0);
      const crackA = r1 > 0.86 ? (r1 - 0.86) / 0.14 : 0.0;
      const crackB = r2 > 0.89 ? (r2 - 0.89) / 0.11 : 0.0;
      const crack = Math.min(1.0, crackA * 0.85 + crackB * 0.65);

      // 劈開ファセットと風化長石・鉄分の微細鉱物脈（18%以下）
      const facet = ridgedFbm(u * 14.0 + 2.0, v * 12.0 + 5.0, 3);
      const veinRaw = sampleNoise(u * 16.0 + strataWave * 0.9, v * 22.0 + 3.1);
      const mineralVein = veinRaw > 0.83 ? Math.min(1.0, (veinRaw - 0.83) * 5.8) : 0.0;

      // ベース冷灰スレート rgb(58,63,74)〜rgb(96,101,112)
      const rockTone = strataWave * 0.42 + facet * 0.36 + fineGrain * 0.22;
      let r = 56.0 + rockTone * 40.0;
      let g = 61.0 + rockTone * 40.0;
      let b = 72.0 + rockTone * 40.0;

      // 風化鉄分・長石脈 rgb(104, 92, 80) を控えめにブレンド
      if (mineralVein > 0.0) {
        r = r * (1.0 - mineralVein) + 104.0 * mineralVein;
        g = g * (1.0 - mineralVein) + 92.0 * mineralVein;
        b = b * (1.0 - mineralVein) + 80.0 * mineralVein;
      }

      // 節理クラック奥 AO 暗部 rgb(22, 25, 33)
      if (crack > 0.0) {
        r = r * (1.0 - crack) + 22.0 * crack;
        g = g * (1.0 - crack) + 25.0 * crack;
        b = b * (1.0 - crack) + 33.0 * crack;
      }

      out.r = r;
      out.g = g;
      out.b = b;
      out.h = (72.0 + strataWave * 54.0 + facet * 82.0 + fineGrain * 34.0) * (1.0 - crack * 0.78);
      // 劈開エッジは夜露の鈍い艶(134〜168)、通常面(185〜224)、クラック奥(238)
      const edgeSheen = facet > 0.62 ? (facet - 0.62) * 140.0 : 0.0;
      out.rough = (212.0 - rockTone * 24.0 - edgeSheen) * (1.0 - crack) + 238.0 * crack;
    });
  }

  /**
   * 2. 広場・渓谷の地面 grassEarth（1024×1024, repeat(6,6), normalStrength=1.9）
   *    夜露に濡れた深い野草の葉叢・黒土腐葉土・微細小石粒をマルチスケールFBMで織り交ぜる
   */
  function generateGrassEarthTextureSet(size, maxAniso) {
    return buildPBRTextureSet(size || 1024, 6, 6, 1.9, maxAniso, (u, v, out) => {
      const macro = fbm(u * 5.0, v * 5.0, 4);
      const clump = fbm(u * 18.0 + 3.7, v * 18.0 + 1.9, 3);
      const bladesA = sampleNoise(u * 112.0, v * 46.0);
      const bladesB = sampleNoise(u * 62.0 + 7.1, v * 124.0 + 2.3);
      const blades = bladesA * 0.58 + bladesB * 0.42;

      const humusMask = macro > 0.56 ? Math.min(1.0, (macro - 0.56) * 2.6) : 0.0;
      const pebbleNoise = sampleNoise(u * 88.0 + 13.0, v * 88.0 + 9.0);
      const pebble = (humusMask > 0.25 && pebbleNoise > 0.86) ? (pebbleNoise - 0.86) * 6.5 : 0.0;

      // 深い夜草色 rgb(24,46,32)〜rgb(52,82,54)
      const grassMix = clump * 0.45 + blades * 0.55;
      let r = 23.0 + grassMix * 29.0;
      let g = 44.0 + grassMix * 39.0;
      let b = 30.0 + grassMix * 24.0;

      // 黒土・腐葉土 rgb(36,28,22)
      if (humusMask > 0.0) {
        const dirtR = 34.0 + clump * 14.0;
        const dirtG = 26.0 + clump * 11.0;
        const dirtB = 20.0 + clump * 9.0;
        r = r * (1.0 - humusMask) + dirtR * humusMask;
        g = g * (1.0 - humusMask) + dirtG * humusMask;
        b = b * (1.0 - humusMask) + dirtB * humusMask;
      }

      // 小石粒 rgb(78,76,74)
      if (pebble > 0.0) {
        const pm = Math.min(1.0, pebble);
        r = r * (1.0 - pm) + 78.0 * pm;
        g = g * (1.0 - pm) + 76.0 * pm;
        b = b * (1.0 - pm) + 74.0 * pm;
      }

      const dewTip = (blades > 0.72 && humusMask < 0.35) ? (blades - 0.72) * 3.2 : 0.0;
      out.r = r;
      out.g = g;
      out.b = b;
      out.h = 74.0 + blades * 108.0 * (1.0 - humusMask * 0.55) + clump * 36.0 + pebble * 42.0;
      // 葉先の夜露濡れ艶 rough=118、草中間176、黒土225
      out.rough = (182.0 - dewTip * 64.0) * (1.0 - humusMask) + 225.0 * humusMask;
    });
  }

  /**
   * 3. トンネル門の切り石組積 stoneMasonry（512×512, repeat(2,2), normalStrength=2.8）
   */
  function generateStoneMasonryTextureSet(size, maxAniso) {
    return buildPBRTextureSet(size || 512, 2, 2, 2.8, maxAniso, (u, v, out) => {
      const rows = 7.0;
      const cols = 4.0;
      const rowFloat = v * rows;
      const rowIdx = Math.floor(rowFloat);
      const rowFrac = rowFloat - rowIdx;
      const stagger = (rowIdx & 1) * 0.5;
      const colFloat = u * cols + stagger;
      const colIdx = Math.floor(colFloat);
      const colFrac = colFloat - colIdx;

      const jitter = (fbm(u * 26.0, v * 26.0, 3) - 0.5) * 0.045;
      const edgeDist = Math.min(rowFrac, 1.0 - rowFrac, colFrac * 1.55, (1.0 - colFrac) * 1.55) + jitter;
      const mortar = edgeDist < 0.068 ? 1.0 : edgeDist < 0.098 ? (0.098 - edgeDist) / 0.03 : 0.0;

      const blockHash = sampleNoise(colIdx * 4.13 + 1.7, rowIdx * 6.31 + 2.9);
      const grain = fbm(u * 32.0 + blockHash * 7.0, v * 32.0, 4);
      // 石工ノミ跡の斜め細彫り筋
      const chiselWave = Math.sin((u * 68.0 + v * 44.0 + blockHash * 6.0) * Math.PI) * 0.5 + 0.5;
      const chisel = chiselWave * 0.45 + sampleNoise(u * 120.0, v * 96.0) * 0.55;

      // 暖灰ベージュ rgb(112,104,96) 〜 冷灰 rgb(88,92,102)、下部ほどわずかに湿気陰影
      const dampShade = 0.86 + 0.14 * (1.0 - v);
      const stoneR = (88.0 + blockHash * 26.0 + (grain - 0.5) * 24.0 + (chisel - 0.5) * 11.0) * dampShade;
      const stoneG = (90.0 + blockHash * 16.0 + (grain - 0.5) * 22.0 + (chisel - 0.5) * 10.0) * dampShade;
      const stoneB = (98.0 - blockHash * 4.0 + (grain - 0.5) * 20.0 + (chisel - 0.5) * 9.0) * dampShade;

      // 深く彫り込まれた暗い目地モルタル rgb(30, 32, 39), h=18, rough=242
      const mortR = 28.0 + grain * 8.0;
      const mortG = 30.0 + grain * 8.0;
      const mortB = 37.0 + grain * 9.0;

      const chamfer = edgeDist < 0.14 ? Math.max(0.0, (edgeDist - 0.068) / 0.072) : 1.0;
      const stoneH = 115.0 + chamfer * 58.0 + grain * 42.0 + chisel * 24.0;

      out.r = stoneR * (1.0 - mortar) + mortR * mortar;
      out.g = stoneG * (1.0 - mortar) + mortG * mortar;
      out.b = stoneB * (1.0 - mortar) + mortB * mortar;
      out.h = stoneH * (1.0 - mortar) + 18.0 * mortar;
      out.rough = (150.0 + grain * 36.0) * (1.0 - mortar) + 242.0 * mortar;
    });
  }

  /**
   * 4. 渓流水面 waterRipple（512×512, ワールド座標準拠UV, normalStrength=2.2）
   *    ※色縞を全廃。深い夜の沢水アルベド rgb(10,26,42)〜rgb(24,54,78) ＋ 等方性多重さざ波法線
   */
  function generateWaterRippleTextureSet(size, maxAniso) {
    return buildPBRTextureSet(size || 512, 1, 1, 2.2, maxAniso, (u, v, out) => {
      const warp1 = fbm(u * 6.0, v * 6.0, 3);
      const warp2 = fbm(u * 7.0 + 4.2, v * 7.0 + 1.8, 3);
      const wA = Math.sin((u * 7.0 + v * 5.0 + warp1 * 0.85) * Math.PI * 2.0);
      const wB = Math.cos((u * 5.0 - v * 8.0 + warp2 * 0.85) * Math.PI * 2.0);
      const wC = sampleNoise(u * 34.0 + warp1 * 4.0, v * 34.0 + warp2 * 4.0) * 2.0 - 1.0;
      const ripple = (wA * 0.38 + wB * 0.38 + wC * 0.24) * 0.5 + 0.5;

      // 白っぽい青縞を禁止し、穏やかな深淵沢水色に統一
      out.r = 10.0 + ripple * 13.0;
      out.g = 26.0 + ripple * 26.0;
      out.b = 42.0 + ripple * 34.0;
      out.h = 64.0 + ripple * 145.0;
      out.rough = 14.0 + (1.0 - ripple) * 18.0;
    });
  }

  /**
   * 5. 吹きガラス瓶専用 blownGlass（512×512, repeat(1,1), normalStrength=0.45）
   *    清澄無色ガラス rgb(232,245,255) ＋ 吹きガラス特有の極微細な回転脈理
   */
  function generateBlownGlassTextureSet(size, maxAniso) {
    return buildPBRTextureSet(size || 512, 1, 1, 0.45, maxAniso, (u, v, out) => {
      const swirl = Math.sin((v * 14.0 + fbm(u * 4.0, v * 8.0, 3) * 0.9) * Math.PI * 2.0) * 0.5 + 0.5;
      const micro = sampleNoise(u * 42.0, v * 64.0);
      const rimFrost = (v < 0.08 || v > 0.92) ? 1.0 : 0.0;

      out.r = 232.0 + swirl * 8.0;
      out.g = 244.0 + swirl * 6.0;
      out.b = 254.0;
      out.h = 124.0 + swirl * 6.0 + micro * 2.5;
      out.rough = 12.0 + swirl * 7.0 + rimFrost * 10.0;
    });
  }

  /**
   * 6. 彫金ゴールド金属 goldMetal（512×512, repeat(2,2), normalStrength=1.6）
   *    槌目ファセット＋ヘアライン磨き筋
   */
  function generateGoldMetalTextureSet(size, maxAniso) {
    return buildPBRTextureSet(size || 512, 2, 2, 1.6, maxAniso, (u, v, out) => {
      const hammer = ridgedFbm(u * 16.0, v * 16.0, 3);
      const hairline = sampleNoise(u * 160.0, v * 20.0) * 0.65 + sampleNoise(u * 80.0, v * 12.0) * 0.35;
      const sheen = hammer * 0.65 + hairline * 0.35;

      out.r = 220.0 + sheen * 30.0;
      out.g = 172.0 + sheen * 38.0;
      out.b = 60.0 + sheen * 34.0;
      out.h = 104.0 + hammer * 92.0 + hairline * 26.0;
      out.rough = 38.0 + (1.0 - hammer) * 26.0 + hairline * 14.0;
    });
  }

  /**
   * 7. 黒錆び鍛鉄 forgedIron（新設 512×512, repeat(2,2), normalStrength=1.8）
   *    ランタン傘・腕木ブラケット・坑道補強バンド専用
   */
  function generateForgedIronTextureSet(size, maxAniso) {
    return buildPBRTextureSet(size || 512, 2, 2, 1.8, maxAniso, (u, v, out) => {
      const scalePit = fbm(u * 28.0, v * 28.0, 4);
      const hammer = ridgedFbm(u * 12.0 + 3.1, v * 12.0 + 1.7, 2);
      const micro = sampleNoise(u * 110.0, v * 110.0);
      const tone = scalePit * 0.5 + hammer * 0.35 + micro * 0.15;

      out.r = 36.0 + tone * 28.0;
      out.g = 40.0 + tone * 30.0;
      out.b = 48.0 + tone * 34.0;
      out.h = 78.0 + hammer * 78.0 + scalePit * 54.0 - (micro < 0.2 ? 26.0 : 0.0);
      out.rough = 118.0 + (1.0 - tone) * 44.0;
    });
  }

  /**
   * 8. 蜜蝋仕上げ古材木目 woodGrain（512×512, repeat(2,2), normalStrength=1.7）
   *    クレードル架台・丸太スツール卓・街灯角柱・坑道冠梁用
   */
  function generateWoodGrainTextureSet(size, maxAniso) {
    return buildPBRTextureSet(size || 512, 2, 2, 1.7, maxAniso, (u, v, out) => {
      const dx = u - 0.36;
      const dy = v - 0.54;
      const knot = Math.max(0.0, 1.0 - (dx * dx * 28.0 + dy * dy * 10.0)) * 0.28;
      const grainCoord = u * 13.0 + fbm(u * 7.0, v * 3.0, 3) * 1.7 + knot * 4.2;
      const ring = Math.sin(grainCoord * Math.PI * 2.0) * 0.5 + 0.5;
      const fiber = sampleNoise(u * 136.0, v * 20.0);

      out.r = 76.0 + ring * 44.0 + fiber * 14.0;
      out.g = 51.0 + ring * 31.0 + fiber * 10.0;
      out.b = 33.0 + ring * 19.0 + fiber * 7.0;
      out.h = 104.0 + ring * 68.0 + fiber * 36.0;
      out.rough = 122.0 + (1.0 - ring) * 38.0;
    });
  }

  /**
   * 9. 樹木幹用の荒い縦割れ樹皮 treeBark（新設 512×512, repeat(2,3), normalStrength=3.0）
   */
  function generateTreeBarkTextureSet(size, maxAniso) {
    return buildPBRTextureSet(size || 512, 2, 3, 3.0, maxAniso, (u, v, out) => {
      const warp = (fbm(u * 6.0, v * 4.0, 3) - 0.5) * 0.16;
      const furrowRaw = 1.0 - Math.abs(sampleNoise((u + warp) * 18.0, v * 5.0) * 2.0 - 1.0);
      const furrow = furrowRaw * furrowRaw;
      const flake = fbm(u * 48.0, v * 22.0, 3);

      out.r = 28.0 + furrow * 42.0 + flake * 10.0;
      out.g = 21.0 + furrow * 32.0 + flake * 8.0;
      out.b = 17.0 + furrow * 25.0 + flake * 6.0;
      out.h = 34.0 + furrow * 168.0 + flake * 34.0;
      out.rough = 216.0 + (1.0 - furrow) * 28.0;
    });
  }

  /**
   * 10. 夜色藍鉄ウール綾織クロス wovenCloth（512×512, repeat(3,3), normalStrength=1.7）
   *     派手な赤紫×金菱形を廃止し、深い藍鉄色ベース＋控えめな茜縁＆真鍮色ステッチへ刷新
   */
  function generateWovenClothTextureSet(size, maxAniso) {
    return buildPBRTextureSet(size || 512, 3, 3, 1.7, maxAniso, (u, v, out) => {
      const warpT = Math.sin(u * Math.PI * 112.0) * 0.5 + 0.5;
      const weftT = Math.sin(v * Math.PI * 112.0) * 0.5 + 0.5;
      const twill = ((Math.floor(u * 112.0) + Math.floor(v * 112.0)) & 1) ? warpT : weftT;
      const nap = fbm(u * 16.0, v * 16.0, 3);

      const borderDist = Math.min(u, 1.0 - u, v, 1.0 - v);
      const akaneTrim = (borderDist > 0.04 && borderDist < 0.095) ? 1.0 : 0.0;
      const stitchDash = ((Math.floor((u + v) * 48.0) & 1) === 0);
      const brassStitch = (Math.abs(borderDist - 0.105) < 0.008 && stitchDash) ? 1.0 : 0.0;

      if (brassStitch > 0.5) {
        out.r = 164.0 + twill * 22.0;
        out.g = 134.0 + twill * 18.0;
        out.b = 72.0 + twill * 12.0;
        out.h = 178.0 + twill * 38.0;
        out.rough = 138.0;
      } else if (akaneTrim > 0.5) {
        out.r = 74.0 + twill * 16.0 + nap * 8.0;
        out.g = 34.0 + twill * 10.0 + nap * 6.0;
        out.b = 44.0 + twill * 12.0 + nap * 7.0;
        out.h = 116.0 + twill * 64.0;
        out.rough = 212.0 + (1.0 - twill) * 22.0;
      } else {
        // 深い藍鉄色 rgb(38, 44, 66)
        out.r = 33.0 + twill * 11.0 + nap * 8.0;
        out.g = 39.0 + twill * 13.0 + nap * 9.0;
        out.b = 58.0 + twill * 17.0 + nap * 11.0;
        out.h = 104.0 + twill * 72.0;
        out.rough = 210.0 + (1.0 - twill) * 26.0;
      }
    });
  }

  /**
   * 11. 針葉・広葉樹葉叢 foliageCanopy（512×512, repeat(2,2), normalStrength=2.4）
   *     枝葉の深い自己遮蔽暗部 rgb(11,22,18) と月光・夜露を受ける葉先の艶 rgb(42,78,62)
   */
  function generateFoliageCanopyTextureSet(size, maxAniso) {
    return buildPBRTextureSet(size || 512, 2, 2, 2.4, maxAniso, (u, v, out) => {
      const cluster = fbm(u * 10.0, v * 10.0, 3);
      const frondA = sampleNoise(u * 58.0, v * 86.0);
      const frondB = sampleNoise(u * 96.0 + 5.1, v * 52.0 + 2.7);
      const leaf = frondA * 0.55 + frondB * 0.45;
      const occlusion = cluster * 0.48 + leaf * 0.52;
      const tipMask = occlusion > 0.55 ? (occlusion - 0.55) / 0.45 : 0.0;

      out.r = 11.0 + occlusion * 22.0 + tipMask * 11.0;
      out.g = 22.0 + occlusion * 38.0 + tipMask * 20.0;
      out.b = 18.0 + occlusion * 28.0 + tipMask * 16.0;
      out.h = 48.0 + occlusion * 158.0;
      out.rough = 175.0 - tipMask * 58.0;
    });
  }

  /**
   * 12. 立体月面 moonSurface（新設 512×512, repeat(1,1), normalStrength=1.4）
   *     乳白銀色 rgb(238,242,252) 〜 クレーター・月の海陰影 rgb(186,196,218)
   */
  function generateMoonSurfaceTextureSet(size, maxAniso) {
    return buildPBRTextureSet(size || 512, 1, 1, 1.4, maxAniso, (u, v, out) => {
      const maria = fbm(u * 5.0 + 1.2, v * 5.0 + 3.4, 4);
      const craterField = ridgedFbm(u * 18.0, v * 18.0, 3);
      const micro = sampleNoise(u * 64.0, v * 64.0);
      const tone = (1.0 - maria * 0.65) * 0.7 + craterField * 0.2 + micro * 0.1;

      out.r = 186.0 + tone * 54.0;
      out.g = 196.0 + tone * 48.0;
      out.b = 218.0 + tone * 35.0;
      out.h = 92.0 + craterField * 96.0 + micro * 28.0;
      out.rough = 182.0 + maria * 34.0;
    });
  }

  /**
   * 13. 星結晶ファセット starCrystal（512×512, repeat(2,2), normalStrength=1.5）
   */
  function generateStarCrystalTextureSet(size, maxAniso) {
    return buildPBRTextureSet(size || 512, 2, 2, 1.5, maxAniso, (u, v, out) => {
      const facet = ridgedFbm(u * 10.0, v * 10.0, 3);
      const swirl = fbm(u * 14.0 + 2.3, v * 14.0 + 4.1, 3);
      const spRaw = sampleNoise(u * 56.0, v * 56.0);
      const sparkle = spRaw * spRaw * spRaw;

      out.r = 240.0 + swirl * 12.0 + sparkle * 15.0;
      out.g = 198.0 + facet * 32.0 + sparkle * 34.0;
      out.b = 82.0 + facet * 44.0 + sparkle * 82.0;
      out.h = 116.0 + facet * 88.0 + sparkle * 42.0;
      out.rough = 28.0 + (1.0 - facet) * 28.0 - sparkle * 14.0;
    });
  }

  /**
   * 接地部の接触影（MultiplyBlending 用不透明RGBグラデーション、ClampToEdge）
   */
  function generateContactAOTexture(size, maxAniso) {
    const s = size || 256;
    return makeCanvasTexture(s, s, (data, dim) => {
      for (let y = 0; y < dim; y++) {
        const dy = (y / (dim - 1)) * 2.0 - 1.0;
        for (let x = 0; x < dim; x++) {
          const dx = (x / (dim - 1)) * 2.0 - 1.0;
          const r = Math.min(1.0, Math.sqrt(dx * dx + dy * dy));
          const smooth = r * r * (3.0 - 2.0 * r);
          // 中心は濃く締まった接地影 (0.22倍)、外周は完全な白 (1.0倍 = Multiplyで無影響)
          const mult = 0.22 + 0.78 * smooth;
          const c = clampByte(mult * 255.0);
          const idx = (y * dim + x) * 4;
          data[idx] = c;
          data[idx + 1] = c;
          data[idx + 2] = c;
          data[idx + 3] = 255;
        }
      }
    }, 1, 1, false, maxAniso, true);
  }

  /**
   * ボリューメトリック光束コーン＆床面照り返し用ソフト減衰アルファテクスチャ（128×256）
   */
  function generateVolumetricSpillTexture(maxAniso) {
    const w = 128;
    const h = 256;
    return makeCanvasTexture(w, h, (data) => {
      for (let y = 0; y < h; y++) {
        // y=0 (坑口奥側) → y=h-1 (前方先端) に向かって滑らかに減衰、根本もわずかにフェザー
        const nv = y / (h - 1);
        const rootFade = Math.min(1.0, nv / 0.12);
        const tipFade = Math.pow(1.0 - nv, 1.85);
        for (let x = 0; x < w; x++) {
          const nu = x / (w - 1);
          const streak = 0.78 + 0.22 * Math.sin(nu * Math.PI * 8.0);
          const alpha = rootFade * tipFade * streak;
          const idx = (y * w + x) * 4;
          data[idx] = 255;
          data[idx + 1] = clampByte(212 + (1.0 - nv) * 34);
          data[idx + 2] = clampByte(115 + (1.0 - nv) * 55);
          data[idx + 3] = clampByte(alpha * 255.0);
        }
      }
    }, 1, 1, true, maxAniso, false);
  }

  /**
   * 床面扇状照り返し＆谷霧リボン用ソフト楕円グラデーションテクスチャ（256×128）
   */
  function generateSoftMistTexture(maxAniso) {
    const w = 256;
    const h = 128;
    return makeCanvasTexture(w, h, (data) => {
      for (let y = 0; y < h; y++) {
        const dy = (y / (h - 1)) * 2.0 - 1.0;
        const vy = Math.max(0.0, 1.0 - dy * dy);
        for (let x = 0; x < w; x++) {
          const nx = x / (w - 1);
          const dx = nx * 2.0 - 1.0;
          const vx = Math.max(0.0, 1.0 - Math.pow(Math.abs(dx), 2.4));
          const wisp = 0.68 + 0.32 * fbm(nx * 5.0 + 1.1, (y / h) * 3.0 + 2.7, 3);
          const alpha = vy * vy * vx * wisp;
          const idx = (y * w + x) * 4;
          data[idx] = 220;
          data[idx + 1] = 234;
          data[idx + 2] = 255;
          data[idx + 3] = clampByte(alpha * 255.0);
        }
      }
    }, 1, 1, true, maxAniso, true);
  }

  /**
   * 深い夜空（天頂 #050a16 〜 稜線際夜気光 #17294a）と天の川星雲ダスト帯の天球テクスチャ（1024×512）
   */
  function generateSkyGradientTexture(width, height, maxAniso) {
    const w = width || 1024;
    const h = height || 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#050a16');
    grad.addColorStop(0.28, '#081122');
    grad.addColorStop(0.54, '#0e1d38');
    grad.addColorStop(0.76, '#17294a');
    grad.addColorStop(0.90, '#132340');
    grad.addColorStop(1.0, '#0a1324');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 斜めに横切る繊細な天の川星雲ダスト帯
    ctx.save();
    ctx.translate(w * 0.48, h * 0.30);
    ctx.rotate(-0.34);
    const milky = ctx.createRadialGradient(0, 0, 14, 0, 0, w * 0.46);
    milky.addColorStop(0.0, 'rgba(96, 134, 204, 0.16)');
    milky.addColorStop(0.45, 'rgba(58, 88, 152, 0.08)');
    milky.addColorStop(1.0, 'rgba(10, 18, 38, 0)');
    ctx.scale(1.35, 0.42);
    ctx.fillStyle = milky;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.46, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 左上奥の月方向のほのかな夜気散乱
    const moonScatter = ctx.createRadialGradient(w * 0.34, h * 0.32, 8, w * 0.34, h * 0.32, w * 0.22);
    moonScatter.addColorStop(0.0, 'rgba(148, 178, 232, 0.14)');
    moonScatter.addColorStop(0.5, 'rgba(84, 114, 176, 0.05)');
    moonScatter.addColorStop(1.0, 'rgba(10, 18, 36, 0)');
    ctx.fillStyle = moonScatter;
    ctx.fillRect(0, 0, w, h);

    // 微細な遠景星屑ドット（青白・乳白・淡琥珀の色温度差）
    for (let i = 0; i < 520; i++) {
      const sx = sampleNoise(i * 3.17, 1.9) * w;
      const sy = Math.pow(sampleNoise(i * 7.13, 5.3), 1.15) * (h * 0.68);
      const rad = 0.45 + Math.pow(sampleNoise(i * 2.3, 9.1), 2.0) * 1.35;
      const temp = sampleNoise(i * 4.7, 3.3);
      const alpha = (0.35 + sampleNoise(i * 5.9, 2.1) * 0.55).toFixed(2);
      if (temp > 0.72) {
        ctx.fillStyle = 'rgba(255, 226, 168, ' + alpha + ')';
      } else if (temp > 0.36) {
        ctx.fillStyle = 'rgba(232, 240, 255, ' + alpha + ')';
      } else {
        ctx.fillStyle = 'rgba(176, 206, 255, ' + alpha + ')';
      }
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = maxAniso || 4;
    if (THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * PMREMGenerator による夜調・高コントラスト IBL 環境反射マップ
   * 暗部を沈めつつ、左奥月光 (-14,19,-6) と左右ランタン琥珀光の鋭いスペキュラ反射を生成
   */
  function buildProceduralEnvironment(renderer) {
    if (!THREE.PMREMGenerator) return null;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileCubemapShader();

    const envScene = new THREE.Scene();
    const skyGeo = new THREE.SphereGeometry(24, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({
      map: generateSkyGradientTexture(512, 256, 1),
      side: THREE.BackSide
    });
    envScene.add(new THREE.Mesh(skyGeo, skyMat));

    const warmLanternMat = new THREE.MeshBasicMaterial({ color: 0xffb648 });
    const coolMoonMat = new THREE.MeshBasicMaterial({ color: 0xd8e6ff });
    const dimBounceMat = new THREE.MeshBasicMaterial({ color: 0x0d1716 });

    const sphereGeoA = new THREE.SphereGeometry(1.75, 12, 12);
    const sphereGeoB = new THREE.SphereGeometry(2.6, 14, 12);
    const floorGeo = new THREE.CircleGeometry(20, 24);

    const lampLeft = new THREE.Mesh(sphereGeoA, warmLanternMat);
    lampLeft.position.set(-7.5, 2.4, 2.5);
    envScene.add(lampLeft);

    const lampRight = new THREE.Mesh(sphereGeoA, warmLanternMat);
    lampRight.position.set(7.5, 2.4, 2.5);
    envScene.add(lampRight);

    const moonEmitter = new THREE.Mesh(sphereGeoB, coolMoonMat);
    moonEmitter.position.set(-14, 19, -6);
    envScene.add(moonEmitter);

    const floorDisk = new THREE.Mesh(floorGeo, dimBounceMat);
    floorDisk.rotation.x = -Math.PI / 2;
    floorDisk.position.y = -4.5;
    envScene.add(floorDisk);

    const rt = pmrem.fromScene(envScene, 0.028);
    renderer.setRenderTarget(null);

    skyGeo.dispose();
    skyMat.map.dispose();
    skyMat.dispose();
    sphereGeoA.dispose();
    sphereGeoB.dispose();
    floorGeo.dispose();
    warmLanternMat.dispose();
    coolMoonMat.dispose();
    dimBounceMat.dispose();
    pmrem.dispose();

    return rt.texture;
  }

  function createAllTextureSets(renderer) {
    const maxAniso = renderer && renderer.capabilities
      ? Math.min(8, Math.max(1, renderer.capabilities.getMaxAnisotropy()))
      : 4;

    return {
      mountainRock: generateMountainRockTextureSet(1024, maxAniso),
      grassEarth: generateGrassEarthTextureSet(1024, maxAniso),
      stoneMasonry: generateStoneMasonryTextureSet(512, maxAniso),
      waterRipple: generateWaterRippleTextureSet(512, maxAniso),
      blownGlass: generateBlownGlassTextureSet(512, maxAniso),
      goldMetal: generateGoldMetalTextureSet(512, maxAniso),
      forgedIron: generateForgedIronTextureSet(512, maxAniso),
      woodGrain: generateWoodGrainTextureSet(512, maxAniso),
      treeBark: generateTreeBarkTextureSet(512, maxAniso),
      wovenCloth: generateWovenClothTextureSet(512, maxAniso),
      foliageCanopy: generateFoliageCanopyTextureSet(512, maxAniso),
      moonSurface: generateMoonSurfaceTextureSet(512, maxAniso),
      starCrystal: generateStarCrystalTextureSet(512, maxAniso),
      contactAO: generateContactAOTexture(256, maxAniso),
      volumetricSpill: generateVolumetricSpillTexture(maxAniso),
      softMist: generateSoftMistTexture(maxAniso),
      skyGradient: generateSkyGradientTexture(1024, 512, maxAniso),
      envMap: renderer ? buildProceduralEnvironment(renderer) : null
    };
  }

  window.TunnelTextures = {
    createAllTextureSets,
    generateMountainRockTextureSet,
    generateGrassEarthTextureSet,
    generateStoneMasonryTextureSet,
    generateWaterRippleTextureSet,
    generateBlownGlassTextureSet,
    generateGoldMetalTextureSet,
    generateForgedIronTextureSet,
    generateWoodGrainTextureSet,
    generateTreeBarkTextureSet,
    generateWovenClothTextureSet,
    generateFoliageCanopyTextureSet,
    generateMoonSurfaceTextureSet,
    generateStarCrystalTextureSet,
    generateContactAOTexture,
    generateVolumetricSpillTexture,
    generateSoftMistTexture,
    generateSkyGradientTexture
  };
})();
