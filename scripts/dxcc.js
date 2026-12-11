#!/usr/bin/env node
// Refresh data/dxcc.json, the call-to-DXCC-entity table, from AD1C's Big CTY country file (country-files.com, MIT License).
//
//   npm run dxcc                         download the newest Big CTY release and rewrite data/dxcc.json
//   npm run dxcc -- <bigcty-YYYYMMDD.zip> use a release already downloaded
//
// What it keeps: every entity with its ADIF DXCC number, and every prefix (zone overrides removed), less the prefixes that
// say no more than a shorter one already does. Entities that are not DXCC entities on their own (Sicily, Shetland, European
// Turkey and the like, marked * in the file) are folded into the DXCC entity whose number they carry.
// What it leaves out: Big CTY's 20,000-odd exact-call exceptions (entries starting with =). They are individual stations'
// calls, mostly for zone accuracy or past expeditions; the engine handles the common cases by rule instead (engine/dxcc.js).
// The one kind kept: the international organizations' 4U stations (UN HQ, ITU HQ, the Vienna International Centre),
// which no prefix can place because 4U on its own is Italy in the file.
//
// Read the diff of data/dxcc.json before committing: a prefix moving between entities changes someone's multipliers.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ROOT } from './load.js';

const OUT = path.join(ROOT, 'data', 'dxcc.json');
const PAGE = 'https://www.country-files.com/big-cty/';

/** The files in a zip archive, by name. Enough of the format for Big CTY's plain deflate zips. */
function unzip(/** @type {Buffer} */ buf) {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('not a zip file');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  /** @type {Record<string, Buffer>} */
  const files = {};
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), size = buf.readUInt32LE(p + 24), nl = buf.readUInt16LE(p + 28);
    const xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    const name = buf.toString('latin1', p + 46, p + 46 + nl);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + csize);
    files[name] = method === 0 ? raw : zlib.inflateRawSync(raw);
    if (files[name].length !== size) throw new Error(`${name}: size mismatch`);
    p += 46 + nl + xl + cl;
  }
  return files;
}

async function download() {
  // country-files.com refuses requests without a referring page.
  const get = (/** @type {string} */ url) => fetch(url, { headers: { Referer: PAGE, 'User-Agent': 'contest-rules dxcc refresh' } });
  const page = await (await get(PAGE)).text();
  const zips = [...page.matchAll(/https:\/\/www\.country-files\.com\/bigcty\/download\/\d{4}\/bigcty-(\d{8})\.zip/g)].sort((a, b) => b[1].localeCompare(a[1]));
  if (!zips.length) throw new Error(`no bigcty-YYYYMMDD.zip link on ${PAGE}`);
  const res = await get(zips[0][0]);
  if (!res.ok) throw new Error(`${zips[0][0]}: HTTP ${res.status}`);
  return { url: zips[0][0], buf: Buffer.from(await res.arrayBuffer()) };
}

