import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, contestIds, fixtureContact, fixtureContest, fixtureIds } from '../scripts/load.js';
import { build } from '../scripts/build.js';

const DIST = path.join(ROOT, 'dist', 'callboard-rules.js');
const read = (/** @type {string} */ id, /** @type {string} */ f) => fs.readFileSync(path.join(ROOT, 'fixtures', id, f), 'utf8');

test('dist/callboard-rules.js is what npm run build writes', () => {
  assert.equal(fs.readFileSync(DIST, 'utf8'), build(), 'run npm run build and commit dist/');
});

// The browser copy runs in an empty context: no Node, no DOM, no imports. It must give the fixtures' exact outputs.
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(DIST, 'utf8'), ctx, { filename: 'callboard-rules.js' });
/** @type {any} */
const R = vm.runInContext('globalThis.ContestRules', ctx);
// Values made in the other context have its prototypes; compare them as plain data.
const plain = (/** @type {any} */ v) => JSON.parse(JSON.stringify(v));

test('the browser copy has every contest and the package version', () => {
  assert.deepEqual(plain(Object.keys(R.contests).sort()), contestIds());
  assert.equal(R.version, JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version);
});

for (const id of fixtureIds()) {
  test(`${id}: the browser copy reproduces the fixture`, () => {
    const c = R.contests[fixtureContest(id)], fx = JSON.parse(read(id, 'log.json')), log = () => structuredClone(fx.log);
    const T = R.tally(c, log()), exp = JSON.parse(read(id, 'expected.json'));
    assert.equal(T.score, exp.score);
    assert.equal(T.description, exp.description);
    assert.deepEqual(plain(T.contacts.map(fixtureContact)), exp.contacts);
    assert.equal(R.cabrillo(c, log(), { ...fx.options, includePractice: true }), read(id, 'expected.cabrillo'));
    assert.equal(R.cabrillo(c, log(), { ...fx.options, includePractice: false }), read(id, 'expected-without-practice.cabrillo'));
    if (c.submission.outputs.includes('dupe-sheet')) assert.equal(R.dupeSheet(c, log()), read(id, 'expected-dupe-sheet.txt'));
    for (const { contact, expected } of JSON.parse(read(id, 'validate.json'))) {
      const v = R.validate(c, log(), contact);
      assert.deepEqual(plain({ dupe: v.dupe, newMultiplier: v.newMultiplier, check: v.check, exchange: v.exchange, sent: v.sent }), { dupe: expected.dupe, newMultiplier: expected.newMultiplier, check: expected.check || '', exchange: expected.exchange, sent: expected.sent });
    }
  });
}
