import React, { useRef, useState } from 'react';
import {
  Camera,
  Check,
  Download,
  AlertTriangle,
  Upload,
} from 'lucide-react';
import type {
  LayoutResult,
  RoadAnalysisResult,
  RoadConfig,
} from '../types/traffic.ts';
import { ROAD_TYPE_META } from '../utils/trafficEngine.ts';
import {
  downloadPngFromSvgElement,
  downloadSvgElement,
} from '../utils/exportHelpers.ts';

interface AiSchematicViewProps {
  config: RoadConfig;
  layout: LayoutResult;
  photoDataUrl: string | null;
  analyzing: boolean;
  analysisError: string | null;
  analysis: RoadAnalysisResult | null;
  onTriggerUpload: () => void;
  onApplyAiRecommendation: () => void;
  perspectiveSvgRefExternal?: React.RefObject<SVGSVGElement | null>;
}

export const AiSchematicView: React.FC<AiSchematicViewProps> = ({
  config,
  layout,
  photoDataUrl,
  analyzing,
  analysisError,
  analysis,
  onTriggerUpload,
  onApplyAiRecommendation,
  perspectiveSvgRefExternal,
}) => {
  const internalSvgRef = useRef<SVGSVGElement | null>(null);
  const perspectiveSvgRef = perspectiveSvgRefExternal ?? internalSvgRef;
  const [selectedHazardIdx, setSelectedHazardIdx] = useState<number | null>(0);
  const [exportingPng, setExportingPng] = useState(false);

  const meta = ROAD_TYPE_META[config.roadType];
  const hasMedian = meta.supportsMedian && config.hasMedian;
  const isNight = config.timeMode === 'night';
  const { distances } = layout;

  const matchesAi =
    analysis !== null &&
    config.roadType === analysis.detectedRoadType &&
    config.hasMedian ===
      (ROAD_TYPE_META[analysis.detectedRoadType].supportsMedian
        ? analysis.detectedHasMedian
        : false) &&
    config.speedLimit === analysis.estimatedSpeedLimit;

  const handleExportPerspectivePng = async () => {
    setExportingPng(true);
    try {
      await downloadPngFromSvgElement(
        perspectiveSvgRef.current,
        `立體透視示意圖_${meta.shortLabel}_${new Date().toISOString().slice(0, 10)}.png`,
        2
      );
    } finally {
      setExportingPng(false);
    }
  };

  // Perspective cone positions (interpolated in projective 3D space)
  const perspectiveCones = [
    { t: 0.12, laneOffset: 0.94 },
    { t: 0.24, laneOffset: 0.80 },
    { t: 0.36, laneOffset: 0.65 },
    { t: 0.48, laneOffset: 0.50 },
    { t: 0.58, laneOffset: 0.45 },
    { t: 0.68, laneOffset: 0.45 },
    { t: 0.77, laneOffset: 0.45 },
    { t: 0.85, laneOffset: 0.45 },
  ];

  const horizonY = 178;
  const vpX = 400; // Vanishing point X in 800x480 viewBox
  const bottomY = 480;
  const roadHalfBottom =
    config.roadType === 'single_narrow'
      ? 230
      : config.roadType === 'four_plus_lane'
        ? 375
        : 310;
  const roadHalfHorizon =
    config.roadType === 'single_narrow'
      ? 34
      : config.roadType === 'four_plus_lane'
        ? 70
        : 52;

  const projectPoint = (t: number, normalizedX: number) => {
    // Non-linear perspective depth factor
    const depth = Math.pow(t, 0.78);
    const y = bottomY - depth * (bottomY - horizonY);
    const halfW = roadHalfBottom - depth * (roadHalfBottom - roadHalfHorizon);
    const x = vpX + normalizedX * halfW;
    const scale = Math.max(0.24, 1 - depth * 0.78);
    return { x, y, scale };
  };

  const severityLabel = (sev: 'high' | 'medium' | 'low') => {
    if (sev === 'high') return { text: '高風險', color: 'text-red-700' };
    if (sev === 'medium') return { text: '中度注意', color: 'text-amber-700' };
    return { text: '一般提醒', color: 'text-slate-600' };
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
      {/* LEFT PANEL (Desktop) / BOTTOM PANEL (Mobile): Original Site Photo + AI Risk Overlay */}
      <section className="order-2 xl:order-1 bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              現場照片與 AI 路況標註
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              保留原照片不改圖，以標記點呈現 AI 判讀之現場風險與佈放建議
            </p>
          </div>
          <div className="no-print flex items-center gap-2">
            <button
              type="button"
              onClick={onTriggerUpload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {photoDataUrl ? '更換照片' : '上傳照片'}
            </button>
          </div>
        </div>

        <div className="p-4">
          {!photoDataUrl ? (
            <div className="flex flex-col items-center justify-center text-center py-12 px-6 border border-dashed border-slate-300 rounded-md bg-slate-50/70">
              <Camera className="w-9 h-9 text-slate-400 mb-3" />
              <p className="text-sm font-medium text-slate-800">
                尚未上傳現場道路照片
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm">
                上傳照片後，系統將以 AI 模型分析車道數、分隔島與視距風險，並在原圖上標註注意事項。
              </p>
              <button
                type="button"
                onClick={onTriggerUpload}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded hover:bg-slate-800 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                選擇或拍攝道路照片
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Photo Container with Interactive AI Callout Pins */}
              <div className="relative rounded-md overflow-hidden border border-slate-200 bg-slate-900 aspect-[16/10]">
                <img
                  src={photoDataUrl}
                  alt="上傳之市區施工現場道路照片"
                  className="w-full h-full object-cover"
                />
                {/* Subtle bottom scrim for photo caption */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-slate-950/75 via-slate-950/30 to-transparent" />
                <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-xs text-slate-100">
                  <span>現場原圖預覽</span>
                  {analysis && (
                    <span className="font-mono tabular-nums">
                      AI 辨識：{ROAD_TYPE_META[analysis.detectedRoadType].shortLabel} ·{' '}
                      {analysis.detectedHasMedian ? '有分隔島' : '無分隔島'} ·{' '}
                      {analysis.estimatedSpeedLimit} km/h
                    </span>
                  )}
                </div>

                {/* AI Hazard Pins */}
                {analysis?.hazards.map((h, idx) => {
                  const isActive = selectedHazardIdx === idx;
                  const pinBg =
                    h.severity === 'high'
                      ? 'bg-red-600 border-white'
                      : h.severity === 'medium'
                        ? 'bg-orange-600 border-white'
                        : 'bg-slate-800 border-white';
                  return (
                    <button
                      key={`pin-${idx}`}
                      type="button"
                      onClick={() => setSelectedHazardIdx(idx)}
                      style={{ left: `${h.x}%`, top: `${h.y}%` }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full border-2 text-white text-xs font-mono font-bold flex items-center justify-center shadow-md transition-transform cursor-pointer ${pinBg} ${
                        isActive ? 'scale-125 ring-4 ring-orange-400/50 z-20' : 'hover:scale-110 z-10'
                      }`}
                      title={`${idx + 1}. ${h.title}`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              {/* Loading Skeleton */}
              {analyzing && (
                <div className="p-4 border border-slate-200 rounded-md bg-slate-50 space-y-2.5 animate-pulse">
                  <div className="h-4 bg-slate-200 rounded w-1/3" />
                  <div className="h-3 bg-slate-200 rounded w-full" />
                  <div className="h-3 bg-slate-200 rounded w-5/6" />
                </div>
              )}

              {/* Real API Error Display */}
              {analysisError && !analyzing && (
                <div className="p-3.5 border border-red-200 bg-red-50 rounded-md text-xs text-red-800 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p className="font-semibold">AI 路況分析未能完成</p>
                    <p className="mt-0.5 text-red-700">{analysisError}</p>
                  </div>
                </div>
              )}

              {/* Structured AI Result Panel */}
              {analysis && !analyzing && (
                <div className="space-y-4">
                  {/* Summary & 1-click Apply */}
                  <div className="p-3.5 border border-slate-200 rounded-md bg-slate-50/70">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-semibold text-slate-900">
                        AI 現場路況判讀摘要
                      </span>
                      <button
                        type="button"
                        onClick={onApplyAiRecommendation}
                        disabled={matchesAi}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          matchesAi
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 cursor-default'
                            : 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        {matchesAi ? '已套用 AI 建議參數' : '一鍵套用 AI 建議路型'}
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-700">
                      {analysis.roadSummary}
                    </p>
                  </div>

                  {/* Interactive Hazard Callouts List */}
                  {analysis.hazards.length > 0 && (
                    <div>
                      <h3 className="text-xs font-semibold text-slate-700 mb-2">
                        原圖標註風險點（點選對應照片編號）
                      </h3>
                      <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                        {analysis.hazards.map((h, idx) => {
                          const sev = severityLabel(h.severity);
                          const active = selectedHazardIdx === idx;
                          return (
                            <button
                              key={`hazard-row-${idx}`}
                              type="button"
                              onClick={() => setSelectedHazardIdx(idx)}
                              className={`w-full text-left px-3 py-2.5 flex items-start gap-2.5 transition-colors cursor-pointer ${
                                active ? 'bg-orange-50/70' : 'bg-white hover:bg-slate-50'
                              }`}
                            >
                              <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[11px] font-mono font-semibold flex items-center justify-center shrink-0 mt-0.5">
                                {idx + 1}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 text-xs">
                                  <span className="font-semibold text-slate-900">
                                    {h.title}
                                  </span>
                                  <span className="text-slate-300" aria-hidden="true">·</span>
                                  <span className={`font-medium ${sev.color}`}>
                                    {sev.text}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                                  {h.advice}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Actionable Recommendations */}
                  {analysis.placementRecommendations.length > 0 && (
                    <div>
                      <h3 className="text-xs font-semibold text-slate-700 mb-1.5">
                        現場安全設施佈放強化建議
                      </h3>
                      <ul className="space-y-1.5 text-xs text-slate-700">
                        {analysis.placementRecommendations.map((rec, i) => (
                          <li key={`rec-${i}`} className="flex items-start gap-2">
                            <span className="font-mono text-orange-600 font-semibold">
                              0{i + 1}.
                            </span>
                            <span className="leading-relaxed">{rec}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* AI Cited Legal References from the 4 Attached Documents */}
                  {analysis.citedRegulations && analysis.citedRegulations.length > 0 && (
                    <div className="pt-3 border-t border-slate-200">
                      <h3 className="text-xs font-semibold text-slate-700 mb-2">
                        本次 AI 判讀引用法規出處
                      </h3>
                      <div className="divide-y divide-slate-200 border border-slate-200 rounded-md bg-slate-50/60">
                        {analysis.citedRegulations.map((cite, idx) => (
                          <div key={`cite-${idx}`} className="px-3 py-2 text-xs">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-semibold text-slate-900">
                                {cite.source}
                              </span>
                              <span className="text-slate-300" aria-hidden="true">·</span>
                              <span className="font-mono font-semibold text-orange-700">
                                {cite.article}
                              </span>
                            </div>
                            {cite.reason && (
                              <p className="text-slate-600 mt-0.5 leading-relaxed">
                                {cite.reason}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* RIGHT PANEL (Desktop) / TOP PANEL (Mobile): Pure-Code Dynamic Driver's-Eye 3D Perspective Schematic SVG */}
      <section className="order-1 xl:order-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              動態立體透視示意圖（用路人進場視角）
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              即時反映路型、分隔島、漸變段斜排與{isNight ? '夜間警示照明' : '日間警示配置'}
            </p>
          </div>
          <div className="no-print flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadSvgElement(
                  perspectiveSvgRef.current,
                  `透視示意圖_${meta.shortLabel}.svg`
                )
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              SVG
            </button>
            <button
              type="button"
              onClick={handleExportPerspectivePng}
              disabled={exportingPng}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded hover:bg-slate-800 whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {exportingPng ? '匯出中' : 'PNG'}
            </button>
          </div>
        </div>

        <div className="p-4">
          <svg
            ref={perspectiveSvgRef}
            viewBox="0 0 800 480"
            className="w-full h-auto block rounded-md border border-slate-200"
            role="img"
            aria-label={`駕駛進場視角立體透視安全設施示意圖：${layout.summaryLabel}`}
          >
            <defs>
              <linearGradient id="skyDay" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#DBEAFE" />
                <stop offset="100%" stopColor="#F8FAFC" />
              </linearGradient>
              <linearGradient id="skyNight" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#020617" />
                <stop offset="100%" stopColor="#1E293B" />
              </linearGradient>
              <linearGradient id="asphaltGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={isNight ? '#1E293B' : '#475569'} />
                <stop offset="100%" stopColor={isNight ? '#0F172A' : '#334155'} />
              </linearGradient>
              {/* §140 Orange-White 45° reflective barricade stripes */}
              <pattern
                id="pHazard"
                width="10"
                height="10"
                patternTransform="rotate(45 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <rect width="10" height="10" fill="#FFFFFF" />
                <rect width="5" height="10" fill="#EA580C" />
              </pattern>
              <filter id="pGlow" x="-60%" y="-60%" width="220%" height="220%">
                <feGaussianBlur stdDeviation="4" result="b" />
                <feMerge>
                  <feMergeNode in="b" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Sky Backdrop */}
            <rect
              x="0"
              y="0"
              width="800"
              height={horizonY}
              fill={isNight ? 'url(#skyNight)' : 'url(#skyDay)'}
            />

            {/* Subtle Urban Skyline Silhouettes */}
            <g fill={isNight ? '#0F172A' : '#CBD5E1'} opacity={isNight ? '0.95' : '0.75'}>
              <rect x="20" y="95" width="75" height={horizonY - 95} />
              <rect x="108" y="118" width="60" height={horizonY - 118} />
              <rect x="180" y="132" width="52" height={horizonY - 132} />
              <rect x="570" y="120" width="65" height={horizonY - 120} />
              <rect x="648" y="88" width="84" height={horizonY - 88} />
              <rect x="742" y="112" width="58" height={horizonY - 112} />
            </g>

            {/* Ground / Sidewalk Plane */}
            <rect
              x="0"
              y={horizonY}
              width="800"
              height={480 - horizonY}
              fill={isNight ? '#1E293B' : '#E2E8F0'}
            />

            {/* Perspective Asphalt Road Trapezoid */}
            <polygon
              points={`${vpX - roadHalfHorizon},${horizonY} ${vpX + roadHalfHorizon},${horizonY} ${vpX + roadHalfBottom},${bottomY} ${vpX - roadHalfBottom},${bottomY}`}
              fill="url(#asphaltGrad)"
            />

            {/* Outer Road Curbs / White Edge Lines */}
            <line
              x1={vpX - roadHalfHorizon + 3}
              y1={horizonY}
              x2={vpX - roadHalfBottom + 10}
              y2={bottomY}
              stroke="#F8FAFC"
              strokeWidth="2.5"
              opacity="0.85"
            />
            <line
              x1={vpX + roadHalfHorizon - 3}
              y1={horizonY}
              x2={vpX + roadHalfBottom - 10}
              y2={bottomY}
              stroke="#F8FAFC"
              strokeWidth="2.5"
              opacity="0.85"
            />

            {/* Centerline / Raised 3D Median Island */}
            {config.roadType !== 'single_narrow' && (
              hasMedian ? (
                <g>
                  {/* 3D Perspective Raised Median Curbed Island */}
                  <polygon
                    points={`${vpX - 4},${horizonY} ${vpX + 4},${horizonY} ${vpX + 26},${bottomY} ${vpX - 26},${bottomY}`}
                    fill={isNight ? '#475569' : '#CBD5E1'}
                    stroke="#FACC15"
                    strokeWidth="2"
                  />
                  {/* Median top surface highlight */}
                  <polygon
                    points={`${vpX - 2},${horizonY} ${vpX + 2},${horizonY} ${vpX + 16},${bottomY} ${vpX - 16},${bottomY}`}
                    fill={isNight ? '#334155' : '#94A3B8'}
                  />
                  {/* Median reflector posts */}
                  {[0.2, 0.45, 0.72].map((t, i) => {
                    const p = projectPoint(t, 0);
                    return (
                      <rect
                        key={`med-post-${i}`}
                        x={p.x - 2 * p.scale}
                        y={p.y - 26 * p.scale}
                        width={4 * p.scale}
                        height={26 * p.scale}
                        fill="#FACC15"
                      />
                    );
                  })}
                </g>
              ) : (
                <g>
                  <line x1={vpX - 1.5} y1={horizonY} x2={vpX - 5} y2={bottomY} stroke="#FACC15" strokeWidth="2.5" />
                  <line x1={vpX + 1.5} y1={horizonY} x2={vpX + 5} y2={bottomY} stroke="#FACC15" strokeWidth="2.5" />
                </g>
              )
            )}

            {/* Dashed White Lane Dividers for 4+ Lane Arterial */}
            {config.roadType === 'four_plus_lane' && (
              <g>
                <line
                  x1={vpX - roadHalfHorizon * 0.5}
                  y1={horizonY}
                  x2={vpX - roadHalfBottom * 0.52}
                  y2={bottomY}
                  stroke="#F8FAFC"
                  strokeWidth="2.4"
                  strokeDasharray="18 16"
                  opacity="0.85"
                />
                <line
                  x1={vpX + roadHalfHorizon * 0.5}
                  y1={horizonY}
                  x2={vpX + roadHalfBottom * 0.52}
                  y2={bottomY}
                  stroke="#F8FAFC"
                  strokeWidth="2.4"
                  strokeDasharray="18 16"
                  opacity="0.85"
                />
              </g>
            )}

            {/* Intersection Perspective Crosswalk & Overhead Traffic Signal */}
            {config.roadType === 'intersection' && (
              <g>
                {/* Perspective zebra crosswalk bars */}
                {[-0.78, -0.52, -0.26, 0, 0.26, 0.52, 0.78].map((nx, idx) => {
                  const pNear = projectPoint(0.46, nx);
                  const pFar = projectPoint(0.55, nx);
                  return (
                    <polygon
                      key={`pxcw-${idx}`}
                      points={`${pNear.x - 14},${pNear.y} ${pNear.x + 14},${pNear.y} ${pFar.x + 11},${pFar.y} ${pFar.x - 11},${pFar.y}`}
                      fill="#F8FAFC"
                      opacity="0.85"
                    />
                  );
                })}
                {/* Overhead traffic light gantry */}
                <line x1="655" y1="310" x2="655" y2="85" stroke="#475569" strokeWidth="6" />
                <line x1="350" y1="95" x2="658" y2="95" stroke="#475569" strokeWidth="5" />
                <rect x="445" y="83" width="66" height="24" rx="4" fill="#0F172A" />
                <circle cx="460" cy="95" r="5" fill="#EF4444" />
                <circle cx="478" cy="95" r="5" fill="#F59E0B" />
                <circle cx="496" cy="95" r="5" fill="#22C55E" />
              </g>
            )}

            {/* Work Zone Enclosure Trapezoid on Right Side */}
            {(() => {
              const p1 = projectPoint(0.54, 0.45);
              const p2 = projectPoint(0.54, 0.96);
              const p3 = projectPoint(0.88, 0.96);
              const p4 = projectPoint(0.88, 0.45);
              return (
                <polygon
                  points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y} ${p4.x},${p4.y}`}
                  fill="#EA580C"
                  opacity="0.28"
                  stroke="#F97316"
                  strokeWidth="1.5"
                />
              );
            })()}

            {/* Nighttime Work Zone Floodlight Glow */}
            {isNight && (
              <ellipse
                cx="505"
                cy="255"
                rx="90"
                ry="38"
                fill="#FEF08A"
                opacity="0.16"
                filter="url(#pGlow)"
              />
            )}

            {/* 3D Barricade + LED Arrow Board inside Buffer Head */}
            {(() => {
              const pBar = projectPoint(0.54, 0.72);
              const bw = 96 * pBar.scale;
              const bh = 38 * pBar.scale;
              return (
                <g>
                  {/* Legs */}
                  <line x1={pBar.x - bw * 0.4} y1={pBar.y} x2={pBar.x - bw * 0.4} y2={pBar.y - bh * 1.15} stroke="#64748B" strokeWidth="3" />
                  <line x1={pBar.x + bw * 0.4} y1={pBar.y} x2={pBar.x + bw * 0.4} y2={pBar.y - bh * 1.15} stroke="#64748B" strokeWidth="3" />
                  {/* Striped Panel */}
                  <rect
                    x={pBar.x - bw / 2}
                    y={pBar.y - bh}
                    width={bw}
                    height={bh * 0.62}
                    fill="url(#pHazard)"
                    stroke="#0F172A"
                    strokeWidth="1.5"
                  />
                  {/* Flashing Amber Beacons on Barricade */}
                  <circle
                    cx={pBar.x - bw * 0.36}
                    cy={pBar.y - bh - 5}
                    r={5 * pBar.scale}
                    fill="#F59E0B"
                    filter={isNight ? 'url(#pGlow)' : undefined}
                  />
                  <circle
                    cx={pBar.x + bw * 0.36}
                    cy={pBar.y - bh - 5}
                    r={5 * pBar.scale}
                    fill="#F59E0B"
                    filter={isNight ? 'url(#pGlow)' : undefined}
                  />

                  {/* LED Flashing Arrow Board behind barricade */}
                  {layout.requiresArrowBoard && (
                    <g transform={`translate(${pBar.x + 4}, ${pBar.y - bh - 34})`}>
                      <rect
                        x="-34"
                        y="-20"
                        width="68"
                        height="34"
                        rx="3"
                        fill="#0F172A"
                        stroke="#F59E0B"
                        strokeWidth="2"
                        filter={isNight ? 'url(#pGlow)' : undefined}
                      />
                      {/* Left-pointing LED chevrons */}
                      <polyline
                        points="8,-11 -2,-3 8,5"
                        fill="none"
                        stroke="#FBBF24"
                        strokeWidth="3.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <polyline
                        points="-6,-11 -16,-3 -6,5"
                        fill="none"
                        stroke="#FBBF24"
                        strokeWidth="3.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <line x1="-16" y1="-3" x2="22" y2="-3" stroke="#FBBF24" strokeWidth="2.8" strokeLinecap="round" />
                    </g>
                  )}
                </g>
              );
            })()}

            {/* Perspective 3D Traffic Cones (Far to Near for correct depth sorting) */}
            {[...perspectiveCones].reverse().map((c, idx) => {
              const p = projectPoint(c.t, c.laneOffset);
              const coneH = 48 * p.scale;
              const coneW = 24 * p.scale;
              return (
                <g key={`pcone-${idx}`}>
                  {/* Weighted rubber base */}
                  <ellipse
                    cx={p.x}
                    cy={p.y}
                    rx={coneW * 0.72}
                    ry={coneW * 0.24}
                    fill="#0F172A"
                  />
                  {/* Orange cone body */}
                  <polygon
                    points={`${p.x - coneW / 2},${p.y} ${p.x + coneW / 2},${p.y} ${p.x + coneW * 0.14},${p.y - coneH} ${p.x - coneW * 0.14},${p.y - coneH}`}
                    fill="#EA580C"
                    stroke="#9A3412"
                    strokeWidth="0.9"
                  />
                  {/* White reflective collar bands */}
                  <polygon
                    points={`${p.x - coneW * 0.3},${p.y - coneH * 0.56} ${p.x + coneW * 0.3},${p.y - coneH * 0.56} ${p.x + coneW * 0.24},${p.y - coneH * 0.73} ${p.x - coneW * 0.24},${p.y - coneH * 0.73}`}
                    fill="#FFFFFF"
                  />
                  {isNight && idx % 2 === 0 && (
                    <circle
                      cx={p.x}
                      cy={p.y - coneH - 3}
                      r={Math.max(2.5, 4.5 * p.scale)}
                      fill="#FBBF24"
                      filter="url(#pGlow)"
                    />
                  )}
                </g>
              );
            })}

            {/* Foreground Right-Side Advance Construction Sign (施6 / 施3) */}
            <g transform="translate(715, 360)">
              <line x1="0" y1="0" x2="0" y2="82" stroke="#475569" strokeWidth="5" />
              <line x1="-18" y1="82" x2="18" y2="82" stroke="#334155" strokeWidth="5" strokeLinecap="round" />
              <polygon
                points="0,-44 44,0 0,44 -44,0"
                fill="#F97316"
                stroke="#0F172A"
                strokeWidth="3"
              />
              <polygon
                points="0,-36 36,0 0,36 -36,0"
                fill="none"
                stroke="#0F172A"
                strokeWidth="1.5"
              />
              <text x="0" y="-3" textAnchor="middle" fontSize="14" fontWeight="700" fill="#0F172A">
                前方施工
              </text>
              <text x="0" y="15" textAnchor="middle" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono, monospace" fill="#0F172A">
                {distances.advanceSignNearM}m
              </text>
            </g>

            {/* Left or Median Temp Speed Limit Sign */}
            <g transform="translate(92, 378)">
              <line x1="0" y1="0" x2="0" y2="66" stroke="#475569" strokeWidth="4" />
              <circle cx="0" cy="0" r="24" fill="#FFFFFF" stroke="#DC2626" strokeWidth="5.5" />
              <text x="0" y="6" textAnchor="middle" fontSize="18" fontWeight="700" fontFamily="JetBrains Mono, monospace" fill="#0F172A">
                {distances.tempSpeedLimitKmh}
              </text>
              <rect x="-30" y="28" width="60" height="16" rx="2" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1" />
              <text x="0" y="40" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#0F172A">
                施工減速
              </text>
            </g>

            {/* Top-Left Telemetry Overlay Strip (Clean Unboxed Technical Readout) */}
            <rect x="14" y="14" width="388" height="54" rx="4" fill="#0F172A" opacity="0.86" />
            <text x="26" y="34" fontSize="11.5" fontWeight="700" fill="#FFFFFF">
              {meta.shortLabel} · {hasMedian ? '含實體中央分隔島' : '無中央分隔島'} · {layout.barricadeSignCode}
            </text>
            <text x="26" y="54" fontSize="10.5" fontFamily="JetBrains Mono, Noto Sans TC, sans-serif" fill="#CBD5E1">
              視距 D={distances.stoppingSightDistanceM}m ｜ 漸變 L={distances.taperLengthM}m ｜ 緩衝 B={distances.bufferLengthM}m ｜ {isNight ? '夜間模式' : '日間模式'}
            </text>
          </svg>

          {/* Compact Key Metric Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-slate-200">
            <div>
              <p className="text-xs text-slate-500">安全停車視距 D (§24)</p>
              <p className="text-base font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                {distances.stoppingSightDistanceM} m
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">前漸變段 L (WdV²/150)</p>
              <p className="text-base font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                {distances.taperLengthM} m
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">緩衝段 B (0.4V)</p>
              <p className="text-base font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                {distances.bufferLengthM} m
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">工區管制總長</p>
              <p className="text-base font-mono tabular-nums font-semibold text-orange-600 mt-0.5">
                {distances.totalControlLengthM} m
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
