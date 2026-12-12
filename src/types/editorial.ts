export type CategoryId = 'jobs' | 'news' | 'business' | 'tips' | 'audio';

export type SlotId = 'morning' | 'midday' | 'evening' | 'adverts';

export type VerificationStatus = 'pass' | 'warning' | 'missing_info';

export type ScamRiskScore = 'low_risk' | 'verify_source' | 'high_scam_alert';

export type RefineAction = 'shorter' | 'scam_disclaimer' | 'shonglish';

export type FlagSeverity = 'critical' | 'warning' | 'info';

export type FactCategory = 'date' | 'figure' | 'name' | 'location' | 'contact' | 'other';

export const DEVELOPER_CREDIT = 'Created by Lawson Chiwara' as const;

export const AGENT_SLOT_LABELS: Record<SlotId, string> = {
  morning: '07:30 Jobs & Opportunities',
  midday: '12:30 Midday Bulletin',
  evening: '18:30 Evening News',
  adverts: '19:30 Sponsored Ad',
};

export interface CategoryOption {
  id: CategoryId;
  emoji: string;
  label: string;
  requiredSummary: string;
}

export interface BroadcastSlot {
  id: SlotId;
  time: string;
  minutesFromMidnight: number;
  emoji: string;
  label: string;
  shortLabel: string;
  isAdvertSlot: boolean;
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

export interface VerificationResult {
  status: VerificationStatus;
  statusSummary: string;
  scamRiskScore: ScamRiskScore;
  scamRiskReason: string;
  scamRedFlags: string[];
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
  engineMode?: 'gemini' | 'offline';
}

export interface WhapiSettings {
  apiToken: string;
  channelId: string;
}

export interface PublishOutcome {
  type: 'success' | 'error';
  message: string;
  messageId?: string;
  publishedAt?: string;
  slotId?: SlotId;
}

export const DEFAULT_CHANNEL_ID = '120363414159718273@newsletter';

export const STORAGE_KEYS = {
  API_TOKEN: 'kuvheneka_whapi_api_token',
  CHANNEL_ID: 'kuvheneka_whapi_channel_id',
  DRAFT_CACHE: 'kuvheneka_offline_draft_cache',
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

export const BROADCAST_SLOTS: BroadcastSlot[] = [
  {
    id: 'morning',
    time: '07:30',
    minutesFromMidnight: 7 * 60 + 30,
    emoji: '🌅',
    label: 'Morning Brief + Weather Watch',
    shortLabel: 'Morning Brief',
    isAdvertSlot: false,
  },
  {
    id: 'midday',
    time: '12:30',
    minutesFromMidnight: 12 * 60 + 30,
    emoji: '☀️',
    label: 'Midday Update',
    shortLabel: 'Midday Update',
    isAdvertSlot: false,
  },
  {
    id: 'evening',
    time: '18:30',
    minutesFromMidnight: 18 * 60 + 30,
    emoji: '🌆',
    label: 'Evening Review',
    shortLabel: 'Evening Review',
    isAdvertSlot: false,
  },
  {
    id: 'adverts',
    time: '19:30',
    minutesFromMidnight: 19 * 60 + 30,
    emoji: '📢',
    label: 'Scheduled advertisements',
    shortLabel: 'Scheduled Ads',
    isAdvertSlot: true,
  },
];

export function getSlotById(id: SlotId): BroadcastSlot {
  return BROADCAST_SLOTS.find((s) => s.id === id) ?? BROADCAST_SLOTS[0];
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
  now: Date = new Date(),
): { slotId: SlotId; dayLabel: 'today' | 'tomorrow'; harareTime: string } {
  const { formattedTime, minutesFromMidnight } = getHarareTimeInfo(now);

  if (isPaid) {
    const adSlot = getSlotById('adverts');
    return {
      slotId: 'adverts',
      dayLabel: minutesFromMidnight < adSlot.minutesFromMidnight ? 'today' : 'tomorrow',
      harareTime: formattedTime,
    };
  }

  const editorialSlots = BROADCAST_SLOTS.filter((s) => !s.isAdvertSlot);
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
  category: CategoryId;
  source: string;
  isPaid: boolean;
  rawContent: string;
}

export const SAMPLE_BRIEFS: SampleBrief[] = [
  {
    label: 'Job Listing',
    category: 'jobs',
    source: 'Econet Wireless Careers Portal (careers.econet.co.zw)',
    isPaid: false,
    rawContent:
      'Urgent hiring: Econet Wireless Zimbabwe is recruiting a Graduate Solar Technician based in Msasa, Harare. Must have a National Diploma in Electrical Power Engineering and Class 4 driver’s licence. 1 year attachment counts. Send CV and certified certificates to careers@econet.co.zw with subject "Graduate Solar Tech". Deadline 20 December 2026 at 16:00 CAT. No fees charged for applying.',
  },
  {
    label: 'Community Notice',
    category: 'news',
    source: 'City of Harare Water Department Notice',
    isPaid: false,
    rawContent:
      'Heads up Harare North! City of Harare says Morton Jaffray waterworks shutting down for 18hrs of valve replacements starting Friday 11 Dec at 20:00 until Saturday 12 Dec 14:00. Borrowdale, Mount Pleasant, Avondale, and Mabelreign will see dry taps or low pressure. Store water early and boil once supply resumes.',
  },
  {
    label: 'Promo Test',
    category: 'business',
    source: 'Direct Submission',
    isPaid: false,
    rawContent:
      'BIG DECEMBER SALE!! Kwekwe Solar Hub is slashing prices on 3kVA hybrid inverter kits from $1,150 down to $899 this week only! Includes 2x 450W panels + installation within Midlands. Visit Shop 4 Robert Mugabe Way, Kwekwe or WhatsApp +263 77 412 8890 to book yours TODAY before stock runs out!',
  },
];
