/* しびれあしで おしょうこう 3D — 本格木造本堂・内陣聖域・雪見障子外庭・明暗集光照明・3段階厳密物量構築モジュール */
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
      chochinLights: [],    // 提灯4基のゆらぎ用PointLight配列
      candleFlames: [],     // 第3段階 金の燭台2本の二重炎グループ
      zabutonInstances: [], // InstancedMesh 座布団管理リスト
      zabutonMeshes: [],
      protagonistRig: null,
      departureZabuton: null,
      bowZabuton: null,
      censerInfo: null,
      orinInfo: null,
      buddhaInfo: null,
      buddhaSpot: null,
      altarWarmBounce: null,
      heroStartSpot: null,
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

    const dummy = new THREE.Object3D();

    // =========================================================================
    // 1. 夕暮れ外景の空グラデーション天球 ＆ 濃琥珀闇フォグ（白茶けパステル霧を廃止）
    // =========================================================================
    scene.fog = new THREE.FogExp2(0x1f120b, 0.014);
    const skyGeo = new THREE.SphereGeometry(58, 32, 22);
    const sPos = skyGeo.attributes.position;
    const sCols = [];
    const colZenith = new THREE.Color('#13223d');
    const colMidSky = new THREE.Color('#5a352e');
    const colHorizon = new THREE.Color('#d98445');
    const colGround = new THREE.Color('#140b06');
    const tmpC = new THREE.Color();
    for (let i = 0; i < sPos.count; i++) {
      const ny = sPos.getY(i) / 58;
      if (ny > 0.22) {
        tmpC.copy(colMidSky).lerp(colZenith, Math.min(1, (ny - 0.22) / 0.78));
      } else if (ny >= 0) {
        tmpC.copy(colHorizon).lerp(colMidSky, ny / 0.22);
      } else {
        tmpC.copy(colHorizon).lerp(colGround, Math.min(1, -ny * 3.0));
      }
      sCols.push(tmpC.r, tmpC.g, tmpC.b);
    }
    skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(sCols, 3));
    scene.add(new THREE.Mesh(skyGeo, mats.skyGradientDome));

    // =========================================================================
    // 2. 明暗設計と「光の中心＝須弥壇・金色の仏像」の確立（シャドウ投影は厳選2灯）
    // =========================================================================
    // 環境半球光は 0.22 に抑え、格天井裏や脇陣に深い暗部を残す
    const hemiLight = new THREE.HemisphereLight(0xd8b48a, 0x180d06, 0.22);
    hemiLight.position.set(0, 12, 0);
    scene.add(hemiLight);

    // シャドウ光源①：左手の雪見障子・濡れ縁側から斜めに差し込む夕暮れ外光
    const sunLight = new THREE.DirectionalLight(0xffe6be, 0.74);
    sunLight.position.set(-9.2, 7.6, 4.8);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 1.0;
    sunLight.shadow.camera.far = 34.0;
    sunLight.shadow.camera.left = -8.0;
    sunLight.shadow.camera.right = 8.0;
    sunLight.shadow.camera.top = 15.0;
    sunLight.shadow.camera.bottom = -12.0;
    sunLight.shadow.bias = -0.0003;
    sunLight.shadow.normalBias = 0.018;
    scene.add(sunLight);

    // シャドウ光源②：お堂全体の光の中心をつくる内陣本尊フォーカル集光スポット
    const buddhaSpot = new THREE.SpotLight(0xffcf68, 2.85, 13.5, 0.52, 0.68, 1.7);
    buddhaSpot.position.set(0, 3.82, -2.85);
    buddhaSpot.target.position.set(0, 1.38, -5.30);
    buddhaSpot.castShadow = true;
    buddhaSpot.shadow.mapSize.width = 1024;
    buddhaSpot.shadow.mapSize.height = 1024;
    buddhaSpot.shadow.camera.near = 0.8;
    buddhaSpot.shadow.camera.far = 9.5;
    buddhaSpot.shadow.bias = -0.0003;
    buddhaSpot.shadow.normalBias = 0.015;
    scene.add(buddhaSpot);
    scene.add(buddhaSpot.target);
    world.buddhaSpot = buddhaSpot;

    // 焼香台〜須弥壇打敷・蓮華座・高杯供物を下から照らし上げる灯火バウンス光
    const altarWarmBounce = new THREE.PointLight(0xff9a36, 1.35, 6.4, 2.0);
    altarWarmBounce.position.set(0, 1.18, -4.40);
    scene.add(altarWarmBounce);
    world.altarWarmBounce = { light: altarWarmBounce, baseIntensity: 1.35 };

    // 手前の主人公と祝儀金襴出発座布団を優しく際立たせる開始スポット光
    const heroStartSpot = new THREE.SpotLight(0xffe2ad, 1.08, 8.2, 0.48, 0.78, 1.8);
    heroStartSpot.position.set(0, 3.75, 11.35);
    heroStartSpot.target.position.set(0, 0.15, 10.25);
    scene.add(heroStartSpot);
    scene.add(heroStartSpot.target);
    world.heroStartSpot = { light: heroStartSpot, baseIntensity: 1.08 };

    // 静物接地影（MultiplyBlending Contact AO InstancedMesh）コレクタ
    const staticAOEntries = [];
    function pushStaticAO(x, y, z, rx, rz) {
      staticAOEntries.push({ x, y, z, rx, rz: rz || rx });
    }

    // =========================================================================
    // 3. 拭漆・蝋引き欅板床・内陣ステージ・畳30枚（目向きチェッカー反射）＆框（かまち）
    // =========================================================================
    const woodFloorGeo = new THREE.PlaneGeometry(10.2, 24.5);
    woodFloorGeo.rotateX(-Math.PI / 2);
    const woodFloor = new THREE.Mesh(woodFloorGeo, mats.hallWoodFloor);
    woodFloor.position.set(0, -0.024, 2.2);
    woodFloor.receiveShadow = true;
    scene.add(woodFloor);

    // 内陣（第3段階）の一段高い拭漆板床ステージ
    const sanctuaryDeck = new THREE.Mesh(
      G.createBeveledTatamiGeometry(9.5, 8.6, 0.06, 3.2, 2.8),
      mats.hallWoodFloor
    );
    sanctuaryDeck.position.set(0, 0.0, -4.32);
    sanctuaryDeck.receiveShadow = true;
    scene.add(sanctuaryDeck);

    // 内陣上がり框（黒漆×金錺金具で畳座敷と内陣聖域の境界を引き締める）
    const sanctuaryKamachi = new THREE.Mesh(
      G.createBeveledTatamiGeometry(9.52, 0.18, 0.072, 4.0, 0.3),
      mats.darkLacquerWood
    );
    sanctuaryKamachi.position.set(0, 0.008, -0.03);
    sanctuaryKamachi.receiveShadow = true;
    scene.add(sanctuaryKamachi);
    [-3.6, -1.8, 0, 1.8, 3.6].forEach((kx) => {
      const plate = new THREE.Mesh(G.createBeveledTatamiGeometry(0.24, 0.19, 0.076, 0.5, 0.5), mats.gildedBrass);
      plate.position.set(kx, 0.009, -0.03);
      scene.add(plate);
    });

    // 畳敷き（第1段階：12畳 + 第2段階：18畳 = 計30畳、正規化UV + 隣り合う畳の目向き明暗差）
    const matW = 2.0, matD = 1.10, matH = 0.05;
    const tatamiGeo = G.createBeveledTatamiGeometry(matW - 0.018, matD - 0.018, matH, 1.0, 1.0);
    const tatamiInst = new THREE.InstancedMesh(tatamiGeo, mats.tatamiSurfaceInstanced, 30);
    const beriGeo = G.createBeveledTatamiGeometry(0.075, matD - 0.014, matH + 0.004, 1.0, 8.0);
    const beriInst = new THREE.InstancedMesh(beriGeo, mats.tatamiBeriInstanced, 60);

    const colEven = new THREE.Color(0xffffff);
    const colOdd = new THREE.Color(0xd7e0b8);
    let tIdx = 0, bIdx = 0;
    for (let row = 0; row < 10; row++) {
      const cz = 10.45 - row * matD;
      const isStage1 = row < 4;
      for (let col = 0; col < 3; col++) {
        const cx = (col - 1) * matW;
        const isAlt = ((row + col) & 1) === 1;
        dummy.position.set(cx, 0, cz);
        // 交互に180度回転させることで非対称蒲鉾法線の反射角が反転し、和室特有の目向き明暗差が生まれる
        dummy.rotation.set(0, (isAlt ? Math.PI : 0) + (((row * 3 + col) % 5 - 2) * 0.0018), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        tatamiInst.setMatrixAt(tIdx, dummy.matrix);
        tatamiInst.setColorAt(tIdx, isAlt ? colOdd : colEven);
        tIdx++;

        if (isStage1) world.counts.stage1Tatami++;
        else world.counts.stage2Tatami++;

        [-matW * 0.5 + 0.044, matW * 0.5 - 0.044].forEach((bx) => {
          dummy.position.set(cx + bx, 0.002, cz);
          dummy.rotation.set(0, isAlt ? Math.PI : 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          beriInst.setMatrixAt(bIdx++, dummy.matrix);
        });
      }
    }
    if (tatamiInst.instanceColor) tatamiInst.instanceColor.needsUpdate = true;
    tatamiInst.receiveShadow = true;
    beriInst.receiveShadow = true;
    scene.add(tatamiInst, beriInst);

    // 30畳外周を建築的に締める黒光り欅の『畳寄せ・框（かまち）』
    const sideKamachiGeo = G.createBeveledTatamiGeometry(0.14, 11.16, 0.058, 0.2, 6.0);
    [-3.065, 3.065].forEach((kx) => {
      const km = new THREE.Mesh(sideKamachiGeo, mats.kamachiWood);
      km.position.set(kx, 0.002, 5.50);
      km.receiveShadow = true;
      km.castShadow = true;
      scene.add(km);
    });
    const frontKamachi = new THREE.Mesh(G.createBeveledTatamiGeometry(6.27, 0.14, 0.058, 4.0, 0.2), mats.kamachiWood);
    frontKamachi.position.set(0, 0.002, 11.06);
    frontKamachi.receiveShadow = true;
    scene.add(frontKamachi);

    // =========================================================================
    // 4. 木造寺院建築（丸柱16本・礎盤・根巻金具・組物・頭貫・内法長押・反り虹梁8本・格天井・組子＆雪見障子28枚）
    // =========================================================================
    const pillarZList = [];
    for (let b = 0; b < 8; b++) {
      pillarZList.push(11.2 - b * 2.7); // 11.2, 8.5, 5.8, 3.1, 0.4, -2.3, -5.0, -7.7
    }
    const pillarPositions = [];
    pillarZList.forEach((pz) => {
      pillarPositions.push([-4.55, 0, pz], [4.55, 0, pz]);
    });

    // 丸柱本体 16本
    const pillarGeo = G.latheFromProfile([
      [0.001, 0.0],
      [0.162, 0.02],
      [0.156, 0.35],
      [0.146, 3.65],
      [0.138, 4.18],
      [0.001, 4.26]
    ], 24);
    const pillarInst = new THREE.InstancedMesh(pillarGeo, mats.templePillarInstanced, pillarPositions.length);

    // 二重彫刻礎盤（そばん）16基 ＋ 銅真鍮の根巻金具 16個
    const plinthGeo = G.latheFromProfile([
      [0.001, 0.0],
      [0.245, 0.005],
      [0.238, 0.055],
      [0.205, 0.085],
      [0.195, 0.125],
      [0.001, 0.13]
    ], 20);
    const plinthInst = new THREE.InstancedMesh(plinthGeo, mats.pillarPlinthInstanced, pillarPositions.length);
    const collarGeo = new THREE.CylinderGeometry(0.162, 0.166, 0.17, 20);
    const collarInst = new THREE.InstancedMesh(collarGeo, mats.pillarCollarBrassInstanced, pillarPositions.length);

    pillarPositions.forEach((p, idx) => {
      dummy.position.set(p[0], -0.02, p[2]);
      dummy.rotation.set(0, (idx * 1.3) % (Math.PI * 2), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pillarInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p[0], -0.022, p[2]);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      plinthInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p[0], 0.17, p[2]);
      dummy.updateMatrix();
      collarInst.setMatrixAt(idx, dummy.matrix);

      pushStaticAO(p[0], -0.018, p[2], 0.62, 0.62);
    });
    pillarInst.castShadow = true;
    pillarInst.receiveShadow = true;
    plinthInst.receiveShadow = true;
    scene.add(pillarInst, plinthInst, collarInst);

    // 建築梁・組物（大斗・肘木・頭貫・内法長押・反り虹梁8本・蟇股束）を一括 InstancedMesh 化
    const unitTimberGeo = G.createBeveledTatamiGeometry(1.0, 1.0, 1.0, 1.0, 1.0);
    const crispJoineryBoxGeo = new THREE.BoxGeometry(1.0, 1.0, 1.0);
    const timberTransforms = [];
    function pushTimber(x, y, z, sx, sy, sz, rx, ry, rz) {
      timberTransforms.push({ x, y, z, sx, sy, sz, rx: rx || 0, ry: ry || 0, rz: rz || 0 });
    }

    // 16柱頭の大斗（だいと）＋十字肘木（ひじき）組物
    pillarPositions.forEach(([px, , pz]) => {
      pushTimber(px, 3.74, pz, 0.38, 0.12, 0.38); // 大斗
      pushTimber(px, 3.87, pz, 0.24, 0.13, 0.86); // 縦肘木
      pushTimber(px, 3.87, pz, 0.82, 0.13, 0.24); // 横肘木
      pushTimber(px, 4.00, pz, 0.22, 0.11, 0.22); // 巻斗
      pushTimber(px + (px < 0 ? 0.32 : -0.32), 4.00, pz, 0.20, 0.11, 0.20);
    });

    // 左右柱列を貫く頭貫（y=3.62）・内法長押（y=2.62）・鴨居（y=2.56）
    [-4.55, 4.55].forEach((px) => {
      pushTimber(px, 3.62, 1.75, 0.18, 0.20, 19.6);
      pushTimber(px, 2.62, 1.75, 0.21, 0.11, 19.6);
    });

    // 頭上を架け渡す反り曲線の太い『虹梁（こうりょう）』8本（3分割アーチ＋中央束柱）
    pillarZList.forEach((pz) => {
      pushTimber(-2.32, 3.92, pz, 4.46, 0.28, 0.22, 0, 0,  0.042);
      pushTimber( 2.32, 3.92, pz, 4.46, 0.28, 0.22, 0, 0, -0.042);
      pushTimber( 0.0,  4.02, pz, 1.40, 0.30, 0.24, 0, 0,  0.0);
      // 虹梁中央から格天井を支える大瓶束（たいへいづか）
      pushTimber( 0.0,  4.16, pz, 0.34, 0.24, 0.22);
    });

    const timberInst = new THREE.InstancedMesh(unitTimberGeo, mats.templePillarInstanced, timberTransforms.length);
    timberTransforms.forEach((t, idx) => {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(t.rx, t.ry, t.rz);
      dummy.scale.set(t.sx, t.sy, t.sz);
      dummy.updateMatrix();
      timberInst.setMatrixAt(idx, dummy.matrix);
    });
    timberInst.castShadow = true;
    timberInst.receiveShadow = true;
    scene.add(timberInst);

    // 格天井（ごうてんじょう y = 4.28m）：上部の虚空を完全閉鎖し、直接光の当たらない深い暗部（L < 0.10）を作る
    const ceilingBoard = new THREE.Mesh(new THREE.PlaneGeometry(10.6, 23.6), mats.ceilingDarkCedar);
    ceilingBoard.rotation.x = Math.PI / 2;
    ceilingBoard.position.set(0, 4.31, 2.3);
    ceilingBoard.castShadow = false; // 外光 sunLight の斜め採光を遮らない
    scene.add(ceilingBoard);

    const cofferRibs = [];
    // 縦格縁（0.95mピッチ × 11本）
    for (let cx = -4.75; cx <= 4.76; cx += 0.95) {
      cofferRibs.push({ x: cx, y: 4.25, z: 2.3, sx: 0.085, sy: 0.10, sz: 23.2 });
    }
    // 横格縁（0.95mピッチ × 25本）
    for (let cz = -8.8; cz <= 13.8; cz += 0.95) {
      cofferRibs.push({ x: 0, y: 4.25, z: cz, sx: 9.7, sy: 0.10, sz: 0.085 });
    }
    const cofferInst = new THREE.InstancedMesh(crispJoineryBoxGeo, mats.cofferedCeilingInstanced, cofferRibs.length);
    cofferRibs.forEach((r, idx) => {
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      cofferInst.setMatrixAt(idx, dummy.matrix);
    });
    cofferInst.castShadow = false;
    scene.add(cofferInst);

    // 組子障子28枚（左右7スパン×引き違い2枚）＋中景〜内陣横5スパンの『雪見障子』開口＋筬欄間＋軒垂木
    const kumikoBars = [];
    function pushKumiko(x, y, z, sx, sy, sz, rx, ry, rz) {
      kumikoBars.push({ x, y, z, sx, sy, sz, rx: rx || 0, ry: ry || 0, rz: rz || 0 });
    }

    [-1, 1].forEach((side) => {
      const baseX = side * 4.75;
      // 敷居（床レール）と鴨居（上レール）
      pushKumiko(baseX, 0.01, 1.75, 0.12, 0.05, 19.2);
      pushKumiko(baseX, 2.57, 1.75, 0.12, 0.07, 19.2);

      // 長押上の透かし縦格子『筬欄間（おさらんま）』（y = 2.68 .. 3.52m）
      pushKumiko(side * 4.58, 3.50, 1.75, 0.08, 0.06, 19.0);
      for (let rz = 11.0; rz >= -7.5; rz -= 0.24) {
        pushKumiko(side * 4.58, 3.08, rz, 0.026, 0.80, 0.026);
      }

      // 軒先の垂木（雪見障子越しに上部に覗き、無地の空の露出を遮る斜め垂木 24本／片側）
      for (let tz = 11.2; tz >= -7.8; tz -= 0.82) {
        pushKumiko(
          side * 5.62,
          2.46,
          tz,
          1.95,
          0.065,
          0.055,
          0,
          0,
          -side * 0.28
        );
      }
      // 軒先の鼻隠（はなかくし）横木
      pushKumiko(side * 6.52, 2.18, 1.75, 0.07, 0.14, 19.6);

      // 7スパン × 引き違い2枚 ＝ 片側14枚（両側28枚）
      for (let b = 0; b < 7; b++) {
        const bayZ0 = 11.2 - b * 2.7;
        // b = 1..5（z = +8.5 〜 -5.0）を雪見障子（下部すり上げ開口 y = 0.48〜1.42m）とする
        const isYukimi = (b >= 1 && b <= 5);

        for (let leaf = 0; leaf < 2; leaf++) {
          const lz = bayZ0 - 0.675 - leaf * 1.35;
          const lx = baseX + (leaf === 0 ? -side * 0.022 : side * 0.022);
          const leafW = 1.36;

          // 檜腰板（高さ 0.48m・InstancedMesh一括描画）
          pushKumiko(lx, 0.24, lz, 0.028, 0.46, leafW - 0.04);

          // 和紙面（雪見障子は上部 y = 1.42〜2.55m のみ和紙で下部は外庭へ抜ける／通常障子は y = 0.48〜2.55m）
          const paperBottom = isYukimi ? 1.42 : 0.48;
          const paperH = 2.55 - paperBottom;
          const paperMesh = new THREE.Mesh(new THREE.PlaneGeometry(leafW - 0.06, paperH), mats.shojiWashi);
          paperMesh.position.set(lx, paperBottom + paperH * 0.5, lz);
          paperMesh.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
          scene.add(paperMesh);

          // 障子外框（左右竪框2本＋上下桟）
          pushKumiko(lx, 1.28, lz - leafW * 0.5 + 0.025, 0.036, 2.54, 0.045);
          pushKumiko(lx, 1.28, lz + leafW * 0.5 - 0.025, 0.036, 2.54, 0.045);
          pushKumiko(lx, 0.48, lz, 0.038, 0.042, leafW);
          pushKumiko(lx, 2.54, lz, 0.038, 0.045, leafW);
          if (isYukimi) {
            // すり上がった雪見障子の下桟
            pushKumiko(lx, 1.42, lz, 0.040, 0.038, leafW);
          }

          // 立体組子桟（縦桟4本 × 横桟6段）
          for (let v = 1; v <= 4; v++) {
            const vz = lz - leafW * 0.5 + (v / 5) * leafW;
            // 雪見開口部にも繊細な雪見組子縦桟を2本だけ残して建具らしさと外景の抜けを両立
            if (isYukimi && (v === 2 || v === 3)) {
              pushKumiko(lx, 1.98, vz, 0.020, 1.12, 0.016);
            } else {
              pushKumiko(lx, 1.51, vz, 0.020, 2.04, 0.016);
            }
          }
          for (let h = 1; h <= 6; h++) {
            const hy = 0.48 + (h / 7) * 2.06;
            if (isYukimi && hy < 1.40) {
              // 雪見窓の下部飾り横桟1本のみ
              if (h === 1) pushKumiko(lx, 0.72, lz, 0.018, 0.014, leafW - 0.06);
            } else {
              pushKumiko(lx, hy, lz, 0.020, 0.015, leafW - 0.06);
            }
          }
        }
      }
    });

    const shojiFrameInst = new THREE.InstancedMesh(crispJoineryBoxGeo, mats.shojiFrameInstanced, kumikoBars.length);
    kumikoBars.forEach((k, idx) => {
      dummy.position.set(k.x, k.y, k.z);
      dummy.rotation.set(k.rx, k.ry, k.rz);
      dummy.scale.set(k.sx, k.sy, k.sz);
      dummy.updateMatrix();
      shojiFrameInst.setMatrixAt(idx, dummy.matrix);
    });
    shojiFrameInst.castShadow = true;
    scene.add(shojiFrameInst);

    // =========================================================================
    // 5. 3層空間レイヤー（前景フレーム・奥の内陣聖域・雪見障子外の境内庭園）
    // =========================================================================

    // --- [5A] 前景フレーム（z = +12.12：入側柱2本・鴨居・紫紋幕＆金揚巻房・入口脇の賽銭箱） ---
    [-3.55, 3.55].forEach((fx) => {
      const fgPillar = new THREE.Mesh(pillarGeo, mats.warmHinokiWood);
      fgPillar.position.set(fx, -0.02, 12.15);
      fgPillar.scale.set(1.12, 1.0, 1.12);
      fgPillar.castShadow = true;
      scene.add(fgPillar);
    });
    const fgKamoi = new THREE.Mesh(G.createBeveledTatamiGeometry(9.2, 0.24, 0.22, 4.0, 0.4), mats.warmHinokiWood);
    fgKamoi.position.set(0, 4.16, 12.15);
    scene.add(fgKamoi);

    // 画面上端左右を彩る紫幕（中央HUDや歩行視野を一切遮らないよう中央は高くたくし上げ、左右に優美なドレープと金揚巻房を配置）
    const curtainSegs = [
      { x: -2.85, w: 1.55, h: 0.96, y: 3.68 },
      { x: -1.55, w: 1.15, h: 0.68, y: 3.84 },
      { x:  0.00, w: 2.05, h: 0.36, y: 4.02 },
      { x:  1.55, w: 1.15, h: 0.68, y: 3.84 },
      { x:  2.85, w: 1.55, h: 0.96, y: 3.68 }
    ];
    curtainSegs.forEach((cs) => {
      const cGeo = new THREE.PlaneGeometry(cs.w, cs.h, 12, 4);
      const cp = cGeo.attributes.position;
      for (let i = 0; i < cp.count; i++) {
        const vx = cp.getX(i), vy = cp.getY(i);
        const pleatZ = Math.sin((vx / cs.w) * Math.PI * 7) * 0.045;
        const sagY = -Math.cos((vx / cs.w) * Math.PI) * 0.06 * (vy < 0 ? 1 : 0.2);
        cp.setXYZ(i, vx, vy + sagY, pleatZ);
      }
      cGeo.computeVertexNormals();
      const cMesh = new THREE.Mesh(cGeo, mats.curtainPurpleSilk);
      cMesh.position.set(cs.x, cs.y, 12.10);
      scene.add(cMesh);

      // 幕の白い染め抜き丸紋
      if (Math.abs(cs.x) > 2.0) {
        const crest = new THREE.Mesh(new THREE.CircleGeometry(0.16, 20), mats.whiteHaneriSilk);
        crest.position.set(cs.x, cs.y - 0.04, 12.155);
        scene.add(crest);
      }
    });
    // 金の揚巻結び房飾り 4箇所
    const agemakiGeo = G.latheFromProfile([[0.001, 0], [0.036, 0.04], [0.028, 0.18], [0.045, 0.23], [0.001, 0.27]], 14);
    [-2.20, -1.05, 1.05, 2.20].forEach((tx) => {
      const ag = new THREE.Mesh(agemakiGeo, mats.gildedBrass);
      ag.position.set(tx, Math.abs(tx) > 1.6 ? 3.22 : 3.52, 12.14);
      scene.add(ag);
    });

    // 手前左廊下脇の木製『賽銭箱』（お堂入口の場所の手がかり・プレイ導線外 x = -3.65, z = 10.65）
    const saisenGrp = new THREE.Group();
    saisenGrp.position.set(-3.65, -0.02, 10.65);
    saisenGrp.rotation.y = 0.28;
    const sBox = new THREE.Mesh(G.createBeveledTatamiGeometry(0.92, 0.56, 0.52, 1.2, 0.8), mats.warmHinokiWood);
    sBox.position.y = 0.26;
    sBox.castShadow = true;
    sBox.receiveShadow = true;
    saisenGrp.add(sBox);
    for (let g = -2; g <= 2; g++) {
      const bar = new THREE.Mesh(G.createBeveledTatamiGeometry(0.80, 0.038, 0.035, 1, 0.2), mats.kamachiWood);
      bar.position.set(0, 0.53, g * 0.085);
      saisenGrp.add(bar);
    }
    const sPlate = new THREE.Mesh(G.createBeveledTatamiGeometry(0.24, 0.02, 0.16, 0.5, 0.5), mats.gildedBrass);
    sPlate.position.set(0, 0.30, 0.285);
    saisenGrp.add(sPlate);
    scene.add(saisenGrp);
    pushStaticAO(-3.65, -0.018, 10.65, 1.15, 0.78);

    // --- [5B] 奥の内陣・後陣聖域（来迎柱2本・六曲金屏風・暗い脇陣対比・幢幡1対・本格須弥壇・供物・本尊・天蓋） ---
    // 奥の聚楽土壁（中央壁＋左右脇陣の奥まった闇ボックス）
    const centerBackWall = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 4.6), mats.plasterWall);
    centerBackWall.position.set(0, 2.15, -8.35);
    centerBackWall.receiveShadow = true;
    scene.add(centerBackWall);

    [-3.85, 3.85].forEach((wx) => {
      // 奥まった暗い脇陣（中央の金屏風・本尊の輝きを引き立てる深い闇）
      const darkAlcoveBack = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 4.5), mats.ceilingDarkCedar);
      darkAlcoveBack.position.set(wx, 2.1, -8.85);
      scene.add(darkAlcoveBack);

      // 脇陣の位牌壇シルエット棚
      const sideAltar = new THREE.Mesh(G.createBeveledTatamiGeometry(1.8, 0.7, 1.15, 1, 1), mats.darkLacquerWood);
      sideAltar.position.set(wx, 0.58, -8.25);
      scene.add(sideAltar);
    });

    // 黒漆の大丸柱『来迎柱（らいごうばしら）』1対（x = ±2.18, z = -5.85）
    const raigoGeo = G.latheFromProfile([
      [0.001, 0.0],
      [0.225, 0.03],
      [0.208, 0.35],
      [0.198, 4.10],
      [0.001, 4.26]
    ], 28);
    [-2.18, 2.18].forEach((rx) => {
      const rp = new THREE.Mesh(raigoGeo, mats.darkLacquerWood);
      rp.position.set(rx, 0.02, -5.85);
      rp.castShadow = true;
      rp.receiveShadow = true;
      scene.add(rp);

      const rCollarB = new THREE.Mesh(new THREE.CylinderGeometry(0.216, 0.224, 0.20, 24), mats.gildedBrass);
      rCollarB.position.set(rx, 0.14, -5.85);
      const rCollarT = new THREE.Mesh(new THREE.CylinderGeometry(0.208, 0.208, 0.18, 24), mats.gildedBrass);
      rCollarT.position.set(rx, 3.68, -5.85);
      scene.add(rCollarB, rCollarT);
      pushStaticAO(rx, 0.034, -5.85, 0.76, 0.76);
    });

    // 本尊背後の『六曲一隻 金屏風』（幅3.84m × 高さ2.92m、6枚折り角度 ±15°）
    const byobuGrp = new THREE.Group();
    byobuGrp.position.set(0, 0.03, -6.78);
    const panelW = 0.64, panelH = 2.88;
    const panelLeafGeo = new THREE.PlaneGeometry(panelW - 0.05, panelH - 0.08);
    const foldAng = 0.25; // ~14.3 deg
    let curX = -3 * panelW * Math.cos(foldAng);
    for (let p = 0; p < 6; p++) {
      const dir = (p % 2 === 0) ? 1 : -1;
      const pNode = new THREE.Group();
      const nextX = curX + panelW * Math.cos(foldAng);
      const midX = (curX + nextX) * 0.5;
      const midZ = (p % 2 === 0 ? 0.5 : 0.5) * panelW * Math.sin(foldAng) * (dir > 0 ? 0.5 : -0.5);

      pNode.position.set(midX, panelH * 0.5, (p % 2 === 0 ? -1 : 1) * 0.04);
      pNode.rotation.y = dir * foldAng;

      const frame = new THREE.Mesh(G.createBeveledTatamiGeometry(panelW, 0.036, panelH, 0.5, 1.5), mats.darkLacquerWood);
      frame.castShadow = true;
      frame.receiveShadow = true;
      const goldFace = new THREE.Mesh(panelLeafGeo, mats.goldByobuLeaf);
      goldFace.position.z = 0.021;
      goldFace.receiveShadow = true;
      pNode.add(frame, goldFace);
      byobuGrp.add(pNode);
      curX = nextX;
    }
    scene.add(byobuGrp);

    // 須弥壇左右前方に吊り下がる金襴の『幢幡（どうばん）』1対（x = ±1.84, z = -4.32）
    [-1.84, 1.84].forEach((dx) => {
      const doban = new THREE.Group();
      doban.position.set(dx, 3.85, -4.32);
      const canopyTop = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.16, 6), mats.gildedBrass);
      const bannerBody = new THREE.Mesh(G.createBeveledTatamiGeometry(0.28, 0.022, 1.38, 0.6, 2.2), mats.uchishikiGoldBrocade);
      bannerBody.position.y = -0.78;
      bannerBody.castShadow = true;
      doban.add(canopyTop, bannerBody);
      [-0.09, 0, 0.09].forEach((tx) => {
        const tail = new THREE.Mesh(G.createBeveledTatamiGeometry(0.055, 0.015, 0.48, 0.2, 0.8), mats.juzuPouchSilk);
        tail.position.set(tx, -1.72, 0);
        doban.add(tail);
      });
      scene.add(doban);
    });

    // --- [5C] 雪見障子越しの外景・境内庭園（濡れ縁・白川砂利・杉苔築山・石灯籠4基・庭松6本＆紅葉6本・青竹24本・瓦屋根築地塀） ---
    const stoneParts = [];
    const trunkParts = [];
    const foliageParts = [];
    const bambooParts = [];

    [-1, 1].forEach((side) => {
      // 濡れ縁（縁側デッキ：幅1.35m、y = -0.06m）
      const veranda = new THREE.Mesh(G.createBeveledTatamiGeometry(1.38, 19.6, 0.065, 1.5, 12.0), mats.warmHinokiWood);
      veranda.position.set(side * 5.48, -0.06, 1.75);
      veranda.receiveShadow = true;
      scene.add(veranda);

      // 白川砂利の境内地面（お堂の基壇より一段低い y = -0.42m で下方カメラ視線にぴったり収まる）
      const gravel = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 24.0).rotateX(-Math.PI / 2), mats.gardenGravelGround);
      gravel.position.set(side * 8.6, -0.42, 1.75);
      gravel.receiveShadow = true;
      scene.add(gravel);

      // 杉苔の築山マウンド 3基／片側
      [7.2, 1.6, -3.8].forEach((mz, mi) => {
        const mossGeo = new THREE.SphereGeometry(1.35 + (mi % 2) * 0.35, 18, 12);
        mossGeo.scale(1.15, 0.24, 1.65);
        const moss = new THREE.Mesh(mossGeo, mats.gardenMossGround);
        moss.position.set(side * (7.3 + (mi % 2) * 0.8), -0.44, mz);
        moss.receiveShadow = true;
        scene.add(moss);
      });

      // 瓦屋根付きの築地塀（ついじべい：x = ±11.4、高さ y = -0.42〜1.95m）
      const wallMesh = new THREE.Mesh(G.createBeveledTatamiGeometry(0.28, 24.2, 2.35, 0.5, 10.0), mats.plasterWall);
      wallMesh.position.set(side * 11.4, 0.75, 1.75);
      scene.add(wallMesh);
      const roofMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 24.4, 3).rotateX(Math.PI / 2), mats.tsuijiRoofTile);
      roofMesh.scale.set(1.35, 0.75, 1.0);
      roofMesh.position.set(side * 11.4, 2.04, 1.75);
      scene.add(roofMesh);

      // 石灯籠（片側2基×両側＝4基：火袋に温かい灯芯が灯る）
      [4.4, -1.7].forEach((lz) => {
        const lx = side * 6.42;
        stoneParts.push({ x: lx, y: -0.34, z: lz, sx: 0.52, sy: 0.16, sz: 0.52 }); // 基礎
        stoneParts.push({ x: lx, y:  0.06, z: lz, sx: 0.18, sy: 0.68, sz: 0.18 }); // 竿柱
        stoneParts.push({ x: lx, y:  0.44, z: lz, sx: 0.40, sy: 0.10, sz: 0.40 }); // 中台
        stoneParts.push({ x: lx, y:  0.80, z: lz, sx: 0.62, sy: 0.18, sz: 0.62 }); // 笠屋根
        stoneParts.push({ x: lx, y:  0.95, z: lz, sx: 0.16, sy: 0.16, sz: 0.16 }); // 宝珠

        // 火袋の温かい灯火コア
        const fireCore = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.22, 0.20), mats.incenseEmberTip);
        fireCore.position.set(lx, 0.60, lz);
        scene.add(fireCore);
      });

      // 飛石 6枚／片側
      for (let st = 0; st < 6; st++) {
        stoneParts.push({
          x: side * (6.25 + (st % 2) * 0.32),
          y: -0.40,
          z: 6.5 - st * 2.1,
          sx: 0.46,
          sy: 0.06,
          sz: 0.38
        });
      }

      // 庭松3本（計6本）＆紅葉3本（計6本）の幹枝と葉層クラスター
      const treeSpecs = [
        { x: side * 7.8, z:  6.8, type: 'PINE',  h: 2.5 },
        { x: side * 7.2, z:  3.0, type: 'MAPLE', h: 2.2 },
        { x: side * 8.4, z:  0.4, type: 'PINE',  h: 2.8 },
        { x: side * 7.3, z: -2.9, type: 'MAPLE', h: 2.3 },
        { x: side * 8.2, z: -5.4, type: 'PINE',  h: 2.6 },
        { x: side * 9.3, z:  4.6, type: 'MAPLE', h: 2.4 }
      ];
      treeSpecs.forEach((tr, ti) => {
        const lean = side * (ti % 2 === 0 ? -0.14 : 0.12);
        trunkParts.push({ x: tr.x, y: -0.42 + tr.h * 0.45, z: tr.z, sx: 0.20, sy: tr.h, sz: 0.20, rz: lean });
        trunkParts.push({ x: tr.x - side * 0.38, y: -0.42 + tr.h * 0.72, z: tr.z + 0.18, sx: 0.11, sy: 0.95, sz: 0.11, rz: side * 0.65 });

        if (tr.type === 'PINE') {
          // 仕立て松の水平雲形葉パッド3段（深緑）
          [
            [0, tr.h * 0.96, 0, 1.15, 0.28, '#1f3f24'],
            [-side * 0.62, tr.h * 0.76, 0.22, 0.92, 0.24, '#294f2c'],
            [ side * 0.48, tr.h * 0.68, -0.25, 0.85, 0.24, '#1b361f']
          ].forEach(([ox, oy, oz, rHoriz, rVert, hex]) => {
            foliageParts.push({ x: tr.x + ox, y: -0.42 + oy, z: tr.z + oz, sx: rHoriz, sy: rVert, sz: rHoriz, color: hex });
          });
        } else {
          // 秋の紅葉（深紅・朱紅葉・琥珀色のグラデーション葉層）
          [
            [0, tr.h * 0.95, 0, 0.98, 0.42, '#961e16'],
            [-side * 0.55, tr.h * 0.78, -0.20, 0.82, 0.36, '#bf3c1b'],
            [ side * 0.42, tr.h * 0.72,  0.28, 0.76, 0.34, '#cf761d']
          ].forEach(([ox, oy, oz, rHoriz, rVert, hex]) => {
            foliageParts.push({ x: tr.x + ox, y: -0.42 + oy, z: tr.z + oz, sx: rHoriz, sy: rVert, sz: rHoriz, color: hex });
          });
        }
      });

      // 青竹 12本／片側（計24本）
      for (let bm = 0; bm < 12; bm++) {
        bambooParts.push({
          x: side * (9.6 + (bm % 3) * 0.38),
          y: 1.15,
          z: 8.2 - bm * 1.32,
          rz: ((bm % 3) - 1) * 0.04
        });
      }
    });

    const stoneInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.55, 1.0, 6), mats.gardenStoneInstanced, stoneParts.length);
    stoneParts.forEach((s, i) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, 0.4, 0);
      dummy.scale.set(s.sx, s.sy, s.sz);
      dummy.updateMatrix();
      stoneInst.setMatrixAt(i, dummy.matrix);
    });
    scene.add(stoneInst);

    const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.55, 1.0, 10), mats.gardenTrunkInstanced, trunkParts.length);
    trunkParts.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, i * 0.7, t.rz || 0);
      dummy.scale.set(t.sx, t.sy, t.sz);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
    });
    scene.add(trunkInst);

    const foliageSphere = new THREE.SphereGeometry(1.0, 14, 10);
    const foliageInst = new THREE.InstancedMesh(foliageSphere, mats.gardenFoliageInstanced, foliageParts.length);
    const fCol = new THREE.Color();
    foliageParts.forEach((f, i) => {
      dummy.position.set(f.x, f.y, f.z);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.set(f.sx, f.sy, f.sz);
      dummy.updateMatrix();
      foliageInst.setMatrixAt(i, dummy.matrix);
      fCol.set(f.color);
      foliageInst.setColorAt(i, fCol);
    });
    if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
    scene.add(foliageInst);

    const bambooInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.042, 0.048, 3.4, 8), mats.gardenBambooInstanced, bambooParts.length);
    bambooParts.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, 0, b.rz);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bambooInst.setMatrixAt(i, dummy.matrix);
    });
    scene.add(bambooInst);

    // =========================================================================
    // 6. 座布団配置（出発座布団は一回り大きく四隅白房＆二重金パイピング付き）
    // =========================================================================
    const zabutonGeo = G.createPlumpZabutonGeometry(0.76, 0.72, 0.085);

    // 主人公の出発座布団 1枚（0.88×0.84×0.096m の特別祝儀金襴座布団＋白撚り房4個）
    world.departureZabuton = G.buildSpecialZabuton(mats, mats.zabutonHeroGold, 0.88, 0.84, 0.096);
    world.departureZabuton.position.set(0, 0.058, 10.25);
    scene.add(world.departureZabuton);
    pushStaticAO(0, 0.028, 10.25, 1.10, 1.06);
    world.counts.stage1Zabuton++;

    // 第3段階の礼用座布団 1枚（0.82×0.78×0.092m 深紫金襴＋白撚り房4個）
    world.bowZabuton = G.buildSpecialZabuton(mats, mats.zabutonCeremonialPurple, 0.82, 0.78, 0.092);
    world.bowZabuton.position.set(0, 0.072, -1.20);
    scene.add(world.bowZabuton);
    pushStaticAO(0, 0.046, -1.20, 1.04, 1.00);
    world.counts.stage3BowZabuton++;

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
      all24ZabutonSpecs.push({ x: c.x, z: c.z, stage: 1, occupied: true });
      world.counts.stage1Zabuton++;
    });
    stage1EmptyZabutons.forEach((c) => {
      all24ZabutonSpecs.push({ x: c.x, z: c.z, stage: 1, occupied: false });
      world.counts.stage1Zabuton++;
    });
    stage2SeatedCoords.forEach((c) => {
      all24ZabutonSpecs.push({ x: c.x, z: c.z, stage: 2, occupied: true });
      world.counts.stage2Zabuton++;
    });
    stage2EmptyZabutons.forEach((c) => {
      all24ZabutonSpecs.push({ x: c.x, z: c.z, stage: 2, occupied: false });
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
      const rotY = ((idx * 17) % 7 - 3) * 0.025;
      // 着座中の座布団は重みでわずかに沈み横に広がる自然な変形差をつける
      const sy = spec.occupied ? 0.90 : 1.04;
      const sxz = spec.occupied ? 1.03 : 0.98;
      dummy.position.set(spec.x, baseY, spec.z);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(sxz, sy, sxz);
      dummy.updateMatrix();
      zabInstMeshes[b].setMatrixAt(localIdx, dummy.matrix);
      pushStaticAO(spec.x, 0.028, spec.z, 0.94, 0.90);
      world.zabutonInstances.push({
        mesh: zabInstMeshes[b],
        index: localIdx,
        baseX: spec.x,
        baseY,
        baseZ: spec.z,
        baseRotY: rotY
      });
    });

    // =========================================================================
    // 7. 参列者28人の個別生成テーブル（脱クローン：濃色8種×髪型6種×髪色4種×羽織×帯3種×体格差）＋2段接地影
    // =========================================================================
    const kimonoList = [
      mats.attendeeKimonoIndigo,  // 0: 濃藍
      mats.attendeeKimonoSuou,    // 1: 深蘇芳
      mats.attendeeKimonoOitake,  // 2: 老竹深緑
      mats.attendeeKimonoKempo,   // 3: 憲法黒茶
      mats.attendeeKimonoPurple,  // 4: 古代紫
      mats.attendeeKimonoTekkon,  // 5: 鉄紺
      mats.attendeeKimonoKogecha, // 6: 焦香茶
      mats.attendeeKimonoRikyu    // 7: 利休鼠
    ];
    const accentList = [
      mats.accentMustardBrocade, // 0: 芥子金襴
      mats.accentMadderRed,      // 1: 茜朱
      mats.accentAsagiTeal,      // 2: 浅葱
      mats.accentSilverGrey,     // 3: 銀鼠
      mats.accentMatchaBrocade,  // 4: 抹茶金襴
      mats.accentBlackMontsuki   // 5: 黒紋付
    ];
    const hairList = [
      mats.characterHairDark,       // 0: 濡羽黒
      mats.characterHairChestnut,   // 1: 栗黒茶
      mats.characterHairSaltPepper, // 2: 胡麻塩灰
      mats.characterHairSilver      // 3: 銀白髪
    ];

    // 27人の参列者一人ひとりが完全に異なる後ろ姿・年齢・装いになる決定論的テーブル
    // [kimonoIdx, hairStyle(0..5), hairColorIdx(0..3), hasHaori, haoriAccentIdx, obiStyle(0..2), obiAccentIdx, hScale, sScale, glasses]
    const ATTENDEE_PROFILES = [
      [0, 0, 0, false, 5, 0, 0, 0.99, 0.97, false], // 0: 濃藍ちりめん・高お団子＋芥子かんざし・お太鼓
      [1, 1, 1, true,  5, 0, 3, 0.96, 0.95, false], // 1: 深蘇芳＋黒羽織・低シニヨン平櫛
      [3, 3, 2, true,  3, 2, 3, 1.05, 1.06, true ], // 2: 憲法黒茶＋銀鼠羽織・七三胡麻塩・丸眼鏡
      [4, 2, 1, false, 0, 1, 1, 0.94, 0.94, false], // 3: 古代紫・おかっぱボブ・茜朱文庫帯
      [2, 5, 0, false, 1, 1, 0, 0.84, 0.91, false], // 4: 家族連れの子ども（老竹・ツインお団子赤鹿の子・芥子リボン）
      [5, 4, 3, true,  5, 2, 2, 1.01, 1.04, false], // 5: 鉄紺＋黒紋付・銀髪年配男性

      [6, 0, 1, false, 2, 0, 2, 0.98, 0.96, false], // 6: 焦香茶・高お団子浅葱帯
      [0, 3, 0, true,  5, 2, 3, 1.06, 1.08, false], // 7: 濃藍＋黒紋付・大柄七三男性
      [7, 1, 3, true,  4, 0, 0, 0.95, 0.96, false], // 8: 利休鼠＋抹茶羽織・銀髪シニヨン上品な年配女性
      [2, 2, 0, false, 1, 0, 1, 0.97, 0.95, true ], // 9: 老竹深緑・ボブ＋丸眼鏡・茜朱お太鼓
      [3, 4, 2, true,  5, 2, 3, 1.03, 1.05, false], // 10: 憲法黒茶・胡麻塩年配男性
      [1, 0, 1, false, 0, 1, 0, 0.93, 0.93, false], // 11: 深蘇芳・栗茶高お団子・芥子文庫帯
      [5, 3, 0, false, 2, 2, 2, 1.04, 1.03, false], // 12: 鉄紺紬・七三短髪・浅葱角帯
      [4, 1, 2, true,  5, 0, 4, 0.98, 0.98, false], // 13: 古代紫＋黒羽織・胡麻塩シニヨン
      [6, 5, 1, false, 1, 1, 1, 0.86, 0.92, false], // 14: 子ども2人目（焦香茶・栗茶ツインお団子）
      [7, 0, 0, false, 4, 0, 4, 1.00, 0.97, false], // 15: 利休鼠・黒髪高お団子・抹茶金襴帯
      [0, 4, 3, true,  3, 2, 3, 1.02, 1.05, false], // 16: 濃藍＋銀鼠羽織・銀髪年配
      [1, 2, 1, true,  5, 0, 0, 0.96, 0.95, true ], // 17: 深蘇芳＋黒羽織・栗茶ボブ＋丸眼鏡
      [2, 3, 0, true,  5, 2, 2, 1.07, 1.09, false], // 18: 老竹＋黒紋付・長身男性
      [4, 0, 1, false, 1, 0, 0, 0.97, 0.96, false], // 19: 古代紫・高お団子・芥子金襴お太鼓

      [5, 3, 0, true,  5, 2, 3, 1.04, 1.03, false], // 20: 立ち姿1（鉄紺＋黒紋付礼装男性）
      [1, 1, 1, false, 0, 0, 0, 0.98, 0.96, false], // 21: 立ち姿2（深蘇芳・シニヨン平櫛・芥子金襴お太鼓女性）
      [7, 2, 2, true,  5, 0, 2, 1.00, 0.99, false], // 22: 立ち姿3（利休鼠＋黒羽織・ボブ）

      [3, 3, 2, true,  5, 2, 3, 1.04, 1.06, false], // 23: 最前列親族1（憲法黒茶＋黒紋付）
      [0, 1, 3, true,  5, 0, 3, 0.95, 0.96, true ], // 24: 最前列親族2（濃藍＋黒羽織・銀髪シニヨン＋丸眼鏡）
      [5, 4, 3, true,  5, 2, 2, 1.02, 1.04, false], // 25: 最前列親族3（鉄紺＋黒紋付・銀髪家長）
      [4, 0, 0, true,  5, 0, 0, 0.97, 0.95, false]  // 26: 最前列親族4（古代紫＋黒羽織・黒髪高お団子）
    ];

    function spawnAttendee(cfg) {
      const p = ATTENDEE_PROFILES[cfg.idx % ATTENDEE_PROFILES.length];
      const baseTilt = (((cfg.idx * 13) % 7) - 3) * 0.015;
      const npc = G.buildNPCCharacter(mats, {
        standing: cfg.standing,
        monk: cfg.monk,
        garmentMat: kimonoList[p[0]],
        hairStyle: p[1],
        hairMat: hairList[p[2]],
        hasHaori: p[3],
        haoriMat: accentList[p[4]],
        obiStyle: p[5],
        obiMat: accentList[p[6]],
        accentMat: accentList[p[6]],
        heightScale: cfg.monk ? 1.03 : p[7],
        shoulderScale: cfg.monk ? 1.04 : p[8],
        hasGlasses: p[9],
        baseHeadTiltZ: cfg.monk ? 0 : baseTilt
      });

      const baseY = cfg.baseY !== undefined ? cfg.baseY : (cfg.standing ? 0.028 : 0.096);
      npc.root.position.set(cfg.x, baseY, cfg.z);
      npc.root.rotation.y = cfg.rotY;
      scene.add(npc.root);

      // 2段目の乗算Contact AO：座布団着座者は「座布団上面（y≈0.103）」に膝・腰の接地影を落とし浮遊感を根絶する
      const aoSize = cfg.zabutonRef ? 0.64 : 0.74;
      const aoY = cfg.aoY !== undefined ? cfg.aoY : (cfg.zabutonRef ? 0.103 : 0.030);
      const ao = new THREE.Mesh(new THREE.PlaneGeometry(aoSize, aoSize).rotateX(-Math.PI / 2), mats.contactAOSingle);
      ao.position.set(cfg.x, aoY, cfg.z);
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
        baseHeadTiltZ: cfg.monk ? 0 : baseTilt,
        breathPhase: (cfg.idx * 1.37) % (Math.PI * 2),
        breathSpeed: 1.55 + (cfg.idx % 6) * 0.17,
        x: cfg.x,
        z: cfg.z,
        radius: cfg.standing ? 0.34 : 0.40,
        bounceState: 'CALM_SEIZA',
        reactionState: 'WATCHING',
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

    // 第1段階：6人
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

    // 第2段階：正座14人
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

    // 第2段階：立ち姿3人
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

    // 第3段階：最前列親族4人＋お坊さん1人（緋毛氈上面 y≈0.046 に密着）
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
        baseY: 0.046,
        aoY: 0.048,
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
      baseY: 0.046,
      aoY: 0.048,
      rotY: -Math.PI * 0.25
    });
    world.counts.stage3Monk++;

    // =========================================================================
    // 8. 第1段階・第2段階の小物群（菊練り切り和菓子・持ち手＆風呂敷付き手荷物カゴ・数珠袋・脇机）
    // =========================================================================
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

      const steamRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.05, 0.013, 10, 22).rotateX(Math.PI / 2),
        mats.smokeCloudWhite
      );
      steamRing.position.y = 0.14;
      steamRing.visible = false;

      grp.add(saucer, cup, steamRing);
      scene.add(grp);
      pushStaticAO(x, y + 0.002, z, 0.22, 0.22);

      const tc = {
        group: grp,
        cupMesh: cup,
        steamRing,
        x, y, z,
        stage: stageTag,
        tipState: 'UPRIGHT',
        wobbleTimer: 0
      };
      world.teacups.push(tc);
      return tc;
    }

    // 第1段階：湯呑み 4個
    [
      [-1.38, 0.026, 9.25],
      [ 1.38, 0.026, 9.25],
      [-1.38, 0.026, 8.10],
      [ 1.38, 0.026, 7.02]
    ].forEach(([x, y, z]) => {
      spawnTeacup(x, y, z, 1);
      world.counts.stage1Teacups++;
    });

    // 第1段階：丸い茶菓子皿 2枚（5弁の花びら溝入り紅白『菊練り切り』つき）
    const plateGeo = G.createSweetPlateGeometry();
    const nerikiriGeo = G.createNerikiriWagashiGeometry(5, 0.038);
    [
      [-1.40, 0.026, 7.26],
      [ 1.40, 0.026, 8.32]
    ].forEach(([x, y, z]) => {
      const pGrp = new THREE.Group();
      pGrp.position.set(x, y, z);
      const plate = new THREE.Mesh(plateGeo, mats.warmCreamCeramic);
      plate.castShadow = true;
      const w1 = new THREE.Mesh(nerikiriGeo, mats.warmCreamCeramic);
      w1.position.set(-0.034, 0.014, 0);
      w1.castShadow = true;
      const w2 = new THREE.Mesh(nerikiriGeo, mats.smokeCloudPink);
      w2.position.set(0.036, 0.014, 0.01);
      w2.castShadow = true;
      const stamen = new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 8), mats.gildedBrass);
      stamen.position.set(0.036, 0.058, 0.01);
      pGrp.add(plate, w1, w2, stamen);
      scene.add(pGrp);
      pushStaticAO(x, 0.028, z, 0.30, 0.30);
      world.sweetPlates.push(pGrp);
      world.counts.stage1SweetPlates++;
    });

    // 第2段階：丸い手荷物カゴ 4個（編み巻き口縁＋竹持ち手アーチ＋結び耳つき風呂敷包み）
    const basketGeo = G.createBambooBasketGeometry();
    const basketClothMats = [
      mats.accentMustardBrocade,
      mats.accentAsagiTeal,
      mats.accentMadderRed,
      mats.accentMatchaBrocade
    ];
    [
      [-1.36, 0.026, 5.75],
      [ 1.32, 0.026, 4.55],
      [-1.28, 0.026, 3.35],
      [ 1.28, 0.026, 2.15]
    ].forEach(([x, y, z], idx) => {
      const bGrp = G.buildDetailedLuggageBasket(mats, basketGeo, basketClothMats[idx]);
      bGrp.position.set(x, y, z);
      bGrp.rotation.y = idx * 0.85;
      scene.add(bGrp);
      pushStaticAO(x, 0.028, z, 0.45, 0.45);
      world.baskets.push({ group: bGrp, x, z, wobbleTimer: 0 });
      world.counts.stage2Baskets++;
    });

    // 第2段階：数珠袋 3個（金留め紐つき）
    const pouchGeo = G.createJuzuPouchGeometry();
    [
      [-0.42, 0.045, 5.82],
      [ 0.38, 0.045, 4.62],
      [-0.38, 0.045, 3.42]
    ].forEach(([x, y, z], idx) => {
      const pGrp = new THREE.Group();
      pGrp.position.set(x, y, z);
      pGrp.rotation.y = (idx - 1) * 0.45;
      const pouch = new THREE.Mesh(pouchGeo, mats.juzuPouchSilk);
      pouch.castShadow = true;
      const clasp = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.005, 8, 14).rotateX(Math.PI / 2), mats.gildedBrass);
      clasp.position.set(0, 0.022, 0.02);
      pGrp.add(pouch, clasp);
      scene.add(pGrp);
      pushStaticAO(x, 0.028, z, 0.26, 0.20);
      world.juzuPouches.push(pGrp);
      world.counts.stage2JuzuPouches++;
    });

    // 第2段階：低い脇机 2台 ＋ 机上の湯呑み 2個
    [
      [-2.48, 0.026, 4.72],
      [ 2.48, 0.026, 2.32]
    ].forEach(([x, y, z]) => {
      const desk = G.buildCraftedTable(mats, { width: 0.52, depth: 0.68, height: 0.30, goldTrim: false });
      desk.position.set(x, y, z);
      scene.add(desk);
      pushStaticAO(x, 0.028, z, 0.64, 0.80);
      world.sideDesks.push(desk);
      world.counts.stage2SideDesks++;

      spawnTeacup(x, y + 0.304, z, 2);
      world.counts.stage2DeskTeacups++;
    });

    // =========================================================================
    // 9. 第3段階：深紅の緋毛氈・焼香台＆五具足・本格須弥壇＆高杯供物・本尊仏像＆天蓋・明暗階層化提灯4基
    // =========================================================================
    // 深紅の緋毛氈 1枚（UV正規化済み）
    const mosenGeo = G.createBeveledTatamiGeometry(5.2, 4.0, 0.026, 2.0, 1.6);
    const mosenMesh = new THREE.Mesh(mosenGeo, mats.redMosenCarpet);
    mosenMesh.position.set(0, 0.033, -2.05);
    mosenMesh.receiveShadow = true;
    scene.add(mosenMesh);
    world.counts.stage3Mosen++;

    // 焼香台 1台
    const shokodai = G.buildCraftedTable(mats, { width: 2.36, depth: 0.80, height: 0.74, goldTrim: true });
    shokodai.position.set(0, 0.044, -2.36);
    scene.add(shokodai);
    pushStaticAO(0, 0.046, -2.36, 2.52, 0.96);
    world.counts.stage3Shokodai++;

    const tableTopY = 0.044 + 0.742;

    // 大香炉 1個（宣徳黒緑青銅本体＋獅子三足＋雲形耳ハンドル＋金縁透かし口輪＋天板乗算AO）
    const censerGroup = new THREE.Group();
    censerGroup.position.set(0, tableTopY, -2.30);
    const censerBody = new THREE.Mesh(G.createLargeCenserGeometry(), mats.bronzeCenserMetal);
    censerBody.castShadow = true;
    censerBody.receiveShadow = true;
    censerGroup.add(censerBody);

    const rimGold = new THREE.Mesh(new THREE.TorusGeometry(0.178, 0.012, 10, 32).rotateX(Math.PI / 2), mats.gildedBrass);
    rimGold.position.y = 0.278;
    censerGroup.add(rimGold);

    // 獅子足風の曲線三足
    for (let f = 0; f < 3; f++) {
      const a = (f / 3) * Math.PI * 2 + Math.PI / 6;
      const legCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 0.105, 0.075, Math.sin(a) * 0.105),
        new THREE.Vector3(Math.cos(a) * 0.135, 0.042, Math.sin(a) * 0.135),
        new THREE.Vector3(Math.cos(a) * 0.122, 0.008, Math.sin(a) * 0.122)
      ]);
      const legMesh = new THREE.Mesh(new THREE.TubeGeometry(legCurve, 12, 0.022, 10, false), mats.gildedBrass);
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), mats.gildedBrass);
      paw.scale.set(1.1, 0.65, 1.1);
      paw.position.set(Math.cos(a) * 0.125, 0.012, Math.sin(a) * 0.125);
      censerGroup.add(legMesh, paw);
    }
    // 雲形耳ハンドル
    [-1, 1].forEach((s) => {
      const earCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.185, 0.235, 0),
        new THREE.Vector3(s * 0.248, 0.255, 0),
        new THREE.Vector3(s * 0.255, 0.185, 0),
        new THREE.Vector3(s * 0.195, 0.155, 0),
        new THREE.Vector3(s * 0.225, 0.125, 0)
      ]);
      const ear = new THREE.Mesh(new THREE.TubeGeometry(earCurve, 18, 0.014, 8, false), mats.gildedBrass);
      censerGroup.add(ear);
    });

    const ashDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.148, 0.022, 28), mats.incenseAshBed);
    ashDisk.position.y = 0.240;
    censerGroup.add(ashDisk);

    const plantedStickGroup = new THREE.Group();
    plantedStickGroup.position.set(0, 0.242, 0);
    plantedStickGroup.visible = false;
    const pStick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 16), mats.incenseStickGreen);
    pStick.position.y = 0.11;
    const pEmber = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 14), mats.incenseEmberTip);
    pEmber.position.y = 0.235;
    plantedStickGroup.add(pStick, pEmber);
    censerGroup.add(plantedStickGroup);

    scene.add(censerGroup);
    pushStaticAO(0, tableTopY + 0.002, -2.30, 0.46, 0.46);
    world.censerInfo = {
      group: censerGroup,
      plantedStickGroup,
      offeringState: 'IDLE',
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
    pushStaticAO(-0.44, tableTopY + 0.002, -2.20, 0.25, 0.25);
    world.counts.stage3MakkoBowl++;

    // おりん 1組（黒漆八角台・6房花弁りん布団・磨き佐波理おりん鉢・りん棒・音波リング）
    const orinGroup = new THREE.Group();
    orinGroup.position.set(0.48, tableTopY, -2.20);
    const rinStand = new THREE.Mesh(
      G.latheFromProfile([[0.001, 0], [0.088, 0.006], [0.062, 0.045], [0.094, 0.066], [0.001, 0.070]], 8),
      mats.darkLacquerWood
    );
    const rinCushion = new THREE.Mesh(G.createSixPetalRinCushionGeometry(), mats.juzuPouchSilk);
    rinCushion.position.y = 0.084;
    const rinBowl = new THREE.Mesh(G.createOrinBowlGeometry(), mats.orinBrassPolished);
    rinBowl.position.y = 0.098;
    rinBowl.castShadow = true;

    const strikerPivot = new THREE.Group();
    strikerPivot.position.set(0.14, 0.14, 0.04);
    const strikerStick = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.19, 16), mats.darkLacquerWood);
    strikerStick.rotation.z = Math.PI * 0.36;
    const strikerTip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.055, 14), mats.juzuPouchSilk);
    strikerTip.position.set(-0.055, 0.026, 0);
    strikerTip.rotation.z = Math.PI * 0.36;
    strikerPivot.add(strikerStick, strikerTip);

    const soundWaveMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.018, 12, 42).rotateX(Math.PI / 2),
      mats.orinSoundWaveGold
    );
    soundWaveMesh.position.y = 0.16;
    soundWaveMesh.visible = false;

    orinGroup.add(rinStand, rinCushion, rinBowl, strikerPivot, soundWaveMesh);
    scene.add(orinGroup);
    pushStaticAO(0.48, tableTopY + 0.002, -2.20, 0.25, 0.25);
    world.orinInfo = {
      group: orinGroup,
      strikerPivot,
      soundWaveMesh,
      resonanceState: 'SILENT',
      waveRadius: 0
    };
    world.counts.stage3Orin++;

    // 金の燭台 2本（涙滴型『内芯＋外炎』二重ろうそく炎）
    const candleGeo = G.createCandlestickGeometry();
    const flameGeo = G.createTeardropFlameGeometry();
    [-0.76, 0.76].forEach((cx) => {
      const cGrp = new THREE.Group();
      cGrp.position.set(cx, tableTopY, -2.42);
      const stand = new THREE.Mesh(candleGeo, mats.gildedBrass);
      stand.castShadow = true;
      const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.022, 0.145, 18), mats.warmCreamCeramic);
      wax.position.y = 0.422;
      const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.02, 6), mats.darkLacquerWood);
      wick.position.y = 0.498;

      const flameGroup = new THREE.Group();
      flameGroup.position.y = 0.502;
      const innerCore = new THREE.Mesh(flameGeo, mats.candleFlameCore);
      innerCore.scale.set(0.58, 0.68, 0.58);
      innerCore.position.y = 0.004;
      const outerFlame = new THREE.Mesh(flameGeo, mats.candleFlame);
      flameGroup.add(innerCore, outerFlame);

      cGrp.add(stand, wax, wick, flameGroup);
      scene.add(cGrp);
      pushStaticAO(cx, tableTopY + 0.002, -2.42, 0.24, 0.24);
      world.candleFlames.push(flameGroup);
      world.counts.stage3Candlesticks++;
    });

    // 花立 2基（12弁立体菊花 3色［白菊・黄菊・薄紅菊］計36輪 ＋ 葉脈反り榊葉16枚 InstancedMesh）
    const vaseGeo = G.createFlowerVaseGeometry();
    const chrysGeo = G.createChrysanthemumFlowerGeometry();
    const blossomInst = new THREE.InstancedMesh(chrysGeo, mats.blossomFlowerInstanced, 36);
    const sakakiGeo = G.createSakakiLeafGeometry();
    const sakakiInst = new THREE.InstancedMesh(sakakiGeo, mats.sakakiLeafInstanced, 16);

    const chrysColors = [
      new THREE.Color('#fff9ee'), // 白菊
      new THREE.Color('#ffd03b'), // 黄菊
      new THREE.Color('#f47c9c')  // 薄紅菊
    ];
    let blIdx = 0, skIdx = 0;

    [-1.04, 1.04].forEach((vx) => {
      const vGrp = new THREE.Group();
      vGrp.position.set(vx, tableTopY, -2.38);
      const vase = new THREE.Mesh(vaseGeo, mats.celadonCeramic);
      vase.castShadow = true;
      vGrp.add(vase);

      for (let s = 0; s < 6; s++) {
        const ang = (s / 6) * Math.PI * 2;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.009, 0.23, 8), mats.leafGreen);
        stem.position.set(Math.cos(ang) * 0.028, 0.31, Math.sin(ang) * 0.028);
        stem.rotation.z = Math.cos(ang) * 0.26;
        stem.rotation.x = Math.sin(ang) * 0.26;
        vGrp.add(stem);
      }
      scene.add(vGrp);
      pushStaticAO(vx, tableTopY + 0.002, -2.38, 0.24, 0.24);
      world.counts.stage3FlowerVases++;

      // 各花立に榊の反り葉8枚（計16枚）を放射配置
      for (let l = 0; l < 8; l++) {
        const la = (l / 8) * Math.PI * 2 + 0.2;
        dummy.position.set(vx + Math.cos(la) * 0.065, tableTopY + 0.31, -2.38 + Math.sin(la) * 0.065);
        dummy.rotation.set(0.55, -la + Math.PI * 0.5, 0);
        dummy.scale.setScalar(1.05);
        dummy.updateMatrix();
        sakakiInst.setMatrixAt(skIdx++, dummy.matrix);
      }

      // 各花立に18輪ずつ（計36輪）の立体菊花をドーム状に盛り付ける
      for (let b = 0; b < 18; b++) {
        const ring = b === 0 ? 0 : (b < 7 ? 1 : 2);
        const a = ring === 0 ? 0 : (ring === 1 ? ((b - 1) / 6) * Math.PI * 2 : ((b - 7) / 11) * Math.PI * 2 + 0.25);
        const ringR = ring === 0 ? 0.0 : (ring === 1 ? 0.058 : 0.118);
        const hy = ring === 0 ? 0.49 : (ring === 1 ? 0.445 : 0.385 + (b % 2) * 0.022);
        const tiltOut = ring === 0 ? 0.12 : (ring === 1 ? 0.36 : 0.68);

        dummy.position.set(vx + Math.cos(a) * ringR, tableTopY + hy, -2.38 + Math.sin(a) * ringR);
        dummy.rotation.set(Math.sin(a) * tiltOut + 0.18, -a, -Math.cos(a) * tiltOut);
        dummy.scale.setScalar(0.92 + (b % 3) * 0.12);
        dummy.updateMatrix();
        blossomInst.setMatrixAt(blIdx, dummy.matrix);
        blossomInst.setColorAt(blIdx, chrysColors[b % 3]);
        blIdx++;
      }
    });
    if (blossomInst.instanceColor) blossomInst.instanceColor.needsUpdate = true;
    blossomInst.castShadow = true;
    scene.add(blossomInst, sakakiInst);

    // 本格多段『須弥壇』＋須弥壇上の供物セット＋彫刻『金色の仏像』＋八角『天蓋』
    const shumidanBaseY = 0.032;
    const shumidanTopY = shumidanBaseY + 0.70;
    const shumidan = G.buildShumidanAltar(mats);
    shumidan.position.set(0, shumidanBaseY, -5.35);
    scene.add(shumidan);
    pushStaticAO(0, 0.035, -5.35, 3.65, 2.08);

    const offerings = G.buildShumidanOfferings(mats);
    offerings.position.set(0, shumidanTopY, -5.35);
    scene.add(offerings);
    // 須弥壇天板上の仏具・供物乗算Contact AO
    pushStaticAO(-0.96, shumidanTopY + 0.003, -4.68, 0.36, 0.36); // 左高杯
    pushStaticAO( 0.96, shumidanTopY + 0.003, -4.68, 0.36, 0.36); // 右高杯
    pushStaticAO(-0.32, shumidanTopY + 0.003, -4.62, 0.20, 0.20); // 仏飯器
    pushStaticAO( 0.32, shumidanTopY + 0.003, -4.62, 0.20, 0.20); // 茶湯器
    pushStaticAO(-1.30, shumidanTopY + 0.003, -5.05, 0.26, 0.26); // 左常花
    pushStaticAO( 1.30, shumidanTopY + 0.003, -5.05, 0.26, 0.26); // 右常花

    const buddhaInfo = G.buildSmilingBuddhaStatue(mats);
    buddhaInfo.group.position.set(0, shumidanTopY, -5.30);
    scene.add(buddhaInfo.group);
    pushStaticAO(0, shumidanTopY + 0.003, -5.30, 1.68, 1.68); // 蓮華座直下AO
    world.buddhaInfo = buddhaInfo;
    world.counts.stage3Buddha++;

    const tengai = G.buildTengaiCanopy(mats);
    tengai.position.set(0, 3.55, -5.30);
    scene.add(tengai);

    // 天井の丸提灯 4基（内陣側2基は大ぶり＆強発光、中景2基は控えめ発光で明暗階層を形成）
    const chochinGeo = G.createChochinGeometry();
    const chochinSpecs = [
      { x: -2.05, y: 3.16, z:  3.8, scale: 0.94, isFront: false, intensity: 0.42, dist: 4.8, col: 0xff9630 },
      { x:  2.05, y: 3.16, z:  3.8, scale: 0.94, isFront: false, intensity: 0.42, dist: 4.8, col: 0xff9630 },
      { x: -1.92, y: 2.96, z: -1.9, scale: 1.14, isFront: true,  intensity: 0.92, dist: 6.5, col: 0xffaa3c },
      { x:  1.92, y: 2.96, z: -1.9, scale: 1.14, isFront: true,  intensity: 0.92, dist: 6.5, col: 0xffaa3c }
    ];
    chochinSpecs.forEach((sp) => {
      const lGrp = new THREE.Group();
      lGrp.position.set(sp.x, sp.y, sp.z);
      lGrp.scale.setScalar(sp.scale);

      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.15, 10), mats.darkLacquerWood);
      cord.position.y = 0.98;
      const body = new THREE.Mesh(chochinGeo, sp.isFront ? mats.chochinWashiFront : mats.chochinWashiMid);
      const capB = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.125, 0.045, 22), mats.darkLacquerWood);
      const capT = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.155, 0.045, 22), mats.darkLacquerWood);
      capT.position.y = 0.525;

      const goldRimB = new THREE.Mesh(new THREE.TorusGeometry(0.138, 0.009, 8, 24).rotateX(Math.PI / 2), mats.gildedBrass);
      goldRimB.position.y = 0.018;
      const goldRimT = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.009, 8, 24).rotateX(Math.PI / 2), mats.gildedBrass);
      goldRimT.position.y = 0.512;

      lGrp.add(cord, body, capB, capT, goldRimB, goldRimT);

      if (sp.isFront) {
        // 内陣主提灯には格式高い朱房飾りを吊るす
        const tassel = new THREE.Mesh(
          G.latheFromProfile([[0.001, -0.22], [0.022, -0.18], [0.028, -0.05], [0.016, -0.01], [0.001, 0]], 14),
          mats.juzuPouchSilk
        );
        lGrp.add(tassel);
      }
      scene.add(lGrp);

      const pLight = new THREE.PointLight(sp.col, sp.intensity, sp.dist, 2.0);
      pLight.position.set(sp.x, sp.y + 0.18 * sp.scale, sp.z);
      scene.add(pLight);

      world.chochins.push(lGrp);
      world.chochinLights.push({ light: pLight, baseIntensity: sp.intensity });
      world.counts.stage3Chochin++;
    });

    // 静物群・卓上仏具の乗算接地接触影（InstancedMesh 一括描画）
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

    // =========================================================================
    // 10. 主人公（出発座布団上面 y = 0.108 に接地）と頭上に連なる煙だまプール（最大12玉）
    // =========================================================================
    world.protagonistRig = G.buildProtagonistRig(mats);
    world.protagonistRig.root.position.set(0, 0.108, 10.25);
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
