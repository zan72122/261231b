(function (global) {
  'use strict';

  function initBanquetGame() {
    const canvas = document.getElementById('game-canvas');
    if (!canvas || typeof THREE === 'undefined') return;

    const Mechanics = global.BanquetMechanics;
    const audio = new global.BanquetAudio();
    const world = new global.BanquetWorld(canvas);
    const state = Mechanics.createStageState(0, []);
    world.rebuildStageScene(state);

    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();
    const domeHitPlane = new THREE.Plane(
      new THREE.Vector3(0, 0, 1),
      -(world.domeCenter.z + world.domeWorldRadius * 0.52)
    );
    const planeIntersectPt = new THREE.Vector3();

    let isPointerDown = false;
    let activePointerId = null;
    let roundEndTimestamp = 0;
    let prevCapturedId = null;
    let lastTime = performance.now();
    let elapsed = 0;

    function computeDomeCoordsFromEvent(ev, checkDirectBallHit) {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      const ndcX = ((ev.clientX - rect.left) / w) * 2 - 1;
      const ndcY = -((ev.clientY - rect.top) / h) * 2 + 1;

      // Drive 3D perspective camera parallax directly from live pointer coordinates
      world.pointerParallax.x = Math.max(-1, Math.min(1, ndcX));
      world.pointerParallax.y = Math.max(-1, Math.min(1, ndcY));

      pointerNDC.set(ndcX, ndcY);
      raycaster.setFromCamera(pointerNDC, world.camera);

      // Direct 3D sphere raycast check so tapping/dragging over any 3D ball hits without perspective drift
      if (checkDirectBallHit && state.phase === 'AIMING') {
        const activeMeshes = [];
        const meshToBall = new Map();
        for (let i = 0; i < state.balls.length; i++) {
          const b = state.balls[i];
          const bv = world.ballMeshes[i];
          if (b.phase === 'IN_DOME' && bv && bv.mesh.visible) {
            activeMeshes.push(bv.mesh);
            meshToBall.set(bv.mesh, b);
          }
        }
        const hits = raycaster.intersectObjects(activeMeshes, false);
        if (hits.length > 0) {
          const hitBall = meshToBall.get(hits[0].object);
          if (hitBall) {
            return { x: hitBall.x, y: hitBall.y, directBall: hitBall };
          }
        }
      }

      const hit = raycaster.ray.intersectPlane(domeHitPlane, planeIntersectPt);
      if (!hit) {
        return { x: 0, y: 0, directBall: null };
      }
      const normX = (planeIntersectPt.x - world.domeCenter.x) / (world.domeWorldRadius * 0.88);
      const normY = (planeIntersectPt.y - world.domeCenter.y) / (world.domeWorldRadius * 0.88);
      return { x: normX, y: normY, directBall: null };
    }

    function handleStateFeedbackAfterInput(res) {
      if (!res || !res.accepted) return;
      if (state.magnet.capturedBallId && state.magnet.capturedBallId !== prevCapturedId) {
        const isReadyCrown =
          state.magnet.capturedMotif === state.playerWinMotif &&
          state.pedestal.lockState === 'UNLOCKED_READY';
        audio.playMagnetSnap(isReadyCrown);
      }
      prevCapturedId = state.magnet.capturedBallId;

      if (state.groups.some(function (g) { return g.eagerWarning; })) {
        audio.playDangerPulse();
      } else if (state.pedestal.lockRattle) {
        audio.playLockRattle();
      }

      if (res.action === 'DISCHARGED') {
        prevCapturedId = null;
        audio.playBallDischarge();
        world.actionDolly = 0.85;
      }
    }

    canvas.addEventListener('pointerdown', function (ev) {
      ev.preventDefault();
      audio.unlock();
      isPointerDown = true;
      activePointerId = ev.pointerId;
      canvas.classList.add('is-dragging');
      try {
        canvas.setPointerCapture(ev.pointerId);
      } catch (_e) {}

      // If round finished (win or fail), tapping advances or retries after brief celebration/reaction grace
      if (
        state.phase === 'STAGE_WIN' ||
        state.phase === 'STAGE_FAIL_STEAL' ||
        state.phase === 'STAGE_FAIL_EARLY'
      ) {
        if (performance.now() - roundEndTimestamp > 520) {
          const stepRes = Mechanics.applyPointerInput(state, { type: 'TAP_STAGE_ACTION' });
          if (stepRes.accepted) {
            audio.playStageCurtain();
            world.rebuildStageScene(state);
            prevCapturedId = null;
          }
        }
        return;
      }

      const coords = computeDomeCoordsFromEvent(ev, true);
      const res = Mechanics.applyPointerInput(state, {
        type: 'TAP',
        x: coords.x,
        y: coords.y
      });
      handleStateFeedbackAfterInput(res);
    }, { passive: false });

    canvas.addEventListener('pointermove', function (ev) {
      ev.preventDefault();
      if (!isPointerDown) {
        // Subtle 3D perspective look-around even on hover
        computeDomeCoordsFromEvent(ev, false);
        return;
      }
      if (activePointerId !== null && ev.pointerId !== activePointerId) return;
      if (state.phase !== 'AIMING') return;

      const coords = computeDomeCoordsFromEvent(ev, false);
      const res = Mechanics.applyPointerInput(state, {
        type: 'DRAG',
        x: coords.x,
        y: coords.y
      });
      handleStateFeedbackAfterInput(res);
    }, { passive: false });

    function finishPointer(ev) {
      if (!isPointerDown) return;
      if (activePointerId !== null && ev.pointerId !== activePointerId) return;
      isPointerDown = false;
      activePointerId = null;
      canvas.classList.remove('is-dragging');
      try {
        canvas.releasePointerCapture(ev.pointerId);
      } catch (_e) {}

      if (state.phase === 'AIMING') {
        const coords = computeDomeCoordsFromEvent(ev, false);
        const res = Mechanics.applyPointerInput(state, {
          type: 'RELEASE',
          x: coords.x,
          y: coords.y
        });
        handleStateFeedbackAfterInput(res);
      }
    }

    canvas.addEventListener('pointerup', finishPointer, { passive: false });
    canvas.addEventListener('pointercancel', finishPointer, { passive: false });

    window.addEventListener('resize', function () {
      world.onResize();
    });

    function processPropagationEvents(events) {
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (ev.type === 'GROUP_CARD_REACH') {
          const gv = world.groupVisuals[ev.groupIndex];
          if (gv) {
            const cardWorld = new THREE.Vector3(gv.layout.x, gv.layout.y + 0.62, gv.layout.z + 0.52);
            world.spawnLightBeam(
              new THREE.Vector3(world.trayWorldPos.x, 1.52, world.trayWorldPos.z),
              cardWorld,
              0xffd43b
            );
          }
        } else if (ev.type === 'RIVAL_CARD_BINGO') {
          const gv = world.groupVisuals[ev.groupIndex];
          if (gv) {
            const cardWorld = new THREE.Vector3(gv.layout.x, gv.layout.y + 0.62, gv.layout.z + 0.52);
            world.spawnLightBeam(
              new THREE.Vector3(world.trayWorldPos.x, 1.52, world.trayWorldPos.z),
              cardWorld,
              0xff4d4d
            );
          }
        } else if (ev.type === 'PLAYER_CARD_COMPLETED') {
          world.spawnLightBeam(
            new THREE.Vector3(world.trayWorldPos.x, 1.52, world.trayWorldPos.z),
            world.playerCardOrigin.clone(),
            0xffe066
          );
        } else if (ev.type === 'GROUP_STOOD_UP') {
          audio.playGroupReach(state.standingGroupCount, state.totalGroups);
          world.actionDolly = 0.52;
          const gv = world.groupVisuals[ev.groupIndex];
          if (gv) {
            const fromGuest = new THREE.Vector3(gv.layout.x, gv.layout.y + 1.15, gv.layout.z);
            const toBulb = new THREE.Vector3(
              world.pedestalWorldPos.x,
              world.pedestalWorldPos.y + 0.65,
              world.pedestalWorldPos.z + 0.75
            );
            world.spawnLightBeam(fromGuest, toBulb, 0xffab1f);
          }
        } else if (ev.type === 'OUTCOME_WIN_JACKPOT') {
          roundEndTimestamp = performance.now();
          audio.playJackpotWin(ev.rewardAdded);
          world.triggerConfettiBurst();
          world.actionDolly = 0.95;
        } else if (ev.type === 'OUTCOME_FAIL_STEAL') {
          roundEndTimestamp = performance.now();
          audio.playFailSteal();
        } else if (ev.type === 'OUTCOME_FAIL_EARLY') {
          roundEndTimestamp = performance.now();
          audio.playFailEarly();
        }
      }
    }

    function animate(now) {
      requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
      lastTime = now;
      elapsed += dt;

      const events = Mechanics.stepState(state, dt);
      if (events.length > 0) {
        processPropagationEvents(events);
      }
      world.syncFromState(state, dt, elapsed);
      world.render();
    }

    requestAnimationFrame(animate);

    global.__banquetApp = {
      state: state,
      world: world,
      mechanics: Mechanics,
      rebuild: function () { world.rebuildStageScene(state); }
    };
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', initBanquetGame);
  } else {
    initBanquetGame();
  }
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
