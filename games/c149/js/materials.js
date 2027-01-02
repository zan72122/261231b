/**
 * materials.js
 * Three.js r128 用 全マテリアル定義 ＆ 安全な LDR Equirectangular IBL 環境マップ生成
 * - 生の ShaderMaterial + pmrem.fromScene() による RGBE 指数オーバーフロー（NaN 黒潰れ）を完全廃止
 * - 1024×512 CanvasTexture (sRGBEncoding + EquirectangularReflectionMapping) + pmrem.fromEquirectangular() を使用
 * - 通常 Mesh 用と InstancedMesh 用でマテリアルインスタンスを厳密に分離（USE_INSTANCING 競合ゼロ）
 * - 素材ごとの光の返り方（クリアコート塗装・ヘアライン金属・乾いたタイヤゴム・艶ラテックス・キルト布・羽毛・透けるガラス・2層水面・お菓子3素材）を完全差別化
 */
(function (global) {
  'use strict';

  /**
   * 1024×512 Canvas 2D 正距円筒（Equirectangular）LDR IBL環境マップ生成
   * r128 の _isLDR(envTex) === true ルートを通るため RGBEEncoding オーバーフロー（NaN）が数学的に発生しない
   */
  function createProceduralEnvironment(renderer) {
    const W = 1024;
    const H = 512;
    const envCanvas = document.createElement('canvas');
    envCanvas.width = W;
    envCanvas.height = H;
    const ctx = envCanvas.getContext('2d');

    // 天頂 #2A67B2 → 中空 #58A6E3 → 地平線ウォームヘイズ #CFE6EE → 地表照り返しグリーン #3B6B35 〜 アース #55452F
    const skyGroundGrad = ctx.createLinearGradient(0, 0, 0, H);
    skyGroundGrad.addColorStop(0.00, '#2A67B2');
    skyGroundGrad.addColorStop(0.24, '#58A6E3');
    skyGroundGrad.addColorStop(0.47, '#B8DFEC');
    skyGroundGrad.addColorStop(0.50, '#CFE6EE');
    skyGroundGrad.addColorStop(0.55, '#548748');
    skyGroundGrad.addColorStop(0.74, '#3B6B35');
    skyGroundGrad.addColorStop(1.00, '#55452F');
    ctx.fillStyle = skyGroundGrad;
    ctx.fillRect(0, 0, W, H);

    // 地平線付近の柔らかな里山シルエット反射帯（クリアコート塗装やクロームに自然な風景反射を与える）
    ctx.fillStyle = 'rgba(72, 128, 86, 0.35)';
    ctx.beginPath();
    ctx.moveTo(0, H * 0.51);
    for (let x = 0; x <= W; x += 16) {
      const u = (x / W) * Math.PI * 2;
      const ridge = Math.sin(u * 4) * 10 + Math.cos(u * 9 + 0.8) * 6;
      ctx.lineTo(x, H * 0.495 - Math.max(0, ridge));
    }
    ctx.lineTo(W, H * 0.54);
    ctx.lineTo(0, H * 0.54);
    ctx.closePath();
    ctx.fill();

    // 上空の淡い積雲リフレクション斑
    for (let i = 0; i < 10; i++) {
      const cx = ((i * 107 + 40) % W);
      const cy = H * (0.24 + (i % 3) * 0.06);
      const cg = ctx.createRadialGradient(cx, cy, 6, cx, cy, 68);
      cg.addColorStop(0, 'rgba(255, 253, 246, 0.34)');
      cg.addColorStop(1, 'rgba(255, 253, 246, 0.0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(cx, cy, 68, 0, Math.PI * 2);
      ctx.fill();
    }

    // 太陽方向 sunDir = normalize(vec3(-0.36, 0.72, 0.59)) と完全一致した柔らかい太陽ハイライト斑 (#FFF6DC)
    const sx = -0.36;
    const sy = 0.72;
    const sz = 0.59;
    const sLen = Math.hypot(sx, sy, sz);
    const nx = sx / sLen;
    const ny = sy / sLen;
    const nz = sz / sLen;
    const uSun = Math.atan2(nz, nx) / (Math.PI * 2) + 0.5;
    const vSun = Math.asin(Math.max(-1, Math.min(1, ny))) / Math.PI + 0.5;
    const sunPx = ((uSun % 1) + 1) % 1 * W;
    const sunPy = (1.0 - vSun) * H;

    [-W, 0, W].forEach((ox) => {
      const halo = ctx.createRadialGradient(sunPx + ox, sunPy, 6, sunPx + ox, sunPy, 130);
      halo.addColorStop(0.00, '#FFF6DC');
      halo.addColorStop(0.18, 'rgba(255, 246, 220, 0.88)');
      halo.addColorStop(0.48, 'rgba(255, 241, 204, 0.32)');
      halo.addColorStop(1.00, 'rgba(255, 241, 204, 0.0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sunPx + ox, sunPy, 130, 0, Math.PI * 2);
      ctx.fill();
    });

    const envTex = new THREE.CanvasTexture(envCanvas);
    if (THREE.sRGBEncoding) {
      envTex.encoding = THREE.sRGBEncoding;
    }
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    envTex.needsUpdate = true;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromEquirectangular(envTex);

    // レンダーターゲットを確実にデフォルトフレームバッファへ戻し、ソースCanvasTextureのみ破棄（pmrem.disposeはr128共有_lodPlanes保護のため呼ばない）
    renderer.setRenderTarget(null);
    envTex.dispose();
    return rt.texture;
  }

  /**
   * 穏やかな昼空ヘイズと順光寄り太陽方位を一致させた全天スカイドーム
   */
  function createSkyDomeMaterial() {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {},
      vertexShader: [
        'varying vec3 vWorldPos;',
        'void main() {',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vWorldPos = wp.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vWorldPos;',
        'void main() {',
        '  vec3 dir = normalize(vWorldPos);',
        '  float h = clamp(dir.y, 0.0, 1.0);',
        '  vec3 horizon = vec3(0.77, 0.89, 0.93);',
        '  vec3 lowerSky = vec3(0.39, 0.70, 0.92);',
        '  vec3 upperSky = vec3(0.15, 0.41, 0.79);',
        '  vec3 sky = mix(horizon, lowerSky, smoothstep(0.0, 0.25, h));',
        '  sky = mix(sky, upperSky, smoothstep(0.22, 0.88, h));',
        '  vec3 sunDir = normalize(vec3(-0.36, 0.72, 0.59));',
        '  float sunAmt = max(dot(dir, sunDir), 0.0);',
        '  sky += vec3(1.0, 0.96, 0.84) * pow(sunAmt, 36.0) * 0.28;',
        '  sky += vec3(1.0, 0.94, 0.80) * pow(sunAmt, 8.0) * 0.08;',
        '  gl_FragColor = vec4(clamp(sky, 0.0, 1.0), 1.0);',
        '}'
      ].join('\n')
    });
  }

  function createAllMaterials(tex) {
    const M = {};

    // =========================================================================
    // 1. 地表・水辺・石畳・遠景二重連峰・立体積雲
    // =========================================================================
    M.meadowGround = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      vertexColors: true,
      map: tex.meadow.map,
      normalMap: tex.meadow.normalMap,
      normalScale: new THREE.Vector2(0.78, 0.78),
      roughnessMap: tex.meadow.roughnessMap,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.65
    });

    M.pondSandShore = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      map: tex.sandShore.map,
      normalMap: tex.sandShore.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: tex.sandShore.roughnessMap,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.55
    });

    M.pondBed = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      map: tex.pondBed.map,
      normalMap: tex.pondBed.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: tex.pondBed.roughnessMap,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.5
    });

    M.pondWater = new THREE.MeshPhysicalMaterial({
      color: 0x42B8E8,
      map: tex.water.map,
      normalMap: tex.water.normalMap,
      normalScale: new THREE.Vector2(0.62, 0.62),
      roughnessMap: tex.water.roughnessMap,
      roughness: 0.05,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      transparent: true,
      opacity: 0.68,
      envMapIntensity: 1.35
    });

    M.plazaTile = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      map: tex.plazaTile.map,
      normalMap: tex.plazaTile.normalMap,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughnessMap: tex.plazaTile.roughnessMap,
      roughness: 0.58,
      metalness: 0.04,
      envMapIntensity: 0.85
    });

    M.satoyamaMountain = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      vertexColors: true,
      map: tex.meadow.map,
      normalMap: tex.meadow.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: tex.meadow.roughnessMap,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.5
    });

    M.farMountainSlate = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      vertexColors: true,
      map: tex.stone.map,
      roughnessMap: tex.stone.roughnessMap,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.4
    });

    M.cumulusCloud = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      vertexColors: true,
      map: tex.fabric.map,
      roughness: 0.94,
      metalness: 0.0,
      emissive: 0x354B63,
      emissiveIntensity: 0.22,
      envMapIntensity: 0.6
    });

    // =========================================================================
    // 2. 木材・石積み・建築・ロープ・革サドル
    // =========================================================================
    M.woodWarm = new THREE.MeshStandardMaterial({
      color: 0xEAA968,
      map: tex.wood.map,
      normalMap: tex.wood.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: tex.wood.roughnessMap,
      roughness: 0.72,
      metalness: 0.02,
      envMapIntensity: 0.75
    });

    M.woodDark = new THREE.MeshStandardMaterial({
      color: 0x824B22,
      map: tex.wood.map,
      normalMap: tex.wood.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: tex.wood.roughnessMap,
      roughness: 0.80,
      metalness: 0.02,
      envMapIntensity: 0.65
    });

    // ジャンプ台桁下の締まった暗部構造材（明度 L* 14〜18%）
    M.woodUnderTruss = new THREE.MeshStandardMaterial({
      color: 0x3B210E,
      map: tex.wood.map,
      normalMap: tex.wood.normalMap,
      normalScale: new THREE.Vector2(0.90, 0.90),
      roughnessMap: tex.wood.roughnessMap,
      roughness: 0.86,
      metalness: 0.01,
      envMapIntensity: 0.45
    });

    M.bridgeVermilionWood = new THREE.MeshStandardMaterial({
      color: 0xD6422C,
      map: tex.wood.map,
      normalMap: tex.wood.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: tex.wood.roughnessMap,
      roughness: 0.52,
      metalness: 0.04,
      envMapIntensity: 0.85
    });

    M.stoneMasonry = new THREE.MeshStandardMaterial({
      color: 0xECE5D8,
      map: tex.stone.map,
      normalMap: tex.stone.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: tex.stone.roughnessMap,
      roughness: 0.84,
      metalness: 0.02,
      envMapIntensity: 0.65
    });

    M.whiteStucco = new THREE.MeshStandardMaterial({
      color: 0xFBF6EC,
      map: tex.stone.map,
      normalMap: tex.stone.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: tex.stone.roughnessMap,
      roughness: 0.82,
      metalness: 0.01,
      envMapIntensity: 0.7
    });

    M.spiralPostPaint = new THREE.MeshPhysicalMaterial({
      color: 0xFFFFFF,
      map: tex.spiralStripe.map,
      normalMap: tex.spiralStripe.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: tex.spiralStripe.roughnessMap,
      metalness: 0.04,
      roughness: 0.24,
      clearcoat: 0.88,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.05
    });

    M.hempRope = new THREE.MeshStandardMaterial({
      color: 0xD6B47C,
      map: tex.fabric.map,
      normalMap: tex.fabric.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: tex.fabric.roughnessMap,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.5
    });

    M.leatherSaddle = new THREE.MeshStandardMaterial({
      color: 0x7A3D1C,
      map: tex.fabric.map,
      normalMap: tex.fabric.normalMap,
      normalScale: new THREE.Vector2(0.70, 0.70),
      roughnessMap: tex.fabric.roughnessMap,
      roughness: 0.46,
      metalness: 0.04,
      envMapIntensity: 0.85,
      side: THREE.DoubleSide
    });

    // =========================================================================
    // 3. ジャンプ台滑走面（段階2クリアコートオレンジ ／ 段階3レインボー滑走路）
    // =========================================================================
    M.rampStage2 = new THREE.MeshPhysicalMaterial({
      color: 0xF4622C,
      map: tex.diecastPaint.map,
      normalMap: tex.diecastPaint.normalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughnessMap: tex.diecastPaint.roughnessMap,
      metalness: 0.06,
      roughness: 0.24,
      clearcoat: 0.90,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.10
    });

    M.rampStage3Rainbow = new THREE.MeshPhysicalMaterial({
      color: 0xFFFFFF,
      map: tex.rainbowRamp.map,
      normalMap: tex.rainbowRamp.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: tex.rainbowRamp.roughnessMap,
      metalness: 0.06,
      roughness: 0.22,
      clearcoat: 0.92,
      clearcoatRoughness: 0.07,
      envMapIntensity: 1.15
    });

    // =========================================================================
    // 4. 主役ミニカー（クリアコート塗装・異方性クローム/真鍮・透明ガラス・深溝タイヤゴム）
    // =========================================================================
    M.carRedEnamel = new THREE.MeshPhysicalMaterial({
      color: 0xE82C24,
      map: tex.diecastPaint.map,
      normalMap: tex.diecastPaint.normalMap,
      normalScale: new THREE.Vector2(0.20, 0.20),
      roughnessMap: tex.diecastPaint.roughnessMap,
      metalness: 0.06,
      roughness: 0.20,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.15
    });

    M.carCreamTrim = new THREE.MeshPhysicalMaterial({
      color: 0xFFF3D6,
      map: tex.diecastPaint.map,
      normalMap: tex.diecastPaint.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughnessMap: tex.diecastPaint.roughnessMap,
      metalness: 0.05,
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.10
    });

    // ホイールハウス内壁・フロントグリル奥・排気口内部の締まった暗部（#14161B）
    M.darkCavity = new THREE.MeshStandardMaterial({
      color: 0x14161B,
      map: tex.rubber.map,
      roughnessMap: tex.rubber.roughnessMap,
      roughness: 0.92,
      metalness: 0.05,
      envMapIntensity: 0.3,
      side: THREE.DoubleSide
    });

    M.chromeMetal = new THREE.MeshStandardMaterial({
      color: 0xEFF4FA,
      map: tex.brushedMetal.map,
      normalMap: tex.brushedMetal.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: tex.brushedMetal.roughnessMap,
      metalness: 0.92,
      roughness: 0.13,
      envMapIntensity: 1.30
    });

    M.goldMetal = new THREE.MeshStandardMaterial({
      color: 0xFFCA28,
      map: tex.brushedMetal.map,
      normalMap: tex.brushedMetal.normalMap,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughnessMap: tex.brushedMetal.roughnessMap,
      metalness: 0.86,
      roughness: 0.18,
      envMapIntensity: 1.25
    });

    // 運転席がくっきり透けて見えつつ鋭い空反射を返す曲面ガラス
    M.windshieldGlass = new THREE.MeshPhysicalMaterial({
      color: 0xB8EAFF,
      roughness: 0.04,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.38,
      envMapIntensity: 1.40,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    // ヘッドライト外側の透明ドームガラスレンズ
    M.headlightLens = new THREE.MeshPhysicalMaterial({
      color: 0xE6F7FF,
      roughness: 0.03,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.34,
      envMapIntensity: 1.45,
      depthWrite: false
    });

    // リア丸型クリアレッドテールランプレンズ
    M.tailLampGlass = new THREE.MeshPhysicalMaterial({
      color: 0xFF2030,
      emissive: 0x4A050A,
      roughness: 0.08,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.84,
      envMapIntensity: 1.25
    });

    M.tireRubber = new THREE.MeshStandardMaterial({
      color: 0x1E2126,
      map: tex.rubber.map,
      normalMap: tex.rubber.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: tex.rubber.roughnessMap,
      metalness: 0.0,
      roughness: 0.86,
      envMapIntensity: 0.45
    });

    // ラテックス風船・浮き輪（艶とわずかな透け感）
    M.swimRingRubber = new THREE.MeshPhysicalMaterial({
      color: 0xFFD026,
      map: tex.latex.map,
      normalMap: tex.latex.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: tex.latex.roughnessMap,
      metalness: 0.0,
      roughness: 0.16,
      clearcoat: 0.75,
      clearcoatRoughness: 0.10,
      transparent: true,
      opacity: 0.88,
      envMapIntensity: 1.15
    });

    // スリングショット幅広平ゴムベルト専用（張力で #FFE03B → #FF8C24 → #FF3B30 に動的変色）
    M.slingElasticBelt = new THREE.MeshPhysicalMaterial({
      color: 0xFFE03B,
      map: tex.latex.map,
      normalMap: tex.latex.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: tex.latex.roughnessMap,
      metalness: 0.0,
      roughness: 0.22,
      clearcoat: 0.68,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.05
    });

    M.eyeDarkEnamel = new THREE.MeshPhysicalMaterial({
      color: 0x1B1F28,
      map: tex.diecastPaint.map,
      roughnessMap: tex.diecastPaint.roughnessMap,
      metalness: 0.05,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.25
    });

    // =========================================================================
    // 5. 8種のおもちゃパーツ・風船ラテックス・羽毛・アヒル・キルトクッション
    // =========================================================================
    M.partFeatherWhite = new THREE.MeshStandardMaterial({
      color: 0xFFFBF2,
      map: tex.feather.map,
      normalMap: tex.feather.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: tex.feather.roughnessMap,
      metalness: 0.0,
      roughness: 0.76,
      envMapIntensity: 0.75
    });

    M.partFeatherGold = new THREE.MeshPhysicalMaterial({
      color: 0xFFD234,
      map: tex.feather.map,
      normalMap: tex.feather.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: tex.feather.roughnessMap,
      metalness: 0.78,
      roughness: 0.22,
      clearcoat: 0.75,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.25
    });

    M.balloonPinkLatex = new THREE.MeshPhysicalMaterial({
      color: 0xFF5484,
      map: tex.latex.map,
      normalMap: tex.latex.normalMap,
      normalScale: new THREE.Vector2(0.30, 0.30),
      roughnessMap: tex.latex.roughnessMap,
      metalness: 0.0,
      roughness: 0.16,
      clearcoat: 0.75,
      clearcoatRoughness: 0.10,
      transparent: true,
      opacity: 0.88,
      envMapIntensity: 1.15
    });

    M.balloonBlueLatex = new THREE.MeshPhysicalMaterial({
      color: 0x2CA6F6,
      map: tex.latex.map,
      normalMap: tex.latex.normalMap,
      normalScale: new THREE.Vector2(0.30, 0.30),
      roughnessMap: tex.latex.roughnessMap,
      metalness: 0.0,
      roughness: 0.16,
      clearcoat: 0.75,
      clearcoatRoughness: 0.10,
      transparent: true,
      opacity: 0.88,
      envMapIntensity: 1.15
    });

    M.balloonLimeLatex = new THREE.MeshPhysicalMaterial({
      color: 0x56CC3B,
      map: tex.latex.map,
      normalMap: tex.latex.normalMap,
      normalScale: new THREE.Vector2(0.30, 0.30),
      roughnessMap: tex.latex.roughnessMap,
      metalness: 0.0,
      roughness: 0.16,
      clearcoat: 0.75,
      clearcoatRoughness: 0.10,
      transparent: true,
      opacity: 0.88,
      envMapIntensity: 1.15
    });

    M.partSkyBlueEnamel = new THREE.MeshPhysicalMaterial({
      color: 0x2CA6F6,
      map: tex.diecastPaint.map,
      normalMap: tex.diecastPaint.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughnessMap: tex.diecastPaint.roughnessMap,
      metalness: 0.06,
      roughness: 0.20,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.15
    });

    M.partPinkEnamel = new THREE.MeshPhysicalMaterial({
      color: 0xFF5484,
      map: tex.diecastPaint.map,
      normalMap: tex.diecastPaint.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughnessMap: tex.diecastPaint.roughnessMap,
      metalness: 0.06,
      roughness: 0.20,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.15
    });

    M.partLimeEnamel = new THREE.MeshPhysicalMaterial({
      color: 0x56CC3B,
      map: tex.diecastPaint.map,
      normalMap: tex.diecastPaint.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughnessMap: tex.diecastPaint.roughnessMap,
      metalness: 0.06,
      roughness: 0.21,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.15
    });

    M.partPurpleEnamel = new THREE.MeshPhysicalMaterial({
      color: 0x8C58F0,
      map: tex.diecastPaint.map,
      normalMap: tex.diecastPaint.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughnessMap: tex.diecastPaint.roughnessMap,
      metalness: 0.08,
      roughness: 0.20,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.15
    });

    M.duckYellowEnamel = new THREE.MeshPhysicalMaterial({
      color: 0xFFD428,
      map: tex.diecastPaint.map,
      normalMap: tex.diecastPaint.normalMap,
      normalScale: new THREE.Vector2(0.16, 0.16),
      roughnessMap: tex.diecastPaint.roughnessMap,
      metalness: 0.04,
      roughness: 0.22,
      clearcoat: 0.92,
      clearcoatRoughness: 0.07,
      envMapIntensity: 1.10
    });

    M.duckBeakOrange = new THREE.MeshPhysicalMaterial({
      color: 0xFF7420,
      map: tex.diecastPaint.map,
      normalMap: tex.diecastPaint.normalMap,
      normalScale: new THREE.Vector2(0.16, 0.16),
      roughnessMap: tex.diecastPaint.roughnessMap,
      metalness: 0.04,
      roughness: 0.24,
      clearcoat: 0.85,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.05
    });

    // ダイヤキルト布（クッション丘・座席・旗）
    M.cushionMintFabric = new THREE.MeshStandardMaterial({
      color: 0x67D49B,
      map: tex.fabric.map,
      normalMap: tex.fabric.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: tex.fabric.roughnessMap,
      roughness: 0.88,
      metalness: 0.0
    });

    M.cushionPeachFabric = new THREE.MeshStandardMaterial({
      color: 0xFF9678,
      map: tex.fabric.map,
      normalMap: tex.fabric.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: tex.fabric.roughnessMap,
      roughness: 0.88,
      metalness: 0.0
    });

    M.cushionLavenderFabric = new THREE.MeshStandardMaterial({
      color: 0xB38CF8,
      map: tex.fabric.map,
      normalMap: tex.fabric.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: tex.fabric.roughnessMap,
      roughness: 0.88,
      metalness: 0.0
    });

    M.windmillRoofPalette = [
      0xD94532, 0x2F74D0, 0x358E4C, 0xE09B24, 0x9E427E
    ].map((hex) => new THREE.MeshStandardMaterial({
      color: hex,
      map: tex.stone.map,
      normalMap: tex.stone.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: tex.stone.roughnessMap,
      roughness: 0.64,
      metalness: 0.04
    }));

    M.topiaryGreen = new THREE.MeshStandardMaterial({
      color: 0x48B649,
      map: tex.meadow.map,
      normalMap: tex.meadow.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: tex.meadow.roughnessMap,
      roughness: 0.82,
      metalness: 0.0
    });

    M.calyxGreen = new THREE.MeshStandardMaterial({
      color: 0x2E9E3B,
      map: tex.meadow.map,
      normalMap: tex.meadow.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: tex.meadow.roughnessMap,
      roughness: 0.58,
      metalness: 0.02,
      side: THREE.DoubleSide
    });

    M.flagClothPalette = [
      0xFF4B5C, 0xFF922B, 0x2EA8FF, 0x56CF58, 0x9B5DE5, 0xFF5DA2
    ].map((hex) => new THREE.MeshStandardMaterial({
      color: hex,
      map: tex.fabric.map,
      normalMap: tex.fabric.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: tex.fabric.roughnessMap,
      roughness: 0.82,
      metalness: 0.0,
      side: THREE.DoubleSide
    }));

    M.flagClothGold = new THREE.MeshStandardMaterial({
      color: 0xFFD426,
      map: tex.fabric.map,
      normalMap: tex.fabric.normalMap,
      normalScale: new THREE.Vector2(0.60, 0.60),
      roughnessMap: tex.fabric.roughnessMap,
      roughness: 0.30,
      metalness: 0.62,
      emissive: 0x3A2400,
      side: THREE.DoubleSide
    });

    // =========================================================================
    // 6. お菓子3素材個別スイート ＆ 陶器コンポート皿 ＆ レインボーアーチ
    // =========================================================================
    M.porcelainPlatter = new THREE.MeshPhysicalMaterial({
      color: 0xFFFDF8,
      map: tex.diecastPaint.map,
      roughnessMap: tex.diecastPaint.roughnessMap,
      metalness: 0.02,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.20
    });

    M.cakeSponge = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      map: tex.cakeSponge.map,
      normalMap: tex.cakeSponge.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: tex.cakeSponge.roughnessMap,
      roughness: 0.88,
      metalness: 0.0
    });

    M.cakeCream = new THREE.MeshPhysicalMaterial({
      color: 0xFFFDF8,
      map: tex.cakeCream.map,
      normalMap: tex.cakeCream.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: tex.cakeCream.roughnessMap,
      metalness: 0.0,
      roughness: 0.32,
      clearcoat: 0.28,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.90
    });

    M.strawberryRed = new THREE.MeshPhysicalMaterial({
      color: 0xFFFFFF,
      map: tex.strawberry.map,
      normalMap: tex.strawberry.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: tex.strawberry.roughnessMap,
      metalness: 0.0,
      roughness: 0.15,
      clearcoat: 0.90,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.20
    });

    M.rainbowBands = [
      0xFF4757, 0xFF8F1F, 0xFFD32A, 0x3CD070, 0x2E9BFF, 0x5F5CFF, 0xA55EEA
    ].map((hex) => new THREE.MeshPhysicalMaterial({
      color: hex,
      map: tex.diecastPaint.map,
      normalMap: tex.diecastPaint.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughnessMap: tex.diecastPaint.roughnessMap,
      metalness: 0.06,
      roughness: 0.22,
      clearcoat: 0.92,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.15
    }));

    // =========================================================================
    // 7. 発光ガイド・軌道アーク・風リング・ろうそく二重炎
    // =========================================================================
    M.windRingRibbon = new THREE.MeshStandardMaterial({
      color: 0xD9F7FF,
      map: tex.fabric.map,
      roughnessMap: tex.fabric.roughnessMap,
      roughness: 0.32,
      metalness: 0.08,
      emissive: 0x2E8BC0,
      emissiveIntensity: 0.38,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide
    });

    M.slotSilhouette = new THREE.MeshStandardMaterial({
      color: 0xFFE66D,
      map: tex.diecastPaint.map,
      roughnessMap: tex.diecastPaint.roughnessMap,
      roughness: 0.28,
      metalness: 0.08,
      emissive: 0xFFA800,
      emissiveIntensity: 0.52,
      transparent: true,
      opacity: 0.78
    });

    M.gaugePlateIdle = new THREE.MeshStandardMaterial({
      color: 0x8F5A2B,
      map: tex.wood.map,
      normalMap: tex.wood.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.78,
      metalness: 0.04
    });

    M.gaugePlateLit = new THREE.MeshStandardMaterial({
      color: 0xFFE65C,
      map: tex.diecastPaint.map,
      roughness: 0.24,
      metalness: 0.12,
      emissive: 0xFF8C00,
      emissiveIntensity: 0.65
    });

    M.trajectoryOrbs = Array.from({ length: 8 }, (_, idx) => {
      const t = idx / 7;
      return new THREE.MeshStandardMaterial({
        color: 0xFFF4B8,
        emissive: 0xFFAE19,
        emissiveIntensity: 0.78 - t * 0.32,
        roughness: 0.18,
        metalness: 0.05,
        transparent: true,
        opacity: 0.84 * (1.0 - t * 0.72),
        depthWrite: false
      });
    });

    M.candleFlame = new THREE.MeshStandardMaterial({
      color: 0xFFA62B,
      emissive: 0xFF6B00,
      emissiveIntensity: 0.95,
      roughness: 0.2,
      metalness: 0.0,
      transparent: true,
      opacity: 0.88
    });

    M.candleFlameCore = new THREE.MeshBasicMaterial({
      color: 0xFFFCE0
    });

    // =========================================================================
    // 8. InstancedMesh 専用分離マテリアル群（通常 Mesh と絶対に共有しない）
    // =========================================================================
    M.instTreeTrunkWood = new THREE.MeshStandardMaterial({
      color: 0x9C5D2E,
      vertexColors: true,
      map: tex.wood.map,
      normalMap: tex.wood.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: tex.wood.roughnessMap,
      roughness: 0.82,
      metalness: 0.02
    });

    M.instTreeFoliageBroadleaf = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      vertexColors: true,
      map: tex.meadow.map,
      normalMap: tex.meadow.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: tex.meadow.roughnessMap,
      roughness: 0.82,
      metalness: 0.0
    });

    M.instTreeFoliageConifer = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      vertexColors: true,
      map: tex.meadow.map,
      normalMap: tex.meadow.normalMap,
      normalScale: new THREE.Vector2(0.80, 0.80),
      roughnessMap: tex.meadow.roughnessMap,
      roughness: 0.84,
      metalness: 0.0
    });

    M.instShrubFoliage = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      vertexColors: true,
      map: tex.meadow.map,
      normalMap: tex.meadow.normalMap,
      normalScale: new THREE.Vector2(0.70, 0.70),
      roughnessMap: tex.meadow.roughnessMap,
      roughness: 0.80,
      metalness: 0.0
    });

    M.instGrassTuft = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      vertexColors: true,
      map: tex.meadow.map,
      roughnessMap: tex.meadow.roughnessMap,
      roughness: 0.80,
      metalness: 0.0,
      side: THREE.DoubleSide
    });

    M.instFlowerDaisy = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      vertexColors: true,
      map: tex.fabric.map,
      roughness: 0.68,
      metalness: 0.0,
      side: THREE.DoubleSide
    });

    M.instFlowerDandelion = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      vertexColors: true,
      map: tex.fabric.map,
      roughness: 0.70,
      metalness: 0.0,
      side: THREE.DoubleSide
    });

    M.instFlowerClover = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      vertexColors: true,
      map: tex.fabric.map,
      roughness: 0.72,
      metalness: 0.0,
      side: THREE.DoubleSide
    });

    M.instCattail = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      vertexColors: true,
      map: tex.wood.map,
      roughness: 0.84,
      metalness: 0.0,
      side: THREE.DoubleSide
    });

    M.instCobbleStone = new THREE.MeshStandardMaterial({
      color: 0xE2DBD0,
      map: tex.stone.map,
      normalMap: tex.stone.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: tex.stone.roughnessMap,
      roughness: 0.84,
      metalness: 0.02
    });

    M.instFencePostWood = new THREE.MeshStandardMaterial({
      color: 0x8F5326,
      map: tex.wood.map,
      normalMap: tex.wood.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: tex.wood.roughnessMap,
      roughness: 0.78,
      metalness: 0.02
    });

    M.instFenceStoneBase = new THREE.MeshStandardMaterial({
      color: 0xDCD5C7,
      map: tex.stone.map,
      normalMap: tex.stone.normalMap,
      normalScale: new THREE.Vector2(0.90, 0.90),
      roughnessMap: tex.stone.roughnessMap,
      roughness: 0.84,
      metalness: 0.02
    });

    M.instFenceCushion = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      map: tex.fabric.map,
      normalMap: tex.fabric.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: tex.fabric.roughnessMap,
      roughness: 0.84,
      metalness: 0.0
    });

    // =========================================================================
    // 9. 接地接触影（Contact AO：通常Mesh用 と InstancedMesh用 を厳密分離）
    // =========================================================================
    M.contactAO = new THREE.MeshBasicMaterial({
      map: tex.contactAO,
      transparent: true,
      blending: THREE.MultiplyBlending,
      premultipliedAlpha: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });

    M.instContactAO = new THREE.MeshBasicMaterial({
      map: tex.contactAO,
      transparent: true,
      blending: THREE.MultiplyBlending,
      premultipliedAlpha: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });

    // --- 足あとスタンプデカール ---
    M.footprintPalette = [
      0xFF5964, 0xFF9F1C, 0x2EC4B6, 0x3A86FF, 0x9B5DE5, 0xFFD166
    ].map((hex) => new THREE.MeshStandardMaterial({
      color: hex,
      map: tex.footprint,
      roughnessMap: tex.rubber.roughnessMap,
      roughness: 0.72,
      metalness: 0.04,
      transparent: true,
      alphaTest: 0.08,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3
    }));

    M.skyDome = createSkyDomeMaterial();

    return M;
  }

  global.GameMaterials = {
    createProceduralEnvironment,
    createAllMaterials
  };
})(window);

