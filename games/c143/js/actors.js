(function (global) {
  'use strict';

  /**
   * 主役・登場人物・立体小道具の滑らかな3Dメッシュ構築モジュール
   * - 素の直方体や低分割球を使わず、回転体(LatheGeometry)・面取り押し出し(ExtrudeGeometry)・
   *   チューブ(TubeGeometry)・高分割曲面で構成する。
   * - 文字・数字・記号の刻印は一切行わない。
   */

  // 単調増加Yプロファイルによる外向き法線カプセル回転体 (Three.js r128互換)
  function createCapsuleLatheGeometry(rBottom, rTop, cylinderLen, radialSegs) {
    var pts = [];
    var capSteps = 7;
    var halfL = cylinderLen * 0.5;

    for (var i = 0; i <= capSteps; i++) {
      var a = -Math.PI * 0.5 + (i / capSteps) * (Math.PI * 0.5);
      pts.push(new THREE.Vector2(Math.max(0.0001, Math.cos(a) * rBottom), -halfL + Math.sin(a) * rBottom));
    }
    for (var j = 0; j <= capSteps; j++) {
      var b = (j / capSteps) * (Math.PI * 0.5);
      pts.push(new THREE.Vector2(Math.max(0.0001, Math.cos(b) * rTop), halfL + Math.sin(b) * rTop));
    }
    var geo = new THREE.LatheGeometry(pts, radialSegs || 22);
    geo.computeVertexNormals();
    return geo;
  }

  // 角丸面取り立体形状 (中心原点)
  function createRoundedPanelGeometry(w, h, depth, radius, bevelSize) {
    var r = Math.min(radius || 0.04, w * 0.45, h * 0.45);
    var hw = w * 0.5;
    var hh = h * 0.5;
    var shape = new THREE.Shape();
    shape.moveTo(-hw + r, -hh);
    shape.lineTo(hw - r, -hh);
    shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
    shape.lineTo(hw, hh - r);
    shape.quadraticCurveTo(hw, hh, hw - r, hh);
    shape.lineTo(-hw + r, hh);
    shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
    shape.lineTo(-hw, -hh + r);
    shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

    var b = bevelSize !== undefined ? bevelSize : Math.min(0.025, depth * 0.25);
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.01, depth - b * 2),
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: b,
      bevelThickness: b,
      curveSegments: 8
    });
    geo.center();
    normalizeBoxUVs(geo, 1.2);
    geo.computeVertexNormals();
    return geo;
  }

  // ExtrudeGeometry 等のUVをボックス投影で正規化
  function normalizeBoxUVs(geo, scale) {
    geo.computeBoundingBox();
    var pos = geo.attributes.position;
    var norm = geo.attributes.normal;
    var uv = geo.attributes.uv;
    if (!pos || !norm || !uv) return;
    var s = scale || 1.0;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i);
      var y = pos.getY(i);
      var z = pos.getZ(i);
      var nx = Math.abs(norm.getX(i));
      var ny = Math.abs(norm.getY(i));
      var nz = Math.abs(norm.getZ(i));
      if (nz >= nx && nz >= ny) {
        uv.setXY(i, x * s + 0.5, y * s + 0.5);
      } else if (nx >= ny) {
        uv.setXY(i, z * s + 0.5, y * s + 0.5);
      } else {
        uv.setXY(i, x * s + 0.5, z * s + 0.5);
      }
    }
    uv.needsUpdate = true;
  }

  // 凹凸のある有機的な土ぼこり塊ジオメトリ
  function createOrganicDustBlobGeometry(radius, squashY, seed) {
    var geo = new THREE.SphereGeometry(radius, 18, 14);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i);
      var y = pos.getY(i);
      var z = pos.getZ(i);
      var lump = 1.0 + 0.16 * Math.sin(x * 13.0 + seed) * Math.cos(z * 11.0 - seed) +
        0.10 * Math.sin(y * 17.0 + seed * 2.1);
      pos.setXYZ(i, x * lump, y * squashY * lump, z * lump);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * 金色の単位オブジェ（文字や記号の刻印がない小さな金の角帽）
   */
  var cachedMortarboardGeos = null;
  function getMortarboardGeos() {
    if (cachedMortarboardGeos) return cachedMortarboardGeos;

    var crownPts = [
      new THREE.Vector2(0.001, -0.055),
      new THREE.Vector2(0.075, -0.052),
      new THREE.Vector2(0.088, -0.015),
      new THREE.Vector2(0.092, 0.035),
      new THREE.Vector2(0.001, 0.040)
    ];
    var crownGeo = new THREE.LatheGeometry(crownPts, 20);
    var boardGeo = createRoundedPanelGeometry(0.24, 0.24, 0.024, 0.022, 0.006);
    boardGeo.rotateX(Math.PI * 0.5);

    var buttonGeo = new THREE.SphereGeometry(0.022, 14, 10);
    var cordCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.055, 0),
      new THREE.Vector3(0.06, 0.052, 0.04),
      new THREE.Vector3(0.115, 0.025, 0.075),
      new THREE.Vector3(0.125, -0.045, 0.08)
    ]);
    var cordGeo = new THREE.TubeGeometry(cordCurve, 12, 0.008, 8, false);
    var tasselGeo = new THREE.ConeGeometry(0.022, 0.055, 12);

    cachedMortarboardGeos = {
      crownGeo: crownGeo,
      boardGeo: boardGeo,
      buttonGeo: buttonGeo,
      cordGeo: cordGeo,
      tasselGeo: tasselGeo
    };
    return cachedMortarboardGeos;
  }

  function createGoldenMortarboardMesh(mats, scale) {
    var g = getMortarboardGeos();
    var root = new THREE.Group();

    var crown = new THREE.Mesh(g.crownGeo, mats.goldenCreditMetal);
    crown.castShadow = true;
    root.add(crown);

    var board = new THREE.Mesh(g.boardGeo, mats.goldenCreditMetal);
    board.position.y = 0.042;
    board.rotation.y = Math.PI * 0.25;
    board.castShadow = true;
    root.add(board);

    var btn = new THREE.Mesh(g.buttonGeo, mats.goldenCreditMetal);
    btn.position.y = 0.056;
    root.add(btn);

    var cord = new THREE.Mesh(g.cordGeo, mats.crimsonAccentFabric);
    root.add(cord);

    var tassel = new THREE.Mesh(g.tasselGeo, mats.goldenCreditMetal);
    tassel.position.set(0.125, -0.062, 0.08);
    root.add(tassel);

    var s = scale || 1.0;
    root.scale.set(s, s, s);
    return root;
  }

  /**
   * 主役の限界学生 3Dモデル構築
   * - 透明カバン内に最大25個の立体単位オブジェスロットを内包
   * - 3段階の立体表情 (0〜5青ざめ顔 / 6〜11真剣な顔 / 12以上満面の笑顔)
   * - 8段階の制服土ぼこり汚れ + 8段階目で頭の上に丸いほこり玉3個
   */
  function createStudentActor(mats) {
    var root = new THREE.Group();

    // 足元の接触影(AO)
    var shadowGeo = new THREE.PlaneGeometry(1.35, 1.55);
    shadowGeo.rotateX(-Math.PI * 0.5);
    var contactShadow = new THREE.Mesh(shadowGeo, mats.contactShadowRadial);
    contactShadow.position.y = 0.014;
    root.add(contactShadow);

    // 姿勢アニメーション用ピボット
    var bodyPivot = new THREE.Group();
    bodyPivot.position.y = 0.68;
    root.add(bodyPivot);

    // 学ラン上着トルソー (回転体で裾が少し広がる滑らかなシルエット)
    var torsoPts = [
      new THREE.Vector2(0.001, -0.28),
      new THREE.Vector2(0.245, -0.27),
      new THREE.Vector2(0.220, -0.08),
      new THREE.Vector2(0.235, 0.14),
      new THREE.Vector2(0.185, 0.27),
      new THREE.Vector2(0.125, 0.32),
      new THREE.Vector2(0.001, 0.33)
    ];
    var torsoGeo = new THREE.LatheGeometry(torsoPts, 26);
    torsoGeo.scale(1.08, 1.0, 0.84);
    torsoGeo.computeVertexNormals();
    var torsoMesh = new THREE.Mesh(torsoGeo, mats.studentNavyUniform);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    bodyPivot.add(torsoMesh);

    // 白い詰め襟インナーと金ボタン3個
    var collarGeo = new THREE.CylinderGeometry(0.128, 0.134, 0.075, 22);
    var collarMesh = new THREE.Mesh(collarGeo, mats.whiteShirtFabric);
    collarMesh.position.y = 0.31;
    bodyPivot.add(collarMesh);

    var btnGeo = new THREE.SphereGeometry(0.022, 14, 10);
    for (var b = 0; b < 3; b++) {
      var goldBtn = new THREE.Mesh(btnGeo, mats.goldenCreditMetal);
      goldBtn.position.set(0, 0.20 - b * 0.11, -0.195);
      bodyPivot.add(goldBtn);
    }

    // 頭部ピボット（待機時に少しカメラ側を振り返って表情を見せる）
    var headPivot = new THREE.Group();
    headPivot.position.set(0, 0.54, 0);
    bodyPivot.add(headPivot);

    var headGeo = new THREE.SphereGeometry(0.235, 28, 22);
    var headMesh = new THREE.Mesh(headGeo, mats.studentSkin);
    headMesh.castShadow = true;
    headPivot.add(headMesh);

    // 耳と丸い鼻
    var earGeo = new THREE.SphereGeometry(0.048, 14, 12);
    var leftEar = new THREE.Mesh(earGeo, mats.studentSkin);
    leftEar.position.set(-0.225, -0.01, 0);
    headPivot.add(leftEar);
    var rightEar = new THREE.Mesh(earGeo, mats.studentSkin);
    rightEar.position.set(0.225, -0.01, 0);
    headPivot.add(rightEar);

    var noseMesh = new THREE.Mesh(new THREE.SphereGeometry(0.034, 14, 12), mats.studentSkin);
    noseMesh.position.set(0, -0.02, -0.232);
    headPivot.add(noseMesh);

    // 髪の毛キャップ + アホ毛（滑走で揺れる）
    var hairCapGeo = new THREE.SphereGeometry(0.248, 26, 20, 0, Math.PI * 2, 0, Math.PI * 0.58);
    var hairCap = new THREE.Mesh(hairCapGeo, mats.darkHair);
    hairCap.rotation.x = -0.16;
    hairCap.position.y = 0.02;
    hairCap.castShadow = true;
    headPivot.add(hairCap);

    var ahogeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.23, -0.02),
      new THREE.Vector3(0.04, 0.33, 0.03),
      new THREE.Vector3(0.11, 0.36, 0.08)
    ]);
    var ahogeMesh = new THREE.Mesh(
      new THREE.TubeGeometry(ahogeCurve, 12, 0.022, 10, false),
      mats.darkHair
    );
    headPivot.add(ahogeMesh);

    // --- 3段階の立体表情パーツ (-Zが顔の正面、カメラからも見やすいよう大きめ造形) ---
    var faceGroup = new THREE.Group();
    headPivot.add(faceGroup);

    // 通常・真剣用の丸い目
    var normalEyesGroup = new THREE.Group();
    var eyeWhiteGeo = new THREE.SphereGeometry(0.046, 16, 14);
    eyeWhiteGeo.scale(1.0, 1.15, 0.55);
    var pupilGeo = new THREE.SphereGeometry(0.028, 14, 12);
    pupilGeo.scale(1.0, 1.15, 0.6);

    [-1, 1].forEach(function (side) {
      var ew = new THREE.Mesh(eyeWhiteGeo, mats.eyeWhite);
      ew.position.set(side * 0.088, 0.025, -0.212);
      normalEyesGroup.add(ew);

      var ep = new THREE.Mesh(pupilGeo, mats.darkHair);
      ep.position.set(side * 0.086, 0.025, -0.232);
      normalEyesGroup.add(ep);
    });
    faceGroup.add(normalEyesGroup);

    // 満面の笑顔用のアーチ目 (12個以上)
    var smileEyesGroup = new THREE.Group();
    [-1, 1].forEach(function (side) {
      var archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.048, 0.018, -0.222),
        new THREE.Vector3(side * 0.088, 0.055, -0.228),
        new THREE.Vector3(side * 0.128, 0.018, -0.222)
      ]);
      var archMesh = new THREE.Mesh(
        new THREE.TubeGeometry(archCurve, 12, 0.013, 8, false),
        mats.darkHair
      );
      smileEyesGroup.add(archMesh);
    });
    smileEyesGroup.visible = false;
    faceGroup.add(smileEyesGroup);

    // 眉毛左右（角度で青ざめ困り眉 / 真剣キリッ眉 / 笑顔ふんわり眉に切り替え）
    var browGeo = createCapsuleLatheGeometry(0.012, 0.012, 0.068, 10);
    browGeo.rotateZ(Math.PI * 0.5);
    var leftBrow = new THREE.Mesh(browGeo, mats.darkHair);
    leftBrow.position.set(-0.088, 0.095, -0.216);
    faceGroup.add(leftBrow);

    var rightBrow = new THREE.Mesh(browGeo, mats.darkHair);
    rightBrow.position.set(0.088, 0.095, -0.216);
    faceGroup.add(rightBrow);

    // 口3種類 (への字困り口 / 引き結び真剣口 / 満面の笑顔口)
    var paleMouthCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.055, -0.095, -0.216),
      new THREE.Vector3(0, -0.072, -0.224),
      new THREE.Vector3(0.055, -0.095, -0.216)
    ]);
    var paleMouth = new THREE.Mesh(
      new THREE.TubeGeometry(paleMouthCurve, 12, 0.011, 8, false),
      mats.darkHair
    );
    faceGroup.add(paleMouth);

    var seriousMouth = new THREE.Mesh(
      createCapsuleLatheGeometry(0.010, 0.010, 0.075, 10).rotateZ(Math.PI * 0.5),
      mats.darkHair
    );
    seriousMouth.position.set(0, -0.082, -0.222);
    seriousMouth.visible = false;
    faceGroup.add(seriousMouth);

    var smileMouth = new THREE.Mesh(
      new THREE.SphereGeometry(0.062, 16, 12, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55),
      mats.rosyCheek
    );
    smileMouth.scale.set(1.15, 0.85, 0.45);
    smileMouth.position.set(0, -0.065, -0.212);
    smileMouth.visible = false;
    faceGroup.add(smileMouth);

    // 青ざめ顔用の立体汗粒2個 (0〜5個時のみ表示)
    var sweatGroup = new THREE.Group();
    var sweatPts = [
      new THREE.Vector2(0.001, -0.025),
      new THREE.Vector2(0.022, -0.012),
      new THREE.Vector2(0.012, 0.018),
      new THREE.Vector2(0.001, 0.036)
    ];
    var sweatGeo = new THREE.LatheGeometry(sweatPts, 14);
    var sw1 = new THREE.Mesh(sweatGeo, mats.eyeWhite);
    sw1.position.set(0.195, 0.09, -0.14);
    sw1.rotation.z = -0.25;
    sweatGroup.add(sw1);
    var sw2 = new THREE.Mesh(sweatGeo, mats.eyeWhite);
    sw2.position.set(-0.185, 0.05, -0.15);
    sw2.rotation.z = 0.22;
    sw2.scale.setScalar(0.82);
    sweatGroup.add(sw2);
    faceGroup.add(sweatGroup);

    // 満面の笑顔用の赤いほっぺ (12個以上時)
    var cheekGroup = new THREE.Group();
    var cheekGeo = new THREE.SphereGeometry(0.038, 14, 10);
    cheekGeo.scale(1.2, 0.75, 0.4);
    [-1, 1].forEach(function (side) {
      var ck = new THREE.Mesh(cheekGeo, mats.rosyCheek);
      ck.position.set(side * 0.135, -0.032, -0.205);
      cheekGroup.add(ck);
    });
    cheekGroup.visible = false;
    faceGroup.add(cheekGroup);

    // 勝ちエンディング(6〜11個)で先生から授与される「大きな金の角帽」
    var ceremonyBigCap = createGoldenMortarboardMesh(mats, 1.95);
    ceremonyBigCap.position.set(0, 0.23, 0);
    ceremonyBigCap.visible = false;
    headPivot.add(ceremonyBigCap);

    // --- 腕・脚の関節構造 ---
    function makeArm(side) {
      var pivot = new THREE.Group();
      pivot.position.set(side * 0.265, 0.21, 0);
      var sleeve = new THREE.Mesh(createCapsuleLatheGeometry(0.062, 0.072, 0.24, 18), mats.studentNavyUniform);
      sleeve.position.y = -0.13;
      sleeve.castShadow = true;
      pivot.add(sleeve);

      var cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.060, 0.035, 16), mats.whiteShirtFabric);
      cuff.position.y = -0.25;
      pivot.add(cuff);

      var hand = new THREE.Mesh(new THREE.SphereGeometry(0.060, 16, 14), mats.studentSkin);
      hand.position.y = -0.30;
      hand.castShadow = true;
      pivot.add(hand);
      return pivot;
    }

    function makeLeg(side) {
      var pivot = new THREE.Group();
      pivot.position.set(side * 0.115, -0.24, 0);
      var pants = new THREE.Mesh(createCapsuleLatheGeometry(0.072, 0.084, 0.28, 18), mats.studentNavyUniform);
      pants.position.y = -0.15;
      pants.castShadow = true;
      pivot.add(pants);

      // 白い上履き + 赤いつま先ゴム
      var shoeGroup = new THREE.Group();
      shoeGroup.position.set(0, -0.33, -0.04);
      var shoeBody = new THREE.Mesh(
        createCapsuleLatheGeometry(0.062, 0.066, 0.13, 16).rotateX(Math.PI * 0.5),
        mats.whiteShirtFabric
      );
      shoeBody.scale.set(1.05, 0.78, 1.0);
      shoeBody.castShadow = true;
      shoeGroup.add(shoeBody);

      var toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 12), mats.crimsonAccentFabric);
      toeCap.scale.set(1.04, 0.68, 0.65);
      toeCap.position.set(0, -0.005, -0.082);
      shoeGroup.add(toeCap);

      pivot.add(shoeGroup);
      return pivot;
    }

    var leftArm = makeArm(-1);
    var rightArm = makeArm(1);
    var leftLeg = makeLeg(-1);
    var rightLeg = makeLeg(1);
    bodyPivot.add(leftArm, rightArm, leftLeg, rightLeg);

    // --- 背中の透明なカバン（最大25個の単位オブジェが1個ずつ目に見えて積み上がる） ---
    var backpackGroup = new THREE.Group();
    backpackGroup.position.set(0, 0.06, 0.255);
    bodyPivot.add(backpackGroup);

    var backPlate = new THREE.Mesh(
      createRoundedPanelGeometry(0.46, 0.52, 0.045, 0.06, 0.012),
      mats.gymMatSideBand
    );
    backPlate.position.z = -0.075;
    backPlate.castShadow = true;
    backpackGroup.add(backPlate);

    // 肩ベルト左右 + 真鍮バックル
    [-1, 1].forEach(function (side) {
      var strapCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.14, 0.22, -0.08),
        new THREE.Vector3(side * 0.19, 0.26, -0.24),
        new THREE.Vector3(side * 0.18, 0.02, -0.44),
        new THREE.Vector3(side * 0.15, -0.18, -0.10)
      ]);
      var strap = new THREE.Mesh(
        new THREE.TubeGeometry(strapCurve, 16, 0.024, 8, false),
        mats.gymMatSideBand
      );
      backpackGroup.add(strap);

      var buckle = new THREE.Mesh(new THREE.TorusGeometry(0.030, 0.008, 8, 16), mats.goldenCreditMetal);
      buckle.position.set(side * 0.14, -0.21, 0.10);
      backpackGroup.add(buckle);
    });

    // カバン内部の最大25個の立体単位オブジェスロット (5列 × 5段)
    var backpackCreditSlots = [];
    for (var row = 0; row < 5; row++) {
      for (var col = 0; col < 5; col++) {
        var slotIdx = row * 5 + col;
        var miniCap = createGoldenMortarboardMesh(mats, 0.34);
        var sx = (col - 2) * 0.078;
        var sy = -0.175 + row * 0.086;
        var sz = ((row + col) % 2 === 0) ? 0.018 : -0.016;
        miniCap.position.set(sx, sy, sz);
        miniCap.rotation.set(0.22, (slotIdx * 0.5) % 1.2 - 0.6, ((col - 2) * 0.08));
        miniCap.visible = false;
        backpackGroup.add(miniCap);
        backpackCreditSlots.push(miniCap);
      }
    }

    // 透明クリアシェル（中身がはっきり透けて見え、溜まるほど黄金に輝く）
    var clearShell = new THREE.Mesh(
      createRoundedPanelGeometry(0.45, 0.50, 0.17, 0.07, 0.022),
      mats.transparentBackpackShell
    );
    clearShell.position.z = 0.02;
    clearShell.renderOrder = 4;
    backpackGroup.add(clearShell);

    // --- 8段階の制服土ぼこり汚れ + 8段階目の頭上ほこり玉3個 ---
    // stage 1 = 汚れ0、stage 2..8 で段階的に立体ほこりパッチが増え、stage 8 で頭上に丸いほこり玉が3個乗る
    var stageDustGroups = [];
    for (var st = 0; st <= 8; st++) {
      stageDustGroups.push([]);
    }

    function attachDustPatch(parent, stageMin, x, y, z, r, squashY, seed) {
      var mesh = new THREE.Mesh(createOrganicDustBlobGeometry(r, squashY, seed), mats.soilDustClump);
      mesh.position.set(x, y, z);
      mesh.visible = false;
      parent.add(mesh);
      stageDustGroups[stageMin].push(mesh);
      return mesh;
    }

    // 2段階目: 両膝にほこり
    attachDustPatch(leftLeg, 2, 0.01, -0.16, -0.072, 0.062, 0.85, 1.1);
    attachDustPatch(rightLeg, 2, -0.01, -0.15, -0.072, 0.060, 0.85, 2.3);
    // 3段階目: 両肘・袖口にほこり
    attachDustPatch(leftArm, 3, -0.03, -0.16, -0.052, 0.056, 0.85, 3.7);
    attachDustPatch(rightArm, 3, 0.03, -0.15, -0.052, 0.056, 0.85, 4.4);
    // 4段階目: お腹と裾がしっかりほこり模様になる
    attachDustPatch(bodyPivot, 4, -0.07, -0.12, -0.205, 0.095, 0.78, 5.2);
    attachDustPatch(bodyPivot, 4, 0.08, -0.16, -0.198, 0.088, 0.78, 6.1);
    attachDustPatch(bodyPivot, 4, 0.0, -0.22, -0.212, 0.082, 0.70, 6.8);
    // 5段階目: 胸と両肩にほこり
    attachDustPatch(bodyPivot, 5, -0.11, 0.09, -0.202, 0.082, 0.75, 7.5);
    attachDustPatch(bodyPivot, 5, 0.12, 0.12, -0.195, 0.078, 0.75, 8.2);
    attachDustPatch(leftArm, 5, -0.04, -0.04, 0.02, 0.066, 0.82, 8.9);
    // 6段階目: 背中・腰まわりにもほこり
    attachDustPatch(bodyPivot, 6, -0.16, -0.18, 0.175, 0.088, 0.75, 9.4);
    attachDustPatch(bodyPivot, 6, 0.16, -0.15, 0.175, 0.085, 0.75, 10.1);
    // 7段階目: 頬・こめかみ・髪横にもコミカルなほこり
    attachDustPatch(headPivot, 7, -0.18, -0.05, -0.15, 0.056, 0.80, 11.3);
    attachDustPatch(headPivot, 7, 0.18, 0.06, -0.14, 0.054, 0.80, 12.0);
    attachDustPatch(rightArm, 7, 0.05, -0.05, 0.02, 0.068, 0.82, 12.7);
    // 8段階目(最大): 全身ほこり追加 + 頭の上に丸いほこり玉が3個乗る！
    attachDustPatch(bodyPivot, 8, 0.0, 0.02, -0.215, 0.096, 0.72, 13.5);
    var headDustBalls = [];
    var ballOffsets = [
      [-0.105, 0.275, -0.03, 0.082],
      [0.105, 0.272, -0.02, 0.080],
      [0.0, 0.345, 0.01, 0.090]
    ];
    for (var hb = 0; hb < 3; hb++) {
      var bo = ballOffsets[hb];
      var ball = attachDustPatch(headPivot, 8, bo[0], bo[1], bo[2], bo[3], 0.96, 15.0 + hb * 2.1);
      headDustBalls.push(ball);
    }

    // 状態同期メソッド
    var currentCreditsShown = -1;
    var currentFaceShown = '';
    var currentDustShown = -1;

    function syncVisualState(studentState, endingState, animPhase) {
      root.position.set(studentState.x, 0, studentState.z);

      // 1. カバン内の単位オブジェ個数 (0..25) と黄金の輝き
      if (currentCreditsShown !== studentState.backpackVisibleCredits) {
        currentCreditsShown = studentState.backpackVisibleCredits;
        for (var i = 0; i < backpackCreditSlots.length; i++) {
          backpackCreditSlots[i].visible = (i < currentCreditsShown);
        }
        var glowRatio = Math.min(1.0, currentCreditsShown / 12.0);
        mats.transparentBackpackShell.emissiveIntensity = 0.05 + glowRatio * 0.55;
      }

      // 2. 3段階の顔つき変化 (0〜5青ざめ顔 / 6〜11真剣な顔 / 12以上満面の笑顔)
      if (currentFaceShown !== studentState.faceState) {
        currentFaceShown = studentState.faceState;
        if (currentFaceShown === 'PALE_ANXIOUS') {
          mats.studentSkin.color.setHex(0xe2c7be);
          normalEyesGroup.visible = true;
          smileEyesGroup.visible = false;
          sweatGroup.visible = true;
          cheekGroup.visible = false;
          paleMouth.visible = true;
          seriousMouth.visible = false;
          smileMouth.visible = false;
          leftBrow.rotation.z = 0.28;
          rightBrow.rotation.z = -0.28;
        } else if (currentFaceShown === 'FOCUSED_SERIOUS') {
          mats.studentSkin.color.setHex(0xf4c7a5);
          normalEyesGroup.visible = true;
          smileEyesGroup.visible = false;
          sweatGroup.visible = false;
          cheekGroup.visible = false;
          paleMouth.visible = false;
          seriousMouth.visible = true;
          smileMouth.visible = false;
          leftBrow.rotation.z = -0.24;
          rightBrow.rotation.z = 0.24;
        } else {
          mats.studentSkin.color.setHex(0xf8cbb0);
          normalEyesGroup.visible = false;
          smileEyesGroup.visible = true;
          sweatGroup.visible = false;
          cheekGroup.visible = true;
          paleMouth.visible = false;
          seriousMouth.visible = false;
          smileMouth.visible = true;
          leftBrow.rotation.z = 0.10;
          rightBrow.rotation.z = -0.10;
        }
      }

      // 3. 8段階の制服土ぼこり汚れ + 頭上ほこり玉3個
      if (currentDustShown !== studentState.dustStage) {
        currentDustShown = studentState.dustStage;
        for (var sIdx = 2; sIdx <= 8; sIdx++) {
          var vis = (currentDustShown >= sIdx);
          var list = stageDustGroups[sIdx];
          for (var k = 0; k < list.length; k++) {
            list[k].visible = vis;
          }
        }
        // 制服自体の色味も少しずつ土ぼこり色に馴染ませる
        var dustLerp = (currentDustShown - 1) / 7.0;
        var baseCol = new THREE.Color(0x20305a);
        var dustyCol = new THREE.Color(0x524b4a);
        baseCol.lerp(dustyCol, dustLerp * 0.55);
        mats.studentNavyUniform.color.copy(baseCol);
      }

      // 頭上のほこり玉3個のぷるぷる揺れ
      if (studentState.dustStage >= 8) {
        for (var bIdx = 0; bIdx < headDustBalls.length; bIdx++) {
          headDustBalls[bIdx].position.y =
            ballOffsets[bIdx][1] + Math.sin(animPhase * 6.0 + bIdx * 1.8) * 0.015;
        }
      }

      // 4. ポーズアニメーション
      ceremonyBigCap.visible = false;
      contactShadow.visible = true;
      contactShadow.scale.set(1, 1, 1);

      var pose = studentState.pose;
      if (pose === 'CROUCH_READY') {
        bodyPivot.position.set(0, 0.64 + Math.sin(animPhase * 3.5) * 0.02, 0);
        bodyPivot.rotation.set(-0.18, studentState.yaw, 0);
        // 待機中はカメラ（後方）へ少し顔を向けて表情とカバンを両方見せる
        headPivot.rotation.set(0.14, 0.58 + Math.sin(animPhase * 1.8) * 0.14, 0);
        leftArm.rotation.set(-0.45, 0, 0.25);
        rightArm.rotation.set(0.45, 0, -0.25);
        leftLeg.rotation.set(0.32, 0, 0);
        rightLeg.rotation.set(-0.28, 0, 0);
      } else if (pose === 'COILED_AIM') {
        var shake = Math.sin(animPhase * 28.0) * 0.018;
        bodyPivot.position.set(shake, 0.54, 0.10);
        bodyPivot.rotation.set(-0.42, studentState.yaw, 0);
        headPivot.rotation.set(0.38, 0, 0);
        leftArm.rotation.set(0.75, 0, 0.32);
        rightArm.rotation.set(0.75, 0, -0.32);
        leftLeg.rotation.set(0.55, 0, 0);
        rightLeg.rotation.set(-0.55, 0, 0);
      } else if (pose === 'SLIDING') {
        // 豪快な腹ばいヘッドスライディング！ カバンが上を向いて単位オブジェがよく見える
        bodyPivot.position.set(0, 0.28, 0);
        bodyPivot.rotation.set(-1.34, studentState.yaw, -studentState.vx * 0.04);
        headPivot.rotation.set(0.95, 0, 0);
        leftArm.rotation.set(-2.35, 0, 0.22);
        rightArm.rotation.set(-2.35, 0, -0.22);
        leftLeg.rotation.set(0.18 + Math.sin(animPhase * 18.0) * 0.12, 0, 0.10);
        rightLeg.rotation.set(0.18 - Math.sin(animPhase * 18.0) * 0.12, 0, -0.10);
        contactShadow.scale.set(1.15, 1.0, 1.45);
      } else if (pose === 'BRAKE_SPREAD') {
        // タップブレーキ：両手足をムササビのように大きく広げて床にキュッと踏ん張る！
        bodyPivot.position.set(0, 0.33, 0);
        bodyPivot.rotation.set(-1.12, studentState.yaw, 0);
        headPivot.rotation.set(0.82, 0, 0);
        leftArm.rotation.set(-1.55, 0, 1.15);
        rightArm.rotation.set(-1.55, 0, -1.15);
        leftLeg.rotation.set(0.25, 0, 0.68);
        rightLeg.rotation.set(0.25, 0, -0.68);
        contactShadow.scale.set(1.5, 1.0, 1.3);
      } else if (pose === 'TOSSED_AIR') {
        // 大勝ち: 先生8人全員で3回胴上げ！
        var ep = endingState ? endingState.progressSteps : 0;
        var cycleLen = 52.0;
        var tossIdx = Math.floor(ep / cycleLen);
        var bounceY = 0;
        if (tossIdx < 3) {
          var u = (ep % cycleLen) / cycleLen;
          bounceY = Math.sin(u * Math.PI) * 2.45;
        } else {
          bounceY = Math.abs(Math.sin(animPhase * 4.5)) * 0.18;
        }
        bodyPivot.position.set(0, 0.95 + bounceY, 0);
        bodyPivot.rotation.set(
          tossIdx < 3 ? -0.35 + Math.sin(ep * 0.12) * 0.25 : 0.05,
          Math.PI, // カメラに向かって満面の笑顔！
          Math.sin(animPhase * 5.0) * 0.12
        );
        headPivot.rotation.set(0, 0, 0);
        leftArm.rotation.set(-2.6, 0, 0.45);
        rightArm.rotation.set(-2.6, 0, -0.45);
        leftLeg.rotation.set(-0.2, 0, 0.22);
        rightLeg.rotation.set(-0.2, 0, -0.22);
        var sScale = Math.max(0.45, 1.1 - bounceY * 0.22);
        contactShadow.scale.set(sScale, 1.0, sScale);
      } else if (pose === 'PAT_DUST') {
        // 勝ち: 制服のほこりを手で2回パンパンとはたいて胸を張り、大きな金の角帽を授与される
        var wp = endingState ? endingState.progressSteps : 0;
        bodyPivot.position.set(0, 0.68, 0);
        bodyPivot.rotation.set(0.06, Math.PI, 0);
        headPivot.rotation.set(-0.08, 0, 0);
        if (wp < 56) {
          // 2回パンパンとはたくモーション
          var patWave = Math.sin((wp / 56) * Math.PI * 4.0);
          leftArm.rotation.set(-0.85, 0, -0.35 + patWave * 0.45);
          rightArm.rotation.set(-0.85, 0, 0.35 - patWave * 0.45);
        } else {
          // 胸を張ってガッツポーズ + 大きな金の角帽が頭に乗る！
          ceremonyBigCap.visible = true;
          var dropT = Math.min(1.0, (wp - 56) / 22.0);
          ceremonyBigCap.position.y = 0.24 + (1.0 - dropT) * 0.75;
          leftArm.rotation.set(-2.2, 0, 0.35);
          rightArm.rotation.set(-0.5, 0, -0.35);
        }
        leftLeg.rotation.set(0, 0, 0.08);
        rightLeg.rotation.set(0, 0, -0.08);
      } else if (pose === 'MAT_STUCK') {
        // 負け: 5枚重ねのふかふか体操マットの山に頭からズボッと突っ込み、お尻と足だけ出してバタバタ！
        bodyPivot.position.set(0, 0.96, -1.15);
        bodyPivot.rotation.set(-2.05, 0, 0);
        headPivot.rotation.set(0.2, 0, 0);
        leftArm.rotation.set(-0.6, 0, 0.3);
        rightArm.rotation.set(-0.6, 0, -0.3);
        var kick = Math.sin(animPhase * 15.0) * 0.52;
        leftLeg.rotation.set(kick, 0, 0.12);
        rightLeg.rotation.set(-kick, 0, -0.12);
        contactShadow.visible = false;
      }

      ahogeMesh.rotation.z = Math.sin(animPhase * 8.0) * 0.16;
    }

    return {
      root: root,
      bodyPivot: bodyPivot,
      backpackGroup: backpackGroup,
      syncVisualState: syncVisualState
    };
  }

  /**
   * コミカルな先生 3Dモデル (全8人それぞれ髪色・眼鏡・ひげ・体型に個性をつける)
   */
  function createTeacherActor(mats, index) {
    var root = new THREE.Group();

    var shadowGeo = new THREE.PlaneGeometry(1.2, 1.2);
    shadowGeo.rotateX(-Math.PI * 0.5);
    var contactShadow = new THREE.Mesh(shadowGeo, mats.contactShadowRadial);
    contactShadow.position.y = 0.013;
    root.add(contactShadow);

    var bodyPivot = new THREE.Group();
    bodyPivot.position.y = 0.80;
    root.add(bodyPivot);

    var bellyFactor = 1.0 + (index % 3) * 0.10;
    var torsoPts = [
      new THREE.Vector2(0.001, -0.34),
      new THREE.Vector2(0.26 * bellyFactor, -0.32),
      new THREE.Vector2(0.28 * bellyFactor, -0.05),
      new THREE.Vector2(0.25, 0.22),
      new THREE.Vector2(0.16, 0.35),
      new THREE.Vector2(0.001, 0.36)
    ];
    var torsoGeo = new THREE.LatheGeometry(torsoPts, 22);
    torsoGeo.scale(1.05, 1.0, 0.86);
    var jacketMat = (index % 2 === 0) ? mats.teacherTweedJacket : mats.teacherSlateSlacks;
    var torso = new THREE.Mesh(torsoGeo, jacketMat);
    torso.castShadow = true;
    bodyPivot.add(torso);

    // 白シャツVゾーンと赤いネクタイ／蝶ネクタイ
    var shirtV = new THREE.Mesh(createRoundedPanelGeometry(0.16, 0.22, 0.05, 0.03, 0.01), mats.whiteShirtFabric);
    shirtV.position.set(0, 0.21, -0.19);
    bodyPivot.add(shirtV);

    var tie = new THREE.Mesh(createRoundedPanelGeometry(0.07, 0.18, 0.04, 0.02, 0.008), mats.crimsonAccentFabric);
    tie.position.set(0, 0.17, -0.21);
    bodyPivot.add(tie);

    // 頭部
    var headPivot = new THREE.Group();
    headPivot.position.set(0, 0.58, 0);
    bodyPivot.add(headPivot);

    var head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 24, 18), mats.teacherSkin);
    head.castShadow = true;
    headPivot.add(head);

    var hairMat = (index % 3 === 0) ? mats.silverHair : mats.darkHair;
    var hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.242, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
      hairMat
    );
    hair.rotation.x = -0.22;
    hair.position.y = 0.02;
    headPivot.add(hair);

    // 丸眼鏡（偶数番の先生）
    if (index % 2 === 0) {
      var glassMat = mats.goldenCreditMetal;
      [-1, 1].forEach(function (s) {
        var rim = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.008, 8, 18), glassMat);
        rim.position.set(s * 0.085, 0.03, -0.225);
        headPivot.add(rim);
      });
    }

    // 口ひげ（3の倍数の先生）
    if (index % 3 === 0) {
      var stache = new THREE.Mesh(
        createCapsuleLatheGeometry(0.018, 0.018, 0.11, 12).rotateZ(Math.PI * 0.5),
        mats.silverHair
      );
      stache.position.set(0, -0.055, -0.225);
      headPivot.add(stache);
    }

    // びっくり時に飛び出す大きな白目と黒目
    var eyesGroup = new THREE.Group();
    var eyeMeshes = [];
    [-1, 1].forEach(function (s) {
      var ew = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 12), mats.eyeWhite);
      ew.position.set(s * 0.082, 0.03, -0.205);
      eyesGroup.add(ew);
      var ep = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), mats.darkHair);
      ep.position.set(s * 0.082, 0.03, -0.232);
      eyesGroup.add(ep);
      eyeMeshes.push(ew);
    });
    headPivot.add(eyesGroup);

    // 笑顔・びっくり口
    var mouth = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), mats.rosyCheek);
    mouth.position.set(0, -0.095, -0.215);
    mouth.scale.set(1.0, 0.6, 0.5);
    headPivot.add(mouth);

    // 大勝ち＋汚れ最大時の先生ほこりまみれ装飾
    var dustyGroup = new THREE.Group();
    var d1 = new THREE.Mesh(createOrganicDustBlobGeometry(0.085, 0.92, index + 1.5), mats.soilDustClump);
    d1.position.set(0, 0.27, 0);
    dustyGroup.add(d1);
    var d2 = new THREE.Mesh(createOrganicDustBlobGeometry(0.095, 0.75, index + 3.2), mats.soilDustClump);
    d2.position.set(0.05, 0.02, -0.22);
    bodyPivot.add(d2);
    d2.visible = false;
    dustyGroup.visible = false;
    headPivot.add(dustyGroup);

    // 腕・脚
    function makeTeacherArm(side) {
      var p = new THREE.Group();
      p.position.set(side * 0.29, 0.24, 0);
      var arm = new THREE.Mesh(createCapsuleLatheGeometry(0.058, 0.068, 0.28, 16), jacketMat);
      arm.position.y = -0.15;
      arm.castShadow = true;
      p.add(arm);
      var hand = new THREE.Mesh(new THREE.SphereGeometry(0.058, 14, 12), mats.teacherSkin);
      hand.position.y = -0.32;
      p.add(hand);
      return p;
    }

    function makeTeacherLeg(side) {
      var p = new THREE.Group();
      p.position.set(side * 0.12, -0.30, 0);
      var leg = new THREE.Mesh(createCapsuleLatheGeometry(0.068, 0.080, 0.34, 16), mats.teacherSlateSlacks);
      leg.position.y = -0.18;
      leg.castShadow = true;
      p.add(leg);
      var shoe = new THREE.Mesh(
        createCapsuleLatheGeometry(0.058, 0.062, 0.13, 14).rotateX(Math.PI * 0.5),
        mats.darkHair
      );
      shoe.position.set(0, -0.39, -0.04);
      p.add(shoe);
      return p;
    }

    var leftArm = makeTeacherArm(-1);
    var rightArm = makeTeacherArm(1);
    var leftLeg = makeTeacherLeg(-1);
    var rightLeg = makeTeacherLeg(1);
    bodyPivot.add(leftArm, rightArm, leftLeg, rightLeg);

    // 負けエンディング用の座敷ぼうき（先生0番・1番の2人が手に持つ計2本）
    var broomGroup = null;
    if (index < 2) {
      broomGroup = new THREE.Group();
      var handle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.024, 0.85, 14),
        mats.cedarDoorWood
      );
      handle.position.y = -0.25;
      broomGroup.add(handle);

      var bindBand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.048, 0.065, 0.09, 14),
        mats.crimsonAccentFabric
      );
      bindBand.position.y = -0.66;
      broomGroup.add(bindBand);

      var bristlePts = [
        new THREE.Vector2(0.001, -0.32),
        new THREE.Vector2(0.18, -0.30),
        new THREE.Vector2(0.13, -0.10),
        new THREE.Vector2(0.06, 0.04),
        new THREE.Vector2(0.001, 0.05)
      ];
      var bristleGeo = new THREE.LatheGeometry(bristlePts, 18);
      bristleGeo.scale(1.25, 1.0, 0.52);
      var bristles = new THREE.Mesh(bristleGeo, mats.soilDustClump);
      bristles.position.y = -0.71;
      bristles.castShadow = true;
      broomGroup.add(bristles);

      broomGroup.position.set(0, -0.32, -0.06);
      broomGroup.rotation.x = 1.05;
      broomGroup.visible = false;
      rightArm.add(broomGroup);
    }

    function syncTeacher(tData, gateData, endStageZ, endingState, animPhase) {
      dustyGroup.visible = !!tData.dusty;
      d2.visible = !!tData.dusty;
      if (broomGroup) broomGroup.visible = false;

      if (tData.state === 'CELEBRATE_TOSS') {
        // 大勝ち: 突き当たりに先生8人全員が集まって輪になり3回胴上げ！
        root.visible = true;
        var angle = (index / 8.0) * Math.PI * 2.0 + 0.35;
        var radius = 1.35;
        root.position.set(Math.cos(angle) * radius, 0, endStageZ + Math.sin(angle) * radius);
        bodyPivot.rotation.set(0, -angle + Math.PI * 0.5, 0);
        // 中心（学生）を向く
        root.lookAt(0, 0, endStageZ);
        root.rotation.y += Math.PI; // -Zが正面モデルなので反転

        var heave = Math.sin((endingState.progressSteps / 52.0) * Math.PI);
        var tossLift = (endingState.progressSteps < 156) ? Math.max(0, heave) : Math.abs(Math.sin(animPhase * 5.0)) * 0.4;
        bodyPivot.position.y = 0.80 + tossLift * 0.14;
        leftArm.rotation.set(-1.3 - tossLift * 1.1, 0, 0.18);
        rightArm.rotation.set(-1.3 - tossLift * 1.1, 0, -0.18);
        eyesGroup.scale.setScalar(1.1);
        mouth.scale.set(1.3, 1.1, 0.6);
        return;
      }

      if (tData.state === 'BESTOW_GOLDEN_CAP') {
        // 勝ち: 先生1人が横から歩み寄って大きな金の角帽を授与し拍手
        root.visible = true;
        root.position.set(1.18, 0, endStageZ + 0.25);
        root.rotation.y = 0.65;
        bodyPivot.position.y = 0.80 + Math.abs(Math.sin(animPhase * 4.0)) * 0.05;
        var clap = Math.sin(animPhase * 10.0) * 0.25;
        leftArm.rotation.set(-1.15, 0, -0.25 + clap);
        rightArm.rotation.set(-1.15, 0, 0.25 - clap);
        eyesGroup.scale.setScalar(1.05);
        mouth.scale.set(1.2, 0.9, 0.5);
        return;
      }

      if (tData.state === 'BROOM_SWEEP') {
        // 負け: 先生2人がほうき2本でマットに突っ込んだ学生のほこりを優しくパタパタ払う
        root.visible = true;
        var bSide = (index === 0) ? -1 : 1;
        root.position.set(bSide * 1.15, 0, endStageZ - 0.15);
        root.rotation.y = -bSide * 0.85;
        bodyPivot.position.y = 0.78;
        if (broomGroup) broomGroup.visible = true;
        var sweep = Math.sin(animPhase * 11.0 + index * 1.6) * 0.45;
        rightArm.rotation.set(-0.95 + sweep * 0.4, sweep * 0.5, -0.2);
        leftArm.rotation.set(-0.4, 0, 0.25);
        eyesGroup.scale.setScalar(1.05);
        mouth.scale.set(1.25, 0.9, 0.5);
        return;
      }

      // エンディング中に自分の出番でない先生は門の位置に待機（または非表示整理）
      if (endingState && endingState.type !== 'NONE') {
        root.visible = false;
        return;
      }

      // 通常廊下フェーズ: 引き戸の縁に沿って立ち、戸を開け閉めする / 目前でびっくりして手を離す
      root.visible = true;
      var doorEdgeX = tData.side * (gateData.currentGapWidth * 0.5 + 0.36 + tData.rankOnSide * 0.58);
      root.position.set(doorEdgeX, 0, gateData.z + 0.42 + tData.rankOnSide * 0.38);
      root.rotation.y = -tData.side * 0.42;

      if (tData.state === 'STARTLED') {
        bodyPivot.position.y = 0.86;
        bodyPivot.rotation.x = 0.16;
        leftArm.rotation.set(-2.35, 0, 0.55);
        rightArm.rotation.set(-2.35, 0, -0.55);
        eyesGroup.scale.set(1.45, 1.55, 1.3);
        mouth.scale.set(1.2, 1.45, 0.7);
      } else {
        var lean = Math.sin(tData.swayPhase) * 0.08;
        bodyPivot.position.y = 0.80;
        bodyPivot.rotation.set(-0.08, 0, -tData.side * 0.10 + lean);
        // 引き戸に両手を添えて押すポーズ
        leftArm.rotation.set(-1.15, -tData.side * 0.35, 0.15);
        rightArm.rotation.set(-1.15, -tData.side * 0.35, -0.15);
        eyesGroup.scale.setScalar(1.0);
        mouth.scale.set(1.0, 0.6, 0.5);
      }
    }

    return {
      root: root,
      syncTeacher: syncTeacher
    };
  }

  /**
   * 廊下突き当たりの「くす玉3個」と「5枚重ねのふかふか体操マットの山」
   */
  function createFinaleStageProps(mats, endStageZ) {
    var group = new THREE.Group();
    group.position.set(0, 0, endStageZ);

    // 1. くす玉 3個 (左・中央・右)
    var kusudamaList = [];
    var kOffsets = [-1.45, 0.0, 1.45];
    var hemiGeoL = new THREE.SphereGeometry(0.46, 22, 18, 0, Math.PI);
    hemiGeoL.rotateY(Math.PI * 0.5);
    var hemiGeoR = new THREE.SphereGeometry(0.46, 22, 18, 0, Math.PI);
    hemiGeoR.rotateY(-Math.PI * 0.5);
    var goldBandGeo = new THREE.TorusGeometry(0.465, 0.025, 10, 26);

    for (var k = 0; k < 3; k++) {
      var kRoot = new THREE.Group();
      kRoot.position.set(kOffsets[k], 3.15, -0.4);

      var cord = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.018, 1.1, 10),
        mats.goldenCreditMetal
      );
      cord.position.y = 0.72;
      kRoot.add(cord);

      var leftShellPivot = new THREE.Group();
      var leftShell = new THREE.Mesh(hemiGeoL, (k === 1) ? mats.goldenCreditMetal : mats.crimsonAccentFabric);
      leftShell.castShadow = true;
      leftShellPivot.add(leftShell);
      var leftRim = new THREE.Mesh(goldBandGeo, mats.goldenCreditMetal);
      leftRim.rotation.y = Math.PI * 0.5;
      leftShellPivot.add(leftRim);
      kRoot.add(leftShellPivot);

      var rightShellPivot = new THREE.Group();
      var rightShell = new THREE.Mesh(hemiGeoR, mats.whiteShirtFabric);
      rightShell.castShadow = true;
      rightShellPivot.add(rightShell);
      kRoot.add(rightShellPivot);

      // 割れた時に垂れ下がる文字・記号なしの紅白金リボン房
      var streamers = new THREE.Group();
      for (var r = 0; r < 5; r++) {
        var ribMat = (r % 2 === 0) ? mats.crimsonAccentFabric : ((r === 1) ? mats.goldenCreditMetal : mats.whiteShirtFabric);
        var rib = new THREE.Mesh(
          createRoundedPanelGeometry(0.09, 1.15, 0.018, 0.02, 0.004),
          ribMat
        );
        rib.position.set((r - 2) * 0.11, -0.62, ((r % 2) - 0.5) * 0.08);
        streamers.add(rib);
      }
      streamers.scale.y = 0.01;
      streamers.visible = false;
      kRoot.add(streamers);

      group.add(kRoot);
      kusudamaList.push({
        root: kRoot,
        leftShellPivot: leftShellPivot,
        rightShellPivot: rightShellPivot,
        streamers: streamers,
        openProgress: 0
      });
    }

    // 2. 5枚重ねのふかふか体操マットの山（突き当たり奥）
    var matStackGroup = new THREE.Group();
    matStackGroup.position.set(0, 0, -1.65);
    group.add(matStackGroup);

    var matShadowGeo = new THREE.PlaneGeometry(3.4, 2.3);
    matShadowGeo.rotateX(-Math.PI * 0.5);
    var matShadow = new THREE.Mesh(matShadowGeo, mats.contactShadowRect);
    matShadow.position.y = 0.012;
    matStackGroup.add(matShadow);

    var matGeo = createRoundedPanelGeometry(2.75, 0.23, 1.65, 0.07, 0.045);
    var bandGeo = createRoundedPanelGeometry(2.78, 0.065, 1.68, 0.04, 0.01);
    var matMeshes = [];

    for (var m = 0; m < 5; m++) {
      var singleMat = new THREE.Group();
      var body = new THREE.Mesh(matGeo, mats.gymMatCanvas);
      body.castShadow = true;
      body.receiveShadow = true;
      singleMat.add(body);

      var sideBand = new THREE.Mesh(bandGeo, mats.gymMatSideBand);
      singleMat.add(sideBand);

      // 持ち手ループ左右
      [-1, 1].forEach(function (s) {
        var loop = new THREE.Mesh(
          new THREE.TorusGeometry(0.08, 0.016, 8, 14, Math.PI),
          mats.gymMatSideBand
        );
        loop.position.set(s * 1.39, 0, 0);
        loop.rotation.z = -s * Math.PI * 0.5;
        singleMat.add(loop);
      });

      var baseY = 0.12 + m * 0.225;
      var yawJitter = ((m % 2 === 0) ? 1 : -1) * (0.025 + m * 0.008);
      var xJitter = ((m * 37) % 7 - 3) * 0.022;
      singleMat.position.set(xJitter, baseY, 0);
      singleMat.rotation.y = yawJitter;
      singleMat.userData = { baseY: baseY, baseYaw: yawJitter };
      matStackGroup.add(singleMat);
      matMeshes.push(singleMat);
    }

    function syncFinaleProps(endingState, animPhase) {
      var openedCount = endingState ? endingState.kusudamaOpenedCount : 0;
      for (var i = 0; i < 3; i++) {
        var ks = kusudamaList[i];
        var shouldOpen = (openedCount === 3) || (openedCount === 1 && i === 1);
        var target = shouldOpen ? 1.0 : 0.0;
        ks.openProgress += (target - ks.openProgress) * 0.12;
        ks.leftShellPivot.rotation.z = -ks.openProgress * 0.92;
        ks.rightShellPivot.rotation.z = ks.openProgress * 0.92;
        ks.root.rotation.z = Math.sin(animPhase * 1.8 + i) * 0.04;
        if (ks.openProgress > 0.06) {
          ks.streamers.visible = true;
          ks.streamers.scale.y = ks.openProgress;
          ks.streamers.rotation.y = Math.sin(animPhase * 2.5 + i) * 0.18;
        } else {
          ks.streamers.visible = false;
        }
      }

      // 負け時: 5枚重ねマットがむぎゅっと沈み込む弾力表現
      var plunged = endingState && endingState.matStackPlunged;
      for (var mIdx = 0; mIdx < matMeshes.length; mIdx++) {
        var mm = matMeshes[mIdx];
        if (plunged) {
          var wob = Math.sin(animPhase * 15.0) * 0.015 * (mIdx + 1) * 0.3;
          mm.position.y = mm.userData.baseY * 0.88 + wob;
          mm.scale.set(1.04, 0.90, 1.04);
        } else {
          mm.position.y = mm.userData.baseY;
          mm.scale.set(1, 1, 1);
        }
      }
    }

    return {
      group: group,
      syncFinaleProps: syncFinaleProps
    };
  }

  global.SuresureActors = {
    createCapsuleLatheGeometry: createCapsuleLatheGeometry,
    createRoundedPanelGeometry: createRoundedPanelGeometry,
    createGoldenMortarboardMesh: createGoldenMortarboardMesh,
    createStudentActor: createStudentActor,
    createTeacherActor: createTeacherActor,
    createFinaleStageProps: createFinaleStageProps
  };
})(typeof window !== 'undefined' ? window : globalThis);
