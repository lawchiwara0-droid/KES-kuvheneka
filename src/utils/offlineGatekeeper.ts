import {
  AGENT_SLOT_LABELS,
  getCategoryById,
  getPublicationTypeById,
  getSlotById,
  type CategoryId,
  type ChannelProfile,
  type EditorialFlag,
  type FactCheckItem,
  type PublicationTypeId,
  type RefineAction,
  type RequiredFieldCheck,
  type ScamRiskScore,
  type SlotId,
  type VerificationResult,
} from '../types/editorial';

const DEFAULT_FOOTER = [
  '━━━━━━━━━━━━━━',
  '*KUVHENEKA*',
  '_Shining a light on jobs, news & opportunities._ ✨',
].join('\n');

const FEE_SCAM_REGEX =
  /\b(ecocash|innbucks|onemoney|mukuru|zipit|registration fee|application fee|processing fee|medical fee|uniform fee|admin fee|pay (?:us\$|\$|usd|zig)?\s?\d+.*(apply|register|shortlist|clearance|interview))\b/i;

const GENERIC_EMAIL_REGEX =
  /[a-zA-Z0-9._%+-]+@(gmail\.com|yahoo\.com|hotmail\.com|outlook\.com)/i;

const MAJOR_ORG_REGEX =
  /\b(ministry|government|econet|netone|delta|zesa|zetdc|nssa|zimra|unicef|undp|world bank|cbz|fbc|stanbic|std bank|old mutual|tongaat|zimplats|mimosa|ngo|council|city of)\b/i;

const FORWARD_CLUE_REGEX =
  /\b(forwarded many times|share to \d+|forward to \d+|urgent massive hiring|no experience needed.*\$\d+)\b/i;

const PROMO_CLUE_REGEX =
  /\b(sale|discount|promo|order now|buy now|slashing prices|special offer|book yours|whatsapp us on|in stock|delivery available)\b/i;

const DEADLINE_CLUE_REGEX =
  /\b(deadline|closing date|apply by|due by|before \d{1,2}\s+[a-z]+|\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+20\d{2})\b/i;

