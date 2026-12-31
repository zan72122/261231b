(function (global) {
  'use strict';

  /**
   * 主役・先生8人・終端舞台小道具の高密度3Dメッシュ構築モジュール
   * - 素の直方体・素の球・素の円柱が輪郭に出る箇所をゼロにし、
   *   単調増加Y回転体(LatheGeometry)・面取り押し出し(ExtrudeGeometry)・
   *   先細りチューブ(Tapered Tube)・有機頂点スカルプトで構成する。
   * - 文字・数字・記号の刻印は一切行わない。
   */

  // 単調増加Yプロファイルによる外向き法線カプセル回転体 (Three.js r128互換: Y厳密単調増加)
  function createCapsuleLatheGeometry(rBottom, rTop, cylinderLen, radialSegs) {
    var pts = [];
    var capSteps = 7;
    var halfL = cylinderLen * 0.5;
    var prevY = -1e9;

    for (var i = 0; i <= capSteps; i++) {
      var a = -Math.PI * 0.5 + (i / capSteps) * (Math.PI * 0.5);
      var py = -halfL + Math.sin(a) * rBottom;
      if (py <= prevY) py = prevY + 0.00005;
      prevY = py;
      pts.push(new THREE.Vector2(Math.max(0.0002, Math.cos(a) * rBottom), py));
    }
    for (var j = 0; j <= capSteps; j++) {
      var b = (j / capSteps) * (Math.PI * 0.5);
      var qy = halfL + Math.sin(b) * rTop;
      if (qy <= prevY) qy = prevY + 0.00005;
      prevY = qy;
      pts.push(new THREE.Vector2(Math.max(0.0002, Math.cos(b) * rTop), qy));
    }
    var geo = new THREE.LatheGeometry(pts, radialSegs || 22);
    geo.computeVertexNormals();
    return geo;
  }

  // ExtrudeGeometry 等のUVをボックス投影または平面正規化
  function normalizeBoxUVs(geo, scale, mode) {
    geo.computeBoundingBox();
    var bb = geo.boundingBox;
    var pos = geo.attributes.position;
    var norm = geo.attributes.normal;
    var uv = geo.attributes.uv;
    if (!pos || !norm || !uv || !bb) return;

    var spanX = Math.max(0.001, bb.max.x - bb.min.x);
    var spanY = Math.max(0.001, bb.max.y - bb.min.y);
    var spanZ = Math.max(0.001, bb.max.z - bb.min.z);
    var s = scale || 1.0;

    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i);
      var y = pos.getY(i);
      var z = pos.getZ(i);
      var nx = Math.abs(norm.getX(i));
      var ny = Math.abs(norm.getY(i));
      var nz = Math.abs(norm.getZ(i));

      if (mode === 'planarXY') {
        // ランドセルかぶせ・革パネル用: 正面外周を [0..1] に正規化して18px内側ステッチを外周に沿わせる
        uv.setXY(i, (x - bb.min.x) / spanX, (y - bb.min.y) / spanY);
      } else if (mode === 'wainscotZY') {
        // 腰壁羽目板用: Z方向を横(16枚羽目板)、Y方向を縦(上下24px接地汚れグラデ)に正規化
        if (nx >= ny && nx >= nz) {
          uv.setXY(i, ((z - bb.min.z) / spanZ) * s, (y - bb.min.y) / spanY);
        } else if (ny >= nz) {
          uv.setXY(i, ((z - bb.min.z) / spanZ) * s, 0.5);
        } else {
          uv.setXY(i, (x - bb.min.x) / spanX * 0.1, (y - bb.min.y) / spanY);
        }
      } else {
        if (nz >= nx && nz >= ny) {
          uv.setXY(i, x * s + 0.5, y * s + 0.5);
        } else if (nx >= ny) {
          uv.setXY(i, z * s + 0.5, y * s + 0.5);
        } else {
          uv.setXY(i, x * s + 0.5, z * s + 0.5);
        }
      }
    }
    uv.needsUpdate = true;
  }

  // 角丸面取り立体形状 (中心原点)
  function createRoundedPanelGeometry(w, h, depth, radius, bevelSize, bevelSegs, uvMode) {
    var r = Math.min(radius || 0.04, w * 0.46, h * 0.46);
    var hw = w * 0.5;
    var hh = h * 0.5;
    var shape = new THREE.Shape();
    shape.moveTo(-hw + r, -hh);
    shape.lineTo(hw - r, -hh);
    shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
    shape.lineTo(hw, hh - r);
    shape.quadraticCurveTo(hw, hh, hw - r, hh);
    shape.lineTo(-hw + r, hh);
    shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
    shape.lineTo(-hw, -hh + r);
    shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

    var b = bevelSize !== undefined ? bevelSize : Math.min(0.025, depth * 0.25);
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.004, depth - b * 2),
      bevelEnabled: true,
      bevelSegments: bevelSegs || 3,
      steps: 1,
      bevelSize: b,
      bevelThickness: b,
      curveSegments: 8
    });
    geo.center();
    normalizeBoxUVs(geo, 1.2, uvMode);
    geo.computeVertexNormals();
    return geo;
  }

  // 先細り・偏平断面対応のカーブチューブ形状 (後頭部の立体毛束・ランドセルS字肩ベルト用)
  function createTaperedTubeGeometry(curve, tubularSegs, rStart, rEnd, radialSegs, normalFlatten, bulgeMid) {
    var tSegs = tubularSegs || 14;
    var rSegs = radialSegs || 10;
    var flatN = normalFlatten || 1.0;
    var bulge = bulgeMid || 0.0;

    var frames = curve.computeFrenetFrames(tSegs, false);
    var positions = [];
    var uvs = [];
    var indices = [];

    for (var i = 0; i <= tSegs; i++) {
      var u = i / tSegs;
      var pt = curve.getPointAt(u);
      var N = frames.normals[i];
      var B = frames.binormals[i];

      // 根元・先端を丸く閉じつつ中間がふっくら先細る半径関数
      var rootCap = (u < 0.08) ? Math.sin((u / 0.08) * Math.PI * 0.5) : 1.0;
      var tipTaper = (u > 0.88) ? Math.cos(((u - 0.88) / 0.12) * Math.PI * 0.5) : 1.0;
      var midSwell = 1.0 + bulge * Math.sin(u * Math.PI);
      var rad = Math.max(0.0005, (rStart + (rEnd - rStart) * u) * midSwell * rootCap * Math.max(0.06, tipTaper));

      for (var j = 0; j <= rSegs; j++) {
        var v = j / rSegs;
        var theta = v * Math.PI * 2.0;
        var cosT = Math.cos(theta) * rad * flatN;
        var sinT = Math.sin(theta) * rad;

        positions.push(
          pt.x + N.x * cosT + B.x * sinT,
          pt.y + N.y * cosT + B.y * sinT,
          pt.z + N.z * cosT + B.z * sinT
        );
        uvs.push(v, u);
      }
    }

    var stride = rSegs + 1;
    for (var ti = 0; ti < tSegs; ti++) {
      for (var rj = 0; rj < rSegs; rj++) {
        var a = ti * stride + rj;
        var b = (ti + 1) * stride + rj;
        var c = (ti + 1) * stride + (rj + 1);
        var d = ti * stride + (rj + 1);
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // ランドセルの窓枠付きアーチかぶせフラップ (Shape.holes で中央角丸ショーケース窓をくり抜いた面取り押し出し)
  function createRandoseruWindowedFlapGeometry(outerW, outerH, holeW, holeH, depth, bevelSize) {
    var hw = outerW * 0.5;
    var hh = outerH * 0.5;
    var topR = Math.min(0.075, hw * 0.45);
    var botR = Math.min(0.115, hw * 0.55); // ランドセルらしい下部アーチ丸み

    var shape = new THREE.Shape();
    shape.moveTo(-hw + botR, -hh);
    shape.lineTo(hw - botR, -hh);
    shape.quadraticCurveTo(hw, -hh, hw, -hh + botR);
    shape.lineTo(hw, hh - topR);
    shape.quadraticCurveTo(hw, hh, hw - topR, hh);
    shape.lineTo(-hw + topR, hh);
    shape.quadraticCurveTo(-hw, hh, -hw, hh - topR);
    shape.lineTo(-hw, -hh + botR);
    shape.quadraticCurveTo(-hw, -hh, -hw + botR, -hh);

    // 中央くり抜き窓 (下部錠前スペースを残すため少し上寄せ yOffset = +0.022)
    var yOff = 0.022;
    var khw = holeW * 0.5;
    var khh = holeH * 0.5;
    var kr = 0.048;
    var hole = new THREE.Path();
    // 外周と逆回り(時計回り)で穴を定義
    hole.moveTo(-khw + kr, -khh + yOff);
    hole.quadraticCurveTo(-khw, -khh + yOff, -khw, -khh + kr + yOff);
    hole.lineTo(-khw, khh - kr + yOff);
    hole.quadraticCurveTo(-khw, khh + yOff, -khw + kr, khh + yOff);
    hole.lineTo(khw - kr, khh + yOff);
    hole.quadraticCurveTo(khw, khh + yOff, khw, khh - kr + yOff);
    hole.lineTo(khw, -khh + kr + yOff);
    hole.quadraticCurveTo(khw, -khh + yOff, khw - kr, -khh + yOff);
    hole.lineTo(-khw + kr, -khh + yOff);
    shape.holes.push(hole);

    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.004, depth - bevelSize * 2),
      bevelEnabled: true,
      bevelSegments: 4,
      steps: 1,
      bevelSize: bevelSize,
      bevelThickness: bevelSize,
      curveSegments: 12
    });
    geo.center();
    normalizeBoxUVs(geo, 1.0, 'planarXY');
    geo.computeVertexNormals();
    return geo;
  }

  // 微曲面クリアショーケースドーム窓 (0.36 x 0.40 x 0.035m)
  function createShowcaseDomeGeometry(w, h, bulgeZ) {
    var geo = createRoundedPanelGeometry(w, h, 0.016, 0.048, 0.005, 3, 'planarXY');
    var pos = geo.attributes.position;
    var hw = w * 0.5;
    var hh = h * 0.5;
    for (var i = 0; i < pos.count; i++) {
      var px = pos.getX(i);
      var py = pos.getY(i);
      var pz = pos.getZ(i);
      var nx = Math.min(1.0, Math.abs(px) / hw);
      var ny = Math.min(1.0, Math.abs(py) / hh);
      var dome = Math.cos(nx * Math.PI * 0.5) * Math.cos(ny * Math.PI * 0.5) * bulgeZ;
      pos.setZ(i, pz + dome);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // 親指＋4本指ミトン立体造形の手グループ (素の球を完全排除)
  function createSculptedHandGroup(skinMat, side, scale) {
    var handGroup = new THREE.Group();
    var s = scale || 1.0;

    // 手のひら楕円体 (18x14分割)
    var palmGeo = new THREE.SphereGeometry(0.048 * s, 18, 14);
    palmGeo.scale(0.96, 1.08, 0.58);
    var palm = new THREE.Mesh(palmGeo, skinMat);
    palm.castShadow = true;
    handGroup.add(palm);

    // 4本指の面取りミトン造形＋指溝ディテール
    var fingers = new THREE.Mesh(
      createRoundedPanelGeometry(0.072 * s, 0.056 * s, 0.036 * s, 0.018 * s, 0.008 * s, 3),
      skinMat
    );
    fingers.position.set(0, -0.034 * s, -0.004 * s);
    fingers.rotation.x = 0.16;
    fingers.castShadow = true;
    handGroup.add(fingers);

    // 親指カプセル
    var thumb = new THREE.Mesh(
      createCapsuleLatheGeometry(0.015 * s, 0.013 * s, 0.034 * s, 12),
      skinMat
    );
    thumb.position.set(-side * 0.042 * s, -0.006 * s, -0.014 * s);
    thumb.rotation.set(0.28, 0, -side * 0.62);
    thumb.castShadow = true;
    handGroup.add(thumb);

    return handGroup;
  }

  // 凹凸のある有機的な土ぼこり塊ジオメトリ
  function createOrganicDustBlobGeometry(radius, squashY, seed) {
    var geo = new THREE.SphereGeometry(radius, 18, 14);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i);
      var y = pos.getY(i);
      var z = pos.getZ(i);
      var lump = 1.0 + 0.16 * Math.sin(x * 13.0 + seed) * Math.cos(z * 11.0 - seed) +
        0.10 * Math.sin(y * 17.0 + seed * 2.1);
      pos.setXYZ(i, x * lump, y * squashY * lump, z * lump);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * 金色の単位オブジェ（文字や記号の刻印がない立体金の角帽）
   */
  var cachedMortarboardGeos = null;
  function getMortarboardGeos() {
    if (cachedMortarboardGeos) return cachedMortarboardGeos;

    var crownPts = [
      new THREE.Vector2(0.001, -0.055),
      new THREE.Vector2(0.075, -0.052),
      new THREE.Vector2(0.088, -0.015),
      new THREE.Vector2(0.092, 0.035),
      new THREE.Vector2(0.001, 0.040)
    ];
    var crownGeo = new THREE.LatheGeometry(crownPts, 20);
    var boardGeo = createRoundedPanelGeometry(0.24, 0.24, 0.024, 0.022, 0.006);
    boardGeo.rotateX(Math.PI * 0.5);

    var btnPts = [
      new THREE.Vector2(0.001, -0.016),
      new THREE.Vector2(0.022, -0.006),
      new THREE.Vector2(0.020, 0.010),
      new THREE.Vector2(0.001, 0.018)
    ];
    var buttonGeo = new THREE.LatheGeometry(btnPts, 14);

    var cordCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.055, 0),
      new THREE.Vector3(0.06, 0.052, 0.04),
      new THREE.Vector3(0.115, 0.025, 0.075),
      new THREE.Vector3(0.125, -0.045, 0.08)
    ]);
    var cordGeo = new THREE.TubeGeometry(cordCurve, 12, 0.008, 8, false);

    var tasselPts = [
      new THREE.Vector2(0.001, -0.028),
      new THREE.Vector2(0.023, -0.024),
      new THREE.Vector2(0.016, 0.008),
      new THREE.Vector2(0.007, 0.025),
      new THREE.Vector2(0.001, 0.029)
    ];
    var tasselGeo = new THREE.LatheGeometry(tasselPts, 14);

    cachedMortarboardGeos = {
      crownGeo: crownGeo,
      boardGeo: boardGeo,
      buttonGeo: buttonGeo,
      cordGeo: cordGeo,
      tasselGeo: tasselGeo
    };
    return cachedMortarboardGeos;
  }

  function createGoldenMortarboardMesh(mats, scale) {
    var g = getMortarboardGeos();
    var root = new THREE.Group();

    var crown = new THREE.Mesh(g.crownGeo, mats.goldenCreditMetal);
    crown.castShadow = true;
    root.add(crown);

    var board = new THREE.Mesh(g.boardGeo, mats.goldenCreditMetal);
    board.position.y = 0.042;
    board.rotation.y = Math.PI * 0.25;
    board.castShadow = true;
    root.add(board);

    var btn = new THREE.Mesh(g.buttonGeo, mats.goldenCreditMetal);
    btn.position.y = 0.054;
    root.add(btn);

    var cord = new THREE.Mesh(g.cordGeo, mats.crimsonAccentFabric);
    root.add(cord);

    var tassel = new THREE.Mesh(g.tasselGeo, mats.goldenCreditMetal);
    tassel.position.set(0.125, -0.062, 0.08);
    root.add(tassel);

    var s = scale || 1.0;
    root.scale.set(s, s, s);
    return root;
  }

  /**
   * 主役学生 3Dモデル構築 (視覚スケール1.26倍・後頭部立体毛束8本・ショーケース窓付き本革ランドセル)
   */
  function createStudentActor(mats) {
    var root = new THREE.Group();

    // 足元の濃い2段減衰接触影 (1.55m x 1.75m, y = 0.012m)
    var shadowGeo = new THREE.PlaneGeometry(1.55, 1.75);
    shadowGeo.rotateX(-Math.PI * 0.5);
    var contactShadow = new THREE.Mesh(shadowGeo, mats.contactShadowRadial);
    contactShadow.position.y = 0.012;
    root.add(contactShadow);

    // 論理判定半径(STUDENT_RADIUS = 0.34)を壊さず視覚存在感を1.26倍に拡大 (待機時頭頂高 約1.48m)
    var scaleGroup = new THREE.Group();
    scaleGroup.scale.setScalar(1.26);
    root.add(scaleGroup);

    var bodyPivot = new THREE.Group();
    bodyPivot.position.y = 0.55;
    scaleGroup.add(bodyPivot);

    // --- 学ラン上着トルソー (LatheGeometry 32分割 + 背中心縫い目リブ + 裾フレア&サイドスリット + 肩パイピング) ---
    var torsoPts = [
      new THREE.Vector2(0.001, -0.255),
      new THREE.Vector2(0.248, -0.248),
      new THREE.Vector2(0.252, -0.220),
      new THREE.Vector2(0.218, -0.070),
      new THREE.Vector2(0.232, 0.130),
      new THREE.Vector2(0.192, 0.248),
      new THREE.Vector2(0.130, 0.292),
      new THREE.Vector2(0.001, 0.302)
    ];
    var torsoGeo = new THREE.LatheGeometry(torsoPts, 32);
    torsoGeo.scale(1.06, 1.0, 0.84);
    torsoGeo.computeVertexNormals();
    var torsoMesh = new THREE.Mesh(torsoGeo, mats.studentNavyUniform);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    bodyPivot.add(torsoMesh);

    // 背中心の仕立て縫い目リブ & 裾玉縁リブ
    var backSeamCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.245, 0.205),
      new THREE.Vector3(0, -0.05, 0.190),
      new THREE.Vector3(0, 0.16, 0.188),
      new THREE.Vector3(0, 0.275, 0.125)
    ]);
    var backSeamRib = new THREE.Mesh(
      new THREE.TubeGeometry(backSeamCurve, 12, 0.009, 8, false),
      mats.studentNavyUniform
    );
    bodyPivot.add(backSeamRib);

    // 左右サイドスリット段差＆肩線パイピング盛り上がり
    [-1, 1].forEach(function (side) {
      var shoulderCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.115, 0.285, 0.0),
        new THREE.Vector3(side * 0.185, 0.258, 0.005),
        new THREE.Vector3(side * 0.248, 0.208, 0.01)
      ]);
      var shoulderPipe = new THREE.Mesh(
        new THREE.TubeGeometry(shoulderCurve, 8, 0.010, 8, false),
        mats.studentNavyUniform
      );
      bodyPivot.add(shoulderPipe);

      var sideVent = new THREE.Mesh(
        createRoundedPanelGeometry(0.022, 0.085, 0.14, 0.008, 0.004),
        mats.studentNavyUniform
      );
      sideVent.position.set(side * 0.252, -0.202, 0.02);
      sideVent.rotation.z = -side * 0.08;
      bodyPivot.add(sideVent);
    });

    // 詰め襟外カラー(濃紺ウール)＋白いカラー縁＋金ボタン
    var outerCollarPts = [
      new THREE.Vector2(0.115, -0.028),
      new THREE.Vector2(0.138, -0.024),
      new THREE.Vector2(0.132, 0.032),
      new THREE.Vector2(0.118, 0.036)
    ];
    var outerCollar = new THREE.Mesh(new THREE.LatheGeometry(outerCollarPts, 26), mats.studentNavyUniform);
    outerCollar.position.y = 0.295;
    bodyPivot.add(outerCollar);

    var innerCollarPts = [
      new THREE.Vector2(0.110, -0.015),
      new THREE.Vector2(0.129, -0.010),
      new THREE.Vector2(0.126, 0.044),
      new THREE.Vector2(0.108, 0.046)
    ];
    var innerCollar = new THREE.Mesh(new THREE.LatheGeometry(innerCollarPts, 26), mats.whiteShirtFabric);
    innerCollar.position.y = 0.298;
    bodyPivot.add(innerCollar);

    var btnPts = [
      new THREE.Vector2(0.001, -0.012),
      new THREE.Vector2(0.021, -0.004),
      new THREE.Vector2(0.019, 0.009),
      new THREE.Vector2(0.001, 0.015)
    ];
    var goldBtnGeo = new THREE.LatheGeometry(btnPts, 14);
    for (var b = 0; b < 4; b++) {
      var goldBtn = new THREE.Mesh(goldBtnGeo, mats.goldenCreditMetal);
      goldBtn.rotation.x = -Math.PI * 0.5;
      goldBtn.position.set(0, 0.255 - b * 0.105, -0.192);
      bodyPivot.add(goldBtn);
    }

    // --- 頭部ピボット：有機的子ども頭蓋スカルプト + 後頭部・側頭部の立体毛束8本 ---
    var headPivot = new THREE.Group();
    headPivot.position.set(0, 0.388, 0);
    bodyPivot.add(headPivot);

    var headGeo = new THREE.SphereGeometry(0.228, 32, 24);
    var hPos = headGeo.attributes.position;
    for (var hi = 0; hi < hPos.count; hi++) {
      var hx = hPos.getX(hi);
      var hy = hPos.getY(hi);
      var hz = hPos.getZ(hi);
      var ny = hy / 0.228;
      // 頬のやわらかなふくらみと顎のテーパー、後頭部の自然な奥行き
      var cheekSwell = (hz < 0 && ny < 0.05 && ny > -0.68)
        ? (1.0 + 0.075 * Math.cos((ny + 0.30) * 3.8))
        : 1.0;
      var chinTaper = (ny < -0.45) ? (1.0 - ((-0.45 - ny) * 0.18)) : 1.0;
      var craniumBack = (hz > 0 && ny > -0.25) ? 1.04 : 1.0;
      hPos.setXYZ(hi, hx * cheekSwell * chinTaper, hy, hz * craniumBack * chinTaper);
    }
    headGeo.computeVertexNormals();
    var headMesh = new THREE.Mesh(headGeo, mats.studentSkin);
    headMesh.castShadow = true;
    headPivot.add(headMesh);

    // 立体耳 (回転体楕円シェル) と丸鼻
    var earGeo = createCapsuleLatheGeometry(0.032, 0.038, 0.024, 14);
    earGeo.scale(0.65, 1.0, 0.88);
    [-1, 1].forEach(function (side) {
      var ear = new THREE.Mesh(earGeo, mats.studentSkin);
      ear.position.set(side * 0.218, -0.012, -0.01);
      ear.rotation.z = -side * 0.14;
      headPivot.add(ear);
    });

    var noseGeo = createCapsuleLatheGeometry(0.024, 0.020, 0.012, 14);
    var noseMesh = new THREE.Mesh(noseGeo, mats.studentSkin);
    noseMesh.position.set(0, -0.022, -0.222);
    noseMesh.rotation.x = Math.PI * 0.5;
    headPivot.add(noseMesh);

    // ベース頭髪スカルプトシェル (素の半球ではなく毛流れのうねりを持たせる)
    var hairBaseGeo = new THREE.SphereGeometry(0.242, 30, 22, 0, Math.PI * 2, 0, Math.PI * 0.62);
    var hbPos = hairBaseGeo.attributes.position;
    for (var bi = 0; bi < hbPos.count; bi++) {
      var bx = hbPos.getX(bi);
      var by = hbPos.getY(bi);
      var bz = hbPos.getZ(bi);
      var angH = Math.atan2(bx, bz);
      var crownRidge = 1.0 + 0.035 * Math.cos(angH * 7.0) * Math.max(0, 1.0 - Math.abs(by) * 2.5);
      var napeDrop = (bz > 0.05 && by < 0.06) ? -0.038 * (bz / 0.242) : 0.0;
      hbPos.setXYZ(bi, bx * crownRidge, by + napeDrop, bz * (bz > 0 ? 1.05 : 1.0) * crownRidge);
    }
    hairBaseGeo.computeVertexNormals();
    var hairCap = new THREE.Mesh(hairBaseGeo, mats.darkHair);
    hairCap.rotation.x = -0.14;
    hairCap.position.y = 0.024;
    hairCap.castShadow = true;
    headPivot.add(hairCap);

    // 計8本の立体毛束メッシュ (後頭部〜襟足5本 + 左右もみあげ2本 + 揺れるアホ毛1本)
    var rearStrandConfigs = [
      { ang: -0.68, tipOut: 0.048, lenDrop: -0.155, r0: 0.058, r1: 0.011 },
      { ang: -0.34, tipOut: 0.056, lenDrop: -0.175, r0: 0.066, r1: 0.012 },
      { ang: 0.00,  tipOut: 0.064, lenDrop: -0.185, r0: 0.072, r1: 0.013 },
      { ang: 0.34,  tipOut: 0.056, lenDrop: -0.175, r0: 0.066, r1: 0.012 },
      { ang: 0.68,  tipOut: 0.048, lenDrop: -0.155, r0: 0.058, r1: 0.011 }
    ];
    for (var rs = 0; rs < rearStrandConfigs.length; rs++) {
      var rc = rearStrandConfigs[rs];
      var sSin = Math.sin(rc.ang);
      var sCos = Math.cos(rc.ang);
      var rCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sSin * 0.08, 0.19, sCos * 0.13),
        new THREE.Vector3(sSin * 0.19, 0.09, sCos * 0.228),
        new THREE.Vector3(sSin * 0.215, -0.04, sCos * 0.246),
        new THREE.Vector3(sSin * (0.20 + rc.tipOut * 0.6), rc.lenDrop, sCos * (0.22 + rc.tipOut))
      ]);
      var rStrand = new THREE.Mesh(
        createTaperedTubeGeometry(rCurve, 14, rc.r0, rc.r1, 10, 0.64, 0.22),
        mats.darkHair
      );
      rStrand.castShadow = true;
      headPivot.add(rStrand);
    }

    // 左右もみあげ・サイド毛束2本
    [-1, 1].forEach(function (side) {
      var sideCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.175, 0.13, -0.06),
        new THREE.Vector3(side * 0.226, 0.03, -0.085),
        new THREE.Vector3(side * 0.218, -0.07, -0.105),
        new THREE.Vector3(side * 0.192, -0.135, -0.115)
      ]);
      var sideLock = new THREE.Mesh(
        createTaperedTubeGeometry(sideCurve, 14, 0.046, 0.010, 10, 0.62, 0.18),
        mats.darkHair
      );
      sideLock.castShadow = true;
      headPivot.add(sideLock);
    });

    // 滑走で元気よく揺れる立体アホ毛1本 (計8本目)
    var ahogeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, 0.215, 0.01),
      new THREE.Vector3(0.032, 0.285, 0.042),
      new THREE.Vector3(0.088, 0.312, 0.088),
      new THREE.Vector3(0.135, 0.292, 0.125)
    ]);
    var ahogeMesh = new THREE.Mesh(
      createTaperedTubeGeometry(ahogeCurve, 14, 0.032, 0.007, 10, 0.72, 0.20),
      mats.darkHair
    );
    ahogeMesh.castShadow = true;
    headPivot.add(ahogeMesh);

    // --- 3段階の立体表情パーツ (-Zが顔の正面) ---
    var faceGroup = new THREE.Group();
    headPivot.add(faceGroup);

    var normalEyesGroup = new THREE.Group();
    var eyeWhiteGeo = createCapsuleLatheGeometry(0.036, 0.036, 0.016, 16);
    eyeWhiteGeo.scale(1.0, 1.05, 0.55);
    var pupilGeo = createCapsuleLatheGeometry(0.022, 0.022, 0.010, 14);
    pupilGeo.scale(1.0, 1.05, 0.6);

    [-1, 1].forEach(function (side) {
      var ew = new THREE.Mesh(eyeWhiteGeo, mats.eyeWhite);
      ew.position.set(side * 0.084, 0.022, -0.204);
      normalEyesGroup.add(ew);

      var ep = new THREE.Mesh(pupilGeo, mats.darkHair);
      ep.position.set(side * 0.082, 0.022, -0.222);
      normalEyesGroup.add(ep);
    });
    faceGroup.add(normalEyesGroup);

    var smileEyesGroup = new THREE.Group();
    [-1, 1].forEach(function (side) {
      var archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.046, 0.016, -0.214),
        new THREE.Vector3(side * 0.084, 0.052, -0.220),
        new THREE.Vector3(side * 0.122, 0.016, -0.214)
      ]);
      var archMesh = new THREE.Mesh(
        new THREE.TubeGeometry(archCurve, 12, 0.012, 8, false),
        mats.darkHair
      );
      smileEyesGroup.add(archMesh);
    });
    smileEyesGroup.visible = false;
    faceGroup.add(smileEyesGroup);

    var browGeo = createCapsuleLatheGeometry(0.011, 0.011, 0.064, 10);
    browGeo.rotateZ(Math.PI * 0.5);
    var leftBrow = new THREE.Mesh(browGeo, mats.darkHair);
    leftBrow.position.set(-0.084, 0.088, -0.208);
    faceGroup.add(leftBrow);

    var rightBrow = new THREE.Mesh(browGeo, mats.darkHair);
    rightBrow.position.set(0.084, 0.088, -0.208);
    faceGroup.add(rightBrow);

    var paleMouthCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.052, -0.090, -0.208),
      new THREE.Vector3(0, -0.068, -0.216),
      new THREE.Vector3(0.052, -0.090, -0.208)
    ]);
    var paleMouth = new THREE.Mesh(
      new THREE.TubeGeometry(paleMouthCurve, 12, 0.010, 8, false),
      mats.darkHair
    );
    faceGroup.add(paleMouth);

    var seriousMouth = new THREE.Mesh(
      createCapsuleLatheGeometry(0.009, 0.009, 0.070, 10).rotateZ(Math.PI * 0.5),
      mats.darkHair
    );
    seriousMouth.position.set(0, -0.078, -0.214);
    seriousMouth.visible = false;
    faceGroup.add(seriousMouth);

    var smileMouth = new THREE.Mesh(
      new THREE.SphereGeometry(0.058, 16, 12, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55),
      mats.rosyCheek
    );
    smileMouth.scale.set(1.15, 0.85, 0.45);
    smileMouth.position.set(0, -0.062, -0.204);
    smileMouth.visible = false;
    faceGroup.add(smileMouth);

    // 青ざめ顔用の立体汗粒2個 (後方3/4アングルからも見やすい位置)
    var sweatGroup = new THREE.Group();
    var sweatPts = [
      new THREE.Vector2(0.001, -0.025),
      new THREE.Vector2(0.022, -0.012),
      new THREE.Vector2(0.012, 0.018),
      new THREE.Vector2(0.001, 0.036)
    ];
    var sweatGeo = new THREE.LatheGeometry(sweatPts, 14);
    var sw1 = new THREE.Mesh(sweatGeo, mats.eyeWhite);
    sw1.position.set(0.205, 0.085, -0.105);
    sw1.rotation.z = -0.25;
    sweatGroup.add(sw1);
    var sw2 = new THREE.Mesh(sweatGeo, mats.eyeWhite);
    sw2.position.set(-0.195, 0.050, -0.115);
    sw2.rotation.z = 0.22;
    sw2.scale.setScalar(0.84);
    sweatGroup.add(sw2);
    faceGroup.add(sweatGroup);

    var cheekGroup = new THREE.Group();
    var cheekGeo = createCapsuleLatheGeometry(0.028, 0.028, 0.014, 14);
    cheekGeo.rotateZ(Math.PI * 0.5);
    cheekGeo.scale(1.0, 0.72, 0.45);
    [-1, 1].forEach(function (side) {
      var ck = new THREE.Mesh(cheekGeo, mats.rosyCheek);
      ck.position.set(side * 0.132, -0.030, -0.198);
      cheekGroup.add(ck);
    });
    cheekGroup.visible = false;
    faceGroup.add(cheekGroup);

    // 勝ちエンディング授与用の大きな金の角帽
    var ceremonyBigCap = createGoldenMortarboardMesh(mats, 1.85);
    ceremonyBigCap.position.set(0, 0.23, 0);
    ceremonyBigCap.visible = false;
    headPivot.add(ceremonyBigCap);

    // --- 腕（袖口カフス＋親指＆4本指ミトン手）と脚（学ランズボン＋ソール縁＆赤つま先＆プルタブ付き上履き） ---
    function makeArm(side) {
      var pivot = new THREE.Group();
      pivot.position.set(side * 0.258, 0.195, 0);

      var sleeve = new THREE.Mesh(createCapsuleLatheGeometry(0.058, 0.070, 0.22, 20), mats.studentNavyUniform);
      sleeve.position.y = -0.12;
      sleeve.castShadow = true;
      pivot.add(sleeve);

      var cuffPts = [
        new THREE.Vector2(0.050, -0.018),
        new THREE.Vector2(0.059, -0.014),
        new THREE.Vector2(0.058, 0.014),
        new THREE.Vector2(0.051, 0.018)
      ];
      var cuff = new THREE.Mesh(new THREE.LatheGeometry(cuffPts, 18), mats.whiteShirtFabric);
      cuff.position.y = -0.232;
      pivot.add(cuff);

      var hand = createSculptedHandGroup(mats.studentSkin, side, 0.98);
      hand.position.y = -0.278;
      pivot.add(hand);

      return pivot;
    }

    function makeLeg(side) {
      var pivot = new THREE.Group();
      pivot.position.set(side * 0.115, -0.185, 0);

      var pants = new THREE.Mesh(createCapsuleLatheGeometry(0.068, 0.082, 0.20, 20), mats.studentNavyUniform);
      pants.position.y = -0.112;
      pants.castShadow = true;
      pivot.add(pants);

      // 立体上履き: 白甲キャンバス + 外周ゴムソール縁(高さ0.024m) + 赤つま先ゴムバンパー + かかとプルタブ
      var shoeGroup = new THREE.Group();
      shoeGroup.position.set(0, -0.238, -0.032);

      var soleRim = new THREE.Mesh(
        createRoundedPanelGeometry(0.134, 0.232, 0.024, 0.058, 0.005, 3).rotateX(Math.PI * 0.5),
        mats.uwabakiSoleRubber
      );
      soleRim.position.set(0, -0.030, -0.004);
      soleRim.castShadow = true;
      shoeGroup.add(soleRim);

      var shoeUpper = new THREE.Mesh(
        createCapsuleLatheGeometry(0.058, 0.062, 0.125, 18).rotateX(Math.PI * 0.5),
        mats.whiteShirtFabric
      );
      shoeUpper.scale.set(1.02, 0.72, 1.0);
      shoeUpper.position.y = -0.004;
      shoeUpper.castShadow = true;
      shoeGroup.add(shoeUpper);

      var instepBand = new THREE.Mesh(
        createRoundedPanelGeometry(0.112, 0.036, 0.018, 0.012, 0.004).rotateX(Math.PI * 0.42),
        mats.uwabakiRubberRed
      );
      instepBand.position.set(0, 0.032, -0.012);
      shoeGroup.add(instepBand);

      var toeBumper = new THREE.Mesh(
        createRoundedPanelGeometry(0.122, 0.068, 0.034, 0.032, 0.008).rotateX(Math.PI * 0.5),
        mats.uwabakiRubberRed
      );
      toeBumper.position.set(0, -0.016, -0.084);
      shoeGroup.add(toeBumper);

      // 背後カメラから見えるかかとの小さなプルタブループ
      var pullTab = new THREE.Mesh(
        new THREE.TorusGeometry(0.016, 0.0045, 8, 14),
        mats.uwabakiRubberRed
      );
      pullTab.position.set(0, 0.022, 0.102);
      pullTab.rotation.y = Math.PI * 0.5;
      shoeGroup.add(pullTab);

      pivot.add(shoeGroup);
      return pivot;
    }

    var leftArm = makeArm(-1);
    var rightArm = makeArm(1);
    var leftLeg = makeLeg(-1);
    var rightLeg = makeLeg(1);
    bodyPivot.add(leftArm, rightArm, leftLeg, rightLeg);

    // --- ショーケース窓付き本革クラリーノ赤ランドセル (幅0.48m × 高さ0.54m × 奥行0.21m) ---
    var backpackGroup = new THREE.Group();
    backpackGroup.position.set(0, 0.048, 0.235);
    bodyPivot.add(backpackGroup);

    // 1. 背当てクリームクッション革 (0.46 x 0.50 x 0.036m, bevelSegments: 4 + 中央縦通気溝をつくる左右ボルスター)
    var backPadBase = new THREE.Mesh(
      createRoundedPanelGeometry(0.46, 0.50, 0.022, 0.06, 0.008, 4, 'planarXY'),
      mats.randoseruCreamPad
    );
    backPadBase.position.z = -0.086;
    backPadBase.castShadow = true;
    backpackGroup.add(backPadBase);

    [-1, 1].forEach(function (side) {
      var bolster = new THREE.Mesh(
        createRoundedPanelGeometry(0.165, 0.44, 0.020, 0.045, 0.007, 4, 'planarXY'),
        mats.randoseruCreamPad
      );
      bolster.position.set(side * 0.115, 0.0, -0.095);
      backpackGroup.add(bolster);
    });

    // 2. 大マチ外枠ボックス (厚み0.032m の本革マチ壁4面) ＆ 内部濃茶キルティング内張り
    var liningPanel = new THREE.Mesh(
      createRoundedPanelGeometry(0.425, 0.475, 0.018, 0.04, 0.004, 3),
      mats.randoseruLiningDark
    );
    liningPanel.position.z = -0.066;
    backpackGroup.add(liningPanel);

    var sideGussetGeo = createRoundedPanelGeometry(0.032, 0.49, 0.155, 0.014, 0.006, 3, 'planarXY');
    [-1, 1].forEach(function (side) {
      var sWall = new THREE.Mesh(sideGussetGeo, mats.randoseruCrimsonLeather);
      sWall.position.set(side * 0.224, 0.005, 0.002);
      sWall.castShadow = true;
      sWall.receiveShadow = true;
      backpackGroup.add(sWall);

      // 大マチ側面の補強革ベルト帯
      var sideBand = new THREE.Mesh(
        createRoundedPanelGeometry(0.038, 0.068, 0.158, 0.012, 0.005, 3),
        mats.randoseruCrimsonLeather
      );
      sideBand.position.set(side * 0.226, 0.04, 0.002);
      backpackGroup.add(sideBand);
    });

    var topBottomGussetGeo = createRoundedPanelGeometry(0.475, 0.032, 0.155, 0.014, 0.006, 3, 'planarXY');
    var topGusset = new THREE.Mesh(topBottomGussetGeo, mats.randoseruCrimsonLeather);
    topGusset.position.set(0, 0.246, 0.002);
    topGusset.castShadow = true;
    backpackGroup.add(topGusset);

    var botGusset = new THREE.Mesh(topBottomGussetGeo, mats.randoseruCrimsonLeather);
    botGusset.position.set(0, -0.236, 0.002);
    botGusset.castShadow = true;
    backpackGroup.add(botGusset);

    // 3. 窓枠付きかぶせフラップ (外寸0.49 x 0.55m、中央0.35 x 0.39mくり抜き、厚み0.028m, bevelSize 0.012m, bevelSegments 4)
    var kabuseFlap = new THREE.Mesh(
      createRandoseruWindowedFlapGeometry(0.49, 0.55, 0.35, 0.39, 0.028, 0.012),
      mats.randoseruCrimsonLeather
    );
    kabuseFlap.position.set(0, -0.004, 0.088);
    kabuseFlap.castShadow = true;
    kabuseFlap.receiveShadow = true;
    backpackGroup.add(kabuseFlap);

    // かぶせ外周の立体玉縁(パイピング)チューブ
    var pipingCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.242, 0.260, 0.088),
      new THREE.Vector3(-0.245, -0.180, 0.088),
      new THREE.Vector3(-0.165, -0.275, 0.088),
      new THREE.Vector3(0.0, -0.280, 0.088),
      new THREE.Vector3(0.165, -0.275, 0.088),
      new THREE.Vector3(0.245, -0.180, 0.088),
      new THREE.Vector3(0.242, 0.260, 0.088),
      new THREE.Vector3(0.0, 0.270, 0.088)
    ], true);
    var kabusePiping = new THREE.Mesh(
      new THREE.TubeGeometry(pipingCurve, 40, 0.010, 8, true),
      mats.randoseruCrimsonLeather
    );
    backpackGroup.add(kabusePiping);

    // カバン内部の最大25個の立体単位オブジェスロット (5列 × 5段, スケール0.35)
    var backpackCreditSlots = [];
    for (var row = 0; row < 5; row++) {
      for (var col = 0; col < 5; col++) {
        var slotIdx = row * 5 + col;
        var miniCap = createGoldenMortarboardMesh(mats, 0.35);
        var sx = (col - 2) * 0.072;
        var sy = -0.132 + row * 0.078;
        var sz = ((row + col) % 2 === 0) ? 0.008 : -0.018;
        miniCap.position.set(sx, sy, sz);
        miniCap.rotation.set(0.24, (slotIdx * 0.5) % 1.1 - 0.55, ((col - 2) * 0.07));
        miniCap.visible = false;
        backpackGroup.add(miniCap);
        backpackCreditSlots.push(miniCap);
      }
    }

    // 4. 透明ショーケースドーム窓 (0.36 x 0.40 x 0.035m: クリアコート反射で空と照明を映しつつ内部25個を透過)
    var clearShowcaseDome = new THREE.Mesh(
      createShowcaseDomeGeometry(0.365, 0.405, 0.022),
      mats.transparentBackpackShell
    );
    clearShowcaseDome.position.set(0, 0.018, 0.095);
    clearShowcaseDome.renderOrder = 4;
    backpackGroup.add(clearShowcaseDome);

    // 5. 銀クローム金属パーツ (下部錠前プレート 0.11 x 0.065m + ひねりツマミ + 丸鋲2個 + 上部背カン持ち手 + 左右ナスカンDカン + 肩ベルト下部バックル2個)
    var lockPlate = new THREE.Mesh(
      createRoundedPanelGeometry(0.11, 0.065, 0.014, 0.018, 0.004, 3),
      mats.chromeHardware
    );
    lockPlate.position.set(0, -0.228, 0.102);
    backpackGroup.add(lockPlate);

    var lockKnob = new THREE.Mesh(
      createRoundedPanelGeometry(0.026, 0.044, 0.020, 0.008, 0.004, 3),
      mats.chromeHardware
    );
    lockKnob.position.set(0, -0.228, 0.112);
    backpackGroup.add(lockKnob);

    // かぶせ下部の丸鋲2個 (LatheGeometry 16分割)
    var rivetPts = [
      new THREE.Vector2(0.001, -0.004),
      new THREE.Vector2(0.020, -0.002),
      new THREE.Vector2(0.019, 0.008),
      new THREE.Vector2(0.011, 0.014),
      new THREE.Vector2(0.001, 0.016)
    ];
    var rivetGeo = new THREE.LatheGeometry(rivetPts, 16);
    rivetGeo.rotateX(Math.PI * 0.5);
    [-1, 1].forEach(function (side) {
      var rivet = new THREE.Mesh(rivetGeo, mats.chromeHardware);
      rivet.position.set(side * 0.135, -0.222, 0.102);
      backpackGroup.add(rivet);

      // 左右側面のナスカン・Dカン (TorusGeometry(0.024, 0.006, 10, 18))
      var dRing = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.006, 10, 18), mats.chromeHardware);
      dRing.position.set(side * 0.250, 0.04, 0.015);
      dRing.rotation.y = Math.PI * 0.5;
      backpackGroup.add(dRing);

      // 肩ベルト下部の銀バックル
      var buckle = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0065, 10, 18), mats.chromeHardware);
      buckle.position.set(side * 0.155, -0.215, -0.088);
      backpackGroup.add(buckle);
    });

    // 上部背カン金具＆持ち手アーチ
    var handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.085, 0.255, -0.055),
      new THREE.Vector3(-0.055, 0.305, -0.055),
      new THREE.Vector3(0.055, 0.305, -0.055),
      new THREE.Vector3(0.085, 0.255, -0.055)
    ]);
    var topHandle = new THREE.Mesh(
      new THREE.TubeGeometry(handleCurve, 14, 0.009, 8, false),
      mats.chromeHardware
    );
    backpackGroup.add(topHandle);

    // 6. 立体S字肩ベルト2本 (tubularSegments: 20, radialSegments: 10, 半径0.028m, 偏平帯状断面)
    [-1, 1].forEach(function (side) {
      var strapCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.095, 0.245, -0.082),
        new THREE.Vector3(side * 0.185, 0.275, -0.225),
        new THREE.Vector3(side * 0.212, 0.135, -0.415),
        new THREE.Vector3(side * 0.195, -0.055, -0.375),
        new THREE.Vector3(side * 0.160, -0.205, -0.095)
      ]);
      var strap = new THREE.Mesh(
        createTaperedTubeGeometry(strapCurve, 20, 0.030, 0.024, 10, 0.38, 0.08),
        mats.randoseruCrimsonLeather
      );
      strap.castShadow = true;
      backpackGroup.add(strap);
    });

    // --- 8段階の制服土ぼこり汚れ + 8段階目の頭上ほこり玉3個 ---
    var stageDustGroups = [];
    for (var st = 0; st <= 8; st++) {
      stageDustGroups.push([]);
    }

    function attachDustPatch(parent, stageMin, x, y, z, r, squashY, seed) {
      var mesh = new THREE.Mesh(createOrganicDustBlobGeometry(r, squashY, seed), mats.soilDustClump);
      mesh.position.set(x, y, z);
      mesh.visible = false;
      parent.add(mesh);
      stageDustGroups[stageMin].push(mesh);
      return mesh;
    }

    attachDustPatch(leftLeg, 2, 0.01, -0.14, -0.068, 0.058, 0.85, 1.1);
    attachDustPatch(rightLeg, 2, -0.01, -0.13, -0.068, 0.056, 0.85, 2.3);
    attachDustPatch(leftArm, 3, -0.03, -0.14, -0.050, 0.052, 0.85, 3.7);
    attachDustPatch(rightArm, 3, 0.03, -0.13, -0.050, 0.052, 0.85, 4.4);
    attachDustPatch(bodyPivot, 4, -0.07, -0.11, -0.198, 0.088, 0.78, 5.2);
    attachDustPatch(bodyPivot, 4, 0.08, -0.15, -0.192, 0.082, 0.78, 6.1);
    attachDustPatch(bodyPivot, 4, 0.0, -0.20, -0.205, 0.078, 0.70, 6.8);
    attachDustPatch(bodyPivot, 5, -0.11, 0.08, -0.195, 0.078, 0.75, 7.5);
    attachDustPatch(bodyPivot, 5, 0.12, 0.11, -0.190, 0.075, 0.75, 8.2);
    attachDustPatch(leftArm, 5, -0.04, -0.04, 0.02, 0.062, 0.82, 8.9);
    attachDustPatch(bodyPivot, 6, -0.16, -0.16, 0.170, 0.082, 0.75, 9.4);
    attachDustPatch(bodyPivot, 6, 0.16, -0.14, 0.170, 0.080, 0.75, 10.1);
    attachDustPatch(headPivot, 7, -0.17, -0.05, -0.14, 0.052, 0.80, 11.3);
    attachDustPatch(headPivot, 7, 0.17, 0.06, -0.13, 0.050, 0.80, 12.0);
    attachDustPatch(rightArm, 7, 0.05, -0.05, 0.02, 0.064, 0.82, 12.7);
    attachDustPatch(bodyPivot, 8, 0.0, 0.02, -0.208, 0.090, 0.72, 13.5);

    var headDustBalls = [];
    var ballOffsets = [
      [-0.102, 0.270, -0.02, 0.078],
      [0.102, 0.268, -0.01, 0.076],
      [0.0, 0.338, 0.02, 0.086]
    ];
    for (var hb = 0; hb < 3; hb++) {
      var bo = ballOffsets[hb];
      var ball = attachDustPatch(headPivot, 8, bo[0], bo[1], bo[2], bo[3], 0.96, 15.0 + hb * 2.1);
      headDustBalls.push(ball);
    }

    var currentCreditsShown = -1;
    var currentFaceShown = '';
    var currentDustShown = -1;

    function syncVisualState(studentState, endingState, animPhase) {
      root.position.set(studentState.x, 0, studentState.z);

      // 1. ランドセル内の立体単位オブジェ個数 (0..25) と黄金の輝き
      if (currentCreditsShown !== studentState.backpackVisibleCredits) {
        currentCreditsShown = studentState.backpackVisibleCredits;
        for (var i = 0; i < backpackCreditSlots.length; i++) {
          backpackCreditSlots[i].visible = (i < currentCreditsShown);
        }
        var glowRatio = Math.min(1.0, currentCreditsShown / 12.0);
        mats.transparentBackpackShell.emissiveIntensity = 0.04 + glowRatio * 0.38;
      }

      // 2. 3段階の立体表情連動
      if (currentFaceShown !== studentState.faceState) {
        currentFaceShown = studentState.faceState;
        if (currentFaceShown === 'PALE_ANXIOUS') {
          mats.studentSkin.color.setHex(0xe2c7be);
          normalEyesGroup.visible = true;
          smileEyesGroup.visible = false;
          sweatGroup.visible = true;
          cheekGroup.visible = false;
          paleMouth.visible = true;
          seriousMouth.visible = false;
          smileMouth.visible = false;
          leftBrow.rotation.z = 0.28;
          rightBrow.rotation.z = -0.28;
        } else if (currentFaceShown === 'FOCUSED_SERIOUS') {
          mats.studentSkin.color.setHex(0xf4c7a5);
          normalEyesGroup.visible = true;
          smileEyesGroup.visible = false;
          sweatGroup.visible = false;
          cheekGroup.visible = false;
          paleMouth.visible = false;
          seriousMouth.visible = true;
          smileMouth.visible = false;
          leftBrow.rotation.z = -0.24;
          rightBrow.rotation.z = 0.24;
        } else {
          mats.studentSkin.color.setHex(0xf8cbb0);
          normalEyesGroup.visible = false;
          smileEyesGroup.visible = true;
          sweatGroup.visible = false;
          cheekGroup.visible = true;
          paleMouth.visible = false;
          seriousMouth.visible = false;
          smileMouth.visible = true;
          leftBrow.rotation.z = 0.10;
          rightBrow.rotation.z = -0.10;
        }
      }

      // 3. 8段階の制服土ぼこり汚れ + 頭上ほこり玉3個 (マットな濃紺ウール 0x192544 ベース)
      if (currentDustShown !== studentState.dustStage) {
        currentDustShown = studentState.dustStage;
        for (var sIdx = 2; sIdx <= 8; sIdx++) {
          var vis = (currentDustShown >= sIdx);
          var list = stageDustGroups[sIdx];
          for (var k = 0; k < list.length; k++) {
            list[k].visible = vis;
          }
        }
        var dustLerp = (currentDustShown - 1) / 7.0;
        var baseCol = new THREE.Color(0x192544);
        var dustyCol = new THREE.Color(0x4c4645);
        baseCol.lerp(dustyCol, dustLerp * 0.50);
        mats.studentNavyUniform.color.copy(baseCol);
      }

      if (studentState.dustStage >= 8) {
        for (var bIdx = 0; bIdx < headDustBalls.length; bIdx++) {
          headDustBalls[bIdx].position.y =
            ballOffsets[bIdx][1] + Math.sin(animPhase * 6.0 + bIdx * 1.8) * 0.015;
        }
      }

      // 4. ポーズアニメーション (1.26倍スケール下で足裏最下点が y = 0.0 に正確に接地)
      ceremonyBigCap.visible = false;
      contactShadow.visible = true;
      contactShadow.scale.set(1, 1, 1);

      var pose = studentState.pose;
      if (pose === 'CROUCH_READY') {
        bodyPivot.position.set(0, 0.477 + Math.sin(animPhase * 3.5) * 0.012, 0);
        bodyPivot.rotation.set(-0.17, studentState.yaw, 0);
        headPivot.rotation.set(0.12, 0.46 + Math.sin(animPhase * 1.8) * 0.12, 0);
        leftArm.rotation.set(-0.42, 0, 0.26);
        rightArm.rotation.set(0.38, 0, -0.26);
        leftLeg.rotation.set(0.20, 0, -0.04);
        rightLeg.rotation.set(0.14, 0, 0.04);
      } else if (pose === 'COILED_AIM') {
        var shake = Math.sin(animPhase * 28.0) * 0.015;
        bodyPivot.position.set(shake, 0.435, 0.08);
        bodyPivot.rotation.set(-0.40, studentState.yaw, 0);
        headPivot.rotation.set(0.36, 0, 0);
        leftArm.rotation.set(0.75, 0, 0.32);
        rightArm.rotation.set(0.75, 0, -0.32);
        leftLeg.rotation.set(0.42, 0, -0.05);
        rightLeg.rotation.set(0.36, 0, 0.05);
      } else if (pose === 'SLIDING') {
        bodyPivot.position.set(0, 0.245, 0);
        bodyPivot.rotation.set(-1.34, studentState.yaw, -studentState.vx * 0.04);
        headPivot.rotation.set(0.92, 0, 0);
        leftArm.rotation.set(-2.35, 0, 0.22);
        rightArm.rotation.set(-2.35, 0, -0.22);
        leftLeg.rotation.set(0.18 + Math.sin(animPhase * 18.0) * 0.12, 0, 0.10);
        rightLeg.rotation.set(0.18 - Math.sin(animPhase * 18.0) * 0.12, 0, -0.10);
        contactShadow.scale.set(1.15, 1.0, 1.45);
      } else if (pose === 'BRAKE_SPREAD') {
        bodyPivot.position.set(0, 0.295, 0);
        bodyPivot.rotation.set(-1.12, studentState.yaw, 0);
        headPivot.rotation.set(0.80, 0, 0);
        leftArm.rotation.set(-1.55, 0, 1.18);
        rightArm.rotation.set(-1.55, 0, -1.18);
        leftLeg.rotation.set(0.25, 0, 0.70);
        rightLeg.rotation.set(0.25, 0, -0.70);
        contactShadow.scale.set(1.52, 1.0, 1.32);
      } else if (pose === 'TOSSED_AIR') {
        var ep = endingState ? endingState.progressSteps : 0;
        var cycleLen = 52.0;
        var tossIdx = Math.floor(ep / cycleLen);
        var bounceY = 0;
        if (tossIdx < 3) {
          var u = (ep % cycleLen) / cycleLen;
          bounceY = Math.sin(u * Math.PI) * 1.92;
        } else {
          bounceY = Math.abs(Math.sin(animPhase * 4.5)) * 0.15;
        }
        bodyPivot.position.set(0, 0.76 + bounceY, 0);
        bodyPivot.rotation.set(
          tossIdx < 3 ? -0.35 + Math.sin(ep * 0.12) * 0.25 : 0.05,
          Math.PI,
          Math.sin(animPhase * 5.0) * 0.12
        );
        headPivot.rotation.set(0, 0, 0);
        leftArm.rotation.set(-2.6, 0, 0.45);
        rightArm.rotation.set(-2.6, 0, -0.45);
        leftLeg.rotation.set(-0.2, 0, 0.22);
        rightLeg.rotation.set(-0.2, 0, -0.22);
        var sScale = Math.max(0.42, 1.1 - bounceY * 0.26);
        contactShadow.scale.set(sScale, 1.0, sScale);
      } else if (pose === 'PAT_DUST') {
        var wp = endingState ? endingState.progressSteps : 0;
        bodyPivot.position.set(0, 0.480, 0);
        bodyPivot.rotation.set(0.05, Math.PI, 0);
        headPivot.rotation.set(-0.06, 0, 0);
        if (wp < 56) {
          var patWave = Math.sin((wp / 56) * Math.PI * 4.0);
          leftArm.rotation.set(-0.85, 0, -0.35 + patWave * 0.45);
          rightArm.rotation.set(-0.85, 0, 0.35 - patWave * 0.45);
        } else {
          ceremonyBigCap.visible = true;
          var dropT = Math.min(1.0, (wp - 56) / 22.0);
          ceremonyBigCap.position.y = 0.235 + (1.0 - dropT) * 0.72;
          leftArm.rotation.set(-2.2, 0, 0.35);
          rightArm.rotation.set(-0.5, 0, -0.35);
        }
        leftLeg.rotation.set(0, 0, 0.08);
        rightLeg.rotation.set(0, 0, -0.08);
      } else if (pose === 'MAT_STUCK') {
        bodyPivot.position.set(0, 0.80, -0.92);
        bodyPivot.rotation.set(-2.05, 0, 0);
        headPivot.rotation.set(0.2, 0, 0);
        leftArm.rotation.set(-0.6, 0, 0.3);
        rightArm.rotation.set(-0.6, 0, -0.3);
        var kick = Math.sin(animPhase * 15.0) * 0.52;
        leftLeg.rotation.set(kick, 0, 0.12);
        rightLeg.rotation.set(-kick, 0, -0.12);
        contactShadow.visible = false;
      }

      ahogeMesh.rotation.z = Math.sin(animPhase * 8.0) * 0.18;
    }

    return {
      root: root,
      bodyPivot: bodyPivot,
      backpackGroup: backpackGroup,
      syncVisualState: syncVisualState
    };
  }

  /**
   * 先生8人 3Dモデル (襟ラペル・親指付き手・専用濃茶革靴・個性別の立体頭髪パーツ付き)
   */
  function createTeacherActor(mats, index) {
    var root = new THREE.Group();

    var shadowGeo = new THREE.PlaneGeometry(1.30, 1.30);
    shadowGeo.rotateX(-Math.PI * 0.5);
    var contactShadow = new THREE.Mesh(shadowGeo, mats.contactShadowRadial);
    contactShadow.position.y = 0.013;
    root.add(contactShadow);

    var bodyPivot = new THREE.Group();
    bodyPivot.position.y = 0.80;
    root.add(bodyPivot);

    var bellyFactor = 1.0 + (index % 3) * 0.10;
    var torsoPts = [
      new THREE.Vector2(0.001, -0.34),
      new THREE.Vector2(0.26 * bellyFactor, -0.32),
      new THREE.Vector2(0.28 * bellyFactor, -0.05),
      new THREE.Vector2(0.25, 0.22),
      new THREE.Vector2(0.16, 0.35),
      new THREE.Vector2(0.001, 0.36)
    ];
    var torsoGeo = new THREE.LatheGeometry(torsoPts, 24);
    torsoGeo.scale(1.05, 1.0, 0.86);
    var jacketMat = (index % 2 === 0) ? mats.teacherTweedJacket : mats.teacherSlateSlacks;
    var torso = new THREE.Mesh(torsoGeo, jacketMat);
    torso.castShadow = true;
    torso.receiveShadow = true;
    bodyPivot.add(torso);

    // 白シャツVゾーン・赤いネクタイ・立体ジャケット襟ラペル2枚
    var shirtV = new THREE.Mesh(createRoundedPanelGeometry(0.16, 0.22, 0.05, 0.03, 0.01), mats.whiteShirtFabric);
    shirtV.position.set(0, 0.21, -0.19);
    bodyPivot.add(shirtV);

    var tie = new THREE.Mesh(createRoundedPanelGeometry(0.068, 0.18, 0.04, 0.02, 0.008), mats.crimsonAccentFabric);
    tie.position.set(0, 0.17, -0.212);
    bodyPivot.add(tie);

    [-1, 1].forEach(function (side) {
      var lapel = new THREE.Mesh(
        createRoundedPanelGeometry(0.062, 0.21, 0.030, 0.014, 0.006),
        jacketMat
      );
      lapel.position.set(side * 0.088, 0.21, -0.205);
      lapel.rotation.set(0.10, -side * 0.18, side * 0.30);
      bodyPivot.add(lapel);
    });

    // 頭部 (有機楕円変形＋個性別の立体髪パーツ)
    var headPivot = new THREE.Group();
    headPivot.position.set(0, 0.58, 0);
    bodyPivot.add(headPivot);

    var tHeadGeo = new THREE.SphereGeometry(0.228, 26, 20);
    tHeadGeo.scale(0.96, 1.04, 0.98);
    var head = new THREE.Mesh(tHeadGeo, mats.teacherSkin);
    head.castShadow = true;
    headPivot.add(head);

    var hairMat = (index % 3 === 0) ? mats.silverHair : mats.darkHair;
    var hairCapGeo = new THREE.SphereGeometry(0.242, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.54);
    var hcPos = hairCapGeo.attributes.position;
    for (var hi = 0; hi < hcPos.count; hi++) {
      var hx = hcPos.getX(hi);
      var hy = hcPos.getY(hi);
      var hz = hcPos.getZ(hi);
      var wave = 1.0 + 0.03 * Math.cos(Math.atan2(hx, hz) * 6.0);
      hcPos.setXYZ(hi, hx * wave, hy, hz * wave);
    }
    hairCapGeo.computeVertexNormals();
    var hair = new THREE.Mesh(hairCapGeo, hairMat);
    hair.rotation.x = -0.20;
    hair.position.y = 0.022;
    hair.castShadow = true;
    headPivot.add(hair);

    // indexごとに異なる立体毛束・七三分け・後頭部シニヨン(お団子)
    if (index % 3 === 1) {
      // 後頭部のお団子＋サイド毛束
      var bunGeo = createCapsuleLatheGeometry(0.068, 0.056, 0.028, 16);
      var bun = new THREE.Mesh(bunGeo, hairMat);
      bun.position.set(0, 0.08, 0.245);
      bun.rotation.x = Math.PI * 0.4;
      bun.castShadow = true;
      headPivot.add(bun);
    } else {
      // 七三分け前髪スイープ毛束
      var partSide = (index % 2 === 0) ? 1 : -1;
      var sweepCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-partSide * 0.12, 0.17, -0.17),
        new THREE.Vector3(0.0, 0.15, -0.225),
        new THREE.Vector3(partSide * 0.15, 0.09, -0.20),
        new THREE.Vector3(partSide * 0.21, 0.02, -0.13)
      ]);
      var sweepLock = new THREE.Mesh(
        createTaperedTubeGeometry(sweepCurve, 12, 0.044, 0.012, 8, 0.65, 0.15),
        hairMat
      );
      headPivot.add(sweepLock);
    }
    // 全先生共通の後頭部襟足毛束2本
    [-1, 1].forEach(function (s) {
      var napeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.10, 0.12, 0.19),
        new THREE.Vector3(s * 0.14, 0.0, 0.232),
        new THREE.Vector3(s * 0.12, -0.11, 0.215)
      ]);
      headPivot.add(new THREE.Mesh(
        createTaperedTubeGeometry(napeCurve, 10, 0.046, 0.012, 8, 0.62, 0.15),
        hairMat
      ));
    });

    if (index % 2 === 0) {
      [-1, 1].forEach(function (s) {
        var rim = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.008, 8, 18), mats.goldenCreditMetal);
        rim.position.set(s * 0.085, 0.03, -0.225);
        headPivot.add(rim);
      });
    }

    if (index % 3 === 0) {
      var stache = new THREE.Mesh(
        createCapsuleLatheGeometry(0.018, 0.018, 0.11, 12).rotateZ(Math.PI * 0.5),
        mats.silverHair
      );
      stache.position.set(0, -0.055, -0.225);
      headPivot.add(stache);
    }

    var eyesGroup = new THREE.Group();
    [-1, 1].forEach(function (s) {
      var ew = new THREE.Mesh(createCapsuleLatheGeometry(0.034, 0.034, 0.012, 14), mats.eyeWhite);
      ew.position.set(s * 0.082, 0.03, -0.205);
      eyesGroup.add(ew);
      var ep = new THREE.Mesh(createCapsuleLatheGeometry(0.020, 0.020, 0.008, 12), mats.darkHair);
      ep.position.set(s * 0.082, 0.03, -0.230);
      eyesGroup.add(ep);
    });
    headPivot.add(eyesGroup);

    var mouth = new THREE.Mesh(createCapsuleLatheGeometry(0.032, 0.032, 0.014, 12), mats.rosyCheek);
    mouth.position.set(0, -0.095, -0.215);
    mouth.scale.set(1.0, 0.6, 0.5);
    headPivot.add(mouth);

    var dustyGroup = new THREE.Group();
    var d1 = new THREE.Mesh(createOrganicDustBlobGeometry(0.085, 0.92, index + 1.5), mats.soilDustClump);
    d1.position.set(0, 0.27, 0);
    dustyGroup.add(d1);
    var d2 = new THREE.Mesh(createOrganicDustBlobGeometry(0.095, 0.75, index + 3.2), mats.soilDustClump);
    d2.position.set(0.05, 0.02, -0.22);
    bodyPivot.add(d2);
    d2.visible = false;
    dustyGroup.visible = false;
    headPivot.add(dustyGroup);

    function makeTeacherArm(side) {
      var p = new THREE.Group();
      p.position.set(side * 0.29, 0.24, 0);
      var arm = new THREE.Mesh(createCapsuleLatheGeometry(0.058, 0.068, 0.28, 16), jacketMat);
      arm.position.y = -0.15;
      arm.castShadow = true;
      p.add(arm);

      var hand = createSculptedHandGroup(mats.teacherSkin, side, 0.95);
      hand.position.y = -0.315;
      p.add(hand);
      return p;
    }

    function makeTeacherLeg(side) {
      var p = new THREE.Group();
      p.position.set(side * 0.12, -0.30, 0);
      var leg = new THREE.Mesh(createCapsuleLatheGeometry(0.068, 0.080, 0.34, 16), mats.teacherSlateSlacks);
      leg.position.y = -0.18;
      leg.castShadow = true;
      p.add(leg);

      // 専用濃茶革靴 (uwabakiSoleRubber で革靴艶を付与、髪素材の流用を廃止)
      var shoeGroup = new THREE.Group();
      shoeGroup.position.set(0, -0.388, -0.04);
      var shoeUpper = new THREE.Mesh(
        createCapsuleLatheGeometry(0.056, 0.062, 0.135, 16).rotateX(Math.PI * 0.5),
        mats.uwabakiSoleRubber
      );
      shoeUpper.scale.set(1.0, 0.78, 1.0);
      shoeUpper.castShadow = true;
      shoeGroup.add(shoeUpper);

      var shoeSole = new THREE.Mesh(
        createRoundedPanelGeometry(0.124, 0.235, 0.020, 0.052, 0.004, 3).rotateX(Math.PI * 0.5),
        mats.uwabakiSoleRubber
      );
      shoeSole.position.set(0, -0.032, -0.004);
      shoeGroup.add(shoeSole);

      p.add(shoeGroup);
      return p;
    }

    var leftArm = makeTeacherArm(-1);
    var rightArm = makeTeacherArm(1);
    var leftLeg = makeTeacherLeg(-1);
    var rightLeg = makeTeacherLeg(1);
    bodyPivot.add(leftArm, rightArm, leftLeg, rightLeg);

    // 負けエンディング用の座敷ぼうき（素のCylinderを廃止し単調増加LatheGeometry柄で構成）
    var broomGroup = null;
    if (index < 2) {
      broomGroup = new THREE.Group();
      var handle = new THREE.Mesh(
        createCapsuleLatheGeometry(0.021, 0.023, 0.82, 14),
        mats.cedarDoorWood
      );
      handle.position.y = -0.25;
      broomGroup.add(handle);

      var bindPts = [
        new THREE.Vector2(0.066, -0.045),
        new THREE.Vector2(0.062, 0.0),
        new THREE.Vector2(0.046, 0.045)
      ];
      var bindBand = new THREE.Mesh(new THREE.LatheGeometry(bindPts, 14), mats.crimsonAccentFabric);
      bindBand.position.y = -0.66;
      broomGroup.add(bindBand);

      var bristlePts = [
        new THREE.Vector2(0.001, -0.32),
        new THREE.Vector2(0.18, -0.30),
        new THREE.Vector2(0.13, -0.10),
        new THREE.Vector2(0.06, 0.04),
        new THREE.Vector2(0.001, 0.05)
      ];
      var bristleGeo = new THREE.LatheGeometry(bristlePts, 18);
      bristleGeo.scale(1.25, 1.0, 0.52);
      var bristles = new THREE.Mesh(bristleGeo, mats.soilDustClump);
      bristles.position.y = -0.71;
      bristles.castShadow = true;
      broomGroup.add(bristles);

      broomGroup.position.set(0, -0.32, -0.06);
      broomGroup.rotation.x = 1.05;
      broomGroup.visible = false;
      rightArm.add(broomGroup);
    }

    function syncTeacher(tData, gateData, endStageZ, endingState, animPhase) {
      dustyGroup.visible = !!tData.dusty;
      d2.visible = !!tData.dusty;
      if (broomGroup) broomGroup.visible = false;

      if (tData.state === 'CELEBRATE_TOSS') {
        root.visible = true;
        var angle = (index / 8.0) * Math.PI * 2.0 + 0.35;
        var radius = 1.38;
        root.position.set(Math.cos(angle) * radius, 0, endStageZ + Math.sin(angle) * radius);
        bodyPivot.rotation.set(0, -angle + Math.PI * 0.5, 0);
        root.lookAt(0, 0, endStageZ);
        root.rotation.y += Math.PI;

        var heave = Math.sin((endingState.progressSteps / 52.0) * Math.PI);
        var tossLift = (endingState.progressSteps < 156) ? Math.max(0, heave) : Math.abs(Math.sin(animPhase * 5.0)) * 0.4;
        bodyPivot.position.y = 0.80 + tossLift * 0.14;
        leftArm.rotation.set(-1.3 - tossLift * 1.1, 0, 0.18);
        rightArm.rotation.set(-1.3 - tossLift * 1.1, 0, -0.18);
        eyesGroup.scale.setScalar(1.1);
        mouth.scale.set(1.3, 1.1, 0.6);
        return;
      }

      if (tData.state === 'BESTOW_GOLDEN_CAP') {
        root.visible = true;
        root.position.set(1.22, 0, endStageZ + 0.25);
        root.rotation.y = 0.65;
        bodyPivot.position.y = 0.80 + Math.abs(Math.sin(animPhase * 4.0)) * 0.05;
        var clap = Math.sin(animPhase * 10.0) * 0.25;
        leftArm.rotation.set(-1.15, 0, -0.25 + clap);
        rightArm.rotation.set(-1.15, 0, 0.25 - clap);
        eyesGroup.scale.setScalar(1.05);
        mouth.scale.set(1.2, 0.9, 0.5);
        return;
      }

      if (tData.state === 'BROOM_SWEEP') {
        root.visible = true;
        var bSide = (index === 0) ? -1 : 1;
        root.position.set(bSide * 1.18, 0, endStageZ - 0.15);
        root.rotation.y = -bSide * 0.85;
        bodyPivot.position.y = 0.78;
        if (broomGroup) broomGroup.visible = true;
        var sweep = Math.sin(animPhase * 11.0 + index * 1.6) * 0.45;
        rightArm.rotation.set(-0.95 + sweep * 0.4, sweep * 0.5, -0.2);
        leftArm.rotation.set(-0.4, 0, 0.25);
        eyesGroup.scale.setScalar(1.05);
        mouth.scale.set(1.25, 0.9, 0.5);
        return;
      }

      if (endingState && endingState.type !== 'NONE') {
        root.visible = false;
        return;
      }

      root.visible = true;
      var doorEdgeX = tData.side * (gateData.currentGapWidth * 0.5 + 0.36 + tData.rankOnSide * 0.58);
      root.position.set(doorEdgeX, 0, gateData.z + 0.42 + tData.rankOnSide * 0.38);
      root.rotation.y = -tData.side * 0.42;

      if (tData.state === 'STARTLED') {
        bodyPivot.position.y = 0.86;
        bodyPivot.rotation.x = 0.16;
        leftArm.rotation.set(-2.35, 0, 0.55);
        rightArm.rotation.set(-2.35, 0, -0.55);
        eyesGroup.scale.set(1.45, 1.55, 1.3);
        mouth.scale.set(1.2, 1.45, 0.7);
      } else {
        var lean = Math.sin(tData.swayPhase) * 0.08;
        bodyPivot.position.y = 0.80;
        bodyPivot.rotation.set(-0.08, 0, -tData.side * 0.10 + lean);
        leftArm.rotation.set(-1.15, -tData.side * 0.35, 0.15);
        rightArm.rotation.set(-1.15, -tData.side * 0.35, -0.15);
        eyesGroup.scale.setScalar(1.0);
        mouth.scale.set(1.0, 0.6, 0.5);
      }
    }

    return {
      root: root,
      syncTeacher: syncTeacher
    };
  }

  /**
   * 廊下突き当たりの「くす玉3個」と「4隅革当てパッチ付き5枚重ね体操マットの山」
   */
  function createFinaleStageProps(mats, endStageZ) {
    var group = new THREE.Group();
    group.position.set(0, 0, endStageZ);

    var kusudamaList = [];
    var kOffsets = [-1.45, 0.0, 1.45];
    var hemiGeoL = new THREE.SphereGeometry(0.46, 24, 18, 0, Math.PI);
    hemiGeoL.rotateY(Math.PI * 0.5);
    var hemiGeoR = new THREE.SphereGeometry(0.46, 24, 18, 0, Math.PI);
    hemiGeoR.rotateY(-Math.PI * 0.5);
    var goldBandGeo = new THREE.TorusGeometry(0.465, 0.026, 10, 28);
    var cordGeo = createCapsuleLatheGeometry(0.016, 0.016, 1.05, 10);
    var finialGeo = createCapsuleLatheGeometry(0.045, 0.032, 0.04, 14);

    for (var k = 0; k < 3; k++) {
      var kRoot = new THREE.Group();
      kRoot.position.set(kOffsets[k], 3.15, -0.4);

      var cord = new THREE.Mesh(cordGeo, mats.goldenCreditMetal);
      cord.position.y = 0.72;
      kRoot.add(cord);

      var topCrown = new THREE.Mesh(finialGeo, mats.goldenCreditMetal);
      topCrown.position.y = 0.48;
      kRoot.add(topCrown);

      var leftShellPivot = new THREE.Group();
      var leftShell = new THREE.Mesh(hemiGeoL, (k === 1) ? mats.goldenCreditMetal : mats.crimsonAccentFabric);
      leftShell.castShadow = true;
      leftShellPivot.add(leftShell);
      var leftRim = new THREE.Mesh(goldBandGeo, mats.goldenCreditMetal);
      leftRim.rotation.y = Math.PI * 0.5;
      leftShellPivot.add(leftRim);
      kRoot.add(leftShellPivot);

      var rightShellPivot = new THREE.Group();
      var rightShell = new THREE.Mesh(hemiGeoR, mats.whiteShirtFabric);
      rightShell.castShadow = true;
      rightShellPivot.add(rightShell);
      var rightRim = new THREE.Mesh(goldBandGeo, mats.goldenCreditMetal);
      rightRim.rotation.y = Math.PI * 0.5;
      rightShellPivot.add(rightRim);
      kRoot.add(rightShellPivot);

      var streamers = new THREE.Group();
      for (var r = 0; r < 5; r++) {
        var ribMat = (r % 2 === 0) ? mats.crimsonAccentFabric : ((r === 1) ? mats.goldenCreditMetal : mats.whiteShirtFabric);
        var rib = new THREE.Mesh(
          createRoundedPanelGeometry(0.09, 1.15, 0.018, 0.02, 0.004),
          ribMat
        );
        rib.position.set((r - 2) * 0.11, -0.62, ((r % 2) - 0.5) * 0.08);
        streamers.add(rib);
      }
      streamers.scale.y = 0.01;
      streamers.visible = false;
      kRoot.add(streamers);

      group.add(kRoot);
      kusudamaList.push({
        root: kRoot,
        leftShellPivot: leftShellPivot,
        rightShellPivot: rightShellPivot,
        streamers: streamers,
        openProgress: 0
      });
    }

    // 2. 5枚重ねのふかふか体操マットの山（4隅革当てコーナーパッチ＋厚手側面持ち手ベルト＋濃い接地AO）
    var matStackGroup = new THREE.Group();
    matStackGroup.position.set(0, 0, -1.65);
    group.add(matStackGroup);

    var matShadowGeo = new THREE.PlaneGeometry(3.55, 2.45);
    matShadowGeo.rotateX(-Math.PI * 0.5);
    var matShadow = new THREE.Mesh(matShadowGeo, mats.contactShadowRect);
    matShadow.position.y = 0.012;
    matStackGroup.add(matShadow);

    var matGeo = createRoundedPanelGeometry(2.75, 0.23, 1.65, 0.07, 0.045);
    var bandGeo = createRoundedPanelGeometry(2.78, 0.068, 1.68, 0.04, 0.01);
    var cornerPatchGeo = createRoundedPanelGeometry(0.34, 0.242, 0.34, 0.05, 0.016);
    var handleStrapGeo = new THREE.TorusGeometry(0.088, 0.020, 10, 16, Math.PI);
    var matMeshes = [];

    for (var m = 0; m < 5; m++) {
      var singleMat = new THREE.Group();
      var body = new THREE.Mesh(matGeo, mats.gymMatCanvas);
      body.castShadow = true;
      body.receiveShadow = true;
      singleMat.add(body);

      var sideBand = new THREE.Mesh(bandGeo, mats.gymMatSideBand);
      singleMat.add(sideBand);

      // 4隅の革当てコーナーパッチ
      [-1, 1].forEach(function (cx) {
        [-1, 1].forEach(function (cz) {
          var patch = new THREE.Mesh(cornerPatchGeo, mats.gymMatSideBand);
          patch.position.set(cx * 1.22, 0, cz * 0.67);
          singleMat.add(patch);
        });
      });

      // 左右2箇所ずつの厚手持ち手ベルト
      [-1, 1].forEach(function (s) {
        [-0.36, 0.36].forEach(function (hz) {
          var loop = new THREE.Mesh(handleStrapGeo, mats.gymMatSideBand);
          loop.position.set(s * 1.39, 0, hz);
          loop.rotation.z = -s * Math.PI * 0.5;
          singleMat.add(loop);
        });
      });

      var baseY = 0.12 + m * 0.225;
      var yawJitter = ((m % 2 === 0) ? 1 : -1) * (0.025 + m * 0.008);
      var xJitter = ((m * 37) % 7 - 3) * 0.022;
      singleMat.position.set(xJitter, baseY, 0);
      singleMat.rotation.y = yawJitter;
      singleMat.userData = { baseY: baseY, baseYaw: yawJitter };
      matStackGroup.add(singleMat);
      matMeshes.push(singleMat);
    }

    function syncFinaleProps(endingState, animPhase) {
      var openedCount = endingState ? endingState.kusudamaOpenedCount : 0;
      for (var i = 0; i < 3; i++) {
        var ks = kusudamaList[i];
        var shouldOpen = (openedCount === 3) || (openedCount === 1 && i === 1);
        var target = shouldOpen ? 1.0 : 0.0;
        ks.openProgress += (target - ks.openProgress) * 0.12;
        ks.leftShellPivot.rotation.z = -ks.openProgress * 0.92;
        ks.rightShellPivot.rotation.z = ks.openProgress * 0.92;
        ks.root.rotation.z = Math.sin(animPhase * 1.8 + i) * 0.04;
        if (ks.openProgress > 0.06) {
          ks.streamers.visible = true;
          ks.streamers.scale.y = ks.openProgress;
          ks.streamers.rotation.y = Math.sin(animPhase * 2.5 + i) * 0.18;
        } else {
          ks.streamers.visible = false;
        }
      }

      var plunged = endingState && endingState.matStackPlunged;
      for (var mIdx = 0; mIdx < matMeshes.length; mIdx++) {
        var mm = matMeshes[mIdx];
        if (plunged) {
          var wob = Math.sin(animPhase * 15.0) * 0.015 * (mIdx + 1) * 0.3;
          mm.position.y = mm.userData.baseY * 0.88 + wob;
          mm.scale.set(1.04, 0.90, 1.04);
        } else {
          mm.position.y = mm.userData.baseY;
          mm.scale.set(1, 1, 1);
        }
      }
    }

    return {
      group: group,
      syncFinaleProps: syncFinaleProps
    };
  }

  global.SuresureActors = {
    createCapsuleLatheGeometry: createCapsuleLatheGeometry,
    createRoundedPanelGeometry: createRoundedPanelGeometry,
    createTaperedTubeGeometry: createTaperedTubeGeometry,
    createGoldenMortarboardMesh: createGoldenMortarboardMesh,
    createStudentActor: createStudentActor,
    createTeacherActor: createTeacherActor,
    createFinaleStageProps: createFinaleStageProps
  };
})(typeof window !== 'undefined' ? window : globalThis);
