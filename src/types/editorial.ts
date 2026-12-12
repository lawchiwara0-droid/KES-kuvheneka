export type CategoryId = 'jobs' | 'news' | 'business' | 'tips' | 'audio';

export type SlotId = 'morning' | 'midday' | 'evening' | 'adverts';

export type PublicationTypeId =
  | 'channel_bulletin'
  | 'news_article'
  | 'sponsored_post'
  | 'community_notice';

export type DestinationType =
  | 'whatsapp_channel'
  | 'web_github_export'
  | 'editorial_queue';

export type VerificationStatus = 'pass' | 'warning' | 'missing_info';

export type ScamRiskScore = 'low_risk' | 'verify_source' | 'high_scam_alert';

export type RefineAction = 'shorter' | 'scam_disclaimer' | 'shonglish';

export type FlagSeverity = 'critical' | 'warning' | 'info';

export type FactCategory = 'date' | 'figure' | 'name' | 'location' | 'contact' | 'other';

export const DEVELOPER_CREDIT = 'Created by Lawson Chiwara' as const;

export const DEFAULT_CHANNEL_ID = '120363414159718273@newsletter';

export interface PublicationTypeOption {
  id: PublicationTypeId;
  label: string;
  shortLabel: string;
  description: string;
  approvalRequirement: string;
  forcesAdvert: boolean;
  requiresEditorSignOff: boolean;
}

export const PUBLICATION_TYPES: PublicationTypeOption[] = [
  {
    id: 'channel_bulletin',
    label: 'Channel Bulletin',
    shortLabel: 'Bulletin',
    description: 'Fast daily updates, weather watch, and service alerts.',
    approvalRequirement: 'Requires source attribution, verified checklist notes, and no unresolved placeholders.',
    forcesAdvert: false,
    requiresEditorSignOff: false,
  },
  {
    id: 'news_article',
    label: 'News Article',
    shortLabel: 'News Article',
    description: 'Investigative or news reporting (e.g., Lowveld Checkpoint).',
    approvalRequirement: 'Requires full source corroboration, all checklist evidence notes, and explicit Editor Sign-Off.',
    forcesAdvert: false,
    requiresEditorSignOff: true,
  },
  {
    id: 'sponsored_post',
    label: 'Sponsored Post',
    shortLabel: 'Sponsored',
    description: 'Commercial promotion or paid client announcement.',
    approvalRequirement: 'Automatically tagged *ADVERT* / sponsored disclosure and routed to the sponsored slot.',
    forcesAdvert: true,
    requiresEditorSignOff: false,
  },
  {
    id: 'community_notice',
    label: 'Community Notice',
    shortLabel: 'Community Notice',
    description: 'Civic, school, church, or verified job/opportunity notices.',
    approvalRequirement: 'Requires mandatory deadline, contact verification, and evidence notes.',
    forcesAdvert: false,
    requiresEditorSignOff: false,
  },
];

export function getPublicationTypeById(id: PublicationTypeId): PublicationTypeOption {
  return PUBLICATION_TYPES.find((p) => p.id === id) ?? PUBLICATION_TYPES[0];
}

export interface ChannelSlotConfig {
  id: SlotId;
  time: string;
  minutesFromMidnight: number;
  emoji: string;
  label: string;
  shortLabel: string;
  isAdvertSlot: boolean;
}

export interface ChannelProfile {
  id: string;
  name: string;
  tagline: string;
  destinationType: DestinationType;
  destination: string;
  whapiToken: string;
  footerSignature: string;
  slots: ChannelSlotConfig[];
  isDefault: boolean;
  isBuiltIn?: boolean;
}

export const KUVHENEKA_DEFAULT_SLOTS: ChannelSlotConfig[] = [
  {
    id: 'morning',
    time: '07:30',
    minutesFromMidnight: 7 * 60 + 30,
    emoji: '🌅',
    label: 'Morning Brief',
    shortLabel: 'Morning Brief',
    isAdvertSlot: false,
  },
  {
    id: 'midday',
    time: '12:30',
    minutesFromMidnight: 12 * 60 + 30,
    emoji: '☀️',
    label: 'Midday Bulletin',
    shortLabel: 'Midday Bulletin',
    isAdvertSlot: false,
  },
  {
    id: 'evening',
    time: '18:30',
    minutesFromMidnight: 18 * 60 + 30,
    emoji: '🌆',
    label: 'Evening News',
    shortLabel: 'Evening News',
    isAdvertSlot: false,
  },
  {
    id: 'adverts',
    time: '19:30',
    minutesFromMidnight: 19 * 60 + 30,
    emoji: '📢',
    label: 'Scheduled Advertisements',
    shortLabel: 'Sponsored Ads',
    isAdvertSlot: true,
  },
];

