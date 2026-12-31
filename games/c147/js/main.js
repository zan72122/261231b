/**
 * 『でこぼこみちの いしなおし』(Dekoboko Michi 3D)
 * Three.js r128 Main Scene, Dynamic Perspective Camera, Touch/Drag/Tap Interaction & Verification Hook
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

  // Three.js r128 レンダラー初期化（白飛ばし防止 ACESFilmicToneMapping + リアルソフトシャドウ）
  var renderer = new THREE.WebGLRenderer({
    canvas: canvas,
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  var scene = new THREE.Scene();
  // 遠景フォグで14.4mの通りの奥行きを演出
  scene.fog = new THREE.Fog(0xc6dec4, 11.5, 36.0);
  scene.environment = T.createProceduralEnvironment(renderer);

  // 本物の透視投影カメラ（操作・進行に応じて位置・注視点・遠近が動的に変化する）
  var camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.12, 85);
  camera.position.set(0, 3.15, 3.10);

  // 空グラデーションドーム
  var skyDome = G.createSkyGradientDome();
  scene.add(skyDome);

  // 照明（太陽光シャドウ＋空地バウンス光）
  var hemiLight = new THREE.HemisphereLight(0xd9eeff, 0x4b6335, 0.62);
  scene.add(hemiLight);

  var sunLight = new THREE.DirectionalLight(0xfff1d6, 1.18);
  sunLight.position.set(5.5, 9.5, 5.0);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 1.0;
  sunLight.shadow.camera.far = 28.0;
  sunLight.shadow.camera.left = -5.5;
  sunLight.shadow.camera.right = 5.5;
  sunLight.shadow.camera.top = 6.5;
  sunLight.shadow.camera.bottom = -6.5;
  sunLight.shadow.bias = -0.0006;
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

  // 共有エフェクトジオメトリ
  var dropletGeo = new THREE.SphereGeometry(0.024, 16, 12);
  var sandParticleGeo = new THREE.SphereGeometry(0.018, 10, 8);
  var petalParticleGeo = new THREE.SphereGeometry(0.032, 12, 10);
  var pebbleDynamicGeo = new THREE.SphereGeometry(0.034, 14, 10);
  var ringGuideGeo = new THREE.TorusGeometry(0.22, 0.016, 12, 32);
  ringGuideGeo.rotateX(Math.PI * 0.5);

  // カメラ制御変数（ドラッグ追従・背景オービット・タップ衝撃・フィナーレ俯瞰）
  var camFocus = {
    pos: new THREE.Vector3(0, 3.15, 3.10),
    look: new THREE.Vector3(0, -0.05, -0.25),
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
    mode: 'NONE', // 'DRAG_OLD' | 'DRAG_NEW' | 'TAMP_CANDIDATE' | 'CAMERA_PEEK'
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
   * パーティクル生成（水しぶき 20〜30cm / 砂煙 / 祝福の花びら / 転がる小石）
   */
  function spawnBurstParticles(kind, originX, originY, originZ, count) {
    for (var i = 0; i < count; i++) {
      var ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      var spd = (kind === 'WATER') ? (0.35 + Math.random() * 0.45)
              : (kind === 'PEBBLE') ? (0.55 + Math.random() * 0.55)
              : (kind === 'PETAL') ? (0.25 + Math.random() * 0.65)
              : (0.28 + Math.random() * 0.42);
      // 水しぶきは 20〜30cm (vy ≈ 2.0〜2.45 m/s under g=9.8 -> peak h = v^2/(2g) ≈ 0.21〜0.30m)
      var vy = (kind === 'WATER') ? (2.02 + Math.random() * 0.40)
             : (kind === 'PEBBLE') ? (1.45 + Math.random() * 0.45)
             : (kind === 'PETAL') ? (1.15 + Math.random() * 0.85)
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
        originX + (Math.random() - 0.5) * 0.10,
        originY,
        originZ + (Math.random() - 0.5) * 0.10
      );
      if (kind === 'PETAL') {
        mesh.scale.set(1.2, 0.35, 0.9);
      } else if (kind === 'PEBBLE') {
        mesh.scale.set(1.0, 0.65, 0.85);
      }
      mesh.castShadow = (kind === 'PEBBLE');
      worldRoot.add(mesh);

      particles.push({
        kind: kind,
        mesh: mesh,
        vx: Math.cos(ang) * spd,
        vy: vy,
        vz: Math.sin(ang) * spd,
        gravity: (kind === 'PETAL') ? 1.8 : 9.6,
        age: 0,
        maxAge: (kind === 'PETAL') ? 1.8 : (kind === 'PEBBLE' ? 1.25 : 0.68)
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
   * 縁乗り制約違反（STATE_RIM_PERCHED_MISPLACED）時に石から穴へ伸びる3D誘導アーチを更新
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
   * 全3段階・8区画・37個の舗石とギミックの3Dシーン一式を構築／リセット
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

    // 街並み環境・背景石畳・街灯・ガーランド構築
    envRefs = G.buildStreetEnvironment(worldRoot, gameState, mats);

    // 連鎖で前進するお花の荷車
    flowerCartRefs = G.createFlowerCartGroup(mats);
    flowerCartRefs.group.position.set(0, 0.0, gameState.flowerCart.z);
    worldRoot.add(flowerCartRefs.group);

    // 37個の対象穴・古い浮いた舗石・新しい舗石・接触影・水・虫を構築
    for (var i = 0; i < gameState.sockets.length; i++) {
      var sk = gameState.sockets[i];
      var stoneGeo = G.getBeveledStoneGeometry(sk.spec.w, sk.spec.d, sk.spec.h);

      // 古い浮いた石 Mesh
      var oldMesh = new THREE.Mesh(stoneGeo, mats.matOldStoneMesh);
      oldMesh.castShadow = true;
      oldMesh.receiveShadow = true;
      oldMesh.userData = { socketId: sk.id, role: 'OLD_STONE' };
      var oldCenterY = -sk.spec.h * 0.5 + sk.initialLift;
      oldMesh.position.set(sk.x, oldCenterY, sk.z);
      var tiltRad = sk.initialTiltDeg * Math.PI / 180;
      oldMesh.rotation.set(
        Math.cos(sk.tiltAxisAngle) * tiltRad,
        ((sk.id * 19) % 7 - 3) * 0.015,
        Math.sin(sk.tiltAxisAngle) * tiltRad
      );
      worldRoot.add(oldMesh);

      var oldAO = G.createContactAOMesh(mats.matContactAOMesh, sk.spec.w * 1.24, sk.spec.d * 1.24, 0.003);
      oldAO.position.x = sk.x;
      oldAO.position.z = sk.z;
      worldRoot.add(oldAO);

      // 新しい舗石 Mesh（古い石を外した瞬間にポコンと出現する）
      var newMesh = new THREE.Mesh(stoneGeo, mats.matNewStoneMesh);
      newMesh.castShadow = true;
      newMesh.receiveShadow = true;
      newMesh.visible = false;
      newMesh.userData = { socketId: sk.id, role: 'NEW_STONE' };
      newMesh.position.set(sk.supplyHomeX, sk.spec.h * 0.5 + 0.02, sk.supplyHomeZ);
      worldRoot.add(newMesh);

      var newAO = G.createContactAOMesh(mats.matContactAOMesh, sk.spec.w * 1.22, sk.spec.d * 1.22, 0.003);
      newAO.visible = false;
      worldRoot.add(newAO);

      // 穴のガイド／仮収まりタップ波紋リング
      var socketRing = new THREE.Mesh(ringGuideGeo, mats.matGuideAccentMesh);
      socketRing.position.set(sk.x, 0.014, sk.z);
      socketRing.visible = false;
      worldRoot.add(socketRing);

      // 道外芝生落下時の芝生クローバーリングマーカー
      var turfRing = new THREE.Mesh(ringGuideGeo, mats.matGrassGroundMesh);
      turfRing.visible = false;
      worldRoot.add(turfRing);

      // 第3段階：穴底の澄んだ水たまり
      var waterMesh = null;
      if (sk.underneathType === 'WATER') {
        var wGeo = new THREE.CylinderGeometry(
          Math.min(sk.spec.w, sk.spec.d) * 0.40,
          Math.min(sk.spec.w, sk.spec.d) * 0.36,
          0.018,
          24
        );
        waterMesh = new THREE.Mesh(wGeo, mats.matWaterPoolMesh);
        waterMesh.position.set(sk.x, -0.044, sk.z);
        worldRoot.add(waterMesh);
      }

      // 第3段階：コミカルな虫と退避先の道端のお花
      var bugMesh = null;
      var targetFlowerMesh = null;
      if (sk.bugEntity) {
        bugMesh = G.createComicalBugMesh(sk.bugEntity.species, mats);
        bugMesh.position.set(sk.x, -0.050, sk.z);
        bugMesh.visible = false;
        worldRoot.add(bugMesh);

        var flGeo = new THREE.SphereGeometry(0.085, 16, 14);
        targetFlowerMesh = new THREE.Mesh(flGeo, mats.matFlowerPetalMesh);
        targetFlowerMesh.position.set(sk.bugEntity.targetFlowerX, 0.065, sk.bugEntity.targetFlowerZ);
        targetFlowerMesh.scale.set(1.2, 0.55, 1.2);
        targetFlowerMesh.castShadow = true;
        worldRoot.add(targetFlowerMesh);
      }

      socketVisuals.push({
        socket: sk,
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

        // 補間アニメーション状態
        oldPileFlight: null,   // { t, dur, sx, sy, sz, tx, ty, tz, sRotY, tRotY, tRotZ }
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

    camFocus.pos.set(0, 3.15, 3.10);
    camFocus.look.set(0, -0.05, -0.25);
    camFocus.orbitYawOffset = 0;
    camFocus.orbitPitchOffset = 0;
    camFocus.finaleTimer = 0;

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
      // アクティブ区画およびその隣接未完了石を操作対象にする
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

    // 指の当たり判定を少し広げて近傍の操作可能な石を拾う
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

    // 古い石が脇の石積みの山へ放物線で飛んで積み上がる
    var slot = evalResult.pileSlot;
    sv.oldPileFlight = {
      t: 0,
      dur: 0.42,
      sx: sv.oldMesh.position.x,
      sy: sv.oldMesh.position.y,
      sz: sv.oldMesh.position.z,
      tx: slot.x,
      ty: slot.y,
      tz: slot.z,
      sRotX: sv.oldMesh.rotation.x,
      sRotY: sv.oldMesh.rotation.y,
      sRotZ: sv.oldMesh.rotation.z,
      tRotY: slot.rotY,
      tRotZ: slot.rotZ
    };

    // 第2段階：小石がコロッと脇へ跳ねる
    if (sk.underneathType === 'PEBBLES') {
      spawnBurstParticles('PEBBLE', sk.x, -0.01, sk.z, 3);
    }

    // 第3段階：水たまりから 20〜30cm のコミカルな水しぶきが上がる
    if (sk.underneathType === 'WATER') {
      audio.playWaterSplash();
      spawnBurstParticles('WATER', sk.x, -0.01, sk.z, 14);
    }

    // 第3段階：まん丸で可愛いダンゴムシ／テントウムシがポヨンと飛び出し草花へトコトコ走る (0.8〜1.2秒)
    if (sk.bugEntity && sv.bugMesh) {
      audio.playBugBoing();
      sv.bugMesh.visible = true;
      sv.bugAnimTime = 0.001;
      sv.bugStartX = sk.x;
      sv.bugStartZ = sk.z;
      sv.bugArcHeight = 0.14;
    }

    // 新しい舗石がすぐ脇にポコンとポップアップ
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
      // 目標成立①：磁石のようにカポッと枠に吸い込まれ仮収まり
      audio.playSnapSeat();
      spawnBurstParticles('SAND', sk.x, 0.02, sk.z, 7);
      sv.tampBounce = 1.0;
      sv.socketRing.visible = true;

      // 虫がまだ穴の中にいた場合の「ぷいん！」安全退避
      if (evalResult.chainEvents && evalResult.chainEvents.length > 0 && sv.bugMesh) {
        audio.playBugBoing();
        sv.bugStartX = sv.bugMesh.position.x;
        sv.bugStartZ = sv.bugMesh.position.z;
        sv.bugAnimTime = 0.001;
        sv.bugArcHeight = 0.28;
      }
    } else if (evalResult.reachedStateId === M.STONE_STATES.RIM_PERCHED_MISPLACED) {
      // 目標不成立①（自動補正なし）：周囲の石畳に乗り上げて傾いたまま静止し、穴への3D誘導アーチを表示
      audio.playRimPerch();
      sv.wobblePulse = 1.0;
      sv.socketRing.visible = true;
      sv.rimHintArc = buildRimHintArcMesh(sk.newStoneX, sk.newStoneZ, sk.x, sk.z);
      worldRoot.add(sv.rimHintArc);
    } else if (evalResult.reachedStateId === M.STONE_STATES.OFFROAD_TURF_DROPPED) {
      // 目標不成立②（自動補正なし）：道外の芝生に落ちて草輪マーカーが出現
      audio.playTurfDrop();
      spawnBurstParticles('SAND', sk.newStoneX, 0.03, sk.newStoneZ, 6);
      sv.turfRing.position.set(sk.newStoneX, 0.015, sk.newStoneZ);
      sv.turfRing.scale.set(sk.spec.w * 2.4, sk.spec.d * 2.4, 1);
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
        // 穴の外（縁乗りや芝生上）で叩いた場合は沈まず「コツン」と傾き揺れだけ返る
        audio.playRimPerch();
        sv.wobblePulse = 1.0;
      }
      return;
    }

    // カメラにも心地よい微細タップ衝撃を入れて3D手応えを強調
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

    // ピタッと段差0cmで面一ロック！
    audio.playFlushLock();
    sv.socketRing.visible = false;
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
          spawnBurstParticles('PETAL', (f % 2 === 0 ? -0.6 : 0.6), 0.7, -f * 1.8, 8);
        }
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
      // 石以外の背景をドラッグするとカメラの視点角度が少し動き、立体遠近を自在に覗き込める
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
        // 仮収まり状態の石はタップで叩き込む対象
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

    // ドラッグ操作連動のリアル透視カメラ遠近シフト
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
        // 十分な距離ドラッグした瞬間に「スポッ！」と気持ちよく抜けて脇の山へ飛ぶ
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
        // 抜ける直前の粘る手応え表現
        var resist = 0.55;
        sv.oldMesh.position.x = sk.x + pullDx * resist;
        sv.oldMesh.position.z = sk.z + pullDz * resist;
        sv.oldMesh.position.y = -sk.spec.h * 0.5 + sk.initialLift + Math.min(0.08, pullDist * 0.35);
      }
    } else if (pointerState.mode === 'DRAG_NEW') {
      var clampedX = Math.max(-2.25, Math.min(2.25, pointerState.currWorldX));
      var clampedZ = Math.max(activeZ - 1.65, Math.min(activeZ + 1.65, pointerState.currWorldZ));
      sv.newMesh.position.set(clampedX, sk.spec.h * 0.5 + 0.14, clampedZ);

      // 穴の吸着圏内に入ると石がスッと水平に向き、穴のガイドリングが輝く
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
          // 引き抜き不足の空振り戻り
          audio.playSlipBack();
          sv.wobblePulse = 0.85;
        }
      }
    } else if (mode === 'DRAG_NEW') {
      // 縁乗り状態や芝生落下状態でほぼ動かさずタップだけした場合は空振りタップ判定を実行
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

  // サウンド切替＆もういちど遊ぶボタン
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
   * 毎フレームの3D物理補間・連鎖アニメーション・動的透視カメラ更新
   */
  var flagDummy = new THREE.Object3D();

  function animate() {
    requestAnimationFrame(animate);
    var dt = Math.min(0.05, clock.getDelta());
    var elapsed = clock.elapsedTime;

    if (!gameState) return;

    // 1. 各舗石・接触影・水・コミカルな虫の更新
    for (var i = 0; i < socketVisuals.length; i++) {
      var sv = socketVisuals[i];
      var sk = sv.socket;

      // 古い石の脇積みフライト補間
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
        sv.oldAO.position.y = Math.max(0.003, fl.ty - sk.spec.h * 0.5 + 0.003);
        if (fl.t >= 1) {
          sv.oldPileFlight = null;
        }
      } else if (sk.state === M.STONE_STATES.RAISED_CROOKED || sk.state === M.STONE_STATES.SLIP_BACK_CROOKED) {
        // 第3段階の下に虫や水がある石、または3秒無操作の対象石はカタカタと可愛く揺れる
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

      // 新しい舗石の位置・スケール・叩きバウンス更新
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
            // 上面が sk.currentLift (FLUSH_LOCKED時は 0.000m!) になる中心Y座標
            desiredCenterY = -sk.spec.h * 0.5 + sk.currentLift - Math.sin(sv.tampBounce * Math.PI) * 0.012;
          } else {
            desiredCenterY = sk.spec.h * 0.5 + sk.newStoneY * 0.35;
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

        // 新しい石の接触影（高さが下がるほど濃く引き締まる）
        sv.newAO.position.x = sv.newMesh.position.x;
        sv.newAO.position.z = sv.newMesh.position.z;
        sv.newAO.position.y = (sk.state === M.STONE_STATES.OFFROAD_TURF_DROPPED) ? -0.012 : 0.003;
        var hAbove = Math.max(0, sv.newMesh.position.y + sk.spec.h * 0.5);
        var aoSpread = 1.0 + hAbove * 0.85;
        sv.newAO.scale.set(aoSpread, 1, aoSpread);
      }

      // 穴のガイド／仮収まりタップリングの脈動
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

      // 第3段階：水たまりの水面揺らぎ
      if (sv.waterMesh && sk.waterPool) {
        if (sk.waterPool.state === 'SEAM_SPLASHED_SETTLED') {
          sv.waterMesh.visible = false;
        } else {
          sv.waterMesh.position.y = -0.044 + Math.sin(elapsed * 3.8 + sk.id) * 0.004;
        }
      }

      // 第3段階：コミカルな虫の 0.8〜1.2秒 トコトコ退避アニメーション＆道端の花揺れ連鎖
      if (sv.bugMesh && sv.bugMesh.visible && sk.bugEntity) {
        sv.bugAnimTime += dt;
        var durBug = 0.98; // 0.8〜1.2秒の範囲中央
        var tb = Math.min(1, sv.bugAnimTime / durBug);
        var bx = sv.bugStartX + (sk.bugEntity.targetFlowerX - sv.bugStartX) * tb;
        var bz = sv.bugStartZ + (sk.bugEntity.targetFlowerZ - sv.bugStartZ) * tb;
        var hop = (tb < 1)
          ? (Math.sin(tb * Math.PI) * sv.bugArcHeight + Math.abs(Math.sin(tb * Math.PI * 5)) * 0.028)
          : Math.abs(Math.sin(elapsed * 3.2 + sk.id)) * 0.015;

        sv.bugMesh.position.set(bx, Math.max(-0.01, hop), bz);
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
          var fPulse = 1.38 + Math.sin(elapsed * 5.0 + sk.id) * 0.10;
          sv.targetFlowerMesh.scale.set(fPulse, 0.72, fPulse);
        }
      }
    }

    // 2. 連鎖要素C & D：お花の荷車の前進＋車輪回転＋街灯の暖色点灯＋布ガーランドの揺れ
    if (flowerCartRefs) {
      var prevCartZ = flowerCartRefs.group.position.z;
      var targetCartZ = gameState.flowerCart.targetZ;
      var dzCart = targetCartZ - prevCartZ;
      if (Math.abs(dzCart) > 0.004) {
        var stepZ = Math.sign(dzCart) * Math.min(Math.abs(dzCart), dt * (gameState.allCompleted ? 2.4 : 1.65));
        flowerCartRefs.group.position.z += stepZ;
        // 進んだ距離に応じて4輪が物理的に回転
        var wheelRot = stepZ / 0.135;
        for (var w = 0; w < flowerCartRefs.wheels.length; w++) {
          flowerCartRefs.wheels[w].rotation.x += wheelRot;
        }
        flowerCartRefs.group.position.y = Math.abs(Math.sin(flowerCartRefs.group.position.z * 7)) * 0.006;
      } else if (gameState.flowerCart.state === 'ROLLING_FORWARD') {
        gameState.flowerCart.state = 'PARKED_ON_LEVEL_ROAD';
      }
    }

    // 街灯の連鎖点灯と布ガーランド旗アニメーション
    if (envRefs) {
      for (var li = 0; li < envRefs.lanterns.length; li++) {
        var lan = envRefs.lanterns[li];
        var secL = gameState.sections[lan.sectionIndex];
        if (secL.lanternState === 'GLOWING_WARM' && lan.litProgress < 1) {
          lan.litProgress = Math.min(1, lan.litProgress + dt * 2.2);
          lan.globe.material = mats.matLanternGlassLitMesh;
          lan.pointLight.intensity = lan.litProgress * 1.25;
        }
      }

      for (var fi = 0; fi < envRefs.flagRecords.length; fi++) {
        var fr = envRefs.flagRecords[fi];
        var secF = gameState.sections[fr.sectionIndex];
        var amp = (secF.garlandState === 'FLUTTERING_CELEBRATION') ? 0.34 : 0.08;
        var spdF = (secF.garlandState === 'FLUTTERING_CELEBRATION') ? 5.2 : 1.8;
        flagDummy.position.set(fr.x, fr.y, fr.z);
        flagDummy.rotation.set(
          Math.sin(elapsed * spdF + fr.phase) * amp,
          fr.side * 0.15,
          Math.cos(elapsed * (spdF * 0.7) + fr.phase) * amp * 0.35
        );
        flagDummy.scale.set(1, 1, 1);
        flagDummy.updateMatrix();
        envRefs.flagInst.setMatrixAt(fi, flagDummy.matrix);
      }
      envRefs.flagInst.instanceMatrix.needsUpdate = true;
    }

    // 3. パーティクル・目地共鳴リングの更新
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

    // 4. 透視投影カメラの動的移動（操作連動パララックス＋区画進行＋フィナーレ14.4m俯瞰）
    camFocus.tapPunchY *= Math.pow(0.05, dt);
    if (!pointerState.active) {
      camFocus.orbitYawOffset *= Math.pow(0.25, dt);
      camFocus.orbitPitchOffset *= Math.pow(0.25, dt);
    }

    var desiredCamPos = new THREE.Vector3();
    var desiredLookAt = new THREE.Vector3();

    if (gameState.allCompleted) {
      camFocus.finaleTimer += dt;
      var sweepAngle = Math.sin(camFocus.finaleTimer * 0.35) * 0.48;
      desiredCamPos.set(
        Math.sin(sweepAngle) * 3.8 + camFocus.orbitYawOffset * 1.4,
        4.45 + camFocus.orbitPitchOffset * 0.8,
        2.55
      );
      desiredLookAt.set(0, 0.15, -6.4);
    } else {
      var activeSecZ = -gameState.activeSectionIndex * M.SECTION_DEPTH;
      // 石が大きくなり数が増える第2・第3段階では少し視野を引きつつ立体的な俯瞰角を保つ
      var stageHeightBoost = (gameState.currentStage - 1) * 0.24;
      var stageBackBoost = (gameState.currentStage - 1) * 0.22;

      desiredCamPos.set(
        camFocus.dragParallaxX + camFocus.orbitYawOffset * 1.35,
        2.95 + stageHeightBoost + camFocus.orbitPitchOffset * 0.75 + camFocus.tapPunchY,
        activeSecZ + 2.85 + stageBackBoost + camFocus.dragParallaxZ
      );
      desiredLookAt.set(
        camFocus.dragParallaxX * 0.85 + camFocus.orbitYawOffset * 0.30,
        -0.06,
        activeSecZ - 0.18 + camFocus.dragParallaxZ * 0.75
      );
    }

    var camLerp = Math.min(1, dt * (gameState.allCompleted ? 2.4 : 6.2));
    camFocus.pos.lerp(desiredCamPos, camLerp);
    camFocus.look.lerp(desiredLookAt, camLerp);
    camera.position.copy(camFocus.pos);
    camera.lookAt(camFocus.look);

    // 太陽シャドウ範囲を現在の注視区画に追従させ常に高解像度な影を維持
    sunLight.position.set(camFocus.look.x + 5.5, 9.5, camFocus.look.z + 5.0);
    sunLight.target.position.set(camFocus.look.x, 0, camFocus.look.z - 1.0);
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
 * 本プロジェクトで使用する全27マテリアルの素材名・適用対象・解像度・使用マップ一覧
 * （Mesh用マテリアルとInstancedMesh用マテリアルは Three.js r128 互換のため完全に分離）
 *
 * No | マテリアル名               | 素材種別・適用対象                                   | テクスチャ解像度 | 使用マップ・シェーダ構成
 * ---|----------------------------|------------------------------------------------------|------------------|--------------------------------------------
 *  1 | matGrassGroundMesh         | 草・土（道路左右および遠近の芝生大地 Mesh）          | 1024x1024        | map, bumpMap, roughnessMap (+ scene.environment IBL)
 *  2 | matSandRoadbedMesh         | 砂・土（道路基礎の掘り込み砂床・砂煙粒 Mesh）        | 1024x1024        | map, bumpMap, roughnessMap (+ IBL)
 *  3 | matNewStoneMesh            | 石材A（新しい面取り舗石・主役石 Mesh）               | 512x512          | map, bumpMap, roughnessMap (+ IBL)
 *  4 | matOldStoneMesh            | 石材B（浮いた古い舗石・脇に積まれる37個の古石 Mesh） | 512x512          | map, bumpMap, roughnessMap (+ IBL)
 *  5 | matFillerCobbleInst        | 石材A（37個の穴を囲む周囲の面取り石畳 InstancedMesh）| 512x512          | map, bumpMap, roughnessMap (+ IBL)
 *  6 | matPebbleStoneMesh         | 石材B（第2・3段階の穴から転がり出る丸小石 Mesh）     | 512x512          | map, bumpMap, roughnessMap (+ IBL)
 *  7 | matRoadsidePebbleInst      | 石材B（道端の装飾小石群 InstancedMesh）              | 512x512          | map, bumpMap, roughnessMap (+ IBL)
 *  8 | matCurbBrickInst           | 石・レンガ（道路左右のテラコッタ縁石 InstancedMesh） | 512x512          | map, bumpMap, roughnessMap (+ IBL)
 *  9 | matWoodTimberMesh          | 木目（お花の荷車ボディ・木製車輪ハブ Mesh）          | 512x512          | map, bumpMap, roughnessMap (+ IBL)
 * 10 | matWoodFenceInst           | 木目（木柵・街路樹の幹・古石受け台 InstancedMesh）   | 512x512          | map, bumpMap, roughnessMap (+ IBL)
 * 11 | matClothCanopyMesh         | 布（荷車の縞模様キャンバスアーチ幌 Mesh）            | 512x512          | map, bumpMap, roughnessMap (+ IBL)
 * 12 | matClothBuntingInst        | 布（通りの祝祭ガーランド三角旗 InstancedMesh）       | 512x512          | map, bumpMap, roughnessMap (+ IBL)
 * 13 | matBronzeMetalMesh         | 金属（街灯柱・アーム・笠・荷車ハンドル・車輪リム）   | 512x512          | map, bumpMap, roughnessMap (metalness:0.82 + IBL)
 * 14 | matWaterPoolMesh           | 水面（第3段階の澄んだ水たまり・20〜30cm水滴しぶき）  | 512x512          | map, bumpMap, roughnessMap (roughness:0.10 + IBL)
 * 15 | matLadybugShellMesh        | 甲殻A（第3段階テントウムシの艶水玉エナメル殻 Mesh）  | 512x512          | map, bumpMap, roughnessMap (+ IBL)
 * 16 | matRolyPolyShellMesh       | 甲殻B（第3段階ダンゴムシの艶スレート丸節殻 Mesh）    | 512x512          | map, bumpMap, roughnessMap (+ IBL)
 * 17 | matBugEyeWhiteMesh         | ガラス調白目（コミカルな虫の丸い白目 Mesh）          | 512x512          | map, bumpMap, roughnessMap (+ IBL)
 * 18 | matBugEyePupilMesh         | 金属光沢黒目（コミカルな虫の丸い黒目 Mesh）          | 512x512          | map, bumpMap, roughnessMap (+ IBL)
 * 19 | matFoliageCrownInst        | 樹木葉群（街路樹の丸い樹冠・遠景の緑丘 InstancedMesh）| 512x512          | map, bumpMap, roughnessMap (+ IBL)
 * 20 | matGrassTuftInst           | 草葉（道端の立体草束220株 InstancedMesh）            | 1024x1024        | map, bumpMap, roughnessMap (+ IBL)
 * 21 | matFlowerPetalMesh         | 花弁（荷車の花束・虫が退避する花・祝福花びら Mesh）  | 512x512          | map, bumpMap, roughnessMap (+ IBL)
 * 22 | matFlowerPetalInst         | 花弁（道端の野花群64株 InstancedMesh）               | 512x512          | map, bumpMap, roughnessMap (+ IBL)
 * 23 | matLanternGlassUnlitMesh   | ガラス（連鎖点灯前の街灯グローブ Mesh）              | 512x512          | map, bumpMap, roughnessMap (+ IBL)
 * 24 | matLanternGlassLitMesh     | 発光ガラス（連鎖点灯後の暖色街灯グローブ Mesh）      | 512x512          | map, emissiveMap, bumpMap, roughnessMap
 * 25 | matGuideAccentMesh         | 発光ガイド（仮収まり波紋・縁乗り誘導3Dアーク・共鳴波）| 512x512          | map, emissiveMap, bumpMap, roughnessMap
 * 26 | matContactAOMesh           | 接触影（全舗石・古石山・荷車・街灯・柵・木の接地AO） | 512x512          | map (MultiplyBlending, toneMapped:false, fog:false)
 * 27 | matSkyGradientDome         | 空ドーム（天頂コバルト〜地平ミストの頂点グラデ空）   | 頂点カラー       | vertexColors:true (BackSide, fog:false)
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
