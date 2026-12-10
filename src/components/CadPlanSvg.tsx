import React, { useMemo, useRef, useState } from 'react';
import { Download, Layers, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import type { LayoutResult, RoadConfig } from '../types/traffic.ts';
import { ROAD_TYPE_META } from '../utils/trafficEngine.ts';
import {
  downloadPngFromSvgElement,
  downloadSvgElement,
} from '../utils/exportHelpers.ts';

interface CadPlanSvgProps {
  config: RoadConfig;
  layout: LayoutResult;
  highlightedCategory: string | null;
  onSelectCategory?: (category: string | null) => void;
  svgRefExternal?: React.RefObject<SVGSVGElement | null>;
}

interface Point {
  x: number;
  y: number;
}

export const CadPlanSvg: React.FC<CadPlanSvgProps> = ({
  config,
  layout,
  highlightedCategory,
  onSelectCategory,
  svgRefExternal,
}) => {
  const internalRef = useRef<SVGSVGElement | null>(null);
  const svgRef = svgRefExternal ?? internalRef;

  const [zoom, setZoom] = useState<number>(100);
  const [showDimensions, setShowDimensions] = useState<boolean>(true);
  const [showZones, setShowZones] = useState<boolean>(true);
  const [showLegend, setShowLegend] = useState<boolean>(true);
  const [exportingPng, setExportingPng] = useState<boolean>(false);

  const meta = ROAD_TYPE_META[config.roadType];
  const hasMedian = meta.supportsMedian && config.hasMedian;
  const isNight = config.timeMode === 'night';
  const { distances } = layout;

  // Geometry constants inside 1200 x 680 viewBox
  const W = 1200;
  const H = 680;

  // Horizontal layout anchors along road axis (Left -> Right = Traffic Flow Direction)
  const xStart = 70;
  const xFarSign = 135;
  const xNearSign = 250;
  const xSpeedSign = 320;
  const xTaperStart = 385;
  const xTaperEnd = 525;
  const xBufferEnd = 630;
  const xWorkEnd = 900;
  const xTermEnd = 1015;
  const xEnd = 1135;

  // Vertical road geometry based on roadType
  const roadGeom = useMemo(() => {
    if (config.roadType === 'single_narrow') {
      const roadTop = 265;
      const roadHeight = 120;
      const roadBottom = roadTop + roadHeight;
      const workTop = roadTop + 44;
      const workBottom = roadBottom - 8;
      return {
        roadTop,
        roadBottom,
        roadHeight,
        laneCount: 1,
        medianTop: 0,
        medianHeight: 0,
        workTop,
        workBottom,
        taperEdgeY: workTop,
        signY: roadBottom + 28,
        openLaneCenterY: roadTop + 26,
      };
    }

    if (config.roadType === 'two_lane') {
      const roadTop = 215;
      const laneH = 74;
      const medianH = hasMedian ? 26 : 0;
      const roadHeight = laneH * 2 + medianH;
      const roadBottom = roadTop + roadHeight;
      const medianTop = roadTop + laneH;
      const workTop = medianTop + medianH + 6;
      const workBottom = roadBottom - 6;
      return {
        roadTop,
        roadBottom,
        roadHeight,
        laneCount: 2,
        medianTop,
        medianHeight: medianH,
        workTop,
        workBottom,
        taperEdgeY: workTop,
        signY: roadBottom + 28,
        openLaneCenterY: roadTop + laneH / 2,
      };
    }

    if (config.roadType === 'four_plus_lane') {
      const roadTop = 165;
      const laneH = 56;
      const medianH = hasMedian ? 28 : 0;
      const roadHeight = laneH * 4 + medianH;
      const roadBottom = roadTop + roadHeight;
      const medianTop = roadTop + laneH * 2;
      const isInner = config.occupiedLane === 'inner';
      const workTop = isInner ? medianTop + medianH + 4 : roadBottom - laneH + 4;
      const workBottom = isInner ? medianTop + medianH + laneH - 4 : roadBottom - 4;
      const taperEdgeY = isInner ? workBottom : workTop;
      const openLaneCenterY = isInner
        ? roadBottom - laneH / 2
        : medianTop + medianH + laneH / 2;
      return {
        roadTop,
        roadBottom,
        roadHeight,
        laneCount: 4,
        medianTop,
        medianHeight: medianH,
        workTop,
        workBottom,
        taperEdgeY,
        signY: roadBottom + 28,
        openLaneCenterY,
      };
    }

    // intersection
    const roadTop = 200;
    const laneH = 60;
    const medianH = hasMedian ? 24 : 0;
    const roadHeight = laneH * 2 + medianH;
    const roadBottom = roadTop + roadHeight;
    const medianTop = roadTop + laneH;
    return {
      roadTop,
      roadBottom,
      roadHeight,
      laneCount: 2,
      medianTop,
      medianHeight: medianH,
      workTop: roadBottom - laneH + 6,
      workBottom: roadBottom + 48,
      taperEdgeY: roadBottom - laneH + 6,
      signY: roadBottom + 28,
      openLaneCenterY: roadTop + laneH / 2,
    };
  }, [config.roadType, config.occupiedLane, hasMedian]);

  // Compute cone positions dynamically for standard corridors
  const conePositions = useMemo((): Point[] => {
    const pts: Point[] = [];
    if (config.roadType === 'intersection') {
      // Approach taper into intersection corner work zone
      const ixLeft = 650;
      const cornerTop = roadGeom.roadBottom - 54;
      const cornerBottom = roadGeom.roadBottom + 50;
      const approachStart = 430;
      const taperCount = 7;
      for (let i = 0; i < taperCount; i++) {
        const t = i / (taperCount - 1);
        pts.push({
          x: approachStart + t * (ixLeft - 45 - approachStart),
          y: roadGeom.roadBottom - 6 - t * (roadGeom.roadBottom - 6 - cornerTop),
        });
      }
      // Corner perimeter around SE quadrant work zone
      const boxRight = 835;
      for (let x = ixLeft - 30; x <= boxRight; x += 28) {
        pts.push({ x, y: cornerTop });
      }
      for (let y = cornerTop + 26; y <= cornerBottom; y += 26) {
        pts.push({ x: boxRight, y });
      }
      for (let x = boxRight - 28; x >= ixLeft + 60; x -= 28) {
        pts.push({ x, y: cornerBottom });
      }
      return pts;
    }

    const isInnerFour =
      config.roadType === 'four_plus_lane' && config.occupiedLane === 'inner';
    const startEdgeY = isInnerFour
      ? roadGeom.medianTop + roadGeom.medianHeight + 4
      : roadGeom.roadBottom - 5;
    const targetEdgeY = isInnerFour ? roadGeom.workBottom + 2 : roadGeom.workTop - 2;

    // Taper cones
    const taperSteps = Math.max(5, Math.min(10, Math.round(distances.taperLengthM / distances.coneSpacingTaperM)));
    for (let i = 0; i <= taperSteps; i++) {
      const t = i / taperSteps;
      pts.push({
        x: xTaperStart + t * (xTaperEnd - xTaperStart),
        y: startEdgeY + t * (targetEdgeY - startEdgeY),
      });
    }

    // Buffer + Work Zone longitudinal cones
    const workSteps = Math.max(7, Math.min(14, Math.round((distances.bufferLengthM + distances.workZoneLengthM) / distances.coneSpacingWorkM)));
    for (let i = 1; i <= workSteps; i++) {
      const t = i / workSteps;
      pts.push({
        x: xTaperEnd + t * (xWorkEnd - xTaperEnd),
        y: targetEdgeY,
      });
    }

    // Termination taper cones
    const termSteps = 4;
    for (let i = 1; i <= termSteps; i++) {
      const t = i / termSteps;
      pts.push({
        x: xWorkEnd + t * (xTermEnd - xWorkEnd),
        y: targetEdgeY + t * (startEdgeY - targetEdgeY),
      });
    }

    return pts;
  }, [config.roadType, config.occupiedLane, distances, roadGeom]);

  const handleExportSvg = () => {
    downloadSvgElement(
      svgRef.current,
      `2D平面施工圖_${meta.shortLabel}_${new Date().toISOString().slice(0, 10)}.svg`
    );
  };

  const handleExportPng = async () => {
    setExportingPng(true);
    try {
      await downloadPngFromSvgElement(
        svgRef.current,
        `2D平面施工圖_${meta.shortLabel}_${new Date().toISOString().slice(0, 10)}.png`,
        2
      );
    } finally {
      setExportingPng(false);
    }
  };

  const renderDiamondSign = (
    cx: number,
    cy: number,
    code: string,
    subLabel: string,
    isSpeed = false,
    speedValue?: number
  ) => {
    const isDimmed = highlightedCategory && highlightedCategory !== '標誌牌面';
    return (
      <g
        opacity={isDimmed ? 0.35 : 1}
        className="cursor-pointer transition-opacity"
        onClick={() =>
          onSelectCategory?.(highlightedCategory === '標誌牌面' ? null : '標誌牌面')
        }
      >
        {/* Stand shadow */}
        <line x1={cx} y1={cy - 18} x2={cx} y2={cy} stroke="#475569" strokeWidth="1.5" strokeDasharray="2 2" />
        {isSpeed ? (
          <>
            <circle cx={cx} cy={cy} r="14" fill="#FFFFFF" stroke="#DC2626" strokeWidth="3.5" />
            <text
              x={cx}
              y={cy + 4}
              textAnchor="middle"
              fontSize="11"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
              fill="#0F172A"
            >
              {speedValue ?? distances.tempSpeedLimitKmh}
            </text>
          </>
        ) : (
          <>
            <polygon
              points={`${cx},${cy - 15} ${cx + 15},${cy} ${cx},${cy + 15} ${cx - 15},${cy}`}
              fill="#F97316"
              stroke="#0F172A"
              strokeWidth="1.6"
            />
            <polygon
              points={`${cx},${cy - 11.5} ${cx + 11.5},${cy} ${cx},${cy + 11.5} ${cx - 11.5},${cy}`}
              fill="none"
              stroke="#0F172A"
              strokeWidth="0.9"
            />
            <text
              x={cx}
              y={cy + 3.5}
              textAnchor="middle"
              fontSize="9"
              fontWeight="700"
              fill="#0F172A"
            >
              {code}
            </text>
          </>
        )}
        {isNight && (
          <circle cx={cx} cy={cy - 17} r="3.5" fill="#F59E0B" opacity="0.95" />
        )}
        <text
          x={cx}
          y={cy + 27}
          textAnchor="middle"
          fontSize="10"
          fontWeight="600"
          fill="#334155"
        >
          {subLabel}
        </text>
      </g>
    );
  };

  const renderBarricade = (x: number, y1: number, y2: number, horizontal = false) => {
    const isDimmed = highlightedCategory && highlightedCategory !== '槽化導引';
    return (
      <g
        opacity={isDimmed ? 0.35 : 1}
        className="cursor-pointer"
        onClick={() =>
          onSelectCategory?.(highlightedCategory === '槽化導引' ? null : '槽化導引')
        }
      >
        {horizontal ? (
          <g>
            <rect
              x={x}
              y={y1 - 4}
              width={y2 - x}
              height={8}
              fill="url(#hazardStripes)"
              stroke="#0F172A"
              strokeWidth="1.2"
              rx="1.5"
            />
            {isNight && (
              <>
                <circle cx={x + 4} cy={y1} r="4" fill="#F59E0B" />
                <circle cx={y2 - 4} cy={y1} r="4" fill="#F59E0B" />
              </>
            )}
          </g>
        ) : (
          <g>
            <rect
              x={x - 4}
              y={y1}
              width={8}
              height={Math.max(18, y2 - y1)}
              fill="url(#hazardStripes)"
              stroke="#0F172A"
              strokeWidth="1.2"
              rx="1.5"
            />
            {isNight && (
              <>
                <circle cx={x} cy={y1 + 3} r="4.5" fill="#F59E0B" filter="url(#amberGlow)" />
                <circle cx={x} cy={y2 - 3} r="4.5" fill="#F59E0B" filter="url(#amberGlow)" />
              </>
            )}
          </g>
        )}
      </g>
    );
  };

  const renderFlagger = (cx: number, cy: number, label: string) => {
    const isDimmed = highlightedCategory && highlightedCategory !== '人員防護';
    return (
      <g
        opacity={isDimmed ? 0.35 : 1}
        className="cursor-pointer"
        onClick={() =>
          onSelectCategory?.(highlightedCategory === '人員防護' ? null : '人員防護')
        }
      >
        <circle cx={cx} cy={cy} r="10" fill="#84CC16" stroke="#0F172A" strokeWidth="1.5" />
        <circle cx={cx} cy={cy} r="4" fill="#0F172A" />
        {/* Flag / LED wand */}
        <line x1={cx + 7} y1={cy - 5} x2={cx + 18} y2={cy - 14} stroke="#DC2626" strokeWidth="2.5" strokeLinecap="round" />
        <text x={cx} y={cy + 21} textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#1E293B">
          {label}
        </text>
      </g>
    );
  };

  const renderArrowBoard = (cx: number, cy: number) => {
    const isDimmed = highlightedCategory && highlightedCategory !== '警示照明';
    return (
      <g
        opacity={isDimmed ? 0.35 : 1}
        className="cursor-pointer"
        onClick={() =>
          onSelectCategory?.(highlightedCategory === '警示照明' ? null : '警示照明')
        }
      >
        <rect
          x={cx - 12}
          y={cy - 19}
          width={24}
          height={38}
          rx="3"
          fill="#0F172A"
          stroke="#F59E0B"
          strokeWidth="1.8"
          filter={isNight ? 'url(#amberGlow)' : undefined}
        />
        {/* Glowing chevron pointing toward open lane */}
        <polyline
          points={`${cx + 3},${cy - 9} ${cx - 5},${cy} ${cx + 3},${cy + 9}`}
          fill="none"
          stroke="#FBBF24"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line x1={cx - 5} y1={cy} x2={cx + 7} y2={cy} stroke="#FBBF24" strokeWidth="2.4" strokeLinecap="round" />
      </g>
    );
  };

  const renderDimensionLine = (
    x1: number,
    x2: number,
    y: number,
    label: string,
    accent = false
  ) => {
    const mid = (x1 + x2) / 2;
    const strokeColor = accent ? '#EA580C' : '#334155';
    return (
      <g>
        <line x1={x1} y1={y - 7} x2={x1} y2={y + 7} stroke={strokeColor} strokeWidth="1.2" />
        <line x1={x2} y1={y - 7} x2={x2} y2={y + 7} stroke={strokeColor} strokeWidth="1.2" />
        <line
          x1={x1}
          y1={y}
          x2={x2}
          y2={y}
          stroke={strokeColor}
          strokeWidth="1.2"
          markerStart={accent ? 'url(#dimArrowOrangeStart)' : 'url(#dimArrowStart)'}
          markerEnd={accent ? 'url(#dimArrowOrangeEnd)' : 'url(#dimArrowEnd)'}
        />
        <rect
          x={mid - 42}
          y={y - 10}
          width={84}
          height={20}
          fill="#FFFFFF"
          rx="2"
        />
        <text
          x={mid}
          y={y + 4}
          textAnchor="middle"
          fontSize="10.5"
          fontWeight="600"
          fontFamily="JetBrains Mono, Noto Sans TC, sans-serif"
          fill={accent ? '#C2410C' : '#0F172A'}
        >
          {label}
        </text>
      </g>
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 mr-1">
            <Layers className="w-3.5 h-3.5" />
            圖層：
          </span>
          <button
            type="button"
            onClick={() => setShowDimensions((v) => !v)}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showDimensions
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
            }`}
          >
            尺寸標註
          </button>
          <button
            type="button"
            onClick={() => setShowZones((v) => !v)}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showZones
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
            }`}
          >
            區段色塊
          </button>
          <button
            type="button"
            onClick={() => setShowLegend((v) => !v)}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showLegend
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
            }`}
          >
            設施圖例
          </button>
          {highlightedCategory && (
            <button
              type="button"
              onClick={() => onSelectCategory?.(null)}
              className="px-2.5 py-1 text-xs font-medium rounded border border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              取消高亮：{highlightedCategory}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center border border-slate-200 rounded bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(75, z - 25))}
              className="p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              aria-label="縮小圖面"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-xs font-mono tabular-nums text-slate-700 min-w-[44px] text-center">
              {zoom}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(150, z + 25))}
              className="p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              aria-label="放大圖面"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            {zoom !== 100 && (
              <button
                type="button"
                onClick={() => setZoom(100)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 border-l border-slate-200 cursor-pointer"
                aria-label="重設縮放"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleExportSvg}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            匯出 SVG
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            disabled={exportingPng}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-orange-600 border border-orange-600 rounded hover:bg-orange-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {exportingPng ? '匯出中...' : '匯出 PNG'}
          </button>
        </div>
      </div>

      {/* Scrollable CAD Viewport */}
      <div className="cad-grid-bg overflow-x-auto p-3 sm:p-4">
        <div
          style={{
            width: `${zoom}%`,
            minWidth: '780px',
          }}
          className="mx-auto transition-[width] duration-150"
        >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-auto block bg-white border border-slate-300 shadow-xs"
            role="img"
            aria-label={`市區道路安全設施 2D 平面施工圖：${layout.summaryLabel}`}
          >
            <defs>
              {/* Blueprint subtle engineering grid */}
              <pattern id="cadMinorGrid" width="20" height="20" patternUnits="userSpaceOnUse">
                <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#E2E8F0" strokeWidth="0.6" />
              </pattern>
              <pattern id="cadMajorGrid" width="100" height="100" patternUnits="userSpaceOnUse">
                <rect width="100" height="100" fill="url(#cadMinorGrid)" />
                <path d="M 100 0 L 0 0 0 100" fill="none" stroke="#CBD5E1" strokeWidth="0.9" />
              </pattern>

              {/* Work zone diagonal hatch */}
              <pattern
                id="workZoneHatch"
                width="12"
                height="12"
                patternTransform="rotate(45 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <rect width="12" height="12" fill="#FFF7ED" />
                <line x1="0" y1="0" x2="0" y2="12" stroke="#FB923C" strokeWidth="3.5" opacity="0.6" />
              </pattern>

              {/* §139 / §140 Orange-White 45° reflective barricade stripes */}
              <pattern
                id="hazardStripes"
                width="10"
                height="10"
                patternTransform="rotate(45 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <rect width="10" height="10" fill="#FFFFFF" />
                <rect width="5" height="10" fill="#EA580C" />
              </pattern>

              {/* Raised median concrete hatch */}
              <pattern
                id="medianHatch"
                width="10"
                height="10"
                patternTransform="rotate(-45 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <rect width="10" height="10" fill="#CBD5E1" />
                <line x1="0" y1="0" x2="0" y2="10" stroke="#94A3B8" strokeWidth="2" />
              </pattern>

              {/* Nighttime amber glow */}
              <filter id="amberGlow" x="-60%" y="-60%" width="220%" height="220%">
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>

              {/* Dimension arrow markers */}
              <marker id="dimArrowStart" markerWidth="6" markerHeight="6" refX="0" refY="3" orient="auto">
                <path d="M6,0 L0,3 L6,6 Z" fill="#334155" />
              </marker>
              <marker id="dimArrowEnd" markerWidth="6" markerHeight="6" refX="6" refY="3" orient="auto">
                <path d="M0,0 L6,3 L0,6 Z" fill="#334155" />
              </marker>
              <marker id="dimArrowOrangeStart" markerWidth="6" markerHeight="6" refX="0" refY="3" orient="auto">
                <path d="M6,0 L0,3 L6,6 Z" fill="#EA580C" />
              </marker>
              <marker id="dimArrowOrangeEnd" markerWidth="6" markerHeight="6" refX="6" refY="3" orient="auto">
                <path d="M0,0 L6,3 L0,6 Z" fill="#EA580C" />
              </marker>
              <marker id="flowArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M0,1 L7,4 L0,7 Z" fill="#E2E8F0" />
              </marker>
              <marker id="divertArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M0,1 L7,4 L0,7 Z" fill="#38BDF8" />
              </marker>
            </defs>

            {/* Outer Drawing Frame & Grid */}
            <rect x="0" y="0" width={W} height={H} fill={isNight ? '#F1F5F9' : '#FFFFFF'} />
            <rect x="16" y="16" width={W - 32} height={H - 32} fill="url(#cadMajorGrid)" stroke="#0F172A" strokeWidth="1.6" />
            <rect x="20" y="20" width={W - 40} height={H - 40} fill="none" stroke="#94A3B8" strokeWidth="0.7" />

            {/* North / Direction Indicator */}
            <g transform="translate(1110, 44)">
              <circle cx="0" cy="0" r="16" fill="#F8FAFC" stroke="#0F172A" strokeWidth="1.2" />
              <polygon points="0,-11 4,4 0,1 -4,4" fill="#0F172A" />
              <text x="24" y="-2" fontSize="9.5" fontWeight="700" fill="#0F172A" fontFamily="JetBrains Mono, monospace">
                NTS
              </text>
              <text x="24" y="10" fontSize="9" fill="#64748B">
                示意比例
              </text>
            </g>

            {/* Optional Safety Zone Background Highlights (above road) */}
            {showZones && config.roadType !== 'intersection' && (
              <g opacity="0.92">
                <rect x={xFarSign - 20} y={roadGeom.roadTop - 36} width={xTaperStart - (xFarSign - 20)} height={22} fill="#FEF3C7" stroke="#F59E0B" strokeWidth="0.9" rx="2" />
                <text x={(xFarSign - 20 + xTaperStart) / 2} y={roadGeom.roadTop - 21} textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#92400E">
                  預告警告區（{distances.advanceSignFarM}m）
                </text>

                <rect x={xTaperStart} y={roadGeom.roadTop - 36} width={xTaperEnd - xTaperStart} height={22} fill="#FFEDD5" stroke="#EA580C" strokeWidth="0.9" rx="2" />
                <text x={(xTaperStart + xTaperEnd) / 2} y={roadGeom.roadTop - 21} textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#9A3412">
                  漸變段 L={distances.taperLengthM}m
                </text>

                <rect x={xTaperEnd} y={roadGeom.roadTop - 36} width={xBufferEnd - xTaperEnd} height={22} fill="#E0F2FE" stroke="#0284C7" strokeWidth="0.9" rx="2" />
                <text x={(xTaperEnd + xBufferEnd) / 2} y={roadGeom.roadTop - 21} textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#075985">
                  緩衝段 {distances.bufferLengthM}m
                </text>

                <rect x={xBufferEnd} y={roadGeom.roadTop - 36} width={xWorkEnd - xBufferEnd} height={22} fill="#FEE2E2" stroke="#DC2626" strokeWidth="0.9" rx="2" />
                <text x={(xBufferEnd + xWorkEnd) / 2} y={roadGeom.roadTop - 21} textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#991B1B">
                  施工區 Wz={distances.workZoneLengthM}m
                </text>

                <rect x={xWorkEnd} y={roadGeom.roadTop - 36} width={xTermEnd - xWorkEnd} height={22} fill="#DCFCE7" stroke="#16A34A" strokeWidth="0.9" rx="2" />
                <text x={(xWorkEnd + xTermEnd) / 2} y={roadGeom.roadTop - 21} textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#166534">
                  終止段 {distances.terminationLengthM}m
                </text>
              </g>
            )}

            {/* ================= ROAD GEOMETRY ================= */}
            {config.roadType === 'intersection' ? (
              /* ---------- INTERSECTION (4-WAY URBAN CROSSROADS) ---------- */
              <g>
                {/* Sidewalks */}
                <rect x={xStart} y={roadGeom.roadTop - 24} width={xEnd - xStart} height={roadGeom.roadHeight + 48} fill="#E2E8F0" stroke="#94A3B8" strokeWidth="1" />
                <rect x={630} y={84} width={196} height={440} fill="#E2E8F0" stroke="#94A3B8" strokeWidth="1" />

                {/* Horizontal Main Asphalt */}
                <rect
                  x={xStart}
                  y={roadGeom.roadTop}
                  width={xEnd - xStart}
                  height={roadGeom.roadHeight}
                  fill={isNight ? '#1E293B' : '#334155'}
                />
                {/* Vertical Cross Street Asphalt */}
                <rect
                  x={652}
                  y={84}
                  width={152}
                  height={440}
                  fill={isNight ? '#1E293B' : '#334155'}
                />

                {/* Road White Edge Lines */}
                <line x1={xStart} y1={roadGeom.roadTop + 4} x2={646} y2={roadGeom.roadTop + 4} stroke="#F8FAFC" strokeWidth="2" />
                <line x1={810} y1={roadGeom.roadTop + 4} x2={xEnd} y2={roadGeom.roadTop + 4} stroke="#F8FAFC" strokeWidth="2" />
                <line x1={xStart} y1={roadGeom.roadBottom - 4} x2={646} y2={roadGeom.roadBottom - 4} stroke="#F8FAFC" strokeWidth="2" />
                <line x1={810} y1={roadGeom.roadBottom - 4} x2={xEnd} y2={roadGeom.roadBottom - 4} stroke="#F8FAFC" strokeWidth="2" />

                {/* Vertical centerlines (double yellow) */}
                <line x1={725} y1={84} x2={725} y2={roadGeom.roadTop - 28} stroke="#FACC15" strokeWidth="2" />
                <line x1={731} y1={84} x2={731} y2={roadGeom.roadTop - 28} stroke="#FACC15" strokeWidth="2" />
                <line x1={725} y1={roadGeom.roadBottom + 28} x2={725} y2={524} stroke="#FACC15" strokeWidth="2" />
                <line x1={731} y1={roadGeom.roadBottom + 28} x2={731} y2={524} stroke="#FACC15" strokeWidth="2" />

                {/* Horizontal Median or Double Yellow Line */}
                {hasMedian ? (
                  <>
                    <rect x={xStart} y={roadGeom.medianTop} width={608 - xStart} height={roadGeom.medianHeight} fill="url(#medianHatch)" stroke="#FACC15" strokeWidth="1.5" rx="4" />
                    <rect x={848} y={roadGeom.medianTop} width={xEnd - 848} height={roadGeom.medianHeight} fill="url(#medianHatch)" stroke="#FACC15" strokeWidth="1.5" rx="4" />
                    <text x={320} y={roadGeom.medianTop + 15} textAnchor="middle" fontSize="10" fontWeight="700" fill="#1E293B">
                      中央分隔島
                    </text>
                  </>
                ) : (
                  <>
                    <line x1={xStart} y1={roadGeom.medianTop - 2} x2={608} y2={roadGeom.medianTop - 2} stroke="#FACC15" strokeWidth="2" />
                    <line x1={xStart} y1={roadGeom.medianTop + 3} x2={608} y2={roadGeom.medianTop + 3} stroke="#FACC15" strokeWidth="2" />
                    <line x1={848} y1={roadGeom.medianTop - 2} x2={xEnd} y2={roadGeom.medianTop - 2} stroke="#FACC15" strokeWidth="2" />
                    <line x1={848} y1={roadGeom.medianTop + 3} x2={xEnd} y2={roadGeom.medianTop + 3} stroke="#FACC15" strokeWidth="2" />
                  </>
                )}

                {/* Zebra Crosswalks (行人穿越道) on all 4 legs */}
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <g key={`cw-${i}`}>
                    {/* West crosswalk */}
                    <rect x={614} y={roadGeom.roadTop + 10 + i * 21} width={28} height={11} fill="#F8FAFC" opacity="0.9" />
                    {/* East crosswalk */}
                    <rect x={814} y={roadGeom.roadTop + 10 + i * 21} width={28} height={11} fill="#F8FAFC" opacity="0.9" />
                    {/* North crosswalk */}
                    <rect x={662 + i * 23} y={roadGeom.roadTop - 26} width={12} height={22} fill="#F8FAFC" opacity="0.9" />
                    {/* South crosswalk */}
                    <rect x={662 + i * 23} y={roadGeom.roadBottom + 4} width={12} height={22} fill="#F8FAFC" opacity="0.9" />
                  </g>
                ))}

                {/* Stop lines */}
                <line x1={606} y1={roadGeom.medianTop + roadGeom.medianHeight + 2} x2={606} y2={roadGeom.roadBottom - 4} stroke="#FFFFFF" strokeWidth="3.5" />
                <line x1={850} y1={roadGeom.roadTop + 4} x2={850} y2={roadGeom.medianTop - 2} stroke="#FFFFFF" strokeWidth="3.5" />

                {/* Corner Work Zone Enclosure (SE Intersection Corner) */}
                <rect
                  x={692}
                  y={roadGeom.roadBottom - 48}
                  width={136}
                  height={92}
                  fill="url(#workZoneHatch)"
                  stroke="#EA580C"
                  strokeWidth="2.5"
                  rx="4"
                />
                <text x={760} y={roadGeom.roadBottom - 8} textAnchor="middle" fontSize="13" fontWeight="700" fill="#9A3412">
                  路口施工區
                </text>
                <text x={760} y={roadGeom.roadBottom + 10} textAnchor="middle" fontSize="10" fontFamily="JetBrains Mono, monospace" fill="#C2410C">
                  Wz={distances.workZoneLengthM}m (轉角防護)
                </text>

                {/* Temporary Pedestrian Detour Corridor */}
                <path
                  d={`M 656 ${roadGeom.roadBottom + 36} L 656 ${roadGeom.roadBottom + 66} L 854 ${roadGeom.roadBottom + 66} L 854 ${roadGeom.roadBottom + 10}`}
                  fill="none"
                  stroke="#16A34A"
                  strokeWidth="3"
                  strokeDasharray="6 4"
                />
                <text x={755} y={roadGeom.roadBottom + 82} textAnchor="middle" fontSize="10" fontWeight="600" fill="#15803D">
                  臨時行人安全通道（淨寬 ≥1.2m）
                </text>

                {/* Traffic flow arrows */}
                <path
                  d={`M 180 ${roadGeom.roadBottom - 30} L 420 ${roadGeom.roadBottom - 30} C 520 ${roadGeom.roadBottom - 30}, 545 ${roadGeom.roadTop + 34}, 630 ${roadGeom.roadTop + 34} L 960 ${roadGeom.roadTop + 34}`}
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth="2.5"
                  strokeDasharray="8 5"
                  markerEnd="url(#divertArrow)"
                />
                <line x1={1050} y1={roadGeom.roadTop + 26} x2={930} y2={roadGeom.roadTop + 26} stroke="#E2E8F0" strokeWidth="2.2" markerEnd="url(#flowArrow)" />

                {/* Multi-approach Advance Signs (§142 施2 / 施3 / 限5) */}
                {renderDiamondSign(165, roadGeom.signY, '施2', `前方 ${distances.advanceSignFarM}m`)}
                {renderDiamondSign(305, roadGeom.signY, layout.laneClosureSignCode, `路口施工 ${distances.advanceSignNearM}m`)}
                {renderDiamondSign(385, roadGeom.signY, '', `限速 ${distances.tempSpeedLimitKmh}`, true)}
                {/* North & East approach warning signs */}
                {renderDiamondSign(612, 128, '施3', '北向預告')}
                {renderDiamondSign(960, roadGeom.roadTop - 36, '施3', '東向預告')}

                {/* Barricades, Arrow Board & Flaggers */}
                {renderBarricade(686, roadGeom.roadBottom - 46, roadGeom.roadBottom + 2)}
                {renderBarricade(832, roadGeom.roadBottom - 46, roadGeom.roadBottom + 2)}
                {renderArrowBoard(666, roadGeom.roadBottom - 26)}
                {renderFlagger(630, roadGeom.roadBottom + 36, '交維指揮①')}
                {renderFlagger(858, roadGeom.roadBottom - 24, '交維指揮②')}

                {/* Engineering Notice Board */}
                <g transform={`translate(${870}, ${roadGeom.roadBottom + 18})`}>
                  <rect width="74" height="24" rx="2" fill="#1D4ED8" stroke="#0F172A" strokeWidth="1.2" />
                  <text x="37" y="15" textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#FFFFFF">
                    工程告示牌
                  </text>
                </g>

                {/* Dimension callout for intersection */}
                {showDimensions && (
                  <g>
                    {renderDimensionLine(165, 430, 124, `預告段 ${distances.advanceSignFarM}m`)}
                    {renderDimensionLine(430, 610, 124, `導引段 ${distances.taperLengthM}m`, true)}
                  </g>
                )}
              </g>
            ) : (
              /* ---------- LINEAR CORRIDOR (SINGLE / TWO / FOUR+ LANES) ---------- */
              <g>
                {/* Upper & Lower Sidewalks */}
                <rect x={xStart} y={roadGeom.roadTop - 16} width={xEnd - xStart} height={16} fill="#E2E8F0" stroke="#94A3B8" strokeWidth="0.9" />
                <rect x={xStart} y={roadGeom.roadBottom} width={xEnd - xStart} height={16} fill="#E2E8F0" stroke="#94A3B8" strokeWidth="0.9" />

                {/* Main Asphalt Road Surface */}
                <rect
                  x={xStart}
                  y={roadGeom.roadTop}
                  width={xEnd - xStart}
                  height={roadGeom.roadHeight}
                  fill={isNight ? '#1E293B' : '#334155'}
                />

                {/* White Edge Lines */}
                <line x1={xStart} y1={roadGeom.roadTop + 4} x2={xEnd} y2={roadGeom.roadTop + 4} stroke="#F8FAFC" strokeWidth="2" />
                <line x1={xStart} y1={roadGeom.roadBottom - 4} x2={xEnd} y2={roadGeom.roadBottom - 4} stroke="#F8FAFC" strokeWidth="2" />

                {/* Lane Dividers & Median Island */}
                {config.roadType === 'two_lane' && (
                  hasMedian ? (
                    <g>
                      <rect
                        x={xStart}
                        y={roadGeom.medianTop}
                        width={xEnd - xStart}
                        height={roadGeom.medianHeight}
                        fill="url(#medianHatch)"
                        stroke="#FACC15"
                        strokeWidth="1.6"
                      />
                      <text x={240} y={roadGeom.medianTop + 16} fontSize="10" fontWeight="700" fill="#0F172A">
                        實體中央分隔島
                      </text>
                      <text x={820} y={roadGeom.medianTop + 16} fontSize="10" fontWeight="700" fill="#0F172A">
                        實體中央分隔島
                      </text>
                    </g>
                  ) : (
                    <g>
                      <line x1={xStart} y1={roadGeom.medianTop - 2.5} x2={xEnd} y2={roadGeom.medianTop - 2.5} stroke="#FACC15" strokeWidth="2.2" />
                      <line x1={xStart} y1={roadGeom.medianTop + 2.5} x2={xEnd} y2={roadGeom.medianTop + 2.5} stroke="#FACC15" strokeWidth="2.2" />
                    </g>
                  )
                )}

                {config.roadType === 'four_plus_lane' && (
                  <g>
                    {/* Upper 2 lanes dashed divider */}
                    <line
                      x1={xStart}
                      y1={roadGeom.roadTop + 56}
                      x2={xEnd}
                      y2={roadGeom.roadTop + 56}
                      stroke="#F8FAFC"
                      strokeWidth="1.8"
                      strokeDasharray="16 14"
                    />
                    {/* Lower 2 lanes dashed divider */}
                    <line
                      x1={xStart}
                      y1={roadGeom.roadBottom - 56}
                      x2={xEnd}
                      y2={roadGeom.roadBottom - 56}
                      stroke="#F8FAFC"
                      strokeWidth="1.8"
                      strokeDasharray="16 14"
                    />
                    {/* Center median or double yellow */}
                    {hasMedian ? (
                      <g>
                        <rect
                          x={xStart}
                          y={roadGeom.medianTop}
                          width={xEnd - xStart}
                          height={roadGeom.medianHeight}
                          fill="url(#medianHatch)"
                          stroke="#FACC15"
                          strokeWidth="1.6"
                        />
                        <text x={250} y={roadGeom.medianTop + 17} fontSize="10.5" fontWeight="700" fill="#0F172A">
                          中央分隔島（雙側佈設標誌）
                        </text>
                        <text x={920} y={roadGeom.medianTop + 17} fontSize="10.5" fontWeight="700" fill="#0F172A">
                          中央分隔島
                        </text>
                      </g>
                    ) : (
                      <g>
                        <line x1={xStart} y1={roadGeom.medianTop - 2.5} x2={xEnd} y2={roadGeom.medianTop - 2.5} stroke="#FACC15" strokeWidth="2.2" />
                        <line x1={xStart} y1={roadGeom.medianTop + 2.5} x2={xEnd} y2={roadGeom.medianTop + 2.5} stroke="#FACC15" strokeWidth="2.2" />
                      </g>
                    )}
                  </g>
                )}

                {/* Traffic Direction Arrows & Guided Diversion Path */}
                {config.roadType !== 'single_narrow' && (
                  <line
                    x1={1040}
                    y1={roadGeom.roadTop + 28}
                    x2={920}
                    y2={roadGeom.roadTop + 28}
                    stroke="#E2E8F0"
                    strokeWidth="2.4"
                    markerEnd="url(#flowArrow)"
                  />
                )}
                {config.roadType === 'four_plus_lane' && (
                  <line
                    x1={1040}
                    y1={roadGeom.roadTop + 84}
                    x2={920}
                    y2={roadGeom.roadTop + 84}
                    stroke="#E2E8F0"
                    strokeWidth="2.4"
                    markerEnd="url(#flowArrow)"
                  />
                )}

                {/* Active Diverted Traffic Flow Trajectory */}
                {(() => {
                  const isInnerFour =
                    config.roadType === 'four_plus_lane' && config.occupiedLane === 'inner';
                  const entryY = isInnerFour
                    ? roadGeom.medianTop + roadGeom.medianHeight + 28
                    : roadGeom.roadBottom - 28;
                  const bypassY = roadGeom.openLaneCenterY;
                  return (
                    <path
                      d={`M 110 ${entryY} L ${xTaperStart - 10} ${entryY} C ${xTaperStart + 50} ${entryY}, ${xTaperEnd - 50} ${bypassY}, ${xTaperEnd + 10} ${bypassY} L ${xWorkEnd + 10} ${bypassY} C ${xWorkEnd + 45} ${bypassY}, ${xTermEnd - 25} ${entryY}, ${xTermEnd + 20} ${entryY} L ${xEnd - 20} ${entryY}`}
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth="2.6"
                      strokeDasharray="9 5"
                      markerEnd="url(#divertArrow)"
                    />
                  );
                })()}

                {/* Buffer Space Shading */}
                <rect
                  x={xTaperEnd}
                  y={roadGeom.workTop}
                  width={xBufferEnd - xTaperEnd}
                  height={roadGeom.workBottom - roadGeom.workTop}
                  fill="#0284C7"
                  opacity="0.22"
                  stroke="#38BDF8"
                  strokeWidth="1.2"
                  strokeDasharray="4 3"
                />
                <text
                  x={(xTaperEnd + xBufferEnd) / 2}
                  y={(roadGeom.workTop + roadGeom.workBottom) / 2 + 4}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="700"
                  fill="#E0F2FE"
                >
                  淨空緩衝段
                </text>

                {/* Work Zone Hatched Enclosure */}
                <rect
                  x={xBufferEnd}
                  y={roadGeom.workTop}
                  width={xWorkEnd - xBufferEnd}
                  height={roadGeom.workBottom - roadGeom.workTop}
                  fill="url(#workZoneHatch)"
                  stroke="#EA580C"
                  strokeWidth="2.4"
                  rx="2"
                />

                {/* Water-filled Jersey Barriers along Work Zone for 4+ lanes or long Wz */}
                {(config.roadType === 'four_plus_lane' || config.workZoneLength >= 30) && (
                  <g
                    opacity={
                      highlightedCategory && highlightedCategory !== '槽化導引' ? 0.35 : 1
                    }
                  >
                    {Array.from({ length: 8 }).map((_, idx) => {
                      const bx = xBufferEnd + 6 + idx * 32;
                      const by =
                        config.roadType === 'four_plus_lane' && config.occupiedLane === 'inner'
                          ? roadGeom.workBottom - 7
                          : roadGeom.workTop + 1;
                      return (
                        <rect
                          key={`jb-${idx}`}
                          x={bx}
                          y={by}
                          width={28}
                          height={6}
                          rx="1.5"
                          fill={idx % 2 === 0 ? '#EF4444' : '#F8FAFC'}
                          stroke="#0F172A"
                          strokeWidth="0.8"
                        />
                      );
                    })}
                  </g>
                )}

                {/* Nighttime Floodlight Illumination Cones */}
                {isNight && (
                  <g opacity={highlightedCategory && highlightedCategory !== '警示照明' ? 0.25 : 0.28}>
                    <polygon
                      points={`${xBufferEnd + 55},${roadGeom.workBottom} ${xBufferEnd + 15},${roadGeom.workTop} ${xBufferEnd + 95},${roadGeom.workTop}`}
                      fill="#FEF08A"
                    />
                    <polygon
                      points={`${xWorkEnd - 55},${roadGeom.workBottom} ${xWorkEnd - 95},${roadGeom.workTop} ${xWorkEnd - 15},${roadGeom.workTop}`}
                      fill="#FEF08A"
                    />
                  </g>
                )}

                {/* Work Zone Label */}
                <rect
                  x={(xBufferEnd + xWorkEnd) / 2 - 58}
                  y={(roadGeom.workTop + roadGeom.workBottom) / 2 - 14}
                  width={116}
                  height={28}
                  rx="3"
                  fill="#FFFFFF"
                  opacity="0.93"
                  stroke="#EA580C"
                  strokeWidth="1"
                />
                <text
                  x={(xBufferEnd + xWorkEnd) / 2}
                  y={(roadGeom.workTop + roadGeom.workBottom) / 2 - 1}
                  textAnchor="middle"
                  fontSize="11.5"
                  fontWeight="700"
                  fill="#9A3412"
                >
                  施工管制區
                </text>
                <text
                  x={(xBufferEnd + xWorkEnd) / 2}
                  y={(roadGeom.workTop + roadGeom.workBottom) / 2 + 11}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                  fill="#C2410C"
                >
                  Wz = {distances.workZoneLengthM}m
                </text>

                {/* Type-A Barricades at Buffer Head & Work Zone Tail */}
                {renderBarricade(xTaperEnd + 10, roadGeom.workTop + 4, roadGeom.workBottom - 4)}
                {renderBarricade(xBufferEnd + 4, roadGeom.workTop + 4, roadGeom.workBottom - 4)}
                {renderBarricade(xWorkEnd - 4, roadGeom.workTop + 4, roadGeom.workBottom - 4)}

                {/* LED Arrow Board */}
                {layout.requiresArrowBoard &&
                  renderArrowBoard(
                    xTaperEnd + 36,
                    (roadGeom.workTop + roadGeom.workBottom) / 2
                  )}

                {/* Flaggers when required */}
                {layout.requiresFlaggers && (
                  <>
                    {renderFlagger(xTaperStart - 16, roadGeom.roadBottom + 24, '交維指揮①')}
                    {renderFlagger(xTermEnd + 18, roadGeom.roadBottom + 24, '交維指揮②')}
                  </>
                )}

                {/* Advance Warning Signs (§142 施2 / 施9 / 施12 / 施20 + §85 限5) */}
                {renderDiamondSign(xFarSign, roadGeom.signY, '施2', `前方 ${distances.advanceSignFarM}m`)}
                {renderDiamondSign(
                  xNearSign,
                  roadGeom.signY,
                  layout.laneClosureSignCode,
                  `${layout.laneClosureSignCode} ${distances.advanceSignNearM}m`
                )}
                {renderDiamondSign(
                  xSpeedSign,
                  roadGeom.signY,
                  '',
                  `降速 ${distances.tempSpeedLimitKmh}`,
                  true
                )}

                {/* Downstream Restore Speed Limit Sign (C10.2 範例 5/7) */}
                {renderDiamondSign(
                  xTermEnd + 42,
                  roadGeom.signY,
                  '',
                  `恢復速限 ${config.speedLimit}`,
                  true,
                  config.speedLimit
                )}

                {/* Median symmetric sign on 4+ lane arterial with median (C10.2 範例 7/8) */}
                {config.roadType === 'four_plus_lane' &&
                  hasMedian &&
                  renderDiamondSign(
                    xNearSign,
                    roadGeom.medianTop + roadGeom.medianHeight / 2,
                    layout.laneClosureSignCode,
                    '分隔島加設'
                  )}

                {/* Opposite direction advance sign for 2-lane no median (C10.2 範例 5) */}
                {config.roadType === 'two_lane' &&
                  !hasMedian &&
                  renderDiamondSign(
                    1065,
                    roadGeom.roadTop - 36,
                    '施2',
                    `對向 ${distances.advanceSignFarM}m`
                  )}

                {/* Engineering Notice Board */}
                <g
                  transform={`translate(${xBufferEnd + 12}, ${roadGeom.roadBottom + 20})`}
                  opacity={highlightedCategory && highlightedCategory !== '標誌牌面' ? 0.35 : 1}
                >
                  <rect width="78" height="24" rx="2" fill="#1D4ED8" stroke="#0F172A" strokeWidth="1.2" />
                  <text x="39" y="15" textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#FFFFFF">
                    工程告示牌
                  </text>
                </g>

                {/* Dimension Extension Lines */}
                {showDimensions && (
                  <g>
                    {renderDimensionLine(xFarSign, xNearSign, 108, `${distances.advanceSignFarM - distances.advanceSignNearM}m`)}
                    {renderDimensionLine(xNearSign, xTaperStart, 108, `${distances.advanceSignNearM}m`)}
                    {renderDimensionLine(xTaperStart, xTaperEnd, 108, `L=${distances.taperLengthM}m`, true)}
                    {renderDimensionLine(xTaperEnd, xBufferEnd, 108, `B=${distances.bufferLengthM}m`)}
                    {renderDimensionLine(xBufferEnd, xWorkEnd, 108, `Wz=${distances.workZoneLengthM}m`, true)}
                    {renderDimensionLine(xWorkEnd, xTermEnd, 108, `T=${distances.terminationLengthM}m`)}
                    {/* Cone spacing callout */}
                    <text
                      x={(xTaperStart + xTaperEnd) / 2}
                      y={roadGeom.roadBottom + 66}
                      textAnchor="middle"
                      fontSize="10"
                      fontFamily="JetBrains Mono, Noto Sans TC, sans-serif"
                      fill="#475569"
                    >
                      漸變段錐距 @{distances.coneSpacingTaperM}m｜工區錐距 @{distances.coneSpacingWorkM}m
                    </text>
                  </g>
                )}
              </g>
            )}

            {/* ================= TRAFFIC CONES & CONNECTING BARS ================= */}
            <g
              opacity={highlightedCategory && highlightedCategory !== '槽化導引' ? 0.3 : 1}
              className="cursor-pointer"
              onClick={() =>
                onSelectCategory?.(highlightedCategory === '槽化導引' ? null : '槽化導引')
              }
            >
              {/* Connecting bar polyline */}
              {conePositions.length > 1 && (
                <polyline
                  points={conePositions.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke="#FACC15"
                  strokeWidth="2.2"
                  strokeDasharray="5 3"
                />
              )}
              {conePositions.map((p, idx) => (
                <g key={`cone-${idx}`}>
                  <circle cx={p.x} cy={p.y} r="5.5" fill="#EA580C" stroke="#0F172A" strokeWidth="1" />
                  <circle cx={p.x} cy={p.y} r="2.2" fill="#FFFFFF" />
                  {isNight && idx % 2 === 0 && (
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r="3.2"
                      fill="#FBBF24"
                      opacity="0.9"
                      filter="url(#amberGlow)"
                    />
                  )}
                </g>
              ))}
            </g>

            {/* ================= BOTTOM ENGINEERING LEGEND & TITLE BLOCK ================= */}
            {showLegend && (
              <g transform="translate(20, 562)">
                <rect width={W - 40} height="98" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />

                {/* Legend Column Header */}
                <text x="16" y="21" fontSize="11" fontWeight="700" fill="#0F172A">
                  圖例說明（點擊圖面設施可連動篩選器材表）
                </text>

                {/* Row 1 of symbols */}
                <g transform="translate(18, 42)">
                  <circle cx="8" cy="0" r="5.5" fill="#EA580C" stroke="#0F172A" strokeWidth="1" />
                  <circle cx="8" cy="0" r="2.2" fill="#FFFFFF" />
                  <text x="20" y="4" fontSize="10" fill="#334155">交通錐（§141）</text>

                  <rect x="122" y="-5" width="18" height="10" fill="url(#hazardStripes)" stroke="#0F172A" strokeWidth="1" />
                  <text x="145" y="4" fontSize="10" fill="#334155">活動拒馬（§140 橙白/{layout.barricadeSignCode}）</text>

                  <polygon points="300,-9 309,0 300,9 291,0" fill="#F97316" stroke="#0F172A" strokeWidth="1" />
                  <text x="315" y="4" fontSize="10" fill="#334155">施工標誌（§142 施2/{layout.laneClosureSignCode}）</text>

                  <rect x="462" y="-8" width="14" height="16" rx="2" fill="#0F172A" stroke="#F59E0B" strokeWidth="1.2" />
                  <text x="482" y="4" fontSize="10" fill="#334155">LED 箭頭板</text>

                  <circle cx="560" cy="0" r="7" fill="#84CC16" stroke="#0F172A" strokeWidth="1.2" />
                  <text x="573" y="4" fontSize="10" fill="#334155">旗手（C10.2）</text>
                </g>

                {/* Row 2 of symbols */}
                <g transform="translate(18, 74)">
                  <rect x="0" y="-6" width="18" height="12" fill="url(#workZoneHatch)" stroke="#EA580C" strokeWidth="1.2" />
                  <text x="24" y="4" fontSize="10" fill="#334155">施工區（{layout.fenceTypeLabel}）</text>

                  <rect x="150" y="-6" width="18" height="12" fill="url(#medianHatch)" stroke="#FACC15" strokeWidth="1.2" />
                  <text x="174" y="4" fontSize="10" fill="#334155">實體中央分隔島</text>

                  <line x1="276" y1="0" x2="300" y2="0" stroke="#38BDF8" strokeWidth="2.5" strokeDasharray="6 3" />
                  <text x="307" y="4" fontSize="10" fill="#334155">導引改道車流動線</text>

                  <circle cx="426" cy="0" r="4.5" fill="#F59E0B" />
                  <text x="438" y="4" fontSize="10" fill="#334155">警告燈（§144 閃光/定光）</text>

                  <rect x="572" y="-5" width="16" height="10" fill="#EF4444" stroke="#0F172A" strokeWidth="0.9" />
                  <text x="593" y="4" fontSize="10" fill="#334155">充水護欄</text>
                </g>

                {/* Right Engineering Spec Box */}
                <line x1="664" y1="0" x2="664" y2="98" stroke="#CBD5E1" strokeWidth="1" />
                <text x="678" y="21" fontSize="10.2" fontWeight="700" fill="#0F172A">
                  適用依據：{distances.scenarioRef}
                </text>
                <text x="678" y="42" fontSize="10" fontFamily="JetBrains Mono, Noto Sans TC, sans-serif" fill="#334155">
                  停車視距 D={distances.stoppingSightDistanceM}m(§24) ｜ 漸變 L={distances.taperLengthM}m(WdV²/150) ｜ 緩衝 B={distances.bufferLengthM}m(0.4V)
                </text>
                <text x="678" y="62" fontSize="10" fontFamily="JetBrains Mono, Noto Sans TC, sans-serif" fill="#334155">
                  後漸變 T={distances.terminationLengthM}m(表10.2.2) ｜ 預告 {distances.advanceSignFarM}/{distances.advanceSignNearM}m ｜ 限速 {distances.tempSpeedLimitKmh}→{config.speedLimit} km/h
                </text>
                <text x="678" y="83" fontSize="9.5" fill="#64748B">
                  法規出處：設置規則(115.3.11) §24/§139-145 · 交工規範(條文/解說 C10.2) · 設置參考指引(113.12)
                </text>
              </g>
            )}
          </svg>
        </div>
      </div>
    </div>
  );
};
