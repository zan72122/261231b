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

  const MOTIF_BAND_COLORS = {
    crown: '#d98a00',
    ringo: '#c92a2a',
    daruma: '#c92a2a',
    ichigo: '#c92a2a',
    tai: '#c92a2a',
    taiko: '#1b5e96',
    suzu: '#1b5e96',
    kasa: '#1b5e96',
    melon: '#237d3b',
    budo: '#237d3b',
    mikan: '#237d3b',
    cake: '#d97706',
    pudding: '#d97706',
    ebi: '#d97706',
    sensu: '#d97706'
  };

  // Precomputed 1024-entry periodic sine LUT [0..1] and inverse normal length LUT
  const SIN01_LUT = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    SIN01_LUT[i] = 0.5 + 0.5 * Math.sin((i / 1024) * Math.PI * 2.0);
  }
  const INV_LEN_LUT = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) {
    INV_LEN_LUT[i] = 127.5 / Math.sqrt((i / 128.0) + 1.0);
  }

  function hash2D(ix, iy, seed) {
    let h = Math.imul(ix & 1023, 374761393) ^ Math.imul(iy & 1023, 668265263) ^ Math.imul(seed | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  function buildPeriodicNoiseLUT(seed, includeVoronoi) {
    const N = 256;
    const base = new Float32Array(N * N);
    for (let y = 0; y < N; y++) {
      const row = y * N;
      for (let x = 0; x < N; x++) {
        base[row + x] = hash2D(x, y, seed);
      }
    }

    const H32 = new Float32Array(32);
    for (let i = 0; i < 32; i++) {
      const t = i / 32.0;
      H32[i] = t * t * (3.0 - 2.0 * t);
    }

    const fbm = new Float32Array(N * N);
    const invN = 1.0 / N;
    for (let y = 0; y < N; y++) {
      const row = y * N;
      const y50 = ((y >> 5) & 7) << 13, y51 = (((y >> 5) + 1 & 7) << 13), sy5 = H32[y & 31];
      const y40 = ((y >> 4) & 15) << 12, y41 = (((y >> 4) + 1 & 15) << 12), sy4 = H32[(y & 15) << 1];
      const y30 = ((y >> 3) & 31) << 11, y31 = (((y >> 3) + 1 & 31) << 11), sy3 = H32[(y & 7) << 2];
      const y20 = ((y >> 2) & 63) << 10, y21 = (((y >> 2) + 1 & 63) << 10), sy2 = H32[(y & 3) << 3];
      for (let x = 0; x < N; x++) {
        let x0 = (x >> 5) & 7, rx0 = x0 << 5, rx1 = ((x0 + 1) & 7) << 5, sx = H32[x & 31];
        const o5 = (base[y50 + rx0] + (base[y50 + rx1] - base[y50 + rx0]) * sx) * (1 - sy5) +
                   (base[y51 + rx0] + (base[y51 + rx1] - base[y51 + rx0]) * sx) * sy5;
        x0 = (x >> 4) & 15; rx0 = x0 << 4; rx1 = ((x0 + 1) & 15) << 4; sx = H32[(x & 15) << 1];
        const o4 = (base[y40 + rx0] + (base[y40 + rx1] - base[y40 + rx0]) * sx) * (1 - sy4) +
                   (base[y41 + rx0] + (base[y41 + rx1] - base[y41 + rx0]) * sx) * sy4;
        x0 = (x >> 3) & 31; rx0 = x0 << 3; rx1 = ((x0 + 1) & 31) << 3; sx = H32[(x & 7) << 2];
        const o3 = (base[y30 + rx0] + (base[y30 + rx1] - base[y30 + rx0]) * sx) * (1 - sy3) +
                   (base[y31 + rx0] + (base[y31 + rx1] - base[y31 + rx0]) * sx) * sy3;
        x0 = (x >> 2) & 63; rx0 = x0 << 2; rx1 = ((x0 + 1) & 63) << 2; sx = H32[(x & 3) << 3];
        const o2 = (base[y20 + rx0] + (base[y20 + rx1] - base[y20 + rx0]) * sx) * (1 - sy2) +
                   (base[y21 + rx0] + (base[y21 + rx1] - base[y21 + rx0]) * sx) * sy2;
        fbm[row + x] = o5 * 0.50 + o4 * 0.27 + o3 * 0.15 + o2 * 0.08;
      }
    }

    let ridge = null;
    let cellVal = null;
    if (includeVoronoi) {
      const G = 16;
      const ptsX = new Float32Array(G * G);
      const ptsY = new Float32Array(G * G);
      for (let cy = 0; cy < G; cy++) {
        for (let cx = 0; cx < G; cx++) {
          const gi = cy * G + cx;
          ptsX[gi] = cx + 0.16 + hash2D(cx, cy, seed + 17) * 0.68;
          ptsY[gi] = cy + 0.16 + hash2D(cx, cy, seed + 53) * 0.68;
        }
      }
      ridge = new Float32Array(N * N);
      cellVal = new Float32Array(N * N);
      for (let y = 0; y < N; y += 2) {
        const gy = (y * invN) * G;
        const iy = gy | 0;
        const row = y * N;
        for (let x = 0; x < N; x += 2) {
          const gx = (x * invN) * G;
          const ix = gx | 0;
          let d1 = 999.0;
          let d2 = 999.0;
          let bestId = 0;
          for (let oy = -1; oy <= 1; oy++) {
            const py = iy + oy;
            const ny = py & 15;
            const wrapY = py - ny;
            const rowG = ny * G;
            for (let ox = -1; ox <= 1; ox++) {
              const px = ix + ox;
              const nx = px & 15;
              const gi = rowG + nx;
              const dx = (ptsX[gi] + (px - nx)) - gx;
              const dy = (ptsY[gi] + wrapY) - gy;
              const dSq = dx * dx + dy * dy;
              if (dSq < d1) {
                d2 = d1;
                d1 = dSq;
                bestId = gi;
              } else if (dSq < d2) {
                d2 = dSq;
              }
            }
          }
          const edge = Math.sqrt(d2) - Math.sqrt(d1);
          const rv = edge > 0.689 ? 1.0 : (edge < 0.0 ? 0.0 : edge * 1.45);
          const cv = hash2D(bestId & 15, bestId >> 4, seed + 91);
          ridge[row + x] = rv;
          ridge[row + x + 1] = rv;
          ridge[row + N + x] = rv;
          ridge[row + N + x + 1] = rv;
          cellVal[row + x] = cv;
          cellVal[row + x + 1] = cv;
          cellVal[row + N + x] = cv;
          cellVal[row + N + x + 1] = cv;
        }
      }
    }

    return { base: base, fbm: fbm, ridge: ridge, cellVal: cellVal };
  }

  // Full-dimension scratch buffers (w * h allocated cleanly for full 1024x1024 non-tiled PBR maps)
  const SCRATCH_BUFFERS = {};
  function getScratchBuffers(w, h, ctxSample) {
    const key = w + 'x' + h;
    if (!SCRATCH_BUFFERS[key]) {
      const c = ctxSample || makeCanvas(w, h).getContext('2d');
      const sharedImg = c.createImageData(w, h);
      const shared32 = new Uint32Array(sharedImg.data.buffer);
      SCRATCH_BUFFERS[key] = {
        heightBuf: new Float32Array(w * h),
        roughBuf: new Float32Array(w * h),
        metalBuf: new Float32Array(w * h),
        colImg: sharedImg,
        col32: shared32,
        sharedImg: sharedImg,
        shared32: shared32,
        roughImg: sharedImg,
        rough32: shared32
      };
    }
    return SCRATCH_BUFFERS[key];
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function toThreeTexture(canvas, isSRGB, repeatX, repeatY, clampEdge) {
    const tex = new THREE.CanvasTexture(canvas);
    if (clampEdge) {
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
    } else {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX || 1, repeatY || 1);
    }
    if (isSRGB && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  function tilePeriodic32(buf32, w, h, pw, ph) {
    if (pw < w) {
      for (let y = 0; y < ph; y++) {
        const row = y * w;
        for (let cur = pw; cur < w; cur <<= 1) {
          buf32.copyWithin(row + cur, row, row + cur);
        }
      }
    }
    for (let curH = ph; curH < h; curH <<= 1) {
      const block = curH * w;
      buf32.copyWithin(block, 0, block);
    }
  }

  function buildNormalAndRoughnessFromHeight(w, h, heightBuf, roughBuf, normalStrength, repX, repY, clampEdge, periodW, periodH, metalBuf) {
    const normCanvas = makeCanvas(w, h);
    const roughCanvas = makeCanvas(w, h);
    const nCtx = normCanvas.getContext('2d');
    const rCtx = roughCanvas.getContext('2d');
    const sb = getScratchBuffers(w, h, nCtx);
    const outImg = sb.sharedImg;
    const out32 = sb.shared32;
    const pw = periodW || w;
    const ph = periodH || h;
    const maskX = pw - 1;
    const maskY = ph - 1;
    const scale = normalStrength * 4.0;

    for (let y = 0; y < ph; y++) {
      const ym = ((y - 1) & maskY) * w;
      const yc = y * w;
      const yp = ((y + 1) & maskY) * w;
      for (let x = 0; x < pw; x++) {
        const idx = yc + x;
        const dx = (heightBuf[yc + ((x + 1) & maskX)] - heightBuf[yc + ((x - 1) & maskX)]) * scale;
        const dy = (heightBuf[yp + x] - heightBuf[ym + x]) * scale;
        const sIdx = ((dx * dx + dy * dy) * 128.0) | 0;
        const invLen = sIdx < 4096 ? INV_LEN_LUT[sIdx] : (127.5 / Math.sqrt(dx * dx + dy * dy + 1.0));
        out32[idx] = 0xff000000 | (((invLen + 127.5) | 0) << 16) | (((-dy * invLen + 127.5) | 0) << 8) | ((-dx * invLen + 127.5) | 0);
      }
    }
    if (pw < w || ph < h) tilePeriodic32(out32, w, h, pw, ph);
    nCtx.putImageData(outImg, 0, 0);

    for (let y = 0; y < ph; y++) {
      const yc = y * w;
      for (let x = 0; x < pw; x++) {
        const idx = yc + x;
        let rv = (roughBuf[idx] * 255.0) | 0;
        if (rv < 10) rv = 10; else if (rv > 255) rv = 255;
        out32[idx] = 0xff000000 | (rv << 16) | (rv << 8) | rv;
      }
    }
    if (pw < w || ph < h) tilePeriodic32(out32, w, h, pw, ph);
    rCtx.putImageData(outImg, 0, 0);

    let metalnessMap = null;
    if (metalBuf) {
      const metalCanvas = makeCanvas(w, h);
      const mCtx = metalCanvas.getContext('2d');
      for (let y = 0; y < ph; y++) {
        const yc = y * w;
        for (let x = 0; x < pw; x++) {
          const idx = yc + x;
          let mv = (metalBuf[idx] * 255.0) | 0;
          if (mv < 0) mv = 0; else if (mv > 255) mv = 255;
          out32[idx] = 0xff000000 | (mv << 16) | (mv << 8) | mv;
        }
      }
      if (pw < w || ph < h) tilePeriodic32(out32, w, h, pw, ph);
      mCtx.putImageData(outImg, 0, 0);
      metalnessMap = toThreeTexture(metalCanvas, false, repX, repY, clampEdge);
    }

    return {
      normalMap: toThreeTexture(normCanvas, false, repX, repY, clampEdge),
      roughnessMap: toThreeTexture(roughCanvas, false, repX, repY, clampEdge),
      metalnessMap: metalnessMap
    };
  }

  // 1. 祝儀敷き畳 (1024x1024 Anisotropic Igusa Reed & Gold-Crimson Heri)
  function generateTatamiFloor(lut, repX, repY) {
    const W = 1024, H = 1024;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    const reedLut = new Float32Array(512);
    for (let i = 0; i < 512; i++) {
      reedLut[i] = 0.5 + 0.5 * Math.sin(i * 0.834485);
    }

    const computeTatamiSpan = function (y, xStart, xEnd) {
      const distY = y < 511 - y ? y : 511 - y;
      const fbmRow = ((y >> 1) & 255) * 256;
      const baseRow = (y & 255) * 256;
      const rowOff = y * W;
      const reedY = reedLut[y];
      const stitchY = ((y & 31) < 2) ? -0.13 : 0.0;
      const isHeri0 = (y < 24 || y > 487);

      for (let x = xStart; x < xEnd; x++) {
        const isMat1 = x >= 512;
        const cellX = x & 511;
        const idx = rowOff + x;
        const distX = cellX < 511 - cellX ? cellX : 511 - cellX;
        const borderDist = distX < distY ? distX : distY;
        if (borderDist < 3) {
          cd32[idx] = 0xff0a1016;
          heightBuf[idx] = 0.04;
          roughBuf[idx] = 0.94;
          continue;
        }
        const edgeFactor = borderDist < 8 ? (0.60 + borderDist * 0.05) : 1.0;
        const n2 = lut.base[baseRow + (cellX & 255)];
        const isHeri = isMat1 ? (cellX < 24 || cellX > 487) : isHeri0;
        if (isHeri) {
          const lx = (cellX & 15) - 8, ly = (y & 15) - 8;
          const manh = (lx < 0 ? -lx : lx) + (ly < 0 ? -ly : ly);
          const isGold = (manh === 5 || manh === 6 || manh <= 2) ? 1 : 0;
          const wv = (0.90 + n2 * 0.16) * edgeFactor;
          const r = ((isGold ? 226 : 102) * wv) | 0;
          const g = ((isGold ? 176 : 18) * wv) | 0;
          const b = ((isGold ? 66 : 24) * wv) | 0;
          cd32[idx] = 0xff000000 | ((b > 255 ? 255 : b) << 16) | ((g > 255 ? 255 : g) << 8) | (r > 255 ? 255 : r);
          const hVal = 0.54 + isGold * 0.18 + n2 * 0.04;
          heightBuf[idx] = borderDist < 8 ? (0.04 + (hVal - 0.04) * borderDist * 0.125) : hVal;
          roughBuf[idx] = isGold ? 0.30 : 0.78;
        } else if (!isMat1) {
          const n1 = lut.fbm[fbmRow + (cellX >> 1)];
          const strawVar = 0.84 + n1 * 0.24 + (n2 - 0.5) * 0.07;
          const stitchX = ((cellX & 31) < 2) ? -0.13 : 0.0;
          let r = ((150 * strawVar + reedY * 16) * edgeFactor) | 0; if (r > 255) r = 255;
          let g = ((144 * strawVar + reedY * 14) * edgeFactor) | 0; if (g > 255) g = 255;
          let b = ((78 * strawVar + reedY * 8) * edgeFactor) | 0; if (b > 255) b = 255;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          const rawH = 0.46 + reedY * 0.28 + stitchX + n1 * 0.08;
          heightBuf[idx] = borderDist < 8 ? (0.04 + (rawH - 0.04) * borderDist * 0.125) : rawH;
          roughBuf[idx] = 0.58 + (1.0 - reedY) * 0.14;
        } else {
          const n1 = lut.fbm[fbmRow + (cellX >> 1)];
          const reedX = reedLut[cellX];
          const strawVar = 0.84 + n1 * 0.24 + (n2 - 0.5) * 0.07;
          let r = ((122 * strawVar + reedX * 16) * edgeFactor) | 0; if (r > 255) r = 255;
          let g = ((118 * strawVar + reedX * 14) * edgeFactor) | 0; if (g > 255) g = 255;
          let b = ((64 * strawVar + reedX * 8) * edgeFactor) | 0; if (b > 255) b = 255;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          const rawH = 0.46 + reedX * 0.28 + stitchY + n1 * 0.08;
          heightBuf[idx] = borderDist < 8 ? (0.04 + (rawH - 0.04) * borderDist * 0.125) : rawH;
          roughBuf[idx] = 0.72 + (1.0 - reedX) * 0.14;
        }
      }
    };

    for (let y = 0; y < 512; y++) {
      computeTatamiSpan(y, 0, W);
    }
    for (let y = 0; y < 512; y++) {
      const srcRow = y * W;
      const dstRow = (y + 512) * W;
      cd32.copyWithin(dstRow, srcRow + 512, srcRow + 1024);
      cd32.copyWithin(dstRow + 512, srcRow, srcRow + 512);
      heightBuf.copyWithin(dstRow, srcRow + 512, srcRow + 1024);
      heightBuf.copyWithin(dstRow + 512, srcRow, srcRow + 512);
      roughBuf.copyWithin(dstRow, srcRow + 512, srcRow + 1024);
      roughBuf.copyWithin(dstRow + 512, srcRow, srcRow + 512);
    }
    ctx.putImageData(img, 0, 0);

    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 2.45, repX, repY, false, W, H);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 2. 舞台の本緋毛氈 (1024x1024 Full Non-Repeating Large-Period Scarlet Wool Felt, ZERO gold threads!)
  function generateHimousenFelt(lut, repX, repY) {
    const W = 1024, H = 1024;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    // Large-period (1024x1024) wool brushing nap cloudiness + short intertwined wool fibers
    for (let y = 0; y < H; y++) {
      const rowOff = y * W;
      const macroRow = ((y >> 2) & 255) * 256;
      const midRow = ((y >> 1) & 255) * 256;
      const fineRow = (y & 255) * 256;
      const napWaveY = SIN01_LUT[(y * 2) & 1023];

      for (let x = 0; x < W; x++) {
        const idx = rowOff + x;
        const macro = lut.fbm[macroRow + ((x >> 2) & 255)];
        const mid = lut.fbm[midRow + ((x >> 1) & 255)];
        const fine = lut.base[fineRow + (x & 255)];
        const fineDiag = lut.base[(((y + (x >> 1)) & 255) * 256) + ((x - (y >> 1)) & 255)];

        // Soft felt nap mottling (起毛ムラ) across 512..1024px scale + ±14 wool fiber micro-noise
        const napCloud = 0.90 + macro * 0.14 + (napWaveY - 0.5) * 0.04 + (mid - 0.5) * 0.06;
        const fiberDelta = ((fine + fineDiag) - 1.0) * 14.0;

        let r = (152.0 * napCloud + fiberDelta) | 0;
        let g = (18.0 * napCloud + fiberDelta * 0.22) | 0;
        let b = (26.0 * napCloud + fiberDelta * 0.28) | 0;
        if (r < 0) r = 0; else if (r > 255) r = 255;
        if (g < 0) g = 0; else if (g > 255) g = 255;
        if (b < 0) b = 0; else if (b > 255) b = 255;

        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
        heightBuf[idx] = 0.50 + (fine - 0.5) * 0.26 + (fineDiag - 0.5) * 0.22 + (mid - 0.5) * 0.12;
        roughBuf[idx] = 0.88 + (1.0 - mid) * 0.05 + (1.0 - fine) * 0.03; // strictly 0.88..0.96 matte wool!
      }
    }
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.15, repX || 4, repY || 2, false, W, H);
    return {
      map: toThreeTexture(colCanvas, true, repX || 4, repY || 2),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 3. 装飾用の金襴緞子 (1024x1024 Period-256 Tasuki & Hanabishi Gold-Thread Brocade + dedicated metalnessMap!)
  function generateBanquetBrocade(lut, repX, repY) {
    const W = 1024, H = 1024;
    const P = 512; // 2x2 cells of 256x256 period -> >= 256x256 large brocade weave period
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;
    const metalBuf = bufs.metalBuf;

    for (let y = 0; y < P; y++) {
      const rowOff = y * W;
      const fbmRow = ((y >> 1) & 255) * 256;
      const fineRow = (y & 255) * 256;
      const cy = (y & 255) - 128;
      const acy = cy < 0 ? -cy : cy;

      for (let x = 0; x < P; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[fbmRow + ((x >> 1) & 255)];
        const fine = lut.base[fineRow + (x & 255)];
        const cx = (x & 255) - 128;
        const acx = cx < 0 ? -cx : cx;

        // 256x256 Cell Pattern: Double Gold-Thread Tasuki Lattice + Central Sculpted 4-Petal Hanabishi Crest
        const manh = acx + acy;
        const tasukiOuter = (manh >= 114 && manh <= 122) || (manh >= 132 && manh <= 140);
        const tasukiBead = (manh >= 125 && manh <= 129) && (((x + y) & 15) < 8);

        // Hanabishi floral diamond in cell center (radius ~62px) & smaller corner florets
        const petalAngle = Math.atan2(acy + 0.001, acx + 0.001);
        const petalLobe = Math.sin(petalAngle * 2.0); // peaks along 45-deg diagonals for 4 floral petals
        const hDist = manh * (1.0 - 0.16 * petalLobe);
        const hanabishiOuter = (hDist >= 38 && hDist <= 56) && (acx > 5 || acy > 5);
        const hanabishiInner = (hDist >= 15 && hDist <= 26);
        const hanabishiCore = manh <= 9;

        // Corner sub-floret at cell corners (acx near 128, acy near 128)
        const cornerManh = (128 - acx) + (128 - acy);
        const cornerFloret = (cornerManh >= 14 && cornerManh <= 24) || cornerManh <= 7;

        const isGold = tasukiOuter || tasukiBead || hanabishiOuter || hanabishiInner || hanabishiCore || cornerFloret;
        const satinWeave = (((x * 3 + y) & 7) < 5) ? 0.035 : -0.045;
        const goldTwist = SIN01_LUT[((x * 36 - y * 36) & 1023)];

        if (isGold) {
          const gShade = 0.88 + fbm * 0.16 + (goldTwist - 0.5) * 0.16;
          let r = (236 * gShade) | 0; if (r > 255) r = 255;
          let g = (188 * gShade) | 0; if (g > 255) g = 255;
          let b = (78 * gShade) | 0; if (b > 255) b = 255;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          heightBuf[idx] = 0.72 + goldTwist * 0.16 + fbm * 0.06;
          roughBuf[idx] = 0.22 + (1.0 - goldTwist) * 0.08; // 0.22..0.30 metallic gold thread
          metalBuf[idx] = 0.88;
        } else {
          const cShade = 0.84 + fbm * 0.22 + satinWeave + (fine - 0.5) * 0.05;
          let r = (134 * cShade) | 0; if (r > 255) r = 255;
          let g = (16 * cShade) | 0; if (g > 255) g = 255;
          let b = (28 * cShade) | 0; if (b > 255) b = 255;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          heightBuf[idx] = 0.42 + satinWeave * 1.4 + fbm * 0.08;
          roughBuf[idx] = 0.70 + (1.0 - fbm) * 0.08; // 0.70..0.78 crimson satin ground
          metalBuf[idx] = 0.04;
        }
      }
    }
    tilePeriodic32(cd32, W, H, P, P);
    ctx.putImageData(img, 0, 0);

    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 2.05, repX || 3, repY || 3, false, P, P, metalBuf);
    return {
      map: toThreeTexture(colCanvas, true, repX || 3, repY || 3),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap,
      metalnessMap: maps.metalnessMap
    };
  }

  // 4. 舞台前面・側面の紅白幕 (1024x512 Pleated Kohaku-Maku Drape)
  function generateKohakuMaku(lut, repX, repY) {
    const W = 1024, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    const pleatLut = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      const u = x / W;
      pleatLut[x] = 0.5 + 0.5 * Math.sin(u * Math.PI * 32.0 + Math.sin(u * Math.PI * 16.0) * 0.35);
    }

    for (let y = 0; y < H; y++) {
      const topShadow = y < 44 ? (0.64 + (y / 44.0) * 0.36) : 1.0;
      const hemShade = y > H - 28 ? (0.82 + ((H - y) / 28.0) * 0.18) : 1.0;
      const lutRow = (y & 255) * 256;
      const rowOff = y * W;

      for (let x = 0; x < 512; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + (x & 255)];
        const fine = lut.base[lutRow + (x & 255)];
        const stripePhase = (x >> 6) & 1;
        const xm = x & 63;
        const seamAO = (xm < 3 || xm > 60) ? 0.80 : 1.0;
        const pleat = pleatLut[x];
        const weave = (((x >> 1) ^ (y >> 1)) & 1) ? 0.035 : -0.035;
        let hVal = 0.20 + pleat * 0.60 + fbm * 0.08 + weave;
        if (hVal < 0.16) hVal = 0.16; else if (hVal > 0.90) hVal = 0.90;
        const ao = (0.50 + pleat * 0.50) * topShadow * hemShade * seamAO * (0.93 + fine * 0.10);

        let r = ((stripePhase === 0 ? 162 : 242) * ao) | 0; if (r > 255) r = 255;
        let g = ((stripePhase === 0 ? 18 : 230) * ao) | 0; if (g > 255) g = 255;
        let b = ((stripePhase === 0 ? 28 : 212) * ao) | 0; if (b > 255) b = 255;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
        heightBuf[idx] = hVal;
        roughBuf[idx] = 0.78 + (1.0 - pleat) * 0.10 + (1.0 - fbm) * 0.04;
      }
    }
    tilePeriodic32(cd32, W, H, 512, H);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 2.75, repX, repY, false, 512, H);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 5a. 白木檜 (1024x1024 Full Non-Tiled Quarter-Sawn Masame Hinoki + 4 Plank Seams)
  function generateHinokiWood(lut, repX, repY) {
    const W = 1024, H = 1024;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    // 4 planks across Y (each 256px tall), straight quarter-sawn masame rings (pitch 6..11px)
    const plankTone = [1.02, 0.96, 1.04, 0.98];
    const plankPitch = [8.2, 6.8, 9.6, 7.5];
    const plankOffset = [13.0, 57.0, 109.0, 173.0];

    for (let y = 0; y < H; y++) {
      const plankIdx = (y >> 8) & 3;
      const inPlankY = y & 255;
      const isSeam = inPlankY < 3;
      const seamBevel = (!isSeam && (inPlankY < 6 || inPlankY > 252)) ? 0.88 : 1.0;
      const rowOff = y * W;
      const fbmRow = ((y >> 2) & 255) * 256;
      const fineRow = (y & 255) * 256;
      const pitch = plankPitch[plankIdx];
      const pOff = plankOffset[plankIdx];
      const pTone = plankTone[plankIdx];

      for (let x = 0; x < W; x++) {
        const idx = rowOff + x;
        if (isSeam) {
          cd32[idx] = 0xff22344c; // dark recessed wood seam
          heightBuf[idx] = 0.12;
          roughBuf[idx] = 0.82;
          continue;
        }
        const fbm = lut.fbm[fbmRow + ((x >> 3) & 255)];
        const fine = lut.base[fineRow + ((x >> 1) & 255)];
        const longWave = SIN01_LUT[((x + plankIdx * 211) & 1023)] * 1.45;
        const ringCoord = (inPlankY + pOff + fbm * 11.0 + longWave * 4.5) / pitch;
        const ringPhase = ringCoord - Math.floor(ringCoord);
        // Asymmetric latewood/earlywood masame band
        const lateWood = ringPhase > 0.74 ? ((ringPhase - 0.74) / 0.26) : (ringPhase * 0.22);
        const rayFlecks = (fine > 0.91) ? -0.04 : 0.0;
        const shade = pTone * seamBevel * (0.94 - lateWood * 0.17 + (fbm - 0.5) * 0.08 + rayFlecks);

        let r = (182 * shade) | 0; if (r > 255) r = 255;
        let g = (128 * shade) | 0; if (g > 255) g = 255;
        let b = (76 * shade) | 0; if (b > 255) b = 255;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;

        heightBuf[idx] = (0.56 - lateWood * 0.16 + fbm * 0.06) * seamBevel;
        roughBuf[idx] = 0.58 + lateWood * 0.10 + (1.0 - fbm) * 0.04; // 0.58..0.72 semi-matte Hinoki
      }
    }
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.55, repX || 2, repY || 2, false, W, H);
    return {
      map: toThreeTexture(colCanvas, true, repX || 2, repY || 2),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 5b. 拭き漆濃欅 (1024x1024 Independent Cathedral Takenoko-Moku Grain & Vessel Pores, Low Wet Roughness!)
  function generateKeyakiUrushiWood(lut, repX, repY) {
    const W = 1024, H = 1024;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    // Precompute horizontal cathedral arch curve for authentic Zelkova takenoko-moku (タケノコ杢)
    const archX = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      const u = (x / W) * Math.PI * 2.0;
      archX[x] = Math.cos(u) * 2.8 + Math.cos(u * 2.0 + 0.7) * 1.15;
    }

    for (let y = 0; y < H; y++) {
      const rowOff = y * W;
      const vNorm = (y / H) * Math.PI * 2.0;
      const archY = Math.sin(vNorm) * 3.4 + Math.cos(vNorm * 2.0) * 0.9;
      const fbmRow = ((y >> 2) & 255) * 256;
      const fineRow = (y & 255) * 256;

      for (let x = 0; x < W; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[fbmRow + ((x >> 2) & 255)];
        const fbm2 = lut.fbm[(((y >> 1) + 73) & 255) * 256 + (((x >> 2) + 41) & 255)];
        const fine = lut.base[fineRow + (x & 255)];

        // Sweeping cathedral moku rings
        const mokuField = archX[x] + archY + fbm * 5.8 + fbm2 * 2.1;
        const ring = SIN01_LUT[((mokuField * 340.0) | 0) & 1023];
        const sharpRing = ring * ring * (3.0 - 2.0 * ring);

        // Open vessel pore pits characteristic of Japanese Zelkova (導管ピット)
        const isPore = (fine < 0.09) && ((x & 3) < 3);
        const poreDepth = isPore ? -0.18 : 0.0;
        const poreDark = isPore ? 0.66 : 1.0;

        const t = sharpRing * 0.78 + fbm * 0.22;
        const r = ((78 + 38 * t) * poreDark) | 0;
        const g = ((34 + 20 * t) * poreDark) | 0;
        const b = ((18 + 8 * t) * poreDark) | 0;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;

        heightBuf[idx] = 0.54 + sharpRing * 0.14 + fbm * 0.06 + poreDepth;
        roughBuf[idx] = 0.20 + (1.0 - sharpRing) * 0.10 + (isPore ? 0.22 : 0.0); // 0.20..0.32 wet urushi polish!
      }
    }
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.95, repX || 2, repY || 2, false, W, H);
    return {
      map: toThreeTexture(colCanvas, true, repX || 2, repY || 2),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 5c. 煤竹・焼杉古材 (512x512 Dark Smoked Ceiling / Kickboard Structural Timber, Luminance 10..16%)
  function generateSmokedTimber(lut, repX, repY) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < H; y++) {
      const rowOff = y * W;
      const isSeam = (y & 127) < 2;
      const fbmRow = ((y >> 1) & 255) * 256;
      const fineRow = (y & 255) * 256;
      for (let x = 0; x < W; x++) {
        const idx = rowOff + x;
        if (isSeam) {
          cd32[idx] = 0xff07080c;
          heightBuf[idx] = 0.16;
          roughBuf[idx] = 0.92;
          continue;
        }
        const fbm = lut.fbm[fbmRow + ((x >> 2) & 255)];
        const fine = lut.base[fineRow + (x & 255)];
        const grain = SIN01_LUT[(((y * 18) + fbm * 420) | 0) & 1023];
        const t = grain * 0.62 + fbm * 0.38;
        const r = (22 + 22 * t) | 0;
        const g = (15 + 15 * t) | 0;
        const b = (12 + 10 * t) | 0;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
        heightBuf[idx] = 0.45 + grain * 0.22 + (fine - 0.5) * 0.08;
        roughBuf[idx] = 0.82 + (1.0 - grain) * 0.10; // 0.82..0.92 deep matte smoked timber
      }
    }
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.75, repX || 3, repY || 2, false, W, H);
    return {
      map: toThreeTexture(colCanvas, true, repX || 3, repY || 2),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 6. 本漆溜塗り ('tamenuri') & 本朱漆塗り ('vermilion') (1024x1024 High-Gloss Lacquer + Raised Gold Maki-e)
  function generateUrushiLacquer(lut, variant) {
    const W = 1024, H = 1024;
    const isVermilion = variant === 'vermilion';

    // 1) Draw vector Gold Maki-e mask first (ZERO text — pure karakusa / zuiun clouds & pine needles)
    const maskCanvas = makeCanvas(W, H);
    const mCtx = maskCanvas.getContext('2d');
    mCtx.clearRect(0, 0, W, H);
    mCtx.strokeStyle = '#ffffff';
    mCtx.fillStyle = '#ffffff';
    mCtx.lineCap = 'round';
    mCtx.lineJoin = 'round';

    if (isVermilion) {
      // Auspicious Zuiun clouds (瑞雲) & Pine-needle rim sprays (松葉縁文様) for Oosakazuki Celebration Basin
      for (let ring = 0; ring < 8; ring++) {
        const ang = (ring / 8) * Math.PI * 2;
        const cx = 512 + Math.cos(ang) * 355;
        const cy = 512 + Math.sin(ang) * 355;
        mCtx.save();
        mCtx.translate(cx, cy);
        mCtx.rotate(ang + Math.PI * 0.5);
        // Zuiun scrolling cloud
        mCtx.lineWidth = 4.2;
        mCtx.beginPath();
        mCtx.arc(-34, 0, 22, Math.PI * 0.15, Math.PI * 1.65);
        mCtx.stroke();
        mCtx.beginPath();
        mCtx.arc(0, -10, 28, Math.PI * 0.85, Math.PI * 2.15);
        mCtx.stroke();
        mCtx.beginPath();
        mCtx.arc(36, 2, 20, -Math.PI * 0.55, Math.PI * 0.95);
        mCtx.stroke();
        // Paired pine-needle sprays (松葉)
        mCtx.lineWidth = 2.6;
        for (let p = -2; p <= 2; p++) {
          if (p === 0) continue;
          mCtx.beginPath();
          mCtx.moveTo(0, 28);
          mCtx.lineTo(p * 18, 2 + Math.abs(p) * 3);
          mCtx.stroke();
        }
        mCtx.restore();
      }
      // Subtle double gold rim ring near outer edge
      mCtx.lineWidth = 3.5;
      mCtx.beginPath();
      mCtx.arc(512, 512, 442, 0, Math.PI * 2);
      mCtx.stroke();
      mCtx.lineWidth = 2.0;
      mCtx.beginPath();
      mCtx.arc(512, 512, 426, 0, Math.PI * 2);
      mCtx.stroke();
    } else {
      // Tamenuri Karakusa Arabesque Scrollwork (金蒔絵唐草) across 4x4 grid
      for (let ry = 0; ry < 4; ry++) {
        for (let rx = 0; rx < 4; rx++) {
          const cx = rx * 256 + 128;
          const cy = ry * 256 + 128;
          mCtx.lineWidth = 3.6;
          mCtx.beginPath();
          mCtx.arc(cx, cy, 66, 0, Math.PI * 1.48);
          mCtx.stroke();
          mCtx.lineWidth = 2.8;
          mCtx.beginPath();
          mCtx.arc(cx + 32, cy - 24, 32, Math.PI * 0.35, Math.PI * 1.88);
          mCtx.stroke();
          mCtx.beginPath();
          mCtx.arc(cx - 34, cy + 26, 26, -Math.PI * 0.55, Math.PI * 0.92);
          mCtx.stroke();
          // Tiny leaf teardrops along vines
          for (let lf = 0; lf < 3; lf++) {
            const la = lf * 2.1 + 0.4;
            mCtx.beginPath();
            mCtx.ellipse(cx + Math.cos(la) * 68, cy + Math.sin(la) * 68, 9, 4.5, la + 0.8, 0, Math.PI * 2);
            mCtx.fill();
          }
        }
      }
    }

    const maskData = mCtx.getImageData(0, 0, W, H).data;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < H; y++) {
      const rowOff = y * W;
      const fbmRow = ((y >> 2) & 255) * 256;
      const fineRow = (y & 255) * 256;
      const dy = (y - 512) / 512.0;
      const dySq = dy * dy;

      for (let x = 0; x < W; x++) {
        const idx = rowOff + x;
        const mAlpha = maskData[(idx << 2) + 3] / 255.0;
        const fbm = lut.fbm[fbmRow + ((x >> 2) & 255)];
        const fine = lut.base[fineRow + (x & 255)];
        const dx = (x - 512) / 512.0;
        let rad = Math.sqrt(dx * dx + dySq);
        if (rad > 1.0) rad = 1.0;

        // Nashiji gold dust flecks (梨地金粉)
        const isNashiji = isVermilion
          ? (rad > 0.68 && fine > 0.985)
          : (fine > 0.988);

        let lr, lg, lb;
        if (isVermilion) {
          // Genuine Vermilion Urushi: center luminous hon-shu (178,28,22) -> deep edge (124,16,14)
          const edgeT = rad * rad;
          const vMod = 0.95 + fbm * 0.10;
          lr = (178 - 54 * edgeT) * vMod;
          lg = (28 - 12 * edgeT) * vMod;
          lb = (22 - 8 * edgeT) * vMod;
        } else {
          // Tamenuri Urushi: deep black-crimson pool center (58,6,12) -> glowing translucent madder edge (138,16,26)
          const edgePool = Math.min(1.0, Math.pow(rad, 1.35) * 0.85 + Math.abs(Math.sin((x & 255) * 0.01227)) * 0.25);
          const vMod = 0.94 + fbm * 0.12;
          lr = (58 + 80 * edgePool) * vMod;
          lg = (6 + 10 * edgePool) * vMod;
          lb = (12 + 14 * edgePool) * vMod;
        }

        const goldMix = isNashiji ? 0.85 : (mAlpha * 0.82);
        if (goldMix > 0.02) {
          const gSparkle = 0.92 + fine * 0.16;
          const r = (lr * (1.0 - goldMix) + 240 * gSparkle * goldMix) | 0;
          const g = (lg * (1.0 - goldMix) + 190 * gSparkle * goldMix) | 0;
          const b = (lb * (1.0 - goldMix) + 72 * gSparkle * goldMix) | 0;
          cd32[idx] = 0xff000000 | ((b > 255 ? 255 : b) << 16) | ((g > 255 ? 255 : g) << 8) | (r > 255 ? 255 : r);
          heightBuf[idx] = 0.50 + fbm * 0.03 + goldMix * 0.16; // maki-e raised +0.16!
          roughBuf[idx] = 0.08 + goldMix * 0.14; // maki-e roughness ~0.22
        } else {
          const r = lr > 255 ? 255 : (lr | 0);
          const g = lg > 255 ? 255 : (lg | 0);
          const b = lb > 255 ? 255 : (lb | 0);
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          heightBuf[idx] = 0.50 + fbm * 0.035;
          roughBuf[idx] = (isVermilion ? 0.07 : 0.06) + (1.0 - fbm) * 0.06; // mirror-smooth 0.06..0.13!
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    const rep = isVermilion ? 1 : 2;
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.05, rep, rep, false, W, H);
    return {
      map: toThreeTexture(colCanvas, true, rep, rep),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 7. 和紙＆提灯の火芯サブサーフェス透過 emissiveMap (512x512 'shoji' | 'chochin')
  function generateWashiPaper(lut, repX, repY, mode) {
    const W = 512, H = 512;
    const isChochin = (mode === 'chochin' || mode === true);
    const colCanvas = makeCanvas(W, H);
    const bumpCanvas = makeCanvas(W, H);
    const emiCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bCtx = bumpCanvas.getContext('2d');
    const eCtx = emiCanvas.getContext('2d');

    ctx.fillStyle = isChochin ? '#f9e8c8' : '#efe2c6';
    ctx.fillRect(0, 0, W, H);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, W, H);

    // Subsurface flame-core emissiveMap synthesized pixel-by-pixel with 16 bamboo ribs & kozo fiber mottling
    const sb = getScratchBuffers(W, H, eCtx);
    const eImg = sb.colImg;
    const ed32 = sb.col32;

    for (let y = 0; y < H; y++) {
      // Three.js CanvasTexture flips Y so canvas y=0 is v=1.0 and y=H-1 is v=0.0
      const v = 1.0 - (y / (H - 1));
      const rowOff = y * W;
      const fbmRow = ((y >> 1) & 255) * 256;
      const fineRow = (y & 255) * 256;

      if (isChochin) {
        // Gaussian decay around flame core v = 0.48: 1.0 (#fff4cc) at v=0.48 -> 0.22 (#7a1e08) at v=0.04, 0.96
        const dv = (v - 0.48) / 0.358;
        const gauss = Math.exp(-dv * dv);
        // 16 thin bamboo-rib shadow occlusion lines (width 3.5px, 0.38x brightness)
        const ribPos = v * 16.0;
        const ribDistPx = Math.abs(ribPos - Math.round(ribPos)) * (H / 16.0);
        const ribOcc = ribDistPx < 1.75 ? (0.38 + (ribDistPx / 1.75) * 0.32) : (ribDistPx < 3.2 ? (0.70 + ((ribDistPx - 1.75) / 1.45) * 0.30) : 1.0);

        for (let x = 0; x < W; x++) {
          const fbm = lut.fbm[fbmRow + ((x >> 1) & 255)];
          const fine = lut.base[fineRow + (x & 255)];
          const fiberTrans = 0.88 + fbm * 0.18 + (fine - 0.5) * 0.06;
          const lum = Math.max(0.18, Math.min(1.08, (0.16 + 0.84 * gauss) * ribOcc * fiberTrans));

          // Color shift from white-gold flame core (255, 244, 204) to deep vermilion rim (122, 30, 8)
          const tCol = Math.max(0.0, Math.min(1.0, (gauss - 0.20) / 0.80));
          let r = ((122 + (255 - 122) * tCol) * lum) | 0; if (r > 255) r = 255;
          let g = ((30 + (244 - 30) * (tCol * tCol * 0.35 + tCol * 0.65)) * lum) | 0; if (g > 255) g = 255;
          let b = ((8 + (204 - 8) * (tCol * tCol)) * lum) | 0; if (b > 255) b = 255;
          ed32[rowOff + x] = 0xff000000 | (b << 16) | (g << 8) | r;
        }
      } else {
        // Shoji / Andon soft warm internal transmission with kozo fiber clouding
        const vWarm = 0.78 + Math.sin(v * Math.PI) * 0.22;
        for (let x = 0; x < W; x++) {
          const fbm = lut.fbm[fbmRow + ((x >> 1) & 255)];
          const fine = lut.base[fineRow + (x & 255)];
          const tr = vWarm * (0.86 + fbm * 0.22 + (fine - 0.5) * 0.05);
          let r = (238 * tr) | 0; if (r > 255) r = 255;
          let g = (204 * tr) | 0; if (g > 255) g = 255;
          let b = (146 * tr) | 0; if (b > 255) b = 255;
          ed32[rowOff + x] = 0xff000000 | (b << 16) | (g << 8) | r;
        }
      }
    }
    eCtx.putImageData(eImg, 0, 0);

    // Paint handmade kozo fibers across albedo, bump, and subtle translucent veins on emissive
    for (let i = 0; i < 460; i++) {
      const fx = hash2D(i, 11, 77) * W;
      const fy = hash2D(i, 23, 77) * H;
      const ang = hash2D(i, 37, 77) * Math.PI * 2;
      const len = 14 + hash2D(i, 53, 77) * 28;
      const cx = fx + Math.cos(ang + 0.5) * len * 0.5;
      const cy = fy + Math.sin(ang + 0.5) * len * 0.5;
      const ex = fx + Math.cos(ang) * len;
      const ey = fy + Math.sin(ang) * len;

      ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,250,236,0.46)' : 'rgba(186,154,110,0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(fx, fy); ctx.quadraticCurveTo(cx, cy, ex, ey); ctx.stroke();

      bCtx.strokeStyle = 'rgba(220,220,220,0.40)';
      bCtx.lineWidth = 1.4;
      bCtx.beginPath(); bCtx.moveTo(fx, fy); bCtx.quadraticCurveTo(cx, cy, ex, ey); bCtx.stroke();

      eCtx.strokeStyle = i % 2 === 0 ? 'rgba(80,32,10,0.12)' : 'rgba(255,248,224,0.14)';
      eCtx.lineWidth = 1.1;
      eCtx.beginPath(); eCtx.moveTo(fx, fy); eCtx.quadraticCurveTo(cx, cy, ex, ey); eCtx.stroke();
    }

    if (isChochin) {
      const ribCount = 16;
      for (let r = 0; r <= ribCount; r++) {
        const ry = (r / ribCount) * H;
        const g = ctx.createLinearGradient(0, ry - 9, 0, ry + 9);
        g.addColorStop(0.0, 'rgba(110, 42, 10, 0.0)');
        g.addColorStop(0.46, 'rgba(95, 32, 8, 0.42)');
        g.addColorStop(0.54, 'rgba(72, 22, 5, 0.52)');
        g.addColorStop(1.0, 'rgba(110, 42, 10, 0.0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, ry - 9, W, 18);

        bCtx.strokeStyle = 'rgba(38, 38, 38, 0.78)';
        bCtx.lineWidth = 3.5;
        bCtx.beginPath(); bCtx.moveTo(0, ry); bCtx.lineTo(W, ry); bCtx.stroke();
      }
    }

    const roughCanvas = makeCanvas(W, H);
    const rCtx = roughCanvas.getContext('2d');
    const rd32 = sb.rough32;
    for (let y = 0; y < 256; y++) {
      const lutRow = y * 256;
      const rowOff = y * W;
      for (let x = 0; x < 256; x++) {
        const rv = (176 + lut.fbm[lutRow + x] * 54) | 0;
        rd32[rowOff + x] = 0xff000000 | (rv << 16) | (rv << 8) | rv;
      }
    }
    tilePeriodic32(rd32, W, H, 256, 256);
    rCtx.putImageData(sb.roughImg, 0, 0);

    const bData = bCtx.getImageData(0, 0, W, H).data;
    const hBuf = sb.heightBuf;
    const rBuf = sb.roughBuf;
    for (let i = 0; i < W * H; i++) {
      hBuf[i] = bData[i << 2] / 255.0;
      rBuf[i] = 0.78;
    }
    const nMaps = buildNormalAndRoughnessFromHeight(W, H, hBuf, rBuf, 1.15, repX, repY, isChochin, W, H);

    return {
      map: toThreeTexture(colCanvas, true, repX, repY, isChochin),
      bumpMap: toThreeTexture(bumpCanvas, false, repX, repY, isChochin),
      normalMap: nMaps.normalMap,
      roughnessMap: toThreeTexture(roughCanvas, false, repX, repY, isChochin),
      emissiveMap: toThreeTexture(emiCanvas, true, repX, repY, isChochin)
    };
  }

  // 8. 専用マイクロテクスチャ6種＋笹葉アルファカットアウト (異素材使い回しの完全根絶)
  // 8a. glossyFruitSkin: 苺・林檎用の鮮紅艶果皮＋種子ピット微細凹み (512x512, roughness 0.14..0.22)
  function generateGlossyFruitSkin(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 256; y++) {
      const rowOff = y * W;
      const lutRow = y * 256;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + x];
        // Staggered diamond dimple lattice for berry achenes / fruit lenticels
        const stagX = ((x + ((y >> 5) & 1) * 16) & 31) - 16;
        const stagY = (y & 31) - 16;
        const dSq = (stagX * stagX) * 1.3 + (stagY * stagY) * 0.85;
        const pit = dSq < 18.0 ? (1.0 - dSq / 18.0) : 0.0;
        const isSeedCenter = dSq < 4.2;

        const ripe = 0.92 + fbm * 0.15;
        let r = isSeedCenter ? 236 : ((217 * ripe) | 0);
        let g = isSeedCenter ? 196 : ((22 * ripe + pit * 18) | 0);
        let b = isSeedCenter ? 72 : ((46 * ripe + pit * 12) | 0);
        if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;

        heightBuf[idx] = 0.56 - pit * 0.24 + (isSeedCenter ? 0.10 : 0.0) + fbm * 0.05;
        roughBuf[idx] = 0.14 + (1.0 - fbm) * 0.06 + pit * 0.08; // 0.14..0.22 luscious gloss
      }
    }
    tilePeriodic32(cd32, W, H, 256, 256);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.35, 1, 1, false, 256, 256);
    return {
      map: toThreeTexture(colCanvas, true, 1, 1),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 8b. citrusPeel: みかん専用 (#ff7e0e + 油胞ディンプル法線 normalStrength 1.4, roughness 0.36..0.46)
  function generateCitrusPeel(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 256; y++) {
      const rowOff = y * W;
      const lutRow = y * 256;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + x];
        const vor = lut.ridge[lutRow + x]; // Voronoi cell dimples for citrus oil glands!
        const fine = lut.base[lutRow + x];
        const dimple = vor < 0.38 ? (0.38 - vor) * 1.1 : 0.0;
        const shade = 0.92 + fbm * 0.14 - dimple * 0.16 + (fine - 0.5) * 0.04;

        let r = (255 * shade) | 0; if (r > 255) r = 255;
        let g = (126 * shade) | 0; if (g > 255) g = 255;
        let b = (14 * shade) | 0; if (b > 255) b = 255;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;

        heightBuf[idx] = 0.58 - dimple * 0.42 + fbm * 0.08;
        roughBuf[idx] = 0.36 + dimple * 0.16 + (1.0 - fbm) * 0.06; // 0.36..0.46 waxy citrus peel
      }
    }
    tilePeriodic32(cd32, W, H, 256, 256);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.40, 2, 2, false, 256, 256);
    return {
      map: toThreeTexture(colCanvas, true, 2, 2),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 8c. leafBotanical: 果物ヘタ・笹葉・松竹梅および庭園の青竹幹用 (葉脈・維管束繊維法線, roughness 0.44..0.58)
  function generateLeafBotanical(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 256; y++) {
      const rowOff = y * W;
      const lutRow = y * 256;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + x];
        const fiber = SIN01_LUT[((x * 64 + fbm * 180) | 0) & 1023];
        const vein = SIN01_LUT[(((x - 128) * 18 + y * 14) | 0) & 1023];
        const sh = 0.84 + fbm * 0.20 + fiber * 0.10;

        let r = (46 * sh) | 0; if (r > 255) r = 255;
        let g = (138 * sh) | 0; if (g > 255) g = 255;
        let b = (56 * sh) | 0; if (b > 255) b = 255;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;

        heightBuf[idx] = 0.46 + fiber * 0.22 + vein * 0.12 + fbm * 0.08;
        roughBuf[idx] = 0.44 + (1.0 - fiber) * 0.10 + (1.0 - fbm) * 0.04; // 0.44..0.58 botanical wax sheen
      }
    }
    tilePeriodic32(cd32, W, H, 256, 256);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.45, 2, 2, false, 256, 256);
    return {
      map: toThreeTexture(colCanvas, true, 2, 2),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 8d. mizuhikiSilkCord: 水引・舞台絹房飾り・羽織紐用 (撚り絹糸斜めストライプ法線, roughness 0.48..0.62)
  function generateMizuhikiSilkCord(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 256; y++) {
      const rowOff = y * W;
      const lutRow = y * 256;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + x];
        // Diagonal plied silk cord twist + fine individual silk filaments
        const ply = SIN01_LUT[(((x * 2 + y * 3) * 28) | 0) & 1023];
        const filament = SIN01_LUT[(((x * 3 - y * 2) * 84) | 0) & 1023];
        const sh = 0.78 + ply * 0.24 + filament * 0.08 + (fbm - 0.5) * 0.08;

        let r = (206 * sh) | 0; if (r > 255) r = 255;
        let g = (24 * sh) | 0; if (g > 255) g = 255;
        let b = (36 * sh) | 0; if (b > 255) b = 255;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;

        heightBuf[idx] = 0.40 + ply * 0.34 + filament * 0.14;
        roughBuf[idx] = 0.48 + (1.0 - ply) * 0.10 + (1.0 - filament) * 0.04; // 0.48..0.62 silk cord sheen
      }
    }
    tilePeriodic32(cd32, W, H, 256, 256);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.85, 2, 2, false, 256, 256);
    return {
      map: toThreeTexture(colCanvas, true, 2, 2),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 8e. whippedCreamPiping: ケーキ生クリーム専用 (絞り筋法線＋気泡凹凸, #fff8eb, roughness 0.56..0.68)
  function generateWhippedCreamPiping(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 256; y++) {
      const rowOff = y * W;
      const lutRow = y * 256;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + x];
        const fine = lut.base[lutRow + x];
        const flute = SIN01_LUT[(((x * 32) + Math.sin(y * 0.049) * 56) | 0) & 1023];
        const airPit = fine < 0.07 ? -0.10 : 0.0;
        const sh = 0.94 + flute * 0.06 + (fbm - 0.5) * 0.04 + airPit * 0.3;

        let r = (255 * sh) | 0; if (r > 255) r = 255;
        let g = (248 * sh) | 0; if (g > 255) g = 255;
        let b = (235 * sh) | 0; if (b > 255) b = 255;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;

        heightBuf[idx] = 0.50 + flute * 0.24 + fbm * 0.08 + airPit;
        roughBuf[idx] = 0.56 + (1.0 - flute) * 0.08 + (1.0 - fbm) * 0.04; // 0.56..0.68 aerated cream
      }
    }
    tilePeriodic32(cd32, W, H, 256, 256);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.30, 2, 2, false, 256, 256);
    return {
      map: toThreeTexture(colCanvas, true, 2, 2),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 8f. taikoCowhide: 太鼓革面専用 (張り革の微細シボ＋鋲周りの飴色陰影 #f2e2c4 -> #c9ad7c, roughness 0.36..0.46)
  function generateTaikoCowhide(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < H; y++) {
      const rowOff = y * W;
      const fbmRow = ((y >> 1) & 255) * 256;
      const grainRow = (y & 255) * 256;
      const dy = (y - 256) / 256.0;
      for (let x = 0; x < W; x++) {
        const idx = rowOff + x;
        const dx = (x - 256) / 256.0;
        let rad = Math.sqrt(dx * dx + dy * dy);
        if (rad > 1.0) rad = 1.0;
        const fbm = lut.fbm[fbmRow + ((x >> 1) & 255)];
        const shibo = lut.ridge[grainRow + (x & 255)]; // leather shibo micro-pebble grain
        const rimT = Math.pow(rad, 1.7);

        const r = ((242 - 41 * rimT) * (0.95 + fbm * 0.08)) | 0;
        const g = ((226 - 53 * rimT) * (0.95 + fbm * 0.08)) | 0;
        const b = ((196 - 72 * rimT) * (0.95 + fbm * 0.08)) | 0;
        cd32[idx] = 0xff000000 | ((b > 255 ? 255 : b) << 16) | ((g > 255 ? 255 : g) << 8) | (r > 255 ? 255 : r);

        heightBuf[idx] = 0.48 + shibo * 0.22 + fbm * 0.10;
        roughBuf[idx] = 0.36 + (1.0 - shibo) * 0.07 + rimT * 0.03; // 0.36..0.46 taut drumhead leather
      }
    }
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.25, 1, 1, true, W, H);
    return {
      map: toThreeTexture(colCanvas, true, 1, 1, true),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 8g. sasaLeafCutout: 庭園青竹上部の笹葉アルファカットアウト房 (512x512 RGBA Lancet Bamboo Leaves)
  function generateSasaLeafCutout(lut, leafBaseMaps) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);

    // 11 radiating lancet Sasa leaves with snow-dusted upper highlights
    const cx = W * 0.5, cy = H * 0.86;
    for (let i = 0; i < 11; i++) {
      const frac = (i / 10) - 0.5;
      const ang = -Math.PI * 0.5 + frac * 1.95 + (hash2D(i, 5, 313) - 0.5) * 0.12;
      const len = 185 + (1.0 - Math.abs(frac)) * 125 + hash2D(i, 9, 313) * 35;
      const wid = 26 + hash2D(i, 17, 313) * 10;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);

      // Twig stem
      ctx.strokeStyle = 'rgba(54, 98, 46, 1.0)';
      ctx.lineWidth = 4.0;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len * 0.24, 0);
      ctx.stroke();

      // Tapered lancet bamboo leaf blade
      const g = ctx.createLinearGradient(len * 0.16, -wid, len, wid);
      g.addColorStop(0.0, 'rgba(32, 92, 44, 1.0)');
      g.addColorStop(0.55, (i % 3 === 0) ? 'rgba(62, 134, 68, 1.0)' : 'rgba(46, 114, 54, 1.0)');
      g.addColorStop(1.0, (i % 4 === 1) ? 'rgba(138, 172, 198, 1.0)' : 'rgba(72, 146, 74, 1.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(len * 0.18, 0);
      ctx.quadraticCurveTo(len * 0.50, -wid, len, -2);
      ctx.lineTo(len + 8, 0);
      ctx.quadraticCurveTo(len * 0.50, wid, len * 0.18, 0);
      ctx.closePath();
      ctx.fill();

      // Central midrib vein
      ctx.strokeStyle = 'rgba(148, 204, 126, 0.72)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(len * 0.20, 0);
      ctx.lineTo(len * 0.94, 0);
      ctx.stroke();
      ctx.restore();
    }

    return {
      map: toThreeTexture(colCanvas, true, 1, 1, true),
      normalMap: leafBaseMaps.normalMap,
      roughnessMap: leafBaseMaps.roughnessMap
    };
  }

  // 9. 着物・羽織の伝統幾何学和柄6種 (512x512 x 6, ZERO text)
  function generateKimonoPattern(lut, patternIndex, sharedWeaveMaps) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');

    if (patternIndex === 0) {
      ctx.fillStyle = '#183a61';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = '#86b2df';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const R = 42.666, dx = R * 1.5, dy = R * Math.sqrt(3);
      for (let row = -2; row < 16; row++) {
        for (let col = -2; col < 12; col++) {
          const cx = col * dx;
          const cy = row * dy + ((col & 1) ? dy * 0.5 : 0);
          const vx = [cx + R, cx + R * 0.5, cx - R * 0.5, cx - R, cx - R * 0.5, cx + R * 0.5];
          const h = R * 0.866025;
          const vy = [cy, cy + h, cy + h, cy, cy - h, cy - h];
          ctx.lineWidth = 3.0;
          ctx.beginPath();
          ctx.moveTo(vx[0], vy[0]);
          for (let k = 1; k < 6; k++) ctx.lineTo(vx[k], vy[k]);
          ctx.closePath();
          ctx.stroke();

          ctx.lineWidth = 1.9;
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const k2 = (k + 1) % 6;
            const mx = (cx + vx[k] + vx[k2]) * 0.333333;
            const my = (cy + vy[k] + vy[k2]) * 0.333333;
            ctx.moveTo(cx, cy); ctx.lineTo(vx[k], vy[k]);
            ctx.moveTo(mx, my); ctx.lineTo(cx, cy);
            ctx.moveTo(mx, my); ctx.lineTo(vx[k], vy[k]);
            ctx.moveTo(mx, my); ctx.lineTo(vx[k2], vy[k2]);
          }
          ctx.stroke();
        }
      }
    } else if (patternIndex === 1) {
      const S = 64;
      for (let ry = 0; ry < 8; ry++) {
        for (let rx = 0; rx < 8; rx++) {
          const odd = (rx + ry) & 1;
          ctx.fillStyle = odd ? '#2f7c50' : '#195232';
          ctx.fillRect(rx * S, ry * S, S, S);
          ctx.strokeStyle = odd ? 'rgba(182,242,202,0.24)' : 'rgba(10,36,20,0.30)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          for (let t = 4; t < S; t += 8) {
            if (odd) {
              ctx.moveTo(rx * S + t, ry * S); ctx.lineTo(rx * S + t, (ry + 1) * S);
            } else {
              ctx.moveTo(rx * S, ry * S + t); ctx.lineTo((rx + 1) * S, ry * S + t);
            }
          }
          ctx.stroke();
        }
      }
    } else if (patternIndex === 2) {
      ctx.fillStyle = '#56204b';
      ctx.fillRect(0, 0, W, H);
      const R = 42;
      for (let row = -2; row < 19; row++) {
        const cy = row * 32;
        const xOff = (row & 1) ? 32 : 0;
        for (let col = -1; col < 10; col++) {
          const cx = col * 64 + xOff;
          ctx.fillStyle = '#56204b';
          ctx.beginPath(); ctx.arc(cx, cy, R, Math.PI, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#dca84e';
          ctx.lineWidth = 3.6;
          for (let ring = 3; ring >= 1; ring--) {
            ctx.beginPath(); ctx.arc(cx, cy, (R * ring) / 3.15, Math.PI, Math.PI * 2); ctx.stroke();
          }
        }
      }
    } else if (patternIndex === 3) {
      ctx.fillStyle = '#a34916';
      ctx.fillRect(0, 0, W, H);
      const colW = 32, pitchY = 64;
      for (let col = 0; col < 16; col++) {
        const x0 = col * colW;
        const dir = (col & 1) ? 1 : -1;
        for (let row = -2; row < 11; row++) {
          if ((row & 1) !== 0) continue;
          const y0 = row * pitchY;
          ctx.fillStyle = '#f2dcb8';
          ctx.beginPath();
          ctx.moveTo(x0, y0 + (dir > 0 ? 0 : 18));
          ctx.lineTo(x0 + colW, y0 + (dir > 0 ? 18 : 0));
          ctx.lineTo(x0 + colW, y0 + 33 + (dir > 0 ? 18 : 0));
          ctx.lineTo(x0, y0 + 33 + (dir > 0 ? 0 : 18));
          ctx.closePath();
          ctx.fill();
        }
      }
    } else if (patternIndex === 4) {
      ctx.fillStyle = '#911d2c';
      ctx.fillRect(0, 0, W, H);
      for (let gy = 0; gy < 8; gy++) {
        for (let gx = 0; gx < 8; gx++) {
          const jx = (hash2D(gx, gy, 401) - 0.5) * 18;
          const jy = (hash2D(gx, gy, 409) - 0.5) * 18;
          const rot = hash2D(gx, gy, 419) * Math.PI * 2;
          const cx = (gx + 0.5) * 64 + ((gy & 1) ? 14 : -14) + jx;
          const cy = (gy + 0.5) * 64 + jy;
          ctx.fillStyle = ((gx + gy) % 3 === 0) ? '#ffe6ec' : '#f4b8c3';
          for (let p = 0; p < 5; p++) {
            const a = rot + (p * Math.PI * 2) / 5;
            ctx.beginPath();
            ctx.arc(cx + Math.cos(a) * 10.5, cy + Math.sin(a) * 10.5, 7.6, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = '#ffd166';
          ctx.beginPath(); ctx.arc(cx, cy, 3.8, 0, Math.PI * 2); ctx.fill();
        }
      }
    } else {
      ctx.fillStyle = '#175661';
      ctx.fillRect(0, 0, W, H);
      const R = 32, dx = R * 1.5, dy = R * Math.sqrt(3);
      for (let row = -2; row < 14; row++) {
        for (let col = -2; col < 14; col++) {
          const cx = col * dx;
          const cy = row * dy + ((col & 1) ? dy * 0.5 : 0);
          for (let pass = 0; pass < 2; pass++) {
            const rr = pass === 0 ? R * 0.92 : R * 0.54;
            ctx.strokeStyle = pass === 0 ? '#ace0e8' : 'rgba(220, 248, 252, 0.68)';
            ctx.lineWidth = pass === 0 ? 3.2 : 2.0;
            ctx.beginPath();
            for (let k = 0; k < 6; k++) {
              const a = (k * Math.PI) / 3;
              const px = cx + Math.cos(a) * rr;
              const py = cy + Math.sin(a) * rr;
              if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.stroke();
          }
        }
      }
    }

    if (sharedWeaveMaps) {
      return {
        map: toThreeTexture(colCanvas, true, 2, 2),
        normalMap: sharedWeaveMaps.normalMap,
        roughnessMap: sharedWeaveMaps.roughnessMap
      };
    }

    const bufs = getScratchBuffers(W, H);
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;
    const baseRough = [0.58, 0.64, 0.68, 0.62, 0.54, 0.56][patternIndex] || 0.60;
    const isGoldSeigaiha = patternIndex === 2;
    const isIchimatsu = patternIndex === 1;

    for (let y = 0; y < 256; y++) {
      const lutRow = y * 256;
      const rowOff = y * W;
      const ySq = y >> 6;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + x];
        const thread = isIchimatsu
          ? ((((x >> 6) + ySq) & 1 ? (x & 3) : (y & 3)) < 2 ? 0.08 : -0.08)
          : ((((x >> 1) ^ (y >> 1)) & 1) ? 0.045 : -0.045);
        heightBuf[idx] = 0.5 + thread + fbm * 0.14;
        roughBuf[idx] = isGoldSeigaiha && (((x + y) & 15) < 4) ? 0.32 : (baseRough + (0.5 - fbm) * 0.08);
      }
    }
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.85, 2, 2, false, 256, 256);
    return {
      map: toThreeTexture(colCanvas, true, 2, 2),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 10. ヘアライン真鍮・鋼鉄・赤塗装金属 (512x512 Independent Normal/Roughness per finish)
  function generateBrushedMetal(lut, repX, repY, mode) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    let r0 = 232, g0 = 186, b0 = 82;
    if (mode === 'steel') { r0 = 214; g0 = 222; b0 = 232; }
    else if (mode === 'red_metal') { r0 = 212; g0 = 30; b0 = 36; }
    const isRed = mode === 'red_metal';
    const isSteel = mode === 'steel';

    for (let y = 0; y < 256; y++) {
      const lutRow = y * 256;
      const rowStreak = lut.base[lutRow + ((y * 7 + (isSteel ? 31 : 0)) & 255)];
      const rowOff = y * W;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const aniso = lut.fbm[lutRow + ((x >> 2) & 63)];
        const micro = lut.base[lutRow + x];
        const brush = 0.82 + rowStreak * 0.14 + aniso * 0.14 + (micro - 0.5) * 0.05;

        let r = (r0 * brush) | 0; if (r > 255) r = 255;
        let g = (g0 * brush) | 0; if (g > 255) g = 255;
        let b = (b0 * brush) | 0; if (b > 255) b = 255;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;

        heightBuf[idx] = 0.5 + (isRed ? aniso * 0.16 : rowStreak * 0.22 + aniso * 0.12);
        roughBuf[idx] = isRed ? (0.20 + (1 - aniso) * 0.12) : (isSteel ? (0.24 + (1 - rowStreak) * 0.14) : (0.18 + (1 - rowStreak) * 0.14));
      }
    }
    tilePeriodic32(cd32, W, H, 256, 256);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, isRed ? 0.9 : 1.45, repX, repY, false, 256, 256);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 11. 漆喰壁・御影石・燻し瓦・月夜の雪苔庭地面 (512x512 / 1024x1024)
  function generateStonePlaster(lut, size, repX, repY, variant) {
    const W = size, H = size;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;
    const per = size === 1024 ? 512 : 256;

    for (let y = 0; y < per; y++) {
      const syRow = ((y >> (size === 1024 ? 1 : 0)) & 255) * 256;
      const baseRow = (y & 255) * 256;
      const rowOff = y * W;
      for (let x = 0; x < per; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[syRow + ((x >> (size === 1024 ? 1 : 0)) & 255)];
        const fine = lut.base[baseRow + (x & 255)];

        if (variant === 'plaster') {
          const trowel = 0.84 + fbm * 0.16 + (fine - 0.5) * 0.04;
          let r = (218 * trowel) | 0; if (r > 255) r = 255;
          let g = (198 * trowel) | 0; if (g > 255) g = 255;
          let b = (168 * trowel) | 0; if (b > 255) b = 255;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          heightBuf[idx] = 0.5 + fbm * 0.24 + fine * 0.05;
          roughBuf[idx] = 0.84 + (1 - fbm) * 0.11;
        } else if (variant === 'kawara') {
          // Ribbed smoked clay kawara roof tiles (燻し瓦)
          const tileArch = SIN01_LUT[((x * 32) & 1023)];
          const rowOverlap = ((y & 63) < 5) ? 0.58 : 1.0;
          const sh = (0.62 + tileArch * 0.36 + (fbm - 0.5) * 0.14) * rowOverlap;
          let r = (54 * sh) | 0; if (r > 255) r = 255;
          let g = (62 * sh) | 0; if (g > 255) g = 255;
          let b = (78 * sh) | 0; if (b > 255) b = 255;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          heightBuf[idx] = (0.30 + tileArch * 0.52 + fbm * 0.08) * rowOverlap;
          roughBuf[idx] = 0.48 + (1.0 - tileArch) * 0.22;
        } else if (variant === 'snow_garden') {
          let snowBlend = (fbm - 0.34) * 3.1;
          if (snowBlend < 0.0) snowBlend = 0.0; else if (snowBlend > 1.0) snowBlend = 1.0;
          const micro = 0.88 + fine * 0.24;
          const r = ((16 + 34 * snowBlend) * micro) | 0;
          const g = ((30 + 38 * snowBlend) * micro) | 0;
          const b = ((24 + 84 * snowBlend) * micro) | 0;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          heightBuf[idx] = 0.32 + snowBlend * 0.36 + fbm * 0.22 + fine * 0.06;
          roughBuf[idx] = 0.86 - snowBlend * 0.20;
        } else {
          const speck = fine > 0.82 ? 1.18 : (fine < 0.18 ? 0.72 : 1.0);
          const shade = (0.64 + fbm * 0.34) * speck;
          let r = (118 * shade) | 0; if (r > 255) r = 255;
          let g = (122 * shade) | 0; if (g > 255) g = 255;
          let b = (132 * shade) | 0; if (b > 255) b = 255;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          heightBuf[idx] = 0.4 + fbm * 0.38 + (speck - 1.0) * 0.2;
          roughBuf[idx] = 0.74 + (1 - fbm) * 0.18;
        }
      }
    }
    tilePeriodic32(cd32, W, H, per, per);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, variant === 'kawara' ? 2.6 : 2.15, repX, repY, false, per, per);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 12. 庭園の池の濃紺水面 (512x512 Deep Night Pond Water)
  function generatePondWater(lut, repX, repY) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 256; y++) {
      const lutRow = y * 256;
      const rowOff = y * W;
      const vy2 = y * 4, vy5 = y * 8;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + x];
        const fShift = (fbm * 640) | 0;
        const w1 = SIN01_LUT[(x * 8 + vy2 + fShift) & 1023] * 2.0 - 1.0;
        const w2 = SIN01_LUT[(x * 4 - vy5 + fShift + 256) & 1023] * 2.0 - 1.0;
        const normWave = 0.5 + (w1 * 0.35 + w2 * 0.35 + fbm * 0.3) * 0.35;

        const r = (8 + normWave * 16) | 0;
        const g = (20 + normWave * 28) | 0;
        const b = (38 + normWave * 44) | 0;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
        heightBuf[idx] = normWave;
        roughBuf[idx] = 0.04 + (1.0 - normWave) * 0.06;
      }
    }
    tilePeriodic32(cd32, W, H, 256, 256);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 2.5, repX, repY, false, 256, 256);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 13. 羽織・帯用のちりめん織り布質感 (512x512 Chirimen Silk Crepe Weave)
  function generateOrganicWeave(lut, repX, repY) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 256; y++) {
      const lutRow = y * 256;
      const rowOff = y * W;
      const yHalf = y >> 1;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + x];
        const thread = (((x >> 1) + yHalf) & 1) ? 0.04 : -0.04;
        let val = ((0.90 + fbm * 0.10 + thread) * 255) | 0;
        if (val > 255) val = 255;
        cd32[idx] = 0xff000000 | (val << 16) | (val << 8) | val;
        heightBuf[idx] = 0.5 + fbm * 0.2 + thread * 1.4;
        roughBuf[idx] = 0.58 + (1 - fbm) * 0.20;
      }
    }
    tilePeriodic32(cd32, W, H, 256, 256);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.4, repX, repY, false, 256, 256);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 14. 参加者の肌専用マイクロマップ (512x512 Smooth Clay/Porcelain Skin)
  function generateSkinMicroMaps(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 256; y++) {
      const lutRow = y * 256;
      const rowOff = y * W;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + x];
        const r = (250 + fbm * 5) | 0;
        const g = (238 + fbm * 8) | 0;
        const b = (228 + fbm * 10) | 0;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
        heightBuf[idx] = 0.5 + fbm * 0.10;
        roughBuf[idx] = 0.46 + (1.0 - fbm) * 0.10;
      }
    }
    tilePeriodic32(cd32, W, H, 256, 256);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 0.42, 1, 1, false, 256, 256);
    return {
      map: toThreeTexture(colCanvas, true, 1, 1),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 15. 参加者の髪専用異方性ストリークマップ (512x512 Vertical Hair Strands)
  function generateHairStrandMaps(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 256; y++) {
      const yShift = (y >> 2) & 63;
      const fbmRow = y * 256;
      const rowOff = y * W;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const colStreak = lut.base[((x * 3) & 255) * 256 + yShift];
        const fbm = lut.fbm[fbmRow + x];
        const strand = SIN01_LUT[((x * 88 + fbm * 400) | 0) & 1023];
        let v = (242 * (0.78 + colStreak * 0.16 + strand * 0.12)) | 0;
        if (v > 255) v = 255;
        cd32[idx] = 0xff000000 | (v << 16) | (v << 8) | v;
        heightBuf[idx] = 0.36 + colStreak * 0.28 + strand * 0.24;
        roughBuf[idx] = 0.36 + (1.0 - strand) * 0.18;
      }
    }
    tilePeriodic32(cd32, W, H, 256, 256);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.6, 2, 1, false, 256, 256);
    return {
      map: toThreeTexture(colCanvas, true, 2, 1),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 16. 金屏風用の金箔押し格子目＆砂子霞テクスチャ (512x512 Gold Leaf Byobu)
  function generateGoldByobuLeaf(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 256; y++) {
      const foilRow = y >> 7;
      const seamY = (y & 127) < 3;
      const lutRow = y * 256;
      const rowOff = y * W;
      const yWave = y * 5;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const foilCol = x >> 7;
        const isSeam = seamY || ((x & 127) < 3);
        const fbm = lut.fbm[lutRow + x];
        const fine = lut.base[lutRow + x];
        const tileVar = 0.95 + ((foilCol * 3 + foilRow * 5) & 3) * 0.03;
        const cloudMist = SIN01_LUT[((yWave + fbm * 380) | 0) & 1023];
        const sunago = fine > 0.92 ? 1.09 : 1.0;

        const shade = tileVar * (0.86 + fbm * 0.16 + cloudMist * 0.08) * (isSeam ? 0.86 : 1.0) * sunago;
        let r = (230 * shade) | 0; if (r > 255) r = 255;
        let g = (182 * shade) | 0; if (g > 255) g = 255;
        let b = (74 * shade) | 0; if (b > 255) b = 255;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;

        heightBuf[idx] = (isSeam ? 0.64 : 0.50) + fbm * 0.12 + (sunago - 1.0) * 0.5;
        roughBuf[idx] = 0.22 + (1.0 - fbm) * 0.14;
      }
    }
    tilePeriodic32(cd32, W, H, 256, 256);
    ctx.putImageData(img, 0, 0);
    ctx.fillStyle = 'rgba(132, 92, 24, 0.18)';
    for (let k = 0; k < 5; k++) {
      ctx.beginPath();
      ctx.ellipse(90 + k * 95, 340 - (k % 2) * 55, 85, 24, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.15, 1, 1, false, 256, 256);
    return {
      map: toThreeTexture(colCanvas, true, 1, 1),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 17. マスクメロン用の立体網目コルク層 (512x512 Crown Muskmelon Raised Cork Net)
  function generateMelonNetMaps(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    const uGridLut = new Float32Array(W);
    for (let x = 0; x < 256; x++) {
      const ug = Math.abs(Math.sin((x / W) * Math.PI * 20.0));
      uGridLut[x] = ug < 0.16 ? (1.0 - ug / 0.16) * 0.85 : 0.0;
    }

    for (let y = 0; y < 256; y++) {
      const vg = Math.abs(Math.sin((y / H) * Math.PI * 16.0));
      const net3 = vg < 0.15 ? (1.0 - vg / 0.15) * 0.70 : 0.0;
      const lutRow = y * 256;
      const lutRow2 = ((y + 67) & 255) * 256;
      const rowOff = y * W;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const lx = (x + ((lut.fbm[lutRow + x] * 18) | 0)) & 255;
        const ly = (y + ((lut.fbm[lutRow2 + x] * 18) | 0)) & 255;
        const vorEdge = lut.ridge[ly * 256 + lx];
        const fine = lut.base[lutRow + x];

        const net1 = vorEdge < 0.24 ? (1.0 - vorEdge / 0.24) : 0.0;
        const net2 = uGridLut[x];
        let netMask = net1 > net2 ? net1 : net2;
        if (net3 > netMask) netMask = net3;
        const shade = 0.90 + fine * 0.16;

        const r = ((78 + 128 * netMask) * shade) | 0;
        const g = ((142 + 82 * netMask) * shade) | 0;
        const b = ((46 + 122 * netMask) * shade) | 0;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;

        heightBuf[idx] = 0.24 + netMask * 0.64 + fine * 0.04;
        roughBuf[idx] = 0.48 + netMask * 0.34;
      }
    }
    tilePeriodic32(cd32, W, H, 256, 256);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 3.1, 1, 1, false, 256, 256);
    return {
      map: toThreeTexture(colCanvas, true, 1, 1),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 18. 菰樽用の荒縄編み藁目 (512x512 Woven Straw & Festive Rope Bands, ZERO text)
  function generateKomodaruStraw(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 256; y++) {
      const strawRow = SIN01_LUT[((y * 84) | 0) & 1023];
      const isRedBand = (y > 92 && y < 120);
      const isBlackRope = (y > 122 && y < 142) || (y > 246 && y < 256);
      const lutRow = y * 256;
      const rowOff = y * W;

      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const d1 = ((x + y) & 127) - 64;
        const d2 = ((x - y + 512) & 127) - 64;
        const diagRope = (d1 > -8 && d1 < 8) || (d2 > -8 && d2 < 8);

        if (isBlackRope || diagRope) {
          const twist = SIN01_LUT[((x + y) * 73) & 1023];
          const v = (34 * (0.72 + twist * 0.42)) | 0;
          cd32[idx] = 0xff000000 | ((v - 4) << 16) | ((v - 2) << 8) | v;
          heightBuf[idx] = 0.76 + twist * 0.16;
          roughBuf[idx] = 0.78;
        } else if (isRedBand) {
          const fine = lut.base[lutRow + (x & 127)];
          const sh = 0.82 + strawRow * 0.22 + (fine - 0.5) * 0.08;
          let r = (186 * sh) | 0; if (r > 255) r = 255;
          const g = (32 * sh) | 0;
          const b = (34 * sh) | 0;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          heightBuf[idx] = 0.64 + strawRow * 0.14;
          roughBuf[idx] = 0.76;
        } else if ((x & 63) < 7) {
          const fbm = lut.fbm[lutRow + ((x >> 1) & 63)];
          const sh = 0.76 + fbm * 0.24;
          cd32[idx] = 0xff000000 | (((78 * sh) | 0) << 16) | (((140 * sh) | 0) << 8) | ((176 * sh) | 0);
          heightBuf[idx] = 0.68 + fbm * 0.12;
          roughBuf[idx] = 0.80;
        } else {
          const fbm = lut.fbm[lutRow + ((x >> 1) & 63)];
          const fine = lut.base[lutRow + (x & 127)];
          const sh = 0.76 + strawRow * 0.24 + fbm * 0.16 + (fine - 0.5) * 0.08;
          let r = (206 * sh) | 0; if (r > 255) r = 255;
          let g = (172 * sh) | 0; if (g > 255) g = 255;
          let b = (104 * sh) | 0; if (b > 255) b = 255;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          heightBuf[idx] = 0.36 + strawRow * 0.28 + fbm * 0.12;
          roughBuf[idx] = 0.82 + (1.0 - strawRow) * 0.08;
        }
      }
    }
    for (let y = 0; y < 256; y++) {
      const src = y * W;
      cd32.copyWithin(src + 256, src, src + 256);
      heightBuf.copyWithin(src + 256, src, src + 256);
      roughBuf.copyWithin(src + 256, src, src + 256);
      const dst = (511 - y) * W;
      cd32.copyWithin(dst, src, src + W);
      heightBuf.copyWithin(dst, src, src + W);
      roughBuf.copyWithin(dst, src, src + W);
    }
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 2.6, 1, 1, false, W, H);
    return {
      map: toThreeTexture(colCanvas, true, 1, 1),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 19. 黒松の亀甲状樹皮マップ (512x512 Rugged Japanese Black Pine Bark)
  function generatePineBarkMaps(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 512; y++) {
      const lyBase = (y >> 1) & 255;
      const lutRow = (y & 255) * 256;
      const rowOff = y * W;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + x];
        const fine = lut.base[lutRow + x];
        const wIdx = (((lyBase + ((fbm * 12) | 0)) & 255) * 256) + ((x + ((fbm * 16) | 0)) & 255);
        let plate = lut.ridge[wIdx] * 2.8;
        if (plate > 1.0) plate = 1.0;
        const shade = 0.78 + lut.cellVal[wIdx] * 0.28 + (fine - 0.5) * 0.12;

        const r = ((24 + 40 * plate) * shade) | 0;
        const g = ((18 + 30 * plate) * shade) | 0;
        const b = ((15 + 25 * plate) * shade) | 0;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;

        heightBuf[idx] = 0.14 + plate * 0.68 + fbm * 0.14;
        roughBuf[idx] = 0.84 + (1.0 - plate) * 0.10;
      }
    }
    tilePeriodic32(cd32, W, H, 256, 512);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 3.2, 2, 3, false, 256, 512);
    return {
      map: toThreeTexture(colCanvas, true, 2, 3),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 20. 黒松の松葉房アルファカットアウト (512x512 RGBA Radiating Needle Tufts)
  function generatePineFoliageCutout(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);

    const cx = W * 0.5, cy = H * 0.5;
    const coreGrad = ctx.createRadialGradient(cx, cy - 16, 18, cx, cy, W * 0.39);
    coreGrad.addColorStop(0.0, 'rgba(42, 88, 48, 1.0)');
    coreGrad.addColorStop(0.65, 'rgba(28, 68, 38, 1.0)');
    coreGrad.addColorStop(1.0, 'rgba(20, 50, 30, 1.0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath(); ctx.arc(cx, cy, W * 0.38, 0, Math.PI * 2); ctx.fill();

    ctx.lineCap = 'round';
    for (let i = 0; i < 145; i++) {
      const ang = (i / 145) * Math.PI * 2 + (hash2D(i, 3, 811) - 0.5) * 0.08;
      const rStart = W * (0.14 + hash2D(i, 7, 811) * 0.18);
      const rEnd = W * (0.40 + hash2D(i, 13, 811) * 0.09);
      const isUpper = Math.sin(ang) < -0.15;
      const green = (58 + hash2D(i, 19, 811) * 44) | 0;
      ctx.strokeStyle = (isUpper && i % 4 === 0)
        ? 'rgba(136, 168, 196, 0.96)'
        : 'rgba(' + ((green * 0.44) | 0) + ',' + green + ',' + ((green * 0.56) | 0) + ',1.0)';
      ctx.lineWidth = 5.5 + hash2D(i, 29, 811) * 4.0;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * rStart, cy + Math.sin(ang) * rStart);
      ctx.lineTo(cx + Math.cos(ang) * rEnd, cy + Math.sin(ang) * rEnd);
      ctx.stroke();
    }

    const bufs = getScratchBuffers(W, H);
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;
    for (let y = 0; y < 256; y++) {
      const lutRow = y * 256;
      const rowOff = y * W;
      for (let x = 0; x < 256; x++) {
        const fbm = lut.fbm[lutRow + x];
        heightBuf[rowOff + x] = 0.45 + fbm * 0.35;
        roughBuf[rowOff + x] = 0.66 + (1.0 - fbm) * 0.18;
      }
    }
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 2.0, 1, 1, true, 256, 256);
    return {
      map: toThreeTexture(colCanvas, true, 1, 1, true),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 21. 施釉陶器・白磁専用マイクロ質感マップ (512x512 ONLY for glazed ceramic tableware & ceramic balls!)
  function generateCeramicMicroMaps(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 256; y++) {
      const lutRow = y * 256;
      const rowOff = y * W;
      const wheelRing = SIN01_LUT[((y * 28) | 0) & 1023] * 0.04;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + x];
        const v = (244 + fbm * 10) | 0;
        const b = (238 + fbm * 12) | 0;
        cd32[idx] = 0xff000000 | (b << 16) | (v << 8) | v;
        heightBuf[idx] = 0.5 + fbm * 0.10 + wheelRing;
        roughBuf[idx] = 0.15 + (1.0 - fbm) * 0.10;
      }
    }
    tilePeriodic32(cd32, W, H, 256, 256);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 0.75, 1, 1, false, 256, 256);
    return {
      map: toThreeTexture(colCanvas, true, 1, 1),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 22. 煎茶水面専用テクスチャ (512x512 Warm Jade-Green Sencha Liquid Surface)
  function generateGreenTeaSurface(lut, rippleNormalMap) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const roughCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const rCtx = roughCanvas.getContext('2d');

    const g = ctx.createRadialGradient(256, 256, 24, 256, 256, 256);
    g.addColorStop(0.0, '#78b83c');
    g.addColorStop(0.72, '#5a9c28');
    g.addColorStop(1.0, '#3e7418');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    rCtx.fillStyle = '#181818'; // roughness ~0.09 liquid sheen
    rCtx.fillRect(0, 0, W, H);

    return {
      map: toThreeTexture(colCanvas, true, 1, 1, true),
      normalMap: rippleNormalMap,
      roughnessMap: toThreeTexture(roughCanvas, false, 1, 1, true)
    };
  }

  // 23. 正面クリアなフレネル調ガラスドームテクスチャ (512x512)
  function generateGlassDomeFresnelTexture() {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const alphaCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const aCtx = alphaCanvas.getContext('2d');

    ctx.fillStyle = '#eaf7ff';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(204, 152, 44, 72, -0.52, -0.8, 1.3);
    ctx.stroke();

    const sb = getScratchBuffers(W, H, aCtx);
    const aImg = sb.roughImg;
    const ad32 = sb.rough32;
    const rimPacked = 0xff000000 | (88 << 16) | (88 << 8) | 88;
    ad32.fill(rimPacked);
    for (let y = 0; y < H; y++) {
      const ny = (y - 256) / 256.0;
      const nySq = ny * ny;
      const hy = ny + 0.40;
      const hySq = hy * hy;
      const inSpecY = ny < -0.08 && ny > -0.74;
      const rowOff = y * W;
      for (let x = 128; x < 384; x++) {
        const nx = (x - 256) / 128.0;
        let r = Math.sqrt(nx * nx + nySq);
        if (r > 0.96) r = 0.96;
        const rn = r / 0.96;
        let alpha = 0.035 + (rn * rn * rn) * 0.30;

        if (inSpecY && nx < -0.10 && nx > -0.78) {
          const hx = nx + 0.42;
          const arcDist = Math.abs(Math.sqrt(hx * hx + hySq) - 0.34);
          if (arcDist < 0.075) {
            alpha += (1.0 - arcDist / 0.075) * 0.50;
            if (alpha > 0.70) alpha = 0.70;
          }
        }

        const av = (alpha * 255) | 0;
        ad32[rowOff + x] = 0xff000000 | (av << 16) | (av << 8) | av;
      }
    }
    aCtx.putImageData(aImg, 0, 0);

    return {
      map: toThreeTexture(colCanvas, true, 1, 1, true),
      alphaMap: toThreeTexture(alphaCanvas, false, 1, 1, true)
    };
  }

  // 24. 提灯グローハロー・スポットライト光束コーン・夜池暖色反射ハロー (256x256)
  function generateLanternHaloTexture() {
    const S = 256;
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, S, S);
    const g = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.04, S * 0.5, S * 0.5, S * 0.5);
    g.addColorStop(0.0, 'rgba(255, 212, 122, 0.64)');
    g.addColorStop(0.28, 'rgba(255, 178, 72, 0.42)');
    g.addColorStop(0.64, 'rgba(255, 128, 30, 0.14)');
    g.addColorStop(1.0, 'rgba(255, 108, 18, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return toThreeTexture(c, true, 1, 1, true);
  }

  function generateSpotlightConeTextures() {
    const S = 256;
    const colC = makeCanvas(S, S);
    const alpC = makeCanvas(S, S);
    const cCtx = colC.getContext('2d');
    const aCtx = alpC.getContext('2d');

    const cg = cCtx.createLinearGradient(0, 0, 0, S);
    cg.addColorStop(0.0, '#fff6df');
    cg.addColorStop(0.55, '#ffe6ad');
    cg.addColorStop(1.0, '#ffc966');
    cCtx.fillStyle = cg;
    cCtx.fillRect(0, 0, S, S);

    // Smooth vertical fade at both ends so cone cylinder has zero hard edges
    const ag = aCtx.createLinearGradient(0, 0, 0, S);
    ag.addColorStop(0.0, 'rgb(0,0,0)');
    ag.addColorStop(0.18, 'rgb(220,220,220)');
    ag.addColorStop(0.62, 'rgb(165,165,165)');
    ag.addColorStop(1.0, 'rgb(0,0,0)');
    aCtx.fillStyle = ag;
    aCtx.fillRect(0, 0, S, S);

    return {
      map: toThreeTexture(colC, true, 1, 1, true),
      alphaMap: toThreeTexture(alpC, false, 1, 1, true)
    };
  }

  function generatePondReflectionTexture() {
    const S = 256;
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, S, S);
    // Shimmering horizontal water-ripple streaks inside a soft radial falloff
    for (let i = 0; i < 22; i++) {
      const y = 32 + i * 9;
      const t = 1.0 - Math.abs((y - 128) / 104);
      if (t <= 0) continue;
      const w = (36 + t * 76) * (0.82 + (i % 3) * 0.12);
      const g = ctx.createRadialGradient(128, y, 2, 128, y, w);
      g.addColorStop(0.0, 'rgba(255, 198, 96, ' + (0.48 * t).toFixed(3) + ')');
      g.addColorStop(0.55, 'rgba(255, 136, 38, ' + (0.24 * t).toFixed(3) + ')');
      g.addColorStop(1.0, 'rgba(255, 100, 20, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(128 - w, y - 6, w * 2, 12);
    }
    return toThreeTexture(c, true, 1, 1, true);
  }

  // Two-pass vector illustration painter (bold contour + drop shadow + gloss highlights, ZERO text!)
  function paintMotifShapes(ctx, motifId, r, isOutlinePass) {
    const outlineCol = '#23120b';
    const lw = r * 0.13;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const fillOrOutline = function (fillColor) {
      if (isOutlinePass) {
        ctx.fillStyle = outlineCol;
        ctx.strokeStyle = outlineCol;
        ctx.lineWidth = lw;
        ctx.stroke();
        ctx.fill();
      } else {
        ctx.fillStyle = fillColor;
        ctx.fill();
      }
    };

    const strokeOrOutline = function (strokeColor, width) {
      ctx.lineWidth = isOutlinePass ? (width + lw) : width;
      ctx.strokeStyle = isOutlinePass ? outlineCol : strokeColor;
      ctx.stroke();
    };

    switch (motifId) {
      case 'mikan': {
        ctx.beginPath(); ctx.ellipse(0, r * 0.10, r * 0.76, r * 0.62, 0, 0, Math.PI * 2); fillOrOutline('#ff850d');
        ctx.beginPath(); ctx.ellipse(r * 0.20, -r * 0.54, r * 0.30, r * 0.14, -0.35, 0, Math.PI * 2); fillOrOutline('#269e38');
        ctx.beginPath(); ctx.arc(0, -r * 0.48, r * 0.12, 0, Math.PI * 2); fillOrOutline('#1f822e');
        if (!isOutlinePass) {
          ctx.fillStyle = '#e06300';
          ctx.beginPath(); ctx.ellipse(0, r * 0.26, r * 0.64, r * 0.40, 0, 0.15, Math.PI - 0.15); ctx.fill();
          ctx.fillStyle = '#ff9c24';
          ctx.beginPath(); ctx.ellipse(0, r * 0.04, r * 0.66, r * 0.48, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fff0b8';
          ctx.beginPath(); ctx.ellipse(-r * 0.26, -r * 0.14, r * 0.22, r * 0.12, -0.42, 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
      case 'ichigo': {
        ctx.beginPath();
        ctx.moveTo(0, r * 0.78);
        ctx.bezierCurveTo(-r * 0.82, r * 0.28, -r * 0.76, -r * 0.46, 0, -r * 0.36);
        ctx.bezierCurveTo(r * 0.76, -r * 0.46, r * 0.82, r * 0.28, 0, r * 0.78);
        fillOrOutline('#e61c38');
        for (let k = -2; k <= 2; k++) {
          ctx.beginPath(); ctx.ellipse(k * r * 0.17, -r * 0.46, r * 0.16, r * 0.24, k * 0.36, 0, Math.PI * 2); fillOrOutline('#259e3e');
        }
        if (!isOutlinePass) {
          ctx.fillStyle = '#ff7588';
          ctx.beginPath(); ctx.ellipse(-r * 0.26, -r * 0.04, r * 0.13, r * 0.24, -0.25, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffe052';
          const seeds = [[-0.28, -0.05], [0.28, -0.05], [0, 0.12], [-0.23, 0.32], [0.23, 0.32], [0, 0.52]];
          for (let i = 0; i < seeds.length; i++) {
            ctx.beginPath(); ctx.ellipse(seeds[i][0] * r, seeds[i][1] * r, r * 0.06, r * 0.09, 0, 0, Math.PI * 2); ctx.fill();
          }
        }
        break;
      }
      case 'crown': {
        ctx.beginPath();
        ctx.moveTo(-r * 0.72, r * 0.48);
        ctx.lineTo(-r * 0.80, -r * 0.34);
        ctx.lineTo(-r * 0.35, r * 0.06);
        ctx.lineTo(0, -r * 0.60);
        ctx.lineTo(r * 0.35, r * 0.06);
        ctx.lineTo(r * 0.80, -r * 0.34);
        ctx.lineTo(r * 0.72, r * 0.48);
        ctx.closePath();
        fillOrOutline('#f7b512');
        const tips = [[-0.80, -0.38], [0, -0.64], [0.80, -0.38]];
        for (let i = 0; i < tips.length; i++) {
          ctx.beginPath(); ctx.arc(tips[i][0] * r, tips[i][1] * r, r * 0.13, 0, Math.PI * 2); fillOrOutline('#ffe36e');
        }
        if (!isOutlinePass) {
          ctx.fillStyle = '#ffd644';
          ctx.strokeStyle = '#23120b';
          ctx.lineWidth = r * 0.055;
          ctx.beginPath(); ctx.rect(-r * 0.70, r * 0.30, r * 1.40, r * 0.18); ctx.fill(); ctx.stroke();
          const jewels = [[0, 0.12, 0.15, '#e61c38'], [-0.42, 0.16, 0.105, '#1c78e6'], [0.42, 0.16, 0.105, '#1c78e6']];
          for (let j = 0; j < jewels.length; j++) {
            ctx.fillStyle = jewels[j][3];
            ctx.beginPath(); ctx.arc(jewels[j][0] * r, jewels[j][1] * r, jewels[j][2] * r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          }
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(-r * 0.05, r * 0.07, r * 0.045, 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
      case 'ringo': {
        ctx.beginPath(); ctx.rect(-r * 0.06, -r * 0.72, r * 0.12, r * 0.38); fillOrOutline('#6b3816');
        ctx.beginPath(); ctx.ellipse(r * 0.25, -r * 0.56, r * 0.28, r * 0.14, -0.35, 0, Math.PI * 2); fillOrOutline('#2ca33d');
        ctx.beginPath();
        ctx.arc(-r * 0.23, r * 0.12, r * 0.52, 0, Math.PI * 2);
        ctx.arc(r * 0.23, r * 0.12, r * 0.52, 0, Math.PI * 2);
        fillOrOutline('#e01e2b');
        if (!isOutlinePass) {
          ctx.fillStyle = '#fff0f2';
          ctx.beginPath(); ctx.ellipse(-r * 0.38, -r * 0.08, r * 0.13, r * 0.23, -0.3, 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
      case 'daruma': {
        ctx.beginPath(); ctx.ellipse(0, r * 0.06, r * 0.71, r * 0.76, 0, 0, Math.PI * 2); fillOrOutline('#d91e26');
        if (!isOutlinePass) {
          ctx.fillStyle = '#fde6c4';
          ctx.strokeStyle = '#23120b';
          ctx.lineWidth = r * 0.055;
          ctx.beginPath(); ctx.ellipse(0, -r * 0.15, r * 0.50, r * 0.35, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#1a1212';
          ctx.beginPath(); ctx.arc(-r * 0.20, -r * 0.14, r * 0.12, 0, Math.PI * 2); ctx.arc(r * 0.20, -r * 0.14, r * 0.12, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(-r * 0.23, -r * 0.18, r * 0.045, 0, Math.PI * 2); ctx.arc(r * 0.17, -r * 0.18, r * 0.045, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#23120b';
          ctx.lineWidth = r * 0.065;
          ctx.beginPath(); ctx.arc(-r * 0.20, -r * 0.15, r * 0.18, -Math.PI * 0.85, -Math.PI * 0.2); ctx.stroke();
          ctx.beginPath(); ctx.arc(r * 0.20, -r * 0.15, r * 0.18, -Math.PI * 0.8, -Math.PI * 0.15); ctx.stroke();
          ctx.fillStyle = '#f7be28';
          for (let b = 0; b < 3; b++) {
            ctx.beginPath(); ctx.ellipse(0, r * (0.31 + b * 0.145), r * (0.38 - b * 0.07), r * 0.05, 0, 0, Math.PI * 2); ctx.fill();
          }
        }
        break;
      }
      case 'tai': {
        ctx.beginPath(); ctx.moveTo(-r * 0.22, -r * 0.36); ctx.lineTo(r * 0.08, -r * 0.62); ctx.lineTo(r * 0.26, -r * 0.32); ctx.closePath(); fillOrOutline('#d92929');
        ctx.beginPath(); ctx.moveTo(r * 0.42, 0); ctx.lineTo(r * 0.82, -r * 0.40); ctx.lineTo(r * 0.68, 0); ctx.lineTo(r * 0.82, r * 0.40); ctx.closePath(); fillOrOutline('#f03535');
        ctx.beginPath(); ctx.ellipse(-r * 0.08, 0, r * 0.64, r * 0.46, 0, 0, Math.PI * 2); fillOrOutline('#f23838');
        if (!isOutlinePass) {
          ctx.fillStyle = '#ff9e96';
          ctx.beginPath(); ctx.ellipse(-r * 0.06, r * 0.15, r * 0.44, r * 0.22, 0, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(130, 18, 18, 0.45)';
          ctx.lineWidth = r * 0.04;
          for (let sx = -1; sx <= 1; sx++) {
            ctx.beginPath(); ctx.arc(sx * r * 0.16, 0, r * 0.11, -0.7, 0.7); ctx.stroke();
          }
          ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-r * 0.38, -r * 0.10, r * 0.125, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#181414'; ctx.beginPath(); ctx.arc(-r * 0.39, -r * 0.10, r * 0.085, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-r * 0.41, -r * 0.13, r * 0.035, 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
      case 'taiko': {
        ctx.beginPath(); ctx.ellipse(0, r * 0.12, r * 0.68, r * 0.56, 0, 0, Math.PI * 2); fillOrOutline('#a82e14');
        ctx.beginPath(); ctx.ellipse(0, -r * 0.08, r * 0.60, r * 0.40, 0, 0, Math.PI * 2); fillOrOutline('#fbf0d9');
        if (!isOutlinePass) {
          ctx.strokeStyle = '#23120b'; ctx.lineWidth = r * 0.055;
          ctx.beginPath(); ctx.ellipse(0, -r * 0.08, r * 0.60, r * 0.40, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = '#23120b';
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2;
            ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.52, -r * 0.08 + Math.sin(a) * r * 0.33, r * 0.042, 0, Math.PI * 2); ctx.fill();
          }
          ctx.strokeStyle = '#f2b71d'; ctx.lineWidth = r * 0.055;
          ctx.beginPath(); ctx.arc(0, r * 0.44, r * 0.11, 0, Math.PI * 2); ctx.stroke();
        }
        break;
      }
      case 'cake': {
        ctx.beginPath(); ctx.rect(-r * 0.62, -r * 0.10, r * 1.24, r * 0.64); fillOrOutline('#f2bf5e');
        ctx.beginPath();
        ctx.moveTo(-r * 0.64, -r * 0.16); ctx.lineTo(r * 0.14, -r * 0.44); ctx.lineTo(r * 0.64, -r * 0.16);
        ctx.lineTo(r * 0.64, r * 0.06); ctx.lineTo(-r * 0.64, r * 0.06); ctx.closePath();
        fillOrOutline('#ffffff');
        ctx.beginPath(); ctx.ellipse(0, -r * 0.48, r * 0.22, r * 0.26, 0, 0, Math.PI * 2); fillOrOutline('#e61c38');
        if (!isOutlinePass) {
          ctx.fillStyle = '#ffffff'; ctx.fillRect(-r * 0.60, r * 0.18, r * 1.20, r * 0.14);
          ctx.fillStyle = '#e61c38'; ctx.fillRect(-r * 0.60, r * 0.22, r * 1.20, r * 0.06);
          ctx.strokeStyle = '#23120b'; ctx.lineWidth = r * 0.05;
          ctx.strokeRect(-r * 0.62, -r * 0.12, r * 1.24, r * 0.66);
          ctx.fillStyle = '#28a442'; ctx.beginPath(); ctx.ellipse(0, -r * 0.72, r * 0.18, r * 0.08, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ff9aa8'; ctx.beginPath(); ctx.arc(-r * 0.07, -r * 0.54, r * 0.055, 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
      case 'suzu': {
        ctx.beginPath(); ctx.arc(0, -r * 0.62, r * 0.13, 0, Math.PI * 2); fillOrOutline('#d98a00');
        ctx.beginPath(); ctx.arc(0, r * 0.60, r * 0.18, 0, Math.PI * 2); fillOrOutline('#e02424');
        ctx.beginPath(); ctx.arc(0, -r * 0.02, r * 0.62, 0, Math.PI * 2); fillOrOutline('#f5b916');
        ctx.beginPath(); ctx.rect(-r * 0.66, -r * 0.11, r * 1.32, r * 0.17); fillOrOutline('#ffe066');
        if (!isOutlinePass) {
          ctx.strokeStyle = '#23120b'; ctx.lineWidth = r * 0.05;
          ctx.strokeRect(-r * 0.66, -r * 0.11, r * 1.32, r * 0.17);
          ctx.fillStyle = '#2e1808';
          ctx.beginPath(); ctx.arc(0, r * 0.26, r * 0.14, 0, Math.PI * 2); ctx.fill();
          ctx.fillRect(-r * 0.055, r * 0.26, r * 0.11, r * 0.34);
          ctx.fillStyle = '#fff5bd';
          ctx.beginPath(); ctx.ellipse(-r * 0.26, -r * 0.30, r * 0.18, r * 0.10, -0.5, 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
      case 'melon': {
        ctx.beginPath(); ctx.rect(-r * 0.07, -r * 0.70, r * 0.14, r * 0.26); fillOrOutline('#498a26');
        ctx.beginPath(); ctx.rect(-r * 0.36, -r * 0.75, r * 0.72, r * 0.12); fillOrOutline('#498a26');
        ctx.beginPath(); ctx.arc(0, r * 0.10, r * 0.64, 0, Math.PI * 2); fillOrOutline('#63b538');
        if (!isOutlinePass) {
          ctx.strokeStyle = '#d4f2b6'; ctx.lineWidth = r * 0.068;
          for (let k = -1; k <= 1; k++) {
            ctx.beginPath(); ctx.ellipse(0, r * 0.10, r * (0.24 + Math.abs(k) * 0.27), r * 0.59, k * 0.34, 0, Math.PI * 2); ctx.stroke();
          }
          ctx.beginPath(); ctx.moveTo(-r * 0.58, r * 0.10); ctx.lineTo(r * 0.58, r * 0.10); ctx.stroke();
        }
        break;
      }
      case 'pudding': {
        ctx.beginPath(); ctx.ellipse(0, r * 0.54, r * 0.76, r * 0.19, 0, 0, Math.PI * 2); fillOrOutline('#f0f4fa');
        ctx.beginPath();
        ctx.moveTo(-r * 0.60, r * 0.50); ctx.lineTo(-r * 0.39, -r * 0.28); ctx.lineTo(r * 0.39, -r * 0.28); ctx.lineTo(r * 0.60, r * 0.50);
        ctx.closePath();
        fillOrOutline('#ffc926');
        ctx.beginPath(); ctx.arc(0, -r * 0.48, r * 0.17, 0, Math.PI * 2); fillOrOutline('#e61c38');
        if (!isOutlinePass) {
          ctx.strokeStyle = '#23120b'; ctx.lineWidth = r * 0.048;
          ctx.beginPath(); ctx.ellipse(0, r * 0.54, r * 0.76, r * 0.19, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = '#6b2c0e';
          ctx.beginPath();
          ctx.moveTo(-r * 0.44, -r * 0.05); ctx.lineTo(-r * 0.39, -r * 0.30); ctx.lineTo(r * 0.39, -r * 0.30); ctx.lineTo(r * 0.44, -r * 0.05);
          ctx.quadraticCurveTo(r * 0.20, r * 0.06, 0, -r * 0.03);
          ctx.quadraticCurveTo(-r * 0.20, r * 0.07, -r * 0.44, -r * 0.05);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-r * 0.05, -r * 0.52, r * 0.05, 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
      case 'ebi': {
        ctx.beginPath(); ctx.arc(0, r * 0.04, r * 0.43, -Math.PI * 0.85, Math.PI * 0.55); strokeOrOutline('#f24424', r * 0.40);
        ctx.beginPath(); ctx.ellipse(-r * 0.12, r * 0.54, r * 0.24, r * 0.15, 0.5, 0, Math.PI * 2); fillOrOutline('#d92114');
        if (!isOutlinePass) {
          ctx.strokeStyle = '#ffe0cc'; ctx.lineWidth = r * 0.085;
          for (let a = -2.0; a < 1.3; a += 0.72) {
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * r * 0.24, r * 0.04 + Math.sin(a) * r * 0.24);
            ctx.lineTo(Math.cos(a) * r * 0.59, r * 0.04 + Math.sin(a) * r * 0.59);
            ctx.stroke();
          }
          ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-r * 0.42, -r * 0.22, r * 0.10, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#181414'; ctx.beginPath(); ctx.arc(-r * 0.43, -r * 0.22, r * 0.068, 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
      case 'budo': {
        ctx.beginPath(); ctx.rect(-r * 0.05, -r * 0.74, r * 0.10, r * 0.26); fillOrOutline('#6b3816');
        ctx.beginPath(); ctx.ellipse(r * 0.20, -r * 0.56, r * 0.28, r * 0.14, -0.3, 0, Math.PI * 2); fillOrOutline('#2ca33d');
        const rows = [[-0.37, -0.24], [0, -0.24], [0.37, -0.24], [-0.21, 0.08], [0.21, 0.08], [0, 0.40]];
        for (let i = 0; i < rows.length; i++) {
          ctx.beginPath(); ctx.arc(rows[i][0] * r, rows[i][1] * r, r * 0.24, 0, Math.PI * 2); fillOrOutline('#7624bd');
        }
        if (!isOutlinePass) {
          ctx.strokeStyle = '#23120b'; ctx.lineWidth = r * 0.042;
          for (let i = 0; i < rows.length; i++) {
            ctx.beginPath(); ctx.arc(rows[i][0] * r, rows[i][1] * r, r * 0.24, 0, Math.PI * 2); ctx.stroke();
            ctx.fillStyle = '#d494ff';
            ctx.beginPath(); ctx.arc((rows[i][0] - 0.07) * r, (rows[i][1] - 0.07) * r, r * 0.075, 0, Math.PI * 2); ctx.fill();
          }
        }
        break;
      }
      case 'kasa': {
        ctx.beginPath(); ctx.moveTo(0, -r * 0.62); ctx.lineTo(0, r * 0.54); ctx.arc(-r * 0.13, r * 0.54, r * 0.13, 0, Math.PI); strokeOrOutline('#7d451b', r * 0.12);
        ctx.beginPath(); ctx.arc(0, -r * 0.04, r * 0.70, Math.PI, 0); ctx.closePath(); fillOrOutline('#e0222d');
        if (!isOutlinePass) {
          ctx.fillStyle = '#fff5e0';
          ctx.beginPath(); ctx.moveTo(0, -r * 0.74); ctx.lineTo(-r * 0.28, -r * 0.04); ctx.lineTo(r * 0.28, -r * 0.04); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = '#23120b'; ctx.lineWidth = r * 0.048;
          ctx.beginPath(); ctx.arc(0, -r * 0.04, r * 0.70, Math.PI, 0); ctx.closePath(); ctx.stroke();
        }
        break;
      }
      case 'sensu': {
        ctx.beginPath(); ctx.moveTo(0, r * 0.56); ctx.arc(0, r * 0.56, r * 1.15, -Math.PI * 0.81, -Math.PI * 0.19); ctx.closePath(); fillOrOutline('#f7ba24');
        ctx.beginPath(); ctx.arc(0, r * 0.56, r * 0.14, 0, Math.PI * 2); fillOrOutline('#8a3b14');
        if (!isOutlinePass) {
          ctx.strokeStyle = '#d9232e'; ctx.lineWidth = r * 0.13;
          ctx.beginPath(); ctx.arc(0, r * 0.56, r * 1.04, -Math.PI * 0.80, -Math.PI * 0.20); ctx.stroke();
          ctx.strokeStyle = '#5c280c'; ctx.lineWidth = r * 0.052;
          for (let k = -2; k <= 2; k++) {
            const ang = -Math.PI * 0.5 + k * 0.23;
            ctx.beginPath(); ctx.moveTo(0, r * 0.56); ctx.lineTo(Math.cos(ang) * r * 1.10, r * 0.56 + Math.sin(ang) * r * 1.10); ctx.stroke();
          }
        }
        break;
      }
    }
  }

  function paintMotifIllustration(ctx, motifId, r) {
    ctx.save();
    ctx.translate(0, r * 0.065);
    ctx.globalAlpha = 0.20;
    paintMotifShapes(ctx, motifId, r, true);
    ctx.restore();

    ctx.save();
    paintMotifShapes(ctx, motifId, r, true);
    ctx.restore();

    ctx.save();
    paintMotifShapes(ctx, motifId, r, false);
    ctx.restore();
  }

  // High-contrast Motif Textures: 'ball' (1024x1024), 'tile_unlit' (512x512 subdued aged washi), 'tile_lit' (512x512 radiant gold sunago + 30px double vermilion-gold frame)
  function generateMotifTexture(motifId, styleMode) {
    if (styleMode === 'ball') {
      const W = 1024, H = 1024;
      const canvas = makeCanvas(W, H);
      const ctx = canvas.getContext('2d');
      const isCrown = motifId === 'crown';
      const bandColor = MOTIF_BAND_COLORS[motifId] || '#c92a2a';

      const grad = ctx.createLinearGradient(0, 0, 0, H);
      if (isCrown) {
        grad.addColorStop(0.0, '#ffe47a');
        grad.addColorStop(0.5, '#fff9de');
        grad.addColorStop(1.0, '#dea318');
      } else {
        grad.addColorStop(0.0, '#f4e9d4');
        grad.addColorStop(0.5, '#ffffff');
        grad.addColorStop(1.0, '#e3d1b3');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = bandColor;
      ctx.fillRect(0, 0, W, 124);
      ctx.fillRect(0, H - 124, W, 124);

      ctx.fillStyle = isCrown ? '#fff2a6' : '#d4af6a';
      ctx.fillRect(0, 120, W, 12);
      ctx.fillRect(0, H - 132, W, 12);

      ctx.save();
      ctx.translate(512, 512);
      ctx.scale(0.5, 1.0);

      ctx.fillStyle = isCrown ? '#fff6c9' : '#ffffff';
      ctx.beginPath(); ctx.arc(0, 0, 424, 0, Math.PI * 2); ctx.fill();

      ctx.lineWidth = isCrown ? 26 : 22;
      ctx.strokeStyle = isCrown ? '#d98a00' : bandColor;
      ctx.stroke();

      if (isCrown) {
        ctx.lineWidth = 12;
        ctx.strokeStyle = '#f7be16';
        ctx.beginPath(); ctx.arc(0, 0, 392, 0, Math.PI * 2); ctx.stroke();
      }

      paintMotifIllustration(ctx, motifId, 346);
      ctx.restore();

      return toThreeTexture(canvas, true, 1, 1);
    }

    const W = 512, H = 512;
    const canvas = makeCanvas(W, H);
    const ctx = canvas.getContext('2d');
    const isLit = styleMode === 'tile_lit';

    if (isLit) {
      // High-luminance cream-gold background + gold-leaf sunago flecks + 30px vermilion-gold double border
      const bg = ctx.createRadialGradient(256, 256, 24, 256, 256, 350);
      bg.addColorStop(0.0, '#fffef2');
      bg.addColorStop(0.58, '#ffd43b');
      bg.addColorStop(1.0, '#eb7d00');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Gold-leaf sunago scatter (金箔砂子)
      for (let i = 0; i < 150; i++) {
        const sx = 34 + hash2D(i, 7, 991) * (W - 68);
        const sy = 34 + hash2D(i, 19, 991) * (H - 68);
        const sz = 3.0 + hash2D(i, 31, 991) * 5.5;
        ctx.fillStyle = (i % 2 === 0) ? 'rgba(255, 252, 214, 0.72)' : 'rgba(242, 168, 18, 0.45)';
        ctx.fillRect(sx, sy, sz, sz);
      }

      // 30px Vermilion-Gold Double Border (朱金二重枠)
      ctx.strokeStyle = '#d92614';
      ctx.lineWidth = 20;
      ctx.strokeRect(10, 10, W - 20, H - 20);

      ctx.strokeStyle = '#ffe46b';
      ctx.lineWidth = 10;
      ctx.strokeRect(25, 25, W - 50, H - 50);

      ctx.save();
      ctx.translate(256, 256);
      paintMotifIllustration(ctx, motifId, 182);
      ctx.restore();
    } else {
      // Subdued smoky unbleached aged-washi background (#cfc2aa -> #9e8d72) + 75% saturation subdued motif
      const bg = ctx.createRadialGradient(256, 256, 28, 256, 256, 350);
      bg.addColorStop(0.0, '#cfc2aa');
      bg.addColorStop(0.68, '#b8a88c');
      bg.addColorStop(1.0, '#9e8d72');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Subtle aged kozo paper fibers
      ctx.strokeStyle = 'rgba(112, 96, 74, 0.22)';
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 90; i++) {
        const fx = hash2D(i, 3, 521) * W;
        const fy = hash2D(i, 13, 521) * H;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + (hash2D(i, 23, 521) - 0.5) * 32, fy + (hash2D(i, 37, 521) - 0.5) * 32);
        ctx.stroke();
      }

      // Draw motif on offscreen canvas and apply 75% saturation & gentle aged value compression
      const off = makeCanvas(W, H);
      const oCtx = off.getContext('2d');
      oCtx.save();
      oCtx.translate(256, 256);
      paintMotifIllustration(oCtx, motifId, 180);
      oCtx.restore();
      const oImg = oCtx.getImageData(0, 0, W, H);
      const od = oImg.data;
      for (let p = 0; p < od.length; p += 4) {
        if (od[p + 3] === 0) continue;
        const r = od[p], g = od[p + 1], b = od[p + 2];
        const lum = r * 0.299 + g * 0.587 + b * 0.114;
        // 75% saturation + warm aged darkening (0.84x) so unlit tile has < 0.45x brightness of lit tile!
        od[p]     = ((lum + (r - lum) * 0.75) * 0.84) | 0;
        od[p + 1] = ((lum + (g - lum) * 0.75) * 0.83) | 0;
        od[p + 2] = ((lum + (b - lum) * 0.75) * 0.80) | 0;
      }
      oCtx.putImageData(oImg, 0, 0);
      ctx.drawImage(off, 0, 0);

      // Muted low-chroma border
      ctx.strokeStyle = '#6f604b';
      ctx.lineWidth = 18;
      ctx.strokeRect(12, 12, W - 24, H - 24);
      ctx.strokeStyle = '#8a7960';
      ctx.lineWidth = 4;
      ctx.strokeRect(23, 23, W - 46, H - 46);
    }

    return toThreeTexture(canvas, true, 1, 1);
  }

  function generateContactAOTexture() {
    const S = 256;
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.03, S * 0.5, S * 0.5, S * 0.49);
    g.addColorStop(0.0, 'rgb(20, 13, 10)');
    g.addColorStop(0.46, 'rgb(106, 90, 80)');
    g.addColorStop(0.80, 'rgb(216, 208, 202)');
    g.addColorStop(1.0, 'rgb(255, 255, 255)');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return toThreeTexture(c, false, 1, 1, true);
  }

  function generateRoundedRectAOTexture() {
    const S = 256;
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d');
    const sb = getScratchBuffers(S, S, ctx);
    const img = sb.colImg;
    const d32 = sb.col32;
    const halfBox = 0.23;
    const cornerR = 0.15;

    for (let y = 0; y < S; y++) {
      const py = Math.abs((y + 0.5) / S - 0.5);
      const qy = py > halfBox ? py - halfBox : 0.0;
      const qySq = qy * qy;
      const rowOff = y * S;
      for (let x = 0; x < S; x++) {
        const px = Math.abs((x + 0.5) / S - 0.5);
        const qx = px > halfBox ? px - halfBox : 0.0;
        const outsideDist = Math.sqrt(qx * qx + qySq) - cornerR;
        let t = (outsideDist + 0.16) / 0.27;
        if (t < 0.0) t = 0.0; else if (t > 1.0) t = 1.0;
        const s = t * t * (3.0 - 2.0 * t);

        const r = (18 + 237 * s) | 0;
        const g = (12 + 243 * s) | 0;
        const b = (9 + 246 * s) | 0;
        d32[rowOff + x] = 0xff000000 | (b << 16) | (g << 8) | r;
      }
    }
    ctx.putImageData(img, 0, 0);
    return toThreeTexture(c, false, 1, 1, true);
  }

  function buildTextureLibrary() {
    const lutA = buildPeriodicNoiseLUT(101, true);
    const lutBBase = new Float32Array(65536);
    const lutBFbm = new Float32Array(65536);
    for (let y = 0; y < 256; y++) {
      const srcR = ((255 - y + 97) & 255) * 256;
      const dstR = y * 256;
      for (let x = 0; x < 256; x++) {
        const sx = (x + 149) & 255;
        lutBBase[dstR + x] = lutA.base[srcR + sx];
        lutBFbm[dstR + x] = lutA.fbm[srcR + sx];
      }
    }
    const lutB = { base: lutBBase, fbm: lutBFbm, ridge: lutA.ridge, cellVal: lutA.cellVal };

    const tatamiFloor = generateTatamiFloor(lutA, 2, 2);
    const himousenFelt = generateHimousenFelt(lutA, 4, 2);
    const banquetBrocade = generateBanquetBrocade(lutB, 3, 3);
    const kohakuMaku = generateKohakuMaku(lutA, 4, 1);

    // 3 Independent Wood Species (ZERO shared normalMap / roughnessMap!)
    const hinokiWood = generateHinokiWood(lutA, 2, 2);
    const darkKeyakiWood = generateKeyakiUrushiWood(lutB, 2, 2);
    const smokedTimber = generateSmokedTimber(lutA, 3, 2);

    // 2 High-Definition Urushi Lacquer Finishes ('tamenuri' & 'vermilion')
    const urushiGiftWrap = generateUrushiLacquer(lutA, 'tamenuri');
    const vermilionUrushi = generateUrushiLacquer(lutB, 'vermilion');

    // Independent Brushed Metals
    const brushedBrass = generateBrushedMetal(lutB, 2, 2, 'brass');
    const brushedSteel = generateBrushedMetal(lutA, 2, 2, 'steel');
    const magnetRedMetal = generateBrushedMetal(lutB, 1, 1, 'red_metal');

    // Architectural Plaster, Granite, Ribbed Kawara Tiles, Snow Garden & Night Pond
    const plasterWall = generateStonePlaster(lutA, 512, 3, 2, 'plaster');
    const graniteStone = generateStonePlaster(lutB, 512, 2, 2, 'granite');
    const kawaraTile = generateStonePlaster(lutA, 512, 4, 2, 'kawara');
    const snowGardenFloor = generateStonePlaster(lutB, 1024, 4, 3, 'snow_garden');
    const pondWater = generatePondWater(lutA, 3, 2);

    // Subsurface Flame-Core Washi & Chochin
    const washiPaper = generateWashiPaper(lutB, 2, 2, 'shoji');
    const chochinWashi = generateWashiPaper(lutA, 1, 1, 'chochin');

    // Garments, Skin & Hair
    const organicWeave = generateOrganicWeave(lutA, 2, 2);
    const kimonoPatterns = [];
    for (let k = 0; k < 6; k++) {
      const share = (k === 0 || k >= 3) ? organicWeave : null;
      kimonoPatterns.push(generateKimonoPattern(k & 1 ? lutB : lutA, k, share));
    }
    const skinMicro = generateSkinMicroMaps(lutA);
    const hairStrand = generateHairStrandMaps(lutB);

    // 6 Dedicated Micro-Textures + Sasa Leaf Cutout + Tea Surface
    const glossyFruitSkin = generateGlossyFruitSkin(lutA);
    const citrusPeel = generateCitrusPeel(lutB);
    const leafBotanical = generateLeafBotanical(lutA);
    const sasaLeafCutout = generateSasaLeafCutout(lutB, leafBotanical);
    const mizuhikiSilkCord = generateMizuhikiSilkCord(lutB);
    const whippedCreamPiping = generateWhippedCreamPiping(lutA);
    const taikoCowhide = generateTaikoCowhide(lutB);

    const goldByobuLeaf = generateGoldByobuLeaf(lutB);
    const melonNet = generateMelonNetMaps(lutA);
    const komodaruStraw = generateKomodaruStraw(lutB);
    const pineBark = generatePineBarkMaps(lutA);
    const pineFoliageCutout = generatePineFoliageCutout(lutB);
    const ceramicMicro = generateCeramicMicroMaps(lutB);
    const greenTeaSurface = generateGreenTeaSurface(lutA, pondWater.normalMap);
    const glassDomeFresnel = generateGlassDomeFresnelTexture();
    const lanternHalo = generateLanternHaloTexture();
    const spotlightCone = generateSpotlightConeTextures();
    const pondReflection = generatePondReflectionTexture();
    const contactAO = generateContactAOTexture();
    const roundedRectAO = generateRoundedRectAOTexture();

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
        normalMap: washiPaper.normalMap,
        roughnessMap: washiPaper.roughnessMap
      };
      motifTilesLit[m] = {
        map: generateMotifTexture(m, 'tile_lit'),
        normalMap: ceramicMicro.normalMap,
        roughnessMap: ceramicMicro.roughnessMap
      };
    }

    return {
      MOTIF_LIST: MOTIF_LIST,
      tatamiFloor: tatamiFloor,
      himousenFelt: himousenFelt,
      banquetBrocade: banquetBrocade,
      kohakuMaku: kohakuMaku,
      hinokiWood: hinokiWood,
      darkKeyakiWood: darkKeyakiWood,
      smokedTimber: smokedTimber,
      urushiGiftWrap: urushiGiftWrap,
      vermilionUrushi: vermilionUrushi,
      brushedBrass: brushedBrass,
      brushedSteel: brushedSteel,
      magnetRedMetal: magnetRedMetal,
      plasterWall: plasterWall,
      graniteStone: graniteStone,
      kawaraTile: kawaraTile,
      snowGardenFloor: snowGardenFloor,
      pondWater: pondWater,
      washiPaper: washiPaper,
      chochinWashi: chochinWashi,
      organicWeave: organicWeave,
      kimonoPatterns: kimonoPatterns,
      skinMicro: skinMicro,
      hairStrand: hairStrand,
      glossyFruitSkin: glossyFruitSkin,
      citrusPeel: citrusPeel,
      leafBotanical: leafBotanical,
      sasaLeafCutout: sasaLeafCutout,
      mizuhikiSilkCord: mizuhikiSilkCord,
      whippedCreamPiping: whippedCreamPiping,
      taikoCowhide: taikoCowhide,
      goldByobuLeaf: goldByobuLeaf,
      melonNet: melonNet,
      komodaruStraw: komodaruStraw,
      pineBark: pineBark,
      pineFoliageCutout: pineFoliageCutout,
      ceramicMicro: ceramicMicro,
      greenTeaSurface: greenTeaSurface,
      glassDomeFresnel: glassDomeFresnel,
      lanternHalo: lanternHalo,
      spotlightCone: spotlightCone,
      pondReflection: pondReflection,
      contactAO: contactAO,
      roundedRectAO: roundedRectAO,
      motifBalls: motifBalls,
      motifTilesUnlit: motifTilesUnlit,
      motifTilesLit: motifTilesLit
    };
  }

  global.BanquetTextures = {
    MOTIF_LIST: MOTIF_LIST,
    buildTextureLibrary: buildTextureLibrary
  };
})(window);
