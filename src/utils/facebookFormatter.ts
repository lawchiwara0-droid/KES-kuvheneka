export function formatForFacebook(whatsappText: string): string {
  const cleaned = whatsappText
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/_([^_\n]+)_/g, '$1')
    .replace(/━+/g, '────────────────────')
    .trim();

  if (!cleaned) return '';

  // Keep user-supplied hashtags untouched if already present
  if (/(^|\s)#[A-Za-z0-9_]+/.test(cleaned)) {
    return cleaned;
  }

  const lower = cleaned.toLowerCase();
  const tags = new Set<string>(['#Kuvheneka', '#Zimbabwe']);

  if (/\b(job|jobs|vacanc|intern|internship|attachee|attachment|graduate trainee|recruit|hiring|career)\b/.test(lower)) {
    tags.add('#ZimbabweJobs');
    tags.add('#OpportunitiesZW');
    tags.add('#JobsZW');
  }

  if (/\b(scholarship|bursary|university|college|exam|zimsec|school|form one|students|education)\b/.test(lower)) {
    tags.add('#EducationZW');
    tags.add('#ScholarshipsZW');
  }

  if (/\b(weather|rain|rainfall|storm|thunderstorm|cyclone|flood|temperature|forecast|msd)\b/.test(lower)) {
    tags.add('#ZimWeather');
    tags.add('#WeatherWatch');
  }

  if (/\b(tender|business|entrepreneur|sme|finance|economy|zig|usd|fuel|price|tariff|investment)\b/.test(lower)) {
    tags.add('#ZimBusiness');
    tags.add('#EconomyZW');
  }

  if (/\b(health|hospital|clinic|medical|nursing|doctor|cholera|malaria)\b/.test(lower)) {
    tags.add('#HealthZW');
  }

  if (/\b(football|warriors|psl|dynamos|highlanders|caps united|cricket|chevrons|sport)\b/.test(lower)) {
    tags.add('#ZimSport');
  }

  if (/\bharare\b/.test(lower)) tags.add('#Harare');
  if (/\bbulawayo\b/.test(lower)) tags.add('#Bulawayo');
  if (/\b(masvingo|zaka|chiredzi|lowveld)\b/.test(lower)) tags.add('#Masvingo');
  if (/\bmutare\b/.test(lower)) tags.add('#Mutare');

  if (tags.size <= 2) {
    tags.add('#ZimbabweNews');
    tags.add('#ZimDiaspora');
  }

  const hashtagLine = Array.from(tags).slice(0, 6).join(' ');
  return `${cleaned}\n\n${hashtagLine}`;
}
