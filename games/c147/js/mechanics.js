/**
 * 『でこぼこみちの いしなおし』(Dekoboko Michi 3D)
 * Core Mechanics, Exact 3-Stage Volume Specification & State-Propagation Engine
 * Works in both Browser (window.DekobokoMechanics) and Node.js (module.exports) for deterministic verification.
 */
(function (root) {
  'use strict';

  var ROAD_WIDTH = 2.40;          // 道幅 2.4 m
  var ROAD_HALF_WIDTH = 1.20;     // 中心から縁石内側まで ±1.20 m
  var SECTION_DEPTH = 1.80;       // 1区画あたり奥行 1.8 m
  var TOTAL_SECTIONS = 8;         // 全8区画 = 全長 14.4 m

  // 核の指示文どおりの石サイズ定義 (単位: m)
  var STONE_SPECS = {
    SMALL:  { id: 'SMALL',  w: 0.35, d: 0.35, h: 0.14 },
    MEDIUM: { id: 'MEDIUM', w: 0.50, d: 0.40, h: 0.18 },
    LARGE:  { id: 'LARGE',  w: 0.70, d: 0.50, h: 0.22 },
    XLARGE: { id: 'XLARGE', w: 0.90, d: 0.60, h: 0.25 }
  };

  // 排他的到達状態定数
  var STONE_STATES = {
    RAISED_CROOKED:          'STATE_RAISED_CROOKED',          // 初期の浮いて傾いた古い石
    DRAGGING_OLD:            'STATE_DRAGGING_OLD',            // 古い石をドラッグ中
    SLIP_BACK_CROOKED:       'STATE_SLIP_BACK_CROOKED',       // 引き抜き距離不足による空振り戻り（自動進行なし）
    EXTRACTED_STACKED:       'STATE_EXTRACTED_STACKED',       // 古い石が抜けて脇の山に積まれた状態
    SUPPLY_READY:            'STATE_SUPPLY_READY',            // 新しい舗石が穴の脇に用意された状態
    DRAGGING_NEW:            'STATE_DRAGGING_NEW',            // 新しい舗石をドラッグ中
    PROUD_ALIGNED:           'STATE_PROUD_ALIGNED',           // 【目標成立①】穴に仮収まり（置けば必ず少しそろう）
    RIM_PERCHED_MISPLACED:   'STATE_RIM_PERCHED_MISPLACED',   // 【目標不成立①・自動補正なし】舗装縁に乗り上げ傾いた制約違反状態
    OFFROAD_TURF_DROPPED:    'STATE_OFFROAD_TURF_DROPPED',    // 【目標不成立②・自動補正なし】道外の芝生へ落下した状態
    FLUSH_LOCKED:            'STATE_FLUSH_LOCKED'             // 【最終目標成立】周囲と段差0cmで面一にそろった状態
  };

  // 全3段階・8区画・計37個の舗石レイアウト（核の指示文の数値を100%反映、全37個グローバル重なりゼロ保証）
  var SECTION_BLUEPRINTS = [
    // === 第1段階：小さな段差（2区画・計6個：35×35×14cm, 浮き+4〜6cm, 傾き3〜6度, 仮置き+2.5cm, 1〜2回タップ） ===
    {
      sectionIndex: 0, stage: 1, proudHeight: 0.025,
      stones: [
        { type: 'SMALL', x: -0.52, localZ:  0.44, lift: 0.044, tiltDeg: 3.6, tiltAxisAngle: 0.4,  taps: 1, under: 'SAND' },
        { type: 'SMALL', x:  0.48, localZ:  0.02, lift: 0.056, tiltDeg: 5.4, tiltAxisAngle: 1.9,  taps: 2, under: 'SAND' },
        { type: 'SMALL', x: -0.22, localZ: -0.46, lift: 0.052, tiltDeg: 4.8, tiltAxisAngle: -1.1, taps: 2, under: 'SAND' }
      ]
    },
    {
      sectionIndex: 1, stage: 1, proudHeight: 0.025,
      stones: [
        { type: 'SMALL', x:  0.54, localZ:  0.48, lift: 0.042, tiltDeg: 3.4, tiltAxisAngle: 2.3,  taps: 1, under: 'SAND' },
        { type: 'SMALL', x: -0.50, localZ:  0.00, lift: 0.058, tiltDeg: 5.8, tiltAxisAngle: -0.6, taps: 2, under: 'SAND' },
        { type: 'SMALL', x:  0.24, localZ: -0.48, lift: 0.050, tiltDeg: 4.5, tiltAxisAngle: 1.1,  taps: 2, under: 'SAND' }
      ]
    },

    // === 第2段階：石が大きく数が増える（3区画・計14個：中型8個＋大型6個） ===
    {
      sectionIndex: 2, stage: 2, proudHeight: 0.040,
      stones: [
        { type: 'MEDIUM', x: -0.54, localZ:  0.46, lift: 0.076, tiltDeg:  7.2, tiltAxisAngle: 0.5,  taps: 2, under: 'PEBBLES' },
        { type: 'LARGE',  x:  0.52, localZ:  0.44, lift: 0.098, tiltDeg: 10.4, tiltAxisAngle: 2.1,  taps: 3, under: 'PEBBLES' },
        { type: 'LARGE',  x: -0.48, localZ: -0.42, lift: 0.106, tiltDeg: 11.2, tiltAxisAngle: -1.4, taps: 3, under: 'PEBBLES' },
        { type: 'MEDIUM', x:  0.54, localZ: -0.44, lift: 0.084, tiltDeg:  8.5, tiltAxisAngle: 0.9,  taps: 2, under: 'PEBBLES' }
      ]
    },
    {
      sectionIndex: 3, stage: 2, proudHeight: 0.040,
      stones: [
        { type: 'MEDIUM', x: -0.56, localZ:  0.56, lift: 0.074, tiltDeg:  6.8, tiltAxisAngle: 1.2,  taps: 2, under: 'PEBBLES' },
        { type: 'LARGE',  x:  0.50, localZ:  0.52, lift: 0.102, tiltDeg: 10.8, tiltAxisAngle: -0.8, taps: 3, under: 'PEBBLES' },
        { type: 'MEDIUM', x: -0.46, localZ:  0.00, lift: 0.088, tiltDeg:  8.9, tiltAxisAngle: 2.6,  taps: 2, under: 'PEBBLES' },
        { type: 'MEDIUM', x:  0.56, localZ: -0.06, lift: 0.082, tiltDeg:  7.8, tiltAxisAngle: -2.0, taps: 2, under: 'PEBBLES' },
        { type: 'LARGE',  x: -0.10, localZ: -0.56, lift: 0.108, tiltDeg: 11.6, tiltAxisAngle: 0.4,  taps: 3, under: 'PEBBLES' }
      ]
    },
    {
      sectionIndex: 4, stage: 2, proudHeight: 0.040,
      stones: [
        { type: 'LARGE',  x: -0.50, localZ:  0.54, lift: 0.104, tiltDeg: 11.0, tiltAxisAngle: -1.3, taps: 3, under: 'PEBBLES' },
        { type: 'MEDIUM', x:  0.56, localZ:  0.56, lift: 0.078, tiltDeg:  7.5, tiltAxisAngle: 0.7,  taps: 2, under: 'PEBBLES' },
        { type: 'MEDIUM', x: -0.56, localZ: -0.02, lift: 0.086, tiltDeg:  8.6, tiltAxisAngle: 1.8,  taps: 2, under: 'PEBBLES' },
        { type: 'LARGE',  x:  0.48, localZ: -0.04, lift: 0.110, tiltDeg: 11.8, tiltAxisAngle: -0.5, taps: 3, under: 'PEBBLES' },
        { type: 'MEDIUM', x: -0.06, localZ: -0.58, lift: 0.090, tiltDeg:  9.2, tiltAxisAngle: 2.4,  taps: 2, under: 'PEBBLES' }
      ]
    },

    // === 第3段階：水やコミカルな虫が出てくる（3区画・計17個：中型6個＋大型7個＋特大4個） ===
    {
      sectionIndex: 5, stage: 3, proudHeight: 0.045,
      stones: [
        { type: 'XLARGE', x: -0.52, localZ:  0.54, lift: 0.128, tiltDeg: 13.4, tiltAxisAngle: 0.6,  taps: 4, under: 'WATER',    wobble: true },
        { type: 'MEDIUM', x:  0.58, localZ:  0.56, lift: 0.088, tiltDeg:  9.0, tiltAxisAngle: -1.7, taps: 2, under: 'ROLYPOLY', wobble: true },
        { type: 'LARGE',  x:  0.48, localZ:  0.00, lift: 0.112, tiltDeg: 11.6, tiltAxisAngle: 1.4,  taps: 3, under: 'SAND',     wobble: false },
        { type: 'MEDIUM', x: -0.56, localZ: -0.04, lift: 0.094, tiltDeg:  9.8, tiltAxisAngle: 2.3,  taps: 2, under: 'LADYBUG',  wobble: true },
        { type: 'LARGE',  x: -0.52, localZ: -0.58, lift: 0.118, tiltDeg: 12.2, tiltAxisAngle: -0.9, taps: 3, under: 'PEBBLES',  wobble: false }
      ]
    },
    {
      sectionIndex: 6, stage: 3, proudHeight: 0.045,
      stones: [
        { type: 'XLARGE', x: -0.52, localZ:  0.56, lift: 0.136, tiltDeg: 14.2, tiltAxisAngle: -0.7, taps: 4, under: 'WATER',    wobble: true },
        { type: 'LARGE',  x:  0.52, localZ:  0.58, lift: 0.114, tiltDeg: 11.8, tiltAxisAngle: 1.5,  taps: 3, under: 'ROLYPOLY', wobble: true },
        { type: 'MEDIUM', x: -0.56, localZ: -0.02, lift: 0.092, tiltDeg:  9.4, tiltAxisAngle: 2.1,  taps: 2, under: 'SAND',     wobble: false },
        { type: 'MEDIUM', x:  0.56, localZ:  0.03, lift: 0.096, tiltDeg: 10.2, tiltAxisAngle: -1.8, taps: 2, under: 'LADYBUG',  wobble: true },
        { type: 'LARGE',  x: -0.52, localZ: -0.58, lift: 0.120, tiltDeg: 12.6, tiltAxisAngle: 0.8,  taps: 3, under: 'WATER',    wobble: true },
        { type: 'XLARGE', x:  0.52, localZ: -0.54, lift: 0.134, tiltDeg: 13.8, tiltAxisAngle: -1.2, taps: 4, under: 'PEBBLES',  wobble: false }
      ]
    },
    {
      sectionIndex: 7, stage: 3, proudHeight: 0.045,
      stones: [
        { type: 'LARGE',  x: -0.52, localZ:  0.58, lift: 0.116, tiltDeg: 12.0, tiltAxisAngle: 1.1,  taps: 3, under: 'ROLYPOLY', wobble: true },
        { type: 'XLARGE', x:  0.52, localZ:  0.57, lift: 0.138, tiltDeg: 14.5, tiltAxisAngle: -0.6, taps: 4, under: 'WATER',    wobble: true },
        { type: 'MEDIUM', x: -0.56, localZ:  0.02, lift: 0.090, tiltDeg:  8.8, tiltAxisAngle: -2.2, taps: 2, under: 'LADYBUG',  wobble: true },
        { type: 'LARGE',  x:  0.52, localZ: -0.04, lift: 0.118, tiltDeg: 12.4, tiltAxisAngle: 1.9,  taps: 3, under: 'SAND',     wobble: false },
        { type: 'MEDIUM', x: -0.56, localZ: -0.56, lift: 0.095, tiltDeg:  9.6, tiltAxisAngle: 0.4,  taps: 2, under: 'WATER',    wobble: true },
        { type: 'LARGE',  x:  0.48, localZ: -0.60, lift: 0.124, tiltDeg: 13.0, tiltAxisAngle: -1.5, taps: 3, under: 'PEBBLES',  wobble: false }
      ]
    }
  ];

  function computeRoadsidePileSlot(pileIndex, stoneSpec) {
    var side = (pileIndex % 2 === 0) ? -1 : 1;
    var clusterIdx;
    var localInCluster;
    if (pileIndex < 6) {
      clusterIdx = side < 0 ? 0 : 1;
      localInCluster = Math.floor(pileIndex / 2); // 0..2 -> ~36cm
    } else if (pileIndex < 20) {
      var idx2 = pileIndex - 6;
      clusterIdx = 2 + (idx2 % 4);
      localInCluster = Math.floor(idx2 / 4); // 0..3 -> ~61cm
    } else {
      var idx3 = pileIndex - 20;
      clusterIdx = 6 + (idx3 % 4);
      localInCluster = Math.floor(idx3 / 4); // 0..4 -> ~86cm
    }

    var clusterBaseZ = [
      -0.7, -1.1,
      -4.2, -4.6, -6.4, -6.8,
      -9.8, -10.3, -12.0, -12.5
    ][clusterIdx];

    var clusterSide = (clusterIdx % 2 === 0) ? -1 : 1;
    var jitterX = ((pileIndex * 37) % 11 - 5) * 0.014;
    var jitterZ = ((pileIndex * 53) % 11 - 5) * 0.016;
    var baseH = 0.04;
    var stepH = (pileIndex < 6) ? 0.085 : (pileIndex < 20 ? 0.118 : 0.145);
    var yCenter = baseH + stoneSpec.h * 0.5 + localInCluster * stepH;

    return {
      pileIndex: pileIndex,
      clusterIdx: clusterIdx,
      layer: localInCluster,
      x: clusterSide * (ROAD_HALF_WIDTH + 0.64) + jitterX,
      y: yCenter,
      z: clusterBaseZ + jitterZ,
      topHeightM: yCenter + stoneSpec.h * 0.5,
      rotY: ((pileIndex * 47) % 100 / 100 - 0.5) * 0.55,
      rotZ: clusterSide * (((pileIndex * 29) % 7) - 3) * 0.018
    };
  }

  function createGameState() {
    var sections = [];
    var allSockets = [];
    var globalStoneId = 0;

    for (var s = 0; s < SECTION_BLUEPRINTS.length; s++) {
      var bp = SECTION_BLUEPRINTS[s];
      var sectionCenterZ = -s * SECTION_DEPTH;
      var secSockets = [];

      for (var i = 0; i < bp.stones.length; i++) {
        var st = bp.stones[i];
        var spec = STONE_SPECS[st.type];
        var worldZ = sectionCenterZ + st.localZ;
        var supplySide = (st.x <= 0) ? -1 : 1;

        var socket = {
          id: globalStoneId++,
          sectionIndex: s,
          localIndex: i,
          stage: bp.stage,
          type: st.type,
          spec: spec,
          x: st.x,
          z: worldZ,
          localZ: st.localZ,
          initialLift: st.lift,
          initialTiltDeg: st.tiltDeg,
          tiltAxisAngle: st.tiltAxisAngle,
          proudHeight: bp.proudHeight,
          requiredTaps: st.taps,
          tapsRemaining: st.taps,
          tapsPerformed: 0,
          underneathType: st.under,
          ambientWobble: !!st.wobble,

          state: STONE_STATES.RAISED_CROOKED,
          currentLift: st.lift,
          currentTiltRad: st.tiltDeg * Math.PI / 180,

          supplyHomeX: supplySide * (ROAD_HALF_WIDTH + 0.42),
          supplyHomeZ: worldZ + 0.12,
          newStoneX: supplySide * (ROAD_HALF_WIDTH + 0.42),
          newStoneY: 0.09,
          newStoneZ: worldZ + 0.12,
          newStoneRotY: 0,
          newStoneTiltX: 0,
          newStoneTiltZ: 0,

          underneathState: (st.under === 'SAND') ? 'CALM_SAND' : 'HIDDEN_UNDER_OLD_STONE',
          bugEntity: (st.under === 'ROLYPOLY' || st.under === 'LADYBUG') ? {
            species: st.under,
            diameterM: st.under === 'ROLYPOLY' ? 0.08 : 0.07,
            state: 'HIDING',
            inSocketBounds: true,
            x: st.x,
            z: worldZ,
            targetFlowerX: (st.x <= 0 ? -1 : 1) * (ROAD_HALF_WIDTH + 0.84),
            targetFlowerZ: worldZ - 0.22,
            flowerBloomed: false
          } : null,
          waterPool: (st.under === 'WATER') ? {
            state: 'TRAPPED',
            splashHeightM: 0,
            waterLevel: 1.0
          } : null,

          allowedActions: ['DRAG_EXTRACT_OLD'],
          rimHintVisible: false,
          turfMarkerVisible: false,
          pileSlot: null
        };

        secSockets.push(socket);
        allSockets.push(socket);
      }

      sections.push({
        sectionIndex: s,
        stage: bp.stage,
        centerZ: sectionCenterZ,
        zMin: sectionCenterZ - SECTION_DEPTH * 0.5,
        zMax: sectionCenterZ + SECTION_DEPTH * 0.5,
        sockets: secSockets,
        surfaceState: 'UNEVEN_BLOCKED',
        seamWaveTriggered: false,
        lanternState: 'UNLIT',
        garlandState: 'STILL'
      });
    }

    return {
      roadWidthM: ROAD_WIDTH,
      sectionDepthM: SECTION_DEPTH,
      totalSections: TOTAL_SECTIONS,
      activeSectionIndex: 0,
      currentStage: 1,
      sections: sections,
      sockets: allSockets,

      leveledSectionsCount: 0,
      leveledRoadLengthM: 0.0,
      removedOldStonesCount: 0,
      maxOldStonePileHeightM: 0.0,
      oldStonePileSlots: [],

      flowerCart: {
        state: 'WAITING_AT_STEP',
        z: 1.15,
        targetZ: 1.15,
        sectionsTraversed: 0
      },

      allCompleted: false,
      chainLog: []
    };
  }

  function syncAllowedActions(socket) {
    switch (socket.state) {
      case STONE_STATES.RAISED_CROOKED:
      case STONE_STATES.SLIP_BACK_CROOKED:
        socket.allowedActions = ['DRAG_EXTRACT_OLD'];
        break;
      case STONE_STATES.SUPPLY_READY:
        socket.allowedActions = ['DRAG_PLACE_NEW'];
        break;
      case STONE_STATES.RIM_PERCHED_MISPLACED:
        socket.allowedActions = ['DRAG_REPOSITION_FROM_RIM'];
        break;
      case STONE_STATES.OFFROAD_TURF_DROPPED:
        socket.allowedActions = ['DRAG_RETRIEVE_FROM_TURF'];
        break;
      case STONE_STATES.PROUD_ALIGNED:
        socket.allowedActions = ['TAP_TAMP'];
        break;
      case STONE_STATES.FLUSH_LOCKED:
        socket.allowedActions = [];
        break;
      default:
        socket.allowedActions = [];
    }
  }

  function evaluateExtractionDrag(gameState, socketId, input) {
    var socket = gameState.sockets[socketId];
    if (!socket) return { accepted: false, reason: 'INVALID_SOCKET' };
    if (socket.state !== STONE_STATES.RAISED_CROOKED &&
        socket.state !== STONE_STATES.SLIP_BACK_CROOKED &&
        socket.state !== STONE_STATES.DRAGGING_OLD) {
      return { accepted: false, reason: 'WRONG_PHASE', state: socket.state };
    }

    var dx = input.dropWorldX - socket.x;
    var dz = input.dropWorldZ - socket.z;
    var dragDist = Math.hypot(dx, dz);
    var extractThreshold = socket.spec.w * 0.50;

    if (dragDist < extractThreshold) {
      socket.state = STONE_STATES.SLIP_BACK_CROOKED;
      socket.rimHintVisible = false;
      socket.turfMarkerVisible = false;
      syncAllowedActions(socket);
      return {
        accepted: true,
        outcome: 'SLIP_BACK',
        dragDist: dragDist,
        threshold: extractThreshold,
        reachedStateId: socket.state,
        allowedActions: socket.allowedActions.slice()
      };
    }

    var pileIndex = gameState.removedOldStonesCount;
    var sec = gameState.sections[socket.sectionIndex];
    var pileSlot = computeRoadsidePileSlot(pileIndex, socket.spec, sec.centerZ);

    gameState.removedOldStonesCount += 1;
    gameState.oldStonePileSlots.push(pileSlot);
    if (pileSlot.topHeightM > gameState.maxOldStonePileHeightM) {
      gameState.maxOldStonePileHeightM = pileSlot.topHeightM;
    }
    socket.pileSlot = pileSlot;

    var chainEvents = [];
    if (socket.underneathType === 'WATER' && socket.waterPool) {
      socket.underneathState = 'WATER_ERUPTING';
      socket.waterPool.state = 'SPLASHED_OPEN';
      socket.waterPool.splashHeightM = 0.24 + (socket.id % 3) * 0.03;
      chainEvents.push('OLD_STONE_EXTRACTED -> WATER_POOL_SPLASHED');
    } else if ((socket.underneathType === 'ROLYPOLY' || socket.underneathType === 'LADYBUG') && socket.bugEntity) {
      socket.underneathState = 'BUG_STARTLED';
      socket.bugEntity.state = 'STARTLED_SCURRYING';
      chainEvents.push('OLD_STONE_EXTRACTED -> COMICAL_BUG_STARTLED -> SCURRY_TO_FLOWER');
    } else if (socket.underneathType === 'PEBBLES') {
      socket.underneathState = 'PEBBLES_SCATTERED';
      chainEvents.push('OLD_STONE_EXTRACTED -> PEBBLES_ROLLED_ASIDE');
    } else {
      socket.underneathState = 'OPEN_SAND_BED';
    }

    socket.state = STONE_STATES.SUPPLY_READY;
    socket.newStoneX = socket.supplyHomeX;
    socket.newStoneY = 0.09;
    socket.newStoneZ = socket.supplyHomeZ;
    socket.newStoneRotY = 0;
    socket.newStoneTiltX = 0;
    socket.newStoneTiltZ = 0;
    syncAllowedActions(socket);

    chainEvents.push('SOCKET_OPENED -> NEW_STONE_SUPPLY_READY');
    gameState.chainLog.push({ socketId: socket.id, events: chainEvents });

    return {
      accepted: true,
      outcome: 'EXTRACTED_AND_STACKED',
      dragDist: dragDist,
      threshold: extractThreshold,
      pileSlot: pileSlot,
      chainEvents: chainEvents,
      reachedStateId: socket.state,
      allowedActions: socket.allowedActions.slice()
    };
  }

  function evaluatePlacementDrop(gameState, socketId, input) {
    var socket = gameState.sockets[socketId];
    if (!socket) return { accepted: false, reason: 'INVALID_SOCKET' };
    if (socket.state !== STONE_STATES.SUPPLY_READY &&
        socket.state !== STONE_STATES.DRAGGING_NEW &&
        socket.state !== STONE_STATES.RIM_PERCHED_MISPLACED &&
        socket.state !== STONE_STATES.OFFROAD_TURF_DROPPED) {
      return { accepted: false, reason: 'WRONG_PHASE', state: socket.state };
    }

    var dropX = Number(input.dropWorldX);
    var dropZ = Number(input.dropWorldZ);
    var dx = dropX - socket.x;
    var dz = dropZ - socket.z;
    var radialDist = Math.hypot(dx, dz);
    var absX = Math.abs(dropX);

    var snapRadius = socket.spec.w * 1.20;
    var roadBoundaryX = ROAD_HALF_WIDTH + 0.05;

    if (radialDist <= snapRadius) {
      socket.state = STONE_STATES.PROUD_ALIGNED;
      socket.newStoneX = socket.x;
      socket.newStoneZ = socket.z;
      socket.newStoneY = socket.proudHeight;
      socket.newStoneRotY = 0;
      socket.newStoneTiltX = (dz / Math.max(0.2, snapRadius)) * 0.025;
      socket.newStoneTiltZ = -(dx / Math.max(0.2, snapRadius)) * 0.025;
      socket.currentLift = socket.proudHeight;
      socket.rimHintVisible = false;
      socket.turfMarkerVisible = false;

      var chainEvents = [];
      if (socket.bugEntity && socket.bugEntity.inSocketBounds) {
        socket.bugEntity.state = 'BOING_EVACUATED';
        socket.bugEntity.inSocketBounds = false;
        socket.bugEntity.x = socket.bugEntity.targetFlowerX;
        socket.bugEntity.z = socket.bugEntity.targetFlowerZ;
        socket.bugEntity.flowerBloomed = true;
        chainEvents.push('NEW_STONE_SEATED -> BUG_BOING_EVACUATED -> ROADSIDE_FLOWER_BLOOMED');
      }

      syncAllowedActions(socket);
      return {
        accepted: true,
        branch: 'SNAP_ALIGNED',
        radialDist: radialDist,
        snapRadius: snapRadius,
        absX: absX,
        reachedStateId: socket.state,
        rimHintVisible: socket.rimHintVisible,
        turfMarkerVisible: socket.turfMarkerVisible,
        allowedActions: socket.allowedActions.slice(),
        chainEvents: chainEvents
      };
    }

    if (absX > roadBoundaryX) {
      socket.state = STONE_STATES.OFFROAD_TURF_DROPPED;
      socket.newStoneX = Math.max(-2.35, Math.min(2.35, dropX));
      socket.newStoneZ = dropZ;
      socket.newStoneY = 0.055;
      socket.newStoneRotY = (dropX > 0 ? 0.22 : -0.22);
      socket.newStoneTiltX = 0.06;
      socket.newStoneTiltZ = (dropX > 0 ? -0.16 : 0.16);
      socket.rimHintVisible = false;
      socket.turfMarkerVisible = true;
      syncAllowedActions(socket);

      return {
        accepted: true,
        branch: 'OFFROAD_TURF_DROP',
        radialDist: radialDist,
        snapRadius: snapRadius,
        absX: absX,
        reachedStateId: socket.state,
        rimHintVisible: socket.rimHintVisible,
        turfMarkerVisible: socket.turfMarkerVisible,
        allowedActions: socket.allowedActions.slice(),
        chainEvents: []
      };
    }

    socket.state = STONE_STATES.RIM_PERCHED_MISPLACED;
    socket.newStoneX = dropX;
    socket.newStoneZ = dropZ;
    socket.newStoneY = 0.075;
    socket.newStoneRotY = Math.atan2(dz, dx) * 0.18;
    socket.newStoneTiltX = 0.15;
    socket.newStoneTiltZ = (dx >= 0 ? -0.19 : 0.19);
    socket.rimHintVisible = true;
    socket.turfMarkerVisible = false;
    syncAllowedActions(socket);

    return {
      accepted: true,
      branch: 'RIM_PERCHED_FAULT',
      radialDist: radialDist,
      snapRadius: snapRadius,
      absX: absX,
      reachedStateId: socket.state,
      rimHintVisible: socket.rimHintVisible,
      turfMarkerVisible: socket.turfMarkerVisible,
      allowedActions: socket.allowedActions.slice(),
      chainEvents: []
    };
  }

  function evaluateStoneTap(gameState, socketId, input) {
    var socket = gameState.sockets[socketId];
    if (!socket) return { accepted: false, reason: 'INVALID_SOCKET' };

    if (socket.state === STONE_STATES.RIM_PERCHED_MISPLACED ||
        socket.state === STONE_STATES.OFFROAD_TURF_DROPPED) {
      return {
        accepted: false,
        reason: 'CANNOT_TAMP_OUTSIDE_SOCKET',
        reachedStateId: socket.state,
        wobbleFeedback: true,
        allowedActions: socket.allowedActions.slice()
      };
    }

    if (socket.state !== STONE_STATES.PROUD_ALIGNED) {
      return { accepted: false, reason: 'NOT_PROUD_ALIGNED', reachedStateId: socket.state };
    }

    var tapX = (input && typeof input.tapWorldX === 'number') ? input.tapWorldX : socket.x;
    var tapZ = (input && typeof input.tapWorldZ === 'number') ? input.tapWorldZ : socket.z;
    var localTapX = Math.max(-1, Math.min(1, (tapX - socket.x) / (socket.spec.w * 0.5)));
    var localTapZ = Math.max(-1, Math.min(1, (tapZ - socket.z) / (socket.spec.d * 0.5)));

    socket.tapsPerformed += 1;
    socket.tapsRemaining = Math.max(0, socket.requiredTaps - socket.tapsPerformed);

    var chainEvents = [];

    if (socket.tapsRemaining > 0) {
      var ratio = socket.tapsRemaining / socket.requiredTaps;
      socket.currentLift = socket.proudHeight * ratio;
      socket.newStoneY = socket.currentLift;
      socket.newStoneTiltX = localTapZ * 0.03 * ratio;
      socket.newStoneTiltZ = -localTapX * 0.03 * ratio;

      if (socket.waterPool) {
        socket.waterPool.waterLevel = ratio * 0.6;
      }

      return {
        accepted: true,
        completedFlush: false,
        tapsRemaining: socket.tapsRemaining,
        currentLift: socket.currentLift,
        reachedStateId: socket.state,
        allowedActions: socket.allowedActions.slice(),
        chainEvents: chainEvents
      };
    }

    socket.state = STONE_STATES.FLUSH_LOCKED;
    socket.currentLift = 0.0;
    socket.newStoneY = 0.0;
    socket.newStoneTiltX = 0.0;
    socket.newStoneTiltZ = 0.0;
    syncAllowedActions(socket);
    chainEvents.push('STONE_FLUSH_LOCKED');

    if (socket.waterPool) {
      socket.waterPool.state = 'SEAM_SPLASHED_SETTLED';
      socket.waterPool.waterLevel = 0.0;
      chainEvents.push('WATER_SEAM_SPLASH_SETTLED');
    }

    var sec = gameState.sections[socket.sectionIndex];
    var allFlushInSection = true;
    for (var i = 0; i < sec.sockets.length; i++) {
      if (sec.sockets[i].state !== STONE_STATES.FLUSH_LOCKED) {
        allFlushInSection = false;
        break;
      }
    }

    var sectionCompletedNow = false;
    if (allFlushInSection && sec.surfaceState !== 'LEVEL_PASSABLE') {
      sectionCompletedNow = true;
      sec.surfaceState = 'LEVEL_PASSABLE';
      sec.seamWaveTriggered = true;
      chainEvents.push('SECTION_SURFACE_LEVEL_PASSABLE');

      var contiguousLeveled = 0;
      for (var k = 0; k < gameState.sections.length; k++) {
        if (gameState.sections[k].surfaceState === 'LEVEL_PASSABLE') {
          contiguousLeveled += 1;
        }
      }
      gameState.leveledSectionsCount = contiguousLeveled;
      gameState.leveledRoadLengthM = Number((contiguousLeveled * SECTION_DEPTH).toFixed(2));

      if (gameState.flowerCart.sectionsTraversed < contiguousLeveled) {
        gameState.flowerCart.state = 'ROLLING_FORWARD';
        gameState.flowerCart.sectionsTraversed = contiguousLeveled;
        gameState.flowerCart.targetZ = sec.centerZ + 0.15;
        chainEvents.push('FLOWER_CART_ROLLING_ONTO_LEVELED_SECTION');

        sec.lanternState = 'GLOWING_WARM';
        sec.garlandState = 'FLUTTERING_CELEBRATION';
        chainEvents.push('ROADSIDE_LANTERN_GLOWING_WARM_AND_GARLAND_FLUTTERING');
      }

      var nextIdx = -1;
      for (var n = 0; n < gameState.sections.length; n++) {
        if (gameState.sections[n].surfaceState !== 'LEVEL_PASSABLE') {
          nextIdx = n;
          break;
        }
      }
      if (nextIdx >= 0) {
        gameState.activeSectionIndex = nextIdx;
        gameState.currentStage = gameState.sections[nextIdx].stage;
      } else {
        gameState.allCompleted = true;
        gameState.flowerCart.state = 'FINALE_PARADE';
        gameState.flowerCart.targetZ = -(TOTAL_SECTIONS - 1) * SECTION_DEPTH - 0.55;
        chainEvents.push('ALL_8_SECTIONS_14_4M_ROAD_COMPLETED_FINALE');
      }
    }

    gameState.chainLog.push({ socketId: socket.id, events: chainEvents });

    return {
      accepted: true,
      completedFlush: true,
      sectionCompletedNow: sectionCompletedNow,
      tapsRemaining: 0,
      currentLift: 0.0,
      leveledRoadLengthM: gameState.leveledRoadLengthM,
      reachedStateId: socket.state,
      sectionSurfaceState: sec.surfaceState,
      flowerCartState: gameState.flowerCart.state,
      lanternState: sec.lanternState,
      allowedActions: socket.allowedActions.slice(),
      chainEvents: chainEvents
    };
  }

  function validateBlueprintIntegrity() {
    var st = createGameState();
    var stageCounts = { 1: 0, 2: 0, 3: 0 };
    var stageTypeCounts = {
      1: { SMALL: 0, MEDIUM: 0, LARGE: 0, XLARGE: 0 },
      2: { SMALL: 0, MEDIUM: 0, LARGE: 0, XLARGE: 0 },
      3: { SMALL: 0, MEDIUM: 0, LARGE: 0, XLARGE: 0 }
    };
    var overlaps = [];

    for (var i = 0; i < st.sockets.length; i++) {
      var a = st.sockets[i];
      stageCounts[a.stage] += 1;
      stageTypeCounts[a.stage][a.type] += 1;

      if (Math.abs(a.x) + a.spec.w * 0.5 > ROAD_HALF_WIDTH - 0.08) {
        overlaps.push('Roadbound overflow on socket ' + a.id);
      }

      // 全37個をグローバルに総当たりし、区画境界をまたぐ干渉もゼロであることを検証
      for (var j = i + 1; j < st.sockets.length; j++) {
        var b = st.sockets[j];
        var gapX = Math.abs(a.x - b.x) - (a.spec.w + b.spec.w) * 0.5;
        var gapZ = Math.abs(a.z - b.z) - (a.spec.d + b.spec.d) * 0.5;
        if (gapX < 0.05 && gapZ < 0.05) {
          overlaps.push('Overlap between socket ' + a.id + ' and ' + b.id + ' (gapX=' + gapX.toFixed(3) + ', gapZ=' + gapZ.toFixed(3) + ')');
        }
      }
    }

    var exactMatch = (
      st.sockets.length === 37 &&
      stageCounts[1] === 6 &&
      stageCounts[2] === 14 &&
      stageCounts[3] === 17 &&
      stageTypeCounts[1].SMALL === 6 &&
      stageTypeCounts[2].MEDIUM === 8 &&
      stageTypeCounts[2].LARGE === 6 &&
      stageTypeCounts[3].MEDIUM === 6 &&
      stageTypeCounts[3].LARGE === 7 &&
      stageTypeCounts[3].XLARGE === 4 &&
      overlaps.length === 0
    );

    return {
      valid: exactMatch,
      totalStones: st.sockets.length,
      stageCounts: stageCounts,
      stageTypeCounts: stageTypeCounts,
      overlaps: overlaps
    };
  }

  function verifyInteractiveStates() {
    function prepareExtractedState() {
      var gs = createGameState();
      evaluateExtractionDrag(gs, 0, { dropWorldX: -1.17, dropWorldZ: 0.44 });
      return gs;
    }

    var gs1 = prepareExtractedState();
    var input1 = { dropWorldX: -0.44, dropWorldZ: 0.38 };
    var res1 = evaluatePlacementDrop(gs1, 0, input1);

    var gs2 = prepareExtractedState();
    var input2 = { dropWorldX: 0.25, dropWorldZ: 0.44 };
    var res2 = evaluatePlacementDrop(gs2, 0, input2);

    var gs3 = prepareExtractedState();
    var input3 = { dropWorldX: 1.68, dropWorldZ: 0.44 };
    var res3 = evaluatePlacementDrop(gs3, 0, input3);

    var gsChain = createGameState();
    for (var id = 0; id < 3; id++) {
      var sk = gsChain.sockets[id];
      evaluateExtractionDrag(gsChain, id, { dropWorldX: sk.x - 0.8, dropWorldZ: sk.z });
      evaluatePlacementDrop(gsChain, id, { dropWorldX: sk.x + 0.04, dropWorldZ: sk.z - 0.03 });
      while (sk.state !== STONE_STATES.FLUSH_LOCKED) {
        evaluateStoneTap(gsChain, id, { tapWorldX: sk.x, tapWorldZ: sk.z });
      }
    }

    var distinctStates = (
      res1.reachedStateId === STONE_STATES.PROUD_ALIGNED &&
      res2.reachedStateId === STONE_STATES.RIM_PERCHED_MISPLACED &&
      res3.reachedStateId === STONE_STATES.OFFROAD_TURF_DROPPED &&
      res1.reachedStateId !== res2.reachedStateId &&
      res2.reachedStateId !== res3.reachedStateId &&
      res1.reachedStateId !== res3.reachedStateId
    );

    var chainVerified = (
      gsChain.sections[0].surfaceState === 'LEVEL_PASSABLE' &&
      gsChain.flowerCart.state === 'ROLLING_FORWARD' &&
      gsChain.sections[0].lanternState === 'GLOWING_WARM' &&
      gsChain.leveledRoadLengthM === 1.8 &&
      gsChain.removedOldStonesCount === 3
    );

    var blueprintCheck = validateBlueprintIntegrity();

    return {
      passed: Boolean(distinctStates && chainVerified && blueprintCheck.valid),
      blueprintCheck: blueprintCheck,
      cases: [
        {
          caseId: 1,
          input: input1,
          conditionFormula: 'Math.hypot(dropWorldX - (-0.52), dropWorldZ - 0.44) <= 0.35 * 1.20  [d = 0.100m <= 0.420m]',
          reachedStateId: res1.reachedStateId,
          structuralChange: '石が穴に仮収まり(y=+0.025m)し叩き波紋リングが出現。allowedActionsが["TAP_TAMP"]へ切り替わる（目標成立状態）。'
        },
        {
          caseId: 2,
          input: input2,
          conditionFormula: 'd > 0.420m && Math.abs(dropWorldX) <= 1.25  [d = 0.770m > 0.420m, |x| = 0.250m <= 1.250m]',
          reachedStateId: res2.reachedStateId,
          structuralChange: '自動補正を行わず舗装上に傾いて乗り上げ静止(rimHintVisible=true)。TAP_TAMPは禁止され["DRAG_REPOSITION_FROM_RIM"]のみ有効（目標不成立・制約違反）。'
        },
        {
          caseId: 3,
          input: input3,
          conditionFormula: 'Math.abs(dropWorldX) > 1.25  [|x| = 1.680m > 1.250m]',
          reachedStateId: res3.reachedStateId,
          structuralChange: '自動補正を行わず道外の芝生法面に落下静止し芝生凹みマーカー(turfMarkerVisible=true)が出現。allowedActionsは["DRAG_RETRIEVE_FROM_TURF"]のみ（目標不成立・道外落下）。'
        }
      ],
      chainVerification: {
        verified: chainVerified,
        section0SurfaceState: gsChain.sections[0].surfaceState,
        flowerCartState: gsChain.flowerCart.state,
        lanternState: gsChain.sections[0].lanternState,
        leveledRoadLengthM: gsChain.leveledRoadLengthM,
        removedOldStonesCount: gsChain.removedOldStonesCount
      }
    };
  }

  var api = {
    ROAD_WIDTH: ROAD_WIDTH,
    ROAD_HALF_WIDTH: ROAD_HALF_WIDTH,
    SECTION_DEPTH: SECTION_DEPTH,
    TOTAL_SECTIONS: TOTAL_SECTIONS,
    STONE_SPECS: STONE_SPECS,
    STONE_STATES: STONE_STATES,
    SECTION_BLUEPRINTS: SECTION_BLUEPRINTS,
    computeRoadsidePileSlot: computeRoadsidePileSlot,
    createGameState: createGameState,
    evaluateExtractionDrag: evaluateExtractionDrag,
    evaluatePlacementDrop: evaluatePlacementDrop,
    evaluateStoneTap: evaluateStoneTap,
    validateBlueprintIntegrity: validateBlueprintIntegrity,
    verifyInteractiveStates: verifyInteractiveStates
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.DekobokoMechanics = api;
})(typeof window !== 'undefined' ? window : globalThis);
