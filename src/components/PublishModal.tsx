import { useEffect } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  Loader2,
  Send,
  Settings2,
  X,
} from 'lucide-react';
import {
  getPublicationTypeById,
  getSlotById,
  type ChannelProfile,
  type EditorSignOff,
  type HumanChecklistEntry,
  type PublicationTypeId,
  type SlotId,
} from '../types/editorial';
import {
  validateBeforePublish,
  type AuthorizedDestinationProfile,
} from '../shared/publishValidation';
import { renderWhatsAppBody } from '../utils/whatsappFormat';

interface PublishModalProps {
  isOpen: boolean;
  activeProfile: ChannelProfile;
  authorizedProfiles: AuthorizedDestinationProfile[];
  publicationType: PublicationTypeId;
  postText: string;
  slotId: SlotId;
  isConnected: boolean;
  checklistEntries: HumanChecklistEntry[];
  editorSignOff: EditorSignOff;
  destinationConfirmed: boolean;
  onDestinationConfirmedChange: (value: boolean) => void;
  isPublishing: boolean;
  onConfirm: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

export function PublishModal({
  isOpen,
  activeProfile,
  authorizedProfiles,
  publicationType,
  postText,
  slotId,
  isConnected,
  checklistEntries,
  editorSignOff,
  destinationConfirmed,
  onDestinationConfirmedChange,
  isPublishing,
  onConfirm,
  onOpenSettings,
  onClose,
}: PublishModalProps) {
  useEffect(() => {
    if (!isOpen || isPublishing) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isPublishing, onClose]);

  if (!isOpen) return null;

  const slot = getSlotById(slotId, activeProfile.slots);
  const pubMeta = getPublicationTypeById(publicationType);
  const requiresWhapiAuth = activeProfile.destinationType === 'whatsapp_channel';

  const validation = validateBeforePublish({
    draftText: postText,
    publicationType,
    checklist: checklistEntries,
    editorSignOff,
    destinationConfirmed,
    targetProfileId: activeProfile.id,
    targetDestination: activeProfile.destination,
    authorizedProfiles,
  });

  const canConfirm =
    validation.valid && (!requiresWhapiAuth || isConnected) && !isPublishing;

  const modalTitle =
    activeProfile.destinationType === 'whatsapp_channel'
      ? `Confirm Live Broadcast — ${activeProfile.name}`
      : activeProfile.destinationType === 'web_github_export'
        ? `Confirm Verified Bundle Export — ${activeProfile.name}`
        : `Confirm Queue Release — ${activeProfile.name}`;

  const confirmButtonText =
    activeProfile.destinationType === 'whatsapp_channel'
      ? 'Confirm & Publish Live'
      : activeProfile.destinationType === 'web_github_export'
        ? 'Confirm & Export Bundle'
        : 'Confirm & Release to Queue';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="publish-confirm-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isPublishing) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-xl border border-[#293B57] bg-[#121C2E] shadow-2xl shadow-black/60">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#223149] px-6 py-5 shrink-0">
          <div>
            <h2
              id="publish-confirm-title"
              className="font-serif text-xl font-semibold text-[#F4F1EA]"
            >
              {modalTitle}
            </h2>
            <p className="mt-1 text-xs text-[#94A4BA]">
              {activeProfile.destinationType === 'whatsapp_channel'
                ? `This will immediately send the verified dispatch to ${activeProfile.name} subscribers via Whapi.Cloud.`
                : activeProfile.destinationType === 'web_github_export'
                  ? `This will validate and export a Markdown + JSON release bundle for ${activeProfile.name}.`
                  : `This will validate and commit this dispatch to the ${activeProfile.name} editorial release queue.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isPublishing}
            aria-label="Close confirmation dialog"
            className="rounded-lg p-1.5 text-[#94A4BA] transition-colors hover:bg-[#1B2940] hover:text-[#F4F1EA] disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {/* Required Confirmation Metadata Summary */}
          <dl className="grid grid-cols-1 gap-3 border-b border-[#223149] pb-4 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-[#8696AE]">Selected Channel</dt>
              <dd className="mt-1 font-semibold text-[#F4F1EA]">
                {activeProfile.name}
              </dd>
            </div>
            <div>
              <dt className="text-[#8696AE]">Publication Type</dt>
              <dd className="mt-1 font-semibold text-amber-200">
                {pubMeta.label}
              </dd>
            </div>
            <div>
              <dt className="text-[#8696AE]">Scheduled Slot</dt>
              <dd className="mt-1 font-semibold text-[#F4F1EA]">
                <span className="font-mono text-amber-300 tabular-nums">{slot.time}</span>
                <span aria-hidden="true" className="mx-1.5 text-[#475569]">
                  —
                </span>
                <span>
                  {slot.emoji} {slot.label}
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-[#8696AE]">Target Destination</dt>
              <dd className="mt-1 font-mono text-[#CBD5E1] break-all">
                {activeProfile.destination || 'Not set'}
              </dd>
            </div>
          </dl>

          {/* Editorial Verification Summary */}
          <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-500/35 bg-emerald-950/30 px-4 py-2.5 text-xs">
            <span className="inline-flex items-center gap-2 font-medium text-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span>Human Verification &amp; Evidence Audit</span>
            </span>
            <span className="font-mono font-semibold text-emerald-300 tabular-nums">
              {validation.verifiedCount}/{validation.totalChecklistCount} Verified
            </span>
          </div>

          {/* Missing Credentials Notice */}
          {requiresWhapiAuth && !isConnected && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400/45 bg-amber-950/35 px-4 py-3 text-xs text-amber-100"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                <span>
                  Whapi.Cloud API token is missing for {activeProfile.name}. Add credentials in Channel Settings before publishing.
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-bold text-[#0B1220] hover:bg-amber-400 whitespace-nowrap shrink-0"
              >
                <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Open Settings</span>
              </button>
            </div>
          )}

          {/* Blocking Gate Errors if any */}
          {!validation.valid && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/45 bg-rose-950/35 px-4 py-3 text-xs text-rose-200"
            >
              <p className="font-semibold">Release blocked by Editorial Verification Gate:</p>
              <ul className="mt-1.5 space-y-1">
                {validation.errors.map((err, idx) => (
                  <li key={`${err.slice(0, 20)}-${idx}`}>• {err}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Explicit Destination Confirmation */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#263854] bg-[#0B1321] p-3 text-xs text-[#F4F1EA]">
            <input
              type="checkbox"
              checked={destinationConfirmed}
              onChange={(e) => onDestinationConfirmedChange(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#475569] bg-[#0B1220] accent-emerald-500"
            />
            <span className="leading-snug">
              I confirm dispatching this <strong>{pubMeta.label}</strong> to{' '}
              <strong className="text-amber-200">{activeProfile.name}</strong> (
              <span className="font-mono text-[#CBD5E1]">{activeProfile.destination}</span>).
            </span>
          </label>

          {/* Final Draft Preview */}
          <div>
            <p className="mb-2 text-xs font-semibold text-[#A7B6CB]">
              Final Draft Preview ({postText.length.toLocaleString()} chars)
            </p>
            <div className="whatsapp-wallpaper max-h-[260px] overflow-y-auto rounded-xl border border-[#24354F] p-4">
              <div className="rounded-xl rounded-tl-sm bg-[#1F2C34] px-4 py-3 text-[13.5px] text-[#E9EDEF]">
                {renderWhatsAppBody(postText)}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#223149] px-6 py-4 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isPublishing}
            className="inline-flex min-h-[42px] items-center justify-center rounded-lg border border-[#2C3F5E] px-4 py-2 text-sm font-medium text-[#CBD5E1] transition-colors hover:bg-[#1A2840] hover:text-[#F4F1EA] disabled:opacity-40 whitespace-nowrap"
          >
            Back to Edit
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={!canConfirm}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-emerald-500 px-5 py-2 text-sm font-bold text-[#051B11] transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
          >
            {isPublishing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Processing…</span>
              </>
            ) : (
              <>
                {activeProfile.destinationType === 'web_github_export' ? (
                  <Download className="h-4 w-4" aria-hidden="true" />
                ) : activeProfile.destinationType === 'editorial_queue' ? (
                  <Archive className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{confirmButtonText}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
