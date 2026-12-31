(function (global) {
  'use strict';

  /**
   * メインアプリケーションループ・ポインタ操作（タップ＆ドラッグのみ）・
   * 主役を引き立てる低視点ダイナミック透視投影カメラ・
   * 3Dパーティクル演出（飛翔単位オブジェ・砂煙・風切り煙・金砂煙・紙吹雪・ほこり花火・日差しの浮遊塵60個）
   */
  function initApp() {
    var canvas = document.getElementById('game-canvas');
    if (!canvas || typeof THREE === 'undefined') return;

    var renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    var scene = new THREE.Scene();
    // 近〜中距離(0..65m)のコントラストを一切落とさず、遠方の白抜けを防いで深い木陰色へ馴染ませるリニアフォグ
    scene.fog = new THREE.Fog(0x734f35, 65, 295);

    var camera = new THREE.PerspectiveCamera(
      45,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.15,
      420
    );

    // シミュレーション・テクスチャ・マテリアル・音響の初期化
    var sim = global.SuresureSimulation.createGameSimulation();
    var maxAniso = (renderer.capabilities && renderer.capabilities.getMaxAnisotropy)
      ? renderer.capabilities.getMaxAnisotropy()
      : 8;
    var textures = global.SuresureTextures.createAllProceduralTextures(maxAniso);
    var matLib = global.SuresureMaterials.createMaterialLibrary(textures);
    var mats = matLib.mats;
    var sound = global.SuresureAudio.createSoundEngine();

    global.SuresureWorld.setupProceduralIBL(renderer, scene, mats);
    var world = global.SuresureWorld.buildSchoolWorld(scene, mats, sim.state, global.SuresureActors);

    // 主役学生1人 + 先生8人 + 突き当たりくす玉3個＆5枚重ね体操マット
    var studentActor = global.SuresureActors.createStudentActor(mats);
    scene.add(studentActor.root);

    var teacherActors = [];
    for (var ti = 0; ti < sim.state.teachers.length; ti++) {
      var tAct = global.SuresureActors.createTeacherActor(mats, ti);
      scene.add(tAct.root);
      teacherActors.push(tAct);
    }

    var finaleProps = global.SuresureActors.createFinaleStageProps(mats, sim.state.endStageZ);
    scene.add(finaleProps.group);

    // --- 文字・記号を使わない立体ガイド（足元波紋リング + 初回ドラッグ実演のしずく光玉 + 軌道玉14個） ---
    var readyRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.032, 12, 36).rotateX(Math.PI * 0.5),
      mats.aimDropletGlow
    );
    readyRing.position.y = 0.03;
    scene.add(readyRing);

    var orbGeo = global.SuresureActors.createCapsuleLatheGeometry(0.11, 0.085, 0.05, 16);
    var fingerHintOrb = new THREE.Mesh(orbGeo, mats.aimDropletGlow);
    scene.add(fingerHintOrb);
    var hasDraggedOnce = false;

    var AIM_DROPLET_COUNT = 14;
    var aimDroplets = [];
    var dropletGeo = global.SuresureActors.createCapsuleLatheGeometry(0.072, 0.058, 0.032, 14);
    for (var di = 0; di < AIM_DROPLET_COUNT; di++) {
      var drop = new THREE.Mesh(dropletGeo, mats.aimDropletGlow);
      drop.visible = false;
      scene.add(drop);
      aimDroplets.push(drop);
    }

    // --- 獲得した単位オブジェが門から背中のランドセルへ飛んでいく立体演出プール ---
    var FLYING_CAP_POOL_SIZE = 8;
    var flyingCaps = [];
    for (var fc = 0; fc < FLYING_CAP_POOL_SIZE; fc++) {
      var fMesh = global.SuresureActors.createGoldenMortarboardMesh(mats, 0.92);
      fMesh.visible = false;
      scene.add(fMesh);
      flyingCaps.push({
        mesh: fMesh,
        active: false,
        t: 0,
        speed: 1.5,
        startPos: new THREE.Vector3(),
        peakHeight: 2.2
      });
    }

    function spawnFlyingCredits(count, fromZ) {
      var spawned = 0;
      for (var i = 0; i < flyingCaps.length && spawned < count; i++) {
        var item = flyingCaps[i];
        if (!item.active) {
          item.active = true;
          item.t = -spawned * 0.11;
          item.speed = 1.65;
          item.startPos.set((spawned - (count - 1) * 0.5) * 0.35, 0.78, fromZ);
          item.peakHeight = 1.8 + (spawned % 3) * 0.35;
          item.mesh.visible = false;
          spawned++;
        }
      }
    }

    // --- InstancedMesh パーティクル1: 土煙・白い風切り煙・金色の砂煙・ほこり花火 (220個、有機凹凸パフ形状) ---
    var DUST_MAX = 220;
    var dustGeo = new THREE.SphereGeometry(0.16, 14, 12);
    (function sculptDustPuff(g) {
      var pos = g.attributes.position;
      for (var vi = 0; vi < pos.count; vi++) {
        var vx = pos.getX(vi);
        var vy = pos.getY(vi);
        var vz = pos.getZ(vi);
        var w = 1.0 + 0.18 * Math.sin(vx * 22.0 + 0.7) * Math.cos(vz * 19.0 - 0.5);
        pos.setXYZ(vi, vx * w, vy * w * 0.88, vz * w);
      }
      g.computeVertexNormals();
    })(dustGeo);

    var dustInst = new THREE.InstancedMesh(dustGeo, mats.dustSmokeInstanced, DUST_MAX);
    var pDummy = new THREE.Object3D();
    var pColor = new THREE.Color();
    var dustPool = [];

    for (var dp = 0; dp < DUST_MAX; dp++) {
      pDummy.position.set(0, -50, 0);
      pDummy.scale.set(0.001, 0.001, 0.001);
      pDummy.updateMatrix();
      dustInst.setMatrixAt(dp, pDummy.matrix);
      dustInst.setColorAt(dp, pColor.setHex(0xd8b98c));
      dustPool.push({
        active: false,
        x: 0, y: -50, z: 0,
        vx: 0, vy: 0, vz: 0,
        life: 0, maxLife: 1,
        baseScale: 1,
        colorHex: 0xd8b98c
      });
    }
    dustInst.instanceMatrix.needsUpdate = true;
    if (dustInst.instanceColor) dustInst.instanceColor.needsUpdate = true;
    scene.add(dustInst);

    var dustCursor = 0;
    function emitDustPuff(x, y, z, vx, vy, vz, baseScale, maxLife, colorHex) {
      var slot = dustPool[dustCursor];
      dustCursor = (dustCursor + 1) % DUST_MAX;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.vx = vx;
      slot.vy = vy;
      slot.vz = vz;
      slot.life = 0;
      slot.maxLife = maxLife || 0.65;
      slot.baseScale = baseScale || 1.0;
      slot.colorHex = colorHex || 0xd4b183;
    }

    // --- InstancedMesh パーティクル2: くす玉の立体紙吹雪 (140枚) ---
    var CONFETTI_MAX = 140;
    var confGeo = global.SuresureActors.createRoundedPanelGeometry(0.11, 0.07, 0.012, 0.015, 0.003);
    var confInst = new THREE.InstancedMesh(confGeo, mats.confettiInstanced, CONFETTI_MAX);
    var confPalette = [0xffcf48, 0xe44438, 0x4db6e8, 0x6fd058, 0xf794c0, 0xfff5e4];
    var confPool = [];

    for (var cp = 0; cp < CONFETTI_MAX; cp++) {
      pDummy.position.set(0, -50, 0);
      pDummy.scale.set(0.001, 0.001, 0.001);
      pDummy.updateMatrix();
      confInst.setMatrixAt(cp, pDummy.matrix);
      confInst.setColorAt(cp, pColor.setHex(confPalette[cp % confPalette.length]));
      confPool.push({
        active: false,
        x: 0, y: -50, z: 0,
        vx: 0, vy: 0, vz: 0,
        rx: 0, ry: 0, rz: 0,
        spin: 3.0
      });
    }
    confInst.instanceMatrix.needsUpdate = true;
    if (confInst.instanceColor) confInst.instanceColor.needsUpdate = true;
    scene.add(confInst);

    // --- InstancedMesh パーティクル3: 窓辺の日差し光条に舞う微細な浮遊塵 (60個、半径0.016m相当の発光粒子) ---
    var MOTE_COUNT = 60;
    var moteGeo = new THREE.PlaneGeometry(0.036, 0.036);
    var moteInst = new THREE.InstancedMesh(moteGeo, mats.sunbeamMoteInstanced, MOTE_COUNT);
    var motePool = [];
    for (var mi = 0; mi < MOTE_COUNT; mi++) {
      var mSeed1 = ((mi * 73 + 19) % 100) / 100.0;
      var mSeed2 = ((mi * 41 + 7) % 100) / 100.0;
      var mSeed3 = ((mi * 59 + 31) % 100) / 100.0;
      motePool.push({
        x: -2.05 + mSeed1 * 2.85,        // x ∈ [-2.05, +0.80] 窓際日差し領域
        y: 0.42 + mSeed2 * 2.65,         // y ∈ [0.42, 3.07]
        z: 2.5 - mSeed3 * 28.0,          // 主役周囲〜前方28m
        phase: mi * 1.17,
        speedY: 0.04 + (mi % 5) * 0.015,
        scale: 0.72 + (mi % 4) * 0.22
      });
    }
    scene.add(moteInst);

    function updateSunbeamMotes(dt, animPhase) {
      var sz = sim.state.student.z;
      for (var i = 0; i < MOTE_COUNT; i++) {
        var m = motePool[i];
        m.y += Math.sin(animPhase * 0.9 + m.phase) * m.speedY * dt;
        var driftX = m.x + Math.cos(animPhase * 0.65 + m.phase) * 0.12;
        if (m.y > 3.12) m.y = 0.42;
        if (m.y < 0.40) m.y = 3.08;

        // 主役の前進・リセットに追従して前方28m帯に循環配置
        if (m.z > sz + 3.2) {
          m.z = sz - 24.8 + ((i * 19) % 10) * 0.25;
        } else if (m.z < sz - 26.5) {
          m.z = sz + 2.2 - ((i * 23) % 10) * 0.25;
        }

        var twinkle = m.scale * (0.75 + 0.35 * Math.sin(animPhase * 2.6 + m.phase));
        pDummy.position.set(driftX, m.y, m.z);
        pDummy.quaternion.copy(camera.quaternion);
        pDummy.scale.setScalar(twinkle);
        pDummy.updateMatrix();
        moteInst.setMatrixAt(i, pDummy.matrix);
      }
      moteInst.instanceMatrix.needsUpdate = true;
    }

    function burstKusudamaConfetti(openedCount, endZ) {
      var centers = (openedCount === 3) ? [-1.45, 0, 1.45] : [0];
      for (var i = 0; i < CONFETTI_MAX; i++) {
        var cSlot = confPool[i];
        if (openedCount === 1 && i >= 65) {
          cSlot.active = false;
          continue;
        }
        var cx = centers[i % centers.length];
        cSlot.active = true;
        cSlot.x = cx + (Math.random() - 0.5) * 0.5;
        cSlot.y = 3.05 + (Math.random() - 0.5) * 0.35;
        cSlot.z = endZ - 0.4 + (Math.random() - 0.5) * 0.5;
        cSlot.vx = (Math.random() - 0.5) * 2.8;
        cSlot.vy = 0.8 + Math.random() * 2.2;
        cSlot.vz = (Math.random() - 0.5) * 2.4;
        cSlot.rx = Math.random() * 6.28;
        cSlot.ry = Math.random() * 6.28;
        cSlot.rz = Math.random() * 6.28;
        cSlot.spin = 3.5 + Math.random() * 5.0;
      }
    }

    var fireworksFiredMask = [false, false, false];
    var patsFiredMask = [false, false];

    function emitDustFirework(centerX, centerY, centerZ) {
      sound.playFireworkBurst();
      for (var i = 0; i < 28; i++) {
        var theta = (i / 28.0) * Math.PI * 2.0 + Math.random() * 0.2;
        var phi = (Math.random() - 0.35) * Math.PI * 0.8;
        var spd = 2.6 + Math.random() * 2.4;
        var col = (i % 2 === 0) ? 0xffcf48 : 0xb5834e;
        emitDustPuff(
          centerX,
          centerY,
          centerZ,
          Math.cos(theta) * Math.cos(phi) * spd,
          Math.sin(phi) * spd + 1.4,
          Math.sin(theta) * Math.cos(phi) * spd,
          1.35,
          0.95,
          col
        );
      }
    }

    // --- シミュレーションイベント処理（音と3Dパーティクルへの伝播） ---
    function consumeSimulationEvents() {
      var evs = sim.state.events;
      while (evs.length > 0) {
        var ev = evs.shift();
        var p = ev.payload;

        if (ev.type === 'RESET') {
          fireworksFiredMask = [false, false, false];
          patsFiredMask = [false, false];
          for (var c = 0; c < confPool.length; c++) confPool[c].active = false;
        } else if (ev.type === 'SLIDE_LAUNCH') {
          hasDraggedOnce = true;
          sound.playSlideLaunch(p.power);
          var burstScale = 0.85 + sim.state.student.dustStage * 0.16;
          for (var k = 0; k < 7; k++) {
            emitDustPuff(
              sim.state.student.x + (Math.random() - 0.5) * 0.4,
              0.15,
              sim.state.student.z + 0.3,
              (Math.random() - 0.5) * 1.4,
              0.5 + Math.random() * 0.9,
              1.2 + Math.random() * 1.5,
              burstScale,
              0.55,
              0xd9be96
            );
          }
        } else if (ev.type === 'BRAKE_TAP') {
          sound.playBrakeSqueak();
          for (var bk = 0; bk < 8; bk++) {
            var side = (bk % 2 === 0) ? -0.45 : 0.45;
            emitDustPuff(
              p.x + side,
              0.12,
              p.z - 0.1,
              side * 2.2,
              0.4 + Math.random() * 0.7,
              -0.5,
              0.95,
              0.45,
              0xf5efe6
            );
          }
        } else if (ev.type === 'WAX_BOOST') {
          sound.playWaxBoost();
          for (var wx = 0; wx < 8; wx++) {
            emitDustPuff(
              sim.state.student.x + (Math.random() - 0.5) * 0.6,
              0.16,
              p.z,
              (Math.random() - 0.5) * 1.8,
              0.9 + Math.random() * 1.0,
              0.8,
              0.8,
              0.5,
              0xffe48f
            );
          }
        } else if (ev.type === 'WALL_BOUNCE' || ev.type === 'DOOR_FRAME_BUMP') {
          sound.playWallBounce();
          cameraShake = 0.20;
        } else if (ev.type === 'TEACHER_STARTLED') {
          sound.playTeacherStartled();
        } else if (ev.type === 'GATE_OUTCOME') {
          if (p.outcome === 'OUTCOME_TWO_GATE_CHAIN') {
            sound.playTwoGateChain();
            var g1Z = sim.state.gates[p.firstGateIndex].z;
            var g2Z = sim.state.gates[p.secondGateIndex].z;
            spawnFlyingCredits(2, g1Z);
            spawnFlyingCredits(3, g2Z);
            cameraShake = 0.18;
          } else if (p.outcome === 'OUTCOME_SURESURE') {
            sound.playSuresureSuccess(p.streak);
            spawnFlyingCredits(p.creditsGained, sim.state.gates[p.gateIndex].z);
          } else if (p.outcome === 'OUTCOME_NORMAL_PASS') {
            sound.playNormalPass();
            spawnFlyingCredits(1, sim.state.gates[p.gateIndex].z);
          } else if (p.outcome === 'OUTCOME_OVERRUN') {
            sound.playOverrunDoorSlam();
            cameraShake = 0.24;
          }
        } else if (ev.type === 'CORRIDOR_ENDING') {
          sound.playEndingFanfare(p.endingType);
          if (p.ending.kusudamaOpenedCount > 0) {
            burstKusudamaConfetti(p.ending.kusudamaOpenedCount, sim.state.endStageZ);
          }
          if (p.endingType === 'ENDING_MAT_CRASH') {
            cameraShake = 0.28;
            for (var mc = 0; mc < 14; mc++) {
              emitDustPuff(
                (Math.random() - 0.5) * 1.3,
                0.7 + Math.random() * 0.6,
                sim.state.endStageZ - 1.3,
                (Math.random() - 0.5) * 2.5,
                1.0 + Math.random() * 1.6,
                (Math.random() - 0.5) * 2.0,
                1.3,
                0.8,
                0xe3cfb2
              );
            }
          }
        }
      }
    }

    // --- タップ＆ドラッグのみの直感ポインタ操作 (一切変更なし) ---
    var pointerState = {
      down: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      currX: 0,
      currY: 0,
      movedDist: 0
    };

    canvas.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      sound.unlock();

      if (sim.state.phase === 'SLIDING') {
        sim.handleTap();
        return;
      }

      if (sim.state.phase === 'ENDING') {
        if (sim.state.ending.readyForReplayTap) {
          sim.handleTap();
        }
        return;
      }

      if (sim.state.phase === 'READY' || sim.state.phase === 'AIMING') {
        pointerState.down = true;
        pointerState.pointerId = e.pointerId;
        pointerState.startX = e.clientX;
        pointerState.startY = e.clientY;
        pointerState.currX = e.clientX;
        pointerState.currY = e.clientY;
        pointerState.movedDist = 0;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch (_) {}
      }
    }, { passive: false });

    canvas.addEventListener('pointermove', function (e) {
      if (!pointerState.down || e.pointerId !== pointerState.pointerId) return;
      e.preventDefault();
      pointerState.currX = e.clientX;
      pointerState.currY = e.clientY;
      var dx = pointerState.currX - pointerState.startX;
      var dy = pointerState.currY - pointerState.startY;
      pointerState.movedDist = Math.sqrt(dx * dx + dy * dy);
      sim.updateAim(dx, dy);
    }, { passive: false });

    function finishPointer(e) {
      if (!pointerState.down || (e && e.pointerId !== pointerState.pointerId)) return;
      var dx = pointerState.currX - pointerState.startX;
      var dy = pointerState.currY - pointerState.startY;
      pointerState.down = false;
      pointerState.pointerId = null;
      sim.launchFromDrag(dx, dy);
    }

    canvas.addEventListener('pointerup', finishPointer, { passive: false });
    canvas.addEventListener('pointercancel', finishPointer, { passive: false });

    // --- ドラッグ狙い中の3D軌道ガイド玉更新 ---
    function updateAimTrajectoryVisuals(animPhase) {
      var st = sim.state;
      var showReady = (st.phase === 'READY') || (st.phase === 'ENDING' && st.ending.readyForReplayTap);
      readyRing.visible = showReady;
      if (showReady) {
        var rPulse = 1.0 + Math.sin(animPhase * 4.5) * 0.14;
        readyRing.position.set(st.student.x, 0.03, st.student.z);
        readyRing.scale.set(rPulse, 1.0, rPulse);
      }

      if (!hasDraggedOnce && st.phase === 'READY') {
        fingerHintOrb.visible = true;
        var cyc = (animPhase * 0.75) % 1.0;
        fingerHintOrb.position.set(
          st.student.x,
          0.22 + Math.sin(cyc * Math.PI) * 0.12,
          st.student.z + 0.42 + cyc * 1.45
        );
        var orbScale = Math.sin(cyc * Math.PI) * 1.05;
        fingerHintOrb.scale.setScalar(Math.max(0.01, orbScale));
      } else {
        fingerHintOrb.visible = false;
      }

      if (st.phase !== 'AIMING' || !st.aim.active) {
        for (var h = 0; h < AIM_DROPLET_COUNT; h++) {
          aimDroplets[h].visible = false;
        }
        return;
      }

      var power = st.aim.power;
      var ang = st.aim.angleRad;
      var gate = st.gates[st.activeGateIndex];
      var refSeg = gate ? gate.segDist : 12.0;
      var previewDist = Math.max((refSeg / 3.0) + 0.55, 4.45 + Math.pow(power, 1.50) * 20.25);

      var dirX = Math.sin(ang) * 0.92;
      var dirZ = -Math.max(0.84, Math.cos(ang));
      var maxWallX = sim.CONSTANTS.CORRIDOR_HALF_W - sim.CONSTANTS.STUDENT_RADIUS;

      if (power > 0.72) {
        mats.aimDropletGlow.emissive.setHex(0xff5e14);
      } else {
        mats.aimDropletGlow.emissive.setHex(0xff9d1c);
      }

      var px = st.student.x;
      var pz = st.student.z;
      var stepLen = previewDist / (AIM_DROPLET_COUNT + 1);
      var vxDir = dirX;

      for (var i = 0; i < AIM_DROPLET_COUNT; i++) {
        px += vxDir * stepLen;
        pz += dirZ * stepLen;
        if (px > maxWallX) {
          px = maxWallX - (px - maxWallX);
          vxDir = -Math.abs(vxDir);
        } else if (px < -maxWallX) {
          px = -maxWallX + (-maxWallX - px);
          vxDir = Math.abs(vxDir);
        }
        var dMesh = aimDroplets[i];
        dMesh.visible = true;
        var wave = 0.08 + Math.sin(animPhase * 8.0 - i * 0.55) * 0.025;
        dMesh.position.set(px, 0.14 + wave, pz);
        var sc = (1.15 - (i / AIM_DROPLET_COUNT) * 0.58) * (0.82 + power * 0.35);
        dMesh.scale.setScalar(sc);
      }
    }

    // --- 主役の後ろ姿を引き立て校庭と廊下の奥行きを両立するダイナミック透視投影カメラ ---
    var camPos = new THREE.Vector3(0, 1.64, 3.85);
    var camLook = new THREE.Vector3(0, 0.88, -9.5);
    var cameraShake = 0;

    function updateDynamicCamera(dt, animPhase) {
      var st = sim.state;
      var s = st.student;
      var targetPos = new THREE.Vector3();
      var targetLook = new THREE.Vector3();
      var desiredFov = 45;

      if (st.phase === 'ENDING') {
        var orbitAngle = Math.sin(animPhase * 0.45) * 0.30;
        var distBack = (st.ending.type === 'ENDING_TRIUMPH') ? 6.2 : 5.3;
        targetPos.set(
          Math.sin(orbitAngle) * 2.15,
          2.08,
          st.endStageZ + Math.cos(orbitAngle) * distBack
        );
        targetLook.set(0, 1.24, st.endStageZ - 0.6);
        desiredFov = 49;
      } else if (st.phase === 'AIMING' && st.aim.active) {
        var p = st.aim.power;
        targetPos.set(
          s.x * 0.55 - Math.sin(st.aim.angleRad) * 1.05,
          1.56 - p * 0.24,
          s.z + 3.75 + p * 1.15
        );
        targetLook.set(
          s.x * 0.35 + Math.sin(st.aim.angleRad) * 2.3,
          0.84,
          s.z - 11.0 - p * 4.5
        );
        desiredFov = 45 + p * 5.0;
      } else if (st.phase === 'SLIDING') {
        var spd = Math.abs(s.vz);
        targetPos.set(
          s.x * 0.58,
          1.44 + Math.min(0.34, spd * 0.018),
          s.z + 3.45 + Math.min(1.35, spd * 0.07)
        );
        targetLook.set(
          s.x * 0.38,
          0.78,
          s.z - 10.5
        );
        desiredFov = 47 + Math.min(6.5, spd * 0.32);
      } else {
        targetPos.set(s.x * 0.52, 1.64, s.z + 3.85);
        targetLook.set(s.x * 0.25, 0.88, s.z - 9.5);
        desiredFov = 45;
      }

      var lerpRate = Math.min(1.0, dt * 8.5);
      camPos.lerp(targetPos, lerpRate);
      camLook.lerp(targetLook, lerpRate);

      if (Math.abs(camera.fov - desiredFov) > 0.05) {
        camera.fov += (desiredFov - camera.fov) * Math.min(1.0, dt * 6.0);
        camera.updateProjectionMatrix();
      }

      var shakeX = 0;
      var shakeY = 0;
      if (cameraShake > 0.002) {
        shakeX = (Math.random() - 0.5) * cameraShake;
        shakeY = (Math.random() - 0.5) * cameraShake;
        cameraShake *= Math.pow(0.04, dt);
      } else {
        cameraShake = 0;
      }

      camera.position.set(camPos.x + shakeX, camPos.y + shakeY, camPos.z);
      camera.lookAt(camLook);
      camera.rotation.z += (-s.vx * 0.012 - camera.rotation.z) * Math.min(1.0, dt * 8.0);
    }

    // --- パーティクル＆飛翔単位オブジェのフレーム更新 ---
    var emitAccum = 0;
    function updateParticlesAndEffects(dt, animPhase) {
      var st = sim.state;
      var s = st.student;

      emitAccum += dt;
      if (st.phase === 'SLIDING' && emitAccum > 0.026) {
        emitAccum = 0;
        var stageScale = 0.65 + s.dustStage * 0.19;
        var trailColor = 0xd7b68a;
        if (s.auraState === 'GOLDEN_DUST_AURA') {
          trailColor = 0xffcf40;
          stageScale *= 1.18;
        } else if (s.auraState === 'WHITE_WIND_AURA') {
          trailColor = 0xf4f9ff;
        }
        emitDustPuff(
          s.x + (Math.random() - 0.5) * 0.36,
          0.14 + Math.random() * 0.10,
          s.z + 0.32,
          (Math.random() - 0.5) * 0.9,
          0.45 + Math.random() * 0.75,
          0.9 + Math.random() * 1.1,
          stageScale,
          0.55,
          trailColor
        );
      } else if ((st.phase === 'READY' || st.phase === 'AIMING') && s.auraState !== 'NONE' && emitAccum > 0.075) {
        emitAccum = 0;
        var isGold = (s.auraState === 'GOLDEN_DUST_AURA');
        var ang = animPhase * 5.0 + Math.random() * 3.14;
        emitDustPuff(
          s.x + Math.cos(ang) * 0.38,
          0.10,
          s.z + Math.sin(ang) * 0.38,
          Math.cos(ang) * 0.35,
          0.45 + Math.random() * 0.35,
          Math.sin(ang) * 0.35,
          isGold ? 0.92 : 0.72,
          0.52,
          isGold ? 0xffcf40 : 0xf2f8ff
        );
      }

      if (st.phase === 'ENDING') {
        var ep = st.ending.progressSteps;
        if (st.ending.type === 'ENDING_TRIUMPH' && st.ending.dustFireworksCount === 3) {
          for (var fw = 0; fw < 3; fw++) {
            var triggerStep = fw * 52.0 + 22.0;
            if (!fireworksFiredMask[fw] && ep >= triggerStep) {
              fireworksFiredMask[fw] = true;
              emitDustFirework((fw - 1) * 0.85, 3.1, st.endStageZ);
            }
          }
        } else if (st.ending.type === 'ENDING_WIN') {
          if (!patsFiredMask[0] && ep >= 14) {
            patsFiredMask[0] = true;
            sound.playDustPat();
            for (var p1 = 0; p1 < 6; p1++) {
              emitDustPuff((Math.random() - 0.5) * 0.5, 0.75, st.endStageZ + 0.2, (Math.random() - 0.5) * 1.4, 0.5, 0.6, 0.8, 0.5, 0xd8b98c);
            }
          }
          if (!patsFiredMask[1] && ep >= 42) {
            patsFiredMask[1] = true;
            sound.playDustPat();
            for (var p2 = 0; p2 < 6; p2++) {
              emitDustPuff((Math.random() - 0.5) * 0.5, 0.75, st.endStageZ + 0.2, (Math.random() - 0.5) * 1.4, 0.5, 0.6, 0.8, 0.5, 0xd8b98c);
            }
          }
        } else if (st.ending.type === 'ENDING_MAT_CRASH' && emitAccum > 0.14) {
          emitAccum = 0;
          emitDustPuff(
            (Math.random() - 0.5) * 0.7,
            0.95,
            st.endStageZ - 0.9,
            (Math.random() - 0.5) * 1.1,
            0.55,
            0.4,
            0.72,
            0.55,
            0xdac09a
          );
        }
      }

      for (var i = 0; i < DUST_MAX; i++) {
        var dpSlot = dustPool[i];
        if (!dpSlot.active) {
          pDummy.position.set(0, -50, 0);
          pDummy.scale.set(0.001, 0.001, 0.001);
          pDummy.updateMatrix();
          dustInst.setMatrixAt(i, pDummy.matrix);
          continue;
        }
        dpSlot.life += dt;
        if (dpSlot.life >= dpSlot.maxLife) {
          dpSlot.active = false;
          pDummy.position.set(0, -50, 0);
          pDummy.scale.set(0.001, 0.001, 0.001);
          pDummy.updateMatrix();
          dustInst.setMatrixAt(i, pDummy.matrix);
          continue;
        }
        var u = dpSlot.life / dpSlot.maxLife;
        dpSlot.x += dpSlot.vx * dt;
        dpSlot.y += dpSlot.vy * dt;
        dpSlot.z += dpSlot.vz * dt;
        dpSlot.vx *= 0.95;
        dpSlot.vz *= 0.95;

        var puffScale = dpSlot.baseScale * Math.sin(u * Math.PI) * 1.25;
        pDummy.position.set(dpSlot.x, dpSlot.y, dpSlot.z);
        pDummy.rotation.set(u * 2.0, i, u);
        pDummy.scale.setScalar(Math.max(0.01, puffScale));
        pDummy.updateMatrix();
        dustInst.setMatrixAt(i, pDummy.matrix);
        dustInst.setColorAt(i, pColor.setHex(dpSlot.colorHex));
      }
      dustInst.instanceMatrix.needsUpdate = true;
      if (dustInst.instanceColor) dustInst.instanceColor.needsUpdate = true;

      var anyConfetti = false;
      for (var ci = 0; ci < CONFETTI_MAX; ci++) {
        var cf = confPool[ci];
        if (!cf.active) continue;
        anyConfetti = true;
        cf.vy -= 3.2 * dt;
        cf.vx *= 0.98;
        cf.vz *= 0.98;
        cf.x += (cf.vx + Math.sin(animPhase * 4.0 + ci) * 0.45) * dt;
        cf.y += Math.max(-1.35, cf.vy) * dt;
        cf.z += cf.vz * dt;
        cf.rx += cf.spin * dt;
        cf.ry += cf.spin * 0.8 * dt;

        if (cf.y < 0.04) {
          cf.y = 3.25;
          cf.vy = -0.3;
        }
        pDummy.position.set(cf.x, cf.y, cf.z);
        pDummy.rotation.set(cf.rx, cf.ry, cf.rz);
        pDummy.scale.set(1, 1, 1);
        pDummy.updateMatrix();
        confInst.setMatrixAt(ci, pDummy.matrix);
      }
      if (anyConfetti) {
        confInst.instanceMatrix.needsUpdate = true;
      }

      // 日差しの浮遊塵更新
      updateSunbeamMotes(dt, animPhase);

      // 飛翔する単位オブジェ（門→背中のショーケース窓付きランドセルへ吸い込まれる！）
      var packWorldPos = new THREE.Vector3();
      studentActor.backpackGroup.getWorldPosition(packWorldPos);

      for (var fi = 0; fi < flyingCaps.length; fi++) {
        var fCap = flyingCaps[fi];
        if (!fCap.active) continue;
        fCap.t += dt * fCap.speed;
        if (fCap.t < 0) {
          fCap.mesh.visible = false;
          continue;
        }
        if (fCap.t >= 1.0) {
          fCap.active = false;
          fCap.mesh.visible = false;
          continue;
        }
        fCap.mesh.visible = true;
        var ft = fCap.t;
        fCap.mesh.position.x = fCap.startPos.x + (packWorldPos.x - fCap.startPos.x) * ft;
        fCap.mesh.position.z = fCap.startPos.z + (packWorldPos.z - fCap.startPos.z) * ft;
        fCap.mesh.position.y =
          fCap.startPos.y * (1 - ft) + packWorldPos.y * ft + Math.sin(ft * Math.PI) * fCap.peakHeight;
        fCap.mesh.rotation.y += dt * 11.0;
        var shrink = 1.0 - ft * 0.55;
        fCap.mesh.scale.setScalar(0.92 * shrink);
      }
    }

    function onResize() {
      var w = window.innerWidth;
      var h = Math.max(1, window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
    window.addEventListener('resize', onResize);

    var prevTimestamp = performance.now();
    var animPhase = 0;

    function animate(now) {
      requestAnimationFrame(animate);
      var dt = Math.min(0.05, Math.max(0.001, (now - prevTimestamp) * 0.001));
      prevTimestamp = now;
      animPhase += dt;

      sim.step(dt);
      consumeSimulationEvents();

      studentActor.syncVisualState(sim.state.student, sim.state.ending, animPhase);
      for (var t = 0; t < teacherActors.length; t++) {
        var tData = sim.state.teachers[t];
        var gData = sim.state.gates[tData.gateIndex];
        teacherActors[t].syncTeacher(tData, gData, sim.state.endStageZ, sim.state.ending, animPhase);
      }
      finaleProps.syncFinaleProps(sim.state.ending, animPhase);

      updateAimTrajectoryVisuals(animPhase);
      updateDynamicCamera(dt, animPhase);
      world.syncWorld(sim.state, camera.position.z, animPhase);
      updateParticlesAndEffects(dt, animPhase);

      renderer.render(scene, camera);
    }

    // 初回描画を起動直後に確定実行
    studentActor.syncVisualState(sim.state.student, sim.state.ending, 0);
    for (var t0 = 0; t0 < teacherActors.length; t0++) {
      var td0 = sim.state.teachers[t0];
      teacherActors[t0].syncTeacher(td0, sim.state.gates[td0.gateIndex], sim.state.endStageZ, sim.state.ending, 0);
    }
    finaleProps.syncFinaleProps(sim.state.ending, 0);
    updateDynamicCamera(0.016, 0);
    world.syncWorld(sim.state, camera.position.z, 0);
    updateSunbeamMotes(0.016, 0);
    renderer.render(scene, camera);

    // 公開デバッグ＆検証フック
    global.__suresureApp = {
      sim: sim,
      scene: scene,
      camera: camera,
      renderer: renderer,
      materialRegistry: matLib.registry,
      verifyInteractiveStates: global.__verifyInteractiveStates
    };

    requestAnimationFrame(animate);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})(typeof window !== 'undefined' ? window : globalThis);

