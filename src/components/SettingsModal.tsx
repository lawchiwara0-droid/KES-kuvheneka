import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Clock,
  Eye,
  EyeOff,
  FileOutput,
  KeyRound,
  Layers,
  Plus,
  Radio,
  RotateCcw,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_CHANNEL_ID,
  DEFAULT_CHANNEL_PROFILES,
  KUVHENEKA_DEFAULT_SLOTS,
  type ChannelProfile,
  type ChannelSlotConfig,
  type DestinationType,
  type SlotId,
} from '../types/editorial';
import { WHATSAPP_CHANNEL_JID_PATTERN } from '../shared/publishValidation';

interface SettingsModalProps {
  isOpen: boolean;
  profiles: ChannelProfile[];
  activeProfileId: string;
  geminiApiKey: string;
  onSaveProfiles: (
    profiles: ChannelProfile[],
    nextActiveProfileId: string,
    nextGeminiApiKey: string,
  ) => void;
  onClose: () => void;
}

const DESTINATION_OPTIONS: Array<{
  id: DestinationType;
  label: string;
  hint: string;
}> = [
  {
    id: 'whatsapp_channel',
    label: 'WhatsApp Channel (Whapi.Cloud)',
    hint: 'Requires an authorized @newsletter JID and per-profile Whapi API token.',
  },
  {
    id: 'web_github_export',
    label: 'Web / GitHub Portfolio Export',
    hint: 'Validates checklist & sign-off via server gate, then exports Markdown/JSON bundle.',
  },
  {
    id: 'editorial_queue',
    label: 'Editorial Draft Release Queue',
    hint: 'Validates checklist & sign-off via server gate, then saves to the verified channel queue.',
  },
];

function cloneProfiles(list: ChannelProfile[]): ChannelProfile[] {
  return list.map((p) => ({
    ...p,
    slots: p.slots.map((s) => ({ ...s })),
  }));
}

function parseTimeToMinutes(timeStr: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return hh * 60 + mm;
}

