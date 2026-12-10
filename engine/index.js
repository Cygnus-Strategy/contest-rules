// contest-rules engine: validate a contact, tally a log, write Cabrillo and a dupe sheet.
// Pure functions. No DOM, no storage, no network and no clock: every time comes from the log itself.

import { distanceKm, gridCenter } from './geo.js';
import {
  SCORE, SENT, WHEN, WHEN_NUMBER, category, contactPoints, fill, isRover, modeGroup, myGrid, winterFieldDayObjectives,
} from './named.js';

export { distanceKm, gridCenter, category, isRover, modeGroup, winterFieldDayObjectives };

/**
 * A contact as Callboard stores it.
 * @typedef {Object} Contact
 * @property {string|number} [id]
 * @property {number|string} t   Time in UTC: milliseconds since 1970, or an ISO 8601 string.
 * @property {string} band       Band id from data/shared.yaml, like '144' or '1.2G'.
 * @property {string} mode       PH, FM, CW, DG or RY.
 * @property {string} call       Their call, upper case.
 * @property {string[]} x        Exchange received, one entry per field in exchange.received.
 * @property {string[]} s        Exchange sent, as sentExchange() returned it when the contact was logged.
 */

/**
 * A log as Callboard stores it.
 * @typedef {Object} Log
 * @property {number} [year]     Which edition to score against. Defaults to the contest's last edition.
 * @property {Record<string, any>} cfg  Setup: call, grid, sec, name, email, club, cat, power, and the contest's own keys.
 * @property {string} [myGrid]   A rover's current grid.
 * @property {string} [mode]     The mode selected now (used for a sent RST).
 * @property {Contact[]} qsos
 */

/**
 * A contest file after resolveContest(): exchange lists expanded and shared tables attached.
 * @typedef {Record<string, any> & {id: string, shared: Shared}} Contest
 */

/**
 * @typedef {Object} Shared
 * @property {Record<string, {name: string, cabrillo: string}>} bands
 * @property {Record<string, string>} modes
 * @property {Record<string, string>} patterns
 * @property {Record<string, any>} lists
 */

/**
 * @typedef {Contact & {dupe: boolean, mult: boolean, practice: boolean}} ScoredContact
 * @typedef {Object} Tally
 * @property {number} points
 * @property {number} multipliers
 * @property {number} ownGrids    Distinct grids sent from (counts for ARRL VHF rovers).
 * @property {Record<string, number>} byBand  Scoring contacts per band.
 * @property {ScoredContact[]} contacts  Copies of the log's contacts in time order, flagged.
 * @property {number} score
 * @property {string} description
 */

const toMs = (/** @type {number|string} */ t) => (typeof t === 'number' ? t : Date.parse(t));

/**
 * Expand a contest file's list references and attach the shared tables.
 * @param {Record<string, any>} raw  Parsed contests/<id>.yaml
 * @param {Shared} shared            Parsed data/shared.yaml
 * @returns {Contest}
 */
export function resolveContest(raw, shared) {
  const listValues = (/** @type {string} */ name) => {
    const l = shared.lists[name];
    if (!l) throw new Error(`${raw.id}: unknown list ${name}`);
    return l.values || l.groups.flatMap((/** @type {{values: string[]}} */ g) => g.values);
  };
  const received = raw.exchange.received.map((/** @type {any} */ f) =>
    f.lists || f.values ? { ...f, allowed: [...(f.lists || []).flatMap(listValues), ...(f.values || [])] } : { ...f });
  return { ...raw, exchange: { ...raw.exchange, received }, shared };
}

/**
 * The edition a log is scored against.
 * @param {Contest} contest @param {Log} [log]
 */
export function edition(contest, log) {
  const eds = contest.editions;
  return (log && log.year && eds.find((/** @type {any} */ e) => e.year === log.year)) || eds[eds.length - 1];
}

/** True when time t is inside one of the edition's operating windows (end minute included). */
export function inWindow(/** @type {Contest} */ contest, /** @type {Log} */ log, /** @type {number|string} */ t) {
  const ms = toMs(t);
  return edition(contest, log).windows.some((/** @type {any} */ w) => ms >= toMs(w.start) && ms <= toMs(w.end));
}

/**
 * The exchange this station sends for contact number n (1 for the first contact).
 * @param {Contest} contest @param {Log} log @param {number} n
 * @returns {(string|undefined)[]}
 */
export function sentExchange(contest, log, n) {
  const cfg = log.cfg || {};
  return contest.exchange.sent.map((/** @type {any} */ p) => {
    if (typeof p === 'string') return SENT[p](contest, log, n);
    if (p.fixed !== undefined) return p.fixed;
    if (p.byMode) return p.byMode[log.mode || ''] ?? p.byMode['*'];
    if (p.precedence) {
      const pr = p.precedence, k = category(contest, log);
      if (k && k.cabrillo && k.cabrillo.assisted === 'ASSISTED' && pr.assisted) return pr.assisted;
      return pr.byPower[cfg.power] || pr.default;
    }
    if (p.config) return p.serialWhen !== undefined && cfg[p.config] === p.serialWhen ? String(n) : cfg[p.config];
    throw new Error(`${contest.id}: unknown sent part ${JSON.stringify(p)}`);
  });
}

