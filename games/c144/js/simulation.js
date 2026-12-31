/* しびれあしで おしょうこう — 物理揺れ・2種蓄積・多段階連鎖・排他的4到達状態シミュレーション核 */
(function () {
  'use strict';

  // シーンと同じ参列者・湯呑み・カゴ座標レイアウトを生成（実ゲームと検証ハーネスで完全同一ロジックを共有）
  function createDefaultEntitiesLayout() {
    const attendees = [];
    const s1 = [
      { x: -1.88, z: 9.45 }, { x: -1.88, z: 8.30 }, { x: -1.88, z: 7.15 },
      { x:  1.88, z: 9.45 }, { x:  1.88, z: 8.30 }, { x:  1.88, z: 7.15 }
    ];
    const s2Seated = [
      { x: -2.18, z: 5.95 }, { x: -0.82, z: 5.90 }, { x:  1.96, z: 5.92 },
      { x: -1.96, z: 4.72 }, { x:  0.78, z: 4.68 }, { x:  2.16, z: 4.74 },
      { x: -2.18, z: 3.52 }, { x: -0.76, z: 3.48 }, { x:  1.92, z: 3.52 },
      { x: -1.92, z: 2.32 }, { x:  0.76, z: 2.28 }, { x:  2.15, z: 2.34 },
      { x: -1.72, z: 1.08 }, { x:  1.72, z: 1.08 }
    ];
    const s2Standing = [
      { x:  1.26, z: 5.30 }, { x: -1.26, z: 4.10 }, { x:  1.28, z: 1.72 }
    ];
    const s3Relatives = [
      { x: -1.62, z: -1.12 }, { x: -2.28, z: -1.36 },
      { x:  1.62, z: -1.12 }, { x:  2.28, z: -1.36 }
    ];

    s1.forEach((p, i) => attendees.push({
      id: 'npc_' + i, stage: 1, role: 'stage1_seated', standing: false, monk: false,
      baseX: p.x, baseZ: p.z, x: p.x, z: p.z, radius: 0.40,
      bounceState: 'CALM_SEIZA', reactionState: 'WATCHING',
      tiltAngle: 0, tiltVel: 0, pushDirX: 0, pushDirZ: 0, bumpCooldown: 0,
      neighborPropagated: false, isSecondaryBounce: false
    }));
    s2Seated.forEach((p, i) => attendees.push({
      id: 'npc_' + (6 + i), stage: 2, role: 'stage2_seated', standing: false, monk: false,
      baseX: p.x, baseZ: p.z, x: p.x, z: p.z, radius: 0.40,
      bounceState: 'CALM_SEIZA', reactionState: 'WATCHING',
      tiltAngle: 0, tiltVel: 0, pushDirX: 0, pushDirZ: 0, bumpCooldown: 0,
      neighborPropagated: false, isSecondaryBounce: false
    }));
    s2Standing.forEach((p, i) => attendees.push({
      id: 'npc_' + (20 + i), stage: 2, role: 'stage2_standing', standing: true, monk: false,
      baseX: p.x, baseZ: p.z, x: p.x, z: p.z, radius: 0.34,
      bounceState: 'CALM_SEIZA', reactionState: 'WATCHING',
      tiltAngle: 0, tiltVel: 0, pushDirX: 0, pushDirZ: 0, bumpCooldown: 0,
      neighborPropagated: false, isSecondaryBounce: false
    }));
    s3Relatives.forEach((p, i) => attendees.push({
      id: 'npc_' + (23 + i), stage: 3, role: 'stage3_relative', standing: false, monk: false,
      baseX: p.x, baseZ: p.z, x: p.x, z: p.z, radius: 0.40,
      bounceState: 'CALM_SEIZA', reactionState: 'WATCHING',
      tiltAngle: 0, tiltVel: 0, pushDirX: 0, pushDirZ: 0, bumpCooldown: 0,
      neighborPropagated: false, isSecondaryBounce: false
    }));
    attendees.push({
      id: 'npc_27', stage: 3, role: 'stage3_monk', standing: false, monk: true,
      baseX: 1.54, baseZ: -2.32, x: 1.54, z: -2.32, radius: 0.42,
      bounceState: 'CALM_SEIZA', reactionState: 'WATCHING',
      tiltAngle: 0, tiltVel: 0, pushDirX: 0, pushDirZ: 0, bumpCooldown: 0,
      neighborPropagated: false, isSecondaryBounce: false
    });

    const teacups = [
      { x: -1.38, z: 9.25, stage: 1, tipState: 'UPRIGHT', wobbleTimer: 0 },
      { x:  1.38, z: 9.25, stage: 1, tipState: 'UPRIGHT', wobbleTimer: 0 },
      { x: -1.38, z: 8.10, stage: 1, tipState: 'UPRIGHT', wobbleTimer: 0 },
      { x:  1.38, z: 7.02, stage: 1, tipState: 'UPRIGHT', wobbleTimer: 0 },
      { x: -2.48, z: 4.72, stage: 2, tipState: 'UPRIGHT', wobbleTimer: 0 },
      { x:  2.48, z: 2.32, stage: 2, tipState: 'UPRIGHT', wobbleTimer: 0 }
    ];

    const baskets = [
      { x: -1.36, z: 5.75, wobbleTimer: 0 },
      { x:  1.32, z: 4.55, wobbleTimer: 0 },
      { x: -1.28, z: 3.35, wobbleTimer: 0 },
      { x:  1.28, z: 2.15, wobbleTimer: 0 }
    ];

    return { attendees, teacups, baskets };
  }

  function createSimulation(externalEntities, callbacks) {
    const ents = externalEntities || createDefaultEntitiesLayout();
    const cb = callbacks || {};

    const sim = {
      time: 0,
      stage: 1,                           // 1: 座敷の中 -> 2: 人が増えて避けながら進む -> 3: 焼香台の前で一礼
      phase: 'WALKING',                   // 'WALKING' | 'STAGE3_BOW_READY' | 'STAGE3_BOWING' | 'TERMINATED'
      arrivalStateId: null,               // null | 'ARRIVAL_GRAND_LOTUS' | 'ARRIVAL_MODEST_INCENSE' | 'ARRIVAL_OVERLOAD_TUMBLE' | 'ARRIVAL_WHIFF_BOW'

      hero: {
        x: 0.0,
        z: 10.25,
        vx: 0,
        vz: 0,
        facingYaw: 0,
        swayAngleZ: 0,
        bowPitchX: 0,
        walkPhase: 0,
        overshootVelX: 0,
        locomotionState: 'NORMAL_WOBBLE',
        logicalStatus: 'STANDING_NUMB',
        incenseLit: true
      },

      // 蓄積要素1：足元のぐらぐら（0.0 〜 1.0）
      wobbleAccum: 0.24,
      takoTimer: 0,
      overloadStrain: 0,

      // 蓄積要素2：こぼさず運べた線香の煙だま（0 〜 12玉、初期4玉）
      smokeCount: 4,
      calmDistanceAccum: 0,
      bumpRecoveryTimer: 0,
      totalCollisions: 0,
      teacupChainTriggers: 0,

      // 第3段階の一礼（約3秒間揺れ続ける）
      bowTimer: 0,
      bowDuration: 3.0,
      bowProgress: 0,
      stage3SwayPhase: 0,
      stage3AimBiasX: 0,
      lateralAimOffset: 0,

      // 連鎖系統2（香炉 -> 煙リング高度 -> おりん共鳴 -> 参列者ウェーブ拍手）
      censer: {
        offeringState: 'IDLE',
        hasIncense: false,
        incenseTilt: 0,
        ringsToSpawn: 0,
        spawnIntervalTimer: 0,
        spawnedRings: [],
        lotusPetalsSpawned: 0
      },
      orin: {
        resonanceState: 'SILENT',
        soundWaveRadius: 0,
        strikerAngle: 0
      },
      monkSwirlVisible: false,

      allowedActions: ['DRAG_WALK'],
      orbitYaw: 0,
      orbitPitch: 0.36,

      prevSteerX: 0,
      attendees: ents.attendees,
      teacups: ents.teacups,
      baskets: ents.baskets,
      detachedPuffs: []
    };

    function reset() {
      sim.time = 0;
      sim.stage = 1;
      sim.phase = 'WALKING';
      sim.arrivalStateId = null;

      sim.hero.x = 0.0;
      sim.hero.z = 10.25;
      sim.hero.vx = 0;
      sim.hero.vz = 0;
      sim.hero.facingYaw = 0;
      sim.hero.swayAngleZ = 0;
      sim.hero.bowPitchX = 0;
      sim.hero.walkPhase = 0;
      sim.hero.overshootVelX = 0;
      sim.hero.locomotionState = 'NORMAL_WOBBLE';
      sim.hero.logicalStatus = 'STANDING_NUMB';
      sim.hero.incenseLit = true;

      sim.wobbleAccum = 0.24;
      sim.takoTimer = 0;
      sim.overloadStrain = 0;

      sim.smokeCount = 4;
      sim.calmDistanceAccum = 0;
      sim.bumpRecoveryTimer = 0;
      sim.totalCollisions = 0;
      sim.teacupChainTriggers = 0;

      sim.bowTimer = 0;
      sim.bowProgress = 0;
      sim.stage3SwayPhase = 0;
      sim.stage3AimBiasX = 0;
      sim.lateralAimOffset = 0;

      sim.censer.offeringState = 'IDLE';
      sim.censer.hasIncense = false;
      sim.censer.incenseTilt = 0;
      sim.censer.ringsToSpawn = 0;
      sim.censer.spawnIntervalTimer = 0;
      sim.censer.spawnedRings = [];
      sim.censer.lotusPetalsSpawned = 0;

      sim.orin.resonanceState = 'SILENT';
      sim.orin.soundWaveRadius = 0;
      sim.orin.strikerAngle = 0;
      sim.monkSwirlVisible = false;

      sim.allowedActions = ['DRAG_WALK'];
      sim.orbitYaw = 0;
      sim.orbitPitch = 0.36;
      sim.prevSteerX = 0;
      sim.detachedPuffs = [];

      sim.attendees.forEach((npc) => {
        npc.x = npc.baseX;
        npc.z = npc.baseZ;
        npc.bounceState = 'CALM_SEIZA';
        npc.reactionState = 'WATCHING';
        npc.tiltAngle = 0;
        npc.tiltVel = 0;
        npc.pushDirX = 0;
        npc.pushDirZ = 0;
        npc.bumpCooldown = 0;
        npc.neighborPropagated = false;
        npc.isSecondaryBounce = false;
      });
      sim.teacups.forEach((tc) => {
        tc.tipState = 'UPRIGHT';
        tc.wobbleTimer = 0;
      });
      sim.baskets.forEach((bk) => {
        bk.wobbleTimer = 0;
      });
    }

    function triggerCelebrationSmokeBurst() {
      if (sim.arrivalStateId !== 'ARRIVAL_GRAND_LOTUS') return false;
      sim.censer.ringsToSpawn += 3;
      sim.censer.lotusPetalsSpawned += 6;
      if (cb.onOrinChime) cb.onOrinChime();
      return true;
    }

    function step(rawDt, rawInput) {
      const dt = Math.min(0.05, Math.max(0.001, rawDt || 0.016));
      const input = Object.assign({
        active: false,
        dragSpeed: 0,
        steerX: 0,
        forwardPull: 0,
        turnRate: undefined,
        tapShokodai: false,
        bowAimX: 0,
        orbitDeltaX: 0
      }, rawInput || {});

      sim.time += dt;

      const computedTurnRate = input.turnRate !== undefined
        ? input.turnRate
        : (input.active ? Math.abs(input.steerX - sim.prevSteerX) / dt : 0);
      sim.prevSteerX = input.active ? input.steerX : sim.prevSteerX * 0.85;

      for (let i = sim.detachedPuffs.length - 1; i >= 0; i--) {
        const p = sim.detachedPuffs[i];
        p.y += dt * 0.78;
        p.scale += dt * 0.65;
        p.life -= dt;
        if (p.life <= 0) sim.detachedPuffs.splice(i, 1);
      }

      if (sim.bumpRecoveryTimer > 0) {
        sim.bumpRecoveryTimer = Math.max(0, sim.bumpRecoveryTimer - dt);
      }

      // フェーズ1 & 2：座敷の歩行・しびれ揺れ・過負荷破綻判定
      if (sim.phase === 'WALKING') {
        if (input.active) {
          if (input.dragSpeed <= 0.52 && computedTurnRate <= 1.65) {
            sim.wobbleAccum += (0.25 - sim.wobbleAccum) * 1.6 * dt;
            sim.overloadStrain = Math.max(0, sim.overloadStrain - 0.6 * dt);
          } else {
            const gain = Math.max(0, input.dragSpeed - 0.52) * 0.92 + Math.max(0, computedTurnRate - 1.65) * 0.14;
            sim.wobbleAccum = Math.min(1.0, sim.wobbleAccum + gain * dt);
          }

          if (sim.wobbleAccum >= 0.98 && sim.hero.locomotionState !== 'TAKO_OVERLOAD') {
            sim.hero.locomotionState = 'TAKO_OVERLOAD';
            sim.takoTimer = 1.45;
          }

          if (sim.hero.locomotionState === 'TAKO_OVERLOAD') {
            if (input.dragSpeed >= 1.12 || computedTurnRate >= 3.2) {
              const strainRate = Math.max(0, input.dragSpeed - 0.85) * 1.55 + Math.max(0, computedTurnRate - 2.2) * 0.25;
              sim.overloadStrain += strainRate * dt;
            } else {
              sim.overloadStrain = Math.max(0, sim.overloadStrain - 0.4 * dt);
            }
            if (cb.onTakoWobble) cb.onTakoWobble();
          }

          // 【排他的到達状態分岐①：過負荷による破綻（自動補正なし目標不成立状態）】
          if (sim.hero.locomotionState === 'TAKO_OVERLOAD' && sim.overloadStrain >= 1.0) {
            sim.phase = 'TERMINATED';
            sim.arrivalStateId = 'ARRIVAL_OVERLOAD_TUMBLE';
            sim.hero.locomotionState = 'LOCKED';
            sim.hero.logicalStatus = 'TUMBLED_NUMB';
            sim.hero.incenseLit = false;
            for (let s = 0; s < sim.smokeCount; s++) {
              sim.detachedPuffs.push({
                x: sim.hero.x + (s % 3 - 1) * 0.16,
                y: 0.75 + s * 0.1,
                z: sim.hero.z,
                scale: 0.8,
                life: 1.4
              });
            }
            sim.smokeCount = 0;
            sim.allowedActions = ['RESTART_ONLY'];

            sim.attendees.forEach((npc) => {
              if (Math.hypot(npc.x - sim.hero.x, npc.z - sim.hero.z) < 2.8) {
                npc.reactionState = 'SURPRISED_HANDS';
              }
            });
            if (cb.onTumbleFail) cb.onTumbleFail('ARRIVAL_OVERLOAD_TUMBLE');
            return sim;
          }

          if (input.forwardPull > -0.35) {
            const forwardFactor = Math.max(0.32, Math.min(1.35, input.forwardPull + 0.35));
            const speedMag = 0.88 + Math.min(1.2, input.dragSpeed) * 1.62;
            const vz = -speedMag * forwardFactor;

            sim.hero.walkPhase += dt * (4.8 + Math.abs(vz) * 2.2);

            sim.hero.overshootVelX += (-computedTurnRate * Math.sign(input.steerX || 1) * input.dragSpeed * 0.42) * dt;
            sim.hero.overshootVelX *= Math.pow(0.18, dt);

            const isTako = sim.hero.locomotionState === 'TAKO_OVERLOAD';
            const swayAmp = isTako ? 1.85 : (0.16 + sim.wobbleAccum * 0.88);
            const pendulumVx = Math.sin(sim.hero.walkPhase) * swayAmp;
            const vx = input.steerX * (1.42 + Math.min(1.0, input.dragSpeed) * 0.55) + pendulumVx + sim.hero.overshootVelX;

            sim.hero.vx = vx;
            sim.hero.vz = vz;
            sim.hero.x = Math.max(-2.38, Math.min(2.38, sim.hero.x + vx * dt));
            sim.hero.z += vz * dt;

            sim.hero.swayAngleZ = -vx * 0.14 - Math.sin(sim.hero.walkPhase) * (0.08 + sim.wobbleAccum * 0.24);
            sim.hero.facingYaw = Math.max(-0.58, Math.min(0.58, -vx * 0.18));

            if (cb.onFootstep) cb.onFootstep(sim.wobbleAccum);

            if (sim.wobbleAccum < 0.72 && !isTako && sim.bumpRecoveryTimer <= 0) {
              sim.calmDistanceAccum += Math.abs(vz * dt);
              if (sim.calmDistanceAccum >= 0.96) {
                sim.calmDistanceAccum -= 0.96;
                if (sim.smokeCount < 12) {
                  sim.smokeCount++;
                  if (cb.onSmokeGrow) cb.onSmokeGrow(sim.smokeCount);
                }
              }
            }
          }
        } else {
          sim.wobbleAccum = Math.max(0.10, sim.wobbleAccum - 0.38 * dt);
          sim.overloadStrain = Math.max(0, sim.overloadStrain - 0.65 * dt);
          sim.hero.vx *= Math.pow(0.05, dt);
          sim.hero.vz *= Math.pow(0.05, dt);
          sim.hero.swayAngleZ = Math.sin(sim.time * 2.8) * (0.04 + sim.wobbleAccum * 0.12);
          sim.hero.facingYaw *= Math.pow(0.1, dt);
        }

        if (sim.hero.locomotionState === 'TAKO_OVERLOAD') {
          sim.takoTimer -= dt;
          if (sim.takoTimer <= 0) {
            sim.hero.locomotionState = 'NORMAL_WOBBLE';
            sim.wobbleAccum = 0.38;
            sim.overloadStrain = 0;
          }
        }

        if (sim.hero.z <= -0.92) {
          sim.stage = 3;
          sim.phase = 'STAGE3_BOW_READY';
          sim.hero.z = -1.20;
          sim.hero.x = Math.max(-0.75, Math.min(0.75, sim.hero.x));
          sim.stage3AimBiasX = sim.hero.x * 0.55;
          sim.allowedActions = ['TAP_OR_PULL_BOW', 'STEER_BOW_AIM'];
        } else if (sim.hero.z <= 6.60) {
          sim.stage = 2;
        } else {
          sim.stage = 1;
        }

        // 【連鎖系統1：要素A(主人公接触) -> 要素B(参列者＆座布団傾斜) -> 要素C(隣席＆湯呑み揺れ湯気)＆要素D(煙だま離脱)】
        const heroRad = 0.32;
        for (let i = 0; i < sim.attendees.length; i++) {
          const npc = sim.attendees[i];
          if (npc.stage === 3 || npc.bumpCooldown > 0) continue;
          const dx = sim.hero.x - npc.x;
          const dz = sim.hero.z - npc.z;
          const dist = Math.hypot(dx, dz);
          const minDist = heroRad + npc.radius;

          if (dist < minDist) {
            const nx = dist > 0.001 ? dx / dist : (sim.hero.x >= 0 ? -1 : 1);
            const nz = dist > 0.001 ? dz / dist : -1;

            npc.bounceState = 'BUMPED_SWAY';
            npc.bumpCooldown = 0.72;
            npc.neighborPropagated = false;
            npc.isSecondaryBounce = false;
            npc.pushDirX = -nx;
            npc.pushDirZ = -nz;
            npc.tiltVel = 5.4 + sim.wobbleAccum * 3.8;

            sim.hero.x += nx * (minDist - dist + 0.12);
            sim.hero.x = Math.max(-2.35, Math.min(2.35, sim.hero.x));
            sim.hero.z -= 0.14;

            sim.totalCollisions++;
            sim.bumpRecoveryTimer = 0.45;

            if (cb.onAttendeeBump) cb.onAttendeeBump(npc, sim.wobbleAccum);
          }
        }
      }

      // 要素B（参列者傾斜状態）の物理更新と、要素C（湯呑み・カゴ・隣人）＆要素D（煙だま離脱）への多段階伝播
      for (let i = 0; i < sim.attendees.length; i++) {
        const npc = sim.attendees[i];
        if (npc.bumpCooldown > 0) npc.bumpCooldown = Math.max(0, npc.bumpCooldown - dt);

        if (npc.bounceState === 'BUMPED_SWAY') {
          npc.tiltAngle += npc.tiltVel * dt;
          npc.tiltVel += (-28.0 * npc.tiltAngle - 5.2 * npc.tiltVel) * dt;
          npc.x = npc.baseX + npc.pushDirX * Math.max(0, npc.tiltAngle) * 0.24;
          npc.z = npc.baseZ + npc.pushDirZ * Math.max(0, npc.tiltAngle) * 0.16;

          const triggerThreshold = npc.isSecondaryBounce ? 0.10 : 0.20;
          if (Math.abs(npc.tiltAngle) > triggerThreshold && !npc.neighborPropagated) {
            npc.neighborPropagated = true;

            // -> 要素C1：近傍の湯呑み（脇机の上を含む）が 'WOBBLE_SPILL' へ連鎖遷移し湯気リング放出
            sim.teacups.forEach((tc) => {
              if (Math.hypot(tc.x - npc.baseX, tc.z - npc.baseZ) < 1.48 && tc.tipState === 'UPRIGHT') {
                tc.tipState = 'WOBBLE_SPILL';
                tc.wobbleTimer = 1.15;
                sim.teacupChainTriggers++;
                if (cb.onTeacupChain) cb.onTeacupChain(tc);
              }
            });

            // -> 要素C2：近傍の手荷物カゴへ振動伝播
            sim.baskets.forEach((bk) => {
              if (Math.hypot(bk.x - npc.baseX, bk.z - npc.baseZ) < 1.42) {
                bk.wobbleTimer = 0.95;
              }
            });

            // -> 一次接触参列者から隣席参列者へ玉突きバウンス伝播（二次参列者がさらに脇机の湯呑みを揺らす！）
            if (!npc.isSecondaryBounce) {
              sim.attendees.forEach((other) => {
                if (other !== npc && other.bounceState === 'CALM_SEIZA') {
                  if (Math.hypot(other.baseX - npc.baseX, other.baseZ - npc.baseZ) < 1.68) {
                    other.bounceState = 'BUMPED_SWAY';
                    other.isSecondaryBounce = true;
                    other.neighborPropagated = false;
                    other.pushDirX = npc.pushDirX;
                    other.pushDirZ = npc.pushDirZ;
                    other.tiltVel = 3.4;
                  }
                }
              });

              // -> 要素D：主人公の煙だま離脱（通常歩行時は最低3玉は手元に残る）
              if (sim.phase === 'WALKING' && sim.smokeCount > 3) {
                const lose = (sim.wobbleAccum >= 0.72 || sim.hero.locomotionState === 'TAKO_OVERLOAD') ? 2 : 1;
                const nextCount = Math.max(3, sim.smokeCount - lose);
                const lostActual = sim.smokeCount - nextCount;
                sim.smokeCount = nextCount;
                for (let k = 0; k < lostActual; k++) {
                  sim.detachedPuffs.push({
                    x: sim.hero.x + (k - 0.5) * 0.12,
                    y: 1.05 + nextCount * 0.08,
                    z: sim.hero.z + 0.1,
                    scale: 0.9,
                    life: 1.3
                  });
                }
              }
            }
          }

          if (Math.abs(npc.tiltAngle) < 0.015 && Math.abs(npc.tiltVel) < 0.08) {
            npc.tiltAngle = 0;
            npc.tiltVel = 0;
            npc.x = npc.baseX;
            npc.z = npc.baseZ;
            npc.bounceState = 'CALM_SEIZA';
            npc.isSecondaryBounce = false;
          }
        }
      }

      sim.teacups.forEach((tc) => {
        if (tc.tipState === 'WOBBLE_SPILL') {
          tc.wobbleTimer -= dt;
          if (tc.wobbleTimer <= 0) {
            tc.wobbleTimer = 0;
            tc.tipState = 'UPRIGHT';
          }
        }
      });
      sim.baskets.forEach((bk) => {
        if (bk.wobbleTimer > 0) bk.wobbleTimer = Math.max(0, bk.wobbleTimer - dt);
      });

      // フェーズ3：焼香台の前での一礼（約3秒間も揺れ続ける）＆排他的到達状態判定
      if (sim.phase === 'STAGE3_BOW_READY' || sim.phase === 'STAGE3_BOWING') {
        sim.stage3SwayPhase += dt * 3.25;

        if (input.active) {
          sim.stage3AimBiasX += (input.bowAimX - sim.stage3AimBiasX) * Math.min(1, dt * 5.2);
          if (input.dragSpeed > 0.88) {
            sim.wobbleAccum = Math.min(1.0, sim.wobbleAccum + (input.dragSpeed - 0.82) * 0.75 * dt);
          } else {
            sim.wobbleAccum = Math.max(0.10, sim.wobbleAccum - 0.22 * dt);
          }
        } else {
          sim.wobbleAccum = Math.max(0.10, sim.wobbleAccum - 0.16 * dt);
        }

        const oscSway = Math.sin(sim.stage3SwayPhase) * (0.14 + sim.wobbleAccum * 0.44);
        sim.lateralAimOffset = sim.stage3AimBiasX + oscSway * 0.45;
        sim.hero.x = Math.max(-0.95, Math.min(0.95, sim.lateralAimOffset * 0.65));
        sim.hero.swayAngleZ = -oscSway * 0.55 - sim.stage3AimBiasX * 0.28;
        sim.hero.facingYaw = -sim.stage3AimBiasX * 0.68;

        if (sim.phase === 'STAGE3_BOW_READY' && (input.tapShokodai || (input.active && input.forwardPull < -0.15))) {
          sim.phase = 'STAGE3_BOWING';
          sim.bowTimer = 0;
        }

        if (sim.phase === 'STAGE3_BOWING') {
          sim.bowTimer += dt;
          sim.bowProgress = Math.min(1.0, sim.bowTimer / sim.bowDuration);
          sim.hero.bowPitchX = Math.sin(sim.bowProgress * Math.PI * 0.5) * 0.72;

          if (sim.bowProgress >= 1.0) {
            sim.phase = 'TERMINATED';

            if (Math.abs(sim.stage3AimBiasX) > 0.65 || sim.wobbleAccum >= 0.80) {
              sim.arrivalStateId = 'ARRIVAL_WHIFF_BOW';
              sim.hero.locomotionState = 'LOCKED';
              sim.hero.logicalStatus = 'WHIFFED_OFF_TARGET';
              sim.censer.hasIncense = false;
              sim.censer.offeringState = 'IDLE';
              sim.monkSwirlVisible = true;
              sim.allowedActions = ['RESTART_ONLY'];
              sim.attendees.forEach((npc) => {
                if (npc.stage === 3) npc.reactionState = 'SURPRISED_HANDS';
              });
              if (cb.onTumbleFail) cb.onTumbleFail('ARRIVAL_WHIFF_BOW');
            } else if (sim.smokeCount >= 8) {
              sim.arrivalStateId = 'ARRIVAL_GRAND_LOTUS';
              sim.hero.locomotionState = 'LOCKED';
              sim.hero.logicalStatus = 'OFFERING_COMPLETE_GRAND';
              sim.censer.hasIncense = true;
              sim.censer.incenseTilt = 0.0;
              sim.censer.offeringState = 'IGNITED_GRAND_BLOOM';
              sim.censer.ringsToSpawn = sim.smokeCount;
              sim.censer.lotusPetalsSpawned = 16;
              sim.censer.spawnIntervalTimer = 0.02;
              sim.allowedActions = ['ORBIT_CAMERA', 'EXTRA_SMOKE_RING_BURST', 'RESTART'];
              if (cb.onArrivalSuccess) cb.onArrivalSuccess('ARRIVAL_GRAND_LOTUS', sim.smokeCount);
            } else {
              sim.arrivalStateId = 'ARRIVAL_MODEST_INCENSE';
              sim.hero.locomotionState = 'LOCKED';
              sim.hero.logicalStatus = 'OFFERING_COMPLETE_MODEST';
              sim.censer.hasIncense = true;
              sim.censer.incenseTilt = 0.16;
              sim.censer.offeringState = 'IGNITED_MODEST_PUFF';
              sim.censer.ringsToSpawn = Math.max(1, sim.smokeCount);
              sim.censer.lotusPetalsSpawned = 0;
              sim.censer.spawnIntervalTimer = 0.05;
              sim.allowedActions = ['ORBIT_CAMERA', 'RESTART'];
              if (cb.onArrivalSuccess) cb.onArrivalSuccess('ARRIVAL_MODEST_INCENSE', sim.smokeCount);
            }
          }
        }
      }

      // 【連鎖系統2：要素A(主人公献香) -> 要素B(香炉煙リング上昇) -> 要素C(おりん打撃音波) -> 要素D(参列者ウェーブ拍手／合掌)】
      if (sim.censer.offeringState !== 'IDLE') {
        if (sim.censer.ringsToSpawn > 0) {
          sim.censer.spawnIntervalTimer -= dt;
          if (sim.censer.spawnIntervalTimer <= 0) {
            sim.censer.spawnIntervalTimer = 0.22;
            const idx = sim.censer.spawnedRings.length;
            const isGrand = sim.censer.offeringState === 'IGNITED_GRAND_BLOOM';
            const palette = isGrand ? (idx % 3 === 0 ? 'GOLD' : (idx % 3 === 1 ? 'PINK' : 'WHITE')) : 'WHITE';
            sim.censer.spawnedRings.push({
              y: 0.18,
              radius: isGrand ? 0.22 : 0.14,
              maxScale: isGrand ? (2.6 + (idx % 4) * 0.35) : 1.25,
              colorType: palette,
              age: 0
            });
            sim.censer.ringsToSpawn--;
          }
        }

        for (let r = 0; r < sim.censer.spawnedRings.length; r++) {
          const ring = sim.censer.spawnedRings[r];
          ring.age += dt;
          ring.y += dt * 0.86;
          ring.radius += dt * (sim.censer.offeringState === 'IGNITED_GRAND_BLOOM' ? 0.42 : 0.18);

          if (ring.y >= 0.52 && sim.orin.resonanceState === 'SILENT') {
            sim.orin.resonanceState = 'RESONATING';
            sim.orin.soundWaveRadius = 0.2;
            sim.orin.strikerAngle = -0.45;
            if (cb.onOrinChime) cb.onOrinChime();
          }
        }
      }

      if (sim.orin.resonanceState === 'RESONATING') {
        sim.orin.soundWaveRadius += dt * 8.5;
        sim.orin.strikerAngle *= Math.pow(0.12, dt);

        const orinX = 0.48, orinZ = -2.20;
        sim.attendees.forEach((npc) => {
          if (npc.reactionState !== 'WATCHING') return;
          const distFromOrin = Math.hypot(npc.baseX - orinX, npc.baseZ - orinZ);
          if (sim.orin.soundWaveRadius >= distFromOrin) {
            if (sim.arrivalStateId === 'ARRIVAL_GRAND_LOTUS') {
              npc.reactionState = 'CLAPPING_JOY';
              if (cb.onAttendeeWaveClap) cb.onAttendeeWaveClap(npc);
            } else if (sim.arrivalStateId === 'ARRIVAL_MODEST_INCENSE' && npc.stage === 3) {
              npc.reactionState = 'GASSHO_BOW';
            }
          }
        });
      }

      if (sim.phase === 'TERMINATED' && sim.allowedActions.indexOf('ORBIT_CAMERA') !== -1 && input.active) {
        sim.orbitYaw += (input.orbitDeltaX || (input.steerX * 0.04));
      }

      return sim;
    }

    return {
      state: sim,
      reset,
      step,
      triggerCelebrationSmokeBurst
    };
  }

  function verifyInteractiveStates() {
    const results = [];

    // テストケース1：穏やかな中央前方ドラッグ＋正面一礼
    {
      const engine = createSimulation();
      const s = engine.state;
      let guard = 0;
      while (s.phase === 'WALKING' && guard++ < 900) {
        let steer = 0.0;
        if (s.hero.z < 6.5 && s.hero.z > 5.2) steer = 0.42;
        else if (s.hero.z <= 5.2 && s.hero.z > 4.0) steer = -0.45;
        else if (s.hero.z <= 4.0 && s.hero.z > 2.8) steer = 0.42;
        else if (s.hero.z <= 2.8 && s.hero.z > 1.6) steer = -0.42;
        else steer = -s.hero.x * 0.5;

        engine.step(0.03, {
          active: true,
          dragSpeed: 0.36,
          steerX: steer,
          forwardPull: 0.85,
          turnRate: 0.4
        });
      }
      engine.step(0.03, { active: true, tapShokodai: true, bowAimX: 0.0, forwardPull: -0.5, dragSpeed: 0.15 });
      for (let k = 0; k < 180; k++) {
        engine.step(0.03, { active: false, bowAimX: 0.0, dragSpeed: 0.0 });
      }
      const clappingCount = s.attendees.filter((a) => a.reactionState === 'CLAPPING_JOY').length;
      results.push({
        caseId: 'CASE_1_GENTLE_CENTERED',
        concreteInput: { dragSpeed: 0.36, forwardPull: 0.85, turnRate: 0.4, bowAimX: 0.0 },
        firingCondition: 'Math.abs(stage3AimBiasX) <= 0.65 && wobbleAccum < 0.80 && smokeCount >= 8',
        arrivalStateId: s.arrivalStateId,
        smokeCountAtEnd: s.smokeCount,
        structuralChanges: {
          censerHasIncense: s.censer.hasIncense,
          lotusPetalsSpawned: s.censer.lotusPetalsSpawned,
          orinResonance: s.orin.resonanceState,
          clappingAttendees: clappingCount,
          allowedActions: s.allowedActions.slice()
        }
      });
    }

    // テストケース2：やや速い接触ドラッグ（参列者→隣席→湯呑み湯気＆煙離脱の多段階連鎖を発生させつつ到達）＋正面一礼
    {
      const engine = createSimulation();
      const s = engine.state;
      let guard = 0;
      while (s.phase === 'WALKING' && guard++ < 900) {
        const steer = (s.hero.z < 9.5 && s.hero.z > 2.0) ? -0.82 : -s.hero.x * 0.6;
        engine.step(0.03, {
          active: true,
          dragSpeed: 0.78,
          steerX: steer,
          forwardPull: 0.9,
          turnRate: 1.85
        });
      }
      engine.step(0.03, { active: true, tapShokodai: true, bowAimX: 0.1, forwardPull: -0.5, dragSpeed: 0.15 });
      for (let k = 0; k < 170; k++) {
        engine.step(0.03, { active: false, bowAimX: 0.1, dragSpeed: 0.0 });
      }
      const gasshoCount = s.attendees.filter((a) => a.reactionState === 'GASSHO_BOW').length;
      results.push({
        caseId: 'CASE_2_BUMPING_MODEST',
        concreteInput: { dragSpeed: 0.78, steerX: -0.82, turnRate: 1.85, bowAimX: 0.1 },
        firingCondition: 'Math.abs(stage3AimBiasX) <= 0.65 && wobbleAccum < 0.80 && smokeCount >= 1 && smokeCount < 8',
        arrivalStateId: s.arrivalStateId,
        smokeCountAtEnd: s.smokeCount,
        totalCollisions: s.totalCollisions,
        teacupChainTriggers: s.teacupChainTriggers,
        structuralChanges: {
          censerHasIncense: s.censer.hasIncense,
          lotusPetalsSpawned: s.censer.lotusPetalsSpawned,
          gasshoFrontAttendees: gasshoCount,
          allowedActions: s.allowedActions.slice()
        }
      });
    }

    // テストケース3：最大速度・激しい左右切り返しドラッグ → 過負荷破綻（目標不成立・自動補正なし）
    {
      const engine = createSimulation();
      const s = engine.state;
      let guard = 0;
      while (s.phase !== 'TERMINATED' && guard++ < 300) {
        const flip = (guard % 2 === 0) ? 1.25 : -1.25;
        engine.step(0.03, {
          active: true,
          dragSpeed: 1.45,
          steerX: flip,
          forwardPull: 0.7,
          turnRate: 5.2
        });
      }
      results.push({
        caseId: 'CASE_3_MAX_OVERLOAD_FAIL',
        concreteInput: { dragSpeed: 1.45, steerX: '±1.25', turnRate: 5.2 },
        firingCondition: 'hero.locomotionState === "TAKO_OVERLOAD" && overloadStrain >= 1.0',
        arrivalStateId: s.arrivalStateId,
        smokeCountAtEnd: s.smokeCount,
        structuralChanges: {
          heroLogicalStatus: s.hero.logicalStatus,
          incenseLit: s.hero.incenseLit,
          censerHasIncense: s.censer.hasIncense,
          allowedActions: s.allowedActions.slice()
        }
      });
    }

    // テストケース4：焼香台前で大きく横逸れ方向（bowAimX=1.15）へ引いたまま一礼 → そっぽ空振り不成立（目標不成立・自動補正なし）
    {
      const engine = createSimulation();
      const s = engine.state;
      let guard = 0;
      while (s.phase === 'WALKING' && guard++ < 900) {
        engine.step(0.03, {
          active: true,
          dragSpeed: 0.42,
          steerX: 0.0,
          forwardPull: 0.9,
          turnRate: 0.2
        });
      }
      engine.step(0.03, { active: true, tapShokodai: true, bowAimX: 1.15, forwardPull: -0.45, dragSpeed: 0.35 });
      for (let k = 0; k < 120; k++) {
        engine.step(0.03, { active: true, bowAimX: 1.15, forwardPull: -0.2, dragSpeed: 0.35 });
      }
      results.push({
        caseId: 'CASE_4_SIDEWAYS_WHIFF_FAIL',
        concreteInput: { dragSpeed: 0.42, bowAimX: 1.15, forwardPull: -0.45 },
        firingCondition: 'Math.abs(stage3AimBiasX) > 0.65 || wobbleAccum >= 0.80',
        arrivalStateId: s.arrivalStateId,
        structuralChanges: {
          heroLogicalStatus: s.hero.logicalStatus,
          censerHasIncense: s.censer.hasIncense,
          monkSwirlVisible: s.monkSwirlVisible,
          allowedActions: s.allowedActions.slice()
        }
      });
    }

    const distinctIds = Array.from(new Set(results.map((r) => r.arrivalStateId)));
    const allPassed =
      results[0].arrivalStateId === 'ARRIVAL_GRAND_LOTUS' &&
      results[1].arrivalStateId === 'ARRIVAL_MODEST_INCENSE' &&
      results[1].teacupChainTriggers >= 1 &&
      results[2].arrivalStateId === 'ARRIVAL_OVERLOAD_TUMBLE' &&
      results[3].arrivalStateId === 'ARRIVAL_WHIFF_BOW' &&
      distinctIds.length === 4;

    const report = {
      passed: allPassed,
      distinctArrivalCount: distinctIds.length,
      distinctArrivalIds: distinctIds,
      cases: results
    };
    if (typeof window !== 'undefined') {
      window.__INTERACTIVE_VERIFICATION_REPORT__ = report;
    }
    return report;
  }

  if (typeof window !== 'undefined') {
    window.ShibireSimulation = {
      createSimulation,
      verifyInteractiveStates
    };
    window.__verifyInteractiveStates = verifyInteractiveStates;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createSimulation, verifyInteractiveStates };
  }
})();
