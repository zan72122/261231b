/**
 * 『でこぼこみちの いしなおし』(Dekoboko Michi 3D)
 * Runtime Procedural PBR Texture Generators (>= 512x512, Ground 1024x1024) & Material Registry
 * Strict Three.js r128 rule: Mesh materials and InstancedMesh materials are strictly separate instances.
 */
(function (root) {
  'use strict';

  // 決定論的疑似乱数（実行ごとに安定した美しい質感を作る）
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

  function toTexture(canvas, repeatX, repeatY, maxAniso) {
    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.anisotropy = maxAniso || 4;
    tex.needsUpdate = true;
    return tex;
  }

  // 1. 草・土（地面芝生 1024x1024）: 飽和した緑の中間色と土の暗部を持つ有機的な芝生テクスチャ
  function generateGrassTurfMaps(maxAniso) {
    var size = 1024;
    var rng = makeRng(101);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var bmpC = makeCanvas(size, size), bmpX = bmpC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = '#2f6827';
    colX.fillRect(0, 0, size, size);
    bmpX.fillStyle = '#6e6e6e';
    bmpX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#cfcfcf';
    rghX.fillRect(0, 0, size, size);

    // 土と濃淡パッチ
    for (var i = 0; i < 420; i++) {
      var px = rng() * size;
      var py = rng() * size;
      var rad = 24 + rng() * 68;
      var g = colX.createRadialGradient(px, py, 2, px, py, rad);
      var dark = rng() < 0.42;
      g.addColorStop(0, dark ? 'rgba(31, 66, 22, 0.36)' : 'rgba(82, 146, 48, 0.32)');
      g.addColorStop(1, 'rgba(47, 104, 39, 0)');
      colX.fillStyle = g;
      colX.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }

    // 草の葉束ストローク
    for (var b = 0; b < 9500; b++) {
      var x = rng() * size;
      var y = rng() * size;
      var len = 7 + rng() * 15;
      var ang = -Math.PI * 0.5 + (rng() - 0.5) * 0.9;
      var x2 = x + Math.cos(ang) * len;
      var y2 = y + Math.sin(ang) * len;
      var shade = rng();

      colX.strokeStyle = shade < 0.33 ? '#224f1b' : (shade < 0.72 ? '#458734' : '#65ad42');
      colX.lineWidth = 1.4 + rng() * 1.6;
      colX.beginPath();
      colX.moveTo(x, y);
      colX.lineTo(x2, y2);
      colX.stroke();

      var bv = Math.floor(110 + shade * 120);
      bmpX.strokeStyle = 'rgb(' + bv + ',' + bv + ',' + bv + ')';
      bmpX.lineWidth = 1.5;
      bmpX.beginPath();
      bmpX.moveTo(x, y);
      bmpX.lineTo(x2, y2);
      bmpX.stroke();

      var rv = Math.floor(175 + (1 - shade) * 65);
      rghX.strokeStyle = 'rgb(' + rv + ',' + rv + ',' + rv + ')';
      rghX.lineWidth = 1.6;
      rghX.beginPath();
      rghX.moveTo(x, y);
      rghX.lineTo(x2, y2);
      rghX.stroke();
    }

    return {
      map: toTexture(colC, 8, 14, maxAniso),
      bumpMap: toTexture(bmpC, 8, 14, maxAniso),
      roughnessMap: toTexture(rghC, 8, 14, maxAniso),
      singleMap: toTexture(colC, 1, 1, maxAniso),
      singleBump: toTexture(bmpC, 1, 1, maxAniso),
      singleRough: toTexture(rghC, 1, 1, maxAniso)
    };
  }

  // 2. 道路の砂床・目地砂（1024x1024）: 温かみのある黄土砂と細かな鉱物粒子
  function generateSandBedMaps(maxAniso) {
    var size = 1024;
    var rng = makeRng(202);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var bmpC = makeCanvas(size, size), bmpX = bmpC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = '#c59b63';
    colX.fillRect(0, 0, size, size);
    bmpX.fillStyle = '#808080';
    bmpX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#dedede';
    rghX.fillRect(0, 0, size, size);

    // 砂の波紋・掃き目
    for (var w = 0; w < 180; w++) {
      var wy = (w / 180) * size;
      colX.strokeStyle = (w % 2 === 0) ? 'rgba(164, 120, 66, 0.22)' : 'rgba(226, 189, 134, 0.20)';
      colX.lineWidth = 4;
      colX.beginPath();
      colX.moveTo(0, wy);
      colX.bezierCurveTo(size * 0.33, wy + 8, size * 0.66, wy - 8, size, wy);
      colX.stroke();

      bmpX.strokeStyle = (w % 2 === 0) ? 'rgba(95,95,95,0.35)' : 'rgba(165,165,165,0.35)';
      bmpX.lineWidth = 4;
      bmpX.beginPath();
      bmpX.moveTo(0, wy);
      bmpX.bezierCurveTo(size * 0.33, wy + 8, size * 0.66, wy - 8, size, wy);
      bmpX.stroke();
    }

    // 砂粒ノイズ
    for (var p = 0; p < 14000; p++) {
      var x = rng() * size;
      var y = rng() * size;
      var r = 0.8 + rng() * 2.1;
      var t = rng();
      colX.fillStyle = t < 0.3 ? '#8f6737' : (t < 0.7 ? '#b78b52' : '#e0ba82');
      colX.fillRect(x, y, r, r);

      var bv = Math.floor(80 + t * 150);
      bmpX.fillStyle = 'rgb(' + bv + ',' + bv + ',' + bv + ')';
      bmpX.fillRect(x, y, r, r);

      var rv = Math.floor(195 + (1 - t) * 55);
      rghX.fillStyle = 'rgb(' + rv + ',' + rv + ',' + rv + ')';
      rghX.fillRect(x, y, r, r);
    }

    return {
      map: toTexture(colC, 3, 18, maxAniso),
      bumpMap: toTexture(bmpC, 3, 18, maxAniso),
      roughnessMap: toTexture(rghC, 3, 18, maxAniso)
    };
  }

  // 3. 新しい舗石・整った石畳（石材A 512x512）: 温かみのある砂岩・花崗岩の鑿跡と鉱物斑
  function generateDressedStoneMaps(maxAniso, tintHex, darkHex, lightHex, seed) {
    var size = 512;
    var rng = makeRng(seed || 303);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var bmpC = makeCanvas(size, size), bmpX = bmpC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = tintHex || '#c9b89e';
    colX.fillRect(0, 0, size, size);
    bmpX.fillStyle = '#888888';
    bmpX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#AEAEAE';
    rghX.fillRect(0, 0, size, size);

    // 雲状の石肌ムラ
    for (var i = 0; i < 160; i++) {
      var x = rng() * size, y = rng() * size, rad = 18 + rng() * 54;
      var g = colX.createRadialGradient(x, y, 2, x, y, rad);
      g.addColorStop(0, rng() < 0.5 ? 'rgba(95, 82, 68, 0.16)' : 'rgba(244, 232, 210, 0.16)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      colX.fillStyle = g;
      colX.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    // 鉱物スペックル＆微細凹凸
    for (var k = 0; k < 5200; k++) {
      var sx = rng() * size, sy = rng() * size;
      var sw = 1 + rng() * 2.6;
      var v = rng();
      colX.fillStyle = v < 0.35 ? (darkHex || '#7d6e5a') : (v < 0.72 ? (tintHex || '#b9a68b') : (lightHex || '#e7dac3'));
      colX.fillRect(sx, sy, sw, sw);

      var bv = Math.floor(95 + v * 130);
      bmpX.fillStyle = 'rgb(' + bv + ',' + bv + ',' + bv + ')';
      bmpX.fillRect(sx, sy, sw, sw);

      var rv = Math.floor(135 + (1 - v) * 85);
      rghX.fillStyle = 'rgb(' + rv + ',' + rv + ',' + rv + ')';
      rghX.fillRect(sx, sy, sw, sw);
    }

    return {
      map: toTexture(colC, 1, 1, maxAniso),
      bumpMap: toTexture(bmpC, 1, 1, maxAniso),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso)
    };
  }

  // 4. 古い浮いた舗石（風化石材B 512x512）: 風化した石脈・摩耗くぼみ・端の苔色
  function generateWeatheredOldStoneMaps(maxAniso) {
    var size = 512;
    var rng = makeRng(404);
    var base = generateDressedStoneMaps(maxAniso, '#8d8273', '#534b41', '#aba08f', 404);
    var colC = base.map.image, colX = colC.getContext('2d');
    var bmpC = base.bumpMap.image, bmpX = bmpC.getContext('2d');
    var rghC = base.roughnessMap.image, rghX = rghC.getContext('2d');

    // 風化の石脈と微細なヒビ模様
    for (var v = 0; v < 26; v++) {
      var x = rng() * size, y = rng() * size;
      colX.strokeStyle = 'rgba(54, 47, 39, 0.42)';
      colX.lineWidth = 1.2 + rng() * 2.0;
      bmpX.strokeStyle = 'rgb(42, 42, 42)';
      bmpX.lineWidth = 2.2;
      rghX.strokeStyle = 'rgb(235, 235, 235)';
      rghX.lineWidth = 2.4;

      colX.beginPath(); bmpX.beginPath(); rghX.beginPath();
      colX.moveTo(x, y); bmpX.moveTo(x, y); rghX.moveTo(x, y);
      for (var seg = 0; seg < 4; seg++) {
        x += (rng() - 0.5) * 65;
        y += (rng() - 0.5) * 65;
        colX.lineTo(x, y); bmpX.lineTo(x, y); rghX.lineTo(x, y);
      }
      colX.stroke(); bmpX.stroke(); rghX.stroke();
    }

    // 縁のほんのり苔色パッチ
    for (var m = 0; m < 48; m++) {
      var mx = (rng() < 0.5 ? rng() * 90 : size - rng() * 90);
      var my = rng() * size;
      var mr = 14 + rng() * 28;
      var mg = colX.createRadialGradient(mx, my, 2, mx, my, mr);
      mg.addColorStop(0, 'rgba(74, 106, 52, 0.34)');
      mg.addColorStop(1, 'rgba(74, 106, 52, 0)');
      colX.fillStyle = mg;
      colX.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
    }

    base.map.needsUpdate = true;
    base.bumpMap.needsUpdate = true;
    base.roughnessMap.needsUpdate = true;
    return base;
  }

  // 5. 縁石・テラコッタ石積みレンガ（石・レンガ 512x512）
  function generateCurbBrickMaps(maxAniso) {
    var size = 512;
    var rng = makeRng(505);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var bmpC = makeCanvas(size, size), bmpX = bmpC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    // 目地モルタル地
    colX.fillStyle = '#7c7063';
    colX.fillRect(0, 0, size, size);
    bmpX.fillStyle = '#383838';
    bmpX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#e6e6e6';
    rghX.fillRect(0, 0, size, size);

    var rows = 4, cols = 2, pad = 8;
    var cellH = size / rows, cellW = size / cols;
    var palette = ['#b56746', '#a4593b', '#c27752', '#9c563d'];

    for (var r = 0; r < rows; r++) {
      var offset = (r % 2) * (cellW * 0.5);
      for (var c = -1; c <= cols; c++) {
        var bx = c * cellW + offset + pad;
        var by = r * cellH + pad;
        var bw = cellW - pad * 2;
        var bh = cellH - pad * 2;
        colX.fillStyle = palette[(r * 3 + c + 4) % palette.length];
        colX.fillRect(bx, by, bw, bh);

        bmpX.fillStyle = '#c8c8c8';
        bmpX.fillRect(bx, by, bw, bh);
        rghX.fillStyle = '#b0b0b0';
        rghX.fillRect(bx, by, bw, bh);

        for (var n = 0; n < 240; n++) {
          var nx = bx + rng() * bw, ny = by + rng() * bh;
          colX.fillStyle = rng() < 0.5 ? 'rgba(65,30,18,0.18)' : 'rgba(240,190,155,0.16)';
          colX.fillRect(nx, ny, 2.5, 2.5);
        }
      }
    }

    return {
      map: toTexture(colC, 1, 1, maxAniso),
      bumpMap: toTexture(bmpC, 1, 1, maxAniso),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso)
    };
  }

  // 6. 木目（杉・オーク材：荷車・木柵・パレット・街灯柱受け 512x512）
  function generateWoodTimberMaps(maxAniso) {
    var size = 512;
    var rng = makeRng(606);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var bmpC = makeCanvas(size, size), bmpX = bmpC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = '#8e572c';
    colX.fillRect(0, 0, size, size);
    bmpX.fillStyle = '#848484';
    bmpX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#b8b8b8';
    rghX.fillRect(0, 0, size, size);

    // 木目年輪ライン
    for (var i = 0; i < 190; i++) {
      var x = (i / 190) * size;
      var dark = (i % 3 === 0);
      colX.strokeStyle = dark ? 'rgba(84, 45, 18, 0.45)' : 'rgba(176, 118, 68, 0.30)';
      colX.lineWidth = 1.4 + rng() * 2.2;
      bmpX.strokeStyle = dark ? 'rgb(64,64,64)' : 'rgb(156,156,156)';
      bmpX.lineWidth = 2;
      rghX.strokeStyle = dark ? 'rgb(210,210,210)' : 'rgb(142,142,142)';
      rghX.lineWidth = 2;

      colX.beginPath(); bmpX.beginPath(); rghX.beginPath();
      for (var y = 0; y <= size; y += 16) {
        var wave = Math.sin(y * 0.025 + i * 0.25) * 6 + Math.sin(y * 0.08) * 2;
        if (y === 0) {
          colX.moveTo(x + wave, y); bmpX.moveTo(x + wave, y); rghX.moveTo(x + wave, y);
        } else {
          colX.lineTo(x + wave, y); bmpX.lineTo(x + wave, y); rghX.lineTo(x + wave, y);
        }
      }
      colX.stroke(); bmpX.stroke(); rghX.stroke();
    }

    // 板の継ぎ目スリット
    for (var p = 1; p < 4; p++) {
      var px = (p / 4) * size;
      colX.fillStyle = 'rgba(42, 22, 9, 0.55)';
      colX.fillRect(px - 2, 0, 4, size);
      bmpX.fillStyle = '#222222';
      bmpX.fillRect(px - 2, 0, 4, size);
    }

    return {
      map: toTexture(colC, 1, 1, maxAniso),
      bumpMap: toTexture(bmpC, 1, 1, maxAniso),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso)
    };
  }

  // 7. 布（ガーランド旗・荷車の幌キャンバス 512x512）: 織り目クロスハッチと鮮やかな縞模様
  function generateWovenClothMaps(maxAniso) {
    var size = 512;
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var bmpC = makeCanvas(size, size), bmpX = bmpC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    var stripes = ['#e0533c', '#f4b942', '#faf0d7', '#2f89b8', '#e0533c', '#faf0d7'];
    var sw = size / stripes.length;
    for (var s = 0; s < stripes.length; s++) {
      colX.fillStyle = stripes[s];
      colX.fillRect(s * sw, 0, sw + 1, size);
    }

    bmpX.fillStyle = '#787878';
    bmpX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#dcdcdc';
    rghX.fillRect(0, 0, size, size);

    // 縦糸・横糸の布織り目
    for (var i = 0; i < size; i += 6) {
      colX.fillStyle = 'rgba(255,255,255,0.09)';
      colX.fillRect(i, 0, 2, size);
      colX.fillStyle = 'rgba(40,20,10,0.08)';
      colX.fillRect(0, i, size, 2);

      bmpX.fillStyle = 'rgba(185,185,185,0.45)';
      bmpX.fillRect(i, 0, 2, size);
      bmpX.fillStyle = 'rgba(155,155,155,0.45)';
      bmpX.fillRect(0, i, size, 2);

      rghX.fillStyle = 'rgba(205,205,205,0.4)';
      rghX.fillRect(i, 0, 2, size);
    }

    return {
      map: toTexture(colC, 1, 1, maxAniso),
      bumpMap: toTexture(bmpC, 1, 1, maxAniso),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso)
    };
  }

  // 8. 金属（鍛鉄・アンティーク真鍮の街灯・車輪金具 512x512）: ヘアライン研磨と金属光沢ムラ
  function generateBrushedMetalMaps(maxAniso) {
    var size = 512;
    var rng = makeRng(808);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var bmpC = makeCanvas(size, size), bmpX = bmpC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    var grad = colX.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#5a4b38');
    grad.addColorStop(0.5, '#8c7248');
    grad.addColorStop(1, '#493d2f');
    colX.fillStyle = grad;
    colX.fillRect(0, 0, size, size);

    bmpX.fillStyle = '#808080';
    bmpX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#5c5c5c';
    rghX.fillRect(0, 0, size, size);

    for (var i = 0; i < 900; i++) {
      var y = rng() * size;
      var bright = rng() > 0.45;
      colX.strokeStyle = bright ? 'rgba(218, 186, 126, 0.16)' : 'rgba(34, 28, 22, 0.20)';
      colX.lineWidth = 1 + rng() * 1.5;
      colX.beginPath();
      colX.moveTo(0, y);
      colX.lineTo(size, y + (rng() - 0.5) * 6);
      colX.stroke();

      var bv = bright ? 150 : 95;
      bmpX.strokeStyle = 'rgb(' + bv + ',' + bv + ',' + bv + ')';
      bmpX.beginPath();
      bmpX.moveTo(0, y);
      bmpX.lineTo(size, y);
      bmpX.stroke();

      var rv = bright ? 58 : 118;
      rghX.strokeStyle = 'rgb(' + rv + ',' + rv + ',' + rv + ')';
      rghX.beginPath();
      rghX.moveTo(0, y);
      rghX.lineTo(size, y);
      rghX.stroke();
    }

    return {
      map: toTexture(colC, 1, 1, maxAniso),
      bumpMap: toTexture(bmpC, 1, 1, maxAniso),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso)
    };
  }

  // 9. 水面（第3段階の澄んだ水たまり・水滴 512x512）: コースティクス波紋と高光沢低粗さマップ
  function generateWaterRippleMaps(maxAniso) {
    var size = 512;
    var rng = makeRng(909);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var bmpC = makeCanvas(size, size), bmpX = bmpC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    var radG = colX.createRadialGradient(size * 0.5, size * 0.5, 16, size * 0.5, size * 0.5, size * 0.5);
    radG.addColorStop(0, '#2ea9dc');
    radG.addColorStop(0.65, '#4fc3f0');
    radG.addColorStop(1, '#9be4ff');
    colX.fillStyle = radG;
    colX.fillRect(0, 0, size, size);

    bmpX.fillStyle = '#808080';
    bmpX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#181818'; // 水面なので非常に滑らかで反射が強い
    rghX.fillRect(0, 0, size, size);

    // 同心波紋＆コースティクスリング
    for (var r = 26; r < 240; r += 28) {
      colX.strokeStyle = 'rgba(230, 252, 255, 0.42)';
      colX.lineWidth = 3.5;
      colX.beginPath();
      colX.arc(size * 0.5, size * 0.5, r, 0, Math.PI * 2);
      colX.stroke();

      bmpX.strokeStyle = 'rgb(195, 195, 195)';
      bmpX.lineWidth = 5;
      bmpX.beginPath();
      bmpX.arc(size * 0.5, size * 0.5, r, 0, Math.PI * 2);
      bmpX.stroke();
    }

    for (var c = 0; c < 40; c++) {
      var cx = 80 + rng() * (size - 160);
      var cy = 80 + rng() * (size - 160);
      var cr = 12 + rng() * 34;
      colX.strokeStyle = 'rgba(255, 255, 255, 0.26)';
      colX.lineWidth = 2;
      colX.beginPath();
      colX.arc(cx, cy, cr, 0, Math.PI * 2);
      colX.stroke();
    }

    return {
      map: toTexture(colC, 1, 1, maxAniso),
      bumpMap: toTexture(bmpC, 1, 1, maxAniso),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso)
    };
  }

  // 10. コミカルな虫の艶やかなおもちゃ風エナメル殻＆樹木葉群（512x512）
  function generateBugShellMaps(species, maxAniso) {
    var size = 512;
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var bmpC = makeCanvas(size, size), bmpX = bmpC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    bmpX.fillStyle = '#888888';
    bmpX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#2e2e2e'; // ツヤのある可愛いおもちゃの質感
    rghX.fillRect(0, 0, size, size);

    if (species === 'LADYBUG') {
      colX.fillStyle = '#e0392b';
      colX.fillRect(0, 0, size, size);
      // 背中のセンターラインと丸い水玉模様
      colX.fillStyle = '#221d24';
      colX.fillRect(size * 0.485, 0, size * 0.03, size);
      var spots = [
        [0.28, 0.28, 0.085], [0.72, 0.28, 0.085],
        [0.22, 0.54, 0.095], [0.78, 0.54, 0.095],
        [0.32, 0.78, 0.075], [0.68, 0.78, 0.075]
      ];
      for (var i = 0; i < spots.length; i++) {
        colX.beginPath();
        colX.arc(spots[i][0] * size, spots[i][1] * size, spots[i][2] * size, 0, Math.PI * 2);
        colX.fill();
        bmpX.fillStyle = '#686868';
        bmpX.beginPath();
        bmpX.arc(spots[i][0] * size, spots[i][1] * size, spots[i][2] * size, 0, Math.PI * 2);
        bmpX.fill();
      }
    } else {
      // ダンゴムシ: 爽やかなスレートブルーと優しい丸い節ライン
      colX.fillStyle = '#5c7fa6';
      colX.fillRect(0, 0, size, size);
      for (var seg = 1; seg <= 6; seg++) {
        var sy = (seg / 7) * size;
        colX.fillStyle = '#3d5878';
        colX.fillRect(0, sy - 5, size, 10);
        colX.fillStyle = '#8eb3db';
        colX.fillRect(0, sy + 5, size, 5);

        bmpX.fillStyle = '#404040';
        bmpX.fillRect(0, sy - 5, size, 10);
        bmpX.fillStyle = '#c8c8c8';
        bmpX.fillRect(0, sy + 5, size, 6);
      }
    }

    return {
      map: toTexture(colC, 1, 1, maxAniso),
      bumpMap: toTexture(bmpC, 1, 1, maxAniso),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso)
    };
  }

  // 11. 街路樹・生垣の葉クラスター＆花弁テクスチャ（512x512）
  function generateFoliageAndPetalMaps(isFlower, maxAniso) {
    var size = 512;
    var rng = makeRng(isFlower ? 1112 : 1111);
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var bmpC = makeCanvas(size, size), bmpX = bmpC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    colX.fillStyle = isFlower ? '#f3a738' : '#2d7332';
    colX.fillRect(0, 0, size, size);
    bmpX.fillStyle = '#787878';
    bmpX.fillRect(0, 0, size, size);
    rghX.fillStyle = isFlower ? '#909090' : '#b5b5b5';
    rghX.fillRect(0, 0, size, size);

    var colors = isFlower
      ? ['#ffd15c', '#f58a42', '#fff0b8', '#e66353']
      : ['#1f5424', '#39883c', '#58ab49', '#73bf54'];

    for (var i = 0; i < 1200; i++) {
      var x = rng() * size, y = rng() * size;
      var rad = 6 + rng() * 14;
      var idx = Math.floor(rng() * colors.length);
      colX.fillStyle = colors[idx];
      colX.beginPath();
      colX.arc(x, y, rad, 0, Math.PI * 2);
      colX.fill();

      var bv = 90 + idx * 38;
      bmpX.fillStyle = 'rgb(' + bv + ',' + bv + ',' + bv + ')';
      bmpX.beginPath();
      bmpX.arc(x, y, rad * 0.85, 0, Math.PI * 2);
      bmpX.fill();
    }

    return {
      map: toTexture(colC, 1, 1, maxAniso),
      bumpMap: toTexture(bmpC, 1, 1, maxAniso),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso)
    };
  }

  // 12. 街灯ガラスグローブ＆ガイドアクセント用テクスチャ（512x512）
  function generateWarmGlassMaps(maxAniso) {
    var size = 512;
    var colC = makeCanvas(size, size), colX = colC.getContext('2d');
    var bmpC = makeCanvas(size, size), bmpX = bmpC.getContext('2d');
    var rghC = makeCanvas(size, size), rghX = rghC.getContext('2d');

    var g = colX.createLinearGradient(0, 0, 0, size);
    g.addColorStop(0, '#fff4cc');
    g.addColorStop(0.5, '#ffd470');
    g.addColorStop(1, '#e89d38');
    colX.fillStyle = g;
    colX.fillRect(0, 0, size, size);

    bmpX.fillStyle = '#808080';
    bmpX.fillRect(0, 0, size, size);
    rghX.fillStyle = '#242424';
    rghX.fillRect(0, 0, size, size);

    for (var x = 0; x < size; x += 32) {
      colX.fillStyle = 'rgba(255,255,255,0.20)';
      colX.fillRect(x, 0, 8, size);
      bmpX.fillStyle = '#b4b4b4';
      bmpX.fillRect(x, 0, 8, size);
    }

    return {
      map: toTexture(colC, 1, 1, maxAniso),
      bumpMap: toTexture(bmpC, 1, 1, maxAniso),
      roughnessMap: toTexture(rghC, 1, 1, maxAniso)
    };
  }

  // 接触影（Contact AO）用ソフトラジアルグラデーションテクスチャ（512x512）
  function generateContactAOTexture() {
    var size = 512;
    var c = makeCanvas(size, size);
    var x = c.getContext('2d');
    x.fillStyle = '#ffffff';
    x.fillRect(0, 0, size, size);
    var g = x.createRadialGradient(size * 0.5, size * 0.5, size * 0.08, size * 0.5, size * 0.5, size * 0.48);
    g.addColorStop(0.0, 'rgba(34, 28, 22, 1.0)');
    g.addColorStop(0.55, 'rgba(78, 70, 58, 1.0)');
    g.addColorStop(0.82, 'rgba(188, 182, 174, 1.0)');
    g.addColorStop(1.0, 'rgba(255, 255, 255, 1.0)');
    x.fillStyle = g;
    x.fillRect(0, 0, size, size);
    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  // PMREM 環境マップ（IBL）用プロシージャル昼光パノラマ生成（renderer.setRenderTarget(null) を必ず復元）
  function createProceduralEnvironment(renderer) {
    var c = makeCanvas(512, 256);
    var ctx = c.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0.0, '#1f5fa8');
    g.addColorStop(0.38, '#77bce8');
    g.addColorStop(0.50, '#fff2d2');
    g.addColorStop(0.56, '#6d9451');
    g.addColorStop(1.0, '#3e3326');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);

    // 太陽方向のソフトなハイライトスポット（金属・水面・エナメル殻の反射を美しくする）
    var sunG = ctx.createRadialGradient(160, 78, 4, 160, 78, 65);
    sunG.addColorStop(0, 'rgba(255, 250, 232, 0.95)');
    sunG.addColorStop(1, 'rgba(255, 250, 232, 0.0)');
    ctx.fillStyle = sunG;
    ctx.fillRect(90, 10, 140, 140);

    var eqTex = new THREE.CanvasTexture(c);
    eqTex.mapping = THREE.EquirectangularReflectionMapping;

    var pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    var envRT = pmrem.fromEquirectangular(eqTex);
    // Three.js r128 必須: PMREM生成後にレンダーターゲットを確実に null に戻す
    renderer.setRenderTarget(null);
    eqTex.dispose();
    pmrem.dispose();
    return envRT.texture;
  }

  /**
   * 全マテリアル一括構築（Mesh用とInstancedMesh用を完全に分離し、全主要物に map + bumpMap + roughnessMap を付与）
   */
  function createMaterialLibrary(renderer) {
    var maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 4);

    var grassMaps = generateGrassTurfMaps(maxAniso);
    var sandMaps = generateSandBedMaps(maxAniso);
    var newStoneMaps = generateDressedStoneMaps(maxAniso, '#d4c3a8', '#8d7b63', '#efe3cc', 303);
    var fillerStoneMaps = generateDressedStoneMaps(maxAniso, '#c2b197', '#7b6b56', '#dfd1b8', 309);
    var oldStoneMaps = generateWeatheredOldStoneMaps(maxAniso);
    var curbBrickMaps = generateCurbBrickMaps(maxAniso);
    var woodMaps = generateWoodTimberMaps(maxAniso);
    var clothMaps = generateWovenClothMaps(maxAniso);
    var metalMaps = generateBrushedMetalMaps(maxAniso);
    var waterMaps = generateWaterRippleMaps(maxAniso);
    var ladybugMaps = generateBugShellMaps('LADYBUG', maxAniso);
    var rolypolyMaps = generateBugShellMaps('ROLYPOLY', maxAniso);
    var foliageMaps = generateFoliageAndPetalMaps(false, maxAniso);
    var petalMaps = generateFoliageAndPetalMaps(true, maxAniso);
    var glassMaps = generateWarmGlassMaps(maxAniso);
    var contactAOTex = generateContactAOTexture();

    return {
      // --- 地面・道路基礎 (Mesh) ---
      matGrassGroundMesh: new THREE.MeshStandardMaterial({
        name: 'matGrassGroundMesh',
        map: grassMaps.map,
        bumpMap: grassMaps.bumpMap,
        bumpScale: 0.035,
        roughnessMap: grassMaps.roughnessMap,
        roughness: 0.92,
        metalness: 0.02
      }),
      matSandRoadbedMesh: new THREE.MeshStandardMaterial({
        name: 'matSandRoadbedMesh',
        map: sandMaps.map,
        bumpMap: sandMaps.bumpMap,
        bumpScale: 0.028,
        roughnessMap: sandMaps.roughnessMap,
        roughness: 0.95,
        metalness: 0.01
      }),

      // --- 主役の舗石 (Mesh専用: 新しい舗石 / 古い浮いた舗石) ---
      matNewStoneMesh: new THREE.MeshStandardMaterial({
        name: 'matNewStoneMesh',
        map: newStoneMaps.map,
        bumpMap: newStoneMaps.bumpMap,
        bumpScale: 0.018,
        roughnessMap: newStoneMaps.roughnessMap,
        roughness: 0.62,
        metalness: 0.05
      }),
      matOldStoneMesh: new THREE.MeshStandardMaterial({
        name: 'matOldStoneMesh',
        map: oldStoneMaps.map,
        bumpMap: oldStoneMaps.bumpMap,
        bumpScale: 0.034,
        roughnessMap: oldStoneMaps.roughnessMap,
        roughness: 0.86,
        metalness: 0.03
      }),

      // --- 周囲の石畳・小石・縁石 (InstancedMesh専用: Meshとは別インスタンス) ---
      matFillerCobbleInst: new THREE.MeshStandardMaterial({
        name: 'matFillerCobbleInst',
        map: fillerStoneMaps.map,
        bumpMap: fillerStoneMaps.bumpMap,
        bumpScale: 0.020,
        roughnessMap: fillerStoneMaps.roughnessMap,
        roughness: 0.66,
        metalness: 0.04
      }),
      matPebbleStoneMesh: new THREE.MeshStandardMaterial({
        name: 'matPebbleStoneMesh',
        map: oldStoneMaps.map,
        bumpMap: oldStoneMaps.bumpMap,
        bumpScale: 0.022,
        roughnessMap: oldStoneMaps.roughnessMap,
        roughness: 0.75,
        metalness: 0.04
      }),
      matRoadsidePebbleInst: new THREE.MeshStandardMaterial({
        name: 'matRoadsidePebbleInst',
        map: oldStoneMaps.map,
        bumpMap: oldStoneMaps.bumpMap,
        bumpScale: 0.022,
        roughnessMap: oldStoneMaps.roughnessMap,
        roughness: 0.78,
        metalness: 0.03
      }),
      matCurbBrickInst: new THREE.MeshStandardMaterial({
        name: 'matCurbBrickInst',
        map: curbBrickMaps.map,
        bumpMap: curbBrickMaps.bumpMap,
        bumpScale: 0.028,
        roughnessMap: curbBrickMaps.roughnessMap,
        roughness: 0.76,
        metalness: 0.04
      }),

      // --- 木材 (荷車・パレット用 Mesh と 木柵・樹木幹用 InstancedMesh を分離) ---
      matWoodTimberMesh: new THREE.MeshStandardMaterial({
        name: 'matWoodTimberMesh',
        map: woodMaps.map,
        bumpMap: woodMaps.bumpMap,
        bumpScale: 0.024,
        roughnessMap: woodMaps.roughnessMap,
        roughness: 0.74,
        metalness: 0.04
      }),
      matWoodFenceInst: new THREE.MeshStandardMaterial({
        name: 'matWoodFenceInst',
        map: woodMaps.map,
        bumpMap: woodMaps.bumpMap,
        bumpScale: 0.026,
        roughnessMap: woodMaps.roughnessMap,
        roughness: 0.80,
        metalness: 0.03
      }),

      // --- 布 (荷車幌用 Mesh と ガーランド旗用 InstancedMesh を分離) ---
      matClothCanopyMesh: new THREE.MeshStandardMaterial({
        name: 'matClothCanopyMesh',
        map: clothMaps.map,
        bumpMap: clothMaps.bumpMap,
        bumpScale: 0.016,
        roughnessMap: clothMaps.roughnessMap,
        roughness: 0.88,
        metalness: 0.01,
        side: THREE.DoubleSide
      }),
      matClothBuntingInst: new THREE.MeshStandardMaterial({
        name: 'matClothBuntingInst',
        map: clothMaps.map,
        bumpMap: clothMaps.bumpMap,
        bumpScale: 0.016,
        roughnessMap: clothMaps.roughnessMap,
        roughness: 0.88,
        metalness: 0.01,
        side: THREE.DoubleSide
      }),

      // --- 金属 (街灯・荷車金具 Mesh) ---
      matBronzeMetalMesh: new THREE.MeshStandardMaterial({
        name: 'matBronzeMetalMesh',
        map: metalMaps.map,
        bumpMap: metalMaps.bumpMap,
        bumpScale: 0.014,
        roughnessMap: metalMaps.roughnessMap,
        roughness: 0.34,
        metalness: 0.82
      }),

      // --- 水面・水滴 (第3段階 水たまり Mesh) ---
      matWaterPoolMesh: new THREE.MeshStandardMaterial({
        name: 'matWaterPoolMesh',
        map: waterMaps.map,
        bumpMap: waterMaps.bumpMap,
        bumpScale: 0.018,
        roughnessMap: waterMaps.roughnessMap,
        roughness: 0.10,
        metalness: 0.12,
        transparent: true,
        opacity: 0.88
      }),

      // --- コミカルな虫の甲殻・瞳 (第3段階 Mesh) ---
      matLadybugShellMesh: new THREE.MeshStandardMaterial({
        name: 'matLadybugShellMesh',
        map: ladybugMaps.map,
        bumpMap: ladybugMaps.bumpMap,
        bumpScale: 0.012,
        roughnessMap: ladybugMaps.roughnessMap,
        roughness: 0.22,
        metalness: 0.08
      }),
      matRolyPolyShellMesh: new THREE.MeshStandardMaterial({
        name: 'matRolyPolyShellMesh',
        map: rolypolyMaps.map,
        bumpMap: rolypolyMaps.bumpMap,
        bumpScale: 0.016,
        roughnessMap: rolypolyMaps.roughnessMap,
        roughness: 0.28,
        metalness: 0.10
      }),
      matBugEyeWhiteMesh: new THREE.MeshStandardMaterial({
        name: 'matBugEyeWhiteMesh',
        map: glassMaps.map,
        bumpMap: glassMaps.bumpMap,
        bumpScale: 0.004,
        roughnessMap: glassMaps.roughnessMap,
        color: 0xffffff,
        roughness: 0.18,
        metalness: 0.05
      }),
      matBugEyePupilMesh: new THREE.MeshStandardMaterial({
        name: 'matBugEyePupilMesh',
        map: metalMaps.map,
        bumpMap: metalMaps.bumpMap,
        bumpScale: 0.004,
        roughnessMap: glassMaps.roughnessMap,
        color: 0x1e1b22,
        roughness: 0.12,
        metalness: 0.25
      }),

      // --- 植生・街路樹・草束・花 (Mesh と InstancedMesh を分離) ---
      matFoliageCrownInst: new THREE.MeshStandardMaterial({
        name: 'matFoliageCrownInst',
        map: foliageMaps.map,
        bumpMap: foliageMaps.bumpMap,
        bumpScale: 0.032,
        roughnessMap: foliageMaps.roughnessMap,
        roughness: 0.84,
        metalness: 0.02
      }),
      matGrassTuftInst: new THREE.MeshStandardMaterial({
        name: 'matGrassTuftInst',
        map: grassMaps.singleMap,
        bumpMap: grassMaps.singleBump,
        bumpScale: 0.020,
        roughnessMap: grassMaps.singleRough,
        roughness: 0.86,
        metalness: 0.02
      }),
      matFlowerPetalMesh: new THREE.MeshStandardMaterial({
        name: 'matFlowerPetalMesh',
        map: petalMaps.map,
        bumpMap: petalMaps.bumpMap,
        bumpScale: 0.015,
        roughnessMap: petalMaps.roughnessMap,
        roughness: 0.65,
        metalness: 0.02
      }),
      matFlowerPetalInst: new THREE.MeshStandardMaterial({
        name: 'matFlowerPetalInst',
        map: petalMaps.map,
        bumpMap: petalMaps.bumpMap,
        bumpScale: 0.015,
        roughnessMap: petalMaps.roughnessMap,
        roughness: 0.65,
        metalness: 0.02
      }),

      // --- 街灯ガラス・操作状態リング・接触影AO・空ドーム ---
      matLanternGlassUnlitMesh: new THREE.MeshStandardMaterial({
        name: 'matLanternGlassUnlitMesh',
        map: glassMaps.map,
        bumpMap: glassMaps.bumpMap,
        bumpScale: 0.008,
        roughnessMap: glassMaps.roughnessMap,
        color: 0xd8d0be,
        roughness: 0.30,
        metalness: 0.10,
        transparent: true,
        opacity: 0.82
      }),
      matLanternGlassLitMesh: new THREE.MeshStandardMaterial({
        name: 'matLanternGlassLitMesh',
        map: glassMaps.map,
        bumpMap: glassMaps.bumpMap,
        bumpScale: 0.008,
        roughnessMap: glassMaps.roughnessMap,
        emissive: new THREE.Color(0xffb84d),
        emissiveMap: glassMaps.map,
        emissiveIntensity: 1.35,
        roughness: 0.18,
        metalness: 0.05
      }),
      matGuideAccentMesh: new THREE.MeshStandardMaterial({
        name: 'matGuideAccentMesh',
        map: glassMaps.map,
        bumpMap: glassMaps.bumpMap,
        bumpScale: 0.006,
        roughnessMap: glassMaps.roughnessMap,
        color: 0xffcf54,
        emissive: new THREE.Color(0xe6951c),
        emissiveMap: glassMaps.map,
        emissiveIntensity: 0.55,
        roughness: 0.35,
        metalness: 0.08,
        transparent: true,
        opacity: 0.86
      }),
      matContactAOMesh: new THREE.MeshBasicMaterial({
        name: 'matContactAOMesh',
        map: contactAOTex,
        blending: THREE.MultiplyBlending,
        transparent: true,
        opacity: 0.78,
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
    createProceduralEnvironment: createProceduralEnvironment,
    createMaterialLibrary: createMaterialLibrary
  };
})(typeof window !== 'undefined' ? window : globalThis);
