(function (global) {
  'use strict';

  var VAL_LUT = new Float32Array(256 * 256);
  var FBM4_LUT = new Float32Array(256 * 256);
  var FBM8_LUT = new Float32Array(256 * 256);

  function clampByte(v) {
    return v < 0 ? 0 : (v > 255 ? 255 : (v | 0));
  }

  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(e0, e1, x) {
    var t = clamp01((x - e0) / Math.max(0.00001, e1 - e0));
    return t * t * (3.0 - 2.0 * t);
  }

  function sampleNoise(x, y, period) {
    var p = period || 256;
    var xi = Math.floor(x);
    var yi = Math.floor(y);
    var xf = x - xi;
    var yf = y - yi;
    var u = xf * xf * (3.0 - 2.0 * xf);
    var v = yf * yf * (3.0 - 2.0 * yf);

    var mask = (p - 1) & 255;
    var x0 = xi & mask;
    var y0 = yi & mask;
    var x1 = (xi + 1) & mask;
    var y1 = (yi + 1) & mask;

    var row0 = y0 << 8;
    var row1 = y1 << 8;
    var n00 = VAL_LUT[row0 | x0];
    var n10 = VAL_LUT[row0 | x1];
    var n01 = VAL_LUT[row1 | x0];
    var n11 = VAL_LUT[row1 | x1];

    return lerp(lerp(n00, n10, u), lerp(n01, n11, u), v);
  }

  function fbmCompute(u, v, baseFreq, octaves) {
    var sum = 0.0;
    var amp = 0.5;
    var norm = 0.0;
    var freq = baseFreq;
    for (var i = 0; i < octaves; i++) {
      sum += amp * sampleNoise(u * freq, v * freq, freq);
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  }

  (function initNoiseAndFbmLUT() {
    for (var y = 0; y < 256; y++) {
      for (var x = 0; x < 256; x++) {
        var h = Math.imul(x * 374761393 + y * 668265263 + 0x9e3779b9, 1274126177);
        h = (h ^ (h >>> 15)) >>> 0;
        VAL_LUT[(y << 8) | x] = (h & 0xffff) / 65535.0;
      }
    }
    for (var fy = 0; fy < 256; fy++) {
      var fv = fy / 256.0;
      for (var fx = 0; fx < 256; fx++) {
        var fu = fx / 256.0;
        var idx = (fy << 8) | fx;
        FBM4_LUT[idx] = fbmCompute(fu, fv, 4, 3);
        FBM8_LUT[idx] = fbmCompute(fu, fv, 8, 4);
      }
    }
  })();

  // シームレス高速バイリニアFBM参照 (1024x1024生成を約8倍高速化)
  function fbmTile(u, v, baseFreq) {
    var lut = (baseFreq <= 4) ? FBM4_LUT : FBM8_LUT;
    var sx = u * 256.0;
    var sy = v * 256.0;
    var xi = Math.floor(sx);
    var yi = Math.floor(sy);
    var xf = sx - xi;
    var yf = sy - yi;
    var x0 = xi & 255;
    var y0 = yi & 255;
    var x1 = (xi + 1) & 255;
    var y1 = (yi + 1) & 255;
    var r0 = y0 << 8;
    var r1 = y1 << 8;
    var a = lut[r0 | x0] + (lut[r0 | x1] - lut[r0 | x0]) * xf;
    var b = lut[r1 | x0] + (lut[r1 | x1] - lut[r1 | x0]) * xf;
    return a + (b - a) * yf;
  }

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function buildNormalCanvasFromHeight(heightBuf, size, strength) {
    var c = makeCanvas(size, size);
    var ctx = c.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var mask = size - 1;

    for (var y = 0; y < size; y++) {
      var ym = (y - 1) & mask;
      var yp = (y + 1) & mask;
      var row = y * size;
      var rowM = ym * size;
      var rowP = yp * size;
      for (var x = 0; x < size; x++) {
        var xm = (x - 1) & mask;
        var xp = (x + 1) & mask;

        var dx = (heightBuf[row + xm] - heightBuf[row + xp]) * strength;
        var dy = (heightBuf[rowM + x] - heightBuf[rowP + x]) * strength;
        var invLen = 127.5 / Math.sqrt(dx * dx + dy * dy + 1.0);

        var idx = (row + x) << 2;
        d[idx] = clampByte(dx * invLen + 127.5);
        d[idx + 1] = clampByte(dy * invLen + 127.5);
        d[idx + 2] = clampByte(invLen + 127.5);
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  function buildGrayscaleCanvas(buf, size) {
    var c = makeCanvas(size, size);
    var ctx = c.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var len = size * size;
    for (var i = 0; i < len; i++) {
      var g = clampByte(buf[i] * 255);
      var idx = i << 2;
      d[idx] = g;
      d[idx + 1] = g;
      d[idx + 2] = g;
      d[idx + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  var TARGET_ANISOTROPY = 8;

  function toTexture(canvas, repeatX, repeatY, isSRGB) {
    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.anisotropy = TARGET_ANISOTROPY;
    if (isSRGB && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  function cloneSetWithRepeat(canvases, rx, ry) {
    var out = {};
    if (canvases.color) out.map = toTexture(canvases.color, rx, ry, true);
    if (canvases.normal) out.normalMap = toTexture(canvases.normal, rx, ry, false);
    if (canvases.bump) out.bumpMap = toTexture(canvases.bump, rx, ry, false);
    if (canvases.rough) out.roughnessMap = toTexture(canvases.rough, rx, ry, false);
    return out;
  }

  // 1. 校舎廊下の桜・楢細幅フローリング (1024x1024: 横16列・縦6段乱尺・実寸約9.3cm幅)
  function generateCorridorFloorWoodSet() {
    var size = 1024;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var heightBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    var planksAcross = 16;
    var plankW = size / planksAcross;
    var rowsAlong = 6.0;
    var seamXLim = 1.98 / plankW;
    var seamYLim = 1.65 / (size / rowsAlong);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var colIdx = x >> 6; // plankW = 64
        var localX = (x & 63) / 64.0;
        var stagger = ((colIdx * 43 + 17) % 97) / 97.0;
        var scaledV = v * rowsAlong + stagger;
        var rowIdx = scaledV | 0;
        var boardY = scaledV - rowIdx;

        var boardHash = ((colIdx * 73 + (rowIdx % 6) * 151) & 255) | (((colIdx * 29 + rowIdx * 97) & 255) << 8);
        var boardSeed = VAL_LUT[boardHash];
        var heartMix = VAL_LUT[(boardHash + 517) & 0xffff];

        var drift = fbmTile(u * 1.5 + boardSeed * 0.7, v * 0.5 + heartMix * 0.4, 8);
        var isMasame = (boardHash & 3) !== 0;
        var grainFreq = isMasame ? (3.2 + heartMix * 2.2) : (1.7 + heartMix * 1.3);
        var grainArg = isMasame
          ? (localX * grainFreq + (drift - 0.5) * 0.85)
          : (Math.abs(localX - 0.5) * 2.4 * grainFreq + (drift - 0.5) * 1.15);
        var grain = Math.sin(grainArg * Math.PI * 2.0) * 0.5 + 0.5;
        var vesselPores = VAL_LUT[(((y >> 1) & 255) << 8) | ((x + ((boardSeed * 127) | 0)) & 255)];

        var seamX = localX < 0.5 ? localX : (1.0 - localX);
        var seamY = boardY < 0.5 ? boardY : (1.0 - boardY);
        var groove = 1.0;
        if (seamX < seamXLim) groove = seamX / seamXLim;
        if (seamY < seamYLim) {
          var gy = seamY / seamYLim;
          if (gy < groove) groove = gy;
        }

        // 濃琥珀 RGB(132,76,38) 〜 飴色 RGB(198,138,76)
        var baseR = 132 + (198 - 132) * boardSeed;
        var baseG = 76 + (138 - 76) * (boardSeed * 0.92 + heartMix * 0.08);
        var baseB = 38 + (76 - 38) * (boardSeed * 0.85 + heartMix * 0.15);

        var fiberMod = 0.92 + grain * 0.11 + (vesselPores - 0.5) * 0.08;
        var aoMult = 0.24 + 0.76 * groove;

        var p = (y << 10) | x;
        var idx = p << 2;
        d[idx] = clampByte(baseR * fiberMod * aoMult);
        d[idx + 1] = clampByte(baseG * fiberMod * aoMult);
        d[idx + 2] = clampByte(baseB * fiberMod * aoMult);
        d[idx + 3] = 255;

        heightBuf[p] = groove * 0.86 + grain * 0.08 + vesselPores * 0.06;
        var faceRough = 0.28 + (1.0 - grain) * 0.07 + vesselPores * 0.05;
        roughBuf[p] = clamp01(0.78 + (faceRough - 0.78) * groove);
      }
    }
    ctx.putImageData(img, 0, 0);

    var normalCanvas = buildNormalCanvasFromHeight(heightBuf, size, 2.8);
    var roughCanvas = buildGrayscaleCanvas(roughBuf, size);

    return {
      canvases: { color: colorCanvas, normal: normalCanvas, rough: roughCanvas },
      map: toTexture(colorCanvas, 3.5, 83.75, true),
      normalMap: toTexture(normalCanvas, 3.5, 83.75, false),
      roughnessMap: toTexture(roughCanvas, 3.5, 83.75, false)
    };
  }

  // 2. ワックス掛け鏡面ツヤ床帯 (1024x1024: 16列細幅板目＋ポリッシャー円弧バフ艶ムラ)
  function generateWaxedWoodStripSet() {
    var size = 1024;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var heightBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      var sinV = Math.sin(v * Math.PI * 6.0) * 0.22;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var colIdx = x >> 6;
        var localX = (x & 63) / 64.0;
        var stagger = ((colIdx * 43 + 17) % 97) / 97.0;
        var rowIdx = (v * 3.0 + stagger) | 0;
        var boardSeed = VAL_LUT[((colIdx * 73 + rowIdx * 151) & 0xffff)];

        var drift = fbmTile(u * 1.5 + boardSeed, v * 0.6, 8);
        var grain = Math.sin((localX * 3.8 + (drift - 0.5) * 0.8) * Math.PI * 2.0) * 0.5 + 0.5;

        var buffCx = (u * 2.0) - ((u * 2.0) | 0) - 0.5;
        var buffCy = ((v * 3.0 + sinV) % 1.0) - 0.5;
        var buffArc = Math.sin(Math.sqrt(buffCx * buffCx + buffCy * buffCy) * 26.0) * 0.5 + 0.5;

        var seamX = localX < 0.5 ? localX : (1.0 - localX);
        var groove = seamX < 0.030 ? (seamX / 0.030) : 1.0;

        var baseR = 176 + 56 * boardSeed;
        var baseG = 116 + 52 * boardSeed;
        var baseB = 52 + 34 * boardSeed;
        var glossTint = 0.92 + grain * 0.10 + buffArc * 0.08;
        var aoMult = 0.52 + 0.48 * groove;

        var p = (y << 10) | x;
        var idx = p << 2;
        d[idx] = clampByte(baseR * glossTint * aoMult);
        d[idx + 1] = clampByte(baseG * glossTint * aoMult);
        d[idx + 2] = clampByte(baseB * glossTint * aoMult);
        d[idx + 3] = 255;

        heightBuf[p] = groove * 0.92 + buffArc * 0.04 + grain * 0.04;
        var faceR = 0.06 + (1.0 - buffArc) * 0.055 + (1.0 - grain) * 0.025;
        roughBuf[p] = clamp01(0.14 + (faceR - 0.14) * groove);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 3.1, 2.2, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 0.9), 3.1, 2.2, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 3.1, 2.2, false)
    };
  }

  // 3A. 構造柱・天井梁・門枠の古材杉 (512x512)
  function generateStructuralCedarSet() {
    var size = 512;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var heightBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    var knots = [
      { u: 0.27, v: 0.34, r: 0.032 },
      { u: 0.74, v: 0.78, r: 0.026 }
    ];

    for (var y = 0; y < size; y++) {
      var v = y / size;
      var endPatina = 1.0 - 0.16 * (1.0 - smoothstep(0.0, 0.09, Math.min(v, 1.0 - v)));
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var subtleWarp = (fbmTile(u, v * 0.25, 4) - 0.5) * 0.42;
        var knotDeflect = 0.0;
        var knotDark = 1.0;
        for (var k = 0; k < knots.length; k++) {
          var du = u - knots[k].u;
          var dv = (v - knots[k].v) * 1.9;
          var dist = Math.sqrt(du * du + dv * dv);
          if (dist < knots[k].r * 3.2) {
            knotDeflect += (du >= 0 ? 1 : -1) * Math.exp(-dist / knots[k].r) * 0.35;
          }
          if (dist < knots[k].r) {
            knotDark = Math.min(knotDark, 0.48 + 0.52 * (dist / knots[k].r));
          }
        }

        var masame = Math.sin((u * 46.0 + subtleWarp + knotDeflect) * Math.PI * 2.0) * 0.5 + 0.5;
        var fineGrain = VAL_LUT[((y & 255) << 8) | (x & 255)];
        var ageMottle = fbmTile(u * 2, v, 4);

        var t = clamp01(masame * 0.55 + ageMottle * 0.30 + fineGrain * 0.15);
        var p = (y << 9) | x;
        var idx = p << 2;
        d[idx] = clampByte(lerp(96, 134, t) * knotDark * endPatina);
        d[idx + 1] = clampByte(lerp(58, 84, t) * knotDark * endPatina);
        d[idx + 2] = clampByte(lerp(33, 48, t) * knotDark * endPatina);
        d[idx + 3] = 255;

        heightBuf[p] = masame * 0.55 + fineGrain * 0.35 + knotDark * 0.10;
        roughBuf[p] = clamp01(0.52 + (1.0 - masame) * 0.10 + (1.0 - knotDark) * 0.08 + (fineGrain - 0.5) * 0.06);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 1, 2, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 2.2), 1, 2, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 1, 2, false)
    };
  }

  // 3B. 腰壁の縦羽目板 (1024x1024: 縦16枚羽目板＋V目地溝＋上下24px接地汚れ陰影＋板別±12%個体差)
  function generateWainscotHinokiSet() {
    var size = 1024;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var heightBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      var topDist = size - 1 - y;
      var botDist = y;
      var topAO = topDist < 24 ? lerp(0.52, 1.0, smoothstep(0, 24, topDist)) : 1.0;
      var botAO = botDist < 24 ? lerp(0.48, 1.0, smoothstep(0, 24, botDist)) : 1.0;
      var edgePatina = topAO * botAO;

      for (var x = 0; x < size; x++) {
        var u = x / size;
        var slatIdx = x >> 6; // 16枚の縦羽目板
        var localU = (x & 63) / 64.0;

        var seedA = VAL_LUT[(slatIdx * 97 + 13) & 255];
        var seedB = VAL_LUT[(slatIdx * 173 + 59) & 255];
        var lumVar = 1.0 + (seedA - 0.5) * 0.24;
        var warmShift = (seedB - 0.5) * 14.0;

        var drift = (fbmTile(u * 2.0 + seedA, v * 0.7, 8) - 0.5) * 0.55;
        var grain = Math.sin((localU * 9.5 + drift) * Math.PI * 2.0) * 0.5 + 0.5;
        var fiber = VAL_LUT[(((y >> 1) & 255) << 8) | (x & 255)];

        var edgeDist = localU < 0.5 ? localU : (1.0 - localU);
        var vGroove = edgeDist < 0.055 ? (edgeDist / 0.055) : 1.0;
        var chamferHighlight = (edgeDist >= 0.048 && edgeDist < 0.088) ? 1.05 : 1.0;

        var baseR = (176 + warmShift + grain * 18) * lumVar;
        var baseG = (120 + warmShift * 0.55 + grain * 14) * lumVar;
        var baseB = (70 + grain * 9) * lumVar;
        var grooveShade = (0.18 + 0.82 * vGroove) * chamferHighlight * edgePatina * (0.94 + fiber * 0.12);

        var p = (y << 10) | x;
        var idx = p << 2;
        d[idx] = clampByte(baseR * grooveShade);
        d[idx + 1] = clampByte(baseG * grooveShade);
        d[idx + 2] = clampByte(baseB * grooveShade);
        d[idx + 3] = 255;

        heightBuf[p] = vGroove * 0.88 + grain * 0.06 + fiber * 0.06;
        roughBuf[p] = clamp01(0.84 + (0.44 + (1.0 - grain) * 0.08 + (1.0 - edgePatina) * 0.18 - 0.84) * vGroove);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 1, 1, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 3.0), 1, 1, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 1, 1, false)
    };
  }

  // 3C. 引き戸・教室ドア・ロッカー建具の檜木目 (512x512)
  function generateDoorCypressSet() {
    var size = 512;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var heightBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var gentle = (fbmTile(u * 1.5, v * 0.4, 4) - 0.5) * 0.32;
        var masame = Math.sin((u * 34.0 + gentle) * Math.PI * 2.0) * 0.5 + 0.5;
        var silkFiber = VAL_LUT[(((y >> 1) & 255) << 8) | (x & 255)];
        var band = fbmTile(u * 2, v, 4);

        var t = clamp01(masame * 0.52 + band * 0.32 + silkFiber * 0.16);
        var p = (y << 9) | x;
        var idx = p << 2;
        d[idx] = clampByte(lerp(176, 208, t));
        d[idx + 1] = clampByte(lerp(122, 152, t));
        d[idx + 2] = clampByte(lerp(72, 96, t));
        d[idx + 3] = 255;

        heightBuf[p] = masame * 0.52 + silkFiber * 0.48;
        roughBuf[p] = clamp01(0.44 + (1.0 - masame) * 0.09 + silkFiber * 0.05);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 1, 1, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 1.7), 1, 1, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 1, 1, false)
    };
  }

  // 4. 漆喰・モルタル壁 (1024x1024)
  function generatePlasterWallSet() {
    var size = 1024;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var bumpBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      var lowerCalm = lerp(1.0, 0.91, smoothstep(0.55, 1.0, v));
      var cosV = Math.cos(v * Math.PI * 4.0) * 0.45;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var cloud = fbmTile(u, v, 8);
        var trowelArc = Math.sin((u * 5.0 + cosV + cloud * 1.6) * Math.PI * 2.0) * 0.5 + 0.5;
        var sandGrit = VAL_LUT[((y & 255) << 8) | (x & 255)];

        var mixT = clamp01(cloud * 0.72 + trowelArc * 0.16 + sandGrit * 0.12);
        var p = (y << 10) | x;
        var idx = p << 2;
        d[idx] = clampByte((207 + 23 * mixT) * lowerCalm);
        d[idx + 1] = clampByte((192 + 24 * mixT) * lowerCalm);
        d[idx + 2] = clampByte((163 + 27 * mixT) * lowerCalm);
        d[idx + 3] = 255;

        bumpBuf[p] = clamp01(0.38 + trowelArc * 0.28 + sandGrit * 0.34);
        roughBuf[p] = clamp01(0.80 + sandGrit * 0.14 - trowelArc * 0.05);
      }
    }
    ctx.putImageData(img, 0, 0);

    var bumpCanvas = buildGrayscaleCanvas(bumpBuf, size);
    var roughCanvas = buildGrayscaleCanvas(roughBuf, size);

    return {
      canvases: { color: colorCanvas, bump: bumpCanvas, rough: roughCanvas },
      map: toTexture(colorCanvas, 1, 1, true),
      bumpMap: toTexture(bumpCanvas, 1, 1, false),
      roughnessMap: toTexture(roughCanvas, 1, 1, false)
    };
  }

  // 5. 縦モールすりガラス (512x512: 横32本フルート凹凸)
  function generateRibbedFrostedGlassSet() {
    var size = 512;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var heightBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var ribPhase = (x & 15) / 16.0; // 512 / 16 = 32本
        var centered = (ribPhase - 0.5) * 2.0;
        var arch = Math.sqrt(Math.max(0.0, 1.0 - centered * centered));
        var sandFrost = VAL_LUT[((y & 255) << 8) | (x & 255)];
        var mist = fbmTile(u, v, 8);

        var lum = 0.85 + arch * 0.11 + (mist - 0.5) * 0.06;
        var p = (y << 9) | x;
        var idx = p << 2;
        d[idx] = clampByte(220 * lum);
        d[idx + 1] = clampByte(236 * lum);
        d[idx + 2] = clampByte(244 * lum);
        d[idx + 3] = 255;

        heightBuf[p] = arch * 0.86 + sandFrost * 0.14;
        roughBuf[p] = clamp01(0.18 + (1.0 - arch) * 0.14 + sandFrost * 0.10);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 1, 1, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 2.6), 1, 1, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 1, 1, false)
    };
  }

  // 6. 本革・クラリーノランドセル専用シボ革 (512x512: シボ＋外周18px内側ステッチ＋艶低粗度)
  function generateRandoseruLeatherSet() {
    var size = 512;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var heightBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var p1 = sampleNoise(u * 128, v * 128, 128);
        var p2 = VAL_LUT[((y & 255) << 8) | (x & 255)];
        var pebble = 1.0 - Math.abs(p1 - 0.5) * 1.4;
        var micro = p2 * 0.35 + pebble * 0.65;

        var dxB = Math.min(x, size - 1 - x);
        var dyB = Math.min(y, size - 1 - y);
        var borderDist = Math.min(dxB, dyB);
        var onStitchLine = Math.abs(borderDist - 18.0) <= 1.8 && borderDist >= 15.0;
        var alongCoord = (dxB < dyB) ? y : x;
        var mod10 = alongCoord % 10;
        var isStitch = onStitchLine && (mod10 >= 2 && mod10 <= 7);
        var isStitchHole = Math.abs(borderDist - 18.0) <= 1.5 && (mod10 < 2 || mod10 > 7);

        var p = (y << 9) | x;
        var idx = p << 2;
        if (isStitch) {
          d[idx] = 255;
          d[idx + 1] = 248;
          d[idx + 2] = 228;
          d[idx + 3] = 255;
          heightBuf[p] = 0.96;
          roughBuf[p] = 0.62;
        } else {
          var holeShade = isStitchHole ? 0.55 : 1.0;
          var leatherTone = (0.93 + micro * 0.09) * holeShade;
          d[idx] = clampByte(246 * leatherTone);
          d[idx + 1] = clampByte(238 * leatherTone);
          d[idx + 2] = clampByte(238 * leatherTone);
          d[idx + 3] = 255;
          heightBuf[p] = isStitchHole ? 0.12 : (0.45 + micro * 0.35);
          roughBuf[p] = clamp01(0.14 + (1.0 - micro) * 0.10);
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 1, 1, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 1.4), 1, 1, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 1, 1, false)
    };
  }

  // 7A. 学ラン・スラックス用厚手ウールサージ織り (512x512)
  function generateWoolUniformSet() {
    var size = 512;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var heightBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var twill = Math.sin(((x + y * 2) % 6) / 6.0 * Math.PI * 2.0) * 0.5 + 0.5;
        var nap = VAL_LUT[((y & 255) << 8) | (x & 255)];
        var drape = fbmTile(u, v, 4);

        var weave = twill * 0.55 + nap * 0.45;
        var tone = 0.86 + weave * 0.10 + (drape - 0.5) * 0.10;
        var p = (y << 9) | x;
        var idx = p << 2;
        d[idx] = clampByte(242 * tone);
        d[idx + 1] = clampByte(244 * tone);
        d[idx + 2] = clampByte(250 * tone);
        d[idx + 3] = 255;

        heightBuf[p] = weave * 0.72 + drape * 0.28;
        roughBuf[p] = clamp01(0.84 + (1.0 - weave) * 0.08 + nap * 0.03);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 4, 4, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 1.6), 4, 4, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 4, 4, false)
    };
  }

  // 7B. 平織り帆布 (512x512)
  function generateCottonCanvasSet() {
    var size = 512;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var heightBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      var wy = Math.sin((y / 5.0) * Math.PI * 2.0) * 0.5 + 0.5;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var wx = Math.sin((x / 5.0) * Math.PI * 2.0) * 0.5 + 0.5;
        var plain = (((x / 5) | 0) + ((y / 5) | 0)) & 1 ? wx : wy;
        var wrinkle = fbmTile(u, v, 4);

        var tone = 0.88 + plain * 0.09 + (wrinkle - 0.5) * 0.08;
        var p = (y << 9) | x;
        var idx = p << 2;
        d[idx] = clampByte(248 * tone);
        d[idx + 1] = clampByte(246 * tone);
        d[idx + 2] = clampByte(240 * tone);
        d[idx + 3] = 255;

        heightBuf[p] = plain * 0.68 + wrinkle * 0.32;
        roughBuf[p] = clamp01(0.66 + (1.0 - plain) * 0.14);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 3, 3, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 2.1), 3, 3, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 3, 3, false)
    };
  }

  // 7C. 加硫ゴム (512x512)
  function generateShoeRubberSet() {
    var size = 512;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var heightBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      var sinY = Math.sin(v * Math.PI * 64.0);
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var stipple = VAL_LUT[((y & 255) << 8) | (x & 255)];
        var diamond = (Math.sin(u * Math.PI * 64.0) * sinY) * 0.5 + 0.5;
        var sheen = 0.90 + diamond * 0.06 + (stipple - 0.5) * 0.08;

        var p = (y << 9) | x;
        var idx = p << 2;
        var cVal = clampByte(246 * sheen);
        d[idx] = cVal;
        d[idx + 1] = cVal;
        d[idx + 2] = cVal;
        d[idx + 3] = 255;

        heightBuf[p] = diamond * 0.55 + stipple * 0.45;
        roughBuf[p] = clamp01(0.36 + (1.0 - diamond) * 0.08 + stipple * 0.04);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 2, 2, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 1.5), 2, 2, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 2, 2, false)
    };
  }

  // 8A. 深い縦割れ樹皮 (512x512)
  function generateTreeBarkSet() {
    var size = 512;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var heightBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var warp = (fbmTile(u * 2, v, 8) - 0.5) * 1.4;
        var fissure = Math.abs(Math.sin((u * 14.0 + warp) * Math.PI));
        var ridge = Math.pow(fissure, 0.55);
        var flake = VAL_LUT[(((y >> 1) & 255) << 8) | (x & 255)];
        var mossPatch = smoothstep(0.62, 0.84, fbmTile(u + 0.3, v * 1.5, 4));

        var mixT = ridge * 0.8 + flake * 0.2;
        var r = lerp(52, 116, mixT);
        var g = lerp(42, 94, mixT);
        var b = lerp(34, 74, mixT);

        var p = (y << 9) | x;
        var idx = p << 2;
        d[idx] = clampByte(lerp(r, 76, mossPatch * 0.42));
        d[idx + 1] = clampByte(lerp(g, 92, mossPatch * 0.48));
        d[idx + 2] = clampByte(lerp(b, 56, mossPatch * 0.42));
        d[idx + 3] = 255;

        heightBuf[p] = ridge * 0.78 + flake * 0.22;
        roughBuf[p] = clamp01(0.84 + (1.0 - ridge) * 0.12);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 2, 3, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 3.6), 2, 3, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 2, 3, false)
    };
  }

  // 8B. 小葉シルエットとクチクラ艶・自己遮蔽暗部を持つ葉塊テクスチャ (512x512)
  function generateLeafClusterSet() {
    var size = 512;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');

    ctx.fillStyle = 'rgb(26, 60, 28)';
    ctx.fillRect(0, 0, size, size);

    var layerSpecs = [
      { count: 220, minLen: 22, maxLen: 34, r0: 28, g0: 66, b0: 30, r1: 44, g1: 88, b1: 36 },
      { count: 240, minLen: 18, maxLen: 30, r0: 46, g0: 96, b0: 38, r1: 68, g1: 126, b1: 48 },
      { count: 240, minLen: 16, maxLen: 26, r0: 70, g0: 132, b0: 50, r1: 94, g1: 156, b1: 62 },
      { count: 190, minLen: 13, maxLen: 22, r0: 96, g0: 158, b0: 62, r1: 118, g1: 180, b1: 76 }
    ];

    var seedIdx = 11;
    function nextRand() {
      seedIdx = (seedIdx * 1664525 + 1013904223) >>> 0;
      return (seedIdx & 0xffff) / 65535.0;
    }

    function drawSingleLeaf(cx, cy, len, wid, ang, fillCol, veinCol) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.fillStyle = fillCol;
      ctx.beginPath();
      ctx.moveTo(-len * 0.5, 0);
      ctx.quadraticCurveTo(-len * 0.08, -wid, len * 0.52, 0);
      ctx.quadraticCurveTo(-len * 0.08, wid, -len * 0.5, 0);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = veinCol;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-len * 0.42, 0);
      ctx.lineTo(len * 0.36, 0);
      ctx.stroke();
      ctx.restore();
    }

    for (var li = 0; li < layerSpecs.length; li++) {
      var sp = layerSpecs[li];
      for (var i = 0; i < sp.count; i++) {
        var cx = nextRand() * size;
        var cy = nextRand() * size;
        var len = lerp(sp.minLen, sp.maxLen, nextRand());
        var wid = len * lerp(0.36, 0.52, nextRand());
        var ang = nextRand() * Math.PI * 2.0;
        var t = nextRand();
        var rr = clampByte(lerp(sp.r0, sp.r1, t));
        var gg = clampByte(lerp(sp.g0, sp.g1, t));
        var bb = clampByte(lerp(sp.b0, sp.b1, t));
        var fillCol = 'rgb(' + rr + ',' + gg + ',' + bb + ')';
        var veinCol = 'rgba(' + clampByte(rr + 24) + ',' + clampByte(gg + 28) + ',' + clampByte(bb + 16) + ',0.55)';

        var oxList = [0];
        var oyList = [0];
        if (cx < len) oxList.push(size);
        else if (cx > size - len) oxList.push(-size);
        if (cy < len) oyList.push(size);
        else if (cy > size - len) oyList.push(-size);

        for (var xi = 0; xi < oxList.length; xi++) {
          for (var yi = 0; yi < oyList.length; yi++) {
            drawSingleLeaf(cx + oxList[xi], cy + oyList[yi], len, wid, ang, fillCol, veinCol);
          }
        }
      }
    }

    var img = ctx.getImageData(0, 0, size, size);
    var d = img.data;
    var heightBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    for (var p = 0; p < size * size; p++) {
      var idx = p << 2;
      var lum = (d[idx] * 0.28 + d[idx + 1] * 0.58 + d[idx + 2] * 0.14) / 255.0;
      var micro = VAL_LUT[p & 0xffff];
      heightBuf[p] = clamp01(lum * 0.88 + micro * 0.12);
      roughBuf[p] = clamp01(lerp(0.60, 0.36, clamp01((lum - 0.18) * 1.9)) + (micro - 0.5) * 0.04);
    }

    return {
      map: toTexture(colorCanvas, 2, 2, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 2.4), 2, 2, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 2, 2, false)
    };
  }

  // 8C. 学校校庭の真砂土グラウンド (1024x1024)
  function generateSchoolyardSandSet() {
    var size = 1024;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var bumpBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var patch = fbmTile(u, v, 8);
        var rake = Math.sin((v * 48.0 + (patch - 0.5) * 1.2) * Math.PI * 2.0) * 0.5 + 0.5;
        var gritA = VAL_LUT[(((y >> 1) & 255) << 8) | ((x >> 1) & 255)];
        var quartz = VAL_LUT[((y & 255) << 8) | (x & 255)];
        var sparkle = quartz > 0.93 ? 1.12 : (quartz < 0.08 ? 0.86 : 1.0);

        var t = clamp01(patch * 0.62 + gritA * 0.28 + rake * 0.10);
        var p = (y << 10) | x;
        var idx = p << 2;
        d[idx] = clampByte((158 + 38 * t) * sparkle);
        d[idx + 1] = clampByte((130 + 38 * t) * sparkle);
        d[idx + 2] = clampByte((92 + 34 * t) * sparkle);
        d[idx + 3] = 255;

        bumpBuf[p] = clamp01(gritA * 0.48 + quartz * 0.34 + rake * 0.18);
        roughBuf[p] = clamp01(0.86 + (1.0 - gritA) * 0.07 + (quartz > 0.93 ? -0.06 : 0.03));
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 12, 72, true),
      bumpMap: toTexture(buildGrayscaleCanvas(bumpBuf, size), 12, 72, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 12, 72, false)
    };
  }

  // 8D. 花壇の赤茶焼きレンガ目地 (512x512)
  function generateBrickEdgingSet() {
    var size = 512;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var heightBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    var rows = 8;
    var cols = 4;

    for (var y = 0; y < size; y++) {
      var v = y / size;
      var rowIdx = (v * rows) | 0;
      var localY = (v * rows) - rowIdx;
      var shift = (rowIdx & 1) * 0.5;

      for (var x = 0; x < size; x++) {
        var u = x / size;
        var su = (u * cols + shift) % cols;
        var colIdx = su | 0;
        var localX = su - colIdx;

        var bSeed = VAL_LUT[((rowIdx * 53 + colIdx * 29) & 255)];
        var kiln = fbmTile(u * 2, v * 2, 8);
        var grit = VAL_LUT[((y & 255) << 8) | (x & 255)];

        var ex = Math.min(localX, 1.0 - localX);
        var ey = Math.min(localY, 1.0 - localY);
        var mortar = 1.0;
        if (ex < 0.048) mortar = Math.min(mortar, ex / 0.048);
        if (ey < 0.095) mortar = Math.min(mortar, ey / 0.095);

        var brR = lerp(142, 192, bSeed) * (0.85 + kiln * 0.25);
        var brG = lerp(68, 98, bSeed) * (0.85 + kiln * 0.22);
        var brB = lerp(52, 74, bSeed) * (0.85 + kiln * 0.20);

        var p = (y << 9) | x;
        var idx = p << 2;
        d[idx] = clampByte(lerp(164 * (0.9 + grit * 0.2), brR, mortar));
        d[idx + 1] = clampByte(lerp(156 * (0.9 + grit * 0.2), brG, mortar));
        d[idx + 2] = clampByte(lerp(142 * (0.9 + grit * 0.2), brB, mortar));
        d[idx + 3] = 255;

        heightBuf[p] = mortar * 0.80 + kiln * 0.12 + grit * 0.08;
        roughBuf[p] = clamp01(0.74 + (1.0 - mortar) * 0.18 + grit * 0.06);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 4, 1, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 2.8), 4, 1, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 4, 1, false)
    };
  }

  // 9. 掲示板コルク面 (512x512)
  function generateCorkBoardSet() {
    var size = 512;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var bumpBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var granuleA = sampleNoise(u * 128, v * 128, 128);
        var granuleB = VAL_LUT[((y & 255) << 8) | (x & 255)];
        var cell = Math.abs(granuleA - 0.5) * 1.4 + granuleB * 0.45;
        var tone = 0.82 + cell * 0.30;

        var p = (y << 9) | x;
        var idx = p << 2;
        d[idx] = clampByte(136 * tone);
        d[idx + 1] = clampByte(98 * tone);
        d[idx + 2] = clampByte(64 * tone);
        d[idx + 3] = 255;

        bumpBuf[p] = clamp01(cell * 0.75);
        roughBuf[p] = clamp01(0.85 + (1.0 - granuleB) * 0.08);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 2, 1, true),
      bumpMap: toTexture(buildGrayscaleCanvas(bumpBuf, size), 2, 1, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 2, 1, false)
    };
  }

  // 犬走り・石畳側溝アプローチ (512x512)
  function generateStoneCourtyardSet() {
    var size = 512;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var heightBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    var rows = 8;
    var cols = 4;

    for (var y = 0; y < size; y++) {
      var v = y / size;
      var rowIdx = (v * rows) | 0;
      var localY = (v * rows) - rowIdx;
      var rowShift = (rowIdx & 1) * 0.5;

      for (var x = 0; x < size; x++) {
        var u = x / size;
        var shiftedU = (u * cols + rowShift) % cols;
        var colIdx = shiftedU | 0;
        var localX = shiftedU - colIdx;

        var stoneSeed = VAL_LUT[((rowIdx * 31 + colIdx * 17) & 0xff)];
        var rock = fbmTile(u * 2, v * 2, 8);
        var speckle = VAL_LUT[((y & 255) << 8) | (x & 255)];

        var edgeX = Math.min(localX, 1.0 - localX);
        var edgeY = Math.min(localY, 1.0 - localY);
        var mortar = 1.0;
        if (edgeX < 0.055) mortar = Math.min(mortar, edgeX / 0.055);
        if (edgeY < 0.085) mortar = Math.min(mortar, edgeY / 0.085);

        var isWarmStone = stoneSeed > 0.55;
        var baseR = isWarmStone ? 162 : 144;
        var baseG = isWarmStone ? 152 : 142;
        var baseB = isWarmStone ? 138 : 136;

        var shade = 0.78 + stoneSeed * 0.20 + (rock - 0.5) * 0.18 + (speckle - 0.5) * 0.10;
        var p = (y << 9) | x;
        var idx = p << 2;
        d[idx] = clampByte(lerp(96, baseR * shade, mortar));
        d[idx + 1] = clampByte(lerp(92, baseG * shade, mortar));
        d[idx + 2] = clampByte(lerp(86, baseB * shade, mortar));
        d[idx + 3] = 255;

        heightBuf[p] = mortar * 0.78 + rock * 0.16 + speckle * 0.06;
        roughBuf[p] = clamp01(0.70 + (1.0 - mortar) * 0.22 + (speckle - 0.5) * 0.10);
      }
    }
    ctx.putImageData(img, 0, 0);

    var normalCanvas = buildNormalCanvasFromHeight(heightBuf, size, 3.0);
    var roughCanvas = buildGrayscaleCanvas(roughBuf, size);

    return {
      canvases: { color: colorCanvas, normal: normalCanvas, rough: roughCanvas },
      map: toTexture(colorCanvas, 2, 48, true),
      normalMap: toTexture(normalCanvas, 2, 48, false),
      roughnessMap: toTexture(roughCanvas, 2, 48, false)
    };
  }

  function generateSoilDustSet() {
    var size = 512;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var bumpBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var clump = fbmTile(u, v, 8);
        var grit = VAL_LUT[((y & 255) << 8) | (x & 255)];
        var chalkMix = clamp01((clump - 0.48) * 2.4);

        var mult = 0.82 + grit * 0.26;
        var p = (y << 9) | x;
        var idx = p << 2;
        d[idx] = clampByte(lerp(146, 218, chalkMix) * mult);
        d[idx + 1] = clampByte(lerp(112, 198, chalkMix) * mult);
        d[idx + 2] = clampByte(lerp(74, 166, chalkMix) * mult);
        d[idx + 3] = 255;

        bumpBuf[p] = clamp01(clump * 0.65 + grit * 0.35);
        roughBuf[p] = clamp01(0.86 + (grit - 0.5) * 0.12);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 2, 2, true),
      bumpMap: toTexture(buildGrayscaleCanvas(bumpBuf, size), 2, 2, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 2, 2, false)
    };
  }

  function generateCourtyardTurfSet() {
    var size = 512;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var bumpBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var patch = fbmTile(u, v, 8);
        var blade = VAL_LUT[((y & 255) << 8) | (x & 255)];

        var p = (y << 9) | x;
        var idx = p << 2;
        d[idx] = clampByte(lerp(48, 96, patch) * (0.80 + blade * 0.30));
        d[idx + 1] = clampByte(lerp(106, 158, patch) * (0.82 + blade * 0.28));
        d[idx + 2] = clampByte(lerp(44, 70, patch) * (0.80 + blade * 0.26));
        d[idx + 3] = 255;

        bumpBuf[p] = clamp01(patch * 0.45 + blade * 0.55);
        roughBuf[p] = clamp01(0.76 + (1.0 - blade) * 0.18);
      }
    }
    ctx.putImageData(img, 0, 0);

    var bumpCanvas = buildGrayscaleCanvas(bumpBuf, size);
    var roughCanvas = buildGrayscaleCanvas(roughBuf, size);

    return {
      canvases: { color: colorCanvas, bump: bumpCanvas, rough: roughCanvas },
      map: toTexture(colorCanvas, 6, 36, true),
      bumpMap: toTexture(bumpCanvas, 6, 36, false),
      roughnessMap: toTexture(roughCanvas, 6, 36, false)
    };
  }

  function generateBrushedMetalSets() {
    var size = 512;
    var goldCanvas = makeCanvas(size, size);
    var chromeCanvas = makeCanvas(size, size);
    var gCtx = goldCanvas.getContext('2d');
    var cCtx = chromeCanvas.getContext('2d');
    var gImg = gCtx.createImageData(size, size);
    var cImg = cCtx.createImageData(size, size);
    var gd = gImg.data;
    var cd = cImg.data;
    var heightBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var brush = VAL_LUT[((y & 255) << 8) | ((x >> 3) & 255)];
        var hammer = fbmTile(u, v, 8);
        var sheen = 0.87 + (brush - 0.5) * 0.13 + (hammer - 0.5) * 0.10;

        var p = (y << 9) | x;
        var idx = p << 2;
        gd[idx] = clampByte(250 * sheen);
        gd[idx + 1] = clampByte(202 * sheen);
        gd[idx + 2] = clampByte(78 * sheen);
        gd[idx + 3] = 255;

        var chVal = clampByte(244 * sheen);
        cd[idx] = chVal;
        cd[idx + 1] = clampByte(247 * sheen);
        cd[idx + 2] = clampByte(252 * sheen);
        cd[idx + 3] = 255;

        heightBuf[p] = brush * 0.60 + hammer * 0.40;
        roughBuf[p] = clamp01(0.15 + (1.0 - brush) * 0.10 + (hammer - 0.5) * 0.06);
      }
    }
    gCtx.putImageData(gImg, 0, 0);
    cCtx.putImageData(cImg, 0, 0);

    var normalCanvas = buildNormalCanvasFromHeight(heightBuf, size, 1.1);
    var roughCanvas = buildGrayscaleCanvas(roughBuf, size);

    return {
      gold: {
        map: toTexture(goldCanvas, 1, 1, true),
        normalMap: toTexture(normalCanvas, 1, 1, false),
        roughnessMap: toTexture(roughCanvas, 1, 1, false)
      },
      chrome: {
        canvases: { color: chromeCanvas, normal: normalCanvas, rough: roughCanvas },
        map: toTexture(chromeCanvas, 1, 1, true),
        normalMap: toTexture(normalCanvas, 1, 1, false),
        roughnessMap: toTexture(roughCanvas, 1, 1, false)
      }
    };
  }

  function generateMilkGlassSet() {
    var size = 512;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var roughBuf = new Float32Array(size * size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var soft = fbmTile(u, v, 8);
        var lum = 0.92 + soft * 0.08;
        var p = (y << 9) | x;
        var idx = p << 2;
        d[idx] = clampByte(255 * lum);
        d[idx + 1] = clampByte(248 * lum);
        d[idx + 2] = clampByte(236 * lum);
        d[idx + 3] = 255;

        roughBuf[p] = clamp01(0.10 + soft * 0.14);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 1, 1, true),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 1, 1, false)
    };
  }

  function generateOrganicCharacterSet() {
    var size = 512;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var bumpBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var soft = fbmTile(u, v, 8);
        var strand = VAL_LUT[(((y >> 2) & 255) << 8) | (x & 255)];
        var tone = 0.92 + (soft - 0.5) * 0.08 + (strand - 0.5) * 0.06;

        var p = (y << 9) | x;
        var idx = p << 2;
        d[idx] = clampByte(250 * tone);
        d[idx + 1] = clampByte(244 * tone);
        d[idx + 2] = clampByte(238 * tone);
        d[idx + 3] = 255;

        bumpBuf[p] = clamp01(soft * 0.45 + strand * 0.55);
        roughBuf[p] = clamp01(0.46 + (soft - 0.5) * 0.14);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 1, 1, true),
      bumpMap: toTexture(buildGrayscaleCanvas(bumpBuf, size), 1, 1, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 1, 1, false)
    };
  }

  // 10A. 2段減衰の濃い接触影 Contact AO (512x512: 中心 RGB(34, 24, 16))
  function generateContactShadowTexture(isRoundedRect) {
    var size = 512;
    var c = makeCanvas(size, size);
    var ctx = c.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;

    for (var y = 0; y < size; y++) {
      var ny = (y / (size - 1)) * 2.0 - 1.0;
      for (var x = 0; x < size; x++) {
        var nx = (x / (size - 1)) * 2.0 - 1.0;
        var dist;
        if (isRoundedRect) {
          var qx = Math.max(0, Math.abs(nx) - 0.50) / 0.50;
          var qy = Math.max(0, Math.abs(ny) - 0.50) / 0.50;
          dist = Math.sqrt(qx * qx + qy * qy);
        } else {
          dist = Math.sqrt(nx * nx + ny * ny);
        }
        var t = clamp01(dist);
        var falloff;
        if (t <= 0.38) {
          var uCore = t / 0.38;
          falloff = (uCore * uCore) * 0.24;
        } else {
          var uPen = (t - 0.38) / 0.62;
          var sPen = uPen * uPen * (3.0 - 2.0 * uPen);
          falloff = 0.24 + sPen * 0.76;
        }

        var idx = ((y << 9) | x) << 2;
        d[idx] = clampByte(34 + 221 * falloff);
        d[idx + 1] = clampByte(24 + 231 * falloff);
        d[idx + 2] = clampByte(16 + 239 * falloff);
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    var tex = new THREE.CanvasTexture(c);
    tex.anisotropy = TARGET_ANISOTROPY;
    tex.needsUpdate = true;
    return tex;
  }

  // 10B. 壁面ブラケット照明光だまり (512x512)
  function generateWallLampGlowTexture() {
    var size = 512;
    var c = makeCanvas(size, size);
    var ctx = c.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;

    for (var y = 0; y < size; y++) {
      var ny = (y / (size - 1)) * 2.0 - 1.0;
      for (var x = 0; x < size; x++) {
        var nx = (x / (size - 1)) * 2.0 - 1.0;
        var r = Math.sqrt(nx * nx + ny * ny);
        var t = clamp01(1.0 - r);
        var glow = t * t;
        var core = glow * glow * t;
        var fadeEdge = smoothstep(0.0, 0.12, t);

        var idx = ((y << 9) | x) << 2;
        d[idx] = clampByte(255 * fadeEdge);
        d[idx + 1] = clampByte((200 + 32 * core) * fadeEdge);
        d[idx + 2] = clampByte((110 + 55 * core) * fadeEdge);
        d[idx + 3] = clampByte(0.55 * glow * 255);
      }
    }
    ctx.putImageData(img, 0, 0);

    var tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  // 10C. 立体積雲付きの午後青空ドーム (1024x512)
  function generateSkyGradientTexture() {
    var w = 1024;
    var h = 512;
    var c = makeCanvas(w, h);
    var ctx = c.getContext('2d');

    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.00, '#1a4b8c');
    grad.addColorStop(0.24, '#2d6bb3');
    grad.addColorStop(0.42, '#4d8cc9');
    grad.addColorStop(0.55, '#8ec0df');
    grad.addColorStop(0.66, '#e7c294');
    grad.addColorStop(0.78, '#c99f72');
    grad.addColorStop(1.00, '#73533a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(255, 250, 240, 0.11)';
    for (var ci = 0; ci < 22; ci++) {
      var sx = (ci * 137) % w;
      var sy = h * (0.20 + ((ci * 31) % 18) / 100.0);
      var srx = 55 + (ci % 5) * 26;
      var sry = 5 + (ci % 3) * 3;
      [-w, 0, w].forEach(function (wrapX) {
        ctx.beginPath();
        ctx.ellipse(sx + wrapX, sy, srx, sry, 0, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    var cloudBanks = [
      { x: 90, y: 205, scale: 1.05 },
      { x: 265, y: 185, scale: 1.25 },
      { x: 455, y: 212, scale: 0.95 },
      { x: 630, y: 178, scale: 1.32 },
      { x: 825, y: 198, scale: 1.12 },
      { x: 965, y: 218, scale: 0.88 }
    ];

    var puffs = [
      [-48, 8, 34, 18],
      [-22, -4, 42, 26],
      [12, -10, 46, 28],
      [44, 2, 38, 21],
      [68, 10, 26, 14]
    ];

    function paintCloudLayer(dx, dy, fillStyle, ySquash) {
      ctx.fillStyle = fillStyle;
      for (var bi = 0; bi < cloudBanks.length; bi++) {
        var cb = cloudBanks[bi];
        [-w, 0, w].forEach(function (wrapX) {
          for (var pi = 0; pi < puffs.length; pi++) {
            var pf = puffs[pi];
            ctx.beginPath();
            ctx.ellipse(
              cb.x + wrapX + (pf[0] + dx) * cb.scale,
              cb.y + (pf[1] + dy) * cb.scale,
              pf[2] * cb.scale,
              pf[3] * cb.scale * ySquash,
              0, 0, Math.PI * 2
            );
            ctx.fill();
          }
        });
      }
    }

    paintCloudLayer(4, 10, 'rgba(140, 164, 190, 0.72)', 0.78);
    paintCloudLayer(1, 3, 'rgba(232, 238, 245, 0.82)', 0.92);
    paintCloudLayer(-3, -4, 'rgba(255, 250, 240, 0.90)', 0.84);

    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = TARGET_ANISOTROPY;
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  function createAllProceduralTextures(maxHardwareAnisotropy) {
    TARGET_ANISOTROPY = Math.min(8, Math.max(1, maxHardwareAnisotropy || 8));

    var corridorFloor = generateCorridorFloorWoodSet();
    var plasterWall = generatePlasterWallSet();
    var stoneCourtyard = generateStoneCourtyardSet();
    var courtyardTurf = generateCourtyardTurfSet();
    var metals = generateBrushedMetalSets();

    return {
      corridorFloor: corridorFloor,
      iblFloorBounce: cloneSetWithRepeat(corridorFloor.canvases, 3, 3),
      waxStrip: generateWaxedWoodStripSet(),
      structuralCedar: generateStructuralCedarSet(),
      wainscotHinoki: generateWainscotHinokiSet(),
      doorCypress: generateDoorCypressSet(),
      plasterWall: plasterWall,
      ceilingCofferPlaster: cloneSetWithRepeat(plasterWall.canvases, 1.2, 28),
      distantBuildingPlaster: cloneSetWithRepeat(plasterWall.canvases, 14, 2),
      ribbedFrostedGlass: generateRibbedFrostedGlassSet(),
      milkGlass: generateMilkGlassSet(),
      randoseruLeather: generateRandoseruLeatherSet(),
      woolUniform: generateWoolUniformSet(),
      cottonCanvas: generateCottonCanvasSet(),
      shoeRubber: generateShoeRubberSet(),
      treeBark: generateTreeBarkSet(),
      leafCluster: generateLeafClusterSet(),
      schoolyardSand: generateSchoolyardSandSet(),
      brickEdging: generateBrickEdgingSet(),
      corkBoard: generateCorkBoardSet(),
      stoneCourtyard: stoneCourtyard,
      terracottaClay: cloneSetWithRepeat(stoneCourtyard.canvases, 2, 2),
      soilDust: generateSoilDustSet(),
      courtyardTurf: courtyardTurf,
      distantHillTurf: cloneSetWithRepeat(courtyardTurf.canvases, 10, 28),
      brushedGold: metals.gold,
      chromeMetal: metals.chrome,
      distantRoofMetal: cloneSetWithRepeat(metals.chrome.canvases, 12, 4),
      organicChar: generateOrganicCharacterSet(),
      contactShadowRadial: generateContactShadowTexture(false),
      contactShadowRect: generateContactShadowTexture(true),
      wallLampGlow: generateWallLampGlowTexture(),
      skyGradient: generateSkyGradientTexture()
    };
  }

  global.SuresureTextures = {
    createAllProceduralTextures: createAllProceduralTextures
  };
})(typeof window !== 'undefined' ? window : globalThis);
