(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BanquetMechanics = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Exact numerical stage configuration from the core specification
  const STAGE_CONFIGS = [
    {
      stageIndex: 0,
      stageKey: 'SMALL_PARTY',
      groups: 3,
      membersPerGroup: 1,
      totalGuests: 3,
      ballCount: 7,
      prizeReward: 3
    },
    {
      stageIndex: 1,
      stageKey: 'LARGE_PARTY',
      groups: 4,
      membersPerGroup: 2,
      totalGuests: 8,
      ballCount: 9,
      prizeReward: 5
    },
    {
      stageIndex: 2,
      stageKey: 'ALL_STAND_PARTY',
      groups: 5,
      membersPerGroup: 3,
      totalGuests: 15,
      ballCount: 11,
      prizeReward: 8
    },
    {
      stageIndex: 3,
      stageKey: 'GRAND_BANQUET',
      groups: 6,
      membersPerGroup: 4,
      totalGuests: 24,
      ballCount: 13,
      prizeReward: 12
    }
  ];

  // 6 disjoint pairs of motifs so any draw order is 100% deadlock-free
  const GROUP_MOTIF_PAIRS = [
    ['ringo', 'daruma'],
    ['tai', 'taiko'],
    ['cake', 'suzu'],
    ['melon', 'pudding'],
    ['ebi', 'budo'],
    ['kasa', 'sensu']
  ];

  const PLAYER_PRELIT_MOTIFS = ['mikan', 'ichigo'];
  const PLAYER_WIN_MOTIF = 'crown';

  // Normalized dome local coordinates (dome center = (0, 0), radius = 1.0)
  const DOME_RADIUS = 1.0;
  const EXIT_POCKET = { x: 0.0, y: -0.92 };
  const MAGNET_PULL_RADIUS = 0.92;
  const MAGNET_SNAP_RADIUS = 0.52;
  const EXIT_DISCHARGE_RADIUS = 0.40;

  const PRIZE_ARCHETYPES = [
    'GIFT_BOX_RED',
    'CAKE_TOWER',
    'GOLD_MANEKI',
    'TREASURE_CHEST',
    'GIFT_BOX_GOLD',
    'TAIKO_PRIZE',
    'FRUIT_BASKET',
    'CROWN_TROPHY'
  ];

  function createStageState(stageIndex, existingPrizes) {
    const clampedIdx = ((stageIndex % STAGE_CONFIGS.length) + STAGE_CONFIGS.length) % STAGE_CONFIGS.length;
    const cfg = STAGE_CONFIGS[clampedIdx];
    const accumulatedPrizes = Array.isArray(existingPrizes) ? existingPrizes.slice() : [];

    const groups = [];
    const motifPool = [];

    for (let g = 0; g < cfg.groups; g++) {
      const pair = GROUP_MOTIF_PAIRS[g];
      motifPool.push(pair[0], pair[1]);
      groups.push({
        groupIndex: g,
        memberCount: cfg.membersPerGroup,
        posture: 'SITTING', // 'SITTING' | 'STANDING_UP' | 'STANDING_REACH' | 'TOPPLING_ZUKOH' | 'JUMPING_WINNER'
        standProgress: 0,
        eagerWarning: false,
        card: {
          slots: ['mikan', pair[0], pair[1]],
          litMask: [true, false, false],
          litCount: 1,
          remainingMotif: null,
          remainingSlotIndex: -1,
          status: 'IDLE_SEATED', // 'IDLE_SEATED' | 'REACH_GLOWING' | 'BINGO_RIVAL'
          completed: false
        }
      });
    }

    motifPool.push(PLAYER_WIN_MOTIF);

    // Deterministic initial layout inside the dome so balls are well separated & readable
    const balls = [];
    for (let i = 0; i < motifPool.length; i++) {
      const motifId = motifPool[i];
      const isCrown = motifId === PLAYER_WIN_MOTIF;
      let bx, by;
      if (isCrown) {
        bx = 0.0;
        by = 0.36;
      } else {
        const ringIdx = i;
        const totalRing = motifPool.length - 1;
        const angle = (ringIdx / totalRing) * Math.PI * 2 + 0.32;
        const rad = (ringIdx % 2 === 0) ? 0.64 : 0.43;
        bx = Math.cos(angle) * rad;
        by = Math.sin(angle) * rad * 0.82 + 0.08;
      }
      balls.push({
        id: 'ball_' + i + '_' + motifId,
        index: i,
        motifId: motifId,
        x: bx,
        y: by,
        vx: Math.cos(i * 1.9) * 0.14,
        vy: Math.sin(i * 2.3) * 0.14,
        phase: 'IN_DOME', // 'IN_DOME' | 'EXITING_CHUTE' | 'IN_TRAY' | 'CONSUMED'
        chuteProgress: 0
      });
    }

    return {
      stageIndex: clampedIdx,
      stageKey: cfg.stageKey,
      totalGroups: cfg.groups,
      membersPerGroup: cfg.membersPerGroup,
      totalGuestCount: cfg.totalGuests,
      initialBallCount: cfg.ballCount,
      prizeRewardCount: cfg.prizeReward,
      playerWinMotif: PLAYER_WIN_MOTIF,

      phase: 'AIMING', // 'AIMING' | 'PROPAGATING' | 'STAGE_WIN' | 'STAGE_FAIL_STEAL' | 'STAGE_FAIL_EARLY'
      terminalStateId: 'STATE_AIMING_INIT',
      nextAllowedActions: ['DRAG_MAGNET', 'TAP_BALL', 'DISCHARGE_BALL'],

      standingGroupCount: 0,
      standingGuestCount: 0,
      drawnBallHistory: [],

      magnet: {
        x: -0.45,
        y: 0.45,
        active: false,
        capturedBallId: null,
        capturedMotif: null
      },

      tray: {
        dischargedBallId: null,
        activeMotif: null,
        unreadSignal: false
      },

      playerCard: {
        slots: [PLAYER_PRELIT_MOTIFS[0], PLAYER_PRELIT_MOTIFS[1], PLAYER_WIN_MOTIF],
        litMask: [true, true, false],
        litCount: 2,
        remainingMotif: PLAYER_WIN_MOTIF,
        status: 'PLAYER_REACH_WAIT', // 'PLAYER_REACH_WAIT' | 'BINGO_PLAYER'
        readyResonance: false,
        completed: false
      },

      pedestal: {
        totalBulbs: cfg.groups,
        litBulbs: 0,
        swellRatio: 0,
        lockState: 'LOCKED_WAITING', // 'LOCKED_WAITING' | 'UNLOCKED_READY' | 'CLAMPED_SHUT'
        lockClampVisible: false,
        lockRattle: false,
        prizeOwner: 'STAGE' // 'STAGE' | 'PLAYER' | 'RIVAL_<idx>'
      },

      groups: groups,
      balls: balls,
      accumulatedPrizes: accumulatedPrizes
    };
  }

  function findCapturedBall(state) {
    if (!state.magnet.capturedBallId) return null;
    for (let i = 0; i < state.balls.length; i++) {
      const b = state.balls[i];
      if (b.id === state.magnet.capturedBallId && b.phase === 'IN_DOME') {
        return b;
      }
    }
    return null;
  }

  function evaluateHoverTelegraph(state) {
    for (let g = 0; g < state.groups.length; g++) {
      state.groups[g].eagerWarning = false;
    }
    state.pedestal.lockRattle = false;
    state.playerCard.readyResonance = false;

    const captured = findCapturedBall(state);
    state.magnet.capturedMotif = captured ? captured.motifId : null;
    if (!captured) return;

    for (let g = 0; g < state.groups.length; g++) {
      const grp = state.groups[g];
      if (grp.card.litCount === 2 && grp.card.remainingMotif === captured.motifId) {
        grp.eagerWarning = true;
      }
    }

    if (captured.motifId === state.playerWinMotif) {
      if (state.pedestal.lockState === 'UNLOCKED_READY') {
        state.playerCard.readyResonance = true;
      } else {
        state.pedestal.lockRattle = true;
      }
    }
  }

  function beginBallDischarge(state, ball) {
    if (!ball || ball.phase !== 'IN_DOME' || state.phase !== 'AIMING') return false;
    ball.phase = 'EXITING_CHUTE';
    ball.chuteProgress = 0;
    state.magnet.capturedBallId = null;
    state.magnet.capturedMotif = null;
    state.tray.dischargedBallId = ball.id;
    state.phase = 'PROPAGATING';
    evaluateHoverTelegraph(state);
    return true;
  }

  /**
   * Direct coordinate & gesture evaluator (Clause 1 & Clause 4):
   * Evaluates pointer dome coordinates (normX, normY) and gesture ('DRAG' | 'TAP' | 'RELEASE')
   * against ball coordinates and exit pocket coordinates.
   */
  function applyPointerInput(state, input) {
    if (!input || typeof input.type !== 'string') {
      return { accepted: false, reason: 'INVALID_INPUT' };
    }

    // Post-round transitions (only allowed when nextAllowedActions permits)
    if (input.type === 'TAP_STAGE_ACTION') {
      if (state.nextAllowedActions.indexOf('TAP_ADVANCE_STAGE') !== -1) {
        const nextIdx = (state.stageIndex + 1) % STAGE_CONFIGS.length;
        const carry = state.stageIndex === STAGE_CONFIGS.length - 1 ? [] : state.accumulatedPrizes;
        const nextState = createStageState(nextIdx, carry);
        Object.assign(state, nextState);
        return { accepted: true, action: 'ADVANCED_STAGE', stageIndex: state.stageIndex };
      }
      if (state.nextAllowedActions.indexOf('TAP_RETRY_STAGE') !== -1) {
        const retryState = createStageState(state.stageIndex, state.accumulatedPrizes);
        Object.assign(state, retryState);
        return { accepted: true, action: 'RETRIED_STAGE', stageIndex: state.stageIndex };
      }
      return { accepted: false, reason: 'ACTION_NOT_ALLOWED' };
    }

    if (state.phase !== 'AIMING') {
      return { accepted: false, reason: 'PHASE_LOCKED' };
    }

    const nx = Math.max(-1.25, Math.min(1.25, Number(input.x) || 0));
    const ny = Math.max(-1.25, Math.min(1.25, Number(input.y) || 0));
    state.magnet.x = nx;
    state.magnet.y = ny;
    state.magnet.active = input.type === 'DRAG' || input.type === 'TAP';

    const distToExit = Math.hypot(nx - EXIT_POCKET.x, ny - EXIT_POCKET.y);
    let captured = findCapturedBall(state);

    // If user taps exit pocket while a ball is already snapped, discharge it immediately
    if (input.type === 'TAP' && captured && distToExit <= EXIT_DISCHARGE_RADIUS + 0.14) {
      const motif = captured.motifId;
      beginBallDischarge(state, captured);
      return { accepted: true, action: 'DISCHARGED', motifId: motif };
    }

    // Find nearest active ball in dome to pointer coordinate (nx, ny)
    let nearestBall = null;
    let nearestDist = Infinity;
    for (let i = 0; i < state.balls.length; i++) {
      const b = state.balls[i];
      if (b.phase !== 'IN_DOME') continue;
      const d = Math.hypot(b.x - nx, b.y - ny);
      if (d < nearestDist) {
        nearestDist = d;
        nearestBall = b;
      }
    }

    if (input.type === 'TAP') {
      if (nearestBall && nearestDist <= MAGNET_SNAP_RADIUS + 0.16) {
        state.magnet.capturedBallId = nearestBall.id;
        nearestBall.x = nx * 0.72 + nearestBall.x * 0.28;
        nearestBall.y = ny * 0.72 + nearestBall.y * 0.28;
        captured = nearestBall;
        evaluateHoverTelegraph(state);
        return { accepted: true, action: 'SNAPPED_BALL', motifId: nearestBall.motifId };
      } else if (captured && nearestDist > MAGNET_SNAP_RADIUS + 0.18) {
        // Tapping empty space outside balls detaches the currently held ball so child can re-choose freely
        state.magnet.capturedBallId = null;
        evaluateHoverTelegraph(state);
        return { accepted: true, action: 'DETACHED_BALL' };
      }
    }

    if (input.type === 'DRAG') {
      // When no ball is attached yet, pull nearby balls generously toward magnet and snap when close
      if (!captured) {
        for (let i = 0; i < state.balls.length; i++) {
          const b = state.balls[i];
          if (b.phase !== 'IN_DOME') continue;
          const dx = nx - b.x;
          const dy = ny - b.y;
          const d = Math.hypot(dx, dy);
          if (d < MAGNET_PULL_RADIUS && d > 0.0001) {
            const pull = (1.0 - d / MAGNET_PULL_RADIUS) * 0.28;
            b.x += (dx / d) * pull;
            b.y += (dy / d) * pull;
          }
        }
        if (nearestBall && nearestDist <= MAGNET_SNAP_RADIUS) {
          state.magnet.capturedBallId = nearestBall.id;
          captured = nearestBall;
        }
      }

      if (captured) {
        // Keep captured ball firmly attached during drag and gently nudge bystander balls aside
        const r = Math.hypot(nx, ny);
        const maxR = 0.92;
        const tx = r > maxR ? (nx / r) * maxR : nx;
        const ty = r > maxR ? (ny / r) * maxR : ny;
        captured.x += (tx - captured.x) * 0.72;
        captured.y += (ty - captured.y) * 0.72;
        captured.vx = 0;
        captured.vy = 0;

        for (let i = 0; i < state.balls.length; i++) {
          const other = state.balls[i];
          if (other.phase !== 'IN_DOME' || other.id === captured.id) continue;
          const dx = other.x - captured.x;
          const dy = other.y - captured.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 0.30 && dist > 0.0001) {
            other.x += (dx / dist) * (0.30 - dist) * 0.65;
            other.y += (dy / dist) * (0.30 - dist) * 0.65;
          }
        }

        // Bringing magnet + ball close to the golden exit pocket automatically snaps into discharge
        if (distToExit <= EXIT_DISCHARGE_RADIUS) {
          const motif = captured.motifId;
          beginBallDischarge(state, captured);
          return { accepted: true, action: 'DISCHARGED', motifId: motif };
        }
      }

      evaluateHoverTelegraph(state);
      return {
        accepted: true,
        action: captured ? 'DRAGGING_BALL' : 'MOVING_MAGNET',
        motifId: captured ? captured.motifId : null
      };
    }

    if (input.type === 'RELEASE') {
      state.magnet.active = false;
      if (captured && distToExit <= EXIT_DISCHARGE_RADIUS + 0.08) {
        const motif = captured.motifId;
        beginBallDischarge(state, captured);
        return { accepted: true, action: 'DISCHARGED', motifId: motif };
      }
      evaluateHoverTelegraph(state);
      return { accepted: true, action: 'RELEASED' };
    }

    return { accepted: false, reason: 'UNHANDLED_INPUT' };
  }

  /**
   * Physics & 5-Stage State Propagation Tick (Clause 3: A -> B -> C -> D -> E)
   */
  function stepState(state, dt) {
    const stepDt = Math.max(0.001, Math.min(0.1, Number(dt) || 0.016));
    const events = [];

    // Gentle dome ball motion & soft repulsion so icons never overlap
    const capturedId = state.magnet.capturedBallId;
    for (let i = 0; i < state.balls.length; i++) {
      const b = state.balls[i];
      if (b.phase !== 'IN_DOME' || b.id === capturedId) continue;

      b.x += b.vx * stepDt;
      b.y += b.vy * stepDt;

      // Soft repulsion from other balls in dome
      for (let j = i + 1; j < state.balls.length; j++) {
        const o = state.balls[j];
        if (o.phase !== 'IN_DOME') continue;
        const dx = b.x - o.x;
        const dy = b.y - o.y;
        const dist = Math.hypot(dx, dy);
        const minSep = 0.31;
        if (dist < minSep && dist > 0.0001) {
          const push = (minSep - dist) * 1.8 * stepDt;
          const ux = dx / dist;
          const uy = dy / dist;
          b.x += ux * push;
          b.y += uy * push;
          if (o.id !== capturedId) {
            o.x -= ux * push;
            o.y -= uy * push;
          }
        }
      }

      // Keep away from spontaneous exit drop and within dome wall
      const maxWall = 0.78;
      const r = Math.hypot(b.x, b.y);
      if (r > maxWall) {
        const nx = b.x / r;
        const ny = b.y / r;
        b.x = nx * maxWall;
        b.y = ny * maxWall;
        const dot = b.vx * nx + b.vy * ny;
        if (dot > 0) {
          b.vx -= 1.8 * dot * nx;
          b.vy -= 1.8 * dot * ny;
        }
      }
      // Keep gentle lively drift
      const speed = Math.hypot(b.vx, b.vy);
      if (speed < 0.07) {
        b.vx += (b.index % 2 === 0 ? 1 : -1) * 0.05 * stepDt;
        b.vy += 0.04 * stepDt;
      } else if (speed > 0.28) {
        b.vx *= 0.96;
        b.vy *= 0.96;
      }
    }

    // --- ELEMENT A: Discharged Ball rolls down exit chute into catch tray ---
    for (let i = 0; i < state.balls.length; i++) {
      const b = state.balls[i];
      if (b.phase === 'EXITING_CHUTE') {
        b.chuteProgress += stepDt * 3.1;
        if (b.chuteProgress >= 1.0) {
          b.chuteProgress = 1.0;
          b.phase = 'IN_TRAY';
          state.tray.activeMotif = b.motifId;
          state.tray.unreadSignal = true;
          state.drawnBallHistory.push(b.motifId);
          events.push({ type: 'BALL_SETTLED_IN_TRAY', motifId: b.motifId });
        }
      }
    }

    // --- ELEMENT B: Bingo Cards observe Tray signal and mutate slot/card status ---
    if (state.tray.unreadSignal && state.tray.activeMotif) {
      const motif = state.tray.activeMotif;
      state.tray.unreadSignal = false;

      // Evaluate player card
      if (state.playerCard.litCount === 2 && state.playerCard.remainingMotif === motif) {
        state.playerCard.litMask[2] = true;
        state.playerCard.litCount = 3;
        state.playerCard.status = 'BINGO_PLAYER';
        state.playerCard.completed = true;
        events.push({ type: 'PLAYER_CARD_COMPLETED', motifId: motif });
      }

      // Evaluate guest group cards
      for (let g = 0; g < state.groups.length; g++) {
        const grp = state.groups[g];
        const card = grp.card;
        if (card.litCount === 1) {
          const idx1 = card.slots[1] === motif ? 1 : (card.slots[2] === motif ? 2 : -1);
          if (idx1 !== -1) {
            card.litMask[idx1] = true;
            card.litCount = 2;
            const remIdx = idx1 === 1 ? 2 : 1;
            card.remainingSlotIndex = remIdx;
            card.remainingMotif = card.slots[remIdx];
            card.status = 'REACH_GLOWING';
            events.push({
              type: 'GROUP_CARD_REACH',
              groupIndex: g,
              matchedMotif: motif,
              remainingMotif: card.remainingMotif
            });
          }
        } else if (card.litCount === 2 && card.remainingMotif === motif) {
          card.litMask[card.remainingSlotIndex] = true;
          card.litCount = 3;
          card.remainingMotif = null;
          card.status = 'BINGO_RIVAL';
          card.completed = true;
          events.push({
            type: 'RIVAL_CARD_BINGO',
            groupIndex: g,
            matchedMotif: motif
          });
        }
      }
    }

    // --- ELEMENT C: Guest Groups observe bound Card status & stand up into row ---
    let anyStandingInMotion = false;
    let standingGroups = 0;
    for (let g = 0; g < state.groups.length; g++) {
      const grp = state.groups[g];
      if (grp.card.status === 'REACH_GLOWING' && grp.posture === 'SITTING') {
        grp.posture = 'STANDING_UP';
        grp.standProgress = 0.01;
      }
      if (grp.posture === 'STANDING_UP') {
        anyStandingInMotion = true;
        grp.standProgress += stepDt * 2.8;
        if (grp.standProgress >= 1.0) {
          grp.standProgress = 1.0;
          grp.posture = 'STANDING_REACH';
          events.push({ type: 'GROUP_STOOD_UP', groupIndex: g, memberCount: grp.memberCount });
        }
      }
      if (grp.posture === 'STANDING_REACH' || grp.posture === 'TOPPLING_ZUKOH') {
        standingGroups++;
      }
    }
    state.standingGroupCount = standingGroups;
    state.standingGuestCount = standingGroups * state.membersPerGroup;

    // --- ELEMENT D: Expectation Pedestal observes standingGroupCount & unlocks Grand Prize ---
    if (state.pedestal.litBulbs !== state.standingGroupCount && state.phase !== 'STAGE_FAIL_EARLY') {
      state.pedestal.litBulbs = state.standingGroupCount;
      state.pedestal.swellRatio = state.totalGroups > 0 ? (state.standingGroupCount / state.totalGroups) : 0;
      if (state.pedestal.litBulbs === state.totalGroups && state.pedestal.lockState === 'LOCKED_WAITING') {
        state.pedestal.lockState = 'UNLOCKED_READY';
        events.push({ type: 'PEDESTAL_UNLOCKED_ALL_STANDING', standingGuestCount: state.standingGuestCount });
      }
    }

    // --- ELEMENT E: Exclusive Terminal / Chain State Resolution ---
    if (state.phase === 'PROPAGATING') {
      const anyBallInChute = state.balls.some(function (b) { return b.phase === 'EXITING_CHUTE'; });
      if (!anyBallInChute && !state.tray.unreadSignal && !anyStandingInMotion) {
        // Check Rival Steal Failure first
        let rivalWinner = null;
        for (let g = 0; g < state.groups.length; g++) {
          if (state.groups[g].card.status === 'BINGO_RIVAL') {
            rivalWinner = state.groups[g];
            break;
          }
        }

        if (rivalWinner) {
          rivalWinner.posture = 'JUMPING_WINNER';
          state.pedestal.prizeOwner = 'RIVAL_' + rivalWinner.groupIndex;
          state.phase = 'STAGE_FAIL_STEAL';
          state.terminalStateId = 'STATE_FAIL_STEAL';
          state.nextAllowedActions = ['TAP_RETRY_STAGE'];
          events.push({ type: 'OUTCOME_FAIL_STEAL', winnerGroup: rivalWinner.groupIndex });
        } else if (state.playerCard.status === 'BINGO_PLAYER') {
          if (
            state.standingGuestCount === state.totalGuestCount &&
            state.pedestal.lockState === 'UNLOCKED_READY'
          ) {
            // Target Goal Achieved: Everyone standing -> Player sweeps everything!
            for (let g = 0; g < state.groups.length; g++) {
              state.groups[g].posture = 'TOPPLING_ZUKOH';
            }
            state.pedestal.prizeOwner = 'PLAYER';
            const baseCount = state.accumulatedPrizes.length;
            for (let p = 0; p < state.prizeRewardCount; p++) {
              const totalIdx = baseCount + p;
              state.accumulatedPrizes.push({
                prizeIndex: totalIdx,
                stageEarned: state.stageIndex,
                archetype: PRIZE_ARCHETYPES[totalIdx % PRIZE_ARCHETYPES.length]
              });
            }
            state.phase = 'STAGE_WIN';
            state.terminalStateId = 'STATE_WIN_JACKPOT';
            state.nextAllowedActions = ['TAP_ADVANCE_STAGE'];
            events.push({
              type: 'OUTCOME_WIN_JACKPOT',
              rewardAdded: state.prizeRewardCount,
              totalAccumulatedPrizes: state.accumulatedPrizes.length
            });
          } else {
            // Early Foul Failure: Sitting guests remain, pedestal clamps shut!
            state.pedestal.lockState = 'CLAMPED_SHUT';
            state.pedestal.lockClampVisible = true;
            state.pedestal.prizeOwner = 'LOCKED_BOX';
            state.phase = 'STAGE_FAIL_EARLY';
            state.terminalStateId = 'STATE_FAIL_EARLY';
            state.nextAllowedActions = ['TAP_RETRY_STAGE'];
            events.push({
              type: 'OUTCOME_FAIL_EARLY',
              standingGuestCount: state.standingGuestCount,
              requiredGuestCount: state.totalGuestCount
            });
          }
        } else {
          // Chain Reach progression complete -> Ready for next magnet input
          state.phase = 'AIMING';
          state.terminalStateId = 'STATE_CHAIN_REACH';
          state.nextAllowedActions = ['DRAG_MAGNET', 'TAP_BALL', 'DISCHARGE_BALL'];
          events.push({
            type: 'OUTCOME_CHAIN_REACH_READY',
            standingGuestCount: state.standingGuestCount
          });
        }
      }
    }

    return events;
  }

  // Helper to drive one full coordinate-based drag-and-discharge gesture during automated verification
  function simulateDragBallToExit(state, motifId) {
    const ball = state.balls.find(function (b) {
      return b.motifId === motifId && b.phase === 'IN_DOME';
    });
    if (!ball) {
      throw new Error('Ball not found in dome: ' + motifId);
    }
    // 1. Tap at exact ball coordinate to snap onto magnet
    applyPointerInput(state, { type: 'TAP', x: ball.x, y: ball.y });
    // 2. Drag along linear path from ball position into exit pocket coordinate (0, -0.92)
    const steps = 6;
    const sx = ball.x;
    const sy = ball.y;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const px = sx + (EXIT_POCKET.x - sx) * t;
      const py = sy + (EXIT_POCKET.y - sy) * t;
      applyPointerInput(state, { type: 'DRAG', x: px, y: py });
      if (state.phase === 'PROPAGATING') break;
    }
    // 3. Step propagation engine until multi-element chain settles
    for (let tick = 0; tick < 60; tick++) {
      stepState(state, 0.05);
      if (state.phase !== 'PROPAGATING') break;
    }
    return state;
  }

  /**
   * Anti-Mock Verification Harness (verifies 3 distinct concrete input sequences -> 3 exclusive terminal states)
   */
  function verifyInteractiveStates() {
    // Case 1: Minimum standing progress (0 guests standing) -> Drag Crown ball at (0.0, 0.36) to Exit (0.0, -0.92)
    const s1 = createStageState(0, []);
    const crownStart1 = { x: 0.0, y: 0.36 };
    simulateDragBallToExit(s1, 'crown');
    if (s1.terminalStateId !== 'STATE_FAIL_EARLY') {
      throw new Error('Case 1 failed: expected STATE_FAIL_EARLY, got ' + s1.terminalStateId);
    }
    if (!s1.pedestal.lockClampVisible || s1.accumulatedPrizes.length !== 0) {
      throw new Error('Case 1 structural check failed');
    }

    // Case 2: Mid progress (stand Group 0 with 'ringo', leaving danger motif 'daruma') -> Drag 'daruma' to Exit
    const s2 = createStageState(0, []);
    simulateDragBallToExit(s2, 'ringo');
    if (s2.terminalStateId !== 'STATE_CHAIN_REACH' || s2.standingGuestCount !== 1) {
      throw new Error('Case 2 intermediate reach check failed');
    }
    const darumaBall = s2.balls.find(function (b) { return b.motifId === 'daruma'; });
    const darumaCoord = { x: Number(darumaBall.x.toFixed(3)), y: Number(darumaBall.y.toFixed(3)) };
    simulateDragBallToExit(s2, 'daruma');
    if (s2.terminalStateId !== 'STATE_FAIL_STEAL') {
      throw new Error('Case 2 failed: expected STATE_FAIL_STEAL, got ' + s2.terminalStateId);
    }
    if (s2.groups[0].posture !== 'JUMPING_WINNER' || s2.pedestal.prizeOwner !== 'RIVAL_0' || s2.accumulatedPrizes.length !== 0) {
      throw new Error('Case 2 structural check failed');
    }

    // Case 3: Maximum expectation (stand all 3 groups with 'ringo', 'tai', 'cake' -> 3/3 standing) -> Drag 'crown' to Exit
    const s3 = createStageState(0, []);
    simulateDragBallToExit(s3, 'ringo');
    simulateDragBallToExit(s3, 'tai');
    simulateDragBallToExit(s3, 'cake');
    if (s3.standingGuestCount !== 3 || s3.pedestal.lockState !== 'UNLOCKED_READY') {
      throw new Error('Case 3 all-standing unlock check failed');
    }
    simulateDragBallToExit(s3, 'crown');
    if (s3.terminalStateId !== 'STATE_WIN_JACKPOT') {
      throw new Error('Case 3 failed: expected STATE_WIN_JACKPOT, got ' + s3.terminalStateId);
    }
    if (
      s3.accumulatedPrizes.length !== 3 ||
      s3.groups.some(function (g) { return g.posture !== 'TOPPLING_ZUKOH'; }) ||
      s3.nextAllowedActions[0] !== 'TAP_ADVANCE_STAGE'
    ) {
      throw new Error('Case 3 structural check failed');
    }

    return {
      ok: true,
      cases: [
        {
          input: { motif: 'crown', startCoord: crownStart1, exitCoord: EXIT_POCKET, standingGuestsBefore: 0 },
          condition: "dischargedMotif === 'crown' && standingGuestCount (0) < totalGuestCount (3)",
          terminalStateId: s1.terminalStateId,
          structuralChange: {
            lockClampVisible: s1.pedestal.lockClampVisible,
            prizesAdded: s1.accumulatedPrizes.length,
            nextAllowedActions: s1.nextAllowedActions
          }
        },
        {
          input: { sequence: ['ringo', 'daruma'], dangerCoord: darumaCoord, exitCoord: EXIT_POCKET, standingGuestsBefore: 1 },
          condition: "group[0].card.litCount === 2 && group[0].card.remainingMotif ('daruma') === dischargedMotif",
          terminalStateId: s2.terminalStateId,
          structuralChange: {
            rivalPosture: s2.groups[0].posture,
            prizeOwner: s2.pedestal.prizeOwner,
            prizesAdded: s2.accumulatedPrizes.length,
            nextAllowedActions: s2.nextAllowedActions
          }
        },
        {
          input: { sequence: ['ringo', 'tai', 'cake', 'crown'], exitCoord: EXIT_POCKET, standingGuestsBefore: 3 },
          condition: "dischargedMotif === 'crown' && standingGuestCount (3) === totalGuestCount (3) && pedestal.lockState === 'UNLOCKED_READY'",
          terminalStateId: s3.terminalStateId,
          structuralChange: {
            allGuestsPosture: 'TOPPLING_ZUKOH',
            accumulatedPrizesCount: s3.accumulatedPrizes.length,
            nextAllowedActions: s3.nextAllowedActions
          }
        }
      ]
    };
  }

  if (typeof window !== 'undefined') {
    window.__verifyInteractiveStates = verifyInteractiveStates;
  }

  return {
    STAGE_CONFIGS,
    GROUP_MOTIF_PAIRS,
    PLAYER_PRELIT_MOTIFS,
    PLAYER_WIN_MOTIF,
    DOME_RADIUS,
    EXIT_POCKET,
    MAGNET_PULL_RADIUS,
    MAGNET_SNAP_RADIUS,
    EXIT_DISCHARGE_RADIUS,
    PRIZE_ARCHETYPES,
    createStageState,
    applyPointerInput,
    stepState,
    simulateDragBallToExit,
    verifyInteractiveStates
  };
});
