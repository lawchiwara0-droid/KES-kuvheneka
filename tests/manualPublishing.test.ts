import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { formatForFacebook } from '../src/utils/facebookFormatter.ts';
import { removePublishingSecrets } from '../src/utils/secretCleanup.ts';

test('saved publishing tokens are deleted, the Gemini key and channels are kept', () => {
  const data = new Map([
    ['kuvheneka_whapi_api_token', 'a'],
    ['kuvheneka_fb_page_token', 'b'],
    ['kuvheneka_gemini_api_key_local', 'g'],
    ['kuvheneka_channel_profiles_v1', JSON.stringify([{ name: 'K', whapiToken: 'c' }])],
  ]);
  removePublishingSecrets({
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  });
  assert.deepEqual([...data.keys()], ['kuvheneka_gemini_api_key_local', 'kuvheneka_channel_profiles_v1']);
  assert.equal(data.get('kuvheneka_channel_profiles_v1'), '[{"name":"K","whapiToken":""}]');
});

test('the Facebook copy drops WhatsApp asterisks', () => {
  assert.match(formatForFacebook('*Vacancy* at a school'), /^Vacancy at a school/);
});

test('the app and server contain no way to send a post', () => {
  const files = ['server.ts', ...readdirSync('src', { recursive: true, encoding: 'utf8' }).map((f) => `src/${f}`)];
  for (const file of files.filter((f) => /\.tsx?$/.test(f))) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /gate\.whapi\.cloud|graph\.facebook\.com|facebook\.com'\)|\/api\/whapi/i, file);
  }
});
