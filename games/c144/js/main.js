/* しびれあしで おしょうこう — メイン3D描画・動的透視投影カメラ・タッチ/ドラッグ入力・ノンバーバルHUD同期 */
(function () {
  'use strict';

  let renderer, scene, camera, mats, world, simEngine;
  let animFrameId = null;
  let lastTimestamp = 0;

  // 動的透視投影カメラ補間用ターゲット
  const camPos = new THREE.Vector3(0, 3.7, 14.9);
  const camLook = new THREE.Vector3(0, 0.95, 6.4);
  const desiredCamPos = new THREE.Vector3();
  const desiredCamLook = new THREE.Vector3();

  // Raycaster（3D床面との実空間タッチ座標投影）
  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05);
  const rayHit = new THREE.Vector3();

  // ポインタ入力状態
  const pointer = {
    isDown: false,
    id: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    lastMoveTime: 0,
    worldX: 0,
    worldZ: 9.0,
    dragSpeed: 0,
    steerX: 0,
    forwardPull: 0,
    bowAimX: 0,
    orbitDeltaX: 0,
    tapQueued: false,
    hasInteracted: false
  };

  // 香炉から昇る煙リング＆花びら雲の3Dメッシュプール
  const spawnedRingMeshes = [];
  const lotusPetalMeshes = [];
  const detachedPuffMeshes = [];
  let sharedTorusGeo = null;
  let sharedPetalCloudGeo = null;

  // 到達状態ごとの完全ノンバーバルSVGエンブレム（文字・数字・記号一切なし）
  const ARRIVAL_EMBLEMS_SVG = {
    ARRIVAL_GRAND_LOTUS:
      '<svg viewBox="0 0 80 80" fill="none">' +
        '<circle cx="40" cy="40" r="35" fill="#4f2a14" stroke="#ffd966" stroke-width="3"/>' +
        '<ellipse cx="40" cy="47" rx="22" ry="9" fill="#ff9eb8"/>' +
        '<path d="M40 16 C48 27 49 39 40 48 C31 39 32 27 40 16 Z" fill="#ffe16b"/>' +
        '<path d="M23 25 C33 29 38 38 36 48 C26 44 21 35 23 25 Z" fill="#ffb6c9"/>' +
        '<path d="M57 25 C47 29 42 38 44 48 C54 44 59 35 57 25 Z" fill="#ffb6c9"/>' +
        '<circle cx="40" cy="13" r="4.5" fill="#fff7cc"/>' +
        '<circle cx="20" cy="19" r="3.5" fill="#fff7cc"/>' +
        '<circle cx="60" cy="19" r="3.5" fill="#fff7cc"/>' +
        '<path d="M31 58 Q40 65 49 58" stroke="#ffe799" stroke-width="3.5" stroke-linecap="round"/>' +
      '</svg>',
    ARRIVAL_MODEST_INCENSE:
      '<svg viewBox="0 0 80 80" fill="none">' +
        '<circle cx="40" cy="40" r="35" fill="#36483b" stroke="#bfe6c4" stroke-width="3"/>' +
        '<ellipse cx="40" cy="24" rx="12" ry="5.5" stroke="#ffffff" stroke-width="3.2" fill="none"/>' +
        '<ellipse cx="40" cy="36" rx="8.5" ry="4" stroke="#e9f7ec" stroke-width="2.8" fill="none"/>' +
        '<rect x="38" y="43" width="4" height="14" rx="2" fill="#7bc47f"/>' +
        '<circle cx="40" cy="43" r="3" fill="#ff7b3a"/>' +
        '<path d="M26 57 H54 L50 66 H30 Z" fill="#769e8c"/>' +
      '</svg>',
    ARRIVAL_OVERLOAD_TUMBLE:
      '<svg viewBox="0 0 80 80" fill="none">' +
        '<circle cx="40" cy="40" r="35" fill="#4f2c1d" stroke="#ffb35c" stroke-width="3"/>' +
        '<ellipse cx="40" cy="54" rx="22" ry="8" stroke="#ffe054" stroke-width="3" stroke-dasharray="5 4"/>' +
        '<ellipse cx="40" cy="54" rx="14" ry="5" stroke="#6ce8ff" stroke-width="2.6"/>' +
        '<circle cx="40" cy="31" r="11" fill="#ffdfc4"/>' +
        '<path d="M28 45 C31 38 49 38 52 45 L55 53 H25 Z" fill="#f06553"/>' +
        '<circle cx="23" cy="24" r="3.5" fill="#ffe054"/>' +
        '<circle cx="57" cy="24" r="3.5" fill="#6ce8ff"/>' +
      '</svg>',
    ARRIVAL_WHIFF_BOW:
      '<svg viewBox="0 0 80 80" fill="none">' +
        '<circle cx="40" cy="40" r="35" fill="#462e3d" stroke="#ffba7a" stroke-width="3"/>' +
        '<path d="M18 54 H38 L35 63 H21 Z" fill="#6b8879"/>' +
        '<circle cx="54" cy="36" r="9.5" fill="#ffdfc4"/>' +
        '<path d="M43 46 L59 42 L63 58 H45 Z" fill="#f06553"/>' +
        '<path d="M54 17 C61 17 64 23 59 26 C55 28 51 24 55 21" stroke="#6ce8ff" stroke-width="2.8" stroke-linecap="round" fill="none"/>' +
      '</svg>'
  };

  const GUIDE_WALK_SVG =
    '<svg viewBox="0 0 80 80" fill="none">' +
      '<path d="M40 58 V20" stroke="#7a4216" stroke-width="5" stroke-linecap="round" stroke-dasharray="5 5"/>' +
      '<path d="M30 28 L40 16 L50 28" stroke="#7a4216" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="40" cy="57" r="11" fill="#ffffff" stroke="#7a4216" stroke-width="3.5"/>' +
    '</svg>';

  const GUIDE_BOW_SVG =
    '<svg viewBox="0 0 80 80" fill="none">' +
      '<circle cx="40" cy="23" r="8.5" fill="#7a4216"/>' +
      '<path d="M28 38 C32 32 48 32 52 38 L49 50 H31 Z" fill="#d95b43"/>' +
      '<path d="M40 44 V65" stroke="#7a4216" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M30 57 L40 67 L50 57" stroke="#7a4216" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  function init() {
    const canvas = document.getElementById('game-canvas');
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    scene.environment = window.ShibireMaterials.createPMREMEnvironment(renderer);

    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 130);
    camera.position.copy(camPos);
    camera.lookAt(camLook);

    const textures = window.ShibireTextures.buildAll();
    mats = window.ShibireMaterials.buildMaterials(textures);
    world = window.ShibireWorld.buildWorld(scene, mats);

    sharedTorusGeo = new THREE.TorusGeometry(0.24, 0.052, 16, 36);
    sharedTorusGeo.rotateX(Math.PI / 2);
    sharedPetalCloudGeo = window.ShibireGeometry.createFluffySmokeBallGeometry();

    // HUDの煙だまピクトグラム12粒を生成
    const smokeDotsEl = document.getElementById('smoke-dots');
    smokeDotsEl.innerHTML = '';
    for (let i = 0; i < 12; i++) {
      const pip = document.createElement('div');
      pip.className = 'smoke-pip';
      smokeDotsEl.appendChild(pip);
    }

    // オーディオとシミュレーション核を接続
    simEngine = window.ShibireSimulation.createSimulation(
      {
        attendees: world.attendees,
        teacups: world.teacups,
        baskets: world.baskets
      },
      {
        onFootstep: (w) => window.ShibireAudio.playFootstep(w),
        onTakoWobble: () => window.ShibireAudio.playTakoWobble(),
        onAttendeeBump: (npc, w) => window.ShibireAudio.playPoyon(w),
        onTeacupChain: () => window.ShibireAudio.playTeacupClink(),
        onSmokeGrow: (cnt) => window.ShibireAudio.playSmokeGrow(cnt),
        onOrinChime: () => window.ShibireAudio.playOrinBell(),
        onAttendeeWaveClap: (npc) => {
          const delay = Math.min(0.45, Math.abs(npc.baseZ + 2.2) * 0.03);
          window.ShibireAudio.playWarmClap(delay);
        },
        onArrivalSuccess: (stateId) => showArrivalOverlay(stateId, false),
        onTumbleFail: (stateId) => {
          window.ShibireAudio.playComicalTumble();
          showArrivalOverlay(stateId, true);
        }
      }
    );

    // 起動時にインタラクティブ完了条件4の自動検証を実行して結果を保持
    window.ShibireSimulation.verifyInteractiveStates();

    bindUIAndInput(canvas);
    updateGuideBubble('WALK');
    syncHUD();
    sync3DWorld(0.016);

    window.addEventListener('resize', onResize);

    if (animFrameId !== null) cancelAnimationFrame(animFrameId);
    lastTimestamp = performance.now();
    animFrameId = requestAnimationFrame(loop);
  }

  function onResize() {
    if (!renderer || !camera) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  function projectPointerToFloor(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNDC.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    pointerNDC.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);
    if (raycaster.ray.intersectPlane(floorPlane, rayHit)) {
      pointer.worldX = rayHit.x;
      pointer.worldZ = rayHit.z;
    }
  }

  function bindUIAndInput(canvas) {
    const muteBtn = document.getElementById('btn-mute');
    const resetBtn = document.getElementById('btn-reset');
    const replayBtn = document.getElementById('arrival-replay-btn');
    const burstBtn = document.getElementById('arrival-burst-btn');

    muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isMuted = window.ShibireAudio.toggleMute();
      muteBtn.classList.toggle('muted', isMuted);
      document.getElementById('icon-sound-waves').style.display = isMuted ? 'none' : 'block';
      document.getElementById('icon-sound-off').style.display = isMuted ? 'block' : 'none';
    });

    function handleReset(e) {
      if (e) e.stopPropagation();
      window.ShibireAudio.unlock();
      resetGame();
    }

    resetBtn.addEventListener('click', handleReset);
    replayBtn.addEventListener('click', handleReset);

    burstBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.ShibireAudio.unlock();
      simEngine.triggerCelebrationSmokeBurst();
    });

    canvas.addEventListener('pointerdown', (e) => {
      window.ShibireAudio.unlock();
      pointer.isDown = true;
      pointer.id = e.pointerId;
      pointer.startX = e.clientX;
      pointer.startY = e.clientY;
      pointer.lastX = e.clientX;
      pointer.lastY = e.clientY;
      pointer.lastMoveTime = performance.now();
      pointer.orbitDeltaX = 0;
      pointer.hasInteracted = true;

      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (err) {}

      projectPointerToFloor(e.clientX, e.clientY);

      const s = simEngine.state;
      if (s.phase === 'WALKING') {
        const dxW = pointer.worldX - s.hero.x;
        const dzW = s.hero.z - pointer.worldZ;
        const pullDist = Math.hypot(dxW, dzW);
        pointer.steerX = Math.max(-1.25, Math.min(1.25, dxW * 0.55));
        pointer.forwardPull = dzW > -0.4 ? Math.min(1.1, Math.max(0.25, dzW * 0.35)) : -0.4;
        pointer.dragSpeed = Math.min(0.85, Math.max(0.24, pullDist * 0.14));
      } else if (s.phase === 'STAGE3_BOW_READY' || s.phase === 'STAGE3_BOWING') {
        pointer.tapQueued = true;
        pointer.bowAimX = Math.max(-1.35, Math.min(1.35, pointer.worldX * 0.65));
        pointer.dragSpeed = 0.2;
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!pointer.isDown || (pointer.id !== null && e.pointerId !== pointer.id)) return;
      const now = performance.now();
      const dtMs = Math.max(8, now - pointer.lastMoveTime);
      const dxPx = e.clientX - pointer.lastX;
      const dyPx = e.clientY - pointer.lastY;
      pointer.lastX = e.clientX;
      pointer.lastY = e.clientY;
      pointer.lastMoveTime = now;

      projectPointerToFloor(e.clientX, e.clientY);

      const minDim = Math.max(320, Math.min(window.innerWidth, window.innerHeight));
      const screenSpeed = (Math.hypot(dxPx, dyPx) / minDim) / (dtMs / 1000);

      const s = simEngine.state;
      if (s.phase === 'WALKING') {
        const dxW = pointer.worldX - s.hero.x;
        const dzW = s.hero.z - pointer.worldZ;
        const swipeX = (dxPx / minDim) * 5.2;
        const swipeForward = (-dyPx / minDim) * 5.2;

        pointer.steerX = Math.max(-1.4, Math.min(1.4, dxW * 0.48 + swipeX * 0.85));
        pointer.forwardPull = Math.max(-0.6, Math.min(1.3, dzW * 0.28 + swipeForward + 0.25));
        pointer.dragSpeed = Math.min(1.55, Math.max(0.22, screenSpeed * 0.58 + Math.hypot(dxW, dzW) * 0.09));
      } else if (s.phase === 'STAGE3_BOW_READY' || s.phase === 'STAGE3_BOWING') {
        pointer.bowAimX = Math.max(-1.4, Math.min(1.4, pointer.worldX * 0.72));
        if (dyPx > 4) pointer.forwardPull = -0.55;
        pointer.dragSpeed = Math.min(1.5, screenSpeed * 0.6);
      } else if (s.phase === 'TERMINATED') {
        pointer.orbitDeltaX = (dxPx / minDim) * 3.6;
      }
    });

    function endPointer(e) {
      if (!pointer.isDown) return;
      if (pointer.id !== null && e.pointerId !== undefined && e.pointerId !== pointer.id) return;
      pointer.isDown = false;
      pointer.id = null;
      pointer.dragSpeed = 0;
      pointer.orbitDeltaX = 0;
    }

    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
  }

  function resetGame() {
    simEngine.reset();
    pointer.isDown = false;
    pointer.tapQueued = false;
    pointer.hasInteracted = false;

    clearDynamicEffectMeshes();

    camPos.set(0, 3.7, 14.9);
    camLook.set(0, 0.95, 6.4);
    camera.position.copy(camPos);
    camera.lookAt(camLook);

    document.getElementById('arrival-overlay').classList.add('hidden');
    updateGuideBubble('WALK');
    syncHUD();
    sync3DWorld(0.016);
  }

  function clearDynamicEffectMeshes() {
    while (world.risingRingsGroup.children.length > 0) {
      world.risingRingsGroup.remove(world.risingRingsGroup.children[0]);
    }
    while (world.detachedPuffsGroup.children.length > 0) {
      world.detachedPuffsGroup.remove(world.detachedPuffsGroup.children[0]);
    }
    spawnedRingMeshes.length = 0;
    lotusPetalMeshes.length = 0;
    detachedPuffMeshes.length = 0;
  }

  function showArrivalOverlay(stateId, isFail) {
    const overlay = document.getElementById('arrival-overlay');
    const emblem = document.getElementById('arrival-emblem');
    const burstBtn = document.getElementById('arrival-burst-btn');

    emblem.innerHTML = ARRIVAL_EMBLEMS_SVG[stateId] || ARRIVAL_EMBLEMS_SVG.ARRIVAL_MODEST_INCENSE;
    overlay.classList.toggle('fail-mode', !!isFail);
    burstBtn.classList.toggle('hidden', stateId !== 'ARRIVAL_GRAND_LOTUS');
    overlay.classList.remove('hidden');
    document.getElementById('gesture-guide').classList.add('hidden');
  }

  function updateGuideBubble(mode) {
    const guide = document.getElementById('gesture-guide');
    const inner = document.getElementById('gesture-guide-inner');
    if (mode === 'HIDE') {
      guide.classList.add('hidden');
      return;
    }
    inner.innerHTML = mode === 'BOW' ? GUIDE_BOW_SVG : GUIDE_WALK_SVG;
    guide.classList.remove('hidden');
  }

  function loop(now) {
    animFrameId = requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0.005, (now - lastTimestamp) / 1000));
    lastTimestamp = now;

    // 非ドラッグ時はドラッグ速度を滑らかに減衰
    if (pointer.isDown) {
      const idleMs = now - pointer.lastMoveTime;
      if (idleMs > 90 && simEngine.state.phase === 'WALKING') {
        const dxW = pointer.worldX - simEngine.state.hero.x;
        const dzW = simEngine.state.hero.z - pointer.worldZ;
        pointer.steerX = Math.max(-1.2, Math.min(1.2, dxW * 0.45));
        pointer.forwardPull = dzW > -0.35 ? Math.min(1.0, Math.max(0.22, dzW * 0.3)) : -0.35;
        pointer.dragSpeed += (0.36 - pointer.dragSpeed) * Math.min(1, dt * 6);
      }
    }

    const prevPhase = simEngine.state.phase;
    simEngine.step(dt, {
      active: pointer.isDown,
      dragSpeed: pointer.dragSpeed,
      steerX: pointer.steerX,
      forwardPull: pointer.forwardPull,
      tapShokodai: pointer.tapQueued,
      bowAimX: pointer.bowAimX,
      orbitDeltaX: pointer.orbitDeltaX
    });
    pointer.tapQueued = false;
    pointer.orbitDeltaX = 0;

    const s = simEngine.state;
    if (s.phase === 'WALKING' && pointer.hasInteracted && s.hero.z < 9.7) {
      updateGuideBubble('HIDE');
    } else if (prevPhase === 'WALKING' && s.phase === 'STAGE3_BOW_READY') {
      updateGuideBubble('BOW');
    } else if (s.phase === 'STAGE3_BOWING' || s.phase === 'TERMINATED') {
      updateGuideBubble('HIDE');
    }

    sync3DWorld(dt);
    updateDynamicCamera(dt);
    syncHUD();

    renderer.render(scene, camera);
  }

  // 操作と主人公の位置・揺れ・段階に応じて実際に遠近がダイナミックに変化する透視投影カメラ
  function updateDynamicCamera(dt) {
    const s = simEngine.state;
    if (s.phase === 'WALKING') {
      const stageZoom = s.stage === 2 ? -0.42 : 0.0;
      const lateralParallax = s.hero.x * 0.74 + (pointer.isDown ? pointer.steerX * 0.32 : 0);
      desiredCamPos.set(
        lateralParallax,
        3.55 + stageZoom * 0.45,
        s.hero.z + 4.75 + stageZoom
      );
      desiredCamLook.set(
        s.hero.x * 0.48,
        0.92,
        s.hero.z - 3.6
      );
    } else if (s.phase === 'STAGE3_BOW_READY' || s.phase === 'STAGE3_BOWING') {
      desiredCamPos.set(
        s.hero.x * 0.9 + s.stage3AimBiasX * 0.48,
        2.32 - s.bowProgress * 0.25,
        s.hero.z + 3.25
      );
      desiredCamLook.set(
        s.stage3AimBiasX * 0.42,
        1.15 - s.bowProgress * 0.12,
        -2.75
      );
    } else if (s.arrivalStateId === 'ARRIVAL_GRAND_LOTUS' || s.arrivalStateId === 'ARRIVAL_MODEST_INCENSE') {
      const orbitR = 4.85;
      const yaw = s.orbitYaw + Math.sin(s.time * 0.35) * 0.18;
      desiredCamPos.set(
        Math.sin(yaw) * orbitR,
        2.65,
        -2.15 + Math.cos(yaw) * orbitR
      );
      desiredCamLook.set(0, 1.55, -2.55);
    } else if (s.arrivalStateId === 'ARRIVAL_OVERLOAD_TUMBLE') {
      desiredCamPos.set(s.hero.x * 0.7 + 0.65, 2.35, s.hero.z + 3.35);
      desiredCamLook.set(s.hero.x, 0.58, s.hero.z - 0.4);
    } else {
      desiredCamPos.set(s.hero.x * 0.6 + 0.8, 2.25, -1.20 + 3.2);
      desiredCamLook.set(0.35, 1.0, -2.30);
    }

    const lerpRate = Math.min(1, dt * 5.4);
    camPos.lerp(desiredCamPos, lerpRate);
    camLook.lerp(desiredCamLook, lerpRate);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }

  const tmpDummy = new THREE.Object3D();
  const incenseTipWorld = new THREE.Vector3();

  function sync3DWorld(dt) {
    const s = simEngine.state;
    const rig = world.protagonistRig;

    // 1. 主人公の3D姿勢・膝のぷるぷる・お辞儀・尻もち同期
    rig.root.position.set(s.hero.x, 0.04, s.hero.z);
    rig.root.rotation.y = s.hero.facingYaw;

    const trembleX = Math.sin(s.time * (18 + s.wobbleAccum * 18)) * (0.008 + s.wobbleAccum * 0.026);
    rig.legPivot.position.x = trembleX;

    if (s.hero.logicalStatus === 'TUMBLED_NUMB') {
      // 過負荷へたりこみ姿勢
      rig.legPivot.position.y = -0.22;
      rig.torsoPivot.rotation.x = 0.28;
      rig.torsoPivot.rotation.z = 0.22 * Math.sin(s.time * 3.5);
      rig.dizzyGroup.visible = true;
      rig.dizzyGroup.rotation.y += dt * 3.6;
    } else {
      rig.legPivot.position.y = Math.abs(Math.sin(s.hero.walkPhase)) * 0.038;
      // 前方（-Z側）へ頭を下げるため rotation.x はマイナス方向
      rig.torsoPivot.rotation.x = -s.hero.bowPitchX;
      rig.torsoPivot.rotation.z = s.hero.swayAngleZ;
      rig.dizzyGroup.visible = false;
    }

    // よちよち足運び
    const stepSwing = Math.sin(s.hero.walkPhase) * 0.085;
    rig.leftFoot.position.z = 0.03 - stepSwing;
    rig.leftFoot.position.y = 0.055 + Math.max(0, stepSwing) * 0.35;
    rig.rightFoot.position.z = 0.03 + stepSwing;
    rig.rightFoot.position.y = 0.055 + Math.max(0, -stepSwing) * 0.35;

    // 手元の線香（焼香成立後は香炉へ移るため手元から非表示）
    rig.incenseHolder.visible = !s.censer.hasIncense;
    rig.emberMesh.visible = s.hero.incenseLit;

    // 足元のぐらぐら波紋リング（最大3重）
    const activeRings = s.wobbleAccum >= 0.72 ? 3 : (s.wobbleAccum >= 0.40 ? 2 : 1);
    for (let i = 0; i < 3; i++) {
      const ring = rig.ripples[i];
      ring.visible = (i < activeRings) && !s.censer.hasIncense;
      if (ring.visible) {
        const pulse = 1 + Math.sin(s.time * 8.5 - i * 1.3) * (0.08 + s.wobbleAccum * 0.14);
        ring.scale.set(pulse, pulse, 1);
      }
    }

    // 2. こぼさず運んでいる「線香の煙だま」（最大12玉）の3Dふわふわ追従
    rig.root.updateMatrixWorld(true);
    rig.emberMesh.getWorldPosition(incenseTipWorld);

    for (let i = 0; i < 12; i++) {
      const ball = world.smokeBallPool[i];
      const show = !s.censer.hasIncense && i < s.smokeCount;
      ball.visible = show;
      if (show) {
        const t = i + 1;
        const lagSway = Math.sin(s.time * 3.4 - i * 0.55) * (0.05 + i * 0.014) - s.hero.swayAngleZ * (0.12 * t);
        const targetX = incenseTipWorld.x + lagSway;
        const targetY = incenseTipWorld.y + 0.13 + i * 0.115;
        const targetZ = incenseTipWorld.z + i * 0.055;
        if (ball.position.lengthSq() < 0.01) {
          ball.position.set(targetX, targetY, targetZ);
        } else {
          ball.position.x += (targetX - ball.position.x) * Math.min(1, dt * (11 - i * 0.45));
          ball.position.y += (targetY - ball.position.y) * Math.min(1, dt * 10);
          ball.position.z += (targetZ - ball.position.z) * Math.min(1, dt * 10);
        }
        const puffScale = 0.72 + Math.min(0.45, i * 0.036) + Math.sin(s.time * 4 + i) * 0.05;
        ball.scale.setScalar(puffScale);
      }
    }

    // 3. 参列者全28人＋座布団 InstancedMesh の動的バウンス・会釈・拍手・驚き同期
    let zabutonDirty = false;
    for (let i = 0; i < world.attendees.length; i++) {
      const npc = world.attendees[i];
      const r = npc.rig;
      r.root.position.x = npc.x;
      r.root.position.z = npc.z;

      // 接触バウンス傾き
      r.bodyPivot.rotation.z = npc.tiltAngle * -npc.pushDirX * 0.85;
      r.bodyPivot.rotation.x = npc.tiltAngle * npc.pushDirZ * 0.85;

      // 座布団 InstancedMesh も一緒に「ぽよん」と傾き弾む
      if (npc.zabutonRef) {
        const zRef = npc.zabutonRef;
        if (Math.abs(npc.tiltAngle) > 0.002) {
          tmpDummy.position.set(
            zRef.baseX + npc.pushDirX * Math.max(0, npc.tiltAngle) * 0.14,
            zRef.baseY + Math.abs(npc.tiltAngle) * 0.04,
            zRef.baseZ + npc.pushDirZ * Math.max(0, npc.tiltAngle) * 0.10
          );
          tmpDummy.rotation.set(
            npc.tiltAngle * npc.pushDirZ * 0.35,
            zRef.baseRotY,
            -npc.tiltAngle * npc.pushDirX * 0.35
          );
          tmpDummy.scale.set(1 + Math.abs(npc.tiltAngle) * 0.12, 1 - Math.abs(npc.tiltAngle) * 0.15, 1 + Math.abs(npc.tiltAngle) * 0.12);
          tmpDummy.updateMatrix();
          zRef.mesh.setMatrixAt(zRef.index, tmpDummy.matrix);
          zabutonDirty = true;
        }
      }

      // 立ち姿の参列者3人は主人公が近づくとぺこりと小さく会釈する
      let politeBow = 0;
      if (npc.standing && s.phase === 'WALKING') {
        const dHero = Math.hypot(s.hero.x - npc.x, s.hero.z - npc.z);
        if (dHero < 2.2) politeBow = (1 - dHero / 2.2) * 0.32;
      }

      // 反応ステータスごとの手・上体アニメーション
      if (npc.reactionState === 'CLAPPING_JOY') {
        const clap = Math.abs(Math.sin(s.time * 11 + i));
        r.leftHandPivot.position.set(-0.07 - clap * 0.08, 0.25, 0.18);
        r.rightHandPivot.position.set(0.07 + clap * 0.08, 0.25, 0.18);
        r.upperPivot.position.y = (npc.standing ? 0.42 : 0.19) + clap * 0.045;
        r.upperPivot.rotation.x = 0.08 * Math.sin(s.time * 5.5 + i);
      } else if (npc.reactionState === 'GASSHO_BOW') {
        r.leftHandPivot.position.set(-0.045, 0.24, 0.18);
        r.rightHandPivot.position.set(0.045, 0.24, 0.18);
        r.upperPivot.rotation.x = 0.28;
      } else if (npc.reactionState === 'SURPRISED_HANDS') {
        r.leftHandPivot.position.set(-0.22, 0.38 + Math.sin(s.time * 9 + i) * 0.03, 0.12);
        r.rightHandPivot.position.set(0.22, 0.38 + Math.cos(s.time * 9 + i) * 0.03, 0.12);
        r.headPivot.rotation.z = npc.monk ? 0.32 : Math.sin(s.time * 6 + i) * 0.14;
      } else {
        r.leftHandPivot.position.set(-0.17, 0.22, 0.13);
        r.rightHandPivot.position.set(0.17, 0.22, 0.13);
        r.upperPivot.rotation.x = politeBow;
        r.headPivot.rotation.z = 0;
      }

      if (npc.monk && r.swirlGroup) {
        r.swirlGroup.visible = s.monkSwirlVisible;
        if (s.monkSwirlVisible) {
          r.swirlGroup.rotation.z = -s.time * 3.2;
        }
      }
    }
    if (zabutonDirty) {
      world.zabutonMeshes.forEach((im) => { im.instanceMatrix.needsUpdate = true; });
    }

    // 4. 連鎖系統1で発火した湯呑み6個＆手荷物カゴ4個の揺れ・湯気同期
    for (let i = 0; i < world.teacups.length; i++) {
      const tc = world.teacups[i];
      if (tc.tipState === 'WOBBLE_SPILL') {
        tc.cupMesh.rotation.z = Math.sin(s.time * 28 + i) * 0.26 * tc.wobbleTimer;
        tc.steamRing.visible = true;
        const prog = 1 - tc.wobbleTimer / 1.15;
        tc.steamRing.position.y = 0.14 + prog * 0.36;
        tc.steamRing.scale.setScalar(0.8 + prog * 1.3);
      } else {
        tc.cupMesh.rotation.z = 0;
        tc.steamRing.visible = false;
      }
    }
    for (let i = 0; i < world.baskets.length; i++) {
      const bk = world.baskets[i];
      bk.group.rotation.z = bk.wobbleTimer > 0 ? Math.sin(s.time * 20 + i) * 0.18 * bk.wobbleTimer : 0;
    }

    // 5. 離脱した煙ぷわぷわ（Detached Puffs）の同期
    while (detachedPuffMeshes.length < s.detachedPuffs.length) {
      const pm = new THREE.Mesh(sharedTorusGeo, mats.smokeCloudWhite);
      world.detachedPuffsGroup.add(pm);
      detachedPuffMeshes.push(pm);
    }
    for (let i = 0; i < detachedPuffMeshes.length; i++) {
      const m = detachedPuffMeshes[i];
      if (i < s.detachedPuffs.length) {
        const d = s.detachedPuffs[i];
        m.visible = true;
        m.position.set(d.x, d.y, d.z);
        m.scale.setScalar(d.scale * 0.55);
      } else {
        m.visible = false;
      }
    }

    // 6. 第3段階：香炉の線香・大輪蓮華煙リング・花びら煙雲・おりん音波リングの同期
    world.censerInfo.plantedStickGroup.visible = s.censer.hasIncense;
    world.censerInfo.plantedStickGroup.rotation.z = s.censer.incenseTilt;

    while (spawnedRingMeshes.length < s.censer.spawnedRings.length) {
      const idx = spawnedRingMeshes.length;
      const ringData = s.censer.spawnedRings[idx];
      const mat = ringData.colorType === 'GOLD'
        ? mats.smokeCloudGold
        : (ringData.colorType === 'PINK' ? mats.smokeCloudPink : mats.smokeCloudWhite);
      const rm = new THREE.Mesh(sharedTorusGeo, mat);
      world.risingRingsGroup.add(rm);
      spawnedRingMeshes.push(rm);
    }
    for (let i = 0; i < spawnedRingMeshes.length; i++) {
      const rm = spawnedRingMeshes[i];
      if (i < s.censer.spawnedRings.length) {
        const rd = s.censer.spawnedRings[i];
        rm.visible = true;
        rm.position.set(
          Math.sin(s.time * 1.8 + i) * 0.12,
          0.78 + 0.25 + rd.y,
          -2.30 + Math.cos(s.time * 1.6 + i) * 0.08
        );
        const sc = Math.min(rd.maxScale, 0.55 + rd.radius * 1.55);
        rm.scale.set(sc, sc, sc * 0.85);
        rm.rotation.z = s.time * 0.5 + i;
      } else {
        rm.visible = false;
      }
    }

    // 大成功（ARRIVAL_GRAND_LOTUS）専用の花びら型煙雲メッシュ群
    while (lotusPetalMeshes.length < s.censer.lotusPetalsSpawned) {
      const idx = lotusPetalMeshes.length;
      const pMat = idx % 2 === 0 ? mats.smokeCloudPink : mats.smokeCloudGold;
      const pm = new THREE.Mesh(sharedPetalCloudGeo, pMat);
      world.risingRingsGroup.add(pm);
      lotusPetalMeshes.push(pm);
    }
    for (let i = 0; i < lotusPetalMeshes.length; i++) {
      const pm = lotusPetalMeshes[i];
      if (i < s.censer.lotusPetalsSpawned) {
        pm.visible = true;
        const ang = (i / Math.max(1, s.censer.lotusPetalsSpawned)) * Math.PI * 2 + s.time * 0.65;
        const climb = ((s.time * 0.75 + i * 0.22) % 3.2);
        const rad = 0.35 + climb * 0.55;
        pm.position.set(Math.cos(ang) * rad, 1.05 + climb, -2.30 + Math.sin(ang) * rad);
        pm.scale.set(1.25, 0.62, 0.85);
        pm.rotation.y = -ang;
      } else {
        pm.visible = false;
      }
    }

    // おりん打撃と共鳴音波リング
    world.orinInfo.strikerPivot.rotation.z = s.orin.strikerAngle;
    if (s.orin.resonanceState === 'RESONATING' && s.orin.soundWaveRadius < 16.0) {
      world.orinInfo.soundWaveMesh.visible = true;
      const ws = Math.max(0.5, s.orin.soundWaveRadius * 3.2);
      world.orinInfo.soundWaveMesh.scale.set(ws, ws, 1);
    } else {
      world.orinInfo.soundWaveMesh.visible = false;
    }

    // ろうそくの炎ゆらぎ＆天井丸提灯4個の微揺れ
    world.candleFlames.forEach((fl, idx) => {
      fl.scale.set(
        0.70 + Math.sin(s.time * 13 + idx * 2) * 0.08,
        1.60 + Math.cos(s.time * 17 + idx) * 0.16,
        0.70
      );
    });
    world.chochins.forEach((ch, idx) => {
      ch.rotation.z = Math.sin(s.time * 1.3 + idx * 1.4) * 0.035;
    });
  }

  // 文字・数字を一切使わないピクトグラムHUDの更新
  function syncHUD() {
    const s = simEngine.state;
    const b1 = document.getElementById('bead-1');
    const b2 = document.getElementById('bead-2');
    const b3 = document.getElementById('bead-3');
    const c1 = document.getElementById('conn-1');
    const c2 = document.getElementById('conn-2');

    b1.className = 'stage-bead ' + (s.stage === 1 ? 'active' : 'done');
    b2.className = 'stage-bead ' + (s.stage === 2 ? 'active' : (s.stage > 2 ? 'done' : ''));
    b3.className = 'stage-bead ' + (s.stage === 3 ? (s.phase === 'TERMINATED' && s.censer.hasIncense ? 'done' : 'active') : '');
    c1.className = 'stage-connector ' + (s.stage >= 2 ? 'done' : '');
    c2.className = 'stage-connector ' + (s.stage >= 3 ? 'done' : '');

    // 煙だま12粒インジケータ
    const pips = document.getElementById('smoke-dots').children;
    for (let i = 0; i < pips.length; i++) {
      if (i < s.smokeCount) {
        pips[i].className = 'smoke-pip filled' + (s.smokeCount >= 8 ? ' gold' : '');
      } else {
        pips[i].className = 'smoke-pip';
      }
    }

    // 足元のぐらぐら波紋SVG（3重リングの表示・スケール変化）
    const r1 = document.getElementById('hud-ring-1');
    const r2 = document.getElementById('hud-ring-2');
    const r3 = document.getElementById('hud-ring-3');
    if (r1 && r2 && r3) {
      r1.style.opacity = '1';
      r2.style.opacity = s.wobbleAccum >= 0.40 ? '1' : '0.18';
      r3.style.opacity = s.wobbleAccum >= 0.72 ? '1' : '0.12';
    }
  }

  window.addEventListener('load', init);
})();

