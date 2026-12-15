import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const WHAPI_TOKEN = process.env.WHAPI_TOKEN || '';
const WHAPI_CHANNEL_ID = process.env.WHAPI_CHANNEL_ID || '120363414159718273@newsletter';
const EDITOR_WHATSAPP_TO = process.env.EDITOR_WHATSAPP_TO || '';
const FB_PAGE_ID = process.env.FB_PAGE_ID || '61597181927990';
const FB_PAGE_ACCESS_TOKEN = process.env.FB_PAGE_ACCESS_TOKEN || '';
const AUTO_PUBLISH_ROUTINE_WEATHER = process.env.AUTO_PUBLISH_ROUTINE_WEATHER === 'true';

const DATA_DIR = path.resolve('public/data');
const QUEUE_FILE = path.join(DATA_DIR, 'editorial-queue.json');
const AUDIT_FILE = path.join(DATA_DIR, 'audit-trail.json');

fs.mkdirSync(DATA_DIR, { recursive: true });

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function getHarareTimestamp() {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Harare',
    dateStyle: 'medium',
    timeStyle: 'short',
    hour12: false,
  }).format(new Date());
}

async function fetchRoutineWeather() {
  const endpoint = new URL('https://api.open-meteo.com');
  endpoint.pathname = '/v1/forecast';
  endpoint.searchParams.set('latitude', '-20.34');
  endpoint.searchParams.set('longitude', '31.45');
  endpoint.searchParams.set('daily', 'temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code');
  endpoint.searchParams.set('timezone', 'Africa/Harare');
  endpoint.searchParams.set('forecast_days', '1');

  const res = await fetch(endpoint.toString());
  if (!res.ok) {
    console.warn(`Weather API returned HTTP ${res.status}, skipping weather for this cycle.`);
    return null;
  }
  const data = await res.json();
  const maxTemp = Math.round(data.daily.temperature_2m_max[0]);
  const minTemp = Math.round(data.daily.temperature_2m_min[0]);
  const rainMm = Number(data.daily.precipitation_sum[0] || 0);
  const code = Number(data.daily.weather_code[0] || 0);
  const isSevere = code >= 80 || rainMm >= 20;

  return {
    id: `weather-${data.daily.time[0]}`,
    category: 'weather',
    isRoutineWeather: !isSevere,
    isSevereWeather: isSevere,
    sourceName: 'Open-Meteo Meteorological Feed (Zaka)',
    sourceUrl: 'https://open-meteo.com',
    retrievedAt: new Date().toISOString(),
    rawSummary: `Zaka Forecast (${data.daily.time[0]}): Min ${minTemp}°C, Max ${maxTemp}°C, Expected rainfall ${rainMm}mm, Weather code ${code}.`,
    whatsappDraft: [
      `🌦️ *KUVHENEKA WEATHER WATCH — ZAKA*`,
      `📅 ${getHarareTimestamp()} CAT`,
      '',
      `• *High / Low:* ${maxTemp}°C / ${minTemp}°C`,
      `• *Rainfall Outlook:* ${rainMm} mm (${isSevere ? '⚠️ Heavy rain / storm risk — exercise caution' : 'Routine seasonal conditions'})`,
      `• *Source:* Open-Meteo Meteorological Data`,
      '',
      '━━━━━━━━━━━━━━',
      '*KUVHENEKA*',
      '_Shining a light on jobs, news & opportunities._ ✨',
    ].join('\n'),
    facebookDraft: [
      `🌦️ KUVHENEKA WEATHER WATCH | ZAKA (${data.daily.time[0]})`,
      '',
      `High: ${maxTemp}°C | Low: ${minTemp}°C | Expected Rainfall: ${rainMm} mm`,
      isSevere
        ? '⚠️ Advisory: Elevated rainfall or storm activity detected. Follow Civil Protection and local safety guidance.'
        : 'Outlook: Routine conditions in Zaka.',
      '',
      'Source: Open-Meteo Meteorological Data',
      '#Kuvheneka #ZimbabweWeather #Zaka',
    ].join('\n'),
  };
}

