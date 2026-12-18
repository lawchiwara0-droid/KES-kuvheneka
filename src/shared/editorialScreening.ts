import {
  AGENT_SLOT_LABELS,
  PUBLICATION_TYPES,
  type CategoryId,
  type FactCheckItem,
  type PublicationTypeId,
  type RefineAction,
  type SlotId,
  type VerificationResult,
} from '../types/editorial';

export const SCREENING_MODEL = 'gemini-4-hydrogen';

export const DEFAULT_SIGNATURE_FOOTER = [
  '━━━━━━━━━━━━━━',
  '*KUVHENEKA*',
  '_Shining a light on jobs, news & opportunities._ ✨',
].join('\n');

export const CATEGORY_META: Record<
  CategoryId,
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
    requiredChecks: [
      'Source attribution',
      'What happened / notice summary',
      'Date or timeframe',
      'Location / affected area',
    ],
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
    requiredChecks: [
      'Source or authority reference',
      'Actionable takeaway',
      'Relevant audience / applicability',
    ],
  },
  audio: {
    label: 'Occasional audio of public interest',
    emoji: '🎙️',
    headerTitle: 'PUBLIC INTEREST AUDIO',
    requiredChecks: [
      'Speaker / source attribution',
      'Topic summary',
      'Date / context of recording',
    ],
  },
};

export const SLOT_META: Record<
  SlotId,
  { time: string; emoji: string; label: string; header: string }
> = {
  morning: {
    time: '08:00',
    emoji: '🌅',
    label: 'Morning Brief',
    header: '🌅 *MORNING BRIEF*',
  },
  midday: {
    time: '13:00',
    emoji: '☀️',
    label: 'Midday Bulletin',
    header: '☀️ *MIDDAY BULLETIN*',
  },
  evening: {
    time: '19:00',
    emoji: '🌆',
    label: 'Evening News',
    header: '🌆 *EVENING NEWS*',
  },
  adverts: {
    time: '19:30',
    emoji: '📢',
    label: 'Scheduled Advertisements',
    header: '📢 *SCHEDULED ADVERTISEMENT*',
  },
};

export interface AuditResponse {
  status: 'pass' | 'warning' | 'missing_info';
  statusSummary: string;
  scamRiskScore: 'low_risk' | 'verify_source' | 'high_scam_alert';
  scamRiskReason: string;
  scamRedFlags: string[];
  recommendedSlotId: SlotId;
  recommendedSlotReason: string;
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
  factCheckChecklist: FactCheckItem[];
  formattedPost: string;
}

