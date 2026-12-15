export type WeatherRegion = 'masvingo_lowveld' | 'major_cities';

export interface WeatherLocationConfig {
  name: string;
  latitude: number;
  longitude: number;
  region: WeatherRegion;
}

export interface LocationForecast {
  name: string;
  region: WeatherRegion;
  minC: number | null;
  maxC: number | null;
  rainProbability: number | null;
  weatherCode: number | null;
  condition: string;
  severe: boolean;
  severeReason?: string;
}

export interface WeatherWatchPayload {
  date: string;
  fetchedAt: string;
  locations: Array<{
    name: string;
    region: WeatherRegion;
    minC: number | null;
    maxC: number | null;
    rainProbability: number | null;
    weatherCode: number | null;
  }>;
}

export const MSD_DEFAULT_SOURCE = 'Meteorological Services Department (MSD) Zimbabwe';

const SEVERE_RAIN_CODES = new Set([65, 67, 82]);
const STORM_CODES = new Set([95, 96, 99]);
const HIGH_RAIN_PROBABILITY_THRESHOLD = 70;

export function describeWmoWeatherCode(code: number | null): string {
  if (code === null || !Number.isFinite(code)) return 'Conditions unavailable';
  switch (code) {
    case 0:
      return 'Clear & sunny';
    case 1:
      return 'Mainly clear';
    case 2:
      return 'Partly cloudy';
    case 3:
      return 'Overcast';
    case 45:
      return 'Foggy';
    case 48:
      return 'Depositing rime fog';
    case 51:
      return 'Light drizzle';
    case 53:
      return 'Moderate drizzle';
    case 55:
      return 'Dense drizzle';
    case 56:
      return 'Light freezing drizzle';
    case 57:
      return 'Dense freezing drizzle';
    case 61:
      return 'Light rain';
    case 63:
      return 'Moderate rain';
    case 65:
      return 'Heavy rain';
    case 66:
      return 'Light freezing rain';
    case 67:
      return 'Heavy freezing rain';
    case 71:
      return 'Light snowfall';
    case 73:
      return 'Moderate snowfall';
    case 75:
      return 'Heavy snowfall';
    case 77:
      return 'Snow grains';
    case 80:
      return 'Light rain showers';
    case 81:
      return 'Moderate rain showers';
    case 82:
      return 'Heavy rain showers';
    case 85:
      return 'Light snow showers';
    case 86:
      return 'Heavy snow showers';
    case 95:
      return 'Thunderstorms';
    case 96:
      return 'Thunderstorms with hail';
    case 99:
      return 'Severe thunderstorms with hail';
    default:
      return 'Variable conditions';
  }
}

export function evaluateLocationForecast(
  raw: WeatherWatchPayload['locations'][number],
): LocationForecast {
  const condition = describeWmoWeatherCode(raw.weatherCode);
  let severe = false;
  let severeReason: string | undefined;

  if (raw.weatherCode !== null && STORM_CODES.has(raw.weatherCode)) {
    severe = true;
    severeReason = condition.toLowerCase();
  } else if (raw.weatherCode !== null && SEVERE_RAIN_CODES.has(raw.weatherCode)) {
    severe = true;
    severeReason = condition.toLowerCase();
  } else if (
    raw.rainProbability !== null &&
    raw.rainProbability >= HIGH_RAIN_PROBABILITY_THRESHOLD
  ) {
    severe = true;
    severeReason = `${Math.round(raw.rainProbability)}% rain chance`;
  }

  return {
    name: raw.name,
    region: raw.region,
    minC: raw.minC !== null ? Math.round(raw.minC) : null,
    maxC: raw.maxC !== null ? Math.round(raw.maxC) : null,
    rainProbability:
      raw.rainProbability !== null ? Math.round(raw.rainProbability) : null,
    weatherCode: raw.weatherCode,
    condition,
    severe,
    severeReason,
  };
}

function weatherIcon(code: number | null): string {
  if (code === null) return '';
  if (code >= 95) return '⛈️';
  if (code >= 51) return '🌧️';
  if (code >= 45) return '🌫️';
  if (code >= 3) return '☁️';
  return code === 2 ? '⛅' : '☀️';
}

function formatTown(loc: LocationForecast): string {
  const temp =
    loc.minC !== null && loc.maxC !== null
      ? `${loc.minC}–${loc.maxC}°`
      : loc.maxC !== null
        ? `${loc.maxC}°`
        : 'N/A';
  const rain =
    loc.rainProbability !== null && loc.rainProbability >= 40 ? `${loc.rainProbability}%` : '';

  return `*${loc.name}* ${temp} ${weatherIcon(loc.weatherCode)}${rain}`.trim();
}

/** Puts towns side by side, two to a line. */
function pairTowns(locations: LocationForecast[]): string[] {
  const lines: string[] = [];
  for (let i = 0; i < locations.length; i += 2) {
    lines.push(locations.slice(i, i + 2).map(formatTown).join('  |  '));
  }
  return lines;
}

export function formatWeatherWatchBlock(payload: WeatherWatchPayload): {
  block: string;
  severeLocations: LocationForecast[];
  formattedDateLabel: string;
} {
  const evaluated = payload.locations.map(evaluateLocationForecast);
  const masvingo = evaluated.filter((l) => l.region === 'masvingo_lowveld');
  const majorCities = evaluated.filter((l) => l.region === 'major_cities');
  const severeLocations = evaluated.filter((l) => l.severe);

  const lines = [
    '🌦️ *KUVHENEKA WEATHER WATCH*',
    '_Plan your day. Stay informed. Stay safe._',
    '',
    '*Masvingo & Lowveld*',
    ...pairTowns(masvingo),
    '',
    '*Major Towns & Cities*',
    ...pairTowns(majorCities),
    '_Low–high °C. % = chance of rain, shown from 40%._',
    '',
    '📌 *Source:* Meteorological Services Department (MSD) Zimbabwe / Kuvheneka Weather Desk',
  ];

  let formattedDateLabel = payload.date;
  if (/^\d{4}-\d{2}-\d{2}$/.test(payload.date)) {
    const parsed = new Date(`${payload.date}T09:00:00+02:00`);
    if (!Number.isNaN(parsed.getTime())) {
      formattedDateLabel = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Harare',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }).format(parsed);
    }
  }

  return {
    block: lines.join('\n'),
    severeLocations,
    formattedDateLabel,
  };
}
