import { useState } from 'react';
import { CheckCircle2, AlertCircle, Settings2 } from 'lucide-react';
import type { DestinationType } from '../types/editorial';

interface HeaderProps {
  activeChannelName: string;
  destinationType: DestinationType;
  isConnected: boolean;
  onOpenSettings: () => void;
}

const KUVHENEKA_LOGO_SRC = './assets/aistudio/kuvheneka_847bc4a1.jpg';

export function Header({
  activeChannelName,
  destinationType,
  isConnected,
  onOpenSettings,
}: HeaderProps) {
  const [logoFailed, setLogoFailed] = useState(false);

  const statusText =
    destinationType === 'whatsapp_channel'
      ? isConnected
        ? 'Connected'
        : 'Not Connected'
      : destinationType === 'web_github_export'
        ? 'Export Ready'
        : 'Queue Ready';

  return (
    <header className="sticky top-0 z-30 border-b-2 border-amber-500 bg-[#14213D] shadow-md shadow-[#14213D]/20">
      <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Brand Zone: official Kuvheneka logo + editorial display title */}
        <div className="flex items-center gap-3 min-w-0">
          {!logoFailed ? (
            <img
              src={KUVHENEKA_LOGO_SRC}
              alt="Kuvheneka — Jobs, News & Notices"
              width={36}
              height={36}
              referrerPolicy="no-referrer"
              onError={() => setLogoFailed(true)}
              className="h-9 w-9 rounded-lg border border-amber-400/60 bg-white object-cover shrink-0"
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-400/40 bg-[#142034] font-serif text-base font-bold text-amber-300 shrink-0"
            >
              K
            </div>
          )}
          <div className="min-w-0">
            <p className="hidden text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-400 sm:block">Newsroom command desk</p>
            <h1 className="font-serif text-base sm:text-[1.35rem] font-semibold leading-tight tracking-[-0.015em] text-white sm:truncate sm:whitespace-nowrap">
              Kuvheneka Editorial Studio
            </h1>
          </div>
        </div>

        {/* Right Zone: Channel Settings button with live status badge */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenSettings}
            className="group inline-flex min-h-[42px] items-center gap-2.5 rounded-lg border border-white/20 bg-white/5 px-3.5 py-2 text-sm font-medium text-white transition-colors duration-150 hover:border-amber-400/70 hover:bg-white/10 whitespace-nowrap shrink-0"
            aria-label={`Channel Settings — ${activeChannelName} (${statusText})`}
          >
            <Settings2 className="h-4 w-4 text-amber-400 transition-transform duration-150 group-hover:rotate-12" />
            <span className="hidden md:inline">Channel Settings</span>
            <span className="md:hidden">Settings</span>
            <span className="hidden sm:inline text-xs text-slate-300 font-normal">
              ({activeChannelName})
            </span>
            <span className="h-4 w-px bg-white/25" aria-hidden="true" />
            {isConnected ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300 whitespace-nowrap">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                <span className="hidden sm:inline">{statusText}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 whitespace-nowrap">
                <AlertCircle className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                <span className="hidden sm:inline">{statusText}</span>
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
