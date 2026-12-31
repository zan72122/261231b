/* global window, module */
(function (root) {
  'use strict';

  /**
   * 『トンネルの でぐちで ほしを キャッチ』状態遷移・等速3D運動シミュレーション核
   * - 見えている外の世界とトンネル内部で完全に同じスカラー速度 v で進行する幾何学経路
   * - 4段階のトンネル構造発展（0: まっすぐ → 1: 曲がり → 2: 出口2つ → 3: 曲がり＋出口2つ）
   * - 入力座標 (x, y, z) を条件分岐式で直接評価し、排他的な3種類以上の到達状態へ分岐
   * - 要素A(金の輪/星) → 要素B(出口の光予告・山腹明かり取り灯・出現判定器) → 要素C(ガラス瓶・出口飾り・次星加速・山変形) の多段状態伝播
   */

  const STAND_POS = { x: -4.72, y: 0.92, z: 2.15 };
  const JAR_MOUTH_POS = { x: 4.55, y: 1.76, z: 2.15 };
  const EXIT_SNAP_RADIUS = 2.25;
  const CAPTURE_RADIUS = 2.38;
  const STAND_DOCK_RADIUS = 1.65;

  // 到達状態ID定数（排他的分岐）
  const OUTCOME_STATES = {
    CAPTURE_SUCCESS: 'STATE_CAPTURE_SUCCESS',
    MISS_WRONG_EXIT: 'STATE_MISS_WRONG_EXIT',
    MISS_UNPLACED_STANDBY: 'STATE_MISS_UNPLACED_STANDBY'
  };

  function vec3(x, y, z) {
    return { x, y, z };
  }

  function cloneVec(v) {
    return { x: v.x, y: v.y, z: v.z };
  }

  function dist3(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  function dist2XY(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function lerpVec(a, b, t) {
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t
    };
  }

  function catmullRomPoint(pts, t) {
    const n = pts.length - 1;
    const scaled = Math.max(0, Math.min(1, t)) * n;
    const seg = Math.min(n - 1, Math.floor(scaled));
    const lt = scaled - seg;
    const p0 = pts[Math.max(0, seg - 1)];
    const p1 = pts[seg];
    const p2 = pts[Math.min(n, seg + 1)];
    const p3 = pts[Math.min(n, seg + 2)];

    const tt = lt * lt;
    const ttt = tt * lt;
    return {
      x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * lt + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * tt + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * ttt),
      y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * lt + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * tt + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * ttt),
      z: 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * lt + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * tt + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * ttt)
    };
  }

  /**
   * 折れ線／スプラインを弧長テーブル化し、任意の進行距離 s に対して完全な等速位置を返す
   */
  function buildArcLengthPath(controlPoints, isSmoothCurve) {
    const samples = [];
    const sampleCount = isSmoothCurve ? 40 : controlPoints.length;
    if (!isSmoothCurve) {
      for (let i = 0; i < controlPoints.length; i++) {
        samples.push(cloneVec(controlPoints[i]));
      }
    } else {
      for (let i = 0; i <= sampleCount; i++) {
        samples.push(catmullRomPoint(controlPoints, i / sampleCount));
      }
    }

    const cumLen = [0];
    let total = 0;
    for (let i = 1; i < samples.length; i++) {
      total += dist3(samples[i - 1], samples[i]);
      cumLen.push(total);
    }

    return {
      samples,
      cumLen,
      totalLength: Math.max(0.001, total),
      pointAtDistance(d) {
        const clamped = Math.max(0, Math.min(this.totalLength, d));
        for (let i = 1; i < this.cumLen.length; i++) {
          if (clamped <= this.cumLen[i] || i === this.cumLen.length - 1) {
            const segStart = this.cumLen[i - 1];
            const segLen = Math.max(0.0001, this.cumLen[i] - segStart);
            const t = (clamped - segStart) / segLen;
            return lerpVec(this.samples[i - 1], this.samples[i], t);
          }
        }
        return cloneVec(this.samples[this.samples.length - 1]);
      },
      tangentAtDistance(d) {
        const pA = this.pointAtDistance(Math.max(0, d - 0.08));
        const pB = this.pointAtDistance(Math.min(this.totalLength, d + 0.08));
        const len = Math.max(0.0001, dist3(pA, pB));
        return {
          x: (pB.x - pA.x) / len,
          y: (pB.y - pA.y) / len,
          z: (pB.z - pA.z) / len
        };
      }
    };
  }

  /**
   * 4段階のトンネル定義（第1段階: まっすぐ → 第2段階: 曲がり → 第3段階: 出口2つ → 第4段階: 曲がり＋出口2つ）
   */
  const STAGE_DEFINITIONS = [
    {
      id: 0,
      key: 'STRAIGHT_TUNNEL',
      entryPos: vec3(-2.85, 2.35, -2.55),
      entryFacing: vec3(-0.74, 0.13, -0.66),
      mountainStyle: 'straight',
      exits: [
        {
          id: 0,
          pos: vec3(0.65, 1.72, 0.58),
          ambushPos: vec3(0.65, 1.72, 1.12),
          normal: vec3(0.55, 0, 0.83),
          // 外部進入ベクトル (-8.45,3.36,-7.56)->(-2.85,2.35,-2.55) = (+5.60,-1.01,+5.01) と完全同一直線
          approachStart: vec3(-8.45, 3.36, -7.56),
          tunnelControlPoints: [
            vec3(-2.85, 2.35, -2.55),
            vec3(0.65, 1.72, 0.58)
          ],
          isCurved: false
        }
      ]
    },
    {
      id: 1,
      key: 'CURVED_TUNNEL',
      entryPos: vec3(-2.95, 2.38, -2.55),
      entryFacing: vec3(-0.74, 0.13, -0.66),
      mountainStyle: 'curved',
      exits: [
        {
          id: 0,
          pos: vec3(2.45, 1.68, 1.38),
          ambushPos: vec3(2.45, 1.68, 1.94),
          normal: vec3(0.22, 0, 0.97),
          approachStart: vec3(-8.55, 3.38, -7.56),
          tunnelControlPoints: [
            vec3(-2.95, 2.38, -2.55),
            vec3(-0.75, 2.12, -1.55),
            vec3(1.85, 1.90, -0.55),
            vec3(2.45, 1.68, 1.38)
          ],
          isCurved: true
        }
      ]
    },
    {
      id: 2,
      key: 'DUAL_EXIT_TUNNEL',
      entryPos: vec3(0.0, 2.52, -2.75),
      entryFacing: vec3(0.0, 0.18, -0.98),
      mountainStyle: 'dual',
      exits: [
        {
          id: 0,
          pos: vec3(-2.55, 1.68, 1.40),
          ambushPos: vec3(-2.55, 1.68, 1.96),
          normal: vec3(-0.18, 0, 0.98),
          approachStart: vec3(3.75, 3.45, -8.10),
          tunnelControlPoints: [
            vec3(0.0, 2.52, -2.75),
            vec3(-1.35, 2.08, -0.75),
            vec3(-2.55, 1.68, 1.40)
          ],
          isCurved: false
        },
        {
          id: 1,
          pos: vec3(2.55, 1.68, 1.40),
          ambushPos: vec3(2.55, 1.68, 1.96),
          normal: vec3(0.18, 0, 0.98),
          approachStart: vec3(-3.75, 3.45, -8.10),
          tunnelControlPoints: [
            vec3(0.0, 2.52, -2.75),
            vec3(1.35, 2.08, -0.75),
            vec3(2.55, 1.68, 1.40)
          ],
          isCurved: false
        }
      ]
    },
    {
      id: 3,
      key: 'CURVED_DUAL_TUNNEL',
      entryPos: vec3(-2.65, 2.46, -2.68),
      entryFacing: vec3(-0.55, 0.16, -0.82),
      mountainStyle: 'curved_dual',
      exits: [
        {
          id: 0,
          pos: vec3(-2.35, 1.68, 1.44),
          ambushPos: vec3(-2.35, 1.68, 2.00),
          normal: vec3(-0.14, 0, 0.99),
          approachStart: vec3(-6.90, 3.40, -7.85),
          tunnelControlPoints: [
            vec3(-2.65, 2.46, -2.68),
            vec3(-2.50, 2.05, -0.60),
            vec3(-2.35, 1.68, 1.44)
          ],
          isCurved: false
        },
        {
          id: 1,
          pos: vec3(2.75, 1.68, 1.38),
          ambushPos: vec3(2.75, 1.68, 1.94),
          normal: vec3(0.24, 0, 0.97),
          approachStart: vec3(-7.65, 3.44, -7.45),
          tunnelControlPoints: [
            vec3(-2.65, 2.46, -2.68),
            vec3(0.25, 2.18, -1.55),
            vec3(2.35, 1.90, -0.45),
            vec3(2.75, 1.68, 1.38)
          ],
          isCurved: true
        }
      ]
    }
  ];

  // 段階進行の閾値（捕まえた星の数：文字・数字には出さず瓶の見た目で進行）
  const STAGE_THRESHOLDS = [0, 3, 6, 10];

  function computeStarSpeed(caughtCount) {
    // 捕まえるたびに単調増加（v(n+1) > v(n) を常に満たしつつ子どもが楽しく追える上限設計）
    const base = 4.65;
    const curve = 5.85 * (1 - Math.exp(-caughtCount * 0.11));
    const linearTail = Math.min(2.8, caughtCount * 0.06);
    return base + curve + linearTail;
  }

  class TunnelSimulation {
    constructor(options) {
      const opts = options || {};
      this.callbacks = opts.callbacks || {};
      this.deterministicBranchQueue = Array.isArray(opts.branchQueue) ? opts.branchQueue.slice() : null;
      this.reset();
    }

    reset() {
      this.stageIndex = 0;
      this.caughtStarCount = 0;
      this.missCount = 0;
      this.starSpeed = computeStarSpeed(0);
      this.branchCounter = 0;
      this.lastOutcomeState = null;
      this.stageMorphTimer = 0;

      // 溜まるもの1：ガラス瓶の中の星リスト
      this.jarStars = [];
      // 溜まるもの2：各段階・出口ごとの金の輪の飾り個数（山全体でも蓄積を引き継ぎ増え続ける）
      this.totalOrnamentCount = 0;
      this.portalOrnaments = [0, 0];

      // 要素A：金の輪（初期位置は左前の控えめな二股木製クレードル架台）
      this.ring = {
        pos: cloneVec(STAND_POS),
        targetPos: cloneVec(STAND_POS),
        mode: 'DOCKED_ON_STAND', // 'DOCKED_ON_STAND' | 'DRAGGING' | 'AMBUSH_LOCKED' | 'FIELD_UNALIGNED'
        isArmed: false,
        snappedExitId: -1,
        captureAnimTimer: 0,
        missWobbleTimer: 0,
        lastInputPos: null
      };

      // 待機台の誘い光リング
      this.standHaloActive = true;

      // カメラ遠近変化用ターゲットオフセット（操作座標に応じて透視カメラ位置が実際に変化）
      this.cameraFocus = {
        offsetX: 0,
        offsetY: 0,
        offsetZ: 0,
        orbitYaw: 0,
        orbitPitch: 0
      };

      this._buildCurrentStagePaths();
      this._spawnNewStar(0);
    }

    _buildCurrentStagePaths() {
      const def = STAGE_DEFINITIONS[this.stageIndex];
      this.currentStageDef = def;
      this.exits = def.exits.map((ex, idx) => {
        const approachPath = buildArcLengthPath([ex.approachStart, def.entryPos], false);
        const tunnelPath = buildArcLengthPath(ex.tunnelControlPoints, ex.isCurved);
        return {
          id: ex.id,
          pos: cloneVec(ex.pos),
          ambushPos: cloneVec(ex.ambushPos),
          normal: cloneVec(ex.normal),
          approachPath,
          tunnelPath,
          premonitionActive: false,
          premonitionIntensity: 0,
          missBoingTimer: 0,
          ornamentCount: this.portalOrnaments[idx] || 0
        };
      });
    }

    _chooseNextExitIndex() {
      if (this.exits.length <= 1) return 0;
      if (this.deterministicBranchQueue && this.deterministicBranchQueue.length > 0) {
        return this.deterministicBranchQueue.shift() % this.exits.length;
      }
      // 偏りなく両方から出る予測遊び用シーケンス
      const pattern = [0, 1, 0, 1, 1, 0, 1, 0];
      const pick = pattern[this.branchCounter % pattern.length];
      this.branchCounter += 1;
      return pick % this.exits.length;
    }

    _spawnNewStar(forcedExitId) {
      const targetExitId = (typeof forcedExitId === 'number' && forcedExitId >= 0 && forcedExitId < this.exits.length)
        ? forcedExitId
        : this._chooseNextExitIndex();
      const exitObj = this.exits[targetExitId];

      this.exits.forEach((ex) => {
        ex.premonitionActive = false;
        ex.premonitionIntensity = 0;
      });

      this.star = {
        phase: 'APPROACHING_OUTSIDE', // 'APPROACHING_OUTSIDE' | 'INSIDE_TUNNEL' | 'MAGNET_ABSORBING' | 'FLYING_TO_JAR' | 'RECIRCULATING' | 'STANDBY_FLYBY_LOOP'
        targetExitId,
        speed: this.starSpeed, // 外でもトンネル内でも完全に同一速度
        distanceTraveled: 0,
        tunnelProgress: 0,
        pos: cloneVec(exitObj.approachPath.samples[0]),
        tangent: exitObj.approachPath.tangentAtDistance(0),
        visibleOutside: true,
        phaseTimer: 0,
        phaseDuration: 0,
        arcStartPos: null,
        arcMidPos: null,
        arcEndPos: null,
        lastTickStep: -1,
        recirculateCount: 0
      };
    }

    /**
     * ユーザー操作座標 inputWorldPos = {x, y, z} を直接評価して金の輪の状態とカメラ視差を更新する
     */
    applyPointerInput(inputWorldPos, eventType) {
      if (!inputWorldPos || typeof inputWorldPos.x !== 'number' || typeof inputWorldPos.y !== 'number') {
        return this.ring.mode;
      }

      const clamped = {
        x: Math.max(-7.2, Math.min(7.2, inputWorldPos.x)),
        y: Math.max(0.75, Math.min(4.8, inputWorldPos.y)),
        z: typeof inputWorldPos.z === 'number' ? inputWorldPos.z : 1.95
      };
      this.ring.lastInputPos = cloneVec(clamped);

      // 最寄りのトンネル出口との距離を評価
      let nearestExit = null;
      let nearestExitDist = Infinity;
      for (let i = 0; i < this.exits.length; i++) {
        const d = dist2XY(clamped, this.exits[i].ambushPos);
        if (d < nearestExitDist) {
          nearestExitDist = d;
          nearestExit = this.exits[i];
        }
      }

      const standDist = dist2XY(clamped, STAND_POS);

      // 条件分岐式：入力座標と出口・待機台との距離を直接判定
      if (nearestExit && nearestExitDist <= EXIT_SNAP_RADIUS) {
        const changedExit = this.ring.snappedExitId !== nearestExit.id || this.ring.mode !== 'AMBUSH_LOCKED';
        this.ring.targetPos = cloneVec(nearestExit.ambushPos);
        if (eventType === 'up' || eventType === 'tap') {
          this.ring.pos = cloneVec(nearestExit.ambushPos);
        }
        this.ring.mode = 'AMBUSH_LOCKED';
        this.ring.isArmed = true;
        this.ring.snappedExitId = nearestExit.id;
        this.standHaloActive = false;
        if (changedExit && this.callbacks.onRingSnap) {
          this.callbacks.onRingSnap(nearestExit.id);
        }
      } else if (standDist <= STAND_DOCK_RADIUS && (eventType === 'up' || eventType === 'tap')) {
        this.ring.targetPos = cloneVec(STAND_POS);
        this.ring.pos = cloneVec(STAND_POS);
        this.ring.mode = 'DOCKED_ON_STAND';
        this.ring.isArmed = false;
        this.ring.snappedExitId = -1;
        this.standHaloActive = true;
      } else {
        this.ring.targetPos = cloneVec(clamped);
        if (eventType === 'down') {
          if (this.callbacks.onRingPickup) this.callbacks.onRingPickup();
        }
        this.ring.mode = eventType === 'move' || eventType === 'down' ? 'DRAGGING' : 'FIELD_UNALIGNED';
        this.ring.isArmed = true;
        this.ring.snappedExitId = -1;
        this.standHaloActive = false;
      }

      // 操作に応じて透視カメラの視点オフセットが実際に3D移動し、遠近視差が変化する
      this.cameraFocus.offsetX = Math.max(-2.4, Math.min(2.4, this.ring.targetPos.x * 0.38));
      this.cameraFocus.offsetY = Math.max(-0.45, Math.min(1.0, (this.ring.targetPos.y - 1.75) * 0.32));
      this.cameraFocus.offsetZ = (this.ring.mode === 'AMBUSH_LOCKED') ? -0.75 : 0.0;

      return this.ring.mode;
    }

    applyCameraOrbitDrag(deltaYaw, deltaPitch) {
      this.cameraFocus.orbitYaw = Math.max(-0.38, Math.min(0.38, this.cameraFocus.orbitYaw + deltaYaw));
      this.cameraFocus.orbitPitch = Math.max(-0.18, Math.min(0.24, this.cameraFocus.orbitPitch + deltaPitch));
    }

    /**
     * 毎フレーム更新：要素間の状態参照と判定によって駆動する状態伝播ループ
     */
    step(dt) {
      const safeDt = Math.max(0.0001, Math.min(0.05, dt));

      // リング位置の滑らかな追従
      const lerpRate = Math.min(1, safeDt * 18);
      this.ring.pos.x += (this.ring.targetPos.x - this.ring.pos.x) * lerpRate;
      this.ring.pos.y += (this.ring.targetPos.y - this.ring.pos.y) * lerpRate;
      this.ring.pos.z += (this.ring.targetPos.z - this.ring.pos.z) * lerpRate;

      if (this.ring.captureAnimTimer > 0) {
        this.ring.captureAnimTimer = Math.max(0, this.ring.captureAnimTimer - safeDt);
      }
      if (this.ring.missWobbleTimer > 0) {
        this.ring.missWobbleTimer = Math.max(0, this.ring.missWobbleTimer - safeDt);
      }
      if (this.stageMorphTimer > 0) {
        this.stageMorphTimer = Math.max(0, this.stageMorphTimer - safeDt);
      }

      for (let i = 0; i < this.exits.length; i++) {
        if (this.exits[i].missBoingTimer > 0) {
          this.exits[i].missBoingTimer = Math.max(0, this.exits[i].missBoingTimer - safeDt);
        }
      }

      const s = this.star;
      const activeExit = this.exits[s.targetExitId];

      if (s.phase === 'APPROACHING_OUTSIDE') {
        s.visibleOutside = true;
        s.tunnelProgress = 0;
        s.distanceTraveled += s.speed * safeDt;
        const approachLen = activeExit.approachPath.totalLength;
        if (s.distanceTraveled < approachLen) {
          s.pos = activeExit.approachPath.pointAtDistance(s.distanceTraveled);
          s.tangent = activeExit.approachPath.tangentAtDistance(s.distanceTraveled);
        } else {
          // 余剰距離をそのままトンネル内部へ持ち越し、速度を一瞬も変えずに進入する
          const carryOver = s.distanceTraveled - approachLen;
          const tunnelLen = Math.max(0.001, activeExit.tunnelPath.totalLength);
          s.phase = 'INSIDE_TUNNEL';
          s.distanceTraveled = carryOver;
          s.tunnelProgress = Math.max(0, Math.min(1, carryOver / tunnelLen));
          s.visibleOutside = false;
          s.lastTickStep = -1;
          s.pos = activeExit.tunnelPath.pointAtDistance(carryOver);
          s.tangent = activeExit.tunnelPath.tangentAtDistance(carryOver);
          if (this.callbacks.onStarEnterTunnel) {
            this.callbacks.onStarEnterTunnel(s.speed);
          }
        }
      } else if (s.phase === 'INSIDE_TUNNEL') {
        s.visibleOutside = false;
        // トンネル内部でも見えている時と全く同じ速度 s.speed で進行
        s.distanceTraveled += s.speed * safeDt;
        const tunnelLen = activeExit.tunnelPath.totalLength;
        const remaining = tunnelLen - s.distanceTraveled;
        s.tunnelProgress = Math.max(0, Math.min(1, s.distanceTraveled / Math.max(0.001, tunnelLen)));

        // トンネル内の等速リズム音ステップ
        const tickStep = Math.floor(s.distanceTraveled / 1.35);
        if (tickStep > s.lastTickStep && remaining > 0.25) {
          s.lastTickStep = tickStep;
          if (this.callbacks.onTunnelTick) {
            this.callbacks.onTunnelTick(tickStep);
          }
        }

        // 【状態伝播 第1段】要素S(星)の残り距離を参照して要素B(出口門)の「光の予告」状態を発火
        const premonitionLeadDist = Math.min(tunnelLen * 0.86, Math.max(2.85, s.speed * 0.74));
        if (remaining <= premonitionLeadDist && remaining > 0) {
          if (!activeExit.premonitionActive) {
            activeExit.premonitionActive = true;
            if (this.callbacks.onExitPremonition) {
              this.callbacks.onExitPremonition(activeExit.id);
            }
          }
          activeExit.premonitionIntensity = Math.min(1, 1 - (remaining / premonitionLeadDist) * 0.68);
        }

        if (s.distanceTraveled < tunnelLen) {
          s.pos = activeExit.tunnelPath.pointAtDistance(s.distanceTraveled);
          s.tangent = activeExit.tunnelPath.tangentAtDistance(s.distanceTraveled);
        } else {
          // 星が出口に到達！要素A(金の輪)の状態・座標を条件式で直接評価して3つの排他的状態へ分岐
          s.pos = cloneVec(activeExit.pos);
          s.tunnelProgress = 0;
          s.visibleOutside = true;
          activeExit.premonitionActive = false;
          activeExit.premonitionIntensity = 0;
          this._evaluateEmergenceBranch(activeExit);
        }
      } else if (s.phase === 'MAGNET_ABSORBING') {
        // 【連鎖：輪への吸着】金の輪の中心へ磁石のように吸い寄せられる
        s.visibleOutside = true;
        s.tunnelProgress = 0;
        s.phaseTimer += safeDt;
        const t = Math.min(1, s.phaseTimer / s.phaseDuration);
        const ease = 1 - Math.pow(1 - t, 3);
        s.pos = lerpVec(s.arcStartPos, this.ring.pos, ease);
        if (t >= 1) {
          // 【状態伝播 第2段】吸着完了 → ガラス瓶への飛行フェーズへ遷移
          s.phase = 'FLYING_TO_JAR';
          s.phaseTimer = 0;
          s.phaseDuration = 0.52;
          s.arcStartPos = cloneVec(this.ring.pos);
          s.arcEndPos = cloneVec(JAR_MOUTH_POS);
          s.arcMidPos = vec3(
            (s.arcStartPos.x + JAR_MOUTH_POS.x) * 0.5,
            Math.max(s.arcStartPos.y, JAR_MOUTH_POS.y) + 2.25,
            (s.arcStartPos.z + JAR_MOUTH_POS.z) * 0.5 + 0.42
          );
        }
      } else if (s.phase === 'FLYING_TO_JAR') {
        s.visibleOutside = true;
        s.tunnelProgress = 0;
        s.phaseTimer += safeDt;
        const t = Math.min(1, s.phaseTimer / s.phaseDuration);
        // 2次ベジェ放物線でガラス瓶の口へ吸い込まれる
        const inv = 1 - t;
        s.pos = {
          x: inv * inv * s.arcStartPos.x + 2 * inv * t * s.arcMidPos.x + t * t * s.arcEndPos.x,
          y: inv * inv * s.arcStartPos.y + 2 * inv * t * s.arcMidPos.y + t * t * s.arcEndPos.y,
          z: inv * inv * s.arcStartPos.z + 2 * inv * t * s.arcMidPos.z + t * t * s.arcEndPos.z
        };
        if (t >= 1) {
          this._completeJarDeposit(s.targetExitId);
        }
      } else if (s.phase === 'RECIRCULATING' || s.phase === 'STANDBY_FLYBY_LOOP') {
        // 外しても星は消えずに山の上をコミカルに周回して次の出口へ向かう入口へ戻る
        s.visibleOutside = true;
        s.tunnelProgress = 0;
        s.phaseTimer += safeDt;
        const t = Math.min(1, s.phaseTimer / s.phaseDuration);
        const inv = 1 - t;
        s.pos = {
          x: inv * inv * s.arcStartPos.x + 2 * inv * t * s.arcMidPos.x + t * t * s.arcEndPos.x,
          y: inv * inv * s.arcStartPos.y + 2 * inv * t * s.arcMidPos.y + t * t * s.arcEndPos.y,
          z: inv * inv * s.arcStartPos.z + 2 * inv * t * s.arcMidPos.z + t * t * s.arcEndPos.z
        };
        if (t >= 1) {
          // 消えずにそのまま次の出口ルートへ再進入！
          const nextExitId = (this.exits.length > 1)
            ? ((s.targetExitId + 1) % this.exits.length)
            : 0;
          const nextExit = this.exits[nextExitId];
          s.targetExitId = nextExitId;
          s.phase = 'INSIDE_TUNNEL';
          s.distanceTraveled = 0;
          s.tunnelProgress = 0;
          s.visibleOutside = false;
          s.lastTickStep = -1;
          s.recirculateCount += 1;
          s.pos = cloneVec(this.currentStageDef.entryPos);
          s.tangent = nextExit.tunnelPath.tangentAtDistance(0);
          if (this.callbacks.onStarEnterTunnel) {
            this.callbacks.onStarEnterTunnel(s.speed);
          }
        }
      }
    }

    /**
     * 出口出現時の排他的3分岐判定（自動補正なし）
     */
    _evaluateEmergenceBranch(activeExit) {
      const ringToExitDist = dist3(this.ring.targetPos, activeExit.ambushPos);
      const liveRingDist = Math.min(ringToExitDist, dist3(this.ring.pos, activeExit.ambushPos));

      if (this.ring.isArmed && liveRingDist <= CAPTURE_RADIUS) {
        // 分岐1：目標成立状態 STATE_CAPTURE_SUCCESS
        this.lastOutcomeState = OUTCOME_STATES.CAPTURE_SUCCESS;
        this.ring.captureAnimTimer = 0.45;
        this.star.phase = 'MAGNET_ABSORBING';
        this.star.phaseTimer = 0;
        this.star.phaseDuration = 0.24;
        this.star.arcStartPos = cloneVec(activeExit.pos);
        if (this.callbacks.onRingCatch) {
          this.callbacks.onRingCatch(activeExit.id, this.caughtStarCount + 1);
        }
      } else if (this.ring.isArmed && liveRingDist > CAPTURE_RADIUS) {
        // 分岐2：自動補正を行わない目標不成立状態①（別出口または射程外待ち伏せによる空振り周回）
        this.lastOutcomeState = OUTCOME_STATES.MISS_WRONG_EXIT;
        this.missCount += 1;
        this.ring.missWobbleTimer = 0.55;
        activeExit.missBoingTimer = 0.65;
        this._startRecirculationArc(activeExit, 'RECIRCULATING');
        if (this.callbacks.onStarMiss) {
          this.callbacks.onStarMiss(activeExit.id, OUTCOME_STATES.MISS_WRONG_EXIT);
        }
      } else {
        // 分岐3：自動補正を行わない目標不成立状態②（待機台未配置による素通り周回）
        this.lastOutcomeState = OUTCOME_STATES.MISS_UNPLACED_STANDBY;
        this.missCount += 1;
        this.standHaloActive = true;
        activeExit.missBoingTimer = 0.45;
        this._startRecirculationArc(activeExit, 'STANDBY_FLYBY_LOOP');
        if (this.callbacks.onStarMiss) {
          this.callbacks.onStarMiss(activeExit.id, OUTCOME_STATES.MISS_UNPLACED_STANDBY);
        }
      }
    }

    _startRecirculationArc(activeExit, phaseName) {
      const entryPos = this.currentStageDef.entryPos;
      const sideSign = activeExit.pos.x >= 0 ? 1 : -1;
      const startPos = cloneVec(activeExit.pos);
      const midPos = vec3(
        activeExit.pos.x + sideSign * 3.1,
        5.85,
        (activeExit.pos.z + entryPos.z) * 0.5 + 1.55
      );
      const approxArcLen = dist3(startPos, midPos) + dist3(midPos, entryPos);
      this.star.phase = phaseName;
      this.star.phaseTimer = 0;
      // 外の周回でも星の速度に応じた自然な所要時間
      this.star.phaseDuration = Math.max(0.75, Math.min(1.65, approxArcLen / (this.star.speed * 1.15)));
      this.star.arcStartPos = startPos;
      this.star.arcMidPos = midPos;
      this.star.arcEndPos = cloneVec(entryPos);
    }

    /**
     * 【状態伝播 第3段】ガラス瓶への蓄積 ＋ 出口の金の輪飾り増加 ＋ 次の星の加速 ＋ 段階発展判定
     */
    _completeJarDeposit(capturedExitId) {
      this.caughtStarCount += 1;
      this.totalOrnamentCount += 1;

      // 1. ガラス瓶（最大胴半径0.51m・高さ1.18m）の内部積層座標を決定
      const layerIdx = Math.floor((this.caughtStarCount - 1) / 4);
      const slotInLayer = (this.caughtStarCount - 1) % 4;
      const angle = slotInLayer * (Math.PI * 0.5) + layerIdx * 0.65;
      const radial = (this.caughtStarCount === 1) ? 0.0 : 0.16 + (slotInLayer % 2) * 0.075;
      const localY = Math.min(0.96, 0.14 + layerIdx * 0.145 + (slotInLayer * 0.025));
      this.jarStars.push({
        index: this.caughtStarCount - 1,
        localOffset: vec3(Math.cos(angle) * radial, localY, Math.sin(angle) * radial),
        rotY: angle * 1.7
      });

      // 2. 捕まえたトンネル出口の「金の輪の飾り」が1つ増える
      const slot = Math.min(this.portalOrnaments.length - 1, Math.max(0, capturedExitId));
      this.portalOrnaments[slot] = (this.portalOrnaments[slot] || 0) + 1;
      if (this.exits[slot]) {
        this.exits[slot].ornamentCount = this.portalOrnaments[slot];
      }

      // 3. 次の星が必ず速くなる
      const prevSpeed = this.starSpeed;
      this.starSpeed = computeStarSpeed(this.caughtStarCount);

      if (this.callbacks.onJarDeposit) {
        this.callbacks.onJarDeposit({
          caughtStarCount: this.caughtStarCount,
          capturedExitId,
          exitOrnamentCount: this.portalOrnaments[slot],
          totalOrnamentCount: this.totalOrnamentCount,
          prevSpeed,
          nextSpeed: this.starSpeed
        });
      }

      // 4. トンネル段階の進化判定（第1段階→第2段階→第3段階→第4段階）
      let nextStage = this.stageIndex;
      for (let st = STAGE_THRESHOLDS.length - 1; st >= 0; st--) {
        if (this.caughtStarCount >= STAGE_THRESHOLDS[st]) {
          nextStage = st;
          break;
        }
      }

      if (nextStage > this.stageIndex) {
        this.stageIndex = nextStage;
        this.stageMorphTimer = 1.1;
        this._buildCurrentStagePaths();
        // 新しいトンネル形状を見てプレイヤー自身が輪を置き直せるよう待機台へ戻す
        this.ring.targetPos = cloneVec(STAND_POS);
        this.ring.pos = cloneVec(STAND_POS);
        this.ring.mode = 'DOCKED_ON_STAND';
        this.ring.isArmed = false;
        this.ring.snappedExitId = -1;
        this.standHaloActive = true;
        if (this.callbacks.onStageEvolution) {
          this.callbacks.onStageEvolution(this.stageIndex, this.currentStageDef);
        }
      }

      // 次の星が新しい速度で夜空から現れる
      this._spawnNewStar();
    }

    getSnapshot() {
      return {
        stageIndex: this.stageIndex,
        stageKey: this.currentStageDef.key,
        caughtStarCount: this.caughtStarCount,
        jarStarCount: this.jarStars.length,
        totalOrnamentCount: this.totalOrnamentCount,
        portalOrnaments: this.portalOrnaments.slice(),
        starSpeed: this.starSpeed,
        lastOutcomeState: this.lastOutcomeState,
        standHaloActive: this.standHaloActive,
        ringMode: this.ring.mode,
        ringArmed: this.ring.isArmed,
        ringSnappedExitId: this.ring.snappedExitId,
        ringPos: cloneVec(this.ring.pos),
        starPhase: this.star.phase,
        starTargetExitId: this.star.targetExitId,
        starTunnelProgress: this.star.tunnelProgress || 0,
        starPos: cloneVec(this.star.pos),
        recirculateInterceptAvailable: this.star.phase === 'RECIRCULATING'
      };
    }
  }

  /**
   * 完了条件4 検証用アサーション関数
   * 有効入力範囲 x∈[-7.2,+7.2], y∈[0.75,4.8] 内の3つの異なる具体的入力値を条件式に代入し、
   * 3種類の排他的到達状態IDへ遷移すること・構造変化が発生することを決定論的に検証する。
   */
  function verifyInteractiveStates() {
    const results = [];

    // 検証は出口が2つある第3段階（STAGE_3_DUAL_EXIT: 左出口 x=-2.55, 右出口 x=+2.55、星の目標出口=0(左)）および初期待機台で実施
    function runScenario(inputVec, label) {
      const sim = new TunnelSimulation({ branchQueue: [0, 1] });
      // 第3段階（出口2つ）へセットし、左出口(id=0)へ向かう星を生成
      sim.stageIndex = 2;
      sim._buildCurrentStagePaths();
      sim._spawnNewStar(0);
      const speedBefore = sim.starSpeed;

      if (inputVec !== null) {
        sim.applyPointerInput(inputVec, 'up');
      }

      // 星が進入→トンネル内通過→出口出現・結果確定まで進める
      let guard = 0;
      while (sim.lastOutcomeState === null && guard < 600) {
        sim.step(1 / 60);
        guard++;
      }
      const outcomeAtEmergence = sim.lastOutcomeState;
      const phaseAtEmergence = sim.star.phase;

      // キャッチ成立時はガラス瓶への格納完了まで進めて蓄積構造変化を確認
      if (outcomeAtEmergence === OUTCOME_STATES.CAPTURE_SUCCESS) {
        let settleGuard = 0;
        while (sim.caughtStarCount === 0 && settleGuard < 180) {
          sim.step(1 / 60);
          settleGuard++;
        }
      }

      const snap = sim.getSnapshot();
      return {
        label,
        input: inputVec,
        outcomeStateId: outcomeAtEmergence,
        emergenceStarPhase: phaseAtEmergence,
        ringMode: snap.ringMode,
        ringArmed: snap.ringArmed,
        jarStarCount: snap.jarStarCount,
        leftExitOrnaments: snap.portalOrnaments[0],
        speedAccelerated: snap.starSpeed > speedBefore,
        standHaloActive: snap.standHaloActive,
        recirculateInterceptAvailable: phaseAtEmergence === 'RECIRCULATING'
      };
    }

    // 1. 最小側／待機台座標入力 (x=-5.0, y=1.45, z=2.85) → STATE_MISS_UNPLACED_STANDBY
    const case1 = runScenario({ x: -5.0, y: 1.45, z: 2.85 }, 'Case1_StandbyInput');
    // 2. 目標出口（左出口中央付近）座標入力 (x=-2.50, y=1.70, z=1.96) → STATE_CAPTURE_SUCCESS
    const case2 = runScenario({ x: -2.50, y: 1.70, z: 1.96 }, 'Case2_TargetExitInput');
    // 3. 逆方向選択肢（右出口）座標入力 (x=2.55, y=1.70, z=1.96) → STATE_MISS_WRONG_EXIT
    const case3 = runScenario({ x: 2.55, y: 1.70, z: 1.96 }, 'Case3_OppositeExitInput');

    results.push(case1, case2, case3);

    const uniqueStates = new Set(results.map((r) => r.outcomeStateId));
    const passed =
      uniqueStates.size === 3 &&
      case1.outcomeStateId === OUTCOME_STATES.MISS_UNPLACED_STANDBY &&
      case1.ringArmed === false &&
      case1.jarStarCount === 0 &&
      case2.outcomeStateId === OUTCOME_STATES.CAPTURE_SUCCESS &&
      case2.jarStarCount === 1 &&
      case2.leftExitOrnaments === 1 &&
      case2.speedAccelerated === true &&
      case3.outcomeStateId === OUTCOME_STATES.MISS_WRONG_EXIT &&
      case3.ringArmed === true &&
      case3.jarStarCount === 0 &&
      case3.recirculateInterceptAvailable === true;

    if (!passed) {
      throw new Error('Interactive state verification failed: ' + JSON.stringify(results));
    }

    return { passed, results };
  }

  const exported = {
    STAND_POS,
    JAR_MOUTH_POS,
    EXIT_SNAP_RADIUS,
    CAPTURE_RADIUS,
    STAND_DOCK_RADIUS,
    OUTCOME_STATES,
    STAGE_DEFINITIONS,
    STAGE_THRESHOLDS,
    computeStarSpeed,
    TunnelSimulation,
    verifyInteractiveStates
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
  if (root) {
    root.TunnelSim = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
