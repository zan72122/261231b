/**
 * simulation.js
 * 108人（プレイヤー1人＋ライバル走者107人）の福男選び3D物理・集団状態伝播エンジン
 *
 * 【2段階以上の要素間状態伝播ルール】
 *  Element A (RivalRunner): プレイヤーの左右ドラッグ入力速度 |dragLatVel| >= SHOVE_VEL_MIN かつ接触距離内で
 *      state が 'RUNNER_RUNNING' -> 'RUNNER_SHOVED_BOUNCE' に遷移（コミカル跳躍＆横弾かれ＋隣走者へ連鎖）。
 *  Element B (PackCluster): 所属走者の被押しのけエネルギー累積 pack.shoveEnergy >= pack.splitThreshold で
 *      state が 'PACK_JAMMED' -> 'PACK_PARTING' に遷移し左右へ集団が割れて回廊幅 corridorGapWidth が拡大。
 *      さらに突破完了 ('PACK_OVERTAKEN') 時に前方集団 packs[p+1].state を 'PACK_CRUISING' -> 'PACK_JAMMED' へ遷移（次の集団が詰まる）。
 *  Element C (Player & FukuDecorSystem): 前方集団が 'PACK_PARTING' かつ corridorGapWidth >= SURGE_GAP_MIN の割れた回廊内にいる条件で
 *      player.locomotionState が 'PLAYER_GAP_SURGE' に遷移して急加速（前に出る）し、背負い熊手の3D福飾り＆沿道福飾りノードが
 *      'DECOR_DORMANT' -> 'DECOR_BLESSED_LIT' へ遷移して蓄積される。
 */
