/**
 * main.js
 * 「ブロックの うらがわで はたらく」Three.js 3D重工業バックヤード全面刷新モジュール（c141 v3）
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
  const supplyTaskLamps = {};
  let rollerInstancedMesh = null;
  const rollerTransforms = [];
  let pressBarGroup = null;
  const pressPistonRods = [];
  let beaconGroup = null;
  let beaconPointLight = null;
  const steamPistons = [];
  const exhaustFans = [];
  const columnGuideLights = [];
  const columnJewelMaterials = [];
  const guideRollerMeshes = [];
  let hornFlapMesh = null;
  let hornClickableMeshes = [];
  let resetCapMesh = null;
  let resetClickableMeshes = [];
  let boardColumnHitBoxes = [];
  let coolantWaterMesh = null;

  // 微斜め3.6°オフセット裏方視点カメラ（天井トラス〜上部供給ダクト〜3連シュート〜5×6隔壁スロット〜アーチ奥工場空間〜床下ピット〜手前コンソールを一望）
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
    renderer.toneMappingExposure = 1.12;

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0b1017, 0.013);

    // プロシージャルPMREM環境マップ生成とIBL設定（完了後 setRenderTarget(null) でデフォルトフレームバッファへ復帰）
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
    const enamelTex = TexMod.createMachineryEnamelTextures(512, 0x4f626b, 1);
    const enamelAuxTex = TexMod.createMachineryEnamelTextures(512, 0x5c6854, 2);
    const steelTex = TexMod.createBrushedSteelTextures(512, 2, 2);
    const brassTex = TexMod.createAgedBrassTextures(512, 1, 1);
    const woodTex = TexMod.createOakWoodTextures(1024, 1, 1);
    const beltTex = TexMod.createCanvasRubberBeltTextures(512, 3, 1);
    const glassTex = TexMod.createIndustrialGlassTextures(512);
    const fresnelTex = TexMod.createFresnelBeaconTextures(512);
    const frostTex = TexMod.createFrostedBacklightTextures(1024, COLS, ROWS);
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
      envMapIntensity: 0.28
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
      envMapIntensity: 0.32
    });

    materials.darkCastIronMat = new THREE.MeshStandardMaterial({
      map: castIronTex.map,
      normalMap: castIronTex.normalMap,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: castIronTex.roughnessMap,
      aoMap: castIronTex.aoMap,
      aoMapIntensity: 0.85,
      metalness: 0.50,
      roughness: 0.72,
      envMapIntensity: 0.72
    });

    // 改修B-2：動く・働く機構部品専用チッピング摩耗付き工業機械塗装エナメル
    materials.machineryEnamelMat = new THREE.MeshStandardMaterial({
      map: enamelTex.map,
      normalMap: enamelTex.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: enamelTex.roughnessMap,
      aoMap: enamelTex.aoMap,
      aoMapIntensity: 0.82,
      metalness: 0.38,
      roughness: 0.44,
      envMapIntensity: 0.95
    });

    materials.machineryOliveEnamelMat = new THREE.MeshStandardMaterial({
      map: enamelAuxTex.map,
      normalMap: enamelAuxTex.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: enamelAuxTex.roughnessMap,
      aoMap: enamelAuxTex.aoMap,
      aoMapIntensity: 0.82,
      metalness: 0.36,
      roughness: 0.46,
      envMapIntensity: 0.92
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
      envMapIntensity: 1.18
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
      envMapIntensity: 1.28
    });

    materials.oakWoodMat = new THREE.MeshStandardMaterial({
      map: woodTex.map,
      normalMap: woodTex.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: woodTex.roughnessMap,
      aoMap: woodTex.aoMap,
      aoMapIntensity: 0.85,
      metalness: 0.03,
      roughness: 0.82,
      envMapIntensity: 0.46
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
      envMapIntensity: 0.32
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

    // 改修A-4：非周期フルボード網入り曇りガラス（下部中央琥珀白〜上部外周シアンスチール2色空間発光）
    materials.frostedBacklightMat = new THREE.MeshPhysicalMaterial({
      color: 0xd8eef6,
      map: frostTex.map,
      normalMap: frostTex.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: frostTex.roughnessMap,
      aoMap: frostTex.aoMap,
      emissive: 0xffffff,
      emissiveMap: frostTex.emissiveMap,
      emissiveIntensity: 0.92,
      metalness: 0.04,
      roughness: 0.48,
      clearcoat: 0.34,
      clearcoatRoughness: 0.30,
      transparent: true,
      opacity: 0.74,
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

    // 改修A-2 & B-3：主役ブロック5色：脱・玩具「鉱物釉・窯変耐火セラミック／焼き嵌め鋳鉄縁モジュール」
    const resinDefs = [
      { key: 'ivory', matName: 'resinIvoryMat', hex: 0xcfc0a8, seed: 1 },
      { key: 'celadon', matName: 'resinCeladonMat', hex: 0x4c706b, seed: 2 },
      { key: 'olive', matName: 'resinOliveMat', hex: 0x627039, seed: 3 },
      { key: 'amber', matName: 'resinAmberMat', hex: 0xba6f24, seed: 4 },
      { key: 'terracotta', matName: 'resinTerracottaMat', hex: 0xa14531, seed: 5 }
    ];

    materials.resinByColor = {};
    resinDefs.forEach(function (d) {
      const rTex = TexMod.createMoldedResinTextures(512, d.hex, d.seed);
      const mat = new THREE.MeshStandardMaterial({
        map: rTex.map,
        normalMap: rTex.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: rTex.roughnessMap,
        aoMap: rTex.aoMap,
        aoMapIntensity: 0.92,
        metalness: 0.12,
        roughness: 0.88,
        envMapIntensity: 0.78
      });
      materials[d.matName] = mat;
      materials.resinByColor[d.key] = mat;
    });

    const resetTex = TexMod.createMoldedResinTextures(512, 0xc83220, 6);
    materials.resetCapMat = new THREE.MeshPhysicalMaterial({
      map: resetTex.map,
      normalMap: resetTex.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: resetTex.roughnessMap,
      aoMap: resetTex.aoMap,
      emissive: 0x3a0803,
      emissiveIntensity: 0.42,
      metalness: 0.08,
      roughness: 0.36,
      clearcoat: 0.45,
      clearcoatRoughness: 0.20,
      envMapIntensity: 1.05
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

    materials.pilotJewelBaseMat = new THREE.MeshPhysicalMaterial({
      color: 0xffb347,
      map: fresnelTex.map,
      normalMap: fresnelTex.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: fresnelTex.roughnessMap,
      emissive: 0xffa62b,
      emissiveIntensity: 0.45,
      metalness: 0.05,
      roughness: 0.16,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.90,
      envMapIntensity: 1.3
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
      color: 0x485e70,
      emissive: 0xe2923e,
      emissiveIntensity: 1.10,
      metalness: 0.1,
      roughness: 0.28,
      fog: true
    });

    materials.workLampBulbMat = new THREE.MeshStandardMaterial({
      map: glassTex.map,
      color: 0xffe4b5,
      emissive: 0xffbe6b,
      emissiveIntensity: 2.1,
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

    // 改修B-3-4：ACESFilmicToneMapping下での真の乗算ブレンド接地AOマテリアル
    materials.contactShadowMat = new THREE.MeshBasicMaterial({
      map: radialAoTex,
      transparent: true,
      blending: THREE.MultiplyBlending,
      premultipliedAlpha: true,
      opacity: 1.0,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2
    });

    materials.rectContactShadowMat = new THREE.MeshBasicMaterial({
      map: rectAoTex,
      transparent: true,
      blending: THREE.MultiplyBlending,
      premultipliedAlpha: true,
      opacity: 1.0,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2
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
   * 改修B-5：隔壁左右アーチ開口用CWホールパス（下端 yBottom 〜 上部半円アーチ頂部 yTop）
   */
  function createArchHolePath(cx, yBottom, width, totalHeight, archSegs) {
    const r = width * 0.5;
    const xL = cx - r;
    const xR = cx + r;
    const ySpring = yBottom + (totalHeight - r);
    const n = archSegs || 20;
    const p = new THREE.Path();
    // CW winding: 下左 -> 上左 -> 半円アーチ(π..0) -> 下右 -> 閉じる
    p.moveTo(xL, yBottom);
    p.lineTo(xL, ySpring);
    for (let i = 1; i <= n; i++) {
      const ang = Math.PI * (1 - i / n);
      p.lineTo(cx + Math.cos(ang) * r, ySpring + Math.sin(ang) * r);
    }
    p.lineTo(xR, yBottom);
    p.closePath();
    return p;
  }

  /**
   * 改修B-5：リベット留め鋳鉄アーチ額縁シェイプ（CCW外周 ＋ CWアーチ内穴）
   */
  function createArchSurroundShape(innerWidth, innerHeight, flangeWidth, archSegs) {
    const rIn = innerWidth * 0.5;
    const rOut = rIn + flangeWidth;
    const yBottomIn = -innerHeight * 0.5;
    const yBottomOut = yBottomIn - flangeWidth * 0.65;
    const ySpring = yBottomIn + (innerHeight - rIn);
    const n = archSegs || 20;

    const s = new THREE.Shape();
    // CCW outer contour: 下左 -> 下右 -> 右肩 -> 半円(0..π) -> 左肩
    s.moveTo(-rOut, yBottomOut);
    s.lineTo(rOut, yBottomOut);
    s.lineTo(rOut, ySpring);
    for (let i = 1; i <= n; i++) {
      const ang = (i / n) * Math.PI;
      s.lineTo(Math.cos(ang) * rOut, ySpring + Math.sin(ang) * rOut);
    }
    s.closePath();

    s.holes.push(createArchHolePath(0, yBottomIn, innerWidth, innerHeight, n));
    return s;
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
   * 両端フランジ首輪＆面取り付き旋削シャフト／配管（素CylinderGeometry代替、y昇順・外向き法線CCW厳守）
   */
  function createCollaredShaftGeometry(radius, length, collarRadius, collarLen, segs) {
    const hl = length * 0.5;
    const cr = collarRadius || radius * 1.32;
    const cl = Math.min(collarLen || 0.045, length * 0.22);
    const ch = Math.min(0.009, radius * 0.25);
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
   * 鍛造段付きギアハウジング（肘・手首・旋回ジョイント用、y昇順・素SphereGeometry代替）
   */
  function createForgedJointHousingGeometry(radius, width, segs) {
    const hw = width * 0.5;
    const rOuter = radius;
    const rMid = radius * 0.84;
    const rCap = radius * 0.56;
    const s1 = Math.min(0.018, hw * 0.18);
    const s2 = Math.min(0.022, hw * 0.24);
    const s3 = Math.min(0.052, hw * 0.52);
    const bOuter = Math.min(0.022, hw - s3 - 0.002);
    const bInner = Math.min(0.012, bOuter * 0.55);
    // 任意の width に対して厳密に y 昇順（外向き法線 CCW）を保証
    const pts = [
      new THREE.Vector2(0.0, -hw),
      new THREE.Vector2(rCap, -hw),
      new THREE.Vector2(rCap + 0.014, -hw + s1),
      new THREE.Vector2(rMid, -hw + s2),
      new THREE.Vector2(rOuter, -hw + s3),
      new THREE.Vector2(rOuter, -bOuter),
      new THREE.Vector2(rOuter * 1.07, -bInner),
      new THREE.Vector2(rOuter * 1.07, bInner),
      new THREE.Vector2(rOuter, bOuter),
      new THREE.Vector2(rOuter, hw - s3),
      new THREE.Vector2(rMid, hw - s2),
      new THREE.Vector2(rCap + 0.014, hw - s1),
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

    const dirs = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];
    dirs.forEach(function (ang) {
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      function rot(x, y) {
        return [x * ca - y * sa, x * sa + y * ca];
      }

      const oL = rot(-hOuter, hOuter);
      const oR = rot(hOuter, hOuter);
      const mL = rot(-hMouth, hMouth);
      const mR = rot(hMouth, hMouth);
      const tL = rot(-hThroat, hThroat);
      const tR = rot(hThroat, hThroat);
      const bL = rot(-hBack, hBack);
      const bR = rot(hBack, hBack);

      pushQuad(
        mL[0], mL[1], zFront,
        mR[0], mR[1], zFront,
        oR[0], oR[1], zFront,
        oL[0], oL[1], zFront
      );
      pushQuad(
        tL[0], tL[1], zChamferEnd,
        tR[0], tR[1], zChamferEnd,
        mR[0], mR[1], zFront,
        mL[0], mL[1], zFront
      );
      pushQuad(
        tL[0], tL[1], zDeep,
        tR[0], tR[1], zDeep,
        tR[0], tR[1], zChamferEnd,
        tL[0], tL[1], zChamferEnd
      );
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

  /**
   * 改修B-3：主役ブロック「工業耐火セラミックモジュール」共有ジオメトリ群
   * - 引き締まった面取り角形（外寸 0.668m、角丸半径 0.038m、depth 0.38、bevel 0.026/0.024）
   * - 3次元Box投影UV＋4×4セル別UVオフセットキャッシュ（Z側面の引き伸ばし解消＆複数連セルのクローン解消）
   * - 四隅ボルト耳付き鋳鉄リテイナー枠＋鍛造真鍮凹型チャック受けフランジリング＋切削鋼クロスロックピン
   * - 複数セル間ボルト留め機械塗装ガセット連結板＋内部鋳鉄コア＋真鍮連結ピン
   */
  function buildSharedPieceUnitGeometries() {
    const bodyShape = createRoundedRectShape(CELL * 0.815, CELL * 0.815, 0.038);
    const baseCellBodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: 0.38,
      bevelEnabled: true,
      bevelThickness: 0.026,
      bevelSize: 0.024,
      bevelSegments: 3,
      steps: 1,
      curveSegments: 8
    });
    baseCellBodyGeo.center();
    baseCellBodyGeo.computeVertexNormals();

    // 4×4 セルオフセットプール（c[0], c[1] + pieceId ハッシュから非対称に選択）
    const cellBodyPool = [];
    for (let cy = 0; cy < 4; cy++) {
      for (let cx = 0; cx < 4; cx++) {
        const g = baseCellBodyGeo.clone();
        // 外周鋳鉄枠テクスチャと正面セラミック面が綺麗に整合しつつ、Z側面にも実寸Box投影されるよう設定
        // セル内オフセットを微細シフト＆90°回転相当ではなく、Z面も含め3D Box投影しつつセルごとに位相を変える
        // ただし正面ベゼル枠がセル外縁に来るよう、正面(nz大)はセル中心整合＋微小窯ズレ、側面は連続Box投影にするハイブリッド3D Box投影を行う
        applyCeramicModuleBoxUVs(g, cx, cy);
        cellBodyPool.push(g);
      }
    }

    // セル背面（+Z側 z = +0.188m）の鋳鉄リテイナーベゼル枠（外寸 0.64×0.64m、内窓 0.48×0.48m、厚み 0.036m）
    const retainerShape = createRoundedRectShape(0.64, 0.64, 0.032);
    retainerShape.holes.push(createRectHolePath(0, 0, 0.48, 0.48, 0.022));
    const retainerFrameGeo = new THREE.ExtrudeGeometry(retainerShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2,
      curveSegments: 6
    });
    retainerFrameGeo.center();
    applyBoxProjectedUVs(retainerFrameGeo, 0.64, 0.64, 0.12, 0.18);

    // 四隅ボルト耳ラグ（4箇所一体または小プレート）
    const cornerBoltLugGeo = createBeveledBeamGeometry(0.052, 0.052, 0.044, 0.012, 0.005, 0.4);

    // 鍛造真鍮の凹型チャック受けフランジリング（LatheGeometry 20分割、y昇順外向き法線厳守）
    // 外径半径 0.145m -> リム頂部 0.125m -> 内穴凹み半径 0.075m、高さ 0.044m
    const chuckPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.075, 0.0),
      new THREE.Vector2(0.075, 0.010),
      new THREE.Vector2(0.082, 0.036),
      new THREE.Vector2(0.118, 0.044),
      new THREE.Vector2(0.132, 0.040),
      new THREE.Vector2(0.145, 0.014),
      new THREE.Vector2(0.145, 0.0)
    ];
    // 上記だと y が減少する区間があるため、完全に y 昇順（下から上：内側カップ底 -> 外フランジ -> リム頂部）で構成する！
    // LatheGeometryは y昇順のとき右側(+x)に外向き法線が出る（底面 y=0 -> 外周立ち上がり y=0..0.044 -> 天面内側へ絞る y=0.044）
    const chuckSocketPts = [
      new THREE.Vector2(0.068, 0.0),
      new THREE.Vector2(0.145, 0.002),
      new THREE.Vector2(0.145, 0.016),
      new THREE.Vector2(0.128, 0.040),
      new THREE.Vector2(0.112, 0.044),
      new THREE.Vector2(0.075, 0.044)
    ];
    const chuckSocketGeo = new THREE.LatheGeometry(chuckSocketPts, 20);
    chuckSocketGeo.rotateX(Math.PI * 0.5);
    ensureUv2(chuckSocketGeo);

    // 凹穴奥の暗色インサート底盤＋中央を横切る切削鋼クロスロックピン（0.16m × 0.034m × 0.028m）
    const socketSeatGeo = createBeveledBeamGeometry(0.15, 0.15, 0.016, 0.04, 0.004, 0.3);
    const crossPinGeo = createBeveledBeamGeometry(0.16, 0.034, 0.028, 0.007, 0.004, 0.4);

    // 隣接セル連結用：前後一対のボルト留めガセット連結板（0.28×0.20×0.048m）＋内部鋳鉄コア＋真鍮ピン
    const splicePlateGeoX = createBeveledBeamGeometry(0.28, 0.20, 0.048, 0.022, 0.008, 0.6);
    const splicePlateGeoY = createBeveledBeamGeometry(0.20, 0.28, 0.048, 0.022, 0.008, 0.6);
    const spliceCoreGeo = createBeveledBeamGeometry(0.24, 0.24, 0.28, 0.024, 0.010, 0.6);
    const splicePinGeo = createCollaredShaftGeometry(0.018, 0.405, 0.028, 0.024, 10);
    splicePinGeo.rotateX(Math.PI * 0.5);

    pieceUnitGeometries = {
      cellBodyPool: cellBodyPool,
      retainerFrameGeo: retainerFrameGeo,
      cornerBoltLugGeo: cornerBoltLugGeo,
      chuckSocketGeo: chuckSocketGeo,
      socketSeatGeo: socketSeatGeo,
      crossPinGeo: crossPinGeo,
      splicePlateGeoX: splicePlateGeoX,
      splicePlateGeoY: splicePlateGeoY,
      spliceCoreGeo: spliceCoreGeo,
      splicePinGeo: splicePinGeo
    };
  }

  /**
   * 3D Box投影UV（Z側面引き伸ばしゼロ＋セル別90°回転＆位相シフトで2連・3連・2×2セルの同一クローンを完全解消）
   */
  function applyCeramicModuleBoxUVs(geo, cellIx, cellIy) {
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const count = pos.count;
    const uvs = new Float32Array(count * 2);

    const tileSpan = CELL * 0.86; // 0.7052m -> 外寸0.716mが丁度 0..1 の鋳鉄ベゼル〜セラミック面に収まる
    const invSpan = 1.0 / tileSpan;
    const rotSteps = (cellIx + cellIy * 2) & 3;
    const cosR = [1, 0, -1, 0][rotSteps];
    const sinR = [0, 1, 0, -1][rotSteps];
    const sideOffU = cellIx * 0.37 + 0.5;
    const sideOffV = cellIy * 0.41 + 0.5;
    // 正面・背面もベゼル枠を保ったまま微細な窯ズレ（±0.012）と90°回転を与える
    const faceJitterU = ((cellIx * 3 + cellIy) % 5 - 2) * 0.005;
    const faceJitterV = ((cellIy * 3 + cellIx) % 5 - 2) * 0.005;

    for (let i = 0; i < count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const nx = Math.abs(norm.getX(i));
      const ny = Math.abs(norm.getY(i));
      const nz = Math.abs(norm.getZ(i));

      let u, v;
      if (nz >= nx && nz >= ny) {
        const rx = px * cosR - py * sinR;
        const ry = px * sinR + py * cosR;
        u = clampVal(rx * invSpan + 0.5 + faceJitterU, 0.002, 0.998);
        v = clampVal(ry * invSpan + 0.5 + faceJitterV, 0.002, 0.998);
      } else if (nx >= ny && nx >= nz) {
        // 左右側面（Z奥行方向にも歪みなく3D Box投影、セラミック内面域 0.14..0.86 と外縁鋳鉄をマッピング）
        u = pz * invSpan + sideOffU;
        v = py * invSpan + sideOffV;
      } else {
        // 上下側面
        u = px * invSpan + sideOffU;
        v = pz * invSpan + sideOffV;
      }
      uvs[i * 2] = u;
      uvs[i * 2 + 1] = v;
    }
    const attr = new THREE.BufferAttribute(uvs, 2);
    geo.setAttribute('uv', attr);
    geo.setAttribute('uv2', attr);
    return geo;
  }

  function createPieceMeshGroup(piece) {
    const group = new THREE.Group();
    const baseMat =
      materials.resinByColor[piece.colorKey] || materials.resinIvoryMat;
    const mat = baseMat.clone();
    // 改修B-3-2：ピース個体ごとの微細な窯焼き色差（0.94 .. 1.06）
    const kilnVar = 0.94 + detHash(piece.id, 313) * 0.12;
    mat.color.setRGB(kilnVar, kilnVar * 0.995, kilnVar * 0.99);
    group.userData.pieceId = piece.id;

    const cxOffset = (piece.width - 1) * 0.5 * CELL;
    const cyOffset = (piece.height - 1) * 0.5 * CELL;

    const cellSet = {};
    piece.cells.forEach(function (c) {
      cellSet[c[0] + ',' + c[1]] = true;
    });

    const poolOffset = piece.id & 3;

    piece.cells.forEach(function (c) {
      const lx = c[0] * CELL - cxOffset;
      const ly = c[1] * CELL - cyOffset;

      const poolIdx = (((c[1] + poolOffset) & 3) * 4) + ((c[0] + poolOffset * 2) & 3);
      const cellGeo = pieceUnitGeometries.cellBodyPool[poolIdx];

      const body = new THREE.Mesh(cellGeo, mat);
      body.position.set(lx, ly, 0);
      body.castShadow = true;
      body.receiveShadow = true;
      body.userData.pieceId = piece.id;
      group.add(body);

      // 裏方側（+Z側 z = +0.188m）：鋳鉄リテイナー枠＋四隅ボルトラグ
      const frontRetainer = new THREE.Mesh(
        pieceUnitGeometries.retainerFrameGeo,
        materials.darkCastIronMat
      );
      frontRetainer.position.set(lx, ly, 0.188);
      frontRetainer.castShadow = true;
      frontRetainer.receiveShadow = true;
      frontRetainer.userData.pieceId = piece.id;
      group.add(frontRetainer);

      [
        [-0.255, -0.255],
        [0.255, -0.255],
        [-0.255, 0.255],
        [0.255, 0.255]
      ].forEach(function (cr) {
        const lug = new THREE.Mesh(
          pieceUnitGeometries.cornerBoltLugGeo,
          materials.brushedSteelMat
        );
        lug.position.set(lx + cr[0], ly + cr[1], 0.192);
        lug.castShadow = true;
        lug.receiveShadow = true;
        lug.userData.pieceId = piece.id;
        group.add(lug);
      });

      // 中央：鍛造真鍮の凹型チャック受けフランジリング＋暗色インサート底＋切削鋼クロスロックピン
      const chuckRing = new THREE.Mesh(
        pieceUnitGeometries.chuckSocketGeo,
        materials.agedBrassMat
      );
      chuckRing.position.set(lx, ly, 0.194);
      chuckRing.castShadow = true;
      chuckRing.receiveShadow = true;
      chuckRing.userData.pieceId = piece.id;
      group.add(chuckRing);

      const socketSeat = new THREE.Mesh(
        pieceUnitGeometries.socketSeatGeo,
        materials.darkCastIronMat
      );
      socketSeat.position.set(lx, ly, 0.198);
      socketSeat.userData.pieceId = piece.id;
      group.add(socketSeat);

      const crossPin = new THREE.Mesh(
        pieceUnitGeometries.crossPinGeo,
        materials.brushedSteelMat
      );
      crossPin.position.set(lx, ly, 0.218);
      crossPin.rotation.z = ((c[0] + c[1]) & 1) * (Math.PI * 0.5);
      crossPin.castShadow = true;
      crossPin.receiveShadow = true;
      crossPin.userData.pieceId = piece.id;
      group.add(crossPin);

      // 表舞台側（-Z側 z = -0.194m）にも位置決め真鍮フランジリング
      const backRing = new THREE.Mesh(
        pieceUnitGeometries.chuckSocketGeo,
        materials.agedBrassMat
      );
      backRing.rotation.y = Math.PI;
      backRing.position.set(lx, ly, -0.194);
      backRing.castShadow = true;
      backRing.receiveShadow = true;
      backRing.userData.pieceId = piece.id;
      group.add(backRing);

      // 隣接セル間を繋ぐ鋼製スプライスガセット連結板（前後一対 z=±0.175m ＋ 内部鋳鉄コア ＋ 真鍮ピン2本）
      if (cellSet[c[0] + 1 + ',' + c[1]]) {
        const mx = lx + CELL * 0.5;
        const coreX = new THREE.Mesh(
          pieceUnitGeometries.spliceCoreGeo,
          materials.darkCastIronMat
        );
        coreX.position.set(mx, ly, 0);
        coreX.castShadow = true;
        coreX.receiveShadow = true;
        coreX.userData.pieceId = piece.id;
        group.add(coreX);

        [-0.175, 0.175].forEach(function (sz) {
          const plate = new THREE.Mesh(
            pieceUnitGeometries.splicePlateGeoX,
            materials.machineryEnamelMat
          );
          plate.position.set(mx, ly, sz);
          plate.castShadow = true;
          plate.receiveShadow = true;
          plate.userData.pieceId = piece.id;
          group.add(plate);
        });

        [-0.075, 0.075].forEach(function (pxOff) {
          const pin = new THREE.Mesh(
            pieceUnitGeometries.splicePinGeo,
            materials.agedBrassMat
          );
          pin.position.set(mx + pxOff, ly, 0);
          pin.userData.pieceId = piece.id;
          group.add(pin);
        });
      }

      if (cellSet[c[0] + ',' + (c[1] + 1)]) {
        const my = ly + CELL * 0.5;
        const coreY = new THREE.Mesh(
          pieceUnitGeometries.spliceCoreGeo,
          materials.darkCastIronMat
        );
        coreY.position.set(lx, my, 0);
        coreY.castShadow = true;
        coreY.receiveShadow = true;
        coreY.userData.pieceId = piece.id;
        group.add(coreY);

        [-0.175, 0.175].forEach(function (sz) {
          const plate = new THREE.Mesh(
            pieceUnitGeometries.splicePlateGeoY,
            materials.machineryEnamelMat
          );
          plate.position.set(lx, my, sz);
          plate.castShadow = true;
          plate.receiveShadow = true;
          plate.userData.pieceId = piece.id;
          group.add(plate);
        });

        [-0.075, 0.075].forEach(function (pyOff) {
          const pin = new THREE.Mesh(
            pieceUnitGeometries.splicePinGeo,
            materials.agedBrassMat
          );
          pin.position.set(lx, my + pyOff, 0);
          pin.userData.pieceId = piece.id;
          group.add(pin);
        });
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

  // ==================== 第4層＆第3.5層（アーチ奥近背景）：遠景3層工場街シルエット＆多段夜景天球 ====================

  function buildSkyAndDistantBackdrop() {
    const skyGeo = new THREE.SphereGeometry(56, 32, 24);
    const pos = skyGeo.attributes.position;
    const colors = [];
    const cTop = new THREE.Color(0x060a12);
    const cMid = new THREE.Color(0x182b42);
    const cHorizon = new THREE.Color(0x754224);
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

    // 改修B-5-2：【アーチ開口越しの近背景 z = -3.4m 〜 -6.5m】カメラ y=1.88m から左右アーチ開口(x=±3.72m, y=-0.55..+3.40m)越しに立体的に見える高さへ最適化
    // リベット鋼製キャットウォーク渡り廊下（手すり付き）：y = 2.35m, z = -4.15m
    const catwalkY = 2.35;
    const catwalkZ = -4.15;
    const deckGeo = createBeveledBeamGeometry(14.5, 0.14, 0.95, 0.03, 0.015, 1.5);
    const deckMesh = new THREE.Mesh(deckGeo, materials.darkCastIronMat);
    deckMesh.position.set(0, catwalkY, catwalkZ);
    backdropGroup.add(deckMesh);

    const handRailGeo = createCollaredShaftGeometry(0.032, 14.4, 0.048, 0.06, 12);
    handRailGeo.rotateZ(Math.PI * 0.5);
    [0.48, 0.92].forEach(function (dy) {
      const hr = new THREE.Mesh(handRailGeo, materials.darkCastIronMat);
      hr.position.set(0, catwalkY + dy, catwalkZ + 0.42);
      backdropGroup.add(hr);
    });
    const postGeo = createLAngleGeometry(0.06, 0.06, 0.014, 1.00);
    for (let px = -6.4; px <= 6.41; px += 0.8) {
      const p = new THREE.Mesh(postGeo, materials.darkCastIronMat);
      p.position.set(px, catwalkY + 0.48, catwalkZ + 0.42);
      backdropGroup.add(p);
    }

    // キャットウォーク下部トラス方杖（左アーチ下半分にも構造シルエットを見せる）
    const kneeStrutGeo = createLAngleGeometry(0.09, 0.09, 0.02, 2.8);
    [-4.6, -2.9, 2.9, 4.6].forEach(function (kx, ki) {
      const ks = new THREE.Mesh(kneeStrutGeo, materials.darkCastIronMat);
      ks.position.set(kx, catwalkY - 1.25, catwalkZ);
      ks.rotation.z = (ki % 2 === 0 ? 1 : -1) * 0.36;
      backdropGroup.add(ks);
    });

    // 天井走行クレーンガーダー（y = 4.25m, z = -5.55m）＋右アーチ奥に吊り下がる真鍮ホイストフックシーブ（x = +3.65m, y = 2.45m, z = -5.55m）
    const craneBeamGeo = createHBeamGeometry(0.36, 0.54, 0.045, 0.035, 16.0);
    craneBeamGeo.rotateZ(Math.PI * 0.5);
    const craneBeam = new THREE.Mesh(craneBeamGeo, materials.darkCastIronMat);
    craneBeam.position.set(0, 4.25, -5.55);
    backdropGroup.add(craneBeam);

    const trolleyGeo = createBeveledBeamGeometry(1.15, 0.46, 0.78, 0.05, 0.025, 1.0);
    const trolley = new THREE.Mesh(trolleyGeo, materials.machineryEnamelMat);
    trolley.position.set(3.65, 3.88, -5.55);
    backdropGroup.add(trolley);

    // トロリーからフックブロックへ降りる2本のワイヤーロープ
    const cableGeo = createCollaredShaftGeometry(0.018, 1.38, 0.026, 0.04, 10);
    [-0.14, 0.14].forEach(function (cxOff) {
      const cb = new THREE.Mesh(cableGeo, materials.brushedSteelMat);
      cb.position.set(3.65 + cxOff, 3.16, -5.55);
      backdropGroup.add(cb);
    });

    const hookSheave = new THREE.Mesh(
      createForgedJointHousingGeometry(0.24, 0.20, 18),
      materials.agedBrassMat
    );
    hookSheave.position.set(3.65, 2.45, -5.55);
    backdropGroup.add(hookSheave);

    // クレーンフック本体（U字鍛造鋼フック、右アーチ開口の中央に鮮明なシルエットを作る）
    const hookCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.0, 0),
      new THREE.Vector3(0, -0.22, 0),
      new THREE.Vector3(0.14, -0.44, 0),
      new THREE.Vector3(0.0, -0.58, 0),
      new THREE.Vector3(-0.15, -0.46, 0),
      new THREE.Vector3(-0.12, -0.32, 0)
    ]);
    const craneHookGeo = new THREE.TubeGeometry(hookCurve, 20, 0.042, 10, false);
    ensureUv2(craneHookGeo);
    const craneHook = new THREE.Mesh(craneHookGeo, materials.brushedSteelMat);
    craneHook.position.set(3.65, 2.25, -5.55);
    backdropGroup.add(craneHook);

    // エルボ継ぎ手付き大口径蒸気本管3本（左アーチ越しに真鍮エルボと蒸気本管 y=3.05m, z=-3.55m がはっきり見える配置）
    const steamSpecs = [
      { y: 3.05, z: -3.55, r: 0.16, elbowX: -3.95 },
      { y: 1.55, z: -4.85, r: 0.17, elbowX: 4.10 },
      { y: 4.85, z: -6.05, r: 0.15, elbowX: -2.90 }
    ];
    steamSpecs.forEach(function (sp) {
      const hPipeGeo = createCollaredShaftGeometry(sp.r, 11.5, sp.r * 1.32, 0.08, 16);
      hPipeGeo.rotateZ(Math.PI * 0.5);
      const hPipe = new THREE.Mesh(hPipeGeo, materials.darkCastIronMat);
      hPipe.position.set(sp.elbowX > 0 ? -1.65 : 1.8, sp.y, sp.z);
      backdropGroup.add(hPipe);

      const elbowGeo = new THREE.TorusGeometry(sp.r * 2.4, sp.r, 12, 16, Math.PI * 0.5);
      ensureUv2(elbowGeo);
      const elbow = new THREE.Mesh(elbowGeo, materials.agedBrassMat);
      elbow.position.set(sp.elbowX, sp.y - sp.r * 2.4, sp.z);
      if (sp.elbowX < 0) elbow.rotation.y = Math.PI;
      backdropGroup.add(elbow);

      const vPipeGeo = createCollaredShaftGeometry(sp.r, 5.6, sp.r * 1.32, 0.08, 16);
      const vPipe = new THREE.Mesh(vPipeGeo, materials.darkCastIronMat);
      vPipe.position.set(
        sp.elbowX + (sp.elbowX > 0 ? sp.r * 2.4 : -sp.r * 2.4),
        sp.y - sp.r * 2.4 - 2.8,
        sp.z
      );
      backdropGroup.add(vPipe);
    });

    // 【中遠景 z = -10.0m 〜 -16.0m】：切妻屋根と鋸屋根の煉瓦工場棟4棟＋アーチ開口高さ（y = 0.4m .. 3.2m）にも暖色発光スリット窓列を2段追加
    const factoryBuildings = [
      { x: -5.8, z: -11.5, w: 6.4, hWall: 10.4, kind: 'sawtooth', teeth: 4, depth: 2.2 },
      { x: -0.6, z: -14.2, w: 5.4, hWall: 10.8, kind: 'gable', roofH: 2.1, depth: 2.4 },
      { x: 5.4, z: -12.2, w: 6.6, hWall: 10.5, kind: 'sawtooth', teeth: 4, depth: 2.2 },
      { x: 10.2, z: -15.2, w: 5.2, hWall: 11.2, kind: 'gable', roofH: 2.1, depth: 2.2 }
    ];

    const slitGeo = createBeveledBeamGeometry(0.26, 0.74, 0.08, 0.02, 0.01, 0.5);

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

      // 上段・中段(y=2.35m)・下段(y=0.95m)の暖色発光スリット窓列（アーチ開口越しに工場夜景の奥行きをつくる、文字・看板ゼロ）
      const windowRowsY = [yEave - 0.95, 2.45, 0.95];
      windowRowsY.forEach(function (wyBase, rIdx) {
        for (let wi = 0; wi < 4; wi++) {
          const wx = fb.x - fb.w * 0.33 + wi * (fb.w * 0.22);
          const wy = wyBase - (rIdx === 0 ? (wi % 2) * 0.25 : 0);
          const slit = new THREE.Mesh(slitGeo, materials.distantWindowGlowMat);
          slit.position.set(wx, wy, fb.z + fb.depth + 0.04);
          backdropGroup.add(slit);
        }
      });
    });

    // 【最遠景 z = -18.0m 〜 -26.0m】：給水塔1基 ＋ テーパー付き煉瓦煙突3本（改修B-4-3：Lathe UVを実寸リピート正規化）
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
      { x: -6.8, z: -19.8, h: 11.0, rBot: 0.82, rTop: 0.48, y0: 1.8 },
      { x: 5.8, z: -21.8, h: 14.0, rBot: 0.96, rTop: 0.54, y0: 1.4 },
      { x: 8.4, z: -18.8, h: 12.5, rBot: 0.86, rTop: 0.50, y0: 1.8 }
    ];
    const chimneyBrickMat = materials.brickWallMat.clone();
    chimneyBrickMat.map.wrapS = chimneyBrickMat.map.wrapT = THREE.RepeatWrapping;
    chimneyBrickMat.normalMap.wrapS = chimneyBrickMat.normalMap.wrapT = THREE.RepeatWrapping;
    chimneyBrickMat.roughnessMap.wrapS = chimneyBrickMat.roughnessMap.wrapT = THREE.RepeatWrapping;
    chimneyBrickMat.aoMap.wrapS = chimneyBrickMat.aoMap.wrapT = THREE.RepeatWrapping;

    stacks.forEach(function (st) {
      const h = st.h;
      const rt = st.rTop;
      const rb = st.rBot;
      // y昇順厳守（内穴への折り返しによるy減少を排し、頂部キャップまでy単調非減少で構成）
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
        new THREE.Vector2(0.0, h)
      ];
      const stackGeo = new THREE.LatheGeometry(pts, 28);
      // 改修B-4-3：煙突UVのUを3.0倍、Vを Math.round(st.h / 1.8) 倍（6〜8リピート）に正規化し煉瓦巨大化を解消
      const uvAttr = stackGeo.attributes.uv;
      const repV = Math.round(st.h / 1.8);
      for (let i = 0; i < uvAttr.count; i++) {
        uvAttr.setXY(i, uvAttr.getX(i) * 3.0, uvAttr.getY(i) * repV);
      }
      uvAttr.needsUpdate = true;
      stackGeo.setAttribute('uv2', uvAttr);

      const stackMesh = new THREE.Mesh(stackGeo, chimneyBrickMat);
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

  // ==================== 改修B-1：明暗のダイナミックレンジを両立する「階層的タスク照明」＋段階連動タスクランプ5基 ====================

  function buildTaskHoodLampFixture(x, y, z, initialIntensity) {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    // 鍛造真鍮ミニシェード（LatheGeometry 16分割、外径0.22m -> 半径0.11m、y昇順厳守）
    const hoodPts = [
      new THREE.Vector2(0.11, 0.0),
      new THREE.Vector2(0.104, 0.032),
      new THREE.Vector2(0.056, 0.095),
      new THREE.Vector2(0.032, 0.145),
      new THREE.Vector2(0.0, 0.152)
    ];
    const hoodGeo = new THREE.LatheGeometry(hoodPts, 16);
    ensureUv2(hoodGeo);
    const hoodMesh = new THREE.Mesh(hoodGeo, materials.agedBrassMat);
    group.add(hoodMesh);

    // 湾曲グースネック支持管（背面構造へ自然に接続）
    const neckCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.145, 0),
      new THREE.Vector3(0, 0.24, -0.08),
      new THREE.Vector3(0, 0.22, -0.26)
    ]);
    const neckGeo = new THREE.TubeGeometry(neckCurve, 12, 0.016, 8, false);
    ensureUv2(neckGeo);
    group.add(new THREE.Mesh(neckGeo, materials.darkCastIronMat));

    // フィラメント電球メッシュ（y昇順）
    const bulbMat = materials.workLampBulbMat.clone();
    bulbMat.emissiveIntensity = initialIntensity > 0.1 ? 2.5 : 0.06;
    const bulbPts = [
      new THREE.Vector2(0.0, -0.042),
      new THREE.Vector2(0.038, -0.022),
      new THREE.Vector2(0.040, 0.018),
      new THREE.Vector2(0.0, 0.045)
    ];
    const bulbGeo = new THREE.LatheGeometry(bulbPts, 14);
    ensureUv2(bulbGeo);
    const bulbMesh = new THREE.Mesh(bulbGeo, bulbMat);
    bulbMesh.userData.noShadow = true;
    group.add(bulbMesh);

    // 局所タスク PointLight(0xffca7a, 可変強度, distance: 3.0, decay: 1.6)
    const light = new THREE.PointLight(0xffca7a, initialIntensity, 3.0, 1.6);
    light.position.set(0, -0.06, 0.02);
    group.add(light);

    enableShadowsRecursively(group);
    scene.add(group);

    return {
      group: group,
      light: light,
      bulbMat: bulbMat
    };
  }

  function buildLighting() {
    // 1. 低強度ヘミスフィアライト（暗部を潰さずベタ明るくしない 0.26）
    const hemi = new THREE.HemisphereLight(0x7c9ec0, 0x16110d, 0.26);
    scene.add(hemi);

    // 2. 主光源 keyLight (2048×2048 タイトシャドウ)
    const keyLight = new THREE.DirectionalLight(0xffe3b4, 1.78);
    keyLight.position.set(4.4, 8.8, 7.2);
    keyLight.target.position.set(0.0, 1.2, 0.4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2.0;
    keyLight.shadow.camera.far = 20.0;
    keyLight.shadow.camera.left = -6.0;
    keyLight.shadow.camera.right = 6.0;
    keyLight.shadow.camera.top = 6.8;
    keyLight.shadow.camera.bottom = -3.8;
    keyLight.shadow.bias = -0.00018;
    keyLight.shadow.normalBias = 0.018;
    scene.add(keyLight);
    scene.add(keyLight.target);

    // 3. 盤面〜上部受け皿統合スポット workSpotLight (1024×1024 実影、angle: 0.84 rad で上部ホッパー・受け皿の待機ブロックまで照射コアに包含)
    const workSpotLight = new THREE.SpotLight(0xffc680, 2.10, 15.5, 0.84, 0.48, 1.3);
    workSpotLight.position.set(-0.35, 5.45, 4.20);
    workSpotLight.target.position.set(0.0, 2.25, 0.30);
    workSpotLight.castShadow = true;
    workSpotLight.shadow.mapSize.width = 1024;
    workSpotLight.shadow.mapSize.height = 1024;
    workSpotLight.shadow.camera.near = 0.8;
    workSpotLight.shadow.camera.far = 15.5;
    workSpotLight.shadow.bias = -0.0002;
    workSpotLight.shadow.normalBias = 0.015;
    scene.add(workSpotLight);
    scene.add(workSpotLight.target);

    // 作業スポットライトの物理ホーロー傘シェード器具（位置 (-0.35, 5.52, 4.20) に同期）
    const shadePts = [
      new THREE.Vector2(0.34, 0.0),
      new THREE.Vector2(0.31, 0.06),
      new THREE.Vector2(0.14, 0.22),
      new THREE.Vector2(0.08, 0.34),
      new THREE.Vector2(0.0, 0.35)
    ];
    const shadeGroup = new THREE.Group();
    shadeGroup.position.set(-0.35, 5.52, 4.20);
    const shadeMesh = new THREE.Mesh(
      new THREE.LatheGeometry(shadePts, 22),
      materials.machineryOliveEnamelMat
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
      createCollaredShaftGeometry(0.022, 0.48, 0.04, 0.04, 12),
      materials.darkCastIronMat
    );
    dropRod.position.y = 0.52;
    shadeGroup.add(dropRod);
    scene.add(shadeGroup);

    // 4. operatorSpotLight（新設：手前両手クランプアーム＆左右作業台専用タスクスポットライト、床面 y=-2.35m 手前で減衰し床下の暗さを維持）
    const operatorSpotLight = new THREE.SpotLight(0xffcf8e, 1.48, 9.2, 0.92, 0.55, 1.35);
    operatorSpotLight.position.set(0.0, 3.65, 6.35);
    operatorSpotLight.target.position.set(0.0, 0.15, 3.65);
    operatorSpotLight.castShadow = false;
    scene.add(operatorSpotLight);
    scene.add(operatorSpotLight.target);

    // 5. coolRimLight（新設：左側方高窓からの寒色エッジリム光、暗色金属やアームの輪郭線を背景から分離）
    const coolRimLight = new THREE.DirectionalLight(0x72a8d8, 0.58);
    coolRimLight.position.set(-6.2, 4.8, 2.6);
    coolRimLight.target.position.set(0.5, 1.0, 1.2);
    scene.add(coolRimLight);
    scene.add(coolRimLight.target);

    // 6. tankInteriorLight（新設：下部完成層ストック槽＆油圧プレス内部照明）
    const tankInteriorLight = new THREE.PointLight(0xffb866, 0.72, 3.6, 1.5);
    tankInteriorLight.position.set(0.0, -1.52, 0.22);
    scene.add(tankInteriorLight);

    // 7. 表舞台からの透過シアンバックライト stageBackLight
    const stageBackLight = new THREE.DirectionalLight(0x64c8e8, 0.85);
    stageBackLight.position.set(0, 2.2, -4.8);
    stageBackLight.target.position.set(0, 1.4, 0.5);
    scene.add(stageBackLight);
    scene.add(stageBackLight.target);

    // 8. 稼働供給口を示す物理フード付きタスクランプ5基（開始時は中央シュート灯のみ点灯）
    supplyTaskLamps.chute_center = buildTaskHoodLampFixture(0.0, 4.42, 1.48, 1.35);
    supplyTaskLamps.chute_left = buildTaskHoodLampFixture(-1.35, 4.42, 1.48, 0.0);
    supplyTaskLamps.chute_right = buildTaskHoodLampFixture(1.35, 4.42, 1.48, 0.0);
    supplyTaskLamps.belt_left = buildTaskHoodLampFixture(-2.52, 2.08, 1.42, 0.0);
    supplyTaskLamps.belt_right = buildTaskHoodLampFixture(2.52, 2.08, 1.42, 0.0);

    // 9. 改修B-5-2：アーチ開口の奥（隣接工場ベイ z = -4.5m, x = ±3.8m, y = 3.2m）の暖色ナトリウム灯2灯
    [-3.8, 3.8].forEach(function (nx) {
      const sodiumLight = new THREE.PointLight(0xff9d42, 0.95, 11.0, 1.5);
      sodiumLight.position.set(nx, 3.2, -4.5);
      scene.add(sodiumLight);
    });

    // 10. 天井回転灯アンバー光源
    beaconPointLight = new THREE.PointLight(0xff8c1a, 0.85, 8.2);
    beaconPointLight.position.set(0.68, 4.98, 1.68);
    scene.add(beaconPointLight);
  }

  // ==================== 第2層・第3層：隔壁（左右鋳鉄アーチ大開口付き）・側壁・床下凹型ドレン溝・すのこパレット・トラス天井 ====================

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

  /**
   * 改修B-5-1：隔壁左右ベイの大型鋳鉄アーチ額縁（幅1.92m×高さ3.95m、フランジ幅0.16m、奥行0.44m）＋開放インダストリアル細サッシ枠
   */
  function buildCastIronArchPortal(innerW, innerH) {
    const portal = new THREE.Group();
    const surroundShape = createArchSurroundShape(innerW, innerH, 0.16, 20);
    const surroundGeo = new THREE.ExtrudeGeometry(surroundShape, {
      depth: 0.40,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 2,
      curveSegments: 20
    });
    surroundGeo.center();
    applyBoxProjectedUVs(surroundGeo, 1.2, 1.2, 0, 0);
    const surroundMesh = new THREE.Mesh(surroundGeo, materials.darkCastIronMat);
    portal.add(surroundMesh);

    // アーチ頂部キーストーン風鍛造クランプ
    const keystone = new THREE.Mesh(
      createBeveledBeamGeometry(0.24, 0.28, 0.48, 0.03, 0.014, 0.6),
      materials.agedBrassMat
    );
    keystone.position.set(0, innerH * 0.5 + 0.06, 0);
    portal.add(keystone);

    // 下端シル（窓台）プレート
    const sill = new THREE.Mesh(
      createBeveledBeamGeometry(innerW + 0.36, 0.10, 0.50, 0.02, 0.012, 1.0),
      materials.darkCastIronMat
    );
    sill.position.set(0, -innerH * 0.5 - 0.04, 0);
    portal.add(sill);

    // 視界を妨げず奥行き境界を作る細い鋼製インダストリアル開放サッシ枠（横桟2本 world y=0.85m, 2.25m、縦細マリオン2本、太さ0.036m、ガラスなし開放）
    // portal中心のworldY = (-0.55 + 3.40) * 0.5 = 1.425m
    const portalCenterY = 1.425;
    const hTransomGeo = createBeveledBeamGeometry(innerW + 0.02, 0.036, 0.048, 0.006, 0.004, 0.6);
    [0.85, 2.25].forEach(function (worldY) {
      const bar = new THREE.Mesh(hTransomGeo, materials.darkCastIronMat);
      bar.position.set(0, worldY - portalCenterY, 0);
      portal.add(bar);
    });

    // 縦細マリオン2本（x = ±0.46m、アーチ弦高さに正確に合わせる）
    const rArch = innerW * 0.5; // 0.96m
    const ySpringLocal = -innerH * 0.5 + (innerH - rArch); // 0.965m
    [-0.46, 0.46].forEach(function (mx) {
      const archRise = Math.sqrt(Math.max(0, rArch * rArch - mx * mx));
      const topLocal = ySpringLocal + archRise;
      const botLocal = -innerH * 0.5;
      const mLen = topLocal - botLocal;
      const vMullionGeo = createBeveledBeamGeometry(0.036, mLen, 0.048, 0.006, 0.004, 0.6);
      const vm = new THREE.Mesh(vMullionGeo, materials.darkCastIronMat);
      vm.position.set(mx, (topLocal + botLocal) * 0.5, 0);
      portal.add(vm);
    });

    // 下部転落防止ハンドレール（真鍮丸パイプ world y = 0.25m）
    const guardRailGeo = createCollaredShaftGeometry(0.024, innerW - 0.04, 0.038, 0.04, 12);
    guardRailGeo.rotateZ(Math.PI * 0.5);
    const guardRail = new THREE.Mesh(guardRailGeo, materials.agedBrassMat);
    guardRail.position.set(0, 0.25 - portalCenterY, 0.14);
    portal.add(guardRail);

    return portal;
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

    const strutGeo = createBeveledBeamGeometry(diameter, 0.05, 0.04, 0.01, 0.006, 0.6);
    const strutH = new THREE.Mesh(strutGeo, materials.darkCastIronMat);
    strutH.position.z = 0.06;
    root.add(strutH);
    const strutV = new THREE.Mesh(strutGeo, materials.darkCastIronMat);
    strutV.rotation.z = Math.PI * 0.5;
    strutV.position.z = 0.06;
    root.add(strutV);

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

    // 1. 凹型ドレンピット付き鋳鉄縞鋼板床（y = -2.35m）
    const floorY = -2.35;
    const pitMinX = -2.28;
    const pitMaxX = 2.28;
    const pitMinZ = 1.48;
    const pitMaxZ = 2.68;

    const floorPanels = [
      { cx: 0, cz: 0.415, w: 11.2, d: 2.13, offU: 0.0, offV: 0.0 },
      { cx: 0, cz: 5.04, w: 11.2, d: 4.72, offU: 0.17, offV: 0.33 },
      { cx: -3.94, cz: 2.08, w: 3.32, d: 1.20, offU: 0.41, offV: 0.12 },
      { cx: 3.94, cz: 2.08, w: 3.32, d: 1.20, offU: 0.63, offV: 0.52 }
    ];

    floorPanels.forEach(function (fp) {
      const pGeo = createBeveledBeamGeometry(fp.w, 0.12, fp.d, 0.01, 0.006, 2.6);
      applyBoxProjectedUVs(pGeo, 2.6, 2.6, fp.offU, fp.offV);
      const pMesh = new THREE.Mesh(pGeo, materials.ironFloorMat);
      pMesh.position.set(fp.cx, floorY - 0.06, fp.cz);
      archGroup.add(pMesh);
    });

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

    const coolantGeo = new THREE.PlaneGeometry(4.52, 1.18, 20, 10);
    ensureUv2(coolantGeo);
    coolantWaterMesh = new THREE.Mesh(coolantGeo, materials.coolantWaterMat);
    coolantWaterMesh.rotation.x = -Math.PI * 0.5;
    coolantWaterMesh.position.set(0, -2.42, 2.08);
    coolantWaterMesh.userData.noShadow = true;
    scene.add(coolantWaterMesh);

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

    // 2. 左右隅スクラップピット：H鋼スキッド付き長尺オーク角材すのこパレット（上面 y = -2.19m）
    const skidGeo = createHBeamGeometry(0.10, 0.10, 0.018, 0.014, 2.28);
    skidGeo.rotateX(Math.PI * 0.5);
    const cornerBracketGeo = createBeveledBeamGeometry(0.14, 0.15, 0.14, 0.014, 0.008, 0.6);

    [-1, 1].forEach(function (sideSign, sIdx) {
      const palletCenterX = sideSign * 3.34;
      const palletZ = 1.35;

      [-0.68, 0.0, 0.68].forEach(function (dx) {
        const skid = new THREE.Mesh(skidGeo, materials.darkCastIronMat);
        skid.position.set(palletCenterX + dx, -2.30, palletZ);
        archGroup.add(skid);
      });

      for (let si = 0; si < 7; si++) {
        const sx = palletCenterX - 0.78 + si * 0.26;
        const slatGeo = createBeveledBeamGeometry(0.21, 0.06, 2.26, 0.012, 0.008, 1.4);
        // 長手方向Z軸に木目が流れるようUV調整
        applyBoxProjectedUVs(slatGeo, 1.8, 0.6, si * 0.19 + sIdx * 0.37, si * 0.23);
        const slat = new THREE.Mesh(slatGeo, materials.oakWoodMat);
        slat.position.set(sx, -2.22, palletZ);
        archGroup.add(slat);
      }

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

      const curbBeamGeo = createBeveledBeamGeometry(0.16, 0.22, 2.38, 0.024, 0.014, 1.4);
      applyBoxProjectedUVs(curbBeamGeo, 1.8, 0.7, 0.27 + sIdx * 0.41, 0.15);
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

      addContactShadow(palletCenterX, floorY + 0.003, palletZ, 2.08, 2.54, true);
      addContactShadow(sideSign * 2.38, floorY + 0.003, palletZ, 0.42, 2.52, true);
    });

    // 3. 改修B-5：第2層 巨大構造隔壁（バルクヘッド z = -0.42m）＋ 左右大型鋳鉄アーチ貫通大開口（x = ±3.72m、幅1.92m × 高さ3.95m）
    const bhThick = 0.36;
    const bhBrickCenterY = 2.375; // (-1.25 + 6.00) / 2
    const bhBrickH = 7.25;
    const bhShape = createRoundedRectShape(10.6, bhBrickH, 0.04);

    // 中央5×6スロット枠貫通開口 (4.26m × 5.08m, 中心 x=0, y=1.37m)
    bhShape.holes.push(createRectHolePath(0, 1.37 - bhBrickCenterY, 4.26, 5.08, 0.06));
    // 左右ベイの貫通アーチ大開口（中心 x = ±3.72m、下端 y = -0.55m 〜 アーチ頂部 y = +3.40m、幅 1.92m × 高さ 3.95m）
    bhShape.holes.push(createArchHolePath(-3.72, -0.55 - bhBrickCenterY, 1.92, 3.95, 20));
    bhShape.holes.push(createArchHolePath(3.72, -0.55 - bhBrickCenterY, 1.92, 3.95, 20));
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
      bevelSegments: 2,
      curveSegments: 20
    });
    bhGeo.center();
    applyBoxProjectedUVs(bhGeo, 2.88, 1.80, 0.13, 0.07);
    applyWallVertexShading(bhGeo, -bhBrickH * 0.5, bhBrickH * 0.5, 5.3, 1);

    const bulkheadBrickMesh = new THREE.Mesh(bhGeo, materials.brickWallShadedMat);
    bulkheadBrickMesh.position.set(0, bhBrickCenterY, -0.42);
    archGroup.add(bulkheadBrickMesh);

    // 左右アーチ開口のリベット留め鋳鉄アーチ額縁＋開放インダストリアル細サッシ枠（中心 y = 1.425m, z = -0.42m）
    [-3.72, 3.72].forEach(function (ax) {
      const archPortal = buildCastIronArchPortal(1.92, 3.95);
      archPortal.position.set(ax, 1.425, -0.42);
      archGroup.add(archPortal);
    });

    // 隔壁下部コンクリート腰壁（左右袖 y = -2.35 .. -1.25m、笠木は y = -1.23m で連続）
    [-3.72, 3.72].forEach(function (dx, di) {
      const dadoGeo = createBeveledBeamGeometry(3.16, 1.10, bhThick + 0.04, 0.02, 0.015, 2.2);
      applyBoxProjectedUVs(dadoGeo, 2.2, 1.4, di * 0.43, 0.1);
      const dado = new THREE.Mesh(dadoGeo, materials.concreteDadoMat);
      dado.position.set(dx, -1.80, -0.41);
      archGroup.add(dado);

      const capRail = new THREE.Mesh(
        createBeveledBeamGeometry(3.20, 0.085, bhThick + 0.10, 0.015, 0.012, 1.0),
        materials.darkCastIronMat
      );
      capRail.position.set(dx, -1.23, -0.39);
      archGroup.add(capRail);
    });

    const bhWindowL = buildMullionGrille(1.42, 1.18, 4, 2, 0.042, 0.18);
    bhWindowL.position.set(-3.12, 4.95, -0.42);
    archGroup.add(bhWindowL);

    const bhWindowR = buildMullionGrille(2.36, 1.20, 4, 2, 0.045, 0.18);
    bhWindowR.position.set(3.72, 4.95, -0.42);
    archGroup.add(bhWindowR);

    const bhFan = buildExhaustFanAssembly(1.10);
    bhFan.position.set(-4.52, 4.95, -0.42);
    archGroup.add(bhFan);

    addContactShadow(-3.72, floorY + 0.003, -0.22, 3.3, 0.55, true);
    addContactShadow(3.72, floorY + 0.003, -0.22, 3.3, 0.55, true);

    // 4. 第3層：左右工場側壁（x = ±5.15m, z = -0.42m 〜 +6.10m）
    const swSpanZ = 6.56;
    const swCenterZ = 2.84;
    const swBrickH = 7.25;

    [-1, 1].forEach(function (sideSign, sIdx) {
      const wx = sideSign * 5.15;
      const zSign = sideSign > 0 ? 1 : -1;

      const swShape = createRoundedRectShape(swSpanZ, swBrickH, 0.04);
      const hatchLocalX = zSign * (1.24 - swCenterZ);
      const hatchLocalY = 1.68 - bhBrickCenterY;
      swShape.holes.push(createRectHolePath(hatchLocalX, hatchLocalY, 1.10, 1.25, 0.03));

      const winLocalX = zSign * (2.60 - swCenterZ);
      const winLocalY = 4.50 - bhBrickCenterY;
      swShape.holes.push(createRectHolePath(winLocalX, winLocalY, 2.20, 1.30, 0.03));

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

      const stripGeo = createBeveledBeamGeometry(0.026, 0.44, 0.195, 0.008, 0.005, 0.6);
      for (let si = 0; si < 5; si++) {
        const sz = 1.24 - 0.42 + si * 0.21;
        const strip = new THREE.Mesh(stripGeo, materials.rubberBeltMat);
        strip.position.set(wx - sideSign * 0.10, 2.07, sz);
        strip.rotation.z = -sideSign * (0.08 + (si % 3) * 0.045);
        strip.rotation.x = (si - 2) * 0.025;
        archGroup.add(strip);
      }

      addContactShadow(wx - sideSign * 0.22, floorY + 0.003, swCenterZ, 0.62, swSpanZ, true);
    });

    // 5. 壁面設備配管の左右非対称配置
    buildAsymmetricWallEquipment(archGroup);

    // 6. 改修B-5-1：左右蒸気アキュムレータピストンをスロット外枠すぐ脇の煉瓦柱部（x = ±2.56m, y = 2.55m）へ移設し重厚固定
    [-2.56, 2.56].forEach(function (sx) {
      const pGroup = new THREE.Group();
      pGroup.position.set(sx, 2.55, -0.04);

      const mountPlate = new THREE.Mesh(
        createBeveledBeamGeometry(0.42, 1.34, 0.06, 0.025, 0.012, 0.8),
        materials.darkCastIronMat
      );
      mountPlate.position.set(0, -0.08, -0.19);
      pGroup.add(mountPlate);

      [-0.42, 0.40].forEach(function (by) {
        const yoke = new THREE.Mesh(
          createBeveledBeamGeometry(0.36, 0.10, 0.32, 0.02, 0.010, 0.6),
          materials.machineryEnamelMat
        );
        yoke.position.set(0, by, -0.05);
        pGroup.add(yoke);
      });

      const casingPts = [
        new THREE.Vector2(0.0, -0.54),
        new THREE.Vector2(0.21, -0.54),
        new THREE.Vector2(0.21, -0.46),
        new THREE.Vector2(0.175, -0.43),
        new THREE.Vector2(0.175, 0.43),
        new THREE.Vector2(0.21, 0.46),
        new THREE.Vector2(0.21, 0.54),
        new THREE.Vector2(0.11, 0.60),
        new THREE.Vector2(0.0, 0.60)
      ];
      const casingGeo = new THREE.LatheGeometry(casingPts, 24);
      ensureUv2(casingGeo);
      const casing = new THREE.Mesh(casingGeo, materials.agedBrassMat);
      pGroup.add(casing);

      const rod = new THREE.Mesh(
        createCollaredShaftGeometry(0.068, 0.98, 0.105, 0.06, 20),
        materials.brushedSteelMat
      );
      rod.position.y = -0.52;
      pGroup.add(rod);

      const lowerGuide = new THREE.Mesh(
        createBeveledBeamGeometry(0.34, 0.20, 0.34, 0.02, 0.012, 0.6),
        materials.darkCastIronMat
      );
      lowerGuide.position.set(0, -1.08, -0.05);
      pGroup.add(lowerGuide);

      archGroup.add(pGroup);
      steamPistons.push({
        group: pGroup,
        rod: rod,
        phaseOffset: sx < 0 ? 0 : Math.PI
      });

      addContactShadow(sx, 2.48, -0.235, 0.52, 1.52, true, 0, 0);
    });

    // 7. 煤・油垂れウェザリングデカール（アーチ開口を避けて煉瓦柱・壁面に密着配置）
    addGrimeDecal(-1.35, 4.25, -0.232, 1.05, 1.45, 0, 0.66);
    addGrimeDecal(0.0, 4.28, -0.232, 1.25, 1.40, 0, 0.60);
    addGrimeDecal(1.35, 4.22, -0.232, 1.08, 1.50, 0, 0.64);
    addGrimeDecal(-2.56, 1.35, -0.232, 0.52, 1.65, 0, 0.70);
    addGrimeDecal(2.56, 1.32, -0.232, 0.52, 1.65, 0, 0.68);
    addGrimeDecal(-4.98, 0.85, 0.85, 1.75, 2.10, Math.PI * 0.5, 0.65);
    addGrimeDecal(4.98, 0.72, 2.15, 1.85, 2.05, -Math.PI * 0.5, 0.62);
    addGrimeDecal(-4.98, -0.45, 3.85, 1.95, 1.80, Math.PI * 0.5, 0.58);

    // 8. 天井リベット留め鋼製ウォーレントラス梁 ＋ 保護ケージ付きアンバー回転灯
    buildCeilingWarrenTrussAndBeacon(archGroup);

    // 9. 第1層上部額縁（z = 4.4m, y = 5.75m）
    buildForegroundOverheadFraming(archGroup);

    enableShadowsRecursively(archGroup);
    scene.add(archGroup);
  }

  function buildAsymmetricWallEquipment(parent) {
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

      [-1.8, -0.2, 1.4, 3.0].forEach(function (sy) {
        const saddle = new THREE.Mesh(
          createBeveledBeamGeometry(0.14, 0.08, p.r * 3.1, 0.015, 0.008, 0.5),
          materials.darkCastIronMat
        );
        saddle.position.set(leftX - 0.04, sy, p.z);
        parent.add(saddle);
      });
    });

    // 丸型無文字圧力計器盤（y昇順Latheベゼル）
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
        new THREE.Vector2(0.17, 0.025),
        new THREE.Vector2(0.145, 0.045),
        new THREE.Vector2(0.135, 0.045)
      ];
      const bezelGeo = new THREE.LatheGeometry(bezelPts, 24);
      bezelGeo.rotateX(Math.PI * 0.5);
      ensureUv2(bezelGeo);
      gauge.add(new THREE.Mesh(bezelGeo, materials.agedBrassMat));

      const dialPlate = new THREE.Mesh(
        new THREE.CircleGeometry(0.136, 20),
        materials.darkCastIronMat
      );
      ensureUv2(dialPlate.geometry);
      dialPlate.position.z = 0.016;
      gauge.add(dialPlate);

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

    const rightX = 4.94;
    [0.24, 0.38, 0.52].forEach(function (cz) {
      const cond = new THREE.Mesh(
        createCollaredShaftGeometry(0.022, 6.2, 0.034, 0.045, 12),
        materials.brushedSteelMat
      );
      cond.position.set(rightX, 1.15, cz);
      parent.add(cond);
    });

    [
      { y: 0.42, z: 0.38, w: 0.56, h: 0.72 },
      { y: -0.58, z: 2.85, w: 0.64, h: 0.54 }
    ].forEach(function (bx) {
      const box = new THREE.Mesh(
        createBeveledBeamGeometry(0.22, bx.h, bx.w, 0.025, 0.014, 0.8),
        materials.machineryOliveEnamelMat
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

    const panels = 16;
    const spanX = 10.08;
    const dx = spanX / panels;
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

    const crossTrussGeo = createHBeamGeometry(0.18, 0.24, 0.024, 0.018, 6.2);
    crossTrussGeo.rotateX(Math.PI * 0.5);
    [-3.85, 0.0, 3.85].forEach(function (cx) {
      const cb = new THREE.Mesh(crossTrussGeo, materials.darkCastIronMat);
      cb.position.set(cx, 0.34, 2.15);
      trussGroup.add(cb);
    });

    parent.add(trussGroup);

    beaconGroup = new THREE.Group();
    beaconGroup.position.set(0.68, 5.30, 1.62);

    const hangerBracket = new THREE.Mesh(
      createBeveledBeamGeometry(0.46, 0.12, 0.36, 0.025, 0.012, 0.6),
      materials.darkCastIronMat
    );
    hangerBracket.position.y = 0.09;
    beaconGroup.add(hangerBracket);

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

    const reflectorShape = createBeveledBeamGeometry(0.16, 0.19, 0.04, 0.02, 0.008, 0.3);
    const reflector = new THREE.Mesh(reflectorShape, materials.agedBrassMat);
    reflector.position.y = -0.15;
    beaconGroup.add(reflector);
    beaconGroup.userData.reflector = reflector;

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
    const frameGroup = new THREE.Group();
    frameGroup.position.set(0, 5.75, 4.40);

    const headerPipe = new THREE.Mesh(
      createCollaredShaftGeometry(0.085, 10.6, 0.125, 0.08, 18),
      materials.darkCastIronMat
    );
    headerPipe.rotation.z = Math.PI * 0.5;
    headerPipe.position.set(0, 0.06, 0.18);
    frameGroup.add(headerPipe);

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

  // ==================== 5×6背面スロット枠＋改修B-2-3 上部列インジケータジュエル灯5基＆真鍮導入ガイドローラー4基 ====================

  function buildBacksideSlotFrame() {
    const slotRoot = new THREE.Group();
    const frameWidth = COLS * CELL; // 4.10m
    const frameHeight = ROWS * CELL; // 4.92m
    const centerY = SimMod.BOARD_ORIGIN_Y + (ROWS - 1) * 0.5 * CELL; // 1.37m

    // 1. 表舞台からの光を透過する非周期フルボード網入り曇りガラス拡散板（1024^2, repeat 1×1）
    const backPanelGeo = new THREE.PlaneGeometry(frameWidth, frameHeight);
    ensureUv2(backPanelGeo);
    const backPanel = new THREE.Mesh(backPanelGeo, materials.frostedBacklightMat);
    backPanel.position.set(0, centerY, -0.35);
    backPanel.userData.noShadow = true;
    scene.add(backPanel);

    // 2. 隔壁開口に埋め込まれたリベット留め鋼製大額縁（固定構造物 darkCastIronMat）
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

    // 改修B-2-3：上部まぐさ枠正面（y = 3.96m, z = 0.19m）の5列インジケータ・フレネルジュエル灯
    const bezelPts = [
      new THREE.Vector2(0.036, 0.0),
      new THREE.Vector2(0.055, 0.0),
      new THREE.Vector2(0.055, 0.016),
      new THREE.Vector2(0.042, 0.026),
      new THREE.Vector2(0.036, 0.026)
    ];
    const jewelBezelGeo = new THREE.LatheGeometry(bezelPts, 16);
    jewelBezelGeo.rotateX(Math.PI * 0.5);
    ensureUv2(jewelBezelGeo);

    const lensPts = [
      new THREE.Vector2(0.037, 0.010),
      new THREE.Vector2(0.034, 0.030),
      new THREE.Vector2(0.020, 0.046),
      new THREE.Vector2(0.0, 0.052)
    ];
    const jewelLensGeo = new THREE.LatheGeometry(lensPts, 16);
    jewelLensGeo.rotateX(Math.PI * 0.5);
    ensureUv2(jewelLensGeo);

    for (let c = 0; c < COLS; c++) {
      const cx = SimMod.colToWorldX(c, 1);
      const jGroup = new THREE.Group();
      jGroup.position.set(cx, 3.96, 0.17);

      const bezel = new THREE.Mesh(jewelBezelGeo, materials.agedBrassMat);
      jGroup.add(bezel);

      const jMat = materials.pilotJewelBaseMat.clone();
      const lens = new THREE.Mesh(jewelLensGeo, jMat);
      lens.userData.noShadow = true;
      jGroup.add(lens);

      slotRoot.add(jGroup);
      columnJewelMaterials.push(jMat);
    }

    // 改修B-2-3：列境界4箇所（x = BOARD_ORIGIN_X + (c + 0.5)*CELL, y = 3.84m, z = 0.12m）の真鍮製導入ガイドローラー
    const guideRollerGeo = createForgedJointHousingGeometry(0.052, 0.18, 16);
    guideRollerGeo.rotateZ(Math.PI * 0.5);
    guideRollerGeo.rotateX(Math.PI * 0.5);
    const rollerYokeGeo = createBeveledBeamGeometry(0.09, 0.12, 0.22, 0.015, 0.008, 0.5);

    for (let c = 0; c < COLS - 1; c++) {
      const rx = SimMod.BOARD_ORIGIN_X + (c + 0.5) * CELL;
      const rBracket = new THREE.Mesh(rollerYokeGeo, materials.machineryEnamelMat);
      rBracket.position.set(rx, 3.91, 0.10);
      slotRoot.add(rBracket);

      const gRoller = new THREE.Mesh(guideRollerGeo, materials.agedBrassMat);
      gRoller.position.set(rx, 3.84, 0.12);
      slotRoot.add(gRoller);
      guideRollerMeshes.push(gRoller);
    }

    // 3. 30マス（5×6）内向き45°面取りチャンファーソケット（InstancedMesh専用クローンマテリアル）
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

    // 4. 各スロット左右内壁の真鍮製板バネラッチ爪（計60個、InstancedMesh専用クローン）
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

  // ==================== 上部角型供給メインダクト・機械塗装差別化3連シュート・個体差オーク受け皿・動的接地AOシャドウ ====================

  function buildChutesAndSpringTrays() {
    const chuteRoot = new THREE.Group();

    // 1. 天井裏の大型角型供給メインダクト（固定建築 darkCastIronMat）
    const mainDuctGroup = new THREE.Group();
    mainDuctGroup.position.set(0, 5.54, 1.12);

    const ductBody = new THREE.Mesh(
      createBeveledBeamGeometry(3.84, 0.48, 0.62, 0.045, 0.022, 1.6),
      materials.darkCastIronMat
    );
    mainDuctGroup.add(ductBody);

    const flangeBandGeo = createBeveledBeamGeometry(0.08, 0.56, 0.70, 0.03, 0.014, 0.8);
    [-1.82, -0.68, 0.68, 1.82].forEach(function (fx) {
      const fb = new THREE.Mesh(flangeBandGeo, materials.darkCastIronMat);
      fb.position.x = fx;
      mainDuctGroup.add(fb);
    });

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

    const strapGeo = createLAngleGeometry(0.06, 0.06, 0.016, 0.62);
    strapGeo.rotateX(Math.PI * 0.5);
    [-1.55, 1.55].forEach(function (sx) {
      const st = new THREE.Mesh(strapGeo, materials.darkCastIronMat);
      st.position.set(sx, 0.08, -0.32);
      mainDuctGroup.add(st);
    });

    chuteRoot.add(mainDuctGroup);

    // 2. 中央受け皿から5×6スロット枠へ向かう真鍮製誘導ガイドレール弧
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

      [0, 3].forEach(function (pi) {
        const col = new THREE.Mesh(
          createForgedJointHousingGeometry(0.052, 0.07, 14),
          materials.machineryEnamelMat
        );
        col.position.copy(arcPts[pi]);
        chuteRoot.add(col);
      });
    });

    // 3. コイルバネ共通ジオメトリ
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

    // バネ座金カップ（y昇順厳守）
    const cupPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.21, 0.0),
      new THREE.Vector2(0.22, 0.038),
      new THREE.Vector2(0.185, 0.042)
    ];
    const springCupGeo = new THREE.LatheGeometry(cupPts, 22);
    ensureUv2(springCupGeo);

    // 隔壁固定用・三角リブ付き片持ちブラケット
    const ribShape = new THREE.Shape();
    ribShape.moveTo(-0.24, 0.08);
    ribShape.lineTo(1.30, 0.08);
    ribShape.lineTo(1.30, -0.02);
    ribShape.lineTo(0.86, -0.06);
    ribShape.lineTo(-0.24, -0.58);
    ribShape.closePath();
    ribShape.holes.push(createCircleHolePath(0.20, -0.16, 0.11, 18));
    const cantileverRibGeo = new THREE.ExtrudeGeometry(ribShape, {
      depth: 0.075,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2
    });
    cantileverRibGeo.translate(0, 0, -0.0375);
    cantileverRibGeo.rotateY(-Math.PI * 0.5);
    const posAttr = cantileverRibGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      posAttr.setZ(i, -posAttr.getZ(i));
    }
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

    const trayRubberGeo = createBeveledBeamGeometry(1.04, 0.048, 0.68, 0.035, 0.01, 0.8);
    const trayLipGeo = createBeveledBeamGeometry(0.055, 0.11, 0.76, 0.015, 0.008, 0.5);
    const trayWearPlateGeo = createBeveledBeamGeometry(0.32, 0.012, 0.52, 0.012, 0.003, 0.5);

    const trayUvOffsets = {
      chute_center: 0.0,
      chute_left: 0.34,
      chute_right: 0.68
    };

    ['chute_center', 'chute_left', 'chute_right'].forEach(function (cid) {
      const src = SimMod.SUPPLY_SOURCES[cid];

      if (cid === 'chute_center') {
        // 中央主供給ホッパー（改修B-2-1：下部スロート＆ファネルを machineryEnamelMat に分離し可動供給口として視認性向上）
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
          materials.machineryEnamelMat
        );
        midFunnel.position.y = 0.04;
        centerHopper.add(midFunnel);

        const lowerThroat = new THREE.Mesh(
          createBeveledBeamGeometry(0.88, 0.32, 0.70, 0.14, 0.024, 1.0),
          materials.machineryEnamelMat
        );
        lowerThroat.position.y = -0.28;
        centerHopper.add(lowerThroat);

        const nozzleFlange = new THREE.Mesh(
          createBeveledBeamGeometry(0.98, 0.09, 0.78, 0.14, 0.018, 0.8),
          materials.agedBrassMat
        );
        nozzleFlange.position.y = -0.44;
        centerHopper.add(nozzleFlange);

        const portholePts = [
          new THREE.Vector2(0.11, 0.0),
          new THREE.Vector2(0.175, 0.0),
          new THREE.Vector2(0.18, 0.042),
          new THREE.Vector2(0.12, 0.048)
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
        const sideSign = cid === 'chute_left' ? -1 : 1;
        const branchGroup = new THREE.Group();

        const elbowCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(src.spawnX - sideSign * 0.18, 5.56, src.spawnZ),
          new THREE.Vector3(src.spawnX - sideSign * 0.06, 5.26, src.spawnZ),
          new THREE.Vector3(src.spawnX, 4.94, src.spawnZ)
        ]);
        const ductTubeGeo = new THREE.TubeGeometry(elbowCurve, 18, 0.39, 16, false);
        ensureUv2(ductTubeGeo);
        branchGroup.add(new THREE.Mesh(ductTubeGeo, materials.darkCastIronMat));

        // 吐出ノズルカラーを machineryEnamelMat で機械塗装分離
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
        const nozzle = new THREE.Mesh(nozzleGeo, materials.machineryEnamelMat);
        nozzle.position.set(src.spawnX, 4.62, src.spawnZ);
        branchGroup.add(nozzle);

        [-0.36, 0.36].forEach(function (gz) {
          const gRail = new THREE.Mesh(
            createCChannelGeometry(0.085, 0.055, 0.016, 1.56),
            materials.brushedSteelMat
          );
          gRail.position.set(src.spawnX + sideSign * 0.34, 4.58, src.spawnZ + gz);
          branchGroup.add(gRail);
        });

        const auxFitting = new THREE.Mesh(
          createForgedJointHousingGeometry(0.075, 0.16, 14),
          cid === 'chute_left' ? materials.agedBrassMat : materials.brushedSteelMat
        );
        auxFitting.position.set(src.spawnX + sideSign * 0.44, 5.05, src.spawnZ + 0.16);
        branchGroup.add(auxFitting);

        chuteRoot.add(branchGroup);

        const gateGroup = new THREE.Group();
        gateGroup.position.set(src.spawnX, 4.58, src.spawnZ);
        const gatePlate = new THREE.Mesh(
          createBeveledBeamGeometry(0.86, 0.052, 0.70, 0.03, 0.012, 0.8),
          materials.agedBrassMat
        );
        gateGroup.add(gatePlate);

        const gateHandle = new THREE.Mesh(
          createBeveledBeamGeometry(0.12, 0.09, 0.56, 0.015, 0.008, 0.4),
          materials.machineryEnamelMat
        );
        gateHandle.position.set(sideSign * 0.36, -0.04, 0);
        gateGroup.add(gateHandle);

        enableShadowsRecursively(gateGroup);
        scene.add(gateGroup);
        shutterDoors[cid] = gateGroup;
      }

      // 5. 受け皿ブラケットヨーク（改修B-2-1：machineryEnamelMat で固定壁から分離）
      const bracketY = src.trayY - 0.52;
      const bracketGroup = new THREE.Group();
      bracketGroup.position.set(src.trayX, bracketY, 0.0);

      const wallFlange = new THREE.Mesh(
        createBeveledBeamGeometry(0.56, 0.74, 0.055, 0.03, 0.012, 0.8),
        materials.darkCastIronMat
      );
      wallFlange.position.set(0, -0.22, -0.215);
      bracketGroup.add(wallFlange);

      [-0.18, 0.18].forEach(function (rx) {
        const rib = new THREE.Mesh(cantileverRibGeo, materials.machineryEnamelMat);
        rib.position.x = rx;
        bracketGroup.add(rib);
      });

      const seatDeck = new THREE.Mesh(
        createBeveledBeamGeometry(0.54, 0.075, 1.54, 0.025, 0.012, 0.9),
        materials.machineryEnamelMat
      );
      seatDeck.position.set(0, 0.045, 0.53);
      bracketGroup.add(seatDeck);

      const lowerCup = new THREE.Mesh(springCupGeo, materials.agedBrassMat);
      lowerCup.position.set(0, 0.082, src.trayZ);
      bracketGroup.add(lowerCup);

      const guideSleeve = new THREE.Mesh(
        createCollaredShaftGeometry(0.052, 0.28, 0.072, 0.035, 16),
        materials.brushedSteelMat
      );
      guideSleeve.position.set(0, 0.22, src.trayZ);
      bracketGroup.add(guideSleeve);

      chuteRoot.add(bracketGroup);

      addContactShadow(src.trayX, bracketY - 0.22, -0.236, 0.78, 0.96, true, 0, 0);

      const springMesh = new THREE.Mesh(springGeo, materials.agedBrassMat);
      springMesh.position.set(src.trayX, bracketY + 0.09, src.trayZ);
      springMesh.castShadow = true;
      springMesh.receiveShadow = true;
      scene.add(springMesh);

      // 緩衝受け皿（改修B-4-3：3枚それぞれ異なるUVオフセット 0.0, 0.34, 0.68 ＆ 中央主受け皿に切削鋼擦れ摩耗当て板2枚）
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

      const trayWoodGeo = createBeveledBeamGeometry(1.16, 0.12, 0.78, 0.045, 0.02, 1.2);
      const uvOff = trayUvOffsets[cid] || 0;
      applyBoxProjectedUVs(trayWoodGeo, 1.35, 0.95, uvOff, uvOff * 0.73);
      const woodPad = new THREE.Mesh(trayWoodGeo, materials.oakWoodMat);
      trayGroup.add(woodPad);

      const rubberTop = new THREE.Mesh(trayRubberGeo, materials.rubberBeltMat);
      rubberTop.position.y = 0.062;
      trayGroup.add(rubberTop);

      if (cid === 'chute_center') {
        [-0.28, 0.28].forEach(function (wx) {
          const wearPlate = new THREE.Mesh(trayWearPlateGeo, materials.brushedSteelMat);
          wearPlate.position.set(wx, 0.083, 0);
          trayGroup.add(wearPlate);
        });
      }

      [-0.55, 0.55].forEach(function (lx) {
        const lip = new THREE.Mesh(trayLipGeo, materials.agedBrassMat);
        lip.position.set(lx, 0.045, 0);
        trayGroup.add(lip);
      });

      enableShadowsRecursively(trayGroup);

      // 改修B-3-3：受け皿ゴムパッド上面（y = +0.088m）の動的乗算接地AOシャドウデカール
      const dynShadowMat = materials.rectContactShadowMat.clone();
      const dynShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.58), dynShadowMat);
      dynShadow.rotation.x = -Math.PI * 0.5;
      dynShadow.position.set(0, 0.089, 0);
      dynShadow.renderOrder = 2;
      dynShadow.visible = false;
      dynShadow.userData.noShadow = true;
      trayGroup.add(dynShadow);

      scene.add(trayGroup);

      trayRigs[cid] = {
        group: trayGroup,
        spring: springMesh,
        baseY: src.trayY,
        trayX: src.trayX,
        contactShadow: dynShadow,
        contactShadowMat: dynShadowMat
      };
    });

    enableShadowsRecursively(chuteRoot);
    scene.add(chuteRoot);
  }

  // ==================== 左右コンベア（駆動プーリーハウジング機械塗装分離＋動的接地AOシャドウ） ====================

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
      const innerX = src.stopX - src.dir * 0.12;
      const outerX = -src.dir * 5.25;
      const cx = (innerX + outerX) * 0.5;
      const beltCenterY = src.beltY - 0.11;

      const group = new THREE.Group();
      group.position.set(cx, beltCenterY, src.beltZ);

      const beltMatClone = materials.rubberBeltMat.clone();
      beltMatClone.map = materials.rubberBeltMat.map.clone();
      beltMatClone.map.needsUpdate = true;

      const beltBody = new THREE.Mesh(beltTrackGeo, beltMatClone);
      beltBody.position.x = src.dir * 0.18;
      group.add(beltBody);

      [-0.41, 0.41].forEach(function (sz, szi) {
        const cRail = new THREE.Mesh(sideFrameGeo, materials.machineryEnamelMat);
        if (szi === 0) cRail.rotation.y = Math.PI;
        cRail.position.set(src.dir * 0.12, -0.02, sz);
        group.add(cRail);

        // 駆動軸受ハウジングを machineryEnamelMat で塗装分離
        const bearingBlock = new THREE.Mesh(
          createBeveledBeamGeometry(0.22, 0.20, 0.11, 0.025, 0.012, 0.5),
          materials.machineryEnamelMat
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

        const guideBar = new THREE.Mesh(
          createCollaredShaftGeometry(0.032, 2.38, 0.048, 0.05, 14),
          materials.agedBrassMat
        );
        guideBar.rotation.z = Math.PI * 0.5;
        guideBar.position.set(src.dir * 0.12, 0.13, sz * 0.96);
        group.add(guideBar);
      });

      const driveDrum = new THREE.Mesh(drumGeo, materials.brushedSteelMat);
      driveDrum.position.set(src.dir * 1.28, -0.01, 0);
      group.add(driveDrum);

      // 固定脚部は重厚な darkCastIronMat を維持
      const dropToFloor = beltCenterY - (-2.35);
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

      const damperMount = new THREE.Mesh(
        createBeveledBeamGeometry(0.14, 0.34, 0.18, 0.02, 0.01, 0.5),
        materials.machineryEnamelMat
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

      // 改修B-3-3：コンベア上面（y = +0.102m）の動的乗算接地AOシャドウデカール
      const beltShadowMat = materials.rectContactShadowMat.clone();
      const beltShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.60), beltShadowMat);
      beltShadow.rotation.x = -Math.PI * 0.5;
      beltShadow.position.set(0, 0.102, 0);
      beltShadow.renderOrder = 2;
      beltShadow.visible = false;
      beltShadow.userData.noShadow = true;
      group.add(beltShadow);

      scene.add(group);

      beltRigs[bid] = {
        group: group,
        cx: cx,
        beltY: src.beltY,
        beltMat: beltMatClone,
        damper: damper,
        dir: src.dir,
        contactShadow: beltShadow,
        contactShadowMat: beltShadowMat
      };

      addContactShadow(standWorldX, -2.347, src.beltZ, 0.95, 1.15, true);
    });
  }

  // ==================== 油圧プレス門型コラム（シリンダーバレル機械塗装分離）＆完成層ストック槽 ====================

  function buildHydraulicPressAndCompletedTank() {
    const pressRoot = new THREE.Group();
    const floorY = -2.35;

    const pressBed = new THREE.Mesh(
      createBeveledBeamGeometry(4.92, 0.17, 0.72, 0.035, 0.018, 1.6),
      materials.darkCastIronMat
    );
    pressBed.position.set(0, -1.14, 0.02);
    pressRoot.add(pressBed);

    const portalColH = 2.74;
    const portalColGeo = createHBeamGeometry(0.26, 0.58, 0.042, 0.034, portalColH);
    const colBaseGeo = createBeveledBeamGeometry(0.42, 0.06, 0.72, 0.02, 0.012, 0.8);

    const barrelPts = [
      new THREE.Vector2(0.0, -0.28),
      new THREE.Vector2(0.115, -0.28),
      new THREE.Vector2(0.088, -0.22),
      new THREE.Vector2(0.088, 0.20),
      new THREE.Vector2(0.122, 0.22),
      new THREE.Vector2(0.122, 0.28),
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

      // 改修B-2-1：油圧プレスシリンダーバレルを machineryEnamelMat で機械塗装分離
      const barrel = new THREE.Mesh(barrelGeo, materials.machineryEnamelMat);
      barrel.position.set(px, SimMod.BOARD_ORIGIN_Y, 0.22);
      pressRoot.add(barrel);

      const brassGland = new THREE.Mesh(
        createForgedJointHousingGeometry(0.098, 0.08, 18),
        materials.agedBrassMat
      );
      brassGland.rotation.z = Math.PI * 0.5;
      brassGland.position.set(px, SimMod.BOARD_ORIGIN_Y, 0.48);
      pressRoot.add(brassGland);

      const feedPipe = new THREE.Mesh(
        createCollaredShaftGeometry(0.024, 1.55, 0.038, 0.04, 12),
        materials.agedBrassMat
      );
      feedPipe.position.set(px + (px < 0 ? -0.11 : 0.11), -1.55, 0.28);
      pressRoot.add(feedPipe);

      const pistonRod = new THREE.Mesh(
        createCollaredShaftGeometry(0.0425, 0.52, 0.062, 0.045, 18),
        materials.brushedSteelMat
      );
      pistonRod.rotation.x = Math.PI * 0.5;
      pistonRod.position.set(px, SimMod.BOARD_ORIGIN_Y, 0.34);
      pressRoot.add(pistonRod);
      pressPistonRods.push(pistonRod);
    });

    pressBarGroup = new THREE.Group();
    pressBarGroup.position.set(0, SimMod.BOARD_ORIGIN_Y, 0.36);

    const pressBeam = new THREE.Mesh(
      createBeveledBeamGeometry(COLS * CELL + 0.28, 0.30, 0.20, 0.05, 0.024, 1.4),
      materials.agedBrassMat
    );
    pressBarGroup.add(pressBeam);

    const stiffener = new THREE.Mesh(
      createBeveledBeamGeometry(COLS * CELL - 0.1, 0.11, 0.08, 0.02, 0.01, 1.2),
      materials.machineryEnamelMat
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

    completedTankGroup = new THREE.Group();
    completedTankGroup.position.set(0, -1.74, -0.02);
    scene.add(completedTankGroup);

    const tankW = COLS * CELL + 0.24;
    const tankH = 1.16;

    const tankPedestal = new THREE.Mesh(
      createBeveledBeamGeometry(tankW + 0.16, 0.18, 0.82, 0.03, 0.016, 1.5),
      materials.darkCastIronMat
    );
    tankPedestal.position.set(0, -0.52, 0.0);
    completedTankGroup.add(tankPedestal);

    const moldCellGeo = createBeveledBeamGeometry(CELL * 0.88, 0.055, 0.56, 0.03, 0.01, 0.8);
    for (let c = 0; c < COLS; c++) {
      const mold = new THREE.Mesh(moldCellGeo, materials.agedBrassMat);
      mold.position.set(SimMod.colToWorldX(c, 1), -0.41, 0.0);
      completedTankGroup.add(mold);
    }

    const cornerLGeo = createLAngleGeometry(0.11, 0.11, 0.024, tankH - 0.12);
    [
      [-tankW * 0.5, -0.34, 0],
      [tankW * 0.5, -0.34, Math.PI * 0.5],
      [-tankW * 0.5, 0.34, -Math.PI * 0.5],
      [tankW * 0.5, 0.34, Math.PI]
    ].forEach(function (pt) {
      const post = new THREE.Mesh(cornerLGeo, materials.machineryEnamelMat);
      post.position.set(pt[0], 0.04, pt[1]);
      post.rotation.y = pt[2];
      completedTankGroup.add(post);
    });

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

  // ==================== 改修B-4-1：前景オペレーター作業ブリッジ（左右個別長尺オーク古材天板＋非対称工具小物ディテール） ====================

  function buildForegroundConsoleAndSwitches() {
    const consoleRoot = new THREE.Group();
    const floorY = -2.35;
    const deskY = -0.36;
    const deskZ = 4.95;

    // 左右の天板ジオメトリを共有せず個別に1枚板スケール（1.65×1.15m）で長尺オーク木目UVを適用
    const leftDeskGeo = createBeveledBeamGeometry(1.65, 0.22, 1.15, 0.065, 0.028, 1.65);
    applyBoxProjectedUVs(leftDeskGeo, 1.65, 1.15, 0.05, 0.08);

    const rightDeskGeo = createBeveledBeamGeometry(1.65, 0.22, 1.15, 0.065, 0.028, 1.65);
    applyBoxProjectedUVs(rightDeskGeo, 1.65, 1.15, 0.52, 0.41);

    const apronGeo = createBeveledBeamGeometry(1.52, 0.16, 1.02, 0.04, 0.015, 1.0);
    const hColGeo = createHBeamGeometry(0.14, 0.14, 0.022, 0.018, 1.99);
    const basePlateGeo = createBeveledBeamGeometry(0.28, 0.04, 0.28, 0.015, 0.008, 0.5);
    const diagBraceGeo = createCollaredShaftGeometry(0.0225, 1.86, 0.036, 0.05, 12);

    [-1, 1].forEach(function (sideSign) {
      const cx = sideSign * 2.45;
      const deskGroup = new THREE.Group();

      const topGroup = new THREE.Group();
      topGroup.position.set(cx, deskY, deskZ);
      topGroup.rotation.x = 0.12;
      topGroup.rotation.y = -sideSign * 0.13;

      const oakSlab = new THREE.Mesh(
        sideSign < 0 ? leftDeskGeo : rightDeskGeo,
        materials.oakWoodMat
      );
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

      // 改修B-4-1：左右天板の鏡像クローン感を消す無文字の機械室小物非対称配置（天板上面ローカル座標に密着固定）
      if (sideSign < 0) {
        // 左作業台奥隅（ワールド x ≈ -2.88, y ≈ -0.20, z ≈ 4.56）：鍛造真鍮オイラー油差し＋ウエス受け鋳鉄トレイ
        const oilerGroup = new THREE.Group();
        oilerGroup.position.set(-0.44, 0.112, -0.36);
        oilerGroup.rotation.y = 0.42;

        // ウエス受け鋳鉄トレイ
        const trayRimShape = createRoundedRectShape(0.30, 0.22, 0.03);
        trayRimShape.holes.push(createRectHolePath(0, 0, 0.24, 0.16, 0.02));
        const trayRimGeo = new THREE.ExtrudeGeometry(trayRimShape, {
          depth: 0.028,
          bevelEnabled: true,
          bevelThickness: 0.005,
          bevelSize: 0.005,
          bevelSegments: 2
        });
        trayRimGeo.center();
        trayRimGeo.rotateX(Math.PI * 0.5);
        applyBoxProjectedUVs(trayRimGeo, 0.4, 0.4, 0, 0);
        const dripTray = new THREE.Mesh(trayRimGeo, materials.darkCastIronMat);
        dripTray.position.y = 0.016;
        oilerGroup.add(dripTray);

        const trayBase = new THREE.Mesh(
          createBeveledBeamGeometry(0.28, 0.012, 0.20, 0.02, 0.004, 0.4),
          materials.darkCastIronMat
        );
        trayBase.position.y = 0.006;
        oilerGroup.add(trayBase);

        // 鍛造真鍮オイラー油差し（LatheGeometry 20分割の円錐ドーム胴体 半径0.075m × 高さ0.14m、y昇順厳守）
        const oilerPts = [
          new THREE.Vector2(0.0, 0.0),
          new THREE.Vector2(0.075, 0.0),
          new THREE.Vector2(0.076, 0.022),
          new THREE.Vector2(0.068, 0.065),
          new THREE.Vector2(0.038, 0.118),
          new THREE.Vector2(0.022, 0.132),
          new THREE.Vector2(0.024, 0.142),
          new THREE.Vector2(0.0, 0.142)
        ];
        const oilerBodyGeo = new THREE.LatheGeometry(oilerPts, 20);
        ensureUv2(oilerBodyGeo);
        const oilerBody = new THREE.Mesh(oilerBodyGeo, materials.agedBrassMat);
        oilerBody.position.set(-0.02, 0.012, 0);
        oilerGroup.add(oilerBody);

        // 細口ノズル長 0.16m（TubeGeometry）＋親指ポンプハンドル輪
        const spoutCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.02, 0.148, 0),
          new THREE.Vector3(0.02, 0.215, 0),
          new THREE.Vector3(0.095, 0.268, 0)
        ]);
        const spoutGeo = new THREE.TubeGeometry(spoutCurve, 14, 0.007, 8, false);
        ensureUv2(spoutGeo);
        oilerGroup.add(new THREE.Mesh(spoutGeo, materials.agedBrassMat));

        const handleLoopGeo = new THREE.TorusGeometry(0.032, 0.007, 8, 16);
        ensureUv2(handleLoopGeo);
        const handleLoop = new THREE.Mesh(handleLoopGeo, materials.agedBrassMat);
        handleLoop.position.set(-0.085, 0.075, 0);
        oilerGroup.add(handleLoop);

        topGroup.add(oilerGroup);
      } else {
        // 右作業台奥隅（ワールド x ≈ +2.86, y ≈ -0.20, z ≈ 4.58）：鋳鉄製小型油圧切換マニホールドブロック（0.24×0.14×0.18m）＋真鍮ハンドホイール
        const valveGroup = new THREE.Group();
        valveGroup.position.set(0.42, 0.112, -0.35);
        valveGroup.rotation.y = -0.28;

        const manifoldBlock = new THREE.Mesh(
          createBeveledBeamGeometry(0.24, 0.14, 0.18, 0.022, 0.012, 0.5),
          materials.machineryEnamelMat
        );
        manifoldBlock.position.y = 0.07;
        valveGroup.add(manifoldBlock);

        // 弁ステム軸
        const stem = new THREE.Mesh(
          createCollaredShaftGeometry(0.018, 0.12, 0.032, 0.025, 12),
          materials.brushedSteelMat
        );
        stem.position.set(0, 0.175, 0);
        valveGroup.add(stem);

        // 真鍮ハンドホイール（TorusGeometry(0.075, 0.014, 10, 20) ＋ 十字スポーク2本）
        const wheelGroup = new THREE.Group();
        wheelGroup.position.set(0, 0.23, 0);
        wheelGroup.rotation.x = 0.22;

        const wheelRimGeo = new THREE.TorusGeometry(0.075, 0.014, 10, 20);
        ensureUv2(wheelRimGeo);
        const wheelRim = new THREE.Mesh(wheelRimGeo, materials.agedBrassMat);
        wheelRim.rotation.x = Math.PI * 0.5;
        wheelGroup.add(wheelRim);

        const spokeGeo = createCollaredShaftGeometry(0.008, 0.145, 0.012, 0.015, 8);
        [0, Math.PI * 0.5].forEach(function (sa) {
          const sp = new THREE.Mesh(spokeGeo, materials.agedBrassMat);
          sp.rotation.z = Math.PI * 0.5;
          sp.rotation.y = sa;
          wheelGroup.add(sp);
        });

        const wheelHub = new THREE.Mesh(
          createForgedJointHousingGeometry(0.024, 0.032, 12),
          materials.agedBrassMat
        );
        wheelHub.rotation.z = Math.PI * 0.5;
        wheelGroup.add(wheelHub);

        valveGroup.add(wheelGroup);

        // 天板奥へ抜ける銅／真鍮細油圧チューブ2本
        [-0.06, 0.06].forEach(function (px) {
          const pCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(px, 0.09, -0.09),
            new THREE.Vector3(px, 0.09, -0.16),
            new THREE.Vector3(px, 0.0, -0.19)
          ]);
          const pGeo = new THREE.TubeGeometry(pCurve, 10, 0.011, 8, false);
          ensureUv2(pGeo);
          valveGroup.add(new THREE.Mesh(pGeo, materials.agedBrassMat));
        });

        topGroup.add(valveGroup);
      }

      deskGroup.add(topGroup);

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

      // 両手アーム肩基部を支える旋回タレット台座
      const turretPos = new THREE.Vector3(sideSign * 1.92, -0.58, 5.45);
      const cantileverArm = new THREE.Mesh(
        createHBeamGeometry(0.16, 0.18, 0.026, 0.022, 0.92),
        materials.darkCastIronMat
      );
      cantileverArm.rotation.x = Math.PI * 0.5;
      cantileverArm.position.set(sideSign * 1.88, -0.68, 5.04);
      deskGroup.add(cantileverArm);

      const flangePts = [
        new THREE.Vector2(0.0, -0.11),
        new THREE.Vector2(0.18, -0.11),
        new THREE.Vector2(0.18, -0.05),
        new THREE.Vector2(0.15, -0.03),
        new THREE.Vector2(0.15, 0.04),
        new THREE.Vector2(0.0, 0.04)
      ];
      const turretFlangeGeo = new THREE.LatheGeometry(flangePts, 8);
      ensureUv2(turretFlangeGeo);
      const turretFlange = new THREE.Mesh(turretFlangeGeo, materials.machineryEnamelMat);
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

      const manifold = new THREE.Mesh(
        createBeveledBeamGeometry(0.18, 0.15, 0.20, 0.02, 0.01, 0.5),
        materials.agedBrassMat
      );
      manifold.position.set(turretPos.x + sideSign * 0.16, turretPos.y - 0.14, turretPos.z - 0.10);
      deskGroup.add(manifold);

      consoleRoot.add(deskGroup);
      addContactShadow(cx, floorY + 0.003, deskZ - 0.05, 1.85, 1.38, true);
    });

    // 左デスク上：真鍮アコースティックホーン（タップで蓋開閉＆ミュート切替、y昇順厳守Lathe）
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
    // リム頂部ロール縁（y昇順のまま厚み縁を形成）
    hornPts.push(new THREE.Vector2(0.292, 0.472));
    hornPts.push(new THREE.Vector2(0.272, 0.476));

    const hornGeo = new THREE.LatheGeometry(hornPts, 28);
    ensureUv2(hornGeo);
    const hornBell = new THREE.Mesh(hornGeo, materials.agedBrassMat);
    hornBell.material = materials.agedBrassMat.clone();
    hornBell.material.side = THREE.DoubleSide;
    hornBell.userData.switchAction = 'TOGGLE_MUTE';
    hornGroup.add(hornBell);

    const hornBase = new THREE.Mesh(
      createBeveledBeamGeometry(0.36, 0.07, 0.36, 0.05, 0.014, 0.5),
      materials.darkCastIronMat
    );
    hornBase.userData.switchAction = 'TOGGLE_MUTE';
    hornGroup.add(hornBase);

    const flapPivot = new THREE.Group();
    flapPivot.position.set(0.28, 0.476, 0);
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

    // 右デスク上：無地キノコ型リセットプッシュスイッチ（y昇順厳守Lathe）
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
      new THREE.Vector2(0.160, 0.02),
      new THREE.Vector2(0.245, 0.02),
      new THREE.Vector2(0.235, 0.14),
      new THREE.Vector2(0.185, 0.16),
      new THREE.Vector2(0.160, 0.16)
    ];
    const collarGeo = new THREE.LatheGeometry(collarPts, 28);
    ensureUv2(collarGeo);
    const resetCollar = new THREE.Mesh(collarGeo, materials.agedBrassMat);
    resetCollar.userData.switchAction = 'RESET_GAME';
    resetGroup.add(resetCollar);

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

  // ==================== 改修B-2 & B-4-2：両手クランプアームの非伸縮テレスコピック構造化＋手首パイロットジュエル灯＋待機呼吸 ====================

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
      const scaled = t * 4;
      const seg = Math.min(3, Math.floor(scaled));
      const lt = scaled - seg;
      const p0 = _hosePts[seg];
      const p1 = _hosePts[seg + 1];
      out.lerpVectors(p0, p1, lt);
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

    const jointHousingGeo = createForgedJointHousingGeometry(0.155, 0.22, 18);
    const wristHousingGeo = createForgedJointHousingGeometry(0.138, 0.19, 18);

    // 蛇腹ダストブーツ（y昇順）
    const bootPts = [new THREE.Vector2(0.0, -0.22)];
    for (let bi = 0; bi <= 12; bi++) {
      const bt = bi / 12;
      const br = bi % 2 === 0 ? 0.056 : 0.038;
      bootPts.push(new THREE.Vector2(br, -0.22 + bt * 0.44));
    }
    bootPts.push(new THREE.Vector2(0.0, 0.22));
    const dustBootGeo = new THREE.LatheGeometry(bootPts, 16);
    dustBootGeo.rotateZ(Math.PI * 0.5);
    ensureUv2(dustBootGeo);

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

    const gripPadGeo = createBeveledBeamGeometry(0.046, 0.34, 0.25, 0.014, 0.008, 0.5);

    // 改修B-4-2：非伸縮テレスコピック構造（固定長アウタースリーブ scale=(1,1,1) ＋ 真円断面切削鋼インナースライド丸シャフト2本）
    // 1. 上腕固定長アウタースリーブ（固定長 1.12m、scale常に(1,1,1) でベベル歪み・UV引き伸ばしゼロ）
    const upperOuterSleeveGeo = createBeveledBeamGeometry(0.132, 1.12, 0.195, 0.028, 0.014, 0.9);
    const upperGlandCollarGeo = createBeveledBeamGeometry(0.152, 0.075, 0.218, 0.024, 0.010, 0.5);

    // 2. 前腕固定長アウタースリーブ（固定長 0.96m、scale常に(1,1,1)）
    const foreOuterSleeveGeo = createBeveledBeamGeometry(0.142, 0.96, 0.175, 0.032, 0.014, 0.85);
    const foreGlandCollarGeo = createBeveledBeamGeometry(0.162, 0.072, 0.196, 0.024, 0.010, 0.5);

    // 3. テレスコピック内筒（旋削ヘアライン鋼の丸シャフト、半径 0.028m、ベベルなし真円Cylinderなので軸スライド時ベベル歪みゼロ）
    const innerSlideShaftGeo = new THREE.CylinderGeometry(0.028, 0.028, 1.0, 16);
    ensureUv2(innerSlideShaftGeo);

    // 4. 並走油圧シリンダー：固定長真鍮バレル（上腕 0.92m / 前腕 0.76m）＋ 真円断面切削鋼ピストンロッド（半径 0.020m, 16分割）
    const upperHydBarrelGeo = createCollaredShaftGeometry(0.034, 0.92, 0.050, 0.055, 16);
    upperHydBarrelGeo.translate(0, 0.46, 0); // 基点 y=0（肩側クレビス）から y=+0.92 へ伸びる

    const foreHydBarrelGeo = createCollaredShaftGeometry(0.028, 0.76, 0.042, 0.045, 16);
    foreHydBarrelGeo.translate(0, 0.38, 0); // 基点 y=0（肘側クレビス）から y=+0.76 へ伸びる

    const hydPistonRodGeo = new THREE.CylinderGeometry(0.020, 0.020, 1.0, 16);
    hydPistonRodGeo.translate(0, 0.5, 0); // 基点 y=0 から +Y へ伸びる同軸ロッド
    ensureUv2(hydPistonRodGeo);

    const rodEyeClevisGeo = createBeveledBeamGeometry(0.068, 0.078, 0.068, 0.016, 0.007, 0.4);

    // 改修B-2-2：手首ギアボックス上面の小型ガラスパイロットジュエル灯（半径 0.028m、Lathe 14分割、y昇順）
    const wristBezelPts = [
      new THREE.Vector2(0.024, 0.0),
      new THREE.Vector2(0.036, 0.0),
      new THREE.Vector2(0.036, 0.012),
      new THREE.Vector2(0.026, 0.018)
    ];
    const wristJewelBezelGeo = new THREE.LatheGeometry(wristBezelPts, 14);
    ensureUv2(wristJewelBezelGeo);

    const wristJewelPts = [
      new THREE.Vector2(0.0, 0.008),
      new THREE.Vector2(0.028, 0.010),
      new THREE.Vector2(0.025, 0.026),
      new THREE.Vector2(0.014, 0.038),
      new THREE.Vector2(0.0, 0.042)
    ];
    // y昇順：0.008 -> 0.010 -> 0.026 -> 0.038 -> 0.042
    const wristJewelLensGeo = new THREE.LatheGeometry(wristJewelPts, 14);
    ensureUv2(wristJewelLensGeo);

    [-1, 1].forEach(function (sideSign, armIdx) {
      const shoulderAnchor = new THREE.Vector3(sideSign * 1.92, -0.58, 5.45);

      // 1. 肩タレット：二又ヨーク＋真鍮ピボット軸ピン
      const shoulderTurret = new THREE.Group();
      shoulderTurret.position.copy(shoulderAnchor);

      [-0.095, 0.095].forEach(function (ex) {
        const ear = new THREE.Mesh(clevisEarGeo, materials.machineryEnamelMat);
        ear.rotation.y = Math.PI * 0.5;
        ear.position.set(ex, 0.02, 0);
        shoulderTurret.add(ear);
      });

      const pivotPin = new THREE.Mesh(
        createCollaredShaftGeometry(0.038, 0.28, 0.062, 0.032, 6),
        materials.agedBrassMat
      );
      pivotPin.rotation.z = Math.PI * 0.5;
      pivotPin.position.y = 0.05;
      shoulderTurret.add(pivotPin);

      enableShadowsRecursively(shoulderTurret);
      scene.add(shoulderTurret);

      // 2. 上腕テレスコピックブーム（固定長アウタースリーブ 1.12m ＋ スライド丸シャフト2本 ＋ 同軸油圧シリンダー）
      const upperArmGroup = new THREE.Group();

      const upperOuterSleeve = new THREE.Mesh(
        upperOuterSleeveGeo,
        materials.machineryEnamelMat
      );
      upperOuterSleeve.position.set(0, 0.08 + 1.12 * 0.5, 0);
      upperArmGroup.add(upperOuterSleeve);

      const upperGland = new THREE.Mesh(upperGlandCollarGeo, materials.agedBrassMat);
      upperGland.position.set(0, 0.08 + 1.12, 0);
      upperArmGroup.add(upperGland);

      const upperStartCap = new THREE.Mesh(
        createBeveledBeamGeometry(0.145, 0.14, 0.20, 0.025, 0.012, 0.5),
        materials.darkCastIronMat
      );
      upperStartCap.position.y = 0.07;
      upperArmGroup.add(upperStartCap);

      // 内筒スライド丸シャフト2本（z = ±0.055m）
      const upperInnerShafts = [];
      [-0.055, 0.055].forEach(function (tz) {
        const shaft = new THREE.Mesh(innerSlideShaftGeo, materials.brushedSteelMat);
        shaft.position.set(0, 1.35, tz);
        upperArmGroup.add(shaft);
        upperInnerShafts.push(shaft);
      });

      const upperEndCap = new THREE.Mesh(
        createBeveledBeamGeometry(0.145, 0.14, 0.20, 0.025, 0.012, 0.5),
        materials.machineryEnamelMat
      );
      upperArmGroup.add(upperEndCap);

      // 肩側オフセットクレビス耳から肘側ラグへ向かう独立同軸油圧シリンダー（quaternion.setFromUnitVectorsで軸合わせ）
      const upperShoulderLug = new THREE.Mesh(rodEyeClevisGeo, materials.agedBrassMat);
      upperShoulderLug.position.set(sideSign * 0.115, 0.14, 0.075);
      upperArmGroup.add(upperShoulderLug);

      const upperElbowLug = new THREE.Mesh(rodEyeClevisGeo, materials.agedBrassMat);
      upperArmGroup.add(upperElbowLug);

      const upperHydAssembly = new THREE.Group();
      const upperBarrelMesh = new THREE.Mesh(upperHydBarrelGeo, materials.agedBrassMat);
      upperHydAssembly.add(upperBarrelMesh);
      const upperRodMesh = new THREE.Mesh(hydPistonRodGeo, materials.brushedSteelMat);
      upperRodMesh.position.y = 0.84;
      upperHydAssembly.add(upperRodMesh);
      scene.add(upperHydAssembly);
      enableShadowsRecursively(upperHydAssembly);

      enableShadowsRecursively(upperArmGroup);
      scene.add(upperArmGroup);

      // 蛇腹油圧ホース
      const hoseGeo = createDynamicCorrugatedHoseGeometry(24, 10, 0.024);
      const hoseMesh = new THREE.Mesh(hoseGeo, materials.rubberBeltMat);
      hoseMesh.castShadow = true;
      hoseMesh.receiveShadow = true;
      scene.add(hoseMesh);

      // 3. 肘ジョイント：鍛造真鍮ギアハウジング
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

      // 4. 前腕テレスコピックブーム（固定長機械塗装アウタースリーブ 0.96m ＋ スライド丸シャフト2本 ＋ 同軸油圧シリンダー）
      const foreArmGroup = new THREE.Group();

      const foreOuterSleeve = new THREE.Mesh(
        foreOuterSleeveGeo,
        materials.machineryEnamelMat
      );
      foreOuterSleeve.position.set(0, 0.06 + 0.96 * 0.5, 0);
      foreArmGroup.add(foreOuterSleeve);

      const foreGland = new THREE.Mesh(foreGlandCollarGeo, materials.agedBrassMat);
      foreGland.position.set(0, 0.06 + 0.96, 0);
      foreArmGroup.add(foreGland);

      const foreInnerShafts = [];
      [-0.048, 0.048].forEach(function (tz) {
        const shaft = new THREE.Mesh(innerSlideShaftGeo, materials.brushedSteelMat);
        shaft.position.set(0, 1.15, tz);
        foreArmGroup.add(shaft);
        foreInnerShafts.push(shaft);
      });

      const foreEndCap = new THREE.Mesh(
        createBeveledBeamGeometry(0.135, 0.12, 0.175, 0.022, 0.010, 0.5),
        materials.machineryEnamelMat
      );
      foreArmGroup.add(foreEndCap);

      const foreElbowLug = new THREE.Mesh(rodEyeClevisGeo, materials.agedBrassMat);
      foreElbowLug.position.set(sideSign * 0.108, 0.12, -0.055);
      foreArmGroup.add(foreElbowLug);

      const foreWristLug = new THREE.Mesh(rodEyeClevisGeo, materials.agedBrassMat);
      foreArmGroup.add(foreWristLug);

      const foreHydAssembly = new THREE.Group();
      const foreBarrelMesh = new THREE.Mesh(foreHydBarrelGeo, materials.agedBrassMat);
      foreHydAssembly.add(foreBarrelMesh);
      const foreRodMesh = new THREE.Mesh(hydPistonRodGeo, materials.brushedSteelMat);
      foreRodMesh.position.y = 0.70;
      foreHydAssembly.add(foreRodMesh);
      scene.add(foreHydAssembly);
      enableShadowsRecursively(foreHydAssembly);

      enableShadowsRecursively(foreArmGroup);
      scene.add(foreArmGroup);

      // 5. 手首ギアハウジング＋機械塗装スプレッダギアボックス＋上面パイロットジュエル灯＋平行リンク把持爪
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

      // 中央スプレッダギアボックス（改修B-2-1：machineryEnamelMat で鮮明に視認）
      const gearBox = new THREE.Mesh(
        createBeveledBeamGeometry(0.28, 0.21, 0.24, 0.03, 0.014, 0.6),
        materials.machineryEnamelMat
      );
      gearBox.position.set(0, 0.06, -0.15);
      handGroup.add(gearBox);

      // 改修B-2-2：手首ギアボックス上面 (0, 0.168, -0.14) の真鍮ベゼル付き小型ガラスジュエル灯
      const wristJewelGroup = new THREE.Group();
      wristJewelGroup.position.set(0, 0.166, -0.14);
      const wBezel = new THREE.Mesh(wristJewelBezelGeo, materials.agedBrassMat);
      wristJewelGroup.add(wBezel);
      const wristPilotMat = materials.pilotJewelBaseMat.clone();
      const wLens = new THREE.Mesh(wristJewelLensGeo, wristPilotMat);
      wLens.userData.noShadow = true;
      wristJewelGroup.add(wLens);
      handGroup.add(wristJewelGroup);

      const railSpan = 1.46;
      const twinRailGeo = createCollaredShaftGeometry(0.014, railSpan, 0.024, 0.035, 12);
      twinRailGeo.rotateZ(Math.PI * 0.5);
      [0.035, 0.125].forEach(function (ry) {
        const rail = new THREE.Mesh(twinRailGeo, materials.brushedSteelMat);
        rail.position.set(0, ry, -0.20);
        handGroup.add(rail);
      });

      const leftBoot = new THREE.Mesh(dustBootGeo, materials.rubberBeltMat);
      leftBoot.position.set(-0.32, 0.08, -0.20);
      handGroup.add(leftBoot);

      const rightBoot = new THREE.Mesh(dustBootGeo, materials.rubberBeltMat);
      rightBoot.position.set(0.32, 0.08, -0.20);
      handGroup.add(rightBoot);

      function buildJawSide(isRight) {
        const jSign = isRight ? 1 : -1;
        const jGroup = new THREE.Group();

        const carriage = new THREE.Mesh(
          createBeveledBeamGeometry(0.11, 0.18, 0.13, 0.02, 0.01, 0.5),
          materials.agedBrassMat
        );
        jGroup.add(carriage);

        const frame = new THREE.Mesh(jawFrameGeo, materials.brushedSteelMat);
        frame.scale.x = -jSign;
        frame.position.set(jSign * 0.02, 0.05, -0.14);
        jGroup.add(frame);

        const outerRib = new THREE.Mesh(
          createBeveledBeamGeometry(0.035, 0.24, 0.18, 0.01, 0.006, 0.5),
          materials.machineryEnamelMat
        );
        outerRib.position.set(jSign * 0.058, 0.05, -0.14);
        jGroup.add(outerRib);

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
        upperInnerShafts: upperInnerShafts,
        upperEndCap: upperEndCap,
        upperShoulderLug: upperShoulderLug,
        upperElbowLug: upperElbowLug,
        upperHydAssembly: upperHydAssembly,
        upperRodMesh: upperRodMesh,
        hoseGeo: hoseGeo,
        elbowGroup: elbowGroup,
        foreArmGroup: foreArmGroup,
        foreInnerShafts: foreInnerShafts,
        foreEndCap: foreEndCap,
        foreElbowLug: foreElbowLug,
        foreWristLug: foreWristLug,
        foreHydAssembly: foreHydAssembly,
        foreRodMesh: foreRodMesh,
        handGroup: handGroup,
        wristPilotMat: wristPilotMat,
        leftBoot: leftBoot,
        rightBoot: rightBoot,
        leftJaw: leftJaw,
        rightJaw: rightJaw
      });
    });
  }

  const _upAxis = new THREE.Vector3(0, 1, 0);
  const _limbDir = new THREE.Vector3();
  const _cylDir = new THREE.Vector3();
  const _cylStartW = new THREE.Vector3();
  const _cylEndW = new THREE.Vector3();
  const _hoseStart = new THREE.Vector3();
  const _hoseEnd = new THREE.Vector3();

  /**
   * 固定長アウタースリーブを持つブームを pA -> pB へ向け、先端から内筒丸シャフトをベベル歪みゼロでテレスコピック伸長させる
   */
  function updateTelescopicBoom(group, innerShafts, endCap, outerEndY, pA, pB) {
    const len = Math.max(outerEndY + 0.14, pA.distanceTo(pB));
    group.position.copy(pA);
    _limbDir.subVectors(pB, pA).normalize();
    group.quaternion.setFromUnitVectors(_upAxis, _limbDir);

    // 内筒丸シャフトはアウタースリーブ内部 (outerEndY - 0.35) から先端 (len - 0.05) まで重なってスライド
    const slideStart = Math.max(0.18, outerEndY - 0.35);
    const slideEnd = Math.max(slideStart + 0.12, len - 0.05);
    const shaftLen = slideEnd - slideStart;
    const shaftCenterY = (slideStart + slideEnd) * 0.5;

    for (let i = 0; i < innerShafts.length; i++) {
      innerShafts[i].position.y = shaftCenterY;
      innerShafts[i].scale.set(1, shaftLen, 1);
    }
    endCap.position.y = len - 0.06;
    return len;
  }

  /**
   * 肩／肘クレビスから先端ラグへ向けて真鍮油圧バレル（固定長）を setFromUnitVectors で同軸整列し、内部から切削鋼ピストンロッドをスライド伸長
   */
  function alignCoaxialHydraulicCylinder(hydGroup, rodMesh, barrelFixedLen, worldStart, worldEnd) {
    const span = Math.max(barrelFixedLen + 0.05, worldStart.distanceTo(worldEnd));
    hydGroup.position.copy(worldStart);
    _cylDir.subVectors(worldEnd, worldStart).normalize();
    hydGroup.quaternion.setFromUnitVectors(_upAxis, _cylDir);

    const overlap = 0.12;
    const rodOrigin = barrelFixedLen - overlap;
    const rodLen = Math.max(0.08, span - rodOrigin);
    rodMesh.position.y = rodOrigin;
    rodMesh.scale.set(1, rodLen, 1);
  }

  function updateArmRigVisual(armIdx, armSim) {
    const rig = armRigs[armIdx];
    const sideSign = rig.sideSign;
    const S = rig.shoulder;

    // 改修B-2-2：開始前（!sim.started）のみ視覚オフセットによる油圧アイドリング呼吸＆把持爪準備開閉チェック（sim内部物理座標は一切不変）
    let vx = armSim.pos.x;
    let vy = armSim.pos.y;
    let vz = armSim.pos.z;
    let jawVisualPulse = 0;

    if (!sim.started) {
      vy += 0.14 + 0.038 * Math.sin(sim.time * 2.1 + armIdx * Math.PI);
      vz += -0.18;
      jawVisualPulse = 0.075 * Math.pow(Math.max(0, Math.sin(sim.time * 2.25 + armIdx * 1.57)), 4);
    }

    const H = new THREE.Vector3(vx, vy, vz);

    const mid = S.clone().add(H).multiplyScalar(0.5);
    const dist = S.distanceTo(H);
    const bend = Math.sqrt(Math.max(0.10, 2.65 - Math.min(dist * 0.46, 2.48)));
    const E = mid.add(
      new THREE.Vector3(sideSign * 0.52 * bend, -0.48 * bend, 0.14)
    );

    // 肩タレット旋回角
    rig.shoulderTurret.rotation.y = Math.atan2(E.x - S.x, E.z - S.z) + Math.PI;

    // 1. 上腕テレスコピックブーム（アウタースリーブ終端 y = 0.08 + 1.12 = 1.20m、スケール常に(1,1,1)）
    const lenSE = updateTelescopicBoom(
      rig.upperArmGroup,
      rig.upperInnerShafts,
      rig.upperEndCap,
      1.20,
      S,
      E
    );
    rig.upperElbowLug.position.set(sideSign * 0.092, lenSE - 0.10, 0.055);
    rig.upperArmGroup.updateMatrixWorld(true);
    rig.upperShoulderLug.getWorldPosition(_cylStartW);
    rig.upperElbowLug.getWorldPosition(_cylEndW);
    alignCoaxialHydraulicCylinder(rig.upperHydAssembly, rig.upperRodMesh, 0.92, _cylStartW, _cylEndW);

    // 蛇腹油圧ホースの動的カテナリー更新
    _hoseStart.set(S.x + sideSign * 0.15, S.y - 0.10, S.z - 0.08);
    _hoseEnd.set(E.x + sideSign * 0.12, E.y - 0.04, E.z + 0.02);
    updateCorrugatedHoseGeometry(rig.hoseGeo, _hoseStart, _hoseEnd, sideSign);

    // 肘ギアハウジング向き更新
    rig.elbowGroup.position.copy(E);
    rig.elbowGroup.rotation.y = (E.x - H.x) * 0.25;
    rig.elbowGroup.rotation.z = sideSign * 0.18;

    // 2. 前腕テレスコピックブーム（アウタースリーブ終端 y = 0.06 + 0.96 = 1.02m、スケール常に(1,1,1)）
    const lenEH = updateTelescopicBoom(
      rig.foreArmGroup,
      rig.foreInnerShafts,
      rig.foreEndCap,
      1.02,
      E,
      H
    );
    rig.foreWristLug.position.set(sideSign * 0.082, lenEH - 0.09, -0.045);
    rig.foreArmGroup.updateMatrixWorld(true);
    rig.foreElbowLug.getWorldPosition(_cylStartW);
    rig.foreWristLug.getWorldPosition(_cylEndW);
    alignCoaxialHydraulicCylinder(rig.foreHydAssembly, rig.foreRodMesh, 0.76, _cylStartW, _cylEndW);

    // 3. 手首・平行リンククランプ＆上面パイロットジュエル灯更新
    rig.handGroup.position.copy(H);
    const heldCount = sim.getHeldCount();
    const tiltZ =
      heldCount === 2 && armSim.heldPieceId !== null
        ? Math.sin(armSim.swayPhase) * 0.14
        : (H.x - S.x) * -0.06;
    rig.handGroup.rotation.set(0.14, (S.x - H.x) * 0.09, tiltZ);

    // 手首クランプ状態パイロットジュエル灯：空手待機＝琥珀色(0xffaa33, 0.95)、把持中＝高輝度ウォームホワイト(0xfff0c2, 1.6)、2個過負荷揺れ＝赤橙点滅(0xff4411)
    if (heldCount === 2 && armSim.heldPieceId !== null) {
      rig.wristPilotMat.color.setHex(0xff6633);
      rig.wristPilotMat.emissive.setHex(0xff4411);
      rig.wristPilotMat.emissiveIntensity = 1.35 + 0.85 * Math.sin(sim.time * 11.0 + armIdx);
    } else if (armSim.heldPieceId !== null) {
      rig.wristPilotMat.color.setHex(0xfff4d4);
      rig.wristPilotMat.emissive.setHex(0xfff0c2);
      rig.wristPilotMat.emissiveIntensity = 1.6;
    } else {
      rig.wristPilotMat.color.setHex(0xffb84d);
      rig.wristPilotMat.emissive.setHex(0xffaa33);
      rig.wristPilotMat.emissiveIntensity = 0.95 + jawVisualPulse * 4.5;
    }

    const halfGap = clampVal(armSim.jawGap * 0.5 - jawVisualPulse, 0.20, 1.24);
    rig.leftJaw.position.set(-halfGap, 0.08, -0.19);
    rig.rightJaw.position.set(halfGap, 0.08, -0.19);

    const bootSpan = Math.max(0.08, halfGap - 0.19);
    const bootCenter = 0.14 + bootSpan * 0.5;
    rig.leftBoot.position.x = -bootCenter;
    rig.rightBoot.position.x = bootCenter;
    rig.leftBoot.scale.x = bootSpan / 0.44;
    rig.rightBoot.scale.x = bootSpan / 0.44;

    const pinchAngle = armSim.heldPieceId !== null ? 0.035 : -0.09 + jawVisualPulse * 0.9;
    rig.leftJaw.rotation.z = -pinchAngle;
    rig.rightJaw.rotation.z = pinchAngle;
  }

  // ==================== InstancedMesh小物ディテール＆個体差（Three.js r128 マテリアル分離厳守） ====================

  function buildInstancedDetails() {
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    // 1. 丸頭鍛造リベット（y昇順外向き法線Lathe）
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
    // 左右アーチ開口の鋳鉄額縁リベット列
    [-3.72, 3.72].forEach(function (ax) {
      for (let i = 0; i < 8; i++) {
        const ry = -0.45 + i * 0.40;
        rivetCoords.push({ x: ax - 1.04, y: ry, z: -0.20, rx: 0, ry: 0 });
        rivetCoords.push({ x: ax + 1.04, y: ry, z: -0.20, rx: 0, ry: 0 });
      }
      for (let aStep = 1; aStep < 10; aStep++) {
        const ang = (aStep / 10) * Math.PI;
        rivetCoords.push({
          x: ax + Math.cos(ang) * 1.04,
          y: 2.44 + Math.sin(ang) * 1.04,
          z: -0.20,
          rx: 0,
          ry: 0
        });
      }
    });
    for (let i = 0; i < 36; i++) {
      const bx = -4.9 + (i / 35) * 9.8;
      rivetCoords.push({ x: bx, y: 5.78, z: 1.78, rx: 0, ry: 0 });
      rivetCoords.push({ x: bx, y: 5.34, z: 1.78, rx: 0, ry: 0 });
    }
    [-1.82, -0.68, 0.68, 1.82].forEach(function (fx) {
      [-0.18, 0.0, 0.18].forEach(function (fy) {
        rivetCoords.push({ x: fx, y: 5.54 + fy, z: 1.44, rx: 0, ry: 0 });
      });
    });
    for (let i = 0; i < 18; i++) {
      const px = -2.25 + (i / 17) * 4.50;
      rivetCoords.push({ x: px, y: -1.14, z: 0.38, rx: 0, ry: 0 });
    }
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

      const lum = 0.88 + detHash(idx, 719) * 0.24;
      const warm = 0.95 + detHash(idx, 727) * 0.10;
      tint.setRGB(lum * warm, lum, lum * (2.0 - warm));
      rivetInst.setColorAt(idx, tint);
    });
    rivetInst.instanceMatrix.needsUpdate = true;
    if (rivetInst.instanceColor) rivetInst.instanceColor.needsUpdate = true;
    scene.add(rivetInst);

    // 2. 六角ボルト頭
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

    // 3. コンベア下部アイドラローラー（32本）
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

    // 4. 鋳鉄放熱フィン群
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

  function updateTaskHoodLamp(lampRig, targetLightIntensity, targetBulbEmissive, dt) {
    if (!lampRig) return;
    const rate = Math.min(1, dt * 6.0);
    lampRig.light.intensity += (targetLightIntensity - lampRig.light.intensity) * rate;
    lampRig.bulbMat.emissiveIntensity += (targetBulbEmissive - lampRig.bulbMat.emissiveIntensity) * rate;
  }

  function syncSimulationToScene(dt) {
    const activeIds = new Set();

    // 受け皿・コンベアの動的接地影トラッキング用マップ
    const trayBestPiece = { chute_center: null, chute_left: null, chute_right: null };
    const beltBestPiece = { belt_left: null, belt_right: null };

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

      // 改修B-3-2：開始前の不自然なシアン自己発光ハック（0x1f3e3a）を完全削除し、中央シュート灯の実光線と実影で自然に照射
      if (p.mode === 'BOARD_UNSTABLE') {
        const pulse = 0.24 + 0.16 * Math.sin(sim.time * 9.0 + p.id);
        entry.mat.emissive.setHex(0x883008);
        entry.mat.emissiveIntensity = p.braced ? 0.14 : pulse;
      } else if (p.mode === 'HELD') {
        entry.mat.emissive.setHex(0x261e12);
        entry.mat.emissiveIntensity = 0.14;
      } else {
        entry.mat.emissive.setHex(0x000000);
        entry.mat.emissiveIntensity = 0.0;
      }

      // 受け皿・コンベア上の接地シャドウ対象ピース収集
      if (
        (p.mode === 'TRAY_REST' || p.mode === 'CHUTE_FALL') &&
        p.sourceId &&
        trayBestPiece.hasOwnProperty(p.sourceId)
      ) {
        const prev = trayBestPiece[p.sourceId];
        if (!prev || p.pos.y < prev.pos.y) {
          trayBestPiece[p.sourceId] = p;
        }
      } else if (
        p.mode === 'BELT_CARRY' &&
        p.sourceId &&
        beltBestPiece.hasOwnProperty(p.sourceId)
      ) {
        const prevB = beltBestPiece[p.sourceId];
        if (!prevB || Math.abs(p.pos.x) < Math.abs(prevB.pos.x)) {
          beltBestPiece[p.sourceId] = p;
        }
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

    // 受け皿バネ変位＆改修B-3-3 動的乗算接地AOシャドウ更新
    Object.keys(trayRigs).forEach(function (cid) {
      const tr = trayRigs[cid];
      const defl = sim.trays[cid].deflection;
      const trayWorldY = tr.baseY + defl;
      tr.group.position.y = trayWorldY;
      const springScaleY = clampVal((0.42 + defl) / 0.42, 0.35, 1.32);
      tr.spring.scale.set(1, springScaleY, 1);

      const tp = trayBestPiece[cid];
      if (tp) {
        const restCenterY = trayWorldY + 0.088 + tp.height * CELL * 0.5;
        const hGap = Math.max(0, tp.pos.y - restCenterY);
        const shadowOp = clampVal(0.92 * Math.exp(-hGap * 2.8), 0, 0.92);
        if (shadowOp > 0.03) {
          tr.contactShadow.visible = true;
          tr.contactShadow.position.x = clampVal(tp.pos.x - tr.trayX, -0.35, 0.35);
          tr.contactShadow.scale.set(tp.width * CELL * 0.96, 1.0, 1.0);
          tr.contactShadowMat.opacity = shadowOp;
        } else {
          tr.contactShadow.visible = false;
        }
      } else {
        tr.contactShadow.visible = false;
      }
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

    // コンベアベルト位相＆動的乗算接地AOシャドウ更新
    ['belt_left', 'belt_right'].forEach(function (bid) {
      const rig = beltRigs[bid];
      const bSim = sim.belts[bid];
      rig.beltMat.map.offset.x = -bSim.phase * rig.dir * 0.35;
      rig.damper.position.z = 0.30 - bSim.damperStroke * 0.22;

      const bp = beltBestPiece[bid];
      if (bp) {
        const restCenterY = rig.beltY + bp.height * CELL * 0.5;
        const hGap = Math.max(0, bp.pos.y - restCenterY);
        const shadowOp = clampVal(0.92 * Math.exp(-hGap * 2.8), 0, 0.92);
        rig.contactShadow.visible = shadowOp > 0.03;
        rig.contactShadow.position.x = bp.pos.x - rig.cx;
        rig.contactShadow.scale.set(bp.width * CELL * 0.96, 1.0, 1.0);
        rig.contactShadowMat.opacity = shadowOp;
      } else {
        rig.contactShadow.visible = false;
      }
    });

    // 改修B-1-3：段階連動の稼働供給口タスクランプ5基（開始画面および第1段階は中央シュート灯のみ点灯）
    const isStage1 = sim.stage === 1;
    const isStage2Plus = sim.stage >= 2;
    const isStage3Plus = sim.stage >= 3;
    updateTaskHoodLamp(
      supplyTaskLamps.chute_center,
      isStage1 ? 1.35 : 0.25,
      isStage1 ? 2.5 : 0.35,
      dt
    );
    updateTaskHoodLamp(
      supplyTaskLamps.chute_left,
      isStage2Plus ? 1.15 : 0.0,
      isStage2Plus ? 2.2 : 0.06,
      dt
    );
    updateTaskHoodLamp(
      supplyTaskLamps.chute_right,
      isStage2Plus ? 1.15 : 0.0,
      isStage2Plus ? 2.2 : 0.06,
      dt
    );
    updateTaskHoodLamp(
      supplyTaskLamps.belt_left,
      isStage3Plus ? 1.10 : 0.0,
      isStage3Plus ? 2.1 : 0.06,
      dt
    );
    updateTaskHoodLamp(
      supplyTaskLamps.belt_right,
      isStage3Plus ? 1.10 : 0.0,
      isStage3Plus ? 2.1 : 0.06,
      dt
    );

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

    exhaustFans.forEach(function (rotor) {
      rotor.rotation.z += dt * 1.2;
    });

    // 改修B-2-3：5列スロットの背面ガイドバー＆上部インジケータジュエル灯連動（開始前の誘導パイロット波＋ドラッグ列の強烈フィードバック）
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
      let targetBarIntensity;
      let targetJewelIntensity;

      if (!sim.started) {
        // 中央列(c=2)から左右列へ穏やかに光が波及する待機パイロット波
        const wave = Math.max(0, Math.sin(sim.time * 2.6 - Math.abs(c - 2) * 0.7));
        targetJewelIntensity = 0.22 + 0.35 * wave;
        targetBarIntensity = 0.08 + 0.14 * wave;
      } else if (inSpan) {
        targetJewelIntensity = 1.45;
        targetBarIntensity = 1.45;
      } else if (activeHeld) {
        targetJewelIntensity = 0.38;
        targetBarIntensity = 0.26;
      } else {
        targetJewelIntensity = 0.14;
        targetBarIntensity = 0.05;
      }

      const blend = Math.min(1, dt * 12.0);
      columnGuideLights[c].emissiveIntensity +=
        (targetBarIntensity - columnGuideLights[c].emissiveIntensity) * blend;
      if (columnJewelMaterials[c]) {
        columnJewelMaterials[c].emissiveIntensity +=
          (targetJewelIntensity - columnJewelMaterials[c].emissiveIntensity) * blend;
      }
    }

    // 導入ガイドローラーの微回転
    for (let gi = 0; gi < guideRollerMeshes.length; gi++) {
      guideRollerMeshes[gi].rotation.z = Math.sin(sim.time * 1.4 + gi) * 0.25;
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
      sp.rod.position.y = -0.52 + stroke * 0.16;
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
    const cellShape = createRoundedRectShape(CELL * 0.92, 0.115, 0.022);
    const baseSlabGeo = new THREE.ExtrudeGeometry(cellShape, {
      depth: 0.52,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2
    });
    baseSlabGeo.center();

    for (let c = 0; c < COLS; c++) {
      const cellInfo = layerRecord.cells[c];
      const mat =
        materials.resinByColor[cellInfo.colorKey] || materials.resinIvoryMat;
      const cellGeo = baseSlabGeo.clone();
      applyBoxProjectedUVs(cellGeo, CELL * 0.86, CELL * 0.86, c * 0.27 + 0.5, 0.5);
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
 * 【3D全面刷新仕様（c141 v3）：PBRマテリアル＆プロシージャルIBL・4層空間対応表】
 * - PMREM環境照明：createWorkshopEnvTexture(512×256) -> scene.environment（上部3灯＋手前作業ブリッジ暖色リフレクタ2灯）
 * - 単色ベタ塗りゼロ／全主要表面を3×3 Sobel法線(normalMap)・AO(aoMap)・ラフネス(roughnessMap)・アルベド(map)で構成
 * - 隔壁左右の鋳鉄アーチ大開口(幅1.92m×高3.95m)により「手前作業台 → 中央機構群 → アーチ奥渡り廊下・クレーン・蒸気管 → 最遠景工場街」の4層空間を解放
 * ----------------------------------------------------------------------------
 * マテリアル名            | Three.js種別         | 解像度    | 使用マップ＆光学特性
 * ------------------------|----------------------|-----------|-------------------------------------------------------
 * ironFloorMat            | MeshStandardMaterial | 1024×1024 | map, normalMap, roughnessMap, aoMap (摩耗ラグ0.27/油0.14/煤0.88)
 * brickWallMat/ShadedMat  | MeshStandardMaterial | 1024×1024 | map, normalMap, roughnessMap, aoMap + 頂点カラー非対称陰影 (煙突UV正規化済)
 * concreteDadoMat         | MeshStandardMaterial | 512×512   | map, normalMap, roughnessMap, aoMap (腰壁・ドレンピット底)
 * darkCastIronMat         | MeshStandardMaterial | 512×512   | map, normalMap, roughnessMap, aoMap (明度補正 RGB50..65 + 摩耗凸部+36/凹部-24)
 * machineryEnamelMat      | MeshStandardMaterial | 512×512   | map, normalMap, roughnessMap, aoMap (可動機構専用ハンマートーン焼付塗装＋地金チッピング露出)
 * brushedSteelMat         | MeshStandardMaterial | 512×512   | map, normalMap, roughnessMap, aoMap (周波数192異方性ヘアライン切削鋼・テレスコピック内筒)
 * agedBrassMat            | MeshStandardMaterial | 512×512   | map, normalMap, roughnessMap, aoMap (鍛造槌目＋緑青酸化パティナ・チャックフランジ)
 * oakWoodMat              | MeshStandardMaterial | 1024×1024 | map, normalMap, roughnessMap, aoMap (非対称3枚剥ぎ長尺オーク・連続補間導管・虎斑・手擦れ艶)
 * rubberBeltMat           | MeshStandardMaterial | 512×512   | map, normalMap, roughnessMap, aoMap (経糸緯糸布目＋V字シェブロン＋白擦過痕)
 * resinByColor (5色)      | MeshStandardMaterial | 512×512×5 | 施釉耐火セラミック＋焼き嵌め鋳鉄ベゼル縁＋角型チャック溝 (3D Box投影＋4×4非対称UVプール)
 * temperedGlassMat        | MeshPhysicalMaterial | 512×512   | 専用createIndustrialGlassTextures (縁汚れ・微細傷・結露ビネット, clearcoat:1.0)
 * beaconLensMat/JewelMat  | MeshPhysicalMaterial | 512×512   | 専用createFresnelBeaconTextures (縦リブ＆フレネル段差法線, 5列誘導・手首状態ジュエル灯)
 * frostedBacklightMat     | MeshPhysicalMaterial | 1024×1024 | 非周期フルボード網入り曇りガラス(repeat 1×1)＋表舞台フットライト琥珀白/シアン2色emissiveMap
 * coolantWaterMat         | MeshPhysicalMaterial | 512×512   | map, normalMap, roughnessMap, clearcoat:0.95 (粘性切削油・干渉油膜)
 * rect/contactShadowMat   | MeshBasicMaterial    | 256×256   | MultiplyBlending (premultipliedAlpha, fog:false, toneMapped:false) 固定＆受け皿動的接地AO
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
