/* しびれあしで おしょうこう 3D — 全マテリアル一元管理レジストリ
 * 明暗コントラスト型PMREM環境マップ・素材別反射階層（金箔/黒漆クリアコート/拭漆板床/い草/正絹ちりめん/紬/金襴/和紙透過）・
 * Three.js r128 Mesh / InstancedMesh 完全分離対応（全80マテリアル）
 */
(function () {
  'use strict';

  function createPMREMEnvironment(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileCubemapShader();

    const envScene = new THREE.Scene();

    // 上半球（格天井側 #1a0f08）・下半球（床側 #140b06）を深く締め、水平帯（|ny|<0.28）のみ飴色 #6e4320 とした明暗コントラスト天球
    const domeGeo = new THREE.SphereGeometry(20, 32, 24);
    const pos = domeGeo.attributes.position;
    const colors = [];
    const cTop = new THREE.Color('#1a0f08');
    const cMid = new THREE.Color('#6e4320');
    const cBot = new THREE.Color('#140b06');
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const ny = pos.getY(i) / 20;
      const absY = Math.abs(ny);
      if (absY <= 0.28) {
        const band = 1.0 - (absY / 0.28);
        const edgeCol = ny >= 0 ? cTop : cBot;
        tmp.copy(edgeCol).lerp(cMid, Math.pow(band, 0.85));
      } else {
        tmp.copy(ny > 0 ? cTop : cBot);
      }
      colors.push(tmp.r, tmp.g, tmp.b);
    }
    domeGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const domeMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    // 本金箔・黒漆・青磁釉薬に鋭く神々しいハイライトを映し込む高輝度灯火パネル 6枚
    const lampGeo = new THREE.PlaneGeometry(2.8, 2.8);
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe8a6, side: THREE.DoubleSide });
    const lampCoords = [
      [-6, 5, -4], [6, 5, -4],
      [-8, 3,  2], [8, 3,  2],
      [ 0, 7, -2], [0, 2,  6]
    ];
    const tempMeshes = [];
    lampCoords.forEach(([x, y, z]) => {
      const m = new THREE.Mesh(lampGeo, lampMat);
      m.position.set(x, y, z);
      m.lookAt(0, 1.2, -2);
      envScene.add(m);
      tempMeshes.push(m);
    });

    // 側面の雪見障子採光スリットパネル 2枚
    const slitGeo = new THREE.PlaneGeometry(8.0, 2.2);
    const slitMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, side: THREE.DoubleSide });
    [[-14, 2.5, 0], [14, 2.5, 0]].forEach(([x, y, z]) => {
      const m = new THREE.Mesh(slitGeo, slitMat);
      m.position.set(x, y, z);
      m.lookAt(0, 1.4, 0);
      envScene.add(m);
      tempMeshes.push(m);
    });

    const rt = pmrem.fromScene(envScene, 0.035);
    // Three.js r128 必須：デフォルトフレームバッファへ確実に復帰
    renderer.setRenderTarget(null);

    domeGeo.dispose();
    domeMat.dispose();
    lampGeo.dispose();
    lampMat.dispose();
    slitGeo.dispose();
    slitMat.dispose();
    pmrem.dispose();
    return rt.texture;
  }

  function buildMaterials(tex) {
    const v2 = (s) => new THREE.Vector2(s, s);

    // Three.js r128 厳格ルール：InstancedMesh 用マテリアルと通常 Mesh 用マテリアルは絶対に共有しない
    const mats = {
      // =======================================================================
      // A. InstancedMesh 専用マテリアル群（全18種）
      // =======================================================================
      // 1. 畳表（30枚・目向き交互反射対応）
      tatamiSurfaceInstanced: new THREE.MeshStandardMaterial({
        color: 0xebe8d5,
        map: tex.tatami.map,
        normalMap: tex.tatami.normalMap,
        normalScale: v2(1.15),
        roughnessMap: tex.tatami.roughnessMap,
        roughness: 0.88,
        metalness: 0.02,
        envMapIntensity: 0.28
      }),
      // 2. 畳縁（60本・亀甲菱小菊金襴）
      tatamiBeriInstanced: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex.tatamiBeri.map,
        normalMap: tex.tatamiBeri.normalMap,
        normalScale: v2(0.95),
        roughnessMap: tex.tatamiBeri.roughnessMap,
        roughness: 0.82,
        metalness: 0.16,
        envMapIntensity: 0.44
      }),
      // 3. 丸柱・頭貫・虹梁・組物（通し柾目古材）
      templePillarInstanced: new THREE.MeshStandardMaterial({
        color: 0x9c6840,
        map: tex.pillarWood.map,
        normalMap: tex.pillarWood.normalMap,
        normalScale: v2(0.95),
        roughnessMap: tex.pillarWood.roughnessMap,
        roughness: 0.48,
        metalness: 0.05,
        envMapIntensity: 0.52
      }),
      // 4. 柱足元の礎盤（黒欅・御影礎石）
      pillarPlinthInstanced: new THREE.MeshStandardMaterial({
        color: 0x2c1b12,
        map: tex.stoneGranite.map,
        normalMap: tex.stoneGranite.normalMap,
        normalScale: v2(0.85),
        roughnessMap: tex.stoneGranite.roughnessMap,
        roughness: 0.62,
        metalness: 0.08,
        envMapIntensity: 0.42
      }),
      // 5. 柱根巻銅金具・建築錺金具
      pillarCollarBrassInstanced: new THREE.MeshStandardMaterial({
        color: 0xb8863b,
        map: tex.hammeredBrass.map,
        normalMap: tex.hammeredBrass.normalMap,
        normalScale: v2(0.8),
        roughnessMap: tex.hammeredBrass.roughnessMap,
        roughness: 0.36,
        metalness: 0.82,
        envMapIntensity: 1.15
      }),
      // 6. 格天井の立体格縁（煤竹黒杉）
      cofferedCeilingInstanced: new THREE.MeshStandardMaterial({
        color: 0x2b170b,
        map: tex.pillarWood.map,
        normalMap: tex.pillarWood.normalMap,
        normalScale: v2(0.75),
        roughnessMap: tex.pillarWood.roughnessMap,
        roughness: 0.76,
        metalness: 0.03,
        envMapIntensity: 0.16
      }),
      // 7. 組子障子桟・筬欄間・軒垂木（檜白木〜飴色檜）
      shojiFrameInstanced: new THREE.MeshStandardMaterial({
        color: 0xb5804a,
        map: tex.pillarWood.map,
        normalMap: tex.pillarWood.normalMap,
        normalScale: v2(0.7),
        roughnessMap: tex.pillarWood.roughnessMap,
        roughness: 0.58,
        metalness: 0.03,
        envMapIntensity: 0.30
      }),
      // 8. 参列者座布団（濃藍金襴）
      zabutonIndigoInstanced: new THREE.MeshStandardMaterial({
        color: 0x263c66,
        map: tex.kinranBrocade.map,
        normalMap: tex.kinranBrocade.normalMap,
        normalScale: v2(0.9),
        roughnessMap: tex.kinranBrocade.roughnessMap,
        roughness: 0.78,
        metalness: 0.10,
        envMapIntensity: 0.42
      }),
      // 9. 参列者座布団（深蘇芳梅紫金襴）
      zabutonPlumInstanced: new THREE.MeshStandardMaterial({
        color: 0x61284e,
        map: tex.kinranBrocade.map,
        normalMap: tex.kinranBrocade.normalMap,
        normalScale: v2(0.9),
        roughnessMap: tex.kinranBrocade.roughnessMap,
        roughness: 0.78,
        metalness: 0.10,
        envMapIntensity: 0.42
      }),
      // 10. 参列者座布団（老竹抹茶金襴）
      zabutonMatchaInstanced: new THREE.MeshStandardMaterial({
        color: 0x385933,
        map: tex.kinranBrocade.map,
        normalMap: tex.kinranBrocade.normalMap,
        normalScale: v2(0.9),
        roughnessMap: tex.kinranBrocade.roughnessMap,
        roughness: 0.78,
        metalness: 0.10,
        envMapIntensity: 0.42
      }),
      // 11. 仏像多段蓮華座の花弁群（54枚・彫金真鍮金箔）
      lotusPetalGoldInstanced: new THREE.MeshStandardMaterial({
        color: 0xe4ae38,
        map: tex.hammeredBrass.map,
        normalMap: tex.hammeredBrass.normalMap,
        normalScale: v2(0.85),
        roughnessMap: tex.hammeredBrass.roughnessMap,
        roughness: 0.30,
        metalness: 0.86,
        envMapIntensity: 1.48
      }),
      // 12. 仏像頭部の渦巻き螺髪54粒（古色金箔）
      buddhaRahotsuInstanced: new THREE.MeshStandardMaterial({
        color: 0xd9a432,
        map: tex.goldLeaf.map,
        normalMap: tex.goldLeaf.normalMap,
        normalScale: v2(0.9),
        roughnessMap: tex.goldLeaf.roughnessMap,
        roughness: 0.26,
        metalness: 0.88,
        envMapIntensity: 1.50
      }),
      // 13. 花立の12弁立体菊花36輪（白・黄・薄紅の3色インスタンスカラー対応）
      blossomFlowerInstanced: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex.doll.map,
        normalMap: tex.doll.normalMap,
        normalScale: v2(0.65),
        roughnessMap: tex.doll.roughnessMap,
        roughness: 0.64,
        metalness: 0.02,
        envMapIntensity: 0.32
      }),
      // 14. 花立の榊・樒の反り葉16枚
      sakakiLeafInstanced: new THREE.MeshStandardMaterial({
        color: 0x2b5e2e,
        map: tex.tatami.map,
        normalMap: tex.tatami.normalMap,
        normalScale: v2(0.45),
        roughnessMap: tex.tatami.roughnessMap,
        roughness: 0.48,
        metalness: 0.04,
        envMapIntensity: 0.42
      }),
      // 15. 境内庭園の石灯籠・飛石（白川御影石）
      gardenStoneInstanced: new THREE.MeshStandardMaterial({
        color: 0x9c968c,
        map: tex.stoneGranite.map,
        normalMap: tex.stoneGranite.normalMap,
        normalScale: v2(1.1),
        roughnessMap: tex.stoneGranite.roughnessMap,
        roughness: 0.88,
        metalness: 0.02,
        envMapIntensity: 0.24
      }),
      // 16. 境内庭園の庭松・紅葉の幹枝
      gardenTrunkInstanced: new THREE.MeshStandardMaterial({
        color: 0x452b1a,
        map: tex.pillarWood.map,
        normalMap: tex.pillarWood.normalMap,
        normalScale: v2(1.1),
        roughnessMap: tex.pillarWood.roughnessMap,
        roughness: 0.84,
        metalness: 0.02,
        envMapIntensity: 0.22
      }),
      // 17. 境内庭園の松葉・紅葉葉層（インスタンスカラーで深緑松／深紅・琥珀紅葉を描き分け）
      gardenFoliageInstanced: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex.mosen.map,
        normalMap: tex.mosen.normalMap,
        normalScale: v2(0.95),
        roughnessMap: tex.mosen.roughnessMap,
        roughness: 0.86,
        metalness: 0.02,
        envMapIntensity: 0.25
      }),
      // 18. 境内庭園の青竹24本
      gardenBambooInstanced: new THREE.MeshStandardMaterial({
        color: 0x3d6634,
        map: tex.pillarWood.map,
        normalMap: tex.pillarWood.normalMap,
        normalScale: v2(0.5),
        roughnessMap: tex.pillarWood.roughnessMap,
        roughness: 0.42,
        metalness: 0.04,
        envMapIntensity: 0.44
      }),
      // 19. 静物・卓上仏具の乗算接地影（MultiplyBlending）
      contactAOInstanced: new THREE.MeshBasicMaterial({
        map: tex.contactAO,
        blending: THREE.MultiplyBlending,
        transparent: true,
        premultipliedAlpha: false,
        depthWrite: false,
        toneMapped: false,
        fog: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
      }),

      // =======================================================================
      // B. 通常 Mesh 専用マテリアル群（全61種）
      // =======================================================================
      // 20. 拭漆・蝋引き欅板床（クリアコート鏡面艶＋歩行傷法線）
      hallWoodFloor: new THREE.MeshPhysicalMaterial({
        color: 0x7a4828,
        map: tex.woodFloor.map,
        normalMap: tex.woodFloor.normalMap,
        normalScale: v2(0.85),
        roughnessMap: tex.woodFloor.roughnessMap,
        roughness: 0.36,
        metalness: 0.04,
        clearcoat: 0.42,
        clearcoatRoughness: 0.26,
        envMapIntensity: 0.88
      }),
      // 21. 畳寄せ・内陣上がり框（黒光り欅拭漆クリアコート）
      kamachiWood: new THREE.MeshPhysicalMaterial({
        color: 0x2c1509,
        map: tex.pillarWood.map,
        normalMap: tex.pillarWood.normalMap,
        normalScale: v2(0.7),
        roughnessMap: tex.pillarWood.roughnessMap,
        roughness: 0.24,
        metalness: 0.05,
        clearcoat: 0.68,
        clearcoatRoughness: 0.16,
        envMapIntensity: 1.12
      }),
      // 22. 黒漆・溜塗（須弥壇・焼香台・脇机・おりん台・来迎柱・天蓋枠）
      darkLacquerWood: new THREE.MeshPhysicalMaterial({
        color: 0x1a0a05,
        map: tex.urushiLacquer.map,
        normalMap: tex.urushiLacquer.normalMap,
        normalScale: v2(0.55),
        roughnessMap: tex.urushiLacquer.roughnessMap,
        roughness: 0.14,
        metalness: 0.06,
        clearcoat: 0.92,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.45
      }),
      // 23. 朱漆（須弥壇格狭間パネル・高杯・天蓋彫刻差し色）
      vermilionLacquerWood: new THREE.MeshPhysicalMaterial({
        color: 0x6e140e,
        map: tex.urushiLacquer.map,
        normalMap: tex.urushiLacquer.normalMap,
        normalScale: v2(0.55),
        roughnessMap: tex.urushiLacquer.roughnessMap,
        roughness: 0.14,
        metalness: 0.06,
        clearcoat: 0.92,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.45
      }),
      // 24. 檜造作材（障子腰板・濡れ縁・賽銭箱・前景鴨居）
      warmHinokiWood: new THREE.MeshStandardMaterial({
        color: 0xb27e49,
        map: tex.pillarWood.map,
        normalMap: tex.pillarWood.normalMap,
        normalScale: v2(0.8),
        roughnessMap: tex.pillarWood.roughnessMap,
        roughness: 0.56,
        metalness: 0.04,
        envMapIntensity: 0.32
      }),
      // 25. 格天井鏡板・脇陣暗部（深い煤杉暗色 L < 0.10）
      ceilingDarkCedar: new THREE.MeshStandardMaterial({
        color: 0x1c0f07,
        map: tex.pillarWood.map,
        normalMap: tex.pillarWood.normalMap,
        normalScale: v2(0.65),
        roughnessMap: tex.pillarWood.roughnessMap,
        roughness: 0.86,
        metalness: 0.02,
        envMapIntensity: 0.14
      }),
      // 26. 聚楽土壁（本堂奥壁・築地塀土塀面）
      plasterWall: new THREE.MeshStandardMaterial({
        color: 0x9c886b,
        map: tex.plaster.map,
        normalMap: tex.plaster.normalMap,
        normalScale: v2(0.95),
        roughnessMap: tex.plaster.roughnessMap,
        roughness: 0.92,
        metalness: 0.01,
        envMapIntensity: 0.24
      }),
      // 27. 六曲一隻の金屏風（本尊背後の鈍い金箔雲霞）
      goldByobuLeaf: new THREE.MeshStandardMaterial({
        color: 0xd4a43b,
        map: tex.goldLeaf.map,
        normalMap: tex.goldLeaf.normalMap,
        normalScale: v2(0.65),
        roughnessMap: tex.goldLeaf.roughnessMap,
        roughness: 0.34,
        metalness: 0.78,
        envMapIntensity: 1.22
      }),
      // 28. 築地塀の燻し瓦屋根
      tsuijiRoofTile: new THREE.MeshStandardMaterial({
        color: 0x26292c,
        map: tex.stoneGranite.map,
        normalMap: tex.stoneGranite.normalMap,
        normalScale: v2(0.75),
        roughnessMap: tex.stoneGranite.roughnessMap,
        roughness: 0.54,
        metalness: 0.16,
        envMapIntensity: 0.48
      }),
      // 29. 採光障子和紙（雪見障子・外庭ボケ影透過）
      shojiWashi: new THREE.MeshStandardMaterial({
        color: 0xeddcc0,
        map: tex.shojiWashi.map,
        normalMap: tex.shojiWashi.normalMap,
        normalScale: v2(0.6),
        roughnessMap: tex.shojiWashi.roughnessMap,
        roughness: 0.82,
        metalness: 0.0,
        emissive: 0xffcf8c,
        emissiveMap: tex.shojiWashi.map,
        emissiveIntensity: 0.22,
        envMapIntensity: 0.24
      }),
      // 30. 内陣手前の大丸提灯2基（火芯強透過・竹ひご遮光）
      chochinWashiFront: new THREE.MeshStandardMaterial({
        color: 0xffe2ad,
        map: tex.chochinWashi.map,
        normalMap: tex.chochinWashi.normalMap,
        normalScale: v2(0.85),
        roughnessMap: tex.chochinWashi.roughnessMap,
        roughness: 0.72,
        metalness: 0.0,
        emissive: 0xff9d2e,
        emissiveMap: tex.chochinWashi.emissiveMap,
        emissiveIntensity: 1.15,
        envMapIntensity: 0.25
      }),
      // 31. 中景の丸提灯2基（距離・光量減衰で明暗階層を形成）
      chochinWashiMid: new THREE.MeshStandardMaterial({
        color: 0xf0d09c,
        map: tex.chochinWashi.map,
        normalMap: tex.chochinWashi.normalMap,
        normalScale: v2(0.85),
        roughnessMap: tex.chochinWashi.roughnessMap,
        roughness: 0.76,
        metalness: 0.0,
        emissive: 0xff9224,
        emissiveMap: tex.chochinWashi.emissiveMap,
        emissiveIntensity: 0.62,
        envMapIntensity: 0.22
      }),
      // 32. 深紅の緋毛氈（内陣礼拝絨毯）
      redMosenCarpet: new THREE.MeshStandardMaterial({
        color: 0x9e181e,
        map: tex.mosen.map,
        normalMap: tex.mosen.normalMap,
        normalScale: v2(1.1),
        roughnessMap: tex.mosen.roughnessMap,
        roughness: 0.94,
        metalness: 0.02,
        envMapIntensity: 0.26
      }),
      // 33. 前景鴨居の格式高い紫幕（紋幕）
      curtainPurpleSilk: new THREE.MeshStandardMaterial({
        color: 0x381b52,
        map: tex.kinranBrocade.map,
        normalMap: tex.kinranBrocade.normalMap,
        normalScale: v2(0.85),
        roughnessMap: tex.kinranBrocade.roughnessMap,
        roughness: 0.74,
        metalness: 0.10,
        envMapIntensity: 0.34,
        side: THREE.DoubleSide
      }),
      // 34. 須弥壇正面の三角打敷＆内陣幢幡（豪華金襴緞子）
      uchishikiGoldBrocade: new THREE.MeshStandardMaterial({
        color: 0xf0b43a,
        map: tex.kinranBrocade.map,
        normalMap: tex.kinranBrocade.normalMap,
        normalScale: v2(1.0),
        roughnessMap: tex.kinranBrocade.roughnessMap,
        roughness: 0.46,
        metalness: 0.36,
        envMapIntensity: 0.85,
        side: THREE.DoubleSide
      }),
      // 35. 主人公の出発座布団＆蝶々文庫帯（鮮明な祝儀金襴琥珀）
      zabutonHeroGold: new THREE.MeshStandardMaterial({
        color: 0xe89c24,
        map: tex.kinranBrocade.map,
        normalMap: tex.kinranBrocade.normalMap,
        normalScale: v2(0.95),
        roughnessMap: tex.kinranBrocade.roughnessMap,
        roughness: 0.58,
        metalness: 0.18,
        envMapIntensity: 0.52
      }),
      // 36. 第3段階の礼用座布団（深紫金襴）
      zabutonCeremonialPurple: new THREE.MeshStandardMaterial({
        color: 0x6e247a,
        map: tex.kinranBrocade.map,
        normalMap: tex.kinranBrocade.normalMap,
        normalScale: v2(0.95),
        roughnessMap: tex.kinranBrocade.roughnessMap,
        roughness: 0.66,
        metalness: 0.15,
        envMapIntensity: 0.45
      }),

      // --- 仏像・仏具 4種金属厳格分化 ---
      // 37. 本尊・金色の仏像本体（本金箔押し鏡面反射）
      buddhaGoldLeaf: new THREE.MeshStandardMaterial({
        color: 0xf7c948,
        map: tex.goldLeaf.map,
        normalMap: tex.goldLeaf.normalMap,
        normalScale: v2(0.75),
        roughnessMap: tex.goldLeaf.roughnessMap,
        roughness: 0.18,
        metalness: 0.92,
        envMapIntensity: 1.75
      }),
      // 38. 彫金真鍮・錺金具（透かし光背・燭台・天蓋・高欄擬宝珠・仏飯器・常花）
      gildedBrass: new THREE.MeshStandardMaterial({
        color: 0xe2ab36,
        map: tex.hammeredBrass.map,
        normalMap: tex.hammeredBrass.normalMap,
        normalScale: v2(0.9),
        roughnessMap: tex.hammeredBrass.roughnessMap,
        roughness: 0.31,
        metalness: 0.86,
        envMapIntensity: 1.45
      }),
      // 39. 磨き佐波理おりん鉢（超高輝度鏡面真鍮）
      orinBrassPolished: new THREE.MeshStandardMaterial({
        color: 0xffe382,
        map: tex.goldLeaf.map,
        normalMap: tex.goldLeaf.normalMap,
        normalScale: v2(0.35),
        roughnessMap: tex.goldLeaf.roughnessMap,
        roughness: 0.12,
        metalness: 0.96,
        envMapIntensity: 1.85
      }),
      // 40. 大香炉本体（重厚な宣徳黒緑青銅）
      bronzeCenserMetal: new THREE.MeshStandardMaterial({
        color: 0x38453d,
        map: tex.bronzePatina.map,
        normalMap: tex.bronzePatina.normalMap,
        normalScale: v2(0.95),
        roughnessMap: tex.bronzePatina.roughnessMap,
        roughness: 0.40,
        metalness: 0.70,
        envMapIntensity: 1.10
      }),

      // --- 陶磁器・供物・小物・外庭 ---
      // 41. 貫入青磁釉薬（花立2基・抹香鉢・湯呑み6個）
      celadonCeramic: new THREE.MeshPhysicalMaterial({
        color: 0x8fb8a4,
        map: tex.ceramic.map,
        normalMap: tex.ceramic.normalMap,
        normalScale: v2(0.65),
        roughnessMap: tex.ceramic.roughnessMap,
        roughness: 0.16,
        metalness: 0.05,
        clearcoat: 0.75,
        clearcoatRoughness: 0.12,
        envMapIntensity: 1.25
      }),
      // 42. 白磁・和蝋燭・白落雁・仏飯（温かな乳白磁器）
      warmCreamCeramic: new THREE.MeshPhysicalMaterial({
        color: 0xf2e4cc,
        map: tex.ceramic.map,
        normalMap: tex.ceramic.normalMap,
        normalScale: v2(0.5),
        roughnessMap: tex.ceramic.roughnessMap,
        roughness: 0.18,
        metalness: 0.04,
        clearcoat: 0.72,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.18
      }),
      // 43. 香炉灰・抹香表面
      incenseAshBed: new THREE.MeshStandardMaterial({
        color: 0xcfc8ba,
        map: tex.plaster.map,
        normalMap: tex.plaster.normalMap,
        normalScale: v2(1.0),
        roughnessMap: tex.plaster.roughnessMap,
        roughness: 0.96,
        metalness: 0.0,
        envMapIntensity: 0.22
      }),
      // 44. 竹網代手荷物カゴ（4個）
      bambooBasket: new THREE.MeshStandardMaterial({
        color: 0xba8442,
        map: tex.bamboo.map,
        normalMap: tex.bamboo.normalMap,
        normalScale: v2(1.05),
        roughnessMap: tex.bamboo.roughnessMap,
        roughness: 0.76,
        metalness: 0.03,
        envMapIntensity: 0.30
      }),
      // 45. 数珠袋・りん布団・提灯朱房（茜紅金襴）
      juzuPouchSilk: new THREE.MeshStandardMaterial({
        color: 0xa42e48,
        map: tex.kinranBrocade.map,
        normalMap: tex.kinranBrocade.normalMap,
        normalScale: v2(0.85),
        roughnessMap: tex.kinranBrocade.roughnessMap,
        roughness: 0.64,
        metalness: 0.14,
        envMapIntensity: 0.44
      }),
      // 46. 高杯供物の温州みかん（果皮微細凹凸）
      mikanOrange: new THREE.MeshStandardMaterial({
        color: 0xeb781a,
        map: tex.doll.map,
        normalMap: tex.doll.normalMap,
        normalScale: v2(0.8),
        roughnessMap: tex.doll.roughnessMap,
        roughness: 0.42,
        metalness: 0.02,
        envMapIntensity: 0.55
      }),
      // 47. 供物ヘタ・花茎深緑
      leafGreen: new THREE.MeshStandardMaterial({
        color: 0x346936,
        map: tex.tatami.map,
        normalMap: tex.tatami.normalMap,
        normalScale: v2(0.5),
        roughnessMap: tex.tatami.roughnessMap,
        roughness: 0.58,
        metalness: 0.03,
        envMapIntensity: 0.34
      }),
      // 48. 境内庭園の白川砂利敷き
      gardenGravelGround: new THREE.MeshStandardMaterial({
        color: 0x8a857c,
        map: tex.stoneGranite.map,
        normalMap: tex.stoneGranite.normalMap,
        normalScale: v2(1.2),
        roughnessMap: tex.stoneGranite.roughnessMap,
        roughness: 0.94,
        metalness: 0.01,
        envMapIntensity: 0.20
      }),
      // 49. 境内庭園の杉苔築山
      gardenMossGround: new THREE.MeshStandardMaterial({
        color: 0x334d25,
        map: tex.mosen.map,
        normalMap: tex.mosen.normalMap,
        normalScale: v2(1.1),
        roughnessMap: tex.mosen.roughnessMap,
        roughness: 0.94,
        metalness: 0.01,
        envMapIntensity: 0.20
      }),

      // --- 人物キャラクター（主人公・お坊さん・参列者27人の重厚礼装／和装パレット） ---
      // 50. 人物肌（うなじ・顔・手）
      characterSkin: new THREE.MeshStandardMaterial({
        color: 0xf4cfb2,
        map: tex.doll.map,
        normalMap: tex.doll.normalMap,
        normalScale: v2(0.45),
        roughnessMap: tex.doll.roughnessMap,
        roughness: 0.62,
        metalness: 0.02,
        envMapIntensity: 0.30
      }),
      // 51. お坊さんの剃髪頭部肌（穏やかな艶 roughness 0.42）
      monkHeadSkin: new THREE.MeshStandardMaterial({
        color: 0xeec6a6,
        map: tex.doll.map,
        normalMap: tex.doll.normalMap,
        normalScale: v2(0.35),
        roughnessMap: tex.doll.roughnessMap,
        roughness: 0.42,
        metalness: 0.03,
        envMapIntensity: 0.45
      }),
      // 52. ほっぺの赤み
      cheekBlush: new THREE.MeshStandardMaterial({
        color: 0xe86f78,
        map: tex.doll.map,
        roughnessMap: tex.doll.roughnessMap,
        roughness: 0.68,
        metalness: 0.0,
        envMapIntensity: 0.25
      }),
      // 53. 白半衿専用シルク（首・頭と濃色着物の境界を鮮明に分離）
      whiteHaneriSilk: new THREE.MeshStandardMaterial({
        color: 0xf7f2e7,
        map: tex.kimonoCrepe.map,
        normalMap: tex.kimonoCrepe.normalMap,
        normalScale: v2(0.55),
        roughnessMap: tex.kimonoCrepe.roughnessMap,
        roughness: 0.56,
        metalness: 0.02,
        envMapIntensity: 0.35
      }),
      // 54. 白足袋・座布団白撚り房飾り
      whiteTabiSocks: new THREE.MeshStandardMaterial({
        color: 0xf7f3ea,
        map: tex.kimonoCrepe.map,
        normalMap: tex.kimonoCrepe.normalMap,
        normalScale: v2(0.5),
        roughnessMap: tex.kimonoCrepe.roughnessMap,
        roughness: 0.80,
        metalness: 0.0,
        envMapIntensity: 0.28
      }),
      // 55. 髪色①：濡羽黒
      characterHairDark: new THREE.MeshStandardMaterial({
        color: 0x171312,
        map: tex.pillarWood.map,
        normalMap: tex.pillarWood.normalMap,
        normalScale: v2(0.45),
        roughnessMap: tex.pillarWood.roughnessMap,
        roughness: 0.46,
        metalness: 0.05,
        envMapIntensity: 0.42
      }),
      // 56. 髪色②：栗黒茶
      characterHairChestnut: new THREE.MeshStandardMaterial({
        color: 0x2d1e16,
        map: tex.pillarWood.map,
        normalMap: tex.pillarWood.normalMap,
        normalScale: v2(0.45),
        roughnessMap: tex.pillarWood.roughnessMap,
        roughness: 0.48,
        metalness: 0.05,
        envMapIntensity: 0.42
      }),
      // 57. 髪色③：胡麻塩灰
      characterHairSaltPepper: new THREE.MeshStandardMaterial({
        color: 0x635f5b,
        map: tex.tsumugiWeave.map,
        normalMap: tex.tsumugiWeave.normalMap,
        normalScale: v2(0.4),
        roughnessMap: tex.tsumugiWeave.roughnessMap,
        roughness: 0.52,
        metalness: 0.04,
        envMapIntensity: 0.38
      }),
      // 58. 髪色④：銀白髪
      characterHairSilver: new THREE.MeshStandardMaterial({
        color: 0xc9c4bc,
        map: tex.tsumugiWeave.map,
        normalMap: tex.tsumugiWeave.normalMap,
        normalScale: v2(0.4),
        roughnessMap: tex.tsumugiWeave.roughnessMap,
        roughness: 0.50,
        metalness: 0.05,
        envMapIntensity: 0.40
      }),
      // 59. 主人公上衣・振袖（高彩度・朱珊瑚ちりめん）
      heroKimonoCoral: new THREE.MeshStandardMaterial({
        color: 0xe84835,
        map: tex.kimonoCrepe.map,
        normalMap: tex.kimonoCrepe.normalMap,
        normalScale: v2(0.95),
        roughnessMap: tex.kimonoCrepe.roughnessMap,
        roughness: 0.72,
        metalness: 0.04,
        envMapIntensity: 0.32
      }),
      // 60. 主人公5襞袴（深い納戸青緑紬）
      heroHakamaTeal: new THREE.MeshStandardMaterial({
        color: 0x1d5963,
        map: tex.tsumugiWeave.map,
        normalMap: tex.tsumugiWeave.normalMap,
        normalScale: v2(1.0),
        roughnessMap: tex.tsumugiWeave.roughnessMap,
        roughness: 0.82,
        metalness: 0.03,
        envMapIntensity: 0.28
      }),
      // 61. お坊さんの法衣（鬱金・黄土衣）
      monkRobeSaffron: new THREE.MeshStandardMaterial({
        color: 0xc47418,
        map: tex.kimonoCrepe.map,
        normalMap: tex.kimonoCrepe.normalMap,
        normalScale: v2(0.9),
        roughnessMap: tex.kimonoCrepe.roughnessMap,
        roughness: 0.74,
        metalness: 0.05,
        envMapIntensity: 0.30
      }),
      // 62. お坊さんの五条袈裟（紫金襴緞子）
      monkKesaBrocade: new THREE.MeshStandardMaterial({
        color: 0x6e2673,
        map: tex.kinranBrocade.map,
        normalMap: tex.kinranBrocade.normalMap,
        normalScale: v2(0.95),
        roughnessMap: tex.kinranBrocade.roughnessMap,
        roughness: 0.56,
        metalness: 0.22,
        envMapIntensity: 0.52
      }),

      // --- 参列者着物地 8色（パステル完全排除・重厚な日本の伝統礼装色） ---
      // 63. 着物①：濃藍（ちりめん）
      attendeeKimonoIndigo: new THREE.MeshStandardMaterial({
        color: 0x1d2d47,
        map: tex.kimonoCrepe.map,
        normalMap: tex.kimonoCrepe.normalMap,
        normalScale: v2(0.9),
        roughnessMap: tex.kimonoCrepe.roughnessMap,
        roughness: 0.84,
        metalness: 0.02,
        envMapIntensity: 0.26
      }),
      // 64. 着物②：憲法黒茶（紬）
      attendeeKimonoKempo: new THREE.MeshStandardMaterial({
        color: 0x261e1b,
        map: tex.tsumugiWeave.map,
        normalMap: tex.tsumugiWeave.normalMap,
        normalScale: v2(0.95),
        roughnessMap: tex.tsumugiWeave.roughnessMap,
        roughness: 0.86,
        metalness: 0.02,
        envMapIntensity: 0.26
      }),
      // 65. 着物③：深蘇芳（ちりめん）
      attendeeKimonoSuou: new THREE.MeshStandardMaterial({
        color: 0x541f30,
        map: tex.kimonoCrepe.map,
        normalMap: tex.kimonoCrepe.normalMap,
        normalScale: v2(0.9),
        roughnessMap: tex.kimonoCrepe.roughnessMap,
        roughness: 0.84,
        metalness: 0.02,
        envMapIntensity: 0.26
      }),
      // 66. 着物④：老竹深緑（ちりめん）
      attendeeKimonoOitake: new THREE.MeshStandardMaterial({
        color: 0x2f422b,
        map: tex.kimonoCrepe.map,
        normalMap: tex.kimonoCrepe.normalMap,
        normalScale: v2(0.9),
        roughnessMap: tex.kimonoCrepe.roughnessMap,
        roughness: 0.84,
        metalness: 0.02,
        envMapIntensity: 0.26
      }),
      // 67. 着物⑤：鉄紺（紬）
      attendeeKimonoTekkon: new THREE.MeshStandardMaterial({
        color: 0x19313d,
        map: tex.tsumugiWeave.map,
        normalMap: tex.tsumugiWeave.normalMap,
        normalScale: v2(0.95),
        roughnessMap: tex.tsumugiWeave.roughnessMap,
        roughness: 0.86,
        metalness: 0.02,
        envMapIntensity: 0.26
      }),
      // 68. 着物⑥：古代紫（ちりめん）
      attendeeKimonoPurple: new THREE.MeshStandardMaterial({
        color: 0x3f264a,
        map: tex.kimonoCrepe.map,
        normalMap: tex.kimonoCrepe.normalMap,
        normalScale: v2(0.9),
        roughnessMap: tex.kimonoCrepe.roughnessMap,
        roughness: 0.84,
        metalness: 0.02,
        envMapIntensity: 0.26
      }),
      // 69. 着物⑦：焦香茶（紬）
      attendeeKimonoKogecha: new THREE.MeshStandardMaterial({
        color: 0x59351c,
        map: tex.tsumugiWeave.map,
        normalMap: tex.tsumugiWeave.normalMap,
        normalScale: v2(0.95),
        roughnessMap: tex.tsumugiWeave.roughnessMap,
        roughness: 0.86,
        metalness: 0.02,
        envMapIntensity: 0.26
      }),
      // 70. 着物⑧：利休鼠（紬）
      attendeeKimonoRikyu: new THREE.MeshStandardMaterial({
        color: 0x3e4742,
        map: tex.tsumugiWeave.map,
        normalMap: tex.tsumugiWeave.normalMap,
        normalScale: v2(0.95),
        roughnessMap: tex.tsumugiWeave.roughnessMap,
        roughness: 0.86,
        metalness: 0.02,
        envMapIntensity: 0.26
      }),

      // --- 羽織・帯・組紐髪飾りアクセント 6色 ---
      // 71. アクセント①：芥子金襴
      accentMustardBrocade: new THREE.MeshStandardMaterial({
        color: 0xc48a2c,
        map: tex.kinranBrocade.map,
        normalMap: tex.kinranBrocade.normalMap,
        normalScale: v2(0.9),
        roughnessMap: tex.kinranBrocade.roughnessMap,
        roughness: 0.64,
        metalness: 0.16,
        envMapIntensity: 0.45
      }),
      // 72. アクセント②：茜朱金襴
      accentMadderRed: new THREE.MeshStandardMaterial({
        color: 0xa83228,
        map: tex.kinranBrocade.map,
        normalMap: tex.kinranBrocade.normalMap,
        normalScale: v2(0.9),
        roughnessMap: tex.kinranBrocade.roughnessMap,
        roughness: 0.66,
        metalness: 0.14,
        envMapIntensity: 0.42
      }),
      // 73. アクセント③：浅葱金襴
      accentAsagiTeal: new THREE.MeshStandardMaterial({
        color: 0x2c646e,
        map: tex.kinranBrocade.map,
        normalMap: tex.kinranBrocade.normalMap,
        normalScale: v2(0.9),
        roughnessMap: tex.kinranBrocade.roughnessMap,
        roughness: 0.68,
        metalness: 0.12,
        envMapIntensity: 0.40
      }),
      // 74. アクセント④：銀鼠角帯・羽織
      accentSilverGrey: new THREE.MeshStandardMaterial({
        color: 0x8c8982,
        map: tex.tsumugiWeave.map,
        normalMap: tex.tsumugiWeave.normalMap,
        normalScale: v2(0.85),
        roughnessMap: tex.tsumugiWeave.roughnessMap,
        roughness: 0.80,
        metalness: 0.04,
        envMapIntensity: 0.28
      }),
      // 75. アクセント⑤：抹茶金襴
      accentMatchaBrocade: new THREE.MeshStandardMaterial({
        color: 0x4e6b38,
        map: tex.kinranBrocade.map,
        normalMap: tex.kinranBrocade.normalMap,
        normalScale: v2(0.9),
        roughnessMap: tex.kinranBrocade.roughnessMap,
        roughness: 0.68,
        metalness: 0.14,
        envMapIntensity: 0.42
      }),
      // 76. アクセント⑥：黒紋付羽織
      accentBlackMontsuki: new THREE.MeshStandardMaterial({
        color: 0x1a181a,
        map: tex.kimonoCrepe.map,
        normalMap: tex.kimonoCrepe.normalMap,
        normalScale: v2(0.85),
        roughnessMap: tex.kimonoCrepe.roughnessMap,
        roughness: 0.82,
        metalness: 0.02,
        envMapIntensity: 0.24
      }),

      // --- 線香・二重炎・香煙・波紋・動的接地影・夕暮れ天球 ---
      // 77. 線香1本
      incenseStickGreen: new THREE.MeshStandardMaterial({
        color: 0x4e7d4a,
        map: tex.tatami.map,
        normalMap: tex.tatami.normalMap,
        normalScale: v2(0.4),
        roughnessMap: tex.tatami.roughnessMap,
        roughness: 0.86,
        metalness: 0.0,
        envMapIntensity: 0.25
      }),
      // 78. 線香先端の赤熱火種・石灯籠火袋灯芯
      incenseEmberTip: new THREE.MeshStandardMaterial({
        color: 0xff7630,
        map: tex.doll.map,
        roughnessMap: tex.doll.roughnessMap,
        roughness: 0.45,
        emissive: 0xff5514,
        emissiveIntensity: 1.55
      }),
      // 79. 燭台ろうそく二重炎（内芯：白黄発光＋外炎：琥珀半透明 candleFlame）
      candleFlameCore: new THREE.MeshStandardMaterial({
        color: 0xfffce6,
        map: tex.shojiWashi.map,
        roughnessMap: tex.shojiWashi.roughnessMap,
        roughness: 0.25,
        emissive: 0xffe885,
        emissiveIntensity: 2.35
      }),
      // 80. 燭台ろうそく外炎（涙滴型琥珀半透明）
      candleFlame: new THREE.MeshStandardMaterial({
        color: 0xffcb74,
        map: tex.shojiWashi.map,
        roughnessMap: tex.shojiWashi.roughnessMap,
        roughness: 0.30,
        emissive: 0xff941a,
        emissiveIntensity: 1.45,
        transparent: true,
        opacity: 0.82,
        depthWrite: false
      }),
      // 81. 運ぶ煙だま・小煙リング・湯気
      smokeCloudWhite: new THREE.MeshStandardMaterial({
        color: 0xfffaf2,
        map: tex.doll.map,
        normalMap: tex.doll.normalMap,
        normalScale: v2(0.55),
        roughnessMap: tex.doll.roughnessMap,
        roughness: 0.88,
        metalness: 0.0,
        emissive: 0xffe4be,
        emissiveIntensity: 0.26,
        envMapIntensity: 0.28,
        transparent: true,
        opacity: 0.90
      }),
      // 82. 大成功時の金色蓮華煙リング
      smokeCloudGold: new THREE.MeshStandardMaterial({
        color: 0xffe596,
        map: tex.doll.map,
        normalMap: tex.doll.normalMap,
        normalScale: v2(0.55),
        roughnessMap: tex.doll.roughnessMap,
        roughness: 0.70,
        metalness: 0.14,
        emissive: 0xffb838,
        emissiveIntensity: 0.50,
        envMapIntensity: 0.45,
        transparent: true,
        opacity: 0.92
      }),
      // 83. 大成功時の桃色花びら煙雲・紅落雁・菊練り切り
      smokeCloudPink: new THREE.MeshStandardMaterial({
        color: 0xf4aec2,
        map: tex.doll.map,
        normalMap: tex.doll.normalMap,
        normalScale: v2(0.55),
        roughnessMap: tex.doll.roughnessMap,
        roughness: 0.80,
        metalness: 0.04,
        emissive: 0xff7da2,
        emissiveIntensity: 0.28,
        envMapIntensity: 0.30,
        transparent: true,
        opacity: 0.93
      }),
      // 84. 足元のぐらぐら波紋リング（黄）
      wobbleRippleYellow: new THREE.MeshStandardMaterial({
        color: 0xffe048,
        map: tex.shojiWashi.map,
        roughnessMap: tex.shojiWashi.roughnessMap,
        roughness: 0.45,
        emissive: 0xffbe1e,
        emissiveIntensity: 0.92,
        transparent: true,
        opacity: 0.84
      }),
      // 85. 足元のぐらぐら波紋リング（水色）
      wobbleRippleCyan: new THREE.MeshStandardMaterial({
        color: 0x6ce8ff,
        map: tex.shojiWashi.map,
        roughnessMap: tex.shojiWashi.roughnessMap,
        roughness: 0.45,
        emissive: 0x2ec8f5,
        emissiveIntensity: 0.86,
        transparent: true,
        opacity: 0.80
      }),
      // 86. おりん共鳴音波リング
      orinSoundWaveGold: new THREE.MeshStandardMaterial({
        color: 0xffe484,
        map: tex.goldLeaf.map,
        roughnessMap: tex.goldLeaf.roughnessMap,
        roughness: 0.32,
        emissive: 0xffc640,
        emissiveIntensity: 1.05,
        transparent: true,
        opacity: 0.72
      }),
      // 87. 主人公・参列者膝元の動的乗算接触影（MultiplyBlending）
      contactAOSingle: new THREE.MeshBasicMaterial({
        map: tex.contactAO,
        blending: THREE.MultiplyBlending,
        transparent: true,
        premultipliedAlpha: false,
        depthWrite: false,
        toneMapped: false,
        fog: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
      }),
      // 88. 夕暮れ外景の空グラデーション天球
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
※ 本プロジェクト内で生成・使用する全88種類のマテリアル（InstancedMesh用19種＋通常Mesh用69種）を漏れなく記載
--------------------------------------------------------------------------------
1.  tatamiSurfaceInstanced      (InstancedMesh: 畳表30枚)                : map/normalMap/roughnessMap = tatami(1024)
2.  tatamiBeriInstanced         (InstancedMesh: 畳縁60本)                : map/normalMap/roughnessMap = tatamiBeri(512)
3.  templePillarInstanced       (InstancedMesh: 丸柱16本・頭貫・虹梁・組物): map/normalMap/roughnessMap = pillarWood(1024)
4.  pillarPlinthInstanced       (InstancedMesh: 柱礎盤16基)              : map/normalMap/roughnessMap = stoneGranite(512)
5.  pillarCollarBrassInstanced  (InstancedMesh: 柱根巻金具16個)          : map/normalMap/roughnessMap = hammeredBrass(512)
6.  cofferedCeilingInstanced    (InstancedMesh: 格天井の立体格縁格子)    : map/normalMap/roughnessMap = pillarWood(1024)
7.  shojiFrameInstanced         (InstancedMesh: 組子障子桟・筬欄間・軒垂木): map/normalMap/roughnessMap = pillarWood(1024)
8.  zabutonIndigoInstanced      (InstancedMesh: 濃藍金襴座布団群)        : map/normalMap/roughnessMap = kinranBrocade(512)
9.  zabutonPlumInstanced        (InstancedMesh: 深蘇芳金襴座布団群)      : map/normalMap/roughnessMap = kinranBrocade(512)
10. zabutonMatchaInstanced      (InstancedMesh: 老竹抹茶金襴座布団群)    : map/normalMap/roughnessMap = kinranBrocade(512)
11. lotusPetalGoldInstanced     (InstancedMesh: 仏像多段蓮華座花弁54枚)  : map/normalMap/roughnessMap = hammeredBrass(512)
12. buddhaRahotsuInstanced      (InstancedMesh: 仏像頭部渦巻き螺髪54粒)  : map/normalMap/roughnessMap = goldLeaf(512)
13. blossomFlowerInstanced      (InstancedMesh: 12弁立体菊花36輪・3色)   : map/normalMap/roughnessMap = doll(512) + instanceColor
14. sakakiLeafInstanced         (InstancedMesh: 榊・樒の反り葉16枚)      : map/normalMap/roughnessMap = tatami(1024)
15. gardenStoneInstanced        (InstancedMesh: 境内石灯籠4基・飛石)     : map/normalMap/roughnessMap = stoneGranite(512)
16. gardenTrunkInstanced        (InstancedMesh: 庭松・紅葉の幹枝)        : map/normalMap/roughnessMap = pillarWood(1024)
17. gardenFoliageInstanced      (InstancedMesh: 庭松葉・紅葉葉層)        : map/normalMap/roughnessMap = mosen(1024) + instanceColor
18. gardenBambooInstanced       (InstancedMesh: 境内青竹24本)            : map/normalMap/roughnessMap = pillarWood(1024)
19. contactAOInstanced          (InstancedMesh: 静物・卓上仏具乗算接地影): map = contactAO(512 MultiplyBlending)
20. hallWoodFloor               (MeshPhysical: 拭漆・蝋引き欅板床)       : map/normalMap/roughnessMap = woodFloor(1024) + clearcoat
21. kamachiWood                 (MeshPhysical: 畳寄せ・内陣上がり框)     : map/normalMap/roughnessMap = pillarWood(1024) + clearcoat
22. darkLacquerWood             (MeshPhysical: 須弥壇・焼香台・来迎柱等) : map/normalMap/roughnessMap = urushiLacquer(512) + clearcoat
23. vermilionLacquerWood        (MeshPhysical: 格狭間・高杯・天蓋朱漆)   : map/normalMap/roughnessMap = urushiLacquer(512) + clearcoat
24. warmHinokiWood              (Mesh: 障子腰板・濡れ縁・賽銭箱・鴨居)   : map/normalMap/roughnessMap = pillarWood(1024)
25. ceilingDarkCedar            (Mesh: 格天井鏡板・脇陣暗部)             : map/normalMap/roughnessMap = pillarWood(1024)
26. plasterWall                 (Mesh: 聚楽土壁・築地塀壁面)             : map/normalMap/roughnessMap = plaster(512)
27. goldByobuLeaf               (Mesh: 六曲一隻の金屏風)                 : map/normalMap/roughnessMap = goldLeaf(512)
28. tsuijiRoofTile              (Mesh: 築地塀の燻し瓦屋根)               : map/normalMap/roughnessMap = stoneGranite(512)
29. shojiWashi                  (Mesh: 採光障子・雪見障子和紙)           : map/normalMap/roughnessMap/emissiveMap = shojiWashi(512)
30. chochinWashiFront           (Mesh: 内陣側の主丸提灯2基)              : map/normalMap/roughnessMap/emissiveMap = chochinWashi(512)
31. chochinWashiMid             (Mesh: 中景の丸提灯2基)                  : map/normalMap/roughnessMap/emissiveMap = chochinWashi(512)
32. redMosenCarpet              (Mesh: 内陣の深紅緋毛氈1枚)              : map/normalMap/roughnessMap = mosen(1024)
33. curtainPurpleSilk           (Mesh: 前景鴨居の紫紋幕)                 : map/normalMap/roughnessMap = kinranBrocade(512)
34. uchishikiGoldBrocade        (Mesh: 須弥壇正面の三角打敷・幢幡1対)    : map/normalMap/roughnessMap = kinranBrocade(512)
35. zabutonHeroGold             (Mesh: 主人公の祝儀金襴出発座布団・文庫帯): map/normalMap/roughnessMap = kinranBrocade(512)
36. zabutonCeremonialPurple     (Mesh: 第3段階の礼用深紫座布団1枚)       : map/normalMap/roughnessMap = kinranBrocade(512)
37. buddhaGoldLeaf              (Mesh: 本尊・金色の仏像本体・定印両手)   : map/normalMap/roughnessMap = goldLeaf(512)
38. gildedBrass                 (Mesh: 二重透かし光背・燭台・天蓋・仏飯器): map/normalMap/roughnessMap = hammeredBrass(512)
39. orinBrassPolished           (Mesh: 磨き佐波理おりん鉢)               : map/normalMap/roughnessMap = goldLeaf(512)
40. bronzeCenserMetal           (Mesh: 三足雲耳大香炉本体)               : map/normalMap/roughnessMap = bronzePatina(512)
41. celadonCeramic              (MeshPhysical: 花立2基・抹香鉢・湯呑み6個): map/normalMap/roughnessMap = ceramic(512) + clearcoat
42. warmCreamCeramic            (MeshPhysical: 茶菓子皿・白落雁・仏飯・蝋燭): map/normalMap/roughnessMap = ceramic(512) + clearcoat
43. incenseAshBed               (Mesh: 香炉灰・抹香表面)                 : map/normalMap/roughnessMap = plaster(512)
44. bambooBasket                (Mesh: 持ち手付き竹網代手荷物カゴ4個)    : map/normalMap/roughnessMap = bamboo(512)
45. juzuPouchSilk               (Mesh: 数珠袋3個・6房花弁りん布団・朱房) : map/normalMap/roughnessMap = kinranBrocade(512)
46. mikanOrange                 (Mesh: 高杯供物の温州みかん)             : map/normalMap/roughnessMap = doll(512)
47. leafGreen                   (Mesh: みかんヘタ・常花茎)               : map/normalMap/roughnessMap = tatami(1024)
48. gardenGravelGround          (Mesh: 境内白川砂利地面)                 : map/normalMap/roughnessMap = stoneGranite(512)
49. gardenMossGround            (Mesh: 境内杉苔築山)                     : map/normalMap/roughnessMap = mosen(1024)
50. characterSkin               (Mesh: 主人公・参列者の首・顔・手)       : map/normalMap/roughnessMap = doll(512)
51. monkHeadSkin                (Mesh: お坊さんの剃髪頭部肌)             : map/normalMap/roughnessMap = doll(512)
52. cheekBlush                  (Mesh: キャラクターのほっぺ)             : map/roughnessMap = doll(512)
53. whiteHaneriSilk             (Mesh: 主人公・全参列者の白半衿)         : map/normalMap/roughnessMap = kimonoCrepe(512)
54. whiteTabiSocks              (Mesh: 白足袋・座布団四隅の白撚り房飾り) : map/normalMap/roughnessMap = kimonoCrepe(512)
55. characterHairDark           (Mesh: 髪色① 濡羽黒)                    : map/normalMap/roughnessMap = pillarWood(1024)
56. characterHairChestnut       (Mesh: 髪色② 栗黒茶)                    : map/normalMap/roughnessMap = pillarWood(1024)
57. characterHairSaltPepper     (Mesh: 髪色③ 胡麻塩灰)                  : map/normalMap/roughnessMap = tsumugiWeave(512)
58. characterHairSilver         (Mesh: 髪色④ 銀白髪)                    : map/normalMap/roughnessMap = tsumugiWeave(512)
59. heroKimonoCoral             (Mesh: 主人公の朱珊瑚振袖上衣)           : map/normalMap/roughnessMap = kimonoCrepe(512)
60. heroHakamaTeal              (Mesh: 主人公の納戸青緑5襞袴)            : map/normalMap/roughnessMap = tsumugiWeave(512)
61. monkRobeSaffron             (Mesh: お坊さんの鬱金法衣)               : map/normalMap/roughnessMap = kimonoCrepe(512)
62. monkKesaBrocade             (Mesh: お坊さんの五条袈裟)               : map/normalMap/roughnessMap = kinranBrocade(512)
63. attendeeKimonoIndigo        (Mesh: 参列者着物① 濃藍ちりめん)        : map/normalMap/roughnessMap = kimonoCrepe(512)
64. attendeeKimonoKempo         (Mesh: 参列者着物② 憲法黒茶紬)          : map/normalMap/roughnessMap = tsumugiWeave(512)
65. attendeeKimonoSuou          (Mesh: 参列者着物③ 深蘇芳ちりめん)      : map/normalMap/roughnessMap = kimonoCrepe(512)
66. attendeeKimonoOitake        (Mesh: 参列者着物④ 老竹深緑ちりめん)    : map/normalMap/roughnessMap = kimonoCrepe(512)
67. attendeeKimonoTekkon        (Mesh: 参列者着物⑤ 鉄紺紬)              : map/normalMap/roughnessMap = tsumugiWeave(512)
68. attendeeKimonoPurple        (Mesh: 参列者着物⑥ 古代紫ちりめん)      : map/normalMap/roughnessMap = kimonoCrepe(512)
69. attendeeKimonoKogecha       (Mesh: 参列者着物⑦ 焦香茶紬)            : map/normalMap/roughnessMap = tsumugiWeave(512)
70. attendeeKimonoRikyu         (Mesh: 参列者着物⑧ 利休鼠紬)            : map/normalMap/roughnessMap = tsumugiWeave(512)
71. accentMustardBrocade        (Mesh: 羽織・帯・髪飾り① 芥子金襴)      : map/normalMap/roughnessMap = kinranBrocade(512)
72. accentMadderRed             (Mesh: 羽織・帯・髪飾り② 茜朱金襴)      : map/normalMap/roughnessMap = kinranBrocade(512)
73. accentAsagiTeal             (Mesh: 羽織・帯・髪飾り③ 浅葱金襴)      : map/normalMap/roughnessMap = kinranBrocade(512)
74. accentSilverGrey            (Mesh: 羽織・帯・髪飾り④ 銀鼠紬)        : map/normalMap/roughnessMap = tsumugiWeave(512)
75. accentMatchaBrocade         (Mesh: 羽織・帯・髪飾り⑤ 抹茶金襴)      : map/normalMap/roughnessMap = kinranBrocade(512)
76. accentBlackMontsuki         (Mesh: 羽織⑥ 黒紋付羽織)                : map/normalMap/roughnessMap = kimonoCrepe(512)
77. incenseStickGreen           (Mesh: 線香1本)                          : map/normalMap/roughnessMap = tatami(1024)
78. incenseEmberTip             (Mesh: 線香先端火種・石灯籠火袋灯芯)     : map/roughnessMap = doll(512) + emissive(#ff5514)
79. candleFlameCore             (Mesh: 燭台ろうそく二重炎の内芯)         : map/roughnessMap = shojiWashi(512) + emissive(#ffe885)
80. candleFlame                 (Mesh: 燭台ろうそく二重炎の外炎)         : map/roughnessMap = shojiWashi(512) + emissive(#ff941a)
81. smokeCloudWhite             (Mesh: 運ぶ煙だま・小煙リング・湯気)     : map/normalMap/roughnessMap = doll(512)
82. smokeCloudGold              (Mesh: 大成功時の金色蓮華煙リング)       : map/normalMap/roughnessMap = doll(512)
83. smokeCloudPink              (Mesh: 大成功時の桃色花びら煙雲・紅落雁) : map/normalMap/roughnessMap = doll(512)
84. wobbleRippleYellow          (Mesh: 足元のぐらぐら波紋リング黄)       : map/roughnessMap = shojiWashi(512) + emissive(#ffbe1e)
85. wobbleRippleCyan            (Mesh: 足元のぐらぐら波紋リング水色)     : map/roughnessMap = shojiWashi(512) + emissive(#2ec8f5)
86. orinSoundWaveGold           (Mesh: おりん共鳴音波リング)             : map/roughnessMap = goldLeaf(512) + emissive(#ffc640)
87. contactAOSingle             (Mesh: 主人公・参列者膝元の乗算接触影)   : map = contactAO(512 MultiplyBlending)
88. skyGradientDome             (Mesh: 夕暮れ外景の空グラデーション天球) : vertexColors(夕暮れ4段空色グラデーション)
================================================================================
*/
