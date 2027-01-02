/**
 * models.js
 * 『とびきょり ジャンプ』高密度3Dミニチュア＆ピクニックバレー造形モジュール（Three.js r128 互換）
 * - ExtrudeGeometry への3軸ボックス投影UV正規化 applyBoxProjectedUVs を全適用（UV潰れ・ベタ塗り根絶）
 * - 複合曲面ロフトミニカー（絞り込みノーズ/テール・パワードーム・透ける運転席・4輪ライナー・複層ライト・5本スポーク＋サスペンション）
 * - 赤白スパイラルY字支柱スリングショット・曲面革サドル・幅広平ゴムベルト・6段階引き目盛り・下部トラス構造＆スタートデッキ
 * - 3樹種260本・5枚カーブ葉草束720束・3種草花420輪・カテナリー麻ロープ柵88スパン・親子アヒル6羽＆ガマの穂＆桟橋
 * - くるみボタン付きキルト丘6基・意匠別風車5基・ダイヤ石畳プラザ・生クリームドリップ＆ロゼット＆5枚ヘタ苺の3段ケーキ
 * - 10m刻み立体距離ポスト32基・360度草原スカート・二重連峰・パークロッジ4棟・展望時計塔・熱気球3機・立体積雲16組
 */
(function (global) {
  'use strict';

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * ExtrudeGeometry 等で生成したメッシュに対し、3軸ボックス投影で正規化UVを再計算する
   * （側面ベベルや微小パーツのUV引き伸び・単色ベタ塗り化を完全解消）
   */
  function applyBoxProjectedUVs(geometry, metersPerTile) {
    const scale = metersPerTile || 1.0;
    geometry.computeVertexNormals();
    const pos = geometry.attributes.position;
    const norm = geometry.attributes.normal;
    if (!pos) return geometry;

    let uv = geometry.attributes.uv;
    if (!uv || uv.count !== pos.count) {
      uv = new THREE.Float32BufferAttribute(new Float32Array(pos.count * 2), 2);
      geometry.setAttribute('uv', uv);
    }

    if (!geometry.index && pos.count % 3 === 0) {
      const v0 = new THREE.Vector3();
      const v1 = new THREE.Vector3();
      const v2 = new THREE.Vector3();
      const e1 = new THREE.Vector3();
      const e2 = new THREE.Vector3();
      const fn = new THREE.Vector3();

      for (let i = 0; i < pos.count; i += 3) {
        v0.fromBufferAttribute(pos, i);
        v1.fromBufferAttribute(pos, i + 1);
        v2.fromBufferAttribute(pos, i + 2);
        e1.subVectors(v1, v0);
        e2.subVectors(v2, v0);
        fn.crossVectors(e1, e2);
        if (fn.lengthSq() < 1e-10 && norm) {
          fn.fromBufferAttribute(norm, i);
        }
        const ax = Math.abs(fn.x);
        const ay = Math.abs(fn.y);
        const az = Math.abs(fn.z);

        for (let k = 0; k < 3; k++) {
          const idx = i + k;
          const px = pos.getX(idx);
          const py = pos.getY(idx);
          const pz = pos.getZ(idx);
          if (ax >= ay && ax >= az) {
            uv.setXY(idx, pz / scale, py / scale);
          } else if (ay >= ax && ay >= az) {
            uv.setXY(idx, px / scale, pz / scale);
          } else {
            uv.setXY(idx, px / scale, py / scale);
          }
        }
      }
    } else {
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        const ax = norm ? Math.abs(norm.getX(i)) : 0;
        const ay = norm ? Math.abs(norm.getY(i)) : 1;
        const az = norm ? Math.abs(norm.getZ(i)) : 0;
        if (ax >= ay && ax >= az) {
          uv.setXY(i, pz / scale, py / scale);
        } else if (ay >= ax && ay >= az) {
          uv.setXY(i, px / scale, pz / scale);
        } else {
          uv.setXY(i, px / scale, py / scale);
        }
      }
    }

    uv.needsUpdate = true;
    return geometry;
  }

  /**
   * 複数の BufferGeometry（頂点カラー付き）を単一 BufferGeometry へ統合する軽量ヘルパー
   */
  function mergeColoredGeometries(items) {
    const posArr = [];
    const normArr = [];
    const uvArr = [];
    const colArr = [];
    const cTmp = new THREE.Color();

    items.forEach((entry) => {
      const srcGeo = entry.geo.index ? entry.geo.toNonIndexed() : entry.geo;
      srcGeo.computeVertexNormals();
      const p = srcGeo.attributes.position;
      const n = srcGeo.attributes.normal;
      const u = srcGeo.attributes.uv;
      const c = srcGeo.attributes.color;
      cTmp.setHex(typeof entry.colorHex === 'number' ? entry.colorHex : 0xFFFFFF);

      for (let i = 0; i < p.count; i++) {
        const px = p.getX(i);
        const py = p.getY(i);
        const pz = p.getZ(i);
        posArr.push(px, py, pz);
        normArr.push(n ? n.getX(i) : 0, n ? n.getY(i) : 1, n ? n.getZ(i) : 0);
        uvArr.push(u ? u.getX(i) : px, u ? u.getY(i) : pz);

        let ao = 1.0;
        if (typeof entry.aoFn === 'function') {
          ao = entry.aoFn(px, py, pz);
        }
        if (c) {
          colArr.push(c.getX(i) * cTmp.r * ao, c.getY(i) * cTmp.g * ao, c.getZ(i) * cTmp.b * ao);
        } else {
          colArr.push(cTmp.r * ao, cTmp.g * ao, cTmp.b * ao);
        }
      }
    });

    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    out.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
    return out;
  }

  function createStarShape(outerR, innerR, points) {
    const shape = new THREE.Shape();
    const n = points || 5;
    for (let i = 0; i < n * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i / (n * 2)) * Math.PI * 2 - Math.PI * 0.5;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    return shape;
  }

  function createRoundedRectShape(w, h, rad) {
    const s = new THREE.Shape();
    const hw = w * 0.5;
    const hh = h * 0.5;
    const r = Math.min(rad, hw * 0.9, hh * 0.9);
    s.moveTo(-hw + r, -hh);
    s.lineTo(hw - r, -hh);
    s.quadraticCurveTo(hw, -hh, hw, -hh + r);
    s.lineTo(hw, hh - r);
    s.quadraticCurveTo(hw, hh, hw - r, hh);
    s.lineTo(-hw + r, hh);
    s.quadraticCurveTo(-hw, hh, -hw, hh - r);
    s.lineTo(-hw, -hh + r);
    s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
    s.closePath();
    return s;
  }

  function makeContactAODisc(M, radiusX, radiusZ) {
    const geo = new THREE.PlaneGeometry(radiusX * 2, radiusZ * 2);
    geo.rotateX(-Math.PI * 0.5);
    const mesh = new THREE.Mesh(geo, M.contactAO);
    mesh.renderOrder = 1;
    return mesh;
  }

  function smoothstep01(t) {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
  }

  // ===========================================================================
  // 1. 主役ミニカー（全長 2.4m × 幅 1.6m × 高さ 1.4m）
  //    - 絞り込みノーズ(0.96m)/キャビン(1.18m)/テール(1.02m)＋ボンネットパワードーム断面ロフト
  //    - 透明ガラス越しに運転席キルトシート・木製ステアリング・2連丸メーターが鮮明に透ける
  //    - 独立4輪オーバーフェンダー＋暗いホイールハウス裏地＋5本スポークリム＋コイルサス
  // ===========================================================================
  function buildLoftedCarBodyGeometry() {
    const xSegs = 40;
    const rSegs = 36;
    const xMin = -1.12;
    const xMax = 1.12;

    const positions = [];
    const uvs = [];
    const indices = [];

    function evalSection(u, v) {
      // u: 0 (リア端) .. 1 (フロント端), v: 0..1 (断面一周 theta = 0..2PI)
      const x = xMin + u * (xMax - xMin);
      const theta = v * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // フロント・リア端の丸め絞りキャップ係数
      const frontTip = smoothstep01((x - 0.94) / 0.18);
      const rearTip = smoothstep01((-0.94 - x) / 0.18);
      const endPinch = Math.sqrt(Math.max(0.015, (1.0 - frontTip * 0.88) * (1.0 - rearTip * 0.86)));

      // 中央キャビン幅 1.18m(half=0.59) → フロントノーズ 0.96m(half=0.48) ／ リアテール 1.02m(half=0.51)
      let halfW = 0.59;
      if (x > 0.18) {
        halfW = 0.59 - smoothstep01((x - 0.18) / 0.88) * 0.11;
      } else if (x < -0.22) {
        halfW = 0.59 - smoothstep01((-0.22 - x) / 0.84) * 0.08;
      }
      // ドア中央のわずかなグラマラスくびれ抑揚
      halfW *= endPinch;

      // 側面スーパー楕円丸み
      const absSin = Math.abs(sinT);
      const absCos = Math.abs(cosT);
      const z = Math.sign(sinT) * Math.pow(absSin, 0.82) * halfW;

      // 下端高さプロファイル（床面 -0.10m、前後端でわずかに切り上がる）
      const botY = -0.09 + frontTip * 0.14 + rearTip * 0.13;

      // 上端高さプロファイル（リアデッキ → オープン運転席タブ → カウル → パワードーム付きボンネット）
      let deckY = 0.53;
      if (x >= 0.30) {
        const hf = smoothstep01((x - 0.30) / 0.80);
        deckY = 0.55 - hf * 0.19;
      } else if (x <= -0.46) {
        const rf = smoothstep01((-0.46 - x) / 0.64);
        deckY = 0.57 - rf * 0.24;
      } else {
        deckY = 0.53;
      }

      // ボンネット中央のパワードーム膨らみ
      const hoodMask = smoothstep01((x - 0.32) / 0.16) * (1.0 - smoothstep01((x - 0.96) / 0.15));
      const centerMask = Math.max(0, 1.0 - Math.pow(Math.abs(z) / Math.max(0.18, halfW * 0.52), 2));
      const powerDome = hoodMask * centerMask * 0.075;

      // 運転席コックピット開口部の彫り込み凹み（透明ガラス越しにシートとメーターが見える実体キャビン空間）
      const cabinXMask = smoothstep01((x + 0.46) / 0.11) * (1.0 - smoothstep01((x - 0.26) / 0.11));
      const cabinZMask = smoothstep01((1.0 - Math.abs(z) / Math.max(0.16, halfW * 0.72)) / 0.32);
      const cockpitRecess = cabinXMask * cabinZMask * 0.37;

      const topY = (deckY + powerDome - (cosT > 0 ? cockpitRecess * Math.pow(cosT, 1.2) : 0));

      let y;
      if (cosT >= 0) {
        const shoulderY = botY + (deckY - botY) * 0.52;
        y = shoulderY + Math.pow(absCos, 0.76) * (topY - shoulderY);
      } else {
        const shoulderY = botY + (deckY - botY) * 0.52;
        y = shoulderY - Math.pow(absCos, 0.78) * (shoulderY - botY);
      }

      return { x, y, z };
    }

    for (let i = 0; i <= xSegs; i++) {
      const u = i / xSegs;
      for (let j = 0; j <= rSegs; j++) {
        const v = j / rSegs;
        const p = evalSection(u, v);
        positions.push(p.x, p.y, p.z);
        uvs.push(u * 2.2, v * 2.0);
      }
    }

    const stride = rSegs + 1;
    for (let i = 0; i < xSegs; i++) {
      for (let j = 0; j < rSegs; j++) {
        const a0 = i * stride + j;
        const a1 = a0 + 1;
        const b0 = (i + 1) * stride + j;
        const b1 = b0 + 1;
        // 外向き法線 (dtheta x dx)
        indices.push(a0, a1, b1);
        indices.push(a0, b1, b0);
      }
    }

    // 前後端の中心ファンキャップ閉包
    const rearCenterIdx = positions.length / 3;
    positions.push(xMin - 0.015, 0.24, 0);
    uvs.push(0, 0.5);
    for (let j = 0; j < rSegs; j++) {
      indices.push(rearCenterIdx, j + 1, j);
    }

    const frontBase = xSegs * stride;
    const frontCenterIdx = positions.length / 3;
    positions.push(xMax + 0.015, 0.24, 0);
    uvs.push(1, 0.5);
    for (let j = 0; j < rSegs; j++) {
      indices.push(frontCenterIdx, frontBase + j, frontBase + j + 1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // フロント〜サイドを覆う薄肉ラップアラウンド曲面キャノピーガラス（内部を遮らない実体シェル）
  function buildWraparoundCanopyGlassGeometry() {
    const uSegs = 22;
    const vSegs = 26;
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= uSegs; i++) {
      const u = i / uSegs; // 0: 屋根後端アーチ .. 1: フロントガラス下端カウル
      const xBase = -0.32 + u * 0.72;
      const archH = 0.52 + Math.sin((1.0 - u * 0.78) * Math.PI * 0.62) * 0.44;
      const halfSpanZ = 0.49 - u * 0.07;

      for (let j = 0; j <= vSegs; j++) {
        const v = j / vSegs;
        const ang = (v - 0.5) * Math.PI; // -PI/2 (左窓下端) .. +PI/2 (右窓下端)
        const z = Math.sin(ang) * halfSpanZ;
        const y = 0.50 + Math.cos(ang) * (archH - 0.50);
        const x = xBase - (1.0 - Math.cos(ang)) * 0.12 * (1.0 - u * 0.5);
        positions.push(x, y, z);
        uvs.push(u, v);
      }
    }

    const stride = vSegs + 1;
    for (let i = 0; i < uSegs; i++) {
      for (let j = 0; j < vSegs; j++) {
        const a0 = i * stride + j;
        const a1 = a0 + 1;
        const b0 = (i + 1) * stride + j;
        const b1 = b0 + 1;
        indices.push(a0, b0, b1);
        indices.push(a0, b1, a1);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // ショルダーに丸みのある高密度回転体タイヤ（周方向36分割 × 断面15点）
  function buildLatheTireGeometry() {
    // Y軸 = 車軸方向 (Z回転後に車幅方向になる)、X = 半径
    const w = 0.145;
    const rInner = 0.19;
    const rOuter = 0.38;
    const pts = [
      new THREE.Vector2(rInner, -w * 0.78),
      new THREE.Vector2(rInner + 0.04, -w * 0.92),
      new THREE.Vector2(0.28, -w * 1.02),
      new THREE.Vector2(0.34, -w * 0.96),
      new THREE.Vector2(0.372, -w * 0.78),
      new THREE.Vector2(rOuter, -w * 0.52),
      new THREE.Vector2(rOuter + 0.004, -w * 0.18),
      new THREE.Vector2(rOuter + 0.004, 0.0),
      new THREE.Vector2(rOuter + 0.004, w * 0.18),
      new THREE.Vector2(rOuter, w * 0.52),
      new THREE.Vector2(0.372, w * 0.78),
      new THREE.Vector2(0.34, w * 0.96),
      new THREE.Vector2(0.28, w * 1.02),
      new THREE.Vector2(rInner + 0.04, w * 0.92),
      new THREE.Vector2(rInner, w * 0.78)
    ];
    const geo = new THREE.LatheGeometry(pts, 36);
    geo.rotateX(Math.PI * 0.5);
    return geo;
  }

  function buildToyCarRig(M) {
    const root = new THREE.Group();
    const bodyTiltGroup = new THREE.Group();
    root.add(bodyTiltGroup);

    // 1) 複合曲面メインボディ
    const chassisGeo = buildLoftedCarBodyGeometry();
    const chassisMesh = new THREE.Mesh(chassisGeo, M.carRedEnamel);
    chassisMesh.castShadow = true;
    chassisMesh.receiveShadow = true;
    bodyTiltGroup.add(chassisMesh);

    // 下回りダークアンダートレイ（車体底面の締まった暗部 #14161B）
    const underTrayShape = createRoundedRectShape(1.92, 0.88, 0.24);
    const underTrayGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(underTrayShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.02,
      bevelThickness: 0.02
    }), 1.0);
    underTrayGeo.rotateX(Math.PI * 0.5);
    const underTray = new THREE.Mesh(underTrayGeo, M.darkCavity);
    underTray.position.set(0, -0.06, 0);
    bodyTiltGroup.add(underTray);

    // 左右ドアの彫り込みアクセントモール＆丸型クロームサイドミラー2個
    [-1, 1].forEach((side) => {
      const trimCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.36, 0.34, side * 0.585),
        new THREE.Vector3(-0.04, 0.33, side * 0.595),
        new THREE.Vector3(0.32, 0.35, side * 0.565)
      ]);
      const sideTrim = new THREE.Mesh(
        new THREE.TubeGeometry(trimCurve, 16, 0.018, 10, false),
        M.carCreamTrim
      );
      bodyTiltGroup.add(sideTrim);

      // 丸型クロームサイドミラー
      const mirrorStalk = new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(0.24, 0.51, side * 0.49),
            new THREE.Vector3(0.25, 0.58, side * 0.58),
            new THREE.Vector3(0.23, 0.61, side * 0.64)
          ),
          10, 0.016, 8, false
        ),
        M.chromeMetal
      );
      bodyTiltGroup.add(mirrorStalk);

      const mirrorHeadPts = [
        new THREE.Vector2(0.001, 0.0),
        new THREE.Vector2(0.065, 0.015),
        new THREE.Vector2(0.072, 0.048),
        new THREE.Vector2(0.001, 0.068)
      ];
      const mirrorHeadGeo = new THREE.LatheGeometry(mirrorHeadPts, 18);
      mirrorHeadGeo.rotateZ(Math.PI * 0.5);
      const mirrorHead = new THREE.Mesh(mirrorHeadGeo, M.chromeMetal);
      mirrorHead.position.set(0.23, 0.62, side * 0.65);
      mirrorHead.castShadow = true;
      bodyTiltGroup.add(mirrorHead);
    });

    // 2) 運転席インテリア（キルトバケットシート・ウッド＆クロームステアリング・ダッシュボード＆2連丸メーター）
    const cockpitFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.40, 0.38, 0.06, 20),
      M.darkCavity
    );
    cockpitFloor.position.set(-0.08, 0.17, 0);
    bodyTiltGroup.add(cockpitFloor);

    // キルトバケットシート（座面＋背もたれ＋丸ヘッドレスト）
    const seatBaseGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(createRoundedRectShape(0.42, 0.52, 0.12), {
      depth: 0.12,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.035,
      bevelThickness: 0.035
    }), 0.6);
    seatBaseGeo.rotateX(Math.PI * 0.5);
    const seatBase = new THREE.Mesh(seatBaseGeo, M.cushionPeachFabric);
    seatBase.position.set(-0.18, 0.29, 0);
    bodyTiltGroup.add(seatBase);

    const seatBackGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(createRoundedRectShape(0.48, 0.46, 0.14), {
      depth: 0.11,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.035,
      bevelThickness: 0.035
    }), 0.6);
    seatBackGeo.rotateY(Math.PI * 0.5);
    const seatBack = new THREE.Mesh(seatBackGeo, M.cushionPeachFabric);
    seatBack.position.set(-0.34, 0.52, 0);
    seatBack.rotation.z = 0.22;
    seatBack.castShadow = true;
    bodyTiltGroup.add(seatBack);

    const headrest = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.055, 12, 20),
      M.cushionPeachFabric
    );
    headrest.rotation.y = Math.PI * 0.5;
    headrest.position.set(-0.39, 0.79, 0);
    bodyTiltGroup.add(headrest);

    // クロームロールバー（オープンミニカーらしい輝きアクセント）
    const rollBarCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.44, 0.50, -0.34),
      new THREE.Vector3(-0.46, 0.88, -0.26),
      new THREE.Vector3(-0.46, 0.94, 0.0),
      new THREE.Vector3(-0.46, 0.88, 0.26),
      new THREE.Vector3(-0.44, 0.50, 0.34)
    ]);
    const rollBar = new THREE.Mesh(
      new THREE.TubeGeometry(rollBarCurve, 24, 0.028, 12, false),
      M.chromeMetal
    );
    rollBar.castShadow = true;
    bodyTiltGroup.add(rollBar);

    // ダッシュボード＋2連丸メーター（文字・数字なし、針グラフィックのみ）
    const dashGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(createRoundedRectShape(0.76, 0.22, 0.08), {
      depth: 0.16,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.025,
      bevelThickness: 0.025
    }), 0.8);
    dashGeo.rotateY(Math.PI * 0.5);
    const dashMesh = new THREE.Mesh(dashGeo, M.woodDark);
    dashMesh.position.set(0.24, 0.49, 0);
    bodyTiltGroup.add(dashMesh);

    [-0.14, 0.14].forEach((mz, mIdx) => {
      const meterRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.068, 0.014, 10, 20),
        M.chromeMetal
      );
      meterRing.rotation.y = Math.PI * 0.5;
      meterRing.position.set(0.15, 0.52, mz);
      bodyTiltGroup.add(meterRing);

      const meterFace = new THREE.Mesh(
        new THREE.CylinderGeometry(0.064, 0.064, 0.012, 18),
        M.carCreamTrim
      );
      meterFace.rotation.z = Math.PI * 0.5;
      meterFace.position.set(0.155, 0.52, mz);
      bodyTiltGroup.add(meterFace);

      const needle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.006, 0.006, 0.048, 8),
        M.carRedEnamel
      );
      needle.position.set(0.146, 0.532, mz + (mIdx === 0 ? -0.01 : 0.012));
      needle.rotation.x = mIdx === 0 ? -0.55 : 0.65;
      bodyTiltGroup.add(needle);
    });

    // ウッドリム＆3本クロームスポークのステアリングホイール
    const steerGroup = new THREE.Group();
    steerGroup.position.set(0.10, 0.56, 0);
    steerGroup.rotation.z = -0.45;
    const steerCol = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.026, 0.18, 12),
      M.chromeMetal
    );
    steerCol.rotation.z = Math.PI * 0.5;
    steerCol.position.x = 0.08;
    steerGroup.add(steerCol);

    const steerRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.135, 0.022, 12, 26),
      M.woodWarm
    );
    steerRim.rotation.y = Math.PI * 0.5;
    steerGroup.add(steerRim);

    for (let sp = 0; sp < 3; sp++) {
      const a = (sp / 3) * Math.PI * 2 + Math.PI * 0.5;
      const spoke = new THREE.Mesh(
        new THREE.CylinderGeometry(0.010, 0.012, 0.13, 8),
        M.chromeMetal
      );
      spoke.position.set(0, Math.sin(a) * 0.065, Math.cos(a) * 0.065);
      spoke.rotation.x = Math.atan2(Math.cos(a), Math.sin(a));
      steerGroup.add(spoke);
    }
    const steerHub = new THREE.Mesh(new THREE.SphereGeometry(0.032, 14, 12), M.chromeMetal);
    steerGroup.add(steerHub);
    bodyTiltGroup.add(steerGroup);

    // 3) 透明曲面フロント〜サイドガラスキャノピー＋Aピラーフレーム
    const glassCanopy = new THREE.Mesh(buildWraparoundCanopyGlassGeometry(), M.windshieldGlass);
    glassCanopy.renderOrder = 2;
    bodyTiltGroup.add(glassCanopy);

    [-1, 1].forEach((side) => {
      const pillarCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.39, 0.50, side * 0.42),
        new THREE.Vector3(0.16, 0.80, side * 0.36),
        new THREE.Vector3(-0.08, 0.94, side * 0.24)
      ]);
      const aPillar = new THREE.Mesh(
        new THREE.TubeGeometry(pillarCurve, 16, 0.024, 10, false),
        M.carCreamTrim
      );
      aPillar.castShadow = true;
      bodyTiltGroup.add(aPillar);
    });
    const browCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.08, 0.94, -0.24),
      new THREE.Vector3(-0.05, 0.99, 0.0),
      new THREE.Vector3(-0.08, 0.94, 0.24)
    );
    bodyTiltGroup.add(new THREE.Mesh(new THREE.TubeGeometry(browCurve, 14, 0.024, 10, false), M.carCreamTrim));

    // 4) フロントグリル開口部（暗い奥面 #14161B ＋ クローム枠 ＋ クローム横フィン3本）
    const grilleShape = new THREE.Shape();
    grilleShape.moveTo(-0.26, -0.085);
    grilleShape.lineTo(0.26, -0.085);
    grilleShape.quadraticCurveTo(0.31, -0.085, 0.28, 0.075);
    grilleShape.quadraticCurveTo(0.25, 0.105, 0.20, 0.105);
    grilleShape.lineTo(-0.20, 0.105);
    grilleShape.quadraticCurveTo(-0.25, 0.105, -0.28, 0.075);
    grilleShape.quadraticCurveTo(-0.31, -0.085, -0.26, -0.085);
    grilleShape.closePath();

    const grilleHoleGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(grilleShape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.015,
      bevelThickness: 0.015
    }), 0.5);
    grilleHoleGeo.rotateY(Math.PI * 0.5);
    const grilleBack = new THREE.Mesh(grilleHoleGeo, M.darkCavity);
    grilleBack.position.set(1.07, 0.24, 0);
    bodyTiltGroup.add(grilleBack);

    const grilleRimPts = [
      new THREE.Vector3(1.12, 0.155, -0.25),
      new THREE.Vector3(1.12, 0.335, -0.21),
      new THREE.Vector3(1.13, 0.345, 0.0),
      new THREE.Vector3(1.12, 0.335, 0.21),
      new THREE.Vector3(1.12, 0.155, 0.25),
      new THREE.Vector3(1.13, 0.145, 0.0),
      new THREE.Vector3(1.12, 0.155, -0.25)
    ];
    bodyTiltGroup.add(new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(grilleRimPts), 28, 0.020, 10, true),
      M.chromeMetal
    ));

    [-0.042, 0.008, 0.058].forEach((fy) => {
      const fin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.011, 0.011, 0.46 - Math.abs(fy) * 0.6, 10),
        M.chromeMetal
      );
      fin.rotation.x = Math.PI * 0.5;
      fin.position.set(1.135, 0.24 + fy, 0);
      bodyTiltGroup.add(fin);
    });

    // 前後クロームバンパー
    const frontCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(1.02, 0.08, -0.56),
      new THREE.Vector3(1.22, 0.06, 0.0),
      new THREE.Vector3(1.02, 0.08, 0.56)
    );
    const frontBumper = new THREE.Mesh(
      new THREE.TubeGeometry(frontCurve, 24, 0.062, 14, false),
      M.chromeMetal
    );
    frontBumper.castShadow = true;
    bodyTiltGroup.add(frontBumper);

    const rearCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-1.02, 0.10, -0.56),
      new THREE.Vector3(-1.20, 0.10, 0.0),
      new THREE.Vector3(-1.02, 0.10, 0.56)
    );
    const rearBumper = new THREE.Mesh(
      new THREE.TubeGeometry(rearCurve, 22, 0.058, 14, false),
      M.chromeMetal
    );
    rearBumper.castShadow = true;
    bodyTiltGroup.add(rearBumper);

    // 5) 複層ヘッドライト（クロームベゼル＋内部放物面リフレクター＋愛嬌のある丸瞳コア＋透明ドームレンズ）
    const bezelPts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(0.145, 0.015),
      new THREE.Vector2(0.165, 0.08),
      new THREE.Vector2(0.158, 0.145),
      new THREE.Vector2(0.125, 0.152),
      new THREE.Vector2(0.09, 0.075),
      new THREE.Vector2(0.001, 0.055)
    ];
    const bezelGeo = new THREE.LatheGeometry(bezelPts, 28);
    bezelGeo.rotateZ(-Math.PI * 0.5);

    const lensDomeGeo = new THREE.SphereGeometry(0.132, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52);
    lensDomeGeo.rotateZ(-Math.PI * 0.5);

    [-0.34, 0.34].forEach((zPos) => {
      const hlGroup = new THREE.Group();
      hlGroup.position.set(1.01, 0.42, zPos);

      const bezel = new THREE.Mesh(bezelGeo, M.chromeMetal);
      bezel.castShadow = true;
      hlGroup.add(bezel);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.074, 18, 14), M.eyeDarkEnamel);
      pupil.scale.set(0.52, 1.0, 1.0);
      pupil.position.set(0.105, 0.005, 0);
      hlGroup.add(pupil);

      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 10), M.carCreamTrim);
      glint.position.set(0.135, 0.035, -0.024);
      hlGroup.add(glint);

      const outerLens = new THREE.Mesh(lensDomeGeo, M.headlightLens);
      outerLens.position.set(0.115, 0, 0);
      outerLens.renderOrder = 3;
      hlGroup.add(outerLens);

      bodyTiltGroup.add(hlGroup);
    });

    // 6) リアディテール：丸型クリアレッドテールランプ2灯・2本出しクロームマフラー・背面クローム牽引フック
    [-0.36, 0.36].forEach((tz) => {
      const tlRing = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 12, 22), M.chromeMetal);
      tlRing.rotation.y = Math.PI * 0.5;
      tlRing.position.set(-1.08, 0.34, tz);
      bodyTiltGroup.add(tlRing);

      const tlLens = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 12), M.tailLampGlass);
      tlLens.scale.set(0.55, 1.0, 1.0);
      tlLens.position.set(-1.10, 0.34, tz);
      bodyTiltGroup.add(tlLens);
    });

    [-0.27, -0.15].forEach((ez) => {
      const pipePts = [
        new THREE.Vector2(0.035, 0.0),
        new THREE.Vector2(0.052, 0.02),
        new THREE.Vector2(0.056, 0.22),
        new THREE.Vector2(0.042, 0.23)
      ];
      const pipeGeo = new THREE.LatheGeometry(pipePts, 18);
      pipeGeo.rotateZ(Math.PI * 0.5);
      const pipe = new THREE.Mesh(pipeGeo, M.chromeMetal);
      pipe.position.set(-1.02, -0.01, ez);
      pipe.castShadow = true;
      bodyTiltGroup.add(pipe);

      const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 14), M.darkCavity);
      bore.rotation.z = Math.PI * 0.5;
      bore.position.set(-1.24, -0.01, ez);
      bodyTiltGroup.add(bore);
    });

    // スリングショットサドルが噛み合う背面クローム牽引フック
    const towStem = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.030, 0.14, 12), M.chromeMetal);
    towStem.rotation.z = Math.PI * 0.5;
    towStem.position.set(-1.16, 0.20, 0);
    bodyTiltGroup.add(towStem);
    const towRing = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.022, 12, 22), M.chromeMetal);
    towRing.rotation.x = Math.PI * 0.5;
    towRing.position.set(-1.23, 0.20, 0);
    towRing.castShadow = true;
    bodyTiltGroup.add(towRing);

    // 7) 独立4輪オーバーフェンダー＋暗いホイールハウス裏地＋アクスル2本＆コイルサス4本＋高密度タイヤ4輪
    const wheelPositions = [
      { x: 0.68, y: -0.04, z: -0.71 },
      { x: 0.68, y: -0.04, z: 0.71 },
      { x: -0.68, y: -0.04, z: -0.71 },
      { x: -0.68, y: -0.04, z: 0.71 }
    ];

    // アクスルシャフト2本
    [-0.68, 0.68].forEach((ax) => {
      const axle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.036, 1.38, 14),
        M.chromeMetal
      );
      axle.rotation.x = Math.PI * 0.5;
      axle.position.set(ax, -0.04, 0);
      root.add(axle);
    });

    // コイルサスペンション形状生成
    const susPts = [];
    for (let i = 0; i <= 36; i++) {
      const t = i / 36;
      const a = t * Math.PI * 2 * 4.0;
      susPts.push(new THREE.Vector3(Math.cos(a) * 0.055, t * 0.26, Math.sin(a) * 0.055));
    }
    const coilGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(susPts), 40, 0.015, 8, false);

    // 立体張り出しオーバーフェンダーアーチ＆暗いホイールハウス裏地
    function makeFenderArchTube(radius, tubeR, zSpan) {
      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const a = -0.08 * Math.PI + (i / 24) * 1.16 * Math.PI;
        pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
      }
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, tubeR, 14, false);
      g.scale(1.0, 1.0, zSpan);
      return g;
    }
    const fenderOuterGeo = makeFenderArchTube(0.42, 0.095, 1.55);
    const linerGeo = new THREE.CylinderGeometry(0.40, 0.40, 0.30, 26, 1, false, 0, Math.PI);
    linerGeo.rotateZ(Math.PI * 0.5);
    linerGeo.rotateY(Math.PI * 0.5);

    const tireLatheGeo = buildLatheTireGeometry();
    const rimDishPts = [
      new THREE.Vector2(0.04, -0.01),
      new THREE.Vector2(0.20, -0.02),
      new THREE.Vector2(0.215, 0.03),
      new THREE.Vector2(0.185, 0.045),
      new THREE.Vector2(0.05, 0.01)
    ];
    const rimDishGeo = new THREE.LatheGeometry(rimDishPts, 28);
    rimDishGeo.rotateX(Math.PI * 0.5);

    const spokeShape = createRoundedRectShape(0.048, 0.165, 0.016);
    const spokeGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(spokeShape, {
      depth: 0.028,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.008,
      bevelThickness: 0.008
    }), 0.4);

    const capNutPts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(0.058, 0.005),
      new THREE.Vector2(0.048, 0.045),
      new THREE.Vector2(0.001, 0.058)
    ];
    const capNutGeo = new THREE.LatheGeometry(capNutPts, 18);
    capNutGeo.rotateX(Math.PI * 0.5);

    const wheels = [];
    const wheelContactAOs = [];

    wheelPositions.forEach((wp) => {
      const side = Math.sign(wp.z);

      const fender = new THREE.Mesh(fenderOuterGeo, M.carCreamTrim);
      fender.position.set(wp.x, 0.02, side * 0.61);
      fender.castShadow = true;
      fender.receiveShadow = true;
      bodyTiltGroup.add(fender);

      // ホイールハウス内側の暗い裏地メッシュ（隙間からの浮き見え防止）
      const liner = new THREE.Mesh(linerGeo, M.darkCavity);
      liner.position.set(wp.x, 0.0, side * 0.55);
      bodyTiltGroup.add(liner);

      // コイルサスペンション
      const coil = new THREE.Mesh(coilGeo, M.chromeMetal);
      coil.position.set(wp.x, -0.02, side * 0.50);
      bodyTiltGroup.add(coil);

      // タイヤ＋5本スポークリム＋クロームセンターキャップナット
      const wGroup = new THREE.Group();
      wGroup.position.set(wp.x, wp.y, wp.z);

      const tireMesh = new THREE.Mesh(tireLatheGeo, M.tireRubber);
      tireMesh.castShadow = true;
      tireMesh.receiveShadow = true;
      wGroup.add(tireMesh);

      const rimGroup = new THREE.Group();
      rimGroup.position.z = side * 0.095;
      if (side < 0) rimGroup.rotation.y = Math.PI;

      const dish = new THREE.Mesh(rimDishGeo, M.chromeMetal);
      rimGroup.add(dish);

      for (let sp = 0; sp < 5; sp++) {
        const a = (sp / 5) * Math.PI * 2;
        const spoke = new THREE.Mesh(spokeGeo, M.carCreamTrim);
        spoke.position.set(Math.cos(a) * 0.105, Math.sin(a) * 0.105, 0.005);
        spoke.rotation.z = a - Math.PI * 0.5;
        rimGroup.add(spoke);
      }

      const capNut = new THREE.Mesh(capNutGeo, M.chromeMetal);
      capNut.position.z = 0.018;
      rimGroup.add(capNut);

      wGroup.add(rimGroup);
      root.add(wGroup);
      wheels.push(wGroup);

      // 各タイヤ接地面直下の濃い小楕円 Contact AO (0.52m x 0.34m)
      const tireAO = makeContactAODisc(M, 0.26, 0.17);
      wheelContactAOs.push({
        mesh: tireAO,
        localX: wp.x,
        localZ: wp.z
      });
    });

    // 8) 水上着地で膨らむアヒル浮き輪（ラテックス艶透けマテリアル）
    const swimRingGroup = new THREE.Group();
    const ringTorus = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.30, 22, 42),
      M.swimRingRubber
    );
    ringTorus.rotation.x = Math.PI * 0.5;
    ringTorus.castShadow = true;
    swimRingGroup.add(ringTorus);

    const floatHeadPts = [
      new THREE.Vector2(0.001, -0.24),
      new THREE.Vector2(0.24, -0.16),
      new THREE.Vector2(0.29, 0.04),
      new THREE.Vector2(0.22, 0.22),
      new THREE.Vector2(0.001, 0.28)
    ];
    const floatHead = new THREE.Mesh(new THREE.LatheGeometry(floatHeadPts, 24), M.swimRingRubber);
    floatHead.position.set(1.22, 0.34, 0);
    swimRingGroup.add(floatHead);

    const floatBillShape = createRoundedRectShape(0.24, 0.22, 0.08);
    const floatBillGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(floatBillShape, {
      depth: 0.07,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.025,
      bevelThickness: 0.025
    }), 0.4);
    floatBillGeo.rotateX(Math.PI * 0.5);
    const floatBeak = new THREE.Mesh(floatBillGeo, M.duckBeakOrange);
    floatBeak.position.set(1.46, 0.32, 0);
    swimRingGroup.add(floatBeak);

    swimRingGroup.position.set(0, 0.14, 0);
    swimRingGroup.visible = false;
    bodyTiltGroup.add(swimRingGroup);

    // 9) 空振り停止時のくるくる星ハロー（STATE_FIZZLE_SHORT 用）
    const fizzleHaloGroup = new THREE.Group();
    fizzleHaloGroup.position.set(0, 1.48, 0);
    const haloStarGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(createStarShape(0.18, 0.08, 5), {
      depth: 0.05,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.018,
      bevelThickness: 0.018
    }), 0.5);
    for (let i = 0; i < 3; i++) {
      const st = new THREE.Mesh(haloStarGeo, M.goldMetal);
      const ang = (i / 3) * Math.PI * 2;
      st.position.set(Math.cos(ang) * 0.52, Math.sin(i * 1.5) * 0.08, Math.sin(ang) * 0.52);
      fizzleHaloGroup.add(st);
    }
    fizzleHaloGroup.visible = false;
    bodyTiltGroup.add(fizzleHaloGroup);

    // 10) 6か所のパーツ装着ソケット
    const socketDefs = [
      { idx: 0, pos: new THREE.Vector3(-0.06, 0.52, -0.74), side: -1 },
      { idx: 1, pos: new THREE.Vector3(-0.06, 0.52, 0.74), side: 1 },
      { idx: 2, pos: new THREE.Vector3(-0.06, 1.02, 0.0), side: 0 },
      { idx: 3, pos: new THREE.Vector3(-1.14, 0.48, 0.0), side: 0 },
      { idx: 4, pos: new THREE.Vector3(-0.54, 0.88, -0.58), side: -1 },
      { idx: 5, pos: new THREE.Vector3(-0.54, 0.88, 0.58), side: 1 }
    ];

    const socketAnchors = [];
    const socketRings = [];
    const ringGeo = new THREE.TorusGeometry(0.17, 0.032, 12, 24);
    socketDefs.forEach((sd) => {
      const anchor = new THREE.Group();
      anchor.position.copy(sd.pos);
      anchor.userData.socketIndex = sd.idx;
      anchor.userData.side = sd.side;
      bodyTiltGroup.add(anchor);
      socketAnchors.push(anchor);

      const ring = new THREE.Mesh(ringGeo, M.slotSilhouette);
      ring.position.copy(sd.pos);
      if (sd.side !== 0 || sd.idx === 2) {
        ring.rotation.x = Math.PI * 0.5;
      } else {
        ring.rotation.y = Math.PI * 0.5;
      }
      ring.visible = false;
      bodyTiltGroup.add(ring);
      socketRings.push(ring);
    });

    // シャシー全体の接地 Contact AO（1.85m x 1.32m -> 半径 0.925, 0.66）
    const contactAO = makeContactAODisc(M, 0.94, 0.67);

    return {
      root,
      bodyTiltGroup,
      chassisMesh,
      wheels,
      swimRingGroup,
      fizzleHaloGroup,
      socketAnchors,
      socketRings,
      contactAO,
      wheelContactAOs
    };
  }

  // ===========================================================================
  // 2. 全8種類の立体おもちゃパーツメッシュ（羽毛専用テクスチャ・ラテックス風船・正規化UV対応）
  // ===========================================================================
  function buildLayeredWingAssembly(mat, trimMat, scaleLen) {
    const wingRoot = new THREE.Group();
    // 3枚の重なる初列・次列風切羽レイヤーで有機的な翼シルエットを構成
    const feathers = [
      { len: 1.00 * scaleLen, wid: 0.34 * scaleLen, rotY: 0.0, yOff: 0.0 },
      { len: 0.80 * scaleLen, wid: 0.29 * scaleLen, rotY: -0.22, yOff: -0.025 },
      { len: 0.58 * scaleLen, wid: 0.25 * scaleLen, rotY: -0.42, yOff: -0.048 }
    ];
    feathers.forEach((f) => {
      const sh = new THREE.Shape();
      sh.moveTo(0, 0);
      sh.quadraticCurveTo(f.wid * 0.85, f.len * 0.25, f.wid * 0.42, f.len * 0.92);
      sh.quadraticCurveTo(0.02, f.len * 1.04, -f.wid * 0.38, f.len * 0.78);
      sh.quadraticCurveTo(-f.wid * 0.75, f.len * 0.45, 0, 0);
      const geo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(sh, {
        depth: 0.036,
        bevelEnabled: true,
        bevelSegments: 3,
        bevelSize: 0.016,
        bevelThickness: 0.016,
        curveSegments: 20
      }), 0.75);
      geo.rotateX(Math.PI * 0.5);
      const m = new THREE.Mesh(geo, mat);
      m.rotation.y = f.rotY;
      m.position.y = f.yOff;
      m.castShadow = true;
      wingRoot.add(m);
    });

    const quillCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 0.02, 0),
      new THREE.Vector3(0.06 * scaleLen, 0.03, 0.48 * scaleLen),
      new THREE.Vector3(-0.02, 0.01, 0.88 * scaleLen)
    );
    const quill = new THREE.Mesh(
      new THREE.TubeGeometry(quillCurve, 16, 0.022, 8, false),
      trimMat
    );
    wingRoot.add(quill);
    return wingRoot;
  }

  function buildRocketUnit(M, bodyMat, finMat, scale) {
    const g = new THREE.Group();
    const s = scale || 1.0;
    const pts = [
      new THREE.Vector2(0.001, -0.45 * s),
      new THREE.Vector2(0.15 * s, -0.44 * s),
      new THREE.Vector2(0.12 * s, -0.32 * s),
      new THREE.Vector2(0.21 * s, -0.14 * s),
      new THREE.Vector2(0.22 * s, 0.16 * s),
      new THREE.Vector2(0.14 * s, 0.38 * s),
      new THREE.Vector2(0.001, 0.53 * s)
    ];
    const bodyGeo = new THREE.LatheGeometry(pts, 28);
    bodyGeo.rotateZ(-Math.PI * 0.5);
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = true;
    g.add(body);

    // 真鍮バンドリング
    [-0.12 * s, 0.18 * s].forEach((bx) => {
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.215 * s, 0.018 * s, 10, 24),
        M.goldMetal
      );
      band.rotation.y = Math.PI * 0.5;
      band.position.x = bx;
      g.add(band);
    });

    const nozzlePts = [
      new THREE.Vector2(0.08 * s, -0.58 * s),
      new THREE.Vector2(0.17 * s, -0.58 * s),
      new THREE.Vector2(0.12 * s, -0.42 * s),
      new THREE.Vector2(0.06 * s, -0.42 * s)
    ];
    const nozGeo = new THREE.LatheGeometry(nozzlePts, 22);
    nozGeo.rotateZ(-Math.PI * 0.5);
    g.add(new THREE.Mesh(nozGeo, M.chromeMetal));

    const bore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12 * s, 0.08 * s, 0.08 * s, 16),
      M.darkCavity
    );
    bore.rotation.z = Math.PI * 0.5;
    bore.position.x = -0.55 * s;
    g.add(bore);

    const finShape = new THREE.Shape();
    finShape.moveTo(-0.16 * s, 0.15 * s);
    finShape.quadraticCurveTo(-0.34 * s, 0.36 * s, -0.46 * s, 0.36 * s);
    finShape.lineTo(-0.41 * s, 0.13 * s);
    finShape.closePath();
    const finGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(finShape, {
      depth: 0.036 * s,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.012 * s,
      bevelThickness: 0.012 * s
    }), 0.6);
    for (let i = 0; i < 3; i++) {
      const fin = new THREE.Mesh(finGeo, finMat);
      fin.rotation.x = (i / 3) * Math.PI * 2;
      fin.castShadow = true;
      g.add(fin);
    }
    return g;
  }

  function buildToyPartMesh(partId, M) {
    const group = new THREE.Group();
    group.userData.partId = partId;

    if (partId === 'wings_bird') {
      const pivotL = new THREE.Group();
      const pivotR = new THREE.Group();
      const wL = buildLayeredWingAssembly(M.partFeatherWhite, M.carCreamTrim, 0.96);
      wL.scale.z = -1;
      const wR = buildLayeredWingAssembly(M.partFeatherWhite, M.carCreamTrim, 0.96);
      pivotL.add(wL);
      pivotR.add(wR);
      pivotL.position.set(0, 0.04, -0.16);
      pivotR.position.set(0, 0.04, 0.16);

      const saddlePts = [
        new THREE.Vector2(0.001, -0.22),
        new THREE.Vector2(0.14, -0.16),
        new THREE.Vector2(0.16, 0.0),
        new THREE.Vector2(0.14, 0.16),
        new THREE.Vector2(0.001, 0.22)
      ];
      const saddleGeo = new THREE.LatheGeometry(saddlePts, 20);
      saddleGeo.rotateX(Math.PI * 0.5);
      group.add(new THREE.Mesh(saddleGeo, M.carCreamTrim), pivotL, pivotR);
      group.userData.animType = 'FLAP_WINGS';
      group.userData.pivots = [pivotL, pivotR];
    } else if (partId === 'rocket_mini') {
      group.add(buildRocketUnit(M, M.carRedEnamel, M.goldMetal, 0.92));
      group.userData.animType = 'JET_PULSE';
    } else if (partId === 'propeller_roof') {
      const mastPts = [
        new THREE.Vector2(0.001, 0.0),
        new THREE.Vector2(0.15, 0.02),
        new THREE.Vector2(0.08, 0.14),
        new THREE.Vector2(0.07, 0.34),
        new THREE.Vector2(0.13, 0.39),
        new THREE.Vector2(0.001, 0.47)
      ];
      const mast = new THREE.Mesh(new THREE.LatheGeometry(mastPts, 24), M.chromeMetal);
      mast.castShadow = true;
      group.add(mast);

      const rotor = new THREE.Group();
      rotor.position.y = 0.40;
      const bladeShape = new THREE.Shape();
      bladeShape.moveTo(0, -0.04);
      bladeShape.quadraticCurveTo(0.36, -0.11, 0.64, -0.03);
      bladeShape.quadraticCurveTo(0.68, 0.05, 0.36, 0.10);
      bladeShape.quadraticCurveTo(0.10, 0.06, 0, 0.04);
      bladeShape.closePath();
      const bladeGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(bladeShape, {
        depth: 0.025,
        bevelEnabled: true,
        bevelSegments: 3,
        bevelSize: 0.01,
        bevelThickness: 0.01
      }), 0.8);
      bladeGeo.rotateX(Math.PI * 0.5);
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Mesh(bladeGeo, M.partSkyBlueEnamel);
        b.rotation.y = (i / 3) * Math.PI * 2;
        b.castShadow = true;
        rotor.add(b);
      }
      rotor.add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), M.goldMetal));
      group.add(rotor);
      group.userData.animType = 'SPIN_ROTOR';
      group.userData.rotor = rotor;
    } else if (partId === 'balloons_triple') {
      // 結び目リップ付きの回転体ラテックス風船（艶と微透過）
      const bPts = [
        new THREE.Vector2(0.001, -0.03),
        new THREE.Vector2(0.055, -0.02),
        new THREE.Vector2(0.028, 0.02),
        new THREE.Vector2(0.18, 0.18),
        new THREE.Vector2(0.27, 0.38),
        new THREE.Vector2(0.25, 0.54),
        new THREE.Vector2(0.15, 0.65),
        new THREE.Vector2(0.001, 0.69)
      ];
      const bGeo = new THREE.LatheGeometry(bPts, 28);
      const mats = [M.balloonPinkLatex, M.balloonBlueLatex, M.balloonLimeLatex];
      const offsets = [
        new THREE.Vector3(0.08, 0.62, -0.22),
        new THREE.Vector3(-0.10, 0.76, 0.0),
        new THREE.Vector3(0.06, 0.60, 0.23)
      ];
      offsets.forEach((off, idx) => {
        const bal = new THREE.Mesh(bGeo, mats[idx]);
        bal.position.copy(off);
        bal.castShadow = true;
        group.add(bal);

        const strCurve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(off.x * 0.4, off.y * 0.5, off.z * 0.65),
          off.clone()
        );
        group.add(new THREE.Mesh(
          new THREE.TubeGeometry(strCurve, 14, 0.014, 8, false),
          M.hempRope
        ));
      });
      group.userData.animType = 'SWAY_BALLOONS';
    } else if (partId === 'spring_bumper') {
      const coilPts = [];
      for (let i = 0; i <= 48; i++) {
        const t = i / 48;
        const a = t * Math.PI * 2 * 3.5;
        coilPts.push(new THREE.Vector3(-t * 0.42, Math.cos(a) * 0.16, Math.sin(a) * 0.16));
      }
      const coilMesh = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 56, 0.036, 12, false),
        M.chromeMetal
      );
      coilMesh.castShadow = true;
      group.add(coilMesh);

      const padGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(createStarShape(0.28, 0.15, 5), {
        depth: 0.08,
        bevelEnabled: true,
        bevelSegments: 4,
        bevelSize: 0.024,
        bevelThickness: 0.024
      }), 0.6);
      padGeo.rotateY(Math.PI * 0.5);
      const pad = new THREE.Mesh(padGeo, M.partLimeEnamel);
      pad.position.set(-0.46, 0, 0);
      pad.castShadow = true;
      group.add(pad);
      group.userData.animType = 'BOING_SPRING';
    } else if (partId === 'star_jet') {
      group.add(buildRocketUnit(M, M.partPurpleEnamel, M.partSkyBlueEnamel, 0.86));
      const starGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(createStarShape(0.26, 0.12, 5), {
        depth: 0.06,
        bevelEnabled: true,
        bevelSegments: 3,
        bevelSize: 0.02,
        bevelThickness: 0.02
      }), 0.5);
      starGeo.rotateY(Math.PI * 0.5);
      const starFront = new THREE.Mesh(starGeo, M.goldMetal);
      starFront.position.set(0.38, 0, 0);
      group.add(starFront);
      group.userData.animType = 'STAR_SPIN';
      group.userData.starFront = starFront;
    } else if (partId === 'wings_gold') {
      const pivotL = new THREE.Group();
      const pivotR = new THREE.Group();
      const wL = buildLayeredWingAssembly(M.partFeatherGold, M.goldMetal, 1.24);
      wL.scale.z = -1;
      const wR = buildLayeredWingAssembly(M.partFeatherGold, M.goldMetal, 1.24);
      pivotL.add(wL);
      pivotR.add(wR);
      pivotL.position.set(0, 0.05, -0.18);
      pivotR.position.set(0, 0.05, 0.18);
      const crestPts = [
        new THREE.Vector2(0.001, -0.16),
        new THREE.Vector2(0.16, -0.06),
        new THREE.Vector2(0.17, 0.06),
        new THREE.Vector2(0.001, 0.18)
      ];
      group.add(new THREE.Mesh(new THREE.LatheGeometry(crestPts, 20), M.goldMetal), pivotL, pivotR);
      group.userData.animType = 'FLAP_WINGS';
      group.userData.pivots = [pivotL, pivotR];
    } else if (partId === 'rocket_twin') {
      const r1 = buildRocketUnit(M, M.duckBeakOrange, M.carRedEnamel, 0.94);
      r1.position.set(0, 0.12, -0.27);
      const r2 = buildRocketUnit(M, M.duckBeakOrange, M.carRedEnamel, 0.94);
      r2.position.set(0, 0.12, 0.27);
      const bridgeCurve = new THREE.LineCurve3(
        new THREE.Vector3(0, 0.08, -0.28),
        new THREE.Vector3(0, 0.08, 0.28)
      );
      const bridge = new THREE.Mesh(new THREE.TubeGeometry(bridgeCurve, 8, 0.065, 14, false), M.chromeMetal);
      group.add(bridge, r1, r2);
      group.userData.animType = 'JET_PULSE';
    }

    return group;
  }

  // ===========================================================================
  // 3. 大型スリングショット発射機構 ＆ 6段階引き目盛り ＆ 下部トラス構造ジャンプ台 ＆ スタートデッキ
  // ===========================================================================
  function buildBeamBetween(pA, pB, radius, mat) {
    const dir = new THREE.Vector3().subVectors(pB, pA);
    const len = dir.length();
    if (len < 0.05) return null;
    const curve = new THREE.LineCurve3(pA, pB);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 4, radius, 8, false), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  function buildStageRampGroup(stageNum, Sim, M) {
    const group = new THREE.Group();
    const spec = Sim.STAGE_SPECS[stageNum];
    const samples = 68;
    const minS = -spec.slopeLength;
    const maxS = spec.rampLength;
    const halfW = spec.rampWidth * 0.5;
    const deckThick = 0.44;

    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const s = minS + t * (maxS - minS);
      const pt = Sim.evaluateRampAndSlopeTrack(stageNum, s);
      const nx = -Math.sin(pt.pitchRad);
      const ny = Math.cos(pt.pitchRad);

      positions.push(pt.x, pt.y, -halfW);
      positions.push(pt.x, pt.y, halfW);
      positions.push(pt.x - nx * deckThick, pt.y - ny * deckThick, halfW);
      positions.push(pt.x - nx * deckThick, pt.y - ny * deckThick, -halfW);

      const vCoord = t * ((maxS - minS) / 3.8);
      uvs.push(0, vCoord, spec.rampWidth / 3.6, vCoord, spec.rampWidth / 3.6, vCoord - 0.16, 0, vCoord - 0.16);
    }

    for (let i = 0; i < samples; i++) {
      const a = i * 4;
      const b = (i + 1) * 4;
      indices.push(a + 0, a + 1, b + 1, a + 0, b + 1, b + 0);
      indices.push(a + 3, b + 2, a + 2, a + 3, b + 3, b + 2);
      indices.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
      indices.push(a + 3, a + 0, b + 0, a + 3, b + 0, b + 3);
    }

    const deckGeo = new THREE.BufferGeometry();
    deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    deckGeo.setIndex(indices);
    deckGeo.computeVertexNormals();

    const deckMat = stageNum === 1
      ? M.woodWarm
      : stageNum === 2
        ? M.rampStage2
        : M.rampStage3Rainbow;

    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.castShadow = true;
    deckMesh.receiveShadow = true;
    group.add(deckMesh);

    // 桁下中央の暗部縦桁スパインビーム（桁下の締まった陰影を作る）
    const spinePts = [];
    for (let i = 0; i <= 26; i++) {
      const s = minS + (i / 26) * (maxS - minS);
      const pt = Sim.evaluateRampAndSlopeTrack(stageNum, s);
      spinePts.push(new THREE.Vector3(pt.x + Math.sin(pt.pitchRad) * 0.42, pt.y - Math.cos(pt.pitchRad) * 0.42, 0));
    }
    const spineMesh = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spinePts), 36, 0.24, 10, false),
      M.woodUnderTruss
    );
    spineMesh.castShadow = true;
    group.add(spineMesh);

    // 左右側面の縁取り桁ストリンガービーム ＋ ガードレール ＋ ボルト頭
    const boltGeo = new THREE.SphereGeometry(0.055, 10, 8);
    [-1, 1].forEach((sideSign) => {
      const zSide = sideSign * (halfW - 0.12);
      const zOuter = sideSign * (halfW + 0.06);
      const railPts = [];
      const stringerPts = [];
      for (let i = 0; i <= 30; i++) {
        const s = minS + (i / 30) * (maxS - minS);
        const pt = Sim.evaluateRampAndSlopeTrack(stageNum, s);
        railPts.push(new THREE.Vector3(pt.x, pt.y + 0.19, zSide));
        stringerPts.push(new THREE.Vector3(pt.x + Math.sin(pt.pitchRad) * 0.22, pt.y - Math.cos(pt.pitchRad) * 0.22, zOuter));

        if (i % 2 === 0) {
          const bolt = new THREE.Mesh(boltGeo, M.chromeMetal);
          bolt.position.set(pt.x + Math.sin(pt.pitchRad) * 0.22, pt.y - Math.cos(pt.pitchRad) * 0.22, zOuter + sideSign * 0.08);
          group.add(bolt);
        }
      }
      const railMesh = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 46, 0.13, 12, false),
        stageNum === 3 ? M.goldMetal : M.woodDark
      );
      railMesh.castShadow = true;
      group.add(railMesh);

      const stringerMesh = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(stringerPts), 46, 0.15, 10, false),
        M.woodDark
      );
      stringerMesh.castShadow = true;
      group.add(stringerMesh);
    });

    // ジャンプ台先端（X = 0m）の赤白チェッカー離陸リップバー
    const tipPt = Sim.evaluateRampAndSlopeTrack(stageNum, maxS);
    const checkerSegs = 8;
    const segW = spec.rampWidth / checkerSegs;
    const lipBoxShape = createRoundedRectShape(0.36, segW * 0.96, 0.06);
    const lipSegGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(lipBoxShape, {
      depth: 0.10,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.02,
      bevelThickness: 0.02
    }), 0.5);
    lipSegGeo.rotateX(Math.PI * 0.5);
    for (let c = 0; c < checkerSegs; c++) {
      const cz = -halfW + (c + 0.5) * segW;
      const lipBlock = new THREE.Mesh(lipSegGeo, c % 2 === 0 ? M.carRedEnamel : M.carCreamTrim);
      lipBlock.position.set(tipPt.x - 0.16, tipPt.y + 0.06, cz);
      lipBlock.rotation.z = tipPt.pitchRad;
      group.add(lipBlock);
    }

    // 坂道上の引き絞りガイド溝 ＆ 後方へ引くほど大きくなる6段階パワー目盛りプレート
    const restS = -Sim.PULL_SPEC.restSlopeOffsetMeters;
    const maxPullS = -Math.min(spec.slopeLength - 0.7, Sim.PULL_SPEC.restSlopeOffsetMeters + 5.8);
    const groovePts = [];
    for (let i = 0; i <= 18; i++) {
      const gs = maxPullS + (i / 18) * (restS + 0.6 - maxPullS);
      const gpt = Sim.evaluateRampAndSlopeTrack(stageNum, gs);
      groovePts.push(new THREE.Vector3(gpt.x, gpt.y + 0.025, 0));
    }
    const grooveTrack = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(groovePts), 22, 0.09, 8, false),
      M.darkCavity
    );
    grooveTrack.scale.set(1, 0.35, 1.4);
    group.add(grooveTrack);

    const powerGauges = [];
    const pullSteps = [0.65, 1.55, 2.45, 3.40, 4.40, 5.40];
    const chevShape = new THREE.Shape();
    chevShape.moveTo(-0.26, -0.44);
    chevShape.lineTo(0.34, 0.0);
    chevShape.lineTo(-0.26, 0.44);
    chevShape.lineTo(-0.05, 0.0);
    chevShape.closePath();
    const chevGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(chevShape, {
      depth: 0.045,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.014,
      bevelThickness: 0.014
    }), 0.6);
    chevGeo.rotateX(Math.PI * 0.5);

    const gaugeStarGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(createStarShape(0.20, 0.09, 5), {
      depth: 0.045,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.012,
      bevelThickness: 0.012
    }), 0.5);
    gaugeStarGeo.rotateX(Math.PI * 0.5);

    pullSteps.forEach((pThresh, idx) => {
      const gs = -Math.min(spec.slopeLength - 0.85, Sim.PULL_SPEC.restSlopeOffsetMeters + pThresh);
      const gpt = Sim.evaluateRampAndSlopeTrack(stageNum, gs);
      const plateGroup = new THREE.Group();
      const baseScale = 0.68 + idx * 0.13;
      plateGroup.position.set(gpt.x, gpt.y + 0.045, 0);
      plateGroup.rotation.z = gpt.pitchRad;
      plateGroup.scale.setScalar(baseScale);

      const arrowM = new THREE.Mesh(chevGeo, M.gaugePlateIdle);
      plateGroup.add(arrowM);

      const sideStars = [];
      [-0.64, 0.64].forEach((sz) => {
        const st = new THREE.Mesh(gaugeStarGeo, M.gaugePlateIdle);
        st.position.set(-0.08, 0.01, sz);
        plateGroup.add(st);
        sideStars.push(st);
      });

      group.add(plateGroup);
      powerGauges.push({
        threshold: pThresh,
        baseY: gpt.y + 0.045,
        baseScale,
        group: plateGroup,
        meshes: [arrowM, ...sideStars]
      });
    });

    // 前方滑走路の誘導シェブロン3個
    const chevrons = [];
    for (let k = 0; k < 3; k++) {
      const cs = -1.2 + k * (spec.rampLength * 0.36);
      const cpt = Sim.evaluateRampAndSlopeTrack(stageNum, cs);
      const chev = new THREE.Mesh(chevGeo, M.slotSilhouette);
      chev.position.set(cpt.x, cpt.y + 0.055, 0);
      chev.rotation.z = cpt.pitchRad;
      group.add(chev);
      chevrons.push(chev);
    }

    // 下部トラス構造（石積み角丸八角基礎＋笠石＋太木柱＋水平貫梁＋X字斜め筋交い＋Contact AO）
    const pillarCount = stageNum === 1 ? 5 : stageNum === 2 ? 7 : 9;
    const octFootPts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(0.56, 0.02),
      new THREE.Vector2(0.48, 0.38),
      new THREE.Vector2(0.54, 0.42),
      new THREE.Vector2(0.44, 0.52),
      new THREE.Vector2(0.001, 0.54)
    ];
    const stonePierGeo = new THREE.LatheGeometry(octFootPts, 8);
    const bents = [];

    for (let i = 0; i <= pillarCount; i++) {
      const s = minS + (i / pillarCount) * (maxS - minS);
      const pt = Sim.evaluateRampAndSlopeTrack(stageNum, s);
      if (pt.y < 0.72) continue;

      const zSpan = halfW * 0.76;
      const topY = pt.y - 0.32;
      bents.push({ x: pt.x, topY, zSpan });

      [-zSpan, zSpan].forEach((pz) => {
        const colCurve = new THREE.LineCurve3(
          new THREE.Vector3(pt.x, 0.46, pz),
          new THREE.Vector3(pt.x, topY, pz)
        );
        const post = new THREE.Mesh(new THREE.TubeGeometry(colCurve, 4, 0.21, 12, false), M.woodDark);
        post.castShadow = true;
        post.receiveShadow = true;
        group.add(post);

        const footing = new THREE.Mesh(stonePierGeo, M.stoneMasonry);
        footing.position.set(pt.x, 0, pz);
        footing.castShadow = true;
        footing.receiveShadow = true;
        group.add(footing);

        const ao = makeContactAODisc(M, 0.92, 0.92);
        ao.position.set(pt.x, 0.02, pz);
        group.add(ao);
      });

      // 左右支柱を結ぶ水平貫（ぬき）梁と横X字ブレース
      if (topY > 1.35) {
        const tieY = Math.max(0.78, topY * 0.55);
        const tie = buildBeamBetween(
          new THREE.Vector3(pt.x, tieY, -zSpan),
          new THREE.Vector3(pt.x, tieY, zSpan),
          0.11,
          M.woodUnderTruss
        );
        if (tie) group.add(tie);

        const topTie = buildBeamBetween(
          new THREE.Vector3(pt.x, topY - 0.08, -zSpan),
          new THREE.Vector3(pt.x, topY - 0.08, zSpan),
          0.12,
          M.woodUnderTruss
        );
        if (topTie) group.add(topTie);

        if (topY > 1.9) {
          const xb1 = buildBeamBetween(
            new THREE.Vector3(pt.x, 0.58, -zSpan),
            new THREE.Vector3(pt.x, topY - 0.14, zSpan),
            0.08,
            M.woodUnderTruss
          );
          const xb2 = buildBeamBetween(
            new THREE.Vector3(pt.x, 0.58, zSpan),
            new THREE.Vector3(pt.x, topY - 0.14, -zSpan),
            0.08,
            M.woodUnderTruss
          );
          if (xb1) group.add(xb1);
          if (xb2) group.add(xb2);
        }
      }
    }

    // 前後スパン間の側面X字トラス筋交い＆水平桁
    for (let b = 0; b < bents.length - 1; b++) {
      const b0 = bents[b];
      const b1 = bents[b + 1];
      if (Math.min(b0.topY, b1.topY) < 1.15) continue;
      [-1, 1].forEach((sideSign) => {
        const z0 = sideSign * b0.zSpan;
        const z1 = sideSign * b1.zSpan;
        const d1 = buildBeamBetween(
          new THREE.Vector3(b0.x, 0.56, z0),
          new THREE.Vector3(b1.x, b1.topY - 0.12, z1),
          0.085,
          M.woodUnderTruss
        );
        const d2 = buildBeamBetween(
          new THREE.Vector3(b1.x, 0.56, z1),
          new THREE.Vector3(b0.x, b0.topY - 0.12, z0),
          0.085,
          M.woodUnderTruss
        );
        const midRail = buildBeamBetween(
          new THREE.Vector3(b0.x, Math.min(b0.topY, b1.topY) * 0.52 + 0.25, z0),
          new THREE.Vector3(b1.x, Math.min(b0.topY, b1.topY) * 0.52 + 0.25, z1),
          0.095,
          M.woodDark
        );
        if (d1) group.add(d1);
        if (d2) group.add(d2);
        if (midRail) group.add(midRail);
      });
    }

    // スタート地点手前の木組みスタートデッキ床（幅 9.0m × 奥行 5.5m）＋工具箱＋ペナント付きスタートポール2基
    const restPt = Sim.evaluateRampAndSlopeTrack(stageNum, -Sim.PULL_SPEC.restSlopeOffsetMeters);
    const startDeckGroup = new THREE.Group();
    const deckCenterX = restPt.x - 1.2;
    const platformShape = createRoundedRectShape(5.5, 9.0, 0.45);
    const platformGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(platformShape, {
      depth: 0.26,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.06,
      bevelThickness: 0.06
    }), 2.6);
    platformGeo.rotateX(Math.PI * 0.5);
    const platformMesh = new THREE.Mesh(platformGeo, M.woodWarm);
    platformMesh.position.set(deckCenterX, 0.34, 0);
    platformMesh.castShadow = true;
    platformMesh.receiveShadow = true;
    startDeckGroup.add(platformMesh);

    const deckAO = makeContactAODisc(M, 3.2, 4.9);
    deckAO.position.set(deckCenterX, 0.018, 0);
    startDeckGroup.add(deckAO);

    // スタートデッキ脇の赤い工具箱
    const toolBoxGroup = new THREE.Group();
    toolBoxGroup.position.set(deckCenterX + 1.4, 0.36, -halfW - 1.35);
    toolBoxGroup.rotation.y = 0.32;
    const tbGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(createRoundedRectShape(0.86, 0.46, 0.08), {
      depth: 0.42,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.03,
      bevelThickness: 0.03
    }), 0.8);
    tbGeo.rotateX(Math.PI * 0.5);
    const tbBody = new THREE.Mesh(tbGeo, M.carRedEnamel);
    tbBody.position.y = 0.44;
    tbBody.castShadow = true;
    toolBoxGroup.add(tbBody);
    const tbHandle = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.025, 10, 18, Math.PI),
      M.chromeMetal
    );
    tbHandle.position.y = 0.48;
    toolBoxGroup.add(tbHandle);
    startDeckGroup.add(toolBoxGroup);

    // ペナント付きスタートポール2基
    const penShape = new THREE.Shape();
    penShape.moveTo(0, 0);
    penShape.lineTo(1.15, -0.28);
    penShape.lineTo(0, -0.62);
    penShape.closePath();
    const penGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(penShape, {
      depth: 0.03,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.01,
      bevelThickness: 0.01
    }), 0.8);

    [-4.1, 4.1].forEach((gpZ, gIdx) => {
      const poleH = restPt.y + 3.1;
      const gPole = new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.LineCurve3(new THREE.Vector3(deckCenterX - 1.6, 0.34, gpZ), new THREE.Vector3(deckCenterX - 1.6, poleH, gpZ)),
          6, 0.09, 12, false
        ),
        M.woodDark
      );
      gPole.castShadow = true;
      startDeckGroup.add(gPole);

      const gBall = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), M.goldMetal);
      gBall.position.set(deckCenterX - 1.6, poleH + 0.12, gpZ);
      startDeckGroup.add(gBall);

      const gFlag = new THREE.Mesh(penGeo, M.flagClothPalette[gIdx === 0 ? 0 : 2]);
      gFlag.position.set(deckCenterX - 1.54, poleH - 0.08, gpZ);
      gFlag.castShadow = true;
      startDeckGroup.add(gFlag);
    });
    group.add(startDeckGroup);

    // 大型彫刻Y字スリングショット支柱2基（高さ 2.15m、基部半径 0.34m、赤白スパイラル塗装＋真鍮バンド＋大径クロームリング 0.48m）
    const slingAnchors = [];
    const postAnchorX = restPt.x + 0.25;
    const yPostPts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(0.34, 0.04),
      new THREE.Vector2(0.31, 0.22),
      new THREE.Vector2(0.24, 0.34),
      new THREE.Vector2(0.21, 1.32),
      new THREE.Vector2(0.25, 1.46),
      new THREE.Vector2(0.001, 1.52)
    ];
    const yPostColGeo = new THREE.LatheGeometry(yPostPts, 24);

    [-1, 1].forEach((sideSign) => {
      const pz = sideSign * (halfW + 0.56);
      const baseDeckY = restPt.y - 0.16;

      // 地面からスロープ脇まで支える石積み台座脚
      if (baseDeckY > 0.35) {
        const subPed = new THREE.Mesh(
          new THREE.CylinderGeometry(0.38, 0.48, baseDeckY, 12),
          M.stoneMasonry
        );
        subPed.position.set(postAnchorX, baseDeckY * 0.5, pz);
        subPed.castShadow = true;
        subPed.receiveShadow = true;
        group.add(subPed);

        const subAO = makeContactAODisc(M, 0.85, 0.85);
        subAO.position.set(postAnchorX, 0.02, pz);
        group.add(subAO);
      }

      const yPostGroup = new THREE.Group();
      yPostGroup.position.set(postAnchorX, baseDeckY, pz);

      const colMesh = new THREE.Mesh(yPostColGeo, M.spiralPostPaint);
      colMesh.castShadow = true;
      colMesh.receiveShadow = true;
      yPostGroup.add(colMesh);

      // 真鍮バンド金具3本
      [0.26, 0.84, 1.38].forEach((by) => {
        const bRing = new THREE.Mesh(
          new THREE.TorusGeometry(by < 0.3 ? 0.30 : 0.225, 0.028, 12, 24),
          M.goldMetal
        );
        bRing.rotation.x = Math.PI * 0.5;
        bRing.position.y = by;
        yPostGroup.add(bRing);
      });

      // 彫刻Y字二股アーム（TubeGeometry）
      [-0.26, 0.26].forEach((forkOff) => {
        const armCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 1.40, 0),
          new THREE.Vector3(forkOff * 0.55, 1.72, -sideSign * 0.08),
          new THREE.Vector3(forkOff * 0.85, 1.98, -sideSign * 0.16)
        ]);
        const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 16, 0.095, 12, false), M.woodWarm);
        arm.castShadow = true;
        yPostGroup.add(arm);
      });

      // 上端の大径クロームリング（外径 0.48m -> 中心半径 0.195m + 管半径 0.045m = 外径 0.48m）
      const topRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.195, 0.045, 16, 28),
        M.chromeMetal
      );
      topRing.position.set(0, 2.02, -sideSign * 0.18);
      topRing.rotation.y = sideSign * 0.25;
      topRing.castShadow = true;
      yPostGroup.add(topRing);

      group.add(yPostGroup);
      slingAnchors.push(new THREE.Vector3(postAnchorX, baseDeckY + 2.02, pz - sideSign * 0.18));
    });

    group.userData.slingAnchors = slingAnchors;
    group.userData.chevrons = chevrons;
    group.userData.powerGauges = powerGauges;
    return group;
  }

  /**
   * 車体後部を包む曲面革スリングサドル（幅1.16m×高さ0.50m＋黄色×クローム大型プルリング直径0.48m）
   * および張力で中央が細くなる幅広平ゴムベルト2本（断面 0.26m × 0.07m、長さ方向16分割）
   */
  function createFlatBeltDynamicGeometry(segments) {
    const segs = segments || 16;
    const vertCount = (segs + 1) * 4;
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices = [];

    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      uvs[(i * 4 + 0) * 2] = u; uvs[(i * 4 + 0) * 2 + 1] = 0.0;
      uvs[(i * 4 + 1) * 2] = u; uvs[(i * 4 + 1) * 2 + 1] = 0.35;
      uvs[(i * 4 + 2) * 2] = u; uvs[(i * 4 + 2) * 2 + 1] = 0.70;
      uvs[(i * 4 + 3) * 2] = u; uvs[(i * 4 + 3) * 2 + 1] = 1.0;
    }

    for (let i = 0; i < segs; i++) {
      const a = i * 4;
      const b = (i + 1) * 4;
      for (let k = 0; k < 4; k++) {
        const k1 = (k + 1) % 4;
        indices.push(a + k, a + k1, b + k1);
        indices.push(a + k, b + k1, b + k);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.userData.segs = segs;
    return geo;
  }

  function updateFlatElasticBeltGeometry(beltMesh, startVec, endVec, tension01, sagMeters) {
    const geo = beltMesh.geometry;
    const segs = geo.userData.segs;
    const pos = geo.attributes.position;

    const dir = new THREE.Vector3().subVectors(endVec, startVec);
    const len = Math.max(0.05, dir.length());
    dir.divideScalar(len);

    // ベルトの幅広面が垂直〜やや斜めに立つように直交基底を構成
    const worldUp = new THREE.Vector3(0, 1, 0);
    const sideAxis = new THREE.Vector3().crossVectors(dir, worldUp);
    if (sideAxis.lengthSq() < 1e-5) sideAxis.set(0, 0, 1);
    sideAxis.normalize();
    const tallAxis = new THREE.Vector3().crossVectors(sideAxis, dir).normalize();

    const baseHalfTall = 0.13;  // 幅 0.26m
    const baseHalfThick = 0.035; // 厚み 0.07m

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const midFactor = Math.sin(t * Math.PI);
      const neck = 1.0 - tension01 * 0.34 * midFactor;
      const sag = -sagMeters * midFactor;

      const cx = startVec.x + (endVec.x - startVec.x) * t;
      const cy = startVec.y + (endVec.y - startVec.y) * t + sag;
      const cz = startVec.z + (endVec.z - startVec.z) * t;

      const ht = baseHalfTall * neck;
      const hk = baseHalfThick * neck;

      // 4頂点断面（上端・外側・下端・内側）
      const offsets = [
        [0, ht],
        [hk, 0],
        [0, -ht],
        [-hk, 0]
      ];
      for (let k = 0; k < 4; k++) {
        const ox = sideAxis.x * offsets[k][0] + tallAxis.x * offsets[k][1];
        const oy = sideAxis.y * offsets[k][0] + tallAxis.y * offsets[k][1];
        const oz = sideAxis.z * offsets[k][0] + tallAxis.z * offsets[k][1];
        pos.setXYZ(i * 4 + k, cx + ox, cy + oy, cz + oz);
      }
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  }

  function buildSlingshotMechanism(M) {
    const saddleGroup = new THREE.Group();

    // 車体後部を包む曲面革スリングサドル（幅 1.16m × 高さ 0.50m）
    const uSegs = 18;
    const vSegs = 8;
    const sPos = [];
    const sUvs = [];
    const sIdx = [];
    for (let i = 0; i <= uSegs; i++) {
      const u = i / uSegs;
      const ang = (u - 0.5) * 1.45; // 車体背面を包み込む円弧
      const sx = Math.cos(ang) * 0.28 - 0.28;
      const sz = Math.sin(ang) * 0.58; // 全幅 1.16m
      for (let j = 0; j <= vSegs; j++) {
        const v = j / vSegs;
        const sy = (v - 0.5) * 0.50 * (1.0 - Math.pow(u - 0.5, 2) * 0.45);
        sPos.push(sx, sy, sz);
        sUvs.push(u * 2, v);
      }
    }
    const stride = vSegs + 1;
    for (let i = 0; i < uSegs; i++) {
      for (let j = 0; j < vSegs; j++) {
        const a0 = i * stride + j;
        const a1 = a0 + 1;
        const b0 = (i + 1) * stride + j;
        const b1 = b0 + 1;
        sIdx.push(a0, b0, b1, a0, b1, a1);
      }
    }
    const saddleGeo = new THREE.BufferGeometry();
    saddleGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
    saddleGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUvs, 2));
    saddleGeo.setIndex(sIdx);
    saddleGeo.computeVertexNormals();

    const saddleMesh = new THREE.Mesh(saddleGeo, M.leatherSaddle);
    saddleMesh.castShadow = true;
    saddleGroup.add(saddleMesh);

    // サドル左右端の真鍮ハトメ金具
    [-0.54, 0.54].forEach((ez) => {
      const grommet = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.025, 10, 18), M.goldMetal);
      grommet.position.set(0.14, 0, ez);
      grommet.rotation.y = Math.PI * 0.5;
      saddleGroup.add(grommet);
    });

    // 背面の握りやすい黄色×クローム大型プルリング取っ手（外径 0.48m）
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.16, 14), M.chromeMetal);
    collar.rotation.z = Math.PI * 0.5;
    collar.position.set(-0.08, 0, 0);
    saddleGroup.add(collar);

    const pullRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.195, 0.045, 16, 28),
      M.duckYellowEnamel
    );
    pullRing.rotation.x = Math.PI * 0.5;
    pullRing.position.set(-0.32, 0, 0);
    pullRing.castShadow = true;
    saddleGroup.add(pullRing);

    // 幅広平ゴムベルト2本
    const beltL = new THREE.Mesh(createFlatBeltDynamicGeometry(16), M.slingElasticBelt);
    const beltR = new THREE.Mesh(createFlatBeltDynamicGeometry(16), M.slingElasticBelt);
    beltL.castShadow = true;
    beltR.castShadow = true;
    beltL.frustumCulled = false;
    beltR.frustumCulled = false;

    return {
      saddleGroup,
      belts: [beltL, beltR]
    };
  }

  // 引き絞り中の3D飛び出し軌道ガイドアーク（8個の半透明発光風玉リング＋コア球）
  function buildTrajectoryGuideGroup(M) {
    const group = new THREE.Group();
    const nodes = [];
    const ringGeo = new THREE.TorusGeometry(0.32, 0.045, 12, 24);
    const coreGeo = new THREE.SphereGeometry(0.12, 14, 12);

    for (let i = 0; i < 8; i++) {
      const node = new THREE.Group();
      const mat = M.trajectoryOrbs[i];
      const ring = new THREE.Mesh(ringGeo, mat);
      ring.rotation.y = Math.PI * 0.5;
      const core = new THREE.Mesh(coreGeo, mat);
      node.add(ring, core);
      const sc = 1.0 - (i / 8) * 0.48;
      node.userData.baseScale = sc;
      node.scale.setScalar(sc);
      group.add(node);
      nodes.push(node);
    }
    group.visible = false;
    return { group, nodes };
  }

  // 作業台（丸太テーブル＋8パーツ台座＋Contact AO）
  function buildWorkbenchGroup(Sim, M) {
    const group = new THREE.Group();

    const topShape = createRoundedRectShape(6.6, 2.6, 0.45);
    const topGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(topShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelSegments: 4,
      bevelSize: 0.07,
      bevelThickness: 0.07
    }), 2.2);
    topGeo.rotateX(Math.PI * 0.5);
    const topMesh = new THREE.Mesh(topGeo, M.woodWarm);
    topMesh.position.y = 1.18;
    topMesh.castShadow = true;
    topMesh.receiveShadow = true;
    group.add(topMesh);

    const legPts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(0.28, 0.03),
      new THREE.Vector2(0.21, 0.22),
      new THREE.Vector2(0.24, 0.56),
      new THREE.Vector2(0.19, 0.92),
      new THREE.Vector2(0.25, 1.10),
      new THREE.Vector2(0.001, 1.12)
    ];
    const legGeo = new THREE.LatheGeometry(legPts, 18);

    [
      [-2.6, -0.85], [2.6, -0.85], [-2.6, 0.85], [2.6, 0.85]
    ].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, M.woodDark);
      leg.position.set(lx, 0.0, lz);
      leg.castShadow = true;
      group.add(leg);

      const ao = makeContactAODisc(M, 0.58, 0.58);
      ao.position.set(lx, 0.02, lz);
      group.add(ao);
    });

    // 脚の間の貫（ぬき）横梁
    const stretcher = buildBeamBetween(
      new THREE.Vector3(-2.6, 0.36, 0),
      new THREE.Vector3(2.6, 0.36, 0),
      0.09,
      M.woodDark
    );
    if (stretcher) group.add(stretcher);
    [-2.6, 2.6].forEach((lx) => {
      const sideBar = buildBeamBetween(
        new THREE.Vector3(lx, 0.36, -0.85),
        new THREE.Vector3(lx, 0.36, 0.85),
        0.085,
        M.woodDark
      );
      if (sideBar) group.add(sideBar);
    });

    const tableAO = makeContactAODisc(M, 3.6, 1.65);
    tableAO.position.set(0, 0.015, 0);
    group.add(tableAO);

    const pedestals = [];
    const padPts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(0.58, 0.01),
      new THREE.Vector2(0.54, 0.09),
      new THREE.Vector2(0.48, 0.13),
      new THREE.Vector2(0.001, 0.135)
    ];
    const padGeo = new THREE.LatheGeometry(padPts, 24);

    Sim.PART_SPECS.forEach((ps, idx) => {
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      const px = -2.25 + col * 1.5;
      const pz = -0.58 + row * 1.16;

      const pad = new THREE.Mesh(padGeo, M.carCreamTrim);
      pad.position.set(px, 1.18, pz);
      pad.receiveShadow = true;
      group.add(pad);

      const partHolder = new THREE.Group();
      partHolder.position.set(px, 1.58, pz);
      const partMesh = buildToyPartMesh(ps.id, M);
      partMesh.scale.setScalar(0.86);
      partHolder.add(partMesh);
      partHolder.visible = false;
      partHolder.userData.partId = ps.id;

      const hitSphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.68, 12, 10),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitSphere.userData.partId = ps.id;
      partHolder.add(hitSphere);

      group.add(partHolder);
      pedestals.push({
        partId: ps.id,
        pad,
        holder: partHolder,
        hitMesh: hitSphere,
        partMesh
      });
    });

    group.userData.pedestals = pedestals;
    return group;
  }

  // ===========================================================================
  // 4. 第3段階の風ギミック（直径3.5m風車ファン1基 ＋ 直径5.0m上昇気流リング3基）
  // ===========================================================================
  function buildWindGimmicksGroup(Sim, M) {
    const root = new THREE.Group();
    const units = [];

    Sim.WIND_GIMMICKS_SPEC.forEach((ws) => {
      const g = new THREE.Group();
      g.position.set(ws.x, ws.y, ws.z);

      if (ws.type === 'RAMP_PINWHEEL_FAN') {
        g.position.z = -4.2;
        const towerPts = [
          new THREE.Vector2(0.001, 0),
          new THREE.Vector2(0.46, 0.04),
          new THREE.Vector2(0.34, 0.6),
          new THREE.Vector2(0.24, ws.y),
          new THREE.Vector2(0.001, ws.y + 0.1)
        ];
        const tower = new THREE.Mesh(new THREE.LatheGeometry(towerPts, 20), M.woodDark);
        tower.position.y = -ws.y;
        tower.castShadow = true;
        g.add(tower);

        const fanAO = makeContactAODisc(M, 0.9, 0.9);
        fanAO.position.y = -ws.y + 0.02;
        g.add(fanAO);

        const rotor = new THREE.Group();
        const r = ws.diameter * 0.5;
        const bladeShape = new THREE.Shape();
        bladeShape.moveTo(0, -0.10);
        bladeShape.quadraticCurveTo(r * 0.55, -0.46, r, -0.12);
        bladeShape.quadraticCurveTo(r * 0.92, 0.28, r * 0.42, 0.34);
        bladeShape.closePath();
        const bladeGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(bladeShape, {
          depth: 0.06,
          bevelEnabled: true,
          bevelSegments: 3,
          bevelSize: 0.02,
          bevelThickness: 0.02
        }), 1.0);
        const bladeMats = [M.partSkyBlueEnamel, M.partPinkEnamel, M.duckYellowEnamel, M.partLimeEnamel];
        for (let b = 0; b < 4; b++) {
          const bl = new THREE.Mesh(bladeGeo, bladeMats[b]);
          bl.rotation.z = (b / 4) * Math.PI * 2;
          bl.castShadow = true;
          rotor.add(bl);
        }
        rotor.add(new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 16), M.goldMetal));
        rotor.rotation.y = Math.PI * 0.35;
        g.add(rotor);

        const windRibbons = new THREE.Group();
        windRibbons.position.z = 4.2;
        for (let k = 0; k < 2; k++) {
          const pts = [];
          for (let s = 0; s <= 20; s++) {
            const u = s / 20;
            const ang = u * Math.PI * 3 + k * Math.PI;
            pts.push(new THREE.Vector3(u * 6.0, Math.sin(ang) * 0.85, Math.cos(ang) * 0.85));
          }
          windRibbons.add(new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.085, 10, false),
            M.windRingRibbon
          ));
        }
        g.add(windRibbons);
        units.push({ id: ws.id, group: g, rotor, windRibbons });
      } else {
        const radius = ws.diameter * 0.5;
        const ringGroup = new THREE.Group();
        const outerTorus = new THREE.Mesh(
          new THREE.TorusGeometry(radius, 0.16, 16, 44),
          M.windRingRibbon
        );
        outerTorus.rotation.y = Math.PI * 0.5;
        ringGroup.add(outerTorus);

        const spiralPts = [];
        for (let s = 0; s <= 36; s++) {
          const a = (s / 36) * Math.PI * 4;
          const xOff = -1.4 + (s / 36) * 2.8;
          spiralPts.push(new THREE.Vector3(xOff, Math.cos(a) * (radius * 0.88), Math.sin(a) * (radius * 0.88)));
        }
        const spiralMesh = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spiralPts), 48, 0.08, 10, false),
          M.windRingRibbon
        );
        ringGroup.add(spiralMesh);

        const starGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(createStarShape(0.24, 0.11, 5), {
          depth: 0.05,
          bevelEnabled: true,
          bevelSegments: 2,
          bevelSize: 0.015,
          bevelThickness: 0.015
        }), 0.6);
        for (let p = 0; p < 6; p++) {
          const a = (p / 6) * Math.PI * 2;
          const petal = new THREE.Mesh(starGeo, p % 2 === 0 ? M.goldMetal : M.partPinkEnamel);
          petal.position.set(0, Math.cos(a) * (radius + 0.35), Math.sin(a) * (radius + 0.35));
          petal.rotation.y = Math.PI * 0.5;
          ringGroup.add(petal);
        }

        g.add(ringGroup);
        units.push({ id: ws.id, group: g, rotor: ringGroup, windRibbons: spiralMesh });
      }

      g.visible = false;
      root.add(g);
    });

    return { root, units };
  }

  // ===========================================================================
  // 5. 素の図形を全廃した有機プロップジオメトリビルダー群（樹木3種・草束・花3種・ガマ・丘・ケーキ）
  // ===========================================================================
  function createDisplacedLobeGeometry(radX, radY, radZ, offX, offY, offZ, seed) {
    const geo = new THREE.SphereGeometry(1.0, 20, 16);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const bump = 1.0
        + 0.11 * Math.sin(vx * 4.2 + seed)
        + 0.09 * Math.cos(vy * 3.8 + vz * 3.4 + seed * 1.7)
        + 0.07 * Math.sin((vx + vz) * 5.5);
      // 底面を少し平らにして落ち着いた樹冠塊にする
      const flatBottom = vy < -0.35 ? (1.0 - (-0.35 - vy) * 0.28) : 1.0;
      pos.setXYZ(
        i,
        vx * radX * bump + offX,
        vy * radY * bump * flatBottom + offY,
        vz * radZ * bump + offZ
      );
    }
    geo.computeVertexNormals();
    return geo;
  }

  // 樹種A：根張りフレア＋曲がり枝分かれ幹 と 大小5ローブ融合有機樹冠
  function buildBroadleafTrunkGeometry() {
    const mainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.0, 0),
      new THREE.Vector3(0.08, 0.75, 0.04),
      new THREE.Vector3(-0.05, 1.55, -0.03),
      new THREE.Vector3(0.04, 2.25, 0.02)
    ]);
    // 根張りフレア回転体＋曲がり幹＋枝2本を統合
    const flarePts = [
      new THREE.Vector2(0.48, 0.0),
      new THREE.Vector2(0.35, 0.24),
      new THREE.Vector2(0.27, 0.65),
      new THREE.Vector2(0.23, 1.15),
      new THREE.Vector2(0.01, 1.25)
    ];
    const flareGeo = new THREE.LatheGeometry(flarePts, 14);
    const upperTrunk = new THREE.TubeGeometry(mainCurve, 14, 0.21, 10, false);
    const br1 = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 1.45, 0),
      new THREE.Vector3(0.42, 1.88, 0.18),
      new THREE.Vector3(0.75, 2.35, 0.34)
    ), 10, 0.12, 8, false);
    const br2 = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.02, 1.58, 0),
      new THREE.Vector3(-0.46, 2.02, -0.22),
      new THREE.Vector3(-0.78, 2.46, -0.36)
    ), 10, 0.11, 8, false);

    return mergeColoredGeometries([
      { geo: flareGeo, colorHex: 0xFFFFFF, aoFn: (x, y) => 0.45 + 0.55 * Math.min(1, y / 0.7) },
      { geo: upperTrunk, colorHex: 0xFFFFFF, aoFn: (x, y) => 0.50 + 0.50 * Math.min(1, y / 0.8) },
      { geo: br1, colorHex: 0xF5E6D6, aoFn: () => 0.86 },
      { geo: br2, colorHex: 0xF5E6D6, aoFn: () => 0.86 }
    ]);
  }

  function buildBroadleafCrownGeometry() {
    const lobes = [
      { rx: 1.18, ry: 0.96, rz: 1.14, ox: 0.0, oy: 3.05, oz: 0.0, s: 1.1, col: 0x45A848 },
      { rx: 0.94, ry: 0.80, rz: 0.92, ox: 0.76, oy: 2.68, oz: 0.34, s: 2.4, col: 0x3D9B41 },
      { rx: 0.92, ry: 0.78, rz: 0.90, ox: -0.78, oy: 2.74, oz: -0.32, s: 3.7, col: 0x4DB54E },
      { rx: 0.84, ry: 0.74, rz: 0.86, ox: -0.24, oy: 2.65, oz: 0.74, s: 5.0, col: 0x3B963F },
      { rx: 0.82, ry: 0.76, rz: 0.80, ox: 0.22, oy: 3.66, oz: -0.18, s: 6.3, col: 0x5EC956 }
    ];
    return mergeColoredGeometries(lobes.map((lb) => ({
      geo: createDisplacedLobeGeometry(lb.rx, lb.ry, lb.rz, lb.ox, lb.oy, lb.oz, lb.s),
      colorHex: lb.col,
      // 樹冠下部に明度14〜22%の締まった暗部AOを作る
      aoFn: (x, y) => 0.44 + 0.62 * smoothstep01((y - 2.05) / 2.25)
    })));
  }

  // 樹種B：裾広がりで先端が丸い4段重なり傘状コーン針葉樹（周方向24分割＋波打ち変位）
  function buildConiferCrownGeometry() {
    const tiers = [
      { y0: 0.95, h: 1.25, rBot: 1.38, rTop: 0.34, col: 0x2B7E43 },
      { y0: 1.78, h: 1.18, rBot: 1.14, rTop: 0.28, col: 0x328D4A },
      { y0: 2.55, h: 1.08, rBot: 0.88, rTop: 0.20, col: 0x3A9C51 },
      { y0: 3.26, h: 1.05, rBot: 0.62, rTop: 0.02, col: 0x48B25B }
    ];
    const parts = [];
    tiers.forEach((tr, tIdx) => {
      const pts = [
        new THREE.Vector2(0.02, tr.y0 + 0.14),
        new THREE.Vector2(tr.rBot * 0.92, tr.y0),
        new THREE.Vector2(tr.rBot, tr.y0 + 0.10),
        new THREE.Vector2(tr.rBot * 0.66, tr.y0 + tr.h * 0.48),
        new THREE.Vector2(tr.rTop + 0.12, tr.y0 + tr.h * 0.88),
        new THREE.Vector2(0.002, tr.y0 + tr.h)
      ];
      const g = new THREE.LatheGeometry(pts, 24);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const rad = Math.hypot(vx, vz);
        if (rad > 0.15) {
          const ang = Math.atan2(vz, vx);
          const scallop = 1.0 + 0.08 * Math.sin(ang * 7 + tIdx * 1.5);
          const droop = -0.06 * Math.cos(ang * 7 + tIdx * 1.5) * (rad / tr.rBot);
          pos.setXYZ(i, vx * scallop, vy + droop, vz * scallop);
        }
      }
      g.computeVertexNormals();
      parts.push({
        geo: g,
        colorHex: tr.col,
        aoFn: (x, y) => 0.42 + 0.64 * smoothstep01((y - tr.y0) / tr.h)
      });
    });
    return mergeColoredGeometries(parts);
  }

  function buildConiferTrunkGeometry() {
    const pts = [
      new THREE.Vector2(0.36, 0.0),
      new THREE.Vector2(0.24, 0.25),
      new THREE.Vector2(0.18, 1.35),
      new THREE.Vector2(0.01, 1.45)
    ];
    return mergeColoredGeometries([{
      geo: new THREE.LatheGeometry(pts, 14),
      colorHex: 0xFFFFFF,
      aoFn: (x, y) => 0.42 + 0.58 * Math.min(1, y / 0.8)
    }]);
  }

  // 樹種C：地面近くに寄り添う3連有機マウンド＋小花粒の丸低木ブッシュ
  function buildFloweringShrubGeometry() {
    const parts = [
      { geo: createDisplacedLobeGeometry(0.88, 0.62, 0.84, 0.0, 0.50, 0.0, 1.3), colorHex: 0x3FA447, aoFn: (x, y) => 0.42 + 0.64 * smoothstep01(y / 0.95) },
      { geo: createDisplacedLobeGeometry(0.66, 0.48, 0.64, 0.52, 0.38, 0.24, 2.9), colorHex: 0x4BB64F, aoFn: (x, y) => 0.42 + 0.64 * smoothstep01(y / 0.82) },
      { geo: createDisplacedLobeGeometry(0.62, 0.46, 0.60, -0.48, 0.36, -0.22, 4.1), colorHex: 0x36963E, aoFn: (x, y) => 0.42 + 0.64 * smoothstep01(y / 0.80) }
    ];
    const budGeo = new THREE.SphereGeometry(0.095, 8, 6);
    const budSpots = [
      [0.22, 0.96, 0.32, 0xFF7B9C], [-0.28, 0.92, 0.26, 0xFFE259],
      [0.05, 1.06, -0.22, 0xFFF7E6], [0.58, 0.76, 0.34, 0xFF7B9C],
      [-0.52, 0.72, -0.18, 0xFFE259], [0.34, 0.82, -0.44, 0xFFF7E6],
      [-0.14, 0.86, 0.56, 0xFF7B9C]
    ];
    budSpots.forEach(([bx, by, bz, col]) => {
      const bg = budGeo.clone();
      bg.translate(bx, by, bz);
      parts.push({ geo: bg, colorHex: col, aoFn: () => 1.0 });
    });
    return mergeColoredGeometries(parts);
  }

  // 立体草ブレード束（外へしなる5枚の先細りカーブ葉・株元濃緑 #1F5424 → 葉先若草 #7ED957 頂点カラー）
  function buildCurvedGrassTuftGeometry() {
    const pos = [];
    const norm = [];
    const uvs = [];
    const cols = [];
    const idx = [];
    const cRoot = new THREE.Color(0x1F5424);
    const cTip = new THREE.Color(0x7ED957);
    const cTmp = new THREE.Color();

    const bladeCount = 5;
    const segs = 4;
    let vBase = 0;

    for (let b = 0; b < bladeCount; b++) {
      const yaw = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.24;
      const height = 0.44 + (b % 3) * 0.11;
      const bend = 0.22 + (b % 2) * 0.09;
      const baseHalfW = 0.065;
      const dirX = Math.cos(yaw);
      const dirZ = Math.sin(yaw);
      const sideX = -dirZ;
      const sideZ = dirX;

      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const rOut = 0.03 + t * t * bend;
        const py = t * height * (1.0 - t * 0.12);
        const hw = baseHalfW * (1.0 - t * 0.92);
        const cx = dirX * rOut;
        const cz = dirZ * rOut;

        cTmp.copy(cRoot).lerp(cTip, Math.pow(t, 0.85));

        pos.push(cx - sideX * hw, py, cz - sideZ * hw);
        pos.push(cx + sideX * hw, py, cz + sideZ * hw);
        norm.push(-dirX * 0.3, 0.95, -dirZ * 0.3, -dirX * 0.3, 0.95, -dirZ * 0.3);
        uvs.push(0, t, 1, t);
        cols.push(cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b);
      }

      for (let s = 0; s < segs; s++) {
        const a = vBase + s * 2;
        idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
      vBase += (segs + 1) * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  // 原っぱの花3種類（①茎と葉付き5弁デイジー ②たんぽぽ ③シロツメクサ丸花穂）
  function buildDaisyFlowerGeometry() {
    const parts = [];
    const stem = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.03, 0.22, 0.01),
      new THREE.Vector3(0.05, 0.42, 0)
    ), 6, 0.022, 6, false);
    parts.push({ geo: stem, colorHex: 0x2F8A36 });

    [-1, 1].forEach((s) => {
      const leaf = new THREE.SphereGeometry(0.10, 8, 6);
      leaf.scale(1.5, 0.22, 0.65);
      leaf.rotateZ(s * 0.35);
      leaf.rotateY(s * 0.9);
      leaf.translate(s * 0.08, 0.11, s * 0.05);
      parts.push({ geo: leaf, colorHex: 0x399E40 });
    });

    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      const petal = new THREE.SphereGeometry(0.11, 10, 8);
      petal.scale(1.45, 0.28, 0.88);
      petal.rotateY(a);
      petal.translate(0.05 + Math.cos(a) * 0.14, 0.43, Math.sin(a) * 0.14);
      parts.push({ geo: petal, colorHex: 0xFFFFFF });
    }
    const center = new THREE.SphereGeometry(0.085, 10, 8);
    center.scale(1.0, 0.55, 1.0);
    center.translate(0.05, 0.45, 0);
    parts.push({ geo: center, colorHex: 0xFFD026 });

    return mergeColoredGeometries(parts);
  }

  function buildDandelionFlowerGeometry() {
    const parts = [];
    const stem = new THREE.TubeGeometry(new THREE.LineCurve3(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.02, 0.36, 0.02)
    ), 4, 0.024, 6, false);
    parts.push({ geo: stem, colorHex: 0x358E3A });

    for (let l = 0; l < 3; l++) {
      const a = (l / 3) * Math.PI * 2;
      const leaf = new THREE.SphereGeometry(0.13, 8, 6);
      leaf.scale(1.7, 0.18, 0.55);
      leaf.rotateY(a);
      leaf.translate(Math.cos(a) * 0.13, 0.06, Math.sin(a) * 0.13);
      parts.push({ geo: leaf, colorHex: 0x2F8534 });
    }

    // 多弁ぽんぽん黄色頭花
    const head = createDisplacedLobeGeometry(0.19, 0.14, 0.19, 0.02, 0.39, 0.02, 2.2);
    parts.push({ geo: head, colorHex: 0xFFFFFF });
    return mergeColoredGeometries(parts);
  }

  function buildCloverFlowerGeometry() {
    const parts = [];
    const stem = new THREE.TubeGeometry(new THREE.LineCurve3(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.28, 0)
    ), 4, 0.018, 6, false);
    parts.push({ geo: stem, colorHex: 0x2E8B38 });

    // 三つ葉
    for (let l = 0; l < 3; l++) {
      const a = (l / 3) * Math.PI * 2 + 0.4;
      const cl = new THREE.SphereGeometry(0.095, 8, 6);
      cl.scale(1.1, 0.18, 1.0);
      cl.translate(Math.cos(a) * 0.10, 0.08, Math.sin(a) * 0.10);
      parts.push({ geo: cl, colorHex: 0x3CA444 });
    }

    // 丸花穂
    const floret = createDisplacedLobeGeometry(0.13, 0.16, 0.13, 0, 0.31, 0, 4.4);
    parts.push({ geo: floret, colorHex: 0xFFFFFF, aoFn: (x, y) => 0.72 + 0.34 * smoothstep01((y - 0.16) / 0.26) });
    return mergeColoredGeometries(parts);
  }

  // 水辺のガマの穂（葦の茎＋しなる剣葉3枚＋ビロード茶色のガマ穂2本）
  function buildCattailClumpGeometry() {
    const parts = [];
    const stalks = [
      { ox: 0.0, oz: 0.0, h: 1.48, leanX: 0.08, leanZ: 0.04 },
      { ox: 0.14, oz: -0.10, h: 1.26, leanX: -0.10, leanZ: 0.09 }
    ];
    stalks.forEach((st) => {
      const reed = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(st.ox, 0, st.oz),
        new THREE.Vector3(st.ox + st.leanX * 0.5, st.h * 0.55, st.oz + st.leanZ * 0.5),
        new THREE.Vector3(st.ox + st.leanX, st.h, st.oz + st.leanZ)
      ), 10, 0.024, 7, false);
      parts.push({ geo: reed, colorHex: 0x3F8E3D, aoFn: (x, y) => 0.55 + 0.45 * Math.min(1, y / 0.6) });

      // 茶色いガマの穂（丸みのあるソーセージ形回転体）
      const spikePts = [
        new THREE.Vector2(0.024, -0.18),
        new THREE.Vector2(0.068, -0.13),
        new THREE.Vector2(0.072, 0.13),
        new THREE.Vector2(0.022, 0.18),
        new THREE.Vector2(0.004, 0.30)
      ];
      const spike = new THREE.LatheGeometry(spikePts, 14);
      spike.translate(st.ox + st.leanX * 0.86, st.h * 0.82, st.oz + st.leanZ * 0.86);
      parts.push({ geo: spike, colorHex: 0x5C3318 });
    });

    // しなる剣葉3枚
    for (let l = 0; l < 3; l++) {
      const a = (l / 3) * Math.PI * 2 + 0.5;
      const leafCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0, 0.02, 0),
        new THREE.Vector3(Math.cos(a) * 0.16, 0.65, Math.sin(a) * 0.16),
        new THREE.Vector3(Math.cos(a) * 0.44, 0.96, Math.sin(a) * 0.44)
      );
      const blade = new THREE.TubeGeometry(leafCurve, 10, 0.032, 5, false);
      blade.scale(1.0, 1.0, 0.45);
      parts.push({ geo: blade, colorHex: 0x4EA444, aoFn: (x, y) => 0.50 + 0.50 * Math.min(1, y / 0.5) });
    }
    return mergeColoredGeometries(parts);
  }

  // ゾーン3：素の半球を廃止した4辺ぷっくりフラワー/スクエア型キルトクッション丘ジオメトリ
  function buildPuffyQuiltCushionGeometry(radius, height) {
    const geo = new THREE.SphereGeometry(1.0, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const rHoriz = Math.hypot(vx, vz);
      const ang = Math.atan2(vz, vx);

      // 4辺がぷっくり張り出し、4方向の縫い目谷間がくびれるクッション輪郭
      const squarePuff = 1.0 + 0.11 * Math.cos(ang * 4) - 0.05 * Math.cos(ang * 8);
      // 頂点中央のくるみボタン引き込みディンプル（くぼみ）
      const topIndent = Math.exp(-(rHoriz * rHoriz) / 0.08) * 0.24;
      // 放射縫い目4本の浅い谷
      const seamGroove = Math.pow(Math.abs(Math.sin(ang * 2)), 8) * rHoriz * 0.08;

      pos.setXYZ(
        i,
        vx * radius * squarePuff,
        Math.max(-0.08, (vy - topIndent - seamGroove) * height),
        vz * radius * squarePuff
      );
    }
    geo.computeVertexNormals();
    applyBoxProjectedUVs(geo, 2.4);
    return geo;
  }

  // ゾーン4巨大ケーキ：各段の上端から側面へ不規則にとろりと垂れ下がる生クリームドリップスカート（周方向72分割）
  function buildCreamDripSkirtGeometry(radius, topY, baseDrop, seed) {
    const segsAround = 72;
    const segsVert = 10;
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= segsAround; i++) {
      const u = i / segsAround;
      const th = u * Math.PI * 2;
      // 複数周期波を合成した自然な不規則とろり垂れ長さ
      const wave = 0.52
        + 0.22 * Math.sin(th * 5 + seed)
        + 0.16 * Math.sin(th * 9 + seed * 1.7)
        + 0.12 * Math.cos(th * 14 + seed * 2.3)
        + 0.08 * Math.sin(th * 19 + seed * 0.8);
      const dropLen = baseDrop * (0.48 + Math.max(0.08, wave) * 0.95);

      for (let j = 0; j <= segsVert; j++) {
        const v = j / segsVert; // 0: 上端 .. 1: 垂れ先端しずく玉
        // 下端でぷっくり丸く膨らんで絞られるしずく断面
        const bulge = Math.sin(v * Math.PI) * 0.08 + (v > 0.72 ? Math.sin(((v - 0.72) / 0.28) * Math.PI) * 0.07 : 0);
        const rHere = radius + 0.06 + bulge - (v > 0.92 ? (v - 0.92) * 0.65 : 0);
        const yHere = topY - v * dropLen;

        positions.push(Math.cos(th) * rHere, yHere, Math.sin(th) * rHere);
        uvs.push(u * 6, v);
      }
    }

    const stride = segsVert + 1;
    for (let i = 0; i < segsAround; i++) {
      for (let j = 0; j < segsVert; j++) {
        const a0 = i * stride + j;
        const a1 = a0 + 1;
        const b0 = (i + 1) * stride + j;
        const b1 = b0 + 1;
        // 外向き法線: d(theta) x d(-y) -> (a0, b0, b1), (a0, b1, a1) を検証:
        // th=0 (x=R, z=0): b0-a0 = (0, 0, +dZ), a1-a0 = (0, -dY, 0)
        // (a1 - a0) x (b0 - a0) = (0, -dY, 0) x (0, 0, +dZ) = (-dY*dZ, 0, 0) -> 内向き!
        // したがって (b0 - a0) x (a1 - a0) = (+dY*dZ, 0, 0) -> 外向き (+X)!
        indices.push(a0, b0, b1);
        indices.push(a0, b1, a1);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // 星口金で絞った螺旋凹凸ホイップロゼット粒
  function buildPipedRosetteGeometry(radius, height) {
    const pts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(radius * 0.96, 0.02),
      new THREE.Vector2(radius, height * 0.28),
      new THREE.Vector2(radius * 0.72, height * 0.62),
      new THREE.Vector2(radius * 0.32, height * 0.88),
      new THREE.Vector2(0.001, height * 1.12)
    ];
    const geo = new THREE.LatheGeometry(pts, 24);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const r = Math.hypot(vx, vz);
      if (r > 0.02) {
        const ang = Math.atan2(vz, vx) + (vy / height) * 2.2;
        const starFlute = 1.0 + 0.14 * Math.cos(ang * 6);
        pos.setXYZ(i, vx * starFlute, vy, vz * starFlute);
      }
    }
    geo.computeVertexNormals();
    return geo;
  }

  // 尻尾がツンと反り上がり左右に立体羽モールドを持つ親子アヒル組立体
  function buildSculptedDuckAssembly(M, isParent) {
    const dg = new THREE.Group();

    // 回転体をベースに後端（-X）をツンと上へ反り上げたアヒル胴体
    const bodyPts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(0.42, 0.04),
      new THREE.Vector2(0.54, 0.22),
      new THREE.Vector2(0.46, 0.44),
      new THREE.Vector2(0.24, 0.52),
      new THREE.Vector2(0.001, 0.55)
    ];
    const bodyGeo = new THREE.LatheGeometry(bodyPts, 28);
    const bPos = bodyGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      let vx = bPos.getX(i) * 1.28;
      let vy = bPos.getY(i);
      let vz = bPos.getZ(i) * 0.92;
      // 尻尾側（vx < -0.15）をキュッと細めつつツンと上へ反り上げる
      if (vx < -0.15) {
        const t = Math.min(1, (-0.15 - vx) / 0.56);
        vy += t * t * 0.24;
        vz *= (1.0 - t * 0.36);
        vx -= t * 0.12;
      }
      bPos.setXYZ(i, vx, vy, vz);
    }
    bodyGeo.computeVertexNormals();
    const bodyMesh = new THREE.Mesh(bodyGeo, M.duckYellowEnamel);
    bodyMesh.castShadow = true;
    dg.add(bodyMesh);

    // 左右のぷっくり立体たたみ羽モールド
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0.22, 0.0);
    wingShape.quadraticCurveTo(0.05, 0.19, -0.34, 0.16);
    wingShape.quadraticCurveTo(-0.44, 0.08, -0.26, -0.06);
    wingShape.quadraticCurveTo(0.04, -0.12, 0.22, 0.0);
    const sideWingGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.025,
      bevelThickness: 0.025
    }), 0.6);

    [-1, 1].forEach((side) => {
      const sw = new THREE.Mesh(sideWingGeo, M.duckYellowEnamel);
      sw.position.set(-0.04, 0.29, side * 0.44);
      sw.rotation.y = side * -0.14;
      sw.castShadow = true;
      dg.add(sw);
    });

    // 首・頭部ピボット
    const headPivot = new THREE.Group();
    headPivot.position.set(0.36, 0.56, 0);

    const headPts = [
      new THREE.Vector2(0.001, -0.24),
      new THREE.Vector2(0.24, -0.15),
      new THREE.Vector2(0.30, 0.02),
      new THREE.Vector2(0.26, 0.20),
      new THREE.Vector2(0.001, 0.30)
    ];
    const headMesh = new THREE.Mesh(new THREE.LatheGeometry(headPts, 24), M.duckYellowEnamel);
    headMesh.castShadow = true;
    headPivot.add(headMesh);

    // 丸みのある平たいくちばし
    const billShape = createRoundedRectShape(0.28, 0.24, 0.09);
    const billGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(billShape, {
      depth: 0.07,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.025,
      bevelThickness: 0.025
    }), 0.5);
    billGeo.rotateX(Math.PI * 0.5);
    const bill = new THREE.Mesh(billGeo, M.duckBeakOrange);
    bill.position.set(0.28, 0.0, 0);
    headPivot.add(bill);

    [-0.15, 0.15].forEach((ez) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 12), M.eyeDarkEnamel);
      eye.position.set(0.20, 0.09, ez);
      headPivot.add(eye);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), M.carCreamTrim);
      glint.position.set(0.23, 0.11, ez - 0.015);
      headPivot.add(glint);
    });

    // 親アヒル専用のかわいい水兵帽（セーラーキャップ）
    if (isParent) {
      const capGroup = new THREE.Group();
      capGroup.position.set(-0.02, 0.27, 0);
      capGroup.rotation.z = 0.16;
      const brim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.042, 12, 22), M.whiteStucco);
      brim.rotation.x = Math.PI * 0.5;
      capGroup.add(brim);
      const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 20), M.partSkyBlueEnamel);
      ribbon.position.y = 0.03;
      capGroup.add(ribbon);
      const topCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.17, 0.08, 20), M.whiteStucco);
      topCrown.position.y = 0.09;
      capGroup.add(topCrown);
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), M.goldMetal);
      pom.position.y = 0.15;
      capGroup.add(pom);
      headPivot.add(capGroup);
    }

    dg.add(headPivot);
    dg.userData.headPivot = headPivot;
    return dg;
  }

  // 空の立体積雲クラスタ（平らな底面＋上部に5〜7個の大小球房、日向ウォームホワイト×底面クールブルー陰影）
  function buildVolumetricCumulusCluster(seed, scaleMul) {
    const rng = mulberry32(seed);
    const puffCount = 5 + Math.floor(rng() * 3);
    const parts = [];
    for (let p = 0; p < puffCount; p++) {
      const t = puffCount > 1 ? p / (puffCount - 1) - 0.5 : 0;
      const ox = t * 14.0 + (rng() - 0.5) * 3.5;
      const oz = (rng() - 0.5) * 6.5;
      const isCenter = Math.abs(t) < 0.25;
      const rx = (4.6 + rng() * 3.6 + (isCenter ? 2.0 : 0)) * scaleMul;
      const ry = (3.4 + rng() * 2.8 + (isCenter ? 2.2 : 0)) * scaleMul;
      const rz = (4.2 + rng() * 3.0) * scaleMul;
      const oy = (isCenter ? 1.8 : 0.4 + rng() * 1.2) * scaleMul;

      const sphere = new THREE.SphereGeometry(1.0, 16, 12);
      const pos = sphere.attributes.position;
      const cols = [];
      const cTop = new THREE.Color(0xFFFDF6);
      const cBot = new THREE.Color(0x95B4D2);
      const cTmp = new THREE.Color();

      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        // 底面をフラットに揃える積雲特有のシルエット
        let py = vy * ry + oy;
        if (py < 0) py *= 0.22;
        const px = vx * rx + ox;
        const pz = vz * rz + oz;
        pos.setXYZ(i, px, py, pz);

        const shade = smoothstep01((py + 0.5 * scaleMul) / (5.8 * scaleMul) - vx * 0.14 + vz * 0.12);
        cTmp.copy(cBot).lerp(cTop, shade);
        cols.push(cTmp.r, cTmp.g, cTmp.b);
      }
      sphere.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      sphere.computeVertexNormals();
      parts.push({ geo: sphere, colorHex: 0xFFFFFF });
    }
    return mergeColoredGeometries(parts);
  }

  // 360度連続有機連峰リングメッシュ生成（第1里山リング16峰 ／ 第2遠景山脈リング18峰）
  function buildMountainRingMesh(centerX, centerZ, innerR, outerR, peakCount, minH, maxH, mat, colBaseHex, colPeakHex, seed) {
    const aSegs = peakCount * 10;
    const rSegs = 12;
    const positions = [];
    const uvs = [];
    const colors = [];
    const indices = [];

    const cBase = new THREE.Color(colBaseHex);
    const cPeak = new THREE.Color(colPeakHex);
    const cTmp = new THREE.Color();

    for (let i = 0; i <= aSegs; i++) {
      const u = i / aSegs;
      const ang = u * Math.PI * 2;

      // 峰の周期＋有機高調波で単調でない自然な山稜シルエットを生成
      const primary = 0.5 + 0.5 * Math.cos(ang * peakCount + seed);
      const harmonic2 = 0.5 + 0.5 * Math.sin(ang * (peakCount * 0.5 + 3) + seed * 1.9);
      const harmonic3 = 0.5 + 0.5 * Math.cos(ang * (peakCount * 2 - 1) + seed * 0.7);
      let peakFactor = primary * 0.58 + harmonic2 * 0.27 + harmonic3 * 0.15;

      // コース正面奥（巨大ケーキの真後ろ ang ≈ 0）はケーキの輪郭が美しく映えるよう少し穏やかな鞍部にする
      const cakeWindow = Math.exp(-Math.pow(Math.sin(ang * 0.5), 2) / 0.045) * (Math.cos(ang) > 0 ? 1 : 0);
      peakFactor *= (1.0 - cakeWindow * 0.26);

      const ridgeH = minH + peakFactor * (maxH - minH);
      const ridgeR = innerR + (outerR - innerR) * (0.44 + 0.14 * Math.sin(ang * 5 + seed));

      for (let j = 0; j <= rSegs; j++) {
        const v = j / rSegs; // 0: 内側裾野 .. 0.48: 稜線頂 .. 1.0: 外側背面裾野
        const r = innerR + v * (outerR - innerR) + Math.sin(ang * 7 + v * 4) * 3.2;
        const distFromRidge = (r - ridgeR) / ((outerR - innerR) * 0.52);
        let h = ridgeH * Math.exp(-distFromRidge * distFromRidge * 2.15);
        // 稜線の微細尾根ひだ
        h += Math.sin(ang * peakCount * 3 + v * 6) * ridgeH * 0.06 * (1.0 - Math.abs(v - 0.5) * 1.8);
        if (j === 0 || j === rSegs) h = -1.8;

        const px = centerX + Math.cos(ang) * r;
        const pz = centerZ + Math.sin(ang) * r;
        positions.push(px, h, pz);
        uvs.push(u * 28, v * 5);

        const hNorm = smoothstep01(h / Math.max(1, maxH * 0.88));
        cTmp.copy(cBase).lerp(cPeak, hNorm);
        colors.push(cTmp.r, cTmp.g, cTmp.b);
      }
    }

    const stride = rSegs + 1;
    for (let i = 0; i < aSegs; i++) {
      for (let j = 0; j < rSegs; j++) {
        const a0 = i * stride + j;
        const a1 = a0 + 1;
        const b0 = (i + 1) * stride + j;
        const b1 = b0 + 1;
        // ang増加 = +Zから-Z時計回り(上から見て): d(ang) x d(r) = 上向き (+Y)!
        // a0->b0 が d(ang), a0->a1 が d(r) なので (b0-a0) x (a1-a0) が +Y? 検算:
        // ang=0 (x=+r, z=0): b0-a0 = (0, 0, +r*dAng), a1-a0 = (+dR, 0, 0)
        // (b0 - a0) x (a1 - a0) = (0, 0, +) x (+, 0, 0) = (0, +1, 0) -> 外向き上 (+Y)!
        indices.push(a0, b0, b1);
        indices.push(a0, b1, a1);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  // 遠景里山中腹の赤い三角屋根パークロッジ風コテージ
  function buildParkLodgeCottage(M, scale) {
    const g = new THREE.Group();
    const s = scale || 1.0;

    // 切妻壁と白漆喰ボディ
    const wallShape = new THREE.Shape();
    wallShape.moveTo(-2.4, 0);
    wallShape.lineTo(2.4, 0);
    wallShape.lineTo(2.4, 2.5);
    wallShape.lineTo(0, 4.3);
    wallShape.lineTo(-2.4, 2.5);
    wallShape.closePath();
    const wallGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(wallShape, {
      depth: 3.6,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.08,
      bevelThickness: 0.08
    }), 3.0);
    wallGeo.translate(0, 0, -1.8);
    const walls = new THREE.Mesh(wallGeo, M.whiteStucco);
    walls.castShadow = true;
    g.add(walls);

    // 赤い三角屋根
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-2.95, 2.25);
    roofShape.lineTo(0, 4.65);
    roofShape.lineTo(2.95, 2.25);
    roofShape.lineTo(2.65, 1.98);
    roofShape.lineTo(0, 4.15);
    roofShape.lineTo(-2.65, 1.98);
    roofShape.closePath();
    const roofGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(roofShape, {
      depth: 4.3,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.06,
      bevelThickness: 0.06
    }), 3.0);
    roofGeo.translate(0, 0, -2.15);
    const roof = new THREE.Mesh(roofGeo, M.bridgeVermilionWood);
    roof.castShadow = true;
    g.add(roof);

    // 石造りの煙突と温かい窓灯り
    const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 2.2, 8), M.stoneMasonry);
    chimney.position.set(1.2, 3.9, -0.6);
    g.add(chimney);

    [-1.1, 1.1].forEach((wx) => {
      const win = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), M.gaugePlateLit);
      win.scale.set(1.0, 1.25, 0.25);
      win.position.set(wx, 1.45, 1.88);
      g.add(win);
    });

    g.scale.setScalar(s);
    return g;
  }

  // 石造りの展望時計塔（文字・数字ゼロ、時計針のみ）
  function buildStoneClockTower(M) {
    const g = new THREE.Group();
    const towerPts = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(2.6, 0.1),
      new THREE.Vector2(2.1, 5.5),
      new THREE.Vector2(1.9, 10.2),
      new THREE.Vector2(2.35, 10.8),
      new THREE.Vector2(2.35, 12.6),
      new THREE.Vector2(0.001, 12.8)
    ];
    const body = new THREE.Mesh(new THREE.LatheGeometry(towerPts, 8), M.stoneMasonry);
    body.castShadow = true;
    g.add(body);

    const spirePts = [
      new THREE.Vector2(0.001, 12.6),
      new THREE.Vector2(2.65, 12.6),
      new THREE.Vector2(1.2, 15.2),
      new THREE.Vector2(0.25, 17.6),
      new THREE.Vector2(0.001, 18.5)
    ];
    const spire = new THREE.Mesh(new THREE.LatheGeometry(spirePts, 8), M.windmillRoofPalette[2]);
    spire.castShadow = true;
    g.add(spire);

    // 丸時計盤（針2本のみ・数字一切なし）
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.22, 24), M.carCreamTrim);
    dial.rotation.x = Math.PI * 0.5;
    dial.position.set(0, 9.2, 1.95);
    g.add(dial);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.11, 10, 24), M.goldMetal);
    rim.position.set(0, 9.2, 2.02);
    g.add(rim);

    const hHand = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.62, 8), M.darkCavity);
    hHand.position.set(0.18, 9.42, 2.10);
    hHand.rotation.z = -0.6;
    const mHand = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.88, 8), M.darkCavity);
    mHand.position.set(-0.22, 9.52, 2.12);
    mHand.rotation.z = 0.52;
    g.add(hHand, mHand);
    return g;
  }

  // 上空をゆったり漂うカラフル熱気球（回転体ゴアバルーン＋籐ゴンドラ）
  function buildHotAirBalloon(M, mainMat, stripeMat) {
    const g = new THREE.Group();
    const envPts = [
      new THREE.Vector2(0.55, 1.8),
      new THREE.Vector2(0.75, 2.5),
      new THREE.Vector2(1.95, 4.4),
      new THREE.Vector2(2.85, 6.8),
      new THREE.Vector2(2.72, 8.9),
      new THREE.Vector2(1.65, 10.3),
      new THREE.Vector2(0.001, 10.8)
    ];
    const envGeo = new THREE.LatheGeometry(envPts, 24);
    const balloon = new THREE.Mesh(envGeo, mainMat);
    g.add(balloon);

    // 縦ゴアリブ飾り
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const ribPts = envPts.map((pt) => new THREE.Vector3(Math.cos(a) * (pt.x + 0.05), pt.y, Math.sin(a) * (pt.x + 0.05)));
      const rib = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribPts), 16, 0.11, 8, false), stripeMat);
      g.add(rib);
    }

    // バーナーの温かい灯り＋吊りロープ4本＋籐ゴンドラバスケット
    const burner = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), M.candleFlame);
    burner.position.y = 1.65;
    g.add(burner);

    for (let r = 0; r < 4; r++) {
      const a = (r / 4) * Math.PI * 2 + 0.4;
      const rope = buildBeamBetween(
        new THREE.Vector3(Math.cos(a) * 0.55, 1.85, Math.sin(a) * 0.55),
        new THREE.Vector3(Math.cos(a) * 0.48, 0.75, Math.sin(a) * 0.48),
        0.025,
        M.hempRope
      );
      if (rope) g.add(rope);
    }

    const basketPts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(0.52, 0.02),
      new THREE.Vector2(0.58, 0.76),
      new THREE.Vector2(0.50, 0.78),
      new THREE.Vector2(0.46, 0.12),
      new THREE.Vector2(0.001, 0.10)
    ];
    const basket = new THREE.Mesh(new THREE.LatheGeometry(basketPts, 16), M.hempRope);
    g.add(basket);
    return g;
  }

  // ===========================================================================
  // 6. 4ゾーン色彩パノラマ着地ワールド ＋ 距離ランドマーク32基 ＋ 360度二重連峰
  // ===========================================================================
  function buildPanoramaWorld(Sim, M) {
    const world = new THREE.Group();
    const rng = mulberry32(99001);

    // 1) 全天スカイドーム（半径 540m：高空飛行・360度見渡しでも余裕の包囲半径）
    const sky = new THREE.Mesh(new THREE.SphereGeometry(540, 36, 22), M.skyDome);
    world.add(sky);

    // 2) メイン4ゾーン地形メッシュ（分割数 240 × 96、頂点カラーによる4ゾーン色分け＆5m芝刈りストライプ）
    const segX = 240;
    const segZ = 96;
    const minGroundX = -62;
    const widthX = 262; // -62m 〜 +200m
    const depthZ = 98;  // -49m 〜 +49m
    const groundGeo = new THREE.PlaneGeometry(widthX, depthZ, segX, segZ);
    groundGeo.rotateX(-Math.PI * 0.5);
    groundGeo.translate(minGroundX + widthX * 0.5, 0, 0);

    const posAttr = groundGeo.attributes.position;
    const gColors = new Float32Array(posAttr.count * 3);

    // meadow.map の明緑ベースと乗算して指定の鮮やかな発色になるよう補正した頂点カラーパレット
    const cStartLight = new THREE.Color(0x63BD5A);
    const cStartDark = new THREE.Color(0x4C9B45);
    const cZ1Light = new THREE.Color(0x7EE668);   // 乗算後 ≈ #64C84E
    const cZ1Dark = new THREE.Color(0x58BD4D);    // 乗算後 ≈ #469E3B
    const cZ2Sand = new THREE.Color(0xFFF0C7);    // 池岸辺の砂州暖色
    const cZ3Light = new THREE.Color(0x98E365);   // 乗算後 ≈ #78C24B ゴールデンメドウ
    const cZ3Dark = new THREE.Color(0x70B84B);    // 乗算後 ≈ #589A38
    const cZ4Lawn = new THREE.Color(0x6BD464);
    const cOuterHill = new THREE.Color(0x4A9848);
    const cVert = new THREE.Color();

    function evalFullGroundHeight(vx, vz) {
      let vy = 0;
      if (vx >= 38.0 && vx <= 75.0 && Math.abs(vz) <= 16.4) {
        const edgeX = Math.min(vx - 38.0, 75.0 - vx);
        const edgeZ = 16.4 - Math.abs(vz);
        const blend = Math.min(1, Math.min(edgeX, edgeZ) / 2.5);
        vy = -0.82 * blend;
      } else if (vx > 75.0 && vx < 115.0 && Math.abs(vz) <= 22.0) {
        const u = (vx - 75.0) / 40.0;
        const zFade = Math.max(0, 1 - Math.max(0, Math.abs(vz) - 16) / 6);
        vy = Math.sin(u * Math.PI) * 1.15 * zFade;
      }
      if (Math.abs(vz) > 21.0) {
        const out = Math.min(1.15, (Math.abs(vz) - 21.0) / 26.0);
        vy += out * out * 7.8 + Math.sin(vx * 0.065) * out * 1.6;
      }
      return vy;
    }

    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      const vy = evalFullGroundHeight(vx, vz);
      posAttr.setY(i, vy);

      // 5m刻みの交互芝刈りストライプ係数
      const stripeIdx = Math.floor((vx + 100.0) / 5.0);
      const isLightStripe = (stripeIdx % 2) === 0;

      if (vx < 10.0) {
        cVert.copy(isLightStripe ? cStartLight : cStartDark);
      } else if (vx < 38.0) {
        cVert.copy(isLightStripe ? cZ1Light : cZ1Dark);
      } else if (vx <= 75.0) {
        const inShore = vx >= 35.2 && vx <= 77.8 && Math.abs(vz) <= 18.8;
        cVert.copy(inShore ? cZ2Sand : (isLightStripe ? cZ1Light : cZ1Dark));
      } else if (vx < 115.0) {
        cVert.copy(isLightStripe ? cZ3Light : cZ3Dark);
      } else {
        cVert.copy(cZ4Lawn);
      }

      if (Math.abs(vz) > 20.5) {
        const outT = smoothstep01((Math.abs(vz) - 20.5) / 16.0);
        cVert.lerp(cOuterHill, outT * 0.68);
      }

      gColors[i * 3] = cVert.r;
      gColors[i * 3 + 1] = cVert.g;
      gColors[i * 3 + 2] = cVert.b;
    }
    groundGeo.setAttribute('color', new THREE.BufferAttribute(gColors, 3));
    groundGeo.computeVertexNormals();

    const groundMesh = new THREE.Mesh(groundGeo, M.meadowGround);
    groundMesh.receiveShadow = true;
    world.add(groundMesh);

    // 3) 地面のエッジ露出を完全にゼロにする半径365m外周草原スカート地形
    const skirtASegs = 84;
    const skirtRSegs = 12;
    const skPos = [];
    const skUvs = [];
    const skCol = [];
    const skIdx = [];
    const skCenterX = 72;
    for (let i = 0; i <= skirtASegs; i++) {
      const u = i / skirtASegs;
      const ang = u * Math.PI * 2;
      for (let j = 0; j <= skirtRSegs; j++) {
        const v = j / skirtRSegs;
        const r = 36 + v * 332; // 36m 〜 368m
        const sx = skCenterX + Math.cos(ang) * r;
        const sz = Math.sin(ang) * r;
        // メイン地面直下ではわずかに低く潜り、外周へ向かって緩やかにうねる
        const insideMain = (sx > minGroundX + 4 && sx < minGroundX + widthX - 4 && Math.abs(sz) < depthZ * 0.5 - 3);
        let sy = insideMain ? -1.4 : (-0.35 + smoothstep01((r - 95) / 220) * 4.5 + Math.sin(ang * 6 + v * 5) * 1.1 * v);
        skPos.push(sx, sy, sz);
        skUvs.push(sx / 18.0, sz / 18.0);
        cVert.setHex(0x52A44D).lerp(new THREE.Color(0x3D8450), v * 0.65);
        skCol.push(cVert.r, cVert.g, cVert.b);
      }
    }
    const skStride = skirtRSegs + 1;
    for (let i = 0; i < skirtASegs; i++) {
      for (let j = 0; j < skirtRSegs; j++) {
        const a0 = i * skStride + j;
        const a1 = a0 + 1;
        const b0 = (i + 1) * skStride + j;
        const b1 = b0 + 1;
        skIdx.push(a0, b0, b1, a0, b1, a1);
      }
    }
    const skirtGeo = new THREE.BufferGeometry();
    skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skPos, 3));
    skirtGeo.setAttribute('uv', new THREE.Float32BufferAttribute(skUvs, 2));
    skirtGeo.setAttribute('color', new THREE.Float32BufferAttribute(skCol, 3));
    skirtGeo.setIndex(skIdx);
    skirtGeo.computeVertexNormals();
    const skirtMesh = new THREE.Mesh(skirtGeo, M.meadowGround);
    skirtMesh.receiveShadow = true;
    world.add(skirtMesh);

    // X = 0m 地上離陸基準ライン（赤白チェッカー縁石フラッシュライン）
    const zeroCurbGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(createRoundedRectShape(0.65, 1.9, 0.12), {
      depth: 0.08,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.02,
      bevelThickness: 0.02
    }), 1.0);
    zeroCurbGeo.rotateX(Math.PI * 0.5);
    for (let k = -8; k <= 8; k++) {
      const curb = new THREE.Mesh(zeroCurbGeo, Math.abs(k) % 2 === 0 ? M.carRedEnamel : M.carCreamTrim);
      curb.position.set(0.0, 0.03, k * 2.0);
      curb.receiveShadow = true;
      world.add(curb);
    }

    // =========================================================================
    // ゾーン2（38〜75m）：川砂ビーチ襟 ＋ 2層水面（水底コースティクス河床＋クリアコート水面）
    //                     ＋ 親子アヒル6羽 ＋ ミニ桟橋 ＋ 太鼓橋（アーチ主桁・擬宝珠・曲線欄干）
    // =========================================================================
    // 池周囲 2.5m 幅の川砂ベージュ岸辺リング (#E6D3A8)
    const shoreOuter = createRoundedRectShape(42.2, 37.2, 3.6);
    const shoreHole = new THREE.Path();
    const hW = 18.2;
    const hZ = 15.6;
    shoreHole.moveTo(-hW, -hZ);
    shoreHole.lineTo(hW, -hZ);
    shoreHole.lineTo(hW, hZ);
    shoreHole.lineTo(-hW, hZ);
    shoreHole.closePath();
    shoreOuter.holes.push(shoreHole);
    const shoreGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(shoreOuter, {
      depth: 0.07,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.12,
      bevelThickness: 0.03
    }), 5.0);
    shoreGeo.rotateX(Math.PI * 0.5);
    const shoreMesh = new THREE.Mesh(shoreGeo, M.pondSandShore);
    shoreMesh.position.set(56.5, 0.035, 0);
    shoreMesh.receiveShadow = true;
    world.add(shoreMesh);

    // 水底コースティクス河床メッシュ（浅瀬エメラルド → 中央深み #0E4863）
    const bedGeo = new THREE.PlaneGeometry(37.4, 32.4, 28, 24);
    bedGeo.rotateX(-Math.PI * 0.5);
    const bedPos = bedGeo.attributes.position;
    for (let i = 0; i < bedPos.count; i++) {
      const bx = bedPos.getX(i) / 18.7;
      const bz = bedPos.getZ(i) / 16.2;
      const r2 = Math.min(1, bx * bx * 0.7 + bz * bz * 0.7);
      bedPos.setY(i, -0.78 + r2 * 0.56);
    }
    bedGeo.computeVertexNormals();
    const pondBedMesh = new THREE.Mesh(bedGeo, M.pondBed);
    pondBedMesh.position.set(56.5, 0, 0);
    pondBedMesh.receiveShadow = true;
    world.add(pondBedMesh);

    // 上層クリアコート半透明水面メッシュ
    const waterGeo = new THREE.PlaneGeometry(37.2, 32.2, 36, 28);
    waterGeo.rotateX(-Math.PI * 0.5);
    const waterMesh = new THREE.Mesh(waterGeo, M.pondWater);
    waterMesh.position.set(56.5, -0.10, 0);
    waterMesh.receiveShadow = true;
    world.add(waterMesh);

    // 水辺の小さな木製ミニ桟橋1基（手前岸 X = 46.5m, Z = -16.4m → -12.6m）
    const pierGroup = new THREE.Group();
    pierGroup.position.set(46.5, 0, -16.2);
    const pierPlankGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(createRoundedRectShape(2.4, 0.44, 0.08), {
      depth: 0.10,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.02,
      bevelThickness: 0.02
    }), 1.4);
    pierPlankGeo.rotateX(Math.PI * 0.5);
    for (let p = 0; p < 8; p++) {
      const pl = new THREE.Mesh(pierPlankGeo, M.woodWarm);
      pl.position.set(0, 0.34, p * 0.52);
      pl.castShadow = true;
      pl.receiveShadow = true;
      pierGroup.add(pl);
    }
    [
      [-1.0, 0.2], [1.0, 0.2], [-1.0, 1.9], [1.0, 1.9], [-1.0, 3.6], [1.0, 3.6]
    ].forEach(([px, pz], pIdx) => {
      const postH = pIdx >= 4 ? 1.15 : 0.85;
      const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, postH + 0.5, 12), M.woodDark);
      pil.position.set(px, postH * 0.5 - 0.15, pz);
      pil.castShadow = true;
      pierGroup.add(pil);
    });
    const pierRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.09, 12, 20), M.duckBeakOrange);
    pierRing.position.set(1.0, 0.72, 3.65);
    pierGroup.add(pierRing);
    const pierAO = makeContactAODisc(M, 1.6, 1.2);
    pierAO.position.set(0, 0.05, 0.4);
    pierGroup.add(pierAO);
    world.add(pierGroup);

    // アーチ太鼓橋（アーチ主桁2本・石積み橋台2基・擬宝珠付き朱塗り親柱と曲線欄干）
    const bridgeGroup = new THREE.Group();
    const plankCount = 28;
    const plankGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(createRoundedRectShape(1.18, 4.75, 0.12), {
      depth: 0.15,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.035,
      bevelThickness: 0.035
    }), 1.8);
    plankGeo.rotateX(Math.PI * 0.5);

    // アーチ主桁2本＋曲線欄干手すり2本
    [-2.05, 2.05].forEach((rz) => {
      const girderPts = [];
      const handrailPts = [];
      const midRailPts = [];
      for (let i = 0; i <= 32; i++) {
        const u = i / 32;
        const bx = 37.6 + u * 37.8;
        const by = Math.sin(u * Math.PI) * 2.4;
        girderPts.push(new THREE.Vector3(bx, by - 0.22, 10.8 + rz * 0.86));
        handrailPts.push(new THREE.Vector3(bx, by + 1.04, 10.8 + rz));
        midRailPts.push(new THREE.Vector3(bx, by + 0.56, 10.8 + rz));
      }
      const girder = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(girderPts), 40, 0.19, 10, false),
        M.woodDark
      );
      girder.castShadow = true;
      bridgeGroup.add(girder);

      const handrail = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(handrailPts), 40, 0.085, 10, false),
        M.bridgeVermilionWood
      );
      handrail.castShadow = true;
      bridgeGroup.add(handrail);

      const midRail = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(midRailPts), 40, 0.055, 8, false),
        M.bridgeVermilionWood
      );
      bridgeGroup.add(midRail);
    });

    // 擬宝珠（ぎぼし）飾り回転体
    const giboshiPts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(0.15, 0.01),
      new THREE.Vector2(0.12, 0.07),
      new THREE.Vector2(0.16, 0.15),
      new THREE.Vector2(0.09, 0.25),
      new THREE.Vector2(0.001, 0.34)
    ];
    const giboshiGeo = new THREE.LatheGeometry(giboshiPts, 18);

    for (let i = 0; i <= plankCount; i++) {
      const u = i / plankCount;
      const bx = 38.0 + u * 37.0;
      const by = Math.sin(u * Math.PI) * 2.4;
      const slope = Math.atan2(Math.cos(u * Math.PI) * 2.4 * Math.PI, 37.0);
      const plank = new THREE.Mesh(plankGeo, M.woodWarm);
      plank.position.set(bx, by, 10.8);
      plank.rotation.z = slope;
      plank.castShadow = true;
      plank.receiveShadow = true;
      bridgeGroup.add(plank);

      if (i % 4 === 0) {
        const isEndPost = (i === 0 || i === plankCount || i === plankCount * 0.5);
        [-2.05, 2.05].forEach((rz) => {
          const postH = isEndPost ? 1.18 : 1.04;
          const post = new THREE.Mesh(
            new THREE.CylinderGeometry(isEndPost ? 0.13 : 0.095, isEndPost ? 0.15 : 0.11, postH, 12),
            M.bridgeVermilionWood
          );
          post.position.set(bx, by + postH * 0.5, 10.8 + rz);
          post.castShadow = true;
          bridgeGroup.add(post);

          if (isEndPost) {
            const gib = new THREE.Mesh(giboshiGeo, M.goldMetal);
            gib.position.set(bx, by + postH, 10.8 + rz);
            bridgeGroup.add(gib);
          }
        });
      }
    }

    // 両岸の石積み橋台＋接地AO
    [37.5, 75.5].forEach((ax) => {
      const abutGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(createRoundedRectShape(1.9, 5.4, 0.3), {
        depth: 0.65,
        bevelEnabled: true,
        bevelSegments: 2,
        bevelSize: 0.08,
        bevelThickness: 0.08
      }), 2.0);
      abutGeo.rotateX(Math.PI * 0.5);
      const abut = new THREE.Mesh(abutGeo, M.stoneMasonry);
      abut.position.set(ax, 0.42, 10.8);
      abut.castShadow = true;
      abut.receiveShadow = true;
      bridgeGroup.add(abut);

      const bAO = makeContactAODisc(M, 1.4, 3.1);
      bAO.position.set(ax, 0.05, 10.8);
      bridgeGroup.add(bAO);
    });
    world.add(bridgeGroup);

    // 親子アヒル6羽（親アヒル1羽 スケール1.32＋水兵帽 ／ 子アヒル5羽 スケール0.78〜0.96＋首傾き個性）
    const duckSpecs = [
      { scale: 1.32, isParent: true, tiltZ: 0.05, yawHead: 0.0 },
      { scale: 0.96, isParent: false, tiltZ: -0.10, yawHead: 0.18 },
      { scale: 0.88, isParent: false, tiltZ: 0.12, yawHead: -0.22 },
      { scale: 0.82, isParent: false, tiltZ: -0.06, yawHead: 0.14 },
      { scale: 0.91, isParent: false, tiltZ: 0.09, yawHead: -0.15 },
      { scale: 0.78, isParent: false, tiltZ: 0.15, yawHead: 0.25 }
    ];
    const duckMeshes = [];
    duckSpecs.forEach((ds) => {
      const dg = buildSculptedDuckAssembly(M, ds.isParent);
      dg.scale.setScalar(ds.scale);
      if (dg.userData.headPivot) {
        dg.userData.headPivot.rotation.x = ds.tiltZ;
        dg.userData.headPivot.rotation.y = ds.yawHead;
      }
      world.add(dg);
      duckMeshes.push(dg);
    });

    // =========================================================================
    // ゾーン3（75〜115m）：白漆喰×石積みの意匠別風車5基 ＆ くるみボタン付きキルトクッション丘6基
    // =========================================================================
    const windmills = [];
    const wmCoords = [
      { x: 80.5, z: -12.6, s: 0.98, hMul: 0.96, roofIdx: 0 },
      { x: 88.2, z: 13.0, s: 1.12, hMul: 1.06, roofIdx: 1 },
      { x: 96.4, z: -14.2, s: 1.18, hMul: 1.12, roofIdx: 2 },
      { x: 104.2, z: 13.6, s: 1.04, hMul: 1.00, roofIdx: 3 },
      { x: 110.8, z: -11.8, s: 1.22, hMul: 1.15, roofIdx: 4 }
    ];

    const baseStonePts = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(1.42, 0.05),
      new THREE.Vector2(1.26, 1.85),
      new THREE.Vector2(1.32, 1.95),
      new THREE.Vector2(0.001, 2.0)
    ];
    const baseStoneGeo = new THREE.LatheGeometry(baseStonePts, 20);

    const stuccoUpperPts = [
      new THREE.Vector2(1.22, 1.92),
      new THREE.Vector2(0.98, 4.1),
      new THREE.Vector2(0.82, 5.85),
      new THREE.Vector2(0.88, 6.0),
      new THREE.Vector2(0.001, 6.05)
    ];
    const stuccoUpperGeo = new THREE.LatheGeometry(stuccoUpperPts, 24);

    const roofCapPts = [
      new THREE.Vector2(0.001, 5.95),
      new THREE.Vector2(1.06, 5.95),
      new THREE.Vector2(0.76, 6.65),
      new THREE.Vector2(0.28, 7.28),
      new THREE.Vector2(0.001, 7.55)
    ];
    const roofCapGeo = new THREE.LatheGeometry(roofCapPts, 24);

    const sailFrameShape = new THREE.Shape();
    sailFrameShape.moveTo(0.22, -0.15);
    sailFrameShape.lineTo(2.65, -0.44);
    sailFrameShape.lineTo(2.65, 0.28);
    sailFrameShape.lineTo(0.22, 0.14);
    sailFrameShape.closePath();
    const sailClothGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(sailFrameShape, {
      depth: 0.04,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.014,
      bevelThickness: 0.014
    }), 1.2);
    const sailMats = [M.partSkyBlueEnamel, M.partPinkEnamel, M.duckYellowEnamel, M.partLimeEnamel];

    wmCoords.forEach((wc, idx) => {
      const wg = new THREE.Group();
      const surfY = Sim.getTerrainSurfaceHeight(wc.x, wc.z);
      wg.position.set(wc.x, surfY, wc.z);
      wg.scale.set(wc.s, wc.s * wc.hMul, wc.s);
      // コース側へ少し顔を向ける自然な回転
      wg.rotation.y = wc.z > 0 ? 0.24 : -0.24;

      const stoneBase = new THREE.Mesh(baseStoneGeo, M.stoneMasonry);
      stoneBase.castShadow = true;
      stoneBase.receiveShadow = true;
      wg.add(stoneBase);

      const stuccoBody = new THREE.Mesh(stuccoUpperGeo, M.whiteStucco);
      stuccoBody.castShadow = true;
      stuccoBody.receiveShadow = true;
      wg.add(stuccoBody);

      const roofMesh = new THREE.Mesh(roofCapGeo, M.windmillRoofPalette[wc.roofIdx]);
      roofMesh.castShadow = true;
      wg.add(roofMesh);

      // アーチ木製扉＋石階段
      const doorArch = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 14), M.woodDark);
      doorArch.rotation.z = Math.PI * 0.5;
      doorArch.position.set(-1.26, 0.95, 0);
      wg.add(doorArch);
      const doorRect = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.95, 4), M.woodDark);
      doorRect.rotation.y = Math.PI * 0.25;
      doorRect.position.set(-1.24, 0.48, 0);
      wg.add(doorRect);

      // 木枠の出窓2か所
      [3.1, 4.4].forEach((wy, wIdx) => {
        const wz = (wIdx === 0 ? 1 : -1) * 0.88;
        const frame = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.26, 12), M.woodDark);
        frame.rotation.x = Math.PI * 0.5;
        frame.position.set(-0.35, wy, wz);
        wg.add(frame);
        const pane = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8), M.gaugePlateLit);
        pane.position.set(-0.35, wy, wz + (wIdx === 0 ? 0.08 : -0.08));
        wg.add(pane);
      });

      // 屋根頂上の風見鶏（真鍮ポール＋矢羽根）
      const vanePole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.85, 8), M.goldMetal);
      vanePole.position.y = 7.85;
      wg.add(vanePole);
      const vaneTail = new THREE.Mesh(
        applyBoxProjectedUVs(new THREE.ExtrudeGeometry(createStarShape(0.24, 0.11, 4), { depth: 0.03, bevelEnabled: false }), 0.5),
        M.goldMetal
      );
      vaneTail.position.set(0, 8.22, 0);
      wg.add(vaneTail);

      // 木組み格子骨＋帆布パネル付きの4枚羽根ローター
      const rotor = new THREE.Group();
      rotor.position.set(-0.96, 5.25, 0);
      rotor.rotation.y = -Math.PI * 0.5;
      rotor.add(new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), M.woodDark));

      for (let b = 0; b < 4; b++) {
        const armGroup = new THREE.Group();
        armGroup.rotation.z = (b / 4) * Math.PI * 2;
        const spar = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(0, 0, 0.04), new THREE.Vector3(2.72, 0, 0.04)), 4, 0.06, 8, false),
          M.woodDark
        );
        armGroup.add(spar);
        for (let r = 1; r <= 4; r++) {
          const rx = 0.55 * r;
          const rung = new THREE.Mesh(
            new THREE.CylinderGeometry(0.025, 0.025, 0.62, 6),
            M.woodDark
          );
          rung.position.set(rx, -0.06, 0.05);
          armGroup.add(rung);
        }
        const sail = new THREE.Mesh(sailClothGeo, sailMats[(b + idx) % 4]);
        sail.castShadow = true;
        armGroup.add(sail);
        rotor.add(armGroup);
      }
      wg.add(rotor);

      const ao = makeContactAODisc(M, 2.0, 2.0);
      ao.position.y = 0.03;
      wg.add(ao);

      world.add(wg);
      windmills.push(rotor);
    });

    // くるみボタン＆パイピング縁付きの4辺ぷっくりキルトクッション丘6基
    const cushionMats = [M.cushionMintFabric, M.cushionPeachFabric, M.cushionLavenderFabric];
    const cushionCoords = [
      { x: 79.2, z: 6.4, r: 2.35, h: 1.48, rot: 0.25 },
      { x: 86.2, z: -7.8, r: 2.65, h: 1.66, rot: 0.62 },
      { x: 93.4, z: 8.2, r: 2.82, h: 1.75, rot: 0.12 },
      { x: 99.2, z: -6.5, r: 2.42, h: 1.54, rot: 0.48 },
      { x: 106.0, z: 7.4, r: 2.52, h: 1.60, rot: 0.82 },
      { x: 110.2, z: -5.8, r: 2.25, h: 1.42, rot: 0.34 }
    ];
    const buttonPts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(0.42, 0.02),
      new THREE.Vector2(0.46, 0.14),
      new THREE.Vector2(0.28, 0.24),
      new THREE.Vector2(0.001, 0.27)
    ];
    const tuftButtonGeo = new THREE.LatheGeometry(buttonPts, 20);

    cushionCoords.forEach((cc, i) => {
      const cg = new THREE.Group();
      const surfY = Sim.getTerrainSurfaceHeight(cc.x, cc.z);
      cg.position.set(cc.x, surfY, cc.z);
      cg.rotation.y = cc.rot;

      const pillowMesh = new THREE.Mesh(
        buildPuffyQuiltCushionGeometry(cc.r, cc.h),
        cushionMats[i % cushionMats.length]
      );
      pillowMesh.castShadow = true;
      pillowMesh.receiveShadow = true;
      cg.add(pillowMesh);

      // 中央の大きなくるみボタン
      const btn = new THREE.Mesh(tuftButtonGeo, i % 2 === 0 ? M.carCreamTrim : M.goldMetal);
      btn.position.y = cc.h * 0.72;
      btn.castShadow = true;
      cg.add(btn);

      world.add(cg);

      const ao = makeContactAODisc(M, cc.r * 1.32, cc.r * 1.32);
      ao.position.set(cc.x, surfY + 0.03, cc.z);
      world.add(ao);
    });

    // =========================================================================
    // ゾーン4（115〜170m）：クリーム＆ローズのダイヤ石畳プラザ床（幅34m×長さ56m）
    //                     ＋ 外周金白ボラード柱＆祝祭ガーランド旗
    //                     ＋ X=115.5m 7色レインボーアーチ ＋ X=169.5m 巨大3段ショートケーキ
    // =========================================================================
    const plazaGroup = new THREE.Group();
    // PlaneGeometry ベースの正確なタイルUVでダイヤ石畳を美しく敷く
    const plazaFloorGeo = new THREE.PlaneGeometry(56.0, 34.0, 24, 16);
    plazaFloorGeo.rotateX(-Math.PI * 0.5);
    const plazaFloor = new THREE.Mesh(plazaFloorGeo, M.plazaTile);
    plazaFloor.position.set(143.0, 0.025, 0);
    plazaFloor.receiveShadow = true;
    plazaGroup.add(plazaFloor);

    // プラザ外周の白い石縁石・金白ボラード柱22基・カラフルな祝祭ガーランド旗
    const bollardPts = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(0.32, 0.02),
      new THREE.Vector2(0.24, 0.25),
      new THREE.Vector2(0.20, 1.05),
      new THREE.Vector2(0.28, 1.18),
      new THREE.Vector2(0.18, 1.34),
      new THREE.Vector2(0.001, 1.42)
    ];
    const bollardGeo = new THREE.LatheGeometry(bollardPts, 18);
    const buntingTriShape = new THREE.Shape();
    buntingTriShape.moveTo(-0.26, 0);
    buntingTriShape.lineTo(0.26, 0);
    buntingTriShape.lineTo(0, -0.48);
    buntingTriShape.closePath();
    const buntingGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(buntingTriShape, {
      depth: 0.025,
      bevelEnabled: false
    }), 0.6);

    [-16.6, 16.6].forEach((bzSide) => {
      const curbBeam = new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.LineCurve3(new THREE.Vector3(115.2, 0.12, bzSide), new THREE.Vector3(171.0, 0.12, bzSide)),
          12, 0.22, 8, false
        ),
        M.stoneMasonry
      );
      curbBeam.receiveShadow = true;
      plazaGroup.add(curbBeam);

      const postXs = [];
      for (let bx = 117.0; bx <= 167.0; bx += 5.5) {
        postXs.push(bx);
        const bol = new THREE.Mesh(bollardGeo, M.porcelainPlatter);
        bol.position.set(bx, 0, bzSide);
        bol.castShadow = true;
        plazaGroup.add(bol);

        const goldCap = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 10), M.goldMetal);
        goldCap.position.set(bx, 1.44, bzSide);
        plazaGroup.add(goldCap);

        const bAO = makeContactAODisc(M, 0.58, 0.58);
        bAO.position.set(bx, 0.032, bzSide);
        plazaGroup.add(bAO);
      }

      // ボラード間のカテナリー祝祭ガーランドロープ＆三角旗
      for (let k = 0; k < postXs.length - 1; k++) {
        const x0 = postXs[k];
        const x1 = postXs[k + 1];
        const midX = (x0 + x1) * 0.5;
        const cordCurve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(x0, 1.24, bzSide),
          new THREE.Vector3(midX, 0.72, bzSide),
          new THREE.Vector3(x1, 1.24, bzSide)
        );
        plazaGroup.add(new THREE.Mesh(new THREE.TubeGeometry(cordCurve, 14, 0.026, 6, false), M.goldMetal));

        for (let f = 1; f <= 4; f++) {
          const ft = f / 5;
          const pt = cordCurve.getPoint(ft);
          const flagTri = new THREE.Mesh(buntingGeo, M.flagClothPalette[(k + f) % M.flagClothPalette.length]);
          flagTri.position.copy(pt);
          plazaGroup.add(flagTri);
        }
      }
    });
    world.add(plazaGroup);

    // ゾーン4入口（X = 115.5m）の7色レインボーアーチ＋立体雲台座
    const rainbowGroup = new THREE.Group();
    rainbowGroup.position.set(115.5, 0, 0);
    M.rainbowBands.forEach((bMat, bIdx) => {
      const rad = 16.8 - bIdx * 0.58;
      const arcPts = [];
      for (let s = 0; s <= 36; s++) {
        const ang = (s / 36) * Math.PI;
        arcPts.push(new THREE.Vector3(0, Math.sin(ang) * rad, Math.cos(ang) * rad));
      }
      const arcTube = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arcPts), 48, 0.31, 14, false),
        bMat
      );
      arcTube.castShadow = true;
      rainbowGroup.add(arcTube);
    });

    [-15.4, 15.4].forEach((cz, cIdx) => {
      const cloudBase = new THREE.Mesh(
        buildVolumetricCumulusCluster(700 + cIdx * 17, 0.34),
        M.cumulusCloud
      );
      cloudBase.position.set(0, 0.25, cz);
      cloudBase.rotation.y = Math.PI * 0.5;
      cloudBase.castShadow = true;
      rainbowGroup.add(cloudBase);

      const ao = makeContactAODisc(M, 3.8, 3.2);
      ao.position.set(0, 0.035, cz);
      rainbowGroup.add(ao);
    });
    world.add(rainbowGroup);

    // 巨大3段ショートケーキ（X = 169.5m：陶器コンポート大皿 直径22.5m・生クリームドリップ・ロゼット・5枚ヘタ苺・縞ろうそく二重炎）
    const cakeGroup = new THREE.Group();
    cakeGroup.position.set(169.5, 0, 0);

    // ① 脚とリム浮き彫りのある陶器コンポート大皿（直径 22.5m → 半径 11.25m）
    const compotePts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(6.8, 0.02),
      new THREE.Vector2(6.4, 0.22),
      new THREE.Vector2(4.6, 0.44),
      new THREE.Vector2(5.2, 0.66),
      new THREE.Vector2(10.4, 0.82),
      new THREE.Vector2(11.25, 1.04),
      new THREE.Vector2(11.15, 1.18),
      new THREE.Vector2(9.8, 0.98),
      new THREE.Vector2(0.001, 0.96)
    ];
    const platter = new THREE.Mesh(new THREE.LatheGeometry(compotePts, 56), M.porcelainPlatter);
    platter.castShadow = true;
    platter.receiveShadow = true;
    cakeGroup.add(platter);

    // コンポート皿リムのゴールド浮き彫りリング＆パール粒飾り
    const goldRim = new THREE.Mesh(new THREE.TorusGeometry(11.05, 0.11, 12, 56), M.goldMetal);
    goldRim.rotation.x = Math.PI * 0.5;
    goldRim.position.y = 1.12;
    cakeGroup.add(goldRim);

    const cakeAO = makeContactAODisc(M, 12.4, 12.4);
    cakeAO.position.y = 0.032;
    cakeGroup.add(cakeAO);

    // ②③④ 3段スポンジ＋サンド生クリーム層＋不規則とろりドリップスカート（72分割）＋絞りホイップロゼット＋5枚ヘタ葉付き大粒苺
    const tiers = [
      { r: 8.3, h: 3.1, y0: 0.96, rosettes: 34, berries: 16, seed: 1.1 },
      { r: 5.85, h: 2.75, y0: 4.06, rosettes: 26, berries: 12, seed: 2.7 },
      { r: 3.65, h: 2.35, y0: 6.81, rosettes: 20, berries: 8, seed: 4.3 }
    ];

    const rosetteGeo = buildPipedRosetteGeometry(0.46, 0.52);
    const basePipingGeo = buildPipedRosetteGeometry(0.32, 0.34);

    // 苺本体（回転体＋わずかな果実凹凸）＋5枚の反り返った緑のヘタ葉
    const berryPts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(0.56, 0.14),
      new THREE.Vector2(0.66, 0.48),
      new THREE.Vector2(0.42, 0.90),
      new THREE.Vector2(0.16, 1.10),
      new THREE.Vector2(0.001, 1.16)
    ];
    const berryBodyGeo = new THREE.LatheGeometry(berryPts, 24);
    const sepalShape = new THREE.Shape();
    sepalShape.moveTo(0, 0);
    sepalShape.quadraticCurveTo(0.16, 0.18, 0.06, 0.44);
    sepalShape.quadraticCurveTo(0, 0.50, -0.06, 0.44);
    sepalShape.quadraticCurveTo(-0.16, 0.18, 0, 0);
    const sepalGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(sepalShape, {
      depth: 0.025,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.01,
      bevelThickness: 0.01
    }), 0.5);
    sepalGeo.rotateX(-Math.PI * 0.36); // 反り返ったヘタ葉角度

    function createStrawberryUnit(scale) {
      const bg = new THREE.Group();
      const bMesh = new THREE.Mesh(berryBodyGeo, M.strawberryRed);
      bMesh.castShadow = true;
      bg.add(bMesh);

      const calyx = new THREE.Group();
      calyx.position.y = 0.08;
      // 苺の肩（上部または底部？ショートケーキの苺は先端が上でヘタが下、またはヘタが上！上部外周に反り返った緑の5枚ヘタ葉をつけると一目で苺と分かる！）
      // 先端を少し細め、ヘタを上にするか？実物の苺は丸い肩側にヘタがあり尖った先が上向きに乗ることも、ヘタ付き丸苺が乗ることもある。
      // 上向きにヘタ5枚がぱっと開いていると遠景カメラから緑×赤のコントラストで即座に「苺！」と認識できる！
      // 果実の丸い肩を上（逆さ円錐ではなく上がふっくら・または肩に5枚ヘタ）に配置しよう！
      calyx.position.y = 1.04;
      for (let s = 0; s < 5; s++) {
        const leaf = new THREE.Mesh(sepalGeo, M.calyxGreen);
        leaf.rotation.y = (s / 5) * Math.PI * 2;
        calyx.add(leaf);
      }
      const stemNub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.16, 8), M.calyxGreen);
      stemNub.position.y = 0.10;
      calyx.add(stemNub);
      bg.add(calyx);
      bg.scale.setScalar(scale || 1.0);
      return bg;
    }

    tiers.forEach((tr) => {
      // 気泡焼きスポンジ層
      const sponge = new THREE.Mesh(
        new THREE.CylinderGeometry(tr.r, tr.r * 1.01, tr.h * 0.88, 56),
        M.cakeSponge
      );
      sponge.position.y = tr.y0 + tr.h * 0.44;
      sponge.castShadow = true;
      sponge.receiveShadow = true;
      cakeGroup.add(sponge);

      // 中段に挟まった生クリーム＆苺サンド層リボン（側面のケーキらしさ倍増！）
      const fillingBand = new THREE.Mesh(
        new THREE.CylinderGeometry(tr.r * 1.018, tr.r * 1.018, tr.h * 0.16, 56),
        M.cakeCream
      );
      fillingBand.position.y = tr.y0 + tr.h * 0.46;
      cakeGroup.add(fillingBand);

      // 上面の厚みのある生クリーム天板キャップ
      const creamCapPts = [
        new THREE.Vector2(0.001, tr.h * 0.82),
        new THREE.Vector2(tr.r + 0.06, tr.h * 0.82),
        new THREE.Vector2(tr.r + 0.08, tr.h * 0.96),
        new THREE.Vector2(tr.r - 0.12, tr.h * 1.02),
        new THREE.Vector2(0.001, tr.h * 1.02)
      ];
      const creamTop = new THREE.Mesh(new THREE.LatheGeometry(creamCapPts, 64), M.cakeCream);
      creamTop.position.y = tr.y0;
      creamTop.castShadow = true;
      creamTop.receiveShadow = true;
      cakeGroup.add(creamTop);

      // とろりと不規則に垂れ下がる生クリームドリップスカート（周方向72分割）
      const dripSkirt = new THREE.Mesh(
        buildCreamDripSkirtGeometry(tr.r, tr.y0 + tr.h * 0.94, tr.h * 0.56, tr.seed),
        M.cakeCream
      );
      dripSkirt.castShadow = true;
      dripSkirt.receiveShadow = true;
      cakeGroup.add(dripSkirt);

      // 段の根元を一周する小さなクリーム絞り飾り
      const baseBeads = tr.rosettes + 6;
      for (let b = 0; b < baseBeads; b++) {
        const ang = (b / baseBeads) * Math.PI * 2;
        const bead = new THREE.Mesh(basePipingGeo, M.cakeCream);
        bead.position.set(Math.cos(ang) * (tr.r + 0.18), tr.y0, Math.sin(ang) * (tr.r + 0.18));
        cakeGroup.add(bead);
      }

      // 各段上端エッジを一周する螺旋ホイップロゼット粒（20〜34個）
      for (let rIdx = 0; rIdx < tr.rosettes; rIdx++) {
        const ang = (rIdx / tr.rosettes) * Math.PI * 2;
        const ros = new THREE.Mesh(rosetteGeo, M.cakeCream);
        ros.position.set(
          Math.cos(ang) * (tr.r - 0.34),
          tr.y0 + tr.h * 1.0,
          Math.sin(ang) * (tr.r - 0.34)
        );
        ros.rotation.y = ang;
        ros.castShadow = true;
        cakeGroup.add(ros);
      }

      // 5枚緑ヘタ付きの大粒苺
      for (let b = 0; b < tr.berries; b++) {
        const ang = ((b + 0.5) / tr.berries) * Math.PI * 2;
        const berry = createStrawberryUnit(0.95);
        berry.position.set(
          Math.cos(ang) * (tr.r - 1.02),
          tr.y0 + tr.h * 1.0,
          Math.sin(ang) * (tr.r - 1.02)
        );
        berry.rotation.y = ang + 0.5;
        berry.rotation.z = -0.08 * Math.cos(ang);
        cakeGroup.add(berry);
      }
    });

    // 頂上中央の特大クラウン苺
    const kingBerry = createStrawberryUnit(1.38);
    kingBerry.position.set(0, 9.18, 0);
    cakeGroup.add(kingBerry);

    // ⑤ らせん縞模様入りろうそく5本 ＋ 芯 ＋ 二重炎（白黄内芯＋オレンジ外炎）
    const candleFlames = [];
    const outerFlamePts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(0.24, 0.14),
      new THREE.Vector2(0.27, 0.36),
      new THREE.Vector2(0.14, 0.68),
      new THREE.Vector2(0.001, 0.92)
    ];
    const outerFlameGeo = new THREE.LatheGeometry(outerFlamePts, 18);
    const coreFlameGeo = new THREE.LatheGeometry(outerFlamePts.map((v) => new THREE.Vector2(v.x * 0.52, v.y * 0.64 + 0.05)), 14);

    for (let c = 0; c < 5; c++) {
      const ang = (c / 5) * Math.PI * 2 + 0.3;
      const rad = 1.95;
      const cx = Math.cos(ang) * rad;
      const cz = Math.sin(ang) * rad;

      const holder = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.08, 10, 18), M.goldMetal);
      holder.rotation.x = Math.PI * 0.5;
      holder.position.set(cx, 9.20, cz);
      cakeGroup.add(holder);

      const candle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.21, 0.23, 2.05, 22),
        M.spiralPostPaint
      );
      candle.position.set(cx, 10.22, cz);
      candle.castShadow = true;
      cakeGroup.add(candle);

      const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.28, 8), M.darkCavity);
      wick.position.set(cx, 11.34, cz);
      cakeGroup.add(wick);

      const flameGroup = new THREE.Group();
      flameGroup.position.set(cx, 11.42, cz);
      flameGroup.add(new THREE.Mesh(outerFlameGeo, M.candleFlame));
      flameGroup.add(new THREE.Mesh(coreFlameGeo, M.candleFlameCore));
      flameGroup.visible = false;
      cakeGroup.add(flameGroup);
      candleFlames.push(flameGroup);
    }
    world.add(cakeGroup);

    // =========================================================================
    // 7. コース脇の10m刻み立体距離ランドマークポスト（X = 10〜160m × 左右対 = 計32基・文字数字ゼロ）
    //    50m / 100m / 150m 地点は一回り高いツインフラッグゲート柱（3.4m）
    // =========================================================================
    const miniPinwheels = [];
    const postPlinthPts = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(0.42, 0.02),
      new THREE.Vector2(0.36, 0.34),
      new THREE.Vector2(0.28, 0.42),
      new THREE.Vector2(0.001, 0.44)
    ];
    const postPlinthGeo = new THREE.LatheGeometry(postPlinthPts, 14);
    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.quadraticCurveTo(0.28, 0.20, 0.12, 0.56);
    leafShape.quadraticCurveTo(0, 0.66, -0.12, 0.56);
    leafShape.quadraticCurveTo(-0.28, 0.20, 0, 0);
    const leafTopGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(leafShape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.02,
      bevelThickness: 0.02
    }), 0.6);

    const miniBladeShape = new THREE.Shape();
    miniBladeShape.moveTo(0, 0);
    miniBladeShape.quadraticCurveTo(0.22, -0.14, 0.46, -0.04);
    miniBladeShape.quadraticCurveTo(0.42, 0.16, 0, 0.06);
    miniBladeShape.closePath();
    const miniBladeGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(miniBladeShape, {
      depth: 0.03,
      bevelEnabled: false
    }), 0.5);

    const starTopGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(createStarShape(0.36, 0.16, 5), {
      depth: 0.07,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.02,
      bevelThickness: 0.02
    }), 0.6);

    const gateFlagShape = new THREE.Shape();
    gateFlagShape.moveTo(0, 0);
    gateFlagShape.lineTo(0.95, -0.24);
    gateFlagShape.lineTo(0, -0.52);
    gateFlagShape.closePath();
    const gateFlagGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(gateFlagShape, {
      depth: 0.025,
      bevelEnabled: false
    }), 0.6);

    const instAOEntries = [];

    for (let distX = 10; distX <= 160; distX += 10) {
      const isMajorGate = (distX === 50 || distX === 100 || distX === 150);
      const postH = isMajorGate ? 3.35 : 2.28;

      [-17.8, 17.8].forEach((pz, sIdx) => {
        const py = evalFullGroundHeight(distX, pz);
        const pg = new THREE.Group();
        pg.position.set(distX, py, pz);

        const plinth = new THREE.Mesh(postPlinthGeo, M.stoneMasonry);
        plinth.castShadow = true;
        pg.add(plinth);

        const shaft = new THREE.Mesh(
          new THREE.CylinderGeometry(isMajorGate ? 0.13 : 0.095, isMajorGate ? 0.16 : 0.12, postH, 14),
          isMajorGate ? M.spiralPostPaint : M.woodDark
        );
        shaft.position.y = postH * 0.5 + 0.22;
        shaft.castShadow = true;
        pg.add(shaft);

        const collar = new THREE.Mesh(new THREE.TorusGeometry(isMajorGate ? 0.18 : 0.13, 0.032, 10, 18), M.goldMetal);
        collar.rotation.x = Math.PI * 0.5;
        collar.position.y = postH + 0.20;
        pg.add(collar);

        // ゾーン別の立体頭頂モニュメント（文字・数字ゼロ）
        const topY = postH + 0.28;
        if (distX < 38) {
          // ゾーン1：若葉トピアリー頭頂
          [-1, 1].forEach((lf) => {
            const leaf = new THREE.Mesh(leafTopGeo, M.topiaryGreen);
            leaf.position.set(0, topY, lf * 0.05);
            leaf.rotation.x = lf * 0.42;
            leaf.castShadow = true;
            pg.add(leaf);
          });
        } else if (distX <= 75) {
          // ゾーン2：アヒル風見頭頂
          const miniDuck = buildSculptedDuckAssembly(M, false);
          miniDuck.scale.setScalar(0.46);
          miniDuck.position.set(0, topY + 0.04, 0);
          pg.add(miniDuck);
        } else if (distX < 115) {
          // ゾーン3：回転ミニ風車頭頂
          const pw = new THREE.Group();
          pw.position.set(0, topY + 0.22, sIdx === 0 ? 0.14 : -0.14);
          const bMats = [M.partSkyBlueEnamel, M.partPinkEnamel, M.duckYellowEnamel, M.partLimeEnamel];
          for (let b = 0; b < 4; b++) {
            const bl = new THREE.Mesh(miniBladeGeo, bMats[b]);
            bl.rotation.z = (b / 4) * Math.PI * 2;
            pw.add(bl);
          }
          pw.add(new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), M.goldMetal));
          pg.add(pw);
          miniPinwheels.push(pw);
        } else {
          // ゾーン4：金星＆ペナント頭頂
          const st = new THREE.Mesh(starTopGeo, M.goldMetal);
          st.position.set(0, topY + 0.28, 0);
          st.rotation.y = Math.PI * 0.5;
          st.castShadow = true;
          pg.add(st);
        }

        // 50m / 100m / 150m のツインフラッグゲート柱飾り
        if (isMajorGate) {
          [-1, 1].forEach((dirSign, fIdx) => {
            const fl = new THREE.Mesh(gateFlagGeo, M.flagClothPalette[(distX / 50 + fIdx) % M.flagClothPalette.length]);
            fl.position.set(0, postH - 0.08, 0);
            fl.rotation.y = dirSign > 0 ? 0 : Math.PI;
            fl.castShadow = true;
            pg.add(fl);
          });
        }

        world.add(pg);
        instAOEntries.push({ x: distX, y: py + 0.025, z: pz, rx: isMajorGate ? 0.85 : 0.65, rz: isMajorGate ? 0.85 : 0.65 });
      });
    }

    // =========================================================================
    // 8. 左右の安全コース柵（計88スパン・丸太支柱90本＋石座＋2段カテナリー麻ロープ＋傾きキルトバンパー＋ミニペナント）
    // =========================================================================
    const postsPerSide = 45; // 左右各45本 = 計90本（間88スパン）
    const totalFencePosts = postsPerSide * 2;
    const fenceLogGeo = new THREE.CylinderGeometry(0.16, 0.19, 1.38, 12);
    const fenceStoneGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(0.34, 0.02),
      new THREE.Vector2(0.28, 0.26),
      new THREE.Vector2(0.001, 0.28)
    ], 10);
    // 支柱に巻かれたぷっくりキルトクッションバンパー
    const bumperPts = [
      new THREE.Vector2(0.16, -0.32),
      new THREE.Vector2(0.36, -0.24),
      new THREE.Vector2(0.41, 0.0),
      new THREE.Vector2(0.36, 0.24),
      new THREE.Vector2(0.16, 0.32)
    ];
    const bumperGeo = new THREE.LatheGeometry(bumperPts, 18);

    const instFencePosts = new THREE.InstancedMesh(fenceLogGeo, M.instFencePostWood, totalFencePosts);
    const instFenceBases = new THREE.InstancedMesh(fenceStoneGeo, M.instFenceStoneBase, totalFencePosts);
    const instFenceCushions = new THREE.InstancedMesh(bumperGeo, M.instFenceCushion, totalFencePosts);
    instFencePosts.castShadow = true;
    instFenceCushions.castShadow = true;

    const dummy = new THREE.Object3D();
    const colorTmp = new THREE.Color();
    const fenceCols = [0xFF6B8B, 0xFFD166, 0x52D1B8, 0x54A0FF, 0xA892FE, 0xFF9668];
    const postPositionsBySide = [[], []];

    let fCursor = 0;
    [-19.4, 19.4].forEach((fz, sideIdx) => {
      for (let k = 0; k < postsPerSide; k++) {
        const fx = 2.0 + k * 3.85;
        const fy = evalFullGroundHeight(fx, fz);
        const tiltX = (rng() - 0.5) * 0.07;
        const tiltZ = (rng() - 0.5) * 0.07;
        const rotY = rng() * Math.PI * 2;

        postPositionsBySide[sideIdx].push(new THREE.Vector3(fx, fy, fz));

        dummy.position.set(fx, fy, fz);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        instFenceBases.setMatrixAt(fCursor, dummy.matrix);

        dummy.position.set(fx, fy + 0.72, fz);
        dummy.rotation.set(tiltX, rotY, tiltZ);
        dummy.updateMatrix();
        instFencePosts.setMatrixAt(fCursor, dummy.matrix);

        dummy.position.set(fx, fy + 0.78 + (rng() - 0.5) * 0.06, fz);
        dummy.rotation.set(tiltX * 1.3, rotY, tiltZ * 1.3);
        dummy.scale.set(0.95 + rng() * 0.14, 0.92 + rng() * 0.16, 0.95 + rng() * 0.14);
        dummy.updateMatrix();
        instFenceCushions.setMatrixAt(fCursor, dummy.matrix);

        colorTmp.setHex(fenceCols[(k + sideIdx * 2) % fenceCols.length]);
        instFenceCushions.setColorAt(fCursor, colorTmp);

        instAOEntries.push({ x: fx, y: fy + 0.022, z: fz, rx: 0.55, rz: 0.55 });
        fCursor += 1;
      }
    });
    instFencePosts.instanceMatrix.needsUpdate = true;
    instFenceBases.instanceMatrix.needsUpdate = true;
    instFenceCushions.instanceMatrix.needsUpdate = true;
    if (instFenceCushions.instanceColor) instFenceCushions.instanceColor.needsUpdate = true;
    world.add(instFenceBases, instFencePosts, instFenceCushions);

    // 88スパン×上下2段のカテナリー（自然なたるみ）麻ロープ ＋ ミニ三角ペナント
    const ropePos = [];
    const ropeNorm = [];
    const ropeUv = [];
    const ropeIdx = [];
    let ropeVertOffset = 0;

    function appendTubeToMergedBuffer(tubeGeo) {
      const p = tubeGeo.attributes.position;
      const n = tubeGeo.attributes.normal;
      const u = tubeGeo.attributes.uv;
      const ix = tubeGeo.index;
      for (let i = 0; i < p.count; i++) {
        ropePos.push(p.getX(i), p.getY(i), p.getZ(i));
        ropeNorm.push(n.getX(i), n.getY(i), n.getZ(i));
        ropeUv.push(u.getX(i) * 4, u.getY(i));
      }
      if (ix) {
        for (let i = 0; i < ix.count; i++) {
          ropeIdx.push(ropeVertOffset + ix.getX(i));
        }
      }
      ropeVertOffset += p.count;
    }

    const miniPenGroup = new THREE.Group();
    const miniPenGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry((() => {
      const s = new THREE.Shape();
      s.moveTo(-0.18, 0);
      s.lineTo(0.18, 0);
      s.lineTo(0, -0.34);
      s.closePath();
      return s;
    })(), { depth: 0.02, bevelEnabled: false }), 0.4);

    postPositionsBySide.forEach((pList, sIdx) => {
      for (let k = 0; k < pList.length - 1; k++) {
        const p0 = pList[k];
        const p1 = pList[k + 1];
        const sag = 0.20 + (k % 3) * 0.03;

        [1.18, 0.56].forEach((hOff, tierIdx) => {
          const mid = new THREE.Vector3(
            (p0.x + p1.x) * 0.5,
            (p0.y + p1.y) * 0.5 + hOff - sag,
            (p0.z + p1.z) * 0.5
          );
          const curve = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(p0.x, p0.y + hOff, p0.z),
            mid,
            new THREE.Vector3(p1.x, p1.y + hOff, p1.z)
          );
          const tGeo = new THREE.TubeGeometry(curve, 16, 0.034, 7, false);
          appendTubeToMergedBuffer(tGeo);

          // 上段ロープの中央にカラフルな三角ミニペナントを装着
          if (tierIdx === 0 && k % 2 === 0) {
            const pen = new THREE.Mesh(miniPenGeo, M.flagClothPalette[(k + sIdx) % M.flagClothPalette.length]);
            pen.position.copy(mid);
            pen.rotation.y = Math.PI * 0.5;
            miniPenGroup.add(pen);
          }
        });
      }
    });

    const mergedRopesGeo = new THREE.BufferGeometry();
    mergedRopesGeo.setAttribute('position', new THREE.Float32BufferAttribute(ropePos, 3));
    mergedRopesGeo.setAttribute('normal', new THREE.Float32BufferAttribute(ropeNorm, 3));
    mergedRopesGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ropeUv, 2));
    mergedRopesGeo.setIndex(ropeIdx);
    const mergedRopesMesh = new THREE.Mesh(mergedRopesGeo, M.hempRope);
    mergedRopesMesh.castShadow = true;
    world.add(mergedRopesMesh, miniPenGroup);

    // =========================================================================
    // 9. 外周樹木（計260本・3樹種別 InstancedMesh：林クラスター配置・非等方スケール・色相シフト）
    //    - 樹種A 複層モコモコ広葉樹 110本
    //    - 樹種B 4段シルエット針葉樹 85本
    //    - 樹種C 花と実の丸低木ブッシュ 65株
    // =========================================================================
    const countA = 110;
    const countB = 85;
    const countC = 65;

    const instTrunkA = new THREE.InstancedMesh(buildBroadleafTrunkGeometry(), M.instTreeTrunkWood, countA);
    const instCrownA = new THREE.InstancedMesh(buildBroadleafCrownGeometry(), M.instTreeFoliageBroadleaf, countA);
    const instTrunkB = new THREE.InstancedMesh(buildConiferTrunkGeometry(), M.instTreeTrunkWood, countB);
    const instCrownB = new THREE.InstancedMesh(buildConiferCrownGeometry(), M.instTreeFoliageConifer, countB);
    const instShrubC = new THREE.InstancedMesh(buildFloweringShrubGeometry(), M.instShrubFoliage, countC);

    [instTrunkA, instCrownA, instTrunkB, instCrownB, instShrubC].forEach((im) => {
      im.castShadow = true;
      im.receiveShadow = true;
    });

    // 等間隔モジュロ格子を廃止し、3〜7本の自然な林クラスター中心点を生成して疎密と抜けを作る
    const groveCenters = [];
    for (let g = 0; g < 46; g++) {
      const side = g % 2 === 0 ? -1 : 1;
      const gx = -48 + (g / 46) * 242 + (rng() - 0.5) * 9.0;
      const gz = side * (23.5 + rng() * 24.0);
      groveCenters.push({ x: gx, z: gz, side });
    }
    // ケーキ広場のさらに奥側の背景林クラスターも追加
    for (let g = 0; g < 10; g++) {
      const ang = -0.65 + (g / 9) * 1.30;
      groveCenters.push({
        x: 184 + Math.cos(ang) * (16 + rng() * 14),
        z: Math.sin(ang) * 44,
        side: ang >= 0 ? 1 : -1
      });
    }

    function sampleClusteredTreeSpot(idx, minZAbs) {
      const gc = groveCenters[idx % groveCenters.length];
      const rad = 1.6 + rng() * 6.8;
      const ang = rng() * Math.PI * 2;
      const tx = gc.x + Math.cos(ang) * rad;
      let tz = gc.z + Math.sin(ang) * rad;
      if (tx < 182 && Math.abs(tz) < minZAbs) {
        tz = Math.sign(tz || gc.side) * (minZAbs + rng() * 4.5);
      }
      let ty;
      if (tx > minGroundX + 2 && tx < minGroundX + widthX - 2 && Math.abs(tz) < depthZ * 0.5 - 2) {
        ty = evalFullGroundHeight(tx, tz);
      } else {
        const distSk = Math.hypot(tx - skCenterX, tz);
        ty = -0.35 + smoothstep01((distSk - 95) / 220) * 4.5;
      }
      return { x: tx, y: ty, z: tz };
    }

    for (let i = 0; i < countA; i++) {
      const sp = sampleClusteredTreeSpot(i * 3, 22.8);
      const sx = 0.76 + rng() * 0.68;
      const sy = 0.78 + rng() * 0.70;
      const sz = sx * (0.90 + rng() * 0.20);
      const ry = rng() * Math.PI * 2;

      dummy.position.set(sp.x, sp.y - 0.05, sp.z);
      dummy.rotation.set((rng() - 0.5) * 0.06, ry, (rng() - 0.5) * 0.06);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      instTrunkA.setMatrixAt(i, dummy.matrix);
      instCrownA.setMatrixAt(i, dummy.matrix);

      colorTmp.setHSL(0.28 + (rng() - 0.5) * 0.07, 0.62 + rng() * 0.16, 0.52 + (rng() - 0.5) * 0.12);
      instCrownA.setColorAt(i, colorTmp);

      if (Math.abs(sp.z) < 36 && sp.x > -42 && sp.x < 185) {
        instAOEntries.push({ x: sp.x, y: sp.y + 0.03, z: sp.z, rx: 1.75 * sx, rz: 1.75 * sz });
      }
    }

    for (let i = 0; i < countB; i++) {
      const sp = sampleClusteredTreeSpot(i * 5 + 1, 24.0);
      const sx = 0.74 + rng() * 0.66;
      const sy = 0.85 + rng() * 0.62;
      const ry = rng() * Math.PI * 2;

      dummy.position.set(sp.x, sp.y - 0.05, sp.z);
      dummy.rotation.set((rng() - 0.5) * 0.05, ry, (rng() - 0.5) * 0.05);
      dummy.scale.set(sx, sy, sx * (0.92 + rng() * 0.16));
      dummy.updateMatrix();
      instTrunkB.setMatrixAt(i, dummy.matrix);
      instCrownB.setMatrixAt(i, dummy.matrix);

      colorTmp.setHSL(0.34 + (rng() - 0.5) * 0.05, 0.55 + rng() * 0.16, 0.48 + (rng() - 0.5) * 0.10);
      instCrownB.setColorAt(i, colorTmp);

      if (Math.abs(sp.z) < 36 && sp.x > -42 && sp.x < 185) {
        instAOEntries.push({ x: sp.x, y: sp.y + 0.03, z: sp.z, rx: 1.55 * sx, rz: 1.55 * sx });
      }
    }

    for (let i = 0; i < countC; i++) {
      const sp = sampleClusteredTreeSpot(i * 2 + 2, 20.6);
      const sx = 0.72 + rng() * 0.62;
      const sy = 0.72 + rng() * 0.55;
      dummy.position.set(sp.x, sp.y - 0.04, sp.z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(sx, sy, sx * (0.88 + rng() * 0.24));
      dummy.updateMatrix();
      instShrubC.setMatrixAt(i, dummy.matrix);

      colorTmp.setHSL(0.29 + (rng() - 0.5) * 0.06, 0.60, 0.54 + (rng() - 0.5) * 0.10);
      instShrubC.setColorAt(i, colorTmp);
      instAOEntries.push({ x: sp.x, y: sp.y + 0.025, z: sp.z, rx: 1.15 * sx, rz: 1.15 * sx });
    }

    [instTrunkA, instCrownA, instTrunkB, instCrownB, instShrubC].forEach((im) => {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      world.add(im);
    });

    // =========================================================================
    // 10. 立体カーブ草ブレード束（720束）＋ 原っぱの花3種類（計420輪）＋ ガマの穂（48株）＋ 岸辺丸石（220個）
    // =========================================================================
    const tuftCount = 720;
    const instTufts = new THREE.InstancedMesh(buildCurvedGrassTuftGeometry(), M.instGrassTuft, tuftCount);
    for (let i = 0; i < tuftCount; i++) {
      // 自然なパッチクラスター配置（ゾーン4の石畳プラザ中央と池水面は避ける）
      let gx;
      let gz;
      const bucket = i % 10;
      if (bucket < 5) {
        // ゾーン1＆スタート周辺
        gx = -16.0 + rng() * 53.5;
        gz = (rng() - 0.5) * 37.5;
      } else if (bucket < 7) {
        // ゾーン2池の砂岸外縁
        gx = 35.0 + rng() * 43.0;
        gz = (rng() < 0.5 ? -1 : 1) * (16.6 + rng() * 5.0);
      } else {
        // ゾーン3高原丘＆ゾーン4外周芝
        gx = 75.2 + rng() * 94.0;
        gz = (rng() - 0.5) * 38.0;
        if (gx > 114.5 && Math.abs(gz) < 17.5) {
          gz = (gz >= 0 ? 1 : -1) * (17.6 + rng() * 4.5);
        }
      }
      const gy = evalFullGroundHeight(gx, gz);
      const sc = 0.72 + rng() * 0.76;
      dummy.position.set(gx, gy - 0.02, gz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc * (0.82 + rng() * 0.45), sc);
      dummy.updateMatrix();
      instTufts.setMatrixAt(i, dummy.matrix);

      colorTmp.setHSL(0.27 + (rng() - 0.5) * 0.05, 0.72, 0.52 + (rng() - 0.5) * 0.10);
      instTufts.setColorAt(i, colorTmp);
    }
    instTufts.instanceMatrix.needsUpdate = true;
    if (instTufts.instanceColor) instTufts.instanceColor.needsUpdate = true;
    world.add(instTufts);

    // 原っぱの花3形状別（①5弁デイジー 180輪、②たんぽぽ 150輪、③シロツメクサ丸花穂 90輪 ＝ 計420輪）
    function populateFlowerSpecies(geo, mat, count, paletteHex, zone1Ratio) {
      const im = new THREE.InstancedMesh(geo, mat, count);
      for (let i = 0; i < count; i++) {
        const inZ1 = (i / count) < zone1Ratio;
        let fx = inZ1 ? (3.5 + rng() * 33.8) : (76.0 + rng() * 38.5);
        let fz = (rng() - 0.5) * 34.5;
        // 群生パッチ感を作る微小クラスタオフセット
        if (i % 3 !== 0) {
          fx += (rng() - 0.5) * 2.2;
          fz += (rng() - 0.5) * 2.2;
        }
        const fy = evalFullGroundHeight(fx, fz);
        const sc = 0.78 + rng() * 0.56;
        dummy.position.set(fx, fy - 0.02, fz);
        dummy.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);

        colorTmp.setHex(paletteHex[i % paletteHex.length]);
        im.setColorAt(i, colorTmp);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      world.add(im);
    }

    populateFlowerSpecies(buildDaisyFlowerGeometry(), M.instFlowerDaisy, 180, [0xFFFFFF, 0xFFF7E4, 0xFFD6E5], 0.76);
    populateFlowerSpecies(buildDandelionFlowerGeometry(), M.instFlowerDandelion, 150, [0xFFE030, 0xFFC91E, 0xFFF6DC], 0.80);
    populateFlowerSpecies(buildCloverFlowerGeometry(), M.instFlowerClover, 90, [0xFF7CA3, 0xFF9EBB, 0xFFF5EC], 0.72);

    // ゾーン2池岸のガマの穂（48株）
    const cattailCount = 48;
    const instCattails = new THREE.InstancedMesh(buildCattailClumpGeometry(), M.instCattail, cattailCount);
    instCattails.castShadow = true;
    for (let i = 0; i < cattailCount; i++) {
      let cx;
      let cz;
      if (i < 18) {
        cx = 38.5 + rng() * 36.0;
        cz = -15.8 - rng() * 1.1;
      } else if (i < 32) {
        cx = 38.5 + rng() * 36.0;
        cz = 15.6 + rng() * 1.1;
      } else if (i < 40) {
        cx = 37.6 + (rng() - 0.5) * 0.9;
        cz = -14.8 + rng() * 21.5;
      } else {
        cx = 75.4 + (rng() - 0.5) * 0.9;
        cz = -14.8 + rng() * 21.5;
      }
      // 桟橋位置は空ける
      if (Math.abs(cx - 46.5) < 2.2 && cz < -13.0) cx += 3.2;

      const sc = 0.82 + rng() * 0.48;
      dummy.position.set(cx, -0.12, cz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      instCattails.setMatrixAt(i, dummy.matrix);
    }
    instCattails.instanceMatrix.needsUpdate = true;
    world.add(instCattails);

    // 岸辺の大小扁平丸石・苔岩（220個）
    const stoneCount = 220;
    const cobbleGeo = createDisplacedLobeGeometry(0.54, 0.28, 0.44, 0, 0.14, 0, 3.1);
    applyBoxProjectedUVs(cobbleGeo, 1.4);
    const instStones = new THREE.InstancedMesh(cobbleGeo, M.instCobbleStone, stoneCount);
    instStones.castShadow = true;
    instStones.receiveShadow = true;
    const rockTints = [0xEAE2D4, 0xD2CABB, 0xBEC6C4, 0xB8CEAD, 0xDFD0B8];

    for (let i = 0; i < stoneCount; i++) {
      const perim = i / stoneCount;
      let sx;
      let sz;
      if (perim < 0.34) {
        sx = 37.2 + (perim / 0.34) * 38.6 + (rng() - 0.5) * 0.8;
        sz = -16.2 + (rng() - 0.5) * 1.1;
      } else if (perim < 0.68) {
        sx = 37.2 + ((perim - 0.34) / 0.34) * 38.6 + (rng() - 0.5) * 0.8;
        sz = 16.2 + (rng() - 0.5) * 1.1;
      } else if (perim < 0.84) {
        sx = 37.6 + (rng() - 0.5) * 1.0;
        sz = -15.8 + ((perim - 0.68) / 0.16) * 31.6;
      } else {
        sx = 75.4 + (rng() - 0.5) * 1.0;
        sz = -15.8 + ((perim - 0.84) / 0.16) * 31.6;
      }
      const scX = 0.65 + rng() * 0.95;
      const scY = 0.60 + rng() * 0.80;
      const scZ = 0.65 + rng() * 0.90;
      dummy.position.set(sx, 0.01, sz);
      dummy.rotation.set((rng() - 0.5) * 0.2, rng() * Math.PI * 2, (rng() - 0.5) * 0.2);
      dummy.scale.set(scX, scY, scZ);
      dummy.updateMatrix();
      instStones.setMatrixAt(i, dummy.matrix);

      colorTmp.setHex(rockTints[i % rockTints.length]);
      instStones.setColorAt(i, colorTmp);
    }
    instStones.instanceMatrix.needsUpdate = true;
    if (instStones.instanceColor) instStones.instanceColor.needsUpdate = true;
    world.add(instStones);

    // 距離ポスト・柵支柱・近景樹木の接地 Contact AO を InstancedMesh で一括描画
    const aoBasePlane = new THREE.PlaneGeometry(2.0, 2.0);
    aoBasePlane.rotateX(-Math.PI * 0.5);
    const instGroundAOs = new THREE.InstancedMesh(aoBasePlane, M.instContactAO, instAOEntries.length);
    instGroundAOs.renderOrder = 1;
    instAOEntries.forEach((e, idx) => {
      dummy.position.set(e.x, e.y, e.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(e.rx, 1.0, e.rz);
      dummy.updateMatrix();
      instGroundAOs.setMatrixAt(idx, dummy.matrix);
    });
    instGroundAOs.instanceMatrix.needsUpdate = true;
    world.add(instGroundAOs);

    // =========================================================================
    // 11. 360度二重連峰リング ＋ 遠景パークロッジ4棟 ＋ 展望時計塔1基 ＋ 熱気球3機 ＋ 立体積雲16組
    // =========================================================================
    // 第1中遠景里山リング（中心 (72,0) から半径 155〜212m、全周16峰、高さ 16〜32m）
    const ring1 = buildMountainRingMesh(
      72, 0, 152, 215, 16, 16.0, 32.0,
      M.satoyamaMountain, 0x265C32, 0x68BE5C, 1.4
    );
    world.add(ring1);

    // 第2遠景山脈リング（中心 (72,0) から半径 245〜322m、全周18峰、高さ 36〜68m、淡い青緑スレート #5E9E8C）
    const ring2 = buildMountainRingMesh(
      72, 0, 244, 325, 18, 36.0, 68.0,
      M.farMountainSlate, 0x417568, 0x6EB3A0, 3.8
    );
    world.add(ring2);

    // 里山中腹の赤い三角屋根パークロッジ4棟
    const lodgeSpots = [
      { x: 54, y: 3.4, z: -78, rotY: 0.32, s: 1.25 },
      { x: 118, y: 4.2, z: -88, rotY: -0.25, s: 1.35 },
      { x: 68, y: 3.6, z: 82, rotY: 2.85, s: 1.25 },
      { x: 134, y: 4.4, z: 86, rotY: -2.75, s: 1.35 }
    ];
    lodgeSpots.forEach((ls) => {
      const lodge = buildParkLodgeCottage(M, ls.s);
      lodge.position.set(ls.x, ls.y, ls.z);
      lodge.rotation.y = ls.rotY;
      world.add(lodge);
    });

    // 石造りの展望時計塔1基
    const clockTower = buildStoneClockTower(M);
    clockTower.position.set(148, 4.8, -74);
    clockTower.rotation.y = -0.35;
    world.add(clockTower);

    // 上空をゆったり漂うカラフル熱気球3機
    const balloonConfigs = [
      { x: 96, y: 34, z: -56, s: 1.15, m1: M.carRedEnamel, m2: M.carCreamTrim },
      { x: 152, y: 42, z: 54, s: 1.28, m1: M.partSkyBlueEnamel, m2: M.duckYellowEnamel },
      { x: 42, y: 30, z: 62, s: 1.05, m1: M.partPinkEnamel, m2: M.carCreamTrim }
    ];
    const hotAirBalloons = [];
    balloonConfigs.forEach((bc, idx) => {
      const hab = buildHotAirBalloon(M, bc.m1, bc.m2);
      hab.position.set(bc.x, bc.y, bc.z);
      hab.scale.setScalar(bc.s);
      hab.userData.baseY = bc.y;
      hab.userData.baseX = bc.x;
      hab.userData.phase = idx * 2.1;
      world.add(hab);
      hotAirBalloons.push(hab);
    });

    // 立体積雲クラスタ16組（半径 185〜290m、高度 44〜85m、全周配置）
    const cloudClusters = [];
    for (let c = 0; c < 16; c++) {
      const ang = (c / 16) * Math.PI * 2 + (rng() - 0.5) * 0.18;
      const rad = 185 + rng() * 102;
      const alt = 44 + rng() * 40;
      const sc = 1.05 + rng() * 0.65;

      const cloudMesh = new THREE.Mesh(
        buildVolumetricCumulusCluster(1200 + c * 31, sc),
        M.cumulusCloud
      );
      const cx = 72 + Math.cos(ang) * rad;
      const cz = Math.sin(ang) * rad;
      cloudMesh.position.set(cx, alt, cz);
      cloudMesh.lookAt(72, alt, 0);
      cloudMesh.userData.orbitAngle = ang;
      cloudMesh.userData.orbitRadius = rad;
      cloudMesh.userData.baseY = alt;
      cloudMesh.userData.speed = 0.0045 + (c % 4) * 0.0014;
      world.add(cloudMesh);
      cloudClusters.push(cloudMesh);
    }

    return {
      world,
      waterMesh,
      duckMeshes,
      windmills,
      candleFlames,
      miniPinwheels,
      hotAirBalloons,
      cloudClusters
    };
  }

  // ===========================================================================
  // 12. 蓄積する旗（通常三角旗 2.5m ／ 最長記録の王冠つき金の大旗 4.5m）＆ タイヤ足あと
  // ===========================================================================
  function buildLandingFlagMesh(flagData, M) {
    const g = new THREE.Group();
    const h = flagData.height;
    const isCrown = flagData.isRecordCrown;

    if (flagData.onWater) {
      const buoy = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.14, 14, 24),
        M.duckBeakOrange
      );
      buoy.rotation.x = Math.PI * 0.5;
      buoy.position.y = 0.08;
      g.add(buoy);
    } else {
      const basePts = [
        new THREE.Vector2(0.001, 0),
        new THREE.Vector2(0.38, 0.01),
        new THREE.Vector2(0.32, 0.16),
        new THREE.Vector2(0.001, 0.19)
      ];
      const base = new THREE.Mesh(
        new THREE.LatheGeometry(basePts, 18),
        isCrown ? M.goldMetal : M.woodWarm
      );
      base.castShadow = true;
      g.add(base);

      const ao = makeContactAODisc(M, isCrown ? 0.95 : 0.65, isCrown ? 0.95 : 0.65);
      ao.position.y = 0.02;
      g.add(ao);
    }

    const poleMat = isCrown ? M.goldMetal : M.woodDark;
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(isCrown ? 0.085 : 0.06, isCrown ? 0.10 : 0.075, h, 16),
      poleMat
    );
    pole.position.y = h * 0.5;
    pole.castShadow = true;
    g.add(pole);

    const flagW = isCrown ? 1.85 : 1.18;
    const flagH = isCrown ? 1.15 : 0.76;
    const fShape = new THREE.Shape();
    fShape.moveTo(0, 0);
    fShape.quadraticCurveTo(flagW * 0.5, flagH * 0.14, flagW, -flagH * 0.42);
    fShape.quadraticCurveTo(flagW * 0.48, -flagH * 0.75, 0, -flagH);
    fShape.closePath();
    const fGeo = applyBoxProjectedUVs(new THREE.ExtrudeGeometry(fShape, {
      depth: 0.04,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.012,
      bevelThickness: 0.012
    }), 1.0);
    const clothMat = isCrown
      ? M.flagClothGold
      : M.flagClothPalette[flagData.colorIdx % M.flagClothPalette.length];
    const cloth = new THREE.Mesh(fGeo, clothMat);
    cloth.position.set(0.05, h - 0.12, -0.02);
    cloth.castShadow = true;
    g.add(cloth);

    if (isCrown) {
      const crownGroup = new THREE.Group();
      crownGroup.position.y = h + 0.08;
      crownGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.22, 20), M.goldMetal));
      const spikePts = [
        new THREE.Vector2(0.001, 0),
        new THREE.Vector2(0.11, 0.02),
        new THREE.Vector2(0.04, 0.30),
        new THREE.Vector2(0.001, 0.34)
      ];
      const spikeGeo = new THREE.LatheGeometry(spikePts, 12);
      for (let p = 0; p < 5; p++) {
        const ang = (p / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(spikeGeo, M.goldMetal);
        spike.position.set(Math.cos(ang) * 0.26, 0.11, Math.sin(ang) * 0.26);
        crownGroup.add(spike);

        const jewel = new THREE.Mesh(
          new THREE.SphereGeometry(0.055, 12, 10),
          p % 2 === 0 ? M.partPinkEnamel : M.partSkyBlueEnamel
        );
        jewel.position.set(Math.cos(ang) * 0.26, 0.46, Math.sin(ang) * 0.26);
        crownGroup.add(jewel);
      }
      g.add(crownGroup);
      g.userData.crownGroup = crownGroup;
    } else {
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 14), M.goldMetal);
      finial.position.y = h + 0.06;
      g.add(finial);
    }

    g.position.set(flagData.x, flagData.y, flagData.z);
    g.userData.cloth = cloth;
    g.userData.flagUid = flagData.uid;
    g.userData.isRecordCrown = isCrown;
    return g;
  }

  function buildFootprintStampMesh(fpData, M) {
    if (fpData.onWater) {
      const ripple = new THREE.Mesh(
        new THREE.TorusGeometry(0.45, 0.045, 10, 24),
        M.windRingRibbon
      );
      ripple.rotation.x = Math.PI * 0.5;
      ripple.position.set(fpData.x, fpData.y + 0.03, fpData.z);
      return ripple;
    }
    const geo = new THREE.PlaneGeometry(1.15, 1.35);
    geo.rotateX(-Math.PI * 0.5);
    const mat = M.footprintPalette[fpData.colorIdx % M.footprintPalette.length];
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(fpData.x, fpData.y + 0.015, fpData.z);
    mesh.rotation.y = -Math.PI * 0.5;
    return mesh;
  }

  global.GameModels = {
    applyBoxProjectedUVs,
    createStarShape,
    makeContactAODisc,
    buildToyCarRig,
    buildToyPartMesh,
    buildStageRampGroup,
    buildSlingshotMechanism,
    updateFlatElasticBeltGeometry,
    buildTrajectoryGuideGroup,
    buildWorkbenchGroup,
    buildWindGimmicksGroup,
    buildPanoramaWorld,
    buildLandingFlagMesh,
    buildFootprintStampMesh
  };
})(window);
