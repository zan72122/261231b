/**
 * main.js
 * 「ブロックの うらがわで はたらく」Three.js 真の3Dレンダリング＆インタラクション統合モジュール
 *
 * 絶対条件遵守：
 * - グロテスク描写なし／寄生虫描写なし
 * - 文字・数字・記号・看板の完全不使用（3D空間・DOMともにテキスト・記号ゼロ）
 * - 操作はタップとドラッグのみ（Pointer Events 統合）
 * - 透視投影カメラによる操作連動の遠近変化（固定カメラ禁止）
 */
(function () {
  'use strict';

  const SimMod = window.BlockBacksideSim;
  const TexMod = window.ProceduralTextures;
  const AudMod = window.AudioSynth;

  window.__verifyInteractiveStates = SimMod.verifyInteractiveStates;

  const CELL = SimMod.CELL_SIZE; // 0.82m
  const COLS = SimMod.BOARD_COLS; // 5
  const ROWS = SimMod.BOARD_ROWS; // 6

  let renderer, scene, camera;
  let sim, audio;
  let materials = {};
  let pieceUnitGeometries = null;

  const pieceMeshes = new Map();
  const completedLayerMeshes = [];
  let completedTankGroup;

  const armRigs = [];
  const trayRigs = {};
  const shutterDoors = {};
  const beltRigs = {};
  let rollerInstancedMesh = null;
  const rollerTransforms = [];
  let pressBarGroup = null;
  let beaconGroup = null;
  let beaconPointLight = null;
  const steamPistons = [];
  const columnGuideLights = [];
  let hornFlapMesh = null;
  let hornClickableMeshes = [];
  let resetCapMesh = null;
  let resetClickableMeshes = [];
  let boardColumnHitBoxes = [];
  let coolantWaterMesh = null;

  // 一人称裏方視点カメラ（頭上シュート・5×6盤面・左右ベルト・下部完成槽・両隅ピット・手前コンソールを一望しつつ操作で遠近が変化）
  const camCtrl = {
    pos: new THREE.Vector3(0, 1.52, 7.55),
    look: new THREE.Vector3(0, 1.28, 0.05),
    orbitYaw: 0,
    orbitPitch: 0,
    roll: 0
  };

  const pointerState = {
    isDown: false,
    pointerId: null,
    mode: 'NONE',
    downClientX: 0,
    downClientY: 0,
    lastClientX: 0,
    lastClientY: 0,
    lastMoveTime: 0,
    movedDistPx: 0,
    grabbedOnDownPieceId: null,
    grabbedFreshOnDown: false,
    activeArmIndex: -1,
    switchAction: null
  };

  const raycaster = new THREE.Raycaster();
  const ndcVec = new THREE.Vector2();
  const dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.65);
  const planeHitVec = new THREE.Vector3();

  function computeAdaptiveFov(aspect) {
    // 横長でも縦長でも上部シュート〜下部蓄積槽＆手前両手装置が見切れない垂直FOVを算出
    if (aspect < 1.0) {
      return clampVal(64 / Math.max(aspect, 0.52), 62, 86);
    }
    return 58;
  }

  function init() {
    const canvas = document.getElementById('game-canvas');
    renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (THREE.SRGBColorSpace) {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    } else if (THREE.sRGBEncoding) {
      renderer.outputEncoding = THREE.sRGBEncoding;
    }
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x161c26, 0.026);

    const aspect = window.innerWidth / Math.max(window.innerHeight, 1);
    camera = new THREE.PerspectiveCamera(
      computeAdaptiveFov(aspect),
      aspect,
      0.12,
      68
    );
    camera.position.copy(camCtrl.pos);
    camera.lookAt(camCtrl.look);

    audio = new AudMod.IndustrialAudio();
    sim = new SimMod.MechanismSim({ seed: 20261231, autoSpawn: true });

    buildAllMaterials();
    buildSharedPieceUnitGeometries();
    buildSkyAndDistantBackdrop();
    buildLighting();
    buildEnclosureAndFloor();
    buildBacksideSlotFrame();
    buildChutesAndSpringTrays();
    buildConveyorBelts();
    buildHydraulicPressAndCompletedTank();
    buildInstancedDetails();
    buildForegroundConsoleAndSwitches();
    buildFirstPersonDualArms();

    bindPointerEvents(canvas);
    window.addEventListener('resize', onWindowResize);

    syncSimulationToScene(0.016);

    let prevTime = performance.now();
    function animate(now) {
      requestAnimationFrame(animate);
      const dt = Math.min((now - prevTime) * 0.001, 0.045);
      prevTime = now;

      sim.step(dt);
      processSimAudioAndEvents(sim.consumeEvents());
      syncSimulationToScene(dt);
      updateDynamicCamera(dt);

      renderer.render(scene, camera);
    }
    requestAnimationFrame(animate);
  }

  function buildAllMaterials() {
    const floorTex = TexMod.createIronFloorTextures(1024, 4, 3);
    const brickTex = TexMod.createBrickWallTextures(512, 2, 1.5);
    const woodTex = TexMod.createOakWoodTextures(512, 2, 1);
    const steelTex = TexMod.createBrushedSteelTextures(512, 2, 2);
    const brassTex = TexMod.createAgedBrassTextures(512, 1, 1);
    const beltTex = TexMod.createCanvasRubberBeltTextures(512, 3, 1);
    const waterTex = TexMod.createCoolantWaterTextures(512, 4, 1);
    const aoTex = TexMod.createContactShadowTexture(256);

    materials.ironFloorMat = new THREE.MeshStandardMaterial({
      map: floorTex.map,
      bumpMap: floorTex.bumpMap,
      bumpScale: 0.035,
      roughnessMap: floorTex.roughnessMap,
      metalness: 0.62,
      roughness: 0.58
    });

    materials.brickWallMat = new THREE.MeshStandardMaterial({
      map: brickTex.map,
      bumpMap: brickTex.bumpMap,
      bumpScale: 0.045,
      roughnessMap: brickTex.roughnessMap,
      metalness: 0.06,
      roughness: 0.9
    });

    materials.oakWoodMat = new THREE.MeshStandardMaterial({
      map: woodTex.map,
      bumpMap: woodTex.bumpMap,
      bumpScale: 0.025,
      roughnessMap: woodTex.roughnessMap,
      metalness: 0.05,
      roughness: 0.68
    });

    materials.brushedSteelMat = new THREE.MeshStandardMaterial({
      map: steelTex.map,
      bumpMap: steelTex.bumpMap,
      bumpScale: 0.018,
      roughnessMap: steelTex.roughnessMap,
      metalness: 0.78,
      roughness: 0.36
    });

    materials.darkCastIronMat = new THREE.MeshStandardMaterial({
      color: 0x56606e,
      map: steelTex.map,
      bumpMap: steelTex.bumpMap,
      bumpScale: 0.024,
      roughnessMap: steelTex.roughnessMap,
      metalness: 0.7,
      roughness: 0.54
    });

    materials.agedBrassMat = new THREE.MeshStandardMaterial({
      map: brassTex.map,
      bumpMap: brassTex.bumpMap,
      bumpScale: 0.02,
      roughnessMap: brassTex.roughnessMap,
      metalness: 0.84,
      roughness: 0.32
    });

    materials.rubberBeltMat = new THREE.MeshStandardMaterial({
      map: beltTex.map,
      bumpMap: beltTex.bumpMap,
      bumpScale: 0.032,
      roughnessMap: beltTex.roughnessMap,
      metalness: 0.08,
      roughness: 0.82
    });

    materials.coolantWaterMat = new THREE.MeshStandardMaterial({
      map: waterTex.map,
      bumpMap: waterTex.bumpMap,
      bumpScale: 0.028,
      roughnessMap: waterTex.roughnessMap,
      metalness: 0.28,
      roughness: 0.16,
      transparent: true,
      opacity: 0.88
    });

    materials.temperedGlassMat = new THREE.MeshStandardMaterial({
      color: 0xbfd8e6,
      map: waterTex.map,
      bumpMap: waterTex.bumpMap,
      bumpScale: 0.006,
      roughnessMap: waterTex.roughnessMap,
      metalness: 0.15,
      roughness: 0.18,
      transparent: true,
      opacity: 0.28
    });

    materials.frostedBacklightMat = new THREE.MeshStandardMaterial({
      color: 0x9ab4c4,
      map: steelTex.map,
      bumpMap: steelTex.bumpMap,
      bumpScale: 0.005,
      roughnessMap: steelTex.roughnessMap,
      emissive: 0x1e3344,
      emissiveIntensity: 0.72,
      metalness: 0.1,
      roughness: 0.55,
      transparent: true,
      opacity: 0.46
    });

    const resinDefs = [
      { key: 'ivory', matName: 'resinIvoryMat', hex: 0xd8cfc0, seed: 1 },
      { key: 'celadon', matName: 'resinCeladonMat', hex: 0x4b8e85, seed: 2 },
      { key: 'olive', matName: 'resinOliveMat', hex: 0x6f823c, seed: 3 },
      { key: 'amber', matName: 'resinAmberMat', hex: 0xc97b27, seed: 4 },
      { key: 'terracotta', matName: 'resinTerracottaMat', hex: 0xb94d37, seed: 5 }
    ];

    materials.resinByColor = {};
    resinDefs.forEach(function (d) {
      const rTex = TexMod.createMoldedResinTextures(512, d.hex, d.seed);
      const mat = new THREE.MeshStandardMaterial({
        map: rTex.map,
        bumpMap: rTex.bumpMap,
        bumpScale: 0.022,
        roughnessMap: rTex.roughnessMap,
        metalness: 0.08,
        roughness: 0.4
      });
      materials[d.matName] = mat;
      materials.resinByColor[d.key] = mat;
    });

    const resetTex = TexMod.createMoldedResinTextures(512, 0xc93828, 6);
    materials.resetCapMat = new THREE.MeshStandardMaterial({
      map: resetTex.map,
      bumpMap: resetTex.bumpMap,
      bumpScale: 0.018,
      roughnessMap: resetTex.roughnessMap,
      emissive: 0x360904,
      emissiveIntensity: 0.48,
      metalness: 0.12,
      roughness: 0.34
    });

    materials.beaconLensMat = new THREE.MeshStandardMaterial({
      color: 0xf49b26,
      map: waterTex.map,
      bumpMap: waterTex.bumpMap,
      bumpScale: 0.01,
      roughnessMap: waterTex.roughnessMap,
      emissive: 0xd97214,
      emissiveIntensity: 1.2,
      metalness: 0.1,
      roughness: 0.22,
      transparent: true,
      opacity: 0.88
    });

    materials.slotGuideGlowMat = new THREE.MeshStandardMaterial({
      color: 0x7c8794,
      map: steelTex.map,
      bumpMap: steelTex.bumpMap,
      bumpScale: 0.01,
      roughnessMap: steelTex.roughnessMap,
      emissive: 0xd88828,
      emissiveIntensity: 0.0,
      metalness: 0.5,
      roughness: 0.38
    });

    materials.skyDomeMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      fog: false
    });

    materials.contactShadowMat = new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false
    });
  }

  function createRoundedRectShape(w, h, radius) {
    const r = Math.min(radius, w * 0.45, h * 0.45);
    const x = -w * 0.5;
    const y = -h * 0.5;
    const shape = new THREE.Shape();
    shape.moveTo(x + r, y);
    shape.lineTo(x + w - r, y);
    shape.quadraticCurveTo(x + w, y, x + w, y + r);
    shape.lineTo(x + w, y + h - r);
    shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    shape.lineTo(x + r, y + h);
    shape.quadraticCurveTo(x, y + h, x, y + h - r);
    shape.lineTo(x, y + r);
    shape.quadraticCurveTo(x, y, x + r, y);
    return shape;
  }

  function buildSharedPieceUnitGeometries() {
    const bodyShape = createRoundedRectShape(CELL * 0.91, CELL * 0.91, 0.105);
    const cellBodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.052,
      bevelSize: 0.048,
      bevelSegments: 4,
      steps: 1,
      curveSegments: 10
    });
    cellBodyGeo.center();

    const pos = cellBodyGeo.attributes.position;
    const uv = cellBodyGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      uv.setXY(i, px / CELL + 0.5, py / CELL + 0.5);
    }
    uv.needsUpdate = true;

    const lathePts = [
      new THREE.Vector2(0.0, 0.06),
      new THREE.Vector2(0.17, 0.06),
      new THREE.Vector2(0.22, 0.032),
      new THREE.Vector2(0.23, 0.0)
    ];
    const bossGeo = new THREE.LatheGeometry(lathePts, 24);
    bossGeo.rotateX(Math.PI * 0.5);

    const connShape = createRoundedRectShape(0.3, 0.3, 0.055);
    const connGeo = new THREE.ExtrudeGeometry(connShape, {
      depth: 0.32,
      bevelEnabled: true,
      bevelThickness: 0.028,
      bevelSize: 0.028,
      bevelSegments: 3,
      curveSegments: 8
    });
    connGeo.center();

    pieceUnitGeometries = {
      cellBodyGeo: cellBodyGeo,
      bossGeo: bossGeo,
      connGeo: connGeo
    };
  }

  function createPieceMeshGroup(piece) {
    const group = new THREE.Group();
    const baseMat =
      materials.resinByColor[piece.colorKey] || materials.resinIvoryMat;
    const mat = baseMat.clone();
    group.userData.pieceId = piece.id;

    const cxOffset = (piece.width - 1) * 0.5 * CELL;
    const cyOffset = (piece.height - 1) * 0.5 * CELL;

    const cellSet = {};
    piece.cells.forEach(function (c) {
      cellSet[c[0] + ',' + c[1]] = true;
    });

    piece.cells.forEach(function (c) {
      const lx = c[0] * CELL - cxOffset;
      const ly = c[1] * CELL - cyOffset;

      const body = new THREE.Mesh(pieceUnitGeometries.cellBodyGeo, mat);
      body.position.set(lx, ly, 0);
      body.castShadow = true;
      body.receiveShadow = true;
      body.userData.pieceId = piece.id;
      group.add(body);

      const frontBoss = new THREE.Mesh(pieceUnitGeometries.bossGeo, mat);
      frontBoss.position.set(lx, ly, 0.24);
      frontBoss.castShadow = true;
      frontBoss.userData.pieceId = piece.id;
      group.add(frontBoss);

      const backRing = new THREE.Mesh(
        pieceUnitGeometries.bossGeo,
        materials.agedBrassMat
      );
      backRing.rotation.x = Math.PI;
      backRing.position.set(lx, ly, -0.24);
      backRing.userData.pieceId = piece.id;
      group.add(backRing);

      if (cellSet[c[0] + 1 + ',' + c[1]]) {
        const linkX = new THREE.Mesh(pieceUnitGeometries.connGeo, mat);
        linkX.scale.set(1.22, 1.35, 1.0);
        linkX.position.set(lx + CELL * 0.5, ly, 0);
        linkX.castShadow = true;
        linkX.userData.pieceId = piece.id;
        group.add(linkX);
      }
      if (cellSet[c[0] + ',' + (c[1] + 1)]) {
        const linkY = new THREE.Mesh(pieceUnitGeometries.connGeo, mat);
        linkY.scale.set(1.35, 1.22, 1.0);
        linkY.position.set(lx, ly + CELL * 0.5, 0);
        linkY.castShadow = true;
        linkY.userData.pieceId = piece.id;
        group.add(linkY);
      }
    });

    return {
      group: group,
      mat: mat,
      signature: piece.cellsSignature
    };
  }

  function addContactShadow(x, y, z, scaleX, scaleZ, rotX) {
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(scaleX, scaleZ),
      materials.contactShadowMat
    );
    plane.rotation.x = rotX !== undefined ? rotX : -Math.PI * 0.5;
    plane.position.set(x, y, z);
    plane.renderOrder = 1;
    scene.add(plane);
    return plane;
  }

  function buildSkyAndDistantBackdrop() {
    const skyGeo = new THREE.SphereGeometry(48, 32, 24);
    const pos = skyGeo.attributes.position;
    const colors = [];
    const cTop = new THREE.Color(0x0b1220);
    const cMid = new THREE.Color(0x1d314a);
    const cHorizon = new THREE.Color(0x7d482a);
    const cLow = new THREE.Color(0x12161d);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const ny = clampVal(pos.getY(i) / 48, -1, 1);
      if (ny >= 0.22) {
        tmp.copy(cMid).lerp(cTop, (ny - 0.22) / 0.78);
      } else if (ny >= -0.06) {
        tmp.copy(cHorizon).lerp(cMid, (ny + 0.06) / 0.28);
      } else {
        tmp.copy(cLow).lerp(cHorizon, clampVal((ny + 0.42) / 0.36, 0, 1));
      }
      colors.push(tmp.r, tmp.g, tmp.b);
    }
    skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const skyDome = new THREE.Mesh(skyGeo, materials.skyDomeMat);
    scene.add(skyDome);

    const distantPositions = [
      { x: -7.5, z: -16.5, rTop: 0.45, rBot: 0.72, h: 11.0 },
      { x: -3.2, z: -19.0, rTop: 1.25, rBot: 1.35, h: 7.5 },
      { x: 3.8, z: -18.2, rTop: 0.38, rBot: 0.65, h: 12.5 },
      { x: 8.2, z: -15.8, rTop: 1.1, rBot: 1.15, h: 8.2 }
    ];
    distantPositions.forEach(function (d) {
      const silGeo = new THREE.CylinderGeometry(d.rTop, d.rBot, d.h, 20);
      const silMesh = new THREE.Mesh(silGeo, materials.darkCastIronMat);
      silMesh.position.set(d.x, d.h * 0.5 - 2.5, d.z);
      scene.add(silMesh);

      const capGeo = new THREE.SphereGeometry(
        d.rTop,
        20,
        12,
        0,
        Math.PI * 2,
        0,
        Math.PI * 0.5
      );
      const capMesh = new THREE.Mesh(capGeo, materials.darkCastIronMat);
      capMesh.position.set(d.x, d.h - 2.5, d.z);
      scene.add(capMesh);
    });
  }

  function buildLighting() {
    const hemi = new THREE.HemisphereLight(0x82a6ca, 0x261d16, 0.58);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffe1b8, 1.38);
    keyLight.position.set(3.6, 8.2, 6.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 1.0;
    keyLight.shadow.camera.far = 24.0;
    keyLight.shadow.camera.left = -6.8;
    keyLight.shadow.camera.right = 6.8;
    keyLight.shadow.camera.top = 7.2;
    keyLight.shadow.camera.bottom = -4.2;
    keyLight.shadow.bias = -0.0006;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x5ab2c8, 0.68);
    rimLight.position.set(-3.5, 4.2, -4.5);
    scene.add(rimLight);

    // 上部受け皿と手元コンソールを照らす暖色作業灯
    const trayLamp = new THREE.PointLight(0xffcb88, 0.78, 9.5);
    trayLamp.position.set(0, 4.25, 2.85);
    scene.add(trayLamp);

    const deskLight = new THREE.PointLight(0xffb86c, 0.68, 10.5);
    deskLight.position.set(0, 1.4, 5.2);
    scene.add(deskLight);

    beaconPointLight = new THREE.PointLight(0xff8c1a, 0.95, 11.0);
    beaconPointLight.position.set(0, 5.05, 0.55);
    scene.add(beaconPointLight);
  }

  function buildEnclosureAndFloor() {
    const floorGeo = new THREE.PlaneGeometry(14.0, 12.0);
    const floorMesh = new THREE.Mesh(floorGeo, materials.ironFloorMat);
    floorMesh.rotation.x = -Math.PI * 0.5;
    floorMesh.position.set(0, -2.35, 1.5);
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const coolantGeo = new THREE.PlaneGeometry(4.6, 1.85, 24, 12);
    coolantWaterMesh = new THREE.Mesh(coolantGeo, materials.coolantWaterMat);
    coolantWaterMesh.rotation.x = -Math.PI * 0.5;
    coolantWaterMesh.position.set(0, -2.31, 2.05);
    scene.add(coolantWaterMesh);

    [-5.15, 5.15].forEach(function (wx, sIdx) {
      const lowerWall = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 8.8, 16),
        materials.darkCastIronMat
      );
      lowerWall.position.set(wx * 0.96, 1.9, -1.2);
      lowerWall.castShadow = true;
      scene.add(lowerWall);

      const wallShape = createRoundedRectShape(8.2, 5.6, 0.18);
      const wallPanelGeo = new THREE.ExtrudeGeometry(wallShape, {
        depth: 0.28,
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.04,
        bevelSegments: 2
      });
      const wallMesh = new THREE.Mesh(wallPanelGeo, materials.brickWallMat);
      wallMesh.rotation.y = sIdx === 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      wallMesh.position.set(wx, 0.45, 1.4);
      wallMesh.receiveShadow = true;
      scene.add(wallMesh);
      addContactShadow(wx * 0.93, -2.33, 1.4, 1.1, 7.6);
    });

    [-3.78, 3.78].forEach(function (bx) {
      const bShape = createRoundedRectShape(2.55, 4.1, 0.12);
      const bGeo = new THREE.ExtrudeGeometry(bShape, {
        depth: 0.32,
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.04,
        bevelSegments: 2
      });
      const bWall = new THREE.Mesh(bGeo, materials.brickWallMat);
      bWall.position.set(bx, -0.32, -1.45);
      bWall.receiveShadow = true;
      scene.add(bWall);
      addContactShadow(bx, -2.33, -1.25, 2.6, 0.95);
    });

    // 左右両隅ピットの仕切り丸太縁木と接触影
    [-3.35, 3.35].forEach(function (px) {
      const innerCurb = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.13, 2.5, 20),
        materials.oakWoodMat
      );
      innerCurb.rotation.x = Math.PI * 0.5;
      innerCurb.position.set(px > 0 ? 2.38 : -2.38, -2.14, 1.35);
      innerCurb.castShadow = true;
      innerCurb.receiveShadow = true;
      scene.add(innerCurb);

      addContactShadow(px, -2.33, 1.35, 2.15, 2.55);
    });

    // 左右壁面の蒸気ピストン
    [-3.65, 3.65].forEach(function (sx) {
      const pGroup = new THREE.Group();
      pGroup.position.set(sx, 2.82, -0.35);

      const casing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.23, 0.26, 1.15, 24),
        materials.agedBrassMat
      );
      casing.castShadow = true;
      pGroup.add(casing);

      const rod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.095, 0.095, 1.05, 20),
        materials.brushedSteelMat
      );
      rod.position.y = -0.5;
      pGroup.add(rod);

      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(0.24, 0.042, 14, 24),
        materials.darkCastIronMat
      );
      collar.rotation.x = Math.PI * 0.5;
      collar.position.y = -0.55;
      pGroup.add(collar);

      scene.add(pGroup);
      steamPistons.push({
        group: pGroup,
        rod: rod,
        phaseOffset: sx < 0 ? 0 : Math.PI
      });
    });

    // 天井梁と琥珀色回転灯（画面上部にしっかり収まる高さ y = 5.32）
    const topBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 10.6, 24),
      materials.darkCastIronMat
    );
    topBeam.rotation.z = Math.PI * 0.5;
    topBeam.position.set(0, 5.42, 0.55);
    scene.add(topBeam);

    beaconGroup = new THREE.Group();
    beaconGroup.position.set(0, 5.22, 0.55);

    const basePts = [
      new THREE.Vector2(0.0, 0.18),
      new THREE.Vector2(0.25, 0.18),
      new THREE.Vector2(0.22, 0.04),
      new THREE.Vector2(0.2, 0.0)
    ];
    const beaconBase = new THREE.Mesh(
      new THREE.LatheGeometry(basePts, 24),
      materials.agedBrassMat
    );
    beaconGroup.add(beaconBase);

    const domePts = [
      new THREE.Vector2(0.18, 0.0),
      new THREE.Vector2(0.17, -0.2),
      new THREE.Vector2(0.12, -0.3),
      new THREE.Vector2(0.0, -0.34)
    ];
    const beaconDome = new THREE.Mesh(
      new THREE.LatheGeometry(domePts, 24),
      materials.beaconLensMat
    );
    beaconGroup.add(beaconDome);

    const reflector = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.12, 0.18, 12, 1, true),
      materials.agedBrassMat
    );
    reflector.position.y = -0.14;
    beaconGroup.add(reflector);
    beaconGroup.userData.reflector = reflector;

    scene.add(beaconGroup);
  }

  function buildBacksideSlotFrame() {
    const frameWidth = COLS * CELL; // 4.10m
    const frameHeight = ROWS * CELL; // 4.92m
    const centerY = SimMod.BOARD_ORIGIN_Y + (ROWS - 1) * 0.5 * CELL; // 1.37m

    const backPanelShape = createRoundedRectShape(
      frameWidth + 0.16,
      frameHeight + 0.16,
      0.08
    );
    const backPanelGeo = new THREE.ExtrudeGeometry(backPanelShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 2
    });
    const backPanel = new THREE.Mesh(
      backPanelGeo,
      materials.frostedBacklightMat
    );
    backPanel.position.set(0, centerY, -0.34);
    backPanel.receiveShadow = true;
    scene.add(backPanel);

    const vRailShape = createRoundedRectShape(0.085, frameHeight + 0.24, 0.024);
    const vRailGeo = new THREE.ExtrudeGeometry(vRailShape, {
      depth: 0.46,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.018,
      bevelSegments: 3
    });
    vRailGeo.center();

    for (let c = 0; c <= COLS; c++) {
      const rx = SimMod.BOARD_ORIGIN_X + (c - 0.5) * CELL;
      const rail = new THREE.Mesh(
        vRailGeo,
        c === 0 || c === COLS
          ? materials.darkCastIronMat
          : materials.brushedSteelMat
      );
      rail.position.set(rx, centerY, -0.04);
      rail.castShadow = true;
      rail.receiveShadow = true;
      scene.add(rail);
    }

    const hRailShape = createRoundedRectShape(frameWidth + 0.32, 0.07, 0.02);
    const hRailGeo = new THREE.ExtrudeGeometry(hRailShape, {
      depth: 0.36,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.016,
      bevelSegments: 2
    });
    hRailGeo.center();

    for (let r = 0; r <= ROWS; r++) {
      const ry = SimMod.BOARD_ORIGIN_Y + (r - 0.5) * CELL;
      const hBar = new THREE.Mesh(
        hRailGeo,
        r === 0 || r === ROWS
          ? materials.darkCastIronMat
          : materials.brushedSteelMat
      );
      hBar.position.set(0, ry, -0.1);
      hBar.receiveShadow = true;
      scene.add(hBar);
    }

    const glowGeo = new THREE.CylinderGeometry(
      0.052,
      0.052,
      frameHeight - 0.08,
      16
    );
    const hitGeo = new THREE.PlaneGeometry(CELL * 0.98, frameHeight + 0.4);
    const invisibleHitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.0,
      depthWrite: false
    });

    for (let c = 0; c < COLS; c++) {
      const cx = SimMod.colToWorldX(c, 1);
      const glowMat = materials.slotGuideGlowMat.clone();
      const glowBar = new THREE.Mesh(glowGeo, glowMat);
      glowBar.position.set(cx, centerY, -0.24);
      scene.add(glowBar);
      columnGuideLights.push(glowMat);

      const hitMesh = new THREE.Mesh(hitGeo, invisibleHitMat);
      hitMesh.position.set(cx, centerY, 0.25);
      hitMesh.userData.boardCol = c;
      scene.add(hitMesh);
      boardColumnHitBoxes.push(hitMesh);
    }

    addContactShadow(-frameWidth * 0.5 - 0.1, -2.33, -0.05, 0.95, 0.95);
    addContactShadow(frameWidth * 0.5 + 0.1, -2.33, -0.05, 0.95, 0.95);
  }

  function buildChutesAndSpringTrays() {
    const springPts = [];
    const turns = 4.5;
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const ang = t * Math.PI * 2 * turns;
      springPts.push(
        new THREE.Vector3(
          Math.cos(ang) * 0.17,
          t * 0.42,
          Math.sin(ang) * 0.17
        )
      );
    }
    const springCurve = new THREE.CatmullRomCurve3(springPts);
    const springGeo = new THREE.TubeGeometry(springCurve, 52, 0.03, 12, false);

    const trayShape = createRoundedRectShape(1.14, 0.13, 0.05);
    const trayGeo = new THREE.ExtrudeGeometry(trayShape, {
      depth: 0.76,
      bevelEnabled: true,
      bevelThickness: 0.024,
      bevelSize: 0.024,
      bevelSegments: 3
    });
    trayGeo.center();

    ['chute_center', 'chute_left', 'chute_right'].forEach(function (cid) {
      const src = SimMod.SUPPLY_SOURCES[cid];

      const hopperPts = [
        new THREE.Vector2(0.44, 0.0),
        new THREE.Vector2(0.5, 0.46),
        new THREE.Vector2(0.62, 0.82)
      ];
      const hopper = new THREE.Mesh(
        new THREE.LatheGeometry(hopperPts, 24),
        materials.darkCastIronMat
      );
      hopper.position.set(src.spawnX, 4.56, src.spawnZ);
      hopper.castShadow = true;
      scene.add(hopper);

      const brassRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.45, 0.042, 14, 24),
        materials.agedBrassMat
      );
      brassRim.rotation.x = Math.PI * 0.5;
      brassRim.position.set(src.spawnX, 4.56, src.spawnZ);
      scene.add(brassRim);

      if (cid !== 'chute_center') {
        const shutter = new THREE.Mesh(
          new THREE.CylinderGeometry(0.43, 0.43, 0.075, 24),
          materials.agedBrassMat
        );
        shutter.position.set(src.spawnX, 4.54, src.spawnZ);
        scene.add(shutter);
        shutterDoors[cid] = shutter;
      }

      const bracketArm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.068, 0.085, 1.35, 16),
        materials.darkCastIronMat
      );
      bracketArm.rotation.x = Math.PI * 0.5;
      bracketArm.position.set(src.trayX, src.trayY - 0.46, src.trayZ - 0.58);
      scene.add(bracketArm);

      const springMesh = new THREE.Mesh(springGeo, materials.agedBrassMat);
      springMesh.position.set(src.trayX, src.trayY - 0.46, src.trayZ);
      scene.add(springMesh);

      const trayGroup = new THREE.Group();
      trayGroup.position.set(src.trayX, src.trayY, src.trayZ);

      const woodPad = new THREE.Mesh(trayGeo, materials.oakWoodMat);
      woodPad.castShadow = true;
      woodPad.receiveShadow = true;
      trayGroup.add(woodPad);

      const rubberTop = new THREE.Mesh(trayGeo, materials.rubberBeltMat);
      rubberTop.scale.set(0.92, 0.45, 0.88);
      rubberTop.position.y = 0.065;
      trayGroup.add(rubberTop);

      scene.add(trayGroup);
      trayRigs[cid] = {
        group: trayGroup,
        spring: springMesh,
        baseY: src.trayY
      };
    });
  }

  function buildConveyorBelts() {
    const beltTrackShape = createRoundedRectShape(2.25, 0.21, 0.095);
    const beltTrackGeo = new THREE.ExtrudeGeometry(beltTrackShape, {
      depth: 0.76,
      bevelEnabled: true,
      bevelThickness: 0.028,
      bevelSize: 0.028,
      bevelSegments: 3
    });
    beltTrackGeo.center();

    ['belt_left', 'belt_right'].forEach(function (bid) {
      const src = SimMod.SUPPLY_SOURCES[bid];
      const cx = (src.spawnX + src.stopX) * 0.5;
      const group = new THREE.Group();
      group.position.set(cx, src.beltY - 0.12, src.beltZ);

      const beltMatClone = materials.rubberBeltMat.clone();
      beltMatClone.map = materials.rubberBeltMat.map.clone();
      beltMatClone.map.needsUpdate = true;

      const beltBody = new THREE.Mesh(beltTrackGeo, beltMatClone);
      beltBody.castShadow = true;
      beltBody.receiveShadow = true;
      group.add(beltBody);

      [-0.42, 0.42].forEach(function (sz) {
        const rail = new THREE.Mesh(
          new THREE.CylinderGeometry(0.058, 0.058, 2.3, 16),
          materials.agedBrassMat
        );
        rail.rotation.z = Math.PI * 0.5;
        rail.position.set(0, 0.08, sz);
        group.add(rail);
      });

      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.14, 3.5, 20),
        materials.darkCastIronMat
      );
      leg.position.set(src.dir > 0 ? -0.55 : 0.55, -1.78, 0);
      leg.castShadow = true;
      group.add(leg);
      addContactShadow(
        cx + (src.dir > 0 ? -0.55 : 0.55),
        -2.33,
        src.beltZ,
        0.95,
        0.95
      );

      const damper = new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.17, 0.32, 20),
        materials.agedBrassMat
      );
      damper.rotation.x = Math.PI * 0.5;
      damper.position.set(src.dir > 0 ? 0.92 : -0.92, 0.32, 0.32);
      group.add(damper);

      scene.add(group);
      beltRigs[bid] = {
        group: group,
        beltMat: beltMatClone,
        damper: damper,
        dir: src.dir
      };
    });
  }

  function buildHydraulicPressAndCompletedTank() {
    pressBarGroup = new THREE.Group();
    pressBarGroup.position.set(0, SimMod.BOARD_ORIGIN_Y, 0.36);

    const barShape = createRoundedRectShape(COLS * CELL + 0.16, 0.32, 0.065);
    const barGeo = new THREE.ExtrudeGeometry(barShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.028,
      bevelSize: 0.028,
      bevelSegments: 3
    });
    barGeo.center();
    const pressBeam = new THREE.Mesh(barGeo, materials.agedBrassMat);
    pressBeam.castShadow = true;
    pressBarGroup.add(pressBeam);

    [-2.16, 2.16].forEach(function (px) {
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.1, 0.65, 20),
        materials.brushedSteelMat
      );
      cyl.rotation.x = Math.PI * 0.5;
      cyl.position.set(px, 0, 0.26);
      pressBarGroup.add(cyl);
    });
    scene.add(pressBarGroup);

    // 完成ブロック層ストック槽（背面スロット直下 y = -2.30 .. -1.14）
    completedTankGroup = new THREE.Group();
    completedTankGroup.position.set(0, -1.74, -0.04);
    scene.add(completedTankGroup);

    const tankW = COLS * CELL + 0.22;
    const tankH = 1.18;
    [
      [-tankW * 0.5, -0.32],
      [tankW * 0.5, -0.32],
      [-tankW * 0.5, 0.32],
      [tankW * 0.5, 0.32]
    ].forEach(function (pt) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.062, 0.072, tankH, 18),
        materials.agedBrassMat
      );
      post.position.set(pt[0], 0, pt[1]);
      post.castShadow = true;
      completedTankGroup.add(post);
    });

    const glassShape = createRoundedRectShape(tankW - 0.08, tankH - 0.08, 0.04);
    const glassGeo = new THREE.ExtrudeGeometry(glassShape, {
      depth: 0.03,
      bevelEnabled: false
    });
    glassGeo.center();
    const frontGlass = new THREE.Mesh(glassGeo, materials.temperedGlassMat);
    frontGlass.position.set(0, 0, 0.32);
    completedTankGroup.add(frontGlass);

    addContactShadow(0, -2.33, -0.04, tankW + 0.45, 1.1);
  }

  function buildInstancedDetails() {
    const dummy = new THREE.Object3D();

    const rivetPts = [
      new THREE.Vector2(0.0, 0.04),
      new THREE.Vector2(0.036, 0.034),
      new THREE.Vector2(0.05, 0.014),
      new THREE.Vector2(0.052, 0.0)
    ];
    const rivetGeo = new THREE.LatheGeometry(rivetPts, 14);
    rivetGeo.rotateX(Math.PI * 0.5);

    const rivetCoords = [];
    for (let c = 0; c <= COLS; c++) {
      const rx = SimMod.BOARD_ORIGIN_X + (c - 0.5) * CELL;
      for (let r = 0; r < 14; r++) {
        const ry = -0.95 + r * 0.36;
        rivetCoords.push({ x: rx, y: ry, z: 0.2, rx: 0, ry: 0 });
      }
    }
    for (let i = 0; i < 42; i++) {
      const bx = -4.6 + (i / 41) * 9.2;
      rivetCoords.push({ x: bx, y: 5.42, z: 0.75, rx: 0, ry: 0 });
    }
    for (let i = 0; i < 21; i++) {
      const cx = -2.1 + (i / 20) * 4.2;
      rivetCoords.push({ x: cx, y: -1.14, z: 0.29, rx: 0, ry: 0 });
    }

    const rivetInst = new THREE.InstancedMesh(
      rivetGeo,
      materials.agedBrassMat,
      rivetCoords.length
    );
    rivetCoords.forEach(function (rc, idx) {
      dummy.position.set(rc.x, rc.y, rc.z);
      dummy.rotation.set(rc.rx, rc.ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      rivetInst.setMatrixAt(idx, dummy.matrix);
    });
    rivetInst.instanceMatrix.needsUpdate = true;
    scene.add(rivetInst);

    const rollerGeo = new THREE.CylinderGeometry(0.082, 0.082, 0.8, 18);
    rollerGeo.rotateX(Math.PI * 0.5);

    ['belt_left', 'belt_right'].forEach(function (bid) {
      const src = SimMod.SUPPLY_SOURCES[bid];
      const cx = (src.spawnX + src.stopX) * 0.5;
      for (let i = 0; i < 16; i++) {
        const lx = cx - 1.02 + (i / 15) * 2.04;
        rollerTransforms.push({
          x: lx,
          y: src.beltY - 0.12,
          z: src.beltZ,
          dir: src.dir
        });
      }
    });

    rollerInstancedMesh = new THREE.InstancedMesh(
      rollerGeo,
      materials.brushedSteelMat,
      rollerTransforms.length
    );
    rollerTransforms.forEach(function (rt, idx) {
      dummy.position.set(rt.x, rt.y, rt.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      rollerInstancedMesh.setMatrixAt(idx, dummy.matrix);
    });
    rollerInstancedMesh.instanceMatrix.needsUpdate = true;
    scene.add(rollerInstancedMesh);

    const finShape = createRoundedRectShape(0.08, 0.5, 0.02);
    const finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2
    });
    finGeo.center();

    const finCoords = [];
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 14; i++) {
        finCoords.push({
          x: side * 4.86,
          y: -1.2 + (i % 7) * 0.58,
          z: 0.2 + Math.floor(i / 7) * 1.65,
          ry: side * Math.PI * 0.5
        });
      }
      for (let j = 0; j < 14; j++) {
        finCoords.push({
          x: side * (2.58 + (j % 7) * 0.24),
          y: -2.28,
          z: 2.65 + Math.floor(j / 7) * 0.28,
          ry: 0
        });
      }
    }

    const finInst = new THREE.InstancedMesh(
      finGeo,
      materials.darkCastIronMat,
      finCoords.length
    );
    finCoords.forEach(function (fc, idx) {
      dummy.position.set(fc.x, fc.y, fc.z);
      dummy.rotation.set(0, fc.ry, 0);
      dummy.updateMatrix();
      finInst.setMatrixAt(idx, dummy.matrix);
    });
    finInst.instanceMatrix.needsUpdate = true;
    scene.add(finInst);
  }

  function buildForegroundConsoleAndSwitches() {
    // 画面下部左右の作業コンソールポッド（中央のストック槽を遮らず、消音ホーンと赤丸リセットスイッチを手元に提示）
    [-1, 1].forEach(function (sideSign) {
      const podShape = createRoundedRectShape(1.45, 0.36, 0.09);
      const podGeo = new THREE.ExtrudeGeometry(podShape, {
        depth: 1.15,
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.04,
        bevelSegments: 4
      });
      podGeo.center();

      const podMesh = new THREE.Mesh(podGeo, materials.oakWoodMat);
      podMesh.position.set(sideSign * 2.35, -0.52, 4.95);
      podMesh.rotation.x = 0.18;
      podMesh.rotation.y = -sideSign * 0.16;
      podMesh.castShadow = true;
      podMesh.receiveShadow = true;
      scene.add(podMesh);
      addContactShadow(sideSign * 2.35, -2.33, 4.85, 1.8, 1.4);
    });

    // 左ポッド上：真鍮アコースティックホーン（タップで蓋が開閉し音声ミュート切替）
    const hornGroup = new THREE.Group();
    hornGroup.position.set(-2.22, -0.24, 4.72);
    hornGroup.rotation.set(-0.32, 0.32, 0);

    const hornPts = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const r = 0.055 + Math.pow(t, 2.3) * 0.23;
      hornPts.push(new THREE.Vector2(r, t * 0.44));
    }
    const hornBell = new THREE.Mesh(
      new THREE.LatheGeometry(hornPts, 28),
      materials.agedBrassMat
    );
    hornBell.castShadow = true;
    hornBell.userData.switchAction = 'TOGGLE_MUTE';
    hornGroup.add(hornBell);

    const hornBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.18, 0.12, 24),
      materials.darkCastIronMat
    );
    hornBase.userData.switchAction = 'TOGGLE_MUTE';
    hornGroup.add(hornBase);

    const flapPivot = new THREE.Group();
    flapPivot.position.set(0.27, 0.44, 0);
    const flapDisk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.03, 24),
      materials.agedBrassMat
    );
    flapDisk.position.set(-0.27, 0.015, 0);
    flapDisk.userData.switchAction = 'TOGGLE_MUTE';
    flapPivot.add(flapDisk);
    flapPivot.rotation.z = -1.15;
    hornGroup.add(flapPivot);
    hornFlapMesh = flapPivot;

    scene.add(hornGroup);
    hornClickableMeshes = [hornBell, hornBase, flapDisk];

    // 右ポッド上：赤い丸頭プッシュスイッチ（無地キノコ型リセットボタン）
    const resetGroup = new THREE.Group();
    resetGroup.position.set(2.22, -0.26, 4.72);
    resetGroup.rotation.set(0.22, -0.24, 0);

    const collarPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.25, 0.0),
      new THREE.Vector2(0.23, 0.13),
      new THREE.Vector2(0.17, 0.15)
    ];
    const resetCollar = new THREE.Mesh(
      new THREE.LatheGeometry(collarPts, 28),
      materials.agedBrassMat
    );
    resetCollar.userData.switchAction = 'RESET_GAME';
    resetGroup.add(resetCollar);

    const capPts = [
      new THREE.Vector2(0.0, 0.26),
      new THREE.Vector2(0.14, 0.25),
      new THREE.Vector2(0.22, 0.19),
      new THREE.Vector2(0.22, 0.11),
      new THREE.Vector2(0.14, 0.09)
    ];
    resetCapMesh = new THREE.Mesh(
      new THREE.LatheGeometry(capPts, 28),
      materials.resetCapMat
    );
    resetCapMesh.position.y = 0.06;
    resetCapMesh.castShadow = true;
    resetCapMesh.userData.switchAction = 'RESET_GAME';
    resetGroup.add(resetCapMesh);

    scene.add(resetGroup);
    resetClickableMeshes = [resetCollar, resetCapMesh];
  }

  function buildFirstPersonDualArms() {
    const fingerShape = new THREE.Shape();
    fingerShape.moveTo(0, -0.06);
    fingerShape.lineTo(0.12, -0.05);
    fingerShape.quadraticCurveTo(0.17, 0.2, 0.07, 0.48);
    fingerShape.lineTo(-0.03, 0.44);
    fingerShape.quadraticCurveTo(0.03, 0.2, -0.02, -0.04);
    fingerShape.closePath();

    const fingerGeo = new THREE.ExtrudeGeometry(fingerShape, {
      depth: 0.2,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 3
    });
    fingerGeo.center();

    const padShape = createRoundedRectShape(0.045, 0.28, 0.018);
    const padGeo = new THREE.ExtrudeGeometry(padShape, {
      depth: 0.17,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2
    });
    padGeo.center();

    [-1, 1].forEach(function (sideSign, armIdx) {
      const shoulderAnchor = new THREE.Vector3(sideSign * 1.92, -0.58, 5.45);

      const mountBase = new THREE.Mesh(
        new THREE.SphereGeometry(0.25, 24, 18),
        materials.agedBrassMat
      );
      mountBase.position.copy(shoulderAnchor);
      scene.add(mountBase);

      const upperArm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.115, 0.14, 1.0, 24),
        materials.darkCastIronMat
      );
      upperArm.castShadow = true;
      scene.add(upperArm);

      const elbowSphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.175, 24, 18),
        materials.agedBrassMat
      );
      elbowSphere.castShadow = true;
      scene.add(elbowSphere);

      const foreArm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.11, 1.0, 24),
        materials.brushedSteelMat
      );
      foreArm.castShadow = true;
      scene.add(foreArm);

      const handGroup = new THREE.Group();
      handGroup.userData.armIndex = armIdx;

      const wristBall = new THREE.Mesh(
        new THREE.SphereGeometry(0.165, 24, 18),
        materials.agedBrassMat
      );
      wristBall.userData.armIndex = armIdx;
      handGroup.add(wristBall);

      const spreaderBar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 1.3, 20),
        materials.brushedSteelMat
      );
      spreaderBar.rotation.z = Math.PI * 0.5;
      spreaderBar.position.set(0, 0.04, -0.16);
      spreaderBar.userData.armIndex = armIdx;
      handGroup.add(spreaderBar);

      const leftJaw = new THREE.Group();
      const leftFinger = new THREE.Mesh(fingerGeo, materials.brushedSteelMat);
      leftFinger.rotation.y = Math.PI * 0.5;
      leftFinger.rotation.x = -0.35;
      leftFinger.castShadow = true;
      leftFinger.userData.armIndex = armIdx;
      leftJaw.add(leftFinger);

      const leftPad = new THREE.Mesh(padGeo, materials.rubberBeltMat);
      leftPad.rotation.x = -0.35;
      leftPad.position.set(0.055, 0.02, -0.02);
      leftPad.userData.armIndex = armIdx;
      leftJaw.add(leftPad);

      const rightJaw = new THREE.Group();
      const rightFinger = new THREE.Mesh(fingerGeo, materials.brushedSteelMat);
      rightFinger.rotation.y = -Math.PI * 0.5;
      rightFinger.rotation.x = -0.35;
      rightFinger.castShadow = true;
      rightFinger.userData.armIndex = armIdx;
      rightJaw.add(rightFinger);

      const rightPad = new THREE.Mesh(padGeo, materials.rubberBeltMat);
      rightPad.rotation.x = -0.35;
      rightPad.position.set(-0.055, 0.02, -0.02);
      rightPad.userData.armIndex = armIdx;
      rightJaw.add(rightPad);

      handGroup.add(leftJaw);
      handGroup.add(rightJaw);
      scene.add(handGroup);

      armRigs.push({
        shoulder: shoulderAnchor,
        upperArm: upperArm,
        elbow: elbowSphere,
        foreArm: foreArm,
        handGroup: handGroup,
        spreaderBar: spreaderBar,
        leftJaw: leftJaw,
        rightJaw: rightJaw
      });
    });
  }

  function updateArmRigVisual(armIdx, armSim) {
    const rig = armRigs[armIdx];
    const sideSign = armIdx === 0 ? -1 : 1;
    const S = rig.shoulder;
    const H = new THREE.Vector3(armSim.pos.x, armSim.pos.y, armSim.pos.z);

    const mid = S.clone().add(H).multiplyScalar(0.5);
    const dist = S.distanceTo(H);
    const bend = Math.sqrt(Math.max(0.08, 2.55 - Math.min(dist * 0.48, 2.4)));
    const E = mid.add(
      new THREE.Vector3(sideSign * 0.48 * bend, -0.46 * bend, 0.16)
    );

    orientLimbCylinder(rig.upperArm, S, E);
    rig.elbow.position.copy(E);
    orientLimbCylinder(rig.foreArm, E, H);

    rig.handGroup.position.copy(H);
    const heldCount = sim.getHeldCount();
    const tiltZ =
      heldCount === 2 && armSim.heldPieceId !== null
        ? Math.sin(armSim.swayPhase) * 0.14
        : (H.x - S.x) * -0.08;
    rig.handGroup.rotation.set(0.18, (S.x - H.x) * 0.11, tiltZ);

    const halfGap = clampVal(armSim.jawGap * 0.5, 0.22, 1.32);
    rig.spreaderBar.scale.y = clampVal((halfGap * 2 + 0.2) / 1.3, 0.46, 1.9);
    rig.leftJaw.position.set(-halfGap, 0.06, -0.2);
    rig.rightJaw.position.set(halfGap, 0.06, -0.2);

    const pinchAngle = armSim.heldPieceId !== null ? 0.14 : -0.11;
    rig.leftJaw.rotation.z = -pinchAngle;
    rig.rightJaw.rotation.z = pinchAngle;
  }

  const upAxis = new THREE.Vector3(0, 1, 0);
  const limbDir = new THREE.Vector3();
  function orientLimbCylinder(mesh, pA, pB) {
    const mid = pA.clone().add(pB).multiplyScalar(0.5);
    const len = Math.max(0.05, pA.distanceTo(pB));
    mesh.position.copy(mid);
    mesh.scale.set(1, len, 1);
    limbDir.subVectors(pB, pA).normalize();
    mesh.quaternion.setFromUnitVectors(upAxis, limbDir);
  }

  function syncSimulationToScene(dt) {
    const activeIds = new Set();
    for (let i = 0; i < sim.pieces.length; i++) {
      const p = sim.pieces[i];
      activeIds.add(p.id);

      let entry = pieceMeshes.get(p.id);
      if (entry && entry.signature !== p.cellsSignature) {
        scene.remove(entry.group);
        entry.mat.dispose();
        pieceMeshes.delete(p.id);
        entry = null;
      }
      if (!entry) {
        entry = createPieceMeshGroup(p);
        scene.add(entry.group);
        pieceMeshes.set(p.id, entry);
      }

      entry.group.position.set(p.pos.x, p.pos.y, p.pos.z);
      entry.group.rotation.set(p.rot.x, p.rot.y, p.rot.z);

      if (p.mode === 'BOARD_UNSTABLE') {
        const pulse = 0.24 + 0.16 * Math.sin(sim.time * 9.0 + p.id);
        entry.mat.emissive.setHex(0x7a2a08);
        entry.mat.emissiveIntensity = p.braced ? 0.15 : pulse;
      } else if (p.mode === 'HELD') {
        entry.mat.emissive.setHex(0x2a2418);
        entry.mat.emissiveIntensity = 0.22;
      } else if (p.mode === 'TRAY_REST' && !sim.started) {
        // 最初の1個が待っていることを文字・矢印ゼロで穏やかな光沢脈動だけで伝える
        entry.mat.emissive.setHex(0x1f3a36);
        entry.mat.emissiveIntensity = 0.22 + 0.14 * Math.sin(sim.time * 3.5);
      } else {
        entry.mat.emissive.setHex(0x000000);
        entry.mat.emissiveIntensity = 0.0;
      }
    }

    pieceMeshes.forEach(function (entry, pid) {
      if (!activeIds.has(pid)) {
        scene.remove(entry.group);
        entry.mat.dispose();
        pieceMeshes.delete(pid);
      }
    });

    while (completedLayerMeshes.length < sim.completedLayers.length) {
      const idx = completedLayerMeshes.length;
      const layerData = sim.completedLayers[idx];
      const slabGroup = buildCompletedLayerSlab(layerData);
      completedTankGroup.add(slabGroup);
      completedLayerMeshes.push(slabGroup);
    }

    const totalLayers = completedLayerMeshes.length;
    const layerThickness = 0.145;
    const visibleCapacity = 7;
    const sinkOffset =
      totalLayers > visibleCapacity
        ? (totalLayers - visibleCapacity) * layerThickness
        : 0;
    for (let i = 0; i < totalLayers; i++) {
      const yLocal = -0.48 + i * layerThickness - sinkOffset;
      completedLayerMeshes[i].position.y = yLocal;
      completedLayerMeshes[i].visible = yLocal >= -0.58;
    }

    updateArmRigVisual(0, sim.arms[0]);
    updateArmRigVisual(1, sim.arms[1]);

    Object.keys(trayRigs).forEach(function (cid) {
      const tr = trayRigs[cid];
      const defl = sim.trays[cid].deflection;
      tr.group.position.y = tr.baseY + defl;
      const springScaleY = clampVal((0.46 + defl) / 0.42, 0.35, 1.35);
      tr.spring.scale.set(1, springScaleY, 1);
    });

    ['chute_left', 'chute_right'].forEach(function (cid) {
      const door = shutterDoors[cid];
      if (!door) return;
      const openTarget =
        sim.stage >= 2 ? (cid === 'chute_left' ? -0.82 : 0.82) : 0;
      const baseX = SimMod.SUPPLY_SOURCES[cid].spawnX;
      door.position.x +=
        (baseX + openTarget - door.position.x) * Math.min(1, dt * 5.0);
    });

    ['belt_left', 'belt_right'].forEach(function (bid) {
      const rig = beltRigs[bid];
      const bSim = sim.belts[bid];
      rig.beltMat.map.offset.x = -bSim.phase * rig.dir * 0.35;
      rig.damper.position.z = 0.32 - bSim.damperStroke * 0.26;
    });

    if (rollerInstancedMesh && sim.stage >= 3) {
      const dummy = new THREE.Object3D();
      const rotPhase = sim.belts.belt_left.phase * 4.5;
      for (let i = 0; i < rollerTransforms.length; i++) {
        const rt = rollerTransforms[i];
        dummy.position.set(rt.x, rt.y, rt.z);
        dummy.rotation.set(0, 0, -rotPhase * rt.dir);
        dummy.updateMatrix();
        rollerInstancedMesh.setMatrixAt(i, dummy.matrix);
      }
      rollerInstancedMesh.instanceMatrix.needsUpdate = true;
    }

    if (pressBarGroup) {
      const st = sim.hydraulicPress.stroke;
      pressBarGroup.position.z = 0.36 - Math.sin(st * Math.PI) * 0.4;
      pressBarGroup.position.y =
        SimMod.BOARD_ORIGIN_Y - Math.sin(st * Math.PI) * 0.22;
    }

    const activeHeld = sim.getHeldCount() > 0;
    let highlightStart = -1;
    let highlightEnd = -1;
    if (sim.dragState.active) {
      const arm = sim.arms[sim.dragState.armIndex];
      const p =
        arm && arm.heldPieceId ? sim.getPieceById(arm.heldPieceId) : null;
      const w = p ? p.width : 1;
      highlightStart = sim.dragState.hoverCol;
      highlightEnd = highlightStart + w - 1;
    }
    for (let c = 0; c < COLS; c++) {
      const inSpan = c >= highlightStart && c <= highlightEnd;
      const targetIntensity = inSpan ? 1.05 : activeHeld ? 0.22 : 0.04;
      columnGuideLights[c].emissiveIntensity +=
        (targetIntensity - columnGuideLights[c].emissiveIntensity) *
        Math.min(1, dt * 12.0);
    }

    const tempoFactor = sim.stage === 1 ? 1.0 : sim.stage === 2 ? 2.1 : 3.6;
    if (beaconGroup) {
      const refl = beaconGroup.userData.reflector;
      refl.rotation.y += dt * 2.8 * tempoFactor;
      if (sim.overloaded) {
        materials.beaconLensMat.emissive.setHex(0xd92614);
        beaconPointLight.color.setHex(0xff3b1f);
        beaconPointLight.intensity = 1.1 + 0.75 * Math.sin(sim.time * 10.0);
      } else {
        materials.beaconLensMat.emissive.setHex(0xd97214);
        beaconPointLight.color.setHex(0xff9424);
        beaconPointLight.intensity =
          0.78 + 0.35 * Math.sin(refl.rotation.y * 2.0) * (sim.stage * 0.45);
      }
    }

    steamPistons.forEach(function (sp) {
      const stroke = Math.sin(sim.time * 2.4 * tempoFactor + sp.phaseOffset);
      sp.rod.position.y = -0.5 + stroke * 0.17;
    });

    if (coolantWaterMesh) {
      materials.coolantWaterMat.map.offset.x = Math.sin(sim.time * 0.35) * 0.08;
      materials.coolantWaterMat.bumpMap.offset.y = sim.time * 0.04;
    }

    if (hornFlapMesh) {
      const targetAngle = audio.muted ? 0.0 : -1.15;
      hornFlapMesh.rotation.z +=
        (targetAngle - hornFlapMesh.rotation.z) * Math.min(1, dt * 12.0);
    }

    if (resetCapMesh) {
      if (sim.overloaded) {
        materials.resetCapMat.emissiveIntensity =
          0.85 + 0.65 * Math.sin(sim.time * 7.5);
      } else {
        materials.resetCapMat.emissiveIntensity = 0.34;
      }
      resetCapMesh.position.y +=
        (0.06 - resetCapMesh.position.y) * Math.min(1, dt * 10.0);
    }
  }

  function buildCompletedLayerSlab(layerRecord) {
    const group = new THREE.Group();
    const cellShape = createRoundedRectShape(CELL * 0.94, 0.125, 0.028);
    const cellGeo = new THREE.ExtrudeGeometry(cellShape, {
      depth: 0.54,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.014,
      bevelSegments: 2
    });
    cellGeo.center();

    for (let c = 0; c < COLS; c++) {
      const cellInfo = layerRecord.cells[c];
      const mat =
        materials.resinByColor[cellInfo.colorKey] || materials.resinIvoryMat;
      const m = new THREE.Mesh(cellGeo, mat);
      m.position.set(SimMod.colToWorldX(c, 1), 0, 0);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
    return group;
  }

  function updateDynamicCamera(dt) {
    const heldCount = sim.getHeldCount();
    let targetX = camCtrl.orbitYaw * 1.55;
    let targetY = 1.52 + camCtrl.orbitPitch * 0.95;
    let targetZ = 7.55;
    let lookX = camCtrl.orbitYaw * 1.95;
    let lookY = 1.28 + camCtrl.orbitPitch * 1.2;
    let lookZ = 0.05;
    let targetRoll = 0;

    if (sim.dragState.active) {
      targetX += clampVal(sim.dragState.pointerX * 0.36, -1.15, 1.15);
      targetY += clampVal((sim.dragState.pointerY - 1.2) * 0.25, -0.5, 0.6);
      targetZ = 6.55;
      lookX += sim.dragState.pointerX * 0.48;
      lookY += (sim.dragState.pointerY - 1.1) * 0.3;
      targetRoll = clampVal(-sim.dragState.pointerX * 0.022, -0.05, 0.05);
    } else if (heldCount === 2) {
      targetY -= 0.16;
      targetZ = 7.15;
      targetRoll = Math.sin(sim.arms[0].swayPhase) * 0.024;
      targetX += Math.sin(sim.arms[0].swayPhase) * 0.09;
    } else if (heldCount === 1) {
      const armIdx = sim.arms[0].heldPieceId !== null ? 0 : 1;
      targetX += armIdx === 0 ? -0.2 : 0.2;
      targetZ = 7.22;
    }

    targetY += Math.sin(sim.time * 1.4) * 0.025;

    const lerpRate = Math.min(1, dt * 6.5);
    camCtrl.pos.x += (targetX - camCtrl.pos.x) * lerpRate;
    camCtrl.pos.y += (targetY - camCtrl.pos.y) * lerpRate;
    camCtrl.pos.z += (targetZ - camCtrl.pos.z) * lerpRate;

    camCtrl.look.x += (lookX - camCtrl.look.x) * lerpRate;
    camCtrl.look.y += (lookY - camCtrl.look.y) * lerpRate;
    camCtrl.look.z += (lookZ - camCtrl.look.z) * lerpRate;
    camCtrl.roll += (targetRoll - camCtrl.roll) * lerpRate;

    camera.position.copy(camCtrl.pos);
    camera.lookAt(camCtrl.look);
    camera.rotation.z += camCtrl.roll;
  }

  function processSimAudioAndEvents(events) {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'PIECE_GRABBED') {
        audio.playClampGrab(ev.heldCount);
      } else if (ev.type === 'ROW_COMPRESSED') {
        audio.playPressCompress();
      } else if (
        ev.type === 'PIECE_PLACED_STABLE' ||
        ev.type === 'PIECE_PUSH_LOCKED'
      ) {
        if (!ev.compressedRows) audio.playSlotLock(true);
      } else if (
        ev.type === 'PIECE_PLACED_UNSTABLE' ||
        ev.type === 'PIECE_PUSH_BRACED'
      ) {
        audio.playSlotLock(false);
      } else if (
        ev.type === 'PIECE_DROPPED' ||
        ev.type === 'CHAIN_COLLAPSE' ||
        ev.type === 'PILE_ACCUMULATED'
      ) {
        audio.playTumbleDrop();
      } else if (ev.type === 'STAGE_CHANGED') {
        audio.playStageShift();
      }
    }
  }

  function updateRaycasterFromEvent(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    ndcVec.x = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    ndcVec.y = -((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
    raycaster.setFromCamera(ndcVec, camera);
  }

  function projectPointerToBoardPlane(e) {
    updateRaycasterFromEvent(e);
    if (raycaster.ray.intersectPlane(dragPlane, planeHitVec)) {
      return { x: planeHitVec.x, y: planeHitVec.y };
    }
    return { x: 0, y: 1.2 };
  }

  function resetWholeScene() {
    while (completedLayerMeshes.length > 0) {
      const m = completedLayerMeshes.pop();
      completedTankGroup.remove(m);
    }
    pieceMeshes.forEach(function (entry) {
      scene.remove(entry.group);
      entry.mat.dispose();
    });
    pieceMeshes.clear();

    sim.reset((sim.seed + 104729) >>> 0);
    camCtrl.orbitYaw = 0;
    camCtrl.orbitPitch = 0;
  }

  function bindPointerEvents(canvas) {
    canvas.addEventListener('pointerdown', function (e) {
      if (pointerState.isDown) return;
      audio.unlock();

      pointerState.isDown = true;
      pointerState.pointerId = e.pointerId;
      pointerState.downClientX = e.clientX;
      pointerState.downClientY = e.clientY;
      pointerState.lastClientX = e.clientX;
      pointerState.lastClientY = e.clientY;
      pointerState.lastMoveTime = performance.now();
      pointerState.movedDistPx = 0;
      pointerState.grabbedOnDownPieceId = null;
      pointerState.grabbedFreshOnDown = false;
      pointerState.activeArmIndex = -1;
      pointerState.switchAction = null;

      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (err) {}

      updateRaycasterFromEvent(e);

      const switchHits = raycaster.intersectObjects(
        hornClickableMeshes.concat(resetClickableMeshes),
        false
      );
      if (switchHits.length > 0) {
        pointerState.mode = 'SWITCH_TAP';
        pointerState.switchAction = switchHits[0].object.userData.switchAction;
        if (pointerState.switchAction === 'RESET_GAME' && resetCapMesh) {
          resetCapMesh.position.y = -0.02;
        }
        return;
      }

      const pieceRoots = [];
      pieceMeshes.forEach(function (entry) {
        pieceRoots.push(entry.group);
      });
      const pieceHits = raycaster.intersectObjects(pieceRoots, true);
      if (pieceHits.length > 0) {
        const pid = pieceHits[0].object.userData.pieceId;
        const p = sim.getPieceById(pid);
        if (p) {
          if (p.mode === 'HELD') {
            const wp = projectPointerToBoardPlane(e);
            pointerState.mode = 'DRAG_HELD';
            pointerState.activeArmIndex = p.heldByArm;
            sim.beginDrag(p.heldByArm, wp.x, wp.y);
            return;
          } else if (
            p.mode === 'TRAY_REST' ||
            p.mode === 'CHUTE_FALL' ||
            p.mode === 'BELT_CARRY'
          ) {
            const grabRes = sim.grabPiece(p.id);
            if (grabRes.ok) {
              pointerState.mode = 'GRAB_OR_DRAG_PIECE';
              pointerState.grabbedOnDownPieceId = p.id;
              pointerState.grabbedFreshOnDown = true;
              pointerState.activeArmIndex = grabRes.armIndex;
              return;
            }
          } else if (p.mode === 'BOARD_UNSTABLE') {
            sim.pushUnstablePiece(p.id);
            pointerState.mode = 'NONE';
            return;
          }
        }
      }

      const armRoots = [armRigs[0].handGroup, armRigs[1].handGroup];
      const armHits = raycaster.intersectObjects(armRoots, true);
      if (armHits.length > 0) {
        const aIdx = armHits[0].object.userData.armIndex;
        if (aIdx !== undefined && sim.arms[aIdx].heldPieceId !== null) {
          const wp = projectPointerToBoardPlane(e);
          pointerState.mode = 'DRAG_HELD';
          pointerState.activeArmIndex = aIdx;
          sim.beginDrag(aIdx, wp.x, wp.y);
          return;
        }
      }

      const colHits = raycaster.intersectObjects(boardColumnHitBoxes, false);
      if (colHits.length > 0 && sim.getHeldCount() > 0) {
        const wp = projectPointerToBoardPlane(e);
        const chosenArm =
          sim.arms[0].heldPieceId !== null && sim.arms[1].heldPieceId !== null
            ? wp.x <= 0
              ? 0
              : 1
            : sim.arms[0].heldPieceId !== null
            ? 0
            : 1;
        pointerState.mode = 'DRAG_HELD';
        pointerState.activeArmIndex = chosenArm;
        sim.beginDrag(chosenArm, wp.x, wp.y);
        return;
      }

      pointerState.mode = 'ORBIT_VIEW';
    });

    canvas.addEventListener('pointermove', function (e) {
      if (!pointerState.isDown || e.pointerId !== pointerState.pointerId) return;

      const now = performance.now();
      const dtMove = Math.max((now - pointerState.lastMoveTime) * 0.001, 0.005);
      const dxPx = e.clientX - pointerState.lastClientX;
      const dyPx = e.clientY - pointerState.lastClientY;
      pointerState.movedDistPx += Math.hypot(dxPx, dyPx);
      pointerState.lastClientX = e.clientX;
      pointerState.lastClientY = e.clientY;
      pointerState.lastMoveTime = now;

      if (
        pointerState.mode === 'GRAB_OR_DRAG_PIECE' &&
        pointerState.movedDistPx > 18
      ) {
        const wp = projectPointerToBoardPlane(e);
        pointerState.mode = 'DRAG_HELD';
        sim.beginDrag(pointerState.activeArmIndex, wp.x, wp.y);
      } else if (pointerState.mode === 'DRAG_HELD') {
        const wp = projectPointerToBoardPlane(e);
        sim.updateDrag(wp.x, wp.y, dtMove);
      } else if (pointerState.mode === 'ORBIT_VIEW') {
        const vw = Math.max(window.innerWidth, 320);
        const vh = Math.max(window.innerHeight, 320);
        camCtrl.orbitYaw = clampVal(
          camCtrl.orbitYaw - (dxPx / vw) * 2.2,
          -0.95,
          0.95
        );
        camCtrl.orbitPitch = clampVal(
          camCtrl.orbitPitch + (dyPx / vh) * 1.6,
          -0.65,
          0.65
        );
      }
    });

    function onPointerFinish(e) {
      if (!pointerState.isDown || e.pointerId !== pointerState.pointerId) return;
      pointerState.isDown = false;

      if (pointerState.mode === 'SWITCH_TAP') {
        if (pointerState.movedDistPx < 36) {
          if (pointerState.switchAction === 'TOGGLE_MUTE') {
            audio.toggleMute();
          } else if (pointerState.switchAction === 'RESET_GAME') {
            audio.playSlotLock(true);
            resetWholeScene();
          }
        }
        pointerState.mode = 'NONE';
        return;
      }

      if (pointerState.mode === 'DRAG_HELD') {
        const wp = projectPointerToBoardPlane(e);
        const arm = sim.arms[pointerState.activeArmIndex];
        const heldPiece =
          arm && arm.heldPieceId !== null
            ? sim.getPieceById(arm.heldPieceId)
            : null;

        if (heldPiece) {
          if (Math.abs(wp.x) > 2.62 && wp.y < 2.5) {
            sim.releaseToColumn(
              wp.x < 0 ? -1 : COLS,
              undefined,
              pointerState.activeArmIndex
            );
          } else if (wp.y < 4.15) {
            const targetCol = SimMod.worldXToCol(wp.x, heldPiece.width);
            sim.releaseToColumn(
              targetCol,
              undefined,
              pointerState.activeArmIndex
            );
          } else {
            sim.dragState.active = false;
            arm.target.x = arm.restPos.x * 0.82;
            arm.target.y = 0.98;
            arm.target.z = 2.65;
          }
        }
      }

      pointerState.mode = 'NONE';
    }

    canvas.addEventListener('pointerup', onPointerFinish);
    canvas.addEventListener('pointercancel', onPointerFinish);
  }

  function onWindowResize() {
    const w = Math.max(window.innerWidth, 1);
    const h = Math.max(window.innerHeight, 1);
    const aspect = w / h;
    camera.fov = computeAdaptiveFov(aspect);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  function clampVal(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  window.addEventListener('load', init);
})();

/* ============================================================================
 * 【3D品質仕様 完了条件5】全マテリアル・使用マップ対応表
 * （単色ベタ塗りマテリアル不使用／全主要表面を実行時プロシージャルテクスチャで構成）
 * ----------------------------------------------------------------------------
 * マテリアル名            | 対象オブジェクト                         | 使用テクスチャサイズ | 使用マップ種別
 * ------------------------|------------------------------------------|----------------------|-----------------------------------------
 * ironFloorMat            | 筐体内部の鋳鉄チェッカー縞鋼板床（地面） | 1024×1024            | map, bumpMap, roughnessMap
 * brickWallMat            | 筐体左右・背面下部の工場レンガ内壁       | 512×512              | map, bumpMap, roughnessMap
 * oakWoodMat              | 手前作業台コンソール・受け皿木枠・縁木   | 512×512              | map, bumpMap, roughnessMap
 * brushedSteelMat         | 背面5×6スロット枠・両手アーム骨格・ローラー| 512×512            | map, bumpMap, roughnessMap
 * darkCastIronMat         | 天井梁・シュートホッパー・支柱・放熱フィン| 512×512             | map, bumpMap, roughnessMap
 * agedBrassMat            | 蒸気シリンダー・油圧プレス・ホーン・リベット| 512×512           | map, bumpMap, roughnessMap
 * rubberBeltMat           | 左右コンベアベルト表面・クランプ把持パッド| 512×512             | map, bumpMap, roughnessMap
 * coolantWaterMat         | 床下ドレン溝の冷却オイル水面             | 512×512              | map, bumpMap, roughnessMap (透過)
 * temperedGlassMat        | 完成ブロック層ストック槽の強化ガラス前面 | 512×512              | map, bumpMap, roughnessMap (透過)
 * frostedBacklightMat     | 背面スロット奥の曇りバックライトパネル   | 512×512              | map, bumpMap, roughnessMap, emissive
 * resinIvoryMat           | 1マス単体ブロック塊（アイボリー成形樹脂）| 512×512              | map, bumpMap, roughnessMap
 * resinCeladonMat         | 2連バーブロック塊（青磁色成形樹脂）      | 512×512              | map, bumpMap, roughnessMap
 * resinOliveMat           | 3連バーブロック塊（オリーブ成形樹脂）    | 512×512              | map, bumpMap, roughnessMap
 * resinAmberMat           | 3連L字ブロック塊（琥珀色成形樹脂）       | 512×512              | map, bumpMap, roughnessMap
 * resinTerracottaMat      | 2×2角ブロック塊（テラコッタ成形樹脂）    | 512×512              | map, bumpMap, roughnessMap
 * resetCapMat             | 作業台右脇の丸頭リセットプッシュスイッチ | 512×512              | map, bumpMap, roughnessMap, emissive
 * beaconLensMat           | 天井回転灯アンバーガラスドーム           | 512×512              | map, bumpMap, roughnessMap, emissive
 * slotGuideGlowMat        | 背面スロット列ガイド発光レール           | 512×512              | map, bumpMap, roughnessMap, emissive
 * skyDomeMat              | 高窓外に広がる多段グラデーション空       | 頂点カラー球体       | vertexColors (4段グラデーション)
 * contactShadowMat        | 全主要接地部の接触影（AOデカール）       | 256×256              | map (放射ソフトAOアルファマップ)
 * ============================================================================
 *
 * 【インタラクティブ実装の完了条件 4】有効入力範囲内の3件以上の具体的入力値・状態遷移対応表
 * （実行時検証関数：window.__verifyInteractiveStates() にて実機アサーション検証可能）
 * ----------------------------------------------------------------------------
 * [対応関係1：目標成立状態への遷移]
 * - 具体的入力値：{ action: 'DRAG_PLACE', targetCol: 3, dragSpeed: 2.4 }
 *   （col=0..2 が嵌合済みの盤面に対し、幅2ピースを平坦な有効列 targetCol=3 へ穏やかな速度 2.4 m/s で投入）
 * - 発火条件式：(heldCount >= 1) && (inertialLoad <= maxHoldImpulse) && (underVoidCount === 0) && allColsStable(row === 0)
 * - 到達状態ID：'STATE_ROW_COMPRESSED'
 * - 発生する構造変化：ピースが z=0 に完全嵌合後、背面油圧プレス機構(要素C)が PRESS_ACTUATING へ遷移して横5マスを圧縮排出し、
 *   下部ストック槽に完成ブロック層メッシュが1層追加（completedLayers.length: 0 -> 1）され、両手アームが空手待機状態へ戻る。
 *
 * [対応関係2：置き間違え不安定出っ張り拘束状態への遷移]
 * - 具体的入力値：{ action: 'DRAG_PLACE', targetCol: 2, dragSpeed: 2.4 }
 *   （同盤面に対し、段差境界を跨ぐ中央列 targetCol=2 へ幅2ピースを速度 2.4 m/s で投入）
 * - 発火条件式：(heldCount >= 1) && (inertialLoad <= maxHoldImpulse) && (underVoidCount > 0)
 * - 到達状態ID：'STATE_UNSTABLE_PROTRUSION'
 * - 発生する構造変化：直下に空洞マス(col=3, row=0)を抱えるため z=0 へ収まらず手前 z=+0.42m に突き出た BOARD_UNSTABLE 状態として残留し、
 *   微振動・警告発光メッシュ状態となるとともに「タップ押し込み操作」および「下段空洞ポケット差し込み連鎖／衝突崩落連鎖」の対象へ構造変化する。
 *
 * [対応関係3：自動補正を行わない目標不成立状態（2個保持過負荷スリップ破綻）への遷移]
 * - 具体的入力値：{ action: 'DUAL_HOLD_FAST_DRAG', heldCount: 2, targetCol: 3, dragSpeed: 14.0 }
 *   （第2段階以降で両手に2個同時保持したまま、有効速度上限域の 14.0 m/s で急ドラッグ）
 * - 発火条件式：(heldCount === 2) && (inertialLoad > maxHoldImpulse)
 *   （※ 2個保持時は油圧分散で maxHoldImpulse = 24.78N に低下し、inertialLoad = mass * (dragSpeed * 0.92 + 3.4) が閾値を超過）
 * - 到達状態ID：'STATE_DUAL_SLIP_DROP'
 * - 発生する構造変化：クランプ爪が慣性負荷に負けて強制開放され、自動補正されることなくピースが盤面スロットへ到達せず自由落下(FREE_FALL)へ転落し、
 *   左右隅ピットの未処理ブロック山メッシュ群（overflowPile.length: 0 -> 1, mode: 'PILE_SETTLED'）として物理堆積し再捕捉不能となる。
 *
 * [追加対応関係4：2段階以上の状態伝播ルール（正の噛み合わせ整列連鎖／負の玉突き崩落連鎖）]
 * - 正の伝播：下段空洞列(targetCol: 2)への小ピース投入(要素A: BOARD_STABLE) -> 上段跨ぎ不安定塊(要素B)の checkUnderSupport===0 発火による
 *   自動引き込み(BOARD_UNSTABLE -> BOARD_STABLE) -> 背面油圧プレス(要素C)の圧縮発火と完成層スラブ追加('STATE_ROW_COMPRESSED')。
 * - 負の伝播：段差列への不安定配置(要素A: BOARD_UNSTABLE) -> 後続塊(要素B)の追突インパルス発火 -> 支持喪失した隣接・上段塊群の一斉剥離と
 *   隅ピット未処理ブロック山への連鎖堆積('STATE_CHAIN_COLLAPSE')。
 * ============================================================================
 */
