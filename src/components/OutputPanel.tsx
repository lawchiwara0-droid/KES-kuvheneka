import { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  Globe,
  Languages,
  Loader2,
  Lock,
  Megaphone,
  MessageSquare,
  Minimize2,
  PencilLine,
  RotateCcw,
  Send,
  Share2,
  ShieldAlert,
  ThumbsUp,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  getPublicationTypeById,
  getSlotById,
  type ChannelProfile,
  type EditorSignOff,
  type HumanChecklistEntry,
  type PublicationTypeId,
  type PublishOutcome,
  type QueuedEditorialItem,
  type RefineAction,
  type SlotId,
  type VerificationResult,
} from '../types/editorial';
import {
  validateBeforePublish,
  type AuthorizedDestinationProfile,
} from '../shared/publishValidation';
import { renderWhatsAppBody } from '../utils/whatsappFormat';
import { VerificationCard } from './VerificationCard';

interface OutputPanelProps {
  activeProfile: ChannelProfile;
  authorizedProfiles: AuthorizedDestinationProfile[];
  publicationType: PublicationTypeId;
  result: VerificationResult | null;
  editedPost: string;
  onEditedPostChange: (value: string) => void;
  onRevertEdits: () => void;
  currentSlotId: SlotId;
  onApplyRecommendedSlot: (slotId: SlotId) => void;
  onRefineDraft: (action: RefineAction) => void;
  refiningAction: RefineAction | null;
  refineError: string | null;
  checklistEntries: HumanChecklistEntry[];
  onUpdateChecklistEntry: (
    index: number,
    patch: Partial<Pick<HumanChecklistEntry, 'checked' | 'evidenceNote'>>,
  ) => void;
  editorSignOff: EditorSignOff;
  onUpdateEditorSignOff: (patch: Partial<EditorSignOff>) => void;
  destinationConfirmed: boolean;
  onDestinationConfirmedChange: (value: boolean) => void;
  isLoading: boolean;
  apiError: string | null;
  onCopy: () => void;
  copiedRecently: boolean;
  onRequestPublish: () => void;
  publishOutcome: PublishOutcome | null;
  onDismissPublishOutcome: () => void;
  isConnected: boolean;
  onOpenSettings: () => void;
  editorialQueue: QueuedEditorialItem[];
  onCopyQueueItem: (item: QueuedEditorialItem) => void;
  onRemoveQueueItem: (id: string) => void;
}

const COPILOT_ACTIONS: Array<{
  id: RefineAction;
  label: string;
  icon: typeof Minimize2;
}> = [
  { id: 'shorter', label: 'Make Shorter & Punchier', icon: Minimize2 },
  { id: 'scam_disclaimer', label: 'Add Scam-Awareness Disclaimer', icon: ShieldAlert },
  { id: 'shonglish', label: 'Bilingual Shonglish Polish', icon: Languages },
];

function formatPreviewForFacebook(whatsappText: string): string {
  return whatsappText
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/_([^_\n]+)_/g, '$1')
    .replace(/━+/g, '────────────────────')
    .trim();
}

