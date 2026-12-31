(function (global) {
  'use strict';

  var CONSTANTS = {
    TOTAL_GATES: 10,
    TOTAL_STAGES: 4,
    TOTAL_TEACHERS: 8,
    MAX_BACKPACK_CREDITS: 25,
    MAX_DUST_STAGE: 8,
    HEAD_DUST_BALLS_AT_MAX: 3,
    KUSUDAMA_TOTAL: 3,
    GYM_MAT_LAYERS: 5,
    LOSS_BROOM_TEACHERS: 2,
    TRIUMPH_TOSS_COUNT: 3,
    TRIUMPH_FIREWORK_COUNT: 3,
    WIN_DUST_PAT_COUNT: 2,

    SHOULDER_W: 0.78,
    CORRIDOR_HALF_W: 2.45,
    STUDENT_RADIUS: 0.34,
    BASE_STAGE1_DIST: 12.0,
    END_STAGE_OFFSET: 13.0,

    REF_DRAG_PX: 230.0,
    MIN_VALID_DRAG_PX: 8.0,
    MAX_STEER_RAD: 0.50,

    // 5歳児が気持ちよく連続成功でき、かつオーバーラン・手前停止も明確に分かれる停止判定帯
    THRESHOLD_STOP_HALF_DEPTH: 1.95,
    SURESURE_CORE_HALF_DEPTH: 1.15,
    DOOR_EDGE_GRAZE_MARGIN: 0.32,

    TEACHER_STARTLE_DIST: 3.7,

    FACE_SERIOUS_MIN: 6,
    FACE_SMILE_MIN: 12,

    ENDING_WIN_MIN: 6,
    ENDING_TRIUMPH_MIN: 12
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function buildCorridorSpec() {
    var gates = [];
    var waxStrips = [];
    var teachers = [];
    var zCursor = 0;
    var teacherIdCounter = 0;

    for (var i = 0; i < CONSTANTS.TOTAL_GATES; i++) {
      var gateNum = i + 1;
      var stage = 1;
      var segDist = CONSTANTS.BASE_STAGE1_DIST;
      var openMultStart = 4.0;
      var openMultMin = 4.0;
      var teacherCount = 0;
      var waxCount = 0;

      if (gateNum <= 2) {
        stage = 1;
        segDist = CONSTANTS.BASE_STAGE1_DIST * 1.0; // 12.0
        openMultStart = 4.0;
        openMultMin = 4.0;
        waxCount = 0;
        teacherCount = 0;
      } else if (gateNum <= 5) {
        stage = 2;
        segDist = CONSTANTS.BASE_STAGE1_DIST * 2.0; // 24.0
        openMultStart = 3.4;
        openMultMin = 2.5;
        waxCount = 1;
        teacherCount = 0;
      } else if (gateNum <= 8) {
        stage = 3;
        segDist = CONSTANTS.BASE_STAGE1_DIST * 2.0; // 24.0
        openMultStart = 2.6;
        openMultMin = 1.5;
        waxCount = 1;
        teacherCount = 1;
      } else {
        stage = 4;
        segDist = CONSTANTS.BASE_STAGE1_DIST * 3.0; // 36.0
        openMultStart = 2.4;
        openMultMin = 1.2;
        waxCount = 2;
        teacherCount = (gateNum === 9) ? 2 : 3;
      }

      var segStartZ = zCursor;
      var gateZ = zCursor - segDist;

      var gateWaxIds = [];
      if (waxCount === 1) {
        var wz = segStartZ - segDist * 0.48;
        waxStrips.push({
          id: waxStrips.length,
          gateIndex: i,
          zCenter: wz,
          halfLength: 3.1,
          boostSpeed: 4.85
        });
        gateWaxIds.push(waxStrips.length - 1);
      } else if (waxCount === 2) {
        var wz1 = segStartZ - segDist * 0.36;
        var wz2 = segStartZ - segDist * 0.68;
        waxStrips.push({
          id: waxStrips.length,
          gateIndex: i,
          zCenter: wz1,
          halfLength: 3.2,
          boostSpeed: 4.80
        });
        gateWaxIds.push(waxStrips.length - 1);
        waxStrips.push({
          id: waxStrips.length,
          gateIndex: i,
          zCenter: wz2,
          halfLength: 3.2,
          boostSpeed: 4.95
        });
        gateWaxIds.push(waxStrips.length - 1);
      }

      var gateTeacherIds = [];
      for (var t = 0; t < teacherCount; t++) {
        var side = 1;
        if (teacherCount === 1) {
          side = (i % 2 === 0) ? 1 : -1;
        } else if (teacherCount === 2) {
          side = (t === 0) ? -1 : 1;
        } else {
          side = (t < 2) ? -1 : 1;
        }
        var rankOnSide = (teacherCount === 3 && t === 1) ? 1 : 0;
        teachers.push({
          id: teacherIdCounter++,
          gateIndex: i,
          side: side,
          rankOnSide: rankOnSide,
          state: 'IDLE_SWAY',
          startled: false,
          dusty: false,
          swayPhase: i * 1.1 + t * 0.8
        });
        gateTeacherIds.push(teacherIdCounter - 1);
      }

      gates.push({
        index: i,
        gateNumber: gateNum,
        stage: stage,
        segStartZ: segStartZ,
        z: gateZ,
        segDist: segDist,
        openWidthStart: openMultStart * CONSTANTS.SHOULDER_W,
        openWidthMin: openMultMin * CONSTANTS.SHOULDER_W,
        currentGapWidth: openMultStart * CONSTANTS.SHOULDER_W,
        targetGapWidth: openMultStart * CONSTANTS.SHOULDER_W,
        status: 'OPEN',
        waxIds: gateWaxIds,
        teacherIds: gateTeacherIds,
        isGrandDoor: gateNum === 10,
        floatingCreditsRemaining: 2
      });

      zCursor = gateZ;
    }

    return {
      gates: gates,
      waxStrips: waxStrips,
      teachers: teachers,
      endStageZ: zCursor - CONSTANTS.END_STAGE_OFFSET
    };
  }

  function getFaceStateForCredits(credits) {
    if (credits >= CONSTANTS.FACE_SMILE_MIN) return 'BEAMING_SMILE';
    if (credits >= CONSTANTS.FACE_SERIOUS_MIN) return 'FOCUSED_SERIOUS';
    return 'PALE_ANXIOUS';
  }

  function getAuraStateForStreak(streak) {
    if (streak >= 3) return 'GOLDEN_DUST_AURA';
    if (streak === 2) return 'WHITE_WIND_AURA';
    return 'NONE';
  }

  function createGameSimulation() {
    var worldSpec = buildCorridorSpec();

    var state = {
      phase: 'READY',
      reachedStateId: 'STATE_INITIAL_READY',
      activeGateIndex: 0,
      gates: worldSpec.gates,
      waxStrips: worldSpec.waxStrips,
      teachers: worldSpec.teachers,
      endStageZ: worldSpec.endStageZ,

      student: {
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        yaw: 0,
        pose: 'CROUCH_READY',
        isBraking: false,
        brakeUsedThisSlide: false,
        wallBouncesThisSlide: 0,
        waxCrossedThisSlide: {},
        slideStartZ: 0,
        minStopZ: 0,
        grazedFirstGateIndex: -1,
        credits: 0,
        backpackVisibleCredits: 0,
        dustStage: 1,
        headDustBalls: 0,
        faceState: 'PALE_ANXIOUS',
        suresureStreak: 0,
        auraState: 'NONE'
      },

      aim: {
        active: false,
        dragPx: 0,
        angleRad: 0,
        power: 0
      },

      lastSlideReport: null,
      events: [],
      ending: {
        type: 'NONE',
        kusudamaOpenedCount: 0,
        tossCount: 0,
        dustFireworksCount: 0,
        allTeachersDusty: false,
        dustPatCount: 0,
        bigGoldenCapPlaced: false,
        matStackPlunged: false,
        broomTeachersActive: 0,
        readyForReplayTap: false,
        progressSteps: 0
      }
    };

    function emit(type, payload) {
      state.events.push({ type: type, payload: payload || {} });
    }

    function reset() {
      var fresh = buildCorridorSpec();
      state.phase = 'READY';
      state.reachedStateId = 'STATE_INITIAL_READY';
      state.activeGateIndex = 0;
      state.gates = fresh.gates;
      state.waxStrips = fresh.waxStrips;
      state.teachers = fresh.teachers;
      state.endStageZ = fresh.endStageZ;

      state.student.x = 0;
      state.student.z = 0;
      state.student.vx = 0;
      state.student.vz = 0;
      state.student.yaw = 0;
      state.student.pose = 'CROUCH_READY';
      state.student.isBraking = false;
      state.student.brakeUsedThisSlide = false;
      state.student.wallBouncesThisSlide = 0;
      state.student.waxCrossedThisSlide = {};
      state.student.slideStartZ = 0;
      state.student.minStopZ = 0;
      state.student.grazedFirstGateIndex = -1;
      state.student.credits = 0;
      state.student.backpackVisibleCredits = 0;
      state.student.dustStage = 1;
      state.student.headDustBalls = 0;
      state.student.faceState = 'PALE_ANXIOUS';
      state.student.suresureStreak = 0;
      state.student.auraState = 'NONE';

      state.aim.active = false;
      state.aim.dragPx = 0;
      state.aim.angleRad = 0;
      state.aim.power = 0;

      state.lastSlideReport = null;
      state.events = [];
      state.ending = {
        type: 'NONE',
        kusudamaOpenedCount: 0,
        tossCount: 0,
        dustFireworksCount: 0,
        allTeachersDusty: false,
        dustPatCount: 0,
        bigGoldenCapPlaced: false,
        matStackPlunged: false,
        broomTeachersActive: 0,
        readyForReplayTap: false,
        progressSteps: 0
      };
      emit('RESET');
    }

    function computeAimFromDrag(dx, dy) {
      var distPx = Math.sqrt(dx * dx + dy * dy);
      if (distPx < CONSTANTS.MIN_VALID_DRAG_PX) {
        return { valid: false, dragPx: distPx, power: 0, angleRad: 0 };
      }
      var power = clamp(distPx / CONSTANTS.REF_DRAG_PX, 0.06, 1.0);
      var lateralInput = (dy > 10) ? -dx : dx;
      var angleRatio = clamp(lateralInput / Math.max(48, distPx), -1, 1);
      var angleRad = angleRatio * CONSTANTS.MAX_STEER_RAD;
      return {
        valid: true,
        dragPx: distPx,
        power: power,
        angleRad: angleRad
      };
    }

    function updateAim(dx, dy) {
      if (state.phase !== 'READY' && state.phase !== 'AIMING') return null;
      var a = computeAimFromDrag(dx, dy);
      state.aim.active = a.valid;
      state.aim.dragPx = a.dragPx;
      state.aim.power = a.power;
      state.aim.angleRad = a.angleRad;
      state.phase = a.valid ? 'AIMING' : 'READY';
      state.student.pose = a.valid ? 'COILED_AIM' : 'CROUCH_READY';
      state.student.yaw = a.valid ? -a.angleRad * 0.65 : 0;
      return a;
    }

    function addCredits(amount, sourceGateIndex, reason) {
      if (amount <= 0) return;
      state.student.credits += amount;
      state.student.backpackVisibleCredits = Math.min(
        CONSTANTS.MAX_BACKPACK_CREDITS,
        state.student.credits
      );
      var prevFace = state.student.faceState;
      state.student.faceState = getFaceStateForCredits(state.student.credits);
      emit('CREDITS_GAINED', {
        amount: amount,
        totalCredits: state.student.credits,
        backpackVisibleCredits: state.student.backpackVisibleCredits,
        gateIndex: sourceGateIndex,
        reason: reason,
        faceChanged: prevFace !== state.student.faceState,
        faceState: state.student.faceState
      });
    }

    function advanceUniformDust(deltaStages, reason) {
      var prev = state.student.dustStage;
      state.student.dustStage = clamp(prev + deltaStages, 1, CONSTANTS.MAX_DUST_STAGE);
      state.student.headDustBalls = (state.student.dustStage >= CONSTANTS.MAX_DUST_STAGE)
        ? CONSTANTS.HEAD_DUST_BALLS_AT_MAX
        : 0;
      emit('UNIFORM_DUST_CHANGED', {
        prevStage: prev,
        dustStage: state.student.dustStage,
        headDustBalls: state.student.headDustBalls,
        reason: reason
      });
    }

    function launchFromDrag(dx, dy) {
      if (state.phase !== 'READY' && state.phase !== 'AIMING') return false;
      var aim = computeAimFromDrag(dx, dy);
      if (!aim.valid) {
        state.phase = 'READY';
        state.aim.active = false;
        state.student.pose = 'CROUCH_READY';
        return false;
      }
      return launchWithParams(aim.dragPx, aim.angleRad);
    }

    function launchWithParams(dragPx, angleRad) {
      if (state.phase !== 'READY' && state.phase !== 'AIMING') return false;
      if (dragPx < CONSTANTS.MIN_VALID_DRAG_PX) return false;

      var power = clamp(dragPx / CONSTANTS.REF_DRAG_PX, 0.06, 1.0);
      var clampedAngle = clamp(angleRad, -CONSTANTS.MAX_STEER_RAD, CONSTANTS.MAX_STEER_RAD);

      var currentGate = state.gates[state.activeGateIndex];
      var refSegDist = currentGate ? currentGate.segDist : CONSTANTS.BASE_STAGE1_DIST;

      var guaranteedMinAdvance = (refSegDist / 3.0) + 0.55;

      var BASE_DECEL = 14.0;
      var dryPlannedDist = 4.45 + Math.pow(power, 1.50) * 20.25;
      var effectiveMinDist = Math.max(dryPlannedDist, guaranteedMinAdvance);

      var launchSpeed = Math.sqrt(2.0 * BASE_DECEL * effectiveMinDist);
      var forwardCos = Math.cos(clampedAngle);
      var vz = -launchSpeed * Math.max(0.84, forwardCos);
      var vx = launchSpeed * Math.sin(clampedAngle) * 0.92;

      state.phase = 'SLIDING';
      state.aim.active = false;
      state.aim.dragPx = dragPx;
      state.aim.power = power;
      state.aim.angleRad = clampedAngle;

      state.student.slideStartZ = state.student.z;
      state.student.minStopZ = Math.max(
        state.endStageZ,
        state.student.z - guaranteedMinAdvance
      );
      state.student.vx = vx;
      state.student.vz = vz;
      state.student.yaw = -clampedAngle * 0.7;
      state.student.pose = 'SLIDING';
      state.student.isBraking = false;
      state.student.brakeUsedThisSlide = false;
      state.student.wallBouncesThisSlide = 0;
      state.student.waxCrossedThisSlide = {};
      state.student.grazedFirstGateIndex = -1;

      emit('SLIDE_LAUNCH', {
        dragPx: dragPx,
        power: power,
        angleRad: clampedAngle,
        guaranteedMinAdvance: guaranteedMinAdvance,
        activeGateIndex: state.activeGateIndex
      });
      return true;
    }

    function handleTap() {
      if (state.phase === 'SLIDING') {
        if (!state.student.isBraking) {
          state.student.isBraking = true;
          state.student.brakeUsedThisSlide = true;
          state.student.pose = 'BRAKE_SPREAD';
          emit('BRAKE_TAP', { z: state.student.z, x: state.student.x });
          return 'BRAKE_APPLIED';
        }
        return 'ALREADY_BRAKING';
      }
      if (state.phase === 'ENDING' && state.ending.readyForReplayTap) {
        reset();
        return 'REPLAY_RESET';
      }
      return 'IGNORED';
    }

    function updateGatesAndTeachers(stepScale) {
      var s = state.student;
      for (var i = state.activeGateIndex; i < state.gates.length; i++) {
        var g = state.gates[i];
        if (g.status !== 'OPEN') continue;

        var distToGate = s.z - g.z;
        if (g.stage === 1) {
          g.targetGapWidth = g.openWidthStart;
          g.currentGapWidth = g.openWidthStart;
        } else if (g.stage === 2) {
          var progress = clamp((g.segStartZ - s.z) / g.segDist, 0, 1);
          g.targetGapWidth = g.openWidthStart - (g.openWidthStart - g.openWidthMin) * progress;
          g.currentGapWidth += (g.targetGapWidth - g.currentGapWidth) * clamp(0.18 * stepScale, 0, 1);
        } else {
          var anyStartled = false;
          for (var ti = 0; ti < g.teacherIds.length; ti++) {
            var teacher = state.teachers[g.teacherIds[ti]];
            teacher.swayPhase += 0.06 * stepScale;
            if (distToGate <= CONSTANTS.TEACHER_STARTLE_DIST && distToGate > -1.8) {
              if (!teacher.startled) {
                teacher.startled = true;
                teacher.state = 'STARTLED';
                emit('TEACHER_STARTLED', {
                  teacherId: teacher.id,
                  gateIndex: g.index,
                  studentZ: s.z
                });
              }
              anyStartled = true;
            } else if (!teacher.startled) {
              if (state.phase === 'SLIDING' && i === state.activeGateIndex && distToGate < g.segDist * 1.15) {
                teacher.state = 'CLOSING_DOOR';
              } else {
                teacher.state = 'IDLE_SWAY';
              }
            }
          }

          if (anyStartled) {
            g.targetGapWidth = Math.max(g.openWidthMin, g.currentGapWidth);
          } else if (state.phase === 'SLIDING' && i <= state.activeGateIndex + 1 && distToGate < g.segDist * 1.05) {
            var closeRatio = clamp(1.0 - (distToGate - CONSTANTS.TEACHER_STARTLE_DIST) / (g.segDist * 0.78), 0, 1);
            g.targetGapWidth = g.openWidthStart - (g.openWidthStart - g.openWidthMin) * closeRatio;
          } else {
            var sway = 0.5 + 0.5 * Math.sin(state.teachers[g.teacherIds[0]].swayPhase);
            g.targetGapWidth = g.openWidthMin + (g.openWidthStart - g.openWidthMin) * (0.45 + 0.55 * sway);
          }
          g.currentGapWidth += (g.targetGapWidth - g.currentGapWidth) * clamp(0.16 * stepScale, 0, 1);
        }
      }
    }

    function triggerCorridorEnding() {
      state.phase = 'ENDING';
      state.student.vx = 0;
      state.student.vz = 0;
      state.student.x = 0;
      state.student.z = state.endStageZ;

      var c = state.student.credits;
      var maxDust = (state.student.dustStage >= CONSTANTS.MAX_DUST_STAGE);

      if (c >= CONSTANTS.ENDING_TRIUMPH_MIN) {
        state.ending.type = 'ENDING_TRIUMPH';
        state.ending.kusudamaOpenedCount = CONSTANTS.KUSUDAMA_TOTAL;
        state.ending.tossCount = CONSTANTS.TRIUMPH_TOSS_COUNT;
        state.ending.dustFireworksCount = maxDust ? CONSTANTS.TRIUMPH_FIREWORK_COUNT : 0;
        state.ending.allTeachersDusty = maxDust;
        state.student.pose = 'TOSSED_AIR';
        state.reachedStateId = maxDust
          ? 'STATE_ENDING_TRIUMPH_DUST_FIREWORKS'
          : 'STATE_ENDING_TRIUMPH';
        for (var t = 0; t < state.teachers.length; t++) {
          state.teachers[t].state = 'CELEBRATE_TOSS';
          state.teachers[t].dusty = maxDust;
        }
      } else if (c >= CONSTANTS.ENDING_WIN_MIN) {
        state.ending.type = 'ENDING_WIN';
        state.ending.kusudamaOpenedCount = 1;
        state.ending.dustPatCount = CONSTANTS.WIN_DUST_PAT_COUNT;
        state.ending.bigGoldenCapPlaced = true;
        state.student.pose = 'PAT_DUST';
        state.reachedStateId = 'STATE_ENDING_WIN';
        if (state.teachers.length > 0) {
          state.teachers[0].state = 'BESTOW_GOLDEN_CAP';
        }
      } else {
        state.ending.type = 'ENDING_MAT_CRASH';
        state.ending.kusudamaOpenedCount = 0;
        state.ending.matStackPlunged = true;
        state.ending.broomTeachersActive = CONSTANTS.LOSS_BROOM_TEACHERS;
        state.student.pose = 'MAT_STUCK';
        state.reachedStateId = 'STATE_ENDING_LOSS_MAT_CRASH';
        for (var b = 0; b < Math.min(2, state.teachers.length); b++) {
          state.teachers[b].state = 'BROOM_SWEEP';
        }
      }

      state.ending.progressSteps = 0;
      state.ending.readyForReplayTap = false;
      emit('CORRIDOR_ENDING', {
        endingType: state.ending.type,
        credits: c,
        dustStage: state.student.dustStage,
        ending: state.ending
      });
    }

    function finalizeSlideStop() {
      var s = state.student;
      s.vx = 0;
      s.vz = 0;
      s.isBraking = false;

      var totalSlidDist = Math.abs(s.slideStartZ - s.z);
      var usedWaxCount = Object.keys(s.waxCrossedThisSlide).length;
      var outcome = 'OUTCOME_SHORT_STOP';
      var gainedCredits = 0;

      if (s.grazedFirstGateIndex >= 0) {
        var firstIdx = s.grazedFirstGateIndex;
        var firstGate = state.gates[firstIdx];
        var secondIdx = firstIdx + 1;
        var secondGate = (secondIdx < state.gates.length) ? state.gates[secondIdx] : null;

        if (
          secondGate &&
          secondGate.status === 'OPEN' &&
          Math.abs(s.z - secondGate.z) <= CONSTANTS.THRESHOLD_STOP_HALF_DEPTH &&
          Math.abs(s.x) <= secondGate.currentGapWidth * 0.5 + 0.12
        ) {
          outcome = 'OUTCOME_TWO_GATE_CHAIN';
          firstGate.status = 'CLEARED_CHAIN';
          firstGate.floatingCreditsRemaining = 0;
          secondGate.status = 'CLEARED_CHAIN';
          secondGate.floatingCreditsRemaining = 0;

          s.suresureStreak += 2;
          s.auraState = getAuraStateForStreak(s.suresureStreak);
          gainedCredits = 5;
          addCredits(5, secondIdx, 'TWO_GATE_CHAIN');
          advanceUniformDust(2, 'TWO_GATE_LONG_SLIDE');

          state.activeGateIndex = secondIdx + 1;
          s.z = secondGate.z - 0.35;
          state.reachedStateId = 'STATE_TWO_GATE_CHAIN';
          emit('GATE_OUTCOME', {
            outcome: outcome,
            firstGateIndex: firstIdx,
            secondGateIndex: secondIdx,
            creditsGained: 5,
            streak: s.suresureStreak,
            auraState: s.auraState
          });
        } else {
          outcome = 'OUTCOME_OVERRUN';
          firstGate.status = 'SLAMMED_SHUT';
          firstGate.currentGapWidth = 0.04;
          s.suresureStreak = 0;
          s.auraState = 'NONE';
          advanceUniformDust(2, 'OVERRUN_SLIDE');

          state.activeGateIndex = firstIdx + 1;
          while (
            state.activeGateIndex < state.gates.length &&
            s.z < state.gates[state.activeGateIndex].z - CONSTANTS.THRESHOLD_STOP_HALF_DEPTH
          ) {
            var skipped = state.gates[state.activeGateIndex];
            skipped.status = 'SLAMMED_SHUT';
            skipped.currentGapWidth = 0.04;
            state.activeGateIndex++;
          }
          state.reachedStateId = 'STATE_OVERRUN_MISSED';
          emit('GATE_OUTCOME', {
            outcome: outcome,
            gateIndex: firstIdx,
            creditsGained: 0,
            streak: 0
          });
        }
      } else if (state.activeGateIndex < state.gates.length) {
        var gate = state.gates[state.activeGateIndex];
        var dz = s.z - gate.z;

        if (dz > CONSTANTS.THRESHOLD_STOP_HALF_DEPTH) {
          outcome = 'OUTCOME_SHORT_STOP';
          var dustGainShort = (usedWaxCount > 0 || totalSlidDist > 16.0) ? 2 : 1;
          advanceUniformDust(dustGainShort, 'SHORT_STOP_SLIDE');
          state.reachedStateId = 'STATE_SHORT_STOP';
          emit('GATE_OUTCOME', {
            outcome: outcome,
            gateIndex: gate.index,
            creditsGained: 0,
            remainingDist: dz
          });
        } else if (Math.abs(dz) <= CONSTANTS.THRESHOLD_STOP_HALF_DEPTH) {
          var halfGap = gate.currentGapWidth * 0.5;
          var distFromDoorEdge = halfGap - Math.abs(s.x);
          var isNarrowDoorway = (gate.currentGapWidth <= CONSTANTS.SHOULDER_W * 1.65);
          var isThresholdCore = (Math.abs(dz) <= CONSTANTS.SURESURE_CORE_HALF_DEPTH);
          var isDoorEdgeGraze = (distFromDoorEdge <= CONSTANTS.DOOR_EDGE_GRAZE_MARGIN);

          if (isNarrowDoorway || isThresholdCore || isDoorEdgeGraze) {
            outcome = 'OUTCOME_SURESURE';
            var hadGoldenAura = (s.auraState === 'GOLDEN_DUST_AURA');
            s.suresureStreak += 1;
            s.auraState = getAuraStateForStreak(s.suresureStreak);
            var isNowGoldenAura = (s.auraState === 'GOLDEN_DUST_AURA');
            gainedCredits = (hadGoldenAura || isNowGoldenAura) ? 3 : 2;

            gate.status = 'CLEARED_SURESURE';
            gate.floatingCreditsRemaining = 0;
            addCredits(gainedCredits, gate.index, 'SURESURE_SLIDE');
            var dustGainSure = (usedWaxCount > 0 || totalSlidDist > 16.0) ? 2 : 1;
            advanceUniformDust(dustGainSure, 'SURESURE_SLIDE');

            state.activeGateIndex = gate.index + 1;
            s.z = gate.z - 0.35;
            state.reachedStateId = 'STATE_SURESURE_CLEAR';
            emit('GATE_OUTCOME', {
              outcome: outcome,
              gateIndex: gate.index,
              creditsGained: gainedCredits,
              streak: s.suresureStreak,
              auraState: s.auraState
            });
          } else {
            outcome = 'OUTCOME_NORMAL_PASS';
            s.suresureStreak = 0;
            s.auraState = 'NONE';
            gainedCredits = 1;

            gate.status = 'CLEARED_NORMAL';
            gate.floatingCreditsRemaining = 1;
            addCredits(1, gate.index, 'NORMAL_PASS');
            var dustGainNorm = (usedWaxCount > 0 || totalSlidDist > 16.0) ? 2 : 1;
            advanceUniformDust(dustGainNorm, 'NORMAL_SLIDE');

            state.activeGateIndex = gate.index + 1;
            s.z = gate.z - 0.35;
            state.reachedStateId = 'STATE_NORMAL_PASS';
            emit('GATE_OUTCOME', {
              outcome: outcome,
              gateIndex: gate.index,
              creditsGained: 1,
              streak: 0
            });
          }
        } else {
          outcome = 'OUTCOME_OVERRUN';
          gate.status = 'SLAMMED_SHUT';
          gate.currentGapWidth = 0.04;
          s.suresureStreak = 0;
          s.auraState = 'NONE';
          advanceUniformDust(2, 'OVERRUN_SLIDE');

          state.activeGateIndex = gate.index + 1;
          while (
            state.activeGateIndex < state.gates.length &&
            s.z < state.gates[state.activeGateIndex].z - CONSTANTS.THRESHOLD_STOP_HALF_DEPTH
          ) {
            var extraGate = state.gates[state.activeGateIndex];
            extraGate.status = 'SLAMMED_SHUT';
            extraGate.currentGapWidth = 0.04;
            state.activeGateIndex++;
          }
          state.reachedStateId = 'STATE_OVERRUN_MISSED';
          emit('GATE_OUTCOME', {
            outcome: outcome,
            gateIndex: gate.index,
            creditsGained: 0,
            streak: 0
          });
        }
      }

      state.lastSlideReport = {
        outcome: outcome,
        creditsGained: gainedCredits,
        totalCredits: s.credits,
        dustStage: s.dustStage,
        suresureStreak: s.suresureStreak,
        auraState: s.auraState,
        stoppedZ: s.z,
        stoppedX: s.x,
        activeGateIndex: state.activeGateIndex,
        reachedStateId: state.reachedStateId
      };

      if (state.activeGateIndex >= state.gates.length) {
        triggerCorridorEnding();
      } else {
        state.phase = 'READY';
        s.pose = 'CROUCH_READY';
        s.yaw = 0;
      }
    }

    function step(dt) {
      var clampedDt = clamp(dt, 0.001, 0.05);
      var stepScale = clampedDt * 60.0;

      updateGatesAndTeachers(stepScale);

      if (state.phase === 'ENDING') {
        state.ending.progressSteps += stepScale;
        if (state.ending.progressSteps >= 45 && !state.ending.readyForReplayTap) {
          state.ending.readyForReplayTap = true;
          emit('ENDING_REPLAY_READY', { endingType: state.ending.type });
        }
        return;
      }

      if (state.phase !== 'SLIDING') return;

      var s = state.student;
      var prevZ = s.z;

      var onWax = false;
      for (var w = 0; w < state.waxStrips.length; w++) {
        var ws = state.waxStrips[w];
        if (Math.abs(s.z - ws.zCenter) <= ws.halfLength) {
          onWax = true;
          if (!s.waxCrossedThisSlide[ws.id]) {
            s.waxCrossedThisSlide[ws.id] = true;
            s.vz -= ws.boostSpeed;
            emit('WAX_BOOST', { waxId: ws.id, z: s.z });
          }
          break;
        }
      }

      if (s.auraState === 'GOLDEN_DUST_AURA' && state.activeGateIndex < state.gates.length) {
        var targetGate = state.gates[state.activeGateIndex];
        var distNext = s.z - targetGate.z;
        if (distNext > -1.0 && distNext < 16.0) {
          s.vx += (-s.x * 5.2 - s.vx * 1.4) * clampedDt;
        }
      }

      s.x += s.vx * clampedDt;
      s.z += s.vz * clampedDt;

      var maxX = CONSTANTS.CORRIDOR_HALF_W - CONSTANTS.STUDENT_RADIUS;
      if (s.x > maxX) {
        s.x = maxX;
        s.vx = -Math.abs(s.vx) * 0.72 - 0.6;
        s.wallBouncesThisSlide++;
        emit('WALL_BOUNCE', { side: 1, z: s.z });
      } else if (s.x < -maxX) {
        s.x = -maxX;
        s.vx = Math.abs(s.vx) * 0.72 + 0.6;
        s.wallBouncesThisSlide++;
        emit('WALL_BOUNCE', { side: -1, z: s.z });
      }

      var checkIdx = (s.grazedFirstGateIndex >= 0)
        ? s.grazedFirstGateIndex + 1
        : state.activeGateIndex;

      if (checkIdx < state.gates.length) {
        var g = state.gates[checkIdx];
        if (prevZ >= g.z && s.z <= g.z) {
          var halfOpen = g.currentGapWidth * 0.5;
          if (Math.abs(s.x) > halfOpen - 0.08) {
            var speedNow = Math.abs(s.vz);
            s.x = clamp(s.x, -(halfOpen - 0.14), halfOpen - 0.14);
            s.vx = -s.x * 1.8;
            emit('DOOR_FRAME_BUMP', { gateIndex: checkIdx, z: g.z });

            if (speedNow < 8.5 && s.grazedFirstGateIndex < 0) {
              s.z = g.z + 0.45;
              s.vz = -1.2;
            } else {
              s.vz *= 0.72;
            }
          }
        }

        if (
          s.grazedFirstGateIndex < 0 &&
          checkIdx === state.activeGateIndex &&
          s.z < g.z - CONSTANTS.THRESHOLD_STOP_HALF_DEPTH
        ) {
          var clearHalf = g.currentGapWidth * 0.5 + 0.15;
          if (Math.abs(s.x) <= clearHalf) {
            s.grazedFirstGateIndex = checkIdx;
            emit('FIRST_GATE_THROUGH', { gateIndex: checkIdx, speed: Math.abs(s.vz) });
          } else {
            g.status = 'SLAMMED_SHUT';
            g.currentGapWidth = 0.04;
            s.grazedFirstGateIndex = checkIdx;
          }
        }
      }

      var decel = 14.0;
      if (onWax) decel *= 0.28;
      if (s.isBraking) decel *= 3.35;

      var reachedGuaranteedAdvance = (s.z <= s.minStopZ + 0.05);

      var speed = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
      var nextSpeed = Math.max(0, speed - decel * clampedDt);
      if (!reachedGuaranteedAdvance && nextSpeed < 3.6) {
        nextSpeed = 3.6;
      }

      if (speed > 0.0001) {
        var ratio = nextSpeed / speed;
        s.vx *= ratio;
        s.vz *= ratio;
      }
      s.yaw = Math.atan2(s.vx, Math.max(0.5, -s.vz)) * 0.65;

      if (s.z <= state.endStageZ) {
        s.z = state.endStageZ;
        finalizeSlideStop();
        return;
      }

      if (reachedGuaranteedAdvance && nextSpeed <= 0.25) {
        finalizeSlideStop();
      }
    }

    function runUntilSlideStops(maxSteps) {
      var limit = maxSteps || 900;
      var count = 0;
      while (state.phase === 'SLIDING' && count < limit) {
        step(1 / 60);
        count++;
      }
      return state.lastSlideReport;
    }

    return {
      CONSTANTS: CONSTANTS,
      state: state,
      reset: reset,
      computeAimFromDrag: computeAimFromDrag,
      updateAim: updateAim,
      launchFromDrag: launchFromDrag,
      launchWithParams: launchWithParams,
      handleTap: handleTap,
      step: step,
      runUntilSlideStops: runUntilSlideStops
    };
  }

  function verifyInteractiveStates() {
    var results = [];

    // 1. 最小域ドラッグ入力 (dragPx = 36, angleRad = 0) -> STATE_SHORT_STOP
    var simA = createGameSimulation();
    simA.launchWithParams(36, 0);
    var repA = simA.runUntilSlideStops();
    var case1Pass = (
      repA &&
      repA.reachedStateId === 'STATE_SHORT_STOP' &&
      Math.abs(simA.state.student.z) >= simA.CONSTANTS.BASE_STAGE1_DIST / 3.0 &&
      simA.state.gates[0].status === 'OPEN' &&
      simA.state.activeGateIndex === 0 &&
      simA.state.student.credits === 0 &&
      simA.state.student.dustStage === 2
    );
    results.push({
      inputValue: { dragPx: 36, angleRad: 0 },
      firingCondition: 'dz = (student.z - gate[0].z) > 1.95 && slidDist >= segDist / 3 (4.0)',
      reachedStateId: repA ? repA.reachedStateId : 'ERROR',
      structuralChange: '学生が前進保証距離(>=4.0m)だけ廊下を進んで第1門手前に停止し、第1門はOPEN維持(単位0個)・制服汚れが2段階目へ増加・次回ドラッグは前進後の座標から第1門を再狙い可能',
      passed: case1Pass
    });

    // 2. 中央域ドラッグ入力 (dragPx = 120, angleRad = 0) -> STATE_SURESURE_CLEAR (目標成立状態)
    var simB = createGameSimulation();
    simB.launchWithParams(120, 0);
    var repB = simB.runUntilSlideStops();
    var case2Pass = (
      repB &&
      repB.reachedStateId === 'STATE_SURESURE_CLEAR' &&
      simB.state.gates[0].status === 'CLEARED_SURESURE' &&
      simB.state.activeGateIndex === 1 &&
      simB.state.student.credits === 2 &&
      simB.state.student.backpackVisibleCredits === 2 &&
      simB.state.student.suresureStreak === 1
    );
    results.push({
      inputValue: { dragPx: 120, angleRad: 0 },
      firingCondition: '|student.z - gate[0].z| <= 1.15 (SURESURE_CORE_HALF_DEPTH)',
      reachedStateId: repB ? repB.reachedStateId : 'ERROR',
      structuralChange: '第1門敷居中央帯にすれすれ停止してCLEARED_SURESUREへ遷移、透明カバン内の立体単位オブジェが2個増加、連続すれすれ連鎖カウント=1、操作対象が第2門(activeGateIndex=1)へ遷移',
      passed: case2Pass
    });

    // 3. 強過多ドラッグ入力 (dragPx = 184, angleRad = 0) -> STATE_OVERRUN_MISSED (自動補正なし目標不成立状態)
    var simC = createGameSimulation();
    simC.launchWithParams(184, 0);
    var repC = simC.runUntilSlideStops();
    var case3Pass = (
      repC &&
      repC.reachedStateId === 'STATE_OVERRUN_MISSED' &&
      simC.state.gates[0].status === 'SLAMMED_SHUT' &&
      simC.state.activeGateIndex === 1 &&
      simC.state.student.credits === 0 &&
      simC.state.student.dustStage === 3
    );
    results.push({
      inputValue: { dragPx: 184, angleRad: 0 },
      firingCondition: 'student.z < gate[0].z - 1.95 && |student.z - gate[1].z| > 1.95',
      reachedStateId: repC ? repC.reachedStateId : 'ERROR',
      structuralChange: '勢い過多で第1門を素通りし引き戸がSLAMMED_SHUT(物理閉鎖・単位0個取り逃し・自動救済なし)、制服汚れが一気に+2段階(段階3)へ進行し、第2門手前へ到達',
      passed: case3Pass
    });

    // 二門抜き連鎖検証 (dragPx = 226, angleRad = 0) -> STATE_TWO_GATE_CHAIN (+5個)
    var simD = createGameSimulation();
    simD.launchWithParams(226, 0);
    var repD = simD.runUntilSlideStops();
    var chainPass = (
      repD &&
      repD.reachedStateId === 'STATE_TWO_GATE_CHAIN' &&
      simD.state.student.credits === 5 &&
      simD.state.activeGateIndex === 2
    );

    // 第3段階(6門目)での2段階状態伝播検証
    var simProp = createGameSimulation();
    simProp.state.activeGateIndex = 5;
    simProp.state.student.z = simProp.state.gates[5].segStartZ;
    var initialGap6 = simProp.state.gates[5].currentGapWidth;
    simProp.launchWithParams(145, 0);
    var teacher6 = simProp.state.teachers[simProp.state.gates[5].teacherIds[0]];
    var sawClosing = false;
    var sawStartled = false;
    for (var st = 0; st < 600 && simProp.state.phase === 'SLIDING'; st++) {
      simProp.step(1 / 60);
      if (teacher6.state === 'CLOSING_DOOR') sawClosing = true;
      if (teacher6.startled && teacher6.state === 'STARTLED') sawStartled = true;
    }
    var narrowedGap6 = simProp.state.gates[5].currentGapWidth < initialGap6 - 0.25;
    var propagationPass = sawClosing && sawStartled && narrowedGap6;

    var allPassed = case1Pass && case2Pass && case3Pass && chainPass && propagationPass;
    if (!allPassed) {
      throw new Error(
        'Interactive state verification failed: ' +
        JSON.stringify({ results: results, chainPass: chainPass, propagationPass: propagationPass })
      );
    }

    return {
      allPassed: allPassed,
      cases: results,
      twoGateChainVerified: chainPass,
      multiEntityPropagationVerified: propagationPass
    };
  }

  global.SuresureSimulation = {
    CONSTANTS: CONSTANTS,
    createGameSimulation: createGameSimulation,
    verifyInteractiveStates: verifyInteractiveStates
  };
  global.__verifyInteractiveStates = verifyInteractiveStates;
})(typeof window !== 'undefined' ? window : globalThis);
