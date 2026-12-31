/**
 * procedural_textures.js
 * 実行時生成プロシージャルPBRテクスチャ群（全8素材カテゴリ＋接地AOデカール）
 * - 地面（鋳鉄チェッカー鋼板床）：1024×1024 (map, bumpMap, roughnessMap)
 * - 壁（煤けた工場レンガ・モルタル壁）：512×512 (map, bumpMap, roughnessMap)
 * - 木（重厚オーク木枠・作業台木材）：512×512 (map, bumpMap, roughnessMap)
 * - 金属・鋼（ヘアライン切削鋼材・背面スロット枠）：512×512 (map, bumpMap, roughnessMap)
 * - 金属・真鍮（鍛造真鍮・蒸気シリンダー）：512×512 (map, bumpMap, roughnessMap)
 * - 布・ゴム（キャンバス織りゴムベルト・把持パッド）：512×512 (map, bumpMap, roughnessMap)
 * - 成形樹脂・セラミック塊（一般化ブロック5色）：512×512 (map, bumpMap, roughnessMap)
 * - 水面・冷却油（床下ドレン冷却水面・強化ガラス結露）：512×512 (map, bumpMap, roughnessMap)
 * 文字・数字・記号は一切描画しない。
 */
(function (root, factory) {
  root.ProceduralTextures = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function hash2D(ix, iy, seed) {
    let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ (seed | 0);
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

  function clampByte(v) {
    return v < 0 ? 0 : v > 255 ? 255 : v | 0;
  }

  function makeCanvasTexture(canvas, isColor, repeatX, repeatY) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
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

  function allocateTripleCanvas(size) {
    const cMap = document.createElement('canvas');
    const cBump = document.createElement('canvas');
    const cRough = document.createElement('canvas');
    cMap.width = cBump.width = cRough.width = size;
    cMap.height = cBump.height = cRough.height = size;
    return {
      size: size,
      cMap: cMap,
      cBump: cBump,
      cRough: cRough,
      ctxMap: cMap.getContext('2d'),
      ctxBump: cBump.getContext('2d'),
      ctxRough: cRough.getContext('2d')
    };
  }

  function packTripleTextures(triple, repeatX, repeatY) {
    return {
      map: makeCanvasTexture(triple.cMap, true, repeatX, repeatY),
      bumpMap: makeCanvasTexture(triple.cBump, false, repeatX, repeatY),
      roughnessMap: makeCanvasTexture(triple.cRough, false, repeatX, repeatY)
    };
  }

  // 1. 地面（1024×1024）：鋳鉄チェッカー縞鋼板床（油染み・摩耗ハイライト・溶接目地）
  function createIronFloorTextures(size, repeatX, repeatY) {
    const s = size || 1024;
    const t = allocateTripleCanvas(s);
    const imgM = t.ctxMap.createImageData(s, s);
    const imgB = t.ctxBump.createImageData(s, s);
    const imgR = t.ctxRough.createImageData(s, s);
    const dM = imgM.data;
    const dB = imgB.data;
    const dR = imgR.data;

    for (let y = 0; y < s; y++) {
      const v = y / s;
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const idx = (y * s + x) * 4;

        const grime = fbmPeriodic(u, v, 6, 4, 101);
        const fine = valueNoisePeriodic(u * 64, v * 64, 64, 64, 202);

        // チェッカー縞鋼板ラグパターン（互い違いの斜め楕円突起）
        const cellU = (u * 16) % 1;
        const cellV = (v * 16) % 1;
        const parity = ((Math.floor(u * 16) + Math.floor(v * 16)) & 1) === 0;
        const du = cellU - 0.5;
        const dv = cellV - 0.5;
        const rotA = parity ? (du + dv) * 0.7071 : (du - dv) * 0.7071;
        const rotB = parity ? (du - dv) * 0.7071 : (du + dv) * 0.7071;
        const lugDist = (rotA * rotA) / 0.11 + (rotB * rotB) / 0.018;
        const lug = lugDist < 1.0 ? Math.sqrt(1.0 - lugDist) : 0.0;

        // 鋼板パネル溶接目地（4×4大判プレート）
        const plateEdge =
          Math.min((u * 4) % 1, 1 - ((u * 4) % 1), (v * 4) % 1, 1 - ((v * 4) % 1)) < 0.014
            ? 1
            : 0;

        const oilPatch = grime < 0.34 ? (0.34 - grime) * 2.2 : 0;
        const baseLum = 44 + grime * 26 + fine * 10 + lug * 36 - plateEdge * 22 - oilPatch * 18;

        dM[idx] = clampByte(baseLum * 0.96 + oilPatch * 10);
        dM[idx + 1] = clampByte(baseLum * 1.0);
        dM[idx + 2] = clampByte(baseLum * 1.07);
        dM[idx + 3] = 255;

        const bumpVal = clampByte(115 + lug * 125 - plateEdge * 85 + (fine - 0.5) * 20);
        dB[idx] = dB[idx + 1] = dB[idx + 2] = bumpVal;
        dB[idx + 3] = 255;

        const roughVal = clampByte(175 - lug * 75 - oilPatch * 90 + grime * 35);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = roughVal;
        dR[idx + 3] = 255;
      }
    }
    t.ctxMap.putImageData(imgM, 0, 0);
    t.ctxBump.putImageData(imgB, 0, 0);
    t.ctxRough.putImageData(imgR, 0, 0);
    return packTripleTextures(t, repeatX || 3, repeatY || 3);
  }

  // 2. 壁（512×512）：煤けた工場レンガ・モルタル内壁
  function createBrickWallTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const t = allocateTripleCanvas(s);
    const imgM = t.ctxMap.createImageData(s, s);
    const imgB = t.ctxBump.createImageData(s, s);
    const imgR = t.ctxRough.createImageData(s, s);
    const dM = imgM.data;
    const dB = imgB.data;
    const dR = imgR.data;

    const rows = 12;
    const cols = 6;
    for (let y = 0; y < s; y++) {
      const v = y / s;
      const rowF = v * rows;
      const rowIdx = Math.floor(rowF);
      const localV = rowF - rowIdx;
      const stagger = (rowIdx & 1) * 0.5;

      for (let x = 0; x < s; x++) {
        const u = x / s;
        const idx = (y * s + x) * 4;
        const colF = u * cols + stagger;
        const colIdx = Math.floor(colF) % cols;
        const localU = colF - Math.floor(colF);

        const n1 = fbmPeriodic(u, v, 8, 3, 303);
        const grain = valueNoisePeriodic(u * 48, v * 48, 48, 48, 404);
        const brickTone = hash2D(colIdx, rowIdx, 505);

        const mortar =
          localU < 0.045 || localU > 0.955 || localV < 0.08 || localV > 0.92;

        if (mortar) {
          const mLum = 46 + grain * 18 + n1 * 14;
          dM[idx] = clampByte(mLum * 0.98);
          dM[idx + 1] = clampByte(mLum * 0.95);
          dM[idx + 2] = clampByte(mLum * 0.9);
          dM[idx + 3] = 255;

          const bVal = clampByte(55 + grain * 30);
          dB[idx] = dB[idx + 1] = dB[idx + 2] = bVal;
          dB[idx + 3] = 255;

          dR[idx] = dR[idx + 1] = dR[idx + 2] = 232;
          dR[idx + 3] = 255;
        } else {
          const soot = (1 - n1) * 0.35;
          const rBase = (108 + brickTone * 44 + grain * 18) * (1 - soot);
          const gBase = (62 + brickTone * 24 + grain * 14) * (1 - soot);
          const bBase = (48 + brickTone * 18 + grain * 12) * (1 - soot);

          dM[idx] = clampByte(rBase);
          dM[idx + 1] = clampByte(gBase);
          dM[idx + 2] = clampByte(bBase);
          dM[idx + 3] = 255;

          const edgeBevel = Math.min(
            (localU - 0.045) * 14,
            (0.955 - localU) * 14,
            (localV - 0.08) * 9,
            (0.92 - localV) * 9,
            1
          );
          const bVal = clampByte(120 + edgeBevel * 75 + (grain - 0.5) * 38);
          dB[idx] = dB[idx + 1] = dB[idx + 2] = bVal;
          dB[idx + 3] = 255;

          const rVal = clampByte(188 + (grain - 0.5) * 40);
          dR[idx] = dR[idx + 1] = dR[idx + 2] = rVal;
          dR[idx + 3] = 255;
        }
      }
    }
    t.ctxMap.putImageData(imgM, 0, 0);
    t.ctxBump.putImageData(imgB, 0, 0);
    t.ctxRough.putImageData(imgR, 0, 0);
    return packTripleTextures(t, repeatX || 2, repeatY || 2);
  }

  // 3. 木（512×512）：重厚な作業台オーク材・緩衝木枠
  function createOakWoodTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const t = allocateTripleCanvas(s);
    const imgM = t.ctxMap.createImageData(s, s);
    const imgB = t.ctxBump.createImageData(s, s);
    const imgR = t.ctxRough.createImageData(s, s);
    const dM = imgM.data;
    const dB = imgB.data;
    const dR = imgR.data;

    for (let y = 0; y < s; y++) {
      const v = y / s;
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const idx = (y * s + x) * 4;

        const warp = fbmPeriodic(u, v, 4, 3, 606) * 0.25;
        const ringCoord = (v * 9.0 + warp * 5.5 + Math.sin(u * Math.PI * 2) * 0.22);
        const ring = 0.5 + 0.5 * Math.sin(ringCoord * Math.PI * 2);
        const fiber = valueNoisePeriodic(u * 96, v * 16, 96, 16, 707);
        const plankSeam = Math.min((v * 3) % 1, 1 - ((v * 3) % 1)) < 0.012 ? 1 : 0;

        const woodFactor = ring * 0.65 + fiber * 0.35;
        const r = 112 + woodFactor * 56 - plankSeam * 48;
        const g = 74 + woodFactor * 38 - plankSeam * 34;
        const b = 42 + woodFactor * 22 - plankSeam * 20;

        dM[idx] = clampByte(r);
        dM[idx + 1] = clampByte(g);
        dM[idx + 2] = clampByte(b);
        dM[idx + 3] = 255;

        const bVal = clampByte(130 + ring * 45 + (fiber - 0.5) * 45 - plankSeam * 90);
        dB[idx] = dB[idx + 1] = dB[idx + 2] = bVal;
        dB[idx + 3] = 255;

        const rVal = clampByte(142 + (1 - ring) * 52 + plankSeam * 40);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rVal;
        dR[idx + 3] = 255;
      }
    }
    t.ctxMap.putImageData(imgM, 0, 0);
    t.ctxBump.putImageData(imgB, 0, 0);
    t.ctxRough.putImageData(imgR, 0, 0);
    return packTripleTextures(t, repeatX || 1, repeatY || 1);
  }

  // 4. 金属・鋼（512×512）：ヘアライン切削鋼材・背面スロット枠・アーム骨格
  function createBrushedSteelTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const t = allocateTripleCanvas(s);
    const imgM = t.ctxMap.createImageData(s, s);
    const imgB = t.ctxBump.createImageData(s, s);
    const imgR = t.ctxRough.createImageData(s, s);
    const dM = imgM.data;
    const dB = imgB.data;
    const dR = imgR.data;

    for (let y = 0; y < s; y++) {
      const v = y / s;
      const streak = valueNoisePeriodic(0.5, v * 128, 4, 128, 808);
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const idx = (y * s + x) * 4;

        const brush = valueNoisePeriodic(u * 12, v * 128, 12, 128, 809);
        const patina = fbmPeriodic(u, v, 6, 3, 810);
        const lum = 112 + brush * 34 + streak * 16 + (patina - 0.5) * 28;

        dM[idx] = clampByte(lum * 0.95);
        dM[idx + 1] = clampByte(lum * 0.99);
        dM[idx + 2] = clampByte(lum * 1.06);
        dM[idx + 3] = 255;

        const bVal = clampByte(118 + (brush - 0.5) * 65 + (streak - 0.5) * 25);
        dB[idx] = dB[idx + 1] = dB[idx + 2] = bVal;
        dB[idx + 3] = 255;

        const rVal = clampByte(88 + (1 - patina) * 58 + (brush - 0.5) * 28);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rVal;
        dR[idx + 3] = 255;
      }
    }
    t.ctxMap.putImageData(imgM, 0, 0);
    t.ctxBump.putImageData(imgB, 0, 0);
    t.ctxRough.putImageData(imgR, 0, 0);
    return packTripleTextures(t, repeatX || 1, repeatY || 1);
  }

  // 5. 金属・真鍮（512×512）：鍛造真鍮・蒸気シリンダー・ホーン・完成槽枠
  function createAgedBrassTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const t = allocateTripleCanvas(s);
    const imgM = t.ctxMap.createImageData(s, s);
    const imgB = t.ctxBump.createImageData(s, s);
    const imgR = t.ctxRough.createImageData(s, s);
    const dM = imgM.data;
    const dB = imgB.data;
    const dR = imgR.data;

    for (let y = 0; y < s; y++) {
      const v = y / s;
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const idx = (y * s + x) * 4;

        const hammer = fbmPeriodic(u, v, 10, 3, 901);
        const polish = valueNoisePeriodic(u * 40, v * 40, 40, 40, 902);
        const verdigris = hammer < 0.27 ? (0.27 - hammer) * 2.5 : 0;

        const r = 178 + hammer * 48 + polish * 16 - verdigris * 75;
        const g = 136 + hammer * 40 + polish * 14 + verdigris * 12;
        const b = 62 + hammer * 24 + polish * 8 + verdigris * 35;

        dM[idx] = clampByte(r);
        dM[idx + 1] = clampByte(g);
        dM[idx + 2] = clampByte(b);
        dM[idx + 3] = 255;

        const bVal = clampByte(115 + hammer * 60 + (polish - 0.5) * 24);
        dB[idx] = dB[idx + 1] = dB[idx + 2] = bVal;
        dB[idx + 3] = 255;

        const rVal = clampByte(74 + (1 - hammer) * 54 + verdigris * 95);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rVal;
        dR[idx + 3] = 255;
      }
    }
    t.ctxMap.putImageData(imgM, 0, 0);
    t.ctxBump.putImageData(imgB, 0, 0);
    t.ctxRough.putImageData(imgR, 0, 0);
    return packTripleTextures(t, repeatX || 1, repeatY || 1);
  }

  // 6. 布・ゴム（512×512）：キャンバス織りゴムコンベアベルト・把持パッド
  function createCanvasRubberBeltTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const t = allocateTripleCanvas(s);
    const imgM = t.ctxMap.createImageData(s, s);
    const imgB = t.ctxBump.createImageData(s, s);
    const imgR = t.ctxRough.createImageData(s, s);
    const dM = imgM.data;
    const dB = imgB.data;
    const dR = imgR.data;

    for (let y = 0; y < s; y++) {
      const v = y / s;
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const idx = (y * s + x) * 4;

        // キャンバス布織り目（経糸・緯糸）
        const warp = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 64);
        const weft = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 64);
        const weave = (warp + weft) * 0.5;

        // V字滑り止めシェブロンリブ
        const chevronPhase = (u * 8 + Math.abs(v - 0.5) * 3.2) % 1;
        const rib = chevronPhase < 0.22 && v > 0.1 && v < 0.9 ? 1.0 : 0.0;
        const wear = fbmPeriodic(u, v, 6, 3, 1005);

        const base = 42 + weave * 18 + rib * 24 + wear * 16;
        dM[idx] = clampByte(base * 1.04);
        dM[idx + 1] = clampByte(base * 1.0);
        dM[idx + 2] = clampByte(base * 0.96);
        dM[idx + 3] = 255;

        const bVal = clampByte(95 + weave * 45 + rib * 105);
        dB[idx] = dB[idx + 1] = dB[idx + 2] = bVal;
        dB[idx + 3] = 255;

        const rVal = clampByte(205 - rib * 30 + (weave - 0.5) * 24);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rVal;
        dR[idx + 3] = 255;
      }
    }
    t.ctxMap.putImageData(imgM, 0, 0);
    t.ctxBump.putImageData(imgB, 0, 0);
    t.ctxRough.putImageData(imgR, 0, 0);
    return packTripleTextures(t, repeatX || 2, repeatY || 1);
  }

  // 7. 成形樹脂・セラミック塊（512×512）：主役のブロック塊5色それぞれの梨地＆モールド凹凸
  function createMoldedResinTextures(size, baseHex, seedOffset) {
    const s = size || 512;
    const t = allocateTripleCanvas(s);
    const imgM = t.ctxMap.createImageData(s, s);
    const imgB = t.ctxBump.createImageData(s, s);
    const imgR = t.ctxRough.createImageData(s, s);
    const dM = imgM.data;
    const dB = imgB.data;
    const dR = imgR.data;

    const baseR = (baseHex >> 16) & 255;
    const baseG = (baseHex >> 8) & 255;
    const baseB = baseHex & 255;
    const seed = 1200 + (seedOffset || 0) * 37;

    for (let y = 0; y < s; y++) {
      const v = y / s;
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const idx = (y * s + x) * 4;

        const stipple = valueNoisePeriodic(u * 80, v * 80, 80, 80, seed);
        const mottling = fbmPeriodic(u, v, 6, 3, seed + 11);

        // 内側モールドの段落ちパネル枠（工業ブロックらしい成形リブ）
        const borderDist = Math.min(u, 1 - u, v, 1 - v);
        const groove =
          borderDist > 0.11 && borderDist < 0.145 ? -1.0 : borderDist < 0.11 ? 0.35 : 0.0;

        const shade = 0.88 + mottling * 0.2 + stipple * 0.07 + groove * 0.08;
        dM[idx] = clampByte(baseR * shade);
        dM[idx + 1] = clampByte(baseG * shade);
        dM[idx + 2] = clampByte(baseB * shade);
        dM[idx + 3] = 255;

        const bVal = clampByte(132 + stipple * 34 + groove * 55 + (mottling - 0.5) * 20);
        dB[idx] = dB[idx + 1] = dB[idx + 2] = bVal;
        dB[idx + 3] = 255;

        const rVal = clampByte(96 + stipple * 44 + (1 - mottling) * 28);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rVal;
        dR[idx + 3] = 255;
      }
    }
    t.ctxMap.putImageData(imgM, 0, 0);
    t.ctxBump.putImageData(imgB, 0, 0);
    t.ctxRough.putImageData(imgR, 0, 0);
    return packTripleTextures(t, 1, 1);
  }

  // 8. 水面・冷却油（512×512）：床下ドレン溝の冷却オイル水面＆強化ガラス槽
  function createCoolantWaterTextures(size, repeatX, repeatY) {
    const s = size || 512;
    const t = allocateTripleCanvas(s);
    const imgM = t.ctxMap.createImageData(s, s);
    const imgB = t.ctxBump.createImageData(s, s);
    const imgR = t.ctxRough.createImageData(s, s);
    const dM = imgM.data;
    const dB = imgB.data;
    const dR = imgR.data;

    for (let y = 0; y < s; y++) {
      const v = y / s;
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const idx = (y * s + x) * 4;

        const w1 = Math.sin((u * 6 + v * 4) * Math.PI * 2);
        const w2 = Math.cos((u * 4 - v * 7) * Math.PI * 2);
        const fbm = fbmPeriodic(u, v, 8, 4, 1501);
        const ripple = 0.5 + 0.25 * w1 * w2 + (fbm - 0.5) * 0.5;

        dM[idx] = clampByte(24 + ripple * 34);
        dM[idx + 1] = clampByte(58 + ripple * 56);
        dM[idx + 2] = clampByte(72 + ripple * 68);
        dM[idx + 3] = 255;

        const bVal = clampByte(128 + ripple * 110 - 50);
        dB[idx] = dB[idx + 1] = dB[idx + 2] = bVal;
        dB[idx + 3] = 255;

        const rVal = clampByte(28 + (1 - ripple) * 38);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rVal;
        dR[idx + 3] = 255;
      }
    }
    t.ctxMap.putImageData(imgM, 0, 0);
    t.ctxBump.putImageData(imgB, 0, 0);
    t.ctxRough.putImageData(imgR, 0, 0);
    return packTripleTextures(t, repeatX || 3, repeatY || 1);
  }

  // 接地部用の接触影（AO相当の暗がりグラデーションデカール）テクスチャ
  function createContactShadowTexture(size) {
    const s = size || 256;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(s * 0.5, s * 0.5, s * 0.06, s * 0.5, s * 0.5, s * 0.5);
    g.addColorStop(0.0, 'rgba(8, 10, 14, 0.82)');
    g.addColorStop(0.52, 'rgba(8, 10, 14, 0.42)');
    g.addColorStop(1.0, 'rgba(8, 10, 14, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    return makeCanvasTexture(c, true, 1, 1);
  }

  return {
    createIronFloorTextures: createIronFloorTextures,
    createBrickWallTextures: createBrickWallTextures,
    createOakWoodTextures: createOakWoodTextures,
    createBrushedSteelTextures: createBrushedSteelTextures,
    createAgedBrassTextures: createAgedBrassTextures,
    createCanvasRubberBeltTextures: createCanvasRubberBeltTextures,
    createMoldedResinTextures: createMoldedResinTextures,
    createCoolantWaterTextures: createCoolantWaterTextures,
    createContactShadowTexture: createContactShadowTexture
  };
});
