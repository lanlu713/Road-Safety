import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { GEMINI_REGULATION_SYSTEM_KNOWLEDGE } from './src/data/regulationsKnowledgeBase.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

function createGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const VALID_ROAD_TYPES = new Set([
  'single_narrow',
  'two_lane',
  'four_plus_lane',
  'intersection',
]);

const VALID_SPEEDS = new Set([30, 40, 50, 60]);

async function startServer() {
  const app = express();

  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/analyze-road', async (req, res) => {
    try {
      const { imageBase64, mimeType, currentRoadType, currentHasMedian } = req.body ?? {};

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({
          error: '請先上傳有效的現場道路照片再進行分析。',
        });
        return;
      }

      const safeMime =
        typeof mimeType === 'string' && mimeType.startsWith('image/')
          ? mimeType
          : 'image/jpeg';

      const ai = createGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            '伺服器尚未設定 AI 分析服務金鑰，請確認環境設定後再試。您仍可手動選擇路型與分隔島即時繪製平面施工圖與器材表。',
        });
        return;
      }

      const systemInstruction = `你是台灣資深交通工程與道路施工交通維持（交維）技師。你必須嚴格依據以下四份中華民國官方交通法規與技術規範進行現場照片判讀、安全距離核對、設施建議與法規條文引用，不得憑空捏造條文或違背下列數據標準：

${GEMINI_REGULATION_SYSTEM_KNOWLEDGE}

請根據使用者上傳的現場道路照片，客觀判讀道路幾何、標線號誌、分隔島、人行道與環境風險，並以繁體中文輸出結構化 JSON：
1. detectedRoadType 必須為下列四種之一：
   - "single_narrow": 單行道、窄巷或路寬小於 8 公尺之單車道
   - "two_lane": 雙向各一車道（共兩車道）之一般市區道路
   - "four_plus_lane": 雙向四車道以上之主要幹道或寬闊大道
   - "intersection": 明顯處於十字路口、T 字路口或含行人穿越道之交叉口
2. detectedHasMedian: 判斷照片中是否具有實體中央分隔島（水泥緣石、綠帶、護欄分隔島為 true；僅雙黃線或無分隔為 false）。
3. estimatedSpeedLimit: 依台灣市區道路特徵估計合理速限（30、40、50 或 60）。
4. roadSummary: 90–150 字簡潔專業的現場路況判讀摘要（描述車道配置、分隔島/島頭設施、標線/行穿線、路肩停車、人行道與視距狀況，並點出對應之安全停車視距 D 與前漸變段/緩衝段法規依據）。
5. hazards: 列出 3 到 4 個照片中肉眼可見的施工風險或佈設重點，並給出在照片中的相對百分比座標 x (15–85) 與 y (20–82)，方便在原圖上疊加標註點（不修改原圖），每點建議須融入具體法規數字（如行穿線退縮2-3m、交通錐高度≥70cm、活動型拒馬橙白斜紋、旗手距工區20-50m等）。
6. placementRecommendations: 列出 4 到 5 條具體可執行的台灣市區施工安全設施佈設建議，每條須明確標註對應法規出處（例如「依《設置規則》§140」、「依《交工規範解說》C10.2 範例 5」）。
7. citedRegulations: 列出 3 到 5 條本次照片判讀與佈設最直接適用的法規出處清單（每項含 source 文件名稱、article 條文/章節/圖表編號、reason 適用本現場之具體原因）。`;

      const userPrompt = `請嚴格依據系統內建之四份台灣交通維持法規文件，分析這張市區道路現場照片。使用者目前預設選擇的路型為「${String(currentRoadType ?? 'two_lane')}」、分隔島為「${Boolean(currentHasMedian) ? '有' : '無'}」。請以照片實際畫面為主進行專業判讀、指出具體法規數據與條文出處，並回傳 JSON。`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: imageBase64,
              },
            },
            {
              text: userPrompt,
            },
          ],
        },
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedRoadType: {
                type: Type.STRING,
                description:
                  'One of: single_narrow, two_lane, four_plus_lane, intersection',
              },
              detectedHasMedian: {
                type: Type.BOOLEAN,
                description: 'Whether a physical central median island is visible',
              },
              estimatedSpeedLimit: {
                type: Type.INTEGER,
                description: 'Estimated urban speed limit in km/h: 30, 40, 50, or 60',
              },
              roadSummary: {
                type: Type.STRING,
                description: 'Concise Traditional Chinese road condition summary citing statutory distances',
              },
              hazards: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    x: {
                      type: Type.NUMBER,
                      description: 'Horizontal position percentage 15 to 85 on the photo',
                    },
                    y: {
                      type: Type.NUMBER,
                      description: 'Vertical position percentage 20 to 82 on the photo',
                    },
                    title: {
                      type: Type.STRING,
                      description: 'Short hazard or placement callout title (<= 14 chars)',
                    },
                    severity: {
                      type: Type.STRING,
                      description: 'high, medium, or low',
                    },
                    advice: {
                      type: Type.STRING,
                      description: 'Concrete safety action referencing the attached regulations',
                    },
                  },
                  required: ['x', 'y', 'title', 'severity', 'advice'],
                },
              },
              placementRecommendations: {
                type: Type.ARRAY,
                items: {
                  type: Type.STRING,
                },
                description: '4 to 5 actionable placement recommendations with explicit legal citations in Traditional Chinese',
              },
              citedRegulations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    source: {
                      type: Type.STRING,
                      description: 'Official regulation document name from the 4 attached files',
                    },
                    article: {
                      type: Type.STRING,
                      description: 'Specific article, chapter, table, or example number (e.g., 第140條、C10.2(三)2、表3.4-1)',
                    },
                    reason: {
                      type: Type.STRING,
                      description: 'Why this article applies to the uploaded road scene',
                    },
                  },
                  required: ['source', 'article', 'reason'],
                },
                description: '3 to 5 directly applicable legal citations from the 4 attached documents',
              },
            },
            required: [
              'detectedRoadType',
              'detectedHasMedian',
              'estimatedSpeedLimit',
              'roadSummary',
              'hazards',
              'placementRecommendations',
              'citedRegulations',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({
          error: 'AI 模型未回傳有效分析內容，請重新點擊分析。',
        });
        return;
      }

      const parsed = JSON.parse(rawText);

      const detectedRoadType = VALID_ROAD_TYPES.has(parsed.detectedRoadType)
        ? parsed.detectedRoadType
        : 'two_lane';

      const rawSpeed = Number(parsed.estimatedSpeedLimit);
      const estimatedSpeedLimit = VALID_SPEEDS.has(rawSpeed)
        ? rawSpeed
        : rawSpeed <= 35
          ? 30
          : rawSpeed <= 45
            ? 40
            : rawSpeed <= 55
              ? 50
              : 60;

      const hazards = Array.isArray(parsed.hazards)
        ? parsed.hazards.slice(0, 5).map((item: Record<string, unknown>) => ({
            x: Math.max(10, Math.min(90, Number(item.x) || 50)),
            y: Math.max(15, Math.min(85, Number(item.y) || 50)),
            title: String(item.title ?? '現場注意點'),
            severity:
              item.severity === 'high' || item.severity === 'low'
                ? item.severity
                : 'medium',
            advice: String(item.advice ?? ''),
          }))
        : [];

      const placementRecommendations = Array.isArray(parsed.placementRecommendations)
        ? parsed.placementRecommendations.map((s: unknown) => String(s)).filter(Boolean)
        : [];

      const citedRegulations = Array.isArray(parsed.citedRegulations)
        ? parsed.citedRegulations.slice(0, 6).map((item: Record<string, unknown>) => ({
            source: String(item.source ?? '道路交通標誌標線號誌設置規則'),
            article: String(item.article ?? '§139–§145'),
            reason: String(item.reason ?? ''),
          }))
        : [];

      res.json({
        detectedRoadType,
        detectedHasMedian: Boolean(parsed.detectedHasMedian),
        estimatedSpeedLimit,
        roadSummary: String(parsed.roadSummary ?? '已完成現場道路環境判讀。'),
        hazards,
        placementRecommendations,
        citedRegulations,
      });
    } catch (err: unknown) {
      const errorObj = err as { status?: number; message?: string };
      console.error('Error in /api/analyze-road:', err);
      const status = typeof errorObj?.status === 'number' ? errorObj.status : 500;

      if (status === 403 || status === 400) {
        res.status(status).json({
          error:
            'AI 服務金鑰無效或權限不足，請檢查後端環境設定。',
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error: 'AI 分析服務呼叫頻率已達上限，請稍候約 30 秒後再試。',
        });
        return;
      }

      res.status(500).json({
        error:
          '現場照片 AI 分析過程發生錯誤，請確認圖片格式後再試一次。',
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
