import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadShared } from '../scripts/load.js';
import { compile } from '../scripts/dxcc.js';
import { dxcc, dxccEntity } from '../engine/index.js';

const D = loadShared().dxcc;
const where = (/** @type {string} */ call) => {
  const d = dxcc(call, D);
  return d.mm ? 'MM' : d.am ? 'AM' : d.unknown ? '?' : d.prefix;
};

// Made-up calls (suffixes that are never issued) and famous club and organization stations only.
test('calls resolve to their DXCC entity', () => {
  const cases = {
    JA1DEMO: 'JA', JA2DEMO: 'JA', 'JA1DEMO/3': 'JA', 'JA1DEMO/P': 'JA',
    W1AW: 'K', 'W1AW/7': 'K', 'W1AW/QRP': 'K', N1TEST: 'K', 'N1TEST/M': 'K', 'N1TEST/R': 'K',
    // Portable prefixes, either way round: the shorter part is where the station is.
    'W1AW/KH6': 'KH6', 'KH6/W1AW': 'KH6', 'VP2E/N1TEST': 'VP2E', 'VP2E/W1AW': 'VP2E', 'F/N1TEST': 'F', 'KP4/W2DEMO': 'KP4',
    // ARRL 10-Meter rule 6.3's example: a KL7 call signing /W4 is in the US. A call-area digit keeps the country.
    KL7FAKE: 'KL', 'KL7FAKE/W4': 'K', 'KL7FAKE/4': 'KL', KH6DEMO: 'KH6', NH7DEMO: 'KH6', AL7DEMO: 'KL',
    // KG4 plus two letters is Guantanamo Bay; any other KG4 call is a US call.
    'KG4/N1TEST': 'KG4', KG4TEST: 'K',
    // The international organizations' 4U stations (exact calls), and 4U otherwise.
    '4U1UN': '4U1U', '4U1ITU': '4U1I', '4U1VIC': 'OE',
    // Entities that are not DXCC entities on their own fold into theirs: Sicily is Italy.
    IT9DEMO: 'I', I2DEMO: 'I', UA9DEMO: 'UA9', UA1DEMO: 'UA', VE3DEMO: 'VE', VO2DEMO: 'VE', CY9DEMO: 'CY9',
    KP4DEMO: 'KP4', XE1FAKE: 'XE', DL1TEST: 'DL', VK9XDEMO: 'VK9X', ZL7DEMO: 'ZL7', '2E0DEMO': 'G', VK0DEMO: 'CE9',
    // Maritime and aeronautical mobiles are in no entity; a call no prefix matches is unknown.
    'N1TEST/MM': 'MM', 'JA1DEMO/AM': 'AM', Q1DEMO: '?',
  };
  for (const [call, want] of Object.entries(cases)) assert.equal(where(call), want, call);
});

test('the same entity, whatever the call area', () => {
  assert.equal(dxcc('JA1DEMO', D).n, dxcc('JA7DEMO', D).n);
  assert.equal(dxcc('JA1DEMO', D).name, 'Japan');
  assert.equal(dxccEntity(110, D).name, 'Hawaii');
  assert.deepEqual(dxccEntity(99999, D), {});
});

test('data/dxcc.json says where it came from and carries the MIT notice', () => {
  assert.match(D.source, /country-files\.com/);
  assert.match(D.version, /^Big CTY \d{4}-\d{2}-\d{2}/);
  assert.match(D.license, /^MIT License\. Copyright .*Permission is hereby granted.*AS IS/);
  assert.ok(D.entities.length >= 330, `${D.entities.length} entities`);
  assert.equal(new Set(D.entities.map((/** @type {any[]} */ e) => e[0])).size, D.entities.length, 'each entity once');
});

test('compile() drops prefixes a shorter one covers and folds non-DXCC entities in', () => {
  const csv = [
    'K,United States,291,NA,5,8,37.53,91.67,5.0,AA K K0(4)[7] N W;',
    '*KX,Made-up area,291,NA,5,8,0,0,0,KX9;',
    'KG4,Guantanamo Bay,105,NA,8,11,20,75,5.0,KG4 =KG4AA;',
    '4U1U,United Nations HQ,289,NA,5,8,40.75,73.97,5.0,=4U1UN;',
  ].join('\r\n');
  const c = compile(csv);
  assert.deepEqual(c.entities, [
    [105, 'KG4', 'Guantanamo Bay', 'NA', 'KG4', ''],
    [289, '4U1U', 'United Nations HQ', 'NA', '', '4U1UN'],
    [291, 'K', 'United States', 'NA', 'AA K N W', ''],
  ]);
});

test('the dist build carries the country file notice', () => {
  const dist = fs.readFileSync(path.join(ROOT, 'dist', 'callboard-rules.js'), 'utf8').slice(0, 3000);
  assert.match(dist, /DXCC prefix table .* Big CTY/);
  assert.match(dist, /Permission is hereby granted/);
});
