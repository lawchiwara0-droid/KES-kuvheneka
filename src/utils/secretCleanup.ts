type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const OLD_KEYS = [
  'kuvheneka_whapi_api_token',
  'kuvheneka_fb_page_token',
  'kuvheneka_fb_crosspost_enabled',
  'kuvheneka_desk_v1',
];
const PROFILES = 'kuvheneka_channel_profiles_v1';

/** Deletes publishing tokens that earlier versions saved in this browser. */
export function removePublishingSecrets(store: Store): void {
  OLD_KEYS.forEach((key) => store.removeItem(key));
  const raw = store.getItem(PROFILES);
  if (!raw) return;
  try {
    const profiles = JSON.parse(raw) as { whapiToken?: string }[];
    store.setItem(PROFILES, JSON.stringify(profiles.map((p) => ({ ...p, whapiToken: '' }))));
  } catch {
    // Unreadable profiles are left alone
  }
}