export function runOfflineGatekeeper(input: {
  rawContent: string;
  source: string;
  category: CategoryId;
  publicationType: PublicationTypeId;
  isPaid: boolean;
  selectedSlotId: SlotId;
  profile?: ChannelProfile;
}): VerificationResult {
  const text = input.rawContent.trim();
  const source = input.source.trim();
  const pubMeta = getPublicationTypeById(input.publicationType);
  const scamRedFlags: string[] = [];
  const editorialFlags: EditorialFlag[] = [];

  const hasFeeTrap = FEE_SCAM_REGEX.test(text);
  const hasGenericEmail = GENERIC_EMAIL_REGEX.test(text);
  const mentionsMajorOrg = MAJOR_ORG_REGEX.test(text);
  const hasForwardClue = FORWARD_CLUE_REGEX.test(text);
  const hasDeadline = DEADLINE_CLUE_REGEX.test(text);
  const detectedAsPromotional =
    input.isPaid || pubMeta.forcesAdvert || PROMO_CLUE_REGEX.test(text);

  if (hasFeeTrap) {
    scamRedFlags.push(
      'Mentions upfront mobile-money or processing fee (EcoCash/InnBucks/registration fee) — classic Zimbabwe job/bursary scam marker.',
    );
    editorialFlags.push({
      severity: 'critical',
      label: 'Upfront Fee Flagged',
      detail: 'Submission references mobile-money or application fees. Human rejection recommended unless officially verified.',
    });
  }

  if (hasGenericEmail && mentionsMajorOrg) {
    scamRedFlags.push(
      'Major corporate/NGO/ministry name paired with a free Gmail/Yahoo/Hotmail contact address.',
    );
    editorialFlags.push({
      severity: 'critical',
      label: 'Unverified Free Email Domain',
      detail: 'Large employers and ministries rarely recruit through generic personal email addresses.',
    });
  }

  if (hasForwardClue) {
    scamRedFlags.push('Contains viral WhatsApp forward phrasing or unverified mass-hiring language.');
    editorialFlags.push({
      severity: 'warning',
      label: 'Recycled Forward Indicators',
      detail: 'Verify whether this notice is an outdated or manipulated viral forward.',
    });
  }

  if ((input.category === 'jobs' || input.publicationType === 'community_notice') && !hasDeadline) {
    scamRedFlags.push('No explicit closing date or deadline detected.');
  }

  let scamRiskScore: ScamRiskScore = 'low_risk';
  if (hasFeeTrap || (hasGenericEmail && mentionsMajorOrg)) {
    scamRiskScore = 'high_scam_alert';
  } else if (scamRedFlags.length > 0 || !source) {
    scamRiskScore = 'verify_source';
  }

  const isAdvert = input.isPaid || pubMeta.forcesAdvert || detectedAsPromotional;
  const finalSlotId: SlotId = isAdvert ? 'adverts' : input.selectedSlotId;
  const reroutedFromNewsSlot = isAdvert && input.selectedSlotId !== 'adverts';

  let recommendedSlotId: SlotId = input.selectedSlotId;
  if (isAdvert) {
    recommendedSlotId = 'adverts';
  } else if (input.category === 'jobs') {
    recommendedSlotId = 'morning';
  } else if (input.publicationType === 'news_article' || input.category === 'audio') {
    recommendedSlotId = 'evening';
  } else {
    recommendedSlotId = 'midday';
  }

  const requiredFieldsCheck: RequiredFieldCheck[] = [];
  if (input.category === 'jobs' || input.publicationType === 'community_notice') {
    requiredFieldsCheck.push(
      { field: 'Title / Opportunity', present: text.length > 20, valueOrNote: 'Confirm headline/role in draft (offline scan)' },
      { field: 'Organization', present: mentionsMajorOrg || text.length > 40, valueOrNote: 'Corroborate organization name manually' },
      { field: 'Location', present: /\b(harare|bulawayo|masvingo|mutare|gweru|chiredzi|kwekwe|zimbabwe|remote)\b/i.test(text), valueOrNote: 'Confirm duty station / area' },
      { field: 'Contact / Application method', present: /(@|http|apply|send cv|whatsapp|\+263)/i.test(text), valueOrNote: 'Confirm official contact channel' },
      { field: 'Closing date', present: hasDeadline, valueOrNote: hasDeadline ? 'Deadline cue found — confirm year' : 'Missing clear closing date' },
    );
  } else if (input.category === 'business') {
    requiredFieldsCheck.push(
      { field: 'Business name', present: text.length > 15, valueOrNote: 'Confirm business name' },
      { field: 'Service / product', present: text.length > 25, valueOrNote: 'Confirm service/product summary' },
      { field: 'Location', present: /\b(harare|bulawayo|masvingo|mutare|gweru|chiredzi|kwekwe|shop|street|ave|road|way)\b/i.test(text), valueOrNote: 'Confirm physical address or service area' },
      { field: 'Contact details', present: /(\+263|07\d|@|http|whatsapp)/i.test(text), valueOrNote: 'Confirm phone, WhatsApp, or email' },
    );
  } else {
    requiredFieldsCheck.push({
      field: 'Source attribution',
      present: Boolean(source),
      valueOrNote: source || 'Missing source attribution',
    });
  }

  const missingRequired = requiredFieldsCheck.some((r) => !r.present);
  const status = missingRequired
    ? 'missing_info'
    : scamRiskScore !== 'low_risk' || reroutedFromNewsSlot
      ? 'warning'
      : 'pass';

  const cat = getCategoryById(input.category);
  const slot = getSlotById(finalSlotId, input.profile?.slots);
  const footer = input.profile?.footerSignature?.trim() || DEFAULT_FOOTER;
  const headerLine = isAdvert
    ? `*ADVERT* | ${cat.emoji} *${cat.label.toUpperCase()}*`
    : `${slot.emoji} *${slot.label.toUpperCase()}*`;

  const paragraphs = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const headline = paragraphs[0] ? `*${paragraphs[0].replace(/\*/g, '')}*` : '*Editorial Dispatch*';
  const bodyLines = paragraphs.slice(1).map((line) => (line.startsWith('•') ? line : `• ${line}`));

  const parts = [headerLine, headline, ''];
  if (bodyLines.length > 0) {
    parts.push(...bodyLines, '');
  }
  if (!isAdvert && source) {
    parts.push(`📌 *Source:* ${source}`, '');
  }
  parts.push(footer);

  const factCheckChecklist: FactCheckItem[] = [];
  const urls = text.match(/https?:\/\/[^\s]+/gi);
  if (urls?.[0]) factCheckChecklist.push({ claim: `Verify URL with primary source: ${urls[0]}`, category: 'contact' });
  const phones = text.match(/(?:\+263|07[1378])\s?\d[\d\s-]{6,}/g);
  if (phones?.[0]) factCheckChecklist.push({ claim: `Confirm phone contact ownership: ${phones[0].trim()}`, category: 'contact' });
  if (source) factCheckChecklist.push({ claim: `Corroborate primary source: ${source}`, category: 'other' });
  if (factCheckChecklist.length === 0) {
    factCheckChecklist.push({
      claim: 'Independently confirm primary source, dates, and contacts before release.',
      category: 'other',
    });
  }

  return {
    status,
    statusSummary:
      scamRiskScore === 'high_scam_alert'
        ? 'Offline screening detected high-risk Zimbabwe scam indicators. Human source review required.'
        : 'Offline automated screening completed. Human source verification is required before publication.',
    scamRiskScore,
    scamRiskReason:
      scamRedFlags.length > 0
        ? scamRedFlags[0]
        : 'No common EcoCash/InnBucks or free-email scam patterns detected by automated offline screening (verify primary source).',
    scamRedFlags,
    publicationType: input.publicationType,
    recommendedSlotId,
    recommendedSlotLabel: `${slot.time} ${slot.label}` || AGENT_SLOT_LABELS[recommendedSlotId],
    recommendedSlotReason: isAdvert
      ? 'Sponsored/promotional content routes to the dedicated sponsored slot.'
      : `Matched to ${slot.time} ${slot.label} for ${pubMeta.label}.`,
    isAdvert,
    detectedAsPromotional,
    promotionalReason: detectedAsPromotional ? 'Sponsored Post type, promotional terms, or Paid toggle enabled.' : '',
    reroutedFromNewsSlot,
    originalSlotId: input.selectedSlotId,
    finalSlotId,
    editorialFlags,
    requiredFieldsCheck,
    factCheckChecklist,
    formattedPost: parts.join('\n'),
    engineMode: 'offline',
  };
}

