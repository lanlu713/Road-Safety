import React, { useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import type {
  RoadAnalysisResult,
  RoadConfig,
  RoadType,
  SpeedLimit,
} from '../types/traffic.ts';
import { ROAD_TYPE_META } from '../utils/trafficEngine.ts';

interface ControlSidebarProps {
  config: RoadConfig;
  onChange: (updater: (prev: RoadConfig) => RoadConfig) => void;
  photoDataUrl: string | null;
  analyzing: boolean;
  analysisError: string | null;
  analysis: RoadAnalysisResult | null;
  onTriggerUpload: () => void;
  onRemovePhoto: () => void;
  onDropFile: (file: File) => void;
}

const ROAD_TYPES: RoadType[] = [
  'single_narrow',
  'two_lane',
  'four_plus_lane',
  'intersection',
];

const SPEED_LIMITS: SpeedLimit[] = [30, 40, 50, 60];

export const ControlSidebar: React.FC<ControlSidebarProps> = ({
  config,
  onChange,
  photoDataUrl,
  analyzing,
  analysisError,
  analysis,
  onTriggerUpload,
  onRemovePhoto,
  onDropFile,
}) => {
  const [dragging, setDragging] = useState(false);
  const [showProjectFields, setShowProjectFields] = useState(false);

  const meta = ROAD_TYPE_META[config.roadType];

  const handleRoadTypeSelect = (type: RoadType) => {
    const nextMeta = ROAD_TYPE_META[type];
    onChange((prev) => ({
      ...prev,
      roadType: type,
      hasMedian: nextMeta.supportsMedian ? prev.hasMedian : false,
      speedLimit: nextMeta.defaultSpeed,
      occupiedLane:
        type === 'intersection'
          ? 'corner'
          : type === 'four_plus_lane'
            ? prev.occupiedLane === 'inner'
              ? 'inner'
              : 'outer'
            : 'outer',
    }));
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = () => {
    setDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onDropFile(file);
    }
  };

  return (
    <aside className="no-print w-full lg:w-[320px] xl:w-[340px] shrink-0 space-y-5">
      {/* Section 1: Site Photo Upload & Automatic AI Analysis */}
      <div className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-slate-900">
            現場道路照片與 AI 判讀
          </h2>
          {photoDataUrl && (
            <button
              type="button"
              onClick={onRemovePhoto}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-600 transition-colors cursor-pointer"
              aria-label="移除照片"
            >
              <Trash2 className="w-3.5 h-3.5" />
              移除
            </button>
          )}
        </div>

        {!photoDataUrl ? (
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={onTriggerUpload}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onTriggerUpload();
              }
            }}
            className={`border border-dashed rounded-md p-5 text-center transition-colors cursor-pointer ${
              dragging
                ? 'border-orange-500 bg-orange-50/70'
                : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-50'
            }`}
          >
            <Camera className="w-7 h-7 text-slate-400 mx-auto mb-2" />
            <p className="text-xs font-semibold text-slate-800">
              點擊上傳或拖曳現場道路照片
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              自動判讀路型與風險，不修改原圖
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="relative rounded-md overflow-hidden border border-slate-200 aspect-[16/10] bg-slate-900">
              <img
                src={photoDataUrl}
                alt="現場道路照片縮圖"
                className="w-full h-full object-cover"
              />
            </div>

            <button
              type="button"
              onClick={onTriggerUpload}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 transition-colors cursor-pointer min-h-[38px]"
            >
              <Upload className="w-3.5 h-3.5" />
              更換現場照片
            </button>

            {analyzing && (
              <div className="flex items-center gap-2 text-xs text-slate-600 pt-1">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-orange-600 shrink-0" />
                <span>AI 正在自動判讀道路類型與速限...</span>
              </div>
            )}

            {analysisError && !analyzing && (
              <div className="p-2.5 rounded border border-red-200 bg-red-50 text-xs text-red-700 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{analysisError}</span>
              </div>
            )}

            {analysis && !analyzing && (
              <div className="pt-2.5 border-t border-slate-200 space-y-1">
                <p className="text-xs text-slate-700">
                  AI 已自動判讀並套用：
                  <span className="font-semibold text-slate-900">
                    {ROAD_TYPE_META[analysis.detectedRoadType].shortLabel}
                  </span>
                  {' · '}
                  <span className="font-semibold text-slate-900">
                    {analysis.detectedHasMedian ? '有分隔島' : '無分隔島'}
                  </span>
                  {' · '}
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {analysis.estimatedSpeedLimit} km/h
                  </span>
                </p>
                <p className="text-[11px] text-slate-500">
                  若需微調，請直接於下方手動選擇道路條件。
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Section 2: Core Road Geometry Controls */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-5">
        {/* 4 Road Types */}
        <div>
          <label className="block text-sm font-semibold text-slate-900 mb-2.5">
            道路類型選擇
          </label>
          <div className="grid grid-cols-1 gap-2">
            {ROAD_TYPES.map((type) => {
              const item = ROAD_TYPE_META[type];
              const active = config.roadType === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => handleRoadTypeSelect(type)}
                  className={`w-full text-left px-3 py-2.5 rounded-md border transition-colors cursor-pointer min-h-[44px] ${
                    active
                      ? 'border-orange-600 bg-orange-50/70 text-slate-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{item.label}</span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      車道寬 {item.laneWidthM}m
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    {item.subtitle}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Central Median Island Toggle */}
        <div className="pt-4 border-t border-slate-200">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-900">
              中央分隔島設置
            </span>
            {!meta.supportsMedian && (
              <span className="text-[11px] text-slate-400">窄道不適用</span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              disabled={!meta.supportsMedian}
              onClick={() => onChange((prev) => ({ ...prev, hasMedian: false }))}
              className={`py-2 text-xs font-medium rounded transition-colors min-h-[38px] cursor-pointer disabled:opacity-50 ${
                !config.hasMedian || !meta.supportsMedian
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              無分隔島
            </button>
            <button
              type="button"
              disabled={!meta.supportsMedian}
              onClick={() => onChange((prev) => ({ ...prev, hasMedian: true }))}
              className={`py-2 text-xs font-medium rounded transition-colors min-h-[38px] cursor-pointer disabled:opacity-50 ${
                config.hasMedian && meta.supportsMedian
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              有中央分隔島
            </button>
          </div>
        </div>

        {/* Occupied Lane (Only for 4+ Lane Roads) */}
        {config.roadType === 'four_plus_lane' && (
          <div className="pt-4 border-t border-slate-200">
            <span className="block text-xs font-semibold text-slate-900 mb-2">
              施工占用車道位置
            </span>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() =>
                  onChange((prev) => ({ ...prev, occupiedLane: 'outer' }))
                }
                className={`py-2 text-xs font-medium rounded transition-colors min-h-[38px] cursor-pointer ${
                  config.occupiedLane !== 'inner'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                外側車道（靠路肩）
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange((prev) => ({ ...prev, occupiedLane: 'inner' }))
                }
                className={`py-2 text-xs font-medium rounded transition-colors min-h-[38px] cursor-pointer ${
                  config.occupiedLane === 'inner'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                內側車道（靠中央）
              </button>
            </div>
          </div>
        )}

        {/* Speed Limit & Work Zone Length */}
        <div className="pt-4 border-t border-slate-200 space-y-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-900">
                道路速限（計算漸變段 L）
              </span>
              <span className="text-xs font-mono tabular-nums font-semibold text-orange-700">
                {config.speedLimit} km/h
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {SPEED_LIMITS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({ ...prev, speedLimit: spd }))
                  }
                  className={`py-2 text-xs font-mono tabular-nums font-semibold rounded border transition-colors min-h-[38px] cursor-pointer ${
                    config.speedLimit === spd
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {spd}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="work-zone-length"
                className="text-xs font-semibold text-slate-900"
              >
                施工區長度（Wz）
              </label>
              <span className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                {config.workZoneLength} 公尺
              </span>
            </div>
            <input
              id="work-zone-length"
              type="range"
              min={10}
              max={100}
              step={5}
              value={config.workZoneLength}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  workZoneLength: Number(e.target.value),
                }))
              }
              className="w-full accent-orange-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono tabular-nums text-slate-400 mt-0.5">
              <span>10m</span>
              <span>40m</span>
              <span>70m</span>
              <span>100m</span>
            </div>
          </div>

          {/* Day / Night Mode */}
          <div>
            <span className="block text-xs font-semibold text-slate-900 mb-2">
              施工時段與照明設定
            </span>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() =>
                  onChange((prev) => ({ ...prev, timeMode: 'day' }))
                }
                className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded transition-colors min-h-[38px] cursor-pointer ${
                  config.timeMode === 'day'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                日間施工
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange((prev) => ({ ...prev, timeMode: 'night' }))
                }
                className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded transition-colors min-h-[38px] cursor-pointer ${
                  config.timeMode === 'night'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                夜間強化照明
              </button>
            </div>
          </div>
        </div>

        {/* Collapsible Project Info Fields for Title Block & Print Report */}
        <div className="pt-4 border-t border-slate-200">
          <button
            type="button"
            onClick={() => setShowProjectFields((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            <span>工程名稱與路段資訊（圖面表頭）</span>
            {showProjectFields ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {showProjectFields && (
            <div className="mt-3 space-y-2.5">
              <div>
                <label
                  htmlFor="project-name-input"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  工程名稱
                </label>
                <input
                  id="project-name-input"
                  type="text"
                  value={config.projectName}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      projectName: e.target.value,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white text-slate-900 focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label
                  htmlFor="road-section-input"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  施工路段／地址
                </label>
                <input
                  id="road-section-input"
                  type="text"
                  value={config.roadSection}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      roadSection: e.target.value,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white text-slate-900 focus:outline-none focus:border-orange-500"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
