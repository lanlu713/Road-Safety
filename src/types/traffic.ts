export type RoadType =
  | 'single_narrow'
  | 'two_lane'
  | 'four_plus_lane'
  | 'intersection';

export type OccupiedLane = 'outer' | 'inner' | 'corner';

export type TimeMode = 'day' | 'night';

export type SpeedLimit = 30 | 40 | 50 | 60;

export type BomCategory = '槽化導引' | '標誌牌面' | '警示照明' | '人員防護';

export interface RoadConfig {
  projectName: string;
  roadSection: string;
  roadType: RoadType;
  hasMedian: boolean;
  speedLimit: SpeedLimit;
  workZoneLength: number; // meters (10 - 100)
  occupiedLane: OccupiedLane;
  timeMode: TimeMode;
  spareRatio: number; // 0, 10, 15 (%)
}

export interface DistanceMetrics {
  laneWidthM: number;
  stoppingSightDistanceM: number; // 設置規則 §24 / 參考指引表 3.4-1
  signalRecognitionDistanceM: number; // 設置規則 §201:2 / 規範解說表 5.6.1
  urbanTaperRatio: string; // 參考指引表 2.1-1
  advanceSignFarM: number;
  advanceSignNearM: number;
  taperLengthM: number; // C10.2 (三) 2: L = Wd * V^2 / 150
  bufferLengthM: number; // C10.2 (三) 3: L = 0.4 * V
  workZoneLengthM: number;
  terminationLengthM: number; // C10.2 表 10.2.2: 市區道路 15m
  totalControlLengthM: number;
  coneSpacingTaperM: number;
  coneSpacingWorkM: number;
  tempSpeedLimitKmh: number; // C10.2 (四) 4(3): 相鄰速限差 <= 20 km/h
  formulaNote: string;
  bufferFormulaNote: string;
  scenarioRef: string; // 對照設置規則 §145 及交工規範解說 C10.2 範例編號
}

export interface BomItem {
  id: string;
  code: string;
  category: BomCategory;
  name: string;
  spec: string;
  formula: string;
  baseQty: number;
  quantity: number;
  unit: string;
  note: string;
  citation: string; // 法規條文出處
}

export interface RegulationNote {
  code: string;
  sourceDoc: string; // 來源文件簡稱
  title: string;
  detail: string;
  priority: 'mandatory' | 'recommended';
}

export interface LayoutResult {
  distances: DistanceMetrics;
  bomItems: BomItem[];
  regulations: RegulationNote[];
  summaryLabel: string;
  requiresFlaggers: boolean;
  requiresArrowBoard: boolean;
  barricadeSignCode: string; // 拒6 / 拒7 / 拒1
  laneClosureSignCode: string; // 施9 / 施12 / 施20 / 施3
  fenceTypeLabel: string; // 甲種圍籬 / 乙種圍籬 / 丙種圍籬
}

export interface HazardPoint {
  x: number; // 0 - 100 percent from left
  y: number; // 0 - 100 percent from top
  title: string;
  severity: 'high' | 'medium' | 'low';
  advice: string;
}

export interface CitedRegulationItem {
  source: string;
  article: string;
  reason: string;
}

export interface RoadAnalysisResult {
  detectedRoadType: RoadType;
  detectedHasMedian: boolean;
  estimatedSpeedLimit: SpeedLimit;
  roadSummary: string;
  hazards: HazardPoint[];
  placementRecommendations: string[];
  citedRegulations: CitedRegulationItem[];
}