export const LOWVELD_DEFAULT_SLOTS: ChannelSlotConfig[] = [
  {
    id: 'morning',
    time: '08:00',
    minutesFromMidnight: 8 * 60,
    emoji: '🗞️',
    label: 'Morning Desk Dispatch',
    shortLabel: 'Morning Dispatch',
    isAdvertSlot: false,
  },
  {
    id: 'midday',
    time: '13:00',
    minutesFromMidnight: 13 * 60,
    emoji: '🔎',
    label: 'Midday Accountability Check',
    shortLabel: 'Midday Check',
    isAdvertSlot: false,
  },
  {
    id: 'evening',
    time: '17:30',
    minutesFromMidnight: 17 * 60 + 30,
    emoji: '📰',
    label: 'Evening Investigative Report',
    shortLabel: 'Evening Report',
    isAdvertSlot: false,
  },
  {
    id: 'adverts',
    time: '19:00',
    minutesFromMidnight: 19 * 60,
    emoji: '📢',
    label: 'Sponsored Notice',
    shortLabel: 'Sponsored Notice',
    isAdvertSlot: true,
  },
];

export const DEFAULT_CHANNEL_PROFILES: ChannelProfile[] = [
  {
    id: 'kuvheneka',
    name: 'Kuvheneka',
    tagline: 'Shining a light on jobs, news & opportunities.',
    destinationType: 'whatsapp_channel',
    destination: DEFAULT_CHANNEL_ID,
    whapiToken: '',
    footerSignature: [
      '━━━━━━━━━━━━━━',
      '*KUVHENEKA*',
      '_Shining a light on jobs, news & opportunities._ ✨',
    ].join('\n'),
    slots: KUVHENEKA_DEFAULT_SLOTS.map((s) => ({ ...s })),
    isDefault: true,
    isBuiltIn: true,
  },
  {
    id: 'lowveld-checkpoint',
    name: 'Lowveld Checkpoint',
    tagline: 'Independent Lowveld public-interest & accountability reporting.',
    destinationType: 'editorial_queue',
    destination: 'lowveld-checkpoint/release-queue',
    whapiToken: '',
    footerSignature: [
      '━━━━━━━━━━━━━━',
      '*LOWVELD CHECKPOINT*',
      '_Independent Lowveld reporting & civic accountability._',
    ].join('\n'),
    slots: LOWVELD_DEFAULT_SLOTS.map((s) => ({ ...s })),
    isDefault: false,
    isBuiltIn: true,
  },
];

export const AGENT_SLOT_LABELS: Record<SlotId, string> = {
  morning: '07:30 Morning Brief / Jobs & Opportunities',
  midday: '12:30 Midday Bulletin',
  evening: '18:30 Evening News',
  adverts: '19:30 Sponsored Advertisements',
};

export interface CategoryOption {
  id: CategoryId;
  emoji: string;
  label: string;
  requiredSummary: string;
}

export interface EditorialFlag {
  severity: FlagSeverity;
  label: string;
  detail: string;
}

export interface RequiredFieldCheck {
  field: string;
  present: boolean;
  valueOrNote: string;
}

export interface FactCheckItem {
  claim: string;
  category: FactCategory;
}

export interface HumanChecklistEntry {
  claim: string;
  category: FactCategory;
  checked: boolean;
  evidenceNote: string;
}

export interface EditorSignOff {
  confirmed: boolean;
  note: string;
}

export interface VerificationResult {
  status: VerificationStatus;
  statusSummary: string;
  scamRiskScore: ScamRiskScore;
  scamRiskReason: string;
  scamRedFlags: string[];
  publicationType: PublicationTypeId;
  recommendedSlotId: SlotId;
  recommendedSlotLabel: string;
  recommendedSlotReason: string;
  isAdvert: boolean;
  detectedAsPromotional: boolean;
  promotionalReason: string;
  reroutedFromNewsSlot: boolean;
  originalSlotId: SlotId;
  finalSlotId: SlotId;
  editorialFlags: EditorialFlag[];
  requiredFieldsCheck: RequiredFieldCheck[];
  factCheckChecklist: FactCheckItem[];
  formattedPost: string;
  engineMode?: 'gemini' | 'browser_gemini' | 'offline';
}

export interface PublishOutcome {
  type: 'success' | 'error';
  message: string;
  messageId?: string;
  publishedAt?: string;
  slotId?: SlotId;
  channelName?: string;
  destinationType?: DestinationType;
}

export interface QueuedEditorialItem {
  id: string;
  channelId: string;
  channelName: string;
  publicationType: PublicationTypeId;
  slotId: SlotId;
  slotLabel: string;
  body: string;
  verifiedCount: number;
  totalChecklistCount: number;
  queuedAt: string;
}

export const STORAGE_KEYS = {
  API_TOKEN: 'kuvheneka_whapi_api_token',
  CHANNEL_ID: 'kuvheneka_whapi_channel_id',
  PROFILES: 'kuvheneka_channel_profiles_v1',
  ACTIVE_PROFILE_ID: 'kuvheneka_active_profile_id',
  EDITORIAL_QUEUE: 'kuvheneka_editorial_queue_v1',
  DRAFT_CACHE: 'kuvheneka_offline_draft_cache',
  GEMINI_API_KEY: 'kuvheneka_gemini_api_key_local',
} as const;

