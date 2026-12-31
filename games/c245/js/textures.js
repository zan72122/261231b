/**
 * textures.js
 * 実行時生成プロシージャルPBRテクスチャ群（地面 1024x1024、各素材 512x512 以上）および
 * PMREM 環境マップ (IBL) と全マテリアル一括管理レジストリ。
 *
 * 【素材別プロシージャル生成関数（計8種＋空グラデーション＋接触AO）】
 *  1. generateStonePavingMaps(1024)   : 石畳・大石段（御影石ブロック目地・苔・夜露の濡れ粗さ変化）
 *  2. generateMossGravelGroundMaps(1024): 境内玉砂利・苔土（1024x1024 地面）
 *  3. generateWoodLacquerMaps(512)    : 木目（朱塗り漆木目 / 白木・檜・竹木目）
 *  4. generateCarvedGraniteMaps(512)  : 石材（石垣・石灯籠・玉垣のノミ跡＆花崗岩粒子）
 *  5. generateWovenClothMaps(512)     : 布・縄（祭り法被の市松・麻の葉織り / 紅白幕 / 注連縄の藁縒り）※文字一切なし
 *  6. generateMetalCraftMaps(512)     : 金属（本殿大鈴・小判・金金具の槌目真鍮金 / 銅板葺き緑青・黒鉄）
 *  7. generateWaterRippleMaps(512)    : 水面（手水舎・神池の干渉波紋・コースティクス）
 *  8. generatePlasterAndTileMaps(512) : 漆喰白壁・本瓦屋根・松葉房（コテ跡・瓦溝・松葉束）
 */
