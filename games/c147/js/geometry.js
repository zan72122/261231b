/**
 * 『でこぼこみちの いしなおし』(Dekoboko Michi 3D)
 * Precision Sculpted 3D Geometry, Socket Cavities, Artisan Hero Flower Cart,
 * Multi-Species Trees, Dry-Stone Walls, Town Cottages & Flower Market Arch/Fountain Plaza Builders.
 * Strict Three.js r128 compatibility: monotonic-Y Lathe profiles, zero raw primitive placeholders.
 */
(function (root) {
  'use strict';

  var stoneGeoCache = {};
  var oldStoneGeoCache = {};

  /**
   * 複数の BufferGeometry を 1 つの BufferGeometry に安全に統合するヘルパー
   * position, normal, uv, およびオプションで color (頂点カラー) を保持する。
   */
  function mergeGeometries(geos, useVertexColors) {
    var posArr = [];
    var nrmArr = [];
    var uvArr = [];
    var colArr = [];

    for (var gIdx = 0; gIdx < geos.length; gIdx++) {
      var g = geos[gIdx];
      if (!g) continue;
      var nonIdx = g.index ? g.toNonIndexed() : g;
      if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();

      var pos = nonIdx.attributes.position;
      var nrm = nonIdx.attributes.normal;
      var uv = nonIdx.attributes.uv;
      var col = nonIdx.attributes.color;

      for (var i = 0; i < pos.count; i++) {
        posArr.push(pos.getX(i), pos.getY(i), pos.getZ(i));
        nrmArr.push(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
        if (uv) {
          uvArr.push(uv.getX(i), uv.getY(i));
        } else {
          uvArr.push(0.5, 0.5);
        }
        if (useVertexColors) {
          if (col) {
            colArr.push(col.getX(i), col.getY(i), col.getZ(i));
          } else {
            colArr.push(1.0, 1.0, 1.0);
          }
        }
      }
      if (g.index && nonIdx !== g) nonIdx.dispose();
    }

    var merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    merged.setAttribute('normal', new THREE.Float32BufferAttribute(nrmArr, 3));
    merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    if (useVertexColors) {
      merged.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
    }
    return merged;
  }

  function paintGeometryColor(geo, hexColor, bottomHex) {
    var cTop = new THREE.Color(hexColor);
    var cBot = (typeof bottomHex === 'number') ? new THREE.Color(bottomHex) : cTop;
    geo.computeBoundingBox();
    var minY = geo.boundingBox.min.y;
    var spanY = Math.max(0.0001, geo.boundingBox.max.y - minY);
    var pos = geo.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    var tmp = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
      var t = Math.max(0, Math.min(1, (pos.getY(i) - minY) / spanY));
      tmp.copy(cBot).lerp(cTop, t);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }

  function applyBoxUVs(geo, w, d, h) {
    var pos = geo.attributes.position;
    var nrm = geo.attributes.normal;
    var uv = geo.attributes.uv;
    if (!uv) {
      uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
      geo.setAttribute('uv', uv);
    }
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
  }

  /**
   * 新しい舗石・木板・石材用の清潔な角丸面取り（Bevel）ジオメトリ
   * 中心 (0, 0, 0)、上面 +h/2、底面 -h/2
   */
  function getBeveledStoneGeometry(w, d, h) {
    var key = w.toFixed(3) + '_' + d.toFixed(3) + '_' + h.toFixed(3);
    if (stoneGeoCache[key]) return stoneGeoCache[key];

    var bevel = Math.min(0.020, Math.min(w, d, h) * 0.14);
    var innerW = Math.max(0.012, w - bevel * 2);
    var innerD = Math.max(0.012, d - bevel * 2);
    var r = Math.min(0.045, Math.min(innerW, innerD) * 0.20);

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

    var extrudeDepth = Math.max(0.008, h - bevel * 2);
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: extrudeDepth,
      bevelEnabled: true,
      bevelSegments: 5,
      steps: 1,
      bevelSize: bevel,
      bevelThickness: bevel,
      curveSegments: 10
    });

    geo.rotateX(-Math.PI * 0.5);
    geo.computeBoundingBox();
    var bb = geo.boundingBox;
    geo.translate(
      -(bb.min.x + bb.max.x) * 0.5,
      -(bb.min.y + bb.max.y) * 0.5,
      -(bb.min.z + bb.max.z) * 0.5
    );
    geo.computeVertexNormals();
    applyBoxUVs(geo, w, d, h);

    stoneGeoCache[key] = geo;
    return geo;
  }

  /**
   * 周囲の背景石畳用 3種類バリエーション形状（単一形状の単純複製を排除）
   * variantType: 0=標準面取り石, 1=台形摩耗古石, 2=上面が丸く膨らんだ枕石
   */
  function getCobbleVariantGeometry(w, d, h, variantType) {
    var key = 'cob_' + variantType + '_' + w.toFixed(3) + '_' + d.toFixed(3);
    if (stoneGeoCache[key]) return stoneGeoCache[key];

    var base = getBeveledStoneGeometry(w, d, h).clone();
    var pos = base.attributes.position;

    for (var i = 0; i < pos.count; i++) {
      var px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      if (variantType === 1) {
        // やや台形に摩耗し片側がわずかに削れた自然石畳
        var taper = 1.0 - (pz / d) * 0.09;
        px *= taper;
        if (py > 0) {
          py += Math.sin(px * 19.0 + pz * 15.0) * 0.0022;
        }
      } else if (variantType === 2) {
        // 中央が通行で丸く磨かれた枕石（ピローコブル）
        var nx = px / (w * 0.5);
        var nz = pz / (d * 0.5);
        var dome = Math.max(0, 1.0 - (nx * nx + nz * nz) * 0.65);
        if (py > 0) {
          py += dome * 0.0048;
        }
        px *= 0.98;
        pz *= 0.98;
      }
      pos.setXYZ(i, px, py, pz);
    }
    base.computeVertexNormals();
    applyBoxUVs(base, w, d, h);
    stoneGeoCache[key] = base;
    return base;
  }

  /**
   * ずれた古い舗石の専用欠け・風化ダメージ形状（サイズ区分×4パターン＝計16種キャッシュ）
   * 上面凹凸 ±5〜9mm、角1〜2箇所の斜め欠け面 12〜22mm、底面側の窄まりを付与
   */
  function getWeatheredOldStoneGeometry(w, d, h, variantIdx) {
    var vIdx = ((variantIdx || 0) % 4 + 4) % 4;
    var key = 'old_' + w.toFixed(3) + '_' + d.toFixed(3) + '_' + h.toFixed(3) + '_v' + vIdx;
    if (oldStoneGeoCache[key]) return oldStoneGeoCache[key];

    var geo = getBeveledStoneGeometry(w, d, h).clone();
    var pos = geo.attributes.position;
    var hw = w * 0.5, hd = d * 0.5, hh = h * 0.5;

    var corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    var chipA = corners[vIdx];
    var chipB = corners[(vIdx + 2) % 4];
    var phase = vIdx * 1.73 + 0.6;

    for (var i = 0; i < pos.count; i++) {
      var px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);

      // 3オクターブ決定論的波形変位（上面凹凸 ±5〜8.5mm・側面の荒れ）
      var n1 = Math.sin(px * 13.5 + phase) * Math.cos(pz * 14.2 - phase);
      var n2 = Math.sin((px + pz) * 27.0 + phase * 1.7) * 0.5;
      var n3 = Math.cos((px - pz) * 43.0 - phase * 0.8) * 0.25;
      var wave = (n1 + n2 + n3) / 1.75;

      if (py > 0) {
        py += wave * 0.0072;
      }
      px += Math.sin(py * 22.0 + pz * 16.0 + phase) * 0.0038;
      pz += Math.cos(py * 21.0 + px * 17.0 - phase) * 0.0038;

      // 角の斜め欠け面（14〜21mm 削り落とし）
      var uA = (px * chipA[0]) / hw + (pz * chipA[1]) / hd + (py / hh) * 0.55;
      if (uA > 1.72) {
        var cutA = (uA - 1.72) * 0.022;
        px -= chipA[0] * cutA;
        pz -= chipA[1] * cutA;
        if (py > 0) py -= cutA * 0.65;
      }

      var uB = (px * chipB[0]) / hw + (pz * chipB[1]) / hd + (py / hh) * 0.45;
      if (uB > 1.84) {
        var cutB = (uB - 1.84) * 0.017;
        px -= chipB[0] * cutB;
        pz -= chipB[1] * cutB;
        if (py > 0) py -= cutB * 0.55;
      }

      // 底面側のわずかな根窄まり
      if (py < 0) {
        var rootT = (-py) / hh;
        px *= (1.0 - rootT * 0.045);
        pz *= (1.0 - rootT * 0.045);
      }

      pos.setXYZ(i, px, py, pz);
    }

    geo.computeVertexNormals();
    applyBoxUVs(geo, w, d, h);
    oldStoneGeoCache[key] = geo;
    return geo;
  }

  /**
   * 非球体の自然な小石・土塊・苔クッション用有機変形ジオメトリ（素の SphereGeometry 禁止）
   */
  function createDeformedClodGeometry(radius, seed, flattenY) {
    var geo = new THREE.IcosahedronGeometry(radius, 1);
    var pos = geo.attributes.position;
    var flatten = (typeof flattenY === 'number') ? flattenY : 0.62;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      var n = 1.0
        + Math.sin(x * 48.0 + seed * 1.9) * 0.18
        + Math.cos(z * 52.0 - seed * 2.3) * 0.16
        + Math.sin((x + y + z) * 65.0 + seed) * 0.10;
      pos.setXYZ(i, x * n, y * n * flatten, z * n * 0.92);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function createDeformedPebbleGeometry(radius, seed) {
    var geo = new THREE.IcosahedronGeometry(radius, 2);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      var s = 1.0 + Math.sin(x * 40.0 + seed) * 0.12 + Math.cos(z * 36.0 - seed) * 0.12;
      pos.setXYZ(i, x * s * 1.12, y * s * 0.64, z * s * 0.92);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * ずれた古い舗石の下端側面にへばりつく濃緑の苔クッションと黒土塊（4個）を子要素として付与
   */
  function addOldStoneClingingMoss(oldMesh, sk, mats) {
    var hw = sk.spec.w * 0.46;
    var hd = sk.spec.d * 0.46;
    var yBase = -sk.spec.h * 0.22;
    var offsets = [
      [ hw, yBase,  hd * 0.45, true],
      [-hw, yBase + 0.008, -hd * 0.35, false],
      [ hw * 0.35, yBase + 0.004, -hd, true],
      [-hw * 0.42, yBase - 0.004,  hd, true]
    ];

    var mossParts = [];
    var dirtParts = [];
    for (var i = 0; i < offsets.length; i++) {
      var o = offsets[i];
      var clod = createDeformedClodGeometry(0.017 + (i % 2) * 0.005, sk.id * 7 + i * 3, 0.58);
      clod.translate(o[0], o[1], o[2]);
      if (o[3]) {
        paintGeometryColor(clod, 0x3b6324, 0x1b3011);
        mossParts.push(clod);
      } else {
        dirtParts.push(clod);
      }
    }

    if (mossParts.length > 0) {
      var mossMesh = new THREE.Mesh(mergeGeometries(mossParts, true), mats.matFoliageLeafMesh);
      mossMesh.castShadow = true;
      oldMesh.add(mossMesh);
    }
    if (dirtParts.length > 0) {
      var dirtMesh = new THREE.Mesh(mergeGeometries(dirtParts, false), mats.matJointEarthMesh);
      dirtMesh.castShadow = true;
      oldMesh.add(dirtMesh);
    }
  }

  /**
   * 接触影（Contact AO）メッシュ生成
   */
  function createContactAOMesh(matContactAO, width, depth, yPos, customOpacity) {
    var geo = new THREE.PlaneGeometry(width, depth);
    geo.rotateX(-Math.PI * 0.5);
    var mat = matContactAO;
    if (typeof customOpacity === 'number') {
      mat = matContactAO.clone();
      mat.opacity = customOpacity;
    }
    var mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = (typeof yPos === 'number') ? yPos : 0.002;
    mesh.renderOrder = 1;
    return mesh;
  }

  /**
   * 37個の掘り込み穴ライナー（暗い4面内壁＋湿った基礎砂土パッチ＋穴底内側AO＋めくれ土塊・苔リム）
   */
  function createSocketCavityGroup(sk, mats) {
    var group = new THREE.Group();
    group.position.set(sk.x, 0, sk.z);

    var w = sk.spec.w + 0.016;
    var d = sk.spec.d + 0.016;
    var wallH = 0.064; // y = -0.001m 〜 -0.065m
    var wallT = 0.028;
    var yMid = -0.033;

    // 4面の暗い穴内壁フレーム
    var nWall = new THREE.BoxGeometry(w + wallT * 2, wallH, wallT);
    nWall.translate(0, yMid, -d * 0.5 - wallT * 0.5);
    var sWall = new THREE.BoxGeometry(w + wallT * 2, wallH, wallT);
    sWall.translate(0, yMid, d * 0.5 + wallT * 0.5);
    var wWall = new THREE.BoxGeometry(wallT, wallH, d);
    wWall.translate(-w * 0.5 - wallT * 0.5, yMid, 0);
    var eWall = new THREE.BoxGeometry(wallT, wallH, d);
    eWall.translate(w * 0.5 + wallT * 0.5, yMid, 0);

    var wallsGeo = mergeGeometries([nWall, sWall, wWall, eWall], false);
    // repeat(2,14) に対して等方的な土粒スケールになるようUVを調整
    var wPos = wallsGeo.attributes.position;
    var wUv = wallsGeo.attributes.uv;
    for (var wi = 0; wi < wPos.count; wi++) {
      wUv.setXY(
        wi,
        (wPos.getX(wi) + wPos.getZ(wi)) * 0.42,
        (wPos.getY(wi) + 0.07) * 0.12
      );
    }
    var wallsMesh = new THREE.Mesh(wallsGeo, mats.matJointEarthMesh);
    wallsMesh.receiveShadow = true;
    group.add(wallsMesh);

    // 穴底の湿った赤褐色基礎砂土パッチ (y = -0.056m, repeat(2,12)の1タイル全体=外周ビネットが穴底に1:1対応)
    var floorGeo = new THREE.PlaneGeometry(w + 0.01, d + 0.01);
    floorGeo.rotateX(-Math.PI * 0.5);
    var fUv = floorGeo.attributes.uv;
    for (var fi = 0; fi < fUv.count; fi++) {
      fUv.setXY(fi, fUv.getX(fi) * 0.5, fUv.getY(fi) / 12.0);
    }
    var floorMesh = new THREE.Mesh(floorGeo, mats.matSandRoadbedMesh);
    floorMesh.position.y = -0.056;
    floorMesh.receiveShadow = true;
    group.add(floorMesh);

    // 穴底四隅の濃い内側 Contact AO デカール (y = -0.054m)
    var pitAO = createContactAOMesh(mats.matContactAOMesh, w * 1.18, d * 1.18, -0.054);
    group.add(pitAO);

    // めくれ上がった土塊・苔リム（7〜8個、STATE_FLUSH_LOCKED 到達時に目地へ沈めて非表示化）
    var rimClodsGroup = new THREE.Group();
    var clodCount = 7 + (sk.id % 2);
    var dirtGeos = [];
    var mossGeos = [];
    for (var ci = 0; ci < clodCount; ci++) {
      var ang = (ci / clodCount) * Math.PI * 2 + (sk.id * 0.63);
      var ca = Math.cos(ang), sa = Math.sin(ang);
      // 矩形境界に沿わせて配置
      var maxComp = Math.max(Math.abs(ca), Math.abs(sa));
      var rx = (ca / maxComp) * (w * 0.5 + 0.014);
      var rz = (sa / maxComp) * (d * 0.5 + 0.014);
      var rad = 0.015 + ((ci + sk.id) % 3) * 0.004;
      var cGeo = createDeformedClodGeometry(rad, sk.id * 13 + ci * 5, 0.54);
      cGeo.translate(rx, 0.006, rz);
      if (ci % 3 === 0) {
        paintGeometryColor(cGeo, 0x416e27, 0x1d3312);
        mossGeos.push(cGeo);
      } else {
        var cUv = cGeo.attributes.uv;
        for (var u = 0; u < cUv.count; u++) {
          cUv.setXY(u, cUv.getX(u) * 0.15, cUv.getY(u) * 0.03);
        }
        dirtGeos.push(cGeo);
      }
    }
    if (dirtGeos.length > 0) {
      var rimDirt = new THREE.Mesh(mergeGeometries(dirtGeos, false), mats.matJointEarthMesh);
      rimDirt.castShadow = true;
      rimDirt.receiveShadow = true;
      rimClodsGroup.add(rimDirt);
    }
    if (mossGeos.length > 0) {
      var rimMoss = new THREE.Mesh(mergeGeometries(mossGeos, true), mats.matFoliageLeafMesh);
      rimMoss.castShadow = true;
      rimMoss.receiveShadow = true;
      rimClodsGroup.add(rimMoss);
    }
    group.add(rimClodsGroup);

    return {
      group: group,
      rimClodsGroup: rimClodsGroup
    };
  }

  /**
   * 空グラデーションドーム（フォグ色 0xd4e2d2 と地平線で滑らかに接続する澄んだ青空）
   */
  function createSkyGradientDome() {
    var geo = new THREE.SphereGeometry(68, 32, 22);
    var pos = geo.attributes.position;
    var colors = new Float32Array(pos.count * 3);

    var zenith = new THREE.Color(0x184b8f);
    var midSky = new THREE.Color(0x5a9ed6);
    var horizon = new THREE.Color(0xd4e2d2);
    var tmp = new THREE.Color();

    for (var i = 0; i < pos.count; i++) {
      var y = pos.getY(i);
      var t = Math.max(0, Math.min(1, y / 68));
      if (t < 0.28) {
        tmp.copy(horizon).lerp(midSky, t / 0.28);
      } else {
        tmp.copy(midSky).lerp(zenith, (t - 0.28) / 0.72);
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
   * 芝生大地の自然な起伏高さ関数
   * 縁石外側(|x|=1.38m)では y=-0.01m、道外落下領域(|x|<=2.45m)は |Δy|<=0.012m の緩勾配とし、
   * 外側(|x|=3.0〜18.0m)で y=+0.05〜+0.55m の複合うねりを作る。
   */
  function getTurfElevation(worldX, worldZ) {
    var ax = Math.abs(worldX);
    if (ax <= 1.40) return -0.010;
    if (ax <= 2.45) {
      var tShoulder = (ax - 1.40) / 1.05;
      return -0.010 + tShoulder * 0.010 + Math.sin(worldZ * 0.45) * 0.003 * tShoulder;
    }
    // 円形広場周辺 (z = -15.6 〜 -22.8, |x| <= 5.4) は平らにならす
    var distPlaza = Math.hypot(worldX, worldZ + 18.6);
    var plazaFlat = distPlaza < 5.1 ? 0.0 : Math.min(1.0, (distPlaza - 5.1) / 2.6);

    var u = Math.min(1.0, (ax - 2.45) / 9.5);
    var smooth = u * u * (3.0 - 2.0 * u);
    var hill = 0.06 + smooth * 0.34
      + Math.sin(worldX * 0.28 + worldZ * 0.19) * 0.11 * smooth
      + Math.cos(worldZ * 0.34 - worldX * 0.21) * 0.08 * smooth;
    return (-0.002) * (1.0 - plazaFlat) + hill * plazaFlat;
  }

  /**
   * 多弁立体花ジオメトリ生成（素の球体を一切使わず、中心花芯ドーム＋反り返る立体花弁5〜7枚を構築）
   */
  function createMultiPetalFlowerGeometry(petalCount, radius, petalHex, centerHex) {
    var parts = [];
    var nPetals = petalCount || 6;

    // 立体花芯半球
    var core = new THREE.IcosahedronGeometry(radius * 0.28, 1);
    core.scale(1.0, 0.58, 1.0);
    core.translate(0, radius * 0.08, 0);
    paintGeometryColor(core, centerHex || 0xf2a922, 0x9e5908);
    parts.push(core);

    // 外へ優美に反り返る花弁メッシュ
    for (var p = 0; p < nPetals; p++) {
      var ang = (p / nPetals) * Math.PI * 2 + (p % 2) * 0.08;
      var pLen = radius * 0.86;
      var pWid = (radius * 2.05) / nPetals;

      var blade = new THREE.PlaneGeometry(pWid, pLen, 2, 3);
      var bPos = blade.attributes.position;
      for (var vi = 0; vi < bPos.count; vi++) {
        var vx = bPos.getX(vi);
        var vy = bPos.getY(vi) + pLen * 0.5; // 0..pLen
        var t = vy / pLen;
        // 花弁の丸みシルエットとカップ状の反り
        var widthProfile = Math.sin(Math.min(1, t * 0.88 + 0.12) * Math.PI) * 1.18;
        vx *= widthProfile;
        var cupZ = (1.0 - Math.pow(vx / Math.max(0.001, pWid * 0.6), 2)) * radius * 0.07;
        var archY = Math.sin(t * Math.PI * 0.75) * radius * 0.22 - t * t * radius * 0.16 + cupZ;
        var radOut = radius * 0.16 + vy * 0.92;
        bPos.setXYZ(vi, vx, archY, radOut);
      }
      blade.computeVertexNormals();
      blade.rotateY(ang);
      paintGeometryColor(blade, petalHex, centerHex ? 0xd9c29c : petalHex);
      parts.push(blade);
    }

    return mergeGeometries(parts, true);
  }

  /**
   * 反り返る濃緑の植物葉ジオメトリ
   */
  function createCurvedLeafGeometry(len, wid, topHex, baseHex) {
    var geo = new THREE.PlaneGeometry(wid, len, 2, 3);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i);
      var y = pos.getY(i) + len * 0.5;
      var t = y / len;
      var wScale = Math.sin(Math.pow(t, 0.75) * Math.PI);
      x *= wScale;
      var archY = Math.sin(t * Math.PI * 0.82) * len * 0.28 - Math.abs(x) * 0.18;
      pos.setXYZ(i, x, archY, y * 0.92);
    }
    geo.computeVertexNormals();
    paintGeometryColor(geo, topHex || 0x4d8731, baseHex || 0x204214);
    return geo;
  }

  /**
   * 舞う祝福の花びら1枚ジオメトリ（SphereGeometry 廃止）
   */
  function createSinglePetalGeometry() {
    var geo = createCurvedLeafGeometry(0.046, 0.032, 0xff8da6, 0xffe4b5);
    geo.center();
    return geo;
  }

  /**
   * 第3段階：虫が退避する道端の3輪立体花クラスター（素の球体を廃止）
   */
  function createTargetFlowerCluster(seed, mats) {
    var group = new THREE.Group();
    var palettes = [
      [0xffcf48, 0xd46a16],
      [0xf57e9e, 0xf2b729],
      [0xfff5dc, 0xe89b1e]
    ];
    var flParts = [];
    var lfParts = [];

    for (var k = 0; k < 3; k++) {
      var a = k * 2.1 + seed * 0.7;
      var ox = Math.cos(a) * 0.042;
      var oz = Math.sin(a) * 0.042;
      var h = 0.095 + (k % 2) * 0.025;

      var stemCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(ox * 0.6, h * 0.55, oz * 0.6),
        new THREE.Vector3(ox, h, oz)
      ]);
      var stem = new THREE.TubeGeometry(stemCurve, 6, 0.005, 5, false);
      paintGeometryColor(stem, 0x4c852e, 0x234715);
      lfParts.push(stem);

      var lf = createCurvedLeafGeometry(0.075, 0.032, 0x528f34, 0x224515);
      lf.rotateY(a + 0.8);
      lf.translate(0, 0.01, 0);
      lfParts.push(lf);

      var pal = palettes[(seed + k) % palettes.length];
      var head = createMultiPetalFlowerGeometry(6, 0.052, pal[0], pal[1]);
      head.rotateX(0.18 * Math.sin(a));
      head.rotateZ(-0.18 * Math.cos(a));
      head.translate(ox, h, oz);
      flParts.push(head);
    }

    var leavesMesh = new THREE.Mesh(mergeGeometries(lfParts, true), mats.matFoliageLeafMesh);
    leavesMesh.castShadow = true;
    group.add(leavesMesh);

    var blossomsMesh = new THREE.Mesh(mergeGeometries(flParts, true), mats.matFlowerPetalMesh);
    blossomsMesh.castShadow = true;
    group.add(blossomsMesh);

    return group;
  }

  /**
   * 立体草束（6枚の3節カーブ草葉を1株に統合したカスタム BufferGeometry, ConeGeometry 禁止）
   */
  function createCurvedGrassTuftGeometry() {
    var blades = [];
    var bladeAngles = [0.0, 1.05, 2.12, 3.18, 4.22, 5.28];
    var bladeHeights = [0.16, 0.13, 0.18, 0.14, 0.17, 0.12];
    var bladeBends = [0.36, 0.58, 0.44, 0.68, 0.40, 0.62]; // 18°〜42° しなり

    for (var b = 0; b < 6; b++) {
      var h = bladeHeights[b];
      var bend = bladeBends[b];
      var geo = new THREE.PlaneGeometry(0.022, h, 1, 3);
      var pos = geo.attributes.position;
      for (var i = 0; i < pos.count; i++) {
        var x = pos.getX(i);
        var y = pos.getY(i) + h * 0.5;
        var t = Math.max(0, Math.min(1, y / h));
        // 根元 22mm -> 先端 3mm へのテーパー
        var taper = (1.0 - t * 0.86);
        x *= taper;
        var outZ = 0.008 + Math.pow(t, 1.65) * h * bend;
        var curY = y * (1.0 - t * t * bend * 0.22);
        pos.setXYZ(i, x, curY, outZ);
      }
      geo.computeVertexNormals();
      geo.rotateY(bladeAngles[b]);
      blades.push(geo);
    }
    return mergeGeometries(blades, false);
  }

  /**
   * 茎・根元葉2枚・5枚花弁の花冠を統合した頂点カラー付き野花 BufferGeometry（SphereGeometry 禁止）
   */
  function createStemmedWildflowerGeometry() {
    var parts = [];
    var h = 0.115;

    // しなる緑の茎
    var stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.008, h * 0.52, 0.004),
      new THREE.Vector3(0.016, h, 0.008)
    ]);
    var stem = new THREE.TubeGeometry(stemCurve, 6, 0.0042, 5, false);
    paintGeometryColor(stem, 0x4b8c32, 0x264d18);
    parts.push(stem);

    // 根元の葉2枚
    for (var lf = 0; lf < 2; lf++) {
      var leaf = createCurvedLeafGeometry(0.058, 0.022, 0x4f9135, 0x254a17);
      leaf.rotateY(lf * Math.PI + 0.45);
      leaf.translate(0, 0.006, 0);
      parts.push(leaf);
    }

    // 5枚花弁の花冠（白頂点カラーにし、InstancedMesh の setColorAt で黄・白・桃・空色に着色）
    var head = createMultiPetalFlowerGeometry(5, 0.044, 0xffffff, 0xf5a623);
    head.rotateZ(-0.14);
    head.translate(0.016, h, 0.008);
    parts.push(head);

    return mergeGeometries(parts, true);
  }

  /**
   * 根張り（バットレス）から曲がり上端で2〜3本の枝へ分岐する樹木幹ジオメトリ（3パターン）
   */
  function createBranchingTreeTrunkGeometry(patternIdx) {
    var parts = [];
    var leanX = (patternIdx === 0) ? 0.12 : (patternIdx === 1 ? -0.04 : -0.10);
    var leanZ = (patternIdx === 2) ? 0.10 : -0.06;

    // 根張りバットレス 3本
    for (var r = 0; r < 3; r++) {
      var ra = r * 2.09 + patternIdx * 0.6;
      var rootCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(ra) * 0.27, -0.02, Math.sin(ra) * 0.27),
        new THREE.Vector3(Math.cos(ra) * 0.14, 0.16, Math.sin(ra) * 0.14),
        new THREE.Vector3(0, 0.42, 0)
      ]);
      parts.push(new THREE.TubeGeometry(rootCurve, 7, 0.055, 7, false));
    }

    // 主幹
    var mainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.02, 0),
      new THREE.Vector3(leanX * 0.35, 0.48, leanZ * 0.35),
      new THREE.Vector3(leanX * 0.85, 0.96, leanZ * 0.85),
      new THREE.Vector3(leanX, 1.32, leanZ)
    ]);
    parts.push(new THREE.TubeGeometry(mainCurve, 12, 0.105, 10, false));

    // 上端で 3 本の枝へ分岐（コニファー用の patternIdx===1 は細く上向きに分岐）
    var spread = (patternIdx === 1) ? 0.18 : 0.48;
    var topY = (patternIdx === 1) ? 2.05 : 1.78;
    var bAngles = [0.2, 2.35, 4.45];
    for (var b = 0; b < 3; b++) {
      var ba = bAngles[b] + patternIdx * 0.8;
      var bx = leanX + Math.cos(ba) * spread;
      var bz = leanZ + Math.sin(ba) * spread;
      var bCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(leanX * 0.9, 1.15, leanZ * 0.9),
        new THREE.Vector3((leanX + bx) * 0.5, 1.48, (leanZ + bz) * 0.5),
        new THREE.Vector3(bx, topY + (b % 2) * 0.12, bz)
      ]);
      parts.push(new THREE.TubeGeometry(bCurve, 9, 0.048, 8, false));
    }

    return mergeGeometries(parts, false);
  }

  /**
   * 素の球体を禁止した有機的凹凸葉塊ジオメトリ（IcosahedronGeometry(1.0, 3) の3次元複合ノイズ変形）
   */
  function createOrganicFoliageClusterGeometry(seed) {
    var geo = new THREE.IcosahedronGeometry(0.56, 3);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      var lobe = 1.0
        + Math.sin(x * 4.6 + seed * 1.3) * Math.cos(z * 4.4 - seed) * 0.18
        + Math.sin((x + y) * 7.8 - seed * 0.7) * 0.09
        + Math.cos((z - y) * 9.2 + seed * 1.9) * 0.07;
      // 下部をやや平らに締めて樹冠らしい房シルエットにする
      var yFactor = (y < 0) ? 0.76 : 0.92;
      pos.setXYZ(i, x * lobe, y * lobe * yFactor, z * lobe);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * 吊り花鉢（街灯の腕木および歓迎石アーチ柱を彩る鍛鉄吊り鎖＋テラコッタ鉢＋立体花と垂れ葉）
   */
  function createHangingFlowerBasketGroup(mats, seed) {
    var g = new THREE.Group();

    // テラコッタ鉢 (単調増加Y LatheGeometry)
    var potPts = [
      new THREE.Vector2(0.015, 0.000),
      new THREE.Vector2(0.075, 0.025),
      new THREE.Vector2(0.105, 0.085),
      new THREE.Vector2(0.116, 0.105)
    ];
    var potGeo = new THREE.LatheGeometry(potPts, 14);
    var pot = new THREE.Mesh(potGeo, mats.matTerracottaRoofMesh);
    pot.position.y = -0.18;
    pot.castShadow = true;
    g.add(pot);

    // 3本の吊り鍛鉄チェーンワイヤー
    var chains = [];
    for (var c = 0; c < 3; c++) {
      var ca = c * 2.094;
      var chCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(Math.cos(ca) * 0.10, -0.085, Math.sin(ca) * 0.10)
      ]);
      chains.push(new THREE.TubeGeometry(chCurve, 4, 0.0035, 5, false));
    }
    var chainMesh = new THREE.Mesh(mergeGeometries(chains, false), mats.matWroughtIronMesh);
    g.add(chainMesh);

    // 垂れ葉と立体花
    var lfGeos = [];
    var flGeos = [];
    var cols = [0xd12634, 0xf2a824, 0xfaf0d7, 0x8e6ed6];
    for (var i = 0; i < 6; i++) {
      var la = (i / 6) * Math.PI * 2 + seed;
      var lf = createCurvedLeafGeometry(0.085, 0.036, 0x4f8c31, 0x1e3d12);
      lf.rotateX(0.45);
      lf.rotateY(la);
      lf.translate(Math.cos(la) * 0.06, -0.085, Math.sin(la) * 0.06);
      lfGeos.push(lf);
    }
    for (var f = 0; f < 4; f++) {
      var fa = f * 1.57 + seed * 0.5;
      var fl = createMultiPetalFlowerGeometry(6, 0.045, cols[(f + seed) % cols.length], 0xf5b122);
      fl.rotateX(0.25);
      fl.rotateY(fa);
      fl.translate(Math.cos(fa) * 0.045, -0.062 + (f % 2) * 0.018, Math.sin(fa) * 0.045);
      flGeos.push(fl);
    }
    var lfM = new THREE.Mesh(mergeGeometries(lfGeos, true), mats.matFoliageLeafMesh);
    var flM = new THREE.Mesh(mergeGeometries(flGeos, true), mats.matFlowerPetalMesh);
    lfM.castShadow = true;
    flM.castShadow = true;
    g.add(lfM);
    g.add(flM);

    return g;
  }

  /**
   * 終点エリア（z = -15.4m〜-42m）＆中景の街並みコテージ4棟：
   * ① 中景の石と漆喰のコテージ家並み（左右4棟）
   * ② 9個の楔石を組んだ花市場の歓迎石造りアーチ門（z = -15.4m）
   * ③ 円形石畳広場・2段彫刻石噴水・花市場マルシェ屋台2棟（花満載屋台＋花待ち空台屋台）
   * ④ 遠景の3層非対称稜線ヒルズと糸杉シルエット＆立体雲（球体の丘を全廃）
   */
  function buildDestinationPlaza(envGroup, mats, cobbleVariants, dummy) {
    // -------------------------------------------------------------------------
    // 1. 中景外側の石と漆喰のコテージ家並み（左右非対称4棟）
    // -------------------------------------------------------------------------
    var cottageSpecs = [
      { x: -6.35, z: -4.8,  w: 2.8, d: 3.4, h: 2.15, rotY:  0.10, faceSign:  1 },
      { x:  6.55, z: -6.6,  w: 3.0, d: 3.6, h: 2.30, rotY: -0.12, faceSign: -1 },
      { x: -6.75, z: -11.9, w: 3.1, d: 3.5, h: 2.25, rotY:  0.16, faceSign:  1 },
      { x:  6.25, z: -13.4, w: 2.7, d: 3.2, h: 2.10, rotY: -0.18, faceSign: -1 }
    ];

    for (var ci = 0; ci < cottageSpecs.length; ci++) {
      var cs = cottageSpecs[ci];
      var cg = new THREE.Group();
      var baseElev = getTurfElevation(cs.x, cs.z) - 0.04;
      cg.position.set(cs.x, baseElev, cs.z);
      cg.rotation.y = cs.rotY;

      // 石積み腰壁 (dado)
      var dadoH = 0.68;
      var dado = new THREE.Mesh(getBeveledStoneGeometry(cs.w + 0.08, cs.d + 0.08, dadoH), mats.matMasonryStoneMesh);
      dado.position.y = dadoH * 0.5;
      dado.castShadow = true;
      dado.receiveShadow = true;
      cg.add(dado);

      // クリーム漆喰の上部壁＋三角妻壁
      var wallH = cs.h - dadoH;
      var stuccoBox = getBeveledStoneGeometry(cs.w, cs.d, wallH).clone();
      stuccoBox.translate(0, dadoH + wallH * 0.5, 0);

      var gableH = 1.08;
      var gableShape = new THREE.Shape();
      gableShape.moveTo(-cs.w * 0.5, 0);
      gableShape.lineTo(cs.w * 0.5, 0);
      gableShape.lineTo(0, gableH);
      gableShape.closePath();
      var gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: cs.d - 0.04, bevelEnabled: false });
      gableGeo.translate(0, cs.h - 0.02, -(cs.d - 0.04) * 0.5);
      applyBoxUVs(gableGeo, cs.w, cs.d, gableH);

      var stuccoMesh = new THREE.Mesh(mergeGeometries([stuccoBox, gableGeo], false), mats.matCottageStuccoMesh);
      stuccoMesh.castShadow = true;
      stuccoMesh.receiveShadow = true;
      cg.add(stuccoMesh);

      // 急勾配テラコッタ瓦屋根（軒の出付き左右2面）＋破風木梁
      var slopeLen = Math.hypot(cs.w * 0.5 + 0.28, gableH + 0.16);
      var slopeAng = Math.atan2(gableH, cs.w * 0.5);
      var roofL = getBeveledStoneGeometry(slopeLen, cs.d + 0.44, 0.09).clone();
      roofL.rotateZ(slopeAng);
      roofL.translate(-(cs.w * 0.25 + 0.08), cs.h + gableH * 0.5 - 0.03, 0);

      var roofR = getBeveledStoneGeometry(slopeLen, cs.d + 0.44, 0.09).clone();
      roofR.rotateZ(-slopeAng);
      roofR.translate((cs.w * 0.25 + 0.08), cs.h + gableH * 0.5 - 0.03, 0);

      var ridgeCap = new THREE.CylinderGeometry(0.065, 0.065, cs.d + 0.46, 10);
      ridgeCap.rotateX(Math.PI * 0.5);
      ridgeCap.translate(0, cs.h + gableH + 0.03, 0);

      var roofMesh = new THREE.Mesh(mergeGeometries([roofL, roofR, ridgeCap], false), mats.matTerracottaRoofMesh);
      roofMesh.castShadow = true;
      roofMesh.receiveShadow = true;
      cg.add(roofMesh);

      // 石煙突
      var chim = new THREE.Mesh(getBeveledStoneGeometry(0.42, 0.42, 0.95), mats.matMasonryStoneMesh);
      chim.position.set(-cs.w * 0.24 * cs.faceSign, cs.h + gableH * 0.65, -cs.d * 0.24);
      chim.castShadow = true;
      cg.add(chim);

      // 通り側ファサード：木製ドア・よろい戸（シャッター）付き窓2箇所・窓辺の花箱
      var fx = cs.faceSign * (cs.w * 0.5 + 0.02);
      var timberParts = [];
      var darkPanes = [];
      var boxLeaves = [];
      var boxFlowers = [];

      // 木組み玄関ドア
      var door = getBeveledStoneGeometry(0.06, 0.68, 1.32).clone();
      door.translate(fx, 0.68, -0.58);
      timberParts.push(door);

      // 窓2箇所＋開いた木製よろい戸＋花箱
      var winZs = [0.32, 1.05];
      var wCols = [0xd42838, 0xf2a922, 0xfaf0d7, 0x8d6fd6];
      for (var wi = 0; wi < winZs.length; wi++) {
        var wz = winZs[wi] - 0.35;
        var wy = 1.32;

        var pane = new THREE.BoxGeometry(0.04, 0.58, 0.46);
        pane.translate(fx, wy, wz);
        darkPanes.push(pane);

        var frame = getBeveledStoneGeometry(0.06, 0.54, 0.06).clone();
        frame.translate(fx + cs.faceSign * 0.02, wy + 0.30, wz);
        timberParts.push(frame);

        // 左右の開いた木製シャッター
        for (var sh = -1; sh <= 1; sh += 2) {
          var shut = getBeveledStoneGeometry(0.035, 0.22, 0.56).clone();
          shut.translate(fx + cs.faceSign * 0.025, wy, wz + sh * 0.36);
          timberParts.push(shut);
        }

        // 窓辺の木製フラワーボックス＋花
        var fbox = getBeveledStoneGeometry(0.16, 0.54, 0.13).clone();
        fbox.translate(fx + cs.faceSign * 0.08, wy - 0.34, wz);
        timberParts.push(fbox);

        for (var bf = 0; bf < 3; bf++) {
          var bfl = createMultiPetalFlowerGeometry(6, 0.055, wCols[(ci + wi + bf) % 4], 0xf5b122);
          bfl.translate(fx + cs.faceSign * 0.10, wy - 0.24, wz + (bf - 1) * 0.15);
          boxFlowers.push(bfl);

          var blf = createCurvedLeafGeometry(0.08, 0.04, 0x4f8c31, 0x204013);
          blf.rotateY(cs.faceSign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
          blf.translate(fx + cs.faceSign * 0.12, wy - 0.27, wz + (bf - 1) * 0.14);
          boxLeaves.push(blf);
        }
      }

      var timberMesh = new THREE.Mesh(mergeGeometries(timberParts, false), mats.matWoodTimberMesh);
      timberMesh.castShadow = true;
      cg.add(timberMesh);

      var paneMesh = new THREE.Mesh(mergeGeometries(darkPanes, false), mats.matWroughtIronMesh);
      cg.add(paneMesh);

      cg.add(new THREE.Mesh(mergeGeometries(boxLeaves, true), mats.matFoliageLeafMesh));
      cg.add(new THREE.Mesh(mergeGeometries(boxFlowers, true), mats.matFlowerPetalMesh));

      var cotAO = createContactAOMesh(mats.matContactAOMesh, cs.w + 0.9, cs.d + 0.9, 0.03);
      cg.add(cotAO);

      envGroup.add(cg);
    }

    // -------------------------------------------------------------------------
    // 2. 終点シンボル①：花市場の歓迎石造りアーチ門（z = -15.4m、内幅 2.50m、頂部 3.00m）
    // -------------------------------------------------------------------------
    var archGroup = new THREE.Group();
    archGroup.position.set(0, 0, -15.40);

    var archStoneParts = [];
    var pierX = 1.49; // 内幅 = (1.49 - 0.24) * 2 = 2.50m

    for (var pSide = -1; pSide <= 1; pSide += 2) {
      // 台座プリンス
      var plinth = getBeveledStoneGeometry(0.62, 0.62, 0.28).clone();
      plinth.translate(pSide * pierX, 0.14, 0);
      archStoneParts.push(plinth);

      // 石造角柱ピア (0.48 x 0.48 x 1.82m -> 頂部 2.10m)
      var pier = getBeveledStoneGeometry(0.48, 0.48, 1.82).clone();
      pier.translate(pSide * pierX, 0.28 + 0.91, 0);
      archStoneParts.push(pier);

      // 柱頭コーニス
      var cap = getBeveledStoneGeometry(0.60, 0.58, 0.14).clone();
      cap.translate(pSide * pierX, 2.06, 0);
      archStoneParts.push(cap);

      var pierAO = createContactAOMesh(mats.matContactAOMesh, 1.05, 1.05, 0.004);
      pierAO.position.x = pSide * pierX;
      archGroup.add(pierAO);

      // 両柱の鍛鉄ブラケット＆吊り花籠
      var hookCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(pSide * (pierX - pSide * 0.22), 1.68, 0.24),
        new THREE.Vector3(pSide * (pierX - pSide * 0.34), 1.78, 0.36),
        new THREE.Vector3(pSide * (pierX - pSide * 0.42), 1.70, 0.40)
      ]);
      var hookMesh = new THREE.Mesh(new THREE.TubeGeometry(hookCurve, 8, 0.015, 7, false), mats.matWroughtIronMesh);
      archGroup.add(hookMesh);

      var basket = createHangingFlowerBasketGroup(mats, pSide > 0 ? 2 : 5);
      basket.position.set(pSide * (pierX - pSide * 0.42), 1.70, 0.40);
      basket.scale.setScalar(1.25);
      archGroup.add(basket);
    }

    // 9個の楔石（迫石8個＋中央要石1個）を放射状に組んだ立体石造り半円アーチ（頂部 y ≈ 3.00m）
    var archCenterY = 1.68;
    var rInner = 1.25;
    var rOuter = 1.65;
    var spanStart = 0.24;
    var spanEnd = Math.PI - 0.24;
    var stepAng = (spanEnd - spanStart) / 9;

    for (var v = 0; v < 9; v++) {
      var isKeystone = (v === 4);
      var a0 = spanStart + v * stepAng + 0.012;
      var a1 = spanStart + (v + 1) * stepAng - 0.012;
      var rIn = isKeystone ? (rInner - 0.04) : rInner;
      var rOut = isKeystone ? (rOuter + 0.10) : rOuter;
      var vDepth = isKeystone ? 0.50 : 0.44;

      var vShape = new THREE.Shape();
      vShape.moveTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
      vShape.lineTo(Math.cos(a0) * rOut, Math.sin(a0) * rOut);
      vShape.absarc(0, 0, rOut, a0, a1, false);
      vShape.lineTo(Math.cos(a1) * rIn, Math.sin(a1) * rIn);
      vShape.absarc(0, 0, rIn, a1, a0, true);
      vShape.closePath();

      var vGeo = new THREE.ExtrudeGeometry(vShape, {
        depth: vDepth,
        bevelEnabled: true,
        bevelSegments: 3,
        bevelSize: 0.014,
        bevelThickness: 0.014,
        curveSegments: 8
      });
      vGeo.translate(0, archCenterY, -vDepth * 0.5);
      vGeo.computeVertexNormals();
      applyBoxUVs(vGeo, 0.85, 0.50, 0.65);
      archStoneParts.push(vGeo);
    }

    var archStoneMesh = new THREE.Mesh(mergeGeometries(archStoneParts, false), mats.matMasonryStoneMesh);
    archStoneMesh.castShadow = true;
    archStoneMesh.receiveShadow = true;
    archGroup.add(archStoneMesh);

    // アーチ頂部の鍛鉄唐草スクロールクレスト＋真鍮の花紋章（文字・数字ゼロ）
    var crestIronParts = [];
    for (var sSide = -1; sSide <= 1; sSide += 2) {
      var scrollC = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sSide * 0.72, 3.30, 0),
        new THREE.Vector3(sSide * 0.46, 3.44, 0),
        new THREE.Vector3(sSide * 0.18, 3.56, 0),
        new THREE.Vector3(sSide * 0.05, 3.48, 0)
      ]);
      crestIronParts.push(new THREE.TubeGeometry(scrollC, 14, 0.018, 7, false));

      var curlC = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sSide * 0.36, 3.42, 0),
        new THREE.Vector3(sSide * 0.30, 3.55, 0),
        new THREE.Vector3(sSide * 0.42, 3.56, 0)
      ]);
      crestIronParts.push(new THREE.TubeGeometry(curlC, 10, 0.013, 6, false));
    }
    var crestMesh = new THREE.Mesh(mergeGeometries(crestIronParts, false), mats.matWroughtIronMesh);
    crestMesh.castShadow = true;
    archGroup.add(crestMesh);

    // 頂部中央の真鍮製お花の紋章メダリオン（ノンバーバルの象徴）
    var medalParts = [];
    var centerDisc = new THREE.CylinderGeometry(0.055, 0.055, 0.028, 14);
    centerDisc.rotateX(Math.PI * 0.5);
    centerDisc.translate(0, 3.58, 0);
    medalParts.push(centerDisc);
    for (var mp = 0; mp < 6; mp++) {
      var ma = (mp / 6) * Math.PI * 2;
      var petalOrb = new THREE.CylinderGeometry(0.036, 0.036, 0.022, 10);
      petalOrb.rotateX(Math.PI * 0.5);
      petalOrb.translate(Math.cos(ma) * 0.068, 3.58 + Math.sin(ma) * 0.068, 0);
      medalParts.push(petalOrb);
    }
    var medalMesh = new THREE.Mesh(mergeGeometries(medalParts, false), mats.matBronzeMetalMesh);
    medalMesh.castShadow = true;
    archGroup.add(medalMesh);

    // アーチ開口に架かる祝祭ロープ
    var archRopeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.25, 2.04, 0.24),
      new THREE.Vector3(-0.62, 1.88, 0.26),
      new THREE.Vector3(0.0, 1.83, 0.27),
      new THREE.Vector3(0.62, 1.88, 0.26),
      new THREE.Vector3(1.25, 2.04, 0.24)
    ]);
    var archRope = new THREE.Mesh(new THREE.TubeGeometry(archRopeCurve, 20, 0.008, 6, false), mats.matHempRopeMesh);
    archGroup.add(archRope);

    envGroup.add(archGroup);

    // -------------------------------------------------------------------------
    // 3. 終点シンボル②：陽だまりの円形石畳広場（z = -18.6m, 半径 4.8m）・2段石噴水・マルシェ屋台2棟
    // -------------------------------------------------------------------------
    var plazaZ = -18.60;
    var plazaBedGeo = new THREE.CircleGeometry(4.85, 42);
    plazaBedGeo.rotateX(-Math.PI * 0.5);
    var pbUv = plazaBedGeo.attributes.uv;
    for (var pbi = 0; pbi < pbUv.count; pbi++) {
      pbUv.setXY(pbi, pbUv.getX(pbi) * 3.8, pbUv.getY(pbi) * 0.55);
    }
    var plazaBed = new THREE.Mesh(plazaBedGeo, mats.matJointEarthMesh);
    plazaBed.position.set(0, -0.015, plazaZ);
    plazaBed.receiveShadow = true;
    envGroup.add(plazaBed);

    // 円形広場の放射同心リング石畳
    var plazaCobbles = [];
    for (var ringR = 1.32; ringR <= 4.68; ringR += 0.225) {
      var circum = 2.0 * Math.PI * ringR;
      var countR = Math.floor(circum / 0.225);
      for (var k = 0; k < countR; k++) {
        var theta = (k / countR) * Math.PI * 2 + (ringR * 1.7);
        var px = Math.cos(theta) * ringR;
        var pz = plazaZ + Math.sin(theta) * ringR;
        // 道路本線の石畳 (|x| <= 1.25, z >= -15.45) と重ならない領域のみ追加
        if (pz > -15.48 && Math.abs(px) < 1.28) continue;
        plazaCobbles.push({ x: px, z: pz, rotY: -theta + Math.PI * 0.5 });
      }
    }
    var plazaInst = new THREE.InstancedMesh(cobbleVariants[0], mats.matFillerCobbleInst, plazaCobbles.length);
    plazaInst.receiveShadow = true;
    var plazaPalette = [
      new THREE.Color(0xfff1db),
      new THREE.Color(0xf0dcd0),
      new THREE.Color(0xe0e4e8),
      new THREE.Color(0xe6dac4)
    ];
    for (var pci = 0; pci < plazaCobbles.length; pci++) {
      var pc = plazaCobbles[pci];
      dummy.position.set(pc.x, -0.032, pc.z);
      dummy.rotation.set(0, pc.rotY, 0);
      dummy.scale.set(0.95, 1.0, 0.95);
      dummy.updateMatrix();
      plazaInst.setMatrixAt(pci, dummy.matrix);
      plazaInst.setColorAt(pci, plazaPalette[pci % plazaPalette.length]);
    }
    plazaInst.instanceMatrix.needsUpdate = true;
    if (plazaInst.instanceColor) plazaInst.instanceColor.needsUpdate = true;
    envGroup.add(plazaInst);

    // 広場中央の彫刻入り2段石造り噴水（z = -18.85m）
    var ftnGroup = new THREE.Group();
    ftnGroup.position.set(0, 0, -18.85);

    // 下段八角石水盤（中空リング ExtrudeGeometry, 外径 1.18m）
    var octOuter = new THREE.Shape();
    var octInner = new THREE.Path();
    for (var oi = 0; oi < 8; oi++) {
      var oa = (oi / 8) * Math.PI * 2 + Math.PI / 8;
      var oxO = Math.cos(oa) * 1.18, oyO = Math.sin(oa) * 1.18;
      var oxI = Math.cos(oa) * 0.98, oyI = Math.sin(oa) * 0.98;
      if (oi === 0) {
        octOuter.moveTo(oxO, oyO);
        octInner.moveTo(oxI, oyI);
      } else {
        octOuter.lineTo(oxO, oyO);
        octInner.lineTo(oxI, oyI);
      }
    }
    octOuter.closePath();
    octInner.closePath();
    octOuter.holes.push(octInner);
    var basinRimGeo = new THREE.ExtrudeGeometry(octOuter, {
      depth: 0.34,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.025,
      bevelThickness: 0.025
    });
    basinRimGeo.rotateX(-Math.PI * 0.5);
    applyBoxUVs(basinRimGeo, 2.36, 2.36, 0.38);

    var basinFloorGeo = new THREE.CylinderGeometry(1.12, 1.18, 0.10, 8);
    basinFloorGeo.rotateY(Math.PI / 8);
    basinFloorGeo.translate(0, 0.05, 0);

    // 中央彫刻柱＋上段水盤 (単調増加Y LatheGeometry: 0.08 -> 1.24m)
    var ftnPedPts = [
      new THREE.Vector2(0.34, 0.08),
      new THREE.Vector2(0.24, 0.24),
      new THREE.Vector2(0.16, 0.52),
      new THREE.Vector2(0.21, 0.74),
      new THREE.Vector2(0.14, 0.90),
      new THREE.Vector2(0.52, 1.06),
      new THREE.Vector2(0.56, 1.16),
      new THREE.Vector2(0.48, 1.18),
      new THREE.Vector2(0.12, 1.22),
      new THREE.Vector2(0.08, 1.32)
    ];
    var ftnPedGeo = new THREE.LatheGeometry(ftnPedPts, 18);

    var ftnStoneMesh = new THREE.Mesh(mergeGeometries([basinRimGeo, basinFloorGeo, ftnPedGeo], false), mats.matMasonryStoneMesh);
    ftnStoneMesh.castShadow = true;
    ftnStoneMesh.receiveShadow = true;
    ftnGroup.add(ftnStoneMesh);

    // 頂部真鍮ノズル
    var spoutGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.07, 1.30),
      new THREE.Vector2(0.09, 1.38),
      new THREE.Vector2(0.04, 1.46),
      new THREE.Vector2(0.01, 1.52)
    ], 14);
    var spoutMesh = new THREE.Mesh(spoutGeo, mats.matBronzeMetalMesh);
    spoutMesh.castShadow = true;
    ftnGroup.add(spoutMesh);

    // きらめく上下段の水面＋4本の放物線水柱ジェット
    var waterParts = [];
    var lowWater = new THREE.CylinderGeometry(1.00, 1.00, 0.03, 16);
    lowWater.translate(0, 0.29, 0);
    waterParts.push(lowWater);

    var highWater = new THREE.CylinderGeometry(0.48, 0.44, 0.025, 16);
    highWater.translate(0, 1.14, 0);
    waterParts.push(highWater);

    for (var j = 0; j < 4; j++) {
      var ja = j * (Math.PI * 0.5) + 0.4;
      var jc = Math.cos(ja), js = Math.sin(ja);
      var jetCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(jc * 0.03, 1.48, js * 0.03),
        new THREE.Vector3(jc * 0.26, 1.64, js * 0.26),
        new THREE.Vector3(jc * 0.52, 1.15, js * 0.52),
        new THREE.Vector3(jc * 0.78, 0.30, js * 0.78)
      ]);
      waterParts.push(new THREE.TubeGeometry(jetCurve, 14, 0.016, 6, false));
    }
    var ftnWaterMesh = new THREE.Mesh(mergeGeometries(waterParts, false), mats.matWaterPoolMesh);
    ftnGroup.add(ftnWaterMesh);

    ftnGroup.add(createContactAOMesh(mats.matContactAOMesh, 2.75, 2.75, 0.004));
    envGroup.add(ftnGroup);

    // 花市場マルシェ屋台2棟（左 x=-2.55m は満開の花桶屋台 ／ 右 x=+2.55m は空の花台と荷車到着スペース）
    var stallConfigs = [
      { x: -2.60, z: -17.55, rotY:  0.34, stocked: true },
      { x:  2.60, z: -17.55, rotY: -0.34, stocked: false }
    ];

    for (var si = 0; si < stallConfigs.length; si++) {
      var sc = stallConfigs[si];
      var sg = new THREE.Group();
      sg.position.set(sc.x, 0, sc.z);
      sg.rotation.y = sc.rotY;

      var sWood = [];
      // 4本の木柱
      var pCoords = [[-0.82, -0.48], [0.82, -0.48], [-0.82, 0.48], [0.82, 0.48]];
      for (var sp = 0; sp < 4; sp++) {
        var post = getBeveledStoneGeometry(0.08, 0.08, 1.95).clone();
        post.translate(pCoords[sp][0], 0.975, pCoords[sp][1]);
        sWood.push(post);
      }
      // 木製陳列カウンターとひな壇
      var counter = getBeveledStoneGeometry(1.76, 1.04, 0.72).clone();
      counter.translate(0, 0.36, 0);
      sWood.push(counter);

      var riser = getBeveledStoneGeometry(1.62, 0.42, 0.24).clone();
      riser.translate(0, 0.84, -0.22);
      sWood.push(riser);

      var stallWoodMesh = new THREE.Mesh(mergeGeometries(sWood, false), mats.matWoodTimberMesh);
      stallWoodMesh.castShadow = true;
      stallWoodMesh.receiveShadow = true;
      sg.add(stallWoodMesh);

      // 縞テント屋根（傾斜オーニング＋前垂れバランス）
      var awning = getBeveledStoneGeometry(1.96, 1.32, 0.035).clone();
      awning.rotateX(0.24);
      awning.translate(0, 1.96, 0.06);
      var valance = getBeveledStoneGeometry(1.96, 0.03, 0.18).clone();
      valance.translate(0, 1.74, 0.68);
      var awningMesh = new THREE.Mesh(mergeGeometries([awning, valance], false), mats.matClothCanopyMesh);
      awningMesh.castShadow = true;
      sg.add(awningMesh);

      // テラコッタ花桶群
      var potParts = [];
      var stFlParts = [];
      var stLfParts = [];
      var potBaseGeo = new THREE.LatheGeometry([
        new THREE.Vector2(0.01, 0.00),
        new THREE.Vector2(0.09, 0.01),
        new THREE.Vector2(0.12, 0.20),
        new THREE.Vector2(0.135, 0.22)
      ], 12);

      var stColors = [0xc91e2e, 0xf09c18, 0x8668d4, 0xfaf0d7];
      var numBuckets = sc.stocked ? 6 : 3;
      for (var bk = 0; bk < numBuckets; bk++) {
        var bx = sc.stocked ? (-0.60 + (bk % 3) * 0.60) : (-0.52 + bk * 0.52);
        var by = (bk < 3 && sc.stocked) ? 0.96 : 0.72;
        var bz = (bk < 3 && sc.stocked) ? -0.22 : 0.18;

        var pClone = potBaseGeo.clone();
        pClone.translate(bx, by, bz);
        potParts.push(pClone);

        if (sc.stocked) {
          // 満開の花束がぎっしり並ぶ屋台
          for (var sf = 0; sf < 3; sf++) {
            var sfa = sf * 2.1 + bk;
            var sfl = createMultiPetalFlowerGeometry(6, 0.068, stColors[(bk + sf) % 4], 0xf5b324);
            sfl.translate(bx + Math.cos(sfa) * 0.055, by + 0.25 + (sf % 2) * 0.03, bz + Math.sin(sfa) * 0.055);
            stFlParts.push(sfl);

            var slf = createCurvedLeafGeometry(0.11, 0.048, 0x4f8c31, 0x1e3d12);
            slf.rotateY(sfa + 0.9);
            slf.translate(bx, by + 0.20, bz);
            stLfParts.push(slf);
          }
        }
      }

      var potsMesh = new THREE.Mesh(mergeGeometries(potParts, false), mats.matTerracottaRoofMesh);
      potsMesh.castShadow = true;
      sg.add(potsMesh);

      if (sc.stocked) {
        var sLfMesh = new THREE.Mesh(mergeGeometries(stLfParts, true), mats.matFoliageLeafMesh);
        var sFlMesh = new THREE.Mesh(mergeGeometries(stFlParts, true), mats.matFlowerPetalMesh);
        sLfMesh.castShadow = true;
        sFlMesh.castShadow = true;
        sg.add(sLfMesh);
        sg.add(sFlMesh);
      } else {
        // 右屋台の手前には、花荷車を迎える空の木製荷受け花台を置く
        var emptyStand = new THREE.Mesh(getBeveledStoneGeometry(0.76, 0.46, 0.34), mats.matWoodTimberMesh);
        emptyStand.position.set(-0.35, 0.17, 0.86);
        emptyStand.castShadow = true;
        sg.add(emptyStand);
      }

      sg.add(createContactAOMesh(mats.matContactAOMesh, 2.25, 1.55, 0.004));
      envGroup.add(sg);
    }

    // -------------------------------------------------------------------------
    // 4. 遠景の3層非対称山並み稜線（48分割）＆糸杉シルエット＆立体雲（球体の丘を全廃）
    // -------------------------------------------------------------------------
    var ridgeLayers = [
      { z: -24.5, width: 76, baseH: 1.15, amp: 0.95, topHex: 0x4b6933, botHex: 0x293b1b, phase: 0.4 },
      { z: -31.5, width: 92, baseH: 1.95, amp: 1.35, topHex: 0x55756b, botHex: 0x374f48, phase: 1.9 },
      { z: -39.5, width: 112, baseH: 2.95, amp: 1.75, topHex: 0x7896ab, botHex: 0x587387, phase: 3.3 }
    ];

    var ridgeParts = [];
    for (var rl = 0; rl < ridgeLayers.length; rl++) {
      var L = ridgeLayers[rl];
      var segs = 48;
      var rShape = new THREE.Shape();
      rShape.moveTo(-L.width * 0.5, -1.2);
      for (var s = 0; s <= segs; s++) {
        var u = (s / segs) * 2.0 - 1.0; // -1..1
        var x = u * L.width * 0.5;
        // 中央のアーチ背後は少し谷にして青空とアーチシルエットを美しく抜けさせ、左右に豊かな尾根を広げる
        var valleyDip = 1.0 - Math.exp(-u * u * 11.0) * 0.28;
        var h = (L.baseH
          + Math.sin(u * 4.8 + L.phase) * L.amp * 0.52
          + Math.cos(u * 9.3 - L.phase * 1.4) * L.amp * 0.28
          + Math.sin(u * 15.5 + rl) * L.amp * 0.14) * valleyDip;
        rShape.lineTo(x, Math.max(0.45, h));
      }
      rShape.lineTo(L.width * 0.5, -1.2);
      rShape.closePath();

      var rGeo = new THREE.ExtrudeGeometry(rShape, {
        depth: 2.4,
        bevelEnabled: true,
        bevelSegments: 2,
        bevelSize: 0.35,
        bevelThickness: 0.35
      });
      rGeo.translate(0, 0, L.z);
      rGeo.computeVertexNormals();
      paintGeometryColor(rGeo, L.topHex, L.botHex);
      ridgeParts.push(rGeo);
    }
    var hillsMesh = new THREE.Mesh(mergeGeometries(ridgeParts, true), mats.matDistantHillMesh);
    envGroup.add(hillsMesh);

    // 青空に浮かぶ非球体の立体雲塊（上面は陽を受けた暖白、底面は空色の陰影）
    var cloudSpots = [
      [-12.5, 5.1, -37.5, 1.35],
      [ -4.2, 5.5, -40.0, 1.15],
      [  6.8, 5.0, -38.0, 1.40],
      [ 15.2, 5.3, -39.0, 1.20]
    ];
    var cloudGeos = [];
    for (var cl = 0; cl < cloudSpots.length; cl++) {
      var csP = cloudSpots[cl];
      var puffs = [
        [0, 0, 0, 1.35, 0.58],
        [-1.1, -0.14, 0.2, 0.95, 0.48],
        [ 1.15, -0.12, -0.1, 1.02, 0.50],
        [ 0.35, 0.24, 0.1, 0.85, 0.52]
      ];
      for (var pf = 0; pf < puffs.length; pf++) {
        var pGeo = createOrganicFoliageClusterGeometry(cl * 11 + pf * 3);
        pGeo.scale(puffs[pf][3] * csP[3], puffs[pf][4] * csP[3], 0.75 * csP[3]);
        // 雲底を平らに整える
        var pPos = pGeo.attributes.position;
        for (var k2 = 0; k2 < pPos.count; k2++) {
          if (pPos.getY(k2) < -0.10) pPos.setY(k2, -0.10 + (pPos.getY(k2) + 0.10) * 0.25);
        }
        pGeo.computeVertexNormals();
        paintGeometryColor(pGeo, 0xfafcff, 0xc3d8eb);
        pGeo.translate(csP[0] + puffs[pf][0] * csP[3], csP[1] + puffs[pf][1] * csP[3], csP[2] + puffs[pf][2]);
        cloudGeos.push(pGeo);
      }
    }
    var cloudMesh = new THREE.Mesh(mergeGeometries(cloudGeos, true), mats.matCloudPuffMesh);
    envGroup.add(cloudMesh);
  }

  /**
   * 石畳路面・暗色目地床・3種石畳・野面積み石垣＆不揃い木柵・3樹種24本並木・六角鍛鉄街灯・ロープ付きガーランド一式構築
   */
  function buildStreetEnvironment(scene, gameState, mats) {
    var envGroup = new THREE.Group();
    scene.add(envGroup);

    var dummy = new THREE.Object3D();

    // -------------------------------------------------------------------------
    // 1. 起伏と大域頂点カラー（赤土路肩・木陰帯）を持つ芝生大地 (PlaneGeometry 28x48, 36x64)
    // -------------------------------------------------------------------------
    function buildUndulatingTurfSide(sideSign) {
      var geo = new THREE.PlaneGeometry(28, 48, 36, 64);
      geo.rotateX(-Math.PI * 0.5);
      var centerOffsetX = sideSign * (1.38 + 14.0); // 内側端が正確に |x| = 1.38m
      var centerOffsetZ = -5.5;

      var pos = geo.attributes.position;
      var cols = new Float32Array(pos.count * 3);
      var cShoulder = new THREE.Color(0xb89678); // 踏み固められた赤土路肩の暖色味
      var cSunMeadow = new THREE.Color(0xd8ebba);
      var cTreeShade = new THREE.Color(0x7c9c72);
      var tmpC = new THREE.Color();

      for (var i = 0; i < pos.count; i++) {
        var wx = pos.getX(i) + centerOffsetX;
        var wz = pos.getZ(i) + centerOffsetZ;
        var wy = getTurfElevation(wx, wz);
        pos.setY(i, wy);

        var ax = Math.abs(wx);
        if (ax < 2.15) {
          var st = Math.max(0, Math.min(1, (ax - 1.38) / 0.77));
          tmpC.copy(cShoulder).lerp(cSunMeadow, st);
        } else if (ax >= 2.8 && ax <= 4.8) {
          var shadeT = Math.sin(((ax - 2.8) / 2.0) * Math.PI);
          tmpC.copy(cSunMeadow).lerp(cTreeShade, shadeT * 0.65);
        } else {
          tmpC.copy(cSunMeadow);
        }
        cols[i * 3] = tmpC.r;
        cols[i * 3 + 1] = tmpC.g;
        cols[i * 3 + 2] = tmpC.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      geo.computeVertexNormals();

      var mesh = new THREE.Mesh(geo, mats.matGrassGroundMesh);
      mesh.position.set(centerOffsetX, 0, centerOffsetZ);
      mesh.receiveShadow = true;
      return mesh;
    }

    envGroup.add(buildUndulatingTurfSide(-1));
    envGroup.add(buildUndulatingTurfSide(1));

    var backTurfGeo = new THREE.PlaneGeometry(72, 24, 16, 8);
    backTurfGeo.rotateX(-Math.PI * 0.5);
    paintGeometryColor(backTurfGeo, 0xc8deb0, 0xc8deb0);
    var farTurf = new THREE.Mesh(backTurfGeo, mats.matGrassGroundMesh);
    farTurf.position.set(0, -0.025, -29.5);
    farTurf.receiveShadow = true;
    envGroup.add(farTurf);

    var nearTurf = new THREE.Mesh(backTurfGeo, mats.matGrassGroundMesh);
    nearTurf.position.set(0, -0.025, 16.5);
    nearTurf.receiveShadow = true;
    envGroup.add(nearTurf);

    // -------------------------------------------------------------------------
    // 2. 暗色目地ベッド (y = -0.014m, 幅 2.54m × 奥行 21.5m, 37個のソケット穴を物理的にくり抜く)
    // -------------------------------------------------------------------------
    var jbHalfW = 1.27;
    var jbZNear = 5.30;
    var jbZFar = -16.20;
    // rotateX(-PI/2) で 2D (x, y2d) -> 3D (x, 0, -y2d) になるため y2d = -z
    var jointShape = new THREE.Shape();
    jointShape.moveTo(-jbHalfW, -jbZNear);
    jointShape.lineTo( jbHalfW, -jbZNear);
    jointShape.lineTo( jbHalfW, -jbZFar);
    jointShape.lineTo(-jbHalfW, -jbZFar);
    jointShape.closePath();

    for (var hi = 0; hi < gameState.sockets.length; hi++) {
      var skH = gameState.sockets[hi];
      var hhw = (skH.spec.w + 0.014) * 0.5;
      var hhd = (skH.spec.d + 0.014) * 0.5;
      var hyC = -skH.z;
      // 外周CCWに対し穴はCW
      var holePath = new THREE.Path();
      holePath.moveTo(skH.x - hhw, hyC - hhd);
      holePath.lineTo(skH.x - hhw, hyC + hhd);
      holePath.lineTo(skH.x + hhw, hyC + hhd);
      holePath.lineTo(skH.x + hhw, hyC - hhd);
      holePath.closePath();
      jointShape.holes.push(holePath);
    }

    var jointBedGeo = new THREE.ShapeGeometry(jointShape);
    jointBedGeo.rotateX(-Math.PI * 0.5);
    var jbPos = jointBedGeo.attributes.position;
    var jbUv = jointBedGeo.attributes.uv;
    for (var ji = 0; ji < jbPos.count; ji++) {
      jbUv.setXY(
        ji,
        (jbPos.getX(ji) + jbHalfW) / (jbHalfW * 2.0),
        (jbPos.getZ(ji) - jbZFar) / (jbZNear - jbZFar)
      );
    }
    var jointBedMesh = new THREE.Mesh(jointBedGeo, mats.matJointEarthMesh);
    jointBedMesh.position.y = -0.014;
    jointBedMesh.receiveShadow = true;
    envGroup.add(jointBedMesh);

    // -------------------------------------------------------------------------
    // 3. 3種類の形状 × 5系統の自然石色＋車輪軌道摩耗差を持つ背景石畳 (zStart=4.6m 〜 zEnd=-15.4m)
    // -------------------------------------------------------------------------
    var cobbleH = 0.064;
    var cobbleVariants = [
      getCobbleVariantGeometry(0.202, 0.184, cobbleH, 0),
      getCobbleVariantGeometry(0.202, 0.184, cobbleH, 1),
      getCobbleVariantGeometry(0.204, 0.186, cobbleH, 2)
    ];

    var cobbleBuckets = [[], [], []];
    var cellW = 0.220, cellD = 0.202;
    var zStart = 4.60, zEnd = -15.40;

    function overlapsAnySocket(cx, cz, hw, hd) {
      for (var i = 0; i < gameState.sockets.length; i++) {
        var sk = gameState.sockets[i];
        var margin = 0.020;
        if (Math.abs(cx - sk.x) < (hw + sk.spec.w * 0.5 + margin) &&
            Math.abs(cz - sk.z) < (hd + sk.spec.d * 0.5 + margin)) {
          return true;
        }
      }
      return false;
    }

    var rowIdx = 0;
    for (var cz = zStart; cz >= zEnd; cz -= cellD) {
      var stagger = (rowIdx % 2 === 0) ? 0 : cellW * 0.46;
      rowIdx++;
      var colIdx = 0;
      for (var cx = -1.08 + stagger; cx <= 1.08; cx += cellW) {
        colIdx++;
        if (Math.abs(cx) + cellW * 0.46 > 1.18) continue;
        if (!overlapsAnySocket(cx, cz, cellW * 0.44, cellD * 0.44)) {
          var hash = ((rowIdx * 37 + colIdx * 19) >>> 0);
          var vType = hash % 3;
          cobbleBuckets[vType].push({
            x: cx + ((hash % 5) - 2) * 0.0028,
            z: cz + (((hash >> 2) % 5) - 2) * 0.0022,
            sx: 0.91 + (hash % 4) * 0.014,
            sz: 0.91 + ((hash >> 3) % 4) * 0.014,
            rotY: (((hash >> 1) % 9) - 4) * 0.016,
            hash: hash
          });
        }
      }
    }

    // 5系統の自然石色（暖黄土・青灰花崗・淡桃砂岩・古色バフ・苔灰）
    var stoneColorFamilies = [
      new THREE.Color(0xfff2de),
      new THREE.Color(0xd8e0e8),
      new THREE.Color(0xf0ddd4),
      new THREE.Color(0xe3d7c3),
      new THREE.Color(0xd7ddd0)
    ];
    var instColorTmp = new THREE.Color();

    for (var bIdx = 0; bIdx < 3; bIdx++) {
      var list = cobbleBuckets[bIdx];
      var fillerInst = new THREE.InstancedMesh(cobbleVariants[bIdx], mats.matFillerCobbleInst, list.length);
      fillerInst.castShadow = true;
      fillerInst.receiveShadow = true;

      for (var c = 0; c < list.length; c++) {
        var ct = list[c];
        // 上面が正確に y = 0.000m になる高さ（面一ロック後の舗石と段差0cmで一致）
        dummy.position.set(ct.x, -cobbleH * 0.5, ct.z);
        dummy.rotation.set(0, ct.rotY, 0);
        dummy.scale.set(ct.sx, 1.0, ct.sz);
        dummy.updateMatrix();
        fillerInst.setMatrixAt(c, dummy.matrix);

        instColorTmp.copy(stoneColorFamilies[ct.hash % 5]);
        // 荷車の車輪軌道 (|x| ∈ [0.26, 0.46]) の摩耗明度上昇と道路端の落ち着き
        var axC = Math.abs(ct.x);
        var trackBoost = (axC >= 0.25 && axC <= 0.47) ? 1.05 : (axC > 0.96 ? 0.91 : 0.98);
        var indivJitter = 0.94 + (ct.hash % 9) * 0.015;
        instColorTmp.multiplyScalar(trackBoost * indivJitter);
        fillerInst.setColorAt(c, instColorTmp);
      }
      fillerInst.instanceMatrix.needsUpdate = true;
      if (fillerInst.instanceColor) fillerInst.instanceColor.needsUpdate = true;
      envGroup.add(fillerInst);
    }

    // -------------------------------------------------------------------------
    // 4. 道路左右のテラコッタ砂岩縁石 (z = +4.6m 〜 -15.1m)
    // -------------------------------------------------------------------------
    var curbGeo = getBeveledStoneGeometry(0.19, 0.44, 0.135);
    var curbCountPerSide = 45;
    var curbInst = new THREE.InstancedMesh(curbGeo, mats.matCurbBrickInst, curbCountPerSide * 2);
    curbInst.castShadow = true;
    curbInst.receiveShadow = true;
    var curbTints = [new THREE.Color(0xffffff), new THREE.Color(0xeadbd2), new THREE.Color(0xd9c6bc)];
    var idxCurb = 0;
    for (var ci2 = 0; ci2 < curbCountPerSide; ci2++) {
      var curbZ = 4.60 - ci2 * 0.445;
      for (var side = -1; side <= 1; side += 2) {
        dummy.position.set(side * 1.285, 0.026, curbZ);
        dummy.rotation.set(0, ((ci2 + (side > 0 ? 3 : 0)) % 5 - 2) * 0.012, 0);
        dummy.scale.set(1, 0.96 + (ci2 % 3) * 0.03, 1);
        dummy.updateMatrix();
        curbInst.setMatrixAt(idxCurb, dummy.matrix);
        curbInst.setColorAt(idxCurb, curbTints[(ci2 + (side > 0 ? 1 : 0)) % 3]);
        idxCurb++;
      }
    }
    curbInst.instanceMatrix.needsUpdate = true;
    if (curbInst.instanceColor) curbInst.instanceColor.needsUpdate = true;
    envGroup.add(curbInst);

    // -------------------------------------------------------------------------
    // 5. 古い石を積み上げる道端の風化木製受け台（10箇所）と接地影
    // -------------------------------------------------------------------------
    var clusterBaseZ = [-0.7, -1.1, -4.2, -4.6, -6.4, -6.8, -9.8, -10.3, -12.0, -12.5];
    var palletGeo = getBeveledStoneGeometry(0.76, 0.72, 0.048);
    var palletInst = new THREE.InstancedMesh(palletGeo, mats.matWoodFenceInst, clusterBaseZ.length);
    palletInst.castShadow = true;
    palletInst.receiveShadow = true;
    for (var pi = 0; pi < clusterBaseZ.length; pi++) {
      var pSide = (pi % 2 === 0) ? -1 : 1;
      var px = pSide * 1.84;
      var pz = clusterBaseZ[pi];
      var py = getTurfElevation(px, pz);
      dummy.position.set(px, py + 0.024, pz);
      dummy.rotation.set(0, (pi % 3 - 1) * 0.08, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      palletInst.setMatrixAt(pi, dummy.matrix);
      palletInst.setColorAt(pi, new THREE.Color(pi % 2 === 0 ? 0xd9cfc3 : 0xc4b7a7));

      var pAO = createContactAOMesh(mats.matContactAOMesh, 0.98, 0.94, py + 0.003);
      pAO.position.x = px;
      pAO.position.z = pz;
      envGroup.add(pAO);
    }
    palletInst.instanceMatrix.needsUpdate = true;
    if (palletInst.instanceColor) palletInst.instanceColor.needsUpdate = true;
    envGroup.add(palletInst);

    // -------------------------------------------------------------------------
    // 6. 低い野面積み石垣（6スパン＋笠石＋垂れツタ）＆角の石柱ピア4基＆傾き・色差のある不揃い割材木柵
    // -------------------------------------------------------------------------
    var boundaryX = 2.58;
    var numBoundaryPosts = 18; // z = +3.10 〜 -14.75 (17スパン)
    // 左右計6スパンを低い野面積み石垣にする（左: span 2,3,10 / 右: span 4,11,12）
    function isStoneWallSpan(sideSign, spanIdx) {
      if (sideSign < 0) return (spanIdx === 2 || spanIdx === 3 || spanIdx === 10);
      return (spanIdx === 4 || spanIdx === 11 || spanIdx === 12);
    }

    var stoneWallRecords = [];
    var stonePierRecords = [];
    var ivyRecords = [];
    var fencePostRecords = [];
    var fenceRailRecords = [];

    // 4基の角・境界石柱ピア
    var pierConfigs = [
      { side: -1, postIdx: 2 }, { side: -1, postIdx: 4 },
      { side:  1, postIdx: 4 }, { side:  1, postIdx: 11 }
    ];
    var pierLookup = {};
    for (var pk = 0; pk < pierConfigs.length; pk++) {
      pierLookup[pierConfigs[pk].side + '_' + pierConfigs[pk].postIdx] = true;
      var pZ = 3.10 - pierConfigs[pk].postIdx * 1.05;
      var pX = pierConfigs[pk].side * boundaryX;
      stonePierRecords.push({ x: pX, y: getTurfElevation(pX, pZ), z: pZ });
    }

    for (var sideB = -1; sideB <= 1; sideB += 2) {
      for (var spIdx = 0; spIdx < numBoundaryPosts - 1; spIdx++) {
        var z0 = 3.10 - spIdx * 1.05;
        var z1 = 3.10 - (spIdx + 1) * 1.05;
        var zMid = (z0 + z1) * 0.5;
        var xB = sideB * boundaryX;
        var yMid = getTurfElevation(xB, zMid);

        if (isStoneWallSpan(sideB, spIdx)) {
          var wallH = 0.37 + ((spIdx + (sideB > 0 ? 1 : 0)) % 3) * 0.025;
          stoneWallRecords.push({ x: xB, y: yMid, z: zMid, h: wallH, seed: spIdx * 3 + (sideB > 0 ? 2 : 0) });
          // 笠石から垂れ下がるツタ葉塊
          ivyRecords.push({
            x: xB - sideB * 0.14,
            y: yMid + wallH - 0.04,
            z: zMid + ((spIdx % 2 === 0) ? 0.16 : -0.16),
            s: 0.22 + (spIdx % 2) * 0.04
          });
        } else {
          // 上下2段の割材横桟
          fenceRailRecords.push({ x: xB, y: yMid + 0.39, z: zMid, rotX: ((spIdx % 3) - 1) * 0.018, seed: spIdx * 2 });
          fenceRailRecords.push({ x: xB, y: yMid + 0.20, z: zMid, rotX: ((spIdx % 2) - 0.5) * 0.022, seed: spIdx * 2 + 1 });
        }
      }

      for (var pIdx = 0; pIdx < numBoundaryPosts; pIdx++) {
        if (pierLookup[sideB + '_' + pIdx]) continue;
        // 両隣とも石垣の中間点は木支柱不要
        var prevWall = (pIdx > 0) && isStoneWallSpan(sideB, pIdx - 1);
        var nextWall = (pIdx < numBoundaryPosts - 1) && isStoneWallSpan(sideB, pIdx);
        if (prevWall && nextWall) continue;

        var fz = 3.10 - pIdx * 1.05;
        var fxB = sideB * boundaryX;
        var fyB = getTurfElevation(fxB, fz);
        var hScale = (0.50 + ((pIdx * 7 + (sideB > 0 ? 3 : 0)) % 5) * 0.025) / 0.56;
        // ±1.5°〜3.2° の自然な傾き
        var tiltSign = ((pIdx + (sideB > 0 ? 1 : 0)) % 2 === 0) ? 1 : -1;
        var tiltZ = tiltSign * (0.026 + (pIdx % 3) * 0.014);
        var tiltX = (((pIdx * 3) % 5) - 2) * 0.014;
        fencePostRecords.push({
          x: fxB, y: fyB, z: fz,
          hScale: hScale, tiltX: tiltX, tiltZ: tiltZ,
          seed: pIdx * 5 + (sideB > 0 ? 2 : 0)
        });
      }
    }

    // 野面積み石垣＋笠石＋角ピアを InstancedMesh で描画
    var dryWallBodyGeo = getBeveledStoneGeometry(0.28, 1.06, 0.34);
    var dryWallCapGeo = getBeveledStoneGeometry(0.33, 1.09, 0.065);
    dryWallCapGeo.translate(0, 0.19, 0);
    var mergedDryWallGeo = mergeGeometries([dryWallBodyGeo, dryWallCapGeo], false);

    var dryPierBodyGeo = getBeveledStoneGeometry(0.32, 0.32, 0.52);
    var dryPierCapGeo = getBeveledStoneGeometry(0.38, 0.38, 0.08);
    dryPierCapGeo.translate(0, 0.28, 0);
    var mergedDryPierGeo = mergeGeometries([dryPierBodyGeo, dryPierCapGeo], false);

    var dryWallInst = new THREE.InstancedMesh(mergedDryWallGeo, mats.matDryStoneWallInst, stoneWallRecords.length);
    dryWallInst.castShadow = true;
    dryWallInst.receiveShadow = true;
    var wallTints = [new THREE.Color(0xffffff), new THREE.Color(0xe6ddd2), new THREE.Color(0xd4cabd)];
    for (var wi2 = 0; wi2 < stoneWallRecords.length; wi2++) {
      var swr = stoneWallRecords[wi2];
      dummy.position.set(swr.x, swr.y + 0.17 * (swr.h / 0.38), swr.z);
      dummy.rotation.set(0, ((swr.seed % 3) - 1) * 0.018, 0);
      dummy.scale.set(1.0, swr.h / 0.38, 1.0);
      dummy.updateMatrix();
      dryWallInst.setMatrixAt(wi2, dummy.matrix);
      dryWallInst.setColorAt(wi2, wallTints[swr.seed % 3]);

      var wAO = createContactAOMesh(mats.matContactAOMesh, 0.56, 1.24, swr.y + 0.004);
      wAO.position.x = swr.x;
      wAO.position.z = swr.z;
      envGroup.add(wAO);
    }
    dryWallInst.instanceMatrix.needsUpdate = true;
    if (dryWallInst.instanceColor) dryWallInst.instanceColor.needsUpdate = true;
    envGroup.add(dryWallInst);

    var dryPierInst = new THREE.InstancedMesh(mergedDryPierGeo, mats.matDryStoneWallInst, stonePierRecords.length);
    dryPierInst.castShadow = true;
    dryPierInst.receiveShadow = true;
    for (var pri = 0; pri < stonePierRecords.length; pri++) {
      var spr = stonePierRecords[pri];
      dummy.position.set(spr.x, spr.y + 0.25, spr.z);
      dummy.rotation.set(0, (pri % 2) * 0.03, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      dryPierInst.setMatrixAt(pri, dummy.matrix);
      dryPierInst.setColorAt(pri, wallTints[pri % 3]);

      var prAO = createContactAOMesh(mats.matContactAOMesh, 0.58, 0.58, spr.y + 0.004);
      prAO.position.x = spr.x;
      prAO.position.z = spr.z;
      envGroup.add(prAO);
    }
    dryPierInst.instanceMatrix.needsUpdate = true;
    if (dryPierInst.instanceColor) dryPierInst.instanceColor.needsUpdate = true;
    envGroup.add(dryPierInst);

    // 不揃い割材木柵（支柱＋上下2段横桟）
    var fencePostGeo = getBeveledStoneGeometry(0.11, 0.11, 0.56);
    var fenceRailGeo = getBeveledStoneGeometry(0.052, 1.07, 0.068);
    var postInst = new THREE.InstancedMesh(fencePostGeo, mats.matWoodFenceInst, fencePostRecords.length);
    var railInst = new THREE.InstancedMesh(fenceRailGeo, mats.matWoodFenceInst, fenceRailRecords.length);
    postInst.castShadow = true; postInst.receiveShadow = true;
    railInst.castShadow = true; railInst.receiveShadow = true;

    var woodTints = [
      new THREE.Color(0xe6dcd0),
      new THREE.Color(0xcfc2b2),
      new THREE.Color(0xb8a998),
      new THREE.Color(0xdad2c8)
    ];

    for (var fp = 0; fp < fencePostRecords.length; fp++) {
      var fpr = fencePostRecords[fp];
      dummy.position.set(fpr.x, fpr.y + 0.27 * fpr.hScale, fpr.z);
      dummy.rotation.set(fpr.tiltX, (fpr.seed % 5 - 2) * 0.04, fpr.tiltZ);
      dummy.scale.set(1, fpr.hScale, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(fp, dummy.matrix);
      postInst.setColorAt(fp, woodTints[fpr.seed % 4]);

      var fAO = createContactAOMesh(mats.matContactAOMesh, 0.30, 0.30, fpr.y + 0.003);
      fAO.position.x = fpr.x;
      fAO.position.z = fpr.z;
      envGroup.add(fAO);
    }
    for (var ri = 0; ri < fenceRailRecords.length; ri++) {
      var frr = fenceRailRecords[ri];
      dummy.position.set(frr.x, frr.y, frr.z);
      dummy.rotation.set(frr.rotX, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      railInst.setMatrixAt(ri, dummy.matrix);
      railInst.setColorAt(ri, woodTints[frr.seed % 4]);
    }
    postInst.instanceMatrix.needsUpdate = true;
    if (postInst.instanceColor) postInst.instanceColor.needsUpdate = true;
    railInst.instanceMatrix.needsUpdate = true;
    if (railInst.instanceColor) railInst.instanceColor.needsUpdate = true;
    envGroup.add(postInst);
    envGroup.add(railInst);

    // -------------------------------------------------------------------------
    // 7. 3樹種・24本の枝分かれ街路樹（3球ロリポップ木と板目幹を全廃）＋石垣ツタ＋遠景尾根の糸杉
    // -------------------------------------------------------------------------
    // 樹種A: 広葉オーク・プラタナス型 12本 (道路左側に木漏れ日影を落とす配置含む)
    // 樹種B: 細長い糸杉・コニファー型 8本 (奥へ続く縦リズムと遠近感)
    // 樹種C: 花咲く庭園樹 4本 (アーチ・広場入口周辺を華やかに彩る)
    var treeSpecs = [
      // 樹種A (12本)
      { species: 'A', pattern: 0, x: -3.35, z:  2.4, s: 1.04 },
      { species: 'A', pattern: 2, x:  3.55, z:  1.8, s: 0.98 },
      { species: 'A', pattern: 0, x: -3.25, z: -0.9, s: 1.12 },
      { species: 'A', pattern: 2, x:  3.65, z: -1.6, s: 1.02 },
      { species: 'A', pattern: 2, x: -3.40, z: -3.8, s: 1.06 },
      { species: 'A', pattern: 0, x:  3.50, z: -4.5, s: 1.08 },
      { species: 'A', pattern: 0, x: -3.30, z: -6.9, s: 1.14 },
      { species: 'A', pattern: 2, x:  3.70, z: -7.8, s: 1.00 },
      { species: 'A', pattern: 2, x: -3.45, z: -9.8, s: 1.08 },
      { species: 'A', pattern: 0, x:  3.55, z: -10.5, s: 1.05 },
      { species: 'A', pattern: 0, x: -5.20, z: -17.8, s: 1.15 },
      { species: 'A', pattern: 2, x:  5.25, z: -18.0, s: 1.12 },
      // 樹種B (糸杉・コニファー 8本)
      { species: 'B', pattern: 1, x: -4.45, z:  0.6, s: 1.05 },
      { species: 'B', pattern: 1, x:  4.55, z: -0.2, s: 1.10 },
      { species: 'B', pattern: 1, x: -4.35, z: -5.4, s: 1.14 },
      { species: 'B', pattern: 1, x:  4.50, z: -6.1, s: 1.08 },
      { species: 'B', pattern: 1, x: -4.30, z: -8.6, s: 1.16 },
      { species: 'B', pattern: 1, x:  4.40, z: -9.2, s: 1.12 },
      { species: 'B', pattern: 1, x: -4.60, z: -21.6, s: 1.24 },
      { species: 'B', pattern: 1, x:  4.65, z: -21.8, s: 1.22 },
      // 樹種C (花咲く庭園樹 4本 - アーチ＆広場入口)
      { species: 'C', pattern: 0, x: -3.35, z: -13.1, s: 0.96 },
      { species: 'C', pattern: 2, x:  3.40, z: -13.3, s: 0.98 },
      { species: 'C', pattern: 2, x: -3.55, z: -15.8, s: 1.04 },
      { species: 'C', pattern: 0, x:  3.60, z: -15.9, s: 1.02 }
    ];

    var trunkGeos = [
      createBranchingTreeTrunkGeometry(0),
      createBranchingTreeTrunkGeometry(1),
      createBranchingTreeTrunkGeometry(2)
    ];
    var trunkBuckets = [[], [], []];
    var crownRecords = [];

    for (var ti = 0; ti < treeSpecs.length; ti++) {
      var ts = treeSpecs[ti];
      var ty = getTurfElevation(ts.x, ts.z);
      trunkBuckets[ts.pattern].push({
        x: ts.x, y: ty, z: ts.z,
        s: ts.s,
        sx: (ts.species === 'B') ? ts.s * 0.72 : ts.s,
        rotY: (ti * 1.17) % (Math.PI * 2)
      });

      var tAO = createContactAOMesh(
        mats.matContactAOMesh,
        (ts.species === 'B' ? 1.05 : 1.75) * ts.s,
        (ts.species === 'B' ? 1.05 : 1.75) * ts.s,
        ty + 0.003
      );
      tAO.position.x = ts.x;
      tAO.position.z = ts.z;
      envGroup.add(tAO);

      if (ts.species === 'A') {
        // 広葉オーク型：6房の有機的葉塊クラスター（下部は濃い森影色、上部は陽光を受ける若葉色）
        var lobesA = [
          [ 0.00, 2.08,  0.00, 1.32, 0.96, 0xa8cf72],
          [-0.52, 1.74,  0.28, 1.06, 0.86, 0x82ab52],
          [ 0.50, 1.78, -0.26, 1.04, 0.86, 0x769e48],
          [-0.24, 1.86, -0.46, 0.98, 0.84, 0x94bd62],
          [ 0.28, 1.66,  0.44, 0.96, 0.82, 0x658c3c],
          [ 0.04, 1.54,  0.02, 1.12, 0.74, 0x4d702d]
        ];
        for (var la = 0; la < lobesA.length; la++) {
          var lb = lobesA[la];
          crownRecords.push({
            x: ts.x + lb[0] * ts.s,
            y: ty + lb[1] * ts.s,
            z: ts.z + lb[2] * ts.s,
            sx: lb[3] * ts.s, sy: lb[4] * ts.s, sz: lb[3] * ts.s,
            rotY: ti * 0.9 + la * 1.3,
            hex: lb[5]
          });
        }
      } else if (ts.species === 'B') {
        // 糸杉・コニファー型：6段テーパーの濃緑縦長シルエット
        for (var clB = 0; clB < 6; clB++) {
          var frac = clB / 5;
          var radB = (0.66 - frac * 0.44) * ts.s;
          crownRecords.push({
            x: ts.x + Math.sin(clB + ti) * 0.03,
            y: ty + (1.20 + frac * 1.95) * ts.s,
            z: ts.z + Math.cos(clB + ti) * 0.03,
            sx: radB, sy: (0.76 - frac * 0.16) * ts.s, sz: radB,
            rotY: clB * 1.1 + ti,
            hex: (clB < 2) ? 0x2f5434 : (clB < 4 ? 0x3b6940 : 0x4e824c)
          });
        }
      } else {
        // 花咲く庭園樹：5房の明るい若葉樹冠＋春の花房アクセント
        var lobesC = [
          [ 0.00, 1.94,  0.00, 1.15, 0.92, 0xbbe07e],
          [-0.44, 1.66,  0.24, 0.92, 0.82, 0x9ec765],
          [ 0.42, 1.68, -0.22, 0.92, 0.82, 0x8fb858],
          [-0.22, 1.72, -0.38, 0.88, 0.80, 0xaad472],
          [ 0.24, 1.58,  0.36, 0.86, 0.78, 0x7da349]
        ];
        for (var lc = 0; lc < lobesC.length; lc++) {
          var lbc = lobesC[lc];
          crownRecords.push({
            x: ts.x + lbc[0] * ts.s,
            y: ty + lbc[1] * ts.s,
            z: ts.z + lbc[2] * ts.s,
            sx: lbc[3] * ts.s, sy: lbc[4] * ts.s, sz: lbc[3] * ts.s,
            rotY: ti * 0.7 + lc * 1.4,
            hex: lbc[5]
          });
        }
        // 樹冠を彩る立体花クラスター
        var treeBlossoms = [];
        var bOffsets = [[-0.36, 1.88, 0.34], [0.34, 1.92, 0.28], [0.0, 2.22, 0.22], [-0.28, 1.74, -0.28], [0.32, 1.76, -0.24]];
        for (var bo = 0; bo < bOffsets.length; bo++) {
          var blGeo = createMultiPetalFlowerGeometry(5, 0.085, (ti % 2 === 0) ? 0xffb3c6 : 0xfff0b8, 0xf2a922);
          blGeo.rotateX(0.5);
          blGeo.rotateY(bo * 1.2);
          blGeo.translate(ts.x + bOffsets[bo][0] * ts.s, ty + bOffsets[bo][1] * ts.s, ts.z + bOffsets[bo][2] * ts.s);
          treeBlossoms.push(blGeo);
        }
        var treeBlossomMesh = new THREE.Mesh(mergeGeometries(treeBlossoms, true), mats.matFlowerPetalMesh);
        envGroup.add(treeBlossomMesh);
      }
    }

    // 石垣の垂れツタ葉塊も crownRecords に合流
    for (var iv = 0; iv < ivyRecords.length; iv++) {
      var ivr = ivyRecords[iv];
      crownRecords.push({
        x: ivr.x, y: ivr.y, z: ivr.z,
        sx: ivr.s * 1.1, sy: ivr.s * 1.4, sz: ivr.s * 1.8,
        rotY: iv * 0.8,
        hex: 0x3b6329
      });
    }

    // 近景丘陵尾根（z = -24.2m）の糸杉シルエット 10本も追加して遠景の奥行きを強化
    var ridgeCypressXs = [-16.5, -12.8, -8.6, -5.4, -3.6, 3.8, 6.2, 9.8, 13.5, 17.2];
    for (var rc = 0; rc < ridgeCypressXs.length; rc++) {
      var rcx = ridgeCypressXs[rc];
      var rcy = 1.05 + Math.sin(rc * 1.7) * 0.35;
      for (var segC = 0; segC < 3; segC++) {
        crownRecords.push({
          x: rcx,
          y: rcy + segC * 0.42,
          z: -24.1,
          sx: 0.36 - segC * 0.09,
          sy: 0.55,
          sz: 0.36 - segC * 0.09,
          rotY: rc,
          hex: 0x2e4a2b
        });
      }
    }

    // 3パターンの分岐樹幹 InstancedMesh
    var barkTints = [new THREE.Color(0xffffff), new THREE.Color(0xe6ddd5), new THREE.Color(0xd1c5ba)];
    for (var tp = 0; tp < 3; tp++) {
      var tList = trunkBuckets[tp];
      if (tList.length === 0) continue;
      var tInst = new THREE.InstancedMesh(trunkGeos[tp], mats.matTreeBarkInst, tList.length);
      tInst.castShadow = true;
      tInst.receiveShadow = true;
      for (var k3 = 0; k3 < tList.length; k3++) {
        var tr = tList[k3];
        dummy.position.set(tr.x, tr.y, tr.z);
        dummy.rotation.set(0, tr.rotY, 0);
        dummy.scale.set(tr.sx, tr.s, tr.sx);
        dummy.updateMatrix();
        tInst.setMatrixAt(k3, dummy.matrix);
        tInst.setColorAt(k3, barkTints[k3 % 3]);
      }
      tInst.instanceMatrix.needsUpdate = true;
      if (tInst.instanceColor) tInst.instanceColor.needsUpdate = true;
      envGroup.add(tInst);
    }

    // 有機的凹凸葉塊クラウン InstancedMesh
    var organicCrownGeo = createOrganicFoliageClusterGeometry(7);
    var crownInst = new THREE.InstancedMesh(organicCrownGeo, mats.matFoliageCrownInst, crownRecords.length);
    crownInst.castShadow = true;
    crownInst.receiveShadow = true;
    for (var crI = 0; crI < crownRecords.length; crI++) {
      var cr = crownRecords[crI];
      dummy.position.set(cr.x, cr.y, cr.z);
      dummy.rotation.set((crI % 3 - 1) * 0.12, cr.rotY, ((crI + 1) % 3 - 1) * 0.12);
      dummy.scale.set(cr.sx, cr.sy, cr.sz);
      dummy.updateMatrix();
      crownInst.setMatrixAt(crI, dummy.matrix);
      crownInst.setColorAt(crI, instColorTmp.setHex(cr.hex));
    }
    crownInst.instanceMatrix.needsUpdate = true;
    if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
    envGroup.add(crownInst);

    // -------------------------------------------------------------------------
    // 8. 6枚カーブ草束 420株 ＆ 茎・葉・5弁花付きの野花 95株 ＆ 非球体自然小石 90個
    // -------------------------------------------------------------------------
    var tuftGeo = createCurvedGrassTuftGeometry();
    var tuftCount = 420;
    var tuftInst = new THREE.InstancedMesh(tuftGeo, mats.matGrassTuftInst, tuftCount);
    var cShadeGrass = new THREE.Color(0x2a4a1c);
    var cSunGrass = new THREE.Color(0x72a83c);
    for (var gi = 0; gi < tuftCount; gi++) {
      var gSide = (gi % 2 === 0) ? -1 : 1;
      var gx = gSide * (1.42 + ((gi * 37 + 11) % 140) / 140 * 3.8);
      var gz = 4.5 - ((gi * 53 + 7) % 240) / 240 * 21.8;
      var gy = getTurfElevation(gx, gz);
      dummy.position.set(gx, gy - 0.006, gz);
      dummy.rotation.set(((gi % 5) - 2) * 0.06, gi * 1.13, ((gi % 7) - 3) * 0.06);
      var gs = 0.78 + (gi % 5) * 0.18;
      dummy.scale.set(gs, gs * (0.88 + (gi % 3) * 0.12), gs);
      dummy.updateMatrix();
      tuftInst.setMatrixAt(gi, dummy.matrix);

      // 木陰側は深緑 0x2a4a1c、日向は若草 0x72a83c
      var sunMix = (Math.abs(gx) > 2.9 && Math.abs(gx) < 4.5) ? (0.15 + (gi % 4) * 0.12) : (0.55 + (gi % 5) * 0.11);
      instColorTmp.copy(cShadeGrass).lerp(cSunGrass, Math.min(1, sunMix));
      tuftInst.setColorAt(gi, instColorTmp);
    }
    tuftInst.instanceMatrix.needsUpdate = true;
    if (tuftInst.instanceColor) tuftInst.instanceColor.needsUpdate = true;
    envGroup.add(tuftInst);

    var wildFlowerGeo = createStemmedWildflowerGeometry();
    var wildFlowerCount = 95;
    var flowerInst = new THREE.InstancedMesh(wildFlowerGeo, mats.matFlowerPetalInst, wildFlowerCount);
    var wfPalette = [
      new THREE.Color(0xffe066), // 黄
      new THREE.Color(0xfffaf0), // 白
      new THREE.Color(0xff9ebb), // 桃
      new THREE.Color(0x8cd0ff)  // 空色
    ];
    for (var wfi = 0; wfi < wildFlowerCount; wfi++) {
      var wfSide = (wfi % 2 === 0) ? -1 : 1;
      var wfx = wfSide * (1.48 + ((wfi * 29 + 5) % 100) / 100 * 2.3);
      var wfz = 4.1 - ((wfi * 47 + 13) % 190) / 190 * 20.4;
      var wfy = getTurfElevation(wfx, wfz);
      dummy.position.set(wfx, wfy - 0.004, wfz);
      dummy.rotation.set(0, wfi * 0.85, 0);
      var wfs = 0.84 + (wfi % 4) * 0.14;
      dummy.scale.set(wfs, wfs, wfs);
      dummy.updateMatrix();
      flowerInst.setMatrixAt(wfi, dummy.matrix);
      flowerInst.setColorAt(wfi, wfPalette[wfi % 4]);
    }
    flowerInst.instanceMatrix.needsUpdate = true;
    if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
    envGroup.add(flowerInst);

    var pebbleGeo = createDeformedPebbleGeometry(0.042, 3);
    var roadPebbleCount = 90;
    var pebbleInst = new THREE.InstancedMesh(pebbleGeo, mats.matRoadsidePebbleInst, roadPebbleCount);
    for (var rpi = 0; rpi < roadPebbleCount; rpi++) {
      var rpSide = (rpi % 2 === 0) ? -1 : 1;
      var rpx = rpSide * (1.39 + ((rpi * 37) % 100) / 100 * 0.95);
      var rpz = 4.3 - ((rpi * 61) % 190) / 190 * 19.6;
      var rpy = getTurfElevation(rpx, rpz);
      dummy.position.set(rpx, rpy + 0.010, rpz);
      dummy.rotation.set(0, rpi * 0.7, 0);
      dummy.scale.set(0.85 + (rpi % 3) * 0.24, 0.85, 0.80 + (rpi % 2) * 0.25);
      dummy.updateMatrix();
      pebbleInst.setMatrixAt(rpi, dummy.matrix);
      pebbleInst.setColorAt(rpi, stoneColorFamilies[rpi % 5]);
    }
    pebbleInst.instanceMatrix.needsUpdate = true;
    if (pebbleInst.instanceColor) pebbleInst.instanceColor.needsUpdate = true;
    envGroup.add(pebbleInst);

    // -------------------------------------------------------------------------
    // 9. 石台座付き六角鍛鉄街灯（8基: 内部真鍮バーナー＋1基おき吊り花鉢）と 16本の麻ロープ付きガーランド旗
    // -------------------------------------------------------------------------
    var lanterns = [];

    // 街灯共有パーツジオメトリ（すべて単調増加Yプロファイル厳守）
    var plinthStoneGeo = getBeveledStoneGeometry(0.28, 0.28, 0.22);
    var poleColumnGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.115, 0.20),
      new THREE.Vector2(0.095, 0.28),
      new THREE.Vector2(0.068, 0.42),
      new THREE.Vector2(0.052, 0.72),
      new THREE.Vector2(0.044, 1.28),
      new THREE.Vector2(0.062, 1.33),
      new THREE.Vector2(0.046, 1.38)
    ], 20);

    var hoodBellGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.135, 0.000),
      new THREE.Vector2(0.118, 0.022),
      new THREE.Vector2(0.072, 0.068),
      new THREE.Vector2(0.028, 0.105),
      new THREE.Vector2(0.012, 0.125)
    ], 6);

    var finialBrassGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.022, 0.000),
      new THREE.Vector2(0.032, 0.022),
      new THREE.Vector2(0.014, 0.052),
      new THREE.Vector2(0.003, 0.075)
    ], 12);

    var burnerBrassGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.028, 0.000),
      new THREE.Vector2(0.018, 0.026),
      new THREE.Vector2(0.024, 0.058),
      new THREE.Vector2(0.012, 0.086)
    ], 12);

    // 六角テーパーガラス（上下オープンにして内部バーナーをくっきり透過）
    var hexGlassGeo = new THREE.CylinderGeometry(0.108, 0.076, 0.20, 6, 1, true);

    // 6本の細い鍛鉄リブを持つ六角ランタン籠
    var cageParts = [];
    var botRing = new THREE.CylinderGeometry(0.082, 0.076, 0.024, 6);
    botRing.translate(0, -0.105, 0);
    cageParts.push(botRing);
    var topRing = new THREE.CylinderGeometry(0.116, 0.110, 0.020, 6);
    topRing.translate(0, 0.102, 0);
    cageParts.push(topRing);
    for (var rb = 0; rb < 6; rb++) {
      // CylinderGeometry(seg=6)の頂点角に正確に一致させる
      var ra2 = (rb / 6) * Math.PI * 2 + Math.PI * 0.5;
      var ribCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(ra2) * 0.078, -0.105, Math.sin(ra2) * 0.078),
        new THREE.Vector3(Math.cos(ra2) * 0.110,  0.102, Math.sin(ra2) * 0.110)
      ]);
      cageParts.push(new THREE.TubeGeometry(ribCurve, 2, 0.0055, 5, false));
    }
    var hoodClone = hoodBellGeo.clone();
    hoodClone.rotateY(Math.PI * 0.5);
    hoodClone.translate(0, 0.110, 0);
    cageParts.push(hoodClone);
    var lanternCageGeo = mergeGeometries(cageParts, false);

    for (var s2 = 0; s2 < gameState.sections.length; s2++) {
      var sec = gameState.sections[s2];
      var lSide = (s2 % 2 === 0) ? 1 : -1;
      var lx = lSide * 1.48;
      var lz = sec.centerZ - 0.55;
      var ly = getTurfElevation(lx, lz);

      var lGroup = new THREE.Group();
      lGroup.position.set(lx, ly, lz);

      // 面取り石造台座
      var plinthM = new THREE.Mesh(plinthStoneGeo, mats.matMasonryStoneMesh);
      plinthM.position.y = 0.11;
      plinthM.castShadow = true;
      plinthM.receiveShadow = true;
      lGroup.add(plinthM);

      // S字唐草スクロール腕木2本＋鋳鉄柱＋六角ランタン籠
      var armUpper = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 1.32, 0),
        new THREE.Vector3(-lSide * 0.14, 1.50, 0),
        new THREE.Vector3(-lSide * 0.30, 1.46, 0),
        new THREE.Vector3(-lSide * 0.32, 1.39, 0)
      ]);
      var armScroll = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 1.12, 0),
        new THREE.Vector3(-lSide * 0.15, 1.24, 0),
        new THREE.Vector3(-lSide * 0.22, 1.40, 0),
        new THREE.Vector3(-lSide * 0.16, 1.43, 0)
      ]);
      var ironParts = [
        poleColumnGeo.clone(),
        new THREE.TubeGeometry(armUpper, 14, 0.018, 8, false),
        new THREE.TubeGeometry(armScroll, 12, 0.011, 6, false)
      ];
      var cageClone = lanternCageGeo.clone();
      cageClone.translate(-lSide * 0.32, 1.26, 0);
      ironParts.push(cageClone);

      // 1基おきに反対側へ小さな吊り花鉢アームを出す
      if (s2 % 2 === 0) {
        var basketArm = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 1.16, 0),
          new THREE.Vector3(lSide * 0.12, 1.24, 0),
          new THREE.Vector3(lSide * 0.20, 1.18, 0)
        ]);
        ironParts.push(new THREE.TubeGeometry(basketArm, 8, 0.010, 6, false));

        var lBasket = createHangingFlowerBasketGroup(mats, s2 + 1);
        lBasket.position.set(lSide * 0.20, 1.18, 0);
        lBasket.scale.setScalar(0.82);
        lGroup.add(lBasket);
      }

      var lanternIronMesh = new THREE.Mesh(mergeGeometries(ironParts, false), mats.matWroughtIronMesh);
      lanternIronMesh.castShadow = true;
      lanternIronMesh.receiveShadow = true;
      lGroup.add(lanternIronMesh);

      // 真鍮宝珠フィニアル＋内部真鍮バーナー芯
      var finClone = finialBrassGeo.clone();
      finClone.translate(-lSide * 0.32, 1.495, 0);
      var burnClone = burnerBrassGeo.clone();
      burnClone.translate(-lSide * 0.32, 1.165, 0);
      var lanternBrassMesh = new THREE.Mesh(mergeGeometries([finClone, burnClone], false), mats.matBronzeMetalMesh);
      lGroup.add(lanternBrassMesh);

      // 透明六角ガラス（点灯前は opacity 0.46 で内部バーナーを透かし、開通時は暖色発光）
      var globe = new THREE.Mesh(hexGlassGeo, mats.matLanternGlassUnlitMesh);
      globe.position.set(-lSide * 0.32, 1.26, 0);
      globe.renderOrder = 2;
      lGroup.add(globe);

      var lAO = createContactAOMesh(mats.matContactAOMesh, 0.50, 0.50, 0.004);
      lGroup.add(lAO);

      var pointLight = new THREE.PointLight(0xffb44c, 0.0, 4.4, 2);
      pointLight.position.set(-lSide * 0.32, 1.25, 0);
      lGroup.add(pointLight);

      envGroup.add(lGroup);
      lanterns.push({
        sectionIndex: s2,
        group: lGroup,
        globe: globe,
        pointLight: pointLight,
        litProgress: 0
      });
    }

    // 16本のたるんだ麻ロープ（街灯柱・境界支柱間に実際に架け渡し、その軌道に沿って64枚の三角旗を吊るす）
    var flagShape = new THREE.Shape();
    flagShape.moveTo(-0.078, 0);
    flagShape.lineTo(0.078, 0);
    flagShape.lineTo(0, -0.185);
    flagShape.closePath();
    var flagGeo = new THREE.ExtrudeGeometry(flagShape, {
      depth: 0.006,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.0025,
      bevelThickness: 0.0025
    });

    var ropeGeos = [];
    var flagRecords = [];
    var buntingColors = [
      new THREE.Color(0xa6261b), // 深紅
      new THREE.Color(0xd98a1e), // 琥珀
      new THREE.Color(0xf2e4c9), // 生成り
      new THREE.Color(0x224c87)  // 群青
    ];

    for (var gsIdx = 0; gsIdx < 8; gsIdx++) {
      var zSecCenter = -gsIdx * 1.80;
      var zA = zSecCenter + 0.90;
      var zB = zSecCenter - 0.90;
      var lanternSideHere = (gsIdx % 2 === 0) ? 1 : -1;

      for (var sideF = -1; sideF <= 1; sideF += 2) {
        var p0, p2;
        if (sideF === lanternSideHere) {
          // この区画の街灯柱(x=±1.48, y=1.08, z=zSecCenter-0.55)と手前の木柵支柱(x=±2.56, y=0.52, z=zA)の間に斜めに架け渡す
          p0 = new THREE.Vector3(sideF * 2.54, getTurfElevation(sideF * 2.54, zA) + 0.50, zA);
          p2 = new THREE.Vector3(sideF * 1.50, getTurfElevation(sideF * 1.50, zSecCenter - 0.55) + 1.04, zSecCenter - 0.55);
        } else {
          // 反対側は境界柵・石垣沿いの支柱間に緩やかに懸垂架線する
          var endPostGeo = getBeveledStoneGeometry(0.055, 0.055, 0.62).clone();
          endPostGeo.translate(sideF * 2.54, getTurfElevation(sideF * 2.54, zA) + 0.31, zA);
          ropeGeos.push(endPostGeo);
          p0 = new THREE.Vector3(sideF * 2.54, getTurfElevation(sideF * 2.54, zA) + 0.58, zA);
          p2 = new THREE.Vector3(sideF * 2.54, getTurfElevation(sideF * 2.54, zB) + 0.58, zB);
        }

        var pMid = new THREE.Vector3(
          (p0.x + p2.x) * 0.5,
          (p0.y + p2.y) * 0.5 - 0.115, // 自重による懸垂たるみ
          (p0.z + p2.z) * 0.5
        );
        var ropeCurve = new THREE.CatmullRomCurve3([p0, pMid, p2]);
        ropeGeos.push(new THREE.TubeGeometry(ropeCurve, 20, 0.007, 6, false));

        // ロープ曲線上の4点に三角旗を正確に吊り下げる（宙に浮く旗ゼロ！）
        for (var fk = 0; fk < 4; fk++) {
          var tSample = 0.18 + fk * 0.215;
          var pt = ropeCurve.getPoint(tSample);
          var tan = ropeCurve.getTangent(tSample);
          var yawAlongRope = Math.atan2(tan.x, tan.z) + Math.PI * 0.5;
          flagRecords.push({
            sectionIndex: gsIdx,
            x: pt.x,
            y: pt.y - 0.006,
            z: pt.z,
            side: sideF,
            yaw: yawAlongRope,
            phase: fk * 0.95 + gsIdx * 0.8,
            colorIdx: (gsIdx + fk + (sideF > 0 ? 2 : 0)) % 4
          });
        }
      }
    }

    var garlandRopeMesh = new THREE.Mesh(mergeGeometries(ropeGeos, false), mats.matHempRopeMesh);
    garlandRopeMesh.castShadow = true;
    envGroup.add(garlandRopeMesh);

    var flagInst = new THREE.InstancedMesh(flagGeo, mats.matClothBuntingInst, flagRecords.length);
    flagInst.castShadow = true;
    for (var flIdx = 0; flIdx < flagRecords.length; flIdx++) {
      flagInst.setColorAt(flIdx, buntingColors[flagRecords[flIdx].colorIdx]);
    }
    if (flagInst.instanceColor) flagInst.instanceColor.needsUpdate = true;
    envGroup.add(flagInst);

    // -------------------------------------------------------------------------
    // 10. 街並みコテージ4棟・歓迎石アーチ門・円形噴水広場・マルシェ屋台2棟・遠景3層山並みを構築
    // -------------------------------------------------------------------------
    buildDestinationPlaza(envGroup, mats, cobbleVariants, dummy);

    return {
      envGroup: envGroup,
      lanterns: lanterns,
      flagInst: flagInst,
      flagRecords: flagRecords
    };
  }

  /**
   * 主役の「花積みの木製荷車」精密造形（全高 0.70m <= 0.72m）
   * 5枚底板・前後板＆6支柱スラット枠・鍛鉄コーナー金具＆リベット＆車軸・8本スポーク鍛鉄タイヤ車輪・
   * 4本曲げ木アーチ骨＆カテナリーたるみ＋5連波型スカラップ帆布幌・2花箱＆3鉢に18輪の多弁立体花と24枚の葉・4輪独立接地影
   */
  function createFlowerCartGroup(mats) {
    var cart = new THREE.Group();

    var woodParts = [];
    var ironParts = [];
    var brassParts = [];

    // 1. 5枚の独立した面取り木製底板（幅 0.122m × 長さ 0.84m × 厚み 0.034m、板間 4mm 隙間、y = 0.22m）
    var plankGeo = getBeveledStoneGeometry(0.122, 0.84, 0.034);
    for (var p = 0; p < 5; p++) {
      var px = (p - 2) * 0.126; // 0.122 + 0.004 = 0.126 -> 全幅 0.626m
      var pl = plankGeo.clone();
      pl.translate(px, 0.220, 0);
      woodParts.push(pl);
    }

    // 荷台下の前後木製車軸受け（ボルスター）2本
    var bolsterGeo = getBeveledStoneGeometry(0.64, 0.056, 0.052);
    var bolF = bolsterGeo.clone(); bolF.translate(0, 0.178, -0.26);
    var bolR = bolsterGeo.clone(); bolR.translate(0, 0.178,  0.26);
    woodParts.push(bolF, bolR);

    // 貫通丸鋼車軸 2本
    var axleBase = new THREE.CylinderGeometry(0.015, 0.015, 0.75, 12);
    axleBase.rotateZ(Math.PI * 0.5);
    var axF = axleBase.clone(); axF.translate(0, 0.142, -0.26);
    var axR = axleBase.clone(); axR.translate(0, 0.142,  0.26);
    ironParts.push(axF, axR);

    // 四隅＋中央の角柱支柱 6本 (0.038 x 0.038 x 0.20m)
    var postGeo = getBeveledStoneGeometry(0.038, 0.038, 0.205);
    var postZs = [-0.395, 0.0, 0.395];
    for (var pzIdx = 0; pzIdx < postZs.length; pzIdx++) {
      for (var ps = -1; ps <= 1; ps += 2) {
        var pst = postGeo.clone();
        pst.translate(ps * 0.305, 0.315, postZs[pzIdx]);
        woodParts.push(pst);
      }
    }

    // 左右2段の横桟スラット板
    var sideSlatGeo = getBeveledStoneGeometry(0.024, 0.82, 0.042);
    var railYs = [0.282, 0.362];
    for (var ryI = 0; ryI < 2; ryI++) {
      for (var ss = -1; ss <= 1; ss += 2) {
        var sl = sideSlatGeo.clone();
        sl.translate(ss * 0.305, railYs[ryI], 0);
        woodParts.push(sl);
      }
    }

    // 前板（ヘッドボード）と後部テールゲート（各2段木板）
    var endSlatGeo = getBeveledStoneGeometry(0.58, 0.024, 0.044);
    for (var eyI = 0; eyI < 2; eyI++) {
      var frontBoard = endSlatGeo.clone();
      frontBoard.translate(0, railYs[eyI], -0.402);
      var rearGate = endSlatGeo.clone();
      rearGate.translate(0, railYs[eyI],  0.402);
      woodParts.push(frontBoard, rearGate);
    }

    // 荷台四隅のL字型黒鍛鉄コーナーバンド金具（8個）＋立体リベット頭（16個）
    var rivetBase = new THREE.SphereGeometry(0.0068, 8, 6);
    var cornerSigns = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    for (var csI = 0; csI < 4; csI++) {
      var sx = cornerSigns[csI][0], sz = cornerSigns[csI][1];
      var cx = sx * 0.312, cz = sz * 0.402;
      for (var band = 0; band < 2; band++) {
        var by = railYs[band];
        var armX = new THREE.BoxGeometry(0.085, 0.026, 0.007);
        armX.translate(cx - sx * 0.036, by, cz + sz * 0.014);
        var armZ = new THREE.BoxGeometry(0.007, 0.026, 0.085);
        armZ.translate(cx + sx * 0.014, by, cz - sz * 0.036);
        ironParts.push(armX, armZ);

        var rv1 = rivetBase.clone();
        rv1.translate(cx - sx * 0.058, by, cz + sz * 0.017);
        var rv2 = rivetBase.clone();
        rv2.translate(cx + sx * 0.017, by, cz - sz * 0.058);
        ironParts.push(rv1, rv2);
      }
    }

    // 後部 (+Z) の磨き真鍮押し手ハンドル＋鍛鉄受けカラー
    var handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.25, 0.33, 0.41),
      new THREE.Vector3(-0.25, 0.46, 0.56),
      new THREE.Vector3( 0.00, 0.47, 0.58),
      new THREE.Vector3( 0.25, 0.46, 0.56),
      new THREE.Vector3( 0.25, 0.33, 0.41)
    ]);
    brassParts.push(new THREE.TubeGeometry(handleCurve, 24, 0.016, 10, false));
    for (var hc = -1; hc <= 1; hc += 2) {
      var collar = new THREE.CylinderGeometry(0.023, 0.023, 0.038, 10);
      collar.rotateX(0.65);
      collar.translate(hc * 0.25, 0.34, 0.42);
      ironParts.push(collar);
    }

    // 2. 4本の曲げ木アーチ幌骨 (y = 0.34m -> 頂部 0.695m <= 0.72m) ＋ 内側の3本縦木桟
    var ribZs = [-0.29, -0.097, 0.097, 0.29];
    for (var rbI = 0; rbI < 4; rbI++) {
      var rz = ribZs[rbI];
      var ribPts = [];
      for (var st = 0; st <= 10; st++) {
        var ang = (st / 10) * Math.PI; // 0..PI (右 +x -> 頂部 -> 左 -x)
        var rx = Math.cos(ang) * 0.308;
        var ry = 0.430 + Math.sin(ang) * 0.262;
        ribPts.push(new THREE.Vector3(rx, ry, rz));
      }
      var standR = new THREE.CylinderGeometry(0.011, 0.012, 0.10, 8);
      standR.translate(0.305, 0.385, rz);
      var standL = new THREE.CylinderGeometry(0.011, 0.012, 0.10, 8);
      standL.translate(-0.305, 0.385, rz);
      woodParts.push(standR, standL, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribPts), 20, 0.011, 8, false));
    }
    var purlinAngles = [Math.PI * 0.25, Math.PI * 0.50, Math.PI * 0.75];
    for (var pa = 0; pa < 3; pa++) {
      var pAng = purlinAngles[pa];
      var purlin = new THREE.CylinderGeometry(0.008, 0.008, 0.60, 8);
      purlin.rotateX(Math.PI * 0.5);
      purlin.translate(Math.cos(pAng) * 0.298, 0.430 + Math.sin(pAng) * 0.254, 0);
      woodParts.push(purlin);
    }

    // 3. 厚み 7mm・3スパンのカテナリーたるみ＆左右5連波型スカラップ垂れ幕付きの布幌メッシュ (分割 36 x 16)
    function buildSaggedScallopedCanopyGeometry() {
      var segU = 36; // アーチ周方向 (+スカラップ両端)
      var segV = 18; // 前後長方向 z ∈ [-0.30, +0.30] (3スパン)
      var zMin = -0.30, zMax = 0.30;
      var thickness = 0.007;

      function evalSurface(iu, iv, offsetN) {
        var v = iv / segV; // 0..1
        var z = zMin + (zMax - zMin) * v;

        // 3スパンごとのカテナリー懸垂たるみ (骨位置 v = 0, 1/3, 2/3, 1 でたるみ 0、スパン中央で 1.45cm 沈む)
        var spanLocal = (v * 3.0) % 1.0;
        var sag = Math.sin(spanLocal * Math.PI) * 0.0145;

        // iu = 0..4: 右スカラップ垂れ幕, iu = 4..32: アーチ本体, iu = 32..36: 左スカラップ垂れ幕
        // 5連の丸い波型スカラップ下端丈 (最大 0.060m)
        var lobeLocal = (v * 5.0) % 1.0;
        var scallopDrop = 0.022 + Math.sin(lobeLocal * Math.PI) * 0.038;

        var x, y, nx, ny;
        if (iu < 4) {
          var tR = (4 - iu) / 4; // 0 (軒先) -> 1 (垂れ下端)
          x = 0.316 + offsetN + tR * 0.006;
          y = 0.436 - tR * scallopDrop;
          nx = 1.0; ny = 0.08;
        } else if (iu > 32) {
          var tL = (iu - 32) / 4; // 0 (軒先) -> 1 (垂れ下端)
          x = -0.316 - offsetN - tL * 0.006;
          y = 0.436 - tL * scallopDrop;
          nx = -1.0; ny = 0.08;
        } else {
          var archT = (iu - 4) / 28; // 0 (右軒) -> 1 (左軒)
          var theta = archT * Math.PI;
          var rX = 0.316 + offsetN - sag * 0.25;
          var rY = 0.268 + offsetN - sag;
          x = Math.cos(theta) * rX;
          y = 0.436 + Math.sin(theta) * rY;
          nx = Math.cos(theta);
          ny = Math.sin(theta);
        }
        var nLen = Math.hypot(nx, ny) || 1;
        return { x: x, y: y, z: z, nx: nx / nLen, ny: ny / nLen, u: iu / segU, v: v };
      }

      var positions = [];
      var normals = [];
      var uvs = [];
      var indices = [];

      // 外面シェル + 内面シェルを生成し外縁を縫合して実厚み 7mm を持たせる
      var stride = segV + 1;
      var shellVertCount = (segU + 1) * (segV + 1);

      for (var shell = 0; shell < 2; shell++) {
        var off = (shell === 0) ? (thickness * 0.5) : (-thickness * 0.5);
        var nSign = (shell === 0) ? 1.0 : -1.0;
        for (var iu = 0; iu <= segU; iu++) {
          for (var iv = 0; iv <= segV; iv++) {
            var p = evalSurface(iu, iv, off);
            positions.push(p.x, p.y, p.z);
            normals.push(p.nx * nSign, p.ny * nSign, 0);
            uvs.push(p.u, p.v);
          }
        }
      }

      for (var iu2 = 0; iu2 < segU; iu2++) {
        for (var iv2 = 0; iv2 < segV; iv2++) {
          var a = iu2 * stride + iv2;
          var b = (iu2 + 1) * stride + iv2;
          var c = (iu2 + 1) * stride + (iv2 + 1);
          var d = iu2 * stride + (iv2 + 1);
          // 外面
          indices.push(a, d, b, b, d, c);
          // 内面（逆向き）
          var ao = a + shellVertCount, bo = b + shellVertCount, co = c + shellVertCount, do2 = d + shellVertCount;
          indices.push(ao, bo, do2, bo, co, do2);
        }
      }

      // 前後アーチ縁の厚みキャップ縫合
      for (var iu3 = 0; iu3 < segU; iu3++) {
        var f0 = iu3 * stride, f1 = (iu3 + 1) * stride;
        var f0i = f0 + shellVertCount, f1i = f1 + shellVertCount;
        indices.push(f0, f1, f0i, f1, f1i, f0i);

        var b0 = iu3 * stride + segV, b1 = (iu3 + 1) * stride + segV;
        var b0i = b0 + shellVertCount, b1i = b1 + shellVertCount;
        indices.push(b0, b0i, b1, b1, b0i, b1i);
      }

      var cGeo = new THREE.BufferGeometry();
      cGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      cGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      cGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      cGeo.setIndex(indices);
      cGeo.computeVertexNormals();
      return cGeo;
    }

    var canopyMesh = new THREE.Mesh(buildSaggedScallopedCanopyGeometry(), mats.matClothCanopyMesh);
    canopyMesh.castShadow = true;
    canopyMesh.receiveShadow = true;
    cart.add(canopyMesh);

    // 4. 荷台内の木製フラワーボックス2箱＋テラコッタ植木鉢3鉢＋計18輪の多弁立体花＋24枚の反り返り葉（球体ゼロ）
    var boxF = getBeveledStoneGeometry(0.48, 0.20, 0.12).clone();
    boxF.translate(0, 0.295, -0.25);
    var boxM = getBeveledStoneGeometry(0.46, 0.19, 0.12).clone();
    boxM.translate(0, 0.295, -0.02);
    woodParts.push(boxF, boxM);

    var soilParts = [];
    var soilF = new THREE.BoxGeometry(0.44, 0.03, 0.16);
    soilF.translate(0, 0.34, -0.25);
    var soilM = new THREE.BoxGeometry(0.42, 0.03, 0.15);
    soilM.translate(0, 0.34, -0.02);
    soilParts.push(soilF, soilM);

    var cartPotBase = new THREE.LatheGeometry([
      new THREE.Vector2(0.010, 0.000),
      new THREE.Vector2(0.056, 0.008),
      new THREE.Vector2(0.080, 0.115),
      new THREE.Vector2(0.088, 0.132)
    ], 14);
    var potCoords = [[-0.16, 0.238, 0.22], [0.01, 0.238, 0.25], [0.17, 0.238, 0.21]];
    var potGeos = [];
    for (var ptI = 0; ptI < 3; ptI++) {
      var pc2 = cartPotBase.clone();
      pc2.translate(potCoords[ptI][0], potCoords[ptI][1], potCoords[ptI][2]);
      potGeos.push(pc2);

      var pSoil = new THREE.CylinderGeometry(0.072, 0.070, 0.02, 10);
      pSoil.translate(potCoords[ptI][0], potCoords[ptI][1] + 0.118, potCoords[ptI][2]);
      soilParts.push(pSoil);
    }
    var cartPotsMesh = new THREE.Mesh(mergeGeometries(potGeos, false), mats.matTerracottaRoofMesh);
    cartPotsMesh.castShadow = true;
    cart.add(cartPotsMesh);
    cart.add(new THREE.Mesh(mergeGeometries(soilParts, false), mats.matJointEarthMesh));

    // 18輪の立体花（深紅ローズ・山吹マリーゴールド・ラベンダー青・クリームデイジー）と24枚の濃緑葉
    var cartFlowerSpots = [
      // 前列フラワーボックス (7輪)
      [-0.19, 0.39, -0.28, 0], [-0.09, 0.42, -0.22, 1], [ 0.00, 0.43, -0.29, 3],
      [ 0.10, 0.41, -0.23, 2], [ 0.19, 0.39, -0.27, 0], [-0.14, 0.38, -0.18, 3], [ 0.15, 0.40, -0.18, 1],
      // 中列フラワーボックス (6輪)
      [-0.18, 0.40, -0.04, 2], [-0.08, 0.43,  0.02, 0], [ 0.01, 0.42, -0.05, 1],
      [ 0.10, 0.43,  0.02, 3], [ 0.18, 0.39, -0.03, 2], [-0.02, 0.40,  0.05, 0],
      // 後列テラコッタ鉢3鉢 (5輪)
      [-0.17, 0.40,  0.22, 1], [-0.13, 0.38,  0.26, 3],
      [ 0.01, 0.42,  0.25, 0],
      [ 0.16, 0.40,  0.20, 2], [ 0.19, 0.38,  0.25, 1]
    ];
    var bouquetPalette = [
      [0xc71c2c, 0xf2b01e, 7], // 深紅ローズ
      [0xed9418, 0xb84809, 7], // 山吹マリーゴールド
      [0x7d62cc, 0xf5ca36, 6], // ラベンダー青
      [0xfaf2dc, 0xe89c1c, 7]  // クリームデイジー
    ];
    var cartFlowersGeos = [];
    var cartLeavesGeos = [];

    for (var cf = 0; cf < cartFlowerSpots.length; cf++) {
      var spF = cartFlowerSpots[cf];
      var palF = bouquetPalette[spF[3]];
      var flG = createMultiPetalFlowerGeometry(palF[2], 0.054 + (cf % 3) * 0.006, palF[0], palF[1]);
      flG.rotateX((cf % 3 - 1) * 0.22);
      flG.rotateZ(((cf + 1) % 3 - 1) * 0.20);
      flG.rotateY(cf * 0.85);
      flG.translate(spF[0], spF[1], spF[2]);
      cartFlowersGeos.push(flG);
    }

    for (var clI = 0; clI < 24; clI++) {
      var anchor = cartFlowerSpots[clI % cartFlowerSpots.length];
      var lAng = clI * 1.37;
      var lfG = createCurvedLeafGeometry(0.088, 0.038, 0x4b872e, 0x1d3b11);
      lfG.rotateX(0.35);
      lfG.rotateY(lAng);
      lfG.translate(anchor[0] + Math.cos(lAng) * 0.03, anchor[1] - 0.038, anchor[2] + Math.sin(lAng) * 0.03);
      cartLeavesGeos.push(lfG);
    }

    var cartBodyWoodMesh = new THREE.Mesh(mergeGeometries(woodParts, false), mats.matWoodTimberMesh);
    cartBodyWoodMesh.castShadow = true;
    cartBodyWoodMesh.receiveShadow = true;
    cart.add(cartBodyWoodMesh);

    var cartIronMesh = new THREE.Mesh(mergeGeometries(ironParts, false), mats.matWroughtIronMesh);
    cartIronMesh.castShadow = true;
    cart.add(cartIronMesh);

    var cartBrassMesh = new THREE.Mesh(mergeGeometries(brassParts, false), mats.matBronzeMetalMesh);
    cartBrassMesh.castShadow = true;
    cart.add(cartBrassMesh);

    var bouquetLeafMesh = new THREE.Mesh(mergeGeometries(cartLeavesGeos, true), mats.matFoliageLeafMesh);
    bouquetLeafMesh.castShadow = true;
    cart.add(bouquetLeafMesh);

    var bouquetFlowerMesh = new THREE.Mesh(mergeGeometries(cartFlowersGeos, true), mats.matFlowerPetalMesh);
    bouquetFlowerMesh.castShadow = true;
    cart.add(bouquetFlowerMesh);

    // 5. 8本スポークの木製車輪（4輪: 単調増加Y木製ハブ＋真鍮ハブキャップ＆割りピン＋8本旋削スポーク＋木製リム＋中空鍛鉄タイヤ帯）
    var wheelWoodParts = [];
    // 単調増加Yプロファイル木製ハブ
    var hubGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.024, 0.000),
      new THREE.Vector2(0.038, 0.010),
      new THREE.Vector2(0.040, 0.034),
      new THREE.Vector2(0.038, 0.058),
      new THREE.Vector2(0.024, 0.068)
    ], 18);
    hubGeo.rotateZ(Math.PI * 0.5);
    hubGeo.translate(0.034, 0, 0);
    wheelWoodParts.push(hubGeo);

    // 8本の旋削木製スポーク（45°間隔放射配置）
    for (var spk = 0; spk < 8; spk++) {
      var sTheta = (spk / 8) * Math.PI * 2;
      var spoke = new THREE.CylinderGeometry(0.0095, 0.0135, 0.212, 10);
      spoke.translate(0, 0.062, 0);
      spoke.rotateX(sTheta);
      wheelWoodParts.push(spoke);
    }

    // 木製リム（フェロー）
    var felloe = new THREE.TorusGeometry(0.123, 0.016, 12, 28);
    felloe.rotateY(Math.PI * 0.5);
    wheelWoodParts.push(felloe);
    var mergedWheelWoodGeo = mergeGeometries(wheelWoodParts, false);

    // 外周の鍛鉄タイヤ帯（外径 0.142m・内径 0.133m・幅 0.038m の中空リング ExtrudeGeometry）
    var tireShape = new THREE.Shape();
    tireShape.absarc(0, 0, 0.140, 0, Math.PI * 2, false);
    var tireHole = new THREE.Path();
    tireHole.absarc(0, 0, 0.133, 0, Math.PI * 2, true);
    tireShape.holes.push(tireHole);
    var ironTireGeo = new THREE.ExtrudeGeometry(tireShape, {
      depth: 0.034,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.002,
      bevelThickness: 0.002,
      curveSegments: 28
    });
    ironTireGeo.rotateY(Math.PI * 0.5);
    ironTireGeo.translate(-0.017, 0, 0);
    applyBoxUVs(ironTireGeo, 0.04, 0.28, 0.28);

    // 真鍮ハブキャップ＆割りピン（リンチピン）
    var capGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.025, 0.000),
      new THREE.Vector2(0.022, 0.016),
      new THREE.Vector2(0.008, 0.024)
    ], 14);
    capGeo.rotateZ(-Math.PI * 0.5);
    capGeo.translate(0.034, 0, 0);
    var pinGeo = new THREE.CylinderGeometry(0.0038, 0.0038, 0.046, 8);
    pinGeo.translate(0.048, 0, 0);
    var hubBrassGeo = mergeGeometries([capGeo, pinGeo], false);

    var wheels = [];
    var wheelCoords = [
      [-0.355, 0.142, -0.26, -1],
      [ 0.355, 0.142, -0.26,  1],
      [-0.355, 0.142,  0.26, -1],
      [ 0.355, 0.142,  0.26,  1]
    ];

    for (var w = 0; w < 4; w++) {
      var wc = wheelCoords[w];
      var wg = new THREE.Group();
      wg.position.set(wc[0], wc[1], wc[2]);

      var wWood = new THREE.Mesh(mergedWheelWoodGeo, mats.matWoodTimberMesh);
      wWood.castShadow = true;
      wWood.receiveShadow = true;
      wg.add(wWood);

      var wTire = new THREE.Mesh(ironTireGeo, mats.matWroughtIronMesh);
      wTire.castShadow = true;
      wg.add(wTire);

      var wCap = new THREE.Mesh(hubBrassGeo, mats.matBronzeMetalMesh);
      wCap.scale.x = wc[3];
      wCap.castShadow = true;
      wg.add(wCap);

      cart.add(wg);
      wheels.push(wg);

      // 4輪それぞれの接地面直下に引き締まった楕円 Contact AO (0.16m x 0.30m)
      var wheelAO = createContactAOMesh(mats.matContactAOMesh, 0.16, 0.30, 0.0035);
      wheelAO.position.x = wc[0];
      wheelAO.position.z = wc[2];
      cart.add(wheelAO);
    }

    // 車体中央下の柔らかい大判バウンス影 (0.78m x 0.98m, opacity: 0.48)
    var underBodyAO = createContactAOMesh(mats.matContactAOMesh, 0.78, 0.98, 0.0025, 0.48);
    cart.add(underBodyAO);

    return { group: cart, wheels: wheels };
  }

  /**
   * 第3段階のコミカルで丸っこいおもちゃ風の虫メッシュ生成（クリアコート甲殻＋光沢目玉＋接地AO）
   */
  function createComicalBugMesh(species, mats) {
    var radius = (species === 'ROLYPOLY') ? 0.040 : 0.035;
    var group = new THREE.Group();

    var bodyGeo = new THREE.SphereGeometry(radius, 26, 20);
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

    var bugAO = createContactAOMesh(mats.matContactAOMesh, radius * 2.6, radius * 2.7, 0.002);
    group.add(bugAO);

    return group;
  }

  root.DekobokoGeometry = {
    getBeveledStoneGeometry: getBeveledStoneGeometry,
    getWeatheredOldStoneGeometry: getWeatheredOldStoneGeometry,
    addOldStoneClingingMoss: addOldStoneClingingMoss,
    createSocketCavityGroup: createSocketCavityGroup,
    createContactAOMesh: createContactAOMesh,
    createSkyGradientDome: createSkyGradientDome,
    getTurfElevation: getTurfElevation,
    createTargetFlowerCluster: createTargetFlowerCluster,
    createSinglePetalGeometry: createSinglePetalGeometry,
    createDeformedPebbleGeometry: createDeformedPebbleGeometry,
    buildStreetEnvironment: buildStreetEnvironment,
    createFlowerCartGroup: createFlowerCartGroup,
    createComicalBugMesh: createComicalBugMesh
  };
})(typeof window !== 'undefined' ? window : globalThis);
