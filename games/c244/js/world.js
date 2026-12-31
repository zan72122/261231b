/* global THREE, window */
(function () {
  'use strict';

  /**
   * Three.js r128 真の3Dワールド構築・描画更新モジュール
   * - 主要物すべてを面取り押し出し体・回転体・高分割曲面メッシュとプロシージャルPBRテクスチャで構成
   * - InstancedMesh による木々・苔岩・草束・立体遠景星の高密度配置（通常Meshとは完全に別マテリアル）
   * - 接地部の接触影（MultiplyBlending AOパッド）
   * - 操作連動で実際にカメラ3D座標と視差が変化する透視投影カメラ
   */

  function createRoundedStarShape(outerR, innerR, points) {
    const pts = [];
    const total = (points || 5) * 2;
    for (let i = 0; i < total; i++) {
      const r = (i % 2 === 0) ? outerR : innerR;
      const a = (i / total) * Math.PI * 2 - Math.PI / 2;
      pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
    }
    const shape = new THREE.Shape();
    const len = pts.length;
    for (let i = 0; i < len; i++) {
      const prev = pts[(i - 1 + len) % len];
      const curr = pts[i];
      const next = pts[(i + 1) % len];
      const pA = new THREE.Vector2().lerpVectors(prev, curr, 0.76);
      const pB = new THREE.Vector2().lerpVectors(curr, next, 0.24);
      if (i === 0) {
        shape.moveTo(pA.x, pA.y);
      } else {
        shape.lineTo(pA.x, pA.y);
      }
      shape.quadraticCurveTo(curr.x, curr.y, pB.x, pB.y);
    }
    shape.closePath();
    return shape;
  }

  function createArchShape(outerW, outerH, archRadius, wallThick) {
    const shape = new THREE.Shape();
    const hw = outerW * 0.5;
    shape.moveTo(-hw, 0);
    shape.lineTo(-hw, outerH - archRadius);
    shape.absarc(0, outerH - archRadius, hw, Math.PI, 0, true);
    shape.lineTo(hw, 0);
    shape.lineTo(hw - wallThick, 0);
    shape.lineTo(hw - wallThick, outerH - archRadius);
    shape.absarc(0, outerH - archRadius, Math.max(0.35, hw - wallThick), 0, Math.PI, false);
    shape.lineTo(-hw + wallThick, 0);
    shape.closePath();
    return shape;
  }

  function createRoundedRectShape(w, h, r) {
    const shape = new THREE.Shape();
    const hw = w * 0.5;
    const hh = h * 0.5;
    const cr = Math.min(r, hw * 0.45, hh * 0.45);
    shape.moveTo(-hw + cr, -hh);
    shape.lineTo(hw - cr, -hh);
    shape.quadraticCurveTo(hw, -hh, hw, -hh + cr);
    shape.lineTo(hw, hh - cr);
    shape.quadraticCurveTo(hw, hh, hw - cr, hh);
    shape.lineTo(-hw + cr, hh);
    shape.quadraticCurveTo(-hw, hh, -hw, hh - cr);
    shape.lineTo(-hw, -hh + cr);
    shape.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
    return shape;
  }

  class GameWorld3D {
    constructor(canvas) {
      this.canvas = canvas;
      this.width = window.innerWidth || 1194;
      this.height = window.innerHeight || 834;

      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        powerPreference: 'high-performance'
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(this.width, this.height, false);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      if (THREE.sRGBEncoding) {
        this.renderer.outputEncoding = THREE.sRGBEncoding;
      }
      if (THREE.ACESFilmicToneMapping) {
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.06;
      }

      this.scene = new THREE.Scene();
      // 遠景フォグで夜の山並みに奥行きを出す
      this.scene.fog = new THREE.FogExp2(0x182b52, 0.0145);

      this.camera = new THREE.PerspectiveCamera(43, this.width / this.height, 0.1, 240);
      this.cameraState = {
        pos: new THREE.Vector3(0, 5.4, 12.6),
        look: new THREE.Vector3(0, 1.95, 0.35)
      };
      this.camera.position.copy(this.cameraState.pos);
      this.camera.lookAt(this.cameraState.look);

      this.textures = window.TunnelTextures.createAllTextureSets(this.renderer);
      if (this.textures.envMap) {
        this.scene.environment = this.textures.envMap;
      }

      this.materials = this._createMaterials();

      this._setupSkyAndLights();
      this._setupTerrainAndWater();
      this._setupDistantRidges();

      this.mountainGroup = new THREE.Group();
      this.scene.add(this.mountainGroup);
      this.portalEntries = [];
      this.exitPortalVisuals = [];

      this._setupStandAndTableAndJar();
      this._setupGoldenRingActor();
      this._setupHeroStarAndParticles();
      this._setupInstancedScenery();
      this._setupLanterns();

      // レイキャスト用インタラクション平面（トンネル出口前面の待ち伏せ空間）
      this.interactionPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.85);
      this.raycaster = new THREE.Raycaster();
      this.elapsedTime = 0;

      this.rebuildStageGeometry(0, window.TunnelSim.STAGE_DEFINITIONS[0], [0, 0]);
      this.resize(this.width, this.height);
    }

    /**
     * 全マテリアル生成（通常Mesh用とInstancedMesh用を厳密に分離、末尾の対応表と1対1対応）
     */
    _createMaterials() {
      const T = this.textures;
      return {
        // 1. 夜空グラデーション天球
        skyDomeMat: new THREE.MeshBasicMaterial({
          map: T.skyGradient,
          side: THREE.BackSide,
          fog: false,
          depthWrite: false
        }),
        // 2. 地面（草・土・苔：1024×1024）
        groundGrassEarthMat: new THREE.MeshStandardMaterial({
          map: T.grassEarth.map,
          bumpMap: T.grassEarth.bumpMap,
          bumpScale: 0.08,
          roughnessMap: T.grassEarth.roughnessMap,
          roughness: 0.88,
          metalness: 0.02
        }),
        // 3. 山肌岩盤（512×512）
        mountainRockMat: new THREE.MeshStandardMaterial({
          map: T.mountainRock.map,
          bumpMap: T.mountainRock.bumpMap,
          bumpScale: 0.14,
          roughnessMap: T.mountainRock.roughnessMap,
          roughness: 0.84,
          metalness: 0.04
        }),
        // 4. 山頂・トンネル背骨の草苔キャップ（1024×1024）
        mountainMossCapMat: new THREE.MeshStandardMaterial({
          map: T.grassEarth.map,
          bumpMap: T.grassEarth.bumpMap,
          bumpScale: 0.09,
          roughnessMap: T.grassEarth.roughnessMap,
          color: 0x8fd49e,
          roughness: 0.85,
          metalness: 0.02
        }),
        // 5. トンネル門の切り石組積（512×512）
        portalStoneMasonryMat: new THREE.MeshStandardMaterial({
          map: T.stoneMasonry.map,
          bumpMap: T.stoneMasonry.bumpMap,
          bumpScale: 0.11,
          roughnessMap: T.stoneMasonry.roughnessMap,
          roughness: 0.78,
          metalness: 0.05
        }),
        // 6. トンネル内部の暗がり＆光予告ライニング（512×512）
        tunnelBoreLiningMat: new THREE.MeshStandardMaterial({
          map: T.stoneMasonry.map,
          bumpMap: T.stoneMasonry.bumpMap,
          bumpScale: 0.06,
          roughnessMap: T.stoneMasonry.roughnessMap,
          color: 0x1a1829,
          emissive: 0xffaa33,
          emissiveIntensity: 0.04,
          roughness: 0.9,
          metalness: 0.05,
          side: THREE.DoubleSide
        }),
        // 7. 木材（テーブル・待機台・ランタン柱・トンネル梁：512×512）
        timberWoodMat: new THREE.MeshStandardMaterial({
          map: T.woodGrain.map,
          bumpMap: T.woodGrain.bumpMap,
          bumpScale: 0.07,
          roughnessMap: T.woodGrain.roughnessMap,
          roughness: 0.68,
          metalness: 0.04
        }),
        // 8. 織布（テーブルクロス・金の輪クッション台：512×512）
        wovenClothMat: new THREE.MeshStandardMaterial({
          map: T.wovenCloth.map,
          bumpMap: T.wovenCloth.bumpMap,
          bumpScale: 0.06,
          roughnessMap: T.wovenCloth.roughnessMap,
          roughness: 0.82,
          metalness: 0.06
        }),
        // 9. 彫金ゴールド金属（プレイヤーの金の輪・出口の金の輪飾り・瓶金具：512×512）
        hammeredGoldMat: new THREE.MeshStandardMaterial({
          map: T.goldMetal.map,
          bumpMap: T.goldMetal.bumpMap,
          bumpScale: 0.045,
          roughnessMap: T.goldMetal.roughnessMap,
          color: 0xffdf78,
          emissive: 0x6b4300,
          emissiveIntensity: 0.22,
          roughness: 0.24,
          metalness: 0.88,
          envMapIntensity: 1.45
        }),
        // 10. 鋳鉄ランタン枠金属（512×512 goldMetal 凹凸＋暗色鉄調）
        wroughtIronMat: new THREE.MeshStandardMaterial({
          map: T.goldMetal.map,
          bumpMap: T.goldMetal.bumpMap,
          bumpScale: 0.05,
          roughnessMap: T.goldMetal.roughnessMap,
          color: 0x3b4258,
          roughness: 0.45,
          metalness: 0.78
        }),
        // 11. 水面（山麓の夜の小川：512×512）
        streamWaterMat: new THREE.MeshStandardMaterial({
          map: T.waterRipple.map,
          bumpMap: T.waterRipple.bumpMap,
          bumpScale: 0.055,
          roughnessMap: T.waterRipple.roughnessMap,
          color: 0x63a8e8,
          roughness: 0.14,
          metalness: 0.32,
          envMapIntensity: 1.5,
          transparent: true,
          opacity: 0.9
        }),
        // 12. 3D星クリスタル（主役星・ガラス瓶内の蓄積星・飾り宝珠：512×512）
        starCrystalMat: new THREE.MeshStandardMaterial({
          map: T.starCrystal.map,
          bumpMap: T.starCrystal.bumpMap,
          bumpScale: 0.035,
          roughnessMap: T.starCrystal.roughnessMap,
          color: 0xffe074,
          emissive: 0xe69516,
          emissiveIntensity: 0.52,
          roughness: 0.22,
          metalness: 0.28,
          envMapIntensity: 1.3
        }),
        // 13. 星のつぶらな瞳・ランタン灯芯ガラス（512×512 starCrystal ベース）
        starEyeGlossMat: new THREE.MeshStandardMaterial({
          map: T.starCrystal.map,
          roughnessMap: T.starCrystal.roughnessMap,
          color: 0x261710,
          roughness: 0.12,
          metalness: 0.15
        }),
        // 14. 透明ガラス瓶（回転体ガラス器：512×512 starCrystal 微細凹凸・粗さ）
        glassJarMat: new THREE.MeshStandardMaterial({
          map: T.starCrystal.map,
          bumpMap: T.starCrystal.bumpMap,
          bumpScale: 0.01,
          roughnessMap: T.starCrystal.roughnessMap,
          color: 0xdff2ff,
          emissive: 0x294866,
          emissiveIntensity: 0.15,
          roughness: 0.09,
          metalness: 0.12,
          envMapIntensity: 1.75,
          transparent: true,
          opacity: 0.34,
          depthWrite: false
        }),
        // 15. ランタン発光ホヤ＆出口光予告オーラ（512×512 starCrystal マップ付き発光ガラス）
        warmLanternGlassMat: new THREE.MeshStandardMaterial({
          map: T.starCrystal.map,
          roughnessMap: T.starCrystal.roughnessMap,
          color: 0xffd98a,
          emissive: 0xff9e2c,
          emissiveIntensity: 0.88,
          roughness: 0.25,
          metalness: 0.05,
          transparent: true,
          opacity: 0.88
        }),
        // 16. 接地部の接触影 AO デカール（MultiplyBlending 専用）
        contactAOMat: new THREE.MeshBasicMaterial({
          map: T.contactAO,
          transparent: true,
          blending: THREE.MultiplyBlending,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
          toneMapped: false,
          fog: false
        }),
        // 17. InstancedMesh 専用：針葉樹の葉（512×512 foliageNeedle）
        instFoliageMat: new THREE.MeshStandardMaterial({
          map: T.foliageNeedle.map,
          bumpMap: T.foliageNeedle.bumpMap,
          bumpScale: 0.09,
          roughnessMap: T.foliageNeedle.roughnessMap,
          roughness: 0.82,
          metalness: 0.02
        }),
        // 18. InstancedMesh 専用：木の幹（512×512 woodGrain）
        instTrunkMat: new THREE.MeshStandardMaterial({
          map: T.woodGrain.map,
          bumpMap: T.woodGrain.bumpMap,
          bumpScale: 0.07,
          roughnessMap: T.woodGrain.roughnessMap,
          roughness: 0.78,
          metalness: 0.02
        }),
        // 19. InstancedMesh 専用：苔岩・川石（512×512 mountainRock）
        instBoulderMat: new THREE.MeshStandardMaterial({
          map: T.mountainRock.map,
          bumpMap: T.mountainRock.bumpMap,
          bumpScale: 0.1,
          roughnessMap: T.mountainRock.roughnessMap,
          roughness: 0.8,
          metalness: 0.04
        }),
        // 20. InstancedMesh 専用：草束（1024×1024 grassEarth）
        instGrassTuftMat: new THREE.MeshStandardMaterial({
          map: T.grassEarth.map,
          bumpMap: T.grassEarth.bumpMap,
          bumpScale: 0.05,
          roughnessMap: T.grassEarth.roughnessMap,
          color: 0x7fd18f,
          roughness: 0.82,
          metalness: 0.02
        }),
        // 21. InstancedMesh 専用：夜空の立体星々（512×512 starCrystal）
        instSkyStarMat: new THREE.MeshStandardMaterial({
          map: T.starCrystal.map,
          roughnessMap: T.starCrystal.roughnessMap,
          color: 0xfff0b8,
          emissive: 0xffcc55,
          emissiveIntensity: 0.75,
          roughness: 0.3,
          metalness: 0.2,
          fog: false
        })
      };
    }

    _addContactAO(parent, x, y, z, rx, rz) {
      const geo = new THREE.PlaneGeometry(rx * 2, rz * 2);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, this.materials.contactAOMat);
      mesh.position.set(x, y + 0.018, z);
      mesh.renderOrder = 1;
      parent.add(mesh);
      return mesh;
    }

    _setupSkyAndLights() {
      const skyDome = new THREE.Mesh(
        new THREE.SphereGeometry(95, 36, 24),
        this.materials.skyDomeMat
      );
      this.scene.add(skyDome);

      // 立体的な三日月（高分割トーラス＋球で造形した優しいお月さま）
      const moonGroup = new THREE.Group();
      const moonMat = this.materials.warmLanternGlassMat.clone();
      moonMat.fog = false;
      this.materials.moonSurfaceMat = moonMat;
      const moonBody = new THREE.Mesh(new THREE.SphereGeometry(2.1, 32, 24), moonMat);
      moonGroup.add(moonBody);
      moonGroup.position.set(-16, 19, -36);
      this.scene.add(moonGroup);

      // 夜空の環境光（青紫の天頂光＋深緑の地面反射）
      const hemi = new THREE.HemisphereLight(0x6d93e6, 0x243b2c, 0.72);
      this.scene.add(hemi);

      // 月明かりメインディレクショナルライト（ソフトシャドウ付き）
      const moonLight = new THREE.DirectionalLight(0xc8dcff, 0.96);
      moonLight.position.set(-11, 17, 13);
      moonLight.castShadow = true;
      moonLight.shadow.mapSize.width = 2048;
      moonLight.shadow.mapSize.height = 2048;
      moonLight.shadow.camera.near = 2;
      moonLight.shadow.camera.far = 42;
      moonLight.shadow.camera.left = -13;
      moonLight.shadow.camera.right = 13;
      moonLight.shadow.camera.top = 11;
      moonLight.shadow.camera.bottom = -9;
      moonLight.shadow.bias = -0.0006;
      this.scene.add(moonLight);

      // 広場の暖かいリム補助光
      const warmFill = new THREE.DirectionalLight(0xffb963, 0.36);
      warmFill.position.set(9, 6, 10);
      this.scene.add(warmFill);
    }

    _setupTerrainAndWater() {
      // 実在の3D起伏を持つ広場・川床・山裾メッシュ
      const terrainGeo = new THREE.PlaneGeometry(54, 44, 96, 80);
      terrainGeo.rotateX(-Math.PI / 2);
      const pos = terrainGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);

        // 手前 z = 5.8 付近に夜の小川の川床を彫り込む
        const streamCenter = 5.85 + Math.sin(x * 0.24) * 0.45;
        const distStream = Math.abs(z - streamCenter);
        let y = 0;
        if (distStream < 1.85) {
          const t = distStream / 1.85;
          y -= (1 - t * t) * 0.56;
        }

        // 外周のなだらかな丘陵起伏
        const radial = Math.sqrt(x * x * 0.5 + (z + 2) * (z + 2));
        if (radial > 9.5 && z < 4.2) {
          y += Math.pow((radial - 9.5) * 0.16, 1.35) * (0.65 + 0.35 * Math.sin(x * 0.4 + z * 0.3));
        }
        pos.setY(i, y);
      }
      terrainGeo.computeVertexNormals();

      this.terrainMesh = new THREE.Mesh(terrainGeo, this.materials.groundGrassEarthMat);
      this.terrainMesh.receiveShadow = true;
      this.scene.add(this.terrainMesh);

      // 山麓の夜の小川（3D水面メッシュ）
      const waterGeo = new THREE.PlaneGeometry(48, 3.5, 64, 16);
      waterGeo.rotateX(-Math.PI / 2);
      const wPos = waterGeo.attributes.position;
      for (let i = 0; i < wPos.count; i++) {
        const wx = wPos.getX(i);
        const wz = wPos.getZ(i);
        wPos.setZ(i, wz + Math.sin(wx * 0.24) * 0.45);
      }
      waterGeo.computeVertexNormals();
      this.waterMesh = new THREE.Mesh(waterGeo, this.materials.streamWaterMat);
      this.waterMesh.position.set(0, -0.18, 5.85);
      this.waterMesh.receiveShadow = true;
      this.scene.add(this.waterMesh);
    }

    _setupDistantRidges() {
      // 遠景の丸みのある山並み（フォグと重なって奥行きを作る実在3D山塊）
      const ridgePositions = [
        { x: -16, y: -0.5, z: -18, sx: 11, sy: 7.5, sz: 8 },
        { x: -3, y: -0.6, z: -22, sx: 14, sy: 9.2, sz: 9 },
        { x: 14, y: -0.5, z: -19, sx: 12, sy: 8.1, sz: 8.5 },
        { x: -23, y: -0.4, z: -9, sx: 8.5, sy: 5.4, sz: 7.5 },
        { x: 22, y: -0.4, z: -10, sx: 9.0, sy: 5.8, sz: 7.5 }
      ];
      const baseSphere = new THREE.SphereGeometry(1, 32, 24);
      ridgePositions.forEach((rp) => {
        const m = new THREE.Mesh(baseSphere, this.materials.mountainRockMat);
        m.position.set(rp.x, rp.y, rp.z);
        m.scale.set(rp.sx, rp.sy, rp.sz);
        this.scene.add(m);
      });
    }

    /**
     * 段階（まっすぐ→曲がり→出口2つ→曲がり＋出口2つ）に合わせて山の3D形状とトンネル門を再構築
     */
    rebuildStageGeometry(stageIndex, stageDef, ornamentCounts) {
      while (this.mountainGroup.children.length > 0) {
        this.mountainGroup.remove(this.mountainGroup.children[0]);
      }
      this.exitPortalVisuals = [];

      // 山本体の丸みのある高分割スカルプトメッシュ
      const mountainRoot = new THREE.Group();
      this.mountainGroup.add(mountainRoot);
      this.mountainBodyRoot = mountainRoot;

      const hillSpecs = this._getMountainLobesForStage(stageIndex);
      const lobeGeo = new THREE.SphereGeometry(1, 44, 32);
      // 下半分を地面になじませた丸いお山ジオメトリ
      const posAttr = lobeGeo.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vy = posAttr.getY(i);
        const vz = posAttr.getZ(i);
        const ripple = 1 + 0.045 * Math.sin(vx * 5.0 + vz * 4.0) * Math.cos(vy * 4.0);
        posAttr.setXYZ(i, vx * ripple, vy < 0 ? vy * 0.25 : vy * ripple, vz * ripple);
      }
      lobeGeo.computeVertexNormals();

      hillSpecs.forEach((hs) => {
        const rockMesh = new THREE.Mesh(lobeGeo, this.materials.mountainRockMat);
        rockMesh.position.set(hs.x, hs.y, hs.z);
        rockMesh.scale.set(hs.sx, hs.sy, hs.sz);
        rockMesh.castShadow = true;
        rockMesh.receiveShadow = true;
        mountainRoot.add(rockMesh);

        // 山頂のふっくら草苔キャップ
        const capMesh = new THREE.Mesh(lobeGeo, this.materials.mountainMossCapMat);
        capMesh.position.set(hs.x, hs.y + hs.sy * 0.14, hs.z);
        capMesh.scale.set(hs.sx * 0.91, hs.sy * 0.88, hs.sz * 0.91);
        capMesh.castShadow = true;
        capMesh.receiveShadow = true;
        mountainRoot.add(capMesh);

        this._addContactAO(mountainRoot, hs.x, 0, hs.z, hs.sx * 1.12, hs.sz * 1.12);
      });

      // トンネルの通り道が山の外見からもコミカルに想像できる「トンネル背骨の隆起（TubeGeometry）」
      stageDef.exits.forEach((ex) => {
        const curvePts = ex.tunnelControlPoints.map((p) => new THREE.Vector3(p.x, p.y + 0.52, p.z));
        let curve;
        if (curvePts.length === 2) {
          curve = new THREE.LineCurve3(curvePts[0], curvePts[1]);
        } else {
          curve = new THREE.CatmullRomCurve3(curvePts);
        }
        const ridgeTubeGeo = new THREE.TubeGeometry(curve, 28, 1.18, 20, false);
        const ridgeMesh = new THREE.Mesh(ridgeTubeGeo, this.materials.mountainMossCapMat);
        ridgeMesh.scale.set(1.0, 0.82, 1.0);
        ridgeMesh.castShadow = true;
        ridgeMesh.receiveShadow = true;
        mountainRoot.add(ridgeMesh);
      });

      // 入口の石造トンネル門（山の上奥に顔を出し、星が吸い込まれる様子がはっきり見える）
      const entryPortal = this._buildStonePortalMesh({
        isEntry: true,
        scale: 0.86
      });
      entryPortal.group.position.set(stageDef.entryPos.x, stageDef.entryPos.y - 0.65, stageDef.entryPos.z);
      entryPortal.group.lookAt(
        stageDef.entryPos.x + stageDef.entryFacing.x * 4,
        stageDef.entryPos.y - 0.55,
        stageDef.entryPos.z + stageDef.entryFacing.z * 4
      );
      mountainRoot.add(entryPortal.group);

      // 各出口の石造トンネル門（光の予告ライト＋金の輪の飾りソケット付き）
      stageDef.exits.forEach((ex, idx) => {
        const portal = this._buildStonePortalMesh({
          isEntry: false,
          scale: 1.05
        });
        portal.group.position.set(ex.pos.x, 0.02, ex.pos.z);
        portal.group.lookAt(
          ex.pos.x + ex.normal.x * 5,
          0.02,
          ex.pos.z + ex.normal.z * 5
        );
        mountainRoot.add(portal.group);
        this._addContactAO(mountainRoot, ex.pos.x, 0, ex.pos.z + 0.15, 1.9, 1.3);

        // 既に溜まっている金の輪の飾り個数を反映
        const count = (ornamentCounts && ornamentCounts[idx]) ? ornamentCounts[idx] : 0;
        this._syncPortalOrnaments(portal, count);
        this.exitPortalVisuals.push(portal);
      });
    }

    _getMountainLobesForStage(stageIndex) {
      if (stageIndex === 0) {
        // 第1段階：まっすぐなトンネルの素朴な1つ山
        return [
          { x: -1.1, y: 0.0, z: -1.15, sx: 3.8, sy: 3.7, sz: 2.85 },
          { x: -3.4, y: 0.0, z: -1.65, sx: 2.3, sy: 2.7, sz: 2.2 },
          { x: 1.9, y: 0.0, z: -1.25, sx: 2.4, sy: 2.8, sz: 2.2 }
        ];
      }
      if (stageIndex === 1) {
        // 第2段階：右へぐにゃりと膨らんだ「曲がったトンネル」の山
        return [
          { x: -1.5, y: 0.0, z: -1.45, sx: 3.4, sy: 3.8, sz: 2.65 },
          { x: 1.65, y: 0.0, z: -0.75, sx: 3.55, sy: 3.55, sz: 2.85 },
          { x: 3.35, y: 0.0, z: -0.55, sx: 2.15, sy: 2.55, sz: 2.15 }
        ];
      }
      if (stageIndex === 2) {
        // 第3段階：左右2つの出口を持つ双子峰トンネル山
        return [
          { x: 0.0, y: 0.0, z: -1.55, sx: 3.5, sy: 4.05, sz: 2.7 },
          { x: -2.65, y: 0.0, z: -0.7, sx: 2.85, sy: 3.25, sz: 2.55 },
          { x: 2.65, y: 0.0, z: -0.7, sx: 2.85, sy: 3.25, sz: 2.55 }
        ];
      }
      // 第4段階：左ショート＋右ロング曲がりの非対称2出口トンネル山
      return [
        { x: -2.25, y: 0.0, z: -1.1, sx: 2.95, sy: 3.55, sz: 2.65 },
        { x: 0.55, y: 0.0, z: -1.35, sx: 3.35, sy: 3.95, sz: 2.7 },
        { x: 2.95, y: 0.0, z: -0.65, sx: 2.95, sy: 3.3, sz: 2.65 }
      ];
    }

    /**
     * 面取り押し出しアーチ石・木製冠梁・奥行きボア・光予告ライト・金の輪飾りソケットを備えた石造トンネル門
     */
    _buildStonePortalMesh(opts) {
      const isEntry = !!opts.isEntry;
      const sc = opts.scale || 1.0;
      const group = new THREE.Group();
      group.scale.setScalar(sc);

      const archShape = createArchShape(2.85, 2.75, 1.42, 0.52);
      const archGeo = new THREE.ExtrudeGeometry(archShape, {
        depth: 0.78,
        bevelEnabled: true,
        bevelSegments: 4,
        steps: 1,
        bevelSize: 0.07,
        bevelThickness: 0.07,
        curveSegments: 24
      });
      archGeo.translate(0, 0, -0.39);
      const archMesh = new THREE.Mesh(archGeo, this.materials.portalStoneMasonryMat);
      archMesh.castShadow = true;
      archMesh.receiveShadow = true;
      group.add(archMesh);

      // 左右の回転体石柱台座
      const plinthProfile = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.46, 0.0),
        new THREE.Vector2(0.44, 0.18),
        new THREE.Vector2(0.36, 0.28),
        new THREE.Vector2(0.36, 0.34),
        new THREE.Vector2(0.0, 0.34)
      ];
      const plinthGeo = new THREE.LatheGeometry(plinthProfile, 24);
      [-1.14, 1.14].forEach((px) => {
        const plinth = new THREE.Mesh(plinthGeo, this.materials.portalStoneMasonryMat);
        plinth.position.set(px, 0, 0.06);
        plinth.castShadow = true;
        plinth.receiveShadow = true;
        group.add(plinth);
      });

      // 上部の丸太冠梁（面取り角材）
      const beamShape = createRoundedRectShape(3.25, 0.32, 0.09);
      const beamGeo = new THREE.ExtrudeGeometry(beamShape, {
        depth: 0.62,
        bevelEnabled: true,
        bevelSegments: 3,
        steps: 1,
        bevelSize: 0.04,
        bevelThickness: 0.04
      });
      beamGeo.translate(0, 0, -0.22);
      const beamMesh = new THREE.Mesh(beamGeo, this.materials.timberWoodMat);
      beamMesh.position.set(0, 2.84, 0.08);
      beamMesh.castShadow = true;
      group.add(beamMesh);

      // トンネル内部の奥行き円筒ボア（光の予告で内側が明るく輝く）
      const boreMat = this.materials.tunnelBoreLiningMat.clone();
      const boreGeo = new THREE.CylinderGeometry(0.96, 0.96, 1.85, 28, 1, false);
      boreGeo.rotateX(Math.PI / 2);
      const boreMesh = new THREE.Mesh(boreGeo, boreMat);
      boreMesh.position.set(0, 1.35, -0.78);
      group.add(boreMesh);

      // 奥の暗がり蓋ディスク（星が出てくる直前に黄金色に発光）
      const glowCoreMat = this.materials.warmLanternGlassMat.clone();
      glowCoreMat.emissiveIntensity = isEntry ? 0.25 : 0.04;
      glowCoreMat.opacity = isEntry ? 0.45 : 0.16;
      const glowCore = new THREE.Mesh(new THREE.CircleGeometry(0.92, 28), glowCoreMat);
      glowCore.position.set(0, 1.35, -0.18);
      group.add(glowCore);

      let premonitionLight = null;
      let ambushGuideRing = null;
      let missBoingRing = null;
      const ornamentGroup = new THREE.Group();
      group.add(ornamentGroup);

      if (!isEntry) {
        premonitionLight = new THREE.PointLight(0xffbe4f, 0.0, 6.8, 2);
        premonitionLight.position.set(0, 1.48, 0.55);
        group.add(premonitionLight);

        // 出口前の淡い待ち伏せガイドリング
        const guideMat = this.materials.warmLanternGlassMat.clone();
        guideMat.opacity = 0.22;
        guideMat.emissiveIntensity = 0.35;
        ambushGuideRing = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.04, 14, 48), guideMat);
        ambushGuideRing.position.set(0, 1.52, 0.52);
        group.add(ambushGuideRing);

        // 外した瞬間にポヨンと広がるコミカルリング
        const boingMat = this.materials.warmLanternGlassMat.clone();
        boingMat.opacity = 0;
        missBoingRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.075, 14, 40), boingMat);
        missBoingRing.position.set(0, 1.52, 0.58);
        missBoingRing.visible = false;
        group.add(missBoingRing);
      } else {
        // 入口門の両脇の小さな案内灯
        [-1.35, 1.35].forEach((lx) => {
          const miniLamp = new THREE.Mesh(
            new THREE.SphereGeometry(0.16, 16, 12),
            this.materials.warmLanternGlassMat
          );
          miniLamp.position.set(lx, 2.25, 0.42);
          group.add(miniLamp);
        });
      }

      return {
        group,
        boreMat,
        glowCore,
        glowCoreMat,
        premonitionLight,
        ambushGuideRing,
        missBoingRing,
        ornamentGroup,
        ornamentMeshes: []
      };
    }

    /**
     * 溜まるもの②：トンネルの出口に増えていく「金の輪の飾り」を実在の3Dトーラス＆宝珠で追加
     */
    _syncPortalOrnaments(portal, targetCount) {
      while (portal.ornamentMeshes.length < targetCount) {
        const idx = portal.ornamentMeshes.length;
        const orn = new THREE.Group();

        const ringGeo = new THREE.TorusGeometry(0.21, 0.055, 16, 32);
        const ringMesh = new THREE.Mesh(ringGeo, this.materials.hammeredGoldMat);
        ringMesh.castShadow = true;
        orn.add(ringMesh);

        const gemMesh = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.085, 1),
          this.materials.starCrystalMat
        );
        gemMesh.position.set(0, 0.21, 0.03);
        orn.add(gemMesh);

        // アーチ石の縁に沿って半円状→2重冠へと華やかに並ぶ配置座標
        const tier = Math.floor(idx / 9);
        const slot = idx % 9;
        const angle = Math.PI * (0.92 - (slot / 8) * 0.84);
        const radius = 1.24 + tier * 0.32;
        orn.position.set(
          Math.cos(angle) * radius,
          1.34 + Math.sin(angle) * radius,
          0.44 + tier * 0.07
        );
        orn.rotation.z = angle - Math.PI * 0.5;
        orn.userData.popScale = 0.01;
        portal.ornamentGroup.add(orn);
        portal.ornamentMeshes.push(orn);
      }
    }

    /**
     * 左前：金の輪の待機クッション台 ／ 右前：織布テーブルと透明回転体ガラス瓶（溜まるもの①）
     */
    _setupStandAndTableAndJar() {
      const standPos = window.TunnelSim.STAND_POS;

      // 1. 金の輪の待機クッション台（x = -5.0, z = 2.85）
      this.standGroup = new THREE.Group();
      this.standGroup.position.set(standPos.x, 0, standPos.z);
      this.scene.add(this.standGroup);
      this._addContactAO(this.standGroup, 0, 0, 0, 1.35, 1.35);

      const standPedestalProfile = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.88, 0.0),
        new THREE.Vector2(0.82, 0.14),
        new THREE.Vector2(0.42, 0.28),
        new THREE.Vector2(0.34, 0.68),
        new THREE.Vector2(0.68, 0.82),
        new THREE.Vector2(0.76, 0.92),
        new THREE.Vector2(0.0, 0.92)
      ];
      const pedestalMesh = new THREE.Mesh(
        new THREE.LatheGeometry(standPedestalProfile, 32),
        this.materials.timberWoodMat
      );
      pedestalMesh.castShadow = true;
      pedestalMesh.receiveShadow = true;
      this.standGroup.add(pedestalMesh);

      // ふっくら面取りベルベット織布クッション
      const cushionShape = createRoundedRectShape(1.42, 1.12, 0.34);
      const cushionGeo = new THREE.ExtrudeGeometry(cushionShape, {
        depth: 0.22,
        bevelEnabled: true,
        bevelSegments: 5,
        steps: 1,
        bevelSize: 0.12,
        bevelThickness: 0.12
      });
      cushionGeo.rotateX(Math.PI / 2);
      const cushionMesh = new THREE.Mesh(cushionGeo, this.materials.wovenClothMat);
      cushionMesh.position.set(0, 1.08, 0);
      cushionMesh.castShadow = true;
      cushionMesh.receiveShadow = true;
      this.standGroup.add(cushionMesh);

      // 待機台の誘い光リング（輪が未配置の時に優しく脈動）
      this.standHaloMesh = new THREE.Mesh(
        new THREE.TorusGeometry(1.18, 0.045, 14, 48),
        this.materials.warmLanternGlassMat
      );
      this.standHaloMesh.rotation.x = Math.PI / 2;
      this.standHaloMesh.position.set(0, 1.15, 0);
      this.standGroup.add(this.standHaloMesh);

      // 2. 右前：木製テーブル＋刺繍織布ランナー＋3D透明ガラス瓶（x = +4.95, z = 2.85）
      this.jarStationGroup = new THREE.Group();
      this.jarStationGroup.position.set(4.95, 0, 2.85);
      this.scene.add(this.jarStationGroup);
      this._addContactAO(this.jarStationGroup, 0, 0, 0, 1.65, 1.55);

      const tableProfile = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.95, 0.0),
        new THREE.Vector2(0.86, 0.14),
        new THREE.Vector2(0.36, 0.28),
        new THREE.Vector2(0.30, 0.72),
        new THREE.Vector2(1.22, 0.84),
        new THREE.Vector2(1.28, 0.96),
        new THREE.Vector2(0.0, 0.96)
      ];
      const tableMesh = new THREE.Mesh(
        new THREE.LatheGeometry(tableProfile, 36),
        this.materials.timberWoodMat
      );
      tableMesh.castShadow = true;
      tableMesh.receiveShadow = true;
      this.jarStationGroup.add(tableMesh);

      // テーブル上の織布クロス
      const clothShape = createRoundedRectShape(1.92, 1.65, 0.36);
      const clothGeo = new THREE.ExtrudeGeometry(clothShape, {
        depth: 0.06,
        bevelEnabled: true,
        bevelSegments: 3,
        steps: 1,
        bevelSize: 0.05,
        bevelThickness: 0.04
      });
      clothGeo.rotateX(Math.PI / 2);
      const clothMesh = new THREE.Mesh(clothGeo, this.materials.wovenClothMat);
      clothMesh.position.set(0, 1.02, 0);
      clothMesh.castShadow = true;
      clothMesh.receiveShadow = true;
      this.jarStationGroup.add(clothMesh);

      // ガラス瓶本体（単調増加Yの回転体プロファイル）
      this.glassJarGroup = new THREE.Group();
      this.glassJarGroup.position.set(0, 1.03, 0);
      this.jarStationGroup.add(this.glassJarGroup);

      const jarBaseMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.78, 0.84, 0.12, 32),
        this.materials.hammeredGoldMat
      );
      jarBaseMesh.position.y = 0.06;
      jarBaseMesh.castShadow = true;
      this.glassJarGroup.add(jarBaseMesh);

      const jarProfile = [
        new THREE.Vector2(0.01, 0.10),
        new THREE.Vector2(0.76, 0.10),
        new THREE.Vector2(0.96, 0.42),
        new THREE.Vector2(0.98, 0.92),
        new THREE.Vector2(0.86, 1.32),
        new THREE.Vector2(0.58, 1.54),
        new THREE.Vector2(0.62, 1.68),
        new THREE.Vector2(0.74, 1.78)
      ];
      const jarGeo = new THREE.LatheGeometry(jarProfile, 44);
      this.glassJarMesh = new THREE.Mesh(jarGeo, this.materials.glassJarMat);
      this.glassJarMesh.renderOrder = 4;
      this.glassJarGroup.add(this.glassJarMesh);

      // 瓶の首の真鍮ゴールド飾り帯
      const neckBand = new THREE.Mesh(
        new THREE.TorusGeometry(0.61, 0.055, 16, 36),
        this.materials.hammeredGoldMat
      );
      neckBand.rotation.x = Math.PI / 2;
      neckBand.position.y = 1.56;
      this.glassJarGroup.add(neckBand);

      // 瓶の中に溜まっていく3D星コンテナと内部発光ライト
      this.jarStarsContainer = new THREE.Group();
      this.glassJarGroup.add(this.jarStarsContainer);
      this.jarStarMeshes = [];

      this.jarInnerLight = new THREE.PointLight(0xffcb57, 0.25, 5.8, 2);
      this.jarInnerLight.position.set(0, 0.85, 0);
      this.glassJarGroup.add(this.jarInnerLight);

      this.jarBounceTimer = 0;

      // 瓶の中に溜まる星用の共通面取りジオメトリ
      const miniStarShape = createRoundedStarShape(0.24, 0.115, 5);
      this.miniStarGeo = new THREE.ExtrudeGeometry(miniStarShape, {
        depth: 0.10,
        bevelEnabled: true,
        bevelSegments: 3,
        steps: 1,
        bevelSize: 0.04,
        bevelThickness: 0.045,
        curveSegments: 10
      });
      this.miniStarGeo.center();
    }

    /**
     * プレイヤーがドラッグ／タップで動かして待ち伏せる大きな「金の輪」3Dアクター
     */
    _setupGoldenRingActor() {
      this.ringActor = new THREE.Group();
      this.scene.add(this.ringActor);

      const mainTorus = new THREE.Mesh(
        new THREE.TorusGeometry(1.12, 0.20, 28, 72),
        this.materials.hammeredGoldMat
      );
      mainTorus.castShadow = true;
      mainTorus.receiveShadow = true;
      this.ringActor.add(mainTorus);

      // 輪の周囲8箇所の宝珠スタッドと彫金バンド
      const studGeo = new THREE.SphereGeometry(0.11, 18, 14);
      const collarGeo = new THREE.TorusGeometry(0.21, 0.038, 12, 24);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const cx = Math.cos(a) * 1.12;
        const cy = Math.sin(a) * 1.12;

        const collar = new THREE.Mesh(collarGeo, this.materials.hammeredGoldMat);
        collar.position.set(cx, cy, 0);
        collar.rotation.x = Math.cos(a) * (Math.PI * 0.5);
        collar.rotation.y = Math.sin(a) * (Math.PI * 0.5);
        this.ringActor.add(collar);

        const stud = new THREE.Mesh(studGeo, this.materials.starCrystalMat);
        stud.position.set(Math.cos(a) * 1.31, Math.sin(a) * 1.31, 0);
        this.ringActor.add(stud);
      }

      // 下部の木製＆真鍮持ち手グリップ（子どもが掴みやすい見た目）
      const handleProfile = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.22, 0.02),
        new THREE.Vector2(0.26, 0.16),
        new THREE.Vector2(0.21, 0.42),
        new THREE.Vector2(0.25, 0.56),
        new THREE.Vector2(0.0, 0.60)
      ];
      const handleMesh = new THREE.Mesh(
        new THREE.LatheGeometry(handleProfile, 24),
        this.materials.timberWoodMat
      );
      handleMesh.position.set(0, -1.72, 0);
      handleMesh.castShadow = true;
      this.ringActor.add(handleMesh);

      // 待ち伏せ完了時に輪の内側に張られる金色の吸着フィールド膜
      this.ringAuraMat = this.materials.warmLanternGlassMat.clone();
      this.ringAuraMat.opacity = 0.12;
      this.ringAuraMat.side = THREE.DoubleSide;
      this.ringAuraDisk = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.96, 36), this.ringAuraMat);
      this.ringActor.add(this.ringAuraDisk);
    }

    /**
     * 主役のふっくら面取り3D星アクター＋速度が視覚的にわかる3D星屑トレイル＋吸着バースト粒子
     */
    _setupHeroStarAndParticles() {
      this.starActor = new THREE.Group();
      this.scene.add(this.starActor);

      const heroStarShape = createRoundedStarShape(0.62, 0.31, 5);
      const heroStarGeo = new THREE.ExtrudeGeometry(heroStarShape, {
        depth: 0.24,
        bevelEnabled: true,
        bevelSegments: 5,
        steps: 2,
        bevelSize: 0.095,
        bevelThickness: 0.11,
        curveSegments: 16
      });
      heroStarGeo.center();
      this.heroStarMesh = new THREE.Mesh(heroStarGeo, this.materials.starCrystalMat);
      this.heroStarMesh.castShadow = true;
      this.starActor.add(this.heroStarMesh);

      // 怖くない愛嬌のあるつぶらな丸目（コミカルなキャラクター性）
      const eyeGeo = new THREE.SphereGeometry(0.068, 16, 12);
      [-0.145, 0.145].forEach((ex) => {
        const eye = new THREE.Mesh(eyeGeo, this.materials.starEyeGlossMat);
        eye.position.set(ex, 0.05, 0.21);
        eye.scale.set(0.9, 1.18, 0.65);
        this.heroStarMesh.add(eye);
      });

      this.starGlowLight = new THREE.PointLight(0xffcf5c, 1.15, 6.5, 2);
      this.starActor.add(this.starGlowLight);

      // 3D立体星屑トレイル（スプライト禁止のため Octahedron 3Dメッシュで構成）
      this.trailNodes = [];
      const trailGeo = new THREE.OctahedronGeometry(0.14, 1);
      for (let i = 0; i < 14; i++) {
        const m = new THREE.Mesh(trailGeo, this.materials.starCrystalMat);
        m.visible = false;
        this.scene.add(m);
        this.trailNodes.push({
          mesh: m,
          pos: new THREE.Vector3()
        });
      }
      this.trailHistory = [];

      // キャッチ時＆瓶投入時の3D祝祭スパークルバースト粒子
      this.burstParticles = [];
      const burstGeo = new THREE.OctahedronGeometry(0.12, 0);
      for (let i = 0; i < 24; i++) {
        const mesh = new THREE.Mesh(burstGeo, this.materials.starCrystalMat);
        mesh.visible = false;
        this.scene.add(mesh);
        this.burstParticles.push({
          mesh,
          vel: new THREE.Vector3(),
          life: 0,
          maxLife: 0.6
        });
      }
    }

    /**
     * InstancedMesh による木々・苔岩・草束・夜空の立体星の高密度配置
     */
    _setupInstancedScenery() {
      const dummy = new THREE.Object3D();

      // 1. 針葉樹林（44本 × 幹 + 下段葉 + 上段葉）
      const treeCoords = [];
      for (let i = 0; i < 44; i++) {
        const angle = (i / 44) * Math.PI * 1.42 - Math.PI * 1.21;
        const radius = 8.4 + (i % 5) * 1.85 + ((i * 7) % 3) * 0.8;
        const tx = Math.cos(angle) * radius * 1.18;
        const tz = Math.sin(angle) * radius * 0.78 - 2.4;
        if (tz > 4.1 && Math.abs(tx) < 8.5) continue;
        if (Math.abs(tx) < 6.4 && tz > -3.8 && tz < 3.9) continue;
        const sc = 0.78 + ((i * 13) % 7) * 0.11;
        treeCoords.push({ x: tx, z: tz, sc, rot: i * 1.3 });
      }

      const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 1.15, 12);
      const coneLowGeo = new THREE.ConeGeometry(0.95, 1.95, 16);
      const coneHighGeo = new THREE.ConeGeometry(0.72, 1.65, 16);

      const instTrunks = new THREE.InstancedMesh(trunkGeo, this.materials.instTrunkMat, treeCoords.length);
      const instConeLow = new THREE.InstancedMesh(coneLowGeo, this.materials.instFoliageMat, treeCoords.length);
      const instConeHigh = new THREE.InstancedMesh(coneHighGeo, this.materials.instFoliageMat, treeCoords.length);
      instTrunks.castShadow = true;
      instConeLow.castShadow = true;
      instConeHigh.castShadow = true;
      instConeLow.receiveShadow = true;

      treeCoords.forEach((tc, idx) => {
        dummy.position.set(tc.x, 0.55 * tc.sc, tc.z);
        dummy.rotation.set(0, tc.rot, 0);
        dummy.scale.setScalar(tc.sc);
        dummy.updateMatrix();
        instTrunks.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(tc.x, 1.65 * tc.sc, tc.z);
        dummy.updateMatrix();
        instConeLow.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(tc.x, 2.65 * tc.sc, tc.z);
        dummy.updateMatrix();
        instConeHigh.setMatrixAt(idx, dummy.matrix);

        this._addContactAO(this.scene, tc.x, 0, tc.z, 0.95 * tc.sc, 0.95 * tc.sc);
      });
      instTrunks.instanceMatrix.needsUpdate = true;
      instConeLow.instanceMatrix.needsUpdate = true;
      instConeHigh.instanceMatrix.needsUpdate = true;
      this.scene.add(instTrunks, instConeLow, instConeHigh);

      // 2. 川岸・山裾の苔岩（64個）
      const boulderGeo = new THREE.DodecahedronGeometry(0.42, 2);
      const boulderCount = 64;
      const instBoulders = new THREE.InstancedMesh(boulderGeo, this.materials.instBoulderMat, boulderCount);
      instBoulders.castShadow = true;
      instBoulders.receiveShadow = true;

      for (let i = 0; i < boulderCount; i++) {
        let bx;
        let by = 0.08;
        let bz;
        if (i < 36) {
          // 夜の小川の両岸に並ぶ丸石
          bx = -14 + (i / 35) * 28;
          const side = (i % 2 === 0) ? -1.78 : 1.78;
          bz = 5.85 + Math.sin(bx * 0.24) * 0.45 + side + ((i * 5) % 3 - 1) * 0.16;
          by = -0.02;
        } else {
          const k = i - 36;
          const a = (k / 28) * Math.PI * 1.3 - Math.PI * 1.15;
          const r = 6.6 + (k % 4) * 1.25;
          bx = Math.cos(a) * r * 1.15;
          bz = Math.sin(a) * r * 0.72 - 0.8;
        }
        const sx = 0.65 + (i % 5) * 0.18;
        const sy = 0.45 + (i % 3) * 0.14;
        const sz = 0.6 + ((i + 2) % 4) * 0.17;
        dummy.position.set(bx, by, bz);
        dummy.rotation.set(i * 0.4, i * 1.1, i * 0.25);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        instBoulders.setMatrixAt(i, dummy.matrix);
      }
      instBoulders.instanceMatrix.needsUpdate = true;
      this.scene.add(instBoulders);

      // 3. 広場の草束（84株）
      const tuftGeo = new THREE.ConeGeometry(0.14, 0.44, 7);
      const tuftCount = 84;
      const instTufts = new THREE.InstancedMesh(tuftGeo, this.materials.instGrassTuftMat, tuftCount);
      for (let i = 0; i < tuftCount; i++) {
        const angle = i * 2.39996;
        const rad = 3.8 + (i % 12) * 0.78;
        const gx = Math.cos(angle) * rad * 1.25;
        let gz = Math.sin(angle) * rad * 0.75 + 0.6;
        if (Math.abs(gz - 5.85) < 2.0) gz -= 2.6;
        dummy.position.set(gx, 0.18, gz);
        dummy.rotation.set(0.12 * Math.sin(i), i * 0.9, 0.12 * Math.cos(i));
        const gs = 0.7 + (i % 4) * 0.22;
        dummy.scale.set(gs, gs * 1.15, gs);
        dummy.updateMatrix();
        instTufts.setMatrixAt(i, dummy.matrix);
      }
      instTufts.instanceMatrix.needsUpdate = true;
      this.scene.add(instTufts);

      // 4. 夜空に瞬く立体星（110個：3D空間に奥行き配置された実在メッシュなのでカメラ視差で立体移動する）
      const skyStarGeo = new THREE.OctahedronGeometry(0.22, 0);
      const skyStarCount = 110;
      this.instSkyStars = new THREE.InstancedMesh(skyStarGeo, this.materials.instSkyStarMat, skyStarCount);
      for (let i = 0; i < skyStarCount; i++) {
        const az = ((i / skyStarCount) - 0.5) * Math.PI * 1.35;
        const el = 0.16 + ((i * 17) % 29) / 29 * 0.58;
        const dist = 28 + (i % 7) * 5.5;
        const sx = Math.sin(az) * Math.cos(el) * dist * 1.35;
        const sy = 5.5 + Math.sin(el) * dist * 0.72;
        const sz = -Math.cos(az) * Math.cos(el) * dist - 6;
        const sc = 0.55 + (i % 5) * 0.24;
        dummy.position.set(sx, sy, sz);
        dummy.rotation.set(i * 0.5, i * 0.8, 0);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        this.instSkyStars.setMatrixAt(i, dummy.matrix);
      }
      this.instSkyStars.instanceMatrix.needsUpdate = true;
      this.scene.add(this.instSkyStars);
    }

    _setupLanterns() {
      // 山の広場を暖かく照らす木柱ランタン2基
      const positions = [
        { x: -6.35, z: 1.05 },
        { x: 6.35, z: 1.05 }
      ];
      positions.forEach((lp) => {
        const g = new THREE.Group();
        g.position.set(lp.x, 0, lp.z);
        this.scene.add(g);
        this._addContactAO(g, 0, 0, 0, 0.85, 0.85);

        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.15, 2.55, 16),
          this.materials.timberWoodMat
        );
        post.position.y = 1.27;
        post.castShadow = true;
        g.add(post);

        const arm = new THREE.Mesh(
          new THREE.CylinderGeometry(0.07, 0.07, 0.75, 12),
          this.materials.timberWoodMat
        );
        arm.rotation.z = Math.PI / 2;
        arm.position.set(lp.x < 0 ? 0.28 : -0.28, 2.42, 0);
        g.add(arm);

        const lx = lp.x < 0 ? 0.56 : -0.56;
        const cap = new THREE.Mesh(
          new THREE.ConeGeometry(0.28, 0.24, 16),
          this.materials.wroughtIronMat
        );
        cap.position.set(lx, 2.26, 0);
        g.add(cap);

        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.19, 18, 14),
          this.materials.warmLanternGlassMat
        );
        bulb.position.set(lx, 2.04, 0);
        g.add(bulb);

        const light = new THREE.PointLight(0xffb44c, 0.85, 9.5, 2);
        light.position.set(lx, 2.0, 0.2);
        g.add(light);
      });
    }

    spawnCelebrationBurst(worldPos, count) {
      let spawned = 0;
      const target = count || 12;
      for (let i = 0; i < this.burstParticles.length && spawned < target; i++) {
        const bp = this.burstParticles[i];
        if (bp.life <= 0) {
          bp.life = bp.maxLife;
          bp.mesh.visible = true;
          bp.mesh.position.set(worldPos.x, worldPos.y, worldPos.z);
          const a = (spawned / target) * Math.PI * 2;
          const spd = 2.2 + (spawned % 3) * 0.9;
          bp.vel.set(Math.cos(a) * spd, 1.8 + (spawned % 4) * 0.7, Math.sin(a) * spd * 0.7 + 0.8);
          spawned++;
        }
      }
    }

    /**
     * スクリーン座標 (clientX, clientY) から3D空間の操作平面座標へレイキャスト変換
     */
    screenToAmbushWorld(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      this.raycaster.setFromCamera({ x: nx, y: ny }, this.camera);
      const hit = new THREE.Vector3();
      const ok = this.raycaster.ray.intersectPlane(this.interactionPlane, hit);
      if (!ok) {
        return { x: nx * 5.5, y: 1.8 + ny * 2.0, z: 1.85 };
      }
      return { x: hit.x, y: hit.y, z: hit.z };
    }

    /**
     * タップ／ドラッグ開始点が金の輪本体またはトンネル出口付近かどうかを判定
     */
    isPointNearRingOrControls(worldPt, sim) {
      const dx = worldPt.x - sim.ring.pos.x;
      const dy = worldPt.y - sim.ring.pos.y;
      if (Math.sqrt(dx * dx + dy * dy) <= 2.35) return true;
      for (let i = 0; i < sim.exits.length; i++) {
        const ex = sim.exits[i].ambushPos;
        const edx = worldPt.x - ex.x;
        const edy = worldPt.y - ex.y;
        if (Math.sqrt(edx * edx + edy * edy) <= 2.35) return true;
      }
      return false;
    }

    /**
     * ガラス瓶の中の3D星メッシュ蓄積を同期
     */
    syncJarStars(jarStarRecords) {
      while (this.jarStarMeshes.length < jarStarRecords.length) {
        const rec = jarStarRecords[this.jarStarMeshes.length];
        const m = new THREE.Mesh(this.miniStarGeo, this.materials.starCrystalMat);
        m.position.set(rec.localOffset.x, rec.localOffset.y, rec.localOffset.z);
        m.rotation.set(0.25 * (rec.index % 3), rec.rotY, 0.2 * (rec.index % 2));
        m.userData.popScale = 0.05;
        this.jarStarsContainer.add(m);
        this.jarStarMeshes.push(m);
        this.jarBounceTimer = 0.42;
      }
      if (jarStarRecords.length === 0 && this.jarStarMeshes.length > 0) {
        while (this.jarStarsContainer.children.length > 0) {
          this.jarStarsContainer.remove(this.jarStarsContainer.children[0]);
        }
        this.jarStarMeshes = [];
      }
      this.jarInnerLight.intensity = Math.min(2.35, 0.25 + jarStarRecords.length * 0.16);
    }

    resize(width, height) {
      this.width = Math.max(1, width);
      this.height = Math.max(1, height);
      this.renderer.setSize(this.width, this.height, false);
      this.camera.aspect = this.width / this.height;
      this.camera.updateProjectionMatrix();
    }

    /**
     * シミュレーション状態を3Dメッシュ・ライト・透視カメラ視差へ反映して描画
     */
    updateAndRender(sim, dt) {
      const safeDt = Math.max(0.001, Math.min(0.05, dt));
      this.elapsedTime += safeDt;
      const t = this.elapsedTime;

      // 水面のさざ波スクロール
      if (this.textures.waterRipple && this.textures.waterRipple.map) {
        this.textures.waterRipple.map.offset.x = (t * 0.035) % 1;
        this.textures.waterRipple.map.offset.y = Math.sin(t * 0.4) * 0.04;
        this.textures.waterRipple.bumpMap.offset.copy(this.textures.waterRipple.map.offset);
      }

      // 山の段階変形時のコミカルなぷるんバウンス
      if (this.mountainBodyRoot) {
        if (sim.stageMorphTimer > 0) {
          const p = sim.stageMorphTimer / 1.1;
          const wobble = Math.sin(p * Math.PI * 5) * p * 0.14;
          this.mountainBodyRoot.scale.set(1 + wobble, 1 - wobble * 0.85, 1 + wobble * 0.5);
        } else {
          this.mountainBodyRoot.scale.set(1, 1, 1);
        }
      }

      // 1. 金の輪アクターの更新
      this.ringActor.position.set(sim.ring.pos.x, sim.ring.pos.y, sim.ring.pos.z);
      let ringScale = 1.0;
      if (sim.ring.captureAnimTimer > 0) {
        const cp = sim.ring.captureAnimTimer / 0.45;
        ringScale = 1.0 + Math.sin(cp * Math.PI * 3) * 0.22 * cp;
      } else if (sim.ring.mode === 'AMBUSH_LOCKED') {
        ringScale = 1.04 + Math.sin(t * 4.5) * 0.025;
      }
      this.ringActor.scale.setScalar(ringScale);

      if (sim.ring.missWobbleTimer > 0) {
        const wp = sim.ring.missWobbleTimer / 0.55;
        this.ringActor.rotation.z = Math.sin(wp * Math.PI * 7) * 0.28 * wp;
        this.ringActor.rotation.y = Math.sin(wp * Math.PI * 5) * 0.22 * wp;
      } else if (sim.ring.mode === 'DOCKED_ON_STAND') {
        this.ringActor.rotation.z = Math.sin(t * 2.1) * 0.06;
        this.ringActor.rotation.y = 0.26;
      } else {
        this.ringActor.rotation.z *= 0.85;
        this.ringActor.rotation.y = -sim.ring.pos.x * 0.05;
      }
      this.ringAuraMat.opacity = sim.ring.mode === 'AMBUSH_LOCKED'
        ? (0.24 + Math.sin(t * 6) * 0.06)
        : 0.08;

      // 待機台の誘い光ハロー
      this.standHaloMesh.visible = sim.standHaloActive;
      if (sim.standHaloActive) {
        const hs = 1.0 + Math.sin(t * 4.2) * 0.11;
        this.standHaloMesh.scale.setScalar(hs);
      }

      // 2. 各トンネル出口の「光の予告」「金の輪の飾り」「空振りポヨン輪」更新
      for (let i = 0; i < this.exitPortalVisuals.length && i < sim.exits.length; i++) {
        const pv = this.exitPortalVisuals[i];
        const ex = sim.exits[i];

        this._syncPortalOrnaments(pv, ex.ornamentCount);
        for (let k = 0; k < pv.ornamentMeshes.length; k++) {
          const om = pv.ornamentMeshes[k];
          if (om.userData.popScale < 1) {
            om.userData.popScale = Math.min(1, om.userData.popScale + safeDt * 5.2);
            const overshoot = om.userData.popScale < 1
              ? om.userData.popScale * 1.16
              : 1.0;
            om.scale.setScalar(overshoot);
          }
        }

        if (ex.premonitionActive) {
          const pulse = 0.72 + 0.28 * Math.sin(t * 22);
          const inten = ex.premonitionIntensity * pulse;
          pv.premonitionLight.intensity = 2.4 * inten + 0.6;
          pv.boreMat.emissiveIntensity = 0.85 * inten + 0.2;
          pv.glowCoreMat.emissiveIntensity = 1.25 * inten + 0.35;
          pv.glowCoreMat.opacity = 0.78;
          // もうすぐ出るよ！のコミカルな門のぷるぷる震え
          const baseScale = 1.05;
          pv.group.scale.set(
            baseScale * (1 + Math.sin(t * 30) * 0.032),
            baseScale * (1 - Math.sin(t * 30) * 0.028),
            baseScale
          );
        } else {
          pv.premonitionLight.intensity *= 0.84;
          pv.boreMat.emissiveIntensity = 0.04;
          pv.glowCoreMat.emissiveIntensity = 0.05;
          pv.glowCoreMat.opacity = 0.16;
          pv.group.scale.setScalar(1.05);
        }

        if (pv.ambushGuideRing) {
          const isSnappedHere = sim.ring.mode === 'AMBUSH_LOCKED' && sim.ring.snappedExitId === ex.id;
          pv.ambushGuideRing.visible = !isSnappedHere;
          pv.ambushGuideRing.scale.setScalar(1 + Math.sin(t * 3.2 + i) * 0.04);
        }

        if (pv.missBoingRing) {
          if (ex.missBoingTimer > 0) {
            pv.missBoingRing.visible = true;
            const bp = 1 - (ex.missBoingTimer / 0.65);
            pv.missBoingRing.scale.setScalar(0.85 + bp * 1.35);
            pv.missBoingRing.material.opacity = (1 - bp) * 0.85;
          } else {
            pv.missBoingRing.visible = false;
          }
        }
      }

      // 3. 主役3D星と速度連動3Dトレイルの更新
      const s = sim.star;
      this.starActor.visible = s.visibleOutside;
      if (s.visibleOutside) {
        this.starActor.position.set(s.pos.x, s.pos.y, s.pos.z);
        this.heroStarMesh.rotation.z += safeDt * (1.8 + s.speed * 0.35);
        this.heroStarMesh.rotation.y = Math.sin(t * 4.0) * 0.25;
        const squash = 1 + Math.sin(t * 10) * 0.06;
        this.heroStarMesh.scale.set(squash, 2 - squash, 1);

        this.trailHistory.unshift({ x: s.pos.x, y: s.pos.y, z: s.pos.z });
        if (this.trailHistory.length > 28) {
          this.trailHistory.pop();
        }
      } else if (this.trailHistory.length > 0) {
        this.trailHistory.pop();
      }

      const speedFactor = Math.min(2.0, s.speed / 4.65);
      for (let i = 0; i < this.trailNodes.length; i++) {
        const histIdx = Math.min(this.trailHistory.length - 1, (i + 1) * 2);
        const node = this.trailNodes[i];
        if (s.visibleOutside && histIdx >= 0 && i * 2 < this.trailHistory.length) {
          const hp = this.trailHistory[histIdx];
          node.mesh.visible = true;
          node.mesh.position.set(hp.x, hp.y, hp.z);
          const sc = Math.max(0.15, (1 - i / this.trailNodes.length) * 0.85 * Math.min(1.35, 0.75 + speedFactor * 0.3));
          node.mesh.scale.setScalar(sc);
          node.mesh.rotation.y += safeDt * 4;
        } else {
          node.mesh.visible = false;
        }
      }

      // 4. ガラス瓶の蓄積星アニメーション更新
      this.syncJarStars(sim.jarStars);
      for (let i = 0; i < this.jarStarMeshes.length; i++) {
        const jm = this.jarStarMeshes[i];
        if (jm.userData.popScale < 1) {
          jm.userData.popScale = Math.min(1, jm.userData.popScale + safeDt * 5.0);
          jm.scale.setScalar(jm.userData.popScale);
        }
        jm.rotation.y += safeDt * (0.6 + (i % 3) * 0.25);
      }
      if (this.jarBounceTimer > 0) {
        this.jarBounceTimer = Math.max(0, this.jarBounceTimer - safeDt);
        const jp = this.jarBounceTimer / 0.42;
        const jb = Math.sin(jp * Math.PI * 3) * 0.12 * jp;
        this.glassJarGroup.scale.set(1 + jb, 1 - jb * 0.8, 1 + jb);
      } else {
        this.glassJarGroup.scale.set(1, 1, 1);
      }

      // 5. スパークルバースト粒子の物理更新
      for (let i = 0; i < this.burstParticles.length; i++) {
        const bp = this.burstParticles[i];
        if (bp.life > 0) {
          bp.life -= safeDt;
          if (bp.life <= 0) {
            bp.mesh.visible = false;
          } else {
            bp.vel.y -= 6.5 * safeDt;
            bp.mesh.position.addScaledVector(bp.vel, safeDt);
            bp.mesh.rotation.x += safeDt * 7;
            bp.mesh.rotation.y += safeDt * 9;
            bp.mesh.scale.setScalar(Math.max(0.1, bp.life / bp.maxLife));
          }
        }
      }

      // 6. 操作と星の進行に連動するダイナミック透視投影カメラ（実際に遠近視差が変化する）
      const aspect = Math.max(0.35, this.width / Math.max(1, this.height));
      // 水平視野角から逆算し、横画面・iPad・縦長モバイルすべてで待機台(x=-5.0)とガラス瓶(x=+4.95)が切れない距離を算出
      const vFovRad = (this.camera.fov * Math.PI) / 180;
      const hTan = Math.max(0.14, Math.tan(vFovRad * 0.5) * aspect);
      const responsiveRadius = Math.max(13.4, (2.25 + 7.45 / hTan) / 0.94);
      this.scene.fog.density = Math.min(0.0145, 0.22 / responsiveRadius);

      const yaw = sim.cameraFocus.orbitYaw + sim.cameraFocus.offsetX * 0.065;
      const pitch = 0.34 + sim.cameraFocus.orbitPitch + sim.cameraFocus.offsetY * 0.035;
      const radius = responsiveRadius + sim.cameraFocus.offsetZ;

      const starInfluenceX = s.visibleOutside ? Math.max(-0.85, Math.min(0.85, s.pos.x * 0.08)) : 0;
      const targetCamX = Math.sin(yaw) * radius + sim.cameraFocus.offsetX * 0.52 + starInfluenceX;
      const targetCamY = Math.max(2.6, Math.sin(pitch) * radius + 1.25);
      const targetCamZ = Math.cos(yaw) * Math.cos(pitch) * radius + 0.65;

      const camFollow = Math.min(1, safeDt * 4.8);
      this.cameraState.pos.x += (targetCamX - this.cameraState.pos.x) * camFollow;
      this.cameraState.pos.y += (targetCamY - this.cameraState.pos.y) * camFollow;
      this.cameraState.pos.z += (targetCamZ - this.cameraState.pos.z) * camFollow;

      const targetLookX = sim.cameraFocus.offsetX * 0.24 + starInfluenceX * 0.4;
      const targetLookY = 1.92 + sim.cameraFocus.offsetY * 0.14;
      this.cameraState.look.x += (targetLookX - this.cameraState.look.x) * camFollow;
      this.cameraState.look.y += (targetLookY - this.cameraState.look.y) * camFollow;

      this.camera.position.copy(this.cameraState.pos);
      this.camera.lookAt(this.cameraState.look);

      this.renderer.render(this.scene, this.camera);
    }
  }

  window.TunnelWorld = {
    GameWorld3D
  };
})();
