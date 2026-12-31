/* global window, document, performance, requestAnimationFrame, cancelAnimationFrame */
(function () {
  'use strict';

  /**
   * 『トンネルの でぐちで ほしを キャッチ』メインコントローラ
   * - タップ＆ドラッグ操作を3D空間座標へ変換し、TunnelSimulation の条件分岐へ直接渡す
   * - 文字や数字を一切使わず、段階ドット・光・音・瓶の星・出口の金の輪飾りだけで進行を表現
   * - window.__verifyInteractiveStates() により3入力値→3排他状態の到達検証を公開
   */

  let appInstance = null;

  function updateStagePips(stageIndex) {
    const pips = document.querySelectorAll('.stage-pip');
    for (let i = 0; i < pips.length; i++) {
      pips[i].classList.toggle('is-done', i < stageIndex);
      pips[i].classList.toggle('is-active', i === stageIndex);
    }
  }

  function initGame() {
    const canvas = document.getElementById('game-canvas');
    if (!canvas || !window.THREE || !window.TunnelSim || !window.TunnelWorld) {
      return;
    }

    if (appInstance && appInstance.rafId) {
      cancelAnimationFrame(appInstance.rafId);
    }

    const audio = new window.TunnelAudio.SoundEngine();
    const world = new window.TunnelWorld.GameWorld3D(canvas);

    const sim = new window.TunnelSim.TunnelSimulation({
      callbacks: {
        onRingPickup() {
          audio.playRingPickup();
        },
        onRingSnap() {
          audio.playRingSnap();
        },
        onStarEnterTunnel(speed) {
          audio.playStarEnterTunnel((speed - 4.65) / 6.0);
        },
        onTunnelTick(stepIndex) {
          audio.playTunnelTick(stepIndex);
        },
        onExitPremonition() {
          audio.playExitPremonition();
        },
        onRingCatch(exitId, nextCount) {
          audio.playRingCatch(nextCount);
          const ex = sim.exits[exitId];
          if (ex) {
            world.spawnCelebrationBurst(ex.ambushPos, 14);
          }
        },
        onJarDeposit(info) {
          audio.playJarDeposit(info.caughtStarCount);
          world.spawnCelebrationBurst(window.TunnelSim.JAR_MOUTH_POS, 10);
        },
        onStarMiss() {
          audio.playMissBoing();
        },
        onStageEvolution(newStageIndex, newStageDef) {
          audio.playStageEvolution();
          world.rebuildStageGeometry(newStageIndex, newStageDef, sim.portalOrnaments);
          updateStagePips(newStageIndex);
        }
      }
    });

    updateStagePips(sim.stageIndex);

    // ポインタ操作状態（タップ＆ドラッグのみ）
    const pointerState = {
      active: false,
      pointerId: null,
      mode: 'none', // 'ring' | 'orbit'
      lastClientX: 0,
      lastClientY: 0,
      downClientX: 0,
      downClientY: 0
    };

    function isRingControlRegion(worldPt) {
      if (world.isPointNearRingOrControls(worldPt, sim)) return true;
      // 山の広場〜待機台〜トンネル前面のプレイ領域ならどこでも直感的に輪を誘導可能
      return Math.abs(worldPt.x) <= 6.7 && worldPt.y >= 0.35 && worldPt.y <= 4.15;
    }

    canvas.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      audio.unlock();
      try {
        canvas.setPointerCapture(ev.pointerId);
      } catch (_e) {
        // Ignore capture failure on synthetic events
      }

      const worldPt = world.screenToAmbushWorld(ev.clientX, ev.clientY);
      pointerState.active = true;
      pointerState.pointerId = ev.pointerId;
      pointerState.lastClientX = ev.clientX;
      pointerState.lastClientY = ev.clientY;
      pointerState.downClientX = ev.clientX;
      pointerState.downClientY = ev.clientY;
      canvas.classList.add('is-dragging');

      if (isRingControlRegion(worldPt)) {
        pointerState.mode = 'ring';
        sim.applyPointerInput(worldPt, 'down');
      } else {
        pointerState.mode = 'orbit';
      }
    }, { passive: false });

    canvas.addEventListener('pointermove', (ev) => {
      if (!pointerState.active || ev.pointerId !== pointerState.pointerId) return;
      ev.preventDefault();

      if (pointerState.mode === 'ring') {
        const worldPt = world.screenToAmbushWorld(ev.clientX, ev.clientY);
        sim.applyPointerInput(worldPt, 'move');
      } else if (pointerState.mode === 'orbit') {
        const dx = (ev.clientX - pointerState.lastClientX) / Math.max(240, window.innerWidth);
        const dy = (ev.clientY - pointerState.lastClientY) / Math.max(240, window.innerHeight);
        sim.applyCameraOrbitDrag(-dx * 1.45, dy * 0.95);
      }

      pointerState.lastClientX = ev.clientX;
      pointerState.lastClientY = ev.clientY;
    }, { passive: false });

    function finishPointer(ev) {
      if (!pointerState.active || (ev && ev.pointerId !== pointerState.pointerId)) return;
      if (pointerState.mode === 'ring') {
        const worldPt = world.screenToAmbushWorld(
          ev ? ev.clientX : pointerState.lastClientX,
          ev ? ev.clientY : pointerState.lastClientY
        );
        const movedPx = Math.hypot(
          (ev ? ev.clientX : pointerState.lastClientX) - pointerState.downClientX,
          (ev ? ev.clientY : pointerState.lastClientY) - pointerState.downClientY
        );
        sim.applyPointerInput(worldPt, movedPx < 10 ? 'tap' : 'up');
      }
      pointerState.active = false;
      pointerState.pointerId = null;
      pointerState.mode = 'none';
      canvas.classList.remove('is-dragging');
    }

    canvas.addEventListener('pointerup', finishPointer, { passive: false });
    canvas.addEventListener('pointercancel', finishPointer, { passive: false });

    // 音声ミュート切替アイコンボタン（文字なし）
    const btnSound = document.getElementById('btn-sound');
    if (btnSound) {
      btnSound.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const isMuted = audio.toggleMute();
        btnSound.classList.toggle('is-muted', isMuted);
      });
    }

    // 最初から遊ぶリセットアイコンボタン（文字なし）
    const btnReset = document.getElementById('btn-reset');
    if (btnReset) {
      btnReset.addEventListener('click', (ev) => {
        ev.stopPropagation();
        audio.unlock();
        sim.reset();
        world.rebuildStageGeometry(0, window.TunnelSim.STAGE_DEFINITIONS[0], [0, 0]);
        world.syncJarStars([]);
        updateStagePips(0);
        audio.playRingSnap();
      });
    }

    window.addEventListener('resize', () => {
      world.resize(window.innerWidth, window.innerHeight);
    });

    let lastTime = performance.now();
    function frame(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
      lastTime = now;

      sim.step(dt);
      world.updateAndRender(sim, dt);

      appInstance.rafId = requestAnimationFrame(frame);
    }

    appInstance = {
      sim,
      world,
      audio,
      rafId: requestAnimationFrame(frame)
    };
    window.__tunnelGameApp = appInstance;
  }

  // 完了条件4の検証関数をグローバル公開
  window.__verifyInteractiveStates = function () {
    return window.TunnelSim.verifyInteractiveStates();
  };

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', initGame);
  } else {
    initGame();
  }
})();

