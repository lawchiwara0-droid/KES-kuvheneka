import { useState } from 'react';
import {
  loadDeskSettings,
  nextSlotTime,
  readQueue,
  saveDeskSettings,
  sha256,
  updateQueue,
  type DeskItem,
} from '../utils/desk';

interface DeskPanelProps {
  body: string;
  slotTime: string;
  slotLabel: string;
  /** Why the draft cannot be approved yet, or null when it can. */
  blockedReason: string | null;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    timeZone: 'Africa/Harare',
    dateStyle: 'medium',
    timeStyle: 'short',
  });

const field = 'w-full rounded-md border border-[#24354F] bg-[#0B1220] px-3 py-2';
const small = 'rounded-md border border-[#24354F] px-2.5 py-1 text-[11px] disabled:opacity-50';

export function DeskPanel({ body, slotTime, slotLabel, blockedReason }: DeskPanelProps) {
  const [settings, setSettings] = useState(loadDeskSettings);
  const [items, setItems] = useState<DeskItem[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = Boolean(settings.repo.trim() && settings.token.trim());

  const run = async (task: () => Promise<string>) => {
    setBusy(true);
    try {
      setMessage(await task());
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const change = (key: 'repo' | 'token', value: string) => {
    const next = { ...settings, [key]: value };
    setSettings(next);
    saveDeskSettings(next);
  };

  const approve = () =>
    run(async () => {
      const text = body.trim();
      const hash = await sha256(text);
      const dueAt = nextSlotTime(slotTime);
      const next = await updateQueue(settings, (current) => {
        const live = ['approved', 'sending', 'sent'];
        const recent = Date.now() - 7 * 86400_000;
        if (
          current.some(
            (i) => i.hash === hash && live.includes(i.status) && Date.parse(i.dueAt) > recent,
          )
        ) {
          throw new Error('This exact post is already queued or was sent this week.');
        }
        return [
          { id: `p-${Date.now().toString(36)}`, slotLabel, dueAt, body: text, hash, status: 'approved' },
          ...current,
        ];
      });
      setItems(next);
      return `Queued for ${when(dueAt)}.`;
    });

  const setStatus = (item: DeskItem, status: DeskItem['status']) =>
    run(async () => {
      setItems(
        await updateQueue(settings, (current) =>
          current.map((i) =>
            i.id === item.id && i.status === item.status
              ? {
                  ...i,
                  status,
                  note: undefined,
                  dueAt: status === 'approved' ? new Date().toISOString() : i.dueAt,
                }
              : i,
          ),
        ),
      );
      return status === 'approved' ? 'Will go out on the next publisher run.' : 'Updated.';
    });

  return (
    <section className="mt-6 rounded-lg border border-[#24354F] bg-[#0E1728] p-4 text-xs">
      <h2 className="font-semibold text-amber-200">Scheduled publishing</h2>

      <details open={!ready} className="mt-2">
        <summary className="cursor-pointer text-[#8E9EB5]">Desk connection</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <input className={field} placeholder="username/kuvheneka-desk" value={settings.repo}
            onChange={(e) => change('repo', e.target.value)} />
          <input className={field} type="password" placeholder="GitHub token for the desk only"
            value={settings.token} onChange={(e) => change('token', e.target.value)} />
        </div>
      </details>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={approve} disabled={busy || !ready || Boolean(blockedReason)}
          className="rounded-md bg-amber-500 px-3 py-1.5 font-semibold text-[#0B1220] disabled:opacity-50">
          Approve for {slotTime}
        </button>
        <button type="button" disabled={busy || !ready} className={small}
          onClick={() => run(async () => { setItems((await readQueue(settings)).items); return 'Queue refreshed.'; })}>
          Refresh queue
        </button>
        {blockedReason && <span className="text-[#8E9EB5]">{blockedReason}</span>}
      </div>
      {message && <p role="status" className="mt-2 text-amber-100">{message}</p>}

      <ul className="mt-3 space-y-2">
        {items.slice(0, 20).map((item) => (
          <li key={item.id} className="rounded-md border border-[#1E2D45] bg-[#0B1220] p-3">
            <p className="font-semibold">
              {item.status.toUpperCase()} · {when(item.sentAt ?? item.dueAt)}
            </p>
            <p className="line-clamp-2 text-[#B5C2D6]">{item.body}</p>
            {item.note && <p className="text-amber-300">{item.note}</p>}
            <div className="mt-1 flex gap-2">
              {item.status === 'approved' && (
                <button type="button" className={small} disabled={busy}
                  onClick={() => setStatus(item, 'cancelled')}>Cancel</button>
              )}
              {item.status === 'sending' && (
                <button type="button" className={small} disabled={busy}
                  onClick={() => setStatus(item, 'sent')}>It is on the channel</button>
              )}
              {['sending', 'failed', 'missed'].includes(item.status) && (
                <button type="button" className={small} disabled={busy}
                  onClick={() => setStatus(item, 'approved')}>Not on the channel: send again</button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