async function fetchReliefWebZimbabweOpportunities() {
  const endpoint = new URL('https://api.reliefweb.int');
  endpoint.pathname = '/v2/jobs';
  const appname = process.env.RELIEFWEB_APPNAME;
  if (!appname) {
    console.warn('RELIEFWEB_APPNAME is not set, skipping ReliefWeb jobs.');
    return [];
  }
  endpoint.searchParams.set('appname', appname);
  for (const field of ['title', 'url', 'source.name', 'date.closing']) {
    endpoint.searchParams.append('fields[include][]', field);
  }
  endpoint.searchParams.set('profile', 'list');
  endpoint.searchParams.set('preset', 'latest');
  endpoint.searchParams.set('limit', '5');
  endpoint.searchParams.set('filter[field]', 'country.iso3');
  endpoint.searchParams.set('filter[value]', 'zwe');

  const res = await fetch(endpoint.toString());
  if (!res.ok) {
    console.warn(`ReliefWeb API returned HTTP ${res.status}`);
    return [];
  }
  const json = await res.json();
  const items = Array.isArray(json.data) ? json.data : [];

  return items.map((entry) => {
    const f = entry.fields || {};
    const title = f.title || 'Untitled Opportunity';
    const org = f.source?.[0]?.name || 'Organization not specified';
    const closing = f.date?.closing ? f.date.closing.slice(0, 10) : 'Closing date not specified';
    const jobUrl = new URL('https://reliefweb.int');
    jobUrl.pathname = `/job/${entry.id}`;
    const link = f.url || jobUrl.toString();

    return {
      id: `rw-job-${entry.id}`,
      category: 'jobs',
      isRoutineWeather: false,
      sourceName: `${org} via ReliefWeb Zimbabwe`,
      sourceUrl: link,
      retrievedAt: new Date().toISOString(),
      rawSummary: `Role: ${title} | Organization: ${org} | Location: Zimbabwe | Closing Date: ${closing} | Salary: Not specified | Official Link: ${link}`,
    };
  });
}

async function screenAndDraftWithGemini(item) {
  if (!GEMINI_API_KEY) {
    return {
      verificationStatus: 'hold_human_review',
      missingFields: ['Salary'],
      whatsappDraft: [
        `💼 *OPPORTUNITY ALERT (check before posting)*`,
        item.rawSummary,
        `🔗 *Original Source:* ${item.sourceUrl}`,
        `⚠️ _Note: Salary & full requirements — check original advert. Kuvheneka never charges application fees._`,
        '',
        '━━━━━━━━━━━━━━',
        '*KUVHENEKA*',
        '_Shining a light on jobs, news & opportunities._ ✨',
      ].join('\n'),
      facebookDraft: [
        `💼 OPPORTUNITY ALERT | KUVHENEKA ZIMBABWE`,
        '',
        item.rawSummary,
        '',
        `👉 Apply / Verify Original Advert: ${item.sourceUrl}`,
        'Disclaimer: Never pay any fee to apply for a job or scholarship.',
        '#Kuvheneka #ZimbabweJobs #OpportunitiesZW',
      ].join('\n'),
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
    const prompt = `You are the Kuvheneka Editorial Verification & Drafting Assistant.
Strict rules:
1. NEVER invent missing salary, location, qualifications, or closing dates. Explicitly write "Not specified in original notice" when absent.
2. Preserve the exact source URL.
3. Produce two distinct platform drafts:
   - whatsappDraft: Concise WhatsApp Channel bulletin using *bold* and bullet points, ending with the Kuvheneka signature.
   - facebookDraft: Expanded Facebook Page post (no raw markdown asterisks), clear spacing, source link, anti-scam disclaimer, and hashtags (#Kuvheneka #ZimbabweJobs #OpportunitiesZW).
4. Return valid JSON ONLY with keys: verificationStatus ("ready_for_editor_approval" or "hold_human_review"), missingFields (array of strings), whatsappDraft (string), facebookDraft (string).

Item to screen:
${JSON.stringify(item)}`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.6-flash',
      contents: prompt,
      config: { responseMimeType: 'application/json' },
    });

    return JSON.parse(response.text);
  } catch (err) {
    console.warn('Gemini fallback triggered:', err.message);
    return {
      verificationStatus: 'hold_human_review',
      missingFields: ['Salary'],
      whatsappDraft: [
        `💼 *OPPORTUNITY ALERT (check before posting)*`,
        item.rawSummary,
        `🔗 *Original Source:* ${item.sourceUrl}`,
        `⚠️ _Note: Salary & full requirements — check original advert. Kuvheneka never charges application fees._`,
        '',
        '━━━━━━━━━━━━━━',
        '*KUVHENEKA*',
        '_Shining a light on jobs, news & opportunities._ ✨',
      ].join('\n'),
      facebookDraft: [
        `💼 OPPORTUNITY ALERT | KUVHENEKA ZIMBABWE`,
        '',
        item.rawSummary,
        '',
        `👉 Apply / Verify Original Advert: ${item.sourceUrl}`,
        'Disclaimer: Never pay any fee to apply for a job or scholarship.',
        '#Kuvheneka #ZimbabweJobs #OpportunitiesZW',
      ].join('\n'),
    };
  }
}