/*
================================================================================
【全マテリアル・使用プロシージャルマップ対応表（最新状態）】
※ IBL環境マップは 1024×512 LDR CanvasTexture + pmrem.fromEquirectangular() で安全生成（RGBE NaNゼロ）。
※ 通常 Mesh 用と InstancedMesh 用でマテリアルインスタンスを完全分離。enamelMetal不適切流用ゼロ。
--------------------------------------------------------------------------------
マテリアル名                 | 対象オブジェクト                         | 使用マップ種別（解像度・特徴）
--------------------------------------------------------------------------------
meadowGround                 | 4ゾーン頂点カラー芝地形＆360度外周草原   | map, normalMap, roughnessMap (2048×2048 刈り込み芝＆クローバー + vertexColors)
pondSandShore                | ゾーン2 アヒル池外周2.5m川砂ビーチ       | map, normalMap, roughnessMap (512×512 川砂・リップル砂粒)
pondBed                      | ゾーン2 アヒル池水底コースティクス河床   | map, normalMap, roughnessMap (1024×1024 浅瀬〜深みティール河床＋光網)
pondWater                    | ゾーン2 アヒル池上層水面（Physical）     | map, normalMap, roughnessMap (512×512 周期波干渉さざ波 + clearcoat 1.0 + 透過)
plazaTile                    | ゾーン4 祝祭ダイヤ石畳プラザ床           | map, normalMap, roughnessMap (1024×1024 クリーム×ローズ×金目地ダイヤ石畳)
satoyamaMountain             | 第1中遠景360度里山リング（16峰）         | map, normalMap, roughnessMap (2048×2048 芝葉 + 稜線頂点カラー)
farMountainSlate             | 第2遠景360度山脈リング（18峰）           | map, roughnessMap (1024×1024 岩肌 + 空気遠近スレート頂点カラー #5E9E8C)
cumulusCloud                 | 空の立体積雲クラスタ（16組）             | map (512×512 織り目 + 日向ウォームホワイト×底面クールブルー陰影頂点カラー)
woodWarm                     | 助走スロープ・第1段階台・作業台・桟橋    | map, normalMap, roughnessMap (1024×1024 杉・オーク6枚板目・年輪・木釘)
woodDark                     | トラス支柱・丸太脚・距離ポスト・時計塔梁 | map, normalMap, roughnessMap (1024×1024 濃色オーク板目)
woodUnderTruss               | ジャンプ台桁下構造梁・筋交い暗部         | map, normalMap, roughnessMap (1024×1024 明度L*15%桁下構造木目)
bridgeVermilionWood          | 太鼓橋欄干・パークロッジ三角屋根         | map, normalMap, roughnessMap (1024×1024 朱塗り木目)
stoneMasonry                 | 台座基礎・太鼓橋橋台・時計塔・石垣       | map, normalMap, roughnessMap (1024×1024 多色丸石・切石＋明度15%深目地)
whiteStucco                  | 風車5基の漆喰塔壁・ロッジ外壁            | map, normalMap, roughnessMap (1024×1024 漆喰石肌)
spiralPostPaint              | 大型Y字スリング支柱2基・ろうそく縞       | map, normalMap, roughnessMap (512×512 赤白スパイラルクリアコート塗装)
hempRope                     | 安全柵2段カテナリー麻ロープ・気球ゴンドラ| map, normalMap, roughnessMap (512×512 麻繊維織り目)
leatherSaddle                | 車体後部を包む曲面革スリングサドル       | map, normalMap, roughnessMap (512×512 ステッチ革目)
rampStage2                   | 第2段階ジャンプ台滑走面                  | map, normalMap, roughnessMap (512×512 クリアコートダイキャスト塗装)
rampStage3Rainbow            | 第3段階巨大ジャンプ台滑走面              | map, normalMap, roughnessMap (512×512 6色レインボー滑走路＋誘導溝)
carRedEnamel                 | 主役ミニカー複合曲面ボディ・ロケット胴体 | map, normalMap, roughnessMap (512×512 スカーレットクリアコート塗装)
carCreamTrim                 | 立体オーバーフェンダー・5本スポークリム  | map, normalMap, roughnessMap (512×512 ウォームクリームクリアコート塗装)
darkCavity                   | ホイールハウス内壁・グリル開口奥・排気孔 | map, roughnessMap (512×512 明度10%暗部マットラバー #14161B)
chromeMetal                  | バンパー・グリルフィン・ミラー・牽引環   | map, normalMap, roughnessMap (512×512 異方性ヘアラインクローム金属)
goldMetal                    | 真鍮バンド・擬宝珠・最長王冠・金星頭頂   | map, normalMap, roughnessMap (512×512 異方性ヘアライン真鍮ゴールド)
windshieldGlass              | 運転席が透けるフロント〜サイド曲面ガラス | Physical clearcoat 1.0 + opacity 0.38 + IBL高反射
headlightLens                | 複層ヘッドライト外側透明ドームレンズ     | Physical clearcoat 1.0 + opacity 0.34 + IBL高反射
tailLampGlass                | 背面丸型クリアレッドテールランプレンズ   | Physical clearcoat 1.0 + ルビー透過発光
tireRubber                   | 4輪回転体タイヤ（深溝ヘリンボーン）      | map, normalMap, roughnessMap (512×512 深溝タイヤトレッド roughness 0.86)
swimRingRubber               | 水上着地アヒル浮き輪（ラテックス艶透け） | map, normalMap, roughnessMap (512×512 ラテックス clearcoat 0.75 + opacity 0.88)
slingElasticBelt             | スリングショット幅広平ゴムベルト2本      | map, normalMap, roughnessMap (512×512 張力連動色変化ラバー)
eyeDarkEnamel                | ヘッドライト丸瞳コア・計器盤針           | map, roughnessMap (512×512 グロスブラッククリアコート)
partFeatherWhite             | パタパタ鳥の羽パーツ                     | map, normalMap, roughnessMap (512×512 専用羽毛レイヤー・羽軸と羽枝)
partFeatherGold              | 黄金のつばさパーツ                       | map, normalMap, roughnessMap (512×512 専用羽毛レイヤー＋ゴールド光沢)
balloonPink/Blue/LimeLatex   | 3連風船パーツ・帰還風船クラスタ          | map, normalMap, roughnessMap (512×512 ラテックス艶＋微透過 0.88)
partSkyBlue/Pink/Lime/Purple | プロペラ・ジェット・バネ星・風車羽根     | map, normalMap, roughnessMap (512×512 クリアコート塗装)
duckYellowEnamel/BeakOrange  | 親子アヒル6羽・アヒル風見・水上ブイ      | map, normalMap, roughnessMap (512×512 クリアコート塗装)
cushionMint/Peach/Lavender   | ゾーン3 くるみボタン付きキルト丘・運転席 | map, normalMap, roughnessMap (512×512 ぷっくりダイヤキルト布 roughness 0.88)
windmillRoofPalette[0..4]    | ゾーン3 風車5基の個別色屋根              | map, normalMap, roughnessMap (1024×1024 瓦・石スレート凹凸)
topiaryGreen / calyxGreen    | ゾーン1若葉距離ポスト・大粒苺の5枚ヘタ葉 | map, normalMap, roughnessMap (2048×2048 植物葉脈凹凸)
flagClothPalette / Gold      | 着地通常旗(2.5m)・最長王冠金大旗(4.5m)   | map, normalMap, roughnessMap (512×512 織りクロス＋金糸光沢)
porcelainPlatter             | ゾーン4 直径22.5m陶器コンポート大皿台座  | map, roughnessMap (512×512 磁器クリアコート釉薬)
cakeSponge                   | ゾーン4 巨大3段ケーキの気泡焼きスポンジ  | map, normalMap, roughnessMap (512×512 専用焼きスポンジ気泡穴 roughness 0.88)
cakeCream                    | 生クリームドリップスカート＆絞りロゼット | map, normalMap, roughnessMap (512×512 専用星口金ホイップ畝 clearcoat 0.28)
strawberryRed                | 5枚ヘタ付き大粒苺（種ディンプル光沢）    | map, normalMap, roughnessMap (512×512 専用苺果皮・種窪み clearcoat 0.90)
rainbowBands[0..6]           | ゾーン4入口 7色レインボーアーチ          | map, normalMap, roughnessMap (512×512 クリアコート7色塗装)
windRingRibbon               | 第3段階 上昇気流リング・水面波紋         | map, roughnessMap (512×512 発光風リボン)
slotSilhouette / gaugePlate* | スロットリング・坂道6段階パワー目盛り    | map, normalMap (1024×1024 木目 ／ 512×512 発光インレイ)
trajectoryOrbs[0..7]         | 引き絞り中の3D飛び出し軌道ガイドアーク   | 距離フェード発光オーブマテリアル（8段階透過減衰）
candleFlame / Core           | ケーキ頂上ろうそく5本の二重炎（内芯＋外炎）| 発光オレンジ外炎 ＋ 白黄内芯
instTreeTrunkWood            | InstancedMesh 樹木幹（根張り＋根元AO色） | map, normalMap, roughnessMap (1024×1024 木目・専用分離)
instTreeFoliageBroadleaf     | InstancedMesh 樹種A 5ローブ広葉樹(110本) | map, normalMap, roughnessMap (2048×2048 葉群＋下部暗部AO頂点色)
instTreeFoliageConifer       | InstancedMesh 樹種B 4段針葉樹(85本)      | map, normalMap, roughnessMap (2048×2048 葉群＋段間暗部AO頂点色)
instShrubFoliage             | InstancedMesh 樹種C 花実丸低木(65株)     | map, normalMap, roughnessMap (2048×2048 葉群＋小花頂点色)
instGrassTuft                | InstancedMesh 5枚カーブ葉草束(720束)     | map, roughnessMap (2048×2048 株元#1F5424→葉先#7ED957頂点カラー)
instFlowerDaisy/Dandelion/Clv| InstancedMesh 3種草花(計420輪・茎葉付き) | map (512×512 織り目＋花弁・花芯・茎葉頂点カラー)
instCattail                  | InstancedMesh 池岸ガマの穂(48株)         | map (1024×1024 葦茎葉＋茶色穂頂点カラー)
instCobbleStone              | InstancedMesh 岸辺丸石・苔岩(220個)      | map, normalMap, roughnessMap (1024×1024 多色丸石・専用分離)
instFencePostWood/Stone/Cush | InstancedMesh 安全柵丸太柱90本・石座・緩衝材| map, normalMap, roughnessMap (木目・石・キルト布 専用分離)
contactAO / instContactAO    | 全接地物・車体＋4輪タイヤ接触影デカール  | map (256×256 sRGB MultiplyBlending 白背景乗算AO・通常/Instanced分離)
footprintPalette[0..5]       | 着地タイヤ足あとスタンプデカール         | map, roughnessMap (512×512 sRGB タイヤスタンプ)
skyDome                      | 全天昼空ヘイズシェーダドーム             | カスタムGLSL（順光太陽暈＋地平線フォグ連続グラデーション）
================================================================================
*/
