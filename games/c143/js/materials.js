(function (global) {
  'use strict';

  /**
   * 全マテリアル一元管理・登録ファクトリ（全38マテリアル完全網羅）
   * - プロジェクト内の全 THREE.*Material インスタンスはこのファイル内でのみ生成される。
   * - Three.js r128 互換のため通常 Mesh 用と InstancedMesh 用を厳格に分離し、固有 customProgramCacheKey を付与。
   */
  function createMaterialLibrary(textures) {
    var registry = [];

    function register(id, label, mapsUsed, mat, cacheKey) {
      var key = cacheKey || id;
      mat.name = id;
      mat.customProgramCacheKey = function () { return key; };
      registry.push({
        id: id,
        label: label,
        mapsUsed: mapsUsed,
        material: mat
      });
      return mat;
    }

    var mats = {};

    // 1. 廊下木目フローリング床 (1024x1024)
    mats.corridorFloorWood = register(
      'corridorFloorWood',
      '校舎廊下の木目フローリング床 (1024×1024)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        map: textures.corridorFloor.map,
        normalMap: textures.corridorFloor.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.corridorFloor.roughnessMap,
        roughness: 0.62,
        metalness: 0.04,
        envMapIntensity: 0.75
      })
    );

    // 2. ワックスがけツヤ床の帯 (1024x1024)
    mats.waxedFloorStrip = register(
      'waxedFloorStrip',
      '滑りやすいツヤ床のワックス木目帯 (1024×1024)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        map: textures.waxStrip.map,
        normalMap: textures.waxStrip.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: textures.waxStrip.roughnessMap,
        roughness: 0.14,
        metalness: 0.12,
        emissive: new THREE.Color(0x553308),
        emissiveIntensity: 0.14,
        envMapIntensity: 1.45
      })
    );

    // 3. 教室引き戸・門枠・敷居の杉木目
    mats.cedarDoorWood = register(
      'cedarDoorWood',
      '単位の門（引き戸・門枠・敷居・ほうき柄）の杉木目 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xd99b66,
        map: textures.cedarWood.map,
        normalMap: textures.cedarWood.normalMap,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughnessMap: textures.cedarWood.roughnessMap,
        roughness: 0.56,
        metalness: 0.05
      })
    );

    // 4. 大講堂大扉の濃色杉木目
    mats.cedarDoorClosedWood = register(
      'cedarDoorClosedWood',
      '第10門（大講堂大扉）の濃色深杉木目 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x9c6034,
        map: textures.cedarWood.map,
        normalMap: textures.cedarWood.normalMap,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: textures.cedarWood.roughnessMap,
        roughness: 0.50,
        metalness: 0.08
      })
    );

    // 5. 廊下構造柱・天井梁・樹木幹の杉木目 (InstancedMesh専用)
    mats.cedarBeamInstanced = register(
      'cedarBeamInstanced',
      '廊下の構造柱・天井梁・窓マリオン・樹木幹の杉木目 [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xb67846,
        map: textures.cedarWood.map,
        normalMap: textures.cedarWood.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: textures.cedarWood.roughnessMap,
        roughness: 0.58,
        metalness: 0.05
      })
    );

    // 6. 廊下腰壁羽目板の檜木目 (InstancedMesh専用)
    mats.wainscotWoodInstanced = register(
      'wainscotWoodInstanced',
      '廊下の左右腰壁羽目板の檜木目 [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xc98b55,
        map: textures.cedarWood.map,
        normalMap: textures.cedarWood.normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughnessMap: textures.cedarWood.roughnessMap,
        roughness: 0.54,
        metalness: 0.05
      })
    );

    // 7. 校舎の漆喰上壁・天井面
    mats.plasterWall = register(
      'plasterWall',
      '校舎廊下の漆喰上壁・天井モルタル面 (512×512)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        map: textures.plasterWall.map,
        bumpMap: textures.plasterWall.bumpMap,
        bumpScale: 0.025,
        roughnessMap: textures.plasterWall.roughnessMap,
        roughness: 0.84,
        metalness: 0.02
      })
    );

    // 8. 中庭の石畳アプローチ
    mats.courtyardStone = register(
      'courtyardStone',
      '中庭の石畳・池の縁石アプローチ (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        map: textures.stoneCourtyard.map,
        normalMap: textures.stoneCourtyard.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: textures.stoneCourtyard.roughnessMap,
        roughness: 0.78,
        metalness: 0.03
      })
    );

    // 9. 素焼き植木鉢・中庭飛び石 (InstancedMesh専用)
    mats.terracottaStoneInstanced = register(
      'terracottaStoneInstanced',
      '廊下観葉植物の素焼き鉢・中庭飛び石 [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xc97850,
        map: textures.stoneCourtyard.map,
        normalMap: textures.stoneCourtyard.normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughnessMap: textures.stoneCourtyard.roughnessMap,
        roughness: 0.72,
        metalness: 0.04
      })
    );

    // 10. 中庭の芝生地面
    mats.courtyardTurf = register(
      'courtyardTurf',
      '中庭の芝生・草地 (512×512)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        map: textures.courtyardTurf.map,
        bumpMap: textures.courtyardTurf.bumpMap,
        bumpScale: 0.04,
        roughnessMap: textures.courtyardTurf.roughnessMap,
        roughness: 0.82,
        metalness: 0.02
      })
    );

    // 11. 中庭の樹木葉・観葉植物リーフ (InstancedMesh専用)
    mats.foliageLeafInstanced = register(
      'foliageLeafInstanced',
      '中庭の樹木樹冠・廊下観葉植物の葉 [InstancedMesh専用] (512×512)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x56a84c,
        map: textures.courtyardTurf.map,
        bumpMap: textures.courtyardTurf.bumpMap,
        bumpScale: 0.035,
        roughnessMap: textures.courtyardTurf.roughnessMap,
        roughness: 0.68,
        metalness: 0.03
      })
    );

    // 12. 中庭の池の水面
    mats.courtyardPondWater = register(
      'courtyardPondWater',
      '中庭の池の水面 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        map: textures.courtyardWater.map,
        normalMap: textures.courtyardWater.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.courtyardWater.roughnessMap,
        roughness: 0.09,
        metalness: 0.18,
        envMapIntensity: 1.5
      })
    );

    // 13. 学生の紺色制服
    mats.studentNavyUniform = register(
      'studentNavyUniform',
      '学生の紺色制服（綾織りウール布地） (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x20305a,
        map: textures.twillFabric.map,
        normalMap: textures.twillFabric.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: textures.twillFabric.roughnessMap,
        roughness: 0.78,
        metalness: 0.04
      })
    );

    // 14. 白シャツ・上履き・くす玉白殻布地
    mats.whiteShirtFabric = register(
      'whiteShirtFabric',
      '学生・先生の白シャツ・上履き・くす玉白半球布地 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xf1ece1,
        map: textures.twillFabric.map,
        normalMap: textures.twillFabric.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: textures.twillFabric.roughnessMap,
        roughness: 0.72,
        metalness: 0.02
      })
    );

    // 15. 先生のツイードジャケット布地
    mats.teacherTweedJacket = register(
      'teacherTweedJacket',
      '先生のツイードジャケット綾織り布地 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x6b4c38,
        map: textures.twillFabric.map,
        normalMap: textures.twillFabric.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.twillFabric.roughnessMap,
        roughness: 0.78,
        metalness: 0.03
      })
    );

    // 16. 先生のスラックス・濃紺スーツ布地
    mats.teacherSlateSlacks = register(
      'teacherSlateSlacks',
      '先生のスラックス・濃灰スーツ綾織り布地 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x3b4454,
        map: textures.twillFabric.map,
        normalMap: textures.twillFabric.normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughnessMap: textures.twillFabric.roughnessMap,
        roughness: 0.80,
        metalness: 0.03
      })
    );

    // 17. 赤ネクタイ・くす玉紅殻・上履き赤つま先布地
    mats.crimsonAccentFabric = register(
      'crimsonAccentFabric',
      '先生のネクタイ・くす玉紅殻・上履きつま先布地 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xc93b2b,
        map: textures.twillFabric.map,
        normalMap: textures.twillFabric.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: textures.twillFabric.roughnessMap,
        roughness: 0.64,
        metalness: 0.05
      })
    );

    // 18. 制服に溜まる土ぼこり・頭上ほこり玉3個・ほうき穂
    mats.soilDustClump = register(
      'soilDustClump',
      '制服の土ぼこり汚れ・頭上ほこり玉3個・座敷ぼうき穂 (512×512)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xc8a472,
        map: textures.soilDust.map,
        bumpMap: textures.soilDust.bumpMap,
        bumpScale: 0.045,
        roughnessMap: textures.soilDust.roughnessMap,
        roughness: 0.92,
        metalness: 0.01
      })
    );

    // 19. 滑走砂煙・風切り煙・金砂煙・ほこり花火パーティクル (InstancedMesh専用)
    mats.dustSmokeInstanced = register(
      'dustSmokeInstanced',
      '滑走砂煙・白い風切り煙・金砂煙・ほこり花火パーティクル [InstancedMesh専用] (512×512)',
      ['map', 'bumpMap', 'roughnessMap'],
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.soilDust.map,
        bumpMap: textures.soilDust.bumpMap,
        bumpScale: 0.03,
        roughnessMap: textures.soilDust.roughnessMap,
        roughness: 0.84,
        metalness: 0.06
      })
    );

    // 20. 金色の単位オブジェ（角帽）・大角帽・真鍮金具
    mats.goldenCreditMetal = register(
      'goldenCreditMetal',
      '金色の単位オブジェ（角帽）・大きな金の角帽・真鍮取っ手 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xffcf48,
        map: textures.brushedGold.map,
        normalMap: textures.brushedGold.normalMap,
        normalScale: new THREE.Vector2(0.5, 0.5),
        roughnessMap: textures.brushedGold.roughnessMap,
        roughness: 0.20,
        metalness: 0.86,
        emissive: new THREE.Color(0x6e4700),
        emissiveIntensity: 0.22,
        envMapIntensity: 1.55
      })
    );

    // 21. 廊下ブラケット照明金具 (InstancedMesh専用)
    mats.brassHardwareInstanced = register(
      'brassHardwareInstanced',
      '廊下壁面ブラケット照明の真鍮シェード金具 [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xe4b248,
        map: textures.brushedGold.map,
        normalMap: textures.brushedGold.normalMap,
        normalScale: new THREE.Vector2(0.5, 0.5),
        roughnessMap: textures.brushedGold.roughnessMap,
        roughness: 0.26,
        metalness: 0.82,
        emissive: new THREE.Color(0x4a2f05),
        emissiveIntensity: 0.20
      })
    );

    // 22. 5枚重ね体操マット帆布
    mats.gymMatCanvas = register(
      'gymMatCanvas',
      '突き当たりの5枚重ねふかふか体操マット帆布 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xd8dec4,
        map: textures.canvasMat.map,
        normalMap: textures.canvasMat.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.canvasMat.roughnessMap,
        roughness: 0.70,
        metalness: 0.03
      })
    );

    // 23. 体操マット側面帯・カバン革ベルト
    mats.gymMatSideBand = register(
      'gymMatSideBand',
      '体操マット持ち手側面帯・カバン背当て革素材 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x3b7a57,
        map: textures.canvasMat.map,
        normalMap: textures.canvasMat.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: textures.canvasMat.roughnessMap,
        roughness: 0.62,
        metalness: 0.05
      })
    );

    // 24. 透明なカバンシェル
    mats.transparentBackpackShell = register(
      'transparentBackpackShell',
      '学生が背負う透明なカバンのクリアシェル (512×512)',
      ['map', 'roughnessMap', 'envMap'],
      new THREE.MeshPhysicalMaterial({
        color: 0xeef7ff,
        map: textures.frostedGlass.map,
        roughnessMap: textures.frostedGlass.roughnessMap,
        roughness: 0.10,
        metalness: 0.05,
        clearcoat: 0.9,
        clearcoatRoughness: 0.08,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        side: THREE.DoubleSide,
        emissive: new THREE.Color(0x5a3e00),
        emissiveIntensity: 0.05,
        envMapIntensity: 1.4
      })
    );

    // 25. 教室引き戸・欄間のすりガラス窓
    mats.doorFrostedGlass = register(
      'doorFrostedGlass',
      '単位の門（引き戸・欄間）の採光すりガラス (512×512)',
      ['map', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xddebf2,
        map: textures.frostedGlass.map,
        roughnessMap: textures.frostedGlass.roughnessMap,
        roughness: 0.24,
        metalness: 0.08,
        transparent: true,
        opacity: 0.58,
        envMapIntensity: 1.2
      })
    );

    // 26. 学生の肌
    mats.studentSkin = register(
      'studentSkin',
      '学生の顔・手肌の有機サブサーフェス質感 (512×512)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xf4c7a5,
        map: textures.organicChar.map,
        bumpMap: textures.organicChar.bumpMap,
        bumpScale: 0.008,
        roughnessMap: textures.organicChar.roughnessMap,
        roughness: 0.56,
        metalness: 0.02
      })
    );

    // 27. 先生8人の肌
    mats.teacherSkin = register(
      'teacherSkin',
      '先生8人の顔・手肌の有機サブサーフェス質感 (512×512)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xf2c29b,
        map: textures.organicChar.map,
        bumpMap: textures.organicChar.bumpMap,
        bumpScale: 0.008,
        roughnessMap: textures.organicChar.roughnessMap,
        roughness: 0.58,
        metalness: 0.02
      })
    );

    // 28. 黒茶髪・眉・瞳
    mats.darkHair = register(
      'darkHair',
      '学生・先生の黒茶髪・眉・瞳・革靴素材 (512×512)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x261d1a,
        map: textures.organicChar.map,
        bumpMap: textures.organicChar.bumpMap,
        bumpScale: 0.02,
        roughnessMap: textures.organicChar.roughnessMap,
        roughness: 0.46,
        metalness: 0.06
      })
    );

    // 29. ベテラン先生の銀髪・口ひげ
    mats.silverHair = register(
      'silverHair',
      'ベテラン先生の銀髪・口ひげ素材 (512×512)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xc8ccd2,
        map: textures.organicChar.map,
        bumpMap: textures.organicChar.bumpMap,
        bumpScale: 0.02,
        roughnessMap: textures.organicChar.roughnessMap,
        roughness: 0.48,
        metalness: 0.05
      })
    );

    // 30. 白目・汗粒ハイライト
    mats.eyeWhite = register(
      'eyeWhite',
      'キャラクター白目・青ざめ汗粒ハイライト素材 (512×512)',
      ['map', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.frostedGlass.map,
        roughnessMap: textures.frostedGlass.roughnessMap,
        roughness: 0.16,
        metalness: 0.04
      })
    );

    // 31. 笑顔のほっぺ・口内
    mats.rosyCheek = register(
      'rosyCheek',
      '満面の笑顔のほっぺ・口内コーラルピンク素材 (512×512)',
      ['map', 'roughnessMap'],
      new THREE.MeshStandardMaterial({
        color: 0xf07578,
        map: textures.organicChar.map,
        roughnessMap: textures.organicChar.roughnessMap,
        roughness: 0.55,
        metalness: 0.02
      })
    );

    // 32. ドラッグ軌道ガイド玉・足元波紋リング
    mats.aimDropletGlow = register(
      'aimDropletGlow',
      'ドラッグ軌道ガイド玉・足元波紋リング・指ガイド発光素材 (512×512)',
      ['map', 'roughnessMap'],
      new THREE.MeshStandardMaterial({
        color: 0xffd65a,
        map: textures.brushedGold.map,
        roughnessMap: textures.brushedGold.roughnessMap,
        roughness: 0.22,
        metalness: 0.35,
        emissive: new THREE.Color(0xff9d1c),
        emissiveIntensity: 0.55,
        transparent: true,
        opacity: 0.86
      })
    );

    // 33. 紙吹雪パーティクル (InstancedMesh専用)
    mats.confettiInstanced = register(
      'confettiInstanced',
      'くす玉が割れたときの立体紙吹雪パーティクル [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap'],
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.canvasMat.map,
        normalMap: textures.canvasMat.normalMap,
        roughnessMap: textures.canvasMat.roughnessMap,
        roughness: 0.52,
        metalness: 0.08,
        side: THREE.DoubleSide
      })
    );

    // 34. 丸型接触影(AO)
    mats.contactShadowRadial = register(
      'contactShadowRadial',
      'キャラクター足元の丸型接触影(AO) (512×512)',
      ['map'],
      new THREE.MeshBasicMaterial({
        map: textures.contactShadowRadial,
        blending: THREE.MultiplyBlending,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        toneMapped: false,
        fog: false
      })
    );

    // 35. 角丸矩形接触影(AO)
    mats.contactShadowRect = register(
      'contactShadowRect',
      '引き戸枠・壁巾木・5枚重ね体操マット接地部の角丸矩形接触影(AO) (512×512)',
      ['map'],
      new THREE.MeshBasicMaterial({
        map: textures.contactShadowRect,
        blending: THREE.MultiplyBlending,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        toneMapped: false,
        fog: false
      })
    );

    // 36. 空ドームグラデーション
    mats.skyDome = register(
      'skyDome',
      '窓外に広がる青空〜夕陽ホライズンの空グラデーションドーム (512×512)',
      ['map'],
      new THREE.MeshBasicMaterial({
        map: textures.skyGradient,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false
      })
    );

    // 37. PMREM環境マップ焼き込み用：窓日差し発光面
    mats.iblSunBounce = register(
      'iblSunBounce',
      'PMREM環境マップ生成用・窓外日差しバウンス面 (512×512)',
      ['map'],
      new THREE.MeshBasicMaterial({
        color: 0xfff0cc,
        map: textures.plasterWall.map,
        side: THREE.DoubleSide
      })
    );

    // 38. PMREM環境マップ焼き込み用：木床照り返し面
    mats.iblWoodBounce = register(
      'iblWoodBounce',
      'PMREM環境マップ生成用・木目床バウンス面 (1024×1024)',
      ['map'],
      new THREE.MeshBasicMaterial({
        color: 0xb5743e,
        map: textures.corridorFloor.map,
        side: THREE.DoubleSide
      })
    );

    return {
      mats: mats,
      registry: registry
    };
  }

  global.SuresureMaterials = {
    createMaterialLibrary: createMaterialLibrary
  };
})(typeof window !== 'undefined' ? window : globalThis);
