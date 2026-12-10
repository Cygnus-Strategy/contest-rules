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

export const loadShared = () => readYaml(path.join(ROOT, 'data', 'shared.yaml'));

/** Contest ids, from the file names in contests/. */
export const contestIds = () => fs.readdirSync(CONTESTS_DIR).filter((f) => f.endsWith('.yaml')).map((f) => f.slice(0, -5)).sort();

/** The raw (unresolved) contest file. */
export const readContest = (/** @type {string} */ id) => readYaml(path.join(CONTESTS_DIR, id + '.yaml'));

/** A contest ready for the engine. */
export const loadContest = (/** @type {string} */ id, shared = loadShared()) => resolveContest(readContest(id), shared);

/** Every contest, keyed by id. */
export function loadAll() {
  const shared = loadShared();
  return Object.fromEntries(contestIds().map((id) => [id, loadContest(id, shared)]));
}