const SKIP = Symbol('skip');
/** Build a dupe or multiplier key from its parts, joined with '|'. */
function key(/** @type {Contest} */ c, /** @type {any[]} */ parts, /** @type {Contact} */ q, /** @type {Log} */ lg) {
  const out = [];
  for (const p of parts) {
    let v;
    if (typeof p === 'string') {
      v = p === 'band' ? q.band : p === 'mode' ? q.mode : p === 'modeGroup' ? modeGroup(q.mode)
        : p === 'call' ? q.call : p === 'baseCall' ? q.call.split('/')[0] : undefined;
      if (v === undefined) throw new Error(`${c.id}: unknown key part ${p}`);
    } else {
      if (p.when && !WHEN[/** @type {keyof WHEN} */ (p.when)](c, lg, q)) v = SKIP;
      else {
        v = ('exchange' in p ? q.x : q.s)[p.exchange ?? p.sent];
        if (v !== undefined && p.chars) v = v.slice(0, p.chars);
        if (p.whenNumber && /^\d+$/.test(v)) v = WHEN_NUMBER[/** @type {keyof WHEN_NUMBER} */ (p.whenNumber)](q);
      }
    }
    if (v !== SKIP) out.push(v ?? '');
  }
  return out.join('|');
}

/** The dupe key of a contact: two contacts with the same key are dupes. */
export const dupeKey = (/** @type {Contest} */ c, /** @type {Contact} */ q, /** @type {Log} */ lg) => key(c, c.dupe, q, lg);

/** The multiplier key of a contact, or null when it can't be a multiplier. */
export function multiplierKey(/** @type {Contest} */ c, /** @type {Contact} */ q, /** @type {Log} */ lg) {
  const m = c.multiplier;
  if (!m || !m.key) return null;
  if (m.skip && ('exchange' in m.skip ? q.x : q.s)[m.skip.exchange ?? m.skip.sent] === m.skip.equals) return null;
  return key(c, m.key, q, lg) || null;
}

/**
 * Score a log. Contacts are taken in time order; the first of each dupe key scores, later ones are dupes.
 * Contacts outside the operating windows are flagged practice but still counted, as Callboard does today.
 * @param {Contest} contest @param {Log} log
 * @returns {Tally}
 */
export function tally(contest, log) {
  const seen = new Set(), mults = new Set(), own = new Set(), byBand = /** @type {Record<string, number>} */ ({});
  let points = 0;
  const contacts = log.qsos.map((q) => /** @type {ScoredContact} */ ({ ...q })).sort((a, b) => toMs(a.t) - toMs(b.t));
  for (const q of contacts) {
    const k = dupeKey(contest, q, log);
    q.dupe = seen.has(k); q.mult = false; q.practice = !inWindow(contest, log, q.t);
    if (q.dupe) continue;
    seen.add(k);
    points += contactPoints(contest, q);
    const mk = multiplierKey(contest, q, log);
    if (mk && !mults.has(mk)) { q.mult = true; mults.add(mk); }
    byBand[q.band] = (byBand[q.band] || 0) + 1;
    own.add((q.s || [])[0]);
  }
  /** @type {Tally} */
  const T = { points, multipliers: mults.size, ownGrids: own.size, byBand, contacts, score: 0, description: '' };
  const method = SCORE[contest.score.method];
  if (!method) throw new Error(`${contest.id}: unknown score method ${contest.score.method}`);
  const { score, vars } = method(T, contest, log);
  T.score = score;
  T.description = fill(contest.score.text, { points: T.points, multipliers: T.multipliers, own: T.ownGrids, ...vars });
  return T;
}

/**
 * Check one exchange field. '' when it's fine, 'missing', 'bad' (wrong shape) or 'list' (not a known value).
 * @param {any} field  An entry of contest.exchange.received
 * @param {string} v
 */
export function fieldError(field, v) {
  if (!v) return 'missing';
  if (field.pattern && !new RegExp(field.pattern).test(v)) return 'bad';
  if (field.allowed && !field.allowed.includes(v) && !(field.orNumber && /^\d{1,4}$/.test(v))) return 'list';
  return '';
}

/**
 * Check a contact before it is logged: call shape, each exchange field (after defaults such as RST), dupe and new multiplier.
 * Values are expected upper case, as Callboard's entry fields make them. A 'list' error is a warning Callboard lets
 * the operator override; 'missing' and 'bad' block logging.
 * @param {Contest} contest @param {Log} log
 * @param {{call: string, x?: string[], band: string, mode?: string}} contact
 */
