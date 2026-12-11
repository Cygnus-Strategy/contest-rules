#!/usr/bin/env node
// Check every contest file against the schema, then the cross-file rules a schema can't express.
// Usage: node scripts/validate.js          (prints problems, exits 1 if any)

import path from 'node:path';
import fs from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { ROOT, contestIds, loadShared, readContest } from './load.js';
import { CALL_RULE, SCORE, WHEN, WHEN_NUMBER } from '../engine/named.js';

const schema = (/** @type {string} */ n) => JSON.parse(fs.readFileSync(path.join(ROOT, 'schema', n), 'utf8'));

/**
 * @returns {string[]} problems, empty when everything is fine
 */
export function validateAll() {
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, allowUnionTypes: true });
  const checkContest = ajv.compile(schema('contest.schema.json'));
  const checkShared = ajv.compile(schema('shared.schema.json'));
  const problems = [];
  const fmt = (/** @type {string} */ file, /** @type {any[]} */ errs) => errs.map((e) => `${file}: ${e.instancePath || '(top)'} ${e.message}${e.params && e.params.additionalProperty ? ` (${e.params.additionalProperty})` : ''}${e.params && e.params.allowedValues ? ` (${e.params.allowedValues.join(', ')})` : ''}`);

  let shared;
  try { shared = loadShared(); } catch (e) { return [String(/** @type {Error} */ (e).message)]; }
  if (!checkShared(shared)) problems.push(...fmt('data/shared.yaml', checkShared.errors || []));
  for (const [k, p] of Object.entries(shared.patterns || {})) { try { new RegExp(/** @type {string} */ (p)); } catch { problems.push(`data/shared.yaml: patterns.${k} is not a valid regular expression`); } }

  for (const id of contestIds()) {
    const file = `contests/${id}.yaml`;
    let c;
    try { c = readContest(id); } catch (e) { problems.push(String(/** @type {Error} */ (e).message)); continue; }
    if (!checkContest(c)) { problems.push(...fmt(file, checkContest.errors || [])); continue; }
    const p = (/** @type {string} */ m) => problems.push(`${file}: ${m}`);
    if (c.id !== id) p(`id "${c.id}" must match the file name`);
    for (const b of [...c.bands, ...c.defaultBands]) if (!shared.bands[b]) p(`band ${b} is not in data/shared.yaml`);
    for (const b of c.defaultBands) if (!c.bands.includes(b)) p(`default band ${b} is not in bands`);
    for (const k of c.categories || []) {
      for (const b of k.bands || []) if (!c.bands.includes(b)) p(`category ${k.id}: band ${b} is not in bands`);
      for (const m of k.modes || []) if (!c.modes.includes(m)) p(`category ${k.id}: mode ${m} is not in modes`);
    }
    const ids = (c.categories || []).map((/** @type {any} */ k) => k.id);
    if (new Set(ids).size !== ids.length) p('category ids must be unique');
    if (c.setup.includes('cat') && !c.categories) p('setup asks for a category but there are no categories');
    if (c.setup.includes('power') && !c.powers) p('setup asks for power but there is no powers list');
    const listNames = [...c.exchange.received.flatMap((/** @type {any} */ f) => f.lists || []), ...Object.values(c.setupChoices || {}).flatMap((/** @type {any} */ v) => v.lists || [])];
    for (const l of listNames) if (!shared.lists[l]) p(`list ${l} is not in data/shared.yaml`);
    for (const f of c.exchange.received) {
      if (f.pattern) { try { new RegExp(f.pattern); } catch { p(`field ${f.id}: pattern is not a valid regular expression`); } }
      if (!f.pattern && !f.lists && !f.values) p(`field ${f.id}: needs a pattern, lists or values`);
    }
    const n = c.exchange.received.length, ns = c.exchange.sent.length;
    for (const part of [...c.dupe, ...(c.multiplier.key || [])]) {
      if (typeof part !== 'object') continue;
      if (part.exchange !== undefined && part.exchange >= n) p(`key part refers to exchange field ${part.exchange}, but only ${n} are received`);
      if (part.sent !== undefined && part.sent >= ns) p(`key part refers to sent field ${part.sent}, but only ${ns} are sent`);
      if (part.when && !(part.when in WHEN)) p(`unknown condition ${part.when}`);
      if (part.whenNumber && !(part.whenNumber in WHEN_NUMBER)) p(`unknown replacement ${part.whenNumber}`);
      if (part.callRule && !(part.callRule in CALL_RULE)) p(`unknown call rule ${part.callRule}`);
    }
    if (!(c.score.method in SCORE)) p(`score method ${c.score.method} is not in engine/named.js`);
    if (c.score.method === 'winter-field-day-objectives' && !c.objectives) p('winter-field-day-objectives needs objectives');
    if (c.score.method === 'points-plus-per-multiplier' && c.score.perMultiplier === undefined) p('points-plus-per-multiplier needs perMultiplier');
    if (c.multiplier.key === undefined && /\{multipliers\}/.test(c.score.text)) p('score text uses {multipliers} but there is no multiplier key');
    const objIds = new Set((c.objectives || []).map((/** @type {any} */ o) => o.id));
    for (const o of c.objectives || []) for (const k of o.implies || []) if (!objIds.has(k)) p(`objective ${o.id} implies unknown ${k}`);
    if (c.submission.outputs.includes('dupe-sheet') && c.cabrillo.qsoMode !== 'mode-group') p('a dupe sheet groups by mode group; set cabrillo.qsoMode to mode-group');
    let lastYear = 0;
    for (const e of c.editions) {
      if (e.year <= lastYear) p(`editions must be in year order, each year once`);
      lastYear = e.year;
      let prevEnd = 0;
      for (const w of e.windows) {
        const s = Date.parse(w.start), en = Date.parse(w.end);
        if (!(s < en)) p(`${e.year}: window ${w.start} must start before it ends`);
        if (s <= prevEnd) p(`${e.year}: windows must be in order and not overlap`);
        if (new Date(s).getUTCFullYear() !== e.year) p(`${e.year}: window ${w.start} is not in ${e.year}`);
        prevEnd = en;
      }
      if (!(Date.parse(e.logDeadline) > prevEnd)) p(`${e.year}: log deadline must be after the last window`);
    }
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const problems = validateAll();
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log(`OK: ${contestIds().length} contest files and data/shared.yaml are valid.`);
}
