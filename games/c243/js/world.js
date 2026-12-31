(function (global) {
  'use strict';

  // Helper: create rounded rectangle ExtrudeGeometry with normalized world-scale UVs
  function createBeveledRectGeo(w, h, depth, radius, bevelSize, bevelSegs) {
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

    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const nx = Math.abs(norm.getX(i));
      const ny = Math.abs(norm.getY(i));
      const nz = Math.abs(norm.getZ(i));
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      if (nz >= nx && nz >= ny) {
        uv.setXY(i, vx * 0.6 + 0.5, vy * 0.6 + 0.5);
      } else if (nx >= ny) {
        uv.setXY(i, vz * 0.6 + 0.5, vy * 0.6 + 0.5);
      } else {
        uv.setXY(i, vx * 0.6 + 0.5, vz * 0.6 + 0.5);
      }
    }
    uv.needsUpdate = true;
    return geo;
  }

  // Helper: sculpted 4-loop + 2-tail cloth ribbon bow (ExtrudeGeometry, ZERO raw knot primitive!)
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

    // Two swallowtail hanging ribbon tails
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
    for (let s = -1; s <= 1; s += 2) {
      const tail = new THREE.Mesh(tailGeo, ribbonMat);
      tail.position.set(s * 0.07, 0.01, 0.08);
      tail.rotation.z = s * 0.38;
      tail.rotation.x = -0.32;
      bow.add(tail);
    }

    const knot = new THREE.Mesh(
      createBeveledRectGeo(0.095, 0.075, 0.095, 0.03, 0.015, 3),
      knotMat || ribbonMat
    );
    knot.position.y = 0.045;
    bow.add(knot);

    bow.scale.setScalar(scale || 1.0);
    return bow;
  }

  // Procedural banquet + moonlit winter night PMREM environment map (restores RenderTarget null)
  function buildBanquetPMREM(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x1e131e);

    const domeGeo = new THREE.SphereGeometry(20, 24, 16);
    const domeMat = new THREE.MeshBasicMaterial({ color: 0x2a1a18, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    const warmPanelMat = new THREE.MeshBasicMaterial({ color: 0xffd084 });
    const coolPanelMat = new THREE.MeshBasicMaterial({ color: 0x5274b8 });
    const goldPanelMat = new THREE.MeshBasicMaterial({ color: 0xffa630 });

    const p1 = new THREE.Mesh(new THREE.SphereGeometry(3.4, 16, 12), warmPanelMat);
    p1.position.set(-6, 9, 7);
    envScene.add(p1);

    const p2 = new THREE.Mesh(new THREE.SphereGeometry(3.0, 16, 12), goldPanelMat);
    p2.position.set(7, 7, 6);
    envScene.add(p2);

    const p3 = new THREE.Mesh(new THREE.SphereGeometry(3.6, 16, 12), coolPanelMat);
    p3.position.set(0, 5, -12);
    envScene.add(p3);

    const rt = pmrem.fromScene(envScene, 0.04);
    renderer.setRenderTarget(null);
    pmrem.dispose();
    return rt.texture;
  }

  // Deep winter moonlit night sky texture (512x512)
  function createTwilightSkyTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0.0, '#040714');
    g.addColorStop(0.34, '#0a1229');
    g.addColorStop(0.58, '#13203f');
    g.addColorStop(0.78, '#1c243c');
    g.addColorStop(1.0, '#0d1020');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // Crisp winter stars across upper hemisphere
    for (let i = 0; i < 95; i++) {
      const sx = ((i * 97) % 500) + 6;
      const sy = ((i * 53) % 245) + 6;
      const sr = (i % 4 === 0) ? 1.6 : 1.0;
      ctx.fillStyle = (i % 3 === 0) ? 'rgba(255, 246, 222, 0.78)' : 'rgba(202, 222, 255, 0.58)';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  // Full moon disc texture (256x256 subtle lunar maria shading, ZERO text)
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
      this.renderer.toneMappingExposure = 1.04;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x090d1c);
      this.scene.fog = new THREE.FogExp2(0x0b1022, 0.0135);

      this.camera = new THREE.PerspectiveCamera(44, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 120);
      this.camBase = new THREE.Vector3(0, 4.35, 8.25);
      this.camLookBase = new THREE.Vector3(0, 1.65, -0.75);
      this.camCurrentPos = this.camBase.clone();
      this.camCurrentLook = this.camLookBase.clone();
      this.pointerParallax = { x: 0, y: 0 };
      this.actionDolly = 0;

      this.texLib = global.BanquetTextures.buildTextureLibrary();
      this.envMap = buildBanquetPMREM(this.renderer);
      this.scene.environment = this.envMap;

      // Central registry of all scene materials (1:1 documented in trailing correspondence table)
      this.materials = {};
      this._initMaterials();

      // Upgraded hero interactive 3D anchors (maintaining normalized dome coordinate compatibility)
      this.domeCenter = new THREE.Vector3(-1.55, 2.92, -1.95);
      this.domeWorldRadius = 1.48;
      this.trayWorldPos = new THREE.Vector3(-0.18, 1.38, -1.12);
      this.pedestalWorldPos = new THREE.Vector3(2.05, 1.20, -1.98);
      this.prizeMountainOrigin = new THREE.Vector3(2.28, 0.44, 2.96);
      this.playerCardOrigin = new THREE.Vector3(-1.32, 1.18, 3.72);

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
      this.stackedPrizeVisuals = [];
      this.flyingBeams = [];
      this.confettiData = [];
      this.confettiActive = 0;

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
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: T.tatamiFloor.roughnessMap,
        roughness: 0.86,
        metalness: 0.04
      });

      this.materials.mat_kohaku_maku = new THREE.MeshStandardMaterial({
        map: T.kohakuMaku.map,
        normalMap: T.kohakuMaku.normalMap,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: T.kohakuMaku.roughnessMap,
        roughness: 0.84,
        metalness: 0.03,
        side: THREE.DoubleSide
      });

      this.materials.mat_hinoki_wood = new THREE.MeshStandardMaterial({
        map: T.hinokiWood.map,
        normalMap: T.hinokiWood.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: T.hinokiWood.roughnessMap,
        roughness: 0.54,
        metalness: 0.06
      });

      this.materials.mat_dark_keyaki_wood = new THREE.MeshStandardMaterial({
        map: T.darkKeyakiWood.map,
        normalMap: T.darkKeyakiWood.normalMap,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughnessMap: T.darkKeyakiWood.roughnessMap,
        roughness: 0.42,
        metalness: 0.08
      });

      // Strictly separate InstancedMesh materials (never shared with regular THREE.Mesh in r128!)
      this.materials.mat_rafter_instanced_wood = new THREE.MeshStandardMaterial({
        map: T.darkKeyakiWood.map,
        normalMap: T.darkKeyakiWood.normalMap,
        roughnessMap: T.darkKeyakiWood.roughnessMap,
        roughness: 0.52,
        metalness: 0.06
      });

      this.materials.mat_banquet_brocade = new THREE.MeshStandardMaterial({
        map: T.banquetBrocade.map,
        normalMap: T.banquetBrocade.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: T.banquetBrocade.roughnessMap,
        roughness: 0.76,
        metalness: 0.16
      });

      this.materials.mat_zabuton_instanced_cloth = new THREE.MeshStandardMaterial({
        map: T.banquetBrocade.map,
        normalMap: T.banquetBrocade.normalMap,
        roughnessMap: T.banquetBrocade.roughnessMap,
        roughness: 0.78,
        metalness: 0.10
      });

      this.materials.mat_urushi_lacquer = new THREE.MeshStandardMaterial({
        map: T.urushiGiftWrap.map,
        normalMap: T.urushiGiftWrap.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: T.urushiGiftWrap.roughnessMap,
        roughness: 0.14,
        metalness: 0.22
      });

      this.materials.mat_gold_byobu = new THREE.MeshStandardMaterial({
        map: T.goldByobuLeaf.map,
        normalMap: T.goldByobuLeaf.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: T.goldByobuLeaf.roughnessMap,
        roughness: 0.30,
        metalness: 0.78
      });

      this.materials.mat_brushed_brass = new THREE.MeshStandardMaterial({
        map: T.brushedBrass.map,
        normalMap: T.brushedBrass.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: T.brushedBrass.roughnessMap,
        roughness: 0.25,
        metalness: 0.88
      });

      this.materials.mat_gold_trophy = new THREE.MeshStandardMaterial({
        color: 0xffd24c,
        map: T.brushedBrass.map,
        normalMap: T.ceramicMicro.normalMap,
        normalScale: new THREE.Vector2(0.25, 0.25),
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.18,
        metalness: 0.92
      });

      this.materials.mat_brushed_steel = new THREE.MeshStandardMaterial({
        map: T.brushedSteel.map,
        normalMap: T.brushedSteel.normalMap,
        normalScale: new THREE.Vector2(0.5, 0.5),
        roughnessMap: T.brushedSteel.roughnessMap,
        roughness: 0.24,
        metalness: 0.88
      });

      this.materials.mat_magnet_red_metal = new THREE.MeshStandardMaterial({
        map: T.magnetRedMetal.map,
        normalMap: T.magnetRedMetal.normalMap,
        normalScale: new THREE.Vector2(0.5, 0.5),
        roughnessMap: T.magnetRedMetal.roughnessMap,
        roughness: 0.28,
        metalness: 0.60
      });

      // Crystal-clear Fresnel glass dome (ZERO organicWeave!)
      this.materials.mat_glass_dome = new THREE.MeshStandardMaterial({
        color: 0xe6f6ff,
        map: T.glassDomeFresnel.map,
        alphaMap: T.glassDomeFresnel.alphaMap,
        normalMap: T.ceramicMicro.normalMap,
        normalScale: new THREE.Vector2(0.08, 0.08),
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.06,
        metalness: 0.14,
        transparent: true,
        opacity: 0.92,
        depthWrite: false
      });

      this.materials.mat_plaster_wall = new THREE.MeshStandardMaterial({
        map: T.plasterWall.map,
        normalMap: T.plasterWall.normalMap,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughnessMap: T.plasterWall.roughnessMap,
        roughness: 0.88,
        metalness: 0.02
      });

      this.materials.mat_snow_garden_ground = new THREE.MeshStandardMaterial({
        map: T.snowGardenFloor.map,
        normalMap: T.snowGardenFloor.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: T.snowGardenFloor.roughnessMap,
        roughness: 0.82,
        metalness: 0.03
      });

      this.materials.mat_granite_stone = new THREE.MeshStandardMaterial({
        map: T.graniteStone.map,
        normalMap: T.graniteStone.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: T.graniteStone.roughnessMap,
        roughness: 0.78,
        metalness: 0.05
      });

      this.materials.mat_stepping_stone_instanced = new THREE.MeshStandardMaterial({
        map: T.graniteStone.map,
        normalMap: T.graniteStone.normalMap,
        roughnessMap: T.graniteStone.roughnessMap,
        roughness: 0.78,
        metalness: 0.05
      });

      this.materials.mat_pond_water = new THREE.MeshStandardMaterial({
        color: 0x081524,
        map: T.pondWater.map,
        normalMap: T.pondWater.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: T.pondWater.roughnessMap,
        roughness: 0.07,
        metalness: 0.68
      });

      this.materials.mat_vermilion_bridge = new THREE.MeshStandardMaterial({
        color: 0xc92622,
        map: T.hinokiWood.map,
        normalMap: T.hinokiWood.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.28,
        metalness: 0.12
      });

      this.materials.mat_kawara_roof = new THREE.MeshStandardMaterial({
        color: 0x262d3a,
        map: T.graniteStone.map,
        normalMap: T.graniteStone.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: T.graniteStone.roughnessMap,
        roughness: 0.62,
        metalness: 0.18
      });

      this.materials.mat_washi_shoji = new THREE.MeshStandardMaterial({
        map: T.washiPaper.map,
        bumpMap: T.washiPaper.bumpMap,
        bumpScale: 0.02,
        roughnessMap: T.washiPaper.roughnessMap,
        roughness: 0.84,
        metalness: 0.02,
        emissive: new THREE.Color(0x301e0e),
        emissiveMap: T.washiPaper.map,
        emissiveIntensity: 0.38
      });

      this.materials.mat_chochin_lantern = new THREE.MeshStandardMaterial({
        color: 0xffe4b8,
        map: T.chochinWashi.map,
        bumpMap: T.chochinWashi.bumpMap,
        bumpScale: 0.025,
        roughnessMap: T.chochinWashi.roughnessMap,
        roughness: 0.64,
        metalness: 0.04,
        emissive: new THREE.Color(0xff8c24),
        emissiveMap: T.chochinWashi.map,
        emissiveIntensity: 1.08
      });

      this.materials.mat_lantern_halo_sprite = new THREE.SpriteMaterial({
        map: T.lanternHalo,
        color: 0xffb85c,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: false
      });

      // 4 Skin Tone Materials (smooth porcelain/clay skinMicro, ZERO organicWeave)
      const skinTones = [0xfad4b4, 0xf2be96, 0xe6aa80, 0xf7c7a6];
      this.guestSkinMats = [];
      for (let i = 0; i < skinTones.length; i++) {
        const sm = new THREE.MeshStandardMaterial({
          color: skinTones[i],
          map: T.skinMicro.map,
          normalMap: T.skinMicro.normalMap,
          normalScale: new THREE.Vector2(0.35, 0.35),
          roughnessMap: T.skinMicro.roughnessMap,
          roughness: 0.52,
          metalness: 0.02
        });
        this.materials['mat_guest_skin_' + i] = sm;
        this.guestSkinMats.push(sm);
      }

      // 4 Hair Color Materials (anisotropic vertical hairStrand streaks)
      const hairTones = [0x1a1412, 0x3b2216, 0x523424, 0x4c4848];
      this.guestHairMats = [];
      for (let i = 0; i < hairTones.length; i++) {
        const hm = new THREE.MeshStandardMaterial({
          color: hairTones[i],
          map: T.hairStrand.map,
          normalMap: T.hairStrand.normalMap,
          normalScale: new THREE.Vector2(0.75, 0.75),
          roughnessMap: T.hairStrand.roughnessMap,
          roughness: 0.44,
          metalness: 0.08
        });
        this.materials['mat_guest_hair_' + i] = hm;
        this.guestHairMats.push(hm);
      }

      // 6 Patterned Inner Kimono Materials (Asanoha, Ichimatsu, Seigaiha, Yagasuri, Ume-komon, Kikko)
      this.guestKimonoMats = [];
      for (let i = 0; i < 6; i++) {
        const kp = T.kimonoPatterns[i];
        const km = new THREE.MeshStandardMaterial({
          map: kp.map,
          normalMap: kp.normalMap,
          normalScale: new THREE.Vector2(0.75, 0.75),
          roughnessMap: kp.roughnessMap,
          roughness: 0.62,
          metalness: 0.08
        });
        this.materials['mat_guest_kimono_' + i] = km;
        this.guestKimonoMats.push(km);
      }

      // 6 Saturated Outer Haori Vest / Sleeve / Obi Materials (chirimen silk weave)
      const haoriPalette = [0xb8332a, 0x1d4e78, 0xd48b1e, 0x266644, 0x6b285c, 0x1c6b75];
      this.guestHaoriMats = [];
      for (let i = 0; i < haoriPalette.length; i++) {
        const hm = new THREE.MeshStandardMaterial({
          color: haoriPalette[i],
          map: T.organicWeave.map,
          normalMap: T.organicWeave.normalMap,
          normalScale: new THREE.Vector2(0.65, 0.65),
          roughnessMap: T.organicWeave.roughnessMap,
          roughness: 0.68,
          metalness: 0.06,
          side: THREE.DoubleSide
        });
        this.materials['mat_guest_haori_' + i] = hm;
        this.guestHaoriMats.push(hm);
      }

      this.materials.mat_tabi_white = new THREE.MeshStandardMaterial({
        color: 0xfbf7f0,
        map: T.organicWeave.map,
        normalMap: T.organicWeave.normalMap,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughnessMap: T.organicWeave.roughnessMap,
        roughness: 0.72,
        metalness: 0.02
      });

      this.materials.mat_guest_eye_feature = new THREE.MeshStandardMaterial({
        color: 0x181114,
        map: T.ceramicMicro.map,
        normalMap: T.ceramicMicro.normalMap,
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.14,
        metalness: 0.08
      });

      this.materials.mat_eye_highlight = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: T.ceramicMicro.map,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: T.ceramicMicro.map,
        emissiveIntensity: 0.65,
        roughness: 0.10
      });

      this.materials.mat_guest_cheek = new THREE.MeshStandardMaterial({
        color: 0xf26b7a,
        map: T.skinMicro.map,
        normalMap: T.skinMicro.normalMap,
        roughnessMap: T.skinMicro.roughnessMap,
        roughness: 0.58,
        metalness: 0.02
      });

      // Dedicated InstancedMesh materials for Banquet Chabudai Tableware & Food
      this.materials.mat_teacup_instanced = new THREE.MeshStandardMaterial({
        map: T.ceramicMicro.map,
        normalMap: T.ceramicMicro.normalMap,
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.22,
        metalness: 0.08
      });

      this.materials.mat_green_tea_instanced = new THREE.MeshStandardMaterial({
        color: 0x5ea832,
        map: T.ceramicMicro.map,
        normalMap: T.pondWater.normalMap,
        normalScale: new THREE.Vector2(0.25, 0.25),
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.10,
        metalness: 0.16
      });

      this.materials.mat_mikan_instanced = new THREE.MeshStandardMaterial({
        map: T.ceramicMicro.map,
        normalMap: T.melonNet.normalMap,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughnessMap: T.skinMicro.roughnessMap,
        roughness: 0.44,
        metalness: 0.04
      });

      this.materials.mat_tokkuri_instanced = new THREE.MeshStandardMaterial({
        map: T.ceramicMicro.map,
        normalMap: T.ceramicMicro.normalMap,
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.18,
        metalness: 0.12
      });

      // Luxury Prize & Garden Pine Materials
      this.materials.mat_melon_rind = new THREE.MeshStandardMaterial({
        map: T.melonNet.map,
        normalMap: T.melonNet.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: T.melonNet.roughnessMap,
        roughness: 0.72,
        metalness: 0.04
      });

      this.materials.mat_komodaru_straw = new THREE.MeshStandardMaterial({
        map: T.komodaruStraw.map,
        normalMap: T.komodaruStraw.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: T.komodaruStraw.roughnessMap,
        roughness: 0.84,
        metalness: 0.04
      });

      this.materials.mat_pine_bark = new THREE.MeshStandardMaterial({
        map: T.pineBark.map,
        normalMap: T.pineBark.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: T.pineBark.roughnessMap,
        roughness: 0.90,
        metalness: 0.02
      });

      this.materials.mat_pine_foliage_core = new THREE.MeshStandardMaterial({
        color: 0x1a4228,
        map: T.pineFoliageCutout.map,
        normalMap: T.pineFoliageCutout.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: T.pineFoliageCutout.roughnessMap,
        roughness: 0.78,
        metalness: 0.02
      });

      this.materials.mat_pine_foliage_cutout = new THREE.MeshStandardMaterial({
        map: T.pineFoliageCutout.map,
        normalMap: T.pineFoliageCutout.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: T.pineFoliageCutout.roughnessMap,
        roughness: 0.72,
        metalness: 0.03,
        alphaTest: 0.42,
        side: THREE.DoubleSide
      });

      this.materials.mat_snow_cap = new THREE.MeshStandardMaterial({
        color: 0x7b96c9,
        map: T.skinMicro.map,
        normalMap: T.snowGardenFloor.normalMap,
        normalScale: new THREE.Vector2(0.6, 0.6),
        roughnessMap: T.snowGardenFloor.roughnessMap,
        roughness: 0.74,
        metalness: 0.04
      });

      this.materials.mat_bamboo_instanced = new THREE.MeshStandardMaterial({
        map: T.ceramicMicro.map,
        normalMap: T.hairStrand.normalMap,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.34,
        metalness: 0.08
      });

      this.materials.mat_distant_mountain_mid = new THREE.MeshStandardMaterial({
        color: 0x0d162c,
        map: T.graniteStone.map,
        roughnessMap: T.graniteStone.roughnessMap,
        roughness: 0.92,
        metalness: 0.02
      });

      this.materials.mat_distant_mountain_far = new THREE.MeshStandardMaterial({
        color: 0x080e1f,
        map: T.graniteStone.map,
        roughnessMap: T.graniteStone.roughnessMap,
        roughness: 0.95,
        metalness: 0.02
      });

      this.materials.mat_distant_window_glow = new THREE.MeshStandardMaterial({
        color: 0xffe0a3,
        map: T.washiPaper.map,
        bumpMap: T.washiPaper.bumpMap,
        bumpScale: 0.015,
        emissive: new THREE.Color(0xffa033),
        emissiveMap: T.washiPaper.map,
        emissiveIntensity: 0.85,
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
        color: 0x51607a,
        map: T.washiPaper.map,
        normalMap: T.ceramicMicro.normalMap,
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.18,
        metalness: 0.14,
        transparent: true,
        opacity: 0.86,
        emissive: new THREE.Color(0x101624),
        emissiveMap: T.washiPaper.map,
        emissiveIntensity: 0.25
      });

      this.materials.mat_magnetic_aura = new THREE.MeshStandardMaterial({
        color: 0xffd452,
        map: T.washiPaper.map,
        roughnessMap: T.washiPaper.roughnessMap,
        roughness: 0.35,
        metalness: 0.1,
        emissive: new THREE.Color(0xffaa1d),
        emissiveMap: T.washiPaper.map,
        emissiveIntensity: 1.18,
        transparent: true,
        opacity: 0.76,
        side: THREE.DoubleSide,
        depthWrite: false
      });

      this.materials.mat_prize_cream = new THREE.MeshStandardMaterial({
        color: 0xfff5e4,
        map: T.skinMicro.map,
        normalMap: T.skinMicro.normalMap,
        roughnessMap: T.skinMicro.roughnessMap,
        roughness: 0.46,
        metalness: 0.03
      });

      this.materials.mat_prize_crimson = new THREE.MeshStandardMaterial({
        color: 0xc81d2a,
        map: T.ceramicMicro.map,
        normalMap: T.ceramicMicro.normalMap,
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.22,
        metalness: 0.10
      });

      this.materials.mat_prize_emerald = new THREE.MeshStandardMaterial({
        color: 0x268a3e,
        map: T.ceramicMicro.map,
        normalMap: T.ceramicMicro.normalMap,
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.34,
        metalness: 0.08
      });

      // Dual Contact AO MultiplyBlending materials (strictly toneMapped: false, fog: false, depthWrite: false)
      this.materials.mat_contact_ao = new THREE.MeshBasicMaterial({
        map: T.contactAO,
        transparent: true,
        opacity: 0.84,
        blending: THREE.MultiplyBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false
      });

      this.materials.mat_rounded_rect_ao = new THREE.MeshBasicMaterial({
        map: T.roundedRectAO,
        transparent: true,
        opacity: 0.86,
        blending: THREE.MultiplyBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false
      });

      // 1024x1024 Ceramic Picture Balls & 512x512 Card Tile Materials for all 15 motifs
      this.ballMaterials = {};
      this.tileUnlitMaterials = {};
      this.tileLitMaterials = {};
      for (let i = 0; i < T.MOTIF_LIST.length; i++) {
        const m = T.MOTIF_LIST[i];
        const bm = new THREE.MeshStandardMaterial({
          map: T.motifBalls[m].map,
          normalMap: T.motifBalls[m].normalMap,
          normalScale: new THREE.Vector2(0.28, 0.28),
          roughnessMap: T.motifBalls[m].roughnessMap,
          roughness: 0.18,
          metalness: 0.06,
          emissive: new THREE.Color(m === 'crown' ? 0x452c00 : 0x1a120a),
          emissiveMap: T.motifBalls[m].map,
          emissiveIntensity: m === 'crown' ? 0.34 : 0.14
        });
        this.ballMaterials[m] = bm;
        this.materials['mat_lottery_ball_' + m] = bm;

        const tum = new THREE.MeshStandardMaterial({
          map: T.motifTilesUnlit[m].map,
          normalMap: T.motifTilesUnlit[m].normalMap,
          normalScale: new THREE.Vector2(0.28, 0.28),
          roughnessMap: T.motifTilesUnlit[m].roughnessMap,
          roughness: 0.36,
          metalness: 0.05
        });
        this.tileUnlitMaterials[m] = tum;
        this.materials['mat_card_tile_unlit_' + m] = tum;

        const tlm = new THREE.MeshStandardMaterial({
          map: T.motifTilesLit[m].map,
          normalMap: T.motifTilesLit[m].normalMap,
          normalScale: new THREE.Vector2(0.28, 0.28),
          roughnessMap: T.motifTilesLit[m].roughnessMap,
          roughness: 0.22,
          metalness: 0.10,
          emissive: new THREE.Color(0xffb72b),
          emissiveMap: T.motifTilesLit[m].map,
          emissiveIntensity: 0.56
        });
        this.tileLitMaterials[m] = tlm;
        this.materials['mat_card_tile_lit_' + m] = tlm;
      }
    }

    _addContactAO(parent, x, y, z, scaleX, scaleZ, isRect) {
      const mat = isRect ? this.materials.mat_rounded_rect_ao : this.materials.mat_contact_ao;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      plane.rotation.x = -Math.PI * 0.5;
      plane.position.set(x, y + 0.006, z);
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
      // Lowered ambient fill (0.24) so rafters, hall corners, under-tables, and night garden retain rich darks
      const hemi = new THREE.HemisphereLight(0xffd699, 0x120b16, 0.24);
      this.scene.add(hemi);

      // Indoor banquet directional key light tightly bounded to indoor hall so exterior night garden stays nocturnal
      this.keyLight = new THREE.DirectionalLight(0xffe0b2, 1.26);
      this.keyLight.position.set(3.8, 8.8, 4.2);
      this.keyLight.target.position.set(0, 0.5, 1.2);
      this.scene.add(this.keyLight.target);
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.width = 2048;
      this.keyLight.shadow.mapSize.height = 2048;
      this.keyLight.shadow.camera.near = 1.0;
      this.keyLight.shadow.camera.far = 21.0;
      this.keyLight.shadow.camera.left = -7.5;
      this.keyLight.shadow.camera.right = 7.5;
      this.keyLight.shadow.camera.top = 7.0;
      this.keyLight.shadow.camera.bottom = -7.0;
      this.keyLight.shadow.bias = -0.0004;
      this.scene.add(this.keyLight);

      // Subtle cool winter moonlight grazing the garden snow & pines from behind
      const gardenMoon = new THREE.DirectionalLight(0x648be8, 0.34);
      gardenMoon.position.set(-4.5, 6.5, -18.0);
      this.scene.add(gardenMoon);

      // Dedicated dome ball clarity fill light so ceramic ball motifs pop crisply
      this.domeKeyLight = new THREE.PointLight(0xfff3d6, 0.78, 4.2, 1.8);
      this.domeKeyLight.position.set(-1.55, 3.45, -0.75);
      this.scene.add(this.domeKeyLight);

      // Dedicated grand prize tower warm lustre highlight
      this.prizeSpotLight = new THREE.PointLight(0xffcf82, 0.82, 5.2, 1.7);
      this.prizeSpotLight.position.set(2.15, 3.35, -0.85);
      this.scene.add(this.prizeSpotLight);

      // 4 Warm Chochin Eaves & Overhead Banquet PointLights spreading warm amber glow onto walls, rafters & tatami
      const lanternLightCoords = [
        [-5.1, 3.85, 0.6],
        [5.1, 3.85, 0.6],
        [-0.9, 3.95, -1.75],
        [1.6, 3.95, -1.75]
      ];
      for (let i = 0; i < lanternLightCoords.length; i++) {
        const c = lanternLightCoords[i];
        const pl = new THREE.PointLight(0xff9838, 0.88, 8.8, 2.0);
        pl.position.set(c[0], c[1], c[2]);
        this.scene.add(pl);
      }

      // Foreground VIP table warm pool
      const fgLight = new THREE.PointLight(0xffcf86, 0.62, 8.5, 1.8);
      fgLight.position.set(0.4, 3.05, 5.2);
      this.scene.add(fgLight);
    }

    _buildRibbedChochinGeometry() {
      // Strictly monotonic Y from -0.24 to +0.24 with subtle bamboo rib undulations
      const pts = [];
      const N = 28;
      for (let k = 0; k <= N; k++) {
        const t = k / N;
        const ang = t * Math.PI;
        const rib = Math.sin(t * Math.PI * 14) * 0.007;
        const rad = 0.075 + Math.sin(ang) * 0.175 + rib;
        const ly = -0.24 + t * 0.48;
        pts.push(new THREE.Vector2(Math.max(0.01, rad), ly));
      }
      return new THREE.LatheGeometry(pts, 26);
    }

    _buildSculptedBlackPine(tx, ty, tz, scale, seed, withYukitsuri) {
      const tree = new THREE.Group();
      tree.position.set(tx, ty, tz);

      // Gnarled winding main trunk (CatmullRomCurve3 + TubeGeometry)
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

      const rootFlare = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.28, 0.45, 10),
        this.materials.mat_pine_bark
      );
      rootFlare.position.y = 0.12;
      tree.add(rootFlare);

      // 3 Primary Boughs + 9 Horizontal Cloud-Pruned Foliage Pads (棚枝) + Cutout Needle Cards + Snow Caps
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
        const bm = new THREE.Mesh(
          new THREE.TubeGeometry(bc, 12, bd.r, 8, false),
          this.materials.mat_pine_bark
        );
        tree.add(bm);
      }

      const coreGeo = new THREE.DodecahedronGeometry(0.52, 1);
      const cardGeo = new THREE.PlaneGeometry(1.18, 0.72);

      for (let i = 0; i < padSpecs.length; i++) {
        const ps = padSpecs[i];
        const padGroup = new THREE.Group();
        padGroup.position.set(ps[0], ps[1], ps[2]);
        const s = ps[3];

        // Flattened irregular dark-green polyhedron core (NOT a sphere!)
        const core = new THREE.Mesh(coreGeo, this.materials.mat_pine_foliage_core);
        core.scale.set(s * 1.28, s * 0.36, s * 1.05);
        core.rotation.y = i * 1.1;
        padGroup.add(core);

        // Crossed alpha-cutout radiating pine-needle cards
        for (let c = 0; c < 3; c++) {
          const card = new THREE.Mesh(cardGeo, this.materials.mat_pine_foliage_cutout);
          card.scale.set(s * 1.25, s * 0.82, 1);
          card.rotation.y = c * (Math.PI / 3) + i * 0.4;
          card.rotation.x = (c === 1) ? 0.28 : -0.22;
          padGroup.add(card);
        }

        // Thin winter snow cap resting atop the pine pad
        const snowCap = new THREE.Mesh(coreGeo, this.materials.mat_snow_cap);
        snowCap.scale.set(s * 1.06, s * 0.16, s * 0.86);
        snowCap.position.y = s * 0.16;
        snowCap.rotation.y = i * 0.9 + 0.4;
        padGroup.add(snowCap);

        tree.add(padGroup);
      }

      // Traditional winter Yukitsuri (雪吊り): central bamboo mast (4.2m) + straw warabocchi top + 14 radial ropes
      if (withYukitsuri) {
        const mastH = 4.25;
        const mast = new THREE.Mesh(
          new THREE.CylinderGeometry(0.032, 0.045, mastH, 10),
          this.materials.mat_hinoki_wood
        );
        mast.position.set(0.04, mastH * 0.5, 0);
        tree.add(mast);

        const strawCap = new THREE.Mesh(
          new THREE.ConeGeometry(0.14, 0.34, 12),
          this.materials.mat_komodaru_straw
        );
        strawCap.position.set(0.04, mastH + 0.10, 0);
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

      // 3-legged Yukimi base
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + 0.4;
        const leg = new THREE.Mesh(
          createBeveledRectGeo(0.11, 0.34, 0.11, 0.03, 0.01, 2),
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

      // Glowing firebox (火袋)
      const fireMat = this.materials.mat_washi_shoji.clone();
      fireMat.emissive.setHex(0xff9a2e);
      fireMat.emissiveIntensity = 1.45;
      const fireBox = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.28, 6), fireMat);
      fireBox.position.y = 0.91;
      toro.add(fireBox);

      // Wide hexagonal umbrella roof (六角反り笠) + snow cap + finial (宝珠)
      const kasa = new THREE.Mesh(new THREE.ConeGeometry(0.58, 0.26, 6), this.materials.mat_granite_stone);
      kasa.position.y = 1.18;
      toro.add(kasa);

      const snowKasa = new THREE.Mesh(new THREE.ConeGeometry(0.54, 0.16, 6), this.materials.mat_snow_cap);
      snowKasa.position.y = 1.25;
      toro.add(snowKasa);

      const hoju = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), this.materials.mat_granite_stone);
      hoju.position.y = 1.36;
      toro.add(hoju);

      this._addLanternHalo(toro, 0, 0.92, 0.08, 1.55);

      const ptLight = new THREE.PointLight(0xff9e3d, 0.95, 6.8, 2.0);
      ptLight.position.set(0, 0.92, 0.25);
      toro.add(ptLight);

      return toro;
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
        panelPivot.position.set(curX + panelW * 0.46, panelH * 0.5, (i % 2 === 0 ? -0.07 : 0.07));
        panelPivot.rotation.y = zig;

        // Black-crimson urushi outer frame
        const frame = new THREE.Mesh(
          createBeveledRectGeo(panelW, panelH, 0.045, 0.02, 0.01, 2),
          this.materials.mat_urushi_lacquer
        );
        frame.castShadow = true;
        panelPivot.add(frame);

        // Gold-leaf face (mat_gold_byobu)
        const goldFace = new THREE.Mesh(
          new THREE.PlaneGeometry(panelW - 0.07, panelH - 0.08),
          this.materials.mat_gold_byobu
        );
        goldFace.position.z = 0.026;
        panelPivot.add(goldFace);

        // Brass corner fittings
        for (let cy = -1; cy <= 1; cy += 2) {
          const fitting = new THREE.Mesh(
            createBeveledRectGeo(panelW + 0.01, 0.05, 0.055, 0.01, 0.005, 2),
            this.materials.mat_brushed_brass
          );
          fitting.position.y = cy * (panelH * 0.5 - 0.025);
          panelPivot.add(fitting);
        }

        byobu.add(panelPivot);
        curX += panelW * 0.92;
      }

      return byobu;
    }

    _buildShochikubaiPlanter(x, y, z) {
      const potGroup = new THREE.Group();
      potGroup.position.set(x, y, z);

      const potPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.24, 0.0),
        new THREE.Vector2(0.32, 0.28),
        new THREE.Vector2(0.35, 0.34),
        new THREE.Vector2(0.0, 0.35)
      ];
      const pot = new THREE.Mesh(new THREE.LatheGeometry(potPts, 20), this.materials.mat_urushi_lacquer);
      pot.castShadow = true;
      potGroup.add(pot);

      // Three festive green bamboo stalks (竹)
      const heights = [0.78, 0.96, 0.68];
      for (let i = 0; i < 3; i++) {
        const stalk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.032, 0.036, heights[i], 12),
          this.materials.mat_prize_emerald
        );
        stalk.position.set((i - 1) * 0.075, 0.32 + heights[i] * 0.5, -0.04 + (i % 2) * 0.05);
        potGroup.add(stalk);
      }

      // Pine bough cushion (松) & crimson plum blossoms (梅)
      const pineTuft = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 1), this.materials.mat_pine_foliage_core);
      pineTuft.scale.set(1.2, 0.65, 1.0);
      pineTuft.position.set(-0.12, 0.48, 0.10);
      potGroup.add(pineTuft);

      for (let b = 0; b < 5; b++) {
        const blossom = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), this.materials.mat_prize_crimson);
        blossom.position.set(0.10 + (b % 2) * 0.08, 0.48 + b * 0.08, 0.10 - (b % 3) * 0.04);
        potGroup.add(blossom);
      }

      return potGroup;
    }

    _buildArchitectureAndGarden() {
      const dummy = new THREE.Object3D();
      const tint = new THREE.Color();

      // 1. Deep Winter Night Starry Sky Sphere
      const skyDome = new THREE.Mesh(
        new THREE.SphereGeometry(68, 32, 24),
        this.materials.mat_sky_gradient
      );
      this.scene.add(skyDome);

      // 2. Main Banquet Tatami Floor (1024x1024 anisotropic shugi-jiki tatami)
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(14.8, 11.8),
        this.materials.mat_tatami_floor
      );
      floor.rotation.x = -Math.PI * 0.5;
      floor.position.set(0, 0, 1.25);
      floor.receiveShadow = true;
      this.scene.add(floor);

      // Engawa wooden veranda outside the shoji opening (-4.55m)
      const engawa = new THREE.Mesh(
        createBeveledRectGeo(15.2, 0.16, 1.45, 0.04, 0.02, 3),
        this.materials.mat_hinoki_wood
      );
      engawa.position.set(0, 0.01, -4.55);
      engawa.receiveShadow = true;
      this.scene.add(engawa);

      // Side Shikkui Plaster Walls, Nageshi Tie-Beams & Framed Brocade Wainscoting
      for (let side = -1; side <= 1; side += 2) {
        const wall = new THREE.Mesh(
          createBeveledRectGeo(0.35, 6.4, 12.6, 0.05, 0.02, 2),
          this.materials.mat_plaster_wall
        );
        wall.position.set(side * 7.15, 3.1, 1.1);
        wall.receiveShadow = true;
        this.scene.add(wall);

        const drape = new THREE.Mesh(
          createBeveledRectGeo(0.14, 1.55, 11.8, 0.04, 0.02, 2),
          this.materials.mat_banquet_brocade
        );
        drape.position.set(side * 6.92, 0.82, 1.1);
        drape.receiveShadow = true;
        this.scene.add(drape);

        // Waist rail & upper Nageshi (長押) architectural tie-beams
        const waistRail = new THREE.Mesh(
          createBeveledRectGeo(0.20, 0.12, 12.0, 0.02, 0.01, 2),
          this.materials.mat_dark_keyaki_wood
        );
        waistRail.position.set(side * 6.88, 1.62, 1.1);
        this.scene.add(waistRail);

        const nageshi = new THREE.Mesh(
          createBeveledRectGeo(0.22, 0.16, 12.0, 0.03, 0.015, 2),
          this.materials.mat_hinoki_wood
        );
        nageshi.position.set(side * 6.88, 3.88, 1.1);
        this.scene.add(nageshi);
      }

      // Traditional Chamfered Square Pillars (面取り角柱) + Granite Base Plinths (根巻礎石)
      const pillarPositions = [
        [-6.72, 1.8], [-6.72, -1.2], [-6.72, -4.15],
        [6.72, 1.8], [6.72, -1.2], [6.72, -4.15],
        [-3.25, -4.15], [3.40, -4.15]
      ];
      const pillarGeo = createBeveledRectGeo(0.28, 5.8, 0.28, 0.04, 0.02, 2);
      const plinthGeo = createBeveledRectGeo(0.38, 0.18, 0.38, 0.04, 0.015, 2);
      for (let i = 0; i < pillarPositions.length; i++) {
        const px = pillarPositions[i][0];
        const pz = pillarPositions[i][1];
        const p = new THREE.Mesh(pillarGeo, this.materials.mat_hinoki_wood);
        p.position.set(px, 2.95, pz);
        p.castShadow = true;
        p.receiveShadow = true;
        this.scene.add(p);

        const plinth = new THREE.Mesh(plinthGeo, this.materials.mat_granite_stone);
        plinth.position.set(px, 0.09, pz);
        this.scene.add(plinth);
      }

      // Grooved Shikii (敷居) & Kamoi (鴨居) & Upper Ranma (欄間) Frame at Rear Opening (z = -4.15m)
      const shikii = new THREE.Mesh(
        createBeveledRectGeo(13.8, 0.09, 0.24, 0.02, 0.01, 2),
        this.materials.mat_hinoki_wood
      );
      shikii.position.set(0, 0.045, -4.15);
      this.scene.add(shikii);

      // Side Kamoi lintels over the parted shoji bays + high grand central beam so garden/mountains/moon stay clear
      for (let side = -1; side <= 1; side += 2) {
        const bayX = side < 0 ? -4.98 : 5.06;
        const bayW = side < 0 ? 3.55 : 3.40;
        const sideKamoi = new THREE.Mesh(
          createBeveledRectGeo(bayW, 0.13, 0.24, 0.02, 0.01, 2),
          this.materials.mat_hinoki_wood
        );
        sideKamoi.position.set(bayX, 3.86, -4.15);
        this.scene.add(sideKamoi);
      }

      const upperRanmaBeam = new THREE.Mesh(
        createBeveledRectGeo(13.9, 0.18, 0.26, 0.03, 0.015, 2),
        this.materials.mat_dark_keyaki_wood
      );
      upperRanmaBeam.position.set(0, 4.74, -4.15);
      this.scene.add(upperRanmaBeam);

      // 4 Parted Shoji Sliding Screens with Accurate 4x7 Kumiko Muntin Grid & Lower Kick-Panel (腰板)
      const shojiOffsets = [-5.88, -4.38, 4.48, 5.95];
      const shojiW = 1.48;
      const shojiH = 3.76;
      const vBarGeo = createBeveledRectGeo(0.022, 2.86, 0.032, 0.004, 0.002, 1);
      const hBarGeo = createBeveledRectGeo(shojiW - 0.14, 0.022, 0.032, 0.004, 0.002, 1);

      for (let i = 0; i < shojiOffsets.length; i++) {
        const sx = shojiOffsets[i];
        const sz = -4.15 + (i % 2) * 0.05;
        const sg = new THREE.Group();
        sg.position.set(sx, 1.94, sz);

        // Outer wooden stiles & rails
        for (let lr = -1; lr <= 1; lr += 2) {
          const stile = new THREE.Mesh(
            createBeveledRectGeo(0.075, shojiH, 0.065, 0.01, 0.005, 1),
            this.materials.mat_hinoki_wood
          );
          stile.position.x = lr * (shojiW * 0.5 - 0.038);
          stile.castShadow = true;
          sg.add(stile);
        }
        for (let tb = -1; tb <= 1; tb += 2) {
          const rail = new THREE.Mesh(
            createBeveledRectGeo(shojiW, 0.08, 0.065, 0.01, 0.005, 1),
            this.materials.mat_hinoki_wood
          );
          rail.position.y = tb * (shojiH * 0.5 - 0.04);
          sg.add(rail);
        }

        // Lower cedar kick-panel (腰板)
        const koshiIta = new THREE.Mesh(
          createBeveledRectGeo(shojiW - 0.12, 0.72, 0.045, 0.01, 0.005, 1),
          this.materials.mat_dark_keyaki_wood
        );
        koshiIta.position.y = -shojiH * 0.5 + 0.42;
        sg.add(koshiIta);

        // Translucent handmade washi paper pane
        const paper = new THREE.Mesh(
          new THREE.PlaneGeometry(shojiW - 0.14, 2.88),
          this.materials.mat_washi_shoji
        );
        paper.position.set(0, 0.38, -0.005);
        sg.add(paper);

        // 4 vertical kumiko bars x 7 horizontal kumiko bars
        for (let v = 1; v <= 4; v++) {
          const vb = new THREE.Mesh(vBarGeo, this.materials.mat_hinoki_wood);
          vb.position.set(-(shojiW - 0.14) * 0.5 + (v / 5) * (shojiW - 0.14), 0.38, 0.012);
          sg.add(vb);
        }
        for (let h = 1; h <= 7; h++) {
          const hb = new THREE.Mesh(hBarGeo, this.materials.mat_hinoki_wood);
          hb.position.set(0, -1.06 + (h / 8) * 2.88, 0.012);
          sg.add(hb);
        }

        this.scene.add(sg);
      }

      // Exterior Overhanging Tiled Eaves (瓦庇付きの軒先, z = -4.2 ~ -5.1m) casting deep architectural shadow
      const eavesRoof = new THREE.Mesh(
        createBeveledRectGeo(15.4, 0.14, 1.08, 0.04, 0.02, 2),
        this.materials.mat_kawara_roof
      );
      eavesRoof.position.set(0, 4.78, -4.68);
      eavesRoof.rotation.x = 0.22;
      eavesRoof.castShadow = true;
      this.scene.add(eavesRoof);

      const eavesSnowTrim = new THREE.Mesh(
        createBeveledRectGeo(15.3, 0.06, 0.22, 0.02, 0.01, 2),
        this.materials.mat_snow_cap
      );
      eavesSnowTrim.position.set(0, 4.70, -5.14);
      this.scene.add(eavesSnowTrim);

      // Overhead Stage Lintel Beam
      const stageTopBeam = new THREE.Mesh(
        createBeveledRectGeo(13.8, 0.32, 0.34, 0.06, 0.03, 3),
        this.materials.mat_dark_keyaki_wood
      );
      stageTopBeam.position.set(0, 4.74, -2.12);
      stageTopBeam.castShadow = true;
      this.scene.add(stageTopBeam);

      // InstancedMesh 1: Indoor Ceiling Rafters + Exterior Eaves Rafters (化粧垂木) + Openwork Ranma Bars (68 instances)
      const rafterGeo = createBeveledRectGeo(0.12, 0.14, 1.0, 0.02, 0.01, 2);
      const rafterCount = 68;
      const rafterInst = new THREE.InstancedMesh(rafterGeo, this.materials.mat_rafter_instanced_wood, rafterCount);
      let rIdx = 0;

      // 14 long indoor ceiling rafters
      for (let i = 0; i < 14; i++) {
        dummy.position.set(-6.15 + i * 0.95, 5.45, 1.1);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1.1, 1.1, 11.4);
        dummy.updateMatrix();
        rafterInst.setMatrixAt(rIdx, dummy.matrix);
        tint.setHSL(0.07, 0.44, 0.36 + (i % 3) * 0.03);
        rafterInst.setColorAt(rIdx, tint);
        rIdx++;
      }
      // 22 exterior exposed eaves rafters (化粧垂木) under the kawara eaves
      for (let i = 0; i < 22; i++) {
        dummy.position.set(-6.8 + i * 0.65, 4.70, -4.68);
        dummy.rotation.set(0.22, 0, 0);
        dummy.scale.set(0.75, 0.72, 1.05);
        dummy.updateMatrix();
        rafterInst.setMatrixAt(rIdx, dummy.matrix);
        tint.setRGB(0.62, 0.42, 0.26);
        rafterInst.setColorAt(rIdx, tint);
        rIdx++;
      }
      // 32 carved vertical openwork Ranma transom lattice bars (欄間格子, y = 3.88..4.68m over left & right shoji bays)
      for (let i = 0; i < 32; i++) {
        const isRight = i >= 16;
        const localK = i % 16;
        const rx = isRight ? (3.55 + localK * 0.20) : (-6.55 + localK * 0.20);
        dummy.position.set(rx, 4.30, -4.15);
        dummy.rotation.set(Math.PI * 0.5, 0, 0);
        dummy.scale.set(0.32, 0.32, 0.78);
        dummy.updateMatrix();
        rafterInst.setMatrixAt(rIdx, dummy.matrix);
        tint.setRGB(0.86, 0.68, 0.48);
        rafterInst.setColorAt(rIdx, tint);
        rIdx++;
      }
      rafterInst.instanceMatrix.needsUpdate = true;
      if (rafterInst.instanceColor) rafterInst.instanceColor.needsUpdate = true;
      this.scene.add(rafterInst);

      // 4 Stage Progress Chochin Lanterns + Glow Halo Sprites (ribbed bamboo shade, pilot-flame glow even unreached!)
      const lanternGeo = this._buildRibbedChochinGeometry();
      const capGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.055, 18);

      for (let s = 0; s < 4; s++) {
        const lg = new THREE.Group();
        const lx = -1.65 + s * 1.12;
        lg.position.set(lx, 4.20, -2.10);

        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.36, 8), this.materials.mat_brushed_brass);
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

        const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.025, 0.14, 8), this.materials.mat_brushed_brass);
        tassel.position.y = -0.33;
        lg.add(tassel);

        const halo = this._addLanternHalo(lg, 0, 0, 0.06, 1.55);

        this.scene.add(lg);
        this.stageLanternVisuals.push({ group: lg, mat: lMat, body: body, halo: halo });
      }

      // 12 Banquet Eaves Hanging Chochin Lanterns (6 left + 6 right, alternating vermilion & cream-gold + 12 Halo Sprites)
      const redChochinMat = this.materials.mat_chochin_lantern.clone();
      redChochinMat.color.setHex(0xff9e7a);
      redChochinMat.emissive.setHex(0xf04818);
      redChochinMat.emissiveIntensity = 1.15;

      const creamChochinMat = this.materials.mat_chochin_lantern.clone();
      creamChochinMat.color.setHex(0xfff0cc);
      creamChochinMat.emissive.setHex(0xff9e30);
      creamChochinMat.emissiveIntensity = 1.12;

      for (let side = -1; side <= 1; side += 2) {
        const eavesBeam = new THREE.Mesh(
          createBeveledRectGeo(0.18, 0.18, 8.2, 0.03, 0.01, 2),
          this.materials.mat_dark_keyaki_wood
        );
        eavesBeam.position.set(side * 5.65, 4.56, 0.35);
        this.scene.add(eavesBeam);

        for (let k = 0; k < 6; k++) {
          const lz = -3.0 + k * 1.32;
          const eg = new THREE.Group();
          eg.position.set(side * 5.65, 4.14, lz);

          const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 8), this.materials.mat_brushed_brass);
          cord.position.y = 0.30;
          eg.add(cord);

          const shade = new THREE.Mesh(lanternGeo, (k % 2 === 0) ? redChochinMat : creamChochinMat);
          shade.scale.set(0.92, 0.98, 0.92);
          eg.add(shade);

          const tc = new THREE.Mesh(capGeo, this.materials.mat_dark_keyaki_wood);
          tc.position.y = 0.235;
          eg.add(tc);
          const bc = new THREE.Mesh(capGeo, this.materials.mat_dark_keyaki_wood);
          bc.position.y = -0.235;
          eg.add(bc);

          this._addLanternHalo(eg, 0, 0, 0, 1.45);
          this.scene.add(eg);
        }
      }

      // ========================================================================
      // LAYER 3: Exterior Sculpted Winter Japanese Garden (z = -4.8 .. -17.5m)
      // ========================================================================
      const gardenGeo = new THREE.PlaneGeometry(38, 18, 56, 36);
      gardenGeo.rotateX(-Math.PI * 0.5);
      const gPos = gardenGeo.attributes.position;
      for (let i = 0; i < gPos.count; i++) {
        const vx = gPos.getX(i);
        const vz = gPos.getZ(i) - 12.2; // World Z center at -12.2 (-3.2 .. -21.2)
        gPos.setZ(i, vz);

        // Depress pond basin around (0.1, -9.8), raise Tsukiyama garden hills on left/right/rear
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

      // Organic Suhama / Gourd-Curved Pond (THREE.Shape Bezier curves, width ~10.2m x depth ~5.4m)
      const pondShape = new THREE.Shape();
      pondShape.moveTo(-5.0, 0.2);
      pondShape.bezierCurveTo(-5.2, 2.2, -2.5, 2.8, -0.4, 1.7);
      pondShape.bezierCurveTo(0.8, 1.1, 2.2, 2.7, 4.4, 2.1);
      pondShape.bezierCurveTo(5.5, 1.5, 5.2, -1.5, 3.6, -2.3);
      pondShape.bezierCurveTo(1.8, -2.9, 0.5, -1.4, -0.6, -1.7);
      pondShape.bezierCurveTo(-2.6, -2.8, -4.9, -1.8, -5.0, 0.2);
      const pondGeo = new THREE.ShapeGeometry(pondShape, 36);
      pondGeo.rotateX(-Math.PI * 0.5);
      // Normalize pond UVs cleanly for ripple normalMap
      const pUv = pondGeo.attributes.uv;
      const pPos = pondGeo.attributes.position;
      for (let i = 0; i < pPos.count; i++) {
        pUv.setXY(i, pPos.getX(i) * 0.14 + 0.5, pPos.getZ(i) * 0.18 + 0.5);
      }
      pUv.needsUpdate = true;

      this.pondMesh = new THREE.Mesh(pondGeo, this.materials.mat_pond_water);
      this.pondMesh.position.set(0.15, -0.22, -9.8);
      this.scene.add(this.pondMesh);

      // InstancedMesh 2: Suhama Shoreline Stones & Garden Stepping Stones (38 instances)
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

      // Vermilion Wooden Arched Taiko Bridge (木製朱塗り太鼓橋) spanning the pond narrows at z = -10.8m
      const bridgeGroup = new THREE.Group();
      bridgeGroup.position.set(-0.15, -0.16, -10.65);
      const bridgeSpan = 3.5;
      const plankCount = 17;
      const plankGeo = createBeveledRectGeo(1.06, 0.06, 0.18, 0.015, 0.008, 1);
      for (let k = 0; k < plankCount; k++) {
        const u = (k / (plankCount - 1)) * 2 - 1; // -1 .. +1 along Z (front-to-back across pond!)
        const archY = (1.0 - u * u) * 0.72;
        const slope = -2.0 * u * 0.72 / (bridgeSpan * 0.5);
        const plank = new THREE.Mesh(plankGeo, this.materials.mat_vermilion_bridge);
        plank.position.set(0, archY, u * (bridgeSpan * 0.5));
        plank.rotation.x = Math.atan(slope);
        bridgeGroup.add(plank);
      }
      // Rotate bridge slightly so both its dramatic red arch profile AND deck railings show clearly from camera!
      bridgeGroup.rotation.y = Math.PI * 0.36;

      for (let side = -1; side <= 1; side += 2) {
        const railCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.48, 0.44, -bridgeSpan * 0.5),
          new THREE.Vector3(side * 0.48, 0.98, -bridgeSpan * 0.24),
          new THREE.Vector3(side * 0.48, 1.16, 0),
          new THREE.Vector3(side * 0.48, 0.98, bridgeSpan * 0.24),
          new THREE.Vector3(side * 0.48, 0.44, bridgeSpan * 0.5)
        ]);
        const rail = new THREE.Mesh(
          new THREE.TubeGeometry(railCurve, 20, 0.036, 10, false),
          this.materials.mat_vermilion_bridge
        );
        bridgeGroup.add(rail);

        const snowRail = new THREE.Mesh(
          new THREE.TubeGeometry(railCurve, 18, 0.024, 8, false),
          this.materials.mat_snow_cap
        );
        snowRail.position.y = 0.026;
        bridgeGroup.add(snowRail);

        // 5 vertical balusters + brass Giboshi finials on end posts
        for (let p = -2; p <= 2; p++) {
          const u = p * 0.5;
          const by = (1.0 - u * u) * 0.72;
          const post = new THREE.Mesh(
            new THREE.CylinderGeometry(0.036, 0.038, 0.46, 10),
            this.materials.mat_vermilion_bridge
          );
          post.position.set(side * 0.48, by + 0.22, u * (bridgeSpan * 0.5));
          bridgeGroup.add(post);

          if (Math.abs(p) === 2 || p === 0) {
            const giboshi = new THREE.Mesh(
              new THREE.SphereGeometry(0.056, 12, 10),
              this.materials.mat_brushed_brass
            );
            giboshi.scale.set(1, 1.35, 1);
            giboshi.position.set(side * 0.48, by + 0.48, u * (bridgeSpan * 0.5));
            bridgeGroup.add(giboshi);
          }
        }
      }
      this.scene.add(bridgeGroup);

      // 2 Snow-Capped Granite Yukimi-Doro Lanterns beside the pond (casting warm golden reflections on water & snow)
      this.scene.add(this._buildYukimiDoroLantern(-2.6, -0.10, -7.2));
      this.scene.add(this._buildYukimiDoroLantern(3.3, 0.08, -10.6));

      // 5 Sculpted Japanese Black Pines with Gnarled Bark, Cloud Pads, Snow Caps & 2 Yukitsuri Ropes (ZERO sphere trees!)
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

      // InstancedMesh 3: Outer Garden Green Bamboo Grove (18 stalks x 3 nodal segments = 54 instances)
      const bambooSegGeo = new THREE.CylinderGeometry(0.052, 0.056, 1.55, 12);
      const bambooInst = new THREE.InstancedMesh(bambooSegGeo, this.materials.mat_bamboo_instanced, 54);
      let bIdx = 0;
      for (let i = 0; i < 18; i++) {
        const side = i < 9 ? -1 : 1;
        const k = i % 9;
        const bx = side * (6.9 + (k % 3) * 0.85);
        const bz = -6.8 - k * 0.96;
        const lean = (side * -0.04) + ((k % 2) - 0.5) * 0.04;
        for (let seg = 0; seg < 3; seg++) {
          dummy.position.set(bx + lean * seg * 1.4, 0.55 + seg * 1.50, bz);
          dummy.rotation.set(0, 0, -lean);
          dummy.scale.set(1.0 - seg * 0.08, 1.0, 1.0 - seg * 0.08);
          dummy.updateMatrix();
          bambooInst.setMatrixAt(bIdx, dummy.matrix);
          tint.setHSL(0.35, 0.52, 0.22 + (k % 3) * 0.04);
          bambooInst.setColorAt(bIdx, tint);
          bIdx++;
        }
      }
      bambooInst.instanceMatrix.needsUpdate = true;
      if (bambooInst.instanceColor) bambooInst.instanceColor.needsUpdate = true;
      this.scene.add(bambooInst);

      // ========================================================================
      // LAYER 4: Tsuijibei Wall, Historic Onsen Town Roofs & Moonlit Snow Alps (z = -16.8 .. -52.0m)
      // ========================================================================
      // Tsuijibei Garden Perimeter Wall (z = -16.8m, height 1.55m)
      const tsuijiWall = new THREE.Mesh(
        createBeveledRectGeo(26.0, 1.35, 0.34, 0.04, 0.015, 2),
        this.materials.mat_plaster_wall
      );
      tsuijiWall.position.set(0, 0.68, -16.8);
      this.scene.add(tsuijiWall);

      const tsuijiRoof = new THREE.Mesh(
        new THREE.ConeGeometry(0.46, 26.4, 4),
        this.materials.mat_kawara_roof
      );
      tsuijiRoof.rotation.z = Math.PI * 0.5;
      tsuijiRoof.rotation.x = Math.PI * 0.25;
      tsuijiRoof.scale.set(1, 1, 0.55);
      tsuijiRoof.position.set(0, 1.48, -16.8);
      this.scene.add(tsuijiRoof);

      const tsuijiSnow = new THREE.Mesh(
        createBeveledRectGeo(26.2, 0.08, 0.42, 0.02, 0.01, 1),
        this.materials.mat_snow_cap
      );
      tsuijiSnow.position.set(0, 1.58, -16.8);
      this.scene.add(tsuijiSnow);

      // 4 Historic Wooden Onsen Ryokan Silhouettes with Pitched Kawara Roofs & Amber Glowing Shoji Windows (z = -20.5 .. -27.5m)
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
          createBeveledRectGeo(rs.w, rs.h, rs.d, 0.05, 0.02, 1),
          this.materials.mat_dark_keyaki_wood
        );
        body.position.y = rs.h * 0.5;
        rg.add(body);

        // Pitched Irimoya / Kirizuma roof prism + snow ridge
        const roofShape = new THREE.Shape();
        roofShape.moveTo(-rs.w * 0.58, 0);
        roofShape.lineTo(0, 1.15);
        roofShape.lineTo(rs.w * 0.58, 0);
        roofShape.closePath();
        const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: rs.d + 0.6, bevelEnabled: false });
        roofGeo.center();
        const roof = new THREE.Mesh(roofGeo, this.materials.mat_kawara_roof);
        roof.position.y = rs.h + 0.52;
        rg.add(roof);

        const snowRidge = new THREE.Mesh(
          createBeveledRectGeo(rs.w * 0.96, 0.14, rs.d * 0.45, 0.03, 0.01, 1),
          this.materials.mat_snow_cap
        );
        snowRidge.position.y = rs.h + 1.02;
        rg.add(snowRidge);

        // Warm amber glowing shoji lattice windows (ZERO text/signboards!)
        for (let r = 0; r < rs.winRows; r++) {
          const wy = 1.45 + r * 1.15;
          for (let c = -1; c <= 1; c++) {
            const win = new THREE.Mesh(
              new THREE.PlaneGeometry(0.78, 0.56),
              this.materials.mat_distant_window_glow
            );
            win.position.set(c * (rs.w * 0.27), wy, rs.d * 0.5 + 0.03);
            rg.add(win);

            // Wooden window muntin crossbars
            const bar = new THREE.Mesh(
              new THREE.PlaneGeometry(0.80, 0.045),
              this.materials.mat_dark_keyaki_wood
            );
            bar.position.set(c * (rs.w * 0.27), wy, rs.d * 0.5 + 0.04);
            rg.add(bar);
          }
        }

        this.scene.add(rg);
      }

      // 2 Layered Winter Alpine Mountain Ridges with Snow Crests (z = -35m & z = -47m)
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
        const mMesh = new THREE.Mesh(mGeo, matBody);
        g.add(mMesh);

        // Snow-capped upper ridge crest band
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

      // Winter Full Moon & Moon Halo framed in the night sky above the mountain saddle
      const moonPos = new THREE.Vector3(-4.4, 6.45, -49.0);
      const moonDisc = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), this.materials.mat_moon_disc);
      moonDisc.position.copy(moonPos);
      this.scene.add(moonDisc);

      const moonHalo = new THREE.Sprite(this.materials.mat_lantern_halo_sprite);
      moonHalo.position.set(moonPos.x, moonPos.y, moonPos.z + 0.2);
      moonHalo.scale.set(7.5, 7.5, 1);
      this.scene.add(moonHalo);
    }

    _buildStageAndLotteryMachine() {
      // Expanded Stage Deck (9.2m x 1.15m x 2.85m at (0.15, 0.575, -2.20))
      const stageDeck = new THREE.Mesh(
        createBeveledRectGeo(9.2, 1.15, 2.85, 0.10, 0.035, 4),
        this.materials.mat_hinoki_wood
      );
      stageDeck.position.set(0.15, 0.575, -2.20);
      stageDeck.castShadow = true;
      stageDeck.receiveShadow = true;
      this.scene.add(stageDeck);
      this._addContactAO(this.scene, 0.15, 0.0, -2.20, 9.8, 3.4, true);

      // Dark Keyaki Upper Kamachi Sill (上框) framing the top front & sides of the stage
      const kamachiFront = new THREE.Mesh(
        createBeveledRectGeo(9.32, 0.11, 0.22, 0.03, 0.015, 2),
        this.materials.mat_dark_keyaki_wood
      );
      kamachiFront.position.set(0.15, 1.13, -0.78);
      kamachiFront.castShadow = true;
      this.scene.add(kamachiFront);

      // 3D Wavy Pleated Kohaku-Maku Curtain wrapping front & sides of stage (PlaneGeometry vertex-displaced drape!)
      const makuFrontGeo = new THREE.PlaneGeometry(9.24, 1.02, 96, 6);
      const mfPos = makuFrontGeo.attributes.position;
      for (let i = 0; i < mfPos.count; i++) {
        const vx = mfPos.getX(i);
        const vy = mfPos.getY(i);
        const u = (vx + 4.62) / 9.24;
        const drapeFactor = 0.35 + 0.65 * ((0.51 - vy) / 1.02); // tighter pleats at top cord, deeper billows lower down
        mfPos.setZ(i, Math.sin(u * Math.PI * 32.0) * 0.038 * drapeFactor);
      }
      makuFrontGeo.computeVertexNormals();
      const makuFront = new THREE.Mesh(makuFrontGeo, this.materials.mat_kohaku_maku);
      makuFront.position.set(0.15, 0.55, -0.74);
      makuFront.castShadow = true;
      makuFront.receiveShadow = true;
      this.scene.add(makuFront);

      for (let side = -1; side <= 1; side += 2) {
        const makuSideGeo = new THREE.PlaneGeometry(2.82, 1.02, 32, 4);
        const msPos = makuSideGeo.attributes.position;
        for (let i = 0; i < msPos.count; i++) {
          const u = (msPos.getX(i) + 1.41) / 2.82;
          msPos.setZ(i, Math.sin(u * Math.PI * 12.0) * 0.032);
        }
        makuSideGeo.computeVertexNormals();
        const makuSide = new THREE.Mesh(makuSideGeo, this.materials.mat_kohaku_maku);
        makuSide.rotation.y = side * Math.PI * 0.5;
        makuSide.position.set(0.15 + side * 4.63, 0.55, -2.20);
        this.scene.add(makuSide);
      }

      // Golden Braided Cord & 7 Festive Hanging Tassels (房飾り) along stage front
      const cordMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.026, 0.026, 9.26, 16),
        this.materials.mat_brushed_brass
      );
      cordMesh.rotation.z = Math.PI * 0.5;
      cordMesh.position.set(0.15, 1.04, -0.71);
      this.scene.add(cordMesh);

      for (let t = 0; t < 7; t++) {
        const tx = 0.15 + (t - 3) * 1.38;
        const knot = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), this.materials.mat_brushed_brass);
        knot.position.set(tx, 1.01, -0.69);
        this.scene.add(knot);
        const tasselSkirt = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.22, 12), this.materials.mat_brushed_brass);
        tasselSkirt.position.set(tx, 0.88, -0.69);
        this.scene.add(tasselSkirt);
      }

      // Central Two-Step Wooden Stage Mounting Steps (幅 1.5m) + Rounded-Rect Contact AO
      const stepLower = new THREE.Mesh(
        createBeveledRectGeo(1.52, 0.34, 0.48, 0.04, 0.015, 2),
        this.materials.mat_dark_keyaki_wood
      );
      stepLower.position.set(0.15, 0.17, -0.50);
      stepLower.castShadow = true;
      stepLower.receiveShadow = true;
      this.scene.add(stepLower);

      const stepUpper = new THREE.Mesh(
        createBeveledRectGeo(1.50, 0.68, 0.26, 0.04, 0.015, 2),
        this.materials.mat_dark_keyaki_wood
      );
      stepUpper.position.set(0.15, 0.34, -0.64);
      stepUpper.castShadow = true;
      stepUpper.receiveShadow = true;
      this.scene.add(stepUpper);
      this._addContactAO(this.scene, 0.15, 0.0, -0.52, 1.78, 0.72, true);

      // Crimson & Gold Brocade Stage Carpet
      const stageCloth = new THREE.Mesh(
        createBeveledRectGeo(8.5, 0.08, 2.48, 0.06, 0.02, 3),
        this.materials.mat_banquet_brocade
      );
      stageCloth.position.set(0.15, 1.15, -2.22);
      stageCloth.receiveShadow = true;
      this.scene.add(stageCloth);

      // 4 Brass Hooded Stage Footlights illuminating the Lottery Machine & Grand Prize Mountain from below
      const footlightXs = [-2.55, -0.95, 1.35, 2.95];
      const footLampMat = this.materials.mat_magnetic_aura.clone();
      footLampMat.opacity = 0.95;
      for (let i = 0; i < footlightXs.length; i++) {
        const fg = new THREE.Group();
        fg.position.set(footlightXs[i], 1.18, -0.84);
        const hood = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.13, 0.18, 16, 1, false, 0, Math.PI),
          this.materials.mat_brushed_brass
        );
        hood.rotation.z = Math.PI * 0.5;
        hood.rotation.y = Math.PI;
        fg.add(hood);
        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), footLampMat);
        lens.position.set(0, 0.03, -0.02);
        fg.add(lens);
        this.scene.add(fg);
      }

      // Pair of 4-Panel Folding Gold Screens (4曲1双の金屏風) & Shochikubai Planters flanking rear of stage
      this.scene.add(this._buildKinByobuFoldingScreen(-3.88, 1.18, -2.86, 0.34));
      this.scene.add(this._buildKinByobuFoldingScreen(4.12, 1.18, -2.86, -0.34));
      this.scene.add(this._buildShochikubaiPlanter(-4.15, 1.18, -1.52));
      this.scene.add(this._buildShochikubaiPlanter(4.32, 1.18, -1.52));

      // ========================================================================
      // HERO 1: Expanded Clear-Front Rotary Lottery Machine (domeWorldRadius = 1.48m)
      // ========================================================================
      this.lotteryGroup = new THREE.Group();
      this.lotteryGroup.position.copy(this.domeCenter);
      this.scene.add(this.lotteryGroup);

      // Strictly monotonic-Y turned Keyaki cradle base grounded cleanly on stage top (y = 1.16 -> local -1.76)
      const basePts = [
        new THREE.Vector2(0.0, -1.76),
        new THREE.Vector2(1.18, -1.76),
        new THREE.Vector2(1.12, -1.62),
        new THREE.Vector2(0.92, -1.50),
        new THREE.Vector2(0.84, -1.36),
        new THREE.Vector2(0.0, -1.35)
      ];
      const cradleBase = new THREE.Mesh(new THREE.LatheGeometry(basePts, 36), this.materials.mat_dark_keyaki_wood);
      cradleBase.castShadow = true;
      cradleBase.receiveShadow = true;
      this.lotteryGroup.add(cradleBase);
      this._addContactAO(this.scene, this.domeCenter.x, 1.185, this.domeCenter.z, 2.75, 2.45, false);

      // Side Keyaki & Brass Trunnion Pillars holding the 1.48m dome
      for (let side = -1; side <= 1; side += 2) {
        const post = new THREE.Mesh(
          createBeveledRectGeo(0.20, 1.78, 0.24, 0.04, 0.015, 2),
          this.materials.mat_dark_keyaki_wood
        );
        post.position.set(side * 1.62, -0.84, 0);
        post.castShadow = true;
        this.lotteryGroup.add(post);

        const hub = new THREE.Mesh(
          new THREE.CylinderGeometry(0.17, 0.17, 0.22, 24),
          this.materials.mat_brushed_brass
        );
        hub.rotation.z = Math.PI * 0.5;
        hub.position.set(side * 1.56, 0, 0);
        this.lotteryGroup.add(hub);
      }

      // Stationary top Brass Finial Crown (宝珠飾り, strictly monotonic Y LatheGeometry)
      const finialPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.22, 0.01),
        new THREE.Vector2(0.16, 0.08),
        new THREE.Vector2(0.09, 0.14),
        new THREE.Vector2(0.15, 0.24),
        new THREE.Vector2(0.06, 0.34),
        new THREE.Vector2(0.0, 0.40)
      ];
      const topFinial = new THREE.Mesh(new THREE.LatheGeometry(finialPts, 24), this.materials.mat_brushed_brass);
      topFinial.position.set(0, this.domeWorldRadius + 0.02, -0.04);
      this.lotteryGroup.add(topFinial);

      // Rear-Only & Equatorial Rotary Brass Cage + 8 Stirring Paddles (NEVER crosses front z > 0 of balls!)
      this.innerDrumWheel = new THREE.Group();
      const brassEquator = new THREE.Mesh(
        new THREE.TorusGeometry(this.domeWorldRadius * 1.01, 0.048, 20, 64),
        this.materials.mat_brushed_brass
      );
      brassEquator.position.z = -0.05;
      this.innerDrumWheel.add(brassEquator);

      const rearHubRing = new THREE.Mesh(
        new THREE.TorusGeometry(this.domeWorldRadius * 0.54, 0.036, 14, 32),
        this.materials.mat_brushed_brass
      );
      rearHubRing.position.z = -this.domeWorldRadius * 0.80;
      this.innerDrumWheel.add(rearHubRing);

      const paddleGeo = createBeveledRectGeo(0.06, 0.15, 0.44, 0.015, 0.008, 2);
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        const px = Math.cos(ang) * (this.domeWorldRadius * 0.94);
        const py = Math.sin(ang) * (this.domeWorldRadius * 0.94);

        // Stirring paddle rib recessed into rear hemisphere so front is 100% clear
        const paddle = new THREE.Mesh(paddleGeo, this.materials.mat_brushed_brass);
        paddle.position.set(px, py, -0.26);
        paddle.rotation.z = ang + Math.PI * 0.5;
        this.innerDrumWheel.add(paddle);

        // Rear hemisphere brass rib spoke connecting equator to rear hub (z < 0 only!)
        const pStart = new THREE.Vector3(px, py, -0.08);
        const pMid = new THREE.Vector3(px * 0.82, py * 0.82, -this.domeWorldRadius * 0.56);
        const pEnd = new THREE.Vector3(
          Math.cos(ang) * this.domeWorldRadius * 0.54,
          Math.sin(ang) * this.domeWorldRadius * 0.54,
          -this.domeWorldRadius * 0.80
        );
        const ribCurve = new THREE.CatmullRomCurve3([pStart, pMid, pEnd]);
        const ribMesh = new THREE.Mesh(
          new THREE.TubeGeometry(ribCurve, 10, 0.024, 8, false),
          this.materials.mat_brushed_brass
        );
        this.innerDrumWheel.add(ribMesh);
      }
      this.lotteryGroup.add(this.innerDrumWheel);

      // High-Segment Fresnel Glass Dome Shell (transparent center alpha 0.04 -> crystal clear motifs!)
      this.glassDomeMesh = new THREE.Mesh(
        new THREE.SphereGeometry(this.domeWorldRadius, 56, 40),
        this.materials.mat_glass_dome
      );
      this.glassDomeMesh.rotation.y = -Math.PI * 0.5;
      this.glassDomeMesh.renderOrder = 4;
      this.lotteryGroup.add(this.glassDomeMesh);

      // Golden Exit Pocket at bottom-front of dome (matches EXIT_POCKET (0, -0.92))
      this.exitPocketLocalPos = new THREE.Vector3(0, -0.92 * this.domeWorldRadius, 0.56);
      const pocketRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.34, 0.062, 18, 36),
        this.materials.mat_brushed_brass
      );
      pocketRim.position.copy(this.exitPocketLocalPos);
      pocketRim.rotation.x = Math.PI * 0.24;
      this.lotteryGroup.add(pocketRim);

      // Glowing Exit Guide Halo
      this.exitGuideHalo = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.04, 14, 36),
        this.materials.mat_magnetic_aura.clone()
      );
      this.materials.mat_exit_guide_halo = this.exitGuideHalo.material;
      this.exitGuideHalo.position.copy(this.exitPocketLocalPos);
      this.exitGuideHalo.rotation.x = Math.PI * 0.24;
      this.exitGuideHalo.visible = false;
      this.lotteryGroup.add(this.exitGuideHalo);

      // Open Twin-Rail Brass Trough Chute (オープンU字樋シュート) so rolling balls stay 100% visible!
      const cStart = new THREE.Vector3(
        this.domeCenter.x,
        this.domeCenter.y - 0.92 * this.domeWorldRadius - 0.06,
        this.domeCenter.z + 0.58
      );
      const cMid = new THREE.Vector3(
        (this.domeCenter.x + this.trayWorldPos.x) * 0.5 - 0.05,
        1.42,
        this.domeCenter.z + 0.86
      );
      const cEnd = new THREE.Vector3(
        this.trayWorldPos.x - 0.30,
        this.trayWorldPos.y - 0.02,
        this.trayWorldPos.z + 0.02
      );
      this.chuteCurve = new THREE.CatmullRomCurve3([cStart, cMid, cEnd]);

      for (let rSide = -1; rSide <= 1; rSide += 2) {
        const offZ = rSide * 0.095;
        const railCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(cStart.x, cStart.y - 0.04, cStart.z + offZ),
          new THREE.Vector3(cMid.x, cMid.y - 0.04, cMid.z + offZ),
          new THREE.Vector3(cEnd.x, cEnd.y - 0.04, cEnd.z + offZ)
        ]);
        const railMesh = new THREE.Mesh(
          new THREE.TubeGeometry(railCurve, 32, 0.028, 12, false),
          this.materials.mat_brushed_brass
        );
        railMesh.castShadow = true;
        this.scene.add(railMesh);
      }
      // Bottom keel guide wire & U-brackets under the twin rails
      const keelCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(cStart.x, cStart.y - 0.11, cStart.z),
        new THREE.Vector3(cMid.x, cMid.y - 0.11, cMid.z),
        new THREE.Vector3(cEnd.x, cEnd.y - 0.11, cEnd.z)
      ]);
      const keelMesh = new THREE.Mesh(
        new THREE.TubeGeometry(keelCurve, 28, 0.020, 10, false),
        this.materials.mat_brushed_brass
      );
      this.scene.add(keelMesh);

      for (let b = 1; b <= 3; b++) {
        const bp = this.chuteCurve.getPoint(b * 0.25);
        const bracket = new THREE.Mesh(
          new THREE.TorusGeometry(0.105, 0.018, 10, 18, Math.PI),
          this.materials.mat_dark_keyaki_wood
        );
        bracket.position.set(bp.x, bp.y - 0.03, bp.z);
        bracket.rotation.z = Math.PI;
        bracket.rotation.y = Math.PI * 0.42;
        this.scene.add(bracket);
      }

      // Strictly Monotonic-Y Turned Catch Tray Dish + Brocade Inner Pad
      const trayPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.46, 0.0),
        new THREE.Vector2(0.52, 0.10),
        new THREE.Vector2(0.54, 0.17),
        new THREE.Vector2(0.0, 0.175)
      ];
      const trayDish = new THREE.Mesh(new THREE.LatheGeometry(trayPts, 32), this.materials.mat_dark_keyaki_wood);
      trayDish.position.set(this.trayWorldPos.x, 1.18, this.trayWorldPos.z);
      trayDish.castShadow = true;
      trayDish.receiveShadow = true;
      this.scene.add(trayDish);
      this._addContactAO(this.scene, this.trayWorldPos.x, 1.185, this.trayWorldPos.z, 1.18, 1.18, false);

      const trayBrassLip = new THREE.Mesh(
        new THREE.TorusGeometry(0.52, 0.024, 12, 36),
        this.materials.mat_brushed_brass
      );
      trayBrassLip.rotation.x = Math.PI * 0.5;
      trayBrassLip.position.set(this.trayWorldPos.x, 1.35, this.trayWorldPos.z);
      this.scene.add(trayBrassLip);

      const trayFelt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.44, 0.44, 0.025, 28),
        this.materials.mat_banquet_brocade
      );
      trayFelt.position.set(this.trayWorldPos.x, 1.355, this.trayWorldPos.z);
      this.scene.add(trayFelt);

      // Wide Non-Occluding 3D U-Shaped Horseshoe Magnet (±0.30m inner arch, ZERO N/S letters, poles grip upper-sides!)
      this.magnetGroup = new THREE.Group();
      const uCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.30, 0.08, 0),
        new THREE.Vector3(-0.31, 0.28, 0),
        new THREE.Vector3(-0.20, 0.46, 0),
        new THREE.Vector3(0.0, 0.52, 0),
        new THREE.Vector3(0.20, 0.46, 0),
        new THREE.Vector3(0.31, 0.28, 0),
        new THREE.Vector3(0.30, 0.08, 0)
      ]);
      const magnetArch = new THREE.Mesh(
        new THREE.TubeGeometry(uCurve, 36, 0.082, 20, false),
        this.materials.mat_magnet_red_metal
      );
      magnetArch.castShadow = true;
      this.magnetGroup.add(magnetArch);

      // Stepped Steel Pole Shoes + Brass Collar Rings cradling upper-left & upper-right (+/-0.30, 0.04, 0)
      const poleGeo = createBeveledRectGeo(0.155, 0.14, 0.16, 0.03, 0.015, 3);
      const collarGeo = new THREE.TorusGeometry(0.086, 0.020, 12, 24);
      for (let s = -1; s <= 1; s += 2) {
        const pole = new THREE.Mesh(poleGeo, this.materials.mat_brushed_steel);
        pole.position.set(s * 0.30, 0.03, 0);
        pole.rotation.z = s * 0.18;
        this.magnetGroup.add(pole);

        const collar = new THREE.Mesh(collarGeo, this.materials.mat_brushed_brass);
        collar.rotation.x = Math.PI * 0.5;
        collar.position.set(s * 0.30, 0.10, 0);
        this.magnetGroup.add(collar);
      }

      // Magnetic aura ring placed BEHIND the captured ball (local z = -0.16) so front motif stays 100% clean
      this.magnetHalo = new THREE.Mesh(
        new THREE.RingGeometry(0.28, 0.42, 36),
        this.materials.mat_magnetic_aura
      );
      this.magnetHalo.position.set(0, -0.02, -0.16);
      this.magnetGroup.add(this.magnetHalo);

      this.magnetGroup.position.set(-0.45, 0.45, this.domeWorldRadius + 0.16);
      this.magnetGroup.renderOrder = 6;
      this.lotteryGroup.add(this.magnetGroup);
    }

    _buildGrandPrizePedestal() {
      this.pedestalGroup = new THREE.Group();
      this.pedestalGroup.position.copy(this.pedestalWorldPos);
      this.scene.add(this.pedestalGroup);
      this._addContactAO(this.scene, this.pedestalWorldPos.x, 1.185, this.pedestalWorldPos.z, 2.85, 2.55, false);

      // 1. Lower Fixed Brocade & Brass Dais (radius 1.26m, height 0.26m, monotonic Y LatheGeometry 48 segs)
      const lowerDaisPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(1.26, 0.0),
        new THREE.Vector2(1.24, 0.14),
        new THREE.Vector2(1.16, 0.24),
        new THREE.Vector2(0.0, 0.26)
      ];
      const lowerDais = new THREE.Mesh(new THREE.LatheGeometry(lowerDaisPts, 48), this.materials.mat_banquet_brocade);
      lowerDais.castShadow = true;
      lowerDais.receiveShadow = true;
      this.pedestalGroup.add(lowerDais);

      const lowerBrassRim = new THREE.Mesh(
        new THREE.TorusGeometry(1.20, 0.032, 14, 48),
        this.materials.mat_brushed_brass
      );
      lowerBrassRim.rotation.x = Math.PI * 0.5;
      lowerBrassRim.position.y = 0.25;
      this.pedestalGroup.add(lowerBrassRim);

      // Container for dynamic 3..6 Filament-Core Expectation Glass Bulbs along front arc
      this.bulbsContainer = new THREE.Group();
      this.pedestalGroup.add(this.bulbsContainer);

      // 2. Upper Rotating Black-Crimson Urushi Turntable Platter (radius 0.98m, height 0.22m)
      this.prizeTurntablePlatter = new THREE.Group();
      this.prizeTurntablePlatter.position.set(0, 0.26, 0);
      this.pedestalGroup.add(this.prizeTurntablePlatter);

      const platterPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.98, 0.0),
        new THREE.Vector2(0.99, 0.12),
        new THREE.Vector2(0.94, 0.21),
        new THREE.Vector2(0.0, 0.22)
      ];
      const platterDisk = new THREE.Mesh(new THREE.LatheGeometry(platterPts, 48), this.materials.mat_urushi_lacquer);
      platterDisk.castShadow = true;
      platterDisk.receiveShadow = true;
      this.prizeTurntablePlatter.add(platterDisk);

      const platterGoldRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.96, 0.026, 14, 48),
        this.materials.mat_brushed_brass
      );
      platterGoldRim.rotation.x = Math.PI * 0.5;
      platterGoldRim.position.y = 0.21;
      this.prizeTurntablePlatter.add(platterGoldRim);

      // ========================================================================
      // HERO 2: Central Urushi Tamatebako + 8 Surrounding Permanent Luxury Prizes
      // ========================================================================
      this.grandPrizeBoxGroup = new THREE.Group();
      this.grandPrizeBoxGroup.position.set(0, 0.52, -0.02);
      this.prizeTurntablePlatter.add(this.grandPrizeBoxGroup);

      // Central Urushi & Gold Hardware Tamatebako (0.86m x 0.54m x 0.68m, mat_urushi_lacquer)
      const boxW = 0.86, boxH = 0.54, boxD = 0.68;
      const boxBody = new THREE.Mesh(
        createBeveledRectGeo(boxW, boxH, boxD, 0.05, 0.025, 4),
        this.materials.mat_urushi_lacquer
      );
      boxBody.castShadow = true;
      boxBody.receiveShadow = true;
      this.grandPrizeBoxGroup.add(boxBody);

      // 8 Sculpted 3D Brass Corner Fittings (四隅8箇所の真鍮隅金具)
      const cornerGeo = createBeveledRectGeo(0.11, 0.11, 0.11, 0.02, 0.01, 2);
      for (let cx = -1; cx <= 1; cx += 2) {
        for (let cy = -1; cy <= 1; cy += 2) {
          for (let cz = -1; cz <= 1; cz += 2) {
            const cf = new THREE.Mesh(cornerGeo, this.materials.mat_brushed_brass);
            cf.position.set(cx * (boxW * 0.5 - 0.03), cy * (boxH * 0.5 - 0.03), cz * (boxD * 0.5 - 0.03));
            this.grandPrizeBoxGroup.add(cf);
          }
        }
      }

      // Crisp White Washi Noshi Paper Belly Band (白い熨斗紙バンド, ZERO text!)
      const noshiBand = new THREE.Mesh(
        createBeveledRectGeo(0.28, boxH + 0.02, boxD + 0.03, 0.02, 0.01, 2),
        this.materials.mat_washi_shoji
      );
      this.grandPrizeBoxGroup.add(noshiBand);

      // 5-Strand Red-White-Gold Mizuhiki Cords & Awaji Knot (立体水引あわじ結び TubeGeometry)
      for (let s = -2; s <= 2; s++) {
        const cordMat = (s === 0)
          ? this.materials.mat_gold_trophy
          : (s < 0 ? this.materials.mat_prize_crimson : this.materials.mat_tabi_white);
        const strand = new THREE.Mesh(
          createBeveledRectGeo(boxW + 0.035, 0.016, boxD + 0.04, 0.01, 0.004, 1),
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
          side < 0 ? this.materials.mat_prize_crimson : this.materials.mat_gold_trophy
        );
        this.grandPrizeBoxGroup.add(awajiLoop);
      }

      // Glowing Golden Treasure Inside the Slightly Ajar Tamatebako!
      const innerGlowMat = this.materials.mat_magnetic_aura.clone();
      innerGlowMat.color.setHex(0xffe066);
      innerGlowMat.emissive.setHex(0xffb81c);
      innerGlowMat.emissiveIntensity = 1.45;
      innerGlowMat.opacity = 0.92;
      const treasureGlow = new THREE.Mesh(
        createBeveledRectGeo(boxW * 0.84, 0.10, boxD * 0.82, 0.04, 0.02, 2),
        innerGlowMat
      );
      treasureGlow.position.y = boxH * 0.5 - 0.02;
      this.grandPrizeBoxGroup.add(treasureGlow);

      for (let g = 0; g < 6; g++) {
        const ingot = new THREE.Mesh(
          new THREE.SphereGeometry(0.085, 14, 12),
          g % 3 === 0 ? this.materials.mat_prize_crimson : this.materials.mat_gold_trophy
        );
        ingot.scale.set(1.2, 0.6, 0.9);
        ingot.position.set((g - 2.5) * 0.11, boxH * 0.5 + 0.03, (g % 2 === 0 ? 0.12 : -0.06));
        this.grandPrizeBoxGroup.add(ingot);
      }

      // Articulated Hinged Lid + Sculpted 4-Loop + 2-Tail Cloth Ribbon Bow (ZERO raw knot primitive!)
      this.grandPrizeLidPivot = new THREE.Group();
      this.grandPrizeLidPivot.position.set(0, boxH * 0.5, -boxD * 0.5);
      this.grandPrizeBoxGroup.add(this.grandPrizeLidPivot);

      const lidMesh = new THREE.Mesh(
        createBeveledRectGeo(boxW + 0.06, 0.14, boxD + 0.06, 0.05, 0.02, 3),
        this.materials.mat_urushi_lacquer
      );
      lidMesh.position.set(0, 0.06, boxD * 0.5);
      lidMesh.castShadow = true;
      this.grandPrizeLidPivot.add(lidMesh);

      const lidTrim = new THREE.Mesh(
        createBeveledRectGeo(boxW + 0.08, 0.035, boxD + 0.08, 0.04, 0.01, 2),
        this.materials.mat_brushed_brass
      );
      lidTrim.position.set(0, 0.01, boxD * 0.5);
      this.grandPrizeLidPivot.add(lidTrim);

      const heroBow = createClothRibbonBowGroup(1.28, this.materials.mat_gold_trophy, this.materials.mat_prize_crimson);
      heroBow.position.set(0, 0.14, boxD * 0.5);
      this.grandPrizeLidPivot.add(heroBow);

      // Articulated Front Brass Latch
      this.brassLatchPivot = new THREE.Group();
      this.brassLatchPivot.position.set(0, boxH * 0.5, boxD * 0.5 + 0.035);
      this.grandPrizeBoxGroup.add(this.brassLatchPivot);

      const latchPlate = new THREE.Mesh(
        createBeveledRectGeo(0.20, 0.24, 0.045, 0.03, 0.012, 2),
        this.materials.mat_brushed_brass
      );
      latchPlate.position.set(0, -0.10, 0);
      this.brassLatchPivot.add(latchPlate);

      // Heavy Steel Clamp & Chain Bars (only snap shut visibly on STATE_FAIL_EARLY premature crown foul!)
      this.failLockClampGroup = new THREE.Group();
      for (let side = -1; side <= 1; side += 2) {
        const clampBand = new THREE.Mesh(
          createBeveledRectGeo(0.11, boxH + 0.26, boxD + 0.18, 0.03, 0.015, 2),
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
        createBeveledRectGeo(0.18, 0.20, 0.09, 0.03, 0.015, 2),
        this.materials.mat_brushed_steel
      );
      padlockBody.position.set(0, -0.02, boxD * 0.5 + 0.11);
      this.failLockClampGroup.add(padlockBody);

      this.failLockClampGroup.visible = false;
      this.grandPrizeBoxGroup.add(this.failLockClampGroup);

      // ========================================================================
      // Permanent Triangular Mountain of 8 Luxury Prizes in Front, Sides & Top!
      // ========================================================================
      this.permanentPrizeTowerGroup = new THREE.Group();
      this.permanentPrizeTowerGroup.position.set(0, 0.22, 0);
      this.prizeTurntablePlatter.add(this.permanentPrizeTowerGroup);

      // 1) Front-Left: 3-Tier Strawberry Decoration Cake (-0.56, 0.01, 0.42)
      const heroCake = this._createSculptedPrizeMesh('CAKE_TOWER');
      heroCake.position.set(-0.56, 0.01, 0.42);
      heroCake.scale.setScalar(1.08);
      this.permanentPrizeTowerGroup.add(heroCake);
      this._addContactAO(this.permanentPrizeTowerGroup, -0.56, 0.002, 0.42, 0.62, 0.62, false);

      // 2) Upper-Right Flank: Golden Maneki-Neko Trophy on Lacquer Riser (0.50, 0.28, 0.22)
      const manekiRiser = new THREE.Mesh(
        createBeveledRectGeo(0.40, 0.28, 0.38, 0.04, 0.015, 2),
        this.materials.mat_urushi_lacquer
      );
      manekiRiser.position.set(0.52, 0.14, 0.18);
      manekiRiser.castShadow = true;
      this.permanentPrizeTowerGroup.add(manekiRiser);

      const heroManeki = this._createSculptedPrizeMesh('GOLD_MANEKI');
      heroManeki.position.set(0.52, 0.28, 0.20);
      heroManeki.rotation.y = -0.25;
      heroManeki.scale.setScalar(1.12);
      this.permanentPrizeTowerGroup.add(heroManeki);

      // 3) Front-Right: Paulownia Crate Crown Muskmelon & Fruit Basket (0.56, 0.01, 0.46)
      const heroFruit = this._createSculptedPrizeMesh('FRUIT_BASKET');
      heroFruit.position.set(0.56, 0.01, 0.48);
      heroFruit.rotation.y = -0.18;
      heroFruit.scale.setScalar(1.10);
      this.permanentPrizeTowerGroup.add(heroFruit);
      this._addContactAO(this.permanentPrizeTowerGroup, 0.56, 0.002, 0.48, 0.64, 0.60, true);

      // 4) Mid-Left: Festive Mini Komodaru Sake Barrel (-0.66, 0.01, -0.06)
      const heroKomodaru = this._createKomodaruPrizeMesh();
      heroKomodaru.position.set(-0.66, 0.01, -0.06);
      heroKomodaru.rotation.y = 0.24;
      this.permanentPrizeTowerGroup.add(heroKomodaru);
      this._addContactAO(this.permanentPrizeTowerGroup, -0.66, 0.002, -0.06, 0.56, 0.56, false);

      // 5..8) 4 Stacked Gold-Leaf & Kohaku Gift Boxes / Treasure Chest building the triangular silhouette
      const boxPlacements = [
        { arch: 'GIFT_BOX_GOLD', x: -0.28, y: 0.01, z: 0.62, ry: 0.32, sc: 0.88 },
        { arch: 'TREASURE_CHEST', x: 0.14, y: 0.01, z: 0.64, ry: -0.26, sc: 0.86 },
        { arch: 'GIFT_BOX_RED', x: 0.70, y: 0.01, z: -0.12, ry: 0.44, sc: 0.92 },
        { arch: 'CROWN_TROPHY', x: -0.48, y: 0.40, z: -0.10, ry: 0.15, sc: 0.95 }
      ];
      for (let i = 0; i < boxPlacements.length; i++) {
        const bp = boxPlacements[i];
        const pm = this._createSculptedPrizeMesh(bp.arch);
        pm.position.set(bp.x, bp.y, bp.z);
        pm.rotation.y = bp.ry;
        pm.scale.setScalar(bp.sc);
        this.permanentPrizeTowerGroup.add(pm);
      }

      // Dynamic Stage Bonus Prizes Group (placed visibly around the front/flanks & upper tiers, NOT hidden behind!)
      this.stageBonusPrizesGroup = new THREE.Group();
      this.stageBonusPrizesGroup.position.set(0, 0.22, 0);
      this.prizeTurntablePlatter.add(this.stageBonusPrizesGroup);
    }

    _createKomodaruPrizeMesh() {
      const g = new THREE.Group();
      const barrelPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.18, 0.0),
        new THREE.Vector2(0.24, 0.12),
        new THREE.Vector2(0.25, 0.22),
        new THREE.Vector2(0.20, 0.35),
        new THREE.Vector2(0.0, 0.435)
      ];
      const barrel = new THREE.Mesh(new THREE.LatheGeometry(barrelPts, 28), this.materials.mat_komodaru_straw);
      barrel.castShadow = true;
      barrel.receiveShadow = true;
      g.add(barrel);

      // Hinoki top lid (鏡板) & wooden masu cup on top
      const topLid = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.024, 24), this.materials.mat_hinoki_wood);
      topLid.position.y = 0.355;
      g.add(topLid);

      const masu = new THREE.Mesh(
        createBeveledRectGeo(0.10, 0.07, 0.10, 0.012, 0.006, 2),
        this.materials.mat_hinoki_wood
      );
      masu.position.set(0.04, 0.40, 0.03);
      masu.rotation.y = 0.4;
      g.add(masu);
      return g;
    }

    _buildForegroundPlayerZone() {
      // ========================================================================
      // LAYER 1: Foreground VIP Player Table, Tea Set, VIP Rope Stanchions & Parallax Frame
      // ========================================================================
      const tx = this.playerCardOrigin.x;
      const tz = this.playerCardOrigin.z + 0.22;

      const fgTable = new THREE.Mesh(
        createBeveledRectGeo(2.85, 0.18, 1.45, 0.09, 0.035, 3),
        this.materials.mat_hinoki_wood
      );
      fgTable.position.set(tx, 0.54, tz);
      fgTable.receiveShadow = true;
      fgTable.castShadow = true;
      this.scene.add(fgTable);
      this._addContactAO(this.scene, tx, 0.0, tz - 0.04, 3.15, 1.85, true);

      // Dark Keyaki Table Legs
      for (let lx = -1; lx <= 1; lx += 2) {
        for (let lz = -1; lz <= 1; lz += 2) {
          const leg = new THREE.Mesh(
            createBeveledRectGeo(0.14, 0.48, 0.14, 0.03, 0.01, 2),
            this.materials.mat_dark_keyaki_wood
          );
          leg.position.set(tx + lx * 1.18, 0.24, tz + lz * 0.52);
          leg.castShadow = true;
          this.scene.add(leg);
        }
      }

      // Gold-Brocade Table Runner
      const runner = new THREE.Mesh(
        createBeveledRectGeo(1.95, 0.03, 1.48, 0.04, 0.01, 2),
        this.materials.mat_banquet_brocade
      );
      runner.position.set(tx - 0.12, 0.635, tz);
      runner.receiveShadow = true;
      this.scene.add(runner);

      // Wooden Tea Tray on right edge of player's VIP table with Yunomi Teacup (green tea inside) & 2 Mikans
      const trayX = tx + 1.04;
      const trayZ = tz - 0.16;
      const teaTray = new THREE.Mesh(
        createBeveledRectGeo(0.56, 0.04, 0.46, 0.05, 0.015, 2),
        this.materials.mat_dark_keyaki_wood
      );
      teaTray.position.set(trayX, 0.645, trayZ);
      teaTray.castShadow = true;
      this.scene.add(teaTray);

      const fgCupPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.052, 0.0),
        new THREE.Vector2(0.072, 0.07),
        new THREE.Vector2(0.074, 0.13),
        new THREE.Vector2(0.0, 0.132)
      ];
      const fgCup = new THREE.Mesh(new THREE.LatheGeometry(fgCupPts, 20), this.materials.mat_washi_shoji);
      fgCup.position.set(trayX - 0.12, 0.665, trayZ - 0.04);
      fgCup.castShadow = true;
      this.scene.add(fgCup);

      const fgTeaDisc = new THREE.Mesh(
        new THREE.CircleGeometry(0.064, 18),
        this.materials.mat_prize_emerald
      );
      fgTeaDisc.rotation.x = -Math.PI * 0.5;
      fgTeaDisc.position.set(trayX - 0.12, 0.799, trayZ - 0.04);
      this.scene.add(fgTeaDisc);

      const mikanMat = new THREE.MeshStandardMaterial({
        color: 0xff8514,
        map: this.texLib.ceramicMicro.map,
        normalMap: this.texLib.melonNet.normalMap,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.42
      });
      // Register or use prize material cleanly? Let's keep all materials strictly registered!
      // Instead of an unregistered ad-hoc material, let's use a tinted registered material or register it — wait:
      // Let's use this.materials.mat_gold_trophy / or register mat_mikan_fruit? No, even cleaner: let's tint via vertex colors or register `mat_citrus_orange`? Wait: let's keep the exact 61 registered materials in our table by adding `this.materials.mat_citrus_orange = mikanMat;` or using `mat_stage_lantern_0`? Adding `mat_citrus_orange` to `this.materials` AND the trailing table is super clean and 100% documented!
      this.materials.mat_citrus_orange = mikanMat;

      for (let m = 0; m < 2; m++) {
        const mk = new THREE.Mesh(new THREE.SphereGeometry(0.068, 16, 12), this.materials.mat_citrus_orange);
        mk.scale.set(1.0, 0.74, 1.0);
        mk.position.set(trayX + 0.10 + m * 0.09, 0.71, trayZ + (m === 0 ? -0.06 : 0.08));
        mk.castShadow = true;
        this.scene.add(mk);

        const stem = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), this.materials.mat_prize_emerald);
        stem.position.set(mk.position.x, mk.position.y + 0.048, mk.position.z);
        this.scene.add(stem);
      }

      // Player's Oversized Brass-Framed 3-Slot 3D Picture Bingo Card
      this.playerCardVisual = this._create3SlotBingoCardVisual(0.60, 0.18, true);
      this.playerCardVisual.group.position.copy(this.playerCardOrigin);
      this.playerCardVisual.group.rotation.x = -0.44;
      this.scene.add(this.playerCardVisual.group);

      // Right Foreground Urushi-Trimmed Prize Display Dais + 4 Brass Giboshi Stanchion Posts & Gold Ropes
      const px = this.prizeMountainOrigin.x;
      const pz = this.prizeMountainOrigin.z;
      const cushionPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(1.32, 0.0),
        new THREE.Vector2(1.36, 0.16),
        new THREE.Vector2(1.24, 0.43),
        new THREE.Vector2(0.0, 0.435)
      ];
      const prizePlatform = new THREE.Mesh(
        new THREE.LatheGeometry(cushionPts, 40),
        this.materials.mat_urushi_lacquer
      );
      prizePlatform.position.set(px, 0.0, pz);
      prizePlatform.receiveShadow = true;
      prizePlatform.castShadow = true;
      this.scene.add(prizePlatform);
      this._addContactAO(this.scene, px, 0.0, pz, 3.05, 3.05, false);

      const brocadeTop = new THREE.Mesh(
        new THREE.CylinderGeometry(1.22, 1.24, 0.03, 36),
        this.materials.mat_banquet_brocade
      );
      brocadeTop.position.set(px, 0.435, pz);
      brocadeTop.receiveShadow = true;
      this.scene.add(brocadeTop);

      const platformRim = new THREE.Mesh(
        new THREE.TorusGeometry(1.28, 0.035, 14, 48),
        this.materials.mat_brushed_brass
      );
      platformRim.rotation.x = Math.PI * 0.5;
      platformRim.position.set(px, 0.425, pz);
      this.scene.add(platformRim);

      // 4 Corner Low Brass Giboshi Stanchions & Draped Gold Velvet Ropes
      const corners = [
        [px - 1.18, pz - 1.05],
        [px + 1.18, pz - 1.05],
        [px + 1.18, pz + 1.05],
        [px - 1.18, pz + 1.05]
      ];
      for (let c = 0; c < 4; c++) {
        const cx = corners[c][0];
        const cz = corners[c][1];
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.035, 0.055, 0.44, 16),
          this.materials.mat_brushed_brass
        );
        post.position.set(cx, 0.22, cz);
        post.castShadow = true;
        this.scene.add(post);

        const giboshi = new THREE.Mesh(
          new THREE.SphereGeometry(0.062, 14, 12),
          this.materials.mat_gold_trophy
        );
        giboshi.scale.set(1, 1.32, 1);
        giboshi.position.set(cx, 0.46, cz);
        this.scene.add(giboshi);

        const next = corners[(c + 1) % 4];
        const ropeCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(cx, 0.38, cz),
          new THREE.Vector3((cx + next[0]) * 0.5, 0.25, (cz + next[1]) * 0.5),
          new THREE.Vector3(next[0], 0.38, next[1])
        ]);
        const rope = new THREE.Mesh(
          new THREE.TubeGeometry(ropeCurve, 16, 0.020, 8, false),
          this.materials.mat_gold_trophy
        );
        this.scene.add(rope);
      }

      // Closest Foreground Framing Overhead Keyaki Beams & Silhouette Lanterns (x = ±4.9m, y = 4.65m, z = +5.2m)
      const fgLanternGeo = this._buildRibbedChochinGeometry();
      for (let side = -1; side <= 1; side += 2) {
        const fgBeam = new THREE.Mesh(
          createBeveledRectGeo(2.2, 0.24, 0.28, 0.04, 0.02, 2),
          this.materials.mat_dark_keyaki_wood
        );
        fgBeam.position.set(side * 5.05, 4.92, 5.2);
        this.scene.add(fgBeam);

        const fgLantern = new THREE.Group();
        fgLantern.position.set(side * 4.90, 4.46, 5.2);
        const shade = new THREE.Mesh(fgLanternGeo, this.materials.mat_chochin_lantern);
        shade.scale.setScalar(0.95);
        fgLantern.add(shade);
        this._addLanternHalo(fgLantern, 0, 0, -0.05, 1.35);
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

    _create3SlotBingoCardVisual(tileSize, frameThickness, isPlayer) {
      const group = new THREE.Group();
      const gap = tileSize * 0.14;
      const boardW = tileSize * 3 + gap * 4 + 0.14;
      const boardH = tileSize + gap * 2 + 0.14;

      const board = new THREE.Mesh(
        createBeveledRectGeo(boardW, boardH, frameThickness, 0.08, 0.025, 3),
        isPlayer ? this.materials.mat_dark_keyaki_wood : this.materials.mat_hinoki_wood
      );
      board.castShadow = true;
      board.receiveShadow = true;
      group.add(board);

      if (isPlayer) {
        const rim = new THREE.Mesh(
          createBeveledRectGeo(boardW + 0.09, boardH + 0.09, frameThickness * 0.75, 0.10, 0.02, 3),
          this.materials.mat_brushed_brass
        );
        rim.position.z = -0.02;
        group.add(rim);
      }

      const tiles = [];
      const tileGeo = createBeveledRectGeo(tileSize, tileSize, 0.06, 0.05, 0.015, 3);
      const lampGeo = new THREE.SphereGeometry(tileSize * 0.115, 16, 12);

      for (let s = 0; s < 3; s++) {
        const slotPivot = new THREE.Group();
        const sx = (s - 1) * (tileSize + gap);
        slotPivot.position.set(sx, 0, frameThickness * 0.5 + 0.025);
        group.add(slotPivot);

        const tileMesh = new THREE.Mesh(tileGeo, this.tileUnlitMaterials.mikan);
        tileMesh.castShadow = true;
        slotPivot.add(tileMesh);

        const lampMat = this.materials.mat_expectation_bulb.clone();
        lampMat.opacity = 0.96;
        const lampMesh = new THREE.Mesh(lampGeo, lampMat);
        lampMesh.position.set(0, tileSize * 0.56, 0.02);
        slotPivot.add(lampMesh);

        tiles.push({
          pivot: slotPivot,
          mesh: tileMesh,
          lampMesh: lampMesh,
          lampMat: lampMat
        });
      }

      return { group: group, board: board, tiles: tiles, baseScale: 1.0 };
    }

    // ==========================================================================
    // HERO 3: Individualized Banquet Guests (personId 0..23: 4 builds, 4 skins, 4 hairs,
    // 6 3D hairstyles, patterned kimono + contrasting haori + white tabi + brows/catchlights/fans!)
    // ==========================================================================
    _createChibiGuestVisual(groupIdx, memberIdx) {
      const personId = groupIdx * 4 + memberIdx;
      const root = new THREE.Group();

      // Base scale 1.18x + 4 distinct body silhouettes (standard, broad buchou, tall senpai, petite kohai)
      const buildTypes = [
        [1.00, 1.00, 1.00],
        [1.18, 0.94, 1.16],
        [0.90, 1.09, 0.90],
        [0.94, 0.91, 0.94]
      ];
      const bScale = buildTypes[(groupIdx + memberIdx) % 4];
      root.scale.set(bScale[0] * 1.18, bScale[1] * 1.18, bScale[2] * 1.18);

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
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.235, 0.0),
        new THREE.Vector2(0.25, 0.18),
        new THREE.Vector2(0.205, 0.44),
        new THREE.Vector2(0.135, 0.54),
        new THREE.Vector2(0.0, 0.545)
      ];
      const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 28), kimonoMat);
      torso.castShadow = true;
      torso.receiveShadow = true;
      bodyPivot.add(torso);

      // White V-shaped Han-eri Collar (白い半襟) at chest
      for (let side = -1; side <= 1; side += 2) {
        const collar = new THREE.Mesh(
          createBeveledRectGeo(0.055, 0.17, 0.035, 0.012, 0.006, 2),
          this.materials.mat_tabi_white
        );
        collar.position.set(side * 0.038, 0.46, 0.165);
        collar.rotation.z = side * 0.34;
        collar.rotation.x = -0.25;
        bodyPivot.add(collar);
      }

      // Outer Layered Haori Jacket Vest (open front revealing patterned kimono + collar lapels)
      const haoriBack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.165, 0.265, 0.38, 22, 1, true, Math.PI * 0.24, Math.PI * 1.52),
        haoriMat
      );
      haoriBack.position.y = 0.33;
      haoriBack.castShadow = true;
      bodyPivot.add(haoriBack);

      for (let side = -1; side <= 1; side += 2) {
        const lapel = new THREE.Mesh(
          createBeveledRectGeo(0.048, 0.36, 0.042, 0.012, 0.006, 2),
          haoriMat
        );
        lapel.position.set(side * 0.118, 0.33, 0.178);
        lapel.rotation.y = side * 0.32;
        lapel.rotation.x = -0.14;
        bodyPivot.add(lapel);
      }

      // Cloth Waist Obi + Sculpted Back Obi Knot (文庫結び / 貝の口, replacing raw brass cylinder!)
      const obi = new THREE.Mesh(
        new THREE.CylinderGeometry(0.228, 0.242, 0.105, 24),
        obiMat
      );
      obi.position.y = 0.18;
      bodyPivot.add(obi);

      const obiBow = createClothRibbonBowGroup(0.55, obiMat, this.materials.mat_banquet_brocade);
      obiBow.rotation.x = Math.PI * 0.5;
      obiBow.rotation.z = Math.PI;
      obiBow.position.set(0, 0.20, -0.24);
      bodyPivot.add(obiBow);

      // 2. Articulated Legs (Kimono shin + plump rounded White Tabi socks!)
      const buildTabiLeg = (side) => {
        const legPivot = new THREE.Group();
        legPivot.position.set(side * 0.10, -0.02, 0.04);

        const shin = new THREE.Mesh(
          new THREE.CylinderGeometry(0.062, 0.054, 0.14, 14),
          kimonoMat
        );
        shin.position.y = -0.06;
        legPivot.add(shin);

        // Plump White Tabi Foot (白足袋) clearly visible when seated or kicking up during Zukoh!
        const tabiAnkle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.052, 0.056, 0.07, 14),
          this.materials.mat_tabi_white
        );
        tabiAnkle.position.y = -0.15;
        legPivot.add(tabiAnkle);

        const tabiFoot = new THREE.Mesh(
          new THREE.SphereGeometry(0.065, 16, 12),
          this.materials.mat_tabi_white
        );
        tabiFoot.scale.set(0.88, 0.65, 1.38);
        tabiFoot.position.set(0, -0.18, 0.035);
        legPivot.add(tabiFoot);

        return legPivot;
      };
      const leftLeg = buildTabiLeg(-1);
      const rightLeg = buildTabiLeg(1);
      bodyPivot.add(leftLeg);
      bodyPivot.add(rightLeg);

      // 3. Articulated Arms with Rounded Wide Tamoto Haori Sleeves (袂) & Cheering Fan Prop!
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
      const handGeo = new THREE.SphereGeometry(0.058, 14, 12);

      const buildHaoriArm = (side) => {
        const armPivot = new THREE.Group();
        armPivot.position.set(side * 0.215, 0.44, 0.01);

        const sleeve = new THREE.Mesh(
          new THREE.CylinderGeometry(0.058, 0.066, 0.25, 14),
          haoriMat
        );
        sleeve.position.y = -0.10;
        sleeve.castShadow = true;
        armPivot.add(sleeve);

        const tamoto = new THREE.Mesh(tamotoGeo, haoriMat);
        tamoto.rotation.y = Math.PI * 0.5;
        tamoto.position.set(side * 0.01, -0.12, -0.03);
        tamoto.castShadow = true;
        armPivot.add(tamoto);

        const hand = new THREE.Mesh(handGeo, skinMat);
        hand.position.y = -0.24;
        armPivot.add(hand);

        armPivot.rotation.z = -side * 0.35;
        return { pivot: armPivot, hand: hand };
      };

      const leftArmObj = buildHaoriArm(-1);
      const rightArmObj = buildHaoriArm(1);
      const leftArmPivot = leftArmObj.pivot;
      const rightArmPivot = rightArmObj.pivot;
      bodyPivot.add(leftArmPivot);
      bodyPivot.add(rightArmPivot);

      // Right-hand Cheering Prop (金の末広扇子 or 紅白うちわ, revealed during STANDING_REACH / JUMPING_WINNER!)
      const cheerPropGroup = new THREE.Group();
      cheerPropGroup.position.set(0, -0.26, 0.04);
      if (personId % 2 === 0) {
        // Golden Suehiro Folding Fan (金の末広扇子)
        const fanShape = new THREE.Shape();
        fanShape.moveTo(0, 0);
        fanShape.absarc(0, 0, 0.24, Math.PI * 0.20, Math.PI * 0.80, false);
        fanShape.closePath();
        const fanGeo = new THREE.ExtrudeGeometry(fanShape, { depth: 0.016, bevelEnabled: false, curveSegments: 14 });
        const fanLeaf = new THREE.Mesh(fanGeo, this.materials.mat_gold_trophy);
        fanLeaf.rotation.z = Math.PI; // open outward from hand when arm raised!
        cheerPropGroup.add(fanLeaf);

        const fanBorder = new THREE.Mesh(
          new THREE.RingGeometry(0.19, 0.242, 16, 1, Math.PI * 1.20, Math.PI * 0.60),
          this.materials.mat_prize_crimson
        );
        fanBorder.position.z = 0.018;
        cheerPropGroup.add(fanBorder);
      } else {
        // Red-and-White Festival Uchiwa Paddle Fan (紅白うちわ, ZERO text!)
        const handle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.014, 0.014, 0.16, 8),
          this.materials.mat_hinoki_wood
        );
        handle.position.y = -0.04;
        cheerPropGroup.add(handle);

        const redHalf = new THREE.Mesh(
          new THREE.CylinderGeometry(0.135, 0.135, 0.018, 18, 1, false, 0, Math.PI),
          this.materials.mat_prize_crimson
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

      // 4. High-Segment Chibi Head, 6 Distinct 3D Hairstyles & Expressive Articulated Face
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 0.74, 0);
      bodyPivot.add(headGroup);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 28, 22), skinMat);
      head.castShadow = true;
      head.receiveShadow = true;
      headGroup.add(head);

      // Base rear/crown hair shell
      const hairCap = new THREE.Mesh(
        new THREE.SphereGeometry(0.232, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.58),
        hairMat
      );
      hairCap.rotation.x = -0.26;
      hairCap.castShadow = true;
      headGroup.add(hairCap);

      // 6 Sculpted 3D Hairstyles & Accessories (ZERO ConeGeometry party hats!)
      if (hairStyleIdx === 0) {
        // 0: ちょんまげ／茶筅髷 (Topknot + tie cord ring)
        const knotRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.044, 0.014, 10, 18),
          this.materials.mat_tabi_white
        );
        knotRing.rotation.x = Math.PI * 0.5;
        knotRing.position.set(0, 0.235, -0.02);
        headGroup.add(knotRing);

        const mage = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.036, 0.13, 14), hairMat);
        mage.position.set(0, 0.29, 0.02);
        mage.rotation.x = 0.45;
        headGroup.add(mage);
      } else if (hairStyleIdx === 1) {
        // 1: 前髪ぱっつんボブ＋左右サイド毛束
        const bangs = new THREE.Mesh(
          new THREE.SphereGeometry(0.235, 20, 12, -Math.PI * 0.34, Math.PI * 0.68, Math.PI * 0.22, Math.PI * 0.24),
          hairMat
        );
        bangs.rotation.y = Math.PI * 0.5;
        headGroup.add(bangs);

        for (let s = -1; s <= 1; s += 2) {
          const lock = new THREE.Mesh(
            createBeveledRectGeo(0.068, 0.21, 0.11, 0.028, 0.012, 2),
            hairMat
          );
          lock.position.set(s * 0.195, -0.03, 0.06);
          lock.rotation.z = s * 0.12;
          headGroup.add(lock);
        }
      } else if (hairStyleIdx === 2) {
        // 2: 左右お団子ツインシニヨン＋金色の玉かんざし2本
        for (let s = -1; s <= 1; s += 2) {
          const bun = new THREE.Mesh(new THREE.SphereGeometry(0.088, 16, 14), hairMat);
          bun.position.set(s * 0.18, 0.17, -0.03);
          headGroup.add(bun);

          const pinShaft = new THREE.Mesh(
            new THREE.CylinderGeometry(0.008, 0.008, 0.16, 8),
            this.materials.mat_brushed_brass
          );
          pinShaft.position.set(s * 0.22, 0.21, 0.01);
          pinShaft.rotation.z = -s * 0.62;
          headGroup.add(pinShaft);

          const pinBall = new THREE.Mesh(
            new THREE.SphereGeometry(0.028, 12, 10),
            s < 0 ? this.materials.mat_prize_crimson : this.materials.mat_gold_trophy
          );
          pinBall.position.set(s * 0.265, 0.25, 0.02);
          headGroup.add(pinBall);
        }
      } else if (hairStyleIdx === 3) {
        // 3: 短髪＋紅白ねじり鉢巻（はちまき）
        const hachimaki = new THREE.Mesh(
          new THREE.TorusGeometry(0.222, 0.024, 12, 28),
          this.materials.mat_tabi_white
        );
        hachimaki.rotation.x = Math.PI * 0.5 - 0.08;
        hachimaki.position.y = 0.095;
        headGroup.add(hachimaki);

        // Red twist accents on headband
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          const stripe = new THREE.Mesh(
            new THREE.SphereGeometry(0.027, 8, 8),
            this.materials.mat_vermilion_bridge
          );
          stripe.position.set(Math.cos(a) * 0.222, 0.095 - Math.sin(a) * 0.018, Math.sin(a) * 0.222);
          headGroup.add(stripe);
        }

        const knot = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), this.materials.mat_vermilion_bridge);
        knot.position.set(0.18, 0.11, 0.14);
        headGroup.add(knot);
        for (let t = 0; t < 2; t++) {
          const end = new THREE.Mesh(
            createBeveledRectGeo(0.032, 0.10, 0.016, 0.008, 0.004, 1),
            t === 0 ? this.materials.mat_tabi_white : this.materials.mat_vermilion_bridge
          );
          end.position.set(0.23 + t * 0.02, 0.14 - t * 0.05, 0.13);
          end.rotation.z = -0.7 - t * 0.45;
          headGroup.add(end);
        }
      } else if (hairStyleIdx === 4) {
        // 4: 七三分け＋立体の真鍮丸眼鏡
        const sidePart = new THREE.Mesh(
          createBeveledRectGeo(0.24, 0.06, 0.16, 0.025, 0.01, 2),
          hairMat
        );
        sidePart.position.set(-0.04, 0.17, 0.11);
        sidePart.rotation.z = -0.18;
        headGroup.add(sidePart);

        for (let s = -1; s <= 1; s += 2) {
          const rim = new THREE.Mesh(
            new THREE.TorusGeometry(0.052, 0.007, 10, 24),
            this.materials.mat_brushed_brass
          );
          rim.position.set(s * 0.082, 0.02, 0.222);
          headGroup.add(rim);
        }
        const bridge = new THREE.Mesh(
          new THREE.CylinderGeometry(0.006, 0.006, 0.065, 8),
          this.materials.mat_brushed_brass
        );
        bridge.rotation.z = Math.PI * 0.5;
        bridge.position.set(0, 0.024, 0.224);
        headGroup.add(bridge);
      } else {
        // 5: ふんわりウェーブ髪＋小さな金扇髪飾り
        for (let w = -2; w <= 2; w++) {
          const wavePuff = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 12), hairMat);
          wavePuff.position.set(w * 0.085, 0.06 - Math.abs(w) * 0.03, -0.14 + (w === 0 ? -0.04 : 0.04));
          headGroup.add(wavePuff);
        }
        const miniFanShape = new THREE.Shape();
        miniFanShape.moveTo(0, 0);
        miniFanShape.absarc(0, 0, 0.11, Math.PI * 0.18, Math.PI * 0.82, false);
        miniFanShape.closePath();
        const miniFan = new THREE.Mesh(
          new THREE.ExtrudeGeometry(miniFanShape, { depth: 0.012, bevelEnabled: false, curveSegments: 10 }),
          this.materials.mat_gold_trophy
        );
        miniFan.position.set(-0.16, 0.16, 0.08);
        miniFan.rotation.z = 0.42;
        miniFan.rotation.y = -0.35;
        headGroup.add(miniFan);
      }

      // Expressive Face: Movable 3D Eyebrows, Glossy Eyes with 0.024m White Catchlights, 3D Nose, Cheeks & Mouth
      const browGeo = createBeveledRectGeo(0.068, 0.018, 0.020, 0.006, 0.003, 1);
      const leftBrow = new THREE.Mesh(browGeo, this.materials.mat_guest_eye_feature);
      leftBrow.position.set(-0.082, 0.085, 0.206);
      headGroup.add(leftBrow);

      const rightBrow = new THREE.Mesh(browGeo, this.materials.mat_guest_eye_feature);
      rightBrow.position.set(0.082, 0.085, 0.206);
      headGroup.add(rightBrow);

      const eyeGeo = new THREE.SphereGeometry(0.033, 14, 12);
      const catchlightGeo = new THREE.SphereGeometry(0.012, 10, 8); // diameter 0.024m!

      const buildExpressiveEye = (side) => {
        const eyePivot = new THREE.Group();
        eyePivot.position.set(side * 0.082, 0.02, 0.202);
        const pupil = new THREE.Mesh(eyeGeo, this.materials.mat_guest_eye_feature);
        eyePivot.add(pupil);
        const catchlight = new THREE.Mesh(catchlightGeo, this.materials.mat_eye_highlight);
        catchlight.position.set(-0.011, 0.012, 0.026);
        eyePivot.add(catchlight);
        return eyePivot;
      };
      const leftEye = buildExpressiveEye(-1);
      const rightEye = buildExpressiveEye(1);
      headGroup.add(leftEye);
      headGroup.add(rightEye);

      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.020, 10, 8), skinMat);
      nose.position.set(0, -0.015, 0.222);
      headGroup.add(nose);

      const cheekGeo = new THREE.SphereGeometry(0.038, 12, 10);
      for (let s = -1; s <= 1; s += 2) {
        const cheek = new THREE.Mesh(cheekGeo, this.materials.mat_guest_cheek);
        cheek.scale.set(1.22, 0.78, 0.48);
        cheek.position.set(s * 0.132, -0.038, 0.188);
        headGroup.add(cheek);
      }

      const mouth = new THREE.Mesh(
        new THREE.SphereGeometry(0.038, 14, 12),
        this.materials.mat_prize_crimson
      );
      mouth.position.set(0, -0.068, 0.206);
      mouth.scale.set(1.0, 0.42, 0.52);
      headGroup.add(mouth);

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
        mouth: mouth,
        personId: personId,
        phaseSeed: groupIdx * 1.7 + memberIdx * 2.3
      };
    }

    // ==========================================================================
    // Detailed Luxury Prize Archetypes (ZERO raw knot primitive anywhere!)
    // ==========================================================================
    _createSculptedPrizeMesh(archetype) {
      const g = new THREE.Group();
      switch (archetype) {
        case 'CAKE_TOWER': {
          // 3-Tier Strawberry Decoration Cake: 28-seg tiers, 16 cream rosettes, 8 calyx berries, mini golden crown
          const standPlate = new THREE.Mesh(
            new THREE.CylinderGeometry(0.29, 0.24, 0.035, 28),
            this.materials.mat_gold_trophy
          );
          standPlate.position.y = 0.018;
          g.add(standPlate);

          const tiers = [
            { r: 0.25, h: 0.15, y: 0.11, rosettes: 8, berries: 4 },
            { r: 0.18, h: 0.13, y: 0.25, rosettes: 5, berries: 3 },
            { r: 0.115, h: 0.11, y: 0.37, rosettes: 3, berries: 1 }
          ];
          const rosetteGeo = new THREE.SphereGeometry(0.028, 10, 8);
          const berryGeo = new THREE.ConeGeometry(0.034, 0.068, 10);
          const calyxGeo = new THREE.CylinderGeometry(0.024, 0.005, 0.014, 6);

          for (let t = 0; t < tiers.length; t++) {
            const tr = tiers[t];
            const sponge = new THREE.Mesh(
              new THREE.CylinderGeometry(tr.r, tr.r * 1.02, tr.h, 28),
              this.materials.mat_prize_cream
            );
            sponge.position.y = tr.y;
            sponge.castShadow = true;
            g.add(sponge);

            // Strawberry jam middle stripe
            const jamRing = new THREE.Mesh(
              new THREE.CylinderGeometry(tr.r * 1.015, tr.r * 1.015, 0.022, 28),
              this.materials.mat_prize_crimson
            );
            jamRing.position.y = tr.y;
            g.add(jamRing);

            const topY = tr.y + tr.h * 0.5;
            for (let k = 0; k < tr.rosettes; k++) {
              const a = (k / tr.rosettes) * Math.PI * 2;
              const ros = new THREE.Mesh(rosetteGeo, this.materials.mat_prize_cream);
              ros.scale.set(1, 0.85, 1);
              ros.position.set(Math.cos(a) * (tr.r - 0.026), topY + 0.015, Math.sin(a) * (tr.r - 0.026));
              g.add(ros);
            }
            for (let b = 0; b < tr.berries; b++) {
              const a = (b / tr.berries) * Math.PI * 2 + 0.38;
              const rad = tr.berries === 1 ? 0.04 : (tr.r - 0.042);
              const bx = Math.cos(a) * rad;
              const bz = Math.sin(a) * rad;
              const berry = new THREE.Mesh(berryGeo, this.materials.mat_prize_crimson);
              berry.position.set(bx, topY + 0.032, bz);
              g.add(berry);
              const calyx = new THREE.Mesh(calyxGeo, this.materials.mat_prize_emerald);
              calyx.position.set(bx, topY + 0.008, bz);
              g.add(calyx);
            }
          }

          // Miniature Golden Crown Topper
          const crownRing = new THREE.Mesh(
            new THREE.CylinderGeometry(0.056, 0.046, 0.055, 7),
            this.materials.mat_gold_trophy
          );
          crownRing.position.y = 0.455;
          g.add(crownRing);
          break;
        }
        case 'GOLD_MANEKI': {
          // Golden Maneki-Neko Trophy on Crimson Brocade Zabuton
          const cushion = new THREE.Mesh(
            createBeveledRectGeo(0.34, 0.055, 0.32, 0.05, 0.015, 2),
            this.materials.mat_banquet_brocade
          );
          cushion.position.y = 0.028;
          cushion.castShadow = true;
          g.add(cushion);

          const bodyPts = [
            new THREE.Vector2(0.0, 0.05),
            new THREE.Vector2(0.135, 0.055),
            new THREE.Vector2(0.15, 0.14),
            new THREE.Vector2(0.12, 0.25),
            new THREE.Vector2(0.0, 0.27)
          ];
          const catBody = new THREE.Mesh(new THREE.LatheGeometry(bodyPts, 26), this.materials.mat_gold_trophy);
          catBody.castShadow = true;
          g.add(catBody);

          const catHead = new THREE.Mesh(new THREE.SphereGeometry(0.118, 22, 18), this.materials.mat_gold_trophy);
          catHead.scale.set(1.08, 0.96, 0.98);
          catHead.position.set(0, 0.34, 0.01);
          catHead.castShadow = true;
          g.add(catHead);

          // Sculpted Cat Ears
          for (let s = -1; s <= 1; s += 2) {
            const ear = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.095, 4), this.materials.mat_gold_trophy);
            ear.position.set(s * 0.082, 0.44, 0.01);
            ear.rotation.z = -s * 0.24;
            ear.rotation.y = Math.PI * 0.25;
            g.add(ear);

            const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.06, 4), this.materials.mat_prize_crimson);
            innerEar.position.set(s * 0.082, 0.435, 0.028);
            innerEar.rotation.z = -s * 0.24;
            innerEar.rotation.y = Math.PI * 0.25;
            g.add(innerEar);
          }

          // Raised Left Beckoning Paw (左招き手) & Right Paw holding Gold Plaque
          const beckonArm = new THREE.Mesh(
            new THREE.CylinderGeometry(0.036, 0.040, 0.16, 14),
            this.materials.mat_gold_trophy
          );
          beckonArm.position.set(0.135, 0.29, 0.05);
          beckonArm.rotation.z = -0.18;
          g.add(beckonArm);

          const paw = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), this.materials.mat_gold_trophy);
          paw.position.set(0.145, 0.37, 0.075);
          g.add(paw);

          // Red Collar & Golden Bell + Cat Eyes
          const collar = new THREE.Mesh(
            new THREE.TorusGeometry(0.092, 0.018, 10, 22),
            this.materials.mat_prize_crimson
          );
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
            new THREE.Vector2(0.0, 0.0),
            new THREE.Vector2(0.16, 0.0),
            new THREE.Vector2(0.07, 0.08),
            new THREE.Vector2(0.06, 0.18),
            new THREE.Vector2(0.20, 0.32),
            new THREE.Vector2(0.21, 0.40),
            new THREE.Vector2(0.0, 0.405)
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
          const gem = new THREE.Mesh(new THREE.SphereGeometry(0.068, 16, 12), this.materials.mat_prize_crimson);
          gem.position.y = 0.45;
          g.add(gem);
          break;
        }
        case 'TREASURE_CHEST': {
          const base = new THREE.Mesh(
            createBeveledRectGeo(0.42, 0.22, 0.30, 0.035, 0.015, 3),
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
              createBeveledRectGeo(0.045, 0.34, 0.32, 0.01, 0.005, 1),
              this.materials.mat_brushed_brass
            );
            strap.position.set(s * 0.13, 0.18, 0);
            g.add(strap);
          }
          const lock = new THREE.Mesh(
            createBeveledRectGeo(0.07, 0.08, 0.04, 0.015, 0.006, 1),
            this.materials.mat_gold_trophy
          );
          lock.position.set(0, 0.20, 0.16);
          g.add(lock);
          break;
        }
        case 'TAIKO_PRIZE': {
          const stand = new THREE.Mesh(
            createBeveledRectGeo(0.32, 0.08, 0.24, 0.02, 0.01, 2),
            this.materials.mat_dark_keyaki_wood
          );
          stand.position.y = 0.04;
          g.add(stand);
          const drum = new THREE.Mesh(
            new THREE.CylinderGeometry(0.18, 0.20, 0.26, 24),
            this.materials.mat_urushi_lacquer
          );
          drum.rotation.x = Math.PI * 0.5;
          drum.position.y = 0.22;
          drum.castShadow = true;
          g.add(drum);
          const face = new THREE.Mesh(
            new THREE.CylinderGeometry(0.172, 0.172, 0.275, 22),
            this.materials.mat_prize_cream
          );
          face.rotation.x = Math.PI * 0.5;
          face.position.y = 0.22;
          g.add(face);
          // Crossed wooden bachi drumsticks on top
          for (let s = -1; s <= 1; s += 2) {
            const bachi = new THREE.Mesh(
              new THREE.CylinderGeometry(0.016, 0.016, 0.28, 10),
              this.materials.mat_hinoki_wood
            );
            bachi.position.set(0, 0.41, 0.02);
            bachi.rotation.z = Math.PI * 0.5 + s * 0.26;
            bachi.rotation.y = s * 0.35;
            g.add(bachi);
          }
          break;
        }
        case 'FRUIT_BASKET': {
          // Paulownia Box & Woven Rim holding 3D Netted Crown Muskmelon (T-stem) + 12 Purple Grapes + 2 Glossy Apples
          const crate = new THREE.Mesh(
            createBeveledRectGeo(0.46, 0.13, 0.38, 0.03, 0.015, 2),
            this.materials.mat_hinoki_wood
          );
          crate.position.y = 0.065;
          crate.castShadow = true;
          g.add(crate);

          const rim = new THREE.Mesh(
            createBeveledRectGeo(0.49, 0.04, 0.41, 0.03, 0.01, 2),
            this.materials.mat_komodaru_straw
          );
          rim.position.y = 0.13;
          g.add(rim);

          // Hero Crown Muskmelon (28x22 segs + mat_melon_rind raised cork-net normalMap + T-vine stem!)
          const melon = new THREE.Mesh(
            new THREE.SphereGeometry(0.145, 28, 22),
            this.materials.mat_melon_rind
          );
          melon.position.set(-0.06, 0.24, -0.02);
          melon.castShadow = true;
          g.add(melon);

          const stemV = new THREE.Mesh(
            new THREE.CylinderGeometry(0.012, 0.015, 0.075, 8),
            this.materials.mat_prize_emerald
          );
          stemV.position.set(-0.06, 0.40, -0.02);
          g.add(stemV);

          const stemH = new THREE.Mesh(
            new THREE.CylinderGeometry(0.010, 0.010, 0.13, 8),
            this.materials.mat_prize_emerald
          );
          stemH.rotation.z = Math.PI * 0.47;
          stemH.position.set(-0.06, 0.435, -0.02);
          g.add(stemH);

          // 2 Glossy Red Apples
          for (let a = 0; a < 2; a++) {
            const apple = new THREE.Mesh(
              new THREE.SphereGeometry(0.078, 16, 14),
              this.materials.mat_prize_crimson
            );
            apple.position.set(0.13 - a * 0.04, 0.19, 0.09 - a * 0.16);
            apple.castShadow = true;
            g.add(apple);
          }

          // 12-Grape Cluster spilling over front edge
          const grapeMat = this.guestHaoriMats[4]; // deep royal plum-purple sheen
          const grapeGeo = new THREE.SphereGeometry(0.032, 10, 8);
          for (let k = 0; k < 12; k++) {
            const row = Math.floor(k / 4);
            const col = k % 4;
            const gr = new THREE.Mesh(grapeGeo, grapeMat);
            gr.position.set(
              0.04 + (col - 1.5) * 0.042,
              0.21 - row * 0.036,
              0.15 + row * 0.022
            );
            g.add(gr);
          }
          break;
        }
        case 'GIFT_BOX_GOLD':
        default: {
          const isGold = archetype === 'GIFT_BOX_GOLD';
          const box = new THREE.Mesh(
            createBeveledRectGeo(0.36, 0.27, 0.36, 0.045, 0.018, 3),
            isGold ? this.materials.mat_gold_byobu : this.materials.mat_urushi_lacquer
          );
          box.position.y = 0.135;
          box.castShadow = true;
          g.add(box);

          const cross1 = new THREE.Mesh(
            createBeveledRectGeo(0.065, 0.28, 0.375, 0.01, 0.005, 1),
            isGold ? this.materials.mat_prize_crimson : this.materials.mat_gold_trophy
          );
          cross1.position.y = 0.138;
          g.add(cross1);

          const cross2 = new THREE.Mesh(
            createBeveledRectGeo(0.375, 0.28, 0.065, 0.01, 0.005, 1),
            isGold ? this.materials.mat_prize_crimson : this.materials.mat_gold_trophy
          );
          cross2.position.y = 0.138;
          g.add(cross2);

          const bow = createClothRibbonBowGroup(
            0.62,
            isGold ? this.materials.mat_prize_crimson : this.materials.mat_gold_trophy,
            this.materials.mat_brushed_brass
          );
          bow.position.y = 0.28;
          g.add(bow);
          break;
        }
      }
      return g;
    }

    // Staggered amphitheater table positions so front standing guests NEVER occlude rear cards
    _computeGroupLayouts(groupCount) {
      if (groupCount === 3) {
        return [
          { x: -2.75, y: 0.0, z: 1.72 },
          { x: 0.0,   y: 0.0, z: 1.50 },
          { x: 2.60,  y: 0.0, z: 1.72 }
        ];
      }
      if (groupCount === 4) {
        return [
          { x: -3.55, y: 0.0, z: 2.06 },
          { x: -1.22, y: 0.0, z: 1.44 },
          { x: 1.22,  y: 0.0, z: 1.44 },
          { x: 3.35,  y: 0.0, z: 2.06 }
        ];
      }
      if (groupCount === 5) {
        return [
          { x: -3.85, y: 0.44, z: 0.72, raised: true },
          { x: 0.0,   y: 0.44, z: 0.64, raised: true },
          { x: 3.75,  y: 0.44, z: 0.72, raised: true },
          { x: -2.20, y: 0.0,  z: 2.26, raised: false },
          { x: 1.85,  y: 0.0,  z: 2.26, raised: false }
        ];
      }
      return [
        { x: -4.12, y: 0.48, z: 0.70, raised: true },
        { x: -1.28, y: 0.48, z: 0.60, raised: true },
        { x: 1.62,  y: 0.48, z: 0.64, raised: true },
        { x: -3.05, y: 0.0,  z: 2.30, raised: false },
        { x: -0.22, y: 0.0,  z: 2.24, raised: false },
        { x: 2.42,  y: 0.0,  z: 2.18, raised: false }
      ];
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

      this.ballMeshes = [];
      this.groupVisuals = [];
      this.expectationBulbVisuals = [];
      this.flyingBeams = [];

      // Adjust camera framing gently for larger crowds (Stages 1..4)
      const crowdZoom = state.stageIndex * 0.34;
      this.camBase.set(0, 4.36 + crowdZoom * 0.42, 8.28 + crowdZoom);
      this.camLookBase.set(0, 1.56, -0.72);
      this.camCurrentPos.copy(this.camBase);
      this.camCurrentLook.copy(this.camLookBase);

      // Update 4 Overhead Stage Lanterns (warm pilot-flame glow on unreached, bright golden vermilion on reached!)
      for (let s = 0; s < this.stageLanternVisuals.length; s++) {
        const lv = this.stageLanternVisuals[s];
        const active = s <= state.stageIndex;
        const isCurrent = s === state.stageIndex;
        lv.mat.emissive.setHex(active ? 0xffaa2b : 0x8f340a);
        lv.mat.emissiveIntensity = active ? (isCurrent ? 1.48 : 1.15) : 0.52;
        const sc = isCurrent ? 1.22 : (active ? 1.06 : 0.96);
        lv.group.scale.set(sc, sc, sc);
        if (lv.halo) {
          const hs = active ? 1.72 : 1.18;
          lv.halo.scale.set(hs, hs, 1);
        }
      }

      // 1. Build Enlarged High-Visibility 3D Ceramic Lottery Balls (0.265m for <=9 balls, 0.235m for >=11 balls)
      const ballRadius = state.balls.length >= 11 ? 0.235 : 0.265;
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

      // 2. Build Filament-Core Expectation Glass Bulbs on Lower Fixed Dais (3..6 bulbs)
      const nBulbs = state.totalGroups;
      const socketGeo = new THREE.CylinderGeometry(0.088, 0.105, 0.10, 18);
      const bulbGeo = new THREE.SphereGeometry(0.12, 22, 18);
      const filamentGeo = new THREE.TorusGeometry(0.038, 0.009, 8, 16, Math.PI * 1.3);

      for (let b = 0; b < nBulbs; b++) {
        const frac = nBulbs === 1 ? 0 : (b / (nBulbs - 1) - 0.5);
        const ang = frac * 1.55;
        const bx = Math.sin(ang) * 1.12;
        const bz = Math.cos(ang) * 1.12;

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
      }

      // 3. Populate Stage Bonus Prizes visibly along the outer rim & upper flanks of the Turntable!
      for (let p = 0; p < state.prizeRewardCount; p++) {
        const arch = global.BanquetMechanics.PRIZE_ARCHETYPES[p % global.BanquetMechanics.PRIZE_ARCHETYPES.length];
        const pm = this._createSculptedPrizeMesh(arch);
        const ang = ((p + 0.5) / state.prizeRewardCount) * Math.PI * 1.65 - Math.PI * 0.825;
        const isUpperTier = (p % 3 === 2);
        const rad = isUpperTier ? 0.54 : 0.80;
        pm.position.set(
          Math.sin(ang) * rad,
          isUpperTier ? 0.36 : 0.01,
          Math.cos(ang) * rad * 0.82
        );
        pm.rotation.y = ang;
        pm.scale.setScalar(0.68);
        this.stageBonusPrizesGroup.add(pm);
      }

      // Reset Grand Prize Turntable & Tamatebako transforms
      this.prizeTurntablePlatter.rotation.y = 0;
      this.grandPrizeBoxGroup.position.set(0, 0.52, -0.02);
      this.grandPrizeBoxGroup.scale.setScalar(1.0);
      this.grandPrizeBoxGroup.visible = true;
      this.permanentPrizeTowerGroup.visible = true;
      this.stageBonusPrizesGroup.visible = true;

      // 4. Build Banquet Tables, Cards, Individualized Guests & Dedicated Feast Tableware InstancedMeshes!
      const layouts = this._computeGroupLayouts(state.totalGroups);
      const anyRaised = layouts.some(function (l) { return l.raised; });
      if (anyRaised) {
        const daisPlatform = new THREE.Mesh(
          createBeveledRectGeo(11.0, 0.46, 1.88, 0.08, 0.03, 3),
          this.materials.mat_hinoki_wood
        );
        daisPlatform.position.set(-0.2, 0.23, 0.66);
        daisPlatform.receiveShadow = true;
        daisPlatform.castShadow = true;
        this.stageDynamicGroup.add(daisPlatform);
        this._addContactAO(this.stageDynamicGroup, -0.2, 0.0, 0.66, 11.4, 2.2, true);
      }

      const guestTotal = state.totalGuestCount;
      const groupTotal = state.groups.length;

      // Zabuton InstancedMesh (1 per guest)
      const zabutonGeo = createBeveledRectGeo(0.60, 0.08, 0.60, 0.08, 0.02, 2);
      const zabutonInst = new THREE.InstancedMesh(zabutonGeo, this.materials.mat_zabuton_instanced_cloth, guestTotal);
      zabutonInst.castShadow = true;
      zabutonInst.receiveShadow = true;

      // Ceramic Yunomi Teacup InstancedMesh (monotonic-Y LatheGeometry 18 segs, 1 per guest)
      const yunomiPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.038, 0.0),
        new THREE.Vector2(0.052, 0.048),
        new THREE.Vector2(0.054, 0.092),
        new THREE.Vector2(0.0, 0.094)
      ];
      const cupGeo = new THREE.LatheGeometry(yunomiPts, 18);
      const cupInst = new THREE.InstancedMesh(cupGeo, this.materials.mat_teacup_instanced, guestTotal);
      cupInst.castShadow = true;

      // Green Tea Liquid Surface Disc InstancedMesh (1 per guest)
      const teaDiscGeo = new THREE.CircleGeometry(0.045, 16);
      teaDiscGeo.rotateX(-Math.PI * 0.5);
      const teaInst = new THREE.InstancedMesh(teaDiscGeo, this.materials.mat_green_tea_instanced, guestTotal);

      // Plump Flattened Mikan Tangerine InstancedMesh (1 per guest — strictly separate from teacups!)
      const mikanGeo = new THREE.SphereGeometry(0.052, 16, 12);
      const mikanInst = new THREE.InstancedMesh(mikanGeo, this.materials.mat_mikan_instanced, guestTotal);
      mikanInst.castShadow = true;

      // Gourd-Shaped Sake Tokkuri & Ochoko InstancedMesh (2 instances per table = groupTotal * 2)
      const tokkuriPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.042, 0.0),
        new THREE.Vector2(0.048, 0.045),
        new THREE.Vector2(0.024, 0.088),
        new THREE.Vector2(0.036, 0.126),
        new THREE.Vector2(0.017, 0.156),
        new THREE.Vector2(0.025, 0.174),
        new THREE.Vector2(0.0, 0.176)
      ];
      const tokkuriGeo = new THREE.LatheGeometry(tokkuriPts, 18);
      const tokkuriInst = new THREE.InstancedMesh(tokkuriGeo, this.materials.mat_tokkuri_instanced, groupTotal * 2);
      tokkuriInst.castShadow = true;

      const dummy = new THREE.Object3D();
      const tint = new THREE.Color();
      let guestCounter = 0;
      let tokkuriCounter = 0;

      for (let g = 0; g < state.groups.length; g++) {
        const grp = state.groups[g];
        const lay = layouts[g];
        const members = grp.memberCount;
        const tableW = Math.max(1.28, members * 0.62 + 0.36);

        const tableHolder = new THREE.Group();
        tableHolder.position.set(lay.x, lay.y, lay.z);
        this.stageDynamicGroup.add(tableHolder);

        // Low Banquet Chabudai Table + Rounded-Rect Contact AO
        const tableTop = new THREE.Mesh(
          createBeveledRectGeo(tableW, 0.08, 0.68, 0.08, 0.02, 3),
          this.materials.mat_dark_keyaki_wood
        );
        tableTop.position.set(0, 0.34, 0.14);
        tableTop.castShadow = true;
        tableTop.receiveShadow = true;
        tableHolder.add(tableTop);
        this._addContactAO(tableHolder, 0, 0.0, 0.14, tableW + 0.36, 0.98, true);

        for (let lx = -1; lx <= 1; lx += 2) {
          const leg = new THREE.Mesh(
            createBeveledRectGeo(0.09, 0.32, 0.54, 0.02, 0.01, 2),
            this.materials.mat_dark_keyaki_wood
          );
          leg.position.set(lx * (tableW * 0.40), 0.16, 0.14);
          leg.castShadow = true;
          tableHolder.add(leg);
        }

        // Festive Urushi Dish with Kohaku Kamaboko / Dango Skewer at table center-side
        const dishX = (g % 2 === 0 ? -1 : 1) * (tableW * 0.34);
        const plate = new THREE.Mesh(
          createBeveledRectGeo(0.24, 0.025, 0.16, 0.03, 0.008, 2),
          this.materials.mat_urushi_lacquer
        );
        plate.position.set(dishX, 0.39, 0.04);
        tableHolder.add(plate);
        this._addContactAO(tableHolder, dishX, 0.381, 0.04, 0.28, 0.20, true);

        for (let k = 0; k < 3; k++) {
          const dango = new THREE.Mesh(
            new THREE.SphereGeometry(0.028, 10, 8),
            k === 0 ? this.materials.mat_prize_crimson : (k === 1 ? this.materials.mat_tabi_white : this.materials.mat_prize_emerald)
          );
          dango.position.set(dishX + (k - 1) * 0.056, 0.422, 0.04);
          tableHolder.add(dango);
        }

        // Tokkuri flask + small Ochoko cup on opposite table end
        const tokX = -dishX * 0.85;
        dummy.position.set(lay.x + tokX, lay.y + 0.38, lay.z + 0.05);
        dummy.rotation.set(0, g * 0.7, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        tokkuriInst.setMatrixAt(tokkuriCounter, dummy.matrix);
        tint.setRGB(0.92, 0.88, 0.80);
        tokkuriInst.setColorAt(tokkuriCounter, tint);
        tokkuriCounter++;

        dummy.position.set(lay.x + tokX + 0.09, lay.y + 0.38, lay.z + 0.11);
        dummy.scale.set(0.55, 0.28, 0.55);
        dummy.updateMatrix();
        tokkuriInst.setMatrixAt(tokkuriCounter, dummy.matrix);
        tint.setRGB(0.84, 0.28, 0.26);
        tokkuriInst.setColorAt(tokkuriCounter, tint);
        tokkuriCounter++;
        this._addContactAO(tableHolder, tokX + 0.03, 0.381, 0.07, 0.24, 0.18, false);

        // Table 3-Slot Picture Bingo Card mounted on front easel + Rounded-Rect Contact AO
        const cardVis = this._create3SlotBingoCardVisual(0.32, 0.10, false);
        cardVis.group.position.set(0, 0.46, 0.52);
        cardVis.group.rotation.x = -0.34;
        tableHolder.add(cardVis.group);
        this._addContactAO(tableHolder, 0, 0.0, 0.52, 1.32, 0.42, true);

        // Guests seated on zabuton behind the table
        const memberVisuals = [];
        for (let m = 0; m < members; m++) {
          const mx = members === 1 ? 0 : (m - (members - 1) * 0.5) * 0.62;
          const gz = -0.36;

          // Zabuton instance
          dummy.position.set(lay.x + mx, lay.y + 0.04, lay.z + gz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          zabutonInst.setMatrixAt(guestCounter, dummy.matrix);
          tint.setHSL(0.98 - (g % 3) * 0.03, 0.68, 0.38 + (m % 2) * 0.06);
          zabutonInst.setColorAt(guestCounter, tint);

          // Ceramic Yunomi Teacup + Green Tea Disc on table in front of guest
          const cx = mx - 0.10;
          const cz = 0.09;
          dummy.position.set(lay.x + cx, lay.y + 0.38, lay.z + cz);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          cupInst.setMatrixAt(guestCounter, dummy.matrix);
          const cupHues = [[0.88, 0.91, 0.84], [0.76, 0.84, 0.88], [0.92, 0.86, 0.78]];
          const ch = cupHues[(g + m) % 3];
          tint.setRGB(ch[0], ch[1], ch[2]);
          cupInst.setColorAt(guestCounter, tint);

          dummy.position.set(lay.x + cx, lay.y + 0.476, lay.z + cz);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          teaInst.setMatrixAt(guestCounter, dummy.matrix);
          tint.setRGB(0.45, 0.82, 0.28);
          teaInst.setColorAt(guestCounter, tint);

          // Plump Flattened Mikan Tangerine (y: 0.74 scale) + Contact AO
          const mkX = mx + 0.11;
          const mkZ = 0.15;
          dummy.position.set(lay.x + mkX, lay.y + 0.418, lay.z + mkZ);
          dummy.scale.set(1.0, 0.74, 1.0);
          dummy.updateMatrix();
          mikanInst.setMatrixAt(guestCounter, dummy.matrix);
          tint.setRGB(1.0, 0.52 + (m % 2) * 0.06, 0.08);
          mikanInst.setColorAt(guestCounter, tint);

          const mikanCalyx = new THREE.Mesh(
            new THREE.SphereGeometry(0.013, 6, 6),
            this.materials.mat_prize_emerald
          );
          mikanCalyx.position.set(mkX, 0.455, mkZ);
          tableHolder.add(mikanCalyx);

          this._addContactAO(tableHolder, cx, 0.381, cz, 0.15, 0.15, false);
          this._addContactAO(tableHolder, mkX, 0.381, mkZ, 0.14, 0.14, false);

          guestCounter++;

          const guestVis = this._createChibiGuestVisual(g, m);
          guestVis.root.position.set(mx, 0.08, gz);
          guestVis.root.rotation.y = -lay.x * 0.08;
          tableHolder.add(guestVis.root);
          this._addContactAO(tableHolder, mx, 0.005, gz, 0.74, 0.74, false);
          memberVisuals.push(guestVis);
        }

        this.groupVisuals.push({
          holder: tableHolder,
          layout: lay,
          cardVis: cardVis,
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

      // Sync persistent accumulated Prize Mountain (up to 28 sculpted prizes!)
      this._syncPrizeMountain(state.accumulatedPrizes, false);
      this.syncFromState(state, 0, 0);
    }

    _prizeStackSlotPosition(idx) {
      let tier = 0;
      let localIdx = idx;
      const tierCapacities = [9, 8, 6, 5];
      while (tier < tierCapacities.length - 1 && localIdx >= tierCapacities[tier]) {
        localIdx -= tierCapacities[tier];
        tier++;
      }
      const cap = tierCapacities[tier];
      if (tier === 0 && localIdx === 8) {
        return new THREE.Vector3(
          this.prizeMountainOrigin.x,
          this.prizeMountainOrigin.y + 0.08,
          this.prizeMountainOrigin.z
        );
      }
      const ringCount = tier === 0 ? 8 : cap;
      const angle = (localIdx / ringCount) * Math.PI * 2 + tier * 0.55;
      const radius = Math.max(0.16, 0.80 - tier * 0.21);
      return new THREE.Vector3(
        this.prizeMountainOrigin.x + Math.cos(angle) * radius,
        this.prizeMountainOrigin.y + 0.08 + tier * 0.36,
        this.prizeMountainOrigin.z + Math.sin(angle) * radius * 0.85
      );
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
        this.pedestalWorldPos.y + 1.15,
        this.pedestalWorldPos.z
      );

      for (let i = this.stackedPrizeVisuals.length; i < prizesList.length; i++) {
        const item = prizesList[i];
        const mesh = this._createSculptedPrizeMesh(item.archetype);
        const target = this._prizeStackSlotPosition(i);
        const delay = (i - this.stackedPrizeVisuals.length) * 0.06;

        if (animateNewFromPedestal) {
          mesh.position.copy(startFrom);
          mesh.scale.setScalar(0.3);
        } else {
          mesh.position.copy(target);
          mesh.scale.setScalar(1.0);
        }
        mesh.rotation.y = i * 0.85;
        this.prizeMountainGroup.add(mesh);
        this.stackedPrizeVisuals.push({
          mesh: mesh,
          startPos: startFrom.clone(),
          targetPos: target,
          progress: animateNewFromPedestal ? -delay : 1.0
        });
      }
    }

    spawnLightBeam(fromVec3, toVec3, colorHex) {
      const mat = this.materials.mat_magnetic_aura.clone();
      mat.color.setHex(colorHex || 0xffd43b);
      mat.emissive.setHex(colorHex || 0xffab19);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), mat);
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

    _updateCardVisual(cardVis, cardState, elapsed, isEagerWarning, isPlayerReady) {
      for (let s = 0; s < 3; s++) {
        const motif = cardState.slots[s];
        const isLit = cardState.litMask[s];
        const tileObj = cardVis.tiles[s];

        tileObj.mesh.material = isLit
          ? (this.tileLitMaterials[motif] || this.tileLitMaterials.mikan)
          : (this.tileUnlitMaterials[motif] || this.tileUnlitMaterials.mikan);

        if (isLit) {
          tileObj.lampMat.color.setHex(0xffe066);
          tileObj.lampMat.emissive.setHex(0xffa900);
          tileObj.lampMat.emissiveIntensity = 1.15;
        } else {
          tileObj.lampMat.color.setHex(0x4c5870);
          tileObj.lampMat.emissive.setHex(0x101520);
          tileObj.lampMat.emissiveIntensity = 0.22;
        }

        const isReachTarget = (cardState.status === 'REACH_GLOWING' && s === cardState.remainingSlotIndex);
        const isPlayerFinalTarget = (cardState.status === 'PLAYER_REACH_WAIT' && s === 2 && isPlayerReady);

        if (isReachTarget || isPlayerFinalTarget) {
          const speed = isEagerWarning ? 14.0 : 6.5;
          const pulse = 1.24 + Math.sin(elapsed * speed) * 0.14;
          tileObj.pivot.scale.set(pulse, pulse, 1.25);
          tileObj.pivot.position.z = 0.12;
          tileObj.lampMat.color.setHex(isEagerWarning ? 0xff4d4d : 0xffdf5d);
          tileObj.lampMat.emissive.setHex(isEagerWarning ? 0xff2a2a : 0xffaa00);
          tileObj.lampMat.emissiveIntensity = 1.5;
        } else {
          tileObj.pivot.scale.set(1, 1, 1);
          tileObj.pivot.position.z = 0.075;
        }
      }
    }

    syncFromState(state, dt, elapsed) {
      const stepDt = Math.max(0.0, Math.min(0.1, dt || 0.016));

      // Animate exterior Suhama pond ripples
      if (this.materials.mat_pond_water.normalMap) {
        this.materials.mat_pond_water.normalMap.offset.x = (elapsed * 0.025) % 1;
        this.materials.mat_pond_water.normalMap.offset.y = (elapsed * 0.018) % 1;
      }

      // Spin rear-only brass cage wheel gently
      this.innerDrumWheel.rotation.z = elapsed * 0.35;

      if (state.phase === 'STAGE_FAIL_EARLY' || state.phase === 'STAGE_FAIL_STEAL') {
        this.lotteryGroup.rotation.z = Math.sin(elapsed * 5.5) * 0.045;
      } else {
        this.lotteryGroup.rotation.z = 0;
      }

      // 1. Update Wide Non-Occluding Magnet on front dome surface
      const mx = state.magnet.x * this.domeWorldRadius * 0.88;
      const my = state.magnet.y * this.domeWorldRadius * 0.88;
      const rSq = Math.min(0.92, state.magnet.x * state.magnet.x + state.magnet.y * state.magnet.y);
      const mz = Math.sqrt(Math.max(0.20, 1.06 - rSq)) * this.domeWorldRadius + 0.14;
      this.magnetGroup.position.set(mx, my, mz);
      this.magnetGroup.rotation.z = -state.magnet.x * 0.22;

      const hasCaptured = Boolean(state.magnet.capturedBallId);
      const haloScale = hasCaptured ? (1.16 + Math.sin(elapsed * 10) * 0.10) : 0.86;
      this.magnetHalo.scale.setScalar(haloScale);
      this.materials.mat_magnetic_aura.opacity = hasCaptured ? 0.86 : 0.38;

      this.exitGuideHalo.visible = hasCaptured && state.phase === 'AIMING';
      if (this.exitGuideHalo.visible) {
        const ep = 1.05 + Math.sin(elapsed * 8.5) * 0.14;
        this.exitGuideHalo.scale.setScalar(ep);
      }

      // 2. Update Enlarged 3D Ceramic Lottery Balls (dome factor 0.88 preserved, snapped 1.24x, tray 1.42x)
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
          bv.mesh.visible = true;
          const pt = this.chuteCurve.getPoint(Math.min(1, Math.max(0, b.chuteProgress)));
          bv.mesh.position.set(pt.x, pt.y + 0.14, pt.z);
          bv.mesh.scale.setScalar(1.22);
          bv.mesh.rotation.set(0, -Math.PI * 0.5, -b.chuteProgress * Math.PI * 2.0);
        } else if (b.phase === 'IN_TRAY') {
          const isLatest = state.tray.dischargedBallId === b.id;
          bv.mesh.visible = isLatest;
          if (isLatest) {
            bv.mesh.position.set(
              this.trayWorldPos.x,
              1.68 + Math.sin(elapsed * 5.0) * 0.04,
              this.trayWorldPos.z + 0.06
            );
            bv.mesh.scale.setScalar(1.42);
            bv.mesh.rotation.set(-0.18, -Math.PI * 0.5, 0);
          }
        } else {
          bv.mesh.visible = false;
        }
      }

      // 3. Update Player VIP Card Visual
      const allStandingReady = state.pedestal.lockState === 'UNLOCKED_READY';
      this._updateCardVisual(this.playerCardVisual, state.playerCard, elapsed, false, allStandingReady);
      if (state.playerCard.completed) {
        const winBounce = 1.08 + Math.sin(elapsed * 7.0) * 0.05;
        this.playerCardVisual.group.scale.setScalar(winBounce);
      } else if (state.playerCard.readyResonance) {
        this.playerCardVisual.group.scale.setScalar(1.05 + Math.sin(elapsed * 10.0) * 0.04);
      } else {
        this.playerCardVisual.group.scale.setScalar(1.0);
      }

      // 4. Update Guest Cards, Postures, Expressive Eyebrows, Eye Blinks & Cheering Fans!
      for (let g = 0; g < state.groups.length; g++) {
        const grp = state.groups[g];
        const gv = this.groupVisuals[g];
        if (!gv) continue;

        this._updateCardVisual(gv.cardVis, grp.card, elapsed, grp.eagerWarning, false);

        if (grp.card.status === 'REACH_GLOWING' || grp.card.status === 'BINGO_RIVAL') {
          const cardScale = grp.eagerWarning ? (1.30 + Math.sin(elapsed * 14) * 0.07) : 1.22;
          gv.cardVis.group.scale.setScalar(cardScale);
          gv.cardVis.group.position.y = 0.62;
        } else {
          gv.cardVis.group.scale.setScalar(1.0);
          gv.cardVis.group.position.y = 0.46;
        }

        for (let m = 0; m < gv.members.length; m++) {
          const ch = gv.members[m];
          const seed = ch.phaseSeed;

          // Natural staggered blinking
          const blinkCycle = (elapsed * 0.9 + seed) % 3.6;
          const isBlinking = blinkCycle > 3.46;

          if (grp.posture === 'SITTING') {
            ch.bodyPivot.position.set(0, 0.0, 0);
            ch.bodyPivot.rotation.set(0, 0, Math.sin(elapsed * 1.9 + seed) * 0.03);
            ch.headGroup.rotation.set(
              Math.sin(elapsed * 1.4 + seed) * 0.04,
              Math.sin(elapsed * 1.1 + seed * 1.3) * 0.14,
              0
            );
            ch.leftArmPivot.rotation.set(-0.35, 0, 0.32);
            ch.rightArmPivot.rotation.set(-0.42, 0, -0.30);
            ch.cheerPropGroup.visible = false;
            ch.leftLeg.rotation.x = Math.PI * 0.46;
            ch.rightLeg.rotation.x = Math.PI * 0.46;

            // Gentle relaxed eyebrows & periodic blink
            ch.leftBrow.position.y = 0.085;
            ch.rightBrow.position.y = 0.085;
            ch.leftBrow.rotation.z = 0.06;
            ch.rightBrow.rotation.z = -0.06;
            const eyeY = isBlinking ? 0.14 : 1.0;
            ch.leftEye.scale.set(1.0, eyeY, 1.0);
            ch.rightEye.scale.set(1.0, eyeY, 1.0);
            ch.mouth.scale.set(1.0, 0.42, 0.52);
          } else if (grp.posture === 'STANDING_UP') {
            const p = grp.standProgress;
            const hop = Math.sin(p * Math.PI) * 0.22;
            ch.bodyPivot.position.set(0, p * 0.34 + hop, p * 0.14);
            ch.bodyPivot.rotation.set(-0.08 * p, 0, 0);
            ch.headGroup.rotation.set(0, 0, 0);
            ch.leftArmPivot.rotation.set(0, 0, 0.35 + p * 2.15);
            ch.rightArmPivot.rotation.set(0, 0, -0.35 - p * 2.25);
            ch.cheerPropGroup.visible = p > 0.35;
            ch.leftLeg.rotation.x = (1 - p) * Math.PI * 0.46;
            ch.rightLeg.rotation.x = (1 - p) * Math.PI * 0.46;

            ch.leftBrow.position.y = 0.085 + p * 0.026;
            ch.rightBrow.position.y = 0.085 + p * 0.026;
            ch.leftBrow.rotation.z = 0.16 * p;
            ch.rightBrow.rotation.z = -0.16 * p;
            ch.leftEye.scale.setScalar(1.0 + p * 0.22);
            ch.rightEye.scale.setScalar(1.0 + p * 0.22);
            ch.mouth.scale.set(1.15, 1.15, 0.65);
          } else if (grp.posture === 'STANDING_REACH') {
            const rate = grp.eagerWarning ? 15.0 : 6.0;
            const amp = grp.eagerWarning ? 0.11 : 0.048;
            const lean = grp.eagerWarning ? 0.28 : 0.08;
            const jitter = grp.eagerWarning ? Math.sin(elapsed * 28 + seed) * 0.035 : 0;

            ch.bodyPivot.position.set(jitter, 0.34 + Math.abs(Math.sin(elapsed * rate + seed)) * amp, 0.16);
            ch.bodyPivot.rotation.set(lean, 0, Math.sin(elapsed * (rate * 0.5) + seed) * 0.07);
            ch.headGroup.rotation.set(-lean * 0.35, Math.sin(elapsed * 2.5 + seed) * 0.08, 0);

            ch.leftArmPivot.rotation.set(0, 0, 2.45 + Math.sin(elapsed * rate + seed) * 0.32);
            ch.rightArmPivot.rotation.set(0, 0, -2.55 - Math.cos(elapsed * rate + seed) * 0.38);
            ch.cheerPropGroup.visible = true;
            ch.leftLeg.rotation.x = 0;
            ch.rightLeg.rotation.x = 0;

            // High excited eyebrows + 1.22x wide eyes + cheering mouth!
            ch.leftBrow.position.y = 0.112 + jitter * 0.3;
            ch.rightBrow.position.y = 0.112 - jitter * 0.3;
            ch.leftBrow.rotation.z = grp.eagerWarning ? -0.24 : 0.18;
            ch.rightBrow.rotation.z = grp.eagerWarning ? 0.24 : -0.18;
            ch.leftEye.scale.setScalar(1.22);
            ch.rightEye.scale.setScalar(1.22);
            ch.mouth.scale.set(1.28, 1.38, 0.72);
          } else if (grp.posture === 'TOPPLING_ZUKOH') {
            // Comical backward pratfall ("ズコーッ！"): white-tabi feet kicked high & drooping 8-shaped eyebrows!
            ch.bodyPivot.position.set(0, 0.18, -0.18);
            ch.bodyPivot.rotation.set(-1.34, 0, Math.sin(elapsed * 8.0 + seed) * 0.08);
            ch.headGroup.rotation.set(0.15, 0, 0);
            ch.leftArmPivot.rotation.set(0, 0, 2.72);
            ch.rightArmPivot.rotation.set(0, 0, -2.72);
            ch.cheerPropGroup.visible = true;
            ch.leftLeg.rotation.x = -0.92 + Math.sin(elapsed * 14.0 + seed) * 0.26;
            ch.rightLeg.rotation.x = -0.92 - Math.sin(elapsed * 14.0 + seed) * 0.26;

            // Comical drooping "ハの字" eyebrows (±0.42 rad)
            ch.leftBrow.position.y = 0.096;
            ch.rightBrow.position.y = 0.096;
            ch.leftBrow.rotation.z = 0.42;
            ch.rightBrow.rotation.z = -0.42;
            ch.leftEye.scale.set(1.15, isBlinking ? 0.2 : 0.85, 1.0);
            ch.rightEye.scale.set(1.15, isBlinking ? 0.2 : 0.85, 1.0);
            ch.mouth.scale.set(1.32, 1.32, 0.72);
          } else if (grp.posture === 'JUMPING_WINNER') {
            const jump = Math.abs(Math.sin(elapsed * 9.5 + seed)) * 0.34;
            ch.bodyPivot.position.set(0, 0.36 + jump, 0.20);
            ch.bodyPivot.rotation.set(0, Math.sin(elapsed * 5 + seed) * 0.2, 0);
            ch.headGroup.rotation.set(-0.1, 0, 0);
            ch.leftArmPivot.rotation.set(0, 0, 2.8);
            ch.rightArmPivot.rotation.set(0, 0, -2.8);
            ch.cheerPropGroup.visible = true;
            ch.leftLeg.rotation.x = 0;
            ch.rightLeg.rotation.x = 0;

            ch.leftBrow.position.y = 0.114;
            ch.rightBrow.position.y = 0.114;
            ch.leftBrow.rotation.z = 0.22;
            ch.rightBrow.rotation.z = -0.22;
            ch.leftEye.scale.setScalar(1.24);
            ch.rightEye.scale.setScalar(1.24);
            ch.mouth.scale.set(1.42, 1.24, 0.72);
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
          const pulse = allStandingReady ? (1.42 + Math.sin(elapsed * 9 + b) * 0.26) : 1.12;
          bv.mat.emissiveIntensity = pulse;
          bv.filamentMat.emissiveIntensity = 1.85;
          bv.mesh.scale.setScalar(1.16);
        } else {
          const warnBlink = state.pedestal.lockRattle ? (0.5 + 0.5 * Math.sin(elapsed * 16)) : 0;
          bv.mat.color.setHex(0x52627c);
          bv.mat.emissive.setHex(warnBlink > 0.5 ? 0x3b669e : 0x101624);
          bv.mat.emissiveIntensity = 0.25 + warnBlink * 0.45;
          bv.filamentMat.emissiveIntensity = 0.35 + warnBlink * 0.5;
          bv.mesh.scale.setScalar(1.0);
        }
      }

      this.failLockClampGroup.visible = Boolean(state.pedestal.lockClampVisible);

      // Gentle 0.24 rad/s showcase rotation during AIMING/PROPAGATING; aligns forward cleanly on win/fail!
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
          const targetWorld = new THREE.Vector3(rVis.layout.x, rVis.layout.y + 0.72, rVis.layout.z + 0.14);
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
        this.grandPrizeBoxGroup.position.set(0, 0.52, -0.02);
        this.grandPrizeBoxGroup.scale.setScalar(1.0);
        this.grandPrizeLidPivot.rotation.x = 0.0;
        this.brassLatchPivot.rotation.x = 0.0;
      } else {
        const swell = 1.0 + state.pedestal.swellRatio * 0.18;
        const bounce = allStandingReady ? Math.abs(Math.sin(elapsed * 7.5)) * 0.07 : 0;
        const rattleX = state.pedestal.lockRattle ? Math.sin(elapsed * 26) * 0.05 : 0;
        this.grandPrizeBoxGroup.position.set(rattleX, 0.52 + bounce, -0.02);
        this.grandPrizeBoxGroup.scale.set(swell, swell + bounce * 0.35, swell);
        // Slightly ajar (-0.28 rad) by default leaking golden treasure light; -0.52 rad when UNLOCKED_READY!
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
            pv.mesh.position.y += Math.sin(t * Math.PI) * 2.15;
            pv.mesh.scale.setScalar(0.35 + 0.65 * t);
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
          fb.mesh.position.y += Math.sin(fb.t * Math.PI) * 0.85;
          const sc = 1.0 + Math.sin(fb.t * Math.PI) * 0.6;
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

      // 6. Dynamic True-3D Perspective Camera Parallax enhanced across 4 depth layers
      this.actionDolly = Math.max(0, this.actionDolly - stepDt * 0.9);
      const targetCamX = this.camBase.x + this.pointerParallax.x * 1.24;
      const targetCamY = this.camBase.y - this.pointerParallax.y * 0.55 + Math.sin(elapsed * 0.7) * 0.04;
      const targetCamZ = this.camBase.z - this.actionDolly * 0.65 - Math.abs(this.pointerParallax.x) * 0.25;

      this.camCurrentPos.x += (targetCamX - this.camCurrentPos.x) * Math.min(1, stepDt * 6.5);
      this.camCurrentPos.y += (targetCamY - this.camCurrentPos.y) * Math.min(1, stepDt * 6.5);
      this.camCurrentPos.z += (targetCamZ - this.camCurrentPos.z) * Math.min(1, stepDt * 5.0);

      const lookTargetX = this.camLookBase.x + this.pointerParallax.x * 0.42;
      const lookTargetY = this.camLookBase.y + this.pointerParallax.y * 0.24;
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
        ? Math.min(68, Math.max(44, 44 * (1.38 / Math.max(0.62, aspect))))
        : 44;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }
  }

  global.BanquetWorld = BanquetWorld;
})(window);

