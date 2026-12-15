import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Inbox,
  RefreshCw,
  ShieldCheck,
  ArrowUpRight,
  Share2,
  KeyRound,
  FileCheck2,
} from 'lucide-react';
import { Header } from './components/Header';
import { InputPanel, type WeatherFetchNotice } from './components/InputPanel';
import { OutputPanel } from './components/OutputPanel';
import { PublishModal } from './components/PublishModal';
import { SettingsModal } from './components/SettingsModal';
import { Toast } from './components/Toast';
import { DeskPanel } from './components/DeskPanel';
import {
  DEFAULT_CHANNEL_ID,
  DEFAULT_CHANNEL_PROFILES,
  DEVELOPER_CREDIT,
  KUVHENEKA_DEFAULT_SLOTS,
  STORAGE_KEYS,
  getPublicationTypeById,
  getSlotById,
  selectNextHarareSlot,
  type CategoryId,
  type ChannelProfile,
  type EditorSignOff,
  type HumanChecklistEntry,
  type PublicationTypeId,
  type PublishOutcome,
  type QueuedEditorialItem,
  type RefineAction,
  type SampleBrief,
  type SlotId,
  type VerificationResult,
} from './types/editorial';
import {
  WHATSAPP_CHANNEL_JID_PATTERN,
  isChecklistEntryVerified,
  validateBeforePublish,
  type AuthorizedDestinationProfile,
} from './shared/publishValidation';
import {
  applyOfflineRefinement,
  runOfflineGatekeeper,
} from './utils/offlineGatekeeper';
import {
  fetchWeatherDirectFromOpenMeteo,
  parseJsonOrDetectStaticHost,
  publishWhapiDirectFromBrowser,
} from './utils/apiFallback';
import {
  runBrowserGeminiRefinement,
  runBrowserGeminiScreening,
} from './utils/browserGeminiFallback';
import {
  WEATHER_DEFAULT_SOURCE,
  formatWeatherWatchBlock,
  type WeatherWatchPayload,
} from './utils/weatherWatch';

const FB_STORAGE_KEYS = {
  PAGE_ID: 'kuvheneka_fb_page_id',
  PAGE_TOKEN: 'kuvheneka_fb_page_token',
  ENABLED: 'kuvheneka_fb_crosspost_enabled',
};

const DEFAULT_FB_PAGE_ID = '61597181927990';

function formatForFacebook(whatsappText: string): string {
  return whatsappText
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/_([^_\n]+)_/g, '$1')
    .replace(/━+/g, '────────────────────')
    .trim();
}

async function publishToFacebookFromBrowser(
  pageId: string,
  accessToken: string,
  rawDraftText: string,
): Promise<{ ok: boolean; postId?: string; error?: string }> {
  try {
    const endpoint = new URL('https://facebook.com');
    endpoint.pathname = `/v21.0/${pageId.trim()}/feed`;
    const cleanMessage = formatForFacebook(rawDraftText);
    const urlMatch = cleanMessage.match(/https?:\/\/[^\s)]+/);

    const params = new URLSearchParams({
      message: cleanMessage,
      access_token: accessToken.trim(),
    });
    if (urlMatch?.[0]) {
      params.set('link', urlMatch[0]);
    }

    const res = await fetch(endpoint.toString(), {
      method: 'POST',
      body: params,
    });
    const data = (await res.json()) as { id?: string; error?: { message?: string } };
    if (!res.ok || !data.id) {
      return {
        ok: false,
        error: data.error?.message || `Facebook HTTP ${res.status}`,
      };
    }
    return { ok: true, postId: data.id };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error posting to Facebook.',
    };
  }
}

interface ScoutQueueCandidate {
  id: string;
  category: 'weather' | 'jobs' | string;
  sourceName: string;
  sourceUrl: string;
  retrievedAt: string;
  rawSummary: string;
  whatsappDraft?: string;
  facebookDraft?: string;
  verificationStatus?: string;
  missingFields?: string[];
  status?: string;
}

function cloneDefaultProfiles(): ChannelProfile[] {
  return DEFAULT_CHANNEL_PROFILES.map((p) => ({
    ...p,
    slots: p.slots.map((s) => ({ ...s })),
  }));
}

function loadStoredProfiles(): ChannelProfile[] {
  try {
    const rawProfiles = window.localStorage.getItem(STORAGE_KEYS.PROFILES);
    if (rawProfiles) {
      const parsed = JSON.parse(rawProfiles) as ChannelProfile[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((p) => ({
          ...p,
          slots:
            Array.isArray(p.slots) && p.slots.length === 4
              ? p.slots
              : KUVHENEKA_DEFAULT_SLOTS.map((s) => ({ ...s })),
        }));
      }
    }

    const defaults = cloneDefaultProfiles();
    const legacyToken = window.localStorage.getItem(STORAGE_KEYS.API_TOKEN) ?? '';
    const legacyChannel = window.localStorage.getItem(STORAGE_KEYS.CHANNEL_ID) ?? '';
    if (legacyToken || legacyChannel) {
      defaults[0] = {
        ...defaults[0],
        whapiToken: legacyToken.trim(),
        destination:
          legacyChannel && WHATSAPP_CHANNEL_JID_PATTERN.test(legacyChannel.trim())
            ? legacyChannel.trim()
            : DEFAULT_CHANNEL_ID,
      };
    }
    return defaults;
  } catch {
    return cloneDefaultProfiles();
  }
}

function loadActiveProfileId(profiles: ChannelProfile[]): string {
  try {
    const storedId = window.localStorage.getItem(STORAGE_KEYS.ACTIVE_PROFILE_ID);
    if (storedId && profiles.some((p) => p.id === storedId)) {
      return storedId;
    }
  } catch {
    // Ignore storage access issues
  }
  return profiles.find((p) => p.isDefault)?.id ?? profiles[0].id;
}

function loadEditorialQueue(): QueuedEditorialItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.EDITORIAL_QUEUE);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as QueuedEditorialItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function toAuthorizedProfiles(
  profiles: ChannelProfile[],
): AuthorizedDestinationProfile[] {
  return profiles.map((p) => ({
    id: p.id,
    name: p.name,
    destinationType: p.destinationType,
    destination: p.destination,
  }));
}

function loadStoredGeminiApiKey(): string {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.GEMINI_API_KEY) ?? '';
  } catch {
    return '';
  }
}

