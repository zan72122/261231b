(function (global) {
  'use strict';

  // Helper: create rounded rectangle ExtrudeGeometry (smooth beveled edges, zero raw BoxGeometry on hero parts)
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
    // Normalize UVs to world scale so procedural textures never stretch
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

  // Procedural studio/banquet PMREM environment map for metallic brass & ceramic reflections
  function buildBanquetPMREM(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x2a1c28);

    const domeGeo = new THREE.SphereGeometry(20, 24, 16);
    const domeMat = new THREE.MeshBasicMaterial({ color: 0x3b2620, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    const warmPanelMat = new THREE.MeshBasicMaterial({ color: 0xffd28a });
    const coolPanelMat = new THREE.MeshBasicMaterial({ color: 0x6c88c4 });
    const goldPanelMat = new THREE.MeshBasicMaterial({ color: 0xffae42 });

    const p1 = new THREE.Mesh(new THREE.SphereGeometry(3.2, 16, 12), warmPanelMat);
    p1.position.set(-6, 9, 7);
    envScene.add(p1);

    const p2 = new THREE.Mesh(new THREE.SphereGeometry(2.8, 16, 12), goldPanelMat);
    p2.position.set(7, 7, 6);
    envScene.add(p2);

    const p3 = new THREE.Mesh(new THREE.SphereGeometry(3.5, 16, 12), coolPanelMat);
    p3.position.set(0, 5, -11);
    envScene.add(p3);

    const rt = pmrem.fromScene(envScene, 0.04);
    renderer.setRenderTarget(null);
    pmrem.dispose();
    return rt.texture;
  }

  // Gradient twilight sky texture (512x512)
  function createTwilightSkyTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0.0, '#090d1f');
    g.addColorStop(0.36, '#182042');
    g.addColorStop(0.62, '#34244a');
    g.addColorStop(0.82, '#61343e');
    g.addColorStop(1.0, '#2a1a28');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle winter twilight stars near zenith
    ctx.fillStyle = 'rgba(255, 246, 220, 0.65)';
    for (let i = 0; i < 65; i++) {
      const sx = ((i * 97) % 500) + 6;
      const sy = ((i * 53) % 210) + 8;
      const sr = (i % 3 === 0) ? 1.6 : 1.0;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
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
      this.renderer.toneMappingExposure = 1.06;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x171226);
      this.scene.fog = new THREE.FogExp2(0x1a1428, 0.019);

      this.camera = new THREE.PerspectiveCamera(44, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 110);
      this.camBase = new THREE.Vector3(0, 4.35, 8.25);
      this.camLookBase = new THREE.Vector3(0, 1.65, -0.75);
      this.camCurrentPos = this.camBase.clone();
      this.camCurrentLook = this.camLookBase.clone();
      this.pointerParallax = { x: 0, y: 0 };
      this.actionDolly = 0;

      this.texLib = global.BanquetTextures.buildTextureLibrary();
      this.envMap = buildBanquetPMREM(this.renderer);
      this.scene.environment = this.envMap;

      // Central registry of all scene materials (documented in trailing correspondence table)
      this.materials = {};
      this._initMaterials();

      // Coordinates of key interactive 3D anchors
      this.domeCenter = new THREE.Vector3(-1.32, 2.72, -2.15);
      this.domeWorldRadius = 1.18;
      this.trayWorldPos = new THREE.Vector3(-0.22, 1.38, -1.25);
      this.pedestalWorldPos = new THREE.Vector3(1.82, 1.18, -2.12);
      this.prizeMountainOrigin = new THREE.Vector3(2.58, 0.14, 4.05);
      this.playerCardOrigin = new THREE.Vector3(-1.22, 1.12, 4.42);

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
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: T.tatamiFloor.roughnessMap,
        roughness: 0.82,
        metalness: 0.04
      });

      this.materials.mat_hinoki_wood = new THREE.MeshStandardMaterial({
        map: T.hinokiWood.map,
        normalMap: T.hinokiWood.normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughnessMap: T.hinokiWood.roughnessMap,
        roughness: 0.54,
        metalness: 0.06
      });

      this.materials.mat_dark_keyaki_wood = new THREE.MeshStandardMaterial({
        map: T.darkKeyakiWood.map,
        normalMap: T.darkKeyakiWood.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: T.darkKeyakiWood.roughnessMap,
        roughness: 0.44,
        metalness: 0.08
      });

      // Dedicated InstancedMesh materials (never shared with regular Mesh in Three.js r128)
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
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughnessMap: T.banquetBrocade.roughnessMap,
        roughness: 0.76,
        metalness: 0.14
      });

      this.materials.mat_zabuton_instanced_cloth = new THREE.MeshStandardMaterial({
        map: T.banquetBrocade.map,
        normalMap: T.banquetBrocade.normalMap,
        roughnessMap: T.banquetBrocade.roughnessMap,
        roughness: 0.78,
        metalness: 0.10
      });

      this.materials.mat_brushed_brass = new THREE.MeshStandardMaterial({
        map: T.brushedBrass.map,
        normalMap: T.brushedBrass.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: T.brushedBrass.roughnessMap,
        roughness: 0.27,
        metalness: 0.86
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
        roughness: 0.30,
        metalness: 0.58
      });

      this.materials.mat_glass_dome = new THREE.MeshStandardMaterial({
        color: 0xdff2ff,
        map: T.organicWeave.map,
        normalMap: T.ceramicMicro.normalMap,
        normalScale: new THREE.Vector2(0.15, 0.15),
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.08,
        metalness: 0.18,
        transparent: true,
        opacity: 0.22,
        depthWrite: false
      });

      this.materials.mat_plaster_wall = new THREE.MeshStandardMaterial({
        map: T.plasterWall.map,
        normalMap: T.plasterWall.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: T.plasterWall.roughnessMap,
        roughness: 0.86,
        metalness: 0.02
      });

      this.materials.mat_snow_garden_ground = new THREE.MeshStandardMaterial({
        map: T.snowGardenFloor.map,
        normalMap: T.snowGardenFloor.normalMap,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: T.snowGardenFloor.roughnessMap,
        roughness: 0.78,
        metalness: 0.03
      });

      this.materials.mat_granite_stone = new THREE.MeshStandardMaterial({
        map: T.graniteStone.map,
        normalMap: T.graniteStone.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: T.graniteStone.roughnessMap,
        roughness: 0.76,
        metalness: 0.05
      });

      this.materials.mat_stepping_stone_instanced = new THREE.MeshStandardMaterial({
        map: T.graniteStone.map,
        normalMap: T.graniteStone.normalMap,
        roughnessMap: T.graniteStone.roughnessMap,
        roughness: 0.76,
        metalness: 0.05
      });

      this.materials.mat_pond_water = new THREE.MeshStandardMaterial({
        map: T.pondWater.map,
        normalMap: T.pondWater.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: T.pondWater.roughnessMap,
        roughness: 0.12,
        metalness: 0.38
      });

      this.materials.mat_washi_shoji = new THREE.MeshStandardMaterial({
        map: T.washiPaper.map,
        bumpMap: T.washiPaper.bumpMap,
        bumpScale: 0.02,
        roughnessMap: T.washiPaper.roughnessMap,
        roughness: 0.84,
        metalness: 0.02,
        emissive: new THREE.Color(0x3a2614),
        emissiveMap: T.washiPaper.map,
        emissiveIntensity: 0.45
      });

      this.materials.mat_chochin_lantern = new THREE.MeshStandardMaterial({
        color: 0xffe4b5,
        map: T.washiPaper.map,
        bumpMap: T.washiPaper.bumpMap,
        bumpScale: 0.02,
        roughnessMap: T.washiPaper.roughnessMap,
        roughness: 0.68,
        metalness: 0.04,
        emissive: new THREE.Color(0xff8c24),
        emissiveMap: T.washiPaper.map,
        emissiveIntensity: 0.85
      });

      this.materials.mat_guest_skin = new THREE.MeshStandardMaterial({
        color: 0xf7c59f,
        map: T.organicWeave.map,
        normalMap: T.organicWeave.normalMap,
        normalScale: new THREE.Vector2(0.25, 0.25),
        roughnessMap: T.organicWeave.roughnessMap,
        roughness: 0.62,
        metalness: 0.02
      });

      this.materials.mat_guest_hair = new THREE.MeshStandardMaterial({
        color: 0x362018,
        map: T.organicWeave.map,
        normalMap: T.organicWeave.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: T.organicWeave.roughnessMap,
        roughness: 0.56,
        metalness: 0.05
      });

      this.materials.mat_guest_eye_feature = new THREE.MeshStandardMaterial({
        color: 0x1c1518,
        map: T.organicWeave.map,
        normalMap: T.ceramicMicro.normalMap,
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.18,
        metalness: 0.08
      });

      this.materials.mat_guest_cheek = new THREE.MeshStandardMaterial({
        color: 0xf06575,
        map: T.organicWeave.map,
        normalMap: T.organicWeave.normalMap,
        roughnessMap: T.organicWeave.roughnessMap,
        roughness: 0.66,
        metalness: 0.02
      });

      // 6 rich saturated kimono/haori colors for the 6 banquet groups
      const outfitPalette = [0x22578a, 0x2b7a4b, 0x7c3268, 0xb85d19, 0x1f6f78, 0x9e2a3a];
      this.guestOutfitMats = [];
      for (let i = 0; i < outfitPalette.length; i++) {
        const m = new THREE.MeshStandardMaterial({
          color: outfitPalette[i],
          map: T.organicWeave.map,
          normalMap: T.organicWeave.normalMap,
          normalScale: new THREE.Vector2(0.65, 0.65),
          roughnessMap: T.organicWeave.roughnessMap,
          roughness: 0.72,
          metalness: 0.06
        });
        this.materials['mat_guest_outfit_' + i] = m;
        this.guestOutfitMats.push(m);
      }

      this.materials.mat_teacup_instanced = new THREE.MeshStandardMaterial({
        map: T.organicWeave.map,
        normalMap: T.ceramicMicro.normalMap,
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.25,
        metalness: 0.08
      });

      this.materials.mat_pine_instanced = new THREE.MeshStandardMaterial({
        map: T.organicWeave.map,
        normalMap: T.organicWeave.normalMap,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: T.organicWeave.roughnessMap,
        roughness: 0.78,
        metalness: 0.03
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
        roughness: 0.22,
        metalness: 0.12,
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
        emissiveIntensity: 1.15,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false
      });

      this.materials.mat_prize_cream = new THREE.MeshStandardMaterial({
        color: 0xfff3dc,
        map: T.organicWeave.map,
        normalMap: T.ceramicMicro.normalMap,
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.42,
        metalness: 0.04
      });

      this.materials.mat_prize_crimson = new THREE.MeshStandardMaterial({
        color: 0xd62834,
        map: T.organicWeave.map,
        normalMap: T.ceramicMicro.normalMap,
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.28,
        metalness: 0.12
      });

      this.materials.mat_prize_emerald = new THREE.MeshStandardMaterial({
        color: 0x2b9348,
        map: T.organicWeave.map,
        normalMap: T.ceramicMicro.normalMap,
        roughnessMap: T.ceramicMicro.roughnessMap,
        roughness: 0.32,
        metalness: 0.14
      });

      // Contact AO multiply material (toneMapped: false & fog: false under ACESFilmicToneMapping!)
      this.materials.mat_contact_ao = new THREE.MeshBasicMaterial({
        map: T.contactAO,
        transparent: true,
        opacity: 0.78,
        blending: THREE.MultiplyBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false
      });

      // Ceramic picture ball & card tile materials for all 15 motifs
      this.ballMaterials = {};
      this.tileUnlitMaterials = {};
      this.tileLitMaterials = {};
      for (let i = 0; i < T.MOTIF_LIST.length; i++) {
        const m = T.MOTIF_LIST[i];
        const bm = new THREE.MeshStandardMaterial({
          map: T.motifBalls[m].map,
          normalMap: T.motifBalls[m].normalMap,
          normalScale: new THREE.Vector2(0.35, 0.35),
          roughnessMap: T.motifBalls[m].roughnessMap,
          roughness: 0.20,
          metalness: 0.08,
          emissive: new THREE.Color(m === 'crown' ? 0x3b2500 : 0x120a04),
          emissiveMap: T.motifBalls[m].map,
          emissiveIntensity: m === 'crown' ? 0.32 : 0.10
        });
        this.ballMaterials[m] = bm;
        this.materials['mat_lottery_ball_' + m] = bm;

        const tum = new THREE.MeshStandardMaterial({
          map: T.motifTilesUnlit[m].map,
          normalMap: T.motifTilesUnlit[m].normalMap,
          normalScale: new THREE.Vector2(0.3, 0.3),
          roughnessMap: T.motifTilesUnlit[m].roughnessMap,
          roughness: 0.36,
          metalness: 0.05
        });
        this.tileUnlitMaterials[m] = tum;
        this.materials['mat_card_tile_unlit_' + m] = tum;

        const tlm = new THREE.MeshStandardMaterial({
          map: T.motifTilesLit[m].map,
          normalMap: T.motifTilesLit[m].normalMap,
          normalScale: new THREE.Vector2(0.3, 0.3),
          roughnessMap: T.motifTilesLit[m].roughnessMap,
          roughness: 0.24,
          metalness: 0.10,
          emissive: new THREE.Color(0xffb72b),
          emissiveMap: T.motifTilesLit[m].map,
          emissiveIntensity: 0.52
        });
        this.tileLitMaterials[m] = tlm;
        this.materials['mat_card_tile_lit_' + m] = tlm;
      }
    }

    _addContactAO(parent, x, y, z, scaleX, scaleZ) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.materials.mat_contact_ao);
      plane.rotation.x = -Math.PI * 0.5;
      plane.position.set(x, y + 0.006, z);
      plane.scale.set(scaleX, scaleZ, 1);
      plane.renderOrder = 1;
      parent.add(plane);
      return plane;
    }

    _initLighting() {
      const hemi = new THREE.HemisphereLight(0xffe6bd, 0x2d223b, 0.55);
      this.scene.add(hemi);

      // Primary warm banquet ceiling light with soft shadows
      this.keyLight = new THREE.DirectionalLight(0xffdfad, 1.18);
      this.keyLight.position.set(4.5, 9.5, 5.5);
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.width = 2048;
      this.keyLight.shadow.mapSize.height = 2048;
      this.keyLight.shadow.camera.near = 1.0;
      this.keyLight.shadow.camera.far = 28.0;
      this.keyLight.shadow.camera.left = -8.5;
      this.keyLight.shadow.camera.right = 8.5;
      this.keyLight.shadow.camera.top = 8.5;
      this.keyLight.shadow.camera.bottom = -8.5;
      this.keyLight.shadow.bias = -0.0005;
      this.scene.add(this.keyLight);

      // Cool moonlight rim from exterior snow garden
      const gardenMoon = new THREE.DirectionalLight(0x7ca2f0, 0.42);
      gardenMoon.position.set(-3.0, 6.0, -12.0);
      this.scene.add(gardenMoon);

      // Warm stage spotlight accent
      this.stageGlowLight = new THREE.PointLight(0xffb44c, 0.95, 14, 1.6);
      this.stageGlowLight.position.set(0.2, 3.8, -1.0);
      this.scene.add(this.stageGlowLight);

      // Foreground warm player table light
      const fgLight = new THREE.PointLight(0xffd28c, 0.65, 9, 1.6);
      fgLight.position.set(0.6, 3.1, 5.4);
      this.scene.add(fgLight);
    }

    _buildArchitectureAndGarden() {
      // 1. Gradient Twilight Sky Sphere
      const skyDome = new THREE.Mesh(
        new THREE.SphereGeometry(56, 32, 24),
        this.materials.mat_sky_gradient
      );
      this.scene.add(skyDome);

      // 2. Main Banquet Tatami Floor (1024x1024 procedural PBR)
      const floorGeo = new THREE.PlaneGeometry(14.5, 11.5);
      const floor = new THREE.Mesh(floorGeo, this.materials.mat_tatami_floor);
      floor.rotation.x = -Math.PI * 0.5;
      floor.position.set(0, 0, 1.2);
      floor.receiveShadow = true;
      this.scene.add(floor);

      // Engawa wooden veranda strip at rear (-4.4m)
      const engawa = new THREE.Mesh(
        createBeveledRectGeo(14.6, 0.14, 1.4, 0.04, 0.02, 3),
        this.materials.mat_hinoki_wood
      );
      engawa.position.set(0, 0.02, -4.45);
      engawa.receiveShadow = true;
      this.scene.add(engawa);

      // Side Shikkui Plaster Walls & Kohaku Festive Drapes
      const leftWall = new THREE.Mesh(
        createBeveledRectGeo(0.35, 6.2, 12.2, 0.05, 0.02, 2),
        this.materials.mat_plaster_wall
      );
      leftWall.position.set(-7.1, 3.0, 1.0);
      leftWall.receiveShadow = true;
      this.scene.add(leftWall);

      const rightWall = new THREE.Mesh(
        createBeveledRectGeo(0.35, 6.2, 12.2, 0.05, 0.02, 2),
        this.materials.mat_plaster_wall
      );
      rightWall.position.set(7.1, 3.0, 1.0);
      rightWall.receiveShadow = true;
      this.scene.add(rightWall);

      // Crimson brocade celebratory wall wainscoting along left & right walls
      const leftDrape = new THREE.Mesh(
        createBeveledRectGeo(0.16, 1.75, 11.4, 0.04, 0.02, 2),
        this.materials.mat_banquet_brocade
      );
      leftDrape.position.set(-6.86, 0.92, 1.0);
      leftDrape.receiveShadow = true;
      this.scene.add(leftDrape);

      const rightDrape = new THREE.Mesh(
        createBeveledRectGeo(0.16, 1.75, 11.4, 0.04, 0.02, 2),
        this.materials.mat_banquet_brocade
      );
      rightDrape.position.set(6.86, 0.92, 1.0);
      rightDrape.receiveShadow = true;
      this.scene.add(rightDrape);

      // Rear Shoji Sliding Screens (parted wide open in center to frame the evening garden!)
      const shojiOffsets = [-5.35, -3.75, 3.75, 5.35];
      for (let i = 0; i < shojiOffsets.length; i++) {
        const sx = shojiOffsets[i];
        const frame = new THREE.Mesh(
          createBeveledRectGeo(1.55, 3.85, 0.10, 0.03, 0.015, 2),
          this.materials.mat_hinoki_wood
        );
        frame.position.set(sx, 1.95, -4.15);
        frame.castShadow = true;
        this.scene.add(frame);

        const paper = new THREE.Mesh(
          new THREE.PlaneGeometry(1.36, 3.55),
          this.materials.mat_washi_shoji
        );
        paper.position.set(sx, 1.95, -4.08);
        this.scene.add(paper);
      }

      // Overhead stage lintel beam & pillars
      const pillarPositions = [[-6.7, 1.2], [-6.7, -3.9], [6.7, 1.2], [6.7, -3.9], [-2.95, -4.1], [2.95, -4.1]];
      const pillarGeo = new THREE.CylinderGeometry(0.16, 0.17, 5.8, 20);
      for (let i = 0; i < pillarPositions.length; i++) {
        const p = new THREE.Mesh(pillarGeo, this.materials.mat_hinoki_wood);
        p.position.set(pillarPositions[i][0], 2.9, pillarPositions[i][1]);
        p.castShadow = true;
        p.receiveShadow = true;
        this.scene.add(p);
      }

      const stageTopBeam = new THREE.Mesh(
        createBeveledRectGeo(13.8, 0.34, 0.36, 0.06, 0.03, 3),
        this.materials.mat_dark_keyaki_wood
      );
      stageTopBeam.position.set(0, 4.72, -2.15);
      stageTopBeam.castShadow = true;
      this.scene.add(stageTopBeam);

      // InstancedMesh 1: Ceiling rafters & shoji muntin lattice bars (36 instances)
      const rafterGeo = createBeveledRectGeo(0.14, 0.16, 11.2, 0.02, 0.01, 2);
      const rafterCount = 26;
      const rafterInst = new THREE.InstancedMesh(rafterGeo, this.materials.mat_rafter_instanced_wood, rafterCount);
      const dummy = new THREE.Object3D();
      const tint = new THREE.Color();
      let rIdx = 0;
      for (let i = 0; i < 14; i++) {
        dummy.position.set(-6.2 + i * 0.95, 5.55, 1.0);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        rafterInst.setMatrixAt(rIdx, dummy.matrix);
        tint.setHSL(0.07, 0.45, 0.45 + (i % 3) * 0.04);
        rafterInst.setColorAt(rIdx, tint);
        rIdx++;
      }
      for (let i = 0; i < 12; i++) {
        const side = i < 6 ? -1 : 1;
        const row = i % 6;
        dummy.position.set(side * 4.55, 0.65 + row * 0.54, -4.06);
        dummy.rotation.set(0, Math.PI * 0.5, 0);
        dummy.scale.set(0.45, 0.35, 0.28);
        dummy.updateMatrix();
        rafterInst.setMatrixAt(rIdx, dummy.matrix);
        tint.setRGB(0.88, 0.72, 0.54);
        rafterInst.setColorAt(rIdx, tint);
        rIdx++;
      }
      rafterInst.instanceMatrix.needsUpdate = true;
      if (rafterInst.instanceColor) rafterInst.instanceColor.needsUpdate = true;
      this.scene.add(rafterInst);

      // 4 Stage Progress Chochin Lanterns hanging from stageTopBeam (represent Stages 1..4 without digits!)
      const lanternLathePts = [];
      for (let k = 0; k <= 14; k++) {
        const t = k / 14;
        const ang = t * Math.PI;
        const rad = 0.07 + Math.sin(ang) * 0.17;
        const ly = -0.22 + t * 0.44;
        lanternLathePts.push(new THREE.Vector2(rad, ly));
      }
      const lanternGeo = new THREE.LatheGeometry(lanternLathePts, 24);
      const capGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.05, 18);

      for (let s = 0; s < 4; s++) {
        const lg = new THREE.Group();
        const lx = -1.65 + s * 1.10;
        lg.position.set(lx, 4.22, -2.15);

        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.34, 8), this.materials.mat_brushed_brass);
        cord.position.y = 0.30;
        lg.add(cord);

        const lMat = this.materials.mat_chochin_lantern.clone();
        this.materials['mat_stage_lantern_' + s] = lMat;
        const body = new THREE.Mesh(lanternGeo, lMat);
        lg.add(body);

        const topCap = new THREE.Mesh(capGeo, this.materials.mat_dark_keyaki_wood);
        topCap.position.y = 0.22;
        lg.add(topCap);

        const botCap = new THREE.Mesh(capGeo, this.materials.mat_dark_keyaki_wood);
        botCap.position.y = -0.22;
        lg.add(botCap);

        this.scene.add(lg);
        this.stageLanternVisuals.push({ group: lg, mat: lMat, body: body });
      }

      // --- Exterior Evening Snow & Pond Garden (z = -5.2 .. -22.0) ---
      const gardenGround = new THREE.Mesh(
        new THREE.PlaneGeometry(38, 22),
        this.materials.mat_snow_garden_ground
      );
      gardenGround.rotation.x = -Math.PI * 0.5;
      gardenGround.position.set(0, -0.18, -14.5);
      gardenGround.receiveShadow = true;
      this.scene.add(gardenGround);

      // Rippling Garden Pond (512x512 animated water PBR)
      this.pondMesh = new THREE.Mesh(
        new THREE.CircleGeometry(4.8, 40),
        this.materials.mat_pond_water
      );
      this.pondMesh.rotation.x = -Math.PI * 0.5;
      this.pondMesh.scale.set(1.45, 0.82, 1);
      this.pondMesh.position.set(0.4, -0.13, -9.2);
      this.scene.add(this.pondMesh);

      // Granite Stone Toro Lantern beside the pond
      const toroGroup = new THREE.Group();
      toroGroup.position.set(-2.35, -0.16, -7.4);
      const toroPed = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.85, 16), this.materials.mat_granite_stone);
      toroPed.position.y = 0.42;
      toroGroup.add(toroPed);
      const toroBox = new THREE.Mesh(createBeveledRectGeo(0.36, 0.34, 0.36, 0.05, 0.02, 2), this.materials.mat_washi_shoji);
      toroBox.position.y = 1.0;
      toroGroup.add(toroBox);
      const toroRoof = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.32, 6), this.materials.mat_granite_stone);
      toroRoof.position.y = 1.32;
      toroGroup.add(toroRoof);
      const toroLight = new THREE.PointLight(0xffa94d, 0.65, 7, 1.8);
      toroLight.position.set(0, 1.0, 0.3);
      toroGroup.add(toroLight);
      this.scene.add(toroGroup);

      // InstancedMesh 2: Garden Granite Stepping Stones & Pond Rocks (32 instances)
      const rockGeo = new THREE.DodecahedronGeometry(0.32, 1);
      const rockInst = new THREE.InstancedMesh(rockGeo, this.materials.mat_stepping_stone_instanced, 32);
      for (let i = 0; i < 32; i++) {
        const ang = (i / 24) * Math.PI * 2;
        if (i < 24) {
          dummy.position.set(0.4 + Math.cos(ang) * 6.4, -0.10, -9.2 + Math.sin(ang) * 3.7);
          dummy.scale.set(1.2 + (i % 3) * 0.35, 0.55 + (i % 2) * 0.25, 1.0 + (i % 4) * 0.25);
        } else {
          const s = i - 24;
          dummy.position.set(-1.8 + s * 0.52, -0.14, -5.8 - (s % 2) * 0.42);
          dummy.scale.set(0.95, 0.25, 0.78);
        }
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.updateMatrix();
        rockInst.setMatrixAt(i, dummy.matrix);
        const shade = 0.72 + (i % 4) * 0.08;
        tint.setRGB(shade, shade * 1.02, shade * 1.08);
        rockInst.setColorAt(i, tint);
      }
      rockInst.instanceMatrix.needsUpdate = true;
      if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
      this.scene.add(rockInst);

      // InstancedMesh 3: Garden Pine Tree Foliage Clusters (36 instances)
      const pineGeo = new THREE.SphereGeometry(0.68, 18, 14);
      const pineInst = new THREE.InstancedMesh(pineGeo, this.materials.mat_pine_instanced, 36);
      const treeCenters = [[-5.2, -10.5], [-2.8, -13.2], [2.9, -12.6], [5.4, -10.2], [0.2, -15.5], [-6.5, -14.8]];
      for (let i = 0; i < 36; i++) {
        const tc = treeCenters[i % treeCenters.length];
        const tier = Math.floor(i / treeCenters.length);
        dummy.position.set(
          tc[0] + Math.cos(tier * 1.8) * (0.65 - tier * 0.07),
          0.65 + tier * 0.46,
          tc[1] + Math.sin(tier * 1.8) * 0.55
        );
        dummy.scale.set(1.35 - tier * 0.12, 0.58, 1.15 - tier * 0.10);
        dummy.rotation.set(0, tier * 0.5, 0);
        dummy.updateMatrix();
        pineInst.setMatrixAt(i, dummy.matrix);
        tint.setHSL(0.39, 0.42, 0.20 + (tier % 3) * 0.05);
        pineInst.setColorAt(i, tint);
      }
      pineInst.instanceMatrix.needsUpdate = true;
      if (pineInst.instanceColor) pineInst.instanceColor.needsUpdate = true;
      this.scene.add(pineInst);
    }

    _buildStageAndLotteryMachine() {
      // Elevated Stage Platform (y = 0 .. 1.15, z = -2.25)
      const stageDeck = new THREE.Mesh(
        createBeveledRectGeo(8.4, 1.15, 2.55, 0.12, 0.04, 4),
        this.materials.mat_hinoki_wood
      );
      stageDeck.position.set(0.2, 0.575, -2.25);
      stageDeck.castShadow = true;
      stageDeck.receiveShadow = true;
      this.scene.add(stageDeck);
      this._addContactAO(this.scene, 0.2, 0.0, -2.25, 8.9, 3.0);

      // Crimson & Gold Brocade Stage Runner
      const stageCloth = new THREE.Mesh(
        createBeveledRectGeo(7.6, 0.12, 2.25, 0.06, 0.02, 3),
        this.materials.mat_banquet_brocade
      );
      stageCloth.position.set(0.2, 1.14, -2.22);
      stageCloth.receiveShadow = true;
      this.scene.add(stageCloth);

      // Brass Front Moulding Trim
      const brassTrim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 8.2, 20),
        this.materials.mat_brushed_brass
      );
      brassTrim.rotation.z = Math.PI * 0.5;
      brassTrim.position.set(0.2, 1.14, -0.98);
      this.scene.add(brassTrim);

      // --- Hero Object 1: Rotary Garagara Glass-Dome Lottery Machine ---
      this.lotteryGroup = new THREE.Group();
      this.lotteryGroup.position.copy(this.domeCenter);
      this.scene.add(this.lotteryGroup);

      // Turned wooden cradle base (LatheGeometry + Beveled side pillars)
      const basePts = [
        new THREE.Vector2(0.0, -1.52),
        new THREE.Vector2(0.96, -1.52),
        new THREE.Vector2(0.92, -1.36),
        new THREE.Vector2(0.74, -1.24),
        new THREE.Vector2(0.68, -1.10),
        new THREE.Vector2(0.0, -1.10)
      ];
      const cradleBase = new THREE.Mesh(new THREE.LatheGeometry(basePts, 32), this.materials.mat_dark_keyaki_wood);
      cradleBase.castShadow = true;
      cradleBase.receiveShadow = true;
      this.lotteryGroup.add(cradleBase);
      this._addContactAO(this.scene, this.domeCenter.x, 1.19, this.domeCenter.z, 2.35, 2.1);

      // Left & right brass support arches holding the rotary dome
      for (let side = -1; side <= 1; side += 2) {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.11, 1.45, 20),
          this.materials.mat_dark_keyaki_wood
        );
        post.position.set(side * 1.24, -0.68, 0);
        post.castShadow = true;
        this.lotteryGroup.add(post);

        const hub = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.14, 0.16, 24),
          this.materials.mat_brushed_brass
        );
        hub.rotation.z = Math.PI * 0.5;
        hub.position.set(side * 1.24, 0, 0);
        this.lotteryGroup.add(hub);
      }

      // Rotating inner brass cage ring
      this.innerDrumWheel = new THREE.Group();
      const brassEquator = new THREE.Mesh(
        new THREE.TorusGeometry(this.domeWorldRadius * 0.99, 0.048, 20, 64),
        this.materials.mat_brushed_brass
      );
      this.innerDrumWheel.add(brassEquator);

      const meridianRing = new THREE.Mesh(
        new THREE.TorusGeometry(this.domeWorldRadius * 0.96, 0.032, 16, 56),
        this.materials.mat_brushed_brass
      );
      meridianRing.rotation.y = Math.PI * 0.5;
      this.innerDrumWheel.add(meridianRing);
      this.lotteryGroup.add(this.innerDrumWheel);

      // High-segment Transparent Glass Dome Shell
      this.glassDomeMesh = new THREE.Mesh(
        new THREE.SphereGeometry(this.domeWorldRadius, 48, 36),
        this.materials.mat_glass_dome
      );
      this.glassDomeMesh.renderOrder = 4;
      this.lotteryGroup.add(this.glassDomeMesh);

      // Golden Exit Pocket at bottom-front of dome (matches EXIT_POCKET (0, -0.92))
      this.exitPocketLocalPos = new THREE.Vector3(
        0,
        -0.92 * this.domeWorldRadius,
        0.52
      );
      const pocketRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.28, 0.055, 18, 36),
        this.materials.mat_brushed_brass
      );
      pocketRim.position.copy(this.exitPocketLocalPos);
      pocketRim.rotation.x = Math.PI * 0.22;
      this.lotteryGroup.add(pocketRim);

      // Glowing Exit Guide Halo (lights up whenever a ball is snapped to the magnet!)
      this.exitGuideHalo = new THREE.Mesh(
        new THREE.TorusGeometry(0.35, 0.035, 14, 36),
        this.materials.mat_magnetic_aura.clone()
      );
      this.materials.mat_exit_guide_halo = this.exitGuideHalo.material;
      this.exitGuideHalo.position.copy(this.exitPocketLocalPos);
      this.exitGuideHalo.rotation.x = Math.PI * 0.22;
      this.exitGuideHalo.visible = false;
      this.lotteryGroup.add(this.exitGuideHalo);

      // Curved Brass Chute leading from Exit Pocket to Wooden Catch Tray
      const chuteCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(this.domeCenter.x, this.domeCenter.y - 1.08, this.domeCenter.z + 0.52),
        new THREE.Vector3(this.domeCenter.x + 0.36, 1.48, this.domeCenter.z + 0.78),
        new THREE.Vector3(this.trayWorldPos.x - 0.22, this.trayWorldPos.y + 0.06, this.trayWorldPos.z)
      ]);
      this.chuteCurve = chuteCurve;
      const chuteMesh = new THREE.Mesh(
        new THREE.TubeGeometry(chuteCurve, 24, 0.12, 16, false),
        this.materials.mat_brushed_brass
      );
      chuteMesh.castShadow = true;
      this.scene.add(chuteMesh);

      // Turned Catch Tray Dish (LatheGeometry)
      const trayPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.42, 0.0),
        new THREE.Vector2(0.48, 0.14),
        new THREE.Vector2(0.43, 0.16),
        new THREE.Vector2(0.36, 0.05),
        new THREE.Vector2(0.0, 0.05)
      ];
      const trayDish = new THREE.Mesh(new THREE.LatheGeometry(trayPts, 32), this.materials.mat_dark_keyaki_wood);
      trayDish.position.set(this.trayWorldPos.x, 1.20, this.trayWorldPos.z);
      trayDish.castShadow = true;
      trayDish.receiveShadow = true;
      this.scene.add(trayDish);
      this._addContactAO(this.scene, this.trayWorldPos.x, 1.19, this.trayWorldPos.z, 1.05, 1.05);

      const trayFelt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.35, 0.03, 28),
        this.materials.mat_banquet_brocade
      );
      trayFelt.position.set(this.trayWorldPos.x, 1.25, this.trayWorldPos.z);
      this.scene.add(trayFelt);

      // --- 3D U-Shaped Horseshoe Magnet ---
      this.magnetGroup = new THREE.Group();
      const uCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.20, -0.18, 0),
        new THREE.Vector3(-0.20, 0.12, 0),
        new THREE.Vector3(-0.12, 0.28, 0),
        new THREE.Vector3(0.0, 0.33, 0),
        new THREE.Vector3(0.12, 0.28, 0),
        new THREE.Vector3(0.20, 0.12, 0),
        new THREE.Vector3(0.20, -0.18, 0)
      ]);
      const magnetArch = new THREE.Mesh(
        new THREE.TubeGeometry(uCurve, 28, 0.075, 16, false),
        this.materials.mat_magnet_red_metal
      );
      magnetArch.castShadow = true;
      this.magnetGroup.add(magnetArch);

      // Brushed steel pole tips
      const poleGeo = new THREE.CylinderGeometry(0.078, 0.078, 0.13, 20);
      const leftPole = new THREE.Mesh(poleGeo, this.materials.mat_brushed_steel);
      leftPole.position.set(-0.20, -0.22, 0);
      this.magnetGroup.add(leftPole);

      const rightPole = new THREE.Mesh(poleGeo, this.materials.mat_brushed_steel);
      rightPole.position.set(0.20, -0.22, 0);
      this.magnetGroup.add(rightPole);

      // Glowing magnetic field halo
      this.magnetHalo = new THREE.Mesh(
        new THREE.RingGeometry(0.22, 0.34, 32),
        this.materials.mat_magnetic_aura
      );
      this.magnetHalo.position.set(0, -0.10, -0.04);
      this.magnetGroup.add(this.magnetHalo);

      this.magnetGroup.position.set(-0.45, 0.45, this.domeWorldRadius + 0.16);
      this.magnetGroup.renderOrder = 6;
      this.lotteryGroup.add(this.magnetGroup);
    }

    _buildGrandPrizePedestal() {
      this.pedestalGroup = new THREE.Group();
      this.pedestalGroup.position.copy(this.pedestalWorldPos);
      this.scene.add(this.pedestalGroup);
      this._addContactAO(this.scene, this.pedestalWorldPos.x, 1.19, this.pedestalWorldPos.z, 2.5, 2.1);

      // Stepped Circular Dais (LatheGeometry)
      const daisPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(1.06, 0.0),
        new THREE.Vector2(1.02, 0.22),
        new THREE.Vector2(0.84, 0.26),
        new THREE.Vector2(0.80, 0.48),
        new THREE.Vector2(0.0, 0.48)
      ];
      const daisMesh = new THREE.Mesh(new THREE.LatheGeometry(daisPts, 36), this.materials.mat_banquet_brocade);
      daisMesh.castShadow = true;
      daisMesh.receiveShadow = true;
      this.pedestalGroup.add(daisMesh);

      const daisBrassRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.82, 0.035, 14, 48),
        this.materials.mat_brushed_brass
      );
      daisBrassRing.rotation.x = Math.PI * 0.5;
      daisBrassRing.position.y = 0.48;
      this.pedestalGroup.add(daisBrassRing);

      // Container for dynamic 3..6 Expectation Glass Bulbs
      this.bulbsContainer = new THREE.Group();
      this.pedestalGroup.add(this.bulbsContainer);

      // Grand Prize Treasure Gift Box (swells with expectation & unlocks when all guests stand!)
      this.grandPrizeBoxGroup = new THREE.Group();
      this.grandPrizeBoxGroup.position.set(0, 0.88, 0);
      this.pedestalGroup.add(this.grandPrizeBoxGroup);

      const boxBody = new THREE.Mesh(
        createBeveledRectGeo(0.92, 0.68, 0.78, 0.09, 0.04, 4),
        this.materials.mat_prize_crimson
      );
      boxBody.castShadow = true;
      this.grandPrizeBoxGroup.add(boxBody);

      // Crossed golden ribbons on box body
      const vRibbon1 = new THREE.Mesh(
        createBeveledRectGeo(0.16, 0.70, 0.82, 0.02, 0.01, 2),
        this.materials.mat_brushed_brass
      );
      this.grandPrizeBoxGroup.add(vRibbon1);

      const vRibbon2 = new THREE.Mesh(
        createBeveledRectGeo(0.96, 0.70, 0.16, 0.02, 0.01, 2),
        this.materials.mat_brushed_brass
      );
      this.grandPrizeBoxGroup.add(vRibbon2);

      // Articulated Hinged Lid + Giant 3D Ribbon Bow
      this.grandPrizeLidPivot = new THREE.Group();
      this.grandPrizeLidPivot.position.set(0, 0.34, -0.38);
      this.grandPrizeBoxGroup.add(this.grandPrizeLidPivot);

      const lidMesh = new THREE.Mesh(
        createBeveledRectGeo(0.98, 0.18, 0.84, 0.07, 0.03, 3),
        this.materials.mat_prize_crimson
      );
      lidMesh.position.set(0, 0.08, 0.38);
      lidMesh.castShadow = true;
      this.grandPrizeLidPivot.add(lidMesh);

      const bowMesh = new THREE.Mesh(
        new THREE.TorusKnotGeometry(0.19, 0.055, 64, 14, 2, 3),
        this.materials.mat_brushed_brass
      );
      bowMesh.position.set(0, 0.28, 0.38);
      bowMesh.scale.set(1.25, 0.75, 0.9);
      this.grandPrizeLidPivot.add(bowMesh);

      // Articulated Brass Latch Bar on front of box (lifts up when UNLOCKED_READY)
      this.brassLatchPivot = new THREE.Group();
      this.brassLatchPivot.position.set(0, 0.36, 0.42);
      this.grandPrizeBoxGroup.add(this.brassLatchPivot);

      const latchPlate = new THREE.Mesh(
        createBeveledRectGeo(0.26, 0.30, 0.06, 0.04, 0.015, 2),
        this.materials.mat_brushed_brass
      );
      latchPlate.position.set(0, -0.12, 0);
      this.brassLatchPivot.add(latchPlate);

      // Heavy Steel Clamp Bars (only snap shut visibly on STATE_FAIL_EARLY premature crown foul!)
      this.failLockClampGroup = new THREE.Group();
      const clampArch1 = new THREE.Mesh(
        createBeveledRectGeo(1.08, 0.84, 0.12, 0.06, 0.02, 2),
        this.materials.mat_brushed_steel
      );
      clampArch1.position.set(0, 0.06, 0.08);
      this.failLockClampGroup.add(clampArch1);

      const clampBarFront = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 1.12, 20),
        this.materials.mat_brushed_steel
      );
      clampBarFront.rotation.z = Math.PI * 0.5;
      clampBarFront.position.set(0, 0.12, 0.46);
      this.failLockClampGroup.add(clampBarFront);
      this.failLockClampGroup.visible = false;
      this.grandPrizeBoxGroup.add(this.failLockClampGroup);

      // Stage Preview Side Prizes around the pedestal (shows the stage's 3/5/8/12 prizes waiting to be swept!)
      this.stageBonusPrizesGroup = new THREE.Group();
      this.pedestalGroup.add(this.stageBonusPrizesGroup);
    }

    _buildForegroundPlayerZone() {
      // Foreground Player Oak Table Edge
      const fgTable = new THREE.Mesh(
        createBeveledRectGeo(2.65, 0.22, 1.35, 0.10, 0.04, 3),
        this.materials.mat_hinoki_wood
      );
      fgTable.position.set(this.playerCardOrigin.x, 0.52, this.playerCardOrigin.z + 0.22);
      fgTable.receiveShadow = true;
      fgTable.castShadow = true;
      this.scene.add(fgTable);
      this._addContactAO(this.scene, this.playerCardOrigin.x, 0.0, this.playerCardOrigin.z + 0.18, 2.9, 1.7);

      // Player's Oversized 3-Slot 3D Picture Bingo Card
      this.playerCardVisual = this._create3SlotBingoCardVisual(0.60, 0.18, true);
      this.playerCardVisual.group.position.copy(this.playerCardOrigin);
      this.playerCardVisual.group.rotation.x = -0.44;
      this.scene.add(this.playerCardVisual.group);

      // Foreground Crimson-Brocade Prize Mountain Cushion Platform (right foreground)
      const cushionPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(1.32, 0.0),
        new THREE.Vector2(1.38, 0.10),
        new THREE.Vector2(1.24, 0.18),
        new THREE.Vector2(0.0, 0.18)
      ];
      const prizePlatform = new THREE.Mesh(
        new THREE.LatheGeometry(cushionPts, 36),
        this.materials.mat_banquet_brocade
      );
      prizePlatform.position.set(this.prizeMountainOrigin.x, 0.0, this.prizeMountainOrigin.z);
      prizePlatform.receiveShadow = true;
      prizePlatform.castShadow = true;
      this.scene.add(prizePlatform);
      this._addContactAO(this.scene, this.prizeMountainOrigin.x, 0.0, this.prizeMountainOrigin.z, 2.95, 2.95);

      const platformRim = new THREE.Mesh(
        new THREE.TorusGeometry(1.28, 0.035, 14, 48),
        this.materials.mat_brushed_brass
      );
      platformRim.rotation.x = Math.PI * 0.5;
      platformRim.position.set(this.prizeMountainOrigin.x, 0.16, this.prizeMountainOrigin.z);
      this.scene.add(platformRim);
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

      // Brass trim rim on player card
      if (isPlayer) {
        const rim = new THREE.Mesh(
          createBeveledRectGeo(boardW + 0.08, boardH + 0.08, frameThickness * 0.7, 0.10, 0.02, 3),
          this.materials.mat_brushed_brass
        );
        rim.position.z = -0.02;
        group.add(rim);
      }

      const tiles = [];
      const tileGeo = createBeveledRectGeo(tileSize, tileSize, 0.06, 0.05, 0.015, 3);
      const lampGeo = new THREE.SphereGeometry(tileSize * 0.11, 16, 12);

      for (let s = 0; s < 3; s++) {
        const slotPivot = new THREE.Group();
        const sx = (s - 1) * (tileSize + gap);
        slotPivot.position.set(sx, 0, frameThickness * 0.5 + 0.025);
        group.add(slotPivot);

        const tileMesh = new THREE.Mesh(tileGeo, this.tileUnlitMaterials.mikan);
        tileMesh.castShadow = true;
        slotPivot.add(tileMesh);

        const lampMat = this.materials.mat_expectation_bulb.clone();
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

    _createChibiGuestVisual(groupIdx, memberIdx) {
      const root = new THREE.Group();
      const bodyPivot = new THREE.Group();
      root.add(bodyPivot);

      const outfitMat = this.guestOutfitMats[groupIdx % this.guestOutfitMats.length];

      // Smooth rounded kimono/haori torso (LatheGeometry)
      const torsoPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.24, 0.0),
        new THREE.Vector2(0.26, 0.18),
        new THREE.Vector2(0.21, 0.44),
        new THREE.Vector2(0.14, 0.54),
        new THREE.Vector2(0.0, 0.54)
      ];
      const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 24), outfitMat);
      torso.castShadow = true;
      torso.receiveShadow = true;
      bodyPivot.add(torso);

      // Golden festive sash / collar band
      const obi = new THREE.Mesh(
        new THREE.CylinderGeometry(0.235, 0.245, 0.10, 22),
        this.materials.mat_brushed_brass
      );
      obi.position.y = 0.20;
      bodyPivot.add(obi);

      // Articulated chibi legs (kick up comically during TOPPLING_ZUKOH pratfall!)
      const legGeo = new THREE.CylinderGeometry(0.065, 0.058, 0.24, 14);
      this._roundEnds(bodyPivot);
      const leftLeg = new THREE.Mesh(legGeo, this.materials.mat_guest_hair);
      leftLeg.position.set(-0.10, -0.08, 0.05);
      bodyPivot.add(leftLeg);

      const rightLeg = new THREE.Mesh(legGeo, this.materials.mat_guest_hair);
      rightLeg.position.set(0.10, -0.08, 0.05);
      bodyPivot.add(rightLeg);

      // Articulated left & right waving arms
      const armGeo = new THREE.CylinderGeometry(0.055, 0.048, 0.28, 14);
      const handGeo = new THREE.SphereGeometry(0.06, 14, 12);

      const leftArmPivot = new THREE.Group();
      leftArmPivot.position.set(-0.22, 0.44, 0);
      const leftArm = new THREE.Mesh(armGeo, outfitMat);
      leftArm.position.y = -0.11;
      leftArmPivot.add(leftArm);
      const leftHand = new THREE.Mesh(handGeo, this.materials.mat_guest_skin);
      leftHand.position.y = -0.25;
      leftArmPivot.add(leftHand);
      leftArmPivot.rotation.z = 0.35;
      bodyPivot.add(leftArmPivot);

      const rightArmPivot = new THREE.Group();
      rightArmPivot.position.set(0.22, 0.44, 0);
      const rightArm = new THREE.Mesh(armGeo, outfitMat);
      rightArm.position.y = -0.11;
      rightArmPivot.add(rightArm);
      const rightHand = new THREE.Mesh(handGeo, this.materials.mat_guest_skin);
      rightHand.position.y = -0.25;
      rightArmPivot.add(rightHand);
      rightArmPivot.rotation.z = -0.35;
      bodyPivot.add(rightArmPivot);

      // High-segment Chibi Head
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 0.74, 0);
      bodyPivot.add(headGroup);

      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 28, 22),
        this.materials.mat_guest_skin
      );
      head.castShadow = true;
      headGroup.add(head);

      // Hair cap & topknot / bob varieties
      const hairCap = new THREE.Mesh(
        new THREE.SphereGeometry(0.232, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
        this.materials.mat_guest_hair
      );
      hairCap.rotation.x = -0.22;
      headGroup.add(hairCap);

      if ((groupIdx + memberIdx) % 2 === 0) {
        const bun = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), this.materials.mat_guest_hair);
        bun.position.set(0, 0.23, -0.06);
        headGroup.add(bun);
      } else {
        // Festive golden party crown/hat cone
        const hat = new THREE.Mesh(new THREE.ConeGeometry(0.10, 0.20, 16), this.materials.mat_brushed_brass);
        hat.position.set(0.06, 0.27, 0.02);
        hat.rotation.z = -0.22;
        headGroup.add(hat);
      }

      // Expressive Dot Eyes, Rosy Cheeks, and Excited Mouth
      const eyeGeo = new THREE.SphereGeometry(0.032, 12, 10);
      const leftEye = new THREE.Mesh(eyeGeo, this.materials.mat_guest_eye_feature);
      leftEye.position.set(-0.08, 0.02, 0.20);
      headGroup.add(leftEye);

      const rightEye = new THREE.Mesh(eyeGeo, this.materials.mat_guest_eye_feature);
      rightEye.position.set(0.08, 0.02, 0.20);
      headGroup.add(rightEye);

      const cheekGeo = new THREE.SphereGeometry(0.038, 12, 10);
      const leftCheek = new THREE.Mesh(cheekGeo, this.materials.mat_guest_cheek);
      leftCheek.scale.set(1.2, 0.8, 0.5);
      leftCheek.position.set(-0.13, -0.04, 0.185);
      headGroup.add(leftCheek);

      const rightCheek = new THREE.Mesh(cheekGeo, this.materials.mat_guest_cheek);
      rightCheek.scale.set(1.2, 0.8, 0.5);
      rightCheek.position.set(0.13, -0.04, 0.185);
      headGroup.add(rightCheek);

      const mouth = new THREE.Mesh(
        new THREE.SphereGeometry(0.036, 12, 10),
        this.materials.mat_prize_crimson
      );
      mouth.position.set(0, -0.065, 0.205);
      mouth.scale.set(1.0, 0.45, 0.5);
      headGroup.add(mouth);

      return {
        root: root,
        bodyPivot: bodyPivot,
        headGroup: headGroup,
        leftArmPivot: leftArmPivot,
        rightArmPivot: rightArmPivot,
        leftLeg: leftLeg,
        rightLeg: rightLeg,
        mouth: mouth,
        phaseSeed: groupIdx * 1.7 + memberIdx * 2.3
      };
    }

    _roundEnds() {}

    _createSculptedPrizeMesh(archetype) {
      const g = new THREE.Group();
      switch (archetype) {
        case 'CAKE_TOWER': {
          const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.25, 0.18, 24), this.materials.mat_prize_cream);
          tier1.position.y = 0.09;
          tier1.castShadow = true;
          g.add(tier1);
          const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.15, 22), this.materials.mat_prize_cream);
          tier2.position.y = 0.25;
          tier2.castShadow = true;
          g.add(tier2);
          const berry = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 12), this.materials.mat_prize_crimson);
          berry.position.y = 0.36;
          g.add(berry);
          break;
        }
        case 'GOLD_MANEKI':
        case 'CROWN_TROPHY': {
          const cupPts = [
            new THREE.Vector2(0.0, 0.0),
            new THREE.Vector2(0.16, 0.0),
            new THREE.Vector2(0.07, 0.08),
            new THREE.Vector2(0.06, 0.18),
            new THREE.Vector2(0.21, 0.32),
            new THREE.Vector2(0.18, 0.42),
            new THREE.Vector2(0.0, 0.38)
          ];
          const trophy = new THREE.Mesh(new THREE.LatheGeometry(cupPts, 24), this.materials.mat_brushed_brass);
          trophy.castShadow = true;
          g.add(trophy);
          const gem = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), this.materials.mat_prize_crimson);
          gem.position.y = 0.42;
          g.add(gem);
          break;
        }
        case 'TREASURE_CHEST': {
          const base = new THREE.Mesh(createBeveledRectGeo(0.42, 0.24, 0.32, 0.04, 0.015, 3), this.materials.mat_dark_keyaki_wood);
          base.position.y = 0.12;
          base.castShadow = true;
          g.add(base);
          const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.42, 20, 1, false, 0, Math.PI), this.materials.mat_brushed_brass);
          lid.rotation.z = Math.PI * 0.5;
          lid.rotation.y = Math.PI * 0.5;
          lid.position.y = 0.24;
          g.add(lid);
          break;
        }
        case 'TAIKO_PRIZE': {
          const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.28, 22), this.materials.mat_prize_crimson);
          drum.rotation.x = Math.PI * 0.5;
          drum.position.y = 0.20;
          drum.castShadow = true;
          g.add(drum);
          const face = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.30, 20), this.materials.mat_prize_cream);
          face.rotation.x = Math.PI * 0.5;
          face.position.y = 0.20;
          g.add(face);
          break;
        }
        case 'FRUIT_BASKET': {
          const bowlPts = [
            new THREE.Vector2(0.0, 0.0),
            new THREE.Vector2(0.18, 0.0),
            new THREE.Vector2(0.25, 0.16),
            new THREE.Vector2(0.0, 0.14)
          ];
          const bowl = new THREE.Mesh(new THREE.LatheGeometry(bowlPts, 22), this.materials.mat_hinoki_wood);
          bowl.castShadow = true;
          g.add(bowl);
          const melon = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 14), this.materials.mat_prize_emerald);
          melon.position.set(-0.05, 0.21, 0);
          g.add(melon);
          const apple = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), this.materials.mat_prize_crimson);
          apple.position.set(0.09, 0.19, 0.04);
          g.add(apple);
          break;
        }
        case 'GIFT_BOX_GOLD':
        default: {
          const isGold = archetype === 'GIFT_BOX_GOLD';
          const box = new THREE.Mesh(
            createBeveledRectGeo(0.36, 0.28, 0.36, 0.05, 0.02, 3),
            isGold ? this.materials.mat_brushed_brass : this.materials.mat_prize_crimson
          );
          box.position.y = 0.14;
          box.castShadow = true;
          g.add(box);
          const rib = new THREE.Mesh(
            new THREE.TorusKnotGeometry(0.08, 0.024, 36, 10),
            isGold ? this.materials.mat_prize_crimson : this.materials.mat_brushed_brass
          );
          rib.position.y = 0.31;
          g.add(rib);
          break;
        }
      }
      return g;
    }

    // Staggered amphitheater table positions so front standing guests NEVER occlude back cards
    _computeGroupLayouts(groupCount) {
      if (groupCount === 3) {
        return [
          { x: -2.65, y: 0.0, z: 1.72 },
          { x: 0.0,   y: 0.0, z: 1.50 },
          { x: 2.50,  y: 0.0, z: 1.72 }
        ];
      }
      if (groupCount === 4) {
        return [
          { x: -3.45, y: 0.0, z: 2.05 },
          { x: -1.18, y: 0.0, z: 1.42 },
          { x: 1.18,  y: 0.0, z: 1.42 },
          { x: 3.25,  y: 0.0, z: 2.05 }
        ];
      }
      if (groupCount === 5) {
        return [
          { x: -3.75, y: 0.44, z: 0.72, raised: true },
          { x: 0.0,   y: 0.44, z: 0.62, raised: true },
          { x: 3.65,  y: 0.44, z: 0.72, raised: true },
          { x: -2.15, y: 0.0,  z: 2.24, raised: false },
          { x: 1.75,  y: 0.0,  z: 2.24, raised: false }
        ];
      }
      // 6 groups (24 guests total!)
      return [
        { x: -4.05, y: 0.48, z: 0.68, raised: true },
        { x: -1.35, y: 0.48, z: 0.58, raised: true },
        { x: 1.45,  y: 0.48, z: 0.62, raised: true },
        { x: -2.95, y: 0.0,  z: 2.28, raised: false },
        { x: -0.25, y: 0.0,  z: 2.22, raised: false },
        { x: 2.32,  y: 0.0,  z: 2.15, raised: false }
      ];
    }

    rebuildStageScene(state) {
      // Clear previous stage dynamic entities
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
      this.camBase.set(0, 4.28 + crowdZoom * 0.42, 8.05 + crowdZoom);
      this.camLookBase.set(0, 1.62, -0.72);

      // Update 4 Overhead Stage Lanterns (glow brightly up to current stageIndex + 1)
      for (let s = 0; s < this.stageLanternVisuals.length; s++) {
        const lv = this.stageLanternVisuals[s];
        const active = s <= state.stageIndex;
        lv.mat.emissive.setHex(active ? 0xff922b : 0x221614);
        lv.mat.emissiveIntensity = active ? (s === state.stageIndex ? 1.25 : 0.8) : 0.18;
        const sc = s === state.stageIndex ? 1.18 : 0.96;
        lv.group.scale.set(sc, sc, sc);
      }

      // 1. Build 3D Ceramic Lottery Balls inside the Dome (7 / 9 / 11 / 13 balls)
      const ballRadius = state.balls.length >= 11 ? 0.185 : 0.205;
      const sphereGeo = new THREE.SphereGeometry(ballRadius, 32, 24);
      for (let i = 0; i < state.balls.length; i++) {
        const b = state.balls[i];
        const mat = this.ballMaterials[b.motifId] || this.ballMaterials.mikan;
        const mesh = new THREE.Mesh(sphereGeo, mat);
        // Rotate -PI/2 around Y so equirectangular front medallion (u=0.5) faces +Z camera!
        mesh.rotation.y = -Math.PI * 0.5;
        mesh.castShadow = true;
        this.stageDynamicGroup.add(mesh);
        this.ballMeshes.push({ id: b.id, motifId: b.motifId, mesh: mesh, radius: ballRadius });
      }

      // 2. Build Expectation Bulbs on Grand Prize Pedestal (3 / 4 / 5 / 6 bulbs)
      const nBulbs = state.totalGroups;
      const socketGeo = new THREE.CylinderGeometry(0.085, 0.10, 0.10, 18);
      const bulbGeo = new THREE.SphereGeometry(0.115, 22, 18);
      for (let b = 0; b < nBulbs; b++) {
        const frac = nBulbs === 1 ? 0 : (b / (nBulbs - 1) - 0.5);
        const ang = frac * 1.65;
        const bx = Math.sin(ang) * 0.94;
        const bz = Math.cos(ang) * 0.94;

        const sock = new THREE.Mesh(socketGeo, this.materials.mat_brushed_brass);
        sock.position.set(bx, 0.27, bz);
        this.bulbsContainer.add(sock);

        const bMat = this.materials.mat_expectation_bulb.clone();
        const bMesh = new THREE.Mesh(bulbGeo, bMat);
        bMesh.position.set(bx, 0.39, bz);
        this.bulbsContainer.add(bMesh);

        this.expectationBulbVisuals.push({ mesh: bMesh, mat: bMat });
      }

      // 3. Populate Stage Display Bonus Prizes waiting around the Grand Prize Box
      for (let p = 0; p < state.prizeRewardCount; p++) {
        const arch = global.BanquetMechanics.PRIZE_ARCHETYPES[p % global.BanquetMechanics.PRIZE_ARCHETYPES.length];
        const pm = this._createSculptedPrizeMesh(arch);
        const ang = ((p + 0.5) / state.prizeRewardCount) * Math.PI * 1.35 - Math.PI * 0.675;
        const rad = 0.72 + (p % 2) * 0.22;
        pm.position.set(Math.sin(ang) * rad, 0.48, -Math.cos(ang) * rad * 0.65 - 0.12);
        pm.scale.setScalar(0.72);
        this.stageBonusPrizesGroup.add(pm);
      }

      // Reset Grand Prize Box transform
      this.grandPrizeBoxGroup.position.set(0, 0.88, 0);
      this.grandPrizeBoxGroup.scale.setScalar(1.0);
      this.grandPrizeBoxGroup.visible = true;
      this.stageBonusPrizesGroup.visible = true;

      // 4. Build Banquet Tables, 3-Slot Table Cards, Guests (3/8/15/24), Zabuton InstancedMesh & Teacups InstancedMesh
      const layouts = this._computeGroupLayouts(state.totalGroups);
      const anyRaised = layouts.some(function (l) { return l.raised; });
      if (anyRaised) {
        const daisPlatform = new THREE.Mesh(
          createBeveledRectGeo(10.6, 0.46, 1.85, 0.08, 0.03, 3),
          this.materials.mat_hinoki_wood
        );
        daisPlatform.position.set(-0.2, 0.23, 0.65);
        daisPlatform.receiveShadow = true;
        daisPlatform.castShadow = true;
        this.stageDynamicGroup.add(daisPlatform);
      }

      const zabutonGeo = createBeveledRectGeo(0.56, 0.08, 0.56, 0.08, 0.02, 2);
      const zabutonInst = new THREE.InstancedMesh(
        zabutonGeo,
        this.materials.mat_zabuton_instanced_cloth,
        state.totalGuestCount
      );
      zabutonInst.receiveShadow = true;

      const cupGeo = new THREE.CylinderGeometry(0.055, 0.042, 0.09, 14);
      const cupInst = new THREE.InstancedMesh(
        cupGeo,
        this.materials.mat_teacup_instanced,
        state.totalGuestCount * 2
      );

      const dummy = new THREE.Object3D();
      const tint = new THREE.Color();
      let guestCounter = 0;
      let cupCounter = 0;

      for (let g = 0; g < state.groups.length; g++) {
        const grp = state.groups[g];
        const lay = layouts[g];
        const members = grp.memberCount;
        const tableW = Math.max(1.22, members * 0.58 + 0.34);

        const tableHolder = new THREE.Group();
        tableHolder.position.set(lay.x, lay.y, lay.z);
        this.stageDynamicGroup.add(tableHolder);

        // Low Banquet Chabudai Table
        const tableTop = new THREE.Mesh(
          createBeveledRectGeo(tableW, 0.08, 0.66, 0.08, 0.02, 3),
          this.materials.mat_dark_keyaki_wood
        );
        tableTop.position.set(0, 0.34, 0.14);
        tableTop.castShadow = true;
        tableTop.receiveShadow = true;
        tableHolder.add(tableTop);
        this._addContactAO(tableHolder, 0, 0.0, 0.14, tableW + 0.35, 0.95);

        for (let lx = -1; lx <= 1; lx += 2) {
          const leg = new THREE.Mesh(
            createBeveledRectGeo(0.09, 0.32, 0.52, 0.02, 0.01, 2),
            this.materials.mat_dark_keyaki_wood
          );
          leg.position.set(lx * (tableW * 0.40), 0.16, 0.14);
          leg.castShadow = true;
          tableHolder.add(leg);
        }

        // Table 3-Slot Picture Bingo Card mounted cleanly on front easel facing camera
        const cardVis = this._create3SlotBingoCardVisual(0.32, 0.10, false);
        cardVis.group.position.set(0, 0.46, 0.52);
        cardVis.group.rotation.x = -0.34;
        tableHolder.add(cardVis.group);

        // Guests seated on zabuton behind the table
        const memberVisuals = [];
        for (let m = 0; m < members; m++) {
          const mx = members === 1 ? 0 : (m - (members - 1) * 0.5) * 0.56;
          const gz = -0.34;

          // Zabuton instance
          dummy.position.set(lay.x + mx, lay.y + 0.04, lay.z + gz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          zabutonInst.setMatrixAt(guestCounter, dummy.matrix);
          tint.setHSL(0.98, 0.65, 0.42 + (g % 2) * 0.06);
          zabutonInst.setColorAt(guestCounter, tint);
          guestCounter++;

          // Teacup & mikan on table
          dummy.position.set(lay.x + mx - 0.10, lay.y + 0.42, lay.z + 0.10);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          cupInst.setMatrixAt(cupCounter, dummy.matrix);
          tint.setRGB(0.88, 0.92, 0.84);
          cupInst.setColorAt(cupCounter, tint);
          cupCounter++;

          dummy.position.set(lay.x + mx + 0.11, lay.y + 0.41, lay.z + 0.16);
          dummy.scale.set(0.85, 0.65, 0.85);
          dummy.updateMatrix();
          cupInst.setMatrixAt(cupCounter, dummy.matrix);
          tint.setRGB(1.0, 0.56, 0.12);
          cupInst.setColorAt(cupCounter, tint);
          cupCounter++;

          const guestVis = this._createChibiGuestVisual(g, m);
          guestVis.root.position.set(mx, 0.08, gz);
          // Slight inward turn toward stage/camera center
          guestVis.root.rotation.y = -lay.x * 0.08;
          tableHolder.add(guestVis.root);
          this._addContactAO(tableHolder, mx, 0.005, gz, 0.62, 0.62);
          memberVisuals.push(guestVis);
        }

        this.groupVisuals.push({
          holder: tableHolder,
          layout: lay,
          cardVis: cardVis,
          members: memberVisuals
        });
      }

      zabutonInst.instanceMatrix.needsUpdate = true;
      if (zabutonInst.instanceColor) zabutonInst.instanceColor.needsUpdate = true;
      this.stageDynamicGroup.add(zabutonInst);

      cupInst.instanceMatrix.needsUpdate = true;
      if (cupInst.instanceColor) cupInst.instanceColor.needsUpdate = true;
      this.stageDynamicGroup.add(cupInst);

      // Sync persistent accumulated Prize Mountain (up to 28 sculpted prizes!)
      this._syncPrizeMountain(state.accumulatedPrizes, false);
      this.syncFromState(state, 0, 0);
    }

    _prizeStackSlotPosition(idx) {
      // Neat stable 3D spiral-pyramid stack on the foreground cushion (0..27 = 28 prizes)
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
          this.prizeMountainOrigin.y + 0.06,
          this.prizeMountainOrigin.z
        );
      }
      const ringCount = tier === 0 ? 8 : cap;
      const angle = (localIdx / ringCount) * Math.PI * 2 + tier * 0.55;
      const radius = Math.max(0.16, 0.78 - tier * 0.21);
      return new THREE.Vector3(
        this.prizeMountainOrigin.x + Math.cos(angle) * radius,
        this.prizeMountainOrigin.y + 0.06 + tier * 0.36,
        this.prizeMountainOrigin.z + Math.sin(angle) * radius * 0.85
      );
    }

    _syncPrizeMountain(prizesList, animateNewFromPedestal) {
      // Remove excess if reset after full 4-stage loop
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
        c.x = (Math.random() - 0.5) * 7.5;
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

        // Above-slot jewel indicator lamp
        if (isLit) {
          tileObj.lampMat.color.setHex(0xffe066);
          tileObj.lampMat.emissive.setHex(0xffa900);
          tileObj.lampMat.emissiveIntensity = 1.1;
        } else {
          tileObj.lampMat.color.setHex(0x4c5870);
          tileObj.lampMat.emissive.setHex(0x101520);
          tileObj.lampMat.emissiveIntensity = 0.2;
        }

        // Reach remaining 1 slot swells HUGE & pulses brightly ("そろいかけは大きく光る")
        const isReachTarget = (cardState.status === 'REACH_GLOWING' && s === cardState.remainingSlotIndex);
        const isPlayerFinalTarget = (cardState.status === 'PLAYER_REACH_WAIT' && s === 2 && isPlayerReady);

        if (isReachTarget || isPlayerFinalTarget) {
          const speed = isEagerWarning ? 14.0 : 6.5;
          const pulse = 1.24 + Math.sin(elapsed * speed) * 0.14;
          tileObj.pivot.scale.set(pulse, pulse, 1.25);
          tileObj.pivot.position.z = 0.12;
          tileObj.lampMat.color.setHex(isEagerWarning ? 0xff4d4d : 0xffdf5d);
          tileObj.lampMat.emissive.setHex(isEagerWarning ? 0xff2a2a : 0xffaa00);
          tileObj.lampMat.emissiveIntensity = 1.45;
        } else {
          tileObj.pivot.scale.set(1, 1, 1);
          tileObj.pivot.position.z = 0.075;
        }
      }
    }

    syncFromState(state, dt, elapsed) {
      const stepDt = Math.max(0.0, Math.min(0.1, dt || 0.016));

      // Animate exterior garden pond ripples
      if (this.materials.mat_pond_water.normalMap) {
        this.materials.mat_pond_water.normalMap.offset.x = (elapsed * 0.025) % 1;
        this.materials.mat_pond_water.normalMap.offset.y = (elapsed * 0.018) % 1;
      }

      // Spin rotary inner brass wheel gently
      this.innerDrumWheel.rotation.z = elapsed * 0.35;

      // Retry / Next-Stage visual invitation pulse when round ended
      if (state.phase === 'STAGE_FAIL_EARLY' || state.phase === 'STAGE_FAIL_STEAL') {
        this.lotteryGroup.rotation.z = Math.sin(elapsed * 5.5) * 0.045;
      } else {
        this.lotteryGroup.rotation.z = 0;
      }

      // 1. Update Magnet 3D position on front dome surface
      const mx = state.magnet.x * this.domeWorldRadius;
      const my = state.magnet.y * this.domeWorldRadius;
      const rSq = Math.min(0.92, state.magnet.x * state.magnet.x + state.magnet.y * state.magnet.y);
      const mz = Math.sqrt(Math.max(0.18, 1.08 - rSq)) * this.domeWorldRadius + 0.14;
      this.magnetGroup.position.set(mx, my, mz);
      this.magnetGroup.rotation.z = -state.magnet.x * 0.25;

      const hasCaptured = Boolean(state.magnet.capturedBallId);
      const haloScale = hasCaptured ? (1.18 + Math.sin(elapsed * 10) * 0.12) : 0.88;
      this.magnetHalo.scale.setScalar(haloScale);
      this.materials.mat_magnetic_aura.opacity = hasCaptured ? 0.88 : 0.42;

      // Show pulsing golden halo around the exit pocket whenever a ball is attached to the magnet
      this.exitGuideHalo.visible = hasCaptured && state.phase === 'AIMING';
      if (this.exitGuideHalo.visible) {
        const ep = 1.05 + Math.sin(elapsed * 8.5) * 0.14;
        this.exitGuideHalo.scale.setScalar(ep);
      }

      // 2. Update 3D Lottery Balls (inside dome, rolling down chute, or displayed on tray)
      for (let i = 0; i < state.balls.length; i++) {
        const b = state.balls[i];
        const bv = this.ballMeshes[i];
        if (!bv) continue;

        if (b.phase === 'IN_DOME') {
          bv.mesh.visible = true;
          const isCap = b.id === state.magnet.capturedBallId;
          const bx = this.domeCenter.x + b.x * this.domeWorldRadius * 0.88;
          const by = this.domeCenter.y + b.y * this.domeWorldRadius * 0.88;
          const frontDepth = isCap ? 0.72 : (0.36 + Math.cos(i * 1.7 + elapsed) * 0.14);
          const bz = this.domeCenter.z + frontDepth * this.domeWorldRadius;
          bv.mesh.position.set(bx, by, bz);
          bv.mesh.scale.setScalar(isCap ? 1.20 : 1.0);
          // Keep picture face clearly readable toward camera with gentle lively wobble
          bv.mesh.rotation.set(
            Math.sin(elapsed * 1.8 + i) * 0.16,
            -Math.PI * 0.5 + Math.cos(elapsed * 1.5 + i) * 0.20,
            0
          );
        } else if (b.phase === 'EXITING_CHUTE') {
          bv.mesh.visible = true;
          const pt = this.chuteCurve.getPoint(Math.min(1, Math.max(0, b.chuteProgress)));
          bv.mesh.position.copy(pt);
          bv.mesh.scale.setScalar(1.18);
          bv.mesh.rotation.set(0, -Math.PI * 0.5, -b.chuteProgress * Math.PI * 2);
        } else if (b.phase === 'IN_TRAY') {
          const isLatest = state.tray.dischargedBallId === b.id;
          bv.mesh.visible = isLatest;
          if (isLatest) {
            bv.mesh.position.set(
              this.trayWorldPos.x,
              1.48 + Math.sin(elapsed * 5.0) * 0.04,
              this.trayWorldPos.z + 0.06
            );
            bv.mesh.scale.setScalar(1.38);
            bv.mesh.rotation.set(-0.18, -Math.PI * 0.5, 0);
          }
        } else {
          bv.mesh.visible = false;
        }
      }

      // 3. Update Player Card Visual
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

      // 4. Update Guest Table Cards & Guest Postures (SITTING -> STANDING_REACH -> TOPPLING_ZUKOH / JUMPING_WINNER)
      for (let g = 0; g < state.groups.length; g++) {
        const grp = state.groups[g];
        const gv = this.groupVisuals[g];
        if (!gv) continue;

        this._updateCardVisual(gv.cardVis, grp.card, elapsed, grp.eagerWarning, false);

        // Enlarge & lift card when in REACH_GLOWING or BINGO_RIVAL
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

          if (grp.posture === 'SITTING') {
            ch.bodyPivot.position.set(0, 0.0, 0);
            ch.bodyPivot.rotation.set(0, 0, Math.sin(elapsed * 2.0 + seed) * 0.03);
            ch.leftArmPivot.rotation.set(0, 0, 0.35);
            ch.rightArmPivot.rotation.set(0, 0, -0.35);
            ch.leftLeg.rotation.x = Math.PI * 0.45;
            ch.rightLeg.rotation.x = Math.PI * 0.45;
            ch.mouth.scale.set(1.0, 0.45, 0.5);
          } else if (grp.posture === 'STANDING_UP') {
            const p = grp.standProgress;
            const hop = Math.sin(p * Math.PI) * 0.22;
            ch.bodyPivot.position.set(0, p * 0.34 + hop, p * 0.14);
            ch.bodyPivot.rotation.set(-0.08 * p, 0, 0);
            ch.leftArmPivot.rotation.set(0, 0, 0.35 + p * 2.1);
            ch.rightArmPivot.rotation.set(0, 0, -0.35 - p * 2.1);
            ch.leftLeg.rotation.x = (1 - p) * Math.PI * 0.45;
            ch.rightLeg.rotation.x = (1 - p) * Math.PI * 0.45;
            ch.mouth.scale.set(1.15, 1.15, 0.6);
          } else if (grp.posture === 'STANDING_REACH') {
            const rate = grp.eagerWarning ? 13.0 : 5.5;
            const amp = grp.eagerWarning ? 0.11 : 0.045;
            const lean = grp.eagerWarning ? 0.24 : 0.08;
            ch.bodyPivot.position.set(0, 0.34 + Math.abs(Math.sin(elapsed * rate + seed)) * amp, 0.16);
            ch.bodyPivot.rotation.set(lean, 0, Math.sin(elapsed * (rate * 0.5) + seed) * 0.06);
            ch.leftArmPivot.rotation.set(0, 0, 2.45 + Math.sin(elapsed * rate + seed) * 0.28);
            ch.rightArmPivot.rotation.set(0, 0, -2.45 - Math.cos(elapsed * rate + seed) * 0.28);
            ch.leftLeg.rotation.x = 0;
            ch.rightLeg.rotation.x = 0;
            ch.mouth.scale.set(1.25, 1.35, 0.7);
          } else if (grp.posture === 'TOPPLING_ZUKOH') {
            // Comical synchronized backward pratfall ("ズコーッ！") with legs wiggling up in the air!
            ch.bodyPivot.position.set(0, 0.16, -0.18);
            ch.bodyPivot.rotation.set(-1.32, 0, Math.sin(elapsed * 8.0 + seed) * 0.08);
            ch.leftArmPivot.rotation.set(0, 0, 2.7);
            ch.rightArmPivot.rotation.set(0, 0, -2.7);
            ch.leftLeg.rotation.x = -0.85 + Math.sin(elapsed * 14.0 + seed) * 0.25;
            ch.rightLeg.rotation.x = -0.85 - Math.sin(elapsed * 14.0 + seed) * 0.25;
            ch.mouth.scale.set(1.3, 1.3, 0.7);
          } else if (grp.posture === 'JUMPING_WINNER') {
            const jump = Math.abs(Math.sin(elapsed * 9.5 + seed)) * 0.32;
            ch.bodyPivot.position.set(0, 0.36 + jump, 0.20);
            ch.bodyPivot.rotation.set(0, Math.sin(elapsed * 5 + seed) * 0.2, 0);
            ch.leftArmPivot.rotation.set(0, 0, 2.8);
            ch.rightArmPivot.rotation.set(0, 0, -2.8);
            ch.leftLeg.rotation.x = 0;
            ch.rightLeg.rotation.x = 0;
            ch.mouth.scale.set(1.4, 1.2, 0.7);
          }
        }
      }

      // 5. Update Grand Prize Pedestal Expectation Bulbs, Box Swell, Latch & Failure/Win States
      for (let b = 0; b < this.expectationBulbVisuals.length; b++) {
        const bv = this.expectationBulbVisuals[b];
        const isLit = b < state.pedestal.litBulbs;
        if (state.phase === 'STAGE_FAIL_EARLY' && !isLit) {
          bv.mat.color.setHex(0x2d3548);
          bv.mat.emissive.setHex(0x090d16);
          bv.mat.emissiveIntensity = 0.1;
          bv.mesh.scale.setScalar(0.92);
        } else if (isLit) {
          bv.mat.color.setHex(0xffe066);
          bv.mat.emissive.setHex(0xffa600);
          bv.mat.emissiveIntensity = allStandingReady ? (1.35 + Math.sin(elapsed * 9 + b) * 0.25) : 1.05;
          bv.mesh.scale.setScalar(1.14);
        } else {
          const warnBlink = state.pedestal.lockRattle ? (0.5 + 0.5 * Math.sin(elapsed * 16)) : 0;
          bv.mat.color.setHex(0x52627c);
          bv.mat.emissive.setHex(warnBlink > 0.5 ? 0x3b669e : 0x101624);
          bv.mat.emissiveIntensity = 0.25 + warnBlink * 0.45;
          bv.mesh.scale.setScalar(1.0);
        }
      }

      this.failLockClampGroup.visible = Boolean(state.pedestal.lockClampVisible);

      if (state.pedestal.prizeOwner === 'PLAYER') {
        // Lid wide open; prizes flew to player's mountain!
        this.grandPrizeLidPivot.rotation.x = -1.15;
        this.brassLatchPivot.rotation.x = -1.6;
        this.stageBonusPrizesGroup.visible = false;
        this.grandPrizeBoxGroup.scale.setScalar(1.12);
      } else if (state.pedestal.prizeOwner.indexOf('RIVAL_') === 0) {
        // Fly the Grand Prize Box directly onto the winning rival's banquet table!
        const rIdx = parseInt(state.pedestal.prizeOwner.split('_')[1], 10) || 0;
        const rVis = this.groupVisuals[rIdx];
        if (rVis) {
          const targetWorld = new THREE.Vector3(rVis.layout.x, rVis.layout.y + 0.72, rVis.layout.z + 0.14);
          const localTarget = targetWorld.sub(this.pedestalWorldPos);
          this.grandPrizeBoxGroup.position.lerp(localTarget, Math.min(1, stepDt * 5.0));
          this.grandPrizeBoxGroup.scale.setScalar(0.75);
        }
      } else {
        // On pedestal: swell physically as standing expectations rise!
        const swell = 1.0 + state.pedestal.swellRatio * 0.24;
        const bounce = allStandingReady ? Math.abs(Math.sin(elapsed * 7.5)) * 0.08 : 0;
        const rattleX = state.pedestal.lockRattle ? Math.sin(elapsed * 26) * 0.05 : 0;
        this.grandPrizeBoxGroup.position.set(rattleX, 0.88 + bounce, 0);
        this.grandPrizeBoxGroup.scale.set(swell, swell + bounce * 0.4, swell);
        this.grandPrizeLidPivot.rotation.x = allStandingReady ? -0.34 : 0.0;
        this.brassLatchPivot.rotation.x = allStandingReady ? -1.45 : 0.0;
      }

      // Sync newly earned prizes onto the foreground mountain
      if (state.accumulatedPrizes.length > this.stackedPrizeVisuals.length) {
        this._syncPrizeMountain(state.accumulatedPrizes, true);
      }

      // Animate parabolic flight of prizes landing onto the foreground Prize Mountain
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

      // Animate 3D chain-reaction light orbs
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

      // Animate celebratory confetti InstancedMesh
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

      // 6. Dynamic True-3D Perspective Camera Parallax (shifts continuously with pointer drag & chain events!)
      this.actionDolly = Math.max(0, this.actionDolly - stepDt * 0.9);
      const targetCamX = this.camBase.x + this.pointerParallax.x * 1.18;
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
      // Adapt FOV smoothly on narrower viewports so left tables & right prize mountain never clip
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
 * シーン内の全マテリアル（通常Mesh用・InstancedMesh専用・クローン動的発光材・IBL背景材）を網羅：
 *
 * 1.  mat_tatami_floor             : 宴会場の畳・金襴縁床 (1024x1024)         | map, normalMap, roughnessMap
 * 2.  mat_snow_garden_ground       : 窓外の雪と苔の夜庭地面 (1024x1024)       | map, normalMap, roughnessMap
 * 3.  mat_hinoki_wood              : 檜ステージ床・柱・障子枠・手前卓 (512x512)| map, normalMap, roughnessMap
 * 4.  mat_dark_keyaki_wood         : 欅の抽選機台座・座卓・大梁・宝箱 (512x512)| map, normalMap, roughnessMap
 * 5.  mat_rafter_instanced_wood    : 天井垂木・障子組子 InstancedMesh専用      | map, normalMap, roughnessMap
 * 6.  mat_banquet_brocade          : 緋毛氈・金襴ステージ布・景品座台 (512x512)| map, normalMap, roughnessMap
 * 7.  mat_zabuton_instanced_cloth  : 参加者座布団 InstancedMesh専用 (512x512) | map, normalMap, roughnessMap
 * 8.  mat_brushed_brass            : 抽選機真鍮枠・排出口・リボン・金杯 (512) | map, normalMap, roughnessMap
 * 9.  mat_brushed_steel            : 磁石先端鋼鉄・フライング封鎖金具 (512)   | map, normalMap, roughnessMap
 * 10. mat_magnet_red_metal         : U字磁石の赤塗装金属アーチ (512x512)      | map, normalMap, roughnessMap
 * 11. mat_glass_dome               : 透明ガラス抽選ドーム (512x512)           | map, normalMap, roughnessMap
 * 12. mat_plaster_wall             : 会場左右の漆喰壁 (512x512)               | map, normalMap, roughnessMap
 * 13. mat_granite_stone            : 庭園の石灯籠（灯篭）御影石 (512x512)     | map, normalMap, roughnessMap
 * 14. mat_stepping_stone_instanced : 庭園の飛石・池縁石 InstancedMesh専用     | map, normalMap, roughnessMap
 * 15. mat_pond_water               : 庭園の池の水面（動的波法線）(512x512)    | map, normalMap, roughnessMap
 * 16. mat_washi_shoji              : 障子の手漉き和紙 (512x512)               | map, bumpMap, roughnessMap, emissiveMap
 * 17. mat_chochin_lantern          : 提灯シェード基本和紙材 (512x512)         | map, bumpMap, roughnessMap, emissiveMap
 * 18. mat_stage_lantern_0..3       : 段階進行4連提灯の個別発光和紙材 (512)    | map, bumpMap, roughnessMap, emissiveMap
 * 19. mat_guest_skin               : 参加者の肌（微細クレイ織り質感 512x512） | map, normalMap, roughnessMap
 * 20. mat_guest_hair               : 参加者の髪・足袋 (512x512)               | map, normalMap, roughnessMap
 * 21. mat_guest_eye_feature        : 参加者の瞳（艶陶器マイクロ法線 512x512） | map, normalMap, roughnessMap
 * 22. mat_guest_cheek              : 参加者の頬 (512x512)                     | map, normalMap, roughnessMap
 * 23. mat_guest_outfit_0..5        : 6組別の羽織・着物布地 (512x512×6色)      | map, normalMap, roughnessMap
 * 24. mat_teacup_instanced         : 卓上の湯呑み・みかん InstancedMesh専用   | map, normalMap, roughnessMap
 * 25. mat_pine_instanced           : 庭園の松葉房 InstancedMesh専用 (512x512) | map, normalMap, roughnessMap
 * 26. mat_confetti_instanced       : 紙吹雪 InstancedMesh専用 (512x512)       | map, bumpMap, roughnessMap
 * 27. mat_expectation_bulb         : 景品台の期待電球＆カード上部球（クローン含む）| map, normalMap, roughnessMap, emissiveMap
 * 28. mat_magnetic_aura            : 磁力リング＆連鎖光球（クローン含む）     | map, roughnessMap, emissiveMap
 * 29. mat_exit_guide_halo          : 排出口誘導リング発光材 (512x512)         | map, roughnessMap, emissiveMap
 * 30. mat_prize_cream              : 景品ケーキ生クリーム・太鼓革面 (512x512) | map, normalMap, roughnessMap
 * 31. mat_prize_crimson            : 一等景品箱・苺・赤漆景品材 (512x512)     | map, normalMap, roughnessMap
 * 32. mat_prize_emerald            : 景品メロン・宝石装飾材 (512x512)         | map, normalMap, roughnessMap
 * 33. mat_lottery_ball_<motif>     : 抽選球15絵柄（mikan/ichigo/crown/ringo/daruma/tai/taiko/cake/suzu/melon/pudding/ebi/budo/kasa/sensu 各512x512） | map, normalMap, roughnessMap, emissiveMap
 * 34. mat_card_tile_unlit_<motif>  : ビンゴカード未点灯絵マス15種 (各512x512) | map, normalMap, roughnessMap
 * 35. mat_card_tile_lit_<motif>    : ビンゴカード点灯絵マス15種 (各512x512)   | map, normalMap, roughnessMap, emissiveMap
 * 36. mat_sky_gradient             : 黄昏〜夜空のグラデーション天球 (512x512) | map
 * 37. mat_contact_ao               : 接地部ソフト接触影（MultiplyBlending）   | map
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
