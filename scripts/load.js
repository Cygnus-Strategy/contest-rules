// Node helpers: read the YAML files from disk. The engine itself never touches the file system.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { resolveContest } from '../engine/index.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CONTESTS_DIR = path.join(ROOT, 'contests');

/** Parse a YAML file. Duplicate keys and aliases are errors, so a typo can't hide a value. */
export function readYaml(/** @type {string} */ file) {
  const doc = YAML.parseDocument(fs.readFileSync(file, 'utf8'), { uniqueKeys: true });
  if (doc.errors.length) throw new Error(`${path.relative(ROOT, file)}: ${doc.errors.map((e) => e.message).join('; ')}`);
  return doc.toJS({ maxAliasCount: 0 });
}

/** data/shared.yaml, with data/dxcc.json (the DXCC prefix table, made by npm run dxcc) as `dxcc`. */
export const loadShared = () => ({ ...readYaml(path.join(ROOT, 'data', 'shared.yaml')), dxcc: JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'dxcc.json'), 'utf8')) });

/** Contest ids, from the file names in contests/. */
export const contestIds = () => fs.readdirSync(CONTESTS_DIR).filter((f) => f.endsWith('.yaml')).map((f) => f.slice(0, -5)).sort();

/** The raw (unresolved) contest file. */
export const readContest = (/** @type {string} */ id) => readYaml(path.join(CONTESTS_DIR, id + '.yaml'));

/** A contest ready for the engine. */
export const loadContest = (/** @type {string} */ id, shared = loadShared()) => resolveContest(readContest(id), shared);

/**
 * Fixture directories: fixtures/<contest id>/ for every contest, plus extra ones like fixtures/arrl-10m-multi-op/ whose
 * log.json names its contest in "contest" (a second category worth its own made-up log).
 */
export const fixtureIds = () => fs.readdirSync(path.join(ROOT, 'fixtures')).filter((d) => fs.existsSync(path.join(ROOT, 'fixtures', d, 'log.json'))).sort();

/** The contest a fixture directory is for. */
export const fixtureContest = (/** @type {string} */ dir) => JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', dir, 'log.json'), 'utf8')).contest || dir;

/** A scored contact as the fixtures record it: check only when there is one. */
export const fixtureContact = (/** @type {any} */ q) => ({ id: q.id, dupe: q.dupe, mult: q.mult, practice: q.practice, outside: q.outside, ...(q.check ? { check: q.check } : {}) });

/** Every contest, keyed by id. */
export function loadAll() {
  const shared = loadShared();
  return Object.fromEntries(contestIds().map((id) => [id, loadContest(id, shared)]));
}
