import {
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Info,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import {
  getPublicationTypeById,
  getSlotById,
  type ChannelSlotConfig,
  type EditorSignOff,
  type FactCategory,
  type HumanChecklistEntry,
  type PublicationTypeId,
  type ScamRiskScore,
  type SlotId,
  type VerificationResult,
  type VerificationStatus,
} from '../types/editorial';
import { isChecklistEntryVerified } from '../shared/publishValidation';

interface VerificationCardProps {
  result: VerificationResult;
  slots: ChannelSlotConfig[];
  currentSlotId: SlotId;
  onApplyRecommendedSlot: (slotId: SlotId) => void;
  publicationType: PublicationTypeId;
  checklistEntries: HumanChecklistEntry[];
  onUpdateChecklistEntry: (
    index: number,
    patch: Partial<Pick<HumanChecklistEntry, 'checked' | 'evidenceNote'>>,
  ) => void;
  editorSignOff: EditorSignOff;
  onUpdateEditorSignOff: (patch: Partial<EditorSignOff>) => void;
}

const STATUS_STYLE: Record<
  VerificationStatus,
  {
    label: string;
    container: string;
    headerText: string;
    divider: string;
    icon: typeof CheckCircle2;
    iconColor: string;
  }
> = {
  pass: {
    label: 'Screening Clear (Verify Source)',
    container: 'border-emerald-500/35 bg-emerald-950/25',
    headerText: 'text-emerald-200',
    divider: 'border-emerald-500/20',
    icon: CheckCircle2,
    iconColor: 'text-emerald-400',
  },
  warning: {
    label: 'Screening Warnings (Review Required)',
    container: 'border-amber-500/40 bg-amber-950/25',
    headerText: 'text-amber-200',
    divider: 'border-amber-500/20',
    icon: AlertTriangle,
    iconColor: 'text-amber-400',
  },
  missing_info: {
    label: 'Incomplete Details (Review Required)',
    container: 'border-rose-500/40 bg-rose-950/25',
    headerText: 'text-rose-200',
    divider: 'border-rose-500/20',
    icon: AlertOctagon,
    iconColor: 'text-rose-400',
  },
};

const SCAM_RISK_STYLE: Record<
  ScamRiskScore,
  {
    label: string;
    textClass: string;
    icon: typeof ShieldCheck;
    iconColor: string;
  }
> = {
  low_risk: {
    label: 'Automated Screening: No Scam Flags Detected (Verify Primary Source)',
    textClass: 'text-emerald-300',
    icon: ShieldCheck,
    iconColor: 'text-emerald-400',
  },
  verify_source: {
    label: 'Automated Screening: Verify Primary Source',
    textClass: 'text-amber-300',
    icon: AlertTriangle,
    iconColor: 'text-amber-400',
  },
  high_scam_alert: {
    label: 'Automated Screening: High Scam Alert (Review Required)',
    textClass: 'text-rose-300',
    icon: ShieldAlert,
    iconColor: 'text-rose-400',
  },
};

const FACT_CATEGORY_LABEL: Record<FactCategory, string> = {
  date: 'Date',
  figure: 'Figure',
  name: 'Name',
  location: 'Location',
  contact: 'Contact',
  other: 'Detail',
};

export function VerificationCard({
  result,
  slots,
  currentSlotId,
  onApplyRecommendedSlot,
  publicationType,
  checklistEntries,
  onUpdateChecklistEntry,
  editorSignOff,
  onUpdateEditorSignOff,
}: VerificationCardProps) {
  const theme = STATUS_STYLE[result.status];
  const StatusIcon = theme.icon;
  const riskTheme = SCAM_RISK_STYLE[result.scamRiskScore] ?? SCAM_RISK_STYLE.verify_source;
  const RiskIcon = riskTheme.icon;

  const missingCount = result.requiredFieldsCheck.filter((r) => !r.present).length;
  const totalFacts = checklistEntries.length;
  const verifiedCount = checklistEntries.reduce(
    (sum, item) => sum + (isChecklistEntryVerified(item) ? 1 : 0),
    0,
  );
  const allVerified = totalFacts > 0 && verifiedCount === totalFacts;
  const recommendedSlot = getSlotById(result.recommendedSlotId, slots);
  const canApplySlot = result.recommendedSlotId && result.recommendedSlotId !== currentSlotId;
  const pubMeta = getPublicationTypeById(publicationType);

  return (
    <div
      role="region"
      aria-label={`Automated Screening: ${theme.label}`}
      className={`rounded-xl border ${theme.container}`}
    >
      {/* Automated Screening Status Header */}
      <div className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
        <StatusIcon
          className={`mt-0.5 h-5 w-5 shrink-0 ${theme.iconColor}`}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <span className={`text-sm font-bold tracking-tight ${theme.headerText}`}>
              {theme.label}
            </span>
            <span aria-hidden="true" className="text-xs text-[#64748B]">
              ·
            </span>
            <span className="text-xs font-medium text-[#CBD5E1]">
              {pubMeta.label}
            </span>
            {result.engineMode === 'offline' && (
              <>
                <span aria-hidden="true" className="text-xs text-[#64748B]">
                  ·
                </span>
                <span className="text-xs font-mono text-amber-300">Offline Rule Screening</span>
              </>
            )}
            {result.engineMode === 'browser_gemini' && (
              <>
                <span aria-hidden="true" className="text-xs text-[#64748B]">
                  ·
                </span>
                <span className="text-xs font-mono text-sky-300">Browser Gemini (Static Host)</span>
              </>
            )}
            {result.requiredFieldsCheck.length > 0 && (
              <>
                <span aria-hidden="true" className="text-xs text-[#64748B]">
                  ·
                </span>
                <span className="text-xs text-[#CBD5E1] font-mono tabular-nums">
                  {missingCount === 0
                    ? `All ${result.requiredFieldsCheck.length} fields detected`
                    : `${missingCount} of ${result.requiredFieldsCheck.length} fields missing`}
                </span>
              </>
            )}
          </div>
          <p className="mt-1 text-[13px] leading-relaxed text-[#E2E8F0]">
            {result.statusSummary}
          </p>
        </div>
      </div>

      {/* Automated Scam Screening + Recommended CAT Slot */}
      <div className={`border-t ${theme.divider} grid grid-cols-1 gap-4 px-4 py-3.5 sm:grid-cols-2 sm:px-5`}>
        <div className="min-w-0">
          <div className="flex items-start gap-2">
            <RiskIcon className={`mt-0.5 h-4 w-4 shrink-0 ${riskTheme.iconColor}`} aria-hidden="true" />
            <span className={`text-xs font-bold leading-snug ${riskTheme.textClass}`}>
              {riskTheme.label}
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[#CBD5E1]">
            {result.scamRiskReason}
          </p>
          {result.scamRedFlags.length > 0 && (
            <ul className="mt-2 space-y-1">
              {result.scamRedFlags.map((flag, idx) => (
                <li
                  key={`${flag.slice(0, 20)}-${idx}`}
                  className="flex items-start gap-1.5 text-xs leading-snug text-rose-200"
                >
                  <span aria-hidden="true" className="mt-0.5 text-rose-400">
                    •
                  </span>
                  <span>{flag}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="min-w-0 sm:border-l sm:border-white/10 sm:pl-4">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
            <span className="text-xs font-semibold text-[#B9C6D9]">
              Recommended CAT Slot:
            </span>
          </div>
          <p className="mt-1 text-xs font-bold text-amber-200 font-mono tabular-nums">
            {recommendedSlot.time} {recommendedSlot.emoji} {recommendedSlot.label}
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-[#CBD5E1]">
            {result.recommendedSlotReason}
          </p>
          {canApplySlot && (
            <button
              type="button"
              onClick={() => onApplyRecommendedSlot(result.recommendedSlotId)}
              className="mt-2 inline-flex items-center gap-1 rounded-md border border-amber-400/45 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition-colors hover:bg-amber-500/25 whitespace-nowrap"
            >
              Switch slot to {recommendedSlot.time} {recommendedSlot.shortLabel}
            </button>
          )}
        </div>
      </div>

      {/* Required Fields Check */}
      {result.requiredFieldsCheck.length > 0 && (
        <div className={`border-t ${theme.divider} px-4 py-3.5 sm:px-5`}>
          <h3 className="mb-2.5 text-xs font-semibold text-[#B9C6D9]">
            Automated Detail Screening
          </h3>
          <dl className="grid grid-cols-1 gap-x-5 gap-y-2 sm:grid-cols-2">
            {result.requiredFieldsCheck.map((item) => (
              <div key={item.field} className="flex items-start gap-2 text-[13px]">
                {item.present ? (
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                    aria-label="Detected"
                  />
                ) : (
                  <X
                    className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
                    aria-label="Missing"
                  />
                )}
                <div className="min-w-0">
                  <dt
                    className={`font-semibold leading-snug ${
                      item.present ? 'text-[#F4F1EA]' : 'text-rose-200'
                    }`}
                  >
                    {item.field}
                  </dt>
                  <dd className="text-xs leading-snug text-[#A7B5C9] break-words">
                    {item.valueOrNote}
                  </dd>
                </div>
              </div>
            ))}
          </dl>
        </div>
      )}

      {/* Screening Warnings & Flags */}
      {result.editorialFlags.length > 0 && (
        <div className={`border-t ${theme.divider} px-4 py-3.5 sm:px-5`}>
          <h3 className="mb-2 text-xs font-semibold text-[#B9C6D9]">
            Screening Warnings Requiring Human Review
          </h3>
          <ul className="space-y-2">
            {result.editorialFlags.map((flag, idx) => {
              const isCritical = flag.severity === 'critical';
              const isWarning = flag.severity === 'warning';
              return (
                <li key={`${flag.label}-${idx}`} className="flex items-start gap-2 text-[13px]">
                  {isCritical ? (
                    <AlertOctagon
                      className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
                      aria-hidden="true"
                    />
                  ) : isWarning ? (
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <Info
                      className="mt-0.5 h-4 w-4 shrink-0 text-sky-300"
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0 leading-snug">
                    <span
                      className={`font-semibold ${
                        isCritical
                          ? 'text-rose-200'
                          : isWarning
                            ? 'text-amber-200'
                            : 'text-sky-200'
                      }`}
                    >
                      {flag.label}
                    </span>
                    <span aria-hidden="true" className="mx-1.5 text-[#64748B]">
                      —
                    </span>
                    <span className="text-[#CBD5E1]">{flag.detail}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Mandatory Human Verification Checklist With Evidence Notes */}
      {totalFacts > 0 && (
        <div className={`border-t ${theme.divider} px-4 py-4 sm:px-5`}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <h3 className="text-xs font-semibold text-[#F4F1EA]">
                Human Verification Checklist (Mandatory Evidence Notes)
              </h3>
            </div>
            <span
              className={`rounded-md border px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums ${
                allVerified
                  ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-950/40 text-amber-200'
              }`}
            >
              Editorial Verification: {verifiedCount}/{totalFacts} Verified
            </span>
          </div>

          <p className="mb-3 text-[11.5px] leading-relaxed text-[#95A6BD]">
            Each item requires your manual confirmation checkbox AND an evidence/source reference note before publication is unlocked.
          </p>

          <ul className="space-y-2.5">
            {checklistEntries.map((item, idx) => {
              const itemVerified = isChecklistEntryVerified(item);
              const needsNote = item.checked && !item.evidenceNote.trim();
              return (
                <li
                  key={`${item.claim.slice(0, 24)}-${idx}`}
                  className={`rounded-lg border p-3 transition-colors ${
                    itemVerified
                      ? 'border-emerald-500/35 bg-emerald-950/20'
                      : 'border-[#253650] bg-[#0B1321]/80'
                  }`}
                >
                  <label className="flex cursor-pointer items-start gap-2.5 text-[13px]">
                    <input
                      type="checkbox"
                      checked={item.checked}
                      onChange={(e) =>
                        onUpdateChecklistEntry(idx, { checked: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#475569] bg-[#0B1220] accent-emerald-500"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span
                          className={`leading-snug ${
                            itemVerified ? 'text-emerald-100' : 'text-[#E6ECF2]'
                          }`}
                        >
                          {item.claim}
                        </span>
                        <span className="font-mono text-[10.5px] uppercase tracking-wide text-[#8FA1BA]">
                          {FACT_CATEGORY_LABEL[item.category] ?? 'Detail'}
                        </span>
                      </div>
                    </div>
                  </label>

                  <div className="mt-2 pl-6">
                    <label htmlFor={`evidence-note-${idx}`} className="sr-only">
                      Evidence or source verification note for {item.claim}
                    </label>
                    <input
                      id={`evidence-note-${idx}`}
                      type="text"
                      value={item.evidenceNote}
                      onChange={(e) =>
                        onUpdateChecklistEntry(idx, { evidenceNote: e.target.value })
                      }
                      placeholder="Enter evidence / primary source ref (e.g. Verified on econet.co.zw + HR desk call)..."
                      className={`min-h-[36px] w-full rounded-md border bg-[#0B1220] px-3 py-1.5 text-xs text-[#F4F1EA] placeholder:text-[#5B6D87] focus:border-amber-400 focus:outline-none ${
                        needsNote ? 'border-amber-400/70' : 'border-[#263854]'
                      }`}
                    />
                    {needsNote && (
                      <p className="mt-1 text-[11px] font-medium text-amber-300">
                        Add an evidence or source reference note for this item to count as verified.
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* News Article Explicit Editor Sign-Off */}
      {publicationType === 'news_article' && (
        <div className={`border-t ${theme.divider} bg-[#0D1626]/70 px-4 py-4 sm:px-5`}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <h3 className="text-xs font-semibold text-[#F4F1EA]">
                News Article Editor Sign-Off (Mandatory)
              </h3>
            </div>
            <span
              className={`font-mono text-[11px] font-semibold ${
                editorSignOff.confirmed && editorSignOff.note.trim()
                  ? 'text-emerald-300'
                  : 'text-amber-300'
              }`}
            >
              {editorSignOff.confirmed && editorSignOff.note.trim()
                ? 'Signed Off'
                : 'Sign-Off Pending'}
            </span>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#E2E8F0]">
            <input
              type="checkbox"
              checked={editorSignOff.confirmed}
              onChange={(e) =>
                onUpdateEditorSignOff({ confirmed: e.target.checked })
              }
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#475569] bg-[#0B1220] accent-emerald-500"
            />
            <span className="leading-snug">
              I confirm primary sources have been corroborated independently and approve this News Article for release.
            </span>
          </label>

          <div className="mt-2.5 pl-6">
            <label htmlFor="editor-signoff-note" className="sr-only">
              Editor corroboration and sign-off note
            </label>
            <input
              id="editor-signoff-note"
              type="text"
              value={editorSignOff.note}
              onChange={(e) => onUpdateEditorSignOff({ note: e.target.value })}
              placeholder="Editor name & corroboration note (e.g. Reviewed by M. Nyoni — spoke with ward councillor & ZINWA press officer)..."
              className="min-h-[38px] w-full rounded-md border border-[#263854] bg-[#0B1220] px-3 py-1.5 text-xs text-[#F4F1EA] placeholder:text-[#5B6D87] focus:border-amber-400 focus:outline-none"
            />
          </div>
        </div>
      )}
    </div>
  );
}
