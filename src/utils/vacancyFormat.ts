// Helps a jobs draft carry the labelled lines the private desk checks before approval.
// It only adds empty labelled lines and reports what is missing: it never invents a value.

export type VacancyField = 'apply' | 'deadline' | 'location';

export const FIELD_LABELS: Record<VacancyField, string> = {
  apply: 'How to apply',
  deadline: 'Deadline',
  location: 'Location',
};

export const VERIFICATION_CHOICES = [
  { label: '', text: 'Not chosen yet' },
  { label: 'verification: unverified', text: 'Unverified' },
  { label: 'verification: single source', text: 'Single source' },
  { label: 'verification: corroborated', text: 'Corroborated' },
  { label: 'verification: primary source', text: 'Confirmed by primary source' },
] as const;

// The same labels the desk reads (kuvheneka-desk scripts/lib.mjs).
const READERS: Record<VacancyField, RegExp> = {
  apply: /^[^A-Za-z0-9]*(?:how to apply|application (?:method|route)|apply (?:to|via|at|online)|apply|send (?:your )?(?:cv|applications?)(?: letters?)? to|submit (?:applications?|bids?|proposals?) to|applications? to)\s*[:\-–—]\s*(.+)$/i,
  deadline: /^[^A-Za-z0-9]*(?:deadline|closing date|closes?|closing|applications? close[sd]?|apply by|submit by)\s*(?:[:\-–—]|on|by)?\s*(.+)$/i,
  location: /^[^A-Za-z0-9]*(?:location|town|where|place|based in|duty station|venue)\s*[:\-–—]\s*(.+)$/i,
};

const plain = (line: string) => line.replace(/[*_~`]/g, '');

/** The value already written in the draft for a field, or null if the line is absent or empty. */
export function readField(text: string, field: VacancyField): string | null {
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const m = plain(line).match(READERS[field]);
    if (m && m[1].replace(/^[:\-–—\s]+$/, '').trim()) return m[1].trim();
  }
  return null;
}

export interface PreparedVacancy {
  text: string;
  /** Plain-language problems; empty when every field has a value. */
  missing: string[];
}

/**
 * Adds an empty labelled line for each field the draft does not already have, before the
 * signature line if there is one. Existing lines and values are left exactly as written.
 */
export function prepareVacancyDraft(text: string, verificationLabel: string): PreparedVacancy {
  const source = text.replace(/\r\n/g, '\n').trimEnd();
  const lines = source.split('\n');
  const present = (f: VacancyField) =>
    lines.some((l) => READERS[f].test(plain(l)) || new RegExp(`^[^A-Za-z0-9]*${FIELD_LABELS[f]}\\s*[:\\-–—]`, 'i').test(plain(l)));
  const additions = (Object.keys(FIELD_LABELS) as VacancyField[])
    .filter((f) => !present(f))
    .map((f) => `*${FIELD_LABELS[f]}:* `);

  let out = source;
  if (additions.length) {
    const at = lines.findIndex((l) => /shining a light/i.test(l));
    if (at > 0) {
      out = [...lines.slice(0, at), ...(lines[at - 1].trim() ? [''] : []), ...additions, '', ...lines.slice(at)].join('\n');
    } else {
      out = `${source}\n\n${additions.join('\n')}`;
    }
  }

  const missing: string[] = [];
  if (!readField(out, 'apply')) missing.push('How to apply: add a link, an email address or a physical address. No application route, no approval.');
  if (!readField(out, 'deadline')) missing.push('Deadline: add the closing date, for example 30 December 2026.');
  if (!readField(out, 'location')) missing.push('Location: add the town or area.');
  if (!verificationLabel || /unverified$/.test(verificationLabel)) {
    missing.push('Verification: choose how this was verified. An unverified vacancy cannot be approved.');
  }
  return { text: out, missing };
}
