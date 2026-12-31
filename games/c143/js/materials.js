(function (global) {
  'use strict';

  /**
   * 全マテリアル一元管理・登録ファクトリ（全64マテリアル完全網羅）
   * - プロジェクト内の全 THREE.*Material インスタンスはこのファイル内でのみ生成される。
   * - Three.js r128 互換のため通常 Mesh 用と InstancedMesh 用を1件の共有もなく厳格に分離し、固有 customProgramCacheKey を付与。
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

    // 01. 校舎廊下の桜・楢細幅フローリング床 [Mesh]
    mats.corridorFloorWood = register(
      'corridorFloorWood',
      '校舎廊下の桜・楢細幅フローリング床 (1024×1024)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        map: textures.corridorFloor.map,
        normalMap: textures.corridorFloor.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: textures.corridorFloor.roughnessMap,
        roughness: 0.38,
        metalness: 0.04,
        envMapIntensity: 0.95
      })
    );

    // 02. ワックス掛け鏡面ツヤ床帯 [Mesh]
    mats.waxedFloorStrip = register(
      'waxedFloorStrip',
      '滑りやすいワックス鏡面ツヤ床帯 (1024×1024)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        map: textures.waxStrip.map,
        normalMap: textures.waxStrip.normalMap,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughnessMap: textures.waxStrip.roughnessMap,
        roughness: 0.08,
        metalness: 0.10,
        emissive: new THREE.Color(0x3d2204),
        emissiveIntensity: 0.10,
        envMapIntensity: 1.85
      })
    );

    // 03. 廊下の構造柱・天井格梁・床見切り目地・戸袋枠の古材杉 [InstancedMesh専用]
    mats.cedarBeamInstanced = register(
      'cedarBeamInstanced',
      '廊下の構造柱・天井格梁・床見切り目地・戸袋柱枠の古材杉 [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x8a5632,
        map: textures.structuralCedar.map,
        normalMap: textures.structuralCedar.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.structuralCedar.roughnessMap,
        roughness: 0.60,
        metalness: 0.04,
        envMapIntensity: 0.45
      })
    );

    // 04. 左右腰壁の縦羽目板・巾木・笠木窓台の檜木目 [InstancedMesh専用]
    mats.wainscotWoodInstanced = register(
      'wainscotWoodInstanced',
      '廊下左右腰壁の縦羽目板・巾木・笠木窓台の檜木目 [InstancedMesh専用] (1024×1024)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xb87e4c,
        map: textures.wainscotHinoki.map,
        normalMap: textures.wainscotHinoki.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: textures.wainscotHinoki.roughnessMap,
        roughness: 0.52,
        metalness: 0.04,
        envMapIntensity: 0.48
      })
    );

    // 05. 左壁木製連窓サッシ・方立・中桟・鴨居 [InstancedMesh専用]
    mats.windowFrameInstanced = register(
      'windowFrameInstanced',
      '左壁木製連窓サッシ・方立・横中桟・鴨居桟の建具檜 [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xa67042,
        map: textures.doorCypress.map,
        normalMap: textures.doorCypress.normalMap,
        normalScale: new THREE.Vector2(0.80, 0.80),
        roughnessMap: textures.doorCypress.roughnessMap,
        roughness: 0.50,
        metalness: 0.05,
        envMapIntensity: 0.55
      })
    );

    // 06. 単位の門（第1〜9門の2枚連動引き戸・敷居・欄間枠・ほうき柄） [Mesh]
    mats.cedarDoorWood = register(
      'cedarDoorWood',
      '単位の門（第1〜9門の2枚連動引き戸・敷居・ほうき柄）の建具檜 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xc98c56,
        map: textures.doorCypress.map,
        normalMap: textures.doorCypress.normalMap,
        normalScale: new THREE.Vector2(0.80, 0.80),
        roughnessMap: textures.doorCypress.roughnessMap,
        roughness: 0.48,
        metalness: 0.05,
        envMapIntensity: 0.62
      })
    );

    // 07. 第10門（大講堂大扉）および終端講堂妻壁木組みの濃色古材杉 [Mesh]
    mats.cedarDoorClosedWood = register(
      'cedarDoorClosedWood',
      '第10門（大講堂大扉）および終端講堂妻壁木組みの濃色古材杉 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x6e3f20,
        map: textures.structuralCedar.map,
        normalMap: textures.structuralCedar.normalMap,
        normalScale: new THREE.Vector2(0.90, 0.90),
        roughnessMap: textures.structuralCedar.roughnessMap,
        roughness: 0.44,
        metalness: 0.06,
        envMapIntensity: 0.62
      })
    );

    // 08. 右壁の教室引き戸・掃除ロッカー・備品棚・掲示板木枠 [InstancedMesh専用]
    mats.classroomWoodInstanced = register(
      'classroomWoodInstanced',
      '右壁の教室出入口引き戸・掃除用具ロッカー・備品棚・掲示板木枠 [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xb57947,
        map: textures.doorCypress.map,
        normalMap: textures.doorCypress.normalMap,
        normalScale: new THREE.Vector2(0.80, 0.80),
        roughnessMap: textures.doorCypress.roughnessMap,
        roughness: 0.52,
        metalness: 0.04,
        envMapIntensity: 0.48
      })
    );

    // 09. 校舎廊下の右上壁・左下がり壁の漆喰モルタル壁 [Mesh]
    mats.plasterWall = register(
      'plasterWall',
      '校舎廊下の右上壁・左下がり壁の漆喰モルタル壁 (1024×1024)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xeee2cc,
        map: textures.plasterWall.map,
        bumpMap: textures.plasterWall.bumpMap,
        bumpScale: 0.024,
        roughnessMap: textures.plasterWall.roughnessMap,
        roughness: 0.88,
        metalness: 0.02,
        envMapIntensity: 0.35
      })
    );

    // 10. 廊下折り上げ格天井の遮光暗部モルタル面 [Mesh]
    mats.ceilingCofferDark = register(
      'ceilingCofferDark',
      '廊下折り上げ格天井の遮光暗部モルタル面 (1024×1024)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x8f7c66,
        map: textures.ceilingCofferPlaster.map,
        bumpMap: textures.ceilingCofferPlaster.bumpMap,
        bumpScale: 0.020,
        roughnessMap: textures.ceilingCofferPlaster.roughnessMap,
        roughness: 0.92,
        metalness: 0.01,
        envMapIntensity: 0.20
      })
    );

    // 11. 右壁教室ドア・欄間ガラス奥の暗室遮光パネル [InstancedMesh専用]
    mats.classroomInteriorDark = register(
      'classroomInteriorDark',
      '右壁教室引き戸・欄間内窓および向かい校舎窓奥の暗室遮光面 [InstancedMesh専用] (1024×1024)',
      ['map', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x1a1513,
        map: textures.plasterWall.map,
        roughnessMap: textures.plasterWall.roughnessMap,
        roughness: 0.96,
        metalness: 0.0,
        envMapIntensity: 0.08
      })
    );

    // 12. 左壁木製外窓の透明反射ガラス [InstancedMesh専用]
    mats.windowClearGlass = register(
      'windowClearGlass',
      '左壁木製連窓の透明クリアコート反射ガラス [InstancedMesh専用] (512×512)',
      ['roughnessMap', 'envMap'],
      new THREE.MeshPhysicalMaterial({
        color: 0xdff0ff,
        roughnessMap: textures.milkGlass.roughnessMap,
        roughness: 0.06,
        metalness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        envMapIntensity: 1.75
      })
    );

    // 13. 単位の門・終端高窓の縦モールすりガラス [Mesh]
    mats.doorFrostedGlass = register(
      'doorFrostedGlass',
      '単位の門（連動引き戸・欄間・終端高窓）の縦モールすりガラス (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xd6e6ee,
        map: textures.ribbedFrostedGlass.map,
        normalMap: textures.ribbedFrostedGlass.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.ribbedFrostedGlass.roughnessMap,
        roughness: 0.26,
        metalness: 0.06,
        transparent: true,
        opacity: 0.64,
        envMapIntensity: 1.15
      })
    );

    // 14. 右壁教室引き戸・上部欄間内窓の縦モールすりガラス [InstancedMesh専用]
    mats.transomGlassInstanced = register(
      'transomGlassInstanced',
      '右壁教室引き戸窓・欄間内窓の縦モールすりガラス [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xcbe0ea,
        map: textures.ribbedFrostedGlass.map,
        normalMap: textures.ribbedFrostedGlass.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.ribbedFrostedGlass.roughnessMap,
        roughness: 0.26,
        metalness: 0.06,
        transparent: true,
        opacity: 0.58,
        envMapIntensity: 1.15
      })
    );

    // 15. 壁ブラケット照明・天井ペンダント校舎灯の乳白ガラス発光シェード [InstancedMesh専用]
    mats.lampMilkGlassInstanced = register(
      'lampMilkGlassInstanced',
      '右壁ブラケット照明・天井ペンダント校舎灯の乳白ガラス発光球 [InstancedMesh専用] (512×512)',
      ['map', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xfff6e5,
        map: textures.milkGlass.map,
        roughnessMap: textures.milkGlass.roughnessMap,
        emissive: new THREE.Color(0xffae42),
        emissiveIntensity: 1.25,
        roughness: 0.22,
        metalness: 0.02,
        envMapIntensity: 0.90
      })
    );

    // 16. 壁照明周辺の暖色光だまり加算グロウ [InstancedMesh専用]
    mats.wallLampWashInstanced = register(
      'wallLampWashInstanced',
      '右壁ブラケット照明周辺の暖色光だまり加算グロウ [InstancedMesh専用] (512×512)',
      ['map'],
      new THREE.MeshBasicMaterial({
        map: textures.wallLampGlow,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        toneMapped: false,
        fog: false
      })
    );

    // 17. 右壁掲示板コルク面 [InstancedMesh専用]
    mats.corkBoardInstanced = register(
      'corkBoardInstanced',
      '右壁掲示板の粒状コルク面 [InstancedMesh専用] (512×512)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        map: textures.corkBoard.map,
        bumpMap: textures.corkBoard.bumpMap,
        bumpScale: 0.025,
        roughnessMap: textures.corkBoard.roughnessMap,
        roughness: 0.90,
        metalness: 0.01,
        envMapIntensity: 0.25
      })
    );

    // 18. 掲示板の色画用紙図画工作シート（無文字） [InstancedMesh専用]
    mats.posterPaperInstanced = register(
      'posterPaperInstanced',
      '掲示板にピン留めされた多色図画工作シート（無文字） [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.cottonCanvas.map,
        normalMap: textures.cottonCanvas.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: textures.cottonCanvas.roughnessMap,
        roughness: 0.78,
        metalness: 0.01,
        envMapIntensity: 0.35
      })
    );

    // 19. 廊下ブラケット照明アーム・天井灯金具・教室引手・丸ピン真鍮 [InstancedMesh専用]
    mats.brassHardwareInstanced = register(
      'brassHardwareInstanced',
      '壁ブラケット照明アーム・天井灯金具・教室引手・掲示板丸ピンの真鍮 [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xe4b248,
        map: textures.brushedGold.map,
        normalMap: textures.brushedGold.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: textures.brushedGold.roughnessMap,
        roughness: 0.24,
        metalness: 0.85,
        emissive: new THREE.Color(0x3b2404),
        emissiveIntensity: 0.16,
        envMapIntensity: 1.35
      })
    );

    // 20. 主役学生の濃紺ウールサージ学ラン・ズボン [Mesh]
    mats.studentNavyUniform = register(
      'studentNavyUniform',
      '主役学生の濃紺ウールサージ学ラン・ズボン (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x192544,
        map: textures.woolUniform.map,
        normalMap: textures.woolUniform.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.woolUniform.roughnessMap,
        roughness: 0.88,
        metalness: 0.02,
        envMapIntensity: 0.35
      })
    );

    // 21. 主役の本革クラリーノ深紅ランドセル本体・かぶせ・肩ベルト [Mesh]
    mats.randoseruCrimsonLeather = register(
      'randoseruCrimsonLeather',
      '主役の本革クラリーノ深紅ランドセル本体・かぶせ枠・S字肩ベルト (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshPhysicalMaterial({
        color: 0xb81d24,
        map: textures.randoseruLeather.map,
        normalMap: textures.randoseruLeather.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: textures.randoseruLeather.roughnessMap,
        roughness: 0.18,
        metalness: 0.05,
        clearcoat: 0.88,
        clearcoatRoughness: 0.10,
        envMapIntensity: 1.55
      })
    );

    // 22. ランドセル背当てクッション革パッド [Mesh]
    mats.randoseruCreamPad = register(
      'randoseruCreamPad',
      'ランドセル背当てクリームクッション革パッド (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xf2e6cf,
        map: textures.randoseruLeather.map,
        normalMap: textures.randoseruLeather.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: textures.randoseruLeather.roughnessMap,
        roughness: 0.52,
        metalness: 0.02,
        envMapIntensity: 0.55
      })
    );

    // 23. ランドセル内部の濃茶内張り [Mesh]
    mats.randoseruLiningDark = register(
      'randoseruLiningDark',
      'ランドセル内部収納室の濃茶キルティング内張り (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x2b1710,
        map: textures.cottonCanvas.map,
        normalMap: textures.cottonCanvas.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: textures.cottonCanvas.roughnessMap,
        roughness: 0.88,
        metalness: 0.01,
        envMapIntensity: 0.20
      })
    );

    // 24. ランドセル錠前・丸鋲・ナスカン・Dカン・バックル銀金具 [Mesh]
    mats.chromeHardware = register(
      'chromeHardware',
      'ランドセル錠前プレート・丸鋲・Dカン・肩ベルトバックル銀金具 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xe6ecf2,
        map: textures.chromeMetal.map,
        normalMap: textures.chromeMetal.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: textures.chromeMetal.roughnessMap,
        roughness: 0.16,
        metalness: 0.92,
        envMapIntensity: 1.70
      })
    );

    // 25. ランドセル背面ショーケース透明クリアコート窓 [Mesh]
    mats.transparentBackpackShell = register(
      'transparentBackpackShell',
      'ランドセル背面ショーケース透明クリアコートドーム窓 (512×512)',
      ['roughnessMap', 'envMap'],
      new THREE.MeshPhysicalMaterial({
        color: 0xf4faff,
        roughnessMap: textures.milkGlass.roughnessMap,
        roughness: 0.05,
        metalness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        side: THREE.DoubleSide,
        emissive: new THREE.Color(0x5a3e00),
        emissiveIntensity: 0.04,
        envMapIntensity: 2.00
      })
    );

    // 26. 白シャツ・上履き甲キャンバス・くす玉白半球布地 [Mesh]
    mats.whiteShirtFabric = register(
      'whiteShirtFabric',
      '学生詰め襟カラー・上履き甲キャンバス・先生シャツ・くす玉白殻 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xf3efe6,
        map: textures.cottonCanvas.map,
        normalMap: textures.cottonCanvas.normalMap,
        normalScale: new THREE.Vector2(0.60, 0.60),
        roughnessMap: textures.cottonCanvas.roughnessMap,
        roughness: 0.72,
        metalness: 0.02,
        envMapIntensity: 0.45
      })
    );

    // 27. 上履き赤つま先ゴムバンパー [Mesh]
    mats.uwabakiRubberRed = register(
      'uwabakiRubberRed',
      '学生上履きの赤つま先加硫ゴムバンパー (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xc92a22,
        map: textures.shoeRubber.map,
        normalMap: textures.shoeRubber.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: textures.shoeRubber.roughnessMap,
        roughness: 0.38,
        metalness: 0.04,
        envMapIntensity: 0.75
      })
    );

    // 28. 上履き靴底ゴム＆先生8人の濃茶革靴 [Mesh]
    mats.uwabakiSoleRubber = register(
      'uwabakiSoleRubber',
      '学生上履き外周ゴムソール縁＆先生8人の濃茶革靴 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x3a281e,
        map: textures.shoeRubber.map,
        normalMap: textures.shoeRubber.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: textures.shoeRubber.roughnessMap,
        roughness: 0.34,
        metalness: 0.06,
        envMapIntensity: 0.85
      })
    );

    // 29. 先生のツイードジャケット布地 [Mesh]
    mats.teacherTweedJacket = register(
      'teacherTweedJacket',
      '先生のブラウンツイードジャケット（襟ラペル付き）布地 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x6b4c38,
        map: textures.woolUniform.map,
        normalMap: textures.woolUniform.normalMap,
        normalScale: new THREE.Vector2(0.90, 0.90),
        roughnessMap: textures.woolUniform.roughnessMap,
        roughness: 0.84,
        metalness: 0.03,
        envMapIntensity: 0.38
      })
    );

    // 30. 先生のスラックス・濃灰スーツ布地 [Mesh]
    mats.teacherSlateSlacks = register(
      'teacherSlateSlacks',
      '先生のスラックス・濃灰スーツジャケット布地 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x364050,
        map: textures.woolUniform.map,
        normalMap: textures.woolUniform.normalMap,
        normalScale: new THREE.Vector2(0.80, 0.80),
        roughnessMap: textures.woolUniform.roughnessMap,
        roughness: 0.85,
        metalness: 0.03,
        envMapIntensity: 0.38
      })
    );

    // 31. 先生のネクタイ・くす玉紅殻・角帽房紐布地 [Mesh]
    mats.crimsonAccentFabric = register(
      'crimsonAccentFabric',
      '先生のネクタイ・くす玉紅殻・角帽房紐・ほうき綴じ紐布地 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xc93528,
        map: textures.cottonCanvas.map,
        normalMap: textures.cottonCanvas.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: textures.cottonCanvas.roughnessMap,
        roughness: 0.66,
        metalness: 0.04,
        envMapIntensity: 0.50
      })
    );

    // 32. 金色の単位角帽・大角帽・学ラン金ボタン・門引手 [Mesh]
    mats.goldenCreditMetal = register(
      'goldenCreditMetal',
      '金色の単位オブジェ（角帽）・大きな金の角帽・学ラン金ボタン・門真鍮引手 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xffcf48,
        map: textures.brushedGold.map,
        normalMap: textures.brushedGold.normalMap,
        normalScale: new THREE.Vector2(0.50, 0.50),
        roughnessMap: textures.brushedGold.roughnessMap,
        roughness: 0.18,
        metalness: 0.88,
        emissive: new THREE.Color(0x6e4700),
        emissiveIntensity: 0.20,
        envMapIntensity: 1.65
      })
    );

    // 33. 制服の土ぼこり汚れ(8段階)・頭上ほこり玉3個・座敷ぼうき穂 [Mesh]
    mats.soilDustClump = register(
      'soilDustClump',
      '制服の土ぼこり汚れ(8段階)・頭上ほこり玉3個・座敷ぼうき穂 (512×512)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xc8a472,
        map: textures.soilDust.map,
        bumpMap: textures.soilDust.bumpMap,
        bumpScale: 0.045,
        roughnessMap: textures.soilDust.roughnessMap,
        roughness: 0.92,
        metalness: 0.01,
        envMapIntensity: 0.28
      })
    );

    // 34. 滑走砂煙・白い風切り煙・金砂煙・ほこり花火粒子 [InstancedMesh専用]
    mats.dustSmokeInstanced = register(
      'dustSmokeInstanced',
      '滑走砂煙・白い風切り煙・金砂煙・ほこり花火パーティクル [InstancedMesh専用] (512×512)',
      ['map', 'bumpMap', 'roughnessMap'],
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.soilDust.map,
        bumpMap: textures.soilDust.bumpMap,
        bumpScale: 0.030,
        roughnessMap: textures.soilDust.roughnessMap,
        roughness: 0.84,
        metalness: 0.06
      })
    );

    // 35. 左窓の日差し光条に舞う微細な浮遊塵パーティクル [InstancedMesh専用]
    mats.sunbeamMoteInstanced = register(
      'sunbeamMoteInstanced',
      '窓辺の日差し光条に舞う微細な空気浮遊塵パーティクル [InstancedMesh専用] (512×512)',
      ['map'],
      new THREE.MeshBasicMaterial({
        color: 0xffe8ad,
        map: textures.wallLampGlow,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        toneMapped: false,
        fog: false
      })
    );

    // 36. 5枚重ねふかふか体操マット生成り帆布 [Mesh]
    mats.gymMatCanvas = register(
      'gymMatCanvas',
      '突き当たりの5枚重ねふかふか体操マット生成り帆布 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xdadfc6,
        map: textures.cottonCanvas.map,
        normalMap: textures.cottonCanvas.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.cottonCanvas.roughnessMap,
        roughness: 0.72,
        metalness: 0.02,
        envMapIntensity: 0.40
      })
    );

    // 37. 体操マット側面帯・4隅革当てコーナーパッチ・持ち手ベルト [Mesh]
    mats.gymMatSideBand = register(
      'gymMatSideBand',
      '体操マット側面帯・4隅革当てコーナーパッチ・持ち手ベルト (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x2f6e4d,
        map: textures.cottonCanvas.map,
        normalMap: textures.cottonCanvas.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: textures.cottonCanvas.roughnessMap,
        roughness: 0.62,
        metalness: 0.04,
        envMapIntensity: 0.48
      })
    );

    // 38. 学生の肌 [Mesh]
    mats.studentSkin = register(
      'studentSkin',
      '主役学生の顔・耳・親指付き手肌の有機サブサーフェス質感 (512×512)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xf4c7a5,
        map: textures.organicChar.map,
        bumpMap: textures.organicChar.bumpMap,
        bumpScale: 0.008,
        roughnessMap: textures.organicChar.roughnessMap,
        roughness: 0.56,
        metalness: 0.02,
        envMapIntensity: 0.45
      })
    );

    // 39. 先生8人の肌 [Mesh]
    mats.teacherSkin = register(
      'teacherSkin',
      '先生8人の顔・親指付き手肌の有機サブサーフェス質感 (512×512)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xf2c29b,
        map: textures.organicChar.map,
        bumpMap: textures.organicChar.bumpMap,
        bumpScale: 0.008,
        roughnessMap: textures.organicChar.roughnessMap,
        roughness: 0.58,
        metalness: 0.02,
        envMapIntensity: 0.45
      })
    );

    // 40. 学生の立体毛束8本・先生の黒茶髪・眉・瞳 [Mesh]
    mats.darkHair = register(
      'darkHair',
      '主役後頭部の立体毛束8本・先生の黒茶髪・眉・瞳素材 (512×512)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x241b18,
        map: textures.organicChar.map,
        bumpMap: textures.organicChar.bumpMap,
        bumpScale: 0.022,
        roughnessMap: textures.organicChar.roughnessMap,
        roughness: 0.46,
        metalness: 0.05,
        envMapIntensity: 0.55
      })
    );

    // 41. ベテラン先生の銀髪・口ひげ [Mesh]
    mats.silverHair = register(
      'silverHair',
      'ベテラン先生の立体銀髪・口ひげ素材 (512×512)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xc8ccd2,
        map: textures.organicChar.map,
        bumpMap: textures.organicChar.bumpMap,
        bumpScale: 0.020,
        roughnessMap: textures.organicChar.roughnessMap,
        roughness: 0.48,
        metalness: 0.05,
        envMapIntensity: 0.55
      })
    );

    // 42. 白目・汗粒ハイライト [Mesh]
    mats.eyeWhite = register(
      'eyeWhite',
      'キャラクター白目・青ざめ汗粒ハイライト素材 (512×512)',
      ['map', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.milkGlass.map,
        roughnessMap: textures.milkGlass.roughnessMap,
        roughness: 0.16,
        metalness: 0.04,
        envMapIntensity: 0.90
      })
    );

    // 43. 笑顔のほっぺ・口内コーラルピンク [Mesh]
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

    // 44. ドラッグ軌道ガイド玉・足元波紋リング・指ガイド発光 [Mesh]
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

    // 45. 紙吹雪パーティクル [InstancedMesh専用]
    mats.confettiInstanced = register(
      'confettiInstanced',
      'くす玉が割れたときの立体紙吹雪パーティクル [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap'],
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.cottonCanvas.map,
        normalMap: textures.cottonCanvas.normalMap,
        roughnessMap: textures.cottonCanvas.roughnessMap,
        roughness: 0.52,
        metalness: 0.08,
        side: THREE.DoubleSide
      })
    );

    // 46. 窓外の犬走り・石畳側溝アプローチ [Mesh]
    mats.courtyardStone = register(
      'courtyardStone',
      '窓外の校舎基礎犬走り・石畳側溝アプローチ (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        map: textures.stoneCourtyard.map,
        normalMap: textures.stoneCourtyard.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: textures.stoneCourtyard.roughnessMap,
        roughness: 0.78,
        metalness: 0.03,
        envMapIntensity: 0.35
      })
    );

    // 47. 廊下備品棚の素焼き観葉鉢・花壇縁石 [InstancedMesh専用]
    mats.terracottaStoneInstanced = register(
      'terracottaStoneInstanced',
      '廊下備品棚の素焼き観葉植物鉢・花壇縁石 [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xc9744c,
        map: textures.terracottaClay.map,
        normalMap: textures.terracottaClay.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: textures.terracottaClay.roughnessMap,
        roughness: 0.72,
        metalness: 0.03,
        envMapIntensity: 0.38
      })
    );

    // 48. 校庭の真砂土グラウンド [Mesh]
    mats.schoolyardSandGround = register(
      'schoolyardSandGround',
      '校庭の真砂土グラウンド微地形・踏み固めトラック土帯 (1024×1024)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: textures.schoolyardSand.map,
        bumpMap: textures.schoolyardSand.bumpMap,
        bumpScale: 0.045,
        roughnessMap: textures.schoolyardSand.roughnessMap,
        roughness: 0.92,
        metalness: 0.01,
        envMapIntensity: 0.30
      })
    );

    // 49. 校庭外周のクローバー草地帯 [Mesh]
    mats.courtyardTurf = register(
      'courtyardTurf',
      '校庭外周縁のクローバー草地帯 (512×512)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        map: textures.courtyardTurf.map,
        bumpMap: textures.courtyardTurf.bumpMap,
        bumpScale: 0.040,
        roughnessMap: textures.courtyardTurf.roughnessMap,
        roughness: 0.84,
        metalness: 0.02,
        envMapIntensity: 0.30
      })
    );

    // 50. 校庭花壇の赤レンガ縁 [InstancedMesh専用]
    mats.brickFlowerbedInstanced = register(
      'brickFlowerbedInstanced',
      '校庭花壇18区画の赤茶焼きレンガ縁 [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xb85a42,
        map: textures.brickEdging.map,
        normalMap: textures.brickEdging.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: textures.brickEdging.roughnessMap,
        roughness: 0.80,
        metalness: 0.02,
        envMapIntensity: 0.35
      })
    );

    // 51. 校庭3樹種38本の縦割れ樹皮幹・枝分かれ・ブランコ木製座板 [InstancedMesh専用]
    mats.treeBarkInstanced = register(
      'treeBarkInstanced',
      '校庭3樹種38本の縦割れ樹皮幹・Y字枝・ブランコ座板 [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.treeBark.map,
        normalMap: textures.treeBark.normalMap,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: textures.treeBark.roughnessMap,
        roughness: 0.90,
        metalness: 0.01,
        envMapIntensity: 0.28
      })
    );

    // 52. 校庭3樹種の有機スカルプト葉塊・花壇生垣・観葉植物葉 [InstancedMesh専用]
    mats.foliageLeafInstanced = register(
      'foliageLeafInstanced',
      '校庭3樹種の不規則葉塊・花壇生垣花房・廊下観葉植物・遠景並木 [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.leafCluster.map,
        normalMap: textures.leafCluster.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.leafCluster.roughnessMap,
        roughness: 0.48,
        metalness: 0.02,
        envMapIntensity: 0.65
      })
    );

    // 53. 校庭遊具（3連鉄棒・ジャングルジム・曲線滑り台・ブランコ）塗装鋼管 [InstancedMesh専用]
    mats.playsetMetalInstanced = register(
      'playsetMetalInstanced',
      '校庭遊具4種（鉄棒・ジャングルジム・滑り台・ブランコ）の塗装鋼管 [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.chromeMetal.map,
        normalMap: textures.chromeMetal.normalMap,
        normalScale: new THREE.Vector2(0.40, 0.40),
        roughnessMap: textures.chromeMetal.roughnessMap,
        roughness: 0.26,
        metalness: 0.28,
        envMapIntensity: 1.15
      })
    );

    // 54. 校庭タイヤ跳び列の塗装古タイヤゴム [InstancedMesh専用]
    mats.playsetTireInstanced = register(
      'playsetTireInstanced',
      '校庭タイヤ跳び遊具の塗装加硫ゴムタイヤ [InstancedMesh専用] (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.shoeRubber.map,
        normalMap: textures.shoeRubber.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.shoeRubber.roughnessMap,
        roughness: 0.42,
        metalness: 0.05,
        envMapIntensity: 0.65
      })
    );

    // 55. 校庭向かいの2階建て北校舎棟・体育館のモルタル外壁 [Mesh]
    mats.distantBuildingWall = register(
      'distantBuildingWall',
      '校庭向かいの2階建て北校舎棟・体育館のクリームモルタル外壁 (1024×1024)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0xdcd2be,
        map: textures.distantBuildingPlaster.map,
        bumpMap: textures.distantBuildingPlaster.bumpMap,
        bumpScale: 0.020,
        roughnessMap: textures.distantBuildingPlaster.roughnessMap,
        roughness: 0.86,
        metalness: 0.02,
        envMapIntensity: 0.35
      })
    );

    // 56. 体育館の切妻深緑屋根・北校舎パラペット笠木 [Mesh]
    mats.distantRoofDark = register(
      'distantRoofDark',
      '向かい体育館の切妻深緑屋根・北校舎屋上パラペット笠木 (512×512)',
      ['map', 'normalMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x354d48,
        map: textures.distantRoofMetal.map,
        normalMap: textures.distantRoofMetal.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: textures.distantRoofMetal.roughnessMap,
        roughness: 0.65,
        metalness: 0.18,
        envMapIntensity: 0.50
      })
    );

    // 57. 遠景の空気遠近が効いた緑丘陵・山並み稜線 [Mesh]
    mats.distantHillMat = register(
      'distantHillMat',
      '校庭遠方のなだらかな緑丘陵・山並み稜線メッシュ (512×512)',
      ['map', 'bumpMap', 'roughnessMap', 'envMap'],
      new THREE.MeshStandardMaterial({
        color: 0x4b6e58,
        map: textures.distantHillTurf.map,
        bumpMap: textures.distantHillTurf.bumpMap,
        bumpScale: 0.030,
        roughnessMap: textures.distantHillTurf.roughnessMap,
        roughness: 0.95,
        metalness: 0.0,
        envMapIntensity: 0.20
      })
    );

    // 58. キャラクター足元の濃い丸型接触影(AO) [Mesh]
    mats.contactShadowRadial = register(
      'contactShadowRadial',
      '主役・先生8人足元の濃い2段減衰丸型接触影(AO) (512×512)',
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

    // 59. 校庭樹木38本・遊具支柱根元の丸型接触影(AO) [InstancedMesh専用]
    mats.contactShadowRadialInstanced = register(
      'contactShadowRadialInstanced',
      '校庭樹木38本・遊具支柱根元の丸型接触影(AO) [InstancedMesh専用] (512×512)',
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

    // 60. 壁巾木際・引き戸枠・体操マット接地部の角丸矩形接触影(AO) [Mesh]
    mats.contactShadowRect = register(
      'contactShadowRect',
      '廊下壁巾木際・引き戸枠・5枚重ね体操マット接地部の角丸矩形接触影(AO) (512×512)',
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

    // 61. 右壁掃除ロッカー・ジャングルジム・花壇足元の角丸矩形接触影(AO) [InstancedMesh専用]
    mats.contactShadowRectInstanced = register(
      'contactShadowRectInstanced',
      '右壁掃除ロッカー・備品棚・ジャングルジム・花壇足元の角丸矩形接触影(AO) [InstancedMesh専用] (512×512)',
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

    // 62. 立体積雲付きの午後青空ドーム [Mesh]
    mats.skyDome = register(
      'skyDome',
      '窓外に広がる群青天頂〜午後暖色ホライズン＆立体積雲の空ドーム (1024×512)',
      ['map'],
      new THREE.MeshBasicMaterial({
        map: textures.skyGradient,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false
      })
    );

    // 63. PMREM環境マップ生成用・窓外日差しバウンス面 [Mesh]
    mats.iblSunBounce = register(
      'iblSunBounce',
      'PMREM環境マップ生成用・窓外午後日差しバウンス面 (1024×1024)',
      ['map'],
      new THREE.MeshBasicMaterial({
        color: 0xfff0cc,
        map: textures.plasterWall.map,
        side: THREE.DoubleSide
      })
    );

    // 64. PMREM環境マップ生成用・細幅木目床バウンス面 [Mesh]
    mats.iblWoodBounce = register(
      'iblWoodBounce',
      'PMREM環境マップ生成用・細幅木目床バウンス面 (1024×1024)',
      ['map'],
      new THREE.MeshBasicMaterial({
        color: 0xb8763e,
        map: textures.iblFloorBounce.map,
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
