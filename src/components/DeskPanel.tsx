import { useEffect } from 'react';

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
 */
export function DeskPanel({ body, slotLabel, category, blockedReason }: DeskPanelProps) {
  // Removes the desk token that earlier versions saved in this browser.
  useEffect(() => {
    try {
      window.localStorage.removeItem('kuvheneka_desk_v1');
    } catch {
      // Storage blocked: nothing was saved
    }
  }, []);

  const send = () => {
    const text = body.trim();
    const title = encodeURIComponent(`${slotLabel}: ${text.split('\n')[0].replace(/\*/g, '')}`.slice(0, 100));
    const marks = category === 'jobs' ? '&labels=opportunity' : '';
    let url = `${DESK}/issues/new?title=${title}&body=${encodeURIComponent(text)}${marks}`;
    if (url.length > 6000) {
      navigator.clipboard?.writeText(text);
      window.alert('Long post: it has been copied. Paste it into the empty box on the next page.');
      url = `${DESK}/issues/new?title=${title}${marks}`;
    }
    window.open(url, '_blank', 'noopener');
  };

  return (
    <section className="mt-6 rounded-lg border border-[#24354F] bg-[#0E1728] p-4 text-xs">
      <h2 className="font-semibold text-amber-200">Private desk</h2>
      <p className="mt-1 text-[11px] text-[#8E9EB5]">
        Opens the draft as a private GitHub issue. Create it, then add <b>approved: whatsapp</b> and/or <b>approved: facebook</b>. Nothing
        is ever sent automatically.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={send}
          disabled={Boolean(blockedReason)}
          className="rounded-md bg-amber-500 px-3 py-1.5 font-semibold text-[#0B1220] disabled:opacity-50"
        >
          Send to desk
        </button>
        <a href={`${DESK}/issues`} target="_blank" rel="noreferrer" className="text-sky-200 underline">
          Open the desk
        </a>
        {blockedReason && <span className="text-[#8E9EB5]">{blockedReason}</span>}
      </div>
    </section>
  );
}