export function SettingsModal({
  isOpen,
  profiles,
  activeProfileId,
  geminiApiKey,
  onSaveProfiles,
  onClose,
}: SettingsModalProps) {
  const [draftProfiles, setDraftProfiles] = useState<ChannelProfile[]>(() =>
    cloneProfiles(profiles),
  );
  const [selectedId, setSelectedId] = useState<string>(activeProfileId);
  const [nextActiveId, setNextActiveId] = useState<string>(activeProfileId);
  const [draftGeminiKey, setDraftGeminiKey] = useState<string>(geminiApiKey);
  const [showToken, setShowToken] = useState(false);
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDraftProfiles(cloneProfiles(profiles));
      setSelectedId(activeProfileId);
      setNextActiveId(activeProfileId);
      setDraftGeminiKey(geminiApiKey);
      setShowToken(false);
      setShowGeminiKey(false);
      setFormError(null);
    }
  }, [isOpen, profiles, activeProfileId, geminiApiKey]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const selectedProfile =
    draftProfiles.find((p) => p.id === selectedId) ?? draftProfiles[0];

  const updateSelectedProfile = (
    updater: (prev: ChannelProfile) => ChannelProfile,
  ) => {
    setFormError(null);
    setDraftProfiles((prevList) =>
      prevList.map((item) =>
        item.id === selectedProfile.id ? updater(item) : item,
      ),
    );
  };

  const updateSelectedSlot = (
    slotId: SlotId,
    patch: Partial<Pick<ChannelSlotConfig, 'time' | 'label'>>,
  ) => {
    updateSelectedProfile((prev) => ({
      ...prev,
      slots: prev.slots.map((slot) => {
        if (slot.id !== slotId) return slot;
        const nextTime = patch.time !== undefined ? patch.time : slot.time;
        const nextMinutes =
          parseTimeToMinutes(nextTime) ?? slot.minutesFromMidnight;
        const nextLabel = patch.label !== undefined ? patch.label : slot.label;
        return {
          ...slot,
          time: nextTime,
          minutesFromMidnight: nextMinutes,
          label: nextLabel,
          shortLabel: nextLabel,
        };
      }),
    }));
  };

  const handleAddProfile = () => {
    const newIndex = draftProfiles.length + 1;
    const slug = `channel-${Date.now().toString(36)}`;
    const newProfile: ChannelProfile = {
      id: slug,
      name: `Editorial Channel ${newIndex}`,
      tagline: 'Independent editorial dispatch & community noticeboard.',
      destinationType: 'editorial_queue',
      destination: `${slug}/release-queue`,
      whapiToken: '',
      footerSignature: [
        '━━━━━━━━━━━━━━',
        `*EDITORIAL CHANNEL ${newIndex}*`,
        '_Verified community & public-interest reporting._',
      ].join('\n'),
      slots: KUVHENEKA_DEFAULT_SLOTS.map((s) => ({ ...s })),
      isDefault: false,
      isBuiltIn: false,
    };
    setDraftProfiles((prev) => [...prev, newProfile]);
    setSelectedId(slug);
    setShowToken(false);
    setFormError(null);
  };

  const handleDeleteSelectedProfile = () => {
    if (!selectedProfile || selectedProfile.isBuiltIn || draftProfiles.length <= 1) {
      return;
    }
    const remaining = draftProfiles.filter((p) => p.id !== selectedProfile.id);
    if (selectedProfile.isDefault && remaining.length > 0) {
      remaining[0] = { ...remaining[0], isDefault: true };
    }
    const fallbackId =
      nextActiveId === selectedProfile.id
        ? (remaining.find((p) => p.isDefault)?.id ?? remaining[0].id)
        : nextActiveId;
    setDraftProfiles(remaining);
    setSelectedId(remaining[0].id);
    setNextActiveId(fallbackId);
    setFormError(null);
  };

  const handleSetDefaultProfile = (targetId: string) => {
    setDraftProfiles((prev) =>
      prev.map((p) => ({
        ...p,
        isDefault: p.id === targetId,
      })),
    );
  };

  const handleRestoreSelectedBuiltIn = () => {
    const builtIn = DEFAULT_CHANNEL_PROFILES.find(
      (d) => d.id === selectedProfile.id,
    );
    if (!builtIn) return;
    updateSelectedProfile((prev) => ({
      ...builtIn,
      whapiToken: prev.whapiToken,
      isDefault: prev.isDefault,
      slots: builtIn.slots.map((s) => ({ ...s })),
    }));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();

    for (const profile of draftProfiles) {
      if (!profile.name.trim()) {
        setSelectedId(profile.id);
        setFormError('Every channel profile must have a Channel Name.');
        return;
      }
      if (!profile.destination.trim()) {
        setSelectedId(profile.id);
        setFormError(`Destination is required for "${profile.name}".`);
        return;
      }
      if (
        profile.destinationType === 'whatsapp_channel' &&
        !WHATSAPP_CHANNEL_JID_PATTERN.test(profile.destination.trim())
      ) {
        setSelectedId(profile.id);
        setFormError(
          `Profile "${profile.name}" uses WhatsApp Channel delivery and must have a valid @newsletter Channel JID (e.g. ${DEFAULT_CHANNEL_ID}). Individual @s.whatsapp.net and @g.us group JIDs are blocked.`,
        );
        return;
      }
      for (const slot of profile.slots) {
        if (parseTimeToMinutes(slot.time) === null) {
          setSelectedId(profile.id);
          setFormError(
            `Invalid time "${slot.time}" on "${profile.name}". Use 24-hour HH:MM format.`,
          );
          return;
        }
        if (!slot.label.trim()) {
          setSelectedId(profile.id);
          setFormError(`Slot label cannot be empty on "${profile.name}".`);
          return;
        }
      }
    }

    const cleaned: ChannelProfile[] = draftProfiles.map((p) => ({
      ...p,
      name: p.name.trim(),
      tagline: p.tagline.trim(),
      destination: p.destination.trim(),
      whapiToken: p.whapiToken.trim(),
      footerSignature: p.footerSignature.trim(),
      slots: p.slots.map((s) => {
        const trimmedTime = s.time.trim();
        const trimmedLabel = s.label.trim();
        return {
          ...s,
          time: trimmedTime,
          minutesFromMidnight: parseTimeToMinutes(trimmedTime) ?? s.minutesFromMidnight,
          label: trimmedLabel,
          shortLabel: trimmedLabel,
        };
      }),
    }));

    const resolvedActiveId = cleaned.some((p) => p.id === nextActiveId)
      ? nextActiveId
      : (cleaned.find((p) => p.isDefault)?.id ?? cleaned[0].id);

    onSaveProfiles(cleaned, resolvedActiveId, draftGeminiKey.trim());
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="channel-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-xl border border-[#293B57] bg-[#121C2E] shadow-2xl shadow-black/60">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#223149] px-6 py-4 shrink-0">
          <div>
            <h2
              id="channel-settings-title"
              className="font-serif text-xl font-semibold text-[#F4F1EA]"
            >
              Multi-Channel Profile Manager
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#94A4BA]">
              Configure independent destinations, schedules, credentials, and footers. Editing one channel never overwrites another.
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

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="grid flex-1 grid-cols-1 overflow-y-auto md:grid-cols-12">
            {/* Left Profile List */}
            <aside className="border-b border-[#223149] bg-[#0D1626] p-4 md:col-span-4 md:border-b-0 md:border-r">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#8FA1BA]">
                  Saved Profiles ({draftProfiles.length})
                </span>
                <button
                  type="button"
                  onClick={handleAddProfile}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/12 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition-colors hover:bg-amber-500/20 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Channel</span>
                </button>
              </div>

              <div className="space-y-2">
                {draftProfiles.map((profile) => {
                  const isEditingThis = profile.id === selectedProfile.id;
                  const isWorkspaceActive = profile.id === nextActiveId;
                  const isWhapiReady =
                    profile.destinationType === 'whatsapp_channel'
                      ? Boolean(profile.whapiToken.trim() && WHATSAPP_CHANNEL_JID_PATTERN.test(profile.destination.trim()))
                      : Boolean(profile.destination.trim());
                  return (
                    <button
                      key={profile.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(profile.id);
                        setShowToken(false);
                        setFormError(null);
                      }}
                      className={`w-full rounded-lg border px-3.5 py-3 text-left transition-colors ${
                        isEditingThis
                          ? 'border-amber-400/70 bg-[#17253C]'
                          : 'border-[#21314B] bg-[#0B1220] hover:border-[#344B70]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-serif text-sm font-semibold text-[#F4F1EA] truncate">
                          {profile.name || 'Untitled Channel'}
                        </span>
                        {profile.isDefault && (
                          <Star
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400"
                            aria-label="Default startup channel"
                          />
                        )}
                      </div>
                      <p className="mt-1 truncate font-mono text-[11px] text-[#8EA0B8]">
                        {profile.destinationType === 'whatsapp_channel'
                          ? 'WhatsApp'
                          : profile.destinationType === 'web_github_export'
                            ? 'Web/GitHub Export'
                            : 'Editorial Queue'}{' '}
                        · {isWhapiReady ? 'Ready' : 'Needs token'}
                      </p>
                      {isWorkspaceActive && (
                        <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                          <Check className="h-3 w-3" aria-hidden="true" />
                          <span>Active in Workspace</span>
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 space-y-2 rounded-lg border border-[#1E2D45] bg-[#0B1220] p-3 text-[11.5px] leading-relaxed text-[#8899B1]">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                  <span>
                    Profiles and Whapi tokens stay isolated in your browser&apos;s{' '}
                    <span className="font-mono text-[#CBD5E1]">localStorage</span>.
                  </span>
                </div>
                <p className="border-t border-[#1A273D] pt-2 text-[11px] text-[#7B8CA6]">
                  Gemini screening runs server-side via{' '}
                  <span className="font-mono text-[#CBD5E1]">GEMINI_API_KEY</span> in{' '}
                  <strong className="text-[#CBD5E1]">Settings &gt; Secrets</strong>.
                </p>
              </div>
            </aside>

            {/* Right Selected Profile Editor */}
            <div className="space-y-5 p-5 sm:p-6 md:col-span-8">
              {/* Top Profile Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#223149] pb-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setNextActiveId(selectedProfile.id)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      nextActiveId === selectedProfile.id
                        ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                        : 'border-[#2E4262] bg-[#0D1626] text-[#CBD5E1] hover:border-amber-400/50'
                    }`}
                  >
                    <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {nextActiveId === selectedProfile.id
                        ? 'Active Channel'
                        : 'Use as Active Channel'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSetDefaultProfile(selectedProfile.id)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      selectedProfile.isDefault
                        ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                        : 'border-[#2E4262] bg-[#0D1626] text-[#CBD5E1] hover:border-amber-400/50'
                    }`}
                  >
                    <Star
                      className={`h-3.5 w-3.5 ${selectedProfile.isDefault ? 'fill-amber-400 text-amber-400' : ''}`}
                      aria-hidden="true"
                    />
                    <span>
                      {selectedProfile.isDefault ? 'Default Profile' : 'Set as Default'}
                    </span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {selectedProfile.isBuiltIn && (
                    <button
                      type="button"
                      onClick={handleRestoreSelectedBuiltIn}
                      className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#97A8BF] hover:bg-[#1A2840] hover:text-[#F4F1EA] whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reset Defaults</span>
                    </button>
                  )}
                  {!selectedProfile.isBuiltIn && draftProfiles.length > 1 && (
                    <button
                      type="button"
                      onClick={handleDeleteSelectedProfile}
                      className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-950/50 hover:text-rose-200 whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Name & Tagline */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="profile-name-input"
                    className="mb-1.5 block text-xs font-semibold text-[#F4F1EA]"
                  >
                    Channel Name
                  </label>
                  <input
                    id="profile-name-input"
                    type="text"
                    value={selectedProfile.name}
                    onChange={(e) =>
                      updateSelectedProfile((prev) => ({
                        ...prev,
                        name: e.target.value,
                      }))
                    }
                    placeholder="e.g. Kuvheneka or Lowveld Checkpoint"
                    className="min-h-[42px] w-full rounded-lg border border-[#263854] bg-[#0B1220] px-3.5 py-2 text-sm text-[#F4F1EA] focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="profile-tagline-input"
                    className="mb-1.5 block text-xs font-semibold text-[#F4F1EA]"
                  >
                    Editorial Tagline
                  </label>
                  <input
                    id="profile-tagline-input"
                    type="text"
                    value={selectedProfile.tagline}
                    onChange={(e) =>
                      updateSelectedProfile((prev) => ({
                        ...prev,
                        tagline: e.target.value,
                      }))
                    }
                    placeholder="Short editorial identity line"
                    className="min-h-[42px] w-full rounded-lg border border-[#263854] bg-[#0B1220] px-3.5 py-2 text-sm text-[#F4F1EA] focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>

              {/* Destination Type & Target */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="profile-destination-type"
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#F4F1EA]"
                  >
                    <Layers className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                    <span>Destination Type</span>
                  </label>
                  <select
                    id="profile-destination-type"
                    value={selectedProfile.destinationType}
                    onChange={(e) => {
                      const nextType = e.target.value as DestinationType;
                      updateSelectedProfile((prev) => ({
                        ...prev,
                        destinationType: nextType,
                        destination:
                          nextType === 'whatsapp_channel' &&
                          !WHATSAPP_CHANNEL_JID_PATTERN.test(prev.destination)
                            ? prev.id === 'kuvheneka'
                              ? DEFAULT_CHANNEL_ID
                              : ''
                            : prev.destination,
                      }));
                    }}
                    className="min-h-[42px] w-full rounded-lg border border-[#263854] bg-[#0B1220] px-3 py-2 text-sm text-[#F4F1EA] focus:border-amber-400 focus:outline-none"
                  >
                    {DESTINATION_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id} className="bg-[#0B1220]">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1.5 text-[11px] text-[#7E90A8]">
                    {DESTINATION_OPTIONS.find((o) => o.id === selectedProfile.destinationType)?.hint}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="profile-destination-value"
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#F4F1EA]"
                  >
                    <FileOutput className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                    <span>
                      {selectedProfile.destinationType === 'whatsapp_channel'
                        ? 'WhatsApp Channel ID (@newsletter)'
                        : selectedProfile.destinationType === 'web_github_export'
                          ? 'Export Target / Repository Path'
                          : 'Editorial Queue Identifier'}
                    </span>
                  </label>
                  <input
                    id="profile-destination-value"
                    type="text"
                    value={selectedProfile.destination}
                    onChange={(e) =>
                      updateSelectedProfile((prev) => ({
                        ...prev,
                        destination: e.target.value,
                      }))
                    }
                    placeholder={
                      selectedProfile.destinationType === 'whatsapp_channel'
                        ? DEFAULT_CHANNEL_ID
                        : 'lowveld-checkpoint/release-queue'
                    }
                    spellCheck={false}
                    className="min-h-[42px] w-full rounded-lg border border-[#263854] bg-[#0B1220] px-3.5 py-2 font-mono text-sm text-[#F4F1EA] placeholder:text-[#586A85] focus:border-amber-400 focus:outline-none"
                  />
                  {selectedProfile.destinationType === 'whatsapp_channel' && (
                    <p className="mt-1.5 text-[11px] text-[#7E90A8]">
                      Restricted to <span className="font-mono text-[#CBD5E1]">@newsletter</span>{' '}
                      channel JIDs. Direct user or group JIDs are blocked.
                    </p>
                  )}
                </div>
              </div>

              {/* Per-profile Whapi API Token (when destinationType === 'whatsapp_channel') */}
              {selectedProfile.destinationType === 'whatsapp_channel' && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="whapi-token-input"
                      className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F1EA]"
                    >
                      <KeyRound className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                      <span>Whapi API Token ({selectedProfile.name})</span>
                    </label>
                    {selectedProfile.whapiToken && (
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedProfile((prev) => ({ ...prev, whapiToken: '' }))
                        }
                        className="text-[11px] font-medium text-rose-300 hover:text-rose-200"
                      >
                        Clear token
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="whapi-token-input"
                      type={showToken ? 'text' : 'password'}
                      value={selectedProfile.whapiToken}
                      onChange={(e) =>
                        updateSelectedProfile((prev) => ({
                          ...prev,
                          whapiToken: e.target.value,
                        }))
                      }
                      placeholder={`Paste Whapi.Cloud token for ${selectedProfile.name}`}
                      autoComplete="off"
                      spellCheck={false}
                      className="min-h-[42px] w-full rounded-lg border border-[#263854] bg-[#0B1220] py-2 pl-3.5 pr-11 font-mono text-sm text-[#F4F1EA] placeholder:font-sans placeholder:text-[#586A85] focus:border-amber-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowToken((prev) => !prev)}
                      aria-label={showToken ? 'Hide API token' : 'Show API token'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[#8E9EB5] transition-colors hover:text-[#F4F1EA]"
                    >
                      {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              {/* Independent 4 Schedule Slots */}
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#F4F1EA]">
                  <Clock className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span>Independent CAT Broadcast Schedule ({selectedProfile.name})</span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {selectedProfile.slots.map((slot) => (
                    <div
                      key={slot.id}
                      className="flex items-center gap-2 rounded-lg border border-[#223149] bg-[#0B1220] p-2"
                    >
                      <span aria-hidden="true" className="pl-1 text-sm">
                        {slot.emoji}
                      </span>
                      <input
                        type="text"
                        aria-label={`${slot.id} slot time`}
                        value={slot.time}
                        onChange={(e) =>
                          updateSelectedSlot(slot.id, { time: e.target.value })
                        }
                        maxLength={5}
                        placeholder="07:30"
                        className="w-16 rounded border border-[#283B59] bg-[#121C2E] px-2 py-1 text-center font-mono text-xs text-amber-300 focus:border-amber-400 focus:outline-none"
                      />
                      <input
                        type="text"
                        aria-label={`${slot.id} slot label`}
                        value={slot.label}
                        onChange={(e) =>
                          updateSelectedSlot(slot.id, { label: e.target.value })
                        }
                        className="min-w-0 flex-1 rounded border border-[#283B59] bg-[#121C2E] px-2.5 py-1 text-xs text-[#F4F1EA] focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Channel Signature Footer */}
              <div>
                <label
                  htmlFor="profile-footer-signature"
                  className="mb-1.5 block text-xs font-semibold text-[#F4F1EA]"
                >
                  Channel Signature Footer ({selectedProfile.name})
                </label>
                <textarea
                  id="profile-footer-signature"
                  rows={3}
                  value={selectedProfile.footerSignature}
                  onChange={(e) =>
                    updateSelectedProfile((prev) => ({
                      ...prev,
                      footerSignature: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-[#263854] bg-[#0B1220] px-3.5 py-2.5 font-mono text-xs leading-relaxed text-[#F4F1EA] focus:border-amber-400 focus:outline-none"
                />
              </div>

              {/* Optional Browser-Local Gemini Key for Static Hosting (GitHub Pages) */}
              <div className="rounded-lg border border-[#223149] bg-[#0D1626] p-4">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="gemini-static-key-input"
                    className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F1EA]"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                    <span>Gemini API Key (Optional for Static/Offline Hosting)</span>
                  </label>
                  {draftGeminiKey && (
                    <button
                      type="button"
                      onClick={() => setDraftGeminiKey('')}
                      className="text-[11px] font-medium text-rose-300 hover:text-rose-200"
                    >
                      Clear key
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="gemini-static-key-input"
                    type={showGeminiKey ? 'text' : 'password'}
                    value={draftGeminiKey}
                    onChange={(e) => setDraftGeminiKey(e.target.value)}
                    placeholder="AIza... (only needed on static hosts like GitHub Pages)"
                    autoComplete="off"
                    spellCheck={false}
                    className="min-h-[42px] w-full rounded-lg border border-[#263854] bg-[#0B1220] py-2 pl-3.5 pr-11 font-mono text-sm text-[#F4F1EA] placeholder:font-sans placeholder:text-[#586A85] focus:border-sky-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowGeminiKey((prev) => !prev)}
                    aria-label={showGeminiKey ? 'Hide Gemini API key' : 'Show Gemini API key'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[#8E9EB5] transition-colors hover:text-[#F4F1EA]"
                  >
                    {showGeminiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-[#8899B1]">
                  Stored strictly in this browser&apos;s{' '}
                  <span className="font-mono text-[#CBD5E1]">localStorage</span> and never hardcoded. Used only if the{' '}
                  <span className="font-mono text-[#CBD5E1]">/api/screen</span> backend is unavailable (such as on GitHub Pages); otherwise, the server uses{' '}
                  <span className="font-mono text-[#CBD5E1]">GEMINI_API_KEY</span> from Settings &gt; Secrets. If left blank on static hosting, the built-in offline Zimbabwe scam-screening engine runs automatically. Note: browser-stored keys are accessible to scripts running on your browser origin.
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
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#223149] bg-[#10192A] px-6 py-4 shrink-0">
            <p className="text-[11px] text-[#7E90A8]">
              Changes apply to all profiles after clicking Save Profiles.
            </p>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-[#2C3F5E] bg-transparent px-4 py-2 text-sm font-medium text-[#CBD5E1] transition-colors hover:bg-[#1A2840] hover:text-[#F4F1EA] whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-amber-500 px-5 py-2 text-sm font-bold text-[#0B1220] transition-colors hover:bg-amber-400 whitespace-nowrap"
              >
                Save Profiles
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
