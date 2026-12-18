import { useEffect, useState } from 'react';
import { VERIFICATION_CHOICES, prepareVacancyDraft } from '../utils/vacancyFormat';

const DESK = 'https://github.com/lawchiwara0-droid/kuvheneka-desk';

interface DeskPanelProps {
  body: string;
  slotLabel: string;
  /** The editor's category; jobs drafts are marked as opportunities so the desk applies its vacancy checks. */
  category: string;
  /** Why the draft cannot be sent for approval yet, or null when it can. */
  blockedReason: string | null;
}

/**
 * Hands a draft to the private desk. The app holds no GitHub credential:
 * GitHub opens a pre-filled issue and you approve it there, signed in as yourself.
 * For jobs drafts it adds empty labelled lines (never invented values) and lets you edit
 * everything before sending.
 */
export function DeskPanel({ body, slotLabel, category, blockedReason }: DeskPanelProps) {
  const isJob = category === 'jobs';
  const [verification, setVerification] = useState('');
  const [draft, setDraft] = useState('');

  // Removes the desk token that earlier versions saved in this browser.
  useEffect(() => {
    try {
      window.localStorage.removeItem('kuvheneka_desk_v1');
    } catch {
      // Storage blocked: nothing was saved
    }
  }, []);

  // A new editor draft starts a new desk copy.
  useEffect(() => {
    setDraft(isJob ? prepareVacancyDraft(body, '').text : body);
  }, [body, isJob]);

  const missing = isJob ? prepareVacancyDraft(draft, verification).missing : [];
  const text = (isJob ? draft : body).trim();

  const send = () => {
    const title = encodeURIComponent(`${slotLabel}: ${text.split('\n')[0].replace(/\*/g, '')}`.slice(0, 100));
    const labels = isJob
      ? `&labels=${['opportunity', verification].filter(Boolean).map(encodeURIComponent).join(',')}`
      : '';
    let url = `${DESK}/issues/new?title=${title}&body=${encodeURIComponent(text)}${labels}`;
    if (url.length > 6000) {
      navigator.clipboard?.writeText(text);
      window.alert('Long post: it has been copied. Paste it into the empty box on the next page.');
      url = `${DESK}/issues/new?title=${title}${labels}`;
    }
    window.open(url, '_blank', 'noopener');
  };

  return (
    <section className="mt-6 rounded-lg border border-[#E2DCCF] bg-[#F7F3EB] p-4 text-xs">
      <h2 className="font-semibold text-amber-800">Private desk</h2>
      <p className="mt-1 text-[11px] text-[#374151]">
        Opens the draft as a private GitHub issue. Create it, then add <b>approved: whatsapp</b> and/or{' '}
        <b>approved: facebook</b>. Nothing is ever sent automatically.
      </p>

      {isJob && (
        <div className="mt-3 space-y-2">
          <label className="block text-[11px] text-[#374151]">
            Desk copy (edit freely; empty labelled lines are not filled in for you)
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={10}
              className="mt-1 w-full rounded-md border border-[#E2DCCF] bg-[#F7F3EB] px-3 py-2 font-mono text-xs text-[#1F2937]"
            />
          </label>
          <label className="block text-[11px] text-[#374151]">
            Verification
            <select
              value={verification}
              onChange={(e) => setVerification(e.target.value)}
              className="ml-2 rounded-md border border-[#E2DCCF] bg-[#F7F3EB] px-2 py-1 text-xs text-[#1F2937]"
            >
              {VERIFICATION_CHOICES.map((c) => (
                <option key={c.label} value={c.label}>
                  {c.text}
                </option>
              ))}
            </select>
          </label>
          {missing.length > 0 && (
            <div role="alert" className="rounded-md border border-rose-400/40 bg-rose-500/10 p-2.5 text-[11px] text-rose-700">
              <p className="font-semibold">Not ready for approval. Still missing:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {missing.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
              <p className="mt-1">You can still send it to the desk, but it will be refused until these are fixed.</p>
            </div>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={send}
          disabled={Boolean(blockedReason)}
          className="rounded-md bg-amber-500 px-3 py-1.5 font-semibold text-[#0B1220] disabled:opacity-50"
        >
          Send to desk
        </button>
        <a href={`${DESK}/issues`} target="_blank" rel="noreferrer" className="text-sky-700 underline">
          Open the desk
        </a>
        {blockedReason && <span className="text-[#374151]">{blockedReason}</span>}
      </div>
    </section>
  );
}