/** Parse cty.csv and reduce it to the table data/dxcc.json holds. */
export function compile(/** @type {string} */ csv) {
  /** @type {Map<string, number>} */
  const all = new Map();
  /** @type {Record<string, string[]>} */
  const exact = {};
  /** @type {Map<number, {prefix: string, name: string, continent: string}>} */
  const ents = new Map();
  let versionEntity = '';
  for (const line of csv.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const f = line.split(',');
    const [primary, name, num, continent] = f, n = +num, toks = f.slice(9).join(',').replace(/;\s*$/, '').split(/\s+/).filter(Boolean);
    if (!Number.isInteger(n) || n <= 0) throw new Error(`bad entity number in: ${line.slice(0, 60)}`);
    if (!primary.startsWith('*')) {
      if (ents.has(n)) throw new Error(`entity ${n} twice`);
      ents.set(n, { prefix: primary, name, continent });
    }
    for (const t of toks) {
      if (t === '=VERSION') versionEntity = `${name}, ${primary}`;
      if (t.startsWith('=')) {
        if (/^\*?4U/.test(primary)) (exact[n] = exact[n] || []).push(t.slice(1).replace(/\(.*?\)|\[.*?\]|<.*?>|\{.*?\}|~.*?~/g, ''));
        continue;
      }
      const p = t.replace(/\(.*?\)|\[.*?\]|<.*?>|\{.*?\}|~.*?~/g, '');
      if (!/^[A-Z0-9]+$/.test(p)) throw new Error(`unexpected prefix ${t}`);
      if (all.has(p) && all.get(p) !== n) throw new Error(`prefix ${p} is in two entities`);
      all.set(p, n);
    }
  }
  // Keep a prefix only when the longest shorter prefix kept so far gives a different entity (or there is none).
  /** @type {Map<string, number>} */
  const kept = new Map();
  for (const p of [...all.keys()].sort((a, b) => a.length - b.length || a.localeCompare(b))) {
    let anc;
    for (let i = p.length - 1; i > 0 && anc === undefined; i--) anc = kept.get(p.slice(0, i));
    if (anc !== all.get(p)) kept.set(p, /** @type {number} */ (all.get(p)));
  }
  for (const n of new Set(kept.values())) if (!ents.has(n)) throw new Error(`prefixes for entity ${n}, which has no entry of its own`);
  /** @type {Record<string, string[]>} */
  const byEnt = {};
  for (const [p, n] of kept) (byEnt[n] = byEnt[n] || []).push(p);
  const entities = [...ents].sort((a, b) => a[0] - b[0]).map(([n, e]) => [n, e.prefix, e.name, e.continent, (byEnt[n] || []).sort().join(' '), (exact[n] || []).sort().join(' ')]);
  return { entities, versionEntity, prefixCount: kept.size, allPrefixes: all.size };
}

async function main() {
  const arg = process.argv[2];
  const { url, buf } = arg ? { url: path.basename(arg), buf: fs.readFileSync(arg) } : await download();
  const files = unzip(buf);
  const csv = files['cty.csv'], copyright = files['copyright.txt'];
  if (!csv || !copyright) throw new Error('the zip has no cty.csv or copyright.txt');
  const date = (/bigcty-(\d{4})(\d{2})(\d{2})\.zip/.exec(url) || []).slice(1).join('-');
  if (!date) throw new Error(`can't read the release date from ${url}`);
  const c = compile(csv.toString('latin1'));
  const notice = copyright.toString('utf8').replace(/\r/g, '').split('\n').map((l) => l.trim()).join('\n').replace(/^BIG cty\.dat was released[^\n]*\n+/, '').replace(/\n{3,}/g, '\n\n').trim();
  const data = {
    source: 'Big CTY by Jim Reisert, AD1C: https://www.country-files.com/big-cty/ (cty.csv)',
    version: `Big CTY ${date} (VERSION entity ${c.versionEntity})`,
    date,
    license: 'MIT License. ' + notice.replace(/\s*\n\s*/g, ' '),
    notes: "Made by npm run dxcc (scripts/dxcc.js). Prefixes only: exact-call exceptions are left out except the 4U organizations' calls, and prefixes a shorter one already covers are dropped. Each entity: ADIF DXCC number, primary prefix, name, continent, prefixes, and for the 4U organizations their exact calls.",
    entities: c.entities,
  };
  const text = '{\n' + Object.entries(data).map(([k, v]) => k === 'entities'
    ? `  "entities": [\n${v.map((/** @type {any} */ e) => '    ' + JSON.stringify(e)).join(',\n')}\n  ]`
    : `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n';
  fs.writeFileSync(OUT, text);
  console.log(`wrote data/dxcc.json: ${data.version}, ${c.entities.length} entities, ${c.prefixCount} of ${c.allPrefixes} prefixes, ${text.length} bytes`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error('dxcc: ' + e.message); process.exit(1); });
