import type {
  BomItem,
  DistanceMetrics,
  LayoutResult,
  RegulationNote,
  RoadConfig,
  RoadType,
} from '../types/traffic.ts';
import {
  SIGNAL_RECOGNITION_DISTANCE_M,
  STOPPING_SIGHT_DISTANCE_M,
  URBAN_TAPER_RATIO,
  WORK_ZONE_STANDARDS,
} from '../data/regulationsKnowledgeBase.ts';

export const ROAD_TYPE_META: Record<
  RoadType,
  {
    label: string;
    shortLabel: string;
    subtitle: string;
    defaultSpeed: 30 | 40 | 50 | 60;
    supportsMedian: boolean;
    laneWidthM: number;
  }
> = {
  single_narrow: {
    label: '1. 單行道／窄道',
    shortLabel: '單行道／窄道',
    subtitle: '市區 8m 以下道路單側或雙側施工（規範解說範例 14 / 12）',
    defaultSpeed: 30,
    supportsMedian: false,
    laneWidthM: 2.8,
  },
  two_lane: {
    label: '2. 雙車道',
    shortLabel: '雙車道',
    subtitle: '雙向各一車道局部阻斷，採單線管制或分隔島導引（規範解說範例 1）',
    defaultSpeed: 40,
    supportsMedian: true,
    laneWidthM: 3.25,
  },
  four_plus_lane: {
    label: '3. 四車道以上',
    shortLabel: '四車道以上',
    subtitle: '市區多車道主要幹道，依內／外側及分隔島佈設（規範解說範例 5 / 7 / 8）',
    defaultSpeed: 50,
    supportsMedian: true,
    laneWidthM: 3.5,
  },
  intersection: {
    label: '4. 交叉路口',
    shortLabel: '交叉路口',
    subtitle: '臨近路口或交岔路口施工，採甲種通透圍籬與視距淨空（規範解說範例 9–11）',
    defaultSpeed: 40,
    supportsMedian: true,
    laneWidthM: 3.5,
  },
};

export const DEFAULT_ROAD_CONFIG: RoadConfig = {
  projectName: '',
  roadSection: '',
  roadType: 'two_lane',
  hasMedian: false,
  speedLimit: 40,
  workZoneLength: 25,
  occupiedLane: 'outer',
  timeMode: 'day',
  spareRatio: 10,
};

function applySpare(base: number, spareRatio: number, allowSpare = true): number {
  if (!allowSpare || base <= 0) return base;
  return Math.ceil(base * (1 + spareRatio / 100));
}

