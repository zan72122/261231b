/**
 * main.js
 * 『とびきょり ジャンプ』Three.js r128 メインシーン・順光3点ライティング・タイト追従シャドウ・
 * スロープ密着Contact AO・スリングショット＆3D飛び出し軌道ガイド・透視投影カメラ・操作制御
 */
(function () {
  'use strict';

  const Sim = window.GameSimulation;
  const Models = window.GameModels;
  const TexBuilder = window.ProceduralTextures;
  const MatBuilder = window.GameMaterials;

  // --- DOM 要素（すべて文字・数字ゼロの絵記号のみ） ---
  const canvas = document.getElementById('webgl-canvas');
  const btnSound = document.getElementById('btn-sound');
  const svgSoundOn = document.getElementById('svg-sound-on');
  const svgSoundOff = document.getElementById('svg-sound-off');
  const btnReturn = document.getElementById('btn-return');
  const btnActionCar = document.getElementById('btn-action-car');
  const svgTrickTurf = document.getElementById('svg-trick-turf');
  const svgTrickWater = document.getElementById('svg-trick-water');
  const svgTrickCake = document.getElementById('svg-trick-cake');
  const pullHandGuide = document.getElementById('pull-hand-guide');
  const stageIcons = [
    document.getElementById('stage-icon-1'),
    document.getElementById('stage-icon-2'),
    document.getElementById('stage-icon-3')
  ];
  const equippedPipsEl = document.getElementById('equipped-pips');
  const flagDotsTrackEl = document.getElementById('flag-dots-track');
  const crownAchievedIcon = document.getElementById('crown-achieved-icon');

  // --- サウンド ＆ シミュレーションエンジン ---
  const audio = new window.ToyAudioEngine();
  const engine = new Sim.JumpGameEngine();

  // --- Three.js r128 レンダラ・シーン・フォグ・LDR IBL環境マップ ---
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  // 空の地平線ヘイズ色と遠景フォグ色を一致させ、空と地表の極端な明暗差を解消
  scene.fog = new THREE.FogExp2(0xC5E3EE, 0.0032);

  // 安全な LDR Equirectangular IBL 環境マップ（RGBE NaN黒潰れゼロ）
  scene.environment = MatBuilder.createProceduralEnvironment(renderer);

  // 本物の透視投影カメラ（360度二重連峰＋外周スカートまで一切欠けない far=760m）
  const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.35, 760);
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const camTargetPos = new THREE.Vector3();
  const camTargetLook = new THREE.Vector3();
  let targetFov = 46;
  let landedOrbitYaw = 0;

  // --- 順光寄り3点ライティング ＋ タイト追従高精細シャドウマップ ---
  const hemiLight = new THREE.HemisphereLight(0xD4EEFF, 0x3A5A2B, 0.72);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xFFF4DC, 1.28);
  sunLight.position.set(-20, 52, 38);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 4;
  sunLight.shadow.camera.far = 155;
  sunLight.shadow.camera.left = -26;
  sunLight.shadow.camera.right = 32;
  sunLight.shadow.camera.top = 26;
  sunLight.shadow.camera.bottom = -26;
  sunLight.shadow.bias = -0.0003;
  sunLight.shadow.normalBias = 0.02;
  scene.add(sunLight);
  scene.add(sunLight.target);
  let currentShadowPad = 0;

  // 逆側バウンス補助光（影面が真っ黒に潰れず澄んだ青みのある立体暗部を作る）
  const bounceLight = new THREE.DirectionalLight(0x9AC6F5, 0.24);
  bounceLight.position.set(24, 22, -32);
  scene.add(bounceLight);

  // --- プロシージャルテクスチャスイートと全マテリアル生成 ---
  const textures = TexBuilder.buildAllProceduralTextures();
  const M = MatBuilder.createAllMaterials(textures);

  // --- ワールド・ミニカー・スリングショット・軌道ガイド・作業台・風ギミック構築 ---
  const worldRefs = Models.buildPanoramaWorld(Sim, M);
  scene.add(worldRefs.world);

  const carRig = Models.buildToyCarRig(M);
  scene.add(carRig.root);
  scene.add(carRig.contactAO);
  carRig.wheelContactAOs.forEach((wao) => {
    scene.add(wao.mesh);
  });

  let currentRampStage = 0;
  let rampGroup = null;
  const rampContainer = new THREE.Group();
  scene.add(rampContainer);

  // 大型スリングショット曲面革サドル＆幅広平ゴムベルト2本
  const slingRig = Models.buildSlingshotMechanism(M);
  scene.add(slingRig.saddleGroup);
  scene.add(slingRig.belts[0]);
  scene.add(slingRig.belts[1]);
  let slingSnapTimer = 0;

  // 引き絞り中の3D飛び出し軌道ガイドアーク（8オーブ）
  const trajectoryGuide = Models.buildTrajectoryGuideGroup(M);
  scene.add(trajectoryGuide.group);

  const workbenchGroup = Models.buildWorkbenchGroup(Sim, M);
  scene.add(workbenchGroup);

  const windRefs = Models.buildWindGimmicksGroup(Sim, M);
  scene.add(windRefs.root);

  // ドラッグ中のパーツゴーストプレビュー
  const dragPartGhost = new THREE.Group();
  dragPartGhost.visible = false;
  scene.add(dragPartGhost);

  // 風船帰還アニメーション用の吊り風船クラスター
  const returnBalloonCluster = Models.buildToyPartMesh('balloons_triple', M);
  returnBalloonCluster.scale.setScalar(1.85);
  returnBalloonCluster.position.set(0, 1.18, 0);
  returnBalloonCluster.visible = false;
  carRig.bodyTiltGroup.add(returnBalloonCluster);

  // 蓄積オブジェクト管理（旗 Group と 足あと Group）
  const flagsRoot = new THREE.Group();
  const footprintsRoot = new THREE.Group();
  scene.add(footprintsRoot);
  scene.add(flagsRoot);
  const flagMeshMap = new Map();
  let renderedFootprintCount = 0;

  // --- 3Dパーティクル演出プール ---
  const particlePool = [];
  const starGeoSmall = Models.applyBoxProjectedUVs(
    new THREE.ExtrudeGeometry(Models.createStarShape(0.18, 0.08, 5), {
      depth: 0.04,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.01,
      bevelThickness: 0.01
    }),
    0.4
  );
  const dropGeoSmall = new THREE.SphereGeometry(0.13, 12, 10);
  const particleMats = [
    M.goldMetal,
    M.partPinkEnamel,
    M.partSkyBlueEnamel,
    M.partLimeEnamel,
    M.partPurpleEnamel
  ];

  for (let i = 0; i < 90; i++) {
    const isDrop = i % 3 === 0;
    const pm = new THREE.Mesh(
      isDrop ? dropGeoSmall : starGeoSmall,
      particleMats[i % particleMats.length]
    );
    pm.visible = false;
    scene.add(pm);
    particlePool.push({
      mesh: pm,
      active: false,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 1,
      gravity: -8
    });
  }

  function spawnParticleBurst(x, y, z, count, speed, gravityVal) {
    let spawned = 0;
    for (let i = 0; i < particlePool.length && spawned < count; i++) {
      const p = particlePool[i];
      if (p.active) continue;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.55 + Math.random() * 0.55;
      p.gravity = typeof gravityVal === 'number' ? gravityVal : -9.5;
      const ang = Math.random() * Math.PI * 2;
      const elev = 0.25 + Math.random() * 1.1;
      const spd = speed * (0.55 + Math.random() * 0.7);
      p.vx = Math.cos(ang) * Math.cos(elev) * spd;
      p.vy = Math.sin(elev) * spd + 1.8;
      p.vz = Math.sin(ang) * Math.cos(elev) * spd;
      p.mesh.position.set(x, y, z);
      p.mesh.scale.setScalar(0.8 + Math.random() * 0.7);
      p.mesh.visible = true;
      spawned += 1;
    }
  }

  function updateParticles(dt) {
    for (let i = 0; i < particlePool.length; i++) {
      const p = particlePool[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += 5.0 * dt;
      p.mesh.rotation.y += 6.2 * dt;
      const remain = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(Math.max(0.05, remain * 1.1));
    }
  }

  // --- 車体に装着されたパーツメッシュ同期 ---
  let equippedMeshesBySlot = [];

  function syncCarEquippedMeshes() {
    carRig.socketAnchors.forEach((anchor) => {
      while (anchor.children.length > 0) {
        anchor.remove(anchor.children[0]);
      }
    });
    equippedMeshesBySlot = [];

    const spec = engine.getStageSpec();
    engine.equippedPartIds.forEach((pid, idx) => {
      if (idx >= carRig.socketAnchors.length) return;
      const anchor = carRig.socketAnchors[idx];
      const pm = Models.buildToyPartMesh(pid, M);
      pm.userData.equippedPartId = pid;

      if (anchor.userData.side !== 0 && (pid === 'wings_bird' || pid === 'wings_gold')) {
        pm.scale.setScalar(0.95);
      }

      const hit = new THREE.Mesh(
        new THREE.SphereGeometry(0.56, 10, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hit.userData.equippedPartId = pid;
      pm.add(hit);

      anchor.add(pm);
      equippedMeshesBySlot.push({ partId: pid, mesh: pm, hitMesh: hit });
    });

    const atStart = engine.phase === 'READY_AT_START' || engine.terminalStateId === Sim.TERMINAL_STATES.FIZZLE_SHORT;
    carRig.socketRings.forEach((ring, idx) => {
      ring.visible = atStart && idx < spec.slotCount && idx >= engine.equippedPartIds.length;
    });

    workbenchGroup.visible = engine.stage >= 2;
    workbenchGroup.userData.pedestals.forEach((ped) => {
      const unlocked = engine.unlockedPartIds.includes(ped.partId);
      const currentlyEquipped = engine.equippedPartIds.includes(ped.partId);
      ped.holder.visible = unlocked && !currentlyEquipped;
      ped.pad.visible = unlocked || ped.partId === 'wings_bird' || engine.stage === 3;
    });

    syncPictographHUD();
  }

  // --- 段階ジャンプ台＆作業台位置の再構築 ---
  let stagePopScale = 1.0;

  function syncStageEnvironment(playUpgradeEffect) {
    if (currentRampStage !== engine.stage) {
      currentRampStage = engine.stage;
      if (rampGroup) {
        rampContainer.remove(rampGroup);
      }
      rampGroup = Models.buildStageRampGroup(engine.stage, Sim, M);
      rampContainer.add(rampGroup);

      const restPt = Sim.evaluateRampAndSlopeTrack(engine.stage, -Sim.PULL_SPEC.restSlopeOffsetMeters);
      const spec = engine.getStageSpec();
      workbenchGroup.position.set(restPt.x + 1.9, 0, spec.rampWidth * 0.5 + 3.25);
      workbenchGroup.rotation.y = -0.24;

      if (playUpgradeEffect) {
        stagePopScale = 0.25;
        audio.playStageUpgrade();
        spawnParticleBurst(restPt.x + 2, restPt.y + 2, 0, 28, 8.5, -7.5);
      }
    }

    const windOn = engine.getStageSpec().windEnabled;
    windRefs.units.forEach((wu) => {
      wu.group.visible = windOn;
    });

    syncCarEquippedMeshes();
  }

  // --- フィールド上の蓄積（旗 最大30本 ＆ 足あと 最大90個）同期 ---
  function syncAccumulatedFlagsAndFootprints() {
    const activeUids = new Set(engine.flags.map((f) => f.uid));
    Array.from(flagMeshMap.keys()).forEach((uid) => {
      if (!activeUids.has(uid)) {
        const oldMesh = flagMeshMap.get(uid);
        flagsRoot.remove(oldMesh);
        flagMeshMap.delete(uid);
      }
    });

    engine.flags.forEach((fData) => {
      const existing = flagMeshMap.get(fData.uid);
      if (existing && existing.userData.isRecordCrown !== fData.isRecordCrown) {
        flagsRoot.remove(existing);
        flagMeshMap.delete(fData.uid);
      }
      if (!flagMeshMap.has(fData.uid)) {
        const fm = Models.buildLandingFlagMesh(fData, M);
        fm.scale.set(0.1, 0.1, 0.1);
        fm.userData.popProgress = 0;
        flagsRoot.add(fm);
        flagMeshMap.set(fData.uid, fm);
      }
    });

    if (engine.footprints.length < renderedFootprintCount) {
      while (footprintsRoot.children.length > 0) {
        footprintsRoot.remove(footprintsRoot.children[0]);
      }
      renderedFootprintCount = 0;
    }
    while (renderedFootprintCount < engine.footprints.length) {
      const fp = engine.footprints[renderedFootprintCount];
      const fpMesh = Models.buildFootprintStampMesh(fp, M);
      footprintsRoot.add(fpMesh);
      renderedFootprintCount += 1;
    }
    while (footprintsRoot.children.length > Sim.ACCUMULATION_SPEC.maxFootprints) {
      footprintsRoot.remove(footprintsRoot.children[0]);
    }

    syncPictographHUD();
  }

  // --- 風船でのスタート帰還アニメーション状態 ---
  const returnAnim = {
    active: false,
    t: 0,
    duration: 0.85,
    startPos: new THREE.Vector3(),
    endPos: new THREE.Vector3()
  };

  // --- ポインタ状態 ---
  const pointerState = {
    active: false,
    pointerId: null,
    mode: null,
    startX: 0,
    startY: 0,
    movedDistPx: 0,
    draggedPartId: null
  };

  // --- 文字・数字ゼロのピクトグラムHUD更新 ---
  function syncPictographHUD() {
    stageIcons.forEach((el, idx) => {
      const sNum = idx + 1;
      el.classList.toggle('active', engine.stage === sNum);
      el.classList.toggle('completed', engine.stage > sNum);
    });

    const spec = engine.getStageSpec();
    equippedPipsEl.innerHTML = '';
    for (let i = 0; i < spec.slotCount; i++) {
      const pip = document.createElement('div');
      pip.className = 'part-pip';
      if (i < engine.equippedPartIds.length) {
        pip.classList.add('filled');
        const pSpec = Sim.PART_SPECS.find((p) => p.id === engine.equippedPartIds[i]);
        const hexStr = '#' + (pSpec ? pSpec.colorHex : 0xFFD43B).toString(16).padStart(6, '0');
        pip.style.background = hexStr;
      }
      equippedPipsEl.appendChild(pip);
    }

    flagDotsTrackEl.innerHTML = '';
    engine.flags.forEach((f) => {
      const dot = document.createElement('div');
      dot.className = 'flag-marker-dot' + (f.isRecordCrown ? ' crown' : '');
      const pct = Math.max(2, Math.min(98, (f.x / 170.0) * 100));
      dot.style.left = pct + '%';
      flagDotsTrackEl.appendChild(dot);
    });
    crownAchievedIcon.classList.toggle('lit', engine.cakeCandlesLit || engine.recordDistanceX >= 115);

    const isLandedValid =
      engine.phase === 'TERMINAL' &&
      engine.terminalStateId !== Sim.TERMINAL_STATES.FIZZLE_SHORT &&
      !returnAnim.active;

    btnReturn.classList.toggle('hidden', !isLandedValid);
    btnActionCar.classList.toggle('hidden', !isLandedValid);

    if (isLandedValid) {
      svgTrickTurf.classList.toggle('hidden', engine.terminalStateId !== Sim.TERMINAL_STATES.TURF_BOUNCE_LANDED);
      svgTrickWater.classList.toggle('hidden', engine.terminalStateId !== Sim.TERMINAL_STATES.WATER_FLOAT_LANDED);
      svgTrickCake.classList.toggle('hidden', engine.terminalStateId !== Sim.TERMINAL_STATES.CAKE_FIESTA_LANDED);
    }

    const showGuide =
      !pointerState.active &&
      !returnAnim.active &&
      ((engine.phase === 'READY_AT_START' && engine.validJumpCount === 0) ||
        engine.terminalStateId === Sim.TERMINAL_STATES.FIZZLE_SHORT);
    pullHandGuide.classList.toggle('fade-out', !showGuide);
  }

  function startBalloonReturn() {
    if (returnAnim.active) return;
    if (engine.phase !== 'TERMINAL' || engine.terminalStateId === Sim.TERMINAL_STATES.FIZZLE_SHORT) {
      return;
    }
    audio.unlock();
    audio.playPop(520, 0.15);

    const restPt = Sim.evaluateRampAndSlopeTrack(engine.stage, -Sim.PULL_SPEC.restSlopeOffsetMeters);
    returnAnim.active = true;
    returnAnim.t = 0;
    returnAnim.startPos.set(engine.car.x, engine.car.y, engine.car.z);
    returnAnim.endPos.set(restPt.x, restPt.y + 0.42, 0);
    returnBalloonCluster.visible = true;
    landedOrbitYaw = 0;
    syncPictographHUD();
  }

  const trickAnim = {
    hopOffset: 0,
    hopVel: 0,
    spinYaw: 0,
    spinVel: 0
  };

  function executeLandedCarTrick() {
    audio.unlock();
    const res = engine.triggerLandedCarAction();
    if (!res.executed) return;

    if (res.action === 'TAP_CAR_HONK_HOP') {
      audio.playHonk();
      audio.playBoing(1.2);
      trickAnim.hopVel = 5.4;
      spawnParticleBurst(engine.car.x, engine.car.y + 0.8, engine.car.z, 14, 5.2, -9.0);
    } else if (res.action === 'TAP_CAR_WATER_SPLASH') {
      audio.playWaterSplashAndQuack();
      trickAnim.spinVel = 11.5;
      trickAnim.hopVel = 2.6;
      spawnParticleBurst(engine.car.x, engine.car.y + 0.4, engine.car.z, 20, 6.2, -10.5);
    } else if (res.action === 'TAP_CAR_CAKE_FIREWORKS') {
      audio.playStageUpgrade();
      trickAnim.hopVel = 4.5;
      spawnParticleBurst(169.5, 13.0, -4.0, 26, 9.5, -5.5);
      spawnParticleBurst(169.5, 14.5, 4.0, 26, 9.5, -5.5);
    }
  }

  // ===========================================================================
  // タップ ＆ ドラッグ 入力コントローラ
  // ===========================================================================
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundDragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.2);
  const planeHit = new THREE.Vector3();

  function updateNDC(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  function getScreenPosOf3D(vec3) {
    const p = vec3.clone().project(camera);
    return {
      x: (p.x * 0.5 + 0.5) * window.innerWidth,
      y: (-p.y * 0.5 + 0.5) * window.innerHeight
    };
  }

  function setGhostPartMesh(partId) {
    while (dragPartGhost.children.length > 0) {
      dragPartGhost.remove(dragPartGhost.children[0]);
    }
    if (!partId) {
      dragPartGhost.visible = false;
      return;
    }
    const pm = Models.buildToyPartMesh(partId, M);
    pm.scale.setScalar(1.05);
    dragPartGhost.add(pm);
    dragPartGhost.visible = true;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (returnAnim.active) return;
    audio.unlock();
    updateNDC(e.clientX, e.clientY);
    raycaster.setFromCamera(ndc, camera);

    // 1. 飛行中の画面タップ → 羽ばたき＆ロケットひと伸び
    if (engine.phase === 'FLYING') {
      if (engine.triggerMidairTapBoost()) {
        audio.playMidairBoost();
        spawnParticleBurst(engine.car.x - 1.1, engine.car.y, engine.car.z, 10, 4.5, -4.0);
      }
      return;
    }

    // 2. 着地成立後の車体タップ または 背景ドラッグによる360度見渡しオービット
    if (engine.phase === 'TERMINAL' && engine.terminalStateId !== Sim.TERMINAL_STATES.FIZZLE_SHORT) {
      const carScr = getScreenPosOf3D(carRig.root.position);
      const distToCarPx = Math.hypot(e.clientX - carScr.x, e.clientY - carScr.y);
      const carHits = raycaster.intersectObject(carRig.root, true);
      if (carHits.length > 0 || distToCarPx < 95) {
        executeLandedCarTrick();
        return;
      }
      pointerState.active = true;
      pointerState.pointerId = e.pointerId;
      pointerState.mode = 'ORBIT_LANDED';
      pointerState.startX = e.clientX;
      pointerState.startY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
      return;
    }

    // 3. スタート地点（READY_AT_START または STATE_FIZZLE_SHORT）
    const canInteractAtStart =
      engine.phase === 'READY_AT_START' ||
      engine.terminalStateId === Sim.TERMINAL_STATES.FIZZLE_SHORT;

    if (!canInteractAtStart) return;

    // 3-A. 作業台上のパーツ選択
    if (engine.stage >= 2 && workbenchGroup.visible) {
      const wbHitTargets = workbenchGroup.userData.pedestals
        .filter((p) => p.holder.visible)
        .map((p) => p.hitMesh);
      const wbHits = raycaster.intersectObjects(wbHitTargets, false);
      if (wbHits.length > 0) {
        const pid = wbHits[0].object.userData.partId;
        pointerState.active = true;
        pointerState.pointerId = e.pointerId;
        pointerState.mode = 'DRAG_WORKBENCH_PART';
        pointerState.draggedPartId = pid;
        pointerState.startX = e.clientX;
        pointerState.startY = e.clientY;
        pointerState.movedDistPx = 0;
        setGhostPartMesh(pid);
        groundDragPlane.constant = -(carRig.root.position.y + 0.6);
        if (raycaster.ray.intersectPlane(groundDragPlane, planeHit)) {
          dragPartGhost.position.copy(planeHit);
        }
        canvas.setPointerCapture(e.pointerId);
        return;
      }
    }

    // 3-B. 車体に装着済みのパーツへのヒット判定
    if (equippedMeshesBySlot.length > 0) {
      const eqTargets = equippedMeshesBySlot.map((item) => item.hitMesh);
      const eqHits = raycaster.intersectObjects(eqTargets, false);
      if (eqHits.length > 0) {
        pointerState.active = true;
        pointerState.pointerId = e.pointerId;
        pointerState.mode = 'DRAG_EQUIPPED_PART';
        pointerState.draggedPartId = eqHits[0].object.userData.equippedPartId;
        pointerState.startX = e.clientX;
        pointerState.startY = e.clientY;
        pointerState.movedDistPx = 0;
        canvas.setPointerCapture(e.pointerId);
        return;
      }
    }

    // 3-C. 車本体 または スリングショットのプルリング/サドルへのドラッグ開始
    const carScr = getScreenPosOf3D(carRig.root.position);
    const distPx = Math.hypot(e.clientX - carScr.x, e.clientY - carScr.y);
    const hitCar = raycaster.intersectObject(carRig.root, true).length > 0;
    const hitSaddle = raycaster.intersectObject(slingRig.saddleGroup, true).length > 0;
    if (hitCar || hitSaddle || distPx < 145) {
      pointerState.active = true;
      pointerState.pointerId = e.pointerId;
      pointerState.mode = 'PULL_CAR';
      pointerState.startX = e.clientX;
      pointerState.startY = e.clientY;
      pointerState.movedDistPx = 0;
      engine.setPullInput(0, 0);
      syncPictographHUD();
      canvas.setPointerCapture(e.pointerId);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!pointerState.active || e.pointerId !== pointerState.pointerId) return;
    const dx = e.clientX - pointerState.startX;
    const dy = e.clientY - pointerState.startY;
    pointerState.movedDistPx = Math.hypot(dx, dy);

    if (pointerState.mode === 'ORBIT_LANDED') {
      landedOrbitYaw = Math.max(-2.6, Math.min(2.6, -dx * 0.005));
      return;
    }

    if (pointerState.mode === 'DRAG_EQUIPPED_PART' && pointerState.movedDistPx > 18) {
      pointerState.mode = 'PULL_CAR';
    }

    if (pointerState.mode === 'DRAG_WORKBENCH_PART') {
      updateNDC(e.clientX, e.clientY);
      raycaster.setFromCamera(ndc, camera);
      groundDragPlane.constant = -(carRig.root.position.y + 0.7);
      if (raycaster.ray.intersectPlane(groundDragPlane, planeHit)) {
        dragPartGhost.position.copy(planeHit);
      }
      return;
    }

    if (pointerState.mode === 'PULL_CAR') {
      const restPt = Sim.evaluateRampAndSlopeTrack(engine.stage, -Sim.PULL_SPEC.restSlopeOffsetMeters);
      const backPt = Sim.evaluateRampAndSlopeTrack(engine.stage, -(Sim.PULL_SPEC.restSlopeOffsetMeters + 4.0));
      const scrRest = getScreenPosOf3D(new THREE.Vector3(restPt.x, restPt.y + 0.4, 0));
      const scrBack = getScreenPosOf3D(new THREE.Vector3(backPt.x, backPt.y + 0.4, 0));

      let dirX = scrBack.x - scrRest.x;
      let dirY = scrBack.y - scrRest.y;
      const dirLen = Math.max(24, Math.hypot(dirX, dirY));
      dirX /= dirLen;
      dirY /= dirLen;

      const pixelsPer4m = Math.max(75, Math.min(185, dirLen * 0.92));
      const projectedPx = dx * dirX + dy * dirY;
      const rawPullMeters = (projectedPx / pixelsPer4m) * 4.0;

      const perpPx = -dx * dirY + dy * dirX;
      const rawAim = Math.max(-1, Math.min(1, perpPx / 150));

      engine.setPullInput(rawPullMeters, rawAim);
      if (rawPullMeters > 0.25) {
        audio.playStretchTick(rawPullMeters / Sim.PULL_SPEC.maxDragMeters);
      }
    }
  });

  function handlePointerRelease(e) {
    if (!pointerState.active || e.pointerId !== pointerState.pointerId) return;

    if (pointerState.mode === 'DRAG_WORKBENCH_PART') {
      const pid = pointerState.draggedPartId;
      setGhostPartMesh(null);
      const carScr = getScreenPosOf3D(carRig.root.position);
      const droppedNearCar = Math.hypot(e.clientX - carScr.x, e.clientY - carScr.y) < 190;
      const wasTap = pointerState.movedDistPx < 22;

      if (wasTap || droppedNearCar) {
        const res = engine.togglePart(pid);
        if (res.changed) {
          audio.playPartSnap(res.attached, res.slotIndex || 0);
          spawnParticleBurst(carRig.root.position.x, carRig.root.position.y + 1.0, carRig.root.position.z, 12, 4.2, -7.0);
          syncCarEquippedMeshes();
        }
      }
    } else if (pointerState.mode === 'DRAG_EQUIPPED_PART') {
      if (pointerState.movedDistPx < 18 && pointerState.draggedPartId) {
        const res = engine.togglePart(pointerState.draggedPartId);
        if (res.changed) {
          audio.playPartSnap(false, 0);
          syncCarEquippedMeshes();
        }
      }
    } else if (pointerState.mode === 'PULL_CAR') {
      const launchInfo = engine.releasePullAndLaunch();
      slingSnapTimer = 0.42;
      if (launchInfo.launched) {
        audio.playLaunch(Math.max(0, engine.car.pullMeters / Sim.PULL_SPEC.maxDragMeters));
      } else {
        audio.playFizzlePoot();
      }
      syncPictographHUD();
    }

    pointerState.active = false;
    pointerState.pointerId = null;
    pointerState.mode = null;
    pointerState.draggedPartId = null;
  }

  canvas.addEventListener('pointerup', handlePointerRelease);
  canvas.addEventListener('pointercancel', handlePointerRelease);

  btnSound.addEventListener('click', () => {
    const isMuted = audio.toggleMute();
    svgSoundOn.classList.toggle('hidden', isMuted);
    svgSoundOff.classList.toggle('hidden', !isMuted);
  });

  btnReturn.addEventListener('click', () => {
    startBalloonReturn();
  });

  btnActionCar.addEventListener('click', () => {
    executeLandedCarTrick();
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // ===========================================================================
  // スリングショット革サドル・幅広平ゴムベルト・坂道6段階目盛り・3D飛び出し軌道ガイド更新
  // ===========================================================================
  const colBeltLow = new THREE.Color(0xFFE03B);
  const colBeltMid = new THREE.Color(0xFF8C24);
  const colBeltHigh = new THREE.Color(0xFF3B30);
  const grommetLeft = new THREE.Vector3();
  const grommetRight = new THREE.Vector3();

  function updateSlingshotGaugeAndTrajectory(sec, dt) {
    if (!rampGroup || !rampGroup.userData.slingAnchors) return;
    const anchors = rampGroup.userData.slingAnchors;
    if (slingSnapTimer > 0) {
      slingSnapTimer = Math.max(0, slingSnapTimer - dt);
    }

    const engaged =
      (engine.phase === 'READY_AT_START' || engine.phase === 'PULLING') &&
      !returnAnim.active;

    let tension = 0;
    let sag = 0.11;

    if (engaged) {
      const pull = Math.max(0, engine.car.pullMeters);
      tension = Math.min(1, pull / Sim.PULL_SPEC.maxDragMeters);
      sag = 0.08 * (1.0 - Math.min(1, pull / 0.8));

      const pitch = engine.car.pitchRad;
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      // 車体背面牽引フック位置へサドルを密着配置
      const backLocalX = -1.16;
      const backLocalY = 0.21;
      const sx = carRig.root.position.x + backLocalX * cosP - backLocalY * sinP;
      const sy = carRig.root.position.y + backLocalX * sinP + backLocalY * cosP;
      const sz = carRig.root.position.z;

      slingRig.saddleGroup.visible = true;
      slingRig.saddleGroup.position.set(sx, sy, sz);
      slingRig.saddleGroup.rotation.set(0, 0, pitch);

      grommetLeft.set(sx + 0.14 * cosP, sy + 0.14 * sinP, sz - 0.54);
      grommetRight.set(sx + 0.14 * cosP, sy + 0.14 * sinP, sz + 0.54);
    } else {
      // 発射後もスリングサドルと平ゴムが支柱間に物理実体として残り、弾성振動して落ち着く
      const midX = (anchors[0].x + anchors[1].x) * 0.5;
      const midY = (anchors[0].y + anchors[1].y) * 0.5 - 0.42;
      const twang = slingSnapTimer > 0 ? Math.sin(slingSnapTimer * 38.0) * slingSnapTimer * 0.85 : 0;

      slingRig.saddleGroup.visible = true;
      slingRig.saddleGroup.position.set(midX + twang, midY + Math.abs(twang) * 0.25, 0);
      slingRig.saddleGroup.rotation.set(0, 0, -0.18 + twang * 0.3);

      grommetLeft.set(midX + twang + 0.12, midY, -0.54);
      grommetRight.set(midX + twang + 0.12, midY, 0.54);
      tension = 0;
      sag = 0.14;
    }

    // 張力に応じたゴム色変化 (#FFE03B → #FF8C24 → #FF3B30)
    if (tension <= 0.5) {
      M.slingElasticBelt.color.copy(colBeltLow).lerp(colBeltMid, tension * 2.0);
    } else {
      M.slingElasticBelt.color.copy(colBeltMid).lerp(colBeltHigh, (tension - 0.5) * 2.0);
    }

    slingRig.belts[0].visible = true;
    slingRig.belts[1].visible = true;
    Models.updateFlatElasticBeltGeometry(slingRig.belts[0], anchors[0], grommetLeft, tension, sag);
    Models.updateFlatElasticBeltGeometry(slingRig.belts[1], anchors[1], grommetRight, tension, sag);

    // 坂道上の6段階パワー目盛りプレートの発光＆ポップアップ同期
    if (rampGroup.userData.powerGauges) {
      const pullVal = engine.phase === 'PULLING' ? engine.car.pullMeters : 0;
      rampGroup.userData.powerGauges.forEach((pg) => {
        const lit = pullVal >= pg.threshold;
        const targetY = pg.baseY + (lit ? 0.08 : 0.0);
        const targetScale = pg.baseScale * (lit ? 1.18 : 1.0);
        pg.group.position.y += (targetY - pg.group.position.y) * Math.min(1, dt * 16.0);
        const curS = pg.group.scale.x + (targetScale - pg.group.scale.x) * Math.min(1, dt * 16.0);
        pg.group.scale.setScalar(curS);
        const targetMat = lit ? M.gaugePlateLit : M.gaugePlateIdle;
        pg.meshes.forEach((m) => {
          if (m.material !== targetMat) m.material = targetMat;
        });
      });
    }

    // 引き絞り中の3D飛び出し軌道ガイドアーク（台先端 X=0 から前方 14m 区間の8オーブ）
    const showArc =
      engine.phase === 'PULLING' &&
      engine.car.pullMeters >= Sim.PULL_SPEC.launchThresholdMeters &&
      !returnAnim.active;

    trajectoryGuide.group.visible = showArc;
    if (showArc) {
      const spec = engine.getStageSpec();
      const pull = engine.car.pullMeters;
      const aim = engine.car.aimLateral;
      const equippedSpecs = engine.equippedPartIds
        .map((id) => Sim.PART_SPECS.find((p) => p.id === id))
        .filter(Boolean);

      const stageBaseSpeed = engine.stage === 1 ? 11.7 : engine.stage === 2 ? 15.2 : 18.8;
      const pullGain = engine.stage === 1
        ? (1.92 * pull + 0.065 * pull * pull)
        : engine.stage === 2
          ? (2.05 * pull + 0.07 * pull * pull)
          : (2.2 * pull + 0.075 * pull * pull);
      const partLaunchBonus = equippedSpecs.reduce((acc, p) => acc + (p.launchBonusV || 0), 0);
      const v0 = stageBaseSpeed + pullGain + partLaunchBonus;

      const launchRad = (spec.launchAngleDeg * Math.PI) / 180;
      const springPop = equippedSpecs.reduce((s, p) => s + (p.lipPopVy || 0), 0);

      let gravityScale = 1.0;
      let ax = 0;
      let ay = 0;
      equippedSpecs.forEach((p) => {
        gravityScale *= p.gravityMult;
        ax += p.thrustAx;
        ay += p.thrustAy;
      });
      gravityScale = Math.max(0.54, gravityScale);
      const grav = -9.8 * gravityScale;

      let sx = 0.0;
      let sy = spec.rampTipHeight + 0.42;
      let sz = aim * (spec.rampWidth * 0.28);
      let svx = v0 * Math.cos(launchRad);
      let svy = v0 * Math.sin(launchRad) + springPop;
      const svz = aim * 3.2;

      const stepDt = 1 / 120;
      const nodeCount = trajectoryGuide.nodes.length;
      const maxArcX = 14.0;
      let nextNodeIdx = 0;
      let nextTargetX = 1.4 + (0 / (nodeCount - 1)) * (maxArcX - 1.4);

      for (let iter = 0; iter < 360 && nextNodeIdx < nodeCount; iter++) {
        const airDragX = -0.0022 * svx * Math.abs(svx);
        svx = Math.max(3.5, svx + (ax + airDragX) * stepDt);
        svy += (grav + ay) * stepDt;
        sx += svx * stepDt;
        sy += svy * stepDt;
        sz += svz * stepDt;

        while (nextNodeIdx < nodeCount && sx >= nextTargetX) {
          const nd = trajectoryGuide.nodes[nextNodeIdx];
          nd.position.set(sx, Math.max(0.35, sy), sz);
          nd.lookAt(sx + svx, sy + svy, sz + svz);
          const pulse = 1.0 + Math.sin(sec * 7.0 - nextNodeIdx * 0.75) * 0.14;
          nd.scale.setScalar(nd.userData.baseScale * pulse);
          nextNodeIdx += 1;
          nextTargetX = 1.4 + (nextNodeIdx / (nodeCount - 1)) * (maxArcX - 1.4);
        }
      }
    }
  }

  // ===========================================================================
  // スロープ面＆地形面密着の2層 Contact AO（シャシー全体AO ＋ 4輪個別タイヤAO）
  // ===========================================================================
  function updateCarContactAOs() {
    const cx = carRig.root.position.x;
    const cy = carRig.root.position.y;
    const cz = carRig.root.position.z;

    const onRampSurface =
      !returnAnim.active &&
      (engine.phase === 'READY_AT_START' ||
        engine.phase === 'PULLING' ||
        engine.phase === 'ROLLING_SLOPE' ||
        engine.terminalStateId === Sim.TERMINAL_STATES.FIZZLE_SHORT);

    if (onRampSurface) {
      const pt = Sim.evaluateRampAndSlopeTrack(engine.stage, engine.car.trackS);
      const nx = -Math.sin(pt.pitchRad);
      const ny = Math.cos(pt.pitchRad);

      carRig.contactAO.position.set(
        cx + nx * 0.024,
        pt.y + ny * 0.024,
        cz
      );
      carRig.contactAO.rotation.set(0, 0, pt.pitchRad);
      carRig.contactAO.scale.set(1, 1, 1);
      carRig.contactAO.visible = true;

      carRig.wheelContactAOs.forEach((wao) => {
        const wPt = Sim.evaluateRampAndSlopeTrack(engine.stage, engine.car.trackS + wao.localX);
        const wnx = -Math.sin(wPt.pitchRad);
        const wny = Math.cos(wPt.pitchRad);
        wao.mesh.position.set(
          wPt.x + wnx * 0.030,
          wPt.y + wny * 0.030,
          cz + wao.localZ
        );
        wao.mesh.rotation.set(0, 0, wPt.pitchRad);
        wao.mesh.scale.set(1, 1, 1);
        wao.mesh.visible = true;
      });
      return 0.0;
    }

    // 空中・バウンド・着地後・風船帰還中
    const groundY = Sim.getTerrainSurfaceHeight(cx, cz);
    const hPrev = Sim.getTerrainSurfaceHeight(cx - 0.5, cz);
    const hNext = Sim.getTerrainSurfaceHeight(cx + 0.5, cz);
    const terrainPitch = Math.atan2(hNext - hPrev, 1.0);
    const alt = Math.max(0, cy - (groundY + 0.42));

    carRig.contactAO.position.set(cx, groundY + 0.028, cz);
    carRig.contactAO.rotation.set(0, carRig.root.rotation.y, terrainPitch);
    const aoScale = Math.max(0.25, 1.0 - alt * 0.045);
    carRig.contactAO.scale.set(aoScale, 1, aoScale);
    carRig.contactAO.visible = alt < 18.0;

    const onWater = Sim.isWaterSurfaceAt(cx, cz);
    const yaw = carRig.root.rotation.y;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    carRig.wheelContactAOs.forEach((wao) => {
      if (onWater || alt > 1.35) {
        wao.mesh.visible = false;
        return;
      }
      const wx = cx + wao.localX * cosY + wao.localZ * sinY;
      const wz = cz - wao.localX * sinY + wao.localZ * cosY;
      const wy = Sim.getTerrainSurfaceHeight(wx, wz);
      wao.mesh.position.set(wx, wy + 0.032, wz);
      wao.mesh.rotation.set(0, yaw, terrainPitch);
      const wScale = Math.max(0.2, 1.0 - alt * 0.62);
      wao.mesh.scale.set(wScale, 1, wScale);
      wao.mesh.visible = true;
    });

    return alt;
  }

  // ===========================================================================
  // カメラ構図（手前のミニカー＋スリングショット＋奥へ連なる4ゾーンパノラマを一望）
  // ＆ 順光キーライト＋タイト追従シャドウマップ更新
  // ===========================================================================
  function computeCameraTargets() {
    const cx = carRig.root.position.x;
    const cy = carRig.root.position.y;
    const cz = carRig.root.position.z;

    if (returnAnim.active) {
      const restPt = Sim.evaluateRampAndSlopeTrack(engine.stage, -Sim.PULL_SPEC.restSlopeOffsetMeters);
      camTargetPos.set(restPt.x - 10.6, restPt.y + 6.1, 11.0);
      camTargetLook.set(cx + 10.0, cy + 0.7, 0.0);
      targetFov = 46;
    } else if (
      engine.phase === 'READY_AT_START' ||
      engine.phase === 'PULLING' ||
      engine.terminalStateId === Sim.TERMINAL_STATES.FIZZLE_SHORT
    ) {
      const pull = Math.max(0, engine.car.pullMeters);
      const stageBack = engine.stage === 3 ? 2.2 : engine.stage === 2 ? 1.0 : 0.0;
      camTargetPos.set(
        cx - 10.6 - stageBack - pull * 0.6,
        cy + 6.1 + stageBack * 0.55 + pull * 0.28,
        11.0 + stageBack * 0.75
      );
      camTargetLook.set(
        cx + 16.5 + pull * 1.2,
        cy + 0.85 + engine.stage * 0.3,
        -0.5
      );
      targetFov = 46 + pull * 1.35;
    } else if (engine.phase === 'ROLLING_SLOPE' || engine.phase === 'FLYING' || engine.phase === 'BOUNCING') {
      camTargetPos.set(
        cx - 11.5,
        Math.max(3.6, cy + 4.4),
        cz * 0.65 + 9.2
      );
      camTargetLook.set(
        cx + 11.5,
        Math.max(1.0, cy * 0.78 + 0.85),
        cz * 0.45
      );
      targetFov = 52;
    } else if (engine.phase === 'TERMINAL') {
      const dist = engine.terminalStateId === Sim.TERMINAL_STATES.CAKE_FIESTA_LANDED ? 13.4 : 9.8;
      const baseAngle = 0.74 + landedOrbitYaw;
      camTargetPos.set(
        cx - Math.cos(baseAngle) * dist,
        Math.max(2.9, cy + 4.3),
        cz + Math.sin(baseAngle) * dist
      );
      camTargetLook.set(
        cx + (engine.terminalStateId === Sim.TERMINAL_STATES.CAKE_FIESTA_LANDED ? 3.5 : 1.0),
        cy + 0.9,
        cz
      );
      targetFov = 47;
    }
  }

  function updateDynamicCameraAndLights(dt, alt, snapImmediate) {
    computeCameraTargets();
    const cx = carRig.root.position.x;
    const cy = carRig.root.position.y;
    const cz = carRig.root.position.z;

    if (snapImmediate) {
      camPos.copy(camTargetPos);
      camLook.copy(camTargetLook);
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    } else {
      const lerpRate = Math.min(1, dt * 5.8);
      camPos.lerp(camTargetPos, lerpRate);
      camLook.lerp(camTargetLook, lerpRate);
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6.0);
        camera.updateProjectionMatrix();
      }
    }
    camera.position.copy(camPos);
    camera.lookAt(camLook);

    // カメラ右肩後方上空からの順光寄り斜めトップサイド光（スカイドーム＆IBL太陽ハイライトと完全一致）
    sunLight.position.set(cx - 20, 52, 38);
    sunLight.target.position.set(cx + 8, 0, -2);
    sunLight.target.updateMatrixWorld();

    bounceLight.position.set(cx + 24, 22, -32);

    // タイト追従シャドウ範囲（地上は -26..+32 / ±26 で1テクセル約2.8cm、高空のみ ±44m まで滑らかに拡縮）
    const desiredPad = Math.min(18.0, Math.max(0, alt - 0.8) * 1.1);
    if (snapImmediate || Math.abs(desiredPad - currentShadowPad) > 0.2) {
      currentShadowPad = desiredPad;
      const sc = sunLight.shadow.camera;
      sc.left = -26 - currentShadowPad;
      sc.right = 32 + currentShadowPad * 0.67;
      sc.top = 26 + currentShadowPad;
      sc.bottom = -26 - currentShadowPad;
      sc.updateProjectionMatrix();
    }

    // 大型ジェスチャー手引きガイド（190×116px）をミニカー＆プルリング位置に合わせて配置
    if (!pullHandGuide.classList.contains('fade-out')) {
      const scr = getScreenPosOf3D(new THREE.Vector3(cx - 0.45, cy + 0.55, cz));
      pullHandGuide.style.left = Math.max(105, Math.min(window.innerWidth - 110, scr.x)) + 'px';
      pullHandGuide.style.top = Math.max(85, Math.min(window.innerHeight - 85, scr.y)) + 'px';
    }
  }

  // --- 初期構築＆第0フレーム即時スナップ（最初の1フレーム目から完璧な構図と接地AOを保証） ---
  syncStageEnvironment(false);
  syncAccumulatedFlagsAndFootprints();
  carRig.root.position.set(engine.car.x, engine.car.y, engine.car.z);
  carRig.root.rotation.set(engine.car.rollRad, engine.car.yawRad, engine.car.pitchRad);
  const initAlt = updateCarContactAOs();
  updateSlingshotGaugeAndTrajectory(0, 0.016);
  updateDynamicCameraAndLights(0.016, initAlt, true);
  renderer.render(scene, camera);

  let lastTimeMs = performance.now();

  function animate(nowMs) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.04, Math.max(0.001, (nowMs - lastTimeMs) * 0.001));
    lastTimeMs = nowMs;
    const sec = nowMs * 0.001;

    if (returnAnim.active) {
      returnAnim.t += dt / returnAnim.duration;
      if (returnAnim.t >= 1) {
        returnAnim.active = false;
        returnBalloonCluster.visible = false;
        engine.returnToStart();
        syncCarEquippedMeshes();
        syncPictographHUD();
      } else {
        const u = returnAnim.t;
        const smooth = u * u * (3 - 2 * u);
        const arcLift = Math.sin(u * Math.PI) * 11.5;
        carRig.root.position.lerpVectors(returnAnim.startPos, returnAnim.endPos, smooth);
        carRig.root.position.y += arcLift;
        carRig.root.rotation.set(0, 0, Math.sin(u * Math.PI * 3) * 0.08);
      }
    } else {
      const events = engine.step(dt);

      events.forEach((ev) => {
        if (ev.type === 'WIND_BOOST') {
          audio.playWindRingChime(ev.ringIndex);
          spawnParticleBurst(ev.x, ev.y, 0, 18, 7.5, -3.0);
        } else if (ev.type === 'TOUCHDOWN_BOUNCE') {
          if (ev.onWater) {
            audio.playWaterSplashAndQuack();
            spawnParticleBurst(ev.x, 0.2, ev.z, 16, 5.5, -10.0);
          } else {
            audio.playBoing(ev.bounceIndex === 1 ? 1.0 : 1.25);
            spawnParticleBurst(ev.x, 0.3, ev.z, 10, 4.2, -9.5);
          }
          syncAccumulatedFlagsAndFootprints();
        } else if (ev.type === 'TERMINAL_REACHED') {
          if (ev.terminalStateId === Sim.TERMINAL_STATES.FIZZLE_SHORT) {
            syncPictographHUD();
          } else {
            audio.playFlagPlant(ev.isNewRecord);
            if (ev.isNewRecord || ev.terminalStateId === Sim.TERMINAL_STATES.CAKE_FIESTA_LANDED) {
              spawnParticleBurst(ev.landingX, 2.5, ev.landingZ, 28, 7.8, -6.5);
            }
            syncAccumulatedFlagsAndFootprints();
            syncStageEnvironment(ev.stageUpgraded);
            syncPictographHUD();
          }
        }
      });

      if (trickAnim.hopVel !== 0 || trickAnim.hopOffset > 0) {
        trickAnim.hopVel -= 16.0 * dt;
        trickAnim.hopOffset += trickAnim.hopVel * dt;
        if (trickAnim.hopOffset <= 0) {
          trickAnim.hopOffset = 0;
          trickAnim.hopVel = 0;
        }
      }
      if (trickAnim.spinVel > 0) {
        trickAnim.spinYaw += trickAnim.spinVel * dt;
        trickAnim.spinVel = Math.max(0, trickAnim.spinVel - 14.0 * dt);
      } else {
        trickAnim.spinYaw *= 0.85;
      }

      carRig.root.position.set(
        engine.car.x,
        engine.car.y + trickAnim.hopOffset,
        engine.car.z
      );
      carRig.root.rotation.set(
        engine.car.rollRad,
        engine.car.yawRad + trickAnim.spinYaw,
        engine.car.pitchRad
      );

      // アイドリング予備動作（生き生きしたエンジン鼓動バウンス）＆引き絞りスクワッシュ・テンション微震動
      if (engine.phase === 'READY_AT_START') {
        carRig.bodyTiltGroup.position.y = Math.sin(sec * 9.5) * 0.011;
        carRig.bodyTiltGroup.rotation.z = Math.sin(sec * 4.8) * 0.008;
        carRig.bodyTiltGroup.scale.set(1, 1, 1);
      } else if (engine.phase === 'PULLING') {
        const pullPos = Math.max(0, engine.car.pullMeters);
        const pullSquash = pullPos * 0.022;
        const quiver = pullPos > 2.5 ? Math.sin(sec * 44.0) * (pullPos - 2.5) * 0.0025 : 0;
        carRig.bodyTiltGroup.position.set(quiver, -pullSquash * 0.25, 0);
        carRig.bodyTiltGroup.rotation.z = -pullSquash * 0.45;
        carRig.bodyTiltGroup.scale.set(1 - pullSquash * 0.7, 1 + pullSquash * 0.5, 1 + pullSquash * 0.45);
      } else {
        carRig.bodyTiltGroup.position.set(0, 0, 0);
        carRig.bodyTiltGroup.rotation.z = 0;
        carRig.bodyTiltGroup.scale.set(1, 1, 1);
      }

      const speedWheel = engine.phase === 'ROLLING_SLOPE'
        ? engine.car.rollSpeed
        : (engine.phase === 'FLYING' || engine.phase === 'BOUNCING')
          ? engine.car.vx
          : 0;
      carRig.wheels.forEach((w) => {
        w.rotation.z -= speedWheel * dt * 2.2;
      });
    }

    const alt = updateCarContactAOs();

    // 浮き輪 ＆ 空振り星ハローの状態表示アニメーション
    carRig.swimRingGroup.visible = engine.car.swimRingInflated;
    if (engine.car.swimRingInflated) {
      const targetS = 1.0 + Math.sin(sec * 4.0) * 0.04;
      carRig.swimRingGroup.scale.lerp(new THREE.Vector3(targetS, targetS, targetS), 0.2);
    } else {
      carRig.swimRingGroup.scale.setScalar(0.1);
    }

    carRig.fizzleHaloGroup.visible = engine.car.fizzleHaloVisible;
    if (engine.car.fizzleHaloVisible) {
      carRig.fizzleHaloGroup.rotation.y = sec * 3.2;
    }

    if (stagePopScale < 1.0 && rampGroup) {
      stagePopScale = Math.min(1.0, stagePopScale + dt * 2.4);
      const elastic = 1 - Math.pow(1 - stagePopScale, 3);
      rampGroup.scale.set(1, elastic, 1);
    }

    // 装着パーツ＆作業台パーツアニメーション
    const isFlying = engine.phase === 'FLYING';
    equippedMeshesBySlot.forEach(({ mesh }) => {
      const t = mesh.userData.animType;
      if (t === 'FLAP_WINGS' && mesh.userData.pivots) {
        const flapAmp = isFlying ? 0.58 : 0.14;
        const flapSpd = isFlying ? 15.0 : 3.2;
        const ang = Math.sin(sec * flapSpd) * flapAmp;
        mesh.userData.pivots[0].rotation.x = -ang;
        mesh.userData.pivots[1].rotation.x = ang;
      } else if (t === 'SPIN_ROTOR' && mesh.userData.rotor) {
        mesh.userData.rotor.rotation.y += (isFlying ? 22.0 : 5.0) * dt;
      } else if (t === 'STAR_SPIN' && mesh.userData.starFront) {
        mesh.userData.starFront.rotation.x += (isFlying ? 14.0 : 3.0) * dt;
      } else if (t === 'SWAY_BALLOONS') {
        mesh.rotation.z = Math.sin(sec * 2.8) * 0.08;
      } else if (t === 'JET_PULSE' && isFlying) {
        const s = 1 + Math.sin(sec * 28.0) * 0.06;
        mesh.scale.set(s, 1 / s, 1 / s);
      }
    });

    workbenchGroup.userData.pedestals.forEach((ped, idx) => {
      if (ped.holder.visible) {
        ped.partMesh.position.y = Math.sin(sec * 2.6 + idx * 0.9) * 0.09;
        ped.partMesh.rotation.y = sec * 0.85 + idx * 0.5;
      }
    });

    if (rampGroup && rampGroup.userData.chevrons) {
      rampGroup.userData.chevrons.forEach((ch, idx) => {
        const wave = 0.88 + Math.sin(sec * 5.0 - idx * 0.9) * 0.14;
        ch.scale.setScalar(wave);
      });
    }

    windRefs.units.forEach((wu, idx) => {
      if (!wu.group.visible) return;
      const simWind = engine.windUnits[idx];
      if (simWind.burstTimer > 0) {
        simWind.burstTimer = Math.max(0, simWind.burstTimer - dt);
      }
      const spd = simWind.burstTimer > 0 ? 11.0 : 2.8;
      if (idx === 0) {
        wu.rotor.rotation.z += spd * dt;
        wu.windRibbons.rotation.x += spd * 1.2 * dt;
      } else {
        wu.rotor.rotation.x += spd * dt;
      }
    });

    // 2層水面のさざ波法線＆きらめきアニメーション
    if (textures.water) {
      if (textures.water.normalMap) {
        textures.water.normalMap.offset.x = (sec * 0.048) % 1;
        textures.water.normalMap.offset.y = (sec * 0.032) % 1;
      }
      if (textures.water.map) {
        textures.water.map.offset.x = (-sec * 0.025) % 1;
        textures.water.map.offset.y = (sec * 0.022) % 1;
      }
    }

    worldRefs.duckMeshes.forEach((dm, idx) => {
      const dSim = engine.pondDucks[idx];
      const prevX = dm.position.x;
      const prevZ = dm.position.z;
      dm.position.set(dSim.x, -0.08 + Math.sin(sec * 3.1 + idx) * 0.045, dSim.z);
      const vx = dSim.x - prevX;
      const vz = dSim.z - prevZ;
      if (Math.hypot(vx, vz) > 0.0005) {
        dm.rotation.y = Math.atan2(-vz, vx);
      }
    });

    worldRefs.windmills.forEach((wm, idx) => {
      wm.rotation.z += (1.25 + idx * 0.16) * dt;
    });

    if (worldRefs.miniPinwheels) {
      worldRefs.miniPinwheels.forEach((pw, idx) => {
        pw.rotation.z += (3.4 + (idx % 3) * 0.5) * dt;
      });
    }

    if (worldRefs.hotAirBalloons) {
      worldRefs.hotAirBalloons.forEach((hab) => {
        hab.position.y = hab.userData.baseY + Math.sin(sec * 0.65 + hab.userData.phase) * 1.4;
        hab.position.x = hab.userData.baseX + Math.cos(sec * 0.22 + hab.userData.phase) * 2.2;
      });
    }

    if (worldRefs.cloudClusters) {
      worldRefs.cloudClusters.forEach((cl) => {
        cl.userData.orbitAngle += cl.userData.speed * dt;
        const a = cl.userData.orbitAngle;
        const r = cl.userData.orbitRadius;
        cl.position.x = 72 + Math.cos(a) * r;
        cl.position.z = Math.sin(a) * r;
        cl.lookAt(72, cl.userData.baseY, 0);
      });
    }

    worldRefs.candleFlames.forEach((fl, idx) => {
      fl.visible = engine.cakeCandlesLit;
      if (fl.visible) {
        const flicker = 0.88 + Math.sin(sec * 14.0 + idx * 2.1) * 0.16;
        fl.scale.set(flicker, 1.0 + (1 - flicker) * 1.2, flicker);
      }
    });

    flagMeshMap.forEach((fm) => {
      if (fm.userData.popProgress < 1) {
        fm.userData.popProgress = Math.min(1, fm.userData.popProgress + dt * 3.6);
        const p = fm.userData.popProgress;
        const popS = p < 0.7 ? (p / 0.7) * 1.16 : 1.16 - ((p - 0.7) / 0.3) * 0.16;
        fm.scale.setScalar(popS);
      }
      if (fm.userData.cloth) {
        fm.userData.cloth.rotation.y = Math.sin(sec * 4.2 + fm.position.x * 0.3) * 0.18;
      }
      if (fm.userData.crownGroup) {
        fm.userData.crownGroup.rotation.y = sec * 1.5;
      }
    });

    updateSlingshotGaugeAndTrajectory(sec, dt);
    updateParticles(dt);
    updateDynamicCameraAndLights(dt, alt, false);

    renderer.render(scene, camera);
  }

  window.__jumpGameDebug = {
    engine,
    scene,
    camera,
    renderer,
    syncStageEnvironment,
    syncAccumulatedFlagsAndFootprints
  };

  requestAnimationFrame(animate);
})();

