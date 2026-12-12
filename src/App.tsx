import { useCallback, useEffect, useRef, useState } from 'react';
import { Header } from './components/Header';
import { InputPanel, type WeatherFetchNotice } from './components/InputPanel';
import { OutputPanel } from './components/OutputPanel';
import { PublishModal } from './components/PublishModal';
import { SettingsModal } from './components/SettingsModal';
import { Toast } from './components/Toast';
import {
  AGENT_SLOT_LABELS,
  DEFAULT_CHANNEL_ID,
  DEVELOPER_CREDIT,
  STORAGE_KEYS,
  getSlotById,
  selectNextHarareSlot,
  type CategoryId,
  type PublishOutcome,
  type RefineAction,
  type SampleBrief,
  type SlotId,
  type VerificationResult,
  type WhapiSettings,
} from './types/editorial';
import {
  applyOfflineRefinement,
  runOfflineGatekeeper,
} from './utils/offlineGatekeeper';
import {
  MSD_DEFAULT_SOURCE,
  formatWeatherWatchBlock,
  type WeatherWatchPayload,
} from './utils/weatherWatch';

function loadStoredSettings(): WhapiSettings {
  try {
    const apiToken = window.localStorage.getItem(STORAGE_KEYS.API_TOKEN) ?? '';
    const storedChannel = window.localStorage.getItem(STORAGE_KEYS.CHANNEL_ID);
    const channelId = storedChannel && storedChannel.trim() ? storedChannel.trim() : DEFAULT_CHANNEL_ID;
    return { apiToken, channelId };
  } catch {
    return { apiToken: '', channelId: DEFAULT_CHANNEL_ID };
  }
}

