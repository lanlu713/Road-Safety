import React, { useMemo, useState } from 'react';
import { BookOpen, Check, Copy, FileSpreadsheet, ShieldCheck } from 'lucide-react';
import type { BomCategory, LayoutResult, RoadConfig } from '../types/traffic.ts';
import { REGULATION_SOURCES } from '../data/regulationsKnowledgeBase.ts';
import {
  downloadBomCsv,
  formatBomPlainText,
} from '../utils/exportHelpers.ts';

interface EquipmentTableProps {
  config: RoadConfig;
  layout: LayoutResult;
  highlightedCategory: string | null;
  onSelectCategory: (category: string | null) => void;
  onSpareRatioChange: (ratio: number) => void;
}

const CATEGORIES: Array<'全部' | BomCategory> = [
  '全部',
  '槽化導引',
  '標誌牌面',
  '警示照明',
  '人員防護',
];

export const EquipmentTable: React.FC<EquipmentTableProps> = ({
  config,
  layout,
  highlightedCategory,
  onSelectCategory,
  onSpareRatioChange,
}) => {
  const [copied, setCopied] = useState(false);

  const activeFilter = (highlightedCategory as BomCategory | null) ?? '全部';
  const { distances } = layout;

  const filteredItems = useMemo(() => {
    if (activeFilter === '全部') return layout.bomItems;
    return layout.bomItems.filter((item) => item.category === activeFilter);
  }, [layout.bomItems, activeFilter]);

  const totalUnits = useMemo(
    () => layout.bomItems.reduce((acc, item) => acc + item.quantity, 0),
    [layout.bomItems]
  );

  const handleCopyText = async () => {
    const text = formatBomPlainText(layout.bomItems, config, layout.distances);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="space-y-6">
      {/* Main BOM Engineering Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              安全設施器材數量表（BOM）
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
              共 {layout.bomItems.length} 項設施 · 總件數 {totalUnits} · 含備品率 {config.spareRatio}% · {distances.scenarioRef}
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            {/* Spare Ratio Selector */}
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md border border-slate-200">
              <span className="px-2 text-xs text-slate-600">備品</span>
              {[0, 10, 15].map((ratio) => (
                <button
                  key={`spare-${ratio}`}
                  type="button"
                  onClick={() => onSpareRatioChange(ratio)}
                  className={`px-2 py-1 text-xs font-mono tabular-nums font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    config.spareRatio === ratio
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  +{ratio}%
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleCopyText}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied ? '已複製清單' : '複製文字清單'}
            </button>

            <button
              type="button"
              onClick={() =>
                downloadBomCsv(layout.bomItems, config, layout.distances)
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              匯出 CSV
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="no-print flex items-center gap-1 px-4 py-2 border-b border-slate-200 overflow-x-auto bg-white">
          {CATEGORIES.map((cat) => {
            const isActive = activeFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategory(cat === '全部' ? null : cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-orange-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Responsive Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[880px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4 w-20">編號</th>
                <th className="py-2.5 px-3 w-20">分類</th>
                <th className="py-2.5 px-3">器材品名與標準規格</th>
                <th className="py-2.5 px-3">計算依據與佈設備註</th>
                <th className="py-2.5 px-3 w-48">法規出處</th>
                <th className="py-2.5 px-3 text-right w-20">基準量</th>
                <th className="py-2.5 px-4 text-right w-28">建議準備量</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredItems.map((item) => (
                <tr
                  key={item.id}
                  className="hover:bg-slate-50/80 transition-colors"
                >
                  <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-slate-500 align-top">
                    {item.code}
                  </td>
                  <td className="py-3 px-3 text-xs font-medium text-slate-600 align-top whitespace-nowrap">
                    {item.category}
                  </td>
                  <td className="py-3 px-3 align-top">
                    <p className="font-semibold text-slate-900 text-sm leading-snug">
                      {item.name}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                      {item.spec}
                    </p>
                  </td>
                  <td className="py-3 px-3 align-top">
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {item.formula}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                      {item.note}
                    </p>
                  </td>
                  <td className="py-3 px-3 align-top text-xs text-slate-600 leading-relaxed">
                    {item.citation}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-500 align-top whitespace-nowrap">
                    {item.baseQty} {item.unit}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900 align-top whitespace-nowrap">
                    <span className="text-base text-orange-700">
                      {item.quantity}
                    </span>{' '}
                    <span className="text-xs font-normal text-slate-600">
                      {item.unit}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Taiwan MOTC Statutory Distance & Regulatory Compliance Report */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden print-avoid-break">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-slate-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              法定距離試算依據與交維法規檢核報告
            </h3>
          </div>
          <span className="text-xs font-mono text-slate-600">
            適用佈設情境：{distances.scenarioRef}
          </span>
        </div>

        {/* Statutory Formulas Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-slate-200 border-b border-slate-200">
          <div className="bg-white px-3.5 py-2.5">
            <p className="text-[11px] text-slate-500">安全停車視距 D</p>
            <p className="text-sm font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {distances.stoppingSightDistanceM} m
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">設置規則 §24</p>
          </div>
          <div className="bg-white px-3.5 py-2.5">
            <p className="text-[11px] text-slate-500">號誌辨認距離 D₀</p>
            <p className="text-sm font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {distances.signalRecognitionDistanceM} m
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">設置規則 §201:2</p>
          </div>
          <div className="bg-white px-3.5 py-2.5">
            <p className="text-[11px] text-slate-500">前漸變段 L</p>
            <p className="text-sm font-mono tabular-nums font-semibold text-orange-700 mt-0.5">
              {distances.taperLengthM} m
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Wd×V²/150 (C10.2)</p>
          </div>
          <div className="bg-white px-3.5 py-2.5">
            <p className="text-[11px] text-slate-500">緩衝區段 B</p>
            <p className="text-sm font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {distances.bufferLengthM} m
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">0.4×V (C10.2)</p>
          </div>
          <div className="bg-white px-3.5 py-2.5">
            <p className="text-[11px] text-slate-500">後漸變終止段 T</p>
            <p className="text-sm font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {distances.terminationLengthM} m
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">表 10.2.2 市區</p>
          </div>
          <div className="bg-white px-3.5 py-2.5">
            <p className="text-[11px] text-slate-500">市區漸變長寬比</p>
            <p className="text-sm font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {distances.urbanTaperRatio}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">參考指引表 2.1-1</p>
          </div>
        </div>

        {/* Itemized Regulatory Compliance Checklist */}
        <div className="divide-y divide-slate-200">
          {layout.regulations.map((reg, idx) => (
            <div
              key={`reg-${idx}`}
              className="px-4 py-3 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4"
            >
              <div className="sm:w-56 shrink-0 text-xs">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="font-semibold text-slate-800">
                    {reg.sourceDoc}
                  </span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-slate-700">
                    {reg.code}
                  </span>
                </div>
                <p
                  className={`mt-0.5 ${
                    reg.priority === 'mandatory'
                      ? 'font-semibold text-orange-700'
                      : 'font-medium text-slate-500'
                  }`}
                >
                  {reg.priority === 'mandatory' ? '強制規範' : '實務建議'}
                </p>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-900">
                  {reg.title}
                </p>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  {reg.detail}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Formal Reference Bibliography of All 4 Embedded Official Regulation Documents */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden print-avoid-break">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
          <BookOpen className="w-4 h-4 text-slate-700" />
          <h3 className="text-sm font-semibold text-slate-900">
            本系統內建法規依據出處（交通維持法規知識庫）
          </h3>
        </div>
        <div className="divide-y divide-slate-200">
          {REGULATION_SOURCES.map((doc, idx) => (
            <div
              key={doc.id}
              className="px-4 py-3 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4 text-xs"
            >
              <div className="sm:w-64 shrink-0">
                <p className="font-semibold text-slate-900">
                  <span className="font-mono text-slate-500 mr-1.5">
                    0{idx + 1}.
                  </span>
                  《{doc.fullTitle}》
                </p>
                <p className="text-slate-500 mt-0.5">
                  {doc.authority} · {doc.revisionDate}
                </p>
              </div>
              <p className="flex-1 text-slate-600 leading-relaxed">
                {doc.scope}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
