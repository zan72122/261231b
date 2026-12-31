/**
 * main.js
 * 「ブロックの うらがわで はたらく」Three.js 3D重工業バックヤード全面刷新モジュール
 *
 * 絶対条件遵守：
 * - シミュレーション核（mechanism_sim.js）および音響核（audio_synth.js）の不変維持
 * - グロテスク描写なし／生体・寄生虫的表現なし
 * - 文字・数字・記号・矢印・看板の完全不使用（3D空間・DOMともにゼロ）
 * - 操作はタップとドラッグのみ（Pointer Events 統合）
 * - 透視投影カメラ（PerspectiveCamera）による操作連動の遠近変化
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
  let completedTankGroup = null;

  const armRigs = [];
  const trayRigs = {};
  const shutterDoors = {};
  const beltRigs = {};
  let rollerInstancedMesh = null;
  const rollerTransforms = [];
  let pressBarGroup = null;
  const pressPistonRods = [];
  let beaconGroup = null;
  let beaconPointLight = null;
  const steamPistons = [];
  const exhaustFans = [];
  const columnGuideLights = [];
  let hornFlapMesh = null;
  let hornClickableMeshes = [];
  let resetCapMesh = null;
  let resetClickableMeshes = [];
  let boardColumnHitBoxes = [];
  let coolantWaterMesh = null;

  // 微斜め3.6°オフセット裏方視点カメラ（天井トラス〜上部供給ダクト〜3連シュート〜5×6隔壁スロット〜床下ピット〜手前コンソールを一望）
  const camCtrl = {
    pos: new THREE.Vector3(-0.62, 1.88, 9.80),
    look: new THREE.Vector3(0.0, 1.76, 0.10),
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

  function clampVal(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function detHash(i, seed) {
    let h = Math.imul((i | 0) + 17, 374761393) ^ Math.imul((seed | 0) + 31, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function computeAdaptiveFov(aspect) {
    if (aspect >= 1.35) {
      return 55;
    }
    return clampVal(55 / Math.min(1.0, Math.max(aspect * 0.80, 0.54)), 55, 82);
  }

  function computeAdaptiveZOffset(aspect) {
    if (aspect >= 1.35) return 0;
    return Math.max(0, (1.35 - aspect) * 3.05);
  }

  function computeAdaptiveBaseX(aspect) {
    if (aspect >= 1.2) return -0.62;
    return -0.62 * clampVal(aspect / 1.2, 0.42, 1.0);
  }

  function ensureUv2(geo) {
    if (geo && geo.attributes && geo.attributes.uv && !geo.attributes.uv2) {
      geo.setAttribute('uv2', geo.attributes.uv);
    }
    return geo;
  }

  /**
   * 建築ソリッド（ExtrudeGeometry等）のワールド実寸基準Box投影UV正規化＋uv2生成
   */
  function applyBoxProjectedUVs(geo, tileWidth, tileHeight, offsetU, offsetV) {
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const count = pos.count;
    const uvs = new Float32Array(count * 2);
    const invW = 1 / (tileWidth || 1);
    const invH = 1 / (tileHeight || 1);
    const ou = offsetU || 0;
    const ov = offsetV || 0;

    for (let i = 0; i < count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const nx = Math.abs(norm.getX(i));
      const ny = Math.abs(norm.getY(i));
      const nz = Math.abs(norm.getZ(i));

      let u, v;
      if (nz >= nx && nz >= ny) {
        u = px * invW + ou;
        v = py * invH + ov;
      } else if (nx >= ny && nx >= nz) {
        u = pz * invW + ou;
        v = py * invH + ov;
      } else {
        u = px * invW + ou;
        v = pz * invH + ov;
      }
      uvs[i * 2] = u;
      uvs[i * 2 + 1] = v;
    }
    const attr = new THREE.BufferAttribute(uvs, 2);
    geo.setAttribute('uv', attr);
    geo.setAttribute('uv2', attr);
    return geo;
  }

  /**
   * 壁パネルへの非対称頂点カラー陰影焼き込み（床際・天井際・隅を自然に暗く落とす）
   */
  function applyWallVertexShading(geo, localMinY, localMaxY, localHalfSpanX, seed) {
    const pos = geo.attributes.position;
    const count = pos.count;
    const cols = new Float32Array(count * 3);
    const spanY = Math.max(0.1, localMaxY - localMinY);
    const spanX = Math.max(0.1, localHalfSpanX);

    for (let i = 0; i < count; i++) {
      const lx = pos.getX(i);
      const ly = pos.getY(i);
      const ny = clampVal((ly - localMinY) / spanY, 0, 1);
      const nx = clampVal(Math.abs(lx) / spanX, 0, 1);

      const bottomDark = ny < 0.24 ? 0.54 + (ny / 0.24) * 0.46 : 1.0;
      const topDark = ny > 0.78 ? 1.0 - ((ny - 0.78) / 0.22) * 0.36 : 1.0;
      const cornerDark = nx > 0.72 ? 1.0 - ((nx - 0.72) / 0.28) * 0.28 : 1.0;
      const asym = 0.94 + 0.08 * Math.sin(lx * 0.65 + (seed || 0) * 1.7) * Math.cos(ly * 0.55);

      const shade = clampVal(bottomDark * topDark * cornerDark * asym, 0.34, 1.04);
      cols[i * 3] = shade;
      cols[i * 3 + 1] = shade * 0.99;
      cols[i * 3 + 2] = shade * 0.98;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return geo;
  }

  /**
   * 透過ガラス・デカールを除く全不透明メッシュへのシャドウ送受＆uv2一括適用
   */
  function enableShadowsRecursively(obj) {
    obj.traverse(function (child) {
      if (!child.isMesh) return;
      ensureUv2(child.geometry);
      if (child.userData.noShadow) return;
      const mat = child.material;
      if (mat && mat.transparent && mat.opacity < 0.85) {
        child.castShadow = false;
        child.receiveShadow = false;
      } else {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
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
    renderer.toneMappingExposure = 1.02;

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0a0e14, 0.022);

    // プロシージャルPMREM環境マップ生成とIBL設定
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const envEquirect = TexMod.createWorkshopEnvTexture(512, 256);
    const envRT = pmremGenerator.fromEquirectangular(envEquirect);
    scene.environment = envRT.texture;
    envEquirect.dispose();
    pmremGenerator.dispose();
    renderer.setRenderTarget(null);

    const aspect = window.innerWidth / Math.max(window.innerHeight, 1);
    camCtrl.pos.set(
      computeAdaptiveBaseX(aspect),
      1.88,
      9.80 + computeAdaptiveZOffset(aspect)
    );
    camCtrl.look.set(0.0, 1.76, 0.10);

    camera = new THREE.PerspectiveCamera(
      computeAdaptiveFov(aspect),
      aspect,
      0.14,
      75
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
    buildForegroundConsoleAndSwitches();
    buildFirstPersonDualArms();
    buildInstancedDetails();

    bindPointerEvents(canvas);
    window.addEventListener('resize', onWindowResize);

    syncSimulationToScene(0.016);
    updateDynamicCamera(1.0);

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
    const floorTex = TexMod.createIronFloorTextures(1024, 1, 1);
    const brickTex = TexMod.createBrickWallTextures(1024, 1, 1);
    const concreteTex = TexMod.createConcreteDadoTextures(512, 1, 1);
    const castIronTex = TexMod.createDarkCastIronTextures(512, 2, 2);
    const steelTex = TexMod.createBrushedSteelTextures(512, 2, 2);
    const brassTex = TexMod.createAgedBrassTextures(512, 1, 1);
    const woodTex = TexMod.createOakWoodTextures(512, 1, 1);
    const beltTex = TexMod.createCanvasRubberBeltTextures(512, 3, 1);
    const glassTex = TexMod.createIndustrialGlassTextures(512);
    const fresnelTex = TexMod.createFresnelBeaconTextures(512);
    const frostTex = TexMod.createFrostedBacklightTextures(512, COLS, ROWS);
    const waterTex = TexMod.createCoolantWaterTextures(512, 3, 1.4);
    const grimeTex = TexMod.createGrimeDecalTexture(256);
    const radialAoTex = TexMod.createContactShadowTexture(256);
    const rectAoTex = TexMod.createRectContactShadowTexture(256);

    materials.ironFloorMat = new THREE.MeshStandardMaterial({
      map: floorTex.map,
      normalMap: floorTex.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: floorTex.roughnessMap,
      aoMap: floorTex.aoMap,
      aoMapIntensity: 0.85,
      metalness: 0.58,
      roughness: 0.62,
      envMapIntensity: 0.85
    });

    materials.brickWallMat = new THREE.MeshStandardMaterial({
      map: brickTex.map,
      normalMap: brickTex.normalMap,
      normalScale: new THREE.Vector2(1.8, 1.8),
      roughnessMap: brickTex.roughnessMap,
      aoMap: brickTex.aoMap,
      aoMapIntensity: 0.9,
      metalness: 0.04,
      roughness: 0.92,
      envMapIntensity: 0.25
    });

    materials.brickWallShadedMat = materials.brickWallMat.clone();
    materials.brickWallShadedMat.vertexColors = true;

    materials.concreteDadoMat = new THREE.MeshStandardMaterial({
      map: concreteTex.map,
      normalMap: concreteTex.normalMap,
      normalScale: new THREE.Vector2(1.5, 1.5),
      roughnessMap: concreteTex.roughnessMap,
      aoMap: concreteTex.aoMap,
      aoMapIntensity: 0.9,
      metalness: 0.06,
      roughness: 0.88,
      envMapIntensity: 0.3
    });

    materials.darkCastIronMat = new THREE.MeshStandardMaterial({
      map: castIronTex.map,
      normalMap: castIronTex.normalMap,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: castIronTex.roughnessMap,
      aoMap: castIronTex.aoMap,
      aoMapIntensity: 0.85,
      metalness: 0.52,
      roughness: 0.74,
      envMapIntensity: 0.65
    });

    materials.brushedSteelMat = new THREE.MeshStandardMaterial({
      map: steelTex.map,
      normalMap: steelTex.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: steelTex.roughnessMap,
      aoMap: steelTex.aoMap,
      aoMapIntensity: 0.65,
      metalness: 0.88,
      roughness: 0.28,
      envMapIntensity: 1.15
    });

    materials.agedBrassMat = new THREE.MeshStandardMaterial({
      map: brassTex.map,
      normalMap: brassTex.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: brassTex.roughnessMap,
      aoMap: brassTex.aoMap,
      aoMapIntensity: 0.8,
      metalness: 0.90,
      roughness: 0.30,
      envMapIntensity: 1.25
    });

    materials.oakWoodMat = new THREE.MeshStandardMaterial({
      map: woodTex.map,
      normalMap: woodTex.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: woodTex.roughnessMap,
      aoMap: woodTex.aoMap,
      aoMapIntensity: 0.85,
      metalness: 0.03,
      roughness: 0.64,
      envMapIntensity: 0.40
    });

    materials.rubberBeltMat = new THREE.MeshStandardMaterial({
      map: beltTex.map,
      normalMap: beltTex.normalMap,
      normalScale: new THREE.Vector2(1.6, 1.6),
      roughnessMap: beltTex.roughnessMap,
      aoMap: beltTex.aoMap,
      aoMapIntensity: 0.85,
      metalness: 0.05,
      roughness: 0.86,
      envMapIntensity: 0.30
    });

    materials.temperedGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xd4eaf6,
      map: glassTex.map,
      normalMap: glassTex.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: glassTex.roughnessMap,
      aoMap: glassTex.aoMap,
      metalness: 0.08,
      roughness: 0.09,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      reflectivity: 0.9,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      envMapIntensity: 1.6
    });

    materials.frostedBacklightMat = new THREE.MeshPhysicalMaterial({
      color: 0xb6e6f5,
      map: frostTex.map,
      normalMap: frostTex.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: frostTex.roughnessMap,
      aoMap: frostTex.aoMap,
      emissive: 0x7ad7f0,
      emissiveMap: frostTex.emissiveMap,
      emissiveIntensity: 0.92,
      metalness: 0.04,
      roughness: 0.48,
      clearcoat: 0.38,
      clearcoatRoughness: 0.28,
      transparent: true,
      opacity: 0.72,
      envMapIntensity: 0.85
    });

    materials.coolantWaterMat = new THREE.MeshPhysicalMaterial({
      map: waterTex.map,
      normalMap: waterTex.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: waterTex.roughnessMap,
      metalness: 0.18,
      roughness: 0.08,
      clearcoat: 0.95,
      clearcoatRoughness: 0.05,
      reflectivity: 0.92,
      transparent: true,
      opacity: 0.86,
      envMapIntensity: 1.45
    });

    // 主役ブロック5色：高コントラスト・2層クリアコート成形樹脂（MeshPhysicalMaterial）
    const resinDefs = [
      { key: 'ivory', matName: 'resinIvoryMat', hex: 0xe6ddd0, seed: 1 },
      { key: 'celadon', matName: 'resinCeladonMat', hex: 0x3fa396, seed: 2 },
      { key: 'olive', matName: 'resinOliveMat', hex: 0x7a9638, seed: 3 },
      { key: 'amber', matName: 'resinAmberMat', hex: 0xdf8620, seed: 4 },
      { key: 'terracotta', matName: 'resinTerracottaMat', hex: 0xcc4b32, seed: 5 }
    ];

    materials.resinByColor = {};
    resinDefs.forEach(function (d) {
      const rTex = TexMod.createMoldedResinTextures(512, d.hex, d.seed);
      const mat = new THREE.MeshPhysicalMaterial({
        map: rTex.map,
        normalMap: rTex.normalMap,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: rTex.roughnessMap,
        aoMap: rTex.aoMap,
        aoMapIntensity: 0.88,
        metalness: 0.04,
        roughness: 0.32,
        clearcoat: 0.55,
        clearcoatRoughness: 0.18,
        reflectivity: 0.75,
        envMapIntensity: 1.05
      });
      materials[d.matName] = mat;
      materials.resinByColor[d.key] = mat;
    });

    const resetTex = TexMod.createMoldedResinTextures(512, 0xd43624, 6);
    materials.resetCapMat = new THREE.MeshPhysicalMaterial({
      map: resetTex.map,
      normalMap: resetTex.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: resetTex.roughnessMap,
      aoMap: resetTex.aoMap,
      emissive: 0x3a0803,
      emissiveIntensity: 0.45,
      metalness: 0.06,
      roughness: 0.28,
      clearcoat: 0.65,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.1
    });

    materials.beaconLensMat = new THREE.MeshPhysicalMaterial({
      color: 0xffa834,
      map: fresnelTex.map,
      normalMap: fresnelTex.normalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: fresnelTex.roughnessMap,
      emissive: 0xe67a14,
      emissiveIntensity: 1.25,
      metalness: 0.06,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.86,
      envMapIntensity: 1.5
    });

    materials.slotGuideGlowMat = new THREE.MeshStandardMaterial({
      color: 0x6f7d8c,
      map: steelTex.map,
      normalMap: steelTex.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: steelTex.roughnessMap,
      emissive: 0xffa236,
      emissiveIntensity: 0.0,
      metalness: 0.62,
      roughness: 0.34,
      envMapIntensity: 0.9
    });

    materials.distantWindowGlowMat = new THREE.MeshStandardMaterial({
      map: glassTex.map,
      roughnessMap: glassTex.roughnessMap,
      color: 0x3c5568,
      emissive: 0xd98a3c,
      emissiveIntensity: 0.85,
      metalness: 0.1,
      roughness: 0.3,
      fog: true
    });

    materials.workLampBulbMat = new THREE.MeshStandardMaterial({
      map: glassTex.map,
      color: 0xffe4b5,
      emissive: 0xffbe6b,
      emissiveIntensity: 1.9,
      roughness: 0.2
    });

    materials.skyDomeMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      fog: false
    });

    materials.grimeDecalMat = new THREE.MeshBasicMaterial({
      map: grimeTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
      toneMapped: false
    });

    materials.contactShadowMat = new THREE.MeshBasicMaterial({
      map: radialAoTex,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
      toneMapped: false
    });

    materials.rectContactShadowMat = new THREE.MeshBasicMaterial({
      map: rectAoTex,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
      toneMapped: false
    });
  }

  // ==================== 複合機械形状ジェネレータ群（素プリミティブ完全排除） ====================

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

  function createRectHolePath(cx, cy, w, h, radius) {
    const r = Math.min(radius || 0.04, w * 0.45, h * 0.45);
    const x0 = cx - w * 0.5;
    const y0 = cy - h * 0.5;
    const p = new THREE.Path();
    // CW winding for hole
    p.moveTo(x0 + r, y0);
    p.quadraticCurveTo(x0, y0, x0, y0 + r);
    p.lineTo(x0, y0 + h - r);
    p.quadraticCurveTo(x0, y0 + h, x0 + r, y0 + h);
    p.lineTo(x0 + w - r, y0 + h);
    p.quadraticCurveTo(x0 + w, y0 + h, x0 + w, y0 + h - r);
    p.lineTo(x0 + w, y0 + r);
    p.quadraticCurveTo(x0 + w, y0, x0 + w - r, y0);
    p.closePath();
    return p;
  }

  function createCircleHolePath(cx, cy, radius, segs) {
    const p = new THREE.Path();
    const n = segs || 28;
    for (let i = 0; i <= n; i++) {
      const a = -(i / n) * Math.PI * 2;
      const px = cx + Math.cos(a) * radius;
      const py = cy + Math.sin(a) * radius;
      if (i === 0) p.moveTo(px, py);
      else p.lineTo(px, py);
    }
    p.closePath();
    return p;
  }

  /**
   * H形鋼ジオメトリ（Y軸方向長さ length、断面 width × depth）
   */
  function createHBeamGeometry(width, depth, flangeThick, webThick, length) {
    const hw = width * 0.5;
    const hd = depth * 0.5;
    const ft = flangeThick;
    const hwt = webThick * 0.5;

    const s = new THREE.Shape();
    s.moveTo(-hw, -hd);
    s.lineTo(hw, -hd);
    s.lineTo(hw, -hd + ft);
    s.lineTo(hwt, -hd + ft);
    s.lineTo(hwt, hd - ft);
    s.lineTo(hw, hd - ft);
    s.lineTo(hw, hd);
    s.lineTo(-hw, hd);
    s.lineTo(-hw, hd - ft);
    s.lineTo(-hwt, hd - ft);
    s.lineTo(-hwt, -hd + ft);
    s.lineTo(-hw, -hd + ft);
    s.closePath();

    const bevel = Math.min(0.007, ft * 0.25);
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: Math.max(0.02, length - bevel * 2),
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2
    });
    geo.center();
    geo.rotateX(Math.PI * 0.5);
    applyBoxProjectedUVs(geo, 0.85, 0.85, 0, 0);
    return geo;
  }

  /**
   * Lアングル鋼ジオメトリ（Y軸方向長さ length）
   */
  function createLAngleGeometry(legX, legZ, thick, length) {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(legX, 0);
    s.lineTo(legX, thick);
    s.lineTo(thick, thick);
    s.lineTo(thick, legZ);
    s.lineTo(0, legZ);
    s.closePath();

    const bevel = Math.min(0.006, thick * 0.25);
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: Math.max(0.02, length - bevel * 2),
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2
    });
    geo.center();
    geo.rotateX(Math.PI * 0.5);
    applyBoxProjectedUVs(geo, 0.7, 0.7, 0, 0);
    return geo;
  }

  /**
   * Cチャンネル鋼ジオメトリ（X軸方向長さ length、高さ height、フランジ奥行 depth）
   */
  function createCChannelGeometry(height, flangeDepth, thick, length) {
    const hh = height * 0.5;
    const s = new THREE.Shape();
    s.moveTo(0, -hh);
    s.lineTo(flangeDepth, -hh);
    s.lineTo(flangeDepth, -hh + thick);
    s.lineTo(thick, -hh + thick);
    s.lineTo(thick, hh - thick);
    s.lineTo(flangeDepth, hh - thick);
    s.lineTo(flangeDepth, hh);
    s.lineTo(0, hh);
    s.closePath();

    const bevel = Math.min(0.006, thick * 0.24);
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: Math.max(0.02, length - bevel * 2),
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2
    });
    geo.center();
    geo.rotateY(Math.PI * 0.5);
    applyBoxProjectedUVs(geo, 0.8, 0.8, 0, 0);
    return geo;
  }

  /**
   * 面取り角材・プレート（素BoxGeometry代替）
   */
  function createBeveledBeamGeometry(w, h, d, radius, bevel, tileScale) {
    const b = bevel !== undefined ? bevel : Math.min(0.014, Math.min(w, h, d) * 0.16);
    const r = radius !== undefined ? radius : Math.min(0.022, Math.min(w, h) * 0.2);
    const innerW = Math.max(0.008, w - b * 2);
    const innerH = Math.max(0.008, h - b * 2);
    const innerD = Math.max(0.008, d - b * 2);
    const shape = createRoundedRectShape(innerW, innerH, r);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: innerD,
      bevelEnabled: true,
      bevelThickness: b,
      bevelSize: b,
      bevelSegments: 2,
      curveSegments: 6
    });
    geo.center();
    const ts = tileScale || 1.0;
    applyBoxProjectedUVs(geo, ts, ts, 0, 0);
    return geo;
  }

  /**
   * 両端フランジ首輪＆面取り付き旋削シャフト／配管（素CylinderGeometry代替、外向き法線CCW厳守）
   */
  function createCollaredShaftGeometry(radius, length, collarRadius, collarLen, segs) {
    const hl = length * 0.5;
    const cr = collarRadius || radius * 1.32;
    const cl = Math.min(collarLen || 0.045, length * 0.22);
    const ch = Math.min(0.009, radius * 0.25);
    // y昇順（下から上）で外側法線が確実に+Radial外向きになる
    const pts = [
      new THREE.Vector2(0.0, -hl),
      new THREE.Vector2(cr - ch, -hl),
      new THREE.Vector2(cr, -hl + ch),
      new THREE.Vector2(cr, -hl + cl),
      new THREE.Vector2(radius, -hl + cl + ch),
      new THREE.Vector2(radius, hl - cl - ch),
      new THREE.Vector2(cr, hl - cl),
      new THREE.Vector2(cr, hl - ch),
      new THREE.Vector2(cr - ch, hl),
      new THREE.Vector2(0.0, hl)
    ];
    const geo = new THREE.LatheGeometry(pts, segs || 20);
    ensureUv2(geo);
    return geo;
  }

  /**
   * 鍛造段付きギアハウジング（肘・手首・旋回ジョイント用、素SphereGeometry代替）
   */
  function createForgedJointHousingGeometry(radius, width, segs) {
    const hw = width * 0.5;
    const rOuter = radius;
    const rMid = radius * 0.84;
    const rCap = radius * 0.56;
    const pts = [
      new THREE.Vector2(0.0, -hw),
      new THREE.Vector2(rCap, -hw),
      new THREE.Vector2(rCap + 0.014, -hw + 0.018),
      new THREE.Vector2(rMid, -hw + 0.022),
      new THREE.Vector2(rOuter, -hw + 0.052),
      new THREE.Vector2(rOuter, -0.022),
      new THREE.Vector2(rOuter * 1.07, -0.012),
      new THREE.Vector2(rOuter * 1.07, 0.012),
      new THREE.Vector2(rOuter, 0.022),
      new THREE.Vector2(rOuter, hw - 0.052),
      new THREE.Vector2(rMid, hw - 0.022),
      new THREE.Vector2(rCap + 0.014, hw - 0.018),
      new THREE.Vector2(rCap, hw),
      new THREE.Vector2(0.0, hw)
    ];
    const geo = new THREE.LatheGeometry(pts, segs || 18);
    geo.rotateZ(Math.PI * 0.5);
    ensureUv2(geo);
    return geo;
  }

  /**
   * 30マス用・内向き45°面取り機械ソケット枠ジオメトリ（開口0.78×0.78m、外寸0.82×0.82m、奥行0.48m）
   */
  function createChamferedSocketGeometry() {
    const hOuter = CELL * 0.5; // 0.41m (0.82m)
    const hMouth = 0.39; // 0.78m 開口
    const hThroat = 0.352; // 0.704m 内奥スロート（内向き約45°面取り）
    const hBack = 0.334; // 奥ストッパフランジ

    const zFront = 0.04;
    const zChamferEnd = -0.002;
    const zDeep = -0.40;
    const zBack = -0.44; // 全奥行 0.48m

    const positions = [];

    function pushQuad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
      positions.push(
        ax, ay, az, bx, by, bz, cx, cy, cz,
        ax, ay, az, cx, cy, cz, dx, dy, dz
      );
    }

    // 4辺（右・上・左・下）を回転対称で構築（CCW外向き法線）
    const dirs = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];
    dirs.forEach(function (ang) {
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      function rot(x, y) {
        return [x * ca - y * sa, x * sa + y * ca];
      }

      // 基準は上辺 (+Y側: y > 0, x は -..+)
      const oL = rot(-hOuter, hOuter);
      const oR = rot(hOuter, hOuter);
      const mL = rot(-hMouth, hMouth);
      const mR = rot(hMouth, hMouth);
      const tL = rot(-hThroat, hThroat);
      const tR = rot(hThroat, hThroat);
      const bL = rot(-hBack, hBack);
      const bR = rot(hBack, hBack);

      // 1. 前面フラットリム (+Z向き)
      pushQuad(
        mL[0], mL[1], zFront,
        mR[0], mR[1], zFront,
        oR[0], oR[1], zFront,
        oL[0], oL[1], zFront
      );
      // 2. 内向き45°チャンファーガイド面（中心＆+Z向き）
      pushQuad(
        tL[0], tL[1], zChamferEnd,
        tR[0], tR[1], zChamferEnd,
        mR[0], mR[1], zFront,
        mL[0], mL[1], zFront
      );
      // 3. ソケット内壁ボア面（奥行0.40m、中心向き）
      pushQuad(
        tL[0], tL[1], zDeep,
        tR[0], tR[1], zDeep,
        tR[0], tR[1], zChamferEnd,
        tL[0], tL[1], zChamferEnd
      );
      // 4. 最奥バックストップ段差（+Z向き）
      pushQuad(
        bL[0], bL[1], zBack,
        bR[0], bR[1], zBack,
        tR[0], tR[1], zDeep,
        tL[0], tL[1], zDeep
      );
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    applyBoxProjectedUVs(geo, 0.82, 0.82, 0, 0);
    return geo;
  }

  function buildSharedPieceUnitGeometries() {
    // 0.78mソケット開口に心地よい機械クリアランスで収まる面取り成形樹脂ブロック
    const bodyShape = createRoundedRectShape(CELL * 0.815, CELL * 0.815, 0.095);
    const cellBodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: 0.40,
      bevelEnabled: true,
      bevelThickness: 0.046,
      bevelSize: 0.042,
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
      uv.setXY(i, px / (CELL * 0.92) + 0.5, py / (CELL * 0.92) + 0.5);
    }
    uv.needsUpdate = true;
    ensureUv2(cellBodyGeo);

    // 外向き法線（y昇順）の旋削モールドボス
    const lathePts = [
      new THREE.Vector2(0.22, 0.0),
      new THREE.Vector2(0.21, 0.032),
      new THREE.Vector2(0.16, 0.058),
      new THREE.Vector2(0.0, 0.058)
    ];
    const bossGeo = new THREE.LatheGeometry(lathePts, 24);
    bossGeo.rotateX(Math.PI * 0.5);
    ensureUv2(bossGeo);

    // 隣接セル連結ブリッジ（ソケット仕切り手前で干渉なく連結する厚み・面取り）
    const connShape = createRoundedRectShape(0.28, 0.28, 0.052);
    const connGeo = new THREE.ExtrudeGeometry(connShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.026,
      bevelSize: 0.026,
      bevelSegments: 3,
      curveSegments: 8
    });
    connGeo.center();
    applyBoxProjectedUVs(connGeo, CELL, CELL, 0.5, 0.5);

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
      frontBoss.position.set(lx, ly, 0.235);
      frontBoss.castShadow = true;
      frontBoss.receiveShadow = true;
      frontBoss.userData.pieceId = piece.id;
      group.add(frontBoss);

      const backRing = new THREE.Mesh(
        pieceUnitGeometries.bossGeo,
        materials.agedBrassMat
      );
      backRing.rotation.x = Math.PI;
      backRing.position.set(lx, ly, -0.235);
      backRing.castShadow = true;
      backRing.receiveShadow = true;
      backRing.userData.pieceId = piece.id;
      group.add(backRing);

      if (cellSet[c[0] + 1 + ',' + c[1]]) {
        const linkX = new THREE.Mesh(pieceUnitGeometries.connGeo, mat);
        linkX.scale.set(1.24, 1.32, 1.0);
        linkX.position.set(lx + CELL * 0.5, ly, 0.075);
        linkX.castShadow = true;
        linkX.receiveShadow = true;
        linkX.userData.pieceId = piece.id;
        group.add(linkX);
      }
      if (cellSet[c[0] + ',' + (c[1] + 1)]) {
        const linkY = new THREE.Mesh(pieceUnitGeometries.connGeo, mat);
        linkY.scale.set(1.32, 1.24, 1.0);
        linkY.position.set(lx, ly + CELL * 0.5, 0.075);
        linkY.castShadow = true;
        linkY.receiveShadow = true;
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

  function addContactShadow(x, y, z, scaleX, scaleZ, isRect, rotX, rotY) {
    const mat = isRect ? materials.rectContactShadowMat : materials.contactShadowMat;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(scaleX, scaleZ), mat);
    plane.rotation.x = rotX !== undefined ? rotX : -Math.PI * 0.5;
    if (rotY !== undefined) plane.rotation.y = rotY;
    plane.position.set(x, y, z);
    plane.renderOrder = 1;
    plane.userData.noShadow = true;
    scene.add(plane);
    return plane;
  }

  function addGrimeDecal(x, y, z, w, h, rotY, opacity) {
    const mat =
      opacity !== undefined
        ? (function () {
            const m = materials.grimeDecalMat.clone();
            m.opacity = opacity;
            return m;
          })()
        : materials.grimeDecalMat;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    if (rotY) plane.rotation.y = rotY;
    plane.position.set(x, y, z);
    plane.renderOrder = 2;
    plane.userData.noShadow = true;
    scene.add(plane);
    return plane;
  }

  // ==================== 第4層：遠景3層工場街シルエット＆多段夜景天球 ====================

  function buildSkyAndDistantBackdrop() {
    const skyGeo = new THREE.SphereGeometry(56, 32, 24);
    const pos = skyGeo.attributes.position;
    const colors = [];
    const cTop = new THREE.Color(0x060a12);
    const cMid = new THREE.Color(0x16273c);
    const cHorizon = new THREE.Color(0x6e3e22);
    const cLow = new THREE.Color(0x080b10);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const ny = clampVal(pos.getY(i) / 56, -1, 1);
      if (ny >= 0.24) {
        tmp.copy(cMid).lerp(cTop, (ny - 0.24) / 0.76);
      } else if (ny >= -0.05) {
        tmp.copy(cHorizon).lerp(cMid, (ny + 0.05) / 0.29);
      } else {
        tmp.copy(cLow).lerp(cHorizon, clampVal((ny + 0.38) / 0.33, 0, 1));
      }
      colors.push(tmp.r, tmp.g, tmp.b);
    }
    skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const skyDome = new THREE.Mesh(skyGeo, materials.skyDomeMat);
    skyDome.userData.noShadow = true;
    scene.add(skyDome);

    const backdropGroup = new THREE.Group();

    // 【近遠景 z = -3.2m 〜 -6.5m】：トラス渡り廊下（キャットウォーク）、天井走行クレーンガーダー、エルボ継ぎ手付き大口径蒸気本管3本
    const catwalkY = 3.95;
    const catwalkZ = -4.15;
    const deckGeo = createBeveledBeamGeometry(14.5, 0.14, 0.95, 0.03, 0.015, 1.5);
    const deckMesh = new THREE.Mesh(deckGeo, materials.darkCastIronMat);
    deckMesh.position.set(0, catwalkY, catwalkZ);
    backdropGroup.add(deckMesh);

    const handRailGeo = createCollaredShaftGeometry(0.032, 14.4, 0.048, 0.06, 12);
    handRailGeo.rotateZ(Math.PI * 0.5);
    [0.52, 0.96].forEach(function (dy) {
      const hr = new THREE.Mesh(handRailGeo, materials.darkCastIronMat);
      hr.position.set(0, catwalkY + dy, catwalkZ + 0.42);
      backdropGroup.add(hr);
    });
    const postGeo = createLAngleGeometry(0.06, 0.06, 0.014, 1.05);
    for (let px = -6.4; px <= 6.41; px += 1.6) {
      const p = new THREE.Mesh(postGeo, materials.darkCastIronMat);
      p.position.set(px, catwalkY + 0.5, catwalkZ + 0.42);
      backdropGroup.add(p);
    }

    // 天井走行クレーンガーダー（z = -5.5m, y = 5.15m）＋ホイストトロリー
    const craneBeamGeo = createHBeamGeometry(0.36, 0.54, 0.045, 0.035, 16.0);
    craneBeamGeo.rotateZ(Math.PI * 0.5);
    const craneBeam = new THREE.Mesh(craneBeamGeo, materials.darkCastIronMat);
    craneBeam.position.set(0, 5.18, -5.55);
    backdropGroup.add(craneBeam);

    const trolleyGeo = createBeveledBeamGeometry(1.15, 0.48, 0.78, 0.05, 0.025, 1.0);
    const trolley = new THREE.Mesh(trolleyGeo, materials.darkCastIronMat);
    trolley.position.set(3.25, 4.78, -5.55);
    backdropGroup.add(trolley);

    const hookSheave = new THREE.Mesh(
      createForgedJointHousingGeometry(0.22, 0.18, 16),
      materials.agedBrassMat
    );
    hookSheave.position.set(3.25, 3.85, -5.55);
    backdropGroup.add(hookSheave);

    // エルボ継ぎ手付き大口径蒸気本管3本
    const steamSpecs = [
      { y: 4.65, z: -3.45, r: 0.16, elbowX: -4.1 },
      { y: 3.25, z: -4.85, r: 0.19, elbowX: 3.8 },
      { y: 5.55, z: -6.15, r: 0.15, elbowX: -2.9 }
    ];
    steamSpecs.forEach(function (sp) {
      const hPipeGeo = createCollaredShaftGeometry(sp.r, 11.5, sp.r * 1.32, 0.08, 16);
      hPipeGeo.rotateZ(Math.PI * 0.5);
      const hPipe = new THREE.Mesh(hPipeGeo, materials.darkCastIronMat);
      hPipe.position.set(sp.elbowX > 0 ? -1.9 : 1.9, sp.y, sp.z);
      backdropGroup.add(hPipe);

      const elbowGeo = new THREE.TorusGeometry(sp.r * 2.4, sp.r, 12, 16, Math.PI * 0.5);
      ensureUv2(elbowGeo);
      const elbow = new THREE.Mesh(elbowGeo, materials.agedBrassMat);
      elbow.position.set(sp.elbowX, sp.y - sp.r * 2.4, sp.z);
      if (sp.elbowX < 0) elbow.rotation.y = Math.PI;
      backdropGroup.add(elbow);

      const vPipeGeo = createCollaredShaftGeometry(sp.r, 6.2, sp.r * 1.32, 0.08, 16);
      const vPipe = new THREE.Mesh(vPipeGeo, materials.darkCastIronMat);
      vPipe.position.set(
        sp.elbowX + (sp.elbowX > 0 ? sp.r * 2.4 : -sp.r * 2.4),
        sp.y - sp.r * 2.4 - 3.1,
        sp.z
      );
      backdropGroup.add(vPipe);
    });

    // 【中遠景 z = -10.0m 〜 -16.0m】：切妻屋根と鋸屋根（ソートゥース屋根）の煉瓦工場棟4棟＋微発光スリット窓
    const factoryBuildings = [
      { x: -7.6, z: -11.5, w: 6.2, hWall: 10.4, kind: 'sawtooth', teeth: 4, depth: 2.2 },
      { x: -1.6, z: -14.2, w: 5.6, hWall: 10.8, kind: 'gable', roofH: 2.1, depth: 2.4 },
      { x: 4.6, z: -12.4, w: 6.6, hWall: 10.5, kind: 'sawtooth', teeth: 4, depth: 2.2 },
      { x: 9.6, z: -15.2, w: 5.2, hWall: 11.2, kind: 'gable', roofH: 2.1, depth: 2.2 }
    ];

    const slitGeo = createBeveledBeamGeometry(0.22, 0.68, 0.08, 0.02, 0.01, 0.5);

    factoryBuildings.forEach(function (fb, bIdx) {
      const s = new THREE.Shape();
      const hw = fb.w * 0.5;
      const yBase = -2.6;
      const yEave = yBase + fb.hWall;
      s.moveTo(-hw, yBase);
      s.lineTo(hw, yBase);
      s.lineTo(hw, yEave);

      if (fb.kind === 'gable') {
        s.lineTo(0, yEave + fb.roofH);
        s.lineTo(-hw, yEave);
      } else {
        const tw = fb.w / fb.teeth;
        for (let t = fb.teeth - 1; t >= 0; t--) {
          const xL = -hw + t * tw;
          s.lineTo(xL + tw * 0.22, yEave + 1.38);
          s.lineTo(xL, yEave);
        }
      }
      s.closePath();

      const bGeo = new THREE.ExtrudeGeometry(s, {
        depth: fb.depth,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.06,
        bevelSegments: 2
      });
      applyBoxProjectedUVs(bGeo, 2.88, 1.80, bIdx * 0.37, bIdx * 0.21);
      const bMesh = new THREE.Mesh(bGeo, materials.brickWallMat);
      bMesh.position.set(fb.x, 0, fb.z);
      backdropGroup.add(bMesh);

      // 微発光する工場窓スリット（文字・看板ゼロ）
      for (let wi = 0; wi < 3; wi++) {
        const wx = fb.x - fb.w * 0.28 + wi * (fb.w * 0.28);
        const wy = yEave - 0.95 - (wi % 2) * 0.35;
        const slit = new THREE.Mesh(slitGeo, materials.distantWindowGlowMat);
        slit.position.set(wx, wy, fb.z + fb.depth + 0.04);
        backdropGroup.add(slit);
      }
    });

    // 【最遠景 z = -18.0m 〜 -26.0m】：ラチス鉄骨脚付き給水塔1基 ＋ テーパー付き煉瓦煙突3本（11m, 14m, 12.5m、頂部リング装飾）
    const wtX = -4.8;
    const wtZ = -20.5;
    const wtTankPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.32, 0.12),
      new THREE.Vector2(1.38, 0.65),
      new THREE.Vector2(1.42, 2.45),
      new THREE.Vector2(1.52, 2.52),
      new THREE.Vector2(1.45, 2.60),
      new THREE.Vector2(0.08, 3.65),
      new THREE.Vector2(0.0, 3.95)
    ];
    const wtTankGeo = new THREE.LatheGeometry(wtTankPts, 24);
    ensureUv2(wtTankGeo);
    const wtTank = new THREE.Mesh(wtTankGeo, materials.darkCastIronMat);
    wtTank.position.set(wtX, 9.25, wtZ);
    backdropGroup.add(wtTank);

    const wtLegGeo = createLAngleGeometry(0.18, 0.18, 0.038, 12.0);
    [
      [-1.05, -1.05, 0.09, -0.09],
      [1.05, -1.05, 0.09, 0.09],
      [-1.05, 1.05, -0.09, -0.09],
      [1.05, 1.05, -0.09, 0.09]
    ].forEach(function (lg) {
      const leg = new THREE.Mesh(wtLegGeo, materials.darkCastIronMat);
      leg.position.set(wtX + lg[0], 3.55, wtZ + lg[1]);
      leg.rotation.set(lg[2], 0, lg[3]);
      backdropGroup.add(leg);
    });
    [2.5, 5.8, 8.9].forEach(function (ry, rIdx) {
      const span = 2.35 - rIdx * 0.24;
      const braceRing = new THREE.Mesh(
        createBeveledBeamGeometry(span, 0.12, span, 0.04, 0.02, 1.0),
        materials.darkCastIronMat
      );
      braceRing.position.set(wtX, ry, wtZ);
      backdropGroup.add(braceRing);
    });

    const stacks = [
      { x: -8.6, z: -20.5, h: 11.0, rBot: 0.82, rTop: 0.48, y0: 4.2 },
      { x: 5.8, z: -21.8, h: 14.0, rBot: 0.96, rTop: 0.54, y0: 3.4 },
      { x: 8.4, z: -18.8, h: 12.5, rBot: 0.86, rTop: 0.50, y0: 3.8 }
    ];
    stacks.forEach(function (st) {
      const h = st.h;
      const rt = st.rTop;
      const rb = st.rBot;
      const pts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(rb * 1.18, 0.0),
        new THREE.Vector2(rb * 1.15, 1.6),
        new THREE.Vector2(rb, 1.85),
        new THREE.Vector2(rt, h - 0.85),
        new THREE.Vector2(rt * 1.22, h - 0.62),
        new THREE.Vector2(rt * 1.22, h - 0.44),
        new THREE.Vector2(rt * 1.05, h - 0.34),
        new THREE.Vector2(rt * 1.28, h - 0.16),
        new THREE.Vector2(rt * 1.26, h),
        new THREE.Vector2(rt * 0.72, h),
        new THREE.Vector2(rt * 0.72, h - 0.35),
        new THREE.Vector2(0.0, h - 0.35)
      ];
      const stackGeo = new THREE.LatheGeometry(pts, 24);
      ensureUv2(stackGeo);
      const stackMesh = new THREE.Mesh(stackGeo, materials.brickWallMat);
      stackMesh.position.set(st.x, st.y0, st.z);
      backdropGroup.add(stackMesh);
    });

    backdropGroup.traverse(function (c) {
      if (c.isMesh) {
        ensureUv2(c.geometry);
        c.castShadow = false;
        c.receiveShadow = false;
      }
    });
    scene.add(backdropGroup);
  }

  // ==================== 多層ライティング＆2系統シャドウキャスター ====================

  function buildLighting() {
    // 暗部を洗い流さない低強度ヘミスフィアライト (0.22)
    const hemi = new THREE.HemisphereLight(0x6d8fb0, 0x140f0c, 0.22);
    scene.add(hemi);

    // 主光源 keyLight (2048×2048 タイトシャドウ)
    const keyLight = new THREE.DirectionalLight(0xffdfa8, 1.55);
    keyLight.position.set(4.2, 8.6, 6.8);
    keyLight.target.position.set(0.0, 1.0, 0.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2.0;
    keyLight.shadow.camera.far = 19.5;
    keyLight.shadow.camera.left = -5.8;
    keyLight.shadow.camera.right = 5.8;
    keyLight.shadow.camera.top = 6.6;
    keyLight.shadow.camera.bottom = -3.6;
    keyLight.shadow.bias = -0.00018;
    keyLight.shadow.normalBias = 0.018;
    scene.add(keyLight);
    scene.add(keyLight.target);

    // 上部作業スポットライト workSpotLight (1024×1024 実影キャスター)
    const workSpotLight = new THREE.SpotLight(0xffc278, 1.45, 13.5, 0.68, 0.52, 1.6);
    workSpotLight.position.set(-0.4, 5.25, 3.35);
    workSpotLight.target.position.set(0, 1.15, 0.15);
    workSpotLight.castShadow = true;
    workSpotLight.shadow.mapSize.width = 1024;
    workSpotLight.shadow.mapSize.height = 1024;
    workSpotLight.shadow.camera.near = 0.8;
    workSpotLight.shadow.camera.far = 13.5;
    workSpotLight.shadow.bias = -0.0002;
    workSpotLight.shadow.normalBias = 0.015;
    scene.add(workSpotLight);
    scene.add(workSpotLight.target);

    // 作業スポットライトの物理ホーロー傘シェード器具
    const shadePts = [
      new THREE.Vector2(0.34, 0.0),
      new THREE.Vector2(0.31, 0.06),
      new THREE.Vector2(0.14, 0.22),
      new THREE.Vector2(0.08, 0.34),
      new THREE.Vector2(0.0, 0.35)
    ];
    const shadeGroup = new THREE.Group();
    shadeGroup.position.set(-0.4, 5.32, 3.35);
    const shadeMesh = new THREE.Mesh(
      new THREE.LatheGeometry(shadePts, 22),
      materials.darkCastIronMat
    );
    ensureUv2(shadeMesh.geometry);
    shadeGroup.add(shadeMesh);

    const bulbPts = [
      new THREE.Vector2(0.0, -0.09),
      new THREE.Vector2(0.075, -0.05),
      new THREE.Vector2(0.08, 0.03),
      new THREE.Vector2(0.0, 0.08)
    ];
    const bulbMesh = new THREE.Mesh(
      new THREE.LatheGeometry(bulbPts, 16),
      materials.workLampBulbMat
    );
    bulbMesh.userData.noShadow = true;
    shadeGroup.add(bulbMesh);

    const dropRod = new THREE.Mesh(
      createCollaredShaftGeometry(0.022, 0.55, 0.04, 0.04, 12),
      materials.darkCastIronMat
    );
    dropRod.position.y = 0.58;
    shadeGroup.add(dropRod);
    scene.add(shadeGroup);

    // 表舞台からの透過シアンバックライト stageBackLight
    const stageBackLight = new THREE.DirectionalLight(0x64c8e8, 0.85);
    stageBackLight.position.set(0, 2.2, -4.8);
    stageBackLight.target.position.set(0, 1.4, 0.5);
    scene.add(stageBackLight);
    scene.add(stageBackLight.target);

    // 手元コンソール微弱補助光（床の影を薄めない局所補助）
    const deskLight = new THREE.PointLight(0xffb86c, 0.28, 4.5);
    deskLight.position.set(0, 0.35, 5.10);
    scene.add(deskLight);

    // 天井回転灯アンバー光源
    beaconPointLight = new THREE.PointLight(0xff8c1a, 0.85, 8.2);
    beaconPointLight.position.set(0.68, 4.98, 1.68);
    scene.add(beaconPointLight);
  }

  // ==================== 第2層・第3層：隔壁・側壁・床下凹型ドレン溝・すのこパレット・トラス天井 ====================

  function buildMullionGrille(width, height, cols, rows, barThick, depth) {
    const g = new THREE.Group();
    const frameRim = createRoundedRectShape(width + 0.14, height + 0.14, 0.03);
    frameRim.holes.push(createRectHolePath(0, 0, width - 0.02, height - 0.02, 0.015));
    const rimGeo = new THREE.ExtrudeGeometry(frameRim, {
      depth: depth,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2
    });
    rimGeo.center();
    applyBoxProjectedUVs(rimGeo, 1.0, 1.0, 0, 0);
    g.add(new THREE.Mesh(rimGeo, materials.darkCastIronMat));

    const vBarGeo = createBeveledBeamGeometry(barThick, height, depth * 0.72, 0.006, 0.005, 0.6);
    for (let c = 1; c < cols; c++) {
      const bx = -width * 0.5 + (c / cols) * width;
      const m = new THREE.Mesh(vBarGeo, materials.darkCastIronMat);
      m.position.x = bx;
      g.add(m);
    }

    const hBarGeo = createBeveledBeamGeometry(width, barThick, depth * 0.72, 0.006, 0.005, 0.6);
    for (let r = 1; r < rows; r++) {
      const by = -height * 0.5 + (r / rows) * height;
      const m = new THREE.Mesh(hBarGeo, materials.darkCastIronMat);
      m.position.y = by;
      g.add(m);
    }
    return g;
  }

  function buildExhaustFanAssembly(diameter) {
    const radius = diameter * 0.5; // 0.55m
    const root = new THREE.Group();

    const shroudShape = new THREE.Shape();
    shroudShape.absarc(0, 0, radius + 0.09, 0, Math.PI * 2, false);
    shroudShape.holes.push(createCircleHolePath(0, 0, radius - 0.015, 28));
    const shroudGeo = new THREE.ExtrudeGeometry(shroudShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.016,
      bevelSegments: 2,
      curveSegments: 28
    });
    shroudGeo.center();
    applyBoxProjectedUVs(shroudGeo, 1.0, 1.0, 0, 0);
    root.add(new THREE.Mesh(shroudGeo, materials.darkCastIronMat));

    // 十字スパイダー支柱
    const strutGeo = createBeveledBeamGeometry(diameter, 0.05, 0.04, 0.01, 0.006, 0.6);
    const strutH = new THREE.Mesh(strutGeo, materials.darkCastIronMat);
    strutH.position.z = 0.06;
    root.add(strutH);
    const strutV = new THREE.Mesh(strutGeo, materials.darkCastIronMat);
    strutV.rotation.z = Math.PI * 0.5;
    strutV.position.z = 0.06;
    root.add(strutV);

    // 回転ローター（羽根8枚）
    const rotor = new THREE.Group();
    const hub = new THREE.Mesh(
      createForgedJointHousingGeometry(0.115, 0.14, 16),
      materials.agedBrassMat
    );
    hub.rotation.z = Math.PI * 0.5;
    rotor.add(hub);

    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0.08, -0.042);
    bladeShape.lineTo(radius - 0.045, -0.085);
    bladeShape.quadraticCurveTo(radius - 0.02, 0.0, radius - 0.045, 0.085);
    bladeShape.lineTo(0.08, 0.042);
    bladeShape.closePath();
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 1
    });
    bladeGeo.center();
    applyBoxProjectedUVs(bladeGeo, 0.5, 0.5, 0, 0);

    for (let i = 0; i < 8; i++) {
      const bPivot = new THREE.Group();
      bPivot.rotation.z = (i / 8) * Math.PI * 2;
      const blade = new THREE.Mesh(bladeGeo, materials.darkCastIronMat);
      blade.position.x = radius * 0.52;
      blade.rotation.x = 0.38;
      bPivot.add(blade);
      rotor.add(bPivot);
    }

    root.add(rotor);
    exhaustFans.push(rotor);
    return root;
  }

  function buildEnclosureAndFloor() {
    const archGroup = new THREE.Group();

    // 1. 凹型ドレンピット付き鋳鉄縞鋼板床（y = -2.35m、中央手前 z = 1.48..2.68m, x = -2.28..+2.28m を実際に掘り下げ）
    const floorY = -2.35;
    const pitMinX = -2.28;
    const pitMaxX = 2.28;
    const pitMinZ = 1.48;
    const pitMaxZ = 2.68;

    const floorPanels = [
      // 奥側床板 (z = -0.65 .. 1.48)
      { cx: 0, cz: 0.415, w: 11.2, d: 2.13, offU: 0.0, offV: 0.0 },
      // 手前側床板 (z = 2.68 .. 7.40)
      { cx: 0, cz: 5.04, w: 11.2, d: 4.72, offU: 0.17, offV: 0.33 },
      // ピット左床板
      { cx: -3.94, cz: 2.08, w: 3.32, d: 1.20, offU: 0.41, offV: 0.12 },
      // ピット右床板
      { cx: 3.94, cz: 2.08, w: 3.32, d: 1.20, offU: 0.63, offV: 0.52 }
    ];

    floorPanels.forEach(function (fp) {
      const pGeo = createBeveledBeamGeometry(fp.w, 0.12, fp.d, 0.01, 0.006, 2.6);
      applyBoxProjectedUVs(pGeo, 2.6, 2.6, fp.offU, fp.offV);
      const pMesh = new THREE.Mesh(pGeo, materials.ironFloorMat);
      pMesh.position.set(fp.cx, floorY - 0.06, fp.cz);
      archGroup.add(pMesh);
    });

    // ドレンピット底面（y = -2.58m）と内壁＋縁石コーミング枠
    const pitBottom = new THREE.Mesh(
      createBeveledBeamGeometry(4.72, 0.08, 1.36, 0.01, 0.005, 1.8),
      materials.concreteDadoMat
    );
    pitBottom.position.set(0, -2.58, 2.08);
    archGroup.add(pitBottom);

    const coamingShape = createRoundedRectShape(pitMaxX - pitMinX + 0.22, pitMaxZ - pitMinZ + 0.22, 0.04);
    coamingShape.holes.push(createRectHolePath(0, 0, pitMaxX - pitMinX, pitMaxZ - pitMinZ, 0.02));
    const coamingGeo = new THREE.ExtrudeGeometry(coamingShape, {
      depth: 0.26,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.014,
      bevelSegments: 2
    });
    coamingGeo.center();
    coamingGeo.rotateX(Math.PI * 0.5);
    applyBoxProjectedUVs(coamingGeo, 1.2, 1.2, 0, 0);
    const coamingMesh = new THREE.Mesh(coamingGeo, materials.darkCastIronMat);
    coamingMesh.position.set(0, floorY - 0.09, 2.08);
    archGroup.add(coamingMesh);

    // 凹型ドレンピット内の冷却オイル水面（y = -2.42m）
    const coolantGeo = new THREE.PlaneGeometry(4.52, 1.18, 20, 10);
    ensureUv2(coolantGeo);
    coolantWaterMesh = new THREE.Mesh(coolantGeo, materials.coolantWaterMat);
    coolantWaterMesh.rotation.x = -Math.PI * 0.5;
    coolantWaterMesh.position.set(0, -2.42, 2.08);
    coolantWaterMesh.userData.noShadow = true;
    scene.add(coolantWaterMesh);

    // 半開きの鋼製グレーチング格子蓋（8本：左右6枚は水平敷設、中央寄り2枚は点検のため斜めに跳ね上げ開放）
    const grateUnitW = 0.52;
    const grateBarGeo = createBeveledBeamGeometry(grateUnitW, 0.036, 0.048, 0.006, 0.004, 0.8);
    const grateSideGeo = createBeveledBeamGeometry(0.038, 0.042, 1.16, 0.006, 0.004, 0.8);

    function createGratingPanel() {
      const gp = new THREE.Group();
      [-grateUnitW * 0.5 + 0.02, grateUnitW * 0.5 - 0.02].forEach(function (sx) {
        const sRail = new THREE.Mesh(grateSideGeo, materials.darkCastIronMat);
        sRail.position.x = sx;
        gp.add(sRail);
      });
      for (let bi = -4; bi <= 4; bi++) {
        const b = new THREE.Mesh(grateBarGeo, materials.brushedSteelMat);
        b.position.z = bi * 0.125;
        gp.add(b);
      }
      return gp;
    }

    const grateXs = [-1.96, -1.40, -0.84, -0.32, 0.32, 0.84, 1.40, 1.96];
    grateXs.forEach(function (gx, gi) {
      const gp = createGratingPanel();
      if (gi === 3) {
        // 左中央パネルを左ヒンジで斜め開放（中のオイル水面を覗かせる）
        gp.position.set(-0.56, floorY + 0.18, 2.08);
        gp.rotation.z = 0.92;
      } else if (gi === 4) {
        gp.position.set(0.56, floorY + 0.18, 2.08);
        gp.rotation.z = -0.92;
      } else {
        gp.position.set(gx, floorY - 0.005, 2.08);
      }
      archGroup.add(gp);
    });

    // 2. 左右隅スクラップピット：H鋼スキッド付きオーク角材すのこパレット（上面 y = -2.19m で落下塊の浮遊17cmを完全解消）
    const skidGeo = createHBeamGeometry(0.10, 0.10, 0.018, 0.014, 2.28);
    skidGeo.rotateX(Math.PI * 0.5);
    const slatGeo = createBeveledBeamGeometry(0.21, 0.06, 2.26, 0.012, 0.008, 1.2);
    const cornerBracketGeo = createBeveledBeamGeometry(0.14, 0.15, 0.14, 0.014, 0.008, 0.6);
    const curbBeamGeo = createBeveledBeamGeometry(0.16, 0.22, 2.38, 0.024, 0.014, 1.2);

    [-1, 1].forEach(function (sideSign) {
      const palletCenterX = sideSign * 3.34;
      const palletZ = 1.35;

      // H鋼スキッド3本 (y = -2.35 .. -2.25)
      [-0.68, 0.0, 0.68].forEach(function (dx) {
        const skid = new THREE.Mesh(skidGeo, materials.darkCastIronMat);
        skid.position.set(palletCenterX + dx, -2.30, palletZ);
        archGroup.add(skid);
      });

      // オーク角材7本並び (y = -2.25 .. -2.19 -> 上面ピタリ -2.19m)
      for (let si = 0; si < 7; si++) {
        const sx = palletCenterX - 0.78 + si * 0.26;
        const slat = new THREE.Mesh(slatGeo, materials.oakWoodMat);
        slat.position.set(sx, -2.22, palletZ);
        archGroup.add(slat);
      }

      // 四隅の鉄製コーナー金具
      [
        [-0.86, -1.10],
        [0.86, -1.10],
        [-0.86, 1.10],
        [0.86, 1.10]
      ].forEach(function (cb) {
        const br = new THREE.Mesh(cornerBracketGeo, materials.darkCastIronMat);
        br.position.set(palletCenterX + cb[0], -2.265, palletZ + cb[1]);
        archGroup.add(br);
      });

      // 内側ストッパ縁枠（丸太円柱を撤廃し、面取り角材＋鉄バンド留めに刷新）
      const curb = new THREE.Mesh(curbBeamGeo, materials.oakWoodMat);
      curb.position.set(sideSign * 2.38, -2.24, palletZ);
      archGroup.add(curb);

      [-0.85, 0.0, 0.85].forEach(function (bz) {
        const strap = new THREE.Mesh(
          createBeveledBeamGeometry(0.19, 0.24, 0.09, 0.015, 0.008, 0.6),
          materials.darkCastIronMat
        );
        strap.position.set(sideSign * 2.38, -2.23, palletZ + bz);
        archGroup.add(strap);
      });

      // パレット下密着長方形AOデカール
      addContactShadow(palletCenterX, floorY + 0.003, palletZ, 2.08, 2.54, true);
      addContactShadow(sideSign * 2.38, floorY + 0.003, palletZ, 0.42, 2.52, true);
    });

    // 3. 第2層：巨大構造隔壁（バルクヘッド z = -0.42m、全幅10.6m × 全高8.35m × 厚み0.36m）
    // 下部腰壁 y = -2.35..-1.25、上部煉瓦隔壁 y = -1.25..+6.00（中央4.26×5.08貫通開口＋上部高窓＋直径1.1m工業換気扇開口）
    const bhThick = 0.36;
    const bhBrickCenterY = 2.375; // (-1.25 + 6.00) / 2
    const bhBrickH = 7.25;
    const bhShape = createRoundedRectShape(10.6, bhBrickH, 0.04);

    // 中央5×6スロット枠貫通開口 (4.26m × 5.08m, 中心 x=0, y=1.37m -> ローカルY = 1.37 - 2.375 = -1.005)
    bhShape.holes.push(createRectHolePath(0, 1.37 - bhBrickCenterY, 4.26, 5.08, 0.06));
    // 左上：高窓（x = -3.12, y = 4.95, 1.42×1.18m）＋ 工業換気扇丸開口（x = -4.52, y = 4.95, 直径1.10m）
    bhShape.holes.push(createRectHolePath(-3.12, 4.95 - bhBrickCenterY, 1.42, 1.18, 0.03));
    bhShape.holes.push(createCircleHolePath(-4.52, 4.95 - bhBrickCenterY, 0.55, 28));
    // 右上：大型クレラストーリー高窓（x = +3.72, y = 4.95, 2.36×1.20m）
    bhShape.holes.push(createRectHolePath(3.72, 4.95 - bhBrickCenterY, 2.36, 1.20, 0.03));

    const bhGeo = new THREE.ExtrudeGeometry(bhShape, {
      depth: bhThick - 0.04,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 2
    });
    bhGeo.center();
    applyBoxProjectedUVs(bhGeo, 2.88, 1.80, 0.13, 0.07);
    applyWallVertexShading(bhGeo, -bhBrickH * 0.5, bhBrickH * 0.5, 5.3, 1);

    const bulkheadBrickMesh = new THREE.Mesh(bhGeo, materials.brickWallShadedMat);
    bulkheadBrickMesh.position.set(0, bhBrickCenterY, -0.42);
    archGroup.add(bulkheadBrickMesh);

    // 隔壁下部コンクリート腰壁（左右袖 y = -2.35 .. -1.25m、中央は完成層ストック槽）
    [-3.72, 3.72].forEach(function (dx, di) {
      const dadoGeo = createBeveledBeamGeometry(3.16, 1.10, bhThick + 0.04, 0.02, 0.015, 2.2);
      applyBoxProjectedUVs(dadoGeo, 2.2, 1.4, di * 0.43, 0.1);
      const dado = new THREE.Mesh(dadoGeo, materials.concreteDadoMat);
      dado.position.set(dx, -1.80, -0.41);
      archGroup.add(dado);

      // 腰壁笠木モールディング＆床幅木
      const capRail = new THREE.Mesh(
        createBeveledBeamGeometry(3.20, 0.085, bhThick + 0.10, 0.015, 0.012, 1.0),
        materials.darkCastIronMat
      );
      capRail.position.set(dx, -1.23, -0.39);
      archGroup.add(capRail);
    });

    // 隔壁高窓の鉄格子マリオン（縦4分割×横2分割）と回転換気扇シルエット（1.2 rad/s）
    const bhWindowL = buildMullionGrille(1.42, 1.18, 4, 2, 0.042, 0.18);
    bhWindowL.position.set(-3.12, 4.95, -0.42);
    archGroup.add(bhWindowL);

    const bhWindowR = buildMullionGrille(2.36, 1.20, 4, 2, 0.045, 0.18);
    bhWindowR.position.set(3.72, 4.95, -0.42);
    archGroup.add(bhWindowR);

    const bhFan = buildExhaustFanAssembly(1.10);
    bhFan.position.set(-4.52, 4.95, -0.42);
    archGroup.add(bhFan);

    // 隔壁際連続床AOデカール
    addContactShadow(-3.72, floorY + 0.003, -0.22, 3.3, 0.55, true);
    addContactShadow(3.72, floorY + 0.003, -0.22, 3.3, 0.55, true);

    // 4. 第3層：左右工場側壁（x = ±5.15m, z = -0.42m 〜 +6.10m）＋ コンベア搬入ハッチ開口 ＋ 高窓 ＋ H形鋼ピラスター8本
    const swSpanZ = 6.56; // z = -0.44 .. +6.12 (中心 z = 2.84)
    const swCenterZ = 2.84;
    const swBrickH = 7.25; // y = -1.25 .. +6.00 (中心 y = 2.375)

    [-1, 1].forEach(function (sideSign, sIdx) {
      const wx = sideSign * 5.15;
      // sideSign < 0 (左壁): +Y回転90° -> shape X が -Z方向になる (localX = -(worldZ - swCenterZ))
      // sideSign > 0 (右壁): -Y回転90° -> shape X が +Z方向になる (localX = +(worldZ - swCenterZ))
      const zSign = sideSign > 0 ? 1 : -1;

      const swShape = createRoundedRectShape(swSpanZ, swBrickH, 0.04);
      // コンベア搬入ハッチ開口（中心 y = 1.68m, z = 1.24m、幅 1.10m × 高さ 1.25m）
      const hatchLocalX = zSign * (1.24 - swCenterZ);
      const hatchLocalY = 1.68 - bhBrickCenterY;
      swShape.holes.push(createRectHolePath(hatchLocalX, hatchLocalY, 1.10, 1.25, 0.03));

      // 側壁上部クレラストーリー高窓（y = 3.85..5.15 -> 中心 4.50, 高さ 1.30, z = 2.60, 幅 2.20）
      const winLocalX = zSign * (2.60 - swCenterZ);
      const winLocalY = 4.50 - bhBrickCenterY;
      swShape.holes.push(createRectHolePath(winLocalX, winLocalY, 2.20, 1.30, 0.03));

      // 右側壁奥にも換気扇ポート（x = +5.15, y = 4.50, z = 4.65）
      if (sideSign > 0) {
        swShape.holes.push(createCircleHolePath(zSign * (4.65 - swCenterZ), 4.50 - bhBrickCenterY, 0.55, 28));
      }

      const swGeo = new THREE.ExtrudeGeometry(swShape, {
        depth: 0.28,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
        bevelSegments: 2
      });
      swGeo.center();
      applyBoxProjectedUVs(swGeo, 2.88, 1.80, 0.31 + sIdx * 0.47, 0.19 + sIdx * 0.29);
      applyWallVertexShading(swGeo, -swBrickH * 0.5, swBrickH * 0.5, swSpanZ * 0.5, 10 + sIdx);

      const swMesh = new THREE.Mesh(swGeo, materials.brickWallShadedMat);
      swMesh.rotation.y = sideSign < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      swMesh.position.set(wx, bhBrickCenterY, swCenterZ);
      archGroup.add(swMesh);

      // 側壁下部コンクリート腰壁（y = -2.35 .. -1.25m）＋笠木モールディング
      const swDadoGeo = createBeveledBeamGeometry(0.34, 1.10, swSpanZ, 0.02, 0.015, 2.2);
      applyBoxProjectedUVs(swDadoGeo, 2.2, 1.4, sIdx * 0.53, 0.2);
      const swDado = new THREE.Mesh(swDadoGeo, materials.concreteDadoMat);
      swDado.position.set(wx - sideSign * 0.02, -1.80, swCenterZ);
      archGroup.add(swDado);

      const swCap = new THREE.Mesh(
        createBeveledBeamGeometry(0.40, 0.085, swSpanZ, 0.015, 0.012, 1.0),
        materials.darkCastIronMat
      );
      swCap.position.set(wx - sideSign * 0.04, -1.23, swCenterZ);
      archGroup.add(swCap);

      // 側壁クレラストーリー高窓の4×2鉄格子マリオン
      const swWin = buildMullionGrille(2.20, 1.30, 4, 2, 0.042, 0.18);
      swWin.rotation.y = sideSign < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      swWin.position.set(wx, 4.50, 2.60);
      archGroup.add(swWin);

      if (sideSign > 0) {
        const swFan = buildExhaustFanAssembly(1.10);
        swFan.rotation.y = -Math.PI * 0.5;
        swFan.position.set(wx, 4.50, 4.65);
        archGroup.add(swFan);
      }

      // 構造ベイ分割：奥行1.9m間隔のH形鋼ピラスター（壁柱 0.24m×0.22m, 片側4本×左右＝計8本）
      const pilasterGeo = createHBeamGeometry(0.24, 0.22, 0.028, 0.022, 8.28);
      const basePlateGeo = createBeveledBeamGeometry(0.36, 0.045, 0.38, 0.015, 0.008, 0.6);
      [-0.18, 1.72, 3.62, 5.52].forEach(function (pz) {
        const pil = new THREE.Mesh(pilasterGeo, materials.darkCastIronMat);
        pil.rotation.y = Math.PI * 0.5;
        pil.position.set(wx - sideSign * 0.12, 1.79, pz);
        archGroup.add(pil);

        const bp = new THREE.Mesh(basePlateGeo, materials.darkCastIronMat);
        bp.position.set(wx - sideSign * 0.13, floorY + 0.022, pz);
        archGroup.add(bp);

        addContactShadow(wx - sideSign * 0.15, floorY + 0.003, pz, 0.62, 0.64, true);
      });

      // コンベア壁面搬入ハッチ鋼製まぐさ枠 ＋ 奥行1.4m暗がりトンネル ＋ 5枚分割黒ゴム防塵のれん
      const hatchFrameShape = createRoundedRectShape(1.30, 1.44, 0.04);
      hatchFrameShape.holes.push(createRectHolePath(0, 0, 1.08, 1.23, 0.02));
      const hatchFrameGeo = new THREE.ExtrudeGeometry(hatchFrameShape, {
        depth: 0.38,
        bevelEnabled: true,
        bevelThickness: 0.018,
        bevelSize: 0.018,
        bevelSegments: 2
      });
      hatchFrameGeo.center();
      applyBoxProjectedUVs(hatchFrameGeo, 1.0, 1.0, 0, 0);
      const hatchFrame = new THREE.Mesh(hatchFrameGeo, materials.darkCastIronMat);
      hatchFrame.rotation.y = Math.PI * 0.5;
      hatchFrame.position.set(wx - sideSign * 0.02, 1.68, 1.24);
      archGroup.add(hatchFrame);

      // 壁奥の暗がり搬入トンネル（奥行 1.4m）
      const tunnelHoodShape = createRoundedRectShape(1.18, 1.32, 0.03);
      tunnelHoodShape.holes.push(createRectHolePath(0, 0, 1.06, 1.20, 0.02));
      const tunnelGeo = new THREE.ExtrudeGeometry(tunnelHoodShape, {
        depth: 1.42,
        bevelEnabled: false
      });
      tunnelGeo.center();
      applyBoxProjectedUVs(tunnelGeo, 1.2, 1.2, 0, 0);
      const tunnelMesh = new THREE.Mesh(tunnelGeo, materials.darkCastIronMat);
      tunnelMesh.rotation.y = Math.PI * 0.5;
      tunnelMesh.position.set(wx + sideSign * 0.72, 1.68, 1.24);
      archGroup.add(tunnelMesh);

      const tunnelEndCap = new THREE.Mesh(
        createBeveledBeamGeometry(0.08, 1.34, 1.20, 0.02, 0.01, 1.0),
        materials.darkCastIronMat
      );
      tunnelEndCap.position.set(wx + sideSign * 1.42, 1.68, 1.24);
      archGroup.add(tunnelEndCap);

      // 5枚分割の短冊状黒ゴム防塵のれん（ブロック通過域上部に垂下、1枚ごとに微妙な反り角個体差）
      const stripGeo = createBeveledBeamGeometry(0.026, 0.44, 0.195, 0.008, 0.005, 0.6);
      for (let si = 0; si < 5; si++) {
        const sz = 1.24 - 0.42 + si * 0.21;
        const strip = new THREE.Mesh(stripGeo, materials.rubberBeltMat);
        strip.position.set(wx - sideSign * 0.10, 2.07, sz);
        strip.rotation.z = -sideSign * (0.08 + (si % 3) * 0.045);
        strip.rotation.x = (si - 2) * 0.025;
        archGroup.add(strip);
      }

      // 側壁際連続幅木AOデカール
      addContactShadow(wx - sideSign * 0.22, floorY + 0.003, swCenterZ, 0.62, swSpanZ, true);
    });

    // 5. 壁面設備配管の左右非対称配置（左壁：大口径蒸気縦管2本＋丸型無文字圧力計、右壁：コンジット管3本＋配電盤2基＋換気ルーバー）
    buildAsymmetricWallEquipment(archGroup);

    // 6. 左右隔壁面の蒸気アキュムレータピストン（隔壁へ鋳鉄ブラケットで物理固定、浮遊ゼロ）
    [-3.58, 3.58].forEach(function (sx) {
      const pGroup = new THREE.Group();
      pGroup.position.set(sx, 2.68, -0.04);

      // 隔壁固定リブブラケット（z = -0.24 .. +0.04）
      const mountPlate = new THREE.Mesh(
        createBeveledBeamGeometry(0.58, 1.42, 0.06, 0.03, 0.014, 0.8),
        materials.darkCastIronMat
      );
      mountPlate.position.set(0, -0.08, -0.19);
      pGroup.add(mountPlate);

      [-0.44, 0.42].forEach(function (by) {
        const yoke = new THREE.Mesh(
          createBeveledBeamGeometry(0.46, 0.11, 0.34, 0.02, 0.012, 0.6),
          materials.darkCastIronMat
        );
        yoke.position.set(0, by, -0.05);
        pGroup.add(yoke);
      });

      // 段付き鍛造真鍮蒸気シリンダーケーシング
      const casingPts = [
        new THREE.Vector2(0.0, -0.58),
        new THREE.Vector2(0.28, -0.58),
        new THREE.Vector2(0.28, -0.49),
        new THREE.Vector2(0.235, -0.46),
        new THREE.Vector2(0.235, 0.46),
        new THREE.Vector2(0.28, 0.49),
        new THREE.Vector2(0.28, 0.58),
        new THREE.Vector2(0.14, 0.64),
        new THREE.Vector2(0.0, 0.64)
      ];
      const casingGeo = new THREE.LatheGeometry(casingPts, 24);
      ensureUv2(casingGeo);
      const casing = new THREE.Mesh(casingGeo, materials.agedBrassMat);
      pGroup.add(casing);

      const rod = new THREE.Mesh(
        createCollaredShaftGeometry(0.088, 1.04, 0.135, 0.07, 20),
        materials.brushedSteelMat
      );
      rod.position.y = -0.54;
      pGroup.add(rod);

      // 下部受けクロスヘッド台座（隔壁へ固定）
      const lowerGuide = new THREE.Mesh(
        createBeveledBeamGeometry(0.42, 0.22, 0.38, 0.025, 0.014, 0.6),
        materials.darkCastIronMat
      );
      lowerGuide.position.set(0, -1.14, -0.05);
      pGroup.add(lowerGuide);

      archGroup.add(pGroup);
      steamPistons.push({
        group: pGroup,
        rod: rod,
        phaseOffset: sx < 0 ? 0 : Math.PI
      });

      addContactShadow(sx, 2.60, -0.235, 0.82, 1.65, true, 0, 0);
    });

    // 7. 煤・油垂れウェザリングデカール8枚（周期感の完全解消）
    addGrimeDecal(-1.35, 4.15, -0.232, 1.15, 1.65, 0, 0.68);
    addGrimeDecal(0.0, 4.22, -0.232, 1.35, 1.55, 0, 0.62);
    addGrimeDecal(1.35, 4.12, -0.232, 1.18, 1.72, 0, 0.66);
    addGrimeDecal(-3.58, 1.55, -0.232, 1.10, 1.85, 0, 0.74);
    addGrimeDecal(3.58, 1.48, -0.232, 1.15, 1.92, 0, 0.70);
    addGrimeDecal(-4.98, 0.85, 0.85, 1.75, 2.10, Math.PI * 0.5, 0.65);
    addGrimeDecal(4.98, 0.72, 2.15, 1.85, 2.05, -Math.PI * 0.5, 0.62);
    addGrimeDecal(-4.98, -0.45, 3.85, 1.95, 1.80, Math.PI * 0.5, 0.58);

    // 8. 天井リベット留め鋼製ウォーレントラス梁（y = 5.45m 〜 5.95m, z = 0.55m）＋ 保護ケージ付きアンバー回転灯
    buildCeilingWarrenTrussAndBeacon(archGroup);

    // 9. 第1層上部額縁（z = 4.4m, y = 5.75m）：暗い鋳鉄配管とラダーケーブルラック
    buildForegroundOverheadFraming(archGroup);

    enableShadowsRecursively(archGroup);
    scene.add(archGroup);
  }

  function buildAsymmetricWallEquipment(parent) {
    // 【左壁 x = -5.15m】：大口径蒸気縦管2本（径0.11m, 0.075m）、エルボ継ぎ手、U字サドルクランプ、無文字丸型圧力計器盤2基
    const leftX = -4.92;
    [
      { z: 0.36, r: 0.055, h: 6.4, y: 1.15 },
      { z: 0.62, r: 0.038, h: 5.8, y: 0.95 }
    ].forEach(function (p, idx) {
      const pipe = new THREE.Mesh(
        createCollaredShaftGeometry(p.r, p.h, p.r * 1.38, 0.06, 16),
        idx === 0 ? materials.darkCastIronMat : materials.agedBrassMat
      );
      pipe.position.set(leftX, p.y, p.z);
      parent.add(pipe);

      // U字管サドル留め具
      [-1.8, -0.2, 1.4, 3.0].forEach(function (sy) {
        const saddle = new THREE.Mesh(
          createBeveledBeamGeometry(0.14, 0.08, p.r * 3.1, 0.015, 0.008, 0.5),
          materials.darkCastIronMat
        );
        saddle.position.set(leftX - 0.04, sy, p.z);
        parent.add(saddle);
      });
    });

    // 丸型圧力計器盤（文字・目盛り数字一切なし：鍛造真鍮ベゼル＋暗色盤面＋真鍮指針＋強化ガラス窓のみ）
    [
      { y: 0.85, z: 0.36, needleRot: 0.65 },
      { y: 2.35, z: 0.62, needleRot: -0.45 }
    ].forEach(function (gSpec) {
      const gauge = new THREE.Group();
      gauge.position.set(leftX + 0.09, gSpec.y, gSpec.z);
      gauge.rotation.y = Math.PI * 0.5;

      const bezelPts = [
        new THREE.Vector2(0.0, -0.04),
        new THREE.Vector2(0.165, -0.04),
        new THREE.Vector2(0.17, 0.03),
        new THREE.Vector2(0.145, 0.045),
        new THREE.Vector2(0.135, 0.015),
        new THREE.Vector2(0.0, 0.015)
      ];
      const bezelGeo = new THREE.LatheGeometry(bezelPts, 24);
      bezelGeo.rotateX(Math.PI * 0.5);
      ensureUv2(bezelGeo);
      gauge.add(new THREE.Mesh(bezelGeo, materials.agedBrassMat));

      const needle = new THREE.Mesh(
        createBeveledBeamGeometry(0.016, 0.105, 0.012, 0.003, 0.002, 0.2),
        materials.brushedSteelMat
      );
      needle.position.set(
        Math.sin(gSpec.needleRot) * 0.035,
        Math.cos(gSpec.needleRot) * 0.035,
        0.025
      );
      needle.rotation.z = -gSpec.needleRot;
      gauge.add(needle);

      const gGlass = new THREE.Mesh(
        new THREE.CircleGeometry(0.14, 20),
        materials.temperedGlassMat
      );
      ensureUv2(gGlass.geometry);
      gGlass.position.z = 0.038;
      gGlass.userData.noShadow = true;
      gauge.add(gGlass);

      parent.add(gauge);
    });

    // 【右壁 x = +5.15m】：電気コンジット管3本 ＋ 鋳鉄配電ボックス2基 ＋ 鋼製換気ルーバー枠
    const rightX = 4.94;
    [0.24, 0.38, 0.52].forEach(function (cz) {
      const cond = new THREE.Mesh(
        createCollaredShaftGeometry(0.022, 6.2, 0.034, 0.045, 12),
        materials.brushedSteelMat
      );
      cond.position.set(rightX, 1.15, cz);
      parent.add(cond);
    });

    // 鋳鉄配電ボックス2基（無文字、放熱リブ＆真鍮トグルレバー付き）
    [
      { y: 0.42, z: 0.38, w: 0.56, h: 0.72 },
      { y: -0.58, z: 2.85, w: 0.64, h: 0.54 }
    ].forEach(function (bx) {
      const box = new THREE.Mesh(
        createBeveledBeamGeometry(0.22, bx.h, bx.w, 0.025, 0.014, 0.8),
        materials.darkCastIronMat
      );
      box.position.set(rightX - 0.02, bx.y, bx.z);
      parent.add(box);

      const lever = new THREE.Mesh(
        createCollaredShaftGeometry(0.018, 0.22, 0.032, 0.03, 12),
        materials.agedBrassMat
      );
      lever.position.set(rightX - 0.14, bx.y, bx.z + bx.w * 0.36);
      lever.rotation.x = 0.45;
      parent.add(lever);
    });

    // 鋼製換気ルーバー枠（x = +4.96, y = 2.75, z = 4.15）
    const louverGroup = new THREE.Group();
    louverGroup.position.set(rightX, 2.72, 4.12);
    const lFrameShape = createRoundedRectShape(1.12, 0.86, 0.03);
    lFrameShape.holes.push(createRectHolePath(0, 0, 0.96, 0.70, 0.015));
    const lFrameGeo = new THREE.ExtrudeGeometry(lFrameShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2
    });
    lFrameGeo.center();
    applyBoxProjectedUVs(lFrameGeo, 0.8, 0.8, 0, 0);
    const lFrame = new THREE.Mesh(lFrameGeo, materials.darkCastIronMat);
    lFrame.rotation.y = -Math.PI * 0.5;
    louverGroup.add(lFrame);

    const slatGeo = createBeveledBeamGeometry(0.024, 0.075, 0.94, 0.005, 0.004, 0.6);
    for (let li = -3; li <= 3; li++) {
      const sl = new THREE.Mesh(slatGeo, materials.darkCastIronMat);
      sl.position.y = li * 0.095;
      sl.rotation.z = 0.55;
      louverGroup.add(sl);
    }
    parent.add(louverGroup);
  }

  function buildCeilingWarrenTrussAndBeacon(parent) {
    // リベット留め鋼製ウォーレントラス梁（y = 5.45m 〜 5.95m, z = 0.55m）
    // 工場天井スラブ（9:16縦画面でも天井上が虚空に抜けない重厚な暗色鋼板屋根）
    const roofDeck = new THREE.Mesh(
      createBeveledBeamGeometry(11.2, 0.16, 7.6, 0.02, 0.01, 2.8),
      materials.darkCastIronMat
    );
    roofDeck.position.set(0, 6.08, 2.85);
    parent.add(roofDeck);

    const trussGroup = new THREE.Group();
    trussGroup.position.set(0, 5.56, 1.62);

    const chordGeo = createCChannelGeometry(0.34, 0.11, 0.028, 10.5);
    chordGeo.rotateX(Math.PI * 0.5);
    const topChord = new THREE.Mesh(chordGeo, materials.darkCastIronMat);
    topChord.position.y = 0.23;
    trussGroup.add(topChord);

    const botChord = new THREE.Mesh(chordGeo, materials.darkCastIronMat);
    botChord.rotation.x = -Math.PI * 0.5;
    botChord.position.y = -0.23;
    trussGroup.add(botChord);

    // 斜めラチス腹材16本 ＋ ノードガセットプレート
    const panels = 16;
    const spanX = 10.08;
    const dx = spanX / panels; // 0.63m
    const dy = 0.44;
    const diagLen = Math.hypot(dx, dy);
    const diagGeo = createLAngleGeometry(0.065, 0.065, 0.016, diagLen);
    const gussetGeo = createBeveledBeamGeometry(0.18, 0.13, 0.036, 0.015, 0.006, 0.5);

    for (let i = 0; i < panels; i++) {
      const x0 = -spanX * 0.5 + i * dx;
      const x1 = x0 + dx;
      const goingUp = (i & 1) === 0;
      const ang = Math.atan2(dx, dy) * (goingUp ? -1 : 1);

      [-0.12, 0.12].forEach(function (wz) {
        const strut = new THREE.Mesh(diagGeo, materials.darkCastIronMat);
        strut.position.set((x0 + x1) * 0.5, 0, wz);
        strut.rotation.z = ang;
        trussGroup.add(strut);
      });

      const gus = new THREE.Mesh(gussetGeo, materials.darkCastIronMat);
      gus.position.set(x0, goingUp ? -0.18 : 0.18, 0.15);
      trussGroup.add(gus);
    }

    // 副天井横梁（奥行き方向の暗い天井フレームで頭上の深い暗がりを作る）
    const crossTrussGeo = createHBeamGeometry(0.18, 0.24, 0.024, 0.018, 6.2);
    crossTrussGeo.rotateX(Math.PI * 0.5);
    [-3.85, 0.0, 3.85].forEach(function (cx) {
      const cb = new THREE.Mesh(crossTrussGeo, materials.darkCastIronMat);
      cb.position.set(cx, 0.34, 2.15);
      trussGroup.add(cb);
    });

    parent.add(trussGroup);

    // 保護ワイヤーケージ＆鋼製吊りブラケット付きアンバー回転灯（トラス中央下フランジ y = 5.45m に吊り下げ）
    beaconGroup = new THREE.Group();
    beaconGroup.position.set(0.68, 5.30, 1.62);

    // 吊り下げフランジブラケット
    const hangerBracket = new THREE.Mesh(
      createBeveledBeamGeometry(0.46, 0.12, 0.36, 0.025, 0.012, 0.6),
      materials.darkCastIronMat
    );
    hangerBracket.position.y = 0.09;
    beaconGroup.add(hangerBracket);

    // y昇順の外向き法線Latheベース
    const basePts = [
      new THREE.Vector2(0.0, -0.02),
      new THREE.Vector2(0.20, -0.02),
      new THREE.Vector2(0.22, 0.02),
      new THREE.Vector2(0.25, 0.14),
      new THREE.Vector2(0.0, 0.14)
    ];
    const beaconBaseGeo = new THREE.LatheGeometry(basePts, 24);
    ensureUv2(beaconBaseGeo);
    beaconGroup.add(new THREE.Mesh(beaconBaseGeo, materials.agedBrassMat));

    // フレネルリブ法線付きアンバーガラスドーム（y昇順で外向き法線）
    const domePts = [
      new THREE.Vector2(0.0, -0.34),
      new THREE.Vector2(0.12, -0.30),
      new THREE.Vector2(0.17, -0.19),
      new THREE.Vector2(0.18, -0.02)
    ];
    const domeGeo = new THREE.LatheGeometry(domePts, 24);
    ensureUv2(domeGeo);
    const beaconDome = new THREE.Mesh(domeGeo, materials.beaconLensMat);
    beaconDome.userData.noShadow = true;
    beaconGroup.add(beaconDome);

    // 内部回転パラボラ反射鏡
    const reflectorShape = createBeveledBeamGeometry(0.16, 0.19, 0.04, 0.02, 0.008, 0.3);
    const reflector = new THREE.Mesh(reflectorShape, materials.agedBrassMat);
    reflector.position.y = -0.15;
    beaconGroup.add(reflector);
    beaconGroup.userData.reflector = reflector;

    // 保護ワイヤーケージ（細いトーラス2段＋湾曲縦ガード4本）
    [-0.12, -0.26].forEach(function (ry, ri) {
      const cageRingGeo = new THREE.TorusGeometry(ri === 0 ? 0.215 : 0.185, 0.011, 8, 24);
      ensureUv2(cageRingGeo);
      const ring = new THREE.Mesh(cageRingGeo, materials.brushedSteelMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.y = ry;
      beaconGroup.add(ring);
    });

    for (let gi = 0; gi < 4; gi++) {
      const ang = (gi / 4) * Math.PI * 2 + Math.PI * 0.25;
      const gPts = [
        new THREE.Vector3(Math.cos(ang) * 0.215, 0.0, Math.sin(ang) * 0.215),
        new THREE.Vector3(Math.cos(ang) * 0.22, -0.18, Math.sin(ang) * 0.22),
        new THREE.Vector3(Math.cos(ang) * 0.14, -0.34, Math.sin(ang) * 0.14),
        new THREE.Vector3(0, -0.37, 0)
      ];
      const wireGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(gPts), 14, 0.01, 8, false);
      ensureUv2(wireGeo);
      beaconGroup.add(new THREE.Mesh(wireGeo, materials.brushedSteelMat));
    }

    parent.add(beaconGroup);
  }

  function buildForegroundOverheadFraming(parent) {
    // 画面最上部手前（z = 4.4m, y = 5.75m）の暗い鋳鉄配管とケーブルラックによる前景額縁効果
    const frameGroup = new THREE.Group();
    frameGroup.position.set(0, 5.75, 4.40);

    const headerPipe = new THREE.Mesh(
      createCollaredShaftGeometry(0.085, 10.6, 0.125, 0.08, 18),
      materials.darkCastIronMat
    );
    headerPipe.rotation.z = Math.PI * 0.5;
    headerPipe.position.set(0, 0.06, 0.18);
    frameGroup.add(headerPipe);

    // ケーブルラック左右レール＋横ラング
    const rackRailGeo = createCChannelGeometry(0.09, 0.045, 0.014, 10.4);
    [-0.22, 0.22].forEach(function (rz) {
      const rail = new THREE.Mesh(rackRailGeo, materials.darkCastIronMat);
      rail.position.set(0, -0.12, rz);
      frameGroup.add(rail);
    });

    const rungGeo = createBeveledBeamGeometry(0.04, 0.025, 0.44, 0.006, 0.004, 0.5);
    for (let rx = -4.8; rx <= 4.81; rx += 0.6) {
      const rung = new THREE.Mesh(rungGeo, materials.darkCastIronMat);
      rung.position.set(rx, -0.14, 0);
      frameGroup.add(rung);
    }

    parent.add(frameGroup);
  }

  // ==================== 5×6背面スロット枠の立体ソケット化（30マス45°チャンファー枠） ====================

  function buildBacksideSlotFrame() {
    const slotRoot = new THREE.Group();
    const frameWidth = COLS * CELL; // 4.10m
    const frameHeight = ROWS * CELL; // 4.92m
    const centerY = SimMod.BOARD_ORIGIN_Y + (ROWS - 1) * 0.5 * CELL; // 1.37m

    // 1. 表舞台からの光を透過するワイヤー入り曇りガラス拡散板（30セル分の放射グラデーションが正確に一致）
    const backPanelGeo = new THREE.PlaneGeometry(frameWidth, frameHeight);
    ensureUv2(backPanelGeo);
    const backPanel = new THREE.Mesh(backPanelGeo, materials.frostedBacklightMat);
    backPanel.position.set(0, centerY, -0.35);
    backPanel.userData.noShadow = true;
    scene.add(backPanel);

    // 2. 隔壁開口に埋め込まれた重厚なリベット留め鋼製額縁（フランジ幅 0.24m × 奥行 0.52m）
    const surroundOuterW = frameWidth + 0.48; // 4.58m
    const surroundOuterH = frameHeight + 0.48; // 5.40m
    const surroundShape = createRoundedRectShape(surroundOuterW, surroundOuterH, 0.08);
    surroundShape.holes.push(createRectHolePath(0, 0, frameWidth + 0.01, frameHeight + 0.01, 0.02));
    const surroundGeo = new THREE.ExtrudeGeometry(surroundShape, {
      depth: 0.50,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.022,
      bevelSegments: 2
    });
    surroundGeo.center();
    applyBoxProjectedUVs(surroundGeo, 1.4, 1.4, 0, 0);
    const surroundMesh = new THREE.Mesh(surroundGeo, materials.darkCastIronMat);
    surroundMesh.position.set(0, centerY, -0.09);
    slotRoot.add(surroundMesh);

    // 四隅の鍛造コーナーガセット補強板
    const cornerGussetGeo = createBeveledBeamGeometry(0.38, 0.38, 0.06, 0.04, 0.014, 0.6);
    [
      [-surroundOuterW * 0.5 + 0.14, centerY + surroundOuterH * 0.5 - 0.14],
      [surroundOuterW * 0.5 - 0.14, centerY + surroundOuterH * 0.5 - 0.14],
      [-surroundOuterW * 0.5 + 0.14, centerY - surroundOuterH * 0.5 + 0.14],
      [surroundOuterW * 0.5 - 0.14, centerY - surroundOuterH * 0.5 + 0.14]
    ].forEach(function (cp) {
      const cg = new THREE.Mesh(cornerGussetGeo, materials.agedBrassMat);
      cg.position.set(cp[0], cp[1], 0.17);
      slotRoot.add(cg);
    });

    // 3. 30マス（5×6）それぞれの内向き45°面取りチャンファーソケット（InstancedMesh、専用クローンマテリアル）
    const socketGeo = createChamferedSocketGeometry();
    const socketMat = materials.brushedSteelMat.clone();
    const socketInst = new THREE.InstancedMesh(socketGeo, socketMat, COLS * ROWS);
    socketInst.castShadow = true;
    socketInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    let sIdx = 0;
    for (let r = 0; r < ROWS; r++) {
      const cy = SimMod.rowToWorldY(r, 1);
      for (let c = 0; c < COLS; c++) {
        const cx = SimMod.colToWorldX(c, 1);
        dummy.position.set(cx, cy, 0.0);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        socketInst.setMatrixAt(sIdx, dummy.matrix);

        const vShift = 0.90 + detHash(sIdx, 401) * 0.18;
        tint.setRGB(vShift * 0.98, vShift, vShift * 1.02);
        socketInst.setColorAt(sIdx, tint);
        sIdx++;
      }
    }
    socketInst.instanceMatrix.needsUpdate = true;
    if (socketInst.instanceColor) socketInst.instanceColor.needsUpdate = true;
    scene.add(socketInst);

    // 4. 各スロット左右内壁の真鍮製板バネラッチ爪（計60個、InstancedMesh）
    const latchShape = new THREE.Shape();
    latchShape.moveTo(0.0, -0.14);
    latchShape.lineTo(0.022, -0.13);
    latchShape.quadraticCurveTo(0.046, 0.0, 0.022, 0.13);
    latchShape.lineTo(0.0, 0.14);
    latchShape.quadraticCurveTo(0.018, 0.0, 0.0, -0.14);
    latchShape.closePath();
    const latchGeo = new THREE.ExtrudeGeometry(latchShape, {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 1
    });
    latchGeo.center();
    applyBoxProjectedUVs(latchGeo, 0.3, 0.3, 0, 0);

    const latchMat = materials.agedBrassMat.clone();
    const latchInst = new THREE.InstancedMesh(latchGeo, latchMat, COLS * ROWS * 2);
    latchInst.castShadow = true;
    latchInst.receiveShadow = true;

    let lIdx = 0;
    for (let r = 0; r < ROWS; r++) {
      const cy = SimMod.rowToWorldY(r, 1);
      for (let c = 0; c < COLS; c++) {
        const cx = SimMod.colToWorldX(c, 1);
        [-1, 1].forEach(function (side) {
          dummy.position.set(cx + side * 0.336, cy, -0.09);
          dummy.rotation.set(0, side > 0 ? Math.PI : 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          latchInst.setMatrixAt(lIdx, dummy.matrix);

          const bVar = 0.88 + detHash(lIdx, 509) * 0.24;
          tint.setRGB(bVar, bVar * 0.98, bVar * 0.93);
          latchInst.setColorAt(lIdx, tint);
          lIdx++;
        });
      }
    }
    latchInst.instanceMatrix.needsUpdate = true;
    if (latchInst.instanceColor) latchInst.instanceColor.needsUpdate = true;
    scene.add(latchInst);

    // 5. ドラッグ中の列ハイライト発光バー＆列ヒットボックス（操作整合100%維持）
    const glowGeo = createBeveledBeamGeometry(0.095, frameHeight - 0.12, 0.06, 0.02, 0.01, 0.8);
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
      glowBar.position.set(cx, centerY, -0.29);
      slotRoot.add(glowBar);
      columnGuideLights.push(glowMat);

      const hitMesh = new THREE.Mesh(hitGeo, invisibleHitMat);
      hitMesh.position.set(cx, centerY, 0.25);
      hitMesh.userData.boardCol = c;
      hitMesh.userData.noShadow = true;
      scene.add(hitMesh);
      boardColumnHitBoxes.push(hitMesh);
    }

    enableShadowsRecursively(slotRoot);
    scene.add(slotRoot);
  }

  // ==================== 上部角型供給メインダクト・役割差別化3連シュート・三角リブ受け皿・誘導レール弧 ====================

  function buildChutesAndSpringTrays() {
    const chuteRoot = new THREE.Group();

    // 1. 天井裏の大型角型供給メインダクト（y = 5.75m, z = 1.12m、幅 3.8m × 高さ 0.48m × 奥行 0.62m）
    const mainDuctGroup = new THREE.Group();
    mainDuctGroup.position.set(0, 5.54, 1.12);

    const ductBody = new THREE.Mesh(
      createBeveledBeamGeometry(3.84, 0.48, 0.62, 0.045, 0.022, 1.6),
      materials.darkCastIronMat
    );
    mainDuctGroup.add(ductBody);

    // フランジ継ぎ手バンド4箇所
    const flangeBandGeo = createBeveledBeamGeometry(0.08, 0.56, 0.70, 0.03, 0.014, 0.8);
    [-1.82, -0.68, 0.68, 1.82].forEach(function (fx) {
      const fb = new THREE.Mesh(flangeBandGeo, materials.darkCastIronMat);
      fb.position.x = fx;
      mainDuctGroup.add(fb);
    });

    // 点検オーバルハッチ＆ドッグクランプハンドル（文字・記号ゼロ）
    const hatchDoor = new THREE.Mesh(
      createBeveledBeamGeometry(0.62, 0.26, 0.055, 0.09, 0.014, 0.6),
      materials.agedBrassMat
    );
    hatchDoor.position.set(0.0, 0.0, 0.32);
    mainDuctGroup.add(hatchDoor);

    [-0.22, 0.22].forEach(function (hx) {
      const dog = new THREE.Mesh(
        createBeveledBeamGeometry(0.05, 0.11, 0.04, 0.01, 0.006, 0.3),
        materials.brushedSteelMat
      );
      dog.position.set(hx, 0, 0.355);
      mainDuctGroup.add(dog);
    });

    // 天井梁への吊りハンガーストラップ
    const strapGeo = createLAngleGeometry(0.06, 0.06, 0.016, 0.62);
    strapGeo.rotateX(Math.PI * 0.5);
    [-1.55, 1.55].forEach(function (sx) {
      const st = new THREE.Mesh(strapGeo, materials.darkCastIronMat);
      st.position.set(sx, 0.08, -0.32);
      mainDuctGroup.add(st);
    });

    chuteRoot.add(mainDuctGroup);

    // 2. 中央受け皿から5×6スロット枠へ向かう真鍮製誘導ガイドレール弧（文字・矢印ゼロで動線を視覚伝達）
    [-1, 1].forEach(function (sideSign) {
      const arcPts = [
        new THREE.Vector3(sideSign * 0.68, 3.82, 0.88),
        new THREE.Vector3(sideSign * 1.18, 3.45, 0.52),
        new THREE.Vector3(sideSign * 1.72, 2.78, 0.22),
        new THREE.Vector3(sideSign * 2.08, 2.02, 0.06)
      ];
      const arcGeo = new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(arcPts),
        28,
        0.024,
        12,
        false
      );
      ensureUv2(arcGeo);
      const arcMesh = new THREE.Mesh(arcGeo, materials.agedBrassMat);
      chuteRoot.add(arcMesh);

      // ガイドレール支持カラー
      [0, 3].forEach(function (pi) {
        const col = new THREE.Mesh(
          createForgedJointHousingGeometry(0.052, 0.07, 14),
          materials.darkCastIronMat
        );
        col.position.copy(arcPts[pi]);
        chuteRoot.add(col);
      });
    });

    // 3. コイルバネ共通ジオメトリ（巻き数 5.5、分割 64×14）
    const springPts = [];
    const turns = 5.5;
    for (let i = 0; i <= 64; i++) {
      const t = i / 64;
      const ang = t * Math.PI * 2 * turns;
      springPts.push(
        new THREE.Vector3(Math.cos(ang) * 0.165, t * 0.42, Math.sin(ang) * 0.165)
      );
    }
    const springGeo = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(springPts),
      64,
      0.028,
      14,
      false
    );
    ensureUv2(springGeo);

    // バネ上下座金カップ（Lathe y昇順）
    const cupPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.21, 0.0),
      new THREE.Vector2(0.22, 0.038),
      new THREE.Vector2(0.185, 0.042),
      new THREE.Vector2(0.18, 0.016),
      new THREE.Vector2(0.0, 0.016)
    ];
    const springCupGeo = new THREE.LatheGeometry(cupPts, 22);
    ensureUv2(springCupGeo);

    // 隔壁固定用・三角リブ付き鋳鉄片持ちブラケット（z = -0.24m から z = +1.28m まで物理支持）
    const ribShape = new THREE.Shape();
    ribShape.moveTo(-0.24, 0.08);
    ribShape.lineTo(1.30, 0.08);
    ribShape.lineTo(1.30, -0.02);
    ribShape.lineTo(0.86, -0.06);
    ribShape.lineTo(-0.24, -0.58);
    ribShape.closePath();
    // 軽量化丸穴を持つリアルな鋳鉄ガセットリブ
    ribShape.holes.push(createCircleHolePath(0.20, -0.16, 0.11, 18));
    const cantileverRibGeo = new THREE.ExtrudeGeometry(ribShape, {
      depth: 0.075,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2
    });
    // ExtrudeはZ方向なのでY回転-90°でXY平面をZY平面へ変換（shape X -> +Z, shape Y -> +Y）
    cantileverRibGeo.translate(0, 0, -0.0375);
    cantileverRibGeo.rotateY(-Math.PI * 0.5);
    // rotateY(-90°): x' = -z, z' = -x になるため +PI*0.5 にすると x' = z, z' = -x。
    // 直接頂点を (z_shape = px, y_shape = py) になるよう rotateY(Math.PI * 0.5) 後に Z反転せず明示配置しよう:
    const posAttr = cantileverRibGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      posAttr.setZ(i, -posAttr.getZ(i));
    }
    // Z反転で巻き順が反転するためインデックス順序を反転して外向き法線を維持
    if (cantileverRibGeo.index) {
      const idxArr = cantileverRibGeo.index.array;
      for (let i = 0; i < idxArr.length; i += 3) {
        const tmp = idxArr[i + 1];
        idxArr[i + 1] = idxArr[i + 2];
        idxArr[i + 2] = tmp;
      }
    } else {
      for (let i = 0; i < posAttr.count; i += 3) {
        const x1 = posAttr.getX(i + 1), y1 = posAttr.getY(i + 1), z1 = posAttr.getZ(i + 1);
        posAttr.setXYZ(i + 1, posAttr.getX(i + 2), posAttr.getY(i + 2), posAttr.getZ(i + 2));
        posAttr.setXYZ(i + 2, x1, y1, z1);
      }
    }
    cantileverRibGeo.computeVertexNormals();
    applyBoxProjectedUVs(cantileverRibGeo, 1.0, 1.0, 0, 0);

    const trayWoodGeo = createBeveledBeamGeometry(1.16, 0.12, 0.78, 0.045, 0.02, 1.0);
    const trayRubberGeo = createBeveledBeamGeometry(1.04, 0.048, 0.68, 0.035, 0.01, 0.8);
    const trayLipGeo = createBeveledBeamGeometry(0.055, 0.11, 0.76, 0.015, 0.008, 0.5);

    // 4. 3連シュート個別造形（単純複製の完全排除：中央＝大型角丸フランジホッパー＋点検覗き窓、左右＝分岐エルボダクト＋スライド式真鍮シャッターゲート）
    ['chute_center', 'chute_left', 'chute_right'].forEach(function (cid) {
      const src = SimMod.SUPPLY_SOURCES[cid];

      if (cid === 'chute_center') {
        // 中央主供給口：上端 y=5.52m → 下端吐出口 y=4.62m の角丸多段フランジホッパー＋丸型覗き窓リング
        const centerHopper = new THREE.Group();
        centerHopper.position.set(src.spawnX, 5.07, src.spawnZ);

        const upperCollar = new THREE.Mesh(
          createBeveledBeamGeometry(1.18, 0.24, 0.88, 0.08, 0.022, 1.2),
          materials.darkCastIronMat
        );
        upperCollar.position.y = 0.34;
        centerHopper.add(upperCollar);

        const midFunnel = new THREE.Mesh(
          createBeveledBeamGeometry(1.02, 0.42, 0.78, 0.12, 0.028, 1.2),
          materials.darkCastIronMat
        );
        midFunnel.position.y = 0.04;
        centerHopper.add(midFunnel);

        const lowerThroat = new THREE.Mesh(
          createBeveledBeamGeometry(0.88, 0.32, 0.70, 0.14, 0.024, 1.0),
          materials.darkCastIronMat
        );
        lowerThroat.position.y = -0.28;
        centerHopper.add(lowerThroat);

        const nozzleFlange = new THREE.Mesh(
          createBeveledBeamGeometry(0.98, 0.09, 0.78, 0.14, 0.018, 0.8),
          materials.agedBrassMat
        );
        nozzleFlange.position.y = -0.44;
        centerHopper.add(nozzleFlange);

        // 正面の真鍮製点検覗き窓リング＋強化ガラス
        const portholePts = [
          new THREE.Vector2(0.11, 0.0),
          new THREE.Vector2(0.175, 0.0),
          new THREE.Vector2(0.18, 0.042),
          new THREE.Vector2(0.12, 0.048),
          new THREE.Vector2(0.11, 0.02)
        ];
        const portholeGeo = new THREE.LatheGeometry(portholePts, 22);
        portholeGeo.rotateX(Math.PI * 0.5);
        ensureUv2(portholeGeo);
        const porthole = new THREE.Mesh(portholeGeo, materials.agedBrassMat);
        porthole.position.set(0, 0.04, 0.39);
        centerHopper.add(porthole);

        const portGlass = new THREE.Mesh(
          new THREE.CircleGeometry(0.12, 18),
          materials.temperedGlassMat
        );
        ensureUv2(portGlass.geometry);
        portGlass.position.set(0, 0.04, 0.415);
        portGlass.userData.noShadow = true;
        centerHopper.add(portGlass);

        chuteRoot.add(centerHopper);
      } else {
        // 左右追加供給口（第2段階開放）：メインダクトからの分岐エルボダクト＋ガイドレール枠付きスライド真鍮シャッターゲート
        const sideSign = cid === 'chute_left' ? -1 : 1;
        const branchGroup = new THREE.Group();

        // 分岐エルボチューブ (y = 5.54 -> 4.92)
        const elbowCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(src.spawnX - sideSign * 0.18, 5.56, src.spawnZ),
          new THREE.Vector3(src.spawnX - sideSign * 0.06, 5.26, src.spawnZ),
          new THREE.Vector3(src.spawnX, 4.94, src.spawnZ)
        ]);
        const ductTubeGeo = new THREE.TubeGeometry(elbowCurve, 18, 0.39, 16, false);
        ensureUv2(ductTubeGeo);
        branchGroup.add(new THREE.Mesh(ductTubeGeo, materials.darkCastIronMat));

        // 吐出ノズルカラー (y = 4.62..4.94)
        const nozzlePts = [
          new THREE.Vector2(0.41, 0.0),
          new THREE.Vector2(0.47, 0.02),
          new THREE.Vector2(0.47, 0.08),
          new THREE.Vector2(0.41, 0.10),
          new THREE.Vector2(0.42, 0.32),
          new THREE.Vector2(0.38, 0.32)
        ];
        const nozzleGeo = new THREE.LatheGeometry(nozzlePts, 20);
        ensureUv2(nozzleGeo);
        const nozzle = new THREE.Mesh(nozzleGeo, materials.darkCastIronMat);
        nozzle.position.set(src.spawnX, 4.62, src.spawnZ);
        branchGroup.add(nozzle);

        // スライドシャッター用ガイドレール枠（吐出口直下 y = 4.58m）
        [-0.36, 0.36].forEach(function (gz) {
          const gRail = new THREE.Mesh(
            createCChannelGeometry(0.085, 0.055, 0.016, 1.56),
            materials.brushedSteelMat
          );
          gRail.position.set(src.spawnX + sideSign * 0.34, 4.58, src.spawnZ + gz);
          branchGroup.add(gRail);
        });

        // 左右シュート間の個体差補機（左：真鍮リリーフ弁、右：オイラー注油器）
        const auxFitting = new THREE.Mesh(
          createForgedJointHousingGeometry(0.075, 0.16, 14),
          cid === 'chute_left' ? materials.agedBrassMat : materials.brushedSteelMat
        );
        auxFitting.position.set(src.spawnX + sideSign * 0.44, 5.05, src.spawnZ + 0.16);
        branchGroup.add(auxFitting);

        chuteRoot.add(branchGroup);

        // スライド式真鍮シャッターゲート板（リブ補強付き面取りプレート）
        const gateGroup = new THREE.Group();
        gateGroup.position.set(src.spawnX, 4.58, src.spawnZ);
        const gatePlate = new THREE.Mesh(
          createBeveledBeamGeometry(0.86, 0.052, 0.70, 0.03, 0.012, 0.8),
          materials.agedBrassMat
        );
        gateGroup.add(gatePlate);

        const gateHandle = new THREE.Mesh(
          createBeveledBeamGeometry(0.12, 0.09, 0.56, 0.015, 0.008, 0.4),
          materials.darkCastIronMat
        );
        gateHandle.position.set(sideSign * 0.36, -0.04, 0);
        gateGroup.add(gateHandle);

        enableShadowsRecursively(gateGroup);
        scene.add(gateGroup);
        shutterDoors[cid] = gateGroup;
      }

      // 5. 隔壁4本ボルト固定・三角リブ付き鋳鉄片持ちブラケット（y = 3.28m）
      const bracketY = src.trayY - 0.52; // 3.30m
      const bracketGroup = new THREE.Group();
      bracketGroup.position.set(src.trayX, bracketY, 0.0);

      // 隔壁固定4ボルトベースプレート (z = -0.23m)
      const wallFlange = new THREE.Mesh(
        createBeveledBeamGeometry(0.56, 0.74, 0.055, 0.03, 0.012, 0.8),
        materials.darkCastIronMat
      );
      wallFlange.position.set(0, -0.22, -0.215);
      bracketGroup.add(wallFlange);

      // 左右一対の三角ガセット片持ちリブ＋先端バネ受けデッキ
      [-0.18, 0.18].forEach(function (rx) {
        const rib = new THREE.Mesh(cantileverRibGeo, materials.darkCastIronMat);
        rib.position.x = rx;
        bracketGroup.add(rib);
      });

      const seatDeck = new THREE.Mesh(
        createBeveledBeamGeometry(0.54, 0.075, 1.54, 0.025, 0.012, 0.9),
        materials.darkCastIronMat
      );
      seatDeck.position.set(0, 0.045, 0.53);
      bracketGroup.add(seatDeck);

      // 下部真鍮バネ座金カップ＋中央伸縮ガイドピン外筒
      const lowerCup = new THREE.Mesh(springCupGeo, materials.agedBrassMat);
      lowerCup.position.set(0, 0.082, src.trayZ);
      bracketGroup.add(lowerCup);

      const guideSleeve = new THREE.Mesh(
        createCollaredShaftGeometry(0.052, 0.28, 0.072, 0.035, 16),
        materials.darkCastIronMat
      );
      guideSleeve.position.set(0, 0.22, src.trayZ);
      bracketGroup.add(guideSleeve);

      chuteRoot.add(bracketGroup);

      // 隔壁ブラケット根元密着AOデカール
      addContactShadow(src.trayX, bracketY - 0.22, -0.236, 0.78, 0.96, true, 0, 0);

      // コイルバネ本体
      const springMesh = new THREE.Mesh(springGeo, materials.agedBrassMat);
      springMesh.position.set(src.trayX, bracketY + 0.09, src.trayZ);
      springMesh.castShadow = true;
      springMesh.receiveShadow = true;
      scene.add(springMesh);

      // 緩衝受け皿（上部真鍮バネ座金＋中央伸縮ガイドピン内軸＋面取りオーク台＋滑り止めゴム＋真鍮縁ガイド）
      const trayGroup = new THREE.Group();
      trayGroup.position.set(src.trayX, src.trayY, src.trayZ);

      const upperCup = new THREE.Mesh(springCupGeo, materials.agedBrassMat);
      upperCup.rotation.x = Math.PI;
      upperCup.position.y = -0.062;
      trayGroup.add(upperCup);

      const guidePin = new THREE.Mesh(
        createCollaredShaftGeometry(0.032, 0.34, 0.044, 0.03, 14),
        materials.brushedSteelMat
      );
      guidePin.position.y = -0.22;
      trayGroup.add(guidePin);

      const woodPad = new THREE.Mesh(trayWoodGeo, materials.oakWoodMat);
      trayGroup.add(woodPad);

      const rubberTop = new THREE.Mesh(trayRubberGeo, materials.rubberBeltMat);
      rubberTop.position.y = 0.062;
      trayGroup.add(rubberTop);

      [-0.55, 0.55].forEach(function (lx) {
        const lip = new THREE.Mesh(trayLipGeo, materials.agedBrassMat);
        lip.position.set(lx, 0.045, 0);
        trayGroup.add(lip);
      });

      enableShadowsRecursively(trayGroup);
      scene.add(trayGroup);

      trayRigs[cid] = {
        group: trayGroup,
        spring: springMesh,
        baseY: src.trayY
      };
    });

    enableShadowsRecursively(chuteRoot);
    scene.add(chuteRoot);
  }

  // ==================== 左右コンベア（Cチャンネル枠・A字アングル鋼トレッスル脚・駆動プーリー・テンションボルト） ====================

  function buildConveyorBelts() {
    const beltTrackShape = createRoundedRectShape(2.42, 0.19, 0.088);
    const beltTrackGeo = new THREE.ExtrudeGeometry(beltTrackShape, {
      depth: 0.72,
      bevelEnabled: true,
      bevelThickness: 0.024,
      bevelSize: 0.024,
      bevelSegments: 3
    });
    beltTrackGeo.center();
    ensureUv2(beltTrackGeo);

    const sideFrameGeo = createCChannelGeometry(0.16, 0.065, 0.018, 2.52);
    const drumGeo = createForgedJointHousingGeometry(0.115, 0.84, 20);
    drumGeo.rotateY(Math.PI * 0.5);

    ['belt_left', 'belt_right'].forEach(function (bid) {
      const src = SimMod.SUPPLY_SOURCES[bid];
      // 壁面ハッチ内部(x=±5.15)までフレームが貫通してせり出す中心位置
      const innerX = src.stopX - src.dir * 0.12;
      const outerX = -src.dir * 5.25;
      const cx = (innerX + outerX) * 0.5; // ±3.81m
      const beltCenterY = src.beltY - 0.11; // 1.21m

      const group = new THREE.Group();
      group.position.set(cx, beltCenterY, src.beltZ);

      const beltMatClone = materials.rubberBeltMat.clone();
      beltMatClone.map = materials.rubberBeltMat.map.clone();
      beltMatClone.map.needsUpdate = true;

      const beltBody = new THREE.Mesh(beltTrackGeo, beltMatClone);
      beltBody.position.x = src.dir * 0.18;
      group.add(beltBody);

      // 前後Cチャンネル鋼サイドフレーム＋軸受ブロック＋ベルトテンション調整ボルト
      [-0.41, 0.41].forEach(function (sz, szi) {
        const cRail = new THREE.Mesh(sideFrameGeo, materials.darkCastIronMat);
        if (szi === 0) cRail.rotation.y = Math.PI;
        cRail.position.set(src.dir * 0.12, -0.02, sz);
        group.add(cRail);

        // 軸受ピローブロック＆真鍮テンション調整ネジ棒
        const bearingBlock = new THREE.Mesh(
          createBeveledBeamGeometry(0.18, 0.17, 0.09, 0.02, 0.01, 0.5),
          materials.darkCastIronMat
        );
        bearingBlock.position.set(src.dir * 1.28, -0.01, sz);
        group.add(bearingBlock);

        const tensionBolt = new THREE.Mesh(
          createCollaredShaftGeometry(0.018, 0.26, 0.034, 0.035, 10),
          materials.agedBrassMat
        );
        tensionBolt.rotation.z = Math.PI * 0.5;
        tensionBolt.position.set(src.dir * 1.42, -0.01, sz);
        group.add(tensionBolt);

        // 上部真鍮サイドガイドバー
        const guideBar = new THREE.Mesh(
          createCollaredShaftGeometry(0.032, 2.38, 0.048, 0.05, 14),
          materials.agedBrassMat
        );
        guideBar.rotation.z = Math.PI * 0.5;
        guideBar.position.set(src.dir * 0.12, 0.13, sz * 0.96);
        group.add(guideBar);
      });

      // 端部駆動プーリードラム
      const driveDrum = new THREE.Mesh(drumGeo, materials.brushedSteelMat);
      driveDrum.position.set(src.dir * 1.28, -0.01, 0);
      group.add(driveDrum);

      // A字型アングル鋼トレッスル脚（前後2脚×斜めブレース＋床アンカープレート、床 y=-2.35m まで完全接地）
      const dropToFloor = beltCenterY - (-2.35); // 3.56m
      const legLen = 3.52;
      const trestleLegGeo = createLAngleGeometry(0.085, 0.085, 0.018, legLen);
      const footPlateGeo = createBeveledBeamGeometry(0.24, 0.04, 0.24, 0.015, 0.008, 0.5);

      const standLocalX = src.dir * 0.78;
      const standWorldX = cx + standLocalX;

      [-0.36, 0.36].forEach(function (lz) {
        const zTilt = (lz < 0 ? 1 : -1) * 0.065;
        [-0.24, 0.24].forEach(function (lxOff) {
          const xTilt = (lxOff < 0 ? -1 : 1) * 0.085;
          const strut = new THREE.Mesh(trestleLegGeo, materials.darkCastIronMat);
          strut.position.set(standLocalX + lxOff * 0.5, -dropToFloor * 0.5 + 0.02, lz);
          strut.rotation.set(zTilt, 0, -xTilt);
          group.add(strut);

          const footX = standLocalX + lxOff * 1.05;
          const footZ = lz + (lz < 0 ? -0.11 : 0.11);
          const fp = new THREE.Mesh(footPlateGeo, materials.darkCastIronMat);
          fp.position.set(footX, -dropToFloor + 0.02, footZ);
          group.add(fp);

          addContactShadow(
            cx + footX,
            -2.347,
            src.beltZ + footZ,
            0.46,
            0.46,
            true
          );
        });
      });

      // トレッスル水平タイビーム＆斜めXブレース棒
      [-1.15, -2.35].forEach(function (ty) {
        const tieZ = new THREE.Mesh(
          createBeveledBeamGeometry(0.07, 0.07, 0.84, 0.01, 0.006, 0.6),
          materials.darkCastIronMat
        );
        tieZ.position.set(standLocalX, ty, 0);
        group.add(tieZ);
      });

      const xBraceGeo = createCollaredShaftGeometry(0.018, 1.55, 0.03, 0.04, 10);
      [-1, 1].forEach(function (bs) {
        const br = new THREE.Mesh(xBraceGeo, materials.brushedSteelMat);
        br.position.set(standLocalX, -1.75, 0);
        br.rotation.x = bs * 0.48;
        group.add(br);
      });

      // 内端ストッパー油圧ダンパー（物理ブラケット固定）
      const damperMount = new THREE.Mesh(
        createBeveledBeamGeometry(0.14, 0.34, 0.18, 0.02, 0.01, 0.5),
        materials.darkCastIronMat
      );
      damperMount.position.set(src.dir * 1.24, 0.18, 0.36);
      group.add(damperMount);

      const damperPts = [
        new THREE.Vector2(0.0, -0.16),
        new THREE.Vector2(0.14, -0.16),
        new THREE.Vector2(0.14, 0.10),
        new THREE.Vector2(0.165, 0.12),
        new THREE.Vector2(0.165, 0.16),
        new THREE.Vector2(0.0, 0.16)
      ];
      const damperGeo = new THREE.LatheGeometry(damperPts, 18);
      damperGeo.rotateX(Math.PI * 0.5);
      ensureUv2(damperGeo);
      const damper = new THREE.Mesh(damperGeo, materials.agedBrassMat);
      damper.position.set(src.dir * 1.18, 0.28, 0.30);
      group.add(damper);

      enableShadowsRecursively(group);
      scene.add(group);

      beltRigs[bid] = {
        group: group,
        beltMat: beltMatClone,
        damper: damper,
        dir: src.dir
      };

      // トレッスル全体下部の統合AO
      addContactShadow(standWorldX, -2.347, src.beltZ, 0.95, 1.15, true);
    });
  }

  // ==================== 油圧プレス門型コラム構造接続＆完成層ストック槽（5分割モールド底＋面取り強化ガラス） ====================

  function buildHydraulicPressAndCompletedTank() {
    const pressRoot = new THREE.Group();
    const floorY = -2.35;

    // 1. スロット枠下端（y=-1.09m）とストック槽を隙間なく繋ぐ重厚な油圧プレス下部ベッドフレーム
    const pressBed = new THREE.Mesh(
      createBeveledBeamGeometry(4.92, 0.17, 0.72, 0.035, 0.018, 1.6),
      materials.darkCastIronMat
    );
    pressBed.position.set(0, -1.14, 0.02);
    pressRoot.add(pressBed);

    // 2. スロット枠左右外側に床から立ち上がる重厚な鋳鉄プレス門型コラム（x = ±2.34m, 幅0.26m × 奥行0.58m）
    const portalColH = 2.74; // y = -2.35 .. +0.39m
    const portalColGeo = createHBeamGeometry(0.26, 0.58, 0.042, 0.034, portalColH);
    const colBaseGeo = createBeveledBeamGeometry(0.42, 0.06, 0.72, 0.02, 0.012, 0.8);

    const barrelPts = [
      new THREE.Vector2(0.0, -0.28),
      new THREE.Vector2(0.11, -0.28),
      new THREE.Vector2(0.082, -0.22),
      new THREE.Vector2(0.082, 0.20),
      new THREE.Vector2(0.115, 0.22),
      new THREE.Vector2(0.115, 0.28),
      new THREE.Vector2(0.0, 0.28)
    ];
    const barrelGeo = new THREE.LatheGeometry(barrelPts, 20);
    barrelGeo.rotateX(Math.PI * 0.5);
    ensureUv2(barrelGeo);

    [-2.34, 2.34].forEach(function (px) {
      const col = new THREE.Mesh(portalColGeo, materials.darkCastIronMat);
      col.position.set(px, floorY + portalColH * 0.5, 0.04);
      pressRoot.add(col);

      const base = new THREE.Mesh(colBaseGeo, materials.darkCastIronMat);
      base.position.set(px, floorY + 0.03, 0.04);
      pressRoot.add(base);

      addContactShadow(px, floorY + 0.003, 0.04, 0.68, 0.96, true);

      // コラム前面から張り出す固定油圧シリンダーバレル（外径0.16m＋フランジ首輪＋油圧配管）
      const barrel = new THREE.Mesh(barrelGeo, materials.darkCastIronMat);
      barrel.position.set(px, SimMod.BOARD_ORIGIN_Y, 0.22);
      pressRoot.add(barrel);

      const brassGland = new THREE.Mesh(
        createForgedJointHousingGeometry(0.095, 0.08, 18),
        materials.agedBrassMat
      );
      brassGland.rotation.z = Math.PI * 0.5;
      brassGland.position.set(px, SimMod.BOARD_ORIGIN_Y, 0.48);
      pressRoot.add(brassGland);

      // 床からシリンダーへの油圧給油縦パイプ
      const feedPipe = new THREE.Mesh(
        createCollaredShaftGeometry(0.024, 1.55, 0.038, 0.04, 12),
        materials.agedBrassMat
      );
      feedPipe.position.set(px + (px < 0 ? -0.11 : 0.11), -1.55, 0.28);
      pressRoot.add(feedPipe);

      // 伸縮ピストンロッド（径0.085m、pressBeam両端ヨークへ物理連結）
      const pistonRod = new THREE.Mesh(
        createCollaredShaftGeometry(0.0425, 0.52, 0.062, 0.045, 18),
        materials.brushedSteelMat
      );
      pistonRod.rotation.x = Math.PI * 0.5;
      pistonRod.position.set(px, SimMod.BOARD_ORIGIN_Y, 0.34);
      pressRoot.add(pistonRod);
      pressPistonRods.push(pistonRod);
    });

    // 3. 可動プレスビーム（空中浮遊円筒を廃止し、両端ガセット耳で左右門型コラムのピストンロッドと連結）
    pressBarGroup = new THREE.Group();
    pressBarGroup.position.set(0, SimMod.BOARD_ORIGIN_Y, 0.36);

    const pressBeam = new THREE.Mesh(
      createBeveledBeamGeometry(COLS * CELL + 0.28, 0.30, 0.20, 0.05, 0.024, 1.4),
      materials.agedBrassMat
    );
    pressBarGroup.add(pressBeam);

    // プレス前面補強リブ＆両端ピストン連結ラグ
    const stiffener = new THREE.Mesh(
      createBeveledBeamGeometry(COLS * CELL - 0.1, 0.11, 0.08, 0.02, 0.01, 1.2),
      materials.darkCastIronMat
    );
    stiffener.position.z = 0.11;
    pressBarGroup.add(stiffener);

    [-2.34, 2.34].forEach(function (lx) {
      const endLug = new THREE.Mesh(
        createBeveledBeamGeometry(0.32, 0.26, 0.18, 0.03, 0.015, 0.6),
        materials.agedBrassMat
      );
      endLug.position.set(lx, 0, 0.02);
      pressBarGroup.add(endLug);
    });

    enableShadowsRecursively(pressBarGroup);
    scene.add(pressBarGroup);

    // 4. 完成ブロック層ストック槽（y = -2.35 .. -1.15m）
    completedTankGroup = new THREE.Group();
    completedTankGroup.position.set(0, -1.74, -0.02);
    scene.add(completedTankGroup);

    const tankW = COLS * CELL + 0.24; // 4.34m
    const tankH = 1.16;

    // 床据え付け鋳鉄ベース台座（高さ 0.18m: y = -2.35 .. -2.17m）
    const tankPedestal = new THREE.Mesh(
      createBeveledBeamGeometry(tankW + 0.16, 0.18, 0.82, 0.03, 0.016, 1.5),
      materials.darkCastIronMat
    );
    tankPedestal.position.set(0, -0.52, 0.0);
    completedTankGroup.add(tankPedestal);

    // 槽底の5分割モールド受け皿（横1列が押し出され積層される構造を明示）
    const moldCellGeo = createBeveledBeamGeometry(CELL * 0.88, 0.055, 0.56, 0.03, 0.01, 0.8);
    for (let c = 0; c < COLS; c++) {
      const mold = new THREE.Mesh(moldCellGeo, materials.agedBrassMat);
      mold.position.set(SimMod.colToWorldX(c, 1), -0.41, 0.0);
      completedTankGroup.add(mold);
    }

    // 四隅Lアングル鋼柱（面取りExtrudeGeometry）
    const cornerLGeo = createLAngleGeometry(0.11, 0.11, 0.024, tankH - 0.12);
    [
      [-tankW * 0.5, -0.34, 0],
      [tankW * 0.5, -0.34, Math.PI * 0.5],
      [-tankW * 0.5, 0.34, -Math.PI * 0.5],
      [tankW * 0.5, 0.34, Math.PI]
    ].forEach(function (pt) {
      const post = new THREE.Mesh(cornerLGeo, materials.darkCastIronMat);
      post.position.set(pt[0], 0.04, pt[1]);
      post.rotation.y = pt[2];
      completedTankGroup.add(post);
    });

    // 上下真鍮フレーム枠
    const brassRimShape = createRoundedRectShape(tankW + 0.04, 0.72, 0.03);
    brassRimShape.holes.push(createRectHolePath(0, 0, tankW - 0.12, 0.56, 0.02));
    const brassRimGeo = new THREE.ExtrudeGeometry(brassRimShape, {
      depth: 0.065,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2
    });
    brassRimGeo.center();
    brassRimGeo.rotateX(Math.PI * 0.5);
    applyBoxProjectedUVs(brassRimGeo, 1.0, 1.0, 0, 0);

    [-0.41, 0.51].forEach(function (ry) {
      const rim = new THREE.Mesh(brassRimGeo, materials.agedBrassMat);
      rim.position.y = ry;
      completedTankGroup.add(rim);
    });

    // 前面面取り強化ガラス点検窓（専用 createIndustrialGlassTextures マテリアル）＋ 四隅真鍮コーナー金具
    const glassShape = createRoundedRectShape(tankW - 0.14, tankH - 0.24, 0.035);
    const glassGeo = new THREE.ExtrudeGeometry(glassShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2
    });
    glassGeo.center();
    ensureUv2(glassGeo);
    const frontGlass = new THREE.Mesh(glassGeo, materials.temperedGlassMat);
    frontGlass.position.set(0, 0.05, 0.34);
    frontGlass.userData.noShadow = true;
    completedTankGroup.add(frontGlass);

    const glassClipGeo = createBeveledBeamGeometry(0.18, 0.16, 0.05, 0.02, 0.008, 0.4);
    [
      [-tankW * 0.5 + 0.10, 0.45],
      [tankW * 0.5 - 0.10, 0.45],
      [-tankW * 0.5 + 0.10, -0.35],
      [tankW * 0.5 - 0.10, -0.35]
    ].forEach(function (gc) {
      const clip = new THREE.Mesh(glassClipGeo, materials.agedBrassMat);
      clip.position.set(gc[0], gc[1], 0.355);
      completedTankGroup.add(clip);
    });

    enableShadowsRecursively(pressRoot);
    enableShadowsRecursively(completedTankGroup);
    scene.add(pressRoot);

    addContactShadow(0, floorY + 0.003, -0.02, tankW + 0.55, 1.18, true);
  }

  // ==================== 第1層：前景オペレーター作業ブリッジ（鋳鉄H鋼脚接地コンソール＆旋回タレット台座） ====================

  function buildForegroundConsoleAndSwitches() {
    const consoleRoot = new THREE.Group();
    const floorY = -2.35;
    const deskY = -0.36;
    const deskZ = 4.95;

    const deskTopGeo = createBeveledBeamGeometry(1.65, 0.22, 1.15, 0.065, 0.028, 1.2);
    const apronGeo = createBeveledBeamGeometry(1.52, 0.16, 1.02, 0.04, 0.015, 1.0);
    const legH = deskY - 0.11 - floorY; // 1.88m..1.99m
    const hColGeo = createHBeamGeometry(0.14, 0.14, 0.022, 0.018, 1.99);
    const basePlateGeo = createBeveledBeamGeometry(0.28, 0.04, 0.28, 0.015, 0.008, 0.5);
    const diagBraceGeo = createCollaredShaftGeometry(0.0225, 1.86, 0.036, 0.05, 12);

    [-1, 1].forEach(function (sideSign) {
      const cx = sideSign * 2.45;
      const deskGroup = new THREE.Group();

      // 重厚オーク天板＋鋼製縁トリム＋下部鋳鉄エプロン枠
      const topGroup = new THREE.Group();
      topGroup.position.set(cx, deskY, deskZ);
      topGroup.rotation.x = 0.12;
      topGroup.rotation.y = -sideSign * 0.13;

      const oakSlab = new THREE.Mesh(deskTopGeo, materials.oakWoodMat);
      topGroup.add(oakSlab);

      const trimBandShape = createRoundedRectShape(1.68, 1.18, 0.07);
      trimBandShape.holes.push(createRectHolePath(0, 0, 1.58, 1.08, 0.05));
      const trimBandGeo = new THREE.ExtrudeGeometry(trimBandShape, {
        depth: 0.09,
        bevelEnabled: true,
        bevelThickness: 0.01,
        bevelSize: 0.01,
        bevelSegments: 2
      });
      trimBandGeo.center();
      trimBandGeo.rotateX(Math.PI * 0.5);
      applyBoxProjectedUVs(trimBandGeo, 1.0, 1.0, 0, 0);
      const trimBand = new THREE.Mesh(trimBandGeo, materials.darkCastIronMat);
      trimBand.position.y = -0.02;
      topGroup.add(trimBand);

      const apron = new THREE.Mesh(apronGeo, materials.darkCastIronMat);
      apron.position.y = -0.15;
      topGroup.add(apron);

      deskGroup.add(topGroup);

      // 床（y = -2.35m）まで完全接地する鋳鉄H鋼支柱（片側2本×左右＝計4本）＋ 斜めブレース ＋ ベースプレート
      const innerLegX = sideSign * 1.84;
      const outerLegX = sideSign * 3.06;
      const innerLegZ = 4.62;
      const outerLegZ = 5.18;

      [
        [innerLegX, innerLegZ],
        [outerLegX, outerLegZ]
      ].forEach(function (lp) {
        const col = new THREE.Mesh(hColGeo, materials.darkCastIronMat);
        col.position.set(lp[0], floorY + 0.995, lp[1]);
        deskGroup.add(col);

        const bp = new THREE.Mesh(basePlateGeo, materials.darkCastIronMat);
        bp.position.set(lp[0], floorY + 0.02, lp[1]);
        deskGroup.add(bp);

        addContactShadow(lp[0], floorY + 0.003, lp[1], 0.56, 0.56, true);
      });

      // 斜めブレース材（径0.045m）と水平タイビーム
      const brace = new THREE.Mesh(diagBraceGeo, materials.brushedSteelMat);
      brace.position.set(cx, floorY + 0.98, (innerLegZ + outerLegZ) * 0.5);
      brace.rotation.z = sideSign * 0.62;
      brace.rotation.x = -sideSign * 0.24;
      deskGroup.add(brace);

      const tieBeam = new THREE.Mesh(
        createBeveledBeamGeometry(1.36, 0.09, 0.12, 0.015, 0.008, 0.8),
        materials.darkCastIronMat
      );
      tieBeam.position.set(cx, -0.64, 5.12);
      tieBeam.rotation.y = -sideSign * 0.38;
      deskGroup.add(tieBeam);

      // 両手アーム肩基部（x = ±1.92m, y = -0.58m, z = 5.45m）を支える鋳鉄製ガセット付き旋回タレット台座
      const turretPos = new THREE.Vector3(sideSign * 1.92, -0.58, 5.45);
      const cantileverArm = new THREE.Mesh(
        createHBeamGeometry(0.16, 0.18, 0.026, 0.022, 0.92),
        materials.darkCastIronMat
      );
      cantileverArm.rotation.x = Math.PI * 0.5;
      cantileverArm.position.set(sideSign * 1.88, -0.68, 5.04);
      deskGroup.add(cantileverArm);

      // 外径0.36mフランジ台座＋リブ4枚＋油圧マニホールドブロック
      const flangePts = [
        new THREE.Vector2(0.0, -0.11),
        new THREE.Vector2(0.18, -0.11),
        new THREE.Vector2(0.18, -0.05),
        new THREE.Vector2(0.15, -0.03),
        new THREE.Vector2(0.15, 0.04),
        new THREE.Vector2(0.0, 0.04)
      ];
      const turretFlangeGeo = new THREE.LatheGeometry(flangePts, 8); // 8角フランジ台座
      ensureUv2(turretFlangeGeo);
      const turretFlange = new THREE.Mesh(turretFlangeGeo, materials.darkCastIronMat);
      turretFlange.position.copy(turretPos);
      turretFlange.position.y -= 0.06;
      deskGroup.add(turretFlange);

      const gussetRibGeo = createBeveledBeamGeometry(0.038, 0.16, 0.14, 0.01, 0.006, 0.4);
      for (let gi = 0; gi < 4; gi++) {
        const ga = (gi / 4) * Math.PI * 2 + Math.PI * 0.25;
        const gRib = new THREE.Mesh(gussetRibGeo, materials.darkCastIronMat);
        gRib.position.set(
          turretPos.x + Math.cos(ga) * 0.13,
          turretPos.y - 0.15,
          turretPos.z + Math.sin(ga) * 0.13
        );
        gRib.rotation.y = -ga;
        deskGroup.add(gRib);
      }

      // 油圧マニホールドブロック＋真鍮継手
      const manifold = new THREE.Mesh(
        createBeveledBeamGeometry(0.18, 0.15, 0.20, 0.02, 0.01, 0.5),
        materials.agedBrassMat
      );
      manifold.position.set(turretPos.x + sideSign * 0.16, turretPos.y - 0.14, turretPos.z - 0.10);
      deskGroup.add(manifold);

      consoleRoot.add(deskGroup);
      addContactShadow(cx, floorY + 0.003, deskZ - 0.05, 1.85, 1.38, true);
    });

    // 左デスク上：真鍮アコースティックホーン（タップで蓋開閉＆ミュート切替）
    const hornGroup = new THREE.Group();
    hornGroup.position.set(-2.26, -0.22, 4.72);
    hornGroup.rotation.set(-0.28, 0.30, 0);

    const hornPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.16, 0.0),
      new THREE.Vector2(0.16, 0.045),
      new THREE.Vector2(0.068, 0.065)
    ];
    for (let i = 1; i <= 18; i++) {
      const t = i / 18;
      const r = 0.058 + Math.pow(t, 2.25) * 0.225;
      hornPts.push(new THREE.Vector2(r, 0.065 + t * 0.40));
    }
    // ベル開口縁の折り返しリムで内向き法線と厚みを表現
    for (let i = 18; i >= 2; i -= 4) {
      const t = i / 18;
      const r = Math.max(0.03, 0.044 + Math.pow(t, 2.25) * 0.212);
      hornPts.push(new THREE.Vector2(r, 0.065 + t * 0.395));
    }
    hornPts.push(new THREE.Vector2(0.0, 0.10));

    const hornGeo = new THREE.LatheGeometry(hornPts, 28);
    ensureUv2(hornGeo);
    const hornBell = new THREE.Mesh(hornGeo, materials.agedBrassMat);
    hornBell.userData.switchAction = 'TOGGLE_MUTE';
    hornGroup.add(hornBell);

    const hornBase = new THREE.Mesh(
      createBeveledBeamGeometry(0.36, 0.07, 0.36, 0.05, 0.014, 0.5),
      materials.darkCastIronMat
    );
    hornBase.userData.switchAction = 'TOGGLE_MUTE';
    hornGroup.add(hornBase);

    const flapPivot = new THREE.Group();
    flapPivot.position.set(0.28, 0.465, 0);
    const flapPts = [
      new THREE.Vector2(0.0, -0.018),
      new THREE.Vector2(0.275, -0.018),
      new THREE.Vector2(0.285, 0.0),
      new THREE.Vector2(0.27, 0.022),
      new THREE.Vector2(0.0, 0.026)
    ];
    const flapGeo = new THREE.LatheGeometry(flapPts, 24);
    ensureUv2(flapGeo);
    const flapDisk = new THREE.Mesh(flapGeo, materials.agedBrassMat);
    flapDisk.position.set(-0.28, 0.015, 0);
    flapDisk.userData.switchAction = 'TOGGLE_MUTE';
    flapPivot.add(flapDisk);

    const hingeLug = new THREE.Mesh(
      createBeveledBeamGeometry(0.08, 0.06, 0.09, 0.01, 0.006, 0.3),
      materials.darkCastIronMat
    );
    hingeLug.userData.switchAction = 'TOGGLE_MUTE';
    flapPivot.add(hingeLug);

    flapPivot.rotation.z = -1.15;
    hornGroup.add(flapPivot);
    hornFlapMesh = flapPivot;

    consoleRoot.add(hornGroup);
    hornClickableMeshes = [hornBell, hornBase, flapDisk, hingeLug];

    // 右デスク上：無地キノコ型リセットプッシュスイッチ（鍛造真鍮シュラウド＋赤色クリアコート樹脂ボタン）
    const resetGroup = new THREE.Group();
    resetGroup.position.set(2.26, -0.23, 4.72);
    resetGroup.rotation.set(0.18, -0.24, 0);

    const switchBox = new THREE.Mesh(
      createBeveledBeamGeometry(0.46, 0.09, 0.46, 0.05, 0.016, 0.6),
      materials.darkCastIronMat
    );
    switchBox.userData.switchAction = 'RESET_GAME';
    resetGroup.add(switchBox);

    const collarPts = [
      new THREE.Vector2(0.0, 0.02),
      new THREE.Vector2(0.245, 0.02),
      new THREE.Vector2(0.235, 0.14),
      new THREE.Vector2(0.185, 0.16),
      new THREE.Vector2(0.165, 0.06),
      new THREE.Vector2(0.0, 0.06)
    ];
    const collarGeo = new THREE.LatheGeometry(collarPts, 28);
    ensureUv2(collarGeo);
    const resetCollar = new THREE.Mesh(collarGeo, materials.agedBrassMat);
    resetCollar.userData.switchAction = 'RESET_GAME';
    resetGroup.add(resetCollar);

    // y昇順で外向き法線になるキノコ型キャップ
    const capPts = [
      new THREE.Vector2(0.0, 0.06),
      new THREE.Vector2(0.135, 0.06),
      new THREE.Vector2(0.145, 0.10),
      new THREE.Vector2(0.22, 0.12),
      new THREE.Vector2(0.22, 0.19),
      new THREE.Vector2(0.145, 0.245),
      new THREE.Vector2(0.0, 0.26)
    ];
    const capGeo = new THREE.LatheGeometry(capPts, 28);
    ensureUv2(capGeo);
    resetCapMesh = new THREE.Mesh(capGeo, materials.resetCapMat);
    resetCapMesh.position.y = 0.06;
    resetCapMesh.userData.switchAction = 'RESET_GAME';
    resetGroup.add(resetCapMesh);

    consoleRoot.add(resetGroup);
    resetClickableMeshes = [switchBox, resetCollar, resetCapMesh];

    enableShadowsRecursively(consoleRoot);
    scene.add(consoleRoot);
  }

  // ==================== 両手クランプアームの多関節マニピュレータ化（素の球・円柱完全撤廃） ====================

  /**
   * 蛇腹油圧ホース用プリロケートBufferGeometry（24×10分割、毎フレームGCゼロで頂点更新）
   */
  function createDynamicCorrugatedHoseGeometry(segLen, segRad, baseRadius) {
    const rings = segLen + 1;
    const vertsPerRing = segRad + 1;
    const totalVerts = rings * vertsPerRing;
    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const indices = [];

    for (let i = 0; i < rings; i++) {
      const v = i / segLen;
      for (let j = 0; j < vertsPerRing; j++) {
        const u = j / segRad;
        const idx = (i * vertsPerRing + j) * 2;
        uvs[idx] = u;
        uvs[idx + 1] = v * 6.0;
      }
    }

    for (let i = 0; i < segLen; i++) {
      for (let j = 0; j < segRad; j++) {
        const a = i * vertsPerRing + j;
        const b = (i + 1) * vertsPerRing + j;
        const c = (i + 1) * vertsPerRing + (j + 1);
        const d = i * vertsPerRing + (j + 1);
        indices.push(a, b, d, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setIndex(indices);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    const uvAttr = new THREE.BufferAttribute(uvs, 2);
    geo.setAttribute('uv', uvAttr);
    geo.setAttribute('uv2', uvAttr);
    geo.userData = { segLen: segLen, segRad: segRad, baseRadius: baseRadius };
    return geo;
  }

  const _hosePts = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3()
  ];
  const _hoseTan = new THREE.Vector3();
  const _hoseN = new THREE.Vector3();
  const _hoseB = new THREE.Vector3();
  const _hoseUp = new THREE.Vector3(0, 1, 0);
  const _hoseFallback = new THREE.Vector3(1, 0, 0);

  function updateCorrugatedHoseGeometry(geo, pStart, pEnd, sideSign) {
    const segLen = geo.userData.segLen;
    const segRad = geo.userData.segRad;
    const baseR = geo.userData.baseRadius;
    const vertsPerRing = segRad + 1;

    // 5制御点の自然な弛みカテナリー曲線
    _hosePts[0].copy(pStart);
    _hosePts[4].copy(pEnd);
    _hosePts[1].lerpVectors(pStart, pEnd, 0.25);
    _hosePts[1].y -= 0.19;
    _hosePts[1].x += sideSign * 0.06;

    _hosePts[2].lerpVectors(pStart, pEnd, 0.52);
    _hosePts[2].y -= 0.28;
    _hosePts[2].x += sideSign * 0.08;
    _hosePts[2].z += 0.05;

    _hosePts[3].lerpVectors(pStart, pEnd, 0.78);
    _hosePts[3].y -= 0.15;
    _hosePts[3].x += sideSign * 0.04;

    const posAttr = geo.attributes.position;
    const normAttr = geo.attributes.normal;
    const pArr = posAttr.array;
    const nArr = normAttr.array;

    function evalCurve(t, out) {
      // 区分二次ベジェ補間で高速・滑らかにサンプル
      const scaled = t * 4;
      const seg = Math.min(3, Math.floor(scaled));
      const lt = scaled - seg;
      const p0 = _hosePts[seg];
      const p1 = _hosePts[seg + 1];
      out.lerpVectors(p0, p1, lt);
      // 滑らかな垂れ補正
      const sag = Math.sin(t * Math.PI);
      out.y -= sag * 0.06;
    }

    const curP = new THREE.Vector3();
    const nextP = new THREE.Vector3();

    for (let i = 0; i <= segLen; i++) {
      const t = i / segLen;
      evalCurve(t, curP);
      evalCurve(Math.min(1, t + 0.02), nextP);
      if (t > 0.98) {
        evalCurve(Math.max(0, t - 0.02), nextP);
        _hoseTan.subVectors(curP, nextP).normalize();
      } else {
        _hoseTan.subVectors(nextP, curP).normalize();
      }

      const ref = Math.abs(_hoseTan.dot(_hoseUp)) > 0.92 ? _hoseFallback : _hoseUp;
      _hoseB.crossVectors(_hoseTan, ref).normalize();
      _hoseN.crossVectors(_hoseB, _hoseTan).normalize();

      // 蛇腹リブ波形半径
      const rib = 1.0 + 0.18 * Math.sin(t * Math.PI * 2 * 22);
      const r = baseR * rib;

      for (let j = 0; j <= segRad; j++) {
        const phi = (j / segRad) * Math.PI * 2;
        const cp = Math.cos(phi);
        const sp = Math.sin(phi);

        const nx = _hoseN.x * cp + _hoseB.x * sp;
        const ny = _hoseN.y * cp + _hoseB.y * sp;
        const nz = _hoseN.z * cp + _hoseB.z * sp;

        const vIdx = (i * vertsPerRing + j) * 3;
        pArr[vIdx] = curP.x + nx * r;
        pArr[vIdx + 1] = curP.y + ny * r;
        pArr[vIdx + 2] = curP.z + nz * r;

        nArr[vIdx] = nx;
        nArr[vIdx + 1] = ny;
        nArr[vIdx + 2] = nz;
      }
    }

    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
    geo.computeBoundingSphere();
  }

  function buildFirstPersonDualArms() {
    // クレビス二又ヨークブラケット（ベベル0.015m）
    const clevisEarShape = createRoundedRectShape(0.16, 0.24, 0.045);
    const clevisEarGeo = new THREE.ExtrudeGeometry(clevisEarShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2
    });
    clevisEarGeo.center();
    applyBoxProjectedUVs(clevisEarGeo, 0.6, 0.6, 0, 0);

    // 肘・手首の鍛造ギアハウジング（18セグメントLathe＋側面ボルトキャップ＋グリスニップル）
    const jointHousingGeo = createForgedJointHousingGeometry(0.155, 0.22, 18);
    const wristHousingGeo = createForgedJointHousingGeometry(0.138, 0.19, 18);

    // 蛇腹ダストブーツ（Lathe y昇順 -> X軸向き）
    const bootPts = [new THREE.Vector2(0.0, -0.22)];
    for (let bi = 0; bi <= 12; bi++) {
      const bt = bi / 12;
      const br = (bi % 2 === 0 ? 0.056 : 0.038);
      bootPts.push(new THREE.Vector2(br, -0.22 + bt * 0.44));
    }
    bootPts.push(new THREE.Vector2(0.0, 0.22));
    const dustBootGeo = new THREE.LatheGeometry(bootPts, 16);
    dustBootGeo.rotateZ(Math.PI * 0.5);
    ensureUv2(dustBootGeo);

    // 鍛造リブ付き把持爪アーム形状（保持ピース中心 (0, +0.14, -0.34) を隙間なく挟み込む設計）
    const jawFrameShape = new THREE.Shape();
    jawFrameShape.moveTo(-0.04, -0.14);
    jawFrameShape.lineTo(0.08, -0.15);
    jawFrameShape.lineTo(0.125, -0.02);
    jawFrameShape.lineTo(0.095, 0.18);
    jawFrameShape.lineTo(0.015, 0.21);
    jawFrameShape.lineTo(-0.025, 0.17);
    jawFrameShape.lineTo(-0.01, -0.03);
    jawFrameShape.closePath();
    const jawFrameGeo = new THREE.ExtrudeGeometry(jawFrameShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.014,
      bevelSegments: 2
    });
    jawFrameGeo.center();
    applyBoxProjectedUVs(jawFrameGeo, 0.6, 0.6, 0, 0);

    // シェブロン溝付き厚肉ゴムパッド（厚み 0.045m）
    const gripPadGeo = createBeveledBeamGeometry(0.046, 0.34, 0.25, 0.014, 0.008, 0.5);

    // 上腕平行鋼管ロッド（単位長1.0m、径0.048m、中心間隔0.11m）
    const unitTubeGeo = createBeveledBeamGeometry(0.062, 1.0, 0.062, 0.026, 0.005, 0.8);
    const trussWebGeo = createBeveledBeamGeometry(0.022, 0.64, 0.105, 0.01, 0.005, 0.6);

    // 前腕テーパー角断面ハウジング（単位長1.0m、面取り四角柱）
    const foreHousingGeo = createBeveledBeamGeometry(0.135, 1.0, 0.155, 0.032, 0.014, 0.8);

    [-1, 1].forEach(function (sideSign, armIdx) {
      const shoulderAnchor = new THREE.Vector3(sideSign * 1.92, -0.58, 5.45);

      // 1. 肩タレット：二又ヨーク（クレビス）ブラケット＋真鍮ピボット軸ピン（両端六角ナット付き）
      const shoulderTurret = new THREE.Group();
      shoulderTurret.position.copy(shoulderAnchor);

      [-0.095, 0.095].forEach(function (ex) {
        const ear = new THREE.Mesh(clevisEarGeo, materials.darkCastIronMat);
        ear.rotation.y = Math.PI * 0.5;
        ear.position.set(ex, 0.02, 0);
        shoulderTurret.add(ear);
      });

      const pivotPin = new THREE.Mesh(
        createCollaredShaftGeometry(0.038, 0.28, 0.062, 0.032, 6), // 六角ナット端
        materials.agedBrassMat
      );
      pivotPin.rotation.z = Math.PI * 0.5;
      pivotPin.position.y = 0.05;
      shoulderTurret.add(pivotPin);

      enableShadowsRecursively(shoulderTurret);
      scene.add(shoulderTurret);

      // 2. 上腕ブーム：上下2本の平行鋼管ロッド＋中央トラス補強プレート＋並走真鍮油圧シリンダーバレル＆ピストンロッド
      const upperArmGroup = new THREE.Group();
      const upperTwinScaler = new THREE.Group();

      [-0.055, 0.055].forEach(function (tz) {
        const rod = new THREE.Mesh(unitTubeGeo, materials.brushedSteelMat);
        rod.position.set(0, 0.5, tz);
        upperTwinScaler.add(rod);
      });
      const webPlate = new THREE.Mesh(trussWebGeo, materials.darkCastIronMat);
      webPlate.position.set(0, 0.5, 0);
      upperTwinScaler.add(webPlate);
      upperArmGroup.add(upperTwinScaler);

      // 非スケールの鍛造エンドクレビスブロック（引き伸ばし歪みゼロ）
      const upperStartCap = new THREE.Mesh(
        createBeveledBeamGeometry(0.13, 0.14, 0.18, 0.025, 0.012, 0.5),
        materials.darkCastIronMat
      );
      upperStartCap.position.y = 0.07;
      upperArmGroup.add(upperStartCap);

      const upperEndCap = new THREE.Mesh(
        createBeveledBeamGeometry(0.13, 0.14, 0.18, 0.025, 0.012, 0.5),
        materials.darkCastIronMat
      );
      upperArmGroup.add(upperEndCap);

      // 並走する真鍮製油圧シリンダーバレル（径0.065m）と伸縮ピストンロッド
      const cylBarrel = new THREE.Mesh(
        createCollaredShaftGeometry(0.033, 1.08, 0.048, 0.06, 16),
        materials.agedBrassMat
      );
      cylBarrel.position.set(sideSign * 0.095, 0.62, 0.06);
      upperArmGroup.add(cylBarrel);

      const cylPiston = new THREE.Mesh(
        createBeveledBeamGeometry(0.036, 1.0, 0.036, 0.016, 0.003, 0.5),
        materials.brushedSteelMat
      );
      upperArmGroup.add(cylPiston);

      enableShadowsRecursively(upperArmGroup);
      scene.add(upperArmGroup);

      // 肩から肘へ弛んで垂れる蛇腹油圧ホース（24×10分割）
      const hoseGeo = createDynamicCorrugatedHoseGeometry(24, 10, 0.024);
      const hoseMesh = new THREE.Mesh(hoseGeo, materials.rubberBeltMat);
      hoseMesh.castShadow = true;
      hoseMesh.receiveShadow = true;
      scene.add(hoseMesh);

      // 3. 肘ジョイント：鍛造ギアハウジング＋ボルトキャップ＋真鍮グリスニップル
      const elbowGroup = new THREE.Group();
      const elbowBody = new THREE.Mesh(jointHousingGeo, materials.agedBrassMat);
      elbowGroup.add(elbowBody);

      const nipple = new THREE.Mesh(
        createCollaredShaftGeometry(0.014, 0.06, 0.024, 0.015, 8),
        materials.brushedSteelMat
      );
      nipple.position.set(0, 0.165, 0.04);
      elbowGroup.add(nipple);

      enableShadowsRecursively(elbowGroup);
      scene.add(elbowGroup);

      // 4. 前腕ブーム：面取り角断面ハウジング＋手首アクチュエータシリンダー
      const foreArmGroup = new THREE.Group();
      const foreScaler = new THREE.Group();
      const foreBox = new THREE.Mesh(foreHousingGeo, materials.darkCastIronMat);
      foreBox.position.y = 0.5;
      foreScaler.add(foreBox);
      foreArmGroup.add(foreScaler);

      const wristActuatorBarrel = new THREE.Mesh(
        createCollaredShaftGeometry(0.026, 0.85, 0.038, 0.045, 14),
        materials.agedBrassMat
      );
      wristActuatorBarrel.position.set(sideSign * 0.082, 0.52, -0.04);
      foreArmGroup.add(wristActuatorBarrel);

      const wristActuatorRod = new THREE.Mesh(
        createBeveledBeamGeometry(0.028, 1.0, 0.028, 0.012, 0.003, 0.5),
        materials.brushedSteelMat
      );
      foreArmGroup.add(wristActuatorRod);

      enableShadowsRecursively(foreArmGroup);
      scene.add(foreArmGroup);

      // 5. 手首ギアハウジング＋ツインガイドレール＋蛇腹ダストブーツ＋平行リンク把持爪
      const handGroup = new THREE.Group();
      handGroup.userData.armIndex = armIdx;

      const wristHousing = new THREE.Mesh(wristHousingGeo, materials.agedBrassMat);
      handGroup.add(wristHousing);

      const wristNipple = new THREE.Mesh(
        createCollaredShaftGeometry(0.012, 0.05, 0.02, 0.014, 8),
        materials.brushedSteelMat
      );
      wristNipple.position.set(0, 0.145, 0.02);
      handGroup.add(wristNipple);

      // 中央スプレッダギアボックス (0, 0.08, -0.18)
      const gearBox = new THREE.Mesh(
        createBeveledBeamGeometry(0.28, 0.21, 0.24, 0.03, 0.014, 0.6),
        materials.darkCastIronMat
      );
      gearBox.position.set(0, 0.06, -0.15);
      handGroup.add(gearBox);

      // 上下ツインガイドレール（径0.028m）＋両端ストッパブロック
      const railSpan = 1.46;
      const twinRailGeo = createCollaredShaftGeometry(0.014, railSpan, 0.024, 0.035, 12);
      twinRailGeo.rotateZ(Math.PI * 0.5);
      [0.035, 0.125].forEach(function (ry) {
        const rail = new THREE.Mesh(twinRailGeo, materials.brushedSteelMat);
        rail.position.set(0, ry, -0.20);
        handGroup.add(rail);
      });

      // 左右蛇腹ダストブーツ（jawGapに応じて伸縮）
      const leftBoot = new THREE.Mesh(dustBootGeo, materials.rubberBeltMat);
      leftBoot.position.set(-0.32, 0.08, -0.20);
      handGroup.add(leftBoot);

      const rightBoot = new THREE.Mesh(dustBootGeo, materials.rubberBeltMat);
      rightBoot.position.set(0.32, 0.08, -0.20);
      handGroup.add(rightBoot);

      // 左右平行リンク把持爪（保持ピース中心 (0, +0.14, -0.34) に対向する厚肉ゴムパッド）
      function buildJawSide(isRight) {
        const jSign = isRight ? 1 : -1;
        const jGroup = new THREE.Group();

        // ツインレール上のスライドキャリッジ
        const carriage = new THREE.Mesh(
          createBeveledBeamGeometry(0.11, 0.18, 0.13, 0.02, 0.01, 0.5),
          materials.agedBrassMat
        );
        jGroup.add(carriage);

        // 鍛造リブフレーム（レール位置 z=-0.20 から保持ブロック側面 z=-0.34 へ伸びる）
        const frame = new THREE.Mesh(jawFrameGeo, materials.brushedSteelMat);
        frame.scale.x = -jSign;
        frame.position.set(jSign * 0.02, 0.05, -0.14);
        jGroup.add(frame);

        // 外側補強ガセットリブ
        const outerRib = new THREE.Mesh(
          createBeveledBeamGeometry(0.035, 0.24, 0.18, 0.01, 0.006, 0.5),
          materials.darkCastIronMat
        );
        outerRib.position.set(jSign * 0.058, 0.05, -0.14);
        jGroup.add(outerRib);

        // 内側シェブロン溝付き厚肉ゴムパッド（厚み0.046m、内側面のXがほぼ0になり halfGap でブロック側面へ密着）
        const pad = new THREE.Mesh(gripPadGeo, materials.rubberBeltMat);
        pad.position.set(-jSign * 0.012, 0.06, -0.15);
        jGroup.add(pad);

        return jGroup;
      }

      const leftJaw = buildJawSide(false);
      const rightJaw = buildJawSide(true);
      handGroup.add(leftJaw);
      handGroup.add(rightJaw);

      handGroup.traverse(function (c) {
        c.userData.armIndex = armIdx;
      });
      enableShadowsRecursively(handGroup);
      scene.add(handGroup);

      armRigs.push({
        sideSign: sideSign,
        shoulder: shoulderAnchor,
        shoulderTurret: shoulderTurret,
        upperArmGroup: upperArmGroup,
        upperTwinScaler: upperTwinScaler,
        upperEndCap: upperEndCap,
        cylPiston: cylPiston,
        hoseGeo: hoseGeo,
        elbowGroup: elbowGroup,
        foreArmGroup: foreArmGroup,
        foreScaler: foreScaler,
        wristActuatorRod: wristActuatorRod,
        handGroup: handGroup,
        leftBoot: leftBoot,
        rightBoot: rightBoot,
        leftJaw: leftJaw,
        rightJaw: rightJaw
      });
    });
  }

  const _upAxis = new THREE.Vector3(0, 1, 0);
  const _limbDir = new THREE.Vector3();
  const _hoseStart = new THREE.Vector3();
  const _hoseEnd = new THREE.Vector3();

  function orientArticulatedBoom(group, scaler, pA, pB) {
    const len = Math.max(0.15, pA.distanceTo(pB));
    group.position.copy(pA);
    _limbDir.subVectors(pB, pA).normalize();
    group.quaternion.setFromUnitVectors(_upAxis, _limbDir);
    scaler.scale.set(1, len, 1);
    return len;
  }

  function updateArmRigVisual(armIdx, armSim) {
    const rig = armRigs[armIdx];
    const sideSign = rig.sideSign;
    const S = rig.shoulder;
    const H = new THREE.Vector3(armSim.pos.x, armSim.pos.y, armSim.pos.z);

    const mid = S.clone().add(H).multiplyScalar(0.5);
    const dist = S.distanceTo(H);
    const bend = Math.sqrt(Math.max(0.10, 2.65 - Math.min(dist * 0.46, 2.48)));
    const E = mid.add(
      new THREE.Vector3(sideSign * 0.52 * bend, -0.48 * bend, 0.14)
    );

    // 肩タレット旋回角
    rig.shoulderTurret.rotation.y = Math.atan2(E.x - S.x, E.z - S.z) + Math.PI;

    // 上腕ブーム＆油圧ピストンロッド伸縮
    const lenSE = orientArticulatedBoom(rig.upperArmGroup, rig.upperTwinScaler, S, E);
    rig.upperEndCap.position.y = Math.max(0.2, lenSE - 0.07);
    const upperRodLen = Math.max(0.15, lenSE - 0.92);
    rig.cylPiston.scale.set(1, upperRodLen, 1);
    rig.cylPiston.position.set(sideSign * 0.095, 0.88 + upperRodLen * 0.5, 0.06);

    // 蛇腹油圧ホースの動的カテナリー更新
    _hoseStart.set(S.x + sideSign * 0.15, S.y - 0.10, S.z - 0.08);
    _hoseEnd.set(E.x + sideSign * 0.12, E.y - 0.04, E.z + 0.02);
    updateCorrugatedHoseGeometry(rig.hoseGeo, _hoseStart, _hoseEnd, sideSign);

    // 肘ギアハウジング向き更新
    rig.elbowGroup.position.copy(E);
    rig.elbowGroup.rotation.y = (E.x - H.x) * 0.25;
    rig.elbowGroup.rotation.z = sideSign * 0.18;

    // 前腕ブーム＆手首アクチュエータ伸縮
    const lenEH = orientArticulatedBoom(rig.foreArmGroup, rig.foreScaler, E, H);
    const foreRodLen = Math.max(0.12, lenEH - 0.72);
    rig.wristActuatorRod.scale.set(1, foreRodLen, 1);
    rig.wristActuatorRod.position.set(sideSign * 0.082, 0.72 + foreRodLen * 0.5, -0.04);

    // 手首・平行リンククランプ更新
    rig.handGroup.position.copy(H);
    const heldCount = sim.getHeldCount();
    const tiltZ =
      heldCount === 2 && armSim.heldPieceId !== null
        ? Math.sin(armSim.swayPhase) * 0.14
        : (H.x - S.x) * -0.06;
    rig.handGroup.rotation.set(0.14, (S.x - H.x) * 0.09, tiltZ);

    const halfGap = clampVal(armSim.jawGap * 0.5, 0.22, 1.24);
    rig.leftJaw.position.set(-halfGap, 0.08, -0.19);
    rig.rightJaw.position.set(halfGap, 0.08, -0.19);

    // 蛇腹ダストブーツ伸縮（中央ギアボックス端 ±0.14 から ±(halfGap-0.05) まで）
    const bootSpan = Math.max(0.08, halfGap - 0.19);
    const bootCenter = 0.14 + bootSpan * 0.5;
    rig.leftBoot.position.x = -bootCenter;
    rig.rightBoot.position.x = bootCenter;
    rig.leftBoot.scale.x = bootSpan / 0.44;
    rig.rightBoot.scale.x = bootSpan / 0.44;

    const pinchAngle = armSim.heldPieceId !== null ? 0.035 : -0.09;
    rig.leftJaw.rotation.z = -pinchAngle;
    rig.rightJaw.rotation.z = pinchAngle;
  }

  // ==================== InstancedMesh小物ディテール＆個体差（色ムラ±12%・六角回転ばらつき） ====================

  function buildInstancedDetails() {
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    // 1. 丸頭鍛造リベット（y昇順外向き法線Lathe、約190個、1個ごとに±12%明度・煤酸化色ムラ）
    const rivetPts = [
      new THREE.Vector2(0.048, 0.0),
      new THREE.Vector2(0.046, 0.014),
      new THREE.Vector2(0.034, 0.032),
      new THREE.Vector2(0.0, 0.038)
    ];
    const rivetGeo = new THREE.LatheGeometry(rivetPts, 14);
    rivetGeo.rotateX(Math.PI * 0.5);
    ensureUv2(rivetGeo);

    const rivetCoords = [];
    const centerY = SimMod.BOARD_ORIGIN_Y + (ROWS - 1) * 0.5 * CELL;
    const surW = COLS * CELL + 0.30;
    const surH = ROWS * CELL + 0.30;

    // 5×6隔壁額縁フランジ周囲のリベット列
    for (let i = 0; i < 16; i++) {
      const ry = centerY - surH * 0.5 + (i / 15) * surH;
      rivetCoords.push({ x: -surW * 0.5, y: ry, z: 0.16, rx: 0, ry: 0 });
      rivetCoords.push({ x: surW * 0.5, y: ry, z: 0.16, rx: 0, ry: 0 });
    }
    for (let i = 1; i < 13; i++) {
      const rx = -surW * 0.5 + (i / 13) * surW;
      rivetCoords.push({ x: rx, y: centerY + surH * 0.5, z: 0.16, rx: 0, ry: 0 });
      rivetCoords.push({ x: rx, y: centerY - surH * 0.5, z: 0.16, rx: 0, ry: 0 });
    }
    // ウォーレントラス上下フランジのリベット列
    for (let i = 0; i < 36; i++) {
      const bx = -4.9 + (i / 35) * 9.8;
      rivetCoords.push({ x: bx, y: 5.78, z: 1.78, rx: 0, ry: 0 });
      rivetCoords.push({ x: bx, y: 5.34, z: 1.78, rx: 0, ry: 0 });
    }
    // 上部メインダクト継ぎ手フランジ＆油圧プレスベッドのリベット列
    [-1.82, -0.68, 0.68, 1.82].forEach(function (fx) {
      [-0.18, 0.0, 0.18].forEach(function (fy) {
        rivetCoords.push({ x: fx, y: 5.54 + fy, z: 1.44, rx: 0, ry: 0 });
      });
    });
    for (let i = 0; i < 18; i++) {
      const px = -2.25 + (i / 17) * 4.50;
      rivetCoords.push({ x: px, y: -1.14, z: 0.38, rx: 0, ry: 0 });
    }
    // 側壁ピラスター柱のリベット
    [-1, 1].forEach(function (sideSign) {
      [-0.18, 1.72, 3.62].forEach(function (pz) {
        for (let k = 0; k < 5; k++) {
          rivetCoords.push({
            x: sideSign * 4.91,
            y: -0.8 + k * 1.15,
            z: pz,
            rx: 0,
            ry: -sideSign * Math.PI * 0.5
          });
        }
      });
    });

    // Three.js r128 互換：InstancedMesh専用にマテリアルをクローンし全インスタンスにsetColorAt適用
    const rivetMat = materials.agedBrassMat.clone();
    const rivetInst = new THREE.InstancedMesh(rivetGeo, rivetMat, rivetCoords.length);
    rivetInst.castShadow = true;
    rivetInst.receiveShadow = true;

    rivetCoords.forEach(function (rc, idx) {
      const jitterScale = 0.92 + detHash(idx, 701) * 0.16;
      dummy.position.set(rc.x, rc.y, rc.z);
      dummy.rotation.set(rc.rx, rc.ry, detHash(idx, 709) * Math.PI * 2);
      dummy.scale.set(jitterScale, jitterScale, jitterScale);
      dummy.updateMatrix();
      rivetInst.setMatrixAt(idx, dummy.matrix);

      // 明度 ±12% ＆ 煤け・酸化色相微差
      const lum = 0.88 + detHash(idx, 719) * 0.24;
      const warm = 0.95 + detHash(idx, 727) * 0.10;
      tint.setRGB(lum * warm, lum, lum * (2.0 - warm));
      rivetInst.setColorAt(idx, tint);
    });
    rivetInst.instanceMatrix.needsUpdate = true;
    if (rivetInst.instanceColor) rivetInst.instanceColor.needsUpdate = true;
    scene.add(rivetInst);

    // 2. 六角ボルト頭（ベースプレート・ブラケット・ストック槽ガラス留め具・コンソール脚元：計110個＋ランダム六角回転角）
    const hexShape = new THREE.Shape();
    for (let hi = 0; hi < 6; hi++) {
      const a = (hi / 6) * Math.PI * 2;
      const hx = Math.cos(a) * 0.032;
      const hy = Math.sin(a) * 0.032;
      if (hi === 0) hexShape.moveTo(hx, hy);
      else hexShape.lineTo(hx, hy);
    }
    hexShape.closePath();
    const boltGeo = new THREE.ExtrudeGeometry(hexShape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 1
    });
    boltGeo.center();
    ensureUv2(boltGeo);

    const boltCoords = [];
    // コンソールH鋼4本脚ベースプレート（各4本＝16本）
    [-1, 1].forEach(function (s) {
      [
        [s * 1.84, 4.62],
        [s * 3.06, 5.18]
      ].forEach(function (lp) {
        [
          [-0.095, -0.095],
          [0.095, -0.095],
          [-0.095, 0.095],
          [0.095, 0.095]
        ].forEach(function (off) {
          boltCoords.push({
            x: lp[0] + off[0],
            y: -2.305,
            z: lp[1] + off[1],
            up: true
          });
        });
      });
    });

    // 油圧プレス門型コラムベース＆コンベアトレッスル脚アンカーボルト
    [-2.34, 2.34].forEach(function (px) {
      [
        [-0.15, -0.26],
        [0.15, -0.26],
        [-0.15, 0.26],
        [0.15, 0.26]
      ].forEach(function (off) {
        boltCoords.push({ x: px + off[0], y: -2.285, z: 0.04 + off[1], up: true });
      });
    });

    // 隔壁受け皿片持ちブラケット（各4本×3箇所＝12本）
    [-1.35, 0.0, 1.35].forEach(function (tx) {
      [
        [-0.20, 0.02],
        [0.20, 0.02],
        [-0.20, -0.46],
        [0.20, -0.46]
      ].forEach(function (off) {
        boltCoords.push({ x: tx + off[0], y: 3.30 + off[1], z: -0.18, up: false });
      });
    });

    // 完成層ストック槽前面ガラス四隅金具ボルト8本＋台座アンカーボルト
    const tankHW = (COLS * CELL + 0.24) * 0.5;
    [
      [-tankHW + 0.10, -1.29],
      [tankHW - 0.10, -1.29],
      [-tankHW + 0.10, -2.09],
      [tankHW - 0.10, -2.09]
    ].forEach(function (gc) {
      [-0.045, 0.045].forEach(function (bx) {
        boltCoords.push({ x: gc[0] + bx, y: gc[1], z: 0.365, up: false });
      });
    });

    // すのこパレット四隅コーナー金具ボルト
    [-3.34, 3.34].forEach(function (px) {
      [
        [-0.86, -1.10],
        [0.86, -1.10],
        [-0.86, 1.10],
        [0.86, 1.10]
      ].forEach(function (cb) {
        boltCoords.push({ x: px + cb[0], y: -2.185, z: 1.35 + cb[1], up: true });
      });
    });

    const boltMat = materials.brushedSteelMat.clone();
    const boltInst = new THREE.InstancedMesh(boltGeo, boltMat, boltCoords.length);
    boltInst.castShadow = true;
    boltInst.receiveShadow = true;

    boltCoords.forEach(function (bc, idx) {
      const randYaw = detHash(idx, 811) * Math.PI * 2;
      dummy.position.set(bc.x, bc.y, bc.z);
      if (bc.up) {
        dummy.rotation.set(-Math.PI * 0.5, 0, randYaw);
      } else {
        dummy.rotation.set(0, 0, randYaw);
      }
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      boltInst.setMatrixAt(idx, dummy.matrix);

      const lum = 0.86 + detHash(idx, 823) * 0.26;
      tint.setRGB(lum * 0.96, lum, lum * 1.03);
      boltInst.setColorAt(idx, tint);
    });
    boltInst.instanceMatrix.needsUpdate = true;
    if (boltInst.instanceColor) boltInst.instanceColor.needsUpdate = true;
    scene.add(boltInst);

    // 3. コンベア下部アイドラローラー（段付き旋削ローラー、32本）
    const rollerGeo = createCollaredShaftGeometry(0.068, 0.78, 0.082, 0.045, 16);
    rollerGeo.rotateX(Math.PI * 0.5);

    ['belt_left', 'belt_right'].forEach(function (bid) {
      const src = SimMod.SUPPLY_SOURCES[bid];
      const cx = (src.spawnX + src.stopX) * 0.5;
      for (let i = 0; i < 16; i++) {
        const lx = cx - 1.06 + (i / 15) * 2.12;
        rollerTransforms.push({
          x: lx,
          y: src.beltY - 0.12,
          z: src.beltZ,
          dir: src.dir
        });
      }
    });

    const rollerMat = materials.brushedSteelMat.clone();
    rollerInstancedMesh = new THREE.InstancedMesh(
      rollerGeo,
      rollerMat,
      rollerTransforms.length
    );
    rollerInstancedMesh.castShadow = true;
    rollerInstancedMesh.receiveShadow = true;

    rollerTransforms.forEach(function (rt, idx) {
      dummy.position.set(rt.x, rt.y, rt.z);
      dummy.rotation.set(0, 0, detHash(idx, 907) * Math.PI);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      rollerInstancedMesh.setMatrixAt(idx, dummy.matrix);

      const lum = 0.88 + detHash(idx, 919) * 0.24;
      tint.setRGB(lum, lum, lum * 1.02);
      rollerInstancedMesh.setColorAt(idx, tint);
    });
    rollerInstancedMesh.instanceMatrix.needsUpdate = true;
    if (rollerInstancedMesh.instanceColor) rollerInstancedMesh.instanceColor.needsUpdate = true;
    scene.add(rollerInstancedMesh);

    // 4. 鋳鉄放熱フィン群（面取りExtrude、個体差明度±12%付き）
    const finGeo = createBeveledBeamGeometry(0.068, 0.48, 0.22, 0.018, 0.010, 0.5);
    const finCoords = [];
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 12; i++) {
        finCoords.push({
          x: side * 4.94,
          y: -1.78,
          z: 0.35 + i * 0.42,
          ry: side * Math.PI * 0.5,
          scaleY: 0.92 + (i % 3) * 0.08
        });
      }
      for (let j = 0; j < 10; j++) {
        finCoords.push({
          x: side * (2.68 + j * 0.20),
          y: -1.78,
          z: -0.18,
          ry: 0,
          scaleY: 0.94 + (j % 2) * 0.1
        });
      }
    }

    const finMat = materials.darkCastIronMat.clone();
    const finInst = new THREE.InstancedMesh(finGeo, finMat, finCoords.length);
    finInst.castShadow = true;
    finInst.receiveShadow = true;

    finCoords.forEach(function (fc, idx) {
      dummy.position.set(fc.x, fc.y, fc.z);
      dummy.rotation.set(0, fc.ry, 0);
      dummy.scale.set(1, fc.scaleY, 1);
      dummy.updateMatrix();
      finInst.setMatrixAt(idx, dummy.matrix);

      const lum = 0.88 + detHash(idx, 977) * 0.24;
      tint.setRGB(lum, lum * 0.99, lum * 1.02);
      finInst.setColorAt(idx, tint);
    });
    finInst.instanceMatrix.needsUpdate = true;
    if (finInst.instanceColor) finInst.instanceColor.needsUpdate = true;
    scene.add(finInst);
  }

  // ==================== シミュレーション状態 → 3Dシーン同期 ====================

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
        const pulse = 0.28 + 0.18 * Math.sin(sim.time * 9.0 + p.id);
        entry.mat.emissive.setHex(0x883008);
        entry.mat.emissiveIntensity = p.braced ? 0.16 : pulse;
      } else if (p.mode === 'HELD') {
        entry.mat.emissive.setHex(0x2c2416);
        entry.mat.emissiveIntensity = 0.20;
      } else if (p.mode === 'TRAY_REST' && !sim.started) {
        entry.mat.emissive.setHex(0x1f3e3a);
        entry.mat.emissiveIntensity = 0.20 + 0.14 * Math.sin(sim.time * 3.4);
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
    const layerThickness = 0.135;
    const visibleCapacity = 6;
    const sinkOffset =
      totalLayers > visibleCapacity
        ? (totalLayers - visibleCapacity) * layerThickness
        : 0;
    for (let i = 0; i < totalLayers; i++) {
      const yLocal = -0.32 + i * layerThickness - sinkOffset;
      completedLayerMeshes[i].position.y = yLocal;
      completedLayerMeshes[i].visible = yLocal >= -0.38;
    }

    updateArmRigVisual(0, sim.arms[0]);
    updateArmRigVisual(1, sim.arms[1]);

    Object.keys(trayRigs).forEach(function (cid) {
      const tr = trayRigs[cid];
      const defl = sim.trays[cid].deflection;
      tr.group.position.y = tr.baseY + defl;
      const springScaleY = clampVal((0.42 + defl) / 0.42, 0.35, 1.32);
      tr.spring.scale.set(1, springScaleY, 1);
    });

    ['chute_left', 'chute_right'].forEach(function (cid) {
      const door = shutterDoors[cid];
      if (!door) return;
      const openTarget =
        sim.stage >= 2 ? (cid === 'chute_left' ? -0.78 : 0.78) : 0;
      const baseX = SimMod.SUPPLY_SOURCES[cid].spawnX;
      door.position.x +=
        (baseX + openTarget - door.position.x) * Math.min(1, dt * 5.0);
    });

    ['belt_left', 'belt_right'].forEach(function (bid) {
      const rig = beltRigs[bid];
      const bSim = sim.belts[bid];
      rig.beltMat.map.offset.x = -bSim.phase * rig.dir * 0.35;
      rig.damper.position.z = 0.30 - bSim.damperStroke * 0.22;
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
      const zTravel = Math.sin(st * Math.PI) * 0.38;
      const yTravel = Math.sin(st * Math.PI) * 0.20;
      pressBarGroup.position.z = 0.36 - zTravel;
      pressBarGroup.position.y = SimMod.BOARD_ORIGIN_Y - yTravel;

      pressPistonRods.forEach(function (rod) {
        rod.position.z = 0.34 - zTravel * 0.55;
        rod.position.y = SimMod.BOARD_ORIGIN_Y - yTravel * 0.5;
      });
    }

    // 工業換気扇シルエットのゆっくりとした回転（1.2 rad/s）
    exhaustFans.forEach(function (rotor) {
      rotor.rotation.z += dt * 1.2;
    });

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
      const targetIntensity = inSpan ? 1.15 : activeHeld ? 0.22 : 0.04;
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
        beaconPointLight.intensity = 1.15 + 0.75 * Math.sin(sim.time * 10.0);
      } else {
        materials.beaconLensMat.emissive.setHex(0xe67a14);
        beaconPointLight.color.setHex(0xff9424);
        beaconPointLight.intensity =
          0.72 + 0.32 * Math.sin(refl.rotation.y * 2.0) * (sim.stage * 0.42);
      }
    }

    steamPistons.forEach(function (sp) {
      const stroke = Math.sin(sim.time * 2.4 * tempoFactor + sp.phaseOffset);
      sp.rod.position.y = -0.54 + stroke * 0.17;
    });

    if (coolantWaterMesh) {
      materials.coolantWaterMat.map.offset.x = Math.sin(sim.time * 0.32) * 0.06;
      materials.coolantWaterMat.normalMap.offset.y = sim.time * 0.035;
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
    const cellShape = createRoundedRectShape(CELL * 0.92, 0.115, 0.025);
    const cellGeo = new THREE.ExtrudeGeometry(cellShape, {
      depth: 0.52,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2
    });
    cellGeo.center();
    applyBoxProjectedUVs(cellGeo, CELL, CELL, 0.5, 0.5);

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

  // ==================== 適応FOV＆上部見切れゼロの動的裏方カメラ ====================

  function updateDynamicCamera(dt) {
    const w = Math.max(window.innerWidth, 1);
    const h = Math.max(window.innerHeight, 1);
    const aspect = w / h;
    const zOffset = computeAdaptiveZOffset(aspect);
    const baseX = computeAdaptiveBaseX(aspect);

    const heldCount = sim.getHeldCount();
    let targetX = baseX + camCtrl.orbitYaw * 1.65;
    let targetY = 1.88 + camCtrl.orbitPitch * 1.05;
    let targetZ = 9.80 + zOffset;
    let lookX = 0.0 + camCtrl.orbitYaw * 1.95;
    let lookY = 1.76 + camCtrl.orbitPitch * 1.20;
    let lookZ = 0.10;
    let targetRoll = 0;

    if (sim.dragState.active) {
      // ドラッグ中も上部受け皿が見切れない targetZ = 8.45m (+アスペクト後退分)
      targetX += clampVal(sim.dragState.pointerX * 0.32, -1.05, 1.05);
      targetY += clampVal((sim.dragState.pointerY - 1.45) * 0.22, -0.42, 0.48);
      targetZ = 8.45 + zOffset * 0.88;
      lookX += sim.dragState.pointerX * 0.44;
      lookY += (sim.dragState.pointerY - 1.35) * 0.25;
      targetRoll = clampVal(-sim.dragState.pointerX * 0.02, -0.045, 0.045);
    } else if (heldCount === 2) {
      targetY -= 0.14;
      targetZ = 9.32 + zOffset;
      targetRoll = Math.sin(sim.arms[0].swayPhase) * 0.022;
      targetX += Math.sin(sim.arms[0].swayPhase) * 0.085;
    } else if (heldCount === 1) {
      const armIdx = sim.arms[0].heldPieceId !== null ? 0 : 1;
      targetX += armIdx === 0 ? -0.18 : 0.18;
      targetZ = 9.42 + zOffset;
    }

    targetY += Math.sin(sim.time * 1.35) * 0.022;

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

  // ==================== タップ＆ドラッグ操作体系（完全維持） ====================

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

  window.addEventListener('load', init);
})();