/* ============================================================================
 * 【3D品質仕様 完了条件：全マテリアル素材名・使用マップ対応表】
 * シーン内の全マテリアル（通常Mesh用・InstancedMesh専用・Sprite専用・クローン動的発光材・IBL背景材）を網羅：
 *
 * 1.  mat_tatami_floor             : 宴会場の祝儀敷き畳・金糸菱文様縁床 (1024x1024) | map, normalMap, roughnessMap
 * 2.  mat_kohaku_maku              : 舞台前面・側面の立体襞付き紅白幕・金茶組紐 (1024x512) | map, normalMap, roughnessMap
 * 3.  mat_snow_garden_ground       : 窓外の月夜雪・濃苔の起伏庭園地形 (1024x1024) | map, normalMap, roughnessMap
 * 4.  mat_hinoki_wood              : 檜ステージ床・面取り角柱・鴨居敷居・障子組子 (512x512) | map, normalMap, roughnessMap
 * 5.  mat_dark_keyaki_wood         : 濃欅の上框・座卓・抽選機台座・前景梁・お盆 (512x512) | map, normalMap, roughnessMap
 * 6.  mat_rafter_instanced_wood    : 天井垂木・軒先化粧垂木・欄間格子 InstancedMesh専用 (512x512) | map, normalMap, roughnessMap
 * 7.  mat_banquet_brocade          : 緋毛氈・金襴ステージ布・景品下段台座・卓ランナー (512x512) | map, normalMap, roughnessMap
 * 8.  mat_zabuton_instanced_cloth  : 参加者座布団 InstancedMesh専用 (512x512) | map, normalMap, roughnessMap
 * 9.  mat_urushi_lacquer           : 一等玉手箱・上段回転盤・金屏風縁の濃紅溜塗り本漆＆金蒔絵 (512x512) | map, normalMap, roughnessMap
 * 10. mat_gold_byobu               : 舞台左右4曲1双金屏風・金箔化粧箱の金箔押し砂子霞 (512x512) | map, normalMap, roughnessMap
 * 11. mat_brushed_brass            : 抽選機真鍮枠・オープン樋レール・隅金具・フットライト (512x512) | map, normalMap, roughnessMap
 * 12. mat_gold_trophy              : 黄金招き猫トロフィー・末広金扇子・立体布リボンの高反射金 (512x512) | map, normalMap, roughnessMap
 * 13. mat_brushed_steel            : 磁石先端ポールシュー・フライング封鎖クランプ鎖金具 (512x512) | map, normalMap, roughnessMap
 * 14. mat_magnet_red_metal         : 幅広U字磁石の深紅塗装金属アーチ (512x512) | map, normalMap, roughnessMap
 * 15. mat_glass_dome               : 正面クリア・フレネル調ガラス抽選ドーム (512x512) | map, alphaMap, normalMap, roughnessMap
 * 16. mat_plaster_wall             : 会場左右の漆喰壁・築地塀白壁 (512x512) | map, normalMap, roughnessMap
 * 17. mat_granite_stone            : 庭園の雪見灯籠・柱根巻礎石の御影石 (512x512) | map, normalMap, roughnessMap
 * 18. mat_stepping_stone_instanced : 洲浜池畔景石・飛石 InstancedMesh専用 (512x512) | map, normalMap, roughnessMap
 * 19. mat_pond_water               : 洲浜型池の濃紺鏡面水面（動的波法線 512x512） | map, normalMap, roughnessMap
 * 20. mat_vermilion_bridge         : 庭園の朱塗り木製太鼓橋・紅白鉢巻赤布材 (512x512) | map, normalMap, roughnessMap
 * 21. mat_kawara_roof              : 軒先瓦庇・築地塀瓦・遠景温泉宿屋根の燻し瓦材 (512x512) | map, normalMap, roughnessMap
 * 22. mat_washi_shoji              : 障子・熨斗紙・手前湯呑み・雪見灯籠火袋の手漉き和紙 (512x512) | map, bumpMap, roughnessMap, emissiveMap
 * 23. mat_chochin_lantern          : 竹ひご横縞リブ入り宴会吊り提灯和紙材（朱・紅白クローン含む 512x512） | map, bumpMap, roughnessMap, emissiveMap
 * 24. mat_stage_lantern_0..3       : 段階進行4連提灯の個別発光リブ和紙材 (512x512) | map, bumpMap, roughnessMap, emissiveMap
 * 25. mat_lantern_halo_sprite      : 全点灯提灯・灯籠・月暈の加算合成暖色グローハロー Sprite専用 (256x256) | map
 * 26. mat_guest_skin_0..3          : 参加者の肌4色バリエーション（陶器クレイ微細質感 512x512） | map, normalMap, roughnessMap
 * 27. mat_guest_hair_0..3          : 参加者の髪4色（黒・栗・焦茶・銀混じり毛束異方性 512x512） | map, normalMap, roughnessMap
 * 28. mat_guest_kimono_0..5        : 伝統幾何学和柄6種の内側着物（麻の葉・市松・青海波・矢絣・梅小紋・亀甲 512x512） | map, normalMap, roughnessMap
 * 29. mat_guest_haori_0..5         : メンバー別6色ちりめん羽織・袂・帯結び布地 (512x512) | map, normalMap, roughnessMap
 * 30. mat_tabi_white               : 白足袋・半襟・紅白うちわ白地・水引白糸材 (512x512) | map, normalMap, roughnessMap
 * 31. mat_guest_eye_feature        : 参加者の艶黒瞳・可動立体眉（白磁マイクロ法線 512x512） | map, normalMap, roughnessMap
 * 32. mat_eye_highlight            : 瞳のキャッチライト白ハイライト点（直径0.024m） | map, emissiveMap
 * 33. mat_guest_cheek              : 参加者の桜色頬 (512x512) | map, normalMap, roughnessMap
 * 34. mat_teacup_instanced         : 座卓の陶器湯呑み（Lathe 18分割）InstancedMesh専用 (512x512) | map, normalMap, roughnessMap
 * 35. mat_green_tea_instanced      : 湯呑み内の緑茶水面ディスク InstancedMesh専用 (512x512) | map, normalMap, roughnessMap
 * 36. mat_mikan_instanced          : 座卓の扁平みかん果実 InstancedMesh専用 (512x512) | map, normalMap, roughnessMap
 * 37. mat_tokkuri_instanced        : 瓢箪型徳利・お猪口酒器 InstancedMesh専用 (512x512) | map, normalMap, roughnessMap
 * 38. mat_citrus_orange            : 手前特等席お盆のみかん果皮材 (512x512) | map, normalMap
 * 39. mat_melon_rind               : クラウンマスクメロンの立体網目コルク果皮 (512x512) | map, normalMap, roughnessMap
 * 40. mat_komodaru_straw           : 祝ミニ菰樽・雪吊り藁ぼっちの荒縄編み藁巻き (512x512) | map, normalMap, roughnessMap
 * 41. mat_pine_bark                : 庭園黒松5本のうねる主幹・枝の亀甲状樹皮 (512x512) | map, normalMap, roughnessMap
 * 42. mat_pine_foliage_core        : 黒松の棚枝濃緑コア＆松竹梅の松葉材 (512x512) | map, normalMap, roughnessMap
 * 43. mat_pine_foliage_cutout      : 黒松の放射松葉針束アルファカットアウト層 (512x512 RGBA) | map, normalMap, roughnessMap
 * 44. mat_snow_cap                 : 黒松棚枝・雪見灯籠笠・太鼓橋欄干・遠山尾根の月光冠雪材 (512x512) | map, normalMap, roughnessMap
 * 45. mat_bamboo_instanced         : 庭園左右の節付き青竹18本 InstancedMesh専用 (512x512) | map, normalMap, roughnessMap
 * 46. mat_distant_mountain_mid     : 遠景第1層の冬山稜線（z=-35m 濃紺藍） | map, roughnessMap
 * 47. mat_distant_mountain_far     : 遠景第2層の最遠雪山連峰（z=-47m 深藍） | map, roughnessMap
 * 48. mat_distant_window_glow      : 築地塀の向こうの老舗温泉宿・琥珀障子窓発光材 | map, bumpMap, emissiveMap
 * 49. mat_moon_disc                : 冬夜空の満月ディスク材 (256x256) | map
 * 50. mat_confetti_instanced       : 総取り祝賀紙吹雪120枚 InstancedMesh専用 (512x512) | map, bumpMap, roughnessMap
 * 51. mat_expectation_bulb         : フィラメント芯入り期待ガラス電球＆カード上部球（クローン含む） | map, normalMap, roughnessMap, emissiveMap
 * 52. mat_magnetic_aura            : 背面磁力リング・玉手箱内部金光・フィラメント・連鎖光球（クローン含む） | map, roughnessMap, emissiveMap
 * 53. mat_exit_guide_halo          : 排出口誘導リング発光材 (512x512) | map, roughnessMap, emissiveMap
 * 54. mat_prize_cream              : 三段ケーキ生クリームロゼット・太鼓革面 (512x512) | map, normalMap, roughnessMap
 * 55. mat_prize_crimson            : 艶苺・林檎・水引紅糸・赤首輪材 (512x512) | map, normalMap, roughnessMap
 * 56. mat_prize_emerald            : 果物葉・ヘタ・メロンT字蔓・手前緑茶材 (512x512) | map, normalMap, roughnessMap
 * 57. mat_lottery_ball_<motif>     : 抽選球15絵柄（各1024x1024 高視認太縁取り＋4色極バンド） | map, normalMap, roughnessMap, emissiveMap
 * 58. mat_card_tile_unlit_<motif>  : ビンゴカード未点灯絵マス15種 (各512x512) | map, normalMap, roughnessMap
 * 59. mat_card_tile_lit_<motif>    : ビンゴカード点灯絵マス15種 (各512x512) | map, normalMap, roughnessMap, emissiveMap
 * 60. mat_sky_gradient             : 冬夜空のグラデーション星天球 (512x512) | map
 * 61. mat_contact_ao               : 円形オブジェクト用ソフト接触影（256x256 MultiplyBlending） | map
 * 62. mat_rounded_rect_ao          : 角丸矩形オブジェクト用ソフト接触影（256x256 SDF MultiplyBlending） | map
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
 *   （`STATE_CHAIN_REACH`、起立1/3人、第1組の残り1マス `'daruma'` が巨大発光）させた後、2球目にその危険球 `'daruma'` を
 *   排出口 (0.0, -0.92) へドラッグして排出。
 * - 発火条件式：`grp.card.litCount === 2 && grp.card.remainingMotif === motif` → `grp.card.status === 'BINGO_RIVAL'`
 *   （実数値：`group[0]` の残り絵 `'daruma'` と排出絵 `'daruma'` が一致）
 * - 到達状態ID：`STATE_FAIL_STEAL`（自動補正なしの目標不成立状態：相手への横取り負け）
 * - 発生する構造変化：
 *   (1) 第1組のカードが3マス完成し、該当参加者が歓喜ジャンプ姿勢（`posture = 'JUMPING_WINNER'`）へ遷移する。
 *   (2) ステージ上の一等景品箱メッシュの所有権が `'RIVAL_0'` に変わり、自分の景品置き場ではなく第1組のテーブル上へ飛んで移動する（自分の獲得景品 `+0個`）。
 *   (3) 次に実行可能な操作が `['TAP_RETRY_STAGE']` のみに切り替わる。
 *
 * ■ ケース3（全組リーチ起立による期待最大値からの決め球排出＝総取り成功）
 * - 具体的入力値：第1段階にて `'ringo'` → `'tai'` → `'cake'` の3球を順に排出口 (0.0, -0.92) へドラッグして
 *   参加者3人全員をリーチ起立（`standingGuestCount === 3`、期待電球3/3全点灯、`lockState === 'UNLOCKED_READY'`）させた後、
 *   4球目に `'crown'` を排出口 (0.0, -0.92) へドラッグして排出。
 * - 発火条件式：`state.playerCard.status === 'BINGO_PLAYER' && state.standingGuestCount === state.totalGuestCount && state.pedestal.lockState === 'UNLOCKED_READY'`
 *   （実数値：`3 === 3` かつ `'UNLOCKED_READY'`）
 * - 到達状態ID：`STATE_WIN_JACKPOT`（目標成立状態：総取り大成功）
 * - 発生する構造変化：
 *   (1) 手前の自分のカードだけが黄金3マス完成し、起立していた参加者全員（3人）が一斉に足を跳ね上げるずっこけ姿勢（`posture = 'TOPPLING_ZUKOH'`）へ遷移する。
 *   (2) 立体景品メッシュ3個が新規生成されてステージから手前の景品置き場へ放物線飛行し、物理的な「景品の山」（`accumulatedPrizes.length: 0 -> 3`、第4段階まで進めると `3 -> 8 -> 16 -> 28個`）として積層されるとともに120枚の紙吹雪が舞う。
 *   (3) 次に実行可能な操作が次の段階（大きな会：8人）へ進む `['TAP_ADVANCE_STAGE']` に切り替わる。
 * ============================================================================ */
