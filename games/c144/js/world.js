/* しびれあしで おしょうこう — 3段階のお堂空間・厳密物量構築モジュール */
(function () {
  'use strict';

  function buildWorld(scene, mats) {
    const G = window.ShibireGeometry;
    const world = {
      attendees: [],        // 全28人（第1段階6人 + 第2段階17人 + 第3段階5人[お坊さん1+親族4]）
      teacups: [],          // 計6個（第1段階4個 + 第2段階脇机上2個）
      sweetPlates: [],      // 第1段階2枚
      baskets: [],          // 第2段階4個
      juzuPouches: [],      // 第2段階3個
      sideDesks: [],        // 第2段階2台
      chochins: [],         // 第3段階 天井の丸提灯4個
      candleFlames: [],     // 第3段階 金の燭台2本の炎
      zabutonInstances: [], // InstancedMesh 座布団管理リスト
      zabutonMeshes: {},
      protagonistRig: null,
      departureZabuton: null,
      bowZabuton: null,
      censerInfo: null,
      orinInfo: null,
      buddhaInfo: null,
      smokeBallPool: [],
      risingRingsGroup: new THREE.Group(),
      detachedPuffsGroup: new THREE.Group(),
      counts: {
        stage1Tatami: 0,
        stage2Tatami: 0,
        stage1Zabuton: 0,
        stage2Zabuton: 0,
        stage3BowZabuton: 0,
        stage1Attendees: 0,
        stage2SeatedAttendees: 0,
        stage2StandingAttendees: 0,
        stage3Monk: 0,
        stage3Relatives: 0,
        stage1Teacups: 0,
        stage1SweetPlates: 0,
        stage2Baskets: 0,
        stage2JuzuPouches: 0,
        stage2SideDesks: 0,
        stage2DeskTeacups: 0,
        stage3Mosen: 0,
        stage3Shokodai: 0,
        stage3Censer: 0,
        stage3MakkoBowl: 0,
        stage3Candlesticks: 0,
        stage3FlowerVases: 0,
        stage3Orin: 0,
        stage3Buddha: 0,
        stage3Chochin: 0
      }
    };

    scene.add(world.risingRingsGroup);
    scene.add(world.detachedPuffsGroup);

    // 1. 遠景の空グラデーションドーム＆奥行きフォグ（パステル一色・白飛び禁止）
    scene.fog = new THREE.Fog(0xc68e5e, 19.0, 46.0);
    const skyGeo = new THREE.SphereGeometry(52, 32, 20);
    const sPos = skyGeo.attributes.position;
    const sCols = [];
    const colZenith = new THREE.Color('#27477a');
    const colMidSky = new THREE.Color('#9c6e5b');
    const colHorizon = new THREE.Color('#e8a668');
    const colGround = new THREE.Color('#3b2112');
    const tmpC = new THREE.Color();
    for (let i = 0; i < sPos.count; i++) {
      const ny = sPos.getY(i) / 52;
      if (ny > 0.25) {
        tmpC.copy(colMidSky).lerp(colZenith, Math.min(1, (ny - 0.25) / 0.75));
      } else if (ny >= 0) {
        tmpC.copy(colHorizon).lerp(colMidSky, ny / 0.25);
      } else {
        tmpC.copy(colHorizon).lerp(colGround, Math.min(1, -ny * 2.5));
      }
      sCols.push(tmpC.r, tmpC.g, tmpC.b);
    }
    skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(sCols, 3));
    scene.add(new THREE.Mesh(skyGeo, mats.skyGradientDome));

    // 2. 光源設計（柔らかな影付き太陽光＋温かい内陣灯り）
    const hemiLight = new THREE.HemisphereLight(0xffe6bd, 0x4a311e, 0.62);
    hemiLight.position.set(0, 12, 0);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff0d4, 1.08);
    sunLight.position.set(7.5, 11.5, 8.5);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 1.0;
    sunLight.shadow.camera.far = 38.0;
    sunLight.shadow.camera.left = -8.5;
    sunLight.shadow.camera.right = 8.5;
    sunLight.shadow.camera.top = 15.0;
    sunLight.shadow.camera.bottom = -13.0;
    sunLight.shadow.bias = -0.0005;
    scene.add(sunLight);

    const altarGlow = new THREE.PointLight(0xffb44c, 0.92, 14.0, 1.6);
    altarGlow.position.set(0, 2.3, -3.2);
    scene.add(altarGlow);

    // 3. お堂の木造床・外周縁側・壁・障子・柱（InstancedMesh で奥行き密度を確保）
    const woodFloorGeo = new THREE.PlaneGeometry(18.0, 30.0);
    woodFloorGeo.rotateX(-Math.PI / 2);
    const woodFloor = new THREE.Mesh(woodFloorGeo, mats.hallWoodFloor);
    woodFloor.position.set(0, -0.025, 2.0);
    woodFloor.receiveShadow = true;
    scene.add(woodFloor);

    // 内陣（第3段階）の檜ステージ床
    const sanctuaryDeck = new THREE.Mesh(
      G.createBeveledTatamiGeometry(9.6, 8.6, 0.06),
      mats.hallWoodFloor
    );
    sanctuaryDeck.position.set(0, 0.0, -4.3);
    sanctuaryDeck.receiveShadow = true;
    scene.add(sanctuaryDeck);

    // 奥壁と左右の採光障子（外に空グラデーションが見える欄間抜け構造）
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(12.4, 5.2), mats.plasterWall);
    backWall.position.set(0, 2.5, -8.4);
    backWall.receiveShadow = true;
    scene.add(backWall);

    [-4.8, 4.8].forEach((wx) => {
      const shoji = new THREE.Mesh(new THREE.PlaneGeometry(22.0, 2.55), mats.shojiWashi);
      shoji.position.set(wx, 1.32, 2.2);
      shoji.rotation.y = wx < 0 ? Math.PI / 2 : -Math.PI / 2;
      scene.add(shoji);

      // 障子の檜腰板
      const wainscot = new THREE.Mesh(new THREE.PlaneGeometry(22.0, 0.65), mats.warmHinokiWood);
      wainscot.position.set(wx * 0.998, 0.32, 2.2);
      wainscot.rotation.y = wx < 0 ? Math.PI / 2 : -Math.PI / 2;
      scene.add(wainscot);
    });

    // お堂の丸柱16本＋頭貫梁8本（InstancedMesh）
    const pillarGeo = G.latheFromProfile([
      [0.001, 0.0],
      [0.165, 0.02],
      [0.145, 0.12],
      [0.135, 3.8],
      [0.155, 4.15],
      [0.001, 4.2]
    ], 24);
    const pillarPositions = [];
    for (let pz = 11.2; pz >= -7.8; pz -= 2.7) {
      pillarPositions.push([-4.55, 0, pz], [4.55, 0, pz]);
    }
    const pillarInst = new THREE.InstancedMesh(pillarGeo, mats.templePillarInstanced, pillarPositions.length);
    const dummy = new THREE.Object3D();
    pillarPositions.forEach((p, idx) => {
      dummy.position.set(p[0], p[1], p[2]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pillarInst.setMatrixAt(idx, dummy.matrix);
    });
    pillarInst.castShadow = true;
    pillarInst.receiveShadow = true;
    scene.add(pillarInst);

    // 4. 畳敷き（第1段階：12畳 + 第2段階：18畳 = 計30畳を InstancedMesh で厳密配置）
    const matW = 2.0, matD = 1.10, matH = 0.05;
    const tatamiGeo = G.createBeveledTatamiGeometry(matW - 0.02, matD - 0.02, matH);
    const tatamiInst = new THREE.InstancedMesh(tatamiGeo, mats.tatamiSurfaceInstanced, 30);
    const beriGeo = G.createBeveledTatamiGeometry(0.075, matD - 0.015, matH + 0.004);
    const beriInst = new THREE.InstancedMesh(beriGeo, mats.tatamiBeriInstanced, 60);

    let tIdx = 0, bIdx = 0;
    // row 0..3 -> 第1段階 4行×3列 = 12畳 (z = +10.45 .. +7.15)
    // row 4..9 -> 第2段階 6行×3列 = 18畳 (z = +6.05 .. +0.55)
    for (let row = 0; row < 10; row++) {
      const cz = 10.45 - row * matD;
      const isStage1 = row < 4;
      for (let col = 0; col < 3; col++) {
        const cx = (col - 1) * matW;
        dummy.position.set(cx, 0, cz);
        dummy.rotation.set(0, ((row + col) % 2) * 0.004, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        tatamiInst.setMatrixAt(tIdx++, dummy.matrix);

        if (isStage1) world.counts.stage1Tatami++;
        else world.counts.stage2Tatami++;

        // 左右の畳縁（たたみべり）
        [-matW * 0.5 + 0.045, matW * 0.5 - 0.045].forEach((bx) => {
          dummy.position.set(cx + bx, 0.002, cz);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          beriInst.setMatrixAt(bIdx++, dummy.matrix);
        });
      }
    }
    tatamiInst.receiveShadow = true;
    beriInst.receiveShadow = true;
    scene.add(tatamiInst, beriInst);

    // 静物接地影（Contact AO InstancedMesh）コレクタ
    const staticAOEntries = [];
    function pushStaticAO(x, y, z, rx, rz) {
      staticAOEntries.push({ x, y, z, rx, rz: rz || rx });
    }

    // 5. 座布団配置
    // 第1段階：主人公の出発座布団1枚 + 参列者座布団6枚 + 空き座布団2枚 = 計9枚
    // 第2段階：座布団16枚（正座参列者14枚 + 空き座布団2枚）
    // 第3段階：礼用座布団1枚
    const zabutonGeo = G.createPlumpZabutonGeometry(0.76, 0.72, 0.085);

    // 主人公の出発座布団 1枚
    world.departureZabuton = new THREE.Mesh(zabutonGeo, mats.zabutonHeroGold);
    world.departureZabuton.position.set(0, 0.055, 10.25);
    world.departureZabuton.castShadow = true;
    world.departureZabuton.receiveShadow = true;
    scene.add(world.departureZabuton);
    pushStaticAO(0, 0.028, 10.25, 0.96, 0.92);
    world.counts.stage1Zabuton++;

    // 第3段階の礼用座布団 1枚
    world.bowZabuton = new THREE.Mesh(zabutonGeo, mats.zabutonCeremonialPurple);
    world.bowZabuton.position.set(0, 0.068, -1.20);
    world.bowZabuton.castShadow = true;
    world.bowZabuton.receiveShadow = true;
    scene.add(world.bowZabuton);
    pushStaticAO(0, 0.042, -1.20, 0.96, 0.92);
    world.counts.stage3BowZabuton++;

    // 第1段階の残り8枚 + 第2段階の16枚 = 24枚を3色の InstancedMesh（各8枚）で構築し動的バウンスにも対応
    const stage1SeatedCoords = [
      { x: -1.88, z: 9.45, side: 1 },
      { x: -1.88, z: 8.30, side: 1 },
      { x: -1.88, z: 7.15, side: 1 },
      { x:  1.88, z: 9.45, side: -1 },
      { x:  1.88, z: 8.30, side: -1 },
      { x:  1.88, z: 7.15, side: -1 }
    ];
    const stage1EmptyZabutons = [
      { x: -1.32, z: 10.05 },
      { x:  1.32, z: 7.72 }
    ];

    // 第2段階 正座参列者14人（ジグザグのすり抜け通路を形成）＋空き座布団2枚＝16枚
    const stage2SeatedCoords = [
      { x: -2.18, z: 5.95, side: 1 },
      { x: -0.82, z: 5.90, side: 1 },
      { x:  1.96, z: 5.92, side: -1 },

      { x: -1.96, z: 4.72, side: 1 },
      { x:  0.78, z: 4.68, side: -1 },
      { x:  2.16, z: 4.74, side: -1 },

      { x: -2.18, z: 3.52, side: 1 },
      { x: -0.76, z: 3.48, side: 1 },
      { x:  1.92, z: 3.52, side: -1 },

      { x: -1.92, z: 2.32, side: 1 },
      { x:  0.76, z: 2.28, side: -1 },
      { x:  2.15, z: 2.34, side: -1 },

      { x: -1.72, z: 1.08, side: 1 },
      { x:  1.72, z: 1.08, side: -1 }
    ];
    const stage2EmptyZabutons = [
      { x:  2.32, z: 3.54 },
      { x: -2.32, z: 1.12 }
    ];

    const all24ZabutonSpecs = [];
    stage1SeatedCoords.forEach((c) => {
      all24ZabutonSpecs.push({ x: c.x, z: c.z, stage: 1 });
      world.counts.stage1Zabuton++;
    });
    stage1EmptyZabutons.forEach((c) => {
      all24ZabutonSpecs.push({ x: c.x, z: c.z, stage: 1 });
      world.counts.stage1Zabuton++;
    });
    stage2SeatedCoords.forEach((c) => {
      all24ZabutonSpecs.push({ x: c.x, z: c.z, stage: 2 });
      world.counts.stage2Zabuton++;
    });
    stage2EmptyZabutons.forEach((c) => {
      all24ZabutonSpecs.push({ x: c.x, z: c.z, stage: 2 });
      world.counts.stage2Zabuton++;
    });

    const zabMats = [
      mats.zabutonIndigoInstanced,
      mats.zabutonPlumInstanced,
      mats.zabutonMatchaInstanced
    ];
    const zabInstMeshes = zabMats.map((m) => {
      const im = new THREE.InstancedMesh(zabutonGeo, m, 8);
      im.castShadow = true;
      im.receiveShadow = true;
      scene.add(im);
      return im;
    });
    world.zabutonMeshes = zabInstMeshes;

    const bucketCounts = [0, 0, 0];
    all24ZabutonSpecs.forEach((spec, idx) => {
      const b = idx % 3;
      const localIdx = bucketCounts[b]++;
      const baseY = 0.055;
      dummy.position.set(spec.x, baseY, spec.z);
      dummy.rotation.set(0, ((idx * 17) % 7 - 3) * 0.025, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      zabInstMeshes[b].setMatrixAt(localIdx, dummy.matrix);
      pushStaticAO(spec.x, 0.028, spec.z, 0.94, 0.9);
      world.zabutonInstances.push({
        mesh: zabInstMeshes[b],
        index: localIdx,
        baseX: spec.x,
        baseY,
        baseZ: spec.z,
        baseRotY: ((idx * 17) % 7 - 3) * 0.025
      });
    });

    // 6. 参列者・お坊さんの配置（計28人）
    const garmentPalette = [
      mats.attendeeGarmentNavy,
      mats.attendeeGarmentOlive,
      mats.attendeeGarmentPlum,
      mats.attendeeGarmentAmber
    ];

    function spawnAttendee(cfg) {
      const npc = G.buildNPCCharacter(mats, {
        standing: cfg.standing,
        monk: cfg.monk,
        garmentMat: garmentPalette[cfg.idx % garmentPalette.length],
        silverHair: cfg.idx % 4 === 2,
        hairBun: cfg.idx % 2 === 1
      });
      const baseY = cfg.baseY !== undefined ? cfg.baseY : (cfg.standing ? 0.028 : 0.09);
      npc.root.position.set(cfg.x, baseY, cfg.z);
      npc.root.rotation.y = cfg.rotY;
      scene.add(npc.root);

      const ao = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.82).rotateX(-Math.PI / 2), mats.contactAOSingle);
      ao.position.set(cfg.x, cfg.aoY || 0.03, cfg.z);
      scene.add(ao);

      const entity = {
        id: 'npc_' + world.attendees.length,
        stage: cfg.stage,
        role: cfg.role,
        standing: !!cfg.standing,
        monk: !!cfg.monk,
        rig: npc,
        aoMesh: ao,
        zabutonRef: cfg.zabutonRef || null,
        baseX: cfg.x,
        baseY,
        baseZ: cfg.z,
        baseRotY: cfg.rotY,
        x: cfg.x,
        z: cfg.z,
        radius: cfg.standing ? 0.34 : 0.40,
        bounceState: 'CALM_SEIZA', // 'CALM_SEIZA' | 'BUMPED_SWAY' | 'SURPRISED'
        reactionState: 'WATCHING', // 'WATCHING' | 'CLAPPING_JOY' | 'GASSHO_BOW' | 'SURPRISED_HANDS'
        tiltAngle: 0,
        tiltVel: 0,
        pushDirX: 0,
        pushDirZ: 0,
        bumpCooldown: 0,
        neighborPropagated: false,
        clapDelay: 0,
        clapActiveTimer: 0
      };
      world.attendees.push(entity);
      return entity;
    }

    // 第1段階：左右に広く空けて正座している参列者 6人（左列3人・右列3人）
    stage1SeatedCoords.forEach((c, idx) => {
      spawnAttendee({
        idx,
        stage: 1,
        role: 'stage1_seated',
        x: c.x,
        z: c.z,
        rotY: c.side > 0 ? Math.PI * 0.62 : -Math.PI * 0.62,
        zabutonRef: world.zabutonInstances[idx]
      });
      world.counts.stage1Attendees++;
    });

    // 第2段階：ジグザグに座る正座の参列者 14人
    stage2SeatedCoords.forEach((c, idx) => {
      spawnAttendee({
        idx: idx + 6,
        stage: 2,
        role: 'stage2_seated',
        x: c.x,
        z: c.z,
        rotY: c.side > 0 ? Math.PI * 0.72 : -Math.PI * 0.72,
        zabutonRef: world.zabutonInstances[8 + idx]
      });
      world.counts.stage2SeatedAttendees++;
    });

    // 第2段階：通路脇で小さく会釈しながら順番を譲ってくれる立ち姿の参列者 3人
    const stage2StandingCoords = [
      { x:  1.26, z: 5.30, rotY: -Math.PI * 0.55 },
      { x: -1.26, z: 4.10, rotY:  Math.PI * 0.55 },
      { x:  1.28, z: 1.72, rotY: -Math.PI * 0.55 }
    ];
    stage2StandingCoords.forEach((c, idx) => {
      spawnAttendee({
        idx: idx + 20,
        stage: 2,
        role: 'stage2_standing',
        standing: true,
        x: c.x,
        z: c.z,
        rotY: c.rotY
      });
      world.counts.stage2StandingAttendees++;
    });

    // 第3段階：最前列に正座する親族 4人（左2人・右2人）＋お坊さん 1人＝計5人
    const stage3RelativesCoords = [
      { x: -1.62, z: -1.12, rotY: Math.PI * 0.82 },
      { x: -2.28, z: -1.36, rotY: Math.PI * 0.76 },
      { x:  1.62, z: -1.12, rotY: -Math.PI * 0.82 },
      { x:  2.28, z: -1.36, rotY: -Math.PI * 0.76 }
    ];
    stage3RelativesCoords.forEach((c, idx) => {
      spawnAttendee({
        idx: idx + 23,
        stage: 3,
        role: 'stage3_relative',
        x: c.x,
        z: c.z,
        baseY: 0.045,
        aoY: 0.046,
        rotY: c.rotY
      });
      world.counts.stage3Relatives++;
    });

    spawnAttendee({
      idx: 27,
      stage: 3,
      role: 'stage3_monk',
      monk: true,
      x: 1.54,
      z: -2.32,
      baseY: 0.045,
      aoY: 0.046,
      rotY: -Math.PI * 0.25
    });
    world.counts.stage3Monk++;

    // 7. 第1段階・第2段階の小物群（厳密数値）
    const teacupGeo = G.createTeacupGeometry();
    const saucerGeo = G.latheFromProfile([
      [0.001, 0.0],
      [0.055, 0.002],
      [0.082, 0.014],
      [0.075, 0.017],
      [0.001, 0.008]
    ], 24);

    function spawnTeacup(x, y, z, stageTag) {
      const grp = new THREE.Group();
      grp.position.set(x, y, z);
      const saucer = new THREE.Mesh(saucerGeo, mats.darkLacquerWood);
      saucer.castShadow = true;
      const cup = new THREE.Mesh(teacupGeo, mats.celadonCeramic);
      cup.position.y = 0.01;
      cup.castShadow = true;

      // 連鎖揺れ時にぷっと出る湯気リング
      const steamRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.05, 0.013, 10, 22).rotateX(Math.PI / 2),
        mats.smokeCloudWhite
      );
      steamRing.position.y = 0.14;
      steamRing.visible = false;

      grp.add(saucer, cup, steamRing);
      scene.add(grp);
      if (y < 0.1) pushStaticAO(x, 0.028, z, 0.22, 0.22);

      const tc = {
        group: grp,
        cupMesh: cup,
        steamRing,
        x, y, z,
        stage: stageTag,
        tipState: 'UPRIGHT', // 'UPRIGHT' | 'WOBBLE_SPILL'
        wobbleTimer: 0
      };
      world.teacups.push(tc);
      return tc;
    }

    // 第1段階：脇に置かれた湯呑み 4個
    [
      [-1.38, 0.026, 9.25],
      [ 1.38, 0.026, 9.25],
      [-1.38, 0.026, 8.10],
      [ 1.38, 0.026, 7.02]
    ].forEach(([x, y, z]) => {
      spawnTeacup(x, y, z, 1);
      world.counts.stage1Teacups++;
    });

    // 第1段階：丸い茶菓子皿 2枚（紅白和菓子つき）
    const plateGeo = G.createSweetPlateGeometry();
    [
      [-1.40, 0.026, 7.26],
      [ 1.40, 0.026, 8.32]
    ].forEach(([x, y, z]) => {
      const pGrp = new THREE.Group();
      pGrp.position.set(x, y, z);
      const plate = new THREE.Mesh(plateGeo, mats.warmCreamCeramic);
      plate.castShadow = true;
      const manju1 = new THREE.Mesh(new THREE.SphereGeometry(0.036, 18, 14), mats.warmCreamCeramic);
      manju1.scale.set(1, 0.72, 1);
      manju1.position.set(-0.032, 0.032, 0);
      const manju2 = new THREE.Mesh(new THREE.SphereGeometry(0.034, 18, 14), mats.smokeCloudPink);
      manju2.scale.set(1, 0.72, 1);
      manju2.position.set(0.034, 0.032, 0.01);
      pGrp.add(plate, manju1, manju2);
      scene.add(pGrp);
      pushStaticAO(x, 0.028, z, 0.30, 0.30);
      world.sweetPlates.push(pGrp);
      world.counts.stage1SweetPlates++;
    });

    // 第2段階：丸い手荷物カゴ 4個
    const basketGeo = G.createBambooBasketGeometry();
    [
      [-1.36, 0.026, 5.75],
      [ 1.32, 0.026, 4.55],
      [-1.28, 0.026, 3.35],
      [ 1.28, 0.026, 2.15]
    ].forEach(([x, y, z]) => {
      const bGrp = new THREE.Group();
      bGrp.position.set(x, y, z);
      const bMesh = new THREE.Mesh(basketGeo, mats.bambooBasket);
      bMesh.castShadow = true;
      bMesh.receiveShadow = true;
      // 中に畳まれた風呂敷包み
      const cloth = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 14), mats.zabutonHeroGold);
      cloth.scale.set(1.0, 0.55, 0.9);
      cloth.position.y = 0.14;
      bGrp.add(bMesh, cloth);
      scene.add(bGrp);
      pushStaticAO(x, 0.028, z, 0.44, 0.44);
      world.baskets.push({ group: bGrp, x, z, wobbleTimer: 0 });
      world.counts.stage2Baskets++;
    });

    // 第2段階：数珠袋 3個
    const pouchGeo = G.createJuzuPouchGeometry();
    [
      [-0.42, 0.045, 5.82],
      [ 0.38, 0.045, 4.62],
      [-0.38, 0.045, 3.42]
    ].forEach(([x, y, z], idx) => {
      const pouch = new THREE.Mesh(pouchGeo, mats.juzuPouchSilk);
      pouch.position.set(x, y, z);
      pouch.rotation.y = (idx - 1) * 0.45;
      pouch.castShadow = true;
      scene.add(pouch);
      pushStaticAO(x, 0.028, z, 0.25, 0.20);
      world.juzuPouches.push(pouch);
      world.counts.stage2JuzuPouches++;
    });

    // 第2段階：低い脇机 2台 ＋ 机の上の湯呑み 2個
    [
      [-2.48, 0.026, 4.72],
      [ 2.48, 0.026, 2.32]
    ].forEach(([x, y, z]) => {
      const desk = G.buildCraftedTable(mats, { width: 0.52, depth: 0.68, height: 0.30, goldTrim: false });
      desk.position.set(x, y, z);
      scene.add(desk);
      pushStaticAO(x, 0.028, z, 0.62, 0.78);
      world.sideDesks.push(desk);
      world.counts.stage2SideDesks++;

      spawnTeacup(x, y + 0.302, z, 2);
      world.counts.stage2DeskTeacups++;
    });

    // 8. 第3段階：赤い毛氈1枚・焼香台1台・仏具一式・金色の仏像1体・丸提灯4個
    // 赤い毛氈 1枚
    const mosenGeo = G.createBeveledTatamiGeometry(5.2, 4.0, 0.024);
    const mosenMesh = new THREE.Mesh(mosenGeo, mats.redMosenCarpet);
    mosenMesh.position.set(0, 0.032, -2.05);
    mosenMesh.receiveShadow = true;
    scene.add(mosenMesh);
    world.counts.stage3Mosen++;

    // 焼香台 1台
    const shokodai = G.buildCraftedTable(mats, { width: 2.36, depth: 0.80, height: 0.74, goldTrim: true });
    shokodai.position.set(0, 0.042, -2.36);
    scene.add(shokodai);
    pushStaticAO(0, 0.044, -2.36, 2.5, 0.96);
    world.counts.stage3Shokodai++;

    const tableTopY = 0.042 + 0.742;

    // 大きな香炉 1個
    const censerGroup = new THREE.Group();
    censerGroup.position.set(0, tableTopY, -2.30);
    const censerBody = new THREE.Mesh(G.createLargeCenserGeometry(), mats.bronzeCenserCeramic);
    censerBody.castShadow = true;
    censerBody.receiveShadow = true;
    censerGroup.add(censerBody);

    // 三足と金耳ハンドル
    for (let f = 0; f < 3; f++) {
      const a = (f / 3) * Math.PI * 2 + Math.PI / 6;
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), mats.gildedBrass);
      foot.scale.set(0.85, 1.3, 0.85);
      foot.position.set(Math.cos(a) * 0.11, 0.03, Math.sin(a) * 0.11);
      censerGroup.add(foot);
    }
    [-1, 1].forEach((s) => {
      const ear = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.015, 12, 22), mats.gildedBrass);
      ear.position.set(s * 0.195, 0.21, 0);
      ear.rotation.y = Math.PI / 2;
      censerGroup.add(ear);
    });
    const ashDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.02, 28), mats.incenseAshBed);
    ashDisk.position.y = 0.238;
    censerGroup.add(ashDisk);

    // 焼香成立時に香炉へ立つ線香メッシュ（初期は非表示）
    const plantedStickGroup = new THREE.Group();
    plantedStickGroup.position.set(0, 0.24, 0);
    plantedStickGroup.visible = false;
    const pStick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 16), mats.incenseStickGreen);
    pStick.position.y = 0.11;
    const pEmber = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 14), mats.incenseEmberTip);
    pEmber.position.y = 0.235;
    plantedStickGroup.add(pStick, pEmber);
    censerGroup.add(plantedStickGroup);

    scene.add(censerGroup);
    world.censerInfo = {
      group: censerGroup,
      plantedStickGroup,
      offeringState: 'IDLE', // 'IDLE' | 'IGNITED_BLOOM'
      hasIncense: false
    };
    world.counts.stage3Censer++;

    // 抹香鉢 1個
    const makkoGroup = new THREE.Group();
    makkoGroup.position.set(-0.44, tableTopY, -2.20);
    const makkoBody = new THREE.Mesh(G.createMakkoBowlGeometry(), mats.celadonCeramic);
    makkoBody.castShadow = true;
    const makkoPowder = new THREE.Mesh(new THREE.SphereGeometry(0.072, 20, 14), mats.incenseAshBed);
    makkoPowder.scale.set(1, 0.45, 1);
    makkoPowder.position.y = 0.095;
    makkoGroup.add(makkoBody, makkoPowder);
    scene.add(makkoGroup);
    world.counts.stage3MakkoBowl++;

    // おりん 1組（りん台・りん布団・おりん鉢・りん棒・共鳴音波リング）
    const orinGroup = new THREE.Group();
    orinGroup.position.set(0.48, tableTopY, -2.20);
    const rinStand = new THREE.Mesh(
      G.latheFromProfile([[0.001, 0], [0.085, 0.005], [0.062, 0.045], [0.092, 0.065], [0.001, 0.068]], 26),
      mats.darkLacquerWood
    );
    const rinCushion = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.026, 14, 24).rotateX(Math.PI / 2), mats.juzuPouchSilk);
    rinCushion.position.y = 0.082;
    const rinBowl = new THREE.Mesh(G.createOrinBowlGeometry(), mats.gildedBrass);
    rinBowl.position.y = 0.096;
    rinBowl.castShadow = true;

    const strikerPivot = new THREE.Group();
    strikerPivot.position.set(0.14, 0.14, 0.04);
    const strikerStick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.19, 16), mats.darkLacquerWood);
    strikerStick.rotation.z = Math.PI * 0.36;
    strikerPivot.add(strikerStick);

    const soundWaveMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.018, 12, 42).rotateX(Math.PI / 2),
      mats.orinSoundWaveGold
    );
    soundWaveMesh.position.y = 0.16;
    soundWaveMesh.visible = false;

    orinGroup.add(rinStand, rinCushion, rinBowl, strikerPivot, soundWaveMesh);
    scene.add(orinGroup);
    world.orinInfo = {
      group: orinGroup,
      strikerPivot,
      soundWaveMesh,
      resonanceState: 'SILENT', // 'SILENT' | 'RESONATING'
      waveRadius: 0
    };
    world.counts.stage3Orin++;

    // 金の燭台 2本
    const candleGeo = G.createCandlestickGeometry();
    [-0.76, 0.76].forEach((cx) => {
      const cGrp = new THREE.Group();
      cGrp.position.set(cx, tableTopY, -2.42);
      const stand = new THREE.Mesh(candleGeo, mats.gildedBrass);
      stand.castShadow = true;
      const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.021, 0.14, 18), mats.warmCreamCeramic);
      wax.position.y = 0.42;
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.026, 16, 14), mats.candleFlame);
      flame.scale.set(0.72, 1.65, 0.72);
      flame.position.y = 0.515;
      cGrp.add(stand, wax, flame);
      scene.add(cGrp);
      world.candleFlames.push(flame);
      world.counts.stage3Candlesticks++;
    });

    // 花立 2基（明るい生花を InstancedMesh で華やかに充填）
    const vaseGeo = G.createFlowerVaseGeometry();
    const blossomGeo = new THREE.SphereGeometry(0.048, 16, 14);
    blossomGeo.scale(1.15, 0.78, 1.15);
    const blossomInst = new THREE.InstancedMesh(blossomGeo, mats.blossomFlowerInstanced, 28);
    let blIdx = 0;

    [-1.04, 1.04].forEach((vx) => {
      const vGrp = new THREE.Group();
      vGrp.position.set(vx, tableTopY, -2.38);
      const vase = new THREE.Mesh(vaseGeo, mats.celadonCeramic);
      vase.castShadow = true;
      vGrp.add(vase);

      for (let s = 0; s < 5; s++) {
        const ang = (s / 5) * Math.PI * 2;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.22, 10), mats.leafGreen);
        stem.position.set(Math.cos(ang) * 0.03, 0.31, Math.sin(ang) * 0.03);
        stem.rotation.z = Math.cos(ang) * 0.26;
        stem.rotation.x = Math.sin(ang) * 0.26;
        vGrp.add(stem);
      }
      scene.add(vGrp);
      world.counts.stage3FlowerVases++;

      // 各花立に14輪ずつ明るい花びら塊を配置
      for (let b = 0; b < 14; b++) {
        const a = (b / 14) * Math.PI * 2;
        const ringR = b < 5 ? 0.045 : 0.105;
        const hy = b < 5 ? 0.45 : 0.39 + (b % 3) * 0.025;
        dummy.position.set(vx + Math.cos(a) * ringR, tableTopY + hy, -2.38 + Math.sin(a) * ringR);
        dummy.rotation.set(0.2 * Math.sin(a), a, 0.2 * Math.cos(a));
        dummy.scale.setScalar(0.85 + (b % 3) * 0.14);
        dummy.updateMatrix();
        blossomInst.setMatrixAt(blIdx++, dummy.matrix);
      }
    });
    blossomInst.castShadow = true;
    scene.add(blossomInst);

    // 須弥壇＋奥で微笑む丸っこい金色の仏像 1体
    const shumidan = G.buildCraftedTable(mats, { width: 3.1, depth: 1.75, height: 0.62, goldTrim: true });
    shumidan.position.set(0, 0.042, -5.35);
    scene.add(shumidan);
    pushStaticAO(0, 0.044, -5.35, 3.3, 1.95);

    const buddhaInfo = G.buildSmilingBuddhaStatue(mats);
    buddhaInfo.group.position.set(0, 0.665, -5.30);
    scene.add(buddhaInfo.group);
    world.buddhaInfo = buddhaInfo;
    world.counts.stage3Buddha++;

    // 天井の丸提灯 4個
    const chochinGeo = G.createChochinGeometry();
    [
      [-2.05, 3.18,  3.8],
      [ 2.05, 3.18,  3.8],
      [-1.92, 3.12, -1.9],
      [ 1.92, 3.12, -1.9]
    ].forEach(([lx, ly, lz]) => {
      const lGrp = new THREE.Group();
      lGrp.position.set(lx, ly, lz);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.1, 10), mats.darkLacquerWood);
      cord.position.y = 0.95;
      const body = new THREE.Mesh(chochinGeo, mats.chochinWashi);
      const capB = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.04, 22), mats.darkLacquerWood);
      const capT = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.04, 22), mats.darkLacquerWood);
      capT.position.y = 0.525;
      lGrp.add(cord, body, capB, capT);
      scene.add(lGrp);

      const pLight = new THREE.PointLight(0xffbe64, 0.36, 9.5, 1.8);
      pLight.position.set(lx, ly - 0.12, lz);
      scene.add(pLight);

      world.chochins.push(lGrp);
      world.counts.stage3Chochin++;
    });

    // 静物群の接地接触影（InstancedMesh 一括描画）
    const aoPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const staticAOInst = new THREE.InstancedMesh(aoPlane, mats.contactAOInstanced, staticAOEntries.length);
    staticAOEntries.forEach((e, idx) => {
      dummy.position.set(e.x, e.y, e.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(e.rx, 1, e.rz);
      dummy.updateMatrix();
      staticAOInst.setMatrixAt(idx, dummy.matrix);
    });
    scene.add(staticAOInst);

    // 9. 主人公（1人・線香1本持ち）と頭上に連なる煙だまプール（最大12玉）
    world.protagonistRig = G.buildProtagonistRig(mats);
    world.protagonistRig.root.position.set(0, 0.04, 10.25);
    scene.add(world.protagonistRig.root);

    const smokeGeo = G.createFluffySmokeBallGeometry();
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(smokeGeo, i >= 8 ? mats.smokeCloudGold : mats.smokeCloudWhite);
      m.visible = false;
      scene.add(m);
      world.smokeBallPool.push(m);
    }

    window.__SCENE_COUNTS__ = Object.assign({}, world.counts);
    return world;
  }

  window.ShibireWorld = {
    buildWorld
  };
})();
