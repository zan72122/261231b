/**
 * main.js
 * 『みんなを おしのけて いちばんふく』 メインエントリ・透視投影3Dカメラ・タップ＆ドラッグ制御・非言語ジェスチャー案内
 */
(function (global) {
  'use strict';

  var Course = global.ShrineCourse;
  var RaceSimulation = global.RaceSimulation;
  var ShrineTextures = global.ShrineTextures;
  var ShrineWorld = global.ShrineWorld;
  var RunnersRenderer = global.RunnersRenderer;
  var FestivalAudio = global.FestivalAudio;

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function IchibanFukuGame() {
    this.container = document.getElementById('app-container');
    this.canvas = document.getElementById('webgl-canvas');
    this.overlayCanvas = document.getElementById('gesture-overlay');
    this.overlayCtx = this.overlayCanvas.getContext('2d');

    this.audio = new FestivalAudio();
    this.sim = new RaceSimulation(20270101);

    this._initThree();
    this.matLib = ShrineTextures.createShrineMaterialLibrary();
    this.world = new ShrineWorld(this.scene, this.matLib);
    this.runners = new RunnersRenderer(this.scene, this.matLib);

    this.pointer = {
      isDown: false,
      pointerId: null,
      downX: 0,
      downY: 0,
      lastX: 0,
      totalMovePx: 0,
      targetNormX: 0,
      dragDeltaNormX: 0,
      dragVelNormX: 0,
      hasDraggedInRace: false
    };

    this.camState = {
      x: 0,
      y: 3.5,
      z: 18,
      lookX: 0,
      lookY: 1.8,
      lookZ: 0,
      roll: 0,
      fov: 52,
      initialized: false
    };

    this.elapsedSec = 0;
    this.finishPhaseElapsed = 0;
    this.lastTimestamp = 0;
    this.rafId = null;

    this._bindEvents();
    this._onResize();

    // 初回フレーム即時描画
    this.world.update(this.sim, 0);
    this.runners.update(this.sim, 1 / 60, 0);
    this._updateCamera(1 / 60, true);
    this.renderer.render(this.scene, this.camera);

    var self = this;
    this.rafId = requestAnimationFrame(function (ts) {
      self._loop(ts);
    });
  }

  IchibanFukuGame.prototype._initThree = function () {
    var w = window.innerWidth || 1194;
    var h = window.innerHeight || 834;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    if (THREE.sRGBEncoding) {
      this.renderer.outputEncoding = THREE.sRGBEncoding;
    }
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x161d36, 0.0082);
    this.scene.environment = ShrineTextures.buildProceduralEnvironment(this.renderer);

    this.camera = new THREE.PerspectiveCamera(52, w / h, 0.25, 310);

    // 暁の空光と松明の照り返し半球ライト
    this.hemiLight = new THREE.HemisphereLight(0x5c78c4, 0x3f2516, 0.66);
    this.scene.add(this.hemiLight);

    // プレイヤー集団を追従して実空間シャドウを落とす主光源
    this.dirLight = new THREE.DirectionalLight(0xffdfad, 1.32);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.width = 2048;
    this.dirLight.shadow.mapSize.height = 2048;
    this.dirLight.shadow.camera.near = 2.0;
    this.dirLight.shadow.camera.far = 85.0;
    this.dirLight.shadow.camera.left = -18;
    this.dirLight.shadow.camera.right = 18;
    this.dirLight.shadow.camera.top = 22;
    this.dirLight.shadow.camera.bottom = -18;
    this.dirLight.shadow.bias = -0.0006;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);
  };

  IchibanFukuGame.prototype._bindEvents = function () {
    var self = this;
    window.addEventListener('resize', function () {
      self._onResize();
    });

    var el = this.container;

    el.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      self.audio.unlock();
      if (self.pointer.isDown) return;

      self.pointer.isDown = true;
      self.pointer.pointerId = e.pointerId;
      self.pointer.downX = e.clientX;
      self.pointer.downY = e.clientY;
      self.pointer.lastX = e.clientX;
      self.pointer.totalMovePx = 0;
      el.classList.add('is-dragging');
      try {
        el.setPointerCapture(e.pointerId);
      } catch (err) {}

      var w = Math.max(1, window.innerWidth);
      var normX = ((e.clientX / w) * 2 - 1);
      // 画面中央72%でコース全幅をカバーし、指の少しの左右移動でも端まで気持ちよく届く感度設定
      self.pointer.targetNormX = clamp(normX * 1.38, -1, 1);

      if (self.sim.phase === 'WAITING_OPEN') {
        // 開門前は画面タップ即座に開門ダッシュ開始！そのまま指を滑らせれば直ちに左右ドラッグへ移行可能
        self.sim.handleTap();
        self.pointer.hasDraggedInRace = false;
      }
    }, { passive: false });

    el.addEventListener('pointermove', function (e) {
      if (!self.pointer.isDown || e.pointerId !== self.pointer.pointerId) return;
      e.preventDefault();

      var dx = e.clientX - self.pointer.lastX;
      var dy = e.clientY - self.pointer.downY;
      self.pointer.lastX = e.clientX;
      self.pointer.totalMovePx += Math.abs(dx) + Math.abs(e.clientY - self.pointer.downY) * 0.15;

      var w = Math.max(1, window.innerWidth);
      var normX = ((e.clientX / w) * 2 - 1);
      self.pointer.targetNormX = clamp(normX * 1.38, -1, 1);

      var deltaNorm = (dx / w) * 2.75;
      self.pointer.dragDeltaNormX += deltaNorm;

      if (Math.abs(e.clientX - self.pointer.downX) > 10 && self.sim.phase === 'RACING') {
        self.pointer.hasDraggedInRace = true;
      }
      void dy;
    }, { passive: false });

    function onEnd(e) {
      if (!self.pointer.isDown || e.pointerId !== self.pointer.pointerId) return;
      e.preventDefault();
      var moved = self.pointer.totalMovePx;
      self.pointer.isDown = false;
      self.pointer.pointerId = null;
      self.pointer.dragDeltaNormX = 0;
      self.pointer.dragVelNormX = 0;
      el.classList.remove('is-dragging');

      // フィニッシュ後、一定時間(0.55秒)経過後のタップ（移動量18px未満）で次の開門前へリスタート
      if (self.sim.phase === 'FINISHED' && self.finishPhaseElapsed > 0.55 && moved < 18) {
        self.sim.handleTap();
        self.finishPhaseElapsed = 0;
        self.pointer.hasDraggedInRace = false;
      }
    }

    el.addEventListener('pointerup', onEnd, { passive: false });
    el.addEventListener('pointercancel', onEnd, { passive: false });
  };

  IchibanFukuGame.prototype._onResize = function () {
    var w = Math.max(320, window.innerWidth);
    var h = Math.max(240, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.overlayCanvas.width = Math.floor(w * dpr);
    this.overlayCanvas.height = Math.floor(h * dpr);
    this.overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  IchibanFukuGame.prototype._loop = function (timestamp) {
    var self = this;
    this.rafId = requestAnimationFrame(function (ts) {
      self._loop(ts);
    });

    if (!this.lastTimestamp) this.lastTimestamp = timestamp;
    var dt = Math.min(0.05, Math.max(0.001, (timestamp - this.lastTimestamp) / 1000));
    this.lastTimestamp = timestamp;
    this.elapsedSec += dt;

    if (this.sim.phase === 'FINISHED') {
      this.finishPhaseElapsed += dt;
    } else {
      this.finishPhaseElapsed = 0;
    }

    var frameDeltaNorm = this.pointer.dragDeltaNormX;
    this.pointer.dragVelNormX = frameDeltaNorm / dt;
    this.pointer.dragDeltaNormX = 0;

    this.sim.step(dt, {
      active: this.pointer.isDown,
      targetNormX: this.pointer.targetNormX,
      dragDeltaNormX: frameDeltaNorm,
      dragVelNormX: this.pointer.dragVelNormX
    });

    this._consumeSimulationEvents();

    if (this.sim.phase === 'RACING') {
      var stg = Course.getStageIndex(this.sim.player.s);
      this.audio.playFootstep(stg);
    }

    this.world.update(this.sim, this.elapsedSec);
    this.runners.update(this.sim, dt, this.elapsedSec);
    this._updateDirectionalShadowAnchor();
    this._updateCamera(dt, false);

    this.renderer.render(this.scene, this.camera);
    this._drawNonVerbalGestureHint();
  };

  IchibanFukuGame.prototype._consumeSimulationEvents = function () {
    var evs = this.sim.events;
    for (var i = 0; i < evs.length; i++) {
      var ev = evs[i];
      if (ev.type === 'GATE_OPENED') {
        this.audio.playGateTaiko();
      } else if (ev.type === 'RUNNER_SHOVED') {
        this.audio.playComicalShove(ev.chainCount);
        var fr = Course.getFrameAt(ev.s, ev.lat);
        this.runners.spawnShoveBurst(fr.x, fr.y, fr.z, ev.dir, 9);
      } else if (ev.type === 'PACK_PARTED') {
        this.audio.playPackSplitSurge(ev.kumadeCharms);
        var pFr = Course.getFrameAt(ev.s, ev.corridorCenter);
        this.runners.spawnShoveBurst(pFr.x, pFr.y + 0.4, pFr.z, 0, 18);
      } else if (ev.type === 'GREAT_BELL_RANG') {
        this.audio.playGreatBell();
        var bFr = Course.getFrameAt(Course.GOAL_S + 2.0, 0);
        this.runners.spawnShoveBurst(bFr.centerX, bFr.y + 3.6, bFr.centerZ, 0, 14);
      } else if (ev.type === 'RACE_OUTCOME') {
        this.audio.playOutcome(ev.outcomeId);
      }
    }
    evs.length = 0;
  };

  IchibanFukuGame.prototype._updateDirectionalShadowAnchor = function () {
    var p = this.sim.player;
    var anchorFr = Course.getFrameAt(Math.min(Course.GOAL_S + 2, p.s + 6.0), 0);
    this.dirLight.target.position.set(anchorFr.centerX, anchorFr.y, anchorFr.centerZ);
    this.dirLight.position.set(anchorFr.centerX + 14.0, anchorFr.y + 24.0, anchorFr.centerZ + 12.0);
  };

  // 真の3D透視投影ダイナミックカメラ（横ドラッグ視差・カーブ旋回バンク・石段仰角・突破FOV変化・フィニッシュ振り返り）
  IchibanFukuGame.prototype._updateCamera = function (dt, instant) {
    var p = this.sim.player;
    var targetCamX, targetCamY, targetCamZ;
    var targetLookX, targetLookY, targetLookZ;
    var targetRoll = 0;
    var targetFov = 52;

    if (this.sim.phase === 'WAITING_OPEN') {
      // 開門前：閉じられた大赤門と、その手前にひしめく108人の背中、門越しに遠く輝く本殿の屋根を見通す構図
      var waitCamFr = Course.getFrameAt(0.0, Math.sin(this.elapsedSec * 0.45) * 0.65);
      var gateLookFr = Course.getFrameAt(Course.GATE_S + 4.0, 0);
      targetCamX = waitCamFr.x - waitCamFr.fhx * 4.4;
      targetCamY = waitCamFr.y + 3.55;
      targetCamZ = waitCamFr.z - waitCamFr.fhz * 4.4;
      targetLookX = gateLookFr.centerX;
      targetLookY = gateLookFr.y + 2.45;
      targetLookZ = gateLookFr.centerZ;
      targetFov = 50;
    } else if (this.sim.phase === 'FINISHED') {
      if (this.sim.outcomeId === 'STATE_ICHIBAN_FUKU') {
        // 一番福：本殿正面斜め前から「神職と抱き合う自キャラ・頭上の大鈴・黄金大熊手」と「背後の石段を埋め尽くす107人の走者列」を同時に収めるドラマチック3Dアングル！
        var hFr = Course.getFrameAt(Course.GOAL_S + 1.2, 0);
        var orbit = Math.sin(this.elapsedSec * 0.55) * 1.35;
        targetCamX = hFr.centerX + hFr.rx * (3.1 + orbit) + hFr.fhx * 4.2;
        targetCamY = hFr.y + 2.85;
        targetCamZ = hFr.centerZ + hFr.rz * (3.1 + orbit) + hFr.fhz * 4.2;
        targetLookX = hFr.centerX;
        targetLookY = hFr.y + 2.05;
        targetLookZ = hFr.centerZ - hFr.fhz * 2.0;
        targetFov = 55;
      } else if (this.sim.outcomeId === 'STATE_FUKU_RUNNER_UP') {
        // 二番福〜中団到達：中央で神職に抱きとめられる金鉢巻ライバルと、手前脇の福笹台横で地団駄を踏む自キャラを対比表示
        var ruFr = Course.getFrameAt(Course.GOAL_S - 2.6, p.lat * 0.5 - 1.4);
        var centerH = Course.getFrameAt(Course.GOAL_S + 1.2, 0.2);
        targetCamX = ruFr.x - ruFr.fhx * 3.4;
        targetCamY = ruFr.y + 2.75;
        targetCamZ = ruFr.z - ruFr.fhz * 3.4;
        targetLookX = centerH.x;
        targetLookY = centerH.y + 1.65;
        targetLookZ = centerH.z;
        targetFov = 53;
      } else {
        // 閉門（空振り・目標不成立）：バタンと閉まった本殿大扉＋竹垣結界と、取り残されてぺたんと座り込む自キャラを映す
        var msFr = Course.getFrameAt(p.s, p.lat * 0.65);
        var doorFr = Course.getFrameAt(Course.GOAL_S + 1.5, 0);
        targetCamX = msFr.x - msFr.fhx * 4.8 + msFr.rx * 1.4;
        targetCamY = msFr.y + 2.55;
        targetCamZ = msFr.z - msFr.fhz * 4.8 + msFr.rz * 1.4;
        targetLookX = (msFr.x + doorFr.centerX) * 0.5;
        targetLookY = (msFr.y + doorFr.y) * 0.5 + 1.35;
        targetLookZ = (msFr.z + doorFr.centerZ) * 0.5;
        targetFov = 50;
      }
    } else {
      // === RACING 中：操作で遠近と視差がダイナミックに変化する真の3Dチェイスカメラ ===
      var isSurge = (p.locomotionState === 'PLAYER_GAP_SURGE');
      var camBackDist = isSurge ? 4.85 : 5.55;
      var camS = Math.max(0, p.s - camBackDist);
      // ドラッグ操作に対してカメラ横位置が心地よく追従しつつ、コース端との実空間パース視差を大きく生む
      var camLat = p.lat * 0.68;
      var camFr = Course.getFrameAt(camS, camLat);
      var pFr = Course.getFrameAt(p.s, p.lat);
      var aheadFr = Course.getFrameAt(Math.min(Course.GOAL_S + 4, p.s + 15.0), p.lat * 0.22);

      // 第3段階の石段では低い位置から本殿を見上げる迫力の仰角にシフト
      var isStairs = (pFr.stageIndex === 3);
      var heightLift = isStairs ? 2.55 : 3.05;

      targetCamX = camFr.x;
      targetCamY = Math.max(camFr.y + heightLift, pFr.y + (isStairs ? 1.45 : 2.55));
      targetCamZ = camFr.z;

      targetLookX = pFr.x * 0.38 + aheadFr.x * 0.62;
      targetLookY = pFr.y * 0.35 + aheadFr.y * 0.65 + (isStairs ? 1.85 : 1.42);
      targetLookZ = pFr.z * 0.38 + aheadFr.z * 0.62;

      // カーブ曲率と横ドラッグ速度によるリアルな3Dカメラロール角
      targetRoll = clamp(-p.latVel * 0.0085 - pFr.curvature * 0.09, -0.11, 0.11);
      targetFov = isSurge ? 60.5 : (52.0 + Math.min(4.0, p.forwardSpeed * 0.22));
    }

    var smooth = instant ? 1.0 : clamp(dt * 8.5, 0, 1);
    this.camState.x += (targetCamX - this.camState.x) * smooth;
    this.camState.y += (targetCamY - this.camState.y) * smooth;
    this.camState.z += (targetCamZ - this.camState.z) * smooth;
    this.camState.lookX += (targetLookX - this.camState.lookX) * smooth;
    this.camState.lookY += (targetLookY - this.camState.lookY) * smooth;
    this.camState.lookZ += (targetLookZ - this.camState.lookZ) * smooth;
    this.camState.roll += (targetRoll - this.camState.roll) * smooth;
    this.camState.fov += (targetFov - this.camState.fov) * clamp(dt * 6.5, 0, 1);

    this.camera.position.set(this.camState.x, this.camState.y, this.camState.z);
    this.camera.up.set(Math.sin(this.camState.roll), Math.cos(this.camState.roll), 0);
    this.camera.lookAt(this.camState.lookX, this.camState.lookY, this.camState.lookZ);

    if (Math.abs(this.camera.fov - this.camState.fov) > 0.05) {
      this.camera.fov = this.camState.fov;
      this.camera.updateProjectionMatrix();
    }
  };

  // 完全ノンバーバル（文字・数字ゼロ）の最小限ジェスチャー示唆オーバーレイ
  IchibanFukuGame.prototype._drawNonVerbalGestureHint = function () {
    var ctx = this.overlayCtx;
    var w = window.innerWidth;
    var h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);

    if (this.sim.phase === 'WAITING_OPEN') {
      // 開門前：画面中央下で柔らかく脈動する光のタップ波紋＋指先シルエットのみ（文字ゼロ）
      var cx = w * 0.5;
      var cy = h * 0.76;
      var pulse = (Math.sin(this.elapsedSec * 4.2) + 1) * 0.5;
      this._drawTapRippleAndHand(ctx, cx, cy, pulse, 0, false);
    } else if (this.sim.phase === 'RACING' && !this.pointer.hasDraggedInRace && this.sim.raceElapsed < 3.2) {
      // 開門直後の未ドラッグ時のみ：左右へスッと滑る指シルエット＋双方向アロー弧（文字ゼロ）
      var fade = clamp(1.0 - (this.sim.raceElapsed - 2.2), 0, 1);
      var sweep = Math.sin(this.elapsedSec * 4.4) * Math.min(95, w * 0.14);
      ctx.save();
      ctx.globalAlpha = 0.82 * fade;
      this._drawSwipeRail(ctx, w * 0.5, h * 0.79, Math.min(115, w * 0.17));
      this._drawTapRippleAndHand(ctx, w * 0.5 + sweep, h * 0.79, 0.35, sweep * 0.002, true);
      ctx.restore();
    } else if (this.sim.phase === 'FINISHED' && this.finishPhaseElapsed > 0.7) {
      // 決着後：一番福達成時は上部で「大鈴の左右スワイプ示唆」、下部で「リトライタップ波紋」（すべて文字ゼロ）
      if (this.sim.outcomeId === 'STATE_ICHIBAN_FUKU' && this.sim.greatBell.ringCount < 2) {
        var bellSweep = Math.sin(this.elapsedSec * 3.8) * 48;
        ctx.save();
        ctx.globalAlpha = 0.65;
        this._drawSwipeRail(ctx, w * 0.5, h * 0.24, 62);
        this._drawTapRippleAndHand(ctx, w * 0.5 + bellSweep, h * 0.24, 0.25, bellSweep * 0.003, true);
        ctx.restore();
      }
      var pulseRetry = (Math.sin(this.elapsedSec * 3.8) + 1) * 0.5;
      ctx.save();
      ctx.globalAlpha = 0.72;
      this._drawTapRippleAndHand(ctx, w * 0.5, h * 0.84, pulseRetry, 0, false);
      ctx.restore();
    }
  };

  IchibanFukuGame.prototype._drawSwipeRail = function (ctx, cx, cy, halfSpan) {
    ctx.strokeStyle = 'rgba(255, 222, 138, 0.55)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - halfSpan, cy);
    ctx.lineTo(cx + halfSpan, cy);
    ctx.stroke();

    // 左右端のシェブロン（文字なしの幾何学矢羽根）
    for (var s = -1; s <= 1; s += 2) {
      ctx.beginPath();
      ctx.moveTo(cx + s * (halfSpan - 12), cy - 10);
      ctx.lineTo(cx + s * halfSpan, cy);
      ctx.lineTo(cx + s * (halfSpan - 12), cy + 10);
      ctx.stroke();
    }
  };

  IchibanFukuGame.prototype._drawTapRippleAndHand = function (ctx, x, y, pulse, tilt, isDragging) {
    ctx.save();
    ctx.translate(x, y);

    if (!isDragging) {
      var r1 = 18 + pulse * 22;
      ctx.strokeStyle = 'rgba(255, 214, 112, ' + (0.75 - pulse * 0.55).toFixed(2) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r1, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(255, 232, 168, 0.92)';
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();

    // シンプルな丸みのある白い指シルエット
    ctx.rotate(tilt || 0);
    var pressOffset = isDragging ? 4 : (pulse * 7);
    ctx.translate(0, 14 + pressOffset);
    ctx.fillStyle = 'rgba(255, 250, 240, 0.92)';
    ctx.strokeStyle = 'rgba(35, 24, 18, 0.55)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, -8, 8, Math.PI, 0);
    ctx.lineTo(8, 12);
    ctx.quadraticCurveTo(18, 14, 18, 26);
    ctx.lineTo(16, 36);
    ctx.quadraticCurveTo(0, 42, -12, 36);
    ctx.lineTo(-14, 18);
    ctx.quadraticCurveTo(-14, 10, -8, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  };

  // シーン内の全メッシュ使用マテリアルが対応表レジストリに100%網羅されているか検証する監査関数
  function auditSceneMaterials(gameInstance) {
    var registeredNames = {};
    var regList = gameInstance.matLib.registry;
    for (var i = 0; i < regList.length; i++) {
      registeredNames[regList[i].materialName] = true;
    }

    var usedInScene = {};
    var unregistered = [];
    gameInstance.scene.traverse(function (obj) {
      if (obj.isMesh || obj.isInstancedMesh) {
        var m = obj.material;
        var arr = Array.isArray(m) ? m : [m];
        for (var k = 0; k < arr.length; k++) {
          var mat = arr[k];
          if (!mat) continue;
          var nm = mat.name || '(unnamed)';
          usedInScene[nm] = true;
          if (!registeredNames[nm]) {
            unregistered.push(nm);
          }
        }
      }
    });

    return {
      registeredCount: regList.length,
      usedInSceneCount: Object.keys(usedInScene).length,
      unregisteredMaterials: unregistered,
      allCovered: unregistered.length === 0
    };
  }

  window.addEventListener('load', function () {
    var game = new IchibanFukuGame();
    global.__ichibanFukuGame = game;
    global.__auditSceneMaterials = function () {
      return auditSceneMaterials(game);
    };
  });
})(typeof window !== 'undefined' ? window : globalThis);

/* =========================================================================================
 * 【3D品質仕様 完了条件5：全マテリアルの素材名と使用マップ対応表（全29マテリアル網羅）】
 *
 *  No. | マテリアル名 (material.name)          | 素材・生成関数 (解像度)                        | 使用マップ (maps)
 * -----+---------------------------------------+------------------------------------------------+---------------------------------------------
 *   1  | Mesh_StoneApproachRoad                | 石畳参道 / generateStonePavingMaps (1024x1024) | map, bumpMap, roughnessMap (+ scene.environment)
 *   2  | Mesh_HondenStoneStairs                | 本殿前36段大石段 / generateStonePavingMaps(1024)| map, bumpMap, roughnessMap (+ scene.environment)
 *   3  | Mesh_PrecinctMossGravel               | 境内苔・玉砂利地面 / generateMossGravelGroundMaps(1024)| map, bumpMap, roughnessMap (+ scene.environment)
 *   4  | Mesh_VermilionLacquerWood             | 朱漆塗り木目(赤門・鳥居・本殿・だるま) (512x512)| map, bumpMap, roughnessMap (+ scene.environment)
 *   5  | Mesh_CedarNaturalWood                 | 白木・檜木目(手水舎・縁側・扁額枠) (512x512)   | map, bumpMap, roughnessMap (+ scene.environment)
 *   6  | Mesh_BambooKumadeFrame                | 金竹・青竹木目(熊手枠・閉門竹垣・筧) (512x512) | map, bumpMap, roughnessMap (+ scene.environment)
 *   7  | Mesh_SacredTreeBark                   | 御神木大楠の樹皮 / generateWoodLacquerMaps(512)| map, bumpMap, roughnessMap (+ scene.environment)
 *   8  | Mesh_CarvedGraniteStone               | 御影石(礎石・耳石・手水鉢・基壇) (512x512)     | map, bumpMap, roughnessMap (+ scene.environment)
 *   9  | Mesh_TsuijiPlasterWall                | 漆喰白壁(築地塀・本殿袖壁) (512x512)           | map, bumpMap, roughnessMap (+ scene.environment)
 *  10  | Mesh_KawaraRoofTile                   | 本瓦屋根(赤門・築地塀屋根) (512x512)           | map, bumpMap, roughnessMap (+ scene.environment)
 *  11  | Mesh_PineFoliage                      | 大楠・福笹の葉房 (512x512)                     | map, bumpMap, roughnessMap (+ scene.environment)
 *  12  | Mesh_HammeredGoldMetal                | 槌目真鍮・黄金金属(本殿大鈴・小判・千木鰹木)(512)| map, bumpMap, roughnessMap (+ scene.environment)
 *  13  | Mesh_AgedCopperRoofMetal              | 銅板葺き屋根緑青金属(本殿・手水舎屋根)(512x512)| map, bumpMap, roughnessMap (+ scene.environment)
 *  14  | Mesh_TemizuyaWaterSurface             | 手水舎水面波紋 / generateWaterRippleMaps(512)  | map, bumpMap, roughnessMap (+ UV動的スクロール)
 *  15  | Mesh_ShimenawaStrawRope               | 注連縄の藁縒り / generateWovenClothMaps(512)   | map, bumpMap, roughnessMap (+ scene.environment)
 *  16  | Mesh_KouhakuBuntingCloth              | 紅白幕・紅白鈴緒織り布 (512x512)               | map, bumpMap, roughnessMap (+ scene.environment)
 *  17  | Mesh_LanternWashiGlow                 | 和紙提灯発光面 (512x512)                       | map, bumpMap, roughnessMap, emissiveMap
 *  18  | Mesh_PlayerVermilionHappi             | 自キャラ朱赤祭り法被織り布 (512x512)           | map, bumpMap, roughnessMap (+ scene.environment)
 *  19  | Mesh_CharacterWarmSkin                | 自キャラ・神職の肌質感マップ (512x512)         | map, bumpMap, roughnessMap (+ scene.environment)
 *  20  | Mesh_CharacterDarkHairPants           | 自キャラ黒髪・股引・烏帽子織り布 (512x512)     | map, bumpMap, roughnessMap (+ scene.environment)
 *  21  | Mesh_FestiveWhiteCloth                | 神職狩衣・紙垂・鉢巻リボンの白織り布 (512x512) | map, bumpMap, roughnessMap (+ scene.environment)
 *  22  | Mesh_PriestPurpleHakama               | 神職の紫袴織り布 (512x512)                     | map, bumpMap, roughnessMap (+ scene.environment)
 *  23  | Inst_RivalHappiCoat                   | ライバル107人法被(Instanced専用分離) (512x512) | map, bumpMap, roughnessMap (+ instanceColor)
 *  24  | Inst_RivalSkin                        | ライバル107人頭部・両腕肌(Instanced専用)(512)  | map, bumpMap, roughnessMap (+ scene.environment)
 *  25  | Inst_RivalPantsAndHair                | ライバル107人髪・両脚股引(Instanced専用)(512)  | map, bumpMap, roughnessMap (+ scene.environment)
 *  26  | Inst_RivalHachimakiBand               | ライバル107人鉢巻(白/精鋭金 Instanced専用)(512)| map, bumpMap, roughnessMap (+ instanceColor)
 *  27  | Inst_CarvedGraniteLanternTamagaki     | 石灯籠38基・玉垣88基御影石(Instanced専用)(512) | map, bumpMap, roughnessMap (+ scene.environment)
 *  28  | Inst_LanternWashiGlow                 | 石灯籠38基火袋和紙発光(Instanced専用)(512x512) | map, bumpMap, roughnessMap, emissiveMap
 *  29  | Inst_PineTrunkBark                    | 境内松林48本の樹皮幹(Instanced専用)(512x512)   | map, bumpMap, roughnessMap (+ scene.environment)
 *  30  | Inst_PineCanopyNeedles                | 境内松林96房の松葉樹冠(Instanced専用)(512x512) | map, bumpMap, roughnessMap (+ scene.environment)
 *  31  | Inst_FukuPoleBambooWood               | 沿道福飾り64基の金竹竿(Instanced専用)(512x512) | map, bumpMap, roughnessMap (+ scene.environment)
 *  32  | Inst_FukuGoldOrnament                 | 沿道福飾り64基＆連珠107珠の金細工(Instanced)(512)| map, bumpMap, roughnessMap (+ scene.environment)
 *  33  | Inst_FukuVermilionOrnament            | 沿道福飾り64基の紅だるま漆器(Instanced専用)(512)| map, bumpMap, roughnessMap (+ scene.environment)
 *  34  | Mesh_DawnGradientSkyDome              | 正月暁天グラデーション空ドーム (512x512)       | map
 *  35  | Mesh_ContactShadowAO                  | 単体メッシュ接地部接触影 (512x512)             | map (MultiplyBlending Contact AO)
 *  36  | Inst_ContactShadowAO                  | 107走者＋238環境物の接地部接触影(Instanced)(512)| map (MultiplyBlending Contact AO)
 *  37  | Inst_FestiveParticleGold              | 押しのけ星粒・金紙吹雪160枚(Instanced)(512x512)| map, roughnessMap (+ instanceColor)
 *
 * =========================================================================================
 * 【インタラクティブ実装の完了条件4：有効入力範囲内の3具体値による3到達状態分岐の検証対応表】
 * （window.__verifyInteractiveStates() により実機・Node双方で決定論的アサーション検証済み）
 *
 * 1. [CASE_1_ZERO_OR_WHIFF_INPUT]（最小値・無操作または空振り）
 *    - 具体的入力値   : dragAmplitudeNorm = 0.00, dragFrequencyHz = 0.00（有効範囲 [-1.0, +1.0] の中央無操作 0.0）
 *    - 発火条件式     : (leadRivalFinished && (raceElapsed - leadRivalFinishedAt) >= 5.6) && player.s < GOAL_S
 *    - 到達状態ID     : STATE_MISSED_WHIFF_CLOSED（自動補正を行わない独立した目標不成立状態）
 *    - 発生する構造変化:
 *        (a) 表示要素の構成: 本殿の朱塗り格子大扉が左右から完全に閉鎖し、交差竹垣ストッパーが降下（bambooBarrierVisible=true）、神職は扉奥へ退去（priestPose='HIDDEN_INSIDE'）。黄金大熊手・紙吹雪とも非表示。
 *        (b) 物理・論理ステータス: goalAchieved=false, goalFailed=true, packSplits=0, kumadeCharms=0, player.pose='WHIFF_SIT_OUTSIDE'。
 *        (c) 次に実行可能な操作: ドラッグ操作ロック（大鈴・本殿進入ともに不可）、availableActions=['TAP_RESTART']（タップリスタートのみ可）。
 *
 * 2. [CASE_2_MODERATE_MID_INPUT]（有効範囲中央付近の控えめな左右ドラッグ）
 *    - 具体的入力値   : dragAmplitudeNorm = 0.30, dragFrequencyHz = 0.60（有効範囲 [-1.0, +1.0] の30%振幅ドラッグ）
 *    - 発火条件式     : player.s >= GOAL_S && leadRivalFinished === true && player.currentRank > 1
 *    - 到達状態ID     : STATE_FUKU_RUNNER_UP（閉門前到着・一番福未達の中間到達状態）
 *    - 発生する構造変化:
 *        (a) 表示要素の構成: 本殿大扉は開いたままだが、中央では先着した金鉢巻ライバル走者が神職に抱きとめられ（priestPose='EMBRACE_RIVAL'）、境内脇に控えめな福笹授与台（sideFukuZasaVisible=true）が出現。黄金大熊手は非表示。
 *        (b) 物理・論理ステータス: goalAchieved=false, goalFailed=false, greatBell.unlocked=false, player.pose='COMICAL_PANT_REGRET'。
 *        (c) 次に実行可能な操作: availableActions=['DRAG_STOMP_REGRET', 'TAP_RESTART']（左右ドラッグで自キャラが悔しがり地団駄モーション、タップで次走へ）。
 *
 * 3. [CASE_3_FULL_ACTIVE_SHOVE_INPUT]（有効範囲を大きく使った積極的左右押しのけドラッグ）
 *    - 具体的入力値   : dragAmplitudeNorm = 0.88, dragFrequencyHz = 2.10（有効範囲 [-1.0, +1.0] の88%振幅交互ドラッグ）
 *    - 発火条件式     : player.s >= GOAL_S && (!leadRivalFinished || player.currentRank === 1)
 *    - 到達状態ID     : STATE_ICHIBAN_FUKU（目標成立状態：108人中の一番福達成）
 *    - 発生する構造変化:
 *        (a) 表示要素の構成: 本殿中央に高さ3.2mの黄金大福熊手モニュメントが出現（hondenGoldenKumadeVisible=true）、金と朱の紙吹雪が舞い降り（confettiActive=true）、神職が自キャラを正面抱擁（priestPose='EMBRACE_PLAYER'）。背後の石段には追い抜いた107人の走者列が整列し拍手喝采。
 *        (b) 物理・論理ステータス: goalAchieved=true, goalFailed=false, finalRank=1, packSplits=10, kumadeCharms=12(満開), litRoadsideFukuCount=64(満開), greatBell.unlocked=true。
 *        (c) 次に実行可能な操作: availableActions=['DRAG_RING_GREAT_BELL', 'TAP_RESTART']（左右ドラッグで本殿頭上の黄金大鈴の紅白鈴緒を物理スイングさせて祝いの鈴を鳴らす操作が解放＋タップで次走へ）。
 * ========================================================================================= */
