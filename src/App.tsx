import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  Upload,
  X,
} from 'lucide-react';
import type { RoadAnalysisResult, RoadConfig } from './types/traffic.ts';
import {
  computeTrafficLayout,
  DEFAULT_ROAD_CONFIG,
  ROAD_TYPE_META,
} from './utils/trafficEngine.ts';
import {
  compressImageFile,
  downloadBomCsv,
  downloadPngFromSvgElement,
  downloadPrintableHtmlReport,
} from './utils/exportHelpers.ts';
import { ControlSidebar } from './components/ControlSidebar.tsx';
import { CadPlanSvg } from './components/CadPlanSvg.tsx';
import { AiSchematicView } from './components/AiSchematicView.tsx';
import { EquipmentTable } from './components/EquipmentTable.tsx';

type ActiveView = 'plan' | 'schematic' | 'bom' | 'all';

const NAV_ITEMS: Array<{ id: ActiveView; label: string }> = [
  { id: 'plan', label: '平面施工圖' },
  { id: 'schematic', label: 'AI 示意圖' },
  { id: 'bom', label: '器材數量表' },
  { id: 'all', label: '完整報表' },
];

export default function App() {
  const [config, setConfig] = useState<RoadConfig>(DEFAULT_ROAD_CONFIG);
  const [activeView, setActiveView] = useState<ActiveView>('plan');
  const [highlightedCategory, setHighlightedCategory] = useState<string | null>(
    null
  );

  // Uploaded road photo & AI analysis state
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<RoadAnalysisResult | null>(null);
  const [dragging, setDragging] = useState<boolean>(false);
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const analysisReqIdRef = useRef<number>(0);
  const printCadSvgRef = useRef<SVGSVGElement | null>(null);
  const printSchematicSvgRef = useRef<SVGSVGElement | null>(null);

  const layout = useMemo(() => computeTrafficLayout(config), [config]);
  const meta = ROAD_TYPE_META[config.roadType];
  const hasPhoto = Boolean(photoDataUrl);

  const runRoadAnalysis = async (
    base64: string,
    mimeType: string,
    currentConfig: RoadConfig,
    reqId: number
  ) => {
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const res = await fetch('/api/analyze-road', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          currentRoadType: currentConfig.roadType,
          currentHasMedian: currentConfig.hasMedian,
        }),
      });
      const data = await res.json();
      if (reqId !== analysisReqIdRef.current) return;
      if (!res.ok) {
        throw new Error(data?.error || `伺服器回應錯誤 (${res.status})`);
      }
      const result = data as RoadAnalysisResult;
      setAnalysis(result);
      const targetMeta = ROAD_TYPE_META[result.detectedRoadType];
      setConfig((prev) => ({
        ...prev,
        roadType: result.detectedRoadType,
        hasMedian: targetMeta.supportsMedian ? result.detectedHasMedian : false,
        speedLimit: result.estimatedSpeedLimit,
        occupiedLane:
          result.detectedRoadType === 'intersection' ? 'corner' : 'outer',
      }));
    } catch (err) {
      if (reqId !== analysisReqIdRef.current) return;
      setAnalysisError(
        err instanceof Error
          ? err.message
          : '無法連線至 AI 分析服務，請自行選擇道路條件。'
      );
    } finally {
      if (reqId === analysisReqIdRef.current) {
        setAnalyzing(false);
      }
    }
  };

  const handleFileSelected = async (file: File) => {
    const reqId = ++analysisReqIdRef.current;
    setAnalysisError(null);
    setAnalysis(null);
    try {
      const compressed = await compressImageFile(file, 1280, 0.82);
      if (reqId !== analysisReqIdRef.current) return;
      setPhotoDataUrl(compressed.dataUrl);
      void runRoadAnalysis(compressed.base64, compressed.mimeType, config, reqId);
    } catch (err) {
      if (reqId !== analysisReqIdRef.current) return;
      setAnalysisError(
        err instanceof Error ? err.message : '圖片讀取失敗，請更換檔案再試。'
      );
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFileSelected(file);
    }
    e.target.value = '';
  };

  const handleTriggerUpload = () => {
    fileInputRef.current?.click();
  };

  const handleRemovePhoto = () => {
    analysisReqIdRef.current += 1;
    setPhotoDataUrl(null);
    setAnalyzing(false);
    setAnalysis(null);
    setAnalysisError(null);
  };

  const handleApplyAiRecommendation = () => {
    if (!analysis) return;
    const targetMeta = ROAD_TYPE_META[analysis.detectedRoadType];
    setConfig((prev) => ({
      ...prev,
      roadType: analysis.detectedRoadType,
      hasMedian: targetMeta.supportsMedian ? analysis.detectedHasMedian : false,
      speedLimit: analysis.estimatedSpeedLimit,
      occupiedLane:
        analysis.detectedRoadType === 'intersection' ? 'corner' : 'outer',
    }));
  };

  const handlePrint = () => {
    let didBeforePrint = false;
    const onBeforePrint = () => {
      didBeforePrint = true;
    };
    window.addEventListener('beforeprint', onBeforePrint, { once: true });
    try {
      window.print();
    } catch {
      // Embedded iframe or mobile webview may block window.print()
    }
    window.setTimeout(() => {
      window.removeEventListener('beforeprint', onBeforePrint);
      if (!didBeforePrint) {
        setShowPrintModal(true);
      }
    }, 180);
  };

  const handleDownloadPrintableReport = () => {
    downloadPrintableHtmlReport({
      config,
      layout,
      photoDataUrl,
      analysis,
      cadSvgEl: printCadSvgRef.current,
      perspectiveSvgEl: printSchematicSvgRef.current,
    });
  };

  const handleLandingDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(true);
  };

  const handleLandingDragLeave = () => {
    setDragging(false);
  };

  const handleLandingDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      handleFileSelected(file);
    }
  };

  const coneItem = layout.bomItems.find((b) => b.id === 'cones');
  const barricadeItem = layout.bomItems.find((b) => b.id === 'barricades');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Shared Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleInputChange}
        className="hidden"
        aria-label="上傳現場道路照片"
      />

      {/* Top Navigation Bar: Strict 3-Zone Contract */}
      <header className="no-print sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-8">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveView('plan');
          }}
          className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          道安佈設系統
        </a>

        {hasPhoto ? (
          <nav
            aria-label="主檢視導覽"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-orange-600 text-slate-900 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        ) : (
          <div className="hidden md:block" />
        )}

        <div className="flex items-center shrink-0">
          {hasPhoto ? (
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              列印報表
            </button>
          ) : (
            <button
              type="button"
              onClick={handleTriggerUpload}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 rounded-md hover:bg-orange-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              上傳道路照片
            </button>
          )}
        </div>
      </header>

      {/* Mobile View Switcher (Only shown after a photo is uploaded) */}
      {hasPhoto && (
        <div className="no-print md:hidden bg-white border-b border-slate-200 px-3 py-2 flex items-center gap-1 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={`mob-${item.id}`}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Print-Only Formal Engineering Header */}
      {hasPhoto && (
        <div className="hidden print-only border-b-2 border-slate-900 pb-3 mb-5">
          <div className="flex items-end justify-between">
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                市區道路施工交通維持安全設施佈放報表
              </h1>
              <p className="text-xs text-slate-600 mt-1">
                工程名稱：{config.projectName || '市區道路工程'} ｜ 施工路段：
                {config.roadSection || '未填寫'} ｜ 適用依據：{layout.distances.scenarioRef}
              </p>
            </div>
            <div className="text-right text-xs font-mono tabular-nums text-slate-600">
              <p>製表日期：{new Date().toLocaleDateString('zh-TW')}</p>
              <p>{layout.summaryLabel}</p>
            </div>
          </div>
        </div>
      )}

      {/* Main Responsive Workspace */}
      {!hasPhoto ? (
        <main
          id="top"
          className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-20 flex flex-col justify-center"
        >
          <div className="text-center mb-8">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              市區道路安全設施佈放規劃
            </h1>
            <p className="text-sm text-slate-600 mt-2.5 max-w-xl mx-auto leading-relaxed">
              請先上傳施工現場道路照片，系統將依台灣交通維持法規自動進行路況判讀，並產生平面施工圖、立體示意圖與器材數量表。
            </p>
          </div>

          <div
            onDragOver={handleLandingDragOver}
            onDragLeave={handleLandingDragLeave}
            onDrop={handleLandingDrop}
            onClick={handleTriggerUpload}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleTriggerUpload();
              }
            }}
            className={`bg-white border-2 border-dashed rounded-xl px-6 py-12 sm:py-16 text-center transition-colors cursor-pointer ${
              dragging
                ? 'border-orange-500 bg-orange-50/70'
                : 'border-slate-300 hover:border-orange-500 hover:bg-slate-50/50'
            }`}
          >
            <div className="w-12 h-12 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto mb-4">
              <Camera className="w-6 h-6 text-slate-600" />
            </div>
            <p className="text-base font-semibold text-slate-900">
              點擊上傳或拖曳現場道路照片
            </p>
            <p className="text-xs text-slate-500 mt-1.5">
              支援 JPG、PNG、WEBP 或手機現場拍攝，僅用於路況判讀與圖面參考
            </p>
            <span className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 rounded-md hover:bg-orange-700 transition-colors min-h-[44px]">
              <Upload className="w-4 h-4" />
              選擇或拍攝道路照片
            </span>
          </div>

          {analysisError && (
            <div className="mt-4 p-3.5 border border-red-200 bg-red-50 rounded-md text-xs text-red-800 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{analysisError}</span>
            </div>
          )}

          <div className="mt-8 pt-6 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600">
            <div className="flex items-start gap-2.5">
              <span className="font-mono font-bold text-orange-600 shrink-0">01</span>
              <span>上傳或拍攝施工現場照片，自動辨識道路類型與分隔島</span>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="font-mono font-bold text-orange-600 shrink-0">02</span>
              <span>可依實務微調單行道、雙車道、四車道以上或交叉路口條件</span>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="font-mono font-bold text-orange-600 shrink-0">03</span>
              <span>顯示施工圖、示意圖與器材數量表</span>
            </div>
          </div>
        </main>
      ) : (
        <main
          id="top"
          className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5 lg:py-6 flex flex-col lg:flex-row gap-6 items-start"
        >
          {/* Left Engineering Control Panel */}
          <ControlSidebar
            config={config}
            onChange={setConfig}
            photoDataUrl={photoDataUrl}
            analyzing={analyzing}
            analysisError={analysisError}
            analysis={analysis}
            onTriggerUpload={handleTriggerUpload}
            onRemovePhoto={handleRemovePhoto}
            onDropFile={handleFileSelected}
          />

          {/* Right Primary Engineering Stage */}
        <div className="flex-1 min-w-0 w-full space-y-6">
          {/* Clean Unboxed Engineering Summary Header */}
          <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                {meta.shortLabel}安全設施佈放規劃
              </h1>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 mt-1">
                <span>
                  {meta.supportsMedian
                    ? config.hasMedian
                      ? '有實體中央分隔島'
                      : '無中央分隔島'
                    : '單線窄道管制'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  停車視距 D={layout.distances.stoppingSightDistanceM}m
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  漸變 L={layout.distances.taperLengthM}m
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  緩衝 B={layout.distances.bufferLengthM}m
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  總管制長 {layout.distances.totalControlLengthM}m
                </span>
              </div>
            </div>

            {/* Compact Tabular Key Readouts */}
            <div className="flex items-center gap-6 shrink-0 text-right">
              <div>
                <p className="text-[11px] text-slate-500">反光交通錐</p>
                <p className="text-lg font-mono tabular-nums font-bold text-orange-600">
                  {coneItem?.quantity ?? 0}{' '}
                  <span className="text-xs font-normal text-slate-500">支</span>
                </p>
              </div>
              <div className="h-7 w-px bg-slate-200" aria-hidden="true" />
              <div>
                <p className="text-[11px] text-slate-500">活動型拒馬</p>
                <p className="text-lg font-mono tabular-nums font-bold text-slate-900">
                  {barricadeItem?.quantity ?? 0}{' '}
                  <span className="text-xs font-normal text-slate-500">座</span>
                </p>
              </div>
              <div className="h-7 w-px bg-slate-200" aria-hidden="true" />
              <div>
                <p className="text-[11px] text-slate-500">預告標誌</p>
                <p className="text-lg font-mono tabular-nums font-bold text-slate-900">
                  {layout.distances.advanceSignFarM}
                  <span className="text-xs font-normal text-slate-500">m</span>
                </p>
              </div>
            </div>
          </div>

          {/* Interactive Viewports (On Screen) */}
          <div className="no-print space-y-6">
            {(activeView === 'plan' || activeView === 'all') && (
              <CadPlanSvg
                config={config}
                layout={layout}
                highlightedCategory={highlightedCategory}
                onSelectCategory={setHighlightedCategory}
              />
            )}

            {(activeView === 'schematic' || activeView === 'all') && (
              <AiSchematicView
                config={config}
                layout={layout}
                photoDataUrl={photoDataUrl}
                analyzing={analyzing}
                analysisError={analysisError}
                analysis={analysis}
                onTriggerUpload={handleTriggerUpload}
                onApplyAiRecommendation={handleApplyAiRecommendation}
              />
            )}

            {(activeView === 'bom' || activeView === 'all') && (
              <EquipmentTable
                config={config}
                layout={layout}
                highlightedCategory={highlightedCategory}
                onSelectCategory={setHighlightedCategory}
                onSpareRatioChange={(ratio) =>
                  setConfig((prev) => ({ ...prev, spareRatio: ratio }))
                }
              />
            )}

            {/* Quick Inline BOM Preview below 2D Plan when viewing 'plan' only (desktop/tablet only; mobile uses dedicated BOM tab) */}
            {activeView === 'plan' && (
              <div className="hidden md:block">
                <EquipmentTable
                  config={config}
                  layout={layout}
                  highlightedCategory={highlightedCategory}
                  onSelectCategory={setHighlightedCategory}
                  onSpareRatioChange={(ratio) =>
                    setConfig((prev) => ({ ...prev, spareRatio: ratio }))
                  }
                />
              </div>
            )}
          </div>

          {/* Complete Print-Only Report Assembly (Always prints 2D Plan + Schematic + BOM) */}
          <div className="hidden print-only space-y-6">
            <div className="print-avoid-break">
              <CadPlanSvg
                config={config}
                layout={layout}
                highlightedCategory={null}
                svgRefExternal={printCadSvgRef}
              />
            </div>
            <div className="print-break-before">
              <AiSchematicView
                config={config}
                layout={layout}
                photoDataUrl={photoDataUrl}
                analyzing={false}
                analysisError={null}
                analysis={analysis}
                onTriggerUpload={handleTriggerUpload}
                onApplyAiRecommendation={handleApplyAiRecommendation}
                perspectiveSvgRefExternal={printSchematicSvgRef}
              />
            </div>
            <div className="print-break-before">
              <EquipmentTable
                config={config}
                layout={layout}
                highlightedCategory={null}
                onSelectCategory={() => {}}
                onSpareRatioChange={() => {}}
              />
            </div>
          </div>
          </div>
        </main>
      )}

      {/* Print / Export Fallback Dialog when browser iframe blocks window.print() */}
      {showPrintModal && hasPhoto && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="print-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full overflow-hidden shadow-xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
              <h2 id="print-modal-title" className="text-sm font-semibold text-slate-900">
                報表列印與匯出
              </h2>
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
                aria-label="關閉視窗"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                目前瀏覽器或預覽視窗限制直接呼叫系統列印對話框。請下載完整報表檔案後以瀏覽器開啟列印或存為 PDF，亦可直接匯出圖檔與器材清單：
              </p>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleDownloadPrintableReport}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-orange-600 rounded-md hover:bg-orange-700 transition-colors min-h-[42px] cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  下載完整可列印報表（HTML，含圖面與器材表）
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadPngFromSvgElement(
                        printCadSvgRef.current,
                        `2D平面施工圖_${meta.shortLabel}_${new Date().toISOString().slice(0, 10)}.png`,
                        2
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 min-h-[40px] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    2D 施工圖 PNG
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadPngFromSvgElement(
                        printSchematicSvgRef.current,
                        `立體透視示意圖_${meta.shortLabel}_${new Date().toISOString().slice(0, 10)}.png`,
                        2
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 min-h-[40px] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    透視示意圖 PNG
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    downloadBomCsv(layout.bomItems, config, layout.distances)
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 min-h-[40px] cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  匯出安全設施器材數量表（CSV）
                </button>
              </div>
            </div>
            <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                若在新分頁開啟本網站，按列印即可直接輸出 PDF
              </span>
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                關閉
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quiet Footer */}
      <footer className="no-print border-t border-slate-200 bg-white mt-12">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            法規依據：《道路交通標誌標線號誌設置規則》(115.03.11)、《交通工程規範》（條文／解說）、《設置參考指引》(113.12)；實際施工仍應依主管機關核定交維計畫辦理。
          </span>
          <span className="whitespace-nowrap shrink-0">
            市區道路安全設施佈放規劃系統
          </span>
        </div>
        <div className="border-t border-slate-100 bg-slate-50/70 px-4 sm:px-6 py-2.5 text-center text-xs text-slate-500">
          Copyright © 2026 輔英科技大學 All Rights Reserved
        </div>
      </footer>
    </div>
  );
}
