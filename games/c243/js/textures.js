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

  // Precomputed 1024-entry periodic sine LUT [0..1] for ultra-fast (<200ms total) procedural PBR synthesis
  const SIN01_LUT = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    SIN01_LUT[i] = 0.5 + 0.5 * Math.sin((i / 1024) * Math.PI * 2.0);
  }
  const INV_LEN_LUT = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) {
    INV_LEN_LUT[i] = 127.5 / Math.sqrt((i / 128.0) + 1.0);
  }

  function hash2D(ix, iy, seed) {
    let h = Math.imul(ix & 255, 374761393) ^ Math.imul(iy & 255, 668265263) ^ Math.imul(seed | 0, 1442695041);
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
    for (let i = 0; i < 32; i++) { const t = i / 32.0; H32[i] = t * t * (3.0 - 2.0 * t); }
    const sampleOct = function (x, y, shift, mask) {
      const x0 = (x >> shift) & mask;
      const y0 = (y >> shift) & mask;
      const sx = H32[(x & ((1 << shift) - 1)) << (5 - shift)];
      const sy = H32[(y & ((1 << shift) - 1)) << (5 - shift)];
      const rx0 = x0 << shift;
      const rx1 = ((x0 + 1) & mask) << shift;
      const ry0 = (y0 << shift) << 8;
      const ry1 = (((y0 + 1) & mask) << shift) << 8;
      const a = base[ry0 + rx0] + (base[ry0 + rx1] - base[ry0 + rx0]) * sx;
      const b = base[ry1 + rx0] + (base[ry1 + rx1] - base[ry1 + rx0]) * sx;
      return a + (b - a) * sy;
    };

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
        const o5 = (base[y50 + rx0] + (base[y50 + rx1] - base[y50 + rx0]) * sx) * (1 - sy5) + (base[y51 + rx0] + (base[y51 + rx1] - base[y51 + rx0]) * sx) * sy5;
        x0 = (x >> 4) & 15; rx0 = x0 << 4; rx1 = ((x0 + 1) & 15) << 4; sx = H32[(x & 15) << 1];
        const o4 = (base[y40 + rx0] + (base[y40 + rx1] - base[y40 + rx0]) * sx) * (1 - sy4) + (base[y41 + rx0] + (base[y41 + rx1] - base[y41 + rx0]) * sx) * sy4;
        x0 = (x >> 3) & 31; rx0 = x0 << 3; rx1 = ((x0 + 1) & 31) << 3; sx = H32[(x & 7) << 2];
        const o3 = (base[y30 + rx0] + (base[y30 + rx1] - base[y30 + rx0]) * sx) * (1 - sy3) + (base[y31 + rx0] + (base[y31 + rx1] - base[y31 + rx0]) * sx) * sy3;
        x0 = (x >> 2) & 63; rx0 = x0 << 2; rx1 = ((x0 + 1) & 63) << 2; sx = H32[(x & 3) << 3];
        const o2 = (base[y20 + rx0] + (base[y20 + rx1] - base[y20 + rx0]) * sx) * (1 - sy2) + (base[y21 + rx0] + (base[y21 + rx1] - base[y21 + rx0]) * sx) * sy2;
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

  // Independent resolution scratch buffers & reusable ImageData (eliminates ~85MB startup GC churn)
  const SCRATCH_BUFFERS = {};
  function getScratchBuffers(w, h, ctxSample) {
    const key = w + 'x' + h;
    if (!SCRATCH_BUFFERS[key]) {
      const c = ctxSample || makeCanvas(w, h).getContext('2d');
      const sharedImg = c.createImageData(w, h);
      const shared32 = new Uint32Array(sharedImg.data.buffer);
      SCRATCH_BUFFERS[key] = {
        heightBuf: new Float32Array(w * (h === 1024 ? 512 : h)),
        roughBuf: new Float32Array(w * (h === 1024 ? 512 : h)),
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

  // Copy top-left (pw x ph) periodic block across full (w x h) Uint32Array / Float32Array in C++ speed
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

  // High-speed 32-bit packed central-difference normal & roughness synthesizer
  function buildNormalAndRoughnessFromHeight(w, h, heightBuf, roughBuf, normalStrength, repX, repY, clampEdge, periodW, periodH) {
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
        if (rv < 12) rv = 12; else if (rv > 255) rv = 255;
        out32[idx] = 0xff000000 | (rv << 16) | (rv << 8) | rv;
      }
    }
    if (pw < w || ph < h) tilePeriodic32(out32, w, h, pw, ph);
    rCtx.putImageData(outImg, 0, 0);
    return {
      normalMap: toThreeTexture(normCanvas, false, repX, repY, clampEdge),
      roughnessMap: toThreeTexture(roughCanvas, false, repX, repY, clampEdge)
    };
  }

  // 1. 畳・祝儀敷きフロア (1024x1024 Anisotropic Igusa Reed & Crimson-Gold Heri)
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
          cd32[idx] = 0xff0e1620;
          heightBuf[idx] = 0.06;
          roughBuf[idx] = 0.94;
          continue;
        }
        const edgeFactor = borderDist < 8 ? (0.62 + borderDist * 0.0475) : 1.0;
        const n2 = lut.base[baseRow + (cellX & 255)];
        const isHeri = isMat1 ? (cellX < 24 || cellX > 487) : isHeri0;
        if (isHeri) {
          const lx = (cellX & 15) - 8, ly = (y & 15) - 8;
          const manh = (lx < 0 ? -lx : lx) + (ly < 0 ? -ly : ly);
          const isGold = (manh === 5 || manh === 6 || manh <= 2) ? 1 : 0;
          const wv = (0.90 + n2 * 0.16) * edgeFactor;
          const r = ((isGold ? 222 : 96) * wv) | 0;
          const g = ((isGold ? 172 : 18) * wv) | 0;
          const b = ((isGold ? 62 : 24) * wv) | 0;
          cd32[idx] = 0xff000000 | ((b > 255 ? 255 : b) << 16) | ((g > 255 ? 255 : g) << 8) | (r > 255 ? 255 : r);
          const hVal = 0.54 + isGold * 0.18 + n2 * 0.04;
          heightBuf[idx] = borderDist < 8 ? (0.06 + (hVal - 0.06) * borderDist * 0.125) : hVal;
          roughBuf[idx] = isGold ? 0.34 : 0.78;
        } else if (!isMat1) {
          const n1 = lut.fbm[fbmRow + (cellX >> 1)];
          const strawVar = 0.84 + n1 * 0.24 + (n2 - 0.5) * 0.07;
          const stitchX = ((cellX & 31) < 2) ? -0.13 : 0.0;
          let r = ((154 * strawVar + reedY * 16) * edgeFactor) | 0; if (r > 255) r = 255;
          let g = ((146 * strawVar + reedY * 14) * edgeFactor) | 0; if (g > 255) g = 255;
          let b = ((80 * strawVar + reedY * 8) * edgeFactor) | 0; if (b > 255) b = 255;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          const rawH = 0.46 + reedY * 0.28 + stitchX + n1 * 0.08;
          heightBuf[idx] = borderDist < 8 ? (0.06 + (rawH - 0.06) * borderDist * 0.125) : rawH;
          roughBuf[idx] = 0.58 + (1.0 - reedY) * 0.14;
        } else {
          const n1 = lut.fbm[fbmRow + (cellX >> 1)];
          const reedX = reedLut[cellX];
          const strawVar = 0.84 + n1 * 0.24 + (n2 - 0.5) * 0.07;
          let r = ((124 * strawVar + reedX * 16) * edgeFactor) | 0; if (r > 255) r = 255;
          let g = ((120 * strawVar + reedX * 14) * edgeFactor) | 0; if (g > 255) g = 255;
          let b = ((66 * strawVar + reedX * 8) * edgeFactor) | 0; if (b > 255) b = 255;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          const rawH = 0.46 + reedX * 0.28 + stitchY + n1 * 0.08;
          heightBuf[idx] = borderDist < 8 ? (0.06 + (rawH - 0.06) * borderDist * 0.125) : rawH;
          roughBuf[idx] = 0.72 + (1.0 - reedX) * 0.14;
        }
      }
    };

    for (let y = 0; y < 280; y++) computeTatamiSpan(y, 0, W);
    for (let y = 280; y < 488; y++) {
      const sOff = (y - 256) * W;
      const dOff = y * W;
      computeTatamiSpan(y, 0, 8);
      cd32.copyWithin(dOff + 8, sOff + 8, sOff + 504);
      heightBuf.copyWithin(dOff + 8, sOff + 8, sOff + 504);
      roughBuf.copyWithin(dOff + 8, sOff + 8, sOff + 504);
      computeTatamiSpan(y, 504, 536);
      cd32.copyWithin(dOff + 536, sOff + 536, sOff + 1000);
      heightBuf.copyWithin(dOff + 536, sOff + 536, sOff + 1000);
      roughBuf.copyWithin(dOff + 536, sOff + 536, sOff + 1000);
      computeTatamiSpan(y, 1000, W);
    }
    for (let y = 488; y < 512; y++) computeTatamiSpan(y, 0, W);

    for (let y = 0; y < 512; y++) {
      const srcRow = y * W;
      const dstRow = (y + 512) * W;
      cd32.copyWithin(dstRow, srcRow + 512, srcRow + 1024);
      cd32.copyWithin(dstRow + 512, srcRow, srcRow + 512);
    }
    ctx.putImageData(img, 0, 0);

    const normCanvas = makeCanvas(W, H);
    const roughCanvas = makeCanvas(W, H);
    const nCtx = normCanvas.getContext('2d');
    const rCtx = roughCanvas.getContext('2d');
    const out32 = bufs.shared32;
    const scaleT = 2.45 * 4.0;

    const normRowSpan = function (y, x0, x1) {
      const ym = ((y - 1) & 511) * W;
      const yc = y * W;
      const yp = ((y + 1) & 511) * W;
      for (let x = x0; x < x1; x++) {
        const idx = yc + x;
        const dx = (heightBuf[yc + ((x + 1) & 1023)] - heightBuf[yc + ((x - 1) & 1023)]) * scaleT;
        const dy = (heightBuf[yp + x] - heightBuf[ym + x]) * scaleT;
        const sIdx = ((dx * dx + dy * dy) * 128.0) | 0;
        const invLen = sIdx < 4096 ? INV_LEN_LUT[sIdx] : (127.5 / Math.sqrt(dx * dx + dy * dy + 1.0));
        out32[idx] = 0xff000000 | (((invLen + 127.5) | 0) << 16) | (((-dy * invLen + 127.5) | 0) << 8) | ((-dx * invLen + 127.5) | 0);
      }
    };

    for (let y = 0; y < 281; y++) normRowSpan(y, 0, W);
    for (let y = 281; y < 487; y++) {
      const sOff = (y - 256) * W, dOff = y * W;
      normRowSpan(y, 0, 9);
      out32.copyWithin(dOff + 9, sOff + 9, sOff + 503);
      normRowSpan(y, 503, 537);
      out32.copyWithin(dOff + 537, sOff + 537, sOff + 999);
      normRowSpan(y, 999, W);
    }
    for (let y = 487; y < 512; y++) normRowSpan(y, 0, W);
    for (let y = 0; y < 512; y++) {
      const yc = y * W, dstRow = (y + 512) * W;
      out32.copyWithin(dstRow, yc + 512, yc + 1024);
      out32.copyWithin(dstRow + 512, yc, yc + 512);
    }
    nCtx.putImageData(bufs.sharedImg, 0, 0);

    const roughRowSpan = function (y, x0, x1) {
      const yc = y * W;
      for (let x = x0; x < x1; x++) {
        const rv = (roughBuf[yc + x] * 255.0) | 0;
        out32[yc + x] = 0xff000000 | (rv << 16) | (rv << 8) | rv;
      }
    };
    for (let y = 0; y < 281; y++) roughRowSpan(y, 0, W);
    for (let y = 281; y < 487; y++) {
      const sOff = (y - 256) * W, dOff = y * W;
      roughRowSpan(y, 0, 9);
      out32.copyWithin(dOff + 9, sOff + 9, sOff + 503);
      roughRowSpan(y, 503, 537);
      out32.copyWithin(dOff + 537, sOff + 537, sOff + 999);
      roughRowSpan(y, 999, W);
    }
    for (let y = 487; y < 512; y++) roughRowSpan(y, 0, W);
    for (let y = 0; y < 512; y++) {
      const yc = y * W, dstRow = (y + 512) * W;
      out32.copyWithin(dstRow, yc + 512, yc + 1024);
      out32.copyWithin(dstRow + 512, yc, yc + 512);
    }
    rCtx.putImageData(bufs.sharedImg, 0, 0);

    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: toThreeTexture(normCanvas, false, repX, repY),
      roughnessMap: toThreeTexture(roughCanvas, false, repX, repY)
    };
  }

  // 2. 舞台前面の紅白幕 (1024x512 Pleated Kohaku-Maku Drape + Braided Gold Cord Top)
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

    for (let y = 0; y < 330; y++) {
      const isTopCord = y < 48;
      const topShadow = (!isTopCord && y < 74) ? (0.72 + ((y - 48) / 26.0) * 0.28) : 1.0;
      const cordRound = isTopCord ? Math.sin((y / 48.0) * Math.PI) : 0;
      const lutRow = (y & 255) * 256;
      const rowOff = y * W;

      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + (x & 255)];
        const fine = lut.base[lutRow + (x & 255)];

        if (isTopCord) {
          const twist = SIN01_LUT[((x * 24 + y * 39) | 0) & 1023];
          const shade = (0.62 + twist * 0.34 + fbm * 0.12) * (0.65 + cordRound * 0.42);
          let r = (214 * shade) | 0; if (r > 255) r = 255;
          let g = (158 * shade) | 0; if (g > 255) g = 255;
          let b = (54 * shade) | 0; if (b > 255) b = 255;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          heightBuf[idx] = 0.58 + cordRound * 0.22 + twist * 0.12;
          roughBuf[idx] = 0.38 + (1.0 - twist) * 0.16;
        } else {
          const stripePhase = (x >> 6) & 1;
          const xm = x & 63;
          const seamAO = (xm < 3 || xm > 60) ? 0.84 : 1.0;
          const pleat = pleatLut[x];
          const weave = (((x >> 1) ^ (y >> 1)) & 1) ? 0.035 : -0.035;
          let hVal = 0.22 + pleat * 0.58 + fbm * 0.08 + weave;
          if (hVal < 0.20) hVal = 0.20; else if (hVal > 0.88) hVal = 0.88;
          const ao = (0.52 + pleat * 0.48) * topShadow * seamAO * (0.93 + fine * 0.10);

          let r = ((stripePhase === 0 ? 158 : 240) * ao) | 0; if (r > 255) r = 255;
          let g = ((stripePhase === 0 ? 20 : 228) * ao) | 0; if (g > 255) g = 255;
          let b = ((stripePhase === 0 ? 32 : 210) * ao) | 0; if (b > 255) b = 255;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          heightBuf[idx] = hVal;
          roughBuf[idx] = 0.76 + (1.0 - pleat) * 0.10 + (1.0 - fbm) * 0.04;
        }
      }
    }
    for (let y = 0; y < 330; y++) {
      const r = y * W;
      cd32.copyWithin(r + 256, r, r + 256);
      cd32.copyWithin(r + 512, r, r + 512);
    }
    cd32.copyWithin(330 * W, 74 * W, 256 * W);
    heightBuf.copyWithin(330 * W, 74 * W, 256 * W);
    roughBuf.copyWithin(330 * W, 74 * W, 256 * W);
    ctx.putImageData(img, 0, 0);
    const normCanvas = makeCanvas(W, H);
    const roughCanvas = makeCanvas(W, H);
    const nCtx = normCanvas.getContext('2d');
    const rCtx = roughCanvas.getContext('2d');
    const out32 = bufs.shared32;
    const scaleKM = 2.8 * 4.0;
    for (let y = 0; y < 330; y++) {
      const ym = ((y - 1) & 511) * W;
      const yc = y * W;
      const yp = ((y + 1) & 511) * W;
      for (let x = 0; x < 256; x++) {
        const idx = yc + x;
        const dx = (heightBuf[yc + ((x + 1) & 255)] - heightBuf[yc + ((x - 1) & 255)]) * scaleKM;
        const dy = (heightBuf[yp + x] - heightBuf[ym + x]) * scaleKM;
        const sIdx = ((dx * dx + dy * dy) * 128.0) | 0;
        const invLen = sIdx < 4096 ? INV_LEN_LUT[sIdx] : (127.5 / Math.sqrt(dx * dx + dy * dy + 1.0));
        out32[idx] = 0xff000000 | (((invLen + 127.5) | 0) << 16) | (((-dy * invLen + 127.5) | 0) << 8) | ((-dx * invLen + 127.5) | 0);
      }
      out32.copyWithin(yc + 256, yc, yc + 256);
      out32.copyWithin(yc + 512, yc, yc + 512);
    }
    out32.copyWithin(330 * W, 74 * W, 256 * W);
    nCtx.putImageData(bufs.sharedImg, 0, 0);

    for (let y = 0; y < 330; y++) {
      const yc = y * W;
      for (let x = 0; x < 256; x++) {
        const rv = (roughBuf[yc + x] * 255.0) | 0;
        out32[yc + x] = 0xff000000 | (rv << 16) | (rv << 8) | rv;
      }
      out32.copyWithin(yc + 256, yc, yc + 256);
      out32.copyWithin(yc + 512, yc, yc + 512);
    }
    out32.copyWithin(330 * W, 74 * W, 256 * W);
    rCtx.putImageData(bufs.sharedImg, 0, 0);
    const maps = {
      normalMap: toThreeTexture(normCanvas, false, repX, repY),
      roughnessMap: toThreeTexture(roughCanvas, false, repX, repY)
    };
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 3. 着物・羽織の伝統幾何学和柄6種 (512x512 x 6, ZERO text)
  function generateKimonoPattern(lut, patternIndex, sharedWeaveMaps) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');

    if (patternIndex === 0) {
      ctx.fillStyle = '#183a61';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = '#7fa8d4';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const R = 42.666;
      const dx = R * 1.5;
      const dy = R * Math.sqrt(3);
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
          ctx.fillStyle = odd ? '#2f784e' : '#1b5434';
          ctx.fillRect(rx * S, ry * S, S, S);
          ctx.strokeStyle = odd ? 'rgba(176,238,196,0.22)' : 'rgba(12,38,22,0.28)';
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
          ctx.beginPath();
          ctx.arc(cx, cy, R, Math.PI, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#d4a14a';
          ctx.lineWidth = 3.6;
          for (let ring = 3; ring >= 1; ring--) {
            ctx.beginPath();
            ctx.arc(cx, cy, (R * ring) / 3.15, Math.PI, Math.PI * 2);
            ctx.stroke();
          }
        }
      }
    } else if (patternIndex === 3) {
      ctx.fillStyle = '#9e4716';
      ctx.fillRect(0, 0, W, H);
      const colW = 32, pitchY = 64;
      for (let col = 0; col < 16; col++) {
        const x0 = col * colW;
        const dir = (col & 1) ? 1 : -1;
        for (let row = -2; row < 11; row++) {
          if ((row & 1) !== 0) continue;
          const y0 = row * pitchY;
          ctx.fillStyle = '#f0d9b5';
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
      ctx.fillStyle = '#8f1d2c';
      ctx.fillRect(0, 0, W, H);
      for (let gy = 0; gy < 8; gy++) {
        for (let gx = 0; gx < 8; gx++) {
          const jx = (hash2D(gx, gy, 401) - 0.5) * 18;
          const jy = (hash2D(gx, gy, 409) - 0.5) * 18;
          const rot = hash2D(gx, gy, 419) * Math.PI * 2;
          const cx = (gx + 0.5) * 64 + ((gy & 1) ? 14 : -14) + jx;
          const cy = (gy + 0.5) * 64 + jy;
          ctx.fillStyle = ((gx + gy) % 3 === 0) ? '#ffe3ea' : '#f2b6c1';
          for (let p = 0; p < 5; p++) {
            const a = rot + (p * Math.PI * 2) / 5;
            ctx.beginPath();
            ctx.arc(cx + Math.cos(a) * 10.5, cy + Math.sin(a) * 10.5, 7.6, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = '#ffd166';
          ctx.beginPath();
          ctx.arc(cx, cy, 3.8, 0, Math.PI * 2);
          ctx.fill();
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
            ctx.strokeStyle = pass === 0 ? '#a8dce3' : 'rgba(218, 246, 250, 0.65)';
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
    // Fast weave relief normal & roughness maps
    const bufs = getScratchBuffers(W, H);
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;
    const baseRough = [0.58, 0.64, 0.68, 0.62, 0.54, 0.56][patternIndex] || 0.60;
    const isGoldSeigaiha = patternIndex === 2;
    const isIchimatsu = patternIndex === 1;

    for (let y = 0; y < 256; y++) {
      const lutRow = (y & 255) * 256;
      const rowOff = y * W;
      const ySq = y >> 6;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + (x & 255)];
        const thread = isIchimatsu
          ? ((((x >> 6) + ySq) & 1 ? (x & 3) : (y & 3)) < 2 ? 0.08 : -0.08)
          : ((((x >> 1) ^ (y >> 1)) & 1) ? 0.045 : -0.045);
        heightBuf[idx] = 0.5 + thread + fbm * 0.14;
        roughBuf[idx] = isGoldSeigaiha && (((x + y) & 15) < 4) ? 0.34 : (baseRough + (0.5 - fbm) * 0.08);
      }
    }
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.85, 2, 2, false, 256, 256);
    return {
      map: toThreeTexture(colCanvas, true, 2, 2),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 4. 檜・欅の木目 (512x512 Wood Grain Texture)
  function generateHinokiWood(lut, repX, repY, darkTone, sharedMaps) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    const baseR = darkTone ? 98 : 168;
    const baseG = darkTone ? 52 : 106;
    const baseB = darkTone ? 26 : 56;
    const r0 = darkTone ? 0.32 : 0.44;
    const rSpan = darkTone ? 0.18 : 0.22;

    for (let y = 0; y < 128; y++) {
      const plankSeam = ((y & 127) < 2) ? 0.58 : 1.0;
      const yBase = y / 25.6;
      const lutRow = (y & 255) * 256;
      const rowOff = y * W;
      for (let x = 0; x < 128; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + (x & 255)];
        const fine = lut.base[lutRow + (x & 255)];
        const ringVal = yBase + fbm * 4.2 + SIN01_LUT[(x * 4) & 1023] * 1.6;
        const grain = SIN01_LUT[((ringVal * 1024) | 0) & 1023];
        const pore = fine < 0.08 ? -0.14 : 0.0;

        const shade = (0.74 + grain * 0.30 + pore * 0.4) * plankSeam;
        let r = (baseR * shade) | 0; if (r > 255) r = 255; else if (r < 0) r = 0;
        let g = (baseG * shade) | 0; if (g > 255) g = 255; else if (g < 0) g = 0;
        let b = (baseB * shade) | 0; if (b > 255) b = 255; else if (b < 0) b = 0;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;

        heightBuf[idx] = (0.5 + grain * 0.22 + pore) * plankSeam;
        roughBuf[idx] = r0 + (1.0 - grain) * rSpan;
      }
    }
    tilePeriodic32(cd32, W, H, 128, 128);
    ctx.putImageData(img, 0, 0);
    const maps = sharedMaps || buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.85, repX, repY, false, 128, 128);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 5. 宴会金襴・緋毛氈の布地 (512x512 Banquet Brocade Cloth)
  function generateBanquetBrocade(lut, repX, repY) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 128; y++) {
      const dy = (y & 31) - 16;
      const ady = dy < 0 ? -dy : dy;
      const lutRow = (y & 255) * 256;
      const rowOff = y * W;
      for (let x = 0; x < 128; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + (x & 255)];
        const weave = (((x >> 1) ^ (y >> 1)) & 1) ? 0.08 : -0.08;
        const dx = (x & 31) - 16;
        const adx = dx < 0 ? -dx : dx;
        const sum = adx + ady;
        const goldThread = ((sum >= 15 && sum <= 17) || (adx <= 3 && ady <= 3)) ? 1 : 0;

        if (goldThread) {
          const gShade = 0.85 + fbm * 0.22 + weave;
          let r = (226 * gShade) | 0; if (r > 255) r = 255;
          let g = (176 * gShade) | 0; if (g > 255) g = 255;
          let b = (68 * gShade) | 0; if (b > 255) b = 255;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          heightBuf[idx] = 0.72 + weave;
          roughBuf[idx] = 0.34;
        } else {
          const cShade = 0.78 + fbm * 0.28 + weave * 0.6;
          let r = (156 * cShade) | 0; if (r > 255) r = 255;
          let g = (22 * cShade) | 0; if (g > 255) g = 255;
          let b = (32 * cShade) | 0; if (b > 255) b = 255;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          heightBuf[idx] = 0.46 + weave + fbm * 0.1;
          roughBuf[idx] = 0.78 + weave * 0.1;
        }
      }
    }
    tilePeriodic32(cd32, W, H, 128, 128);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 2.0, repX, repY, false, 128, 128);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 6. ヘアライン真鍮・鋼鉄・赤塗装金属 (512x512 Brushed Metal)
  function generateBrushedMetal(lut, repX, repY, mode, sharedMaps) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    let r0 = 228, g0 = 182, b0 = 78;
    if (mode === 'steel') { r0 = 212; g0 = 220; b0 = 230; }
    else if (mode === 'red_metal') { r0 = 208; g0 = 32; b0 = 38; }
    const isRed = mode === 'red_metal';

    for (let y = 0; y < 128; y++) {
      const lutRow = (y & 255) * 256;
      const rowStreak = lut.base[lutRow + ((y * 7) & 255)];
      const rowOff = y * W;
      for (let x = 0; x < 128; x++) {
        const idx = rowOff + x;
        const aniso = lut.fbm[lutRow + ((x >> 2) & 63)];
        const micro = lut.base[lutRow + (x & 255)];
        const brush = 0.80 + rowStreak * 0.16 + aniso * 0.14 + (micro - 0.5) * 0.05;

        let r = (r0 * brush) | 0; if (r > 255) r = 255;
        let g = (g0 * brush) | 0; if (g > 255) g = 255;
        let b = (b0 * brush) | 0; if (b > 255) b = 255;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;

        heightBuf[idx] = 0.5 + rowStreak * 0.22 + aniso * 0.12;
        roughBuf[idx] = isRed ? (0.26 + (1 - aniso) * 0.14) : (0.20 + (1 - rowStreak) * 0.16);
      }
    }
    tilePeriodic32(cd32, W, H, 128, 128);
    ctx.putImageData(img, 0, 0);
    const maps = sharedMaps || buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.5, repX, repY, false, 128, 128);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 7. 漆喰壁・御影石・月夜の雪苔庭地面 (512x512 / 1024x1024)
  function generateStonePlaster(lut, size, repX, repY, variant) {
    const W = size, H = size;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;
    const per = size === 1024 ? 256 : 128;

    for (let y = 0; y < per; y++) {
      const syRow = (y & 255) * 256;
      const baseRow = (y & 255) * 256;
      const rowOff = y * W;
      for (let x = 0; x < per; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[syRow + (x & 255)];
        const fine = lut.base[baseRow + (x & 255)];

        if (variant === 'plaster') {
          const trowel = 0.85 + fbm * 0.16 + (fine - 0.5) * 0.04;
          let r = (226 * trowel) | 0; if (r > 255) r = 255;
          let g = (206 * trowel) | 0; if (g > 255) g = 255;
          let b = (174 * trowel) | 0; if (b > 255) b = 255;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          heightBuf[idx] = 0.5 + fbm * 0.24 + fine * 0.05;
          roughBuf[idx] = 0.82 + (1 - fbm) * 0.12;
        } else if (variant === 'snow_garden') {
          let snowBlend = (fbm - 0.34) * 3.1;
          if (snowBlend < 0.0) snowBlend = 0.0; else if (snowBlend > 1.0) snowBlend = 1.0;
          const micro = 0.88 + fine * 0.24;
          const r = ((18 + 34 * snowBlend) * micro) | 0;
          const g = ((34 + 36 * snowBlend) * micro) | 0;
          const b = ((26 + 80 * snowBlend) * micro) | 0;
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
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 2.15, repX, repY, false, per, per);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 8. 庭園の池の濃紺水面 (512x512 Deep Night Pond Water)
  function generatePondWater(lut, repX, repY) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 128; y++) {
      const lutRow = (y & 255) * 256;
      const rowOff = y * W;
      const vy2 = y * 4;
      const vy5 = y * 8;
      for (let x = 0; x < 128; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + (x & 255)];
        const fShift = (fbm * 640) | 0;
        const w1 = SIN01_LUT[(x * 8 + vy2 + fShift) & 1023] * 2.0 - 1.0;
        const w2 = SIN01_LUT[(x * 4 - vy5 + fShift + 256) & 1023] * 2.0 - 1.0;
        const normWave = 0.5 + (w1 * 0.35 + w2 * 0.35 + fbm * 0.3) * 0.35;

        const r = (10 + normWave * 18) | 0;
        const g = (24 + normWave * 30) | 0;
        const b = (42 + normWave * 44) | 0;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
        heightBuf[idx] = normWave;
        roughBuf[idx] = 0.05 + (1.0 - normWave) * 0.06;
      }
    }
    tilePeriodic32(cd32, W, H, 128, 128);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 2.5, repX, repY, false, 128, 128);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 9. 手漉き和紙＆竹ひごリブ入り提灯和紙 (512x512 Washi & Ribbed Chochin Shade)
  function generateWashiPaper(lut, repX, repY, withBambooRibs) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const bumpCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bCtx = bumpCanvas.getContext('2d');

    ctx.fillStyle = withBambooRibs ? '#f8e6c2' : '#f3e5c7';
    ctx.fillRect(0, 0, W, H);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, W, H);

    for (let i = 0; i < 420; i++) {
      const fx = hash2D(i, 11, 77) * W;
      const fy = hash2D(i, 23, 77) * H;
      const ang = hash2D(i, 37, 77) * Math.PI * 2;
      const len = 14 + hash2D(i, 53, 77) * 26;
      const cx = fx + Math.cos(ang + 0.5) * len * 0.5;
      const cy = fy + Math.sin(ang + 0.5) * len * 0.5;
      const ex = fx + Math.cos(ang) * len;
      const ey = fy + Math.sin(ang) * len;

      ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,248,232,0.45)' : 'rgba(192,162,118,0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.quadraticCurveTo(cx, cy, ex, ey);
      ctx.stroke();

      bCtx.strokeStyle = 'rgba(218,218,218,0.38)';
      bCtx.lineWidth = 1.4;
      bCtx.beginPath();
      bCtx.moveTo(fx, fy);
      bCtx.quadraticCurveTo(cx, cy, ex, ey);
      bCtx.stroke();
    }

    if (withBambooRibs) {
      const ribCount = 14;
      for (let r = 0; r <= ribCount; r++) {
        const ry = (r / ribCount) * H;
        const g = ctx.createLinearGradient(0, ry - 12, 0, ry + 12);
        g.addColorStop(0.0, 'rgba(120, 48, 12, 0.0)');
        g.addColorStop(0.45, 'rgba(110, 40, 10, 0.36)');
        g.addColorStop(0.55, 'rgba(85, 28, 6, 0.44)');
        g.addColorStop(1.0, 'rgba(120, 48, 12, 0.0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, ry - 12, W, 24);

        bCtx.strokeStyle = 'rgba(42, 42, 42, 0.72)';
        bCtx.lineWidth = 4.0;
        bCtx.beginPath();
        bCtx.moveTo(0, ry);
        bCtx.lineTo(W, ry);
        bCtx.stroke();
      }
    }

    const roughCanvas = makeCanvas(W, H);
    const rCtx = roughCanvas.getContext('2d');
    const sb = getScratchBuffers(W, H, rCtx);
    const rd32 = sb.rough32;
    for (let y = 0; y < 256; y++) {
      const lutRow = y * 256;
      const rowOff = y * W;
      for (let x = 0; x < 256; x++) {
        const rv = (172 + lut.fbm[lutRow + x] * 56) | 0;
        rd32[rowOff + x] = 0xff000000 | (rv << 16) | (rv << 8) | rv;
      }
    }
    tilePeriodic32(rd32, W, H, 256, 256);
    rCtx.putImageData(sb.roughImg, 0, 0);

    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      bumpMap: toThreeTexture(bumpCanvas, false, repX, repY),
      roughnessMap: toThreeTexture(roughCanvas, false, repX, repY)
    };
  }

  // 10. 羽織・帯用のちりめん織り布質感 (512x512 Silk/Chirimen Cloth Weave ONLY for garments)
  function generateOrganicWeave(lut, repX, repY) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 128; y++) {
      const lutRow = (y & 255) * 256;
      const rowOff = y * W;
      const yHalf = y >> 1;
      for (let x = 0; x < 128; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + (x & 255)];
        const thread = (((x >> 1) + yHalf) & 1) ? 0.04 : -0.04;
        let val = ((0.90 + fbm * 0.10 + thread) * 255) | 0;
        if (val > 255) val = 255;
        cd32[idx] = 0xff000000 | (val << 16) | (val << 8) | val;
        heightBuf[idx] = 0.5 + fbm * 0.2 + thread * 1.4;
        roughBuf[idx] = 0.56 + (1 - fbm) * 0.22;
      }
    }
    tilePeriodic32(cd32, W, H, 128, 128);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.4, repX, repY, false, 128, 128);
    return {
      map: toThreeTexture(colCanvas, true, repX, repY),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 11. 参加者の肌専用マイクロマップ (512x512 Smooth Porcelain/Clay Skin)
  function generateSkinMicroMaps(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 128; y++) {
      const lutRow = (y & 255) * 256;
      const rowOff = y * W;
      for (let x = 0; x < 128; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + (x & 255)];
        const r = (250 + fbm * 5) | 0;
        const g = (238 + fbm * 8) | 0;
        const b = (228 + fbm * 10) | 0;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
        heightBuf[idx] = 0.5 + fbm * 0.10;
        roughBuf[idx] = 0.48 + (1.0 - fbm) * 0.10;
      }
    }
    tilePeriodic32(cd32, W, H, 128, 128);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 0.45, 1, 1, false, 128, 128);
    return {
      map: toThreeTexture(colCanvas, true, 1, 1),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 12. 参加者の髪専用異方性ストリークマップ (512x512 Vertical Hair Strands)
  function generateHairStrandMaps(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 128; y++) {
      const yShift = (y >> 2) & 63;
      const fbmRow = (y & 255) * 256;
      const rowOff = y * W;
      for (let x = 0; x < 128; x++) {
        const idx = rowOff + x;
        const colStreak = lut.base[((x * 3) & 255) * 256 + yShift];
        const fbm = lut.fbm[fbmRow + (x & 255)];
        const strand = SIN01_LUT[((x * 88 + fbm * 400) | 0) & 1023];
        let v = (242 * (0.78 + colStreak * 0.16 + strand * 0.12)) | 0;
        if (v > 255) v = 255;
        cd32[idx] = 0xff000000 | (v << 16) | (v << 8) | v;
        heightBuf[idx] = 0.36 + colStreak * 0.28 + strand * 0.24;
        roughBuf[idx] = 0.36 + (1.0 - strand) * 0.18;
      }
    }
    tilePeriodic32(cd32, W, H, 128, 128);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 1.6, 2, 1, false, 128, 128);
    return {
      map: toThreeTexture(colCanvas, true, 2, 1),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 13. 本漆・溜塗り＆金蒔絵唐草テクスチャ (512x512 Deep Crimson Tamenuri Urushi + Gold Maki-e)
  function generateUrushiGiftWrap(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    for (let y = 0; y < 256; y++) {
      const lutRow = (y & 255) * 256;
      const rowOff = y * W;
      const dy = y - 256;
      for (let x = 0; x < W; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + (x & 255)];
        const fine = lut.base[lutRow + (x & 255)];
        if (fine > 0.986) {
          cd32[idx] = 0xff40baee; // RGB(238, 186, 64) gold dust
          heightBuf[idx] = 0.56;
          roughBuf[idx] = 0.14;
        } else {
          const dx = x - 256;
          const t = (dx * dx + dy * dy) / 131072.0;
          const depth = (1.0 - (t > 1 ? 1 : t) * 0.28) * (0.90 + fbm * 0.16);
          const r = (128 * depth) | 0;
          const g = (14 * depth) | 0;
          const b = (24 * depth) | 0;
          cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
          heightBuf[idx] = 0.50 + fbm * 0.06;
          roughBuf[idx] = 0.10 + (1.0 - fbm) * 0.08;
        }
      }
    }
    for (let y = 0; y < 256; y++) { cd32.copyWithin((511 - y) * W, y * W, y * W + W); }
    ctx.putImageData(img, 0, 0);

    // Paint delicate gold maki-e arabesque scrollwork on top (ZERO text)
    ctx.strokeStyle = 'rgba(238, 186, 64, 0.45)';
    ctx.lineWidth = 2.6;
    for (let ry = 0; ry < 4; ry++) {
      for (let rx = 0; rx < 4; rx++) {
        const cx = rx * 128 + 64;
        const cy = ry * 128 + 64;
        ctx.beginPath();
        ctx.arc(cx, cy, 34, 0, Math.PI * 1.45);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + 16, cy - 12, 16, Math.PI * 0.4, Math.PI * 1.85);
        ctx.stroke();
      }
    }

    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 0.85, 2, 2, false, 256, 256);
    return {
      map: toThreeTexture(colCanvas, true, 2, 2),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 14. 金屏風用の金箔押し格子目＆砂子霞テクスチャ (512x512 Gold Leaf Byobu)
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
      const lutRow = (y & 255) * 256;
      const rowOff = y * W;
      const yWave = y * 5;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const foilCol = x >> 7;
        const isSeam = seamY || ((x & 127) < 3);
        const fbm = lut.fbm[lutRow + (x & 255)];
        const fine = lut.base[lutRow + (x & 255)];
        const tileVar = 0.95 + ((foilCol * 3 + foilRow * 5) & 3) * 0.03;
        const cloudMist = SIN01_LUT[((yWave + fbm * 380) | 0) & 1023];
        const sunago = fine > 0.92 ? 1.09 : 1.0;

        const shade = tileVar * (0.86 + fbm * 0.16 + cloudMist * 0.08) * (isSeam ? 0.86 : 1.0) * sunago;
        let r = (226 * shade) | 0; if (r > 255) r = 255;
        let g = (178 * shade) | 0; if (g > 255) g = 255;
        let b = (72 * shade) | 0; if (b > 255) b = 255;
        cd32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;

        heightBuf[idx] = (isSeam ? 0.64 : 0.50) + fbm * 0.12 + (sunago - 1.0) * 0.5;
        roughBuf[idx] = 0.24 + (1.0 - fbm) * 0.14;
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

  // 15. マスクメロン用の立体網目コルク層 (512x512 Crown Muskmelon Raised Cork Net)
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
      const lutRow = (y & 255) * 256;
      const lutRow2 = ((y + 67) & 255) * 256;
      const rowOff = y * W;
      for (let x = 0; x < 256; x++) {
        const idx = rowOff + x;
        const xm = x & 255;
        const lx = (x + ((lut.fbm[lutRow + xm] * 18) | 0)) & 255;
        const ly = (y + ((lut.fbm[lutRow2 + xm] * 18) | 0)) & 255;
        const vorEdge = lut.ridge[ly * 256 + lx];
        const fine = lut.base[lutRow + xm];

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

  // 16. 菰樽（こもだる）用の荒縄編み藁目 (512x512 Woven Straw & Festive Rope Bands, ZERO text)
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
      const isRedBand = (y > 92 && y < 120) || (y > 392 && y < 420);
      const isBlackRope = (y > 122 && y < 142) || (y > 246 && y < 266) || (y > 370 && y < 390);
      const lutRow = (y & 255) * 256;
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
      cd32.copyWithin(src + 128, src, src + 128);
      cd32.copyWithin(src + 256, src, src + 256);
      const dst = (511 - y) * W;
      cd32.copyWithin(dst, src, src + W);
      heightBuf.copyWithin(dst, src, src + 256);
      roughBuf.copyWithin(dst, src, src + 256);
    }
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 2.6, 1, 1, false, 128, 256);
    return {
      map: toThreeTexture(colCanvas, true, 1, 1),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 17. 黒松の亀甲状樹皮マップ (512x512 Rugged Japanese Black Pine Bark)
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
        const xm = x & 255;
        const fbm = lut.fbm[lutRow + xm];
        const fine = lut.base[lutRow + xm];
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

  // 18. 黒松の松葉房アルファカットアウト (512x512 RGBA Opaque Core + 145 Radiating Needle Tufts)
  function generatePineFoliageCutout(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);

    const cx = W * 0.5;
    const cy = H * 0.5;
    const coreGrad = ctx.createRadialGradient(cx, cy - 16, 18, cx, cy, W * 0.39);
    coreGrad.addColorStop(0.0, 'rgba(42, 88, 48, 1.0)');
    coreGrad.addColorStop(0.65, 'rgba(28, 68, 38, 1.0)');
    coreGrad.addColorStop(1.0, 'rgba(20, 50, 30, 1.0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, W * 0.38, 0, Math.PI * 2);
    ctx.fill();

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
      const lutRow = (y & 255) * 256;
      const rowOff = y * W;
      for (let x = 0; x < 256; x++) {
        const fbm = lut.fbm[lutRow + (x & 255)];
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

  // 19. 陶器・白磁マイクロ質感マップ (512x512 Clean Glazed Porcelain Albedo + Normal + Roughness)
  function generateCeramicMicroMaps(lut) {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const bufs = getScratchBuffers(W, H, ctx);
    const img = bufs.colImg;
    const cd32 = bufs.col32;
    const heightBuf = bufs.heightBuf;
    const roughBuf = bufs.roughBuf;

    for (let y = 0; y < 128; y++) {
      const lutRow = (y & 255) * 256;
      const rowOff = y * W;
      for (let x = 0; x < 128; x++) {
        const idx = rowOff + x;
        const fbm = lut.fbm[lutRow + (x & 255)];
        const v = (246 + fbm * 9) | 0;
        const b = (242 + fbm * 11) | 0;
        cd32[idx] = 0xff000000 | (b << 16) | (v << 8) | v;
        heightBuf[idx] = 0.5 + fbm * 0.12;
        roughBuf[idx] = 0.16 + (1.0 - fbm) * 0.12;
      }
    }
    tilePeriodic32(cd32, W, H, 128, 128);
    ctx.putImageData(img, 0, 0);
    const maps = buildNormalAndRoughnessFromHeight(W, H, heightBuf, roughBuf, 0.85, 1, 1, false, 128, 128);
    return {
      map: toThreeTexture(colCanvas, true, 1, 1),
      normalMap: maps.normalMap,
      roughnessMap: maps.roughnessMap
    };
  }

  // 20. 正面クリアなフレネル調ガラスドームテクスチャ (512x512 Crystal Clear Center + Rim & Specular Arc)
  function generateGlassDomeFresnelTexture() {
    const W = 512, H = 512;
    const colCanvas = makeCanvas(W, H);
    const alphaCanvas = makeCanvas(W, H);
    const ctx = colCanvas.getContext('2d');
    const aCtx = alphaCanvas.getContext('2d');

    ctx.fillStyle = '#e8f6ff';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(204, 154, 44, 72, -0.52, -0.8, 1.3);
    ctx.stroke();

    const sb = getScratchBuffers(W, H, aCtx);
    const aImg = sb.roughImg;
    const ad32 = sb.rough32;
    const rimPacked = 0xff000000 | (86 << 16) | (86 << 8) | 86;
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
        let alpha = 0.04 + (rn * rn * rn) * 0.30;

        if (inSpecY && nx < -0.10 && nx > -0.78) {
          const hx = nx + 0.42;
          const arcDist = Math.abs(Math.sqrt(hx * hx + hySq) - 0.34);
          if (arcDist < 0.075) {
            alpha += (1.0 - arcDist / 0.075) * 0.48;
            if (alpha > 0.68) alpha = 0.68;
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

  // 21. 提灯グローハロースプライト用テクスチャ (256x256 RGBA Warm Additive Radial Glow)
  function generateLanternHaloTexture() {
    const S = 256;
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, S, S);
    const g = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.04, S * 0.5, S * 0.5, S * 0.5);
    g.addColorStop(0.0, 'rgba(255, 206, 112, 0.62)');
    g.addColorStop(0.26, 'rgba(255, 176, 72, 0.44)');
    g.addColorStop(0.62, 'rgba(255, 132, 34, 0.14)');
    g.addColorStop(1.0, 'rgba(255, 110, 20, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return toThreeTexture(c, true, 1, 1, true);
  }

  // Two-pass vector illustration painter (bold #23120b contour + drop shadow + gloss highlights, ZERO text!)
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
        ctx.beginPath();
        ctx.ellipse(0, r * 0.10, r * 0.76, r * 0.62, 0, 0, Math.PI * 2);
        fillOrOutline('#ff850d');
        ctx.beginPath();
        ctx.ellipse(r * 0.20, -r * 0.54, r * 0.30, r * 0.14, -0.35, 0, Math.PI * 2);
        fillOrOutline('#269e38');
        ctx.beginPath();
        ctx.arc(0, -r * 0.48, r * 0.12, 0, Math.PI * 2);
        fillOrOutline('#1f822e');
        if (!isOutlinePass) {
          ctx.fillStyle = '#e06300';
          ctx.beginPath();
          ctx.ellipse(0, r * 0.26, r * 0.64, r * 0.40, 0, 0.15, Math.PI - 0.15);
          ctx.fill();
          ctx.fillStyle = '#ff9c24';
          ctx.beginPath();
          ctx.ellipse(0, r * 0.04, r * 0.66, r * 0.48, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff0b8';
          ctx.beginPath();
          ctx.ellipse(-r * 0.26, -r * 0.14, r * 0.22, r * 0.12, -0.42, 0, Math.PI * 2);
          ctx.fill();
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
          ctx.beginPath();
          ctx.ellipse(k * r * 0.17, -r * 0.46, r * 0.16, r * 0.24, k * 0.36, 0, Math.PI * 2);
          fillOrOutline('#259e3e');
        }
        if (!isOutlinePass) {
          ctx.fillStyle = '#ff7588';
          ctx.beginPath();
          ctx.ellipse(-r * 0.26, -r * 0.04, r * 0.13, r * 0.24, -0.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffe052';
          const seeds = [[-0.28, -0.05], [0.28, -0.05], [0, 0.12], [-0.23, 0.32], [0.23, 0.32], [0, 0.52]];
          for (let i = 0; i < seeds.length; i++) {
            ctx.beginPath();
            ctx.ellipse(seeds[i][0] * r, seeds[i][1] * r, r * 0.06, r * 0.09, 0, 0, Math.PI * 2);
            ctx.fill();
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
          ctx.beginPath();
          ctx.arc(tips[i][0] * r, tips[i][1] * r, r * 0.13, 0, Math.PI * 2);
          fillOrOutline('#ffe36e');
        }
        if (!isOutlinePass) {
          ctx.fillStyle = '#ffd644';
          ctx.strokeStyle = '#23120b';
          ctx.lineWidth = r * 0.055;
          ctx.beginPath();
          ctx.rect(-r * 0.70, r * 0.30, r * 1.40, r * 0.18);
          ctx.fill();
          ctx.stroke();
          const jewels = [[0, 0.12, 0.15, '#e61c38'], [-0.42, 0.16, 0.105, '#1c78e6'], [0.42, 0.16, 0.105, '#1c78e6']];
          for (let j = 0; j < jewels.length; j++) {
            ctx.fillStyle = jewels[j][3];
            ctx.beginPath();
            ctx.arc(jewels[j][0] * r, jewels[j][1] * r, jewels[j][2] * r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(-r * 0.05, r * 0.07, r * 0.045, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'ringo': {
        ctx.beginPath();
        ctx.rect(-r * 0.06, -r * 0.72, r * 0.12, r * 0.38);
        fillOrOutline('#6b3816');
        ctx.beginPath();
        ctx.ellipse(r * 0.25, -r * 0.56, r * 0.28, r * 0.14, -0.35, 0, Math.PI * 2);
        fillOrOutline('#2ca33d');
        ctx.beginPath();
        ctx.arc(-r * 0.23, r * 0.12, r * 0.52, 0, Math.PI * 2);
        ctx.arc(r * 0.23, r * 0.12, r * 0.52, 0, Math.PI * 2);
        fillOrOutline('#e01e2b');
        if (!isOutlinePass) {
          ctx.fillStyle = '#fff0f2';
          ctx.beginPath();
          ctx.ellipse(-r * 0.38, -r * 0.08, r * 0.13, r * 0.23, -0.3, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'daruma': {
        ctx.beginPath();
        ctx.ellipse(0, r * 0.06, r * 0.71, r * 0.76, 0, 0, Math.PI * 2);
        fillOrOutline('#d91e26');
        if (!isOutlinePass) {
          ctx.fillStyle = '#fde6c4';
          ctx.strokeStyle = '#23120b';
          ctx.lineWidth = r * 0.055;
          ctx.beginPath();
          ctx.ellipse(0, -r * 0.15, r * 0.50, r * 0.35, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#1a1212';
          ctx.beginPath();
          ctx.arc(-r * 0.20, -r * 0.14, r * 0.12, 0, Math.PI * 2);
          ctx.arc(r * 0.20, -r * 0.14, r * 0.12, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(-r * 0.23, -r * 0.18, r * 0.045, 0, Math.PI * 2);
          ctx.arc(r * 0.17, -r * 0.18, r * 0.045, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#23120b';
          ctx.lineWidth = r * 0.065;
          ctx.beginPath();
          ctx.arc(-r * 0.20, -r * 0.15, r * 0.18, -Math.PI * 0.85, -Math.PI * 0.2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(r * 0.20, -r * 0.15, r * 0.18, -Math.PI * 0.8, -Math.PI * 0.15);
          ctx.stroke();
          ctx.fillStyle = '#f7be28';
          for (let b = 0; b < 3; b++) {
            ctx.beginPath();
            ctx.ellipse(0, r * (0.31 + b * 0.145), r * (0.38 - b * 0.07), r * 0.05, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        break;
      }
      case 'tai': {
        ctx.beginPath();
        ctx.moveTo(-r * 0.22, -r * 0.36);
        ctx.lineTo(r * 0.08, -r * 0.62);
        ctx.lineTo(r * 0.26, -r * 0.32);
        ctx.closePath();
        fillOrOutline('#d92929');
        ctx.beginPath();
        ctx.moveTo(r * 0.42, 0);
        ctx.lineTo(r * 0.82, -r * 0.40);
        ctx.lineTo(r * 0.68, 0);
        ctx.lineTo(r * 0.82, r * 0.40);
        ctx.closePath();
        fillOrOutline('#f03535');
        ctx.beginPath();
        ctx.ellipse(-r * 0.08, 0, r * 0.64, r * 0.46, 0, 0, Math.PI * 2);
        fillOrOutline('#f23838');
        if (!isOutlinePass) {
          ctx.fillStyle = '#ff9e96';
          ctx.beginPath();
          ctx.ellipse(-r * 0.06, r * 0.15, r * 0.44, r * 0.22, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(130, 18, 18, 0.45)';
          ctx.lineWidth = r * 0.04;
          for (let sx = -1; sx <= 1; sx++) {
            ctx.beginPath();
            ctx.arc(sx * r * 0.16, 0, r * 0.11, -0.7, 0.7);
            ctx.stroke();
          }
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(-r * 0.38, -r * 0.10, r * 0.125, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#181414';
          ctx.beginPath();
          ctx.arc(-r * 0.39, -r * 0.10, r * 0.085, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(-r * 0.41, -r * 0.13, r * 0.035, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'taiko': {
        ctx.beginPath();
        ctx.ellipse(0, r * 0.12, r * 0.68, r * 0.56, 0, 0, Math.PI * 2);
        fillOrOutline('#a82e14');
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.08, r * 0.60, r * 0.40, 0, 0, Math.PI * 2);
        fillOrOutline('#fbf0d9');
        if (!isOutlinePass) {
          ctx.strokeStyle = '#23120b';
          ctx.lineWidth = r * 0.055;
          ctx.beginPath();
          ctx.ellipse(0, -r * 0.08, r * 0.60, r * 0.40, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#23120b';
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2;
            ctx.beginPath();
            ctx.arc(Math.cos(a) * r * 0.52, -r * 0.08 + Math.sin(a) * r * 0.33, r * 0.042, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.strokeStyle = '#f2b71d';
          ctx.lineWidth = r * 0.055;
          ctx.beginPath();
          ctx.arc(0, r * 0.44, r * 0.11, 0, Math.PI * 2);
          ctx.stroke();
        }
        break;
      }
      case 'cake': {
        ctx.beginPath();
        ctx.rect(-r * 0.62, -r * 0.10, r * 1.24, r * 0.64);
        fillOrOutline('#f2bf5e');
        ctx.beginPath();
        ctx.moveTo(-r * 0.64, -r * 0.16);
        ctx.lineTo(r * 0.14, -r * 0.44);
        ctx.lineTo(r * 0.64, -r * 0.16);
        ctx.lineTo(r * 0.64, r * 0.06);
        ctx.lineTo(-r * 0.64, r * 0.06);
        ctx.closePath();
        fillOrOutline('#ffffff');
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.48, r * 0.22, r * 0.26, 0, 0, Math.PI * 2);
        fillOrOutline('#e61c38');
        if (!isOutlinePass) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(-r * 0.60, r * 0.18, r * 1.20, r * 0.14);
          ctx.fillStyle = '#e61c38';
          ctx.fillRect(-r * 0.60, r * 0.22, r * 1.20, r * 0.06);
          ctx.strokeStyle = '#23120b';
          ctx.lineWidth = r * 0.05;
          ctx.strokeRect(-r * 0.62, -r * 0.12, r * 1.24, r * 0.66);
          ctx.fillStyle = '#28a442';
          ctx.beginPath();
          ctx.ellipse(0, -r * 0.72, r * 0.18, r * 0.08, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ff9aa8';
          ctx.beginPath();
          ctx.arc(-r * 0.07, -r * 0.54, r * 0.055, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'suzu': {
        ctx.beginPath();
        ctx.arc(0, -r * 0.62, r * 0.13, 0, Math.PI * 2);
        fillOrOutline('#d98a00');
        ctx.beginPath();
        ctx.arc(0, r * 0.60, r * 0.18, 0, Math.PI * 2);
        fillOrOutline('#e02424');
        ctx.beginPath();
        ctx.arc(0, -r * 0.02, r * 0.62, 0, Math.PI * 2);
        fillOrOutline('#f5b916');
        ctx.beginPath();
        ctx.rect(-r * 0.66, -r * 0.11, r * 1.32, r * 0.17);
        fillOrOutline('#ffe066');
        if (!isOutlinePass) {
          ctx.strokeStyle = '#23120b';
          ctx.lineWidth = r * 0.05;
          ctx.strokeRect(-r * 0.66, -r * 0.11, r * 1.32, r * 0.17);
          ctx.fillStyle = '#2e1808';
          ctx.beginPath();
          ctx.arc(0, r * 0.26, r * 0.14, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillRect(-r * 0.055, r * 0.26, r * 0.11, r * 0.34);
          ctx.fillStyle = '#fff5bd';
          ctx.beginPath();
          ctx.ellipse(-r * 0.26, -r * 0.30, r * 0.18, r * 0.10, -0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'melon': {
        ctx.beginPath();
        ctx.rect(-r * 0.07, -r * 0.70, r * 0.14, r * 0.26);
        fillOrOutline('#498a26');
        ctx.beginPath();
        ctx.rect(-r * 0.36, -r * 0.75, r * 0.72, r * 0.12);
        fillOrOutline('#498a26');
        ctx.beginPath();
        ctx.arc(0, r * 0.10, r * 0.64, 0, Math.PI * 2);
        fillOrOutline('#63b538');
        if (!isOutlinePass) {
          ctx.strokeStyle = '#d4f2b6';
          ctx.lineWidth = r * 0.068;
          for (let k = -1; k <= 1; k++) {
            ctx.beginPath();
            ctx.ellipse(0, r * 0.10, r * (0.24 + Math.abs(k) * 0.27), r * 0.59, k * 0.34, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.moveTo(-r * 0.58, r * 0.10);
          ctx.lineTo(r * 0.58, r * 0.10);
          ctx.stroke();
        }
        break;
      }
      case 'pudding': {
        ctx.beginPath();
        ctx.ellipse(0, r * 0.54, r * 0.76, r * 0.19, 0, 0, Math.PI * 2);
        fillOrOutline('#f0f4fa');
        ctx.beginPath();
        ctx.moveTo(-r * 0.60, r * 0.50);
        ctx.lineTo(-r * 0.39, -r * 0.28);
        ctx.lineTo(r * 0.39, -r * 0.28);
        ctx.lineTo(r * 0.60, r * 0.50);
        ctx.closePath();
        fillOrOutline('#ffc926');
        ctx.beginPath();
        ctx.arc(0, -r * 0.48, r * 0.17, 0, Math.PI * 2);
        fillOrOutline('#e61c38');
        if (!isOutlinePass) {
          ctx.strokeStyle = '#23120b';
          ctx.lineWidth = r * 0.048;
          ctx.beginPath();
          ctx.ellipse(0, r * 0.54, r * 0.76, r * 0.19, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#6b2c0e';
          ctx.beginPath();
          ctx.moveTo(-r * 0.44, -r * 0.05);
          ctx.lineTo(-r * 0.39, -r * 0.30);
          ctx.lineTo(r * 0.39, -r * 0.30);
          ctx.lineTo(r * 0.44, -r * 0.05);
          ctx.quadraticCurveTo(r * 0.20, r * 0.06, 0, -r * 0.03);
          ctx.quadraticCurveTo(-r * 0.20, r * 0.07, -r * 0.44, -r * 0.05);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(-r * 0.05, -r * 0.52, r * 0.05, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'ebi': {
        ctx.beginPath();
        ctx.arc(0, r * 0.04, r * 0.43, -Math.PI * 0.85, Math.PI * 0.55);
        strokeOrOutline('#f24424', r * 0.40);
        ctx.beginPath();
        ctx.ellipse(-r * 0.12, r * 0.54, r * 0.24, r * 0.15, 0.5, 0, Math.PI * 2);
        fillOrOutline('#d92114');
        if (!isOutlinePass) {
          ctx.strokeStyle = '#ffe0cc';
          ctx.lineWidth = r * 0.085;
          for (let a = -2.0; a < 1.3; a += 0.72) {
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * r * 0.24, r * 0.04 + Math.sin(a) * r * 0.24);
            ctx.lineTo(Math.cos(a) * r * 0.59, r * 0.04 + Math.sin(a) * r * 0.59);
            ctx.stroke();
          }
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(-r * 0.42, -r * 0.22, r * 0.10, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#181414';
          ctx.beginPath();
          ctx.arc(-r * 0.43, -r * 0.22, r * 0.068, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'budo': {
        ctx.beginPath();
        ctx.rect(-r * 0.05, -r * 0.74, r * 0.10, r * 0.26);
        fillOrOutline('#6b3816');
        ctx.beginPath();
        ctx.ellipse(r * 0.20, -r * 0.56, r * 0.28, r * 0.14, -0.3, 0, Math.PI * 2);
        fillOrOutline('#2ca33d');
        const rows = [
          [-0.37, -0.24], [0, -0.24], [0.37, -0.24],
          [-0.21, 0.08], [0.21, 0.08],
          [0, 0.40]
        ];
        for (let i = 0; i < rows.length; i++) {
          ctx.beginPath();
          ctx.arc(rows[i][0] * r, rows[i][1] * r, r * 0.24, 0, Math.PI * 2);
          fillOrOutline('#7624bd');
        }
        if (!isOutlinePass) {
          ctx.strokeStyle = '#23120b';
          ctx.lineWidth = r * 0.042;
          for (let i = 0; i < rows.length; i++) {
            ctx.beginPath();
            ctx.arc(rows[i][0] * r, rows[i][1] * r, r * 0.24, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = '#d494ff';
            ctx.beginPath();
            ctx.arc((rows[i][0] - 0.07) * r, (rows[i][1] - 0.07) * r, r * 0.075, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        break;
      }
      case 'kasa': {
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.62);
        ctx.lineTo(0, r * 0.54);
        ctx.arc(-r * 0.13, r * 0.54, r * 0.13, 0, Math.PI);
        strokeOrOutline('#7d451b', r * 0.12);
        ctx.beginPath();
        ctx.arc(0, -r * 0.04, r * 0.70, Math.PI, 0);
        ctx.closePath();
        fillOrOutline('#e0222d');
        if (!isOutlinePass) {
          ctx.fillStyle = '#fff5e0';
          ctx.beginPath();
          ctx.moveTo(0, -r * 0.74);
          ctx.lineTo(-r * 0.28, -r * 0.04);
          ctx.lineTo(r * 0.28, -r * 0.04);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#23120b';
          ctx.lineWidth = r * 0.048;
          ctx.beginPath();
          ctx.arc(0, -r * 0.04, r * 0.70, Math.PI, 0);
          ctx.closePath();
          ctx.stroke();
        }
        break;
      }
      case 'sensu': {
        ctx.beginPath();
        ctx.moveTo(0, r * 0.56);
        ctx.arc(0, r * 0.56, r * 1.15, -Math.PI * 0.81, -Math.PI * 0.19);
        ctx.closePath();
        fillOrOutline('#f7ba24');
        ctx.beginPath();
        ctx.arc(0, r * 0.56, r * 0.14, 0, Math.PI * 2);
        fillOrOutline('#8a3b14');
        if (!isOutlinePass) {
          ctx.strokeStyle = '#d9232e';
          ctx.lineWidth = r * 0.13;
          ctx.beginPath();
          ctx.arc(0, r * 0.56, r * 1.04, -Math.PI * 0.80, -Math.PI * 0.20);
          ctx.stroke();
          ctx.strokeStyle = '#5c280c';
          ctx.lineWidth = r * 0.052;
          for (let k = -2; k <= 2; k++) {
            const ang = -Math.PI * 0.5 + k * 0.23;
            ctx.beginPath();
            ctx.moveTo(0, r * 0.56);
            ctx.lineTo(Math.cos(ang) * r * 1.10, r * 0.56 + Math.sin(ang) * r * 1.10);
            ctx.stroke();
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

  // Paint high-visibility motif texture: 1024x1024 for 'ball', 512x512 for 'tile_unlit' / 'tile_lit'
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
      ctx.beginPath();
      ctx.arc(0, 0, 424, 0, Math.PI * 2);
      ctx.fill();

      ctx.lineWidth = isCrown ? 26 : 22;
      ctx.strokeStyle = isCrown ? '#d98a00' : bandColor;
      ctx.stroke();

      if (isCrown) {
        ctx.lineWidth = 12;
        ctx.strokeStyle = '#f7be16';
        ctx.beginPath();
        ctx.arc(0, 0, 392, 0, Math.PI * 2);
        ctx.stroke();
      }

      paintMotifIllustration(ctx, motifId, 346);
      ctx.restore();

      return toThreeTexture(canvas, true, 1, 1);
    }

    const W = 512, H = 512;
    const canvas = makeCanvas(W, H);
    const ctx = canvas.getContext('2d');
    const isLit = styleMode === 'tile_lit';
    const bandColor = MOTIF_BAND_COLORS[motifId] || '#b08d57';

    const bg = ctx.createRadialGradient(256, 256, 30, 256, 256, 330);
    if (isLit) {
      bg.addColorStop(0.0, '#fffdf0');
      bg.addColorStop(0.68, '#ffe268');
      bg.addColorStop(1.0, '#f59f00');
    } else {
      bg.addColorStop(0.0, '#ffffff');
      bg.addColorStop(0.78, '#f3e8d4');
      bg.addColorStop(1.0, '#dac7a4');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = isLit ? '#ff8811' : bandColor;
    ctx.lineWidth = isLit ? 28 : 20;
    ctx.strokeRect(16, 16, W - 32, H - 32);

    ctx.save();
    ctx.translate(256, 256);
    paintMotifIllustration(ctx, motifId, 184);
    ctx.restore();

    return toThreeTexture(canvas, true, 1, 1);
  }

  function generateContactAOTexture() {
    const S = 256;
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.03, S * 0.5, S * 0.5, S * 0.49);
    g.addColorStop(0.0, 'rgb(24, 16, 12)');
    g.addColorStop(0.46, 'rgb(112, 96, 86)');
    g.addColorStop(0.80, 'rgb(218, 210, 204)');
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
    const halfBox = 0.22;
    const cornerR = 0.16;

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

        const r = (22 + 233 * s) | 0;
        const g = (14 + 241 * s) | 0;
        const b = (10 + 245 * s) | 0;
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

    const tatamiFloor = generateTatamiFloor(lutA, 4, 3);
    const kohakuMaku = generateKohakuMaku(lutA, 4, 1);
    const hinokiWood = generateHinokiWood(lutA, 2, 2, false);
    const darkKeyakiWood = generateHinokiWood(lutB, 2, 2, true, hinokiWood);
    const banquetBrocade = generateBanquetBrocade(lutA, 3, 3);
    const brushedBrass = generateBrushedMetal(lutB, 2, 2, 'brass');
    const brushedSteel = generateBrushedMetal(lutB, 2, 2, 'steel', brushedBrass);
    const magnetRedMetal = generateBrushedMetal(lutA, 1, 1, 'red_metal', brushedBrass);
    const plasterWall = generateStonePlaster(lutA, 512, 3, 2, 'plaster');
    const graniteStone = generateStonePlaster(lutB, 512, 2, 2, 'granite');
    const snowGardenFloor = generateStonePlaster(lutB, 1024, 4, 3, 'snow_garden');
    const pondWater = generatePondWater(lutA, 3, 2);
    const washiPaper = generateWashiPaper(lutB, 2, 2, false);
    const chochinWashi = generateWashiPaper(lutA, 1, 1, true);
    const organicWeave = generateOrganicWeave(lutA, 2, 2);

    const kimonoPatterns = [];
    for (let k = 0; k < 6; k++) {
      const share = (k === 0 || k >= 3) ? organicWeave : null;
      kimonoPatterns.push(generateKimonoPattern(k & 1 ? lutB : lutA, k, share));
    }

    const skinMicro = generateSkinMicroMaps(lutA);
    const hairStrand = generateHairStrandMaps(lutB);
    const urushiGiftWrap = generateUrushiGiftWrap(lutA);
    const goldByobuLeaf = generateGoldByobuLeaf(lutB);
    const melonNet = generateMelonNetMaps(lutA);
    const komodaruStraw = generateKomodaruStraw(lutB);
    const pineBark = generatePineBarkMaps(lutA);
    const pineFoliageCutout = generatePineFoliageCutout(lutB);
    const ceramicMicro = generateCeramicMicroMaps(lutB);
    const glassDomeFresnel = generateGlassDomeFresnelTexture();
    const lanternHalo = generateLanternHaloTexture();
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
      MOTIF_LIST: MOTIF_LIST,
      tatamiFloor: tatamiFloor,
      kohakuMaku: kohakuMaku,
      hinokiWood: hinokiWood,
      darkKeyakiWood: darkKeyakiWood,
      banquetBrocade: banquetBrocade,
      brushedBrass: brushedBrass,
      brushedSteel: brushedSteel,
      magnetRedMetal: magnetRedMetal,
      plasterWall: plasterWall,
      graniteStone: graniteStone,
      snowGardenFloor: snowGardenFloor,
      pondWater: pondWater,
      washiPaper: washiPaper,
      chochinWashi: chochinWashi,
      organicWeave: organicWeave,
      kimonoPatterns: kimonoPatterns,
      skinMicro: skinMicro,
      hairStrand: hairStrand,
      urushiGiftWrap: urushiGiftWrap,
      goldByobuLeaf: goldByobuLeaf,
      melonNet: melonNet,
      komodaruStraw: komodaruStraw,
      pineBark: pineBark,
      pineFoliageCutout: pineFoliageCutout,
      ceramicMicro: ceramicMicro,
      glassDomeFresnel: glassDomeFresnel,
      lanternHalo: lanternHalo,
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