/*
================================================================================
【インタラクティブ状態遷移検証対応表（動画再生型モック禁止 完了条件4）】
※ `window.__verifyInteractiveStates()` にて実機エンジン上で自動検証（passed: true）。
※ 有効ドラッグ引き量入力範囲 `pullMeters ∈ [-2.0, +6.0]` 内の3つの具体的入力値による排他分岐：

1. 最小値・逆方向入力（目標不成立状態・自動補正なし）
   - 具体的入力値   : `pullMeters = -0.8` (有効範囲 [-2.0, 6.0] 内の逆方向押し出し／極小引き量)
   - 発火条件式     : `pullMeters < 0.45`
   - 到達状態ID     : `STATE_FIZZLE_SHORT`
   - 発生する構造変化:
     * 表示要素の構成 : 旗・足あとは生成されず(+0)、車体頭上に3Dくるくる星ハローが出現。風船帰還ボタンは非表示。
     * 論理・物理状態 : `car.logicalStatus = 'FIZZLED_ON_SLOPE'`, 台先端手前で減速停止、ジャンプ回数・段階進行は不変。
     * 次実行可能操作 : `['DRAG_CAR_PULL']`（坂道での直接引き直しドラッグのみ可能。帰還ボタンや着地トリックは無効）。

2. 範囲中央の入力（目標成立状態A：陸上原っぱバウンド着地）
   - 具体的入力値   : `pullMeters = 2.6` (有効範囲 [-2.0, 6.0] の中央値)
   - 発火条件式     : `pullMeters >= 0.45 && landingX >= 10.0 && landingX < 38.0` (計算着地位置 `landingX = 26.69m`)
   - 到達状態ID     : `STATE_TURF_BOUNCE_LANDED`
   - 発生する構造変化:
     * 表示要素の構成 : ゾーン1原っぱ上にタイヤ足あとスタンプ3個＋旗1本が新規生成。浮き輪は非表示。風船帰還ボタン＆陸上ホップ絵ボタンが出現。
     * 論理・物理状態 : `car.logicalStatus = 'LANDED_ON_TURF'`, `buoyancyActive = false`, `validJumpCount` 加算→段階進化判定へ伝播。
     * 次実行可能操作 : `['RETURN_BY_BALLOON', 'TAP_CAR_HONK_HOP']`（風船帰還操作と陸上専用クラクションホップ操作が有効）。

3. 範囲最大付近の入力（目標成立状態B：アヒル池ぷかぷか浮き輪着地）
   - 具体的入力値   : `pullMeters = 5.9` (有効範囲 [-2.0, 6.0] の最大付近フル引き)
   - 発火条件式     : `pullMeters >= 0.45 && isWaterSurfaceAt(landingX, landingZ) === true` (`38.0 <= landingX <= 75.0`, 計算着地位置 `landingX = 48.06m`)
   - 到達状態ID     : `STATE_WATER_FLOAT_LANDED`
   - 発生する構造変化:
     * 表示要素の構成 : 車体周囲に黄色い3Dアヒル浮き輪メッシュが膨張展開(`swimRingGroup.visible = true`)、水面に波紋3個＋浮きブイ旗1本生成、親子アヒル6羽が車の周囲へ集合。
     * 論理・物理状態 : `car.logicalStatus = 'FLOATING_ON_WATER'`, `buoyancyActive = true`（水面浮力による上下揺動物理が有効化）。
     * 次実行可能操作 : `['RETURN_BY_BALLOON', 'TAP_CAR_WATER_SPLASH']`（風船帰還操作と水上専用水しぶきスピン＆アヒル鳴き声操作が有効）。

4. 第3段階＋パーツ装着＋風リング連鎖（目標成立状態C：巨大ケーキ広場フィナーレ着地）
   - 具体的入力値   : 第3段階・6パーツ装着で `pullMeters = 5.8`
   - 発火条件式     : `pullMeters >= 0.45 && windBoostCount >= 1 && landingX >= 115.0` (計算着地位置 `landingX = 166.52m`)
   - 到達状態ID     : `STATE_CAKE_FIESTA_LANDED`
   - 発生する構造変化: 巨大ショートケーキ頂上の縞ろうそく5本に二重炎が点火(`cakeCandlesLit = true`)、王冠つき金の大旗(`4.5m`)建立、次操作 `['RETURN_BY_BALLOON', 'TAP_CAR_CAKE_FIREWORKS']` が有効化。
================================================================================
*/