export function applyOfflineRefinement(
  draft: string,
  action: RefineAction,
  footerSignature: string = DEFAULT_FOOTER,
): string {
  const clean = draft.replace(/\r\n/g, '\n').trim();
  const footerIdx = clean.indexOf('━━━━━━━━━━━━━━');
  const bodyWithoutFooter =
    footerIdx >= 0 ? clean.slice(0, footerIdx).trim() : clean;
  const footer = footerSignature.trim() || DEFAULT_FOOTER;

  if (action === 'scam_disclaimer') {
    if (bodyWithoutFooter.includes('Safety Note')) {
      return clean;
    }
    const disclaimer =
      '⚠️ _Kuvheneka Safety Note: Legitimate employers and bursary boards never ask for EcoCash, InnBucks, or registration fees before an interview. Verify via official channels._';
    const sourceIdx = bodyWithoutFooter.indexOf('📌 *Source:*');
    if (sourceIdx >= 0) {
      const beforeSource = bodyWithoutFooter.slice(0, sourceIdx).trimEnd();
      const sourceTail = bodyWithoutFooter.slice(sourceIdx).trimStart();
      return `${beforeSource}\n\n${disclaimer}\n\n${sourceTail}\n\n${footer}`;
    }
    return `${bodyWithoutFooter}\n\n${disclaimer}\n\n${footer}`;
  }

  if (action === 'shonglish') {
    const lines = bodyWithoutFooter.split('\n');
    const alreadyGreeted = /makadii mhuri/i.test(bodyWithoutFooter);
    const tail = alreadyGreeted
      ? bodyWithoutFooter
      : `${lines[0]}\n${lines[1] ?? ''}\n\n_Makadii mhuri yeKuvheneka!_ ${lines.slice(2).join('\n').trim()}`;
    return `${tail.trim()}\n\n_Usasara kumashure — bata mukana uyu kana kuzivisawo shamwari!_\n\n${footer}`;
  }

  const lines = bodyWithoutFooter
    .split('\n')
    .map((l) => l.trim())
    .filter((l, idx, arr) => l.length > 0 || (idx > 0 && arr[idx - 1].length > 0));
  const compacted = lines.slice(0, Math.max(4, Math.ceil(lines.length * 0.72))).join('\n');
  return `${compacted}\n\n${footer}`;
}
