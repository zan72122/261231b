/**
 * 『でこぼこみちの いしなおし』(Dekoboko Michi 3D)
 * Three.js r128 Main Scene, Raking Sunlight & Tight Shadows, Verified Full-Depth Camera Framing,
 * Touch/Drag/Tap Interaction & Deterministic State Verification Hook.
 */
(function () {
  'use strict';

  var M = window.DekobokoMechanics;
  var T = window.DekobokoTextures;
  var G = window.DekobokoGeometry;
  var A = window.DekobokoAudio;

  // グローバル自動検証フック（完了条件4）
  window.__verifyInteractiveStates = function () {
    return M.verifyInteractiveStates();
  };

  var container = document.getElementById('game-container');
  var canvas = document.getElementById('webgl-canvas');
  var fingerGuide = document.getElementById('finger-guide');
  var btnSound = document.getElementById('btn-sound');
  var btnReplay = document.getElementById('btn-replay');
  var iconSoundOn = document.getElementById('icon-sound-on');
  var iconSoundOff = document.getElementById('icon-sound-off');
  var fillRoad = document.getElementById('accum-fill-road');
  var fillPile = document.getElementById('accum-fill-pile');

  var audio = A.createAudioEngine();

  // Three.js r128 レンダラー初期化（sRGBパイプライン較正済み ACESFilmic 露出 0.90 ＋ 高精度ソフトシャドウ）
  var renderer = new THREE.WebGLRenderer({
    canvas: canvas,
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.90;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  var scene = new THREE.Scene();
  // アーチ門(z=-15.4m)と花市場広場(z=-18.8m)が開始画面から鮮明に見通せ、遠景3層山並みに空気遠近がかかるフォグ設定
  scene.fog = new THREE.Fog(0xd4e2d2, 22.0, 56.0);
  scene.environment = T.createProceduralEnvironment(renderer);

  // 検証済み透視投影カメラ（手前の花荷車・操作対象の石・道の先の花市場アーチ広場と青空を同時かつ非干渉で収める）
  var camera = new THREE.PerspectiveCamera(53, window.innerWidth / window.innerHeight, 0.12, 95);
  camera.position.set(0.26, 3.08, 5.20);
  camera.lookAt(0.0, -0.14, -2.35);

  // 空グラデーションドーム
  var skyDome = G.createSkyGradientDome();
  scene.add(skyDome);

  // 斜光ライティング（下向き面・穴底・木陰をしっかり締め、浮いた石から高さ約1.4倍の鋭い落ち影を伸ばす）
  var hemiLight = new THREE.HemisphereLight(0x8cb8e8, 0x261f18, 0.28);
  scene.add(hemiLight);

  var sunLight = new THREE.DirectionalLight(0xffe6bd, 1.85);
  sunLight.position.set(-7.2, 5.4, -0.15);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 0.5;
  sunLight.shadow.camera.far = 21.0;
  sunLight.shadow.camera.left = -5.0;
  sunLight.shadow.camera.right = 5.0;
  sunLight.shadow.camera.top = 5.6;
  sunLight.shadow.camera.bottom = -5.6;
  sunLight.shadow.bias = -0.00012;
  sunLight.shadow.normalBias = 0.014;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // 全マテリアルライブラリ構築
  var mats = T.createMaterialLibrary(renderer);

  // ゲーム状態・シーンオブジェクト管理
  var gameState = null;
  var worldRoot = null;
  var envRefs = null;
  var flowerCartRefs = null;
  var socketVisuals = [];
  var particles = [];
  var seamWaves = [];
  var finalePlazaBurstDone = false;

  // 共有エフェクトジオメトリ（素の球体花びら・小石を廃止し立体造形ジオメトリを使用）
  var dropletGeo = new THREE.SphereGeometry(0.022, 12, 10);
  var sandParticleGeo = G.createDeformedPebbleGeometry(0.017, 11);
  var petalParticleGeo = G.createSinglePetalGeometry();
  var pebbleDynamicGeo = G.createDeformedPebbleGeometry(0.032, 5);
  var ringGuideGeo = new THREE.TorusGeometry(0.22, 0.015, 12, 32);
  ringGuideGeo.rotateX(Math.PI * 0.5);

  // カメラ制御変数
  var camFocus = {
    pos: new THREE.Vector3(0.26, 3.08, 5.20),
    look: new THREE.Vector3(0.0, -0.14, -2.35),
    dragParallaxX: 0,
    dragParallaxZ: 0,
    orbitYawOffset: 0,
    orbitPitchOffset: 0,
    tapPunchY: 0,
    finaleTimer: 0
  };

  // ポインタ入力状態（タップ＆ドラッグのみ）
  var pointerState = {
    active: false,
    pointerId: null,
    mode: 'NONE',
    socketId: -1,
    startClientX: 0,
    startClientY: 0,
    lastClientX: 0,
    lastClientY: 0,
    startWorldX: 0,
    startWorldZ: 0,
    currWorldX: 0,
    currWorldZ: 0,
    grabOffsetX: 0,
    grabOffsetZ: 0,
    movedPx: 0,
    downTimeMs: 0
  };

  var lastInteractionTime = performance.now();
  var clock = new THREE.Clock();
  var raycaster = new THREE.Raycaster();
  var pointerNDC = new THREE.Vector2();
  var dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.04);
  var planeHit = new THREE.Vector3();

  /**
   * 進行状況の絵アイコンドットと2種類の蓄積バーを更新（文字・数字ゼロ）
   */
  function updateWordlessHUD() {
    var pips = document.querySelectorAll('.stone-pip');
    for (var i = 0; i < pips.length; i++) {
      var secIdx = Number(pips[i].getAttribute('data-section'));
      var sec = gameState.sections[secIdx];
      pips[i].classList.remove('active', 'done');
      if (sec.surfaceState === 'LEVEL_PASSABLE') {
        pips[i].classList.add('done');
      } else if (secIdx === gameState.activeSectionIndex) {
        pips[i].classList.add('active');
      }
    }

    var roadPct = (gameState.leveledRoadLengthM / (M.TOTAL_SECTIONS * M.SECTION_DEPTH)) * 100;
    var pilePct = (gameState.removedOldStonesCount / 37) * 100;
    fillRoad.style.width = roadPct.toFixed(1) + '%';
    fillPile.style.width = pilePct.toFixed(1) + '%';

    if (gameState.allCompleted) {
      btnReplay.classList.add('highlight-pulse');
    } else {
      btnReplay.classList.remove('highlight-pulse');
    }
  }

  /**
   * パーティクル生成（水しぶき 20〜30cm / 砂煙 / 祝福の立体花びら / 転がる自然小石）
   */
  function spawnBurstParticles(kind, originX, originY, originZ, count) {
    for (var i = 0; i < count; i++) {
      var ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      var spd = (kind === 'WATER') ? (0.35 + Math.random() * 0.45)
              : (kind === 'PEBBLE') ? (0.55 + Math.random() * 0.55)
              : (kind === 'PETAL') ? (0.28 + Math.random() * 0.72)
              : (0.28 + Math.random() * 0.42);
      var vy = (kind === 'WATER') ? (2.02 + Math.random() * 0.40)
             : (kind === 'PEBBLE') ? (1.45 + Math.random() * 0.45)
             : (kind === 'PETAL') ? (1.20 + Math.random() * 0.90)
             : (0.85 + Math.random() * 0.45);

      var geo = (kind === 'WATER') ? dropletGeo
              : (kind === 'PEBBLE') ? pebbleDynamicGeo
              : (kind === 'PETAL') ? petalParticleGeo
              : sandParticleGeo;
      var mat = (kind === 'WATER') ? mats.matWaterPoolMesh
              : (kind === 'PEBBLE') ? mats.matPebbleStoneMesh
              : (kind === 'PETAL') ? mats.matFlowerPetalMesh
              : mats.matSandRoadbedMesh;

      var mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(
        originX + (Math.random() - 0.5) * 0.12,
        originY,
        originZ + (Math.random() - 0.5) * 0.12
      );
      if (kind === 'PETAL') {
        mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      }
      mesh.castShadow = (kind === 'PEBBLE');
      worldRoot.add(mesh);

      particles.push({
        kind: kind,
        mesh: mesh,
        vx: Math.cos(ang) * spd,
        vy: vy,
        vz: Math.sin(ang) * spd,
        spinX: (Math.random() - 0.5) * 7,
        spinZ: (Math.random() - 0.5) * 7,
        gravity: (kind === 'PETAL') ? 1.75 : 9.6,
        age: 0,
        maxAge: (kind === 'PETAL') ? 1.95 : (kind === 'PEBBLE' ? 1.25 : 0.68)
      });
    }
  }

  /**
   * 面一ロック時の目地光の波紋リング生成
   */
  function spawnSeamWave(x, z, radiusScale, isSectionWide) {
    var mesh = new THREE.Mesh(ringGuideGeo, mats.matGuideAccentMesh);
    mesh.position.set(x, 0.012, z);
    mesh.scale.set(0.3, 0.3, 1);
    worldRoot.add(mesh);
    seamWaves.push({
      mesh: mesh,
      age: 0,
      maxAge: isSectionWide ? 0.85 : 0.50,
      startScale: isSectionWide ? 0.8 : 0.45,
      endScale: radiusScale
    });
  }

  /**
   * 縁乗り制約違反（STATE_RIM_PERCHED_MISPLACED）時に石から穴へ伸びる3D誘導アーチを構築
   */
  function buildRimHintArcMesh(fromX, fromZ, toX, toZ) {
    var midX = (fromX + toX) * 0.5;
    var midZ = (fromZ + toZ) * 0.5;
    var curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(fromX, 0.14, fromZ),
      new THREE.Vector3(midX, 0.34, midZ),
      new THREE.Vector3(toX, 0.06, toZ)
    ]);
    var tubeGeo = new THREE.TubeGeometry(curve, 18, 0.016, 8, false);
    return new THREE.Mesh(tubeGeo, mats.matGuideAccentMesh);
  }

  /**
   * 全3段階・8区画・37個の舗石と花市場広場までの3Dワールド一式を構築／リセット
   */
  function buildGameWorld() {
    if (worldRoot) {
      scene.remove(worldRoot);
    }
    worldRoot = new THREE.Group();
    scene.add(worldRoot);

    gameState = M.createGameState();
    socketVisuals = [];
    particles = [];
    seamWaves = [];
    finalePlazaBurstDone = false;

    // 街並み環境・暗色目地床・3種背景石畳・石垣＆木柵・並木・六角街灯・ガーランド・コテージ・歓迎アーチ広場を構築
    envRefs = G.buildStreetEnvironment(worldRoot, gameState, mats);

    // 主役のお花の荷車（mechanics.js の論理座標 z=1.15 は変更せず、視覚待機オフセット +0.95 -> z=+2.10m に配置）
    flowerCartRefs = G.createFlowerCartGroup(mats);
    flowerCartRefs.group.position.set(0, 0.0, gameState.flowerCart.z + 0.95);
    worldRoot.add(flowerCartRefs.group);

    // 37個の掘り込み穴ライナー・欠け風化古石・蜂蜜色新石・二重接地影・水・コミカルな虫を構築
    for (var i = 0; i < gameState.sockets.length; i++) {
      var sk = gameState.sockets[i];

      // 暗い4面内壁＋湿潤砂床＋内側AO＋めくれ土塊・苔リム
      var cavityRefs = G.createSocketCavityGroup(sk, mats);
      worldRoot.add(cavityRefs.group);

      // 専用ダメージ欠け形状の冷暗色古い舗石 Mesh ＋ 下端付着の苔・黒土塊
      var oldStoneGeo = G.getWeatheredOldStoneGeometry(sk.spec.w, sk.spec.d, sk.spec.h, sk.id % 4);
      var oldMesh = new THREE.Mesh(oldStoneGeo, mats.matOldStoneMesh);
      oldMesh.castShadow = true;
      oldMesh.receiveShadow = true;
      oldMesh.userData = { socketId: sk.id, role: 'OLD_STONE' };
      var oldCenterY = -sk.spec.h * 0.5 + sk.initialLift;
      oldMesh.position.set(sk.x, oldCenterY, sk.z);
      var tiltRad = sk.initialTiltDeg * Math.PI / 180;
      oldMesh.rotation.set(
        Math.cos(sk.tiltAxisAngle) * tiltRad,
        ((sk.id * 19) % 7 - 3) * 0.018,
        Math.sin(sk.tiltAxisAngle) * tiltRad
      );
      G.addOldStoneClingingMoss(oldMesh, sk, mats);
      worldRoot.add(oldMesh);

      var oldAO = G.createContactAOMesh(mats.matContactAOMesh, sk.spec.w * 1.28, sk.spec.d * 1.28, 0.003);
      oldAO.position.x = sk.x;
      oldAO.position.z = sk.z;
      worldRoot.add(oldAO);

      // 新しい蜂蜜色面取り舗石 Mesh
      var newStoneGeo = G.getBeveledStoneGeometry(sk.spec.w, sk.spec.d, sk.spec.h);
      var newMesh = new THREE.Mesh(newStoneGeo, mats.matNewStoneMesh);
      newMesh.castShadow = true;
      newMesh.receiveShadow = true;
      newMesh.visible = false;
      newMesh.userData = { socketId: sk.id, role: 'NEW_STONE' };
      newMesh.position.set(sk.supplyHomeX, sk.spec.h * 0.5 + 0.02, sk.supplyHomeZ);
      worldRoot.add(newMesh);

      var newAO = G.createContactAOMesh(mats.matContactAOMesh, sk.spec.w * 1.24, sk.spec.d * 1.24, 0.003);
      newAO.visible = false;
      worldRoot.add(newAO);

      // 穴のガイド／仮収まりタップ波紋リング
      var socketRing = new THREE.Mesh(ringGuideGeo, mats.matGuideAccentMesh);
      socketRing.position.set(sk.x, 0.014, sk.z);
      socketRing.visible = false;
      worldRoot.add(socketRing);

      // 道外芝生落下時の芝生凹みリングマーカー
      var turfRing = new THREE.Mesh(ringGuideGeo, mats.matJointEarthMesh);
      turfRing.visible = false;
      worldRoot.add(turfRing);

      // 第3段階：穴底の澄んだ水たまり
      var waterMesh = null;
      if (sk.underneathType === 'WATER') {
        var wGeo = new THREE.CylinderGeometry(
          Math.min(sk.spec.w, sk.spec.d) * 0.42,
          Math.min(sk.spec.w, sk.spec.d) * 0.38,
          0.018,
          24
        );
        waterMesh = new THREE.Mesh(wGeo, mats.matWaterPoolMesh);
        waterMesh.position.set(sk.x, -0.043, sk.z);
        worldRoot.add(waterMesh);
      }

      // 第3段階：コミカルな虫と退避先の道端3輪立体花クラスター（素の球体を廃止）
      var bugMesh = null;
      var targetFlowerMesh = null;
      if (sk.bugEntity) {
        bugMesh = G.createComicalBugMesh(sk.bugEntity.species, mats);
        bugMesh.position.set(sk.x, -0.050, sk.z);
        bugMesh.visible = false;
        worldRoot.add(bugMesh);

        var tfX = sk.bugEntity.targetFlowerX;
        var tfZ = sk.bugEntity.targetFlowerZ;
        var tfY = G.getTurfElevation(tfX, tfZ);
        targetFlowerMesh = G.createTargetFlowerCluster(sk.id, mats);
        targetFlowerMesh.position.set(tfX, tfY, tfZ);
        worldRoot.add(targetFlowerMesh);
      }

      socketVisuals.push({
        socket: sk,
        cavityGroup: cavityRefs.group,
        rimClodsGroup: cavityRefs.rimClodsGroup,
        oldMesh: oldMesh,
        oldAO: oldAO,
        newMesh: newMesh,
        newAO: newAO,
        socketRing: socketRing,
        turfRing: turfRing,
        rimHintArc: null,
        waterMesh: waterMesh,
        bugMesh: bugMesh,
        targetFlowerMesh: targetFlowerMesh,

        oldPileFlight: null,
        newPopScale: 0,
        newTargetX: sk.supplyHomeX,
        newTargetY: sk.spec.h * 0.5,
        newTargetZ: sk.supplyHomeZ,
        tampBounce: 0,
        wobblePulse: 0,
        bugAnimTime: 0,
        bugStartX: sk.x,
        bugStartZ: sk.z,
        bugArcHeight: 0.08
      });
    }

    camFocus.pos.set(0.26, 3.08, 5.20);
    camFocus.look.set(0.0, -0.14, -2.35);
    camFocus.orbitYawOffset = 0;
    camFocus.orbitPitchOffset = 0;
    camFocus.finaleTimer = 0;
    camera.position.copy(camFocus.pos);
    camera.lookAt(camFocus.look);

    updateWordlessHUD();
    lastInteractionTime = performance.now();
  }

  /**
   * 画面座標から3D地面平面上のワールド座標 (x, z) を取得
   */
  function screenToGround(clientX, clientY, planeHeight) {
    var rect = canvas.getBoundingClientRect();
    pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);
    dragPlane.constant = -(typeof planeHeight === 'number' ? planeHeight : 0.04);
    var hit = raycaster.ray.intersectPlane(dragPlane, planeHit);
    if (!hit) {
      return { x: 0, z: -gameState.activeSectionIndex * M.SECTION_DEPTH };
    }
    return { x: planeHit.x, z: planeHit.z };
  }

  /**
   * 5歳児の指でもストレスなく掴めるレイキャスト＋近傍アシスト選択
   */
  function pickInteractiveTarget(clientX, clientY) {
    var rect = canvas.getBoundingClientRect();
    pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);

    var candidateMeshes = [];
    for (var i = 0; i < socketVisuals.length; i++) {
      var sv = socketVisuals[i];
      var sk = sv.socket;
      if (sk.sectionIndex > gameState.activeSectionIndex + 1) continue;
      if (sk.state === M.STONE_STATES.RAISED_CROOKED || sk.state === M.STONE_STATES.SLIP_BACK_CROOKED) {
        candidateMeshes.push(sv.oldMesh);
      } else if (sk.state === M.STONE_STATES.SUPPLY_READY ||
                 sk.state === M.STONE_STATES.RIM_PERCHED_MISPLACED ||
                 sk.state === M.STONE_STATES.OFFROAD_TURF_DROPPED ||
                 sk.state === M.STONE_STATES.PROUD_ALIGNED) {
        if (sv.newMesh.visible) candidateMeshes.push(sv.newMesh);
      }
    }

    var hits = raycaster.intersectObjects(candidateMeshes, false);
    if (hits.length > 0) {
      var hitObj = hits[0].object;
      return {
        socketId: hitObj.userData.socketId,
        role: hitObj.userData.role,
        hitPoint: hits[0].point
      };
    }

    var gp = screenToGround(clientX, clientY, 0.06);
    var best = null;
    var bestDist = Infinity;
    for (var j = 0; j < socketVisuals.length; j++) {
      var sv2 = socketVisuals[j];
      var sk2 = sv2.socket;
      if (sk2.sectionIndex !== gameState.activeSectionIndex) continue;

      if (sk2.state === M.STONE_STATES.RAISED_CROOKED || sk2.state === M.STONE_STATES.SLIP_BACK_CROOKED) {
        var dOld = Math.hypot(gp.x - sv2.oldMesh.position.x, gp.z - sv2.oldMesh.position.z);
        var tolOld = Math.max(0.28, sk2.spec.w * 0.72);
        if (dOld <= tolOld && dOld < bestDist) {
          bestDist = dOld;
          best = { socketId: sk2.id, role: 'OLD_STONE', hitPoint: new THREE.Vector3(gp.x, 0.06, gp.z) };
        }
      } else if (sk2.state !== M.STONE_STATES.FLUSH_LOCKED && sv2.newMesh.visible) {
        var dNew = Math.hypot(gp.x - sv2.newMesh.position.x, gp.z - sv2.newMesh.position.z);
        var tolNew = Math.max(0.30, sk2.spec.w * 0.76);
        if (dNew <= tolNew && dNew < bestDist) {
          bestDist = dNew;
          best = { socketId: sk2.id, role: 'NEW_STONE', hitPoint: new THREE.Vector3(gp.x, 0.06, gp.z) };
        }
      }
    }
    return best;
  }

  /**
   * 古い石の引き抜き成功時のビジュアル＆連鎖演出を適用
   */
  function applyExtractionVisuals(sv, evalResult) {
    var sk = sv.socket;
    audio.playPopExtract();
    spawnBurstParticles('SAND', sk.x, 0.02, sk.z, 10);

    var slot = evalResult.pileSlot;
    var turfOff = G.getTurfElevation(slot.x, slot.z) + 0.01;
    sv.oldPileFlight = {
      t: 0,
      dur: 0.42,
      sx: sv.oldMesh.position.x,
      sy: sv.oldMesh.position.y,
      sz: sv.oldMesh.position.z,
      tx: slot.x,
      ty: slot.y + turfOff,
      tz: slot.z,
      sRotX: sv.oldMesh.rotation.x,
      sRotY: sv.oldMesh.rotation.y,
      sRotZ: sv.oldMesh.rotation.z,
      tRotY: slot.rotY,
      tRotZ: slot.rotZ
    };

    if (sk.underneathType === 'PEBBLES') {
      spawnBurstParticles('PEBBLE', sk.x, -0.01, sk.z, 3);
    }

    if (sk.underneathType === 'WATER') {
      audio.playWaterSplash();
      spawnBurstParticles('WATER', sk.x, -0.01, sk.z, 14);
    }

    if (sk.bugEntity && sv.bugMesh) {
      audio.playBugBoing();
      sv.bugMesh.visible = true;
      sv.bugAnimTime = 0.001;
      sv.bugStartX = sk.x;
      sv.bugStartZ = sk.z;
      sv.bugArcHeight = 0.14;
    }

    sv.newMesh.visible = true;
    sv.newAO.visible = true;
    sv.newPopScale = 0.05;
    sv.newMesh.position.set(sk.supplyHomeX, sk.spec.h * 0.5 + 0.03, sk.supplyHomeZ);
    sv.newMesh.rotation.set(0, 0, 0);
    sv.socketRing.visible = true;

    updateWordlessHUD();
  }

  /**
   * 新しい舗石のドロップ結果（3種類の排他的到達状態）のビジュアル反映
   */
  function applyPlacementVisuals(sv, evalResult) {
    var sk = sv.socket;
    if (sv.rimHintArc) {
      worldRoot.remove(sv.rimHintArc);
      sv.rimHintArc.geometry.dispose();
      sv.rimHintArc = null;
    }
    sv.turfRing.visible = false;

    if (evalResult.reachedStateId === M.STONE_STATES.PROUD_ALIGNED) {
      audio.playSnapSeat();
      spawnBurstParticles('SAND', sk.x, 0.02, sk.z, 7);
      sv.tampBounce = 1.0;
      sv.socketRing.visible = true;

      if (evalResult.chainEvents && evalResult.chainEvents.length > 0 && sv.bugMesh) {
        audio.playBugBoing();
        sv.bugStartX = sv.bugMesh.position.x;
        sv.bugStartZ = sv.bugMesh.position.z;
        sv.bugAnimTime = 0.001;
        sv.bugArcHeight = 0.28;
      }
    } else if (evalResult.reachedStateId === M.STONE_STATES.RIM_PERCHED_MISPLACED) {
      audio.playRimPerch();
      sv.wobblePulse = 1.0;
      sv.socketRing.visible = true;
      sv.rimHintArc = buildRimHintArcMesh(sk.newStoneX, sk.newStoneZ, sk.x, sk.z);
      worldRoot.add(sv.rimHintArc);
    } else if (evalResult.reachedStateId === M.STONE_STATES.OFFROAD_TURF_DROPPED) {
      audio.playTurfDrop();
      var dropY = G.getTurfElevation(sk.newStoneX, sk.newStoneZ);
      spawnBurstParticles('SAND', sk.newStoneX, dropY + 0.03, sk.newStoneZ, 6);
      sv.turfRing.position.set(sk.newStoneX, dropY + 0.014, sk.newStoneZ);
      sv.turfRing.scale.set(sk.spec.w * 2.3, sk.spec.d * 2.3, 1);
      sv.turfRing.visible = true;
      sv.socketRing.visible = true;
    }
  }

  /**
   * タップ叩き込み＆面一ロック＋区画開通連鎖のビジュアル反映
   */
  function applyTapVisuals(sv, tapResult) {
    var sk = sv.socket;
    if (!tapResult.accepted) {
      if (tapResult.wobbleFeedback) {
        audio.playRimPerch();
        sv.wobblePulse = 1.0;
      }
      return;
    }

    camFocus.tapPunchY = -0.045;
    sv.tampBounce = 1.0;

    if (sk.underneathType === 'WATER') {
      spawnBurstParticles('WATER', sk.x, 0.01, sk.z, 6);
    } else {
      spawnBurstParticles('SAND', sk.x, 0.01, sk.z, 5);
    }

    if (!tapResult.completedFlush) {
      audio.playTampStep(sk.tapsPerformed, sk.requiredTaps);
      return;
    }

    // ピタッと段差0cmで面一ロック（めくれ土塊リムを目地に沈めて非表示にする）
    audio.playFlushLock();
    sv.socketRing.visible = false;
    if (sv.rimClodsGroup) {
      sv.rimClodsGroup.visible = false;
    }
    spawnSeamWave(sk.x, sk.z, Math.max(sk.spec.w, sk.spec.d) * 3.2, false);

    if (tapResult.sectionCompletedNow) {
      var completedSecIdx = sk.sectionIndex;
      var sec = gameState.sections[completedSecIdx];
      audio.playSectionChainChime();
      spawnSeamWave(0, sec.centerZ, 5.4, true);
      spawnBurstParticles('PETAL', 0, 0.45, sec.centerZ, 16);
      updateWordlessHUD();

      if (gameState.allCompleted) {
        setTimeout(function () {
          audio.playFinaleFanfare();
        }, 450);
        for (var f = 0; f < 8; f++) {
          spawnBurstParticles('PETAL', (f % 2 === 0 ? -0.6 : 0.6), 0.75, -f * 1.8, 7);
        }
        spawnBurstParticles('PETAL', 0, 1.4, -15.4, 18);
      }
    }
  }

  // --- ポインタイベント（タップとドラッグのみ） ---
  function onPointerDown(e) {
    if (e.target.closest && e.target.closest('#control-buttons')) return;
    e.preventDefault();
    audio.unlock();
    lastInteractionTime = performance.now();
    fingerGuide.classList.remove('visible');

    if (pointerState.active) return;

    var picked = pickInteractiveTarget(e.clientX, e.clientY);
    var gp = screenToGround(e.clientX, e.clientY, 0.08);

    pointerState.active = true;
    pointerState.pointerId = e.pointerId;
    pointerState.startClientX = e.clientX;
    pointerState.startClientY = e.clientY;
    pointerState.lastClientX = e.clientX;
    pointerState.lastClientY = e.clientY;
    pointerState.startWorldX = gp.x;
    pointerState.startWorldZ = gp.z;
    pointerState.currWorldX = gp.x;
    pointerState.currWorldZ = gp.z;
    pointerState.movedPx = 0;
    pointerState.downTimeMs = performance.now();

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err) {}

    if (!picked) {
      pointerState.mode = 'CAMERA_PEEK';
      pointerState.socketId = -1;
      return;
    }

    var sv = socketVisuals[picked.socketId];
    var sk = sv.socket;
    pointerState.socketId = sk.id;

    if (picked.role === 'OLD_STONE' &&
        (sk.state === M.STONE_STATES.RAISED_CROOKED || sk.state === M.STONE_STATES.SLIP_BACK_CROOKED)) {
      pointerState.mode = 'DRAG_OLD';
      sk.state = M.STONE_STATES.DRAGGING_OLD;
      pointerState.grabOffsetX = sv.oldMesh.position.x - gp.x;
      pointerState.grabOffsetZ = sv.oldMesh.position.z - gp.z;
      audio.playGrab();
    } else if (picked.role === 'NEW_STONE') {
      if (sk.state === M.STONE_STATES.PROUD_ALIGNED) {
        pointerState.mode = 'TAMP_CANDIDATE';
      } else if (sk.state === M.STONE_STATES.SUPPLY_READY ||
                 sk.state === M.STONE_STATES.RIM_PERCHED_MISPLACED ||
                 sk.state === M.STONE_STATES.OFFROAD_TURF_DROPPED) {
        pointerState.mode = 'DRAG_NEW';
        sk.state = M.STONE_STATES.DRAGGING_NEW;
        pointerState.grabOffsetX = sv.newMesh.position.x - gp.x;
        pointerState.grabOffsetZ = sv.newMesh.position.z - gp.z;
        if (sv.rimHintArc) {
          worldRoot.remove(sv.rimHintArc);
          sv.rimHintArc.geometry.dispose();
          sv.rimHintArc = null;
        }
        sv.turfRing.visible = false;
        audio.playGrab();
      }
    }
  }

  function onPointerMove(e) {
    if (!pointerState.active || e.pointerId !== pointerState.pointerId) return;
    e.preventDefault();
    lastInteractionTime = performance.now();

    var dxPx = e.clientX - pointerState.startClientX;
    var dyPx = e.clientY - pointerState.startClientY;
    pointerState.movedPx = Math.hypot(dxPx, dyPx);

    if (pointerState.mode === 'CAMERA_PEEK') {
      var stepX = (e.clientX - pointerState.lastClientX) / Math.max(320, window.innerWidth);
      var stepY = (e.clientY - pointerState.lastClientY) / Math.max(320, window.innerHeight);
      camFocus.orbitYawOffset = Math.max(-1.15, Math.min(1.15, camFocus.orbitYawOffset - stepX * 2.4));
      camFocus.orbitPitchOffset = Math.max(-0.45, Math.min(0.55, camFocus.orbitPitchOffset + stepY * 1.4));
      pointerState.lastClientX = e.clientX;
      pointerState.lastClientY = e.clientY;
      return;
    }

    pointerState.lastClientX = e.clientX;
    pointerState.lastClientY = e.clientY;

    var gp = screenToGround(e.clientX, e.clientY, 0.14);
    pointerState.currWorldX = gp.x + pointerState.grabOffsetX;
    pointerState.currWorldZ = gp.z + pointerState.grabOffsetZ;

    camFocus.dragParallaxX = Math.max(-0.55, Math.min(0.55, pointerState.currWorldX * 0.24));
    var activeZ = -gameState.activeSectionIndex * M.SECTION_DEPTH;
    camFocus.dragParallaxZ = Math.max(-0.42, Math.min(0.42, (pointerState.currWorldZ - activeZ) * 0.20));

    if (pointerState.socketId < 0) return;
    var sv = socketVisuals[pointerState.socketId];
    var sk = sv.socket;

    if (pointerState.mode === 'DRAG_OLD') {
      var pullDx = pointerState.currWorldX - sk.x;
      var pullDz = pointerState.currWorldZ - sk.z;
      var pullDist = Math.hypot(pullDx, pullDz);
      var threshold = sk.spec.w * 0.50;

      if (pullDist >= threshold * 1.15) {
        var res = M.evaluateExtractionDrag(gameState, sk.id, {
          dropWorldX: pointerState.currWorldX,
          dropWorldZ: pointerState.currWorldZ
        });
        if (res.accepted && res.outcome === 'EXTRACTED_AND_STACKED') {
          applyExtractionVisuals(sv, res);
          pointerState.mode = 'NONE';
          camFocus.dragParallaxX = 0;
          camFocus.dragParallaxZ = 0;
        }
      } else {
        var resist = 0.55;
        sv.oldMesh.position.x = sk.x + pullDx * resist;
        sv.oldMesh.position.z = sk.z + pullDz * resist;
        sv.oldMesh.position.y = -sk.spec.h * 0.5 + sk.initialLift + Math.min(0.08, pullDist * 0.35);
      }
    } else if (pointerState.mode === 'DRAG_NEW') {
      var clampedX = Math.max(-2.25, Math.min(2.25, pointerState.currWorldX));
      var clampedZ = Math.max(activeZ - 1.65, Math.min(activeZ + 1.65, pointerState.currWorldZ));
      sv.newMesh.position.set(clampedX, sk.spec.h * 0.5 + 0.14, clampedZ);

      var distToHole = Math.hypot(clampedX - sk.x, clampedZ - sk.z);
      var inSnap = distToHole <= sk.spec.w * 1.20;
      sv.newMesh.rotation.set(inSnap ? 0 : 0.06, 0, inSnap ? 0 : -0.05);
      sv.socketRing.scale.setScalar(inSnap ? (sk.spec.w * 2.55) : (sk.spec.w * 2.15));
    }
  }

  function onPointerUp(e) {
    if (!pointerState.active || e.pointerId !== pointerState.pointerId) return;
    e.preventDefault();
    lastInteractionTime = performance.now();

    var mode = pointerState.mode;
    var socketId = pointerState.socketId;
    var movedPx = pointerState.movedPx;

    pointerState.active = false;
    pointerState.mode = 'NONE';
    pointerState.socketId = -1;
    camFocus.dragParallaxX = 0;
    camFocus.dragParallaxZ = 0;

    if (socketId < 0) return;
    var sv = socketVisuals[socketId];
    var sk = sv.socket;

    if (mode === 'DRAG_OLD') {
      var resOld = M.evaluateExtractionDrag(gameState, sk.id, {
        dropWorldX: pointerState.currWorldX,
        dropWorldZ: pointerState.currWorldZ
      });
      if (resOld.accepted) {
        if (resOld.outcome === 'EXTRACTED_AND_STACKED') {
          applyExtractionVisuals(sv, resOld);
        } else {
          audio.playSlipBack();
          sv.wobblePulse = 0.85;
        }
      }
    } else if (mode === 'DRAG_NEW') {
      if (movedPx < 14 && (sk.rimHintVisible || sk.turfMarkerVisible)) {
        sk.state = sk.turfMarkerVisible
          ? M.STONE_STATES.OFFROAD_TURF_DROPPED
          : M.STONE_STATES.RIM_PERCHED_MISPLACED;
        var badTap = M.evaluateStoneTap(gameState, sk.id, {
          tapWorldX: sv.newMesh.position.x,
          tapWorldZ: sv.newMesh.position.z
        });
        applyTapVisuals(sv, badTap);
        if (sk.rimHintVisible && !sv.rimHintArc) {
          sv.rimHintArc = buildRimHintArcMesh(sk.newStoneX, sk.newStoneZ, sk.x, sk.z);
          worldRoot.add(sv.rimHintArc);
        }
        sv.turfRing.visible = sk.turfMarkerVisible;
        return;
      }

      var resDrop = M.evaluatePlacementDrop(gameState, sk.id, {
        dropWorldX: sv.newMesh.position.x,
        dropWorldZ: sv.newMesh.position.z
      });
      if (resDrop.accepted) {
        applyPlacementVisuals(sv, resDrop);
      }
    } else if (mode === 'TAMP_CANDIDATE') {
      if (movedPx < 28) {
        var gpTap = screenToGround(e.clientX, e.clientY, sk.currentLift);
        var resTap = M.evaluateStoneTap(gameState, sk.id, {
          tapWorldX: gpTap.x,
          tapWorldZ: gpTap.z
        });
        applyTapVisuals(sv, resTap);
      }
    }
  }

  canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', onPointerUp, { passive: false });
  window.addEventListener('pointercancel', onPointerUp, { passive: false });

  btnSound.addEventListener('click', function (e) {
    e.stopPropagation();
    var nowMuted = audio.setMuted(!audio.isMuted());
    iconSoundOn.style.display = nowMuted ? 'none' : 'block';
    iconSoundOff.style.display = nowMuted ? 'block' : 'none';
    if (!nowMuted) {
      audio.unlock();
      audio.playGrab();
    }
  });

  btnReplay.addEventListener('click', function (e) {
    e.stopPropagation();
    audio.unlock();
    audio.playSectionChainChime();
    buildGameWorld();
  });

  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  /**
   * 3秒間操作がないときだけ非言語の指シルエットで次のアクションをやさしく示す
   */
  function updateIdleFingerHint(elapsedSec) {
    if (pointerState.active || gameState.allCompleted || (performance.now() - lastInteractionTime < 3100)) {
      fingerGuide.classList.remove('visible');
      return;
    }

    var sec = gameState.sections[gameState.activeSectionIndex];
    var targetSV = null;
    for (var i = 0; i < sec.sockets.length; i++) {
      var sk = sec.sockets[i];
      if (sk.state !== M.STONE_STATES.FLUSH_LOCKED) {
        targetSV = socketVisuals[sk.id];
        break;
      }
    }
    if (!targetSV) {
      fingerGuide.classList.remove('visible');
      return;
    }

    var skT = targetSV.socket;
    var pStart = new THREE.Vector3();
    var pEnd = new THREE.Vector3();
    var cyc = (elapsedSec * 0.9) % 1.0;

    if (skT.state === M.STONE_STATES.RAISED_CROOKED || skT.state === M.STONE_STATES.SLIP_BACK_CROOKED) {
      pStart.copy(targetSV.oldMesh.position).add(new THREE.Vector3(0, 0.12, 0));
      pEnd.set(skT.supplyHomeX, 0.18, skT.z);
    } else if (skT.state === M.STONE_STATES.SUPPLY_READY ||
               skT.state === M.STONE_STATES.RIM_PERCHED_MISPLACED ||
               skT.state === M.STONE_STATES.OFFROAD_TURF_DROPPED) {
      pStart.copy(targetSV.newMesh.position).add(new THREE.Vector3(0, 0.12, 0));
      pEnd.set(skT.x, 0.14, skT.z);
    } else if (skT.state === M.STONE_STATES.PROUD_ALIGNED) {
      pStart.set(skT.x, 0.18, skT.z);
      pEnd.set(skT.x, 0.05, skT.z);
      cyc = Math.abs(Math.sin(elapsedSec * 4.2));
    }

    var worldPt = pStart.lerp(pEnd, Math.min(1, cyc * 1.15));
    worldPt.project(camera);
    var sx = (worldPt.x * 0.5 + 0.5) * window.innerWidth;
    var sy = (-worldPt.y * 0.5 + 0.5) * window.innerHeight;

    fingerGuide.style.left = sx.toFixed(1) + 'px';
    fingerGuide.style.top = sy.toFixed(1) + 'px';
    fingerGuide.classList.add('visible');
  }

  /**
   * 毎フレームの3D物理補間・連鎖アニメーション・斜光シャドウ追従・検証済み動的透視カメラ更新
   */
  var flagDummy = new THREE.Object3D();

  function animate() {
    requestAnimationFrame(animate);
    var dt = Math.min(0.05, clock.getDelta());
    var elapsed = clock.elapsedTime;

    if (!gameState) return;

    // 1. 各舗石・二重接地影・水・コミカルな虫の更新
    for (var i = 0; i < socketVisuals.length; i++) {
      var sv = socketVisuals[i];
      var sk = sv.socket;

      if (sv.oldPileFlight) {
        var fl = sv.oldPileFlight;
        fl.t = Math.min(1, fl.t + dt / fl.dur);
        var e = 1 - Math.pow(1 - fl.t, 3);
        var arcY = Math.sin(fl.t * Math.PI) * 0.52;
        sv.oldMesh.position.set(
          fl.sx + (fl.tx - fl.sx) * e,
          fl.sy + (fl.ty - fl.sy) * e + arcY,
          fl.sz + (fl.tz - fl.sz) * e
        );
        sv.oldMesh.rotation.set(
          fl.sRotX * (1 - e),
          fl.sRotY + (fl.tRotY - fl.sRotY) * e,
          fl.sRotZ + (fl.tRotZ - fl.sRotZ) * e
        );
        sv.oldAO.position.x = sv.oldMesh.position.x;
        sv.oldAO.position.z = sv.oldMesh.position.z;
        sv.oldAO.position.y = Math.max(G.getTurfElevation(fl.tx, fl.tz) + 0.004, fl.ty - sk.spec.h * 0.5 + 0.003);
        if (fl.t >= 1) {
          sv.oldPileFlight = null;
        }
      } else if (sk.state === M.STONE_STATES.RAISED_CROOKED || sk.state === M.STONE_STATES.SLIP_BACK_CROOKED) {
        var idleNudge = (!pointerState.active &&
                         performance.now() - lastInteractionTime > 3000 &&
                         sk.sectionIndex === gameState.activeSectionIndex) ? 1.0 : 0.0;
        var wob = (sk.ambientWobble ? 0.018 : 0.0) + idleNudge * 0.022 + sv.wobblePulse * 0.06;
        var tiltR = sk.initialTiltDeg * Math.PI / 180;
        var targetY = -sk.spec.h * 0.5 + sk.initialLift + Math.abs(Math.sin(elapsed * 5.5 + sk.id)) * wob * 0.25;
        sv.oldMesh.position.x += (sk.x - sv.oldMesh.position.x) * Math.min(1, dt * 14);
        sv.oldMesh.position.z += (sk.z - sv.oldMesh.position.z) * Math.min(1, dt * 14);
        sv.oldMesh.position.y += (targetY - sv.oldMesh.position.y) * Math.min(1, dt * 14);
        sv.oldMesh.rotation.x = Math.cos(sk.tiltAxisAngle) * tiltR + Math.sin(elapsed * 11 + sk.id) * wob;
        sv.oldMesh.rotation.z = Math.sin(sk.tiltAxisAngle) * tiltR + Math.cos(elapsed * 10 + sk.id) * wob;
        sv.oldAO.position.x = sv.oldMesh.position.x;
        sv.oldAO.position.z = sv.oldMesh.position.z;
      }

      if (sv.wobblePulse > 0) {
        sv.wobblePulse = Math.max(0, sv.wobblePulse - dt * 2.8);
      }

      if (sv.newMesh.visible) {
        if (sv.newPopScale < 1) {
          sv.newPopScale = Math.min(1, sv.newPopScale + dt * 4.5);
          var overshoot = 1 + Math.sin(sv.newPopScale * Math.PI) * 0.16 * (1 - sv.newPopScale);
          var sVal = sv.newPopScale * overshoot;
          sv.newMesh.scale.set(sVal, sVal, sVal);
        } else {
          sv.newMesh.scale.set(1, 1, 1);
        }

        if (sv.tampBounce > 0) {
          sv.tampBounce = Math.max(0, sv.tampBounce - dt * 5.5);
        }

        if (sk.state !== M.STONE_STATES.DRAGGING_NEW) {
          var desiredCenterY;
          if (sk.state === M.STONE_STATES.PROUD_ALIGNED || sk.state === M.STONE_STATES.FLUSH_LOCKED) {
            desiredCenterY = -sk.spec.h * 0.5 + sk.currentLift - Math.sin(sv.tampBounce * Math.PI) * 0.012;
          } else {
            var groundUnder = (Math.abs(sk.newStoneX) > 1.28) ? G.getTurfElevation(sk.newStoneX, sk.newStoneZ) : 0.0;
            desiredCenterY = groundUnder + sk.spec.h * 0.5 + sk.newStoneY * 0.28;
          }
          var lerpK = Math.min(1, dt * 16);
          sv.newMesh.position.x += (sk.newStoneX - sv.newMesh.position.x) * lerpK;
          sv.newMesh.position.y += (desiredCenterY - sv.newMesh.position.y) * lerpK;
          sv.newMesh.position.z += (sk.newStoneZ - sv.newMesh.position.z) * lerpK;

          var extraWob = sv.wobblePulse * Math.sin(elapsed * 26) * 0.09;
          sv.newMesh.rotation.x += (sk.newStoneTiltX + extraWob - sv.newMesh.rotation.x) * lerpK;
          sv.newMesh.rotation.y += (sk.newStoneRotY - sv.newMesh.rotation.y) * lerpK;
          sv.newMesh.rotation.z += (sk.newStoneTiltZ - extraWob - sv.newMesh.rotation.z) * lerpK;
        }

        sv.newAO.position.x = sv.newMesh.position.x;
        sv.newAO.position.z = sv.newMesh.position.z;
        var aoBaseY = (Math.abs(sv.newMesh.position.x) > 1.28)
          ? (G.getTurfElevation(sv.newMesh.position.x, sv.newMesh.position.z) + 0.004)
          : 0.003;
        sv.newAO.position.y = aoBaseY;
        var hAbove = Math.max(0, sv.newMesh.position.y + sk.spec.h * 0.5);
        var aoSpread = 1.0 + hAbove * 0.85;
        sv.newAO.scale.set(aoSpread, 1, aoSpread);
      }

      if (sv.socketRing.visible && sk.state !== M.STONE_STATES.DRAGGING_NEW) {
        var pulse = 1.0 + Math.sin(elapsed * 4.8 + sk.id) * 0.08;
        if (sk.state === M.STONE_STATES.PROUD_ALIGNED) {
          sv.socketRing.position.set(sk.x, sk.currentLift + 0.008, sk.z);
          sv.socketRing.scale.setScalar(Math.min(sk.spec.w, sk.spec.d) * 1.55 * pulse);
        } else {
          sv.socketRing.position.set(sk.x, 0.012, sk.z);
          sv.socketRing.scale.setScalar(Math.min(sk.spec.w, sk.spec.d) * 1.95 * pulse);
        }
      }

      if (sv.waterMesh && sk.waterPool) {
        if (sk.waterPool.state === 'SEAM_SPLASHED_SETTLED') {
          sv.waterMesh.visible = false;
        } else {
          sv.waterMesh.position.y = -0.043 + Math.sin(elapsed * 3.8 + sk.id) * 0.004;
        }
      }

      if (sv.bugMesh && sv.bugMesh.visible && sk.bugEntity) {
        sv.bugAnimTime += dt;
        var durBug = 0.98;
        var tb = Math.min(1, sv.bugAnimTime / durBug);
        var bx = sv.bugStartX + (sk.bugEntity.targetFlowerX - sv.bugStartX) * tb;
        var bz = sv.bugStartZ + (sk.bugEntity.targetFlowerZ - sv.bugStartZ) * tb;
        var bugGroundY = (Math.abs(bx) > 1.28) ? G.getTurfElevation(bx, bz) : 0.0;
        var hop = (tb < 1)
          ? (Math.sin(tb * Math.PI) * sv.bugArcHeight + Math.abs(Math.sin(tb * Math.PI * 5)) * 0.028)
          : Math.abs(Math.sin(elapsed * 3.2 + sk.id)) * 0.015;

        sv.bugMesh.position.set(bx, bugGroundY + Math.max(0.0, hop), bz);
        sv.bugMesh.rotation.y = Math.atan2(
          sk.bugEntity.targetFlowerX - sv.bugStartX,
          sk.bugEntity.targetFlowerZ - sv.bugStartZ
        );
        sv.bugMesh.rotation.z = (tb < 1) ? Math.sin(elapsed * 22) * 0.14 : Math.sin(elapsed * 4) * 0.06;

        if (tb >= 0.45 && sk.bugEntity.inSocketBounds) {
          sk.bugEntity.inSocketBounds = false;
        }
        if (tb >= 1 && !sk.bugEntity.flowerBloomed) {
          sk.bugEntity.flowerBloomed = true;
          sk.bugEntity.state = 'RESTING_ON_FLOWER';
        }
        if (sv.targetFlowerMesh && sk.bugEntity.flowerBloomed) {
          var fPulse = 1.24 + Math.sin(elapsed * 5.0 + sk.id) * 0.09;
          sv.targetFlowerMesh.scale.set(fPulse, 1.0 + Math.sin(elapsed * 5.0 + sk.id) * 0.08, fPulse);
        }
      }
    }

    // 2. 花荷車の視覚追従（通常時は targetZ + 0.95 で手前石と完全分離、フィナーレ時は z=-17.20m のアーチ奥花市場屋台前まで前進）
    if (flowerCartRefs) {
      var prevCartZ = flowerCartRefs.group.position.z;
      var visualTargetZ = gameState.allCompleted ? -17.20 : (gameState.flowerCart.targetZ + 0.95);
      var dzCart = visualTargetZ - prevCartZ;
      if (Math.abs(dzCart) > 0.004) {
        var cartSpeed = gameState.allCompleted ? 3.25 : 1.72;
        var stepZ = Math.sign(dzCart) * Math.min(Math.abs(dzCart), dt * cartSpeed);
        flowerCartRefs.group.position.z += stepZ;
        // 8本スポーク鍛鉄タイヤ車輪（外径半径 0.140m）の物理回転
        var wheelRot = stepZ / 0.140;
        for (var w = 0; w < flowerCartRefs.wheels.length; w++) {
          flowerCartRefs.wheels[w].rotation.x += wheelRot;
        }
        flowerCartRefs.group.position.y = Math.abs(Math.sin(flowerCartRefs.group.position.z * 8.5)) * 0.005;

        // フィナーレで石造りアーチ門(z=-15.4m)をくぐり広場へ入った瞬間の祝福花びらシャワー
        if (gameState.allCompleted && !finalePlazaBurstDone && flowerCartRefs.group.position.z <= -15.6) {
          finalePlazaBurstDone = true;
          spawnBurstParticles('PETAL', 0, 1.2, -16.8, 22);
          spawnBurstParticles('PETAL', -1.2, 1.1, -17.4, 12);
          spawnBurstParticles('PETAL',  1.2, 1.1, -17.4, 12);
        }
      } else if (gameState.flowerCart.state === 'ROLLING_FORWARD') {
        gameState.flowerCart.state = 'PARKED_ON_LEVEL_ROAD';
      }
    }

    // 3. 六角街灯の連鎖暖色点灯と麻ロープ上の三角旗アニメーション
    if (envRefs) {
      for (var li = 0; li < envRefs.lanterns.length; li++) {
        var lan = envRefs.lanterns[li];
        var secL = gameState.sections[lan.sectionIndex];
        if (secL.lanternState === 'GLOWING_WARM' && lan.litProgress < 1) {
          lan.litProgress = Math.min(1, lan.litProgress + dt * 2.2);
          lan.globe.material = mats.matLanternGlassLitMesh;
          lan.pointLight.intensity = lan.litProgress * 1.35;
        }
      }

      for (var fi = 0; fi < envRefs.flagRecords.length; fi++) {
        var fr = envRefs.flagRecords[fi];
        var secF = gameState.sections[fr.sectionIndex];
        var amp = (secF.garlandState === 'FLUTTERING_CELEBRATION') ? 0.34 : 0.075;
        var spdF = (secF.garlandState === 'FLUTTERING_CELEBRATION') ? 5.2 : 1.7;
        flagDummy.position.set(fr.x, fr.y, fr.z);
        flagDummy.rotation.set(
          Math.sin(elapsed * spdF + fr.phase) * amp,
          fr.yaw,
          Math.cos(elapsed * (spdF * 0.7) + fr.phase) * amp * 0.32
        );
        flagDummy.scale.set(1, 1, 1);
        flagDummy.updateMatrix();
        envRefs.flagInst.setMatrixAt(fi, flagDummy.matrix);
      }
      envRefs.flagInst.instanceMatrix.needsUpdate = true;
    }

    // 4. パーティクル・目地共鳴リングの更新
    for (var pi = particles.length - 1; pi >= 0; pi--) {
      var pt = particles[pi];
      pt.age += dt;
      if (pt.age >= pt.maxAge) {
        worldRoot.remove(pt.mesh);
        particles.splice(pi, 1);
        continue;
      }
      pt.vy -= pt.gravity * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;
      if (pt.kind === 'PETAL') {
        pt.mesh.rotation.x += pt.spinX * dt;
        pt.mesh.rotation.z += pt.spinZ * dt;
      }
      if (pt.mesh.position.y < 0.01) {
        pt.mesh.position.y = 0.01;
        pt.vy = Math.abs(pt.vy) * 0.25;
      }
      var fade = 1 - pt.age / pt.maxAge;
      pt.mesh.scale.setScalar(Math.max(0.05, fade));
    }

    for (var wi = seamWaves.length - 1; wi >= 0; wi--) {
      var sw = seamWaves[wi];
      sw.age += dt;
      if (sw.age >= sw.maxAge) {
        worldRoot.remove(sw.mesh);
        seamWaves.splice(wi, 1);
        continue;
      }
      var tw = sw.age / sw.maxAge;
      var sc = sw.startScale + (sw.endScale - sw.startScale) * (1 - Math.pow(1 - tw, 2));
      sw.mesh.scale.set(sc, sc, 1);
      sw.mesh.position.y = 0.012 + (1 - tw) * 0.01;
    }

    // 5. 検証済みカメラ視野の動的移動（手前の荷車・現在区画の石・道の先の花市場アーチ広場を同時収容）
    camFocus.tapPunchY *= Math.pow(0.05, dt);
    if (!pointerState.active) {
      camFocus.orbitYawOffset *= Math.pow(0.25, dt);
      camFocus.orbitPitchOffset *= Math.pow(0.25, dt);
    }

    var desiredCamPos = new THREE.Vector3();
    var desiredLookAt = new THREE.Vector3();

    if (gameState.allCompleted) {
      camFocus.finaleTimer += dt;
      var cartCurrZ = flowerCartRefs ? flowerCartRefs.group.position.z : -17.2;
      var sweepAngle = Math.sin(camFocus.finaleTimer * 0.36) * 0.48;
      var camFollowZ = Math.max(-10.2, cartCurrZ + 6.8);
      desiredCamPos.set(
        0.55 + Math.sin(sweepAngle) * 3.5 + camFocus.orbitYawOffset * 1.4,
        4.25 + camFocus.orbitPitchOffset * 0.8,
        camFollowZ
      );
      desiredLookAt.set(
        0.0,
        0.30,
        Math.min(-15.5, cartCurrZ - 1.1)
      );
    } else {
      var activeSecZ = -gameState.activeSectionIndex * M.SECTION_DEPTH;
      var stageHeightBoost = (gameState.currentStage - 1) * 0.18;
      var stageBackBoost = (gameState.currentStage - 1) * 0.20;

      desiredCamPos.set(
        0.26 + camFocus.dragParallaxX + camFocus.orbitYawOffset * 1.35,
        3.08 + stageHeightBoost + camFocus.orbitPitchOffset * 0.75 + camFocus.tapPunchY,
        activeSecZ + 5.20 + stageBackBoost + camFocus.dragParallaxZ
      );
      desiredLookAt.set(
        0.0 + camFocus.dragParallaxX * 0.85 + camFocus.orbitYawOffset * 0.30,
        -0.14,
        activeSecZ - 2.35 + camFocus.dragParallaxZ * 0.75
      );
    }

    var camLerp = Math.min(1, dt * (gameState.allCompleted ? 2.4 : 6.2));
    camFocus.pos.lerp(desiredCamPos, camLerp);
    camFocus.look.lerp(desiredLookAt, camLerp);
    camera.position.copy(camFocus.pos);
    camera.lookAt(camFocus.look);

    // 左斜め横・仰角約35°からの斜光太陽シャドウを現在注視領域にタイト追従（ピーターパン現象ゼロ）
    sunLight.position.set(camFocus.look.x - 7.2, 5.4, camFocus.look.z + 2.2);
    sunLight.target.position.set(camFocus.look.x, 0, camFocus.look.z + 0.35);
    sunLight.target.updateMatrixWorld();

    updateIdleFingerHint(elapsed);
    renderer.render(scene, camera);
  }

  // 起動
  buildGameWorld();
  animate();
})();