export function OutputPanel({
  activeProfile,
  authorizedProfiles,
  publicationType,
  result,
  editedPost,
  onEditedPostChange,
  onRevertEdits,
  currentSlotId,
  onApplyRecommendedSlot,
  onRefineDraft,
  refiningAction,
  refineError,
  checklistEntries,
  onUpdateChecklistEntry,
  editorSignOff,
  onUpdateEditorSignOff,
  destinationConfirmed,
  onDestinationConfirmedChange,
  isLoading,
  apiError,
  onCopy,
  copiedRecently,
  onRequestPublish,
  publishOutcome,
  onDismissPublishOutcome,
  isConnected,
  onOpenSettings,
  editorialQueue,
  onCopyQueueItem,
  onRemoveQueueItem,
}: OutputPanelProps) {
  const [viewMode, setViewMode] = useState<'edit' | 'preview' | 'fb_preview'>('edit');

  const slots = activeProfile.slots;
  const finalSlot = result ? getSlotById(currentSlotId, slots) : null;
  const originalSlot = result ? getSlotById(result.originalSlotId, slots) : null;
  const advertSlot = getSlotById('adverts', slots);
  const isEdited = Boolean(result && editedPost !== result.formattedPost);

  const facebookFormattedPreview = formatPreviewForFacebook(editedPost);
  const detectedLinkMatch = facebookFormattedPreview.match(/https?:\/\/[^\s)]+/);

  const validation = validateBeforePublish({
    draftText: editedPost,
    publicationType,
    checklist: checklistEntries,
    editorSignOff,
    destinationConfirmed,
    targetProfileId: activeProfile.id,
    targetDestination: activeProfile.destination,
    authorizedProfiles,
  });

  const requiresWhapiAuth = activeProfile.destinationType === 'whatsapp_channel';
  const canOpenPublishConfirm =
    validation.valid && (!requiresWhapiAuth || isConnected);

  const publishButtonLabel =
    activeProfile.destinationType === 'whatsapp_channel'
      ? `Publish Directly to ${activeProfile.name}`
      : activeProfile.destinationType === 'web_github_export'
        ? `Export Verified Bundle (${activeProfile.name})`
        : `Release to ${activeProfile.name} Queue`;

  return (
    <section
      aria-labelledby="verified-output-heading"
      className="flex flex-col rounded-xl border border-[#223149] bg-[#121C2E]"
    >
      {/* Panel Masthead */}
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[#223149] px-5 py-4 sm:px-7 sm:py-5">
        <div>
          <h2
            id="verified-output-heading"
            className="font-serif text-xl font-semibold tracking-[-0.01em] text-[#F4F1EA]"
          >
            Verified Editorial Output &amp; Publisher
          </h2>
          <p className="mt-0.5 text-[13px] text-[#97A6BC]">
            Complete human checklist notes, resolve placeholders, and confirm{' '}
            <strong className="font-medium text-[#CBD5E1]">{activeProfile.name}</strong>{' '}
            before release.
          </p>
        </div>

        {finalSlot && !isLoading && (
          <div className="text-xs text-[#A7B6CB] font-mono tabular-nums whitespace-nowrap">
            <span>{finalSlot.time}</span>
            <span aria-hidden="true" className="mx-1.5 text-[#475569]">
              ·
            </span>
            <span className="font-sans font-medium text-[#E2E8F0]">
              {finalSlot.emoji} {finalSlot.shortLabel}
            </span>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col gap-5 px-5 py-5 sm:px-7 sm:py-6">
        {/* Publish Outcome Banner */}
        {publishOutcome && (
          <div
            role={publishOutcome.type === 'error' ? 'alert' : 'status'}
            className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3.5 ${
              publishOutcome.type === 'success'
                ? 'border-emerald-500/45 bg-emerald-950/45 text-emerald-100'
                : 'border-rose-500/45 bg-rose-950/45 text-rose-100'
            }`}
          >
            <div className="flex items-start gap-3 min-w-0">
              {publishOutcome.type === 'success' ? (
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
              ) : (
                <XCircle
                  className="mt-0.5 h-5 w-5 shrink-0 text-rose-400"
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0 text-sm">
                <p className="font-semibold">
                  {publishOutcome.type === 'success'
                    ? `Dispatched for ${publishOutcome.channelName ?? activeProfile.name}`
                    : 'Release blocked or failed'}
                </p>
                <p className="mt-0.5 text-[13px] leading-relaxed break-words opacity-90">
                  {publishOutcome.message}
                </p>
                {publishOutcome.type === 'success' && publishOutcome.messageId && (
                  <p className="mt-1 font-mono text-[11px] text-emerald-300/80 break-all">
                    Message ID: {publishOutcome.messageId}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissPublishOutcome}
              className="shrink-0 rounded px-2 py-1 text-xs font-medium opacity-75 transition-opacity hover:opacity-100"
              aria-label="Dismiss status message"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Gemini API Error */}
        {apiError && !isLoading && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3.5 text-sm text-rose-100"
          >
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-rose-400"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="font-semibold">Automated screening failed</p>
              <p className="mt-0.5 text-[13px] text-rose-200/90 break-words">{apiError}</p>
            </div>
          </div>
        )}

        {/* Loading Skeleton State */}
        {isLoading && (
          <div className="flex flex-1 flex-col gap-5" aria-busy="true" aria-live="polite">
            <div className="rounded-xl border border-[#24354F] bg-[#0D1626] p-5 space-y-3">
              <div className="flex items-center gap-3">
                <div className="h-5 w-5 rounded-full bg-amber-500/25 animate-pulse" />
                <div className="h-4 w-48 rounded bg-[#1F304A] animate-pulse" />
              </div>
              <div className="h-3.5 w-5/6 rounded bg-[#19283F] animate-pulse" />
              <div className="pt-2 grid grid-cols-2 gap-3">
                <div className="h-9 rounded bg-[#162338] animate-pulse" />
                <div className="h-9 rounded bg-[#162338] animate-pulse" />
                <div className="h-9 rounded bg-[#162338] animate-pulse" />
                <div className="h-9 rounded bg-[#162338] animate-pulse" />
              </div>
            </div>

            <div className="flex-1 rounded-xl border border-[#24354F] bg-[#0D1626] p-5 space-y-3 min-h-[260px]">
              <div className="h-4 w-56 rounded bg-[#1F304A] animate-pulse" />
              <div className="h-3.5 w-full rounded bg-[#17243A] animate-pulse" />
              <div className="h-3.5 w-11/12 rounded bg-[#17243A] animate-pulse" />
              <div className="h-3.5 w-3/4 rounded bg-[#17243A] animate-pulse" />
              <div className="pt-3 space-y-2">
                <div className="h-3.5 w-4/5 rounded bg-[#17243A] animate-pulse" />
                <div className="h-3.5 w-2/3 rounded bg-[#17243A] animate-pulse" />
              </div>
              <div className="pt-4 h-3 w-44 rounded bg-amber-500/15 animate-pulse" />
            </div>
          </div>
        )}

        {/* Empty State */}
        {!isLoading && !result && (
          <div className="flex flex-1 flex-col justify-center rounded-xl border border-dashed border-[#2A3B57] bg-[#0D1625]/70 px-6 py-12 text-center sm:px-10">
            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center overflow-hidden rounded-xl border border-[#2B3E5C] bg-white shadow-sm">
              <img
                src="./assets/aistudio/kuvheneka_847bc4a1.jpg"
                alt="Kuvheneka — Jobs, News & Notices"
                width={56}
                height={56}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
            <h3 className="font-serif text-xl font-medium text-[#F4F1EA]">
              Ready for your next dispatch
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#94A4BA]">
              Paste a draft on the left and click{' '}
              <span className="font-medium text-[#E2E8F0]">Run Editorial Agent</span>.
              Automated screening flags risks first; human verification unlocks release.
            </p>

            <ol className="mx-auto mt-8 grid max-w-lg grid-cols-1 gap-4 border-t border-[#1F2E46] pt-6 text-left sm:grid-cols-3">
              <li>
                <span className="font-mono text-xs text-amber-400 tabular-nums">01.</span>
                <p className="mt-1 text-xs font-semibold text-[#F4F1EA]">Automated Screening</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[#8A9BB3]">
                  Flags EcoCash/InnBucks fee traps, Gmail recruiters, and missing fields.
                </p>
              </li>
              <li>
                <span className="font-mono text-xs text-amber-400 tabular-nums">02.</span>
                <p className="mt-1 text-xs font-semibold text-[#F4F1EA]">Evidence Checklist</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[#8A9BB3]">
                  Requires human checkmarks with primary source notes on every claim.
                </p>
              </li>
              <li>
                <span className="font-mono text-xs text-amber-400 tabular-nums">03.</span>
                <p className="mt-1 text-xs font-semibold text-[#F4F1EA]">Channel Gate</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[#8A9BB3]">
                  Blocks release until placeholders are resolved and destination confirmed.
                </p>
              </li>
            </ol>
          </div>
        )}

        {/* Populated Audit & Output State */}
        {!isLoading && result && (
          <>
            {/* Advert Routing Warning Banner */}
            {result.reroutedFromNewsSlot && originalSlot && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-xl border border-amber-400/50 bg-amber-500/12 px-4 py-3.5 text-amber-100"
              >
                <Megaphone
                  className="mt-0.5 h-5 w-5 shrink-0 text-amber-300"
                  aria-hidden="true"
                />
                <div className="min-w-0 text-[13px] leading-relaxed">
                  <p className="font-bold text-amber-200">
                    Advert Routing Applied — Moved from {originalSlot.time} to {advertSlot.time}
                  </p>
                  <p className="mt-0.5 text-amber-100/90">
                    You selected{' '}
                    <span className="font-medium">
                      {originalSlot.time} {originalSlot.label}
                    </span>
                    , but this submission was routed as promotional to{' '}
                    <span className="font-semibold">
                      {advertSlot.time} — {advertSlot.emoji} {advertSlot.label}
                    </span>{' '}
                    with <span className="font-mono text-amber-200">*ADVERT*</span>{' '}
                    prepended.
                    {result.promotionalReason ? ` Reason: ${result.promotionalReason}` : ''}
                  </p>
                </div>
              </div>
            )}

            {!result.reroutedFromNewsSlot && result.isAdvert && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/30 bg-amber-500/8 px-4 py-2.5 text-xs text-amber-200">
                <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                <span>
                  Scheduled as an advert for <strong className="font-semibold">{advertSlot.time}</strong> with{' '}
                  <span className="font-mono">*ADVERT*</span> prepended.
                  {result.promotionalReason ? ` (${result.promotionalReason})` : ''}
                </span>
              </div>
            )}

            {/* Verification Audit Card */}
            <VerificationCard
              result={result}
              slots={slots}
              currentSlotId={currentSlotId}
              onApplyRecommendedSlot={onApplyRecommendedSlot}
              publicationType={publicationType}
              checklistEntries={checklistEntries}
              onUpdateChecklistEntry={onUpdateChecklistEntry}
              editorSignOff={editorSignOff}
              onUpdateEditorSignOff={onUpdateEditorSignOff}
            />

            {/* Interactive Editor Co-Pilot Controls */}
            <div className="rounded-xl border border-[#24354F] bg-[#0D1626] px-4 py-3">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="text-xs font-semibold text-[#C7D3E3]">
                    Editor Co-Pilot Controls
                  </span>
                  <span aria-hidden="true" className="text-xs text-[#3C4F6B]">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/25 bg-emerald-950/35 px-2 py-0.5 text-[11px] font-medium text-emerald-300/95">
                    <Bot className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                    <span>AI Gatekeeper &amp; Desk Agent Active</span>
                  </span>
                </div>
                <span className="text-[11px] text-[#7E90A8]">
                  1-tap draft refinement
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {COPILOT_ACTIONS.map((item) => {
                  const Icon = item.icon;
                  const isBusy = refiningAction === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onRefineDraft(item.id)}
                      disabled={Boolean(refiningAction) || !editedPost.trim()}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#2C3F5E] bg-[#142238] px-3 py-1.5 text-xs font-semibold text-[#E8EDF5] transition-colors hover:border-amber-400/50 hover:bg-[#192B47] hover:text-amber-100 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" aria-hidden="true" />
                      ) : (
                        <Icon className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                      )}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
              {refineError && (
                <p role="alert" className="mt-2 text-xs text-rose-300">
                  {refineError}
                </p>
              )}
            </div>

            {/* Draft Toolbar */}
            <div className="flex flex-col flex-1">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div
                  role="tablist"
                  aria-label="Post view mode"
                  className="inline-flex flex-wrap items-center rounded-lg border border-[#24354F] bg-[#0C1422] p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'edit'}
                    onClick={() => setViewMode('edit')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      viewMode === 'edit'
                        ? 'bg-[#1D2D46] text-[#F4F1EA]'
                        : 'text-[#8E9EB5] hover:text-[#F4F1EA]'
                    }`}
                  >
                    <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Edit Draft</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'preview'}
                    onClick={() => setViewMode('preview')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      viewMode === 'preview'
                        ? 'bg-[#1D2D46] text-[#F4F1EA]'
                        : 'text-[#8E9EB5] hover:text-[#F4F1EA]'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>WhatsApp Preview</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'fb_preview'}
                    onClick={() => setViewMode('fb_preview')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      viewMode === 'fb_preview'
                        ? 'bg-sky-500/25 text-sky-200'
                        : 'text-[#8E9EB5] hover:text-sky-200'
                    }`}
                  >
                    <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Facebook Preview</span>
                  </button>
                </div>

                <div className="flex items-center gap-2.5 text-xs text-[#8D9DB4] font-mono tabular-nums">
                  {isEdited && (
                    <>
                      <button
                        type="button"
                        onClick={onRevertEdits}
                        className="inline-flex items-center gap-1 font-sans font-medium text-amber-300 hover:text-amber-200 whitespace-nowrap"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>Reset edits</span>
                      </button>
                      <span aria-hidden="true" className="text-[#3C4F6B]">
                        ·
                      </span>
                    </>
                  )}
                  <span>{editedPost.length.toLocaleString()} chars</span>
                </div>
              </div>

              {viewMode === 'edit' ? (
                <div className="flex-1 flex flex-col">
                  <label htmlFor="generated-post-editor" className="sr-only">
                    Editable channel post draft
                  </label>
                  <textarea
                    id="generated-post-editor"
                    value={editedPost}
                    onChange={(e) => onEditedPostChange(e.target.value)}
                    rows={13}
                    className={`min-h-[280px] w-full flex-1 resize-y rounded-xl border bg-[#0C1422] px-4 py-4 font-sans text-[14.5px] leading-[1.6] text-[#F4F1EA] transition-colors focus:border-amber-400 focus:outline-none ${
                      validation.hasConfirmPlaceholders
                        ? 'border-rose-500/60'
                        : 'border-[#253650] hover:border-[#334A6C]'
                    }`}
                  />
                  {validation.hasConfirmPlaceholders ? (
                    <p role="alert" className="mt-1.5 text-xs font-medium text-rose-300">
                      Unresolved <span className="font-mono">[CONFIRM BEFORE PUBLISHING]</span> placeholder detected in draft — replace or remove it before publishing.
                    </p>
                  ) : (
                    <p className="mt-1.5 text-xs text-[#7E8FA8]">
                      Editable — make final phrasing tweaks before copying or releasing. Supports WhatsApp{' '}
                      <span className="font-mono text-[#B7C4D7]">*bold*</span> and{' '}
                      <span className="font-mono text-[#B7C4D7]">_italic_</span> (automatically cleaned for Facebook).
                    </p>
                  )}
                </div>
              ) : viewMode === 'preview' ? (
                <div className="whatsapp-wallpaper min-h-[280px] flex-1 rounded-xl border border-[#253650] p-4 sm:p-5">
                  <div className="mb-3 flex items-center gap-2.5 border-b border-white/10 pb-2.5">
                    <div className="h-8 w-8 overflow-hidden rounded-full border border-amber-400/40 bg-white shrink-0">
                      <img
                        src="./assets/aistudio/kuvheneka_847bc4a1.jpg"
                        alt={activeProfile.name}
                        width={32}
                        height={32}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 leading-tight">
                      <p className="text-sm font-semibold text-[#F1F5F9]">
                        {activeProfile.name}
                      </p>
                      <p className="text-[11px] text-[#94A3B8]">
                        {activeProfile.destinationType === 'whatsapp_channel'
                          ? 'WhatsApp Channel'
                          : activeProfile.destinationType === 'web_github_export'
                            ? 'Web / GitHub Export'
                            : 'Editorial Release Queue'}{' '}
                        · {finalSlot ? `${finalSlot.time} CAT` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="max-w-[92%] rounded-xl rounded-tl-sm bg-[#1F2C34] px-4 py-3 text-[14px] text-[#E9EDEF] shadow-md shadow-black/25">
                    {renderWhatsAppBody(editedPost)}
                    <div className="mt-2 flex items-center justify-end gap-1.5 text-[11px] text-[#8696A0] font-mono tabular-nums">
                      <span>{finalSlot?.time ?? '12:30'}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="min-h-[280px] flex-1 rounded-xl border border-[#2D3B4E] bg-[#18191A] p-4 sm:p-5">
                  <div className="mx-auto max-w-xl rounded-xl border border-[#3E4042] bg-[#242526] shadow-md">
                    {/* Facebook Page Post Header */}
                    <div className="flex items-center justify-between px-4 pt-3.5 pb-2.5">
                      <div className="flex items-center gap-2.5">
                        <div className="h-9 w-9 overflow-hidden rounded-full border border-amber-400/40 bg-white shrink-0">
                          <img
                            src="./assets/aistudio/kuvheneka_847bc4a1.jpg"
                            alt="Kuvheneka Facebook Page"
                            width={36}
                            height={36}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="leading-tight">
                          <p className="text-[14px] font-semibold text-[#E4E6EB]">
                            Kuvheneka
                          </p>
                          <p className="mt-0.5 flex items-center gap-1 text-[11.5px] text-[#B0B3B8]">
                            <span>Just now</span>
                            <span>·</span>
                            <Globe className="h-3 w-3" aria-hidden="true" />
                            <span>Public Page Cross-Post</span>
                          </p>
                        </div>
                      </div>
                      <span className="rounded bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                        FB FEED
                      </span>
                    </div>

                    {/* Cleaned Facebook Body */}
                    <div className="whitespace-pre-wrap px-4 pb-3.5 text-[14px] leading-[1.55] text-[#E4E6EB]">
                      {facebookFormattedPreview}
                    </div>

                    {/* Link Attachment Card Preview if URL present */}
                    {detectedLinkMatch?.[0] && (
                      <div className="border-t border-[#3E4042] bg-[#3A3B3C]/60 px-4 py-2.5">
                        <p className="font-mono text-[10.5px] uppercase tracking-wider text-[#B0B3B8]">
                          {(() => {
                            try {
                              return new URL(detectedLinkMatch[0]).hostname;
                            } catch {
                              return 'EXTERNAL LINK PREVIEW';
                            }
                          })()}
                        </p>
                        <p className="mt-0.5 truncate text-xs font-semibold text-[#E4E6EB]">
                          {detectedLinkMatch[0]}
                        </p>
                      </div>
                    )}

                    {/* Facebook Action Bar */}
                    <div className="grid grid-cols-3 border-t border-[#3E4042] px-2 py-1.5 text-xs font-semibold text-[#B0B3B8]">
                      <div className="flex items-center justify-center gap-1.5 py-1">
                        <ThumbsUp className="h-3.5 w-3.5" />
                        <span>Like</span>
                      </div>
                      <div className="flex items-center justify-center gap-1.5 py-1">
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>Comment</span>
                      </div>
                      <div className="flex items-center justify-center gap-1.5 py-1">
                        <Share2 className="h-3.5 w-3.5" />
                        <span>Share</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Strict Publication Gate & Target Destination Confirmation */}
            <div className="rounded-xl border border-[#263854] bg-[#0D1626] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Lock
                    className={`h-4 w-4 shrink-0 ${
                      validation.valid ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold text-[#F4F1EA]">
                    Publication Release Gate ({getPublicationTypeById(publicationType).label})
                  </span>
                </div>
                <span
                  className={`font-mono text-xs font-semibold tabular-nums ${
                    validation.valid ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  Editorial Verification: {validation.verifiedCount}/{validation.totalChecklistCount} Verified
                </span>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#22324B] bg-[#0A111D] p-3 text-xs text-[#E2E8F0]">
                <input
                  type="checkbox"
                  checked={destinationConfirmed}
                  onChange={(e) => onDestinationConfirmedChange(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#475569] bg-[#0B1220] accent-emerald-500"
                />
                <span className="leading-snug">
                  Confirm release destination:{' '}
                  <strong className="font-semibold text-amber-200">
                    {activeProfile.name}
                  </strong>{' '}
                  (<span className="font-mono text-[#B9C6D9]">{activeProfile.destination}</span>)
                </span>
              </label>

              {!validation.valid && (
                <ul className="space-y-1 text-xs text-rose-200/95">
                  {validation.errors.map((err, idx) => (
                    <li key={`${err.slice(0, 20)}-${idx}`} className="flex items-start gap-1.5">
                      <span aria-hidden="true" className="text-rose-400">
                        •
                      </span>
                      <span>{err}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Action Buttons */}
            <div className="border-t border-[#1E2C42] pt-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={onCopy}
                  disabled={!editedPost.trim()}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-[#304564] bg-[#162338] px-4 py-2.5 text-sm font-semibold text-[#F4F1EA] transition-colors duration-150 hover:border-[#445F87] hover:bg-[#1C2C46] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                >
                  {copiedRecently ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                      <span className="text-emerald-300">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 text-amber-300" aria-hidden="true" />
                      <span>Copy for WhatsApp Channel</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onRequestPublish}
                  disabled={!canOpenPublishConfirm}
                  title={
                    !validation.valid
                      ? validation.errors[0]
                      : requiresWhapiAuth && !isConnected
                        ? 'Configure Whapi credentials in Channel Settings'
                        : undefined
                  }
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-bold text-[#051B11] transition-colors duration-150 hover:bg-emerald-400 active:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                >
                  {activeProfile.destinationType === 'web_github_export' ? (
                    <Download className="h-4 w-4" aria-hidden="true" />
                  ) : activeProfile.destinationType === 'editorial_queue' ? (
                    <Archive className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Send className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span className="truncate">{publishButtonLabel}</span>
                </button>
              </div>

              {requiresWhapiAuth && !isConnected && (
                <p className="mt-2.5 text-center text-xs text-amber-300/90 sm:text-right">
                  Whapi.Cloud not connected for {activeProfile.name} —{' '}
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="font-semibold underline decoration-amber-400/50 underline-offset-2 hover:text-amber-200"
                  >
                    configure Channel Settings
                  </button>{' '}
                  to enable direct publishing.
                </p>
              )}
            </div>
          </>
        )}

        {/* Saved Verified Release Queue (for editorial_queue / web_github_export releases) */}
        {editorialQueue.length > 0 && (
          <div className="border-t border-[#1E2C42] pt-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Archive className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <h3 className="text-xs font-semibold text-[#F4F1EA]">
                  Verified Channel Release Queue ({editorialQueue.length})
                </h3>
              </div>
              <span className="text-[11px] text-[#7E90A8]">Stored locally</span>
            </div>
            <ul className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {editorialQueue.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-[#22324B] bg-[#0D1626] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-amber-200">{item.channelName}</span>
                      <span className="text-[#586A85]">·</span>
                      <span className="font-mono text-[#B8C5D8]">{item.slotLabel}</span>
                      <span className="text-[#586A85]">·</span>
                      <span className="font-mono text-emerald-300">
                        {item.verifiedCount}/{item.totalChecklistCount} Verified
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11.5px] text-[#94A4BA]">
                      {item.body}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onCopyQueueItem(item)}
                      aria-label="Copy queued release"
                      className="rounded p-1.5 text-[#97A8BF] hover:bg-[#1A2840] hover:text-[#F4F1EA]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveQueueItem(item.id)}
                      aria-label="Remove queued release"
                      className="rounded p-1.5 text-[#97A8BF] hover:bg-rose-950/50 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