/* ============================================================================
 * 【3D全面刷新仕様：PBRマテリアル＆プロシージャルIBL対応表】
 * - PMREM環境照明：createWorkshopEnvTexture(512×256) -> scene.environment
 * - 単色ベタ塗りゼロ／全主要表面を3×3 Sobel法線(normalMap)・AO(aoMap)・ラフネス(roughnessMap)・アルベド(map)で構成
 * ----------------------------------------------------------------------------
 * マテリアル名            | Three.js種別         | 解像度    | 使用マップ＆光学特性
 * ------------------------|----------------------|-----------|-------------------------------------------------------
 * ironFloorMat            | MeshStandardMaterial | 1024×1024 | map, normalMap, roughnessMap, aoMap (摩耗ラグ0.28/油0.14/煤0.88)
 * brickWallMat/ShadedMat  | MeshStandardMaterial | 1024×1024 | map, normalMap, roughnessMap, aoMap + 頂点カラー非対称陰影 (24×12非周期煉瓦)
 * concreteDadoMat         | MeshStandardMaterial | 512×512   | map, normalMap, roughnessMap, aoMap (腰壁・ドレンピット底)
 * darkCastIronMat         | MeshStandardMaterial | 512×512   | map, normalMap, roughnessMap, aoMap (砂型鋳鉄梨地ピンホール #282f38)
 * brushedSteelMat         | MeshStandardMaterial | 512×512   | map, normalMap, roughnessMap, aoMap (周波数192異方性ヘアライン切削鋼)
 * agedBrassMat            | MeshStandardMaterial | 512×512   | map, normalMap, roughnessMap, aoMap (鍛造槌目＋緑青酸化パティナ)
 * oakWoodMat              | MeshStandardMaterial | 512×512   | map, normalMap, roughnessMap, aoMap (重厚オーク古材・導管・亜麻仁油艶ムラ)
 * rubberBeltMat           | MeshStandardMaterial | 512×512   | map, normalMap, roughnessMap, aoMap (経糸緯糸布目＋V字シェブロン＋白擦過痕)
 * resinByColor (5色)      | MeshPhysicalMaterial | 512×512×5 | map, normalMap, roughnessMap, aoMap, clearcoat:0.55 (2層釉薬/ベークライト艶)
 * temperedGlassMat        | MeshPhysicalMaterial | 512×512   | 専用createIndustrialGlassTextures (縁汚れ・微細傷・結露ビネット, clearcoat:1.0)
 * beaconLensMat           | MeshPhysicalMaterial | 512×512   | 専用createFresnelBeaconTextures (縦リブ＆フレネル段差法線, emissive)
 * frostedBacklightMat     | MeshPhysicalMaterial | 512×512   | 専用createFrostedBacklightTextures (網入り曇りガラス＋30セル放射emissiveMap)
 * coolantWaterMat         | MeshPhysicalMaterial | 512×512   | map, normalMap, roughnessMap, clearcoat:0.95 (粘性切削油・干渉油膜)
 * grimeDecalMat           | MeshBasicMaterial    | 256×256   | 煤・油垂れ半透明ウェザリングデカール (polygonOffset, toneMapped:false)
 * rect/contactShadowMat   | MeshBasicMaterial    | 256×256   | 長方形/放射ソフト接地AOデカール 24箇所超 (0.003m密着, polygonOffset)
 * ============================================================================
 *
 * 【インタラクティブ実装の完了条件 4】有効入力範囲内の3件以上の具体的入力値・状態遷移対応表
 * （実行時検証関数：window.__verifyInteractiveStates() にて全4ケース allPassed: true を実機検証可能）
 * ----------------------------------------------------------------------------
 * [対応関係1：目標成立状態への遷移]
 * - 具体的入力値：{ action: 'DRAG_PLACE', targetCol: 3, dragSpeed: 2.4 }
 *   （col=0..2 が嵌合済みの盤面に対し、幅2ピースを平坦な有効列 targetCol=3 へ穏やかな速度 2.4 m/s で投入）
 * - 発火条件式：(heldCount >= 1) && (inertialLoad <= maxHoldImpulse) && (underVoidCount === 0) && allColsStable(row === 0)
 * - 到達状態ID：'STATE_ROW_COMPRESSED'
 * - 発生する構造変化：ピースが z=0 に完全嵌合後、門型油圧プレス機構(要素C)が PRESS_ACTUATING へ遷移して横5マスを圧縮排出し、
 *   下部ストック槽の5分割モールド受け皿上に完成ブロック層メッシュが1層追加（completedLayers.length: 0 -> 1）され、両手アームが空手待機状態へ戻る。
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
 *   左右隅ピットのすのこパレット上（y=-2.19m）の未処理ブロック山メッシュ群（overflowPile.length: 0 -> 1, mode: 'PILE_SETTLED'）として物理堆積し再捕捉不能となる。
 *
 * [追加対応関係4：2段階以上の状態伝播ルール（正の噛み合わせ整列連鎖／負の玉突き崩落連鎖）]
 * - 正の伝播：下段空洞列(targetCol: 2)への小ピース投入(要素A: BOARD_STABLE) -> 上段跨ぎ不安定塊(要素B)の checkUnderSupport===0 発火による
 *   自動引き込み(BOARD_UNSTABLE -> BOARD_STABLE) -> 門型油圧プレス(要素C)の圧縮発火と完成層スラブ追加('STATE_ROW_COMPRESSED')。
 * - 負の伝播：段差列への不安定配置(要素A: BOARD_UNSTABLE) -> 後続塊(要素B)の追突インパルス発火 -> 支持喪失した隣接・上段塊群の一斉剥離と
 *   隅ピット未処理ブロック山への連鎖堆積('STATE_CHAIN_COLLAPSE')。
 * ============================================================================
 */
