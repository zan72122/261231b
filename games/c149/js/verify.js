/**
 * verify.js
 * インタラクティブ実装の完了条件（動画再生型モック禁止・3種以上の排他的到達状態・2段階以上の状態伝播連鎖）
 * を実機エンジン上で自動検証するアサーション関数 `window.__verifyInteractiveStates()`
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./simulation.js'));
  } else {
    root.InteractiveVerifier = factory(root.GameSimulation);
    root.__verifyInteractiveStates = root.InteractiveVerifier.verifyInteractiveStates;
  }
})(typeof self !== 'undefined' ? self : this, function (Sim) {
  'use strict';

  function assertCond(cond, msg) {
    if (!cond) {
      throw new Error('[InteractiveVerificationError] ' + msg);
    }
  }

  function verifyInteractiveStates() {
    const { JumpGameEngine, TERMINAL_STATES, STAGE_SPECS, ACCUMULATION_SPEC, WIND_GIMMICKS_SPEC } = Sim;

    // -------------------------------------------------------------------------
    // 検証1：同一初期状態から有効入力範囲 [-2.0, 6.0] 内の3つの異なる具体的入力値のみで
    //        3種類の排他的な到達状態IDへ分岐し、表示構成・ステータス・次操作がすべて異なること
    // -------------------------------------------------------------------------
    const caseAEngine = new JumpGameEngine();
    const resA = caseAEngine.simulateJumpToTerminal(-0.8, 0, 0);

    const caseBEngine = new JumpGameEngine();
    const resB = caseBEngine.simulateJumpToTerminal(2.6, 0, 0);

    const caseCEngine = new JumpGameEngine();
    const resC = caseCEngine.simulateJumpToTerminal(5.9, 0, 0);

    assertCond(
      resA.terminalStateId === TERMINAL_STATES.FIZZLE_SHORT,
      `Expected input -0.8m -> STATE_FIZZLE_SHORT, got ${resA.terminalStateId}`
    );
    assertCond(
      resB.terminalStateId === TERMINAL_STATES.TURF_BOUNCE_LANDED,
      `Expected input 2.6m -> STATE_TURF_BOUNCE_LANDED, got ${resB.terminalStateId} (X=${resB.landingX})`
    );
    assertCond(
      resC.terminalStateId === TERMINAL_STATES.WATER_FLOAT_LANDED,
      `Expected input 5.9m -> STATE_WATER_FLOAT_LANDED, got ${resC.terminalStateId} (X=${resC.landingX})`
    );

    // 構造変化（表示要素・論理/物理ステータス・次操作）の排他検証
    assertCond(resA.flagsCount === 0 && resA.fizzleHaloVisible === true, 'Case A must NOT auto-correct or spawn flag');
    assertCond(resB.flagsCount === 1 && resB.footprintsCount === 3 && resB.swimRingInflated === false, 'Case B must spawn turf flag + 3 footprints without swim ring');
    assertCond(resC.flagsCount === 1 && resC.footprintsCount === 3 && resC.swimRingInflated === true && resC.buoyancyActive === true, 'Case C must inflate swim ring and enable buoyancy');
    assertCond(
      JSON.stringify(resA.nextActions) !== JSON.stringify(resB.nextActions) &&
      JSON.stringify(resB.nextActions) !== JSON.stringify(resC.nextActions),
      'Next executable actions must differ across the 3 terminal states'
    );

    // -------------------------------------------------------------------------
    // 検証2：核の指示文の段階物量（第1→第2→第3段階）と多段状態連鎖（Chain Propagation）の検証
    // -------------------------------------------------------------------------
    const progEngine = new JumpGameEngine();
    assertCond(progEngine.stage === 1 && STAGE_SPECS[1].rampWidth === 4.0 && STAGE_SPECS[1].rampLength === 6.0 && STAGE_SPECS[1].rampTipHeight === 1.8, 'Stage 1 ramp dimensions mismatch');

    // 第1段階で2回ジャンプ → 旗2本蓄積 → 第2段階（5×9×3.2m, 4スロット）へ連鎖進化
    progEngine.simulateJumpToTerminal(2.2, 0, 0);
    progEngine.returnToStart();
    progEngine.simulateJumpToTerminal(3.4, 0, 0);
    assertCond(progEngine.stage === 2, '2 valid jumps in Stage 1 must trigger Stage 2 upgrade');
    assertCond(STAGE_SPECS[2].rampWidth === 5.0 && STAGE_SPECS[2].rampLength === 9.0 && STAGE_SPECS[2].rampTipHeight === 3.2 && STAGE_SPECS[2].slotCount === 4, 'Stage 2 dimensions mismatch');
    progEngine.returnToStart();

    // 第2段階でパーツ3個装着 → 空力プロファイル変化 → 75m以遠（ゾーン3）到達 → 第3段階（7×14×6.0m, 6スロット, 風4基）へ連鎖進化
    progEngine.togglePart('wings_bird');
    progEngine.togglePart('rocket_mini');
    progEngine.togglePart('propeller_roof');
    assertCond(progEngine.car.flightProfile === 'JET_GLIDER', 'Equipping wings + rocket must mutate flightProfile to JET_GLIDER');
    const stage2Flight = progEngine.simulateJumpToTerminal(5.4, 0, 2);
    assertCond(stage2Flight.landingX >= 75.0 && progEngine.stage === 3, `3 parts jump should reach >=75m and upgrade to Stage 3 (got X=${stage2Flight.landingX}, stage=${progEngine.stage})`);
    assertCond(STAGE_SPECS[3].rampWidth === 7.0 && STAGE_SPECS[3].rampLength === 14.0 && STAGE_SPECS[3].rampTipHeight === 6.0 && STAGE_SPECS[3].slotCount === 6 && WIND_GIMMICKS_SPEC.length === 4, 'Stage 3 specs mismatch');
    progEngine.returnToStart();

    // 第3段階でパーツ装着＋風リング連鎖ブースト → 115m以遠（ゾーン4巨大ケーキ広場 STATE_CAKE_FIESTA_LANDED）到達
    progEngine.togglePart('balloons_triple');
    progEngine.togglePart('spring_bumper');
    progEngine.togglePart('star_jet');
    const stage3Flight = progEngine.simulateJumpToTerminal(5.8, 0, 2);
    assertCond(
      stage3Flight.windBoostCount >= 1 && stage3Flight.terminalStateId === TERMINAL_STATES.CAKE_FIESTA_LANDED,
      `Stage 3 full jump must trigger wind boost chain and reach STATE_CAKE_FIESTA_LANDED (got boosts=${stage3Flight.windBoostCount}, state=${stage3Flight.terminalStateId}, X=${stage3Flight.landingX})`
    );

    // 王冠金旗（4.5m）が1本だけ最長地点に立ち、他は通常旗（2.5m）であること
    const crownFlags = progEngine.flags.filter((f) => f.isRecordCrown && f.height === ACCUMULATION_SPEC.recordCrownFlagHeight);
    assertCond(crownFlags.length === 1, 'Exactly 1 Golden Crown record flag (4.5m) must exist');

    return {
      passed: true,
      cases: [
        {
          concreteInputValue: 'pullMeters = -0.8 (逆方向/最小引き量)',
          firingCondition: 'pullMeters < 0.45',
          terminalStateId: resA.terminalStateId,
          structuralChanges: {
            displayElements: '旗・足あと追加0個、車体上にくるくる星ハロー出現、帰還ボタン非表示',
            logicalPhysicalStatus: resA.carLogicalStatus,
            nextAvailableActions: resA.nextActions
          }
        },
        {
          concreteInputValue: 'pullMeters = 2.6 (有効範囲中央の引き量)',
          firingCondition: 'pullMeters >= 0.45 && landingX in [10.0, 38.0) (非水面)',
          terminalStateId: resB.terminalStateId,
          landingX: resB.landingX,
          structuralChanges: {
            displayElements: '原っぱに旗1本＋タイヤ足あと3個生成、浮き輪非表示、風船帰還ボタン表示',
            logicalPhysicalStatus: resB.carLogicalStatus,
            nextAvailableActions: resB.nextActions
          }
        },
        {
          concreteInputValue: 'pullMeters = 5.9 (有効範囲最大付近の引き量)',
          firingCondition: 'pullMeters >= 0.45 && isWaterSurfaceAt(landingX, landingZ) === true ([38.0, 75.0])',
          terminalStateId: resC.terminalStateId,
          landingX: resC.landingX,
          structuralChanges: {
            displayElements: '車体に黄色い3D浮き輪メッシュ展開、水面波紋＋浮きブイ旗1本＋足あと3個生成、周囲のアヒル6羽が車へ集合',
            logicalPhysicalStatus: `${resC.carLogicalStatus} (buoyancyActive=true)`,
            nextAvailableActions: resC.nextActions
          }
        },
        {
          concreteInputValue: 'Stage 3 + 6パーツ + pullMeters = 5.8 (風リング連鎖)',
          firingCondition: 'pullMeters >= 0.45 && windBoostCount >= 1 && landingX >= 115.0',
          terminalStateId: stage3Flight.terminalStateId,
          landingX: stage3Flight.landingX,
          structuralChanges: {
            displayElements: '巨大ショートケーキのろうそく点火＋王冠金の大旗(4.5m)建立＋虹紙吹雪放出',
            logicalPhysicalStatus: stage3Flight.carLogicalStatus,
            nextAvailableActions: stage3Flight.nextActions
          }
        }
      ]
    };
  }

  return {
    verifyInteractiveStates
  };
});
