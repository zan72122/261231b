/**
 * course.js
 * 3段階の3D神社参道コース定義（透視投影で遠近・高低・カーブが実空間変化する3Dスプライン）
 *  - 第1段階 (STAGE_1_GATE_STRAIGHT): 赤門（表門）を出た直後の直線石畳参道 (s = 0 .. 75m)
 *  - 第2段階 (STAGE_2_CURVED_APPROACH): 連鳥居・大楠・手水舎を抜ける曲がり角の参道 (s = 75 .. 154m)
 *  - 第3段階 (STAGE_3_HONDEN_STAIRS): 本殿前の大石段〜本殿大扉 (s = 154 .. 216m, 本殿奥 228m)
 */
(function (global) {
  'use strict';

  var COURSE_TOTAL_LENGTH = 228.0;
  var GATE_S = 10.0;
  var STAGE1_END_S = 75.0;
  var STAGE2_END_S = 154.0;
  var GOAL_S = 216.0;

  // 3D空間上の制御点 [x, y, z]
  // Z軸負方向へ奥へ進みながら、第2段階で大きく右→左へS字カーブし、第3段階で急勾配の石段を登る
  var CONTROL_POINTS = [
    [0.0,  0.0,   12.0],  // s ~ 0: 門前の待機広場
    [0.0,  0.05,   2.0],  // s ~ 10: 赤門（表門）位置
    [0.0,  0.20, -18.0],  // 第1段階前半：直線石畳
    [0.4,  0.40, -40.0],  // 第1段階中盤
    [1.5,  0.65, -63.0],  // 第1段階終盤（曲がり角入口手前）
    [8.5,  0.95, -83.0],  // 第2段階入口：第1コーナー右カーブ開始
    [22.0, 1.25, -99.0],  // 第2段階：大楠・手水舎横の大曲がり角頂点
    [27.5, 1.50, -118.0], // 第2段階：連鳥居トンネル区間
    [18.0, 1.75, -136.0], // 第2段階：第2コーナー左へ切り返し
    [6.5,  2.00, -152.0], // 第3段階入口：大石段の麓広場
    [1.5,  4.70, -172.0], // 第3段階前半：石段下段
    [0.0,  7.60, -191.0], // 第3段階後半：石段上段
    [0.0, 10.20, -208.0], // 本殿前の拝殿石畳テラス・大扉前 (GOAL_S ~ 216)
    [0.0, 10.35, -222.0]  // 本殿内陣奥（神職待機・黄金大熊手位置）
  ];

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function smoothstep(e0, e1, x) {
    var t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  // Catmull-Rom 補間（Three.js 非依存でも動作し、Node検証とブラウザ両方で完全一致する純粋計算）
  function catmullRom1D(p0, p1, p2, p3, t) {
    var v0 = (p2 - p0) * 0.5;
    var v1 = (p3 - p1) * 0.5;
    var t2 = t * t;
    var t3 = t2 * t;
    return (2 * p1 - 2 * p2 + v0 + v1) * t3 +
           (-3 * p1 + 3 * p2 - 2 * v0 - v1) * t2 +
           v0 * t + p1;
  }

  function evalRawSpline(u) {
    var n = CONTROL_POINTS.length - 1;
    var scaled = clamp(u, 0, 1) * n;
    var idx = Math.min(Math.floor(scaled), n - 1);
    var frac = scaled - idx;

    var p0 = CONTROL_POINTS[Math.max(0, idx - 1)];
    var p1 = CONTROL_POINTS[idx];
    var p2 = CONTROL_POINTS[Math.min(n, idx + 1)];
    var p3 = CONTROL_POINTS[Math.min(n, idx + 2)];

    return {
      x: catmullRom1D(p0[0], p1[0], p2[0], p3[0], frac),
      y: catmullRom1D(p0[1], p1[1], p2[1], p3[1], frac),
      z: catmullRom1D(p0[2], p1[2], p2[2], p3[2], frac)
    };
  }

  // 弧長パラメータテーブルを構築して s (0..COURSE_TOTAL_LENGTH) から等速・高精度に座標と接線を取得
  var SAMPLE_COUNT = 1200;
  var arcSamples = [];
  var rawTotalLen = 0;

  (function buildArcTable() {
    var prev = evalRawSpline(0);
    arcSamples.push({ u: 0, rawLen: 0, x: prev.x, y: prev.y, z: prev.z });
    for (var i = 1; i <= SAMPLE_COUNT; i++) {
      var u = i / SAMPLE_COUNT;
      var pt = evalRawSpline(u);
      var dx = pt.x - prev.x;
      var dy = pt.y - prev.y;
      var dz = pt.z - prev.z;
      rawTotalLen += Math.sqrt(dx * dx + dy * dy + dz * dz);
      arcSamples.push({ u: u, rawLen: rawTotalLen, x: pt.x, y: pt.y, z: pt.z });
      prev = pt;
    }
    // s を 0 .. COURSE_TOTAL_LENGTH に正規化マッピング
    for (var j = 0; j < arcSamples.length; j++) {
      arcSamples[j].s = (arcSamples[j].rawLen / rawTotalLen) * COURSE_TOTAL_LENGTH;
    }
  })();

  // 石段の段差プロファイル（第3段階 s = 156 .. 208m に36段の実在段差を付与）
  var STAIR_START_S = 156.0;
  var STAIR_END_S = 208.0;
  var STAIR_STEPS = 36;

  function getCourseHalfWidth(s) {
    // 門前は広く、赤門くぐり部で少し締まり、直線参道は広く、第2段階の曲がり角＆鳥居で締まり、第3段階の石段でさらに凝縮
    if (s < 8.0) return 5.2;
    if (s < 13.0) {
      // 赤門の開口幅
      var gateFactor = Math.sin(((s - 8.0) / 5.0) * Math.PI);
      return 5.2 - 0.85 * gateFactor;
    }
    if (s < STAGE1_END_S) {
      var t1 = smoothstep(55.0, STAGE1_END_S, s);
      return lerp(5.1, 4.1, t1);
    }
    if (s < STAGE2_END_S) {
      // 曲がり角と連鳥居で集団が詰まりやすい幅
      var midCurve = Math.sin( clamp((s - STAGE1_END_S) / (STAGE2_END_S - STAGE1_END_S), 0, 1) * Math.PI );
      return 4.1 - 0.55 * midCurve;
    }
    if (s < GOAL_S) {
      // 本殿前の石段幅
      return 3.75;
    }
    return 4.6;
  }

  function getStageId(s) {
    if (s < STAGE1_END_S) return 'STAGE_1_GATE_STRAIGHT';
    if (s < STAGE2_END_S) return 'STAGE_2_CURVED_APPROACH';
    return 'STAGE_3_HONDEN_STAIRS';
  }

  function getStageIndex(s) {
    if (s < STAGE1_END_S) return 1;
    if (s < STAGE2_END_S) return 2;
    return 3;
  }

  function samplePointByS(s) {
    var clampedS = clamp(s, 0, COURSE_TOTAL_LENGTH);
    var approxIdx = Math.floor((clampedS / COURSE_TOTAL_LENGTH) * SAMPLE_COUNT);
    approxIdx = clamp(approxIdx, 0, SAMPLE_COUNT - 1);

    while (approxIdx > 0 && arcSamples[approxIdx].s > clampedS) {
      approxIdx--;
    }
    while (approxIdx < SAMPLE_COUNT - 1 && arcSamples[approxIdx + 1].s < clampedS) {
      approxIdx++;
    }

    var a = arcSamples[approxIdx];
    var b = arcSamples[approxIdx + 1];
    var span = Math.max(1e-6, b.s - a.s);
    var t = clamp((clampedS - a.s) / span, 0, 1);

    var x = lerp(a.x, b.x, t);
    var baseY = lerp(a.y, b.y, t);
    var z = lerp(a.z, b.z, t);

    // 第3段階の石段区間では実際の段差形状と同期した高さを返す
    var y = baseY;
    if (clampedS >= STAIR_START_S && clampedS <= STAIR_END_S) {
      var uStair = (clampedS - STAIR_START_S) / (STAIR_END_S - STAIR_START_S);
      var y0 = sampleBaseYOnly(STAIR_START_S);
      var y1 = sampleBaseYOnly(STAIR_END_S);
      var stepFloat = uStair * STAIR_STEPS;
      var stepIndex = Math.floor(stepFloat);
      var stepFrac = stepFloat - stepIndex;
      // 踏み面(80%)＋蹴上げエッジ(20%)で滑らかに段を駆け上がる
      var smoothRiser = smoothstep(0.78, 1.0, stepFrac);
      var quantized = (stepIndex + smoothRiser) / STAIR_STEPS;
      y = lerp(y0, y1, clamp(quantized, 0, 1));
    } else if (clampedS > STAIR_END_S) {
      // 石段頂上テラスを水平に整える
      var yTop = sampleBaseYOnly(STAIR_END_S);
      var extra = smoothstep(STAIR_END_S, COURSE_TOTAL_LENGTH, clampedS) * 0.16;
      y = yTop + extra;
    }

    return { x: x, y: y, baseY: baseY, z: z };
  }

  function sampleBaseYOnly(s) {
    var clampedS = clamp(s, 0, COURSE_TOTAL_LENGTH);
    var idx = clamp(Math.floor((clampedS / COURSE_TOTAL_LENGTH) * SAMPLE_COUNT), 0, SAMPLE_COUNT - 1);
    while (idx > 0 && arcSamples[idx].s > clampedS) idx--;
    while (idx < SAMPLE_COUNT - 1 && arcSamples[idx + 1].s < clampedS) idx++;
    var a = arcSamples[idx];
    var b = arcSamples[idx + 1];
    var t = clamp((clampedS - a.s) / Math.max(1e-6, b.s - a.s), 0, 1);
    return lerp(a.y, b.y, t);
  }

  /**
   * コース上の位置 (s, lateralOffset) から3Dワールド座標・水平接線ベクトル・右方向ベクトル・曲率を取得
   */
  function getFrameAt(s, lateralOffset) {
    var lat = lateralOffset || 0;
    var p = samplePointByS(s);
    var ds = 0.75;
    var pPrev = samplePointByS(Math.max(0, s - ds));
    var pNext = samplePointByS(Math.min(COURSE_TOTAL_LENGTH, s + ds));

    var tx = pNext.x - pPrev.x;
    var ty = pNext.y - pPrev.y;
    var tz = pNext.z - pPrev.z;
    var tLen = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
    tx /= tLen;
    ty /= tLen;
    tz /= tLen;

    // 水平面上の右ベクトル right = normalize( forward_xz × up )
    var hLen = Math.sqrt(tx * tx + tz * tz) || 1;
    var fhx = tx / hLen;
    var fhz = tz / hLen;
    // forward = (fhx, 0, fhz), up = (0, 1, 0) => forward × up = (-fhz, 0, fhx)
    var rx = -fhz;
    var rz = fhx;

    // 曲率推定（カメラバンクや集団のイン側寄り演出に使用）
    var pAhead = samplePointByS(Math.min(COURSE_TOTAL_LENGTH, s + 3.0));
    var pBehind = samplePointByS(Math.max(0, s - 3.0));
    var crossTurn = (p.x - pBehind.x) * (pAhead.z - p.z) - (p.z - pBehind.z) * (pAhead.x - p.x);

    var yaw = Math.atan2(fhx, fhz); // +Z基準のヨー角（Three.js object.rotation.y にそのまま使える向き）

    return {
      x: p.x + rx * lat,
      y: p.y,
      baseY: p.baseY,
      z: p.z + rz * lat,
      centerX: p.x,
      centerY: p.y,
      centerZ: p.z,
      tx: tx,
      ty: ty,
      tz: tz,
      fhx: fhx,
      fhz: fhz,
      rx: rx,
      rz: rz,
      yaw: yaw,
      curvature: crossTurn * 0.04,
      halfWidth: getCourseHalfWidth(s),
      stageId: getStageId(s),
      stageIndex: getStageIndex(s)
    };
  }

  var ShrineCourse = {
    COURSE_TOTAL_LENGTH: COURSE_TOTAL_LENGTH,
    GATE_S: GATE_S,
    STAGE1_END_S: STAGE1_END_S,
    STAGE2_END_S: STAGE2_END_S,
    STAIR_START_S: STAIR_START_S,
    STAIR_END_S: STAIR_END_S,
    STAIR_STEPS: STAIR_STEPS,
    GOAL_S: GOAL_S,
    getCourseHalfWidth: getCourseHalfWidth,
    getStageId: getStageId,
    getStageIndex: getStageIndex,
    sampleBaseYOnly: sampleBaseYOnly,
    getFrameAt: getFrameAt
  };

  global.ShrineCourse = ShrineCourse;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ShrineCourse;
  }
})(typeof window !== 'undefined' ? window : globalThis);