/* ============================================================================
 * 【3D品質仕様 完了条件5：全マテリアルと使用マップの対応表】
 * 本プロジェクトで使用する全38マテリアルの素材名・適用対象・解像度・使用マップ一覧
 * （Mesh用マテリアルとInstancedMesh用マテリアルは Three.js r128 互換のため完全に分離）
 *
 * No | マテリアル名               | 素材種別・適用対象                                   | テクスチャ解像度 | 使用マップ・シェーダ構成
 * ---|----------------------------|------------------------------------------------------|------------------|--------------------------------------------
 *  1 | matJointEarthMesh          | 暗色目地土（道路目地床・37穴の4面内壁・めくれ土塊）  | 1024x1024        | map, normalMap, roughnessMap (+ IBL)
 *  2 | matSandRoadbedMesh         | 湿潤基礎砂土（37穴の底砂床ビネット・砂煙粒 Mesh）    | 1024x1024        | map, normalMap, roughnessMap (+ IBL)
 *  3 | matFillerCobbleInst        | 周囲石畳（3形状×5石色の通り・円形広場 InstancedMesh）| 512x512          | map, normalMap, roughnessMap (+ instanceColor, IBL)
 *  4 | matOldStoneMesh            | 古い舗石（冷暗色スレート・亀裂・泥染み・苔37個 Mesh）| 512x512          | map, normalMap, roughnessMap (+ IBL)
 *  5 | matNewStoneMesh            | 新しい舗石（蜂蜜色砂岩・平行ノミ跡面取り石37個 Mesh）| 512x512          | map, normalMap, roughnessMap (+ IBL)
 *  6 | matPebbleStoneMesh         | 動的丸小石（第2・3段階の穴から跳ねる小石 Mesh）      | 512x512          | map, normalMap, roughnessMap (+ IBL)
 *  7 | matRoadsidePebbleInst      | 路肩小石（非球体変形小石群90個 InstancedMesh）       | 512x512          | map, normalMap, roughnessMap (+ instanceColor, IBL)
 *  8 | matCurbBrickInst           | 道路縁石（テラコッタ砂岩縁石90個 InstancedMesh）     | 512x512          | map, normalMap, roughnessMap (+ instanceColor, IBL)
 *  9 | matDryStoneWallInst        | 野面積み石垣（低い石垣6スパン・角石柱ピア4基 Inst）  | 512x512          | map, normalMap, roughnessMap (+ instanceColor, IBL)
 * 10 | matMasonryStoneMesh        | 彫刻石材（9楔石歓迎アーチ門・2段石噴水・街灯台座等） | 512x512          | map, normalMap, roughnessMap (+ IBL)
 * 11 | matCottageStuccoMesh       | 漆喰壁（中景コテージ4棟のクリーム漆喰壁 Mesh）       | 512x512          | map, normalMap, roughnessMap (+ IBL)
 * 12 | matTerracottaRoofMesh      | 瓦・素焼鉢（コテージ急勾配瓦屋根・荷車と屋台の鉢）   | 512x512          | map, normalMap, roughnessMap (+ IBL)
 * 13 | matWoodTimberMesh          | 油引き堅木（主役花荷車5枚底板・枠・スポーク・幌骨等）| 512x512          | map, normalMap, roughnessMap (+ IBL)
 * 14 | matWoodFenceInst           | 風化割材（傾き木柵・道端の古石受け台10基 Instanced） | 512x512          | map, normalMap, roughnessMap (+ instanceColor, IBL)
 * 15 | matTreeBarkInst            | 樹木樹皮（3樹種24本の根張り分岐幹 InstancedMesh）    | 512x512          | map, normalMap, roughnessMap (+ instanceColor, IBL)
 * 16 | matClothCanopyMesh         | 厚手帆布幌（深紅×生成り×深緑縁・透過付き幌＆屋台屋根）| 1024x1024       | map, normalMap, roughnessMap, emissiveMap (+ IBL)
 * 17 | matClothBuntingInst        | ガーランド旗（4色織り布の三角旗64枚 InstancedMesh）  | 512x512          | map, normalMap, roughnessMap (+ instanceColor, IBL)
 * 18 | matHempRopeMesh            | 撚り麻ロープ（街灯と木柵・アーチを結ぶ16本＋門ロープ）| 512x512         | map, normalMap, roughnessMap (+ IBL)
 * 19 | matWroughtIronMesh         | 槌目黒鍛鉄（鉄タイヤ・L字金具・六角街灯・アーチ唐草）| 512x512          | map, normalMap, roughnessMap (metalness:0.86 + IBL)
 * 20 | matBronzeMetalMesh         | 磨き真鍮（ハブキャップ・取手・街灯宝珠＆バーナー芯） | 512x512          | map, normalMap, roughnessMap (metalness:0.90 + IBL)
 * 21 | matGrassGroundMesh         | 芝生大地（起伏・赤土路肩・木陰濃淡付き大地 Mesh）    | 1024x1024        | map, normalMap, roughnessMap (+ vertexColors, IBL)
 * 22 | matFoliageCrownInst        | 樹木葉群（3樹種24本の有機凹凸樹冠・ツタ・尾根糸杉）  | 512x512          | map, normalMap, roughnessMap (+ instanceColor, IBL)
 * 23 | matFoliageLeafMesh         | 植物葉・苔（荷車・吊り鉢・窓辺の反り葉＆古石・穴縁苔）| 512x512         | map, normalMap, roughnessMap (+ vertexColors, IBL)
 * 24 | matGrassTuftInst           | 立体草束（6枚3節カーブ草葉420株 InstancedMesh）      | 1024x1024        | map, normalMap, roughnessMap (+ instanceColor, IBL)
 * 25 | matFlowerPetalMesh         | 多弁立体花（荷車18輪・屋台・吊り鉢・退避花・舞う花弁）| 512x512         | map, normalMap, roughnessMap (+ vertexColors, IBL)
 * 26 | matFlowerPetalInst         | 道端野花（茎・葉2枚・5弁花統合の野花95株 Instanced） | 512x512          | map, normalMap, roughnessMap (+ vertexColors, instanceColor)
 * 27 | matWaterPoolMesh           | 水面・噴水（第3段階水たまり・水滴・2段噴水水盤＆水柱）| 512x512         | map, normalMap, roughnessMap (MeshPhysical, clearcoat:1.0)
 * 28 | matLadybugShellMesh        | 甲殻A（テントウムシのクリアコート水玉殻 Mesh）       | 512x512          | map, normalMap, roughnessMap (MeshPhysical, clearcoat:0.92)
 * 29 | matRolyPolyShellMesh       | 甲殻B（ダンゴムシのクリアコート丸節殻 Mesh）         | 512x512          | map, normalMap, roughnessMap (MeshPhysical, clearcoat:0.92)
 * 30 | matBugEyeWhiteMesh         | 虫の艶白目（クリアコート白目 Mesh）                  | 512x512          | map, normalMap, roughnessMap (MeshPhysical, clearcoat:0.90)
 * 31 | matBugEyePupilMesh         | 虫の光沢黒目（クリアコート黒目 Mesh）                | 512x512          | map, normalMap, roughnessMap (MeshPhysical, clearcoat:0.95)
 * 32 | matLanternGlassUnlitMesh   | 透明街灯ガラス（内部バーナーが透ける六角ガラス Mesh）| 512x512          | map, normalMap, roughnessMap (MeshPhysical, opacity:0.46)
 * 33 | matLanternGlassLitMesh     | 発光街灯ガラス（開通連鎖で暖色点灯する六角ガラス）   | 512x512          | map, emissiveMap, normalMap, roughnessMap (MeshPhysical)
 * 34 | matGuideAccentMesh         | 発光ガイド（仮収まり波紋・縁乗り誘導3Dアーク・共鳴波）| 512x512         | map, emissiveMap, normalMap, roughnessMap
 * 35 | matDistantHillMesh         | 遠景3層山並み（48分割の非対称3層稜線ヒルズ Mesh）    | 頂点カラー       | vertexColors:true (roughness:0.96)
 * 36 | matCloudPuffMesh           | 立体雲塊（青空に浮かぶ非球体の立体雲クラスター Mesh）| 頂点カラー       | vertexColors:true (fog:false)
 * 37 | matContactAOMesh           | 二重接地影（全舗石・穴底・荷車4輪・建築・木の接地AO）| 512x512          | map (MultiplyBlending, 2段減衰, toneMapped:false, fog:false)
 * 38 | matSkyGradientDome         | 空ドーム（天頂ディープブルー〜地平ミストの頂点空）   | 頂点カラー       | vertexColors:true (BackSide, fog:false)
 *
 * ============================================================================
 * 【インタラクティブ実装の完了条件4：3つの具体的入力値と排他的到達状態の検証対応表】
 * 対象操作: Section 0, Socket 0 (穴中心 x = -0.52m, z = 0.44m, 石幅 W = 0.35m, 吸着半径 R = W*1.20 = 0.420m)
 * 検証関数: window.__verifyInteractiveStates() を実行すると下記3ケース＋連鎖伝播の自動アサーション結果を返す。
 *
 * [ケース1：穴付近へのドロップ入力 → 目標成立状態]
 *  - 具体的入力値: { dropWorldX: -0.44, dropWorldZ: 0.38 }
 *  - 発火条件式  : Math.hypot(dropWorldX - (-0.52), dropWorldZ - 0.44) <= 0.35 * 1.20  (d = 0.100m <= 0.420m)
 *  - 到達状態ID  : STATE_PROUD_ALIGNED
 *  - 構造変化    : 石が水平補正されて穴に仮収まり(残り浮き+2.5cm)し、叩き波紋リングが出現。
 *                  次に実行可能な操作が ["TAP_TAMP"] に切り替わり、タップで STATE_FLUSH_LOCKED (段差0cm) へ進行可能になる。
 *
 * [ケース2：穴から離れた道路舗装上へのドロップ入力 → 自動補正なしの目標不成立状態①（縁乗り制約違反）]
 *  - 具体的入力値: { dropWorldX: 0.25, dropWorldZ: 0.44 }
 *  - 発火条件式  : d > 0.420m && Math.abs(dropWorldX) <= 1.25  (d = 0.770m > 0.420m, |x| = 0.250m <= 1.250m)
 *  - 到達状態ID  : STATE_RIM_PERCHED_MISPLACED
 *  - 構造変化    : 自動補正で穴に入らず既存の石畳上に傾いて乗り上げ静止し、石から穴を指す3D誘導アーチ(rimHintArc)が出現。
 *                  TAP_TAMP は無効化(叩いても空振り揺れのみ)され、次に実行可能な操作は ["DRAG_REPOSITION_FROM_RIM"] のみとなる。
 *
 * [ケース3：道路幅の外側（芝生領域）へのドロップ入力 → 自動補正なしの目標不成立状態②（道外落下）]
 *  - 具体的入力値: { dropWorldX: 1.68, dropWorldZ: 0.44 }
 *  - 発火条件式  : Math.abs(dropWorldX) > 1.25  (|x| = 1.680m > 1.250m)
 *  - 到達状態ID  : STATE_OFFROAD_TURF_DROPPED
 *  - 構造変化    : 自動補正を行わず道外の芝生法面へ落下・傾斜静止し、芝生の凹みリングマーカー(turfRing)が出現。
 *                  TAP_TAMP は無効化され、次に実行可能な操作は芝生からの回収ドラッグ ["DRAG_RETRIEVE_FROM_TURF"] のみとなる。
 *
 * [2段階以上の状態伝播（連鎖）ルール]
 *  - 連鎖系統A: 古い石の引き抜き(EXTRACTED) → 脇の古石山へ蓄積 ＋ 穴底の要素B(水しぶき / 丸っこい虫 / 小石)が条件発火
 *               → 虫が草花へ退避して要素C(道端の花)が開花バウンス ＆ 新しい舗石が待機ポップアップ。
 *  - 連鎖系統B: 最後のタップで舗石Aが STATE_FLUSH_LOCKED 到達 → 区画Bの全穴面一判定が発火し surfaceState = 'LEVEL_PASSABLE' へ遷移
 *               → 待機していた木製荷車Cが ROLLING_FORWARD へ遷移し平らになった1.8m区画へ前進
 *               → 区画脇の街灯Dが GLOWING_WARM に暖色点灯し、布ガーランド旗が祝福揺れへ遷移。
 * ============================================================================ */
