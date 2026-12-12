import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  DEFAULT_CHANNEL_PROFILES,
  PUBLICATION_TYPES,
  type CategoryId,
  type DestinationType,
  type EditorSignOff,
  type HumanChecklistEntry,
  type PublicationTypeId,
  type SlotId,
} from './src/types/editorial.ts';
import {
  WHATSAPP_CHANNEL_JID_PATTERN,
  validateBeforePublish,
  type AuthorizedDestinationProfile,
} from './src/shared/publishValidation.ts';
import {
  DEFAULT_SIGNATURE_FOOTER,
  REFINEMENT_DIRECTIVES,
  SCREENING_MODEL,
  buildScreeningPrompts,
  normalizeWhatsAppPost,
  resolveVerificationResult,
  type AuditResponse,
} from './src/shared/editorialScreening.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const WHAPI_TEXT_ENDPOINT = 'https://gate.whapi.cloud/messages/text';

const VALID_CATEGORIES = new Set([
  'jobs',
  'news',
  'business',
  'tips',
  'audio',
]);

const VALID_PUBLICATION_TYPES = new Set<PublicationTypeId>(
  PUBLICATION_TYPES.map((p) => p.id),
);

const VALID_SLOTS = new Set(['morning', 'midday', 'evening', 'adverts']);

const MAX_RAW_CONTENT_CHARS = 25000;
const MAX_SOURCE_CHARS = 500;
const MAX_POST_BODY_CHARS = 65536;

const VALID_DESTINATION_TYPES = new Set<DestinationType>([
  'whatsapp_channel',
  'web_github_export',
  'editorial_queue',
]);

// Server-side registry of authorized channel profiles (never accepts arbitrary recipients/group JIDs)
const authorizedProfilesMap = new Map<string, AuthorizedDestinationProfile>(
  DEFAULT_CHANNEL_PROFILES.map((p) => [
    p.id,
    {
      id: p.id,
      name: p.name,
      destinationType: p.destinationType,
      destination: p.destination,
    },
  ]),
);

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

function sanitizeAuthorizedProfiles(rawProfiles: unknown): AuthorizedDestinationProfile[] {
  if (!Array.isArray(rawProfiles)) return [];
  const valid: AuthorizedDestinationProfile[] = [];
  for (const item of rawProfiles) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    const destinationType = obj.destinationType as DestinationType;
    const destination = typeof obj.destination === 'string' ? obj.destination.trim() : '';

    if (!id || !name || !destination || !VALID_DESTINATION_TYPES.has(destinationType)) {
      continue;
    }
    if (destinationType === 'whatsapp_channel' && !WHATSAPP_CHANNEL_JID_PATTERN.test(destination)) {
      continue;
    }
    valid.push({ id, name, destinationType, destination });
  }
  return valid;
}