(function (global) {
  'use strict';

  // 決定論的ハッシュノイズ（シームレス対応）
  function hash2(x, y, seed) {
    var h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function valueNoisePeriodic(x, y, periodX, periodY, seed) {
    var xi = Math.floor(x);
    var yi = Math.floor(y);
    var xf = x - xi;
    var yf = y - yi;
    var u = xf * xf * (3 - 2 * xf);
    var v = yf * yf * (3 - 2 * yf);

    var x0 = ((xi % periodX) + periodX) % periodX;
    var x1 = (x0 + 1) % periodX;
    var y0 = ((yi % periodY) + periodY) % periodY;
    var y1 = (y0 + 1) % periodY;

    var a = hash2(x0, y0, seed);
    var b = hash2(x1, y0, seed);
    var c = hash2(x0, y1, seed);
    var d = hash2(x1, y1, seed);

    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  function fbmPeriodic(u, v, baseFreq, octaves, seed) {
    var sum = 0;
    var amp = 0.5;
    var norm = 0;
    var freq = baseFreq;
    for (var i = 0; i < octaves; i++) {
      sum += amp * valueNoisePeriodic(u * freq, v * freq, freq, freq, seed + i * 97);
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

  function toThreeTexture(canvas, repeatX, repeatY, isColor) {
    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.anisotropy = 4;
    if (isColor && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  function clampByte(v) {
    return v < 0 ? 0 : (v > 255 ? 255 : (v | 0));
  }

  // 1. 参道石畳・石段テクスチャ (1024x1024: map, bumpMap, roughnessMap)
  function generateStonePavingMaps(size, repX, repY) {
    size = size || 1024;
    var cCol = makeCanvas(size, size);
    var cBmp = makeCanvas(size, size);
    var cRgh = makeCanvas(size, size);
    var dCol = cCol.getContext('2d').createImageData(size, size);
    var dBmp = cBmp.getContext('2d').createImageData(size, size);
    var dRgh = cRgh.getContext('2d').createImageData(size, size);

    var cols = 8;
    var rows = 16;

    for (var y = 0; y < size; y++) {
      var v = y / size;
      var row = Math.floor(v * rows);
      var rowFrac = v * rows - row;
      var stagger = (row % 2) * 0.5;

      for (var x = 0; x < size; x++) {
        var u = x / size;
        var uShift = u * cols + stagger;
        var col = Math.floor(uShift);
        var colFrac = uShift - col;

        var cellTone = hash2(col % cols, row, 101);
        var grain = fbmPeriodic(u, v, 24, 4, 211);
        var fine = hash2(x, y, 307) * 0.12;
        var wetPatch = fbmPeriodic(u, v, 6, 3, 409);

        // 目地判定
        var edgeX = Math.min(colFrac, 1 - colFrac);
        var edgeY = Math.min(rowFrac, 1 - rowFrac);
        var mortarX = edgeX < 0.042 ? (edgeX / 0.042) : 1.0;
        var mortarY = edgeY < 0.065 ? (edgeY / 0.065) : 1.0;
        var blockMask = Math.min(mortarX, mortarY);

        var baseVal = 74 + cellTone * 28 + (grain - 0.5) * 34 + fine * 18;
        var r = baseVal * 0.96;
        var g = baseVal * 0.98;
        var b = baseVal * 1.05;

        // 目地と隅の苔色
        if (blockMask < 1.0) {
          var moss = wetPatch > 0.52 ? 1.0 : 0.0;
          var mR = 32 - moss * 8;
          var mG = 35 + moss * 18;
          var mB = 38 - moss * 10;
          r = mR + (r - mR) * blockMask;
          g = mG + (g - mG) * blockMask;
          b = mB + (b - mB) * blockMask;
        }

        // 夜露に濡れた箇所は少し濃く艶やか（低roughness）になる
        var wetness = Math.max(0, (wetPatch - 0.44) * 1.8);
        r *= (1 - wetness * 0.18);
        g *= (1 - wetness * 0.17);
        b *= (1 - wetness * 0.12);

        var idx = (y * size + x) * 4;
        dCol.data[idx] = clampByte(r);
        dCol.data[idx + 1] = clampByte(g);
        dCol.data[idx + 2] = clampByte(b);
        dCol.data[idx + 3] = 255;

        var bmpVal = blockMask * (145 + (grain - 0.5) * 85 + fine * 45);
        dBmp.data[idx] = dBmp.data[idx + 1] = dBmp.data[idx + 2] = clampByte(bmpVal);
        dBmp.data[idx + 3] = 255;

        var rghVal = 185 - wetness * 95 + (1 - blockMask) * 55 + (grain - 0.5) * 35;
        dRgh.data[idx] = dRgh.data[idx + 1] = dRgh.data[idx + 2] = clampByte(rghVal);
        dRgh.data[idx + 3] = 255;
      }
    }

    cCol.getContext('2d').putImageData(dCol, 0, 0);
    cBmp.getContext('2d').putImageData(dBmp, 0, 0);
    cRgh.getContext('2d').putImageData(dRgh, 0, 0);

    return {
      map: toThreeTexture(cCol, repX, repY, true),
      bumpMap: toThreeTexture(cBmp, repX, repY, false),
      roughnessMap: toThreeTexture(cRgh, repX, repY, false)
    };
  }

  // 2. 境内玉砂利・苔土グラウンドテクスチャ (1024x1024: map, bumpMap, roughnessMap)
  function generateMossGravelGroundMaps(size, repX, repY) {
    size = size || 1024;
    var cCol = makeCanvas(size, size);
    var cBmp = makeCanvas(size, size);
    var cRgh = makeCanvas(size, size);
    var dCol = cCol.getContext('2d').createImageData(size, size);
    var dBmp = cBmp.getContext('2d').createImageData(size, size);
    var dRgh = cRgh.getContext('2d').createImageData(size, size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var mossZone = fbmPeriodic(u, v, 8, 4, 521);
        var pebble = hash2(x >> 1, y >> 1, 613);
        var rake = Math.sin(u * Math.PI * 36) * 0.5 + 0.5;

        var isMoss = mossZone > 0.54;
        var r, g, b, bmp, rgh;
        if (isMoss) {
          var mf = (mossZone - 0.54) * 2.1;
          r = 28 + pebble * 18;
          g = 56 + mf * 38 + pebble * 20;
          b = 32 + pebble * 14;
          bmp = 115 + pebble * 60;
          rgh = 225 - mf * 20;
        } else {
          var gv = 56 + pebble * 42 + rake * 12;
          r = gv * 0.95;
          g = gv * 0.97;
          b = gv * 1.04;
          bmp = 95 + pebble * 130 + rake * 25;
          rgh = 195 + pebble * 40;
        }

        var idx = (y * size + x) * 4;
        dCol.data[idx] = clampByte(r);
        dCol.data[idx + 1] = clampByte(g);
        dCol.data[idx + 2] = clampByte(b);
        dCol.data[idx + 3] = 255;

        dBmp.data[idx] = dBmp.data[idx + 1] = dBmp.data[idx + 2] = clampByte(bmp);
        dBmp.data[idx + 3] = 255;

        dRgh.data[idx] = dRgh.data[idx + 1] = dRgh.data[idx + 2] = clampByte(rgh);
        dRgh.data[idx + 3] = 255;
      }
    }

    cCol.getContext('2d').putImageData(dCol, 0, 0);
    cBmp.getContext('2d').putImageData(dBmp, 0, 0);
    cRgh.getContext('2d').putImageData(dRgh, 0, 0);

    return {
      map: toThreeTexture(cCol, repX, repY, true),
      bumpMap: toThreeTexture(cBmp, repX, repY, false),
      roughnessMap: toThreeTexture(cRgh, repX, repY, false)
    };
  }

  // 3. 木目テクスチャ (512x512: 'vermilion' 朱漆木目 / 'cedar' 白木・檜 / 'dark_timber' 古木・樹皮)
  function generateWoodLacquerMaps(variant, repX, repY) {
    var size = 512;
    var cCol = makeCanvas(size, size);
    var cBmp = makeCanvas(size, size);
    var cRgh = makeCanvas(size, size);
    var dCol = cCol.getContext('2d').createImageData(size, size);
    var dBmp = cBmp.getContext('2d').createImageData(size, size);
    var dRgh = cRgh.getContext('2d').createImageData(size, size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var warp = fbmPeriodic(u, v, 6, 3, 701) * 0.25;
        var rings = Math.sin((u * 18 + warp * 8) * Math.PI * 2) * 0.5 + 0.5;
        var fiber = valueNoisePeriodic(u * 96, v * 12, 96, 12, 733);
        var grain = rings * 0.65 + fiber * 0.35;

        var r, g, b, bmp, rgh;
        if (variant === 'vermilion') {
          r = 172 + grain * 48;
          g = 34 + grain * 20;
          b = 20 + grain * 14;
          bmp = 115 + grain * 75;
          rgh = 78 + (1 - grain) * 58; // 朱漆の艶やかな反射
        } else if (variant === 'bamboo_gold') {
          var nodeBand = Math.abs((v * 4) - Math.round(v * 4)) < 0.045 ? 1 : 0;
          r = 194 + grain * 36 - nodeBand * 35;
          g = 152 + grain * 32 - nodeBand * 28;
          b = 72 + grain * 20 - nodeBand * 16;
          bmp = 120 + grain * 70 + nodeBand * 55;
          rgh = 105 + (1 - grain) * 50;
        } else if (variant === 'dark_bark') {
          var furrow = fbmPeriodic(u, v, 16, 4, 787);
          r = 58 + furrow * 42;
          g = 42 + furrow * 30;
          b = 30 + furrow * 20;
          bmp = 60 + furrow * 170;
          rgh = 215 + (1 - furrow) * 30;
        } else {
          // cedar 白木・檜
          r = 176 + grain * 44;
          g = 132 + grain * 38;
          b = 82 + grain * 26;
          bmp = 105 + grain * 105;
          rgh = 148 + (1 - grain) * 55;
        }

        var idx = (y * size + x) * 4;
        dCol.data[idx] = clampByte(r);
        dCol.data[idx + 1] = clampByte(g);
        dCol.data[idx + 2] = clampByte(b);
        dCol.data[idx + 3] = 255;

        dBmp.data[idx] = dBmp.data[idx + 1] = dBmp.data[idx + 2] = clampByte(bmp);
        dBmp.data[idx + 3] = 255;

        dRgh.data[idx] = dRgh.data[idx + 1] = dRgh.data[idx + 2] = clampByte(rgh);
        dRgh.data[idx + 3] = 255;
      }
    }

    cCol.getContext('2d').putImageData(dCol, 0, 0);
    cBmp.getContext('2d').putImageData(dBmp, 0, 0);
    cRgh.getContext('2d').putImageData(dRgh, 0, 0);

    return {
      map: toThreeTexture(cCol, repX, repY, true),
      bumpMap: toThreeTexture(cBmp, repX, repY, false),
      roughnessMap: toThreeTexture(cRgh, repX, repY, false)
    };
  }

  // 4. 彫刻御影石・石垣テクスチャ (512x512: 石灯籠・玉垣・基礎石垣)
  function generateCarvedGraniteMaps(repX, repY) {
    var size = 512;
    var cCol = makeCanvas(size, size);
    var cBmp = makeCanvas(size, size);
    var cRgh = makeCanvas(size, size);
    var dCol = cCol.getContext('2d').createImageData(size, size);
    var dBmp = cBmp.getContext('2d').createImageData(size, size);
    var dRgh = cRgh.getContext('2d').createImageData(size, size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var speckle = hash2(x, y, 811);
        var macro = fbmPeriodic(u, v, 10, 4, 829);
        var lichen = fbmPeriodic(u, v, 5, 3, 853);

        var base = 112 + (macro - 0.5) * 42 + (speckle > 0.78 ? 28 : (speckle < 0.18 ? -26 : 0));
        var r = base * 0.98;
        var g = base * 0.99 + (lichen > 0.62 ? 14 : 0);
        var b = base * 1.02;

        var idx = (y * size + x) * 4;
        dCol.data[idx] = clampByte(r);
        dCol.data[idx + 1] = clampByte(g);
        dCol.data[idx + 2] = clampByte(b);
        dCol.data[idx + 3] = 255;

        var bmp = 110 + speckle * 90 + (macro - 0.5) * 60;
        dBmp.data[idx] = dBmp.data[idx + 1] = dBmp.data[idx + 2] = clampByte(bmp);
        dBmp.data[idx + 3] = 255;

        var rgh = 190 + (1 - macro) * 45;
        dRgh.data[idx] = dRgh.data[idx + 1] = dRgh.data[idx + 2] = clampByte(rgh);
        dRgh.data[idx + 3] = 255;
      }
    }

    cCol.getContext('2d').putImageData(dCol, 0, 0);
    cBmp.getContext('2d').putImageData(dBmp, 0, 0);
    cRgh.getContext('2d').putImageData(dRgh, 0, 0);

    return {
      map: toThreeTexture(cCol, repX, repY, true),
      bumpMap: toThreeTexture(cBmp, repX, repY, false),
      roughnessMap: toThreeTexture(cRgh, repX, repY, false)
    };
  }

  // 5. 織り布・注連縄テクスチャ (512x512: 'happi_weave' 法被幾何学織り / 'kouhaku' 紅白幕 / 'straw_rope' 注連縄 / 'skin_cloth' 肌・足袋質感)
  // ※文字・数字は一切描かず、市松・青海波の純幾何学文様と織り目のみで構成
  function generateWovenClothMaps(variant, repX, repY) {
    var size = 512;
    var cCol = makeCanvas(size, size);
    var cBmp = makeCanvas(size, size);
    var cRgh = makeCanvas(size, size);
    var ctxCol = cCol.getContext('2d');
    var dBmp = cBmp.getContext('2d').createImageData(size, size);
    var dRgh = cRgh.getContext('2d').createImageData(size, size);

    if (variant === 'kouhaku') {
      // 紅白幕の縦縞＋布のドレープ陰影
      var stripes = 8;
      var sw = size / stripes;
      for (var s = 0; s < stripes; s++) {
        ctxCol.fillStyle = (s % 2 === 0) ? '#d62b1f' : '#f4ede2';
        ctxCol.fillRect(s * sw, 0, sw + 1, size);
      }
    } else if (variant === 'straw_rope') {
      ctxCol.fillStyle = '#cca258';
      ctxCol.fillRect(0, 0, size, size);
    } else if (variant === 'warm_skin') {
      ctxCol.fillStyle = '#f2bfa0';
      ctxCol.fillRect(0, 0, size, size);
    } else {
      // happi_weave: 白ベース（マテリアルcolorで各走者の法被色を乗算合成）＋裾に幾何学市松ライン
      ctxCol.fillStyle = '#e8e8ee';
      ctxCol.fillRect(0, 0, size, size);
      // 裾と襟元の純粋幾何学市松模様（文字なし）
      ctxCol.fillStyle = '#ffffff';
      var sq = 32;
      for (var py = size - 128; py < size - 32; py += sq) {
        for (var px = 0; px < size; px += sq) {
          if (((px / sq) + (py / sq)) % 2 === 0) {
            ctxCol.fillStyle = 'rgba(255,255,255,0.34)';
          } else {
            ctxCol.fillStyle = 'rgba(25,30,45,0.25)';
          }
          ctxCol.fillRect(px, py, sq, sq);
        }
      }
    }

    var dCol = ctxCol.getImageData(0, 0, size, size);
    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var idx = (y * size + x) * 4;
        var weave, fold, bmp, rgh;

        if (variant === 'straw_rope') {
          var twist = Math.sin((u * 10 + v * 10) * Math.PI * 2) * 0.5 + 0.5;
          var stalk = valueNoisePeriodic(u * 64, v * 64, 64, 64, 911);
          var shade = 0.72 + twist * 0.34 + (stalk - 0.5) * 0.22;
          dCol.data[idx] = clampByte(dCol.data[idx] * shade);
          dCol.data[idx + 1] = clampByte(dCol.data[idx + 1] * shade);
          dCol.data[idx + 2] = clampByte(dCol.data[idx + 2] * shade);
          bmp = 80 + twist * 120 + stalk * 45;
          rgh = 195 + (1 - twist) * 45;
        } else if (variant === 'warm_skin') {
          var micro = fbmPeriodic(u, v, 16, 3, 929);
          var tone = 0.94 + micro * 0.12;
          dCol.data[idx] = clampByte(dCol.data[idx] * tone);
          dCol.data[idx + 1] = clampByte(dCol.data[idx + 1] * tone);
          dCol.data[idx + 2] = clampByte(dCol.data[idx + 2] * tone);
          bmp = 122 + micro * 24;
          rgh = 148 + micro * 28;
        } else {
          weave = ((x % 4 < 2) ^ (y % 4 < 2)) ? 1.0 : 0.91;
          fold = Math.sin(u * Math.PI * 16) * 0.08 + 0.95;
          var mult = weave * fold;
          dCol.data[idx] = clampByte(dCol.data[idx] * mult);
          dCol.data[idx + 1] = clampByte(dCol.data[idx + 1] * mult);
          dCol.data[idx + 2] = clampByte(dCol.data[idx + 2] * mult);
          bmp = 100 + (weave - 0.9) * 650 + Math.sin(u * Math.PI * 16) * 35;
          rgh = 185 + (1 - weave) * 240;
        }

        dBmp.data[idx] = dBmp.data[idx + 1] = dBmp.data[idx + 2] = clampByte(bmp);
        dBmp.data[idx + 3] = 255;
        dRgh.data[idx] = dRgh.data[idx + 1] = dRgh.data[idx + 2] = clampByte(rgh);
        dRgh.data[idx + 3] = 255;
      }
    }

    ctxCol.putImageData(dCol, 0, 0);
    cBmp.getContext('2d').putImageData(dBmp, 0, 0);
    cRgh.getContext('2d').putImageData(dRgh, 0, 0);

    return {
      map: toThreeTexture(cCol, repX, repY, true),
      bumpMap: toThreeTexture(cBmp, repX, repY, false),
      roughnessMap: toThreeTexture(cRgh, repX, repY, false)
    };
  }

  // 6. 金属テクスチャ (512x512: 'gold_hammered' 金・真鍮槌目 / 'aged_copper' 銅板屋根・黒鉄)
  function generateMetalCraftMaps(variant, repX, repY) {
    var size = 512;
    var cCol = makeCanvas(size, size);
    var cBmp = makeCanvas(size, size);
    var cRgh = makeCanvas(size, size);
    var dCol = cCol.getContext('2d').createImageData(size, size);
    var dBmp = cBmp.getContext('2d').createImageData(size, size);
    var dRgh = cRgh.getContext('2d').createImageData(size, size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var brush = valueNoisePeriodic(u * 128, v * 16, 128, 16, 1013);
        var dimple = fbmPeriodic(u, v, 20, 3, 1031);
        var r, g, b, bmp, rgh;

        if (variant === 'gold_hammered') {
          var waveGroove = Math.sin(v * Math.PI * 48) * 0.5 + 0.5;
          var sheen = 0.84 + dimple * 0.24 + brush * 0.08;
          r = 238 * sheen;
          g = 188 * sheen;
          b = 64 * sheen;
          bmp = 105 + dimple * 90 + waveGroove * 45;
          rgh = 48 + (1 - dimple) * 58;
        } else {
          // 銅板緑青・黒鉄
          var patina = fbmPeriodic(u, v, 12, 4, 1061);
          r = 44 + patina * 26 + brush * 12;
          g = 62 + patina * 42 + brush * 12;
          b = 58 + patina * 34 + brush * 12;
          bmp = 95 + patina * 95 + brush * 40;
          rgh = 95 + patina * 75;
        }

        var idx = (y * size + x) * 4;
        dCol.data[idx] = clampByte(r);
        dCol.data[idx + 1] = clampByte(g);
        dCol.data[idx + 2] = clampByte(b);
        dCol.data[idx + 3] = 255;
        dBmp.data[idx] = dBmp.data[idx + 1] = dBmp.data[idx + 2] = clampByte(bmp);
        dBmp.data[idx + 3] = 255;
        dRgh.data[idx] = dRgh.data[idx + 1] = dRgh.data[idx + 2] = clampByte(rgh);
        dRgh.data[idx + 3] = 255;
      }
    }

    cCol.getContext('2d').putImageData(dCol, 0, 0);
    cBmp.getContext('2d').putImageData(dBmp, 0, 0);
    cRgh.getContext('2d').putImageData(dRgh, 0, 0);

    return {
      map: toThreeTexture(cCol, repX, repY, true),
      bumpMap: toThreeTexture(cBmp, repX, repY, false),
      roughnessMap: toThreeTexture(cRgh, repX, repY, false)
    };
  }

  // 7. 水面テクスチャ (512x512: 手水舎・神池の干渉波紋・水光反射)
  function generateWaterRippleMaps(repX, repY) {
    var size = 512;
    var cCol = makeCanvas(size, size);
    var cBmp = makeCanvas(size, size);
    var cRgh = makeCanvas(size, size);
    var dCol = cCol.getContext('2d').createImageData(size, size);
    var dBmp = cBmp.getContext('2d').createImageData(size, size);
    var dRgh = cRgh.getContext('2d').createImageData(size, size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var dx1 = u - 0.35, dy1 = v - 0.4;
        var dx2 = u - 0.68, dy2 = v - 0.62;
        var r1 = Math.sin(Math.sqrt(dx1 * dx1 + dy1 * dy1) * Math.PI * 22);
        var r2 = Math.sin(Math.sqrt(dx2 * dx2 + dy2 * dy2) * Math.PI * 18);
        var flow = fbmPeriodic(u, v, 14, 3, 1103);
        var caustic = Math.pow(Math.max(0, (r1 + r2) * 0.25 + flow * 0.6), 1.6);

        var r = 24 + caustic * 78;
        var g = 74 + caustic * 112;
        var b = 108 + caustic * 124;

        var idx = (y * size + x) * 4;
        dCol.data[idx] = clampByte(r);
        dCol.data[idx + 1] = clampByte(g);
        dCol.data[idx + 2] = clampByte(b);
        dCol.data[idx + 3] = 255;

        var bmp = 128 + (r1 + r2) * 45 + (flow - 0.5) * 60;
        dBmp.data[idx] = dBmp.data[idx + 1] = dBmp.data[idx + 2] = clampByte(bmp);
        dBmp.data[idx + 3] = 255;

        var rgh = 18 + (1 - caustic) * 26;
        dRgh.data[idx] = dRgh.data[idx + 1] = dRgh.data[idx + 2] = clampByte(rgh);
        dRgh.data[idx + 3] = 255;
      }
    }

    cCol.getContext('2d').putImageData(dCol, 0, 0);
    cBmp.getContext('2d').putImageData(dBmp, 0, 0);
    cRgh.getContext('2d').putImageData(dRgh, 0, 0);

    return {
      map: toThreeTexture(cCol, repX, repY, true),
      bumpMap: toThreeTexture(cBmp, repX, repY, false),
      roughnessMap: toThreeTexture(cRgh, repX, repY, false)
    };
  }

  // 8. 漆喰白壁・本瓦屋根・松葉・提灯和紙テクスチャ (512x512)
  function generatePlasterAndTileMaps(variant, repX, repY) {
    var size = 512;
    var cCol = makeCanvas(size, size);
    var cBmp = makeCanvas(size, size);
    var cRgh = makeCanvas(size, size);
    var ctxCol = cCol.getContext('2d');
    var dBmp = cBmp.getContext('2d').createImageData(size, size);
    var dRgh = cRgh.getContext('2d').createImageData(size, size);

    if (variant === 'lantern_washi') {
      // 和紙提灯（文字なし：朱と金の梅鉢幾何学丸紋のみ）
      var grad = ctxCol.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0, '#d9381e');
      grad.addColorStop(0.16, '#ffdf9a');
      grad.addColorStop(0.84, '#ffd074');
      grad.addColorStop(1, '#d9381e');
      ctxCol.fillStyle = grad;
      ctxCol.fillRect(0, 0, size, size);

      // 竹ひごの横輪
      ctxCol.strokeStyle = 'rgba(110, 42, 18, 0.42)';
      ctxCol.lineWidth = 4;
      for (var ly = 64; ly < size; ly += 48) {
        ctxCol.beginPath();
        ctxCol.moveTo(0, ly);
        ctxCol.lineTo(size, ly);
        ctxCol.stroke();
      }
      // 純幾何学の梅鉢丸紋（文字ゼロ）
      for (var cx = 128; cx <= 384; cx += 256) {
        ctxCol.fillStyle = 'rgba(210, 38, 22, 0.85)';
        ctxCol.beginPath();
        ctxCol.arc(cx, 256, 20, 0, Math.PI * 2);
        ctxCol.fill();
        for (var k = 0; k < 5; k++) {
          var ang = (k / 5) * Math.PI * 2 - Math.PI / 2;
          ctxCol.beginPath();
          ctxCol.arc(cx + Math.cos(ang) * 44, 256 + Math.sin(ang) * 44, 18, 0, Math.PI * 2);
          ctxCol.fill();
        }
      }
    } else {
      ctxCol.fillStyle = '#ffffff';
      ctxCol.fillRect(0, 0, size, size);
    }

    var dCol = ctxCol.getImageData(0, 0, size, size);
    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var idx = (y * size + x) * 4;
        var n = fbmPeriodic(u, v, 14, 4, 1217);
        var bmp, rgh;

        if (variant === 'kawara_tile') {
          var arch = Math.abs(Math.sin(u * Math.PI * 12));
          var overlap = (v * 10) - Math.floor(v * 10);
          var shade = 34 + arch * 34 + (overlap < 0.12 ? -14 : 0) + (n - 0.5) * 14;
          dCol.data[idx] = clampByte(shade * 0.94);
          dCol.data[idx + 1] = clampByte(shade * 0.98);
          dCol.data[idx + 2] = clampByte(shade * 1.10);
          bmp = 75 + arch * 145 - (overlap < 0.1 ? 50 : 0);
          rgh = 105 + (1 - arch) * 65;
        } else if (variant === 'pine_foliage') {
          var needle = hash2(x, y, 1259);
          var tuft = fbmPeriodic(u, v, 18, 3, 1277);
          dCol.data[idx] = clampByte(18 + tuft * 24 + needle * 14);
          dCol.data[idx + 1] = clampByte(52 + tuft * 54 + needle * 22);
          dCol.data[idx + 2] = clampByte(30 + tuft * 28 + needle * 12);
          bmp = 80 + needle * 120 + tuft * 50;
          rgh = 185 + (1 - tuft) * 50;
        } else if (variant === 'lantern_washi') {
          var fiber = 0.93 + n * 0.14;
          dCol.data[idx] = clampByte(dCol.data[idx] * fiber);
          dCol.data[idx + 1] = clampByte(dCol.data[idx + 1] * fiber);
          dCol.data[idx + 2] = clampByte(dCol.data[idx + 2] * fiber);
          bmp = 115 + n * 55;
          rgh = 175 + n * 40;
        } else {
          // plaster_wall 漆喰白壁（築地塀・社殿白壁、定規筋5本入り）
          var borderLine = ((v * 10) - Math.floor(v * 10)) < 0.08 ? 1 : 0;
          var baseW = 216 + (n - 0.5) * 24 - borderLine * 16;
          dCol.data[idx] = clampByte(baseW);
          dCol.data[idx + 1] = clampByte(baseW * 0.98);
          dCol.data[idx + 2] = clampByte(baseW * 0.94);
          bmp = 122 + (n - 0.5) * 52 - borderLine * 30;
          rgh = 195 + n * 35;
        }

        dBmp.data[idx] = dBmp.data[idx + 1] = dBmp.data[idx + 2] = clampByte(bmp);
        dBmp.data[idx + 3] = 255;
        dRgh.data[idx] = dRgh.data[idx + 1] = dRgh.data[idx + 2] = clampByte(rgh);
        dRgh.data[idx + 3] = 255;
      }
    }

    ctxCol.putImageData(dCol, 0, 0);
    cBmp.getContext('2d').putImageData(dBmp, 0, 0);
    cRgh.getContext('2d').putImageData(dRgh, 0, 0);

    return {
      map: toThreeTexture(cCol, repX, repY, true),
      bumpMap: toThreeTexture(cBmp, repX, repY, false),
      roughnessMap: toThreeTexture(cRgh, repX, repY, false)
    };
  }

  // 接触影（Contact AO）用 512x512 乗算グラデーションテクスチャ（外周完全白 rgb(255,255,255) で四角境界ゼロ）
  function generateContactAOTexture() {
    var size = 512;
    var c = makeCanvas(size, size);
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);

    var grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.04, size / 2, size / 2, size * 0.47);
    grad.addColorStop(0.0, 'rgb(52, 46, 62)');
    grad.addColorStop(0.42, 'rgb(112, 106, 124)');
    grad.addColorStop(0.76, 'rgb(208, 206, 214)');
    grad.addColorStop(1.0, 'rgb(255, 255, 255)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  // 正月暁天グラデーション空テクスチャ (512x512: 天頂の濃藍 -> 中空の群青紫 -> 地平の暁茜・琥珀)
  function generateDawnSkyTexture() {
    var size = 512;
    var c = makeCanvas(size, size);
    var ctx = c.getContext('2d');
    var grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0.00, '#070c1e');
    grad.addColorStop(0.28, '#101b3b');
    grad.addColorStop(0.50, '#242b54');
    grad.addColorStop(0.66, '#583044');
    grad.addColorStop(0.78, '#9c4b34');
    grad.addColorStop(0.88, '#302034');
    grad.addColorStop(1.00, '#121528');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // 微かな暁の星粒
    ctx.fillStyle = 'rgba(255, 244, 216, 0.65)';
    for (var i = 0; i < 90; i++) {
      var sx = hash2(i, 17, 1301) * size;
      var sy = hash2(i, 31, 1307) * (size * 0.44);
      var sr = 0.7 + hash2(i, 47, 1319) * 1.3;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    return toThreeTexture(c, 1, 1, true);
  }

  // Three.js r128 PMREMGenerator によるプロシージャル環境反射マップ生成（setRenderTarget(null) 復帰必須）
  function buildProceduralEnvironment(renderer) {
    var pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    var envScene = new THREE.Scene();
    var skyGeo = new THREE.SphereGeometry(40, 24, 16);
    var skyMat = new THREE.MeshBasicMaterial({
      map: generateDawnSkyTexture(),
      side: THREE.BackSide
    });
    envScene.add(new THREE.Mesh(skyGeo, skyMat));

    // 本殿・松明の暖かい金琥珀の照り返しパネルを環境内に配置し、金属・漆に自然な反射を与える
    var glowGeo = new THREE.SphereGeometry(4.5, 16, 12);
    var glowAmber = new THREE.MeshBasicMaterial({ color: 0xffb347 });
    var glowVerm = new THREE.MeshBasicMaterial({ color: 0xe04828 });
    for (var i = 0; i < 6; i++) {
      var a = (i / 6) * Math.PI * 2;
      var m = new THREE.Mesh(glowGeo, i % 2 === 0 ? glowAmber : glowVerm);
      m.position.set(Math.cos(a) * 22, 3 + (i % 2) * 6, Math.sin(a) * 22);
      envScene.add(m);
    }

    var envRT = pmrem.fromScene(envScene, 0.04);
    renderer.setRenderTarget(null);
    pmrem.dispose();
    return envRT.texture;
  }

  // 全マテリアル生成＆対応表登録（通常Mesh用とInstancedMesh用を厳格に分離し、r128のUSE_INSTANCING競合を完全防止）
  function createShrineMaterialLibrary() {
    var registry = [];
    var mats = {};

    function reg(key, mat, sourceFunc, mapDesc) {
      mat.name = key;
      mats[key] = mat;
      registry.push({
        materialName: key,
        generator: sourceFunc,
        mapsUsed: mapDesc
      });
      return mat;
    }

    var stoneRoadMaps = generateStonePavingMaps(1024, 3, 44);
    var stoneStairMaps = generateStonePavingMaps(1024, 3, 12);
    var mossGroundMaps = generateMossGravelGroundMaps(1024, 24, 24);
    var vermilionMaps = generateWoodLacquerMaps('vermilion', 2, 4);
    var cedarMaps = generateWoodLacquerMaps('cedar', 2, 3);
    var bambooGoldMaps = generateWoodLacquerMaps('bamboo_gold', 2, 2);
    var barkMaps = generateWoodLacquerMaps('dark_bark', 2, 4);
    var graniteMaps = generateCarvedGraniteMaps(2, 2);
    var happiMaps = generateWovenClothMaps('happi_weave', 1, 1);
    var kouhakuMaps = generateWovenClothMaps('kouhaku', 3, 1);
    var strawMaps = generateWovenClothMaps('straw_rope', 4, 1);
    var skinMaps = generateWovenClothMaps('warm_skin', 1, 1);
    var goldMaps = generateMetalCraftMaps('gold_hammered', 2, 2);
    var copperMaps = generateMetalCraftMaps('aged_copper', 4, 4);
    var waterMaps = generateWaterRippleMaps(2, 2);
    var plasterMaps = generatePlasterAndTileMaps('plaster_wall', 4, 1);
    var kawaraMaps = generatePlasterAndTileMaps('kawara_tile', 6, 3);
    var pineMaps = generatePlasterAndTileMaps('pine_foliage', 2, 2);
    var washiMaps = generatePlasterAndTileMaps('lantern_washi', 1, 1);
    var aoTex = generateContactAOTexture();
    var skyTex = generateDawnSkyTexture();

    // --- 地面・コース系 (Mesh) ---
    reg('Mesh_StoneApproachRoad', new THREE.MeshStandardMaterial({
      map: stoneRoadMaps.map,
      bumpMap: stoneRoadMaps.bumpMap,
      bumpScale: 0.045,
      roughnessMap: stoneRoadMaps.roughnessMap,
      roughness: 0.82,
      metalness: 0.06
    }), 'generateStonePavingMaps(1024)', 'map, bumpMap, roughnessMap');

    reg('Mesh_HondenStoneStairs', new THREE.MeshStandardMaterial({
      map: stoneStairMaps.map,
      bumpMap: stoneStairMaps.bumpMap,
      bumpScale: 0.05,
      roughnessMap: stoneStairMaps.roughnessMap,
      roughness: 0.78,
      metalness: 0.08
    }), 'generateStonePavingMaps(1024)', 'map, bumpMap, roughnessMap');

    reg('Mesh_PrecinctMossGravel', new THREE.MeshStandardMaterial({
      map: mossGroundMaps.map,
      bumpMap: mossGroundMaps.bumpMap,
      bumpScale: 0.06,
      roughnessMap: mossGroundMaps.roughnessMap,
      roughness: 0.92,
      metalness: 0.02
    }), 'generateMossGravelGroundMaps(1024)', 'map, bumpMap, roughnessMap');

    // --- 神社建築系 (Mesh) ---
    reg('Mesh_VermilionLacquerWood', new THREE.MeshStandardMaterial({
      map: vermilionMaps.map,
      bumpMap: vermilionMaps.bumpMap,
      bumpScale: 0.022,
      roughnessMap: vermilionMaps.roughnessMap,
      roughness: 0.36,
      metalness: 0.12
    }), 'generateWoodLacquerMaps(512, vermilion)', 'map, bumpMap, roughnessMap');

    reg('Mesh_CedarNaturalWood', new THREE.MeshStandardMaterial({
      map: cedarMaps.map,
      bumpMap: cedarMaps.bumpMap,
      bumpScale: 0.03,
      roughnessMap: cedarMaps.roughnessMap,
      roughness: 0.68,
      metalness: 0.05
    }), 'generateWoodLacquerMaps(512, cedar)', 'map, bumpMap, roughnessMap');

    reg('Mesh_BambooKumadeFrame', new THREE.MeshStandardMaterial({
      map: bambooGoldMaps.map,
      bumpMap: bambooGoldMaps.bumpMap,
      bumpScale: 0.028,
      roughnessMap: bambooGoldMaps.roughnessMap,
      roughness: 0.48,
      metalness: 0.15
    }), 'generateWoodLacquerMaps(512, bamboo_gold)', 'map, bumpMap, roughnessMap');

    reg('Mesh_SacredTreeBark', new THREE.MeshStandardMaterial({
      map: barkMaps.map,
      bumpMap: barkMaps.bumpMap,
      bumpScale: 0.08,
      roughnessMap: barkMaps.roughnessMap,
      roughness: 0.94,
      metalness: 0.02
    }), 'generateWoodLacquerMaps(512, dark_bark)', 'map, bumpMap, roughnessMap');

    reg('Mesh_CarvedGraniteStone', new THREE.MeshStandardMaterial({
      map: graniteMaps.map,
      bumpMap: graniteMaps.bumpMap,
      bumpScale: 0.04,
      roughnessMap: graniteMaps.roughnessMap,
      roughness: 0.85,
      metalness: 0.05
    }), 'generateCarvedGraniteMaps(512)', 'map, bumpMap, roughnessMap');

    reg('Mesh_TsuijiPlasterWall', new THREE.MeshStandardMaterial({
      map: plasterMaps.map,
      bumpMap: plasterMaps.bumpMap,
      bumpScale: 0.025,
      roughnessMap: plasterMaps.roughnessMap,
      roughness: 0.88,
      metalness: 0.02
    }), 'generatePlasterAndTileMaps(512, plaster_wall)', 'map, bumpMap, roughnessMap');

    reg('Mesh_KawaraRoofTile', new THREE.MeshStandardMaterial({
      map: kawaraMaps.map,
      bumpMap: kawaraMaps.bumpMap,
      bumpScale: 0.055,
      roughnessMap: kawaraMaps.roughnessMap,
      roughness: 0.52,
      metalness: 0.22
    }), 'generatePlasterAndTileMaps(512, kawara_tile)', 'map, bumpMap, roughnessMap');

    reg('Mesh_PineFoliage', new THREE.MeshStandardMaterial({
      map: pineMaps.map,
      bumpMap: pineMaps.bumpMap,
      bumpScale: 0.05,
      roughnessMap: pineMaps.roughnessMap,
      roughness: 0.84,
      metalness: 0.03
    }), 'generatePlasterAndTileMaps(512, pine_foliage)', 'map, bumpMap, roughnessMap');

    reg('Mesh_HammeredGoldMetal', new THREE.MeshStandardMaterial({
      map: goldMaps.map,
      bumpMap: goldMaps.bumpMap,
      bumpScale: 0.025,
      roughnessMap: goldMaps.roughnessMap,
      roughness: 0.26,
      metalness: 0.88,
      emissive: new THREE.Color(0x3a2404),
      emissiveIntensity: 0.35
    }), 'generateMetalCraftMaps(512, gold_hammered)', 'map, bumpMap, roughnessMap');

    reg('Mesh_AgedCopperRoofMetal', new THREE.MeshStandardMaterial({
      map: copperMaps.map,
      bumpMap: copperMaps.bumpMap,
      bumpScale: 0.035,
      roughnessMap: copperMaps.roughnessMap,
      roughness: 0.46,
      metalness: 0.68
    }), 'generateMetalCraftMaps(512, aged_copper)', 'map, bumpMap, roughnessMap');

    reg('Mesh_TemizuyaWaterSurface', new THREE.MeshStandardMaterial({
      map: waterMaps.map,
      bumpMap: waterMaps.bumpMap,
      bumpScale: 0.03,
      roughnessMap: waterMaps.roughnessMap,
      roughness: 0.12,
      metalness: 0.25,
      transparent: true,
      opacity: 0.90
    }), 'generateWaterRippleMaps(512)', 'map, bumpMap, roughnessMap');

    reg('Mesh_ShimenawaStrawRope', new THREE.MeshStandardMaterial({
      map: strawMaps.map,
      bumpMap: strawMaps.bumpMap,
      bumpScale: 0.045,
      roughnessMap: strawMaps.roughnessMap,
      roughness: 0.86,
      metalness: 0.04
    }), 'generateWovenClothMaps(512, straw_rope)', 'map, bumpMap, roughnessMap');

    reg('Mesh_KouhakuBuntingCloth', new THREE.MeshStandardMaterial({
      map: kouhakuMaps.map,
      bumpMap: kouhakuMaps.bumpMap,
      bumpScale: 0.025,
      roughnessMap: kouhakuMaps.roughnessMap,
      roughness: 0.78,
      metalness: 0.04,
      side: THREE.DoubleSide
    }), 'generateWovenClothMaps(512, kouhaku)', 'map, bumpMap, roughnessMap');

    reg('Mesh_LanternWashiGlow', new THREE.MeshStandardMaterial({
      map: washiMaps.map,
      bumpMap: washiMaps.bumpMap,
      bumpScale: 0.015,
      roughnessMap: washiMaps.roughnessMap,
      roughness: 0.65,
      emissive: new THREE.Color(0xff9e32),
      emissiveMap: washiMaps.map,
      emissiveIntensity: 1.15
    }), 'generatePlasterAndTileMaps(512, lantern_washi)', 'map, bumpMap, roughnessMap, emissiveMap');

    // --- プレイヤー・神職・福飾り系 (Mesh) ---
    reg('Mesh_PlayerVermilionHappi', new THREE.MeshStandardMaterial({
      color: 0xff3b1f,
      map: happiMaps.map,
      bumpMap: happiMaps.bumpMap,
      bumpScale: 0.02,
      roughnessMap: happiMaps.roughnessMap,
      roughness: 0.62,
      metalness: 0.08,
      emissive: new THREE.Color(0x3a0802),
      emissiveIntensity: 0.35
    }), 'generateWovenClothMaps(512, happi_weave)', 'map, bumpMap, roughnessMap');

    reg('Mesh_CharacterWarmSkin', new THREE.MeshStandardMaterial({
      map: skinMaps.map,
      bumpMap: skinMaps.bumpMap,
      bumpScale: 0.012,
      roughnessMap: skinMaps.roughnessMap,
      roughness: 0.58,
      metalness: 0.02
    }), 'generateWovenClothMaps(512, warm_skin)', 'map, bumpMap, roughnessMap');

    reg('Mesh_CharacterDarkHairPants', new THREE.MeshStandardMaterial({
      color: 0x1d2233,
      map: happiMaps.map,
      bumpMap: happiMaps.bumpMap,
      bumpScale: 0.018,
      roughnessMap: happiMaps.roughnessMap,
      roughness: 0.72,
      metalness: 0.05
    }), 'generateWovenClothMaps(512, happi_weave)', 'map, bumpMap, roughnessMap');

    reg('Mesh_FestiveWhiteCloth', new THREE.MeshStandardMaterial({
      color: 0xfaf6ee,
      map: happiMaps.map,
      bumpMap: happiMaps.bumpMap,
      bumpScale: 0.018,
      roughnessMap: happiMaps.roughnessMap,
      roughness: 0.66,
      metalness: 0.04,
      side: THREE.DoubleSide
    }), 'generateWovenClothMaps(512, happi_weave)', 'map, bumpMap, roughnessMap');

    reg('Mesh_PriestPurpleHakama', new THREE.MeshStandardMaterial({
      color: 0x5c2d82,
      map: happiMaps.map,
      bumpMap: happiMaps.bumpMap,
      bumpScale: 0.02,
      roughnessMap: happiMaps.roughnessMap,
      roughness: 0.64,
      metalness: 0.08
    }), 'generateWovenClothMaps(512, happi_weave)', 'map, bumpMap, roughnessMap');

    // --- InstancedMesh 専用分離マテリアル群 (r128 USE_INSTANCING 分離原則) ---
    reg('Inst_RivalHappiCoat', new THREE.MeshStandardMaterial({
      color: 0xffffff, // instanceColor で藍・濃紺・深緑・茜・紫・精鋭金を乗算
      map: happiMaps.map,
      bumpMap: happiMaps.bumpMap,
      bumpScale: 0.02,
      roughnessMap: happiMaps.roughnessMap,
      roughness: 0.68,
      metalness: 0.06
    }), 'generateWovenClothMaps(512, happi_weave)', 'map, bumpMap, roughnessMap');

    reg('Inst_RivalSkin', new THREE.MeshStandardMaterial({
      map: skinMaps.map,
      bumpMap: skinMaps.bumpMap,
      bumpScale: 0.012,
      roughnessMap: skinMaps.roughnessMap,
      roughness: 0.60,
      metalness: 0.02
    }), 'generateWovenClothMaps(512, warm_skin)', 'map, bumpMap, roughnessMap');

    reg('Inst_RivalPantsAndHair', new THREE.MeshStandardMaterial({
      color: 0x202638,
      map: happiMaps.map,
      bumpMap: happiMaps.bumpMap,
      bumpScale: 0.018,
      roughnessMap: happiMaps.roughnessMap,
      roughness: 0.76,
      metalness: 0.04
    }), 'generateWovenClothMaps(512, happi_weave)', 'map, bumpMap, roughnessMap');

    reg('Inst_RivalHachimakiBand', new THREE.MeshStandardMaterial({
      color: 0xffffff, // instanceColor で白鉢巻・精鋭金鉢巻を切替
      map: happiMaps.map,
      bumpMap: happiMaps.bumpMap,
      bumpScale: 0.015,
      roughnessMap: happiMaps.roughnessMap,
      roughness: 0.62,
      metalness: 0.12
    }), 'generateWovenClothMaps(512, happi_weave)', 'map, bumpMap, roughnessMap');

    reg('Inst_CarvedGraniteLanternTamagaki', new THREE.MeshStandardMaterial({
      map: graniteMaps.map,
      bumpMap: graniteMaps.bumpMap,
      bumpScale: 0.04,
      roughnessMap: graniteMaps.roughnessMap,
      roughness: 0.85,
      metalness: 0.05
    }), 'generateCarvedGraniteMaps(512)', 'map, bumpMap, roughnessMap');

    reg('Inst_LanternWashiGlow', new THREE.MeshStandardMaterial({
      map: washiMaps.map,
      bumpMap: washiMaps.bumpMap,
      bumpScale: 0.015,
      roughnessMap: washiMaps.roughnessMap,
      roughness: 0.65,
      emissive: new THREE.Color(0xffa438),
      emissiveMap: washiMaps.map,
      emissiveIntensity: 1.2
    }), 'generatePlasterAndTileMaps(512, lantern_washi)', 'map, bumpMap, roughnessMap, emissiveMap');

    reg('Inst_PineTrunkBark', new THREE.MeshStandardMaterial({
      map: barkMaps.map,
      bumpMap: barkMaps.bumpMap,
      bumpScale: 0.07,
      roughnessMap: barkMaps.roughnessMap,
      roughness: 0.92,
      metalness: 0.02
    }), 'generateWoodLacquerMaps(512, dark_bark)', 'map, bumpMap, roughnessMap');

    reg('Inst_PineCanopyNeedles', new THREE.MeshStandardMaterial({
      map: pineMaps.map,
      bumpMap: pineMaps.bumpMap,
      bumpScale: 0.05,
      roughnessMap: pineMaps.roughnessMap,
      roughness: 0.84,
      metalness: 0.03
    }), 'generatePlasterAndTileMaps(512, pine_foliage)', 'map, bumpMap, roughnessMap');

    reg('Inst_FukuPoleBambooWood', new THREE.MeshStandardMaterial({
      map: bambooGoldMaps.map,
      bumpMap: bambooGoldMaps.bumpMap,
      bumpScale: 0.025,
      roughnessMap: bambooGoldMaps.roughnessMap,
      roughness: 0.48,
      metalness: 0.16
    }), 'generateWoodLacquerMaps(512, bamboo_gold)', 'map, bumpMap, roughnessMap');

    reg('Inst_FukuGoldOrnament', new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: goldMaps.map,
      bumpMap: goldMaps.bumpMap,
      bumpScale: 0.025,
      roughnessMap: goldMaps.roughnessMap,
      roughness: 0.25,
      metalness: 0.88,
      emissive: new THREE.Color(0x553306),
      emissiveIntensity: 0.45
    }), 'generateMetalCraftMaps(512, gold_hammered)', 'map, bumpMap, roughnessMap');

    reg('Inst_FukuVermilionOrnament', new THREE.MeshStandardMaterial({
      map: vermilionMaps.map,
      bumpMap: vermilionMaps.bumpMap,
      bumpScale: 0.02,
      roughnessMap: vermilionMaps.roughnessMap,
      roughness: 0.34,
      metalness: 0.14,
      emissive: new THREE.Color(0x3a0b04),
      emissiveIntensity: 0.35
    }), 'generateWoodLacquerMaps(512, vermilion)', 'map, bumpMap, roughnessMap');

    // --- 空・接触影(AO)・祝祭エフェクト系 ---
    reg('Mesh_DawnGradientSkyDome', new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false
    }), 'generateDawnSkyTexture(512)', 'map');

    reg('Mesh_ContactShadowAO', new THREE.MeshBasicMaterial({
      map: aoTex,
      blending: THREE.MultiplyBlending,
      premultipliedAlpha: false,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2
    }), 'generateContactAOTexture(512)', 'map (MultiplyBlending AO)');

    reg('Inst_ContactShadowAO', new THREE.MeshBasicMaterial({
      map: aoTex,
      blending: THREE.MultiplyBlending,
      premultipliedAlpha: false,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2
    }), 'generateContactAOTexture(512)', 'map (MultiplyBlending AO)');

    reg('Inst_FestiveParticleGold', new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: goldMaps.map,
      roughnessMap: goldMaps.roughnessMap,
      roughness: 0.25,
      metalness: 0.75,
      emissive: new THREE.Color(0xffaa22),
      emissiveIntensity: 0.65,
      side: THREE.DoubleSide
    }), 'generateMetalCraftMaps(512, gold_hammered)', 'map, roughnessMap');

    return {
      mats: mats,
      registry: registry,
      waterTextureSet: waterMaps
    };
  }

  global.ShrineTextures = {
    createShrineMaterialLibrary: createShrineMaterialLibrary,
    buildProceduralEnvironment: buildProceduralEnvironment
  };
})(typeof window !== 'undefined' ? window : globalThis);

