import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Clock,
  CloudSunRain,
  FileCheck2,
  Loader2,
  RotateCcw,
  Wand2,
  WifiOff,
} from 'lucide-react';
import {
  CATEGORIES,
  PUBLICATION_TYPES,
  SAMPLE_BRIEFS,
  getCategoryById,
  getHarareTimeInfo,
  getPublicationTypeById,
  getSlotById,
  type CategoryId,
  type ChannelSlotConfig,
  type PublicationTypeId,
  type SampleBrief,
  type SlotId,
} from '../types/editorial';

export interface WeatherFetchNotice {
  dateLabel: string;
  severeNames: string[];
  sourceAutoFilled: boolean;
}

interface InputPanelProps {
  activeChannelName: string;
  slots: ChannelSlotConfig[];
  publicationType: PublicationTypeId;
  onPublicationTypeChange: (value: PublicationTypeId) => void;
  rawContent: string;
  onRawContentChange: (value: string) => void;
  source: string;
  onSourceChange: (value: string) => void;
  category: CategoryId;
  onCategoryChange: (value: CategoryId) => void;
  isPaid: boolean;
  onIsPaidChange: (value: boolean) => void;
  selectedSlotId: SlotId;
  onSlotChange: (value: SlotId) => void;
  onAutoSelectSlot: () => void;
  autoSlotNote: string | null;
  onFetchWeather: () => void;
  isFetchingWeather: boolean;
  weatherNotice: WeatherFetchNotice | null;
  weatherError: string | null;
  onGenerate: () => void;
  onRunOfflineCheck: () => void;
  isOffline: boolean;
  onReset: () => void;
  onLoadSample: (sample: SampleBrief) => void;
  isLoading: boolean;
  validationError: string | null;
}

