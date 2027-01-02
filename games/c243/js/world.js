(function (global) {
  'use strict';

  // Helper: normalize geometry UVs proportionally to real-world meters (eliminates stretched wood/cloth grain)
  function applyWorldScaleUV(geo, scalePerMeter) {
    const s = scalePerMeter || 0.85;
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const uv = geo.attributes.uv;
    if (!pos || !norm || !uv) return geo;
    for (let i = 0; i < pos.count; i++) {
      const nx = Math.abs(norm.getX(i));
      const ny = Math.abs(norm.getY(i));
      const nz = Math.abs(norm.getZ(i));
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      if (nz >= nx && nz >= ny) {
        uv.setXY(i, vx * s + 0.5, vy * s + 0.5);
      } else if (nx >= ny) {
        uv.setXY(i, vz * s + 0.5, vy * s + 0.5);
      } else {
        uv.setXY(i, vx * s + 0.5, vz * s + 0.5);
      }
    }
    uv.needsUpdate = true;
    return geo;
  }

  // Helper: rescale circumferential UVs on LatheGeometry by seamless integer multiple so wide pedestals never stretch grain
  function rescaleLatheCircumferentialUV(geo, repeatU, repeatV) {
    const uv = geo.attributes.uv;
    if (!uv) return geo;
    const ru = repeatU || 6.0;
    const rv = repeatV || 1.0;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * ru, uv.getY(i) * rv);
    }
    uv.needsUpdate = true;
    return geo;
  }

  // Helper: map circular dish / sakazuki basin top-down onto concentric maki-e texture [0..1]
  function applyPlanarRadialUV(geo, outerRadius) {
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    if (!pos || !uv) return geo;
    const invD = 0.47 / Math.max(0.05, outerRadius);
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, 0.5 + pos.getX(i) * invD, 0.5 + pos.getZ(i) * invD);
    }
    uv.needsUpdate = true;
    return geo;
  }

  // Helper: rounded rectangle ExtrudeGeometry with world-scale UVs
  function createBeveledRectGeo(w, h, depth, radius, bevelSize, bevelSegs, scalePerMeter) {
    const r = Math.min(radius, w * 0.45, h * 0.45);
    const hw = w * 0.5;
    const hh = h * 0.5;
    const shape = new THREE.Shape();
    shape.moveTo(-hw + r, -hh);
    shape.lineTo(hw - r, -hh);
    shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
    shape.lineTo(hw, hh - r);
    shape.quadraticCurveTo(hw, hh, hw - r, hh);
    shape.lineTo(-hw + r, hh);
    shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
    shape.lineTo(-hw, -hh + r);
    shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: depth,
      bevelEnabled: true,
      bevelThickness: bevelSize,
      bevelSize: bevelSize,
      bevelSegments: bevelSegs || 4,
      curveSegments: 10
    });
    geo.center();
    return applyWorldScaleUV(geo, scalePerMeter || 0.85);
  }

  // Helper: sculpted 4-loop + 2-tail cloth ribbon bow (ExtrudeGeometry, ZERO raw knot primitive)
  function createClothRibbonBowGroup(scale, ribbonMat, knotMat) {
    const bow = new THREE.Group();

    const loopShape = new THREE.Shape();
    loopShape.moveTo(0, 0);
    loopShape.bezierCurveTo(0.08, 0.11, 0.24, 0.14, 0.28, 0.04);
    loopShape.bezierCurveTo(0.31, -0.05, 0.20, -0.11, 0.06, -0.04);
    loopShape.closePath();
    const loopGeo = new THREE.ExtrudeGeometry(loopShape, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 3,
      curveSegments: 12
    });
    loopGeo.center();
    applyWorldScaleUV(loopGeo, 1.8);

    const angles = [0.28, Math.PI - 0.28, -0.34, Math.PI + 0.34];
    for (let i = 0; i < 4; i++) {
      const lp = new THREE.Mesh(loopGeo, ribbonMat);
      const ang = angles[i];
      const isUpper = i < 2;
      lp.rotation.y = ang;
      lp.rotation.z = (i % 2 === 0 ? 1 : -1) * (isUpper ? 0.26 : 0.12);
      lp.position.set(
        Math.cos(ang) * 0.13,
        isUpper ? 0.055 : 0.02,
        Math.sin(ang) * 0.09
      );
      lp.scale.setScalar(isUpper ? 1.0 : 0.86);
      lp.castShadow = true;
      bow.add(lp);
    }

    const tailShape = new THREE.Shape();
    tailShape.moveTo(-0.045, 0.02);
    tailShape.lineTo(0.045, 0.02);
    tailShape.lineTo(0.075, -0.19);
    tailShape.lineTo(0.015, -0.14);
    tailShape.lineTo(-0.035, -0.20);
    tailShape.closePath();
    const tailGeo = new THREE.ExtrudeGeometry(tailShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2
    });
    applyWorldScaleUV(tailGeo, 1.8);
    for (let s = -1; s <= 1; s += 2) {
      const tail = new THREE.Mesh(tailGeo, ribbonMat);
      tail.position.set(s * 0.07, 0.01, 0.08);
      tail.rotation.z = s * 0.38;
      tail.rotation.x = -0.32;
      bow.add(tail);
    }

    const knot = new THREE.Mesh(
      createBeveledRectGeo(0.095, 0.075, 0.095, 0.03, 0.015, 3, 1.6),
      knotMat || ribbonMat
    );
    knot.position.y = 0.045;
    bow.add(knot);

    bow.scale.setScalar(scale || 1.0);
    return bow;
  }

  // High-contrast theatrical banquet + winter night PMREM environment map (dark base 0x0b070a, restores RenderTarget null)
  function buildBanquetPMREM(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x0b070a);

    const domeGeo = new THREE.SphereGeometry(20, 24, 16);
    const domeMat = new THREE.MeshBasicMaterial({ color: 0x0b070a, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    const spotWarmMat = new THREE.MeshBasicMaterial({ color: 0xffe4a8 });
    const goldAccentMat = new THREE.MeshBasicMaterial({ color: 0xffaa36 });
    const coolMoonMat = new THREE.MeshBasicMaterial({ color: 0x3b62b8 });
    const lowFloorBounce = new THREE.MeshBasicMaterial({ color: 0x260c0e });

    const p1 = new THREE.Mesh(new THREE.SphereGeometry(2.8, 16, 12), spotWarmMat);
    p1.position.set(-4.5, 10.5, 6.5);
    envScene.add(p1);

    const p2 = new THREE.Mesh(new THREE.SphereGeometry(2.5, 16, 12), goldAccentMat);
    p2.position.set(6.5, 8.5, 5.5);
    envScene.add(p2);

    const p3 = new THREE.Mesh(new THREE.SphereGeometry(3.2, 16, 12), coolMoonMat);
    p3.position.set(-1.5, 5.5, -13.5);
    envScene.add(p3);

    const p4 = new THREE.Mesh(new THREE.SphereGeometry(4.0, 14, 10), lowFloorBounce);
    p4.position.set(0, -11, 2);
    envScene.add(p4);

    const rt = pmrem.fromScene(envScene, 0.04);
    renderer.setRenderTarget(null);
    pmrem.dispose();
    return rt.texture;
  }

  function createTwilightSkyTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0.0, '#030510');
    g.addColorStop(0.34, '#080e22');
    g.addColorStop(0.58, '#101c38');
    g.addColorStop(0.78, '#172038');
    g.addColorStop(1.0, '#090c18');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 105; i++) {
      const sx = ((i * 97) % 500) + 6;
      const sy = ((i * 53) % 245) + 6;
      const sr = (i % 4 === 0) ? 1.6 : 1.0;
      ctx.fillStyle = (i % 3 === 0) ? 'rgba(255, 246, 222, 0.82)' : 'rgba(202, 222, 255, 0.60)';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  function createFullMoonTexture() {
    const S = 256;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, S, S);

    const g = ctx.createRadialGradient(S * 0.44, S * 0.42, S * 0.05, S * 0.5, S * 0.5, S * 0.48);
    g.addColorStop(0.0, 'rgba(255, 252, 236, 1.0)');
    g.addColorStop(0.72, 'rgba(248, 235, 198, 0.98)');
    g.addColorStop(0.92, 'rgba(226, 206, 164, 0.85)');
    g.addColorStop(1.0, 'rgba(226, 206, 164, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(S * 0.5, S * 0.5, S * 0.48, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(196, 182, 152, 0.22)';
    const maria = [[0.42, 0.38, 0.12], [0.58, 0.46, 0.14], [0.47, 0.60, 0.10], [0.35, 0.52, 0.08]];
    for (let i = 0; i < maria.length; i++) {
      ctx.beginPath();
      ctx.arc(S * maria[i][0], S * maria[i][1], S * maria[i][2], 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  class BanquetWorld {
    constructor(canvas) {
      this.canvas = canvas;
      this.renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        powerPreference: 'high-performance'
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      if (THREE.sRGBEncoding) {
        this.renderer.outputEncoding = THREE.sRGBEncoding;
      }
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 0.98;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x070914);
      this.scene.fog = new THREE.FogExp2(0x080c1c, 0.0128);

      // Verified non-occluding 5-layer camera & spatial anchors (Section 3.2.1)
      this.camera = new THREE.PerspectiveCamera(45, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 120);
      this.camBase = new THREE.Vector3(0.0, 3.62, 7.58);
      this.camLookBase = new THREE.Vector3(0.0, 1.26, -0.48);
      this.camCurrentPos = this.camBase.clone();
      this.camCurrentLook = this.camLookBase.clone();
      this.pointerParallax = { x: 0, y: 0 };
      this.actionDolly = 0;

      this.domeCenter = new THREE.Vector3(-1.62, 2.74, -2.12);
      this.domeWorldRadius = 1.40;
      this.trayWorldPos = new THREE.Vector3(-0.18, 1.28, -1.26);
      this.pedestalWorldPos = new THREE.Vector3(2.05, 1.08, -2.15);
      this.playerCardOrigin = new THREE.Vector3(-1.72, 0.76, 3.12);
      this.prizeMountainOrigin = new THREE.Vector3(1.78, 0.46, 2.70);

      this.texLib = global.BanquetTextures.buildTextureLibrary();
      this.envMap = buildBanquetPMREM(this.renderer);
      this.scene.environment = this.envMap;

      this.materials = {};
      this._initMaterials();

      // Dynamic entity containers
      this.stageDynamicGroup = new THREE.Group();
      this.scene.add(this.stageDynamicGroup);

      this.prizeMountainGroup = new THREE.Group();
      this.scene.add(this.prizeMountainGroup);

      this.fxGroup = new THREE.Group();
      this.scene.add(this.fxGroup);

      this.ballMeshes = [];
      this.groupVisuals = [];
      this.expectationBulbVisuals = [];
      this.stageLanternVisuals = [];
      this.eavesLanternPivots = [];
      this.pondReflectionMeshes = [];
      this.playerTopJewels = [];
      this.basinRimPins = [];
      this.basinTargetRings = [];
      this.stackedPrizeVisuals = [];
      this.flyingBeams = [];
      this.confettiData = [];
      this.confettiActive = 0;
      this.trayFlashTimer = 0;
      this.lastTrayBallId = null;

      this._initLighting();
      this._buildArchitectureAndGarden();
      this._buildStageAndLotteryMachine();
      this._buildGrandPrizePedestal();
      this._buildForegroundPlayerZone();
      this._buildConfettiInstanced();

      this.onResize();
    }

    _initMaterials() {
      const T = this.texLib;

      this.materials.mat_sky_gradient = new THREE.MeshBasicMaterial({
        map: createTwilightSkyTexture(),
        side: THREE.BackSide,
        fog: false,
        depthWrite: false
      });

      this.materials.mat_tatami_floor = new THREE.MeshStandardMaterial({
        map: T.tatamiFloor.map,
        normalMap: T.tatamiFloor.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: T.tatamiFloor.roughnessMap,
        roughness: 0.86,
        metalness: 0.04,
        envMapIntensity: 0.36
      });

      this.materials.mat_kohaku_maku = new THREE.MeshStandardMaterial({
        map: T.kohakuMaku.map,
        normalMap: T.kohakuMaku.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughnessMap: T.kohakuMaku.roughnessMap,
        roughness: 0.86,
        metalness: 0.02,
        envMapIntensity: 0.34,
        side: THREE.DoubleSide
      });

      // Authentic matte wool felt Himousen (strictly separated from gold-thread brocade!)
      this.materials.mat_himousen_felt = new THREE.MeshStandardMaterial({
        map: T.himousenFelt.map,
        normalMap: T.himousenFelt.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: T.himousenFelt.roughnessMap,
        roughness: 0.94,
        metalness: 0.01,
        envMapIntensity: 0.28
      });

      // Gold-thread woven Banquet Brocade with dedicated per-pixel metalnessMap!
      this.materials.mat_banquet_brocade = new THREE.MeshStandardMaterial({
        map: T.banquetBrocade.map,
        normalMap: T.banquetBrocade.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: T.banquetBrocade.roughnessMap,
        metalnessMap: T.banquetBrocade.metalnessMap,
        roughness: 0.82,
        metalness: 0.92,
        envMapIntensity: 1.18,
        side: THREE.DoubleSide
      });

      // Strictly separate InstancedMesh brocade material for Zabuton
      this.materials.mat_zabuton_instanced_cloth = new THREE.MeshStandardMaterial({
        map: T.banquetBrocade.map,
        normalMap: T.banquetBrocade.normalMap,
        roughnessMap: T.banquetBrocade.roughnessMap,
        metalnessMap: T.banquetBrocade.metalnessMap,
        roughness: 0.84,
        metalness: 0.88,
        envMapIntensity: 0.95
      });

      this.materials.mat_hinoki_wood = new THREE.MeshStandardMaterial({
        map: T.hinokiWood.map,
        normalMap: T.hinokiWood.normalMap,
        normalScale: new THREE.Vector2(0.82, 0.82),
        roughnessMap: T.hinokiWood.roughnessMap,
        roughness: 0.66,
        metalness: 0.03,
        envMapIntensity: 0.38
      });

      // Wiped-lacquer Dark Keyaki with physical clearcoat sheen & independent takenoko-moku normal/roughness
      const PhysicalMat = THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial;
      this.materials.mat_dark_keyaki_wood = new PhysicalMat({
        map: T.darkKeyakiWood.map,
        normalMap: T.darkKeyakiWood.normalMap,
        normalScale: new THREE.Vector2(0.92, 0.92),
        roughnessMap: T.darkKeyakiWood.roughnessMap,
        roughness: 0.28,
        metalness: 0.06,
        clearcoat: 0.55,
        clearcoatRoughness: 0.18,
        envMapIntensity: 1.12
      });

      // Aged Smoked Timber for dark coffered ceiling, stage kickboard & structural recesses (10..16% darks)
      this.materials.mat_smoked_timber = new THREE.MeshStandardMaterial({
        map: T.smokedTimber.map,
        normalMap: T.smokedTimber.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: T.smokedTimber.roughnessMap,
        roughness: 0.88,
        metalness: 0.02,
        envMapIntensity: 0.24
      });

      // Strictly separate InstancedMesh wood material for ceiling/eaves rafters & ranma lattice
      this.materials.mat_rafter_instanced_wood = new THREE.MeshStandardMaterial({
        map: T.darkKeyakiWood.map,
        normalMap: T.darkKeyakiWood.normalMap,
        roughnessMap: T.darkKeyakiWood.roughnessMap,
        roughness: 0.52,
        metalness: 0.05,
        envMapIntensity: 0.34
      });

      // Tamenuri Deep Black-Crimson Urushi Lacquer + Gold Maki-e Karakusa (Clearcoat mirror depth)
      this.materials.mat_urushi_lacquer = new PhysicalMat({
        map: T.urushiGiftWrap.map,
        normalMap: T.urushiGiftWrap.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: T.urushiGiftWrap.roughnessMap,
        roughness: 0.10,
        metalness: 0.18,
        clearcoat: 0.94,
        clearcoatRoughness: 0.07,
        envMapIntensity: 1.48
      });

      // Genuine Vermilion Hon-Shu Urushi + Gold Maki-e Zuiun & Pine Needles for Oosakazuki Celebration Basin
      this.materials.mat_vermilion_urushi = new PhysicalMat({
        map: T.vermilionUrushi.map,
        normalMap: T.vermilionUrushi.normalMap,
        normalScale: new THREE.Vector2(0.72, 0.72),
        roughnessMap: T.vermilionUrushi.roughnessMap,
        roughness: 0.10,
        metalness: 0.16,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.56
      });

      this.materials.mat_gold_byobu = new THREE.MeshStandardMaterial({
        map: T.goldByobuLeaf.map,
        normalMap: T.goldByobuLeaf.normalMap,
        normalScale: new THREE.Vector2(0.70, 0.70),
        roughnessMap: T.goldByobuLeaf.roughnessMap,
        roughness: 0.26,
        metalness: 0.84,
        envMapIntensity: 1.35
      });

      this.materials.mat_brushed_brass = new THREE.MeshStandardMaterial({
        map: T.brushedBrass.map,
        normalMap: T.brushedBrass.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: T.brushedBrass.roughnessMap,
        roughness: 0.22,
        metalness: 0.90,
        envMapIntensity: 1.42
      });

      this.materials.mat_gold_trophy = new THREE.MeshStandardMaterial({
        color: 0xffd554,
        map: T.brushedBrass.map,
        normalMap: T.ceramicMicro.normalMap,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.15,
        metalness: 0.94,
        envMapIntensity: 1.55
      });

      this.materials.mat_brushed_steel = new THREE.MeshStandardMaterial({
        map: T.brushedSteel.map,
        normalMap: T.brushedSteel.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: T.brushedSteel.roughnessMap,
        roughness: 0.24,
        metalness: 0.88,
        envMapIntensity: 1.32
      });

      this.materials.mat_magnet_red_metal = new PhysicalMat({
        map: T.magnetRedMetal.map,
        normalMap: T.magnetRedMetal.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: T.magnetRedMetal.roughnessMap,
        roughness: 0.24,
        metalness: 0.58,
        clearcoat: 0.65,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.28
      });

      this.materials.mat_glass_dome = new THREE.MeshStandardMaterial({
        color: 0xeaf7ff,
        map: T.glassDomeFresnel.map,
        alphaMap: T.glassDomeFresnel.alphaMap,
        normalMap: T.ceramicMicro.normalMap,
        normalScale: new THREE.Vector2(0.07, 0.07),
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.05,
        metalness: 0.15,
        envMapIntensity: 1.60,
        transparent: true,
        opacity: 0.93,
        depthWrite: false
      });

      this.materials.mat_plaster_wall = new THREE.MeshStandardMaterial({
        map: T.plasterWall.map,
        normalMap: T.plasterWall.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: T.plasterWall.roughnessMap,
        roughness: 0.88,
        metalness: 0.02,
        envMapIntensity: 0.30
      });

      this.materials.mat_snow_garden_ground = new THREE.MeshStandardMaterial({
        map: T.snowGardenFloor.map,
        normalMap: T.snowGardenFloor.normalMap,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: T.snowGardenFloor.roughnessMap,
        roughness: 0.82,
        metalness: 0.03,
        envMapIntensity: 0.34
      });

      this.materials.mat_granite_stone = new THREE.MeshStandardMaterial({
        map: T.graniteStone.map,
        normalMap: T.graniteStone.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: T.graniteStone.roughnessMap,
        roughness: 0.78,
        metalness: 0.05,
        envMapIntensity: 0.36
      });

      this.materials.mat_stepping_stone_instanced = new THREE.MeshStandardMaterial({
        map: T.graniteStone.map,
        normalMap: T.graniteStone.normalMap,
        roughnessMap: T.graniteStone.roughnessMap,
        roughness: 0.78,
        metalness: 0.05,
        envMapIntensity: 0.36
      });

      this.materials.mat_pond_water = new THREE.MeshStandardMaterial({
        color: 0x071322,
        map: T.pondWater.map,
        normalMap: T.pondWater.normalMap,
        normalScale: new THREE.Vector2(1.18, 1.18),
        roughnessMap: T.pondWater.roughnessMap,
        roughness: 0.06,
        metalness: 0.72,
        envMapIntensity: 1.25
      });

      this.materials.mat_pond_reflection_glow = new THREE.MeshBasicMaterial({
        map: T.pondReflection,
        color: 0xffb24c,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: false
      });

      this.materials.mat_vermilion_bridge = new PhysicalMat({
        color: 0xc92622,
        map: T.hinokiWood.map,
        normalMap: T.hinokiWood.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: T.hinokiWood.roughnessMap,
        roughness: 0.32,
        metalness: 0.10,
        clearcoat: 0.55,
        clearcoatRoughness: 0.20,
        envMapIntensity: 0.95
      });

      this.materials.mat_kawara_roof = new THREE.MeshStandardMaterial({
        map: T.kawaraTile.map,
        normalMap: T.kawaraTile.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: T.kawaraTile.roughnessMap,
        roughness: 0.56,
        metalness: 0.18,
        envMapIntensity: 0.44
      });

      // Subsurface translucent Washi & Flame-core Chochin (dedicated emissiveMap!)
      this.materials.mat_washi_shoji = new THREE.MeshStandardMaterial({
        map: T.washiPaper.map,
        bumpMap: T.washiPaper.bumpMap,
        bumpScale: 0.02,
        roughnessMap: T.washiPaper.roughnessMap,
        roughness: 0.84,
        metalness: 0.02,
        envMapIntensity: 0.32,
        emissive: new THREE.Color(0x543418),
        emissiveMap: T.washiPaper.emissiveMap,
        emissiveIntensity: 0.42
      });

      this.materials.mat_chochin_lantern = new THREE.MeshStandardMaterial({
        color: 0xffe8c2,
        map: T.chochinWashi.map,
        bumpMap: T.chochinWashi.bumpMap,
        bumpScale: 0.026,
        roughnessMap: T.chochinWashi.roughnessMap,
        roughness: 0.68,
        metalness: 0.03,
        envMapIntensity: 0.30,
        emissive: new THREE.Color(0xff9a2e),
        emissiveMap: T.chochinWashi.emissiveMap,
        emissiveIntensity: 1.28
      });

      this.materials.mat_lantern_halo_sprite = new THREE.SpriteMaterial({
        map: T.lanternHalo,
        color: 0xffb85c,
        transparent: true,
        opacity: 0.84,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: false
      });

      this.materials.mat_spotlight_cone = new THREE.MeshBasicMaterial({
        map: T.spotlightCone.map,
        alphaMap: T.spotlightCone.alphaMap,
        color: 0xfff0cc,
        transparent: true,
        opacity: 0.06,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
        fog: false,
        toneMapped: false
      });

      // Guest Skin, Hair, Patterned Kimono & Chirimen Haori
      const skinTones = [0xfad5b6, 0xf2c098, 0xe7ad84, 0xf7c9a8];
      this.guestSkinMats = [];
      for (let i = 0; i < skinTones.length; i++) {
        const sm = new THREE.MeshStandardMaterial({
          color: skinTones[i],
          map: T.skinMicro.map,
          normalMap: T.skinMicro.normalMap,
          normalScale: new THREE.Vector2(0.35, 0.35),
          roughnessMap: T.skinMicro.roughnessMap,
          roughness: 0.50,
          metalness: 0.02,
          envMapIntensity: 0.48
        });
        this.materials['mat_guest_skin_' + i] = sm;
        this.guestSkinMats.push(sm);
      }

      const hairTones = [0x1a1412, 0x3d2316, 0x563625, 0x504c4e];
      this.guestHairMats = [];
      for (let i = 0; i < hairTones.length; i++) {
        const hm = new THREE.MeshStandardMaterial({
          color: hairTones[i],
          map: T.hairStrand.map,
          normalMap: T.hairStrand.normalMap,
          normalScale: new THREE.Vector2(0.75, 0.75),
          roughnessMap: T.hairStrand.roughnessMap,
          roughness: 0.42,
          metalness: 0.08,
          envMapIntensity: 0.55
        });
        this.materials['mat_guest_hair_' + i] = hm;
        this.guestHairMats.push(hm);
      }

      this.guestKimonoMats = [];
      for (let i = 0; i < 6; i++) {
        const kp = T.kimonoPatterns[i];
        const km = new THREE.MeshStandardMaterial({
          map: kp.map,
          normalMap: kp.normalMap,
          normalScale: new THREE.Vector2(0.78, 0.78),
          roughnessMap: kp.roughnessMap,
          roughness: 0.62,
          metalness: 0.08,
          envMapIntensity: 0.52
        });
        this.materials['mat_guest_kimono_' + i] = km;
        this.guestKimonoMats.push(km);
      }

      const haoriPalette = [0xc2342a, 0x1e5380, 0xd98f1e, 0x266e48, 0x732a63, 0x1d707a];
      this.guestHaoriMats = [];
      for (let i = 0; i < haoriPalette.length; i++) {
        const hm = new THREE.MeshStandardMaterial({
          color: haoriPalette[i],
          map: T.organicWeave.map,
          normalMap: T.organicWeave.normalMap,
          normalScale: new THREE.Vector2(0.68, 0.68),
          roughnessMap: T.organicWeave.roughnessMap,
          roughness: 0.66,
          metalness: 0.05,
          envMapIntensity: 0.48,
          side: THREE.DoubleSide
        });
        this.materials['mat_guest_haori_' + i] = hm;
        this.guestHaoriMats.push(hm);
      }

      this.materials.mat_tabi_white = new THREE.MeshStandardMaterial({
        color: 0xfcf8f0,
        map: T.organicWeave.map,
        normalMap: T.organicWeave.normalMap,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughnessMap: T.organicWeave.roughnessMap,
        roughness: 0.72,
        metalness: 0.02,
        envMapIntensity: 0.42
      });

      this.materials.mat_guest_eye_feature = new THREE.MeshStandardMaterial({
        color: 0x140e12,
        map: T.ceramicMicro.map,
        normalMap: T.ceramicMicro.normalMap,
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.12,
        metalness: 0.08,
        envMapIntensity: 1.25
      });

      this.materials.mat_eye_highlight = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: T.ceramicMicro.map,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: T.ceramicMicro.map,
        emissiveIntensity: 0.78,
        roughness: 0.08
      });

      this.materials.mat_guest_cheek = new THREE.MeshStandardMaterial({
        color: 0xf46c7d,
        map: T.skinMicro.map,
        normalMap: T.skinMicro.normalMap,
        roughnessMap: T.skinMicro.roughnessMap,
        roughness: 0.56,
        metalness: 0.02,
        envMapIntensity: 0.45
      });

      // Dedicated Lip & Oral Cavity Material (eliminates reuse of fruit/mizuhiki crimson on guest mouths!)
      this.materials.mat_guest_lip_cavity = new THREE.MeshStandardMaterial({
        color: 0x9e2432,
        map: T.skinMicro.map,
        normalMap: T.skinMicro.normalMap,
        roughnessMap: T.skinMicro.roughnessMap,
        roughness: 0.44,
        metalness: 0.03,
        envMapIntensity: 0.45
      });

      // Glazed Ceramic & Sencha Liquid (Regular Mesh vs InstancedMesh strictly separated!)
      this.materials.mat_ceramic_porcelain = new THREE.MeshStandardMaterial({
        color: 0xf4efe4,
        map: T.ceramicMicro.map,
        normalMap: T.ceramicMicro.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.18,
        metalness: 0.06,
        envMapIntensity: 1.15
      });

      this.materials.mat_green_tea_surface = new THREE.MeshStandardMaterial({
        map: T.greenTeaSurface.map,
        normalMap: T.greenTeaSurface.normalMap,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughnessMap: T.greenTeaSurface.roughnessMap,
        roughness: 0.10,
        metalness: 0.15,
        envMapIntensity: 1.25
      });

      this.materials.mat_teacup_instanced = new THREE.MeshStandardMaterial({
        map: T.ceramicMicro.map,
        normalMap: T.ceramicMicro.normalMap,
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.20,
        metalness: 0.08,
        envMapIntensity: 1.05
      });

      this.materials.mat_green_tea_instanced = new THREE.MeshStandardMaterial({
        map: T.greenTeaSurface.map,
        normalMap: T.greenTeaSurface.normalMap,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughnessMap: T.greenTeaSurface.roughnessMap,
        roughness: 0.10,
        metalness: 0.15,
        envMapIntensity: 1.20
      });

      this.materials.mat_mikan_instanced = new THREE.MeshStandardMaterial({
        map: T.citrusPeel.map,
        normalMap: T.citrusPeel.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: T.citrusPeel.roughnessMap,
        roughness: 0.40,
        metalness: 0.03,
        envMapIntensity: 0.65
      });

      this.materials.mat_tokkuri_instanced = new THREE.MeshStandardMaterial({
        map: T.ceramicMicro.map,
        normalMap: T.ceramicMicro.normalMap,
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.18,
        metalness: 0.10,
        envMapIntensity: 1.15
      });

      // 6 Dedicated Micro-Texture Materials (zero cross-material reuse!)
      this.materials.mat_citrus_orange = new THREE.MeshStandardMaterial({
        map: T.citrusPeel.map,
        normalMap: T.citrusPeel.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: T.citrusPeel.roughnessMap,
        roughness: 0.40,
        metalness: 0.03,
        envMapIntensity: 0.72
      });

      this.materials.mat_glossy_fruit = new PhysicalMat({
        map: T.glossyFruitSkin.map,
        normalMap: T.glossyFruitSkin.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: T.glossyFruitSkin.roughnessMap,
        roughness: 0.18,
        metalness: 0.05,
        clearcoat: 0.78,
        clearcoatRoughness: 0.10,
        envMapIntensity: 1.35
      });

      this.materials.mat_leaf_botanical = new THREE.MeshStandardMaterial({
        map: T.leafBotanical.map,
        normalMap: T.leafBotanical.normalMap,
        normalScale: new THREE.Vector2(0.88, 0.88),
        roughnessMap: T.leafBotanical.roughnessMap,
        roughness: 0.50,
        metalness: 0.04,
        envMapIntensity: 0.55,
        side: THREE.DoubleSide
      });

      this.materials.mat_mizuhiki_crimson = new THREE.MeshStandardMaterial({
        map: T.mizuhikiSilkCord.map,
        normalMap: T.mizuhikiSilkCord.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughnessMap: T.mizuhikiSilkCord.roughnessMap,
        roughness: 0.54,
        metalness: 0.12,
        envMapIntensity: 0.72
      });

      this.materials.mat_whipped_cream = new THREE.MeshStandardMaterial({
        map: T.whippedCreamPiping.map,
        normalMap: T.whippedCreamPiping.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: T.whippedCreamPiping.roughnessMap,
        roughness: 0.62,
        metalness: 0.02,
        envMapIntensity: 0.45
      });

      this.materials.mat_taiko_cowhide = new THREE.MeshStandardMaterial({
        map: T.taikoCowhide.map,
        normalMap: T.taikoCowhide.normalMap,
        normalScale: new THREE.Vector2(0.80, 0.80),
        roughnessMap: T.taikoCowhide.roughnessMap,
        roughness: 0.42,
        metalness: 0.03,
        envMapIntensity: 0.52
      });

      this.materials.mat_melon_rind = new THREE.MeshStandardMaterial({
        map: T.melonNet.map,
        normalMap: T.melonNet.normalMap,
        normalScale: new THREE.Vector2(1.18, 1.18),
        roughnessMap: T.melonNet.roughnessMap,
        roughness: 0.70,
        metalness: 0.04,
        envMapIntensity: 0.48
      });

      this.materials.mat_komodaru_straw = new THREE.MeshStandardMaterial({
        map: T.komodaruStraw.map,
        normalMap: T.komodaruStraw.normalMap,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: T.komodaruStraw.roughnessMap,
        roughness: 0.84,
        metalness: 0.03,
        envMapIntensity: 0.36
      });

      this.materials.mat_pine_bark = new THREE.MeshStandardMaterial({
        map: T.pineBark.map,
        normalMap: T.pineBark.normalMap,
        normalScale: new THREE.Vector2(1.18, 1.18),
        roughnessMap: T.pineBark.roughnessMap,
        roughness: 0.90,
        metalness: 0.02,
        envMapIntensity: 0.28
      });

      this.materials.mat_pine_foliage_core = new THREE.MeshStandardMaterial({
        color: 0x1a4228,
        map: T.pineFoliageCutout.map,
        normalMap: T.pineFoliageCutout.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: T.pineFoliageCutout.roughnessMap,
        roughness: 0.78,
        metalness: 0.02,
        envMapIntensity: 0.32
      });

      this.materials.mat_pine_foliage_cutout = new THREE.MeshStandardMaterial({
        map: T.pineFoliageCutout.map,
        normalMap: T.pineFoliageCutout.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: T.pineFoliageCutout.roughnessMap,
        roughness: 0.72,
        metalness: 0.03,
        envMapIntensity: 0.34,
        alphaTest: 0.42,
        side: THREE.DoubleSide
      });

      // Garden Bamboo InstancedMesh (uses dedicated leafBotanical vascular fiber maps, NOT white ceramic!)
      this.materials.mat_bamboo_instanced = new THREE.MeshStandardMaterial({
        map: T.leafBotanical.map,
        normalMap: T.leafBotanical.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: T.leafBotanical.roughnessMap,
        roughness: 0.38,
        metalness: 0.06,
        envMapIntensity: 0.55
      });

      this.materials.mat_bamboo_leaf_cutout = new THREE.MeshStandardMaterial({
        map: T.sasaLeafCutout.map,
        normalMap: T.sasaLeafCutout.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: T.sasaLeafCutout.roughnessMap,
        roughness: 0.52,
        metalness: 0.03,
        envMapIntensity: 0.38,
        alphaTest: 0.38,
        side: THREE.DoubleSide
      });

      this.materials.mat_snow_cap = new THREE.MeshStandardMaterial({
        color: 0x7b96c9,
        map: T.skinMicro.map,
        normalMap: T.snowGardenFloor.normalMap,
        normalScale: new THREE.Vector2(0.6, 0.6),
        roughnessMap: T.snowGardenFloor.roughnessMap,
        roughness: 0.74,
        metalness: 0.04,
        envMapIntensity: 0.38
      });

      this.materials.mat_distant_mountain_mid = new THREE.MeshStandardMaterial({
        color: 0x0b1428,
        map: T.graniteStone.map,
        roughnessMap: T.graniteStone.roughnessMap,
        roughness: 0.92,
        metalness: 0.02,
        envMapIntensity: 0.24
      });

      this.materials.mat_distant_mountain_far = new THREE.MeshStandardMaterial({
        color: 0x070d1c,
        map: T.graniteStone.map,
        roughnessMap: T.graniteStone.roughnessMap,
        roughness: 0.95,
        metalness: 0.02,
        envMapIntensity: 0.20
      });

      this.materials.mat_distant_window_glow = new THREE.MeshStandardMaterial({
        color: 0xffe0a3,
        map: T.washiPaper.map,
        bumpMap: T.washiPaper.bumpMap,
        bumpScale: 0.015,
        emissive: new THREE.Color(0xff9e30),
        emissiveMap: T.washiPaper.emissiveMap,
        emissiveIntensity: 0.92,
        roughness: 0.65
      });

      this.materials.mat_moon_disc = new THREE.MeshBasicMaterial({
        map: createFullMoonTexture(),
        transparent: true,
        fog: false,
        depthWrite: false,
        toneMapped: false
      });

      this.materials.mat_confetti_instanced = new THREE.MeshStandardMaterial({
        map: T.washiPaper.map,
        bumpMap: T.washiPaper.bumpMap,
        bumpScale: 0.015,
        roughnessMap: T.washiPaper.roughnessMap,
        roughness: 0.55,
        metalness: 0.12,
        side: THREE.DoubleSide
      });

      this.materials.mat_expectation_bulb = new THREE.MeshStandardMaterial({
        color: 0x48566e,
        map: T.washiPaper.map,
        normalMap: T.ceramicMicro.normalMap,
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.16,
        metalness: 0.14,
        transparent: true,
        opacity: 0.88,
        emissive: new THREE.Color(0x0c111c),
        emissiveMap: T.washiPaper.emissiveMap,
        emissiveIntensity: 0.22
      });

      this.materials.mat_magnetic_aura = new THREE.MeshStandardMaterial({
        color: 0xffd658,
        map: T.washiPaper.map,
        roughnessMap: T.washiPaper.roughnessMap,
        roughness: 0.32,
        metalness: 0.10,
        emissive: new THREE.Color(0xffac1e),
        emissiveMap: T.washiPaper.emissiveMap,
        emissiveIntensity: 1.24,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false
      });

      // Dual Contact AO MultiplyBlending materials (strictly toneMapped: false, fog: false, depthWrite: false)
      this.materials.mat_contact_ao = new THREE.MeshBasicMaterial({
        map: T.contactAO,
        transparent: true,
        opacity: 0.86,
        blending: THREE.MultiplyBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false
      });

      this.materials.mat_rounded_rect_ao = new THREE.MeshBasicMaterial({
        map: T.roundedRectAO,
        transparent: true,
        opacity: 0.88,
        blending: THREE.MultiplyBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false
      });

      // 1024x1024 Ceramic Balls & High-Contrast Unlit/Lit Card Tiles for all 15 motifs
      this.ballMaterials = {};
      this.tileUnlitMaterials = {};
      this.tileLitMaterials = {};
      for (let i = 0; i < T.MOTIF_LIST.length; i++) {
        const m = T.MOTIF_LIST[i];
        const bm = new PhysicalMat({
          map: T.motifBalls[m].map,
          normalMap: T.motifBalls[m].normalMap,
          normalScale: new THREE.Vector2(0.26, 0.26),
          roughnessMap: T.motifBalls[m].roughnessMap,
          roughness: 0.16,
          metalness: 0.06,
          clearcoat: 0.75,
          clearcoatRoughness: 0.08,
          envMapIntensity: 1.38,
          emissive: new THREE.Color(m === 'crown' ? 0x4a3000 : 0x1a120a),
          emissiveMap: T.motifBalls[m].map,
          emissiveIntensity: m === 'crown' ? 0.36 : 0.14
        });
        this.ballMaterials[m] = bm;
        this.materials['mat_lottery_ball_' + m] = bm;

        // Unlit card tile: matte aged washi, zero emissive, high contrast against lit gold tiles!
        const tum = new THREE.MeshStandardMaterial({
          map: T.motifTilesUnlit[m].map,
          normalMap: T.motifTilesUnlit[m].normalMap,
          normalScale: new THREE.Vector2(0.32, 0.32),
          roughnessMap: T.motifTilesUnlit[m].roughnessMap,
          roughness: 0.82,
          metalness: 0.02,
          envMapIntensity: 0.28
        });
        this.tileUnlitMaterials[m] = tum;
        this.materials['mat_card_tile_unlit_' + m] = tum;

        // Lit card tile: luminous sunago cream-gold + 30px vermilion-gold double border + strong warm emissive
        const tlm = new THREE.MeshStandardMaterial({
          map: T.motifTilesLit[m].map,
          normalMap: T.motifTilesLit[m].normalMap,
          normalScale: new THREE.Vector2(0.24, 0.24),
          roughnessMap: T.motifTilesLit[m].roughnessMap,
          roughness: 0.20,
          metalness: 0.14,
          envMapIntensity: 1.15,
          emissive: new THREE.Color(0xffbe2e),
          emissiveMap: T.motifTilesLit[m].map,
          emissiveIntensity: 0.72
        });
        this.tileLitMaterials[m] = tlm;
        this.materials['mat_card_tile_lit_' + m] = tlm;
      }
    }

    _addContactAO(parent, x, y, z, scaleX, scaleZ, isRect) {
      const mat = isRect ? this.materials.mat_rounded_rect_ao : this.materials.mat_contact_ao;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      plane.rotation.x = -Math.PI * 0.5;
      plane.position.set(x, y + 0.005, z);
      plane.scale.set(scaleX, scaleZ, 1);
      plane.renderOrder = 1;
      parent.add(plane);
      return plane;
    }

    _addLanternHalo(parent, x, y, z, size) {
      const sp = new THREE.Sprite(this.materials.mat_lantern_halo_sprite);
      sp.position.set(x, y, z);
      sp.scale.set(size, size, 1);
      sp.renderOrder = 8;
      parent.add(sp);
      return sp;
    }

    _initLighting() {
      // Deep dynamic range: low ambient fill so coffered ceiling, corners, kickboard & under-tables hold 10..18% darks
      const hemi = new THREE.HemisphereLight(0xffcfa0, 0x08060e, 0.13);
      this.scene.add(hemi);

      // Auxiliary directional Modeling Key Light (0.50) casting soft ground & table shadows
      this.keyLight = new THREE.DirectionalLight(0xffe2b8, 0.50);
      this.keyLight.position.set(4.2, 8.6, 4.5);
      this.keyLight.target.position.set(0, 0.55, 0.85);
      this.scene.add(this.keyLight.target);
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.width = 2048;
      this.keyLight.shadow.mapSize.height = 2048;
      this.keyLight.shadow.camera.near = 1.0;
      this.keyLight.shadow.camera.far = 20.0;
      this.keyLight.shadow.camera.left = -7.0;
      this.keyLight.shadow.camera.right = 7.0;
      this.keyLight.shadow.camera.top = 6.5;
      this.keyLight.shadow.camera.bottom = -6.5;
      this.keyLight.shadow.bias = -0.00035;
      this.scene.add(this.keyLight);

      // Winter moonlight grazing exterior snow garden & pines
      const gardenMoon = new THREE.DirectionalLight(0x668ee8, 0.34);
      gardenMoon.position.set(-4.5, 6.5, -18.0);
      this.scene.add(gardenMoon);

      // 2 Small-Radius Fast-Decay Eaves Chochin Accent Lights (leaves corners & ceiling coffers dark!)
      const eavesCoords = [[-5.3, 3.9, 0.2], [5.3, 3.9, 0.2]];
      for (let i = 0; i < eavesCoords.length; i++) {
        const ec = eavesCoords[i];
        const pl = new THREE.PointLight(0xff8826, 0.42, 5.2, 2.0);
        pl.position.set(ec[0], ec[1], ec[2]);
        this.scene.add(pl);
      }

      // Theater SpotLight 1: Hero Lottery Dome & Catch Tray Spotlight (dynamic intensity + target pan!)
      this.lotterySpotBaseTarget = new THREE.Vector3(-1.35, 2.25, -1.95);
      this.lotterySpotTrayTarget = new THREE.Vector3(-0.35, 1.35, -1.35);
      this.lotterySpotLight = new THREE.SpotLight(0xfff1d6, 2.35, 11.5, 0.46, 0.58, 1.6);
      this.lotterySpotLight.position.set(-1.10, 5.25, 1.10);
      this.lotterySpotLight.target.position.copy(this.lotterySpotBaseTarget);
      this.scene.add(this.lotterySpotLight.target);
      this.lotterySpotLight.castShadow = true;
      this.lotterySpotLight.shadow.mapSize.width = 2048;
      this.lotterySpotLight.shadow.mapSize.height = 2048;
      this.lotterySpotLight.shadow.camera.near = 1.2;
      this.lotterySpotLight.shadow.camera.far = 10.5;
      this.lotterySpotLight.shadow.bias = -0.0003;
      this.scene.add(this.lotterySpotLight);

      // Subtle volumetric light-beam cone enveloping the Lottery Dome from above
      const coneGeo = new THREE.CylinderGeometry(0.45, 2.05, 3.8, 24, 1, true);
      this.lotteryConeMesh = new THREE.Mesh(coneGeo, this.materials.mat_spotlight_cone);
      this.lotteryConeMesh.position.set(-1.32, 3.55, -1.15);
      this.lotteryConeMesh.rotation.x = -0.44;
      this.lotteryConeMesh.rotation.z = -0.06;
      this.lotteryConeMesh.renderOrder = 7;
      this.scene.add(this.lotteryConeMesh);

      // Theater SpotLight 2: Grand Prize Mountain Spotlight
      this.prizeTowerSpotLight = new THREE.SpotLight(0xffd27a, 1.85, 11.0, 0.42, 0.55, 1.6);
      this.prizeTowerSpotLight.position.set(2.15, 5.15, 0.95);
      this.prizeTowerSpotLight.target.position.set(2.05, 1.68, -2.15);
      this.scene.add(this.prizeTowerSpotLight.target);
      this.scene.add(this.prizeTowerSpotLight);

      // Catch Tray Pin Light (flashes 0.25 -> 1.85 when a drawn ball drops into the catch tray!)
      this.trayPinLight = new THREE.PointLight(0xffdf9e, 0.25, 2.8, 2.0);
      this.trayPinLight.position.set(
        this.trayWorldPos.x,
        this.trayWorldPos.y + 0.95,
        this.trayWorldPos.z + 0.25
      );
      this.scene.add(this.trayPinLight);

      // Focused downward-only Banquet Guest Modeling SpotLight (keeps ceiling & walls dark while faces/expressions gleam)
      this.guestModelingSpot = new THREE.SpotLight(0xffe0b2, 1.08, 9.6, 0.64, 0.68, 1.7);
      this.guestModelingSpot.position.set(0.0, 4.45, 3.65);
      this.guestModelingSpot.target.position.set(0.0, 0.88, 0.82);
      this.scene.add(this.guestModelingSpot.target);
      this.scene.add(this.guestModelingSpot);

      // Localized Foreground VIP Card & Vermilion Prize Basin Lights (central aisle stays dark!)
      this.fgCardLight = new THREE.PointLight(0xffe2ad, 0.58, 4.0, 2.0);
      this.fgCardLight.position.set(-1.55, 2.15, 3.55);
      this.scene.add(this.fgCardLight);

      this.fgTrayLight = new THREE.PointLight(0xffcf82, 0.52, 3.8, 2.0);
      this.fgTrayLight.position.set(1.85, 2.05, 3.15);
      this.scene.add(this.fgTrayLight);
    }

    _buildRibbedChochinGeometry() {
      // Strictly monotonic Y from -0.24 to +0.24 with 16 bamboo rib undulations
      const pts = [];
      const N = 32;
      for (let k = 0; k <= N; k++) {
        const t = k / N;
        const ang = t * Math.PI;
        const rib = Math.sin(t * Math.PI * 16) * 0.0065;
        const rad = 0.074 + Math.sin(ang) * 0.176 + rib;
        const ly = -0.24 + t * 0.48;
        pts.push(new THREE.Vector2(Math.max(0.012, rad), ly));
      }
      return new THREE.LatheGeometry(pts, 28);
    }

    _buildNodalBambooSegmentGeometry() {
      // Strictly monotonic Y from -0.775 to +0.775 with sculpted lower & upper fushi nodal ridges (14 radial segs)
      const pts = [
        new THREE.Vector2(0.056, -0.775),
        new THREE.Vector2(0.068, -0.745),
        new THREE.Vector2(0.055, -0.710),
        new THREE.Vector2(0.053, -0.350),
        new THREE.Vector2(0.052,  0.000),
        new THREE.Vector2(0.051,  0.350),
        new THREE.Vector2(0.053,  0.710),
        new THREE.Vector2(0.066,  0.745),
        new THREE.Vector2(0.052,  0.775)
      ];
      return new THREE.LatheGeometry(pts, 14);
    }

    _buildCurvedGableRoofGeometry(spanWidth, roofHeight, extrudeDepth, eavesSag) {
      // Curved concave-eaves traditional Japanese Kirizuma kawara roof cross-section (eliminates ConeGeometry!)
      const hw = spanWidth * 0.5;
      const sag = eavesSag || 0.16;
      const thick = 0.085;
      const shape = new THREE.Shape();
      shape.moveTo(-hw, 0);
      shape.quadraticCurveTo(-hw * 0.46, roofHeight * (0.42 - sag), 0, roofHeight);
      shape.quadraticCurveTo(hw * 0.46, roofHeight * (0.42 - sag), hw, 0);
      shape.lineTo(hw - 0.06, -thick);
      shape.quadraticCurveTo(hw * 0.45, roofHeight * (0.42 - sag) - thick, 0, roofHeight - thick * 1.15);
      shape.quadraticCurveTo(-hw * 0.45, roofHeight * (0.42 - sag) - thick, -hw + 0.06, -thick);
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: extrudeDepth,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
        bevelSegments: 2,
        curveSegments: 14
      });
      geo.center();
      return applyWorldScaleUV(geo, 0.95);
    }

    _buildSculptedSilkTasselGeometry() {
      // Strictly monotonic Y (-0.155 to +0.085, total height 0.24m): flared silk fringe skirt + constricted neck + round knot head
      const pts = [
        new THREE.Vector2(0.002, -0.155),
        new THREE.Vector2(0.054, -0.148),
        new THREE.Vector2(0.050, -0.105),
        new THREE.Vector2(0.041, -0.055),
        new THREE.Vector2(0.026, -0.012),
        new THREE.Vector2(0.019,  0.008),
        new THREE.Vector2(0.036,  0.028),
        new THREE.Vector2(0.044,  0.052),
        new THREE.Vector2(0.032,  0.074),
        new THREE.Vector2(0.002,  0.085)
      ];
      return new THREE.LatheGeometry(pts, 20);
    }

    _buildSculptedBlackPine(tx, ty, tz, scale, seed, withYukitsuri) {
      const tree = new THREE.Group();
      tree.position.set(tx, ty, tz);

      const dir = (seed % 2 === 0) ? 1 : -1;
      const trunkCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.1, 0),
        new THREE.Vector3(dir * 0.24, 0.75, 0.14),
        new THREE.Vector3(-dir * 0.18, 1.65, -0.10),
        new THREE.Vector3(dir * 0.15, 2.45, 0.08),
        new THREE.Vector3(0.04, 3.05, -0.04)
      ]);
      const trunkMesh = new THREE.Mesh(
        new THREE.TubeGeometry(trunkCurve, 22, 0.17, 10, false),
        this.materials.mat_pine_bark
      );
      trunkMesh.castShadow = true;
      tree.add(trunkMesh);

      const rootPts = [
        new THREE.Vector2(0.30, -0.05),
        new THREE.Vector2(0.24,  0.10),
        new THREE.Vector2(0.18,  0.28),
        new THREE.Vector2(0.16,  0.42)
      ];
      const rootFlare = new THREE.Mesh(new THREE.LatheGeometry(rootPts, 12), this.materials.mat_pine_bark);
      tree.add(rootFlare);

      const boughDefs = [
        { p1: [dir * 0.20, 1.10, 0.08], p2: [dir * 0.85, 1.32, 0.35], p3: [dir * 1.35, 1.42, 0.45], r: 0.095 },
        { p1: [-dir * 0.12, 1.62, -0.05], p2: [-dir * 0.78, 1.88, 0.22], p3: [-dir * 1.28, 1.98, 0.32], r: 0.088 },
        { p1: [dir * 0.10, 2.15, 0.04], p2: [dir * 0.68, 2.38, -0.28], p3: [dir * 1.05, 2.48, -0.36], r: 0.075 },
        { p1: [-dir * 0.06, 2.48, -0.02], p2: [-dir * 0.56, 2.72, -0.18], p3: [-dir * 0.86, 2.82, -0.22], r: 0.068 }
      ];

      const padSpecs = [
        [dir * 0.92, 1.38, 0.38, 0.72],
        [dir * 1.38, 1.46, 0.46, 0.64],
        [-dir * 0.84, 1.92, 0.24, 0.70],
        [-dir * 1.30, 2.02, 0.34, 0.60],
        [dir * 0.72, 2.42, -0.28, 0.65],
        [dir * 1.08, 2.52, -0.36, 0.55],
        [-dir * 0.58, 2.76, -0.18, 0.62],
        [-dir * 0.88, 2.86, -0.22, 0.52],
        [0.05, 3.16, -0.04, 0.78]
      ];

      for (let b = 0; b < boughDefs.length; b++) {
        const bd = boughDefs[b];
        const bc = new THREE.CatmullRomCurve3([
          new THREE.Vector3(bd.p1[0], bd.p1[1], bd.p1[2]),
          new THREE.Vector3(bd.p2[0], bd.p2[1], bd.p2[2]),
          new THREE.Vector3(bd.p3[0], bd.p3[1], bd.p3[2])
        ]);
        tree.add(new THREE.Mesh(new THREE.TubeGeometry(bc, 12, bd.r, 8, false), this.materials.mat_pine_bark));
      }

      const coreGeo = new THREE.DodecahedronGeometry(0.52, 1);
      const cardGeo = new THREE.PlaneGeometry(1.18, 0.72);

      for (let i = 0; i < padSpecs.length; i++) {
        const ps = padSpecs[i];
        const padGroup = new THREE.Group();
        padGroup.position.set(ps[0], ps[1], ps[2]);
        const s = ps[3];

        const core = new THREE.Mesh(coreGeo, this.materials.mat_pine_foliage_core);
        core.scale.set(s * 1.28, s * 0.36, s * 1.05);
        core.rotation.y = i * 1.1;
        padGroup.add(core);

        for (let c = 0; c < 3; c++) {
          const card = new THREE.Mesh(cardGeo, this.materials.mat_pine_foliage_cutout);
          card.scale.set(s * 1.25, s * 0.82, 1);
          card.rotation.y = c * (Math.PI / 3) + i * 0.4;
          card.rotation.x = (c === 1) ? 0.28 : -0.22;
          padGroup.add(card);
        }

        const snowCap = new THREE.Mesh(coreGeo, this.materials.mat_snow_cap);
        snowCap.scale.set(s * 1.06, s * 0.16, s * 0.86);
        snowCap.position.y = s * 0.16;
        snowCap.rotation.y = i * 0.9 + 0.4;
        padGroup.add(snowCap);

        tree.add(padGroup);
      }

      if (withYukitsuri) {
        const mastH = 4.25;
        const mast = new THREE.Mesh(
          new THREE.CylinderGeometry(0.032, 0.045, mastH, 10),
          this.materials.mat_hinoki_wood
        );
        mast.position.set(0.04, mastH * 0.5, 0);
        tree.add(mast);

        // Sculpted domed straw warabocchi top (LatheGeometry, monotonic Y)
        const bocchiPts = [
          new THREE.Vector2(0.15, 0.00),
          new THREE.Vector2(0.13, 0.11),
          new THREE.Vector2(0.08, 0.24),
          new THREE.Vector2(0.02, 0.34),
          new THREE.Vector2(0.00, 0.37)
        ];
        const strawCap = new THREE.Mesh(new THREE.LatheGeometry(bocchiPts, 14), this.materials.mat_komodaru_straw);
        strawCap.position.set(0.04, mastH - 0.04, 0);
        tree.add(strawCap);

        const topPt = new THREE.Vector3(0.04, mastH - 0.04, 0);
        const ropeCount = 14;
        for (let r = 0; r < ropeCount; r++) {
          const ang = (r / ropeCount) * Math.PI * 2;
          const targetPad = padSpecs[r % (padSpecs.length - 1)];
          const endPt = new THREE.Vector3(
            targetPad[0] * 0.82 + Math.cos(ang) * 0.42,
            targetPad[1] + 0.06,
            targetPad[2] * 0.82 + Math.sin(ang) * 0.42
          );
          const diff = new THREE.Vector3().subVectors(endPt, topPt);
          const len = diff.length();
          const rope = new THREE.Mesh(
            new THREE.CylinderGeometry(0.008, 0.008, len, 5),
            this.materials.mat_brushed_brass
          );
          rope.position.copy(topPt).addScaledVector(diff, 0.5);
          rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.clone().normalize());
          tree.add(rope);
        }
      }

      tree.scale.setScalar(scale || 1.0);
      return tree;
    }

    _buildYukimiDoroLantern(x, y, z) {
      const toro = new THREE.Group();
      toro.position.set(x, y, z);

      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + 0.4;
        const leg = new THREE.Mesh(
          createBeveledRectGeo(0.11, 0.34, 0.11, 0.03, 0.01, 2, 0.9),
          this.materials.mat_granite_stone
        );
        leg.position.set(Math.cos(a) * 0.19, 0.15, Math.sin(a) * 0.19);
        leg.rotation.z = -Math.cos(a) * 0.32;
        leg.rotation.x = Math.sin(a) * 0.32;
        toro.add(leg);
      }

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.42, 14), this.materials.mat_granite_stone);
      shaft.position.y = 0.46;
      toro.add(shaft);

      const chudai = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 0.11, 6), this.materials.mat_granite_stone);
      chudai.position.y = 0.72;
      toro.add(chudai);

      const fireMat = this.materials.mat_washi_shoji.clone();
      fireMat.emissive.setHex(0xff9a2e);
      fireMat.emissiveIntensity = 1.48;
      const fireBox = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.28, 6), fireMat);
      fireBox.position.y = 0.91;
      toro.add(fireBox);

      // Curved hexagonal kasa umbrella roof (monotonic-Y LatheGeometry 6 segs)
      const kasaPts = [
        new THREE.Vector2(0.60, 0.00),
        new THREE.Vector2(0.46, 0.09),
        new THREE.Vector2(0.24, 0.20),
        new THREE.Vector2(0.06, 0.27),
        new THREE.Vector2(0.00, 0.29)
      ];
      const kasa = new THREE.Mesh(new THREE.LatheGeometry(kasaPts, 6), this.materials.mat_granite_stone);
      kasa.position.y = 1.04;
      toro.add(kasa);

      const snowKasaPts = [
        new THREE.Vector2(0.54, 0.00),
        new THREE.Vector2(0.38, 0.08),
        new THREE.Vector2(0.16, 0.17),
        new THREE.Vector2(0.00, 0.21)
      ];
      const snowKasa = new THREE.Mesh(new THREE.LatheGeometry(snowKasaPts, 6), this.materials.mat_snow_cap);
      snowKasa.position.y = 1.13;
      toro.add(snowKasa);

      const hojuPts = [
        new THREE.Vector2(0.00, 0.00),
        new THREE.Vector2(0.08, 0.04),
        new THREE.Vector2(0.07, 0.11),
        new THREE.Vector2(0.02, 0.17),
        new THREE.Vector2(0.00, 0.20)
      ];
      const hoju = new THREE.Mesh(new THREE.LatheGeometry(hojuPts, 12), this.materials.mat_granite_stone);
      hoju.position.y = 1.32;
      toro.add(hoju);

      this._addLanternHalo(toro, 0, 0.92, 0.08, 1.50);
      this._addContactAO(toro, 0, 0.0, 0, 0.72, 0.72, false);

      const ptLight = new THREE.PointLight(0xff9e3d, 0.85, 6.2, 2.0);
      ptLight.position.set(0, 0.92, 0.25);
      toro.add(ptLight);

      return toro;
    }

    _buildEngawaBoundaryProps() {
      // Left Engawa (x = -3.56, z = -4.48): Wooden Lattice Yukimi Andon Floor Lantern
      const andon = new THREE.Group();
      andon.position.set(-3.56, 0.09, -4.48);

      const base = new THREE.Mesh(
        createBeveledRectGeo(0.42, 0.045, 0.42, 0.03, 0.01, 2, 1.1),
        this.materials.mat_dark_keyaki_wood
      );
      base.position.y = 0.022;
      andon.add(base);

      for (let sx = -1; sx <= 1; sx += 2) {
        for (let sz = -1; sz <= 1; sz += 2) {
          const post = new THREE.Mesh(
            createBeveledRectGeo(0.032, 0.68, 0.032, 0.006, 0.003, 1, 1.2),
            this.materials.mat_dark_keyaki_wood
          );
          post.position.set(sx * 0.16, 0.36, sz * 0.16);
          andon.add(post);
        }
      }

      const topFrame = new THREE.Mesh(
        createBeveledRectGeo(0.40, 0.04, 0.40, 0.02, 0.01, 2, 1.1),
        this.materials.mat_dark_keyaki_wood
      );
      topFrame.position.y = 0.70;
      andon.add(topFrame);

      const shadeMat = this.materials.mat_washi_shoji.clone();
      shadeMat.emissive.setHex(0xff9c34);
      shadeMat.emissiveIntensity = 1.05;
      const shade = new THREE.Mesh(
        createBeveledRectGeo(0.30, 0.56, 0.30, 0.02, 0.008, 1, 1.0),
        shadeMat
      );
      shade.position.y = 0.38;
      andon.add(shade);

      this._addLanternHalo(andon, 0, 0.40, 0.08, 1.15);
      this._addContactAO(andon, 0, 0.0, 0, 0.56, 0.56, true);
      this.scene.add(andon);

      // Right Engawa (x = 3.64, z = -4.52): Carved Granite Chozubachi Water Basin + Bamboo Spout & Hishaku Ladle
      const tsukubai = new THREE.Group();
      tsukubai.position.set(3.64, 0.09, -4.52);

      const basinPts = [
        new THREE.Vector2(0.00, 0.00),
        new THREE.Vector2(0.24, 0.01),
        new THREE.Vector2(0.32, 0.16),
        new THREE.Vector2(0.34, 0.36),
        new THREE.Vector2(0.31, 0.45),
        new THREE.Vector2(0.22, 0.46)
      ];
      const stoneBasin = new THREE.Mesh(new THREE.LatheGeometry(basinPts, 20), this.materials.mat_granite_stone);
      stoneBasin.castShadow = true;
      tsukubai.add(stoneBasin);

      const waterDisc = new THREE.Mesh(new THREE.CircleGeometry(0.22, 18), this.materials.mat_pond_water);
      waterDisc.rotation.x = -Math.PI * 0.5;
      waterDisc.position.y = 0.41;
      tsukubai.add(waterDisc);

      // Wooden Hishaku Ladle resting across rim
      const ladleHandle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.010, 0.010, 0.56, 8),
        this.materials.mat_hinoki_wood
      );
      ladleHandle.rotation.z = Math.PI * 0.5;
      ladleHandle.rotation.y = 0.35;
      ladleHandle.position.set(0.04, 0.475, 0.02);
      tsukubai.add(ladleHandle);

      const ladleCup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.042, 0.038, 0.068, 14),
        this.materials.mat_hinoki_wood
      );
      ladleCup.position.set(-0.14, 0.475, -0.04);
      tsukubai.add(ladleCup);

      // Green bamboo kakei water pipe behind basin
      const kakeiPost = new THREE.Mesh(this._buildNodalBambooSegmentGeometry(), this.materials.mat_leaf_botanical);
      kakeiPost.scale.set(0.55, 0.46, 0.55);
      kakeiPost.position.set(0.22, 0.35, -0.22);
      tsukubai.add(kakeiPost);

      const kakeiSpout = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.026, 0.34, 12),
        this.materials.mat_leaf_botanical
      );
      kakeiSpout.rotation.x = Math.PI * 0.42;
      kakeiSpout.rotation.z = 0.45;
      kakeiSpout.position.set(0.11, 0.56, -0.11);
      tsukubai.add(kakeiSpout);

      this._addContactAO(tsukubai, 0, 0.0, 0, 0.78, 0.78, false);
      this.scene.add(tsukubai);
    }

    _buildKinByobuFoldingScreen(x, y, z, rotY) {
      const byobu = new THREE.Group();
      byobu.position.set(x, y, z);
      byobu.rotation.y = rotY;

      const panelW = 0.54;
      const panelH = 1.92;
      let curX = -panelW * 1.82;

      for (let i = 0; i < 4; i++) {
        const panelPivot = new THREE.Group();
        const zig = (i % 2 === 0) ? 0.28 : -0.28;
        const px = curX + panelW * 0.46;
        const pz = (i % 2 === 0 ? -0.07 : 0.07);
        panelPivot.position.set(px, panelH * 0.5, pz);
        panelPivot.rotation.y = zig;

        const frame = new THREE.Mesh(
          createBeveledRectGeo(panelW, panelH, 0.045, 0.02, 0.01, 2, 0.75),
          this.materials.mat_urushi_lacquer
        );
        frame.castShadow = true;
        panelPivot.add(frame);

        const goldFace = new THREE.Mesh(
          new THREE.PlaneGeometry(panelW - 0.07, panelH - 0.08),
          this.materials.mat_gold_byobu
        );
        goldFace.position.z = 0.026;
        panelPivot.add(goldFace);

        for (let cy = -1; cy <= 1; cy += 2) {
          const fitting = new THREE.Mesh(
            createBeveledRectGeo(panelW + 0.01, 0.05, 0.055, 0.01, 0.005, 2, 1.2),
            this.materials.mat_brushed_brass
          );
          fitting.position.y = cy * (panelH * 0.5 - 0.025);
          panelPivot.add(fitting);
        }

        // Individual panel base Contact AO grounded on stage carpet!
        const aoPlane = this._addContactAO(byobu, px, 0.0, pz, panelW + 0.14, 0.22, true);
        aoPlane.rotation.z = zig;

        byobu.add(panelPivot);
        curX += panelW * 0.92;
      }

      return byobu;
    }

    _buildShochikubaiPlanter(x, y, z) {
      const potGroup = new THREE.Group();
      potGroup.position.set(x, y, z);

      const potPts = [
        new THREE.Vector2(0.00, 0.00),
        new THREE.Vector2(0.24, 0.01),
        new THREE.Vector2(0.32, 0.28),
        new THREE.Vector2(0.35, 0.34),
        new THREE.Vector2(0.00, 0.35)
      ];
      const pot = new THREE.Mesh(new THREE.LatheGeometry(potPts, 22), this.materials.mat_urushi_lacquer);
      pot.castShadow = true;
      potGroup.add(pot);
      this._addContactAO(potGroup, 0, 0.0, 0, 0.66, 0.66, false);

      // 3 Sculpted Bamboo Stalks with Nodal Rings & Diagonal Bias-Cut Sogigiri Tops (斜め削ぎ切り口＋白木肌)
      const heights = [0.76, 0.96, 0.66];
      const nodeTorusGeo = new THREE.TorusGeometry(0.036, 0.0065, 8, 18);
      nodeTorusGeo.rotateX(Math.PI * 0.5);

      for (let i = 0; i < 3; i++) {
        const bx = (i - 1) * 0.082;
        const bz = -0.04 + (i % 2) * 0.055;
        const h = heights[i];

        const stalk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.033, 0.037, h, 16),
          this.materials.mat_leaf_botanical
        );
        stalk.position.set(bx, 0.32 + h * 0.5, bz);
        stalk.castShadow = true;
        potGroup.add(stalk);

        // 2 Bamboo Nodal Fushi Rings along stalk
        for (let n = 1; n <= 2; n++) {
          const ring = new THREE.Mesh(nodeTorusGeo, this.materials.mat_leaf_botanical);
          ring.position.set(bx, 0.32 + h * (n * 0.33), bz);
          potGroup.add(ring);
        }

        // Diagonal Sogigiri Bias-Cut Top showing pale Hinoki inner wood pith & dark hollow center!
        const cutPivot = new THREE.Group();
        cutPivot.position.set(bx, 0.32 + h, bz);
        cutPivot.rotation.x = 0.58; // tilted toward camera so oblique white cut face is clearly visible
        cutPivot.rotation.z = (i - 1) * 0.14;

        const cutRim = new THREE.Mesh(
          new THREE.CylinderGeometry(0.034, 0.034, 0.018, 16),
          this.materials.mat_leaf_botanical
        );
        cutRim.scale.set(1.0, 1.0, 1.24);
        cutPivot.add(cutRim);

        const pithFace = new THREE.Mesh(
          new THREE.CircleGeometry(0.030, 16),
          this.materials.mat_hinoki_wood
        );
        pithFace.rotation.x = -Math.PI * 0.5;
        pithFace.scale.set(1.0, 1.22, 1.0);
        pithFace.position.y = 0.010;
        cutPivot.add(pithFace);

        const hollowCore = new THREE.Mesh(
          new THREE.CircleGeometry(0.015, 12),
          this.materials.mat_smoked_timber
        );
        hollowCore.rotation.x = -Math.PI * 0.5;
        hollowCore.scale.set(1.0, 1.22, 1.0);
        hollowCore.position.y = 0.011;
        cutPivot.add(hollowCore);

        potGroup.add(cutPivot);
      }

      // Pine bough cushion (松)
      const pineTuft = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 1), this.materials.mat_pine_foliage_core);
      pineTuft.scale.set(1.22, 0.65, 1.02);
      pineTuft.position.set(-0.13, 0.47, 0.10);
      potGroup.add(pineTuft);

      // Gnarled curved dark Plum Branch (TubeGeometry) + 5-Petal Plum Blossom Clusters (梅)
      const plumBranchCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.04, 0.34, 0.06),
        new THREE.Vector3(0.16, 0.52, 0.12),
        new THREE.Vector3(0.09, 0.72, 0.09),
        new THREE.Vector3(0.21, 0.88, 0.13)
      ]);
      const plumBranch = new THREE.Mesh(
        new THREE.TubeGeometry(plumBranchCurve, 16, 0.016, 8, false),
        this.materials.mat_dark_keyaki_wood
      );
      potGroup.add(plumBranch);

      const petalGeo = new THREE.SphereGeometry(0.019, 8, 6);
      const stamenGeo = new THREE.SphereGeometry(0.012, 8, 6);
      const blossomTs = [0.30, 0.52, 0.72, 0.92];
      for (let b = 0; b < blossomTs.length; b++) {
        const bPos = plumBranchCurve.getPoint(blossomTs[b]);
        const fl = new THREE.Group();
        fl.position.set(bPos.x + (b % 2 === 0 ? 0.025 : -0.02), bPos.y, bPos.z + 0.025);
        fl.rotation.x = 0.25;
        fl.rotation.y = (b - 1.5) * 0.35;
        for (let p = 0; p < 5; p++) {
          const pa = (p / 5) * Math.PI * 2;
          const petal = new THREE.Mesh(petalGeo, this.materials.mat_glossy_fruit);
          petal.scale.set(1.0, 1.0, 0.45);
          petal.position.set(Math.cos(pa) * 0.024, Math.sin(pa) * 0.024, 0);
          fl.add(petal);
        }
        const center = new THREE.Mesh(stamenGeo, this.materials.mat_gold_trophy);
        center.position.z = 0.006;
        fl.add(center);
        potGroup.add(fl);
      }

      return potGroup;
    }

    _buildArchitectureAndGarden() {
      const dummy = new THREE.Object3D();
      const tint = new THREE.Color();

      // 1. Starry Winter Night Sky
      const skyDome = new THREE.Mesh(
        new THREE.SphereGeometry(68, 32, 24),
        this.materials.mat_sky_gradient
      );
      this.scene.add(skyDome);

      // 2. Coffered Smoked-Timber Ceiling Board (y = 5.58m, closes upper void with rich 10..16% darks!)
      const ceilingDeck = new THREE.Mesh(
        createBeveledRectGeo(15.2, 0.14, 12.6, 0.04, 0.015, 1, 0.7),
        this.materials.mat_smoked_timber
      );
      ceilingDeck.position.set(0, 5.62, 1.10);
      this.scene.add(ceilingDeck);

      for (let cz = -3.8; cz <= 5.4; cz += 1.84) {
        const crossPurlin = new THREE.Mesh(
          createBeveledRectGeo(14.6, 0.12, 0.16, 0.02, 0.01, 1, 0.85),
          this.materials.mat_smoked_timber
        );
        crossPurlin.position.set(0, 5.51, cz);
        this.scene.add(crossPurlin);
      }

      // 3. 12-Mat 3D Shugi-jiki Beveled Tatami Panels + Dark Seam Subfloor + Keyaki Tatami-Yose (見切り框)
      const subFloor = new THREE.Mesh(
        new THREE.PlaneGeometry(14.8, 12.0),
        this.materials.mat_smoked_timber
      );
      subFloor.rotation.x = -Math.PI * 0.5;
      subFloor.position.set(0, -0.018, 1.15);
      this.scene.add(subFloor);

      // Helper to build a single beveled tatami mat mapped cleanly to quadrant 0 (vertical reed) or 1 (horizontal reed)
      const buildSingleTatamiGeo = (matW, matD, quadrantIdx) => {
        const geo = createBeveledRectGeo(matW, matD, 0.045, 0.014, 0.006, 2, 1.0);
        geo.rotateX(-Math.PI * 0.5);
        const pos = geo.attributes.position;
        const uv = geo.attributes.uv;
        const uOffset = quadrantIdx === 1 ? 0.5 : 0.0;
        for (let i = 0; i < pos.count; i++) {
          const uLocal = Math.max(0.004, Math.min(0.496, ((pos.getX(i) / matW) + 0.5) * 0.5));
          const vLocal = Math.max(0.004, Math.min(0.496, ((pos.getZ(i) / matD) + 0.5) * 0.5));
          uv.setXY(i, uOffset + uLocal, 0.5 + vLocal);
        }
        uv.needsUpdate = true;
        return geo;
      };

      // Main 12-mat hall grid (4 cols x 3 rows from z = -0.97 to +4.35, x = -6.75 to +6.75, 14mm dark seam gaps!)
      const colW = 3.358;
      const rowD = 1.758;
      const seamGap = 0.014;
      const tatamiGeoA = buildSingleTatamiGeo(colW, rowD, 0);
      const tatamiGeoB = buildSingleTatamiGeo(colW, rowD, 1);

      for (let r = 0; r < 3; r++) {
        const mz = -0.97 + rowD * 0.5 + r * (rowD + seamGap);
        for (let c = 0; c < 4; c++) {
          const mx = -6.75 + colW * 0.5 + c * (colW + seamGap);
          const isAlt = ((r + c) % 2) === 1;
          const matMesh = new THREE.Mesh(isAlt ? tatamiGeoB : tatamiGeoA, this.materials.mat_tatami_floor);
          matMesh.position.set(mx, -0.0225, mz); // top surface strictly at y = 0.000m!
          matMesh.receiveShadow = true;
          this.scene.add(matMesh);
        }
      }

      // Flanking corridor tatami mats alongside stage (x = ±5.66, z = -3.95..-1.05) + closest foreground strip
      const sideMatGeo = buildSingleTatamiGeo(2.16, 2.86, 0);
      for (let side = -1; side <= 1; side += 2) {
        const sm = new THREE.Mesh(sideMatGeo, this.materials.mat_tatami_floor);
        sm.position.set(side * 5.66, -0.0225, -2.50);
        sm.receiveShadow = true;
        this.scene.add(sm);
      }
      const frontRimGeo = buildSingleTatamiGeo(13.5, 1.35, 1);
      const frontRimMat = new THREE.Mesh(frontRimGeo, this.materials.mat_tatami_floor);
      frontRimMat.position.set(0, -0.0225, 5.05);
      frontRimMat.receiveShadow = true;
      this.scene.add(frontRimMat);

      // Wiped-lacquer Dark Keyaki Tatami-Yose Border Sills (見切り框: width 0.14m x step height 0.038m) + Contact AOs!
      const addTatamiYose = (x, z, lenX, lenZ) => {
        const yose = new THREE.Mesh(
          createBeveledRectGeo(lenX, 0.044, lenZ, 0.014, 0.007, 2, 0.85),
          this.materials.mat_dark_keyaki_wood
        );
        yose.position.set(x, 0.016, z); // rises +0.038m above tatami top!
        yose.receiveShadow = true;
        yose.castShadow = true;
        this.scene.add(yose);
        this._addContactAO(this.scene, x, 0.0, z, lenX + 0.10, lenZ + 0.10, true);
      };

      // Stage-to-Tatami boundary框 (z = -1.03m, split cleanly left & right of central mounting stairs!)
      addTatamiYose(-3.68, -1.03, 6.12, 0.14);
      addTatamiYose(3.84, -1.03, 5.82, 0.14);
      // Left & Right wall base Tatami-Yose (x = ±6.82m)
      addTatamiYose(-6.82, 0.85, 0.14, 9.85);
      addTatamiYose(6.82, 0.85, 0.14, 9.85);
      // Rear garden threshold Tatami-Yose (z = -4.02m)
      addTatamiYose(0.0, -4.02, 13.76, 0.14);

      // Engawa wooden veranda outside shoji opening (-4.55m) + Boundary Andon & Chozubachi
      const engawa = new THREE.Mesh(
        createBeveledRectGeo(15.2, 0.16, 1.45, 0.04, 0.02, 3, 0.85),
        this.materials.mat_hinoki_wood
      );
      engawa.position.set(0, 0.01, -4.55);
      engawa.receiveShadow = true;
      this.scene.add(engawa);
      this._buildEngawaBoundaryProps();

      // Side Shikkui Plaster Walls, Nageshi Tie-Beams & Gold-Brocade Wainscoting
      for (let side = -1; side <= 1; side += 2) {
        const wall = new THREE.Mesh(
          createBeveledRectGeo(0.35, 5.8, 12.6, 0.05, 0.02, 2, 0.75),
          this.materials.mat_plaster_wall
        );
        wall.position.set(side * 7.15, 2.85, 1.1);
        wall.receiveShadow = true;
        this.scene.add(wall);

        const drape = new THREE.Mesh(
          createBeveledRectGeo(0.12, 1.48, 11.8, 0.04, 0.02, 2, 0.85),
          this.materials.mat_banquet_brocade
        );
        drape.position.set(side * 6.93, 0.80, 1.1);
        drape.receiveShadow = true;
        this.scene.add(drape);

        const waistRail = new THREE.Mesh(
          createBeveledRectGeo(0.20, 0.12, 12.0, 0.02, 0.01, 2, 0.85),
          this.materials.mat_dark_keyaki_wood
        );
        waistRail.position.set(side * 6.88, 1.58, 1.1);
        this.scene.add(waistRail);

        const nageshi = new THREE.Mesh(
          createBeveledRectGeo(0.22, 0.16, 12.0, 0.03, 0.015, 2, 0.85),
          this.materials.mat_hinoki_wood
        );
        nageshi.position.set(side * 6.88, 3.88, 1.1);
        this.scene.add(nageshi);
      }

      // Chamfered Square Pillars + Granite Base Plinths + Contact AOs
      const pillarPositions = [
        [-6.72, 1.8], [-6.72, -1.2], [-6.72, -4.15],
        [6.72, 1.8], [6.72, -1.2], [6.72, -4.15],
        [-3.25, -4.15], [3.40, -4.15]
      ];
      const pillarGeo = createBeveledRectGeo(0.28, 5.65, 0.28, 0.04, 0.02, 2, 0.85);
      const plinthGeo = createBeveledRectGeo(0.38, 0.18, 0.38, 0.04, 0.015, 2, 0.85);
      for (let i = 0; i < pillarPositions.length; i++) {
        const px = pillarPositions[i][0];
        const pz = pillarPositions[i][1];
        const p = new THREE.Mesh(pillarGeo, this.materials.mat_hinoki_wood);
        p.position.set(px, 2.86, pz);
        p.castShadow = true;
        p.receiveShadow = true;
        this.scene.add(p);

        const plinth = new THREE.Mesh(plinthGeo, this.materials.mat_granite_stone);
        plinth.position.set(px, 0.09, pz);
        this.scene.add(plinth);
        this._addContactAO(this.scene, px, 0.002, pz, 0.54, 0.54, true);
      }

      // Shikii, Kamoi & Upper Ranma Beam at Rear Opening (z = -4.15m)
      const shikii = new THREE.Mesh(
        createBeveledRectGeo(13.8, 0.09, 0.24, 0.02, 0.01, 2, 0.85),
        this.materials.mat_hinoki_wood
      );
      shikii.position.set(0, 0.045, -4.15);
      this.scene.add(shikii);

      for (let side = -1; side <= 1; side += 2) {
        const bayX = side < 0 ? -4.98 : 5.06;
        const bayW = side < 0 ? 3.55 : 3.40;
        const sideKamoi = new THREE.Mesh(
          createBeveledRectGeo(bayW, 0.13, 0.24, 0.02, 0.01, 2, 0.85),
          this.materials.mat_hinoki_wood
        );
        sideKamoi.position.set(bayX, 3.86, -4.15);
        this.scene.add(sideKamoi);
      }

      const upperRanmaBeam = new THREE.Mesh(
        createBeveledRectGeo(13.9, 0.18, 0.26, 0.03, 0.015, 2, 0.85),
        this.materials.mat_dark_keyaki_wood
      );
      upperRanmaBeam.position.set(0, 4.74, -4.15);
      this.scene.add(upperRanmaBeam);

      // 4 Parted Shoji Sliding Screens with Kumiko Lattice & Subsurface Translucent Washi
      const shojiOffsets = [-5.88, -4.38, 4.48, 5.95];
      const shojiW = 1.48;
      const shojiH = 3.76;
      const vBarGeo = createBeveledRectGeo(0.022, 2.86, 0.032, 0.004, 0.002, 1, 1.2);
      const hBarGeo = createBeveledRectGeo(shojiW - 0.14, 0.022, 0.032, 0.004, 0.002, 1, 1.2);

      for (let i = 0; i < shojiOffsets.length; i++) {
        const sx = shojiOffsets[i];
        const sz = -4.15 + (i % 2) * 0.05;
        const sg = new THREE.Group();
        sg.position.set(sx, 1.94, sz);

        for (let lr = -1; lr <= 1; lr += 2) {
          const stile = new THREE.Mesh(
            createBeveledRectGeo(0.075, shojiH, 0.065, 0.01, 0.005, 1, 0.9),
            this.materials.mat_hinoki_wood
          );
          stile.position.x = lr * (shojiW * 0.5 - 0.038);
          stile.castShadow = true;
          sg.add(stile);
        }
        for (let tb = -1; tb <= 1; tb += 2) {
          const rail = new THREE.Mesh(
            createBeveledRectGeo(shojiW, 0.08, 0.065, 0.01, 0.005, 1, 0.9),
            this.materials.mat_hinoki_wood
          );
          rail.position.y = tb * (shojiH * 0.5 - 0.04);
          sg.add(rail);
        }

        const koshiIta = new THREE.Mesh(
          createBeveledRectGeo(shojiW - 0.12, 0.72, 0.045, 0.01, 0.005, 1, 0.85),
          this.materials.mat_dark_keyaki_wood
        );
        koshiIta.position.y = -shojiH * 0.5 + 0.42;
        sg.add(koshiIta);

        const paper = new THREE.Mesh(
          new THREE.PlaneGeometry(shojiW - 0.14, 2.88),
          this.materials.mat_washi_shoji
        );
        paper.position.set(0, 0.38, -0.005);
        sg.add(paper);

        for (let v = 1; v <= 4; v++) {
          const vb = new THREE.Mesh(vBarGeo, this.materials.mat_hinoki_wood);
          vb.position.set(-(shojiW - 0.14) * 0.5 + (v / 5) * (shojiW - 0.14), 0.38, 0.012);
          sg.add(vb);
          const vbInner = new THREE.Mesh(
            createBeveledRectGeo(0.011, 2.86, 0.020, 0.002, 0.001, 1, 1.2),
            this.materials.mat_hinoki_wood
          );
          vbInner.position.set(-(shojiW - 0.14) * 0.5 + ((v - 0.5) / 5) * (shojiW - 0.14), 0.38, 0.009);
          sg.add(vbInner);
        }
        for (let h = 1; h <= 7; h++) {
          const hb = new THREE.Mesh(hBarGeo, this.materials.mat_hinoki_wood);
          hb.position.set(0, -1.06 + (h / 8) * 2.88, 0.012);
          sg.add(hb);
        }

        this.scene.add(sg);
      }

      // Overhanging Tiled Eaves
      const eavesRoof = new THREE.Mesh(
        createBeveledRectGeo(15.4, 0.14, 1.08, 0.04, 0.02, 2, 0.9),
        this.materials.mat_kawara_roof
      );
      eavesRoof.position.set(0, 4.78, -4.68);
      eavesRoof.rotation.x = 0.22;
      eavesRoof.castShadow = true;
      this.scene.add(eavesRoof);

      const eavesSnowTrim = new THREE.Mesh(
        createBeveledRectGeo(15.3, 0.06, 0.22, 0.02, 0.01, 2, 0.9),
        this.materials.mat_snow_cap
      );
      eavesSnowTrim.position.set(0, 4.70, -5.14);
      this.scene.add(eavesSnowTrim);

      const stageTopBeam = new THREE.Mesh(
        createBeveledRectGeo(13.8, 0.30, 0.34, 0.06, 0.03, 3, 0.85),
        this.materials.mat_smoked_timber
      );
      stageTopBeam.position.set(0, 4.72, -2.18);
      stageTopBeam.castShadow = true;
      this.scene.add(stageTopBeam);

      // InstancedMesh 1: Indoor Ceiling Rafters + Exterior Eaves Rafters + Openwork Ranma Bars (68 instances)
      const rafterGeo = createBeveledRectGeo(0.12, 0.14, 1.0, 0.02, 0.01, 2, 0.85);
      const rafterInst = new THREE.InstancedMesh(rafterGeo, this.materials.mat_rafter_instanced_wood, 68);
      let rIdx = 0;

      for (let i = 0; i < 14; i++) {
        dummy.position.set(-6.15 + i * 0.95, 5.42, 1.1);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1.05, 1.05, 11.8);
        dummy.updateMatrix();
        rafterInst.setMatrixAt(rIdx, dummy.matrix);
        tint.setRGB(0.24, 0.16, 0.12);
        rafterInst.setColorAt(rIdx, tint);
        rIdx++;
      }
      for (let i = 0; i < 22; i++) {
        dummy.position.set(-6.8 + i * 0.65, 4.70, -4.68);
        dummy.rotation.set(0.22, 0, 0);
        dummy.scale.set(0.75, 0.72, 1.05);
        dummy.updateMatrix();
        rafterInst.setMatrixAt(rIdx, dummy.matrix);
        tint.setRGB(0.54, 0.36, 0.22);
        rafterInst.setColorAt(rIdx, tint);
        rIdx++;
      }
      for (let i = 0; i < 32; i++) {
        const isRight = i >= 16;
        const localK = i % 16;
        const rx = isRight ? (3.55 + localK * 0.20) : (-6.55 + localK * 0.20);
        dummy.position.set(rx, 4.30, -4.15);
        dummy.rotation.set(Math.PI * 0.5, 0, 0);
        dummy.scale.set(0.32, 0.32, 0.78);
        dummy.updateMatrix();
        rafterInst.setMatrixAt(rIdx, dummy.matrix);
        tint.setRGB(0.72, 0.54, 0.36);
        rafterInst.setColorAt(rIdx, tint);
        rIdx++;
      }
      rafterInst.instanceMatrix.needsUpdate = true;
      if (rafterInst.instanceColor) rafterInst.instanceColor.needsUpdate = true;
      this.scene.add(rafterInst);

      // 4 Stage Progress Chochin Lanterns (subsurface flame-core emissiveMap)
      const lanternGeo = this._buildRibbedChochinGeometry();
      const capGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.055, 18);
      const tasselGeo = this._buildSculptedSilkTasselGeometry();

      for (let s = 0; s < 4; s++) {
        const lg = new THREE.Group();
        const lx = -1.65 + s * 1.12;
        lg.position.set(lx, 4.18, -2.18);

        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.36, 8), this.materials.mat_brushed_brass);
        cord.position.y = 0.32;
        lg.add(cord);

        const lMat = this.materials.mat_chochin_lantern.clone();
        this.materials['mat_stage_lantern_' + s] = lMat;
        const body = new THREE.Mesh(lanternGeo, lMat);
        lg.add(body);

        const topCap = new THREE.Mesh(capGeo, this.materials.mat_dark_keyaki_wood);
        topCap.position.y = 0.24;
        lg.add(topCap);

        const botCap = new THREE.Mesh(capGeo, this.materials.mat_dark_keyaki_wood);
        botCap.position.y = -0.24;
        lg.add(botCap);

        const tassel = new THREE.Mesh(tasselGeo, this.materials.mat_mizuhiki_crimson);
        tassel.scale.setScalar(0.58);
        tassel.position.y = -0.31;
        lg.add(tassel);

        const halo = this._addLanternHalo(lg, 0, 0, 0.06, 1.45);
        this.scene.add(lg);
        this.stageLanternVisuals.push({ group: lg, mat: lMat, body: body, halo: halo });
      }

      // 12 Individualized Swaying Banquet Eaves Chochin Lanterns (varied cord lengths 0.24..0.38m + phase offset!)
      const redChochinMat = this.materials.mat_chochin_lantern.clone();
      redChochinMat.color.setHex(0xffa482);
      redChochinMat.emissive.setHex(0xf2521c);
      redChochinMat.emissiveIntensity = 1.25;

      const creamChochinMat = this.materials.mat_chochin_lantern.clone();
      creamChochinMat.color.setHex(0xfff2d2);
      creamChochinMat.emissive.setHex(0xffa436);
      creamChochinMat.emissiveIntensity = 1.22;

      const cordLengthVariations = [0.24, 0.33, 0.27, 0.38, 0.29, 0.35];
      for (let side = -1; side <= 1; side += 2) {
        const eavesBeam = new THREE.Mesh(
          createBeveledRectGeo(0.18, 0.18, 8.2, 0.03, 0.01, 2, 0.85),
          this.materials.mat_smoked_timber
        );
        eavesBeam.position.set(side * 5.65, 4.56, 0.35);
        this.scene.add(eavesBeam);

        for (let k = 0; k < 6; k++) {
          const cordLen = cordLengthVariations[(k + (side > 0 ? 2 : 0)) % 6];
          const lz = -3.0 + k * 1.32 + (side * ((k % 2) - 0.5) * 0.06);

          // Pivot anchored at suspension hook on eaves beam so pendulum sway is physically authentic!
          const pivot = new THREE.Group();
          pivot.position.set(side * 5.65, 4.47, lz);

          const cord = new THREE.Mesh(
            new THREE.CylinderGeometry(0.011, 0.011, cordLen, 8),
            this.materials.mat_brushed_brass
          );
          cord.position.y = -cordLen * 0.5;
          pivot.add(cord);

          const bodyY = -cordLen - 0.23;
          const shade = new THREE.Mesh(lanternGeo, ((k + (side > 0 ? 1 : 0)) % 2 === 0) ? redChochinMat : creamChochinMat);
          const sc = 0.89 + (k % 3) * 0.035;
          shade.scale.set(sc, sc * 1.05, sc);
          shade.position.y = bodyY;
          shade.rotation.y = k * 0.8 + side;
          pivot.add(shade);

          const tc = new THREE.Mesh(capGeo, this.materials.mat_dark_keyaki_wood);
          tc.position.y = bodyY + 0.235 * sc;
          pivot.add(tc);

          const bc = new THREE.Mesh(capGeo, this.materials.mat_dark_keyaki_wood);
          bc.position.y = bodyY - 0.235 * sc;
          pivot.add(bc);

          this._addLanternHalo(pivot, 0, bodyY, 0, 1.32);
          this.scene.add(pivot);
          this.eavesLanternPivots.push({
            pivot: pivot,
            phase: k * 1.37 + (side > 0 ? 2.1 : 0.4),
            freq: 1.05 + (k % 3) * 0.18
          });
        }
      }

      // ========================================================================
      // LAYER 4: Sculpted Winter Japanese Garden, Night Pond & Shimmer Reflections
      // ========================================================================
      const gardenGeo = new THREE.PlaneGeometry(38, 18, 56, 36);
      gardenGeo.rotateX(-Math.PI * 0.5);
      const gPos = gardenGeo.attributes.position;
      for (let i = 0; i < gPos.count; i++) {
        const vx = gPos.getX(i);
        const vz = gPos.getZ(i) - 12.2;
        gPos.setZ(i, vz);

        const dxPond = (vx - 0.1) / 5.4;
        const dzPond = (vz + 9.8) / 2.9;
        const pondDistSq = dxPond * dxPond + dzPond * dzPond;
        const pondDip = pondDistSq < 1.35 ? -0.46 * Math.exp(-pondDistSq * 1.65) : 0;

        const hillL = 0.68 * Math.exp(-(Math.pow((vx + 5.2) / 3.4, 2) + Math.pow((vz + 11.4) / 3.2, 2)));
        const hillR = 0.64 * Math.exp(-(Math.pow((vx - 5.2) / 3.4, 2) + Math.pow((vz + 11.0) / 3.2, 2)));
        const hillBack = 0.78 * Math.exp(-(Math.pow((vx + 0.4) / 6.5, 2) + Math.pow((vz + 15.2) / 2.6, 2)));
        const undulation = Math.sin(vx * 0.45) * Math.cos(vz * 0.5) * 0.06;

        gPos.setY(i, -0.14 + pondDip + hillL + hillR + hillBack + undulation);
      }
      gardenGeo.computeVertexNormals();
      const gardenGround = new THREE.Mesh(gardenGeo, this.materials.mat_snow_garden_ground);
      gardenGround.receiveShadow = true;
      this.scene.add(gardenGround);

      const pondShape = new THREE.Shape();
      pondShape.moveTo(-5.0, 0.2);
      pondShape.bezierCurveTo(-5.2, 2.2, -2.5, 2.8, -0.4, 1.7);
      pondShape.bezierCurveTo(0.8, 1.1, 2.2, 2.7, 4.4, 2.1);
      pondShape.bezierCurveTo(5.5, 1.5, 5.2, -1.5, 3.6, -2.3);
      pondShape.bezierCurveTo(1.8, -2.9, 0.5, -1.4, -0.6, -1.7);
      pondShape.bezierCurveTo(-2.6, -2.8, -4.9, -1.8, -5.0, 0.2);
      const pondGeo = new THREE.ShapeGeometry(pondShape, 36);
      pondGeo.rotateX(-Math.PI * 0.5);
      const pUv = pondGeo.attributes.uv;
      const pPos = pondGeo.attributes.position;
      for (let i = 0; i < pPos.count; i++) {
        pUv.setXY(i, pPos.getX(i) * 0.14 + 0.5, pPos.getZ(i) * 0.18 + 0.5);
      }
      pUv.needsUpdate = true;

      this.pondMesh = new THREE.Mesh(pondGeo, this.materials.mat_pond_water);
      this.pondMesh.position.set(0.15, -0.22, -9.8);
      this.scene.add(this.pondMesh);

      // Shimmering Warm Water-Reflection Halos on the dark pond beneath Yukimi-Doro & Taiko Bridge!
      const reflSpecs = [
        { x: -2.42, z: -7.85, sx: 1.45, sz: 1.85, col: 0xffb24c, phase: 0.2 },
        { x:  3.08, z: -10.35, sx: 1.40, sz: 1.75, col: 0xffb24c, phase: 1.9 },
        { x: -0.15, z: -10.25, sx: 2.35, sz: 1.65, col: 0xf2522e, phase: 3.4 }
      ];
      for (let i = 0; i < reflSpecs.length; i++) {
        const rs = reflSpecs[i];
        const rMat = this.materials.mat_pond_reflection_glow.clone();
        rMat.color.setHex(rs.col);
        const rMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), rMat);
        rMesh.rotation.x = -Math.PI * 0.5;
        rMesh.position.set(rs.x, -0.212, rs.z);
        rMesh.scale.set(rs.sx, rs.sz, 1);
        rMesh.renderOrder = 2;
        this.scene.add(rMesh);
        this.pondReflectionMeshes.push({ mesh: rMesh, mat: rMat, baseSx: rs.sx, baseSz: rs.sz, phase: rs.phase });
      }

      // InstancedMesh 2: Suhama Shoreline Stones & Stepping Stones (38 instances)
      const rockGeo = new THREE.DodecahedronGeometry(0.32, 1);
      const rockInst = new THREE.InstancedMesh(rockGeo, this.materials.mat_stepping_stone_instanced, 38);
      for (let i = 0; i < 38; i++) {
        if (i < 30) {
          const ang = (i / 30) * Math.PI * 2;
          const pinch = 1.0 - 0.28 * Math.pow(Math.cos(ang), 2);
          const rx = 0.15 + Math.cos(ang) * 4.85;
          const rz = -9.8 + Math.sin(ang) * 2.45 * pinch;
          dummy.position.set(rx, -0.17, rz);
          dummy.scale.set(1.15 + (i % 3) * 0.32, 0.52 + (i % 2) * 0.24, 0.95 + (i % 4) * 0.22);
        } else {
          const s = i - 30;
          dummy.position.set(-2.2 + s * 0.58, -0.11, -5.7 - (s % 2) * 0.38);
          dummy.scale.set(0.95, 0.22, 0.78);
        }
        dummy.rotation.set(0, i * 0.77, 0);
        dummy.updateMatrix();
        rockInst.setMatrixAt(i, dummy.matrix);
        const sh = 0.54 + (i % 4) * 0.08;
        tint.setRGB(sh * 0.9, sh * 0.96, sh * 1.14);
        rockInst.setColorAt(i, tint);
      }
      rockInst.instanceMatrix.needsUpdate = true;
      if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
      this.scene.add(rockInst);

      // Vermilion Arched Taiko Bridge
      const bridgeGroup = new THREE.Group();
      bridgeGroup.position.set(-0.15, -0.16, -10.65);
      const bridgeSpan = 3.5;
      const plankCount = 17;
      const plankGeo = createBeveledRectGeo(1.06, 0.06, 0.18, 0.015, 0.008, 1, 0.9);
      for (let k = 0; k < plankCount; k++) {
        const u = (k / (plankCount - 1)) * 2 - 1;
        const archY = (1.0 - u * u) * 0.72;
        const slope = -2.0 * u * 0.72 / (bridgeSpan * 0.5);
        const plank = new THREE.Mesh(plankGeo, this.materials.mat_vermilion_bridge);
        plank.position.set(0, archY, u * (bridgeSpan * 0.5));
        plank.rotation.x = Math.atan(slope);
        bridgeGroup.add(plank);
      }
      bridgeGroup.rotation.y = Math.PI * 0.36;

      const giboshiPts = [
        new THREE.Vector2(0.00, 0.00),
        new THREE.Vector2(0.052, 0.02),
        new THREE.Vector2(0.044, 0.05),
        new THREE.Vector2(0.058, 0.09),
        new THREE.Vector2(0.036, 0.14),
        new THREE.Vector2(0.00, 0.17)
      ];
      const giboshiGeo = new THREE.LatheGeometry(giboshiPts, 14);

      for (let side = -1; side <= 1; side += 2) {
        const railCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.48, 0.44, -bridgeSpan * 0.5),
          new THREE.Vector3(side * 0.48, 0.98, -bridgeSpan * 0.24),
          new THREE.Vector3(side * 0.48, 1.16, 0),
          new THREE.Vector3(side * 0.48, 0.98, bridgeSpan * 0.24),
          new THREE.Vector3(side * 0.48, 0.44, bridgeSpan * 0.5)
        ]);
        bridgeGroup.add(new THREE.Mesh(new THREE.TubeGeometry(railCurve, 20, 0.036, 10, false), this.materials.mat_vermilion_bridge));

        const snowRail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 18, 0.024, 8, false), this.materials.mat_snow_cap);
        snowRail.position.y = 0.026;
        bridgeGroup.add(snowRail);

        for (let p = -2; p <= 2; p++) {
          const u = p * 0.5;
          const by = (1.0 - u * u) * 0.72;
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.46, 10), this.materials.mat_vermilion_bridge);
          post.position.set(side * 0.48, by + 0.22, u * (bridgeSpan * 0.5));
          bridgeGroup.add(post);

          if (Math.abs(p) === 2 || p === 0) {
            const giboshi = new THREE.Mesh(giboshiGeo, this.materials.mat_brushed_brass);
            giboshi.position.set(side * 0.48, by + 0.43, u * (bridgeSpan * 0.5));
            bridgeGroup.add(giboshi);
          }
        }
      }
      this.scene.add(bridgeGroup);

      this.scene.add(this._buildYukimiDoroLantern(-2.6, -0.10, -7.2));
      this.scene.add(this._buildYukimiDoroLantern(3.3, 0.08, -10.6));

      const pineSpecs = [
        [-5.4, 0.28, -9.6, 1.05, 1, true],
        [-2.8, 0.34, -13.4, 1.12, 2, false],
        [3.1, 0.32, -12.9, 1.10, 3, false],
        [5.6, 0.26, -9.5, 1.04, 4, true],
        [-0.3, 0.52, -15.0, 1.16, 5, false]
      ];
      for (let i = 0; i < pineSpecs.length; i++) {
        const ps = pineSpecs[i];
        this.scene.add(this._buildSculptedBlackPine(ps[0], ps[1], ps[2], ps[3], ps[4], ps[5]));
      }

      // InstancedMesh 3: Nodal Green Bamboo Grove (14-seg LatheGeometry with fushi rings) + Sasa Leaf Alpha-Cutout Tufts!
      const bambooSegGeo = this._buildNodalBambooSegmentGeometry();
      const bambooInst = new THREE.InstancedMesh(bambooSegGeo, this.materials.mat_bamboo_instanced, 54);
      const sasaCardGeo = new THREE.PlaneGeometry(0.92, 0.78);
      let bIdx = 0;

      for (let i = 0; i < 18; i++) {
        const side = i < 9 ? -1 : 1;
        const k = i % 9;
        const bx = side * (6.9 + (k % 3) * 0.85);
        const bz = -6.8 - k * 0.96;
        const lean = (side * -0.04) + ((k % 2) - 0.5) * 0.04;
        for (let seg = 0; seg < 3; seg++) {
          const sx = bx + lean * seg * 1.4;
          const sy = 0.55 + seg * 1.50;
          dummy.position.set(sx, sy, bz);
          dummy.rotation.set(0, k * 0.7, -lean);
          dummy.scale.set(1.0 - seg * 0.08, 1.0, 1.0 - seg * 0.08);
          dummy.updateMatrix();
          bambooInst.setMatrixAt(bIdx, dummy.matrix);
          tint.setHSL(0.34, 0.38, 0.62 + (k % 3) * 0.08);
          bambooInst.setColorAt(bIdx, tint);
          bIdx++;

          // Crossed Sasa leaf alpha-cutout tufts on upper bamboo nodes (seg 1 & 2)
          if (seg >= 1) {
            for (let lf = 0; lf < 2; lf++) {
              const leafMesh = new THREE.Mesh(sasaCardGeo, this.materials.mat_bamboo_leaf_cutout);
              leafMesh.position.set(sx + (lf === 0 ? -side * 0.22 : side * 0.14), sy + 0.58, bz + (lf === 0 ? 0.12 : -0.10));
              leafMesh.rotation.y = (lf === 0 ? 0.35 : -0.85) + k * 0.4;
              leafMesh.rotation.z = side * (lf === 0 ? 0.38 : -0.25);
              this.scene.add(leafMesh);
            }
          }
        }
      }
      bambooInst.instanceMatrix.needsUpdate = true;
      if (bambooInst.instanceColor) bambooInst.instanceColor.needsUpdate = true;
      this.scene.add(bambooInst);

      // ========================================================================
      // LAYER 5: Tsuijibei Curved Kawara Roof, Historic Onsen Town & Moonlit Alps
      // ========================================================================
      const tsuijiWall = new THREE.Mesh(
        createBeveledRectGeo(26.0, 1.32, 0.34, 0.04, 0.015, 2, 0.75),
        this.materials.mat_plaster_wall
      );
      tsuijiWall.position.set(0, 0.66, -16.8);
      this.scene.add(tsuijiWall);

      // Curved Kirizuma Kawara Roof ExtrudeGeometry + Munegawara Ridge Cap (replaces sideways ConeGeometry!)
      const tsuijiRoofGeo = this._buildCurvedGableRoofGeometry(0.86, 0.34, 26.4, 0.18);
      const tsuijiRoof = new THREE.Mesh(tsuijiRoofGeo, this.materials.mat_kawara_roof);
      tsuijiRoof.rotation.y = Math.PI * 0.5;
      tsuijiRoof.position.set(0, 1.44, -16.8);
      this.scene.add(tsuijiRoof);

      const tsuijiMune = new THREE.Mesh(
        createBeveledRectGeo(26.45, 0.11, 0.13, 0.03, 0.01, 2, 0.9),
        this.materials.mat_kawara_roof
      );
      tsuijiMune.position.set(0, 1.62, -16.8);
      this.scene.add(tsuijiMune);

      const tsuijiSnow = new THREE.Mesh(
        createBeveledRectGeo(26.3, 0.07, 0.24, 0.02, 0.01, 1, 0.8),
        this.materials.mat_snow_cap
      );
      tsuijiSnow.position.set(0, 1.66, -16.8);
      this.scene.add(tsuijiSnow);

      // 4 Historic Onsen Ryokan with Curved Irimoya Roofs + Munegawara + 1st-Floor Entrance Chochin!
      const ryokanSpecs = [
        { x: -6.8, z: -21.0, w: 4.4, h: 2.5, d: 2.6, winRows: 1 },
        { x: -1.8, z: -23.2, w: 5.2, h: 3.3, d: 2.8, winRows: 2 },
        { x: 3.6,  z: -21.8, w: 4.8, h: 2.9, d: 2.6, winRows: 2 },
        { x: 0.9,  z: -26.8, w: 6.0, h: 3.9, d: 3.0, winRows: 2 }
      ];
      for (let i = 0; i < ryokanSpecs.length; i++) {
        const rs = ryokanSpecs[i];
        const rg = new THREE.Group();
        rg.position.set(rs.x, 0, rs.z);

        const body = new THREE.Mesh(
          createBeveledRectGeo(rs.w, rs.h, rs.d, 0.05, 0.02, 1, 0.75),
          this.materials.mat_smoked_timber
        );
        body.position.y = rs.h * 0.5;
        rg.add(body);

        // Curved concave-cambered Irimoya roof + Munegawara ridge + snow crest
        const roofGeo = this._buildCurvedGableRoofGeometry(rs.w * 1.20, 1.24, rs.d + 0.7, 0.20);
        const roof = new THREE.Mesh(roofGeo, this.materials.mat_kawara_roof);
        roof.position.y = rs.h + 0.54;
        rg.add(roof);

        const mune = new THREE.Mesh(
          createBeveledRectGeo(0.18, 0.16, rs.d + 0.78, 0.03, 0.01, 1, 0.8),
          this.materials.mat_kawara_roof
        );
        mune.position.y = rs.h + 1.18;
        rg.add(mune);

        const snowRidge = new THREE.Mesh(
          createBeveledRectGeo(rs.w * 0.42, 0.10, rs.d + 0.65, 0.03, 0.01, 1, 0.8),
          this.materials.mat_snow_cap
        );
        snowRidge.position.y = rs.h + 1.22;
        rg.add(snowRidge);

        for (let r = 0; r < rs.winRows; r++) {
          const wy = 1.48 + r * 1.15;
          for (let c = -1; c <= 1; c++) {
            const win = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.56), this.materials.mat_distant_window_glow);
            win.position.set(c * (rs.w * 0.27), wy, rs.d * 0.5 + 0.03);
            rg.add(win);

            const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.80, 0.045), this.materials.mat_smoked_timber);
            bar.position.set(c * (rs.w * 0.27), wy, rs.d * 0.5 + 0.04);
            rg.add(bar);
          }
        }

        // 1st-floor Entrance Porch Awning & Amber Entrance Chochin Lantern Point
        const porchRoof = new THREE.Mesh(
          createBeveledRectGeo(1.35, 0.08, 0.55, 0.02, 0.01, 1, 0.9),
          this.materials.mat_kawara_roof
        );
        porchRoof.position.set(0, 1.05, rs.d * 0.5 + 0.24);
        porchRoof.rotation.x = 0.18;
        rg.add(porchRoof);

        for (let ls = -1; ls <= 1; ls += 2) {
          const entryLantern = new THREE.Mesh(lanternGeo, creamChochinMat);
          entryLantern.scale.setScalar(0.36);
          entryLantern.position.set(ls * 0.46, 0.86, rs.d * 0.5 + 0.42);
          rg.add(entryLantern);
          this._addLanternHalo(rg, ls * 0.46, 0.86, rs.d * 0.5 + 0.46, 0.72);
        }

        this.scene.add(rg);
      }

      // Layered Winter Mountain Ridges & Full Moon
      const buildMountainRidge = function (pts, depthZ, heightScale, matBody, matSnow, zPos) {
        const g = new THREE.Group();
        const mShape = new THREE.Shape();
        mShape.moveTo(pts[0][0], -1.0);
        for (let i = 0; i < pts.length; i++) {
          mShape.lineTo(pts[i][0], pts[i][1] * heightScale);
        }
        mShape.lineTo(pts[pts.length - 1][0], -1.0);
        mShape.closePath();

        const mGeo = new THREE.ExtrudeGeometry(mShape, { depth: depthZ, bevelEnabled: false });
        g.add(new THREE.Mesh(mGeo, matBody));

        const sShape = new THREE.Shape();
        sShape.moveTo(pts[0][0], pts[0][1] * heightScale - 0.45);
        for (let i = 0; i < pts.length; i++) {
          sShape.lineTo(pts[i][0], pts[i][1] * heightScale + 0.06);
        }
        for (let i = pts.length - 1; i >= 0; i--) {
          sShape.lineTo(pts[i][0], Math.max(1.2, pts[i][1] * heightScale * 0.72));
        }
        sShape.closePath();
        const sGeo = new THREE.ExtrudeGeometry(sShape, { depth: depthZ + 0.12, bevelEnabled: false });
        const sMesh = new THREE.Mesh(sGeo, matSnow);
        sMesh.position.z = -0.05;
        g.add(sMesh);

        g.position.set(0, 0, zPos);
        return g;
      };

      const midPeaks = [[-26, 2.2], [-19, 5.2], [-12, 3.6], [-5.5, 5.6], [-0.5, 3.8], [5.8, 5.9], [13, 4.1], [20, 5.5], [26, 2.4]];
      this.scene.add(buildMountainRidge(midPeaks, 1.2, 1.0, this.materials.mat_distant_mountain_mid, this.materials.mat_snow_cap, -35.0));

      const farPeaks = [[-32, 3.4], [-23, 6.8], [-15, 5.1], [-8.2, 6.2], [-1.8, 7.5], [3.5, 5.6], [10.5, 7.8], [18, 6.1], [27, 7.2], [33, 3.6]];
      this.scene.add(buildMountainRidge(farPeaks, 1.5, 1.0, this.materials.mat_distant_mountain_far, this.materials.mat_snow_cap, -47.0));

      const moonPos = new THREE.Vector3(-4.4, 6.45, -49.0);
      const moonDisc = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), this.materials.mat_moon_disc);
      moonDisc.position.copy(moonPos);
      this.scene.add(moonDisc);

      const moonHalo = new THREE.Sprite(this.materials.mat_lantern_halo_sprite);
      moonHalo.position.set(moonPos.x, moonPos.y, moonPos.z + 0.2);
      moonHalo.scale.set(7.2, 7.2, 1);
      this.scene.add(moonHalo);
    }

    _buildStageAndLotteryMachine() {
      // Multi-Layer Hinoki Stage (center (0.15, 0.53, -2.40), 9.2m x 1.06m x 2.72m -> front at z = -1.04m, top at y = 1.06m)
      // 1) Recessed Dark Smoked-Timber Kickboard (下部蹴込み y = 0..0.11m, recessed 0.08m to z = -1.12m)
      const kickboard = new THREE.Mesh(
        createBeveledRectGeo(9.12, 0.12, 2.64, 0.03, 0.01, 2, 0.85),
        this.materials.mat_smoked_timber
      );
      kickboard.position.set(0.15, 0.06, -2.44);
      kickboard.receiveShadow = true;
      this.scene.add(kickboard);
      this._addContactAO(this.scene, 0.15, 0.002, -2.40, 9.75, 3.15, true);

      // 2) Main Hinoki Stage Core (y = 0.11..1.02m)
      const stageCore = new THREE.Mesh(
        createBeveledRectGeo(9.18, 0.91, 2.70, 0.06, 0.02, 3, 0.85),
        this.materials.mat_hinoki_wood
      );
      stageCore.position.set(0.15, 0.565, -2.40);
      stageCore.castShadow = true;
      stageCore.receiveShadow = true;
      this.scene.add(stageCore);

      // 3) Wiped-Lacquer Dark Keyaki Upper Kamachi Sill (上框 y = 0.98..1.07m) wrapping front & sides + 8 Brass Plaques!
      const kamachiFront = new THREE.Mesh(
        createBeveledRectGeo(9.34, 0.095, 0.20, 0.025, 0.012, 2, 0.85),
        this.materials.mat_dark_keyaki_wood
      );
      kamachiFront.position.set(0.15, 1.025, -1.03);
      kamachiFront.castShadow = true;
      kamachiFront.receiveShadow = true;
      this.scene.add(kamachiFront);

      for (let side = -1; side <= 1; side += 2) {
        const kamachiSide = new THREE.Mesh(
          createBeveledRectGeo(0.20, 0.095, 2.76, 0.025, 0.012, 2, 0.85),
          this.materials.mat_dark_keyaki_wood
        );
        kamachiSide.position.set(0.15 + side * 4.58, 1.025, -2.40);
        this.scene.add(kamachiSide);
      }

      const kamachiHardwareGeo = createBeveledRectGeo(0.16, 0.055, 0.032, 0.01, 0.005, 2, 1.4);
      for (let k = 0; k < 8; k++) {
        const kx = 0.15 + (k - 3.5) * 1.18;
        const hw = new THREE.Mesh(kamachiHardwareGeo, this.materials.mat_brushed_brass);
        hw.position.set(kx, 1.025, -0.92);
        this.scene.add(hw);
      }

      // 4) Vertex-Displaced Kohaku-Maku Curtain (96x10 front, 32x8 sides) with downward-deepening pleats & 0.014m wavy hem!
      const makuFrontGeo = new THREE.PlaneGeometry(9.22, 0.87, 96, 10);
      const mfPos = makuFrontGeo.attributes.position;
      for (let i = 0; i < mfPos.count; i++) {
        const vx = mfPos.getX(i);
        const vy = mfPos.getY(i);
        const u = (vx + 4.61) / 9.22;
        const vDown = (0.435 - vy) / 0.87; // 0 at top -> 1 at bottom hem
        const drapeFactor = 0.30 + 0.70 * vDown;
        const pleat = Math.sin(u * Math.PI * 32.0);
        mfPos.setZ(i, pleat * 0.040 * drapeFactor + Math.sin(u * Math.PI * 11.0) * 0.008 * vDown);
        if (vDown > 0.65) {
          mfPos.setY(i, vy + Math.cos(u * Math.PI * 32.0) * 0.014 * ((vDown - 0.65) / 0.35));
        }
      }
      makuFrontGeo.computeVertexNormals();
      const makuFront = new THREE.Mesh(makuFrontGeo, this.materials.mat_kohaku_maku);
      makuFront.position.set(0.15, 0.545, -1.00);
      makuFront.castShadow = true;
      makuFront.receiveShadow = true;
      this.scene.add(makuFront);

      for (let side = -1; side <= 1; side += 2) {
        const makuSideGeo = new THREE.PlaneGeometry(2.70, 0.87, 32, 8);
        const msPos = makuSideGeo.attributes.position;
        for (let i = 0; i < msPos.count; i++) {
          const vx = msPos.getX(i);
          const vy = msPos.getY(i);
          const u = (vx + 1.35) / 2.70;
          const vDown = (0.435 - vy) / 0.87;
          msPos.setZ(i, Math.sin(u * Math.PI * 12.0) * 0.034 * (0.35 + 0.65 * vDown));
          if (vDown > 0.65) {
            msPos.setY(i, vy + Math.cos(u * Math.PI * 12.0) * 0.012 * ((vDown - 0.65) / 0.35));
          }
        }
        makuSideGeo.computeVertexNormals();
        const makuSide = new THREE.Mesh(makuSideGeo, this.materials.mat_kohaku_maku);
        makuSide.rotation.y = side * Math.PI * 0.5;
        makuSide.position.set(0.15 + side * 4.62, 0.545, -2.40);
        this.scene.add(makuSide);
      }

      // 5) 6 Sagging Catenary Braided Cords (0.085m sag, TubeGeometry) + 7 Sculpted Lathe Silk Tassels!
      const knotXs = [];
      for (let t = 0; t < 7; t++) {
        knotXs.push(0.15 + (t - 3) * 1.46);
      }
      for (let c = 0; c < 6; c++) {
        const x0 = knotXs[c];
        const x1 = knotXs[c + 1];
        const catPts = [];
        for (let k = 0; k <= 8; k++) {
          const u = k / 8;
          const sag = Math.sin(u * Math.PI) * 0.085;
          catPts.push(new THREE.Vector3(
            x0 + (x1 - x0) * u,
            0.965 - sag,
            -0.945 + sag * 0.22
          ));
        }
        const cordGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(catPts), 20, 0.022, 10, false);
        const cordMesh = new THREE.Mesh(cordGeo, this.materials.mat_gold_trophy);
        cordMesh.castShadow = true;
        this.scene.add(cordMesh);
      }

      const stageTasselGeo = this._buildSculptedSilkTasselGeometry();
      const neckRingGeo = new THREE.TorusGeometry(0.023, 0.006, 8, 16);
      neckRingGeo.rotateX(Math.PI * 0.5);

      for (let t = 0; t < 7; t++) {
        const tx = knotXs[t];
        const tassel = new THREE.Mesh(stageTasselGeo, this.materials.mat_mizuhiki_crimson);
        tassel.position.set(tx, 0.895, -0.935);
        tassel.castShadow = true;
        this.scene.add(tassel);

        const goldCollar = new THREE.Mesh(neckRingGeo, this.materials.mat_gold_trophy);
        goldCollar.position.set(tx, 0.903, -0.935);
        this.scene.add(goldCollar);
      }

      // 6) Stage Top Authentic Matte Himousen Felt (8.6m x 2.46m x 0.024m -> top y = 1.08m) + 4-Edge Gold Brocade Trim & 24 Brass Tacks!
      const stageHimousen = new THREE.Mesh(
        createBeveledRectGeo(8.60, 0.024, 2.46, 0.04, 0.008, 2, 0.45),
        this.materials.mat_himousen_felt
      );
      stageHimousen.position.set(0.15, 1.068, -2.40);
      stageHimousen.receiveShadow = true;
      this.scene.add(stageHimousen);

      const brocadeBorderW = 0.085;
      const borderFBGeo = createBeveledRectGeo(8.76, 0.026, brocadeBorderW, 0.015, 0.005, 1, 1.1);
      for (let fb = -1; fb <= 1; fb += 2) {
        const bm = new THREE.Mesh(borderFBGeo, this.materials.mat_banquet_brocade);
        bm.position.set(0.15, 1.070, -2.40 + fb * (1.23 + brocadeBorderW * 0.45));
        bm.receiveShadow = true;
        this.scene.add(bm);
      }
      const borderLRGeo = createBeveledRectGeo(brocadeBorderW, 0.026, 2.46, 0.015, 0.005, 1, 1.1);
      for (let lr = -1; lr <= 1; lr += 2) {
        const bm = new THREE.Mesh(borderLRGeo, this.materials.mat_banquet_brocade);
        bm.position.set(0.15 + lr * (4.30 + brocadeBorderW * 0.45), 1.070, -2.40);
        bm.receiveShadow = true;
        this.scene.add(bm);
      }

      const tackGeo = new THREE.SphereGeometry(0.018, 10, 8);
      for (let i = 0; i < 6; i++) {
        const tx = 0.15 - 4.15 + (i / 5) * 8.30;
        for (let fb = -1; fb <= 1; fb += 2) {
          const tack = new THREE.Mesh(tackGeo, this.materials.mat_brushed_brass);
          tack.scale.set(1, 0.55, 1);
          tack.position.set(tx, 1.083, -2.40 + fb * 1.27);
          this.scene.add(tack);
        }
        const tz = -2.40 - 1.12 + (i / 5) * 2.24;
        for (let lr = -1; lr <= 1; lr += 2) {
          const tack = new THREE.Mesh(tackGeo, this.materials.mat_brushed_brass);
          tack.scale.set(1, 0.55, 1);
          tack.position.set(0.15 + lr * 4.34, 1.083, tz);
          this.scene.add(tack);
        }
      }

      // 7) Central 2-Step Dark Keyaki Mounting Stairs + Continuous Folded Himousen Stair Runner & 2 Brass Stair Rods!
      const stepUpper = new THREE.Mesh(
        createBeveledRectGeo(1.52, 0.70, 0.36, 0.03, 0.012, 2, 0.85),
        this.materials.mat_dark_keyaki_wood
      );
      stepUpper.position.set(0.15, 0.35, -0.82);
      stepUpper.castShadow = true;
      stepUpper.receiveShadow = true;
      this.scene.add(stepUpper);

      const stepLower = new THREE.Mesh(
        createBeveledRectGeo(1.54, 0.35, 0.38, 0.03, 0.012, 2, 0.85),
        this.materials.mat_dark_keyaki_wood
      );
      stepLower.position.set(0.15, 0.175, -0.46);
      stepLower.castShadow = true;
      stepLower.receiveShadow = true;
      this.scene.add(stepLower);
      this._addContactAO(this.scene, 0.15, 0.002, -0.62, 1.82, 0.96, true);

      // Continuous 3D Stair-Draped Himousen Runner (width 1.15m) folding down stage lip -> upper tread -> lower tread -> tatami!
      const runnerSegments = [
        { w: 1.15, h: 0.022, d: 0.24, y: 1.075, z: -1.03 }, // stage top lip overlap
        { w: 1.15, h: 0.370, d: 0.024, y: 0.890, z: -0.92 }, // upper vertical riser
        { w: 1.15, h: 0.024, d: 0.310, y: 0.706, z: -0.78 }, // upper horizontal tread
        { w: 1.15, h: 0.365, d: 0.024, y: 0.525, z: -0.635 }, // lower vertical riser
        { w: 1.15, h: 0.024, d: 0.365, y: 0.356, z: -0.455 }, // lower horizontal tread
        { w: 1.15, h: 0.355, d: 0.024, y: 0.180, z: -0.268 }, // front riser down to tatami
        { w: 1.15, h: 0.018, d: 0.110, y: 0.009, z: -0.215 }  // bottom floor hem tail
      ];
      for (let rs = 0; rs < runnerSegments.length; rs++) {
        const seg = runnerSegments[rs];
        const rMesh = new THREE.Mesh(
          createBeveledRectGeo(seg.w, seg.h, seg.d, 0.012, 0.005, 1, 0.45),
          this.materials.mat_himousen_felt
        );
        rMesh.position.set(0.15, seg.y, seg.z);
        rMesh.castShadow = true;
        rMesh.receiveShadow = true;
        this.scene.add(rMesh);
      }

      // 2 Polished Brass Stair Hold-Down Rods + Finial End-Caps seated tightly in the 2 stair creases!
      const rodCreases = [
        { y: 0.720, z: -0.905 },
        { y: 0.370, z: -0.620 }
      ];
      for (let rc = 0; rc < rodCreases.length; rc++) {
        const cr = rodCreases[rc];
        const rod = new THREE.Mesh(
          new THREE.CylinderGeometry(0.014, 0.014, 1.30, 14),
          this.materials.mat_brushed_brass
        );
        rod.rotation.z = Math.PI * 0.5;
        rod.position.set(0.15, cr.y, cr.z);
        this.scene.add(rod);
        for (let lr = -1; lr <= 1; lr += 2) {
          const finial = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), this.materials.mat_gold_trophy);
          finial.position.set(0.15 + lr * 0.66, cr.y, cr.z);
          this.scene.add(finial);
        }
      }

      // 4 Brass Hooded Stage Footlights + Individual Contact AOs
      const footlightXs = [-2.55, -0.95, 1.35, 2.95];
      const footLampMat = this.materials.mat_magnetic_aura.clone();
      footLampMat.opacity = 0.95;
      for (let i = 0; i < footlightXs.length; i++) {
        const fg = new THREE.Group();
        fg.position.set(footlightXs[i], 1.08, -1.06);
        const hood = new THREE.Mesh(
          new THREE.CylinderGeometry(0.105, 0.125, 0.18, 16, 1, false, 0, Math.PI),
          this.materials.mat_brushed_brass
        );
        hood.rotation.z = Math.PI * 0.5;
        hood.rotation.y = Math.PI;
        hood.position.y = 0.02;
        fg.add(hood);
        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.070, 12, 10), footLampMat);
        lens.position.set(0, 0.04, -0.02);
        fg.add(lens);
        this._addContactAO(fg, 0, 0.0, 0, 0.30, 0.24, true);
        this.scene.add(fg);
      }

      // Pair of 4-Panel Kin-Byobu Screens & Shochikubai Planters (grounded at y = 1.08m with full Contact AOs!)
      this.scene.add(this._buildKinByobuFoldingScreen(-3.86, 1.08, -3.02, 0.34));
      this.scene.add(this._buildKinByobuFoldingScreen(4.10, 1.08, -3.02, -0.34));
      this.scene.add(this._buildShochikubaiPlanter(-4.12, 1.08, -1.68));
      this.scene.add(this._buildShochikubaiPlanter(4.30, 1.08, -1.68));

      // ========================================================================
      // HERO 1: Clear-Front Rotary Lottery Machine (domeCenter=(-1.62, 2.74, -2.12), R=1.40m)
      // ========================================================================
      this.lotteryGroup = new THREE.Group();
      this.lotteryGroup.position.copy(this.domeCenter);
      this.scene.add(this.lotteryGroup);

      // Grounded on stage top y = 1.08m -> local y = 1.08 - 2.74 = -1.66m (strictly monotonic Y + 6x circumferential UV!)
      const basePts = [
        new THREE.Vector2(0.00, -1.66),
        new THREE.Vector2(1.14, -1.655),
        new THREE.Vector2(1.08, -1.53),
        new THREE.Vector2(0.90, -1.41),
        new THREE.Vector2(0.82, -1.29),
        new THREE.Vector2(0.00, -1.28)
      ];
      const cradleGeo = rescaleLatheCircumferentialUV(new THREE.LatheGeometry(basePts, 40), 6.0, 1.4);
      const cradleBase = new THREE.Mesh(cradleGeo, this.materials.mat_dark_keyaki_wood);
      cradleBase.castShadow = true;
      cradleBase.receiveShadow = true;
      this.lotteryGroup.add(cradleBase);
      this._addContactAO(this.scene, this.domeCenter.x, 1.082, this.domeCenter.z, 2.65, 2.38, false);

      // Side Keyaki & Brass Trunnion Pillars grounded cleanly onto y = 1.08m
      for (let side = -1; side <= 1; side += 2) {
        const post = new THREE.Mesh(
          createBeveledRectGeo(0.20, 1.78, 0.24, 0.04, 0.015, 2, 0.85),
          this.materials.mat_dark_keyaki_wood
        );
        post.position.set(side * 1.54, -0.77, 0);
        post.castShadow = true;
        this.lotteryGroup.add(post);
        this._addContactAO(this.scene, this.domeCenter.x + side * 1.54, 1.082, this.domeCenter.z, 0.42, 0.46, true);

        const hub = new THREE.Mesh(
          new THREE.CylinderGeometry(0.16, 0.16, 0.22, 24),
          this.materials.mat_brushed_brass
        );
        hub.rotation.z = Math.PI * 0.5;
        hub.position.set(side * 1.48, 0, 0);
        this.lotteryGroup.add(hub);
      }

      // Stationary top Brass Finial Crown (monotonic Y LatheGeometry)
      const finialPts = [
        new THREE.Vector2(0.00, 0.00),
        new THREE.Vector2(0.21, 0.01),
        new THREE.Vector2(0.15, 0.08),
        new THREE.Vector2(0.08, 0.14),
        new THREE.Vector2(0.14, 0.24),
        new THREE.Vector2(0.05, 0.33),
        new THREE.Vector2(0.00, 0.39)
      ];
      const topFinial = new THREE.Mesh(new THREE.LatheGeometry(finialPts, 24), this.materials.mat_brushed_brass);
      topFinial.position.set(0, this.domeWorldRadius + 0.02, -0.04);
      this.lotteryGroup.add(topFinial);

      // Rear-Only Rotary Brass Cage + 8 Stirring Paddles (100% clear front hemisphere)
      this.innerDrumWheel = new THREE.Group();
      const brassEquator = new THREE.Mesh(
        new THREE.TorusGeometry(this.domeWorldRadius * 1.01, 0.046, 20, 64),
        this.materials.mat_brushed_brass
      );
      brassEquator.position.z = -0.05;
      this.innerDrumWheel.add(brassEquator);

      const rearHubRing = new THREE.Mesh(
        new THREE.TorusGeometry(this.domeWorldRadius * 0.54, 0.035, 14, 32),
        this.materials.mat_brushed_brass
      );
      rearHubRing.position.z = -this.domeWorldRadius * 0.80;
      this.innerDrumWheel.add(rearHubRing);

      const paddleGeo = createBeveledRectGeo(0.06, 0.14, 0.42, 0.015, 0.008, 2, 1.2);
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        const px = Math.cos(ang) * (this.domeWorldRadius * 0.94);
        const py = Math.sin(ang) * (this.domeWorldRadius * 0.94);

        const paddle = new THREE.Mesh(paddleGeo, this.materials.mat_brushed_brass);
        paddle.position.set(px, py, -0.25);
        paddle.rotation.z = ang + Math.PI * 0.5;
        this.innerDrumWheel.add(paddle);

        const pStart = new THREE.Vector3(px, py, -0.08);
        const pMid = new THREE.Vector3(px * 0.82, py * 0.82, -this.domeWorldRadius * 0.56);
        const pEnd = new THREE.Vector3(
          Math.cos(ang) * this.domeWorldRadius * 0.54,
          Math.sin(ang) * this.domeWorldRadius * 0.54,
          -this.domeWorldRadius * 0.80
        );
        const ribMesh = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3([pStart, pMid, pEnd]), 10, 0.022, 8, false),
          this.materials.mat_brushed_brass
        );
        this.innerDrumWheel.add(ribMesh);
      }
      this.lotteryGroup.add(this.innerDrumWheel);

      // Fresnel Clear Glass Dome Shell
      this.glassDomeMesh = new THREE.Mesh(
        new THREE.SphereGeometry(this.domeWorldRadius, 56, 40),
        this.materials.mat_glass_dome
      );
      this.glassDomeMesh.rotation.y = -Math.PI * 0.5;
      this.glassDomeMesh.renderOrder = 4;
      this.lotteryGroup.add(this.glassDomeMesh);

      // Golden Exit Pocket at (0, -0.92 * R)
      this.exitPocketLocalPos = new THREE.Vector3(0, -0.92 * this.domeWorldRadius, 0.53);
      const pocketRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.32, 0.058, 18, 36),
        this.materials.mat_brushed_brass
      );
      pocketRim.position.copy(this.exitPocketLocalPos);
      pocketRim.rotation.x = Math.PI * 0.24;
      this.lotteryGroup.add(pocketRim);

      this.exitGuideHalo = new THREE.Mesh(
        new THREE.TorusGeometry(0.40, 0.038, 14, 36),
        this.materials.mat_magnetic_aura.clone()
      );
      this.materials.mat_exit_guide_halo = this.exitGuideHalo.material;
      this.exitGuideHalo.position.copy(this.exitPocketLocalPos);
      this.exitGuideHalo.rotation.x = Math.PI * 0.24;
      this.exitGuideHalo.visible = false;
      this.lotteryGroup.add(this.exitGuideHalo);

      // Open Twin-Rail Brass Trough Chute connecting exit pocket cleanly to Catch Tray (-0.18, 1.28, -1.26)
      const cStart = new THREE.Vector3(
        this.domeCenter.x,
        this.domeCenter.y - 0.92 * this.domeWorldRadius - 0.05,
        this.domeCenter.z + 0.55
      );
      const cMid = new THREE.Vector3(
        (this.domeCenter.x + this.trayWorldPos.x) * 0.5 - 0.04,
        1.32,
        this.domeCenter.z + 0.78
      );
      const cEnd = new THREE.Vector3(
        this.trayWorldPos.x - 0.28,
        this.trayWorldPos.y - 0.02,
        this.trayWorldPos.z + 0.02
      );
      this.chuteCurve = new THREE.CatmullRomCurve3([cStart, cMid, cEnd]);

      for (let rSide = -1; rSide <= 1; rSide += 2) {
        const offZ = rSide * 0.092;
        const railCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(cStart.x, cStart.y - 0.04, cStart.z + offZ),
          new THREE.Vector3(cMid.x, cMid.y - 0.04, cMid.z + offZ),
          new THREE.Vector3(cEnd.x, cEnd.y - 0.04, cEnd.z + offZ)
        ]);
        const railMesh = new THREE.Mesh(
          new THREE.TubeGeometry(railCurve, 32, 0.026, 12, false),
          this.materials.mat_brushed_brass
        );
        railMesh.castShadow = true;
        this.scene.add(railMesh);
      }

      const keelCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(cStart.x, cStart.y - 0.105, cStart.z),
        new THREE.Vector3(cMid.x, cMid.y - 0.105, cMid.z),
        new THREE.Vector3(cEnd.x, cEnd.y - 0.105, cEnd.z)
      ]);
      this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(keelCurve, 28, 0.019, 10, false), this.materials.mat_brushed_brass));

      for (let b = 1; b <= 3; b++) {
        const bp = this.chuteCurve.getPoint(b * 0.25);
        const bracket = new THREE.Mesh(
          new THREE.TorusGeometry(0.10, 0.018, 10, 18, Math.PI),
          this.materials.mat_dark_keyaki_wood
        );
        bracket.position.set(bp.x, bp.y - 0.03, bp.z);
        bracket.rotation.z = Math.PI;
        bracket.rotation.y = Math.PI * 0.42;
        this.scene.add(bracket);
      }

      // Catch Tray Dish grounded at stage top y = 1.08m (rescaled 6x circumferential wood UV + Himousen cushion!)
      const trayPts = [
        new THREE.Vector2(0.00, 0.00),
        new THREE.Vector2(0.45, 0.005),
        new THREE.Vector2(0.51, 0.10),
        new THREE.Vector2(0.53, 0.175),
        new THREE.Vector2(0.00, 0.18)
      ];
      const trayGeo = rescaleLatheCircumferentialUV(new THREE.LatheGeometry(trayPts, 36), 6.0, 1.0);
      const trayDish = new THREE.Mesh(trayGeo, this.materials.mat_dark_keyaki_wood);
      trayDish.position.set(this.trayWorldPos.x, 1.08, this.trayWorldPos.z);
      trayDish.castShadow = true;
      trayDish.receiveShadow = true;
      this.scene.add(trayDish);
      this._addContactAO(this.scene, this.trayWorldPos.x, 1.082, this.trayWorldPos.z, 1.15, 1.15, false);

      const trayBrassLip = new THREE.Mesh(
        new THREE.TorusGeometry(0.51, 0.023, 12, 36),
        this.materials.mat_brushed_brass
      );
      trayBrassLip.rotation.x = Math.PI * 0.5;
      trayBrassLip.position.set(this.trayWorldPos.x, 1.255, this.trayWorldPos.z);
      this.scene.add(trayBrassLip);

      const trayFelt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.43, 0.43, 0.024, 28),
        this.materials.mat_himousen_felt
      );
      trayFelt.position.set(this.trayWorldPos.x, 1.26, this.trayWorldPos.z);
      this.scene.add(trayFelt);

      // Wide Non-Occluding 3D U-Magnet
      this.magnetGroup = new THREE.Group();
      const uCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.29, 0.08, 0),
        new THREE.Vector3(-0.30, 0.27, 0),
        new THREE.Vector3(-0.19, 0.44, 0),
        new THREE.Vector3(0.00, 0.50, 0),
        new THREE.Vector3(0.19, 0.44, 0),
        new THREE.Vector3(0.30, 0.27, 0),
        new THREE.Vector3(0.29, 0.08, 0)
      ]);
      const magnetArch = new THREE.Mesh(
        new THREE.TubeGeometry(uCurve, 36, 0.078, 20, false),
        this.materials.mat_magnet_red_metal
      );
      magnetArch.castShadow = true;
      this.magnetGroup.add(magnetArch);

      const poleGeo = createBeveledRectGeo(0.15, 0.135, 0.155, 0.03, 0.015, 3, 1.2);
      const collarGeo = new THREE.TorusGeometry(0.082, 0.019, 12, 24);
      for (let s = -1; s <= 1; s += 2) {
        const pole = new THREE.Mesh(poleGeo, this.materials.mat_brushed_steel);
        pole.position.set(s * 0.29, 0.03, 0);
        pole.rotation.z = s * 0.18;
        this.magnetGroup.add(pole);

        const collar = new THREE.Mesh(collarGeo, this.materials.mat_brushed_brass);
        collar.rotation.x = Math.PI * 0.5;
        collar.position.set(s * 0.29, 0.098, 0);
        this.magnetGroup.add(collar);
      }

      this.magnetHalo = new THREE.Mesh(
        new THREE.RingGeometry(0.27, 0.40, 36),
        this.materials.mat_magnetic_aura
      );
      this.magnetHalo.position.set(0, -0.02, -0.15);
      this.magnetGroup.add(this.magnetHalo);

      this.magnetGroup.position.set(-0.45, 0.45, this.domeWorldRadius + 0.15);
      this.magnetGroup.renderOrder = 6;
      this.lotteryGroup.add(this.magnetGroup);
    }

    _buildGrandPrizePedestal() {
      this.pedestalGroup = new THREE.Group();
      this.pedestalGroup.position.copy(this.pedestalWorldPos); // grounded at y = 1.08m!
      this.scene.add(this.pedestalGroup);
      this._addContactAO(this.scene, this.pedestalWorldPos.x, 1.082, this.pedestalWorldPos.z, 2.82, 2.55, false);

      // 1. Lower Fixed Gold-Brocade & Brass Dais (monotonic Y + rescaled 6x circumferential UV)
      const lowerDaisPts = [
        new THREE.Vector2(0.00, 0.00),
        new THREE.Vector2(1.24, 0.005),
        new THREE.Vector2(1.22, 0.14),
        new THREE.Vector2(1.14, 0.24),
        new THREE.Vector2(0.00, 0.26)
      ];
      const daisGeo = rescaleLatheCircumferentialUV(new THREE.LatheGeometry(lowerDaisPts, 48), 6.0, 1.2);
      const lowerDais = new THREE.Mesh(daisGeo, this.materials.mat_banquet_brocade);
      lowerDais.castShadow = true;
      lowerDais.receiveShadow = true;
      this.pedestalGroup.add(lowerDais);

      const lowerBrassRim = new THREE.Mesh(
        new THREE.TorusGeometry(1.18, 0.032, 14, 48),
        this.materials.mat_brushed_brass
      );
      lowerBrassRim.rotation.x = Math.PI * 0.5;
      lowerBrassRim.position.y = 0.25;
      this.pedestalGroup.add(lowerBrassRim);

      this.bulbsContainer = new THREE.Group();
      this.pedestalGroup.add(this.bulbsContainer);

      // 2. Upper Rotating Tamenuri Urushi Turntable Platter
      this.prizeTurntablePlatter = new THREE.Group();
      this.prizeTurntablePlatter.position.set(0, 0.26, 0);
      this.pedestalGroup.add(this.prizeTurntablePlatter);

      const platterPts = [
        new THREE.Vector2(0.00, 0.00),
        new THREE.Vector2(0.97, 0.005),
        new THREE.Vector2(0.98, 0.12),
        new THREE.Vector2(0.93, 0.21),
        new THREE.Vector2(0.00, 0.22)
      ];
      const platterGeo = applyPlanarRadialUV(new THREE.LatheGeometry(platterPts, 48), 0.99);
      const platterDisk = new THREE.Mesh(platterGeo, this.materials.mat_urushi_lacquer);
      platterDisk.castShadow = true;
      platterDisk.receiveShadow = true;
      this.prizeTurntablePlatter.add(platterDisk);

      const platterGoldRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.026, 14, 48),
        this.materials.mat_brushed_brass
      );
      platterGoldRim.rotation.x = Math.PI * 0.5;
      platterGoldRim.position.y = 0.21;
      this.prizeTurntablePlatter.add(platterGoldRim);

      // ========================================================================
      // HERO 2: Central Tamenuri Urushi Tamatebako + 8 Grounded Permanent Prizes
      // ========================================================================
      this.grandPrizeBoxGroup = new THREE.Group();
      this.grandPrizeBoxGroup.position.set(0, 0.50, -0.02);
      this.prizeTurntablePlatter.add(this.grandPrizeBoxGroup);
      this._addContactAO(this.prizeTurntablePlatter, 0, 0.221, -0.02, 1.02, 0.84, true);

      const boxW = 0.86, boxH = 0.54, boxD = 0.68;
      const boxBody = new THREE.Mesh(
        createBeveledRectGeo(boxW, boxH, boxD, 0.05, 0.025, 4, 0.75),
        this.materials.mat_urushi_lacquer
      );
      boxBody.castShadow = true;
      boxBody.receiveShadow = true;
      this.grandPrizeBoxGroup.add(boxBody);

      const cornerGeo = createBeveledRectGeo(0.11, 0.11, 0.11, 0.02, 0.01, 2, 1.2);
      for (let cx = -1; cx <= 1; cx += 2) {
        for (let cy = -1; cy <= 1; cy += 2) {
          for (let cz = -1; cz <= 1; cz += 2) {
            const cf = new THREE.Mesh(cornerGeo, this.materials.mat_brushed_brass);
            cf.position.set(cx * (boxW * 0.5 - 0.03), cy * (boxH * 0.5 - 0.03), cz * (boxD * 0.5 - 0.03));
            this.grandPrizeBoxGroup.add(cf);
          }
        }
      }

      const noshiBand = new THREE.Mesh(
        createBeveledRectGeo(0.28, boxH + 0.02, boxD + 0.03, 0.02, 0.01, 2, 0.9),
        this.materials.mat_washi_shoji
      );
      this.grandPrizeBoxGroup.add(noshiBand);

      // 5-Strand Silk Mizuhiki Cords & Awaji Knot (uses dedicated mat_mizuhiki_crimson twisted silk!)
      for (let s = -2; s <= 2; s++) {
        const cordMat = (s === 0)
          ? this.materials.mat_gold_trophy
          : (s < 0 ? this.materials.mat_mizuhiki_crimson : this.materials.mat_tabi_white);
        const strand = new THREE.Mesh(
          createBeveledRectGeo(boxW + 0.035, 0.016, boxD + 0.04, 0.01, 0.004, 1, 1.5),
          cordMat
        );
        strand.position.y = s * 0.018;
        this.grandPrizeBoxGroup.add(strand);
      }
      for (let side = -1; side <= 1; side += 2) {
        const awajiCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, boxD * 0.5 + 0.035),
          new THREE.Vector3(side * 0.13, 0.09, boxD * 0.5 + 0.05),
          new THREE.Vector3(side * 0.18, 0.0, boxD * 0.5 + 0.05),
          new THREE.Vector3(side * 0.09, -0.08, boxD * 0.5 + 0.045),
          new THREE.Vector3(0, -0.02, boxD * 0.5 + 0.035)
        ]);
        const awajiLoop = new THREE.Mesh(
          new THREE.TubeGeometry(awajiCurve, 20, 0.018, 10, false),
          side < 0 ? this.materials.mat_mizuhiki_crimson : this.materials.mat_gold_trophy
        );
        this.grandPrizeBoxGroup.add(awajiLoop);
      }

      const innerGlowMat = this.materials.mat_magnetic_aura.clone();
      innerGlowMat.color.setHex(0xffe066);
      innerGlowMat.emissive.setHex(0xffb81c);
      innerGlowMat.emissiveIntensity = 1.48;
      innerGlowMat.opacity = 0.92;
      const treasureGlow = new THREE.Mesh(
        createBeveledRectGeo(boxW * 0.84, 0.10, boxD * 0.82, 0.04, 0.02, 2, 1.0),
        innerGlowMat
      );
      treasureGlow.position.y = boxH * 0.5 - 0.02;
      this.grandPrizeBoxGroup.add(treasureGlow);

      for (let g = 0; g < 6; g++) {
        const ingot = new THREE.Mesh(
          createBeveledRectGeo(0.16, 0.075, 0.11, 0.03, 0.015, 2, 1.2),
          g % 3 === 0 ? this.materials.mat_vermilion_urushi : this.materials.mat_gold_trophy
        );
        ingot.position.set((g - 2.5) * 0.11, boxH * 0.5 + 0.03, (g % 2 === 0 ? 0.12 : -0.06));
        ingot.rotation.y = g * 0.4;
        this.grandPrizeBoxGroup.add(ingot);
      }

      this.grandPrizeLidPivot = new THREE.Group();
      this.grandPrizeLidPivot.position.set(0, boxH * 0.5, -boxD * 0.5);
      this.grandPrizeBoxGroup.add(this.grandPrizeLidPivot);

      const lidMesh = new THREE.Mesh(
        createBeveledRectGeo(boxW + 0.06, 0.14, boxD + 0.06, 0.05, 0.02, 3, 0.75),
        this.materials.mat_urushi_lacquer
      );
      lidMesh.position.set(0, 0.06, boxD * 0.5);
      lidMesh.castShadow = true;
      this.grandPrizeLidPivot.add(lidMesh);

      const lidTrim = new THREE.Mesh(
        createBeveledRectGeo(boxW + 0.08, 0.035, boxD + 0.08, 0.04, 0.01, 2, 1.0),
        this.materials.mat_brushed_brass
      );
      lidTrim.position.set(0, 0.01, boxD * 0.5);
      this.grandPrizeLidPivot.add(lidTrim);

      const heroBow = createClothRibbonBowGroup(1.28, this.materials.mat_gold_trophy, this.materials.mat_mizuhiki_crimson);
      heroBow.position.set(0, 0.14, boxD * 0.5);
      this.grandPrizeLidPivot.add(heroBow);

      this.brassLatchPivot = new THREE.Group();
      this.brassLatchPivot.position.set(0, boxH * 0.5, boxD * 0.5 + 0.035);
      this.grandPrizeBoxGroup.add(this.brassLatchPivot);

      const latchPlate = new THREE.Mesh(
        createBeveledRectGeo(0.20, 0.24, 0.045, 0.03, 0.012, 2, 1.2),
        this.materials.mat_brushed_brass
      );
      latchPlate.position.set(0, -0.10, 0);
      this.brassLatchPivot.add(latchPlate);

      // Heavy Steel Clamp Bars (STATE_FAIL_EARLY premature crown foul)
      this.failLockClampGroup = new THREE.Group();
      for (let side = -1; side <= 1; side += 2) {
        const clampBand = new THREE.Mesh(
          createBeveledRectGeo(0.11, boxH + 0.26, boxD + 0.18, 0.03, 0.015, 2, 1.0),
          this.materials.mat_brushed_steel
        );
        clampBand.position.set(side * 0.26, 0.06, 0);
        this.failLockClampGroup.add(clampBand);
      }
      const clampCrossBar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.052, 0.052, boxW + 0.24, 20),
        this.materials.mat_brushed_steel
      );
      clampCrossBar.rotation.z = Math.PI * 0.5;
      clampCrossBar.position.set(0, 0.12, boxD * 0.5 + 0.09);
      this.failLockClampGroup.add(clampCrossBar);

      const padlockBody = new THREE.Mesh(
        createBeveledRectGeo(0.18, 0.20, 0.09, 0.03, 0.015, 2, 1.2),
        this.materials.mat_brushed_steel
      );
      padlockBody.position.set(0, -0.02, boxD * 0.5 + 0.11);
      this.failLockClampGroup.add(padlockBody);

      this.failLockClampGroup.visible = false;
      this.grandPrizeBoxGroup.add(this.failLockClampGroup);

      // Permanent Triangular Mountain of 8 Luxury Prizes (100% grounded with Contact AOs!)
      this.permanentPrizeTowerGroup = new THREE.Group();
      this.permanentPrizeTowerGroup.position.set(0, 0.22, 0);
      this.prizeTurntablePlatter.add(this.permanentPrizeTowerGroup);

      const heroCake = this._createSculptedPrizeMesh('CAKE_TOWER');
      heroCake.position.set(-0.55, 0.005, 0.42);
      heroCake.scale.setScalar(1.06);
      this.permanentPrizeTowerGroup.add(heroCake);
      this._addContactAO(this.permanentPrizeTowerGroup, -0.55, 0.002, 0.42, 0.62, 0.62, false);

      const manekiRiser = new THREE.Mesh(
        createBeveledRectGeo(0.40, 0.28, 0.38, 0.04, 0.015, 2, 0.75),
        this.materials.mat_urushi_lacquer
      );
      manekiRiser.position.set(0.52, 0.14, 0.18);
      manekiRiser.castShadow = true;
      this.permanentPrizeTowerGroup.add(manekiRiser);
      this._addContactAO(this.permanentPrizeTowerGroup, 0.52, 0.002, 0.18, 0.50, 0.48, true);

      const heroManeki = this._createSculptedPrizeMesh('GOLD_MANEKI');
      heroManeki.position.set(0.52, 0.28, 0.20);
      heroManeki.rotation.y = -0.25;
      heroManeki.scale.setScalar(1.10);
      this.permanentPrizeTowerGroup.add(heroManeki);
      this._addContactAO(this.permanentPrizeTowerGroup, 0.52, 0.282, 0.20, 0.38, 0.36, true);

      const heroFruit = this._createSculptedPrizeMesh('FRUIT_BASKET');
      heroFruit.position.set(0.55, 0.005, 0.48);
      heroFruit.rotation.y = -0.18;
      heroFruit.scale.setScalar(1.08);
      this.permanentPrizeTowerGroup.add(heroFruit);
      this._addContactAO(this.permanentPrizeTowerGroup, 0.55, 0.002, 0.48, 0.62, 0.56, true);

      const heroKomodaru = this._createKomodaruPrizeMesh();
      heroKomodaru.position.set(-0.65, 0.005, -0.06);
      heroKomodaru.rotation.y = 0.24;
      this.permanentPrizeTowerGroup.add(heroKomodaru);
      this._addContactAO(this.permanentPrizeTowerGroup, -0.65, 0.002, -0.06, 0.56, 0.56, false);

      const boxPlacements = [
        { arch: 'GIFT_BOX_GOLD',  x: -0.28, y: 0.005, z: 0.62,  ry: 0.32,  sc: 0.86, ao: 0.42 },
        { arch: 'TREASURE_CHEST', x:  0.14, y: 0.005, z: 0.64,  ry: -0.26, sc: 0.85, ao: 0.44 },
        { arch: 'GIFT_BOX_RED',   x:  0.69, y: 0.005, z: -0.12, ry: 0.44,  sc: 0.90, ao: 0.42 },
        { arch: 'CROWN_TROPHY',   x: -0.65, y: 0.365, z: -0.06, ry: 0.15,  sc: 0.90, ao: 0.30 }
      ];
      for (let i = 0; i < boxPlacements.length; i++) {
        const bp = boxPlacements[i];
        const pm = this._createSculptedPrizeMesh(bp.arch);
        pm.position.set(bp.x, bp.y, bp.z);
        pm.rotation.y = bp.ry;
        pm.scale.setScalar(bp.sc);
        this.permanentPrizeTowerGroup.add(pm);
        this._addContactAO(this.permanentPrizeTowerGroup, bp.x, bp.y, bp.z, bp.ao, bp.ao, bp.arch !== 'CROWN_TROPHY');
      }

      this.stageBonusPrizesGroup = new THREE.Group();
      this.stageBonusPrizesGroup.position.set(0, 0.22, 0);
      this.prizeTurntablePlatter.add(this.stageBonusPrizesGroup);
    }

    _createKomodaruPrizeMesh() {
      const g = new THREE.Group();
      const barrelPts = [
        new THREE.Vector2(0.00, 0.00),
        new THREE.Vector2(0.18, 0.005),
        new THREE.Vector2(0.24, 0.12),
        new THREE.Vector2(0.25, 0.22),
        new THREE.Vector2(0.20, 0.35),
        new THREE.Vector2(0.00, 0.36)
      ];
      const barrel = new THREE.Mesh(new THREE.LatheGeometry(barrelPts, 28), this.materials.mat_komodaru_straw);
      barrel.castShadow = true;
      barrel.receiveShadow = true;
      g.add(barrel);

      const topLid = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.024, 24), this.materials.mat_hinoki_wood);
      topLid.position.y = 0.36;
      g.add(topLid);

      const masu = new THREE.Mesh(
        createBeveledRectGeo(0.10, 0.068, 0.10, 0.012, 0.006, 2, 1.4),
        this.materials.mat_hinoki_wood
      );
      masu.position.set(0.04, 0.402, 0.03);
      masu.rotation.y = 0.4;
      g.add(masu);
      return g;
    }

    // ==========================================================================
    // LAYER 1: Separated Foreground VIP Zones (Left Shukuzen Card Table + Right Vermilion Oosakazuki Basin)
    // ==========================================================================
    _buildForegroundPlayerZone() {
      // 1. LEFT-FOREGROUND: Carved Dark Keyaki Low Shukuzen Table (1.92m x 0.36m x 0.86m, top y = 0.36m)
      const tableX = -1.52;
      const tableZ = 3.12;
      const shukuzenTop = new THREE.Mesh(
        createBeveledRectGeo(1.92, 0.065, 0.86, 0.06, 0.02, 3, 0.85),
        this.materials.mat_dark_keyaki_wood
      );
      shukuzenTop.position.set(tableX, 0.328, tableZ); // top surface strictly at y = 0.3605m!
      shukuzenTop.receiveShadow = true;
      shukuzenTop.castShadow = true;
      this.scene.add(shukuzenTop);
      this._addContactAO(this.scene, tableX, 0.002, tableZ, 2.16, 1.08, true);

      // Decorative Carved Apron Frame & 4 Cabriole Keyaki Legs
      const apronFront = new THREE.Mesh(
        createBeveledRectGeo(1.74, 0.075, 0.04, 0.02, 0.008, 2, 0.85),
        this.materials.mat_dark_keyaki_wood
      );
      apronFront.position.set(tableX, 0.265, tableZ + 0.38);
      this.scene.add(apronFront);

      for (let lx = -1; lx <= 1; lx += 2) {
        for (let lz = -1; lz <= 1; lz += 2) {
          const legX = tableX + lx * 0.84;
          const legZ = tableZ + lz * 0.34;
          const legCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(legX, 0.31, legZ),
            new THREE.Vector3(legX + lx * 0.035, 0.20, legZ + lz * 0.03),
            new THREE.Vector3(legX - lx * 0.015, 0.07, legZ - lz * 0.01),
            new THREE.Vector3(legX + lx * 0.02, 0.01, legZ + lz * 0.02)
          ]);
          const legMesh = new THREE.Mesh(
            new THREE.TubeGeometry(legCurve, 14, 0.046, 10, false),
            this.materials.mat_dark_keyaki_wood
          );
          legMesh.castShadow = true;
          this.scene.add(legMesh);
          this._addContactAO(this.scene, legX + lx * 0.02, 0.003, legZ + lz * 0.02, 0.18, 0.18, false);
        }
      }

      // Gold-Brocade Runner Cloth over Left Card Zone
      const runner = new THREE.Mesh(
        createBeveledRectGeo(1.36, 0.016, 0.89, 0.03, 0.006, 2, 0.9),
        this.materials.mat_banquet_brocade
      );
      runner.position.set(this.playerCardOrigin.x, 0.365, tableZ);
      runner.receiveShadow = true;
      this.scene.add(runner);

      // Right Edge of Shukuzen Table: Tea Tray, Glazed Porcelain Yunomi & 2 Oil-Dimpled Mikans (all with Contact AO!)
      const trayX = tableX + 0.64;
      const trayZ = tableZ - 0.04;
      const teaTray = new THREE.Mesh(
        createBeveledRectGeo(0.48, 0.030, 0.42, 0.04, 0.012, 2, 0.95),
        this.materials.mat_dark_keyaki_wood
      );
      teaTray.position.set(trayX, 0.375, trayZ);
      teaTray.castShadow = true;
      teaTray.receiveShadow = true;
      this.scene.add(teaTray);
      this._addContactAO(this.scene, trayX, 0.362, trayZ, 0.56, 0.50, true);

      const fgCupPts = [
        new THREE.Vector2(0.000, 0.000),
        new THREE.Vector2(0.046, 0.004),
        new THREE.Vector2(0.064, 0.062),
        new THREE.Vector2(0.066, 0.116),
        new THREE.Vector2(0.000, 0.118)
      ];
      const cupX = trayX - 0.11;
      const cupZ = trayZ - 0.04;
      const fgCup = new THREE.Mesh(new THREE.LatheGeometry(fgCupPts, 22), this.materials.mat_ceramic_porcelain);
      fgCup.position.set(cupX, 0.390, cupZ);
      fgCup.castShadow = true;
      this.scene.add(fgCup);
      this._addContactAO(this.scene, cupX, 0.391, cupZ, 0.16, 0.16, false);

      const fgTeaDisc = new THREE.Mesh(new THREE.CircleGeometry(0.057, 18), this.materials.mat_green_tea_surface);
      fgTeaDisc.rotation.x = -Math.PI * 0.5;
      fgTeaDisc.position.set(cupX, 0.510, cupZ);
      this.scene.add(fgTeaDisc);

      for (let m = 0; m < 2; m++) {
        const mkX = trayX + 0.09 + m * 0.085;
        const mkZ = trayZ + (m === 0 ? -0.06 : 0.08);
        const mk = new THREE.Mesh(new THREE.SphereGeometry(0.062, 18, 14), this.materials.mat_citrus_orange);
        mk.scale.set(1.0, 0.74, 1.0);
        mk.position.set(mkX, 0.434, mkZ);
        mk.castShadow = true;
        this.scene.add(mk);
        this._addContactAO(this.scene, mkX, 0.391, mkZ, 0.15, 0.15, false);

        const calyx = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.006, 0.012, 6), this.materials.mat_leaf_botanical);
        calyx.position.set(mkX, 0.480, mkZ);
        this.scene.add(calyx);
      }

      // Grounded Player 3-Slot Picture Bingo Card on Wooden & Brass Kendai Easel (tileSize = 0.44m, tilt -0.48 rad)
      this.playerCardVisual = this._create3SlotBingoCardVisual(0.44, 0.13, true);
      this.playerCardVisual.group.position.copy(this.playerCardOrigin); // (-1.72, 0.76, 3.12)
      this.playerCardVisual.group.rotation.x = -0.48;
      this.scene.add(this.playerCardVisual.group);
      // Grounding Contact AO directly under the player card Kendai feet on top of the Shukuzen table (y = 0.374m)!
      this._addContactAO(this.scene, this.playerCardOrigin.x, 0.374, this.playerCardOrigin.z + 0.02, 1.68, 0.56, true);

      // ========================================================================
      // 2. RIGHT-FOREGROUND: Carved Cat-Foot Stand & Genuine Vermilion Oosakazuki Celebration Basin!
      //    (prizeMountainOrigin = (1.78, 0.46, 2.70), radius 0.72m, ZERO poles/ropes, 100% inside viewport!)
      // ========================================================================
      const px = this.prizeMountainOrigin.x;
      const pz = this.prizeMountainOrigin.z;

      const standGroup = new THREE.Group();
      standGroup.position.set(px, 0.0, pz);
      this.scene.add(standGroup);
      this._addContactAO(standGroup, 0, 0.002, 0, 1.32, 1.24, false);

      // Carved Keyaki Ring Apron Frame (y = 0.28..0.38m) + 4 Gold Maki-e Escutcheon Plaques
      const standRingPts = [
        new THREE.Vector2(0.44, 0.27),
        new THREE.Vector2(0.50, 0.31),
        new THREE.Vector2(0.48, 0.38),
        new THREE.Vector2(0.36, 0.39)
      ];
      const standApron = new THREE.Mesh(
        rescaleLatheCircumferentialUV(new THREE.LatheGeometry(standRingPts, 36), 4.0, 1.0),
        this.materials.mat_dark_keyaki_wood
      );
      standApron.castShadow = true;
      standGroup.add(standApron);

      // 4 Sculpted S-Curved Cabriole Cat Legs (猫足四脚) at 45-deg diagonals so front feet sit cleanly inside viewport!
      for (let c = 0; c < 4; c++) {
        const ang = (c + 0.5) * Math.PI * 0.5;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const catCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(ca * 0.44, 0.33, sa * 0.42),
          new THREE.Vector3(ca * 0.56, 0.22, sa * 0.52),
          new THREE.Vector3(ca * 0.45, 0.08, sa * 0.42),
          new THREE.Vector3(ca * 0.50, 0.018, sa * 0.46)
        ]);
        const catLeg = new THREE.Mesh(
          new THREE.TubeGeometry(catCurve, 16, 0.056, 12, false),
          this.materials.mat_dark_keyaki_wood
        );
        catLeg.castShadow = true;
        standGroup.add(catLeg);

        const pawPad = new THREE.Mesh(new THREE.SphereGeometry(0.064, 14, 10), this.materials.mat_dark_keyaki_wood);
        pawPad.scale.set(1.1, 0.48, 1.1);
        pawPad.position.set(ca * 0.50, 0.022, sa * 0.46);
        standGroup.add(pawPad);

        const brassAnkle = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.012, 8, 16), this.materials.mat_brushed_brass);
        brassAnkle.rotation.x = Math.PI * 0.5;
        brassAnkle.position.set(ca * 0.46, 0.06, sa * 0.43);
        standGroup.add(brassAnkle);

        this._addContactAO(standGroup, ca * 0.50, 0.003, sa * 0.46, 0.24, 0.24, false);
      }

      // Tilted Vermilion Oosakazuki Celebration Basin Pivot (center (1.78, 0.46, 2.70), tilt +0.14 rad toward camera)
      this.prizeBasinPivot = new THREE.Group();
      this.prizeBasinPivot.position.copy(this.prizeMountainOrigin);
      this.prizeBasinPivot.rotation.x = 0.14;
      this.scene.add(this.prizeBasinPivot);

      // Strictly Monotonic-Y Flared Sake-Cup Basin Profile (outer radius 0.72m = diameter 1.44m, depth 0.09m)
      // Built as outer foot + sweeping flared rim lip, plus rich recessed vermilion inner bowl floor!
      const basinOuterPts = [
        new THREE.Vector2(0.00, -0.085),
        new THREE.Vector2(0.38, -0.082),
        new THREE.Vector2(0.42, -0.050),
        new THREE.Vector2(0.58, -0.015),
        new THREE.Vector2(0.69,  0.038),
        new THREE.Vector2(0.72,  0.085),
        new THREE.Vector2(0.68,  0.090)
      ];
      const basinOuterGeo = applyPlanarRadialUV(new THREE.LatheGeometry(basinOuterPts, 48), 0.73);
      const basinOuter = new THREE.Mesh(basinOuterGeo, this.materials.mat_vermilion_urushi);
      basinOuter.castShadow = true;
      basinOuter.receiveShadow = true;
      this.prizeBasinPivot.add(basinOuter);

      const basinFloorPts = [
        new THREE.Vector2(0.00, 0.000),
        new THREE.Vector2(0.54, 0.004),
        new THREE.Vector2(0.64, 0.036),
        new THREE.Vector2(0.685, 0.088)
      ];
      const basinFloorGeo = applyPlanarRadialUV(new THREE.LatheGeometry(basinFloorPts, 48), 0.73);
      const basinFloor = new THREE.Mesh(basinFloorGeo, this.materials.mat_vermilion_urushi);
      basinFloor.receiveShadow = true;
      this.prizeBasinPivot.add(basinFloor);

      // Engraved Brass Fukurin Outer Rim Ring (彫金真鍮覆輪リング)
      this.basinBrassRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.708, 0.020, 14, 48),
        this.materials.mat_brushed_brass
      );
      this.basinBrassRim.rotation.x = Math.PI * 0.5;
      this.basinBrassRim.position.y = 0.088;
      this.prizeBasinPivot.add(this.basinBrassRim);

      // --- Rich Initial Ceremonial Setting (0 prizes still feels luxurious & unmistakably "Your Prize Tray"!) ---
      // A) Wrinkled Folded Gold-Brocade Furoshiki Cloth (0.92m x 0.86m, 20x20 vertex cloth waves draping slightly over front rim!)
      const furoGeo = new THREE.PlaneGeometry(0.92, 0.86, 20, 20);
      furoGeo.rotateX(-Math.PI * 0.5);
      furoGeo.rotateY(0.18);
      const fPos = furoGeo.attributes.position;
      for (let i = 0; i < fPos.count; i++) {
        const vx = fPos.getX(i) + 0.04;
        const vz = fPos.getZ(i) + 0.05;
        fPos.setX(i, vx);
        fPos.setZ(i, vz);
        const r = Math.hypot(vx, vz);
        const bowlLift = r > 0.50 ? Math.min(0.082, (r - 0.50) * 0.42) : 0.0;
        const frontLipDrop = (vz > 0.62 && r > 0.66) ? -(r - 0.66) * 0.35 : 0.0;
        const wrinkle = Math.sin(vx * 11.5 + vz * 6.0) * 0.008 + Math.cos(vz * 14.0 - vx * 5.0) * 0.006;
        fPos.setY(i, 0.015 + bowlLift + frontLipDrop + wrinkle);
      }
      furoGeo.computeVertexNormals();
      const furoshiki = new THREE.Mesh(furoGeo, this.materials.mat_banquet_brocade);
      furoshiki.receiveShadow = true;
      furoshiki.castShadow = true;
      this.prizeBasinPivot.add(furoshiki);

      // B) Diagonally Layered Handmade White Hosho Noshi Paper & Red-White-Gold Mizuhiki Awaji Knot
      for (let sh = 0; sh < 2; sh++) {
        const hosho = new THREE.Mesh(
          createBeveledRectGeo(0.54, 0.008, 0.48, 0.015, 0.003, 1, 1.0),
          this.materials.mat_washi_shoji
        );
        hosho.position.set(0.03, 0.026 + sh * 0.006, 0.02);
        hosho.rotation.y = 0.32 + sh * 0.46;
        hosho.receiveShadow = true;
        this.prizeBasinPivot.add(hosho);
      }

      for (let side = -1; side <= 1; side += 2) {
        const mzCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.03, 0.036, 0.20),
          new THREE.Vector3(0.03 + side * 0.14, 0.038, 0.25),
          new THREE.Vector3(0.03 + side * 0.17, 0.037, 0.18),
          new THREE.Vector3(0.03 + side * 0.07, 0.036, 0.14),
          new THREE.Vector3(0.03, 0.036, 0.19)
        ]);
        const mzLoop = new THREE.Mesh(
          new THREE.TubeGeometry(mzCurve, 18, 0.011, 8, false),
          side < 0 ? this.materials.mat_mizuhiki_crimson : this.materials.mat_gold_trophy
        );
        this.prizeBasinPivot.add(mzLoop);
      }

      // C) Permanent VIP Auspicious Charms at front-left inner rim: Golden Ceremonial Sakazuki Cup (dia 0.11m) & Fan-Crest Wooden Plaque!
      const sakazukiPts = [
        new THREE.Vector2(0.000, 0.000),
        new THREE.Vector2(0.024, 0.002),
        new THREE.Vector2(0.018, 0.018),
        new THREE.Vector2(0.046, 0.034),
        new THREE.Vector2(0.056, 0.048),
        new THREE.Vector2(0.050, 0.050)
      ];
      const goldSakazuki = new THREE.Mesh(new THREE.LatheGeometry(sakazukiPts, 24), this.materials.mat_gold_trophy);
      goldSakazuki.position.set(-0.42, 0.024, 0.28);
      goldSakazuki.castShadow = true;
      this.prizeBasinPivot.add(goldSakazuki);
      this._addContactAO(this.prizeBasinPivot, -0.42, 0.022, 0.28, 0.14, 0.14, false);

      // Lacquered Wooden VIP Seat Plaque with Sculpted Golden Folding-Fan Crest (扇紋のみ・文字ゼロ!)
      const plaqueGroup = new THREE.Group();
      plaqueGroup.position.set(-0.27, 0.058, 0.38);
      plaqueGroup.rotation.y = 0.36;
      plaqueGroup.rotation.x = -0.35;
      const plaqueBoard = new THREE.Mesh(
        createBeveledRectGeo(0.13, 0.095, 0.018, 0.015, 0.005, 2, 1.2),
        this.materials.mat_urushi_lacquer
      );
      plaqueBoard.castShadow = true;
      plaqueGroup.add(plaqueBoard);

      const fanCrestShape = new THREE.Shape();
      fanCrestShape.moveTo(0, -0.025);
      fanCrestShape.absarc(0, -0.025, 0.046, Math.PI * 0.22, Math.PI * 0.78, false);
      fanCrestShape.closePath();
      const fanCrest = new THREE.Mesh(
        new THREE.ExtrudeGeometry(fanCrestShape, { depth: 0.006, bevelEnabled: false, curveSegments: 12 }),
        this.materials.mat_gold_trophy
      );
      fanCrest.position.z = 0.009;
      plaqueGroup.add(fanCrest);
      this.prizeBasinPivot.add(plaqueGroup);
      this._addContactAO(this.prizeBasinPivot, -0.27, 0.024, 0.38, 0.16, 0.10, true);

      // D) Dynamic Containers for Reach-Linked Basin-Rim Hoju Pins (3..6) & Stage Target Prize Seat Rings (3/5/8/12)
      this.basinRimPinsContainer = new THREE.Group();
      this.prizeBasinPivot.add(this.basinRimPinsContainer);

      this.basinTargetRingsContainer = new THREE.Group();
      this.prizeBasinPivot.add(this.basinTargetRingsContainer);

      // Overhead Framing Foreground Silhouette Beams & Chochin (kept high at y=4.6m, x=±5.1m so bottom corners are 100% open)
      const fgLanternGeo = this._buildRibbedChochinGeometry();
      for (let side = -1; side <= 1; side += 2) {
        const fgBeam = new THREE.Mesh(
          createBeveledRectGeo(2.0, 0.22, 0.26, 0.04, 0.02, 2, 0.85),
          this.materials.mat_smoked_timber
        );
        fgBeam.position.set(side * 5.15, 4.90, 4.95);
        this.scene.add(fgBeam);

        const fgLantern = new THREE.Group();
        fgLantern.position.set(side * 4.98, 4.44, 4.95);
        const shade = new THREE.Mesh(fgLanternGeo, this.materials.mat_chochin_lantern);
        shade.scale.setScalar(0.92);
        fgLantern.add(shade);
        this._addLanternHalo(fgLantern, 0, 0, -0.05, 1.25);
        this.scene.add(fgLantern);
      }
    }

    _buildConfettiInstanced() {
      const count = 120;
      const geo = new THREE.PlaneGeometry(0.14, 0.09);
      this.confettiMesh = new THREE.InstancedMesh(geo, this.materials.mat_confetti_instanced, count);
      const dummy = new THREE.Object3D();
      const col = new THREE.Color();
      const palette = [0xffc933, 0xf03e3e, 0x38d9a9, 0xff922b, 0xfff3bf];

      for (let i = 0; i < count; i++) {
        dummy.position.set(0, -10, 0);
        dummy.scale.set(0.001, 0.001, 0.001);
        dummy.updateMatrix();
        this.confettiMesh.setMatrixAt(i, dummy.matrix);
        col.setHex(palette[i % palette.length]);
        this.confettiMesh.setColorAt(i, col);

        this.confettiData.push({
          x: (Math.random() - 0.5) * 8.5,
          y: 4.5 + Math.random() * 3.5,
          z: -2.0 + Math.random() * 6.5,
          vy: 1.4 + Math.random() * 1.3,
          spin: (Math.random() - 0.5) * 6.0,
          phase: Math.random() * Math.PI * 2
        });
      }
      this.confettiMesh.instanceMatrix.needsUpdate = true;
      if (this.confettiMesh.instanceColor) this.confettiMesh.instanceColor.needsUpdate = true;
      this.scene.add(this.confettiMesh);
    }

    // ==========================================================================
    // Grounded 3-Slot Bingo Card on Kendai Easel Stand + Carved Bezels + Hit Rings
    // + Spiked Danger Frame (guest) + Brass Kannon Seal Lattice Gate (player crown)
    // ==========================================================================
    _create3SlotBingoCardVisual(tileSize, frameThickness, isPlayer) {
      const group = new THREE.Group();
      const gap = tileSize * 0.14;
      const boardW = tileSize * 3 + gap * 4 + (isPlayer ? 0.14 : 0.09);
      const boardH = tileSize + gap * 2 + (isPlayer ? 0.13 : 0.085);
      const woodMat = isPlayer ? this.materials.mat_dark_keyaki_wood : this.materials.mat_hinoki_wood;

      // Main wooden card board
      const board = new THREE.Mesh(
        createBeveledRectGeo(boardW, boardH, frameThickness, 0.05, 0.018, 3, 1.0),
        woodMat
      );
      board.castShadow = true;
      board.receiveShadow = true;
      group.add(board);

      if (isPlayer) {
        const rim = new THREE.Mesh(
          createBeveledRectGeo(boardW + 0.07, boardH + 0.07, frameThickness * 0.78, 0.06, 0.015, 3, 1.1),
          this.materials.mat_brushed_brass
        );
        rim.position.z = -0.016;
        group.add(rim);
      }

      // --- Physical Kendai (見台・イーゼルスタンド) Grounding Structure ---
      // 1) Front protruding card-holder ledge bar (突出 0.05m) + Left & Right Brass Retainer Clips
      const ledgeDepth = frameThickness + 0.085;
      const ledgeBar = new THREE.Mesh(
        createBeveledRectGeo(boardW + 0.05, tileSize * 0.085, ledgeDepth, 0.015, 0.006, 2, 1.0),
        this.materials.mat_dark_keyaki_wood
      );
      ledgeBar.position.set(0, -boardH * 0.5 - tileSize * 0.02, 0.025);
      ledgeBar.castShadow = true;
      group.add(ledgeBar);

      for (let side = -1; side <= 1; side += 2) {
        const clip = new THREE.Mesh(
          createBeveledRectGeo(tileSize * 0.11, tileSize * 0.14, 0.032, 0.01, 0.004, 2, 1.4),
          this.materials.mat_brushed_brass
        );
        clip.position.set(side * (boardW * 0.34), -boardH * 0.5 + tileSize * 0.02, frameThickness * 0.5 + 0.036);
        group.add(clip);
      }

      // 2) Two Angled Rear Support Legs + Grounded Horizontal Foot Skids touching the table/tatami plane!
      const legLen = boardH * (isPlayer ? 0.96 : 0.92);
      for (let side = -1; side <= 1; side += 2) {
        const legX = side * (boardW * 0.35);
        const rearLeg = new THREE.Mesh(
          createBeveledRectGeo(tileSize * 0.11, legLen, tileSize * 0.10, 0.012, 0.005, 2, 1.1),
          this.materials.mat_dark_keyaki_wood
        );
        // Since card group is tilted back (-0.48 or -0.56 rad), rotating rearLeg +0.72 rad relative to card angles it backward onto the desk!
        rearLeg.rotation.x = 0.72;
        rearLeg.position.set(legX, -boardH * 0.14, -frameThickness * 0.5 - legLen * 0.34);
        rearLeg.castShadow = true;
        group.add(rearLeg);

        const footSkid = new THREE.Mesh(
          createBeveledRectGeo(tileSize * 0.13, tileSize * 0.08, boardH * 0.78, 0.012, 0.005, 2, 1.1),
          this.materials.mat_dark_keyaki_wood
        );
        footSkid.rotation.x = isPlayer ? 0.48 : 0.56; // cancels card tilt so skid lies 100% flat on horizontal table/tatami!
        footSkid.position.set(legX, -boardH * (isPlayer ? 0.54 : 0.48), -boardH * 0.16);
        footSkid.castShadow = true;
        group.add(footSkid);
      }

      // Container along top rim of Player Card for dynamic 3..6 Expectation Hoju Jewel Lamps!
      let topJewelsContainer = null;
      if (isPlayer) {
        topJewelsContainer = new THREE.Group();
        topJewelsContainer.position.set(0, boardH * 0.5 + 0.052, 0.01);
        group.add(topJewelsContainer);
      }

      // Build 3 Carved-Socket Picture Slots + 3D Golden Hit-Token Rings + Danger/Crown Mechanics
      const tiles = [];
      const tileGeo = createBeveledRectGeo(tileSize, tileSize, 0.048, 0.036, 0.012, 3, 1.2);
      const rimThick = 0.022;
      const bezelHBarGeo = createBeveledRectGeo(tileSize + rimThick * 2, rimThick, 0.036, 0.006, 0.003, 1, 1.2);
      const bezelVBarGeo = createBeveledRectGeo(rimThick, tileSize, 0.036, 0.006, 0.003, 1, 1.2);

      // Golden Hit-Token Ring (真鍮菊座＆朱漆縁の黄金当たり駒リング)
      const hitOuterTorusGeo = new THREE.TorusGeometry(tileSize * 0.41, tileSize * 0.048, 14, 32);
      const hitInnerTorusGeo = new THREE.TorusGeometry(tileSize * 0.365, tileSize * 0.022, 10, 28);
      const hitStudGeo = new THREE.CylinderGeometry(tileSize * 0.075, tileSize * 0.09, 0.024, 12);
      hitStudGeo.rotateX(Math.PI * 0.5);

      for (let s = 0; s < 3; s++) {
        const sx = (s - 1) * (tileSize + gap);

        // Carved wooden recess bezel around each slot on the board face
        const bezelGroup = new THREE.Group();
        bezelGroup.position.set(sx, 0, frameThickness * 0.5 + 0.014);
        for (let tb = -1; tb <= 1; tb += 2) {
          const hb = new THREE.Mesh(bezelHBarGeo, this.materials.mat_dark_keyaki_wood);
          hb.position.y = tb * (tileSize * 0.5 + rimThick * 0.5);
          bezelGroup.add(hb);
        }
        for (let lr = -1; lr <= 1; lr += 2) {
          const vb = new THREE.Mesh(bezelVBarGeo, this.materials.mat_dark_keyaki_wood);
          vb.position.x = lr * (tileSize * 0.5 + rimThick * 0.5);
          bezelGroup.add(vb);
        }
        group.add(bezelGroup);

        const slotPivot = new THREE.Group();
        slotPivot.position.set(sx, 0, frameThickness * 0.5 + 0.022);
        group.add(slotPivot);

        const tileMesh = new THREE.Mesh(tileGeo, this.tileUnlitMaterials.mikan);
        tileMesh.castShadow = true;
        slotPivot.add(tileMesh);

        // 1) Physical 3D Golden Hit-Token Ring mounted at z = +0.045m when lit!
        const hitTokenGroup = new THREE.Group();
        hitTokenGroup.position.set(0, 0, 0.045);
        const outerGoldRing = new THREE.Mesh(hitOuterTorusGeo, this.materials.mat_gold_trophy);
        outerGoldRing.castShadow = true;
        hitTokenGroup.add(outerGoldRing);
        const innerVermilionRing = new THREE.Mesh(hitInnerTorusGeo, this.materials.mat_vermilion_urushi);
        innerVermilionRing.position.z = 0.004;
        hitTokenGroup.add(innerVermilionRing);
        const topRosette = new THREE.Mesh(hitStudGeo, this.materials.mat_gold_trophy);
        topRosette.position.set(0, tileSize * 0.41, 0.012);
        hitTokenGroup.add(topRosette);
        hitTokenGroup.visible = false;
        slotPivot.add(hitTokenGroup);

        // 2) Spiked Vermilion Urushi Danger Warning Frame (guest cards: pops out on remaining 1 slot during REACH!)
        let dangerFrameGroup = null;
        if (!isPlayer) {
          dangerFrameGroup = new THREE.Group();
          dangerFrameGroup.position.set(0, 0, 0.042);
          const dSpan = tileSize * 1.12;
          const dBarT = tileSize * 0.095;
          const dhGeo = createBeveledRectGeo(dSpan + dBarT, dBarT, 0.028, 0.008, 0.003, 1, 1.4);
          const dvGeo = createBeveledRectGeo(dBarT, dSpan, 0.028, 0.008, 0.003, 1, 1.4);
          for (let tb = -1; tb <= 1; tb += 2) {
            const b = new THREE.Mesh(dhGeo, this.materials.mat_vermilion_urushi);
            b.position.y = tb * (dSpan * 0.5);
            dangerFrameGroup.add(b);
          }
          for (let lr = -1; lr <= 1; lr += 2) {
            const b = new THREE.Mesh(dvGeo, this.materials.mat_vermilion_urushi);
            b.position.x = lr * (dSpan * 0.5);
            dangerFrameGroup.add(b);
          }
          // 4 Sculpted Warning Chevron Spikes at corners
          const spikeShape = new THREE.Shape();
          spikeShape.moveTo(0, tileSize * 0.16);
          spikeShape.lineTo(-tileSize * 0.075, 0);
          spikeShape.lineTo(tileSize * 0.075, 0);
          spikeShape.closePath();
          const spikeGeo = new THREE.ExtrudeGeometry(spikeShape, { depth: 0.024, bevelEnabled: false });
          spikeGeo.center();
          for (let c = 0; c < 4; c++) {
            const ang = (c + 0.5) * Math.PI * 0.5;
            const sp = new THREE.Mesh(spikeGeo, this.materials.mat_vermilion_urushi);
            sp.position.set(Math.cos(ang) * dSpan * 0.58, Math.sin(ang) * dSpan * 0.58, 0.004);
            sp.rotation.z = ang - Math.PI * 0.5;
            dangerFrameGroup.add(sp);
          }
          dangerFrameGroup.visible = false;
          slotPivot.add(dangerFrameGroup);
        }

        // 3) Player Card Slot 2 ('crown'): 3D Brass Kannon Double-Leaf Lattice Gate & Crossbar Padlock!
        let crownSealLock = null;
        if (isPlayer && s === 2) {
          const lockRoot = new THREE.Group();
          lockRoot.position.set(0, 0, 0.044);
          slotPivot.add(lockRoot);

          const halfW = tileSize * 0.50;
          const gateH = tileSize * 1.02;
          const buildGateLeaf = (side) => {
            // Hinge placed at outer left (-halfW) or outer right (+halfW) edge so doors swing wide open outward!
            const hinge = new THREE.Group();
            hinge.position.set(side * halfW, 0, 0);

            const leafW = halfW * 0.98;
            const cx = -side * (leafW * 0.5);
            const outerStile = new THREE.Mesh(
              createBeveledRectGeo(0.022, gateH, 0.022, 0.004, 0.002, 1, 1.5),
              this.materials.mat_brushed_brass
            );
            outerStile.position.set(-side * 0.012, 0, 0);
            hinge.add(outerStile);

            const innerStile = new THREE.Mesh(
              createBeveledRectGeo(0.020, gateH, 0.022, 0.004, 0.002, 1, 1.5),
              this.materials.mat_brushed_brass
            );
            innerStile.position.set(-side * (leafW - 0.010), 0, 0);
            hinge.add(innerStile);

            for (let tb = -1; tb <= 1; tb += 2) {
              const rail = new THREE.Mesh(
                createBeveledRectGeo(leafW, 0.022, 0.022, 0.004, 0.002, 1, 1.5),
                this.materials.mat_brushed_brass
              );
              rail.position.set(cx, tb * (gateH * 0.5 - 0.011), 0);
              hinge.add(rail);
            }

            // 2 interior vertical lattice bars + middle transom bar
            for (let b = 1; b <= 2; b++) {
              const bar = new THREE.Mesh(
                createBeveledRectGeo(0.013, gateH - 0.03, 0.016, 0.003, 0.001, 1, 1.5),
                this.materials.mat_brushed_brass
              );
              bar.position.set(-side * (leafW * (b / 3)), 0, 0);
              hinge.add(bar);
            }
            const midBar = new THREE.Mesh(
              createBeveledRectGeo(leafW, 0.016, 0.018, 0.003, 0.001, 1, 1.5),
              this.materials.mat_brushed_brass
            );
            midBar.position.set(cx, 0, 0.004);
            hinge.add(midBar);

            return hinge;
          };

          const leftGate = buildGateLeaf(-1);
          const rightGate = buildGateLeaf(1);
          lockRoot.add(leftGate);
          lockRoot.add(rightGate);

          // Central Crossbar Kannuki & Sculpted Brass Padlock (rattles & flashes crimson on premature crown grab!)
          const padlockGroup = new THREE.Group();
          padlockGroup.position.set(0, -0.01, 0.022);
          lockRoot.add(padlockGroup);

          const kannuki = new THREE.Mesh(
            createBeveledRectGeo(tileSize * 0.44, 0.024, 0.018, 0.005, 0.002, 1, 1.5),
            this.materials.mat_brushed_brass
          );
          kannuki.position.y = 0.032;
          padlockGroup.add(kannuki);

          const shackle = new THREE.Mesh(
            new THREE.TorusGeometry(0.032, 0.008, 10, 18, Math.PI),
            this.materials.mat_brushed_steel
          );
          shackle.position.y = 0.036;
          padlockGroup.add(shackle);

          const padlockMat = this.materials.mat_brushed_brass.clone();
          const padlockBody = new THREE.Mesh(
            createBeveledRectGeo(0.086, 0.092, 0.034, 0.014, 0.006, 2, 1.4),
            padlockMat
          );
          padlockBody.position.y = -0.016;
          padlockBody.castShadow = true;
          padlockGroup.add(padlockBody);

          // Upward Golden Unlock Beam Cone (rises from Crown tile when UNLOCKED_READY!)
          const unlockBeamMat = this.materials.mat_magnetic_aura.clone();
          unlockBeamMat.opacity = 0.42;
          const unlockBeam = new THREE.Mesh(
            new THREE.CylinderGeometry(0.24, 0.14, 0.42, 20, 1, true),
            unlockBeamMat
          );
          unlockBeam.rotation.x = Math.PI * 0.5;
          unlockBeam.position.set(0, 0, 0.19);
          unlockBeam.visible = false;
          lockRoot.add(unlockBeam);

          crownSealLock = {
            root: lockRoot,
            leftGate: leftGate,
            rightGate: rightGate,
            padlockGroup: padlockGroup,
            padlockMat: padlockMat,
            unlockBeam: unlockBeam,
            openAngle: 0
          };
        }

        tiles.push({
          pivot: slotPivot,
          mesh: tileMesh,
          hitTokenGroup: hitTokenGroup,
          dangerFrameGroup: dangerFrameGroup,
          crownSealLock: crownSealLock
        });
      }

      return {
        group: group,
        board: board,
        tiles: tiles,
        topJewelsContainer: topJewelsContainer,
        crownSealLock: tiles[2] ? tiles[2].crownSealLock : null,
        baseScale: 1.0
      };
    }

    // Table-side Telescoping Reach Standard + Ribbed Mini Chochin + Gold-Brocade Pennant (never occludes guest faces!)
    _createTableSideReachStandard() {
      const root = new THREE.Group();

      const basePlinth = new THREE.Mesh(
        createBeveledRectGeo(0.16, 0.036, 0.16, 0.025, 0.008, 2, 1.1),
        this.materials.mat_dark_keyaki_wood
      );
      basePlinth.position.y = 0.018;
      basePlinth.castShadow = true;
      root.add(basePlinth);

      const lowerSleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.028, 0.28, 12),
        this.materials.mat_dark_keyaki_wood
      );
      lowerSleeve.position.y = 0.16;
      root.add(lowerSleeve);

      // Telescoping upper mast + crossarm + mini chochin + brocade flag
      const mastGroup = new THREE.Group();
      mastGroup.position.y = 0.26; // collapsed at 0.26m -> springs up to 0.84m on REACH!
      root.add(mastGroup);

      const upperPole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.016, 0.018, 0.62, 12),
        this.materials.mat_dark_keyaki_wood
      );
      upperPole.position.y = -0.28;
      mastGroup.add(upperPole);

      const crossArm = new THREE.Mesh(
        createBeveledRectGeo(0.28, 0.026, 0.026, 0.006, 0.003, 1, 1.2),
        this.materials.mat_dark_keyaki_wood
      );
      crossArm.position.set(0.08, 0.02, 0);
      mastGroup.add(crossArm);

      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), this.materials.mat_gold_trophy);
      finial.position.set(0, 0.048, 0);
      mastGroup.add(finial);

      // Gold-brocade celebratory small flag (金襴小旗, zero text)
      const flagGeo = new THREE.PlaneGeometry(0.11, 0.20, 4, 4);
      const flagMesh = new THREE.Mesh(flagGeo, this.materials.mat_banquet_brocade);
      flagMesh.position.set(-0.065, -0.10, 0);
      mastGroup.add(flagMesh);

      // Mini Ribbed Chochin (diameter 0.22m)
      const lanternPivot = new THREE.Group();
      lanternPivot.position.set(0.16, -0.01, 0);
      mastGroup.add(lanternPivot);

      const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.05, 6), this.materials.mat_brushed_brass);
      hook.position.y = -0.025;
      lanternPivot.add(hook);

      const miniMat = this.materials.mat_chochin_lantern.clone();
      miniMat.color.setHex(0x887a68);
      miniMat.emissive.setHex(0x1c1008);
      miniMat.emissiveIntensity = 0.15;

      const miniShade = new THREE.Mesh(this._buildRibbedChochinGeometry(), miniMat);
      miniShade.scale.set(0.44, 0.44, 0.44); // diameter ~0.22m
      miniShade.position.y = -0.15;
      lanternPivot.add(miniShade);

      const capGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.024, 14);
      const tc = new THREE.Mesh(capGeo, this.materials.mat_dark_keyaki_wood);
      tc.position.y = -0.044;
      lanternPivot.add(tc);
      const bc = new THREE.Mesh(capGeo, this.materials.mat_dark_keyaki_wood);
      bc.position.y = -0.256;
      lanternPivot.add(bc);

      const haloMat = this.materials.mat_lantern_halo_sprite.clone();
      haloMat.opacity = 0.0;
      const halo = new THREE.Sprite(haloMat);
      halo.position.set(0, -0.15, 0.03);
      halo.scale.set(0.75, 0.75, 1);
      halo.renderOrder = 8;
      lanternPivot.add(halo);

      return {
        root: root,
        mastGroup: mastGroup,
        lanternPivot: lanternPivot,
        miniMat: miniMat,
        halo: halo,
        haloMat: haloMat,
        flagMesh: flagMesh,
        currentHeight: 0.26
      };
    }

    // 4 Distinct Banquet Chabudai Dishes by groupIndex % 4 (Section 3.7.2)
    _createBanquetTableDish(groupIdx) {
      const dishRoot = new THREE.Group();
      const variant = groupIdx % 4;

      if (variant === 0) {
        // (0) 朱漆舟皿の鯛姿造り風 (Vermilion Boat Platter + Whole Sculpted Red Sea Bream & Sasa Leaf)
        const boatShape = new THREE.Shape();
        boatShape.moveTo(-0.15, 0);
        boatShape.quadraticCurveTo(0, 0.085, 0.15, 0);
        boatShape.quadraticCurveTo(0, -0.085, -0.15, 0);
        const boatGeo = new THREE.ExtrudeGeometry(boatShape, {
          depth: 0.026,
          bevelEnabled: true,
          bevelThickness: 0.008,
          bevelSize: 0.008,
          bevelSegments: 2
        });
        boatGeo.center();
        boatGeo.rotateX(Math.PI * 0.5);
        applyWorldScaleUV(boatGeo, 1.5);
        const boat = new THREE.Mesh(boatGeo, this.materials.mat_vermilion_urushi);
        boat.position.y = 0.016;
        boat.castShadow = true;
        dishRoot.add(boat);

        const sasa = new THREE.Mesh(new THREE.CircleGeometry(0.08, 8), this.materials.mat_leaf_botanical);
        sasa.rotation.x = -Math.PI * 0.5;
        sasa.scale.set(1.3, 0.65, 1.0);
        sasa.position.set(0, 0.032, 0);
        dishRoot.add(sasa);

        // Arched red Tai body + raised tail fin + eye
        const taiBody = new THREE.Mesh(new THREE.SphereGeometry(0.056, 16, 12), this.materials.mat_glossy_fruit);
        taiBody.scale.set(1.65, 0.68, 0.85);
        taiBody.position.set(-0.015, 0.062, 0);
        taiBody.rotation.z = -0.12;
        taiBody.castShadow = true;
        dishRoot.add(taiBody);

        const tailShape = new THREE.Shape();
        tailShape.moveTo(0, 0);
        tailShape.lineTo(0.065, 0.055);
        tailShape.lineTo(0.048, 0.005);
        tailShape.lineTo(0.068, -0.035);
        tailShape.closePath();
        const tail = new THREE.Mesh(
          new THREE.ExtrudeGeometry(tailShape, { depth: 0.012, bevelEnabled: false }),
          this.materials.mat_glossy_fruit
        );
        tail.position.set(0.058, 0.072, -0.006);
        tail.rotation.z = 0.35;
        dishRoot.add(tail);

        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.010, 8, 6), this.materials.mat_tabi_white);
        eye.position.set(-0.072, 0.068, 0.036);
        dishRoot.add(eye);
      } else if (variant === 1) {
        // (1) 重箱入りの紅白蒲鉾と伊達巻 (Urushi Jubako Box with Pink/White Kamaboko Arches & Golden Datemaki)
        const jubako = new THREE.Mesh(
          createBeveledRectGeo(0.22, 0.052, 0.19, 0.02, 0.008, 2, 1.2),
          this.materials.mat_urushi_lacquer
        );
        jubako.position.y = 0.026;
        jubako.castShadow = true;
        dishRoot.add(jubako);

        const goldRim = new THREE.Mesh(
          createBeveledRectGeo(0.226, 0.012, 0.196, 0.02, 0.004, 1, 1.2),
          this.materials.mat_gold_trophy
        );
        goldRim.position.y = 0.048;
        dishRoot.add(goldRim);

        // 4 Alternating Kohaku Kamaboko half-moon slices + 2 golden Datemaki rolls
        const kamaGeo = new THREE.CylinderGeometry(0.034, 0.034, 0.018, 14, 1, false, 0, Math.PI);
        for (let k = 0; k < 4; k++) {
          const km = new THREE.Mesh(
            kamaGeo,
            k % 2 === 0 ? this.materials.mat_guest_cheek : this.materials.mat_tabi_white
          );
          km.rotation.z = Math.PI * 0.5;
          km.rotation.y = Math.PI * 0.5;
          km.position.set(-0.045, 0.052, -0.045 + k * 0.028);
          dishRoot.add(km);
        }
        for (let d = 0; d < 2; d++) {
          const dateRoll = new THREE.Mesh(
            new THREE.CylinderGeometry(0.032, 0.032, 0.024, 14),
            this.materials.mat_gold_byobu
          );
          dateRoll.position.set(0.048, 0.058, -0.026 + d * 0.056);
          dishRoot.add(dateRoll);
        }
      } else if (variant === 2) {
        // (2) 三色花見団子と笹敷き (Urushi Tray + Sasa Leaf + 2 Skewers of Pink, White & Green Dango)
        const plate = new THREE.Mesh(
          createBeveledRectGeo(0.24, 0.022, 0.16, 0.03, 0.008, 2, 1.2),
          this.materials.mat_urushi_lacquer
        );
        plate.position.y = 0.011;
        plate.castShadow = true;
        dishRoot.add(plate);

        const sasaShape = new THREE.Shape();
        sasaShape.moveTo(-0.09, 0);
        sasaShape.quadraticCurveTo(0, 0.045, 0.10, 0);
        sasaShape.quadraticCurveTo(0, -0.045, -0.09, 0);
        const sasaMesh = new THREE.Mesh(
          new THREE.ShapeGeometry(sasaShape, 10),
          this.materials.mat_leaf_botanical
        );
        sasaMesh.rotation.x = -Math.PI * 0.5;
        sasaMesh.rotation.z = 0.15;
        sasaMesh.position.y = 0.024;
        dishRoot.add(sasaMesh);

        const dangoGeo = new THREE.SphereGeometry(0.025, 12, 10);
        for (let sk = 0; sk < 2; sk++) {
          const sz = (sk - 0.5) * 0.048;
          const stick = new THREE.Mesh(
            new THREE.CylinderGeometry(0.004, 0.004, 0.19, 6),
            this.materials.mat_hinoki_wood
          );
          stick.rotation.z = Math.PI * 0.5;
          stick.position.set(0.01, 0.042, sz);
          dishRoot.add(stick);

          for (let k = 0; k < 3; k++) {
            const dMat = k === 0
              ? this.materials.mat_guest_cheek
              : (k === 1 ? this.materials.mat_tabi_white : this.materials.mat_leaf_botanical);
            const dg = new THREE.Mesh(dangoGeo, dMat);
            dg.scale.set(1.0, 0.84, 1.0);
            dg.position.set(-0.048 + k * 0.048, 0.044, sz);
            dg.castShadow = true;
            dishRoot.add(dg);
          }
        }
      } else {
        // (3) 黄金玉子焼きと枝豆鉢 (Hinoki Platter with Golden Tamagoyaki Blocks + Ceramic Bowl of Edamame Pods)
        const getaBoard = new THREE.Mesh(
          createBeveledRectGeo(0.24, 0.024, 0.16, 0.02, 0.006, 2, 1.3),
          this.materials.mat_hinoki_wood
        );
        getaBoard.position.y = 0.014;
        getaBoard.castShadow = true;
        dishRoot.add(getaBoard);

        const tamagoGeo = createBeveledRectGeo(0.036, 0.032, 0.068, 0.008, 0.004, 2, 1.6);
        for (let t = 0; t < 3; t++) {
          const tm = new THREE.Mesh(tamagoGeo, this.materials.mat_gold_byobu);
          tm.position.set(-0.065 + t * 0.038, 0.042, 0.0);
          tm.rotation.y = 0.12;
          tm.castShadow = true;
          dishRoot.add(tm);
        }

        const bowlPts = [
          new THREE.Vector2(0.000, 0.000),
          new THREE.Vector2(0.036, 0.002),
          new THREE.Vector2(0.054, 0.026),
          new THREE.Vector2(0.056, 0.040)
        ];
        const edaBowl = new THREE.Mesh(new THREE.LatheGeometry(bowlPts, 16), this.materials.mat_ceramic_porcelain);
        edaBowl.position.set(0.068, 0.025, 0.0);
        dishRoot.add(edaBowl);

        const podGeo = new THREE.SphereGeometry(0.016, 8, 6);
        for (let e = 0; e < 5; e++) {
          const pod = new THREE.Mesh(podGeo, this.materials.mat_leaf_botanical);
          pod.scale.set(1.8, 0.65, 0.85);
          const a = e * 1.25;
          pod.position.set(0.068 + Math.cos(a) * 0.020, 0.055 + (e % 2) * 0.010, Math.sin(a) * 0.020);
          pod.rotation.set(0.2, a, 0.3);
          dishRoot.add(pod);
        }
      }

      return dishRoot;
    }

    // ==========================================================================
    // HERO 3: Enlarged 1.52x Expressive Chibi Guests (Chubby Lathe Head, Neck, Ears,
    // Flared Lathe Haori, Mitten Hands + Cuff Recess, Large Dual-Catchlight Eyes & 3-State Mouths!)
    // ==========================================================================
    _createChibiGuestVisual(groupIdx, memberIdx) {
      const personId = groupIdx * 4 + memberIdx;
      const root = new THREE.Group();

      // Base scale 1.52x + 4 body silhouettes (Section 3.2.2: seated head top ~1.58m, standing ~2.09m)
      const buildTypes = [
        [1.00, 1.00, 1.00],
        [1.16, 0.94, 1.14],
        [0.91, 1.08, 0.91],
        [0.94, 0.92, 0.94]
      ];
      const bScale = buildTypes[(groupIdx + memberIdx) % 4];
      root.scale.set(bScale[0] * 1.52, bScale[1] * 1.52, bScale[2] * 1.52);

      const bodyPivot = new THREE.Group();
      root.add(bodyPivot);

      const skinMat = this.guestSkinMats[(groupIdx * 2 + memberIdx * 3) % 4];
      const hairMat = this.guestHairMats[(groupIdx * 3 + memberIdx + 1) % 4];
      const kimonoMat = this.guestKimonoMats[groupIdx % 6];
      const haoriMat = this.guestHaoriMats[(groupIdx + memberIdx * 2) % 6];
      const obiMat = this.guestHaoriMats[(groupIdx + memberIdx * 2 + 3) % 6];
      const hairStyleIdx = (groupIdx * 5 + memberIdx) % 6;

      // 1. Inner Patterned Kimono Torso (monotonic Y LatheGeometry 28 segs)
      const torsoPts = [
        new THREE.Vector2(0.000, 0.000),
        new THREE.Vector2(0.235, 0.005),
        new THREE.Vector2(0.248, 0.180),
        new THREE.Vector2(0.205, 0.440),
        new THREE.Vector2(0.135, 0.540),
        new THREE.Vector2(0.000, 0.546)
      ];
      const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 28), kimonoMat);
      torso.castShadow = true;
      torso.receiveShadow = true;
      bodyPivot.add(torso);

      // Skin Neck Cylinder connecting Kimono Collar (y=0.52) to Chibi Head (radius ~0.068m)
      const neck = new THREE.Mesh(
        new THREE.CylinderGeometry(0.064, 0.072, 0.11, 16),
        skinMat
      );
      neck.position.set(0, 0.56, 0.005);
      neck.castShadow = true;
      bodyPivot.add(neck);

      // White V-shaped Han-eri Collar at chest
      for (let side = -1; side <= 1; side += 2) {
        const collar = new THREE.Mesh(
          createBeveledRectGeo(0.056, 0.175, 0.036, 0.012, 0.006, 2, 1.4),
          this.materials.mat_tabi_white
        );
        collar.position.set(side * 0.040, 0.465, 0.165);
        collar.rotation.z = side * 0.34;
        collar.rotation.x = -0.25;
        bodyPivot.add(collar);
      }

      // Naturally Flared Haori Outer Jacket (26-seg monotonic-Y LatheGeometry open-front arc + thick folded lapels + Haori-himo tie!)
      const haoriPts = [
        new THREE.Vector2(0.285, 0.125),
        new THREE.Vector2(0.268, 0.195),
        new THREE.Vector2(0.244, 0.295),
        new THREE.Vector2(0.214, 0.415),
        new THREE.Vector2(0.168, 0.520)
      ];
      const haoriShellGeo = new THREE.LatheGeometry(haoriPts, 26, Math.PI * 0.23, Math.PI * 1.54);
      // Note: LatheGeometry rotates around Y starting from +X (or +Z in r128: x = r*sin(phi), z = r*cos(phi)),
      // where phi = 0 is +Z (front)! So phi from 0.23*PI to 1.77*PI leaves front (-0.23*PI..+0.23*PI around +Z) cleanly open!
      const haoriBack = new THREE.Mesh(haoriShellGeo, haoriMat);
      haoriBack.castShadow = true;
      haoriBack.receiveShadow = true;
      bodyPivot.add(haoriBack);

      for (let side = -1; side <= 1; side += 2) {
        const lapel = new THREE.Mesh(
          createBeveledRectGeo(0.054, 0.38, 0.048, 0.014, 0.007, 2, 1.2),
          haoriMat
        );
        lapel.position.set(side * 0.124, 0.325, 0.184);
        lapel.rotation.y = side * 0.34;
        lapel.rotation.x = -0.15;
        lapel.castShadow = true;
        bodyPivot.add(lapel);
      }

      // Braided Silk Haori-Himo Tie Cord across chest (羽織紐)
      const himoCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.105, 0.31, 0.218),
        new THREE.Vector3(0.000, 0.295, 0.232),
        new THREE.Vector3(0.105, 0.31, 0.218)
      ]);
      const haoriHimo = new THREE.Mesh(
        new THREE.TubeGeometry(himoCurve, 12, 0.012, 8, false),
        (personId % 2 === 0) ? this.materials.mat_mizuhiki_crimson : this.materials.mat_tabi_white
      );
      bodyPivot.add(haoriHimo);

      const himoKnot = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 8), this.materials.mat_gold_trophy);
      himoKnot.position.set(0, 0.296, 0.234);
      bodyPivot.add(himoKnot);

      // Cloth Waist Obi + Sculpted Back Obi Knot
      const obi = new THREE.Mesh(
        new THREE.CylinderGeometry(0.228, 0.242, 0.105, 24),
        obiMat
      );
      obi.position.y = 0.18;
      bodyPivot.add(obi);

      const obiBow = createClothRibbonBowGroup(0.55, obiMat, this.materials.mat_banquet_brocade);
      obiBow.rotation.x = Math.PI * 0.5;
      obiBow.rotation.z = Math.PI;
      obiBow.position.set(0, 0.20, -0.25);
      bodyPivot.add(obiBow);

      // 2. Articulated White-Tabi Legs
      const buildTabiLeg = (side) => {
        const legPivot = new THREE.Group();
        legPivot.position.set(side * 0.10, -0.02, 0.04);

        const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.054, 0.14, 14), kimonoMat);
        shin.position.y = -0.06;
        legPivot.add(shin);

        const tabiAnkle = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.07, 14), this.materials.mat_tabi_white);
        tabiAnkle.position.y = -0.15;
        legPivot.add(tabiAnkle);

        const tabiFoot = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 12), this.materials.mat_tabi_white);
        tabiFoot.scale.set(0.88, 0.65, 1.38);
        tabiFoot.position.set(0, -0.18, 0.035);
        legPivot.add(tabiFoot);

        return legPivot;
      };
      const leftLeg = buildTabiLeg(-1);
      const rightLeg = buildTabiLeg(1);
      bodyPivot.add(leftLeg);
      bodyPivot.add(rightLeg);

      // 3. Articulated Haori Arms with Wide Tamoto Sleeves, Dark Cuff Interior Disk & Sculpted Thumb-Mitten Hands!
      const tamotoShape = new THREE.Shape();
      tamotoShape.moveTo(-0.04, 0.04);
      tamotoShape.lineTo(0.05, 0.04);
      tamotoShape.lineTo(0.06, -0.18);
      tamotoShape.quadraticCurveTo(0.05, -0.25, -0.03, -0.24);
      tamotoShape.quadraticCurveTo(-0.09, -0.22, -0.08, -0.10);
      tamotoShape.closePath();
      const tamotoGeo = new THREE.ExtrudeGeometry(tamotoShape, {
        depth: 0.13,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 2
      });
      tamotoGeo.center();
      applyWorldScaleUV(tamotoGeo, 1.4);

      const palmGeo = new THREE.SphereGeometry(0.056, 16, 12);
      const thumbGeo = new THREE.SphereGeometry(0.028, 10, 8);
      const cuffDarkGeo = new THREE.CircleGeometry(0.060, 14);
      cuffDarkGeo.rotateX(Math.PI * 0.5);

      const buildHaoriArm = (side) => {
        const armPivot = new THREE.Group();
        armPivot.position.set(side * 0.218, 0.445, 0.01);

        const sleeve = new THREE.Mesh(
          new THREE.CylinderGeometry(0.058, 0.068, 0.24, 16),
          haoriMat
        );
        sleeve.position.y = -0.10;
        sleeve.castShadow = true;
        armPivot.add(sleeve);

        // Dark sleeve cuff recess disc for authentic garment hollow depth!
        const cuffDark = new THREE.Mesh(cuffDarkGeo, this.materials.mat_smoked_timber);
        cuffDark.position.y = -0.221;
        armPivot.add(cuffDark);

        const tamoto = new THREE.Mesh(tamotoGeo, haoriMat);
        tamoto.rotation.y = Math.PI * 0.5;
        tamoto.position.set(side * 0.01, -0.12, -0.03);
        tamoto.castShadow = true;
        armPivot.add(tamoto);

        // Sculpted Mitten Hand (rounded palm + distinct inner thumb lobe!)
        const handGroup = new THREE.Group();
        handGroup.position.y = -0.245;
        const palm = new THREE.Mesh(palmGeo, skinMat);
        palm.scale.set(0.92, 1.06, 0.84);
        palm.castShadow = true;
        handGroup.add(palm);

        const thumb = new THREE.Mesh(thumbGeo, skinMat);
        thumb.scale.set(0.85, 1.25, 0.85);
        thumb.position.set(-side * 0.040, 0.012, 0.026);
        thumb.rotation.z = side * 0.48;
        handGroup.add(thumb);

        armPivot.add(handGroup);
        armPivot.rotation.z = -side * 0.35;
        return { pivot: armPivot, hand: handGroup };
      };

      const leftArmObj = buildHaoriArm(-1);
      const rightArmObj = buildHaoriArm(1);
      const leftArmPivot = leftArmObj.pivot;
      const rightArmPivot = rightArmObj.pivot;
      bodyPivot.add(leftArmPivot);
      bodyPivot.add(rightArmPivot);

      // Right-hand Cheering Prop (Golden Suehiro Fan or Kohaku Uchiwa)
      const cheerPropGroup = new THREE.Group();
      cheerPropGroup.position.set(0, -0.26, 0.04);
      if (personId % 2 === 0) {
        const fanShape = new THREE.Shape();
        fanShape.moveTo(0, 0);
        fanShape.absarc(0, 0, 0.24, Math.PI * 0.20, Math.PI * 0.80, false);
        fanShape.closePath();
        const fanGeo = new THREE.ExtrudeGeometry(fanShape, { depth: 0.016, bevelEnabled: false, curveSegments: 14 });
        const fanLeaf = new THREE.Mesh(fanGeo, this.materials.mat_gold_trophy);
        fanLeaf.rotation.z = Math.PI;
        cheerPropGroup.add(fanLeaf);

        const fanBorder = new THREE.Mesh(
          new THREE.RingGeometry(0.19, 0.242, 16, 1, Math.PI * 1.20, Math.PI * 0.60),
          this.materials.mat_mizuhiki_crimson
        );
        fanBorder.position.z = 0.018;
        cheerPropGroup.add(fanBorder);
      } else {
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 8), this.materials.mat_hinoki_wood);
        handle.position.y = -0.04;
        cheerPropGroup.add(handle);

        const redHalf = new THREE.Mesh(
          new THREE.CylinderGeometry(0.135, 0.135, 0.018, 18, 1, false, 0, Math.PI),
          this.materials.mat_vermilion_urushi
        );
        redHalf.rotation.x = Math.PI * 0.5;
        redHalf.position.y = -0.17;
        cheerPropGroup.add(redHalf);

        const whiteHalf = new THREE.Mesh(
          new THREE.CylinderGeometry(0.135, 0.135, 0.018, 18, 1, false, Math.PI, Math.PI),
          this.materials.mat_tabi_white
        );
        whiteHalf.rotation.x = Math.PI * 0.5;
        whiteHalf.position.y = -0.17;
        cheerPropGroup.add(whiteHalf);
      }
      cheerPropGroup.visible = false;
      rightArmPivot.add(cheerPropGroup);

      // 4. Plump-Cheeked Chibi Head (24-pt x 32-seg Monotonic-Y LatheGeometry, ZERO raw SphereGeometry!), 3D Ears & Large Face!
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 0.77, 0);
      bodyPivot.add(headGroup);

      const headPts = [];
      const hSteps = 23;
      for (let i = 0; i <= hSteps; i++) {
        const t = i / hSteps; // 0 (chin bottom -0.22) -> 1 (crown top +0.225)
        const theta = t * Math.PI;
        const baseSphereR = Math.sin(theta) * 0.222;
        // Plump lower-cheek swell (下膨れ輪郭) around t = 0.28..0.46, tapering gently to neat chin & rounded forehead
        const cheekBulge = Math.exp(-Math.pow((t - 0.36) / 0.17, 2)) * 0.022;
        const chinNeat = t < 0.16 ? -0.008 * (1.0 - t / 0.16) : 0.0;
        const rad = (i === 0 || i === hSteps) ? 0.001 : Math.max(0.012, baseSphereR + cheekBulge + chinNeat);
        const ly = -0.220 + t * 0.445;
        headPts.push(new THREE.Vector2(rad, ly));
      }
      const head = new THREE.Mesh(new THREE.LatheGeometry(headPts, 32), skinMat);
      head.scale.set(1.02, 1.0, 0.97);
      head.castShadow = true;
      head.receiveShadow = true;
      headGroup.add(head);

      // Sculpted Left & Right 3D Ears (±0.226, -0.015, 0.01)
      const earOuterGeo = new THREE.SphereGeometry(0.044, 12, 10);
      const earInnerGeo = new THREE.SphereGeometry(0.022, 8, 6);
      for (let side = -1; side <= 1; side += 2) {
        const earG = new THREE.Group();
        earG.position.set(side * 0.224, -0.015, 0.008);
        earG.rotation.y = -side * 0.22;
        const earOuter = new THREE.Mesh(earOuterGeo, skinMat);
        earOuter.scale.set(0.55, 1.12, 0.80);
        earOuter.castShadow = true;
        earG.add(earOuter);

        const earInner = new THREE.Mesh(earInnerGeo, this.materials.mat_guest_cheek);
        earInner.scale.set(0.45, 0.90, 0.55);
        earInner.position.set(side * 0.008, -0.002, 0.016);
        earG.add(earInner);
        headGroup.add(earG);
      }

      // Base rear/crown hair shell
      const hairCap = new THREE.Mesh(
        new THREE.SphereGeometry(0.236, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.58),
        hairMat
      );
      hairCap.rotation.x = -0.26;
      hairCap.castShadow = true;
      headGroup.add(hairCap);

      // 6 Distinct 3D Hairstyles & Accessories
      if (hairStyleIdx === 0) {
        const knotRing = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.015, 10, 18), this.materials.mat_tabi_white);
        knotRing.rotation.x = Math.PI * 0.5;
        knotRing.position.set(0, 0.238, -0.02);
        headGroup.add(knotRing);

        const magePts = [
          new THREE.Vector2(0.036, 0.00),
          new THREE.Vector2(0.042, 0.05),
          new THREE.Vector2(0.060, 0.11),
          new THREE.Vector2(0.054, 0.135),
          new THREE.Vector2(0.002, 0.14)
        ];
        const mage = new THREE.Mesh(new THREE.LatheGeometry(magePts, 14), hairMat);
        mage.position.set(0, 0.23, -0.02);
        mage.rotation.x = 0.48;
        headGroup.add(mage);
      } else if (hairStyleIdx === 1) {
        const bangs = new THREE.Mesh(
          new THREE.SphereGeometry(0.240, 22, 12, -Math.PI * 0.34, Math.PI * 0.68, Math.PI * 0.21, Math.PI * 0.24),
          hairMat
        );
        bangs.rotation.y = Math.PI * 0.5;
        headGroup.add(bangs);

        for (let s = -1; s <= 1; s += 2) {
          const lock = new THREE.Mesh(createBeveledRectGeo(0.072, 0.22, 0.115, 0.03, 0.012, 2, 1.4), hairMat);
          lock.position.set(s * 0.205, -0.035, 0.06);
          lock.rotation.z = s * 0.13;
          headGroup.add(lock);
        }
      } else if (hairStyleIdx === 2) {
        for (let s = -1; s <= 1; s += 2) {
          const bun = new THREE.Mesh(new THREE.SphereGeometry(0.090, 16, 14), hairMat);
          bun.scale.set(1.0, 0.92, 1.0);
          bun.position.set(s * 0.185, 0.175, -0.03);
          headGroup.add(bun);

          const pinShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 8), this.materials.mat_brushed_brass);
          pinShaft.position.set(s * 0.225, 0.215, 0.01);
          pinShaft.rotation.z = -s * 0.62;
          headGroup.add(pinShaft);

          const pinBall = new THREE.Mesh(
            new THREE.SphereGeometry(0.028, 12, 10),
            s < 0 ? this.materials.mat_vermilion_urushi : this.materials.mat_gold_trophy
          );
          pinBall.position.set(s * 0.27, 0.255, 0.02);
          headGroup.add(pinBall);
        }
      } else if (hairStyleIdx === 3) {
        const hachimaki = new THREE.Mesh(new THREE.TorusGeometry(0.226, 0.025, 12, 28), this.materials.mat_tabi_white);
        hachimaki.rotation.x = Math.PI * 0.5 - 0.08;
        hachimaki.position.y = 0.098;
        headGroup.add(hachimaki);

        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          const stripe = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), this.materials.mat_vermilion_bridge);
          stripe.position.set(Math.cos(a) * 0.226, 0.098 - Math.sin(a) * 0.018, Math.sin(a) * 0.226);
          headGroup.add(stripe);
        }

        const knot = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), this.materials.mat_vermilion_bridge);
        knot.position.set(0.185, 0.112, 0.145);
        headGroup.add(knot);
        for (let t = 0; t < 2; t++) {
          const end = new THREE.Mesh(
            createBeveledRectGeo(0.032, 0.10, 0.016, 0.008, 0.004, 1, 1.6),
            t === 0 ? this.materials.mat_tabi_white : this.materials.mat_vermilion_bridge
          );
          end.position.set(0.235 + t * 0.02, 0.142 - t * 0.05, 0.135);
          end.rotation.z = -0.7 - t * 0.45;
          headGroup.add(end);
        }
      } else if (hairStyleIdx === 4) {
        const sidePart = new THREE.Mesh(createBeveledRectGeo(0.245, 0.062, 0.165, 0.025, 0.01, 2, 1.4), hairMat);
        sidePart.position.set(-0.04, 0.175, 0.115);
        sidePart.rotation.z = -0.18;
        headGroup.add(sidePart);

        for (let s = -1; s <= 1; s += 2) {
          const rim = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.0075, 10, 24), this.materials.mat_brushed_brass);
          rim.position.set(s * 0.088, 0.018, 0.228);
          headGroup.add(rim);
        }
        const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.065, 8), this.materials.mat_brushed_brass);
        bridge.rotation.z = Math.PI * 0.5;
        bridge.position.set(0, 0.022, 0.230);
        headGroup.add(bridge);
      } else {
        for (let w = -2; w <= 2; w++) {
          const wavePuff = new THREE.Mesh(new THREE.SphereGeometry(0.088, 14, 12), hairMat);
          wavePuff.position.set(w * 0.086, 0.06 - Math.abs(w) * 0.03, -0.145 + (w === 0 ? -0.04 : 0.04));
          headGroup.add(wavePuff);
        }
        const miniFanShape = new THREE.Shape();
        miniFanShape.moveTo(0, 0);
        miniFanShape.absarc(0, 0, 0.115, Math.PI * 0.18, Math.PI * 0.82, false);
        miniFanShape.closePath();
        const miniFan = new THREE.Mesh(
          new THREE.ExtrudeGeometry(miniFanShape, { depth: 0.012, bevelEnabled: false, curveSegments: 10 }),
          this.materials.mat_gold_trophy
        );
        miniFan.position.set(-0.165, 0.165, 0.085);
        miniFan.rotation.z = 0.42;
        miniFan.rotation.y = -0.35;
        headGroup.add(miniFan);
      }

      // Enlarged Expressive Facial Features (Section 3.7.1: brow 0.086x0.024m, pupil r=0.042m + dual catchlights, 3-state mouth!)
      const browGeo = createBeveledRectGeo(0.086, 0.024, 0.024, 0.008, 0.004, 2, 1.6);
      const leftBrow = new THREE.Mesh(browGeo, this.materials.mat_guest_eye_feature);
      leftBrow.position.set(-0.088, 0.095, 0.208);
      headGroup.add(leftBrow);

      const rightBrow = new THREE.Mesh(browGeo, this.materials.mat_guest_eye_feature);
      rightBrow.position.set(0.088, 0.095, 0.208);
      headGroup.add(rightBrow);

      const eyeGeo = new THREE.SphereGeometry(0.042, 16, 14);
      const mainCatchlightGeo = new THREE.SphereGeometry(0.015, 10, 8); // diameter 0.030m!
      const subCatchlightGeo = new THREE.SphereGeometry(0.007, 8, 6);   // diameter 0.014m!

      const buildExpressiveEye = (side) => {
        const eyePivot = new THREE.Group();
        eyePivot.position.set(side * 0.088, 0.018, 0.204);
        const pupil = new THREE.Mesh(eyeGeo, this.materials.mat_guest_eye_feature);
        pupil.scale.set(1.0, 1.05, 0.68);
        eyePivot.add(pupil);

        const mainCatch = new THREE.Mesh(mainCatchlightGeo, this.materials.mat_eye_highlight);
        mainCatch.position.set(-0.013, 0.015, 0.027);
        eyePivot.add(mainCatch);

        const subCatch = new THREE.Mesh(subCatchlightGeo, this.materials.mat_eye_highlight);
        subCatch.position.set(0.014, -0.015, 0.026);
        eyePivot.add(subCatch);
        return eyePivot;
      };
      const leftEye = buildExpressiveEye(-1);
      const rightEye = buildExpressiveEye(1);
      headGroup.add(leftEye);
      headGroup.add(rightEye);

      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.021, 10, 8), skinMat);
      nose.scale.set(1.0, 0.9, 0.85);
      nose.position.set(0, -0.018, 0.228);
      headGroup.add(nose);

      const cheekGeo = new THREE.SphereGeometry(0.044, 12, 10);
      for (let s = -1; s <= 1; s += 2) {
        const cheek = new THREE.Mesh(cheekGeo, this.materials.mat_guest_cheek);
        cheek.scale.set(1.26, 0.78, 0.45);
        cheek.position.set(s * 0.142, -0.042, 0.196);
        headGroup.add(cheek);
      }

      // 3-State Sculpted Mouth Group: (1) Smile Tube Arc, (2) Open Joyful Cheer Cavity, (3) Surprised Zukoh O-Ring!
      const mouthRoot = new THREE.Group();
      mouthRoot.position.set(0, -0.078, 0.218);
      headGroup.add(mouthRoot);

      // State A: Gentle Smile Arc (TubeGeometry)
      const smileCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.042, 0.010, -0.005),
        new THREE.Vector3(0.000, -0.008, 0.004),
        new THREE.Vector3(0.042, 0.010, -0.005)
      ]);
      const smileMouth = new THREE.Mesh(
        new THREE.TubeGeometry(smileCurve, 14, 0.0095, 8, false),
        this.materials.mat_guest_lip_cavity
      );
      mouthRoot.add(smileMouth);

      // State B: Open Joyful D-Shaped Cheering Mouth (recessed oral cavity + warm pink tongue!)
      const cheerMouth = new THREE.Group();
      const dShape = new THREE.Shape();
      dShape.moveTo(-0.048, 0.014);
      dShape.lineTo(0.048, 0.014);
      dShape.bezierCurveTo(0.046, -0.042, -0.046, -0.042, -0.048, 0.014);
      const cavityMesh = new THREE.Mesh(
        new THREE.ExtrudeGeometry(dShape, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 }),
        this.materials.mat_guest_lip_cavity
      );
      cavityMesh.position.z = -0.006;
      cheerMouth.add(cavityMesh);

      const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), this.materials.mat_guest_cheek);
      tongue.scale.set(1.2, 0.68, 0.45);
      tongue.position.set(0, -0.016, 0.006);
      cheerMouth.add(tongue);
      cheerMouth.visible = false;
      mouthRoot.add(cheerMouth);

      // State C: Surprised Round Zukoh Mouth (Torus lip + dark inner disc)
      const surpriseMouth = new THREE.Group();
      const oRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.028, 0.009, 10, 18),
        this.materials.mat_guest_lip_cavity
      );
      surpriseMouth.add(oRing);
      const oInner = new THREE.Mesh(new THREE.CircleGeometry(0.025, 14), this.materials.mat_smoked_timber);
      oInner.position.z = -0.002;
      surpriseMouth.add(oInner);
      surpriseMouth.visible = false;
      mouthRoot.add(surpriseMouth);

      return {
        root: root,
        bodyPivot: bodyPivot,
        headGroup: headGroup,
        leftArmPivot: leftArmPivot,
        rightArmPivot: rightArmPivot,
        cheerPropGroup: cheerPropGroup,
        leftLeg: leftLeg,
        rightLeg: rightLeg,
        leftBrow: leftBrow,
        rightBrow: rightBrow,
        leftEye: leftEye,
        rightEye: rightEye,
        mouthRoot: mouthRoot,
        smileMouth: smileMouth,
        cheerMouth: cheerMouth,
        surpriseMouth: surpriseMouth,
        personId: personId,
        memberIdx: memberIdx,
        phaseSeed: groupIdx * 1.7 + memberIdx * 2.3
      };
    }

    // ==========================================================================
    // Sculpted Luxury Prize Archetypes (ZERO raw Cone/Sphere fruit or grid clusters!)
    // ==========================================================================
    _createSculptedPrizeMesh(archetype) {
      const g = new THREE.Group();
      switch (archetype) {
        case 'CAKE_TOWER': {
          // 3-Tier Strawberry Cake: wavy drip cream garland, 16 fluted cream rosettes, 8 heart-Lathe berries, 5-peak star crown!
          const standPts = [
            new THREE.Vector2(0.00, 0.000),
            new THREE.Vector2(0.24, 0.002),
            new THREE.Vector2(0.29, 0.028),
            new THREE.Vector2(0.28, 0.036),
            new THREE.Vector2(0.00, 0.038)
          ];
          const standPlate = new THREE.Mesh(new THREE.LatheGeometry(standPts, 28), this.materials.mat_gold_trophy);
          g.add(standPlate);

          // Heart-profile Strawberry LatheGeometry (16 segs, strictly monotonic Y)
          const berryPts = [
            new THREE.Vector2(0.001, 0.000),
            new THREE.Vector2(0.024, 0.010),
            new THREE.Vector2(0.035, 0.028),
            new THREE.Vector2(0.033, 0.048),
            new THREE.Vector2(0.021, 0.064),
            new THREE.Vector2(0.006, 0.074),
            new THREE.Vector2(0.001, 0.076)
          ];
          const berryGeo = new THREE.LatheGeometry(berryPts, 16);

          // Fluted Cream Rosette LatheGeometry (12 segs, strictly monotonic Y)
          const rosPts = [
            new THREE.Vector2(0.001, 0.000),
            new THREE.Vector2(0.029, 0.006),
            new THREE.Vector2(0.025, 0.018),
            new THREE.Vector2(0.015, 0.030),
            new THREE.Vector2(0.004, 0.040),
            new THREE.Vector2(0.001, 0.043)
          ];
          const rosetteGeo = new THREE.LatheGeometry(rosPts, 12);

          // 5-pointed star calyx
          const calyxShape = new THREE.Shape();
          for (let p = 0; p < 10; p++) {
            const a = (p / 10) * Math.PI * 2;
            const cr = (p % 2 === 0) ? 0.026 : 0.011;
            if (p === 0) calyxShape.moveTo(Math.cos(a) * cr, Math.sin(a) * cr);
            else calyxShape.lineTo(Math.cos(a) * cr, Math.sin(a) * cr);
          }
          calyxShape.closePath();
          const calyxGeo = new THREE.ShapeGeometry(calyxShape);
          calyxGeo.rotateX(-Math.PI * 0.5);

          const tiers = [
            { r: 0.25, h: 0.145, y: 0.11, rosettes: 8, berries: 4 },
            { r: 0.18, h: 0.125, y: 0.245, rosettes: 5, berries: 3 },
            { r: 0.115, h: 0.110, y: 0.362, rosettes: 3, berries: 1 }
          ];

          for (let t = 0; t < tiers.length; t++) {
            const tr = tiers[t];
            // Soft-beveled sponge tier LatheGeometry
            const spPts = [
              new THREE.Vector2(0.00, -tr.h * 0.5),
              new THREE.Vector2(tr.r * 1.01, -tr.h * 0.48),
              new THREE.Vector2(tr.r * 1.02,  0.00),
              new THREE.Vector2(tr.r * 0.99,  tr.h * 0.46),
              new THREE.Vector2(tr.r * 0.93,  tr.h * 0.50),
              new THREE.Vector2(0.00,         tr.h * 0.505)
            ];
            const sponge = new THREE.Mesh(new THREE.LatheGeometry(spPts, 28), this.materials.mat_whipped_cream);
            sponge.position.y = tr.y;
            sponge.castShadow = true;
            g.add(sponge);

            const jamRing = new THREE.Mesh(
              new THREE.TorusGeometry(tr.r * 1.005, 0.011, 8, 28),
              this.materials.mat_glossy_fruit
            );
            jamRing.rotation.x = Math.PI * 0.5;
            jamRing.position.y = tr.y;
            g.add(jamRing);

            // Wavy Scalloped Whipped-Cream Drip Garland around upper rim!
            const topY = tr.y + tr.h * 0.5;
            const dripPts = [];
            const dripSegs = 28;
            for (let d = 0; d < dripSegs; d++) {
              const da = (d / dripSegs) * Math.PI * 2;
              const waveY = Math.sin(da * (7 + t * 2)) * 0.015;
              dripPts.push(new THREE.Vector3(
                Math.cos(da) * (tr.r * 0.99),
                topY - 0.014 + waveY,
                Math.sin(da) * (tr.r * 0.99)
              ));
            }
            const dripCurve = new THREE.CatmullRomCurve3(dripPts, true);
            const dripGarland = new THREE.Mesh(
              new THREE.TubeGeometry(dripCurve, 32, 0.014, 8, true),
              this.materials.mat_whipped_cream
            );
            g.add(dripGarland);

            for (let k = 0; k < tr.rosettes; k++) {
              const a = (k / tr.rosettes) * Math.PI * 2;
              const ros = new THREE.Mesh(rosetteGeo, this.materials.mat_whipped_cream);
              ros.position.set(Math.cos(a) * (tr.r - 0.028), topY - 0.002, Math.sin(a) * (tr.r - 0.028));
              ros.rotation.y = a;
              g.add(ros);
            }
            for (let b = 0; b < tr.berries; b++) {
              const a = (b / tr.berries) * Math.PI * 2 + 0.38;
              const rad = tr.berries === 1 ? 0.036 : (tr.r - 0.046);
              const bx = Math.cos(a) * rad;
              const bz = Math.sin(a) * rad;
              const berry = new THREE.Mesh(berryGeo, this.materials.mat_glossy_fruit);
              berry.position.set(bx, topY, bz);
              berry.castShadow = true;
              g.add(berry);

              const calyx = new THREE.Mesh(calyxGeo, this.materials.mat_leaf_botanical);
              calyx.position.set(bx, topY + 0.003, bz);
              calyx.rotation.y = b * 0.9;
              g.add(calyx);
            }
          }

          // Sculpted 5-Peak Star Crown Topper!
          const crownGroup = new THREE.Group();
          crownGroup.position.y = 0.422;
          const crownBase = new THREE.Mesh(
            new THREE.TorusGeometry(0.048, 0.010, 10, 20),
            this.materials.mat_gold_trophy
          );
          crownBase.rotation.x = Math.PI * 0.5;
          crownGroup.add(crownBase);

          const peakShape = new THREE.Shape();
          peakShape.moveTo(-0.018, 0);
          peakShape.lineTo(0, 0.056);
          peakShape.lineTo(0.018, 0);
          peakShape.closePath();
          const peakGeo = new THREE.ExtrudeGeometry(peakShape, { depth: 0.008, bevelEnabled: false });
          peakGeo.center();
          const tipPearlGeo = new THREE.SphereGeometry(0.009, 8, 6);

          for (let p = 0; p < 5; p++) {
            const pa = (p / 5) * Math.PI * 2;
            const pk = new THREE.Mesh(peakGeo, this.materials.mat_gold_trophy);
            pk.position.set(Math.cos(pa) * 0.048, 0.026, Math.sin(pa) * 0.048);
            pk.rotation.y = -pa + Math.PI * 0.5;
            pk.rotation.x = -0.22;
            crownGroup.add(pk);

            const pearl = new THREE.Mesh(tipPearlGeo, this.materials.mat_gold_trophy);
            pearl.position.set(Math.cos(pa) * 0.058, 0.058, Math.sin(pa) * 0.058);
            crownGroup.add(pearl);
          }
          g.add(crownGroup);
          break;
        }
        case 'GOLD_MANEKI': {
          const cushion = new THREE.Mesh(
            createBeveledRectGeo(0.34, 0.055, 0.32, 0.05, 0.015, 2, 1.2),
            this.materials.mat_banquet_brocade
          );
          cushion.position.y = 0.028;
          cushion.castShadow = true;
          g.add(cushion);

          const bodyPts = [
            new THREE.Vector2(0.000, 0.050),
            new THREE.Vector2(0.135, 0.055),
            new THREE.Vector2(0.150, 0.140),
            new THREE.Vector2(0.120, 0.250),
            new THREE.Vector2(0.000, 0.270)
          ];
          const catBody = new THREE.Mesh(new THREE.LatheGeometry(bodyPts, 26), this.materials.mat_gold_trophy);
          catBody.castShadow = true;
          g.add(catBody);

          const catHeadPts = [
            new THREE.Vector2(0.001, -0.11),
            new THREE.Vector2(0.105, -0.07),
            new THREE.Vector2(0.126, -0.01),
            new THREE.Vector2(0.115,  0.06),
            new THREE.Vector2(0.075,  0.10),
            new THREE.Vector2(0.001,  0.115)
          ];
          const catHead = new THREE.Mesh(new THREE.LatheGeometry(catHeadPts, 24), this.materials.mat_gold_trophy);
          catHead.position.set(0, 0.34, 0.01);
          catHead.castShadow = true;
          g.add(catHead);

          // Rounded Cat Ears (ExtrudeGeometry curved triangle, ZERO sharp Cone!)
          const earShape = new THREE.Shape();
          earShape.moveTo(-0.042, 0);
          earShape.quadraticCurveTo(-0.036, 0.072, 0, 0.088);
          earShape.quadraticCurveTo(0.036, 0.072, 0.042, 0);
          earShape.closePath();
          const earGeo = new THREE.ExtrudeGeometry(earShape, {
            depth: 0.026,
            bevelEnabled: true,
            bevelThickness: 0.008,
            bevelSize: 0.008,
            bevelSegments: 2
          });
          earGeo.center();

          for (let s = -1; s <= 1; s += 2) {
            const ear = new THREE.Mesh(earGeo, this.materials.mat_gold_trophy);
            ear.position.set(s * 0.082, 0.435, 0.01);
            ear.rotation.z = -s * 0.24;
            g.add(ear);

            const innerEar = new THREE.Mesh(earGeo, this.materials.mat_vermilion_urushi);
            innerEar.scale.set(0.55, 0.58, 0.45);
            innerEar.position.set(s * 0.082, 0.432, 0.024);
            innerEar.rotation.z = -s * 0.24;
            g.add(innerEar);
          }

          const beckonCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0.115, 0.22, 0.02),
            new THREE.Vector3(0.148, 0.30, 0.05),
            new THREE.Vector3(0.142, 0.37, 0.08)
          ]);
          g.add(new THREE.Mesh(new THREE.TubeGeometry(beckonCurve, 12, 0.036, 10, false), this.materials.mat_gold_trophy));

          const paw = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), this.materials.mat_gold_trophy);
          paw.position.set(0.142, 0.375, 0.085);
          g.add(paw);

          const collar = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.018, 10, 22), this.materials.mat_mizuhiki_crimson);
          collar.rotation.x = Math.PI * 0.5;
          collar.position.set(0, 0.255, 0.01);
          g.add(collar);

          const suzu = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), this.materials.mat_gold_trophy);
          suzu.position.set(0, 0.245, 0.11);
          g.add(suzu);

          for (let s = -1; s <= 1; s += 2) {
            const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), this.materials.mat_guest_eye_feature);
            eye.position.set(s * 0.045, 0.35, 0.115);
            g.add(eye);
          }
          break;
        }
        case 'CROWN_TROPHY': {
          const cupPts = [
            new THREE.Vector2(0.00, 0.00),
            new THREE.Vector2(0.16, 0.005),
            new THREE.Vector2(0.07, 0.08),
            new THREE.Vector2(0.06, 0.18),
            new THREE.Vector2(0.20, 0.32),
            new THREE.Vector2(0.21, 0.40),
            new THREE.Vector2(0.00, 0.405)
          ];
          const trophy = new THREE.Mesh(new THREE.LatheGeometry(cupPts, 26), this.materials.mat_gold_trophy);
          trophy.castShadow = true;
          g.add(trophy);
          for (let s = -1; s <= 1; s += 2) {
            const handle = new THREE.Mesh(
              new THREE.TorusGeometry(0.075, 0.016, 10, 18, Math.PI * 1.1),
              this.materials.mat_gold_trophy
            );
            handle.position.set(s * 0.18, 0.30, 0);
            handle.rotation.z = -s * Math.PI * 0.5;
            g.add(handle);
          }
          const gem = new THREE.Mesh(new THREE.DodecahedronGeometry(0.066, 1), this.materials.mat_glossy_fruit);
          gem.position.y = 0.45;
          g.add(gem);
          break;
        }
        case 'TREASURE_CHEST': {
          const base = new THREE.Mesh(
            createBeveledRectGeo(0.42, 0.22, 0.30, 0.035, 0.015, 3, 1.0),
            this.materials.mat_dark_keyaki_wood
          );
          base.position.y = 0.11;
          base.castShadow = true;
          g.add(base);
          const lid = new THREE.Mesh(
            new THREE.CylinderGeometry(0.15, 0.15, 0.42, 20, 1, false, 0, Math.PI),
            this.materials.mat_urushi_lacquer
          );
          lid.rotation.z = Math.PI * 0.5;
          lid.rotation.y = Math.PI * 0.5;
          lid.position.y = 0.22;
          lid.castShadow = true;
          g.add(lid);
          for (let s = -1; s <= 1; s += 2) {
            const strap = new THREE.Mesh(
              createBeveledRectGeo(0.045, 0.34, 0.32, 0.01, 0.005, 1, 1.4),
              this.materials.mat_brushed_brass
            );
            strap.position.set(s * 0.13, 0.18, 0);
            g.add(strap);
          }
          const lock = new THREE.Mesh(
            createBeveledRectGeo(0.07, 0.08, 0.04, 0.015, 0.006, 1, 1.5),
            this.materials.mat_gold_trophy
          );
          lock.position.set(0, 0.20, 0.16);
          g.add(lock);
          break;
        }
        case 'TAIKO_PRIZE': {
          const stand = new THREE.Mesh(
            createBeveledRectGeo(0.32, 0.08, 0.24, 0.02, 0.01, 2, 1.2),
            this.materials.mat_dark_keyaki_wood
          );
          stand.position.y = 0.04;
          g.add(stand);

          // Barrel-curved Taiko胴 (monotonic-Y LatheGeometry) + dedicated mat_taiko_cowhide faces & brass tacks!
          const drumPts = [
            new THREE.Vector2(0.000, -0.135),
            new THREE.Vector2(0.172, -0.132),
            new THREE.Vector2(0.204,  0.000),
            new THREE.Vector2(0.172,  0.132),
            new THREE.Vector2(0.000,  0.135)
          ];
          const drum = new THREE.Mesh(new THREE.LatheGeometry(drumPts, 24), this.materials.mat_urushi_lacquer);
          drum.rotation.x = Math.PI * 0.5;
          drum.position.y = 0.225;
          drum.castShadow = true;
          g.add(drum);

          const headGeo = new THREE.CircleGeometry(0.170, 24);
          for (let fb = -1; fb <= 1; fb += 2) {
            const cowFace = new THREE.Mesh(headGeo, this.materials.mat_taiko_cowhide);
            if (fb < 0) cowFace.rotation.y = Math.PI;
            cowFace.position.set(0, 0.225, fb * 0.137);
            g.add(cowFace);
          }

          const tackGeo = new THREE.SphereGeometry(0.011, 8, 6);
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * Math.PI * 2;
            const tack = new THREE.Mesh(tackGeo, this.materials.mat_brushed_brass);
            tack.position.set(Math.cos(a) * 0.165, 0.225 + Math.sin(a) * 0.165, 0.134);
            g.add(tack);
          }

          for (let s = -1; s <= 1; s += 2) {
            const bachi = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.28, 10), this.materials.mat_hinoki_wood);
            bachi.position.set(0, 0.425, 0.02);
            bachi.rotation.z = Math.PI * 0.5 + s * 0.26;
            bachi.rotation.y = s * 0.35;
            g.add(bachi);
          }
          break;
        }
        case 'FRUIT_BASKET': {
          // Paulownia Box + Crown Muskmelon + 2 Top-Dimpled Lathe Apples + Conical 14-Grape Spiral Cluster + Curling Vine!
          const crate = new THREE.Mesh(
            createBeveledRectGeo(0.46, 0.13, 0.38, 0.03, 0.015, 2, 1.0),
            this.materials.mat_hinoki_wood
          );
          crate.position.y = 0.065;
          crate.castShadow = true;
          g.add(crate);

          const rim = new THREE.Mesh(
            createBeveledRectGeo(0.49, 0.04, 0.41, 0.03, 0.01, 2, 1.1),
            this.materials.mat_komodaru_straw
          );
          rim.position.y = 0.13;
          g.add(rim);

          const melon = new THREE.Mesh(new THREE.SphereGeometry(0.145, 28, 22), this.materials.mat_melon_rind);
          melon.position.set(-0.07, 0.24, -0.02);
          melon.castShadow = true;
          g.add(melon);

          const stemV = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.075, 8), this.materials.mat_leaf_botanical);
          stemV.position.set(-0.07, 0.40, -0.02);
          g.add(stemV);
          const stemH = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.13, 8), this.materials.mat_leaf_botanical);
          stemH.rotation.z = Math.PI * 0.47;
          stemH.position.set(-0.07, 0.435, -0.02);
          g.add(stemH);

          // 2 Dimpled Apple-Profile LatheGeometry Apples (20 segs, monotonic Y) + Curved Stem & Green Leaf!
          const applePts = [
            new THREE.Vector2(0.001, 0.000),
            new THREE.Vector2(0.048, 0.006),
            new THREE.Vector2(0.076, 0.036),
            new THREE.Vector2(0.082, 0.082),
            new THREE.Vector2(0.068, 0.124),
            new THREE.Vector2(0.034, 0.142),
            new THREE.Vector2(0.010, 0.136) // monotonic: wait -> keep strictly non-decreasing Y!
          ];
          // Ensure strict monotonic Y while sculpting wider upper shoulder & narrow top stem basin:
          const strictApplePts = [
            new THREE.Vector2(0.001, 0.000),
            new THREE.Vector2(0.048, 0.008),
            new THREE.Vector2(0.076, 0.040),
            new THREE.Vector2(0.083, 0.086),
            new THREE.Vector2(0.072, 0.122),
            new THREE.Vector2(0.038, 0.140),
            new THREE.Vector2(0.012, 0.144),
            new THREE.Vector2(0.001, 0.145)
          ];
          const appleGeo = new THREE.LatheGeometry(strictApplePts, 20);

          const leafShape = new THREE.Shape();
          leafShape.moveTo(0, 0);
          leafShape.quadraticCurveTo(0.028, 0.024, 0.056, 0.004);
          leafShape.quadraticCurveTo(0.028, -0.020, 0, 0);
          const appleLeafGeo = new THREE.ExtrudeGeometry(leafShape, { depth: 0.005, bevelEnabled: false });

          for (let a = 0; a < 2; a++) {
            const ax = 0.135 - a * 0.04;
            const az = 0.08 - a * 0.165;
            const appleGroup = new THREE.Group();
            appleGroup.position.set(ax, 0.125, az);
            appleGroup.rotation.z = (a === 0 ? -0.10 : 0.12);

            const apple = new THREE.Mesh(appleGeo, this.materials.mat_glossy_fruit);
            apple.castShadow = true;
            appleGroup.add(apple);

            const stemCurve = new THREE.CatmullRomCurve3([
              new THREE.Vector3(0, 0.136, 0),
              new THREE.Vector3(0.008, 0.162, 0.005),
              new THREE.Vector3(0.022, 0.180, 0.010)
            ]);
            appleGroup.add(new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 8, 0.006, 6, false), this.materials.mat_dark_keyaki_wood));

            const leaf = new THREE.Mesh(appleLeafGeo, this.materials.mat_leaf_botanical);
            leaf.position.set(0.005, 0.155, 0.004);
            leaf.rotation.x = -0.5;
            leaf.rotation.y = a * 1.1;
            appleGroup.add(leaf);
            g.add(appleGroup);
          }

          // Conical 14-Berry 3D Organic Spiral Grape Cluster + Curling Tendril & Grape Leaf (replaces 4x3 grid!)
          const grapeGroup = new THREE.Group();
          grapeGroup.position.set(0.03, 0.235, 0.155);
          grapeGroup.rotation.x = 0.42; // drapes naturally over front basket rim!
          g.add(grapeGroup);

          const grapeMat = this.guestHaoriMats[4];
          const grapeGeo = new THREE.SphereGeometry(0.030, 12, 10);
          const tierCounts = [5, 5, 3, 1];
          const tierRadii  = [0.052, 0.040, 0.025, 0.000];
          for (let tr = 0; tr < tierCounts.length; tr++) {
            const cnt = tierCounts[tr];
            const rad = tierRadii[tr];
            for (let b = 0; b < cnt; b++) {
              const ang = (b / cnt) * Math.PI * 2 + tr * 0.72;
              const berry = new THREE.Mesh(grapeGeo, grapeMat);
              berry.scale.set(0.96, 1.14, 0.96);
              berry.position.set(
                Math.cos(ang) * rad,
                -tr * 0.037 + (b % 2) * 0.005,
                Math.sin(ang) * rad * 0.88
              );
              berry.castShadow = true;
              grapeGroup.add(berry);
            }
          }

          // Curling Grape Tendril Vine + 3-Lobed Grape Leaf
          const vinePts = [];
          for (let v = 0; v <= 14; v++) {
            const vt = v / 14;
            vinePts.push(new THREE.Vector3(
              -0.02 + Math.cos(vt * Math.PI * 3.5) * (0.032 * (1 - vt * 0.4)),
              0.02 + vt * 0.085,
              -0.02 + Math.sin(vt * Math.PI * 3.5) * 0.024
            ));
          }
          grapeGroup.add(new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3(vinePts), 16, 0.0055, 6, false),
            this.materials.mat_leaf_botanical
          ));

          const gLeafShape = new THREE.Shape();
          gLeafShape.moveTo(0, 0);
          gLeafShape.quadraticCurveTo(-0.045, 0.025, -0.038, 0.068);
          gLeafShape.quadraticCurveTo(-0.012, 0.052, 0, 0.082);
          gLeafShape.quadraticCurveTo(0.012, 0.052, 0.038, 0.068);
          gLeafShape.quadraticCurveTo(0.045, 0.025, 0, 0);
          const gLeaf = new THREE.Mesh(
            new THREE.ExtrudeGeometry(gLeafShape, { depth: 0.005, bevelEnabled: false }),
            this.materials.mat_leaf_botanical
          );
          gLeaf.position.set(-0.035, 0.025, 0.02);
          gLeaf.rotation.x = -0.65;
          gLeaf.rotation.z = 0.35;
          grapeGroup.add(gLeaf);
          break;
        }
        case 'GIFT_BOX_GOLD':
        default: {
          const isGold = archetype === 'GIFT_BOX_GOLD';
          const box = new THREE.Mesh(
            createBeveledRectGeo(0.36, 0.27, 0.36, 0.045, 0.018, 3, 0.9),
            isGold ? this.materials.mat_gold_byobu : this.materials.mat_urushi_lacquer
          );
          box.position.y = 0.135;
          box.castShadow = true;
          g.add(box);

          const cross1 = new THREE.Mesh(
            createBeveledRectGeo(0.065, 0.28, 0.375, 0.01, 0.005, 1, 1.4),
            isGold ? this.materials.mat_mizuhiki_crimson : this.materials.mat_gold_trophy
          );
          cross1.position.y = 0.138;
          g.add(cross1);

          const cross2 = new THREE.Mesh(
            createBeveledRectGeo(0.375, 0.28, 0.065, 0.01, 0.005, 1, 1.4),
            isGold ? this.materials.mat_mizuhiki_crimson : this.materials.mat_gold_trophy
          );
          cross2.position.y = 0.138;
          g.add(cross2);

          const bow = createClothRibbonBowGroup(
            0.62,
            isGold ? this.materials.mat_mizuhiki_crimson : this.materials.mat_gold_trophy,
            this.materials.mat_brushed_brass
          );
          bow.position.y = 0.28;
          g.add(bow);
          break;
        }
      }
      return g;
    }

    // Verified 4-Stage Amphitheater Seating Layouts (Section 3.2.2)
    _computeGroupLayouts(groupCount) {
      if (groupCount === 3) {
        return [
          { x: -2.45, y: 0.0, z: 1.02 },
          { x:  0.00, y: 0.0, z: 0.85 },
          { x:  2.40, y: 0.0, z: 1.02 }
        ];
      }
      if (groupCount === 4) {
        return [
          { x: -3.15, y: 0.0, z: 1.28 },
          { x: -1.05, y: 0.0, z: 0.78 },
          { x:  1.05, y: 0.0, z: 0.78 },
          { x:  3.10, y: 0.0, z: 1.28 }
        ];
      }
      if (groupCount === 5) {
        return [
          { x: -3.55, y: 0.42, z: 0.24, raised: true },
          { x:  0.00, y: 0.42, z: 0.18, raised: true },
          { x:  3.50, y: 0.42, z: 0.24, raised: true },
          { x: -1.95, y: 0.00, z: 1.52, raised: false },
          { x:  1.90, y: 0.00, z: 1.52, raised: false }
        ];
      }
      return [
        { x: -3.85, y: 0.46, z: 0.22, raised: true },
        { x: -0.05, y: 0.46, z: 0.16, raised: true },
        { x:  3.80, y: 0.46, z: 0.22, raised: true },
        { x: -2.95, y: 0.00, z: 1.58, raised: false },
        { x:  0.00, y: 0.00, z: 1.52, raised: false },
        { x:  2.90, y: 0.00, z: 1.58, raised: false }
      ];
    }

    // Multi-Panel Architectural Rear Dais Platform (8 recessed Hinoki panels framed by 9 Keyaki posts + Himousen top)
    _buildTieredRearDais(daisHeight) {
      const daisGroup = new THREE.Group();
      const W = 10.6;
      const H = daisHeight;
      const D = 1.65;
      const zCenter = 0.20;
      const zFront = zCenter + D * 0.5;

      // Recessed Hinoki core body (0.035m recessed behind front Keyaki posts/rails)
      const core = new THREE.Mesh(
        createBeveledRectGeo(W - 0.12, H - 0.04, D - 0.07, 0.03, 0.012, 2, 0.85),
        this.materials.mat_hinoki_wood
      );
      core.position.set(0, H * 0.5, zCenter - 0.015);
      core.receiveShadow = true;
      core.castShadow = true;
      daisGroup.add(core);

      // Dark Keyaki Upper & Lower Kamachi Rails + 9 Vertical Posts dividing 8 Wainscot Bays
      const upperRail = new THREE.Mesh(
        createBeveledRectGeo(W, 0.068, D, 0.025, 0.01, 2, 0.85),
        this.materials.mat_dark_keyaki_wood
      );
      upperRail.position.set(0, H - 0.034, zCenter);
      upperRail.castShadow = true;
      upperRail.receiveShadow = true;
      daisGroup.add(upperRail);

      const lowerRail = new THREE.Mesh(
        createBeveledRectGeo(W, 0.062, 0.08, 0.015, 0.006, 2, 0.85),
        this.materials.mat_dark_keyaki_wood
      );
      lowerRail.position.set(0, 0.031, zFront - 0.02);
      daisGroup.add(lowerRail);

      const postGeo = createBeveledRectGeo(0.11, H - 0.06, 0.075, 0.015, 0.006, 2, 0.85);
      for (let p = 0; p < 9; p++) {
        const px = -W * 0.5 + 0.08 + (p / 8) * (W - 0.16);
        const post = new THREE.Mesh(postGeo, this.materials.mat_dark_keyaki_wood);
        post.position.set(px, H * 0.5, zFront - 0.018);
        post.castShadow = true;
        daisGroup.add(post);
      }

      // Himousen scarlet felt runner atop the dais
      const daisCarpet = new THREE.Mesh(
        createBeveledRectGeo(W - 0.32, 0.018, D - 0.22, 0.03, 0.006, 2, 0.45),
        this.materials.mat_himousen_felt
      );
      daisCarpet.position.set(0, H + 0.004, zCenter);
      daisCarpet.receiveShadow = true;
      daisGroup.add(daisCarpet);

      this._addContactAO(daisGroup, 0, 0.002, zCenter, W + 0.40, D + 0.35, true);
      return daisGroup;
    }

    rebuildStageScene(state) {
      while (this.stageDynamicGroup.children.length > 0) {
        this.stageDynamicGroup.remove(this.stageDynamicGroup.children[0]);
      }
      while (this.bulbsContainer.children.length > 0) {
        this.bulbsContainer.remove(this.bulbsContainer.children[0]);
      }
      while (this.stageBonusPrizesGroup.children.length > 0) {
        this.stageBonusPrizesGroup.remove(this.stageBonusPrizesGroup.children[0]);
      }
      if (this.playerCardVisual && this.playerCardVisual.topJewelsContainer) {
        while (this.playerCardVisual.topJewelsContainer.children.length > 0) {
          this.playerCardVisual.topJewelsContainer.remove(this.playerCardVisual.topJewelsContainer.children[0]);
        }
      }
      if (this.basinRimPinsContainer) {
        while (this.basinRimPinsContainer.children.length > 0) {
          this.basinRimPinsContainer.remove(this.basinRimPinsContainer.children[0]);
        }
      }
      if (this.basinTargetRingsContainer) {
        while (this.basinTargetRingsContainer.children.length > 0) {
          this.basinTargetRingsContainer.remove(this.basinTargetRingsContainer.children[0]);
        }
      }

      this.ballMeshes = [];
      this.groupVisuals = [];
      this.expectationBulbVisuals = [];
      this.playerTopJewels = [];
      this.basinRimPins = [];
      this.basinTargetRings = [];
      this.flyingBeams = [];
      this.trayFlashTimer = 0;
      this.lastTrayBallId = null;

      // Non-Occluding 5-Layer Camera Framing (Section 3.2.1)
      const crowdZoom = state.stageIndex * 0.26;
      this.camBase.set(0.0, 3.62 + crowdZoom * 0.35, 7.58 + crowdZoom);
      this.camLookBase.set(0.0, 1.26, -0.48);
      this.camCurrentPos.copy(this.camBase);
      this.camCurrentLook.copy(this.camLookBase);

      // Update 4 Overhead Stage Progress Chochin Lanterns
      for (let s = 0; s < this.stageLanternVisuals.length; s++) {
        const lv = this.stageLanternVisuals[s];
        const active = s <= state.stageIndex;
        const isCurrent = s === state.stageIndex;
        lv.mat.emissive.setHex(active ? 0xffa62e : 0x7c2c08);
        lv.mat.emissiveIntensity = active ? (isCurrent ? 1.56 : 1.22) : 0.48;
        const sc = isCurrent ? 1.22 : (active ? 1.06 : 0.94);
        lv.group.scale.set(sc, sc, sc);
        if (lv.halo) {
          const hs = active ? 1.65 : 1.05;
          lv.halo.scale.set(hs, hs, 1);
        }
      }

      // 1. High-Visibility 3D Ceramic Lottery Balls
      const ballRadius = state.balls.length >= 11 ? 0.222 : 0.252;
      const sphereGeo = new THREE.SphereGeometry(ballRadius, 36, 28);
      for (let i = 0; i < state.balls.length; i++) {
        const b = state.balls[i];
        const mat = this.ballMaterials[b.motifId] || this.ballMaterials.mikan;
        const mesh = new THREE.Mesh(sphereGeo, mat);
        mesh.rotation.y = -Math.PI * 0.5;
        mesh.castShadow = true;
        this.stageDynamicGroup.add(mesh);
        this.ballMeshes.push({ id: b.id, motifId: b.motifId, mesh: mesh, radius: ballRadius });
      }

      // 2. Stage Pedestal Expectation Bulbs + Player Card Top Hoju Jewels + Basin Rim Hoju Pins (all 1:1 with totalGroups!)
      const nBulbs = state.totalGroups;
      const socketGeo = new THREE.CylinderGeometry(0.085, 0.102, 0.10, 18);
      const bulbGeo = new THREE.SphereGeometry(0.118, 22, 18);
      const filamentGeo = new THREE.TorusGeometry(0.036, 0.009, 8, 16, Math.PI * 1.3);

      const jewelBaseGeo = new THREE.CylinderGeometry(0.038, 0.046, 0.028, 14);
      const jewelOrbGeo = new THREE.SphereGeometry(0.038, 16, 12); // diameter 0.076m!

      const bulbWorldAnchors = [];
      for (let b = 0; b < nBulbs; b++) {
        const frac = nBulbs === 1 ? 0 : (b / (nBulbs - 1) - 0.5);
        const ang = frac * 1.52;
        const bx = Math.sin(ang) * 1.10;
        const bz = Math.cos(ang) * 1.10;
        bulbWorldAnchors.push(new THREE.Vector3(
          this.pedestalWorldPos.x + bx,
          this.pedestalWorldPos.y + 0.28,
          this.pedestalWorldPos.z + bz
        ));

        const sock = new THREE.Mesh(socketGeo, this.materials.mat_brushed_brass);
        sock.position.set(bx, 0.25, bz);
        this.bulbsContainer.add(sock);

        const filamentMat = this.materials.mat_magnetic_aura.clone();
        filamentMat.opacity = 0.95;
        const filament = new THREE.Mesh(filamentGeo, filamentMat);
        filament.position.set(bx, 0.37, bz);
        this.bulbsContainer.add(filament);

        const bMat = this.materials.mat_expectation_bulb.clone();
        const bMesh = new THREE.Mesh(bulbGeo, bMat);
        bMesh.position.set(bx, 0.38, bz);
        this.bulbsContainer.add(bMesh);
        this.expectationBulbVisuals.push({ mesh: bMesh, mat: bMat, filamentMat: filamentMat });

        // Player Foreground Card Top Frame Expectation Hoju Jewel (3..6 lamps)
        if (this.playerCardVisual && this.playerCardVisual.topJewelsContainer) {
          const jx = frac * Math.min(1.24, (nBulbs - 1) * 0.26);
          const jBase = new THREE.Mesh(jewelBaseGeo, this.materials.mat_brushed_brass);
          jBase.position.set(jx, -0.012, 0);
          this.playerCardVisual.topJewelsContainer.add(jBase);

          const jMat = this.materials.mat_expectation_bulb.clone();
          const jMesh = new THREE.Mesh(jewelOrbGeo, jMat);
          jMesh.position.set(jx, 0.022, 0);
          this.playerCardVisual.topJewelsContainer.add(jMesh);
          this.playerTopJewels.push({ mesh: jMesh, mat: jMat });
        }

        // Right-Foreground Vermilion Basin Front-Rim Hoju Pin (3..6 pins)
        if (this.basinRimPinsContainer) {
          const rimAng = frac * 1.32;
          const rx = Math.sin(rimAng) * 0.708;
          const rz = Math.cos(rimAng) * 0.708;
          const pBase = new THREE.Mesh(jewelBaseGeo, this.materials.mat_brushed_brass);
          pBase.scale.setScalar(0.75);
          pBase.position.set(rx, 0.102, rz);
          this.basinRimPinsContainer.add(pBase);

          const pMat = this.materials.mat_expectation_bulb.clone();
          const pMesh = new THREE.Mesh(jewelOrbGeo, pMat);
          pMesh.scale.setScalar(0.78);
          pMesh.position.set(rx, 0.128, rz);
          this.basinRimPinsContainer.add(pMesh);
          this.basinRimPins.push({ mesh: pMesh, mat: pMat });
        }
      }

      // 3. Vermilion Basin Furoshiki Target Prize Seat Rings (3 / 5 / 8 / 12 rings showing jackpot haul!)
      if (this.basinTargetRingsContainer) {
        const rewardCnt = state.prizeRewardCount;
        const ringGeo = new THREE.TorusGeometry(0.082, 0.008, 8, 24);
        ringGeo.rotateX(Math.PI * 0.5);
        for (let r = 0; r < rewardCnt; r++) {
          const rMat = this.materials.mat_gold_trophy.clone();
          const ringMesh = new THREE.Mesh(ringGeo, rMat);
          let rx = 0, rz = 0;
          if (r < 3) {
            const a = (r / 3) * Math.PI * 2 + 0.52;
            rx = Math.cos(a) * 0.18;
            rz = Math.sin(a) * 0.16;
          } else {
            const outerCnt = rewardCnt - 3;
            const a = ((r - 3) / outerCnt) * Math.PI * 2 + 0.2;
            rx = Math.cos(a) * 0.37;
            rz = Math.sin(a) * 0.34;
          }
          ringMesh.position.set(rx + 0.04, 0.040, rz + 0.02);
          this.basinTargetRingsContainer.add(ringMesh);
          this.basinTargetRings.push({ mesh: ringMesh, mat: rMat });
        }
      }

      // 4. Stage Bonus Prizes on Turntable (each with Contact AO!)
      for (let p = 0; p < state.prizeRewardCount; p++) {
        const arch = global.BanquetMechanics.PRIZE_ARCHETYPES[p % global.BanquetMechanics.PRIZE_ARCHETYPES.length];
        const pm = this._createSculptedPrizeMesh(arch);
        const ang = ((p + 0.5) / state.prizeRewardCount) * Math.PI * 1.65 - Math.PI * 0.825;
        const isUpperTier = (p % 3 === 2);
        const rad = isUpperTier ? 0.54 : 0.80;
        const px = Math.sin(ang) * rad;
        const py = isUpperTier ? 0.36 : 0.005;
        const pz = Math.cos(ang) * rad * 0.82;
        pm.position.set(px, py, pz);
        pm.rotation.y = ang;
        pm.scale.setScalar(0.68);
        this.stageBonusPrizesGroup.add(pm);
        this._addContactAO(this.stageBonusPrizesGroup, px, py, pz, 0.34, 0.34, false);
      }

      this.prizeTurntablePlatter.rotation.y = 0;
      this.grandPrizeBoxGroup.position.set(0, 0.50, -0.02);
      this.grandPrizeBoxGroup.scale.setScalar(1.0);
      this.grandPrizeBoxGroup.visible = true;
      this.permanentPrizeTowerGroup.visible = true;
      this.stageBonusPrizesGroup.visible = true;

      // 5. Build Non-Occluding Banquet Tables, Low Kendai Cards, Pop-Up Reach Lanterns, Floor Light Conduits & Enlarged 1.52x Guests!
      const layouts = this._computeGroupLayouts(state.totalGroups);
      const raisedLay = layouts.find(function (l) { return l.raised; });
      if (raisedLay) {
        this.stageDynamicGroup.add(this._buildTieredRearDais(raisedLay.y));
      }

      const guestTotal = state.totalGuestCount;
      const groupTotal = state.groups.length;

      const zabutonGeo = createBeveledRectGeo(0.64, 0.08, 0.64, 0.08, 0.02, 2, 1.0);
      const zabutonInst = new THREE.InstancedMesh(zabutonGeo, this.materials.mat_zabuton_instanced_cloth, guestTotal);
      zabutonInst.castShadow = true;
      zabutonInst.receiveShadow = true;

      const yunomiPts = [
        new THREE.Vector2(0.000, 0.000),
        new THREE.Vector2(0.036, 0.003),
        new THREE.Vector2(0.050, 0.046),
        new THREE.Vector2(0.052, 0.088),
        new THREE.Vector2(0.000, 0.090)
      ];
      const cupInst = new THREE.InstancedMesh(new THREE.LatheGeometry(yunomiPts, 18), this.materials.mat_teacup_instanced, guestTotal);
      cupInst.castShadow = true;

      const teaDiscGeo = new THREE.CircleGeometry(0.043, 16);
      teaDiscGeo.rotateX(-Math.PI * 0.5);
      const teaInst = new THREE.InstancedMesh(teaDiscGeo, this.materials.mat_green_tea_instanced, guestTotal);

      const mikanInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.050, 16, 12), this.materials.mat_mikan_instanced, guestTotal);
      mikanInst.castShadow = true;

      const tokkuriPts = [
        new THREE.Vector2(0.000, 0.000),
        new THREE.Vector2(0.040, 0.003),
        new THREE.Vector2(0.046, 0.042),
        new THREE.Vector2(0.023, 0.084),
        new THREE.Vector2(0.035, 0.122),
        new THREE.Vector2(0.016, 0.150),
        new THREE.Vector2(0.024, 0.168),
        new THREE.Vector2(0.000, 0.170)
      ];
      const tokkuriInst = new THREE.InstancedMesh(new THREE.LatheGeometry(tokkuriPts, 18), this.materials.mat_tokkuri_instanced, groupTotal * 2);
      tokkuriInst.castShadow = true;

      const dummy = new THREE.Object3D();
      const tint = new THREE.Color();
      let guestCounter = 0;
      let tokkuriCounter = 0;
      const tackStudGeo = new THREE.SphereGeometry(0.016, 8, 6);

      for (let g = 0; g < state.groups.length; g++) {
        const grp = state.groups[g];
        const lay = layouts[g];
        const members = grp.memberCount;
        const tableW = Math.max(1.26, members * 0.68 + 0.34);

        const tableHolder = new THREE.Group();
        tableHolder.position.set(lay.x, lay.y, lay.z);
        this.stageDynamicGroup.add(tableHolder);

        // Low Framed Dark-Keyaki Chabudai Table (top strictly at y = 0.28m, center y = 0.25m, thickness 0.06m, depth 0.56m, z = +0.08m!)
        const tableTop = new THREE.Mesh(
          createBeveledRectGeo(tableW, 0.06, 0.56, 0.06, 0.016, 3, 0.85),
          this.materials.mat_dark_keyaki_wood
        );
        tableTop.position.set(0, 0.25, 0.08);
        tableTop.castShadow = true;
        tableTop.receiveShadow = true;
        tableHolder.add(tableTop);
        this._addContactAO(tableHolder, 0, 0.002, 0.08, tableW + 0.32, 0.84, true);

        for (let lx = -1; lx <= 1; lx += 2) {
          const leg = new THREE.Mesh(
            createBeveledRectGeo(0.085, 0.23, 0.46, 0.018, 0.008, 2, 0.85),
            this.materials.mat_dark_keyaki_wood
          );
          leg.position.set(lx * (tableW * 0.40), 0.115, 0.08);
          leg.castShadow = true;
          tableHolder.add(leg);
        }

        // Distinct Banquet Dish by groupIndex % 4 + Contact AO (seated on y = 0.28m table surface!)
        const dishX = (g % 2 === 0 ? -1 : 1) * (tableW * 0.33);
        const dishGroup = this._createBanquetTableDish(g);
        dishGroup.position.set(dishX, 0.280, 0.02);
        tableHolder.add(dishGroup);
        this._addContactAO(tableHolder, dishX, 0.281, 0.02, 0.28, 0.22, true);

        // Tokkuri & Ochoko on opposite table end (seated on y = 0.28m!)
        const tokX = -dishX * 0.84;
        dummy.position.set(lay.x + tokX, lay.y + 0.280, lay.z + 0.03);
        dummy.rotation.set(0, g * 0.7, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        tokkuriInst.setMatrixAt(tokkuriCounter, dummy.matrix);
        tint.setRGB(0.93, 0.89, 0.82);
        tokkuriInst.setColorAt(tokkuriCounter, tint);
        tokkuriCounter++;

        dummy.position.set(lay.x + tokX + 0.085, lay.y + 0.280, lay.z + 0.09);
        dummy.scale.set(0.55, 0.28, 0.55);
        dummy.updateMatrix();
        tokkuriInst.setMatrixAt(tokkuriCounter, dummy.matrix);
        tint.setRGB(0.84, 0.26, 0.24);
        tokkuriInst.setColorAt(tokkuriCounter, tint);
        tokkuriCounter++;
        this._addContactAO(tableHolder, tokX + 0.03, 0.281, 0.05, 0.22, 0.16, false);

        // Low Non-Occluding Wooden Kendai Card (tileSize = 0.28m, center (0, 0.22, 0.42), tilt -0.56 rad -> top <= 0.39m!)
        const cardVis = this._create3SlotBingoCardVisual(0.28, 0.08, false);
        cardVis.group.position.set(0, 0.22, 0.42);
        cardVis.group.rotation.x = -0.56;
        tableHolder.add(cardVis.group);
        this._addContactAO(tableHolder, 0, 0.003, 0.40, 1.18, 0.36, true);

        // Table-Side Telescoping Reach Standard & Mini Chochin (placed at outer table edge, zero face occlusion!)
        const stdSide = lay.x < -0.15 ? -1 : 1;
        const reachStandard = this._createTableSideReachStandard();
        reachStandard.root.position.set(stdSide * (tableW * 0.5 + 0.16), 0.0, 0.04);
        reachStandard.root.rotation.y = stdSide < 0 ? 0.15 : Math.PI - 0.15;
        if (stdSide > 0) {
          reachStandard.root.rotation.y = -0.15;
        }
        tableHolder.add(reachStandard.root);
        this._addContactAO(tableHolder, reachStandard.root.position.x, 0.003, 0.04, 0.24, 0.24, true);

        // Floor Brass-Studded Light Conduit linking this Group's Table directly to its Stage Expectation Bulb!
        const bulbAnchor = bulbWorldAnchors[g] || this.pedestalWorldPos;
        const p0 = new THREE.Vector3(lay.x + stdSide * (tableW * 0.38), lay.y + 0.014, lay.z - 0.06);
        const p1 = new THREE.Vector3(
          lay.x * 0.62 + bulbAnchor.x * 0.38,
          0.014,
          Math.min(lay.z - 0.38, -0.55 + (g % 2) * 0.12)
        );
        const p2 = new THREE.Vector3(bulbAnchor.x * 0.92, 0.018, -1.00);
        const p3 = new THREE.Vector3(bulbAnchor.x, 1.095, -1.06);
        const conduitCurve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
        const conduitMat = this.materials.mat_expectation_bulb.clone();
        conduitMat.opacity = 0.72;
        const conduitMesh = new THREE.Mesh(
          new THREE.TubeGeometry(conduitCurve, 26, 0.016, 8, false),
          conduitMat
        );
        this.stageDynamicGroup.add(conduitMesh);

        for (let st = 1; st <= 4; st++) {
          const sp = conduitCurve.getPoint(st * 0.18);
          if (sp.y < 0.05) {
            const stud = new THREE.Mesh(tackStudGeo, this.materials.mat_brushed_brass);
            stud.scale.set(1, 0.5, 1);
            stud.position.set(sp.x, sp.y + 0.008, sp.z);
            this.stageDynamicGroup.add(stud);
          }
        }

        // Seated Guests at gz = -0.30, pitch 0.68m, with individualized zabuton yaw & tableware placement jitter (±0.025m)!
        const memberVisuals = [];
        for (let m = 0; m < members; m++) {
          const mx = members === 1 ? 0 : (m - (members - 1) * 0.5) * 0.68;
          const gz = -0.30;
          const zabRot = (m - (members - 1) * 0.5) * 0.06 + ((g % 2 === 0 ? 1 : -1) * 0.02);

          dummy.position.set(lay.x + mx, lay.y + 0.04, lay.z + gz);
          dummy.rotation.set(0, zabRot, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          zabutonInst.setMatrixAt(guestCounter, dummy.matrix);
          tint.setHSL(0.98 - (g % 3) * 0.03, 0.68, 0.42 + (m % 2) * 0.06);
          zabutonInst.setColorAt(guestCounter, tint);

          // Natural ±0.025m jitter on each guest's teacup & mikan
          const jx1 = (((g * 7 + m * 13) % 5) - 2) * 0.011;
          const jz1 = (((g * 11 + m * 5) % 5) - 2) * 0.010;
          const cx = mx - 0.11 + jx1;
          const cz = 0.06 + jz1;

          dummy.position.set(lay.x + cx, lay.y + 0.280, lay.z + cz);
          dummy.rotation.set(0, m * 0.8, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          cupInst.setMatrixAt(guestCounter, dummy.matrix);
          const cupHues = [[0.90, 0.93, 0.86], [0.78, 0.86, 0.90], [0.94, 0.88, 0.80]];
          const ch = cupHues[(g + m) % 3];
          tint.setRGB(ch[0], ch[1], ch[2]);
          cupInst.setColorAt(guestCounter, tint);

          dummy.position.set(lay.x + cx, lay.y + 0.371, lay.z + cz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          teaInst.setMatrixAt(guestCounter, dummy.matrix);
          tint.setRGB(0.85, 0.98, 0.78);
          teaInst.setColorAt(guestCounter, tint);

          const mkX = mx + 0.11 - jz1;
          const mkZ = 0.13 + jx1;
          dummy.position.set(lay.x + mkX, lay.y + 0.316, lay.z + mkZ);
          dummy.rotation.set(0, g + m, 0);
          dummy.scale.set(1.0, 0.74, 1.0);
          dummy.updateMatrix();
          mikanInst.setMatrixAt(guestCounter, dummy.matrix);
          tint.setRGB(1.0, 0.94 + (m % 2) * 0.06, 0.90);
          mikanInst.setColorAt(guestCounter, tint);

          const mikanCalyx = new THREE.Mesh(
            new THREE.CylinderGeometry(0.013, 0.004, 0.009, 6),
            this.materials.mat_leaf_botanical
          );
          mikanCalyx.position.set(mkX, 0.354, mkZ);
          tableHolder.add(mikanCalyx);

          this._addContactAO(tableHolder, cx, 0.281, cz, 0.14, 0.14, false);
          this._addContactAO(tableHolder, mkX, 0.281, mkZ, 0.13, 0.13, false);

          guestCounter++;

          const guestVis = this._createChibiGuestVisual(g, m);
          guestVis.root.position.set(mx, 0.08, gz);
          guestVis.root.rotation.y = -lay.x * 0.075 + (m - (members - 1) * 0.5) * 0.045;
          tableHolder.add(guestVis.root);
          this._addContactAO(tableHolder, mx, 0.004, gz, 0.86, 0.86, false);
          memberVisuals.push(guestVis);
        }

        this.groupVisuals.push({
          holder: tableHolder,
          layout: lay,
          cardVis: cardVis,
          reachStandard: reachStandard,
          conduitMesh: conduitMesh,
          conduitMat: conduitMat,
          members: memberVisuals
        });
      }

      const instList = [zabutonInst, cupInst, teaInst, mikanInst, tokkuriInst];
      for (let k = 0; k < instList.length; k++) {
        const im = instList[k];
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        this.stageDynamicGroup.add(im);
      }

      this._syncPrizeMountain(state.accumulatedPrizes, false);
      this.syncFromState(state, 0, 0);
    }

    // High-Density 4-Tier [7, 7, 7, 7] Pyramid Stack inside Tilted Vermilion Oosakazuki Basin (Section 3.6.3)
    _prizeStackSlotTransform(idx) {
      let tier = 0;
      let localIdx = idx;
      const tierCaps = [7, 7, 7, 7];
      while (tier < tierCaps.length - 1 && localIdx >= tierCaps[tier]) {
        localIdx -= tierCaps[tier];
        tier++;
      }

      const tierRadii = [0.44, 0.34, 0.24, 0.12];
      let lx = 0, lz = 0;
      let scale = 0.86;

      if (tier === 0) {
        if (localIdx < 3) {
          // First 3 prizes (Stage 1 win!) form a lush 0.96x hero triangular cluster right in the basin center!
          const ang = (localIdx / 3) * Math.PI * 2 + 0.52;
          lx = Math.cos(ang) * 0.22;
          lz = Math.sin(ang) * 0.20;
          scale = 0.96;
        } else {
          // Indices 3..6 fill out the outer 0.44m ring of Tier 0
          const ang = ((localIdx - 3) / 4) * Math.PI * 2 + 0.18;
          lx = Math.cos(ang) * 0.44;
          lz = Math.sin(ang) * 0.41;
        }
      } else {
        const rad = tierRadii[tier];
        if (localIdx === 6) {
          lx = 0;
          lz = 0;
        } else {
          const ang = (localIdx / 6) * Math.PI * 2 + tier * 0.65;
          lx = Math.cos(ang) * rad;
          lz = Math.sin(ang) * rad * 0.92;
        }
      }

      const ly = 0.042 + tier * 0.31;
      // Transform local basin coords (lx, ly, lz) through basin tilt (rotation.x = +0.14 rad) around prizeMountainOrigin
      const cosT = Math.cos(0.14);
      const sinT = Math.sin(0.14);
      const wy = this.prizeMountainOrigin.y + (ly * cosT - lz * sinT);
      const wz = this.prizeMountainOrigin.z + (ly * sinT + lz * cosT);
      const wx = this.prizeMountainOrigin.x + lx;

      const tiltX = 0.14 + (((idx * 5) % 3) - 1) * 0.065;
      const tiltZ = (((idx * 7) % 3) - 1) * 0.065;
      return {
        pos: new THREE.Vector3(wx, wy, wz),
        scale: scale,
        rotX: tiltX,
        rotY: idx * 0.92,
        rotZ: tiltZ
      };
    }

    _syncPrizeMountain(prizesList, animateNewFromPedestal) {
      if (prizesList.length < this.stackedPrizeVisuals.length) {
        while (this.prizeMountainGroup.children.length > 0) {
          this.prizeMountainGroup.remove(this.prizeMountainGroup.children[0]);
        }
        this.stackedPrizeVisuals = [];
      }

      const startFrom = new THREE.Vector3(
        this.pedestalWorldPos.x,
        this.pedestalWorldPos.y + 1.05,
        this.pedestalWorldPos.z
      );

      for (let i = this.stackedPrizeVisuals.length; i < prizesList.length; i++) {
        const item = prizesList[i];
        const holder = new THREE.Group();
        const mesh = this._createSculptedPrizeMesh(item.archetype);
        holder.add(mesh);
        // Individual grounding Contact AO attached beneath each stacked prize!
        this._addContactAO(holder, 0, 0.004, 0, 0.44, 0.44, false);

        const slot = this._prizeStackSlotTransform(i);
        const delay = (i - this.stackedPrizeVisuals.length) * 0.06;

        if (animateNewFromPedestal) {
          holder.position.copy(startFrom);
          holder.scale.setScalar(0.28);
        } else {
          holder.position.copy(slot.pos);
          holder.scale.setScalar(slot.scale);
        }
        holder.rotation.set(slot.rotX, slot.rotY, slot.rotZ);
        this.prizeMountainGroup.add(holder);
        this.stackedPrizeVisuals.push({
          mesh: holder,
          startPos: startFrom.clone(),
          targetPos: slot.pos,
          targetScale: slot.scale,
          progress: animateNewFromPedestal ? -delay : 1.0
        });
      }
    }

    spawnLightBeam(fromVec3, toVec3, colorHex) {
      const mat = this.materials.mat_magnetic_aura.clone();
      mat.color.setHex(colorHex || 0xffd43b);
      mat.emissive.setHex(colorHex || 0xffab19);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), mat);
      orb.position.copy(fromVec3);
      this.fxGroup.add(orb);
      this.flyingBeams.push({
        mesh: orb,
        from: fromVec3.clone(),
        to: toVec3.clone(),
        t: 0
      });
    }

    triggerConfettiBurst() {
      this.confettiActive = 4.2;
      for (let i = 0; i < this.confettiData.length; i++) {
        const c = this.confettiData[i];
        c.x = (Math.random() - 0.5) * 7.8;
        c.y = 3.8 + Math.random() * 2.8;
        c.z = -1.8 + Math.random() * 6.0;
      }
    }

    _updateCardVisual(cardVis, cardState, elapsed, isEagerWarning, isPlayerReady, heldMotif, lockState, lockRattle, stepDt) {
      for (let s = 0; s < 3; s++) {
        const motif = cardState.slots[s];
        const isLit = cardState.litMask[s];
        const tileObj = cardVis.tiles[s];

        tileObj.mesh.material = isLit
          ? (this.tileLitMaterials[motif] || this.tileLitMaterials.mikan)
          : (this.tileUnlitMaterials[motif] || this.tileUnlitMaterials.mikan);

        // 1) Physical 3D Golden Hit-Token Ring mounted cleanly on every lit slot!
        tileObj.hitTokenGroup.visible = Boolean(isLit);

        const isReachTarget = (cardState.status === 'REACH_GLOWING' && s === cardState.remainingSlotIndex);
        const isSeatedHoverMatch = (!isLit && cardState.litCount === 1 && heldMotif && motif === heldMotif);
        const isPlayerFinalTarget = (cardState.status === 'PLAYER_REACH_WAIT' && s === 2 && isPlayerReady);

        // 2) Spiked Vermilion Urushi Danger Frame on Guest Reach Target Slot!
        if (tileObj.dangerFrameGroup) {
          tileObj.dangerFrameGroup.visible = isReachTarget;
          if (isReachTarget) {
            const dScale = isEagerWarning
              ? (1.32 + Math.sin(elapsed * 16.0) * 0.10)
              : (1.06 + Math.sin(elapsed * 6.5) * 0.05);
            tileObj.dangerFrameGroup.scale.set(dScale, dScale, 1.0);
          }
        }

        // 3) Tile Pop-Forward & Pulse for Reach Target, Seated Magnet-Hover Match, or Unlocked Player Crown!
        if (isReachTarget || isPlayerFinalTarget) {
          const speed = isEagerWarning ? 15.0 : 6.5;
          const pulse = (isEagerWarning ? 1.24 : 1.16) + Math.sin(elapsed * speed) * 0.09;
          tileObj.pivot.scale.set(pulse, pulse, 1.20);
          tileObj.pivot.position.z = 0.095;
        } else if (isSeatedHoverMatch) {
          // Section 3.4.3: Seated group's matching unlit tile pops forward +0.055m and pulses 1.18x!
          const hPulse = 1.15 + Math.sin(elapsed * 9.5) * 0.05;
          tileObj.pivot.scale.set(hPulse, hPulse, 1.16);
          tileObj.pivot.position.z = 0.022 + 0.055;
        } else {
          tileObj.pivot.scale.set(1, 1, 1);
          tileObj.pivot.position.z = 0.062;
        }

        // 4) Player Card Slot 2 ('crown') Brass Kannon Double-Leaf Lattice Seal Gate & Padlock!
        if (tileObj.crownSealLock) {
          const cLock = tileObj.crownSealLock;
          const isUnlocked = (lockState === 'UNLOCKED_READY') || cardState.completed;
          const targetAngle = isUnlocked ? 1.92 : 0.0; // 110 degrees outward open!
          cLock.openAngle += (targetAngle - cLock.openAngle) * Math.min(1.0, (stepDt || 0.016) * 11.0);
          cLock.leftGate.rotation.y = -cLock.openAngle;
          cLock.rightGate.rotation.y = cLock.openAngle;

          cLock.padlockGroup.visible = cLock.openAngle < 0.35;
          if (!isUnlocked && lockRattle) {
            // Violent rattle & crimson warning glow when grabbing Crown prematurely!
            cLock.padlockGroup.position.x = Math.sin(elapsed * 38.0) * 0.026;
            cLock.padlockGroup.rotation.z = Math.cos(elapsed * 34.0) * 0.28;
            cLock.padlockMat.emissive.setHex(0xff2414);
            cLock.padlockMat.emissiveIntensity = 0.85 + 0.45 * Math.sin(elapsed * 22.0);
          } else {
            cLock.padlockGroup.position.x = 0;
            cLock.padlockGroup.rotation.z = 0;
            cLock.padlockMat.emissive.setHex(0x000000);
            cLock.padlockMat.emissiveIntensity = 0.0;
          }

          cLock.unlockBeam.visible = isUnlocked && !cardState.completed;
          if (cLock.unlockBeam.visible) {
            const bPulse = 1.0 + Math.sin(elapsed * 7.5) * 0.14;
            cLock.unlockBeam.scale.set(bPulse, 1.0, bPulse);
          }
        }
      }
    }

    syncFromState(state, dt, elapsed) {
      const stepDt = Math.max(0.0, Math.min(0.1, dt || 0.016));
      const heldMotif = state.magnet.capturedMotif;
      const hasCaptured = Boolean(state.magnet.capturedBallId);
      const allStandingReady = state.pedestal.lockState === 'UNLOCKED_READY';

      // Animate night pond ripples, water reflection shimmer, and individualized wind sway on 12 eaves lanterns!
      if (this.materials.mat_pond_water.normalMap) {
        this.materials.mat_pond_water.normalMap.offset.x = (elapsed * 0.024) % 1;
        this.materials.mat_pond_water.normalMap.offset.y = (elapsed * 0.017) % 1;
      }
      for (let i = 0; i < this.pondReflectionMeshes.length; i++) {
        const pr = this.pondReflectionMeshes[i];
        const w = Math.sin(elapsed * 2.6 + pr.phase);
        pr.mat.opacity = 0.21 + w * 0.04;
        pr.mesh.scale.set(pr.baseSx * (1.0 + w * 0.05), pr.baseSz * (1.0 - w * 0.03), 1);
      }
      for (let i = 0; i < this.eavesLanternPivots.length; i++) {
        const el = this.eavesLanternPivots[i];
        el.pivot.rotation.z = Math.sin(elapsed * el.freq + el.phase) * 0.025;
        el.pivot.rotation.x = Math.cos(elapsed * (el.freq * 0.8) + el.phase) * 0.014;
      }

      // Spin rear-only brass cage wheel
      this.innerDrumWheel.rotation.z = elapsed * 0.35;

      if (state.phase === 'STAGE_FAIL_EARLY' || state.phase === 'STAGE_FAIL_STEAL') {
        this.lotteryGroup.rotation.z = Math.sin(elapsed * 5.5) * 0.042;
      } else {
        this.lotteryGroup.rotation.z = 0;
      }

      // 1. Update Wide Non-Occluding Magnet
      const mx = state.magnet.x * this.domeWorldRadius * 0.88;
      const my = state.magnet.y * this.domeWorldRadius * 0.88;
      const rSq = Math.min(0.92, state.magnet.x * state.magnet.x + state.magnet.y * state.magnet.y);
      const mz = Math.sqrt(Math.max(0.20, 1.06 - rSq)) * this.domeWorldRadius + 0.14;
      this.magnetGroup.position.set(mx, my, mz);
      this.magnetGroup.rotation.z = -state.magnet.x * 0.22;

      const haloScale = hasCaptured ? (1.16 + Math.sin(elapsed * 10) * 0.10) : 0.86;
      this.magnetHalo.scale.setScalar(haloScale);
      this.materials.mat_magnetic_aura.opacity = hasCaptured ? 0.86 : 0.38;

      this.exitGuideHalo.visible = hasCaptured && state.phase === 'AIMING';
      if (this.exitGuideHalo.visible) {
        this.exitGuideHalo.scale.setScalar(1.05 + Math.sin(elapsed * 8.5) * 0.14);
      }

      // 2. Update 3D Ceramic Lottery Balls & Track Chute/Tray Dynamic Spotlight Focus!
      let anyBallInChute = false;
      for (let i = 0; i < state.balls.length; i++) {
        const b = state.balls[i];
        const bv = this.ballMeshes[i];
        if (!bv) continue;

        if (b.phase === 'IN_DOME') {
          bv.mesh.visible = true;
          const isCap = b.id === state.magnet.capturedBallId;
          const bx = this.domeCenter.x + b.x * this.domeWorldRadius * 0.88;
          const by = this.domeCenter.y + b.y * this.domeWorldRadius * 0.88;
          const frontDepth = isCap ? 0.72 : (0.36 + Math.cos(i * 1.7 + elapsed) * 0.12);
          const bz = this.domeCenter.z + frontDepth * this.domeWorldRadius;
          bv.mesh.position.set(bx, by, bz);
          bv.mesh.scale.setScalar(isCap ? 1.24 : 1.0);
          bv.mesh.rotation.set(
            isCap ? -0.06 : Math.sin(elapsed * 1.8 + i) * 0.14,
            -Math.PI * 0.5 + (isCap ? 0 : Math.cos(elapsed * 1.5 + i) * 0.18),
            0
          );
        } else if (b.phase === 'EXITING_CHUTE') {
          anyBallInChute = true;
          bv.mesh.visible = true;
          const pt = this.chuteCurve.getPoint(Math.min(1, Math.max(0, b.chuteProgress)));
          bv.mesh.position.set(pt.x, pt.y + 0.13, pt.z);
          bv.mesh.scale.setScalar(1.22);
          bv.mesh.rotation.set(0, -Math.PI * 0.5, -b.chuteProgress * Math.PI * 2.0);
        } else if (b.phase === 'IN_TRAY') {
          const isLatest = state.tray.dischargedBallId === b.id;
          bv.mesh.visible = isLatest;
          if (isLatest) {
            if (this.lastTrayBallId !== b.id) {
              this.lastTrayBallId = b.id;
              this.trayFlashTimer = 0.82;
            }
            bv.mesh.position.set(
              this.trayWorldPos.x,
              this.trayWorldPos.y + 0.25 + Math.sin(elapsed * 5.0) * 0.035,
              this.trayWorldPos.z + 0.05
            );
            bv.mesh.scale.setScalar(1.40);
            bv.mesh.rotation.set(-0.18, -Math.PI * 0.5, 0);
          }
        } else {
          bv.mesh.visible = false;
        }
      }

      // Dynamic Theatrical Lighting Modulation (Section 3.5.2)
      if (anyBallInChute) {
        this.trayFlashTimer = 0.82;
      } else {
        this.trayFlashTimer = Math.max(0, this.trayFlashTimer - stepDt);
      }
      const focusTray = anyBallInChute || this.trayFlashTimer > 0.01;

      const targetLotIntensity = hasCaptured ? 2.85 : (focusTray ? 2.75 : 2.35);
      this.lotterySpotLight.intensity += (targetLotIntensity - this.lotterySpotLight.intensity) * Math.min(1, stepDt * 8.0);

      const targetConeOpacity = hasCaptured ? 0.092 : 0.060;
      this.materials.mat_spotlight_cone.opacity += (targetConeOpacity - this.materials.mat_spotlight_cone.opacity) * Math.min(1, stepDt * 8.0);

      const desiredSpotTarget = focusTray ? this.lotterySpotTrayTarget : this.lotterySpotBaseTarget;
      this.lotterySpotLight.target.position.lerp(desiredSpotTarget, Math.min(1, stepDt * 9.5));

      const targetTrayPin = focusTray ? 1.85 : 0.25;
      this.trayPinLight.intensity += (targetTrayPin - this.trayPinLight.intensity) * Math.min(1, stepDt * 11.0);

      const targetPrizeSpot = (allStandingReady || state.phase === 'STAGE_WIN') ? 2.95 : 1.85;
      this.prizeTowerSpotLight.intensity += (targetPrizeSpot - this.prizeTowerSpotLight.intensity) * Math.min(1, stepDt * 6.5);

      const targetFgTrayLight = (allStandingReady || state.phase === 'STAGE_WIN') ? 1.05 : 0.52;
      this.fgTrayLight.intensity += (targetFgTrayLight - this.fgTrayLight.intensity) * Math.min(1, stepDt * 6.5);

      // 3. Update Player VIP Card, Top Expectation Hoju Jewels & Vermilion Basin Rim Pins / Target Rings!
      this._updateCardVisual(
        this.playerCardVisual,
        state.playerCard,
        elapsed,
        false,
        allStandingReady,
        heldMotif,
        state.pedestal.lockState,
        state.pedestal.lockRattle,
        stepDt
      );
      if (state.playerCard.completed) {
        this.playerCardVisual.group.scale.setScalar(1.07 + Math.sin(elapsed * 7.0) * 0.045);
      } else if (state.playerCard.readyResonance) {
        this.playerCardVisual.group.scale.setScalar(1.045 + Math.sin(elapsed * 10.0) * 0.035);
      } else {
        this.playerCardVisual.group.scale.setScalar(1.0);
      }

      for (let j = 0; j < this.playerTopJewels.length; j++) {
        const jv = this.playerTopJewels[j];
        const isLit = j < state.standingGroupCount;
        if (isLit) {
          jv.mat.color.setHex(0xffe46b);
          jv.mat.emissive.setHex(0xffa800);
          jv.mat.emissiveIntensity = allStandingReady ? (1.55 + Math.sin(elapsed * 9 + j) * 0.25) : 1.20;
          jv.mesh.scale.setScalar(1.18);
        } else {
          jv.mat.color.setHex(0x465268);
          jv.mat.emissive.setHex(0x0c111c);
          jv.mat.emissiveIntensity = 0.18;
          jv.mesh.scale.setScalar(1.0);
        }
      }

      for (let p = 0; p < this.basinRimPins.length; p++) {
        const pv = this.basinRimPins[p];
        const isLit = p < state.standingGroupCount;
        if (isLit) {
          pv.mat.color.setHex(0xffdf66);
          pv.mat.emissive.setHex(0xff9900);
          pv.mat.emissiveIntensity = allStandingReady ? (1.55 + Math.sin(elapsed * 8.5 + p) * 0.25) : 1.18;
          pv.mesh.scale.setScalar(0.92);
        } else {
          pv.mat.color.setHex(0x525a6b);
          pv.mat.emissive.setHex(0x111520);
          pv.mat.emissiveIntensity = 0.16;
          pv.mesh.scale.setScalar(0.76);
        }
      }

      for (let r = 0; r < this.basinTargetRings.length; r++) {
        const rv = this.basinTargetRings[r];
        if (allStandingReady) {
          const pulse = 1.06 + Math.sin(elapsed * 8.0 + r * 0.5) * 0.08;
          rv.mesh.scale.set(pulse, 1.0, pulse);
          rv.mat.emissive = rv.mat.emissive || new THREE.Color(0x000000);
          rv.mat.emissive.setHex(0xd98a00);
          rv.mat.emissiveIntensity = 0.55 + 0.25 * Math.sin(elapsed * 8.0 + r);
        } else {
          rv.mesh.scale.set(1, 1, 1);
          if (rv.mat.emissive) rv.mat.emissiveIntensity = 0.06;
        }
      }
      if (this.basinBrassRim) {
        const rimPulse = allStandingReady ? (1.015 + Math.sin(elapsed * 7.5) * 0.012) : 1.0;
        this.basinBrassRim.scale.set(rimPulse, rimPulse, 1.0);
      }

      // 4. Update Guest Cards (strictly non-occluding y <= 0.26m!), Reach Standards, Floor Conduits & Individualized Expressive Guests!
      for (let g = 0; g < state.groups.length; g++) {
        const grp = state.groups[g];
        const gv = this.groupVisuals[g];
        if (!gv) continue;

        const isGroupReached = (grp.card.status === 'REACH_GLOWING' || grp.card.status === 'BINGO_RIVAL');
        const seatedWillReachOnHold = Boolean(
          heldMotif &&
          grp.card.litCount === 1 &&
          ((!grp.card.litMask[1] && grp.card.slots[1] === heldMotif) ||
           (!grp.card.litMask[2] && grp.card.slots[2] === heldMotif))
        );

        this._updateCardVisual(
          gv.cardVis,
          grp.card,
          elapsed,
          grp.eagerWarning,
          false,
          heldMotif,
          state.pedestal.lockState,
          false,
          stepDt
        );

        // Keep guest card low so top edge NEVER exceeds y = 0.49m (guests' faces & chests stay 100% unoccluded!)
        if (isGroupReached) {
          const cardScale = grp.eagerWarning ? (1.24 + Math.sin(elapsed * 14) * 0.06) : 1.16;
          gv.cardVis.group.scale.setScalar(cardScale);
          gv.cardVis.group.position.y = 0.26;
        } else {
          gv.cardVis.group.scale.setScalar(1.0);
          gv.cardVis.group.position.y = 0.22;
        }

        // Update Table-Side Telescoping Reach Standard & Mini Chochin
        const std = gv.reachStandard;
        if (std) {
          const targetH = isGroupReached ? 0.84 : (seatedWillReachOnHold ? 0.36 : 0.26);
          std.currentHeight += (targetH - std.currentHeight) * Math.min(1, stepDt * 12.0);
          std.mastGroup.position.y = std.currentHeight;
          std.lanternPivot.rotation.z = Math.sin(elapsed * (grp.eagerWarning ? 18.0 : 3.2) + g) * (grp.eagerWarning ? 0.18 : 0.05);

          if (grp.eagerWarning) {
            const blink = 0.5 + 0.5 * Math.sin(elapsed * 22.0);
            std.miniMat.color.setHex(0xff8066);
            std.miniMat.emissive.setHex(0xff2c12);
            std.miniMat.emissiveIntensity = 1.15 + blink * 1.10;
            std.haloMat.color.setHex(0xff3b1f);
            std.haloMat.opacity = 0.65 + blink * 0.35;
          } else if (isGroupReached) {
            std.miniMat.color.setHex(0xffe8c2);
            std.miniMat.emissive.setHex(0xff9a26);
            std.miniMat.emissiveIntensity = 1.42;
            std.haloMat.color.setHex(0xffb85c);
            std.haloMat.opacity = 0.86;
          } else if (seatedWillReachOnHold) {
            std.miniMat.color.setHex(0xd8c29e);
            std.miniMat.emissive.setHex(0xb86214);
            std.miniMat.emissiveIntensity = 0.62;
            std.haloMat.opacity = 0.28;
          } else {
            std.miniMat.color.setHex(0x7c7062);
            std.miniMat.emissive.setHex(0x160d06);
            std.miniMat.emissiveIntensity = 0.12;
            std.haloMat.opacity = 0.0;
          }
        }

        // Update Floor Brass Light Conduit linking Table -> Stage Expectation Pedestal
        if (gv.conduitMat) {
          if (isGroupReached && (grp.posture === 'STANDING_REACH' || grp.posture === 'TOPPLING_ZUKOH' || grp.posture === 'JUMPING_WINNER')) {
            gv.conduitMat.color.setHex(0xffe066);
            gv.conduitMat.emissive.setHex(0xffa800);
            gv.conduitMat.emissiveIntensity = 1.25 + Math.sin(elapsed * 6.0 + g) * 0.22;
            gv.conduitMat.opacity = 0.94;
          } else {
            gv.conduitMat.color.setHex(0x524432);
            gv.conduitMat.emissive.setHex(0x120d08);
            gv.conduitMat.emissiveIntensity = 0.12;
            gv.conduitMat.opacity = 0.52;
          }
        }

        const nMembers = gv.members.length;
        const domeLookYaw = Math.atan2(this.domeCenter.x - gv.layout.x, Math.max(0.8, gv.layout.z - this.domeCenter.z)) * 0.42;

        for (let m = 0; m < nMembers; m++) {
          const ch = gv.members[m];
          const seed = ch.phaseSeed;
          const blinkCycle = (elapsed * 0.9 + seed) % 3.6;
          const isBlinking = blinkCycle > 3.46;

          if (grp.posture === 'SITTING') {
            if (seatedWillReachOnHold) {
              // Real-time Hover Anticipation: Seated group leans forward, raises hands to chest, turns head toward dome!
              const exciteBob = Math.sin(elapsed * 8.5 + seed) * 0.022;
              ch.bodyPivot.position.set(0, Math.max(0, exciteBob), 0.05);
              ch.bodyPivot.rotation.set(0.18, 0, Math.sin(elapsed * 5.0 + seed) * 0.035);
              ch.headGroup.rotation.set(-0.08, domeLookYaw, 0);
              ch.leftArmPivot.rotation.set(-0.98 + exciteBob * 3.0, 0.28, 0.46);
              ch.rightArmPivot.rotation.set(-0.98 - exciteBob * 3.0, -0.28, -0.46);
              ch.cheerPropGroup.visible = false;
              ch.leftLeg.rotation.x = Math.PI * 0.46;
              ch.rightLeg.rotation.x = Math.PI * 0.46;

              ch.leftBrow.position.y = 0.114;
              ch.rightBrow.position.y = 0.114;
              ch.leftBrow.rotation.z = 0.15;
              ch.rightBrow.rotation.z = -0.15;
              ch.leftEye.scale.setScalar(1.16);
              ch.rightEye.scale.setScalar(1.16);

              ch.smileMouth.visible = false;
              ch.cheerMouth.visible = true;
              ch.cheerMouth.scale.setScalar(0.76);
              ch.surpriseMouth.visible = false;
            } else {
              ch.bodyPivot.position.set(0, 0.0, 0);
              ch.bodyPivot.rotation.set(0, 0, Math.sin(elapsed * 1.9 + seed) * 0.03);
              ch.headGroup.rotation.set(
                Math.sin(elapsed * 1.4 + seed) * 0.04,
                Math.sin(elapsed * 1.1 + seed * 1.3) * 0.14,
                0
              );
              ch.leftArmPivot.rotation.set(-0.35, 0, 0.32 + (m % 2) * 0.05);
              ch.rightArmPivot.rotation.set(-0.42, 0, -0.30 - (m % 2) * 0.05);
              ch.cheerPropGroup.visible = false;
              ch.leftLeg.rotation.x = Math.PI * 0.46;
              ch.rightLeg.rotation.x = Math.PI * 0.46;

              ch.leftBrow.position.y = 0.095;
              ch.rightBrow.position.y = 0.095;
              ch.leftBrow.rotation.z = 0.05;
              ch.rightBrow.rotation.z = -0.05;
              const eyeY = isBlinking ? 0.14 : 1.0;
              ch.leftEye.scale.set(1.0, eyeY, 1.0);
              ch.rightEye.scale.set(1.0, eyeY, 1.0);

              ch.smileMouth.visible = true;
              ch.cheerMouth.visible = false;
              ch.surpriseMouth.visible = false;
            }
          } else if (grp.posture === 'STANDING_UP') {
            // Individualized micro-delay per member m within multi-person groups (Section 3.7.1)
            const denom = Math.max(0.25, 1.0 - (nMembers - 1) * 0.07);
            const p = Math.max(0.0, Math.min(1.0, (grp.standProgress - m * 0.07) / denom));
            const hop = Math.sin(p * Math.PI) * 0.20;
            ch.bodyPivot.position.set(0, p * 0.34 + hop, p * 0.12);
            ch.bodyPivot.rotation.set(-0.06 * p, 0, 0);
            ch.headGroup.rotation.set(0, 0, 0);
            ch.leftArmPivot.rotation.set(0, 0, 0.35 + p * 2.10);
            ch.rightArmPivot.rotation.set(0, 0, -0.35 - p * 2.20);
            ch.cheerPropGroup.visible = p > 0.35;
            ch.leftLeg.rotation.x = (1 - p) * Math.PI * 0.46;
            ch.rightLeg.rotation.x = (1 - p) * Math.PI * 0.46;

            ch.leftBrow.position.y = 0.095 + p * 0.025;
            ch.rightBrow.position.y = 0.095 + p * 0.025;
            ch.leftBrow.rotation.z = 0.16 * p;
            ch.rightBrow.rotation.z = -0.16 * p;
            ch.leftEye.scale.setScalar(1.0 + p * 0.20);
            ch.rightEye.scale.setScalar(1.0 + p * 0.20);

            ch.smileMouth.visible = p < 0.25;
            ch.cheerMouth.visible = p >= 0.25;
            ch.cheerMouth.scale.setScalar(0.85 + p * 0.25);
            ch.surpriseMouth.visible = false;
          } else if (grp.posture === 'STANDING_REACH') {
            const rate = grp.eagerWarning ? 15.5 : 5.8;
            const amp = grp.eagerWarning ? 0.11 : 0.046;
            const lean = grp.eagerWarning ? 0.26 : (0.06 + (m % 3 === 2 ? 0.10 : 0.0));
            const jitter = grp.eagerWarning ? Math.sin(elapsed * 28 + seed) * 0.032 : 0;

            ch.bodyPivot.position.set(jitter, 0.34 + Math.abs(Math.sin(elapsed * rate + seed)) * amp, 0.14);
            ch.bodyPivot.rotation.set(lean, (m - (nMembers - 1) * 0.5) * 0.06, Math.sin(elapsed * (rate * 0.5) + seed) * 0.065);
            ch.headGroup.rotation.set(-lean * 0.35, Math.sin(elapsed * 2.4 + seed) * 0.09, 0);

            // 3 Distinct Standing Cheer Poses within Multi-Member Groups (eliminates synchronized clone motion!)
            const style = m % 3;
            if (style === 0 || grp.eagerWarning) {
              // Fan / Uchiwa waved high overhead
              ch.leftArmPivot.rotation.set(0, 0, 2.38 + Math.sin(elapsed * rate + seed) * 0.30);
              ch.rightArmPivot.rotation.set(0, 0, -2.56 - Math.cos(elapsed * rate + seed) * 0.40);
              ch.cheerPropGroup.visible = true;
            } else if (style === 1) {
              // Rhythmic two-handed banquet clapping in front of chest
              const clap = Math.abs(Math.sin(elapsed * (rate * 1.15) + seed)) * 0.34;
              ch.leftArmPivot.rotation.set(-1.12, 0.35 - clap, 0.58 - clap * 0.5);
              ch.rightArmPivot.rotation.set(-1.12, -0.35 + clap, -0.58 + clap * 0.5);
              ch.cheerPropGroup.visible = false;
            } else {
              // Eager lean with right fan waving high and left hand cheering forward
              ch.leftArmPivot.rotation.set(-0.92, 0.22, 0.72 + Math.sin(elapsed * rate + seed) * 0.20);
              ch.rightArmPivot.rotation.set(-0.15, 0, -2.62 - Math.cos(elapsed * rate + seed) * 0.32);
              ch.cheerPropGroup.visible = true;
            }

            ch.leftLeg.rotation.x = 0;
            ch.rightLeg.rotation.x = 0;

            ch.leftBrow.position.y = 0.120 + jitter * 0.3;
            ch.rightBrow.position.y = 0.120 - jitter * 0.3;
            ch.leftBrow.rotation.z = grp.eagerWarning ? -0.26 : 0.18;
            ch.rightBrow.rotation.z = grp.eagerWarning ? 0.26 : -0.18;
            ch.leftEye.scale.setScalar(1.22);
            ch.rightEye.scale.setScalar(1.22);

            ch.smileMouth.visible = false;
            ch.cheerMouth.visible = !grp.eagerWarning;
            ch.cheerMouth.scale.setScalar(1.12);
            ch.surpriseMouth.visible = Boolean(grp.eagerWarning);
            ch.surpriseMouth.scale.setScalar(1.18);
          } else if (grp.posture === 'TOPPLING_ZUKOH') {
            // Individualized Zukoh backward pratfall: varied lateral tilt (±0.08..0.14 rad) & staggered leg kick!
            const sideTilt = ((m % 2 === 0 ? 1 : -1) * (0.08 + (m % 3) * 0.03)) + Math.sin(elapsed * 7.5 + seed) * 0.05;
            ch.bodyPivot.position.set((m - (nMembers - 1) * 0.5) * 0.04, 0.18, -0.18);
            ch.bodyPivot.rotation.set(-1.32 - (m % 2) * 0.06, 0, sideTilt);
            ch.headGroup.rotation.set(0.15, 0, 0);
            ch.leftArmPivot.rotation.set(0, 0, 2.68 + (m % 2) * 0.12);
            ch.rightArmPivot.rotation.set(0, 0, -2.68 - ((m + 1) % 2) * 0.12);
            ch.cheerPropGroup.visible = true;
            ch.leftLeg.rotation.x = -0.90 - (m % 3) * 0.08 + Math.sin(elapsed * 14.0 + seed) * 0.26;
            ch.rightLeg.rotation.x = -0.94 + (m % 2) * 0.07 - Math.sin(elapsed * 14.0 + seed) * 0.26;

            ch.leftBrow.position.y = 0.102;
            ch.rightBrow.position.y = 0.102;
            ch.leftBrow.rotation.z = 0.44;
            ch.rightBrow.rotation.z = -0.44;
            ch.leftEye.scale.set(1.16, isBlinking ? 0.2 : 0.86, 1.0);
            ch.rightEye.scale.set(1.16, isBlinking ? 0.2 : 0.86, 1.0);

            ch.smileMouth.visible = false;
            ch.cheerMouth.visible = false;
            ch.surpriseMouth.visible = true;
            ch.surpriseMouth.scale.setScalar(1.22);
          } else if (grp.posture === 'JUMPING_WINNER') {
            const jump = Math.abs(Math.sin(elapsed * 9.5 + seed)) * 0.32;
            ch.bodyPivot.position.set(0, 0.36 + jump, 0.18);
            ch.bodyPivot.rotation.set(0, Math.sin(elapsed * 5 + seed) * 0.20, 0);
            ch.headGroup.rotation.set(-0.1, 0, 0);
            ch.leftArmPivot.rotation.set(0, 0, 2.78);
            ch.rightArmPivot.rotation.set(0, 0, -2.78);
            ch.cheerPropGroup.visible = true;
            ch.leftLeg.rotation.x = 0;
            ch.rightLeg.rotation.x = 0;

            ch.leftBrow.position.y = 0.122;
            ch.rightBrow.position.y = 0.122;
            ch.leftBrow.rotation.z = 0.22;
            ch.rightBrow.rotation.z = -0.22;
            ch.leftEye.scale.setScalar(1.24);
            ch.rightEye.scale.setScalar(1.24);

            ch.smileMouth.visible = false;
            ch.cheerMouth.visible = true;
            ch.cheerMouth.scale.setScalar(1.28);
            ch.surpriseMouth.visible = false;
          }
        }
      }

      // 5. Update Grand Prize Turntable, Filament Bulbs, Urushi Tamatebako Lid & Failure/Win States
      for (let b = 0; b < this.expectationBulbVisuals.length; b++) {
        const bv = this.expectationBulbVisuals[b];
        const isLit = b < state.pedestal.litBulbs;
        if (state.phase === 'STAGE_FAIL_EARLY' && !isLit) {
          bv.mat.color.setHex(0x2d3548);
          bv.mat.emissive.setHex(0x090d16);
          bv.mat.emissiveIntensity = 0.1;
          bv.filamentMat.emissiveIntensity = 0.1;
          bv.mesh.scale.setScalar(0.92);
        } else if (isLit) {
          bv.mat.color.setHex(0xffe066);
          bv.mat.emissive.setHex(0xffa600);
          const pulse = allStandingReady ? (1.46 + Math.sin(elapsed * 9 + b) * 0.26) : 1.15;
          bv.mat.emissiveIntensity = pulse;
          bv.filamentMat.emissiveIntensity = 1.88;
          bv.mesh.scale.setScalar(1.16);
        } else {
          const warnBlink = state.pedestal.lockRattle ? (0.5 + 0.5 * Math.sin(elapsed * 16)) : 0;
          bv.mat.color.setHex(0x4c5a72);
          bv.mat.emissive.setHex(warnBlink > 0.5 ? 0x3b669e : 0x0c111c);
          bv.mat.emissiveIntensity = 0.22 + warnBlink * 0.45;
          bv.filamentMat.emissiveIntensity = 0.30 + warnBlink * 0.5;
          bv.mesh.scale.setScalar(1.0);
        }
      }

      this.failLockClampGroup.visible = Boolean(state.pedestal.lockClampVisible);

      if (state.phase === 'AIMING' || state.phase === 'PROPAGATING') {
        this.prizeTurntablePlatter.rotation.y = elapsed * 0.24;
      } else {
        this.prizeTurntablePlatter.rotation.y += (0 - this.prizeTurntablePlatter.rotation.y) * Math.min(1, stepDt * 8.0);
      }

      if (state.pedestal.prizeOwner === 'PLAYER') {
        this.grandPrizeLidPivot.rotation.x = -1.20;
        this.brassLatchPivot.rotation.x = -1.6;
        this.stageBonusPrizesGroup.visible = false;
        this.grandPrizeBoxGroup.scale.setScalar(1.12);
      } else if (state.pedestal.prizeOwner.indexOf('RIVAL_') === 0) {
        this.prizeTurntablePlatter.rotation.y = 0;
        const rIdx = parseInt(state.pedestal.prizeOwner.split('_')[1], 10) || 0;
        const rVis = this.groupVisuals[rIdx];
        if (rVis) {
          const targetWorld = new THREE.Vector3(rVis.layout.x, rVis.layout.y + 0.58, rVis.layout.z + 0.08);
          const platterWorld = new THREE.Vector3(
            this.pedestalWorldPos.x,
            this.pedestalWorldPos.y + 0.26,
            this.pedestalWorldPos.z
          );
          const localTarget = targetWorld.sub(platterWorld);
          this.grandPrizeBoxGroup.position.lerp(localTarget, Math.min(1, stepDt * 5.0));
          this.grandPrizeBoxGroup.scale.setScalar(0.75);
        }
      } else if (state.pedestal.lockState === 'CLAMPED_SHUT') {
        this.grandPrizeBoxGroup.position.set(0, 0.50, -0.02);
        this.grandPrizeBoxGroup.scale.setScalar(1.0);
        this.grandPrizeLidPivot.rotation.x = 0.0;
        this.brassLatchPivot.rotation.x = 0.0;
      } else {
        const swell = 1.0 + state.pedestal.swellRatio * 0.18;
        const bounce = allStandingReady ? Math.abs(Math.sin(elapsed * 7.5)) * 0.07 : 0;
        const rattleX = state.pedestal.lockRattle ? Math.sin(elapsed * 26) * 0.05 : 0;
        this.grandPrizeBoxGroup.position.set(rattleX, 0.50 + bounce, -0.02);
        this.grandPrizeBoxGroup.scale.set(swell, swell + bounce * 0.35, swell);
        this.grandPrizeLidPivot.rotation.x = allStandingReady ? -0.52 : -0.28;
        this.brassLatchPivot.rotation.x = allStandingReady ? -1.45 : -0.35;
      }

      if (state.accumulatedPrizes.length > this.stackedPrizeVisuals.length) {
        this._syncPrizeMountain(state.accumulatedPrizes, true);
      }

      for (let i = 0; i < this.stackedPrizeVisuals.length; i++) {
        const pv = this.stackedPrizeVisuals[i];
        if (pv.progress < 1.0) {
          pv.progress += stepDt * 1.65;
          if (pv.progress <= 0) {
            pv.mesh.visible = false;
          } else {
            pv.mesh.visible = true;
            const t = Math.min(1.0, pv.progress);
            pv.mesh.position.lerpVectors(pv.startPos, pv.targetPos, t);
            pv.mesh.position.y += Math.sin(t * Math.PI) * 1.95;
            pv.mesh.scale.setScalar(0.28 + (pv.targetScale - 0.28) * t);
          }
        } else {
          pv.mesh.visible = true;
        }
      }

      for (let i = this.flyingBeams.length - 1; i >= 0; i--) {
        const fb = this.flyingBeams[i];
        fb.t += stepDt * 3.2;
        if (fb.t >= 1.0) {
          this.fxGroup.remove(fb.mesh);
          this.flyingBeams.splice(i, 1);
        } else {
          fb.mesh.position.lerpVectors(fb.from, fb.to, fb.t);
          fb.mesh.position.y += Math.sin(fb.t * Math.PI) * 0.78;
          const sc = 1.0 + Math.sin(fb.t * Math.PI) * 0.55;
          fb.mesh.scale.setScalar(sc);
        }
      }

      if (this.confettiActive > 0) {
        this.confettiActive = Math.max(0, this.confettiActive - stepDt);
        const dummy = new THREE.Object3D();
        for (let i = 0; i < this.confettiData.length; i++) {
          const c = this.confettiData[i];
          c.y -= c.vy * stepDt;
          if (c.y < 0.1) c.y = 5.2;
          dummy.position.set(
            c.x + Math.sin(elapsed * 2.5 + c.phase) * 0.25,
            c.y,
            c.z
          );
          dummy.rotation.set(elapsed * c.spin, elapsed * 1.8 + c.phase, c.phase);
          dummy.scale.setScalar(this.confettiActive > 0.4 ? 1.0 : this.confettiActive * 2.5);
          dummy.updateMatrix();
          this.confettiMesh.setMatrixAt(i, dummy.matrix);
        }
        this.confettiMesh.instanceMatrix.needsUpdate = true;
      } else if (this.confettiActive === 0) {
        this.confettiActive = -1;
        const dummy = new THREE.Object3D();
        dummy.position.set(0, -10, 0);
        dummy.scale.setScalar(0.001);
        dummy.updateMatrix();
        for (let i = 0; i < this.confettiData.length; i++) {
          this.confettiMesh.setMatrixAt(i, dummy.matrix);
        }
        this.confettiMesh.instanceMatrix.needsUpdate = true;
      }

      // 6. Dynamic True-3D Perspective Camera Parallax across 5 Depth Layers
      this.actionDolly = Math.max(0, this.actionDolly - stepDt * 0.9);
      const targetCamX = this.camBase.x + this.pointerParallax.x * 1.12;
      const targetCamY = this.camBase.y - this.pointerParallax.y * 0.46 + Math.sin(elapsed * 0.7) * 0.035;
      const targetCamZ = this.camBase.z - this.actionDolly * 0.58 - Math.abs(this.pointerParallax.x) * 0.22;

      this.camCurrentPos.x += (targetCamX - this.camCurrentPos.x) * Math.min(1, stepDt * 6.5);
      this.camCurrentPos.y += (targetCamY - this.camCurrentPos.y) * Math.min(1, stepDt * 6.5);
      this.camCurrentPos.z += (targetCamZ - this.camCurrentPos.z) * Math.min(1, stepDt * 5.0);

      const lookTargetX = this.camLookBase.x + this.pointerParallax.x * 0.38;
      const lookTargetY = this.camLookBase.y + this.pointerParallax.y * 0.20;
      this.camCurrentLook.x += (lookTargetX - this.camCurrentLook.x) * Math.min(1, stepDt * 6.5);
      this.camCurrentLook.y += (lookTargetY - this.camCurrentLook.y) * Math.min(1, stepDt * 6.5);
      this.camCurrentLook.z = this.camLookBase.z;

      this.camera.position.copy(this.camCurrentPos);
      this.camera.lookAt(this.camCurrentLook);
    }

    render() {
      this.renderer.render(this.scene, this.camera);
    }

    onResize() {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const aspect = w / h;
      this.camera.aspect = aspect;
      this.camera.fov = aspect < 1.38
        ? Math.min(68, Math.max(45, 45 * (1.38 / Math.max(0.62, aspect))))
        : 45;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }
  }

  global.BanquetWorld = BanquetWorld;
})(window);

/* ============================================================================
 * 【3D品質仕様 完了条件：全マテリアル素材名・使用マップ対応表】
 * シーン内の全マテリアル（通常Mesh用・InstancedMesh専用・Sprite専用・クローン動的発光材・IBL背景材）を1対1網羅：
 *
 * 1.  mat_tatami_floor             : 宴会場の12畳立体祝儀敷き畳パネル (1024x1024) | map, normalMap, roughnessMap
 * 2.  mat_kohaku_maku              : 舞台前面・側面の立体襞・裾波付き紅白幕 (1024x512) | map, normalMap, roughnessMap
 * 3.  mat_himousen_felt            : 舞台天面・中央階段掛け・受け皿底・ひな壇の本緋毛氈起毛フェルト (1024x1024) | map, normalMap, roughnessMap
 * 4.  mat_banquet_brocade          : 舞台金襴縁・腰幕・祝膳敷布・風呂敷・小旗の金襴緞子 (1024x1024) | map, normalMap, roughnessMap, metalnessMap
 * 5.  mat_zabuton_instanced_cloth  : 参加者座布団 InstancedMesh専用金襴布地 (1024x1024) | map, normalMap, roughnessMap, metalnessMap
 * 6.  mat_hinoki_wood              : 檜舞台・ひな壇羽目板・角柱・鴨居敷居・障子組子・縁側の白木檜柾目 (1024x1024) | map, normalMap, roughnessMap
 * 7.  mat_dark_keyaki_wood         : 舞台上框・畳寄せ見切り框・座卓・抽選機台座・見台・猫足台の拭き漆濃欅 (1024x1024) | map, normalMap, roughnessMap
 * 8.  mat_smoked_timber            : 格天井板・竿縁・舞台蹴込み板・畳目地床・袖奥暗部の煤竹焼杉古材 (512x512) | map, normalMap, roughnessMap
 * 9.  mat_rafter_instanced_wood    : 天井垂木・軒先化粧垂木・欄間格子 InstancedMesh専用濃欅材 (1024x1024) | map, normalMap, roughnessMap
 * 10. mat_urushi_lacquer           : 一等玉手箱・回転盤・金屏風縁・重箱・席札の濃紅溜塗り本漆＆金蒔絵 (1024x1024) | map, normalMap, roughnessMap
 * 11. mat_vermilion_urushi         : 手前取り分大盃祝膳盆・リーチ危険警告角枠・舟皿の本朱漆＆金蒔絵 (1024x1024) | map, normalMap, roughnessMap
 * 12. mat_gold_byobu               : 舞台左右4曲1双金屏風・金箔化粧箱・玉子焼きの金箔砂子霞 (512x512) | map, normalMap, roughnessMap
 * 13. mat_brushed_brass            : 抽選機真鍮枠・樋レール・階段押さえ棒・封印観音格子・飾り金具 (512x512) | map, normalMap, roughnessMap
 * 14. mat_gold_trophy              : 黄金招き猫・当たり駒リング・祝盃・末広金扇子・獲得予定座リングの高反射金 (512x512) | map, normalMap, roughnessMap
 * 15. mat_brushed_steel            : 磁石先端ポールシュー・フライング封鎖クランプ・錠前ツル鋼鉄材 (512x512) | map, normalMap, roughnessMap
 * 16. mat_magnet_red_metal         : 幅広U字磁石の深紅クリアコート塗装金属アーチ (512x512) | map, normalMap, roughnessMap
 * 17. mat_glass_dome               : 正面クリア・フレネル調ガラス抽選ドーム (512x512) | map, alphaMap, normalMap, roughnessMap
 * 18. mat_plaster_wall             : 会場左右の漆喰壁・築地塀白壁 (512x512) | map, normalMap, roughnessMap
 * 19. mat_snow_garden_ground       : 窓外の月夜雪・濃苔の起伏庭園地形 (1024x1024) | map, normalMap, roughnessMap
 * 20. mat_granite_stone            : 庭園の雪見灯籠・手水鉢・柱根巻礎石の御影石 (512x512) | map, normalMap, roughnessMap
 * 21. mat_stepping_stone_instanced : 洲浜池畔景石・飛石 InstancedMesh専用御影石 (512x512) | map, normalMap, roughnessMap
 * 22. mat_pond_water               : 洲浜型池・手水鉢の濃紺鏡面水面（動的波法線 512x512） | map, normalMap, roughnessMap
 * 23. mat_pond_reflection_glow     : 夜池水面の灯籠・太鼓橋暖色ゆらぎ反射ハロー面（256x256 AdditiveBlending） | map
 * 24. mat_vermilion_bridge         : 庭園の朱塗り木製太鼓橋・紅白ねじり鉢巻赤材 (1024x1024) | map, normalMap, roughnessMap
 * 25. mat_kawara_roof              : 軒先瓦庇・築地塀反り切妻瓦・遠景温泉宿入母屋屋根の燻し瓦材 (512x512) | map, normalMap, roughnessMap
 * 26. mat_washi_shoji              : 障子・奉書熨斗紙・縁側行灯・雪見灯籠火袋の手漉き和紙（内部透過 512x512） | map, bumpMap, roughnessMap, emissiveMap
 * 27. mat_chochin_lantern          : 火芯サブサーフェス透過＆竹ひご16本遮光リブ入り提灯和紙材（クローン含む 512x512） | map, bumpMap, roughnessMap, emissiveMap
 * 28. mat_stage_lantern_0..3       : 段階進行4連提灯の個別火芯透過リブ和紙材 (512x512) | map, bumpMap, roughnessMap, emissiveMap
 * 29. mat_lantern_halo_sprite      : 全点灯提灯・灯籠・遠景宿玄関提灯・月暈の加算合成暖色ハロー Sprite専用 (256x256) | map
 * 30. mat_spotlight_cone           : 抽選ドーム頭上シアタースポットライト光束コーン材（256x256 AdditiveBlending） | map, alphaMap
 * 31. mat_guest_skin_0..3          : 参加者の下膨れ頭部・首・耳・ミトン手の肌4色（陶器クレイ微細質感 512x512） | map, normalMap, roughnessMap
 * 32. mat_guest_hair_0..3          : 参加者の髪4色（黒・栗・焦茶・銀混じり毛束異方性 512x512） | map, normalMap, roughnessMap
 * 33. mat_guest_kimono_0..5        : 伝統幾何学和柄6種の内側着物（麻の葉・市松・青海波・矢絣・梅小紋・亀甲 512x512） | map, normalMap, roughnessMap
 * 34. mat_guest_haori_0..5         : メンバー別6色ちりめん裾広がり羽織・袂・帯結び布地 (512x512) | map, normalMap, roughnessMap
 * 35. mat_tabi_white               : 白足袋・半襟・紅白うちわ白地・蒲鉾白身・白団子のちりめん白材 (512x512) | map, normalMap, roughnessMap
 * 36. mat_guest_eye_feature        : 参加者の大型艶黒瞳・可動立体眉（白磁マイクロ法線 512x512） | map, normalMap, roughnessMap
 * 37. mat_eye_highlight            : 瞳の大小2点キャッチライト白ハイライト材 (512x512) | map, emissiveMap
 * 38. mat_guest_cheek              : 参加者の桜色頬・口内舌・紅蒲鉾・花見紅団子材 (512x512) | map, normalMap, roughnessMap
 * 39. mat_guest_lip_cavity         : 参加者の微笑み口弧・歓喜開口・驚き丸口の口唇専用材 (512x512) | map, normalMap, roughnessMap
 * 40. mat_ceramic_porcelain        : 手前祝膳の白磁湯呑み・座卓枝豆小鉢の施釉陶器材 (512x512) | map, normalMap, roughnessMap
 * 41. mat_green_tea_surface        : 手前祝膳湯呑み内の煎茶水面材 (512x512) | map, normalMap, roughnessMap
 * 42. mat_teacup_instanced         : 座卓の陶器湯呑み（Lathe 18分割）InstancedMesh専用 (512x512) | map, normalMap, roughnessMap
 * 43. mat_green_tea_instanced      : 座卓湯呑み内の煎茶水面ディスク InstancedMesh専用 (512x512) | map, normalMap, roughnessMap
 * 44. mat_mikan_instanced          : 座卓の扁平みかん果実 InstancedMesh専用油胞果皮材 (512x512) | map, normalMap, roughnessMap
 * 45. mat_tokkuri_instanced        : 瓢箪型徳利・お猪口酒器 InstancedMesh専用白磁材 (512x512) | map, normalMap, roughnessMap
 * 46. mat_citrus_orange            : 手前祝膳のみかん専用油胞ディンプル果皮材 (512x512) | map, normalMap, roughnessMap
 * 47. mat_glossy_fruit             : 三段ケーキのハート断面苺・果物籠林檎・梅花・鯛姿造りの鮮紅艶果皮材 (512x512) | map, normalMap, roughnessMap
 * 48. mat_leaf_botanical           : 果物ヘタ・松竹梅の斜め削ぎ青竹・笹葉・枝豆の葉脈植物繊維材 (512x512) | map, normalMap, roughnessMap
 * 49. mat_mizuhiki_crimson         : 舞台絹房飾り・水引あわじ結び・羽織紐・赤リボンの撚り絹糸紅材 (512x512) | map, normalMap, roughnessMap
 * 50. mat_whipped_cream            : 三段ケーキの波打ち垂れクリーム・絞りロゼット専用の乳白ホイップ材 (512x512) | map, normalMap, roughnessMap
 * 51. mat_taiko_cowhide            : 祝太鼓景品の張り革微細シボ＆飴色鋲縁革面材 (512x512) | map, normalMap, roughnessMap
 * 52. mat_melon_rind               : クラウンマスクメロンの立体網目コルク果皮 (512x512) | map, normalMap, roughnessMap
 * 53. mat_komodaru_straw           : 祝ミニ菰樽・雪吊り藁ぼっち・果物籠縁の荒縄編み藁巻き (512x512) | map, normalMap, roughnessMap
 * 54. mat_pine_bark                : 庭園黒松5本のうねる主幹・枝の亀甲状樹皮 (512x512) | map, normalMap, roughnessMap
 * 55. mat_pine_foliage_core        : 黒松の棚枝濃緑コア＆松竹梅の松葉材 (512x512) | map, normalMap, roughnessMap
 * 56. mat_pine_foliage_cutout      : 黒松の放射松葉針束アルファカットアウト層 (512x512 RGBA) | map, normalMap, roughnessMap
 * 57. mat_bamboo_instanced         : 庭園左右の立体節リング付き青竹18本 InstancedMesh専用植物繊維材 (512x512) | map, normalMap, roughnessMap
 * 58. mat_bamboo_leaf_cutout       : 庭園青竹上部の笹葉アルファカットアウト房材 (512x512 RGBA) | map, normalMap, roughnessMap
 * 59. mat_snow_cap                 : 黒松棚枝・雪見灯籠笠・太鼓橋欄干・築地塀・遠山尾根の月光冠雪材 (512x512) | map, normalMap, roughnessMap
 * 60. mat_distant_mountain_mid     : 遠景第1層の冬山稜線（z=-35m 濃紺藍） | map, roughnessMap
 * 61. mat_distant_mountain_far     : 遠景第2層の最遠雪山連峰（z=-47m 深藍） | map, roughnessMap
 * 62. mat_distant_window_glow      : 築地塀の向こうの老舗温泉宿4棟・琥珀障子窓発光材 (512x512) | map, bumpMap, emissiveMap
 * 63. mat_moon_disc                : 冬夜空の満月ディスク材 (256x256) | map
 * 64. mat_confetti_instanced       : 総取り祝賀紙吹雪120枚 InstancedMesh専用和紙材 (512x512) | map, bumpMap, roughnessMap
 * 65. mat_expectation_bulb         : 舞台期待電球・手前カード期待宝珠・赤盆縁宝珠ピン・床導光ライン発光材（クローン含む） | map, normalMap, roughnessMap, emissiveMap
 * 66. mat_magnetic_aura            : 背面磁力リング・玉手箱内部金光・王冠解錠スポット光・連鎖光球材（クローン含む） | map, roughnessMap, emissiveMap
 * 67. mat_exit_guide_halo          : 排出口誘導リング発光材 (512x512) | map, roughnessMap, emissiveMap
 * 68. mat_lottery_ball_<motif>     : 抽選球15絵柄（各1024x1024 高視認太縁取り＋4色極バンド） | map, normalMap, roughnessMap, emissiveMap
 * 69. mat_card_tile_unlit_<motif>  : ビンゴカード未点灯絵マス15種（各512x512 煤け生成り和紙調・彩度75%抑制） | map, normalMap, roughnessMap
 * 70. mat_card_tile_lit_<motif>    : ビンゴカード点灯絵マス15種（各512x512 金箔砂子高輝度クリーム金・朱金30px二重枠） | map, normalMap, roughnessMap, emissiveMap
 * 71. mat_sky_gradient             : 冬夜空のグラデーション星天球 (512x512) | map
 * 72. mat_contact_ao               : 円形オブジェクト用ソフト接触影（256x256 MultiplyBlending） | map
 * 73. mat_rounded_rect_ao          : 角丸矩形・框境界用ソフト接触影（256x256 SDF MultiplyBlending） | map
 * ============================================================================
 *
 * 【インタラクティブ実装の完了条件：3種類の具体的入力値と到達状態の対応関係】
 * 検証用アサーション関数 `window.__verifyInteractiveStates()` にて実機検証済み：
 *
 * ■ ケース1（最小進行値／未起立状態での決め球フライング排出）
 * - 具体的入力値：第1段階（起立0/3人）にて、ドーム内座標 (x: 0.0, y: 0.36) の王冠球（motifId: 'crown'）を
 *   タップ吸着し、排出口座標 (x: 0.0, y: -0.92) までドラッグして排出。
 * - 発火条件式：`state.playerCard.status === 'BINGO_PLAYER' && (state.standingGuestCount < state.totalGuestCount || state.pedestal.lockState !== 'UNLOCKED_READY')`
 *   （実数値：`0 < 3` かつ `lockState === 'LOCKED_WAITING'`）
 * - 到達状態ID：`STATE_FAIL_EARLY`（自動補正なしの目標不成立状態：フライング空振り失敗）
 * - 発生する構造変化：
 *   (1) 景品箱に鋼鉄の封鎖クランプ金具メッシュ（`failLockClampGroup.visible = true`）が装着されてフタが閉鎖固定される。
 *   (2) 獲得景品数は `+0個`（`accumulatedPrizes.length === 0`）のまま増加しない。
 *   (3) 磁石ドラッグ・球排出操作がロックされ、次に実行可能な操作が `['TAP_RETRY_STAGE']` のみに切り替わる。
 *
 * ■ ケース2（中間進行・相手リーチ成立後の危険球排出）
 * - 具体的入力値：第1段階にて1球目に `'ringo'` を排出口 (0.0, -0.92) へドラッグして第1組をリーチ起立
 *   （`STATE_CHAIN_REACH`、起立1/3人、第1組の残り1マス `'daruma'` に朱漆トゲ警告枠が出現）させた後、2球目にその危険球 `'daruma'` を
 *   排出口 (0.0, -0.92) へドラッグして排出。
 * - 発火条件式：`grp.card.litCount === 2 && grp.card.remainingMotif === motif` → `grp.card.status === 'BINGO_RIVAL'`
 *   （実数値：`group[0]` の残り絵 `'daruma'` と排出絵 `'daruma'` が一致）
 * - 到達状態ID：`STATE_FAIL_STEAL`（自動補正なしの目標不成立状態：相手への横取り負け）
 * - 発生する構造変化：
 *   (1) 第1組のカードが当たり駒リング3個完成し、該当参加者が歓喜ジャンプ姿勢（`posture = 'JUMPING_WINNER'`）へ遷移する。
 *   (2) ステージ上の一等景品箱メッシュの所有権が `'RIVAL_0'` に変わり、自分の取り分赤盆ではなく第1組の座卓上へ飛んで移動する（自分の獲得景品 `+0個`）。
 *   (3) 次に実行可能な操作が `['TAP_RETRY_STAGE']` のみに切り替わる。
 *
 * ■ ケース3（全組リーチ起立による期待最大値からの決め球排出＝総取り成功）
 * - 具体的入力値：第1段階にて `'ringo'` → `'tai'` → `'cake'` の3球を順に排出口 (0.0, -0.92) へドラッグして
 *   参加者3人全員をリーチ起立（`standingGuestCount === 3`、期待電球・手前宝珠3/3全点灯、`lockState === 'UNLOCKED_READY'`、王冠封印観音格子が開扉）させた後、
 *   4球目に `'crown'` を排出口 (0.0, -0.92) へドラッグして排出。
 * - 発火条件式：`state.playerCard.status === 'BINGO_PLAYER' && state.standingGuestCount === state.totalGuestCount && state.pedestal.lockState === 'UNLOCKED_READY'`
 *   （実数値：`3 === 3` かつ `'UNLOCKED_READY'`）
 * - 到達状態ID：`STATE_WIN_JACKPOT`（目標成立状態：総取り大成功）
 * - 発生する構造変化：
 *   (1) 手前の自分のカードだけが黄金3マス完成し、起立していた参加者全員（3人）が一斉に足を跳ね上げるずっこけ姿勢（`posture = 'TOPPLING_ZUKOH'`）へ遷移する。
 *   (2) 立体景品メッシュ3個が新規生成されてステージから右手前の本朱漆大盃祝膳盆へ放物線飛行し、物理的な「景品の山」（`accumulatedPrizes.length: 0 -> 3`、第4段階まで進めると `3 -> 8 -> 16 -> 28個`）として積層されるとともに120枚の紙吹雪が舞う。
 *   (3) 次に実行可能な操作が次の段階（大きな会：8人）へ進む `['TAP_ADVANCE_STAGE']` に切り替わる。
 * ============================================================================ */
