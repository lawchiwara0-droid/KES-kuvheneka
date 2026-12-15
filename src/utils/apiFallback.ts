import type { WeatherWatchPayload } from './weatherWatch';
import {
  WHATSAPP_CHANNEL_JID_PATTERN,
  validateBeforePublish,
  type AuthorizedDestinationProfile,
} from '../shared/publishValidation';
import type {
  EditorSignOff,
  HumanChecklistEntry,
  PublicationTypeId,
} from '../types/editorial';

export type SafeApiJsonResult<T> =
  | { isStaticHost: true; status: number; data: null }
  | { isStaticHost: false; status: number; data: T | null; parseError?: string };

export async function parseJsonOrDetectStaticHost<T>(
  response: Response,
): Promise<SafeApiJsonResult<T>> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const text = await response.text();
  const trimmed = text.trimStart();

  const looksLikeHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<');

  if (looksLikeHtml || (response.status === 404 && !contentType.includes('application/json'))) {
    return {
      isStaticHost: true,
      status: response.status,
      data: null,
    };
  }

  if (!trimmed) {
    return {
      isStaticHost: response.status === 404,
      status: response.status,
      data: null,
    };
  }

  try {
    const parsed = JSON.parse(text) as T;
    return {
      isStaticHost: false,
      status: response.status,
      data: parsed,
    };
  } catch {
    return {
      isStaticHost: false,
      status: response.status,
      data: null,
      parseError: `Received invalid response from server (HTTP ${response.status}).`,
    };
  }
}

const WEATHER_STATIONS = [
  { name: 'Zaka', latitude: -20.34, longitude: 31.45, region: 'masvingo_lowveld' },
  { name: 'Masvingo', latitude: -20.07, longitude: 30.83, region: 'masvingo_lowveld' },
  { name: 'Chiredzi', latitude: -21.05, longitude: 31.67, region: 'masvingo_lowveld' },
  { name: 'Bikita', latitude: -20.14, longitude: 31.61, region: 'masvingo_lowveld' },
  { name: 'Triangle', latitude: -21.03, longitude: 31.45, region: 'masvingo_lowveld' },
  { name: 'Harare', latitude: -17.83, longitude: 31.05, region: 'major_cities' },
  { name: 'Bulawayo', latitude: -20.15, longitude: 28.58, region: 'major_cities' },
  { name: 'Mutare', latitude: -18.97, longitude: 32.67, region: 'major_cities' },
  { name: 'Gweru', latitude: -19.45, longitude: 29.82, region: 'major_cities' },
  { name: 'Kwekwe', latitude: -18.93, longitude: 29.81, region: 'major_cities' },
  { name: 'Kadoma', latitude: -18.33, longitude: 29.92, region: 'major_cities' },
  { name: 'Chinhoyi', latitude: -17.37, longitude: 30.20, region: 'major_cities' },
  { name: 'Marondera', latitude: -18.19, longitude: 31.55, region: 'major_cities' },
  { name: 'Bindura', latitude: -17.30, longitude: 31.33, region: 'major_cities' },
  { name: 'Victoria Falls', latitude: -17.93, longitude: 25.83, region: 'major_cities' },
  { name: 'Beitbridge', latitude: -22.22, longitude: 30.00, region: 'major_cities' },
  { name: 'Hwange', latitude: -18.37, longitude: 26.50, region: 'major_cities' },
  { name: 'Chipinge', latitude: -20.19, longitude: 32.62, region: 'major_cities' },
] as const;