export function InputPanel({
  activeChannelName,
  slots,
  publicationType,
  onPublicationTypeChange,
  rawContent,
  onRawContentChange,
  source,
  onSourceChange,
  category,
  onCategoryChange,
  isPaid,
  onIsPaidChange,
  selectedSlotId,
  onSlotChange,
  onAutoSelectSlot,
  autoSlotNote,
  onFetchWeather,
  isFetchingWeather,
  weatherNotice,
  weatherError,
  onGenerate,
  onRunOfflineCheck,
  isOffline,
  onReset,
  onLoadSample,
  isLoading,
  validationError,
}: InputPanelProps) {
  const [harareClock, setHarareClock] = useState(() => getHarareTimeInfo());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setHarareClock(getHarareTimeInfo());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const currentCategory = getCategoryById(category);
  const currentPubType = getPublicationTypeById(publicationType);
  const advertSlot = getSlotById('adverts', slots);
  const wordCount = rawContent.trim() ? rawContent.trim().split(/\s+/).length : 0;
  const charCount = rawContent.length;
  const hasAnyInput = rawContent.trim().length > 0 || source.trim().length > 0;
  const sourceMissingError = Boolean(validationError && !isPaid && !source.trim());
  const contentMissingError = Boolean(validationError && !rawContent.trim());

  return (
    <section
      aria-labelledby="input-gatekeeper-heading"
      className="flex flex-col rounded-xl border border-[#223149] bg-[#121C2E]"
    >
      {/* Panel Masthead */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#223149] px-5 py-4 sm:px-7 sm:py-5">
        <div>
          <h2
            id="input-gatekeeper-heading"
            className="font-serif text-xl font-semibold tracking-[-0.01em] text-[#F4F1EA]"
          >
            Input &amp; Gatekeeper
          </h2>
          <p className="mt-0.5 text-[13px] text-[#97A6BC]">
            Paste raw notes for <strong className="font-medium text-[#CBD5E1]">{activeChannelName}</strong>, run automated screening, and route to a CAT slot.
          </p>
        </div>

        {hasAnyInput && (
          <button
            type="button"
            onClick={onReset}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#97A6BC] transition-colors hover:bg-[#1A273E] hover:text-[#F4F1EA] disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {/* Form Body */}
      <div className="flex flex-1 flex-col divide-y divide-[#1E2C42]">
        {/* 1. Publication Type Routing */}
        <div className="px-5 py-4 sm:px-7">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-[#F4F1EA]">
              <FileCheck2 className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <span>Publication Type</span>
            </span>
            <span className="text-[11px] text-[#8FA1BA]">
              Sets editorial approval requirements
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Publication workflow type"
            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
          >
            {PUBLICATION_TYPES.map((pub) => {
              const isSelected = publicationType === pub.id;
              return (
                <button
                  key={pub.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => onPublicationTypeChange(pub.id)}
                  className={`rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                    isSelected
                      ? 'border-amber-400 bg-amber-500/12 text-[#F4F1EA]'
                      : 'border-[#253650] bg-[#0C1422] text-[#B8C5D8] hover:border-[#384F72] hover:bg-[#101B2E]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold">{pub.label}</span>
                    {pub.requiresEditorSignOff && (
                      <span className="font-mono text-[10px] text-amber-300">
                        Sign-Off Req.
                      </span>
                    )}
                    {pub.forcesAdvert && (
                      <span className="font-mono text-[10px] text-amber-300">
                        *ADVERT*
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11.5px] leading-snug text-[#8D9DB5]">
                    {pub.description}
                  </p>
                </button>
              );
            })}
          </div>

          <p className="mt-2.5 text-xs leading-relaxed text-[#9DB0C9]">
            <strong className="font-semibold text-amber-200/95">Workflow gate:</strong>{' '}
            {currentPubType.approvalRequirement}
          </p>
        </div>

        {/* 2. Raw Content Box */}
        <div className="px-5 py-5 sm:px-7">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="raw-content-input"
              className="text-sm font-semibold text-[#F4F1EA]"
            >
              Raw Content
            </label>
            <div className="flex items-center gap-2 text-xs text-[#8E9EB5]">
              <span>Try sample:</span>
              {SAMPLE_BRIEFS.map((sample, idx) => (
                <span key={sample.label} className="inline-flex items-center gap-2">
                  {idx > 0 && <span aria-hidden="true" className="text-[#3C4F6B]">·</span>}
                  <button
                    type="button"
                    onClick={() => onLoadSample(sample)}
                    disabled={isLoading}
                    className="font-medium text-amber-300/90 underline decoration-amber-400/35 underline-offset-2 transition-colors hover:text-amber-200 hover:decoration-amber-300 disabled:opacity-50 whitespace-nowrap"
                  >
                    {sample.label}
                  </button>
                </span>
              ))}
            </div>
          </div>

          <textarea
            id="raw-content-input"
            value={rawContent}
            onChange={(e) => onRawContentChange(e.target.value)}
            placeholder="Paste messy WhatsApp forwards, press releases, job listings, investigative notes, business promotions, or links here..."
            rows={7}
            maxLength={25000}
            aria-invalid={contentMissingError}
            className={`w-full resize-y rounded-lg border bg-[#0C1422] px-4 py-3.5 text-[15px] leading-relaxed text-[#F4F1EA] placeholder:text-[#5B6D87] transition-colors focus:border-amber-400 focus:outline-none ${
              contentMissingError ? 'border-rose-500/70' : 'border-[#253650] hover:border-[#324869]'
            }`}
          />

          <div className="mt-2 flex items-center justify-between gap-3 text-xs text-[#8696AE] font-mono tabular-nums">
            <span>{wordCount} {wordCount === 1 ? 'word' : 'words'}</span>
            <span>{charCount.toLocaleString()} / 25,000 chars</span>
          </div>
        </div>

        {/* 3. Source & Category Row */}
        <div className="grid grid-cols-1 gap-5 px-5 py-5 sm:grid-cols-2 sm:px-7">
          {/* Source / Reference */}
          <div className="flex flex-col">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <label
                htmlFor="source-reference-input"
                className="text-sm font-semibold text-[#F4F1EA]"
              >
                Source / Reference
              </label>
              <span
                className={`text-xs ${
                  isPaid ? 'text-[#7F90A8]' : 'text-amber-300/90 font-medium'
                }`}
              >
                {isPaid ? 'Optional for adverts' : 'Required'}
              </span>
            </div>
            <input
              id="source-reference-input"
              type="text"
              value={source}
              onChange={(e) => onSourceChange(e.target.value)}
              placeholder="e.g. City of Harare notice or https://..."
              maxLength={500}
              aria-required={!isPaid}
              aria-invalid={sourceMissingError}
              className={`min-h-[44px] w-full rounded-lg border bg-[#0C1422] px-3.5 py-2.5 text-sm text-[#F4F1EA] placeholder:text-[#5B6D87] transition-colors focus:border-amber-400 focus:outline-none ${
                sourceMissingError ? 'border-rose-500/70' : 'border-[#253650] hover:border-[#324869]'
              }`}
            />
            <p className="mt-1.5 text-xs text-[#7E8FA8]">
              Appended as <span className="font-mono text-[#B7C4D7]">📌 *Source:*</span> on non-advert posts.
            </p>
          </div>

          {/* Content Category Selector */}
          <div className="flex flex-col">
            <label
              htmlFor="category-select"
              className="mb-2 text-sm font-semibold text-[#F4F1EA]"
            >
              Content Category
            </label>
            <select
              id="category-select"
              value={category}
              onChange={(e) => onCategoryChange(e.target.value as CategoryId)}
              className="min-h-[44px] w-full rounded-lg border border-[#253650] bg-[#0C1422] px-3.5 py-2.5 text-sm text-[#F4F1EA] transition-colors hover:border-[#324869] focus:border-amber-400 focus:outline-none"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id} className="bg-[#0C1422] text-[#F4F1EA]">
                  {cat.emoji} {cat.label}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-[#7E8FA8]">{currentCategory.requiredSummary}.</p>
          </div>
        </div>

        {/* 4. Paid / Sponsored Toggle */}
        <div className="px-5 py-4 sm:px-7">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <span
                id="paid-toggle-label"
                className="block text-sm font-semibold text-[#F4F1EA]"
              >
                Is this a paid promotional post?
              </span>
              <span className="mt-0.5 block text-xs text-[#8E9EB5]">
                Paid or Sponsored Posts route automatically to {advertSlot.time} and carry an{' '}
                <span className="font-mono text-amber-300">*ADVERT*</span> tag.
              </span>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={isPaid}
              aria-labelledby="paid-toggle-label"
              disabled={currentPubType.forcesAdvert}
              onClick={() => onIsPaidChange(!isPaid)}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-80 ${
                isPaid
                  ? 'border-amber-400 bg-amber-500'
                  : 'border-[#334663] bg-[#0C1422]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full transition-transform duration-150 ${
                  isPaid
                    ? 'translate-x-6 bg-[#0B1220]'
                    : 'translate-x-1 bg-[#94A3B8]'
                }`}
              />
            </button>
          </div>

          {isPaid && selectedSlotId !== 'adverts' && (
            <p className="mt-2.5 text-xs text-amber-300">
              Sponsored routing active — running screening will route this post to {advertSlot.time} {advertSlot.label}.
            </p>
          )}
        </div>

        {/* 5. Broadcast Time Slot Selector */}
        <div className="px-5 py-5 sm:px-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="block text-sm font-semibold text-[#F4F1EA]">
                Broadcast Time Slot ({activeChannelName})
              </span>
              <span className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-[#8E9EB5] font-mono tabular-nums">
                <Clock className="h-3.5 w-3.5 text-amber-400/80" aria-hidden="true" />
                <span>Harare (CAT)</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#CBD5E1]">{harareClock.formattedTime}</span>
                <span aria-hidden="true">·</span>
                <span>{harareClock.formattedDate}</span>
              </span>
            </div>

            <button
              type="button"
              onClick={onAutoSelectSlot}
              disabled={isLoading}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:border-amber-400/60 hover:bg-amber-500/20 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Wand2 className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              <span>Auto-Select Next Slot</span>
            </button>
          </div>

          <div
            role="radiogroup"
            aria-label="Daily broadcast time slots"
            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
          >
            {slots.map((slot) => {
              const isSelected = selectedSlotId === slot.id;
              return (
                <button
                  key={slot.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => onSlotChange(slot.id)}
                  className={`flex min-h-[50px] items-center gap-3 rounded-full border px-4 py-2.5 text-left transition-all duration-150 ${
                    isSelected
                      ? 'border-amber-400 bg-amber-500/14 text-[#F4F1EA]'
                      : 'border-[#253650] bg-[#0C1422] text-[#B8C5D8] hover:border-[#384F72] hover:bg-[#101B2E]'
                  }`}
                >
                  <span
                    className={`font-mono text-xs font-medium tabular-nums shrink-0 ${
                      isSelected ? 'text-amber-300' : 'text-[#8697B0]'
                    }`}
                  >
                    {slot.time}
                  </span>
                  <span aria-hidden="true" className="text-[#3A4D6A] shrink-0">
                    —
                  </span>
                  <span className="truncate text-[13px] font-medium">
                    <span className="mr-1.5" aria-hidden="true">
                      {slot.emoji}
                    </span>
                    {slot.label}
                  </span>
                </button>
              );
            })}
          </div>

          {autoSlotNote && (
            <p className="mt-2.5 text-xs text-amber-200/90 font-mono tabular-nums">
              {autoSlotNote}
            </p>
          )}

          {/* 07:30 Weather Watch Fetcher */}
          {selectedSlotId === 'morning' ? (
            <div className="mt-4 rounded-lg border border-sky-400/25 bg-[#0D182A] px-4 py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-[#F4F1EA]">
                    07:30 Weather Watch Fetcher
                  </p>
                  <p className="mt-0.5 text-xs text-[#8FA2BA]">
                    Masvingo &amp; Lowveld (4) · Major Zim Cities (4) · Open-Meteo CAT
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onFetchWeather}
                  disabled={isFetchingWeather || isLoading || isOffline}
                  className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-sky-400/45 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-100 transition-colors duration-150 hover:border-sky-300/70 hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap shrink-0"
                >
                  {isFetchingWeather ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-300" aria-hidden="true" />
                      <span>Fetching Forecast…</span>
                    </>
                  ) : (
                    <>
                      <CloudSunRain className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                      <span>Fetch Zim &amp; Lowveld Weather</span>
                    </>
                  )}
                </button>
              </div>

              {weatherError && (
                <p role="alert" className="mt-2.5 text-xs text-rose-300">
                  {weatherError}
                </p>
              )}

              {weatherNotice && !weatherError && (
                <div className="mt-2.5 space-y-1.5 border-t border-[#1F314B] pt-2.5 text-xs">
                  <p className="text-emerald-300 font-mono tabular-nums">
                    Appended 8-location forecast for {weatherNotice.dateLabel}
                    {weatherNotice.sourceAutoFilled ? ' · Source auto-filled with MSD Zimbabwe' : ''}.
                  </p>
                  {weatherNotice.severeNames.length > 0 && (
                    <p
                      role="status"
                      className="flex items-start gap-1.5 text-amber-200 leading-relaxed"
                    >
                      <AlertTriangle
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400"
                        aria-hidden="true"
                      />
                      <span>
                        Heavy rain or storm risk flagged for{' '}
                        <strong className="font-semibold">
                          {weatherNotice.severeNames.join(', ')}
                        </strong>
                        . Double-check official MSD Zimbabwe severe-weather advisories before publishing.
                      </span>
                    </p>
                  )}
                </div>
              )}

              <p className="mt-2.5 text-[11.5px] leading-relaxed text-[#7F93AD]">
                Note: Always double-check official MSD Zimbabwe severe-weather advisories if heavy rain or storms are flagged.
              </p>
            </div>
          ) : (
            <div className="mt-3.5 space-y-2 border-t border-[#1C2A40] pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[#8092AA]">
                  Need today&apos;s Masvingo &amp; Zimbabwe forecast?
                </span>
                <button
                  type="button"
                  onClick={onFetchWeather}
                  disabled={isFetchingWeather || isLoading || isOffline}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#2B3E5A] bg-[#0D1727] px-3 py-1.5 text-xs font-medium text-sky-200 transition-colors hover:border-sky-400/50 hover:text-sky-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isFetchingWeather ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>Fetching…</span>
                    </>
                  ) : (
                    <>
                      <CloudSunRain className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                      <span>Fetch Zim &amp; Lowveld Weather</span>
                    </>
                  )}
                </button>
              </div>
              {weatherError && (
                <p role="alert" className="text-xs text-rose-300">
                  {weatherError}
                </p>
              )}
              {weatherNotice && !weatherError && (
                <div className="space-y-1 text-xs">
                  <p className="text-emerald-300 font-mono tabular-nums">
                    Appended 8-location forecast for {weatherNotice.dateLabel}
                    {weatherNotice.sourceAutoFilled ? ' · Source auto-filled with MSD Zimbabwe' : ''}.
                  </p>
                  {weatherNotice.severeNames.length > 0 && (
                    <p role="status" className="flex items-start gap-1.5 text-amber-200">
                      <AlertTriangle
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400"
                        aria-hidden="true"
                      />
                      <span>
                        Heavy rain or storm risk flagged for{' '}
                        <strong className="font-semibold">
                          {weatherNotice.severeNames.join(', ')}
                        </strong>
                        . Double-check official MSD Zimbabwe severe-weather advisories.
                      </span>
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 6. Validation Error, Offline Resilience + Primary CTA */}
        <div className="px-5 py-5 sm:px-7 space-y-3">
          {validationError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200"
            >
              {validationError}
            </div>
          )}

          {isOffline && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400/40 bg-amber-950/35 px-4 py-3 text-xs text-amber-100"
            >
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                <span>
                  You appear offline. Run local rule-based Zimbabwe scam screening &amp; WhatsApp formatting while signal recovers.
                </span>
              </div>
              <button
                type="button"
                onClick={onRunOfflineCheck}
                disabled={isLoading}
                className="rounded-md bg-amber-500 px-3 py-1.5 text-xs font-bold text-[#0B1220] hover:bg-amber-400 whitespace-nowrap shrink-0"
              >
                Run Offline Check
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onGenerate}
            disabled={isLoading}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-lg bg-amber-500 px-6 py-3 text-[15px] font-bold text-[#0B1220] transition-colors duration-150 hover:bg-amber-400 active:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-65 whitespace-nowrap"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
                <span>Running Automated Screening…</span>
              </>
            ) : (
              <>
                <Bot className="h-5 w-5" aria-hidden="true" />
                <span>Run Editorial Agent</span>
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
