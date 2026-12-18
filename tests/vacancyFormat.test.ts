import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareVacancyDraft, readField } from '../src/utils/vacancyFormat.ts';

const FOOTER = '_Shining a light on jobs, news & opportunities._ ✨';

test('empty labelled lines are added and no value is invented', () => {
  const r = prepareVacancyDraft('VACANCY: Clerk at Danda Secondary School', '');
  for (const label of ['How to apply', 'Deadline', 'Location']) assert.match(r.text, new RegExp(`\\*${label}:\\* \\n|\\*${label}:\\* $`));
  assert.equal(readField(r.text, 'apply'), null);
  assert.equal(readField(r.text, 'deadline'), null);
  assert.equal(readField(r.text, 'location'), null);
});
test('every missing field is reported, including verification', () => {
  const r = prepareVacancyDraft('VACANCY: Clerk', '');
  assert.equal(r.missing.length, 4);
  assert.match(r.missing.join(' '), /No application route, no approval/);
  assert.equal(prepareVacancyDraft('VACANCY: Clerk', 'verification: unverified').missing.length, 4);
});
test('existing values are kept exactly and are not reported missing', () => {
  const text = 'VACANCY\n*Location:* Zaka\nApply by 30 December 2026\n*How to apply:* hr@school.ac.zw';
  const r = prepareVacancyDraft(text, 'verification: single source');
  assert.equal(r.text, text);
  assert.deepEqual(r.missing, []);
  assert.equal(readField(r.text, 'deadline'), '30 December 2026');
});
test('an existing but empty line is not duplicated and is still reported', () => {
  const text = 'VACANCY\n*Location:* \n*Deadline:* 30 December 2026\n*How to apply:* hr@school.ac.zw';
  const r = prepareVacancyDraft(text, 'verification: corroborated');
  assert.equal(r.text.match(/Location/g)?.length, 1);
  assert.deepEqual(r.missing.map((m) => m.split(':')[0]), ['Location']);
});
test('the added lines go before the signature, and running again changes nothing', () => {
  const r = prepareVacancyDraft(`VACANCY: Clerk\n\n${FOOTER}`, '');
  assert.ok(r.text.indexOf('How to apply') < r.text.indexOf('Shining a light'));
  assert.equal(prepareVacancyDraft(r.text, '').text, r.text);
});
test('a source link is never taken as the application route', () => {
  const r = prepareVacancyDraft('VACANCY\nSource: https://example.org/school', 'verification: single source');
  assert.equal(readField(r.text, 'apply'), null);
  assert.match(r.missing.join(' '), /How to apply/);
});
test('a physical address and the other routes count as complete', () => {
  for (const route of ['The Headmaster, Danda Secondary, Zaka', 'https://x.example.org/apply', 'hr@x.example.org']) {
    const r = prepareVacancyDraft(`V\n*Location:* Zaka\n*Deadline:* 30 December 2026\n*How to apply:* ${route}`, 'verification: single source');
    assert.deepEqual(r.missing, [], route);
  }
});