async function postToWhatsApp(to, body) {
  if (!WHAPI_TOKEN || !to) return { skipped: true };
  const endpoint = new URL('https://gate.whapi.cloud');
  endpoint.pathname = '/messages/text';

  const res = await fetch(endpoint.toString(), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${WHAPI_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ to, body }),
  });
  if (!res.ok) throw new Error(`Whapi returned HTTP ${res.status}`);
  return res.json();
}

async function postToFacebookPage(message, link) {
  if (!FB_PAGE_ACCESS_TOKEN || !FB_PAGE_ID) return { skipped: true };
  const endpoint = new URL('https://graph.facebook.com');
  endpoint.pathname = `/v25.0/${FB_PAGE_ID}/feed`;

  const params = new URLSearchParams({
    message,
    access_token: FB_PAGE_ACCESS_TOKEN,
  });
  if (link) params.set('link', link);

  const res = await fetch(endpoint.toString(), {
    method: 'POST',
    body: params,
  });
  if (!res.ok) throw new Error(`Facebook returned HTTP ${res.status}`);
  return res.json();
}

async function main() {
  const queue = readJson(QUEUE_FILE, { updatedAt: null, items: [] });
  const audit = readJson(AUDIT_FILE, []);
  const existingIds = new Set(queue.items.map((i) => i.id));

  const safely = async (label, task, fallback) => {
    try {
      return await task();
    } catch (err) {
      console.warn(`${label} failed: ${err.message}`);
      return fallback;
    }
  };
  audit.forEach((entry) => existingIds.add(entry.id));

  const weather = await safely('Weather', fetchRoutineWeather, null);
  const opportunities = await safely('ReliefWeb', fetchReliefWebZimbabweOpportunities, []);
  const candidates = [weather, ...opportunities].filter((c) => c && !existingIds.has(c.id));

  let newlyQueued = 0;
  let autoPublishedCount = 0;

  for (const item of candidates) {
    if (item.isRoutineWeather && AUTO_PUBLISH_ROUTINE_WEATHER) {
      const waRes = await safely('WhatsApp', () => postToWhatsApp(WHAPI_CHANNEL_ID, item.whatsappDraft), null);
      const fbRes = await safely('Facebook', () => postToFacebookPage(item.facebookDraft, item.sourceUrl), null);
      if (!waRes || waRes.skipped) continue;
      autoPublishedCount += 1;
      audit.unshift({
        id: item.id,
        action: 'AUTO_PUBLISHED_ROUTINE_WEATHER',
        source: item.sourceUrl,
        retrievedAt: item.retrievedAt,
        publishedAt: new Date().toISOString(),
        approvedBy: 'EDITORIAL_RULE_ROUTINE_WEATHER',
        waRes,
        fbRes,
      });
      continue;
    }

    const screened = await screenAndDraftWithGemini(item);
    queue.items.unshift({
      ...item,
      status: 'awaiting_human_approval',
      verificationStatus: screened.verificationStatus || 'hold_human_review',
      missingFields: screened.missingFields || [],
      whatsappDraft: screened.whatsappDraft || item.whatsappDraft || item.rawSummary,
      facebookDraft: screened.facebookDraft || item.facebookDraft || item.rawSummary,
      queuedAt: new Date().toISOString(),
    });
    newlyQueued += 1;

    audit.unshift({
      id: item.id,
      action: 'QUEUED_FOR_HUMAN_APPROVAL',
      source: item.sourceUrl,
      retrievedAt: item.retrievedAt,
      verificationStatus: screened.verificationStatus || 'hold_human_review',
      approvedBy: null,
    });
  }

  queue.updatedAt = new Date().toISOString();
  writeJson(QUEUE_FILE, queue);
  writeJson(AUDIT_FILE, audit.slice(0, 250));

  if (newlyQueued > 0 && EDITOR_WHATSAPP_TO) {
    const alertText = [
      `🗞️ *KUVHENEKA EDITORIAL DESK*`,
      `🕒 ${getHarareTimestamp()} CAT`,
      '',
      `• *New Drafts Ready for Review:* ${newlyQueued}`,
      `• *Total Pending Approval:* ${queue.items.filter((i) => i.status === 'awaiting_human_approval').length}`,
      `• *Routine Weather Auto-Published:* ${autoPublishedCount}`,
      '',
      `Nothing goes live on WhatsApp Channel or Facebook Page without your editorial sign-off.`,
    ].join('\n');
    await safely('Editor alert', () => postToWhatsApp(EDITOR_WHATSAPP_TO, alertText), null);
  }

  console.log(`Scout complete. Newly queued: ${newlyQueued}, Auto-published: ${autoPublishedCount}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
