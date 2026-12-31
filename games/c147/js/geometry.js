/**
 * 『でこぼこみちの いしなおし』(Dekoboko Michi 3D)
 * Smooth Beveled / Lathe / Tube 3D Geometry & InstancedMesh Environment Builders
 * Prohibits raw BoxGeometry/low-poly spheres on hero entities; ensures monotonic-Y Lathe profiles and Contact AO.
 */
(function (root) {
  'use strict';

  var stoneGeoCache = {};

  /**
   * 角丸＋滑らかな面取り（Bevel）付きの舗石ジオメトリ生成
   * 中心は (0, 0, 0)、上面が +h/2、底面が -h/2 になるよう配置し、UVを実寸比率で正規化
   */
  function getBeveledStoneGeometry(w, d, h) {
    var key = w.toFixed(3) + '_' + d.toFixed(3) + '_' + h.toFixed(3);
    if (stoneGeoCache[key]) return stoneGeoCache[key];

    var bevel = Math.min(0.022, Math.min(w, d, h) * 0.14);
    var innerW = Math.max(0.05, w - bevel * 2);
    var innerD = Math.max(0.05, d - bevel * 2);
    var r = Math.min(0.048, Math.min(innerW, innerD) * 0.20);

    var hw = innerW * 0.5;
    var hd = innerD * 0.5;

    var shape = new THREE.Shape();
    shape.moveTo(-hw + r, -hd);
    shape.lineTo(hw - r, -hd);
    shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
    shape.lineTo(hw, hd - r);
    shape.quadraticCurveTo(hw, hd, hw - r, hd);
    shape.lineTo(-hw + r, hd);
    shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
    shape.lineTo(-hw, -hd + r);
    shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

    var extrudeDepth = Math.max(0.02, h - bevel * 2);
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: extrudeDepth,
      bevelEnabled: true,
      bevelSegments: 5,
      steps: 1,
      bevelSize: bevel,
      bevelThickness: bevel,
      curveSegments: 10
    });

    // ExtrudeはXY平面→+Z押し出しなので、X軸-90度回転してXZ水平・Y厚みに変換し中心化する
    geo.rotateX(-Math.PI * 0.5);
    geo.computeBoundingBox();
    var bb = geo.boundingBox;
    var cx = (bb.min.x + bb.max.x) * 0.5;
    var cy = (bb.min.y + bb.max.y) * 0.5;
    var cz = (bb.min.z + bb.max.z) * 0.5;
    geo.translate(-cx, -cy, -cz);

    // テクスチャが引き伸ばされないよう、3軸法線に応じた自然なボックス投影UVを再計算
    geo.computeVertexNormals();
    var pos = geo.attributes.position;
    var nrm = geo.attributes.normal;
    var uv = geo.attributes.uv;
    for (var i = 0; i < pos.count; i++) {
      var px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      var nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i)), nz = Math.abs(nrm.getZ(i));
      if (ny >= nx && ny >= nz) {
        uv.setXY(i, (px / w) + 0.5, (pz / d) + 0.5);
      } else if (nx >= nz) {
        uv.setXY(i, (pz / d) + 0.5, (py / h) + 0.5);
      } else {
        uv.setXY(i, (px / w) + 0.5, (py / h) + 0.5);
      }
    }
    uv.needsUpdate = true;

    stoneGeoCache[key] = geo;
    return geo;
  }

  /**
   * 接触影（Contact AO）メッシュ生成
   */
  function createContactAOMesh(matContactAO, width, depth, yPos) {
    var geo = new THREE.PlaneGeometry(width, depth);
    geo.rotateX(-Math.PI * 0.5);
    var mesh = new THREE.Mesh(geo, matContactAO);
    mesh.position.y = (typeof yPos === 'number') ? yPos : 0.002;
    mesh.renderOrder = 1;
    return mesh;
  }

  /**
   * グラデーション空ドーム生成（白飛ばしのない豊かな青空〜水平線ミストグラデーション）
   */
  function createSkyGradientDome() {
    var geo = new THREE.SphereGeometry(54, 32, 22);
    var pos = geo.attributes.position;
    var colors = new Float32Array(pos.count * 3);

    var zenith = new THREE.Color(0x1b58a4);
    var midSky = new THREE.Color(0x63aee6);
    var horizon = new THREE.Color(0xd2e6cf);
    var tmp = new THREE.Color();

    for (var i = 0; i < pos.count; i++) {
      var y = pos.getY(i);
      var t = Math.max(0, Math.min(1, y / 54));
      if (t < 0.32) {
        tmp.copy(horizon).lerp(midSky, t / 0.32);
      } else {
        tmp.copy(midSky).lerp(zenith, (t - 0.32) / 0.68);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    var mat = new THREE.MeshBasicMaterial({
      name: 'matSkyGradientDome',
      vertexColors: true,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false
    });
    return new THREE.Mesh(geo, mat);
  }

  /**
   * 37個の対象穴を避けて、全14.4m(＋前後アプローチ)の路面を隙間なく敷き詰める背景石畳 InstancedMesh
   * ならびに左右の縁石・木柵・草束・街路樹・花・ガーランド旗・古い石置きパレットの環境一式を構築
   */
  function buildStreetEnvironment(scene, gameState, mats) {
    var envGroup = new THREE.Group();
    scene.add(envGroup);

    var dummy = new THREE.Object3D();

    // 1. 広大な芝生大地 (1024x1024 プロシージャルテクスチャ) - 道路部分の外側と遠景を支える
    var leftTurfGeo = new THREE.PlaneGeometry(26, 46, 12, 24);
    leftTurfGeo.rotateX(-Math.PI * 0.5);
    var leftTurf = new THREE.Mesh(leftTurfGeo, mats.matGrassGroundMesh);
    leftTurf.position.set(-14.2, -0.02, -6.5);
    leftTurf.receiveShadow = true;
    envGroup.add(leftTurf);

    var rightTurf = new THREE.Mesh(leftTurfGeo, mats.matGrassGroundMesh);
    rightTurf.position.set(14.2, -0.02, -6.5);
    rightTurf.receiveShadow = true;
    envGroup.add(rightTurf);

    var backTurfGeo = new THREE.PlaneGeometry(56, 22);
    backTurfGeo.rotateX(-Math.PI * 0.5);
    var farTurf = new THREE.Mesh(backTurfGeo, mats.matGrassGroundMesh);
    farTurf.position.set(0, -0.025, -26.5);
    farTurf.receiveShadow = true;
    envGroup.add(farTurf);

    var nearTurf = new THREE.Mesh(backTurfGeo, mats.matGrassGroundMesh);
    nearTurf.position.set(0, -0.025, 13.5);
    nearTurf.receiveShadow = true;
    envGroup.add(nearTurf);

    // 2. 道路の掘り込み砂床 (y = -0.055m に敷かれ、石を抜くと穴の底にリアルな砂床が見える)
    var sandBedGeo = new THREE.PlaneGeometry(2.52, 20.4, 4, 24);
    sandBedGeo.rotateX(-Math.PI * 0.5);
    var sandBed = new THREE.Mesh(sandBedGeo, mats.matSandRoadbedMesh);
    sandBed.position.set(0, -0.055, -6.6);
    sandBed.receiveShadow = true;
    envGroup.add(sandBed);

    // 3. 37個の穴を避けて敷き詰める周囲の面取り石畳 (InstancedMesh)
    var cobbleTransforms = [];
    var cellW = 0.22, cellD = 0.20, cobbleH = 0.064;
    var zStart = 2.6, zEnd = -15.6;

    function overlapsAnySocket(cx, cz, hw, hd) {
      for (var i = 0; i < gameState.sockets.length; i++) {
        var sk = gameState.sockets[i];
        var margin = 0.018;
        if (Math.abs(cx - sk.x) < (hw + sk.spec.w * 0.5 + margin) &&
            Math.abs(cz - sk.z) < (hd + sk.spec.d * 0.5 + margin)) {
          return true;
        }
      }
      return false;
    }

    var rowIdx = 0;
    for (var cz = zStart; cz >= zEnd; cz -= cellD) {
      var stagger = (rowIdx % 2 === 0) ? 0 : cellW * 0.45;
      rowIdx++;
      for (var cx = -1.08 + stagger; cx <= 1.08; cx += cellW) {
        if (Math.abs(cx) + cellW * 0.46 > 1.17) continue;
        if (!overlapsAnySocket(cx, cz, cellW * 0.45, cellD * 0.45)) {
          cobbleTransforms.push({
            x: cx + ((rowIdx * 17) % 5 - 2) * 0.003,
            z: cz,
            sx: 0.92 + ((rowIdx * 13 + Math.round(cx * 20)) % 5) * 0.016,
            sz: 0.92 + ((rowIdx * 7) % 5) * 0.015,
            rotY: (((rowIdx * 31 + Math.round((cx + 2) * 10)) % 9) - 4) * 0.012
          });
        }
      }
    }

    var fillerGeo = getBeveledStoneGeometry(0.205, 0.186, cobbleH);
    var fillerInst = new THREE.InstancedMesh(fillerGeo, mats.matFillerCobbleInst, cobbleTransforms.length);
    fillerInst.castShadow = true;
    fillerInst.receiveShadow = true;
    for (var c = 0; c < cobbleTransforms.length; c++) {
      var ct = cobbleTransforms[c];
      // 上面が y = 0.000m になるように配置（直した舗石の上面 y = 0.000m とピタッと面一になる！）
      dummy.position.set(ct.x, -cobbleH * 0.5, ct.z);
      dummy.rotation.set(0, ct.rotY, 0);
      dummy.scale.set(ct.sx, 1.0, ct.sz);
      dummy.updateMatrix();
      fillerInst.setMatrixAt(c, dummy.matrix);
    }
    fillerInst.instanceMatrix.needsUpdate = true;
    envGroup.add(fillerInst);

    // 4. 道路左右の面取り縁石 (InstancedMesh)
    var curbGeo = getBeveledStoneGeometry(0.18, 0.44, 0.13);
    var curbCountPerSide = 42;
    var curbInst = new THREE.InstancedMesh(curbGeo, mats.matCurbBrickInst, curbCountPerSide * 2);
    curbInst.castShadow = true;
    curbInst.receiveShadow = true;
    var idxCurb = 0;
    for (var ci = 0; ci < curbCountPerSide; ci++) {
      var curbZ = 2.6 - ci * 0.45;
      for (var side = -1; side <= 1; side += 2) {
        dummy.position.set(side * 1.28, 0.025, curbZ);
        dummy.rotation.set(0, ((ci + (side > 0 ? 3 : 0)) % 3 - 1) * 0.01, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        curbInst.setMatrixAt(idxCurb++, dummy.matrix);
      }
    }
    curbInst.instanceMatrix.needsUpdate = true;
    envGroup.add(curbInst);

    // 5. 古い石を積み上げる道端の木製受け台（10箇所）と接触影
    var clusterBaseZ = [-0.7, -1.1, -4.2, -4.6, -6.4, -6.8, -9.8, -10.3, -12.0, -12.5];
    var palletGeo = getBeveledStoneGeometry(0.76, 0.72, 0.045);
    var palletInst = new THREE.InstancedMesh(palletGeo, mats.matWoodFenceInst, clusterBaseZ.length);
    palletInst.castShadow = true;
    palletInst.receiveShadow = true;
    for (var pi = 0; pi < clusterBaseZ.length; pi++) {
      var pSide = (pi % 2 === 0) ? -1 : 1;
      var px = pSide * 1.84;
      var pz = clusterBaseZ[pi];
      dummy.position.set(px, 0.018, pz);
      dummy.rotation.set(0, (pi % 3 - 1) * 0.08, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      palletInst.setMatrixAt(pi, dummy.matrix);

      var pAO = createContactAOMesh(mats.matContactAOMesh, 0.96, 0.92, -0.012);
      pAO.position.x = px;
      pAO.position.z = pz;
      envGroup.add(pAO);
    }
    palletInst.instanceMatrix.needsUpdate = true;
    envGroup.add(palletInst);

    // 6. 木柵と街路樹（単調増加Yプロファイルの LatheGeometry 幹 ＋ 高分割葉クラウン InstancedMesh）
    var postPositions = [];
    for (var fi = 0; fi < 18; fi++) {
      var fz = 2.2 - fi * 1.05;
      postPositions.push({ x: -2.55, z: fz, side: -1 });
      postPositions.push({ x:  2.55, z: fz, side:  1 });
    }
    var fencePostGeo = getBeveledStoneGeometry(0.11, 0.11, 0.56);
    var fenceRailGeo = getBeveledStoneGeometry(0.06, 1.06, 0.07);
    var postInst = new THREE.InstancedMesh(fencePostGeo, mats.matWoodFenceInst, postPositions.length);
    var railInst = new THREE.InstancedMesh(fenceRailGeo, mats.matWoodFenceInst, (18 - 1) * 2);
    postInst.castShadow = true; postInst.receiveShadow = true;
    railInst.castShadow = true; railInst.receiveShadow = true;

    for (var fp = 0; fp < postPositions.length; fp++) {
      dummy.position.set(postPositions[fp].x, 0.25, postPositions[fp].z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(fp, dummy.matrix);

      var fAO = createContactAOMesh(mats.matContactAOMesh, 0.28, 0.28, -0.014);
      fAO.position.x = postPositions[fp].x;
      fAO.position.z = postPositions[fp].z;
      envGroup.add(fAO);
    }
    var rIdx = 0;
    for (var ri = 0; ri < 17; ri++) {
      var rz = 2.2 - (ri + 0.5) * 1.05;
      for (var rs = -1; rs <= 1; rs += 2) {
        dummy.position.set(rs * 2.55, 0.36, rz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        railInst.setMatrixAt(rIdx++, dummy.matrix);
      }
    }
    postInst.instanceMatrix.needsUpdate = true;
    railInst.instanceMatrix.needsUpdate = true;
    envGroup.add(postInst);
    envGroup.add(railInst);

    // 街路樹（LatheGeometry 幹: Y単調増加）
    var trunkPts = [
      new THREE.Vector2(0.22, 0.00),
      new THREE.Vector2(0.16, 0.22),
      new THREE.Vector2(0.13, 0.65),
      new THREE.Vector2(0.11, 1.15),
      new THREE.Vector2(0.08, 1.45)
    ];
    var trunkGeo = new THREE.LatheGeometry(trunkPts, 18);
    var crownGeo = new THREE.SphereGeometry(0.68, 22, 18);

    var treeSpots = [];
    for (var ti = 0; ti < 10; ti++) {
      var tz = 1.4 - ti * 1.85;
      treeSpots.push({ x: -3.45 - (ti % 2) * 0.55, z: tz, s: 0.92 + (ti % 3) * 0.14 });
      treeSpots.push({ x:  3.45 + ((ti + 1) % 2) * 0.55, z: tz - 0.55, s: 0.95 + ((ti + 1) % 3) * 0.13 });
    }
    var trunkInst = new THREE.InstancedMesh(trunkGeo, mats.matWoodFenceInst, treeSpots.length);
    var crownInst = new THREE.InstancedMesh(crownGeo, mats.matFoliageCrownInst, treeSpots.length * 3);
    trunkInst.castShadow = true; trunkInst.receiveShadow = true;
    crownInst.castShadow = true; crownInst.receiveShadow = true;

    var cIdx = 0;
    for (var t = 0; t < treeSpots.length; t++) {
      var ts = treeSpots[t];
      dummy.position.set(ts.x, -0.02, ts.z);
      dummy.rotation.set(0, t * 0.7, 0);
      dummy.scale.set(ts.s, ts.s, ts.s);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(t, dummy.matrix);

      var tAO = createContactAOMesh(mats.matContactAOMesh, 1.45 * ts.s, 1.45 * ts.s, -0.015);
      tAO.position.x = ts.x;
      tAO.position.z = ts.z;
      envGroup.add(tAO);

      // 3つの丸い葉塊を重ねて豊かな樹冠にする
      var offsets = [[0, 1.62, 0, 1.0], [-0.32, 1.38, 0.22, 0.78], [0.30, 1.42, -0.20, 0.75]];
      for (var o = 0; o < offsets.length; o++) {
        dummy.position.set(ts.x + offsets[o][0] * ts.s, offsets[o][1] * ts.s, ts.z + offsets[o][2] * ts.s);
        dummy.rotation.set(0, o * 1.1, 0);
        var cs = ts.s * offsets[o][3];
        dummy.scale.set(cs, cs * 0.92, cs);
        dummy.updateMatrix();
        crownInst.setMatrixAt(cIdx++, dummy.matrix);
      }
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    crownInst.instanceMatrix.needsUpdate = true;
    envGroup.add(trunkInst);
    envGroup.add(crownInst);

    // 遠景のなだらかな丘 (フォグと馴染んで奥行きを作る)
    var hillGeo = new THREE.SphereGeometry(6.5, 24, 16);
    var hillSpots = [
      [-9.5, -24.0, 1.4, 0.42], [2.0, -27.5, 1.8, 0.48], [11.5, -23.5, 1.5, 0.44],
      [-15.0, -16.0, 1.2, 0.36], [15.5, -17.0, 1.25, 0.38]
    ];
    var hillInst = new THREE.InstancedMesh(hillGeo, mats.matFoliageCrownInst, hillSpots.length);
    for (var hi = 0; hi < hillSpots.length; hi++) {
      dummy.position.set(hillSpots[hi][0], -1.2, hillSpots[hi][1]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(hillSpots[hi][2], hillSpots[hi][3], hillSpots[hi][2]);
      dummy.updateMatrix();
      hillInst.setMatrixAt(hi, dummy.matrix);
    }
    hillInst.instanceMatrix.needsUpdate = true;
    envGroup.add(hillInst);

    // 7. 道端の立体草束・小石・野花 (InstancedMesh で密度向上)
    var tuftGeo = new THREE.ConeGeometry(0.065, 0.19, 7);
    tuftGeo.translate(0, 0.08, 0);
    var tuftCount = 220;
    var tuftInst = new THREE.InstancedMesh(tuftGeo, mats.matGrassTuftInst, tuftCount);
    for (var gi = 0; gi < tuftCount; gi++) {
      var gSide = (gi % 2 === 0) ? -1 : 1;
      var gx = gSide * (1.44 + ((gi * 29) % 100) / 100 * 2.4);
      var gz = 2.5 - ((gi * 43) % 180) / 180 * 18.2;
      dummy.position.set(gx, -0.02, gz);
      dummy.rotation.set(((gi % 5) - 2) * 0.08, gi * 0.9, ((gi % 7) - 3) * 0.08);
      var gs = 0.75 + (gi % 4) * 0.22;
      dummy.scale.set(gs, gs, gs);
      dummy.updateMatrix();
      tuftInst.setMatrixAt(gi, dummy.matrix);
    }
    tuftInst.instanceMatrix.needsUpdate = true;
    envGroup.add(tuftInst);

    var pebbleGeo = new THREE.SphereGeometry(0.045, 14, 10);
    var roadPebbleCount = 80;
    var pebbleInst = new THREE.InstancedMesh(pebbleGeo, mats.matRoadsidePebbleInst, roadPebbleCount);
    for (var rpi = 0; rpi < roadPebbleCount; rpi++) {
      var rpSide = (rpi % 2 === 0) ? -1 : 1;
      var rpx = rpSide * (1.40 + ((rpi * 37) % 100) / 100 * 0.9);
      var rpz = 2.4 - ((rpi * 61) % 170) / 170 * 17.5;
      dummy.position.set(rpx, -0.005, rpz);
      dummy.rotation.set(0, rpi * 0.6, 0);
      dummy.scale.set(1.0 + (rpi % 3) * 0.25, 0.58, 0.85 + (rpi % 2) * 0.25);
      dummy.updateMatrix();
      pebbleInst.setMatrixAt(rpi, dummy.matrix);
    }
    pebbleInst.instanceMatrix.needsUpdate = true;
    envGroup.add(pebbleInst);

    var flowerGeo = new THREE.SphereGeometry(0.06, 14, 12);
    var wildFlowerCount = 64;
    var flowerInst = new THREE.InstancedMesh(flowerGeo, mats.matFlowerPetalInst, wildFlowerCount);
    for (var wfi = 0; wfi < wildFlowerCount; wfi++) {
      var wfSide = (wfi % 2 === 0) ? -1 : 1;
      var wfx = wfSide * (1.50 + ((wfi * 19) % 100) / 100 * 1.5);
      var wfz = 2.1 - ((wfi * 47) % 160) / 160 * 16.8;
      dummy.position.set(wfx, 0.06, wfz);
      dummy.rotation.set(0, wfi * 0.5, 0);
      dummy.scale.set(1.15, 0.55, 1.15);
      dummy.updateMatrix();
      flowerInst.setMatrixAt(wfi, dummy.matrix);
    }
    flowerInst.instanceMatrix.needsUpdate = true;
    envGroup.add(flowerInst);

    // 8. 各区画の街灯（8基: 連鎖で点灯）と布ガーランド旗（InstancedMesh: 連鎖で揺れる）
    var lanterns = [];
    var lanternBasePts = [
      new THREE.Vector2(0.16, 0.00),
      new THREE.Vector2(0.14, 0.08),
      new THREE.Vector2(0.09, 0.24),
      new THREE.Vector2(0.055, 0.55),
      new THREE.Vector2(0.045, 1.35)
    ];
    var lanternPoleGeo = new THREE.LatheGeometry(lanternBasePts, 18);
    var lanternCapGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.01, 0.12), // 逆向き注意: Y単調増加にするため下から上へ記述
      new THREE.Vector2(0.15, 0.00)
    ].reverse(), 16);
    // ↑ reverse() により y=0.00 -> y=0.12 の単調増加！安全のため明示配列で再構築:
    lanternCapGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.16, 0.00),
      new THREE.Vector2(0.09, 0.07),
      new THREE.Vector2(0.02, 0.13)
    ], 18);
    var lanternGlassGeo = new THREE.SphereGeometry(0.11, 22, 16);

    for (var s = 0; s < gameState.sections.length; s++) {
      var sec = gameState.sections[s];
      var lSide = (s % 2 === 0) ? 1 : -1;
      var lx = lSide * 1.48;
      var lz = sec.centerZ - 0.55;

      var lGroup = new THREE.Group();
      lGroup.position.set(lx, 0.0, lz);

      var pole = new THREE.Mesh(lanternPoleGeo, mats.matBronzeMetalMesh);
      pole.castShadow = true;
      pole.receiveShadow = true;
      lGroup.add(pole);

      var armCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 1.32, 0),
        new THREE.Vector3(-lSide * 0.14, 1.48, 0),
        new THREE.Vector3(-lSide * 0.28, 1.42, 0)
      ]);
      var armGeo = new THREE.TubeGeometry(armCurve, 14, 0.024, 10, false);
      var arm = new THREE.Mesh(armGeo, mats.matBronzeMetalMesh);
      arm.castShadow = true;
      lGroup.add(arm);

      var globe = new THREE.Mesh(lanternGlassGeo, mats.matLanternGlassUnlitMesh);
      globe.position.set(-lSide * 0.28, 1.29, 0);
      lGroup.add(globe);

      var cap = new THREE.Mesh(lanternCapGeo, mats.matBronzeMetalMesh);
      cap.position.set(-lSide * 0.28, 1.37, 0);
      cap.castShadow = true;
      lGroup.add(cap);

      var lAO = createContactAOMesh(mats.matContactAOMesh, 0.44, 0.44, 0.003);
      lGroup.add(lAO);

      var pointLight = new THREE.PointLight(0xffb44c, 0.0, 4.2, 2);
      pointLight.position.set(-lSide * 0.28, 1.26, 0);
      lGroup.add(pointLight);

      envGroup.add(lGroup);
      lanterns.push({
        sectionIndex: s,
        group: lGroup,
        globe: globe,
        pointLight: pointLight,
        litProgress: 0
      });
    }

    // 道端の布ガーランド三角旗 (InstancedMesh)
    var flagShape = new THREE.Shape();
    flagShape.moveTo(-0.08, 0);
    flagShape.lineTo(0.08, 0);
    flagShape.lineTo(0, -0.19);
    flagShape.closePath();
    var flagGeo = new THREE.ExtrudeGeometry(flagShape, {
      depth: 0.008,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.003,
      bevelThickness: 0.003
    });
    var flagRecords = [];
    for (var gsIdx = 0; gsIdx < 8; gsIdx++) {
      var baseZ = -gsIdx * 1.8;
      for (var sideF = -1; sideF <= 1; sideF += 2) {
        for (var fk = 0; fk < 4; fk++) {
          flagRecords.push({
            sectionIndex: gsIdx,
            x: sideF * 2.53,
            y: 0.46 - Math.sin((fk + 0.5) / 4 * Math.PI) * 0.07,
            z: baseZ + 0.68 - fk * 0.42,
            side: sideF,
            phase: fk * 0.9 + gsIdx
          });
        }
      }
    }
    var flagInst = new THREE.InstancedMesh(flagGeo, mats.matClothBuntingInst, flagRecords.length);
    flagInst.castShadow = true;
    envGroup.add(flagInst);

    return {
      envGroup: envGroup,
      lanterns: lanterns,
      flagInst: flagInst,
      flagRecords: flagRecords
    };
  }

  /**
   * 連鎖要素C: 平らになった道を前進していく「お花を積んだ小さな木製荷車」3Dアセンブリ
   */
  function createFlowerCartGroup(mats) {
    var cart = new THREE.Group();

    // 面取り木製ボディ
    var bedGeo = getBeveledStoneGeometry(0.66, 0.84, 0.16);
    var bed = new THREE.Mesh(bedGeo, mats.matWoodTimberMesh);
    bed.position.set(0, 0.24, 0);
    bed.castShadow = true;
    bed.receiveShadow = true;
    cart.add(bed);

    // 荷台の囲い枠
    var sideRailGeo = getBeveledStoneGeometry(0.055, 0.82, 0.12);
    var leftRail = new THREE.Mesh(sideRailGeo, mats.matWoodTimberMesh);
    leftRail.position.set(-0.29, 0.36, 0);
    leftRail.castShadow = true;
    cart.add(leftRail);

    var rightRail = new THREE.Mesh(sideRailGeo, mats.matWoodTimberMesh);
    rightRail.position.set(0.29, 0.36, 0);
    rightRail.castShadow = true;
    cart.add(rightRail);

    // 布の小さなアーチ幌
    var canopyGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.56, 20, 1, true, 0, Math.PI);
    canopyGeo.rotateZ(Math.PI * 0.5);
    canopyGeo.rotateY(Math.PI * 0.5);
    var canopy = new THREE.Mesh(canopyGeo, mats.matClothCanopyMesh);
    canopy.position.set(0, 0.48, 0.08);
    canopy.castShadow = true;
    cart.add(canopy);

    // 金属製の押し手ハンドル (TubeGeometry)
    var handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.22, 0.28, 0.42),
      new THREE.Vector3(-0.22, 0.46, 0.58),
      new THREE.Vector3( 0.22, 0.46, 0.58),
      new THREE.Vector3( 0.22, 0.28, 0.42)
    ]);
    var handleGeo = new THREE.TubeGeometry(handleCurve, 22, 0.020, 10, false);
    var handle = new THREE.Mesh(handleGeo, mats.matBronzeMetalMesh);
    handle.castShadow = true;
    cart.add(handle);

    // 荷台の中の花束クラスター
    var bouquetGeo = new THREE.SphereGeometry(0.11, 16, 14);
    var flowerOffsets = [
      [-0.14, 0.38, -0.18], [0.14, 0.39, -0.16], [0.0, 0.41, -0.26],
      [-0.10, 0.38,  0.04], [0.11, 0.40,  0.06]
    ];
    for (var f = 0; f < flowerOffsets.length; f++) {
      var fl = new THREE.Mesh(bouquetGeo, mats.matFlowerPetalMesh);
      fl.position.set(flowerOffsets[f][0], flowerOffsets[f][1], flowerOffsets[f][2]);
      fl.scale.set(1.1, 0.78, 1.1);
      fl.castShadow = true;
      cart.add(fl);
    }

    // 4つの回転車輪 (LatheGeometry ハブ ＋ トーラス金属リム)
    var wheels = [];
    var hubPts = [
      new THREE.Vector2(0.03, 0.00),
      new THREE.Vector2(0.13, 0.01),
      new THREE.Vector2(0.13, 0.05),
      new THREE.Vector2(0.03, 0.06)
    ];
    var wheelWoodGeo = new THREE.LatheGeometry(hubPts, 20);
    wheelWoodGeo.rotateZ(Math.PI * 0.5);
    wheelWoodGeo.translate(0.03, 0, 0);

    var rimGeo = new THREE.TorusGeometry(0.135, 0.020, 12, 24);
    rimGeo.rotateY(Math.PI * 0.5);

    var wheelCoords = [
      [-0.36, 0.155, -0.26], [0.36, 0.155, -0.26],
      [-0.36, 0.155,  0.26], [0.36, 0.155,  0.26]
    ];
    for (var w = 0; w < wheelCoords.length; w++) {
      var wg = new THREE.Group();
      wg.position.set(wheelCoords[w][0], wheelCoords[w][1], wheelCoords[w][2]);
      var wWood = new THREE.Mesh(wheelWoodGeo, mats.matWoodTimberMesh);
      wWood.castShadow = true;
      var wRim = new THREE.Mesh(rimGeo, mats.matBronzeMetalMesh);
      wRim.castShadow = true;
      wg.add(wWood);
      wg.add(wRim);
      cart.add(wg);
      wheels.push(wg);
    }

    // 荷車の接地接触影 (Contact AO)
    var cartAO = createContactAOMesh(mats.matContactAOMesh, 0.94, 1.16, 0.004);
    cart.add(cartAO);

    return { group: cart, wheels: wheels };
  }

  /**
   * 第3段階のコミカルで丸っこいおもちゃ風の虫メッシュ生成（グロテスクさゼロ・多足や触角なし）
   * species: 'ROLYPOLY' (直径8cm ダンゴムシ) | 'LADYBUG' (直径7cm テントウムシ)
   */
  function createComicalBugMesh(species, mats) {
    var radius = (species === 'ROLYPOLY') ? 0.040 : 0.035; // 直径 8cm / 7cm
    var group = new THREE.Group();

    var bodyGeo = new THREE.SphereGeometry(radius, 26, 20);
    // 底面をやさしく平らにしておもちゃの起き上がりこぼしのような可愛いフォルムにする
    var pos = bodyGeo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var y = pos.getY(i);
      if (y < 0) {
        pos.setY(i, y * 0.35);
      } else {
        pos.setY(i, y * 0.92);
      }
      if (species === 'ROLYPOLY') {
        pos.setZ(i, pos.getZ(i) * 1.18);
      }
    }
    bodyGeo.computeVertexNormals();

    var shellMat = (species === 'LADYBUG') ? mats.matLadybugShellMesh : mats.matRolyPolyShellMesh;
    var body = new THREE.Mesh(bodyGeo, shellMat);
    body.position.y = radius * 0.32;
    body.castShadow = true;
    group.add(body);

    // びっくりした可愛い丸い目玉（白目＋黒目のみ）
    var eyeWGeo = new THREE.SphereGeometry(radius * 0.26, 16, 14);
    var eyePGeo = new THREE.SphereGeometry(radius * 0.14, 14, 12);
    for (var side = -1; side <= 1; side += 2) {
      var ew = new THREE.Mesh(eyeWGeo, mats.matBugEyeWhiteMesh);
      ew.position.set(side * radius * 0.36, radius * 0.56, radius * 0.78);
      group.add(ew);

      var ep = new THREE.Mesh(eyePGeo, mats.matBugEyePupilMesh);
      ep.position.set(side * radius * 0.36, radius * 0.58, radius * 0.94);
      group.add(ep);
    }

    var bugAO = createContactAOMesh(mats.matContactAOMesh, radius * 2.5, radius * 2.6, 0.002);
    group.add(bugAO);

    return group;
  }

  root.DekobokoGeometry = {
    getBeveledStoneGeometry: getBeveledStoneGeometry,
    createContactAOMesh: createContactAOMesh,
    createSkyGradientDome: createSkyGradientDome,
    buildStreetEnvironment: buildStreetEnvironment,
    createFlowerCartGroup: createFlowerCartGroup,
    createComicalBugMesh: createComicalBugMesh
  };
})(typeof window !== 'undefined' ? window : globalThis);
