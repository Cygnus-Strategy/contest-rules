// Named rules: the parts of a contest the YAML can't say on its own.
// A contest file refers to these by name (for example `score.method` or `when`).
// Each one is small and pure. Add a new one here, add its name to the schema, and cover it with a fixture.

import { distanceKm } from './geo.js';
import { dxcc, dxccEntity } from './dxcc.js';

/** @typedef {import('./index.js').Contest} Contest */
/** @typedef {import('./index.js').Log} Log */
/** @typedef {import('./index.js').Contact} Contact */
/** @typedef {import('./index.js').Tally} Tally */

/** Field Day mode groups: FM counts as phone. */
export const modeGroup = (/** @type {string} */ m) => (m === 'FM' ? 'PH' : m);

/** Prefix of a call up to and including its first digit, ignoring anything after a slash. */
export function callPrefix(/** @type {string} */ call) {
  const m = /^([A-Z0-9]{1,3}?[0-9])/.exec(call.split('/')[0]);
  return m ? m[1] : call;
}

/** A call without portable or prefix designators: the longest part between slashes (W1AW/7 and W1AW/P are W1AW). */
export const baseCall = (/** @type {string} */ call) => call.split('/').reduce((a, b) => (b.length > a.length ? b : a), '');

/** True when a call is signed /R (a rover). */
export const isRoverCall = (/** @type {string} */ call) => /\/R$/.test(call);

/**
 * The category a log is entered in: the one named by cfg.cat, else the contest's first. Null if the contest has none.
 * @param {Contest} contest @param {Log} log
 */
export function category(contest, log) {
  const cats = contest.categories;
  if (!cats || !cats.length) return null;
  return cats.find((k) => k.id === (log.cfg || {}).cat) || cats[0];
}

/** True when the log's category is a rover category. */
export const isRover = (/** @type {Contest} */ contest, /** @type {Log} */ log) => !!(category(contest, log) || {}).rover;

/** The grid this station sends: a rover's current grid, else the grid in its setup. */
export const myGrid = (/** @type {Contest} */ contest, /** @type {Log} */ log) => (isRover(contest, log) ? log.myGrid : (log.cfg || {}).grid);

/** Conditions a key part can depend on (`when`). */
export const WHEN = {
  'their-call-is-rover': (/** @type {Contest} */ c, /** @type {Log} */ lg, /** @type {Contact} */ q) => isRoverCall(q.call),
  'my-log-is-rover': (/** @type {Contest} */ c, /** @type {Log} */ lg) => isRover(c, lg),
};

/**
 * A multiplier key part, or null when the contact is no multiplier, with what to check about it.
 * `check` names why the operator should look again: 'dxcc-unknown' (no DXCC prefix matches the call: it counts as its
 * own multiplier until fixed), 'location-expected' (a W/VE station sent a number, not its state or province) or
 * 'itu-region' (a maritime mobile sent something other than ITU region 1, 2 or 3).
 * @typedef {string|null|{key: string|null, check: string}} KeyPart
 */

/** A DXCC entity as a multiplier key: DX: and its primary prefix (DX:JA, DX:KH6). */
const dxKey = (/** @type {{prefix?: string}} */ d) => 'DX:' + d.prefix;

/**
 * Replacements a key part can make (`whenNumber`): a serial number in place of a location means DX.
 * @type {Record<string, (q: Contact, v: string, c: Contest) => KeyPart>}
 */
export const WHEN_NUMBER = {
  'dx-prefix': (q) => 'DX' + callPrefix(q.call),
  /* ARRL 10-Meter rules 5.2: DXCC entities and ITU regions (maritime mobiles send their region, 4.4). Aeronautical
     mobiles count for contact credit only (OPRG.5.1). W/VE, Mexican, Alaska and Hawaii stations send a state (4.2). */
  'arrl-10m-dx': (q, v, c) => {
    const d = dxcc(q.call, c.shared.dxcc);
    if (d.mm) return /^[1-3]$/.test(v) ? 'ITU' + v : { key: null, check: 'itu-region' };
    if (d.am) return null;
    if (d.unknown) return { key: 'DX?' + callPrefix(q.call), check: 'dxcc-unknown' };
    return [291, 1, 50, 6, 110].includes(/** @type {number} */ (d.n)) ? { key: dxKey(d), check: 'location-expected' } : dxKey(d);
  },
  /* ARRL RTTY Roundup rules 5.2.2: DXCC entities except the US and Canada; Alaska and Hawaii count as DXCC entities.
     Maritime and aeronautical mobiles count for contact credit only (OPRG.5.1). */
  'arrl-rtty-dx': (q, v, c) => {
    const d = dxcc(q.call, c.shared.dxcc);
    if (d.mm || d.am) return null;
    if (d.unknown) return { key: 'DX?' + callPrefix(q.call), check: 'dxcc-unknown' };
    return d.n === 291 || d.n === 1 ? { key: null, check: 'location-expected' } : dxKey(d);
  },
};

