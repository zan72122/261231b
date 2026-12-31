(function (global) {
  'use strict';

  function setupProceduralIBL(renderer, scene, mats) {
    var pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    var envScene = new THREE.Scene();
    var skyMesh = new THREE.Mesh(new THREE.SphereGeometry(42, 20, 14), mats.skyDome);
    envScene.add(skyMesh);

    var sunCard = new THREE.Mesh(new THREE.PlaneGeometry(24, 15), mats.iblSunBounce);
    sunCard.position.set(-16, 8.5, -5);
    sunCard.lookAt(0, 0, 0);
    envScene.add(sunCard);

    var floorBounce = new THREE.Mesh(new THREE.PlaneGeometry(38, 38), mats.iblWoodBounce);
    floorBounce.rotation.x = -Math.PI * 0.5;
    floorBounce.position.y = -3.8;
    envScene.add(floorBounce);

    var envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    // Three.js r128 必須: デフォルトフレームバッファへ必ず復帰
    renderer.setRenderTarget(null);
    pmrem.dispose();
  }

  // InstancedMesh バッチ収集ヘルパー
  function createInstanceCollector() {
    var list = [];
    var dummy = new THREE.Object3D();
    var quat = new THREE.Quaternion();
    var upVec = new THREE.Vector3(0, 1, 0);
    var dirVec = new THREE.Vector3();
    var posVec = new THREE.Vector3();
    var scaleVec = new THREE.Vector3();
    var mat4 = new THREE.Matrix4();
    var col = new THREE.Color();

    return {
      count: function () { return list.length; },
      add: function (px, py, pz, rx, ry, rz, sx, sy, sz, hexOrR, g, b) {
        dummy.position.set(px, py, pz);
        dummy.rotation.set(rx || 0, ry || 0, rz || 0);
        dummy.scale.set(
          sx === undefined ? 1 : sx,
          sy === undefined ? 1 : sy,
          sz === undefined ? 1 : sz
        );
        dummy.updateMatrix();
        if (g !== undefined) col.setRGB(hexOrR, g, b);
        else col.setHex(hexOrR !== undefined ? hexOrR : 0xffffff);
        list.push({ matrix: dummy.matrix.clone(), color: col.clone() });
      },
      // 2点間を結ぶY軸カプセル/鋼管インスタンスを追加 (baseLen = 1.0 想定)
      addSpan: function (x1, y1, z1, x2, y2, z2, radiusScale, baseLen, hexColor) {
        dirVec.set(x2 - x1, y2 - y1, z2 - z1);
        var len = dirVec.length();
        if (len < 0.001) return;
        dirVec.multiplyScalar(1.0 / len);
        quat.setFromUnitVectors(upVec, dirVec);
        posVec.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
        scaleVec.set(radiusScale, len / (baseLen || 1.0), radiusScale);
        mat4.compose(posVec, quat, scaleVec);
        col.setHex(hexColor !== undefined ? hexColor : 0xffffff);
        list.push({ matrix: mat4.clone(), color: col.clone() });
      },
      build: function (geo, mat, parent, castShadow, receiveShadow) {
        var n = Math.max(1, list.length);
        var inst = new THREE.InstancedMesh(geo, mat, n);
        inst.castShadow = !!castShadow;
        inst.receiveShadow = !!receiveShadow;
        if (list.length === 0) {
          dummy.position.set(0, -200, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          inst.setMatrixAt(0, dummy.matrix);
          inst.setColorAt(0, col.setHex(0xffffff));
          inst.count = 0;
        } else {
          for (var i = 0; i < list.length; i++) {
            inst.setMatrixAt(i, list[i].matrix);
            inst.setColorAt(i, list[i].color);
          }
          inst.count = list.length;
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        if (parent) parent.add(inst);
        return inst;
      }
    };
  }

  // ワールド座標スケールUV付きの閉じた3D壁ボックス群を単一 BufferGeometry にマージ (1タイル約9.5m、遮光確実)
  function buildMergedWorldUVBoxes(boxes, tileU, tileV) {
    var positions = [];
    var normals = [];
    var uvs = [];
    var indices = [];
    var vertOffset = 0;
    var tu = tileU || 9.5;
    var tv = tileV || 3.2;

    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i];
      var g = new THREE.BoxGeometry(b.w, b.h, b.d);
      var pos = g.attributes.position;
      var norm = g.attributes.normal;
      var uv = g.attributes.uv;
      var idx = g.index;

      for (var v = 0; v < pos.count; v++) {
        var wx = pos.getX(v) + b.x;
        var wy = pos.getY(v) + b.y;
        var wz = pos.getZ(v) + b.z;
        positions.push(wx, wy, wz);

        var nx = norm.getX(v);
        var ny = norm.getY(v);
        var nz = norm.getZ(v);
        normals.push(nx, ny, nz);

        if (Math.abs(nx) > 0.5) {
          uvs.push((-wz) / tu, wy / tv);
        } else if (Math.abs(nz) > 0.5) {
          uvs.push(wx / tu, wy / tv);
        } else {
          uvs.push(wx / tu, (-wz) / tu);
        }
      }

      for (var k = 0; k < idx.count; k++) {
        indices.push(idx.getX(k) + vertOffset);
      }
      vertOffset += pos.count;
    }

    var merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    merged.setIndex(indices);
    return merged;
  }

  // 素の球を完全排除した3軸非対称ローブ変位の有機的葉塊ジオメトリ
  function createSculptedFoliageGeometry(seedA, seedB, isConiferTier) {
    var geo = new THREE.SphereGeometry(1.0, 16, 12);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i);
      var y = pos.getY(i);
      var z = pos.getZ(i);

      if (isConiferTier) {
        // 針葉・メタセコイア用の波打ち円錐ティア形状
        var t = (y + 1.0) * 0.5; // 0(下)..1(上)
        var coneProfile = 1.28 * (1.0 - t * 0.78);
        var ang = Math.atan2(z, x);
        var scallop = 1.0 + 0.22 * Math.sin(ang * 7.0 + seedA) + 0.12 * Math.cos(ang * 11.0 - seedB);
        var droop = (t < 0.35) ? -0.14 * (0.35 - t) * Math.sin(ang * 7.0 + seedA) : 0.0;
        pos.setXYZ(i, x * coneProfile * scallop, y * 0.72 + droop, z * coneProfile * scallop);
      } else {
        // 広葉樹の不規則な房の重なり (±24〜34% 非対称変位 + 下部の水平枝張りシェルフ)
        var lobe1 = Math.sin(x * 3.1 + seedA) * Math.cos(z * 2.9 + seedB);
        var lobe2 = Math.sin(y * 3.7 - seedA * 0.7) * Math.cos((x + z) * 2.6 + seedB);
        var lobe3 = Math.cos((x - z) * 4.5 + seedA * 1.3) * 0.5;
        var disp = 1.0 + 0.21 * lobe1 + 0.13 * lobe2 + 0.08 * lobe3;
        var flatBottom = (y < -0.25) ? (0.72 + 0.28 * ((y + 1.0) / 0.75)) : 1.0;
        pos.setXYZ(i, x * disp * 1.08, y * disp * 0.82 * flatBottom, z * disp * 1.06);
      }
    }
    geo.computeVertexNormals();
    return geo;
  }

  // 根張り(下部が太く広がる)を持つ樹木主幹ジオメトリ (Y単調増加 LatheGeometry)
  function createRootedTreeTrunkGeometry() {
    var pts = [
      new THREE.Vector2(0.001, -0.02),
      new THREE.Vector2(0.36, 0.00),
      new THREE.Vector2(0.28, 0.14),
      new THREE.Vector2(0.22, 0.38),
      new THREE.Vector2(0.18, 0.95),
      new THREE.Vector2(0.15, 1.55),
      new THREE.Vector2(0.11, 1.96),
      new THREE.Vector2(0.001, 2.00)
    ];
    var geo = new THREE.LatheGeometry(pts, 14);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var px = pos.getX(i);
      var py = pos.getY(i);
      var pz = pos.getZ(i);
      var ang = Math.atan2(pz, px);
      var buttress = (py < 0.35) ? (1.0 + 0.18 * Math.sin(ang * 5.0) * (1.0 - py / 0.35)) : 1.0;
      var bendX = Math.sin(py * 1.3) * 0.045;
      pos.setXYZ(i, px * buttress + bendX, py, pz * buttress);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // 曲線滑り台のS字トラフ(樋)シュートジオメトリ
  function createSlideChuteTroughGeometry(isSideGuards) {
    var shape = new THREE.Shape();
    if (isSideGuards) {
      // 左右の塗装サイドガード縁 (中央滑走面より高い両脇リブ)
      shape.moveTo(-0.34, -0.02);
      shape.lineTo(-0.25, -0.02);
      shape.lineTo(-0.25, 0.14);
      shape.lineTo(-0.34, 0.14);
      shape.closePath();
    } else {
      // 中央の銀色滑走ベッド
      shape.moveTo(-0.27, -0.04);
      shape.lineTo(0.27, -0.04);
      shape.lineTo(0.27, 0.03);
      shape.lineTo(-0.27, 0.03);
      shape.closePath();
    }

    var chuteCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 1.82, -1.15),
      new THREE.Vector3(0, 1.56, -0.45),
      new THREE.Vector3(0, 0.92, 0.45),
      new THREE.Vector3(0, 0.36, 1.35),
      new THREE.Vector3(0, 0.18, 2.05)
    ]);

    var geo = new THREE.TubeGeometry(chuteCurve, 22, isSideGuards ? 0.055 : 0.24, 10, false);
    if (!isSideGuards) {
      // 滑走ベッドを滑らかな扁平U字樋に成形
      var pos = geo.attributes.position;
      for (var i = 0; i < pos.count; i++) {
        var px = pos.getX(i);
        var py = pos.getY(i);
        var dish = (px * px) * 0.45;
        pos.setXYZ(i, px * 1.15, py * 0.96 + dish - 0.06, pos.getZ(i));
      }
      geo.computeVertexNormals();
    }
    return geo;
  }

  function buildSchoolWorld(scene, mats, simState, actorsMod) {
    var worldGroup = new THREE.Group();
    scene.add(worldGroup);

    var startZ = 10.0;
    var endZ = simState.endStageZ - 5.0; // -258.0
    var totalLen = startZ - endZ;         // 268.0m
    var centerZ = (startZ + endZ) * 0.5;  // -124.0
    var halfW = 2.45;
    var wallH = 4.15;
    var baySpacing = 4.0;
    var numBays = Math.floor(totalLen / baySpacing); // 67 bays

    // 空ドーム
    var skyDome = new THREE.Mesh(new THREE.SphereGeometry(350, 32, 22), mats.skyDome);
    scene.add(skyDome);

    // =========================================================================
    // A. 廊下床（細幅約9.3cmフローリング）・67スパン見切り目地・巾木・遮光立体格天井
    // =========================================================================
    var floorRepeatY = totalLen / 3.2; // 83.75
    mats.corridorFloorWood.map.repeat.set(3.5, floorRepeatY);
    mats.corridorFloorWood.normalMap.repeat.set(3.5, floorRepeatY);
    mats.corridorFloorWood.roughnessMap.repeat.set(3.5, floorRepeatY);

    var floorGeo = new THREE.PlaneGeometry(halfW * 2.16, totalLen + 4.0);
    floorGeo.rotateX(-Math.PI * 0.5);
    var floorMesh = new THREE.Mesh(floorGeo, mats.corridorFloorWood);
    floorMesh.position.set(0, 0, centerZ);
    floorMesh.receiveShadow = true;
    worldGroup.add(floorMesh);

    // 上空からの太陽光を確実に遮断する厚み0.24mの立体遮光天井スラブ (y = 4.15..4.39m)
    var ceilSlabGeo = new THREE.BoxGeometry(halfW * 2.48, 0.26, totalLen + 8.0);
    var ceilMesh = new THREE.Mesh(ceilSlabGeo, mats.ceilingCofferDark);
    ceilMesh.position.set(0.05, wallH + 0.13, centerZ);
    ceilMesh.castShadow = true;
    ceilMesh.receiveShadow = true;
    worldGroup.add(ceilMesh);

    // 左右壁際の濃い接触影帯 (幅0.75m)
    var wallAOGeo = new THREE.PlaneGeometry(0.75, totalLen + 2.0);
    wallAOGeo.rotateX(-Math.PI * 0.5);
    [-1, 1].forEach(function (side) {
      var wao = new THREE.Mesh(wallAOGeo, mats.contactShadowRect);
      wao.position.set(side * (halfW - 0.20), 0.007, centerZ);
      worldGroup.add(wao);
    });

    // ワックス鏡面ツヤ床帯
    for (var w = 0; w < simState.waxStrips.length; w++) {
      var ws = simState.waxStrips[w];
      var wGeo = actorsMod.createRoundedPanelGeometry(halfW * 1.82, ws.halfLength * 2.0, 0.018, 0.18, 0.005);
      wGeo.rotateX(-Math.PI * 0.5);
      var wMesh = new THREE.Mesh(wGeo, mats.waxedFloorStrip);
      wMesh.position.set(0, 0.008, ws.zCenter);
      wMesh.receiveShadow = true;
      worldGroup.add(wMesh);
    }

    // 門・終端舞台との干渉判定ヘルパー
    function isNearAnyGate(zVal, margin) {
      var m = margin || 2.4;
      for (var gi = 0; gi < simState.gates.length; gi++) {
        if (Math.abs(zVal - simState.gates[gi].z) < m) return true;
      }
      return Math.abs(zVal - simState.endStageZ) < 4.2;
    }

    // --- バッチコレクタ群 ---
    var beamCol = createInstanceCollector();          // mats.cedarBeamInstanced
    var wainscotCol = createInstanceCollector();      // mats.wainscotWoodInstanced
    var winFrameCol = createInstanceCollector();      // mats.windowFrameInstanced
    var winGlassCol = createInstanceCollector();      // mats.windowClearGlass
    var classWoodCol = createInstanceCollector();     // mats.classroomWoodInstanced
    var transomGlassCol = createInstanceCollector();  // mats.transomGlassInstanced
    var darkRoomCol = createInstanceCollector();      // mats.classroomInteriorDark
    var corkCol = createInstanceCollector();          // mats.corkBoardInstanced
    var posterCol = createInstanceCollector();        // mats.posterPaperInstanced
    var brassArmCol = createInstanceCollector();      // mats.brassHardwareInstanced (旋回シェード・引手・ピン)
    var brassRodCol = createInstanceCollector();      // mats.brassHardwareInstanced (アーム・吊りパイプ)
    var milkGlobeCol = createInstanceCollector();     // mats.lampMilkGlassInstanced
    var lampWashCol = createInstanceCollector();      // mats.wallLampWashInstanced
    var rectAOCol = createInstanceCollector();        // mats.contactShadowRectInstanced
    var radialAOCol = createInstanceCollector();      // mats.contactShadowRadialInstanced
    var potCol = createInstanceCollector();           // mats.terracottaStoneInstanced
    var plasterBoxes = [];

    // 左壁上部の遮光下がり壁 (y = 3.28..4.15m, 厚み0.22m, castShadow=true)
    plasterBoxes.push({
      x: -halfW - 0.11,
      y: 3.28 + (wallH - 3.28) * 0.5,
      z: centerZ,
      w: 0.22,
      h: wallH - 3.28,
      d: totalLen + 6.0
    });
    // 右壁最上部の共通下がり壁帯 (y = 3.26..4.15m, 厚み0.22m)
    plasterBoxes.push({
      x: halfW + 0.11,
      y: 3.26 + (wallH - 3.26) * 0.5,
      z: centerZ,
      w: 0.22,
      h: wallH - 3.26,
      d: totalLen + 6.0
    });

    // 図画工作掲示物の多色パレット（文字・記号ゼロ、絵画台紙と色面ブロック）
    var paperBackingPalette = [0xf7efe0, 0xfff5d6, 0xeaf4fa, 0xf3f7e8, 0xf9ece8, 0xf0ebf8];
    var paperArtworkPalette = [0xe05a47, 0xf0b43c, 0x4fa3d4, 0x6bbd5b, 0x9b7cc4, 0xe8834a, 0x3b7ea1, 0xd96b8a];

    var indoorPlantSpots = [];
    var validBayCounter = 0;

    for (var bIdx = 0; bIdx <= numBays; bIdx++) {
      var pillarZ = startZ - bIdx * baySpacing;
      var shade = 0.90 + ((bIdx * 17) % 10) * 0.015;

      // 1. 左右の構造角柱 (x = ±2.47m: 内面 x = ±2.36..2.37 外側を保ちつつ力強い柱シルエット)
      beamCol.add(-halfW - 0.03, wallH * 0.5, pillarZ, 0, 0, 0, 0.22, wallH, 0.24, shade, shade * 0.97, shade * 0.94);
      beamCol.add(halfW + 0.03, wallH * 0.5, pillarZ, 0, 0, 0, 0.22, wallH, 0.24, shade, shade * 0.97, shade * 0.94);

      // 2. 4.0mピッチの格天井横梁 (断面 0.24 x 0.28m)
      beamCol.add(0, wallH - 0.14, pillarZ, 0, 0, 0, halfW * 2.04, 0.28, 0.24, shade * 0.92, shade * 0.90, shade * 0.88);

      // 3. 廊下床を横断する濃色木のスパン見切り目地帯 (幅0.09m × 厚み0.006m: スピード感と距離のリズム)
      beamCol.add(0, 0.0035, pillarZ, 0, 0, 0, halfW * 1.98, 0.007, 0.09, shade * 0.78, shade * 0.75, shade * 0.72);

      if (bIdx === numBays) break;

      var bayZ = pillarZ - baySpacing * 0.5;
      var nearGate = isNearAnyGate(bayZ, 2.35);

      // 4. 格天井の縦通し軒桁(左右 x = ±2.38m, y = 4.00m) ＋ 中央縦小梁(x = 0, y = 4.05m)
      beamCol.add(-halfW + 0.07, wallH - 0.13, bayZ, 0, 0, 0, 0.16, 0.24, baySpacing - 0.20, shade * 0.88, shade * 0.86, shade * 0.84);
      beamCol.add(halfW - 0.07, wallH - 0.13, bayZ, 0, 0, 0, 0.16, 0.24, baySpacing - 0.20, shade * 0.88, shade * 0.86, shade * 0.84);
      beamCol.add(0, wallH - 0.09, bayZ, 0, 0, 0, 0.15, 0.18, baySpacing - 0.22, shade * 0.84, shade * 0.82, shade * 0.80);

      // =======================================================================
      // 左壁 (x = -2.45m): 遮光する縦羽目板腰壁・笠木窓台・巾木・本格木製引き違い連窓
      // =======================================================================
      var wShade = 0.94 + ((bIdx * 11) % 7) * 0.014;
      // 左腰壁 (高さ1.05m × 厚み0.18m, castShadow=true)
      wainscotCol.add(-halfW - 0.07, 0.525, bayZ, 0, 0, 0, 1.0, 1.0, 1.0, wShade, wShade * 0.99, wShade * 0.97);
      // 左木製巾木 (高さ0.13m × 奥行0.04m, x = -2.43m)
      wainscotCol.add(-halfW + 0.02, 0.065, bayZ, 0, 0, 0, 0.22, 0.124, 1.0, wShade * 0.80, wShade * 0.78, wShade * 0.75);
      // 左笠木兼窓台 (幅0.24m × 厚み0.055m, y = 1.075m)
      wainscotCol.add(-halfW - 0.04, 1.075, bayZ, 0, 0, 0, 1.33, 0.052, 1.02, wShade * 1.03, wShade * 1.01, wShade * 0.98);

      // 左窓の鴨居桟 (y = 2.74m) と 上枠桟 (y = 3.26m) と 窓下レール (y = 1.12m)
      winFrameCol.add(-halfW - 0.03, 2.74, bayZ, 0, 0, 0, 0.13, 0.095, baySpacing - 0.20, 0xffffff);
      winFrameCol.add(-halfW - 0.03, 3.25, bayZ, 0, 0, 0, 0.13, 0.075, baySpacing - 0.20, 0xffffff);
      winFrameCol.add(-halfW - 0.03, 1.12, bayZ, 0, 0, 0, 0.12, 0.055, baySpacing - 0.20, 0xffffff);

      // 欄間縦桟3本 + 欄間ガラス
      [-1.25, 0.0, 1.25].forEach(function (offZ) {
        winFrameCol.add(-halfW - 0.03, 2.995, bayZ + offZ, 0, 0, 0, 0.07, 0.44, 0.065, 0xffffff);
      });
      winGlassCol.add(-halfW - 0.03, 2.995, bayZ, 0, Math.PI * 0.5, 0, baySpacing - 0.26, 0.46, 1.0, 0xffffff);

      // 引き違い窓サッシ2枚 (bIdxに応じて片側サッシが 0.0 / 0.35 / 0.72m スライドし開閉が自然に混在！)
      var slideSteps = [0.0, 0.35, 0.72, 0.0];
      var sashSlide = slideSteps[(bIdx * 7) % 4];
      var sashW = (baySpacing - 0.26) * 0.52; // 約1.94m
      var sashH = 1.58; // y = 1.14..2.72
      var sashCenterY = 1.93;

      // 奥側サッシ (南側半分: bayZ + 0.92 - sashSlide)
      var s1Z = bayZ + 0.91 - sashSlide;
      var s1X = -halfW - 0.055;
      // 手前サッシ (北側半分: bayZ - 0.91)
      var s2Z = bayZ - 0.91;
      var s2X = -halfW - 0.015;

      [
        { sx: s1X, sz: s1Z },
        { sx: s2X, sz: s2Z }
      ].forEach(function (sh) {
        // サッシ左右縦框2本 + 上下框 + 横中桟(y = 1.88m: 床にシャープな窓桟の影を落とす！) + 中央縦細桟
        winFrameCol.add(sh.sx, sashCenterY, sh.sz - sashW * 0.5 + 0.035, 0, 0, 0, 0.045, sashH, 0.07, 0xffffff);
        winFrameCol.add(sh.sx, sashCenterY, sh.sz + sashW * 0.5 - 0.035, 0, 0, 0, 0.045, sashH, 0.07, 0xffffff);
        winFrameCol.add(sh.sx, 1.88, sh.sz, 0, 0, 0, 0.045, 0.075, sashW, 0xffffff);
        winFrameCol.add(sh.sx, sashCenterY, sh.sz, 0, 0, 0, 0.036, sashH, 0.045, 0xffffff);
        winGlassCol.add(sh.sx, sashCenterY, sh.sz, 0, Math.PI * 0.5, 0, sashW - 0.10, sashH - 0.08, 1.0, 0xffffff);
      });

      // =======================================================================
      // 右壁 (x = +2.45m): 教室引き戸アルコーブ・欄間暗室・カラフル掲示板・掃除ロッカー
      // =======================================================================
      // 全スパン共通の右上欄間内窓 (y = 2.74..3.26m) ＋ 奥の暗い教室バックパネル (x = +2.74m)
      classWoodCol.add(halfW + 0.04, 2.74, bayZ, 0, 0, 0, 0.13, 0.085, baySpacing - 0.20, 0xffffff);
      classWoodCol.add(halfW + 0.04, 3.24, bayZ, 0, 0, 0, 0.13, 0.070, baySpacing - 0.20, 0xffffff);
      [-1.22, 0.0, 1.22].forEach(function (offZ) {
        classWoodCol.add(halfW + 0.04, 2.99, bayZ + offZ, 0, 0, 0, 0.07, 0.44, 0.065, 0xffffff);
      });
      transomGlassCol.add(halfW + 0.05, 2.99, bayZ, 0, -Math.PI * 0.5, 0, baySpacing - 0.26, 0.46, 1.0, 0xffffff);

      var bayRole = 'PLAIN';
      if (!nearGate) {
        var mod = validBayCounter % 4;
        if (mod === 1) bayRole = 'CLASSROOM_DOOR';
        else if (mod === 0 || (mod === 2 && (validBayCounter % 8 === 2))) bayRole = 'BULLETIN_BOARD';
        else bayRole = 'LOCKER_NICHE';
        validBayCounter++;
      }

      if (bayRole === 'CLASSROOM_DOOR') {
        // --- 教室出入口アルコーブ (0.14m外側 x = +2.59m へ彫り込み + 引き戸2枚 + 暗い教室奥面) ---
        var doorSpan = 1.88; // 0.94m x 2枚
        var sideWingLen = (baySpacing - 0.22 - doorSpan) * 0.5; // 約0.95m

        // ドア両脇の袖腰壁と袖漆喰壁
        [-1, 1].forEach(function (sDir) {
          var wingZ = bayZ + sDir * (doorSpan * 0.5 + sideWingLen * 0.5);
          wainscotCol.add(halfW + 0.07, 0.525, wingZ, 0, 0, 0, 1.0, 1.0, sideWingLen / (baySpacing - 0.18), wShade * 0.95, wShade * 0.94, wShade * 0.92);
          wainscotCol.add(halfW - 0.02, 0.065, wingZ, 0, 0, 0, 0.22, 0.124, sideWingLen / (baySpacing - 0.18), wShade * 0.78, wShade * 0.76, wShade * 0.73);
          wainscotCol.add(halfW + 0.04, 1.075, wingZ, 0, 0, 0, 1.25, 0.052, sideWingLen / (baySpacing - 0.18), wShade, wShade * 0.98, wShade * 0.95);
          plasterBoxes.push({
            x: halfW + 0.11,
            y: 1.08 + (2.74 - 1.08) * 0.5,
            z: wingZ,
            w: 0.20,
            h: 2.74 - 1.08,
            d: sideWingLen
          });
          // アルコーブ彫り込み縦枠
          classWoodCol.add(halfW + 0.09, 1.15, bayZ + sDir * (doorSpan * 0.5 + 0.04), 0, 0, 0, 0.20, 2.30, 0.08, 0xa36b3e);
        });
        // ドア上部の垂れ壁 (y = 2.28..2.74m)
        plasterBoxes.push({
          x: halfW + 0.11,
          y: 2.28 + (2.74 - 2.28) * 0.5,
          z: bayZ,
          w: 0.20,
          h: 2.74 - 2.28,
          d: doorSpan + 0.08
        });
        // ドア鴨居＆敷居
        classWoodCol.add(halfW + 0.10, 2.27, bayZ, 0, 0, 0, 0.22, 0.075, doorSpan + 0.08, 0x9c6438);
        classWoodCol.add(halfW + 0.10, 0.015, bayZ, 0, 0, 0, 0.22, 0.03, doorSpan + 0.08, 0x8a5630);

        // 木製教室引き戸2枚 (x = +2.58m / +2.61m, モールすりガラス採光窓 + 真鍮引手)
        [-1, 1].forEach(function (leafDir, lIdx) {
          var lz = bayZ + leafDir * 0.455;
          var lx = halfW + 0.13 + lIdx * 0.03;
          // 下部腰板 + 左右縦框 + 上框
          classWoodCol.add(lx, 0.56, lz, 0, 0, 0, 0.042, 1.08, 0.92, 0xc28652);
          classWoodCol.add(lx, 2.16, lz, 0, 0, 0, 0.042, 0.18, 0.92, 0xc28652);
          classWoodCol.add(lx, 1.60, lz - 0.41, 0, 0, 0, 0.044, 1.02, 0.10, 0xb87d4b);
          classWoodCol.add(lx, 1.60, lz + 0.41, 0, 0, 0, 0.044, 1.02, 0.10, 0xb87d4b);
          classWoodCol.add(lx, 1.60, lz, 0, 0, 0, 0.036, 1.02, 0.04, 0xb87d4b);
          // 教室ドア窓のモールすりガラス
          transomGlassCol.add(lx, 1.60, lz, 0, -Math.PI * 0.5, 0, 0.74, 0.96, 1.0, 0xffffff);
          // 真鍮の掘り込み引手
          brassArmCol.add(lx - 0.025, 1.02, lz + leafDir * 0.30, 0, 0, Math.PI * 0.5, 0.24, 0.16, 0.24, 0xf2c258);
        });

        // 教室ドアと欄間のすぐ奥 (x = +2.76m) を覆う濃暗色バックパネル (#1a1513)
        darkRoomCol.add(halfW + 0.31, 1.64, bayZ, 0, -Math.PI * 0.5, 0, baySpacing - 0.16, 3.26, 1.0, 0xffffff);
      } else {
        // 通常右壁スパン: 腰壁 + 巾木 + 笠木 + 中段漆喰壁 + 欄間奥の暗室パネル
        wainscotCol.add(halfW + 0.07, 0.525, bayZ, 0, 0, 0, 1.0, 1.0, 1.0, wShade * 0.95, wShade * 0.94, wShade * 0.92);
        wainscotCol.add(halfW - 0.02, 0.065, bayZ, 0, 0, 0, 0.22, 0.124, 1.0, wShade * 0.78, wShade * 0.76, wShade * 0.73);
        wainscotCol.add(halfW + 0.04, 1.075, bayZ, 0, 0, 0, 1.25, 0.052, 1.02, wShade, wShade * 0.98, wShade * 0.95);

        plasterBoxes.push({
          x: halfW + 0.11,
          y: 1.08 + (2.74 - 1.08) * 0.5,
          z: bayZ,
          w: 0.20,
          h: 2.74 - 1.08,
          d: baySpacing
        });
        darkRoomCol.add(halfW + 0.28, 2.99, bayZ, 0, -Math.PI * 0.5, 0, baySpacing - 0.16, 0.54, 1.0, 0xffffff);

        if (bayRole === 'BULLETIN_BOARD') {
          // --- 面取り木枠掲示板 (幅1.62m × 高さ0.98m, x = +2.415m) ＆ カラフルな図画工作シート7枚 (無文字) ---
          var bx = halfW - 0.02; // +2.43m (内面 +2.395m >= 2.37m 厳守)
          var by = 1.74;
          // 外周木枠4辺
          classWoodCol.add(bx, by + 0.465, bayZ, 0, 0, 0, 0.055, 0.055, 1.64, 0x9e6538);
          classWoodCol.add(bx, by - 0.465, bayZ, 0, 0, 0, 0.055, 0.055, 1.64, 0x9e6538);
          classWoodCol.add(bx, by, bayZ - 0.795, 0, 0, 0, 0.055, 0.98, 0.055, 0x9e6538);
          classWoodCol.add(bx, by, bayZ + 0.795, 0, 0, 0, 0.055, 0.98, 0.055, 0x9e6538);
          // コルク面
          corkCol.add(bx - 0.012, by, bayZ, 0, -Math.PI * 0.5, 0, 1.54, 0.88, 1.0, 0xffffff);

          // 7枚の図画工作シート (台紙 + 色面モチーフを重ねて文字・記号ゼロで絵画らしさを表現)
          var sheetSlots = [
            { dz: -0.54, dy: 0.17, w: 0.25, h: 0.33, tilt: 0.035 },
            { dz: -0.18, dy: 0.19, w: 0.33, h: 0.24, tilt: -0.028 },
            { dz: 0.20,  dy: 0.16, w: 0.25, h: 0.33, tilt: 0.022 },
            { dz: 0.55,  dy: 0.18, w: 0.28, h: 0.28, tilt: -0.042 },
            { dz: -0.44, dy: -0.20, w: 0.32, h: 0.23, tilt: -0.030 },
            { dz: -0.02, dy: -0.19, w: 0.26, h: 0.31, tilt: 0.040 },
            { dz: 0.42,  dy: -0.20, w: 0.33, h: 0.24, tilt: -0.022 }
          ];
          for (var ps = 0; ps < sheetSlots.length; ps++) {
            var sl = sheetSlots[ps];
            var seedP = bIdx * 13 + ps * 7;
            var backHex = paperBackingPalette[seedP % paperBackingPalette.length];
            var artHex = paperArtworkPalette[(seedP * 3 + 1) % paperArtworkPalette.length];
            var sx = bx - 0.020 - (ps % 3) * 0.003;

            // 台紙画用紙
            posterCol.add(sx, by + sl.dy, bayZ + sl.dz, sl.tilt, -Math.PI * 0.5, 0, sl.w, sl.h, 1.0, backHex);
            // 台紙上の絵画カラーブロック (文字・記号ゼロの抽象風景・色面ブロック)
            posterCol.add(sx - 0.003, by + sl.dy + 0.01, bayZ + sl.dz, sl.tilt, -Math.PI * 0.5, 0, sl.w * 0.72, sl.h * 0.64, 1.0, artHex);
            // 上部の小さな真鍮丸ピン頭
            brassArmCol.add(sx - 0.006, by + sl.dy + sl.h * 0.42, bayZ + sl.dz, 0, 0, Math.PI * 0.5, 0.09, 0.07, 0.09, 0xffe07d);
          }
        } else if (bayRole === 'LOCKER_NICHE') {
          // --- 掃除用具ロッカー(縦長 0.85x1.85m) または 低い備品棚(1.15x1.02m)＋観葉植物鉢 ---
          // 廊下有効幅を邪魔しないよう壁ニッチへ埋め込み (前面 x = +2.385m >= +2.37m 厳守！)
          if ((bIdx % 2) === 0) {
            // 縦長木製掃除ロッカー
            classWoodCol.add(halfW + 0.07, 0.93, bayZ - 0.45, 0, 0, 0, 0.26, 1.85, 0.86, 0xa86f40);
            // 扉の召し合わせ細框＆真鍮取っ手
            classWoodCol.add(halfW - 0.062, 0.93, bayZ - 0.45, 0, 0, 0, 0.015, 1.76, 0.03, 0x7c4e29);
            brassArmCol.add(halfW - 0.07, 0.98, bayZ - 0.39, 0, 0, Math.PI * 0.5, 0.14, 0.12, 0.14, 0xf2c258);
            rectAOCol.add(halfW - 0.02, 0.009, bayZ - 0.45, -Math.PI * 0.5, 0, 0, 0.42, 1.05, 1.0, 0xffffff);
          } else {
            // 腰高備品棚 ＋ 素焼き鉢の観葉植物 (広葉/垂れ葉シダ)
            classWoodCol.add(halfW + 0.06, 0.51, bayZ + 0.35, 0, 0, 0, 0.26, 1.02, 1.16, 0xb27746);
            classWoodCol.add(halfW + 0.05, 1.03, bayZ + 0.35, 0, 0, 0, 0.28, 0.04, 1.22, 0x945e34);
            rectAOCol.add(halfW - 0.02, 0.009, bayZ + 0.35, -Math.PI * 0.5, 0, 0, 0.44, 1.35, 1.0, 0xffffff);
            potCol.add(halfW - 0.01, 1.18, bayZ + 0.35, 0, bIdx * 0.7, 0, 0.72, 0.76, 0.72, 0xcf764e);
            indoorPlantSpots.push({ x: halfW - 0.01, y: 1.36, z: bayZ + 0.35, isFern: (bIdx % 3 === 0) });
          }
        }
      }
    }

    // 漆喰壁マージメッシュ生成 (1ドローコール・完全遮光)
    var mergedPlasterGeo = buildMergedWorldUVBoxes(plasterBoxes, 9.5, 3.2);
    var mergedPlasterMesh = new THREE.Mesh(mergedPlasterGeo, mats.plasterWall);
    mergedPlasterMesh.castShadow = true;
    mergedPlasterMesh.receiveShadow = true;
    worldGroup.add(mergedPlasterMesh);

    // =========================================================================
    // 右壁ブラケット照明 (33基: 真鍮アーム＋乳白ガラス発光球＋壁面光だまり) ＆ 天井ペンダント灯 (17基)
    // =========================================================================
    var sconceZList = [];
    var sconceCount = 33;
    for (var sc = 0; sc < sconceCount; sc++) {
      var sz = startZ - 2.0 - sc * (baySpacing * 2.0);
      // 門のすぐ近くなら少しずらして欄間との重なりを回避
      for (var giCheck = 0; giCheck < simState.gates.length; giCheck++) {
        if (Math.abs(sz - simState.gates[giCheck].z) < 1.15) {
          sz += 1.25;
          break;
        }
      }
      if (sz < endZ + 3.0) continue;
      sconceZList.push(sz);

      // 壁面真鍮フランジ台座 + 曲線グースネックアーム + 真鍮ソケット傘 + 直径0.22m乳白ガラス球 (x = +2.36m, y = 2.82m)
      brassArmCol.add(halfW + 0.01, 2.74, sz, 0, 0, Math.PI * 0.5, 0.72, 0.25, 0.72, 0xe8b84e);
      brassRodCol.addSpan(halfW + 0.01, 2.74, sz, halfW - 0.09, 2.94, sz, 0.28, 1.0, 0xe8b84e);
      brassRodCol.addSpan(halfW - 0.09, 2.94, sz, halfW - 0.09, 2.89, sz, 0.34, 1.0, 0xe8b84e);
      brassArmCol.add(halfW - 0.09, 2.91, sz, 0, 0, 0, 0.85, 0.55, 0.85, 0xf0c258);
      milkGlobeCol.add(halfW - 0.09, 2.80, sz, 0, 0, 0, 1.0, 1.04, 1.0, 0xffffff);

      // 背面壁 (x = +2.435m, y = 2.78m) に浮かぶ 1.45m × 1.45m 暖色光だまり
      lampWashCol.add(halfW - 0.012, 2.78, sz, 0, -Math.PI * 0.5, 0, 1.48, 1.48, 1.0, 0xffffff);
    }

    // 廊下中央天井のレトロ乳白ガラス校舎ペンダント灯 (17基: x = 0, y = 3.68m, 16m間隔)
    for (var pl = 0; pl < 17; pl++) {
      var plz = startZ - 4.0 - pl * 16.0;
      if (plz < simState.endStageZ + 3.5) continue;
      brassRodCol.addSpan(0, wallH, plz, 0, 3.76, plz, 0.26, 1.0, 0xd8a842);
      brassArmCol.add(0, 3.78, plz, 0, 0, 0, 1.45, 0.65, 1.45, 0xe8b84e);
      milkGlobeCol.add(0, 3.66, plz, 0, 0, 0, 1.55, 0.92, 1.55, 0xffffff);
    }

    // =========================================================================
    // 廊下突き当たり奥 (endStageZ 後方): 白抜けを解消する大講堂入口の濃色木組み妻壁アルコーブ
    // =========================================================================
    var termGroup = new THREE.Group();
    termGroup.position.set(0, 0, simState.endStageZ - 3.3);
    worldGroup.add(termGroup);

    // 濃胡桃・深杉色の重厚な木組み妻壁バックパネル
    var termBackPanel = new THREE.Mesh(
      actorsMod.createRoundedPanelGeometry(halfW * 2.25, wallH + 0.2, 0.28, 0.05, 0.02),
      mats.cedarDoorClosedWood
    );
    termBackPanel.position.set(0, wallH * 0.5, -0.55);
    termBackPanel.receiveShadow = true;
    termGroup.add(termBackPanel);

    // 太い化粧付け柱4本 + 頭上のアーチ化粧梁 + 大講堂正面鏡板扉
    [-2.18, -1.12, 1.12, 2.18].forEach(function (px) {
      var pilaster = new THREE.Mesh(
        actorsMod.createRoundedPanelGeometry(0.30, wallH, 0.34, 0.04, 0.015),
        mats.cedarDoorClosedWood
      );
      pilaster.position.set(px, wallH * 0.5, -0.32);
      pilaster.castShadow = true;
      pilaster.receiveShadow = true;
      termGroup.add(pilaster);
    });

    var archBeam = new THREE.Mesh(
      actorsMod.createRoundedPanelGeometry(halfW * 2.1, 0.36, 0.38, 0.06, 0.02),
      mats.cedarDoorClosedWood
    );
    archBeam.position.set(0, 2.86, -0.28);
    archBeam.castShadow = true;
    termGroup.add(archBeam);

    // 高窓の採光ステンド調モールすりガラス3連 (y = 3.45m) + 金色装飾フレーム
    [-1.58, 0.0, 1.58].forEach(function (wx) {
      var highGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.72), mats.doorFrostedGlass);
      highGlass.position.set(wx, 3.48, -0.38);
      termGroup.add(highGlass);

      var goldTrim = new THREE.Mesh(
        actorsMod.createRoundedPanelGeometry(0.98, 0.06, 0.06, 0.015, 0.006),
        mats.goldenCreditMetal
      );
      goldTrim.position.set(wx, 3.10, -0.36);
      termGroup.add(goldTrim);
    });

    // =========================================================================
    // C. 窓外の「学校らしい校庭」（4層地面・3樹種38本・遊具4種）と多層遠景（北校舎・体育館・緑丘陵）
    // =========================================================================
    // 1. 犬走り・石畳側溝帯 (x = -2.50..-4.35m, y = -0.24m) + 校舎コンクリート基礎立ち上がり
    var apronGeo = new THREE.BoxGeometry(2.05, 0.32, totalLen + 24.0);
    var apronMesh = new THREE.Mesh(apronGeo, mats.courtyardStone);
    apronMesh.position.set(-3.42, -0.38, centerZ);
    apronMesh.receiveShadow = true;
    worldGroup.add(apronMesh);

    // 2. 赤レンガ縁の花壇18区画 (x = -4.40..-6.45m, y = -0.14m)
    var brickCol = createInstanceCollector();
    var foliageSculptACol = createInstanceCollector(); // ケヤキ・広葉樹種A
    var foliageSculptBCol = createInstanceCollector(); // サクラ・クスノキ・生垣・花房
    var foliageConiferCol = createInstanceCollector(); // メタセコイア円錐ティア
    var barkTrunkCol = createInstanceCollector();      // 根張り主幹
    var barkBranchCol = createInstanceCollector();     // Y字枝・ブランコ座板

    var flowerPalette = [0xe44d42, 0xf5c842, 0xfff4de, 0xeb7898];
    for (var fb = 0; fb < 18; fb++) {
      var fbz = startZ - 5.0 - fb * 14.5;
      var fbw = 1.85;
      var fbd = 9.6;
      var fbx = -5.38;
      // レンガ枠 (高さ0.26m) + 接地AO
      brickCol.add(fbx, -0.15, fbz, 0, 0, 0, fbw, 0.28, fbd, 0xffffff);
      rectAOCol.add(fbx, -0.265, fbz, -Math.PI * 0.5, 0, 0, fbw + 0.55, fbd + 0.65, 1.0, 0xffffff);

      // 花壇内の低木生垣4株 ＋ 赤・黄・白の小さな花房クラスター
      for (var sh = 0; sh < 4; sh++) {
        var shz = fbz - 3.3 + sh * 2.2;
        foliageSculptBCol.add(
          fbx + ((sh % 2) - 0.5) * 0.28,
          0.16,
          shz,
          0, fb + sh, 0,
          0.62, 0.42, 0.86,
          (sh % 2 === 0) ? 0x3b8a3e : 0x52a344
        );
        var flCol = flowerPalette[(fb + sh) % flowerPalette.length];
        foliageSculptBCol.add(
          fbx + 0.22,
          0.34,
          shz + 0.25,
          0.2, sh * 1.3, 0,
          0.22, 0.16, 0.22,
          flCol
        );
      }
    }

    // 廊下内の観葉植物鉢の葉を追加
    for (var ip = 0; ip < indoorPlantSpots.length; ip++) {
      var sp = indoorPlantSpots[ip];
      var leafCount = sp.isFern ? 5 : 4;
      for (var lf = 0; lf < leafCount; lf++) {
        var lAng = (lf / leafCount) * Math.PI * 2.0 + ip;
        var radOff = sp.isFern ? 0.11 : 0.07;
        foliageSculptBCol.add(
          sp.x + Math.cos(lAng) * radOff,
          sp.y + (sp.isFern ? -0.02 : 0.04 + (lf % 2) * 0.05),
          sp.z + Math.sin(lAng) * radOff,
          sp.isFern ? 0.45 : 0.2,
          lAng,
          0.2,
          sp.isFern ? 0.19 : 0.16,
          sp.isFern ? 0.09 : 0.14,
          0.13,
          sp.isFern ? 0x5cb84d : 0x3c8f42
        );
      }
    }

    // 3. 真砂土の校庭グラウンド微地形 (x = -6.20..-46.6m, 緩やかな土盛り＋踏み固めトラック土色帯)
    var yardW = 40.6;
    var yardL = totalLen + 84.0;
    var sandGeo = new THREE.PlaneGeometry(yardW, yardL, 28, 96);
    sandGeo.rotateX(-Math.PI * 0.5);
    var sPos = sandGeo.attributes.position;
    var sCols = new Float32Array(sPos.count * 3);

    for (var vi = 0; vi < sPos.count; vi++) {
      var lx = sPos.getX(vi);
      var lz = sPos.getZ(vi);
      var wx = lx - 26.4; // ワールドX: -6.1 .. -46.7
      var wz = lz + centerZ;

      // 木立周辺や外周縁の緩やかな自然起伏 (+0.06..+0.30m)
      var mound = Math.sin(wx * 0.16) * Math.cos(wz * 0.055) * 0.10 +
        (wx < -34.0 ? ((-34.0 - wx) / 12.7) * 0.22 : 0.0) +
        (wx > -9.0 ? ((wx + 9.0) / 3.0) * 0.07 : 0.0);
      sPos.setY(vi, mound);

      // 中央寄りの踏み固められたトラック周回土帯（白線や文字・数字は一切描かず土の明度差で表現）
      var trackDist = Math.abs(wx - (-24.5));
      var inTrackLane = (trackDist > 4.2 && trackDist < 9.4);
      var cloverEdge = (wx < -41.0 || wx > -7.4);

      if (inTrackLane) {
        sCols[vi * 3] = 0.87;
        sCols[vi * 3 + 1] = 0.82;
        sCols[vi * 3 + 2] = 0.76;
      } else if (cloverEdge) {
        sCols[vi * 3] = 0.90;
        sCols[vi * 3 + 1] = 0.95;
        sCols[vi * 3 + 2] = 0.84;
      } else {
        sCols[vi * 3] = 1.0;
        sCols[vi * 3 + 1] = 0.98;
        sCols[vi * 3 + 2] = 0.95;
      }
    }
    sandGeo.setAttribute('color', new THREE.BufferAttribute(sCols, 3));
    sandGeo.computeVertexNormals();
    var sandGroundMesh = new THREE.Mesh(sandGeo, mats.schoolyardSandGround);
    sandGroundMesh.position.set(-26.4, -0.28, centerZ);
    sandGroundMesh.receiveShadow = true;
    worldGroup.add(sandGroundMesh);

    // 校庭外周奥のクローバー草地帯 (x = -45.5..-78.0m)
    var outerTurfGeo = new THREE.PlaneGeometry(36.0, yardL + 40.0);
    outerTurfGeo.rotateX(-Math.PI * 0.5);
    var outerTurfMesh = new THREE.Mesh(outerTurfGeo, mats.courtyardTurf);
    outerTurfMesh.position.set(-62.5, -0.18, centerZ);
    outerTurfMesh.receiveShadow = true;
    worldGroup.add(outerTurfMesh);

    // =========================================================================
    // 4. 素の球を全廃した3樹種・計38本の校庭樹木 ＋ 根元接触影 (2.8〜4.4m)
    // =========================================================================
    var leafPaletteBroad = [0x3d8c40, 0x58a844, 0x72b548, 0x2f6e36, 0x88ab3e, 0x4b9942];

    // 樹種A: 大ケヤキ風広葉高木 (14本、樹高 3.8〜5.5m、根張り幹＋3本Y字斜め枝＋傘状葉塊7個)
    for (var ta = 0; ta < 14; ta++) {
      var taz = startZ - 3.0 - ta * 19.2;
      var tax = (ta % 2 === 0) ? (-17.5 - (ta % 3) * 3.2) : (-8.2 - (ta % 2) * 1.4);
      // 遊具ゾーンと重ならないよう微調整
      if (Math.abs(taz - (-17.5)) < 5.0) tax = -19.5;
      if (Math.abs(taz - (-31.5)) < 5.5) tax = -22.5;
      if (Math.abs(taz - (-47.5)) < 5.5) tax = -21.0;

      var tah = 3.9 + (ta % 4) * 0.52;
      var trunkH = tah * 0.46;
      barkTrunkCol.add(tax, -0.26, taz, 0, ta * 1.1, 0, 1.18, trunkH / 2.0, 1.18, 0x8d7662);
      radialAOCol.add(tax, -0.24, taz, -Math.PI * 0.5, 0, 0, 4.2, 4.2, 1.0, 0xffffff);

      var forkY = -0.26 + trunkH * 0.86;
      for (var br = 0; br < 3; br++) {
        var bAng = (br / 3.0) * Math.PI * 2.0 + ta * 0.65;
        var spread = 1.15 + (br % 2) * 0.30;
        var tipX = tax + Math.cos(bAng) * spread;
        var tipY = forkY + tah * 0.34;
        var tipZ = taz + Math.sin(bAng) * spread;
        barkBranchCol.addSpan(tax, forkY, taz, tipX, tipY, tipZ, 0.72, 1.0, 0x846e5a);

        // 枝先の傘状葉塊2個ずつ
        foliageSculptACol.add(
          tipX, tipY + 0.25, tipZ,
          0.12, bAng + ta, 0.08,
          1.38, 0.88, 1.32,
          leafPaletteBroad[(ta + br) % leafPaletteBroad.length]
        );
        foliageSculptBCol.add(
          tipX + Math.cos(bAng + 0.7) * 0.55,
          tipY - 0.12,
          tipZ + Math.sin(bAng + 0.7) * 0.55,
          -0.1, bAng * 1.7, 0.1,
          1.05, 0.74, 1.02,
          leafPaletteBroad[(ta + br + 2) % leafPaletteBroad.length]
        );
      }
      // 樹冠頂部のメインキャノピー
      foliageSculptACol.add(
        tax, -0.26 + tah * 0.90, taz,
        0, ta * 0.9, 0,
        1.65, 0.96, 1.58,
        leafPaletteBroad[(ta + 1) % leafPaletteBroad.length]
      );
    }

    // 樹種B: サクラ・クスノキ風中木 (14本、樹高 2.8〜4.2m、湾曲幹＋小枝2本＋非対称中層葉塊5個)
    for (var tb = 0; tb < 14; tb++) {
      var tbz = startZ - 11.5 - tb * 18.8;
      var tbx = (tb % 3 === 0) ? -7.2 : (-26.0 - (tb % 3) * 3.4);
      var tbh = 2.85 + (tb % 4) * 0.44;
      var bTrunkH = tbh * 0.48;

      barkTrunkCol.add(tbx, -0.26, tbz, 0.04, tb * 1.4, -0.05, 0.88, bTrunkH / 2.0, 0.88, 0x7c6654);
      radialAOCol.add(tbx, -0.24, tbz, -Math.PI * 0.5, 0, 0, 3.1, 3.1, 1.0, 0xffffff);

      var bForkY = -0.26 + bTrunkH * 0.85;
      for (var sb = 0; sb < 2; sb++) {
        var sAng = sb * Math.PI + tb * 0.85;
        var sxTip = tbx + Math.cos(sAng) * 0.85;
        var syTip = bForkY + tbh * 0.28;
        var szTip = tbz + Math.sin(sAng) * 0.85;
        barkBranchCol.addSpan(tbx, bForkY, tbz, sxTip, syTip, szTip, 0.55, 1.0, 0x7c6654);
      }

      var bOffsets = [
        [0.0, tbh * 0.86, 0.0, 1.25, 0.88, 1.20],
        [-0.78, tbh * 0.68, 0.48, 0.96, 0.75, 0.92],
        [0.82, tbh * 0.72, -0.44, 1.02, 0.78, 0.96],
        [0.32, tbh * 0.64, 0.76, 0.86, 0.70, 0.88],
        [-0.42, tbh * 0.76, -0.68, 0.90, 0.72, 0.86]
      ];
      for (var cl = 0; cl < 5; cl++) {
        var bo = bOffsets[cl];
        var colUse = (cl % 2 === 0) ? foliageSculptBCol : foliageSculptACol;
        colUse.add(
          tbx + bo[0], -0.26 + bo[1], tbz + bo[2],
          0.08 * cl, tb + cl * 1.2, -0.06,
          bo[3], bo[4], bo[5],
          leafPaletteBroad[(tb + cl) % leafPaletteBroad.length]
        );
      }
    }

    // 樹種C: 針葉・メタセコイア風円錐高木 (10本、樹高 4.6〜6.5m、校庭奥寄り4段波打ち円錐ティア)
    var coniferPalette = [0x2d6e38, 0x3b8040, 0x4b9444, 0x265c30];
    for (var tc = 0; tc < 10; tc++) {
      var tcz = startZ - 8.0 - tc * 26.2;
      var tcx = -31.5 - (tc % 3) * 2.2;
      var tch = 4.7 + (tc % 4) * 0.58;

      barkTrunkCol.add(tcx, -0.26, tcz, 0, tc * 0.8, 0, 0.96, (tch * 0.72) / 2.0, 0.96, 0x705644);
      radialAOCol.add(tcx, -0.22, tcz, -Math.PI * 0.5, 0, 0, 3.6, 3.6, 1.0, 0xffffff);

      for (var tier = 0; tier < 4; tier++) {
        var tierRatio = tier / 3.0;
        var tierY = -0.26 + tch * (0.34 + tierRatio * 0.54);
        var tierScale = (1.52 - tierRatio * 0.76) * (tch / 5.2);
        foliageConiferCol.add(
          tcx, tierY, tcz,
          0, tc * 1.3 + tier * 0.8, 0,
          tierScale, tierScale * 0.88, tierScale,
          coniferPalette[(tc + tier) % coniferPalette.length]
        );
      }
    }

    // =========================================================================
    // 5. 学校らしい校庭遊具4種 (3連鉄棒・ジャングルジム・曲線滑り台・2連ブランコ＆タイヤ跳び列)
    // =========================================================================
    var metalPipeCol = createInstanceCollector(); // mats.playsetMetalInstanced (汎用丸鋼管)
    var slideBedCol = createInstanceCollector();  // mats.playsetMetalInstanced (S字シュート銀色滑走面)
    var slideRailCol = createInstanceCollector(); // mats.playsetMetalInstanced (S字シュート色付きサイドガード)
    var tireCol = createInstanceCollector();      // mats.playsetTireInstanced
    var baseY = -0.26;

    // 遊具1: 3連鉄棒 (3セット: z = -4, -68, -156, x = -9.5m — 開始直後の左窓すぐ外に見える！)
    var hBarZs = [-17.5, -76.0, -158.0];
    var barHeights = [0.95, 1.18, 1.42];
    for (var hb = 0; hb < hBarZs.length; hb++) {
      var hbz = hBarZs[hb];
      var hbx = -8.2;
      for (var pIdx = 0; pIdx < 4; pIdx++) {
        var postZ = hbz - 2.1 + pIdx * 1.4;
        var postTop = (pIdx === 0) ? barHeights[0] : ((pIdx === 3) ? barHeights[2] : Math.max(barHeights[Math.min(2, pIdx)], barHeights[pIdx - 1]));
        metalPipeCol.addSpan(hbx, baseY, postZ, hbx, baseY + postTop + 0.06, postZ, 0.42, 1.0, (pIdx % 2 === 0) ? 0x2b7ec9 : 0x4aa8e0);
        radialAOCol.add(hbx, baseY + 0.02, postZ, -Math.PI * 0.5, 0, 0, 1.05, 1.45, 1.0, 0xffffff);
      }
      for (var bSpan = 0; bSpan < 3; bSpan++) {
        var bz1 = hbz - 2.1 + bSpan * 1.4;
        var bz2 = bz1 + 1.4;
        var bh = baseY + barHeights[bSpan];
        metalPipeCol.addSpan(hbx, bh, bz1, hbx, bh, bz2, 0.24, 1.0, 0xe8eef5);
      }
    }

    // 遊具2: カラフル鋼管ジャングルジム (2基: z = -18, -128, x = -13.5m — 4x4x3 立体格子、開始画面からも遠望！)
    var jgZs = [-31.5, -128.0];
    var jgColors = [0xd93b32, 0x2b76c9, 0xf0b828, 0x48a84c];
    for (var jg = 0; jg < jgZs.length; jg++) {
      var jgz = jgZs[jg];
      var jgx = -11.8;
      var stepW = 0.90; // 3スパン = 2.70m
      var stepH = 0.80; // 3段 = 2.40m

      rectAOCol.add(jgx, baseY + 0.02, jgz, -Math.PI * 0.5, 0, 0, 3.6, 3.6, 1.0, 0xffffff);

      // 縦支柱 4x4 = 16本
      for (var ix = 0; ix < 4; ix++) {
        for (var iz = 0; iz < 4; iz++) {
          var vx = jgx - 1.35 + ix * stepW;
          var vz = jgz - 1.35 + iz * stepW;
          var colPipe = jgColors[(ix + iz) % 4];
          metalPipeCol.addSpan(vx, baseY, vz, vx, baseY + 2.42, vz, 0.34, 1.0, colPipe);
        }
      }
      // 各段(y = 0.8, 1.6, 2.4m)のX方向・Z方向水平パイプ
      for (var lv = 1; lv <= 3; lv++) {
        var ly = baseY + lv * stepH;
        var lvCol = jgColors[(lv + jg) % 4];
        for (var row = 0; row < 4; row++) {
          var rz = jgz - 1.35 + row * stepW;
          metalPipeCol.addSpan(jgx - 1.35, ly, rz, jgx + 1.35, ly, rz, 0.30, 1.0, lvCol);
          var rx = jgx - 1.35 + row * stepW;
          metalPipeCol.addSpan(rx, ly, jgz - 1.35, rx, ly, jgz + 1.35, 0.30, 1.0, jgColors[(lv + row) % 4]);
        }
      }
    }

    // 遊具3: 曲線滑り台 (2基: z = -36, -172, x = -12.0m — 階段8段＋アーチ手すり＋踊り場＋S字シュート)
    var slideZs = [-47.5, -172.0];
    for (var sl = 0; sl < slideZs.length; sl++) {
      var slz = slideZs[sl];
      var slx = -11.5;
      var guardColor = (sl === 0) ? 0xf2b624 : 0xd93b32;

      rectAOCol.add(slx, baseY + 0.02, slz, -Math.PI * 0.5, 0, 0, 2.1, 4.8, 1.0, 0xffffff);

      // 踊り場支柱4本 + 階段斜めフレーム2本 + ステップ8段 + アーチ手すり
      [-0.36, 0.36].forEach(function (ox) {
        metalPipeCol.addSpan(slx + ox, baseY, slz - 1.25, slx + ox, baseY + 1.85, slz - 1.25, 0.38, 1.0, 0x2d7bc4);
        metalPipeCol.addSpan(slx + ox, baseY, slz - 2.35, slx + ox, baseY + 1.85, slz - 1.45, 0.36, 1.0, 0x2d7bc4);
        // 階段手すり＆踊り場安全アーチ
        metalPipeCol.addSpan(slx + ox, baseY + 0.55, slz - 2.35, slx + ox, baseY + 2.38, slz - 1.45, 0.26, 1.0, guardColor);
        metalPipeCol.addSpan(slx + ox, baseY + 1.85, slz - 1.45, slx + ox, baseY + 2.42, slz - 1.45, 0.28, 1.0, guardColor);
        metalPipeCol.addSpan(slx + ox, baseY + 2.42, slz - 1.45, slx + ox, baseY + 2.42, slz - 1.05, 0.28, 1.0, guardColor);
        metalPipeCol.addSpan(slx + ox, baseY + 2.42, slz - 1.05, slx + ox, baseY + 1.85, slz - 1.05, 0.28, 1.0, guardColor);
        // シュート先端サポート脚
        metalPipeCol.addSpan(slx + ox * 0.85, baseY, slz + 1.55, slx + ox * 0.85, baseY + 0.35, slz + 1.55, 0.32, 1.0, 0x2d7bc4);
      });
      for (var stp = 0; stp < 8; stp++) {
        var frac = (stp + 1) / 8.5;
        var stpY = baseY + frac * 1.82;
        var stpZ = (slz - 2.35) + frac * 0.92;
        metalPipeCol.addSpan(slx - 0.35, stpY, stpZ, slx + 0.35, stpY, stpZ, 0.28, 1.0, 0xdce4ee);
      }

      // S字カーブシュート本体 (銀色滑走面 + 左右サイドガード)
      slideBedCol.add(slx, baseY, slz, 0, 0, 0, 1, 1, 1, 0xe4ebf2);
      slideRailCol.add(slx - 0.32, baseY + 0.06, slz, 0, 0, 0, 1, 1, 1, guardColor);
      slideRailCol.add(slx + 0.32, baseY + 0.06, slz, 0, 0, 0, 1, 1, 1, guardColor);
    }

    // 遊具4: 2連ブランコ＆塗装タイヤ跳び6個列 (2セット: z = -88, -206)
    var swingZs = [-88.0, -206.0];
    var tirePalette = [0xd93b32, 0x2b76c9, 0xf0b828];
    for (var sw = 0; sw < swingZs.length; sw++) {
      var swz = swingZs[sw];
      var swx = -14.8;
      var topY = baseY + 2.55;

      rectAOCol.add(swx, baseY + 0.02, swz, -Math.PI * 0.5, 0, 0, 2.4, 3.8, 1.0, 0xffffff);

      // A字傾斜脚4本 ＋ 上梁
      [-1.55, 1.55].forEach(function (endZ) {
        metalPipeCol.addSpan(swx - 0.92, baseY, swz + endZ, swx, topY, swz + endZ, 0.40, 1.0, 0x48a84c);
        metalPipeCol.addSpan(swx + 0.92, baseY, swz + endZ, swx, topY, swz + endZ, 0.40, 1.0, 0x48a84c);
      });
      metalPipeCol.addSpan(swx, topY, swz - 1.65, swx, topY, swz + 1.65, 0.44, 1.0, 0xf0b828);

      // 吊り鎖4本 ＋ 木製座板2枚
      [-0.58, 0.58].forEach(function (seatZ) {
        metalPipeCol.addSpan(swx, topY, swz + seatZ - 0.22, swx, baseY + 0.54, swz + seatZ - 0.22, 0.13, 1.0, 0xd8e0e8);
        metalPipeCol.addSpan(swx, topY, swz + seatZ + 0.22, swx, baseY + 0.54, swz + seatZ + 0.22, 0.13, 1.0, 0xd8e0e8);
        // 木製座板
        barkBranchCol.add(swx, baseY + 0.53, swz + seatZ, 0, 0, Math.PI * 0.5, 0.72, 0.52, 1.55, 0x9c6e44);
      });

      // 手前側のタイヤ跳び6個列 (x = -10.0m: 地面に半分埋まった赤・青・黄タイヤ)
      for (var tr = 0; tr < 6; tr++) {
        var trz = swz - 2.75 + tr * 1.10;
        tireCol.add(-10.0, baseY + 0.14, trz, 0, Math.PI * 0.5, 0, 1.0, 1.0, 1.0, tirePalette[tr % 3]);
        radialAOCol.add(-10.0, baseY + 0.02, trz, -Math.PI * 0.5, 0, 0, 0.75, 1.15, 1.0, 0xffffff);
      }
    }

    // =========================================================================
    // 6. 遠景の2階建て北校舎棟・切妻屋根の体育館・外周並木・緑丘陵 (無地の虚空ゼロ)
    // =========================================================================
    // 2階建て北校舎棟 (x = -51.5m, 全長142m × 高さ8.6m × 奥行9.0m)
    var northZ = -96.0;
    var northLen = 152.0;
    var northWallMesh = new THREE.Mesh(
      new THREE.BoxGeometry(9.0, 8.6, northLen),
      mats.distantBuildingWall
    );
    northWallMesh.position.set(-43.5, 4.0, northZ);
    northWallMesh.castShadow = true;
    northWallMesh.receiveShadow = true;
    worldGroup.add(northWallMesh);

    // 屋上パラペット笠木 ＋ 1階・2階庇スラブ
    var northParapet = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.45, northLen + 0.6), mats.distantRoofDark);
    northParapet.position.set(-43.5, 8.45, northZ);
    worldGroup.add(northParapet);

    [3.95, 7.65].forEach(function (eaveY) {
      var eave = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.24, northLen + 0.3), mats.distantBuildingWall);
      eave.position.set(-38.6, eaveY, northZ);
      worldGroup.add(eave);
    });

    // 北校舎1階・2階の連窓と暗い窓奥 (22スパン × 2層)
    for (var nb = 0; nb < 22; nb++) {
      var nbz = (northZ + northLen * 0.5 - 3.2) - nb * 6.3;
      [1.95, 5.75].forEach(function (wy) {
        darkRoomCol.add(-38.92, wy, nbz, 0, Math.PI * 0.5, 0, 4.9, 1.85, 1.0, 0xffffff);
        winFrameCol.add(-38.88, wy, nbz, 0, 0, 0, 0.14, 0.12, 5.0, 0xb88655);
        winFrameCol.add(-38.88, wy, nbz - 1.65, 0, 0, 0, 0.14, 1.88, 0.12, 0xb88655);
        winFrameCol.add(-38.88, wy, nbz + 1.65, 0, 0, 0, 0.14, 1.88, 0.12, 0xb88655);
      });
    }

    // 切妻屋根の体育館 (x = -53.5m, z = -196m, 全長46m × 軒高9.2m × 棟高12.4m)
    var gymZ = -196.0;
    var gymLen = 46.0;
    var gymDepth = 13.5;
    var gymWall = new THREE.Mesh(new THREE.BoxGeometry(gymDepth, 9.2, gymLen), mats.distantBuildingWall);
    gymWall.position.set(-45.8, 4.3, gymZ);
    gymWall.receiveShadow = true;
    worldGroup.add(gymWall);

    // 体育館の切妻深緑屋根 (ExtrudeGeometry で正真正銘の立体切妻屋根)
    var gableShape = new THREE.Shape();
    var ghw = (gymDepth + 1.6) * 0.5;
    gableShape.moveTo(-ghw, 0);
    gableShape.lineTo(0, 3.3);
    gableShape.lineTo(ghw, 0);
    gableShape.closePath();
    var gableRoofGeo = new THREE.ExtrudeGeometry(gableShape, {
      depth: gymLen + 1.6,
      bevelEnabled: false
    });
    gableRoofGeo.center();
    var gymRoofMesh = new THREE.Mesh(gableRoofGeo, mats.distantRoofDark);
    gymRoofMesh.position.set(-45.8, 10.5, gymZ);
    worldGroup.add(gymRoofMesh);

    // 体育館の高窓ギャラリー8連
    for (var gw = 0; gw < 8; gw++) {
      var gwz = (gymZ + gymLen * 0.5 - 3.2) - gw * 5.6;
      darkRoomCol.add(-38.98, 6.7, gwz, 0, Math.PI * 0.5, 0, 3.8, 1.7, 1.0, 0xffffff);
      transomGlassCol.add(-38.93, 6.7, gwz, 0, Math.PI * 0.5, 0, 3.8, 1.7, 1.0, 0xffffff);
    }

    // 校舎間・外周奥の遠景並木シルエット (x = -62..-68m)
    for (var dt = 0; dt < 28; dt++) {
      var dtz = startZ + 22.0 - dt * 11.8;
      var dtx = -53.0 - (dt % 3) * 3.0;
      var dScale = 2.6 + (dt % 4) * 0.65;
      foliageSculptACol.add(dtx, dScale * 0.72, dtz, 0, dt * 1.1, 0, dScale * 1.35, dScale, dScale * 1.4, 0x3b6e44);
    }

    // 遠景のなだらかな緑丘陵・山並みメッシュ (x = -86..-118m, 高さ14〜26m: 地平線の虚空を完全封鎖)
    var hillSpanZ = totalLen + 260.0;
    var hillGeo = new THREE.PlaneGeometry(46.0, hillSpanZ, 18, 84);
    hillGeo.rotateX(-Math.PI * 0.5);
    var hPos = hillGeo.attributes.position;
    for (var hi = 0; hi < hPos.count; hi++) {
      var hx = hPos.getX(hi); // -23..+23
      var hz = hPos.getZ(hi);
      // 手前(-68m側, hx=+23)は地面へなだらかに降り、奥(hx=-10..+8)で14〜26mの有機稜線を描く
      var crossEnv = Math.sin(Math.max(0, Math.min(1, (23.0 - hx) / 42.0)) * Math.PI);
      var ridge = 15.5 +
        Math.sin(hz * 0.022 + 0.7) * 5.2 +
        Math.cos(hz * 0.051 - 1.2) * 3.4 +
        Math.sin(hz * 0.11 + hx * 0.08) * 1.8;
      hPos.setY(hi, Math.max(-0.5, crossEnv * ridge - 0.4));
    }
    hillGeo.computeVertexNormals();
    var hillMesh = new THREE.Mesh(hillGeo, mats.distantHillMat);
    hillMesh.position.set(-76.0, 0, centerZ);
    worldGroup.add(hillMesh);

    // =========================================================================
    // 7. 単位の門（全10門）：屋外突き出しを完全解消した「片側2枚連動引き込み戸＋戸袋柱枠」
    // =========================================================================
    var leafBaseW = 1.30; // 内扉・外扉それぞれの基準幅 1.30m
    var doorHeight = 2.74;
    var doorFrameGeo = actorsMod.createRoundedPanelGeometry(leafBaseW, doorHeight, 0.056, 0.032, 0.012);
    var glassPaneGeo = new THREE.PlaneGeometry(leafBaseW * 0.74, 1.08);
    var muntinBarGeo = actorsMod.createRoundedPanelGeometry(leafBaseW * 0.78, 0.045, 0.064, 0.01, 0.004);
    var transomGeo = actorsMod.createRoundedPanelGeometry(halfW * 2.02, 0.90, 0.13, 0.03, 0.014);
    var transomGlassGeo = new THREE.PlaneGeometry(halfW * 1.82, 0.66);
    var thresholdGeo = actorsMod.createRoundedPanelGeometry(halfW * 2.02, 0.26, 0.028, 0.03, 0.008);
    thresholdGeo.rotateX(-Math.PI * 0.5);
    var goldRailGeo = actorsMod.createRoundedPanelGeometry(halfW * 1.94, 0.072, 0.032, 0.015, 0.005);
    goldRailGeo.rotateX(-Math.PI * 0.5);
    var handleGeo = new THREE.TorusGeometry(0.052, 0.013, 10, 18);

    var gateAssemblies = [];

    for (var gi = 0; gi < simState.gates.length; gi++) {
      var gSpec = simState.gates[gi];
      var gGroup = new THREE.Group();
      gGroup.position.set(0, 0, gSpec.z);
      worldGroup.add(gGroup);

      // 廊下両脇の戸袋柱枠 (x = ±2.51m, 幅0.26m => ±2.38..±2.64m: |x|>=2.37外側かつ引き戸を完全収納！)
      beamCol.add(-2.51, 1.96, gSpec.z, 0, 0, 0, 0.26, 3.92, 0.30, 0x804f2d);
      beamCol.add(2.51, 1.96, gSpec.z, 0, 0, 0, 0.26, 3.92, 0.30, 0x804f2d);

      var woodMat = gSpec.isGrandDoor ? mats.cedarDoorClosedWood : mats.cedarDoorWood;

      var gateAO = new THREE.Mesh(
        new THREE.PlaneGeometry(halfW * 2.02, 0.90).rotateX(-Math.PI * 0.5),
        mats.contactShadowRect
      );
      gateAO.position.y = 0.009;
      gGroup.add(gateAO);

      var thresholdMesh = new THREE.Mesh(thresholdGeo, woodMat);
      thresholdMesh.position.y = 0.014;
      thresholdMesh.receiveShadow = true;
      gGroup.add(thresholdMesh);

      var goldInlay = new THREE.Mesh(goldRailGeo, mats.goldenCreditMetal);
      goldInlay.position.y = 0.017;
      gGroup.add(goldInlay);

      var transom = new THREE.Mesh(transomGeo, woodMat);
      transom.position.y = 3.36;
      transom.castShadow = true;
      gGroup.add(transom);

      var tGlassF = new THREE.Mesh(transomGlassGeo, mats.doorFrostedGlass);
      tGlassF.position.set(0, 3.36, 0.070);
      gGroup.add(tGlassF);
      var tGlassB = new THREE.Mesh(transomGlassGeo, mats.doorFrostedGlass);
      tGlassB.position.set(0, 3.36, -0.070);
      tGlassB.rotation.y = Math.PI;
      gGroup.add(tGlassB);

      function makeTelescopingLeaf(side, isInnerLeaf) {
        var leaf = new THREE.Group();
        var panel = new THREE.Mesh(doorFrameGeo, woodMat);
        panel.castShadow = true;
        panel.receiveShadow = true;
        leaf.add(panel);

        var gFront = new THREE.Mesh(glassPaneGeo, mats.doorFrostedGlass);
        gFront.position.set(0, 0.42, 0.032);
        leaf.add(gFront);

        var gBack = new THREE.Mesh(glassPaneGeo, mats.doorFrostedGlass);
        gBack.position.set(0, 0.42, -0.032);
        gBack.rotation.y = Math.PI;
        leaf.add(gBack);

        // ガラス窓の横桟ディテール
        var midBar = new THREE.Mesh(muntinBarGeo, woodMat);
        midBar.position.set(0, 0.42, 0);
        leaf.add(midBar);

        if (isInnerLeaf) {
          var pull = new THREE.Mesh(handleGeo, mats.goldenCreditMetal);
          pull.position.set(-side * (leafBaseW * 0.5 - 0.14), -0.08, 0.038);
          leaf.add(pull);
        }

        leaf.position.y = 1.42;
        leaf.position.z = isInnerLeaf ? 0.033 : -0.032; // Z方向0.065mオフセット
        return leaf;
      }

      var leftInner = makeTelescopingLeaf(-1, true);
      var leftOuter = makeTelescopingLeaf(-1, false);
      var rightInner = makeTelescopingLeaf(1, true);
      var rightOuter = makeTelescopingLeaf(1, false);
      gGroup.add(leftInner, leftOuter, rightInner, rightOuter);

      var floatCredits = [];
      for (var fc = 0; fc < 2; fc++) {
        var cap = actorsMod.createGoldenMortarboardMesh(mats, 1.05);
        cap.position.set((fc === 0 ? -0.26 : 0.26), 0.72, -0.15);
        gGroup.add(cap);
        floatCredits.push(cap);
      }

      gateAssemblies.push({
        group: gGroup,
        leftInner: leftInner,
        leftOuter: leftOuter,
        rightInner: rightInner,
        rightOuter: rightOuter,
        floatCredits: floatCredits,
        leafBaseW: leafBaseW
      });
    }

    // =========================================================================
    // 全 InstancedMesh の確定ビルド (低ドローコール・r128安全)
    // =========================================================================
    var unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    var wainscotPanelGeo = new THREE.BoxGeometry(0.18, 1.05, baySpacing - 0.18); (function(g){ var p=g.attributes.position,n=g.attributes.normal,u=g.attributes.uv; for(var i=0;i<p.count;i++){ var x=p.getX(i),y=p.getY(i),z=p.getZ(i),nx=Math.abs(n.getX(i)),ny=Math.abs(n.getY(i)); if(nx>=ny) u.setXY(i,(z+1.91)/3.82,(y+0.525)/1.05); else u.setXY(i,(z+1.91)/3.82,0.5); } u.needsUpdate=true; })(wainscotPanelGeo);
    var planeGeo = new THREE.PlaneGeometry(1, 1);
    var pipeGeo = actorsMod.createCapsuleLatheGeometry(0.036, 0.036, 1.0, 12);
    var brassCapPts = [
      new THREE.Vector2(0.001, -0.05),
      new THREE.Vector2(0.055, -0.04),
      new THREE.Vector2(0.095, 0.02),
      new THREE.Vector2(0.105, 0.05),
      new THREE.Vector2(0.001, 0.058)
    ];
    var brassCapGeo = new THREE.LatheGeometry(brassCapPts, 16);
    var milkGlobeGeo = new THREE.SphereGeometry(0.11, 18, 14);
    var potPts = [
      new THREE.Vector2(0.001, -0.18),
      new THREE.Vector2(0.14, -0.18),
      new THREE.Vector2(0.19, 0.14),
      new THREE.Vector2(0.21, 0.18),
      new THREE.Vector2(0.001, 0.185)
    ];
    var potGeo = new THREE.LatheGeometry(potPts, 16);
    var brickBoxGeo = actorsMod.createRoundedPanelGeometry(1.0, 1.0, 1.0, 0.06, 0.02);
    var rootedTrunkGeo = createRootedTreeTrunkGeometry();
    var branchGeo = actorsMod.createCapsuleLatheGeometry(0.11, 0.065, 1.0, 10);
    var foliageGeoA = createSculptedFoliageGeometry(1.3, 2.7, false);
    var foliageGeoB = createSculptedFoliageGeometry(4.1, 0.9, false);
    var foliageGeoC = createSculptedFoliageGeometry(2.4, 3.5, true);
    var slideBedGeo = createSlideChuteTroughGeometry(false);
    var slideRailGeo = createSlideChuteTroughGeometry(true);
    var tireGeo = new THREE.TorusGeometry(0.34, 0.12, 12, 20);

    beamCol.build(unitBoxGeo, mats.cedarBeamInstanced, worldGroup, true, true);
    wainscotCol.build(wainscotPanelGeo, mats.wainscotWoodInstanced, worldGroup, true, true);
    winFrameCol.build(unitBoxGeo, mats.windowFrameInstanced, worldGroup, true, true);
    winGlassCol.build(planeGeo, mats.windowClearGlass, worldGroup, false, false);
    classWoodCol.build(unitBoxGeo, mats.classroomWoodInstanced, worldGroup, true, true);
    transomGlassCol.build(planeGeo, mats.transomGlassInstanced, worldGroup, false, false);
    darkRoomCol.build(planeGeo, mats.classroomInteriorDark, worldGroup, false, false);
    corkCol.build(planeGeo, mats.corkBoardInstanced, worldGroup, false, true);
    posterCol.build(planeGeo, mats.posterPaperInstanced, worldGroup, false, true);
    brassArmCol.build(brassCapGeo, mats.brassHardwareInstanced, worldGroup, false, false);
    brassRodCol.build(pipeGeo, mats.brassHardwareInstanced, worldGroup, false, false);
    milkGlobeCol.build(milkGlobeGeo, mats.lampMilkGlassInstanced, worldGroup, false, false);
    lampWashCol.build(planeGeo, mats.wallLampWashInstanced, worldGroup, false, false);
    rectAOCol.build(planeGeo, mats.contactShadowRectInstanced, worldGroup, false, false);
    radialAOCol.build(planeGeo, mats.contactShadowRadialInstanced, worldGroup, false, false);
    potCol.build(potGeo, mats.terracottaStoneInstanced, worldGroup, true, true);
    brickCol.build(brickBoxGeo, mats.brickFlowerbedInstanced, worldGroup, true, true);
    barkTrunkCol.build(rootedTrunkGeo, mats.treeBarkInstanced, worldGroup, true, true);
    barkBranchCol.build(branchGeo, mats.treeBarkInstanced, worldGroup, true, true);
    foliageSculptACol.build(foliageGeoA, mats.foliageLeafInstanced, worldGroup, true, true);
    foliageSculptBCol.build(foliageGeoB, mats.foliageLeafInstanced, worldGroup, true, true);
    foliageConiferCol.build(foliageGeoC, mats.foliageLeafInstanced, worldGroup, true, true);
    metalPipeCol.build(pipeGeo, mats.playsetMetalInstanced, worldGroup, true, true);
    slideBedCol.build(slideBedGeo, mats.playsetMetalInstanced, worldGroup, true, true);
    slideRailCol.build(slideRailGeo, mats.playsetMetalInstanced, worldGroup, true, true);
    tireCol.build(tireGeo, mats.playsetTireInstanced, worldGroup, true, true);

    // =========================================================================
    // ライティング設定 (高い明暗ダイナミックレンジ・窓枠斜め影・右壁ブラケット追従PointLight)
    // =========================================================================
    // 暗部を潰さないよう強度0.30へ絞り、地面側を深い暗褐色(0x24150c)にする
    var hemiLight = new THREE.HemisphereLight(0xffe8c8, 0x24150c, 0.30);
    scene.add(hemiLight);

    // 左窓から斜めに差し込み廊下床〜右腰壁下部へ日差し台形と窓桟の影を落とす午後の太陽光
    var sunLight = new THREE.DirectionalLight(0xfff0cc, 1.85);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 2.0;
    sunLight.shadow.camera.far = 48.0;
    sunLight.shadow.camera.left = -13.0;
    sunLight.shadow.camera.right = 11.0;
    sunLight.shadow.camera.top = 15.0;
    sunLight.shadow.camera.bottom = -15.0;
    sunLight.shadow.bias = -0.00025;
    if ('normalBias' in sunLight.shadow) {
      sunLight.shadow.normalBias = 0.018;
    }
    scene.add(sunLight);
    scene.add(sunLight.target);

    // 主役周辺の最寄り右壁ブラケット照明へ滑らかに追従する暖色ローカルPointLight 2灯（影なし・負荷極小）
    var sconceLightA = new THREE.PointLight(0xffb454, 0.58, 11.5, 2.0);
    var sconceLightB = new THREE.PointLight(0xffb454, 0.48, 11.5, 2.0);
    scene.add(sconceLightA);
    scene.add(sconceLightB);

    function updateTelescopingPair(innerLeaf, outerLeaf, side, halfGap, baseW) {
      // 内側エッジ座標は ±halfGap を1ミリも変えずに維持しつつ、外端は戸袋枠(<=2.58m)内に完全収納
      var pocketLimit = 2.58;
      var innerMin = halfGap;
      var innerMax = Math.min(halfGap + baseW, pocketLimit);
      var innerSpan = Math.max(0.45, innerMax - innerMin);
      innerLeaf.scale.x = innerSpan / baseW;
      innerLeaf.position.x = side * (innerMin + innerSpan * 0.5);

      var openT = Math.max(0, Math.min(1, (halfGap - 0.02) / (1.56 - 0.02)));
      var outerMax = 2.48 + openT * 0.10; // 2.48 -> 2.58m (戸袋内)
      var outerMin = Math.max(halfGap + 0.03, 1.18 + openT * 0.42);
      var outerSpan = Math.max(0.42, outerMax - outerMin);
      outerLeaf.scale.x = outerSpan / baseW;
      outerLeaf.position.x = side * (outerMin + outerSpan * 0.5);
    }

    function syncWorld(sim, cameraZ, animPhase) {
      skyDome.position.z = cameraZ;

      var focusZ = sim.student.z - 7.5;
      sunLight.position.set(-15.5, 11.2, focusZ + 6.5);
      sunLight.target.position.set(1.2, 0.0, focusZ - 2.0);
      sunLight.target.updateMatrixWorld();

      // 最寄りのブラケット照明2基へローカル暖色PointLightを配置
      if (sconceZList.length >= 2) {
        var bestIdx = 0;
        var bestDist = 1e9;
        for (var si = 0; si < sconceZList.length; si++) {
          var d = Math.abs(sconceZList[si] - (sim.student.z - 1.5));
          if (d < bestDist) {
            bestDist = d;
            bestIdx = si;
          }
        }
        var secondIdx = (bestIdx + 1 < sconceZList.length) ? bestIdx + 1 : Math.max(0, bestIdx - 1);
        sconceLightA.position.set(2.15, 2.65, sconceZList[bestIdx]);
        sconceLightB.position.set(2.15, 2.65, sconceZList[secondIdx]);
      }

      for (var i = 0; i < sim.gates.length; i++) {
        var gData = sim.gates[i];
        var gAsm = gateAssemblies[i];
        var halfGap = gData.currentGapWidth * 0.5;

        updateTelescopingPair(gAsm.leftInner, gAsm.leftOuter, -1, halfGap, gAsm.leafBaseW);
        updateTelescopingPair(gAsm.rightInner, gAsm.rightOuter, 1, halfGap, gAsm.leafBaseW);

        for (var c = 0; c < 2; c++) {
          var capMesh = gAsm.floatCredits[c];
          var showCap = (gData.status === 'OPEN') ||
            (gData.status === 'CLEARED_NORMAL' && c === 1 && gData.floatingCreditsRemaining > 0);
          capMesh.visible = showCap;
          if (showCap) {
            capMesh.position.y = 0.68 + Math.sin(animPhase * 3.2 + i + c * 1.7) * 0.08;
            capMesh.rotation.y = animPhase * 1.8 + c * Math.PI * 0.5 + i * 0.4;
          }
        }
      }
    }

    return {
      worldGroup: worldGroup,
      gateAssemblies: gateAssemblies,
      syncWorld: syncWorld
    };
  }

  global.SuresureWorld = {
    setupProceduralIBL: setupProceduralIBL,
    buildSchoolWorld: buildSchoolWorld
  };
})(typeof window !== 'undefined' ? window : globalThis);