export default function App() {
  const [profiles, setProfiles] = useState<ChannelProfile[]>(() => loadStoredProfiles());
  const [activeProfileId, setActiveProfileId] = useState<string>(() =>
    loadActiveProfileId(loadStoredProfiles()),
  );
  const [geminiApiKey, setGeminiApiKey] = useState<string>(() =>
    loadStoredGeminiApiKey(),
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Facebook Simultaneous Cross-Posting State
  const [fbPageId, setFbPageId] = useState<string>(() => {
    try {
      return window.localStorage.getItem(FB_STORAGE_KEYS.PAGE_ID) || DEFAULT_FB_PAGE_ID;
    } catch {
      return DEFAULT_FB_PAGE_ID;
    }
  });
  const [fbPageToken, setFbPageToken] = useState<string>(() => {
    try {
      return window.localStorage.getItem(FB_STORAGE_KEYS.PAGE_TOKEN) || '';
    } catch {
      return '';
    }
  });
  const [fbCrossPostEnabled, setFbCrossPostEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(FB_STORAGE_KEYS.ENABLED) !== 'false';
    } catch {
      return true;
    }
  });
  const [isFbSetupOpen, setIsFbSetupOpen] = useState(false);

  // Preserve Exact Formatting (Direct Broadcast) Mode
  const [preserveExactFormatting, setPreserveExactFormatting] = useState<boolean>(true);

  const activeProfile = useMemo(
    () =>
      profiles.find((p) => p.id === activeProfileId) ??
      profiles.find((p) => p.isDefault) ??
      profiles[0],
    [profiles, activeProfileId],
  );

  const authorizedProfiles = useMemo(
    () => toAuthorizedProfiles(profiles),
    [profiles],
  );

  // Input & Workflow State
  const [publicationType, setPublicationType] =
    useState<PublicationTypeId>('channel_bulletin');
  const [rawContent, setRawContent] = useState('');
  const [source, setSource] = useState('');
  const [category, setCategory] = useState<CategoryId>('news');
  const [isPaid, setIsPaid] = useState(false);
  const [selectedSlotId, setSelectedSlotId] = useState<SlotId>(
    () => selectNextHarareSlot(false, activeProfile.slots).slotId,
  );
  const [autoSlotNote, setAutoSlotNote] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Hybrid Background Scout Inbox State
  const [scoutItems, setScoutItems] = useState<ScoutQueueCandidate[]>([]);
  const [isScoutLoading, setIsScoutLoading] = useState(false);
  const [isScoutExpanded, setIsScoutExpanded] = useState(false);
  const [dismissedScoutIds, setDismissedScoutIds] = useState<string[]>(() => {
    try {
      const saved = window.localStorage.getItem('kuvheneka_dismissed_scout_ids');
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  // 07:30 Weather Watch fetcher state
  const [isFetchingWeather, setIsFetchingWeather] = useState(false);
  const [weatherNotice, setWeatherNotice] = useState<WeatherFetchNotice | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  // Automated Screening & Human Verification State
  const [isGenerating, setIsGenerating] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [editedPost, setEditedPost] = useState('');
  const [checklistEntries, setChecklistEntries] = useState<HumanChecklistEntry[]>([]);
  const [editorSignOff, setEditorSignOff] = useState<EditorSignOff>({
    confirmed: false,
    note: '',
  });
  const [destinationConfirmed, setDestinationConfirmed] = useState(false);

  const [refiningAction, setRefiningAction] = useState<RefineAction | null>(null);
  const [refineError, setRefineError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    () => typeof navigator !== 'undefined' && navigator.onLine === false,
  );

  // Publishing & Queue State
  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishOutcome, setPublishOutcome] = useState<PublishOutcome | null>(null);
  const [editorialQueue, setEditorialQueue] = useState<QueuedEditorialItem[]>(() =>
    loadEditorialQueue(),
  );
  const [copiedRecently, setCopiedRecently] = useState(false);
  const [toast, setToast] = useState<{ message: string; variant: 'success' | 'info' } | null>(
    null,
  );

  const toastTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const outputAnchorRef = useRef<HTMLDivElement | null>(null);

  const isConnected =
    activeProfile.destinationType === 'whatsapp_channel'
      ? Boolean(
          activeProfile.whapiToken.trim() &&
            WHATSAPP_CHANNEL_JID_PATTERN.test(activeProfile.destination.trim()),
        )
      : Boolean(activeProfile.destination.trim());

  const showToast = useCallback(
    (message: string, variant: 'success' | 'info' = 'success') => {
      setToast({ message, variant });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 3200);
    },
    [],
  );

  const handleSaveFbSettings = (nextPageId: string, nextToken: string, enabled: boolean) => {
    const cleanId = nextPageId.trim() || DEFAULT_FB_PAGE_ID;
    const cleanToken = nextToken.trim();
    setFbPageId(cleanId);
    setFbPageToken(cleanToken);
    setFbCrossPostEnabled(enabled);
    try {
      window.localStorage.setItem(FB_STORAGE_KEYS.PAGE_ID, cleanId);
      window.localStorage.setItem(FB_STORAGE_KEYS.PAGE_TOKEN, cleanToken);
      window.localStorage.setItem(FB_STORAGE_KEYS.ENABLED, String(enabled));
    } catch {
      // Ignore storage errors
    }
    setIsFbSetupOpen(false);
    showToast(
      cleanToken && enabled
        ? 'Facebook Page Cross-Post enabled for simultaneous publishing!'
        : 'Facebook Page settings saved.',
    );
  };

  const fetchScoutQueue = useCallback(async (notifyOnSuccess = false) => {
    setIsScoutLoading(true);
    try {
      const base = import.meta.env.BASE_URL || './';
      const url = `${base.replace(/\/?$/, '/')}data/editorial-queue.json?t=${Date.now()}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) return;
      const payload = (await res.json()) as { items?: ScoutQueueCandidate[] };
      const items = Array.isArray(payload.items) ? payload.items : [];
      setScoutItems(items);
      if (notifyOnSuccess) {
        showToast(`Synced ${items.length} scouted items from Editorial Worker.`, 'info');
      }
    } catch {
      // Offline or queue not yet populated
    } finally {
      setIsScoutLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchScoutQueue(false);
  }, [fetchScoutQueue]);

  const visibleScoutItems = useMemo(
    () => scoutItems.filter((item) => !dismissedScoutIds.includes(item.id)),
    [scoutItems, dismissedScoutIds],
  );

  const handleLoadScoutCandidate = (item: ScoutQueueCandidate) => {
    const isJob = item.category === 'jobs';
    setPublicationType(isJob ? 'community_notice' : 'channel_bulletin');
    setCategory(isJob ? 'jobs' : 'news');
    setIsPaid(false);
    setSource(`${item.sourceName} (${item.sourceUrl})`);
    setRawContent(item.whatsappDraft || item.rawSummary);
    setValidationError(null);
    setApiError(null);
    setPublishOutcome(null);
    showToast(`Loaded "${item.sourceName}" into Raw Content — run Screening to verify.`, 'info');
  };

  const handleDismissScoutCandidate = (id: string) => {
    setDismissedScoutIds((prev) => {
      const next = [...prev, id];
      try {
        window.localStorage.setItem('kuvheneka_dismissed_scout_ids', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const syncProfilesToServer = useCallback(async (profileList: ChannelProfile[]) => {
    try {
      await fetch('/api/channels/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          profiles: toAuthorizedProfiles(profileList),
        }),
      });
    } catch {
      // Ignore transient offline sync failures
    }
  }, []);

  useEffect(() => {
    syncProfilesToServer(profiles);
  }, [profiles, syncProfilesToServer]);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEYS.DRAFT_CACHE);
      if (saved) {
        const parsed = JSON.parse(saved) as { rawContent?: string; source?: string };
        if (typeof parsed.rawContent === 'string' && parsed.rawContent) {
          setRawContent(parsed.rawContent);
        }
        if (typeof parsed.source === 'string' && parsed.source) {
          setSource(parsed.source);
        }
      }
    } catch {
      // Ignore invalid cached draft
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.DRAFT_CACHE,
        JSON.stringify({ rawContent, source }),
      );
    } catch {
      // Ignore storage restrictions
    }
  }, [rawContent, source]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.EDITORIAL_QUEUE,
        JSON.stringify(editorialQueue),
      );
    } catch {
      // Ignore storage restrictions
    }
  }, [editorialQueue]);

  const handleSaveProfiles = (
    nextProfiles: ChannelProfile[],
    nextActiveProfileId: string,
    nextGeminiApiKey: string,
  ) => {
    const cleanGeminiKey = nextGeminiApiKey.trim();
    try {
      window.localStorage.setItem(STORAGE_KEYS.PROFILES, JSON.stringify(nextProfiles));
      window.localStorage.setItem(STORAGE_KEYS.ACTIVE_PROFILE_ID, nextActiveProfileId);
      if (cleanGeminiKey) {
        window.localStorage.setItem(STORAGE_KEYS.GEMINI_API_KEY, cleanGeminiKey);
      } else {
        window.localStorage.removeItem(STORAGE_KEYS.GEMINI_API_KEY);
      }
    } catch {
      // Keep in-memory state if storage is restricted
    }
    setProfiles(nextProfiles);
    setActiveProfileId(nextActiveProfileId);
    setGeminiApiKey(cleanGeminiKey);
    setDestinationConfirmed(false);
    setIsSettingsOpen(false);

    const nextActive =
      nextProfiles.find((p) => p.id === nextActiveProfileId) ?? nextProfiles[0];
    showToast(`Saved ${nextProfiles.length} channel profiles · Active: ${nextActive.name}.`);
  };

  const handleSelectActiveProfile = (nextId: string) => {
    const target = profiles.find((p) => p.id === nextId);
    if (!target || target.id === activeProfile.id) return;

    setActiveProfileId(target.id);
    setDestinationConfirmed(false);
    setPublishOutcome(null);
    try {
      window.localStorage.setItem(STORAGE_KEYS.ACTIVE_PROFILE_ID, target.id);
    } catch {
      // Ignore
    }

    const nextPick = selectNextHarareSlot(isPaid, target.slots);
    setSelectedSlotId(nextPick.slotId);
    const slot = getSlotById(nextPick.slotId, target.slots);
    setAutoSlotNote(
      `Switched to ${target.name} · Defaulted to ${slot.time} ${slot.shortLabel}.`,
    );
    showToast(`Active channel switched to ${target.name}.`, 'info');
  };

  const handlePublicationTypeChange = (nextType: PublicationTypeId) => {
    setPublicationType(nextType);
    setValidationError(null);
    const pubMeta = getPublicationTypeById(nextType);
    if (pubMeta.forcesAdvert) {
      setIsPaid(true);
    }
    if (nextType === 'news_article' && selectedSlotId === 'adverts' && !isPaid) {
      setSelectedSlotId('evening');
    }
  };

  const handleAutoSelectSlot = () => {
    const pick = selectNextHarareSlot(isPaid, activeProfile.slots);
    const slot = getSlotById(pick.slotId, activeProfile.slots);
    setSelectedSlotId(pick.slotId);
    setAutoSlotNote(
      `Selected ${slot.time} ${slot.shortLabel} (${pick.dayLabel}) for ${activeProfile.name} based on ${pick.harareTime} CAT.`,
    );
  };

  const handleLoadSample = (sample: SampleBrief) => {
    setPublicationType(sample.publicationType);
    setRawContent(sample.rawContent);
    setSource(sample.source);
    setCategory(sample.category);
    setIsPaid(sample.isPaid);
    setValidationError(null);
    setApiError(null);
    setPublishOutcome(null);
    if (sample.label === 'Promo Test' && selectedSlotId === 'adverts') {
      setSelectedSlotId('midday');
    }
  };

  const handleReset = () => {
    setRawContent('');
    setSource('');
    setIsPaid(getPublicationTypeById(publicationType).forcesAdvert);
    setValidationError(null);
    setApiError(null);
    setResult(null);
    setEditedPost('');
    setChecklistEntries([]);
    setEditorSignOff({ confirmed: false, note: '' });
    setDestinationConfirmed(false);
    setPublishOutcome(null);
    setAutoSlotNote(null);
    setWeatherNotice(null);
    setWeatherError(null);
  };

  const handleFetchWeather = async () => {
    setIsFetchingWeather(true);
    setWeatherError(null);
    setValidationError(null);

    try {
      let data: WeatherWatchPayload | null = null;
      let usedStaticFallback = false;

      try {
        const response = await fetch('/api/weather/zim', {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        const parsed = await parseJsonOrDetectStaticHost<
          WeatherWatchPayload & { error?: string }
        >(response);

        if (parsed.isStaticHost) {
          usedStaticFallback = true;
        } else if (!response.ok || !parsed.data) {
          setWeatherError(
            parsed.data?.error ||
              parsed.parseError ||
              `Failed to fetch forecast (HTTP ${response.status}).`,
          );
          return;
        } else {
          data = parsed.data;
        }
      } catch {
        usedStaticFallback = true;
      }

      if (usedStaticFallback || !data) {
        data = await fetchWeatherDirectFromOpenMeteo();
      }

      const { block, severeLocations, formattedDateLabel } =
        formatWeatherWatchBlock(data);

      setRawContent((prev) =>
        prev.trim().length > 0 ? `${prev.trimEnd()}\n\n${block}` : block,
      );

      const shouldFillSource = !source.trim();
      if (shouldFillSource) {
        setSource(WEATHER_DEFAULT_SOURCE);
      }

      setWeatherNotice({
        dateLabel: formattedDateLabel,
        severeNames: severeLocations.map((l) => l.name),
        sourceAutoFilled: shouldFillSource,
      });

      showToast(
        severeLocations.length > 0
          ? `Weather Watch added (${severeLocations.length} location${severeLocations.length === 1 ? '' : 's'} flagged for rain/storms).`
          : 'Weather Watch forecast appended to Raw Content.',
        severeLocations.length > 0 ? 'info' : 'success',
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Network error fetching Zimbabwe weather forecast.';
      setWeatherError(msg);
    } finally {
      setIsFetchingWeather(false);
    }
  };

  const initializeVerificationState = (data: VerificationResult) => {
    const exactDraft = rawContent.trim();
    const resolvedPost =
      preserveExactFormatting && exactDraft.length > 0 ? exactDraft : data.formattedPost;

    setResult({
      ...data,
      formattedPost: resolvedPost,
    });
    setEditedPost(resolvedPost);
    setChecklistEntries(
      data.factCheckChecklist.map((item) => ({
        claim: item.claim,
        category: item.category,
        checked: false,
        evidenceNote: '',
      })),
    );
    setEditorSignOff({ confirmed: false, note: '' });
    setDestinationConfirmed(false);
    setRefineError(null);
  };

  const handleGenerate = async () => {
    setValidationError(null);
    setApiError(null);
    setPublishOutcome(null);

    if (!rawContent.trim()) {
      setValidationError('Please paste raw content into the box before running screening.');
      return;
    }

    if (!isPaid && !source.trim()) {
      setValidationError(
        'Source / Reference is mandatory for non-advert publications. Add a source or select Sponsored Post.',
      );
      return;
    }

    setIsGenerating(true);

    if (window.innerWidth < 1024 && outputAnchorRef.current) {
      outputAnchorRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    const currentSlot = getSlotById(selectedSlotId, activeProfile.slots);

    const applyResultAndSlot = (resolved: VerificationResult) => {
      initializeVerificationState(resolved);
      if (!preserveExactFormatting && resolved.finalSlotId !== selectedSlotId) {
        const adSlot = getSlotById(resolved.finalSlotId, activeProfile.slots);
        setSelectedSlotId(resolved.finalSlotId);
        setAutoSlotNote(
          `Automatically routed to ${adSlot.time} ${adSlot.label} due to promotional/sponsored classification.`,
        );
      }
    };

    try {
      let needsStaticFallback = false;

      try {
        const response = await fetch('/api/screen', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            rawContent: rawContent.trim(),
            source: source.trim(),
            category,
            publicationType,
            isPaid,
            selectedSlotId,
            channelName: activeProfile.name,
            footerSignature: activeProfile.footerSignature,
            selectedSlotLabel: currentSlot.label,
          }),
        });

        const parsed = await parseJsonOrDetectStaticHost<
          VerificationResult & { error?: string }
        >(response);

        if (parsed.isStaticHost) {
          needsStaticFallback = true;
        } else if (!response.ok || !parsed.data) {
          setApiError(
            parsed.data?.error ||
              parsed.parseError ||
              `Server returned HTTP ${response.status}.`,
          );
          return;
        } else {
          applyResultAndSlot(parsed.data);
          return;
        }
      } catch {
        needsStaticFallback = true;
      }

      if (needsStaticFallback) {
        const localKey = geminiApiKey.trim();
        if (localKey && !isOffline) {
          const browserData = await runBrowserGeminiScreening({
            apiKey: localKey,
            profileName: activeProfile.name,
            publicationType,
            category,
            isPaid,
            selectedSlotId,
            customSlotLabel: currentSlot.label,
            footerSignature: activeProfile.footerSignature,
            source: source.trim(),
            rawContent: rawContent.trim(),
          });
          applyResultAndSlot(browserData);
          showToast(
            preserveExactFormatting
              ? 'Screened via Gemini — preserved your exact line breaks & layout.'
              : 'Screened via local Gemini API Key.',
            'info',
          );
          return;
        }

        const offlineResult = runOfflineGatekeeper({
          rawContent,
          source,
          category,
          publicationType,
          isPaid,
          selectedSlotId,
          profile: activeProfile,
        });
        applyResultAndSlot(offlineResult);
        showToast(
          preserveExactFormatting
            ? 'Verification checklist ready — your exact formatting was preserved untouched!'
            : 'Offline Zimbabwe screening complete.',
          'info',
        );
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error while screening submission. Please retry.';
      setApiError(msg);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRunOfflineCheck = () => {
    setValidationError(null);
    setApiError(null);
    setRefineError(null);
    setPublishOutcome(null);

    if (!rawContent.trim()) {
      setValidationError('Please paste raw content into the box before running the offline check.');
      return;
    }

    if (!isPaid && !source.trim()) {
      setValidationError(
        'Source / Reference is mandatory for non-advert posts. Add a source or select Sponsored Post.',
      );
      return;
    }

    const offlineResult = runOfflineGatekeeper({
      rawContent,
      source,
      category,
      publicationType,
      isPaid,
      selectedSlotId,
      profile: activeProfile,
    });

    initializeVerificationState(offlineResult);
    if (!preserveExactFormatting && offlineResult.finalSlotId !== selectedSlotId) {
      setSelectedSlotId(offlineResult.finalSlotId);
    }
    showToast(
      preserveExactFormatting
        ? 'Checklist ready — exact formatting preserved!'
        : 'Offline automated screening complete.',
      'info',
    );
  };

  const handleApplyRecommendedSlot = (slotId: SlotId) => {
    const slot = getSlotById(slotId, activeProfile.slots);
    setSelectedSlotId(slotId);
    setAutoSlotNote(`Applied slot recommendation: ${slot.time} ${slot.label}.`);
    if (result) {
      setResult({ ...result, finalSlotId: slotId });
    }
    showToast(`Slot updated to ${slot.time} ${slot.shortLabel}.`);
  };

  const handleRefineDraft = async (action: RefineAction) => {
    if (!editedPost.trim() || refiningAction) return;
    setRefineError(null);

    if (isOffline) {
      const refinedOffline = applyOfflineRefinement(
        editedPost,
        action,
        activeProfile.footerSignature,
      );
      setEditedPost(refinedOffline);
      showToast('Refined offline.', 'info');
      return;
    }

    setRefiningAction(action);
    try {
      let needsStaticFallback = false;

      try {
        const response = await fetch('/api/editorial/refine', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            draftText: editedPost,
            action,
            isAdvert: result?.isAdvert ?? isPaid,
            source: source.trim(),
            category,
            finalSlotId: result?.finalSlotId ?? selectedSlotId,
            footerSignature: activeProfile.footerSignature,
          }),
        });

        const parsed = await parseJsonOrDetectStaticHost<{
          refinedPost?: string;
          error?: string;
        }>(response);

        if (parsed.isStaticHost) {
          needsStaticFallback = true;
        } else if (!response.ok || !parsed.data?.refinedPost) {
          setRefineError(
            parsed.data?.error ||
              parsed.parseError ||
              `Refinement failed (HTTP ${response.status}).`,
          );
          return;
        } else {
          setEditedPost(parsed.data.refinedPost);
          showToast('Draft refined by Editorial Co-Pilot.');
          return;
        }
      } catch {
        needsStaticFallback = true;
      }

      if (needsStaticFallback) {
        const localKey = geminiApiKey.trim();
        if (localKey) {
          const browserRefined = await runBrowserGeminiRefinement({
            apiKey: localKey,
            draftText: editedPost,
            action,
            isAdvert: result?.isAdvert ?? isPaid,
            source: source.trim(),
            category,
            finalSlotId: result?.finalSlotId ?? selectedSlotId,
            footerSignature: activeProfile.footerSignature,
          });
          setEditedPost(browserRefined);
          showToast('Refined via local Gemini API Key.', 'info');
        } else {
          const offlineRefined = applyOfflineRefinement(
            editedPost,
            action,
            activeProfile.footerSignature,
          );
          setEditedPost(offlineRefined);
          showToast('Refined with built-in offline Co-Pilot.', 'info');
        }
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Error refining draft.';
      setRefineError(msg);
    } finally {
      setRefiningAction(null);
    }
  };

  // Any change to the text (typing, AI refine, revert) cancels earlier approvals.
  useEffect(() => {
    setChecklistEntries((prev) =>
      prev.some((e) => e.checked) ? prev.map((e) => ({ ...e, checked: false })) : prev,
    );
    setEditorSignOff((prev) => (prev.confirmed ? { ...prev, confirmed: false } : prev));
    setDestinationConfirmed(false);
  }, [editedPost]);

  const handleUpdateChecklistEntry = (
    index: number,
    patch: Partial<Pick<HumanChecklistEntry, 'checked' | 'evidenceNote'>>,
  ) => {
    setChecklistEntries((prev) =>
      prev.map((entry, idx) => (idx === index ? { ...entry, ...patch } : entry)),
    );
  };

  const handleUpdateEditorSignOff = (patch: Partial<EditorSignOff>) => {
    setEditorSignOff((prev) => ({ ...prev, ...patch }));
  };

  const copyTextToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
  };

  const handleCopy = async () => {
    if (!editedPost.trim()) return;
    await copyTextToClipboard(editedPost);

    setCopiedRecently(true);
    showToast('Copied!');
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedRecently(false);
      copyTimerRef.current = null;
    }, 2200);
  };

  const deskSlot = getSlotById(result?.finalSlotId ?? selectedSlotId, activeProfile.slots);
  const deskBlockedReason = (() => {
    if (activeProfile.destinationType !== 'whatsapp_channel') return 'Kuvheneka channel only.';
    if (!result) return 'Run screening first.';
    if (result.isAdvert && !(deskSlot.isAdvertSlot && /ADVERT/.test(editedPost))) {
      return 'Adverts need the 19:30 slot and the ADVERT label.';
    }
    const gate = validateBeforePublish({
      draftText: editedPost,
      publicationType,
      checklist: checklistEntries,
      editorSignOff,
      destinationConfirmed,
      targetProfileId: activeProfile.id,
      targetDestination: activeProfile.destination,
      authorizedProfiles,
    });
    return gate.errors[0] ?? null;
  })();

  const handleConfirmPublish = async () => {
    if (!editedPost.trim() || !result) return;

    const gate = validateBeforePublish({
      draftText: editedPost,
      publicationType,
      checklist: checklistEntries,
      editorSignOff,
      destinationConfirmed,
      targetProfileId: activeProfile.id,
      targetDestination: activeProfile.destination,
      authorizedProfiles,
    });

    if (!gate.valid) {
      setPublishOutcome({
        type: 'error',
        message: gate.errors[0] || 'Editorial verification gate blocked release.',
      });
      setIsPublishModalOpen(false);
      return;
    }

    const slotId = result.finalSlotId ?? selectedSlotId;
    const targetSlot = getSlotById(slotId, activeProfile.slots);

    setIsPublishing(true);
    setPublishOutcome(null);

    try {
      if (activeProfile.destinationType === 'whatsapp_channel') {
        if (!isConnected) {
          setIsPublishModalOpen(false);
          setPublishOutcome({
            type: 'error',
            message: `Whapi.Cloud API token missing for ${activeProfile.name}.`,
          });
          return;
        }

        let usedStaticWhapiFallback = false;
        let publishOk = false;
        let publishStatus = 200;
        let messageId: string | undefined;
        let publishedAt: string | undefined;
        let publishError: string | undefined;

        // Remember what was attempted, so a repeat needs a deliberate yes.
        const sentKey = 'kuvheneka_recent_sends';
        const text = editedPost.trim();
        let recent: { text: string; at: number }[] = [];
        try {
          recent = (JSON.parse(window.localStorage.getItem(sentKey) ?? '[]') as typeof recent)
            .filter((r) => Date.now() - r.at < 24 * 3600_000);
        } catch {
          // Storage blocked: no duplicate warning
        }
        if (
          recent.some((r) => r.text === text) &&
          !window.confirm(
            'This exact post was already sent or attempted today. Check the channel first. Send it again?',
          )
        ) {
          setIsPublishModalOpen(false);
          return;
        }
        const remember = (keep: boolean) => {
          try {
            const rest = recent.filter((r) => r.text !== text);
            window.localStorage.setItem(
              sentKey,
              JSON.stringify(keep ? [{ text, at: Date.now() }, ...rest].slice(0, 30) : rest),
            );
          } catch {
            // Storage blocked
          }
        };
        remember(true);

        try {
          const response = await fetch('/api/whapi/publish', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${activeProfile.whapiToken.trim()}`,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              to: activeProfile.destination.trim(),
              body: editedPost.trim(),
              profileId: activeProfile.id,
              publicationType,
              checklist: checklistEntries,
              editorSignOff,
              destinationConfirmed,
              authorizedProfiles,
            }),
          });

          const parsed = await parseJsonOrDetectStaticHost<{
            sent?: boolean;
            messageId?: string;
            publishedAt?: string;
            error?: string;
          }>(response);

          // Send from the browser only when there is clearly no server route.
          if (parsed.isStaticHost && (response.status === 404 || response.status === 405)) {
            usedStaticWhapiFallback = true;
          } else {
            publishOk = response.ok && !parsed.isStaticHost;
            publishStatus = response.status;
            messageId = parsed.data?.messageId;
            publishedAt = parsed.data?.publishedAt;
            publishError = parsed.data?.error || (parsed.isStaticHost === false ? parsed.parseError : `HTTP ${response.status}`);
          }
        } catch {
          publishStatus = 503;
          publishError = 'The connection dropped.';
        }

        if (usedStaticWhapiFallback) {
          const direct = await publishWhapiDirectFromBrowser({
            token: activeProfile.whapiToken,
            to: activeProfile.destination,
            body: editedPost,
            profileId: activeProfile.id,
            publicationType,
            checklist: checklistEntries,
            editorSignOff,
            destinationConfirmed,
            authorizedProfiles,
          });
          publishOk = direct.ok;
          publishStatus = direct.status;
          messageId = direct.messageId;
          publishedAt = direct.publishedAt;
          publishError = direct.error;
        }

        setIsPublishModalOpen(false);

        if (!publishOk) {
          const detail = publishError || `HTTP ${publishStatus} error.`;
          const unclear = publishStatus >= 500 || publishStatus === 408 || publishStatus < 400;
          if (!unclear) remember(false);
          setPublishOutcome({
            type: 'error',
            message: unclear
              ? `It may or may not have been sent. Check the channel before trying again. (${detail})`
              : `Publishing rejected (${publishStatus}): ${detail}`,
          });
          return;
        }

        // Simultaneous Facebook Page Cross-Post if enabled and configured
        let fbNote = '';
        if (fbCrossPostEnabled && fbPageToken.trim()) {
          const fbRes = await publishToFacebookFromBrowser(
            fbPageId,
            fbPageToken,
            editedPost,
          );
          fbNote = fbRes.ok
            ? ` + Cross-posted live to Kuvheneka Facebook Page!`
            : ` (Facebook cross-post warning: ${fbRes.error})`;
        }

        setPublishOutcome({
          type: 'success',
          channelName: activeProfile.name,
          destinationType: activeProfile.destinationType,
          message: `Delivered to ${activeProfile.name} (${activeProfile.destination}) for ${targetSlot.time} ${targetSlot.label}.${fbNote}`,
          messageId,
          publishedAt,
          slotId,
        });
        showToast(
          fbCrossPostEnabled && fbPageToken.trim()
            ? `Published live to WhatsApp Channel & Facebook Page!`
            : `Published live to ${activeProfile.name}!`,
        );
        return;
      }

      let releaseApproved = false;
      let releaseTimestamp = new Date().toISOString();
      let releaseError: string | undefined;
      let releaseStatus = 200;
      let usedStaticValidateFallback = false;

      try {
        const validateRes = await fetch('/api/editorial/validate-release', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            body: editedPost.trim(),
            profileId: activeProfile.id,
            destination: activeProfile.destination,
            publicationType,
            checklist: checklistEntries,
            editorSignOff,
            destinationConfirmed,
            authorizedProfiles,
          }),
        });

        const parsed = await parseJsonOrDetectStaticHost<{
          approved?: boolean;
          releasedAt?: string;
          error?: string;
        }>(validateRes);

        if (parsed.isStaticHost) {
          usedStaticValidateFallback = true;
        } else {
          releaseApproved = Boolean(validateRes.ok && parsed.data?.approved);
          releaseStatus = validateRes.status;
          releaseTimestamp = parsed.data?.releasedAt ?? releaseTimestamp;
          releaseError = parsed.data?.error || parsed.parseError;
        }
      } catch {
        usedStaticValidateFallback = true;
      }

      if (usedStaticValidateFallback) {
        const localGate = validateBeforePublish({
          draftText: editedPost.trim(),
          publicationType,
          checklist: checklistEntries,
          editorSignOff,
          destinationConfirmed,
          targetProfileId: activeProfile.id,
          targetDestination: activeProfile.destination,
          authorizedProfiles,
        });
        releaseApproved = localGate.valid;
        releaseStatus = localGate.valid ? 200 : 400;
        releaseError = localGate.errors[0];
      }

      setIsPublishModalOpen(false);

      if (!releaseApproved) {
        setPublishOutcome({
          type: 'error',
          message:
            releaseError ||
            `Release gate rejected dispatch (HTTP ${releaseStatus}).`,
        });
        return;
      }

      const verifiedCount = checklistEntries.filter(isChecklistEntryVerified).length;
      const releasedAt = releaseTimestamp;

      if (activeProfile.destinationType === 'web_github_export') {
        const frontmatter = [
          '---',
          `channel: "${activeProfile.name}"`,
          `destination: "${activeProfile.destination}"`,
          `publicationType: "${publicationType}"`,
          `slot: "${targetSlot.time} ${targetSlot.label}"`,
          `editorialVerification: "${verifiedCount}/${checklistEntries.length} Verified"`,
          `releasedAt: "${releasedAt}"`,
          '---',
          '',
          editedPost.trim(),
          '',
          '## Human Verification Evidence Log',
          ...checklistEntries.map(
            (entry, i) =>
              `${i + 1}. [x] ${entry.claim} — Evidence: ${entry.evidenceNote.trim()}`,
          ),
          ...(publicationType === 'news_article'
            ? ['', `## Editor Sign-Off`, `- Confirmed: ${editorSignOff.note.trim()}`]
            : []),
        ].join('\n');

        const blob = new Blob([frontmatter], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `${activeProfile.id}-${releasedAt.slice(0, 10)}.md`;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        URL.revokeObjectURL(url);
        await copyTextToClipboard(frontmatter);

        setPublishOutcome({
          type: 'success',
          channelName: activeProfile.name,
          destinationType: activeProfile.destinationType,
          message: `Validated and exported Markdown bundle for ${activeProfile.name} (${activeProfile.destination}) and copied to clipboard.`,
          publishedAt: releasedAt,
          slotId,
        });
        showToast(`Exported verified bundle for ${activeProfile.name}!`);
        return;
      }

      const queueItem: QueuedEditorialItem = {
        id: `${activeProfile.id}-${Date.now().toString(36)}`,
        channelId: activeProfile.id,
        channelName: activeProfile.name,
        publicationType,
        slotId,
        slotLabel: `${targetSlot.time} ${targetSlot.shortLabel}`,
        body: editedPost.trim(),
        verifiedCount,
        totalChecklistCount: checklistEntries.length,
        queuedAt: releasedAt,
      };
      setEditorialQueue((prev) => [queueItem, ...prev]);

      setPublishOutcome({
        type: 'success',
        channelName: activeProfile.name,
        destinationType: activeProfile.destinationType,
        message: `Validated and added to ${activeProfile.name} release queue (${activeProfile.destination}) for ${targetSlot.time} ${targetSlot.label}.`,
        publishedAt: releasedAt,
        slotId,
      });
      showToast(`Released to ${activeProfile.name} queue!`);
    } catch (err: unknown) {
      setIsPublishModalOpen(false);
      const msg =
        err instanceof Error
          ? err.message
          : 'Network error during publication release.';
      setPublishOutcome({
        type: 'error',
        message: msg,
      });
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#0B1220] text-[#F4F1EA]">
      <Header
        activeChannelName={activeProfile.name}
        destinationType={activeProfile.destinationType}
        isConnected={isConnected}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />

      <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {/* Editorial Positioning, Principle Banner & Active Channel Switcher */}
        <div className="mb-6 space-y-3 border-b border-[#1A273D] pb-4">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <div>
              <p className="font-serif text-[15px] font-medium text-amber-200/95">
                The digital newsroom powering Kuvheneka · From raw information to responsible publication
              </p>
              <p className="mt-1 text-xs text-[#8E9EB5]">
                {activeProfile.tagline}
              </p>
            </div>

            {/* Active Channel Profile Switcher */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#8B9BB2]">Active Channel:</span>
              <div
                role="tablist"
                aria-label="Active publication channel profile"
                className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#24354F] bg-[#0D1626] p-1"
              >
                {profiles.map((profile) => {
                  const isCurrent = profile.id === activeProfile.id;
                  return (
                    <button
                      key={profile.id}
                      type="button"
                      role="tab"
                      aria-selected={isCurrent}
                      onClick={() => handleSelectActiveProfile(profile.id)}
                      className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                        isCurrent
                          ? 'bg-amber-500 text-[#0B1220]'
                          : 'text-[#B5C2D6] hover:bg-[#18263E] hover:text-[#F4F1EA]'
                      }`}
                    >
                      {profile.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Visible Editorial Principle Banner */}
          <div
            role="note"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400/25 bg-[#101A2C] px-4 py-2.5 text-xs"
          >
            <div className="flex items-center gap-2.5 text-[#E2E8F0]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
              <span>
                <em className="not-italic font-medium text-amber-100">
                  AI screening flags red flags and missing details. Human source verification is required before publication.
                </em>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const next = !preserveExactFormatting;
                  setPreserveExactFormatting(next);
                  showToast(
                    next
                      ? 'Preserve Exact Formatting ON — line breaks & layout stay untouched.'
                      : 'Preserve Exact Formatting OFF — auto-formatter enabled.',
                    'info',
                  );
                }}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  preserveExactFormatting
                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                    : 'border-[#24354F] bg-[#0D1626] text-[#B5C2D6] hover:text-white'
                }`}
                title="Keep your exact line breaks, bullets, and layout untouched while publishing to WhatsApp & Facebook"
              >
                <FileCheck2 className="h-3.5 w-3.5" />
                {preserveExactFormatting ? 'Exact Layout: ON' : 'Exact Layout: OFF'}
              </button>
              <button
                type="button"
                onClick={() => setIsFbSetupOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  fbCrossPostEnabled && fbPageToken.trim()
                    ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                    : 'border-[#24354F] bg-[#0D1626] text-[#B5C2D6] hover:text-white'
                }`}
              >
                <Share2 className="h-3.5 w-3.5" />
                {fbCrossPostEnabled && fbPageToken.trim()
                  ? 'FB Cross-Post: ON'
                  : 'Connect Facebook Page'}
              </button>
              <button
                type="button"
                onClick={() => setIsScoutExpanded((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20"
              >
                <Inbox className="h-3.5 w-3.5" />
                Scout Inbox ({visibleScoutItems.length})
              </button>
              <button
                type="button"
                onClick={() => fetchScoutQueue(true)}
                disabled={isScoutLoading}
                className="inline-flex items-center gap-1 rounded-md border border-[#24354F] bg-[#0D1626] px-2 py-1 text-[11px] text-[#B5C2D6] hover:text-white disabled:opacity-50"
                title="Sync latest items from Hybrid Scout Worker"
              >
                <RefreshCw className={`h-3 w-3 ${isScoutLoading ? 'animate-spin' : ''}`} />
                Sync
              </button>
              <span className="font-mono text-[11px] text-[#8E9EB5] tabular-nums">
                {activeProfile.slots.map((s) => s.time).join(' · ')} (CAT)
              </span>
            </div>
          </div>

          {/* Facebook Page Simultaneous Cross-Post Setup Drawer */}
          {isFbSetupOpen && (
            <div className="rounded-lg border border-sky-400/35 bg-[#0E1728] p-4 text-xs">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-sky-200">
                    Simultaneous Facebook Page Cross-Posting (Kuvheneka)
                  </h2>
                  <p className="text-[11px] text-[#8E9EB5]">
                    When enabled, clicking Publish sends your formatted bulletin to WhatsApp Channel and automatically strips asterisks to post simultaneously on your Kuvheneka Facebook Page.
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-[#F4F1EA]">
                  <input
                    type="checkbox"
                    checked={fbCrossPostEnabled}
                    onChange={(e) => setFbCrossPostEnabled(e.target.checked)}
                    className="h-4 w-4 accent-sky-400"
                  />
                  Auto-post to Facebook on Publish
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-[11px] text-[#8E9EB5]">
                    Facebook Page ID
                  </label>
                  <input
                    type="text"
                    value={fbPageId}
                    onChange={(e) => setFbPageId(e.target.value)}
                    className="w-full rounded-md border border-[#24354F] bg-[#0B1220] px-2.5 py-1.5 font-mono text-xs text-[#F4F1EA]"
                  />
                </div>
                <div className="sm:col-span-7">
                  <label className="mb-1 flex items-center gap-1 text-[11px] text-[#8E9EB5]">
                    <KeyRound className="h-3 w-3 text-sky-300" />
                    Long-Lived Page Access Token (stored locally in browser)
                  </label>
                  <input
                    type="password"
                    placeholder="Paste EAAYpkw... Page Access Token"
                    value={fbPageToken}
                    onChange={(e) => setFbPageToken(e.target.value)}
                    className="w-full rounded-md border border-[#24354F] bg-[#0B1220] px-2.5 py-1.5 font-mono text-xs text-[#F4F1EA]"
                  />
                </div>
                <div className="flex items-end sm:col-span-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveFbSettings(fbPageId, fbPageToken, fbCrossPostEnabled)
                    }
                    className="w-full rounded-md bg-sky-500 px-3 py-1.5 font-semibold text-[#0B1220] hover:bg-sky-400"
                  >
                    Save FB
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Hybrid Background Scout Inbox Drawer */}
          {isScoutExpanded && (
            <div className="rounded-lg border border-[#24354F] bg-[#0E1728] p-4 text-xs">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-amber-200">
                    Hybrid Scout Worker Queue (06:45 · 11:45 · 17:45 CAT)
                  </h2>
                  <p className="text-[11px] text-[#8E9EB5]">
                    Unpublished candidates discovered automatically. Load any item into Raw Content to verify and publish to WhatsApp & Facebook.
                  </p>
                </div>
                <a
                  href="https://facebook.com"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/20"
                >
                  Open Kuvheneka Facebook Page
                  <ArrowUpRight className="h-3 w-3" />
                </a>
              </div>

              {visibleScoutItems.length === 0 ? (
                <p className="rounded-md border border-[#1E2D45] bg-[#0B1220] px-3 py-2.5 text-[#8E9EB5]">
                  No unreviewed scout candidates in the queue right now. Click Sync or run the GitHub Scout workflow to fetch fresh weather & Zimbabwe opportunities.
                </p>
              ) : (
                <div className="space-y-2">
                  {visibleScoutItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#1E2D45] bg-[#0B1220] p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] uppercase text-amber-300">
                            {item.category}
                          </span>
                          <span className="font-semibold text-[#F4F1EA]">
                            {item.sourceName}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] text-[#B5C2D6]">
                          {item.rawSummary}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleLoadScoutCandidate(item)}
                          className="rounded-md bg-amber-500 px-3 py-1.5 text-[11px] font-semibold text-[#0B1220] hover:bg-amber-400"
                        >
                          Load into Editor
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDismissScoutCandidate(item.id)}
                          className="rounded-md border border-[#24354F] px-2.5 py-1.5 text-[11px] text-[#8E9EB5] hover:text-white"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Two-Column Editorial Workspace */}
        <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12 lg:gap-7">
          <div className="flex flex-col lg:col-span-6 [&>section]:flex-1">
            <InputPanel
              activeChannelName={activeProfile.name}
              slots={activeProfile.slots}
              publicationType={publicationType}
              onPublicationTypeChange={handlePublicationTypeChange}
              rawContent={rawContent}
              onRawContentChange={(val) => {
                setRawContent(val);
                if (validationError) setValidationError(null);
              }}
              source={source}
              onSourceChange={(val) => {
                setSource(val);
                if (validationError) setValidationError(null);
              }}
              category={category}
              onCategoryChange={setCategory}
              isPaid={isPaid}
              onIsPaidChange={(val) => {
                if (!getPublicationTypeById(publicationType).forcesAdvert) {
                  setIsPaid(val);
                }
                if (validationError) setValidationError(null);
              }}
              selectedSlotId={selectedSlotId}
              onSlotChange={(slotId) => {
                setSelectedSlotId(slotId);
                setAutoSlotNote(null);
              }}
              onAutoSelectSlot={handleAutoSelectSlot}
              autoSlotNote={autoSlotNote}
              onFetchWeather={handleFetchWeather}
              isFetchingWeather={isFetchingWeather}
              weatherNotice={weatherNotice}
              weatherError={weatherError}
              onGenerate={handleGenerate}
              onRunOfflineCheck={handleRunOfflineCheck}
              isOffline={isOffline}
              onReset={handleReset}
              onLoadSample={handleLoadSample}
              isLoading={isGenerating}
              validationError={validationError}
            />
          </div>

          <div
            ref={outputAnchorRef}
            className="flex flex-col lg:col-span-6 [&>section]:flex-1"
          >
            <OutputPanel
              activeProfile={activeProfile}
              authorizedProfiles={authorizedProfiles}
              publicationType={publicationType}
              result={result}
              editedPost={editedPost}
              onEditedPostChange={setEditedPost}
              onRevertEdits={() => {
                if (result) setEditedPost(result.formattedPost);
              }}
              currentSlotId={selectedSlotId}
              onApplyRecommendedSlot={handleApplyRecommendedSlot}
              onRefineDraft={handleRefineDraft}
              refiningAction={refiningAction}
              refineError={refineError}
              checklistEntries={checklistEntries}
              onUpdateChecklistEntry={handleUpdateChecklistEntry}
              editorSignOff={editorSignOff}
              onUpdateEditorSignOff={handleUpdateEditorSignOff}
              destinationConfirmed={destinationConfirmed}
              onDestinationConfirmedChange={setDestinationConfirmed}
              isLoading={isGenerating}
              apiError={apiError}
              onCopy={handleCopy}
              copiedRecently={copiedRecently}
              onRequestPublish={() => setIsPublishModalOpen(true)}
              publishOutcome={publishOutcome}
              onDismissPublishOutcome={() => setPublishOutcome(null)}
              isConnected={isConnected}
              onOpenSettings={() => setIsSettingsOpen(true)}
              editorialQueue={editorialQueue}
              onCopyQueueItem={async (item) => {
                await copyTextToClipboard(item.body);
                showToast(`Copied queued post for ${item.channelName}.`);
              }}
              onRemoveQueueItem={(id) => {
                setEditorialQueue((prev) => prev.filter((q) => q.id !== id));
              }}
            />
          </div>
        </div>

        <DeskPanel
          body={editedPost}
          slotTime={deskSlot.time}
          slotLabel={deskSlot.shortLabel}
          blockedReason={deskBlockedReason}
        />
      </main>

      <footer className="mx-auto w-full max-w-[1380px] border-t border-[#162236] px-4 py-4 text-xs text-[#8898B0] sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span>Kuvheneka Editorial Studio · {activeProfile.name}</span>
            <span aria-hidden="true" className="text-[#3C4F6B]">
              ·
            </span>
            <span className="font-semibold text-[#CBD5E1]">{DEVELOPER_CREDIT}</span>
          </div>
          <span className="font-mono text-[11px] text-[#64758F]">
            {activeProfile.destination}
          </span>
        </div>
      </footer>

      <SettingsModal
        isOpen={isSettingsOpen}
        profiles={profiles}
        activeProfileId={activeProfile.id}
        geminiApiKey={geminiApiKey}
        onSaveProfiles={handleSaveProfiles}
        onClose={() => setIsSettingsOpen(false)}
      />

      <PublishModal
        isOpen={isPublishModalOpen}
        activeProfile={activeProfile}
        authorizedProfiles={authorizedProfiles}
        publicationType={publicationType}
        postText={editedPost}
        slotId={result?.finalSlotId ?? selectedSlotId}
        isConnected={isConnected}
        checklistEntries={checklistEntries}
        editorSignOff={editorSignOff}
        destinationConfirmed={destinationConfirmed}
        onDestinationConfirmedChange={setDestinationConfirmed}
        isPublishing={isPublishing}
        onConfirm={handleConfirmPublish}
        onOpenSettings={() => {
          setIsPublishModalOpen(false);
          setIsSettingsOpen(true);
        }}
        onClose={() => setIsPublishModalOpen(false)}
      />

      <Toast message={toast?.message ?? null} variant={toast?.variant ?? 'success'} />
    </div>
  );
}