export function normalizeWhatsAppPost(
  rawFormatted: string,
  options: {
    isAdvert: boolean;
    category: CategoryId;
    finalSlotId: SlotId;
    source: string;
    footerSignature?: string;
  },
): string {
  let text = rawFormatted.replace(/\r\n/g, '\n').trim();

  text = text
    .replace(
      /\n*[━─—-]{5,}\s*\n\*?(?:KUVHENEKA|LOWVELD CHECKPOINT|[A-Z0-9\s]{3,40})\*?[\s\S]*$/i,
      '',
    )
    .trim();

  const catInfo = CATEGORY_META[options.category] ?? CATEGORY_META.news;
  const footer = options.footerSignature?.trim() || DEFAULT_SIGNATURE_FOOTER;

  if (options.isAdvert) {
    const startsWithAdvert = /^\*ADVERT\*/i.test(text);
    if (!startsWithAdvert) {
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
    const hasSourceLine = /📌\s*\*?Source:?\*?/i.test(text);
    if (!hasSourceLine && options.source.trim().length > 0) {
      text = `${text}\n\n📌 *Source:* ${options.source.trim()}`;
    }
  }

  return `${text}\n\n${footer}`;
}

export function buildScreeningPrompts(params: {
  profileName: string;
  publicationType: PublicationTypeId;
  category: CategoryId;
  isPaid: boolean;
  selectedSlotId: SlotId;
  customSlotLabel?: string;
  footerSignature: string;
  source: string;
  rawContent: string;
}): { systemInstruction: string; userPrompt: string } {
  const catMeta = CATEGORY_META[params.category] ?? CATEGORY_META.news;
  const slotMeta = SLOT_META[params.selectedSlotId] ?? SLOT_META.midday;
  const pubMeta =
    PUBLICATION_TYPES.find((p) => p.id === params.publicationType) ??
    PUBLICATION_TYPES[0];
  const activeHeader = params.customSlotLabel
    ? `${slotMeta.emoji} *${params.customSlotLabel.toUpperCase()}*`
    : slotMeta.header;

  const systemInstruction = [
    `You are the Automated Editorial Screening & Formatting Agent for "${params.profileName}" inside Kuvheneka Editorial Studio.`,
    'CRITICAL PRINCIPLE: You perform AUTOMATED SCREENING ONLY — you NEVER establish or certify truth. Human source verification is required before publication. Never write phrases claiming the post is "fact-checked" or "verified by AI"; instead describe results as automated screening checks requiring human verification.',
    '',
    'PUBLICATION TYPE RULES:',
    `- Current Publication Type: ${pubMeta.label} — ${pubMeta.description}`,
    `- Approval Requirement: ${pubMeta.approvalRequirement}`,
    params.publicationType === 'news_article'
      ? '- Because this is a News Article, flag any single-source claims, unattributed quotes, or allegations needing independent corroboration and senior editor sign-off.'
      : '',
    params.publicationType === 'community_notice'
      ? '- Because this is a Community Notice, strictly check for explicit closing dates/deadlines and verifiable contact channels.'
      : '',
    params.publicationType === 'sponsored_post'
      ? '- Because this is a Sponsored Post, treat it as an advert with *ADVERT* disclosure and route to the sponsored slot.'
      : '',
    '',
    'STRICT SCREENING & SCAM-CHECK RULES:',
    '1. ZIMBABWEAN SCAM & PROVENANCE SCREENING (scamRiskScore):',
    '   - Scan for Zimbabwean job, bursary, tender, and opportunity scam red flags:',
    '     * Upfront payment requests via EcoCash, InnBucks, OneMoney, Mukuru, Zipit, or cash for registration, application processing, medicals, uniforms, or shortlisting.',
    '     * Generic free email addresses (@gmail.com, @yahoo.com, @hotmail.com, @outlook.com) or personal WhatsApp numbers claiming to recruit for major corporates, parastatals, banks, mines, UN/NGOs, or government ministries.',
    '     * Missing closing dates/deadlines or expired/recycled dates from previous years.',
    '     * Recycled viral forward language ("Forwarded many times", "share to 10 groups").',
    '   - Set scamRiskScore = "high_scam_alert" if upfront fees, suspicious Gmail/personal WhatsApp for major employers, or clear fraud markers exist.',
    '   - Set scamRiskScore = "verify_source" if source provenance is thin, deadlines/application channels are incomplete, recycled forward cues appear, or primary corroboration is needed.',
    '   - Set scamRiskScore = "low_risk" ONLY when no automated scam flags are detected (human source verification is still required!).',
    '   - In statusSummary and scamRiskReason, frame clean results accurately (e.g., "Automated screening found no scam flags; human primary source verification is required before publication.").',
    '',
    '2. ADVERT & PROMO DETECTION:',
    '   - If Publication Type is Sponsored Post, Paid/Sponsored toggle is ON, OR raw text is clearly commercial/promotional advertising, set detectedAsPromotional = true and briefly explain why.',
    '   - When isPaid is true OR detectedAsPromotional is true, start formattedPost with `*ADVERT* | ' +
      `${catMeta.emoji} *${catMeta.headerTitle}*` +
      '`.',
    '',
    '3. RECOMMENDED CAT BROADCAST SLOT (recommendedSlotId):',
    '   - "morning" -> 08:00 Morning Brief / Jobs & Opportunities',
    '   - "midday" -> 13:00 Midday Bulletin',
    '   - "evening" -> 19:00 Evening News (including investigative News Articles)',
    '   - "adverts" -> 19:30 Sponsored Advertisements (MUST be chosen if promotional/sponsored)',
    '',
    '4. SCREENING AUDIT STATUS & MANDATORY HUMAN CHECKLIST:',
    '   - status = "missing_info" if ANY mandatory category field is missing or source attribution is absent.',
    '   - status = "warning" if scam/editorial screening flags exist, corroboration is needed, or promo routing applies.',
    '   - status = "pass" ONLY when mandatory fields are present and automated screening finds no red flags.',
    '   - Never fabricate missing details. If a critical detail is missing, insert `[CONFIRM BEFORE PUBLISHING]` in formattedPost so the editor resolves it before publishing.',
    `   - For category (${catMeta.label}), evaluate these required fields in requiredFieldsCheck: ${catMeta.requiredChecks.join(', ')}.`,
    '   - Extract 2 to 8 specific factual claims, names, dates, figures, locations, and contacts into factCheckChecklist for HUMAN verification.',
    '',
    '5. WHATSAPP POST FORMATTER:',
    '   - Use WhatsApp-native markup ONLY: *Bold Headlines*, _italic_, ~strikethrough~, clean bullets (•), short mobile-friendly paragraphs. NEVER use Markdown # headings, **double asterisks**, or [text](url) links.',
    `   - Non-advert header: \`${activeHeader}\`; Advert header: \`*ADVERT* | ${catMeta.emoji} *${catMeta.headerTitle}*\`.`,
    '   - For non-adverts, include `📌 *Source:* <Source Name or URL>` above the footer.',
    '   - Append this exact signature footer at the very end:',
    params.footerSignature,
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt = [
    `Active Channel Profile: ${params.profileName}`,
    `Publication Type: ${pubMeta.label}`,
    `Selected Category: ${catMeta.emoji} ${catMeta.label}`,
    `Paid / Sponsored Toggle: ${params.isPaid ? 'ON' : 'OFF'}`,
    `Selected Broadcast Slot: ${slotMeta.time} — ${params.customSlotLabel ?? slotMeta.label}`,
    `Source / Reference Provided: ${params.source || '(none provided)'}`,
    '',
    '--- RAW SUBMISSION CONTENT ---',
    params.rawContent,
    '--- END RAW SUBMISSION ---',
  ].join('\n');

  return { systemInstruction, userPrompt };
}

const VALID_SLOTS = new Set<SlotId>(['morning', 'midday', 'evening', 'adverts']);

export function resolveVerificationResult(
  parsed: AuditResponse,
  params: {
    publicationType: PublicationTypeId;
    category: CategoryId;
    isPaid: boolean;
    selectedSlotId: SlotId;
    source: string;
    footerSignature: string;
    engineMode: 'gemini' | 'browser_gemini';
  },
): VerificationResult {
  const isAdvert = params.isPaid || parsed.detectedAsPromotional === true;
  const finalSlotId: SlotId = isAdvert ? 'adverts' : params.selectedSlotId;
  const reroutedFromNewsSlot = isAdvert && params.selectedSlotId !== 'adverts';
  const recommendedSlotId: SlotId = isAdvert
    ? 'adverts'
    : VALID_SLOTS.has(parsed.recommendedSlotId)
      ? parsed.recommendedSlotId
      : params.selectedSlotId;

  const validRiskScores = new Set([
    'low_risk',
    'verify_source',
    'high_scam_alert',
  ]);
  let scamRiskScore: 'low_risk' | 'verify_source' | 'high_scam_alert' =
    validRiskScores.has(parsed.scamRiskScore)
      ? parsed.scamRiskScore
      : 'verify_source';

  const hasMissingRequired = Array.isArray(parsed.requiredFieldsCheck)
    ? parsed.requiredFieldsCheck.some((item) => !item.present)
    : false;
  const hasCriticalFlag = Array.isArray(parsed.editorialFlags)
    ? parsed.editorialFlags.some((f) => f.severity === 'critical')
    : false;
  const hasWarningFlag = Array.isArray(parsed.editorialFlags)
    ? parsed.editorialFlags.some((f) => f.severity === 'warning')
    : false;

  if (scamRiskScore === 'low_risk' && hasCriticalFlag) {
    scamRiskScore = 'high_scam_alert';
  }

  let resolvedStatus: 'pass' | 'warning' | 'missing_info' = parsed.status;
  if (hasMissingRequired) {
    resolvedStatus = 'missing_info';
  } else if (scamRiskScore !== 'low_risk' && resolvedStatus === 'pass') {
    resolvedStatus = 'warning';
  } else if (hasCriticalFlag && resolvedStatus === 'pass') {
    resolvedStatus = 'warning';
  } else if (
    (hasWarningFlag || (parsed.detectedAsPromotional && !params.isPaid)) &&
    resolvedStatus === 'pass'
  ) {
    resolvedStatus = 'warning';
  }

  const checklistItems: FactCheckItem[] =
    Array.isArray(parsed.factCheckChecklist) &&
    parsed.factCheckChecklist.length > 0
      ? parsed.factCheckChecklist
      : [
          {
            claim: params.source
              ? `Corroborate primary source attribution: ${params.source}`
              : 'Verify primary source, dates, and contacts before publication.',
            category: 'other',
          },
        ];

  const normalizedPost = normalizeWhatsAppPost(parsed.formattedPost ?? '', {
    isAdvert,
    category: params.category,
    finalSlotId,
    source: params.source,
    footerSignature: params.footerSignature,
  });

  return {
    status: resolvedStatus,
    statusSummary:
      parsed.statusSummary ||
      'Automated screening complete. Human source verification is required before publication.',
    scamRiskScore,
    scamRiskReason:
      scamRiskScore === 'low_risk'
        ? 'Automated Screening: No Scam Flags Detected (Verify Primary Source).'
        : parsed.scamRiskReason ||
          'Screening warnings require human primary source review.',
    scamRedFlags: Array.isArray(parsed.scamRedFlags) ? parsed.scamRedFlags : [],
    publicationType: params.publicationType,
    recommendedSlotId,
    recommendedSlotLabel:
      AGENT_SLOT_LABELS[recommendedSlotId] ?? AGENT_SLOT_LABELS.midday,
    recommendedSlotReason:
      parsed.recommendedSlotReason ||
      (isAdvert
        ? 'Sponsored/promotional content routes to the sponsored slot.'
        : 'Matched to the most suitable CAT broadcast window.'),
    isAdvert,
    detectedAsPromotional: parsed.detectedAsPromotional === true,
    promotionalReason: parsed.promotionalReason || '',
    reroutedFromNewsSlot,
    originalSlotId: params.selectedSlotId,
    finalSlotId,
    editorialFlags: Array.isArray(parsed.editorialFlags)
      ? parsed.editorialFlags
      : [],
    requiredFieldsCheck: Array.isArray(parsed.requiredFieldsCheck)
      ? parsed.requiredFieldsCheck
      : [],
    factCheckChecklist: checklistItems,
    formattedPost: normalizedPost,
    engineMode: params.engineMode,
  };
}

export const REFINEMENT_DIRECTIVES: Record<RefineAction, string> = {
  shorter:
    'Tighten and shorten this WhatsApp Channel post by roughly 30-40% so it is ultra-scannable on mobile. Keep EVERY verified detail, date, deadline, location, application step, header, `*ADVERT*` tag (if present), `📌 *Source:*` line (if non-advert), and signature footer.',
  scam_disclaimer:
    'Keep all existing post details intact and add a crisp scam-awareness safety disclaimer right before the `📌 *Source:*` line (or before the signature footer for adverts): `⚠️ _Kuvheneka Safety Note: Legitimate employers and bursary boards never ask for EcoCash, InnBucks, or registration fees before an interview. Always verify via official channels._`',
  shonglish:
    'Apply a warm, respectful, natural Zimbabwean English + light Shona ("Shonglish") polish to the opening greeting, transitional phrases, and closing call-to-action (e.g., *Makadii mhuri yeKuvheneka*, *Usasara kumashure*, *Bata mukana uyu*, *Shingirira*), while keeping all factual details, job titles, dates, requirements, contacts, and source lines in crystal-clear English.',
};
