(function (global) {
  'use strict';

  var PERM = new Uint8Array(512);
  var VAL_LUT = new Float32Array(256 * 256);
  (function initNoiseLUT() {
    for (var y = 0; y < 256; y++) {
      PERM[y] = y;
      PERM[y + 256] = y;
      for (var x = 0; x < 256; x++) {
        var h = Math.imul(x * 374761393 + y * 668265263 + 0x9e3779b9, 1274126177);
        h = (h ^ (h >>> 15)) >>> 0;
        VAL_LUT[(y << 8) | x] = (h & 0xffff) / 65535.0;
      }
    }
  })();

  function clampByte(v) {
    return v < 0 ? 0 : (v > 255 ? 255 : (v | 0));
  }

  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function sampleNoise(x, y, period) {
    var p = period || 256;
    var xi = Math.floor(x);
    var yi = Math.floor(y);
    var xf = x - xi;
    var yf = y - yi;
    var u = xf * xf * (3.0 - 2.0 * xf);
    var v = yf * yf * (3.0 - 2.0 * yf);

    var x0 = ((xi % p) + p) % p & 255;
    var y0 = ((yi % p) + p) % p & 255;
    var x1 = (((xi + 1) % p) + p) % p & 255;
    var y1 = (((yi + 1) % p) + p) % p & 255;

    var n00 = VAL_LUT[(y0 << 8) | x0];
    var n10 = VAL_LUT[(y0 << 8) | x1];
    var n01 = VAL_LUT[(y1 << 8) | x0];
    var n11 = VAL_LUT[(y1 << 8) | x1];

    return lerp(lerp(n00, n10, u), lerp(n01, n11, u), v);
  }

  function fbmTile(u, v, baseFreq, octaves) {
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

        var hL = heightBuf[row + xm];
        var hR = heightBuf[row + xp];
        var hU = heightBuf[rowM + x];
        var hD = heightBuf[rowP + x];

        var dx = (hL - hR) * strength;
        var dy = (hU - hD) * strength;
        var dz = 1.0;
        var invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

        var idx = (row + x) << 2;
        d[idx] = clampByte((dx * invLen * 0.5 + 0.5) * 255);
        d[idx + 1] = clampByte((dy * invLen * 0.5 + 0.5) * 255);
        d[idx + 2] = clampByte((dz * invLen * 0.5 + 0.5) * 255);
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

  function toTexture(canvas, repeatX, repeatY, isSRGB) {
    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.anisotropy = 4;
    if (isSRGB && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  function generateCorridorFloorWoodSet() {
    var size = 1024;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var heightBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    var planksAcross = 10;
    var plankW = size / planksAcross;

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var colIdx = Math.floor(x / plankW);
        var localX = (x % plankW) / plankW;
        var stagger = ((colIdx * 137) % 100) / 100.0;
        var boardY = (v * 3.0 + stagger) % 1.0;

        var boardId = colIdx * 7 + Math.floor(v * 3.0 + stagger);
        var boardSeed = VAL_LUT[boardId & 0xffff];

        var n1 = fbmTile(u * 2.0 + boardSeed, v * 0.7, 8, 3);
        var ring = Math.sin((localX * 5.5 + n1 * 3.8) * Math.PI * 2.0) * 0.5 + 0.5;
        var fineFiber = sampleNoise(u * 180, v * 28, 64);

        var seamX = Math.min(localX, 1.0 - localX);
        var seamY = Math.min(boardY, 1.0 - boardY);
        var groove = 1.0;
        if (seamX < 0.032) groove = Math.min(groove, seamX / 0.032);
        if (seamY < 0.008) groove = Math.min(groove, seamY / 0.008);

        var shade = 0.74 + boardSeed * 0.20 + ring * 0.14 + (fineFiber - 0.5) * 0.08;
        shade *= (0.42 + 0.58 * groove);

        var p = y * size + x;
        var idx = p << 2;
        d[idx] = clampByte(178 * shade);
        d[idx + 1] = clampByte(114 * shade);
        d[idx + 2] = clampByte(64 * shade);
        d[idx + 3] = 255;

        heightBuf[p] = groove * 0.82 + ring * 0.10 + fineFiber * 0.08;
        roughBuf[p] = clamp01(0.46 - ring * 0.08 + (1.0 - groove) * 0.35 + (fineFiber - 0.5) * 0.06);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 2, 26, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 2.6), 2, 26, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 2, 26, false)
    };
  }

  function generateWaxedWoodStripSet() {
    var size = 1024;
    var colorCanvas = makeCanvas(size, size);
    var ctx = colorCanvas.getContext('2d');
    var img = ctx.createImageData(size, size);
    var d = img.data;
    var heightBuf = new Float32Array(size * size);
    var roughBuf = new Float32Array(size * size);

    var planksAcross = 10;
    var plankW = size / planksAcross;

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var localX = (x % plankW) / plankW;
        var n1 = fbmTile(u * 2.0, v * 0.8, 8, 3);
        var ring = Math.sin((localX * 5.0 + n1 * 3.2) * Math.PI * 2.0) * 0.5 + 0.5;
        var swirl = Math.sin((u * 6.0 + Math.sin(v * Math.PI * 4.0) * 0.35) * Math.PI * 2.0) * 0.5 + 0.5;
        var seamX = Math.min(localX, 1.0 - localX);
        var groove = seamX < 0.025 ? (seamX / 0.025) : 1.0;

        var glow = 0.86 + ring * 0.14 + swirl * 0.14;
        var mult = 0.62 + 0.38 * groove;

        var p = y * size + x;
        var idx = p << 2;
        d[idx] = clampByte(232 * glow * mult);
        d[idx + 1] = clampByte(168 * glow * mult);
        d[idx + 2] = clampByte(82 * glow * mult);
        d[idx + 3] = 255;

        heightBuf[p] = groove * 0.90 + swirl * 0.06 + ring * 0.04;
        roughBuf[p] = clamp01(0.11 + (1.0 - swirl) * 0.07 + (1.0 - groove) * 0.18);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 2, 2, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 1.3), 2, 2, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 2, 2, false)
    };
  }

  function generateCedarWoodSet() {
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
        var warp = fbmTile(u, v * 0.35, 6, 3);
        var masame = Math.sin((u * 18.0 + warp * 2.6) * Math.PI * 2.0) * 0.5 + 0.5;
        var fiber = sampleNoise(u * 140, v * 20, 64);

        var shade = 0.72 + masame * 0.22 + (fiber - 0.5) * 0.10;
        var p = y * size + x;
        var idx = p << 2;
        d[idx] = clampByte(142 * shade);
        d[idx + 1] = clampByte(86 * shade);
        d[idx + 2] = clampByte(47 * shade);
        d[idx + 3] = 255;

        heightBuf[p] = masame * 0.65 + fiber * 0.35;
        roughBuf[p] = clamp01(0.52 - masame * 0.12 + (fiber - 0.5) * 0.08);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 1, 2, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 2.0), 1, 2, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 1, 2, false)
    };
  }

  function generatePlasterWallSet() {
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
        var cloud = fbmTile(u, v, 6, 4);
        var grain = sampleNoise(u * 128, v * 128, 128);
        var trowel = Math.sin((u * 3.0 + cloud * 2.2) * Math.PI * 2.0) * 0.5 + 0.5;

        var tone = 0.88 + (cloud - 0.5) * 0.11 + (grain - 0.5) * 0.05;
        var p = y * size + x;
        var idx = p << 2;
        d[idx] = clampByte(234 * tone);
        d[idx + 1] = clampByte(220 * tone);
        d[idx + 2] = clampByte(194 * tone);
        d[idx + 3] = 255;

        bumpBuf[p] = clamp01(0.45 + trowel * 0.25 + grain * 0.30);
        roughBuf[p] = clamp01(0.78 + (grain - 0.5) * 0.14 - trowel * 0.06);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 4, 2, true),
      bumpMap: toTexture(buildGrayscaleCanvas(bumpBuf, size), 4, 2, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 4, 2, false)
    };
  }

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
      var rowIdx = Math.floor(v * rows);
      var localY = (v * rows) % 1.0;
      var rowShift = (rowIdx % 2) * 0.5;

      for (var x = 0; x < size; x++) {
        var u = x / size;
        var shiftedU = (u * cols + rowShift) % cols;
        var colIdx = Math.floor(shiftedU);
        var localX = shiftedU % 1.0;

        var stoneSeed = VAL_LUT[((rowIdx * 31 + colIdx * 17) & 0xff)];
        var rock = fbmTile(u * 2, v * 2, 12, 4);
        var speckle = sampleNoise(u * 128, v * 128, 128);

        var edgeX = Math.min(localX, 1.0 - localX);
        var edgeY = Math.min(localY, 1.0 - localY);
        var mortar = 1.0;
        if (edgeX < 0.055) mortar = Math.min(mortar, edgeX / 0.055);
        if (edgeY < 0.085) mortar = Math.min(mortar, edgeY / 0.085);

        var isWarmStone = stoneSeed > 0.55;
        var baseR = isWarmStone ? 168 : 142;
        var baseG = isWarmStone ? 146 : 138;
        var baseB = isWarmStone ? 124 : 128;

        var shade = 0.76 + stoneSeed * 0.24 + (rock - 0.5) * 0.22 + (speckle - 0.5) * 0.10;
        var p = y * size + x;
        var idx = p << 2;
        d[idx] = clampByte(lerp(104, baseR * shade, mortar));
        d[idx + 1] = clampByte(lerp(98, baseG * shade, mortar));
        d[idx + 2] = clampByte(lerp(90, baseB * shade, mortar));
        d[idx + 3] = 255;

        heightBuf[p] = mortar * 0.78 + rock * 0.16 + speckle * 0.06;
        roughBuf[p] = clamp01(0.68 + (1.0 - mortar) * 0.24 + (speckle - 0.5) * 0.12);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 4, 18, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 3.2), 4, 18, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 4, 18, false)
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
        var clump = fbmTile(u, v, 8, 4);
        var grit = sampleNoise(u * 96, v * 96, 96);
        var chalkMix = clamp01((clump - 0.48) * 2.4);

        var mult = 0.82 + grit * 0.26;
        var p = y * size + x;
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
        var patch = fbmTile(u, v, 8, 4);
        var blade = sampleNoise(u * 128, v * 128, 128);

        var p = y * size + x;
        var idx = p << 2;
        d[idx] = clampByte(lerp(46, 98, patch) * (0.78 + blade * 0.34));
        d[idx + 1] = clampByte(lerp(112, 168, patch) * (0.80 + blade * 0.30));
        d[idx + 2] = clampByte(lerp(44, 72, patch) * (0.78 + blade * 0.28));
        d[idx + 3] = 255;

        bumpBuf[p] = clamp01(patch * 0.45 + blade * 0.55);
        roughBuf[p] = clamp01(0.72 + (1.0 - blade) * 0.20);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 6, 20, true),
      bumpMap: toTexture(buildGrayscaleCanvas(bumpBuf, size), 6, 20, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 6, 20, false)
    };
  }

  function generateTwillFabricSet() {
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
        var diag = ((x + y * 2) % 8) / 8.0;
        var ridge = Math.sin(diag * Math.PI * 2.0) * 0.5 + 0.5;
        var cross = Math.sin((((x * 2 - y) & 7) / 8.0) * Math.PI * 2.0) * 0.5 + 0.5;
        var fold = fbmTile(u, v, 4, 3);

        var weave = ridge * 0.65 + cross * 0.35;
        var tone = 0.80 + weave * 0.14 + (fold - 0.5) * 0.14;

        var p = y * size + x;
        var idx = p << 2;
        var cVal = clampByte(245 * tone);
        d[idx] = cVal;
        d[idx + 1] = cVal;
        d[idx + 2] = clampByte(252 * tone);
        d[idx + 3] = 255;

        heightBuf[p] = weave * 0.70 + fold * 0.30;
        roughBuf[p] = clamp01(0.76 + (1.0 - weave) * 0.16);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 3, 3, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 1.8), 3, 3, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 3, 3, false)
    };
  }

  function generateCanvasMatSet() {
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
        var wx = Math.sin((x / 6.0) * Math.PI * 2.0) * 0.5 + 0.5;
        var wy = Math.sin((y / 6.0) * Math.PI * 2.0) * 0.5 + 0.5;
        var basket = ((Math.floor(x / 6) + Math.floor(y / 6)) & 1) ? wx : wy;
        var wrinkle = fbmTile(u, v, 5, 3);

        var tone = 0.82 + basket * 0.13 + (wrinkle - 0.5) * 0.14;
        var p = y * size + x;
        var idx = p << 2;
        d[idx] = clampByte(242 * tone);
        d[idx + 1] = clampByte(238 * tone);
        d[idx + 2] = clampByte(224 * tone);
        d[idx + 3] = 255;

        heightBuf[p] = basket * 0.65 + wrinkle * 0.35;
        roughBuf[p] = clamp01(0.64 + (1.0 - basket) * 0.20);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 3, 3, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 2.2), 3, 3, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 3, 3, false)
    };
  }

  function generateBrushedGoldMetalSet() {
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
        var brush = sampleNoise(u * 16, v * 192, 64);
        var hammer = fbmTile(u, v, 8, 3);
        var sheen = 0.86 + (brush - 0.5) * 0.14 + (hammer - 0.5) * 0.12;

        var p = y * size + x;
        var idx = p << 2;
        d[idx] = clampByte(250 * sheen);
        d[idx + 1] = clampByte(202 * sheen);
        d[idx + 2] = clampByte(78 * sheen);
        d[idx + 3] = 255;

        heightBuf[p] = brush * 0.55 + hammer * 0.45;
        roughBuf[p] = clamp01(0.18 + (1.0 - brush) * 0.10 + (hammer - 0.5) * 0.08);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 1, 1, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 1.1), 1, 1, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 1, 1, false)
    };
  }

  function generateCourtyardWaterSet() {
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
        var w1 = Math.sin((u * 4.0 + v * 3.0) * Math.PI * 2.0) * 0.5 + 0.5;
        var w2 = Math.sin((u * 5.0 - v * 4.0) * Math.PI * 2.0) * 0.5 + 0.5;
        var n = fbmTile(u, v, 8, 3);
        var caustic = Math.pow(clamp01((w1 * 0.45 + w2 * 0.45 + n * 0.35) * 0.9), 2.2);

        var p = y * size + x;
        var idx = p << 2;
        d[idx] = clampByte(38 + caustic * 110);
        d[idx + 1] = clampByte(124 + caustic * 95);
        d[idx + 2] = clampByte(146 + caustic * 85);
        d[idx + 3] = 255;

        heightBuf[p] = w1 * 0.38 + w2 * 0.38 + n * 0.24;
        roughBuf[p] = clamp01(0.06 + (1.0 - caustic) * 0.08);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 3, 8, true),
      normalMap: toTexture(buildNormalCanvasFromHeight(heightBuf, size, 2.2), 3, 8, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 3, 8, false)
    };
  }

  function generateFrostedGlassSet() {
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
        var frost = fbmTile(u, v, 12, 3);
        var streak = Math.sin((u + v * 0.6) * Math.PI * 4.0) * 0.5 + 0.5;
        var lum = 0.86 + frost * 0.09 + streak * 0.05;

        var p = y * size + x;
        var idx = p << 2;
        d[idx] = clampByte(232 * lum);
        d[idx + 1] = clampByte(242 * lum);
        d[idx + 2] = clampByte(248 * lum);
        d[idx + 3] = 255;

        roughBuf[p] = clamp01(0.14 + frost * 0.16);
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
        var soft = fbmTile(u, v, 8, 3);
        var strand = sampleNoise(u * 96, v * 24, 32);
        var tone = 0.91 + (soft - 0.5) * 0.10 + (strand - 0.5) * 0.06;

        var p = y * size + x;
        var idx = p << 2;
        d[idx] = clampByte(250 * tone);
        d[idx + 1] = clampByte(244 * tone);
        d[idx + 2] = clampByte(238 * tone);
        d[idx + 3] = 255;

        bumpBuf[p] = clamp01(soft * 0.5 + strand * 0.5);
        roughBuf[p] = clamp01(0.48 + (soft - 0.5) * 0.14);
      }
    }
    ctx.putImageData(img, 0, 0);

    return {
      map: toTexture(colorCanvas, 1, 1, true),
      bumpMap: toTexture(buildGrayscaleCanvas(bumpBuf, size), 1, 1, false),
      roughnessMap: toTexture(buildGrayscaleCanvas(roughBuf, size), 1, 1, false)
    };
  }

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
          var qx = Math.max(0, Math.abs(nx) - 0.48) / 0.52;
          var qy = Math.max(0, Math.abs(ny) - 0.48) / 0.52;
          dist = Math.sqrt(qx * qx + qy * qy);
        } else {
          dist = Math.sqrt(nx * nx + ny * ny);
        }
        var t = clamp01(dist);
        var falloff = t * t * (3.0 - 2.0 * t);

        var idx = (y * size + x) << 2;
        d[idx] = clampByte(lerp(92, 255, falloff));
        d[idx + 1] = clampByte(lerp(74, 255, falloff));
        d[idx + 2] = clampByte(lerp(58, 255, falloff));
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function generateSkyGradientTexture() {
    var size = 512;
    var c = makeCanvas(size, size);
    var ctx = c.getContext('2d');
    var grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0.0, '#1f5ea8');
    grad.addColorStop(0.36, '#4d92d4');
    grad.addColorStop(0.62, '#a8d3ea');
    grad.addColorStop(0.78, '#f3cfa0');
    grad.addColorStop(1.0, '#d8b48a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = 'rgba(255, 248, 232, 0.14)';
    for (var i = 0; i < 18; i++) {
      var cx = (i * 97) % size;
      var cy = size * (0.34 + ((i * 43) % 28) / 100);
      var rx = 45 + (i % 5) * 24;
      var ry = 8 + (i % 3) * 5;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    var tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  function createAllProceduralTextures() {
    return {
      corridorFloor: generateCorridorFloorWoodSet(),
      waxStrip: generateWaxedWoodStripSet(),
      cedarWood: generateCedarWoodSet(),
      plasterWall: generatePlasterWallSet(),
      stoneCourtyard: generateStoneCourtyardSet(),
      soilDust: generateSoilDustSet(),
      courtyardTurf: generateCourtyardTurfSet(),
      twillFabric: generateTwillFabricSet(),
      canvasMat: generateCanvasMatSet(),
      brushedGold: generateBrushedGoldMetalSet(),
      courtyardWater: generateCourtyardWaterSet(),
      frostedGlass: generateFrostedGlassSet(),
      organicChar: generateOrganicCharacterSet(),
      contactShadowRadial: generateContactShadowTexture(false),
      contactShadowRect: generateContactShadowTexture(true),
      skyGradient: generateSkyGradientTexture()
    };
  }

  global.SuresureTextures = {
    createAllProceduralTextures: createAllProceduralTextures
  };
})(typeof window !== 'undefined' ? window : globalThis);
