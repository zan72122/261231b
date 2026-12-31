/* global THREE, window, document */
(function () {
  'use strict';

  /**
   * 高速・決定論的 2D 周期ノイズ＆プロシージャルPBRテクスチャ生成モジュール
   * 主要素材すべてに 512×512 以上（地面は 1024×1024）の map / bumpMap / roughnessMap を実行時生成する。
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
    const fx = u - Math.floor(u);
    const fy = v - Math.floor(v);
    const x0 = Math.floor(u) & LUT_MASK;
    const y0 = Math.floor(v) & LUT_MASK;
    const x1 = (x0 + 1) & LUT_MASK;
    const y1 = (y0 + 1) & LUT_MASK;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const n00 = baseNoise[y0 * LUT_SIZE + x0];
    const n10 = baseNoise[y0 * LUT_SIZE + x1];
    const n01 = baseNoise[y1 * LUT_SIZE + x0];
    const n11 = baseNoise[y1 * LUT_SIZE + x1];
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

  function clampByte(v) {
    return v < 0 ? 0 : v > 255 ? 255 : v | 0;
  }

  function makeCanvasTexture(size, writerFn, repeatX, repeatY, isSRGB) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    writerFn(img.data, size);
    ctx.putImageData(img, 0, 0);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    if (isSRGB && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  function buildPBRTriplet(size, repeatX, repeatY, pixelEval) {
    const colorBuf = new Uint8ClampedArray(size * size * 4);
    const bumpBuf = new Uint8ClampedArray(size * size * 4);
    const roughBuf = new Uint8ClampedArray(size * size * 4);
    const out = { r: 0, g: 0, b: 0, h: 128, rough: 180 };

    for (let y = 0; y < size; y++) {
      const ny = y / size;
      for (let x = 0; x < size; x++) {
        const nx = x / size;
        pixelEval(nx, ny, out);
        const idx = (y * size + x) * 4;
        colorBuf[idx] = clampByte(out.r);
        colorBuf[idx + 1] = clampByte(out.g);
        colorBuf[idx + 2] = clampByte(out.b);
        colorBuf[idx + 3] = 255;

        const bh = clampByte(out.h);
        bumpBuf[idx] = bh;
        bumpBuf[idx + 1] = bh;
        bumpBuf[idx + 2] = bh;
        bumpBuf[idx + 3] = 255;

        const rg = clampByte(out.rough);
        roughBuf[idx] = rg;
        roughBuf[idx + 1] = rg;
        roughBuf[idx + 2] = rg;
        roughBuf[idx + 3] = 255;
      }
    }

    const map = makeCanvasTexture(size, (dst) => dst.set(colorBuf), repeatX, repeatY, true);
    const bumpMap = makeCanvasTexture(size, (dst) => dst.set(bumpBuf), repeatX, repeatY, false);
    const roughnessMap = makeCanvasTexture(size, (dst) => dst.set(roughBuf), repeatX, repeatY, false);
    return { map, bumpMap, roughnessMap };
  }

  /**
   * 1. 地面テクスチャ（草・土・苔むした夜の広場：1024×1024）
   */
  function generateGrassEarthTextureSet(size) {
    return buildPBRTriplet(size || 1024, 5, 5, (u, v, out) => {
      const macro = fbm(u * 6, v * 6, 4);
      const blades = sampleNoise(u * 96, v * 38) * 0.6 + sampleNoise(u * 180, v * 72) * 0.4;
      const soilPatch = Math.max(0, (macro - 0.57) * 2.7);
      const clover = Math.max(0, (sampleNoise(u * 28 + 11, v * 28 + 7) - 0.62) * 2.4);

      const grassR = 26 + blades * 28 + clover * 18;
      const grassG = 68 + blades * 54 + macro * 26 + clover * 24;
      const grassB = 46 + blades * 26 + macro * 18;

      const dirtR = 78 + blades * 34;
      const dirtG = 56 + blades * 24;
      const dirtB = 40 + blades * 16;

      const mix = Math.min(1, soilPatch);
      out.r = grassR * (1 - mix) + dirtR * mix;
      out.g = grassG * (1 - mix) + dirtG * mix;
      out.b = grassB * (1 - mix) + dirtB * mix;
      out.h = 85 + blades * 115 - mix * 25;
      out.rough = 175 + mix * 45 - blades * 24;
    });
  }

  /**
   * 2. 石・レンガ組積テクスチャ（トンネル門の切り石アーチ：512×512）
   */
  function generateStoneMasonryTextureSet(size) {
    return buildPBRTriplet(size || 512, 2, 2, (u, v, out) => {
      const rows = 8;
      const cols = 4;
      const rowFloat = v * rows;
      const rowIdx = Math.floor(rowFloat);
      const rowFrac = rowFloat - rowIdx;
      const stagger = (rowIdx & 1) * 0.5;
      const colFloat = u * cols + stagger;
      const colIdx = Math.floor(colFloat);
      const colFrac = colFloat - colIdx;

      const edgeDist = Math.min(rowFrac, 1 - rowFrac, (colFrac) * 1.6, (1 - colFrac) * 1.6);
      const jitter = (fbm(u * 24, v * 24, 3) - 0.5) * 0.05;
      const mortar = (edgeDist + jitter) < 0.075 ? 1 : 0;

      const blockHash = sampleNoise(colIdx * 3.7 + 1.2, rowIdx * 5.1 + 2.4);
      const grain = fbm(u * 36 + blockHash * 5, v * 36, 4);
      const chisel = sampleNoise(u * 110, v * 95);

      if (mortar) {
        out.r = 56 + grain * 20;
        out.g = 58 + grain * 22;
        out.b = 68 + grain * 22;
        out.h = 38 + grain * 30;
        out.rough = 232;
      } else {
        const warmShift = (blockHash - 0.5) * 34;
        out.r = 128 + warmShift + grain * 42 + chisel * 14;
        out.g = 114 + warmShift * 0.7 + grain * 38 + chisel * 12;
        out.b = 104 + warmShift * 0.4 + grain * 34 + chisel * 10;
        out.h = 135 + grain * 75 + chisel * 30;
        out.rough = 152 + grain * 48;
      }
    });
  }

  /**
   * 3. 山肌・自然岩テクスチャ（山の斜面・岩塊：512×512）
   */
  function generateMountainRockTextureSet(size) {
    return buildPBRTriplet(size || 512, 3, 3, (u, v, out) => {
      const warp = fbm(u * 8, v * 8, 3) * 0.18;
      const strata = Math.sin((v + warp) * Math.PI * 12) * 0.5 + 0.5;
      const detail = fbm(u * 26, v * 26, 4);
      const mossMask = Math.max(0, Math.min(1, (fbm(u * 10 + 4, v * 10 + 9, 3) - 0.48) * 2.6));

      const rockR = 54 + strata * 34 + detail * 38;
      const rockG = 60 + strata * 34 + detail * 38;
      const rockB = 84 + strata * 32 + detail * 36;

      const mossR = 34 + detail * 28;
      const mossG = 86 + detail * 46;
      const mossB = 56 + detail * 24;

      out.r = rockR * (1 - mossMask) + mossR * mossMask;
      out.g = rockG * (1 - mossMask) + mossG * mossMask;
      out.b = rockB * (1 - mossMask) + mossB * mossMask;
      out.h = 70 + strata * 85 + detail * 75;
      out.rough = 168 + mossMask * 44 - strata * 22;
    });
  }

  /**
   * 4. 木目テクスチャ（飾り机・待機台・ランタン柱・トンネル梁：512×512）
   */
  function generateWoodGrainTextureSet(size) {
    return buildPBRTriplet(size || 512, 2, 2, (u, v, out) => {
      const knot = Math.exp(-((u - 0.35) * (u - 0.35) * 40 + (v - 0.55) * (v - 0.55) * 14)) * 0.25;
      const grainCoord = (u * 14 + fbm(u * 8, v * 3, 3) * 1.9 + knot * 4.5);
      const ring = Math.sin(grainCoord * Math.PI * 2) * 0.5 + 0.5;
      const fiber = sampleNoise(u * 140, v * 22);
      const plankGap = (Math.abs((u * 4) - Math.round(u * 4)) < 0.018) ? 1 : 0;

      if (plankGap) {
        out.r = 52;
        out.g = 32;
        out.b = 18;
        out.h = 35;
        out.rough = 225;
      } else {
        out.r = 122 + ring * 52 + fiber * 18;
        out.g = 76 + ring * 36 + fiber * 12;
        out.b = 42 + ring * 20 + fiber * 8;
        out.h = 110 + ring * 70 + fiber * 45;
        out.rough = 126 + (1 - ring) * 46;
      }
    });
  }

  /**
   * 5. 織布テクスチャ（テーブルクロス＆金の輪の待機クッション布：512×512）
   */
  function generateWovenClothTextureSet(size) {
    return buildPBRTriplet(size || 512, 3, 3, (u, v, out) => {
      const warpThread = Math.sin(u * Math.PI * 128) * 0.5 + 0.5;
      const weftThread = Math.sin(v * Math.PI * 128) * 0.5 + 0.5;
      const twill = ((Math.floor(u * 128) + Math.floor(v * 128)) & 1) ? warpThread : weftThread;
      const diamond = Math.abs(((u * 6) % 1) - 0.5) + Math.abs(((v * 6) % 1) - 0.5);
      const goldEmbroidery = (Math.abs(diamond - 0.48) < 0.045) ? 1 : 0;
      const fold = fbm(u * 6, v * 6, 3);

      if (goldEmbroidery) {
        out.r = 228 + twill * 24;
        out.g = 182 + twill * 22;
        out.b = 74 + twill * 16;
        out.h = 190 + twill * 55;
        out.rough = 105;
      } else {
        out.r = 126 + twill * 34 + fold * 26;
        out.g = 32 + twill * 16 + fold * 12;
        out.b = 62 + twill * 24 + fold * 18;
        out.h = 100 + twill * 85;
        out.rough = 196 + (1 - twill) * 34;
      }
    });
  }

  /**
   * 6. 彫金金属テクスチャ（金の輪・トンネル出口の金の輪飾り・真鍮金具：512×512）
   */
  function generateGoldMetalTextureSet(size) {
    return buildPBRTriplet(size || 512, 2, 2, (u, v, out) => {
      const brush = sampleNoise(u * 180, v * 26) * 0.65 + sampleNoise(u * 90, v * 14) * 0.35;
      const hammer = fbm(u * 22, v * 22, 3);
      const filigree = Math.sin(u * Math.PI * 16) * Math.sin(v * Math.PI * 16);
      const ridge = filigree > 0.72 ? 1 : 0;

      out.r = 226 + brush * 22 + ridge * 14;
      out.g = 176 + hammer * 28 + brush * 18 + ridge * 18;
      out.b = 58 + hammer * 22 + ridge * 20;
      out.h = 128 + hammer * 65 + brush * 30 + ridge * 42;
      out.rough = 44 + (1 - hammer) * 42 + brush * 22 - ridge * 16;
    });
  }

  /**
   * 7. 水面テクスチャ（山麓の夜の小川・星見池：512×512）
   */
  function generateWaterRippleTextureSet(size) {
    return buildPBRTriplet(size || 512, 3, 2, (u, v, out) => {
      const w1 = Math.sin((u * 10 + fbm(u * 8, v * 8, 3) * 1.4) * Math.PI * 2);
      const w2 = Math.cos((v * 12 + fbm(u * 9 + 5, v * 9 + 3, 3) * 1.4) * Math.PI * 2);
      const caustic = Math.pow(Math.max(0, (w1 + w2) * 0.25 + 0.5), 2.2);

      out.r = 18 + caustic * 54;
      out.g = 52 + caustic * 86;
      out.b = 98 + caustic * 96;
      out.h = 90 + caustic * 150;
      out.rough = 22 + (1 - caustic) * 32;
    });
  }

  /**
   * 8. 星結晶＆ガラス細工テクスチャ（3D星・ガラス瓶微細揺らぎ：512×512）
   */
  function generateStarCrystalTextureSet(size) {
    return buildPBRTriplet(size || 512, 2, 2, (u, v, out) => {
      const swirl = fbm(u * 12, v * 12, 4);
      const sparkle = Math.pow(sampleNoise(u * 64, v * 64), 3.0);
      out.r = 236 + swirl * 18 + sparkle * 18;
      out.g = 194 + swirl * 38 + sparkle * 36;
      out.b = 78 + swirl * 52 + sparkle * 88;
      out.h = 135 + swirl * 75 + sparkle * 45;
      out.rough = 48 + (1 - swirl) * 38 - sparkle * 26;
    });
  }

  /**
   * 9. 針葉樹葉テクスチャ（InstancedMesh の木々用：512×512）
   */
  function generateFoliageNeedleTextureSet(size) {
    return buildPBRTriplet(size || 512, 2, 2, (u, v, out) => {
      const needle = sampleNoise(u * 76, v * 110) * 0.6 + fbm(u * 18, v * 18, 3) * 0.4;
      out.r = 22 + needle * 32;
      out.g = 76 + needle * 68;
      out.b = 58 + needle * 38;
      out.h = 85 + needle * 135;
      out.rough = 148 + (1 - needle) * 52;
    });
  }

  /**
   * 接地部の接触影（AO相当の暗がり：MultiplyBlending 用不透明RGBグラデーション）
   */
  function generateContactAOTexture(size) {
    const s = size || 256;
    return makeCanvasTexture(s, (data, dim) => {
      for (let y = 0; y < dim; y++) {
        const dy = (y / (dim - 1)) * 2 - 1;
        for (let x = 0; x < dim; x++) {
          const dx = (x / (dim - 1)) * 2 - 1;
          const r = Math.min(1, Math.sqrt(dx * dx + dy * dy));
          const smooth = r * r * (3 - 2 * r);
          // 中心は濃く暗い接地影 (約0.26倍)、外周は完全な白 (1.0倍 = Multiplyで無影響)
          const mult = 0.26 + 0.74 * smooth;
          const c = clampByte(mult * 255);
          const idx = (y * dim + x) * 4;
          data[idx] = c;
          data[idx + 1] = c;
          data[idx + 2] = c;
          data[idx + 3] = 255;
        }
      }
    }, 1, 1, false);
  }

  /**
   * 夜空と薄明かりのグラデーション天球テクスチャ（1024×512）
   */
  function generateSkyGradientTexture(width, height) {
    const w = width || 1024;
    const h = height || 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#060c22');
    grad.addColorStop(0.28, '#0f1f4a');
    grad.addColorStop(0.54, '#1d3770');
    grad.addColorStop(0.74, '#2d4e86');
    grad.addColorStop(0.88, '#385888');
    grad.addColorStop(1.0, '#192a4e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 淡い天の川と星雲の彩り（白飛ばしを避けた飽和中間色）
    const nebula = ctx.createRadialGradient(w * 0.42, h * 0.34, 20, w * 0.42, h * 0.34, w * 0.44);
    nebula.addColorStop(0, 'rgba(92, 134, 214, 0.22)');
    nebula.addColorStop(0.55, 'rgba(64, 96, 175, 0.10)');
    nebula.addColorStop(1, 'rgba(16, 30, 68, 0)');
    ctx.fillStyle = nebula;
    ctx.fillRect(0, 0, w, h);

    // 微細な遠景星屑ドット
    for (let i = 0; i < 420; i++) {
      const sx = sampleNoise(i * 3.17, 1.9) * w;
      const sy = sampleNoise(i * 7.13, 5.3) * (h * 0.72);
      const rad = 0.6 + sampleNoise(i * 2.3, 9.1) * 1.35;
      const warm = sampleNoise(i * 4.7, 3.3) > 0.55;
      ctx.fillStyle = warm ? 'rgba(255, 232, 176, 0.78)' : 'rgba(202, 224, 255, 0.72)';
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    if (THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * PMREMGenerator による実行時 IBL 環境反射マップ（金属・水面・ガラス瓶の立体反射用）
   */
  function buildProceduralEnvironment(renderer) {
    if (!THREE.PMREMGenerator) return null;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileCubemapShader();

    const envScene = new THREE.Scene();
    const skyGeo = new THREE.SphereGeometry(20, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({
      map: generateSkyGradientTexture(512, 256),
      side: THREE.BackSide
    });
    envScene.add(new THREE.Mesh(skyGeo, skyMat));

    // ランタンと金色の地面照り返し光源パネル
    const warmBounceMat = new THREE.MeshBasicMaterial({ color: 0xffb84d });
    const coolMoonMat = new THREE.MeshBasicMaterial({ color: 0x9fc4ff });
    const groundBounceMat = new THREE.MeshBasicMaterial({ color: 0x1e3b38 });

    const lamp1 = new THREE.Mesh(new THREE.SphereGeometry(2.2, 12, 12), warmBounceMat);
    lamp1.position.set(8, 3, 7);
    envScene.add(lamp1);

    const lamp2 = new THREE.Mesh(new THREE.SphereGeometry(1.9, 12, 12), warmBounceMat);
    lamp2.position.set(-8, 2.5, 6);
    envScene.add(lamp2);

    const moon = new THREE.Mesh(new THREE.SphereGeometry(3.2, 12, 12), coolMoonMat);
    moon.position.set(-9, 12, -6);
    envScene.add(moon);

    const floorDisk = new THREE.Mesh(new THREE.CircleGeometry(18, 24), groundBounceMat);
    floorDisk.rotation.x = -Math.PI / 2;
    floorDisk.position.y = -4;
    envScene.add(floorDisk);

    const rt = pmrem.fromScene(envScene, 0.035);
    renderer.setRenderTarget(null);

    skyGeo.dispose();
    skyMat.map.dispose();
    skyMat.dispose();
    warmBounceMat.dispose();
    coolMoonMat.dispose();
    groundBounceMat.dispose();
    pmrem.dispose();

    return rt.texture;
  }

  function createAllTextureSets(renderer) {
    return {
      grassEarth: generateGrassEarthTextureSet(1024),
      stoneMasonry: generateStoneMasonryTextureSet(512),
      mountainRock: generateMountainRockTextureSet(512),
      woodGrain: generateWoodGrainTextureSet(512),
      wovenCloth: generateWovenClothTextureSet(512),
      goldMetal: generateGoldMetalTextureSet(512),
      waterRipple: generateWaterRippleTextureSet(512),
      starCrystal: generateStarCrystalTextureSet(512),
      foliageNeedle: generateFoliageNeedleTextureSet(512),
      contactAO: generateContactAOTexture(256),
      skyGradient: generateSkyGradientTexture(1024, 512),
      envMap: renderer ? buildProceduralEnvironment(renderer) : null
    };
  }

  window.TunnelTextures = {
    createAllTextureSets,
    generateGrassEarthTextureSet,
    generateStoneMasonryTextureSet,
    generateMountainRockTextureSet,
    generateWoodGrainTextureSet,
    generateWovenClothTextureSet,
    generateGoldMetalTextureSet,
    generateWaterRippleTextureSet,
    generateStarCrystalTextureSet,
    generateFoliageNeedleTextureSet,
    generateContactAOTexture,
    generateSkyGradientTexture
  };
})();
