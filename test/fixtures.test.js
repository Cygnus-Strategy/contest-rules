import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, fixtureContact, fixtureContest, fixtureIds, loadContest, loadShared } from '../scripts/load.js';
import { cabrillo, dupeSheet, isRover, nextSerial, sentExchange, tally, validate } from '../engine/index.js';

const shared = loadShared();
const read = (/** @type {string} */ id, /** @type {string} */ f) => fs.readFileSync(path.join(ROOT, 'fixtures', id, f), 'utf8');
const json = (/** @type {string} */ id, /** @type {string} */ f) => JSON.parse(read(id, f));

for (const id of fixtureIds()) {
  const contest = loadContest(fixtureContest(id), shared);
  const fx = json(id, 'log.json');
  const log = () => structuredClone(fx.log);

  test(`${id}: score`, () => {
    const exp = json(id, 'expected.json'), T = tally(contest, log());
    assert.deepEqual(
      { score: T.score, description: T.description, points: T.points, multipliers: T.multipliers, scoreMultipliers: T.scoreMultipliers, ownGrids: T.ownGrids, byBand: T.byBand, count: T.count, outside: T.outside, practiceCount: T.practiceCount, practice: T.practice, contacts: T.contacts.map(fixtureContact) },
      exp);
  });

  test(`${id}: Cabrillo, exactly`, () => {
    assert.equal(cabrillo(contest, log(), { ...fx.options, includePractice: true }), read(id, 'expected.cabrillo'));
    assert.equal(cabrillo(contest, log(), { ...fx.options, includePractice: false }), read(id, 'expected-without-practice.cabrillo'));
  });

  if (contest.submission.outputs.includes('dupe-sheet')) {
    test(`${id}: dupe sheet, exactly`, () => {
      assert.equal(dupeSheet(contest, log()), read(id, 'expected-dupe-sheet.txt'));
    });
  }

  test(`${id}: entry checks`, () => {
    for (const { contact, expected } of json(id, 'validate.json')) {
      const v = validate(contest, log(), contact);
      assert.deepEqual({ call: v.call, exchange: v.exchange, errors: v.fields.map((f) => f.error), dupe: v.dupe, newMultiplier: v.newMultiplier, ...(v.check ? { check: v.check } : {}), sent: v.sent, worked: v.worked.map((q) => q.id) }, expected, JSON.stringify(contact));
    }
  });

  test(`${id}: sent exchange matches what was logged`, (t) => {
    const lg = log();
    if (isRover(contest, lg)) return t.skip('a rover log changes grids between contacts');
    lg.qsos.forEach((q, i) => assert.deepEqual(sentExchange(contest, { ...lg, mode: q.mode }, nextSerial(contest, { ...lg, qsos: lg.qsos.slice(0, i) }, q.t)), q.s, `contact ${q.id}`));
  });

  test(`${id}: the engine does not change its input`, () => {
    const lg = log(), before = structuredClone(lg);
    tally(contest, lg); cabrillo(contest, lg); dupeSheet(contest, lg); validate(contest, lg, { call: 'N1TEST', band: contest.bands[0], x: [] });
    assert.deepEqual(lg, before);
  });
}