function getAuthorizedProfileList(): AuthorizedDestinationProfile[] {
  return Array.from(authorizedProfilesMap.values());
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Sync saved non-secret channel profiles from client settings into server allowlist
  app.post('/api/channels/sync', (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || !Array.isArray(body.profiles)) {
      res.status(400).json({ error: 'Expected profiles array.' });
      return;
    }

    const sanitized = sanitizeAuthorizedProfiles(body.profiles);
    if (sanitized.length === 0) {
      res.status(400).json({ error: 'No valid channel profiles supplied.' });
      return;
    }

    authorizedProfilesMap.clear();
    for (const profile of sanitized) {
      authorizedProfilesMap.set(profile.id, profile);
    }

    res.json({ ok: true, authorizedCount: authorizedProfilesMap.size });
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

  app.post(['/api/screen', '/api/editorial/verify'], async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown> | undefined;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }

      const rawContent = typeof body.rawContent === 'string' ? body.rawContent.trim() : '';
      const source = typeof body.source === 'string' ? body.source.trim() : '';
      const category = typeof body.category === 'string' ? body.category : '';
      const publicationType: PublicationTypeId =
        typeof body.publicationType === 'string' &&
        VALID_PUBLICATION_TYPES.has(body.publicationType as PublicationTypeId)
          ? (body.publicationType as PublicationTypeId)
          : 'channel_bulletin';
      const isPaid = body.isPaid === true || publicationType === 'sponsored_post';
      const selectedSlotId = typeof body.selectedSlotId === 'string' ? body.selectedSlotId : '';

      const profileName =
        typeof body.channelName === 'string' && body.channelName.trim()
          ? body.channelName.trim()
          : 'Kuvheneka';
      const footerSignature =
        typeof body.footerSignature === 'string' && body.footerSignature.trim()
          ? body.footerSignature.trim()
          : DEFAULT_SIGNATURE_FOOTER;
      const customSlotLabel =
        typeof body.selectedSlotLabel === 'string' && body.selectedSlotLabel.trim()
          ? body.selectedSlotLabel.trim()
          : undefined;

      if (!rawContent) {
        res.status(400).json({ error: 'Please paste raw content before running screening.' });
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
          error: 'Source / Reference is mandatory for non-advert publications.',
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

      const { systemInstruction, userPrompt } = buildScreeningPrompts({
        profileName,
        publicationType,
        category: category as CategoryId,
        isPaid,
        selectedSlotId: selectedSlotId as SlotId,
        customSlotLabel,
        footerSignature,
        source,
        rawContent,
      });

      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: SCREENING_MODEL,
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
                'scamRiskScore',
                'scamRiskReason',
                'scamRedFlags',
                'recommendedSlotId',
                'recommendedSlotReason',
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
                },
                statusSummary: { type: Type.STRING },
                scamRiskScore: {
                  type: Type.STRING,
                  enum: ['low_risk', 'verify_source', 'high_scam_alert'],
                },
                scamRiskReason: { type: Type.STRING },
                scamRedFlags: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                recommendedSlotId: {
                  type: Type.STRING,
                  enum: ['morning', 'midday', 'evening', 'adverts'],
                },
                recommendedSlotReason: { type: Type.STRING },
                detectedAsPromotional: { type: Type.BOOLEAN },
                promotionalReason: { type: Type.STRING },
                editorialFlags: {
                  type: Type.ARRAY,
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
                formattedPost: { type: Type.STRING },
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

      const resolved = resolveVerificationResult(parsed, {
        publicationType,
        category: category as CategoryId,
        isPaid,
        selectedSlotId: selectedSlotId as SlotId,
        source,
        footerSignature,
        engineMode: 'gemini',
      });

      res.json(resolved);
    } catch (err: unknown) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/editorial/refine', async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown> | undefined;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }

      const draftText = typeof body.draftText === 'string' ? body.draftText.trim() : '';
      const action = typeof body.action === 'string' ? body.action : '';
      const isAdvert = body.isAdvert === true;
      const source = typeof body.source === 'string' ? body.source.trim() : '';
      const category = typeof body.category === 'string' && VALID_CATEGORIES.has(body.category)
        ? body.category
        : 'news';
      const finalSlotId = typeof body.finalSlotId === 'string' && VALID_SLOTS.has(body.finalSlotId)
        ? body.finalSlotId
        : 'midday';
      const footerSignature =
        typeof body.footerSignature === 'string' && body.footerSignature.trim()
          ? body.footerSignature.trim()
          : DEFAULT_SIGNATURE_FOOTER;

      const validActions = new Set(['shorter', 'scam_disclaimer', 'shonglish']);
      if (!validActions.has(action)) {
        res.status(400).json({ error: 'Invalid refinement action.' });
        return;
      }
      if (!draftText) {
        res.status(400).json({ error: 'Draft text is empty.' });
        return;
      }
      if (draftText.length > MAX_POST_BODY_CHARS) {
        res.status(400).json({ error: 'Draft text exceeds maximum length.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(500).json({
          error: 'GEMINI_API_KEY is not configured on the server. Please check Settings > Secrets.',
        });
        return;
      }

      const systemInstruction = [
        'You are the Kuvheneka Desk Editor Co-Pilot.',
        'Edit ONLY according to the requested refinement while strictly preserving WhatsApp-native formatting (*bold*, _italic_, clean • bullets, no Markdown # headings, no **double asterisks**, no [text](url) links).',
        'Never invent new dates, prices, phone numbers, emails, or organizations.',
        'Return JSON with a single string property `refinedPost`.',
      ].join('\n');

      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: SCREENING_MODEL,
          contents: [
            `Refinement Requested: ${REFINEMENT_DIRECTIVES[action as keyof typeof REFINEMENT_DIRECTIVES]}`,
            '',
            '--- CURRENT WHATSAPP DRAFT ---',
            draftText,
            '--- END DRAFT ---',
          ].join('\n'),
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              required: ['refinedPost'],
              properties: {
                refinedPost: {
                  type: Type.STRING,
                  description: 'Refined WhatsApp-formatted post text.',
                },
              },
            },
          },
        }),
      );

      const rawText = response.text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty refinement.' });
        return;
      }

      let parsed: { refinedPost?: string };
      try {
        parsed = JSON.parse(rawText) as { refinedPost?: string };
      } catch {
        res.status(502).json({ error: 'Gemini returned malformed JSON during refinement.' });
        return;
      }

      const normalized = normalizeWhatsAppPost(parsed.refinedPost ?? draftText, {
        isAdvert,
        category: category as CategoryId,
        finalSlotId: finalSlotId as SlotId,
        source,
        footerSignature,
      });

      res.json({ refinedPost: normalized });
    } catch (err: unknown) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Strict server-side verification gate for non-Whapi release channels (Web/GitHub Export & Editorial Draft Queue)
  app.post('/api/editorial/validate-release', (req: Request, res: Response) => {
    const payload = req.body as Record<string, unknown> | undefined;
    if (!payload || typeof payload !== 'object') {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }

    const syncedFromReq = sanitizeAuthorizedProfiles(payload.authorizedProfiles);
    for (const p of syncedFromReq) {
      authorizedProfilesMap.set(p.id, p);
    }

    const publicationType: PublicationTypeId =
      typeof payload.publicationType === 'string' &&
      VALID_PUBLICATION_TYPES.has(payload.publicationType as PublicationTypeId)
        ? (payload.publicationType as PublicationTypeId)
        : 'channel_bulletin';

    const validation = validateBeforePublish({
      draftText: typeof payload.body === 'string' ? payload.body : '',
      publicationType,
      checklist: Array.isArray(payload.checklist)
        ? (payload.checklist as HumanChecklistEntry[])
        : [],
      editorSignOff:
        payload.editorSignOff && typeof payload.editorSignOff === 'object'
          ? (payload.editorSignOff as EditorSignOff)
          : undefined,
      destinationConfirmed: payload.destinationConfirmed === true,
      targetProfileId: typeof payload.profileId === 'string' ? payload.profileId : '',
      targetDestination: typeof payload.destination === 'string' ? payload.destination : '',
      authorizedProfiles: getAuthorizedProfileList(),
    });

    if (!validation.valid) {
      res.status(validation.destinationAuthorized ? 400 : 403).json({
        error: validation.errors[0] || 'Editorial verification gate failed.',
        validation,
      });
      return;
    }

    res.json({
      approved: true,
      releasedAt: new Date().toISOString(),
      validation,
    });
  });

  app.post('/api/whapi/publish', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Missing Whapi API Token in Authorization header.' });
        return;
      }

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

      // Sync any valid channel profiles sent in the request, strictly filtering out non-@newsletter WhatsApp JIDs
      const syncedFromReq = sanitizeAuthorizedProfiles(payload.authorizedProfiles);
      for (const p of syncedFromReq) {
        authorizedProfilesMap.set(p.id, p);
      }

      const to = typeof payload.to === 'string' ? payload.to.trim() : '';
      const messageBody = typeof payload.body === 'string' ? payload.body.trim() : '';
      const profileId = typeof payload.profileId === 'string' ? payload.profileId.trim() : 'kuvheneka';
      const publicationType: PublicationTypeId =
        typeof payload.publicationType === 'string' &&
        VALID_PUBLICATION_TYPES.has(payload.publicationType as PublicationTypeId)
          ? (payload.publicationType as PublicationTypeId)
          : 'channel_bulletin';

      // Strictly block arbitrary recipient/group JIDs before running validateBeforePublish
      if (!WHATSAPP_CHANNEL_JID_PATTERN.test(to)) {
        res.status(403).json({
          error:
            'Blocked destination: Only authorized @newsletter WhatsApp Channel JIDs are permitted. Direct user or group JIDs are rejected.',
        });
        return;
      }

      const validation = validateBeforePublish({
        draftText: messageBody,
        publicationType,
        checklist: Array.isArray(payload.checklist)
          ? (payload.checklist as HumanChecklistEntry[])
          : [],
        editorSignOff:
          payload.editorSignOff && typeof payload.editorSignOff === 'object'
            ? (payload.editorSignOff as EditorSignOff)
            : undefined,
        destinationConfirmed: payload.destinationConfirmed === true,
        targetProfileId: profileId,
        targetDestination: to,
        authorizedProfiles: getAuthorizedProfileList(),
      });

      if (!validation.valid) {
        res.status(validation.destinationAuthorized ? 400 : 403).json({
          error: validation.errors[0] || 'Publishing gatekeeper rejected dispatch.',
          validation,
        });
        return;
      }

      const matchedProfile = authorizedProfilesMap.get(profileId);
      if (!matchedProfile || matchedProfile.destinationType !== 'whatsapp_channel') {
        res.status(403).json({
          error: 'Selected channel profile is not configured as an authorized WhatsApp Channel.',
        });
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
            to: matchedProfile.destination,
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
        channelName: matchedProfile.name,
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
