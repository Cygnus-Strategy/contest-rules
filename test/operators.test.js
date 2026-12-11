import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAll } from '../scripts/load.js';
import { cabrillo, operatorCalls, operatorsField, sentExchange } from '../engine/index.js';

const C = loadAll();
const log = (/** @type {Record<string, any>} */ cfg) => ({ cfg: { call: 'N0CALL', sec: 'CO', name: 'Sam Example', email: 'n0call@example.com', ...cfg }, qsos: [] });
const lines = (/** @type {string} */ text, /** @type {string} */ tag) => text.split('\r\n').filter((l) => l.startsWith(tag + ':'));

test('operator calls: spaces or commas, upper case, each once', () => {
  assert.deepEqual(operatorCalls({ ops: ' n1test, W2DEMO  k3fake,N1TEST ' }), ['N1TEST', 'W2DEMO', 'K3FAKE']);
  assert.deepEqual(operatorCalls({}), []);
});

test('which categories ask for every operator', () => {
  const ask = (/** @type {string} */ id, /** @type {Record<string, any>} */ cfg) => operatorsField(C[id], log(cfg));
  // Multi-op categories: required.
  for (const [id, cat] of [['arrl-10m', 'MS'], ['arrl-rtty', 'MS'], ['arrl-rtty', 'MM'], ['arrl-ss-cw', 'M'], ['arrl-ss-ph', 'M'], ['naqp-cw', 'M2'], ['naqp-ssb', 'M2'], ['naqp-rtty', 'M2'],
    ['arrl-vhf-jan', 'LM'], ['arrl-vhf-jun', 'UM'], ['arrl-vhf-sep', 'LM'], ['cq-vhf', 'MO'], ['cq-vhf-dg', 'MO']]) assert.equal(ask(id, { cat }), 'required', `${id} ${cat}`);
  // Rovers (one or two operators), a school club, Winter Field Day and a Field Day station that isn't a group: optional.
  for (const [id, cat] of [['arrl-vhf-jan', 'R'], ['arrl-vhf-jan', 'LR'], ['arrl-vhf-jan', 'UR'], ['cq-vhf', 'R'], ['arrl-ss-ph', 'SC'], ['wfd', ''], ['arrl-fd', '']]) assert.equal(ask(id, { cat, fdc: '1B' }), 'optional', `${id} ${cat}`);
  // Field Day: a group by class letter, or by choice.
  assert.equal(ask('arrl-fd', { fdc: '3A' }), 'required');
  assert.equal(ask('arrl-fd', { fdc: '1D', fdop: 'MULTI-OP' }), 'required');
  // Single op: no list.
  for (const [id, cat] of [['arrl-10m', 'SOM'], ['arrl-rtty', 'SOU'], ['arrl-ss-cw', 'SO'], ['naqp-cw', 'SOA'], ['arrl-vhf-jan', 'SOLP'], ['cq-vhf', 'HT'], ['arrl-222', 'SOF'], ['arrl-10g', 'UP']]) assert.equal(ask(id, { cat }), '', `${id} ${cat}`);
});

test('Cabrillo OPERATORS: the list for multi-op, the station call for single op', () => {
  const ops = 'N0CALL N1TEST W2DEMO';
  assert.deepEqual(lines(cabrillo(C['arrl-10m'], log({ cat: 'MS', power: 'LOW', ops })), 'OPERATORS'), ['OPERATORS: N0CALL N1TEST W2DEMO']);
  assert.deepEqual(lines(cabrillo(C['arrl-10m'], log({ cat: 'MS', power: 'LOW', ops: '' })), 'OPERATORS'), ['OPERATORS: N0CALL']);
  assert.deepEqual(lines(cabrillo(C['arrl-10m'], log({ cat: 'SOM', power: 'LOW', ops })), 'OPERATORS'), ['OPERATORS: N0CALL']);
  assert.deepEqual(lines(cabrillo(C['arrl-10m'], log({ cat: 'SOM', power: 'LOW', ops })), 'CATEGORY-OPERATOR'), ['CATEGORY-OPERATOR: SINGLE-OP']);
  // A rover alone stays single op; with a second operator it is multi-op.
  assert.deepEqual(lines(cabrillo(C['arrl-vhf-jan'], log({ cat: 'R', ops: 'N0CALL' })), 'CATEGORY-OPERATOR'), ['CATEGORY-OPERATOR: SINGLE-OP']);
  assert.deepEqual(lines(cabrillo(C['arrl-vhf-jan'], log({ cat: 'R', ops: 'N0CALL W2DEMO' })), 'CATEGORY-OPERATOR'), ['CATEGORY-OPERATOR: MULTI-OP']);
  // Field Day 1D with two operators listed is a multi-op entry.
  assert.deepEqual(lines(cabrillo(C['arrl-fd'], log({ fdc: '1D', fdp: '2', ops: 'N0CALL W2DEMO' })), 'CATEGORY-OPERATOR'), ['CATEGORY-OPERATOR: MULTI-OP']);
  assert.deepEqual(lines(cabrillo(C['arrl-fd'], log({ fdc: '1D', fdp: '2', ops: 'N0CALL' })), 'CATEGORY-OPERATOR'), ['CATEGORY-OPERATOR: SINGLE-OP']);
  // Each OPERATORS line is at most 75 characters.
  const many = Array.from({ length: 20 }, (_, i) => `N${i % 10}DEMO`).map((c, i) => (i < 10 ? c : c.replace('DEMO', 'TEST'))).join(' ');
  const L = lines(cabrillo(C['arrl-10m'], log({ cat: 'MS', power: 'LOW', ops: many })), 'OPERATORS');
  assert.ok(L.length > 1 && L.every((l) => l.length <= 75), L.join(' / '));
  assert.equal(L.map((l) => l.slice(11)).join(' '), many);
});

test('Sweepstakes precedence: M for multi-op, S for a school club', () => {
  for (const id of ['arrl-ss-cw', 'arrl-ss-ph']) {
    assert.equal(sentExchange(C[id], log({ cat: 'M', power: 'LOW', chk: '03' }), 1)[1], 'M');
    assert.equal(sentExchange(C[id], log({ cat: 'SC', power: 'LOW', chk: '03' }), 1)[1], 'S');
    assert.equal(sentExchange(C[id], log({ cat: 'SOU', power: 'LOW', chk: '03' }), 1)[1], 'U');
    assert.deepEqual(lines(cabrillo(C[id], log({ cat: 'SC', power: 'LOW', chk: '03' })), 'CATEGORY-STATION'), ['CATEGORY-STATION: SCHOOL']);
  }
});
