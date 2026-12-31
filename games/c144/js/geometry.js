/* しびれあしで おしょうこう — 高分割回転体・面取り押し出し形状ビルダー（Three.js r128 完全準拠） */
(function () {
  'use strict';

  // 単調増加Yプロファイルからの滑らかな回転体生成ヘルパー
  function latheFromProfile(pts, segments) {
    const vectors = pts.map((p) => new THREE.Vector2(Math.max(0.0001, p[0]), p[1]));
    const geo = new THREE.LatheGeometry(vectors, segments || 32);
    geo.computeVertexNormals();
    return geo;
  }

  // 角丸長方形2Dシェイプ
  function roundedRectShape(w, h, r) {
    const s = new THREE.Shape();
    const hw = w * 0.5, hh = h * 0.5;
    const cr = Math.min(r, hw * 0.48, hh * 0.48);
    s.moveTo(-hw + cr, -hh);
    s.lineTo(hw - cr, -hh);
    s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
    s.lineTo(hw, hh - cr);
    s.quadraticCurveTo(hw, hh, hw - cr, hh);
    s.lineTo(-hw + cr, hh);
    s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
    s.lineTo(-hw, -hh + cr);
    s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
    return s;
  }

  // ふっくら中央が膨らんだ面取り座布団ジオメトリ（素の直方体禁止）
  function createPlumpZabutonGeometry(width, depth, thickness) {
    const w = width || 0.76;
    const d = depth || 0.72;
    const t = thickness || 0.085;
    const shape = roundedRectShape(w - 0.08, d - 0.08, 0.12);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: t * 0.42,
      bevelEnabled: true,
      bevelThickness: t * 0.45,
      bevelSize: 0.045,
      bevelSegments: 6,
      curveSegments: 18
    });
    geo.rotateX(-Math.PI / 2);
    geo.center();

    // 中央が綿でふっくら盛り上がる頂点変形
    const pos = geo.attributes.position;
    const hw = w * 0.5, hd = d * 0.5;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const nx = Math.min(1, Math.abs(vx) / hw);
      const nz = Math.min(1, Math.abs(vz) / hd);
      const dome = Math.max(0, (1 - nx * nx) * (1 - nz * nz));
      pos.setY(i, vy + (vy > 0 ? dome * 0.036 : -dome * 0.01));
    }
    geo.computeVertexNormals();
    return geo;
  }

  // 畳本体（角を滑らかに面取りした押し出しメッシュ）
  function createBeveledTatamiGeometry(w, d, h) {
    const shape = roundedRectShape(w - 0.024, d - 0.024, 0.018);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: h * 0.7,
      bevelEnabled: true,
      bevelThickness: h * 0.18,
      bevelSize: 0.012,
      bevelSegments: 3,
      curveSegments: 8
    });
    geo.rotateX(-Math.PI / 2);
    geo.center();
    geo.computeVertexNormals();
    return geo;
  }

  // 湯呑み茶碗（ろくろ回転体）
  function createTeacupGeometry() {
    return latheFromProfile([
      [0.001, 0.0],
      [0.032, 0.002],
      [0.034, 0.014],
      [0.048, 0.038],
      [0.056, 0.078],
      [0.058, 0.108],
      [0.052, 0.112],
      [0.046, 0.042],
      [0.001, 0.018]
    ], 28);
  }

  // 丸い茶菓子皿（ろくろ回転体）
  function createSweetPlateGeometry() {
    return latheFromProfile([
      [0.001, 0.0],
      [0.055, 0.002],
      [0.062, 0.01],
      [0.118, 0.024],
      [0.128, 0.034],
      [0.120, 0.036],
      [0.052, 0.014],
      [0.001, 0.012]
    ], 32);
  }

  // 丸い手荷物カゴ（編み籠回転体）
  function createBambooBasketGeometry() {
    return latheFromProfile([
      [0.001, 0.0],
      [0.13, 0.003],
      [0.165, 0.045],
      [0.188, 0.13],
      [0.176, 0.21],
      [0.186, 0.235],
      [0.168, 0.24],
      [0.156, 0.13],
      [0.12, 0.025],
      [0.001, 0.02]
    ], 32);
  }

  // 数珠袋（ふっくら面取りポーチ形状）
  function createJuzuPouchGeometry() {
    const shape = roundedRectShape(0.19, 0.12, 0.035);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.014,
      bevelSegments: 5,
      curveSegments: 14
    });
    geo.rotateX(-Math.PI / 2);
    geo.center();
    geo.computeVertexNormals();
    return geo;
  }

  // 大香炉（三足・耳付き回転体本体）
  function createLargeCenserGeometry() {
    return latheFromProfile([
      [0.001, 0.03],
      [0.11, 0.035],
      [0.165, 0.075],
      [0.205, 0.145],
      [0.188, 0.215],
      [0.162, 0.245],
      [0.184, 0.272],
      [0.172, 0.282],
      [0.148, 0.245],
      [0.001, 0.235]
    ], 36);
  }

  // 抹香鉢（回転体）
  function createMakkoBowlGeometry() {
    return latheFromProfile([
      [0.001, 0.0],
      [0.058, 0.003],
      [0.088, 0.035],
      [0.105, 0.082],
      [0.095, 0.115],
      [0.102, 0.125],
      [0.088, 0.126],
      [0.076, 0.075],
      [0.001, 0.068]
    ], 30);
  }

  // 金の燭台（伝統鶴首・蓮皿回転体）
  function createCandlestickGeometry() {
    return latheFromProfile([
      [0.001, 0.0],
      [0.095, 0.004],
      [0.086, 0.025],
      [0.035, 0.052],
      [0.022, 0.14],
      [0.034, 0.175],
      [0.020, 0.22],
      [0.022, 0.31],
      [0.072, 0.345],
      [0.078, 0.36],
      [0.028, 0.352],
      [0.001, 0.35]
    ], 30);
  }

  // 花立（回転体）
  function createFlowerVaseGeometry() {
    return latheFromProfile([
      [0.001, 0.0],
      [0.068, 0.004],
      [0.074, 0.03],
      [0.096, 0.11],
      [0.072, 0.185],
      [0.058, 0.235],
      [0.086, 0.278],
      [0.078, 0.285],
      [0.048, 0.23],
      [0.001, 0.16]
    ], 32);
  }

  // おりん鉢（真鍮回転体）
  function createOrinBowlGeometry() {
    return latheFromProfile([
      [0.001, 0.0],
      [0.045, 0.004],
      [0.082, 0.036],
      [0.092, 0.078],
      [0.086, 0.106],
      [0.080, 0.108],
      [0.078, 0.068],
      [0.040, 0.018],
      [0.001, 0.014]
    ], 32);
  }

  // 天井の丸提灯（ふっくら和紙提灯回転体）
  function createChochinGeometry() {
    return latheFromProfile([
      [0.001, 0.0],
      [0.14, 0.01],
      [0.27, 0.09],
      [0.34, 0.23],
      [0.33, 0.37],
      [0.24, 0.47],
      [0.13, 0.52],
      [0.001, 0.53]
    ], 32);
  }

  // 焼香台・脇机・須弥壇用の面取り天板付きテーブル組立体
  function buildCraftedTable(mats, opts) {
    const w = opts.width || 2.2;
    const d = opts.depth || 0.76;
    const h = opts.height || 0.74;
    const group = new THREE.Group();

    // 面取り天板
    const topShape = roundedRectShape(w, d, 0.055);
    const topGeo = new THREE.ExtrudeGeometry(topShape, {
      depth: 0.048,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.018,
      bevelSegments: 5,
      curveSegments: 14
    });
    topGeo.rotateX(-Math.PI / 2);
    topGeo.center();
    const topMesh = new THREE.Mesh(topGeo, mats.darkLacquerWood);
    topMesh.position.y = h - 0.025;
    topMesh.castShadow = true;
    topMesh.receiveShadow = true;
    group.add(topMesh);

    // 金縁飾り帯
    if (opts.goldTrim) {
      const trimShape = roundedRectShape(w - 0.06, d - 0.06, 0.04);
      const trimGeo = new THREE.ExtrudeGeometry(trimShape, {
        depth: 0.024,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 3
      });
      trimGeo.rotateX(-Math.PI / 2);
      trimGeo.center();
      const trimMesh = new THREE.Mesh(trimGeo, mats.gildedBrass);
      trimMesh.position.y = h - 0.072;
      trimMesh.castShadow = true;
      group.add(trimMesh);
    }

    // ろくろ装飾脚4本
    const legGeo = latheFromProfile([
      [0.001, 0.0],
      [0.044, 0.01],
      [0.036, 0.07],
      [0.046, h * 0.48],
      [0.038, h * 0.78],
      [0.052, h - 0.05],
      [0.001, h - 0.04]
    ], 22);
    const lx = w * 0.5 - 0.11;
    const lz = d * 0.5 - 0.10;
    [[-lx, -lz], [lx, -lz], [-lx, lz], [lx, lz]].forEach(([x, z]) => {
      const leg = new THREE.Mesh(legGeo, mats.darkLacquerWood);
      leg.position.set(x, 0, z);
      leg.castShadow = true;
      leg.receiveShadow = true;
      group.add(leg);
    });

    return group;
  }

  // 丸っこく愛嬌のある主人公リグ（膝関節・上体揺れ・お辞儀・手元線香対応）
  function buildProtagonistRig(mats) {
    const root = new THREE.Group();

    // 足元のぐらぐら波紋リング（最大3重）
    const rippleGroup = new THREE.Group();
    rippleGroup.position.y = 0.025;
    const ripples = [];
    for (let i = 0; i < 3; i++) {
      const rGeo = new THREE.TorusGeometry(0.32 + i * 0.15, 0.022 - i * 0.003, 14, 42);
      rGeo.rotateX(Math.PI / 2);
      const rMat = i % 2 === 0 ? mats.wobbleRippleYellow : mats.wobbleRippleCyan;
      const ring = new THREE.Mesh(rGeo, rMat);
      ring.visible = i === 0;
      rippleGroup.add(ring);
      ripples.push(ring);
    }
    root.add(rippleGroup);

    // 過負荷尻もち時に膝周りを回るコミカルな小さな星輪（グロ表現ゼロのポップな星玉）
    const dizzyGroup = new THREE.Group();
    dizzyGroup.position.y = 0.42;
    dizzyGroup.visible = false;
    for (let i = 0; i < 5; i++) {
      const starOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 1), i % 2 === 0 ? mats.wobbleRippleYellow : mats.wobbleRippleCyan);
      const a = (i / 5) * Math.PI * 2;
      starOrb.position.set(Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36);
      dizzyGroup.add(starOrb);
    }
    root.add(dizzyGroup);

    // 動的接触影
    const aoGeo = new THREE.PlaneGeometry(0.95, 0.95);
    aoGeo.rotateX(-Math.PI / 2);
    const aoMesh = new THREE.Mesh(aoGeo, mats.contactAOSingle);
    aoMesh.position.y = 0.006;
    root.add(aoMesh);

    // 脚・膝ピボット（ぷるぷる震える下半身）
    const legPivot = new THREE.Group();
    root.add(legPivot);

    const footGeo = new THREE.SphereGeometry(0.095, 22, 16);
    footGeo.scale(0.95, 0.58, 1.45);
    const leftFoot = new THREE.Mesh(footGeo, mats.whiteTabiSocks);
    leftFoot.position.set(-0.13, 0.055, 0.03);
    leftFoot.castShadow = true;
    const rightFoot = new THREE.Mesh(footGeo, mats.whiteTabiSocks);
    rightFoot.position.set(0.13, 0.055, 0.03);
    rightFoot.castShadow = true;
    legPivot.add(leftFoot, rightFoot);

    // ふっくら袴スカート（回転体）
    const hakamaGeo = latheFromProfile([
      [0.001, 0.08],
      [0.27, 0.09],
      [0.25, 0.28],
      [0.20, 0.48],
      [0.001, 0.50]
    ], 32);
    const hakamaMesh = new THREE.Mesh(hakamaGeo, mats.heroHakamaTeal);
    hakamaMesh.castShadow = true;
    hakamaMesh.receiveShadow = true;
    legPivot.add(hakamaMesh);

    // 腰・上体ピボット（左右揺れ＋お辞儀前傾用）
    const torsoPivot = new THREE.Group();
    torsoPivot.position.y = 0.46;
    legPivot.add(torsoPivot);

    const torsoGeo = latheFromProfile([
      [0.001, 0.0],
      [0.21, 0.03],
      [0.235, 0.19],
      [0.20, 0.36],
      [0.12, 0.44],
      [0.001, 0.45]
    ], 32);
    const torsoMesh = new THREE.Mesh(torsoGeo, mats.heroKimonoCoral);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    torsoPivot.add(torsoMesh);

    // 頭部ピボット
    const headGroup = new THREE.Group();
    headGroup.position.y = 0.58;
    torsoPivot.add(headGroup);

    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.195, 32, 24), mats.characterSkin);
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    // おかっぱ風丸髪
    const hairGeo = new THREE.SphereGeometry(0.206, 32, 22, 0, Math.PI * 2, 0, Math.PI * 0.58);
    const hairMesh = new THREE.Mesh(hairGeo, mats.characterHairDark);
    hairMesh.rotation.x = -0.14;
    hairMesh.castShadow = true;
    headGroup.add(hairMesh);

    const topBun = new THREE.Mesh(new THREE.SphereGeometry(0.072, 20, 16), mats.characterHairDark);
    topBun.position.set(0, 0.21, -0.04);
    headGroup.add(topBun);

    // 前面（-Z方向がお堂の奥向きなので、正面も背面からの振り返りも愛らしく見えるよう顔は-Z側、後ろ姿にも可愛い帯リボンを配置）
    const eyeGeo = new THREE.SphereGeometry(0.022, 14, 12);
    const leftEye = new THREE.Mesh(eyeGeo, mats.characterHairDark);
    leftEye.position.set(-0.068, 0.02, -0.178);
    const rightEye = new THREE.Mesh(eyeGeo, mats.characterHairDark);
    rightEye.position.set(0.068, 0.02, -0.178);
    headGroup.add(leftEye, rightEye);

    const cheekGeo = new THREE.SphereGeometry(0.034, 14, 12);
    cheekGeo.scale(1.2, 0.85, 0.5);
    const leftCheek = new THREE.Mesh(cheekGeo, mats.cheekBlush);
    leftCheek.position.set(-0.115, -0.03, -0.162);
    const rightCheek = new THREE.Mesh(cheekGeo, mats.cheekBlush);
    rightCheek.position.set(0.115, -0.03, -0.162);
    headGroup.add(leftCheek, rightCheek);

    // 背中の可愛い蝶々結び帯（後ろ斜めカメラからよく見えるチャームポイント）
    const obiBow = new THREE.Group();
    obiBow.position.set(0, 0.14, 0.21);
    const wingGeo = new THREE.SphereGeometry(0.085, 18, 14);
    wingGeo.scale(1.35, 0.72, 0.45);
    const wL = new THREE.Mesh(wingGeo, mats.zabutonHeroGold);
    wL.position.x = -0.075;
    wL.rotation.z = 0.28;
    const wR = new THREE.Mesh(wingGeo, mats.zabutonHeroGold);
    wR.position.x = 0.075;
    wR.rotation.z = -0.28;
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), mats.zabutonHeroGold);
    obiBow.add(wL, wR, knot);
    torsoPivot.add(obiBow);

    // 両腕＋手元に持つ線香1本
    const armGroup = new THREE.Group();
    armGroup.position.set(0, 0.28, -0.16);
    torsoPivot.add(armGroup);

    const sleeveGeo = new THREE.SphereGeometry(0.085, 20, 16);
    sleeveGeo.scale(0.85, 0.85, 1.45);
    const leftArm = new THREE.Mesh(sleeveGeo, mats.heroKimonoCoral);
    leftArm.position.set(-0.14, -0.02, -0.03);
    leftArm.rotation.y = -0.32;
    leftArm.castShadow = true;
    const rightArm = new THREE.Mesh(sleeveGeo, mats.heroKimonoCoral);
    rightArm.position.set(0.14, -0.02, -0.03);
    rightArm.rotation.y = 0.32;
    rightArm.castShadow = true;

    const handGeo = new THREE.SphereGeometry(0.048, 16, 14);
    const hands = new THREE.Mesh(handGeo, mats.characterSkin);
    hands.scale.set(1.5, 0.95, 1.0);
    hands.position.set(0, -0.03, -0.13);
    armGroup.add(leftArm, rightArm, hands);

    // 線香1本（主人公の手元）
    const incenseHolder = new THREE.Group();
    incenseHolder.position.set(0, -0.01, -0.15);
    incenseHolder.rotation.x = 0.22;
    const stickGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.28, 16);
    const stickMesh = new THREE.Mesh(stickGeo, mats.incenseStickGreen);
    stickMesh.position.y = 0.14;
    stickMesh.castShadow = true;
    const emberMesh = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 14), mats.incenseEmberTip);
    emberMesh.position.y = 0.285;
    incenseHolder.add(stickMesh, emberMesh);
    armGroup.add(incenseHolder);

    return {
      root,
      legPivot,
      torsoPivot,
      headGroup,
      armGroup,
      leftFoot,
      rightFoot,
      incenseHolder,
      emberMesh,
      ripples,
      dizzyGroup
    };
  }

  // 参列者・お坊さんキャラクタービルダー（正座／立ち姿／お坊さんの3種対応）
  function buildNPCCharacter(mats, opts) {
    const isStanding = !!opts.standing;
    const isMonk = !!opts.monk;
    const garmentMat = opts.garmentMat || mats.attendeeGarmentNavy;
    const hairMat = opts.silverHair ? mats.characterHairSilver : mats.characterHairDark;

    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    if (isStanding) {
      // 立ち姿の参列者（通路脇で会釈）
      const lowerGeo = latheFromProfile([
        [0.001, 0.04],
        [0.21, 0.05],
        [0.19, 0.42],
        [0.001, 0.44]
      ], 26);
      const lower = new THREE.Mesh(lowerGeo, garmentMat);
      lower.castShadow = true;
      lower.receiveShadow = true;
      bodyPivot.add(lower);

      const footG = new THREE.SphereGeometry(0.07, 16, 12);
      footG.scale(0.9, 0.55, 1.35);
      const f1 = new THREE.Mesh(footG, mats.whiteTabiSocks);
      f1.position.set(-0.09, 0.035, 0.04);
      const f2 = new THREE.Mesh(footG, mats.whiteTabiSocks);
      f2.position.set(0.09, 0.035, 0.04);
      bodyPivot.add(f1, f2);
    } else {
      // 正座のまるっこい下半身ベース
      const seizaGeo = latheFromProfile([
        [0.001, 0.0],
        [0.26, 0.02],
        [0.28, 0.11],
        [0.22, 0.21],
        [0.001, 0.23]
      ], 28);
      const seiza = new THREE.Mesh(seizaGeo, isMonk ? mats.monkRobeSaffron : garmentMat);
      seiza.scale.set(1.05, 1.0, 1.15);
      seiza.castShadow = true;
      seiza.receiveShadow = true;
      bodyPivot.add(seiza);
    }

    const upperPivot = new THREE.Group();
    upperPivot.position.y = isStanding ? 0.42 : 0.19;
    bodyPivot.add(upperPivot);

    const torsoGeo = latheFromProfile([
      [0.001, 0.0],
      [0.21, 0.03],
      [0.225, 0.20],
      [0.18, 0.36],
      [0.10, 0.42],
      [0.001, 0.43]
    ], 28);
    const torso = new THREE.Mesh(torsoGeo, isMonk ? mats.monkRobeSaffron : garmentMat);
    torso.castShadow = true;
    torso.receiveShadow = true;
    upperPivot.add(torso);

    if (isMonk) {
      // お坊さんの袈裟（けさ）
      const kesaGeo = new THREE.TorusGeometry(0.185, 0.048, 14, 28);
      const kesa = new THREE.Mesh(kesaGeo, mats.monkKesaBrocade);
      kesa.position.y = 0.23;
      kesa.rotation.x = Math.PI * 0.36;
      kesa.rotation.y = 0.35;
      kesa.castShadow = true;
      upperPivot.add(kesa);
    }

    // 頭部
    const headPivot = new THREE.Group();
    headPivot.position.y = 0.54;
    upperPivot.add(headPivot);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.178, 28, 20), mats.characterSkin);
    head.castShadow = true;
    headPivot.add(head);

    if (!isMonk) {
      const hairCap = new THREE.Mesh(
        new THREE.SphereGeometry(0.188, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
        hairMat
      );
      hairCap.rotation.x = -0.18;
      hairCap.castShadow = true;
      headPivot.add(hairCap);

      if (opts.hairBun) {
        const bun = new THREE.Mesh(new THREE.SphereGeometry(0.068, 18, 14), hairMat);
        bun.position.set(0, 0.16, -0.11);
        headPivot.add(bun);
      }
    }

    // にこやかな目とほっぺ（顔の正面は +Z 側を基本にし、root.rotation.y で通路側や祭壇側へ向ける）
    const eyeG = new THREE.SphereGeometry(0.02, 12, 10);
    const eL = new THREE.Mesh(eyeG, mats.characterHairDark);
    eL.position.set(-0.062, 0.02, 0.162);
    const eR = new THREE.Mesh(eyeG, mats.characterHairDark);
    eR.position.set(0.062, 0.02, 0.162);
    headPivot.add(eL, eR);

    const cheekG = new THREE.SphereGeometry(0.028, 12, 10);
    cheekG.scale(1.2, 0.8, 0.5);
    const cL = new THREE.Mesh(cheekG, mats.cheekBlush);
    cL.position.set(-0.105, -0.026, 0.148);
    const cR = new THREE.Mesh(cheekG, mats.cheekBlush);
    cR.position.set(0.105, -0.026, 0.148);
    headPivot.add(cL, cR);

    // 拍手・合掌・驚きポーズ用の左右手ピボット
    const leftHandPivot = new THREE.Group();
    leftHandPivot.position.set(-0.17, 0.22, 0.13);
    const rightHandPivot = new THREE.Group();
    rightHandPivot.position.set(0.17, 0.22, 0.13);
    const sleeveM = isMonk ? mats.monkRobeSaffron : garmentMat;

    const armG = new THREE.SphereGeometry(0.065, 16, 12);
    armG.scale(0.85, 0.85, 1.35);
    const lSleeve = new THREE.Mesh(armG, sleeveM);
    const rSleeve = new THREE.Mesh(armG, sleeveM);
    const palmG = new THREE.SphereGeometry(0.044, 14, 12);
    const lPalm = new THREE.Mesh(palmG, mats.characterSkin);
    lPalm.position.set(0.03, 0, 0.085);
    const rPalm = new THREE.Mesh(palmG, mats.characterSkin);
    rPalm.position.set(-0.03, 0, 0.085);

    leftHandPivot.add(lSleeve, lPalm);
    rightHandPivot.add(rSleeve, rPalm);
    upperPivot.add(leftHandPivot, rightHandPivot);

    // お坊さんの首かしげ渦巻きバブル（そっぽ空振り時に表示・文字記号なし）
    let swirlGroup = null;
    if (isMonk) {
      swirlGroup = new THREE.Group();
      swirlGroup.position.set(0.28, 0.88, 0);
      swirlGroup.visible = false;
      const curvePts = [];
      for (let t = 0; t <= 28; t++) {
        const ang = (t / 28) * Math.PI * 3.4;
        const rad = 0.03 + (t / 28) * 0.11;
        curvePts.push(new THREE.Vector3(Math.cos(ang) * rad, Math.sin(ang) * rad, 0));
      }
      const swirlGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 36, 0.016, 10, false);
      const swirlMesh = new THREE.Mesh(swirlGeo, mats.wobbleRippleCyan);
      swirlGroup.add(swirlMesh);
      upperPivot.add(swirlGroup);
    }

    return {
      root,
      bodyPivot,
      upperPivot,
      headPivot,
      leftHandPivot,
      rightHandPivot,
      swirlGroup
    };
  }

  // 奥で微笑む丸っこい金色の仏像1体（蓮華座InstancedMesh花弁＋透かし光背つき）
  function buildSmilingBuddhaStatue(mats) {
    const group = new THREE.Group();

    // 蓮華台座本体
    const baseGeo = latheFromProfile([
      [0.001, 0.0],
      [0.72, 0.02],
      [0.76, 0.12],
      [0.54, 0.24],
      [0.48, 0.34],
      [0.64, 0.46],
      [0.58, 0.52],
      [0.001, 0.53]
    ], 36);
    const baseMesh = new THREE.Mesh(baseGeo, mats.gildedBrass);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    group.add(baseMesh);

    // 蓮華の花弁（InstancedMesh 24枚）
    const petalShape = new THREE.Shape();
    petalShape.moveTo(0, 0);
    petalShape.quadraticCurveTo(0.11, 0.10, 0.08, 0.26);
    petalShape.quadraticCurveTo(0, 0.34, -0.08, 0.26);
    petalShape.quadraticCurveTo(-0.11, 0.10, 0, 0);
    const petalGeo = new THREE.ExtrudeGeometry(petalShape, {
      depth: 0.025,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 4
    });
    const petalInstanced = new THREE.InstancedMesh(petalGeo, mats.lotusPetalGoldInstanced, 24);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
      const ring = i < 12 ? 0 : 1;
      const idx = i % 12;
      const ang = (idx / 12) * Math.PI * 2 + ring * (Math.PI / 12);
      const rad = ring === 0 ? 0.58 : 0.52;
      dummy.position.set(Math.sin(ang) * rad, 0.38 + ring * 0.08, Math.cos(ang) * rad);
      dummy.rotation.set(0.45 - ring * 0.14, ang, 0);
      dummy.updateMatrix();
      petalInstanced.setMatrixAt(i, dummy.matrix);
    }
    petalInstanced.castShadow = true;
    group.add(petalInstanced);

    // 丸っこい坐像ボディ
    const bodyGeo = latheFromProfile([
      [0.001, 0.50],
      [0.52, 0.54],
      [0.55, 0.72],
      [0.44, 0.98],
      [0.40, 1.25],
      [0.24, 1.42],
      [0.001, 1.44]
    ], 36);
    const bodyMesh = new THREE.Mesh(bodyGeo, mats.gildedBrass);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    group.add(bodyMesh);

    // 穏やかに微笑む丸いお顔
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.32, 32, 24), mats.gildedBrass);
    headMesh.position.y = 1.70;
    headMesh.castShadow = true;
    group.add(headMesh);

    // 肉髻（にっけい：頭頂の丸い盛り上がり）と螺髪風丸粒
    const topKnot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 18), mats.gildedBrass);
    topKnot.position.set(0, 1.99, -0.02);
    group.add(topKnot);

    // にっこり閉じた慈愛の目（細い弧のトーラス）
    const smileArcGeo = new THREE.TorusGeometry(0.055, 0.011, 10, 20, Math.PI * 0.85);
    const eyeL = new THREE.Mesh(smileArcGeo, mats.darkLacquerWood);
    eyeL.position.set(-0.11, 1.71, 0.295);
    eyeL.rotation.z = 0.14;
    const eyeR = new THREE.Mesh(smileArcGeo, mats.darkLacquerWood);
    eyeR.position.set(0.11, 1.71, 0.295);
    eyeR.rotation.z = 0.14;
    const mouth = new THREE.Mesh(smileArcGeo, mats.darkLacquerWood);
    mouth.position.set(0, 1.63, 0.302);
    mouth.rotation.z = Math.PI + 0.14;
    group.add(eyeL, eyeR, mouth);

    // 合掌・定印の丸いお手て
    const hands = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 16), mats.gildedBrass);
    hands.scale.set(1.5, 0.75, 0.95);
    hands.position.set(0, 0.88, 0.38);
    group.add(hands);

    // 背後の宝珠型光背（こうはい）
    const haloShape = new THREE.Shape();
    haloShape.moveTo(0, 0);
    haloShape.bezierCurveTo(0.95, 0.15, 1.05, 1.35, 0, 2.05);
    haloShape.bezierCurveTo(-1.05, 1.35, -0.95, 0.15, 0, 0);
    const hole = new THREE.Path();
    hole.moveTo(0, 0.24);
    hole.bezierCurveTo(0.68, 0.35, 0.74, 1.22, 0, 1.74);
    hole.bezierCurveTo(-0.74, 1.22, -0.68, 0.35, 0, 0.24);
    haloShape.holes.push(hole);

    const haloGeo = new THREE.ExtrudeGeometry(haloShape, {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.018,
      bevelSegments: 5,
      curveSegments: 28
    });
    haloGeo.center();
    const haloMesh = new THREE.Mesh(haloGeo, mats.gildedBrass);
    haloMesh.position.set(0, 1.50, -0.34);
    haloMesh.castShadow = true;
    group.add(haloMesh);

    return { group, haloMesh };
  }

  // ふわふわの立体雲型「煙だま」ジオメトリ
  function createFluffySmokeBallGeometry() {
    const geo = new THREE.SphereGeometry(0.13, 24, 18);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const puff = 1 + 0.14 * Math.sin(x * 26) * Math.cos(z * 26) + 0.08 * Math.cos(y * 22);
      pos.setXYZ(i, x * puff, y * 0.92 * puff, z * puff);
    }
    geo.computeVertexNormals();
    return geo;
  }

  window.ShibireGeometry = {
    latheFromProfile,
    roundedRectShape,
    createPlumpZabutonGeometry,
    createBeveledTatamiGeometry,
    createTeacupGeometry,
    createSweetPlateGeometry,
    createBambooBasketGeometry,
    createJuzuPouchGeometry,
    createLargeCenserGeometry,
    createMakkoBowlGeometry,
    createCandlestickGeometry,
    createFlowerVaseGeometry,
    createOrinBowlGeometry,
    createChochinGeometry,
    buildCraftedTable,
    buildProtagonistRig,
    buildNPCCharacter,
    buildSmilingBuddhaStatue,
    createFluffySmokeBallGeometry
  };
})();
