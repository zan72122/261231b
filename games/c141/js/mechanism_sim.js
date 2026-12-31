/**
 * mechanism_sim.js
 * 「ブロックの うらがわで はたらく」独立機構・物理シミュレーションモジュール
 *
 * 核の指示文の物量・仕様：
 * - 背面スロット：横5列 × 縦6段（計30マス）
 * - 一般化ピース形状：5種類（1マス単体塊、2連バー塊、3連バー塊、3連L字塊、2×2角塊）
 * - 作業資材色：5色（アイボリー、青磁色、オリーブ、琥珀色、テラコッタ）
 * - 両手作業装置：左右一対（2本）の機械式クランプアーム（バネ・減衰運動、開閉角物理量、把持力と慣性負荷によるスリップ落下判定）
 * - 3段階進行：
 *   第1段階：上部中央シュート1口、供給間隔 3.5秒（列完成2回で第2段階へ）
 *   第2段階：上部左右シュート2口、供給間隔 2.0秒、最大2個同時保持（列完成通算5回または供給通算15個で第3段階へ）
 *   第3段階：上部2口＋左右コンベアベルト2基（計4箇所）、供給間隔 1.3秒
 * - 連鎖（正の噛み合わせ整列連鎖／負の置き間違え玉突き崩落連鎖）と蓄積（完成ブロック層／左右隅の未処理ブロック山）
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.BlockBacksideSim = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const BOARD_COLS = 5;
  const BOARD_ROWS = 6;
  const CELL_SIZE = 0.82; // [m] 1マス実寸（5×6盤面＋上部シュート＋下部蓄積槽が一望できる最適スケール）
  const BOARD_ORIGIN_X = -((BOARD_COLS - 1) * CELL_SIZE) * 0.5; // -1.64m
  const BOARD_ORIGIN_Y = -0.68; // row=0 中心Y [m] (row=5上端 ≈ +3.83m)
  const GRAVITY = 9.8; // [m/s^2]

  // 権利配慮：一般化された5種類のブロック塊定義と5色の作業資材色
  const PIECE_TYPES = [
    {
      typeId: 'single_1',
      cells: [[0, 0]],
      width: 1,
      height: 1,
      mass: 1.25,
      colorKey: 'ivory',
      colorHex: 0xd8cfc0
    },
    {
      typeId: 'bar_2',
      cells: [[0, 0], [1, 0]],
      width: 2,
      height: 1,
      mass: 2.35,
      colorKey: 'celadon',
      colorHex: 0x4b8e85
    },
    {
      typeId: 'bar_3',
      cells: [[0, 0], [1, 0], [2, 0]],
      width: 3,
      height: 1,
      mass: 3.45,
      colorKey: 'olive',
      colorHex: 0x6f823c
    },
    {
      typeId: 'l_3',
      cells: [[0, 0], [1, 0], [0, 1]],
      width: 2,
      height: 2,
      mass: 3.4,
      colorKey: 'amber',
      colorHex: 0xc97b27
    },
    {
      typeId: 'quad_4',
      cells: [[0, 0], [1, 0], [0, 1], [1, 1]],
      width: 2,
      height: 2,
      mass: 4.4,
      colorKey: 'terracotta',
      colorHex: 0xb94d37
    }
  ];

  // 核の指示文の3段階物量テーブル
  const STAGE_CONFIGS = {
    1: {
      stage: 1,
      spawnInterval: 3.5,
      activeSources: ['chute_center'],
      maxHoldCount: 1
    },
    2: {
      stage: 2,
      spawnInterval: 2.0,
      activeSources: ['chute_left', 'chute_right'],
      maxHoldCount: 2
    },
    3: {
      stage: 3,
      spawnInterval: 1.3,
      activeSources: ['chute_left', 'chute_right', 'belt_left', 'belt_right'],
      maxHoldCount: 2
    }
  };

  // 供給口・受け皿・コンベアの3D空間座標定義
  const SUPPLY_SOURCES = {
    chute_center: {
      id: 'chute_center',
      kind: 'chute',
      spawnX: 0.0,
      spawnY: 4.85,
      spawnZ: 1.12,
      trayX: 0.0,
      trayY: 3.82,
      trayZ: 1.12
    },
    chute_left: {
      id: 'chute_left',
      kind: 'chute',
      spawnX: -1.35,
      spawnY: 4.85,
      spawnZ: 1.12,
      trayX: -1.35,
      trayY: 3.82,
      trayZ: 1.12
    },
    chute_right: {
      id: 'chute_right',
      kind: 'chute',
      spawnX: 1.35,
      spawnY: 4.85,
      spawnZ: 1.12,
      trayX: 1.35,
      trayY: 3.82,
      trayZ: 1.12
    },
    belt_left: {
      id: 'belt_left',
      kind: 'belt',
      dir: 1,
      spawnX: -4.35,
      stopX: -2.48,
      beltY: 1.32,
      beltZ: 1.24,
      beltSpeed: 1.35
    },
    belt_right: {
      id: 'belt_right',
      kind: 'belt',
      dir: -1,
      spawnX: 4.35,
      stopX: 2.48,
      beltY: 1.32,
      beltZ: 1.24,
      beltSpeed: 1.35
    }
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function colToWorldX(col, pieceWidth) {
    const centerCol = col + (pieceWidth - 1) * 0.5;
    return BOARD_ORIGIN_X + centerCol * CELL_SIZE;
  }

  function rowToWorldY(row, pieceHeight) {
    const centerRow = row + (pieceHeight - 1) * 0.5;
    return BOARD_ORIGIN_Y + centerRow * CELL_SIZE;
  }

  function worldXToCol(worldX, pieceWidth) {
    const w = pieceWidth || 1;
    const raw = (worldX - BOARD_ORIGIN_X) / CELL_SIZE - (w - 1) * 0.5;
    return clamp(Math.round(raw), 0, BOARD_COLS - w);
  }

  function computeCellsSignature(cells) {
    return cells.map((c) => c[0] + ',' + c[1]).join(';');
  }

  class DeterministicRNG {
    constructor(seed) {
      this.state = (seed >>> 0) || 0x2468ace1;
    }
    next() {
      let t = (this.state += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
  }

  class MechanismSim {
    constructor(options) {
      const opts = options || {};
      this.seed = opts.seed !== undefined ? opts.seed : 20261231;
      this.autoSpawn = opts.autoSpawn !== undefined ? opts.autoSpawn : true;
      this.reset(this.seed);
    }

    reset(seed) {
      if (seed !== undefined) this.seed = seed;
      this.rng = new DeterministicRNG(this.seed);
      this.time = 0;
      this.stage = 1;
      this.started = false;
      this.overloaded = false;

      this.nextPieceUid = 1;
      this.totalSpawned = 0;
      this.completedRowCount = 0;
      this.spawnTimer = 0.65;
      this.sourceCycleIndex = 0;

      this.lastOutcomeId = 'STATE_IDLE_READY';
      this.propagationLog = [];
      this.events = [];

      this.grid = [];
      for (let r = 0; r < BOARD_ROWS; r++) {
        this.grid.push(new Array(BOARD_COLS).fill(null));
      }

      this.pieces = [];
      this.completedLayers = [];
      this.overflowPile = [];
      this.pileHeightMap = [
        new Float32Array(12),
        new Float32Array(12)
      ];

      this.trays = {
        chute_center: { deflection: 0, vel: 0, pieceId: null },
        chute_left: { deflection: 0, vel: 0, pieceId: null },
        chute_right: { deflection: 0, vel: 0, pieceId: null }
      };

      this.belts = {
        belt_left: { phase: 0, speed: 0, damperStroke: 0 },
        belt_right: { phase: 0, speed: 0, damperStroke: 0 }
      };

      this.hydraulicPress = {
        state: 'IDLE',
        stroke: 0,
        targetRow: -1,
        timer: 0
      };

      this.arms = [
        this._createArmState(0, -1.42),
        this._createArmState(1, 1.42)
      ];

      this.dragState = {
        active: false,
        armIndex: -1,
        hoverCol: 2,
        pointerX: 0,
        pointerY: 1.1,
        lastMoveSpeed: 0,
        peakDragSpeed: 0
      };

      if (this.autoSpawn) {
        const first = this.spawnPiece('chute_center', 'bar_2');
        if (first) {
          // 起動直後から最初のピースが中央シュートの緩衝受け皿にちょこんと乗って待機している状態にする
          const src = SUPPLY_SOURCES.chute_center;
          first.mode = 'TRAY_REST';
          first.pos.y = src.trayY + first.height * CELL_SIZE * 0.5;
          first.vel.y = 0;
          this.trays.chute_center.pieceId = first.id;
          this.trays.chute_center.deflection = -0.09;
        }
      }
    }

    _createArmState(index, restX) {
      return {
        index: index,
        restPos: { x: restX, y: 0.42, z: 3.45 },
        pos: { x: restX, y: 0.42, z: 3.45 },
        vel: { x: 0, y: 0, z: 0 },
        acc: { x: 0, y: 0, z: 0 },
        target: { x: restX, y: 0.42, z: 3.45 },
        baseMass: 3.2,
        kSpring: 125.0,
        cDamp: 21.5,
        jawGap: 1.02,
        jawTarget: 1.02,
        jawVel: 0,
        baseClampForce: 54.0,
        muGrip: 0.85,
        heldPieceId: null,
        swayPhase: index * Math.PI * 0.75,
        swayOffset: { x: 0, y: 0 },
        pushAnimTimer: 0
      };
    }

    getHeldCount() {
      let c = 0;
      if (this.arms[0].heldPieceId !== null) c++;
      if (this.arms[1].heldPieceId !== null) c++;
      return c;
    }

    getPieceById(id) {
      for (let i = 0; i < this.pieces.length; i++) {
        if (this.pieces[i].id === id) return this.pieces[i];
      }
      return null;
    }

    _chooseNextPieceType() {
      if (this.stage === 1 && this.totalSpawned < 4) {
        const introOrder = ['bar_2', 'bar_3', 'bar_2', 'bar_3'];
        return introOrder[this.totalSpawned % introOrder.length];
      }
      const r = this.rng.next();
      if (r < 0.28) return 'single_1';
      if (r < 0.54) return 'bar_2';
      if (r < 0.72) return 'l_3';
      if (r < 0.86) return 'bar_3';
      return 'quad_4';
    }

    spawnPiece(forcedSourceId, forcedTypeId) {
      if (this.overloaded) return null;
      const cfg = STAGE_CONFIGS[this.stage];
      const sources = cfg.activeSources;
      const sourceId =
        forcedSourceId || sources[this.sourceCycleIndex % sources.length];
      this.sourceCycleIndex++;

      const typeId = forcedTypeId || this._chooseNextPieceType();
      const def =
        PIECE_TYPES.find((t) => t.typeId === typeId) || PIECE_TYPES[0];
      const src = SUPPLY_SOURCES[sourceId];

      const id = this.nextPieceUid++;
      this.totalSpawned++;
      const cellsCopy = def.cells.map((c) => [c[0], c[1]]);

      const piece = {
        id: id,
        typeId: def.typeId,
        cells: cellsCopy,
        cellsSignature: computeCellsSignature(cellsCopy),
        width: def.width,
        height: def.height,
        mass: def.mass,
        colorKey: def.colorKey,
        colorHex: def.colorHex,
        sourceId: sourceId,
        mode: src.kind === 'chute' ? 'CHUTE_FALL' : 'BELT_CARRY',
        pos: {
          x: src.spawnX,
          y:
            src.kind === 'chute'
              ? src.spawnY
              : src.beltY + def.height * CELL_SIZE * 0.5,
          z: src.kind === 'chute' ? src.spawnZ : src.beltZ
        },
        vel: { x: 0, y: src.kind === 'chute' ? -0.6 : 0, z: 0 },
        rot: { x: 0, y: 0, z: 0 },
        angVel: { x: 0, y: 0, z: 0 },
        heldByArm: -1,
        boardCol: -1,
        boardRow: -1,
        underVoidCount: 0,
        braced: false,
        wobblePhase: this.rng.next() * Math.PI * 2,
        pileSide: 0
      };

      this.pieces.push(piece);
      this.events.push({ type: 'PIECE_SPAWNED', pieceId: id, sourceId: sourceId });
      return piece;
    }

    grabPiece(pieceId, preferredArmIndex) {
      if (this.overloaded) {
        return { ok: false, reason: 'OVERLOADED' };
      }
      const piece = this.getPieceById(pieceId);
      if (!piece) return { ok: false, reason: 'NOT_FOUND' };

      if (piece.mode === 'BOARD_UNSTABLE') {
        return this.pushUnstablePiece(pieceId);
      }

      if (
        piece.mode !== 'CHUTE_FALL' &&
        piece.mode !== 'TRAY_REST' &&
        piece.mode !== 'BELT_CARRY'
      ) {
        return { ok: false, reason: 'NOT_GRABBABLE' };
      }

      this.started = true;

      const maxHold = STAGE_CONFIGS[this.stage].maxHoldCount;
      const currentHeld = this.getHeldCount();
      if (currentHeld >= maxHold) {
        this.events.push({ type: 'HANDS_FULL', heldCount: currentHeld });
        return { ok: false, reason: 'HANDS_FULL' };
      }

      let armIdx = -1;
      if (
        preferredArmIndex !== undefined &&
        preferredArmIndex >= 0 &&
        this.arms[preferredArmIndex].heldPieceId === null
      ) {
        armIdx = preferredArmIndex;
      } else if (
        this.arms[0].heldPieceId === null &&
        this.arms[1].heldPieceId === null
      ) {
        armIdx = piece.pos.x <= 0 ? 0 : 1;
      } else if (this.arms[0].heldPieceId === null) {
        armIdx = 0;
      } else if (this.arms[1].heldPieceId === null) {
        armIdx = 1;
      }

      if (armIdx < 0) return { ok: false, reason: 'NO_FREE_ARM' };

      Object.keys(this.trays).forEach((k) => {
        if (this.trays[k].pieceId === piece.id) {
          this.trays[k].pieceId = null;
          this.trays[k].vel += 1.4;
        }
      });

      const arm = this.arms[armIdx];
      arm.heldPieceId = piece.id;
      piece.mode = 'HELD';
      piece.heldByArm = armIdx;
      piece.vel.x = 0;
      piece.vel.y = 0;
      piece.vel.z = 0;

      arm.jawTarget = piece.width * CELL_SIZE * 0.92;
      arm.target.x = arm.restPos.x * 0.82;
      arm.target.y = 0.98;
      arm.target.z = 2.65;

      const newHeldCount = this.getHeldCount();
      this.events.push({
        type: 'PIECE_GRABBED',
        pieceId: piece.id,
        armIndex: armIdx,
        heldCount: newHeldCount
      });

      if (this.autoSpawn && this._countSupplyWaitingPieces() === 0) {
        const cfg = STAGE_CONFIGS[this.stage];
        this.spawnTimer = Math.max(this.spawnTimer, cfg.spawnInterval - 0.85);
      }

      this.lastOutcomeId =
        newHeldCount === 2 ? 'STATE_DUAL_HOLDING' : 'STATE_SINGLE_HOLDING';
      return { ok: true, armIndex: armIdx, heldCount: newHeldCount };
    }

    _countSupplyWaitingPieces() {
      let c = 0;
      for (let i = 0; i < this.pieces.length; i++) {
        const m = this.pieces[i].mode;
        if (m === 'CHUTE_FALL' || m === 'TRAY_REST' || m === 'BELT_CARRY') c++;
      }
      return c;
    }

    pushUnstablePiece(pieceId) {
      const piece = this.getPieceById(pieceId);
      if (!piece || piece.mode !== 'BOARD_UNSTABLE') {
        return { ok: false, reason: 'NOT_UNSTABLE' };
      }
      this.started = true;
      const armIdx = piece.pos.x <= 0 ? 0 : 1;
      this.arms[armIdx].pushAnimTimer = 0.28;

      const voidInfo = this._countUnderVoids(
        piece.cells,
        piece.boardCol,
        piece.boardRow,
        piece.id
      );

      if (voidInfo.voidCount === 0) {
        this._promotePieceToStable(piece);
        this._checkAndTriggerRowCompressions();
        this.events.push({ type: 'PIECE_PUSH_LOCKED', pieceId: piece.id });
        return { ok: true, locked: true, outcomeId: this.lastOutcomeId };
      }

      if (voidInfo.supportedCount >= Math.ceil(voidInfo.bottomCells / 2)) {
        piece.braced = true;
        piece.pos.z = 0.2;
        this.events.push({ type: 'PIECE_PUSH_BRACED', pieceId: piece.id });
        return { ok: true, locked: false, braced: true };
      }

      piece.wobblePhase += 1.6;
      this.events.push({ type: 'PIECE_PUSH_WOBBLED', pieceId: piece.id });
      return { ok: true, locked: false, braced: false };
    }

    beginDrag(armIndex, worldX, worldY) {
      if (this.overloaded) return false;
      let idx = armIndex;
      if (idx === undefined || idx < 0 || this.arms[idx].heldPieceId === null) {
        if (
          this.arms[0].heldPieceId !== null &&
          this.arms[1].heldPieceId !== null
        ) {
          idx = worldX <= 0 ? 0 : 1;
        } else if (this.arms[0].heldPieceId !== null) {
          idx = 0;
        } else if (this.arms[1].heldPieceId !== null) {
          idx = 1;
        } else {
          return false;
        }
      }

      this.started = true;
      const piece = this.getPieceById(this.arms[idx].heldPieceId);
      this.dragState.active = true;
      this.dragState.armIndex = idx;
      this.dragState.pointerX = worldX;
      this.dragState.pointerY = worldY;
      this.dragState.lastMoveSpeed = 0;
      this.dragState.peakDragSpeed = 0;
      this.dragState.hoverCol = worldXToCol(worldX, piece ? piece.width : 1);

      this.arms[idx].target.x = clamp(worldX, -3.2, 3.2);
      this.arms[idx].target.y = clamp(worldY, -0.5, 3.9);
      this.arms[idx].target.z = 1.65;
      return true;
    }

    updateDrag(worldX, worldY, dt, explicitDragSpeed) {
      if (!this.dragState.active) return { slipped: false };
      const idx = this.dragState.armIndex;
      const arm = this.arms[idx];
      if (!arm || arm.heldPieceId === null) {
        this.dragState.active = false;
        return { slipped: false };
      }

      const piece = this.getPieceById(arm.heldPieceId);
      if (!piece) {
        this.dragState.active = false;
        return { slipped: false };
      }

      const safeDt = Math.max(dt || 0.016, 0.001);
      const dx = worldX - this.dragState.pointerX;
      const dy = worldY - this.dragState.pointerY;
      const measuredSpeed =
        explicitDragSpeed !== undefined
          ? explicitDragSpeed
          : Math.hypot(dx, dy) / safeDt;

      this.dragState.pointerX = worldX;
      this.dragState.pointerY = worldY;
      this.dragState.lastMoveSpeed = measuredSpeed;
      if (measuredSpeed > this.dragState.peakDragSpeed) {
        this.dragState.peakDragSpeed = measuredSpeed;
      }
      this.dragState.hoverCol = worldXToCol(worldX, piece.width);

      arm.target.x = clamp(worldX, -3.4, 3.4);
      arm.target.y = clamp(worldY, -0.6, 4.0);
      arm.target.z = 1.52;

      const heldCount = this.getHeldCount();
      const pressureFactor = heldCount === 2 ? 0.54 : 1.0;
      const effectiveClampForce = arm.baseClampForce * pressureFactor;
      const maxHoldImpulse = arm.muGrip * effectiveClampForce;

      const dualSwayAccel = heldCount === 2 ? 3.4 : 0.4;
      const dragAccelEquiv = measuredSpeed * 0.92;
      const inertialLoad = piece.mass * (dragAccelEquiv + dualSwayAccel);

      if (heldCount === 2 && inertialLoad > maxHoldImpulse) {
        this._dropHeldPieceFromArm(idx, dx / safeDt, dy / safeDt, 'DUAL_SLIP');
        this.dragState.active = false;
        this.lastOutcomeId = 'STATE_DUAL_SLIP_DROP';
        this.propagationLog.push({
          step: 'DUAL_HOLD_OVERLOAD_SLIP',
          measuredSpeed: Number(measuredSpeed.toFixed(2)),
          inertialLoad: Number(inertialLoad.toFixed(2)),
          maxHoldImpulse: Number(maxHoldImpulse.toFixed(2)),
          outcomeId: 'STATE_DUAL_SLIP_DROP'
        });
        return {
          slipped: true,
          outcomeId: 'STATE_DUAL_SLIP_DROP',
          inertialLoad: inertialLoad,
          maxHoldImpulse: maxHoldImpulse
        };
      }

      return {
        slipped: false,
        hoverCol: this.dragState.hoverCol,
        inertialLoad: inertialLoad,
        maxHoldImpulse: maxHoldImpulse
      };
    }

    releaseToColumn(targetColInput, explicitDragSpeed, armIndexInput) {
      if (this.overloaded) {
        return { ok: false, outcomeId: 'STATE_OVERLOADED' };
      }

      let idx =
        armIndexInput !== undefined && armIndexInput >= 0
          ? armIndexInput
          : this.dragState.active
          ? this.dragState.armIndex
          : -1;

      if (idx < 0 || this.arms[idx].heldPieceId === null) {
        idx =
          this.arms[0].heldPieceId !== null
            ? 0
            : this.arms[1].heldPieceId !== null
            ? 1
            : -1;
      }

      if (idx < 0) {
        this.dragState.active = false;
        return { ok: false, reason: 'NO_HELD_PIECE' };
      }

      const arm = this.arms[idx];
      const piece = this.getPieceById(arm.heldPieceId);
      if (!piece) {
        arm.heldPieceId = null;
        this.dragState.active = false;
        return { ok: false, reason: 'MISSING_PIECE' };
      }

      this.started = true;

      if (explicitDragSpeed !== undefined) {
        const check = this.updateDrag(
          colToWorldX(
            clamp(targetColInput, 0, BOARD_COLS - piece.width),
            piece.width
          ),
          1.2,
          0.016,
          explicitDragSpeed
        );
        if (check.slipped) {
          return {
            ok: false,
            slipped: true,
            outcomeId: 'STATE_DUAL_SLIP_DROP'
          };
        }
      }

      this.dragState.active = false;

      if (targetColInput < 0 || targetColInput >= BOARD_COLS) {
        const sideDir = targetColInput < 0 ? -1 : 1;
        this._dropHeldPieceFromArm(idx, sideDir * 3.2, 0.8, 'MANUAL_DISCARD');
        this.lastOutcomeId = 'STATE_MANUAL_DISCARD_PILE';
        return { ok: true, outcomeId: 'STATE_MANUAL_DISCARD_PILE' };
      }

      const clampedCol = clamp(
        Math.round(targetColInput),
        0,
        BOARD_COLS - piece.width
      );

      arm.heldPieceId = null;
      arm.jawTarget = 1.02;
      arm.target.x = arm.restPos.x;
      arm.target.y = arm.restPos.y;
      arm.target.z = arm.restPos.z;
      piece.heldByArm = -1;

      return this._insertPieceIntoBoardColumn(piece, clampedCol);
    }

    _insertPieceIntoBoardColumn(piece, col) {
      let chosenRow = -1;
      let isUnderPocketInsertion = false;

      for (let r = 0; r <= BOARD_ROWS - piece.height; r++) {
        if (!this._canFitAt(piece.cells, col, r)) continue;
        const underInfo = this._countUnderVoids(piece.cells, col, r, piece.id);
        if (
          underInfo.voidCount === 0 &&
          this._hasOccupiedCellsAbove(piece, col, r)
        ) {
          chosenRow = r;
          isUnderPocketInsertion = true;
          break;
        }
      }

      if (chosenRow < 0) {
        let highestOccupied = -1;
        for (let i = 0; i < piece.cells.length; i++) {
          const dc = piece.cells[i][0];
          const c = col + dc;
          for (let r = BOARD_ROWS - 1; r >= 0; r--) {
            if (this.grid[r][c] !== null) {
              if (r > highestOccupied) highestOccupied = r;
              break;
            }
          }
        }
        chosenRow = highestOccupied + 1;
        while (
          chosenRow > 0 &&
          this._canFitAt(piece.cells, col, chosenRow - 1) &&
          !this._hasOccupiedCellsAbove(piece, col, chosenRow - 1)
        ) {
          chosenRow--;
        }
      }

      if (chosenRow + piece.height > BOARD_ROWS) {
        const collapsed = this._triggerColumnCollisionCollapse(col, piece.width);
        piece.pos.x = colToWorldX(col, piece.width);
        piece.pos.y = rowToWorldY(BOARD_ROWS - 1, 1) + 0.4;
        piece.pos.z = 0.85;
        this._sendPieceToFreeFall(
          piece,
          (col < 2 ? -1 : 1) * (1.8 + this.rng.next() * 1.1),
          1.2,
          2.0
        );
        this.events.push({
          type: 'COLUMN_OVERFLOW_REJECT',
          pieceId: piece.id,
          col: col,
          collapsedCount: collapsed.length
        });
        this.lastOutcomeId =
          collapsed.length > 0 ? 'STATE_CHAIN_COLLAPSE' : 'STATE_OVERFLOW_SPILL';
        return {
          ok: false,
          outcomeId: this.lastOutcomeId,
          collapsedIds: collapsed
        };
      }

      const restingOnUnstableIds = this._getSupportingUnstablePieces(
        piece.cells,
        col,
        chosenRow
      );
      const voidCheck = this._countUnderVoids(
        piece.cells,
        col,
        chosenRow,
        piece.id
      );

      if (
        restingOnUnstableIds.length > 0 &&
        (piece.mass >= 2.3 || voidCheck.voidCount > 0)
      ) {
        const collapsedIds = this._dislodgeUnstableCluster(restingOnUnstableIds);
        piece.pos.x = colToWorldX(col, piece.width);
        piece.pos.y = rowToWorldY(chosenRow, piece.height);
        piece.pos.z = 0.7;
        this._sendPieceToFreeFall(
          piece,
          (piece.pos.x <= 0 ? -1 : 1) * 2.3,
          0.9,
          2.2
        );

        this.lastOutcomeId = 'STATE_CHAIN_COLLAPSE';
        this.propagationLog.push({
          step: 'NEGATIVE_CHAIN_COLLAPSE',
          triggerPieceId: piece.id,
          dislodgedIds: collapsedIds,
          outcomeId: 'STATE_CHAIN_COLLAPSE'
        });
        this.events.push({
          type: 'CHAIN_COLLAPSE',
          triggerPieceId: piece.id,
          collapsedIds: collapsedIds
        });
        return {
          ok: false,
          outcomeId: 'STATE_CHAIN_COLLAPSE',
          collapsedIds: collapsedIds
        };
      }

      const isStable =
        voidCheck.voidCount === 0 && restingOnUnstableIds.length === 0;
      piece.boardCol = col;
      piece.boardRow = chosenRow;
      piece.underVoidCount = voidCheck.voidCount;
      piece.braced = false;
      piece.mode = isStable ? 'BOARD_STABLE' : 'BOARD_UNSTABLE';
      piece.pos.x = colToWorldX(col, piece.width);
      piece.pos.y = rowToWorldY(chosenRow, piece.height);
      piece.pos.z = isStable ? 0.0 : 0.42;
      piece.rot.x = isStable ? 0 : 0.11;
      piece.rot.y = 0;
      piece.rot.z = 0;

      this._writePieceToGrid(piece, isStable ? 'STABLE' : 'UNSTABLE');

      if (!isStable) {
        this.lastOutcomeId = 'STATE_UNSTABLE_PROTRUSION';
        this.propagationLog.push({
          step: 'UNSTABLE_MISPLACEMENT',
          pieceId: piece.id,
          col: col,
          row: chosenRow,
          underVoidCount: voidCheck.voidCount,
          outcomeId: 'STATE_UNSTABLE_PROTRUSION'
        });
        this.events.push({
          type: 'PIECE_PLACED_UNSTABLE',
          pieceId: piece.id,
          col: col,
          row: chosenRow,
          underVoidCount: voidCheck.voidCount
        });
        this._checkOverloadCondition();
        return {
          ok: true,
          stable: false,
          outcomeId: 'STATE_UNSTABLE_PROTRUSION',
          col: col,
          row: chosenRow,
          underVoidCount: voidCheck.voidCount
        };
      }

      const settledChainIds = this._propagatePositiveSupportChain();
      const compressedRows = this._checkAndTriggerRowCompressions();

      if (compressedRows > 0) {
        this.lastOutcomeId = 'STATE_ROW_COMPRESSED';
        this.propagationLog.push({
          step: 'POSITIVE_PLACEMENT_TO_PRESS_COMPRESSION',
          placedPieceId: piece.id,
          underPocketInsertion: isUnderPocketInsertion,
          settledChainIds: settledChainIds,
          compressedRows: compressedRows,
          completedLayersTotal: this.completedLayers.length,
          outcomeId: 'STATE_ROW_COMPRESSED'
        });
      } else if (settledChainIds.length > 0) {
        this.lastOutcomeId = 'STATE_POSITIVE_CHAIN_SETTLED';
      } else {
        this.lastOutcomeId = 'STATE_STABLE_LOCKED';
      }

      this.events.push({
        type: 'PIECE_PLACED_STABLE',
        pieceId: piece.id,
        col: col,
        row: chosenRow,
        settledChainIds: settledChainIds,
        compressedRows: compressedRows
      });

      this._checkOverloadCondition();
      return {
        ok: true,
        stable: true,
        outcomeId: this.lastOutcomeId,
        col: col,
        row: chosenRow,
        settledChainIds: settledChainIds,
        compressedRows: compressedRows
      };
    }

    _canFitAt(cells, col, row) {
      for (let i = 0; i < cells.length; i++) {
        const c = col + cells[i][0];
        const r = row + cells[i][1];
        if (c < 0 || c >= BOARD_COLS || r < 0 || r >= BOARD_ROWS) return false;
        if (this.grid[r][c] !== null) return false;
      }
      return true;
    }

    _hasOccupiedCellsAbove(piece, col, row) {
      for (let i = 0; i < piece.cells.length; i++) {
        const c = col + piece.cells[i][0];
        const startR = row + piece.cells[i][1] + 1;
        for (let r = startR; r < BOARD_ROWS; r++) {
          if (this.grid[r][c] !== null) return true;
        }
      }
      return false;
    }

    _countUnderVoids(cells, col, row, selfId) {
      const minDrByDc = {};
      for (let i = 0; i < cells.length; i++) {
        const dc = cells[i][0];
        const dr = cells[i][1];
        if (minDrByDc[dc] === undefined || dr < minDrByDc[dc]) {
          minDrByDc[dc] = dr;
        }
      }

      let voidCount = 0;
      let supportedCount = 0;
      let bottomCells = 0;

      Object.keys(minDrByDc).forEach((dcKey) => {
        const dc = Number(dcKey);
        const dr = minDrByDc[dc];
        const c = col + dc;
        const belowR = row + dr - 1;
        bottomCells++;
        if (belowR < 0) {
          supportedCount++;
        } else {
          const cellBelow = this.grid[belowR][c];
          if (
            cellBelow !== null &&
            cellBelow.pieceId !== selfId &&
            cellBelow.status === 'STABLE'
          ) {
            supportedCount++;
          } else {
            voidCount++;
          }
        }
      });

      return {
        voidCount: voidCount,
        supportedCount: supportedCount,
        bottomCells: bottomCells
      };
    }

    _getSupportingUnstablePieces(cells, col, row) {
      const ids = [];
      for (let i = 0; i < cells.length; i++) {
        const c = col + cells[i][0];
        const belowR = row + cells[i][1] - 1;
        if (belowR >= 0 && belowR < BOARD_ROWS) {
          const cellBelow = this.grid[belowR][c];
          if (cellBelow && cellBelow.status === 'UNSTABLE') {
            if (ids.indexOf(cellBelow.pieceId) === -1) {
              ids.push(cellBelow.pieceId);
            }
          }
        }
      }
      return ids;
    }

    _writePieceToGrid(piece, status) {
      for (let i = 0; i < piece.cells.length; i++) {
        const c = piece.boardCol + piece.cells[i][0];
        const r = piece.boardRow + piece.cells[i][1];
        if (r >= 0 && r < BOARD_ROWS && c >= 0 && c < BOARD_COLS) {
          this.grid[r][c] = {
            pieceId: piece.id,
            status: status,
            colorHex: piece.colorHex,
            colorKey: piece.colorKey
          };
        }
      }
    }

    _removePieceFromGrid(piece) {
      for (let r = 0; r < BOARD_ROWS; r++) {
        for (let c = 0; c < BOARD_COLS; c++) {
          if (this.grid[r][c] && this.grid[r][c].pieceId === piece.id) {
            this.grid[r][c] = null;
          }
        }
      }
    }

    _promotePieceToStable(piece) {
      piece.mode = 'BOARD_STABLE';
      piece.underVoidCount = 0;
      piece.braced = false;
      piece.pos.z = 0.0;
      piece.rot.x = 0;
      piece.rot.y = 0;
      piece.rot.z = 0;
      this._writePieceToGrid(piece, 'STABLE');
    }

    _propagatePositiveSupportChain() {
      const settledIds = [];
      let changed = true;
      while (changed) {
        changed = false;
        const unstablePieces = this.pieces
          .filter((p) => p.mode === 'BOARD_UNSTABLE')
          .sort((a, b) => a.boardRow - b.boardRow);

        for (let i = 0; i < unstablePieces.length; i++) {
          const p = unstablePieces[i];
          this._removePieceFromGrid(p);
          let newRow = p.boardRow;
          while (newRow > 0 && this._canFitAt(p.cells, p.boardCol, newRow - 1)) {
            newRow--;
          }
          if (newRow !== p.boardRow) {
            p.boardRow = newRow;
            p.pos.y = rowToWorldY(p.boardRow, p.height);
            changed = true;
          }
          const check = this._countUnderVoids(
            p.cells,
            p.boardCol,
            p.boardRow,
            p.id
          );
          p.underVoidCount = check.voidCount;
          if (check.voidCount === 0) {
            this._promotePieceToStable(p);
            settledIds.push(p.id);
            changed = true;
          } else {
            this._writePieceToGrid(p, 'UNSTABLE');
          }
        }
      }

      if (settledIds.length > 0) {
        this.events.push({
          type: 'POSITIVE_SETTLE_CHAIN',
          settledIds: settledIds
        });
      }
      return settledIds;
    }

    _dislodgeUnstableCluster(seedIds) {
      const queue = seedIds.slice();
      const dislodgedSet = {};

      while (queue.length > 0) {
        const pid = queue.shift();
        if (dislodgedSet[pid]) continue;
        const p = this.getPieceById(pid);
        if (!p || (p.mode !== 'BOARD_UNSTABLE' && p.mode !== 'BOARD_STABLE')) {
          continue;
        }
        dislodgedSet[pid] = true;

        for (let i = 0; i < p.cells.length; i++) {
          const c = p.boardCol + p.cells[i][0];
          const aboveR = p.boardRow + p.cells[i][1] + 1;
          if (aboveR < BOARD_ROWS && this.grid[aboveR][c] !== null) {
            const upperId = this.grid[aboveR][c].pieceId;
            if (!dislodgedSet[upperId]) {
              queue.push(upperId);
            }
          }
        }

        this._removePieceFromGrid(p);
        p.boardCol = -1;
        p.boardRow = -1;
        const sideSign = p.pos.x <= 0 ? -1 : 1;
        this._sendPieceToFreeFall(
          p,
          sideSign * (1.5 + this.rng.next() * 1.4),
          0.7 + this.rng.next() * 0.8,
          1.8 + this.rng.next() * 0.9
        );
      }

      return Object.keys(dislodgedSet).map(Number);
    }

    _triggerColumnCollisionCollapse(col, width) {
      const hitUnstableIds = [];
      for (let c = col; c < Math.min(BOARD_COLS, col + width); c++) {
        for (let r = 0; r < BOARD_ROWS; r++) {
          const cell = this.grid[r][c];
          if (cell && cell.status === 'UNSTABLE') {
            if (hitUnstableIds.indexOf(cell.pieceId) === -1) {
              hitUnstableIds.push(cell.pieceId);
            }
          }
        }
      }
      if (hitUnstableIds.length === 0) return [];
      return this._dislodgeUnstableCluster(hitUnstableIds);
    }

    _checkAndTriggerRowCompressions() {
      let compressedTotal = 0;
      let foundRow = true;

      while (foundRow) {
        foundRow = false;
        for (let r = 0; r < BOARD_ROWS; r++) {
          let fullStable = true;
          for (let c = 0; c < BOARD_COLS; c++) {
            if (!this.grid[r][c] || this.grid[r][c].status !== 'STABLE') {
              fullStable = false;
              break;
            }
          }
          if (fullStable) {
            this._compressSingleRow(r);
            compressedTotal++;
            foundRow = true;
            this._propagatePositiveSupportChain();
            break;
          }
        }
      }

      if (compressedTotal > 0) {
        this.hydraulicPress.state = 'PRESS_ACTUATING';
        this.hydraulicPress.stroke = 1.0;
        this.hydraulicPress.timer = 0.45;
        this._advanceStageIfQualified();
      }
      return compressedTotal;
    }

    _compressSingleRow(targetRow) {
      const rowColors = [];
      for (let c = 0; c < BOARD_COLS; c++) {
        rowColors.push({
          colorHex: this.grid[targetRow][c].colorHex,
          colorKey: this.grid[targetRow][c].colorKey
        });
      }

      this.completedRowCount++;
      const layerRecord = {
        layerIndex: this.completedLayers.length,
        cells: rowColors,
        createdAt: this.time
      };
      this.completedLayers.push(layerRecord);

      const affectedPieces = this.pieces.filter(
        (p) => p.mode === 'BOARD_STABLE' || p.mode === 'BOARD_UNSTABLE'
      );

      for (let r = 0; r < BOARD_ROWS; r++) {
        for (let c = 0; c < BOARD_COLS; c++) {
          this.grid[r][c] = null;
        }
      }

      for (let i = 0; i < affectedPieces.length; i++) {
        const p = affectedPieces[i];
        const survivingWorldCells = [];
        for (let k = 0; k < p.cells.length; k++) {
          const wc = p.boardCol + p.cells[k][0];
          const wr = p.boardRow + p.cells[k][1];
          if (wr === targetRow) {
            continue;
          } else if (wr > targetRow) {
            survivingWorldCells.push([wc, wr - 1]);
          } else {
            survivingWorldCells.push([wc, wr]);
          }
        }

        if (survivingWorldCells.length === 0) {
          p.mode = 'COMPRESSED_OUT';
        } else {
          let minC = BOARD_COLS;
          let maxC = -1;
          let minR = BOARD_ROWS;
          let maxR = -1;
          for (let k = 0; k < survivingWorldCells.length; k++) {
            const c = survivingWorldCells[k][0];
            const r = survivingWorldCells[k][1];
            if (c < minC) minC = c;
            if (c > maxC) maxC = c;
            if (r < minR) minR = r;
            if (r > maxR) maxR = r;
          }
          p.boardCol = minC;
          p.boardRow = minR;
          p.width = maxC - minC + 1;
          p.height = maxR - minR + 1;
          p.cells = survivingWorldCells.map((pair) => [
            pair[0] - minC,
            pair[1] - minR
          ]);
          p.cellsSignature = computeCellsSignature(p.cells);
          p.mass = Math.max(1.25, p.cells.length * 1.15);
          p.pos.x = colToWorldX(p.boardCol, p.width);
          p.pos.y = rowToWorldY(p.boardRow, p.height);
          const status = p.mode === 'BOARD_STABLE' ? 'STABLE' : 'UNSTABLE';
          this._writePieceToGrid(p, status);
        }
      }

      this.pieces = this.pieces.filter((p) => p.mode !== 'COMPRESSED_OUT');

      this.events.push({
        type: 'ROW_COMPRESSED',
        row: targetRow,
        completedRowCount: this.completedRowCount,
        layerIndex: layerRecord.layerIndex
      });
    }

    _advanceStageIfQualified() {
      const prevStage = this.stage;
      if (
        this.stage === 1 &&
        (this.completedRowCount >= 2 || this.totalSpawned >= 8)
      ) {
        this.stage = 2;
      } else if (
        this.stage === 2 &&
        (this.completedRowCount >= 5 || this.totalSpawned >= 15)
      ) {
        this.stage = 3;
      }
      if (this.stage !== prevStage) {
        this.events.push({
          type: 'STAGE_CHANGED',
          from: prevStage,
          to: this.stage
        });
      }
    }

    _dropHeldPieceFromArm(armIndex, initVx, initVy, reason) {
      const arm = this.arms[armIndex];
      if (!arm || arm.heldPieceId === null) return;
      const piece = this.getPieceById(arm.heldPieceId);
      arm.heldPieceId = null;
      arm.jawTarget = 1.02;
      arm.jawGap = 1.18;
      arm.target.x = arm.restPos.x;
      arm.target.y = arm.restPos.y;
      arm.target.z = arm.restPos.z;

      if (piece) {
        piece.heldByArm = -1;
        const sideSign = armIndex === 0 ? -1 : 1;
        const vx = clamp(
          (initVx || 0) * 0.28 + sideSign * 1.9,
          -4.5,
          4.5
        );
        const vy = clamp((initVy || 0) * 0.15 + 0.5, -2.0, 2.8);
        this._sendPieceToFreeFall(piece, vx, vy, 0.9);
        this.events.push({
          type: 'PIECE_DROPPED',
          pieceId: piece.id,
          armIndex: armIndex,
          reason: reason
        });
      }
    }

    _sendPieceToFreeFall(piece, vx, vy, vz) {
      piece.mode = 'FREE_FALL';
      piece.heldByArm = -1;
      piece.vel.x = vx;
      piece.vel.y = vy;
      piece.vel.z = vz;
      piece.angVel.x = (this.rng.next() - 0.5) * 4.2;
      piece.angVel.y = (this.rng.next() - 0.5) * 4.2;
      piece.angVel.z = (this.rng.next() - 0.5) * 5.0;
      piece.pileSide = piece.pos.x <= 0 ? 0 : 1;
    }

    _checkFreeFallVsUnstableCollision(fallingPiece) {
      if (fallingPiece.pos.z > 1.45 || fallingPiece.pos.z < -0.35) return;
      const unstableList = this.pieces.filter(
        (p) => p.mode === 'BOARD_UNSTABLE' && p.id !== fallingPiece.id
      );
      if (unstableList.length === 0) return;

      const hitIds = [];
      for (let i = 0; i < unstableList.length; i++) {
        const up = unstableList[i];
        const dx = Math.abs(fallingPiece.pos.x - up.pos.x);
        const dy = Math.abs(fallingPiece.pos.y - up.pos.y);
        const dz = Math.abs(fallingPiece.pos.z - up.pos.z);
        const threshX = (fallingPiece.width + up.width) * CELL_SIZE * 0.48;
        const threshY = (fallingPiece.height + up.height) * CELL_SIZE * 0.48;
        const threshZ = up.braced ? 0.42 : 0.78;

        if (dx < threshX && dy < threshY && dz < threshZ) {
          const speed = Math.hypot(
            fallingPiece.vel.x,
            fallingPiece.vel.y,
            fallingPiece.vel.z
          );
          const impulse = fallingPiece.mass * Math.max(speed, 1.5);
          const dislodgeLimit = up.braced ? 5.2 : 2.1;
          if (impulse >= dislodgeLimit) {
            hitIds.push(up.id);
          }
        }
      }

      if (hitIds.length > 0) {
        const collapsed = this._dislodgeUnstableCluster(hitIds);
        fallingPiece.vel.z += 1.35;
        fallingPiece.vel.x += (fallingPiece.pos.x <= 0 ? -1 : 1) * 1.4;
        this.lastOutcomeId = 'STATE_CHAIN_COLLAPSE';
        this.propagationLog.push({
          step: 'IMPACT_INDUCED_CHAIN_COLLAPSE',
          impactorId: fallingPiece.id,
          collapsedIds: collapsed,
          outcomeId: 'STATE_CHAIN_COLLAPSE'
        });
        this.events.push({
          type: 'CHAIN_COLLAPSE',
          triggerPieceId: fallingPiece.id,
          collapsedIds: collapsed
        });
      }
    }

    _settlePieceIntoCornerPile(piece) {
      const side = piece.pos.x <= 0 ? 0 : 1;
      piece.pileSide = side;

      const minX = side === 0 ? -4.15 : 2.52;
      const maxX = side === 0 ? -2.52 : 4.15;
      const minZ = 0.28;
      const maxZ = 2.42;

      const bx = clamp(
        Math.floor(((piece.pos.x - minX) / (maxX - minX)) * 4),
        0,
        3
      );
      const bz = clamp(
        Math.floor(((piece.pos.z - minZ) / (maxZ - minZ)) * 3),
        0,
        2
      );

      const hMap = this.pileHeightMap[side];
      let bestBin = bz * 4 + bx;
      let bestH = hMap[bestBin];

      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = bx + dx;
          const nz = bz + dz;
          if (nx >= 0 && nx < 4 && nz >= 0 && nz < 3) {
            const idx = nz * 4 + nx;
            if (hMap[idx] + 0.32 < bestH) {
              bestH = hMap[idx];
              bestBin = idx;
            }
          }
        }
      }

      const finalBx = bestBin % 4;
      const finalBz = Math.floor(bestBin / 4);
      const binW = (maxX - minX) / 4;
      const binD = (maxZ - minZ) / 3;

      const floorBaseY = -2.18;
      const pieceThickness = 0.46;
      const settledY = floorBaseY + bestH + pieceThickness * 0.52;

      hMap[bestBin] = bestH + pieceThickness * 0.78;

      piece.mode = 'PILE_SETTLED';
      piece.pos.x =
        minX + (finalBx + 0.5) * binW + (this.rng.next() - 0.5) * 0.16;
      piece.pos.y = settledY;
      piece.pos.z =
        minZ + (finalBz + 0.5) * binD + (this.rng.next() - 0.5) * 0.16;
      piece.vel.x = 0;
      piece.vel.y = 0;
      piece.vel.z = 0;
      piece.angVel.x = 0;
      piece.angVel.y = 0;
      piece.angVel.z = 0;
      piece.rot.x = (this.rng.next() - 0.5) * 0.38;
      piece.rot.y = (this.rng.next() - 0.5) * 1.15;
      piece.rot.z = (this.rng.next() - 0.5) * 0.42;

      this.overflowPile.push({
        pieceId: piece.id,
        side: side,
        typeId: piece.typeId,
        colorHex: piece.colorHex,
        pos: { x: piece.pos.x, y: piece.pos.y, z: piece.pos.z },
        rot: { x: piece.rot.x, y: piece.rot.y, z: piece.rot.z }
      });

      this.events.push({
        type: 'PILE_ACCUMULATED',
        pieceId: piece.id,
        side: side,
        pileTotal: this.overflowPile.length
      });

      this._checkOverloadCondition();
    }

    _checkOverloadCondition() {
      if (this.overflowPile.length >= 26) {
        this.overloaded = true;
        this.lastOutcomeId = 'STATE_BREAKER_OVERLOAD';
        this.events.push({ type: 'OVERLOAD_STOP', reason: 'PILE_FULL' });
        return;
      }

      let fullCols = 0;
      for (let c = 0; c < BOARD_COLS; c++) {
        if (this.grid[BOARD_ROWS - 1][c] !== null) fullCols++;
      }
      if (fullCols === BOARD_COLS) {
        let allStable = true;
        for (let c = 0; c < BOARD_COLS; c++) {
          if (this.grid[BOARD_ROWS - 1][c].status !== 'STABLE') {
            allStable = false;
            break;
          }
        }
        if (!allStable) {
          this.overloaded = true;
          this.lastOutcomeId = 'STATE_BREAKER_OVERLOAD';
          this.events.push({ type: 'OVERLOAD_STOP', reason: 'BOARD_JAMMED' });
        }
      }
    }

    step(dtInput) {
      const dt = clamp(dtInput || 0.016, 0.001, 0.05);
      this.time += dt;

      if (this.autoSpawn && !this.overloaded && this.started) {
        this._advanceStageIfQualified();
        const cfg = STAGE_CONFIGS[this.stage];
        this.spawnTimer += dt;
        if (this.spawnTimer >= cfg.spawnInterval) {
          this.spawnTimer -= cfg.spawnInterval;
          this.spawnPiece();
        }
      }

      if (this.hydraulicPress.state !== 'IDLE') {
        this.hydraulicPress.timer -= dt;
        if (this.hydraulicPress.timer <= 0) {
          this.hydraulicPress.state = 'IDLE';
          this.hydraulicPress.stroke = 0;
        } else {
          this.hydraulicPress.stroke = clamp(
            this.hydraulicPress.timer / 0.45,
            0,
            1
          );
        }
      }

      Object.keys(this.trays).forEach((k) => {
        const tray = this.trays[k];
        const restDefl = tray.pieceId !== null ? -0.1 : 0.0;
        const fSpring = 95.0 * (restDefl - tray.deflection) - 12.0 * tray.vel;
        tray.vel += fSpring * dt;
        tray.deflection += tray.vel * dt;
      });

      const beltActive = this.stage >= 3 && !this.overloaded;
      ['belt_left', 'belt_right'].forEach((bk) => {
        const b = this.belts[bk];
        const targetSpd = beltActive ? SUPPLY_SOURCES[bk].beltSpeed : 0;
        b.speed += (targetSpd - b.speed) * Math.min(1, dt * 4.0);
        b.phase += b.speed * dt;
        b.damperStroke = Math.max(0, b.damperStroke - dt * 2.8);
      });

      const heldCount = this.getHeldCount();
      for (let i = 0; i < 2; i++) {
        const arm = this.arms[i];
        const heldPiece =
          arm.heldPieceId !== null ? this.getPieceById(arm.heldPieceId) : null;
        const totalMass = arm.baseMass + (heldPiece ? heldPiece.mass : 0);

        arm.swayPhase += dt * (heldCount === 2 ? 7.4 : 2.2);
        const swayAmp = heldCount === 2 ? 0.14 : heldPiece ? 0.02 : 0.008;
        const weightSag =
          heldCount === 2
            ? -0.22 - (heldPiece ? heldPiece.mass * 0.035 : 0)
            : heldPiece
            ? -0.06
            : 0;

        arm.swayOffset.x = Math.sin(arm.swayPhase) * swayAmp;
        arm.swayOffset.y =
          Math.cos(arm.swayPhase * 1.35) * swayAmp * 0.65 + weightSag;

        const pushZOffset =
          arm.pushAnimTimer > 0
            ? -Math.sin((arm.pushAnimTimer / 0.28) * Math.PI) * 1.45
            : 0;
        if (arm.pushAnimTimer > 0) {
          arm.pushAnimTimer = Math.max(0, arm.pushAnimTimer - dt);
        }

        const effTargetX = arm.target.x + arm.swayOffset.x;
        const effTargetY = arm.target.y + arm.swayOffset.y;
        const effTargetZ = arm.target.z + pushZOffset;

        const fx =
          arm.kSpring * (effTargetX - arm.pos.x) - arm.cDamp * arm.vel.x;
        const fy =
          arm.kSpring * (effTargetY - arm.pos.y) - arm.cDamp * arm.vel.y;
        const fz =
          arm.kSpring * (effTargetZ - arm.pos.z) - arm.cDamp * arm.vel.z;

        arm.acc.x = fx / totalMass;
        arm.acc.y = fy / totalMass;
        arm.acc.z = fz / totalMass;

        arm.vel.x += arm.acc.x * dt;
        arm.vel.y += arm.acc.y * dt;
        arm.vel.z += arm.acc.z * dt;

        arm.pos.x += arm.vel.x * dt;
        arm.pos.y += arm.vel.y * dt;
        arm.pos.z += arm.vel.z * dt;

        const jawForce =
          180.0 * (arm.jawTarget - arm.jawGap) - 22.0 * arm.jawVel;
        arm.jawVel += jawForce * dt;
        arm.jawGap = clamp(arm.jawGap + arm.jawVel * dt, 0.42, 2.75);

        if (heldPiece) {
          heldPiece.pos.x = arm.pos.x;
          heldPiece.pos.y = arm.pos.y + 0.14;
          heldPiece.pos.z = arm.pos.z - 0.34;
          heldPiece.rot.z =
            heldCount === 2 ? Math.sin(arm.swayPhase) * 0.12 : 0;
          heldPiece.rot.x = -0.05;
        }
      }

      for (let i = 0; i < this.pieces.length; i++) {
        const p = this.pieces[i];

        if (p.mode === 'CHUTE_FALL') {
          const src = SUPPLY_SOURCES[p.sourceId];
          const tray = this.trays[p.sourceId];
          p.vel.y -= GRAVITY * dt;
          p.pos.y += p.vel.y * dt;

          const restY =
            src.trayY + tray.deflection + p.height * CELL_SIZE * 0.5;
          if (p.pos.y <= restY) {
            if (tray.pieceId !== null && tray.pieceId !== p.id) {
              const prevPiece = this.getPieceById(tray.pieceId);
              if (prevPiece && prevPiece.mode === 'TRAY_REST') {
                const ejectDir =
                  src.id === 'chute_left'
                    ? -1
                    : src.id === 'chute_right'
                    ? 1
                    : this.rng.next() < 0.5
                    ? -1
                    : 1;
                this._sendPieceToFreeFall(
                  prevPiece,
                  ejectDir * (1.1 + this.rng.next() * 0.6),
                  0.45,
                  -0.42
                );
                this.events.push({
                  type: 'TRAY_OVERFLOW_EJECT',
                  ejectedPieceId: prevPiece.id,
                  sourceId: src.id
                });
              }
            }
            p.pos.y = restY;
            p.vel.y = 0;
            p.mode = 'TRAY_REST';
            tray.pieceId = p.id;
            tray.vel -= 2.4;

            for (let a = 0; a < 2; a++) {
              const arm = this.arms[a];
              if (
                heldCount === 2 &&
                arm.heldPieceId !== null &&
                Math.hypot(arm.pos.x - p.pos.x, arm.pos.y - p.pos.y) < 1.15
              ) {
                this._dropHeldPieceFromArm(a, 0, -1.2, 'CHUTE_CONTACT_SLIP');
                this.lastOutcomeId = 'STATE_DUAL_SLIP_DROP';
              }
            }
          }
        } else if (p.mode === 'TRAY_REST') {
          const src = SUPPLY_SOURCES[p.sourceId];
          const tray = this.trays[p.sourceId];
          p.pos.x = src.trayX;
          p.pos.y = src.trayY + tray.deflection + p.height * CELL_SIZE * 0.5;
          p.pos.z = src.trayZ;
        } else if (p.mode === 'BELT_CARRY') {
          const src = SUPPLY_SOURCES[p.sourceId];
          const belt = this.belts[p.sourceId];
          const targetVx = src.dir * src.beltSpeed;
          p.vel.x += (targetVx - p.vel.x) * Math.min(1, dt * 8.0);
          p.pos.x += p.vel.x * dt;

          const reachedStop =
            src.dir > 0 ? p.pos.x >= src.stopX : p.pos.x <= src.stopX;
          if (reachedStop) {
            p.pos.x = src.stopX;
            p.vel.x = 0;
            const pushers = this.pieces.filter(
              (other) =>
                other.id !== p.id &&
                other.mode === 'BELT_CARRY' &&
                other.sourceId === p.sourceId &&
                Math.abs(other.pos.x - p.pos.x) <
                  (other.width + p.width) * CELL_SIZE * 0.52
            );
            if (pushers.length > 0) {
              belt.damperStroke = 1.0;
              this._sendPieceToFreeFall(
                p,
                src.dir * 1.65,
                0.75,
                -0.48
              );
              this.events.push({
                type: 'BELT_OVERFLOW_PUSH',
                ejectedPieceId: p.id,
                sourceId: src.id
              });
            }
          }
        } else if (p.mode === 'BOARD_UNSTABLE') {
          p.wobblePhase += dt * 11.0;
          const baseZ = p.braced ? 0.2 : 0.42;
          p.pos.z = baseZ + Math.sin(p.wobblePhase) * 0.018;
          p.rot.z = Math.sin(p.wobblePhase * 0.85) * (p.braced ? 0.02 : 0.055);
        } else if (p.mode === 'FREE_FALL') {
          p.vel.y -= GRAVITY * dt;
          p.pos.x += p.vel.x * dt;
          p.pos.y += p.vel.y * dt;
          p.pos.z += p.vel.z * dt;

          p.rot.x += p.angVel.x * dt;
          p.rot.y += p.angVel.y * dt;
          p.rot.z += p.angVel.z * dt;

          this._checkFreeFallVsUnstableCollision(p);

          if (p.pos.y < -1.05 && Math.abs(p.pos.x) < 2.42) {
            const slideSign =
              p.pos.x < 0 ? -1 : p.pos.x > 0 ? 1 : p.id % 2 === 0 ? -1 : 1;
            p.vel.x = slideSign * Math.max(Math.abs(p.vel.x), 2.35);
            p.vel.y = Math.max(p.vel.y * -0.28, 0.35);
            p.pos.y = -1.04;
          }

          if (p.pos.x < -4.2) {
            p.pos.x = -4.2;
            p.vel.x = Math.abs(p.vel.x) * 0.35;
          } else if (p.pos.x > 4.2) {
            p.pos.x = 4.2;
            p.vel.x = -Math.abs(p.vel.x) * 0.35;
          }

          if (p.pos.y <= -1.72 && Math.abs(p.pos.x) >= 2.32) {
            this._settlePieceIntoCornerPile(p);
          } else if (p.pos.y <= -2.25) {
            p.pos.x = (p.pos.x <= 0 ? -1 : 1) * 3.1;
            this._settlePieceIntoCornerPile(p);
          }
        }
      }

      return this.events;
    }

    consumeEvents() {
      const out = this.events.slice();
      this.events.length = 0;
      return out;
    }
  }

  function verifyInteractiveStates() {
    const results = [];

    function createPreparedSim() {
      const sim = new MechanismSim({ seed: 12345, autoSpawn: false });
      const pLeft = sim.spawnPiece('chute_center', 'bar_3');
      sim.grabPiece(pLeft.id, 0);
      sim.releaseToColumn(0, 2.0, 0);
      return sim;
    }

    {
      const sim = createPreparedSim();
      const p = sim.spawnPiece('chute_center', 'bar_2');
      sim.grabPiece(p.id, 1);
      const res = sim.releaseToColumn(3, 2.4, 1);
      const passed =
        res.outcomeId === 'STATE_ROW_COMPRESSED' &&
        sim.completedLayers.length === 1 &&
        sim.overflowPile.length === 0;
      results.push({
        caseNo: 1,
        concreteInput: { action: 'DRAG_PLACE', targetCol: 3, dragSpeed: 2.4 },
        firingCondition:
          '(heldCount >= 1) && (inertialLoad <= maxHoldImpulse) && (underVoidCount === 0) && allColsStable(row === 0)',
        outcomeStateId: res.outcomeId,
        structuralChange: {
          completedLayersCount: sim.completedLayers.length,
          unstablePiecesCount: sim.pieces.filter((x) => x.mode === 'BOARD_UNSTABLE').length,
          overflowPileCount: sim.overflowPile.length,
          pressState: sim.hydraulicPress.state
        },
        passed: passed
      });
    }

    {
      const sim = createPreparedSim();
      const p = sim.spawnPiece('chute_center', 'bar_2');
      sim.grabPiece(p.id, 1);
      const res = sim.releaseToColumn(2, 2.4, 1);
      const unstableList = sim.pieces.filter((x) => x.mode === 'BOARD_UNSTABLE');
      const passed =
        res.outcomeId === 'STATE_UNSTABLE_PROTRUSION' &&
        unstableList.length === 1 &&
        unstableList[0].pos.z > 0.35 &&
        sim.completedLayers.length === 0;
      results.push({
        caseNo: 2,
        concreteInput: { action: 'DRAG_PLACE', targetCol: 2, dragSpeed: 2.4 },
        firingCondition:
          '(heldCount >= 1) && (inertialLoad <= maxHoldImpulse) && (underVoidCount > 0)',
        outcomeStateId: res.outcomeId,
        structuralChange: {
          completedLayersCount: sim.completedLayers.length,
          unstablePiecesCount: unstableList.length,
          protrusionZ: unstableList[0] ? unstableList[0].pos.z : 0,
          overflowPileCount: sim.overflowPile.length,
          nextAvailableOp: 'PUSH_REINSERT_OR_UNDER_POCKET_FILL'
        },
        passed: passed
      });
    }

    {
      const sim = createPreparedSim();
      sim.stage = 2;
      const p1 = sim.spawnPiece('chute_left', 'bar_2');
      const p2 = sim.spawnPiece('chute_right', 'l_3');
      sim.grabPiece(p1.id, 0);
      sim.grabPiece(p2.id, 1);
      sim.beginDrag(1, 0.5, 1.2);
      const res = sim.releaseToColumn(3, 14.0, 1);
      for (let stepIdx = 0; stepIdx < 120; stepIdx++) {
        sim.step(0.02);
      }
      const passed =
        res.outcomeId === 'STATE_DUAL_SLIP_DROP' &&
        sim.overflowPile.length === 1 &&
        sim.completedLayers.length === 0;
      results.push({
        caseNo: 3,
        concreteInput: {
          action: 'DUAL_HOLD_FAST_DRAG',
          heldCount: 2,
          targetCol: 3,
          dragSpeed: 14.0
        },
        firingCondition:
          '(heldCount === 2) && (inertialLoad > maxHoldImpulse)',
        outcomeStateId: res.outcomeId,
        structuralChange: {
          completedLayersCount: sim.completedLayers.length,
          overflowPileCount: sim.overflowPile.length,
          remainingHeldCount: sim.getHeldCount(),
          droppedPieceFinalMode: p2.mode
        },
        passed: passed
      });
    }

    {
      const sim = new MechanismSim({ seed: 777, autoSpawn: false });
      const pL = sim.spawnPiece('chute_center', 'bar_2');
      sim.grabPiece(pL.id, 0);
      sim.releaseToColumn(0, 2.0, 0);
      const pR = sim.spawnPiece('chute_center', 'bar_2');
      sim.grabPiece(pR.id, 0);
      sim.releaseToColumn(3, 2.0, 0);
      const pBridge = sim.spawnPiece('chute_center', 'bar_3');
      sim.grabPiece(pBridge.id, 0);
      const bridgeRes = sim.releaseToColumn(1, 2.0, 0);
      const pPlug = sim.spawnPiece('chute_center', 'single_1');
      sim.grabPiece(pPlug.id, 0);
      const plugRes = sim.releaseToColumn(2, 2.0, 0);
      const passed =
        bridgeRes.outcomeId === 'STATE_UNSTABLE_PROTRUSION' &&
        plugRes.outcomeId === 'STATE_ROW_COMPRESSED' &&
        sim.completedLayers.length === 1 &&
        pBridge.mode === 'BOARD_STABLE';
      results.push({
        caseNo: 4,
        concreteInput: {
          action: 'UNDER_POCKET_PLUG_CHAIN',
          targetCol: 2,
          dragSpeed: 2.0
        },
        firingCondition:
          'underPocketFit(col === 2, row === 0) -> checkUnderSupport(upperBridge) === 0 -> allColsStable(row === 0)',
        outcomeStateId: plugRes.outcomeId,
        structuralChange: {
          bridgeTransition: 'BOARD_UNSTABLE -> BOARD_STABLE',
          pressTransition: 'IDLE -> PRESS_ACTUATING',
          completedLayersCount: sim.completedLayers.length
        },
        passed: passed
      });
    }

    const allPassed = results.every((r) => r.passed);
    if (!allPassed) {
      throw new Error(
        'Interactive state verification failed: ' + JSON.stringify(results)
      );
    }
    return { allPassed: allPassed, cases: results };
  }

  return {
    BOARD_COLS: BOARD_COLS,
    BOARD_ROWS: BOARD_ROWS,
    CELL_SIZE: CELL_SIZE,
    BOARD_ORIGIN_X: BOARD_ORIGIN_X,
    BOARD_ORIGIN_Y: BOARD_ORIGIN_Y,
    PIECE_TYPES: PIECE_TYPES,
    STAGE_CONFIGS: STAGE_CONFIGS,
    SUPPLY_SOURCES: SUPPLY_SOURCES,
    colToWorldX: colToWorldX,
    rowToWorldY: rowToWorldY,
    worldXToCol: worldXToCol,
    MechanismSim: MechanismSim,
    verifyInteractiveStates: verifyInteractiveStates
  };
});
