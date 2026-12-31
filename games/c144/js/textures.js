/* しびれあしで おしょうこう — 実行時プロシージャルPBRテクスチャ生成モジュール（全10種・地面1024×1024、各素材512×512以上） */
(function () {
  'use strict';

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeCanvas(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  }

  function toTexture(canvas, isColor, repeatX, repeatY) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.anisotropy = 4;
    if (isColor) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  // 1. 畳表（い草織り目）テクスチャ 1024×1024
  function createTatamiTextures() {
    const size = 1024;
    const colC = makeCanvas(size), bumpC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), bump = bumpC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(101);

    col.fillStyle = '#8d9b58';
    col.fillRect(0, 0, size, size);
    bump.fillStyle = '#808080';
    bump.fillRect(0, 0, size, size);
    rough.fillStyle = '#b8b8b8';
    rough.fillRect(0, 0, size, size);

    // い草の横目織りと微細な色むら
    const reedH = 4;
    for (let y = 0; y < size; y += reedH) {
      const shade = (rand() - 0.5) * 20;
      const g = Math.max(95, Math.min(182, 154 + shade));
      const r = Math.max(85, Math.min(168, 138 + shade * 0.9));
      const b = Math.max(48, Math.min(112, 82 + shade * 0.6));
      col.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
      col.fillRect(0, y, size, reedH - 1);

      col.fillStyle = 'rgba(56, 66, 28, 0.34)';
      col.fillRect(0, y + reedH - 1, size, 1);

      bump.fillStyle = '#d4d4d4';
      bump.fillRect(0, y + 1, size, reedH - 2);
      bump.fillStyle = '#383838';
      bump.fillRect(0, y + reedH - 1, size, 1);

      const rv = (165 + (rand() - 0.5) * 34) | 0;
      rough.fillStyle = `rgb(${rv},${rv},${rv})`;
      rough.fillRect(0, y, size, reedH);
    }

    // 縦の経糸（たていと）筋
    for (let x = 0; x < size; x += 16) {
      col.fillStyle = 'rgba(68, 78, 36, 0.16)';
      col.fillRect(x, 0, 2, size);
      bump.fillStyle = 'rgba(40, 40, 40, 0.25)';
      bump.fillRect(x, 0, 2, size);
    }

    return {
      map: toTexture(colC, true, 1, 1),
      bumpMap: toTexture(bumpC, false, 1, 1),
      roughnessMap: toTexture(roughC, false, 1, 1)
    };
  }

  // 2. お堂の欅・檜木目（板床・柱・焼香台）テクスチャ 1024×1024
  function createTempleWoodTextures() {
    const size = 1024;
    const colC = makeCanvas(size), bumpC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), bump = bumpC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(202);

    col.fillStyle = '#5c351c';
    col.fillRect(0, 0, size, size);
    bump.fillStyle = '#808080';
    bump.fillRect(0, 0, size, size);
    rough.fillStyle = '#7c7c7c';
    rough.fillRect(0, 0, size, size);

    const plankW = 128;
    for (let px = 0; px < size; px += plankW) {
      const baseShift = (rand() - 0.5) * 24;
      col.fillStyle = `rgb(${(94 + baseShift) | 0},${(55 + baseShift * 0.65) | 0},${(29 + baseShift * 0.4) | 0})`;
      col.fillRect(px, 0, plankW - 2, size);

      // 木目曲線
      for (let i = 0; i < 38; i++) {
        const xOff = px + rand() * plankW;
        const amp = 4 + rand() * 14;
        const freq = 0.006 + rand() * 0.012;
        const phase = rand() * Math.PI * 2;
        col.strokeStyle = i % 3 === 0 ? 'rgba(42, 20, 9, 0.34)' : 'rgba(138, 86, 46, 0.22)';
        col.lineWidth = 1 + rand() * 2.2;
        bump.strokeStyle = i % 3 === 0 ? 'rgba(48, 48, 48, 0.35)' : 'rgba(195, 195, 195, 0.25)';
        bump.lineWidth = col.lineWidth;
        rough.strokeStyle = i % 2 === 0 ? 'rgba(155, 155, 155, 0.28)' : 'rgba(90, 90, 90, 0.28)';
        rough.lineWidth = col.lineWidth + 1;

        col.beginPath();
        bump.beginPath();
        rough.beginPath();
        for (let y = 0; y <= size; y += 16) {
          const xx = px + ((xOff - px + Math.sin(y * freq + phase) * amp + plankW) % (plankW - 3));
          if (y === 0) {
            col.moveTo(xx, y); bump.moveTo(xx, y); rough.moveTo(xx, y);
          } else {
            col.lineTo(xx, y); bump.lineTo(xx, y); rough.lineTo(xx, y);
          }
        }
        col.stroke();
        bump.stroke();
        rough.stroke();
      }

      // 板間の目地溝
      col.fillStyle = '#261307';
      col.fillRect(px + plankW - 3, 0, 3, size);
      bump.fillStyle = '#181818';
      bump.fillRect(px + plankW - 3, 0, 3, size);
      rough.fillStyle = '#dcdcdc';
      rough.fillRect(px + plankW - 3, 0, 3, size);
    }

    return {
      map: toTexture(colC, true, 2, 2),
      bumpMap: toTexture(bumpC, false, 2, 2),
      roughnessMap: toTexture(roughC, false, 2, 2)
    };
  }

  // 3. 和布・金襴ちりめん織り（座布団・着物・畳縁）テクスチャ 512×512
  function createBrocadeFabricTextures() {
    const size = 512;
    const colC = makeCanvas(size), bumpC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), bump = bumpC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(303);

    col.fillStyle = '#d8d2c9';
    col.fillRect(0, 0, size, size);
    bump.fillStyle = '#787878';
    bump.fillRect(0, 0, size, size);
    rough.fillStyle = '#c8c8c8';
    rough.fillRect(0, 0, size, size);

    // 細かなちりめん平織り糸目
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        const v = 198 + ((x + y) % 8 === 0 ? 22 : -16) + (rand() - 0.5) * 14;
        col.fillStyle = `rgb(${v | 0},${(v - 4) | 0},${(v - 10) | 0})`;
        col.fillRect(x, y, 3, 3);
        const bv = (x + y) % 8 === 0 ? 175 : 95;
        bump.fillStyle = `rgb(${bv},${bv},${bv})`;
        bump.fillRect(x, y, 3, 3);
      }
    }

    // 七宝つなぎ風の織り柄（白ベースなのでマテリアルcolor乗算で紫・藍・朱・衣色に染まる）
    const step = 64;
    col.strokeStyle = 'rgba(255, 248, 220, 0.42)';
    col.lineWidth = 2.4;
    bump.strokeStyle = 'rgba(235, 235, 235, 0.55)';
    bump.lineWidth = 2.4;
    rough.strokeStyle = 'rgba(130, 130, 130, 0.5)';
    rough.lineWidth = 2.4;

    for (let cy = 0; cy <= size; cy += step) {
      for (let cx = 0; cx <= size; cx += step) {
        col.beginPath(); col.arc(cx, cy, step * 0.5, 0, Math.PI * 2); col.stroke();
        bump.beginPath(); bump.arc(cx, cy, step * 0.5, 0, Math.PI * 2); bump.stroke();
        rough.beginPath(); rough.arc(cx, cy, step * 0.5, 0, Math.PI * 2); rough.stroke();
      }
    }

    return {
      map: toTexture(colC, true, 2, 2),
      bumpMap: toTexture(bumpC, false, 2, 2),
      roughnessMap: toTexture(roughC, false, 2, 2)
    };
  }

  // 4. 緋毛氈（赤い礼拝フェルト絨毯）テクスチャ 1024×1024
  function createRedMosenTextures() {
    const size = 1024;
    const colC = makeCanvas(size), bumpC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), bump = bumpC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(404);

    col.fillStyle = '#991f24';
    col.fillRect(0, 0, size, size);
    bump.fillStyle = '#808080';
    bump.fillRect(0, 0, size, size);
    rough.fillStyle = '#e0e0e0';
    rough.fillRect(0, 0, size, size);

    for (let i = 0; i < 18000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 4 + rand() * 10;
      const ang = rand() * Math.PI * 2;
      const bright = rand() > 0.5;
      col.strokeStyle = bright ? 'rgba(186, 46, 52, 0.28)' : 'rgba(92, 12, 16, 0.30)';
      col.lineWidth = 1.4;
      col.beginPath();
      col.moveTo(x, y);
      col.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      col.stroke();

      bump.strokeStyle = bright ? 'rgba(185, 185, 185, 0.35)' : 'rgba(70, 70, 70, 0.35)';
      bump.lineWidth = 1.4;
      bump.beginPath();
      bump.moveTo(x, y);
      bump.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      bump.stroke();
    }

    // 外周の織り縁ライン
    col.strokeStyle = '#681115';
    col.lineWidth = 22;
    col.strokeRect(18, 18, size - 36, size - 36);

    return {
      map: toTexture(colC, true, 1, 1),
      bumpMap: toTexture(bumpC, false, 2, 2),
      roughnessMap: toTexture(roughC, false, 2, 2)
    };
  }

  // 5. 彫金・槌目真鍮ゴールド（仏像・燭台・おりん・金具）テクスチャ 512×512
  function createGildedMetalTextures() {
    const size = 512;
    const colC = makeCanvas(size), bumpC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), bump = bumpC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(505);

    const grad = col.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#f0c456');
    grad.addColorStop(0.5, '#d8a232');
    grad.addColorStop(1, '#e8b949');
    col.fillStyle = grad;
    col.fillRect(0, 0, size, size);

    bump.fillStyle = '#848484';
    bump.fillRect(0, 0, size, size);
    rough.fillStyle = '#525252';
    rough.fillRect(0, 0, size, size);

    // 職人槌目ディンプルとヘアライン磨き筋
    for (let i = 0; i < 620; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 6 + rand() * 14;
      const rg = bump.createRadialGradient(x - r * 0.25, y - r * 0.25, 1, x, y, r);
      rg.addColorStop(0, 'rgba(205, 205, 205, 0.35)');
      rg.addColorStop(1, 'rgba(75, 75, 75, 0.0)');
      bump.fillStyle = rg;
      bump.beginPath(); bump.arc(x, y, r, 0, Math.PI * 2); bump.fill();

      col.fillStyle = i % 2 === 0 ? 'rgba(255, 236, 168, 0.14)' : 'rgba(150, 102, 18, 0.12)';
      col.beginPath(); col.arc(x, y, r * 0.85, 0, Math.PI * 2); col.fill();

      const rv = (58 + rand() * 42) | 0;
      rough.fillStyle = `rgba(${rv},${rv},${rv},0.28)`;
      rough.beginPath(); rough.arc(x, y, r, 0, Math.PI * 2); rough.fill();
    }

    return {
      map: toTexture(colC, true, 2, 2),
      bumpMap: toTexture(bumpC, false, 2, 2),
      roughnessMap: toTexture(roughC, false, 2, 2)
    };
  }

  // 6. 貫入釉薬・青磁陶器（大香炉・抹香鉢・花立・湯呑み・茶菓子皿）テクスチャ 512×512
  function createCeramicGlazeTextures() {
    const size = 512;
    const colC = makeCanvas(size), bumpC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), bump = bumpC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(606);

    const g = col.createLinearGradient(0, 0, 0, size);
    g.addColorStop(0, '#dfece2');
    g.addColorStop(0.65, '#bed4c5');
    g.addColorStop(1, '#9ab3a2');
    col.fillStyle = g;
    col.fillRect(0, 0, size, size);

    bump.fillStyle = '#888888';
    bump.fillRect(0, 0, size, size);
    rough.fillStyle = '#383838';
    rough.fillRect(0, 0, size, size);

    // ろくろ挽き横筋
    for (let y = 0; y < size; y += 6) {
      bump.fillStyle = y % 12 === 0 ? 'rgba(170,170,170,0.22)' : 'rgba(95,95,95,0.22)';
      bump.fillRect(0, y, size, 3);
    }

    // 貫入（細かな釉薬ヒビ模様）と鉄粉斑点
    col.strokeStyle = 'rgba(84, 102, 92, 0.24)';
    col.lineWidth = 1.1;
    bump.strokeStyle = 'rgba(55, 55, 55, 0.35)';
    bump.lineWidth = 1.1;
    for (let i = 0; i < 95; i++) {
      let x = rand() * size, y = rand() * size;
      col.beginPath(); bump.beginPath();
      col.moveTo(x, y); bump.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        x += (rand() - 0.5) * 48;
        y += (rand() - 0.5) * 48;
        col.lineTo(x, y); bump.lineTo(x, y);
      }
      col.stroke(); bump.stroke();
    }

    for (let i = 0; i < 420; i++) {
      const x = rand() * size, y = rand() * size;
      col.fillStyle = 'rgba(78, 64, 52, 0.26)';
      col.fillRect(x, y, 2, 2);
      rough.fillStyle = 'rgba(110, 110, 110, 0.35)';
      rough.fillRect(x, y, 3, 3);
    }

    return {
      map: toTexture(colC, true, 1, 1),
      bumpMap: toTexture(bumpC, false, 1, 1),
      roughnessMap: toTexture(roughC, false, 1, 1)
    };
  }

  // 7. 手漉き和紙＆竹ひご（丸提灯・障子）テクスチャ 512×512
  function createWashiPaperTextures() {
    const size = 512;
    const colC = makeCanvas(size), bumpC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), bump = bumpC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(707);

    col.fillStyle = '#fff1d0';
    col.fillRect(0, 0, size, size);
    bump.fillStyle = '#828282';
    bump.fillRect(0, 0, size, size);
    rough.fillStyle = '#b4b4b4';
    rough.fillRect(0, 0, size, size);

    // 楮（こうぞ）繊維
    for (let i = 0; i < 2400; i++) {
      const x = rand() * size, y = rand() * size;
      const a = rand() * Math.PI * 2, l = 6 + rand() * 18;
      col.strokeStyle = rand() > 0.3 ? 'rgba(255, 252, 244, 0.45)' : 'rgba(218, 186, 132, 0.32)';
      col.lineWidth = 1.2;
      col.beginPath(); col.moveTo(x, y); col.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); col.stroke();

      bump.strokeStyle = 'rgba(175, 175, 175, 0.3)';
      bump.lineWidth = 1.2;
      bump.beginPath(); bump.moveTo(x, y); bump.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); bump.stroke();
    }

    // 提灯の竹ひご横骨ライン
    for (let y = 16; y < size; y += 32) {
      col.fillStyle = 'rgba(168, 114, 54, 0.32)';
      col.fillRect(0, y, size, 3);
      bump.fillStyle = '#dcdcdc';
      bump.fillRect(0, y, size, 3);
    }

    return {
      map: toTexture(colC, true, 1, 1),
      bumpMap: toTexture(bumpC, false, 1, 1),
      roughnessMap: toTexture(roughC, false, 1, 1)
    };
  }

  // 8. 竹籠・籐編み（丸い手荷物カゴ）テクスチャ 512×512
  function createBambooWickerTextures() {
    const size = 512;
    const colC = makeCanvas(size), bumpC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), bump = bumpC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(808);

    col.fillStyle = '#8b6234';
    col.fillRect(0, 0, size, size);
    bump.fillStyle = '#404040';
    bump.fillRect(0, 0, size, size);
    rough.fillStyle = '#9e9e9e';
    rough.fillRect(0, 0, size, size);

    const cell = 16;
    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        const horiz = ((x / cell + y / cell) & 1) === 0;
        const shade = (rand() - 0.5) * 24;
        col.fillStyle = horiz
          ? `rgb(${(198 + shade) | 0},${(152 + shade * 0.8) | 0},${(86 + shade * 0.5) | 0})`
          : `rgb(${(172 + shade) | 0},${(126 + shade * 0.8) | 0},${(68 + shade * 0.5) | 0})`;
        if (horiz) {
          col.fillRect(x + 1, y + 3, cell - 2, cell - 6);
          bump.fillStyle = '#dcdcdc';
          bump.fillRect(x + 1, y + 3, cell - 2, cell - 6);
        } else {
          col.fillRect(x + 3, y + 1, cell - 6, cell - 2);
          bump.fillStyle = '#bcbcbc';
          bump.fillRect(x + 3, y + 1, cell - 6, cell - 2);
        }
      }
    }

    return {
      map: toTexture(colC, true, 2, 2),
      bumpMap: toTexture(bumpC, false, 2, 2),
      roughnessMap: toTexture(roughC, false, 2, 2)
    };
  }

  // 9. 漆喰・砂壁（お堂の壁面）テクスチャ 512×512
  function createPlasterWallTextures() {
    const size = 512;
    const colC = makeCanvas(size), bumpC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), bump = bumpC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(909);

    col.fillStyle = '#e4d5ba';
    col.fillRect(0, 0, size, size);
    bump.fillStyle = '#808080';
    bump.fillRect(0, 0, size, size);
    rough.fillStyle = '#d4d4d4';
    rough.fillRect(0, 0, size, size);

    for (let i = 0; i < 6500; i++) {
      const x = rand() * size, y = rand() * size, r = 1 + rand() * 3.2;
      const d = (rand() - 0.5) * 28;
      col.fillStyle = `rgba(${(220 + d) | 0},${(204 + d) | 0},${(176 + d) | 0},0.45)`;
      col.fillRect(x, y, r, r);
      const bv = (128 + d * 1.6) | 0;
      bump.fillStyle = `rgb(${bv},${bv},${bv})`;
      bump.fillRect(x, y, r, r);
    }

    return {
      map: toTexture(colC, true, 3, 2),
      bumpMap: toTexture(bumpC, false, 3, 2),
      roughnessMap: toTexture(roughC, false, 3, 2)
    };
  }

  // 10. 木彫こけし風・温かみのある肌＆香煙表面テクスチャ 512×512
  function createCraftDollTextures() {
    const size = 512;
    const colC = makeCanvas(size), bumpC = makeCanvas(size), roughC = makeCanvas(size);
    const col = colC.getContext('2d'), bump = bumpC.getContext('2d'), rough = roughC.getContext('2d');
    const rand = mulberry32(1010);

    col.fillStyle = '#f8e6d4';
    col.fillRect(0, 0, size, size);
    bump.fillStyle = '#808080';
    bump.fillRect(0, 0, size, size);
    rough.fillStyle = '#9a9a9a';
    rough.fillRect(0, 0, size, size);

    // ろくろ木地と和紙人形のような柔らかな微細凹凸
    for (let y = 0; y < size; y += 3) {
      const s = (rand() - 0.5) * 10;
      col.fillStyle = `rgba(${(248 + s) | 0},${(228 + s) | 0},${(210 + s) | 0},0.35)`;
      col.fillRect(0, y, size, 2);
      const bv = (128 + s * 2) | 0;
      bump.fillStyle = `rgb(${bv},${bv},${bv})`;
      bump.fillRect(0, y, size, 2);
    }
    for (let i = 0; i < 1800; i++) {
      const x = rand() * size, y = rand() * size, rad = 4 + rand() * 14;
      const rg = rough.createRadialGradient(x, y, 1, x, y, rad);
      rg.addColorStop(0, 'rgba(175,175,175,0.2)');
      rg.addColorStop(1, 'rgba(125,125,125,0)');
      rough.fillStyle = rg;
      rough.beginPath(); rough.arc(x, y, rad, 0, Math.PI * 2); rough.fill();
    }

    return {
      map: toTexture(colC, true, 1, 1),
      bumpMap: toTexture(bumpC, false, 1, 1),
      roughnessMap: toTexture(roughC, false, 1, 1)
    };
  }

  // 接触影（Contact AO）用ソフト放射グラデーション 512×512
  function createContactAOTexture() {
    const size = 512;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.49);
    g.addColorStop(0.0, 'rgba(20, 10, 4, 0.62)');
    g.addColorStop(0.55, 'rgba(24, 12, 5, 0.28)');
    g.addColorStop(1.0, 'rgba(24, 12, 5, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  window.ShibireTextures = {
    buildAll() {
      return {
        tatami: createTatamiTextures(),
        wood: createTempleWoodTextures(),
        brocade: createBrocadeFabricTextures(),
        mosen: createRedMosenTextures(),
        gold: createGildedMetalTextures(),
        ceramic: createCeramicGlazeTextures(),
        washi: createWashiPaperTextures(),
        bamboo: createBambooWickerTextures(),
        plaster: createPlasterWallTextures(),
        doll: createCraftDollTextures(),
        contactAO: createContactAOTexture()
      };
    }
  };
})();
