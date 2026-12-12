import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const WHAPI_TEXT_ENDPOINT = 'https://gate.whapi.cloud/messages/text';

const SIGNATURE_FOOTER = [
  '━━━━━━━━━━━━━━',
  '*KUVHENEKA*',
  '_Shining a light on jobs, news & opportunities._ ✨',
].join('\n');

const VALID_CATEGORIES = new Set([
  'jobs',
  'news',
  'business',
  'tips',
  'audio',
]);

const CATEGORY_META: Record<
  string,
  { label: string; emoji: string; headerTitle: string; requiredChecks: string[] }
> = {
  jobs: {
    label: 'Job openings',
    emoji: '💼',
    headerTitle: 'JOB OPENING',
    requiredChecks: [
      'Job title',
      'Organization',
      'Location',
      'Application method',
      'Closing date',
    ],
  },
  news: {
    label: 'News and community notices',
    emoji: '📰',
    headerTitle: 'COMMUNITY NOTICE',
    requiredChecks: ['Source attribution', 'What happened / notice summary', 'Date or timeframe', 'Location / affected area'],
  },
  business: {
    label: 'Business spotlights',
    emoji: '🏪',
    headerTitle: 'BUSINESS SPOTLIGHT',
    requiredChecks: [
      'Business name',
      'Service / product',
      'Location',
      'Contact details',
    ],
  },
  tips: {
    label: 'Useful tips and information',
    emoji: '💡',
    headerTitle: 'USEFUL GUIDE',
    requiredChecks: ['Source or authority reference', 'Actionable takeaway', 'Relevant audience / applicability'],
  },
  audio: {
    label: 'Occasional audio of public interest',
    emoji: '🎙️',
    headerTitle: 'PUBLIC INTEREST AUDIO',
    requiredChecks: ['Speaker / source attribution', 'Topic summary', 'Date / context of recording'],
  },
};

const VALID_SLOTS = new Set(['morning', 'midday', 'evening', 'adverts']);

const SLOT_META: Record<string, { time: string; emoji: string; label: string; header: string }> = {
  morning: {
    time: '07:30',
    emoji: '🌅',
    label: 'Morning Brief + Weather Watch',
    header: '🌅 *MORNING BRIEF + WEATHER WATCH*',
  },
  midday: {
    time: '12:30',
    emoji: '☀️',
    label: 'Midday Update',
    header: '☀️ *MIDDAY UPDATE*',
  },
  evening: {
    time: '18:30',
    emoji: '🌆',
    label: 'Evening Review',
    header: '🌆 *EVENING REVIEW*',
  },
  adverts: {
    time: '19:30',
    emoji: '📢',
    label: 'Scheduled advertisements',
    header: '📢 *SCHEDULED ADVERTISEMENT*',
  },
};

const MAX_RAW_CONTENT_CHARS = 25000;
const MAX_SOURCE_CHARS = 500;
const MAX_POST_BODY_CHARS = 65536;

