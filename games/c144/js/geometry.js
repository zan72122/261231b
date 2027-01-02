/* しびれあしで おしょうこう 3D — 高精細日本建築・仏教彫刻・和装人物ジオメトリビルダー（Three.js r128 完全準拠） */
(function () {
  'use strict';

  // 単調増加Yプロファイルからの滑らかな回転体生成ヘルパー
  function latheFromProfile(pts, segments) {
    const vectors = pts.map((p) => new THREE.Vector2(Math.max(0.0001, p[0]), p[1]));
    const geo = new THREE.LatheGeometry(vectors, segments || 32);
    geo.computeVertexNormals();
    return geo;
  }

  // 角丸長方形2Dシェイプ
  function roundedRectShape(w, h, r) {
    const s = new THREE.Shape();
    const hw = w * 0.5, hh = h * 0.5;
    const cr = Math.min(r, hw * 0.48, hh * 0.48);
    s.moveTo(-hw + cr, -hh);
    s.lineTo(hw - cr, -hh);
    s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
    s.lineTo(hw, hh - cr);
    s.quadraticCurveTo(hw, hh, hw - cr, hh);
    s.lineTo(-hw + cr, hh);
    s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
    s.lineTo(-hw, -hh + cr);
    s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
    return s;
  }

  // ExtrudeGeometry 等の実寸メートルUVを [0..tileU] × [0..tileV] へ正規化するボックス投影ヘルパー
  function normalizeExtrudeUV(geo, tileU, tileV) {
    geo.computeBoundingBox();
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const bb = geo.boundingBox;
    const spanX = Math.max(0.0001, bb.max.x - bb.min.x);
    const spanY = Math.max(0.0001, bb.max.y - bb.min.y);
    const spanZ = Math.max(0.0001, bb.max.z - bb.min.z);
    const tu = tileU || 1.0;
    const tv = tileV || 1.0;

    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const uvs = new Float32Array(pos.count * 2);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const nx = Math.abs(norm.getX(i));
      const ny = Math.abs(norm.getY(i));
      const nz = Math.abs(norm.getZ(i));

      let u, v;
      if (ny >= nx && ny >= nz) {
        u = ((x - bb.min.x) / spanX) * tu;
        v = ((z - bb.min.z) / spanZ) * tv;
      } else if (nx >= nz) {
        u = ((z - bb.min.z) / spanZ) * tv;
        v = ((y - bb.min.y) / spanY) * Math.max(0.25, tu * (spanY / spanX));
      } else {
        u = ((x - bb.min.x) / spanX) * tu;
        v = ((y - bb.min.y) / spanY) * Math.max(0.25, tv * (spanY / spanZ));
      }
      uvs[i * 2] = u;
      uvs[i * 2 + 1] = v;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return geo;
  }

  // 単一InstancedMesh化のための軽量BufferGeometry結合ヘルパー（r128対応）
  function mergeSimpleGeometries(geos) {
    let totalVerts = 0;
    const nonIndexed = geos.map((g) => {
      const ng = g.index ? g.toNonIndexed() : g.clone();
      if (!ng.attributes.normal) ng.computeVertexNormals();
      totalVerts += ng.attributes.position.count;
      return ng;
    });

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);

    let offset = 0;
    nonIndexed.forEach((ng) => {
      const p = ng.attributes.position;
      const n = ng.attributes.normal;
      const u = ng.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const idx3 = (offset + i) * 3;
        const idx2 = (offset + i) * 2;
        positions[idx3] = p.getX(i);
        positions[idx3 + 1] = p.getY(i);
        positions[idx3 + 2] = p.getZ(i);
        normals[idx3] = n.getX(i);
        normals[idx3 + 1] = n.getY(i);
        normals[idx3 + 2] = n.getZ(i);
        uvs[idx2] = u ? u.getX(i) : 0.5;
        uvs[idx2 + 1] = u ? u.getY(i) : 0.5;
      }
      offset += p.count;
      ng.dispose();
    });

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return merged;
  }

  // ふっくら中央綴じ窪み付き座布団ジオメトリ（UV正規化済み）
  function createPlumpZabutonGeometry(width, depth, thickness) {
    const w = width || 0.76;
    const d = depth || 0.72;
    const t = thickness || 0.085;
    const shape = roundedRectShape(w - 0.07, d - 0.07, 0.11);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: t * 0.42,
      bevelEnabled: true,
      bevelThickness: t * 0.46,
      bevelSize: 0.042,
      bevelSegments: 3,
      curveSegments: 10
    });
    geo.rotateX(-Math.PI / 2);
    geo.center();

    // 十字綴じ糸による中心の自然な窪み（-0.015m）と周囲（r≈0.18m）のふっくらドーナツ状膨らみ（+0.038m）
    const pos = geo.attributes.position;
    const hw = w * 0.5, hd = d * 0.5;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const nx = Math.min(1, Math.abs(vx) / hw);
      const nz = Math.min(1, Math.abs(vz) / hd);
      const outerDome = Math.max(0, (1 - nx * nx) * (1 - nz * nz));
      const rCenter = Math.hypot(vx, vz);
      const tuftDip = Math.exp(-(rCenter * rCenter) / (0.095 * 0.095));
      if (vy > 0) {
        pos.setY(i, vy + outerDome * 0.042 - tuftDip * 0.024);
      } else {
        pos.setY(i, vy - outerDome * 0.008);
      }
    }
    geo.computeVertexNormals();
    normalizeExtrudeUV(geo, 1.2, 1.2);
    return geo;
  }

  // 主人公の出発座布団・礼用座布団専用：四隅の白撚り房（ふさ）飾り4個＋二重縁パイピング＋中央綴じ糸つき特別座布団
  function buildSpecialZabuton(mats, mainMat, width, depth, thickness) {
    const w = width || 0.88;
    const d = depth || 0.84;
    const t = thickness || 0.096;
    const geo = createPlumpZabutonGeometry(w, d, t);
    const mesh = new THREE.Mesh(geo, mainMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    // 外周金縁パイピングコード
    const pipePath = roundedRectShape(w - 0.03, d - 0.03, 0.10);
    const pts2d = pipePath.getPoints(36);
    const pts3d = pts2d.map((p) => new THREE.Vector3(p.x, 0.008, p.y));
    const curve = new THREE.CatmullRomCurve3(pts3d, true);
    const pipeGeo = new THREE.TubeGeometry(curve, 56, 0.011, 8, true);
    const pipeMesh = new THREE.Mesh(pipeGeo, mats.gildedBrass);
    mesh.add(pipeMesh);

    // 中央の十字白絹綴じ糸飾り
    for (let k = 0; k < 2; k++) {
      const stitch = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.09, 8), mats.whiteTabiSocks);
      stitch.rotation.z = Math.PI / 2;
      stitch.rotation.y = k * (Math.PI / 2);
      stitch.position.y = t * 0.50;
      mesh.add(stitch);
    }

    // 四隅の白い撚り房飾り 4個（長さ0.075m）
    const tasselGeo = latheFromProfile([
      [0.001, 0.0],
      [0.022, 0.008],
      [0.019, 0.046],
      [0.011, 0.056],
      [0.015, 0.066],
      [0.008, 0.075],
      [0.001, 0.077]
    ], 14);
    tasselGeo.rotateX(Math.PI / 2); // +Z方向へ伸びる房

    const cx = w * 0.5 - 0.045;
    const cz = d * 0.5 - 0.045;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const tassel = new THREE.Mesh(tasselGeo, mats.whiteTabiSocks);
      tassel.position.set(sx * cx, -0.004, sz * cz);
      tassel.rotation.y = Math.atan2(sx, sz);
      tassel.rotation.x = 0.16;
      tassel.castShadow = true;
      mesh.add(tassel);
    });

    return mesh;
  }

  // 畳・畳縁・毛氈本体（面取り押し出し＋UV正規化）
  function createBeveledTatamiGeometry(w, d, h, tileU, tileV) {
    const rad = Math.min(0.018, w * 0.22, d * 0.22);
    const margin = Math.min(0.022, w * 0.18, d * 0.18);
    const shape = roundedRectShape(w - margin, d - margin, rad);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: h * 0.72,
      bevelEnabled: true,
      bevelThickness: h * 0.18,
      bevelSize: margin * 0.5,
      bevelSegments: 3,
      curveSegments: 8
    });
    geo.rotateX(-Math.PI / 2);
    geo.center();
    geo.computeVertexNormals();
    normalizeExtrudeUV(geo, tileU || 1.0, tileV || 1.0);
    return geo;
  }

  // 湯呑み茶碗（ろくろ回転体）
  function createTeacupGeometry() {
    return latheFromProfile([
      [0.001, 0.0],
      [0.032, 0.002],
      [0.034, 0.014],
      [0.048, 0.038],
      [0.056, 0.078],
      [0.058, 0.108],
      [0.052, 0.112],
      [0.046, 0.042],
      [0.001, 0.018]
    ], 28);
  }

  // 丸い茶菓子皿（ろくろ回転体）
  function createSweetPlateGeometry() {
    return latheFromProfile([
      [0.001, 0.0],
      [0.055, 0.002],
      [0.062, 0.01],
      [0.118, 0.024],
      [0.128, 0.034],
      [0.120, 0.036],
      [0.052, 0.014],
      [0.001, 0.012]
    ], 32);
  }

  // 5弁の花びら溝が入った「菊練り切り・菊落雁」和菓子ジオメトリ
  function createNerikiriWagashiGeometry(petals, radius) {
    const numPetals = petals || 5;
    const r0 = radius || 0.038;
    const geo = new THREE.SphereGeometry(r0, 30, 18);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const ang = Math.atan2(z, x);
      const rHoriz = Math.hypot(x, z) / r0;
      const groove = 1.0 - 0.16 * Math.pow(Math.abs(Math.cos(ang * numPetals * 0.5)), 2.2) * rHoriz;
      const topIndent = y > 0 ? -0.005 * Math.exp(-(rHoriz * rHoriz) / 0.12) : 0;
      pos.setXYZ(i, x * groove, y * 0.68 + topIndent + r0 * 0.62, z * groove);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // 丸い手荷物カゴ（編み籠回転体）＋口縁編み巻き・持ち手アーチ・結び耳つき風呂敷包み組立体
  function createBambooBasketGeometry() {
    return latheFromProfile([
      [0.001, 0.0],
      [0.13, 0.003],
      [0.165, 0.045],
      [0.188, 0.13],
      [0.178, 0.215],
      [0.186, 0.236],
      [0.168, 0.24],
      [0.156, 0.13],
      [0.12, 0.025],
      [0.001, 0.02]
    ], 32);
  }

  function buildDetailedLuggageBasket(mats, basketGeo, clothMat) {
    const grp = new THREE.Group();
    const bMesh = new THREE.Mesh(basketGeo || createBambooBasketGeometry(), mats.bambooBasket);
    bMesh.castShadow = true;
    bMesh.receiveShadow = true;
    grp.add(bMesh);

    // 口縁の編み巻きトーラス
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.178, 0.014, 10, 32).rotateX(Math.PI / 2), mats.bambooBasket);
    rim.position.y = 0.236;
    rim.castShadow = true;
    grp.add(rim);

    // 竹の持ち手アーチ（TubeGeometry）
    const hCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.172, 0.232, 0),
      new THREE.Vector3(-0.155, 0.345, 0),
      new THREE.Vector3(0, 0.395, 0),
      new THREE.Vector3(0.155, 0.345, 0),
      new THREE.Vector3(0.172, 0.232, 0)
    ]);
    const handle = new THREE.Mesh(new THREE.TubeGeometry(hCurve, 24, 0.011, 8, false), mats.bambooBasket);
    handle.castShadow = true;
    grp.add(handle);

    // 中の風呂敷包み＋結び耳2つ
    const cMat = clothMat || mats.accentMustardBrocade;
    const bundleGeo = new THREE.SphereGeometry(0.132, 22, 16);
    bundleGeo.scale(1.04, 0.62, 0.94);
    const bundle = new THREE.Mesh(bundleGeo, cMat);
    bundle.position.y = 0.145;
    bundle.castShadow = true;
    grp.add(bundle);

    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), cMat);
    knot.position.set(0, 0.222, 0);
    grp.add(knot);
    [-1, 1].forEach((s) => {
      const earGeo = new THREE.SphereGeometry(0.032, 12, 10);
      earGeo.scale(1.5, 0.52, 0.68);
      const ear = new THREE.Mesh(earGeo, cMat);
      ear.position.set(s * 0.044, 0.232, 0.008 * s);
      ear.rotation.z = s * 0.38;
      grp.add(ear);
    });

    return grp;
  }

  // 数珠袋（ふっくら面取りポーチ＋UV正規化）
  function createJuzuPouchGeometry() {
    const shape = roundedRectShape(0.19, 0.12, 0.035);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.014,
      bevelSegments: 5,
      curveSegments: 14
    });
    geo.rotateX(-Math.PI / 2);
    geo.center();
    geo.computeVertexNormals();
    normalizeExtrudeUV(geo, 1.0, 0.7);
    return geo;
  }

  // 大香炉（宣徳青銅本体回転体）
  function createLargeCenserGeometry() {
    return latheFromProfile([
      [0.001, 0.035],
      [0.115, 0.040],
      [0.172, 0.082],
      [0.210, 0.148],
      [0.190, 0.215],
      [0.162, 0.244],
      [0.186, 0.272],
      [0.174, 0.284],
      [0.148, 0.246],
      [0.001, 0.236]
    ], 36);
  }

  // 抹香鉢（回転体）
  function createMakkoBowlGeometry() {
    return latheFromProfile([
      [0.001, 0.0],
      [0.058, 0.003],
      [0.088, 0.035],
      [0.105, 0.082],
      [0.095, 0.115],
      [0.102, 0.125],
      [0.088, 0.126],
      [0.076, 0.075],
      [0.001, 0.068]
    ], 30);
  }

  // 金の燭台（伝統鶴首・蓮皿回転体）
  function createCandlestickGeometry() {
    return latheFromProfile([
      [0.001, 0.0],
      [0.098, 0.004],
      [0.090, 0.024],
      [0.042, 0.052],
      [0.034, 0.072],
      [0.022, 0.145],
      [0.036, 0.178],
      [0.020, 0.218],
      [0.023, 0.308],
      [0.076, 0.345],
      [0.082, 0.360],
      [0.028, 0.352],
      [0.001, 0.35]
    ], 30);
  }

  // ろうそく涙滴型炎ジオメトリ（引き伸ばし球体を廃止し先端が細く揺らぐ回転体）
  function createTeardropFlameGeometry() {
    return latheFromProfile([
      [0.0005, 0.0],
      [0.012, 0.008],
      [0.020, 0.024],
      [0.017, 0.046],
      [0.010, 0.072],
      [0.004, 0.096],
      [0.0005, 0.112]
    ], 20);
  }

  // 花立（回転体）
  function createFlowerVaseGeometry() {
    return latheFromProfile([
      [0.001, 0.0],
      [0.068, 0.004],
      [0.074, 0.03],
      [0.096, 0.11],
      [0.072, 0.185],
      [0.058, 0.235],
      [0.086, 0.278],
      [0.078, 0.285],
      [0.048, 0.23],
      [0.001, 0.16]
    ], 32);
  }

  // 12枚花弁の立体菊花ジオメトリ（InstancedMesh 1ドローコール描画用結合メッシュ）
  function createChrysanthemumFlowerGeometry() {
    const parts = [];
    const pShape = new THREE.Shape();
    pShape.moveTo(0, 0);
    pShape.quadraticCurveTo(0.012, 0.018, 0.009, 0.046);
    pShape.quadraticCurveTo(0, 0.056, -0.009, 0.046);
    pShape.quadraticCurveTo(-0.012, 0.018, 0, 0);

    const petalBase = new THREE.ExtrudeGeometry(pShape, {
      depth: 0.004,
      bevelEnabled: true,
      bevelThickness: 0.0025,
      bevelSize: 0.0025,
      bevelSegments: 1,
      curveSegments: 4
    });
    petalBase.rotateX(Math.PI * 0.40);

    // 外層12弁＋内層8弁＝計20弁の立体菊花1輪
    for (let layer = 0; layer < 2; layer++) {
      const count = layer === 0 ? 12 : 8;
      const sc = layer === 0 ? 1.0 : 0.68;
      const tilt = layer === 0 ? 0.12 : -0.22;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + layer * 0.26;
        const g = petalBase.clone();
        g.scale(sc, sc, sc);
        g.rotateX(tilt);
        g.rotateY(ang);
        g.translate(0, layer * 0.006, 0);
        parts.push(g);
      }
    }
    const core = new THREE.SphereGeometry(0.015, 10, 8);
    core.scale(1, 0.65, 1);
    core.translate(0, 0.010, 0);
    parts.push(core);

    petalBase.dispose();
    return mergeSimpleGeometries(parts);
  }

  // 葉脈の反りを持つ榊／樒の葉ジオメトリ
  function createSakakiLeafGeometry() {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.quadraticCurveTo(0.026, 0.04, 0.018, 0.105);
    s.quadraticCurveTo(0, 0.135, -0.018, 0.105);
    s.quadraticCurveTo(-0.026, 0.04, 0, 0);
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.003,
      bevelEnabled: true,
      bevelThickness: 0.0018,
      bevelSize: 0.0018,
      bevelSegments: 1,
      curveSegments: 5
    });
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const x = pos.getX(i);
      const z = pos.getZ(i);
      // 葉先が外へ反る自然なカーブと中央葉脈V字
      pos.setZ(i, z - y * y * 1.9 + Math.abs(x) * 0.18);
    }
    geo.computeVertexNormals();
    normalizeExtrudeUV(geo, 1, 1);
    return geo;
  }

  // おりん鉢（真鍮回転体）
  function createOrinBowlGeometry() {
    return latheFromProfile([
      [0.001, 0.0],
      [0.045, 0.004],
      [0.084, 0.036],
      [0.095, 0.078],
      [0.088, 0.108],
      [0.081, 0.110],
      [0.079, 0.068],
      [0.040, 0.018],
      [0.001, 0.014]
    ], 32);
  }

  // 6房の花弁状にふっくら膨らんだ「りん布団」ジオメトリ
  function createSixPetalRinCushionGeometry() {
    const geo = new THREE.TorusGeometry(0.056, 0.030, 18, 36);
    geo.rotateX(Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const ang = Math.atan2(z, x);
      const lobe = 1.0 + 0.16 * Math.cos(ang * 6);
      pos.setXYZ(i, x * lobe, y * (0.82 + 0.14 * Math.cos(ang * 6)), z * lobe);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // 天井の丸提灯（ふっくら和紙火袋回転体）
  function createChochinGeometry() {
    return latheFromProfile([
      [0.001, 0.0],
      [0.14, 0.01],
      [0.275, 0.09],
      [0.345, 0.23],
      [0.335, 0.37],
      [0.245, 0.47],
      [0.13, 0.52],
      [0.001, 0.53]
    ], 36);
  }

  // 焼香台・脇机用の黒漆面取りテーブル組立体（幕板・金金具つき）
  function buildCraftedTable(mats, opts) {
    const w = opts.width || 2.2;
    const d = opts.depth || 0.76;
    const h = opts.height || 0.74;
    const group = new THREE.Group();

    const topShape = roundedRectShape(w, d, 0.05);
    const topGeo = new THREE.ExtrudeGeometry(topShape, {
      depth: 0.048,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.016,
      bevelSegments: 5,
      curveSegments: 14
    });
    topGeo.rotateX(-Math.PI / 2);
    topGeo.center();
    normalizeExtrudeUV(topGeo, 1.0, 1.0);
    const topMesh = new THREE.Mesh(topGeo, mats.darkLacquerWood);
    topMesh.position.y = h - 0.025;
    topMesh.castShadow = true;
    topMesh.receiveShadow = true;
    group.add(topMesh);

    // 幕板（天板下の彫刻腰枠）
    const apronShape = roundedRectShape(w - 0.14, d - 0.14, 0.03);
    const apronGeo = new THREE.ExtrudeGeometry(apronShape, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2
    });
    apronGeo.rotateX(-Math.PI / 2);
    apronGeo.center();
    normalizeExtrudeUV(apronGeo, 1.0, 1.0);
    const apronMesh = new THREE.Mesh(apronGeo, mats.darkLacquerWood);
    apronMesh.position.y = h - 0.10;
    apronMesh.castShadow = true;
    group.add(apronMesh);

    if (opts.goldTrim) {
      const trimShape = roundedRectShape(w - 0.05, d - 0.05, 0.04);
      const trimGeo = new THREE.ExtrudeGeometry(trimShape, {
        depth: 0.022,
        bevelEnabled: true,
        bevelThickness: 0.007,
        bevelSize: 0.007,
        bevelSegments: 3
      });
      trimGeo.rotateX(-Math.PI / 2);
      trimGeo.center();
      normalizeExtrudeUV(trimGeo, 2.0, 1.0);
      const trimMesh = new THREE.Mesh(trimGeo, mats.gildedBrass);
      trimMesh.position.y = h - 0.068;
      trimMesh.castShadow = true;
      group.add(trimMesh);
    }

    const legGeo = latheFromProfile([
      [0.001, 0.0],
      [0.050, 0.012],
      [0.038, 0.07],
      [0.048, h * 0.48],
      [0.040, h * 0.78],
      [0.056, h - 0.05],
      [0.001, h - 0.04]
    ], 22);
    const lx = w * 0.5 - 0.11;
    const lz = d * 0.5 - 0.10;
    [[-lx, -lz], [lx, -lz], [-lx, lz], [lx, lz]].forEach(([x, z]) => {
      const leg = new THREE.Mesh(legGeo, mats.darkLacquerWood);
      leg.position.set(x, 0, z);
      leg.castShadow = true;
      leg.receiveShadow = true;
      group.add(leg);

      if (opts.goldTrim) {
        const footCap = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.052, 0.038, 16), mats.gildedBrass);
        footCap.position.set(x, 0.02, z);
        group.add(footCap);
      }
    });

    return group;
  }

  // 本格木造建築『多段須弥壇（しゅみだん）』新規造形（3.40m × 1.85m × 総高0.70m：格狭間・高欄・擬宝珠・三角打敷つき）
  function buildShumidanAltar(mats) {
    const group = new THREE.Group();
    const W = 3.40, D = 1.85;

    // 1. 下段：黒漆面取り台輪・下框（高さ 0.14m）＋金箔隅金具
    const baseGeo = createBeveledTatamiGeometry(W, D, 0.14, 2.0, 1.0);
    const baseMesh = new THREE.Mesh(baseGeo, mats.darkLacquerWood);
    baseMesh.position.y = 0.07;
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    group.add(baseMesh);

    const step2Geo = createBeveledTatamiGeometry(W - 0.16, D - 0.14, 0.06, 2.0, 1.0);
    const step2Mesh = new THREE.Mesh(step2Geo, mats.gildedBrass);
    step2Mesh.position.y = 0.155;
    group.add(step2Mesh);

    // 2. 中段（括れた腰部：束柱と正面5区画・側面3区画の朱漆×金縁『格狭間』彫刻パネル）
    const waistW = 3.04, waistD = 1.54, waistH = 0.39;
    const waistCenterY = 0.18 + waistH * 0.5;
    const coreGeo = createBeveledTatamiGeometry(waistW, waistD, waistH, 2.0, 1.0);
    const coreMesh = new THREE.Mesh(coreGeo, mats.darkLacquerWood);
    coreMesh.position.y = waistCenterY;
    coreMesh.castShadow = true;
    coreMesh.receiveShadow = true;
    group.add(coreMesh);

    // 格狭間（こうざま）装飾パネル形状（花頭窓風の曲線彫刻枠）
    function makeKozamaPanel(pw, ph) {
      const pGrp = new THREE.Group();
      const frameGeo = createBeveledTatamiGeometry(pw, 0.032, ph, 1, 1);
      frameGeo.rotateX(Math.PI / 2);
      const frame = new THREE.Mesh(frameGeo, mats.gildedBrass);
      pGrp.add(frame);

      const innerShape = new THREE.Shape();
      const hw = pw * 0.40, hh = ph * 0.36;
      innerShape.moveTo(-hw, -hh);
      innerShape.lineTo(hw, -hh);
      innerShape.quadraticCurveTo(hw * 1.08, 0, hw * 0.68, hh * 0.62);
      innerShape.quadraticCurveTo(0, hh * 1.18, 0, hh * 0.92);
      innerShape.quadraticCurveTo(0, hh * 1.18, -hw * 0.68, hh * 0.62);
      innerShape.quadraticCurveTo(-hw * 1.08, 0, -hw, -hh);
      const innerGeo = new THREE.ExtrudeGeometry(innerShape, {
        depth: 0.022,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 3
      });
      innerGeo.center();
      normalizeExtrudeUV(innerGeo, 1, 1);
      const inner = new THREE.Mesh(innerGeo, mats.vermilionLacquerWood);
      inner.position.z = 0.012;
      pGrp.add(inner);
      return pGrp;
    }

    // 正面5区画の格狭間と束柱6本
    const frontPanelTemplate = makeKozamaPanel(0.48, 0.27);
    for (let i = 0; i < 5; i++) {
      const px = (i - 2) * 0.57;
      const p = frontPanelTemplate.clone();
      p.position.set(px, waistCenterY, waistD * 0.5 + 0.006);
      group.add(p);
    }
    const postGeo = createBeveledTatamiGeometry(0.075, 0.085, waistH + 0.02, 1, 1);
    for (let i = 0; i <= 5; i++) {
      const px = -1.425 + i * 0.57;
      const post = new THREE.Mesh(postGeo, mats.darkLacquerWood);
      post.position.set(px, waistCenterY, waistD * 0.5 + 0.008);
      group.add(post);
    }

    // 左右側面3区画ずつの格狭間
    const sidePanelTemplate = makeKozamaPanel(0.40, 0.27);
    [-1, 1].forEach((side) => {
      for (let j = 0; j < 3; j++) {
        const pz = (j - 1) * 0.46;
        const p = sidePanelTemplate.clone();
        p.position.set(side * (waistW * 0.5 + 0.006), waistCenterY, pz);
        p.rotation.y = side * (Math.PI / 2);
        group.add(p);
      }
    });

    // 3. 上段：張り出した黒漆上框天板（上面 y = 0.70m）＋金縁帯
    const underTrimGeo = createBeveledTatamiGeometry(3.22, 1.70, 0.05, 2.0, 1.0);
    const underTrim = new THREE.Mesh(underTrimGeo, mats.gildedBrass);
    underTrim.position.y = 0.585;
    group.add(underTrim);

    const topDeckGeo = createBeveledTatamiGeometry(3.36, 1.82, 0.12, 2.0, 1.0);
    const topDeck = new THREE.Mesh(topDeckGeo, mats.darkLacquerWood);
    topDeck.position.y = 0.64;
    topDeck.castShadow = true;
    topDeck.receiveShadow = true;
    group.add(topDeck);

    // 4. 高欄（左右と奥および前面両脇を囲む欄干＋金色の擬宝珠6個）
    const giboshiGeo = latheFromProfile([
      [0.001, 0.0],
      [0.036, 0.01],
      [0.034, 0.04],
      [0.044, 0.068],
      [0.030, 0.098],
      [0.012, 0.125],
      [0.001, 0.136]
    ], 18);
    const postH = 0.19;
    const koranX = 1.56, koranZFront = 0.80, koranZBack = -0.80;
    const postCoords = [
      [-koranX, koranZFront], [koranX, koranZFront],
      [-koranX, koranZBack],  [koranX, koranZBack],
      [-0.78,   koranZFront], [0.78,   koranZFront]
    ];
    const kPostGeo = new THREE.CylinderGeometry(0.026, 0.028, postH, 14);
    postCoords.forEach(([kx, kz]) => {
      const kp = new THREE.Mesh(kPostGeo, mats.darkLacquerWood);
      kp.position.set(kx, 0.70 + postH * 0.5, kz);
      kp.castShadow = true;
      group.add(kp);

      const gb = new THREE.Mesh(giboshiGeo, mats.gildedBrass);
      gb.position.set(kx, 0.70 + postH - 0.01, kz);
      gb.castShadow = true;
      group.add(gb);
    });

    // 高欄の横架木（ほこぎ：黒漆＆朱漆二段レール）
    function addRail(x1, z1, x2, z2, yOff, rMat, radius) {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len + 0.04, 12), rMat);
      rail.position.set((x1 + x2) * 0.5, 0.70 + yOff, (z1 + z2) * 0.5);
      rail.rotation.z = Math.PI / 2;
      rail.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
      group.add(rail);
    }
    [
      [-koranX, koranZFront, -koranX, koranZBack],
      [ koranX, koranZFront,  koranX, koranZBack],
      [-koranX, koranZBack,   koranX, koranZBack],
      [-koranX, koranZFront, -0.78,   koranZFront],
      [ 0.78,   koranZFront,  koranX, koranZFront]
    ].forEach(([x1, z1, x2, z2]) => {
      addRail(x1, z1, x2, z2, 0.155, mats.darkLacquerWood, 0.018);
      addRail(x1, z1, x2, z2, 0.090, mats.vermilionLacquerWood, 0.013);
    });

    // 5. 正面中央の豪華金襴『三角打敷（うちしき）』（幅1.15m × 垂れ丈0.44m）
    const uchishikiGrp = new THREE.Group();
    uchishikiGrp.position.set(0, 0.702, 0.915);

    // 天板からの水平掛け布
    const topCloth = new THREE.Mesh(createBeveledTatamiGeometry(1.16, 0.34, 0.012, 1.4, 0.5), mats.uchishikiGoldBrocade);
    topCloth.position.set(0, 0.004, -0.16);
    uchishikiGrp.add(topCloth);

    // 緋色の外縁三角布
    const outerTri = new THREE.Shape();
    outerTri.moveTo(-0.58, 0);
    outerTri.lineTo(0.58, 0);
    outerTri.lineTo(0, -0.45);
    outerTri.closePath();
    const outerTriGeo = new THREE.ExtrudeGeometry(outerTri, {
      depth: 0.010,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2
    });
    normalizeExtrudeUV(outerTriGeo, 1.2, 1.0);
    const outerTriMesh = new THREE.Mesh(outerTriGeo, mats.redMosenCarpet);
    outerTriMesh.rotation.x = 0.05; // わずかに手前へ自然なしなり
    outerTriMesh.castShadow = true;
    uchishikiGrp.add(outerTriMesh);

    // 内側の金襴三角本布
    const innerTri = new THREE.Shape();
    innerTri.moveTo(-0.47, -0.02);
    innerTri.lineTo(0.47, -0.02);
    innerTri.lineTo(0, -0.38);
    innerTri.closePath();
    const innerTriGeo = new THREE.ExtrudeGeometry(innerTri, {
      depth: 0.012,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2
    });
    normalizeExtrudeUV(innerTriGeo, 1.2, 1.0);
    const innerTriMesh = new THREE.Mesh(innerTriGeo, mats.uchishikiGoldBrocade);
    innerTriMesh.position.z = 0.005;
    innerTriMesh.rotation.x = 0.05;
    uchishikiGrp.add(innerTriMesh);

    // 下端頂点の金房飾り
    const tipTassel = new THREE.Mesh(
      latheFromProfile([[0.001, 0], [0.024, 0.02], [0.018, 0.08], [0.012, 0.10], [0.001, 0.105]], 14),
      mats.gildedBrass
    );
    tipTassel.position.set(0, -0.54, -0.02);
    uchishikiGrp.add(tipTassel);

    group.add(uchishikiGrp);
    return group;
  }

  // 須弥壇上の本格供物一式（朱漆高杯2基［温州みかん5個／紅白菊落雁5個］・真鍮仏飯器＆茶湯器・金蓮常花1対）
  function buildShumidanOfferings(mats) {
    const group = new THREE.Group();

    // 高杯（たかつき）回転体
    const takatsukiStandGeo = latheFromProfile([
      [0.001, 0.0],
      [0.105, 0.006],
      [0.095, 0.026],
      [0.042, 0.056],
      [0.036, 0.135],
      [0.055, 0.175],
      [0.155, 0.212],
      [0.168, 0.236],
      [0.154, 0.238],
      [0.048, 0.188],
      [0.001, 0.184]
    ], 28);

    // 左高杯：ヘタ窪み付きの温州みかん5個盛り (x = -0.96, z = 0.67 relative to Shumidan center -5.35 -> z = -4.68)
    const leftTaka = new THREE.Group();
    leftTaka.position.set(-0.96, 0, 0.67);
    const tMeshL = new THREE.Mesh(takatsukiStandGeo, mats.vermilionLacquerWood);
    tMeshL.castShadow = true;
    leftTaka.add(tMeshL);
    const goldBandL = new THREE.Mesh(new THREE.TorusGeometry(0.040, 0.007, 8, 20).rotateX(Math.PI / 2), mats.gildedBrass);
    goldBandL.position.y = 0.105;
    leftTaka.add(goldBandL);

    const mikanGeo = new THREE.SphereGeometry(0.046, 20, 14);
    const mPos = mikanGeo.attributes.position;
    for (let i = 0; i < mPos.count; i++) {
      const x = mPos.getX(i), y = mPos.getY(i), z = mPos.getZ(i);
      const r = Math.hypot(x, z);
      const dimple = y > 0 ? -0.007 * Math.exp(-(r * r) / (0.016 * 0.016)) : 0;
      mPos.setXYZ(i, x * 1.08, y * 0.80 + dimple, z * 1.08);
    }
    mikanGeo.computeVertexNormals();
    const calyxGeo = new THREE.CylinderGeometry(0.007, 0.004, 0.006, 6);

    [
      [-0.048, 0.232, -0.042], [0.048, 0.232, -0.042],
      [-0.048, 0.232,  0.046], [0.048, 0.232,  0.046],
      [ 0.0,   0.292,  0.002]
    ].forEach(([mx, my, mz]) => {
      const mk = new THREE.Mesh(mikanGeo, mats.mikanOrange);
      mk.position.set(mx, my, mz);
      mk.castShadow = true;
      const cx = new THREE.Mesh(calyxGeo, mats.leafGreen);
      cx.position.set(mx, my + 0.033, mz);
      leftTaka.add(mk, cx);
    });
    group.add(leftTaka);

    // 右高杯：花弁筋入り紅白菊落雁5個盛り (x = +0.96, z = 0.67 -> world z = -4.68)
    const rightTaka = new THREE.Group();
    rightTaka.position.set(0.96, 0, 0.67);
    const tMeshR = new THREE.Mesh(takatsukiStandGeo, mats.vermilionLacquerWood);
    tMeshR.castShadow = true;
    rightTaka.add(tMeshR);
    const goldBandR = goldBandL.clone();
    rightTaka.add(goldBandR);

    const rakuganGeo = createNerikiriWagashiGeometry(8, 0.046);
    [
      [-0.048, 0.205, -0.042, false], [0.048, 0.205, -0.042, true],
      [-0.048, 0.205,  0.046, true],  [0.048, 0.205,  0.046, false],
      [ 0.0,   0.258,  0.002, true]
    ].forEach(([rx, ry, rz, isPink]) => {
      const rk = new THREE.Mesh(rakuganGeo, isPink ? mats.smokeCloudPink : mats.warmCreamCeramic);
      rk.position.set(rx, ry, rz);
      rk.castShadow = true;
      rightTaka.add(rk);
    });
    group.add(rightTaka);

    // 中央前：真鍮製『仏飯器（山盛り白飯）』＆『茶湯器（宝珠蓋つき）』（x = ±0.32, world z = -4.62）
    const buppankiGeo = latheFromProfile([
      [0.001, 0.0],
      [0.055, 0.004],
      [0.024, 0.036],
      [0.028, 0.072],
      [0.068, 0.112],
      [0.062, 0.115],
      [0.001, 0.095]
    ], 22);
    const buppanGrp = new THREE.Group();
    buppanGrp.position.set(-0.32, 0, 0.73);
    const buppanCup = new THREE.Mesh(buppankiGeo, mats.gildedBrass);
    buppanCup.castShadow = true;
    const riceMound = new THREE.Mesh(new THREE.SphereGeometry(0.054, 18, 14), mats.warmCreamCeramic);
    riceMound.scale.set(1.0, 1.15, 1.0);
    riceMound.position.y = 0.122;
    buppanGrp.add(buppanCup, riceMound);
    group.add(buppanGrp);

    const chatouGrp = new THREE.Group();
    chatouGrp.position.set(0.32, 0, 0.73);
    const chatouCup = new THREE.Mesh(buppankiGeo, mats.gildedBrass);
    chatouCup.castShadow = true;
    const chatouLid = new THREE.Mesh(
      latheFromProfile([[0.001, 0], [0.072, 0.006], [0.048, 0.034], [0.014, 0.052], [0.018, 0.068], [0.001, 0.078]], 20),
      mats.gildedBrass
    );
    chatouLid.position.y = 0.112;
    chatouGrp.add(chatouCup, chatouLid);
    group.add(chatouGrp);

    // 左右奥寄りの金色蓮華『常花（じょうか）』1対（x = ±1.30, world z = -5.05）
    const jokaVaseGeo = latheFromProfile([
      [0.001, 0.0],
      [0.072, 0.005],
      [0.055, 0.035],
      [0.088, 0.105],
      [0.054, 0.185],
      [0.076, 0.225],
      [0.001, 0.215]
    ], 22);
    const jokaBloomGeo = createChrysanthemumFlowerGeometry();

    [-1.30, 1.30].forEach((jx) => {
      const jGrp = new THREE.Group();
      jGrp.position.set(jx, 0, 0.30);
      const jVase = new THREE.Mesh(jokaVaseGeo, mats.darkLacquerWood);
      jVase.castShadow = true;
      jGrp.add(jVase);

      [
        [0, 0.44, 0, 1.35],
        [-0.075, 0.36, 0.03, 1.05],
        [ 0.075, 0.37, 0.03, 1.05],
        [-0.045, 0.31, 0.065, 0.92],
        [ 0.050, 0.32, -0.04, 0.95]
      ].forEach(([bx, by, bz, bsc]) => {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, by - 0.18, 8), mats.gildedBrass);
        stem.position.set(bx * 0.5, 0.19 + (by - 0.18) * 0.5, bz * 0.5);
        stem.rotation.z = -bx * 0.85;
        stem.rotation.x = bz * 0.85;
        const bloom = new THREE.Mesh(jokaBloomGeo, mats.gildedBrass);
        bloom.position.set(bx, by, bz);
        bloom.scale.setScalar(bsc);
        bloom.rotation.x = 0.22;
        jGrp.add(stem, bloom);
      });
      group.add(jGrp);
    });

    return group;
  }

  // 奥の本尊『金色の仏像』本格彫刻造形（多段蓮華座54弁・衣文ドレープ・福耳/白毫/螺髪54粒・定印両手・二重透かし光背＋火炎飾り9個）
  function buildSmilingBuddhaStatue(mats) {
    const group = new THREE.Group();

    // 1. 多段蓮華座（框座・敷茄子・華盤、総高 0.58m）
    const octPlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.82, 0.11, 8), mats.darkLacquerWood);
    octPlinth.position.y = 0.055;
    octPlinth.castShadow = true;
    octPlinth.receiveShadow = true;
    group.add(octPlinth);

    const baseGeo = latheFromProfile([
      [0.001, 0.10],
      [0.70, 0.11],
      [0.64, 0.20],
      [0.42, 0.28],
      [0.39, 0.36],
      [0.58, 0.46],
      [0.62, 0.56],
      [0.56, 0.58],
      [0.001, 0.58]
    ], 40);
    const baseMesh = new THREE.Mesh(baseGeo, mats.gildedBrass);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    group.add(baseMesh);

    // 蓮弁ジオメトリ（先端が優雅に反り返る肉厚花弁）
    const petalShape = new THREE.Shape();
    petalShape.moveTo(0, 0);
    petalShape.quadraticCurveTo(0.115, 0.10, 0.085, 0.25);
    petalShape.quadraticCurveTo(0, 0.33, -0.085, 0.25);
    petalShape.quadraticCurveTo(-0.115, 0.10, 0, 0);
    const petalGeo = new THREE.ExtrudeGeometry(petalShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.011,
      bevelSize: 0.011,
      bevelSegments: 2,
      curveSegments: 6
    });
    const pPos = petalGeo.attributes.position;
    for (let i = 0; i < pPos.count; i++) {
      const py = pPos.getY(i);
      const pz = pPos.getZ(i);
      pPos.setZ(i, pz + Math.pow(Math.max(0, py / 0.33), 2.2) * 0.042);
    }
    petalGeo.computeVertexNormals();
    normalizeExtrudeUV(petalGeo, 1, 1);

    // 反花（下向き18枚）＋上向き二重蓮弁（外層18枚・内層18枚）＝計54枚 InstancedMesh
    const petalInstanced = new THREE.InstancedMesh(petalGeo, mats.lotusPetalGoldInstanced, 54);
    const dummy = new THREE.Object3D();
    let pIdx = 0;
    // 下段 反花 18枚
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      dummy.position.set(Math.sin(ang) * 0.62, 0.25, Math.cos(ang) * 0.62);
      dummy.rotation.set(Math.PI * 0.72, ang, 0);
      dummy.scale.set(0.88, 0.78, 0.88);
      dummy.updateMatrix();
      petalInstanced.setMatrixAt(pIdx++, dummy.matrix);
    }
    // 上段 外層18枚＋内層18枚
    for (let ring = 0; ring < 2; ring++) {
      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2 + ring * (Math.PI / 18);
        const rad = ring === 0 ? 0.60 : 0.54;
        dummy.position.set(Math.sin(ang) * rad, 0.36 + ring * 0.085, Math.cos(ang) * rad);
        dummy.rotation.set(0.46 - ring * 0.16, ang, 0);
        dummy.scale.set(1.0, 1.0, 1.0);
        dummy.updateMatrix();
        petalInstanced.setMatrixAt(pIdx++, dummy.matrix);
      }
    }
    petalInstanced.castShadow = true;
    group.add(petalInstanced);

    // 2. 坐像本体の衣文（えもん）彫刻（結跏趺坐の両膝張り出し横幅1.04m ＋ 高分割56×36ドレープ皺変位）
    const kneesGrp = new THREE.Group();
    kneesGrp.position.y = 0.66;
    [-1, 1].forEach((side) => {
      const kneeGeo = new THREE.SphereGeometry(0.28, 32, 22);
      const kp = kneeGeo.attributes.position;
      for (let i = 0; i < kp.count; i++) {
        const x = kp.getX(i), y = kp.getY(i), z = kp.getZ(i);
        const fold = 1.0 + 0.045 * Math.sin(x * 26 + y * 18);
        kp.setXYZ(i, x * 1.38 * fold, y * 0.62, z * 1.16 * fold);
      }
      kneeGeo.computeVertexNormals();
      const knee = new THREE.Mesh(kneeGeo, mats.buddhaGoldLeaf);
      knee.position.set(side * 0.24, 0.02, 0.08);
      knee.rotation.y = -side * 0.28;
      knee.castShadow = true;
      knee.receiveShadow = true;
      kneesGrp.add(knee);
    });
    group.add(kneesGrp);

    // 高分割トルソー＋左肩から胸・腹へ流れる納衣・袈裟の衣文彫り皺
    const torsoProfile = [];
    const hSteps = 36;
    for (let s = 0; s <= hSteps; s++) {
      const t = s / hSteps; // 0..1 (y = 0.56 .. 1.48)
      const y = 0.56 + t * 0.92;
      let r;
      if (t < 0.04) r = 0.001 + (t / 0.04) * 0.48;
      else if (t < 0.35) r = 0.48 - ((t - 0.04) / 0.31) * 0.11;
      else if (t < 0.72) r = 0.37 + Math.sin(((t - 0.35) / 0.37) * Math.PI) * 0.055;
      else if (t < 0.95) r = 0.39 * (1 - ((t - 0.72) / 0.23) * 0.68);
      else r = 0.125 * (1 - (t - 0.95) / 0.05) + 0.001;
      torsoProfile.push([r, y]);
    }
    const bodyGeo = latheFromProfile(torsoProfile, 56);
    const bPos = bodyGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const x = bPos.getX(i), y = bPos.getY(i), z = bPos.getZ(i);
      const r = Math.hypot(x, z);
      if (r > 0.06 && y > 0.60 && y < 1.43) {
        // 肩幅を横に豊かに張り、前後の厚みを整えつつ、斜めに流れる衣文ひだを刻む
        const sx = x * 1.12;
        const sz = z * 0.88;
        const diagPhase = sx * 15.0 + y * 21.0 + (sz > 0 ? 0 : 1.5);
        const foldWave = 0.016 * Math.sin(diagPhase) + 0.007 * Math.sin(diagPhase * 2.0);
        const chestOpen = (sz > 0.08 && Math.abs(sx) < 0.13 && y > 1.12) ? -0.022 : 0;
        const scaleR = 1.0 + (foldWave + chestOpen) / Math.max(0.15, r);
        bPos.setXYZ(i, sx * scaleR, y, sz * scaleR);
      }
    }
    bodyGeo.computeVertexNormals();
    const bodyMesh = new THREE.Mesh(bodyGeo, mats.buddhaGoldLeaf);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    group.add(bodyMesh);

    // 左肩から右脇へ斜めに掛かる立体袈裟ドレープ帯
    const kesaSash = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.042, 14, 36), mats.buddhaGoldLeaf);
    kesaSash.position.set(-0.04, 1.14, 0.01);
    kesaSash.scale.set(1.06, 1.18, 0.90);
    kesaSash.rotation.set(Math.PI * 0.34, 0.22, -0.44);
    kesaSash.castShadow = true;
    group.add(kesaSash);

    // 3. 首の三道（3本の彫り溝）とお顔・福耳・白毫・螺髪54粒
    const neckGeo = latheFromProfile([
      [0.145, 1.41],
      [0.132, 1.44],
      [0.138, 1.46],
      [0.128, 1.48],
      [0.136, 1.50],
      [0.128, 1.52],
      [0.142, 1.56]
    ], 28);
    const neckMesh = new THREE.Mesh(neckGeo, mats.buddhaGoldLeaf);
    group.add(neckMesh);

    const headGeo = new THREE.SphereGeometry(0.30, 36, 28);
    headGeo.scale(0.98, 1.04, 0.96);
    const headMesh = new THREE.Mesh(headGeo, mats.buddhaGoldLeaf);
    headMesh.position.y = 1.72;
    headMesh.castShadow = true;
    group.add(headMesh);

    // 肉髻（にっけい）
    const topKnot = new THREE.Mesh(new THREE.SphereGeometry(0.145, 24, 18), mats.buddhaGoldLeaf);
    topKnot.scale.set(1.05, 0.82, 1.05);
    topKnot.position.set(0, 2.00, -0.02);
    group.add(topKnot);

    // 螺髪（らほつ）54粒の渦巻き粒を半球フィボナッチ配列で密植（InstancedMesh）
    const curlGeo = new THREE.SphereGeometry(0.038, 10, 8);
    const rahotsuInst = new THREE.InstancedMesh(curlGeo, mats.buddhaRahotsuInstanced, 54);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    let rCount = 0;
    for (let i = 0; rCount < 54 && i < 120; i++) {
      const t = i / 74;
      const yLocal = 1.0 - t * 1.02; // 頭頂(+1.0)から側頭・後頭部(-0.02)まで
      if (yLocal < -0.15) break;
      const radAtY = Math.sqrt(Math.max(0, 1 - yLocal * yLocal));
      const theta = i * goldenAngle;
      const lx = Math.cos(theta) * radAtY;
      const lz = Math.sin(theta) * radAtY;

      // お顔正面（lz > 0.30 かつ yLocal < 0.56）は避けて額の生え際ラインを作る
      if (lz > 0.28 && yLocal < 0.56) continue;

      const isTopKnot = yLocal > 0.80;
      const px = lx * (isTopKnot ? 0.21 : 0.295);
      const py = 1.73 + yLocal * 0.30 + (isTopKnot ? 0.04 : 0);
      const pz = lz * (isTopKnot ? 0.21 : 0.285) - 0.015;

      dummy.position.set(px, py, pz);
      dummy.rotation.set(0, theta, 0);
      dummy.scale.setScalar(isTopKnot ? 0.86 : 1.05);
      dummy.updateMatrix();
      rahotsuInst.setMatrixAt(rCount++, dummy.matrix);
    }
    while (rCount < 54) {
      dummy.position.set(0, 2.04, -0.02);
      dummy.scale.setScalar(0.8);
      dummy.updateMatrix();
      rahotsuInst.setMatrixAt(rCount++, dummy.matrix);
    }
    rahotsuInst.castShadow = true;
    group.add(rahotsuInst);

    // 長い福耳（左右の耳朶）
    [-1, 1].forEach((side) => {
      const earGrp = new THREE.Group();
      earGrp.position.set(side * 0.295, 1.70, 0.01);
      const upperEar = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 12), mats.buddhaGoldLeaf);
      upperEar.scale.set(0.55, 1.35, 0.78);
      const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 12), mats.buddhaGoldLeaf);
      lobe.scale.set(0.62, 1.65, 0.72);
      lobe.position.set(side * 0.008, -0.095, 0.01);
      earGrp.add(upperEar, lobe);
      group.add(earGrp);
    });

    // 穏やかな鼻梁・額の白毫（びゃくごう）・半眼の瞼と慈愛の微笑み
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.032, 14, 12), mats.buddhaGoldLeaf);
    nose.scale.set(0.75, 1.45, 0.95);
    nose.position.set(0, 1.70, 0.292);
    group.add(nose);

    const byakugo = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 10), mats.orinBrassPolished);
    byakugo.position.set(0, 1.825, 0.276);
    group.add(byakugo);

    const eyeArcGeo = new THREE.TorusGeometry(0.052, 0.009, 10, 20, Math.PI * 0.85);
    const eyeL = new THREE.Mesh(eyeArcGeo, mats.darkLacquerWood);
    eyeL.position.set(-0.105, 1.73, 0.275);
    eyeL.rotation.z = 0.12;
    const eyeR = new THREE.Mesh(eyeArcGeo, mats.darkLacquerWood);
    eyeR.position.set(0.105, 1.73, 0.275);
    eyeR.rotation.z = 0.12;
    const mouthArcGeo = new THREE.TorusGeometry(0.048, 0.009, 10, 20, Math.PI * 0.82);
    const mouth = new THREE.Mesh(mouthArcGeo, mats.darkLacquerWood);
    mouth.position.set(0, 1.645, 0.280);
    mouth.rotation.z = Math.PI + 0.15;
    group.add(eyeL, eyeR, mouth);

    // 4. 定印の両手（左右の袖ドレープ＋腹前で優しく重ねた両掌と親指の輪）
    const mudraGrp = new THREE.Group();
    mudraGrp.position.set(0, 0.84, 0.34);
    [-1, 1].forEach((side) => {
      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.095, 0.30, 18), mats.buddhaGoldLeaf);
      forearm.position.set(side * 0.20, 0.09, -0.09);
      forearm.rotation.z = side * 0.82;
      forearm.rotation.x = 0.42;
      forearm.castShadow = true;

      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.078, 16, 12), mats.buddhaGoldLeaf);
      palm.scale.set(1.35, 0.42, 0.88);
      palm.position.set(side * 0.045, side > 0 ? 0.018 : 0.0, 0.03);
      palm.rotation.z = -side * 0.12;
      mudraGrp.add(forearm, palm);
    });
    const thumbLoop = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.013, 10, 18), mats.buddhaGoldLeaf);
    thumbLoop.position.set(0, 0.048, 0.035);
    mudraGrp.add(thumbLoop);
    group.add(mudraGrp);

    // 5. 二重透かし彫り宝珠光背（頭光＋身光＋9個の火炎・飛天唐草フィニアル飾り）
    const haloGroup = new THREE.Group();
    haloGroup.position.set(0, 1.48, -0.36);

    // 身光（外宝珠枠）
    const outerShape = new THREE.Shape();
    outerShape.moveTo(0, -0.92);
    outerShape.bezierCurveTo(1.02, -0.78, 1.12, 0.42, 0, 1.18);
    outerShape.bezierCurveTo(-1.12, 0.42, -1.02, -0.78, 0, -0.92);
    const outerHole = new THREE.Path();
    outerHole.moveTo(0, -0.78);
    outerHole.bezierCurveTo(0.84, -0.66, 0.92, 0.34, 0, 0.98);
    outerHole.bezierCurveTo(-0.92, 0.34, -0.84, -0.66, 0, -0.78);
    outerShape.holes.push(outerHole);

    const outerHaloGeo = new THREE.ExtrudeGeometry(outerShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.014,
      bevelSegments: 4,
      curveSegments: 32
    });
    normalizeExtrudeUV(outerHaloGeo, 2, 2);
    const outerHaloMesh = new THREE.Mesh(outerHaloGeo, mats.gildedBrass);
    outerHaloMesh.position.z = -0.02;
    outerHaloMesh.castShadow = true;
    haloGroup.add(outerHaloMesh);

    // 内側唐草透かし宝珠リング
    const innerRingShape = new THREE.Shape();
    innerRingShape.moveTo(0, -0.66);
    innerRingShape.bezierCurveTo(0.68, -0.55, 0.74, 0.25, 0, 0.78);
    innerRingShape.bezierCurveTo(-0.74, 0.25, -0.68, -0.55, 0, -0.66);
    const innerRingHole = new THREE.Path();
    innerRingHole.moveTo(0, -0.56);
    innerRingHole.bezierCurveTo(0.56, -0.46, 0.62, 0.18, 0, 0.64);
    innerRingHole.bezierCurveTo(-0.62, 0.18, -0.56, -0.46, 0, -0.56);
    innerRingShape.holes.push(innerRingHole);

    const innerHaloGeo = new THREE.ExtrudeGeometry(innerRingShape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.009,
      bevelSize: 0.009,
      bevelSegments: 3,
      curveSegments: 28
    });
    normalizeExtrudeUV(innerHaloGeo, 2, 2);
    const innerHaloMesh = new THREE.Mesh(innerHaloGeo, mats.gildedBrass);
    innerHaloMesh.position.z = -0.01;
    innerHaloMesh.castShadow = true;
    haloGroup.add(innerHaloMesh);

    // 頭光（頭部背後の二重金輪＋8本の蓮華スポーク透かし）
    const zukoY = 0.26;
    const zukoOuter = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.024, 12, 36), mats.gildedBrass);
    zukoOuter.position.set(0, zukoY, 0.02);
    zukoOuter.castShadow = true;
    const zukoInner = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.018, 10, 28), mats.gildedBrass);
    zukoInner.position.set(0, zukoY, 0.02);
    haloGroup.add(zukoOuter, zukoInner);

    const spokeGeo = new THREE.CylinderGeometry(0.012, 0.016, 0.82, 8);
    for (let k = 0; k < 8; k++) {
      const sp = new THREE.Mesh(spokeGeo, mats.gildedBrass);
      sp.position.set(0, zukoY, 0.015);
      sp.rotation.z = (k / 8) * Math.PI;
      sp.castShadow = true;
      haloGroup.add(sp);
    }

    // 身光と内輪をつなぐ唐草スポーク
    for (let k = 0; k < 10; k++) {
      const ang = -Math.PI * 0.35 + (k / 9) * Math.PI * 1.70;
      const strut = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.012, 8, 16), mats.gildedBrass);
      strut.position.set(Math.cos(ang) * 0.72, -0.06 + Math.sin(ang) * 0.76, 0);
      haloGroup.add(strut);
    }

    // 外周を彩る9個の火炎・唐草フィニアル飾り
    const flameShape = new THREE.Shape();
    flameShape.moveTo(0, 0);
    flameShape.quadraticCurveTo(0.09, 0.06, 0.05, 0.16);
    flameShape.quadraticCurveTo(0.11, 0.22, 0.0, 0.30);
    flameShape.quadraticCurveTo(-0.04, 0.18, -0.03, 0.08);
    flameShape.closePath();
    const flameFinialGeo = new THREE.ExtrudeGeometry(flameShape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2
    });
    normalizeExtrudeUV(flameFinialGeo, 1, 1);

    const finialAngles = [-0.45, -0.15, 0.18, 0.52];
    [-1, 1].forEach((side) => {
      finialAngles.forEach((fa) => {
        const rx = side * Math.cos(fa) * 0.94;
        const ry = -0.06 + Math.sin(fa) * 0.88;
        const fin = new THREE.Mesh(flameFinialGeo, mats.gildedBrass);
        fin.position.set(rx, ry, -0.01);
        fin.scale.set(side, 1, 1);
        fin.rotation.z = -side * (0.35 - fa * 0.45);
        fin.castShadow = true;
        haloGroup.add(fin);
      });
    });
    // 頂上の宝珠火炎フィニアル（9個目）
    const topFinial = new THREE.Mesh(
      latheFromProfile([[0.001, 0], [0.065, 0.04], [0.082, 0.11], [0.035, 0.22], [0.001, 0.30]], 18),
      mats.gildedBrass
    );
    topFinial.position.set(0, 1.15, 0);
    topFinial.castShadow = true;
    haloGroup.add(topFinial);

    group.add(haloGroup);
    return { group, haloMesh: haloGroup };
  }

  // 本尊頭上から吊り下がる八角形黒漆×金箔彫刻『天蓋（てんがい）』＋瓔珞（ようらく）8本
  function buildTengaiCanopy(mats) {
    const group = new THREE.Group();
    const radius = 0.98; // 直径 1.96m

    // 吊り軸
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.95, 12), mats.gildedBrass);
    rod.position.y = 0.52;
    group.add(rod);

    // 八角形反り屋根天蓋本体
    const canopyRoof = new THREE.Mesh(new THREE.CylinderGeometry(0.42, radius, 0.24, 8, 1, false), mats.darkLacquerWood);
    canopyRoof.position.y = 0.12;
    canopyRoof.castShadow = true;
    group.add(canopyRoof);

    // 朱漆と金箔の内天井格縁・垂れ幕枠
    const innerRim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.98, radius * 0.95, 0.11, 8, 1, true), mats.vermilionLacquerWood);
    innerRim.material = mats.vermilionLacquerWood;
    innerRim.position.y = -0.02;
    group.add(innerRim);

    const goldBorder = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.93, 0.026, 8, 8).rotateX(Math.PI / 2), mats.gildedBrass);
    goldBorder.rotation.z = Math.PI / 8;
    goldBorder.position.y = 0.01;
    group.add(goldBorder);

    // 中央の蓮華吊り宝珠
    const centerBoss = new THREE.Mesh(
      latheFromProfile([[0.001, -0.18], [0.05, -0.11], [0.16, -0.02], [0.001, 0.02]], 18),
      mats.gildedBrass
    );
    group.add(centerBoss);

    // 八隅から揺れ下がる金色の鎖飾り『瓔珞（ようらく）』8本
    const beadGeo = new THREE.OctahedronGeometry(0.024, 1);
    const dropBellGeo = latheFromProfile([[0.001, 0], [0.032, 0.01], [0.020, 0.055], [0.001, 0.07]], 12);
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const cx = Math.cos(ang) * (radius * 0.92);
      const cz = Math.sin(ang) * (radius * 0.92);

      // 隅の反り蕨手飾り
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), mats.gildedBrass);
      tip.position.set(cx * 1.04, 0.03, cz * 1.04);
      group.add(tip);

      // 5連の宝珠鎖
      const chainLine = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.56, 6), mats.gildedBrass);
      chainLine.position.set(cx, -0.28, cz);
      group.add(chainLine);

      for (let b = 0; b < 4; b++) {
        const bead = new THREE.Mesh(beadGeo, mats.gildedBrass);
        bead.position.set(cx, -0.09 - b * 0.12, cz);
        group.add(bead);
      }
      const bell = new THREE.Mesh(dropBellGeo, mats.gildedBrass);
      bell.position.set(cx, -0.58, cz);
      group.add(bell);
    }

    return group;
  }

  // 和装の角丸『袂（たもと）』袖メッシュ生成ヘルパー
  function createKimonoTamotoGeometry(thickX, dropY, depthZ) {
    const tx = thickX || 0.085;
    const dy = dropY || 0.21;
    const dz = depthZ || 0.155;
    // 側面（YZ平面）で肩から手首へ向かい、下が丸く垂れる和装の袂シルエット
    const s = new THREE.Shape();
    const hz = dz * 0.5;
    s.moveTo(-hz, 0.05);
    s.lineTo(hz, 0.05);
    s.lineTo(hz, -dy * 0.55);
    s.quadraticCurveTo(hz, -dy, 0.01, -dy);
    s.quadraticCurveTo(-hz, -dy * 0.92, -hz, -dy * 0.25);
    s.closePath();

    const geo = new THREE.ExtrudeGeometry(s, {
      depth: tx * 0.64,
      bevelEnabled: true,
      bevelThickness: tx * 0.18,
      bevelSize: 0.016,
      bevelSegments: 2,
      curveSegments: 8
    });
    geo.rotateY(Math.PI / 2);
    geo.center();
    normalizeExtrudeUV(geo, 0.8, 0.8);
    return geo;
  }

  // 主人公リグ（正面＝-Z、背面＝+Z：白半衿・振袖袂・5本縦襞袴＆腰板・蝶々文庫帯＋垂れ帯・8房立体おかっぱ＋鹿の子髪飾り）
  function buildProtagonistRig(mats) {
    const root = new THREE.Group();

    // 足元のぐらぐら波紋リング（最大3重）
    const rippleGroup = new THREE.Group();
    rippleGroup.position.y = 0.018;
    const ripples = [];
    for (let i = 0; i < 3; i++) {
      const rGeo = new THREE.TorusGeometry(0.32 + i * 0.15, 0.022 - i * 0.003, 14, 42);
      rGeo.rotateX(Math.PI / 2);
      const rMat = i % 2 === 0 ? mats.wobbleRippleYellow : mats.wobbleRippleCyan;
      const ring = new THREE.Mesh(rGeo, rMat);
      ring.visible = i === 0;
      rippleGroup.add(ring);
      ripples.push(ring);
    }
    root.add(rippleGroup);

    // 過負荷尻もち時に膝周りを回る星輪
    const dizzyGroup = new THREE.Group();
    dizzyGroup.position.y = 0.42;
    dizzyGroup.visible = false;
    for (let i = 0; i < 5; i++) {
      const starOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 1), i % 2 === 0 ? mats.wobbleRippleYellow : mats.wobbleRippleCyan);
      const a = (i / 5) * Math.PI * 2;
      starOrb.position.set(Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36);
      dizzyGroup.add(starOrb);
    }
    root.add(dizzyGroup);

    // 足裏直下に密着する乗算接触影（出発座布団の金襴と白房を覆い隠さない適正半径 0.64m）
    const aoGeo = new THREE.PlaneGeometry(0.66, 0.66);
    aoGeo.rotateX(-Math.PI / 2);
    const aoMesh = new THREE.Mesh(aoGeo, mats.contactAOSingle);
    aoMesh.position.y = 0.005;
    root.add(aoMesh);

    // 脚・膝ピボット
    const legPivot = new THREE.Group();
    root.add(legPivot);

    const footGeo = new THREE.SphereGeometry(0.092, 22, 16);
    footGeo.scale(0.92, 0.56, 1.44);
    const leftFoot = new THREE.Mesh(footGeo, mats.whiteTabiSocks);
    leftFoot.position.set(-0.125, 0.052, -0.02);
    leftFoot.castShadow = true;
    const rightFoot = new THREE.Mesh(footGeo, mats.whiteTabiSocks);
    rightFoot.position.set(0.125, 0.052, -0.02);
    rightFoot.castShadow = true;
    legPivot.add(leftFoot, rightFoot);

    // 5本の縦襞（ひだ）を刻んだ立体袴（36分割回転体＋cos(5θ)折り目変位）＋背中の腰板
    const hakamaProfile = [];
    for (let s = 0; s <= 14; s++) {
      const t = s / 14;
      const y = 0.075 + t * 0.425;
      const r = t < 0.06 ? 0.001 + (t / 0.06) * 0.275
        : (t > 0.95 ? 0.195 * (1 - (t - 0.95) / 0.05) + 0.001 : 0.275 - t * 0.080);
      hakamaProfile.push([r, y]);
    }
    const hakamaGeo = latheFromProfile(hakamaProfile, 40);
    const hPos = hakamaGeo.attributes.position;
    for (let i = 0; i < hPos.count; i++) {
      const x = hPos.getX(i), y = hPos.getY(i), z = hPos.getZ(i);
      const r = Math.hypot(x, z);
      if (r > 0.05 && y > 0.09 && y < 0.48) {
        const theta = Math.atan2(x, z);
        const pleatAmp = 0.016 * (1.0 - (y - 0.08) / 0.46);
        // 前後に5本のシャープな袴ひだ
        const pleat = Math.cos(theta * 5) * pleatAmp;
        const sc = (r + pleat) / r;
        hPos.setXYZ(i, x * sc * 1.04, y, z * sc * 0.96);
      }
    }
    hakamaGeo.computeVertexNormals();
    const hakamaMesh = new THREE.Mesh(hakamaGeo, mats.heroHakamaTeal);
    hakamaMesh.castShadow = true;
    hakamaMesh.receiveShadow = true;
    legPivot.add(hakamaMesh);

    // 袴背面の台形『腰板（こしいた）』
    const koshiItaGeo = createBeveledTatamiGeometry(0.18, 0.032, 0.10, 1, 1);
    const koshiIta = new THREE.Mesh(koshiItaGeo, mats.heroHakamaTeal);
    koshiIta.position.set(0, 0.48, 0.188);
    koshiIta.rotation.x = -0.15;
    legPivot.add(koshiIta);

    // 腰・上体ピボット
    const torsoPivot = new THREE.Group();
    torsoPivot.position.y = 0.46;
    legPivot.add(torsoPivot);

    const torsoGeo = latheFromProfile([
      [0.001, 0.0],
      [0.205, 0.03],
      [0.232, 0.18],
      [0.195, 0.34],
      [0.105, 0.42],
      [0.001, 0.43]
    ], 32);
    const torsoMesh = new THREE.Mesh(torsoGeo, mats.heroKimonoCoral);
    torsoMesh.scale.set(1.06, 1.0, 0.92);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    torsoPivot.add(torsoMesh);

    // 首と白半衿（後ろ斜めカメラからうなじと白半衿がくっきり映える）
    const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.050, 0.058, 0.095, 18), mats.characterSkin);
    neckMesh.position.set(0, 0.455, 0.005);
    torsoPivot.add(neckMesh);

    const haneriRing = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.025, 12, 26).rotateX(Math.PI / 2), mats.whiteHaneriSilk);
    haneriRing.position.set(0, 0.415, 0.015);
    haneriRing.rotation.x = 0.18; // 後ろ（+Z側）へ衣紋を少し抜く
    haneriRing.scale.set(1.02, 1.15, 1.12);
    torsoPivot.add(haneriRing);

    const outerCollar = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.020, 10, 26).rotateX(Math.PI / 2), mats.heroKimonoCoral);
    outerCollar.position.set(0, 0.395, 0.018);
    outerCollar.rotation.x = 0.20;
    torsoPivot.add(outerCollar);

    // 腰回りの金襴帯胴巻き＋背中で大きく揺れる『蝶々文庫帯＋2本の垂れ帯』
    const obiBand = new THREE.Mesh(new THREE.CylinderGeometry(0.214, 0.218, 0.12, 28), mats.zabutonHeroGold);
    obiBand.scale.set(1.06, 1.0, 0.93);
    obiBand.position.y = 0.085;
    obiBand.castShadow = true;
    torsoPivot.add(obiBand);

    const obiBow = new THREE.Group();
    obiBow.position.set(0, 0.135, 0.212);
    const wingShape = roundedRectShape(0.18, 0.11, 0.036);
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 3
    });
    wingGeo.center();
    normalizeExtrudeUV(wingGeo, 0.8, 0.6);

    [-1, 1].forEach((side) => {
      const wing = new THREE.Mesh(wingGeo, mats.zabutonHeroGold);
      wing.position.set(side * 0.098, 0.025, 0.01);
      wing.rotation.set(-0.14, -side * 0.28, -side * 0.26);
      wing.castShadow = true;
      obiBow.add(wing);

      // 下へ優雅に垂れる2本の垂れ帯
      const tailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.03, 0.0, 0.01),
        new THREE.Vector3(side * 0.055, -0.095, 0.038),
        new THREE.Vector3(side * 0.072, -0.205, 0.025)
      ]);
      const tailGeo = new THREE.TubeGeometry(tailCurve, 14, 0.032, 8, false);
      tailGeo.scale(1.25, 1.0, 0.36);
      const tail = new THREE.Mesh(tailGeo, mats.zabutonHeroGold);
      tail.castShadow = true;
      obiBow.add(tail);
    });
    const knotGeo = createBeveledTatamiGeometry(0.088, 0.072, 0.085, 0.5, 0.5);
    const knot = new THREE.Mesh(knotGeo, mats.zabutonHeroGold);
    knot.position.set(0, 0.015, 0.024);
    knot.castShadow = true;
    obiBow.add(knot);
    torsoPivot.add(obiBow);

    // 頭部ピボット（8房の立体おかっぱ毛束＋頭頂お団子＋朱と金の鹿の子髪飾り）
    const headGroup = new THREE.Group();
    headGroup.position.y = 0.605;
    torsoPivot.add(headGroup);

    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.192, 32, 24), mats.characterSkin);
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    // 頭頂ベースヘアキャップ
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.203, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.52),
      mats.characterHairDark
    );
    hairCap.rotation.x = -0.10;
    hairCap.castShadow = true;
    headGroup.add(hairCap);

    // 後ろ姿に立体的な毛束陰影をつくる8房のおかっぱボブ毛束（正面顔 -Z を避けて側頭〜後頭部 +Z を包む）
    const lockGeo = latheFromProfile([
      [0.001, -0.115],
      [0.048, -0.095],
      [0.064, -0.02],
      [0.058, 0.08],
      [0.036, 0.15],
      [0.001, 0.17]
    ], 14);
    for (let k = 0; k < 8; k++) {
      // -118度 〜 +118度（0度 = 背面 +Z）
      const ang = ((k / 7) - 0.5) * Math.PI * 1.32;
      const lock = new THREE.Mesh(lockGeo, mats.characterHairDark);
      lock.position.set(Math.sin(ang) * 0.168, -0.015, Math.cos(ang) * 0.168);
      lock.rotation.y = ang;
      lock.rotation.x = 0.16; // 毛先が内側（首元）へ可愛くカール
      lock.scale.set(1.08, 1.0, 0.72);
      lock.castShadow = true;
      headGroup.add(lock);
    }

    // 前髪ぱっつん房（-Z側）
    for (let b = -1; b <= 1; b++) {
      const bang = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 10), mats.characterHairDark);
      bang.scale.set(1.15, 0.92, 0.55);
      bang.position.set(b * 0.068, 0.105, -0.168 + Math.abs(b) * 0.015);
      bang.rotation.x = 0.28;
      headGroup.add(bang);
    }

    // 頭頂お団子＋朱珊瑚と金の鹿の子髪飾り・玉かんざし（主役識別マーカー）
    const topBun = new THREE.Mesh(new THREE.SphereGeometry(0.078, 22, 16), mats.characterHairDark);
    topBun.scale.set(1.08, 0.92, 1.08);
    topBun.position.set(0, 0.215, 0.02);
    topBun.castShadow = true;
    headGroup.add(topBun);

    const kanokoTie = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.020, 12, 24).rotateX(Math.PI / 2), mats.heroKimonoCoral);
    kanokoTie.position.set(0, 0.168, 0.02);
    kanokoTie.rotation.x = -0.12;
    headGroup.add(kanokoTie);

    const kanzashiPin = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.19, 8), mats.gildedBrass);
    kanzashiPin.position.set(0.01, 0.185, 0.03);
    kanzashiPin.rotation.z = Math.PI * 0.43;
    const kanzashiOrbL = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 12), mats.zabutonHeroGold);
    kanzashiOrbL.position.set(-0.092, 0.165, 0.03);
    const kanzashiOrbR = new THREE.Mesh(new THREE.SphereGeometry(0.020, 14, 12), mats.heroKimonoCoral);
    kanzashiOrbR.position.set(0.105, 0.205, 0.03);
    headGroup.add(kanzashiPin, kanzashiOrbL, kanzashiOrbR);

    // 顔パーツ（正面 -Z 側）
    const eyeGeo = new THREE.SphereGeometry(0.022, 14, 12);
    const leftEye = new THREE.Mesh(eyeGeo, mats.characterHairDark);
    leftEye.position.set(-0.068, 0.018, -0.176);
    const rightEye = new THREE.Mesh(eyeGeo, mats.characterHairDark);
    rightEye.position.set(0.068, 0.018, -0.176);
    headGroup.add(leftEye, rightEye);

    const cheekGeo = new THREE.SphereGeometry(0.034, 14, 12);
    cheekGeo.scale(1.2, 0.85, 0.5);
    const leftCheek = new THREE.Mesh(cheekGeo, mats.cheekBlush);
    leftCheek.position.set(-0.115, -0.03, -0.160);
    const rightCheek = new THREE.Mesh(cheekGeo, mats.cheekBlush);
    rightCheek.position.set(0.115, -0.03, -0.160);
    headGroup.add(leftCheek, rightCheek);

    // 両腕（ふっくら振袖の袂＋手元に持つ線香1本）
    const armGroup = new THREE.Group();
    armGroup.position.set(0, 0.28, -0.14);
    torsoPivot.add(armGroup);

    const heroTamotoGeo = createKimonoTamotoGeometry(0.092, 0.24, 0.175);
    const leftArm = new THREE.Mesh(heroTamotoGeo, mats.heroKimonoCoral);
    leftArm.position.set(-0.165, -0.06, 0.02);
    leftArm.rotation.y = -0.28;
    leftArm.castShadow = true;
    const rightArm = new THREE.Mesh(heroTamotoGeo, mats.heroKimonoCoral);
    rightArm.position.set(0.165, -0.06, 0.02);
    rightArm.rotation.y = 0.28;
    rightArm.castShadow = true;

    const handGeo = new THREE.SphereGeometry(0.048, 16, 14);
    const hands = new THREE.Mesh(handGeo, mats.characterSkin);
    hands.scale.set(1.48, 0.92, 1.0);
    hands.position.set(0, -0.025, -0.145);
    armGroup.add(leftArm, rightArm, hands);

    // 線香1本
    const incenseHolder = new THREE.Group();
    incenseHolder.position.set(0, -0.005, -0.165);
    incenseHolder.rotation.x = 0.22;
    const stickGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.28, 16);
    const stickMesh = new THREE.Mesh(stickGeo, mats.incenseStickGreen);
    stickMesh.position.y = 0.14;
    stickMesh.castShadow = true;
    const emberMesh = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 14), mats.incenseEmberTip);
    emberMesh.position.y = 0.285;
    incenseHolder.add(stickMesh, emberMesh);
    armGroup.add(incenseHolder);

    return {
      root,
      legPivot,
      torsoPivot,
      headGroup,
      armGroup,
      leftFoot,
      rightFoot,
      incenseHolder,
      emberMesh,
      ripples,
      dizzyGroup,
      aoMesh
    };
  }

  // NPC共通の袂ジオメトリキャッシュ（28人の生成を高速化）
  let cachedNPCTamotoGeo = null;
  let cachedOtaikoGeo = null;

  // 参列者28人・お坊さんビルダー（正面＝+Z、背面＝-Z：首・白半衿・袂・羽織・3種帯・6種髪型＋髪飾り・丸眼鏡・体格差対応）
  function buildNPCCharacter(mats, opts) {
    if (!cachedNPCTamotoGeo) {
      cachedNPCTamotoGeo = createKimonoTamotoGeometry(0.082, 0.205, 0.150);
      cachedOtaikoGeo = createBeveledTatamiGeometry(0.21, 0.075, 0.175, 0.8, 0.8);
    }

    const isStanding = !!opts.standing;
    const isMonk = !!opts.monk;
    const garmentMat = isMonk ? mats.monkRobeSaffron : (opts.garmentMat || mats.attendeeKimonoIndigo);
    const hairMat = opts.hairMat || (opts.silverHair ? mats.characterHairSilver : mats.characterHairDark);
    const accentMat = opts.accentMat || mats.accentMustardBrocade;
    const haoriMat = opts.haoriMat || mats.accentBlackMontsuki;
    const obiMat = opts.obiMat || accentMat;
    const hairStyle = opts.hairStyle !== undefined ? opts.hairStyle : 0;
    const obiStyle = opts.obiStyle !== undefined ? opts.obiStyle : 0;
    const heightScale = opts.heightScale || 1.0;
    const shoulderScale = opts.shoulderScale || 1.0;

    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    bodyPivot.scale.set(shoulderScale, heightScale, shoulderScale);
    root.add(bodyPivot);

    if (isStanding) {
      // 立ち姿の下半身（着物裾または行灯袴）
      const lowerGeo = latheFromProfile([
        [0.001, 0.035],
        [0.215, 0.048],
        [0.202, 0.24],
        [0.188, 0.42],
        [0.001, 0.44]
      ], 28);
      const lower = new THREE.Mesh(lowerGeo, garmentMat);
      lower.scale.set(1.04, 1.0, 0.92);
      lower.castShadow = true;
      lower.receiveShadow = true;
      bodyPivot.add(lower);

      const footG = new THREE.SphereGeometry(0.068, 16, 12);
      footG.scale(0.88, 0.54, 1.38);
      const f1 = new THREE.Mesh(footG, mats.whiteTabiSocks);
      f1.position.set(-0.088, 0.034, 0.04);
      const f2 = new THREE.Mesh(footG, mats.whiteTabiSocks);
      f2.position.set(0.088, 0.034, 0.04);
      bodyPivot.add(f1, f2);
    } else {
      // 正座のまるっこい下半身＋後ろに覗く白足袋先
      const seizaGeo = latheFromProfile([
        [0.001, 0.0],
        [0.255, 0.02],
        [0.276, 0.105],
        [0.215, 0.205],
        [0.001, 0.225]
      ], 28);
      const seiza = new THREE.Mesh(seizaGeo, garmentMat);
      seiza.scale.set(1.04, 1.0, 1.12);
      seiza.castShadow = true;
      seiza.receiveShadow = true;
      bodyPivot.add(seiza);

      // 正座したお尻の下（-Z側）から可愛く覗く白足袋の裏
      [-0.072, 0.072].forEach((fx) => {
        const tabiBack = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), mats.whiteTabiSocks);
        tabiBack.scale.set(0.82, 0.52, 1.25);
        tabiBack.position.set(fx, 0.032, -0.245);
        bodyPivot.add(tabiBack);
      });
    }

    const upperPivot = new THREE.Group();
    upperPivot.position.y = isStanding ? 0.42 : 0.19;
    bodyPivot.add(upperPivot);

    // 和装らしい撫で肩シルエットの上衣（前後を少し扁平にして肩線を整える）
    const torsoGeo = latheFromProfile([
      [0.001, 0.0],
      [0.206, 0.03],
      [0.220, 0.19],
      [0.184, 0.34],
      [0.092, 0.41],
      [0.001, 0.42]
    ], 28);
    const torso = new THREE.Mesh(torsoGeo, garmentMat);
    torso.scale.set(1.06, 1.0, 0.88);
    torso.castShadow = true;
    torso.receiveShadow = true;
    upperPivot.add(torso);

    // 首と『白半衿』（うなじ肌色＋白半衿リング＋外襟で、頭・お団子と濃い着物背中の境界をくっきり分離）
    const neckMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.055, 0.088, 16),
      isMonk ? mats.monkHeadSkin : mats.characterSkin
    );
    neckMesh.position.set(0, 0.445, -0.005);
    upperPivot.add(neckMesh);

    const haneriRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.092, 0.024, 12, 24).rotateX(Math.PI / 2),
      mats.whiteHaneriSilk
    );
    haneriRing.position.set(0, 0.402, -0.014);
    haneriRing.rotation.x = -0.18; // 背面（-Z側）へ衣紋を抜く
    haneriRing.scale.set(1.02, 1.15, 1.14);
    upperPivot.add(haneriRing);

    const outerCollar = new THREE.Mesh(
      new THREE.TorusGeometry(0.108, 0.018, 10, 24).rotateX(Math.PI / 2),
      garmentMat
    );
    outerCollar.position.set(0, 0.384, -0.018);
    outerCollar.rotation.x = -0.20;
    upperPivot.add(outerCollar);

    if (isMonk) {
      // お坊さんの立体五条袈裟（斜め掛けドレープ厚み＋金襴縁）
      const kesaMain = new THREE.Mesh(new THREE.TorusGeometry(0.196, 0.050, 14, 28), mats.monkKesaBrocade);
      kesaMain.position.set(0.01, 0.23, 0);
      kesaMain.scale.set(1.08, 1.05, 0.92);
      kesaMain.rotation.set(Math.PI * 0.36, 0.32, 0.16);
      kesaMain.castShadow = true;
      upperPivot.add(kesaMain);

      const kesaPanelBack = new THREE.Mesh(createBeveledTatamiGeometry(0.24, 0.035, 0.24, 1, 1), mats.monkKesaBrocade);
      kesaPanelBack.position.set(0.02, 0.20, -0.185);
      kesaPanelBack.rotation.x = 0.08;
      kesaPanelBack.castShadow = true;
      upperPivot.add(kesaPanelBack);

      const kesaRing = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 8, 16), mats.gildedBrass);
      kesaRing.position.set(-0.11, 0.30, 0.155);
      upperPivot.add(kesaRing);
    } else {
      // 帯胴巻き＋背中の立体帯結び 3種（背面 -Z 側）
      const obiH = obiStyle === 2 ? 0.085 : 0.115;
      const obiBand = new THREE.Mesh(new THREE.CylinderGeometry(0.214, 0.218, obiH, 24), obiMat);
      obiBand.scale.set(1.06, 1.0, 0.89);
      obiBand.position.y = obiStyle === 2 ? 0.065 : 0.095;
      obiBand.castShadow = true;
      upperPivot.add(obiBand);

      if (opts.hasHaori) {
        // 着物の上に重ねる別色の『羽織（はおり）』シェル（背縫い筋付き、帯の上から羽織る／または帯結びを少し覗かせる）
        const haoriGeo = latheFromProfile([
          [0.218, 0.08],
          [0.236, 0.19],
          [0.202, 0.34],
          [0.122, 0.395],
          [0.115, 0.392]
        ], 26);
        const haoriMesh = new THREE.Mesh(haoriGeo, haoriMat);
        haoriMesh.scale.set(1.08, 1.0, 0.91);
        haoriMesh.castShadow = true;
        haoriMesh.receiveShadow = true;
        upperPivot.add(haoriMesh);

        // 羽織の背縫い筋と羽織紐
        const backSeam = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.28, 6), haoriMat);
        backSeam.position.set(0, 0.23, -0.208);
        upperPivot.add(backSeam);
      }

      // 背中の帯結び（羽織着用の場合は羽織下の膨らみ、羽織なしの場合は鮮明な帯結びとして背面に立体配置）
      const obiBackZ = opts.hasHaori ? -0.195 : -0.205;
      if (obiStyle === 0) {
        // お太鼓結び
        const otaiko = new THREE.Mesh(cachedOtaikoGeo, obiMat);
        otaiko.position.set(0, 0.115, obiBackZ);
        otaiko.castShadow = true;
        upperPivot.add(otaiko);
        if (!opts.hasHaori) {
          const obijime = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.23, 8), accentMat);
          obijime.rotation.z = Math.PI / 2;
          obijime.position.set(0, 0.115, obiBackZ - 0.036);
          upperPivot.add(obijime);
        }
      } else if (obiStyle === 1) {
        // 文庫リボン結び
        [-1, 1].forEach((s) => {
          const w = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 10), obiMat);
          w.scale.set(1.3, 0.65, 0.42);
          w.position.set(s * 0.068, 0.125, obiBackZ - 0.01);
          w.rotation.z = -s * 0.26;
          w.castShadow = true;
          upperPivot.add(w);
        });
        const k = new THREE.Mesh(new THREE.SphereGeometry(0.040, 12, 10), obiMat);
        k.position.set(0, 0.12, obiBackZ - 0.02);
        upperPivot.add(k);
      } else {
        // 男物角帯・貝の口結び
        [-1, 1].forEach((s) => {
          const kBar = new THREE.Mesh(createBeveledTatamiGeometry(0.11, 0.042, 0.055, 0.5, 0.5), obiMat);
          kBar.position.set(s * 0.022, 0.075, obiBackZ);
          kBar.rotation.z = s * 0.42;
          kBar.castShadow = true;
          upperPivot.add(kBar);
        });
      }
    }

    // 頭部（うなじが見える高さ y = 0.568 に配置）
    const headPivot = new THREE.Group();
    headPivot.position.y = 0.568;
    if (opts.baseHeadTiltZ) headPivot.rotation.z = opts.baseHeadTiltZ;
    upperPivot.add(headPivot);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.174, 28, 20),
      isMonk ? mats.monkHeadSkin : mats.characterSkin
    );
    head.castShadow = true;
    headPivot.add(head);

    // 6種類の髪型バリエーション＋髪留め（正面 +Z、後頭部 -Z）
    if (!isMonk) {
      if (hairStyle === 0) {
        // 0: 高めお団子＋組紐リング＆玉かんざし
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.184, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
        cap.rotation.x = -0.26;
        cap.castShadow = true;
        const bun = new THREE.Mesh(new THREE.SphereGeometry(0.074, 20, 16), hairMat);
        bun.position.set(0, 0.145, -0.135);
        bun.castShadow = true;
        const tie = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.015, 10, 20), accentMat);
        tie.position.set(0, 0.115, -0.105);
        tie.rotation.x = Math.PI * 0.26;
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.15, 8), mats.gildedBrass);
        pin.position.set(0.01, 0.135, -0.125);
        pin.rotation.z = 1.22;
        const bead = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 10), accentMat);
        bead.position.set(0.078, 0.162, -0.125);
        headPivot.add(cap, bun, tie, pin, bead);
      } else if (hairStyle === 1) {
        // 1: 低めシニヨンまとめ髪＋べっ甲風平櫛
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.184, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.64), hairMat);
        cap.rotation.x = -0.32;
        cap.castShadow = true;
        const chignon = new THREE.Mesh(new THREE.SphereGeometry(0.076, 20, 16), hairMat);
        chignon.scale.set(1.28, 0.78, 0.86);
        chignon.position.set(0, -0.025, -0.172);
        chignon.castShadow = true;
        const comb = new THREE.Mesh(createBeveledTatamiGeometry(0.095, 0.014, 0.044, 1, 1), mats.zabutonHeroGold);
        comb.position.set(0, 0.032, -0.176);
        comb.rotation.x = -0.35;
        headPivot.add(cap, chignon, comb);
      } else if (hairStyle === 2) {
        // 2: 段差ボブ／裾広がりおかっぱ（LatheGeometry で球体輪郭を脱却）
        const bobGeo = latheFromProfile([
          [0.198, -0.085],
          [0.184, -0.02],
          [0.186, 0.08],
          [0.152, 0.155],
          [0.075, 0.184],
          [0.001, 0.188]
        ], 26);
        // 正面顔（+Z かつ y < 0.08）をくり抜く代わりに後方にわずかにオフセットして顔を露出
        const bob = new THREE.Mesh(bobGeo, hairMat);
        bob.position.set(0, 0.005, -0.028);
        bob.rotation.x = -0.08;
        bob.castShadow = true;
        headPivot.add(bob);
      } else if (hairStyle === 3) {
        // 3: 男性七三短髪（すっきりした襟足＋非対称トップボリューム）
        const shortCap = new THREE.Mesh(new THREE.SphereGeometry(0.181, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
        shortCap.scale.set(0.97, 1.02, 1.0);
        shortCap.rotation.x = -0.22;
        shortCap.castShadow = true;
        const sideSweep = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), hairMat);
        sideSweep.scale.set(1.35, 0.52, 1.15);
        sideSweep.position.set(0.035, 0.152, 0.02);
        sideSweep.rotation.z = -0.18;
        headPivot.add(shortCap, sideSweep);
      } else if (hairStyle === 4) {
        // 4: 年配参列者の頭頂薄毛＋側頭〜後頭部U字銀髪ロール
        const fringe = new THREE.Mesh(new THREE.TorusGeometry(0.156, 0.038, 12, 24, Math.PI * 1.32), hairMat);
        fringe.rotation.x = Math.PI / 2 + 0.14;
        fringe.rotation.z = Math.PI * 0.84;
        fringe.position.set(0, 0.015, -0.01);
        fringe.castShadow = true;
        headPivot.add(fringe);
      } else {
        // 5: 子どもの左右ツインお団子＋赤鹿の子髪留め2個
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.183, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.60), hairMat);
        cap.rotation.x = -0.24;
        cap.castShadow = true;
        headPivot.add(cap);
        [-1, 1].forEach((s) => {
          const twinBun = new THREE.Mesh(new THREE.SphereGeometry(0.058, 16, 14), hairMat);
          twinBun.position.set(s * 0.138, 0.122, -0.075);
          twinBun.castShadow = true;
          const twinTie = new THREE.Mesh(new THREE.TorusGeometry(0.040, 0.013, 8, 18), mats.accentMadderRed);
          twinTie.position.set(s * 0.112, 0.102, -0.062);
          twinTie.rotation.y = s * 0.75;
          twinTie.rotation.x = 0.55;
          headPivot.add(twinBun, twinTie);
        });
      }
    }

    // 目・ほっぺ・丸眼鏡（正面 +Z 側）
    const eyeG = new THREE.SphereGeometry(0.019, 12, 10);
    const eL = new THREE.Mesh(eyeG, mats.characterHairDark);
    eL.position.set(-0.060, 0.018, 0.160);
    const eR = new THREE.Mesh(eyeG, mats.characterHairDark);
    eR.position.set(0.060, 0.018, 0.160);
    headPivot.add(eL, eR);

    const cheekG = new THREE.SphereGeometry(0.027, 12, 10);
    cheekG.scale(1.2, 0.8, 0.5);
    const cL = new THREE.Mesh(cheekG, mats.cheekBlush);
    cL.position.set(-0.102, -0.026, 0.146);
    const cR = new THREE.Mesh(cheekG, mats.cheekBlush);
    cR.position.set(0.102, -0.026, 0.146);
    headPivot.add(cL, cR);

    if (opts.hasGlasses && !isMonk) {
      const rimGeo = new THREE.TorusGeometry(0.036, 0.0045, 8, 20);
      const gL = new THREE.Mesh(rimGeo, mats.gildedBrass);
      gL.position.set(-0.058, 0.020, 0.168);
      const gR = new THREE.Mesh(rimGeo, mats.gildedBrass);
      gR.position.set(0.058, 0.020, 0.168);
      const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.044, 6), mats.gildedBrass);
      bridge.rotation.z = Math.PI / 2;
      bridge.position.set(0, 0.024, 0.170);
      headPivot.add(gL, gR, bridge);
    }

    // 拍手・合掌・驚きポーズ用の左右手ピボット（和装の袂袖＋掌＋お坊さん数珠輪）
    const leftHandPivot = new THREE.Group();
    leftHandPivot.position.set(-0.17, 0.22, 0.13);
    const rightHandPivot = new THREE.Group();
    rightHandPivot.position.set(0.17, 0.22, 0.13);
    const sleeveM = (!isMonk && opts.hasHaori) ? haoriMat : garmentMat;

    const lSleeve = new THREE.Mesh(cachedNPCTamotoGeo, sleeveM);
    lSleeve.position.set(-0.015, -0.055, -0.035);
    lSleeve.rotation.y = 0.18;
    lSleeve.castShadow = true;

    const rSleeve = new THREE.Mesh(cachedNPCTamotoGeo, sleeveM);
    rSleeve.position.set(0.015, -0.055, -0.035);
    rSleeve.rotation.y = -0.18;
    rSleeve.castShadow = true;

    const palmG = new THREE.SphereGeometry(0.043, 14, 12);
    const lPalm = new THREE.Mesh(palmG, isMonk ? mats.monkHeadSkin : mats.characterSkin);
    lPalm.position.set(0.028, 0.005, 0.082);
    const rPalm = new THREE.Mesh(palmG, isMonk ? mats.monkHeadSkin : mats.characterSkin);
    rPalm.position.set(-0.028, 0.005, 0.082);

    leftHandPivot.add(lSleeve, lPalm);
    rightHandPivot.add(rSleeve, rPalm);

    if (isMonk) {
      const juzuLoop = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.009, 8, 18), mats.zabutonHeroGold);
      juzuLoop.position.set(0.02, -0.01, 0.075);
      juzuLoop.rotation.y = Math.PI / 2;
      leftHandPivot.add(juzuLoop);
    }

    upperPivot.add(leftHandPivot, rightHandPivot);

    // お坊さんの首かしげ渦巻きバブル
    let swirlGroup = null;
    if (isMonk) {
      swirlGroup = new THREE.Group();
      swirlGroup.position.set(0.28, 0.90, 0);
      swirlGroup.visible = false;
      const curvePts = [];
      for (let t = 0; t <= 28; t++) {
        const ang = (t / 28) * Math.PI * 3.4;
        const rad = 0.03 + (t / 28) * 0.11;
        curvePts.push(new THREE.Vector3(Math.cos(ang) * rad, Math.sin(ang) * rad, 0));
      }
      const swirlGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 36, 0.016, 10, false);
      const swirlMesh = new THREE.Mesh(swirlGeo, mats.wobbleRippleCyan);
      swirlGroup.add(swirlMesh);
      upperPivot.add(swirlGroup);
    }

    return {
      root,
      bodyPivot,
      upperPivot,
      headPivot,
      leftHandPivot,
      rightHandPivot,
      swirlGroup
    };
  }

  // ふわふわの立体雲型「煙だま」ジオメトリ
  function createFluffySmokeBallGeometry() {
    const geo = new THREE.SphereGeometry(0.13, 24, 18);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const puff = 1 + 0.14 * Math.sin(x * 26) * Math.cos(z * 26) + 0.08 * Math.cos(y * 22);
      pos.setXYZ(i, x * puff, y * 0.92 * puff, z * puff);
    }
    geo.computeVertexNormals();
    return geo;
  }

  window.ShibireGeometry = {
    latheFromProfile,
    roundedRectShape,
    normalizeExtrudeUV,
    mergeSimpleGeometries,
    createPlumpZabutonGeometry,
    buildSpecialZabuton,
    createBeveledTatamiGeometry,
    createTeacupGeometry,
    createSweetPlateGeometry,
    createNerikiriWagashiGeometry,
    createBambooBasketGeometry,
    buildDetailedLuggageBasket,
    createJuzuPouchGeometry,
    createLargeCenserGeometry,
    createMakkoBowlGeometry,
    createCandlestickGeometry,
    createTeardropFlameGeometry,
    createFlowerVaseGeometry,
    createChrysanthemumFlowerGeometry,
    createSakakiLeafGeometry,
    createOrinBowlGeometry,
    createSixPetalRinCushionGeometry,
    createChochinGeometry,
    buildCraftedTable,
    buildShumidanAltar,
    buildShumidanOfferings,
    buildSmilingBuddhaStatue,
    buildTengaiCanopy,
    buildProtagonistRig,
    buildNPCCharacter,
    createFluffySmokeBallGeometry
  };
})();