export default function App() {
  // Channel settings persisted to localStorage
  const [settings, setSettings] = useState<WhapiSettings>(() => loadStoredSettings());
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Input & Gatekeeper state
  const [rawContent, setRawContent] = useState('');
  const [source, setSource] = useState('');
  const [category, setCategory] = useState<CategoryId>('news');
  const [isPaid, setIsPaid] = useState(false);
  const [selectedSlotId, setSelectedSlotId] = useState<SlotId>(
    () => selectNextHarareSlot(false).slotId,
  );
  const [autoSlotNote, setAutoSlotNote] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  // 07:30 Weather Watch fetcher state
  const [isFetchingWeather, setIsFetchingWeather] = useState(false);
  const [weatherNotice, setWeatherNotice] = useState<WeatherFetchNotice | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  // Verification & Output state
  const [isGenerating, setIsGenerating] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [editedPost, setEditedPost] = useState('');
  const [checkedFacts, setCheckedFacts] = useState<Record<number, boolean>>({});
  const [refiningAction, setRefiningAction] = useState<RefineAction | null>(null);
  const [refineError, setRefineError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    () => typeof navigator !== 'undefined' && navigator.onLine === false,
  );

  // Publishing & UI feedback state
  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishOutcome, setPublishOutcome] = useState<PublishOutcome | null>(null);
  const [copiedRecently, setCopiedRecently] = useState(false);
  const [toast, setToast] = useState<{ message: string; variant: 'success' | 'info' } | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const outputAnchorRef = useRef<HTMLDivElement | null>(null);

  const isConnected = Boolean(settings.apiToken.trim() && settings.channelId.trim());

  const showToast = useCallback((message: string, variant: 'success' | 'info' = 'success') => {
    setToast({ message, variant });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2800);
  }, []);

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

  const handleSaveSettings = (next: WhapiSettings) => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.API_TOKEN, next.apiToken);
      window.localStorage.setItem(STORAGE_KEYS.CHANNEL_ID, next.channelId);
    } catch {
      // Ignore storage quota / sandbox write restrictions and keep in-memory state
    }
    setSettings(next);
    setIsSettingsOpen(false);
    showToast('Channel settings saved — Connected to Whapi.Cloud.');
  };

  const handleClearSettings = () => {
    try {
      window.localStorage.removeItem(STORAGE_KEYS.API_TOKEN);
      window.localStorage.setItem(STORAGE_KEYS.CHANNEL_ID, DEFAULT_CHANNEL_ID);
    } catch {
      // Ignore
    }
    setSettings({ apiToken: '', channelId: DEFAULT_CHANNEL_ID });
    setIsSettingsOpen(false);
    showToast('Whapi API token removed.', 'info');
  };

  const handleAutoSelectSlot = () => {
    const pick = selectNextHarareSlot(isPaid);
    const slot = getSlotById(pick.slotId);
    setSelectedSlotId(pick.slotId);
    setAutoSlotNote(
      `Selected ${slot.time} ${slot.shortLabel} (${pick.dayLabel}) based on ${pick.harareTime} CAT.`,
    );
  };

  const handleLoadSample = (sample: SampleBrief) => {
    setRawContent(sample.rawContent);
    setSource(sample.source);
    setCategory(sample.category);
    setIsPaid(sample.isPaid);
    setValidationError(null);
    setApiError(null);
    setPublishOutcome(null);
    // Keep promo test on a news slot so the user can experience automatic 19:30 routing
    if (sample.label === 'Promo Test' && selectedSlotId === 'adverts') {
      setSelectedSlotId('midday');
    }
  };

  const handleReset = () => {
    setRawContent('');
    setSource('');
    setIsPaid(false);
    setValidationError(null);
    setApiError(null);
    setResult(null);
    setEditedPost('');
    setCheckedFacts({});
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
      const response = await fetch('/api/weather/zim', {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });

      const data = (await response.json()) as WeatherWatchPayload & { error?: string };
      if (!response.ok) {
        setWeatherError(
          data.error || `Failed to fetch forecast (HTTP ${response.status}).`,
        );
        return;
      }

      const { block, severeLocations, formattedDateLabel } =
        formatWeatherWatchBlock(data);

      // Append cleanly so it merges with any pasted morning news headlines
      setRawContent((prev) =>
        prev.trim().length > 0 ? `${prev.trimEnd()}\n\n${block}` : block,
      );

      const shouldFillSource = !source.trim();
      if (shouldFillSource) {
        setSource(MSD_DEFAULT_SOURCE);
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

  const handleGenerate = async () => {
    setValidationError(null);
    setApiError(null);
    setPublishOutcome(null);

    if (!rawContent.trim()) {
      setValidationError('Please paste raw content into the box before running the audit.');
      return;
    }

    if (!isPaid && !source.trim()) {
      setValidationError(
        'Source / Reference is mandatory for non-advert posts. Add a source or toggle "Paid promotional post" on.',
      );
      return;
    }

    setIsGenerating(true);

    // On mobile stacked layout, smoothly scroll to the output panel when generation starts
    if (window.innerWidth < 1024 && outputAnchorRef.current) {
      outputAnchorRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    try {
      const response = await fetch('/api/editorial/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          rawContent: rawContent.trim(),
          source: source.trim(),
          category,
          isPaid,
          selectedSlotId,
        }),
      });

      const data = (await response.json()) as VerificationResult & { error?: string };

      if (!response.ok) {
        setApiError(data.error || `Server returned HTTP ${response.status}.`);
        return;
      }

      setResult(data);
      setEditedPost(data.formattedPost);
      setCheckedFacts({});
      setRefineError(null);

      // Enforce automatic Advert Routing in the slot selector when paid or promo detected
      if (data.finalSlotId !== selectedSlotId) {
        setSelectedSlotId(data.finalSlotId);
        setAutoSlotNote(
          'Automatically routed to 19:30 Scheduled advertisements due to promotional content.',
        );
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Network error while verifying submission. Please retry.';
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
        'Source / Reference is mandatory for non-advert posts. Add a source or toggle "Paid promotional post" on.',
      );
      return;
    }

    const offlineResult = runOfflineGatekeeper({
      rawContent,
      source,
      category,
      isPaid,
      selectedSlotId,
    });

    setResult(offlineResult);
    setEditedPost(offlineResult.formattedPost);
    setCheckedFacts({});
    if (offlineResult.finalSlotId !== selectedSlotId) {
      setSelectedSlotId(offlineResult.finalSlotId);
    }
    showToast('Offline rule-based check complete.', 'info');
  };

  const handleApplyRecommendedSlot = (slotId: SlotId) => {
    setSelectedSlotId(slotId);
    setAutoSlotNote(`Applied agent recommendation: ${AGENT_SLOT_LABELS[slotId]}.`);
    if (result) {
      setResult({ ...result, finalSlotId: slotId });
    }
    showToast(`Slot updated to ${AGENT_SLOT_LABELS[slotId]}.`);
  };

  const handleRefineDraft = async (action: RefineAction) => {
    if (!editedPost.trim() || refiningAction) return;
    setRefineError(null);

    if (isOffline) {
      const refinedOffline = applyOfflineRefinement(editedPost, action);
      setEditedPost(refinedOffline);
      showToast('Refined offline.', 'info');
      return;
    }

    setRefiningAction(action);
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
        }),
      });

      const data = (await response.json()) as { refinedPost?: string; error?: string };
      if (!response.ok || !data.refinedPost) {
        setRefineError(data.error || `Refinement failed (HTTP ${response.status}).`);
        return;
      }

      setEditedPost(data.refinedPost);
      showToast('Draft refined by Editorial Co-Pilot.');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Network error refining draft.';
      setRefineError(msg);
    } finally {
      setRefiningAction(null);
    }
  };

  const handleToggleFact = (index: number) => {
    setCheckedFacts((prev) => ({ ...prev, [index]: !prev[index] }));
  };

  const handleToggleAllFacts = () => {
    if (!result) return;
    const total = result.factCheckChecklist.length;
    const checkedCount = result.factCheckChecklist.reduce(
      (sum, _item, idx) => sum + (checkedFacts[idx] ? 1 : 0),
      0,
    );
    const nextValue = checkedCount !== total;
    const nextMap: Record<number, boolean> = {};
    for (let i = 0; i < total; i++) {
      nextMap[i] = nextValue;
    }
    setCheckedFacts(nextMap);
  };

  const handleCopy = async () => {
    if (!editedPost.trim()) return;
    try {
      await navigator.clipboard.writeText(editedPost);
    } catch {
      // Fallback for restricted clipboard contexts
      const textarea = document.createElement('textarea');
      textarea.value = editedPost;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }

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

  const handleConfirmPublish = async () => {
    if (!isConnected || !editedPost.trim() || !result) return;
    setIsPublishing(true);
    setPublishOutcome(null);

    try {
      const response = await fetch('/api/whapi/publish', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${settings.apiToken.trim()}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          to: settings.channelId.trim(),
          body: editedPost.trim(),
        }),
      });

      const data = (await response.json()) as {
        sent?: boolean;
        messageId?: string;
        publishedAt?: string;
        error?: string;
        statusCode?: number;
      };

      setIsPublishModalOpen(false);

      if (!response.ok) {
        const detail = data.error || `HTTP ${response.status} error from Whapi.Cloud.`;
        setPublishOutcome({
          type: 'error',
          message: `Whapi.Cloud API Error (${response.status}): ${detail}`,
        });
        return;
      }

      const targetSlot = getSlotById(result.finalSlotId);
      setPublishOutcome({
        type: 'success',
        message: `Delivered to ${settings.channelId.trim()} for the ${targetSlot.time} ${targetSlot.label} slot.`,
        messageId: data.messageId,
        publishedAt: data.publishedAt,
        slotId: result.finalSlotId,
      });
      showToast('Published live to Kuvheneka!');
    } catch (err: unknown) {
      setIsPublishModalOpen(false);
      const msg =
        err instanceof Error
          ? err.message
          : 'Network error communicating with Whapi.Cloud.';
      setPublishOutcome({
        type: 'error',
        message: msg,
      });
    } finally {
      setIsPublishing(false);
    }
  };

  const totalFacts = result?.factCheckChecklist.length ?? 0;
  const checkedCount = result
    ? result.factCheckChecklist.reduce(
        (sum, _item, idx) => sum + (checkedFacts[idx] ? 1 : 0),
        0,
      )
    : 0;

  return (
    <div className="flex min-h-screen flex-col bg-[#0B1220] text-[#F4F1EA]">
      <Header
        isConnected={isConnected}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />

      <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {/* Editorial Desk Header Deck */}
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1.5 border-b border-[#1A273D] pb-4">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className="font-serif italic text-[15px] text-amber-200/90">
              &ldquo;Shining a light on jobs, news &amp; opportunities.&rdquo;
            </p>
            <span aria-hidden="true" className="text-xs text-[#3C4F6B]">
              ·
            </span>
            <span className="text-xs font-medium text-[#CBD5E1]">
              {DEVELOPER_CREDIT}
            </span>
          </div>
          <p className="text-xs text-[#8595AD] font-mono tabular-nums">
            Daily schedule: 07:30 · 12:30 · 18:30 · 19:30 Ads (CAT)
          </p>
        </div>

        {/* Two-Column Editorial Workspace */}
        <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12 lg:gap-7">
          <div className="flex flex-col lg:col-span-6 [&>section]:flex-1">
            <InputPanel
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
                setIsPaid(val);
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
              checkedFacts={checkedFacts}
              onToggleFact={handleToggleFact}
              onToggleAllFacts={handleToggleAllFacts}
              isLoading={isGenerating}
              apiError={apiError}
              onCopy={handleCopy}
              copiedRecently={copiedRecently}
              onRequestPublish={() => setIsPublishModalOpen(true)}
              publishOutcome={publishOutcome}
              onDismissPublishOutcome={() => setPublishOutcome(null)}
              isConnected={isConnected}
              onOpenSettings={() => setIsSettingsOpen(true)}
            />
          </div>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-[1380px] border-t border-[#162236] px-4 py-4 text-xs text-[#8898B0] sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span>Kuvheneka WhatsApp Channel · Editorial Desk</span>
            <span aria-hidden="true" className="text-[#3C4F6B]">
              ·
            </span>
            <span className="font-semibold text-[#CBD5E1]">{DEVELOPER_CREDIT}</span>
          </div>
          <span className="font-mono text-[11px] text-[#64758F]">
            {settings.channelId}
          </span>
        </div>
      </footer>

      <SettingsModal
        isOpen={isSettingsOpen}
        initialSettings={settings}
        onSave={handleSaveSettings}
        onClear={handleClearSettings}
        onClose={() => setIsSettingsOpen(false)}
      />

      <PublishModal
        isOpen={isPublishModalOpen}
        postText={editedPost}
        slotId={result?.finalSlotId ?? selectedSlotId}
        channelId={settings.channelId}
        isConnected={isConnected}
        verificationStatus={result?.status ?? 'pass'}
        uncheckedFactsCount={totalFacts - checkedCount}
        totalFactsCount={totalFacts}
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