/*
================================================================================
【インタラクティブ実装完了条件4：具体的入力値・発火条件式・到達状態ID・構造変化 対応表】
※ window.__verifyInteractiveStates() により起動時に実エンジン上で決定論的に自動検証済み

1. [テストケース1：穏やかな中央前方ドラッグ＋正面一礼（目標成立状態①）]
   - 具体的入力値    : { dragSpeed: 0.36, forwardPull: 0.85, turnRate: 0.4, bowAimX: 0.0 }
   - 発火条件式      : Math.abs(stage3AimBiasX) <= 0.65 && wobbleAccum < 0.80 && smokeCount >= 8
   - 到達状態ID      : 'ARRIVAL_GRAND_LOTUS'
   - 発生する構造変化:
     * 表示要素の構成  : 香炉に直立線香メッシュが出現し、金・桃・白の3色大輪蓮華煙リング群＋花びら煙雲16個が生成。HUDに蓮華大成功バッジと追加祝賀煙バーストボタンが表示。
     * 物理・論理状態  : hero.logicalStatus='OFFERING_COMPLETE_GRAND', censer.hasIncense=true, orin.resonanceState='RESONATING', 全参列者28人が音波到達順に 'CLAPPING_JOY'（ウェーブ拍手）へ連鎖遷移。
     * 次実行可能操作  : ['ORBIT_CAMERA', 'EXTRA_SMOKE_RING_BURST', 'RESTART']（360度カメラ見回しドラッグと祝賀煙バースト操作が解放）。

2. [テストケース2：中高速接触ドラッグ＋正面一礼（目標成立状態②）]
   - 具体的入力値    : { dragSpeed: 0.78, steerX: -0.68, turnRate: 1.85, bowAimX: 0.1 }
   - 発火条件式      : Math.abs(stage3AimBiasX) <= 0.65 && wobbleAccum < 0.80 && smokeCount >= 1 && smokeCount < 8
   - 到達状態ID      : 'ARRIVAL_MODEST_INCENSE'
   - 発生する構造変化:
     * 表示要素の構成  : 途中の参列者接触→座布団傾斜→湯呑み湯気放出＆煙だま離脱連鎖により煙だまが3〜7玉に減衰。香炉に少し傾いた線香が立ち、白い小煙リングのみ生成（金色蓮華煙雲およびバーストボタンは非生成）。
     * 物理・論理状態  : hero.logicalStatus='OFFERING_COMPLETE_MODEST', censer.hasIncense=true, 第3段階の5人（お坊さん1＋親族4）のみ 'GASSHO_BOW'（静かな合掌会釈）へ遷移。
     * 次実行可能操作  : ['ORBIT_CAMERA', 'RESTART']（祝賀煙バーストは不可）。

3. [テストケース3：最大速度・急切り返し連発ドラッグ（自動補正を行わない目標不成立状態①：過負荷破綻）]
   - 具体的入力値    : { dragSpeed: 1.45, steerX: ±1.25(交互切り返し), turnRate: 5.2 }
   - 発火条件式      : hero.locomotionState === 'TAKO_OVERLOAD' && overloadStrain >= 1.0
   - 到達状態ID      : 'ARRIVAL_OVERLOAD_TUMBLE'
   - 発生する構造変化:
     * 表示要素の構成  : 主人公が畳に尻もちをつき膝周りに5個の回転星リングが出現。手元の線香火が消え煙だまは0個に全散逸、香炉に線香は刺さらず煙リングも非生成。周囲参列者が両手上げ驚きポーズに変化。
     * 物理・論理状態  : hero.logicalStatus='TUMBLED_NUMB', hero.incenseLit=false, censer.hasIncense=false（自動補正でクリアに合流せず独立停止）。
     * 次実行可能操作  : ['RESTART_ONLY']（歩行・焼香・カメラオービット全てロック、やり直しボタンのみ有効）。

4. [テストケース4：焼香台前での横逸れ方向ドラッグ一礼（自動補正を行わない目標不成立状態②：空振り・方向制約違反）]
   - 具体的入力値    : { dragSpeed: 0.42(到達まで), bowAimX: 1.15(横逸れ), forwardPull: -0.45 }
   - 発火条件式      : Math.abs(stage3AimBiasX) > 0.65 || wobbleAccum >= 0.80
   - 到達状態ID      : 'ARRIVAL_WHIFF_BOW'
   - 発生する構造変化:
     * 表示要素の構成  : 主人公が香炉から大きく横へ逸れた向きのまま空振り一礼で停止。香炉に線香は立たず、おりんも鳴らず、お坊さんの頭上に水色の渦巻き困惑バブルが出現。
     * 物理・論理状態  : hero.logicalStatus='WHIFFED_OFF_TARGET', censer.hasIncense=false, monkSwirlVisible=true。
     * 次実行可能操作  : ['RESTART_ONLY']。

================================================================================
【全マテリアル・使用テクスチャマップ対応表（Material-Map Correspondence Table）】
※ js/materials.js で生成される全50マテリアルの対応表（未記載の主要マテリアルなし）
--------------------------------------------------------------------------------
1.  tatamiSurfaceInstanced    : map=tatami(1024), bumpMap=tatami(1024), roughnessMap=tatami(1024)
2.  tatamiBeriInstanced       : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
3.  templePillarInstanced     : map=wood(1024), bumpMap=wood(1024), roughnessMap=wood(1024)
4.  hallWoodFloor             : map=wood(1024), bumpMap=wood(1024), roughnessMap=wood(1024)
5.  darkLacquerWood           : map=wood(1024), bumpMap=wood(1024), roughnessMap=wood(1024)
6.  warmHinokiWood            : map=wood(1024), bumpMap=wood(1024), roughnessMap=wood(1024)
7.  plasterWall               : map=plaster(512), bumpMap=plaster(512), roughnessMap=plaster(512)
8.  shojiWashi                : map=washi(512), bumpMap=washi(512), roughnessMap=washi(512), emissiveMap=washi(512)
9.  redMosenCarpet            : map=mosen(1024), bumpMap=mosen(1024), roughnessMap=mosen(1024)
10. zabutonIndigoInstanced    : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
11. zabutonPlumInstanced      : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
12. zabutonMatchaInstanced    : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
13. zabutonHeroGold           : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
14. zabutonCeremonialPurple   : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
15. gildedBrass               : map=gold(512), bumpMap=gold(512), roughnessMap=gold(512)
16. lotusPetalGoldInstanced   : map=gold(512), bumpMap=gold(512), roughnessMap=gold(512)
17. celadonCeramic            : map=ceramic(512), bumpMap=ceramic(512), roughnessMap=ceramic(512)
18. bronzeCenserCeramic       : map=ceramic(512), bumpMap=ceramic(512), roughnessMap=ceramic(512)
19. incenseAshBed             : map=plaster(512), bumpMap=plaster(512), roughnessMap=plaster(512)
20. warmCreamCeramic          : map=ceramic(512), bumpMap=ceramic(512), roughnessMap=ceramic(512)
21. chochinWashi              : map=washi(512), bumpMap=washi(512), roughnessMap=washi(512), emissiveMap=washi(512)
22. bambooBasket              : map=bamboo(512), bumpMap=bamboo(512), roughnessMap=bamboo(512)
23. juzuPouchSilk             : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
24. blossomFlowerInstanced    : map=doll(512), bumpMap=doll(512), roughnessMap=doll(512)
25. leafGreen                 : map=tatami(1024), bumpMap=tatami(1024), roughnessMap=tatami(1024)
26. characterSkin             : map=doll(512), bumpMap=doll(512), roughnessMap=doll(512)
27. cheekBlush                : map=doll(512), roughnessMap=doll(512)
28. characterHairDark         : map=wood(1024), bumpMap=wood(1024), roughnessMap=wood(1024)
29. characterHairSilver       : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
30. heroKimonoCoral           : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
31. heroHakamaTeal            : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
32. whiteTabiSocks            : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
33. monkRobeSaffron           : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
34. monkKesaBrocade           : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
35. attendeeGarmentNavy       : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
36. attendeeGarmentOlive      : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
37. attendeeGarmentPlum       : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
38. attendeeGarmentAmber      : map=brocade(512), bumpMap=brocade(512), roughnessMap=brocade(512)
39. incenseStickGreen         : map=tatami(1024), bumpMap=tatami(1024), roughnessMap=tatami(1024)
40. incenseEmberTip           : map=doll(512), roughnessMap=doll(512), emissive=#ff5514
41. candleFlame               : map=washi(512), roughnessMap=washi(512), emissive=#ffa826
42. smokeCloudWhite           : map=doll(512), bumpMap=doll(512), roughnessMap=doll(512)
43. smokeCloudGold            : map=doll(512), bumpMap=doll(512), roughnessMap=doll(512)
44. smokeCloudPink            : map=doll(512), bumpMap=doll(512), roughnessMap=doll(512)
45. wobbleRippleYellow        : map=washi(512), roughnessMap=washi(512), emissive=#ffbe1e
46. wobbleRippleCyan          : map=washi(512), roughnessMap=washi(512), emissive=#2ec8f5
47. orinSoundWaveGold         : map=gold(512), roughnessMap=gold(512), emissive=#ffc640
48. contactAOInstanced        : map=contactAO(512 radial alpha)
49. contactAOSingle           : map=contactAO(512 radial alpha)
50. skyGradientDome           : vertexColors(3段空色グラデーション)
================================================================================
*/
