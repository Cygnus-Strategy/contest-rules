#!/usr/bin/env node
// Build dist/callboard-rules.js: the engine and every contest file in one browser script with no dependencies.
// The YAML is compiled to JSON here, so no YAML parser ships to browsers. The script sets globalThis.ContestRules:
// the engine's exports plus `contests` (each one resolved, keyed by id), `shared` and `version`.
//
//   npm run build            write dist/callboard-rules.js
//   npm run build -- --check fail if dist/callboard-rules.js isn't what the build writes now (CI runs this)
//
// The output depends only on the files in this repo, so the same commit always builds the same bytes. Callboard
// copies this file into its site and checks it against the version it pins.

import fs from 'node:fs';
import path from 'node:path';
import { ROOT, contestIds, loadShared, readContest } from './load.js';

const OUT = path.join(ROOT, 'dist', 'callboard-rules.js');
const MODULES = ['geo', 'dxcc', 'named', 'index']; // dependency order
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

/** One engine module as a function scope: imports become destructuring, exports the returned object. */
function wrap(/** @type {string} */ name) {
  let src = fs.readFileSync(path.join(ROOT, 'engine', name + '.js'), 'utf8');
  const imports = [];
  src = src.replace(/^import\s*\{([^}]*)\}\s*from\s*'\.\/(\w+)\.js';\n/gm, (m, names, from) => {
    if (!MODULES.includes(from)) throw new Error(`engine/${name}.js imports unknown module ${from}`);
    imports.push(`const {${names.replace(/\s+/g, ' ').trim()}} = __${from};`);
    return '';
  });
  if (/^import\b/m.test(src)) throw new Error(`engine/${name}.js: only "import { ... } from './x.js'" is supported`);
  const exported = [];
  src = src.replace(/^export \{([^}]*)\};\n/gm, (m, names) => { exported.push(...names.split(',').map((s) => s.trim()).filter(Boolean)); return ''; });
  src = src.replace(/^export (function|const|let|class) (\w+)/gm, (m, kind, id) => { exported.push(id); return `${kind} ${id}`; });
  if (/^export\b/m.test(src)) throw new Error(`engine/${name}.js: unsupported export form`);
  // Type annotations are for editors; leave them out of the browser copy.
  src = src.replace(/\/\*\*[\s\S]*?\*\/\s?/g, '').replace(/\n{3,}/g, '\n\n').trim();
  return `const __${name} = (() => {\n${imports.join('\n')}${imports.length ? '\n' : ''}${src}\nreturn { ${[...new Set(exported)].join(', ')} };\n})();`;
}

/** Words of a text in lines of at most n characters. */
function wrapText(/** @type {string} */ text, /** @type {number} */ n) {
  const lines = [''];
  for (const w of text.split(/\s+/)) {
    if (lines[lines.length - 1] && lines[lines.length - 1].length + 1 + w.length > n) lines.push(w);
    else lines[lines.length - 1] += (lines[lines.length - 1] ? ' ' : '') + w;
  }
  return lines;
}

export function build() {
  const shared = loadShared();
  const raw = contestIds().map((id) => readContest(id));
  return [
    `/*! contest-rules ${pkg.version} | BSD-3-Clause | https://github.com/Cygnus-Strategy/contest-rules`,
    ` * Built by scripts/build.js from engine/, contests/ and data/. Do not edit: change the sources and build again.`,
    ` *`,
    ` * The DXCC prefix table (shared.dxcc) is from ${shared.dxcc.version}, by Jim Reisert AD1C, country-files.com:`,
    ...wrapText(shared.dxcc.license, 110).map((l) => ' * ' + l),
    ` */`,
    `(() => {`,
    `'use strict';`,
    ...MODULES.map(wrap),
    `const SHARED = ${JSON.stringify(shared)};`,
    `const RAW = ${JSON.stringify(raw)};`,
    `const contests = Object.fromEntries(RAW.map((c) => [c.id, __index.resolveContest(c, SHARED)]));`,
    `globalThis.ContestRules = Object.freeze({ ...__index, version: ${JSON.stringify(pkg.version)}, shared: SHARED, contests });`,
    `})();`,
    '',
  ].join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const text = build();
  if (process.argv.includes('--check')) {
    const have = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (have !== text) { console.error('dist/callboard-rules.js is out of date. Run npm run build and commit it.'); process.exit(1); }
    console.log('dist/callboard-rules.js is up to date.');
  } else {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, text);
    console.log(`wrote dist/callboard-rules.js (${text.length} bytes, contest-rules ${pkg.version})`);
  }
}
