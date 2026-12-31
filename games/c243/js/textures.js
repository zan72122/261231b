(function (global) {
  'use strict';

  const MOTIF_LIST = [
    'mikan', 'ichigo', 'crown',
    'ringo', 'daruma',
    'tai', 'taiko',
    'cake', 'suzu',
    'melon', 'pudding',
    'ebi', 'budo',
    'kasa', 'sensu'
  ];

  // Fast 32-bit integer hash & periodic 256x256 FBM LUT for <250ms procedural PBR synthesis
  function hash2D(ix, iy, seed) {
    let h = Math.imul(ix & 255, 374761393) ^ Math.imul(iy & 255, 668265263) ^ Math.imul(seed | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  function buildPeriodicNoiseLUT(seed) {
    const N = 256;
    const base = new Float32Array(N * N);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        base[y * N + x] = hash2D(x, y, seed);
      }
    }
    const sampleSmooth = (fx, fy, period) => {
      const x0 = Math.floor(fx) & (period - 1);
      const y0 = Math.floor(fy) & (period - 1);
      const x1 = (x0 + 1) & (period - 1);
      const y1 = (y0 + 1) & (period - 1);
      const tx = fx - Math.floor(fx);
      const ty = fy - Math.floor(fy);
      const sx = tx * tx * (3 - 2 * tx);
      const sy = ty * ty * (3 - 2 * ty);
      const step = 256 / period;
      const v00 = base[(y0 * step) * N + (x0 * step)];
      const v10 = base[(y0 * step) * N + (x1 * step)];
      const v01 = base[(y1 * step) * N + (x0 * step)];
      const v11 = base[(y1 * step) * N + (x1 * step)];
      const a = v00 + (v10 - v00) * sx;
      const b = v01 + (v11 - v01) * sx;
      return a + (b - a) * sy;
    };

    const fbm = new Float32Array(N * N);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const u = x / N;
        const v = y / N;
        const n =
          sampleSmooth(u * 8, v * 8, 8) * 0.50 +
          sampleSmooth(u * 16, v * 16, 16) * 0.27 +
          sampleSmooth(u * 32, v * 32, 32) * 0.15 +
          sampleSmooth(u * 64, v * 64, 64) * 0.08;
        fbm[y * N + x] = n;
      }
    }
    return { base, fbm };
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function toThreeTexture(canvas, isSRGB, repeatX, repeatY) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    if (isSRGB && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  function buildNormalAndRoughnessFromHeight(w, h, heightBuf, roughBuf, normalStrength, repX, repY) {
    const normCanvas = makeCanvas(w, h);
    const roughCanvas = makeCanvas(w, h);
    const nCtx = normCanvas.getContext('2d');
    const rCtx = roughCanvas.getContext('2d');
    const nImg = nCtx.createImageData(w, h);
    const rImg = rCtx.createImageData(w, h);
    const nd = nImg.data;
    const rd = rImg.data;
    const maskX = w - 1;
    const maskY = h - 1;

    for (let y = 0; y < h; y++) {
      const ym = ((y - 1) & maskY) * w;
      const yc = y * w;
      const yp = ((y + 1) & maskY) * w;
      for (let x = 0; x < w; x++) {
        const xm = (x - 1) & maskX;
        const xp = (x + 1) & maskX;
        const tl = heightBuf[ym + xm];
        const tc = heightBuf[ym + x];
        const tr = heightBuf[ym + xp];
        const ml = heightBuf[yc + xm];
        const mr = heightBuf[yc + xp];
        const bl = heightBuf[yp + xm];
        const bc = heightBuf[yp + x];
        const br = heightBuf[yp + xp];

        const dx = ((tr + 2 * mr + br) - (tl + 2 * ml + bl)) * normalStrength;
        const dy = ((bl + 2 * bc + br) - (tl + 2 * tc + tr)) * normalStrength;
        const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + 1.0);
        const nx = -dx * invLen;
        const ny = -dy * invLen;
        const nz = invLen;

        const idx = (yc + x) * 4;
        nd[idx] = Math.max(0, Math.min(255, ((nx * 0.5 + 0.5) * 255) | 0));
        nd[idx + 1] = Math.max(0, Math.min(255, ((ny * 0.5 + 0.5) * 255) | 0));
        nd[idx + 2] = Math.max(0, Math.min(255, ((nz * 0.5 + 0.5) * 255) | 0));
        nd[idx + 3] = 255;

        const rv = Math.max(15, Math.min(255, (roughBuf[yc + x] * 255) | 0));
        rd[idx] = rv;
        rd[idx + 1] = rv;
        rd[idx + 2] = rv;
        rd[idx + 3] = 255;
      }
    }
    nCtx.putImageData(nImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    return {
      normalMap: toThreeTexture(normCanvas, false, repX, repY),
      roughnessMap: toThreeTexture(roughCanvas, false, repX, repY),
      bumpCanvas: normCanvas
    };
  }

  // 1. 畳・檜縁フロア (1024x1024 Ground Texture)
  function generateTatamiFloor(lut, repX, repY) {
    const W = 1024, H = 1024;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const img = ctx.createImageData(W, H);
    const cd = img.data;
    const heightBuf = new Float32Array(W * H);
    const roughBuf = new Float32Array(W * H);

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        const p = idx * 4;
        const n1 = lut.fbm[((y >> 1) & 255) * 256 + ((x >> 1) & 255)];
        const n2 = lut.base[(y & 255) * 256 + (x & 255)];

        // 2x2 alternating tatami mats with crimson-gold brocade borders (heri)
        const cellX = x & 511;
        const cellY = y & 511;
        const matParity = ((x >> 9) ^ (y >> 9)) & 1;
        const borderDist = Math.min(cellX, 511 - cellX, cellY, 511 - cellY);
        const isHeri = matParity === 0
          ? (cellY < 22 || cellY > 489)
          : (cellX < 22 || cellX > 489);
        const isSeam = borderDist < 3;

        if (isSeam) {
          cd[p] = 42; cd[p + 1] = 30; cd[p + 2] = 18; cd[p + 3] = 255;
          heightBuf[idx] = 0.08;
          roughBuf[idx] = 0.92;
        } else if (isHeri) {
          const diamond = ((Math.abs(((x & 15) - 8)) + Math.abs(((y & 15) - 8))) < 5) ? 1 : 0;
          cd[p] = diamond ? 208 : 132;
          cd[p + 1] = diamond ? 158 : 28;
          cd[p + 2] = diamond ? 58 : 34;
          cd[p + 3] = 255;
          heightBuf[idx] = 0.56 + diamond * 0.14 + n2 * 0.05;
          roughBuf[idx] = diamond ? 0.45 : 0.72;
        } else {
          // Woven igusa reed direction alternates with mat parity
          const reedCoord = matParity === 0 ? y : x;
          const crossCoord = matParity === 0 ? x : y;
          const reedWave = 0.5 + 0.5 * Math.sin(reedCoord * 0.78);
          const stitch = ((crossCoord & 31) < 2) ? -0.12 : 0.0;
          const straw = 0.72 + n1 * 0.24 + (n2 - 0.5) * 0.06;
          const r = Math.min(255, (148 * straw + reedWave * 18) | 0);
          const g = Math.min(255, (143 * straw + reedWave * 16) | 0);
          const b = Math.min(255, (82 * straw + reedWave * 9) | 0);
          cd[p] = r; cd[p + 1] = g; cd[p + 2] = b; cd[p + 3] = 255;
          heightBuf[idx] = 0.45 + reedWave * 0.26 + stitch + n1 * 0.08;
          roughBuf[idx] = 0.64 + (1 - reedWave) * 0.18;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 2.2, repX, repY);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 2. 檜・欅の木目 (512x512 Wood Grain Texture)
  function generateHinokiWood(lut, repX, repY, darkTone) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const img = ctx.createImageData(W, H);
    const cd = img.data;
    const heightBuf = new Float32Array(W * H);
    const roughBuf = new Float32Array(W * H);

    const baseR = darkTone ? 108 : 168;
    const baseG = darkTone ? 60 : 104;
    const baseB = darkTone ? 30 : 54;

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        const p = idx * 4;
        const fbm = lut.fbm[(y & 255) * 256 + ((x >> 1) & 255)];
        const fine = lut.base[(y & 255) * 256 + (x & 255)];
        const ringVal = (y / 26.0) + fbm * 4.2 + Math.sin(x * 0.025) * 0.8;
        const grain = 0.5 + 0.5 * Math.sin(ringVal * Math.PI * 2.0);
        const pore = fine < 0.08 ? -0.14 : 0.0;
        const plankSeam = ((y & 127) < 2) ? 0.58 : 1.0;

        const shade = (0.74 + grain * 0.30 + pore * 0.4) * plankSeam;
        cd[p] = Math.max(0, Math.min(255, (baseR * shade) | 0));
        cd[p + 1] = Math.max(0, Math.min(255, (baseG * shade) | 0));
        cd[p + 2] = Math.max(0, Math.min(255, (baseB * shade) | 0));
        cd[p + 3] = 255;

        heightBuf[idx] = (0.5 + grain * 0.22 + pore) * plankSeam;
        roughBuf[idx] = darkTone ? (0.36 + (1 - grain) * 0.18) : (0.44 + (1 - grain) * 0.22);
      }
    }
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.85, repX, repY);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 3. 宴会金襴・緋毛氈の布地 (512x512 Banquet Brocade Cloth)
  function generateBanquetBrocade(lut, repX, repY) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const img = ctx.createImageData(W, H);
    const cd = img.data;
    const heightBuf = new Float32Array(W * H);
    const roughBuf = new Float32Array(W * H);

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        const p = idx * 4;
        const fbm = lut.fbm[(y & 255) * 256 + (x & 255)];
        const weave = (((x >> 1) ^ (y >> 1)) & 1) ? 0.08 : -0.08;
        const dx = Math.abs((x & 31) - 16);
        const dy = Math.abs((y & 31) - 16);
        const goldThread = (Math.abs(dx + dy - 16) <= 1 || (dx <= 3 && dy <= 3)) ? 1 : 0;

        if (goldThread) {
          const gShade = 0.85 + fbm * 0.22 + weave;
          cd[p] = Math.min(255, (226 * gShade) | 0);
          cd[p + 1] = Math.min(255, (176 * gShade) | 0);
          cd[p + 2] = Math.min(255, (68 * gShade) | 0);
          cd[p + 3] = 255;
          heightBuf[idx] = 0.72 + weave;
          roughBuf[idx] = 0.36;
        } else {
          const cShade = 0.78 + fbm * 0.28 + weave * 0.6;
          cd[p] = Math.min(255, (172 * cShade) | 0);
          cd[p + 1] = Math.min(255, (30 * cShade) | 0);
          cd[p + 2] = Math.min(255, (40 * cShade) | 0);
          cd[p + 3] = 255;
          heightBuf[idx] = 0.46 + weave + fbm * 0.1;
          roughBuf[idx] = 0.78 + weave * 0.1;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 2.0, repX, repY);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 4. ヘアライン真鍮・鋼鉄金属 (512x512 Brushed Metal Texture)
  function generateBrushedMetal(lut, repX, repY, mode) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const img = ctx.createImageData(W, H);
    const cd = img.data;
    const heightBuf = new Float32Array(W * H);
    const roughBuf = new Float32Array(W * H);

    let r0 = 224, g0 = 178, b0 = 78; // brass
    if (mode === 'steel') {
      r0 = 212; g0 = 220; b0 = 230;
    } else if (mode === 'red_metal') {
      r0 = 216; g0 = 42; b0 = 46;
    }

    for (let y = 0; y < H; y++) {
      const rowStreak = lut.base[(y & 255) * 256 + ((y * 7) & 255)];
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        const p = idx * 4;
        const aniso = lut.fbm[(y & 255) * 256 + ((x >> 3) & 255)];
        const micro = lut.base[(y & 255) * 256 + (x & 255)];
        const brush = 0.80 + rowStreak * 0.16 + aniso * 0.14 + (micro - 0.5) * 0.05;

        cd[p] = Math.max(0, Math.min(255, (r0 * brush) | 0));
        cd[p + 1] = Math.max(0, Math.min(255, (g0 * brush) | 0));
        cd[p + 2] = Math.max(0, Math.min(255, (b0 * brush) | 0));
        cd[p + 3] = 255;

        heightBuf[idx] = 0.5 + rowStreak * 0.22 + aniso * 0.12;
        roughBuf[idx] = mode === 'red_metal'
          ? (0.28 + (1 - aniso) * 0.14)
          : (0.22 + (1 - rowStreak) * 0.18);
      }
    }
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.5, repX, repY);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 5. 漆喰壁・御影石・雪庭地面 (512x512 / 1024x1024 Plaster & Granite Stone)
  function generateStonePlaster(lut, size, repX, repY, variant) {
    const W = size, H = size;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const img = ctx.createImageData(W, H);
    const cd = img.data;
    const heightBuf = new Float32Array(W * H);
    const roughBuf = new Float32Array(W * H);

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        const p = idx * 4;
        const fbm = lut.fbm[(y & 255) * 256 + (x & 255)];
        const fine = lut.base[(y & 255) * 256 + (x & 255)];

        if (variant === 'plaster') {
          const trowel = 0.86 + fbm * 0.16 + (fine - 0.5) * 0.04;
          cd[p] = Math.min(255, (232 * trowel) | 0);
          cd[p + 1] = Math.min(255, (214 * trowel) | 0);
          cd[p + 2] = Math.min(255, (182 * trowel) | 0);
          cd[p + 3] = 255;
          heightBuf[idx] = 0.5 + fbm * 0.24 + fine * 0.05;
          roughBuf[idx] = 0.82 + (1 - fbm) * 0.12;
        } else if (variant === 'snow_garden') {
          // Evening blue-tinted snow & moss garden floor (1024x1024)
          const snow = 0.72 + fbm * 0.28 + (fine - 0.5) * 0.06;
          cd[p] = Math.min(255, (175 * snow) | 0);
          cd[p + 1] = Math.min(255, (188 * snow) | 0);
          cd[p + 2] = Math.min(255, (216 * snow) | 0);
          cd[p + 3] = 255;
          heightBuf[idx] = 0.45 + fbm * 0.35 + fine * 0.08;
          roughBuf[idx] = 0.68 + (1 - fbm) * 0.2;
        } else {
          // Granite stone
          const speck = fine > 0.82 ? 1.18 : (fine < 0.18 ? 0.74 : 1.0);
          const shade = (0.68 + fbm * 0.32) * speck;
          cd[p] = Math.min(255, (128 * shade) | 0);
          cd[p + 1] = Math.min(255, (130 * shade) | 0);
          cd[p + 2] = Math.min(255, (138 * shade) | 0);
          cd[p + 3] = 255;
          heightBuf[idx] = 0.4 + fbm * 0.38 + (speck - 1.0) * 0.2;
          roughBuf[idx] = 0.74 + (1 - fbm) * 0.18;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 2.1, repX, repY);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 6. 庭園の池の水面 (512x512 Rippling Pond Water)
  function generatePondWater(lut, repX, repY) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const img = ctx.createImageData(W, H);
    const cd = img.data;
    const heightBuf = new Float32Array(W * H);
    const roughBuf = new Float32Array(W * H);

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        const p = idx * 4;
        const u = (x / W) * Math.PI * 2;
        const v = (y / H) * Math.PI * 2;
        const fbm = lut.fbm[(y & 255) * 256 + (x & 255)];
        const wave =
          Math.sin(u * 4 + v * 2 + fbm * 4.0) * 0.35 +
          Math.cos(u * 3 - v * 5 + fbm * 3.0) * 0.35 +
          fbm * 0.3;
        const normWave = 0.5 + wave * 0.35;

        cd[p] = Math.max(10, Math.min(255, (24 + normWave * 28) | 0));
        cd[p + 1] = Math.max(20, Math.min(255, (56 + normWave * 46) | 0));
        cd[p + 2] = Math.max(35, Math.min(255, (84 + normWave * 58) | 0));
        cd[p + 3] = 255;

        heightBuf[idx] = normWave;
        roughBuf[idx] = 0.10 + (1 - normWave) * 0.08;
      }
    }
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 2.6, repX, repY);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 7. 和紙・提灯シェード (512x512 Handmade Washi Paper with Bump & Roughness)
  function generateWashiPaper(lut, repX, repY) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const bumpCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bCtx = bumpCanvas.getContext('2d');

    ctx.fillStyle = '#f3e5c7';
    ctx.fillRect(0, 0, W, H);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, W, H);

    // Organic kozo plant fibers
    for (let i = 0; i < 650; i++) {
      const fx = hash2D(i, 11, 77) * W;
      const fy = hash2D(i, 23, 77) * H;
      const ang = hash2D(i, 37, 77) * Math.PI * 2;
      const len = 14 + hash2D(i, 53, 77) * 28;
      const cx = fx + Math.cos(ang + 0.5) * len * 0.5;
      const cy = fy + Math.sin(ang + 0.5) * len * 0.5;
      const ex = fx + Math.cos(ang) * len;
      const ey = fy + Math.sin(ang) * len;

      ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,248,232,0.45)' : 'rgba(198,172,130,0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.quadraticCurveTo(cx, cy, ex, ey);
      ctx.stroke();

      bCtx.strokeStyle = 'rgba(220,220,220,0.38)';
      bCtx.lineWidth = 1.4;
      bCtx.beginPath();
      bCtx.moveTo(fx, fy);
      bCtx.quadraticCurveTo(cx, cy, ex, ey);
      bCtx.stroke();
    }

    const roughCanvas = makeCanvas(W, H);
    const rCtx = roughCanvas.getContext('2d');
    const rImg = rCtx.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      const f = lut.fbm[((i >> 9) & 255) * 256 + (i & 255)];
      const rv = (175 + f * 55) | 0;
      rImg.data[i * 4] = rv;
      rImg.data[i * 4 + 1] = rv;
      rImg.data[i * 4 + 2] = rv;
      rImg.data[i * 4 + 3] = 255;
    }
    rCtx.putImageData(rImg, 0, 0);

    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      bumpMap: toThreeTexture(bumpCanvas, false, repX, repY),
      roughnessMap: toThreeTexture(roughCanvas, false, repX, repY)
    };
  }

  // 8. 衣服・肌・松葉・紙吹雪用の微細織り目＆有機質感 (512x512 Neutral Tinted Weave/Clay)
  function generateOrganicWeave(lut, repX, repY) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const img = ctx.createImageData(W, H);
    const cd = img.data;
    const heightBuf = new Float32Array(W * H);
    const roughBuf = new Float32Array(W * H);

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        const p = idx * 4;
        const fbm = lut.fbm[(y & 255) * 256 + (x & 255)];
        const thread = (((x >> 1) + (y >> 1)) & 1) ? 0.04 : -0.04;
        const val = Math.max(180, Math.min(255, ((0.88 + fbm * 0.12 + thread) * 255) | 0));
        cd[p] = val; cd[p + 1] = val; cd[p + 2] = val; cd[p + 3] = 255;
        heightBuf[idx] = 0.5 + fbm * 0.2 + thread * 1.4;
        roughBuf[idx] = 0.55 + (1 - fbm) * 0.25;
      }
    }
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.4, repX, repY);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 9. 陶器・漆塗り微細法線＆粗さマップ共有生成 (512x512 Ceramic Base Maps)
  function generateCeramicMicroMaps(lut) {
    const W = 512, H = 512;
    const heightBuf = new Float32Array(W * H);
    const roughBuf = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        const fbm = lut.fbm[(y & 255) * 256 + (x & 255)];
        heightBuf[idx] = 0.5 + fbm * 0.14;
        roughBuf[idx] = 0.18 + (1 - fbm) * 0.14;
      }
    }
    return buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 0.95, 1, 1);
  }

  // Pure pictorial illustration painter (ZERO text, ZERO digits, ZERO symbols!)
  function paintMotifIllustration(ctx, motifId, r) {
    ctx.save();
    switch (motifId) {
      case 'mikan': {
        ctx.fillStyle = '#ff8c1a';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.08, r * 0.72, r * 0.60, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffb347';
        ctx.beginPath();
        ctx.ellipse(-r * 0.22, -r * 0.10, r * 0.22, r * 0.14, -0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2d9c3c';
        ctx.beginPath();
        ctx.ellipse(r * 0.18, -r * 0.52, r * 0.28, r * 0.13, -0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, -r * 0.46, r * 0.10, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'ichigo': {
        ctx.fillStyle = '#e8253e';
        ctx.beginPath();
        ctx.moveTo(0, r * 0.74);
        ctx.bezierCurveTo(-r * 0.78, r * 0.26, -r * 0.72, -r * 0.46, 0, -r * 0.36);
        ctx.bezierCurveTo(r * 0.72, -r * 0.46, r * 0.78, r * 0.26, 0, r * 0.74);
        ctx.fill();
        ctx.fillStyle = '#ffd859';
        const seeds = [[-0.26, -0.05], [0.26, -0.05], [0, 0.12], [-0.22, 0.30], [0.22, 0.30], [0, 0.48]];
        for (let i = 0; i < seeds.length; i++) {
          ctx.beginPath();
          ctx.ellipse(seeds[i][0] * r, seeds[i][1] * r, r * 0.055, r * 0.085, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#2da442';
        for (let k = -2; k <= 2; k++) {
          ctx.beginPath();
          ctx.ellipse(k * r * 0.16, -r * 0.44, r * 0.15, r * 0.22, k * 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'crown': {
        ctx.fillStyle = '#f7b519';
        ctx.beginPath();
        ctx.moveTo(-r * 0.70, r * 0.46);
        ctx.lineTo(-r * 0.78, -r * 0.34);
        ctx.lineTo(-r * 0.34, r * 0.06);
        ctx.lineTo(0, -r * 0.58);
        ctx.lineTo(r * 0.34, r * 0.06);
        ctx.lineTo(r * 0.78, -r * 0.34);
        ctx.lineTo(r * 0.70, r * 0.46);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffd95e';
        ctx.fillRect(-r * 0.68, r * 0.30, r * 1.36, r * 0.18);
        const tips = [[-0.78, -0.38], [0, -0.62], [0.78, -0.38]];
        for (let i = 0; i < tips.length; i++) {
          ctx.fillStyle = '#ffdf6b';
          ctx.beginPath();
          ctx.arc(tips[i][0] * r, tips[i][1] * r, r * 0.12, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#e6223b';
        ctx.beginPath();
        ctx.arc(0, r * 0.16, r * 0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2579e8';
        ctx.beginPath();
        ctx.arc(-r * 0.40, r * 0.18, r * 0.10, 0, Math.PI * 2);
        ctx.arc(r * 0.40, r * 0.18, r * 0.10, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'ringo': {
        ctx.fillStyle = '#e02430';
        ctx.beginPath();
        ctx.arc(-r * 0.22, r * 0.10, r * 0.50, 0, Math.PI * 2);
        ctx.arc(r * 0.22, r * 0.10, r * 0.50, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff7b82';
        ctx.beginPath();
        ctx.ellipse(-r * 0.34, -r * 0.08, r * 0.14, r * 0.22, -0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#6e3b19';
        ctx.fillRect(-r * 0.05, -r * 0.66, r * 0.10, r * 0.34);
        ctx.fillStyle = '#33a642';
        ctx.beginPath();
        ctx.ellipse(r * 0.24, -r * 0.52, r * 0.26, r * 0.13, -0.35, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'daruma': {
        // Comical round Daruma doll with cute round eyes & gold belly bands (ZERO kanji/text)
        ctx.fillStyle = '#d9232a';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.05, r * 0.68, r * 0.74, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fce6c5';
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.14, r * 0.48, r * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1d1818';
        ctx.beginPath();
        ctx.arc(-r * 0.19, -r * 0.14, r * 0.11, 0, Math.PI * 2);
        ctx.arc(r * 0.19, -r * 0.14, r * 0.11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-r * 0.22, -r * 0.18, r * 0.04, 0, Math.PI * 2);
        ctx.arc(r * 0.16, -r * 0.18, r * 0.04, 0, Math.PI * 2);
        ctx.fill();
        // Cute arched eyebrows & golden belly bands
        ctx.fillStyle = '#f2b830';
        for (let b = 0; b < 3; b++) {
          ctx.beginPath();
          ctx.ellipse(0, r * (0.30 + b * 0.14), r * (0.36 - b * 0.07), r * 0.045, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'tai': {
        // Festive red sea bream fish
        ctx.fillStyle = '#f03e3e';
        ctx.beginPath();
        ctx.moveTo(r * 0.42, 0);
        ctx.lineTo(r * 0.78, -r * 0.36);
        ctx.lineTo(r * 0.68, 0);
        ctx.lineTo(r * 0.78, r * 0.36);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(-r * 0.08, 0, r * 0.62, r * 0.44, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff928b';
        ctx.beginPath();
        ctx.ellipse(-r * 0.06, r * 0.14, r * 0.42, r * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1b1b1b';
        ctx.beginPath();
        ctx.arc(-r * 0.38, -r * 0.10, r * 0.09, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-r * 0.40, -r * 0.13, r * 0.035, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'taiko': {
        // Festival Taiko drum
        ctx.fillStyle = '#9e3219';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.10, r * 0.66, r * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f7ebd2';
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.08, r * 0.58, r * 0.38, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#261e1b';
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r * 0.52, -r * 0.08 + Math.sin(a) * r * 0.33, r * 0.04, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'cake': {
        // Strawberry shortcake slice
        ctx.fillStyle = '#f4c56a';
        ctx.beginPath();
        ctx.rect(-r * 0.60, -r * 0.08, r * 1.20, r * 0.62);
        ctx.fill();
        ctx.fillStyle = '#fff9f2';
        ctx.fillRect(-r * 0.62, -r * 0.16, r * 1.24, r * 0.22);
        ctx.fillRect(-r * 0.60, r * 0.18, r * 1.20, r * 0.14);
        ctx.beginPath();
        ctx.moveTo(-r * 0.62, -r * 0.16);
        ctx.lineTo(r * 0.15, -r * 0.44);
        ctx.lineTo(r * 0.62, -r * 0.16);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#e62238';
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.46, r * 0.20, r * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'suzu': {
        // Golden festival bell
        ctx.fillStyle = '#e03131';
        ctx.beginPath();
        ctx.arc(0, r * 0.56, r * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f2b71d';
        ctx.beginPath();
        ctx.arc(0, -r * 0.02, r * 0.60, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffd966';
        ctx.fillRect(-r * 0.64, -r * 0.10, r * 1.28, r * 0.16);
        ctx.fillStyle = '#3b240b';
        ctx.beginPath();
        ctx.arc(0, r * 0.26, r * 0.13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(-r * 0.05, r * 0.26, r * 0.10, r * 0.32);
        break;
      }
      case 'melon': {
        // Green netted cantaloupe melon with T-stem
        ctx.fillStyle = '#6db843';
        ctx.beginPath();
        ctx.arc(0, r * 0.10, r * 0.62, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#bce698';
        ctx.lineWidth = r * 0.06;
        for (let k = -1; k <= 1; k++) {
          ctx.beginPath();
          ctx.ellipse(0, r * 0.10, r * (0.24 + Math.abs(k) * 0.26), r * 0.58, k * 0.35, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = '#4e8c2b';
        ctx.fillRect(-r * 0.06, -r * 0.68, r * 0.12, r * 0.24);
        ctx.fillRect(-r * 0.32, -r * 0.72, r * 0.64, r * 0.10);
        break;
      }
      case 'pudding': {
        // Custard pudding on white plate with cherry
        ctx.fillStyle = '#eef2f7';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.52, r * 0.74, r * 0.18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffca2c';
        ctx.beginPath();
        ctx.moveTo(-r * 0.58, r * 0.48);
        ctx.lineTo(-r * 0.38, -r * 0.28);
        ctx.lineTo(r * 0.38, -r * 0.28);
        ctx.lineTo(r * 0.58, r * 0.48);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#6e3212';
        ctx.beginPath();
        ctx.moveTo(-r * 0.42, -r * 0.08);
        ctx.lineTo(-r * 0.38, -r * 0.30);
        ctx.lineTo(r * 0.38, -r * 0.30);
        ctx.lineTo(r * 0.42, -r * 0.08);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#e62238';
        ctx.beginPath();
        ctx.arc(0, -r * 0.46, r * 0.15, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'ebi': {
        // Festive curled orange-red shrimp
        ctx.strokeStyle = '#f2492a';
        ctx.lineWidth = r * 0.38;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, r * 0.04, r * 0.42, -Math.PI * 0.85, Math.PI * 0.55);
        ctx.stroke();
        ctx.strokeStyle = '#ffd0b8';
        ctx.lineWidth = r * 0.08;
        for (let a = -2.0; a < 1.3; a += 0.75) {
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r * 0.24, r * 0.04 + Math.sin(a) * r * 0.24);
          ctx.lineTo(Math.cos(a) * r * 0.58, r * 0.04 + Math.sin(a) * r * 0.58);
          ctx.stroke();
        }
        ctx.fillStyle = '#d92818';
        ctx.beginPath();
        ctx.ellipse(-r * 0.12, r * 0.52, r * 0.22, r * 0.14, 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1a1a1a';
        ctx.beginPath();
        ctx.arc(-r * 0.42, -r * 0.22, r * 0.07, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'budo': {
        // Cluster of purple grapes
        ctx.fillStyle = '#33a642';
        ctx.beginPath();
        ctx.ellipse(r * 0.18, -r * 0.54, r * 0.26, r * 0.13, -0.3, 0, Math.PI * 2);
        ctx.fill();
        const rows = [
          [-0.36, -0.24], [0, -0.24], [0.36, -0.24],
          [-0.20, 0.06], [0.20, 0.06],
          [0, 0.38]
        ];
        for (let i = 0; i < rows.length; i++) {
          ctx.fillStyle = '#7b2cbf';
          ctx.beginPath();
          ctx.arc(rows[i][0] * r, rows[i][1] * r, r * 0.23, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#c77dff';
          ctx.beginPath();
          ctx.arc((rows[i][0] - 0.06) * r, (rows[i][1] - 0.06) * r, r * 0.07, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'kasa': {
        // Festive red-and-cream banquet umbrella
        ctx.strokeStyle = '#7c471e';
        ctx.lineWidth = r * 0.11;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.55);
        ctx.lineTo(0, r * 0.55);
        ctx.arc(-r * 0.12, r * 0.55, r * 0.12, 0, Math.PI);
        ctx.stroke();
        ctx.fillStyle = '#e02832';
        ctx.beginPath();
        ctx.arc(0, -r * 0.05, r * 0.68, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fff5e1';
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.73);
        ctx.lineTo(-r * 0.26, -r * 0.05);
        ctx.lineTo(r * 0.26, -r * 0.05);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'sensu': {
        // Golden folding fan
        ctx.fillStyle = '#f5b82e';
        ctx.beginPath();
        ctx.moveTo(0, r * 0.55);
        ctx.arc(0, r * 0.55, r * 1.12, -Math.PI * 0.80, -Math.PI * 0.20);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#c92a2a';
        ctx.lineWidth = r * 0.06;
        for (let k = -2; k <= 2; k++) {
          const ang = -Math.PI * 0.5 + k * 0.22;
          ctx.beginPath();
          ctx.moveTo(0, r * 0.55);
          ctx.lineTo(Math.cos(ang) * r * 1.08, r * 0.55 + Math.sin(ang) * r * 1.08);
          ctx.stroke();
        }
        ctx.fillStyle = '#8a3e16';
        ctx.beginPath();
        ctx.arc(0, r * 0.55, r * 0.12, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
    }
    ctx.restore();
  }

  // Paint 512x512 motif texture for either 3D Sphere ('ball') or 3D Card Tile ('tile_unlit' / 'tile_lit')
  function generateMotifTexture(motifId, styleMode) {
    const W = 512, H = 512;
    const canvas = makeCanvas(W, H);
    const ctx = canvas.getContext('2d');

    if (styleMode === 'ball') {
      // Equirectangular sphere map: u=0.5 faces +Z when sphere rotation.y = -Math.PI/2
      const isCrown = motifId === 'crown';
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      if (isCrown) {
        grad.addColorStop(0, '#ffe89c');
        grad.addColorStop(0.5, '#fff8dc');
        grad.addColorStop(1, '#e6b432');
      } else {
        grad.addColorStop(0, '#f4e8d1');
        grad.addColorStop(0.5, '#fffdf7');
        grad.addColorStop(1, '#e3d0b0');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // Decorative colored bands near poles
      ctx.fillStyle = isCrown ? '#e89d15' : '#d9483b';
      ctx.fillRect(0, 0, W, 62);
      ctx.fillRect(0, H - 62, W, 62);

      // Front medallion at (256, 256) with 0.5 horizontal scale to compensate 2:1 sphere UV aspect
      ctx.save();
      ctx.translate(256, 256);
      ctx.scale(0.5, 1.0);
      ctx.fillStyle = isCrown ? '#fff3bd' : '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 178, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 14;
      ctx.strokeStyle = isCrown ? '#f2a900' : '#e0b979';
      ctx.stroke();
      paintMotifIllustration(ctx, motifId, 138);
      ctx.restore();
    } else {
      // Flat square card tile (512x512)
      const isLit = styleMode === 'tile_lit';
      const bg = ctx.createRadialGradient(256, 256, 30, 256, 256, 320);
      if (isLit) {
        bg.addColorStop(0, '#fffbe0');
        bg.addColorStop(0.7, '#ffe066');
        bg.addColorStop(1, '#f59f00');
      } else {
        bg.addColorStop(0, '#fffcf5');
        bg.addColorStop(0.8, '#efe3cc');
        bg.addColorStop(1, '#d6c29f');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Rounded border frame
      ctx.strokeStyle = isLit ? '#ff922b' : '#b08d57';
      ctx.lineWidth = isLit ? 26 : 18;
      ctx.strokeRect(18, 18, W - 36, H - 36);

      ctx.save();
      ctx.translate(256, 256);
      paintMotifIllustration(ctx, motifId, 172);
      ctx.restore();
    }

    return toThreeTexture(canvas, true, 1, 1);
  }

  // Contact AO radial shadow texture (MultiplyBlending safe)
  function generateContactAOTexture() {
    const S = 256;
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.05, S * 0.5, S * 0.5, S * 0.49);
    g.addColorStop(0.0, 'rgba(72, 54, 42, 1.0)');
    g.addColorStop(0.48, 'rgba(148, 132, 118, 1.0)');
    g.addColorStop(0.82, 'rgba(226, 220, 214, 1.0)');
    g.addColorStop(1.0, 'rgba(255, 255, 255, 1.0)');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function buildTextureLibrary() {
    const lutA = buildPeriodicNoiseLUT(101);
    const lutB = buildPeriodicNoiseLUT(307);

    const tatamiFloor = generateTatamiFloor(lutA, 4, 3);
    const hinokiWood = generateHinokiWood(lutA, 2, 2, false);
    const darkKeyakiWood = generateHinokiWood(lutB, 2, 2, true);
    const banquetBrocade = generateBanquetBrocade(lutA, 3, 3);
    const brushedBrass = generateBrushedMetal(lutB, 2, 2, 'brass');
    const brushedSteel = generateBrushedMetal(lutB, 2, 2, 'steel');
    const magnetRedMetal = generateBrushedMetal(lutA, 1, 1, 'red_metal');
    const plasterWall = generateStonePlaster(lutA, 512, 3, 2, 'plaster');
    const graniteStone = generateStonePlaster(lutB, 512, 2, 2, 'granite');
    const snowGardenFloor = generateStonePlaster(lutB, 1024, 4, 3, 'snow_garden');
    const pondWater = generatePondWater(lutA, 3, 2);
    const washiPaper = generateWashiPaper(lutB, 2, 2);
    const organicWeave = generateOrganicWeave(lutA, 2, 2);
    const ceramicMicro = generateCeramicMicroMaps(lutB);
    const contactAO = generateContactAOTexture();

    const motifBalls = {};
    const motifTilesUnlit = {};
    const motifTilesLit = {};
    for (let i = 0; i < MOTIF_LIST.length; i++) {
      const m = MOTIF_LIST[i];
      motifBalls[m] = {
        map: generateMotifTexture(m, 'ball'),
        normalMap: ceramicMicro.normalMap,
        roughnessMap: ceramicMicro.roughnessMap
      };
      motifTilesUnlit[m] = {
        map: generateMotifTexture(m, 'tile_unlit'),
        normalMap: ceramicMicro.normalMap,
        roughnessMap: ceramicMicro.roughnessMap
      };
      motifTilesLit[m] = {
        map: generateMotifTexture(m, 'tile_lit'),
        normalMap: ceramicMicro.normalMap,
        roughnessMap: ceramicMicro.roughnessMap
      };
    }

    return {
      MOTIF_LIST,
      tatamiFloor,
      hinokiWood,
      darkKeyakiWood,
      banquetBrocade,
      brushedBrass,
      brushedSteel,
      magnetRedMetal,
      plasterWall,
      graniteStone,
      snowGardenFloor,
      pondWater,
      washiPaper,
      organicWeave,
      ceramicMicro,
      contactAO,
      motifBalls,
      motifTilesUnlit,
      motifTilesLit
    };
  }

  global.BanquetTextures = {
    MOTIF_LIST,
    buildTextureLibrary
  };
})(window);
