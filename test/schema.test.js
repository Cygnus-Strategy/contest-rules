import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { ROOT, contestIds, readContest } from '../scripts/load.js';
import { validateAll } from '../scripts/validate.js';

test('every contest file and data/shared.yaml pass the schema and cross-file checks', () => {
  assert.deepEqual(validateAll(), []);
});

for (const id of contestIds()) {
  test(`${id}: has a fixture`, () => {
    for (const f of ['log.json', 'expected.json', 'expected.cabrillo', 'expected-without-practice.cabrillo', 'validate.json']) {
      assert.ok(fs.existsSync(path.join(ROOT, 'fixtures', id, f)), `fixtures/${id}/${f} is missing`);
    }
  });
}

test('the schema rejects broken contest files', () => {
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false });
  const check = ajv.compile(JSON.parse(fs.readFileSync(path.join(ROOT, 'schema', 'contest.schema.json'), 'utf8')));
  const good = readContest('arrl-vhf-jan');
  assert.ok(check(good));
  const broken = [
    { ...good, bands: ['144', '2m'] },
    { ...good, typo: true },
    { ...good, points: { byBand: { '144': 1 } } },
    { ...good, score: { method: 'made-up', text: '' } },
    { ...good, editions: [{ year: 2027, windows: [{ start: '2027-01-16 19:00', end: '2027-01-18T03:59Z' }], logDeadline: '2027-01-28T03:59Z' }] },
    { ...good, dupe: ['band', { exchange: 0, sent: 0 }] },
    { ...good, maintainers: ['someone'] },
  ];
  for (const b of broken) assert.equal(check(b), false, JSON.stringify(b).slice(0, 80));
});