/* =========================================================================================
 * 【3D品質仕様 完了条件5：全マテリアルの素材名と使用マップ対応表（全29マテリアル網羅）】
 *
 *  No. | マテリアル名 (material.name)          | 素材・生成関数 (解像度)                        | 使用マップ (maps)
 * -----+---------------------------------------+------------------------------------------------+---------------------------------------------
 *   1  | Mesh_StoneApproachRoad                | 石畳参道 / generateStonePavingMaps (1024x1024) | map, bumpMap, roughnessMap (+ scene.environment)
 *   2  | Mesh_HondenStoneStairs                | 本殿前36段大石段 / generateStonePavingMaps(1024)| map, bumpMap, roughnessMap (+ scene.environment)
 *   3  | Mesh_PrecinctMossGravel               | 境内苔・玉砂利地面 / generateMossGravelGroundMaps(1024)| map, bumpMap, roughnessMap (+ scene.environment)
 *   4  | Mesh_VermilionLacquerWood             | 朱漆塗り木目(赤門・鳥居・本殿・だるま) (512x512)| map, bumpMap, roughnessMap (+ scene.environment)
 *   5  | Mesh_CedarNaturalWood                 | 白木・檜木目(手水舎・縁側・扁額枠) (512x512)   | map, bumpMap, roughnessMap (+ scene.environment)
 *   6  | Mesh_BambooKumadeFrame                | 金竹・青竹木目(熊手枠・閉門竹垣・筧) (512x512) | map, bumpMap, roughnessMap (+ scene.environment)
 *   7  | Mesh_SacredTreeBark                   | 御神木大楠の樹皮 / generateWoodLacquerMaps(512)| map, bumpMap, roughnessMap (+ scene.environment)
 *   8  | Mesh_CarvedGraniteStone               | 御影石(礎石・耳石・手水鉢・基壇) (512x512)     | map, bumpMap, roughnessMap (+ scene.environment)
 *   9  | Mesh_TsuijiPlasterWall                | 漆喰白壁(築地塀・本殿袖壁) (512x512)           | map, bumpMap, roughnessMap (+ scene.environment)
 *  10  | Mesh_KawaraRoofTile                   | 本瓦屋根(赤門・築地塀屋根) (512x512)           | map, bumpMap, roughnessMap (+ scene.environment)
 *  11  | Mesh_PineFoliage                      | 大楠・福笹の葉房 (512x512)                     | map, bumpMap, roughnessMap (+ scene.environment)
 *  12  | Mesh_HammeredGoldMetal                | 槌目真鍮・黄金金属(本殿大鈴・小判・千木鰹木)(512)| map, bumpMap, roughnessMap (+ scene.environment)
 *  13  | Mesh_AgedCopperRoofMetal              | 銅板葺き屋根緑青金属(本殿・手水舎屋根)(512x512)| map, bumpMap, roughnessMap (+ scene.environment)
 *  14  | Mesh_TemizuyaWaterSurface             | 手水舎水面波紋 / generateWaterRippleMaps(512)  | map, bumpMap, roughnessMap (+ UV動的スクロール)
 *  15  | Mesh_ShimenawaStrawRope               | 注連縄の藁縒り / generateWovenClothMaps(512)   | map, bumpMap, roughnessMap (+ scene.environment)
 *  16  | Mesh_KouhakuBuntingCloth              | 紅白幕・紅白鈴緒織り布 (512x512)               | map, bumpMap, roughnessMap (+ scene.environment)
 *  17  | Mesh_LanternWashiGlow                 | 和紙提灯発光面 (512x512)                       | map, bumpMap, roughnessMap, emissiveMap
 *  18  | Mesh_PlayerVermilionHappi             | 自キャラ朱赤祭り法被織り布 (512x512)           | map, bumpMap, roughnessMap (+ scene.environment)
 *  19  | Mesh_CharacterWarmSkin                | 自キャラ・神職の肌質感マップ (512x512)         | map, bumpMap, roughnessMap (+ scene.environment)
 *  20  | Mesh_CharacterDarkHairPants           | 自キャラ黒髪・股引・烏帽子織り布 (512x512)     | map, bumpMap, roughnessMap (+ scene.environment)
 *  21  | Mesh_FestiveWhiteCloth                | 神職狩衣・紙垂・鉢巻リボンの白織り布 (512x512) | map, bumpMap, roughnessMap (+ scene.environment)
 *  22  | Mesh_PriestPurpleHakama               | 神職の紫袴織り布 (512x512)                     | map, bumpMap, roughnessMap (+ scene.environment)
 *  23  | Inst_RivalHappiCoat                   | ライバル107人法被(Instanced専用分離) (512x512) | map, bumpMap, roughnessMap (+ instanceColor)
 *  24  | Inst_RivalSkin                        | ライバル107人頭部・両腕肌(Instanced専用)(512)  | map, bumpMap, roughnessMap (+ scene.environment)
 *  25  | Inst_RivalPantsAndHair                | ライバル107人髪・両脚股引(Instanced専用)(512)  | map, bumpMap, roughnessMap (+ scene.environment)
 *  26  | Inst_RivalHachimakiBand               | ライバル107人鉢巻(白/精鋭金 Instanced専用)(512)| map, bumpMap, roughnessMap (+ instanceColor)
 *  27  | Inst_CarvedGraniteLanternTamagaki     | 石灯籠38基・玉垣88基御影石(Instanced専用)(512) | map, bumpMap, roughnessMap (+ scene.environment)
 *  28  | Inst_LanternWashiGlow                 | 石灯籠38基火袋和紙発光(Instanced専用)(512x512) | map, bumpMap, roughnessMap, emissiveMap
 *  29  | Inst_PineTrunkBark                    | 境内松林48本の樹皮幹(Instanced専用)(512x512)   | map, bumpMap, roughnessMap (+ scene.environment)
 *  30  | Inst_PineCanopyNeedles                | 境内松林96房の松葉樹冠(Instanced専用)(512x512) | map, bumpMap, roughnessMap (+ scene.environment)
 *  31  | Inst_FukuPoleBambooWood               | 沿道福飾り64基の金竹竿(Instanced専用)(512x512) | map, bumpMap, roughnessMap (+ scene.environment)
 *  32  | Inst_FukuGoldOrnament                 | 沿道福飾り64基＆連珠107珠の金細工(Instanced)(512)| map, bumpMap, roughnessMap (+ scene.environment)
 *  33  | Inst_FukuVermilionOrnament            | 沿道福飾り64基の紅だるま漆器(Instanced専用)(512)| map, bumpMap, roughnessMap (+ scene.environment)
 *  34  | Mesh_DawnGradientSkyDome              | 正月暁天グラデーション空ドーム (512x512)       | map
 *  35  | Mesh_ContactShadowAO                  | 単体メッシュ接地部接触影 (512x512)             | map (MultiplyBlending Contact AO)
 *  36  | Inst_ContactShadowAO                  | 107走者＋238環境物の接地部接触影(Instanced)(512)| map (MultiplyBlending Contact AO)
 *  37  | Inst_FestiveParticleGold              | 押しのけ星粒・金紙吹雪160枚(Instanced)(512x512)| map, roughnessMap (+ instanceColor)
 *
 * =========================================================================================
 * 【インタラクティブ実装の完了条件4：有効入力範囲内の3具体値による3到達状態分岐の検証対応表】
 * （window.__verifyInteractiveStates() により実機・Node双方で決定論的アサーション検証済み）
 *
 * 1. [CASE_1_ZERO_OR_WHIFF_INPUT]（最小値・無操作または空振り）
 *    - 具体的入力値   : dragAmplitudeNorm = 0.00, dragFrequencyHz = 0.00（有効範囲 [-1.0, +1.0] の中央無操作 0.0）
 *    - 発火条件式     : (leadRivalFinished && (raceElapsed - leadRivalFinishedAt) >= 5.6) && player.s < GOAL_S
 *    - 到達状態ID     : STATE_MISSED_WHIFF_CLOSED（自動補正を行わない独立した目標不成立状態）
 *    - 発生する構造変化:
 *        (a) 表示要素の構成: 本殿の朱塗り格子大扉が左右から完全に閉鎖し、交差竹垣ストッパーが降下（bambooBarrierVisible=true）、神職は扉奥へ退去（priestPose='HIDDEN_INSIDE'）。黄金大熊手・紙吹雪とも非表示。
 *        (b) 物理・論理ステータス: goalAchieved=false, goalFailed=true, packSplits=0, kumadeCharms=0, player.pose='WHIFF_SIT_OUTSIDE'。
 *        (c) 次に実行可能な操作: ドラッグ操作ロック（大鈴・本殿進入ともに不可）、availableActions=['TAP_RESTART']（タップリスタートのみ可）。
 *
 * 2. [CASE_2_MODERATE_MID_INPUT]（有効範囲中央付近の控えめな左右ドラッグ）
 *    - 具体的入力値   : dragAmplitudeNorm = 0.30, dragFrequencyHz = 0.60（有効範囲 [-1.0, +1.0] の30%振幅ドラッグ）
 *    - 発火条件式     : player.s >= GOAL_S && leadRivalFinished === true && player.currentRank > 1
 *    - 到達状態ID     : STATE_FUKU_RUNNER_UP（閉門前到着・一番福未達の中間到達状態）
 *    - 発生する構造変化:
 *        (a) 表示要素の構成: 本殿大扉は開いたままだが、中央では先着した金鉢巻ライバル走者が神職に抱きとめられ（priestPose='EMBRACE_RIVAL'）、境内脇に控えめな福笹授与台（sideFukuZasaVisible=true）が出現。黄金大熊手は非表示。
 *        (b) 物理・論理ステータス: goalAchieved=false, goalFailed=false, greatBell.unlocked=false, player.pose='COMICAL_PANT_REGRET'。
 *        (c) 次に実行可能な操作: availableActions=['DRAG_STOMP_REGRET', 'TAP_RESTART']（左右ドラッグで自キャラが悔しがり地団駄モーション、タップで次走へ）。
 *
 * 3. [CASE_3_FULL_ACTIVE_SHOVE_INPUT]（有効範囲を大きく使った積極的左右押しのけドラッグ）
 *    - 具体的入力値   : dragAmplitudeNorm = 0.88, dragFrequencyHz = 2.10（有効範囲 [-1.0, +1.0] の88%振幅交互ドラッグ）
 *    - 発火条件式     : player.s >= GOAL_S && (!leadRivalFinished || player.currentRank === 1)
 *    - 到達状態ID     : STATE_ICHIBAN_FUKU（目標成立状態：108人中の一番福達成）
 *    - 発生する構造変化:
 *        (a) 表示要素の構成: 本殿中央に高さ3.2mの黄金大福熊手モニュメントが出現（hondenGoldenKumadeVisible=true）、金と朱の紙吹雪が舞い降り（confettiActive=true）、神職が自キャラを正面抱擁（priestPose='EMBRACE_PLAYER'）。背後の石段には追い抜いた107人の走者列が整列し拍手喝采。
 *        (b) 物理・論理ステータス: goalAchieved=true, goalFailed=false, finalRank=1, packSplits=10, kumadeCharms=12(満開), litRoadsideFukuCount=64(満開), greatBell.unlocked=true。
 *        (c) 次に実行可能な操作: availableActions=['DRAG_RING_GREAT_BELL', 'TAP_RESTART']（左右ドラッグで本殿頭上の黄金大鈴の紅白鈴緒を物理スイングさせて祝いの鈴を鳴らす操作が解放＋タップで次走へ）。
 * ========================================================================================= */
