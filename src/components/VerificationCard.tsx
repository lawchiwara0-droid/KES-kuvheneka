import {
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';
import type { FactCategory, VerificationResult, VerificationStatus } from '../types/editorial';

interface VerificationCardProps {
  result: VerificationResult;
  checkedFacts: Record<number, boolean>;
  onToggleFact: (index: number) => void;
  onToggleAllFacts: () => void;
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
    label: 'Pass',
    container: 'border-emerald-500/35 bg-emerald-950/25',
    headerText: 'text-emerald-200',
    divider: 'border-emerald-500/20',
    icon: CheckCircle2,
    iconColor: 'text-emerald-400',
  },
  warning: {
    label: 'Warning',
    container: 'border-amber-500/40 bg-amber-950/25',
    headerText: 'text-amber-200',
    divider: 'border-amber-500/20',
    icon: AlertTriangle,
    iconColor: 'text-amber-400',
  },
  missing_info: {
    label: 'Missing Info',
    container: 'border-rose-500/40 bg-rose-950/25',
    headerText: 'text-rose-200',
    divider: 'border-rose-500/20',
    icon: AlertOctagon,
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
  checkedFacts,
  onToggleFact,
  onToggleAllFacts,
}: VerificationCardProps) {
  const theme = STATUS_STYLE[result.status];
  const StatusIcon = theme.icon;

  const missingCount = result.requiredFieldsCheck.filter((r) => !r.present).length;
  const totalFacts = result.factCheckChecklist.length;
  const checkedCount = result.factCheckChecklist.reduce(
    (sum, _item, idx) => sum + (checkedFacts[idx] ? 1 : 0),
    0,
  );
  const allFactsChecked = totalFacts > 0 && checkedCount === totalFacts;

  return (
    <div
      role="region"
      aria-label={`Verification Status: ${theme.label}`}
      className={`rounded-xl border ${theme.container}`}
    >
      {/* Status Verdict Header */}
      <div className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
        <StatusIcon
          className={`mt-0.5 h-5 w-5 shrink-0 ${theme.iconColor}`}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <span className={`text-sm font-bold tracking-tight ${theme.headerText}`}>
              Verification: {theme.label}
            </span>
            {result.requiredFieldsCheck.length > 0 && (
              <>
                <span aria-hidden="true" className="text-xs text-[#64748B]">
                  ·
                </span>
                <span className="text-xs text-[#CBD5E1] font-mono tabular-nums">
                  {missingCount === 0
                    ? `All ${result.requiredFieldsCheck.length} required fields found`
                    : `${missingCount} of ${result.requiredFieldsCheck.length} required fields missing`}
                </span>
              </>
            )}
          </div>
          <p className="mt-1 text-[13px] leading-relaxed text-[#E2E8F0]">
            {result.statusSummary}
          </p>
        </div>
      </div>

      {/* Required Fields Check */}
      {result.requiredFieldsCheck.length > 0 && (
        <div className={`border-t ${theme.divider} px-4 py-3.5 sm:px-5`}>
          <h3 className="mb-2.5 text-xs font-semibold text-[#B9C6D9]">
            Required Details Audit
          </h3>
          <dl className="grid grid-cols-1 gap-x-5 gap-y-2 sm:grid-cols-2">
            {result.requiredFieldsCheck.map((item) => (
              <div key={item.field} className="flex items-start gap-2 text-[13px]">
                {item.present ? (
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                    aria-label="Present"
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

      {/* Editorial Flags */}
      {result.editorialFlags.length > 0 && (
        <div className={`border-t ${theme.divider} px-4 py-3.5 sm:px-5`}>
          <h3 className="mb-2 text-xs font-semibold text-[#B9C6D9]">
            Editorial Flags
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

      {/* Fact-Check Checklist */}
      {totalFacts > 0 && (
        <div className={`border-t ${theme.divider} px-4 py-3.5 sm:px-5`}>
          <div className="mb-2.5 flex items-center justify-between gap-3">
            <h3 className="text-xs font-semibold text-[#B9C6D9]">
              Fact-Check Checklist
            </h3>
            <div className="flex items-center gap-2.5 text-xs">
              <span className="font-mono tabular-nums text-[#9FB0C7]">
                {checkedCount}/{totalFacts} verified
              </span>
              <span aria-hidden="true" className="text-[#475569]">
                ·
              </span>
              <button
                type="button"
                onClick={onToggleAllFacts}
                className="font-medium text-amber-300 transition-colors hover:text-amber-200 whitespace-nowrap"
              >
                {allFactsChecked ? 'Uncheck all' : 'Mark all checked'}
              </button>
            </div>
          </div>

          <ul className="space-y-1.5">
            {result.factCheckChecklist.map((item, idx) => {
              const isChecked = Boolean(checkedFacts[idx]);
              return (
                <li key={`${item.claim.slice(0, 24)}-${idx}`}>
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-md px-1.5 py-1 text-[13px] transition-colors hover:bg-white/[0.04]">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => onToggleFact(idx)}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#475569] bg-[#0B1220] accent-amber-500"
                    />
                    <span
                      className={`flex-1 leading-snug ${
                        isChecked ? 'text-[#8797AE] line-through' : 'text-[#E6ECF2]'
                      }`}
                    >
                      {item.claim}
                      <span aria-hidden="true" className="mx-1.5 text-[#586A84]">
                        ·
                      </span>
                      <span className="text-[11px] font-medium text-[#95A6BD]">
                        {FACT_CATEGORY_LABEL[item.category] ?? 'Detail'}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
