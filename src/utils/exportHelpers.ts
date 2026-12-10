import type {
  BomItem,
  DistanceMetrics,
  LayoutResult,
  RoadAnalysisResult,
  RoadConfig,
} from '../types/traffic.ts';
import { REGULATION_SOURCES } from '../data/regulationsKnowledgeBase.ts';
import { ROAD_TYPE_META } from './trafficEngine.ts';

export async function compressImageFile(
  file: File,
  maxDimension = 1280,
  quality = 0.82
): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('無法讀取圖片檔案'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('圖片格式不支援或檔案已損毀'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('瀏覽器不支援 Canvas 圖片處理'));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const mimeType = 'image/jpeg';
        const dataUrl = canvas.toDataURL(mimeType, quality);
        const base64 = dataUrl.split(',')[1] ?? '';
        resolve({ dataUrl, base64, mimeType });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function downloadSvgElement(svgEl: SVGSVGElement | null, filename: string): void {
  if (!svgEl) return;
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const serialized = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function downloadPngFromSvgElement(
  svgEl: SVGSVGElement | null,
  filename: string,
  scale = 2
): Promise<void> {
  if (!svgEl) return;
  const viewBox = svgEl.viewBox.baseVal;
  const width = viewBox && viewBox.width > 0 ? viewBox.width : svgEl.clientWidth || 1200;
  const height = viewBox && viewBox.height > 0 ? viewBox.height : svgEl.clientHeight || 680;

  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));

  const serialized = new XMLSerializer().serializeToString(clone);
  const svgBlob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    await new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = width * scale;
        canvas.height = height * scale;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('無法建立 Canvas 匯出上下文'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, width, height);

        const pngUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = pngUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        resolve();
      };
      img.onerror = () => reject(new Error('SVG 轉存 PNG 失敗'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function downloadBomCsv(
  items: BomItem[],
  config: RoadConfig,
  distances: DistanceMetrics
): void {
  const meta = ROAD_TYPE_META[config.roadType];
  const medianStr = meta.supportsMedian ? (config.hasMedian ? '有中央分隔島' : '無分隔島') : '無分隔島';
  const rows: string[][] = [
    ['市區道路安全設施佈放器材數量表（含法定距離與法規出處）'],
    ['工程名稱', config.projectName, '施工路段', config.roadSection, '適用佈設情境', distances.scenarioRef],
    [
      '道路類型',
      meta.shortLabel,
      '中央分隔島',
      medianStr,
      '速限(km/h)',
      String(config.speedLimit),
      '工區長度(m)',
      String(config.workZoneLength),
    ],
    [
      '安全停車視距 D(m)',
      String(distances.stoppingSightDistanceM),
      '前漸變段 L(m)',
      `${distances.taperLengthM} (Wd×V²/150)`,
      '緩衝段 B(m)',
      `${distances.bufferLengthM} (0.4×V)`,
      '後漸變段 T(m)',
      String(distances.terminationLengthM),
    ],
    [
      '施工時段',
      config.timeMode === 'night' ? '夜間施工' : '日間施工',
      '備品率',
      `${config.spareRatio}%`,
      '降速速限(km/h)',
      String(distances.tempSpeedLimitKmh),
      '管制總長(m)',
      String(distances.totalControlLengthM),
    ],
    [],
    ['項次編號', '分類', '器材品名', '規格說明', '計算依據', '法規出處', '基準數量', '含備品數量', '單位', '佈設備註'],
    ...items.map((item) => [
      item.code,
      item.category,
      item.name,
      item.spec,
      item.formula,
      item.citation,
      String(item.baseQty),
      String(item.quantity),
      item.unit,
      item.note,
    ]),
    [],
    ['法規依據出處清單'],
    ...REGULATION_SOURCES.map((doc, idx) => [
      `0${idx + 1}`,
      doc.fullTitle,
      doc.authority,
      doc.revisionDate,
      doc.scope,
    ]),
  ];

  const escapeCsv = (val: string) => {
    if (val.includes(',') || val.includes('"') || val.includes('\n')) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };

  const csvBody = rows.map((r) => r.map(escapeCsv).join(',')).join('\r\n');
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `交維器材數量表_${meta.shortLabel}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function formatBomPlainText(
  items: BomItem[],
  config: RoadConfig,
  distances: DistanceMetrics
): string {
  const meta = ROAD_TYPE_META[config.roadType];
  const medianStr = meta.supportsMedian ? (config.hasMedian ? '有分隔島' : '無分隔島') : '無分隔島';
  const lines = [
    `【${config.projectName || '市區道路施工'} - 交維安全設施器材清單】`,
    `路段：${config.roadSection || '未填寫'}`,
    `適用依據：${distances.scenarioRef}`,
    `條件：${meta.shortLabel} / ${medianStr} / 速限 ${config.speedLimit}→${distances.tempSpeedLimitKmh}km/h / 工區 ${config.workZoneLength}m / ${config.timeMode === 'night' ? '夜間模式' : '日間模式'}`,
    `法定距離：安全停車視距 D=${distances.stoppingSightDistanceM}m(§24)｜預告標誌 ${distances.advanceSignFarM}m・${distances.advanceSignNearM}m｜前漸變 L=${distances.taperLengthM}m(WdV²/150)｜緩衝 B=${distances.bufferLengthM}m(0.4V)｜後漸變 T=${distances.terminationLengthM}m`,
    `----------------------------------------`,
    ...items.map(
      (item, idx) =>
        `${idx + 1}. ${item.name}：${item.quantity} ${item.unit}｜依據：${item.citation}（${item.note}）`
    ),
    `----------------------------------------`,
    `備品率：+${config.spareRatio}%｜系統法規依據出處：`,
    ...REGULATION_SOURCES.map(
      (doc, idx) => `  ${idx + 1}. 《${doc.fullTitle}》（${doc.authority}，${doc.revisionDate}）`
    ),
  ];
  return lines.join('\n');
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function serializeSvgMarkup(svgEl: SVGSVGElement | null): string {
  if (!svgEl) return '';
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.removeAttribute('class');
  clone.setAttribute('style', 'width:100%;height:auto;display:block;border:1px solid #cbd5e1;');
  return new XMLSerializer().serializeToString(clone);
}

export function downloadPrintableHtmlReport(params: {
  config: RoadConfig;
  layout: LayoutResult;
  photoDataUrl: string | null;
  analysis: RoadAnalysisResult | null;
  cadSvgEl: SVGSVGElement | null;
  perspectiveSvgEl: SVGSVGElement | null;
}): void {
  const { config, layout, photoDataUrl, analysis, cadSvgEl, perspectiveSvgEl } = params;
  const meta = ROAD_TYPE_META[config.roadType];
  const { distances } = layout;
  const cadMarkup = serializeSvgMarkup(cadSvgEl);
  const perspectiveMarkup = serializeSvgMarkup(perspectiveSvgEl);
  const dateStr = new Date().toLocaleDateString('zh-TW');

  const bomRowsHtml = layout.bomItems
    .map(
      (item) => `
      <tr>
        <td class="mono">${escapeHtml(item.code)}</td>
        <td>${escapeHtml(item.category)}</td>
        <td><strong>${escapeHtml(item.name)}</strong><div class="sub">${escapeHtml(item.spec)}</div></td>
        <td><div>${escapeHtml(item.formula)}</div><div class="sub">${escapeHtml(item.note)}</div></td>
        <td>${escapeHtml(item.citation)}</td>
        <td class="mono num">${item.baseQty} ${escapeHtml(item.unit)}</td>
        <td class="mono num accent"><strong>${item.quantity}</strong> ${escapeHtml(item.unit)}</td>
      </tr>`
    )
    .join('');

  const regsHtml = layout.regulations
    .map(
      (reg) => `
      <div class="reg-row">
        <div class="reg-meta"><strong>${escapeHtml(reg.sourceDoc)}</strong> · <span class="mono">${escapeHtml(reg.code)}</span> (${reg.priority === 'mandatory' ? '強制規範' : '實務建議'})</div>
        <div><strong>${escapeHtml(reg.title)}</strong><div class="sub">${escapeHtml(reg.detail)}</div></div>
      </div>`
    )
    .join('');

  const sourcesHtml = REGULATION_SOURCES.map(
    (doc, idx) => `
      <div class="reg-row">
        <div class="reg-meta"><strong>0${idx + 1}. 《${escapeHtml(doc.fullTitle)}》</strong><div class="sub">${escapeHtml(doc.authority)} · ${escapeHtml(doc.revisionDate)}</div></div>
        <div class="sub">${escapeHtml(doc.scope)}</div>
      </div>`
  ).join('');

  const html = `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>交維安全設施佈放報表 - ${escapeHtml(meta.shortLabel)}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: "Noto Sans TC", system-ui, -apple-system, sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 20px; line-height: 1.5; }
    .toolbar { max-width: 1120px; margin: 0 auto 16px; padding: 12px 16px; background: #0f172a; color: #fff; border-radius: 8px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .toolbar button { background: #ea580c; color: #fff; border: 0; border-radius: 6px; padding: 8px 16px; font-size: 13px; font-weight: 600; cursor: pointer; }
    .sheet { max-width: 1120px; margin: 0 auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 24px; }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 18px; gap: 12px; flex-wrap: wrap; }
    h1 { font-size: 20px; margin: 0; }
    h2 { font-size: 14px; margin: 18px 0 8px; padding-left: 8px; border-left: 3px solid #ea580c; }
    .sub { font-size: 11.5px; color: #475569; margin-top: 2px; }
    .mono { font-family: ui-monospace, Menlo, monospace; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
    .card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px; background: #fff; }
    .photo { width: 100%; max-height: 280px; object-fit: cover; border-radius: 4px; border: 1px solid #e2e8f0; }
    .metrics { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin-bottom: 14px; }
    .metric { border: 1px solid #e2e8f0; padding: 8px 10px; border-radius: 4px; background: #f8fafc; }
    .metric .k { font-size: 11px; color: #64748b; }
    .metric .v { font-size: 14px; font-weight: 700; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 8px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 600; }
    .num { text-align: right; white-space: nowrap; }
    .accent { color: #c2410c; }
    .reg-row { border-top: 1px solid #e2e8f0; padding: 8px 0; font-size: 12px; }
    .reg-row:first-child { border-top: 0; }
    .reg-meta { margin-bottom: 2px; }
    .page-break { page-break-before: always; break-before: page; }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none !important; }
      .sheet { border: 0; border-radius: 0; padding: 0; max-width: none; }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
    @media (max-width: 760px) {
      .grid-2 { grid-template-columns: 1fr; }
      .metrics { grid-template-columns: repeat(2, 1fr); }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span style="font-size:13px;">市區道路施工交通維持完整報表（可直接列印或儲存為 PDF）</span>
    <button onclick="window.print()">立即列印 / 另存為 PDF</button>
  </div>
  <div class="sheet">
    <div class="header">
      <div>
        <h1>市區道路施工交通維持安全設施佈放報表</h1>
        <div class="sub">工程名稱：${escapeHtml(config.projectName || '未填寫')} ｜ 施工路段：${escapeHtml(config.roadSection || '未填寫')} ｜ 適用依據：${escapeHtml(distances.scenarioRef)}</div>
      </div>
      <div class="sub mono" style="text-align:right;">
        <div>製表日期：${escapeHtml(dateStr)}</div>
        <div>${escapeHtml(layout.summaryLabel)}</div>
      </div>
    </div>

    <h2>一、2D 標準平面配置圖</h2>
    <div class="card">${cadMarkup || '<div class="sub">（平面圖未產生）</div>'}</div>

    <div class="page-break"></div>
    <h2>二、用路人視角立體示意圖與現場照片判讀</h2>
    <div class="grid-2">
      <div class="card">
        <div style="font-size:12px;font-weight:700;margin-bottom:8px;">動態立體透視示意圖（用路人進場視角）</div>
        ${perspectiveMarkup}
      </div>
      <div class="card">
        <div style="font-size:12px;font-weight:700;margin-bottom:8px;">現場道路照片與路況摘要</div>
        ${photoDataUrl ? `<img class="photo" src="${photoDataUrl}" alt="現場道路照片" />` : '<div class="sub">（未附照片）</div>'}
        ${analysis ? `<p class="sub" style="margin-top:8px;color:#0f172a;">${escapeHtml(analysis.roadSummary)}</p>` : ''}
      </div>
    </div>

    <div class="page-break"></div>
    <h2>三、法定距離依據與安全設施器材數量表（BOM）</h2>
    <div class="metrics">
      <div class="metric"><div class="k">安全停車視距 D</div><div class="v mono">${distances.stoppingSightDistanceM} m</div></div>
      <div class="metric"><div class="k">號誌辨認距離 D₀</div><div class="v mono">${distances.signalRecognitionDistanceM} m</div></div>
      <div class="metric"><div class="k">前漸變段 L</div><div class="v mono accent">${distances.taperLengthM} m</div></div>
      <div class="metric"><div class="k">緩衝區段 B</div><div class="v mono">${distances.bufferLengthM} m</div></div>
      <div class="metric"><div class="k">後漸變段 T</div><div class="v mono">${distances.terminationLengthM} m</div></div>
      <div class="metric"><div class="k">管制總長</div><div class="v mono">${distances.totalControlLengthM} m</div></div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:68px;">編號</th>
          <th style="width:68px;">分類</th>
          <th>器材品名與標準規格</th>
          <th>計算依據與佈設備註</th>
          <th style="width:180px;">法規出處</th>
          <th style="width:72px;" class="num">基準量</th>
          <th style="width:88px;" class="num">建議數量</th>
        </tr>
      </thead>
      <tbody>${bomRowsHtml}</tbody>
    </table>

    <h2>四、交維法規檢核重點與內建法規出處</h2>
    <div class="card" style="margin-bottom:12px;">${regsHtml}</div>
    <div class="card">${sourcesHtml}</div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `交維完整報表_${meta.shortLabel}_${new Date().toISOString().slice(0, 10)}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