/**
 * Rules that change a key part's value by the call (`callRule`).
 * @type {Record<string, (v: string, q: Contact, c: Contest) => string>}
 */
export const CALL_RULE = {
  /* NAQP rule 11: other North American entities log their DXCC prefix, so the Dominican Republic (HI) logs the same code as Hawaii. */
  'naqp-hi': (v, q) => (v === 'HI' && /^HI\d/.test(baseCall(q.call)) ? 'HI-DR' : v),
  /* RTTY Roundup 5.2.2: Hawaii (KH6) and Alaska (KL7) count as DXCC entities, so AK and HI are the same multiplier as their entity. */
  'arrl-rtty-ak-hi': (v, q, c) => (v === 'AK' || v === 'HI' ? dxKey(dxccEntity(v === 'AK' ? 6 : 110, c.shared.dxcc)) : v),
};

/**
 * Every operator's call from setup (cfg.ops: calls separated by spaces or commas), upper case, each once, in order.
 * @param {Record<string, any>} [cfg]
 */
export const operatorCalls = (cfg) => [...new Set(String((cfg || {}).ops || '').toUpperCase().split(/[\s,;]+/).filter(Boolean))];

/**
 * Whether Setup asks for every operator's call for this log: 'required' (a multi-op category, whose rules ask for the
 * full list in the Cabrillo OPERATORS lines), 'optional' (a category or contest that may have more than one operator)
 * or '' (single op: OPERATORS is the station's own call).
 * @param {Contest} contest @param {Log} log
 * @returns {''|'optional'|'required'}
 */
export function operatorsField(contest, log) {
  const k = category(contest, log);
  if (k && k.operators) return k.operators;
  if (!(contest.setup || []).includes('ops')) return '';
  const fd = (contest.cabrillo.headers || []).some((/** @type {any} */ h) => h.named === 'fd-operator');
  return fd && fdGroup(log) ? 'required' : 'optional';
}

/** Field Day: setup's choice of operators, else a group by class letter (A or F). */
const fdGroup = (/** @type {Log} */ lg) => {
  const cf = lg.cfg || {}, l = (/^\d+([A-F])/.exec(cf.fdc || '') || [0, 'D'])[1];
  return cf.fdop ? cf.fdop === 'MULTI-OP' : l === 'A' || l === 'F';
};

/**
 * True when a contact is on a band or mode the log's category doesn't allow. Such contacts stay in the log
 * but are left out of the score and the Cabrillo file.
 * @param {Contest} contest @param {Log} log @param {Contact} q
 */
export function outsideCategory(contest, log, q) {
  const k = category(contest, log);
  if (!k) return false;
  if (k.bands && !k.bands.includes(q.band)) return true;
  const modes = k.fmOnly ? ['FM'] : k.modes || contest.modes;
  return !modes.includes(q.mode);
}

/**
 * Header values worked out from setup (`cabrillo.headers[].named`).
 * Field Day: class letter A or F means a group (MULTI-OP) unless setup says otherwise, and so does listing more than
 * one operator; A and B are portable, C mobile, D, E and F fixed; the power multiplier gives the power (x5 QRP, x2 LOW, x1 HIGH).
 * @type {Record<string, (c: Contest, lg: Log) => string>}
 */
export const HEADER = {
  'fd-operator': (c, lg) => {
    const cf = lg.cfg || {};
    return cf.fdop || (fdGroup(lg) || operatorCalls(cf).length > 1 ? 'MULTI-OP' : 'SINGLE-OP');
  },
  'fd-power': (c, lg) => ({ 5: 'QRP', 1: 'HIGH' })[/** @type {1|5} */ (+(lg.cfg || {}).fdp)] || 'LOW',
  'fd-station': (c, lg) => ({ A: 'PORTABLE', B: 'PORTABLE', C: 'MOBILE' })[/** @type {'A'} */ ((/^\d+([A-F])/.exec((lg.cfg || {}).fdc || '') || [0, 'D'])[1])] || 'FIXED',
};

/**
 * Sent exchange part sources (`exchange.sent`).
 * @type {Record<string, (c: Contest, lg: Log, n: number) => string|undefined>}
 */
export const SENT = {
  grid: (c, lg) => myGrid(c, lg),
  serial: (c, lg, n) => String(n),
};