/*
================================================================================
【1. 全マテリアル・使用マップ対応表（全64マテリアル完全網羅）】
================================================================================
No. | マテリアル名 (material.name)   | 対象物・素材説明                                                               | 解像度      | 使用マップ
----|--------------------------------|--------------------------------------------------------------------------------|-------------|--------------------------------------------------
01  | corridorFloorWood              | 校舎廊下の桜・楢細幅フローリング床                                             | 1024×1024   | map, normalMap, roughnessMap, envMap
02  | waxedFloorStrip                | 滑りやすいワックス鏡面ツヤ床帯                                                 | 1024×1024   | map, normalMap, roughnessMap, envMap
03  | cedarBeamInstanced             | 廊下の構造柱・天井格梁・床見切り目地・戸袋柱枠の古材杉 [InstancedMesh専用]     | 512×512     | map, normalMap, roughnessMap, envMap
04  | wainscotWoodInstanced          | 廊下左右腰壁の縦羽目板・巾木・笠木窓台の檜木目 [InstancedMesh専用]             | 1024×1024   | map, normalMap, roughnessMap, envMap
05  | windowFrameInstanced           | 左壁木製連窓サッシ・方立・横中桟・鴨居桟の建具檜 [InstancedMesh専用]           | 512×512     | map, normalMap, roughnessMap, envMap
06  | cedarDoorWood                  | 単位の門（第1〜9門の2枚連動引き戸・敷居・ほうき柄）の建具檜                    | 512×512     | map, normalMap, roughnessMap, envMap
07  | cedarDoorClosedWood            | 第10門（大講堂大扉）および終端講堂妻壁木組みの濃色古材杉                       | 512×512     | map, normalMap, roughnessMap, envMap
08  | classroomWoodInstanced         | 右壁の教室出入口引き戸・掃除用具ロッカー・備品棚・掲示板木枠 [Instanced専用]   | 512×512     | map, normalMap, roughnessMap, envMap
09  | plasterWall                    | 校舎廊下の右上壁・左下がり壁の漆喰モルタル壁                                   | 1024×1024   | map, bumpMap, roughnessMap, envMap
10  | ceilingCofferDark              | 廊下折り上げ格天井の遮光暗部モルタル面                                         | 1024×1024   | map, bumpMap, roughnessMap, envMap
11  | classroomInteriorDark          | 右壁教室引き戸・欄間内窓および向かい校舎窓奥の暗室遮光面 [InstancedMesh専用]   | 1024×1024   | map, roughnessMap, envMap
12  | windowClearGlass               | 左壁木製連窓の透明クリアコート反射ガラス [InstancedMesh専用]                   | 512×512     | roughnessMap, envMap
13  | doorFrostedGlass               | 単位の門（連動引き戸・欄間・終端高窓）の縦モールすりガラス                     | 512×512     | map, normalMap, roughnessMap, envMap
14  | transomGlassInstanced          | 右壁教室引き戸窓・欄間内窓の縦モールすりガラス [InstancedMesh専用]             | 512×512     | map, normalMap, roughnessMap, envMap
15  | lampMilkGlassInstanced         | 右壁ブラケット照明・天井ペンダント校舎灯の乳白ガラス発光球 [Instanced専用]     | 512×512     | map, roughnessMap, envMap
16  | wallLampWashInstanced          | 右壁ブラケット照明周辺の暖色光だまり加算グロウ [InstancedMesh専用]             | 512×512     | map
17  | corkBoardInstanced             | 右壁掲示板の粒状コルク面 [InstancedMesh専用]                                   | 512×512     | map, bumpMap, roughnessMap, envMap
18  | posterPaperInstanced           | 掲示板にピン留めされた多色図画工作シート（無文字） [InstancedMesh専用]         | 512×512     | map, normalMap, roughnessMap, envMap
19  | brassHardwareInstanced         | 壁ブラケット照明アーム・天井灯金具・教室引手・掲示板丸ピンの真鍮 [Instanced]   | 512×512     | map, normalMap, roughnessMap, envMap
20  | studentNavyUniform             | 主役学生の濃紺ウールサージ学ラン・ズボン                                       | 512×512     | map, normalMap, roughnessMap, envMap
21  | randoseruCrimsonLeather        | 主役の本革クラリーノ深紅ランドセル本体・かぶせ枠・S字肩ベルト                  | 512×512     | map, normalMap, roughnessMap, envMap
22  | randoseruCreamPad              | ランドセル背当てクリームクッション革パッド                                     | 512×512     | map, normalMap, roughnessMap, envMap
23  | randoseruLiningDark            | ランドセル内部収納室の濃茶キルティング内張り                                   | 512×512     | map, normalMap, roughnessMap, envMap
24  | chromeHardware                 | ランドセル錠前プレート・丸鋲・Dカン・肩ベルトバックル銀金具                    | 512×512     | map, normalMap, roughnessMap, envMap
25  | transparentBackpackShell       | ランドセル背面ショーケース透明クリアコートドーム窓                             | 512×512     | roughnessMap, envMap
26  | whiteShirtFabric               | 学生詰め襟カラー・上履き甲キャンバス・先生シャツ・くす玉白殻                   | 512×512     | map, normalMap, roughnessMap, envMap
27  | uwabakiRubberRed               | 学生上履きの赤つま先加硫ゴムバンパー                                           | 512×512     | map, normalMap, roughnessMap, envMap
28  | uwabakiSoleRubber              | 学生上履き外周ゴムソール縁＆先生8人の濃茶革靴                                  | 512×512     | map, normalMap, roughnessMap, envMap
29  | teacherTweedJacket             | 先生のブラウンツイードジャケット（襟ラペル付き）布地                           | 512×512     | map, normalMap, roughnessMap, envMap
30  | teacherSlateSlacks             | 先生のスラックス・濃灰スーツジャケット布地                                     | 512×512     | map, normalMap, roughnessMap, envMap
31  | crimsonAccentFabric            | 先生のネクタイ・くす玉紅殻・角帽房紐・ほうき綴じ紐布地                         | 512×512     | map, normalMap, roughnessMap, envMap
32  | goldenCreditMetal              | 金色の単位オブジェ（角帽）・大きな金の角帽・学ラン金ボタン・門真鍮引手         | 512×512     | map, normalMap, roughnessMap, envMap
33  | soilDustClump                  | 制服の土ぼこり汚れ(8段階)・頭上ほこり玉3個・座敷ぼうき穂                       | 512×512     | map, bumpMap, roughnessMap, envMap
34  | dustSmokeInstanced             | 滑走砂煙・白い風切り煙・金砂煙・ほこり花火パーティクル [InstancedMesh専用]     | 512×512     | map, bumpMap, roughnessMap
35  | sunbeamMoteInstanced           | 窓辺の日差し光条に舞う微細な空気浮遊塵パーティクル [InstancedMesh専用]         | 512×512     | map
36  | gymMatCanvas                   | 突き当たりの5枚重ねふかふか体操マット生成り帆布                                | 512×512     | map, normalMap, roughnessMap, envMap
37  | gymMatSideBand                 | 体操マット側面帯・4隅革当てコーナーパッチ・持ち手ベルト                        | 512×512     | map, normalMap, roughnessMap, envMap
38  | studentSkin                    | 主役学生の顔・耳・親指付き手肌の有機サブサーフェス質感                         | 512×512     | map, bumpMap, roughnessMap, envMap
39  | teacherSkin                    | 先生8人の顔・親指付き手肌の有機サブサーフェス質感                              | 512×512     | map, bumpMap, roughnessMap, envMap
40  | darkHair                       | 主役後頭部の立体毛束8本・先生の黒茶髪・眉・瞳素材                              | 512×512     | map, bumpMap, roughnessMap, envMap
41  | silverHair                     | ベテラン先生の立体銀髪・口ひげ素材                                             | 512×512     | map, bumpMap, roughnessMap, envMap
42  | eyeWhite                       | キャラクター白目・青ざめ汗粒ハイライト素材                                     | 512×512     | map, roughnessMap, envMap
43  | rosyCheek                      | 満面の笑顔のほっぺ・口内コーラルピンク素材                                     | 512×512     | map, roughnessMap
44  | aimDropletGlow                 | ドラッグ軌道ガイド玉・足元波紋リング・指ガイド発光素材                         | 512×512     | map, roughnessMap
45  | confettiInstanced              | くす玉が割れたときの立体紙吹雪パーティクル [InstancedMesh専用]                 | 512×512     | map, normalMap, roughnessMap
46  | courtyardStone                 | 窓外の校舎基礎犬走り・石畳側溝アプローチ                                       | 512×512     | map, normalMap, roughnessMap, envMap
47  | terracottaStoneInstanced       | 廊下備品棚の素焼き観葉植物鉢・花壇縁石 [InstancedMesh専用]                     | 512×512     | map, normalMap, roughnessMap, envMap
48  | schoolyardSandGround           | 校庭の真砂土グラウンド微地形・踏み固めトラック土帯                             | 1024×1024   | map, bumpMap, roughnessMap, envMap
49  | courtyardTurf                  | 校庭外周縁のクローバー草地帯                                                   | 512×512     | map, bumpMap, roughnessMap, envMap
50  | brickFlowerbedInstanced        | 校庭花壇18区画の赤茶焼きレンガ縁 [InstancedMesh専用]                           | 512×512     | map, normalMap, roughnessMap, envMap
51  | treeBarkInstanced              | 校庭3樹種38本の縦割れ樹皮幹・Y字枝・ブランコ座板 [InstancedMesh専用]           | 512×512     | map, normalMap, roughnessMap, envMap
52  | foliageLeafInstanced           | 校庭3樹種の不規則葉塊・花壇生垣花房・廊下観葉植物・遠景並木 [Instanced専用]    | 512×512     | map, normalMap, roughnessMap, envMap
53  | playsetMetalInstanced          | 校庭遊具4種（鉄棒・ジャングルジム・滑り台・ブランコ）の塗装鋼管 [Instanced]    | 512×512     | map, normalMap, roughnessMap, envMap
54  | playsetTireInstanced           | 校庭タイヤ跳び遊具の塗装加硫ゴムタイヤ [InstancedMesh専用]                     | 512×512     | map, normalMap, roughnessMap, envMap
55  | distantBuildingWall            | 校庭向かいの2階建て北校舎棟・体育館のクリームモルタル外壁                      | 1024×1024   | map, bumpMap, roughnessMap, envMap
56  | distantRoofDark                | 向かい体育館の切妻深緑屋根・北校舎屋上パラペット笠木                           | 512×512     | map, normalMap, roughnessMap, envMap
57  | distantHillMat                 | 校庭遠方のなだらかな緑丘陵・山並み稜線メッシュ                                 | 512×512     | map, bumpMap, roughnessMap, envMap
58  | contactShadowRadial            | 主役・先生8人足元の濃い2段減衰丸型接触影(AO) (MultiplyBlending)                | 512×512     | map
59  | contactShadowRadialInstanced   | 校庭樹木38本・遊具支柱根元の丸型接触影(AO) [InstancedMesh専用]                 | 512×512     | map
60  | contactShadowRect              | 廊下壁巾木際・引き戸枠・5枚重ね体操マット接地部の角丸矩形接触影(AO)            | 512×512     | map
61  | contactShadowRectInstanced     | 右壁掃除ロッカー・備品棚・ジャングルジム・花壇足元の角丸矩形接触影 [Instanced] | 512×512     | map
62  | skyDome                        | 窓外に広がる群青天頂〜午後暖色ホライズン＆立体積雲の空ドーム                   | 1024×512    | map
63  | iblSunBounce                   | PMREM環境マップ生成用・窓外午後日差しバウンス面                                | 1024×1024   | map
64  | iblWoodBounce                  | PMREM環境マップ生成用・細幅木目床バウンス面                                    | 1024×1024   | map

================================================================================
【2. インタラクティブ状態遷移検証・3件の具体的入力値と到達状態対応表】
（window.__verifyInteractiveStates() により自動アサーション検証可能）
================================================================================
[検証ケース1：最小域の弱いドラッグ入力]
- 具体的入力値   : dragPx = 36, angleRad = 0.0 (有効入力範囲 8px..230px の下限域)
- 発火条件式     : dz = (student.z - gate[0].z) > 1.95 (THRESHOLD_STOP_HALF_DEPTH) かつ 滑走距離 >= segDist / 3 (4.0m)
- 到達状態ID     : STATE_SHORT_STOP
- 発生する構造変化: 学生が前進保証距離(>=4.0m)だけ廊下を前進して第1門の手前に停止し、第1門は OPEN のまま維持(獲得単位0個)。制服の土ぼこりパッチが2段階目(両膝ほこり表示)へ構造変化し、次に実行可能な操作は「前進後のZ座標から第1門への再ドラッグ」となる。

[検証ケース2：範囲中央の適正ドラッグ入力（目標成立状態）]
- 具体的入力値   : dragPx = 120, angleRad = 0.0 (有効入力範囲の中央値域)
- 発火条件式     : |student.z - gate[0].z| <= 1.15 (SURESURE_CORE_HALF_DEPTH)
- 到達状態ID     : STATE_SURESURE_CLEAR
- 発生する構造変化: 第1門の敷居中央帯にすれすれ停止して門ステータスが CLEARED_SURESURE へ遷移し、門の浮遊単位オブジェが消滅して学生のランドセル透明ショーケース窓内の立体単位オブジェメッシュ2個が可視化される。連続すれすれ連鎖カウントが 1 に上がり、次に実行可能な操作対象が第2門(activeGateIndex = 1)へ遷移する。

[検証ケース3：過大域の強すぎるドラッグ入力（自動補正なしの目標不成立・取り逃し状態）]
- 具体的入力値   : dragPx = 184, angleRad = 0.0 (第1門を突き抜け第2門手前で止まる過大入力)
- 発火条件式     : student.z < gate[0].z - 1.95 で第1門を素通りし、かつ |student.z - gate[1].z| > 1.95 で停止
- 到達状態ID     : STATE_OVERRUN_MISSED
- 発生する構造変化: 自動救済や位置補正は行われず、第1門の左右2枚連動引き戸メッシュが物理的に閉鎖(status = SLAMMED_SHUT, currentGapWidth = 0.04)して単位オブジェは0個（取り逃し確定・再取得不可）となる。オーバーランにより制服の土ぼこりメッシュが一気に+2段階(3段階目：膝＋両肘ほこり)へ進行し、次の操作対象は第2門(activeGateIndex = 1)へ移行する。
================================================================================
*/
