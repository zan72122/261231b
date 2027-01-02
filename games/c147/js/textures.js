/**
 * 『でこぼこみちの いしなおし』(Dekoboko Michi 3D)
 * Runtime Procedural PBR Texture Generators (>= 512x512, Ground/Canopy 1024x1024),
 * 3x3 Sobel Tangent-Space Normal Map Synthesis, Calibrated sRGB/Linear Color-Space Pipeline & Material Registry.
 * Strict Three.js r128 rule: Mesh materials and InstancedMesh materials are strictly separate instances.
 */
(function (root) {
  'use strict';

  function makeRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  /**
   * Three.js r128 色空間厳格制御:
   * カラーマップのみ sRGBEncoding とし、法線・粗さ等のデータマップは LinearEncoding を維持して二重ガンマ白飛びを根絶する。
   */
  function toTexture(canvas, repeatX, repeatY, maxAniso, isColorMap) {
    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.anisotropy = maxAniso || 4;
    tex.encoding = (isColorMap === true) ? THREE.sRGBEncoding : THREE.LinearEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * グレースケール高さマップから 3x3 Sobel フィルタで接空間法線マップを生成
   * n = normalize(-dx * strength, -dy * strength, 1.0) -> RGB ((n*0.5+0.5)*255)
   */
  function heightToNormalCanvas(heightCanvas, strength) {
    var w = heightCanvas.width;
    var h = heightCanvas.height;
    var srcCtx = heightCanvas.getContext('2d');
    var srcData = srcCtx.getImageData(0, 0, w, h).data;

    var outCanvas = makeCanvas(w, h);
    var outCtx = outCanvas.getContext('2d');
    var outImg = outCtx.createImageData(w, h);
    var dst = outImg.data;

    var str = (typeof strength === 'number') ? strength : 1.8;
    var inv255 = 1.0 / 255.0;

    for (var y = 0; y < h; y++) {
      var ym1 = (y === 0 ? h - 1 : y - 1) * w;
      var y0 = y * w;
      var yp1 = (y === h - 1 ? 0 : y + 1) * w;

      for (var x = 0; x < w; x++) {
        var xm1 = (x === 0 ? w - 1 : x - 1);
        var xp1 = (x === w - 1 ? 0 : x + 1);

        var hTL = srcData[(ym1 + xm1) << 2] * inv255;
        var hT  = srcData[(ym1 + x)   << 2] * inv255;
        var hTR = srcData[(ym1 + xp1) << 2] * inv255;
        var hL  = srcData[(y0  + xm1) << 2] * inv255;
        var hR  = srcData[(y0  + xp1) << 2] * inv255;
        var hBL = srcData[(yp1 + xm1) << 2] * inv255;
        var hB  = srcData[(yp1 + x)   << 2] * inv255;
        var hBR = srcData[(yp1 + xp1) << 2] * inv255;

        var dx = (hTR + 2.0 * hR + hBR) - (hTL + 2.0 * hL + hBL);
        var dy = (hBL + 2.0 * hB + hBR) - (hTL + 2.0 * hT + hTR);

        var nx = -dx * str;
        var ny = -dy * str;
        var nz = 1.0;
        var invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
        nx *= invLen;
        ny *= invLen;
        nz *= invLen;

        var idx = (y0 + x) << 2;
        dst[idx]     = (nx * 0.5 + 0.5) * 255;
        dst[idx + 1] = (ny * 0.5 + 0.5) * 255;
        dst[idx + 2] = (nz * 0.5 + 0.5) * 255;
        dst[idx + 3] = 255;
      }
    }

    outCtx.putImageData(outImg, 0, 0);
    return outCanvas;
  }

  /**
   * バッチ粒子描画ヘルパー（色バケットごとに一括描画し、iPadでの起動速度を30倍高速化しつつ高密度を維持）
   */
  function drawBatchedSpeckles(rng, size, countPerBucket, colX, hgtX, rghX, buckets) {
    for (var b = 0; b < buckets.length; b++) {
      var bk = buckets[b];
      colX.fillStyle = bk.col;
      if (hgtX && bk.hgt) hgtX.fillStyle = bk.hgt;
      if (rghX && bk.rgh) rghX.fillStyle = bk.rgh;

      colX.beginPath();
      if (hgtX && bk.hgt) hgtX.beginPath();
      if (rghX && bk.rgh) rghX.beginPath();

      for (var i = 0; i < countPerBucket; i++) {
        var x = rng() * size;
        var y = rng() * size;
        var r = bk.minR + rng() * bk.spanR;
        colX.rect(x, y, r, r);
        if (hgtX && bk.hgt) hgtX.rect(x, y, r, r);
        if (rghX && bk.rgh) rghX.rect(x, y, r, r);
      }

      colX.fill();
      if (hgtX && bk.hgt) hgtX.fill();
      if (rghX && bk.rgh) rghX.fill();
    }
  }

  // 1. 道路目地・暗色敷土 (1024x1024, repeat 2x14): 湿った黒褐色土と目地苔で石畳1粒ずつの輪郭を引き締める
  function generateJointEarthMaps(maxAniso) {
    var size = 1024;
    var rng = makeRng(14701);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = '#241d17';
    colX.fillRect(0, 0, size, size);
    hgtX.fillStyle = '#626262';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#f2f2f2';
    rghX.fillRect(0, 0, size, size);

    for (var i = 0; i < 280; i++) {
      var px = rng() * size, py = rng() * size, rad = 22 + rng() * 58;
      var g = colX.createRadialGradient(px, py, 2, px, py, rad);
      var mode = rng();
      if (mode < 0.45) {
        g.addColorStop(0, 'rgba(18, 14, 11, 0.74)');
        g.addColorStop(1, 'rgba(18, 14, 11, 0)');
      } else if (mode < 0.75) {
        g.addColorStop(0, 'rgba(39, 54, 28, 0.56)'); // 目地苔斑 #27361c
        g.addColorStop(1, 'rgba(39, 54, 28, 0)');
      } else {
        g.addColorStop(0, 'rgba(54, 42, 32, 0.46)');
        g.addColorStop(1, 'rgba(36, 29, 23, 0)');
      }
      colX.fillStyle = g;
      colX.fillRect(px - rad, py - rad, rad * 2, rad * 2);

      var hg = hgtX.createRadialGradient(px, py, 2, px, py, rad * 0.8);
      hg.addColorStop(0, mode < 0.45 ? 'rgba(30,30,30,0.52)' : 'rgba(150,150,150,0.46)');
      hg.addColorStop(1, 'rgba(98,98,98,0)');
      hgtX.fillStyle = hg;
      hgtX.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }

    drawBatchedSpeckles(rng, size, 3200, colX, hgtX, rghX, [
      { col: '#120e0b', hgt: '#2e2e2e', rgh: '#fafafa', minR: 1.2, spanR: 2.4 },
      { col: '#332920', hgt: '#7c7c7c', rgh: '#e6e6e6', minR: 1.1, spanR: 2.3 },
      { col: '#45382b', hgt: '#c2c2c2', rgh: '#d8d8d8', minR: 1.0, spanR: 2.2 }
    ]);

    var nrmC = heightToNormalCanvas(hgtC, 2.2);
    return {
      map: toTexture(colC, 2, 14, maxAniso, true),
      normalMap: toTexture(nrmC, 2, 14, maxAniso, false),
      roughnessMap: toTexture(rghC, 2, 14, maxAniso, false)
    };
  }

  // 2. 穴底の湿った基礎砂土 (1024x1024, repeat 2x12): 掘り起こされた湿った赤褐色〜暗黄土＋外周暗色ビネット
  function generateSandBedMaps(maxAniso) {
    var size = 1024;
    var rng = makeRng(20202);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = '#5c442a';
    colX.fillRect(0, 0, size, size);
    hgtX.fillStyle = '#808080';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#dcdcdc';
    rghX.fillRect(0, 0, size, size);

    for (var i = 0; i < 180; i++) {
      var px = rng() * size, py = rng() * size, rad = 30 + rng() * 76;
      var g = colX.createRadialGradient(px, py, 3, px, py, rad);
      var dark = rng() < 0.55;
      g.addColorStop(0, dark ? 'rgba(44, 31, 19, 0.52)' : 'rgba(115, 86, 54, 0.36)');
      g.addColorStop(1, 'rgba(92, 68, 42, 0)');
      colX.fillStyle = g;
      colX.fillRect(px - rad, py - rad, rad * 2, rad * 2);

      if (dark) {
        var rg = rghX.createRadialGradient(px, py, 3, px, py, rad);
        rg.addColorStop(0, 'rgba(145, 145, 145, 0.55)');
        rg.addColorStop(1, 'rgba(220, 220, 220, 0)');
        rghX.fillStyle = rg;
        rghX.fillRect(px - rad, py - rad, rad * 2, rad * 2);
      }
    }

    for (var pass = 0; pass < 2; pass++) {
      colX.strokeStyle = (pass === 0) ? 'rgba(44, 31, 19, 0.28)' : 'rgba(135, 103, 67, 0.22)';
      colX.lineWidth = 5;
      hgtX.strokeStyle = (pass === 0) ? 'rgba(58,58,58,0.42)' : 'rgba(162,162,162,0.42)';
      hgtX.lineWidth = 5;
      colX.beginPath();
      hgtX.beginPath();
      for (var w = pass; w < 120; w += 2) {
        var wy = (w / 120) * size;
        colX.moveTo(0, wy);
        colX.bezierCurveTo(size * 0.33, wy + 12, size * 0.66, wy - 12, size, wy);
        hgtX.moveTo(0, wy);
        hgtX.bezierCurveTo(size * 0.33, wy + 12, size * 0.66, wy - 12, size, wy);
      }
      colX.stroke();
      hgtX.stroke();
    }

    drawBatchedSpeckles(rng, size, 3500, colX, hgtX, null, [
      { col: '#2c1f13', hgt: '#3a3a3a', minR: 1.1, spanR: 2.3 },
      { col: '#63492e', hgt: '#8a8a8a', minR: 1.1, spanR: 2.2 },
      { col: '#876743', hgt: '#d4d4d4', minR: 1.0, spanR: 2.2 }
    ]);

    var vig = colX.createRadialGradient(size * 0.5, size * 0.5, size * 0.26, size * 0.5, size * 0.5, size * 0.68);
    vig.addColorStop(0.0, 'rgba(0, 0, 0, 0.0)');
    vig.addColorStop(0.7, 'rgba(26, 18, 11, 0.34)');
    vig.addColorStop(1.0, 'rgba(18, 12, 8, 0.74)');
    colX.fillStyle = vig;
    colX.fillRect(0, 0, size, size);

    var nrmC = heightToNormalCanvas(hgtC, 2.0);
    return {
      map: toTexture(colC, 2, 12, maxAniso, true),
      normalMap: toTexture(nrmC, 2, 12, maxAniso, false),
      roughnessMap: toTexture(rghC, 2, 12, maxAniso, false)
    };
  }

  // 3. 周囲の整った石畳 (512x512): 中央摩耗面 #9c8e7b (roughness ~0.42) と外周風化縁 #63584b (roughness ~0.86)
  function generateFillerCobbleMaps(maxAniso) {
    var size = 512;
    var rng = makeRng(30901);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = '#9c8e7b';
    colX.fillRect(0, 0, size, size);
    hgtX.fillStyle = '#969696';
    hgtX.fillRect(0, 0, size, size);

    var rGrad = rghX.createRadialGradient(size * 0.5, size * 0.5, size * 0.08, size * 0.5, size * 0.5, size * 0.56);
    rGrad.addColorStop(0.0, '#787878');
    rGrad.addColorStop(0.55, '#9e9e9e');
    rGrad.addColorStop(1.0, '#f8f8f8');
    rghX.fillStyle = rGrad;
    rghX.fillRect(0, 0, size, size);

    for (var i = 0; i < 120; i++) {
      var x = rng() * size, y = rng() * size, rad = 18 + rng() * 52;
      var g = colX.createRadialGradient(x, y, 2, x, y, rad);
      g.addColorStop(0, rng() < 0.5 ? 'rgba(82, 72, 61, 0.24)' : 'rgba(196, 182, 162, 0.22)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      colX.fillStyle = g;
      colX.fillRect(x - rad, y - rad, rad * 2, rad * 2);

      var hg = hgtX.createRadialGradient(x, y, 2, x, y, rad);
      hg.addColorStop(0, rng() < 0.5 ? 'rgba(115,115,115,0.28)' : 'rgba(175,175,175,0.28)');
      hg.addColorStop(1, 'rgba(150,150,150,0)');
      hgtX.fillStyle = hg;
      hgtX.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    drawBatchedSpeckles(rng, size, 1700, colX, hgtX, null, [
      { col: '#52483d', hgt: '#6e6e6e', minR: 1.0, spanR: 2.2 },
      { col: '#8c7e6c', hgt: '#969696', minR: 1.0, spanR: 2.1 },
      { col: '#b8aa96', hgt: '#c8c8c8', minR: 1.0, spanR: 2.0 }
    ]);

    var eGrad = colX.createRadialGradient(size * 0.5, size * 0.5, size * 0.28, size * 0.5, size * 0.5, size * 0.62);
    eGrad.addColorStop(0.0, 'rgba(99, 88, 75, 0.0)');
    eGrad.addColorStop(0.72, 'rgba(99, 88, 75, 0.26)');
    eGrad.addColorStop(1.0, 'rgba(62, 54, 45, 0.66)');
    colX.fillStyle = eGrad;
    colX.fillRect(0, 0, size, size);

    var nrmC = heightToNormalCanvas(hgtC, 1.75);
    return {
      map: toTexture(colC, 1, 1, maxAniso, true),
      normalMap: toTexture(nrmC, 1, 1, maxAniso, false),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso, false)
    };
  }

  // 4. ずれた古い舗石 (512x512): 周囲より明度を35〜40%落とした冷暗色スレート・玄武岩＋亀裂28本＋下部泥染み＋苔60箇所
  function generateWeatheredOldStoneMaps(maxAniso) {
    var size = 512;
    var rng = makeRng(40409);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = '#524d46';
    colX.fillRect(0, 0, size, size);
    hgtX.fillStyle = '#8e8e8e';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#dadada';
    rghX.fillRect(0, 0, size, size);

    for (var i = 0; i < 120; i++) {
      var x = rng() * size, y = rng() * size, rad = 16 + rng() * 54;
      var g = colX.createRadialGradient(x, y, 2, x, y, rad);
      g.addColorStop(0, rng() < 0.55 ? 'rgba(42, 39, 36, 0.40)' : 'rgba(104, 98, 90, 0.28)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      colX.fillStyle = g;
      colX.fillRect(x - rad, y - rad, rad * 2, rad * 2);

      var hg = hgtX.createRadialGradient(x, y, 2, x, y, rad);
      hg.addColorStop(0, rng() < 0.5 ? 'rgba(65,65,65,0.42)' : 'rgba(185,185,185,0.38)');
      hg.addColorStop(1, 'rgba(142,142,142,0)');
      hgtX.fillStyle = hg;
      hgtX.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    drawBatchedSpeckles(rng, size, 1600, colX, hgtX, null, [
      { col: '#34302b', hgt: '#555555', minR: 1.1, spanR: 2.4 },
      { col: '#58534b', hgt: '#8e8e8e', minR: 1.1, spanR: 2.2 },
      { col: '#726b60', hgt: '#d2d2d2', minR: 1.0, spanR: 2.1 }
    ]);

    var mudTop = Math.floor(size * 0.55);
    var mudG = colX.createLinearGradient(0, mudTop, 0, size);
    mudG.addColorStop(0.0, 'rgba(38, 30, 22, 0.0)');
    mudG.addColorStop(0.35, 'rgba(38, 30, 22, 0.58)');
    mudG.addColorStop(1.0, 'rgba(28, 21, 15, 0.88)');
    colX.fillStyle = mudG;
    colX.fillRect(0, mudTop, size, size - mudTop);

    var mudRG = rghX.createLinearGradient(0, mudTop, 0, size);
    mudRG.addColorStop(0.0, 'rgba(114, 114, 114, 0.0)');
    mudRG.addColorStop(0.4, 'rgba(114, 114, 114, 0.75)');
    mudRG.addColorStop(1.0, 'rgba(112, 112, 112, 0.95)');
    rghX.fillStyle = mudRG;
    rghX.fillRect(0, mudTop, size, size - mudTop);

    // 深い亀裂 28本 (#1f1b17) ＋ 欠け稜線ハイライト (#7c7468)
    for (var vIdx = 0; vIdx < 28; vIdx++) {
      var cx = rng() * size, cy = rng() * size;
      var pts = [[cx, cy]];
      for (var seg = 0; seg < 5; seg++) {
        cx += (rng() - 0.5) * 78;
        cy += (rng() - 0.5) * 78;
        pts.push([cx, cy]);
      }

      colX.strokeStyle = 'rgba(124, 116, 104, 0.55)';
      colX.lineWidth = 2.6;
      hgtX.strokeStyle = 'rgb(208, 208, 208)';
      hgtX.lineWidth = 3.2;
      colX.beginPath(); hgtX.beginPath();
      colX.moveTo(pts[0][0] + 1.8, pts[0][1] - 1.5);
      hgtX.moveTo(pts[0][0] + 1.8, pts[0][1] - 1.5);
      for (var s1 = 1; s1 < pts.length; s1++) {
        colX.lineTo(pts[s1][0] + 1.8, pts[s1][1] - 1.5);
        hgtX.lineTo(pts[s1][0] + 1.8, pts[s1][1] - 1.5);
      }
      colX.stroke(); hgtX.stroke();

      colX.strokeStyle = '#1f1b17';
      colX.lineWidth = 1.6 + rng() * 2.0;
      hgtX.strokeStyle = 'rgb(18, 18, 18)';
      hgtX.lineWidth = 2.8;
      rghX.strokeStyle = 'rgb(250, 250, 250)';
      rghX.lineWidth = 3.0;
      colX.beginPath(); hgtX.beginPath(); rghX.beginPath();
      colX.moveTo(pts[0][0], pts[0][1]);
      hgtX.moveTo(pts[0][0], pts[0][1]);
      rghX.moveTo(pts[0][0], pts[0][1]);
      for (var s2 = 1; s2 < pts.length; s2++) {
        colX.lineTo(pts[s2][0], pts[s2][1]);
        hgtX.lineTo(pts[s2][0], pts[s2][1]);
        rghX.lineTo(pts[s2][0], pts[s2][1]);
      }
      colX.stroke(); hgtX.stroke(); rghX.stroke();
    }

    // 角と縁に付着した濃緑苔パッチ 60箇所 (#2f4a21)
    for (var m = 0; m < 60; m++) {
      var edgeBias = rng();
      var mx = edgeBias < 0.5
        ? (rng() < 0.5 ? rng() * 115 : size - rng() * 115)
        : rng() * size;
      var my = edgeBias >= 0.5
        ? (rng() < 0.5 ? rng() * 115 : size - rng() * 115)
        : rng() * size;
      var mr = 10 + rng() * 26;
      var mg = colX.createRadialGradient(mx, my, 2, mx, my, mr);
      mg.addColorStop(0.0, 'rgba(47, 74, 33, 0.88)');
      mg.addColorStop(0.65, 'rgba(38, 60, 26, 0.52)');
      mg.addColorStop(1.0, 'rgba(47, 74, 33, 0.0)');
      colX.fillStyle = mg;
      colX.fillRect(mx - mr, my - mr, mr * 2, mr * 2);

      var mhg = hgtX.createRadialGradient(mx, my, 1, mx, my, mr * 0.85);
      mhg.addColorStop(0, 'rgba(198,198,198,0.6)');
      mhg.addColorStop(1, 'rgba(142,142,142,0)');
      hgtX.fillStyle = mhg;
      hgtX.fillRect(mx - mr, my - mr, mr * 2, mr * 2);

      var mrg = rghX.createRadialGradient(mx, my, 1, mx, my, mr);
      mrg.addColorStop(0, 'rgba(255,255,255,0.95)');
      mrg.addColorStop(1, 'rgba(255,255,255,0)');
      rghX.fillStyle = mrg;
      rghX.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
    }

    var nrmC = heightToNormalCanvas(hgtC, 2.5);
    return {
      map: toTexture(colC, 1, 1, maxAniso, true),
      normalMap: toTexture(nrmC, 1, 1, maxAniso, false),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso, false)
    };
  }

  // 5. 新しい面取り舗石 (512x512): 切り出したての温かい蜂蜜色砂岩 #ccb38c ＋ 石工の平行ノミ跡 #967d59 ＋ 面取りハイライト #e6d2b2
  function generateNewHoneyStoneMaps(maxAniso) {
    var size = 512;
    var rng = makeRng(30307);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = '#ccb38c';
    colX.fillRect(0, 0, size, size);
    hgtX.fillStyle = '#929292';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#e0e0e0';
    rghX.fillRect(0, 0, size, size);

    for (var i = 0; i < 80; i++) {
      var x = rng() * size, y = rng() * size, rad = 24 + rng() * 58;
      var g = colX.createRadialGradient(x, y, 2, x, y, rad);
      g.addColorStop(0, rng() < 0.5 ? 'rgba(150, 125, 89, 0.18)' : 'rgba(230, 210, 178, 0.22)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      colX.fillStyle = g;
      colX.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    // 石工の平行ノミ跡ストローク（一括パス描画）
    colX.strokeStyle = 'rgba(150, 125, 89, 0.34)';
    colX.lineWidth = 2.0;
    hgtX.strokeStyle = 'rgb(112, 112, 112)';
    hgtX.lineWidth = 2.2;
    colX.beginPath(); hgtX.beginPath();
    var chiselSegs = [];
    for (var c = -size; c < size * 1.5; c += 10) {
      for (var seg = 0; seg < 7; seg++) {
        var t0 = (seg / 7) * size + (rng() - 0.5) * 8;
        var len = 34 + rng() * 24;
        var x0 = c + t0 * 0.55, y0 = t0;
        var x1 = x0 + len * 0.55, y1 = y0 + len;
        chiselSegs.push(x0, y0, x1, y1);
        colX.moveTo(x0, y0); colX.lineTo(x1, y1);
        hgtX.moveTo(x0, y0); hgtX.lineTo(x1, y1);
      }
    }
    colX.stroke(); hgtX.stroke();

    colX.strokeStyle = 'rgba(230, 210, 178, 0.30)';
    colX.lineWidth = 1.4;
    hgtX.strokeStyle = 'rgb(176, 176, 176)';
    hgtX.lineWidth = 1.5;
    colX.beginPath(); hgtX.beginPath();
    for (var cs = 0; cs < chiselSegs.length; cs += 4) {
      colX.moveTo(chiselSegs[cs] + 2, chiselSegs[cs + 1]);
      colX.lineTo(chiselSegs[cs + 2] + 2, chiselSegs[cs + 3]);
      hgtX.moveTo(chiselSegs[cs] + 2, chiselSegs[cs + 1]);
      hgtX.lineTo(chiselSegs[cs + 2] + 2, chiselSegs[cs + 3]);
    }
    colX.stroke(); hgtX.stroke();

    drawBatchedSpeckles(rng, size, 1100, colX, null, null, [
      { col: '#967d59', minR: 1.0, spanR: 1.7 },
      { col: '#c4aa82', minR: 1.0, spanR: 1.7 },
      { col: '#e6d2b2', minR: 1.0, spanR: 1.6 }
    ]);

    colX.strokeStyle = 'rgba(230, 210, 178, 0.62)';
    colX.lineWidth = 18;
    colX.strokeRect(14, 14, size - 28, size - 28);
    hgtX.strokeStyle = 'rgb(182, 182, 182)';
    hgtX.lineWidth = 14;
    hgtX.strokeRect(14, 14, size - 28, size - 28);

    var nrmC = heightToNormalCanvas(hgtC, 1.55);
    return {
      map: toTexture(colC, 1, 1, maxAniso, true),
      normalMap: toTexture(nrmC, 1, 1, maxAniso, false),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso, false)
    };
  }

  // 6. 道路縁石・野面積み石垣・石造建築用 (512x512): テラコッタ砂岩と古石積み＋深い暗目地 #251f1a＋雨垂れ苔 #29331e
  function generateStoneMasonryMaps(maxAniso, palette, mortarHex, seed) {
    var size = 512;
    var rng = makeRng(seed || 50501);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = mortarHex || '#251f1a';
    colX.fillRect(0, 0, size, size);
    hgtX.fillStyle = '#242424';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#f2f2f2';
    rghX.fillRect(0, 0, size, size);

    var rows = 4, cols = 3, pad = 7;
    var cellH = size / rows, cellW = size / cols;

    for (var r = 0; r < rows; r++) {
      var offset = (r % 2) * (cellW * 0.48);
      for (var c = -1; c <= cols; c++) {
        var jw = (rng() - 0.5) * 10;
        var bx = c * cellW + offset + pad + jw * 0.3;
        var by = r * cellH + pad;
        var bw = cellW - pad * 2;
        var bh = cellH - pad * 2;

        colX.fillStyle = palette[((r * 5 + c + 9) >>> 0) % palette.length];
        colX.fillRect(bx, by, bw, bh);

        var blockH = 175 + Math.floor(rng() * 45);
        hgtX.fillStyle = 'rgb(' + blockH + ',' + blockH + ',' + blockH + ')';
        hgtX.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
        hgtX.strokeStyle = '#909090';
        hgtX.lineWidth = 4;
        hgtX.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);

        rghX.fillStyle = '#c8c8c8';
        rghX.fillRect(bx, by, bw, bh);
      }
    }

    drawBatchedSpeckles(rng, size, 900, colX, hgtX, null, [
      { col: 'rgba(28, 18, 12, 0.24)', hgt: 'rgba(110,110,110,0.45)', minR: 2.0, spanR: 1.5 },
      { col: 'rgba(218, 188, 158, 0.16)', hgt: 'rgba(235,235,235,0.4)', minR: 2.0, spanR: 1.5 }
    ]);

    var mossG = colX.createLinearGradient(0, size * 0.66, 0, size);
    mossG.addColorStop(0, 'rgba(41, 51, 30, 0.0)');
    mossG.addColorStop(1, 'rgba(41, 51, 30, 0.68)');
    colX.fillStyle = mossG;
    colX.fillRect(0, size * 0.66, size, size * 0.34);

    var nrmC = heightToNormalCanvas(hgtC, 2.3);
    return {
      map: toTexture(colC, 1, 1, maxAniso, true),
      normalMap: toTexture(nrmC, 1, 1, maxAniso, false),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso, false)
    };
  }

  // 7. コテージのクリーム漆喰壁とテラコッタ屋根瓦 (512x512)
  function generateStuccoMaps(maxAniso) {
    var size = 512;
    var rng = makeRng(51801);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = '#dfd0b8';
    colX.fillRect(0, 0, size, size);
    hgtX.fillStyle = '#868686';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#e6e6e6';
    rghX.fillRect(0, 0, size, size);

    for (var i = 0; i < 180; i++) {
      var x = rng() * size, y = rng() * size, r = 18 + rng() * 46;
      var g = colX.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, rng() < 0.5 ? 'rgba(168, 146, 118, 0.20)' : 'rgba(245, 236, 220, 0.22)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      colX.fillStyle = g;
      colX.fillRect(x - r, y - r, r * 2, r * 2);

      var hg = hgtX.createRadialGradient(x, y, 2, x, y, r * 0.7);
      hg.addColorStop(0, rng() < 0.5 ? 'rgba(108,108,108,0.4)' : 'rgba(162,162,162,0.4)');
      hg.addColorStop(1, 'rgba(134,134,134,0)');
      hgtX.fillStyle = hg;
      hgtX.fillRect(x - r, y - r, r * 2, r * 2);
    }

    var nrmC = heightToNormalCanvas(hgtC, 1.4);
    return {
      map: toTexture(colC, 1, 1, maxAniso, true),
      normalMap: toTexture(nrmC, 1, 1, maxAniso, false),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso, false)
    };
  }

  function generateTerracottaRoofMaps(maxAniso) {
    var size = 512;
    var rng = makeRng(51902);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = '#9e472a';
    colX.fillRect(0, 0, size, size);
    hgtX.fillStyle = '#808080';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#c4c4c4';
    rghX.fillRect(0, 0, size, size);

    var cols = 8, rows = 6;
    var cw = size / cols, rh = size / rows;
    var shades = ['#9e472a', '#b35434', '#873a21', '#a84d2f'];
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var x = c * cw, y = r * rh;
        var g = colX.createLinearGradient(x, y, x + cw, y);
        var baseCol = shades[(r * 3 + c) % shades.length];
        g.addColorStop(0.0, '#592312');
        g.addColorStop(0.25, baseCol);
        g.addColorStop(0.55, '#c96a46');
        g.addColorStop(0.88, baseCol);
        g.addColorStop(1.0, '#4a1c0e');
        colX.fillStyle = g;
        colX.fillRect(x, y, cw, rh - 3);

        colX.fillStyle = '#38150a';
        colX.fillRect(x, y + rh - 4, cw, 4);

        var hg = hgtX.createLinearGradient(x, y, x + cw, y);
        hg.addColorStop(0.0, '#323232');
        hg.addColorStop(0.5, '#dcdcdc');
        hg.addColorStop(1.0, '#323232');
        hgtX.fillStyle = hg;
        hgtX.fillRect(x, y, cw, rh - 3);
        hgtX.fillStyle = '#181818';
        hgtX.fillRect(x, y + rh - 4, cw, 4);
      }
    }

    drawBatchedSpeckles(rng, size, 800, colX, null, null, [
      { col: 'rgba(46, 58, 30, 0.22)', minR: 2.2, spanR: 1.2 },
      { col: 'rgba(240, 185, 145, 0.14)', minR: 2.0, spanR: 1.2 }
    ]);

    var nrmC = heightToNormalCanvas(hgtC, 2.2);
    return {
      map: toTexture(colC, 2, 2, maxAniso, true),
      normalMap: toTexture(nrmC, 2, 2, maxAniso, false),
      roughnessMap: toTexture(rghC, 2, 2, maxAniso, false)
    };
  }

  // 8. 主役荷車の油引き堅木 (512x512): 亜麻仁油で手入れされた深い栗・クルミ材 (#5e3418〜#824b24、導管暗線 #2e1709)
  function generateOiledHardwoodMaps(maxAniso) {
    var size = 512;
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    var baseG = colX.createLinearGradient(0, 0, size, 0);
    baseG.addColorStop(0.0, '#5e3418');
    baseG.addColorStop(0.35, '#7c4722');
    baseG.addColorStop(0.68, '#693a1b');
    baseG.addColorStop(1.0, '#824b24');
    colX.fillStyle = baseG;
    colX.fillRect(0, 0, size, size);

    hgtX.fillStyle = '#8c8c8c';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#9c9c9c';
    rghX.fillRect(0, 0, size, size);

    for (var pass = 0; pass < 2; pass++) {
      var isPore = (pass === 0);
      colX.strokeStyle = isPore ? 'rgba(46, 23, 9, 0.55)' : 'rgba(152, 92, 48, 0.28)';
      colX.lineWidth = isPore ? 1.8 : 2.2;
      hgtX.strokeStyle = isPore ? 'rgb(54,54,54)' : 'rgb(154,154,154)';
      hgtX.lineWidth = 1.8;
      rghX.strokeStyle = isPore ? 'rgb(195,195,195)' : 'rgb(122,122,122)';
      rghX.lineWidth = 1.8;

      colX.beginPath(); hgtX.beginPath(); rghX.beginPath();
      for (var i = 0; i < 200; i++) {
        if ((i % 3 === 0) !== isPore) continue;
        var x = (i / 200) * size;
        for (var y = 0; y <= size; y += 24) {
          var wave = Math.sin(y * 0.022 + i * 0.19) * 5.5 + Math.sin(y * 0.07 + i) * 1.6;
          if (y === 0) {
            colX.moveTo(x + wave, y); hgtX.moveTo(x + wave, y); rghX.moveTo(x + wave, y);
          } else {
            colX.lineTo(x + wave, y); hgtX.lineTo(x + wave, y); rghX.lineTo(x + wave, y);
          }
        }
      }
      colX.stroke(); hgtX.stroke(); rghX.stroke();
    }

    var endTop = colX.createLinearGradient(0, 0, 0, 42);
    endTop.addColorStop(0, 'rgba(34, 16, 6, 0.45)');
    endTop.addColorStop(1, 'rgba(34, 16, 6, 0.0)');
    colX.fillStyle = endTop;
    colX.fillRect(0, 0, size, 42);

    var endBot = colX.createLinearGradient(0, size - 42, 0, size);
    endBot.addColorStop(0, 'rgba(34, 16, 6, 0.0)');
    endBot.addColorStop(1, 'rgba(34, 16, 6, 0.45)');
    colX.fillStyle = endBot;
    colX.fillRect(0, size - 42, size, 42);

    var nrmC = heightToNormalCanvas(hgtC, 1.65);
    return {
      map: toTexture(colC, 1, 1, maxAniso, true),
      normalMap: toTexture(nrmC, 1, 1, maxAniso, false),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso, false)
    };
  }

  // 9. 風化した木柵・古石台 (512x512): 銀茶色に乾いた杉・オーク割材 (#5e5042〜#756452) ＋ 乾いた木目割れ ＋ 接地側25%苔湿気
  function generateWeatheredFenceWoodMaps(maxAniso) {
    var size = 512;
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = '#685848';
    colX.fillRect(0, 0, size, size);
    hgtX.fillStyle = '#828282';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#eeeeee';
    rghX.fillRect(0, 0, size, size);

    var woodPasses = [
      { col: '#2d251e', hgt: 'rgb(28,28,28)', lw: 2.8, mod: 7, rem: 0 },
      { col: '#5e5042', hgt: 'rgb(104,104,104)', lw: 2.0, mod: 2, rem: 0 },
      { col: '#756452', hgt: 'rgb(158,158,158)', lw: 2.0, mod: 2, rem: 1 }
    ];
    for (var p = 0; p < woodPasses.length; p++) {
      var wp = woodPasses[p];
      colX.strokeStyle = wp.col; colX.lineWidth = wp.lw;
      hgtX.strokeStyle = wp.hgt; hgtX.lineWidth = wp.lw;
      colX.beginPath(); hgtX.beginPath();
      for (var i = 0; i < 160; i++) {
        if (p > 0 && i % 7 === 0) continue;
        if (i % wp.mod !== wp.rem) continue;
        var x = (i / 160) * size;
        for (var y = 0; y <= size; y += 24) {
          var wv = Math.sin(y * 0.02 + i * 0.4) * 4.2;
          if (y === 0) {
            colX.moveTo(x + wv, y); hgtX.moveTo(x + wv, y);
          } else {
            colX.lineTo(x + wv, y); hgtX.lineTo(x + wv, y);
          }
        }
      }
      colX.stroke(); hgtX.stroke();
    }

    var dampTop = Math.floor(size * 0.72);
    var dampG = colX.createLinearGradient(0, dampTop, 0, size);
    dampG.addColorStop(0.0, 'rgba(39, 43, 30, 0.0)');
    dampG.addColorStop(0.5, 'rgba(39, 48, 28, 0.58)');
    dampG.addColorStop(1.0, 'rgba(28, 34, 20, 0.88)');
    colX.fillStyle = dampG;
    colX.fillRect(0, dampTop, size, size - dampTop);

    var nrmC = heightToNormalCanvas(hgtC, 2.2);
    return {
      map: toTexture(colC, 1, 1, maxAniso, true),
      normalMap: toTexture(nrmC, 1, 1, maxAniso, false),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso, false)
    };
  }

  // 10. 樹木の樹皮 (512x512): 板継ぎ目なし・縦に深く裂けた濃褐色樹皮 (#1e1610 / #4f3d2d) ＋ 日陰側地衣類 (#3c4a30)
  function generateTreeBarkMaps(maxAniso) {
    var size = 512;
    var rng = makeRng(60911);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = '#3b2d21';
    colX.fillRect(0, 0, size, size);
    hgtX.fillStyle = '#888888';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#f2f2f2';
    rghX.fillRect(0, 0, size, size);

    var barkPasses = [
      { col: '#1e1610', hgt: 'rgb(22, 22, 22)', lw: 4.5, rem: 0 },
      { col: '#4f3d2d', hgt: 'rgb(196, 196, 196)', lw: 5.5, rem: 1 },
      { col: '#5c4836', hgt: 'rgb(168, 168, 168)', lw: 5.0, rem: 2 }
    ];
    for (var bp = 0; bp < 3; bp++) {
      var bPass = barkPasses[bp];
      colX.strokeStyle = bPass.col; colX.lineWidth = bPass.lw;
      hgtX.strokeStyle = bPass.hgt; hgtX.lineWidth = bPass.lw;
      colX.beginPath(); hgtX.beginPath();
      for (var i = bp; i < 140; i += 3) {
        var x = (i / 140) * size + (rng() - 0.5) * 6;
        for (var y = 0; y <= size; y += 20) {
          var jx = x + Math.sin(y * 0.035 + i * 0.7) * 7.5 + Math.cos(y * 0.09 - i) * 3.0;
          if (y === 0) {
            colX.moveTo(jx, y); hgtX.moveTo(jx, y);
          } else {
            colX.lineTo(jx, y); hgtX.lineTo(jx, y);
          }
        }
      }
      colX.stroke(); hgtX.stroke();
    }

    for (var m = 0; m < 48; m++) {
      var mx = rng() * size * 0.55;
      var my = rng() * size;
      var mr = 10 + rng() * 24;
      var mg = colX.createRadialGradient(mx, my, 2, mx, my, mr);
      mg.addColorStop(0, 'rgba(60, 74, 48, 0.72)');
      mg.addColorStop(1, 'rgba(60, 74, 48, 0.0)');
      colX.fillStyle = mg;
      colX.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
    }

    var nrmC = heightToNormalCanvas(hgtC, 2.8);
    return {
      map: toTexture(colC, 2, 3, maxAniso, true),
      normalMap: toTexture(nrmC, 2, 3, maxAniso, false),
      roughnessMap: toTexture(rghC, 2, 3, maxAniso, false)
    };
  }

  // 11. 荷車の厚手帆布幌 (1024x1024): 深紅テラコッタ(#9c2c1f) × 生成り亜麻(#d9c8ab) × 深緑縁取り(#284230) ＋ 太陽光透過マップ
  function generateCanopyCanvasMaps(maxAniso) {
    var size = 1024;
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');
    var emiC = makeCanvas(size, size), emiX = emiC.getContext('2d');

    var stripeCount = 8;
    var sw = size / stripeCount;
    for (var s = 0; s < stripeCount; s++) {
      colX.fillStyle = (s % 2 === 0) ? '#9c2c1f' : '#d9c8ab';
      colX.fillRect(s * sw, 0, sw + 1, size);
      colX.fillStyle = '#284230';
      colX.fillRect(s * sw, 0, 5, size);
    }

    colX.fillStyle = '#284230';
    colX.fillRect(0, 0, size, 44);
    colX.fillRect(0, size - 48, size, 48);
    colX.fillStyle = '#b89448';
    colX.fillRect(0, 42, size, 5);
    colX.fillRect(0, size - 51, size, 5);

    var ribPositions = [0, size / 3, (size * 2) / 3, size];
    for (var r = 0; r < ribPositions.length; r++) {
      var ry = ribPositions[r];
      var aoG = colX.createLinearGradient(0, ry - 42, 0, ry + 42);
      aoG.addColorStop(0.0, 'rgba(20, 10, 6, 0.0)');
      aoG.addColorStop(0.5, 'rgba(20, 10, 6, 0.28)');
      aoG.addColorStop(1.0, 'rgba(20, 10, 6, 0.0)');
      colX.fillStyle = aoG;
      colX.fillRect(0, ry - 42, size, 84);
    }

    hgtX.fillStyle = '#808080';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#eaeaea';
    rghX.fillRect(0, 0, size, size);

    colX.fillStyle = 'rgba(255, 248, 236, 0.06)';
    hgtX.fillStyle = 'rgb(172, 172, 172)';
    colX.beginPath(); hgtX.beginPath();
    for (var i = 0; i < size; i += 8) {
      colX.rect(i, 0, 3, size);
      hgtX.rect(i, 0, 3, size);
    }
    colX.fill(); hgtX.fill();

    colX.fillStyle = 'rgba(24, 12, 6, 0.07)';
    hgtX.fillStyle = 'rgb(148, 148, 148)';
    colX.beginPath(); hgtX.beginPath();
    for (var j = 0; j < size; j += 8) {
      colX.rect(0, j, size, 3);
      hgtX.rect(0, j, size, 3);
    }
    colX.fill(); hgtX.fill();

    emiX.fillStyle = '#000000';
    emiX.fillRect(0, 0, size, size);
    var sunTransG = emiX.createRadialGradient(size * 0.42, size * 0.5, 30, size * 0.46, size * 0.5, size * 0.44);
    sunTransG.addColorStop(0.0, '#ffd7a8');
    sunTransG.addColorStop(0.55, '#a85a2a');
    sunTransG.addColorStop(1.0, '#000000');
    emiX.fillStyle = sunTransG;
    emiX.fillRect(0, 0, size, size);
    emiX.fillStyle = 'rgba(0, 0, 0, 0.75)';
    for (var rb = 0; rb < ribPositions.length; rb++) {
      emiX.fillRect(0, ribPositions[rb] - 16, size, 32);
    }

    var nrmC = heightToNormalCanvas(hgtC, 1.9);
    return {
      map: toTexture(colC, 1, 1, maxAniso, true),
      normalMap: toTexture(nrmC, 1, 1, maxAniso, false),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso, false),
      emissiveMap: toTexture(emiC, 1, 1, maxAniso, true)
    };
  }

  // 12. ガーランド三角旗の織り亜麻布 (512x512) ＆ 撚り麻ロープ (512x512)
  function generateNeutralBuntingMaps(maxAniso) {
    var size = 512;
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = '#f2eadc';
    colX.fillRect(0, 0, size, size);
    hgtX.fillStyle = '#808080';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#e6e6e6';
    rghX.fillRect(0, 0, size, size);

    colX.fillStyle = 'rgba(255,255,255,0.12)';
    hgtX.fillStyle = 'rgb(168,168,168)';
    colX.beginPath(); hgtX.beginPath();
    for (var i = 0; i < size; i += 6) {
      colX.rect(i, 0, 2, size);
      hgtX.rect(i, 0, 2, size);
    }
    colX.fill(); hgtX.fill();

    colX.fillStyle = 'rgba(35,24,14,0.09)';
    hgtX.fillStyle = 'rgb(144,144,144)';
    colX.beginPath(); hgtX.beginPath();
    for (var j = 0; j < size; j += 6) {
      colX.rect(0, j, size, 2);
      hgtX.rect(0, j, size, 2);
    }
    colX.fill(); hgtX.fill();

    var nrmC = heightToNormalCanvas(hgtC, 1.7);
    return {
      map: toTexture(colC, 1, 1, maxAniso, true),
      normalMap: toTexture(nrmC, 1, 1, maxAniso, false),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso, false)
    };
  }

  function generateHempRopeMaps(maxAniso) {
    var size = 512;
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = '#7d6546';
    colX.fillRect(0, 0, size, size);
    hgtX.fillStyle = '#808080';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#eeeeee';
    rghX.fillRect(0, 0, size, size);

    for (var s = -size; s < size * 2; s += 24) {
      colX.strokeStyle = '#453522'; colX.lineWidth = 7;
      colX.beginPath(); colX.moveTo(s, 0); colX.lineTo(s + size * 0.6, size); colX.stroke();

      colX.strokeStyle = '#a68b65'; colX.lineWidth = 6;
      colX.beginPath(); colX.moveTo(s + 10, 0); colX.lineTo(s + 10 + size * 0.6, size); colX.stroke();

      hgtX.strokeStyle = '#282828'; hgtX.lineWidth = 8;
      hgtX.beginPath(); hgtX.moveTo(s, 0); hgtX.lineTo(s + size * 0.6, size); hgtX.stroke();

      hgtX.strokeStyle = '#dcdcdc'; hgtX.lineWidth = 8;
      hgtX.beginPath(); hgtX.moveTo(s + 11, 0); hgtX.lineTo(s + 11 + size * 0.6, size); hgtX.stroke();
    }

    var nrmC = heightToNormalCanvas(hgtC, 2.2);
    return {
      map: toTexture(colC, 12, 1, maxAniso, true),
      normalMap: toTexture(nrmC, 12, 1, maxAniso, false),
      roughnessMap: toTexture(rghC, 12, 1, maxAniso, false)
    };
  }

  // 13. 槌目黒鍛鉄 (#22262a〜#383e44) と 磨きアンティーク真鍮 (#a87c34〜#d4a857) (512x512)
  function generateWroughtIronMaps(maxAniso) {
    var size = 512;
    var rng = makeRng(80801);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = '#2b3036';
    colX.fillRect(0, 0, size, size);
    hgtX.fillStyle = '#989898';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#b4b4b4';
    rghX.fillRect(0, 0, size, size);

    for (var i = 0; i < 280; i++) {
      var x = rng() * size, y = rng() * size, r = 9 + rng() * 18;
      var cg = colX.createRadialGradient(x, y, 1, x, y, r);
      cg.addColorStop(0.0, '#121417');
      cg.addColorStop(0.65, '#262b30');
      cg.addColorStop(0.92, '#3d444b');
      cg.addColorStop(1.0, 'rgba(43, 48, 54, 0)');
      colX.fillStyle = cg;
      colX.fillRect(x - r, y - r, r * 2, r * 2);

      var hg = hgtX.createRadialGradient(x, y, 1, x, y, r);
      hg.addColorStop(0.0, 'rgba(64, 64, 64, 0.75)');
      hg.addColorStop(0.85, 'rgba(182, 182, 182, 0.5)');
      hg.addColorStop(1.0, 'rgba(152, 152, 152, 0)');
      hgtX.fillStyle = hg;
      hgtX.fillRect(x - r, y - r, r * 2, r * 2);

      var rg = rghX.createRadialGradient(x, y, 1, x, y, r);
      rg.addColorStop(0.0, 'rgba(210, 210, 210, 0.6)');
      rg.addColorStop(0.85, 'rgba(128, 128, 128, 0.6)');
      rg.addColorStop(1.0, 'rgba(180, 180, 180, 0)');
      rghX.fillStyle = rg;
      rghX.fillRect(x - r, y - r, r * 2, r * 2);
    }

    var nrmC = heightToNormalCanvas(hgtC, 1.45);
    return {
      map: toTexture(colC, 1, 1, maxAniso, true),
      normalMap: toTexture(nrmC, 1, 1, maxAniso, false),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso, false)
    };
  }

  function generatePolishedBrassMaps(maxAniso) {
    var size = 512;
    var rng = makeRng(80809);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    var grad = colX.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0.0, '#a87c34');
    grad.addColorStop(0.48, '#d4a857');
    grad.addColorStop(1.0, '#966c2a');
    colX.fillStyle = grad;
    colX.fillRect(0, 0, size, size);

    hgtX.fillStyle = '#888888';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#969696';
    rghX.fillRect(0, 0, size, size);

    for (var pass = 0; pass < 2; pass++) {
      var bright = (pass === 0);
      colX.strokeStyle = bright ? 'rgba(238, 204, 132, 0.20)' : 'rgba(61, 53, 34, 0.24)';
      colX.lineWidth = 1.5;
      hgtX.strokeStyle = bright ? 'rgb(152,152,152)' : 'rgb(108,108,108)';
      hgtX.lineWidth = 1.5;
      colX.beginPath(); hgtX.beginPath();
      for (var i = 0; i < 280; i++) {
        var y = rng() * size;
        var dy = (rng() - 0.5) * 4;
        colX.moveTo(0, y); colX.lineTo(size, y + dy);
        hgtX.moveTo(0, y); hgtX.lineTo(size, y + dy);
      }
      colX.stroke(); hgtX.stroke();
    }

    var nrmC = heightToNormalCanvas(hgtC, 1.0);
    return {
      map: toTexture(colC, 1, 1, maxAniso, true),
      normalMap: toTexture(nrmC, 1, 1, maxAniso, false),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso, false)
    };
  }

  // 14. 芝生大地 (1024x1024, repeat 4x7): 大域濃淡（日向若草 #4e7d2c・木陰深緑 #1e3b16・クローバー群落・赤土パッチ）
  function generateGrassTurfMaps(maxAniso) {
    var size = 1024;
    var rng = makeRng(10105);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = '#366022';
    colX.fillRect(0, 0, size, size);
    hgtX.fillStyle = '#727272';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#e0e0e0';
    rghX.fillRect(0, 0, size, size);

    for (var i = 0; i < 95; i++) {
      var px = rng() * size, py = rng() * size, rad = 85 + rng() * 195;
      var g = colX.createRadialGradient(px, py, 8, px, py, rad);
      var kind = rng();
      if (kind < 0.38) {
        g.addColorStop(0, 'rgba(30, 59, 22, 0.62)');
      } else if (kind < 0.84) {
        g.addColorStop(0, 'rgba(78, 125, 44, 0.52)');
      } else {
        g.addColorStop(0, 'rgba(84, 58, 36, 0.44)');
      }
      g.addColorStop(1, 'rgba(54, 96, 34, 0)');
      colX.fillStyle = g;
      colX.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }

    // 草葉ストローク（3色バケット一括パス描画で高速化）
    var bladeBuckets = [
      { col: '#1e3b16', hgt: '#585858' },
      { col: '#3b6b25', hgt: '#969696' },
      { col: '#5a8f34', hgt: '#dadada' }
    ];
    for (var bb = 0; bb < 3; bb++) {
      colX.strokeStyle = bladeBuckets[bb].col; colX.lineWidth = 2.2;
      hgtX.strokeStyle = bladeBuckets[bb].hgt; hgtX.lineWidth = 2.0;
      colX.beginPath(); hgtX.beginPath();
      for (var b = 0; b < 2400; b++) {
        var x = rng() * size, y = rng() * size;
        var len = 8 + rng() * 16;
        var ang = -Math.PI * 0.5 + (rng() - 0.5) * 0.95;
        var x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
        colX.moveTo(x, y); colX.lineTo(x2, y2);
        hgtX.moveTo(x, y); hgtX.lineTo(x2, y2);
      }
      colX.stroke(); hgtX.stroke();
    }

    var nrmC = heightToNormalCanvas(hgtC, 1.9);

    // 立体草束420株用 (512x512 葉脈テクスチャ)
    var bSize = 1024;
    var bladeC = makeCanvas(bSize, bSize), bladeX = bladeC.getContext('2d');
    var bladeH = makeCanvas(bSize, bSize), bladeHX = bladeH.getContext('2d');
    var bladeR = makeCanvas(bSize, bSize), bladeRX = bladeR.getContext('2d');
    bladeX.fillStyle = '#a8c67e';
    bladeX.fillRect(0, 0, bSize, bSize);
    bladeHX.fillStyle = '#808080';
    bladeHX.fillRect(0, 0, bSize, bSize);
    bladeRX.fillStyle = '#dcdcdc';
    bladeRX.fillRect(0, 0, bSize, bSize);
    for (var v = 0; v < bSize; v += 16) {
      bladeX.fillStyle = 'rgba(64, 92, 38, 0.35)';
      bladeX.fillRect(v, 0, 5, bSize);
      bladeX.fillStyle = 'rgba(214, 236, 168, 0.35)';
      bladeX.fillRect(v + 6, 0, 4, bSize);
      bladeHX.fillStyle = '#c8c8c8';
      bladeHX.fillRect(v + 5, 0, 6, bSize);
      bladeHX.fillStyle = '#484848';
      bladeHX.fillRect(v, 0, 4, bSize);
    }
    var baseFade = bladeX.createLinearGradient(0, bSize * 0.55, 0, bSize);
    baseFade.addColorStop(0, 'rgba(32, 48, 18, 0.0)');
    baseFade.addColorStop(1, 'rgba(26, 38, 14, 0.55)');
    bladeX.fillStyle = baseFade;
    bladeX.fillRect(0, bSize * 0.55, bSize, bSize * 0.45);
    var bladeNrm = heightToNormalCanvas(bladeH, 1.6);

    return {
      map: toTexture(colC, 4, 7, maxAniso, true),
      normalMap: toTexture(nrmC, 4, 7, maxAniso, false),
      roughnessMap: toTexture(rghC, 4, 7, maxAniso, false),
      bladeMap: toTexture(bladeC, 1, 1, maxAniso, true),
      bladeNormal: toTexture(bladeNrm, 1, 1, maxAniso, false),
      bladeRough: toTexture(bladeR, 1, 1, maxAniso, false)
    };
  }

  // 15. 樹木葉群クラウン＆植物葉＋多弁花弁テクスチャ (512x512)
  function generateFoliageLeafMaps(maxAniso) {
    var size = 512;
    var rng = makeRng(11115);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = '#7ba35a';
    colX.fillRect(0, 0, size, size);
    hgtX.fillStyle = '#686868';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#c8c8c8';
    rghX.fillRect(0, 0, size, size);

    var tones = ['#355220', '#466b2d', '#679146', '#8cb565', '#a6cc7a'];
    for (var tIdx = 0; tIdx < tones.length; tIdx++) {
      var hv = 65 + tIdx * 42;
      colX.fillStyle = tones[tIdx];
      hgtX.fillStyle = 'rgb(' + hv + ',' + hv + ',' + hv + ')';
      colX.beginPath(); hgtX.beginPath();
      for (var i = 0; i < 240; i++) {
        var x = rng() * size, y = rng() * size;
        var rx = 7 + rng() * 13, ry = 4 + rng() * 9;
        var ang = rng() * Math.PI;
        colX.moveTo(x + Math.cos(ang) * rx, y + Math.sin(ang) * rx);
        colX.ellipse(x, y, rx, ry, ang, 0, Math.PI * 2);
        hgtX.moveTo(x + Math.cos(ang) * rx * 0.9, y + Math.sin(ang) * rx * 0.9);
        hgtX.ellipse(x, y, rx * 0.9, ry * 0.9, ang, 0, Math.PI * 2);
      }
      colX.fill(); hgtX.fill();
    }

    var nrmC = heightToNormalCanvas(hgtC, 2.1);
    return {
      map: toTexture(colC, 1, 1, maxAniso, true),
      normalMap: toTexture(nrmC, 1, 1, maxAniso, false),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso, false)
    };
  }

  function generateVelvetPetalMaps(maxAniso) {
    var size = 512;
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    var g = colX.createLinearGradient(0, 0, 0, size);
    g.addColorStop(0.0, '#ffffff');
    g.addColorStop(0.75, '#f6f0e6');
    g.addColorStop(1.0, '#dfd4c3');
    colX.fillStyle = g;
    colX.fillRect(0, 0, size, size);

    hgtX.fillStyle = '#808080';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#b4b4b4';
    rghX.fillRect(0, 0, size, size);

    colX.strokeStyle = 'rgba(180, 165, 148, 0.22)';
    colX.lineWidth = 2;
    colX.beginPath();
    for (var i = 0; i < size; i += 12) {
      colX.moveTo(i, 0);
      colX.quadraticCurveTo(size * 0.5 + (i - size * 0.5) * 0.65, size * 0.5, size * 0.5 + (i - size * 0.5) * 0.35, size);
    }
    colX.stroke();

    for (var pass = 0; pass < 2; pass++) {
      hgtX.strokeStyle = (pass === 0) ? '#b6b6b6' : '#626262';
      hgtX.lineWidth = 2.5;
      hgtX.beginPath();
      for (var j = pass * 12; j < size; j += 24) {
        hgtX.moveTo(j, 0);
        hgtX.quadraticCurveTo(size * 0.5 + (j - size * 0.5) * 0.65, size * 0.5, size * 0.5 + (j - size * 0.5) * 0.35, size);
      }
      hgtX.stroke();
    }

    var nrmC = heightToNormalCanvas(hgtC, 1.25);
    return {
      map: toTexture(colC, 1, 1, maxAniso, true),
      normalMap: toTexture(nrmC, 1, 1, maxAniso, false),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso, false)
    };
  }

  // 16. 水面・虫の甲殻・街灯ガラス (512x512, MeshPhysicalMaterial 用)
  function generateWaterRippleMaps(maxAniso) {
    var size = 512;
    var rng = makeRng(90903);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    var radG = colX.createRadialGradient(size * 0.5, size * 0.5, 16, size * 0.5, size * 0.5, size * 0.5);
    radG.addColorStop(0.0, '#1e7ba6');
    radG.addColorStop(0.65, '#3aa6cf');
    radG.addColorStop(1.0, '#8ad8f0');
    colX.fillStyle = radG;
    colX.fillRect(0, 0, size, size);

    hgtX.fillStyle = '#808080';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#141414';
    rghX.fillRect(0, 0, size, size);

    for (var r = 24; r < 245; r += 28) {
      colX.strokeStyle = 'rgba(220, 248, 255, 0.36)'; colX.lineWidth = 3.2;
      colX.beginPath(); colX.arc(size * 0.5, size * 0.5, r, 0, Math.PI * 2); colX.stroke();

      hgtX.strokeStyle = 'rgb(200, 200, 200)'; hgtX.lineWidth = 5;
      hgtX.beginPath(); hgtX.arc(size * 0.5, size * 0.5, r, 0, Math.PI * 2); hgtX.stroke();
    }

    colX.strokeStyle = 'rgba(255, 255, 255, 0.24)'; colX.lineWidth = 2;
    hgtX.strokeStyle = 'rgba(185, 185, 185, 0.65)'; hgtX.lineWidth = 3;
    colX.beginPath(); hgtX.beginPath();
    for (var c = 0; c < 40; c++) {
      var cx = 60 + rng() * (size - 120), cy = 60 + rng() * (size - 120), cr = 12 + rng() * 32;
      colX.moveTo(cx + cr, cy); colX.arc(cx, cy, cr, 0, Math.PI * 2);
      hgtX.moveTo(cx + cr, cy); hgtX.arc(cx, cy, cr, 0, Math.PI * 2);
    }
    colX.stroke(); hgtX.stroke();

    var nrmC = heightToNormalCanvas(hgtC, 1.5);
    return {
      map: toTexture(colC, 1, 1, maxAniso, true),
      normalMap: toTexture(nrmC, 1, 1, maxAniso, false),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso, false)
    };
  }

  function generateBugShellMaps(species, maxAniso) {
    var size = 512;
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    hgtX.fillStyle = '#888888';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#242424';
    rghX.fillRect(0, 0, size, size);

    if (species === 'LADYBUG') {
      colX.fillStyle = '#c9261c';
      colX.fillRect(0, 0, size, size);
      colX.fillStyle = '#18141a';
      colX.fillRect(size * 0.485, 0, size * 0.03, size);
      hgtX.fillStyle = '#484848';
      hgtX.fillRect(size * 0.485, 0, size * 0.03, size);
      var spots = [
        [0.28, 0.28, 0.085], [0.72, 0.28, 0.085],
        [0.22, 0.54, 0.095], [0.78, 0.54, 0.095],
        [0.32, 0.78, 0.075], [0.68, 0.78, 0.075]
      ];
      for (var i = 0; i < spots.length; i++) {
        colX.beginPath();
        colX.arc(spots[i][0] * size, spots[i][1] * size, spots[i][2] * size, 0, Math.PI * 2);
        colX.fill();
        hgtX.fillStyle = '#6e6e6e';
        hgtX.beginPath();
        hgtX.arc(spots[i][0] * size, spots[i][1] * size, spots[i][2] * size, 0, Math.PI * 2);
        hgtX.fill();
      }
    } else {
      colX.fillStyle = '#4a6b8f';
      colX.fillRect(0, 0, size, size);
      for (var seg = 1; seg <= 6; seg++) {
        var sy = (seg / 7) * size;
        colX.fillStyle = '#293e57';
        colX.fillRect(0, sy - 5, size, 10);
        colX.fillStyle = '#7ea3cc';
        colX.fillRect(0, sy + 5, size, 5);

        hgtX.fillStyle = '#363636';
        hgtX.fillRect(0, sy - 5, size, 10);
        hgtX.fillStyle = '#d0d0d0';
        hgtX.fillRect(0, sy + 5, size, 6);
      }
    }

    var nrmC = heightToNormalCanvas(hgtC, 1.35);
    return {
      map: toTexture(colC, 1, 1, maxAniso, true),
      normalMap: toTexture(nrmC, 1, 1, maxAniso, false),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso, false)
    };
  }

  function generateLanternGlassMaps(maxAniso) {
    var size = 512;
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var litC = makeCanvas(size, size), litX = litC.getContext('2d');
    var hgtC = makeCanvas(size, size), hgtX = hgtC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    var ug = colX.createLinearGradient(0, 0, 0, size);
    ug.addColorStop(0.0, '#dce8ee');
    ug.addColorStop(0.5, '#eef5f7');
    ug.addColorStop(1.0, '#c8d6dc');
    colX.fillStyle = ug;
    colX.fillRect(0, 0, size, size);

    var lg = litX.createLinearGradient(0, 0, 0, size);
    lg.addColorStop(0.0, '#ffe8a3');
    lg.addColorStop(0.5, '#ffc65c');
    lg.addColorStop(1.0, '#e38c2b');
    litX.fillStyle = lg;
    litX.fillRect(0, 0, size, size);

    hgtX.fillStyle = '#808080';
    hgtX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#181818';
    rghX.fillRect(0, 0, size, size);

    for (var x = 0; x < size; x += Math.floor(size / 6)) {
      colX.fillStyle = 'rgba(255,255,255,0.28)';
      colX.fillRect(x, 0, 6, size);
      litX.fillStyle = 'rgba(255,250,224,0.34)';
      litX.fillRect(x, 0, 6, size);
      hgtX.fillStyle = '#bcbcbc';
      hgtX.fillRect(x, 0, 6, size);
    }

    var nrmC = heightToNormalCanvas(hgtC, 1.1);
    return {
      unlitMap: toTexture(colC, 1, 1, maxAniso, true),
      litMap: toTexture(litC, 1, 1, maxAniso, true),
      normalMap: toTexture(nrmC, 1, 1, maxAniso, false),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso, false)
    };
  }

  // 17. 二重構造の接地影（Contact AO, 512x512）: 中心コア(0..0.26: #0c0907 95%) ＋ 中間接地帯(0.26..0.58: #2e261f) ＋ ソフト外縁
  function generateContactAOTexture() {
    var size = 512;
    var c = makeCanvas(size, size);
    var x = c.getContext('2d');
    x.fillStyle = '#ffffff';
    x.fillRect(0, 0, size, size);

    var half = size * 0.5;
    var g = x.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0.00, '#161311');
    g.addColorStop(0.26, '#1c1814');
    g.addColorStop(0.58, '#382f27');
    g.addColorStop(0.82, '#9e958b');
    g.addColorStop(0.96, '#f4f2ef');
    g.addColorStop(1.00, '#ffffff');
    x.fillStyle = g;
    x.fillRect(0, 0, size, size);

    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * PMREM 環境マップ（IBL）の明暗較正 (1024x512, sRGBEncoding)
   */
  function createProceduralEnvironment(renderer) {
    var w = 1024, h = 512;
    var c = makeCanvas(w, h);
    var ctx = c.getContext('2d');

    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.00, '#1a4b8c');
    g.addColorStop(0.36, '#5e9fd4');
    g.addColorStop(0.49, '#cbe0d0');
    g.addColorStop(0.54, '#2f3b22');
    g.addColorStop(1.00, '#16120e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    var sunHalo = ctx.createRadialGradient(370, 92, 4, 370, 92, 96);
    sunHalo.addColorStop(0.0, 'rgba(255, 246, 220, 0.55)');
    sunHalo.addColorStop(1.0, 'rgba(255, 246, 220, 0.0)');
    ctx.fillStyle = sunHalo;
    ctx.fillRect(260, 0, 220, 200);

    var sunCore = ctx.createRadialGradient(370, 92, 2, 370, 92, 48);
    sunCore.addColorStop(0.0, 'rgba(255, 252, 238, 1.0)');
    sunCore.addColorStop(0.45, 'rgba(255, 236, 192, 0.85)');
    sunCore.addColorStop(1.0, 'rgba(255, 236, 192, 0.0)');
    ctx.fillStyle = sunCore;
    ctx.fillRect(318, 40, 104, 104);

    var eqTex = new THREE.CanvasTexture(c);
    eqTex.encoding = THREE.sRGBEncoding;
    eqTex.mapping = THREE.EquirectangularReflectionMapping;

    var pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    var envRT = pmrem.fromEquirectangular(eqTex);
    renderer.setRenderTarget(null);
    eqTex.dispose();
    pmrem.dispose();
    return envRT.texture;
  }

  /**
   * 全マテリアル一括構築（Mesh用とInstancedMesh用を完全に分離、全素材 Sobel normalMap + roughnessMap 移行）
   */
  function createMaterialLibrary(renderer) {
    var maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 4);

    var jointEarthMaps = generateJointEarthMaps(maxAniso);
    var sandMaps = generateSandBedMaps(maxAniso);
    var fillerCobbleMaps = generateFillerCobbleMaps(maxAniso);
    var oldStoneMaps = generateWeatheredOldStoneMaps(maxAniso);
    var newStoneMaps = generateNewHoneyStoneMaps(maxAniso);
    var curbBrickMaps = generateStoneMasonryMaps(maxAniso, ['#7d432d', '#8f5339', '#633624', '#854932'], '#251f1a', 50501);
    var dryWallMaps = generateStoneMasonryMaps(maxAniso, ['#6e6153', '#7d6b59', '#594e43', '#7a4c38'], '#251f1a', 50607);
    var archMasonryMaps = generateStoneMasonryMaps(maxAniso, ['#b8a78f', '#c9b89e', '#9e8e78', '#afa089'], '#3b332b', 50713);
    var stuccoMaps = generateStuccoMaps(maxAniso);
    var roofTileMaps = generateTerracottaRoofMaps(maxAniso);
    var oiledWoodMaps = generateOiledHardwoodMaps(maxAniso);
    var fenceWoodMaps = generateWeatheredFenceWoodMaps(maxAniso);
    var treeBarkMaps = generateTreeBarkMaps(maxAniso);
    var canopyMaps = generateCanopyCanvasMaps(maxAniso);
    var buntingMaps = generateNeutralBuntingMaps(maxAniso);
    var ropeMaps = generateHempRopeMaps(maxAniso);
    var ironMaps = generateWroughtIronMaps(maxAniso);
    var brassMaps = generatePolishedBrassMaps(maxAniso);
    var grassMaps = generateGrassTurfMaps(maxAniso);
    var foliageMaps = generateFoliageLeafMaps(maxAniso);
    var petalMaps = generateVelvetPetalMaps(maxAniso);
    var waterMaps = generateWaterRippleMaps(maxAniso);
    var ladybugMaps = generateBugShellMaps('LADYBUG', maxAniso);
    var rolypolyMaps = generateBugShellMaps('ROLYPOLY', maxAniso);
    var glassMaps = generateLanternGlassMaps(maxAniso);
    var contactAOTex = generateContactAOTexture();

    return {
      matJointEarthMesh: new THREE.MeshStandardMaterial({
        name: 'matJointEarthMesh',
        map: jointEarthMaps.map,
        normalMap: jointEarthMaps.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: jointEarthMaps.roughnessMap,
        roughness: 0.95,
        metalness: 0.0,
        envMapIntensity: 0.25
      }),
      matSandRoadbedMesh: new THREE.MeshStandardMaterial({
        name: 'matSandRoadbedMesh',
        map: sandMaps.map,
        normalMap: sandMaps.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: sandMaps.roughnessMap,
        roughness: 0.88,
        metalness: 0.02,
        envMapIntensity: 0.30
      }),
      matFillerCobbleInst: new THREE.MeshStandardMaterial({
        name: 'matFillerCobbleInst',
        color: 0xffffff,
        map: fillerCobbleMaps.map,
        normalMap: fillerCobbleMaps.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: fillerCobbleMaps.roughnessMap,
        roughness: 0.88,
        metalness: 0.02,
        envMapIntensity: 0.42
      }),
      matOldStoneMesh: new THREE.MeshStandardMaterial({
        name: 'matOldStoneMesh',
        map: oldStoneMaps.map,
        normalMap: oldStoneMaps.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: oldStoneMaps.roughnessMap,
        roughness: 0.98,
        metalness: 0.02,
        envMapIntensity: 0.32
      }),
      matNewStoneMesh: new THREE.MeshStandardMaterial({
        name: 'matNewStoneMesh',
        map: newStoneMaps.map,
        normalMap: newStoneMaps.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: newStoneMaps.roughnessMap,
        roughness: 0.68,
        metalness: 0.03,
        envMapIntensity: 0.45
      }),
      matPebbleStoneMesh: new THREE.MeshStandardMaterial({
        name: 'matPebbleStoneMesh',
        map: oldStoneMaps.map,
        normalMap: oldStoneMaps.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: oldStoneMaps.roughnessMap,
        roughness: 0.78,
        metalness: 0.02,
        envMapIntensity: 0.34
      }),
      matRoadsidePebbleInst: new THREE.MeshStandardMaterial({
        name: 'matRoadsidePebbleInst',
        color: 0xffffff,
        map: fillerCobbleMaps.map,
        normalMap: fillerCobbleMaps.normalMap,
        normalScale: new THREE.Vector2(0.70, 0.70),
        roughnessMap: fillerCobbleMaps.roughnessMap,
        roughness: 0.85,
        metalness: 0.02,
        envMapIntensity: 0.34
      }),
      matCurbBrickInst: new THREE.MeshStandardMaterial({
        name: 'matCurbBrickInst',
        color: 0xffffff,
        map: curbBrickMaps.map,
        normalMap: curbBrickMaps.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: curbBrickMaps.roughnessMap,
        roughness: 0.82,
        metalness: 0.02,
        envMapIntensity: 0.35
      }),
      matDryStoneWallInst: new THREE.MeshStandardMaterial({
        name: 'matDryStoneWallInst',
        color: 0xffffff,
        map: dryWallMaps.map,
        normalMap: dryWallMaps.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: dryWallMaps.roughnessMap,
        roughness: 0.84,
        metalness: 0.02,
        envMapIntensity: 0.35
      }),
      matMasonryStoneMesh: new THREE.MeshStandardMaterial({
        name: 'matMasonryStoneMesh',
        map: archMasonryMaps.map,
        normalMap: archMasonryMaps.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: archMasonryMaps.roughnessMap,
        roughness: 0.78,
        metalness: 0.02,
        envMapIntensity: 0.38
      }),
      matCottageStuccoMesh: new THREE.MeshStandardMaterial({
        name: 'matCottageStuccoMesh',
        map: stuccoMaps.map,
        normalMap: stuccoMaps.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: stuccoMaps.roughnessMap,
        roughness: 0.88,
        metalness: 0.0,
        envMapIntensity: 0.32
      }),
      matTerracottaRoofMesh: new THREE.MeshStandardMaterial({
        name: 'matTerracottaRoofMesh',
        map: roofTileMaps.map,
        normalMap: roofTileMaps.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: roofTileMaps.roughnessMap,
        roughness: 0.72,
        metalness: 0.03,
        envMapIntensity: 0.40
      }),
      matWoodTimberMesh: new THREE.MeshStandardMaterial({
        name: 'matWoodTimberMesh',
        map: oiledWoodMaps.map,
        normalMap: oiledWoodMaps.normalMap,
        normalScale: new THREE.Vector2(0.60, 0.60),
        roughnessMap: oiledWoodMaps.roughnessMap,
        roughness: 0.50,
        metalness: 0.04,
        envMapIntensity: 0.68
      }),
      matWoodFenceInst: new THREE.MeshStandardMaterial({
        name: 'matWoodFenceInst',
        color: 0xffffff,
        map: fenceWoodMaps.map,
        normalMap: fenceWoodMaps.normalMap,
        normalScale: new THREE.Vector2(0.88, 0.88),
        roughnessMap: fenceWoodMaps.roughnessMap,
        roughness: 0.91,
        metalness: 0.01,
        envMapIntensity: 0.30
      }),
      matTreeBarkInst: new THREE.MeshStandardMaterial({
        name: 'matTreeBarkInst',
        color: 0xffffff,
        map: treeBarkMaps.map,
        normalMap: treeBarkMaps.normalMap,
        normalScale: new THREE.Vector2(1.20, 1.20),
        roughnessMap: treeBarkMaps.roughnessMap,
        roughness: 0.94,
        metalness: 0.0,
        envMapIntensity: 0.26
      }),
      matClothCanopyMesh: new THREE.MeshStandardMaterial({
        name: 'matClothCanopyMesh',
        map: canopyMaps.map,
        normalMap: canopyMaps.normalMap,
        normalScale: new THREE.Vector2(0.80, 0.80),
        roughnessMap: canopyMaps.roughnessMap,
        roughness: 0.92,
        metalness: 0.0,
        emissive: new THREE.Color(0x4a1d0c),
        emissiveMap: canopyMaps.emissiveMap,
        emissiveIntensity: 0.22,
        envMapIntensity: 0.28,
        side: THREE.DoubleSide
      }),
      matClothBuntingInst: new THREE.MeshStandardMaterial({
        name: 'matClothBuntingInst',
        color: 0xffffff,
        map: buntingMaps.map,
        normalMap: buntingMaps.normalMap,
        normalScale: new THREE.Vector2(0.70, 0.70),
        roughnessMap: buntingMaps.roughnessMap,
        roughness: 0.90,
        metalness: 0.0,
        envMapIntensity: 0.28,
        side: THREE.DoubleSide
      }),
      matHempRopeMesh: new THREE.MeshStandardMaterial({
        name: 'matHempRopeMesh',
        map: ropeMaps.map,
        normalMap: ropeMaps.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: ropeMaps.roughnessMap,
        roughness: 0.93,
        metalness: 0.0,
        envMapIntensity: 0.24
      }),
      matWroughtIronMesh: new THREE.MeshStandardMaterial({
        name: 'matWroughtIronMesh',
        map: ironMaps.map,
        normalMap: ironMaps.normalMap,
        normalScale: new THREE.Vector2(0.50, 0.50),
        roughnessMap: ironMaps.roughnessMap,
        roughness: 0.40,
        metalness: 0.86,
        envMapIntensity: 1.05
      }),
      matBronzeMetalMesh: new THREE.MeshStandardMaterial({
        name: 'matBronzeMetalMesh',
        map: brassMaps.map,
        normalMap: brassMaps.normalMap,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughnessMap: brassMaps.roughnessMap,
        roughness: 0.24,
        metalness: 0.90,
        envMapIntensity: 1.25
      }),
      matGrassGroundMesh: new THREE.MeshStandardMaterial({
        name: 'matGrassGroundMesh',
        map: grassMaps.map,
        normalMap: grassMaps.normalMap,
        normalScale: new THREE.Vector2(0.70, 0.70),
        roughnessMap: grassMaps.roughnessMap,
        roughness: 0.90,
        metalness: 0.0,
        vertexColors: true,
        envMapIntensity: 0.30
      }),
      matFoliageCrownInst: new THREE.MeshStandardMaterial({
        name: 'matFoliageCrownInst',
        color: 0xffffff,
        map: foliageMaps.map,
        normalMap: foliageMaps.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: foliageMaps.roughnessMap,
        roughness: 0.82,
        metalness: 0.01,
        envMapIntensity: 0.34
      }),
      matFoliageLeafMesh: new THREE.MeshStandardMaterial({
        name: 'matFoliageLeafMesh',
        map: foliageMaps.map,
        normalMap: foliageMaps.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: foliageMaps.roughnessMap,
        roughness: 0.72,
        metalness: 0.01,
        vertexColors: true,
        side: THREE.DoubleSide,
        envMapIntensity: 0.36
      }),
      matGrassTuftInst: new THREE.MeshStandardMaterial({
        name: 'matGrassTuftInst',
        color: 0xffffff,
        map: grassMaps.bladeMap,
        normalMap: grassMaps.bladeNormal,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: grassMaps.bladeRough,
        roughness: 0.82,
        metalness: 0.01,
        side: THREE.DoubleSide,
        envMapIntensity: 0.32
      }),
      matFlowerPetalMesh: new THREE.MeshStandardMaterial({
        name: 'matFlowerPetalMesh',
        map: petalMaps.map,
        normalMap: petalMaps.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: petalMaps.roughnessMap,
        roughness: 0.58,
        metalness: 0.01,
        vertexColors: true,
        side: THREE.DoubleSide,
        envMapIntensity: 0.38
      }),
      matFlowerPetalInst: new THREE.MeshStandardMaterial({
        name: 'matFlowerPetalInst',
        color: 0xffffff,
        map: petalMaps.map,
        normalMap: petalMaps.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: petalMaps.roughnessMap,
        roughness: 0.58,
        metalness: 0.01,
        vertexColors: true,
        side: THREE.DoubleSide,
        envMapIntensity: 0.38
      }),
      matWaterPoolMesh: new THREE.MeshPhysicalMaterial({
        name: 'matWaterPoolMesh',
        map: waterMaps.map,
        normalMap: waterMaps.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: waterMaps.roughnessMap,
        roughness: 0.05,
        metalness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.84,
        envMapIntensity: 1.38
      }),
      matLadybugShellMesh: new THREE.MeshPhysicalMaterial({
        name: 'matLadybugShellMesh',
        map: ladybugMaps.map,
        normalMap: ladybugMaps.normalMap,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughnessMap: ladybugMaps.roughnessMap,
        roughness: 0.18,
        metalness: 0.04,
        clearcoat: 0.92,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.30
      }),
      matRolyPolyShellMesh: new THREE.MeshPhysicalMaterial({
        name: 'matRolyPolyShellMesh',
        map: rolypolyMaps.map,
        normalMap: rolypolyMaps.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: rolypolyMaps.roughnessMap,
        roughness: 0.22,
        metalness: 0.06,
        clearcoat: 0.92,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.30
      }),
      matBugEyeWhiteMesh: new THREE.MeshPhysicalMaterial({
        name: 'matBugEyeWhiteMesh',
        map: glassMaps.unlitMap,
        normalMap: glassMaps.normalMap,
        normalScale: new THREE.Vector2(0.15, 0.15),
        roughnessMap: glassMaps.roughnessMap,
        color: 0xffffff,
        roughness: 0.12,
        metalness: 0.02,
        clearcoat: 0.90,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.25
      }),
      matBugEyePupilMesh: new THREE.MeshPhysicalMaterial({
        name: 'matBugEyePupilMesh',
        map: ironMaps.map,
        normalMap: glassMaps.normalMap,
        normalScale: new THREE.Vector2(0.15, 0.15),
        roughnessMap: glassMaps.roughnessMap,
        color: 0x16141a,
        roughness: 0.08,
        metalness: 0.18,
        clearcoat: 0.95,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.35
      }),
      matLanternGlassUnlitMesh: new THREE.MeshPhysicalMaterial({
        name: 'matLanternGlassUnlitMesh',
        map: glassMaps.unlitMap,
        normalMap: glassMaps.normalMap,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughnessMap: glassMaps.roughnessMap,
        color: 0xe8f2f5,
        roughness: 0.08,
        metalness: 0.05,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
        side: THREE.DoubleSide,
        envMapIntensity: 1.35
      }),
      matLanternGlassLitMesh: new THREE.MeshPhysicalMaterial({
        name: 'matLanternGlassLitMesh',
        map: glassMaps.litMap,
        normalMap: glassMaps.normalMap,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughnessMap: glassMaps.roughnessMap,
        emissive: new THREE.Color(0xffae38),
        emissiveMap: glassMaps.litMap,
        emissiveIntensity: 1.45,
        roughness: 0.10,
        metalness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        transparent: true,
        opacity: 0.88,
        envMapIntensity: 1.25
      }),
      matGuideAccentMesh: new THREE.MeshStandardMaterial({
        name: 'matGuideAccentMesh',
        map: glassMaps.litMap,
        normalMap: glassMaps.normalMap,
        normalScale: new THREE.Vector2(0.25, 0.25),
        roughnessMap: glassMaps.roughnessMap,
        color: 0xffcf54,
        emissive: new THREE.Color(0xe6951c),
        emissiveMap: glassMaps.litMap,
        emissiveIntensity: 0.65,
        roughness: 0.32,
        metalness: 0.08,
        transparent: true,
        opacity: 0.88
      }),
      matDistantHillMesh: new THREE.MeshStandardMaterial({
        name: 'matDistantHillMesh',
        vertexColors: true,
        roughness: 0.96,
        metalness: 0.0,
        envMapIntensity: 0.20
      }),
      matCloudPuffMesh: new THREE.MeshBasicMaterial({
        name: 'matCloudPuffMesh',
        vertexColors: true,
        fog: false
      }),
      matContactAOMesh: new THREE.MeshBasicMaterial({
        name: 'matContactAOMesh',
        map: contactAOTex,
        blending: THREE.MultiplyBlending,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        toneMapped: false,
        fog: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
      })
    };
  }

  root.DekobokoTextures = {
    heightToNormalCanvas: heightToNormalCanvas,
    createProceduralEnvironment: createProceduralEnvironment,
    createMaterialLibrary: createMaterialLibrary
  };
})(typeof window !== 'undefined' ? window : globalThis);
