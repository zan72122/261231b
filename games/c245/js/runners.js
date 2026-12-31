/**
 * runners.js
 * 108人の3D走者（プレイヤー1人＋InstancedMesh多関節ライバル走者107人）および
 * 2種類の蓄積ビジュアル（①追い越した走者の隊列＆連珠タスキ、②背負い福熊手に溜まる12個の3D福飾り）＋祝祭パーティクル
 */
(function (global) {
  'use strict';

  var Course = global.ShrineCourse;

  function createMonotonicLathe(points2D, segments) {
    var pts = [];
    var prevY = -Infinity;
    for (var i = 0; i < points2D.length; i++) {
      var r = Math.max(0.0001, points2D[i][0]);
      var y = points2D[i][1];
      if (y < prevY) y = prevY + 0.0001;
      pts.push(new THREE.Vector2(r, y));
      prevY = y;
    }
    return new THREE.LatheGeometry(pts, segments || 20);
  }

  // 丸みのあるカプセル手足ジオメトリ（r128互換：単調増加YのLatheGeometryで上下半球キャップを生成）
  function createCapsuleLimbGeometry(rBottom, rTop, shaftLen, segs) {
    var pts = [];
    var capSteps = 5;
    // 下端 (-shaftLen - rBottom) から 上端 (0) まで原点を肩/股関節ピボットにしつつ単調増加Yで生成
    for (var i = 0; i <= capSteps; i++) {
      var a = -Math.PI * 0.5 + (i / capSteps) * (Math.PI * 0.5);
      pts.push([Math.max(0.001, Math.cos(a) * rBottom), -shaftLen + Math.sin(a) * rBottom]);
    }
    for (var j = 0; j <= capSteps; j++) {
      var b = (j / capSteps) * (Math.PI * 0.5);
      pts.push([Math.max(0.001, Math.cos(b) * rTop), Math.sin(b) * rTop]);
    }
    return createMonotonicLathe(pts, segs || 16);
  }

  function createKobanGeometry(scale) {
    var s = scale || 1;
    var shape = new THREE.Shape();
    shape.absellipse(0, 0, 0.085 * s, 0.145 * s, 0, Math.PI * 2, false, 0);
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.022 * s,
      bevelEnabled: true,
      bevelThickness: 0.01 * s,
      bevelSize: 0.01 * s,
      bevelSegments: 2
    });
    geo.center();
    return geo;
  }

  function RunnersRenderer(scene, matLib) {
    this.scene = scene;
    this.mats = matLib.mats;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    // 共通キャラクタージオメトリ（素の直方体・低分割球ゼロ）
    this.happiTorsoGeo = createMonotonicLathe([
      [0.30, 0.00],  // 法被の広がった裾
      [0.27, 0.20],
      [0.22, 0.36],  // 帯で締まった腰
      [0.25, 0.58],  // 胸・肩
      [0.19, 0.72],
      [0.11, 0.76]   // 襟首
    ], 22);

    this.headGeo = new THREE.SphereGeometry(0.195, 24, 18);
    this.hairCapGeo = createMonotonicLathe([
      [0.185, 0.00], [0.205, 0.07], [0.18, 0.16], [0.04, 0.22]
    ], 20);
    this.hachimakiGeo = new THREE.TorusGeometry(0.192, 0.032, 12, 28);
    this.hachimakiGeo.rotateX(Math.PI * 0.5);

    this.armGeo = createCapsuleLimbGeometry(0.058, 0.068, 0.44, 16);
    this.legGeo = createCapsuleLimbGeometry(0.068, 0.084, 0.52, 16);

    this.aoGeo = new THREE.PlaneGeometry(1, 1);
    this.aoGeo.rotateX(-Math.PI * 0.5);

    // プレイヤー構築（背負い福熊手12スロット＆連珠タスキ付き）
    this.playerRoot = null;
    this.playerBodyPivot = null;
    this.playerLeftArm = null;
    this.playerRightArm = null;
    this.playerLeftLeg = null;
    this.playerRightLeg = null;
    this.playerAO = null;
    this.playerRibbonL = null;
    this.playerRibbonR = null;
    this.kumadeCharmMeshes = [];
    this.kumadeCharmScales = [];
    this._buildPlayerCharacter();

    // 追い抜き連珠タスキ (最大107珠のInstancedMesh)
    this.tasukiBeadInst = null;
    this._buildTasukiBeadStream();

    // 107人のライバル走者 InstancedMesh 群
    this.rivalCount = 107;
    this.instTorso = null;
    this.instHead = null;
    this.instHair = null;
    this.instBand = null;
    this.instArm = null;
    this.instLeg = null;
    this.instAO = null;
    this._buildInstancedRivals();

    // 押しのけ星粒・集団割れ衝撃・一番福金紙吹雪パーティクル (160個)
    this.particleCount = 160;
    this.particleInst = null;
    this.particles = [];
    this._buildFestiveParticles();

    // 一時行列計算用オブジェクト（GCゼロ）
    this._dummy = new THREE.Object3D();
    this._limbDummy = new THREE.Object3D();
  }

  RunnersRenderer.prototype._buildPlayerCharacter = function () {
    this.playerRoot = new THREE.Group();
    this.root.add(this.playerRoot);

    this.playerAO = new THREE.Mesh(this.aoGeo, this.mats.Mesh_ContactShadowAO);
    this.playerAO.scale.set(1.05, 1, 1.05);
    this.playerAO.renderOrder = 1;
    this.root.add(this.playerAO);

    this.playerBodyPivot = new THREE.Group();
    this.playerRoot.add(this.playerBodyPivot);

    // 鮮やかな朱赤法被＋金帯
    var torso = new THREE.Mesh(this.happiTorsoGeo, this.mats.Mesh_PlayerVermilionHappi);
    torso.position.y = 0.54;
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.playerBodyPivot.add(torso);

    var obi = new THREE.Mesh(new THREE.TorusGeometry(0.222, 0.038, 12, 26), this.mats.Mesh_HammeredGoldMetal);
    obi.rotation.x = Math.PI * 0.5;
    obi.position.y = 0.89;
    this.playerBodyPivot.add(obi);

    // 頭部＋黒髪＋黄金鉢巻＋なびく白鉢巻リボン
    var head = new THREE.Mesh(this.headGeo, this.mats.Mesh_CharacterWarmSkin);
    head.position.y = 1.48;
    head.castShadow = true;
    this.playerBodyPivot.add(head);

    var hair = new THREE.Mesh(this.hairCapGeo, this.mats.Mesh_CharacterDarkHairPants);
    hair.position.y = 1.50;
    this.playerBodyPivot.add(hair);

    var band = new THREE.Mesh(this.hachimakiGeo, this.mats.Mesh_HammeredGoldMetal);
    band.position.y = 1.52;
    this.playerBodyPivot.add(band);

    var tailGeo = new THREE.PlaneGeometry(0.08, 0.42, 1, 4);
    tailGeo.translate(0, -0.21, 0);
    this.playerRibbonL = new THREE.Mesh(tailGeo, this.mats.Mesh_FestiveWhiteCloth);
    this.playerRibbonL.position.set(-0.06, 1.51, -0.20);
    this.playerRibbonL.rotation.x = 0.85;
    this.playerBodyPivot.add(this.playerRibbonL);

    this.playerRibbonR = new THREE.Mesh(tailGeo, this.mats.Mesh_FestiveWhiteCloth);
    this.playerRibbonR.position.set(0.06, 1.51, -0.20);
    this.playerRibbonR.rotation.x = 0.92;
    this.playerBodyPivot.add(this.playerRibbonR);

    // 両腕・両脚
    this.playerLeftArm = new THREE.Mesh(this.armGeo, this.mats.Mesh_CharacterWarmSkin);
    this.playerLeftArm.position.set(-0.29, 1.22, 0);
    this.playerLeftArm.castShadow = true;
    this.playerBodyPivot.add(this.playerLeftArm);

    this.playerRightArm = new THREE.Mesh(this.armGeo, this.mats.Mesh_CharacterWarmSkin);
    this.playerRightArm.position.set(0.29, 1.22, 0);
    this.playerRightArm.castShadow = true;
    this.playerBodyPivot.add(this.playerRightArm);

    this.playerLeftLeg = new THREE.Mesh(this.legGeo, this.mats.Mesh_CharacterDarkHairPants);
    this.playerLeftLeg.position.set(-0.12, 0.56, 0);
    this.playerLeftLeg.castShadow = true;
    this.playerBodyPivot.add(this.playerLeftLeg);

    this.playerRightLeg = new THREE.Mesh(this.legGeo, this.mats.Mesh_CharacterDarkHairPants);
    this.playerRightLeg.position.set(0.12, 0.56, 0);
    this.playerRightLeg.castShadow = true;
    this.playerBodyPivot.add(this.playerRightLeg);

    // === 溜まるもの②-A：背負い福熊手ラック（集団突破＆本殿接近で最大12個の立体縁起物が豪華に実る） ===
    var kumadeGroup = new THREE.Group();
    kumadeGroup.position.set(0, 1.05, -0.26);
    kumadeGroup.rotation.x = -0.14;
    this.playerBodyPivot.add(kumadeGroup);

    var mainShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.95, 12), this.mats.Mesh_BambooKumadeFrame);
    mainShaft.position.y = 0.35;
    kumadeGroup.add(mainShaft);

    // 扇状に広がる竹爪5本＋ミニ注連縄リング
    for (var t = -2; t <= 2; t++) {
      var tine = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.68, 8), this.mats.Mesh_BambooKumadeFrame);
      tine.position.set(t * 0.11, 0.64, 0);
      tine.rotation.z = -t * 0.24;
      kumadeGroup.add(tine);
    }
    var miniRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.036, 10, 24), this.mats.Mesh_ShimenawaStrawRope);
    miniRing.position.set(0, 0.66, -0.02);
    kumadeGroup.add(miniRing);

    // 12個の3D福飾りチャーム（小判・だるま・打ち出の小槌・福鈴を扇状に配置、初期スケール0）
    var kobanGeo = createKobanGeometry(1.0);
    var darumaGeo = createMonotonicLathe([
      [0.02, 0.0], [0.11, 0.05], [0.13, 0.13], [0.09, 0.21], [0.02, 0.25]
    ], 18);
    var bellGeo = createMonotonicLathe([
      [0.02, 0.0], [0.09, 0.04], [0.11, 0.11], [0.05, 0.18]
    ], 18);

    var slotCoords = [
      [0.00, 0.66, -0.05],
      [-0.22, 0.72, -0.04], [0.22, 0.72, -0.04],
      [-0.36, 0.56, -0.03], [0.36, 0.56, -0.03],
      [-0.16, 0.94, -0.04], [0.16, 0.94, -0.04],
      [0.00, 1.02, -0.04],
      [-0.38, 0.84, -0.03], [0.38, 0.84, -0.03],
      [-0.50, 0.70, -0.02], [0.50, 0.70, -0.02]
    ];

    for (var c = 0; c < 12; c++) {
      var charmMesh;
      if (c % 3 === 0) {
        charmMesh = new THREE.Mesh(darumaGeo, this.mats.Mesh_VermilionLacquerWood);
        charmMesh.position.set(slotCoords[c][0], slotCoords[c][1] - 0.10, slotCoords[c][2]);
      } else if (c % 3 === 1) {
        charmMesh = new THREE.Mesh(kobanGeo, this.mats.Mesh_HammeredGoldMetal);
        charmMesh.position.set(slotCoords[c][0], slotCoords[c][1], slotCoords[c][2]);
      } else {
        charmMesh = new THREE.Mesh(bellGeo, this.mats.Mesh_HammeredGoldMetal);
        charmMesh.position.set(slotCoords[c][0], slotCoords[c][1] - 0.06, slotCoords[c][2]);
      }
      charmMesh.scale.set(0.0001, 0.0001, 0.0001);
      charmMesh.visible = false;
      kumadeGroup.add(charmMesh);
      this.kumadeCharmMeshes.push(charmMesh);
      this.kumadeCharmScales.push(0.0);
    }
  };

  RunnersRenderer.prototype._buildTasukiBeadStream = function () {
    // 溜まるもの①-B：追い越した走者1人につき1珠ずつ背後に連なってなびく金の縁起連珠ストリーム（最大107珠）
    var beadGeo = new THREE.SphereGeometry(0.068, 12, 10);
    this.tasukiBeadInst = new THREE.InstancedMesh(beadGeo, this.mats.Inst_FukuGoldOrnament, 107);
    this.tasukiBeadInst.frustumCulled = false;
    this.root.add(this.tasukiBeadInst);
  };

  RunnersRenderer.prototype._buildInstancedRivals = function () {
    var n = this.rivalCount;
    this.instTorso = new THREE.InstancedMesh(this.happiTorsoGeo, this.mats.Inst_RivalHappiCoat, n);
    this.instHead = new THREE.InstancedMesh(this.headGeo, this.mats.Inst_RivalSkin, n);
    this.instHair = new THREE.InstancedMesh(this.hairCapGeo, this.mats.Inst_RivalPantsAndHair, n);
    this.instBand = new THREE.InstancedMesh(this.hachimakiGeo, this.mats.Inst_RivalHachimakiBand, n);
    this.instArm = new THREE.InstancedMesh(this.armGeo, this.mats.Inst_RivalSkin, n * 2);
    this.instLeg = new THREE.InstancedMesh(this.legGeo, this.mats.Inst_RivalPantsAndHair, n * 2);
    this.instAO = new THREE.InstancedMesh(this.aoGeo, this.mats.Inst_ContactShadowAO, n);

    var parts = [this.instTorso, this.instHead, this.instHair, this.instBand, this.instArm, this.instLeg];
    for (var i = 0; i < parts.length; i++) {
      parts[i].castShadow = true;
      parts[i].receiveShadow = true;
      parts[i].frustumCulled = false;
      this.root.add(parts[i]);
    }
    this.instAO.renderOrder = 1;
    this.instAO.frustumCulled = false;
    this.root.add(this.instAO);

    // ライバル走者の法被カラー（プレイヤーの鮮朱赤と明確に区別できる飽和した中間〜濃色＋先頭精鋭の黄金色）
    var happiPalette = [
      new THREE.Color(0x23458c), // 藍染
      new THREE.Color(0x1b5e56), // 深青緑
      new THREE.Color(0x552c6e), // 江戸紫
      new THREE.Color(0x283652), // 鉄紺
      new THREE.Color(0x6b3a24), // 栗皮茶
      new THREE.Color(0xd99b1e)  // 先頭第10集団：精鋭金茶法被
    ];
    var whiteBand = new THREE.Color(0xf4efe6);
    var goldBand = new THREE.Color(0xffcf40);

    for (var r = 0; r < n; r++) {
      var isElite = r >= 97; // pack 9 (最後の10人)
      var col = isElite ? happiPalette[5] : happiPalette[r % 5];
      this.instTorso.setColorAt(r, col);
      this.instBand.setColorAt(r, isElite ? goldBand : whiteBand);
    }
    if (this.instTorso.instanceColor) this.instTorso.instanceColor.needsUpdate = true;
    if (this.instBand.instanceColor) this.instBand.instanceColor.needsUpdate = true;
  };

  RunnersRenderer.prototype._buildFestiveParticles = function () {
    var flakeGeo = createKobanGeometry(0.45);
    this.particleInst = new THREE.InstancedMesh(flakeGeo, this.mats.Inst_FestiveParticleGold, this.particleCount);
    this.particleInst.frustumCulled = false;
    this.root.add(this.particleInst);

    var colors = [
      new THREE.Color(0xffd24a),
      new THREE.Color(0xff5436),
      new THREE.Color(0xfff4d2)
    ];

    for (var i = 0; i < this.particleCount; i++) {
      this.particleInst.setColorAt(i, colors[i % colors.length]);
      this.particles.push({
        active: false,
        x: 0, y: -50, z: 0,
        vx: 0, vy: 0, vz: 0,
        life: 0, maxLife: 1,
        rotX: i * 0.5, rotY: i * 0.9,
        scale: 1
      });
    }
    if (this.particleInst.instanceColor) this.particleInst.instanceColor.needsUpdate = true;
  };

  RunnersRenderer.prototype.spawnShoveBurst = function (worldX, worldY, worldZ, dir, count) {
    var spawned = 0;
    for (var i = 0; i < this.particleCount && spawned < (count || 10); i++) {
      var pt = this.particles[i];
      if (!pt.active) {
        pt.active = true;
        pt.x = worldX;
        pt.y = worldY + 1.05;
        pt.z = worldZ;
        var a = Math.random() * Math.PI * 2;
        var spd = 1.8 + Math.random() * 3.6;
        pt.vx = Math.cos(a) * spd + (dir || 0) * 2.4;
        pt.vy = 2.6 + Math.random() * 3.2;
        pt.vz = Math.sin(a) * spd;
        pt.maxLife = 0.55 + Math.random() * 0.35;
        pt.life = pt.maxLife;
        pt.scale = 0.8 + Math.random() * 0.7;
        spawned++;
      }
    }
  };

  RunnersRenderer.prototype.spawnVictoryConfetti = function (centerX, centerY, centerZ) {
    var spawned = 0;
    for (var i = 0; i < this.particleCount && spawned < 6; i++) {
      var pt = this.particles[i];
      if (!pt.active) {
        pt.active = true;
        pt.x = centerX + (Math.random() - 0.5) * 9.5;
        pt.y = centerY + 5.2 + Math.random() * 2.5;
        pt.z = centerZ + (Math.random() - 0.5) * 7.5;
        pt.vx = (Math.random() - 0.5) * 1.4;
        pt.vy = -1.2 - Math.random() * 1.1;
        pt.vz = (Math.random() - 0.5) * 1.4;
        pt.maxLife = 2.4 + Math.random() * 1.2;
        pt.life = pt.maxLife;
        pt.scale = 1.1 + Math.random() * 0.6;
        spawned++;
      }
    }
  };

  RunnersRenderer.prototype.update = function (sim, dt, elapsedSec) {
    this._updatePlayerMesh(sim, dt, elapsedSec);
    this._updateRivalInstances(sim, elapsedSec);
    this._updateParticles(sim, dt);
  };

  RunnersRenderer.prototype._updatePlayerMesh = function (sim, dt, elapsedSec) {
    var p = sim.player;
    var fr = Course.getFrameAt(p.s, p.lat);

    var strideBob = Math.abs(Math.sin(p.runCycle)) * (sim.phase === 'RACING' ? 0.11 : 0.03);
    var posY = fr.y + strideBob;

    if (sim.phase === 'FINISHED') {
      if (sim.outcomeId === 'STATE_ICHIBAN_FUKU') {
        // 本殿中央で神職と歓喜のジャンプ＆抱擁
        var winFrame = Course.getFrameAt(Course.GOAL_S + 1.35, 0);
        fr = winFrame;
        posY = winFrame.y + 0.12 + Math.abs(Math.sin(elapsedSec * 6.2)) * 0.24;
      } else if (sim.outcomeId === 'STATE_FUKU_RUNNER_UP') {
        // 本殿脇で膝を曲げつつコミカルに地団駄を踏んで悔しがる
        var stomp = Math.abs(Math.sin(p.regretStompPhase)) * 0.16;
        posY = fr.y + stomp;
      } else if (sim.outcomeId === 'STATE_MISSED_WHIFF_CLOSED') {
        // 閉門した扉の手前／石段でコミカルにぺたんと尻もちをつく
        posY = fr.y - 0.34;
      }
    }

    this.playerRoot.position.set(fr.x, posY, fr.z);
    this.playerRoot.rotation.y = fr.yaw;

    // 接地AO影
    this.playerAO.position.set(fr.x, fr.y + 0.022, fr.z);

    // ドラッグ時の肩から押し込む前傾＆ロール姿勢
    var forwardTilt = sim.phase === 'RACING' ? (p.locomotionState === 'PLAYER_GAP_SURGE' ? 0.28 : 0.18) : 0.06;
    if (p.pose === 'WHIFF_SIT_OUTSIDE') {
      this.playerBodyPivot.rotation.set(-0.18, 0, 0);
      this.playerLeftLeg.rotation.set(-1.35, 0, -0.25);
      this.playerRightLeg.rotation.set(-1.35, 0, 0.25);
      this.playerLeftArm.rotation.set(-0.4, 0, 0.45);
      this.playerRightArm.rotation.set(-0.4, 0, -0.45);
    } else if (p.pose === 'EMBRACED_CHAMPION') {
      this.playerBodyPivot.rotation.set(-0.08, Math.PI, Math.sin(elapsedSec * 5.0) * 0.08);
      // 両手を高々とバンザイ！
      this.playerLeftArm.rotation.set(2.75, 0, 0.35);
      this.playerRightArm.rotation.set(2.75, 0, -0.35);
      this.playerLeftLeg.rotation.set(Math.sin(elapsedSec * 6.2) * 0.3, 0, 0);
      this.playerRightLeg.rotation.set(-Math.sin(elapsedSec * 6.2) * 0.3, 0, 0);
    } else if (p.pose === 'COMICAL_PANT_REGRET') {
      this.playerBodyPivot.rotation.set(0.32, 0, Math.sin(p.regretStompPhase) * 0.14);
      this.playerLeftArm.rotation.set(-0.85, 0, 0.3);
      this.playerRightArm.rotation.set(-0.85, 0, -0.3);
      this.playerLeftLeg.rotation.set(Math.sin(p.regretStompPhase * 2) * 0.55, 0, 0);
      this.playerRightLeg.rotation.set(-Math.sin(p.regretStompPhase * 2) * 0.55, 0, 0);
    } else {
      this.playerBodyPivot.rotation.set(forwardTilt, -p.bargeLean * 0.45, p.bargeLean);
      var swing = Math.sin(p.runCycle) * (sim.phase === 'RACING' ? 0.92 : 0.22);
      var shoveArmBoostL = p.latVel < -1.5 ? 0.65 : 0;
      var shoveArmBoostR = p.latVel > 1.5 ? 0.65 : 0;
      this.playerLeftArm.rotation.set(-swing * 0.95, 0, 0.22 + shoveArmBoostL);
      this.playerRightArm.rotation.set(swing * 0.95, 0, -0.22 - shoveArmBoostR);
      this.playerLeftLeg.rotation.set(swing, 0, 0);
      this.playerRightLeg.rotation.set(-swing, 0, 0);
    }

    // 鉢巻リボンの風なびき
    var wind = 0.75 + Math.min(0.65, p.forwardSpeed * 0.045);
    this.playerRibbonL.rotation.x = wind + Math.sin(elapsedSec * 16.0) * 0.18;
    this.playerRibbonR.rotation.x = wind + Math.cos(elapsedSec * 15.0) * 0.18;

    // 背負い福熊手の12個の3D福飾りポップアップ更新
    for (var c = 0; c < this.kumadeCharmMeshes.length; c++) {
      var targetSc = c < p.kumadeCharms ? 1.0 : 0.0;
      var cur = this.kumadeCharmScales[c];
      cur += (targetSc - cur) * Math.min(1, dt * 9.0);
      this.kumadeCharmScales[c] = cur;
      var mesh = this.kumadeCharmMeshes[c];
      if (cur > 0.02) {
        mesh.visible = true;
        var pop = cur < 0.96 ? (cur * 1.24) : (1.0 + Math.sin(elapsedSec * 5.0 + c) * 0.05);
        mesh.scale.set(pop, pop, pop);
      } else {
        mesh.visible = false;
      }
    }

    // 追い抜き連珠タスキ（追い越した走者数 0..107 に応じてプレイヤー背後へ流麗な金の珠列がなびく）
    var activeBeads = Math.min(107, p.trailingBeads);
    for (var b = 0; b < 107; b++) {
      if (b < activeBeads && sim.phase !== 'WAITING_OPEN') {
        var backDist = 0.38 + b * 0.085;
        var beadS = Math.max(0, p.s - backDist);
        var waveLat = p.lat * Math.exp(-b * 0.04) + Math.sin(elapsedSec * 9.0 - b * 0.38) * (0.14 + Math.min(0.45, b * 0.008));
        var bFr = Course.getFrameAt(beadS, waveLat);
        var archY = bFr.y + 0.88 + Math.sin(elapsedSec * 7.0 - b * 0.25) * 0.08;
        this._dummy.position.set(bFr.x, archY, bFr.z);
        this._dummy.rotation.set(0, bFr.yaw, 0);
        var bScale = 1.0 - (b / 140) * 0.45;
        this._dummy.scale.set(bScale, bScale, bScale);
      } else {
        this._dummy.position.set(0, -100, 0);
        this._dummy.scale.set(0.0001, 0.0001, 0.0001);
      }
      this._dummy.updateMatrix();
      this.tasukiBeadInst.setMatrixAt(b, this._dummy.matrix);
    }
    this.tasukiBeadInst.instanceMatrix.needsUpdate = true;
  };

  RunnersRenderer.prototype._updateRivalInstances = function (sim, elapsedSec) {
    var dummy = this._dummy;
    var limb = this._limbDummy;

    for (var i = 0; i < sim.rivals.length; i++) {
      var r = sim.rivals[i];
      var displayS = r.s;
      var displayLat = r.lat;
      var extraYaw = r.spinAngle;
      var isCelebrationClap = false;

      if (sim.phase === 'FINISHED') {
        if (sim.outcomeId === 'STATE_ICHIBAN_FUKU') {
          // 一番福達成時：追い越された107人が石段〜本殿前広場にずらりと整列し、プレイヤーに向かって拍手喝采！
          var row = Math.floor(i / 6);
          var col = i % 6;
          displayS = Course.GOAL_S - 2.2 - row * 1.15;
          var sideSign = col < 3 ? -1 : 1;
          displayLat = sideSign * (1.15 + (col % 3) * 0.78);
          isCelebrationClap = true;
          extraYaw = -sideSign * 0.35;
        } else if (sim.outcomeId === 'STATE_FUKU_RUNNER_UP' && r.id === sim.winnerRunnerId) {
          // ライバル一番福走者が本殿中央で神職に抱きとめられている！
          displayS = Course.GOAL_S + 1.45;
          displayLat = 0.45;
          extraYaw = Math.PI;
          isCelebrationClap = true;
        }
      }

      var fr = Course.getFrameAt(displayS, displayLat);
      var isBouncing = (r.state === 'RUNNER_SHOVED_BOUNCE');
      var bob = isBouncing ? 0 : Math.abs(Math.sin(r.runCycle)) * (sim.phase === 'RACING' ? 0.095 : 0.025);
      var baseY = fr.y + r.hopY + bob;
      var totalYaw = fr.yaw + extraYaw;

      var leanX = isBouncing ? -0.28 : (sim.phase === 'RACING' ? 0.16 : 0.04);
      var leanZ = isBouncing ? Math.sin(elapsedSec * 22.0 + r.flailPhase) * 0.38 : 0;

      // 接地AO影（跳ね上がった高さに応じて影が少し小さくなるリアル接地表現）
      var aoScale = Math.max(0.45, 0.96 - r.hopY * 0.24);
      dummy.position.set(fr.x, fr.y + 0.02, fr.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(aoScale, 1, aoScale);
      dummy.updateMatrix();
      this.instAO.setMatrixAt(i, dummy.matrix);

      // 胴体 (Happi)
      dummy.position.set(fr.x, baseY + 0.54, fr.z);
      dummy.rotation.order = 'YXZ';
      dummy.rotation.set(leanX, totalYaw, leanZ);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      this.instTorso.setMatrixAt(i, dummy.matrix);

      // 頭部・髪・鉢巻（胴体の上端オフセットを回転行列で合成）
      var headOffsetY = 0.93;
      var sinZ = Math.sin(leanZ), cosZ = Math.cos(leanZ);
      var sinX = Math.sin(leanX);
      var hx = fr.x - sinZ * headOffsetY * Math.cos(totalYaw) + sinX * headOffsetY * Math.sin(totalYaw);
      var hy = baseY + 0.54 + headOffsetY * cosZ * Math.cos(leanX);
      var hz = fr.z + sinZ * headOffsetY * Math.sin(totalYaw) + sinX * headOffsetY * Math.cos(totalYaw);

      dummy.position.set(hx, hy, hz);
      dummy.updateMatrix();
      this.instHead.setMatrixAt(i, dummy.matrix);

      dummy.position.set(hx, hy + 0.02, hz);
      dummy.updateMatrix();
      this.instHair.setMatrixAt(i, dummy.matrix);

      dummy.position.set(hx, hy + 0.04, hz);
      dummy.updateMatrix();
      this.instBand.setMatrixAt(i, dummy.matrix);

      // 両腕・両脚の関節アニメーション（押しのけ跳躍中は両手両足をコミカルにバタつかせる！）
      var cosYaw = Math.cos(totalYaw);
      var sinYaw = Math.sin(totalYaw);
      var swing = Math.sin(r.runCycle) * (sim.phase === 'RACING' ? 0.88 : 0.18);

      for (var side = -1; side <= 1; side += 2) {
        var armIdx = i * 2 + (side < 0 ? 0 : 1);
        var shX = fr.x + cosYaw * (side * 0.28);
        var shY = baseY + 1.20;
        var shZ = fr.z - sinYaw * (side * 0.28);

        limb.position.set(shX, shY, shZ);
        limb.rotation.order = 'YXZ';
        if (isBouncing) {
          // 「おっとっと！」と両腕を上へ広げてバタバタさせるコミカルポーズ
          var flail = Math.sin(elapsedSec * 28.0 + r.flailPhase + side) * 0.55;
          limb.rotation.set(2.35 + flail, totalYaw, -side * 0.58);
        } else if (isCelebrationClap) {
          var clap = Math.abs(Math.sin(elapsedSec * 9.0 + i * 0.3)) * 0.35;
          limb.rotation.set(2.2, totalYaw, -side * (0.15 + clap));
        } else {
          limb.rotation.set(side * swing * 0.9, totalYaw, -side * 0.18);
        }
        limb.scale.set(1, 1, 1);
        limb.updateMatrix();
        this.instArm.setMatrixAt(armIdx, limb.matrix);

        var legIdx = armIdx;
        var hipX = fr.x + cosYaw * (side * 0.12);
        var hipY = baseY + 0.56;
        var hipZ = fr.z - sinYaw * (side * 0.12);

        limb.position.set(hipX, hipY, hipZ);
        if (isBouncing) {
          var kick = Math.cos(elapsedSec * 26.0 + r.flailPhase + side) * 0.75;
          limb.rotation.set(kick, totalYaw, -side * 0.32);
        } else {
          limb.rotation.set(-side * swing, totalYaw, 0);
        }
        limb.updateMatrix();
        this.instLeg.setMatrixAt(legIdx, limb.matrix);
      }
    }

    this.instAO.instanceMatrix.needsUpdate = true;
    this.instTorso.instanceMatrix.needsUpdate = true;
    this.instHead.instanceMatrix.needsUpdate = true;
    this.instHair.instanceMatrix.needsUpdate = true;
    this.instBand.instanceMatrix.needsUpdate = true;
    this.instArm.instanceMatrix.needsUpdate = true;
    this.instLeg.instanceMatrix.needsUpdate = true;
  };

  RunnersRenderer.prototype._updateParticles = function (sim, dt) {
    if (sim.sceneDisposition.confettiActive) {
      var hFr = Course.getFrameAt(Course.GOAL_S + 1.0, 0);
      this.spawnVictoryConfetti(hFr.centerX, hFr.y, hFr.centerZ);
    }

    var dummy = this._dummy;
    for (var i = 0; i < this.particleCount; i++) {
      var pt = this.particles[i];
      if (pt.active) {
        pt.life -= dt;
        if (pt.life <= 0) {
          pt.active = false;
          dummy.position.set(0, -100, 0);
          dummy.scale.set(0.0001, 0.0001, 0.0001);
        } else {
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.z += pt.vz * dt;
          if (!sim.sceneDisposition.confettiActive) {
            pt.vy -= 8.5 * dt;
          } else {
            pt.vx += Math.sin(pt.life * 7.0 + i) * 0.8 * dt;
          }
          pt.rotX += dt * 7.0;
          pt.rotY += dt * 9.0;
          var s = pt.scale * Math.min(1, pt.life / 0.25);
          dummy.position.set(pt.x, pt.y, pt.z);
          dummy.rotation.set(pt.rotX, pt.rotY, 0);
          dummy.scale.set(s, s, s);
        }
      } else {
        dummy.position.set(0, -100, 0);
        dummy.scale.set(0.0001, 0.0001, 0.0001);
      }
      dummy.updateMatrix();
      this.particleInst.setMatrixAt(i, dummy.matrix);
    }
    this.particleInst.instanceMatrix.needsUpdate = true;
  };

  global.RunnersRenderer = RunnersRenderer;
})(typeof window !== 'undefined' ? window : globalThis);