export function computeTrafficLayout(config: RoadConfig): LayoutResult {
  const meta = ROAD_TYPE_META[config.roadType];
  const Wd = meta.laneWidthM;
  const V = config.speedLimit;
  const effectiveMedian = meta.supportsMedian ? config.hasMedian : false;
  const Wz = Math.max(10, Math.min(100, config.workZoneLength));
  const isNight = config.timeMode === 'night';
  const isInner =
    config.roadType === 'four_plus_lane' && config.occupiedLane === 'inner';

  // 1. Official Stopping Sight Distance D (設置規則 §24 / 參考指引表 3.4-1)
  const stoppingSightDistanceM = STOPPING_SIGHT_DISTANCE_M[V] ?? 50;
  // 2. Official Signal Recognition Distance D0 (設置規則 §201:2 / 交工規範解說表 5.6.1)
  const signalRecognitionDistanceM = SIGNAL_RECOGNITION_DISTANCE_M[V] ?? 50;
  // 3. Official Urban Taper Ratio (設置參考指引表 2.1-1)
  const urbanTaperRatio = URBAN_TAPER_RATIO[V] ?? '6 : 1';

  // 4. Taper Length L (交工規範解說 C10.2 (三) 2):
  // V <= 60 km/h => L = (Wd * V^2) / 150
  const rawTaper =
    (Wd * V * V) / WORK_ZONE_STANDARDS.taperFormulaLowSpeedDivisor;
  const taperLengthM = Math.max(
    config.roadType === 'single_narrow' ? 10 : 15,
    Math.ceil(rawTaper)
  );
  const formulaNote = `依《交工規範解說》C10.2(三)2 公式（V≤60）：L = Wd(${Wd}m) × V(${V})² ÷ 150 = ${rawTaper.toFixed(1)}m → 取 ${taperLengthM}m`;

  // 5. Buffer Zone Length (交工規範解說 C10.2 (三) 3):
  // STRICT OFFICIAL FORMULA: L_buf = 0.4 * V
  const bufferLengthM = Math.ceil(WORK_ZONE_STANDARDS.bufferSpeedFactor * V);
  const bufferFormulaNote = `依《交工規範解說》C10.2(三)3 公式：緩衝段 = 0.4 × V(${V}) = ${bufferLengthM}m（嚴禁停放機具、材料或人員滯留）`;

  // 6. Termination Taper Length (交工規範解說 表 10.2.2):
  // STRICT OFFICIAL VALUE for 市區道路 = 15m
  const terminationLengthM = WORK_ZONE_STANDARDS.urbanTerminationTaperM;

  // 7. Advance Warning Sign Distances (設置規則 §23 第4款: 45–200m 且不得少於安全停車視距 D；交工規範解說表 10.2.1: 市區至少一個街廓)
  // Near warning sign must be >= stopping sight distance D (設置規則 §23:4 & C10.2 範例圖示「150m或不得少於D」)
  const advanceSignNearM = stoppingSightDistanceM;
  let advanceSignFarM = Math.max(stoppingSightDistanceM + 30, 80);
  if (config.roadType === 'single_narrow') {
    // Narrow 8m urban road (範例14): at least stopping sight distance D (35m) upstream / block entry
    advanceSignFarM = Math.max(stoppingSightDistanceM, 45);
  } else if (config.roadType === 'two_lane') {
    advanceSignFarM = Math.max(stoppingSightDistanceM + 30, V >= 50 ? 100 : 80);
  } else if (config.roadType === 'four_plus_lane') {
    // Major urban arterial: at least one full block or 100-150m
    advanceSignFarM = Math.max(stoppingSightDistanceM + 45, V >= 50 ? 150 : 100);
  } else if (config.roadType === 'intersection') {
    advanceSignFarM = Math.max(stoppingSightDistanceM + 30, 80);
  }

  // 8. Temporary Speed Limit (交工規範解說 C10.2 (四) 4(3): 相鄰兩最高速限標誌差值不得大於 20 km/h；設置規則 §85: 應為 5 之倍數)
  const tempSpeedLimitKmh = Math.max(
    20,
    V - WORK_ZONE_STANDARDS.maxAdjacentSpeedDropKmh
  );

  // 9. Cone Spacing (交工規範解說 C10.2 (四) 3: 一般道路至少每 20m 一支、快速/施工區不大於 10m；市區工程實務在漸變段採 3m 密排、工區 5m)
  const coneSpacingTaperM = config.roadType === 'single_narrow' ? 2.5 : 3;
  const coneSpacingWorkM = config.roadType === 'four_plus_lane' ? 5 : 5;

  const totalControlLengthM =
    advanceSignFarM + taperLengthM + bufferLengthM + Wz + terminationLengthM;

  // Scenario reference mapping to 設置規則 §145 & 交工規範解說 C10.2 三(三) 1
  let scenarioRef = '';
  let barricadeSignCode = '拒7'; // 左箭頭車輛改道（右側車道封閉）
  let laneClosureSignCode = '施9'; // 右道封閉
  let fenceTypeLabel = '丙種圍籬';

  if (config.roadType === 'single_narrow') {
    scenarioRef =
      '設置規則 §145 第 2 項第 11 款 · 交工規範解說 C10.2 範例(14)「市區內 8 公尺以下道路單側施工」';
    barricadeSignCode = '拒1';
    laneClosureSignCode = '施3';
    fenceTypeLabel = '丙種圍籬（寬2m，每2m設紅燈）';
  } else if (config.roadType === 'two_lane') {
    if (effectiveMedian) {
      scenarioRef =
        '設置規則 §145 第 2 項第 1、7 款 · 交工規範解說 C10.2 範例(1)/(7)「設有分向島雙車道局部施工」';
      barricadeSignCode = '拒7';
      laneClosureSignCode = '施3';
      fenceTypeLabel = '乙種圍籬（警示燈 @3.6m）';
    } else {
      scenarioRef =
        '設置規則 §145 第 2 項第 1 款 · 交工規範解說 C10.2 範例(1)「雙車道路面局部施工，其中一向阻斷」';
      barricadeSignCode = '拒1';
      laneClosureSignCode = '施20';
      fenceTypeLabel = '丙種圍籬（寬2m，每2m設紅燈）';
    }
  } else if (config.roadType === 'four_plus_lane') {
    if (isInner) {
      scenarioRef = effectiveMedian
        ? '設置規則 §145 第 2 項第 7 款 · 交工規範解說 C10.2 範例(7)「設有分向島道路，其中內側車道路面阻斷」'
        : '設置規則 §145 第 2 項第 5 款 · 交工規範解說 C10.2 範例(5)/(7)「四車道以上內側車道路面阻斷」';
      barricadeSignCode = '拒6'; // 右箭頭車輛改道（左側車道封閉）
      laneClosureSignCode = '施12'; // 左道封閉
      fenceTypeLabel = '乙種圍籬（警示燈 @3.6m）';
    } else {
      scenarioRef = effectiveMedian
        ? '設置規則 §145 第 2 項第 5、7 款 · 交工規範解說 C10.2 範例(5)/(8)「設有分向島之四車道外側阻斷」'
        : '設置規則 §145 第 2 項第 5 款 · 交工規範解說 C10.2 範例(5)「四車道以上同向一條車道路面阻斷」';
      barricadeSignCode = '拒7'; // 左箭頭車輛改道（右側車道封閉）
      laneClosureSignCode = '施9'; // 右道封閉
      fenceTypeLabel = '乙種圍籬（警示燈 @3.6m）';
    }
  } else {
    scenarioRef =
      '設置規則 §145 第 2 項第 8–10 款 · 交工規範解說 C10.2 範例(9)(10)(11)「市區臨近路口／交叉路口施工」';
    barricadeSignCode = '拒6';
    laneClosureSignCode = '施3';
    fenceTypeLabel = '甲種圍籬（上部鐵絲網保視距，警示燈 @3.6m）';
  }

  const distances: DistanceMetrics = {
    laneWidthM: Wd,
    stoppingSightDistanceM,
    signalRecognitionDistanceM,
    urbanTaperRatio,
    advanceSignFarM,
    advanceSignNearM,
    taperLengthM,
    bufferLengthM,
    workZoneLengthM: Wz,
    terminationLengthM,
    totalControlLengthM,
    coneSpacingTaperM,
    coneSpacingWorkM,
    tempSpeedLimitKmh,
    formulaNote,
    bufferFormulaNote,
    scenarioRef,
  };

  // Operational requirements per 設置規則 §145 & 交工規範解說 C10.2
  const requiresFlaggers =
    config.roadType === 'single_narrow' ||
    config.roadType === 'intersection' ||
    (config.roadType === 'two_lane' && !effectiveMedian);

  const requiresArrowBoard =
    config.roadType === 'four_plus_lane' ||
    config.roadType === 'intersection' ||
    (config.roadType === 'two_lane' && (effectiveMedian || V >= 50)) ||
    isNight;

  // ================= STRICT REGULATORY BOM CALCULATIONS =================
  // 1. Traffic cones (設置規則 §141 + 交工規範解說 C10.2 (四) 3)
  const taperCones = Math.ceil(taperLengthM / coneSpacingTaperM) + 1;
  const bufferWorkCones =
    Math.ceil((bufferLengthM + Wz) / coneSpacingWorkM) + 1;
  const terminationCones = Math.ceil(terminationLengthM / coneSpacingTaperM) + 1;
  const extraIntersectionCones = config.roadType === 'intersection' ? 10 : 0;
  const oppositeSideCones =
    config.roadType === 'two_lane' && !effectiveMedian
      ? Math.ceil(taperLengthM / coneSpacingTaperM)
      : 0;
  const baseCones =
    taperCones +
    bufferWorkCones +
    terminationCones +
    extraIntersectionCones +
    oppositeSideCones;

  // 2. Reflective connecting bars (交通錐連桿)
  const baseConeBars = Math.max(4, baseCones - 2);

  // 3. Portable Barricades 活動型拒馬 (設置規則 §140, 交工規範解說圖 10.2.8-10.2.9)
  // Per C10.2 examples: 2-lane has 拒2+拒1 (2-3 units), 4-lane has 拒2 + 3x 拒7/拒6 (4 units), intersection has 拒1+拒2+拒6+拒8 (4-5 units)
  const baseBarricades =
    config.roadType === 'single_narrow'
      ? 3 // 拒1(起終點2座) + 拒2(1座) per 範例(14)
      : config.roadType === 'intersection'
        ? 5 // 拒6/拒2/拒1/拒8 per 範例(9)(10)(11)
        : config.roadType === 'four_plus_lane'
          ? 4 // 拒2(1座) + 拒7或拒6(3座) per 範例(5)(7)
          : 3; // 拒2 + 拒1(2座) per 範例(1)

  // 4. Construction Fencing 施工圍籬 (交工規範解說 C10.2 二(二) 圖 10.2.2–10.2.5)
  // 甲種圍籬單片寬 1.8m (圖10.2.2)、乙種 2.25m (圖10.2.3)、丙/丁種 2.0m (圖10.2.4)
  const fenceUnitWidthM =
    config.roadType === 'intersection'
      ? 1.8
      : config.roadType === 'four_plus_lane' || effectiveMedian
        ? 2.25
        : 2.0;
  // Work zone perimeter along traffic side + 2 short ends (~Wd each)
  const fenceTotalLengthM = Wz + Math.ceil(Wd * 2);
  const baseFencePanels = Math.ceil(fenceTotalLengthM / fenceUnitWidthM);

  // 5. Water-filled barriers 灌水式活動隔(護)欄 (交工規範解說 C10.2 二(七))
  // Used on 4+ lane arterials or long work zones (>=30m) for physical deflection
  const needsWaterBarriers =
    config.roadType === 'four_plus_lane' ||
    (config.roadType === 'intersection' && effectiveMedian) ||
    Wz >= 30;
  const baseWaterBarriers = needsWaterBarriers
    ? Math.ceil(Wz / 1.5) + 2 // 每座長度 ≥100cm，常用 150cm 串聯
    : 0;

  // 6. Pedestrian Decking 行人踏板 (交工規範解說範例 14：8m 以下窄道單側施工)
  const needsPedestrianBoard = config.roadType === 'single_narrow';

  // 7. Construction Signs 施工標誌 (設置規則 §142 + C10.2 (八))
  const approachCount =
    config.roadType === 'intersection'
      ? 3
      : config.roadType === 'two_lane' && !effectiveMedian
        ? 2
        : 1;
  const baseFarSigns = approachCount;
  const baseNearSigns =
    config.roadType === 'intersection'
      ? 3
      : config.roadType === 'four_plus_lane' && effectiveMedian
        ? 2 // 含中央分隔島對稱設置（範例 7 / 8）
        : approachCount;

  // 8. Temporary Speed Limit + Restore Speed Limit Signs (設置規則 §85 + C10.2 (四) 4(3) + 範例 5/7)
  // Includes both work-zone temp speed limit AND downstream "恢復該路段最高速限" sign
  const baseSpeedSigns =
    (config.roadType === 'four_plus_lane' && effectiveMedian ? 2 : approachCount) +
    1;

  // 9. Engineering Notice Board 工程告示牌 (交工規範解說 C10.2 二(十四) 圖 10.2.26–10.2.28)
  const baseNoticeBoard = 1;

  // 10. LED Arrow Board 預告警示箭頭標誌 (交工規範解說 C10.2 二(十一) 圖 10.2.21)
  const baseArrowBoard = requiresArrowBoard
    ? config.roadType === 'intersection'
      ? 2
      : 1
    : 0;

  // 11. Construction Warning Lights 施工警告燈號 (設置規則 §144 + 表 10.2.3 + C10.2 二(二) 圍籬間距)
  // Flashing lights (55-75 fpm, 20-40 cd): start/end & barricades + fence intervals
  // Steady lights (5-10 cd): channeling guidance along taper/work zone at night
  const fenceLightSpacingM =
    config.roadType === 'intersection' ||
    config.roadType === 'four_plus_lane' ||
    effectiveMedian
      ? WORK_ZONE_STANDARDS.fenceTypeABLightSpacingM // 甲/乙種 @3.6m
      : WORK_ZONE_STANDARDS.fenceTypeCDLightSpacingM; // 丙/丁種 @2.0m
  const fenceLightsCount = isNight
    ? Math.ceil(fenceTotalLengthM / fenceLightSpacingM)
    : 0;
  const baseFlashingLights = isNight
    ? baseBarricades * 2 + baseNearSigns + fenceLightsCount
    : baseBarricades + 2;
  const baseSteadyLights = isNight ? Math.ceil(baseCones / 2) : 0;

  // 12. Nighttime Work Zone Illumination (交工規範 7.3.2 & C10.2 (四) 1)
  const baseFloodlights = isNight ? Math.max(2, Math.ceil(Wz / 15)) : 0;

  // 13. Flaggers 臨時指揮勤務人員 (交工規範解說 C10.2 二(十三))
  const baseFlaggers = requiresFlaggers ? 2 : 0;

  // Cone height rule strictly per 設置規則 §141 第 2 項:
  // Day & V < 70 => >=45cm; Night or clearly guided (4+ lanes / intersection) => >=70cm
  const coneMinHeightCm =
    isNight || config.roadType === 'four_plus_lane' || config.roadType === 'intersection'
      ? WORK_ZONE_STANDARDS.coneHeightNightOrGuidedCm
      : WORK_ZONE_STANDARDS.coneHeightDayCm;

  const coneSpec = `高度 ≥${coneMinHeightCm}cm PVC 全橙或橙白斜紋交通錐（${
    isNight
      ? '夜間上端加裝銀白色反光材料或反光導標，CNS 4345'
      : '附高強級反光環與加重底座'
  }）`;

  const signSizeSpec =
    config.roadType === 'four_plus_lane' && V >= 50
      ? '菱形放大型邊長 90cm（或標準型 70cm）橙底黑字反光牌面（色樣第 64 號）'
      : '菱形標準型邊長 70cm 橙底黑字黑細邊反光牌面（色樣第 64 號）';

  const bomItems: BomItem[] = [
    {
      id: 'cones',
      code: 'CH-01',
      category: '槽化導引',
      name: `反光交通錐（高度 ≥${coneMinHeightCm}cm）`,
      spec: coneSpec,
      formula: `前漸變(${taperCones}) + 緩衝與工區(${bufferWorkCones}) + 後漸變(${terminationCones})${oppositeSideCones ? ` + 對向漸變(${oppositeSideCones})` : ''}${extraIntersectionCones ? ` + 路口轉角(${extraIntersectionCones})` : ''}`,
      baseQty: baseCones,
      quantity: applySpare(baseCones, config.spareRatio),
      unit: '支',
      note: `漸變段 @${coneSpacingTaperM}m、工區 @${coneSpacingWorkM}m（優於法定上限 ≤10m / ≤20m）`,
      citation: '設置規則 §141 · 交工規範解說 C10.2(四)3',
    },
    {
      id: 'cone-bars',
      code: 'CH-02',
      category: '槽化導引',
      name: '交通錐伸縮反光連桿',
      spec: '橙白或黃黑高強級反光伸縮連桿（1.2m–2.2m）',
      formula: `串接相鄰交通錐形成連續槽化導引（${baseConeBars} 支）`,
      baseQty: baseConeBars,
      quantity: applySpare(baseConeBars, config.spareRatio),
      unit: '支',
      note: '防止行人與機車鑽入緩衝段及工作區段',
      citation: '交工規範解說 C10.2(三)3',
    },
    {
      id: 'barricades',
      code: 'CH-03',
      category: '槽化導引',
      name: `活動型施工拒馬（拒2＋${barricadeSignCode}${config.roadType === 'intersection' ? '＋拒8' : ''}）`,
      spec: '長 120cm × 高 ≥120cm，底條橙白 45° 反光斜紋，上層橙底黑字黑箭頭（50×120cm）',
      formula: `依佈設範例配置迎車面、改道導引及工區尾端共 ${baseBarricades} 座`,
      baseQty: baseBarricades,
      quantity: applySpare(baseBarricades, config.spareRatio, false),
      unit: '座',
      note: isInner
        ? '左側車道封閉，斜紋應由左上斜向右下引導車流靠右行駛'
        : '右側車道封閉，斜紋應由右上斜向左下引導車流靠左行駛',
      citation: '設置規則 §139–140 · 交工規範解說圖 10.2.8–10.2.9',
    },
    {
      id: 'fencing',
      code: 'CH-04',
      category: '槽化導引',
      name:
        config.roadType === 'intersection'
          ? '甲種施工圍籬（通透防遮視距）'
          : config.roadType === 'four_plus_lane' || effectiveMedian
            ? '乙種施工圍籬（槽型鋼板）'
            : '丙種／丁種施工圍籬（短期開挖）',
      spec:
        config.roadType === 'intersection'
          ? '寬 180cm × 高 200cm，上部 120cm 鍍鋅鐵絲網（保視距）、下部 80cm 橙白斜紋反光鋼板'
          : config.roadType === 'four_plus_lane' || effectiveMedian
            ? '寬 225cm × 高 190cm 槽型鍍鋅鋼／鋁板（配 1.2mm 鋼板、混凝土基腳或防溢座）'
            : '寬 200cm × 高 96–180cm 角鋼架張掛黃色塑膠帆布或鍍鋅鐵絲網（深 >1.5m 改用丁種）',
      formula: `工區臨車側及兩端總圍設長 ${fenceTotalLengthM}m ÷ 單片寬 ${fenceUnitWidthM}m`,
      baseQty: baseFencePanels,
      quantity: baseFencePanels,
      unit: '片',
      note:
        config.roadType === 'intersection'
          ? '交叉路口須避免圍籬遮擋視距，警示燈每隔 3.6m 設 1 處'
          : `須密合牢固連接並加註預定拆除日期；夜間警示燈 @${fenceLightSpacingM}m`,
      citation: '交工規範解說 C10.2 二(二) 圖 10.2.2–10.2.5',
    },
  ];

  if (baseWaterBarriers > 0) {
    bomItems.push({
      id: 'jersey-barriers',
      code: 'CH-05',
      category: '槽化導引',
      name: '灌水式活動隔（護）欄',
      spec: '單／雙面 PE 塑膠一體成型，長 ≥100cm（常用 150cm）、高 ≥70cm、底寬 ≥50–60cm、厚 ≥0.4cm',
      formula: `工作區長度 ${Wz}m ÷ 1.5m + 端點保護 2 座`,
      baseQty: baseWaterBarriers,
      quantity: baseWaterBarriers,
      unit: '座',
      note: '現場使用時內部須灌滿水並串聯連結，貼設反光材料與導標',
      citation: '交工規範解說 C10.2 二(七)',
    });
  }

  if (needsPedestrianBoard) {
    const boardCount = Math.max(2, Math.ceil(Wz / 10));
    bomItems.push({
      id: 'pedestrian-board',
      code: 'CH-06',
      category: '槽化導引',
      name: '防滑行人踏板（窄道臨時人行通路）',
      spec: '寬 ≥120–150cm 止滑鋼板或木踏板（含兩側扶手／護欄，順接無高差）',
      formula: `8m 以下巷道單側施工，依出入口與騎樓銜接配置 ${boardCount} 組`,
      baseQty: boardCount,
      quantity: boardCount,
      unit: '組',
      note: '維持行人及輪椅至少 1.5m 無障礙淨寬通路',
      citation: '交工規範解說 C10.2 範例(14) · C3.5.8(3)C',
    });
  }

  bomItems.push(
    {
      id: 'sign-far',
      code: 'SG-01',
      category: '標誌牌面',
      name:
        config.roadType === 'four_plus_lane'
          ? isInner
            ? '左道封閉預告標誌「施11／施2」'
            : '右道封閉預告標誌「施8／施2」'
          : '道路施工預告標誌「施2／施3」',
      spec: `${signSizeSpec}，附「前方 ${advanceSignFarM}m」距離附牌`,
      formula: `${approachCount} 進場方向 × 1 面（設於漸變段上游 ${advanceSignFarM}m，符合市區街廓前置警示）`,
      baseQty: baseFarSigns,
      quantity: baseFarSigns,
      unit: '面',
      note: '豎立於行車右側，牌緣距路緣 50–200cm、高 120–210cm，人行道留 1.5m 淨寬',
      citation: '設置規則 §16、§18、§142 · 交工規範解說表 10.2.1',
    },
    {
      id: 'sign-near',
      code: 'SG-02',
      category: '標誌牌面',
      name:
        config.roadType === 'single_narrow'
          ? '道路施工／禁止轉向標誌「施3／禁17」'
          : config.roadType === 'two_lane' && !effectiveMedian
            ? '單線行車標誌「施20」'
            : config.roadType === 'four_plus_lane'
              ? isInner
                ? '左道封閉標誌「施12」＋車道縮減「警9」'
                : '右道封閉標誌「施9」＋車道縮減「警8」'
              : '道路施工標誌「施3」（多向路口預告）',
      spec: `${signSizeSpec}（併同警8/警9 三角形邊長 90cm 警告標誌）`,
      formula: `${baseNearSigns} 面（設於漸變段上游 ${advanceSignNearM}m ≥ 安全停車視距 D=${stoppingSightDistanceM}m）`,
      baseQty: baseNearSigns,
      quantity: baseNearSigns,
      unit: '面',
      note: `嚴格滿足設置規則 §23 規定不得少於安全停車視距 ${stoppingSightDistanceM}m`,
      citation: '設置規則 §23、§24、§28、§142 · 設置參考指引表 3.4-1',
    },
    {
      id: 'sign-speed',
      code: 'SG-03',
      category: '標誌牌面',
      name: `最高速限標誌「限5」（工區 ${tempSpeedLimitKmh} km/h ＋ 下游恢復 ${V} km/h）`,
      spec: '圓形標準型直徑 65cm 白底紅邊黑字（紅邊寬 10cm），速限為 5 之倍數',
      formula: `上游減速 ${baseSpeedSigns - 1} 面（降速 ${V - tempSpeedLimitKmh} km/h ≤ 20 km/h 規定）＋ 下游恢復原速限 1 面`,
      baseQty: baseSpeedSigns,
      quantity: baseSpeedSigns,
      unit: '面',
      note: '相鄰兩最高速限標誌差值不得大於 20 km/h，過工區後應設恢復速限標誌',
      citation: '設置規則 §57、§85 · 交工規範解說 C10.2(四)4(3)',
    },
    {
      id: 'notice-board',
      code: 'SG-04',
      category: '標誌牌面',
      name: '工程告示牌（活動型／固定型）',
      spec: '橙色底黑色正楷字體（固定型高 >1m、寬 >1.5m、H:L=2:3；載明工程名、主辦單位、承包商、工期與電話）',
      formula: '工區上游顯眼處設置 1 面（封閉繞道時另於兩端路口增設繞道告示牌）',
      baseQty: baseNoticeBoard,
      quantity: baseNoticeBoard,
      unit: '面',
      note: '須清楚標示工程名稱、開工日期、施工天數及緊急聯絡電話',
      citation: '設置規則 §137、§142 第 3 項 · 交工規範解說 C10.2 二(十四)',
    }
  );

  if (baseArrowBoard > 0) {
    bomItems.push({
      id: 'arrow-board',
      code: 'LT-01',
      category: '警示照明',
      name: '預告警示箭頭標誌（LED 閃光箭頭板）',
      spec: '150×75cm 高亮度遞亮式 LED 箭頭板（可 180° 變向，附蓄電池或太陽能組）',
      formula:
        config.roadType === 'intersection'
          ? '路口主幹道及轉角導引共 2 組'
          : '設於前漸變段末端／緩衝段前端正對車流 1 組',
      baseQty: baseArrowBoard,
      quantity: baseArrowBoard,
      unit: '組',
      note: '強化高車速或夜間路段車道縮減導向辨識度，注意防眩調光',
      citation: '交工規範解說 C10.2 二(十一) 圖 10.2.20–10.2.21',
    });
  }

  bomItems.push({
    id: 'warning-lights-flash',
    code: 'LT-02',
    category: '警示照明',
    name: '施工警告燈號－閃光燈號（黃／紅色）',
    spec: '單／雙面 LED 閃光燈，頻率 55–75 次/分、光度 20–40 燭光，安裝高 120cm',
    formula: isNight
      ? `拒馬雙側(${baseBarricades * 2}) + 標誌(${baseNearSigns}) + 圍籬夜間紅燈(${fenceLightsCount}，@${fenceLightSpacingM}m)`
      : `拒馬頂部與起迄點輔助警示共 ${baseFlashingLights} 盞`,
    baseQty: baseFlashingLights,
    quantity: applySpare(baseFlashingLights, config.spareRatio),
    unit: '盞',
    note: '專用於施工地段起迄點、拒馬、圍籬及特別危險處所',
    citation: '設置規則 §144 · 交工規範解說表 10.2.3、圖 10.2.2–10.2.4',
  });

  if (baseSteadyLights > 0) {
    bomItems.push({
      id: 'warning-lights-steady',
      code: 'LT-03',
      category: '警示照明',
      name: '施工警告燈號－定光燈號（車流導向用）',
      spec: '黃色定光燈號，光度 5–10 燭光，附於漸變段及工區槽化設施上',
      formula: `夜間導向強化：每 2 支交通錐配置 1 盞（共 ${baseSteadyLights} 盞）`,
      baseQty: baseSteadyLights,
      quantity: applySpare(baseSteadyLights, config.spareRatio),
      unit: '盞',
      note: '依設置規則 §144 區分功能，定光燈號專用於夜間導向車輛行駛',
      citation: '設置規則 §144 · 交工規範解說表 10.2.3',
    });
  }

  if (baseFloodlights > 0) {
    bomItems.push({
      id: 'floodlights',
      code: 'LT-04',
      category: '警示照明',
      name: '夜間工區防眩光照明燈組',
      spec: '色溫 4,000K–5,500K LED 照明燈架（標誌照度 300–500 Lux，附防眩遮光屏蔽）',
      formula: `工作區段 ${Wz}m ÷ 15m（最少 2 組），標誌夜間能見距離須 ≥150m`,
      baseQty: baseFloodlights,
      quantity: baseFloodlights,
      unit: '組',
      note: '光源須設屏蔽避免對駕駛人造成眩光（行人穿越道處垂直照度 ≥40 Lux）',
      citation: '交工規範 7.3.2 · 交工規範解說 C7.3.2、C7.3.4、C10.2(四)1',
    });
  }

  if (baseFlaggers > 0) {
    bomItems.push({
      id: 'flaggers',
      code: 'SF-01',
      category: '人員防護',
      name: '臨時指揮勤務人員（交通旗手）',
      spec: isNight
        ? '安全帽、反光背心、紅色閃爍型電指揮棒、哨子與無線電'
        : '安全帽、反光背心、指揮紅旗（旗面 46–60cm、桿長 80–120cm）與無線電',
      formula:
        config.roadType === 'intersection'
          ? '路口主／支線進場端共配置 2 名指揮人員'
          : '工區前後兩端各 1 名執行單線雙向交通管制（必要時輔以活動號誌）',
      baseQty: baseFlaggers,
      quantity: baseFlaggers,
      unit: '名',
      note: '站立於前漸變段前端約 20–50m 安全處；佈設與撤除設施時退至 80–100m 警告來車',
      citation: '設置規則 §145 · 交工規範解說 C10.2 二(十三)',
    });
  }

  // ================= ITEMIZED STATUTORY COMPLIANCE REPORT =================
  const regulations: RegulationNote[] = [
    {
      code: 'C10.2(三)2–3',
      sourceDoc: '交工規範解說',
      title: '五區段管制與漸變段／緩衝段／後漸變段法定公式',
      detail: `${formulaNote}；${bufferFormulaNote}；市區後漸變段依表 10.2.2 採 ${terminationLengthM}m。佈設應「順行車方向推進」，撤除應「反順序為之」（C10.2(二)1）。`,
      priority: 'mandatory',
    },
    {
      code: '§23·§24·§142',
      sourceDoc: '設置規則',
      title: '施工標誌前置距離不得少於安全停車視距 D',
      detail: `速限 ${V} km/h 之安全停車視距 D = ${stoppingSightDistanceM}m（設置規則 §24、設置參考指引表 3.4-1），近端施工標誌設於 ${advanceSignNearM}m、遠端設於 ${advanceSignFarM}m；牌面採橙色（色樣第 64 號）反光菱形，側距 50–200cm、高 120–210cm（§18）。`,
      priority: 'mandatory',
    },
    {
      code: '§139–§141',
      sourceDoc: '設置規則',
      title: '拒馬橙白反光斜紋與交通錐高度規格',
      detail: `活動型拒馬須長 120cm、高 ≥120cm，底條橙白 45° 斜紋配合封閉方向導引（§140）；交通錐本案採 ≥${coneMinHeightCm}cm（夜間或明顯指引強制 ≥70cm 並於上端加裝銀白反光材料或導標，§141）。`,
      priority: 'mandatory',
    },
    {
      code: 'C10.2(四)4(3)',
      sourceDoc: '交工規範解說',
      title: '工區速限遞減上限 ≤20 km/h 與收工撤除',
      detail: `相鄰兩最高速限標誌（限5）速限差值不得大於 20 km/h（本案由 ${V} 降至 ${tempSpeedLimitKmh} km/h，為 5 之倍數，§85），工區下游須設「恢復該路段最高速限」標誌；施工前須俟設施裝設完成始得動工（§145 第 2 項）。`,
      priority: 'mandatory',
    },
  ];

  if (effectiveMedian) {
    regulations.push({
      code: '§64·§165·圖2.4-8',
      sourceDoc: '設置規則 / 參考指引',
      title: '實體中央分隔島段雙側標誌與島頭防護',
      detail:
        '中央分隔島兩側單黃實線與分向島間隔至少 10cm 且不包覆島頭（§165），島頭須維持「靠右行駛（遵18）」及「危險標記第三類（危3）」可見度（§64、參考指引 2.4.4）。封閉內側車道時得於分隔島對稱加設施工標誌（範例 7）。',
      priority: 'mandatory',
    });
  } else if (config.roadType === 'two_lane') {
    regulations.push({
      code: '§145·§197·§227',
      sourceDoc: '設置規則',
      title: '無分隔島雙車道單線雙向管制規定',
      detail:
        '依《交工規範解說》範例(1)，須於雙向均設道路施工(施2/施3)與單線行車(施20)標誌，兩端派駐旗手；如施工期較長或視距不良（範例 2），得依 §197 及 §227 設置紅綠兩色臨時活動號誌（最長不超過 3 個月），兩向轉向時須留足全紅清道時間（§231）。',
      priority: 'mandatory',
    });
  }

  if (config.roadType === 'intersection') {
    regulations.push({
      code: '§170·§185·§201',
      sourceDoc: '設置規則 / 參考指引',
      title: '交叉路口號誌可視距離、行穿線與視距三角保護',
      detail: `圍籬採上部鍍鋅鐵絲網之「甲種圍籬」避免遮蔽視線；嚴禁遮擋上游號誌 2 燈面辨認距離 D0 = ${signalRecognitionDistanceM}m（§201:2、表 3.4-6）及停止線上游 10m 視距三角淨空（參考指引 2.1.3）。停止線與枕木紋行穿線保持 2–3m 淨距（§170），並保留 ≥1.5m 無障礙行人淨寬（C3.5.8）。`,
      priority: 'mandatory',
    });
  }

  if (config.roadType === 'single_narrow') {
    regulations.push({
      code: '範例(14)·C3.5.8',
      sourceDoc: '交工規範解說',
      title: '8 公尺以下窄道單側施工與行人踏板規定',
      detail:
        '未劃設車道線或分向線之窄道法定速限不得超過 30 km/h（道安規則 §93）；依範例(14) 須設置拒1/拒2、施3/施6、禁轉標誌，並「鋪設行人踏板」確保人行安全；標誌桿件設於人行道時須保留 1.5m 以上輪椅通行淨寬。',
      priority: 'mandatory',
    });
  }

  if (isNight) {
    regulations.push({
      code: '§144·C7.3.2',
      sourceDoc: '設置規則 / 交工規範解說',
      title: '夜間閃光／定光分流警示與防眩照明基準',
      detail: `夜間施工強制配置閃光燈號（55–75次/分、20–40燭光）於起迄點與拒馬、定光燈號（5–10燭光）用於導向（§144）；圍籬警示燈依型式每 ${fenceLightSpacingM}m 設 1 處；外部照明須具防眩屏蔽，標誌照度 300–500 Lux、色溫 4,000K–5,500K、夜間能見距 ≥150m（7.3.2）。`,
      priority: 'mandatory',
    });
  }

  const medianText = meta.supportsMedian
    ? effectiveMedian
      ? '有實體中央分隔島'
      : '無分隔島'
    : '無分隔島（≤8m 窄道）';

  return {
    distances,
    bomItems,
    regulations,
    summaryLabel: `${meta.shortLabel} · ${medianText} · 速限 ${V} km/h · 工區 ${Wz}m · ${isNight ? '夜間模式' : '日間模式'}`,
    requiresFlaggers,
    requiresArrowBoard,
    barricadeSignCode,
    laneClosureSignCode,
    fenceTypeLabel,
  };
}
