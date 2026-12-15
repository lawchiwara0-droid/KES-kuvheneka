/** Reads and writes queue.json in the private desk repository. */
export interface DeskItem {
  id: string;
  slotLabel: string;
  dueAt: string;
  body: string;
  hash: string;
  status: 'approved' | 'sending' | 'sent' | 'failed' | 'missed' | 'cancelled';
  sentAt?: string;
  note?: string;
}

export interface DeskSettings {
  repo: string;
  token: string;
}

const KEY = 'kuvheneka_desk_v1';

export function loadDeskSettings(): DeskSettings {
  try {
    return { repo: '', token: '', ...JSON.parse(window.localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { repo: '', token: '' };
  }
}

export function saveDeskSettings(settings: DeskSettings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage blocked: settings last for this visit only
  }
}

const toBase64 = (text: string) =>
  btoa(Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b)).join(''));
const fromBase64 = (data: string) =>
  new TextDecoder().decode(Uint8Array.from(atob(data.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Next time this "HH:MM" comes round in Harare (UTC+2 all year). */
export function nextSlotTime(time: string, now = new Date()): string {
  const harareDay = new Date(now.getTime() + 2 * 3600_000).toISOString().slice(0, 10);
  let due = new Date(`${harareDay}T${time}:00+02:00`);
  if (due <= now) due = new Date(due.getTime() + 24 * 3600_000);
  return due.toISOString();
}

async function call(settings: DeskSettings, init?: RequestInit): Promise<Response> {
  return fetch(`https://api.github.com/repos/${settings.repo.trim()}/contents/queue.json`, {
    ...init,
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${settings.token.trim()}`,
      Accept: 'application/vnd.github+json',
    },
  });
}

export async function readQueue(settings: DeskSettings) {
  const res = await call(settings);
  if (res.status === 404) return { items: [] as DeskItem[], sha: undefined };
  if (!res.ok) throw new Error(`Could not open the desk (HTTP ${res.status}). Check the token.`);
  const file = await res.json();
  return { items: JSON.parse(fromBase64(file.content)) as DeskItem[], sha: file.sha as string };
}

export async function updateQueue(
  settings: DeskSettings,
  change: (items: DeskItem[]) => DeskItem[],
): Promise<DeskItem[]> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { items, sha } = await readQueue(settings);
    const next = change(items);
    const res = await call(settings, {
      method: 'PUT',
      body: JSON.stringify({
        message: 'Update queue from the studio',
        content: toBase64(JSON.stringify(next, null, 2)),
        sha,
      }),
    });
    if (res.ok) return next;
    if (res.status !== 409) throw new Error(`Could not save (HTTP ${res.status}). Check the token.`);
  }
  throw new Error('The queue is busy. Try again in a minute.');
}
