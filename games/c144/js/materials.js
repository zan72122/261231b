/* しびれあしで おしょうこう — 全マテリアル一元管理レジストリ（Three.js r128 Mesh / InstancedMesh 完全分離対応） */
(function () {
  'use strict';

  function createPMREMEnvironment(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileCubemapShader();

    const envScene = new THREE.Scene();
    // 寺院の温かい天井灯と障子採光を模した環境ドーム
    const domeGeo = new THREE.SphereGeometry(20, 24, 16);
    const pos = domeGeo.attributes.position;
    const colors = [];
    const cTop = new THREE.Color('#ffdca2');
    const cMid = new THREE.Color('#c88b52');
    const cBot = new THREE.Color('#3b2415');
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const ny = pos.getY(i) / 20;
      if (ny >= 0) {
        tmp.copy(cMid).lerp(cTop, Math.pow(ny, 0.7));
      } else {
        tmp.copy(cMid).lerp(cBot, Math.pow(-ny, 0.7));
      }
      colors.push(tmp.r, tmp.g, tmp.b);
    }
    domeGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const domeMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    // 金具や陶器に美しいハイライトを映す灯りパネル
    const panelGeo = new THREE.PlaneGeometry(6, 6);
    const panelMat = new THREE.MeshBasicMaterial({ color: 0xfff3cf, side: THREE.DoubleSide });
    const p1 = new THREE.Mesh(panelGeo, panelMat);
    p1.position.set(8, 9, 6);
    p1.lookAt(0, 0, 0);
    envScene.add(p1);

    const p2 = new THREE.Mesh(panelGeo, panelMat);
    p2.position.set(-8, 7, -6);
    p2.lookAt(0, 0, 0);
    envScene.add(p2);

    const rt = pmrem.fromScene(envScene, 0.04);
    // r128 必須：デフォルトフレームバッファへ確実に復帰
    renderer.setRenderTarget(null);
    domeGeo.dispose();
    domeMat.dispose();
    panelGeo.dispose();
    panelMat.dispose();
    pmrem.dispose();
    return rt.texture;
  }

  function buildMaterials(tex) {
    // 注意：Three.js r128 では通常 Mesh と InstancedMesh で同一 Material インスタンスを共有すると
    // シェーダーの USE_INSTANCING 定義が衝突するため、InstancedMesh 用は必ず別インスタンスとして生成する。
    const mats = {
      // --- 地面・建築（InstancedMesh 専用） ---
      tatamiSurfaceInstanced: new THREE.MeshStandardMaterial({
        color: 0xd9e0b8,
        map: tex.tatami.map,
        bumpMap: tex.tatami.bumpMap,
        bumpScale: 0.018,
        roughnessMap: tex.tatami.roughnessMap,
        roughness: 0.86,
        metalness: 0.02
      }),
      tatamiBeriInstanced: new THREE.MeshStandardMaterial({
        color: 0x264334,
        map: tex.brocade.map,
        bumpMap: tex.brocade.bumpMap,
        bumpScale: 0.012,
        roughnessMap: tex.brocade.roughnessMap,
        roughness: 0.78,
        metalness: 0.08
      }),
      templePillarInstanced: new THREE.MeshStandardMaterial({
        color: 0x8c5630,
        map: tex.wood.map,
        bumpMap: tex.wood.bumpMap,
        bumpScale: 0.022,
        roughnessMap: tex.wood.roughnessMap,
        roughness: 0.52,
        metalness: 0.05
      }),

      // --- 地面・建築（通常 Mesh 専用） ---
      hallWoodFloor: new THREE.MeshStandardMaterial({
        color: 0x7c4a27,
        map: tex.wood.map,
        bumpMap: tex.wood.bumpMap,
        bumpScale: 0.02,
        roughnessMap: tex.wood.roughnessMap,
        roughness: 0.48,
        metalness: 0.06
      }),
      darkLacquerWood: new THREE.MeshStandardMaterial({
        color: 0x3b1c10,
        map: tex.wood.map,
        bumpMap: tex.wood.bumpMap,
        bumpScale: 0.01,
        roughnessMap: tex.wood.roughnessMap,
        roughness: 0.28,
        metalness: 0.12
      }),
      warmHinokiWood: new THREE.MeshStandardMaterial({
        color: 0xc8965c,
        map: tex.wood.map,
        bumpMap: tex.wood.bumpMap,
        bumpScale: 0.015,
        roughnessMap: tex.wood.roughnessMap,
        roughness: 0.58,
        metalness: 0.04
      }),
      plasterWall: new THREE.MeshStandardMaterial({
        color: 0xeadbc2,
        map: tex.plaster.map,
        bumpMap: tex.plaster.bumpMap,
        bumpScale: 0.018,
        roughnessMap: tex.plaster.roughnessMap,
        roughness: 0.9,
        metalness: 0.01
      }),
      shojiWashi: new THREE.MeshStandardMaterial({
        color: 0xfff3d8,
        map: tex.washi.map,
        bumpMap: tex.washi.bumpMap,
        bumpScale: 0.008,
        roughnessMap: tex.washi.roughnessMap,
        roughness: 0.78,
        metalness: 0.0,
        emissive: 0xffd596,
        emissiveMap: tex.washi.map,
        emissiveIntensity: 0.34
      }),
      redMosenCarpet: new THREE.MeshStandardMaterial({
        color: 0xb5242a,
        map: tex.mosen.map,
        bumpMap: tex.mosen.bumpMap,
        bumpScale: 0.024,
        roughnessMap: tex.mosen.roughnessMap,
        roughness: 0.92,
        metalness: 0.02
      }),

      // --- 座布団（InstancedMesh 用 と 主役・礼用 Mesh 用を厳密分離） ---
      zabutonIndigoInstanced: new THREE.MeshStandardMaterial({
        color: 0x3b588c,
        map: tex.brocade.map,
        bumpMap: tex.brocade.bumpMap,
        bumpScale: 0.018,
        roughnessMap: tex.brocade.roughnessMap,
        roughness: 0.8,
        metalness: 0.05
      }),
      zabutonPlumInstanced: new THREE.MeshStandardMaterial({
        color: 0x7a3e6c,
        map: tex.brocade.map,
        bumpMap: tex.brocade.bumpMap,
        bumpScale: 0.018,
        roughnessMap: tex.brocade.roughnessMap,
        roughness: 0.8,
        metalness: 0.05
      }),
      zabutonMatchaInstanced: new THREE.MeshStandardMaterial({
        color: 0x4f7948,
        map: tex.brocade.map,
        bumpMap: tex.brocade.bumpMap,
        bumpScale: 0.018,
        roughnessMap: tex.brocade.roughnessMap,
        roughness: 0.8,
        metalness: 0.05
      }),
      zabutonHeroGold: new THREE.MeshStandardMaterial({
        color: 0xd9952e,
        map: tex.brocade.map,
        bumpMap: tex.brocade.bumpMap,
        bumpScale: 0.02,
        roughnessMap: tex.brocade.roughnessMap,
        roughness: 0.72,
        metalness: 0.14
      }),
      zabutonCeremonialPurple: new THREE.MeshStandardMaterial({
        color: 0x85358c,
        map: tex.brocade.map,
        bumpMap: tex.brocade.bumpMap,
        bumpScale: 0.02,
        roughnessMap: tex.brocade.roughnessMap,
        roughness: 0.74,
        metalness: 0.12
      }),

      // --- 仏具・金属・陶器・提灯・小物 ---
      gildedBrass: new THREE.MeshStandardMaterial({
        color: 0xf4c44e,
        map: tex.gold.map,
        bumpMap: tex.gold.bumpMap,
        bumpScale: 0.015,
        roughnessMap: tex.gold.roughnessMap,
        roughness: 0.26,
        metalness: 0.84
      }),
      lotusPetalGoldInstanced: new THREE.MeshStandardMaterial({
        color: 0xf2bf48,
        map: tex.gold.map,
        bumpMap: tex.gold.bumpMap,
        bumpScale: 0.014,
        roughnessMap: tex.gold.roughnessMap,
        roughness: 0.28,
        metalness: 0.82
      }),
      celadonCeramic: new THREE.MeshStandardMaterial({
        color: 0x9ec4b2,
        map: tex.ceramic.map,
        bumpMap: tex.ceramic.bumpMap,
        bumpScale: 0.014,
        roughnessMap: tex.ceramic.roughnessMap,
        roughness: 0.24,
        metalness: 0.1
      }),
      bronzeCenserCeramic: new THREE.MeshStandardMaterial({
        color: 0x5c7568,
        map: tex.ceramic.map,
        bumpMap: tex.ceramic.bumpMap,
        bumpScale: 0.018,
        roughnessMap: tex.ceramic.roughnessMap,
        roughness: 0.3,
        metalness: 0.28
      }),
      incenseAshBed: new THREE.MeshStandardMaterial({
        color: 0xd8d2c5,
        map: tex.plaster.map,
        bumpMap: tex.plaster.bumpMap,
        bumpScale: 0.025,
        roughnessMap: tex.plaster.roughnessMap,
        roughness: 0.96,
        metalness: 0.0
      }),
      warmCreamCeramic: new THREE.MeshStandardMaterial({
        color: 0xf2e4cc,
        map: tex.ceramic.map,
        bumpMap: tex.ceramic.bumpMap,
        bumpScale: 0.012,
        roughnessMap: tex.ceramic.roughnessMap,
        roughness: 0.28,
        metalness: 0.06
      }),
      chochinWashi: new THREE.MeshStandardMaterial({
        color: 0xffe6b3,
        map: tex.washi.map,
        bumpMap: tex.washi.bumpMap,
        bumpScale: 0.015,
        roughnessMap: tex.washi.roughnessMap,
        roughness: 0.72,
        metalness: 0.0,
        emissive: 0xffaa3b,
        emissiveMap: tex.washi.map,
        emissiveIntensity: 0.72
      }),
      bambooBasket: new THREE.MeshStandardMaterial({
        color: 0xc99654,
        map: tex.bamboo.map,
        bumpMap: tex.bamboo.bumpMap,
        bumpScale: 0.025,
        roughnessMap: tex.bamboo.roughnessMap,
        roughness: 0.76,
        metalness: 0.03
      }),
      juzuPouchSilk: new THREE.MeshStandardMaterial({
        color: 0xb84a62,
        map: tex.brocade.map,
        bumpMap: tex.brocade.bumpMap,
        bumpScale: 0.015,
        roughnessMap: tex.brocade.roughnessMap,
        roughness: 0.68,
        metalness: 0.1
      }),
      blossomFlowerInstanced: new THREE.MeshStandardMaterial({
        color: 0xff8da6,
        map: tex.doll.map,
        bumpMap: tex.doll.bumpMap,
        bumpScale: 0.01,
        roughnessMap: tex.doll.roughnessMap,
        roughness: 0.62,
        metalness: 0.02
      }),
      leafGreen: new THREE.MeshStandardMaterial({
        color: 0x4b8f4c,
        map: tex.tatami.map,
        bumpMap: tex.tatami.bumpMap,
        bumpScale: 0.01,
        roughnessMap: tex.tatami.roughnessMap,
        roughness: 0.65,
        metalness: 0.03
      }),

      // --- 人物キャラクター（主人公・お坊さん・参列者27人） ---
      characterSkin: new THREE.MeshStandardMaterial({
        color: 0xffdfc4,
        map: tex.doll.map,
        bumpMap: tex.doll.bumpMap,
        bumpScale: 0.006,
        roughnessMap: tex.doll.roughnessMap,
        roughness: 0.64,
        metalness: 0.02
      }),
      cheekBlush: new THREE.MeshStandardMaterial({
        color: 0xff868e,
        map: tex.doll.map,
        roughnessMap: tex.doll.roughnessMap,
        roughness: 0.68,
        metalness: 0.0
      }),
      characterHairDark: new THREE.MeshStandardMaterial({
        color: 0x33241d,
        map: tex.wood.map,
        bumpMap: tex.wood.bumpMap,
        bumpScale: 0.008,
        roughnessMap: tex.wood.roughnessMap,
        roughness: 0.58,
        metalness: 0.04
      }),
      characterHairSilver: new THREE.MeshStandardMaterial({
        color: 0xd8d5cf,
        map: tex.brocade.map,
        bumpMap: tex.brocade.bumpMap,
        bumpScale: 0.008,
        roughnessMap: tex.brocade.roughnessMap,
        roughness: 0.66,
        metalness: 0.04
      }),
      heroKimonoCoral: new THREE.MeshStandardMaterial({
        color: 0xf06553,
        map: tex.brocade.map,
        bumpMap: tex.brocade.bumpMap,
        bumpScale: 0.016,
        roughnessMap: tex.brocade.roughnessMap,
        roughness: 0.72,
        metalness: 0.06
      }),
      heroHakamaTeal: new THREE.MeshStandardMaterial({
        color: 0x2a6f78,
        map: tex.brocade.map,
        bumpMap: tex.brocade.bumpMap,
        bumpScale: 0.016,
        roughnessMap: tex.brocade.roughnessMap,
        roughness: 0.76,
        metalness: 0.05
      }),
      whiteTabiSocks: new THREE.MeshStandardMaterial({
        color: 0xfaf6ee,
        map: tex.brocade.map,
        bumpMap: tex.brocade.bumpMap,
        bumpScale: 0.008,
        roughnessMap: tex.brocade.roughnessMap,
        roughness: 0.82,
        metalness: 0.0
      }),
      monkRobeSaffron: new THREE.MeshStandardMaterial({
        color: 0xd98726,
        map: tex.brocade.map,
        bumpMap: tex.brocade.bumpMap,
        bumpScale: 0.018,
        roughnessMap: tex.brocade.roughnessMap,
        roughness: 0.7,
        metalness: 0.1
      }),
      monkKesaBrocade: new THREE.MeshStandardMaterial({
        color: 0x6f2d75,
        map: tex.brocade.map,
        bumpMap: tex.brocade.bumpMap,
        bumpScale: 0.018,
        roughnessMap: tex.brocade.roughnessMap,
        roughness: 0.66,
        metalness: 0.18
      }),
      attendeeGarmentNavy: new THREE.MeshStandardMaterial({
        color: 0x35486b,
        map: tex.brocade.map,
        bumpMap: tex.brocade.bumpMap,
        bumpScale: 0.015,
        roughnessMap: tex.brocade.roughnessMap,
        roughness: 0.78,
        metalness: 0.04
      }),
      attendeeGarmentOlive: new THREE.MeshStandardMaterial({
        color: 0x5c6e46,
        map: tex.brocade.map,
        bumpMap: tex.brocade.bumpMap,
        bumpScale: 0.015,
        roughnessMap: tex.brocade.roughnessMap,
        roughness: 0.78,
        metalness: 0.04
      }),
      attendeeGarmentPlum: new THREE.MeshStandardMaterial({
        color: 0x784864,
        map: tex.brocade.map,
        bumpMap: tex.brocade.bumpMap,
        bumpScale: 0.015,
        roughnessMap: tex.brocade.roughnessMap,
        roughness: 0.78,
        metalness: 0.04
      }),
      attendeeGarmentAmber: new THREE.MeshStandardMaterial({
        color: 0x9c6538,
        map: tex.brocade.map,
        bumpMap: tex.brocade.bumpMap,
        bumpScale: 0.015,
        roughnessMap: tex.brocade.roughnessMap,
        roughness: 0.78,
        metalness: 0.04
      }),

      // --- 線香・煙だま・ビリビリ波紋・灯火・接触影（エフェクト系） ---
      incenseStickGreen: new THREE.MeshStandardMaterial({
        color: 0x5c8a58,
        map: tex.tatami.map,
        bumpMap: tex.tatami.bumpMap,
        bumpScale: 0.008,
        roughnessMap: tex.tatami.roughnessMap,
        roughness: 0.85,
        metalness: 0.0
      }),
      incenseEmberTip: new THREE.MeshStandardMaterial({
        color: 0xff6b2b,
        map: tex.doll.map,
        roughnessMap: tex.doll.roughnessMap,
        roughness: 0.5,
        emissive: 0xff5514,
        emissiveIntensity: 1.35
      }),
      candleFlame: new THREE.MeshStandardMaterial({
        color: 0xfff3b0,
        map: tex.washi.map,
        roughnessMap: tex.washi.roughnessMap,
        roughness: 0.3,
        emissive: 0xffa826,
        emissiveIntensity: 1.5
      }),
      smokeCloudWhite: new THREE.MeshStandardMaterial({
        color: 0xfffaf2,
        map: tex.doll.map,
        bumpMap: tex.doll.bumpMap,
        bumpScale: 0.012,
        roughnessMap: tex.doll.roughnessMap,
        roughness: 0.88,
        metalness: 0.0,
        emissive: 0xffe8c8,
        emissiveIntensity: 0.24,
        transparent: true,
        opacity: 0.9
      }),
      smokeCloudGold: new THREE.MeshStandardMaterial({
        color: 0xffe596,
        map: tex.doll.map,
        bumpMap: tex.doll.bumpMap,
        bumpScale: 0.012,
        roughnessMap: tex.doll.roughnessMap,
        roughness: 0.72,
        metalness: 0.12,
        emissive: 0xffb838,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.92
      }),
      smokeCloudPink: new THREE.MeshStandardMaterial({
        color: 0xffbfd0,
        map: tex.doll.map,
        bumpMap: tex.doll.bumpMap,
        bumpScale: 0.012,
        roughnessMap: tex.doll.roughnessMap,
        roughness: 0.82,
        metalness: 0.04,
        emissive: 0xff85a8,
        emissiveIntensity: 0.32,
        transparent: true,
        opacity: 0.9
      }),
      wobbleRippleYellow: new THREE.MeshStandardMaterial({
        color: 0xffe048,
        map: tex.washi.map,
        roughnessMap: tex.washi.roughnessMap,
        roughness: 0.45,
        emissive: 0xffbe1e,
        emissiveIntensity: 0.85,
        transparent: true,
        opacity: 0.82
      }),
      wobbleRippleCyan: new THREE.MeshStandardMaterial({
        color: 0x6ce8ff,
        map: tex.washi.map,
        roughnessMap: tex.washi.roughnessMap,
        roughness: 0.45,
        emissive: 0x2ec8f5,
        emissiveIntensity: 0.8,
        transparent: true,
        opacity: 0.78
      }),
      orinSoundWaveGold: new THREE.MeshStandardMaterial({
        color: 0xffe484,
        map: tex.gold.map,
        roughnessMap: tex.gold.roughnessMap,
        roughness: 0.35,
        emissive: 0xffc640,
        emissiveIntensity: 0.95,
        transparent: true,
        opacity: 0.7
      }),

      // 接触影（Contact AO）：InstancedMesh 用 と 単体動的 Mesh 用を分離
      contactAOInstanced: new THREE.MeshBasicMaterial({
        map: tex.contactAO,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        toneMapped: false,
        fog: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
      }),
      contactAOSingle: new THREE.MeshBasicMaterial({
        map: tex.contactAO,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        toneMapped: false,
        fog: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
      }),

      // 空グラデーション背景ドーム（頂点カラーグラデーション）
      skyGradientDome: new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.BackSide,
        fog: false,
        toneMapped: false
      })
    };

    return mats;
  }

  window.ShibireMaterials = {
    createPMREMEnvironment,
    buildMaterials
  };
})();

