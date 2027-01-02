/**
 * simulation.js
 * 『とびきょり ジャンプ』物理演算・3段階成長・2種蓄積・多段状態連鎖（State Propagation）エンジン
 * - 核の指示文の数値をすべてそのまま定数として保持
 * - UI入力変数（pullMeters, lateralAim, equippedParts, midairTapCount）を条件分岐式で直接評価
 * - 自動補正なしの目標不成立状態（STATE_FIZZLE_SHORT）と3種類の排他的目標成立状態を独立実装
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GameSimulation = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // --- 核の指示文の確定数値定数 ---
  const CAR_SPEC = Object.freeze({
    length: 2.4,
    width: 1.6,
    height: 1.4
  });

  const FIELD_SPEC = Object.freeze({
    corridorWidth: 40.0,
    corridorLength: 180.0,
    safeHalfZ: 17.5,
    zones: Object.freeze([
      { id: 'ZONE_1_MEADOW', minX: 10.0, maxX: 38.0 },
      { id: 'ZONE_2_DUCK_POND', minX: 38.0, maxX: 75.0, bridgeMinZ: 8.4, bridgeMaxZ: 13.2 },
      { id: 'ZONE_3_WINDMILL_HILL', minX: 75.0, maxX: 115.0 },
      { id: 'ZONE_4_CAKE_PLAZA', minX: 115.0, maxX: 170.0 }
    ])
  });

  const PULL_SPEC = Object.freeze({
    minDragMeters: -2.0,
    maxDragMeters: 6.0,
    launchThresholdMeters: 0.45,
    restSlopeOffsetMeters: 3.6
  });

  const STAGE_SPECS = Object.freeze({
    1: Object.freeze({
      stage: 1,
      slopeLength: 12.0,
      slopeAngleDeg: 15.0,
      rampWidth: 4.0,
      rampLength: 6.0,
      rampTipHeight: 1.8,
      valleyHeight: 0.55,
      launchAngleDeg: 20.0,
      slotCount: 0,
      maxUnlockedParts: 0,
      windEnabled: false
    }),
    2: Object.freeze({
      stage: 2,
      slopeLength: 18.0,
      slopeAngleDeg: 20.0,
      rampWidth: 5.0,
      rampLength: 9.0,
      rampTipHeight: 3.2,
      valleyHeight: 0.85,
      launchAngleDeg: 26.0,
      slotCount: 4,
      maxUnlockedParts: 4,
      windEnabled: false
    }),
    3: Object.freeze({
      stage: 3,
      slopeLength: 26.0,
      slopeAngleDeg: 25.0,
      rampWidth: 7.0,
      rampLength: 14.0,
      rampTipHeight: 6.0,
      valleyHeight: 1.45,
      launchAngleDeg: 32.0,
      slotCount: 6,
      maxUnlockedParts: 8,
      windEnabled: true
    })
  });

  // 第3段階の風ギミック（台先端ファン直径3.5m×1基 ＋ 空中35m/75m/115m上昇気流リング直径5.0m×3基 ＝ 計4基）
  const WIND_GIMMICKS_SPEC = Object.freeze([
    {
      id: 'ramp_fan_0',
      type: 'RAMP_PINWHEEL_FAN',
      x: 0.6,
      y: 6.5,
      z: 0.0,
      diameter: 3.5,
      captureHalfX: 3.2,
      captureRadiusYZ: 5.8,
      boostVx: 3.1,
      boostVy: 1.4
    },
    {
      id: 'updraft_ring_35',
      type: 'UPDRAFT_RING',
      x: 35.0,
      y: 11.4,
      z: 0.0,
      diameter: 5.0,
      captureHalfX: 4.5,
      captureRadiusYZ: 8.8,
      boostVx: 3.0,
      boostVy: 3.35
    },
    {
      id: 'updraft_ring_75',
      type: 'UPDRAFT_RING',
      x: 75.0,
      y: 12.6,
      z: 0.0,
      diameter: 5.0,
      captureHalfX: 4.8,
      captureRadiusYZ: 9.4,
      boostVx: 3.1,
      boostVy: 3.45
    },
    {
      id: 'updraft_ring_115',
      type: 'UPDRAFT_RING',
      x: 115.0,
      y: 11.2,
      z: 0.0,
      diameter: 5.0,
      captureHalfX: 5.0,
      captureRadiusYZ: 9.8,
      boostVx: 2.7,
      boostVy: 2.95
    }
  ]);

  // 全8種類のおもちゃパーツ定義
  const PART_SPECS = Object.freeze([
    {
      id: 'wings_bird',
      index: 0,
      minStage: 2,
      colorHex: 0xFFF7E8,
      flagColorIdx: 0,
      gravityMult: 0.85,
      thrustAx: 1.1,
      thrustAy: 0.55,
      thrustDuration: 1.8,
      launchBonusV: 1.2,
      tapImpulseVy: 1.45,
      tapImpulseVx: 0.7
    },
    {
      id: 'rocket_mini',
      index: 1,
      minStage: 2,
      colorHex: 0xE03628,
      flagColorIdx: 0,
      gravityMult: 0.94,
      thrustAx: 2.8,
      thrustAy: 0.85,
      thrustDuration: 1.5,
      launchBonusV: 1.8,
      tapImpulseVy: 0.9,
      tapImpulseVx: 1.5
    },
    {
      id: 'propeller_roof',
      index: 2,
      minStage: 2,
      colorHex: 0x2CA6F6,
      flagColorIdx: 2,
      gravityMult: 0.87,
      thrustAx: 1.3,
      thrustAy: 0.8,
      thrustDuration: 2.1,
      launchBonusV: 1.1,
      tapImpulseVy: 1.35,
      tapImpulseVx: 0.8
    },
    {
      id: 'balloons_triple',
      index: 3,
      minStage: 2,
      colorHex: 0xFF5484,
      flagColorIdx: 5,
      gravityMult: 0.84,
      thrustAx: 0.7,
      thrustAy: 0.95,
      thrustDuration: 2.4,
      launchBonusV: 0.8,
      tapImpulseVy: 1.25,
      tapImpulseVx: 0.5
    },
    {
      id: 'spring_bumper',
      index: 4,
      minStage: 3,
      colorHex: 0x56CC3B,
      flagColorIdx: 3,
      gravityMult: 0.95,
      thrustAx: 0.9,
      thrustAy: 0.4,
      thrustDuration: 1.2,
      launchBonusV: 2.4,
      lipPopVy: 1.85,
      tapImpulseVy: 1.1,
      tapImpulseVx: 0.9
    },
    {
      id: 'star_jet',
      index: 5,
      minStage: 3,
      colorHex: 0x8C58F0,
      flagColorIdx: 4,
      gravityMult: 0.91,
      thrustAx: 3.1,
      thrustAy: 0.9,
      thrustDuration: 1.8,
      launchBonusV: 2.0,
      tapImpulseVy: 1.0,
      tapImpulseVx: 1.65
    },
    {
      id: 'wings_gold',
      index: 6,
      minStage: 3,
      colorHex: 0xFFC72C,
      flagColorIdx: 1,
      gravityMult: 0.81,
      thrustAx: 1.6,
      thrustAy: 0.95,
      thrustDuration: 2.5,
      launchBonusV: 1.7,
      tapImpulseVy: 1.6,
      tapImpulseVx: 1.0
    },
    {
      id: 'rocket_twin',
      index: 7,
      minStage: 3,
      colorHex: 0xFF7420,
      flagColorIdx: 1,
      gravityMult: 0.92,
      thrustAx: 3.5,
      thrustAy: 1.1,
      thrustDuration: 1.9,
      launchBonusV: 2.4,
      tapImpulseVy: 1.15,
      tapImpulseVx: 1.85
    }
  ]);

  const ACCUMULATION_SPEC = Object.freeze({
    maxFlags: 30,
    footprintsPerLanding: 3,
    maxFootprints: 90,
    normalFlagHeight: 2.5,
    recordCrownFlagHeight: 4.5
  });

  const TERMINAL_STATES = Object.freeze({
    FIZZLE_SHORT: 'STATE_FIZZLE_SHORT',
    TURF_BOUNCE_LANDED: 'STATE_TURF_BOUNCE_LANDED',
    WATER_FLOAT_LANDED: 'STATE_WATER_FLOAT_LANDED',
    CAKE_FIESTA_LANDED: 'STATE_CAKE_FIESTA_LANDED'
  });

  // --- スロープ＆ジャンプ台の連続3D軌道関数（C1連続エルミート曲線） ---
  function evaluateRampAndSlopeTrack(stageNum, trackCoordS) {
    // trackCoordS <= 0: アプローチ直線坂道（0 が谷底 X = -L_ramp, 負方向が坂の上）
    // trackCoordS > 0 : 曲線ジャンプ台（0 が谷底 X = -L_ramp, L_ramp が台先端 X = 0）
    const spec = STAGE_SPECS[stageNum] || STAGE_SPECS[1];
    const slopeRad = (spec.slopeAngleDeg * Math.PI) / 180;
    const launchRad = (spec.launchAngleDeg * Math.PI) / 180;
    const Lr = spec.rampLength;
    const Yv = spec.valleyHeight;
    const Yt = spec.rampTipHeight;

    if (trackCoordS <= 0) {
      const distUp = Math.min(spec.slopeLength, Math.max(0, -trackCoordS));
      const x = -Lr - distUp * Math.cos(slopeRad);
      const y = Yv + distUp * Math.sin(slopeRad);
      return {
        x,
        y,
        pitchRad: -slopeRad
      };
    }

    const u = Math.min(1, Math.max(0, trackCoordS / Lr));
    const m0 = -Lr * Math.tan(slopeRad);
    const m1 = Lr * Math.tan(launchRad);
    const u2 = u * u;
    const u3 = u2 * u;

    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;

    const y = h00 * Yv + h10 * m0 + h01 * Yt + h11 * m1;
    const dydu = (6 * u2 - 6 * u) * Yv + (3 * u2 - 4 * u + 1) * m0 + (-6 * u2 + 6 * u) * Yt + (3 * u2 - 2 * u) * m1;
    const dydx = dydu / Lr;
    const x = -Lr + u * Lr;
    return {
      x,
      y,
      pitchRad: Math.atan(dydx)
    };
  }

  function getZoneForX(x) {
    if (x < 38.0) return 'ZONE_1_MEADOW';
    if (x <= 75.0) return 'ZONE_2_DUCK_POND';
    if (x < 115.0) return 'ZONE_3_WINDMILL_HILL';
    return 'ZONE_4_CAKE_PLAZA';
  }

  function isWaterSurfaceAt(x, z) {
    if (x < 38.0 || x > 75.0) return false;
    // 太鼓橋帯域（Z = 8.4〜13.2m）は木橋の上、それ以外の池内（|Z| <= 16.0m）は水面
    if (z >= 8.4 && z <= 13.2) return false;
    return Math.abs(z) <= 16.0;
  }

  function getTerrainSurfaceHeight(x, z) {
    // ゾーン2太鼓橋上のアーチ高さ
    if (x >= 38.0 && x <= 75.0 && z >= 8.4 && z <= 13.2) {
      const u = (x - 38.0) / 37.0;
      return Math.sin(u * Math.PI) * 2.4;
    }
    // ゾーン2池の水面
    if (isWaterSurfaceAt(x, z)) {
      return -0.12;
    }
    // ゾーン3のなだらかな丘うねり
    if (x > 75.0 && x < 115.0) {
      const u = (x - 75.0) / 40.0;
      return Math.sin(u * Math.PI) * 1.15;
    }
    return 0.0;
  }

  class JumpGameEngine {
    constructor() {
      this.resetAll();
    }

    resetAll() {
      this.stage = 1;
      this.phase = 'READY_AT_START'; // READY_AT_START | PULLING | ROLLING_SLOPE | FLYING | BOUNCING | TERMINAL
      this.terminalStateId = null;

      this.validJumpCount = 0;
      this.recordDistanceX = 0;
      this.queuedPreUnlockCount = 0;

      // 解放済みパーツID配列（最大8種類）と車体装着中パーツID配列（第2段階最大4個、第3段階最大6個）
      this.unlockedPartIds = [];
      this.equippedPartIds = [];

      // フィールド蓄積：旗（最大30本）と足あとスタンプ（1着地3個、最大90個）
      this.flags = [];
      this.footprints = [];
      this.nextFlagUid = 1;

      // 風ギミック状態（第3段階で有効化）
      this.windUnits = WIND_GIMMICKS_SPEC.map((w) => ({
        ...w,
        active: false,
        triggeredThisFlight: false,
        burstTimer: 0
      }));

      // 池のアヒル群の状態（水上着地連鎖で GATHER_AROUND_CAR へ遷移）
      this.pondDucks = [
        { id: 0, homeX: 46, homeZ: -5.5, x: 46, z: -5.5, behavior: 'IDLE_SWIM' },
        { id: 1, homeX: 54, homeZ: 3.8, x: 54, z: 3.8, behavior: 'IDLE_SWIM' },
        { id: 2, homeX: 61, homeZ: -8.2, x: 61, z: -8.2, behavior: 'IDLE_SWIM' },
        { id: 3, homeX: 68, homeZ: 2.2, x: 68, z: 2.2, behavior: 'IDLE_SWIM' },
        { id: 4, homeX: 50, homeZ: -11.5, x: 50, z: -11.5, behavior: 'IDLE_SWIM' },
        { id: 5, homeX: 64, homeZ: -2.0, x: 64, z: -2.0, behavior: 'IDLE_SWIM' }
      ];

      // 巨大ケーキろうそく点火状態（ゾーン4到達で true）
      this.cakeCandlesLit = false;

      // 直近の連鎖イベントログ（検証および演出駆動用）
      this.chainLog = [];

      // 車両状態
      this.car = {
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        pitchRad: 0,
        yawRad: 0,
        rollRad: 0,
        trackS: -PULL_SPEC.restSlopeOffsetMeters,
        pullMeters: 0,
        aimLateral: 0,
        flightTime: 0,
        flightProfile: 'BALLISTIC',
        flightMode: 'GROUNDED',
        logicalStatus: 'WAITING_ON_SLOPE',
        swimRingInflated: false,
        fizzleHaloVisible: false,
        buoyancyActive: false,
        midairTapCount: 0,
        maxMidairTaps: 3,
        windBoostCount: 0,
        bounceCount: 0,
        bounceFootprintsPlaced: 0
      };

      this._placeCarAtStartRest();
    }

    getStageSpec() {
      return STAGE_SPECS[this.stage];
    }

    _placeCarAtStartRest() {
      const spec = this.getStageSpec();
      this.car.trackS = -PULL_SPEC.restSlopeOffsetMeters;
      const pt = evaluateRampAndSlopeTrack(this.stage, this.car.trackS);
      this.car.x = pt.x;
      this.car.y = pt.y + 0.42;
      this.car.z = 0;
      this.car.vx = 0;
      this.car.vy = 0;
      this.car.vz = 0;
      this.car.pitchRad = pt.pitchRad;
      this.car.yawRad = 0;
      this.car.rollRad = 0;
      this.car.pullMeters = 0;
      this.car.aimLateral = 0;
      this.car.flightTime = 0;
      this.car.flightMode = 'GROUNDED';
      this.car.logicalStatus = 'WAITING_ON_SLOPE';
      this.car.swimRingInflated = false;
      this.car.fizzleHaloVisible = false;
      this.car.buoyancyActive = false;
      this.car.midairTapCount = 0;
      this.car.windBoostCount = 0;
      this.car.bounceCount = 0;
      this.car.bounceFootprintsPlaced = 0;

      // アヒルを通常遊泳へ戻す
      this.pondDucks.forEach((d) => {
        d.behavior = 'IDLE_SWIM';
      });
      this.windUnits.forEach((w) => {
        w.active = spec.windEnabled;
        w.triggeredThisFlight = false;
      });
      this._recomputeFlightProfile();
    }

    _recomputeFlightProfile() {
      if (this.equippedPartIds.length === 0) {
        this.car.flightProfile = 'BALLISTIC';
        return;
      }
      const hasWing = this.equippedPartIds.includes('wings_bird') || this.equippedPartIds.includes('wings_gold');
      const hasJet = this.equippedPartIds.includes('rocket_mini') || this.equippedPartIds.includes('star_jet') || this.equippedPartIds.includes('rocket_twin');
      if (hasWing && hasJet) {
        this.car.flightProfile = 'JET_GLIDER';
      } else if (hasWing) {
        this.car.flightProfile = 'WING_GLIDER';
      } else if (hasJet) {
        this.car.flightProfile = 'ROCKET_BOOSTER';
      } else {
        this.car.flightProfile = 'FLOAT_ASSIST';
      }
    }

    getNextAvailableActions() {
      if (this.phase === 'READY_AT_START') {
        const actions = ['DRAG_CAR_PULL'];
        if (this.stage >= 2) actions.push('TOGGLE_WORKBENCH_PART');
        return actions;
      }
      if (this.phase === 'FLYING') {
        return this.car.midairTapCount < this.car.maxMidairTaps ? ['TAP_MIDAIR_BOOST'] : [];
      }
      if (this.phase === 'TERMINAL') {
        if (this.terminalStateId === TERMINAL_STATES.FIZZLE_SHORT) {
          const actions = ['DRAG_CAR_PULL'];
          if (this.stage >= 2) actions.push('TOGGLE_WORKBENCH_PART');
          return actions;
        }
        if (this.terminalStateId === TERMINAL_STATES.TURF_BOUNCE_LANDED) {
          return ['RETURN_BY_BALLOON', 'TAP_CAR_HONK_HOP'];
        }
        if (this.terminalStateId === TERMINAL_STATES.WATER_FLOAT_LANDED) {
          return ['RETURN_BY_BALLOON', 'TAP_CAR_WATER_SPLASH'];
        }
        if (this.terminalStateId === TERMINAL_STATES.CAKE_FIESTA_LANDED) {
          return ['RETURN_BY_BALLOON', 'TAP_CAR_CAKE_FIREWORKS'];
        }
      }
      return [];
    }

    // パーツ着脱（要素A: 作業台パーツ選択 → 要素B: 車体スロット構成と空力プロファイル変化）
    togglePart(partId) {
      if (this.phase !== 'READY_AT_START' && this.terminalStateId !== TERMINAL_STATES.FIZZLE_SHORT) {
        return { changed: false, reason: 'NOT_AT_START' };
      }
      const spec = this.getStageSpec();
      if (spec.slotCount === 0) {
        return { changed: false, reason: 'NO_SLOTS_IN_STAGE_1' };
      }
      if (!this.unlockedPartIds.includes(partId)) {
        return { changed: false, reason: 'PART_LOCKED' };
      }

      const existingIdx = this.equippedPartIds.indexOf(partId);
      if (existingIdx >= 0) {
        this.equippedPartIds.splice(existingIdx, 1);
        this._recomputeFlightProfile();
        this.chainLog.push({
          chain: 'PART_TO_AERODYNAMICS',
          stepA: `UNEQUIP:${partId}`,
          stepB: `CAR_PROFILE:${this.car.flightProfile}`,
          equippedCount: this.equippedPartIds.length
        });
        return { changed: true, attached: false, equippedCount: this.equippedPartIds.length };
      }

      let displacedPartId = null;
      if (this.equippedPartIds.length >= spec.slotCount) {
        displacedPartId = this.equippedPartIds.shift();
      }
      this.equippedPartIds.push(partId);
      this._recomputeFlightProfile();
      this.chainLog.push({
        chain: 'PART_TO_AERODYNAMICS',
        stepA: `EQUIP:${partId}`,
        stepB: `CAR_PROFILE:${this.car.flightProfile}`,
        displacedPartId,
        equippedCount: this.equippedPartIds.length
      });
      return {
        changed: true,
        attached: true,
        displacedPartId,
        slotIndex: this.equippedPartIds.length - 1,
        equippedCount: this.equippedPartIds.length
      };
    }

    // ドラッグ中のリアルタイム引き量更新
    setPullInput(rawPullMeters, rawLateralAim) {
      if (this.phase !== 'READY_AT_START' && this.phase !== 'PULLING' && this.terminalStateId !== TERMINAL_STATES.FIZZLE_SHORT) {
        return;
      }
      this.phase = 'PULLING';
      this.terminalStateId = null;
      this.car.fizzleHaloVisible = false;

      const clampedPull = Math.max(PULL_SPEC.minDragMeters, Math.min(PULL_SPEC.maxDragMeters, Number(rawPullMeters) || 0));
      const clampedAim = Math.max(-1.0, Math.min(1.0, Number(rawLateralAim) || 0));
      this.car.pullMeters = clampedPull;
      this.car.aimLateral = clampedAim;

      const spec = this.getStageSpec();
      const maxUpSlope = spec.slopeLength - 0.8;
      const targetS = -Math.max(0.8, Math.min(maxUpSlope, PULL_SPEC.restSlopeOffsetMeters + clampedPull));
      this.car.trackS = targetS;
      const pt = evaluateRampAndSlopeTrack(this.stage, targetS);
      this.car.x = pt.x;
      this.car.y = pt.y + 0.42;
      this.car.z = clampedAim * (spec.rampWidth * 0.28);
      this.car.pitchRad = pt.pitchRad;
      this.car.logicalStatus = 'STRETCHING_SLING';
    }

    // 指を離した瞬間の入力評価（引数なし開始トリガー禁止：pullMeters と aimLateral を条件分岐式で直接評価）
    releasePullAndLaunch(explicitPullMeters, explicitLateralAim) {
      if (typeof explicitPullMeters === 'number') {
        this.setPullInput(explicitPullMeters, typeof explicitLateralAim === 'number' ? explicitLateralAim : 0);
      }
      const pull = this.car.pullMeters;
      const aim = this.car.aimLateral;

      // 【排他分岐1：自動補正を行わない目標不成立状態 STATE_FIZZLE_SHORT】
      // 逆方向押し出しまたは引き量不足 (pull < 0.45m) の場合、自動補正せず坂の途中でぷすぷす停止する
      if (pull < PULL_SPEC.launchThresholdMeters) {
        this.phase = 'ROLLING_SLOPE';
        this.car.fizzleMode = true;
        this.car.rollSpeed = 2.4 + Math.max(0, pull) * 2.0;
        this.car.fizzleStopS = -1.15; // 谷底・ジャンプ台手前で停止
        this.car.logicalStatus = 'ROLLING_WEAK';
        return { launched: false, fizzling: true, evaluatedPullMeters: pull };
      }

      // 十分な引き量 (pull >= 0.45m) → 坂道を加速滑走してジャンプ台へ突入
      const spec = this.getStageSpec();
      const equippedSpecs = this.equippedPartIds
        .map((id) => PART_SPECS.find((p) => p.id === id))
        .filter(Boolean);

      // Stageごとの坂道位置エネルギー＋ゴム引き初速＋パーツボーナス
      const stageBaseSpeed = this.stage === 1 ? 11.7 : this.stage === 2 ? 15.2 : 18.8;
      const pullGain = this.stage === 1
        ? (1.92 * pull + 0.065 * pull * pull)
        : this.stage === 2
          ? (2.05 * pull + 0.07 * pull * pull)
          : (2.2 * pull + 0.075 * pull * pull);
      const partLaunchBonus = equippedSpecs.reduce((acc, p) => acc + (p.launchBonusV || 0), 0);

      this.car.fizzleMode = false;
      this.car.targetLaunchSpeed = stageBaseSpeed + pullGain + partLaunchBonus;
      this.car.rollSpeed = Math.max(6.0, this.car.targetLaunchSpeed * 0.55);
      this.car.aimLateral = aim;
      this.car.midairTapCount = 0;
      this.car.windBoostCount = 0;
      this.car.bounceCount = 0;
      this.car.bounceFootprintsPlaced = 0;
      this.windUnits.forEach((w) => {
        w.triggeredThisFlight = false;
      });

      this.phase = 'ROLLING_SLOPE';
      this.terminalStateId = null;
      this.car.logicalStatus = 'ACCELERATING_ON_RAMP';
      return {
        launched: true,
        fizzling: false,
        evaluatedPullMeters: pull,
        launchSpeed: this.car.targetLaunchSpeed
      };
    }

    // 飛行中の画面タップによる羽ばたき／ジェットひと伸び
    triggerMidairTapBoost() {
      if (this.phase !== 'FLYING') return false;
      if (this.car.midairTapCount >= this.car.maxMidairTaps) return false;

      this.car.midairTapCount += 1;
      const equippedSpecs = this.equippedPartIds
        .map((id) => PART_SPECS.find((p) => p.id === id))
        .filter(Boolean);

      if (equippedSpecs.length === 0) {
        // 素の車でもコミカルにちょっとホップ
        this.car.vy += 0.95;
        this.car.vx += 0.45;
      } else {
        let addVy = 0;
        let addVx = 0;
        equippedSpecs.forEach((p) => {
          addVy += (p.tapImpulseVy || 0.8) * 0.55;
          addVx += (p.tapImpulseVx || 0.6) * 0.55;
        });
        this.car.vy += Math.min(3.4, addVy);
        this.car.vx += Math.min(2.8, addVx);
      }
      return true;
    }

    // 着地後の車体タップアクション（到達状態ごとに実行可能な操作と挙動が異なる）
    triggerLandedCarAction() {
      if (this.phase !== 'TERMINAL') return { executed: false, action: null };
      if (this.terminalStateId === TERMINAL_STATES.TURF_BOUNCE_LANDED) {
        return { executed: true, action: 'TAP_CAR_HONK_HOP' };
      }
      if (this.terminalStateId === TERMINAL_STATES.WATER_FLOAT_LANDED) {
        return { executed: true, action: 'TAP_CAR_WATER_SPLASH' };
      }
      if (this.terminalStateId === TERMINAL_STATES.CAKE_FIESTA_LANDED) {
        return { executed: true, action: 'TAP_CAR_CAKE_FIREWORKS' };
      }
      return { executed: false, action: null };
    }

    // 風船帰還操作（着地成立状態からのみ実行可能。空振り停止状態では無効）
    returnToStart() {
      if (this.phase !== 'TERMINAL' || this.terminalStateId === TERMINAL_STATES.FIZZLE_SHORT) {
        return false;
      }
      this.phase = 'READY_AT_START';
      this.terminalStateId = null;
      this._placeCarAtStartRest();
      return true;
    }

    // 物理ステップ更新（固定刻みシミュレーション対応）
    step(dt) {
      const clampedDt = Math.min(0.033, Math.max(0.001, dt));
      const events = [];

      if (this.phase === 'ROLLING_SLOPE') {
        this._stepRollingOnTrack(clampedDt, events);
      } else if (this.phase === 'FLYING') {
        this._stepFlying(clampedDt, events);
      } else if (this.phase === 'BOUNCING') {
        this._stepBouncing(clampedDt, events);
      } else if (this.phase === 'TERMINAL' && this.car.buoyancyActive) {
        this.car.flightTime += clampedDt;
        const surfY = getTerrainSurfaceHeight(this.car.x, this.car.z);
        this.car.y = surfY + 0.42 + Math.sin(this.car.flightTime * 3.4) * 0.12;
        this.car.rollRad = Math.sin(this.car.flightTime * 2.6) * 0.08;
        this.car.pitchRad = Math.cos(this.car.flightTime * 2.2) * 0.06;
      }

      // アヒル群の遊泳更新（水上着地時は車の周囲へ集まる連鎖状態）
      this._stepPondDucks(clampedDt);

      return events;
    }

    _stepRollingOnTrack(dt, events) {
      const spec = this.getStageSpec();
      if (this.car.fizzleMode) {
        this.car.rollSpeed = Math.max(0, this.car.rollSpeed - 2.6 * dt);
        this.car.trackS += this.car.rollSpeed * dt;
        const pt = evaluateRampAndSlopeTrack(this.stage, this.car.trackS);
        this.car.x = pt.x;
        this.car.y = pt.y + 0.42;
        this.car.pitchRad = pt.pitchRad;

        if (this.car.rollSpeed <= 0.05 || this.car.trackS >= this.car.fizzleStopS) {
          this.phase = 'TERMINAL';
          this.terminalStateId = TERMINAL_STATES.FIZZLE_SHORT;
          this.car.vx = 0;
          this.car.vy = 0;
          this.car.fizzleHaloVisible = true;
          this.car.swimRingInflated = false;
          this.car.buoyancyActive = false;
          this.car.logicalStatus = 'FIZZLED_ON_SLOPE';
          events.push({
            type: 'TERMINAL_REACHED',
            terminalStateId: this.terminalStateId,
            landingX: this.car.x
          });
        }
        return;
      }

      // 通常加速してジャンプ台先端 (trackS = spec.rampLength) まで駆け上がる
      this.car.rollSpeed = Math.min(
        this.car.targetLaunchSpeed,
        this.car.rollSpeed + 26.0 * dt
      );
      this.car.trackS += this.car.rollSpeed * dt;

      if (this.car.trackS < spec.rampLength) {
        const pt = evaluateRampAndSlopeTrack(this.stage, this.car.trackS);
        this.car.x = pt.x;
        this.car.y = pt.y + 0.42;
        this.car.pitchRad = pt.pitchRad;
        return;
      }

      // ジャンプ台先端 (X = 0, Y = rampTipHeight) から離陸！
      const launchRad = (spec.launchAngleDeg * Math.PI) / 180;
      const v0 = this.car.targetLaunchSpeed;
      const equippedSpecs = this.equippedPartIds
        .map((id) => PART_SPECS.find((p) => p.id === id))
        .filter(Boolean);
      const springPop = equippedSpecs.reduce((s, p) => s + (p.lipPopVy || 0), 0);

      this.car.x = 0.0;
      this.car.y = spec.rampTipHeight + 0.42;
      this.car.vx = v0 * Math.cos(launchRad);
      this.car.vy = v0 * Math.sin(launchRad) + springPop;
      this.car.vz = this.car.aimLateral * 3.2;
      this.car.pitchRad = launchRad;
      this.car.flightTime = 0;
      this.car.flightMode = equippedSpecs.length > 0 ? 'POWERED_FLIGHT' : 'FREE_ARC';
      this.car.logicalStatus = 'AIRBORNE';
      this.phase = 'FLYING';

      events.push({
        type: 'TAKEOFF',
        v0,
        launchAngleDeg: spec.launchAngleDeg
      });
    }

    _stepFlying(dt, events) {
      this.car.flightTime += dt;
      const equippedSpecs = this.equippedPartIds
        .map((id) => PART_SPECS.find((p) => p.id === id))
        .filter(Boolean);

      // 装着パーツによる揚力（有効重力低減）と推力加算
      let gravityScale = 1.0;
      let ax = 0;
      let ay = 0;
      equippedSpecs.forEach((p) => {
        gravityScale *= p.gravityMult;
        if (this.car.flightTime <= p.thrustDuration) {
          ax += p.thrustAx;
          ay += p.thrustAy;
        }
      });
      // 複数パーツ装着時の過飽和を防ぐ穏やかな減衰下限
      gravityScale = Math.max(0.54, gravityScale);

      // 空気抵抗（終端速度の安定化とゾーン4内168m手前への自然な収束）
      const airDragX = -0.0022 * this.car.vx * Math.abs(this.car.vx);
      const gravity = -9.8 * gravityScale;

      this.car.vx = Math.max(3.5, this.car.vx + (ax + airDragX) * dt);
      this.car.vy += (gravity + ay) * dt;

      this.car.x += this.car.vx * dt;
      this.car.y += this.car.vy * dt;
      this.car.z += this.car.vz * dt;

      // 左右の風船クッション柵で安全にぽよんと内側へバウンド
      if (Math.abs(this.car.z) > FIELD_SPEC.safeHalfZ) {
        this.car.z = Math.sign(this.car.z) * FIELD_SPEC.safeHalfZ;
        this.car.vz = -this.car.vz * 0.6;
      }

      // ゾーン4終端クッション壁（167m地点）で安全に減速してケーキ広場に着地
      if (this.car.x > 166.5) {
        this.car.x = 166.5;
        this.car.vx *= 0.25;
      }

      // 【連鎖1：第3段階の風ファン＆上昇気流リングとの空間交差判定 → リング発火 → 車体ブースト状態遷移】
      if (this.getStageSpec().windEnabled) {
        for (let i = 0; i < this.windUnits.length; i++) {
          const w = this.windUnits[i];
          if (!w.active || w.triggeredThisFlight) continue;
          const dx = Math.abs(this.car.x - w.x);
          const dyz = Math.hypot(this.car.y - w.y, this.car.z - w.z);
          if (dx <= w.captureHalfX && dyz <= w.captureRadiusYZ) {
            w.triggeredThisFlight = true;
            w.burstTimer = 1.2;
            this.car.vx += w.boostVx;
            this.car.vy = Math.max(this.car.vy + w.boostVy, w.boostVy + 1.4);
            // リング中心高さへやさしく吸い寄せる気流ガイド
            this.car.y += (w.y - this.car.y) * 0.18;
            this.car.windBoostCount += 1;
            this.car.flightMode = 'UPDRAFT_BOOSTED';

            this.chainLog.push({
              chain: 'FLIGHT_TO_WINDRING_TO_BOOST',
              stepA: `CAR_AT_X:${this.car.x.toFixed(1)}`,
              stepB: `WIND_TRIGGERED:${w.id}`,
              stepC: `CAR_MODE:${this.car.flightMode}(count=${this.car.windBoostCount})`
            });

            events.push({
              type: 'WIND_BOOST',
              windId: w.id,
              ringIndex: i,
              x: w.x,
              y: w.y
            });
          }
        }
      }

      this.car.pitchRad = Math.atan2(this.car.vy, Math.max(1.0, this.car.vx)) * 0.72;

      // 地面／水面／太鼓橋との接地判定
      const groundY = getTerrainSurfaceHeight(this.car.x, this.car.z) + 0.42;
      if (this.car.x > 1.5 && this.car.y <= groundY && this.car.vy <= 0) {
        this.car.y = groundY;
        const onWater = isWaterSurfaceAt(this.car.x, this.car.z);

        // 初回タッチダウンで足あと1個目
        this._recordSingleFootprint(this.car.x, this.car.z, onWater);
        this.car.bounceFootprintsPlaced = 1;

        if (onWater) {
          // 水面に着水した瞬間、バウンドは小さく水しぶきを上げてぷかぷか状態へ
          this.car.vy = Math.min(2.4, Math.abs(this.car.vy) * 0.24);
          this.car.vx *= 0.46;
        } else {
          this.car.vy = Math.min(4.8, Math.max(1.8, Math.abs(this.car.vy) * 0.36));
          this.car.vx *= 0.54;
        }
        this.car.bounceCount = 1;
        this.phase = 'BOUNCING';
        events.push({
          type: 'TOUCHDOWN_BOUNCE',
          bounceIndex: 1,
          onWater,
          x: this.car.x,
          z: this.car.z
        });
      }
    }

    _stepBouncing(dt, events) {
      this.car.vy += -12.5 * dt;
      this.car.vx = Math.max(0, this.car.vx - 4.2 * dt);
      this.car.x = Math.min(167.0, this.car.x + this.car.vx * dt);
      this.car.y += this.car.vy * dt;
      this.car.z += this.car.vz * 0.4 * dt;
      if (Math.abs(this.car.z) > FIELD_SPEC.safeHalfZ) {
        this.car.z = Math.sign(this.car.z) * FIELD_SPEC.safeHalfZ;
      }

      this.car.pitchRad *= 0.9;

      const groundY = getTerrainSurfaceHeight(this.car.x, this.car.z) + 0.42;
      if (this.car.y <= groundY && this.car.vy <= 0) {
        this.car.y = groundY;
        this.car.bounceCount += 1;
        const onWater = isWaterSurfaceAt(this.car.x, this.car.z);

        if (this.car.bounceFootprintsPlaced < ACCUMULATION_SPEC.footprintsPerLanding) {
          this._recordSingleFootprint(this.car.x, this.car.z, onWater);
          this.car.bounceFootprintsPlaced += 1;
        }

        if (this.car.bounceCount === 2) {
          this.car.vy = onWater ? 1.0 : 1.75;
          this.car.vx *= 0.42;
          events.push({
            type: 'TOUCHDOWN_BOUNCE',
            bounceIndex: 2,
            onWater,
            x: this.car.x,
            z: this.car.z
          });
        } else {
          // 残り足あとを3個ぴったり揃えて着地完了確定！
          while (this.car.bounceFootprintsPlaced < ACCUMULATION_SPEC.footprintsPerLanding) {
            this._recordSingleFootprint(
              this.car.x - (ACCUMULATION_SPEC.footprintsPerLanding - this.car.bounceFootprintsPlaced) * 0.9,
              this.car.z,
              onWater
            );
            this.car.bounceFootprintsPlaced += 1;
          }
          this._finalizeValidLanding(events);
        }
      }
    }

    _getActiveColorIdx() {
      if (this.equippedPartIds.length === 0) return 0;
      const lastId = this.equippedPartIds[this.equippedPartIds.length - 1];
      const p = PART_SPECS.find((item) => item.id === lastId);
      return p ? p.flagColorIdx : 0;
    }

    _recordSingleFootprint(x, z, onWater) {
      const surfY = getTerrainSurfaceHeight(x, z);
      this.footprints.push({
        x,
        y: surfY + 0.03,
        z,
        yawRad: this.car.yawRad,
        onWater,
        colorIdx: this._getActiveColorIdx(),
        jumpIndex: this.validJumpCount + 1
      });
      while (this.footprints.length > ACCUMULATION_SPEC.maxFootprints) {
        this.footprints.shift();
      }
    }

    _finalizeValidLanding(events) {
      const lx = this.car.x;
      const lz = this.car.z;
      const surfY = getTerrainSurfaceHeight(lx, lz);
      const onWater = isWaterSurfaceAt(lx, lz);
      const zoneId = getZoneForX(lx);

      this.car.vx = 0;
      this.car.vy = 0;
      this.car.vz = 0;
      this.car.pitchRad = 0;
      this.car.rollRad = 0;
      this.validJumpCount += 1;

      // 【排他的な到達状態の確定】
      if (onWater) {
        this.terminalStateId = TERMINAL_STATES.WATER_FLOAT_LANDED;
        this.car.logicalStatus = 'FLOATING_ON_WATER';
        this.car.swimRingInflated = true;
        this.car.buoyancyActive = true;
        // 【連鎖3：池への着水 → 浮き輪展開 → アヒル群が車へ寄ってくる状態へ遷移】
        this.pondDucks.forEach((d) => {
          d.behavior = 'GATHER_AROUND_CAR';
        });
        this.chainLog.push({
          chain: 'POND_IMPACT_TO_SWIMRING_TO_DUCKS',
          stepA: `WATER_LANDING_X:${lx.toFixed(1)}`,
          stepB: 'CAR_SWIM_RING:INFLATED',
          stepC: 'POND_DUCKS:GATHER_AROUND_CAR'
        });
      } else if (lx >= 115.0) {
        this.terminalStateId = TERMINAL_STATES.CAKE_FIESTA_LANDED;
        this.car.logicalStatus = 'FIESTA_AT_CAKE_PLAZA';
        this.car.swimRingInflated = false;
        this.car.buoyancyActive = false;
        this.cakeCandlesLit = true;
        this.chainLog.push({
          chain: 'CAKE_PLAZA_ARRIVAL_TO_CANDLES',
          stepA: `CAKE_LANDING_X:${lx.toFixed(1)}`,
          stepB: 'GIANT_CAKE_CANDLES:LIT',
          stepC: 'FIESTA_FIREWORKS:READY'
        });
      } else {
        this.terminalStateId = TERMINAL_STATES.TURF_BOUNCE_LANDED;
        this.car.logicalStatus = 'LANDED_ON_TURF';
        this.car.swimRingInflated = false;
        this.car.buoyancyActive = false;
      }

      this.phase = 'TERMINAL';

      // 【蓄積2：着地旗の建立（最大30本）と最長記録の金色王冠大旗（4.5m）更新】
      const isNewRecord = lx > this.recordDistanceX;
      if (isNewRecord) {
        this.recordDistanceX = lx;
        this.flags.forEach((f) => {
          f.isRecordCrown = false;
          f.height = ACCUMULATION_SPEC.normalFlagHeight;
        });
      }

      const newFlag = {
        uid: this.nextFlagUid++,
        x: lx,
        y: surfY,
        z: lz + (lz >= 0 ? -1.25 : 1.25),
        onWater,
        colorIdx: this._getActiveColorIdx(),
        isRecordCrown: isNewRecord,
        height: isNewRecord
          ? ACCUMULATION_SPEC.recordCrownFlagHeight
          : ACCUMULATION_SPEC.normalFlagHeight,
        zoneId
      };
      this.flags.push(newFlag);

      // 30本を超えた場合、最長記録旗（isRecordCrown）以外の最も古い通常旗から整理
      while (this.flags.length > ACCUMULATION_SPEC.maxFlags) {
        const idxToRemove = this.flags.findIndex((f) => !f.isRecordCrown);
        if (idxToRemove >= 0) {
          this.flags.splice(idxToRemove, 1);
        } else {
          this.flags.shift();
        }
      }

      // 【連鎖2：ジャンプ回数・到達ゾーン・装着数 → パーツ順次解放 ＆ 段階1→2→3進化】
      const prevStage = this.stage;
      let stageUpgraded = false;
      const newlyUnlockedParts = [];

      if (this.stage === 1) {
        this.queuedPreUnlockCount += 1;
        if (this.validJumpCount >= 2) {
          this.stage = 2;
          stageUpgraded = true;
          // 第2段階開始と同時に3種類解放し、次のジャンプで4種類目も解放
          this._unlockPartsUpToCount(3, newlyUnlockedParts);
        }
      } else if (this.stage === 2) {
        this._unlockPartsUpToCount(Math.min(4, this.unlockedPartIds.length + 1), newlyUnlockedParts);
        const reachedStage3BySkill = this.equippedPartIds.length >= 3 && lx >= 75.0;
        const reachedStage3ByCount = this.validJumpCount >= 5;
        if (reachedStage3BySkill || reachedStage3ByCount) {
          this.stage = 3;
          stageUpgraded = true;
          // 第3段階突入時に上位パーツを一気に解放（計6種類→ジャンプごとに8種類全開放）
          this._unlockPartsUpToCount(Math.max(6, this.unlockedPartIds.length + 2), newlyUnlockedParts);
          this.windUnits.forEach((w) => {
            w.active = true;
          });
        }
      } else if (this.stage === 3) {
        this._unlockPartsUpToCount(Math.min(8, this.unlockedPartIds.length + 1), newlyUnlockedParts);
      }

      if (stageUpgraded) {
        this.chainLog.push({
          chain: 'LANDING_TO_FLAG_TO_STAGE_EVOLUTION',
          stepA: `VALID_JUMP_${this.validJumpCount}_AT_${lx.toFixed(1)}m`,
          stepB: `FLAGS_ACCUMULATED:${this.flags.length}`,
          stepC: `STAGE_UPGRADED:${prevStage}->${this.stage}`
        });
      }

      events.push({
        type: 'TERMINAL_REACHED',
        terminalStateId: this.terminalStateId,
        landingX: lx,
        landingZ: lz,
        zoneId,
        onWater,
        isNewRecord,
        flag: newFlag,
        stageUpgraded,
        newStage: this.stage,
        newlyUnlockedParts
      });
    }

    _unlockPartsUpToCount(targetCount, outAdded) {
      const cap = Math.min(PART_SPECS.length, targetCount);
      for (let i = 0; i < cap; i++) {
        const pid = PART_SPECS[i].id;
        if (!this.unlockedPartIds.includes(pid)) {
          this.unlockedPartIds.push(pid);
          if (outAdded) outAdded.push(pid);
        }
      }
    }

    _stepPondDucks(dt) {
      const t = performance.now ? performance.now() * 0.001 : 0;
      this.pondDucks.forEach((d, idx) => {
        if (d.behavior === 'GATHER_AROUND_CAR' && this.terminalStateId === TERMINAL_STATES.WATER_FLOAT_LANDED) {
          const angle = t * 0.9 + (idx / this.pondDucks.length) * Math.PI * 2;
          const targetX = Math.max(39.5, Math.min(73.5, this.car.x + Math.cos(angle) * 3.1));
          const targetZ = Math.max(-14.5, Math.min(7.5, this.car.z + Math.sin(angle) * 3.1));
          d.x += (targetX - d.x) * Math.min(1, dt * 1.9);
          d.z += (targetZ - d.z) * Math.min(1, dt * 1.9);
        } else {
          const targetX = d.homeX + Math.sin(t * 0.6 + idx * 1.3) * 1.6;
          const targetZ = d.homeZ + Math.cos(t * 0.5 + idx * 1.7) * 1.4;
          d.x += (targetX - d.x) * Math.min(1, dt * 1.2);
          d.z += (targetZ - d.z) * Math.min(1, dt * 1.2);
        }
      });
    }

    // 入力から着地（または空振り停止）まで同期高速実行するヘルパー（テスト・検証用）
    simulateJumpToTerminal(pullMeters, lateralAim, midairTaps) {
      this.setPullInput(pullMeters, lateralAim || 0);
      this.releasePullAndLaunch();
      let steps = 0;
      const tapFrames = midairTaps ? [22, 48, 74].slice(0, midairTaps) : [];
      let flyFrame = 0;
      const collectedEvents = [];

      while (this.phase !== 'TERMINAL' && steps < 2400) {
        if (this.phase === 'FLYING') {
          flyFrame += 1;
          if (tapFrames.includes(flyFrame)) {
            this.triggerMidairTapBoost();
          }
        }
        const ev = this.step(1 / 60);
        if (ev.length) collectedEvents.push(...ev);
        steps += 1;
      }

      return {
        terminalStateId: this.terminalStateId,
        landingX: Number(this.car.x.toFixed(2)),
        landingZ: Number(this.car.z.toFixed(2)),
        carLogicalStatus: this.car.logicalStatus,
        swimRingInflated: this.car.swimRingInflated,
        fizzleHaloVisible: this.car.fizzleHaloVisible,
        buoyancyActive: this.car.buoyancyActive,
        cakeCandlesLit: this.cakeCandlesLit,
        flagsCount: this.flags.length,
        footprintsCount: this.footprints.length,
        nextActions: this.getNextAvailableActions(),
        stage: this.stage,
        windBoostCount: this.car.windBoostCount,
        events: collectedEvents
      };
    }
  }

  return {
    CAR_SPEC,
    FIELD_SPEC,
    PULL_SPEC,
    STAGE_SPECS,
    WIND_GIMMICKS_SPEC,
    PART_SPECS,
    ACCUMULATION_SPEC,
    TERMINAL_STATES,
    evaluateRampAndSlopeTrack,
    getZoneForX,
    isWaterSurfaceAt,
    getTerrainSurfaceHeight,
    JumpGameEngine
  };
});