export const CATEGORIES: CategoryOption[] = [
  {
    id: 'jobs',
    emoji: '💼',
    label: 'Job openings',
    requiredSummary: 'Checks title, organization, location, how to apply, and closing date',
  },
  {
    id: 'news',
    emoji: '📰',
    label: 'News and community notices',
    requiredSummary: 'Checks source attribution, core notice details, timeframe, and affected area',
  },
  {
    id: 'business',
    emoji: '🏪',
    label: 'Business spotlights',
    requiredSummary: 'Checks business name, service or product, location, and contact details',
  },
  {
    id: 'tips',
    emoji: '💡',
    label: 'Useful tips and information',
    requiredSummary: 'Checks source reference, actionable guidance, and intended audience',
  },
  {
    id: 'audio',
    emoji: '🎙️',
    label: 'Occasional audio of public interest',
    requiredSummary: 'Checks speaker attribution, topic summary, and recording context',
  },
];

export const BROADCAST_SLOTS: ChannelSlotConfig[] = KUVHENEKA_DEFAULT_SLOTS;

export function getSlotById(
  id: SlotId,
  slots: ChannelSlotConfig[] = KUVHENEKA_DEFAULT_SLOTS,
): ChannelSlotConfig {
  return slots.find((s) => s.id === id) ?? slots[0] ?? KUVHENEKA_DEFAULT_SLOTS[0];
}

export function getCategoryById(id: CategoryId): CategoryOption {
  return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0];
}

export function getHarareTimeInfo(now: Date = new Date()): {
  formattedTime: string;
  formattedDate: string;
  minutesFromMidnight: number;
} {
  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Harare',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const hour = Number(timeParts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(timeParts.find((p) => p.type === 'minute')?.value ?? '0');

  const formattedTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const formattedDate = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Harare',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(now);

  return {
    formattedTime,
    formattedDate,
    minutesFromMidnight: hour * 60 + minute,
  };
}

export function selectNextHarareSlot(
  isPaid: boolean,
  slots: ChannelSlotConfig[] = KUVHENEKA_DEFAULT_SLOTS,
  now: Date = new Date(),
): { slotId: SlotId; dayLabel: 'today' | 'tomorrow'; harareTime: string } {
  const { formattedTime, minutesFromMidnight } = getHarareTimeInfo(now);

  if (isPaid) {
    const adSlot = getSlotById('adverts', slots);
    return {
      slotId: 'adverts',
      dayLabel: minutesFromMidnight < adSlot.minutesFromMidnight ? 'today' : 'tomorrow',
      harareTime: formattedTime,
    };
  }

  const editorialSlots = slots.filter((s) => !s.isAdvertSlot);
  const upcoming = editorialSlots.find((s) => s.minutesFromMidnight > minutesFromMidnight);
  if (upcoming) {
    return {
      slotId: upcoming.id,
      dayLabel: 'today',
      harareTime: formattedTime,
    };
  }

  return {
    slotId: 'morning',
    dayLabel: 'tomorrow',
    harareTime: formattedTime,
  };
}

export interface SampleBrief {
  label: string;
  publicationType: PublicationTypeId;
  category: CategoryId;
  source: string;
  isPaid: boolean;
  rawContent: string;
}

export const SAMPLE_BRIEFS: SampleBrief[] = [
  {
    label: 'Job Listing',
    publicationType: 'community_notice',
    category: 'jobs',
    source: 'Econet Wireless Careers Portal (careers.econet.co.zw)',
    isPaid: false,
    rawContent:
      'Urgent hiring: Econet Wireless Zimbabwe is recruiting a Graduate Solar Technician based in Msasa, Harare. Must have a National Diploma in Electrical Power Engineering and Class 4 driver’s licence. 1 year attachment counts. Send CV and certified certificates to careers@econet.co.zw with subject "Graduate Solar Tech". Deadline 20 December 2026 at 16:00 CAT. No fees charged for applying.',
  },
  {
    label: 'Community Notice',
    publicationType: 'channel_bulletin',
    category: 'news',
    source: 'City of Harare Water Department Notice',
    isPaid: false,
    rawContent:
      'Heads up Harare North! City of Harare says Morton Jaffray waterworks shutting down for 18hrs of valve replacements starting Friday 11 Dec at 20:00 until Saturday 12 Dec 14:00. Borrowdale, Mount Pleasant, Avondale, and Mabelreign will see dry taps or low pressure. Store water early and boil once supply resumes.',
  },
  {
    label: 'Promo Test',
    publicationType: 'sponsored_post',
    category: 'business',
    source: 'Direct Submission',
    isPaid: true,
    rawContent:
      'BIG DECEMBER SALE!! Kwekwe Solar Hub is slashing prices on 3kVA hybrid inverter kits from $1,150 down to $899 this week only! Includes 2x 450W panels + installation within Midlands. Visit Shop 4 Robert Mugabe Way, Kwekwe or WhatsApp +263 77 412 8890 to book yours TODAY before stock runs out!',
  },
];