export function validate(contest, log, contact) {
  const mode = contact.mode ?? log.mode ?? '';
  const recv = contest.exchange.received;
  const x = recv.map((/** @type {any} */ f, /** @type {number} */ i) => (contact.x || [])[i] || (f.default ? f.default[mode] ?? f.default['*'] : ''));
  const fields = recv.map((/** @type {any} */ f, /** @type {number} */ i) => ({ id: f.id, value: x[i], error: fieldError(f, x[i]) }));
  const q = { t: 0, band: contact.band, mode, call: contact.call, x, s: sentExchange(contest, { ...log, mode }, log.qsos.length + 1) };
  const T = tally(contest, log), live = T.contacts.filter((o) => !o.dupe);
  const keys = new Set(live.map((o) => dupeKey(contest, o, log)));
  const mks = new Set(live.map((o) => multiplierKey(contest, o, log)));
  const mk = multiplierKey(contest, /** @type {Contact} */ (q), log);
  return {
    call: new RegExp(contest.shared.patterns.call).test(contact.call) ? 'ok' : 'bad',
    exchange: x,
    fields,
    dupe: keys.has(dupeKey(contest, /** @type {Contact} */ (q), log)),
    newMultiplier: !!(mk && !mks.has(mk)),
  };
}

const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');

/**
 * Write the Cabrillo 3.0 log. CRLF line endings, as Callboard writes it.
 * @param {Contest} contest @param {Log} log
 * @param {{includePractice?: boolean, createdBy?: string}} [opts]  includePractice defaults to true (Callboard's default).
 */
export function cabrillo(contest, log, opts = {}) {
  const { includePractice = true, createdBy = 'Callboard' } = opts;
  const T = tally(contest, log), qs = T.contacts.filter((q) => includePractice || !q.practice);
  const cab = contest.cabrillo, cf = log.cfg || {}, k = (category(contest, log) || {}).cabrillo || {};
  const out = ['START-OF-LOG: 3.0', 'CONTEST: ' + cab.contest, 'CALLSIGN: ' + (cf.call || '')];
  if (Array.isArray(cab.headers)) {
    for (const h of cab.headers) out.push(h.tag + ': ' + (cf[h.config] || h.default || ''));
  } else {
    out.push('LOCATION: ' + (cf[cab.location || 'sec'] || ''), 'CATEGORY-OPERATOR: ' + (k.operator || 'SINGLE-OP'));
    if (k.assisted) out.push('CATEGORY-ASSISTED: ' + k.assisted);
    else if (cab.assistedDefault) out.push('CATEGORY-ASSISTED: ' + cab.assistedDefault);
    if (k.band) out.push('CATEGORY-BAND: ' + k.band);
    if (k.mode) out.push('CATEGORY-MODE: ' + k.mode);
    const pw = k.power || cf.power;
    if (pw) out.push('CATEGORY-POWER: ' + pw);
    if (k.station) out.push('CATEGORY-STATION: ' + k.station);
    out.push('CATEGORY-TRANSMITTER: ONE');
    if (cab.gridLocator && cf.grid) out.push('GRID-LOCATOR: ' + cf.grid);
  }
  out.push('CLAIMED-SCORE: ' + T.score);
  if (cf.club) out.push('CLUB: ' + cf.club);
  out.push('OPERATORS: ' + (cf.call || ''), 'NAME: ' + (cf.name || ''), 'EMAIL: ' + (cf.email || ''), 'CREATED-BY: ' + createdBy);
  for (const q of qs) {
    const d = new Date(toMs(q.t)), fr = contest.shared.bands[q.band].cabrillo;
    const mode = cab.qsoMode === 'mode-group' ? modeGroup(q.mode) : q.mode;
    out.push(`QSO: ${fr.padStart(5)} ${mode} ${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}${pad(d.getUTCMinutes())} ${(cf.call || '').padEnd(13)} ${q.s.join(' ')} ${q.call.padEnd(13)} ${q.x.join(' ')}`);
  }
  out.push(cab.endOfLogTrailingSpace ? 'END-OF-LOG: ' : 'END-OF-LOG:');
  return out.join('\r\n') + '\r\n';
}

/**
 * Field Day dupe sheet: non-dupe calls grouped by band and mode group, each group sorted.
 * @param {Contest} contest @param {Log} log
 * @param {{includePractice?: boolean}} [opts]
 */
export function dupeSheet(contest, log, opts = {}) {
  const { includePractice = true } = opts;
  const T = tally(contest, log), cf = log.cfg || {}, g = /** @type {Record<string, string[]>} */ ({});
  for (const q of T.contacts) {
    if (q.dupe || (!includePractice && q.practice)) continue;
    const k = contest.shared.bands[q.band].name + ' ' + contest.shared.modes[modeGroup(q.mode)];
    (g[k] = g[k] || []).push(q.call);
  }
  const head = sentExchange(contest, log, 1).map((v) => `${v}`).join(' ');
  return `Dupe sheet · ${cf.call} · ${head}\r\n` + Object.keys(g).map((k) => `\r\n${k} (${g[k].length})\r\n` + g[k].sort().join('  ')).join('\r\n') + '\r\n';
}