(function (global) {
  'use strict';

  var Course = global.ShrineCourse;

  var TOTAL_RUNNERS = 108;
  var RIVAL_COUNT = 107;
  var PACK_COUNT = 10;
  var ROADSIDE_FUKU_NODE_COUNT = 64;
  var MAX_KUMADE_CHARMS = 12;

  var SHOVE_VEL_MIN = 1.55;       // 押しのけ発火に必要な横移動速度 (m/s)
  var SURGE_GAP_MIN = 1.35;       // 割れた集団の間から前に出るための最小回廊幅 (m)
  var HONDEN_CLOSE_DELAY = 5.6;   // 先頭ライバル本殿到達から閉門までの猶予秒数
  var MAX_RACE_TIME = 29.5;       // 絶対閉門タイム上限

  function createSeededRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function RaceSimulation(seed) {
    this.baseSeed = seed || 20270101;
    this.reset();
  }

  RaceSimulation.prototype.reset = function () {
    var rng = createSeededRng(this.baseSeed);
    this.phase = 'WAITING_OPEN'; // 'WAITING_OPEN' | 'RACING' | 'FINISHED'
    this.outcomeId = null;       // 'STATE_ICHIBAN_FUKU' | 'STATE_FUKU_RUNNER_UP' | 'STATE_MISSED_WHIFF_CLOSED'
    this.raceElapsed = 0;
    this.gateOpenProgress = 0;
    this.hondenDoorCloseProgress = 0;
    this.bambooBarrierDrop = 0;

    this.leadRivalFinished = false;
    this.leadRivalFinishedAt = null;
    this.winnerRunnerId = null;

    this.goalAchieved = false;
    this.goalFailed = false;
    this.availableActions = ['TAP_OPEN_GATE'];

    this.greatBell = {
      unlocked: false,
      angle: 0,
      angVel: 0,
      ringCount: 0
    };

    this.sceneDisposition = {
      hondenGoldenKumadeVisible: false,
      confettiActive: false,
      priestPose: 'WAITING_ARMS_OPEN',
      sideFukuZasaVisible: false,
      hondenDoorsClosed: false,
      bambooBarrierVisible: false
    };

    // プレイヤーは門前集団の後方（101番手付近 s = 2.1m）からスタートし、目の前に100人超の背中がひしめく
    this.player = {
      id: 'PLAYER',
      s: 2.1,
      lat: 0.0,
      targetLat: 0.0,
      latVel: 0.0,
      forwardSpeed: 0.0,
      locomotionState: 'PLAYER_IDLE_CROUCH',
      pose: 'READY_CROUCH',
      surgeTimer: 0.0,
      surgePower: 0.0,
      bargeLean: 0.0,
      runCycle: 0.0,
      shoveCount: 0,
      packSplits: 0,
      chainCount: 0,
      chainTimer: 0.0,
      whiffDragTime: 0.0,
      activeDragTime: 0.0,
      overtakenCount: 0,
      currentRank: 101,
      kumadeCharms: 0,
      trailingBeads: 0,
      finished: false,
      regretStompPhase: 0.0
    };

    // 10個の集団クラスター（合計107人のライバル走者）
    var packSizes = [11, 11, 11, 11, 11, 11, 11, 10, 10, 10];
    this.packs = [];
    this.rivals = [];
    this.overtakenRivalIds = [];

    var rivalIdx = 0;
    for (var p = 0; p < PACK_COUNT; p++) {
      var count = packSizes[p];
      var startCenterS = 3.5 + (p / (PACK_COUNT - 1)) * 6.0;
      var cruiseSpeed = 7.95 + (p / (PACK_COUNT - 1)) * 3.15;
      var jammedSpeed = 7.30 + (p / (PACK_COUNT - 1)) * 2.95;
      var splitThreshold = 0.85 + p * 0.21;
      var lateralBias = (p < 4) ? 0.0 : ((p % 2 === 0 ? 1 : -1) * (0.78 + (p - 4) * 0.18));

      var pack = {
        index: p,
        state: p === 0 ? 'PACK_JAMMED' : 'PACK_CRUISING',
        centerS: startCenterS,
        cruiseSpeed: cruiseSpeed,
        jammedSpeed: jammedSpeed,
        lateralBias: lateralBias,
        shoveEnergy: 0.0,
        shovedMemberCount: 0,
        splitThreshold: splitThreshold,
        corridorCenter: 0.0,
        corridorGapWidth: 0.0,
        jamCompression: p === 0 ? 1.0 : 0.35,
        memberIds: []
      };

      for (var m = 0; m < count; m++) {
        var row = m % 3;
        var laneFrac = ((m + 0.5) / count) * 2 - 1;
        var baseLat = laneFrac * 3.35 + (rng() - 0.5) * 0.45;
        var offsetS = (row - 1) * 0.52 + (rng() - 0.5) * 0.20;
        var initS = startCenterS + offsetS;
        if (p === 0 && m < 7) {
          // プレイヤーの左右〜わずかに後ろにも7人配置し、108人の大集団に包まれた開門前を演出
          initS = 0.95 + (m / 7) * 1.10;
        }

        var rival = {
          id: rivalIdx,
          packIndex: p,
          isRearCompanion: (p === 0 && m < 7),
          isEliteLeader: (p === PACK_COUNT - 1 && m === Math.floor(count / 2)),
          paletteIndex: (p === PACK_COUNT - 1) ? 5 : (rivalIdx % 5),
          s: initS,
          lat: clamp(baseLat, -4.1, 4.1),
          homeLaneFrac: laneFrac,
          offsetSInPack: (p === 0 && m < 7) ? -1.4 : offsetS,
          latVel: 0.0,
          hopY: 0.0,
          hopVelY: 0.0,
          forwardSpeed: 0.0,
          state: 'RUNNER_IDLE_CROUCH',
          bounceTimer: 0.0,
          spinAngle: 0.0,
          spinVel: 0.0,
          flailPhase: rng() * Math.PI * 2,
          runCycle: rng() * Math.PI * 2,
          shovedByPlayer: false,
          overtakenByPlayer: false,
          finished: false
        };

        pack.memberIds.push(rivalIdx);
        this.rivals.push(rival);
        rivalIdx++;
      }

      this.packs.push(pack);
    }

    // 溜まるもの②-B: 参道沿い〜本殿石段の64個の福飾りノード
    this.roadsideFukuNodes = [];
    for (var f = 0; f < ROADSIDE_FUKU_NODE_COUNT; f++) {
      var u = f / (ROADSIDE_FUKU_NODE_COUNT - 1);
      var biased = Math.pow(u, 0.72);
      var nodeS = 15.0 + biased * 199.0;
      var side = (f % 2 === 0) ? -1 : 1;
      var reqSplits = Math.floor(u * 7);
      this.roadsideFukuNodes.push({
        index: f,
        s: nodeS,
        side: side,
        requiredSplits: reqSplits,
        stageIndex: Course.getStageIndex(nodeS),
        ornamentType: f % 4,
        state: 'DECOR_DORMANT',
        bloomProgress: 0.0
      });
    }
    this.litRoadsideFukuCount = 0;

    this.events = [];
    this._recomputeRankAndOvertaken();
  };

  RaceSimulation.prototype.handleTap = function () {
    if (this.phase === 'WAITING_OPEN') {
      this.phase = 'RACING';
      this.player.locomotionState = 'PLAYER_RUNNING';
      this.player.pose = 'SPRINT';
      for (var i = 0; i < this.rivals.length; i++) {
        this.rivals[i].state = 'RUNNER_RUNNING';
      }
      this.availableActions = ['DRAG_LATERAL_SHOVE'];
      this.events.push({ type: 'GATE_OPENED' });
      return 'STARTED_RACE';
    }
    if (this.phase === 'FINISHED') {
      this.reset();
      this.events.push({ type: 'RACE_RESET' });
      return 'RESET_TO_GATE';
    }
    return 'NOOP';
  };

  RaceSimulation.prototype.handlePostFinishDrag = function (dragDeltaNormX) {
    if (this.phase !== 'FINISHED') return 'NOT_FINISHED';
    var delta = clamp(dragDeltaNormX || 0, -1, 1);
    if (Math.abs(delta) < 0.004) return 'IDLE';

    if (this.outcomeId === 'STATE_ICHIBAN_FUKU' && this.greatBell.unlocked) {
      var prevSign = Math.sign(this.greatBell.angle || 0.001);
      this.greatBell.angVel += delta * 9.5;
      var nextPreview = this.greatBell.angle + this.greatBell.angVel * 0.03;
      if (Math.abs(this.greatBell.angVel) > 1.2 && Math.sign(nextPreview) !== prevSign) {
        this.greatBell.ringCount++;
        this.events.push({ type: 'GREAT_BELL_RANG', count: this.greatBell.ringCount });
      }
      return 'RANG_GREAT_BELL';
    }

    if (this.outcomeId === 'STATE_FUKU_RUNNER_UP') {
      this.player.regretStompPhase += Math.abs(delta) * 14.0;
      return 'COMICAL_REGRET_STOMP';
    }

    return 'DRAG_LOCKED_CLOSED_DOOR';
  };

  RaceSimulation.prototype.step = function (dt, input) {
    dt = clamp(dt, 0.001, 0.05);
    input = input || { active: false, targetNormX: 0, dragDeltaNormX: 0, dragVelNormX: 0 };

    if (this.phase === 'WAITING_OPEN') {
      this.player.runCycle += dt * 4.5;
      for (var w = 0; w < this.rivals.length; w++) {
        this.rivals[w].runCycle += dt * 5.0;
      }
      return;
    }

    if (this.phase === 'FINISHED') {
      this._stepFinishedAnimations(dt, input);
      return;
    }

    this.raceElapsed += dt;
    this.gateOpenProgress = clamp(this.gateOpenProgress + dt * 2.8, 0, 1);

    if (this.player.chainTimer > 0) {
      this.player.chainTimer = Math.max(0, this.player.chainTimer - dt);
      if (this.player.chainTimer === 0) {
        this.player.chainCount = 0;
      }
    }

    var pFrame = Course.getFrameAt(this.player.s, 0);
    var roadHalfW = pFrame.halfWidth;
    var usableHalfW = roadHalfW - 0.36;

    if (input.active) {
      var desiredLat = clamp(input.targetNormX, -1, 1) * usableHalfW;
      var directImpulse = clamp(input.dragVelNormX || 0, -6.5, 6.5) * usableHalfW * 0.56;
      var springVel = (desiredLat - this.player.lat) * 11.2;
      var targetVel = springVel + directImpulse;
      this.player.latVel += (targetVel - this.player.latVel) * clamp(dt * 18.0, 0, 1);
      this.player.targetLat = desiredLat;
    } else {
      this.player.latVel *= Math.pow(0.08, dt);
    }

    this.player.latVel = clamp(this.player.latVel, -17.5, 17.5);
    this.player.lat = clamp(this.player.lat + this.player.latVel * dt, -usableHalfW, usableHalfW);
    this.player.bargeLean = clamp(-this.player.latVel * 0.055, -0.44, 0.44);

    this._updatePacks(dt);
    var shovedAnyThisStep = this._updateRivalsAndShoves(dt);

    if (Math.abs(this.player.latVel) >= SHOVE_VEL_MIN) {
      this.player.activeDragTime += dt;
      if (!shovedAnyThisStep) {
        this.player.whiffDragTime += dt;
      }
    }

    this._updatePlayerForwardAndSurge(dt, pFrame);
    this._recomputeRankAndOvertaken();
    this._updateFukuDecorations(dt);
    this._evaluateTerminalTransitions();
  };

  RaceSimulation.prototype._updatePacks = function (dt) {
    // 先頭集団 (p = 9) から後方集団 (p = 0) へ順に前進させ、絶対に集団が後方へワープしない自然交通流にする
    for (var p = PACK_COUNT - 1; p >= 0; p--) {
      var pack = this.packs[p];
      var frame = Course.getFrameAt(pack.centerS, 0);
      var stagePenalty = frame.stageIndex === 3 ? 0.85 : (frame.stageIndex === 2 ? 0.93 : 1.0);
      var startRamp = clamp(this.raceElapsed / 0.45, 0.35, 1.0);

      var packSpeed = pack.cruiseSpeed * stagePenalty * startRamp;
      if (pack.state === 'PACK_JAMMED') {
        packSpeed = Math.min(packSpeed, pack.jammedSpeed * stagePenalty * startRamp);
        pack.jamCompression = clamp(pack.jamCompression + dt * 1.8, 0.75, 1.0);
        pack.shoveEnergy = Math.max(0, pack.shoveEnergy - dt * 0.25);
      } else if (pack.state === 'PACK_PARTING') {
        pack.corridorGapWidth = clamp(pack.corridorGapWidth + dt * 8.4, 0, frame.halfWidth * 1.6);
        pack.jamCompression = Math.max(0.2, pack.jamCompression - dt * 2.5);
        packSpeed *= 0.92;
      } else if (pack.state === 'PACK_OVERTAKEN') {
        packSpeed *= 0.89;
      }

      var desiredNextS = pack.centerS + packSpeed * dt;
      if (p + 1 < PACK_COUNT && pack.state !== 'PACK_OVERTAKEN') {
        // 開門直後は0.65m間隔から自然に2.3m間隔へ広がる（決して現在位置より後ろへは戻さない）
        var minSpacing = 0.65 + clamp((pack.centerS - 4.0) / 18.0, 0, 1) * 1.65;
        var capS = this.packs[p + 1].centerS - minSpacing;
        desiredNextS = Math.max(pack.centerS, Math.min(desiredNextS, capS));
      }
      pack.centerS = Math.min(Course.GOAL_S + 5.0, desiredNextS);

      if (pack.state === 'PACK_CRUISING' && (pack.centerS - this.player.s) < 16.0 && pack.centerS > this.player.s - 1.0) {
        pack.state = 'PACK_JAMMED';
        this.events.push({ type: 'NEXT_PACK_JAMMED', packIndex: p, s: pack.centerS });
      }
    }
  };

  RaceSimulation.prototype._updateRivalsAndShoves = function (dt) {
    var player = this.player;
    var isShoving = Math.abs(player.latVel) >= SHOVE_VEL_MIN;
    var shoveDir = player.latVel >= 0 ? 1 : -1;
    var shovedAny = false;

    for (var i = 0; i < this.rivals.length; i++) {
      var r = this.rivals[i];
      var pack = this.packs[r.packIndex];
      var rFrame = Course.getFrameAt(r.s, 0);
      var halfW = rFrame.halfWidth - 0.35;

      var desiredLat = r.homeLaneFrac * (halfW * 0.85);

      if (pack.state === 'PACK_JAMMED') {
        var curveBias = clamp(rFrame.curvature * 1.0 + pack.lateralBias * 0.70, -1.65, 1.65);
        desiredLat = clamp(r.homeLaneFrac * (halfW * 0.65) + curveBias, -halfW * 0.94, halfW * 0.94);
      } else if (pack.state === 'PACK_PARTING') {
        var side = (r.lat >= pack.corridorCenter) ? 1 : -1;
        if (Math.abs(r.lat - pack.corridorCenter) < 0.12) {
          side = (r.homeLaneFrac >= 0) ? 1 : -1;
        }
        var halfGap = Math.max(1.25, pack.corridorGapWidth * 0.52);
        var outerSpan = Math.max(0.4, halfW - halfGap);
        desiredLat = pack.corridorCenter + side * (halfGap + Math.abs(r.homeLaneFrac) * outerSpan);
        desiredLat = clamp(desiredLat, -halfW, halfW);
      } else if (pack.state === 'PACK_OVERTAKEN' || r.overtakenByPlayer) {
        var trailOrder = i % 12;
        var trailSide = (i % 2 === 0) ? -1 : 1;
        desiredLat = trailSide * (0.48 + (trailOrder % 4) * 0.58);
      }

      var ds = r.s - player.s;
      var dLat = r.lat - player.lat;

      if (r.state !== 'RUNNER_SHOVED_BOUNCE' && !r.finished && ds > -0.65 && ds < 2.40 && Math.abs(dLat) < 1.18) {
        var movingTowardRival = (dLat * player.latVel >= -0.25) || Math.abs(dLat) < 0.62;
        if (isShoving && movingTowardRival) {
          var outDir = Math.abs(dLat) > 0.15 ? Math.sign(dLat) : shoveDir;
          if (outDir === 0) outDir = 1;
          var power = clamp(Math.abs(player.latVel) / 5.8, 0.58, 1.90);

          this._triggerRivalShoveBounce(r, outDir, power, true);
          shovedAny = true;
          this._propagateNeighborShove(r, outDir, power * 0.68);
        }
      }

      if (r.state === 'RUNNER_SHOVED_BOUNCE') {
        r.bounceTimer -= dt;
        r.lat += r.latVel * dt;
        r.latVel *= Math.pow(0.18, dt);
        r.hopY += r.hopVelY * dt;
        r.hopVelY -= 16.5 * dt;
        r.spinAngle += r.spinVel * dt;
        if (r.hopY <= 0) {
          r.hopY = 0;
          if (r.bounceTimer > 0.15) {
            r.hopVelY = 1.85;
          } else {
            r.hopVelY = 0;
          }
        }
        if (Math.abs(r.lat) > halfW) {
          r.lat = Math.sign(r.lat) * halfW;
          r.latVel *= -0.25;
        }
        var targetS = pack.centerS + r.offsetSInPack - 0.55;
        r.s += (targetS - r.s) * clamp(dt * 2.5, 0, 1);
        r.runCycle += dt * 18.0;

        if (r.bounceTimer <= 0 && r.hopY <= 0.01) {
          r.hopY = 0;
          r.spinAngle = 0;
          r.state = pack.state === 'PACK_PARTING' ? 'RUNNER_PARTED_ASIDE' : 'RUNNER_RUNNING';
        }
      } else {
        var latLerp = pack.state === 'PACK_PARTING' ? 9.5 : 4.2;
        r.lat += (desiredLat - r.lat) * clamp(dt * latLerp, 0, 1);
        r.lat = clamp(r.lat, -halfW, halfW);

        var targetPackS = pack.centerS + r.offsetSInPack;
        if (r.overtakenByPlayer && targetPackS > this.player.s - 1.1) {
          var rankBehindIdx = Math.max(1, this.overtakenRivalIds.indexOf(r.id) + 1);
          var trailTargetS = this.player.s - 1.35 - Math.floor(rankBehindIdx / 3) * 0.82;
          targetPackS = Math.min(targetPackS, trailTargetS);
        }

        var prevS = r.s;
        r.s += (targetPackS - r.s) * clamp(dt * 6.8, 0, 1);
        if (r.s < prevS) r.s = prevS;
        r.forwardSpeed = (r.s - prevS) / dt;
        r.runCycle += dt * (8.5 + r.forwardSpeed * 0.75);
      }

      if (!r.finished && r.s >= Course.GOAL_S) {
        r.finished = true;
        r.state = 'RUNNER_FINISHED';
        if (!this.leadRivalFinished) {
          this.leadRivalFinished = true;
          this.leadRivalFinishedAt = this.raceElapsed;
          if (!this.winnerRunnerId) {
            this.winnerRunnerId = r.id;
          }
        }
      }
    }

    return shovedAny;
  };

  RaceSimulation.prototype._triggerRivalShoveBounce = function (rival, outDir, power, directFromPlayer) {
    var pack = this.packs[rival.packIndex];
    rival.state = 'RUNNER_SHOVED_BOUNCE';
    rival.bounceTimer = 0.62 + 0.16 * power;
    rival.latVel = outDir * (4.6 + 2.8 * power);
    rival.hopVelY = Math.max(rival.hopVelY, 3.6 + 1.35 * power);
    rival.spinVel = outDir * (7.5 + 3.0 * power);

    if (directFromPlayer) {
      this.player.shoveCount++;
      this.player.chainCount++;
      this.player.chainTimer = 2.4;
      this.events.push({
        type: 'RUNNER_SHOVED',
        rivalId: rival.id,
        s: rival.s,
        lat: rival.lat,
        dir: outDir,
        chainCount: this.player.chainCount
      });
    }

    if (!rival.shovedByPlayer) {
      rival.shovedByPlayer = true;
      pack.shovedMemberCount++;
    }

    pack.shoveEnergy += directFromPlayer ? (0.98 * power) : (0.38 * power);

    if (pack.state !== 'PACK_PARTING' && pack.state !== 'PACK_OVERTAKEN' && pack.shoveEnergy >= pack.splitThreshold) {
      pack.state = 'PACK_PARTING';
      pack.corridorCenter = clamp(this.player.lat, -2.6, 2.6);
      pack.corridorGapWidth = 1.45;
      this.player.packSplits++;

      if (this.player.kumadeCharms < MAX_KUMADE_CHARMS) {
        this.player.kumadeCharms = Math.min(MAX_KUMADE_CHARMS, this.player.kumadeCharms + 1);
      }

      this.events.push({
        type: 'PACK_PARTED',
        packIndex: pack.index,
        s: pack.centerS,
        corridorCenter: pack.corridorCenter,
        packSplits: this.player.packSplits,
        kumadeCharms: this.player.kumadeCharms
      });
    }
  };

  RaceSimulation.prototype._propagateNeighborShove = function (sourceRival, outDir, neighborPower) {
    var pack = this.packs[sourceRival.packIndex];
    var count = 0;
    for (var k = 0; k < pack.memberIds.length; k++) {
      var other = this.rivals[pack.memberIds[k]];
      if (other.id === sourceRival.id || other.state === 'RUNNER_SHOVED_BOUNCE') continue;
      var distS = Math.abs(other.s - sourceRival.s);
      var distLat = Math.abs(other.lat - sourceRival.lat);
      if (distS < 1.25 && distLat < 1.35) {
        var nDir = (other.lat >= this.player.lat) ? 1 : -1;
        if (Math.abs(other.lat - this.player.lat) < 0.2) nDir = outDir;
        this._triggerRivalShoveBounce(other, nDir, neighborPower, false);
        count++;
        if (count >= 2) break;
      }
    }
  };

  RaceSimulation.prototype._updatePlayerForwardAndSurge = function (dt, pFrame) {
    var player = this.player;
    var stageFactor = pFrame.stageIndex === 3 ? 0.88 : (pFrame.stageIndex === 2 ? 0.95 : 1.0);
    var startRamp = clamp(this.raceElapsed / 0.42, 0.4, 1.0);

    var baseAutoSpeed = 8.40 * stageFactor * startRamp;

    var nearestUnsplitPack = null;
    var partingPack = null;

    for (var p = 0; p < PACK_COUNT; p++) {
      var pack = this.packs[p];
      var dsPack = pack.centerS - player.s;

      if (pack.state === 'PACK_PARTING' && dsPack < -0.85) {
        pack.state = 'PACK_OVERTAKEN';
        if (p + 1 < PACK_COUNT && this.packs[p + 1].state === 'PACK_CRUISING') {
          this.packs[p + 1].state = 'PACK_JAMMED';
          this.events.push({ type: 'NEXT_PACK_JAMMED', packIndex: p + 1, s: this.packs[p + 1].centerS });
        }
      }

      if (pack.state === 'PACK_PARTING' && dsPack >= -0.85 && dsPack < 5.5) {
        partingPack = pack;
      } else if ((pack.state === 'PACK_JAMMED' || pack.state === 'PACK_CRUISING') && dsPack > -1.0) {
        if (!nearestUnsplitPack || pack.centerS < nearestUnsplitPack.centerS) {
          nearestUnsplitPack = pack;
        }
      }
    }

    if (partingPack &&
        partingPack.corridorGapWidth >= SURGE_GAP_MIN &&
        Math.abs(player.lat - partingPack.corridorCenter) <= partingPack.corridorGapWidth * 0.85) {
      var swipeIntensity = clamp(Math.abs(player.latVel) / 7.2, 0.58, 1.40);
      var chainBonus = Math.min(8, player.chainCount) * 0.42;
      player.surgeTimer = Math.max(player.surgeTimer, 1.05);
      player.surgePower = Math.max(player.surgePower * 0.92, 5.5 * swipeIntensity + 2.4 + chainBonus);
      if (player.locomotionState !== 'PLAYER_GAP_SURGE') {
        player.locomotionState = 'PLAYER_GAP_SURGE';
        this.events.push({ type: 'PLAYER_SURGE_START', s: player.s, chain: player.chainCount });
      }
    }

    var hittingNextWall = nearestUnsplitPack && (nearestUnsplitPack.centerS - player.s) < 1.25;
    if (hittingNextWall) {
      if (nearestUnsplitPack.state === 'PACK_CRUISING') {
        nearestUnsplitPack.state = 'PACK_JAMMED';
        this.events.push({ type: 'NEXT_PACK_JAMMED', packIndex: nearestUnsplitPack.index, s: nearestUnsplitPack.centerS });
      }
      player.surgeTimer = 0;
      var wallSpeed = nearestUnsplitPack.jammedSpeed * stageFactor;
      player.forwardSpeed = Math.min(baseAutoSpeed + player.packSplits * 0.28, wallSpeed);
      player.locomotionState = 'PLAYER_CROWDED';
      var nextS = player.s + player.forwardSpeed * dt;
      var wallCapS = nearestUnsplitPack.centerS - 0.95;
      player.s = Math.min(nextS, Math.max(player.s, wallCapS));
    } else if (player.surgeTimer > 0) {
      player.surgeTimer = Math.max(0, player.surgeTimer - dt);
      var surgeEnvelope = clamp(player.surgeTimer / 0.45, 0.42, 1.0);
      player.forwardSpeed = baseAutoSpeed + player.surgePower * surgeEnvelope;
      player.locomotionState = 'PLAYER_GAP_SURGE';
      player.s += player.forwardSpeed * dt;
      if (nearestUnsplitPack && player.s > nearestUnsplitPack.centerS - 0.95) {
        player.s = nearestUnsplitPack.centerS - 0.95;
        player.surgeTimer = 0;
      }
    } else {
      var catchupBonus = (player.currentRank === 1 || !nearestUnsplitPack)
        ? 4.10
        : (1.55 + player.packSplits * 0.34);
      player.forwardSpeed = baseAutoSpeed + catchupBonus;
      player.locomotionState = 'PLAYER_RUNNING';
      player.s += player.forwardSpeed * dt;
      if (nearestUnsplitPack && player.s > nearestUnsplitPack.centerS - 0.95) {
        player.s = nearestUnsplitPack.centerS - 0.95;
      }
    }

    player.runCycle += dt * (8.5 + player.forwardSpeed * 0.85);
  };

  RaceSimulation.prototype._recomputeRankAndOvertaken = function () {
    var aheadCount = 0;
    for (var i = 0; i < this.rivals.length; i++) {
      var r = this.rivals[i];
      if (r.s > this.player.s + 0.05) {
        aheadCount++;
      } else if (!r.overtakenByPlayer && !r.isRearCompanion && this.phase === 'RACING' && this.player.s > r.s + 0.35) {
        r.overtakenByPlayer = true;
        this.overtakenRivalIds.push(r.id);
      }
    }
    this.player.currentRank = aheadCount + 1;
    this.player.overtakenCount = this.overtakenRivalIds.length;
    this.player.trailingBeads = this.overtakenRivalIds.length;
  };

  RaceSimulation.prototype._updateFukuDecorations = function (dt) {
    var progressRatio = clamp(this.player.s / Course.GOAL_S, 0, 1);
    if (this.player.packSplits >= 2) {
      var stageBonusCharms = Math.floor(progressRatio * 2) + this.player.packSplits;
      this.player.kumadeCharms = clamp(Math.max(this.player.kumadeCharms, Math.min(MAX_KUMADE_CHARMS, stageBonusCharms)), 0, MAX_KUMADE_CHARMS);
    }

    var activateAheadDist = 5.5 + this.player.packSplits * 1.5;
    var litCount = 0;
    for (var i = 0; i < this.roadsideFukuNodes.length; i++) {
      var node = this.roadsideFukuNodes[i];
      if (node.state === 'DECOR_DORMANT' &&
          this.player.s + activateAheadDist >= node.s &&
          this.player.packSplits >= node.requiredSplits) {
        node.state = 'DECOR_BLESSED_LIT';
        this.events.push({ type: 'FUKU_DECOR_LIT', index: i, s: node.s, side: node.side });
      }
      if (node.state === 'DECOR_BLESSED_LIT') {
        node.bloomProgress = clamp(node.bloomProgress + dt * 3.8, 0, 1);
        litCount++;
      }
    }
    this.litRoadsideFukuCount = litCount;
  };

  RaceSimulation.prototype._evaluateTerminalTransitions = function () {
    var player = this.player;

    if (player.s >= Course.GOAL_S) {
      player.finished = true;
      this.phase = 'FINISHED';

      if (!this.leadRivalFinished || player.currentRank === 1) {
        this.winnerRunnerId = 'PLAYER';
        player.currentRank = 1;
        this.outcomeId = 'STATE_ICHIBAN_FUKU';
        this.goalAchieved = true;
        this.goalFailed = false;
        player.locomotionState = 'PLAYER_FINISHED_POSE';
        player.pose = 'EMBRACED_CHAMPION';
        this.greatBell.unlocked = true;
        this.greatBell.angVel = 3.6;

        this.sceneDisposition.hondenGoldenKumadeVisible = true;
        this.sceneDisposition.confettiActive = true;
        this.sceneDisposition.priestPose = 'EMBRACE_PLAYER';
        this.sceneDisposition.sideFukuZasaVisible = false;
        this.sceneDisposition.hondenDoorsClosed = false;
        this.sceneDisposition.bambooBarrierVisible = false;

        this.availableActions = ['DRAG_RING_GREAT_BELL', 'TAP_RESTART'];
      } else {
        this.outcomeId = 'STATE_FUKU_RUNNER_UP';
        this.goalAchieved = false;
        this.goalFailed = false;
        player.locomotionState = 'PLAYER_FINISHED_POSE';
        player.pose = 'COMICAL_PANT_REGRET';
        this.greatBell.unlocked = false;

        this.sceneDisposition.hondenGoldenKumadeVisible = false;
        this.sceneDisposition.confettiActive = false;
        this.sceneDisposition.priestPose = 'EMBRACE_RIVAL';
        this.sceneDisposition.sideFukuZasaVisible = true;
        this.sceneDisposition.hondenDoorsClosed = false;
        this.sceneDisposition.bambooBarrierVisible = false;

        this.availableActions = ['DRAG_STOMP_REGRET', 'TAP_RESTART'];
      }

      this.events.push({ type: 'RACE_OUTCOME', outcomeId: this.outcomeId, rank: player.currentRank });
      return;
    }

    var rivalLeadElapsed = this.leadRivalFinished ? (this.raceElapsed - this.leadRivalFinishedAt) : 0;
    if ((this.leadRivalFinished && rivalLeadElapsed >= HONDEN_CLOSE_DELAY) || this.raceElapsed >= MAX_RACE_TIME) {
      this.phase = 'FINISHED';
      this.outcomeId = 'STATE_MISSED_WHIFF_CLOSED';
      this.goalAchieved = false;
      this.goalFailed = true;
      player.finished = false;
      player.forwardSpeed = 0;
      player.locomotionState = 'PLAYER_FINISHED_POSE';
      player.pose = 'WHIFF_SIT_OUTSIDE';
      this.greatBell.unlocked = false;

      this.sceneDisposition.hondenGoldenKumadeVisible = false;
      this.sceneDisposition.confettiActive = false;
      this.sceneDisposition.priestPose = 'HIDDEN_INSIDE';
      this.sceneDisposition.sideFukuZasaVisible = false;
      this.sceneDisposition.hondenDoorsClosed = true;
      this.sceneDisposition.bambooBarrierVisible = true;

      this.availableActions = ['TAP_RESTART'];
      this.events.push({ type: 'RACE_OUTCOME', outcomeId: this.outcomeId, rank: player.currentRank });
    }
  };

  RaceSimulation.prototype._stepFinishedAnimations = function (dt, input) {
    if (this.sceneDisposition.hondenDoorsClosed) {
      this.hondenDoorCloseProgress = clamp(this.hondenDoorCloseProgress + dt * 4.2, 0, 1);
      this.bambooBarrierDrop = clamp(this.bambooBarrierDrop + dt * 3.5, 0, 1);
    }

    if (this.outcomeId === 'STATE_ICHIBAN_FUKU' && this.greatBell.unlocked) {
      if (input && input.active && Math.abs(input.dragDeltaNormX || 0) > 0.002) {
        this.handlePostFinishDrag(input.dragDeltaNormX);
      }
      this.greatBell.angVel += (-26.0 * this.greatBell.angle - 2.4 * this.greatBell.angVel) * dt;
      this.greatBell.angle = clamp(this.greatBell.angle + this.greatBell.angVel * dt, -0.68, 0.68);
    } else if (this.outcomeId === 'STATE_FUKU_RUNNER_UP') {
      if (input && input.active && Math.abs(input.dragDeltaNormX || 0) > 0.002) {
        this.handlePostFinishDrag(input.dragDeltaNormX);
      }
      this.player.regretStompPhase += dt * 3.5;
    }
  };

  function verifyInteractiveStates() {
    var profiles = [
      {
        caseId: 'CASE_1_ZERO_OR_WHIFF_INPUT',
        concreteInput: { dragAmplitudeNorm: 0.0, dragFrequencyHz: 0.0 },
        conditionFormula: '(leadRivalFinished && (raceElapsed - leadRivalFinishedAt) >= 5.6) && player.s < GOAL_S',
        expectedOutcomeId: 'STATE_MISSED_WHIFF_CLOSED'
      },
      {
        caseId: 'CASE_2_MODERATE_MID_INPUT',
        concreteInput: { dragAmplitudeNorm: 0.30, dragFrequencyHz: 0.60 },
        conditionFormula: 'player.s >= GOAL_S && leadRivalFinished === true && player.currentRank > 1',
        expectedOutcomeId: 'STATE_FUKU_RUNNER_UP'
      },
      {
        caseId: 'CASE_3_FULL_ACTIVE_SHOVE_INPUT',
        concreteInput: { dragAmplitudeNorm: 0.88, dragFrequencyHz: 2.10 },
        conditionFormula: 'player.s >= GOAL_S && (!leadRivalFinished || player.currentRank === 1)',
        expectedOutcomeId: 'STATE_ICHIBAN_FUKU'
      }
    ];

    var results = [];
    var allPassed = true;

    for (var c = 0; c < profiles.length; c++) {
      var prof = profiles[c];
      var sim = new RaceSimulation(20270101);
      sim.handleTap();

      var dt = 1 / 60;
      var t = 0;
      var prevNormX = 0;
      var sawShovedRunner = false;
      var sawPartingPack = false;
      var sawPlayerSurge = false;

      while (sim.phase === 'RACING' && t < 31.0) {
        t += dt;
        var amp = prof.concreteInput.dragAmplitudeNorm;
        var freq = prof.concreteInput.dragFrequencyHz;
        var normX = amp > 0 ? Math.sin(2 * Math.PI * freq * t) * amp : 0;
        var deltaNorm = normX - prevNormX;
        var velNorm = deltaNorm / dt;
        prevNormX = normX;

        sim.step(dt, {
          active: amp > 0,
          targetNormX: normX,
          dragDeltaNormX: deltaNorm,
          dragVelNormX: velNorm
        });

        for (var e = 0; e < sim.events.length; e++) {
          var ev = sim.events[e];
          if (ev.type === 'RUNNER_SHOVED') sawShovedRunner = true;
          if (ev.type === 'PACK_PARTED') sawPartingPack = true;
          if (ev.type === 'PLAYER_SURGE_START') sawPlayerSurge = true;
        }
        sim.events.length = 0;
      }

      var matched = (sim.outcomeId === prof.expectedOutcomeId);
      if (!matched) allPassed = false;

      results.push({
        caseId: prof.caseId,
        concreteInput: prof.concreteInput,
        conditionFormula: prof.conditionFormula,
        actualOutcomeId: sim.outcomeId,
        expectedOutcomeId: prof.expectedOutcomeId,
        passed: matched,
        finalRank: sim.player.currentRank,
        totalRunners: TOTAL_RUNNERS,
        packSplits: sim.player.packSplits,
        overtakenCount: sim.player.overtakenCount,
        kumadeCharms: sim.player.kumadeCharms,
        litRoadsideFukuCount: sim.litRoadsideFukuCount,
        propagationChainVerified: {
          elementA_runnerShoved: sawShovedRunner,
          elementB_packParted: sawPartingPack,
          elementC_playerSurged: sawPlayerSurge
        },
        structuralDisposition: JSON.parse(JSON.stringify(sim.sceneDisposition)),
        goalAchieved: sim.goalAchieved,
        goalFailed: sim.goalFailed,
        availableActions: sim.availableActions.slice()
      });
    }

    return {
      allPassed: allPassed,
      distinctOutcomesCount: [results[0].actualOutcomeId, results[1].actualOutcomeId, results[2].actualOutcomeId]
        .filter(function (v, idx, arr) { return arr.indexOf(v) === idx; }).length,
      cases: results
    };
  }

  global.RaceSimulation = RaceSimulation;
  global.TOTAL_FUKU_RUNNERS = TOTAL_RUNNERS;
  global.__verifyInteractiveStates = verifyInteractiveStates;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      RaceSimulation: RaceSimulation,
      TOTAL_RUNNERS: TOTAL_RUNNERS,
      verifyInteractiveStates: verifyInteractiveStates
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