/* =============================================================================
 * 【3D品質仕様 完了条件5：全マテリアルの素材名と使用マップ対応表】
 * -----------------------------------------------------------------------------
 * No. | マテリアル名 (キー / 用途)             | 素材種別・解像度               | 使用マップ (map / bumpMap / roughnessMap 等)
 * ----|----------------------------------------|--------------------------------|----------------------------------------------------
 * 01  | skyDomeMat (夜空グラデーション天球)    | 夜空・星雲グラデーション 1024x512 | map (skyGradient)
 * 02  | moonSurfaceMat (夜空の立体月)          | 星結晶・発光ガラス 512x512     | map (starCrystal.map), roughnessMap (starCrystal.roughnessMap), emissive
 * 03  | groundGrassEarthMat (広場・谷の3D地面) | 草・土・苔 1024x1024           | map, bumpMap, roughnessMap (grassEarth 1024x1024)
 * 04  | mountainRockMat (主役山塊・遠景山並み) | 自然岩肌・地層苔岩 512x512     | map, bumpMap, roughnessMap (mountainRock 512x512)
 * 05  | mountainMossCapMat (山頂・トンネル隆起)| 草・苔キャップ 1024x1024       | map, bumpMap, roughnessMap (grassEarth 1024x1024)
 * 06  | portalStoneMasonryMat (トンネル石造門) | 切り石組積・目地 512x512       | map, bumpMap, roughnessMap (stoneMasonry 512x512)
 * 07  | tunnelBoreLiningMat / boreMat (坑道内壁)| 切り石組積＋光予告発光 512x512 | map, bumpMap, roughnessMap (stoneMasonry 512x512), emissive
 * 08  | timberWoodMat (机・待機台・冠梁・柱)   | 杉・オーク木目 512x512         | map, bumpMap, roughnessMap (woodGrain 512x512)
 * 09  | wovenClothMat (机クロス・待機台枕布)   | 金糸刺繍入り綾織布 512x512     | map, bumpMap, roughnessMap (wovenCloth 512x512)
 * 10  | hammeredGoldMat (金の輪・出口輪飾り)   | 槌目・彫金ゴールド金属 512x512 | map, bumpMap, roughnessMap (goldMetal 512x512), envMap(PMREM)
 * 11  | wroughtIronMat (ランタン鋳鉄傘枠)      | 鍛鉄金属 512x512               | map, bumpMap, roughnessMap (goldMetal 512x512), envMap(PMREM)
 * 12  | streamWaterMat (山麓の夜の小川水面)    | 水面さざ波・コースティクス 512x512 | map, bumpMap, roughnessMap (waterRipple 512x512), envMap(PMREM)
 * 13  | starCrystalMat (主役3D星・瓶内星・宝珠)| 星結晶ファセット 512x512       | map, bumpMap, roughnessMap (starCrystal 512x512), emissive, envMap
 * 14  | starEyeGlossMat (星のつぶらな瞳)       | 光沢黒琥珀ガラス 512x512       | map (starCrystal.map), roughnessMap (starCrystal.roughnessMap)
 * 15  | glassJarMat (星がたまる回転体ガラス瓶) | 吹きガラス細工 512x512         | map, bumpMap, roughnessMap (starCrystal 512x512), envMap(PMREM)
 * 16  | warmLanternGlassMat / glowCoreMat /    | 発光琥珀ガラス・予告光・       | map (starCrystal.map), roughnessMap (starCrystal.roughnessMap), emissive
 *     | guideMat / boingMat / ringAuraMat      | 待ち伏せオーラ膜 512x512       |
 * 17  | contactAOMat (全接地物の接触影デカール)| 放射減衰AOグレースケール 256x256| map (contactAO, MultiplyBlending)
 * 18  | instFoliageMat (InstancedMesh 針葉樹葉)| 針葉樹葉束 512x512             | map, bumpMap, roughnessMap (foliageNeedle 512x512)
 * 19  | instTrunkMat (InstancedMesh 樹木幹)    | 樹皮木目 512x512               | map, bumpMap, roughnessMap (woodGrain 512x512)
 * 20  | instBoulderMat (InstancedMesh 苔岩群)  | 苔むした川石・山石 512x512     | map, bumpMap, roughnessMap (mountainRock 512x512)
 * 21  | instGrassTuftMat (InstancedMesh 草束)  | 野草テクスチャ 1024x1024       | map, bumpMap, roughnessMap (grassEarth 1024x1024)
 * 22  | instSkyStarMat (InstancedMesh 遠景3D星)| 夜空の立体星結晶 512x512       | map (starCrystal.map), roughnessMap (starCrystal.roughnessMap), emissive
 *
 * =============================================================================
 * 【インタラクティブ実装 完了条件4：3つの具体的入力値と到達状態ID・構造変化の対応関係】
 * （検証条件：有効入力範囲 x ∈ [-7.2, +7.2], y ∈ [0.75, 4.8]、第3段階 DUAL_EXIT_TUNNEL、星の目標出口 = 左出口 id:0 (-2.55, 1.68, 1.96)）
 * （window.__verifyInteractiveStates() により実行時アサーション検証可能）
 *
 * 1. 具体的入力値①（最小側／待機台座標）：inputWorldPos = { x: -5.00, y: 1.45, z: 2.85 }
 *    - 発火条件式：dist2XY(input, nearestExit) > EXIT_SNAP_RADIUS(2.25) && dist2XY(input, STAND_POS) <= STAND_DOCK_RADIUS(1.65)
 *                  → ring.isArmed === false (ring.mode === 'DOCKED_ON_STAND') のまま星が出口到達
 *    - 到達状態ID：STATE_MISS_UNPLACED_STANDBY（自動補正を行わない目標不成立状態・未配置素通り周回）
 *    - 発生する構造変化：
 *      ・表示要素の構成：ガラス瓶の星メッシュ追加なし(jarStarCount=0)、出口の金の輪飾り追加なし、待機台の誘い光ハロー(standHaloMesh)が脈動表示、星は消えず STANDBY_FLYBY_LOOP 軌道で山の上を周回。
 *      ・物理・論理ステータス：ring.isArmed = false（待機台ドック状態）、星の速度は加速しない。
 *      ・次に実行可能な操作：待機クッション台から金の輪をピックアップして出口へ武装配置する操作。
 *
 * 2. 具体的入力値②（範囲中央左・目標出口座標）：inputWorldPos = { x: -2.50, y: 1.70, z: 1.96 }
 *    - 発火条件式：dist2XY(input, exits[0].ambushPos) <= EXIT_SNAP_RADIUS(2.25) により ring.isArmed = true, snappedExitId = 0 となり、
 *                  星出現時に ring.isArmed && dist3(ring.pos, activeExit.ambushPos) <= CAPTURE_RADIUS(2.38) が真
 *    - 到達状態ID：STATE_CAPTURE_SUCCESS（目標成立状態・吸着キャッチ＆2種蓄積＆次星加速）
 *    - 発生する構造変化：
 *      ・表示要素の構成：星が金の輪へ磁石吸着したのち右前のガラス瓶へ飛行し、瓶内部に実在3D星メッシュが1個積層追加(jarStarCount: 0→1)＋左トンネル出口アーチに3D「金の輪の飾り」メッシュが1個新設追加(leftExitOrnaments: 0→1)。さらに閾値到達時は山とトンネル門の3D構造自体が次段階へ変形。
 *      ・物理・論理ステータス：caughtStarCount が増加し、次に出現する星の移動速度 starSpeed が単調増加(4.65 → 5.32...)、ガラス瓶内部光源強度が上昇。
 *      ・次に実行可能な操作：加速した次の星（または新段階の変形トンネル出口）に対する新たな待ち伏せ配置操作。
 *
 * 3. 具体的入力値③（最大側／逆方向の右出口座標）：inputWorldPos = { x: +2.55, y: 1.70, z: 1.96 }
 *    - 発火条件式：dist2XY(input, exits[1].ambushPos) <= EXIT_SNAP_RADIUS(2.25) により右出口(id:1)で ring.isArmed = true となるが、
 *                  左出口(id:0)での星出現時に ring.isArmed === true && dist3(ring.pos, activeExit.ambushPos) > CAPTURE_RADIUS(2.38) が真（自動補正なし）
 *    - 到達状態ID：STATE_MISS_WRONG_EXIT（自動補正を行わない目標不成立状態・別出口待ち伏せ空振り周回）
 *    - 発生する構造変化：
 *      ・表示要素の構成：ガラス瓶・出口飾りは増えず(0のまま)、左出口に空振りポヨンリング(missBoingRing)が出現、右出口の金の輪が空振り揺れ(missWobbleTimer)を起こし、星は消えずに RECIRCULATING 3D放物線軌道で山の上を回り次の出口へ向かう。
 *      ・物理・論理ステータス：ring.isArmed = true（武装維持・空振りクールダウン揺れ）、star.phase = 'RECIRCULATING'、recirculateInterceptAvailable = true。
 *      ・次に実行可能な操作：周回して再びトンネルへ戻ってくる同一の星を次の出口で迎え撃つための、武装リングの緊急出口移動（置き直し）操作。
 * =============================================================================
 */
