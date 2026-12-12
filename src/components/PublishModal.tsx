import { useEffect } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Loader2,
  Send,
  Settings2,
  X,
} from 'lucide-react';
import {
  getSlotById,
  type SlotId,
  type VerificationStatus,
} from '../types/editorial';
import { renderWhatsAppBody } from '../utils/whatsappFormat';

interface PublishModalProps {
  isOpen: boolean;
  postText: string;
  slotId: SlotId;
  channelId: string;
  isConnected: boolean;
  verificationStatus: VerificationStatus;
  uncheckedFactsCount: number;
  totalFactsCount: number;
  isPublishing: boolean;
  onConfirm: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

export function PublishModal({
  isOpen,
  postText,
  slotId,
  channelId,
  isConnected,
  verificationStatus,
  uncheckedFactsCount,
  totalFactsCount,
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

  const slot = getSlotById(slotId);
  const showEditorialCaution =
    verificationStatus !== 'pass' || uncheckedFactsCount > 0;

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
              Confirm Live Channel Broadcast
            </h2>
            <p className="mt-1 text-xs text-[#94A4BA]">
              This will immediately send the message below to all Kuvheneka subscribers via Whapi.Cloud.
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
          {/* Metadata Summary */}
          <dl className="grid grid-cols-1 gap-3 border-b border-[#223149] pb-4 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-[#8696AE]">Target Time Slot</dt>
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
              <dt className="text-[#8696AE]">Destination Channel</dt>
              <dd className="mt-1 font-mono text-[#CBD5E1] break-all">
                {channelId || 'Not set'}
              </dd>
            </div>
          </dl>

          {/* Missing Credentials Notice */}
          {!isConnected && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400/45 bg-amber-950/35 px-4 py-3 text-xs text-amber-100"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                <span>
                  Your Whapi.Cloud API token is not saved yet. Add your credentials in Channel Settings before publishing.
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

          {/* Editorial Caution Notice */}
          {showEditorialCaution && (
            <div
              className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 text-xs leading-relaxed ${
                verificationStatus === 'missing_info'
                  ? 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                  : 'border-amber-500/40 bg-amber-950/30 text-amber-200'
              }`}
            >
              {verificationStatus === 'missing_info' ? (
                <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
              )}
              <div>
                <p className="font-semibold">
                  Pre-flight check reminder
                </p>
                <p className="mt-0.5 opacity-90">
                  {verificationStatus === 'missing_info' &&
                    'Audit status is Missing Info — confirm required details are included. '}
                  {verificationStatus === 'warning' &&
                    'Audit status has Warnings — double-check tone and attribution. '}
                  {uncheckedFactsCount > 0 &&
                    `${uncheckedFactsCount} of ${totalFactsCount} fact-check checklist items are still unchecked.`}
                </p>
              </div>
            </div>
          )}

          {/* Final Post Text Preview */}
          <div>
            <p className="mb-2 text-xs font-semibold text-[#A7B6CB]">
              Final Post Text ({postText.length.toLocaleString()} chars)
            </p>
            <div className="whatsapp-wallpaper max-h-[300px] overflow-y-auto rounded-xl border border-[#24354F] p-4">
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
            disabled={!isConnected || isPublishing || !postText.trim()}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-emerald-500 px-5 py-2 text-sm font-bold text-[#051B11] transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            {isPublishing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Publishing…</span>
              </>
            ) : (
              <>
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>Confirm &amp; Publish Live</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