/*
================================================================================
【全マテリアル・使用テクスチャマップ対応表（Material-Map Correspondence Table）】
※ 本プロジェクト内で生成・使用する全49種類のマテリアルを漏れなく記載
--------------------------------------------------------------------------------
1.  tatamiSurfaceInstanced    (InstancedMesh: 畳表30枚)           : map=tatami(1024), bumpMap=tatami(1024), roughnessMap=tatami(1024)
2.  tatamiBeriInstanced       (InstancedMesh: 畳縁60本)           : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
3.  templePillarInstanced     (InstancedMesh: お堂の丸柱・梁)     : map=wood(1024), bumpMap=wood(1024), roughnessMap=wood(1024)
4.  hallWoodFloor             (Mesh: お堂外周の板張り床・縁側)    : map=wood(1024), bumpMap=wood(1024), roughnessMap=wood(1024)
5.  darkLacquerWood           (Mesh: 焼香台・脇机・須弥壇・おりん台): map=wood(1024), bumpMap=wood(1024), roughnessMap=wood(1024)
6.  warmHinokiWood            (Mesh: 障子桟・天井格子・賽銭縁枠)  : map=wood(1024), bumpMap=wood(1024), roughnessMap=wood(1024)
7.  plasterWall               (Mesh: お堂奥壁・袖壁)              : map=plaster(512), bumpMap=plaster(512), roughnessMap=plaster(512)
8.  shojiWashi                (Mesh: 採光障子和紙パネル)          : map=washi(512), bumpMap=washi(512), roughnessMap=washi(512), emissiveMap=washi(512)
9.  redMosenCarpet            (Mesh: 第3段階の赤い毛氈1枚)        : map=mosen(1024), bumpMap=mosen(1024), roughnessMap=mosen(1024)
10. zabutonIndigoInstanced    (InstancedMesh: 藍色座布団群)       : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
11. zabutonPlumInstanced      (InstancedMesh: 梅紫座布団群)       : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
12. zabutonMatchaInstanced    (InstancedMesh: 抹茶色座布団群)     : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
13. zabutonHeroGold           (Mesh: 主人公の出発座布団1枚)       : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
14. zabutonCeremonialPurple   (Mesh: 第3段階の礼用座布団1枚)      : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
15. gildedBrass               (Mesh: 金色の仏像・光背・燭台2本・おりん・金具): map=gold(512), bumpMap=gold(512), roughnessMap=gold(512)
16. lotusPetalGoldInstanced   (InstancedMesh: 仏像蓮華座の花弁群) : map=gold(512), bumpMap=gold(512), roughnessMap=gold(512)
17. celadonCeramic            (Mesh: 花立2基・抹香鉢1個・湯呑み6個): map=ceramic(512), bumpMap=ceramic(512), roughnessMap=ceramic(512)
18. bronzeCenserCeramic       (Mesh: 大香炉1個)                   : map=ceramic(512), bumpMap=ceramic(512), roughnessMap=ceramic(512)
19. incenseAshBed             (Mesh: 香炉内の灰・抹香表面)        : map=plaster(512), bumpMap=plaster(512), roughnessMap=plaster(512)
20. warmCreamCeramic          (Mesh: 丸い茶菓子皿2枚・和菓子・ろうそく本体): map=ceramic(512), bumpMap=ceramic(512), roughnessMap=ceramic(512)
21. chochinWashi              (Mesh: 天井の丸提灯4個)             : map=washi(512), bumpMap=washi(512), roughnessMap=washi(512), emissiveMap=washi(512)
22. bambooBasket              (Mesh: 丸い手荷物カゴ4個)           : map=bamboo(512), bumpMap=bamboo(512), roughnessMap=bamboo(512)
23. juzuPouchSilk             (Mesh: 数珠袋3個・りん布団)         : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
24. blossomFlowerInstanced    (InstancedMesh: 花立の生花花弁群)   : map=doll(512), bumpMap=doll(512), roughnessMap=doll(512)
25. leafGreen                 (Mesh: 花立の茎葉)                  : map=tatami(1024), bumpMap=tatami(1024), roughnessMap=tatami(1024)
26. characterSkin             (Mesh: 主人公・お坊さん・参列者の頭部・手・眉目): map=doll(512), bumpMap=doll(512), roughnessMap=doll(512)
27. cheekBlush                (Mesh: キャラクターの丸ほっぺ)      : map=doll(512), roughnessMap=doll(512)
28. characterHairDark         (Mesh: 黒茶髪・眉・瞳パーツ)        : map=wood(1024), bumpMap=wood(1024), roughnessMap=wood(1024)
29. characterHairSilver       (Mesh: 年配参列者の銀髪パーツ)      : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
30. heroKimonoCoral           (Mesh: 主人公の羽織・上衣)          : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
31. heroHakamaTeal            (Mesh: 主人公の袴・脚部)            : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
32. whiteTabiSocks            (Mesh: 主人公・参列者の白足袋)      : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
33. monkRobeSaffron           (Mesh: お坊さん1人の衣)             : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
34. monkKesaBrocade           (Mesh: お坊さん1人の五条袈裟)       : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
35. attendeeGarmentNavy       (Mesh: 参列者着物・礼服 紺系)       : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
36. attendeeGarmentOlive      (Mesh: 参列者着物 鶯茶系)           : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
37. attendeeGarmentPlum       (Mesh: 参列者着物 紅梅系)           : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
38. attendeeGarmentAmber      (Mesh: 参列者着物 琥珀茶系)         : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
39. incenseStickGreen         (Mesh: 線香1本)                     : map=tatami(1024), bumpMap=tatami(1024), roughnessMap=tatami(1024)
40. incenseEmberTip           (Mesh: 線香先端の灯火)              : map=doll(512), roughnessMap=doll(512), emissive=#ff5514
41. candleFlame               (Mesh: 燭台ろうそくの炎2個)         : map=washi(512), roughnessMap=washi(512), emissive=#ffa826
42. smokeCloudWhite           (Mesh: 運ぶ煙だま・小煙リング・湯気): map=doll(512), bumpMap=doll(512), roughnessMap=doll(512)
43. smokeCloudGold            (Mesh: 大成功時の金色蓮華煙リング)  : map=doll(512), bumpMap=doll(512), roughnessMap=doll(512)
44. smokeCloudPink            (Mesh: 大成功時の桃色花びら煙雲)    : map=doll(512), bumpMap=doll(512), roughnessMap=doll(512)
45. wobbleRippleYellow        (Mesh: 足元のぐらぐら波紋リング黄)  : map=washi(512), roughnessMap=washi(512), emissive=#ffbe1e
46. wobbleRippleCyan          (Mesh: 足元のぐらぐら波紋リング水色): map=washi(512), roughnessMap=washi(512), emissive=#2ec8f5
47. orinSoundWaveGold         (Mesh: おりん共鳴音波リング)        : map=gold(512), roughnessMap=gold(512), emissive=#ffc640
48. contactAOInstanced        (InstancedMesh: 静物群の接地接触影) : map=contactAO(512 radial alpha)
49. contactAOSingle           (Mesh: 主人公・動的参列者の接触影)  : map=contactAO(512 radial alpha)
50. skyGradientDome           (Mesh: 遠景の空グラデーション天球)  : vertexColors(3段空色グラデーション)
================================================================================
*/
