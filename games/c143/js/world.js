(function (global) {
  'use strict';

  function setupProceduralIBL(renderer, scene, mats) {
    var pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    var envScene = new THREE.Scene();
    var skyMesh = new THREE.Mesh(new THREE.SphereGeometry(40, 16, 12), mats.skyDome);
    envScene.add(skyMesh);

    var sunCard = new THREE.Mesh(new THREE.PlaneGeometry(22, 14), mats.iblSunBounce);
    sunCard.position.set(-16, 9, -6);
    sunCard.lookAt(0, 0, 0);
    envScene.add(sunCard);

    var floorBounce = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), mats.iblWoodBounce);
    floorBounce.rotation.x = -Math.PI * 0.5;
    floorBounce.position.y = -4;
    envScene.add(floorBounce);

    var envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    renderer.setRenderTarget(null);
    pmrem.dispose();
  }

  function buildSchoolWorld(scene, mats, simState, actorsMod) {
    var worldGroup = new THREE.Group();
    scene.add(worldGroup);

    var startZ = 10.0;
    var endZ = simState.endStageZ - 5.0;
    var totalLen = startZ - endZ;
    var centerZ = (startZ + endZ) * 0.5;
    var halfW = 2.45;
    var wallH = 4.15;

    var skyDome = new THREE.Mesh(new THREE.SphereGeometry(320, 28, 20), mats.skyDome);
    scene.add(skyDome);

    mats.corridorFloorWood.map.repeat.set(2.2, totalLen / 4.5);
    mats.corridorFloorWood.normalMap.repeat.set(2.2, totalLen / 4.5);
    mats.corridorFloorWood.roughnessMap.repeat.set(2.2, totalLen / 4.5);

    var floorGeo = new THREE.PlaneGeometry(halfW * 2.12, totalLen);
    floorGeo.rotateX(-Math.PI * 0.5);
    var floorMesh = new THREE.Mesh(floorGeo, mats.corridorFloorWood);
    floorMesh.position.set(0, 0, centerZ);
    floorMesh.receiveShadow = true;
    worldGroup.add(floorMesh);

    var ceilGeo = new THREE.PlaneGeometry(halfW * 2.16, totalLen);
    ceilGeo.rotateX(Math.PI * 0.5);
    var ceilMesh = new THREE.Mesh(ceilGeo, mats.plasterWall);
    ceilMesh.position.set(0, wallH, centerZ);
    worldGroup.add(ceilMesh);

    var rightUpperGeo = new THREE.PlaneGeometry(totalLen, wallH - 1.12);
    rightUpperGeo.rotateY(-Math.PI * 0.5);
    var rightUpperWall = new THREE.Mesh(rightUpperGeo, mats.plasterWall);
    rightUpperWall.position.set(halfW + 0.04, 1.12 + (wallH - 1.12) * 0.5, centerZ);
    rightUpperWall.receiveShadow = true;
    worldGroup.add(rightUpperWall);

    var leftLintelGeo = new THREE.PlaneGeometry(totalLen, 0.88);
    leftLintelGeo.rotateY(Math.PI * 0.5);
    var leftLintel = new THREE.Mesh(leftLintelGeo, mats.plasterWall);
    leftLintel.position.set(-halfW - 0.04, wallH - 0.44, centerZ);
    worldGroup.add(leftLintel);

    var backWall = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2.2, wallH), mats.plasterWall);
    backWall.position.set(0, wallH * 0.5, endZ + 1.8);
    backWall.receiveShadow = true;
    worldGroup.add(backWall);

    var wallAOGeo = new THREE.PlaneGeometry(0.65, totalLen);
    wallAOGeo.rotateX(-Math.PI * 0.5);
    [-1, 1].forEach(function (side) {
      var wao = new THREE.Mesh(wallAOGeo, mats.contactShadowRect);
      wao.position.set(side * (halfW - 0.16), 0.008, centerZ);
      worldGroup.add(wao);
    });

    var waxMeshes = [];
    for (var w = 0; w < simState.waxStrips.length; w++) {
      var ws = simState.waxStrips[w];
      var wGeo = actorsMod.createRoundedPanelGeometry(halfW * 1.82, ws.halfLength * 2.0, 0.022, 0.18, 0.006);
      wGeo.rotateX(-Math.PI * 0.5);
      var wMesh = new THREE.Mesh(wGeo, mats.waxedFloorStrip);
      wMesh.position.set(0, 0.009, ws.zCenter);
      wMesh.receiveShadow = true;
      worldGroup.add(wMesh);
      waxMeshes.push(wMesh);
    }

    var baySpacing = 4.0;
    var numBays = Math.floor(totalLen / baySpacing);

    var pillarGeo = actorsMod.createRoundedPanelGeometry(0.22, wallH, 0.24, 0.03, 0.012);
    var totalBeamInstances = numBays * 4;
    var beamInst = new THREE.InstancedMesh(pillarGeo, mats.cedarBeamInstanced, totalBeamInstances);
    beamInst.castShadow = true;
    beamInst.receiveShadow = true;

    var dummy = new THREE.Object3D();
    var instColor = new THREE.Color();
    var bCursor = 0;

    for (var bIdx = 0; bIdx < numBays; bIdx++) {
      var bz = startZ - bIdx * baySpacing;
      var shade = 0.92 + ((bIdx * 17) % 10) * 0.014;

      dummy.position.set(-halfW, wallH * 0.5, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      beamInst.setMatrixAt(bCursor, dummy.matrix);
      beamInst.setColorAt(bCursor++, instColor.setRGB(shade, shade * 0.98, shade * 0.95));

      dummy.position.set(halfW, wallH * 0.5, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      beamInst.setMatrixAt(bCursor, dummy.matrix);
      beamInst.setColorAt(bCursor++, instColor.setRGB(shade, shade * 0.98, shade * 0.95));

      dummy.position.set(0, wallH - 0.14, bz);
      dummy.rotation.set(0, 0, Math.PI * 0.5);
      dummy.scale.set(1.1, (halfW * 2.05) / wallH, 1.0);
      dummy.updateMatrix();
      beamInst.setMatrixAt(bCursor, dummy.matrix);
      beamInst.setColorAt(bCursor++, instColor.setRGB(shade * 0.94, shade * 0.92, shade * 0.90));

      dummy.position.set(-halfW - 0.02, 2.15, bz - baySpacing * 0.5);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.42, 0.54, 0.45);
      dummy.updateMatrix();
      beamInst.setMatrixAt(bCursor, dummy.matrix);
      beamInst.setColorAt(bCursor++, instColor.setRGB(shade, shade, shade));
    }
    beamInst.count = bCursor;
    beamInst.instanceMatrix.needsUpdate = true;
    if (beamInst.instanceColor) beamInst.instanceColor.needsUpdate = true;
    worldGroup.add(beamInst);

    var wainscotGeo = actorsMod.createRoundedPanelGeometry(0.10, 1.12, baySpacing - 0.18, 0.02, 0.01);
    var wainscotInst = new THREE.InstancedMesh(wainscotGeo, mats.wainscotWoodInstanced, numBays * 2);
    wainscotInst.receiveShadow = true;
    var wCursor = 0;
    for (var wIdx = 0; wIdx < numBays; wIdx++) {
      var wz = startZ - wIdx * baySpacing - baySpacing * 0.5;
      var wShade = 0.95 + ((wIdx * 11) % 7) * 0.012;

      dummy.position.set(-halfW - 0.02, 0.56, wz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      wainscotInst.setMatrixAt(wCursor, dummy.matrix);
      wainscotInst.setColorAt(wCursor++, instColor.setRGB(wShade, wShade, wShade));

      dummy.position.set(halfW + 0.02, 0.56, wz);
      dummy.updateMatrix();
      wainscotInst.setMatrixAt(wCursor, dummy.matrix);
      wainscotInst.setColorAt(wCursor++, instColor.setRGB(wShade * 0.96, wShade * 0.96, wShade * 0.96));
    }
    wainscotInst.count = wCursor;
    wainscotInst.instanceMatrix.needsUpdate = true;
    if (wainscotInst.instanceColor) wainscotInst.instanceColor.needsUpdate = true;
    worldGroup.add(wainscotInst);

    var sconcePts = [
      new THREE.Vector2(0.001, -0.10),
      new THREE.Vector2(0.05, -0.08),
      new THREE.Vector2(0.11, 0.05),
      new THREE.Vector2(0.13, 0.11),
      new THREE.Vector2(0.001, 0.12)
    ];
    var sconceGeo = new THREE.LatheGeometry(sconcePts, 16);
    var sconceCount = Math.floor(numBays / 2);
    var sconceInst = new THREE.InstancedMesh(sconceGeo, mats.brassHardwareInstanced, sconceCount);
    for (var sc = 0; sc < sconceCount; sc++) {
      dummy.position.set(halfW - 0.14, 2.75, startZ - sc * baySpacing * 2.0 - 2.0);
      dummy.rotation.set(0, 0, 0.25);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      sconceInst.setMatrixAt(sc, dummy.matrix);
      sconceInst.setColorAt(sc, instColor.setHex(0xffe08a));
    }
    sconceInst.instanceMatrix.needsUpdate = true;
    if (sconceInst.instanceColor) sconceInst.instanceColor.needsUpdate = true;
    worldGroup.add(sconceInst);

    var courtyardTurfGeo = new THREE.PlaneGeometry(34, totalLen + 30);
    courtyardTurfGeo.rotateX(-Math.PI * 0.5);
    var courtyardTurfMesh = new THREE.Mesh(courtyardTurfGeo, mats.courtyardTurf);
    courtyardTurfMesh.position.set(-19.8, -0.28, centerZ);
    courtyardTurfMesh.receiveShadow = true;
    worldGroup.add(courtyardTurfMesh);

    var stoneWalkGeo = new THREE.PlaneGeometry(3.4, totalLen + 20);
    stoneWalkGeo.rotateX(-Math.PI * 0.5);
    var stoneWalkMesh = new THREE.Mesh(stoneWalkGeo, mats.courtyardStone);
    stoneWalkMesh.position.set(-4.25, -0.22, centerZ);
    stoneWalkMesh.receiveShadow = true;
    worldGroup.add(stoneWalkMesh);

    var pondWaterGeo = new THREE.PlaneGeometry(6.8, totalLen * 0.82);
    pondWaterGeo.rotateX(-Math.PI * 0.5);
    var pondWaterMesh = new THREE.Mesh(pondWaterGeo, mats.courtyardPondWater);
    pondWaterMesh.position.set(-9.6, -0.23, centerZ - 4.0);
    worldGroup.add(pondWaterMesh);

    var potPts = [
      new THREE.Vector2(0.001, -0.18),
      new THREE.Vector2(0.14, -0.18),
      new THREE.Vector2(0.19, 0.14),
      new THREE.Vector2(0.21, 0.18),
      new THREE.Vector2(0.001, 0.18)
    ];
    var potGeo = new THREE.LatheGeometry(potPts, 16);

    function isNearAnyGate(zVal) {
      for (var gi = 0; gi < simState.gates.length; gi++) {
        if (Math.abs(zVal - simState.gates[gi].z) < 2.2) return true;
      }
      return Math.abs(zVal - simState.endStageZ) < 3.5;
    }

    var potPositions = [];
    for (var pIdx = 1; pIdx < numBays; pIdx += 3) {
      var pz = startZ - pIdx * baySpacing;
      if (!isNearAnyGate(pz)) {
        potPositions.push({ x: -halfW + 0.24, y: 0.18, z: pz + 0.35, isPot: true });
      }
    }
    var stoneCount = 70;
    var totalPotStone = potPositions.length + stoneCount;
    var potStoneInst = new THREE.InstancedMesh(potGeo, mats.terracottaStoneInstanced, totalPotStone);
    potStoneInst.castShadow = true;
    potStoneInst.receiveShadow = true;

    var psCursor = 0;
    for (var pi = 0; pi < potPositions.length; pi++) {
      var pp = potPositions[pi];
      dummy.position.set(pp.x, pp.y, pp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.85, 0.9, 0.85);
      dummy.updateMatrix();
      potStoneInst.setMatrixAt(psCursor, dummy.matrix);
      potStoneInst.setColorAt(psCursor++, instColor.setHex(0xd47c54));
    }
    for (var si = 0; si < stoneCount; si++) {
      var sz = startZ - (si / stoneCount) * totalLen;
      var sideOffset = (si % 2 === 0) ? -6.1 : -13.1;
      dummy.position.set(sideOffset + Math.sin(si * 1.9) * 0.35, -0.22, sz);
      dummy.rotation.set(Math.PI, si * 0.7, 0);
      dummy.scale.set(2.4 + (si % 3) * 0.5, 0.65, 2.1 + (si % 2) * 0.5);
      dummy.updateMatrix();
      potStoneInst.setMatrixAt(psCursor, dummy.matrix);
      potStoneInst.setColorAt(psCursor++, instColor.setHex((si % 3 === 0) ? 0x9e9589 : 0x8b867e));
    }
    potStoneInst.instanceMatrix.needsUpdate = true;
    if (potStoneInst.instanceColor) potStoneInst.instanceColor.needsUpdate = true;
    worldGroup.add(potStoneInst);

    var crownGeo = new THREE.SphereGeometry(1.0, 16, 12);
    var treeCenters = [];
    for (var ti = 0; ti < 34; ti++) {
      var tz = startZ - 4.0 - ti * 7.6;
      var tx = (ti % 2 === 0) ? -15.2 - (ti % 3) * 1.8 : -5.4;
      if (tx > -7.0 && ti % 4 !== 1) continue;
      treeCenters.push({ x: tx, z: tz, h: 2.2 + (ti % 3) * 0.65, seed: ti });
    }

    var trunkGeo = actorsMod.createCapsuleLatheGeometry(0.24, 0.16, 2.2, 12);
    var trunkInst = new THREE.InstancedMesh(trunkGeo, mats.cedarBeamInstanced, Math.max(1, treeCenters.length));
    trunkInst.castShadow = true;
    for (var tr = 0; tr < treeCenters.length; tr++) {
      var tc = treeCenters[tr];
      dummy.position.set(tc.x, tc.h * 0.42 - 0.25, tc.z);
      dummy.rotation.set(0, tc.seed * 0.5, (tc.seed % 2 - 0.5) * 0.06);
      dummy.scale.set(1.0, tc.h * 0.5, 1.0);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(tr, dummy.matrix);
      trunkInst.setColorAt(tr, instColor.setHex(0x7a5032));
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    if (trunkInst.instanceColor) trunkInst.instanceColor.needsUpdate = true;
    worldGroup.add(trunkInst);

    var foliageTotal = treeCenters.length * 3 + potPositions.length * 3;
    var foliageInst = new THREE.InstancedMesh(crownGeo, mats.foliageLeafInstanced, Math.max(1, foliageTotal));
    foliageInst.castShadow = true;
    var fCursor = 0;
    var leafPalette = [0x4ba346, 0x64b548, 0x3b8c42, 0x7cb844];

    for (var tci = 0; tci < treeCenters.length; tci++) {
      var tNode = treeCenters[tci];
      var puffs = [
        [0, tNode.h, 0, 1.35, 1.05, 1.35],
        [-0.75, tNode.h - 0.35, 0.55, 0.98, 0.85, 0.98],
        [0.72, tNode.h - 0.28, -0.52, 1.02, 0.88, 1.02]
      ];
      for (var pf = 0; pf < 3; pf++) {
        var pData = puffs[pf];
        dummy.position.set(tNode.x + pData[0], pData[1], tNode.z + pData[2]);
        dummy.rotation.set(0, tci + pf, 0);
        dummy.scale.set(pData[3], pData[4], pData[5]);
        dummy.updateMatrix();
        foliageInst.setMatrixAt(fCursor, dummy.matrix);
        foliageInst.setColorAt(fCursor++, instColor.setHex(leafPalette[(tci + pf) % leafPalette.length]));
      }
    }
    for (var ppi = 0; ppi < potPositions.length; ppi++) {
      var potP = potPositions[ppi];
      for (var lf = 0; lf < 3; lf++) {
        var ang = (lf / 3.0) * Math.PI * 2.0 + ppi;
        dummy.position.set(potP.x + Math.cos(ang) * 0.08, 0.44 + lf * 0.05, potP.z + Math.sin(ang) * 0.08);
        dummy.rotation.set(0.3, ang, 0.2);
        dummy.scale.set(0.18, 0.14, 0.12);
        dummy.updateMatrix();
        foliageInst.setMatrixAt(fCursor, dummy.matrix);
        foliageInst.setColorAt(fCursor++, instColor.setHex(0x52ad49));
      }
    }
    foliageInst.count = fCursor;
    foliageInst.instanceMatrix.needsUpdate = true;
    if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
    worldGroup.add(foliageInst);

    var doorWidth = 2.42;
    var doorHeight = 2.75;
    var doorFrameGeo = actorsMod.createRoundedPanelGeometry(doorWidth, doorHeight, 0.09, 0.04, 0.015);
    var glassPaneGeo = new THREE.PlaneGeometry(doorWidth * 0.72, 1.05);
    var transomGeo = actorsMod.createRoundedPanelGeometry(halfW * 1.98, 0.92, 0.12, 0.03, 0.015);
    var transomGlassGeo = new THREE.PlaneGeometry(halfW * 1.80, 0.68);
    var thresholdGeo = actorsMod.createRoundedPanelGeometry(halfW * 1.98, 0.26, 0.028, 0.03, 0.008);
    thresholdGeo.rotateX(-Math.PI * 0.5);
    var goldRailGeo = actorsMod.createRoundedPanelGeometry(halfW * 1.92, 0.07, 0.032, 0.015, 0.005);
    goldRailGeo.rotateX(-Math.PI * 0.5);
    var handleGeo = new THREE.TorusGeometry(0.055, 0.014, 10, 18);

    var gateAssemblies = [];

    for (var gi = 0; gi < simState.gates.length; gi++) {
      var gSpec = simState.gates[gi];
      var gGroup = new THREE.Group();
      gGroup.position.set(0, 0, gSpec.z);
      worldGroup.add(gGroup);

      var woodMat = gSpec.isGrandDoor ? mats.cedarDoorClosedWood : mats.cedarDoorWood;

      var gateAO = new THREE.Mesh(
        new THREE.PlaneGeometry(halfW * 2.0, 0.85).rotateX(-Math.PI * 0.5),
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
      transom.position.y = 3.35;
      transom.castShadow = true;
      gGroup.add(transom);

      var tGlassF = new THREE.Mesh(transomGlassGeo, mats.doorFrostedGlass);
      tGlassF.position.set(0, 3.35, 0.068);
      gGroup.add(tGlassF);

      function makeSlidingDoorLeaf(side) {
        var leaf = new THREE.Group();
        var panel = new THREE.Mesh(doorFrameGeo, woodMat);
        panel.castShadow = true;
        panel.receiveShadow = true;
        leaf.add(panel);

        var gFront = new THREE.Mesh(glassPaneGeo, mats.doorFrostedGlass);
        gFront.position.set(0, 0.42, 0.052);
        leaf.add(gFront);
        var gBack = new THREE.Mesh(glassPaneGeo, mats.doorFrostedGlass);
        gBack.position.set(0, 0.42, -0.052);
        gBack.rotation.y = Math.PI;
        leaf.add(gBack);

        var pull = new THREE.Mesh(handleGeo, mats.goldenCreditMetal);
        pull.position.set(-side * (doorWidth * 0.5 - 0.16), -0.08, 0.055);
        leaf.add(pull);

        leaf.position.y = 1.42;
        return leaf;
      }

      var leftDoor = makeSlidingDoorLeaf(-1);
      var rightDoor = makeSlidingDoorLeaf(1);
      gGroup.add(leftDoor, rightDoor);

      var floatCredits = [];
      for (var fc = 0; fc < 2; fc++) {
        var cap = actorsMod.createGoldenMortarboardMesh(mats, 1.05);
        cap.position.set((fc === 0 ? -0.26 : 0.26), 0.72, -0.15);
        gGroup.add(cap);
        floatCredits.push(cap);
      }

      gateAssemblies.push({
        group: gGroup,
        leftDoor: leftDoor,
        rightDoor: rightDoor,
        floatCredits: floatCredits,
        doorWidth: doorWidth
      });
    }

    var hemiLight = new THREE.HemisphereLight(0xffeed6, 0x6c492f, 0.62);
    scene.add(hemiLight);

    var sunLight = new THREE.DirectionalLight(0xfff1d0, 1.22);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 2.0;
    sunLight.shadow.camera.far = 56.0;
    sunLight.shadow.camera.left = -16.0;
    sunLight.shadow.camera.right = 16.0;
    sunLight.shadow.camera.top = 18.0;
    sunLight.shadow.camera.bottom = -18.0;
    sunLight.shadow.bias = -0.0006;
    scene.add(sunLight);
    scene.add(sunLight.target);

    var rimLight = new THREE.DirectionalLight(0xbad6ff, 0.36);
    scene.add(rimLight);
    scene.add(rimLight.target);

    function syncWorld(sim, cameraZ, animPhase) {
      skyDome.position.z = cameraZ;

      var focusZ = sim.student.z - 8.0;
      sunLight.position.set(-14.5, 13.5, focusZ + 7.5);
      sunLight.target.position.set(0.5, 0.0, focusZ - 2.0);
      sunLight.target.updateMatrixWorld();

      rimLight.position.set(4.5, 6.0, sim.student.z + 8.0);
      rimLight.target.position.set(0, 0.8, sim.student.z);
      rimLight.target.updateMatrixWorld();

      mats.courtyardPondWater.normalMap.offset.x = Math.sin(animPhase * 0.45) * 0.08;
      mats.courtyardPondWater.normalMap.offset.y = animPhase * 0.035;
      mats.courtyardPondWater.map.offset.y = animPhase * 0.018;

      for (var i = 0; i < sim.gates.length; i++) {
        var gData = sim.gates[i];
        var gAsm = gateAssemblies[i];
        var halfGap = gData.currentGapWidth * 0.5;
        gAsm.leftDoor.position.x = -(halfGap + gAsm.doorWidth * 0.5);
        gAsm.rightDoor.position.x = (halfGap + gAsm.doorWidth * 0.5);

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
