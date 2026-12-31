/**
 * world.js
 * Three.js 真の3D神社ワールド構築モジュール
 *  - 第1段階：開閉ヒンジ付き赤門（表門）・築地塀・直線石畳参道
 *  - 第2段階：大曲がり角の参道・連鳥居トンネル・注連縄付き御神木の大楠・水面が揺れる手水舎
 *  - 第3段階：実在36段の大石段・玉垣・紅白幕・本殿（大鈴・開閉格子大扉・閉門竹垣・神職・一番福黄金大熊手・脇の福笹台）
 *  - InstancedMesh 高密度配置：石灯籠38基、松林48本、玉垣親柱88基、本殿へ向かい急増・開花する沿道福飾り64基、全接地部接触影(AO)
 */
(function (global) {
  'use strict';

  var Course = global.ShrineCourse;

  // 単調増加Yプロファイルを保証した回転体ヘルパー（r128 LatheGeometry 法線反転防止）
  function createMonotonicLathe(points2D, segments) {
    var pts = [];
    var prevY = -Infinity;
    for (var i = 0; i < points2D.length; i++) {
      var r = Math.max(0.0001, points2D[i][0]);
      var y = points2D[i][1];
      if (y < prevY) y = prevY + 0.0001;
      pts.push(new THREE.Vector2(r, y));
      prevY = y;
    }
    return new THREE.LatheGeometry(pts, segments || 24);
  }

  // 角丸・面取り断面押し出しジオメトリ（素のBoxGeometryを使わず滑らかな輪郭を作る）
  function createBeveledBeamGeometry(width, height, length, bevel) {
    var b = Math.min(bevel || 0.04, width * 0.25, height * 0.25);
    var hw = width * 0.5 - b;
    var hh = height * 0.5 - b;
    var shape = new THREE.Shape();
    shape.moveTo(-hw, -hh - b);
    shape.lineTo(hw, -hh - b);
    shape.quadraticCurveTo(hw + b, -hh - b, hw + b, -hh);
    shape.lineTo(hw + b, hh);
    shape.quadraticCurveTo(hw + b, hh + b, hw, hh + b);
    shape.lineTo(-hw, hh + b);
    shape.quadraticCurveTo(-hw - b, hh + b, -hw - b, hh);
    shape.lineTo(-hw - b, -hh);
    shape.quadraticCurveTo(-hw - b, -hh - b, -hw, -hh - b);

    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.02, length - b * 2),
      bevelEnabled: true,
      bevelThickness: b,
      bevelSize: b,
      bevelSegments: 3,
      curveSegments: 8
    });
    geo.center();
    return geo;
  }

  // 反りのある神社屋根ジオメトリ
  function createCurvedRoofGeometry(spanWidth, roofHeight, roofDepth, eaveCurve) {
    var hw = spanWidth * 0.5;
    var shape = new THREE.Shape();
    shape.moveTo(-hw, 0);
    shape.quadraticCurveTo(-hw * 0.45, roofHeight * (0.32 + (eaveCurve || 0.08)), 0, roofHeight);
    shape.quadraticCurveTo(hw * 0.45, roofHeight * (0.32 + (eaveCurve || 0.08)), hw, 0);
    shape.lineTo(hw * 0.92, -0.16);
    shape.quadraticCurveTo(0, roofHeight * 0.72, -hw * 0.92, -0.16);
    shape.closePath();

    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: roofDepth,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.12,
      bevelSegments: 3,
      curveSegments: 16
    });
    geo.center();
    return geo;
  }

  function addContactDisc(parent, matAO, x, y, z, rx, rz) {
    var geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    var m = new THREE.Mesh(geo, matAO);
    m.position.set(x, y + 0.018, z);
    m.scale.set(rx * 2, 1, rz * 2);
    m.renderOrder = 1;
    parent.add(m);
    return m;
  }

  function ShrineWorld(scene, matLib) {
    this.scene = scene;
    this.mats = matLib.mats;
    this.waterTexSet = matLib.waterTextureSet;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.leftGateDoorPivot = null;
    this.rightGateDoorPivot = null;
    this.leftHondenDoorPivot = null;
    this.rightHondenDoorPivot = null;
    this.bambooBarrierGroup = null;
    this.greatBellPivot = null;
    this.priestGroup = null;
    this.priestLeftArm = null;
    this.priestRightArm = null;
    this.hondenGoldenKumadeGroup = null;
    this.sideFukuZasaGroup = null;

    // 沿道福飾り64基のInstancedMesh参照
    this.fukuInstPole = null;
    this.fukuInstGold = null;
    this.fukuInstVerm = null;
    this.fukuNodeTransforms = [];

    // 動的松明ライト
    this.flickerLights = [];

    this._buildSkyAndTerrain();
    this._buildApproachAndStoneStairs();
    this._buildStage1AkamonGate();
    this._buildStage2CurveToriiCamphorTemizuya();
    this._buildStage3HondenSanctuary();
    this._buildInstancedEnvironmentAndFukuDecor();
  }

  ShrineWorld.prototype._buildSkyAndTerrain = function () {
    // グラデーション暁天スカイドーム
    var skyGeo = new THREE.SphereGeometry(275, 32, 24);
    var skyMesh = new THREE.Mesh(skyGeo, this.mats.Mesh_DawnGradientSkyDome);
    skyMesh.position.set(10, 10, -100);
    this.root.add(skyMesh);

    // コース高低に追従する広大な境内苔・玉砂利地形メッシュ（64x80分割の滑らか起伏）
    var terrainGeo = new THREE.PlaneGeometry(180, 290, 56, 84);
    terrainGeo.rotateX(-Math.PI / 2);
    var pos = terrainGeo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var vx = pos.getX(i) + 12;
      var vz = pos.getZ(i) - 105;
      // Z座標から概算コース位置 s を求めて基礎高さを同期し、参道脇がなだらかな社叢丘陵になるようにする
      var approxU = THREE.MathUtils.clamp((12 - vz) / 234, 0, 1);
      var approxS = approxU * Course.COURSE_TOTAL_LENGTH;
      var cFrame = Course.getFrameAt(approxS, 0);
      var distFromCenter = Math.sqrt((vx - cFrame.centerX) * (vx - cFrame.centerX) + (vz - cFrame.centerZ) * (vz - cFrame.centerZ));
      var hillLift = Math.max(0, distFromCenter - cFrame.halfWidth - 3.2) * 0.14;
      var gentleWave = Math.sin(vx * 0.08) * Math.cos(vz * 0.06) * 0.45;
      var ty = cFrame.baseY - 0.16 + Math.min(8.5, hillLift) + (distFromCenter > 9 ? gentleWave : 0);
      pos.setX(i, vx);
      pos.setY(i, ty);
      pos.setZ(i, vz);
    }
    terrainGeo.computeVertexNormals();
    var terrainMesh = new THREE.Mesh(terrainGeo, this.mats.Mesh_PrecinctMossGravel);
    terrainMesh.receiveShadow = true;
    this.root.add(terrainMesh);
  };

  ShrineWorld.prototype._buildApproachAndStoneStairs = function () {
    // 1. 石畳参道リボンメッシュ (s = 0 .. STAIR_START_S = 156m) + 本殿テラス (s = STAIR_END_S .. 228m)
    this._buildRoadRibbonSegment(0.0, Course.STAIR_START_S + 0.6, 170);
    this._buildRoadRibbonSegment(Course.STAIR_END_S - 0.5, Course.COURSE_TOTAL_LENGTH, 26);

    // 2. 第3段階：本殿前の実在36段の大石段メッシュ（1段ずつ面取り御影石ステップ＋接地AO）
    var steps = Course.STAIR_STEPS;
    var s0 = Course.STAIR_START_S;
    var s1 = Course.STAIR_END_S;
    var stepSpanS = (s1 - s0) / steps;
    var yBase0 = Course.sampleBaseYOnly(s0);
    var yBase1 = Course.sampleBaseYOnly(s1);

    var treadProto = createBeveledBeamGeometry(7.9, 0.30, stepSpanS * 1.16, 0.04);

    for (var k = 0; k < steps; k++) {
      var smid = s0 + (k + 0.5) * stepSpanS;
      var fr = Course.getFrameAt(smid, 0);
      var stepTopY = yBase0 + ((k + 1) / steps) * (yBase1 - yBase0);

      var stepMesh = new THREE.Mesh(treadProto, this.mats.Mesh_HondenStoneStairs);
      stepMesh.position.set(fr.centerX, stepTopY - 0.15, fr.centerZ);
      stepMesh.rotation.y = fr.yaw;
      stepMesh.castShadow = true;
      stepMesh.receiveShadow = true;
      this.root.add(stepMesh);
    }

    // 石段左右の重厚な耳石（階段側壁スロープ）
    var stairMid = Course.getFrameAt((s0 + s1) * 0.5, 0);
    var stairLen = Math.sqrt(
      Math.pow(Course.getFrameAt(s1, 0).centerZ - Course.getFrameAt(s0, 0).centerZ, 2) +
      Math.pow(Course.getFrameAt(s1, 0).centerX - Course.getFrameAt(s0, 0).centerX, 2)
    );
    var rise = yBase1 - yBase0;
    var slopeLen = Math.sqrt(stairLen * stairLen + rise * rise);
    var pitch = Math.atan2(rise, stairLen);
    var cheekGeo = createBeveledBeamGeometry(0.68, 0.85, slopeLen + 1.4, 0.06);

    for (var side = -1; side <= 1; side += 2) {
      var cheek = new THREE.Mesh(cheekGeo, this.mats.Mesh_CarvedGraniteStone);
      var cFr = Course.getFrameAt((s0 + s1) * 0.5, side * 4.22);
      cheek.position.set(cFr.x, (yBase0 + yBase1) * 0.5 + 0.12, cFr.z);
      cheek.rotation.order = 'YXZ';
      cheek.rotation.y = stairMid.yaw;
      cheek.rotation.x = pitch;
      cheek.castShadow = true;
      cheek.receiveShadow = true;
      this.root.add(cheek);
    }
  };

  ShrineWorld.prototype._buildRoadRibbonSegment = function (startS, endS, segments) {
    var positions = [];
    var uvs = [];
    var indices = [];

    for (var i = 0; i <= segments; i++) {
      var t = i / segments;
      var s = startS + (endS - startS) * t;
      var fr = Course.getFrameAt(s, 0);
      var hw = fr.halfWidth + 0.35;

      // 左縁石・左端・右端・右縁石の断面（盛り上がった石畳断面）
      var profileOffsets = [-hw - 0.35, -hw, hw, hw + 0.35];
      var profileHeights = [-0.18, 0.01, 0.01, -0.18];

      for (var j = 0; j < 4; j++) {
        var off = profileOffsets[j];
        positions.push(
          fr.centerX + fr.rx * off,
          fr.baseY + profileHeights[j],
          fr.centerZ + fr.rz * off
        );
        uvs.push(j / 3, s * 0.12);
      }

      if (i < segments) {
        var row0 = i * 4;
        var row1 = (i + 1) * 4;
        for (var c = 0; c < 3; c++) {
          indices.push(row0 + c, row1 + c, row0 + c + 1);
          indices.push(row0 + c + 1, row1 + c, row1 + c + 1);
        }
      }
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    var mesh = new THREE.Mesh(geo, this.mats.Mesh_StoneApproachRoad);
    mesh.receiveShadow = true;
    this.root.add(mesh);
  };

  // 第1段階：朱塗りの表門（赤門）と左右に伸びる漆喰築地塀
  ShrineWorld.prototype._buildStage1AkamonGate = function () {
    var gateFrame = Course.getFrameAt(Course.GATE_S, 0);
    var gateGroup = new THREE.Group();
    gateGroup.position.set(gateFrame.centerX, gateFrame.baseY, gateFrame.centerZ);
    gateGroup.rotation.y = gateFrame.yaw;
    this.root.add(gateGroup);

    var pillarGeo = createMonotonicLathe([
      [0.44, 0.0], [0.44, 0.45], [0.37, 0.50], [0.36, 3.8], [0.33, 5.4], [0.38, 5.55]
    ], 24);
    var baseStoneGeo = createMonotonicLathe([
      [0.62, 0.0], [0.56, 0.36], [0.46, 0.44]
    ], 20);

    var pillarXs = [-4.6, -2.55, 2.55, 4.6];
    for (var i = 0; i < pillarXs.length; i++) {
      var px = pillarXs[i];
      for (var pz = -0.85; pz <= 0.85; pz += 1.7) {
        var st = new THREE.Mesh(baseStoneGeo, this.mats.Mesh_CarvedGraniteStone);
        st.position.set(px, 0, pz);
        st.castShadow = true;
        st.receiveShadow = true;
        gateGroup.add(st);

        var col = new THREE.Mesh(pillarGeo, this.mats.Mesh_VermilionLacquerWood);
        col.position.set(px, 0.35, pz);
        col.castShadow = true;
        col.receiveShadow = true;
        gateGroup.add(col);

        addContactDisc(gateGroup, this.mats.Mesh_ContactShadowAO, px, 0.01, pz, 0.95, 0.95);
      }
    }

    // 冠木・頭貫・組物梁
    var mainBeam = new THREE.Mesh(createBeveledBeamGeometry(10.8, 0.58, 0.62, 0.06), this.mats.Mesh_VermilionLacquerWood);
    mainBeam.position.set(0, 5.15, 0);
    mainBeam.castShadow = true;
    gateGroup.add(mainBeam);

    var upperTie = new THREE.Mesh(createBeveledBeamGeometry(11.4, 0.46, 2.35, 0.06), this.mats.Mesh_VermilionLacquerWood);
    upperTie.position.set(0, 5.75, 0);
    upperTie.castShadow = true;
    gateGroup.add(upperTie);

    // 反りのある大瓦屋根＋金の棟飾り
    var gateRoof = new THREE.Mesh(createCurvedRoofGeometry(13.6, 2.45, 5.2, 0.09), this.mats.Mesh_KawaraRoofTile);
    gateRoof.position.set(0, 7.05, 0);
    gateRoof.castShadow = true;
    gateRoof.receiveShadow = true;
    gateGroup.add(gateRoof);

    var ridgeGold = new THREE.Mesh(createBeveledBeamGeometry(12.8, 0.32, 0.36, 0.06), this.mats.Mesh_HammeredGoldMetal);
    ridgeGold.position.set(0, 8.28, 0);
    gateGroup.add(ridgeGold);

    // 文字ゼロの純幾何学「金梅鉢紋」扁額
    var plaqueFrame = new THREE.Mesh(createBeveledBeamGeometry(1.65, 1.15, 0.18, 0.04), this.mats.Mesh_CedarNaturalWood);
    plaqueFrame.position.set(0, 5.38, 1.08);
    gateGroup.add(plaqueFrame);

    var crestSphereGeo = new THREE.SphereGeometry(0.12, 18, 14);
    var centerCrest = new THREE.Mesh(crestSphereGeo, this.mats.Mesh_HammeredGoldMetal);
    centerCrest.position.set(0, 5.38, 1.18);
    centerCrest.scale.set(1.1, 1.1, 0.45);
    gateGroup.add(centerCrest);
    for (var m = 0; m < 5; m++) {
      var ang = (m / 5) * Math.PI * 2 - Math.PI / 2;
      var petal = new THREE.Mesh(crestSphereGeo, this.mats.Mesh_HammeredGoldMetal);
      petal.position.set(Math.cos(ang) * 0.28, 5.38 + Math.sin(ang) * 0.28, 1.18);
      petal.scale.set(1.0, 1.0, 0.45);
      gateGroup.add(petal);
    }

    // 開閉ヒンジ付きの重厚な赤門両開き扉（金乳金具付き）
    var doorWidth = 2.48;
    var doorHeight = 4.65;
    var doorLeafGeo = createBeveledBeamGeometry(doorWidth, doorHeight, 0.20, 0.04);
    var studGeo = new THREE.SphereGeometry(0.065, 14, 10);

    this.leftGateDoorPivot = new THREE.Group();
    this.leftGateDoorPivot.position.set(-2.50, 0.20, 0.0);
    gateGroup.add(this.leftGateDoorPivot);

    var leftLeaf = new THREE.Mesh(doorLeafGeo, this.mats.Mesh_VermilionLacquerWood);
    leftLeaf.position.set(doorWidth * 0.5, doorHeight * 0.5, 0);
    leftLeaf.castShadow = true;
    leftLeaf.receiveShadow = true;
    this.leftGateDoorPivot.add(leftLeaf);

    this.rightGateDoorPivot = new THREE.Group();
    this.rightGateDoorPivot.position.set(2.50, 0.20, 0.0);
    gateGroup.add(this.rightGateDoorPivot);

    var rightLeaf = new THREE.Mesh(doorLeafGeo, this.mats.Mesh_VermilionLacquerWood);
    rightLeaf.position.set(-doorWidth * 0.5, doorHeight * 0.5, 0);
    rightLeaf.castShadow = true;
    rightLeaf.receiveShadow = true;
    this.rightGateDoorPivot.add(rightLeaf);

    // 扉の金乳金具装飾
    for (var row = 0; row < 4; row++) {
      for (var colIdx = 0; colIdx < 3; colIdx++) {
        var sy = 0.85 + row * 1.02;
        var sx = 0.52 + colIdx * 0.72;
        var sL = new THREE.Mesh(studGeo, this.mats.Mesh_HammeredGoldMetal);
        sL.position.set(sx, sy, 0.11);
        this.leftGateDoorPivot.add(sL);

        var sR = new THREE.Mesh(studGeo, this.mats.Mesh_HammeredGoldMetal);
        sR.position.set(-sx, sy, 0.11);
        this.rightGateDoorPivot.add(sR);
      }
    }

    // 左右に連なる漆喰築地塀（白壁＋石垣基礎＋瓦屋根）
    var wallPlasterGeo = createBeveledBeamGeometry(16.0, 2.35, 0.55, 0.04);
    var wallBaseGeo = createBeveledBeamGeometry(16.2, 0.95, 0.78, 0.05);
    var wallRoofGeo = createCurvedRoofGeometry(16.6, 0.62, 1.25, 0.06);
    for (var wSide = -1; wSide <= 1; wSide += 2) {
      var wx = wSide * 12.8;
      var wBase = new THREE.Mesh(wallBaseGeo, this.mats.Mesh_CarvedGraniteStone);
      wBase.position.set(wx, 0.45, 0);
      wBase.receiveShadow = true;
      gateGroup.add(wBase);

      var wBody = new THREE.Mesh(wallPlasterGeo, this.mats.Mesh_TsuijiPlasterWall);
      wBody.position.set(wx, 2.05, 0);
      wBody.castShadow = true;
      wBody.receiveShadow = true;
      gateGroup.add(wBody);

      var wRoof = new THREE.Mesh(wallRoofGeo, this.mats.Mesh_KawaraRoofTile);
      wRoof.position.set(wx, 3.45, 0);
      wRoof.rotation.y = Math.PI * 0.5;
      // 屋根を塀の長手方向に合わせるため専用の横長屋根も併用
      wRoof.rotation.y = 0;
      gateGroup.add(wRoof);
    }

    // 門前・門奥を照らす暖かい松明ポイントライト
    // 軒下に吊るされた大提灯（回転体＋金上下輪）
    var chochinGeo = createMonotonicLathe([
      [0.14, 0.0], [0.42, 0.16], [0.48, 0.52], [0.42, 0.88], [0.14, 1.04]
    ], 24);
    var chochinCapGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.08, 18);
    for (var cs = -1; cs <= 1; cs += 2) {
      var cBody = new THREE.Mesh(chochinGeo, this.mats.Mesh_LanternWashiGlow);
      cBody.position.set(cs * 3.55, 3.82, 0.85);
      gateGroup.add(cBody);
      var cTop = new THREE.Mesh(chochinCapGeo, this.mats.Mesh_HammeredGoldMetal);
      cTop.position.set(cs * 3.55, 4.88, 0.85);
      gateGroup.add(cTop);
      var cBot = new THREE.Mesh(chochinCapGeo, this.mats.Mesh_HammeredGoldMetal);
      cBot.position.set(cs * 3.55, 3.80, 0.85);
      gateGroup.add(cBot);
    }

    var gateLight = new THREE.PointLight(0xff9d3b, 1.45, 28, 2);
    gateLight.position.set(0, 4.4, -2.5);
    gateGroup.add(gateLight);
    this.flickerLights.push({ light: gateLight, base: 1.45, phase: 0.4 });
  };

  // 第2段階：大曲がり角の参道（朱塗り連鳥居トンネル・注連縄の大楠・水面が揺れる手水舎）
  ShrineWorld.prototype._buildStage2CurveToriiCamphorTemizuya = function () {
    // 1. 曲がり角に沿って連なる8基の明神鳥居
    var toriiPositionsS = [76, 86, 96, 107, 117, 127, 137, 147];
    var toriiPillarGeo = createMonotonicLathe([
      [0.32, 0.0], [0.30, 0.5], [0.27, 4.8], [0.26, 5.4]
    ], 22);
    var kamebaraGeo = createMonotonicLathe([
      [0.48, 0.0], [0.45, 0.28], [0.34, 0.42]
    ], 18);
    var nukiGeo = createBeveledBeamGeometry(8.9, 0.32, 0.24, 0.04);
    var kasagiGeo = createCurvedRoofGeometry(10.4, 0.52, 0.52, 0.14);

    for (var i = 0; i < toriiPositionsS.length; i++) {
      var ts = toriiPositionsS[i];
      var fr = Course.getFrameAt(ts, 0);
      var tg = new THREE.Group();
      tg.position.set(fr.centerX, fr.baseY, fr.centerZ);
      tg.rotation.y = fr.yaw;
      this.root.add(tg);

      var span = fr.halfWidth + 0.32;
      for (var side = -1; side <= 1; side += 2) {
        var kb = new THREE.Mesh(kamebaraGeo, this.mats.Mesh_CarvedGraniteStone);
        kb.position.set(side * span, 0, 0);
        tg.add(kb);

        var tp = new THREE.Mesh(toriiPillarGeo, this.mats.Mesh_VermilionLacquerWood);
        tp.position.set(side * span, 0.32, 0);
        tp.rotation.z = -side * 0.025; // 鳥居特有の美しい内転び
        tp.castShadow = true;
        tp.receiveShadow = true;
        tg.add(tp);

        addContactDisc(tg, this.mats.Mesh_ContactShadowAO, side * span, 0.01, 0, 0.75, 0.75);
      }

      var nuki = new THREE.Mesh(nukiGeo, this.mats.Mesh_VermilionLacquerWood);
      nuki.position.set(0, 4.35, 0);
      nuki.castShadow = true;
      tg.add(nuki);

      var kasagi = new THREE.Mesh(kasagiGeo, this.mats.Mesh_VermilionLacquerWood);
      kasagi.position.set(0, 5.42, 0);
      kasagi.castShadow = true;
      tg.add(kasagi);

      // 先頭と末尾の鳥居には太い立体注連縄（TubeGeometry）と紙垂を張る
      if (i === 0 || i === 3 || i === 7) {
        var ropeCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-span + 0.25, 4.72, 0.18),
          new THREE.Vector3(-span * 0.45, 4.48, 0.22),
          new THREE.Vector3(0, 4.40, 0.24),
          new THREE.Vector3(span * 0.45, 4.48, 0.22),
          new THREE.Vector3(span - 0.25, 4.72, 0.18)
        ]);
        var ropeGeo = new THREE.TubeGeometry(ropeCurve, 28, 0.13, 12, false);
        var ropeMesh = new THREE.Mesh(ropeGeo, this.mats.Mesh_ShimenawaStrawRope);
        tg.add(ropeMesh);
        this._addShideZigzags(tg, [-1.8, -0.6, 0.6, 1.8], 4.32, 0.26);
      }
    }

    // 2. 曲がり角外側の御神木「大楠」（TubeGeometry 幹・大枝＋注連縄＋大樹冠）
    var camphorFr = Course.getFrameAt(101.0, -7.8);
    var treeGroup = new THREE.Group();
    treeGroup.position.set(camphorFr.x, camphorFr.baseY - 0.1, camphorFr.z);
    this.root.add(treeGroup);

    var trunkGeo = createMonotonicLathe([
      [2.15, 0.0], [1.65, 0.9], [1.32, 2.6], [1.18, 4.8], [0.95, 6.8]
    ], 24);
    var trunkMesh = new THREE.Mesh(trunkGeo, this.mats.Mesh_SacredTreeBark);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    treeGroup.add(trunkMesh);
    addContactDisc(treeGroup, this.mats.Mesh_ContactShadowAO, 0, 0.05, 0, 3.4, 3.4);

    // 御神木の大注連縄
    var treeRope = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.16, 14, 32), this.mats.Mesh_ShimenawaStrawRope);
    treeRope.rotation.x = Math.PI * 0.5;
    treeRope.position.y = 2.35;
    treeGroup.add(treeRope);

    // 4本のうねる大枝と豊かな樹冠
    var canopySphere = new THREE.SphereGeometry(2.6, 20, 16);
    for (var b = 0; b < 5; b++) {
      var ba = (b / 5) * Math.PI * 2 + 0.3;
      var branchCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 4.6, 0),
        new THREE.Vector3(Math.cos(ba) * 1.9, 6.2, Math.sin(ba) * 1.9),
        new THREE.Vector3(Math.cos(ba) * 3.5, 7.6 + (b % 2) * 0.8, Math.sin(ba) * 3.5)
      ]);
      var brMesh = new THREE.Mesh(new THREE.TubeGeometry(branchCurve, 14, 0.36, 10, false), this.mats.Mesh_SacredTreeBark);
      brMesh.castShadow = true;
      treeGroup.add(brMesh);

      var crown = new THREE.Mesh(canopySphere, this.mats.Mesh_PineFoliage);
      crown.position.set(Math.cos(ba) * 3.4, 8.2 + (b % 2) * 0.8, Math.sin(ba) * 3.4);
      crown.scale.set(1.25, 0.78, 1.25);
      crown.castShadow = true;
      treeGroup.add(crown);
    }
    var topCrown = new THREE.Mesh(canopySphere, this.mats.Mesh_PineFoliage);
    topCrown.position.set(0, 9.6, 0);
    topCrown.scale.set(1.6, 0.95, 1.6);
    treeGroup.add(topCrown);

    // 3. 曲がり角内側の「手水舎」（水面プロシージャルテクスチャが揺れる石水盤＋檜四本柱＋銅板屋根）
    var temiFr = Course.getFrameAt(123.0, 6.6);
    var temiGroup = new THREE.Group();
    temiGroup.position.set(temiFr.x, temiFr.baseY, temiFr.z);
    temiGroup.rotation.y = temiFr.yaw;
    this.root.add(temiGroup);

    addContactDisc(temiGroup, this.mats.Mesh_ContactShadowAO, 0, 0.02, 0, 2.8, 2.4);

    var postGeo = createMonotonicLathe([[0.16, 0], [0.15, 2.9], [0.17, 3.05]], 16);
    for (var tx = -1.5; tx <= 1.5; tx += 3.0) {
      for (var tz = -1.2; tz <= 1.2; tz += 2.4) {
        var post = new THREE.Mesh(postGeo, this.mats.Mesh_CedarNaturalWood);
        post.position.set(tx, 0, tz);
        post.castShadow = true;
        temiGroup.add(post);
      }
    }
    var temiRoof = new THREE.Mesh(createCurvedRoofGeometry(4.6, 1.15, 3.8, 0.1), this.mats.Mesh_AgedCopperRoofMetal);
    temiRoof.position.set(0, 3.55, 0);
    temiRoof.castShadow = true;
    temiGroup.add(temiRoof);

    // 御影石の手水鉢＋きらめく水面メッシュ
    var basinOuter = new THREE.Mesh(createBeveledBeamGeometry(1.95, 0.85, 1.35, 0.08), this.mats.Mesh_CarvedGraniteStone);
    basinOuter.position.set(0, 0.42, 0);
    basinOuter.castShadow = true;
    basinOuter.receiveShadow = true;
    temiGroup.add(basinOuter);

    var waterGeo = new THREE.PlaneGeometry(1.62, 1.04, 12, 12);
    waterGeo.rotateX(-Math.PI * 0.5);
    var waterMesh = new THREE.Mesh(waterGeo, this.mats.Mesh_TemizuyaWaterSurface);
    waterMesh.position.set(0, 0.86, 0);
    temiGroup.add(waterMesh);

    // 竹の筧（吐水口）
    var bambooSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 14), this.mats.Mesh_BambooKumadeFrame);
    bambooSpout.rotation.z = Math.PI * 0.42;
    bambooSpout.position.set(-0.55, 1.22, 0);
    temiGroup.add(bambooSpout);

    var curveLight = new THREE.PointLight(0xffaa44, 1.25, 26, 2);
    curveLight.position.set(-2.2, 3.2, 0);
    temiGroup.add(curveLight);
    this.flickerLights.push({ light: curveLight, base: 1.25, phase: 1.9 });
  };

  ShrineWorld.prototype._addShideZigzags = function (parent, xs, yTop, zOff) {
    var shideShape = new THREE.Shape();
    shideShape.moveTo(0, 0);
    shideShape.lineTo(0.14, -0.18);
    shideShape.lineTo(0.03, -0.20);
    shideShape.lineTo(0.17, -0.40);
    shideShape.lineTo(0.05, -0.42);
    shideShape.lineTo(0.18, -0.64);
    shideShape.lineTo(-0.04, -0.45);
    shideShape.lineTo(0.06, -0.43);
    shideShape.lineTo(-0.07, -0.22);
    shideShape.lineTo(0.03, -0.20);
    shideShape.closePath();

    var shideGeo = new THREE.ExtrudeGeometry(shideShape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 1
    });

    for (var i = 0; i < xs.length; i++) {
      var sm = new THREE.Mesh(shideGeo, this.mats.Mesh_FestiveWhiteCloth);
      sm.position.set(xs[i], yTop, zOff);
      parent.add(sm);
    }
  };

  // 第3段階：石段頂上の本殿（拝殿）・大鈴・開閉大扉・閉門竹垣・神職・到達状態専用構造物
  ShrineWorld.prototype._buildStage3HondenSanctuary = function () {
    var hFrame = Course.getFrameAt(Course.GOAL_S + 2.5, 0);
    var hGroup = new THREE.Group();
    hGroup.position.set(hFrame.centerX, hFrame.y, hFrame.centerZ);
    hGroup.rotation.y = hFrame.yaw;
    this.root.add(hGroup);

    // 石段両脇〜本殿前の紅白幕
    var buntingGeo = new THREE.PlaneGeometry(11.5, 1.55, 18, 2);
    var bPos = buntingGeo.attributes.position;
    for (var bi = 0; bi < bPos.count; bi++) {
      var bx = bPos.getX(bi);
      bPos.setZ(bi, Math.sin(bx * 2.4) * 0.12);
    }
    buntingGeo.computeVertexNormals();
    for (var bSide = -1; bSide <= 1; bSide += 2) {
      var bunt = new THREE.Mesh(buntingGeo, this.mats.Mesh_KouhakuBuntingCloth);
      bunt.position.set(bSide * 6.2, 0.82, 4.2);
      bunt.rotation.y = -bSide * 0.48;
      hGroup.add(bunt);
    }

    // 本殿基壇・檜縁側
    var podium = new THREE.Mesh(createBeveledBeamGeometry(15.2, 0.72, 9.2, 0.08), this.mats.Mesh_CarvedGraniteStone);
    podium.position.set(0, 0.32, -2.0);
    podium.receiveShadow = true;
    hGroup.add(podium);
    addContactDisc(hGroup, this.mats.Mesh_ContactShadowAO, 0, 0.01, -2.0, 8.2, 5.2);

    var veranda = new THREE.Mesh(createBeveledBeamGeometry(14.4, 0.28, 8.4, 0.05), this.mats.Mesh_CedarNaturalWood);
    veranda.position.set(0, 0.78, -2.0);
    veranda.receiveShadow = true;
    hGroup.add(veranda);

    // 朱塗り丸柱6本
    var hColGeo = createMonotonicLathe([
      [0.42, 0.0], [0.38, 0.4], [0.35, 4.6], [0.39, 4.85]
    ], 24);
    var colXs = [-5.8, -2.8, 2.8, 5.8];
    for (var c = 0; c < colXs.length; c++) {
      var hc = new THREE.Mesh(hColGeo, this.mats.Mesh_VermilionLacquerWood);
      hc.position.set(colXs[c], 0.85, 1.5);
      hc.castShadow = true;
      hGroup.add(hc);
    }

    // 左右の白壁袖壁
    var sideWallGeo = createBeveledBeamGeometry(3.1, 4.5, 0.36, 0.04);
    for (var ws = -1; ws <= 1; ws += 2) {
      var sw = new THREE.Mesh(sideWallGeo, this.mats.Mesh_TsuijiPlasterWall);
      sw.position.set(ws * 4.35, 3.1, 1.45);
      sw.castShadow = true;
      hGroup.add(sw);
    }

    // 内陣奥の金色輝き空間
    var innerBack = new THREE.Mesh(createBeveledBeamGeometry(12.2, 5.0, 0.4, 0.04), this.mats.Mesh_CedarNaturalWood);
    innerBack.position.set(0, 3.2, -5.2);
    hGroup.add(innerBack);

    // 本殿大屋根（銅板葺き大屋根＋黄金の千木・鰹木）
    var mainRoof = new THREE.Mesh(createCurvedRoofGeometry(18.6, 4.1, 11.2, 0.12), this.mats.Mesh_AgedCopperRoofMetal);
    mainRoof.position.set(0, 7.45, -1.5);
    mainRoof.castShadow = true;
    hGroup.add(mainRoof);

    var goldRidge = new THREE.Mesh(createBeveledBeamGeometry(16.8, 0.44, 0.52, 0.08), this.mats.Mesh_HammeredGoldMetal);
    goldRidge.position.set(0, 9.55, -1.5);
    hGroup.add(goldRidge);

    // 鰹木5本と千木2組
    var katsuogiGeo = createMonotonicLathe([[0.18, 0], [0.23, 0.9], [0.18, 1.8]], 18);
    katsuogiGeo.rotateX(Math.PI * 0.5);
    for (var kg = -2; kg <= 2; kg++) {
      var km = new THREE.Mesh(katsuogiGeo, this.mats.Mesh_HammeredGoldMetal);
      km.position.set(kg * 2.6, 9.88, -2.4);
      hGroup.add(km);
    }
    var chigiGeo = createBeveledBeamGeometry(0.22, 2.8, 0.24, 0.03);
    for (var cs = -1; cs <= 1; cs += 2) {
      for (var cr = -1; cr <= 1; cr += 2) {
        var ch = new THREE.Mesh(chigiGeo, this.mats.Mesh_HammeredGoldMetal);
        ch.position.set(cs * 6.8, 10.1, -1.5 + cr * 0.45);
        ch.rotation.x = cr * 0.48;
        hGroup.add(ch);
      }
    }

    // 軒下の大注連縄
    var hondenRopeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-5.3, 5.05, 1.95),
      new THREE.Vector3(-2.6, 4.72, 2.08),
      new THREE.Vector3(0, 4.58, 2.15),
      new THREE.Vector3(2.6, 4.72, 2.08),
      new THREE.Vector3(5.3, 5.05, 1.95)
    ]);
    var hondenRope = new THREE.Mesh(new THREE.TubeGeometry(hondenRopeCurve, 32, 0.24, 14, false), this.mats.Mesh_ShimenawaStrawRope);
    hGroup.add(hondenRope);
    this._addShideZigzags(hGroup, [-3.4, -1.7, 0, 1.7, 3.4], 4.56, 2.22);

    // === 本殿頭上の黄金大鈴＆紅白鈴緒（STATE_ICHIBAN_FUKU 到達時にドラッグで揺らせる物理要素） ===
    this.greatBellPivot = new THREE.Group();
    this.greatBellPivot.position.set(0, 5.15, 1.85);
    hGroup.add(this.greatBellPivot);

    var bellBodyGeo = createMonotonicLathe([
      [0.06, 0.0], [0.34, 0.14], [0.46, 0.42], [0.42, 0.72], [0.18, 0.92]
    ], 28);
    var greatBellMesh = new THREE.Mesh(bellBodyGeo, this.mats.Mesh_HammeredGoldMetal);
    greatBellMesh.position.set(0, -0.95, 0);
    greatBellMesh.castShadow = true;
    this.greatBellPivot.add(greatBellMesh);

    var bellBand = new THREE.Mesh(new THREE.TorusGeometry(0.455, 0.045, 12, 28), this.mats.Mesh_HammeredGoldMetal);
    bellBand.rotation.x = Math.PI * 0.5;
    bellBand.position.set(0, -0.52, 0);
    this.greatBellPivot.add(bellBand);

    var ropeBraidedCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.92, 0),
      new THREE.Vector3(0.03, -1.75, 0.02),
      new THREE.Vector3(-0.02, -2.65, 0),
      new THREE.Vector3(0, -3.45, 0.02)
    ]);
    var bellRopeMesh = new THREE.Mesh(new THREE.TubeGeometry(ropeBraidedCurve, 20, 0.095, 12, false), this.mats.Mesh_KouhakuBuntingCloth);
    this.greatBellPivot.add(bellRopeMesh);

    // === 本殿開閉式の朱塗り格子大扉（STATE_MISSED_WHIFF_CLOSED 目標不成立時にバタンと閉鎖） ===
    var hDoorW = 2.72;
    var hDoorH = 4.35;
    var hDoorGeo = createBeveledBeamGeometry(hDoorW, hDoorH, 0.18, 0.04);

    this.leftHondenDoorPivot = new THREE.Group();
    this.leftHondenDoorPivot.position.set(-2.72, 0.88, 1.48);
    hGroup.add(this.leftHondenDoorPivot);
    var hLeftLeaf = new THREE.Mesh(hDoorGeo, this.mats.Mesh_VermilionLacquerWood);
    hLeftLeaf.position.set(hDoorW * 0.5, hDoorH * 0.5, 0);
    hLeftLeaf.castShadow = true;
    this.leftHondenDoorPivot.add(hLeftLeaf);

    this.rightHondenDoorPivot = new THREE.Group();
    this.rightHondenDoorPivot.position.set(2.72, 0.88, 1.48);
    hGroup.add(this.rightHondenDoorPivot);
    var hRightLeaf = new THREE.Mesh(hDoorGeo, this.mats.Mesh_VermilionLacquerWood);
    hRightLeaf.position.set(-hDoorW * 0.5, hDoorH * 0.5, 0);
    hRightLeaf.castShadow = true;
    this.rightHondenDoorPivot.add(hRightLeaf);

    // 初期は全開（内側へ開け放たれている）
    this.leftHondenDoorPivot.rotation.y = 1.95;
    this.rightHondenDoorPivot.rotation.y = -1.95;

    // 閉門時の交差竹垣ストッパー（文字ゼロで「締め出し・閉門」を明示する立体結界）
    this.bambooBarrierGroup = new THREE.Group();
    this.bambooBarrierGroup.position.set(0, 0.92, 2.35);
    this.bambooBarrierGroup.visible = false;
    hGroup.add(this.bambooBarrierGroup);

    var barPoleGeo = new THREE.CylinderGeometry(0.075, 0.075, 5.4, 14);
    var topRail = new THREE.Mesh(barPoleGeo, this.mats.Mesh_BambooKumadeFrame);
    topRail.rotation.z = Math.PI * 0.5;
    topRail.position.y = 1.15;
    this.bambooBarrierGroup.add(topRail);

    var legGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.65, 12);
    for (var lx = -2.0; lx <= 2.0; lx += 1.33) {
      for (var tilt = -1; tilt <= 1; tilt += 2) {
        var leg = new THREE.Mesh(legGeo, this.mats.Mesh_BambooKumadeFrame);
        leg.position.set(lx, 0.65, 0);
        leg.rotation.x = tilt * 0.42;
        this.bambooBarrierGroup.add(leg);
      }
    }

    // === 両手を広げて一番福を待ち構える神職（宮司） ===
    this.priestGroup = this._createPriestCharacter();
    this.priestGroup.position.set(0, 0.92, 0.55);
    hGroup.add(this.priestGroup);

    // === 到達状態1（STATE_ICHIBAN_FUKU）専用構造物：黄金の大福熊手モニュメント ===
    this.hondenGoldenKumadeGroup = this._createMonumentalGoldenKumade();
    this.hondenGoldenKumadeGroup.position.set(0, 1.1, -1.85);
    this.hondenGoldenKumadeGroup.visible = false;
    hGroup.add(this.hondenGoldenKumadeGroup);

    // === 到達状態2（STATE_FUKU_RUNNER_UP）専用構造物：境内脇の控えめな福笹授与台 ===
    this.sideFukuZasaGroup = this._createSideFukuZasaStand();
    this.sideFukuZasaGroup.position.set(-4.1, 0.92, 3.1);
    this.sideFukuZasaGroup.visible = false;
    hGroup.add(this.sideFukuZasaGroup);

    // 本殿内部から溢れ出す黄金の御神燈ライト
    var hChochinGeo = createMonotonicLathe([
      [0.18, 0.0], [0.52, 0.20], [0.58, 0.65], [0.52, 1.10], [0.18, 1.30]
    ], 24);
    for (var hcs = -1; hcs <= 1; hcs += 2) {
      var hcBody = new THREE.Mesh(hChochinGeo, this.mats.Mesh_LanternWashiGlow);
      hcBody.position.set(hcs * 4.2, 3.55, 2.05);
      hGroup.add(hcBody);
    }

    var hondenGlow = new THREE.PointLight(0xffb84a, 2.25, 38, 1.8);
    hondenGlow.position.set(0, 4.2, -0.5);
    hGroup.add(hondenGlow);
    this.flickerLights.push({ light: hondenGlow, base: 2.25, phase: 3.1 });
  };

  ShrineWorld.prototype._createPriestCharacter = function () {
    var g = new THREE.Group();
    // 紫袴（回転体）
    var hakamaGeo = createMonotonicLathe([
      [0.42, 0.0], [0.38, 0.55], [0.28, 0.95]
    ], 22);
    var hakama = new THREE.Mesh(hakamaGeo, this.mats.Mesh_PriestPurpleHakama);
    hakama.castShadow = true;
    g.add(hakama);

    // 白狩衣胴体
    var robeGeo = createMonotonicLathe([
      [0.34, 0.85], [0.40, 1.35], [0.26, 1.68]
    ], 22);
    var robe = new THREE.Mesh(robeGeo, this.mats.Mesh_FestiveWhiteCloth);
    robe.castShadow = true;
    g.add(robe);

    // 頭部＋烏帽子
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 18), this.mats.Mesh_CharacterWarmSkin);
    head.position.set(0, 1.92, 0);
    head.castShadow = true;
    g.add(head);

    var eboshiGeo = createMonotonicLathe([
      [0.20, 0.0], [0.22, 0.16], [0.16, 0.44], [0.06, 0.54]
    ], 20);
    var eboshi = new THREE.Mesh(eboshiGeo, this.mats.Mesh_CharacterDarkHairPants);
    eboshi.position.set(0, 2.08, -0.02);
    eboshi.rotation.x = -0.14;
    g.add(eboshi);

    // 両腕（大きく広げて走者を受け止める狩衣の袖）
    var sleeveGeo = createMonotonicLathe([
      [0.11, 0.0], [0.19, 0.35], [0.14, 0.78], [0.09, 0.86]
    ], 18);

    this.priestLeftArm = new THREE.Group();
    this.priestLeftArm.position.set(-0.34, 1.54, 0.05);
    var lSleeve = new THREE.Mesh(sleeveGeo, this.mats.Mesh_FestiveWhiteCloth);
    lSleeve.rotation.z = Math.PI * 0.42;
    lSleeve.rotation.x = 0.38;
    this.priestLeftArm.add(lSleeve);
    g.add(this.priestLeftArm);

    this.priestRightArm = new THREE.Group();
    this.priestRightArm.position.set(0.34, 1.54, 0.05);
    var rSleeve = new THREE.Mesh(sleeveGeo, this.mats.Mesh_FestiveWhiteCloth);
    rSleeve.rotation.z = -Math.PI * 0.42;
    rSleeve.rotation.x = 0.38;
    this.priestRightArm.add(rSleeve);
    g.add(this.priestRightArm);

    addContactDisc(g, this.mats.Mesh_ContactShadowAO, 0, 0.01, 0, 0.7, 0.7);
    return g;
  };

  ShrineWorld.prototype._createMonumentalGoldenKumade = function () {
    var g = new THREE.Group();
    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.2, 16), this.mats.Mesh_BambooKumadeFrame);
    pole.position.y = 1.6;
    g.add(pole);

    // 放射状の黄金熊手爪＋大後光リング
    var halo = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.12, 16, 40), this.mats.Mesh_HammeredGoldMetal);
    halo.position.y = 2.75;
    g.add(halo);

    var shimeRing = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.14, 14, 32), this.mats.Mesh_ShimenawaStrawRope);
    shimeRing.position.set(0, 2.75, 0.12);
    g.add(shimeRing);

    // 中央の巨大紅白だるま＆周囲の大判小判6枚（すべて文字なし純造形）
    var darumaGeo = createMonotonicLathe([
      [0.05, 0.0], [0.46, 0.18], [0.54, 0.52], [0.42, 0.88], [0.12, 1.04]
    ], 26);
    var bigDaruma = new THREE.Mesh(darumaGeo, this.mats.Mesh_VermilionLacquerWood);
    bigDaruma.position.set(0, 2.22, 0.25);
    g.add(bigDaruma);

    var faceDisc = new THREE.Mesh(new THREE.SphereGeometry(0.29, 20, 16), this.mats.Mesh_CharacterWarmSkin);
    faceDisc.position.set(0, 2.80, 0.50);
    faceDisc.scale.set(1.1, 0.82, 0.45);
    g.add(faceDisc);

    var kobanShape = new THREE.Shape();
    kobanShape.absellipse(0, 0, 0.28, 0.46, 0, Math.PI * 2, false, 0);
    var kobanGeo = new THREE.ExtrudeGeometry(kobanShape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 2
    });
    for (var i = 0; i < 6; i++) {
      var a = (i / 6) * Math.PI * 2;
      var kb = new THREE.Mesh(kobanGeo, this.mats.Mesh_HammeredGoldMetal);
      kb.position.set(Math.cos(a) * 1.15, 2.75 + Math.sin(a) * 1.15, 0.24);
      kb.rotation.z = a * 0.25;
      g.add(kb);
    }
    return g;
  };

  ShrineWorld.prototype._createSideFukuZasaStand = function () {
    var g = new THREE.Group();
    var stand = new THREE.Mesh(createBeveledBeamGeometry(1.4, 0.85, 0.8, 0.04), this.mats.Mesh_CedarNaturalWood);
    stand.position.y = 0.42;
    g.add(stand);

    var cloth = new THREE.Mesh(createBeveledBeamGeometry(1.44, 0.45, 0.84, 0.03), this.mats.Mesh_KouhakuBuntingCloth);
    cloth.position.y = 0.65;
    g.add(cloth);

    for (var i = -1; i <= 1; i++) {
      var stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.5, 10), this.mats.Mesh_BambooKumadeFrame);
      stalk.position.set(i * 0.35, 1.35, 0);
      stalk.rotation.z = -i * 0.18;
      g.add(stalk);

      var leaf = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), this.mats.Mesh_PineFoliage);
      leaf.position.set(i * 0.48, 1.98, 0);
      leaf.scale.set(1.2, 0.65, 0.8);
      g.add(leaf);
    }
    return g;
  };

  // InstancedMesh による高密度環境要素＆本殿へ向かって溜まる64基の沿道福飾り
  ShrineWorld.prototype._buildInstancedEnvironmentAndFukuDecor = function () {
    var dummy = new THREE.Object3D();

    // 1. 石灯籠 38基 + 火袋発光コア + 玉垣 88基 + 松林 48本 + 沿道福飾り 64基
    var lanternCount = 38;
    var tamagakiCount = 88;
    var pineCount = 48;
    var fukuCount = 64;
    var totalStaticAO = lanternCount + tamagakiCount + pineCount + fukuCount;

    var aoPlaneGeo = new THREE.PlaneGeometry(1, 1);
    aoPlaneGeo.rotateX(-Math.PI * 0.5);
    var staticAOInst = new THREE.InstancedMesh(aoPlaneGeo, this.mats.Inst_ContactShadowAO, totalStaticAO);
    staticAOInst.renderOrder = 1;
    this.root.add(staticAOInst);
    var aoCursor = 0;

    function pushAO(x, y, z, scaleXZ) {
      dummy.position.set(x, y + 0.02, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(scaleXZ, 1, scaleXZ);
      dummy.updateMatrix();
      staticAOInst.setMatrixAt(aoCursor++, dummy.matrix);
    }

    // --- 石灯籠 (LatheGeometry 回転体 38基) ---
    var lanternBodyGeo = createMonotonicLathe([
      [0.45, 0.0], [0.38, 0.25], [0.18, 0.35], [0.16, 1.35],
      [0.42, 1.48], [0.38, 1.58], [0.12, 1.62], [0.12, 2.02],
      [0.54, 2.08], [0.24, 2.42], [0.10, 2.58], [0.02, 2.66]
    ], 20);
    var fireboxGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.42, 16);

    var lanternInst = new THREE.InstancedMesh(lanternBodyGeo, this.mats.Inst_CarvedGraniteLanternTamagaki, lanternCount);
    lanternInst.castShadow = true;
    lanternInst.receiveShadow = true;
    this.root.add(lanternInst);

    var lanternGlowInst = new THREE.InstancedMesh(fireboxGeo, this.mats.Inst_LanternWashiGlow, lanternCount);
    this.root.add(lanternGlowInst);

    for (var l = 0; l < lanternCount; l++) {
      var ls = 14.0 + (l / (lanternCount - 1)) * 194.0;
      var lSide = (l % 2 === 0) ? -1 : 1;
      var frL = Course.getFrameAt(ls, 0);
      var lLat = lSide * (frL.halfWidth + 0.92);
      var lx = frL.centerX + frL.rx * lLat;
      var lz = frL.centerZ + frL.rz * lLat;
      var ly = frL.y;

      dummy.position.set(lx, ly, lz);
      dummy.rotation.set(0, frL.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lanternInst.setMatrixAt(l, dummy.matrix);

      dummy.position.set(lx, ly + 1.82, lz);
      dummy.updateMatrix();
      lanternGlowInst.setMatrixAt(l, dummy.matrix);

      pushAO(lx, ly, lz, 1.25);
    }

    // --- 玉垣石柱 (88基) ---
    var tamagakiGeo = createBeveledBeamGeometry(0.28, 1.18, 0.28, 0.04);
    var tamagakiInst = new THREE.InstancedMesh(tamagakiGeo, this.mats.Inst_CarvedGraniteLanternTamagaki, tamagakiCount);
    tamagakiInst.castShadow = true;
    tamagakiInst.receiveShadow = true;
    this.root.add(tamagakiInst);

    for (var t = 0; t < tamagakiCount; t++) {
      var ts = 16.0 + Math.floor(t / 2) * 4.45;
      var tSide = (t % 2 === 0) ? -1 : 1;
      var frT = Course.getFrameAt(ts, 0);
      var tLat = tSide * (frT.halfWidth + 0.42);
      var tx = frT.centerX + frT.rx * tLat;
      var tz = frT.centerZ + frT.rz * tLat;

      dummy.position.set(tx, frT.y + 0.54, tz);
      dummy.rotation.set(0, frT.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tamagakiInst.setMatrixAt(t, dummy.matrix);
      pushAO(tx, frT.y, tz, 0.65);
    }

    // --- 境内松林 (48本：幹＋3段松葉房) ---
    var pineTrunkGeo = createMonotonicLathe([
      [0.44, 0.0], [0.32, 1.4], [0.24, 3.8], [0.16, 6.2]
    ], 14);
    var pineCrownGeo = new THREE.SphereGeometry(1.85, 16, 12);

    var pineTrunkInst = new THREE.InstancedMesh(pineTrunkGeo, this.mats.Inst_PineTrunkBark, pineCount);
    pineTrunkInst.castShadow = true;
    this.root.add(pineTrunkInst);

    var pineCanopyInst = new THREE.InstancedMesh(pineCrownGeo, this.mats.Inst_PineCanopyNeedles, pineCount * 2);
    pineCanopyInst.castShadow = true;
    this.root.add(pineCanopyInst);

    for (var p = 0; p < pineCount; p++) {
      var ps = 6.0 + (p / (pineCount - 1)) * 214.0;
      var pSide = (p % 2 === 0) ? -1 : 1;
      var frP = Course.getFrameAt(ps, 0);
      var extraDist = 3.8 + ((p * 7) % 5) * 1.65;
      // 大楠や手水舎と重ならないよう離す
      if (Math.abs(ps - 101) < 10 && pSide < 0) extraDist += 5.5;
      if (Math.abs(ps - 123) < 9 && pSide > 0) extraDist += 4.5;

      var pLat = pSide * (frP.halfWidth + extraDist);
      var px = frP.centerX + frP.rx * pLat;
      var pz = frP.centerZ + frP.rz * pLat;
      var py = frP.baseY - 0.1 + Math.max(0, extraDist - 3.2) * 0.12;
      var sc = 0.85 + ((p * 13) % 7) * 0.08;

      dummy.position.set(px, py, pz);
      dummy.rotation.set(((p % 3) - 1) * 0.05, p * 1.1, -pSide * 0.06);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      pineTrunkInst.setMatrixAt(p, dummy.matrix);

      dummy.position.set(px - pSide * 0.35, py + 4.8 * sc, pz);
      dummy.rotation.set(0, p * 0.7, 0);
      dummy.scale.set(1.25 * sc, 0.58 * sc, 1.25 * sc);
      dummy.updateMatrix();
      pineCanopyInst.setMatrixAt(p * 2, dummy.matrix);

      dummy.position.set(px + pSide * 0.25, py + 6.3 * sc, pz);
      dummy.scale.set(0.95 * sc, 0.52 * sc, 0.95 * sc);
      dummy.updateMatrix();
      pineCanopyInst.setMatrixAt(p * 2 + 1, dummy.matrix);

      pushAO(px, py, pz, 2.2 * sc);
    }

    staticAOInst.instanceMatrix.needsUpdate = true;

    // --- 溜まるもの②-B：本殿に近づくにつれ高密度に増え、開花していく沿道64基の福飾り ---
    var fukuPoleGeo = new THREE.CylinderGeometry(0.05, 0.065, 2.85, 12);
    var fukuGoldGeo = createMonotonicLathe([
      [0.04, 0.0], [0.28, 0.10], [0.34, 0.36], [0.26, 0.62], [0.05, 0.74]
    ], 18); // 大判・金鈴シルエット回転体
    var fukuVermGeo = createMonotonicLathe([
      [0.04, 0.0], [0.24, 0.12], [0.27, 0.30], [0.20, 0.48], [0.05, 0.56]
    ], 18); // 紅だるま・福玉回転体

    this.fukuInstPole = new THREE.InstancedMesh(fukuPoleGeo, this.mats.Inst_FukuPoleBambooWood, fukuCount);
    this.fukuInstGold = new THREE.InstancedMesh(fukuGoldGeo, this.mats.Inst_FukuGoldOrnament, fukuCount);
    this.fukuInstVerm = new THREE.InstancedMesh(fukuVermGeo, this.mats.Inst_FukuVermilionOrnament, fukuCount);
    this.fukuInstPole.castShadow = true;
    this.fukuInstGold.castShadow = true;
    this.fukuInstVerm.castShadow = true;
    this.root.add(this.fukuInstPole);
    this.root.add(this.fukuInstGold);
    this.root.add(this.fukuInstVerm);

    for (var f = 0; f < fukuCount; f++) {
      var u = f / (fukuCount - 1);
      var biased = Math.pow(u, 0.72);
      var fs = 15.0 + biased * 199.0;
      var fSide = (f % 2 === 0) ? -1 : 1;
      var frF = Course.getFrameAt(fs, 0);
      var fLat = fSide * (frF.halfWidth + 0.66);
      var fx = frF.centerX + frF.rx * fLat;
      var fz = frF.centerZ + frF.rz * fLat;
      var fy = frF.y;

      this.fukuNodeTransforms.push({ x: fx, y: fy, z: fz, yaw: frF.yaw, side: fSide });
      pushAO(fx, fy, fz, 0.55);
    }
    staticAOInst.instanceMatrix.needsUpdate = true;
  };

  // 毎フレームのワールド動的更新（開門扉・本殿大扉・閉門竹垣・大鈴スイング・神職ポーズ・沿道福飾り開花・水面波紋）
  ShrineWorld.prototype.update = function (sim, elapsedSec) {
    // 1. 赤門（表門）の開門アニメーション
    var openAngle = sim.gateOpenProgress * 1.88; // 約108度まで豪快に開く
    if (this.leftGateDoorPivot && this.rightGateDoorPivot) {
      this.leftGateDoorPivot.rotation.y = -openAngle;
      this.rightGateDoorPivot.rotation.y = openAngle;
    }

    // 2. 手水舎水面のリアルタイム波紋スクロール
    if (this.waterTexSet && this.waterTexSet.map) {
      this.waterTexSet.map.offset.x = elapsedSec * 0.04;
      this.waterTexSet.map.offset.y = Math.sin(elapsedSec * 0.7) * 0.03;
      this.waterTexSet.bumpMap.offset.x = -elapsedSec * 0.035;
      this.waterTexSet.bumpMap.offset.y = elapsedSec * 0.025;
    }

    // 3. 松明・本殿ライトの自然な炎ゆらぎ
    for (var i = 0; i < this.flickerLights.length; i++) {
      var fl = this.flickerLights[i];
      fl.light.intensity = fl.base + Math.sin(elapsedSec * 7.5 + fl.phase) * 0.12 + Math.cos(elapsedSec * 13.0 + fl.phase) * 0.06;
    }

    // 4. 本殿大鈴のスイング
    if (this.greatBellPivot) {
      this.greatBellPivot.rotation.z = sim.greatBell.angle;
    }

    // 5. 到達状態に応じた本殿構造物の物理・表示切り替え
    var disp = sim.sceneDisposition;
    if (this.hondenGoldenKumadeGroup) {
      this.hondenGoldenKumadeGroup.visible = disp.hondenGoldenKumadeVisible;
      if (disp.hondenGoldenKumadeVisible) {
        this.hondenGoldenKumadeGroup.rotation.y = Math.sin(elapsedSec * 1.8) * 0.08;
      }
    }
    if (this.sideFukuZasaGroup) {
      this.sideFukuZasaGroup.visible = disp.sideFukuZasaVisible;
    }

    // 本殿大扉の閉門アニメーション（STATE_MISSED_WHIFF_CLOSED 時のみ全開 1.95rad -> 閉鎖 0rad）
    if (this.leftHondenDoorPivot && this.rightHondenDoorPivot) {
      var doorAng = 1.95 * (1.0 - sim.hondenDoorCloseProgress);
      this.leftHondenDoorPivot.rotation.y = doorAng;
      this.rightHondenDoorPivot.rotation.y = -doorAng;
    }
    if (this.bambooBarrierGroup) {
      this.bambooBarrierGroup.visible = disp.bambooBarrierVisible;
      this.bambooBarrierGroup.position.y = 0.92 + (1.0 - sim.bambooBarrierDrop) * 2.5;
    }

    // 神職ポーズ遷移
    if (this.priestGroup) {
      if (disp.priestPose === 'HIDDEN_INSIDE') {
        this.priestGroup.visible = false;
      } else {
        this.priestGroup.visible = true;
        if (disp.priestPose === 'EMBRACE_PLAYER' || disp.priestPose === 'EMBRACE_RIVAL') {
          var hugWave = Math.sin(elapsedSec * 5.0) * 0.08;
          this.priestLeftArm.rotation.y = 0.68 + hugWave;
          this.priestRightArm.rotation.y = -0.68 - hugWave;
          this.priestGroup.position.z = (disp.priestPose === 'EMBRACE_PLAYER') ? 1.45 : 0.75;
          this.priestGroup.position.x = (disp.priestPose === 'EMBRACE_RIVAL') ? 0.55 : 0.0;
        } else {
          var welcome = Math.sin(elapsedSec * 3.2) * 0.06;
          this.priestLeftArm.rotation.y = -0.15 + welcome;
          this.priestRightArm.rotation.y = 0.15 - welcome;
          this.priestGroup.position.set(0, 0.92, 0.55);
        }
      }
    }

    // 6. 沿道64基の福飾りの開花・蓄積更新（本殿に近づくにつれ＆集団突破で満開に弾ける）
    var dummy = new THREE.Object3D();
    for (var f = 0; f < sim.roadsideFukuNodes.length; f++) {
      var node = sim.roadsideFukuNodes[f];
      var tr = this.fukuNodeTransforms[f];
      // 未点灯時は小さな蕾状態(0.28)、開花時は弾むスプリングで満開サイズ(1.0~1.25)へ成長！
      var bp = node.bloomProgress;
      var spring = bp > 0 && bp < 1 ? (1.0 + Math.sin(bp * Math.PI) * 0.35) : 1.0;
      var poleH = 0.45 + bp * 0.55;
      var ornScale = (0.24 + bp * 0.96) * spring;

      dummy.position.set(tr.x, tr.y + 1.42 * poleH, tr.z);
      dummy.rotation.set(0, tr.yaw, -tr.side * 0.08 * bp);
      dummy.scale.set(1, poleH, 1);
      dummy.updateMatrix();
      this.fukuInstPole.setMatrixAt(f, dummy.matrix);

      var bob = bp > 0.9 ? Math.sin(elapsedSec * 4.2 + f) * 0.06 : 0;
      dummy.position.set(tr.x - tr.side * 0.14, tr.y + 2.55 * poleH + bob, tr.z);
      dummy.rotation.set(0, tr.yaw + elapsedSec * 1.4 * bp, 0);
      dummy.scale.set(ornScale, ornScale, ornScale);
      dummy.updateMatrix();
      this.fukuInstGold.setMatrixAt(f, dummy.matrix);

      dummy.position.set(tr.x + tr.side * 0.12, tr.y + 2.05 * poleH - bob * 0.6, tr.z);
      dummy.rotation.set(0, tr.yaw - elapsedSec * 1.1 * bp, 0);
      dummy.scale.set(ornScale * 0.92, ornScale * 0.92, ornScale * 0.92);
      dummy.updateMatrix();
      this.fukuInstVerm.setMatrixAt(f, dummy.matrix);
    }
    this.fukuInstPole.instanceMatrix.needsUpdate = true;
    this.fukuInstGold.instanceMatrix.needsUpdate = true;
    this.fukuInstVerm.instanceMatrix.needsUpdate = true;
  };

  global.ShrineWorld = ShrineWorld;
})(typeof window !== 'undefined' ? window : globalThis);