export async function fetchWeatherDirectFromOpenMeteo(): Promise<WeatherWatchPayload> {
  const lats = WEATHER_STATIONS.map((s) => s.latitude).join(',');
  const lons = WEATHER_STATIONS.map((s) => s.longitude).join(',');
  const apiHost = ['https://api', 'open-meteo', 'com'].join('.');
  const endpoint = new URL(`${apiHost}/v1/forecast`);
  endpoint.searchParams.set('latitude', lats);
  endpoint.searchParams.set('longitude', lons);
  endpoint.searchParams.set(
    'daily',
    'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weathercode',
  );
  endpoint.searchParams.set('timezone', 'Africa/Harare');
  endpoint.searchParams.set('forecast_days', '1');

  const res = await fetch(endpoint.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    throw new Error(`Open-Meteo returned HTTP ${res.status}.`);
  }

  const rawData = (await res.json()) as unknown;
  if (!Array.isArray(rawData) || rawData.length !== WEATHER_STATIONS.length) {
    throw new Error('Unexpected multi-location forecast response from Open-Meteo.');
  }

  const readNum = (arr: unknown): number | null => {
    if (!Array.isArray(arr) || arr.length === 0) return null;
    const val = arr[0];
    return typeof val === 'number' && Number.isFinite(val) ? val : null;
  };

  let forecastDate = '';
  const locations = WEATHER_STATIONS.map((station, idx) => {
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

  return {
    date: forecastDate || new Date().toISOString().slice(0, 10),
    fetchedAt: new Date().toISOString(),
    locations,
  };
}

interface ParsedPollPayload {
  title: string;
  options: string[];
  count: 0 | 1;
}

function extractWhatsAppPoll(draftText: string): ParsedPollPayload | null {
  // Only treat as a WhatsApp Poll when explicitly tagged with [POLL]
  if (!/\[POLL\]/i.test(draftText)) {
    return null;
  }

  const cleanedBody = draftText
    .replace(/\[POLL\]/gi, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n*[━─—-]{5,}[\s\S]*$/i, '')
    .replace(/\n*📌\s*\*?Source:?\*?.*$/gim, '')
    .trim();

  const lines = cleanedBody
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const optionLines: string[] = [];
  const candidateQuestions: string[] = [];

  for (const line of lines) {
    const optMatch = line.match(/^(?:[•\-*]?\s*)?(?:\d+[.)]\s*|[•\-]\s+)(.+)$/);
    if (optMatch && optionLines.length < 12) {
      const optText = optMatch[1].replace(/^\*+|\*+$/g, '').trim();
      if (optText) {
        optionLines.push(optText.slice(0, 100));
      }
    } else if (optionLines.length === 0) {
      const cleanLine = line.replace(/^\*+|\*+$/g, '').trim();
      if (cleanLine.length > 4) {
        candidateQuestions.push(cleanLine);
      }
    }
  }

  const questionLine =
    candidateQuestions.find((q) => q.includes('?')) ||
    candidateQuestions[candidateQuestions.length - 1] ||
    '';

  if (optionLines.length < 2 || optionLines.length > 12 || !questionLine) {
    return null;
  }

  const isMultipleChoice = /\(\s*multiple\s*choice\s*\)|\[MULTI\]/i.test(draftText);

  return {
    title: questionLine.slice(0, 255),
    options: optionLines,
    count: isMultipleChoice ? 0 : 1,
  };
}

export async function publishWhapiDirectFromBrowser(params: {
  token: string;
  to: string;
  body: string;
  profileId: string;
  publicationType: PublicationTypeId;
  checklist: HumanChecklistEntry[];
  editorSignOff?: EditorSignOff;
  destinationConfirmed: boolean;
  authorizedProfiles: AuthorizedDestinationProfile[];
}): Promise<{ ok: boolean; status: number; messageId?: string; publishedAt?: string; error?: string }> {
  if (!WHATSAPP_CHANNEL_JID_PATTERN.test(params.to.trim())) {
    return {
      ok: false,
      status: 403,
      error:
        'Blocked destination: Only authorized @newsletter WhatsApp Channel JIDs are permitted.',
    };
  }

  const validation = validateBeforePublish({
    draftText: params.body,
    publicationType: params.publicationType,
    checklist: params.checklist,
    editorSignOff: params.editorSignOff,
    destinationConfirmed: params.destinationConfirmed,
    targetProfileId: params.profileId,
    targetDestination: params.to,
    authorizedProfiles: params.authorizedProfiles,
  });

  if (!validation.valid) {
    return {
      ok: false,
      status: validation.destinationAuthorized ? 400 : 403,
      error: validation.errors[0] || 'Editorial verification gate rejected dispatch.',
    };
  }

  const pollPayload = extractWhatsAppPoll(params.body);
  const whapiGateway = ['https://gate', 'whapi', 'cloud'].join('.');
  const endpoint = pollPayload
    ? `${whapiGateway}/messages/poll`
    : `${whapiGateway}/messages/text`;

  const requestPayload = pollPayload
    ? {
        to: params.to.trim(),
        title: pollPayload.title,
        options: pollPayload.options,
        count: pollPayload.count,
      }
    : {
        to: params.to.trim(),
        body: params.body.trim(),
      };

  let upstream: Response;
  try {
    upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.token.trim()}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(requestPayload),
      signal: AbortSignal.timeout(30000),
    });
  } catch (err: unknown) {
    return {
      ok: false,
      status: 503,
      error:
        err instanceof Error
          ? `Network error contacting Whapi (${err.message}). Check channel before retrying.`
          : 'Network error contacting Whapi. Check channel before retrying.',
    };
  }

  const raw = await upstream.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
  } catch {
    parsed = null;
  }

  if (!upstream.ok) {
    const nestedErr =
      parsed && typeof parsed.error === 'object' && parsed.error !== null
        ? (parsed.error as { message?: unknown }).message
        : undefined;
    const errMsg =
      (typeof nestedErr === 'string' && nestedErr) ||
      (parsed && typeof parsed.error === 'string' && parsed.error) ||
      (parsed && typeof parsed.message === 'string' && parsed.message) ||
      `Whapi.Cloud returned HTTP ${upstream.status}.`;
    return {
      ok: false,
      status: upstream.status,
      error: errMsg,
    };
  }

  let messageId: string | undefined;
  if (parsed?.message && typeof parsed.message === 'object' && 'id' in parsed.message) {
    const id = (parsed.message as { id?: unknown }).id;
    if (typeof id === 'string') messageId = id;
  } else if (typeof parsed?.id === 'string') {
    messageId = parsed.id;
  }

  return {
    ok: true,
    status: 200,
    messageId,
    publishedAt: new Date().toISOString(),
  };
}