/**
 * Score methods (`score.method`). Each returns the score and the values its text template can use.
 * @type {Record<string, (T: Tally, c: Contest, lg: Log) => {score: number, vars: Record<string, string|number>}>}
 */
export const SCORE = {
  'points-times-multipliers': (T) => ({ score: T.points * T.multipliers, vars: {} }),
  /* ARRL VHF: a rover also counts each grid it operated from as a multiplier. */
  'points-times-multipliers-plus-rover-grids': (T, c, lg) => {
    const rover = isRover(c, lg), m = T.multipliers + (rover ? T.ownGrids : 0);
    return { score: T.points * m, vars: { multipliers: m, rover: rover ? fill(c.score.roverText || '', { own: T.ownGrids }) : '' } };
  },
  points: (T) => ({ score: T.points, vars: {} }),
  'points-plus-per-multiplier': (T, c) => ({ score: T.points + (c.score.perMultiplier || 0) * T.multipliers, vars: {} }),
  /* Field Day: the power multiplier chosen in setup (cfg[score.config]), else score.default. */
  'points-times-power-multiplier': (T, c, lg) => {
    const m = +(lg.cfg || {})[c.score.config || 'fdp'] || c.score.default || 2;
    return { score: T.points * m, vars: { power: m } };
  },
  /* Winter Field Day: objective multipliers add up, plus 1, and multiply the contact points. */
  'winter-field-day-objectives': (T, c, lg) => {
    const { got } = winterFieldDayObjectives(c, T, lg);
    const om = [...got].reduce((a, k) => a + ((c.objectives || []).find((o) => o.id === k) || { multiplier: 0 }).multiplier, 0);
    return { score: T.points * (om + 1), vars: { objectives: om } };
  },
};

/**
 * Winter Field Day objectives in force for a log: the ones ticked in setup, the ones that follow a setup value
 * (QRP from the QRP power category), any they imply, and the band and mode ones counted from the log
 * (non-dupe contacts inside the contest window and the category).
 * @param {Contest} contest @param {Tally} T @param {Log} log
 * @returns {{got: Set<string>, bands: number}}
 */
export function winterFieldDayObjectives(contest, T, log) {
  const objs = contest.objectives || [], cfg = log.cfg || {};
  const auto = new Set(objs.filter((o) => o.auto || o.setup).map((o) => o.id));
  const got = new Set((cfg.obj || []).filter((/** @type {string} */ k) => !auto.has(k)));
  for (const o of objs) if (o.setup && Object.entries(o.setup).every(([k, v]) => cfg[k] === v)) got.add(o.id);
  for (const o of objs) if (o.implies && got.has(o.id)) for (const k of o.implies) got.add(k);
  const real = T.contacts.filter((q) => !q.dupe && !q.practice && !q.outside), per = /** @type {Record<string, number>} */ ({});
  for (const q of real) per[q.band] = (per[q.band] || 0) + 1;
  const nb = Object.values(per).filter((n) => n >= 3).length;
  const groups = new Set(real.map((q) => (modeGroup(q.mode) === 'RY' ? 'DG' : modeGroup(q.mode)))).size;
  for (const o of objs) {
    if (!o.auto) continue;
    if (o.auto.bandsWithThree && nb >= o.auto.bandsWithThree) got.add(o.id);
    if (o.auto.modeGroups && groups >= o.auto.modeGroups) got.add(o.id);
  }
  return { got, bands: nb };
}

/**
 * Points for one contact (`points`).
 * @param {Contest} c @param {Contact} q
 */
export function contactPoints(c, q) {
  const p = c.points;
  if (p.fixed !== undefined) return p.fixed;
  if (p.distance) return (distanceKm((q.s || [])[0], (q.x || [])[0]) || 0) * ((p.byBand || {})[q.band] ?? p.default);
  if (p.byBand) return p.byBand[q.band] ?? p.default;
  if (p.byMode) return p.byMode[q.mode] ?? p.default;
  if (p.byModeGroup) return p.byModeGroup[modeGroup(q.mode)] ?? p.default;
  throw new Error(`${c.id}: no points rule`);
}

/**
 * Fill placeholders in a text template. {name} is the value; {name:word} is the value and the word, plural unless the
 * value is 1 ({points:point} is "1 point" or "2 points"); {name:word/words} gives the plural when it isn't word + s.
 */
export function fill(/** @type {string} */ text, /** @type {Record<string, unknown>} */ vars) {
  return text.replace(/\{(\w+)(?::([^}/]+)(?:\/([^}]+))?)?\}/g, (m, k, one, many) => {
    if (!(k in vars)) return m;
    const v = vars[k];
    return one === undefined ? String(v) : `${v} ${v === 1 ? one : many ?? one + 's'}`;
  });
}