interface AuditResponse {
  status: 'pass' | 'warning' | 'missing_info';
  statusSummary: string;
  detectedAsPromotional: boolean;
  promotionalReason: string;
  editorialFlags: Array<{
    severity: 'critical' | 'warning' | 'info';
    label: string;
    detail: string;
  }>;
  requiredFieldsCheck: Array<{
    field: string;
    present: boolean;
    valueOrNote: string;
  }>;
  factCheckChecklist: Array<{
    claim: string;
    category: 'date' | 'figure' | 'name' | 'location' | 'contact' | 'other';
  }>;
  formattedPost: string;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function normalizeWhatsAppPost(
  rawFormatted: string,
  options: {
    isAdvert: boolean;
    category: string;
    finalSlotId: string;
    source: string;
  },
): string {
  let text = rawFormatted.replace(/\r\n/g, '\n').trim();

  // Strip any partial/duplicate signature footer Gemini may have included so we append the exact one
  text = text
    .replace(/\n*[━─—-]{5,}\s*\n\*?KUVHENEKA\*?[\s\S]*$/i, '')
    .trim();

  const catInfo = CATEGORY_META[options.category] ?? CATEGORY_META.news;

  // Enforce prominent *ADVERT* at top when paid or promotional
  if (options.isAdvert) {
    const startsWithAdvert = /^\*ADVERT\*/i.test(text);
    if (!startsWithAdvert) {
      // Remove any leading unformatted ADVERT line
      text = text.replace(/^(\*?ADVERT\*?\s*[|:\-–—]?\s*)/i, '').trim();
      const hasHeaderLine =
        text.startsWith(catInfo.emoji) || text.startsWith('📢');
      if (hasHeaderLine) {
        text = `*ADVERT* | ${text}`;
      } else {
        text = `*ADVERT* | ${catInfo.emoji} *${catInfo.headerTitle}*\n\n${text}`;
      }
    }
  } else {
    // Ensure non-advert includes 📌 *Source:* when source is provided
    const hasSourceLine = /📌\s*\*?Source:?\*?/i.test(text);
    if (!hasSourceLine && options.source.trim().length > 0) {
      text = `${text}\n\n📌 *Source:* ${options.source.trim()}`;
    }
  }

  return `${text}\n\n${SIGNATURE_FOOTER}`;
}

async function generateWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: unknown }).status)
          : undefined;
      const isRetryable = status === 429 || (status !== undefined && status >= 500);
      if (!isRetryable || attempt === maxRetries) {
        throw err;
      }
      const delayMs = 600 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function extractGeminiError(err: unknown): { status: number; message: string } {
  if (typeof err === 'object' && err !== null) {
    const maybeStatus = 'status' in err ? Number((err as { status?: unknown }).status) : NaN;
    const rawMsg =
      'message' in err && typeof (err as { message?: unknown }).message === 'string'
        ? (err as { message: string }).message
        : 'Unexpected error communicating with Gemini API.';

    if (maybeStatus === 403 || rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API_KEY_INVALID')) {
      return {
        status: 403,
        message: 'Gemini API key error. Please verify your key in Settings > Secrets.',
      };
    }
    if (maybeStatus === 429 || rawMsg.includes('RESOURCE_EXHAUSTED')) {
      return {
        status: 429,
        message: 'Gemini API rate limit reached. Please wait a moment and try again.',
      };
    }
    if (maybeStatus === 404 || rawMsg.includes('NOT_FOUND')) {
      return {
        status: 404,
        message: `Configured Gemini model was not found: ${rawMsg}`,
      };
    }
    const safeStatus = Number.isInteger(maybeStatus) && maybeStatus >= 400 && maybeStatus < 600 ? maybeStatus : 502;
    return { status: safeStatus, message: rawMsg };
  }
  return { status: 502, message: 'Failed to process editorial verification request.' };
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '128kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/weather/zim', async (_req: Request, res: Response) => {
    const stations = [
      { name: 'Zaka', latitude: -20.34, longitude: 31.45, region: 'masvingo_lowveld' },
      { name: 'Masvingo', latitude: -20.07, longitude: 30.83, region: 'masvingo_lowveld' },
      { name: 'Chiredzi', latitude: -21.05, longitude: 31.67, region: 'masvingo_lowveld' },
      { name: 'Bikita', latitude: -20.14, longitude: 31.61, region: 'masvingo_lowveld' },
      { name: 'Harare', latitude: -17.83, longitude: 31.05, region: 'major_cities' },
      { name: 'Bulawayo', latitude: -20.15, longitude: 28.58, region: 'major_cities' },
      { name: 'Mutare', latitude: -18.97, longitude: 32.67, region: 'major_cities' },
      { name: 'Gweru', latitude: -19.45, longitude: 29.82, region: 'major_cities' },
    ] as const;

    const lats = stations.map((s) => s.latitude).join(',');
    const lons = stations.map((s) => s.longitude).join(',');
    const openMeteoUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}` +
      '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weathercode' +
      '&timezone=Africa%2FHarare&forecast_days=1';

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);

      let upstreamRes: globalThis.Response;
      try {
        upstreamRes = await fetch(openMeteoUrl, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }

      if (!upstreamRes.ok) {
        res.status(upstreamRes.status).json({
          error: `Open-Meteo returned HTTP ${upstreamRes.status} ${upstreamRes.statusText}`.trim(),
        });
        return;
      }

      const rawData = (await upstreamRes.json()) as unknown;
      if (!Array.isArray(rawData) || rawData.length !== stations.length) {
        res.status(502).json({
          error: 'Unexpected multi-location forecast response from Open-Meteo.',
        });
        return;
      }

      const readNum = (arr: unknown): number | null => {
        if (!Array.isArray(arr) || arr.length === 0) return null;
        const val = arr[0];
        return typeof val === 'number' && Number.isFinite(val) ? val : null;
      };

      let forecastDate = '';
      const locations = stations.map((station, idx) => {
        const entry = rawData[idx] as Record<string, unknown> | undefined;
        const daily =
          entry && typeof entry.daily === 'object' && entry.daily !== null
            ? (entry.daily as Record<string, unknown>)
            : {};

        if (!forecastDate && Array.isArray(daily.time) && typeof daily.time[0] === 'string') {
          forecastDate = daily.time[0];
        }

        return {
          name: station.name,
          region: station.region,
          maxC: readNum(daily.temperature_2m_max),
          minC: readNum(daily.temperature_2m_min),
          rainProbability: readNum(daily.precipitation_probability_max),
          weatherCode: readNum(daily.weathercode),
        };
      });

      res.json({
        date: forecastDate || new Date().toISOString().slice(0, 10),
        fetchedAt: new Date().toISOString(),
        locations,
      });
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        res.status(504).json({ error: 'Weather request to Open-Meteo timed out.' });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unable to reach Open-Meteo API.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/editorial/verify', async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown> | undefined;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }

      const rawContent = typeof body.rawContent === 'string' ? body.rawContent.trim() : '';
      const source = typeof body.source === 'string' ? body.source.trim() : '';
      const category = typeof body.category === 'string' ? body.category : '';
      const isPaid = body.isPaid === true;
      const selectedSlotId = typeof body.selectedSlotId === 'string' ? body.selectedSlotId : '';

      if (!rawContent) {
        res.status(400).json({ error: 'Please paste raw content before generating a post.' });
        return;
      }
      if (rawContent.length > MAX_RAW_CONTENT_CHARS) {
        res.status(400).json({
          error: `Raw content exceeds the maximum length of ${MAX_RAW_CONTENT_CHARS.toLocaleString()} characters.`,
        });
        return;
      }
      if (source.length > MAX_SOURCE_CHARS) {
        res.status(400).json({
          error: `Source field exceeds the maximum length of ${MAX_SOURCE_CHARS} characters.`,
        });
        return;
      }
      if (!VALID_CATEGORIES.has(category)) {
        res.status(400).json({ error: 'Invalid content category selected.' });
        return;
      }
      if (!VALID_SLOTS.has(selectedSlotId)) {
        res.status(400).json({ error: 'Invalid broadcast time slot selected.' });
        return;
      }
      if (!isPaid && !source) {
        res.status(400).json({
          error: 'Source / Reference is mandatory for non-advert posts.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(500).json({
          error: 'GEMINI_API_KEY is not configured on the server. Please check Settings > Secrets.',
        });
        return;
      }

      const catMeta = CATEGORY_META[category];
      const slotMeta = SLOT_META[selectedSlotId];

      const systemInstruction = [
        'You are the Chief Gatekeeper & Senior Editor for "Kuvheneka", a trusted Zimbabwean/Southern African WhatsApp Channel ("Shining a light on jobs, news & opportunities").',
        'Your job is to rigorously audit raw editorial submissions for accuracy, fairness, safety, completeness, and promotional intent, then rewrite verified material into crisp, punchy, mobile-scannable WhatsApp formatting.',
        '',
        'STRICT EDITORIAL RULES:',
        '1. ADVERT & PROMO DETECTION:',
        '   - If the Paid/Sponsored toggle is ON, OR if the raw text is clearly promotional/advertising (e.g., selling goods/services, sales discounts, "buy now", "order today", paid event tickets, commercial brand promotion, affiliate pitches, business self-promotion with pricing/WhatsApp order links), set detectedAsPromotional = true and briefly explain why in promotionalReason.',
        '   - Genuine job vacancies from employers and neutral public-interest community notices are NOT adverts unless the Paid/Sponsored toggle is explicitly ON.',
        '   - When isPaid is true OR detectedAsPromotional is true, the post MUST be treated as an ADVERT: start formattedPost with `*ADVERT* | ' +
          `${catMeta.emoji} *${catMeta.headerTitle}*` +
          '` (or `*ADVERT* | 📢 *SCHEDULED ADVERTISEMENT*` if general advert).',
        '',
        '2. VERIFICATION AUDIT & STATUS:',
        '   - status = "missing_info" if ANY mandatory category field is missing, OR if a non-advert post lacks credible source attribution.',
        '   - status = "warning" if all mandatory fields exist, BUT there are unverified rumors ("word on the street", "allegedly without official source"), sensational/clickbait/alarmist claims, potentially defamatory statements about named individuals/companies, ambiguous dates, expired deadlines, suspicious/scam indicators (e.g., job asking for upfront fees), OR if promotional copy was submitted under a non-advert slot/toggle.',
        '   - status = "pass" ONLY when mandatory fields are present, source is credible (for non-adverts), tone is factual and responsible, and no red flags exist.',
        '   - Never fabricate missing details (do NOT invent closing dates, emails, phone numbers, salaries, or addresses). If a detail is missing, note `[CONFIRM BEFORE PUBLISHING]` inside the formatted post only where strictly helpful, and list it clearly in requiredFieldsCheck.',
        '   - In formattedPost, soften or remove sensational/defamatory phrasing and keep language neutral, factual, dignified, and public-spirited.',
        '',
        '3. REQUIRED FIELDS CHECK:',
        `   - For this submission's category (${catMeta.label}), evaluate these EXACT required fields in requiredFieldsCheck:`,
        ...catMeta.requiredChecks.map((f) => `     * ${f}`),
        '   - Set present = true only if explicitly stated in the raw input (or source field for source attribution). Provide the extracted value or a crisp note explaining what is missing.',
        '',
        '4. FACT-CHECK CHECKLIST:',
        '   - Extract every concrete, verifiable factual claim (specific dates, deadlines, monetary figures, percentages, names of people/organizations, locations/addresses, phone numbers/emails/URLs) as concise, scannable items so the human editor can tick them off before hitting Publish.',
        '   - Return 2 to 10 items depending on input density.',
        '',
        '5. WHATSAPP POST FORMATTER:',
        '   - Target crisp mobile readability: short paragraphs (1–3 lines), blank line spacing, clean bullets (• or relevant restrained emoji markers), WhatsApp-native markup ONLY: *bold*, _italic_, ~strikethrough~. NEVER use Markdown headings (# or ##), NEVER use double asterisks (**bold**), NEVER use Markdown links [text](url) — write raw URLs cleanly.',
        '   - Header line:',
        `     * If NON-advert: start with the selected time-slot header: \`${slotMeta.header}\`, followed on a clean line by a punchy bold headline.`,
        `     * If ADVERT (paid toggle ON or detectedAsPromotional = true): start with \`*ADVERT* | ${catMeta.emoji} *${catMeta.headerTitle}*\` (or \`*ADVERT* | 📢 *SCHEDULED ADVERTISEMENT*\`), followed by a clean bold headline.`,
        '   - Source line: For NON-adverts, include `📌 *Source:* <Source Name or URL>` near the bottom above the footer. For adverts, omit the source line unless attribution is specifically relevant.',
        '   - Do NOT invent hashtags unless clearly useful (prefer zero hashtag spam).',
        '   - Append Kuvheneka signature footer at the very end:',
        SIGNATURE_FOOTER,
      ].join('\n');

      const userPrompt = [
        `Selected Category: ${catMeta.emoji} ${catMeta.label}`,
        `Paid / Sponsored Toggle: ${isPaid ? 'ON (Paid Promotional Post)' : 'OFF (Editorial / Non-Paid)'}`,
        `Selected Broadcast Slot: ${slotMeta.time} — ${slotMeta.emoji} ${slotMeta.label}`,
        `Source / Reference Provided: ${source || '(none provided)'}`,
        '',
        '--- RAW SUBMISSION CONTENT ---',
        rawContent,
        '--- END RAW SUBMISSION ---',
      ].join('\n');

      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: userPrompt,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              required: [
                'status',
                'statusSummary',
                'detectedAsPromotional',
                'promotionalReason',
                'editorialFlags',
                'requiredFieldsCheck',
                'factCheckChecklist',
                'formattedPost',
              ],
              properties: {
                status: {
                  type: Type.STRING,
                  enum: ['pass', 'warning', 'missing_info'],
                  description: 'Overall editorial verification verdict.',
                },
                statusSummary: {
                  type: Type.STRING,
                  description: 'One concise sentence summarizing the audit verdict.',
                },
                detectedAsPromotional: {
                  type: Type.BOOLEAN,
                  description: 'True if the content is promotional/advertising or Paid toggle is ON.',
                },
                promotionalReason: {
                  type: Type.STRING,
                  description: 'Brief explanation if flagged as promotional; empty string otherwise.',
                },
                editorialFlags: {
                  type: Type.ARRAY,
                  description: 'List of editorial, factual, tone, rumor, defamation, scam, or routing issues.',
                  items: {
                    type: Type.OBJECT,
                    required: ['severity', 'label', 'detail'],
                    properties: {
                      severity: {
                        type: Type.STRING,
                        enum: ['critical', 'warning', 'info'],
                      },
                      label: { type: Type.STRING },
                      detail: { type: Type.STRING },
                    },
                  },
                },
                requiredFieldsCheck: {
                  type: Type.ARRAY,
                  description: 'Audit of mandatory fields for the chosen content category.',
                  items: {
                    type: Type.OBJECT,
                    required: ['field', 'present', 'valueOrNote'],
                    properties: {
                      field: { type: Type.STRING },
                      present: { type: Type.BOOLEAN },
                      valueOrNote: { type: Type.STRING },
                    },
                  },
                },
                factCheckChecklist: {
                  type: Type.ARRAY,
                  description: 'Specific factual claims extracted for human editor verification.',
                  items: {
                    type: Type.OBJECT,
                    required: ['claim', 'category'],
                    properties: {
                      claim: { type: Type.STRING },
                      category: {
                        type: Type.STRING,
                        enum: ['date', 'figure', 'name', 'location', 'contact', 'other'],
                      },
                    },
                  },
                },
                formattedPost: {
                  type: Type.STRING,
                  description: 'Final WhatsApp-native formatted post using *bold*, _italic_, clean bullets, header, source (for non-adverts), and exact Kuvheneka footer.',
                },
              },
            },
          },
        }),
      );

      const rawText = response.text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
        return;
      }

      let parsed: AuditResponse;
      try {
        parsed = JSON.parse(rawText) as AuditResponse;
      } catch {
        res.status(502).json({ error: 'Gemini returned malformed JSON. Please retry.' });
        return;
      }

      const isAdvert = isPaid || parsed.detectedAsPromotional === true;
      const finalSlotId = isAdvert ? 'adverts' : selectedSlotId;
      const reroutedFromNewsSlot = isAdvert && selectedSlotId !== 'adverts';

      // Deterministic guard: ensure missing mandatory fields always reflect in status
      const hasMissingRequired = Array.isArray(parsed.requiredFieldsCheck)
        ? parsed.requiredFieldsCheck.some((item) => !item.present)
        : false;
      const hasCriticalFlag = Array.isArray(parsed.editorialFlags)
        ? parsed.editorialFlags.some((f) => f.severity === 'critical')
        : false;
      const hasWarningFlag = Array.isArray(parsed.editorialFlags)
        ? parsed.editorialFlags.some((f) => f.severity === 'warning')
        : false;

      let resolvedStatus: 'pass' | 'warning' | 'missing_info' = parsed.status;
      if (hasMissingRequired) {
        resolvedStatus = 'missing_info';
      } else if (hasCriticalFlag && resolvedStatus === 'pass') {
        resolvedStatus = 'warning';
      } else if ((hasWarningFlag || (parsed.detectedAsPromotional && !isPaid)) && resolvedStatus === 'pass') {
        resolvedStatus = 'warning';
      }

      const normalizedPost = normalizeWhatsAppPost(parsed.formattedPost ?? '', {
        isAdvert,
        category,
        finalSlotId,
        source,
      });

      res.json({
        status: resolvedStatus,
        statusSummary: parsed.statusSummary || 'Editorial audit complete.',
        isAdvert,
        detectedAsPromotional: parsed.detectedAsPromotional === true,
        promotionalReason: parsed.promotionalReason || '',
        reroutedFromNewsSlot,
        originalSlotId: selectedSlotId,
        finalSlotId,
        editorialFlags: Array.isArray(parsed.editorialFlags) ? parsed.editorialFlags : [],
        requiredFieldsCheck: Array.isArray(parsed.requiredFieldsCheck) ? parsed.requiredFieldsCheck : [],
        factCheckChecklist: Array.isArray(parsed.factCheckChecklist) ? parsed.factCheckChecklist : [],
        formattedPost: normalizedPost,
      });
    } catch (err: unknown) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/whapi/publish', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Missing Whapi API Token in Authorization header.' });
        return;
      }

      // Strip whitespace and reject control characters / CRLF
      const token = authHeader.slice('Bearer '.length).trim();
      if (!token || /[\r\n\x00-\x1F\x7F]/.test(token)) {
        res.status(400).json({ error: 'Invalid Whapi API Token format.' });
        return;
      }

      const payload = req.body as Record<string, unknown> | undefined;
      if (!payload || typeof payload !== 'object') {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }

      const to = typeof payload.to === 'string' ? payload.to.trim() : '';
      const messageBody = typeof payload.body === 'string' ? payload.body.trim() : '';

      if (!to || !/^[A-Za-z0-9._+-]+(@(newsletter|s\.whatsapp\.net|g\.us))?$/.test(to)) {
        res.status(400).json({
          error: 'Invalid WhatsApp Channel ID format (expected e.g. 120363414159718273@newsletter).',
        });
        return;
      }

      if (!messageBody) {
        res.status(400).json({ error: 'Cannot publish an empty post.' });
        return;
      }

      if (messageBody.length > MAX_POST_BODY_CHARS) {
        res.status(400).json({ error: 'Post exceeds maximum WhatsApp message length.' });
        return;
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);

      let upstreamRes: globalThis.Response;
      try {
        upstreamRes = await fetch(WHAPI_TEXT_ENDPOINT, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            to,
            body: messageBody,
          }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }

      const rawText = await upstreamRes.text();
      let parsedData: unknown = null;
      try {
        parsedData = rawText ? JSON.parse(rawText) : null;
      } catch {
        parsedData = null;
      }

      if (!upstreamRes.ok) {
        let errorMessage = `Whapi.Cloud returned HTTP ${upstreamRes.status} ${upstreamRes.statusText}`.trim();
        if (parsedData && typeof parsedData === 'object') {
          const obj = parsedData as Record<string, unknown>;
          const nestedErr = obj.error;
          if (typeof nestedErr === 'string' && nestedErr) {
            errorMessage = nestedErr;
          } else if (nestedErr && typeof nestedErr === 'object' && 'message' in nestedErr) {
            const m = (nestedErr as { message?: unknown }).message;
            if (typeof m === 'string' && m) errorMessage = m;
          } else if (typeof obj.message === 'string' && obj.message) {
            errorMessage = obj.message;
          } else if (typeof obj.detail === 'string' && obj.detail) {
            errorMessage = obj.detail;
          }
        } else if (rawText.trim()) {
          errorMessage = rawText.trim().slice(0, 500);
        }

        res.status(upstreamRes.status).json({
          error: errorMessage,
          statusCode: upstreamRes.status,
          details: parsedData ?? (rawText ? rawText.slice(0, 500) : undefined),
        });
        return;
      }

      let messageId: string | undefined;
      if (parsedData && typeof parsedData === 'object') {
        const obj = parsedData as Record<string, unknown>;
        if (obj.message && typeof obj.message === 'object' && 'id' in obj.message) {
          const id = (obj.message as { id?: unknown }).id;
          if (typeof id === 'string') messageId = id;
        } else if (typeof obj.id === 'string') {
          messageId = obj.id;
        }
      }

      res.status(200).json({
        sent: true,
        messageId,
        publishedAt: new Date().toISOString(),
      });
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        res.status(504).json({ error: 'Request to Whapi.Cloud timed out after 15 seconds.' });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Network error connecting to Whapi.Cloud.';
      res.status(502).json({ error: msg });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kuvheneka Editorial Studio listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
