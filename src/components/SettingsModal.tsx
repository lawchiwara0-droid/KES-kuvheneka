import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck, Trash2, X } from 'lucide-react';
import { DEFAULT_CHANNEL_ID, type WhapiSettings } from '../types/editorial';

interface SettingsModalProps {
  isOpen: boolean;
  initialSettings: WhapiSettings;
  onSave: (settings: WhapiSettings) => void;
  onClear: () => void;
  onClose: () => void;
}

export function SettingsModal({
  isOpen,
  initialSettings,
  onSave,
  onClear,
  onClose,
}: SettingsModalProps) {
  const [apiToken, setApiToken] = useState(initialSettings.apiToken);
  const [channelId, setChannelId] = useState(
    initialSettings.channelId || DEFAULT_CHANNEL_ID,
  );
  const [showToken, setShowToken] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setApiToken(initialSettings.apiToken);
      setChannelId(initialSettings.channelId || DEFAULT_CHANNEL_ID);
      setShowToken(false);
      setFormError(null);
    }
  }, [isOpen, initialSettings]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedToken = apiToken.trim();
    const trimmedChannel = channelId.trim();

    if (!trimmedChannel) {
      setFormError('WhatsApp Channel ID is required.');
      return;
    }
    if (!/^[A-Za-z0-9._+-]+(@(newsletter|s\.whatsapp\.net|g\.us))?$/.test(trimmedChannel)) {
      setFormError(
        'Enter a valid Channel ID (for example: 120363414159718273@newsletter).',
      );
      return;
    }
    if (!trimmedToken) {
      setFormError('Enter your Whapi.Cloud API Token to connect.');
      return;
    }

    onSave({
      apiToken: trimmedToken,
      channelId: trimmedChannel,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="channel-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-xl border border-[#293B57] bg-[#121C2E] shadow-2xl shadow-black/60">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#223149] px-6 py-5">
          <div>
            <h2
              id="channel-settings-title"
              className="font-serif text-xl font-semibold text-[#F4F1EA]"
            >
              Channel Settings
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#94A4BA]">
              Connect Whapi.Cloud to publish verified posts straight to the Kuvheneka WhatsApp Channel.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close channel settings"
            className="rounded-lg p-1.5 text-[#94A4BA] transition-colors hover:bg-[#1B2940] hover:text-[#F4F1EA]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-5 px-6 py-5">
          {/* Whapi API Token */}
          <div>
            <label
              htmlFor="whapi-token-input"
              className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-[#F4F1EA]"
            >
              <KeyRound className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <span>Whapi API Token</span>
            </label>
            <div className="relative">
              <input
                id="whapi-token-input"
                type={showToken ? 'text' : 'password'}
                value={apiToken}
                onChange={(e) => {
                  setApiToken(e.target.value);
                  setFormError(null);
                }}
                placeholder="Paste your Whapi.Cloud Bearer token"
                autoComplete="off"
                spellCheck={false}
                className="min-h-[44px] w-full rounded-lg border border-[#263854] bg-[#0B1220] py-2.5 pl-3.5 pr-11 font-mono text-sm text-[#F4F1EA] placeholder:font-sans placeholder:text-[#586A85] focus:border-amber-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowToken((prev) => !prev)}
                aria-label={showToken ? 'Hide API token' : 'Show API token'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[#8E9EB5] transition-colors hover:text-[#F4F1EA]"
              >
                {showToken ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {/* WhatsApp Channel ID */}
          <div>
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <label
                htmlFor="whatsapp-channel-id-input"
                className="text-sm font-semibold text-[#F4F1EA]"
              >
                WhatsApp Channel ID
              </label>
              {channelId !== DEFAULT_CHANNEL_ID && (
                <button
                  type="button"
                  onClick={() => setChannelId(DEFAULT_CHANNEL_ID)}
                  className="text-xs font-medium text-amber-300 hover:text-amber-200"
                >
                  Restore default
                </button>
              )}
            </div>
            <input
              id="whatsapp-channel-id-input"
              type="text"
              value={channelId}
              onChange={(e) => {
                setChannelId(e.target.value);
                setFormError(null);
              }}
              placeholder={DEFAULT_CHANNEL_ID}
              spellCheck={false}
              className="min-h-[44px] w-full rounded-lg border border-[#263854] bg-[#0B1220] px-3.5 py-2.5 font-mono text-sm text-[#F4F1EA] placeholder:text-[#586A85] focus:border-amber-400 focus:outline-none"
            />
            <p className="mt-1.5 text-xs text-[#7F90A8]">
              Pre-filled with Kuvheneka&apos;s newsletter identifier.
            </p>
          </div>

          {/* Security & AI Agent Note */}
          <div className="space-y-2 rounded-lg border border-[#223149] bg-[#0D1626] px-3.5 py-3 text-xs leading-relaxed text-[#94A4BA]">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>
                Whapi credentials are saved only in this browser&apos;s{' '}
                <span className="font-mono text-[#CBD5E1]">localStorage</span> and never hardcoded. Requests go directly to{' '}
                <span className="font-mono text-[#CBD5E1]">gate.whapi.cloud/messages/text</span>.
              </span>
            </div>
            <p className="border-t border-[#1D2B42] pt-2 text-[11.5px] text-[#8395AE]">
              The Gemini Flash Editorial Agent runs via a server-side proxy using{' '}
              <span className="font-mono text-[#CBD5E1]">GEMINI_API_KEY</span> from{' '}
              <strong className="font-semibold text-[#CBD5E1]">Settings &gt; Secrets</strong>—keeping keys out of client code and public repositories, with offline rule-based checks when disconnected.
            </p>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-rose-200"
            >
              {formError}
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#223149] pt-4">
            {initialSettings.apiToken ? (
              <button
                type="button"
                onClick={onClear}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-950/50 hover:text-rose-200 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Disconnect</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[42px] items-center justify-center rounded-lg border border-[#2C3F5E] bg-transparent px-4 py-2 text-sm font-medium text-[#CBD5E1] transition-colors hover:bg-[#1A2840] hover:text-[#F4F1EA] whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex min-h-[42px] items-center justify-center rounded-lg bg-amber-500 px-5 py-2 text-sm font-bold text-[#0B1220] transition-colors hover:bg-amber-400 whitespace-nowrap"
              >
                Save Settings
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
