#!/usr/bin/env node
// Rewrite a contest's expected outputs from the current engine and contest file.
// Usage: npm run fixture -- <fixture directory: a contest id, or an extra one like arrl-10m-multi-op>
// Read the diff before you commit: it shows exactly how your change moves the score and the Cabrillo file.

import fs from 'node:fs';
import path from 'node:path';
import { ROOT, fixtureContact, fixtureContest, fixtureIds, loadContest } from './load.js';
import { cabrillo, dupeSheet, tally, validate } from '../engine/index.js';

const id = process.argv[2];
if (!id || !fixtureIds().includes(id)) {
  console.error(`Usage: npm run fixture -- <fixture>\nFixtures: ${fixtureIds().join(', ')}`);
  process.exit(1);
}
const dir = path.join(ROOT, 'fixtures', id);
const logFile = path.join(dir, 'log.json');
if (!fs.existsSync(logFile)) {
  console.error(`Write ${path.relative(ROOT, logFile)} first. Copy one from another fixture and change it.`);
  process.exit(1);
}
const contest = loadContest(fixtureContest(id)), fx = JSON.parse(fs.readFileSync(logFile, 'utf8'));
const log = () => structuredClone(fx.log);

const inline = (/** @type {any} */ v) => (v === null || typeof v !== 'object' ? JSON.stringify(v) : Array.isArray(v) ? '[' + v.map(inline).join(', ') + ']' : '{' + Object.entries(v).map(([k, x]) => JSON.stringify(k) + ': ' + inline(x)).join(', ') + '}');
/** @returns {string} */
function pretty(/** @type {any} */ v, ind = '') {
  const one = inline(v);
  if (one.length + ind.length <= 150 || v === null || typeof v !== 'object') return one;
  const nx = ind + '  ';
  if (Array.isArray(v)) return '[\n' + v.map((x) => nx + pretty(x, nx)).join(',\n') + '\n' + ind + ']';
  return '{\n' + Object.entries(v).map(([k, x]) => nx + JSON.stringify(k) + ': ' + pretty(x, nx)).join(',\n') + '\n' + ind + '}';
}
const write = (/** @type {string} */ f, /** @type {string} */ text) => { fs.writeFileSync(path.join(dir, f), text); console.log('wrote', path.relative(ROOT, path.join(dir, f))); };

const T = tally(contest, log());
write('expected.json', pretty({ score: T.score, description: T.description, points: T.points, multipliers: T.multipliers, scoreMultipliers: T.scoreMultipliers, ownGrids: T.ownGrids, byBand: T.byBand, count: T.count, outside: T.outside, practiceCount: T.practiceCount, practice: T.practice, contacts: T.contacts.map(fixtureContact) }) + '\n');
write('expected.cabrillo', cabrillo(contest, log(), { ...fx.options, includePractice: true }));
write('expected-without-practice.cabrillo', cabrillo(contest, log(), { ...fx.options, includePractice: false }));
if (contest.submission.outputs.includes('dupe-sheet')) write('expected-dupe-sheet.txt', dupeSheet(contest, log()));
const vf = path.join(dir, 'validate.json');
const cases = fs.existsSync(vf) ? JSON.parse(fs.readFileSync(vf, 'utf8')) : [];
write('validate.json', pretty(cases.map((/** @type {any} */ { contact }) => {
  const v = validate(contest, log(), contact);
  return { contact, expected: { call: v.call, exchange: v.exchange, errors: v.fields.map((f) => f.error), dupe: v.dupe, newMultiplier: v.newMultiplier, ...(v.check ? { check: v.check } : {}), sent: v.sent, worked: v.worked.map((q) => q.id) } };
})) + '\n');
console.log(`${id}: ${T.score} (${T.description})`);
