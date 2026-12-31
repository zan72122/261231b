/* global THREE, window */
(function () {
  'use strict';

  /**
   * Three.js r128 リアルタイム3D空間・PBR建築・自然地形描画モジュール（v2全面刷新）
   * - 球体山・球体遠景・円錐木・円錐草・球体月を全廃
   * - Ridged Multifractal 地層岩山（幅14.6m×頂上6.8m）＋山腹通気明かり取り煙突＋開いた奥行2.8m坑道（支保工リブ4本・常夜灯・石畳エプロン・テーパー翼壁・迫石11個＋要石）
   * - 脇役装置の縮小洗練（二股木製クレードル待機架台・丸太スツール卓と肉厚二重シェル吹きガラス瓶・鍛鉄ブラケット街灯）
   * - 3種の造形樹木・低木（多段垂れ枝トウヒ28本・曲がり幹広葉樹18本・シダ低木42株）＋3種非対称川石96個＋6枚曲線ブレード野草240株
   * - 斜め蛇行渓流（ワールド等方UV・水深頂点カラー・水際波紋）＋飛び石小道・太鼓橋＋遠景5連石造アーチ高架橋＋谷霧3層＋多層アルプス山脈＋立体三日月
   * - 左奥上空からの月光逆光リム＆実影シャドウ＋地形高完全追従4×4接触影AO＋金の輪の動的接地シャドウ＋出口3層光予告
   * - 全4段階でドローコール <= 75・総三角形数 <= 125,000（iPad 60fps快適動作）
   */

  // ---------------------------------------------------------------------------
  // 決定論的 2D / 3D ノイズ＆数学ユーティリティ
  // ---------------------------------------------------------------------------
  function fract(x) {
    return x - Math.floor(x);
  }

  function hash2(ix, iz) {
    let h = Math.imul(ix + 127, 374761393) ^ Math.imul(iz + 311, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  function hash3(ix, iy, iz) {
    let h = Math.imul(ix + 73, 374761393) ^ Math.imul(iy + 179, 668265263) ^ Math.imul(iz + 283, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  function noise2D(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const ux = fx * fx * (3.0 - 2.0 * fx);
    const uz = fz * fz * (3.0 - 2.0 * fz);
    const a = hash2(ix, iz);
    const b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1);
    const d = hash2(ix + 1, iz + 1);
    return (a + (b - a) * ux) + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uz;
  }

  function noise3D(x, y, z) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fy = y - iy;
    const fz = z - iz;
    const ux = fx * fx * (3.0 - 2.0 * fx);
    const uy = fy * fy * (3.0 - 2.0 * fy);
    const uz = fz * fz * (3.0 - 2.0 * fz);

    const n000 = hash3(ix, iy, iz);
    const n100 = hash3(ix + 1, iy, iz);
    const n010 = hash3(ix, iy + 1, iz);
    const n110 = hash3(ix + 1, iy + 1, iz);
    const n001 = hash3(ix, iy, iz + 1);
    const n101 = hash3(ix + 1, iy, iz + 1);
    const n011 = hash3(ix, iy + 1, iz + 1);
    const n111 = hash3(ix + 1, iy + 1, iz + 1);

    const nx00 = n000 + (n100 - n000) * ux;
    const nx10 = n010 + (n110 - n010) * ux;
    const nx01 = n001 + (n101 - n001) * ux;
    const nx11 = n011 + (n111 - n011) * ux;
    const nxy0 = nx00 + (nx10 - nx00) * uy;
    const nxy1 = nx01 + (nx11 - nx01) * uy;
    return nxy0 + (nxy1 - nxy0) * uz;
  }

  function fbm2D(x, z, octaves) {
    let sum = 0.0;
    let amp = 0.5;
    let freq = 1.0;
    let norm = 0.0;
    for (let i = 0; i < octaves; i++) {
      sum += noise2D(x * freq, z * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return sum / norm;
  }

  function ridged2D(x, z, octaves) {
    let sum = 0.0;
    let amp = 0.5;
    let freq = 1.0;
    let norm = 0.0;
    for (let i = 0; i < octaves; i++) {
      const r = 1.0 - Math.abs(noise2D(x * freq, z * freq) * 2.0 - 1.0);
      sum += (r * r) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.07;
    }
    return sum / norm;
  }

  function fbm3D(x, y, z, octaves) {
    let sum = 0.0;
    let amp = 0.5;
    let freq = 1.0;
    let norm = 0.0;
    for (let i = 0; i < octaves; i++) {
      sum += noise3D(x * freq, y * freq, z * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.02;
    }
    return sum / norm;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
  }

  // ---------------------------------------------------------------------------
  // Three.js r128 用 軽量 BufferGeometry 結合ヘルパー（BufferGeometryUtils 非依存）
  // ---------------------------------------------------------------------------
  function mergeBufferGeometriesSimple(geometries, disposeInputs) {
    if (!geometries || geometries.length === 0) return new THREE.BufferGeometry();
    const nonIndexed = [];
    let totalVerts = 0;
    let hasColor = false;

    for (let i = 0; i < geometries.length; i++) {
      const src = geometries[i];
      if (!src) continue;
      const g = src.index ? src.toNonIndexed() : src.clone();
      if (!g.attributes.normal) {
        g.computeVertexNormals();
      }
      if (g.attributes.color) {
        hasColor = true;
      }
      totalVerts += g.attributes.position.count;
      nonIndexed.push(g);
      if (disposeInputs) {
        src.dispose();
      }
    }

    const posArr = new Float32Array(totalVerts * 3);
    const normArr = new Float32Array(totalVerts * 3);
    const uvArr = new Float32Array(totalVerts * 2);
    const colArr = hasColor ? new Float32Array(totalVerts * 3) : null;

    let vOffset = 0;
    for (let i = 0; i < nonIndexed.length; i++) {
      const g = nonIndexed[i];
      const count = g.attributes.position.count;
      posArr.set(g.attributes.position.array, vOffset * 3);
      normArr.set(g.attributes.normal.array, vOffset * 3);
      if (g.attributes.uv) {
        uvArr.set(g.attributes.uv.array, vOffset * 2);
      }
      if (hasColor) {
        if (g.attributes.color) {
          colArr.set(g.attributes.color.array, vOffset * 3);
        } else {
          colArr.fill(1.0, vOffset * 3, (vOffset + count) * 3);
        }
      }
      vOffset += count;
      g.dispose();
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    if (hasColor) {
      merged.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    }
    return merged;
  }

  // ---------------------------------------------------------------------------
  // 2D 断面シェイプ生成ヘルパー
  // ---------------------------------------------------------------------------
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

  function createPortalArchFrameShape(outerW, outerH, innerHalfW, springY) {
    const shape = new THREE.Shape();
    const hw = outerW * 0.5;
    shape.moveTo(-hw, 0);
    shape.lineTo(-hw, outerH - 0.55);
    shape.quadraticCurveTo(-hw, outerH, 0, outerH + 0.08);
    shape.quadraticCurveTo(hw, outerH, hw, outerH - 0.55);
    shape.lineTo(hw, 0);
    shape.lineTo(innerHalfW, 0);
    shape.lineTo(innerHalfW, springY);
    shape.absarc(0, springY, innerHalfW, 0, Math.PI, false);
    shape.lineTo(-innerHalfW, 0);
    shape.closePath();
    return shape;
  }

  function createVaultShellShape(innerHalfW, springY, thickness) {
    const outerR = innerHalfW + thickness;
    const shape = new THREE.Shape();
    shape.moveTo(-outerR, -0.05);
    shape.lineTo(-outerR, springY);
    shape.absarc(0, springY, outerR, Math.PI, 0, true);
    shape.lineTo(outerR, -0.05);
    shape.lineTo(innerHalfW, -0.05);
    shape.lineTo(innerHalfW, springY);
    shape.absarc(0, springY, innerHalfW, 0, Math.PI, false);
    shape.lineTo(-innerHalfW, -0.05);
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

  // ---------------------------------------------------------------------------
  // 渓流の流路曲線と地形高さ関数（画面下前景 ndcY∈[-0.95,-0.56] に完全収まる斜め蛇行流路）
  // ---------------------------------------------------------------------------
  function getStreamProfileAtX(x) {
    // 左奥寄り(x=-18, z≈3.0) → 左前(x=-6, z≈4.35) → 中央手前(x=+1, z≈4.68) → 右中景(x=+18, z≈3.35)
    // カメラ接近(z≈13.2m)でも両岸・水際石・太鼓橋が画面下前景に美しく収まる構図
    const centerZ = 4.46 - 0.0044 * (x - 1.0) * (x - 1.0) + 0.28 * Math.cos(x * 0.22 - 0.25) + 0.14 * Math.sin(x * 0.43);
    // 川幅 2.1m〜3.6m (半幅 1.05m〜1.80m)
    const halfWidth = 1.34 + 0.28 * Math.sin(x * 0.23 + 0.7) + 0.12 * Math.cos(x * 0.51 - 0.4);
    const waterY = -0.17;
    return { centerZ, halfWidth, waterY };
  }

  function pointToSegmentDist2D(px, pz, ax, az, bx, bz) {
    const vx = bx - ax;
    const vz = bz - az;
    const wx = px - ax;
    const wz = pz - az;
    const len2 = vx * vx + vz * vz;
    const t = len2 > 0.0001 ? clamp((wx * vx + wz * vz) / len2, 0.0, 1.0) : 0.0;
    const dx = px - (ax + vx * t);
    const dz = pz - (az + vz * t);
    return Math.sqrt(dx * dx + dz * dz);
  }

  function getFootpathInfluence(x, z) {
    const dLeft = pointToSegmentDist2D(x, z, -0.4, 1.60, -4.55, 2.12);
    const dRight = pointToSegmentDist2D(x, z, 0.4, 1.60, 4.40, 2.12);
    const dBridge = pointToSegmentDist2D(x, z, 0.0, 1.55, 0.05, 3.35);
    const dMin = Math.min(dLeft, dRight, dBridge);
    return 1.0 - smoothstep(0.32, 0.98, dMin);
  }

  // ---------------------------------------------------------------------------
  // メイン3Dワールドクラス
  // ---------------------------------------------------------------------------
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
        this.renderer.toneMappingExposure = 0.98;
      }

      this.scene = new THREE.Scene();
      this.scene.fog = new THREE.FogExp2(0x0c182e, 0.0132);

      // カメラ設定：fov=41°、主役の山と石門へ約20%接近（1194×834時に約13.3m）、baseLookAt=(0, 2.12, 0.05)
      this.camera = new THREE.PerspectiveCamera(41, this.width / this.height, 0.1, 260);
      this.cameraState = {
        pos: new THREE.Vector3(0, 4.85, 12.8),
        look: new THREE.Vector3(0, 2.12, 0.05)
      };
      this.camera.position.copy(this.cameraState.pos);
      this.camera.lookAt(this.cameraState.look);

      this.textures = window.TunnelTextures.createAllTextureSets(this.renderer);
      if (this.textures.envMap) {
        this.scene.environment = this.textures.envMap;
      }

      this.materials = this._createMaterials();
      this._dummyObj = new THREE.Object3D();

      // 静的オブジェクト用の地形追従接触影（単一Meshへ結合してドローコールを最小化）
      this._staticAOGeos = [];

      this._setupSkyAndLights();
      this._setupTerrainAndWater();
      this._setupDistantAlpineAndViaduct();

      this.mountainGroup = new THREE.Group();
      this.scene.add(this.mountainGroup);
      this.exitPortalVisuals = [];
      this.skylightVents = [];

      this._setupStandAndTableAndJar();
      this._setupGoldenRingActor();
      this._setupHeroStarAndParticles();
      this._setupInstancedScenery();
      this._setupLanterns();
      this._finalizeStaticContactAO();

      // レイキャスト用インタラクション平面（トンネル出口前面の待ち伏せ空間）
      this.interactionPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.92);
      this.raycaster = new THREE.Raycaster();
      this.elapsedTime = 0;

      this.rebuildStageGeometry(0, window.TunnelSim.STAGE_DEFINITIONS[0], [0, 0]);
      this.resize(this.width, this.height);
    }

    /**
     * 任意のワールド (x, z) における正確な地面高さを返す（全設置物・木・岩・草・AOの接地基準）
     */
    getTerrainHeight(x, z) {
      const sp = getStreamProfileAtX(x);
      const distStream = Math.abs(z - sp.centerZ);

      // 広場中央の自然な緩やかうねり（±0.06〜0.18m）
      const macroUndulation = (fbm2D(x * 0.14 + 5.2, z * 0.14 + 3.1, 3) - 0.5) * 0.22;
      const microUndulation = (noise2D(x * 0.55 + 1.7, z * 0.55 + 8.3) - 0.5) * 0.055;

      const standPos = window.TunnelSim.STAND_POS;
      const jarPos = window.TunnelSim.JAR_MOUTH_POS;
      const dStand = Math.hypot(x - standPos.x, z - standPos.z);
      const dJar = Math.hypot(x - jarPos.x, z - jarPos.z);
      const dApron = Math.hypot(x * 0.55, z - 1.45);
      const flatFlatten = Math.max(
        1.0 - smoothstep(0.55, 1.55, dStand),
        1.0 - smoothstep(0.60, 1.65, dJar),
        1.0 - smoothstep(1.0, 2.2, dApron)
      );

      let y = (macroUndulation + microUndulation) * (1.0 - flatFlatten * 0.85);

      // 踏み分け小道のわずかな締まり凹み (-0.032m)
      const pathInf = getFootpathInfluence(x, z);
      y -= pathInf * 0.032;

      // 外周の苔丘・渓谷斜面起伏
      const radial = Math.sqrt(x * x * 0.52 + (z + 1.6) * (z + 1.6));
      if (radial > 7.8 && z < sp.centerZ - sp.halfWidth - 0.55) {
        const excess = radial - 7.8;
        const hillNoise = 0.55 + 0.45 * ridged2D(x * 0.11 + 2.4, z * 0.11 + 6.8, 3);
        const valleyDip = smoothstep(-7.5, -13.5, z) * (1.0 - smoothstep(-16.5, -22.5, z));
        y += Math.min(3.4, Math.pow(excess * 0.15, 1.28) * hillNoise * 1.45) - valleyDip * 1.55;
      }

      // 手前岸の向こう側（z > centerZ + halfWidth）の川岸土手盛り上がり
      if (z > sp.centerZ + sp.halfWidth * 0.8) {
        const southDist = z - (sp.centerZ + sp.halfWidth);
        if (southDist > 0) {
          y += Math.min(0.95, smoothstep(0.0, 2.4, southDist) * (0.24 + 0.32 * fbm2D(x * 0.22, z * 0.22, 3)));
        }
      }

      // 蛇行渓流の川床彫り込み（最大深さ -0.68m ＋ なだらかな水際土手スロープ）
      const bankOuter = sp.halfWidth + 0.56;
      if (distStream < bankOuter) {
        const normD = distStream / bankOuter;
        const bedProfile = Math.pow(1.0 - normD * normD, 1.45);
        const bedNoise = (noise2D(x * 1.1, z * 1.1) - 0.5) * 0.06;
        const carvedY = -0.68 * bedProfile + bedNoise * bedProfile;
        const blend = 1.0 - smoothstep(sp.halfWidth - 0.15, bankOuter, distStream);
        y = y * (1.0 - blend) + Math.min(y, carvedY) * blend;
      }

      return y;
    }

    /**
     * 全マテリアル生成（vertexColors 有無・通常Mesh vs InstancedMesh を100%厳密分離）
     */
    _createMaterials() {
      const T = this.textures;
      return {
        // 01. 夜空グラデーション天球
        skyDomeMat: new THREE.MeshBasicMaterial({
          map: T.skyGradient,
          side: THREE.BackSide,
          fog: false,
          depthWrite: false
        }),
        // 02. 立体三日月（専用 moonSurface 法線・粗さマップ）
        moonSurfaceMat: new THREE.MeshStandardMaterial({
          map: T.moonSurface.map,
          normalMap: T.moonSurface.normalMap,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: T.moonSurface.roughnessMap,
          color: 0xeef3ff,
          emissive: 0xc4d6fa,
          emissiveIntensity: 0.52,
          roughness: 0.84,
          metalness: 0.02,
          fog: false
        }),
        // 03. 広場・渓谷の地面（1024×1024 + vertexColors 専用）
        groundGrassEarthMat: new THREE.MeshStandardMaterial({
          map: T.grassEarth.map,
          normalMap: T.grassEarth.normalMap,
          normalScale: new THREE.Vector2(0.95, 0.95),
          roughnessMap: T.grassEarth.roughnessMap,
          vertexColors: true,
          roughness: 0.84,
          metalness: 0.02,
          envMapIntensity: 0.45
        }),
        // 04. 主役地層岩山・遠景アルプス山脈（1024×1024 + vertexColors 専用）
        mountainRockMat: new THREE.MeshStandardMaterial({
          map: T.mountainRock.map,
          normalMap: T.mountainRock.normalMap,
          normalScale: new THREE.Vector2(1.15, 1.15),
          roughnessMap: T.mountainRock.roughnessMap,
          vertexColors: true,
          roughness: 0.86,
          metalness: 0.04,
          envMapIntensity: 0.65
        }),
        // 05. 自然石材（飛び石・太鼓橋石材・街灯基礎石：vertexColors なし通常Mesh専用）
        naturalStonePropMat: new THREE.MeshStandardMaterial({
          map: T.mountainRock.map,
          normalMap: T.mountainRock.normalMap,
          normalScale: new THREE.Vector2(0.95, 0.95),
          roughnessMap: T.mountainRock.roughnessMap,
          color: 0x8a8e98,
          roughness: 0.82,
          metalness: 0.04,
          envMapIntensity: 0.55
        }),
        // 06. トンネル石造門・迫石・翼壁・石畳前庭・遠景高架橋の切り石組積
        portalStoneMasonryMat: new THREE.MeshStandardMaterial({
          map: T.stoneMasonry.map,
          normalMap: T.stoneMasonry.normalMap,
          normalScale: new THREE.Vector2(1.2, 1.2),
          roughnessMap: T.stoneMasonry.roughnessMap,
          color: 0xbcb3a8,
          roughness: 0.78,
          metalness: 0.04,
          envMapIntensity: 0.62
        }),
        // 07. 開いた坑道内壁・石畳床ライニング
        tunnelBoreLiningMat: new THREE.MeshStandardMaterial({
          map: T.stoneMasonry.map,
          normalMap: T.stoneMasonry.normalMap,
          normalScale: new THREE.Vector2(0.95, 0.95),
          roughnessMap: T.stoneMasonry.roughnessMap,
          color: 0x46424f,
          emissive: 0xffa636,
          emissiveIntensity: 0.05,
          roughness: 0.88,
          metalness: 0.04,
          side: THREE.DoubleSide
        }),
        // 08. 蜜蝋仕上げ古材（二股クレードル・丸太卓・街灯角柱・冠梁・支保工）
        timberWoodMat: new THREE.MeshStandardMaterial({
          map: T.woodGrain.map,
          normalMap: T.woodGrain.normalMap,
          normalScale: new THREE.Vector2(0.9, 0.9),
          roughnessMap: T.woodGrain.roughnessMap,
          roughness: 0.56,
          metalness: 0.04,
          envMapIntensity: 0.72
        }),
        // 09. 夜色藍鉄ウール綾織クロス（架台サドル枕・卓ランナー）
        wovenClothMat: new THREE.MeshStandardMaterial({
          map: T.wovenCloth.map,
          normalMap: T.wovenCloth.normalMap,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: T.wovenCloth.roughnessMap,
          roughness: 0.88,
          metalness: 0.03,
          envMapIntensity: 0.35
        }),
        // 10. 彫金ゴールド金属（金の輪・瓶金具：通常Mesh専用）
        hammeredGoldMat: new THREE.MeshStandardMaterial({
          map: T.goldMetal.map,
          normalMap: T.goldMetal.normalMap,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: T.goldMetal.roughnessMap,
          color: 0xffe07d,
          emissive: 0x5c3800,
          emissiveIntensity: 0.07,
          roughness: 0.20,
          metalness: 0.92,
          envMapIntensity: 1.85
        }),
        // 11. 黒錆び鍛鉄（街灯傘・S字腕木・壁掛けブラケット灯・通気灯格子・支保工鉄帯）
        wroughtIronMat: new THREE.MeshStandardMaterial({
          map: T.forgedIron.map,
          normalMap: T.forgedIron.normalMap,
          normalScale: new THREE.Vector2(1.0, 1.0),
          roughnessMap: T.forgedIron.roughnessMap,
          color: 0x48505e,
          roughness: 0.54,
          metalness: 0.82,
          envMapIntensity: 1.05
        }),
        // 12. 渓流水面（MeshPhysicalMaterial クリアコート反射＋浅瀬透過＋vertexColors）
        streamWaterMat: new THREE.MeshPhysicalMaterial({
          map: T.waterRipple.map,
          normalMap: T.waterRipple.normalMap,
          normalScale: new THREE.Vector2(1.05, 1.05),
          roughnessMap: T.waterRipple.roughnessMap,
          vertexColors: true,
          roughness: 0.07,
          metalness: 0.08,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          reflectivity: 0.92,
          envMapIntensity: 2.1,
          transparent: true,
          opacity: 0.86
        }),
        // 13. 主役3D星クリスタル（通常Mesh専用）
        starCrystalMat: new THREE.MeshPhysicalMaterial({
          map: T.starCrystal.map,
          normalMap: T.starCrystal.normalMap,
          normalScale: new THREE.Vector2(0.75, 0.75),
          roughnessMap: T.starCrystal.roughnessMap,
          color: 0xffe47a,
          emissive: 0xff9d1c,
          emissiveIntensity: 0.62,
          roughness: 0.16,
          metalness: 0.12,
          clearcoat: 0.85,
          clearcoatRoughness: 0.08,
          envMapIntensity: 1.65
        }),
        // 14. 星の黒曜ガラス瞳（純粋な黒曜クリアコート）
        starEyeGlossMat: new THREE.MeshPhysicalMaterial({
          color: 0x160f0c,
          roughness: 0.05,
          metalness: 0.04,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          envMapIntensity: 1.85
        }),
        // 15. 吹きガラス星瓶外壁＆内壁シェル（専用 blownGlass・屈折率1.52）
        glassJarMat: new THREE.MeshPhysicalMaterial({
          map: T.blownGlass.map,
          normalMap: T.blownGlass.normalMap,
          normalScale: new THREE.Vector2(0.35, 0.35),
          roughnessMap: T.blownGlass.roughnessMap,
          color: 0xeaf6ff,
          roughness: 0.06,
          metalness: 0.0,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          ior: 1.52,
          reflectivity: 0.95,
          transmission: 0.88,
          envMapIntensity: 2.35,
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
          side: THREE.FrontSide
        }),
        glassJarInnerMat: new THREE.MeshPhysicalMaterial({
          map: T.blownGlass.map,
          roughnessMap: T.blownGlass.roughnessMap,
          color: 0xdff2ff,
          roughness: 0.08,
          metalness: 0.0,
          clearcoat: 0.9,
          ior: 1.52,
          reflectivity: 0.9,
          envMapIntensity: 1.9,
          transparent: true,
          opacity: 0.14,
          depthWrite: false,
          side: THREE.BackSide
        }),
        // 16. 街灯ホヤ・坑内常夜灯・明かり取り窓の発光琥珀ガラス
        warmLanternGlassMat: new THREE.MeshStandardMaterial({
          map: T.blownGlass.map,
          roughnessMap: T.blownGlass.roughnessMap,
          color: 0xffe49e,
          emissive: 0xffa028,
          emissiveIntensity: 1.05,
          roughness: 0.18,
          metalness: 0.02,
          transparent: true,
          opacity: 0.90
        }),
        // 17. 出口のボリューメトリック光束コーン＆谷霧・水際波紋レイヤー
        volumetricSpillMat: new THREE.MeshBasicMaterial({
          map: T.volumetricSpill,
          color: 0xffca58,
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false
        }),
        valleyMistMat: new THREE.MeshBasicMaterial({
          map: T.softMist,
          color: 0x7ea2d4,
          transparent: true,
          opacity: 0.17,
          depthWrite: false,
          side: THREE.DoubleSide
        }),
        // 18. 地形追従の接触影 AO デカール（MultiplyBlending 専用）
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
        // 19. InstancedMesh 専用：樹木幹（専用 treeBark 縦割れ樹皮 + setColorAt）
        instTrunkMat: new THREE.MeshStandardMaterial({
          map: T.treeBark.map,
          normalMap: T.treeBark.normalMap,
          normalScale: new THREE.Vector2(1.15, 1.15),
          roughnessMap: T.treeBark.roughnessMap,
          roughness: 0.92,
          metalness: 0.02,
          envMapIntensity: 0.35
        }),
        // 20. InstancedMesh 専用：樹種A 多段垂れ枝トウヒ葉冠（foliageCanopy + setColorAt）
        instFoliageSpruceMat: new THREE.MeshStandardMaterial({
          map: T.foliageCanopy.map,
          normalMap: T.foliageCanopy.normalMap,
          normalScale: new THREE.Vector2(1.05, 1.05),
          roughnessMap: T.foliageCanopy.roughnessMap,
          roughness: 0.80,
          metalness: 0.02,
          envMapIntensity: 0.45,
          side: THREE.DoubleSide
        }),
        // 21. InstancedMesh 専用：樹種B 広葉樹冠＆樹種C シダ低木（foliageCanopy + setColorAt）
        instFoliageCanopyMat: new THREE.MeshStandardMaterial({
          map: T.foliageCanopy.map,
          normalMap: T.foliageCanopy.normalMap,
          normalScale: new THREE.Vector2(1.0, 1.0),
          roughnessMap: T.foliageCanopy.roughnessMap,
          roughness: 0.78,
          metalness: 0.02,
          envMapIntensity: 0.48,
          side: THREE.DoubleSide
        }),
        // 22. InstancedMesh 専用：3種非対称川石・苔岩（mountainRock + setColorAt）
        instBoulderMat: new THREE.MeshStandardMaterial({
          map: T.mountainRock.map,
          normalMap: T.mountainRock.normalMap,
          normalScale: new THREE.Vector2(1.1, 1.1),
          roughnessMap: T.mountainRock.roughnessMap,
          roughness: 0.82,
          metalness: 0.04,
          envMapIntensity: 0.58
        }),
        // 23. InstancedMesh 専用：曲線6枚葉の野草束（grassEarth + setColorAt）
        instGrassTuftMat: new THREE.MeshStandardMaterial({
          map: T.grassEarth.map,
          normalMap: T.grassEarth.normalMap,
          normalScale: new THREE.Vector2(0.7, 0.7),
          roughnessMap: T.grassEarth.roughnessMap,
          roughness: 0.76,
          metalness: 0.02,
          envMapIntensity: 0.42,
          side: THREE.DoubleSide
        }),
        // 24. InstancedMesh 専用：夜空の色温度別3D遠景星＆瓶内星・トレイル星結晶（starCrystal + setColorAt）
        instSkyStarMat: new THREE.MeshStandardMaterial({
          map: T.starCrystal.map,
          roughnessMap: T.starCrystal.roughnessMap,
          color: 0xffffff,
          emissive: 0xdbe6ff,
          emissiveIntensity: 0.82,
          roughness: 0.28,
          metalness: 0.15,
          fog: false
        }),
        instStarCrystalMat: new THREE.MeshPhysicalMaterial({
          map: T.starCrystal.map,
          normalMap: T.starCrystal.normalMap,
          normalScale: new THREE.Vector2(0.75, 0.75),
          roughnessMap: T.starCrystal.roughnessMap,
          color: 0xffe47a,
          emissive: 0xff9d1c,
          emissiveIntensity: 0.62,
          roughness: 0.16,
          metalness: 0.12,
          clearcoat: 0.85,
          clearcoatRoughness: 0.08,
          envMapIntensity: 1.65
        }),
        instGoldOrnamentMat: new THREE.MeshStandardMaterial({
          map: T.goldMetal.map,
          normalMap: T.goldMetal.normalMap,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: T.goldMetal.roughnessMap,
          color: 0xffe07d,
          emissive: 0x5c3800,
          emissiveIntensity: 0.07,
          roughness: 0.20,
          metalness: 0.92,
          envMapIntensity: 1.85
        })
      };
    }

    _initInstancedWhiteColors(instMesh, maxCount) {
      const white = new THREE.Color(1, 1, 1);
      for (let i = 0; i < maxCount; i++) {
        instMesh.setColorAt(i, white);
      }
      if (instMesh.instanceColor) {
        instMesh.instanceColor.needsUpdate = true;
      }
    }

    /**
     * 曲面地形に完全密着する 4×4 グリッド接触影ジオメトリ生成
     */
    _createTerrainConformingAOGeo(worldX, worldZ, rx, rz, offsetY) {
      const geo = new THREE.PlaneGeometry(rx * 2, rz * 2, 2, 2);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      const lift = typeof offsetY === 'number' ? offsetY : 0.022;
      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i);
        const lz = pos.getZ(i);
        const wy = this.getTerrainHeight(worldX + lx, worldZ + lz) + lift;
        pos.setXYZ(i, worldX + lx, wy, worldZ + lz);
      }
      geo.computeVertexNormals();
      return geo;
    }

    _queueStaticContactAO(worldX, worldZ, rx, rz) {
      this._staticAOGeos.push(this._createTerrainConformingAOGeo(worldX, worldZ, rx, rz, 0.022));
    }

    _finalizeStaticContactAO() {
      if (this._staticAOGeos.length === 0) return;
      const mergedAO = mergeBufferGeometriesSimple(this._staticAOGeos, true);
      this._staticAOGeos = [];
      this.staticContactAOMesh = new THREE.Mesh(mergedAO, this.materials.contactAOMat);
      this.staticContactAOMesh.renderOrder = 1;
      this.scene.add(this.staticContactAOMesh);
    }

    _addContactAO(parent, worldX, worldZ, rx, rz) {
      const geo = this._createTerrainConformingAOGeo(worldX, worldZ, rx, rz, 0.023);
      const mesh = new THREE.Mesh(geo, this.materials.contactAOMat);
      mesh.renderOrder = 1;
      parent.add(mesh);
      return mesh;
    }

    _addFlatSurfaceAO(parent, localX, localY, localZ, rx, rz) {
      const geo = new THREE.PlaneGeometry(rx * 2, rz * 2);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, this.materials.contactAOMat);
      mesh.position.set(localX, localY, localZ);
      mesh.renderOrder = 2;
      parent.add(mesh);
      return mesh;
    }

    // -------------------------------------------------------------------------
    // 夜空・立体三日月・左奥逆光月光シャドウライティング
    // -------------------------------------------------------------------------
    _setupSkyAndLights() {
      const skyDome = new THREE.Mesh(
        new THREE.SphereGeometry(110, 32, 20),
        this.materials.skyDomeMat
      );
      this.scene.add(skyDome);

      const moonGroup = this._buildCrescentMoonGroup();
      moonGroup.position.set(-15.0, 17.5, -42.0);
      moonGroup.rotation.z = -0.32;
      moonGroup.rotation.y = 0.26;
      this.scene.add(moonGroup);

      // 1. 夜空の環境光（低強度 0.32 に抑え、岩陰・森奥・川底の暗部をしっかり沈める）
      const hemi = new THREE.HemisphereLight(0x36538c, 0x0b1410, 0.32);
      this.scene.add(hemi);

      // 2. 左奥上空 (-14, 19, -6) からの斜め逆光〜半逆光メイン月光（銀青エッジ＆前方向への実影）
      const moonLight = new THREE.DirectionalLight(0xbcd4ff, 1.18);
      moonLight.position.set(-14, 19, -6);
      moonLight.castShadow = true;
      moonLight.shadow.mapSize.width = 2048;
      moonLight.shadow.mapSize.height = 2048;
      moonLight.shadow.camera.near = 2;
      moonLight.shadow.camera.far = 46;
      moonLight.shadow.camera.left = -13.5;
      moonLight.shadow.camera.right = 13.5;
      moonLight.shadow.camera.top = 11.5;
      moonLight.shadow.camera.bottom = -9.5;
      moonLight.shadow.bias = -0.00045;
      moonLight.shadow.normalBias = 0.022;
      this.scene.add(moonLight);

      // 3. 極弱い前面クール夜気バウンス補助光
      const coolFill = new THREE.DirectionalLight(0x526fa8, 0.16);
      coolFill.position.set(9, 5, 12);
      this.scene.add(coolFill);
    }

    _buildCrescentMoonGroup() {
      const group = new THREE.Group();

      const earthshineMat = new THREE.MeshStandardMaterial({
        color: 0x0b1326,
        emissive: 0x091224,
        emissiveIntensity: 0.35,
        roughness: 0.95,
        metalness: 0.0,
        fog: false
      });
      const darkLimb = new THREE.Mesh(new THREE.SphereGeometry(1.76, 24, 16), earthshineMat);
      darkLimb.position.set(0.18, 0, -0.08);
      group.add(darkLimb);

      const latSegs = 32;
      const lonSegs = 16;
      const R = 1.84;
      const positions = [];
      const uvs = [];
      const indices = [];

      for (let i = 0; i <= latSegs; i++) {
        const v = i / latSegs;
        const lat = (v - 0.5) * Math.PI * 0.96;
        const cosLat = Math.cos(lat);
        const sinLat = Math.sin(lat);
        const phiStart = -Math.PI * 0.98;
        const phiEnd = -Math.PI * 0.24;

        for (let j = 0; j <= lonSegs; j++) {
          const u = j / lonSegs;
          const isBack = u > 0.5;
          const su = isBack ? (1.0 - (u - 0.5) * 2.0) : (u * 2.0);
          const phi = phiStart + (phiEnd - phiStart) * su;
          const edgePinch = Math.sin(su * Math.PI);
          const rad = R * (1.0 + (isBack ? -0.10 : 0.04) * edgePinch);

          const vx = Math.cos(phi) * cosLat * rad;
          const vy = sinLat * rad;
          const vz = (isBack ? -1 : 1) * Math.abs(Math.sin(phi)) * cosLat * rad * 0.58;
          positions.push(vx, vy, vz);
          uvs.push(su, v);
        }
      }

      const stride = lonSegs + 1;
      for (let i = 0; i < latSegs; i++) {
        for (let j = 0; j < lonSegs; j++) {
          const a = i * stride + j;
          const b = a + stride;
          const c = a + 1;
          const d = b + 1;
          indices.push(a, b, c, c, b, d);
        }
      }

      const crescentGeo = new THREE.BufferGeometry();
      crescentGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      crescentGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      crescentGeo.setIndex(indices);
      crescentGeo.computeVertexNormals();

      const crescentMesh = new THREE.Mesh(crescentGeo, this.materials.moonSurfaceMat);
      group.add(crescentMesh);

      const haloInnerMat = new THREE.MeshBasicMaterial({
        map: this.textures.softMist,
        color: 0x3b5998,
        transparent: true,
        opacity: 0.20,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false
      });
      const h1 = new THREE.PlaneGeometry(8.5, 8.5);
      h1.translate(-0.6, 0, -0.5);
      const h2 = new THREE.PlaneGeometry(14.5, 13.5);
      h2.translate(-0.6, 0, -0.8);
      group.add(new THREE.Mesh(mergeBufferGeometriesSimple([h1, h2], true), haloInnerMat));

      return group;
    }

    // -------------------------------------------------------------------------
    // 高精細起伏地形（160×136）・飛び石小道・太鼓橋・蛇行渓流水面（140×28）
    // -------------------------------------------------------------------------
    _setupTerrainAndWater() {
      const terrainGeo = new THREE.PlaneGeometry(58, 48, 160, 136);
      terrainGeo.rotateX(-Math.PI / 2);
      const pos = terrainGeo.attributes.position;
      const colors = new Float32Array(pos.count * 3);

      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const y = this.getTerrainHeight(x, z);
        pos.setY(i, y);

        const sp = getStreamProfileAtX(x);
        const distStream = Math.abs(z - sp.centerZ);
        const pathInf = getFootpathInfluence(x, z);
        const patch = fbm2D(x * 0.22 + 9.1, z * 0.22 + 4.4, 3);

        let cr = 0.56 + patch * 0.24;
        let cg = 0.66 + patch * 0.26;
        let cb = 0.58 + patch * 0.20;

        if (pathInf > 0.01) {
          cr = cr * (1.0 - pathInf) + 0.72 * pathInf;
          cg = cg * (1.0 - pathInf) + 0.62 * pathInf;
          cb = cb * (1.0 - pathInf) + 0.52 * pathInf;
        }

        const bankWet = 1.0 - smoothstep(sp.halfWidth - 0.1, sp.halfWidth + 0.72, distStream);
        if (bankWet > 0.0) {
          cr = cr * (1.0 - bankWet) + 0.34 * bankWet;
          cg = cg * (1.0 - bankWet) + 0.39 * bankWet;
          cb = cb * (1.0 - bankWet) + 0.34 * bankWet;
        }

        const inBed = 1.0 - smoothstep(sp.halfWidth * 0.55, sp.halfWidth, distStream);
        if (inBed > 0.0) {
          cr = cr * (1.0 - inBed) + 0.20 * inBed;
          cg = cg * (1.0 - inBed) + 0.25 * inBed;
          cb = cb * (1.0 - inBed) + 0.32 * inBed;
        }

        const mountainUnder = 1.0 - smoothstep(3.2, 7.2, Math.hypot(x * 0.52, z + 2.1));
        const farShade = 1.0 - smoothstep(13.0, 26.0, Math.hypot(x * 0.75, z));
        const shade = (1.0 - mountainUnder * 0.45) * (0.46 + 0.54 * farShade);

        colors[i * 3] = cr * shade;
        colors[i * 3 + 1] = cg * shade;
        colors[i * 3 + 2] = cb * shade;
      }

      // カメラ視野外（遠景山脈の背後 z<-19.5 やカメラ背面 z>9.2、左右遠方端 |x|>20.5）の非表示外縁三角形を除外し描画負荷を最適化
      const tIdx = terrainGeo.index.array;
      const visTerrainIdx = [];
      for (let t = 0; t < tIdx.length; t += 3) {
        const a = tIdx[t], b = tIdx[t + 1], c = tIdx[t + 2];
        const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3.0;
        const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3.0;
        if (cz < -14.8 || cz > 6.45) continue;
        if (Math.abs(cx) > 14.8 + (5.2 - cz) * 0.24) continue;
        if (cz < -0.4 && (cx * cx) / 22.0 + ((cz + 2.35) * (cz + 2.35)) / 6.2 < 1.0) continue;
        visTerrainIdx.push(a, b, c);
      }
      terrainGeo.setIndex(visTerrainIdx);
      terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      terrainGeo.computeVertexNormals();

      this.terrainMesh = new THREE.Mesh(terrainGeo, this.materials.groundGrassEarthMat);
      this.terrainMesh.receiveShadow = true;
      this.scene.add(this.terrainMesh);

      // 斜め蛇行渓流リボン水面メッシュ（140×28分割、ワールド等方スケールUV 1タイル=2.8m×2.8m）
      const segX = 96;
      const segZ = 18;
      const waterVertCount = (segX + 1) * (segZ + 1);
      const wPos = new Float32Array(waterVertCount * 3);
      const wUv = new Float32Array(waterVertCount * 2);
      const wCol = new Float32Array(waterVertCount * 3);
      const wIdx = [];

      let ptr = 0;
      for (let ix = 0; ix <= segX; ix++) {
        const uFrac = ix / segX;
        const wx = -19.5 + uFrac * 39.0;
        const sp = getStreamProfileAtX(wx);
        const spanHalf = sp.halfWidth + 0.24;

        for (let iz = 0; iz <= segZ; iz++) {
          const vFrac = (iz / segZ) * 2.0 - 1.0;
          const wz = sp.centerZ + vFrac * spanHalf;
          const bedY = this.getTerrainHeight(wx, wz);
          const depth = Math.max(0.0, sp.waterY - bedY);

          wPos[ptr * 3] = wx;
          wPos[ptr * 3 + 1] = sp.waterY;
          wPos[ptr * 3 + 2] = wz;

          wUv[ptr * 2] = wx / 2.8;
          wUv[ptr * 2 + 1] = wz / 2.8;

          const edgeShore = (depth > 0.005 && depth < 0.16)
            ? Math.sin(clamp(depth / 0.16, 0.0, 1.0) * Math.PI)
            : 0.0;
          const deepDark = smoothstep(0.08, 0.48, depth);
          wCol[ptr * 3] = 0.52 - deepDark * 0.18 + edgeShore * 0.65;
          wCol[ptr * 3 + 1] = 0.66 - deepDark * 0.16 + edgeShore * 0.68;
          wCol[ptr * 3 + 2] = 0.82 - deepDark * 0.10 + edgeShore * 0.72;
          ptr++;
        }
      }

      const rowStride = segZ + 1;
      for (let ix = 0; ix < segX; ix++) {
        for (let iz = 0; iz < segZ; iz++) {
          const a = ix * rowStride + iz;
          const b = a + rowStride;
          const c = a + 1;
          const d = b + 1;
          wIdx.push(a, c, b, c, d, b);
        }
      }

      const waterGeo = new THREE.BufferGeometry();
      waterGeo.setAttribute('position', new THREE.BufferAttribute(wPos, 3));
      waterGeo.setAttribute('uv', new THREE.BufferAttribute(wUv, 2));
      waterGeo.setAttribute('color', new THREE.BufferAttribute(wCol, 3));
      waterGeo.setIndex(wIdx);
      waterGeo.computeVertexNormals();

      this.waterMesh = new THREE.Mesh(waterGeo, this.materials.streamWaterMat);
      this.waterMesh.receiveShadow = true;
      this.scene.add(this.waterMesh);

      this._buildStreamShorelineRipples();
      this._buildFootpathSteppingStonesAndBridge();
    }

    _buildStreamShorelineRipples() {
      const segs = 96;
      const geos = [];
      [-1, 1].forEach((side) => {
        const pos = [];
        const uv = [];
        const idx = [];
        for (let i = 0; i <= segs; i++) {
          const wx = -22.0 + (i / segs) * 44.0;
          const sp = getStreamProfileAtX(wx);
          const edgeZ = sp.centerZ + side * (sp.halfWidth - 0.06);
          const innerZ = edgeZ - side * 0.32;
          pos.push(wx, sp.waterY + 0.012, edgeZ);
          pos.push(wx, sp.waterY + 0.012, innerZ);
          uv.push(i * 0.35, 0.0, i * 0.35, 1.0);
          if (i < segs) {
            const base = i * 2;
            if (side > 0) {
              idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
            } else {
              idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
            }
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        geos.push(g);
      });

      this.shoreRippleMat = new THREE.MeshBasicMaterial({
        map: this.textures.softMist,
        color: 0x9ec5e8,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      this.shoreRippleMesh = new THREE.Mesh(mergeBufferGeometriesSimple(geos, true), this.shoreRippleMat);
      this.shoreRippleMesh.renderOrder = 2;
      this.scene.add(this.shoreRippleMesh);
    }

    _buildFootpathSteppingStonesAndBridge() {
      const stoneGeos = [];
      // 広場の踏み分け小道を結ぶ14枚の自然飛び石（軽量面取り curveSegments=3, bevelSegments=1）
      const pathPts = [
        { x: -1.15, z: 1.72, w: 0.48, d: 0.34, rot: 0.18 },
        { x: -2.05, z: 1.88, w: 0.44, d: 0.32, rot: -0.12 },
        { x: -2.95, z: 2.00, w: 0.50, d: 0.35, rot: 0.08 },
        { x: -3.82, z: 2.08, w: 0.42, d: 0.30, rot: -0.22 },
        { x: 1.12, z: 1.70, w: 0.46, d: 0.34, rot: -0.15 },
        { x: 2.02, z: 1.86, w: 0.50, d: 0.35, rot: 0.14 },
        { x: 2.92, z: 1.98, w: 0.44, d: 0.31, rot: -0.09 },
        { x: 3.74, z: 2.07, w: 0.45, d: 0.33, rot: 0.21 },
        { x: -0.10, z: 1.98, w: 0.52, d: 0.36, rot: 0.05 },
        { x: 0.12, z: 2.38, w: 0.48, d: 0.34, rot: -0.14 },
        { x: -0.05, z: 2.76, w: 0.50, d: 0.35, rot: 0.11 },
        { x: 0.08, z: 3.12, w: 0.52, d: 0.36, rot: -0.06 },
        { x: -0.52, z: 2.24, w: 0.36, d: 0.28, rot: 0.24 },
        { x: 0.50, z: 2.28, w: 0.35, d: 0.27, rot: -0.28 }
      ];

      pathPts.forEach((pt, idx) => {
        const sShape = createRoundedRectShape(pt.w, pt.d, 0.12);
        const sGeo = new THREE.ExtrudeGeometry(sShape, {
          depth: 0.055,
          bevelEnabled: true,
          bevelSegments: 1,
          steps: 1,
          bevelSize: 0.022,
          bevelThickness: 0.020,
          curveSegments: 3
        });
        sGeo.rotateX(Math.PI / 2);
        sGeo.rotateY(pt.rot + (idx % 2) * 0.06);
        const gy = this.getTerrainHeight(pt.x, pt.z);
        sGeo.translate(pt.x, gy + 0.042, pt.z);
        stoneGeos.push(sGeo);
      });

      // 中央手前の渓流に架かる小さな石造り太鼓橋と親柱欄干
      const spBridge = getStreamProfileAtX(0.05);
      const bridgeSpan = spBridge.halfWidth * 2.0 + 0.62;
      const deckSegs = 9;
      for (let i = 0; i < deckSegs; i++) {
        const f = (i + 0.5) / deckSegs;
        const bz = spBridge.centerZ - bridgeSpan * 0.5 + f * bridgeSpan;
        const archLift = Math.sin(f * Math.PI) * 0.34;
        const plankShape = createRoundedRectShape(1.28, (bridgeSpan / deckSegs) * 0.92, 0.05);
        const plankGeo = new THREE.ExtrudeGeometry(plankShape, {
          depth: 0.095,
          bevelEnabled: true,
          bevelSegments: 1,
          steps: 1,
          bevelSize: 0.018,
          bevelThickness: 0.018,
          curveSegments: 2
        });
        plankGeo.rotateX(Math.PI / 2);
        const tilt = Math.cos(f * Math.PI) * 0.22;
        plankGeo.rotateX(-tilt);
        plankGeo.translate(0.05, spBridge.waterY + 0.14 + archLift, bz);
        stoneGeos.push(plankGeo);
      }

      [-0.62, 0.72].forEach((bx) => {
        [spBridge.centerZ - bridgeSpan * 0.46, spBridge.centerZ + bridgeSpan * 0.46].forEach((bz) => {
          const postGeo = new THREE.BoxGeometry(0.20, 0.38, 0.20);
          const gy = Math.max(spBridge.waterY + 0.08, this.getTerrainHeight(bx, bz));
          postGeo.translate(bx, gy + 0.19, bz);
          stoneGeos.push(postGeo);
        });
      });

      this._queueStaticContactAO(0.05, spBridge.centerZ - bridgeSpan * 0.45, 0.92, 0.52);
      this._queueStaticContactAO(0.05, spBridge.centerZ + bridgeSpan * 0.45, 0.92, 0.52);

      const steppingMesh = new THREE.Mesh(
        mergeBufferGeometriesSimple(stoneGeos, true),
        this.materials.naturalStonePropMat
      );
      steppingMesh.castShadow = true;
      steppingMesh.receiveShadow = true;
      this.scene.add(steppingMesh);
    }

    // -------------------------------------------------------------------------
    // 第3層・第4層：遠方5連石造アーチ高架橋・谷霧3層・連続多層アルプス山脈（球体全廃）
    // -------------------------------------------------------------------------
    _setupDistantAlpineAndViaduct() {
      // 中遠景稜線（z = -23m, 幅 68m, 高さ 7.5〜11.5m, 120×18分割）
      const midRidgeMesh = this._buildAlpineRidgeLayer({
        width: 68,
        depth: 11,
        zCenter: -23.0,
        segX: 120,
        segZ: 18,
        minPeak: 7.2,
        maxPeak: 11.6,
        centralSaddleDrop: 0.48,
        seedOffset: 11.4,
        tintBase: [0.36, 0.42, 0.54]
      });
      this.scene.add(midRidgeMesh);

      // 遠景高山脈（z = -40m, 幅 96m, 高さ 12.0〜17.5m, 140×16分割）
      const farRidgeMesh = this._buildAlpineRidgeLayer({
        width: 96,
        depth: 14,
        zCenter: -40.0,
        segX: 140,
        segZ: 16,
        minPeak: 11.8,
        maxPeak: 17.6,
        centralSaddleDrop: 0.56,
        seedOffset: 37.9,
        tintBase: [0.24, 0.30, 0.44]
      });
      this.scene.add(farRidgeMesh);

      this._buildDistantStoneViaduct();

      // 谷霧レイヤー 3枚
      this.valleyMistMeshes = [];
      const mistGeos = [
        { x: -3.5, y: 0.65, z: -10.8, w: 34, h: 2.6 },
        { x: 4.2, y: 0.92, z: -15.5, w: 42, h: 3.2 },
        { x: -1.0, y: 1.18, z: -20.5, w: 52, h: 3.8 }
      ].map((mc) => {
        const pg = new THREE.PlaneGeometry(mc.w, mc.h);
        pg.translate(mc.x, mc.y, mc.z);
        return pg;
      });
      const mistMesh = new THREE.Mesh(mergeBufferGeometriesSimple(mistGeos, true), this.materials.valleyMistMat);
      mistMesh.userData.baseX = 0;
      mistMesh.userData.speed = 0.12;
      mistMesh.renderOrder = 2;
      this.scene.add(mistMesh);
      this.valleyMistMeshes.push(mistMesh);
    }

    _buildAlpineRidgeLayer(cfg) {
      const geo = new THREE.PlaneGeometry(cfg.width, cfg.depth, cfg.segX, cfg.segZ);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      const col = new Float32Array(pos.count * 3);

      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i);
        const lz = pos.getZ(i);
        const u = lx / (cfg.width * 0.5);
        const v = lz / (cfg.depth * 0.5);

        const crossEnv = Math.max(0.0, 1.0 - Math.pow(Math.abs(v), 1.65));
        const saddle = 1.0 - cfg.centralSaddleDrop * Math.exp(-(u * u) / 0.11);
        const ridgePrimary = ridged2D(lx * 0.075 + cfg.seedOffset, lz * 0.09 + cfg.seedOffset, 4);
        const ridgeSecondary = fbm2D(lx * 0.16 + 4.1, lz * 0.16 + 2.2, 3);
        const peakH = (cfg.minPeak + (cfg.maxPeak - cfg.minPeak) * (ridgePrimary * 0.72 + ridgeSecondary * 0.28)) * saddle;

        const wy = -1.2 + peakH * crossEnv;
        pos.setXYZ(i, lx, wy, cfg.zCenter + lz);

        const hRatio = clamp(wy / cfg.maxPeak, 0.0, 1.0);
        const lum = 0.24 + hRatio * 0.76;
        col[i * 3] = cfg.tintBase[0] * lum;
        col[i * 3 + 1] = cfg.tintBase[1] * lum;
        col[i * 3 + 2] = cfg.tintBase[2] * lum;
      }

      const rIdx = geo.index.array;
      const visRidgeIdx = [];
      for (let t = 0; t < rIdx.length; t += 3) {
        const a = rIdx[t], b = rIdx[t + 1], c = rIdx[t + 2];
        if (pos.getY(a) < -1.05 && pos.getY(b) < -1.05 && pos.getY(c) < -1.05) continue;
        visRidgeIdx.push(a, b, c);
      }
      geo.setIndex(visRidgeIdx);
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.computeVertexNormals();
      return new THREE.Mesh(geo, this.materials.mountainRockMat);
    }

    _buildDistantStoneViaduct() {
      const viaductGroup = new THREE.Group();
      viaductGroup.position.set(-9.6, -0.4, -14.8);
      viaductGroup.rotation.y = 0.34;

      const spanCount = 5;
      const spanW = 1.95;
      const totalW = spanCount * spanW;
      const deckH = 3.55;
      const archR = 0.68;

      const shape = new THREE.Shape();
      shape.moveTo(-totalW * 0.5 - 0.8, 0);
      shape.lineTo(-totalW * 0.5 - 0.4, deckH);
      shape.lineTo(totalW * 0.5 + 0.4, deckH);
      shape.lineTo(totalW * 0.5 + 0.8, 0);

      for (let i = spanCount - 1; i >= 0; i--) {
        const cx = -totalW * 0.5 + (i + 0.5) * spanW;
        shape.lineTo(cx + archR, 0);
        shape.lineTo(cx + archR, deckH - 1.15);
        shape.absarc(cx, deckH - 1.15, archR, 0, Math.PI, false);
        shape.lineTo(cx - archR, 0);
      }
      shape.closePath();

      const bridgeGeo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.82,
        bevelEnabled: true,
        bevelSegments: 1,
        steps: 1,
        bevelSize: 0.04,
        bevelThickness: 0.04,
        curveSegments: 10
      });
      bridgeGeo.translate(0, 0, -0.41);

      const corniceGeo = new THREE.BoxGeometry(totalW + 1.1, 0.22, 0.96);
      corniceGeo.translate(0, deckH + 0.10, 0);

      const viaductMesh = new THREE.Mesh(
        mergeBufferGeometriesSimple([bridgeGeo, corniceGeo], true),
        this.materials.portalStoneMasonryMat
      );
      viaductMesh.castShadow = true;
      viaductMesh.receiveShadow = true;
      viaductGroup.add(viaductMesh);

      const lampGeos = [];
      for (let i = 0; i < 3; i++) {
        const lg = new THREE.SphereGeometry(0.10, 8, 6);
        lg.translate(-3.2 + i * 3.2, deckH + 0.34, 0.38);
        lampGeos.push(lg);
      }
      viaductGroup.add(new THREE.Mesh(
        mergeBufferGeometriesSimple(lampGeos, true),
        this.materials.warmLanternGlassMat
      ));

      this.scene.add(viaductGroup);
    }

    // -------------------------------------------------------------------------
    // 主役山塊（幅14.6m×頂上6.8m×奥行7.6m、128×96一体地層メッシュ）＆開いた石造トンネル門
    // -------------------------------------------------------------------------
    rebuildStageGeometry(stageIndex, stageDef, ornamentCounts) {
      while (this.mountainGroup.children.length > 0) {
        this.mountainGroup.remove(this.mountainGroup.children[0]);
      }
      this.exitPortalVisuals = [];
      this.skylightVents = [];

      const mountainRoot = new THREE.Group();
      this.mountainGroup.add(mountainRoot);
      this.mountainBodyRoot = mountainRoot;

      // 1. 球体を全廃した単一スカルプト地層岩山メッシュ（128×96分割、坑口ドアウェイ開口カット済み）
      const mountainBuild = this._buildSculptedMountainMesh(stageIndex, stageDef);
      mountainRoot.add(mountainBuild.mesh);

      const stageAOGeos = [this._createTerrainConformingAOGeo(0.0, -2.0, 7.5, 4.1, 0.023)];

      // 2. 山腹稜線上のトンネル経路に沿う石造「通気明かり取り煙突（Skylight Vent Chimney）」
      //    静的石筒・鍛鉄屋根は一括結合してドローコールを最小化しつつ、各窓ガラスは個別発光制御
      const ventStoneGeos = [];
      const ventIronGeos = [];

      stageDef.exits.forEach((ex) => {
        const path = new THREE.CatmullRomCurve3(
          ex.tunnelControlPoints.map((p) => new THREE.Vector3(p.x, p.y, p.z))
        );
        const fractions = ex.isCurved ? [0.24, 0.48, 0.72] : [0.28, 0.54, 0.76];
        const branchWinGeos = [];
        fractions.forEach((frac) => {
          const pt = path.getPoint(frac);
          const surfY = mountainBuild.sampleSurfaceHeight(pt.x, pt.z);
          const vy = Math.max(pt.y + 0.65, surfY - 0.08);
          const rotY = (frac - 0.5) * 0.4 + (ex.id * 0.35);

          const shaftShape = createRoundedRectShape(0.46, 0.46, 0.06);
          const shaftGeo = new THREE.ExtrudeGeometry(shaftShape, {
            depth: 0.36,
            bevelEnabled: true,
            bevelSegments: 1,
            steps: 1,
            bevelSize: 0.025,
            bevelThickness: 0.025,
            curveSegments: 2
          });
          shaftGeo.rotateX(-Math.PI / 2);
          shaftGeo.rotateY(rotY);
          shaftGeo.translate(pt.x, vy, pt.z);
          ventStoneGeos.push(shaftGeo);

          const roofProfile = [
            new THREE.Vector2(0.34, 0.48),
            new THREE.Vector2(0.30, 0.53),
            new THREE.Vector2(0.08, 0.65),
            new THREE.Vector2(0.0, 0.70)
          ];
          const roofGeo = new THREE.LatheGeometry(roofProfile, 4);
          roofGeo.rotateY(Math.PI * 0.25 + rotY);
          roofGeo.translate(pt.x, vy, pt.z);
          ventIronGeos.push(roofGeo);

          const wg = new THREE.BoxGeometry(0.32, 0.18, 0.32);
          wg.rotateY(rotY);
          wg.translate(pt.x, vy + 0.42, pt.z);
          branchWinGeos.push(wg);
        });
        const branchWinMat = this.materials.warmLanternGlassMat.clone();
        branchWinMat.emissiveIntensity = 0.22;
        branchWinMat.opacity = 0.80;
        mountainRoot.add(new THREE.Mesh(mergeBufferGeometriesSimple(branchWinGeos, true), branchWinMat));
        this.skylightVents.push({
          exitId: ex.id,
          fraction: 0.5,
          windowMat: branchWinMat
        });
      });

      if (ventStoneGeos.length > 0) {
        const vsMesh = new THREE.Mesh(
          mergeBufferGeometriesSimple(ventStoneGeos, true),
          this.materials.portalStoneMasonryMat
        );
        vsMesh.castShadow = true;
        vsMesh.receiveShadow = true;
        mountainRoot.add(vsMesh);
      }
      if (ventIronGeos.length > 0) {
        const viMesh = new THREE.Mesh(
          mergeBufferGeometriesSimple(ventIronGeos, true),
          this.materials.wroughtIronMat
        );
        viMesh.castShadow = true;
        mountainRoot.add(viMesh);
      }

      // 3. 山の上奥に掘り込まれた入口石造トンネル門
      const entryPortal = this._buildStonePortalMesh({
        isEntry: true,
        scale: 0.88
      });
      entryPortal.group.position.set(stageDef.entryPos.x, stageDef.entryPos.y - 0.72, stageDef.entryPos.z);
      entryPortal.group.lookAt(
        stageDef.entryPos.x + stageDef.entryFacing.x * 5,
        stageDef.entryPos.y - 0.60,
        stageDef.entryPos.z + stageDef.entryFacing.z * 5
      );
      mountainRoot.add(entryPortal.group);

      // 4. 各出口の重厚な石造トンネル門
      stageDef.exits.forEach((ex, idx) => {
        const groundY = this.getTerrainHeight(ex.pos.x, ex.pos.z);
        const portal = this._buildStonePortalMesh({
          isEntry: false,
          scale: 1.0
        });
        portal.group.position.set(ex.pos.x, groundY, ex.pos.z);
        portal.group.lookAt(
          ex.pos.x + ex.normal.x * 6,
          groundY,
          ex.pos.z + ex.normal.z * 6
        );
        mountainRoot.add(portal.group);
        stageAOGeos.push(this._createTerrainConformingAOGeo(ex.pos.x, ex.pos.z + 0.25, 2.55, 1.55, 0.023));

        const count = (ornamentCounts && ornamentCounts[idx]) ? ornamentCounts[idx] : 0;
        this._syncPortalOrnaments(portal, count);
        this.exitPortalVisuals.push(portal);
      });

      const stageAOMesh = new THREE.Mesh(
        mergeBufferGeometriesSimple(stageAOGeos, true),
        this.materials.contactAOMat
      );
      stageAOMesh.renderOrder = 1;
      mountainRoot.add(stageAOMesh);
    }

    _getMountainPeaksForStage(stageIndex) {
      if (stageIndex === 0) {
        return [
          { x: -0.75, z: -2.45, h: 6.85, rx: 3.9, rz: 2.85 },
          { x: -4.15, z: -2.75, h: 4.95, rx: 2.85, rz: 2.45 },
          { x: 3.55, z: -2.35, h: 4.65, rx: 3.05, rz: 2.50 }
        ];
      }
      if (stageIndex === 1) {
        return [
          { x: -1.15, z: -2.55, h: 6.80, rx: 3.7, rz: 2.75 },
          { x: 2.45, z: -1.65, h: 5.35, rx: 3.35, rz: 2.65 },
          { x: -4.45, z: -2.65, h: 4.55, rx: 2.7, rz: 2.35 },
          { x: 4.65, z: -2.15, h: 4.20, rx: 2.45, rz: 2.25 }
        ];
      }
      if (stageIndex === 2) {
        return [
          { x: 0.0, z: -2.65, h: 6.95, rx: 3.85, rz: 2.80 },
          { x: -3.45, z: -1.85, h: 5.15, rx: 3.05, rz: 2.55 },
          { x: 3.45, z: -1.85, h: 5.15, rx: 3.05, rz: 2.55 }
        ];
      }
      return [
        { x: 0.35, z: -2.55, h: 6.90, rx: 3.75, rz: 2.80 },
        { x: -3.25, z: -1.85, h: 5.05, rx: 2.95, rz: 2.55 },
        { x: 3.55, z: -1.65, h: 5.30, rx: 3.15, rz: 2.65 }
      ];
    }

    _buildSculptedMountainMesh(stageIndex, stageDef) {
      const width = 15.2;
      const depth = 8.2;
      const zCenter = -2.25;
      const segX = 128;
      const segZ = 96;

      const peaks = this._getMountainPeaksForStage(stageIndex);
      const tunnelCurves = stageDef.exits.map((ex) => (
        new THREE.CatmullRomCurve3(ex.tunnelControlPoints.map((p) => new THREE.Vector3(p.x, p.y, p.z)))
      ));
      const tunnelSamples = tunnelCurves.map((c) => c.getPoints(20));

      const portalSpecs = [];
      const eFaceLen = Math.hypot(stageDef.entryFacing.x, stageDef.entryFacing.z) || 1.0;
      portalSpecs.push({
        isEntry: true,
        px: stageDef.entryPos.x,
        pz: stageDef.entryPos.z,
        baseY: stageDef.entryPos.y - 0.72,
        nx: stageDef.entryFacing.x / eFaceLen,
        nz: stageDef.entryFacing.z / eFaceLen,
        crownH: 2.45
      });
      stageDef.exits.forEach((ex) => {
        const nLen = Math.hypot(ex.normal.x, ex.normal.z) || 1.0;
        portalSpecs.push({
          isEntry: false,
          px: ex.pos.x,
          pz: ex.pos.z,
          baseY: this.getTerrainHeight(ex.pos.x, ex.pos.z),
          nx: ex.normal.x / nLen,
          nz: ex.normal.z / nLen,
          crownH: 3.05
        });
      });

      const evalSkirt = (wx, wz) => {
        const nx = wx / 7.35;
        const nz = (wz - zCenter) / 3.85;
        const ellipR = Math.sqrt(nx * nx + nz * nz);
        const edgeJitter = (fbm2D(wx * 0.35 + 2.1, wz * 0.35 + 7.4, 3) - 0.5) * 0.16;
        return 1.0 - smoothstep(0.66, 1.02, ellipR + edgeJitter);
      };

      const evalHeight = (wx, wz) => {
        const baseGround = this.getTerrainHeight(wx, wz);
        const skirtMask = evalSkirt(wx, wz);
        if (skirtMask <= 0.0001) {
          return baseGround - 0.16;
        }

        let envH = 0.0;
        for (let p = 0; p < peaks.length; p++) {
          const pk = peaks[p];
          const dx = (wx - pk.x) / pk.rx;
          const dz = (wz - pk.z) / pk.rz;
          const g = pk.h * Math.exp(-(dx * dx + dz * dz) * 0.92);
          envH = Math.max(envH, g) + Math.min(envH, g) * 0.22;
        }
        envH = Math.min(7.1, envH);

        const ridgeMacro = ridged2D(wx * 0.22 + 3.1 + stageIndex * 1.7, wz * 0.24 + 5.3, 4);
        const ridgeDetail = ridged2D(wx * 0.58 + 9.4, wz * 0.62 + 1.8, 3);
        const gully = fbm2D(wx * 0.32 + 6.2, wz * 0.32 + 2.9, 3);

        let h = envH * (0.64 + 0.38 * ridgeMacro + 0.11 * ridgeDetail - 0.14 * gully);
        h += 0.115 * Math.sin((h / 1.4) * Math.PI * 2.0) * smoothstep(0.8, 2.4, h);

        // トンネル経路上の覆道隆起（幅1.5m・隆起+0.45m）
        let bestSpine = 0.0;
        for (let b = 0; b < tunnelSamples.length; b++) {
          const pts = tunnelSamples[b];
          for (let s = 0; s < pts.length - 1; s++) {
            const d = pointToSegmentDist2D(wx, wz, pts[s].x, pts[s].z, pts[s + 1].x, pts[s + 1].z);
            if (d < 1.35) {
              const sp = 1.0 - smoothstep(0.25, 1.35, d);
              if (sp > bestSpine) bestSpine = sp;
            }
          }
        }
        h += bestSpine * 0.46;

        h = baseGround + h * skirtMask;

        for (let k = 0; k < portalSpecs.length; k++) {
          const ps = portalSpecs[k];
          const dx = wx - ps.px;
          const dz = wz - ps.pz;
          const localZ = dx * ps.nx + dz * ps.nz;
          const localX = dx * ps.nz - dz * ps.nx;
          const absX = Math.abs(localX);

          if (!ps.isEntry) {
            // 出口手前の切り通し前庭（localZ > 0.20）は広場床下へすっきり退避
            if (localZ > 0.20 && localZ < 3.6 && absX < 2.55) {
              const forecourtMask = smoothstep(0.20, 0.48, localZ) * (1.0 - smoothstep(1.90, 2.55, absX));
              h = h * (1.0 - forecourtMask) + (baseGround - 0.18) * forecourtMask;
            }
            // 出口石門の背面側（localZ <= 0.08, |localX| < 1.72）は必ず石門アーチ上端より高い岩壁にして2.8m坑道を覆う
            if (localZ <= 0.12 && localZ > -3.10 && absX < 1.75) {
              const overMask = (1.0 - smoothstep(-0.08, 0.12, localZ)) * (1.0 - smoothstep(1.38, 1.75, absX));
              const minOverburden = ps.baseY + ps.crownH + Math.max(0.0, -localZ) * 0.26;
              if (h < minOverburden) {
                h = h * (1.0 - overMask) + minOverburden * overMask;
              }
            }
          } else {
            if (localZ > 0.14 && localZ < 3.6 && absX < 1.95) {
              const entryClear = smoothstep(0.14, 0.52, localZ) * (1.0 - smoothstep(1.25, 1.95, absX));
              const targetFloor = Math.max(baseGround, ps.baseY - 0.15 - localZ * 0.35);
              h = Math.min(h, h * (1.0 - entryClear) + targetFloor * entryClear);
            }
            if (localZ <= 0.14 && localZ > -2.1 && absX < 1.42) {
              const overMask = (1.0 - smoothstep(-0.04, 0.14, localZ)) * (1.0 - smoothstep(1.05, 1.42, absX));
              const minTop = ps.baseY + ps.crownH;
              if (h < minTop) {
                h = h * (1.0 - overMask) + minTop * overMask;
              }
            }
          }
        }

        const finalBlend = smoothstep(0.0, 0.14, skirtMask);
        return (baseGround - 0.14) * (1.0 - finalBlend) + h * finalBlend;
      };

      const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      const heightGrid = new Float32Array(pos.count);
      const skirtGrid = new Float32Array(pos.count);

      for (let i = 0; i < pos.count; i++) {
        const wx = pos.getX(i);
        const wz = pos.getZ(i) + zCenter;
        const wy = evalHeight(wx, wz);
        pos.setXYZ(i, wx, wy, wz);
        heightGrid[i] = wy;
        skirtGrid[i] = evalSkirt(wx, wz);
      }

      // 完全に地下へ埋没している外周四隅と、石造門アーチ開口を横切るハイトフィールド垂れ幕三角形を除去
      // （石門本体 幅3.25m×高3.32m×奥行0.76m＋左右翼壁4.65mが境界周囲を隙間なく完全にシールするため、開口部のみが100%中空に抜ける）
      const oldIdx = geo.index.array;
      const filteredIdx = [];
      for (let t = 0; t < oldIdx.length; t += 3) {
        const i0 = oldIdx[t];
        const i1 = oldIdx[t + 1];
        const i2 = oldIdx[t + 2];

        if (skirtGrid[i0] <= 0.0005 && skirtGrid[i1] <= 0.0005 && skirtGrid[i2] <= 0.0005) {
          continue;
        }

        const cx = (pos.getX(i0) + pos.getX(i1) + pos.getX(i2)) / 3.0;
        const cz = (pos.getZ(i0) + pos.getZ(i1) + pos.getZ(i2)) / 3.0;
        let insideDoorwayCutout = false;
        for (let k = 0; k < portalSpecs.length; k++) {
          const ps = portalSpecs[k];
          const dx = cx - ps.px;
          const dz = cz - ps.pz;
          const localZ = dx * ps.nx + dz * ps.nz;
          const absX = Math.abs(dx * ps.nz - dz * ps.nx);
          const halfCutW = ps.isEntry ? 1.12 : 1.38;
          const zBack = ps.isEntry ? -0.22 : -0.24;
          const zFront = ps.isEntry ? 0.36 : 0.44;
          if (localZ >= zBack && localZ <= zFront && absX <= halfCutW) {
            insideDoorwayCutout = true;
            break;
          }
        }
        if (!insideDoorwayCutout) {
          filteredIdx.push(i0, i1, i2);
        }
      }
      geo.setIndex(filteredIdx);

      geo.computeVertexNormals();
      const norm = geo.attributes.normal;
      const colors = new Float32Array(pos.count * 3);
      const cols = segX + 1;

      for (let iz = 0; iz <= segZ; iz++) {
        for (let ix = 0; ix <= segX; ix++) {
          const i = iz * cols + ix;
          const wx = pos.getX(i);
          const wy = pos.getY(i);
          const wz = pos.getZ(i);
          const ny = norm.getY(i);

          const iL = iz * cols + Math.max(0, ix - 1);
          const iR = iz * cols + Math.min(segX, ix + 1);
          const iU = Math.max(0, iz - 1) * cols + ix;
          const iD = Math.min(segZ, iz + 1) * cols + ix;
          const avgNeighborY = (heightGrid[iL] + heightGrid[iR] + heightGrid[iU] + heightGrid[iD]) * 0.25;
          const concavity = clamp((avgNeighborY - wy) * 2.4, 0.0, 1.0);

          const strataBand = Math.sin(wy * 3.4 + fbm2D(wx * 0.4, wz * 0.4, 2) * 1.8) * 0.07;
          let r = 0.56 + strataBand;
          let g = 0.59 + strataBand * 0.92;
          let b = 0.65 + strataBand * 0.80;

          // 上向き緩斜面・段丘棚のみ（ny > 0.74 かつ wy > 1.1m）に深い夜苔色をブレンド
          if (ny > 0.70 && wy > 1.05) {
            const mossPatch = fbm2D(wx * 0.65 + 4.2, wz * 0.65 + 8.1, 3);
            const mossWeight = smoothstep(0.72, 0.88, ny) * smoothstep(1.08, 1.85, wy) * clamp(mossPatch * 1.25, 0.0, 0.88);
            const mossR = 0.22 + mossPatch * 0.12;
            const mossG = 0.39 + mossPatch * 0.16;
            const mossB = 0.27 + mossPatch * 0.10;
            r = r * (1.0 - mossWeight) + mossR * mossWeight;
            g = g * (1.0 - mossWeight) + mossG * mossWeight;
            b = b * (1.0 - mossWeight) + mossB * mossWeight;
          }

          const groundY = this.getTerrainHeight(wx, wz);
          const skirtAO = 0.44 + 0.56 * smoothstep(0.0, 0.62, Math.max(0.0, wy - groundY));
          const gullyAO = 1.0 - concavity * 0.42;
          const peakLift = 0.88 + 0.20 * smoothstep(2.5, 6.5, wy);
          const ao = skirtAO * gullyAO * peakLift;

          colors[i * 3] = r * ao;
          colors[i * 3 + 1] = g * ao;
          colors[i * 3 + 2] = b * ao;
        }
      }

      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      const mesh = new THREE.Mesh(geo, this.materials.mountainRockMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      return {
        mesh,
        sampleSurfaceHeight: evalHeight
      };
    }

    /**
     * 開いた奥行2.80m坑道・迫石11個＋要石・左右テーパー翼壁・石畳エプロン18枚・支保工4本・3層光予告を備えた石造門
     */
    _buildStonePortalMesh(opts) {
      const isEntry = !!opts.isEntry;
      const sc = opts.scale || 1.0;
      const group = new THREE.Group();
      group.scale.setScalar(sc);

      const stoneGeos = [];
      const woodGeos = [];
      const ironGeos = [];
      const lampBulbGeos = [];

      // 1. 中央アーチ本体壁（幅 3.25m × 高さ 3.32m、開口内径 1.96m [半幅0.98m]、起拱高 1.34m）
      const innerHalfW = 0.98;
      const springY = 1.34;
      const mainFrameShape = createPortalArchFrameShape(3.25, 3.24, innerHalfW, springY);
      const mainFrameGeo = new THREE.ExtrudeGeometry(mainFrameShape, {
        depth: 0.72,
        bevelEnabled: true,
        bevelSegments: 1,
        steps: 1,
        bevelSize: 0.045,
        bevelThickness: 0.045,
        curveSegments: 12,
        bevelSegments: 1
      });
      mainFrameGeo.translate(0, 0, -0.32);
      stoneGeos.push(mainFrameGeo);

      // 2. 立体アーチ迫石（Voussoirs 11個）と中央突出要石（Keystone 幅0.48m×高0.58m・前方突出+0.11m）
      const voussoirCount = 11;
      for (let i = 0; i < voussoirCount; i++) {
        const isKeystone = (i === 5);
        const angle = Math.PI * (0.95 - (i / (voussoirCount - 1)) * 0.90);
        const vw = isKeystone ? 0.48 : 0.34;
        const vh = isKeystone ? 0.58 : 0.44;
        const vd = isKeystone ? 0.82 : 0.74;

        const vShape = new THREE.Shape();
        vShape.moveTo(-vw * 0.38, -vh * 0.5);
        vShape.lineTo(vw * 0.38, -vh * 0.5);
        vShape.lineTo(vw * 0.52, vh * 0.5);
        vShape.lineTo(-vw * 0.52, vh * 0.5);
        vShape.closePath();

        const vGeo = new THREE.ExtrudeGeometry(vShape, {
          depth: vd,
          bevelEnabled: true,
          bevelSegments: 1,
          steps: 1,
          bevelSize: 0.032,
          bevelThickness: 0.032,
          curveSegments: 2
        });
        vGeo.translate(0, 0, -vd * 0.5 + (isKeystone ? 0.14 : 0.03));
        vGeo.rotateZ(angle - Math.PI * 0.5);
        const rad = innerHalfW + vh * 0.44;
        vGeo.translate(Math.cos(angle) * rad, springY + Math.sin(angle) * rad, 0);
        stoneGeos.push(vGeo);
      }

      // 3. 左右のテーパー石積み翼壁（x=±1.45m〜±2.32m、総幅 4.65m、高 2.35m→1.15m）
      [-1, 1].forEach((side) => {
        const wingShape = new THREE.Shape();
        wingShape.moveTo(0, 0);
        wingShape.lineTo(0.92, 0);
        wingShape.lineTo(0.92, 1.15);
        wingShape.lineTo(0.0, 2.35);
        wingShape.closePath();

        const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
          depth: 0.56,
          bevelEnabled: true,
          bevelSegments: 1,
          steps: 1,
          bevelSize: 0.035,
          bevelThickness: 0.035,
          curveSegments: 2
        });
        wingGeo.translate(0, 0, -0.28);
        if (side < 0) {
          wingGeo.scale(-1, 1, 1);
          this._flipGeometryWinding(wingGeo);
        }
        wingGeo.rotateY(-side * 0.16);
        wingGeo.translate(side * 1.44, 0, -0.06);
        stoneGeos.push(wingGeo);

        const plinthShape = createRoundedRectShape(0.76, 0.84, 0.08);
        const plinthGeo = new THREE.ExtrudeGeometry(plinthShape, {
          depth: 0.30,
          bevelEnabled: true,
          bevelSegments: 1,
          steps: 1,
          bevelSize: 0.028,
          bevelThickness: 0.028,
          curveSegments: 2
        });
        plinthGeo.rotateX(-Math.PI / 2);
        plinthGeo.translate(side * 1.32, 0, 0.08);
        stoneGeos.push(plinthGeo);
      });

      // 4. 出口足元の立体石畳前庭エプロン（丸角石 18枚：奥行 z=-0.3m〜+1.55m, 幅 2.9m）
      if (!isEntry) {
        const rows = 3;
        const cols = 6;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const idx = r * cols + c;
            const stagger = (r % 2 === 1) ? 0.18 : -0.12;
            const cx = -1.18 + c * 0.47 + stagger * 0.5 + (hash2(idx, 3) - 0.5) * 0.08;
            const cz = 0.05 + r * 0.52 + (hash2(idx, 9) - 0.5) * 0.08;
            const cw = 0.41 + hash2(idx, 14) * 0.10;
            const cd = 0.42 + hash2(idx, 21) * 0.10;
            const ch = 0.042 + hash2(idx, 27) * 0.028;

            const cobShape = createRoundedRectShape(cw, cd, 0.10);
            const cobGeo = new THREE.ExtrudeGeometry(cobShape, {
              depth: ch,
              bevelEnabled: true,
              bevelSegments: 1,
              steps: 1,
              bevelSize: 0.018,
              bevelThickness: 0.016,
              curveSegments: 2
            });
            cobGeo.rotateX(Math.PI / 2);
            cobGeo.rotateY((hash2(idx, 33) - 0.5) * 0.22);
            cobGeo.translate(cx, ch + 0.01, cz);
            stoneGeos.push(cobGeo);
          }
        }
      }

      const stonePortalMesh = new THREE.Mesh(
        mergeBufferGeometriesSimple(stoneGeos, true),
        this.materials.portalStoneMasonryMat
      );
      stonePortalMesh.castShadow = true;
      stonePortalMesh.receiveShadow = true;
      group.add(stonePortalMesh);

      // 5. 上部の古材冠梁
      const lintelShape = createRoundedRectShape(3.52, 0.28, 0.07);
      const lintelGeo = new THREE.ExtrudeGeometry(lintelShape, {
        depth: 0.78,
        bevelEnabled: true,
        bevelSegments: 1,
        steps: 1,
        bevelSize: 0.028,
        bevelThickness: 0.028,
        curveSegments: 2
      });
      lintelGeo.translate(0, 3.16, -0.35);
      woodGeos.push(lintelGeo);

      [-1.32, 1.32].forEach((bx) => {
        const strapGeo = new THREE.BoxGeometry(0.11, 0.36, 0.86);
        strapGeo.translate(bx, 3.16, 0.04);
        ironGeos.push(strapGeo);
      });

      // 6. 奥まで見通せる本物の開いた坑道内部（Open-Throated Vault：奥行2.80m, z=+0.10m〜-2.70m）
      const boreMat = this.materials.tunnelBoreLiningMat.clone();
      const vaultShape = createVaultShellShape(innerHalfW - 0.01, springY, 0.20);
      const vaultDepth = isEntry ? 1.85 : 2.80;
      const vaultGeo = new THREE.ExtrudeGeometry(vaultShape, {
        depth: vaultDepth,
        bevelEnabled: false,
        steps: 1,
        curveSegments: 16
      });
      vaultGeo.translate(0, 0, -vaultDepth + 0.10);

      const floorGeo = new THREE.BoxGeometry(innerHalfW * 2.04, 0.08, vaultDepth);
      floorGeo.translate(0, 0.02, -vaultDepth * 0.5 + 0.10);
      const backCapGeo = new THREE.CircleGeometry(innerHalfW + 0.06, 18);
      backCapGeo.translate(0, 1.22, -vaultDepth + 0.11);

      const boreMesh = new THREE.Mesh(
        mergeBufferGeometriesSimple([vaultGeo, floorGeo, backCapGeo], true),
        boreMat
      );
      boreMesh.receiveShadow = true;
      group.add(boreMesh);

      [-0.54, 0.54].forEach((gx) => {
        const railWood = new THREE.BoxGeometry(0.12, 0.065, vaultDepth - 0.15);
        railWood.translate(gx, 0.075, -vaultDepth * 0.5 + 0.10);
        woodGeos.push(railWood);
      });

      // 7. 坑道内部の4本の木製＆鍛鉄アーチ支保工リブ（z = -0.45, -1.05, -1.65, -2.25）
      const ribZList = isEntry ? [-0.45, -1.10] : [-0.45, -1.05, -1.65, -2.25];
      const ribGlowMats = [];
      const ribArchShape = createVaultShellShape(innerHalfW - 0.11, springY, 0.11);
      const ribBaseGeo = new THREE.ExtrudeGeometry(ribArchShape, {
        depth: 0.13,
        bevelEnabled: true,
        bevelSegments: 1,
        steps: 1,
        bevelSize: 0.015,
        bevelThickness: 0.015,
        curveSegments: 14
      });

      const frontRibRims = [];
      const backRibRims = [];
      ribZList.forEach((rz, rIdx) => {
        const rg = ribBaseGeo.clone();
        rg.translate(0, 0, rz - 0.065);
        woodGeos.push(rg);

        const ironArch = new THREE.TorusGeometry(innerHalfW - 0.11, 0.024, 6, 16, Math.PI);
        ironArch.translate(0, springY, rz + 0.01);
        ironGeos.push(ironArch);

        if (!isEntry) {
          const rimGeo = new THREE.TorusGeometry(innerHalfW - 0.125, 0.025, 6, 16, Math.PI);
          rimGeo.translate(0, springY, rz + 0.05);
          if (rIdx < 2) {
            frontRibRims.push(rimGeo);
          } else {
            backRibRims.push(rimGeo);
          }
        }
      });
      if (!isEntry && frontRibRims.length > 0 && backRibRims.length > 0) {
        [frontRibRims, backRibRims].forEach((pair) => {
          const rMat = this.materials.warmLanternGlassMat.clone();
          rMat.emissiveIntensity = 0.08;
          rMat.opacity = 0.25;
          group.add(new THREE.Mesh(mergeBufferGeometriesSimple(pair, true), rMat));
          ribGlowMats.push(rMat);
        });
      }
      ribBaseGeo.dispose();

      // 8. 門柱両脇の小型鍛鉄壁掛けブラケット灯＋坑道側壁奥（z=-1.35m）の坑内常夜灯（発光ホヤは1メッシュへ結合）
      const wallLampCoords = isEntry
        ? [{ x: -1.32, y: 2.15, z: 0.42 }, { x: 1.32, y: 2.15, z: 0.42 }]
        : [{ x: -1.36, y: 1.98, z: 0.44 }, { x: 1.36, y: 1.98, z: 0.44 }, { x: -0.78, y: 1.42, z: -1.35 }];

      wallLampCoords.forEach((lc) => {
        const armBox = new THREE.BoxGeometry(0.06, 0.06, 0.24);
        armBox.translate(lc.x, lc.y + 0.10, lc.z - 0.08);
        ironGeos.push(armBox);

        const hoodGeo = new THREE.ConeGeometry(0.14, 0.12, 6);
        hoodGeo.translate(lc.x, lc.y + 0.08, lc.z);
        ironGeos.push(hoodGeo);

        const bulbGeo = new THREE.OctahedronGeometry(0.09, 1);
        bulbGeo.scale(0.85, 1.25, 0.85);
        bulbGeo.translate(lc.x, lc.y - 0.03, lc.z);
        lampBulbGeos.push(bulbGeo);
      });

      const portalWoodMesh = new THREE.Mesh(
        mergeBufferGeometriesSimple(woodGeos, true),
        this.materials.timberWoodMat
      );
      portalWoodMesh.castShadow = true;
      portalWoodMesh.receiveShadow = true;
      group.add(portalWoodMesh);

      const portalIronMesh = new THREE.Mesh(
        mergeBufferGeometriesSimple(ironGeos, true),
        this.materials.wroughtIronMat
      );
      portalIronMesh.castShadow = true;
      group.add(portalIronMesh);

      const mergedLampBulbs = new THREE.Mesh(
        mergeBufferGeometriesSimple(lampBulbGeos, true),
        this.materials.warmLanternGlassMat
      );
      group.add(mergedLampBulbs);

      // 9. 坑道最奥（z = -2.68m）の発光コア（通常時は暗い坑道奥に静かに沈み、光予告で黄金に輝く）

      const glowCoreMat = this.materials.warmLanternGlassMat.clone();
      glowCoreMat.emissiveIntensity = isEntry ? 0.24 : 0.10;
      glowCoreMat.opacity = isEntry ? 0.35 : 0.22;
      const glowCore = new THREE.Mesh(new THREE.CircleGeometry(innerHalfW * 0.88, 24), glowCoreMat);
      glowCore.position.set(0, 1.24, -vaultDepth + 0.14);
      group.add(glowCore);

      let vaultNightLight = null;
      let premonitionLight = null;
      let spillBeamMesh = null;
      let spillBeamMat = null;
      let floorSpillMesh = null;
      let floorSpillMat = null;
      let dustMoteInst = null;
      const dustMoteSpecs = [];
      let ambushGuideRing = null;
      let missBoingRing = null;
      let ornamentRingsInst = null;
      let ornamentGemsInst = null;

      if (!isEntry) {
        vaultNightLight = new THREE.PointLight(0xff9b30, 0.48, 3.8, 2);
        vaultNightLight.position.set(0, 1.35, -1.45);
        group.add(vaultNightLight);

        premonitionLight = new THREE.PointLight(0xffc44d, 0.0, 8.5, 2);
        premonitionLight.position.set(0, 1.42, 0.48);
        group.add(premonitionLight);

        // 【光予告 第2層】ボリューメトリック光束コーン
        const beamGeo = new THREE.CylinderGeometry(1.48, 0.86, 1.95, 24, 1, true);
        beamGeo.rotateX(Math.PI / 2);
        beamGeo.translate(0, 1.24, 0.96);
        spillBeamMat = this.materials.volumetricSpillMat.clone();
        spillBeamMesh = new THREE.Mesh(beamGeo, spillBeamMat);
        spillBeamMesh.visible = false;
        spillBeamMesh.renderOrder = 3;
        group.add(spillBeamMesh);

        // 【光予告 第3層】石畳前庭エプロンの扇状照り返しグロウ＆6個の先触れ金星ダスト粒（単一InstancedMesh）
        floorSpillMat = new THREE.MeshBasicMaterial({
          map: this.textures.softMist,
          color: 0xffc857,
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false
        });
        const floorSpillGeo = new THREE.PlaneGeometry(2.85, 2.15);
        floorSpillGeo.rotateX(-Math.PI / 2);
        floorSpillMesh = new THREE.Mesh(floorSpillGeo, floorSpillMat);
        floorSpillMesh.position.set(0, 0.082, 0.98);
        floorSpillMesh.visible = false;
        floorSpillMesh.renderOrder = 3;
        group.add(floorSpillMesh);

        dustMoteInst = new THREE.InstancedMesh(
          new THREE.OctahedronGeometry(0.068, 0),
          this.materials.instStarCrystalMat,
          6
        );
        this._initInstancedWhiteColors(dustMoteInst, 6);
        dustMoteInst.visible = false;
        group.add(dustMoteInst);
        for (let m = 0; m < 6; m++) {
          dustMoteSpecs.push({
            phaseOffset: m / 6,
            laneX: ((m % 3) - 1) * 0.42 + (m % 2 === 0 ? 0.12 : -0.12),
            laneY: 0.65 + (m % 4) * 0.32
          });
        }

        const guideMat = this.materials.warmLanternGlassMat.clone();
        guideMat.opacity = 0.16;
        guideMat.emissiveIntensity = 0.32;
        ambushGuideRing = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.028, 10, 36), guideMat);
        ambushGuideRing.position.set(0, 1.48, 0.54);
        group.add(ambushGuideRing);

        const boingMat = this.materials.warmLanternGlassMat.clone();
        boingMat.opacity = 0;
        missBoingRing = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.065, 10, 32), boingMat);
        missBoingRing.position.set(0, 1.48, 0.58);
        missBoingRing.visible = false;
        group.add(missBoingRing);

        // 溜まるもの②：出口の金の輪の飾り（最大36個まで2ドローコール固定の InstancedMesh）
        const maxOrnaments = 36;
        ornamentRingsInst = new THREE.InstancedMesh(
          new THREE.TorusGeometry(0.18, 0.045, 8, 16),
          this.materials.instGoldOrnamentMat,
          maxOrnaments
        );
        ornamentRingsInst.castShadow = true;
        ornamentRingsInst.count = 0;
        ornamentRingsInst.visible = false;
        this._initInstancedWhiteColors(ornamentRingsInst, maxOrnaments);
        group.add(ornamentRingsInst);

        const gemGeo = new THREE.OctahedronGeometry(0.072, 0);
        gemGeo.translate(0, 0.18, 0.025);
        ornamentGemsInst = new THREE.InstancedMesh(
          gemGeo,
          this.materials.instStarCrystalMat,
          maxOrnaments
        );
        ornamentGemsInst.count = 0;
        ornamentGemsInst.visible = false;
        this._initInstancedWhiteColors(ornamentGemsInst, maxOrnaments);
        group.add(ornamentGemsInst);
      }

      return {
        group,
        boreMat,
        glowCore,
        glowCoreMat,
        ribGlowMats,
        vaultNightLight,
        premonitionLight,
        spillBeamMesh,
        spillBeamMat,
        floorSpillMesh,
        floorSpillMat,
        dustMoteInst,
        dustMoteSpecs,
        ambushGuideRing,
        missBoingRing,
        ornamentRingsInst,
        ornamentGemsInst,
        ornamentStates: []
      };
    }

    _flipGeometryWinding(geo) {
      if (geo.index) {
        const idx = geo.index.array;
        for (let i = 0; i < idx.length; i += 3) {
          const tmp = idx[i + 1];
          idx[i + 1] = idx[i + 2];
          idx[i + 2] = tmp;
        }
      } else {
        const pos = geo.attributes.position.array;
        const uv = geo.attributes.uv ? geo.attributes.uv.array : null;
        for (let i = 0; i < pos.length; i += 9) {
          for (let k = 0; k < 3; k++) {
            const t = pos[i + 3 + k];
            pos[i + 3 + k] = pos[i + 6 + k];
            pos[i + 6 + k] = t;
          }
        }
        if (uv) {
          for (let i = 0; i < uv.length; i += 6) {
            for (let k = 0; k < 2; k++) {
              const t = uv[i + 2 + k];
              uv[i + 2 + k] = uv[i + 4 + k];
              uv[i + 4 + k] = t;
            }
          }
        }
      }
      geo.computeVertexNormals();
    }

    /**
     * 溜まるもの②：捕まえた出口アーチの迫石外周に沿って増える「金の輪の飾り」を同期
     */
    _syncPortalOrnaments(portal, targetCount) {
      if (!portal.ornamentRingsInst) return;
      const capped = Math.min(36, targetCount);
      while (portal.ornamentStates.length < capped) {
        const idx = portal.ornamentStates.length;
        const tier = Math.floor(idx / 9);
        const slot = idx % 9;
        const angle = Math.PI * (0.91 - (slot / 8) * 0.82);
        const radius = 1.46 + tier * 0.28;
        portal.ornamentStates.push({
          x: Math.cos(angle) * radius,
          y: 1.34 + Math.sin(angle) * radius,
          z: 0.46 + tier * 0.06,
          rotZ: angle - Math.PI * 0.5,
          popScale: 0.02
        });
      }
      if (capped === 0 && portal.ornamentStates.length > 0) {
        portal.ornamentStates = [];
      }
      portal.ornamentRingsInst.count = capped;
      portal.ornamentGemsInst.count = capped;
      portal.ornamentRingsInst.visible = capped > 0;
      portal.ornamentGemsInst.visible = capped > 0;
    }

    // -------------------------------------------------------------------------
    // 脇役装置（控えめで素朴な工芸スケール：左の二股木製クレードル架台 ／ 右の丸太卓＆二重シェル吹きガラス星瓶）
    // -------------------------------------------------------------------------
    _setupStandAndTableAndJar() {
      const standPos = window.TunnelSim.STAND_POS;
      const jarMouthPos = window.TunnelSim.JAR_MOUTH_POS;

      // 1. 左前：二股木製クレードル輪掛け架台（台座径0.86m×高0.52m、クッション幅0.78m×奥行0.56m）
      const standGroundY = this.getTerrainHeight(standPos.x, standPos.z);
      this.standGroup = new THREE.Group();
      this.standGroup.position.set(standPos.x, standGroundY, standPos.z);
      this.scene.add(this.standGroup);
      this._queueStaticContactAO(standPos.x, standPos.z, 0.68, 0.64);

      const cradleWoodGeos = [];
      const baseProfile = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.43, 0.0),
        new THREE.Vector2(0.41, 0.08),
        new THREE.Vector2(0.28, 0.16),
        new THREE.Vector2(0.22, 0.34),
        new THREE.Vector2(0.32, 0.41),
        new THREE.Vector2(0.0, 0.42)
      ];
      cradleWoodGeos.push(new THREE.LatheGeometry(baseProfile, 24));

      [-1, 1].forEach((side) => {
        const hornCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.14, 0.36, 0.0),
          new THREE.Vector3(side * 0.32, 0.52, -0.04),
          new THREE.Vector3(side * 0.46, 0.76, -0.10)
        ]);
        cradleWoodGeos.push(new THREE.TubeGeometry(hornCurve, 8, 0.055, 8, false));
      });

      const cradleMesh = new THREE.Mesh(
        mergeBufferGeometriesSimple(cradleWoodGeos, true),
        this.materials.timberWoodMat
      );
      cradleMesh.castShadow = true;
      cradleMesh.receiveShadow = true;
      this.standGroup.add(cradleMesh);

      this._addFlatSurfaceAO(this.standGroup, 0, 0.424, 0, 0.38, 0.28);

      const cushionShape = createRoundedRectShape(0.70, 0.48, 0.14);
      const cushionGeo = new THREE.ExtrudeGeometry(cushionShape, {
        depth: 0.09,
        bevelEnabled: true,
        bevelSegments: 2,
        steps: 1,
        bevelSize: 0.04,
        bevelThickness: 0.04,
        curveSegments: 4
      });
      cushionGeo.rotateX(Math.PI / 2);
      const cushionMesh = new THREE.Mesh(cushionGeo, this.materials.wovenClothMat);
      cushionMesh.position.set(0, 0.52, 0);
      cushionMesh.castShadow = true;
      cushionMesh.receiveShadow = true;
      this.standGroup.add(cushionMesh);

      this.standHaloMesh = new THREE.Mesh(
        new THREE.TorusGeometry(0.68, 0.026, 10, 36),
        this.materials.warmLanternGlassMat
      );
      this.standHaloMesh.rotation.x = Math.PI / 2;
      this.standHaloMesh.position.set(0, 0.55, 0);
      this.standGroup.add(this.standHaloMesh);

      // 2. 右前：木製丸太スツール卓（天板径1.14m・高さ0.58m）＋吹きガラス星瓶（最大胴径1.02m・高さ1.18m・全高1.76m）
      const jarGroundY = this.getTerrainHeight(jarMouthPos.x, jarMouthPos.z);
      this.jarStationGroup = new THREE.Group();
      this.jarStationGroup.position.set(jarMouthPos.x, jarGroundY, jarMouthPos.z);
      this.scene.add(this.jarStationGroup);
      this._queueStaticContactAO(jarMouthPos.x, jarMouthPos.z, 0.82, 0.82);

      const stoolGeos = [];
      const topProfile = [
        new THREE.Vector2(0.0, 0.47),
        new THREE.Vector2(0.53, 0.47),
        new THREE.Vector2(0.57, 0.50),
        new THREE.Vector2(0.57, 0.55),
        new THREE.Vector2(0.54, 0.58),
        new THREE.Vector2(0.0, 0.58)
      ];
      stoolGeos.push(new THREE.LatheGeometry(topProfile, 28));

      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.35;
        const legCurve = new THREE.LineCurve3(
          new THREE.Vector3(Math.cos(a) * 0.44, 0.0, Math.sin(a) * 0.44),
          new THREE.Vector3(Math.cos(a) * 0.31, 0.49, Math.sin(a) * 0.31)
        );
        stoolGeos.push(new THREE.TubeGeometry(legCurve, 3, 0.068, 8, false));

        const nextA = ((i + 1) / 3) * Math.PI * 2 + 0.35;
        const rungCurve = new THREE.LineCurve3(
          new THREE.Vector3(Math.cos(a) * 0.38, 0.21, Math.sin(a) * 0.38),
          new THREE.Vector3(Math.cos(nextA) * 0.38, 0.21, Math.sin(nextA) * 0.38)
        );
        stoolGeos.push(new THREE.TubeGeometry(rungCurve, 3, 0.036, 6, false));
      }

      const stoolMesh = new THREE.Mesh(
        mergeBufferGeometriesSimple(stoolGeos, true),
        this.materials.timberWoodMat
      );
      stoolMesh.castShadow = true;
      stoolMesh.receiveShadow = true;
      this.jarStationGroup.add(stoolMesh);

      const clothShape = createRoundedRectShape(0.86, 0.78, 0.20);
      const clothGeo = new THREE.ExtrudeGeometry(clothShape, {
        depth: 0.025,
        bevelEnabled: true,
        bevelSegments: 2,
        steps: 1,
        bevelSize: 0.02,
        bevelThickness: 0.018,
        curveSegments: 4
      });
      clothGeo.rotateX(Math.PI / 2);
      const clothMesh = new THREE.Mesh(clothGeo, this.materials.wovenClothMat);
      clothMesh.position.set(0, 0.60, 0);
      clothMesh.castShadow = true;
      clothMesh.receiveShadow = true;
      this.jarStationGroup.add(clothMesh);

      this._addFlatSurfaceAO(this.jarStationGroup, 0, 0.604, 0, 0.48, 0.48);

      this.glassJarGroup = new THREE.Group();
      this.glassJarGroup.position.set(0, 0.58, 0);
      this.jarStationGroup.add(this.glassJarGroup);

      // 瓶の真鍮台輪・首飾り・吊り耳を1つのゴールドメッシュへ結合
      const jarGoldGeos = [];
      const jarFootGeo = new THREE.CylinderGeometry(0.38, 0.42, 0.065, 24);
      jarFootGeo.translate(0, 0.035, 0);
      jarGoldGeos.push(jarFootGeo);

      const neckBandGeo = new THREE.TorusGeometry(0.335, 0.032, 10, 28);
      neckBandGeo.rotateX(Math.PI / 2);
      neckBandGeo.translate(0, 1.05, 0);
      jarGoldGeos.push(neckBandGeo);

      [-0.35, 0.35].forEach((ex) => {
        const earGeo = new THREE.TorusGeometry(0.055, 0.016, 8, 14);
        earGeo.rotateY(Math.PI / 2);
        earGeo.translate(ex, 1.05, 0);
        jarGoldGeos.push(earGeo);
      });

      const jarBrassMesh = new THREE.Mesh(
        mergeBufferGeometriesSimple(jarGoldGeos, true),
        this.materials.hammeredGoldMat
      );
      jarBrassMesh.castShadow = true;
      this.glassJarGroup.add(jarBrassMesh);

      const jarOuterProfile = [
        new THREE.Vector2(0.01, 0.06),
        new THREE.Vector2(0.38, 0.06),
        new THREE.Vector2(0.49, 0.26),
        new THREE.Vector2(0.51, 0.58),
        new THREE.Vector2(0.45, 0.86),
        new THREE.Vector2(0.32, 1.03),
        new THREE.Vector2(0.34, 1.12),
        new THREE.Vector2(0.40, 1.18)
      ];
      const jarInnerProfile = jarOuterProfile.map((p) => (
        new THREE.Vector2(Math.max(0.008, p.x * 0.94), p.y + 0.006)
      ));

      const jarInnerMesh = new THREE.Mesh(
        new THREE.LatheGeometry(jarInnerProfile, 32),
        this.materials.glassJarInnerMat
      );
      jarInnerMesh.renderOrder = 4;
      this.glassJarGroup.add(jarInnerMesh);

      this.glassJarMesh = new THREE.Mesh(
        new THREE.LatheGeometry(jarOuterProfile, 36),
        this.materials.glassJarMat
      );
      this.glassJarMesh.renderOrder = 5;
      this.glassJarGroup.add(this.glassJarMesh);

      // 溜まるもの①：瓶の中に積層するミニ星（最大48個まで単一 InstancedMesh で描画）
      const miniStarShape = createRoundedStarShape(0.145, 0.070, 5);
      this.miniStarGeo = new THREE.ExtrudeGeometry(miniStarShape, {
        depth: 0.064,
        bevelEnabled: true,
        bevelSegments: 1,
        steps: 1,
        bevelSize: 0.024,
        bevelThickness: 0.028,
        curveSegments: 3
      });
      this.miniStarGeo.center();

      this.jarStarsInst = new THREE.InstancedMesh(
        this.miniStarGeo,
        this.materials.instStarCrystalMat,
        48
      );
      this.jarStarsInst.count = 0;
      this.jarStarsInst.visible = false;
      this._initInstancedWhiteColors(this.jarStarsInst, 48);
      this.glassJarGroup.add(this.jarStarsInst);
      this.jarStarStates = [];

      this.jarInnerLight = new THREE.PointLight(0xffcb57, 0.22, 4.8, 2);
      this.jarInnerLight.position.set(0, 0.56, 0);
      this.glassJarGroup.add(this.jarInnerLight);

      this.jarBounceTimer = 0;
    }

    // -------------------------------------------------------------------------
    // 彫金二段リムの金の輪アクター（主半径0.88m・管径0.088m・木製持ち手）＋動的接地ドロップシャドウ
    // -------------------------------------------------------------------------
    _setupGoldenRingActor() {
      this.ringActor = new THREE.Group();
      this.scene.add(this.ringActor);

      const goldGeos = [];
      goldGeos.push(new THREE.TorusGeometry(0.88, 0.088, 12, 36));
      goldGeos.push(new THREE.TorusGeometry(0.79, 0.026, 6, 28));

      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const collar = new THREE.TorusGeometry(0.098, 0.024, 8, 14);
        collar.rotateX(Math.cos(a) * (Math.PI * 0.5));
        collar.rotateY(Math.sin(a) * (Math.PI * 0.5));
        collar.translate(Math.cos(a) * 0.88, Math.sin(a) * 0.88, 0);
        goldGeos.push(collar);
      }

      const ferrule = new THREE.CylinderGeometry(0.11, 0.13, 0.09, 16);
      ferrule.translate(0, -0.98, 0);
      goldGeos.push(ferrule);

      const pommel = new THREE.SphereGeometry(0.095, 12, 8);
      pommel.scale(1.0, 0.65, 1.0);
      pommel.translate(0, -1.40, 0);
      goldGeos.push(pommel);

      const mainGoldMesh = new THREE.Mesh(
        mergeBufferGeometriesSimple(goldGeos, true),
        this.materials.hammeredGoldMat
      );
      mainGoldMesh.castShadow = true;
      mainGoldMesh.receiveShadow = true;
      this.ringActor.add(mainGoldMesh);

      const studGeos = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const stud = new THREE.OctahedronGeometry(0.062, 1);
        stud.translate(Math.cos(a) * 0.985, Math.sin(a) * 0.985, 0);
        studGeos.push(stud);
      }
      const studsMesh = new THREE.Mesh(
        mergeBufferGeometriesSimple(studGeos, true),
        this.materials.starCrystalMat
      );
      this.ringActor.add(studsMesh);

      const handleProfile = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.125, 0.02),
        new THREE.Vector2(0.145, 0.12),
        new THREE.Vector2(0.115, 0.28),
        new THREE.Vector2(0.132, 0.39),
        new THREE.Vector2(0.0, 0.42)
      ];
      const handleMesh = new THREE.Mesh(
        new THREE.LatheGeometry(handleProfile, 18),
        this.materials.timberWoodMat
      );
      handleMesh.position.set(0, -1.40, 0);
      handleMesh.castShadow = true;
      this.ringActor.add(handleMesh);

      this.ringAuraMat = this.materials.warmLanternGlassMat.clone();
      this.ringAuraMat.opacity = 0.08;
      this.ringAuraMat.side = THREE.DoubleSide;
      this.ringAuraMat.depthWrite = false;
      this.ringAuraDisk = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.78, 32), this.ringAuraMat);
      this.ringActor.add(this.ringAuraDisk);

      this.ringShadowMat = this.materials.contactAOMat.clone();
      const shadowGeo = new THREE.PlaneGeometry(2.0, 2.0, 3, 3);
      shadowGeo.rotateX(-Math.PI / 2);
      this.ringGroundShadowMesh = new THREE.Mesh(shadowGeo, this.ringShadowMat);
      this.ringGroundShadowMesh.renderOrder = 2;
      this.scene.add(this.ringGroundShadowMesh);

      this._ringVisualScale = 0.82;
      this._ringVisualTiltX = -0.36;
    }

    // -------------------------------------------------------------------------
    // 主役3Dクリスタル星（黒曜ガラス瞳＋白キャッチライト球）＆単一InstancedMesh粒子群
    // -------------------------------------------------------------------------
    _setupHeroStarAndParticles() {
      this.starActor = new THREE.Group();
      this.scene.add(this.starActor);

      const heroStarShape = createRoundedStarShape(0.58, 0.29, 5);
      const heroStarGeo = new THREE.ExtrudeGeometry(heroStarShape, {
        depth: 0.22,
        bevelEnabled: true,
        bevelSegments: 2,
        steps: 1,
        bevelSize: 0.088,
        bevelThickness: 0.10,
        curveSegments: 10
      });
      heroStarGeo.center();
      this.heroStarMesh = new THREE.Mesh(heroStarGeo, this.materials.starCrystalMat);
      this.heroStarMesh.castShadow = true;
      this.starActor.add(this.heroStarMesh);

      // 潤んだ黒曜ガラス瞳＋直径0.022mの白い立体キャッチライト球（各2個を素材別結合）
      const eyeGeos = [];
      const catchGeos = [];
      [-0.138, 0.138].forEach((ex) => {
        const eg = new THREE.SphereGeometry(0.064, 14, 10);
        eg.scale(0.9, 1.18, 0.65);
        eg.translate(ex, 0.045, 0.195);
        eyeGeos.push(eg);

        const cg = new THREE.SphereGeometry(0.011, 8, 6); // 直径 0.022m
        cg.translate(ex - 0.018, 0.072, 0.236);
        catchGeos.push(cg);
      });
      this.heroStarMesh.add(new THREE.Mesh(
        mergeBufferGeometriesSimple(eyeGeos, true),
        this.materials.starEyeGlossMat
      ));
      this.heroStarMesh.add(new THREE.Mesh(
        mergeBufferGeometriesSimple(catchGeos, true),
        new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })
      ));

      this.starGlowLight = new THREE.PointLight(0xffcf5c, 1.35, 7.2, 2);
      this.starActor.add(this.starGlowLight);

      // 3D立体星屑トレイル（14個を単一 InstancedMesh 1ドローコールで描画）
      this.trailMaxCount = 14;
      this.trailInstMesh = new THREE.InstancedMesh(
        new THREE.OctahedronGeometry(0.125, 0),
        this.materials.instStarCrystalMat,
        this.trailMaxCount
      );
      this.trailInstMesh.count = 0;
      this.trailInstMesh.visible = false;
      this._initInstancedWhiteColors(this.trailInstMesh, this.trailMaxCount);
      this.scene.add(this.trailInstMesh);
      this.trailHistory = [];

      // キャッチ時＆瓶投入時の3D祝祭スパークルバースト粒子（24個を単一 InstancedMesh 1ドローコールで描画）
      this.burstParticles = [];
      this.burstInstMesh = new THREE.InstancedMesh(
        new THREE.OctahedronGeometry(0.11, 0),
        this.materials.instStarCrystalMat,
        24
      );
      this.burstInstMesh.count = 0;
      this.burstInstMesh.visible = false;
      this._initInstancedWhiteColors(this.burstInstMesh, 24);
      this.scene.add(this.burstInstMesh);
      for (let i = 0; i < 24; i++) {
        this.burstParticles.push({
          pos: new THREE.Vector3(),
          vel: new THREE.Vector3(),
          rotX: 0,
          rotY: 0,
          life: 0,
          maxLife: 0.6
        });
      }
    }

    // -------------------------------------------------------------------------
    // 3種樹木・低木（円錐全廃）・3種非対称川石96個・曲線6枚葉草束240株・色温度別3D星140個
    // -------------------------------------------------------------------------
    _setupInstancedScenery() {
      const dummy = this._dummyObj;
      const tint = new THREE.Color();

      const spruceParts = this._buildScallopedSpruceGeometries();
      const canopyParts = this._buildGnarledCanopyTreeGeometries();
      const shrubGeo = this._buildForestShrubGeometry();

      const treeGroves = [
        { cx: -8.6, cz: 2.2, count: 4, spread: 1.8, speciesMix: 0.5 },
        { cx: -10.8, cz: -0.4, count: 5, spread: 2.3, speciesMix: 0.6 },
        { cx: -8.8, cz: -3.8, count: 5, spread: 2.2, speciesMix: 0.75 },
        { cx: -13.2, cz: -6.8, count: 5, spread: 2.8, speciesMix: 0.8 },
        { cx: -5.8, cz: -7.8, count: 4, spread: 2.1, speciesMix: 0.7 },
        { cx: 8.5, cz: 2.0, count: 4, spread: 1.8, speciesMix: 0.5 },
        { cx: 10.6, cz: -0.6, count: 5, spread: 2.3, speciesMix: 0.6 },
        { cx: 8.7, cz: -4.0, count: 5, spread: 2.2, speciesMix: 0.75 },
        { cx: 13.0, cz: -7.0, count: 5, spread: 2.8, speciesMix: 0.8 },
        { cx: 5.9, cz: -8.0, count: 4, spread: 2.1, speciesMix: 0.7 }
      ];

      const spruceList = [];
      const canopyList = [];
      let seedIdx = 0;
      treeGroves.forEach((gr) => {
        for (let k = 0; k < gr.count; k++) {
          seedIdx++;
          const ang = hash2(seedIdx, 11) * Math.PI * 2;
          const rad = (0.25 + 0.75 * hash2(seedIdx, 23)) * gr.spread;
          let tx = gr.cx + Math.cos(ang) * rad;
          let tz = gr.cz + Math.sin(ang) * rad * 0.85;

          const sp = getStreamProfileAtX(tx);
          if (Math.abs(tz - sp.centerZ) < sp.halfWidth + 0.55) {
            tz = sp.centerZ - sp.halfWidth - 0.85;
          }
          if (Math.abs(tx) < 6.4 && tz > -5.2) {
            tx = (tx < 0 ? -1 : 1) * (6.6 + hash2(seedIdx, 31) * 1.4);
          }

          const base = 0.72 + hash2(seedIdx, 41) * 0.58;
          const item = {
            x: tx,
            z: tz,
            sx: base * (0.82 + hash2(seedIdx, 53) * 0.40),
            sy: base * (0.68 + hash2(seedIdx, 67) * 0.88),
            sz: base * (0.82 + hash2(seedIdx, 79) * 0.40),
            rotX: (hash2(seedIdx, 83) - 0.5) * 0.16,
            rotY: hash2(seedIdx, 97) * Math.PI * 2,
            rotZ: (hash2(seedIdx, 103) - 0.5) * 0.16,
            shade: hash2(seedIdx, 113)
          };

          if (spruceList.length < 28 && (hash2(seedIdx, 127) < gr.speciesMix || canopyList.length >= 18)) {
            spruceList.push(item);
          } else if (canopyList.length < 18) {
            canopyList.push(item);
          }
        }
      });

      const instSpruceTrunks = new THREE.InstancedMesh(spruceParts.trunkGeo, this.materials.instTrunkMat, spruceList.length);
      const instSpruceFoliage = new THREE.InstancedMesh(spruceParts.foliageGeo, this.materials.instFoliageSpruceMat, spruceList.length);
      instSpruceTrunks.castShadow = true;
      instSpruceFoliage.castShadow = true;
      instSpruceFoliage.receiveShadow = true;

      spruceList.forEach((tr, idx) => {
        const gy = this.getTerrainHeight(tr.x, tr.z);
        dummy.position.set(tr.x, gy - 0.04, tr.z);
        dummy.rotation.set(tr.rotX, tr.rotY, tr.rotZ);
        dummy.scale.set(tr.sx, tr.sy, tr.sz);
        dummy.updateMatrix();
        instSpruceTrunks.setMatrixAt(idx, dummy.matrix);
        instSpruceFoliage.setMatrixAt(idx, dummy.matrix);

        const nearWarm = 1.0 - smoothstep(6.0, 15.0, Math.hypot(tr.x, tr.z - 1.0));
        tint.setRGB(
          0.52 + nearWarm * 0.24 + tr.shade * 0.12,
          0.62 + nearWarm * 0.22 + tr.shade * 0.16,
          0.60 + (1.0 - nearWarm) * 0.14 + tr.shade * 0.12
        );
        instSpruceFoliage.setColorAt(idx, tint);
        tint.setRGB(0.68 + tr.shade * 0.22, 0.64 + tr.shade * 0.20, 0.62 + tr.shade * 0.18);
        instSpruceTrunks.setColorAt(idx, tint);

        this._queueStaticContactAO(tr.x, tr.z, 1.05 * tr.sx, 1.05 * tr.sz);
      });
      instSpruceTrunks.instanceMatrix.needsUpdate = true;
      instSpruceFoliage.instanceMatrix.needsUpdate = true;
      if (instSpruceTrunks.instanceColor) instSpruceTrunks.instanceColor.needsUpdate = true;
      if (instSpruceFoliage.instanceColor) instSpruceFoliage.instanceColor.needsUpdate = true;
      this.scene.add(instSpruceTrunks, instSpruceFoliage);

      const instCanopyTrunks = new THREE.InstancedMesh(canopyParts.trunkGeo, this.materials.instTrunkMat, canopyList.length);
      const instCanopyFoliage = new THREE.InstancedMesh(canopyParts.foliageGeo, this.materials.instFoliageCanopyMat, canopyList.length);
      instCanopyTrunks.castShadow = true;
      instCanopyFoliage.castShadow = true;
      instCanopyFoliage.receiveShadow = true;

      canopyList.forEach((tr, idx) => {
        const gy = this.getTerrainHeight(tr.x, tr.z);
        dummy.position.set(tr.x, gy - 0.05, tr.z);
        dummy.rotation.set(tr.rotX, tr.rotY, tr.rotZ);
        dummy.scale.set(tr.sx, tr.sy, tr.sz);
        dummy.updateMatrix();
        instCanopyTrunks.setMatrixAt(idx, dummy.matrix);
        instCanopyFoliage.setMatrixAt(idx, dummy.matrix);

        const nearWarm = 1.0 - smoothstep(6.0, 14.5, Math.hypot(tr.x, tr.z - 1.0));
        tint.setRGB(
          0.56 + nearWarm * 0.25 + tr.shade * 0.14,
          0.66 + nearWarm * 0.20 + tr.shade * 0.16,
          0.56 + (1.0 - nearWarm) * 0.16 + tr.shade * 0.10
        );
        instCanopyFoliage.setColorAt(idx, tint);
        tint.setRGB(0.66 + tr.shade * 0.24, 0.62 + tr.shade * 0.20, 0.58 + tr.shade * 0.18);
        instCanopyTrunks.setColorAt(idx, tint);

        this._queueStaticContactAO(tr.x, tr.z, 1.18 * tr.sx, 1.18 * tr.sz);
      });
      instCanopyTrunks.instanceMatrix.needsUpdate = true;
      instCanopyFoliage.instanceMatrix.needsUpdate = true;
      if (instCanopyTrunks.instanceColor) instCanopyTrunks.instanceColor.needsUpdate = true;
      if (instCanopyFoliage.instanceColor) instCanopyFoliage.instanceColor.needsUpdate = true;
      this.scene.add(instCanopyTrunks, instCanopyFoliage);

      // 樹種C：林縁・川岸・前景両隅フレーミングのシダ・低木ブッシュ（42株）
      const shrubCount = 42;
      const instShrubs = new THREE.InstancedMesh(shrubGeo, this.materials.instFoliageCanopyMat, shrubCount);
      instShrubs.castShadow = true;
      instShrubs.receiveShadow = true;

      const shrubAnchors = [];
      // 第1層：画面左下隅・右下隅の前景シルエット低木
      for (let i = 0; i < 8; i++) {
        const side = i < 4 ? -1 : 1;
        const k = i % 4;
        shrubAnchors.push({
          x: side * (6.2 + k * 0.58),
          z: 4.35 + (k % 2) * 0.55 + hash2(i, 201) * 0.35,
          sc: 1.05 + (k % 3) * 0.22
        });
      }
      for (let i = 8; i < shrubCount; i++) {
        let sx;
        let sz;
        if (i < 24) {
          sx = -13.5 + ((i - 8) / 15) * 27.0 + (hash2(i, 211) - 0.5) * 0.9;
          if (Math.abs(sx) < 1.1) sx += 1.6;
          const sp = getStreamProfileAtX(sx);
          const bankSide = (i % 2 === 0) ? -1 : 1;
          sz = sp.centerZ + bankSide * (sp.halfWidth + 0.28 + hash2(i, 223) * 0.48);
        } else {
          const refTree = (i % 2 === 0 && spruceList.length > 0)
            ? spruceList[i % spruceList.length]
            : canopyList[i % canopyList.length];
          const a = hash2(i, 229) * Math.PI * 2;
          sx = refTree.x + Math.cos(a) * 1.25;
          sz = refTree.z + Math.sin(a) * 1.15;
        }
        shrubAnchors.push({
          x: sx,
          z: sz,
          sc: 0.68 + hash2(i, 239) * 0.64
        });
      }

      shrubAnchors.forEach((sh, idx) => {
        const gy = this.getTerrainHeight(sh.x, sh.z);
        dummy.position.set(sh.x, gy - 0.02, sh.z);
        dummy.rotation.set(
          (hash2(idx, 241) - 0.5) * 0.14,
          hash2(idx, 251) * Math.PI * 2,
          (hash2(idx, 257) - 0.5) * 0.14
        );
        dummy.scale.set(
          sh.sc * (0.85 + hash2(idx, 263) * 0.35),
          sh.sc * (0.75 + hash2(idx, 269) * 0.45),
          sh.sc * (0.85 + hash2(idx, 271) * 0.35)
        );
        dummy.updateMatrix();
        instShrubs.setMatrixAt(idx, dummy.matrix);

        const hTone = hash2(idx, 277);
        tint.setRGB(0.50 + hTone * 0.28, 0.64 + hTone * 0.26, 0.54 + hTone * 0.20);
        instShrubs.setColorAt(idx, tint);
        this._queueStaticContactAO(sh.x, sh.z, 0.62 * sh.sc, 0.62 * sh.sc);
      });
      instShrubs.instanceMatrix.needsUpdate = true;
      if (instShrubs.instanceColor) instShrubs.instanceColor.needsUpdate = true;
      this.scene.add(instShrubs);

      // 4. 3種の非対称変形川石・苔岩（計96個 = 32個×3種）
      const boulderVariants = [
        this._buildSculptedBoulderGeometry(1.7, 1.15, 0.72, 1.02, 1),
        this._buildSculptedBoulderGeometry(5.3, 1.05, 0.62, 0.95, 1),
        this._buildSculptedBoulderGeometry(9.8, 1.28, 0.48, 1.08, 1)
      ];
      const boulderCoords = this._generateBoulderPlacements(96);

      for (let v = 0; v < 3; v++) {
        const subset = boulderCoords.slice(v * 32, (v + 1) * 32);
        const instB = new THREE.InstancedMesh(boulderVariants[v], this.materials.instBoulderMat, subset.length);
        instB.castShadow = true;
        instB.receiveShadow = true;

        subset.forEach((bc, idx) => {
          dummy.position.set(bc.x, bc.y, bc.z);
          dummy.rotation.set(bc.rx, bc.ry, bc.rz);
          dummy.scale.set(bc.sx, bc.sy, bc.sz);
          dummy.updateMatrix();
          instB.setMatrixAt(idx, dummy.matrix);

          if (bc.isWet) {
            tint.setRGB(0.42 + bc.tone * 0.14, 0.46 + bc.tone * 0.15, 0.52 + bc.tone * 0.16);
          } else {
            tint.setRGB(0.68 + bc.tone * 0.22, 0.71 + bc.tone * 0.22, 0.74 + bc.tone * 0.20);
            this._queueStaticContactAO(bc.x, bc.z, 0.52 * bc.sx, 0.52 * bc.sz);
          }
          instB.setColorAt(idx, tint);
        });
        instB.instanceMatrix.needsUpdate = true;
        if (instB.instanceColor) instB.instanceColor.needsUpdate = true;
        this.scene.add(instB);
      }

      // 5. 曲線6枚ブレードの野草束（240株）
      const grassTuftGeo = this._buildCurvedGrassTuftGeometry();
      const tuftCount = 240;
      const instTufts = new THREE.InstancedMesh(grassTuftGeo, this.materials.instGrassTuftMat, tuftCount);
      instTufts.castShadow = true;
      instTufts.receiveShadow = true;

      for (let i = 0; i < tuftCount; i++) {
        let gx;
        let gz;
        if (i < 90) {
          gx = -16.0 + (i / 89) * 32.0 + (hash2(i, 307) - 0.5) * 0.7;
          const sp = getStreamProfileAtX(gx);
          const side = (i % 2 === 0) ? -1 : 1;
          gz = sp.centerZ + side * (sp.halfWidth + 0.16 + hash2(i, 311) * 0.68);
        } else if (i < 165) {
          const refB = boulderCoords[(i * 3) % boulderCoords.length];
          const a = hash2(i, 313) * Math.PI * 2;
          gx = refB.x + Math.cos(a) * (0.32 + hash2(i, 317) * 0.48);
          gz = refB.z + Math.sin(a) * (0.32 + hash2(i, 331) * 0.48);
          const sp = getStreamProfileAtX(gx);
          if (Math.abs(gz - sp.centerZ) < sp.halfWidth + 0.08) {
            gz = sp.centerZ - sp.halfWidth - 0.28;
          }
        } else {
          const a = hash2(i, 337) * Math.PI * 2;
          const r = 2.8 + hash2(i, 347) * 6.8;
          gx = Math.cos(a) * r * 1.22;
          gz = Math.sin(a) * r * 0.68 + 0.6;
          const sp = getStreamProfileAtX(gx);
          if (Math.abs(gz - sp.centerZ) < sp.halfWidth + 0.15) {
            gz = sp.centerZ - sp.halfWidth - 0.35;
          }
          if (getFootpathInfluence(gx, gz) > 0.65) {
            gz += 0.55;
          }
        }

        const gy = this.getTerrainHeight(gx, gz);
        const gs = 0.72 + hash2(i, 353) * 0.68;
        dummy.position.set(gx, gy - 0.02, gz);
        dummy.rotation.set(
          (hash2(i, 359) - 0.5) * 0.16,
          hash2(i, 367) * Math.PI * 2,
          (hash2(i, 373) - 0.5) * 0.16
        );
        dummy.scale.set(gs, gs * (0.82 + hash2(i, 379) * 0.52), gs);
        dummy.updateMatrix();
        instTufts.setMatrixAt(i, dummy.matrix);

        const gTone = hash2(i, 383);
        tint.setRGB(0.54 + gTone * 0.30, 0.70 + gTone * 0.32, 0.56 + gTone * 0.24);
        instTufts.setColorAt(i, tint);
      }
      instTufts.instanceMatrix.needsUpdate = true;
      if (instTufts.instanceColor) instTufts.instanceColor.needsUpdate = true;
      this.scene.add(instTufts);

      // 6. 夜空に立体配置された遠景3D星（140個）
      const skyStarGeo = new THREE.OctahedronGeometry(0.19, 0);
      const skyStarCount = 140;
      this.instSkyStars = new THREE.InstancedMesh(skyStarGeo, this.materials.instSkyStarMat, skyStarCount);
      for (let i = 0; i < skyStarCount; i++) {
        const az = (hash2(i, 401) - 0.5) * Math.PI * 1.38;
        const el = 0.14 + hash2(i, 409) * 0.62;
        const dist = 28.0 + hash2(i, 419) * 40.0;
        const sx = Math.sin(az) * Math.cos(el) * dist * 1.38;
        const sy = 5.2 + Math.sin(el) * dist * 0.74;
        const sz = -Math.cos(az) * Math.cos(el) * dist - 6.0;
        const sc = 0.42 + Math.pow(hash2(i, 421), 1.6) * 0.95;

        dummy.position.set(sx, sy, sz);
        dummy.rotation.set(i * 0.5, i * 0.8, 0);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        this.instSkyStars.setMatrixAt(i, dummy.matrix);

        const temp = hash2(i, 431);
        if (temp > 0.72) {
          tint.setRGB(1.0, 0.88, 0.64);
        } else if (temp > 0.35) {
          tint.setRGB(0.94, 0.96, 1.0);
        } else {
          tint.setRGB(0.72, 0.84, 1.0);
        }
        this.instSkyStars.setColorAt(i, tint);
      }
      this.instSkyStars.instanceMatrix.needsUpdate = true;
      if (this.instSkyStars.instanceColor) this.instSkyStars.instanceColor.needsUpdate = true;
      this.scene.add(this.instSkyStars);
    }

    /**
     * 樹種A：根張り14分割テーパー幹＋4段の房状スカラップ垂れ枝トウヒジオメトリ（円周20×高さ4分割・openEnded）
     */
    _buildScallopedSpruceGeometries() {
      const trunkGeo = new THREE.CylinderGeometry(0.11, 0.28, 1.65, 10, 2, true);
      const tPos = trunkGeo.attributes.position;
      for (let i = 0; i < tPos.count; i++) {
        const y = tPos.getY(i) + 0.825;
        const flare = y < 0.35 ? (1.0 + Math.pow((0.35 - y) / 0.35, 2.0) * 0.42) : 1.0;
        const bendX = Math.sin((y / 1.65) * Math.PI * 0.6) * 0.06;
        tPos.setXYZ(i, tPos.getX(i) * flare + bendX, y, tPos.getZ(i) * flare);
      }
      trunkGeo.computeVertexNormals();

      const tierSpecs = [
        { yBase: 0.72, height: 1.22, topR: 0.16, botR: 1.24 },
        { yBase: 1.48, height: 1.12, topR: 0.13, botR: 0.98 },
        { yBase: 2.18, height: 0.98, topR: 0.10, botR: 0.72 },
        { yBase: 2.82, height: 0.92, topR: 0.02, botR: 0.44 }
      ];

      const tierGeos = [];
      const radSegs = 14;
      const hSegs = 3;

      tierSpecs.forEach((ts, tierIdx) => {
        const g = new THREE.CylinderGeometry(ts.topR, ts.botR, ts.height, radSegs, hSegs, true);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const vx = p.getX(i);
          const vy = p.getY(i);
          const vz = p.getZ(i);
          const normH = (vy + ts.height * 0.5) / ts.height;
          const theta = Math.atan2(vz, vx);
          const rHoriz = Math.hypot(vx, vz);

          if (rHoriz > 0.001) {
            const lobe = 1.0 + 0.18 * Math.sin(7.0 * theta + tierIdx * 2.1) + 0.10 * Math.cos(11.0 * theta - tierIdx * 1.4);
            const bellFlare = 1.0 + Math.pow(1.0 - normH, 2.2) * 0.18;
            const branchDroop = (1.0 - normH) * (lobe - 1.0) * 0.36;
            const scaleR = lobe * bellFlare;
            p.setXYZ(
              i,
              vx * scaleR + 0.05,
              ts.yBase + normH * ts.height - branchDroop,
              vz * scaleR
            );
          } else {
            p.setY(i, ts.yBase + normH * ts.height);
          }
        }
        g.computeVertexNormals();
        tierGeos.push(g);
      });

      return {
        trunkGeo,
        foliageGeo: mergeBufferGeometriesSimple(tierGeos, true)
      };
    }

    /**
     * 樹種B：TubeGeometry による曲がり主幹＋二股枝 ＆ IcosahedronGeometry(1,3) ベースの3D FBM変形4房クラウン樹冠
     */
    _buildGnarledCanopyTreeGeometries() {
      const trunkParts = [];
      const mainCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.0, 0.0, 0.0),
        new THREE.Vector3(0.08, 0.65, -0.04),
        new THREE.Vector3(-0.10, 1.35, 0.06),
        new THREE.Vector3(-0.24, 1.98, 0.02)
      ]);
      const mainTrunk = new THREE.TubeGeometry(mainCurve, 8, 0.19, 6, false);
      const mp = mainTrunk.attributes.position;
      for (let i = 0; i < mp.count; i++) {
        const y = mp.getY(i);
        const t = clamp(y / 2.0, 0.0, 1.0);
        const center = mainCurve.getPoint(t);
        const taper = (1.35 - t * 0.68);
        mp.setXYZ(
          i,
          center.x + (mp.getX(i) - center.x) * taper,
          y,
          center.z + (mp.getZ(i) - center.z) * taper
        );
      }
      mainTrunk.computeVertexNormals();
      trunkParts.push(mainTrunk);

      const branchCurveA = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.06, 1.22, 0.04),
        new THREE.Vector3(0.32, 1.65, 0.12),
        new THREE.Vector3(0.58, 2.02, 0.18)
      ]);
      trunkParts.push(new THREE.TubeGeometry(branchCurveA, 5, 0.085, 5, false));

      const branchCurveB = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.14, 1.48, 0.04),
        new THREE.Vector3(-0.42, 1.85, -0.22),
        new THREE.Vector3(-0.56, 2.18, -0.32)
      ]);
      trunkParts.push(new THREE.TubeGeometry(branchCurveB, 5, 0.075, 5, false));

      const crownSpecs = [
        { x: -0.24, y: 2.35, z: 0.02, rx: 0.96, ry: 0.72, rz: 0.92, seed: 1.3, detail: 2 },
        { x: 0.56, y: 2.15, z: 0.18, rx: 0.78, ry: 0.58, rz: 0.76, seed: 4.7, detail: 1 },
        { x: -0.54, y: 2.28, z: -0.30, rx: 0.74, ry: 0.56, rz: 0.72, seed: 8.2, detail: 1 },
        { x: 0.08, y: 2.78, z: -0.06, rx: 0.72, ry: 0.54, rz: 0.70, seed: 12.6, detail: 1 }
      ];
      const crownParts = [];
      crownSpecs.forEach((cs) => {
        const g = new THREE.IcosahedronGeometry(1.0, cs.detail);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const vx = p.getX(i);
          const vy = p.getY(i);
          const vz = p.getZ(i);
          const disp = 1.0 + (fbm3D(vx * 2.1 + cs.seed, vy * 2.1 + cs.seed, vz * 2.1, 3) - 0.5) * 0.46;
          p.setXYZ(
            i,
            cs.x + vx * cs.rx * disp,
            cs.y + vy * cs.ry * disp,
            cs.z + vz * cs.rz * disp
          );
        }
        g.computeVertexNormals();
        crownParts.push(g);
      });

      return {
        trunkGeo: mergeBufferGeometriesSimple(trunkParts, true),
        foliageGeo: mergeBufferGeometriesSimple(crownParts, true)
      };
    }

    /**
     * 樹種C：放射状にしなる6枚のシダ葉房＋丸みのある低木コア
     */
    _buildForestShrubGeometry() {
      const parts = [];
      [
        { x: 0.0, y: 0.28, z: 0.0, rx: 0.42, ry: 0.30, rz: 0.40, s: 2.1 },
        { x: 0.16, y: 0.24, z: -0.12, rx: 0.32, ry: 0.24, rz: 0.32, s: 6.4 }
      ].forEach((b) => {
        const g = new THREE.IcosahedronGeometry(1.0, 1);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const vx = p.getX(i);
          const vy = p.getY(i);
          const vz = p.getZ(i);
          const disp = 1.0 + (fbm3D(vx * 2.4 + b.s, vy * 2.4, vz * 2.4 + b.s, 2) - 0.5) * 0.42;
          p.setXYZ(i, b.x + vx * b.rx * disp, Math.max(0.02, b.y + vy * b.ry * disp), b.z + vz * b.rz * disp);
        }
        g.computeVertexNormals();
        parts.push(g);
      });

      for (let f = 0; f < 6; f++) {
        const ang = (f / 6) * Math.PI * 2 + (f % 2) * 0.18;
        const frond = new THREE.PlaneGeometry(0.22, 0.68, 1, 2);
        const fp = frond.attributes.position;
        for (let i = 0; i < fp.count; i++) {
          const lx = fp.getX(i);
          const ly = fp.getY(i) + 0.34;
          const t = ly / 0.68;
          const taper = Math.sin(Math.pow(t, 0.65) * Math.PI);
          const outR = 0.08 + t * 0.58;
          const archY = 0.08 + Math.sin(t * Math.PI * 0.78) * 0.38;
          const wx = Math.cos(ang) * outR - Math.sin(ang) * (lx * taper);
          const wz = Math.sin(ang) * outR + Math.cos(ang) * (lx * taper);
          fp.setXYZ(i, wx, archY, wz);
        }
        frond.computeVertexNormals();
        parts.push(frond);
      }

      return mergeBufferGeometriesSimple(parts, true);
    }

    _buildSculptedBoulderGeometry(seed, rx, ry, rz, detailLevel) {
      const geo = new THREE.IcosahedronGeometry(0.45, detailLevel || 2);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const n = fbm3D(vx * 2.6 + seed, vy * 2.6 + seed * 0.7, vz * 2.6 - seed, 3);
        const ridge = 1.0 - Math.abs(noise3D(vx * 3.2 + seed, vy * 3.2, vz * 3.2) * 2.0 - 1.0);
        const scale = 0.78 + n * 0.36 + ridge * 0.16;
        const flatBottom = vy < -0.15 ? 0.68 : 1.0;
        pos.setXYZ(i, vx * rx * scale, vy * ry * scale * flatBottom, vz * rz * scale);
      }
      geo.computeVertexNormals();
      return geo;
    }

    _generateBoulderPlacements(totalCount) {
      const list = [];
      // 第1層：画面左下隅・右下隅の前景フレーミング岩塊（10個）
      for (let i = 0; i < 10; i++) {
        const side = i < 5 ? -1 : 1;
        const k = i % 5;
        const bx = side * (6.2 + k * 0.45 + hash2(i, 501) * 0.25);
        const bz = 4.35 + (k % 3) * 0.42 + hash2(i, 509) * 0.28;
        const gy = this.getTerrainHeight(bx, bz);
        list.push({
          x: bx,
          y: gy + 0.12,
          z: bz,
          sx: 1.15 + (k % 3) * 0.38,
          sy: 0.85 + (k % 2) * 0.35,
          sz: 1.05 + ((k + 1) % 3) * 0.32,
          rx: hash2(i, 521) * 0.4,
          ry: hash2(i, 523) * Math.PI * 2,
          rz: hash2(i, 541) * 0.4,
          isWet: false,
          tone: hash2(i, 547)
        });
      }

      // 蛇行渓流の水際・水中半没ゴロタ石（58個）
      for (let i = 10; i < 68; i++) {
        const k = i - 10;
        let bx = -17.5 + (k / 57) * 35.0 + (hash2(i, 557) - 0.5) * 0.65;
        if (Math.abs(bx - 0.05) < 0.95) {
          bx += bx < 0.05 ? -1.05 : 1.05;
        }
        const sp = getStreamProfileAtX(bx);
        const isInStream = (k % 4 === 0);
        const side = (k % 2 === 0) ? -1 : 1;
        const offset = isInStream
          ? (hash2(i, 563) - 0.5) * sp.halfWidth * 1.15
          : side * (sp.halfWidth - 0.16 + hash2(i, 569) * 0.52);
        const bz = sp.centerZ + offset;
        const gy = this.getTerrainHeight(bx, bz);
        const sc = 0.52 + hash2(i, 571) * 0.86;
        list.push({
          x: bx,
          y: gy + 0.07 * sc,
          z: bz,
          sx: sc * (0.85 + hash2(i, 577) * 0.4),
          sy: sc * (0.65 + hash2(i, 587) * 0.4),
          sz: sc * (0.85 + hash2(i, 593) * 0.4),
          rx: (hash2(i, 599) - 0.5) * 0.5,
          ry: hash2(i, 601) * Math.PI * 2,
          rz: (hash2(i, 607) - 0.5) * 0.5,
          isWet: true,
          tone: hash2(i, 613)
        });
      }

      // 山裾・林縁の苔岩（28個）
      for (let i = 68; i < totalCount; i++) {
        const k = i - 68;
        const ang = (k / 28) * Math.PI * 1.26 - Math.PI * 1.13;
        const rad = 6.9 + (k % 4) * 1.15 + hash2(i, 617) * 0.6;
        const bx = Math.cos(ang) * rad * 1.14;
        const bz = Math.sin(ang) * rad * 0.68 - 1.1;
        const gy = this.getTerrainHeight(bx, bz);
        const sc = 0.68 + hash2(i, 619) * 0.88;
        list.push({
          x: bx,
          y: gy + 0.09 * sc,
          z: bz,
          sx: sc * (0.85 + hash2(i, 631) * 0.4),
          sy: sc * (0.72 + hash2(i, 641) * 0.4),
          sz: sc * (0.85 + hash2(i, 643) * 0.4),
          rx: (hash2(i, 647) - 0.5) * 0.4,
          ry: hash2(i, 653) * Math.PI * 2,
          rz: (hash2(i, 659) - 0.5) * 0.4,
          isWet: false,
          tone: hash2(i, 661)
        });
      }

      return list;
    }

    _buildCurvedGrassTuftGeometry() {
      const blades = [];
      const bladeCount = 6;
      for (let b = 0; b < bladeCount; b++) {
        const az = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.28;
        const h = 0.26 + (b % 3) * 0.12;
        const lean = 0.14 + (b % 2) * 0.09;
        const baseHalfW = 0.0225;
        const tipHalfW = 0.003;
        const segs = 2;

        const pos = [];
        const uv = [];
        const idx = [];

        for (let s = 0; s <= segs; s++) {
          const t = s / segs;
          const hw = baseHalfW * (1.0 - t) + tipHalfW * t;
          const bendR = 0.02 + Math.pow(t, 1.75) * lean;
          const wy = Math.sin(t * Math.PI * 0.52) * h;

          const cx = Math.cos(az) * bendR;
          const cz = Math.sin(az) * bendR;
          const px = -Math.sin(az) * hw;
          const pz = Math.cos(az) * hw;

          pos.push(cx - px, wy, cz - pz);
          pos.push(cx + px, wy, cz + pz);
          uv.push(0.2, t, 0.8, t);

          if (s < segs) {
            const k = s * 2;
            idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
          }
        }

        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        blades.push(g);
      }
      return mergeBufferGeometriesSimple(blades, true);
    }

    // -------------------------------------------------------------------------
    // 鍛鉄S字スクロール腕木・六角二段反り傘・ガラスホヤの広場街灯2基（素材別一括結合で5ドローコール）
    // -------------------------------------------------------------------------
    _setupLanterns() {
      const positions = [
        { x: -5.45, z: 0.95, dir: 1 },
        { x: 5.35, z: 0.95, dir: -1 }
      ];

      const plinthGeos = [];
      const postGeos = [];
      const ironGeos = [];
      const globeGeos = [];
      const flameGeos = [];

      positions.forEach((lp) => {
        const gy = this.getTerrainHeight(lp.x, lp.z);
        this._queueStaticContactAO(lp.x, lp.z, 0.72, 0.72);

        const plinthProfile = [
          new THREE.Vector2(0.0, 0.0),
          new THREE.Vector2(0.28, 0.0),
          new THREE.Vector2(0.26, 0.16),
          new THREE.Vector2(0.19, 0.24),
          new THREE.Vector2(0.18, 0.28),
          new THREE.Vector2(0.0, 0.28)
        ];
        const plGeo = new THREE.LatheGeometry(plinthProfile, 8);
        plGeo.translate(lp.x, gy, lp.z);
        plinthGeos.push(plGeo);

        const pGeo = new THREE.CylinderGeometry(0.085, 0.125, 2.15, 4);
        pGeo.rotateY(Math.PI * 0.25);
        pGeo.translate(lp.x, gy + 1.335, lp.z);
        postGeos.push(pGeo);

        const d = lp.dir;
        const armCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(lp.x + d * 0.06, gy + 2.05, lp.z),
          new THREE.Vector3(lp.x + d * 0.24, gy + 2.34, lp.z),
          new THREE.Vector3(lp.x + d * 0.50, gy + 2.38, lp.z),
          new THREE.Vector3(lp.x + d * 0.62, gy + 2.24, lp.z)
        ]);
        ironGeos.push(new THREE.TubeGeometry(armCurve, 10, 0.026, 6, false));

        const scrollCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(lp.x + d * 0.07, gy + 1.82, lp.z),
          new THREE.Vector3(lp.x + d * 0.26, gy + 1.96, lp.z),
          new THREE.Vector3(lp.x + d * 0.36, gy + 2.18, lp.z),
          new THREE.Vector3(lp.x + d * 0.25, gy + 2.26, lp.z)
        ]);
        ironGeos.push(new THREE.TubeGeometry(scrollCurve, 8, 0.018, 6, false));

        const postCap = new THREE.ConeGeometry(0.13, 0.14, 4);
        postCap.rotateY(Math.PI * 0.25);
        postCap.translate(lp.x, gy + 2.46, lp.z);
        ironGeos.push(postCap);

        const lx = lp.x + d * 0.62;
        const hoodProfile = [
          new THREE.Vector2(0.24, 2.10),
          new THREE.Vector2(0.21, 2.13),
          new THREE.Vector2(0.12, 2.21),
          new THREE.Vector2(0.14, 2.23),
          new THREE.Vector2(0.04, 2.30),
          new THREE.Vector2(0.05, 2.33),
          new THREE.Vector2(0.0, 2.37)
        ];
        const hoodGeo = new THREE.LatheGeometry(hoodProfile, 6);
        hoodGeo.translate(lx, gy, lp.z);
        ironGeos.push(hoodGeo);

        const trayGeo = new THREE.CylinderGeometry(0.11, 0.07, 0.06, 6);
        trayGeo.translate(lx, gy + 1.78, lp.z);
        ironGeos.push(trayGeo);

        for (let b = 0; b < 4; b++) {
          const ba = (b / 4) * Math.PI * 2 + Math.PI * 0.25;
          const barCurve = new THREE.LineCurve3(
            new THREE.Vector3(lx + Math.cos(ba) * 0.10, gy + 1.80, lp.z + Math.sin(ba) * 0.10),
            new THREE.Vector3(lx + Math.cos(ba) * 0.17, gy + 2.10, lp.z + Math.sin(ba) * 0.17)
          );
          ironGeos.push(new THREE.TubeGeometry(barCurve, 2, 0.011, 5, false));
        }

        const globeProfile = [
          new THREE.Vector2(0.01, 1.80),
          new THREE.Vector2(0.095, 1.82),
          new THREE.Vector2(0.155, 1.96),
          new THREE.Vector2(0.165, 2.09),
          new THREE.Vector2(0.01, 2.10)
        ];
        const glGeo = new THREE.LatheGeometry(globeProfile, 14);
        glGeo.translate(lx, gy, lp.z);
        globeGeos.push(glGeo);

        const flGeo = new THREE.SphereGeometry(0.055, 8, 6);
        flGeo.scale(0.8, 1.45, 0.8);
        flGeo.translate(lx, gy + 1.95, lp.z);
        flameGeos.push(flGeo);

        const light = new THREE.PointLight(0xffa940, 1.15, 9.2, 2);
        light.position.set(lx, gy + 1.92, lp.z + 0.22);
        this.scene.add(light);
      });

      const mPlinth = new THREE.Mesh(mergeBufferGeometriesSimple(plinthGeos, true), this.materials.naturalStonePropMat);
      mPlinth.castShadow = true;
      mPlinth.receiveShadow = true;

      const mPost = new THREE.Mesh(mergeBufferGeometriesSimple(postGeos, true), this.materials.timberWoodMat);
      mPost.castShadow = true;
      mPost.receiveShadow = true;

      const mIron = new THREE.Mesh(mergeBufferGeometriesSimple(ironGeos, true), this.materials.wroughtIronMat);
      mIron.castShadow = true;

      const mGlobe = new THREE.Mesh(mergeBufferGeometriesSimple(globeGeos, true), this.materials.warmLanternGlassMat);
      const mFlame = new THREE.Mesh(
        mergeBufferGeometriesSimple(flameGeos, true),
        new THREE.MeshBasicMaterial({ color: 0xfff6cc, fog: false })
      );

      this.scene.add(mPlinth, mPost, mIron, mGlobe, mFlame);
    }

    // -------------------------------------------------------------------------
    // インタラクション・パーティクル・毎フレーム描画更新
    // -------------------------------------------------------------------------
    spawnCelebrationBurst(worldPos, count) {
      let spawned = 0;
      const target = count || 12;
      for (let i = 0; i < this.burstParticles.length && spawned < target; i++) {
        const bp = this.burstParticles[i];
        if (bp.life <= 0) {
          bp.life = bp.maxLife;
          bp.pos.set(worldPos.x, worldPos.y, worldPos.z);
          const a = (spawned / target) * Math.PI * 2;
          const spd = 2.1 + (spawned % 3) * 0.85;
          bp.vel.set(Math.cos(a) * spd, 1.7 + (spawned % 4) * 0.65, Math.sin(a) * spd * 0.7 + 0.75);
          spawned++;
        }
      }
    }

    screenToAmbushWorld(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      this.raycaster.setFromCamera({ x: nx, y: ny }, this.camera);
      const hit = new THREE.Vector3();
      const ok = this.raycaster.ray.intersectPlane(this.interactionPlane, hit);
      if (!ok) {
        return { x: nx * 5.2, y: 1.8 + ny * 2.0, z: 1.92 };
      }
      return { x: hit.x, y: hit.y, z: hit.z };
    }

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

    syncJarStars(jarStarRecords) {
      const capped = Math.min(48, jarStarRecords.length);
      while (this.jarStarStates.length < capped) {
        const rec = jarStarRecords[this.jarStarStates.length];
        this.jarStarStates.push({
          x: rec.localOffset.x,
          y: rec.localOffset.y,
          z: rec.localOffset.z,
          rx: 0.25 * (rec.index % 3),
          ry: rec.rotY,
          rz: 0.2 * (rec.index % 2),
          popScale: 0.05
        });
        this.jarBounceTimer = 0.42;
      }
      if (jarStarRecords.length === 0 && this.jarStarStates.length > 0) {
        this.jarStarStates = [];
      }
      this.jarStarsInst.count = this.jarStarStates.length;
      this.jarStarsInst.visible = this.jarStarStates.length > 0;
      this.jarInnerLight.intensity = Math.min(2.25, 0.22 + jarStarRecords.length * 0.16);
    }

    resize(width, height) {
      this.width = Math.max(1, width);
      this.height = Math.max(1, height);
      this.renderer.setSize(this.width, this.height, false);
      this.camera.aspect = this.width / this.height;
      this.camera.updateProjectionMatrix();
    }

    updateAndRender(sim, dt) {
      const safeDt = Math.max(0.001, Math.min(0.05, dt));
      this.elapsedTime += safeDt;
      const t = this.elapsedTime;
      const dummy = this._dummyObj;

      // 1. 渓流水面法線スクロール＆谷霧のたなびき
      if (this.textures.waterRipple && this.textures.waterRipple.map) {
        this.textures.waterRipple.map.offset.x = (t * 0.055) % 1;
        this.textures.waterRipple.map.offset.y = Math.sin(t * 0.35) * 0.03;
        this.textures.waterRipple.normalMap.offset.set((t * 0.065) % 1, (t * 0.018) % 1);
      }
      if (this.shoreRippleMat) {
        this.shoreRippleMat.opacity = 0.17 + Math.sin(t * 2.4) * 0.05;
      }
      if (this.valleyMistMeshes) {
        for (let i = 0; i < this.valleyMistMeshes.length; i++) {
          const vm = this.valleyMistMeshes[i];
          vm.position.x = vm.userData.baseX + Math.sin(t * vm.userData.speed + i * 1.7) * 2.2;
        }
      }

      // 2. 山の段階変形時のバウンス＆山腹「通気明かり取り煙突」の進行度連動点灯
      if (this.mountainBodyRoot) {
        if (sim.stageMorphTimer > 0) {
          const p = sim.stageMorphTimer / 1.1;
          const wobble = Math.sin(p * Math.PI * 5) * p * 0.11;
          this.mountainBodyRoot.scale.set(1 + wobble, 1 - wobble * 0.8, 1 + wobble * 0.45);
        } else {
          this.mountainBodyRoot.scale.set(1, 1, 1);
        }
      }

      const s = sim.star;
      const inTunnel = s.phase === 'INSIDE_TUNNEL';
      const tunnelProg = s.tunnelProgress || 0;

      for (let i = 0; i < this.skylightVents.length; i++) {
        const sv = this.skylightVents[i];
        let glow = 0.20;
        if (inTunnel && sv.exitId === s.targetExitId) {
          const wave = Math.sin(clamp(tunnelProg, 0.0, 1.0) * Math.PI);
          glow = 0.45 + wave * 1.95;
        }
        sv.windowMat.emissiveIntensity += (glow - sv.windowMat.emissiveIntensity) * Math.min(1, safeDt * 14);
      }

      // 3. 金の輪アクター（待機ドック中は scale=0.82 & 後傾 -0.36rad で控えめに収まる）
      this.ringActor.position.set(sim.ring.pos.x, sim.ring.pos.y, sim.ring.pos.z);

      const targetBaseScale = sim.ring.mode === 'DOCKED_ON_STAND' ? 0.82 : 1.0;
      this._ringVisualScale += (targetBaseScale - this._ringVisualScale) * Math.min(1, safeDt * 12);

      let animScaleMult = 1.0;
      if (sim.ring.captureAnimTimer > 0) {
        const cp = sim.ring.captureAnimTimer / 0.45;
        animScaleMult = 1.0 + Math.sin(cp * Math.PI * 3) * 0.20 * cp;
      } else if (sim.ring.mode === 'AMBUSH_LOCKED') {
        animScaleMult = 1.03 + Math.sin(t * 4.5) * 0.02;
      }
      this.ringActor.scale.setScalar(this._ringVisualScale * animScaleMult);

      const targetTiltX = sim.ring.mode === 'DOCKED_ON_STAND' ? -0.36 : 0.0;
      this._ringVisualTiltX += (targetTiltX - this._ringVisualTiltX) * Math.min(1, safeDt * 12);
      this.ringActor.rotation.x = this._ringVisualTiltX;

      if (sim.ring.missWobbleTimer > 0) {
        const wp = sim.ring.missWobbleTimer / 0.55;
        this.ringActor.rotation.z = Math.sin(wp * Math.PI * 7) * 0.26 * wp;
        this.ringActor.rotation.y = Math.sin(wp * Math.PI * 5) * 0.20 * wp;
      } else if (sim.ring.mode === 'DOCKED_ON_STAND') {
        this.ringActor.rotation.z = Math.sin(t * 2.0) * 0.04;
        this.ringActor.rotation.y = 0.24;
      } else {
        this.ringActor.rotation.z *= 0.85;
        this.ringActor.rotation.y = -sim.ring.pos.x * 0.045;
      }
      this.ringAuraMat.opacity = sim.ring.mode === 'AMBUSH_LOCKED'
        ? (0.22 + Math.sin(t * 6) * 0.05)
        : 0.06;

      // 金の輪の動的接地シャドウ（地形高追従＋高さに応じた半径・濃さ変化）
      if (this.ringGroundShadowMesh) {
        const rx = sim.ring.pos.x;
        const rz = sim.ring.pos.z;
        const groundY = this.getTerrainHeight(rx, rz);
        const hAbove = Math.max(0.0, sim.ring.pos.y - groundY);
        const shRadius = 0.75 + hAbove * 0.18;
        const shStrength = Math.max(0.18, 0.74 - hAbove * 0.15);

        const sGeo = this.ringGroundShadowMesh.geometry;
        const sPos = sGeo.attributes.position;
        const cols = 4;
        for (let iz = 0; iz < cols; iz++) {
          const nz = (iz / (cols - 1)) * 2.0 - 1.0;
          for (let ix = 0; ix < cols; ix++) {
            const nx = (ix / (cols - 1)) * 2.0 - 1.0;
            const wx = rx + nx * shRadius;
            const wz = rz + nz * shRadius * 0.65;
            const wy = this.getTerrainHeight(wx, wz) + 0.026;
            sPos.setXYZ(iz * cols + ix, wx, wy, wz);
          }
        }
        sPos.needsUpdate = true;
        this.ringShadowMat.opacity = shStrength;
      }

      this.standHaloMesh.visible = sim.standHaloActive;
      if (sim.standHaloActive) {
        this.standHaloMesh.scale.setScalar(1.0 + Math.sin(t * 4.0) * 0.09);
      }

      // 4. 各トンネル出口の「3層光予告」「支保工リレー発光」「金の輪の飾り」「空振りポヨン輪」更新
      for (let i = 0; i < this.exitPortalVisuals.length && i < sim.exits.length; i++) {
        const pv = this.exitPortalVisuals[i];
        const ex = sim.exits[i];

        this._syncPortalOrnaments(pv, ex.ornamentCount);
        if (pv.ornamentStates.length > 0) {
          for (let k = 0; k < pv.ornamentStates.length; k++) {
            const os = pv.ornamentStates[k];
            if (os.popScale < 1) {
              os.popScale = Math.min(1, os.popScale + safeDt * 5.2);
            }
            const sc = os.popScale < 1 ? os.popScale * 1.15 : 1.0;
            dummy.position.set(os.x, os.y, os.z);
            dummy.rotation.set(0, 0, os.rotZ);
            dummy.scale.setScalar(sc);
            dummy.updateMatrix();
            pv.ornamentRingsInst.setMatrixAt(k, dummy.matrix);
            pv.ornamentGemsInst.setMatrixAt(k, dummy.matrix);
          }
          pv.ornamentRingsInst.instanceMatrix.needsUpdate = true;
          pv.ornamentGemsInst.instanceMatrix.needsUpdate = true;
        }

        const isActiveTargetInTunnel = inTunnel && s.targetExitId === ex.id;
        if (pv.ribGlowMats && pv.ribGlowMats.length > 0) {
          const ribCount = pv.ribGlowMats.length;
          for (let r = 0; r < ribCount; r++) {
            const ribProgPos = 0.92 - (r / Math.max(1, ribCount - 1)) * 0.50;
            let ribInten = 0.08;
            let ribOp = 0.24;
            if (isActiveTargetInTunnel && tunnelProg >= ribProgPos - 0.18) {
              const reach = clamp((tunnelProg - (ribProgPos - 0.18)) / 0.22, 0.0, 1.0);
              ribInten = 0.15 + reach * 1.85;
              ribOp = 0.30 + reach * 0.62;
            }
            pv.ribGlowMats[r].emissiveIntensity = ribInten;
            pv.ribGlowMats[r].opacity = ribOp;
          }
        }

        if (ex.premonitionActive) {
          const pulse = 0.78 + 0.22 * Math.sin(t * 20);
          const inten = ex.premonitionIntensity * pulse;

          pv.premonitionLight.intensity = 3.6 * inten + 0.8;
          pv.boreMat.emissiveIntensity = 0.78 * inten + 0.16;
          pv.glowCoreMat.emissiveIntensity = 1.65 * inten + 0.45;
          pv.glowCoreMat.opacity = Math.min(0.95, 0.45 + inten * 0.5);

          if (pv.spillBeamMesh) {
            pv.spillBeamMesh.visible = true;
            pv.spillBeamMat.opacity = Math.min(0.58, 0.14 + ex.premonitionIntensity * 0.44) * pulse;
            pv.spillBeamMesh.scale.set(1.0, 1.0, 0.85 + ex.premonitionIntensity * 0.25);
          }

          if (pv.floorSpillMesh) {
            pv.floorSpillMesh.visible = true;
            pv.floorSpillMat.opacity = Math.min(0.66, 0.18 + ex.premonitionIntensity * 0.48) * pulse;
          }

          if (pv.dustMoteInst) {
            pv.dustMoteInst.visible = true;
            for (let m = 0; m < pv.dustMoteSpecs.length; m++) {
              const dm = pv.dustMoteSpecs[m];
              const cyc = fract(t * 1.85 + dm.phaseOffset);
              dummy.position.set(
                dm.laneX * (0.75 + cyc * 0.65),
                dm.laneY + Math.sin(cyc * Math.PI) * 0.18,
                -1.35 + cyc * 3.15
              );
              dummy.rotation.set(0, t * 5.0 + m, 0);
              const mScale = Math.max(0.05, Math.sin(cyc * Math.PI) * (0.7 + ex.premonitionIntensity * 0.55));
              dummy.scale.setScalar(mScale);
              dummy.updateMatrix();
              pv.dustMoteInst.setMatrixAt(m, dummy.matrix);
            }
            pv.dustMoteInst.instanceMatrix.needsUpdate = true;
          }

          pv.group.scale.set(
            1.0 + Math.sin(t * 28) * 0.018 * ex.premonitionIntensity,
            1.0 - Math.sin(t * 28) * 0.015 * ex.premonitionIntensity,
            1.0
          );
        } else {
          pv.premonitionLight.intensity *= 0.82;
          pv.boreMat.emissiveIntensity = 0.05;
          pv.glowCoreMat.emissiveIntensity = 0.10;
          pv.glowCoreMat.opacity = 0.22;
          if (pv.spillBeamMesh) {
            pv.spillBeamMat.opacity *= 0.78;
            if (pv.spillBeamMat.opacity < 0.01) pv.spillBeamMesh.visible = false;
          }
          if (pv.floorSpillMesh) {
            pv.floorSpillMat.opacity *= 0.78;
            if (pv.floorSpillMat.opacity < 0.01) pv.floorSpillMesh.visible = false;
          }
          if (pv.dustMoteInst) {
            pv.dustMoteInst.visible = false;
          }
          pv.group.scale.setScalar(1.0);
        }

        if (pv.ambushGuideRing) {
          const isSnappedHere = sim.ring.mode === 'AMBUSH_LOCKED' && sim.ring.snappedExitId === ex.id;
          pv.ambushGuideRing.visible = !isSnappedHere;
          pv.ambushGuideRing.scale.setScalar(1 + Math.sin(t * 3.2 + i) * 0.035);
        }

        if (pv.missBoingRing) {
          if (ex.missBoingTimer > 0) {
            pv.missBoingRing.visible = true;
            const bp = 1 - (ex.missBoingTimer / 0.65);
            pv.missBoingRing.scale.setScalar(0.85 + bp * 1.32);
            pv.missBoingRing.material.opacity = (1 - bp) * 0.82;
          } else {
            pv.missBoingRing.visible = false;
          }
        }
      }

      // 5. 主役3D星と速度連動3Dトレイル更新（単一 InstancedMesh）
      this.starActor.visible = s.visibleOutside;
      if (s.visibleOutside) {
        this.starActor.position.set(s.pos.x, s.pos.y, s.pos.z);
        this.heroStarMesh.rotation.z += safeDt * (1.8 + s.speed * 0.35);
        this.heroStarMesh.rotation.y = Math.sin(t * 4.0) * 0.24;
        const squash = 1 + Math.sin(t * 10) * 0.055;
        this.heroStarMesh.scale.set(squash, 2 - squash, 1);

        this.trailHistory.unshift({ x: s.pos.x, y: s.pos.y, z: s.pos.z });
        if (this.trailHistory.length > 28) {
          this.trailHistory.pop();
        }
      } else if (this.trailHistory.length > 0) {
        this.trailHistory.pop();
      }

      const speedFactor = Math.min(2.0, s.speed / 4.65);
      let activeTrailCount = 0;
      if (s.visibleOutside) {
        for (let i = 0; i < this.trailMaxCount; i++) {
          const histIdx = Math.min(this.trailHistory.length - 1, (i + 1) * 2);
          if (histIdx >= 0 && i * 2 < this.trailHistory.length) {
            const hp = this.trailHistory[histIdx];
            const sc = Math.max(0.14, (1 - i / this.trailMaxCount) * 0.82 * Math.min(1.32, 0.75 + speedFactor * 0.3));
            dummy.position.set(hp.x, hp.y, hp.z);
            dummy.rotation.set(0, t * 4.0 + i * 0.5, 0);
            dummy.scale.setScalar(sc);
            dummy.updateMatrix();
            this.trailInstMesh.setMatrixAt(activeTrailCount, dummy.matrix);
            activeTrailCount++;
          }
        }
      }
      this.trailInstMesh.count = activeTrailCount;
      this.trailInstMesh.visible = activeTrailCount > 0;
      if (activeTrailCount > 0) {
        this.trailInstMesh.instanceMatrix.needsUpdate = true;
      }

      // 6. ガラス瓶内の蓄積星アニメーション更新（単一 InstancedMesh）
      this.syncJarStars(sim.jarStars);
      if (this.jarStarStates.length > 0) {
        for (let i = 0; i < this.jarStarStates.length; i++) {
          const js = this.jarStarStates[i];
          if (js.popScale < 1) {
            js.popScale = Math.min(1, js.popScale + safeDt * 5.0);
          }
          js.ry += safeDt * (0.6 + (i % 3) * 0.25);
          dummy.position.set(js.x, js.y, js.z);
          dummy.rotation.set(js.rx, js.ry, js.rz);
          dummy.scale.setScalar(js.popScale);
          dummy.updateMatrix();
          this.jarStarsInst.setMatrixAt(i, dummy.matrix);
        }
        this.jarStarsInst.instanceMatrix.needsUpdate = true;
      }

      if (this.jarBounceTimer > 0) {
        this.jarBounceTimer = Math.max(0, this.jarBounceTimer - safeDt);
        const jp = this.jarBounceTimer / 0.42;
        const jb = Math.sin(jp * Math.PI * 3) * 0.11 * jp;
        this.glassJarGroup.scale.set(1 + jb, 1 - jb * 0.8, 1 + jb);
      } else {
        this.glassJarGroup.scale.set(1, 1, 1);
      }

      // 7. スパークルバースト粒子の物理更新（単一 InstancedMesh）
      let activeBursts = 0;
      for (let i = 0; i < this.burstParticles.length; i++) {
        const bp = this.burstParticles[i];
        if (bp.life > 0) {
          bp.life -= safeDt;
          if (bp.life > 0) {
            bp.vel.y -= 6.5 * safeDt;
            bp.pos.addScaledVector(bp.vel, safeDt);
            bp.rotX += safeDt * 7;
            bp.rotY += safeDt * 9;
            dummy.position.copy(bp.pos);
            dummy.rotation.set(bp.rotX, bp.rotY, 0);
            dummy.scale.setScalar(Math.max(0.1, bp.life / bp.maxLife));
            dummy.updateMatrix();
            this.burstInstMesh.setMatrixAt(activeBursts, dummy.matrix);
            activeBursts++;
          }
        }
      }
      this.burstInstMesh.count = activeBursts;
      this.burstInstMesh.visible = activeBursts > 0;
      if (activeBursts > 0) {
        this.burstInstMesh.instanceMatrix.needsUpdate = true;
      }

      // 8. 適正距離へ約20%接近したダイナミック透視投影カメラ（1194×834時に約13.3m）
      const aspect = Math.max(0.35, this.width / Math.max(1, this.height));
      const vFovRad = (this.camera.fov * Math.PI) / 180;
      const hTan = Math.max(0.14, Math.tan(vFovRad * 0.5) * aspect);
      const responsiveRadius = Math.max(11.8, (2.10 + 5.65 / hTan) / 0.95);
      this.scene.fog.density = Math.min(0.0135, 0.176 / responsiveRadius);

      const yaw = sim.cameraFocus.orbitYaw + sim.cameraFocus.offsetX * 0.058;
      const pitch = 0.28 + sim.cameraFocus.orbitPitch + sim.cameraFocus.offsetY * 0.032;
      const radius = responsiveRadius + sim.cameraFocus.offsetZ;

      const starInfluenceX = s.visibleOutside ? Math.max(-0.75, Math.min(0.75, s.pos.x * 0.07)) : 0;
      const targetCamX = Math.sin(yaw) * radius + sim.cameraFocus.offsetX * 0.46 + starInfluenceX;
      const targetCamY = Math.max(2.35, Math.sin(pitch) * radius + 1.15);
      const targetCamZ = Math.cos(yaw) * Math.cos(pitch) * radius + 0.35;

      const camFollow = Math.min(1, safeDt * 4.8);
      this.cameraState.pos.x += (targetCamX - this.cameraState.pos.x) * camFollow;
      this.cameraState.pos.y += (targetCamY - this.cameraState.pos.y) * camFollow;
      this.cameraState.pos.z += (targetCamZ - this.cameraState.pos.z) * camFollow;

      const targetLookX = sim.cameraFocus.offsetX * 0.22 + starInfluenceX * 0.35;
      const targetLookY = 2.12 + sim.cameraFocus.offsetY * 0.14;
      this.cameraState.look.x += (targetLookX - this.cameraState.look.x) * camFollow;
      this.cameraState.look.y += (targetLookY - this.cameraState.look.y) * camFollow;
      this.cameraState.look.z = 0.05;

      this.camera.position.copy(this.cameraState.pos);
      this.camera.lookAt(this.cameraState.look);

      this.renderer.render(this.scene, this.camera);
    }
  }

  window.TunnelWorld = {
    GameWorld3D
  };
})();
