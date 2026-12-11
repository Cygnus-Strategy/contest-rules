// contest-rules engine: validate a contact, tally a log, write Cabrillo and a dupe sheet.
// Pure functions. No DOM, no storage, no network and no clock: every time comes from the log itself.

import { distanceKm, gridCenter } from './geo.js';
import { dxcc, dxccEntity } from './dxcc.js';
import {
  CALL_RULE, HEADER, SCORE, SENT, WHEN, WHEN_NUMBER, baseCall, category, contactPoints, fill, isRover, modeGroup, myGrid,
  operatorCalls, operatorsField, outsideCategory, winterFieldDayObjectives,
} from './named.js';

export { distanceKm, gridCenter, baseCall, category, dxcc, dxccEntity, isRover, modeGroup, operatorCalls, operatorsField, outsideCategory, winterFieldDayObjectives };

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
 * @typedef {Contact & {dupe: boolean, mult: boolean, practice: boolean, outside: boolean, check?: string}} ScoredContact
 *   `check` is set when the multiplier rule wants the operator to look again (see KeyPart in named.js): 'dxcc-unknown',
 *   'location-expected' or 'itu-region'.
 * @typedef {Object} Tally
 * @property {number} points
 * @property {number} multipliers
 * @property {number} ownGrids    Distinct grids sent from (counts for ARRL VHF rovers).
 * @property {Record<string, number>} byBand  Scoring contacts per band.
 * @property {ScoredContact[]} contacts  Copies of the log's contacts in time order, flagged.
 * @property {number} score
 * @property {string} description
 * @property {number} outside     Contest contacts on a band or mode the category doesn't allow (not counted).
 * @property {number} count       Contacts that count: inside the operating windows and the category, not dupes.
 * @property {number} practiceCount  Every contact logged outside the operating windows (Callboard shows it as a separate count).
 * @property {number} scoreMultipliers  The multiplier the score uses (an ARRL VHF rover's own grids included).
 * @property {{score: number, description: string, points: number, multipliers: number, contacts: number}} practice
 *   The practice contacts scored on their own. Never part of the score; Callboard shows it before the contest.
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
 * The serial number to send next: one more than the highest serial already sent, counting contest contacts
 * and practice contacts apart (a contact at time t is practice when t is outside the operating windows).
 * Without t the contact is taken as a contest contact. Deleting an earlier contact doesn't reuse its number.
 * @param {Contest} contest @param {Log} log @param {number|string} [t]
 */
export function nextSerial(contest, log, t) {
  const i = contest.exchange.sent.findIndex((/** @type {any} */ p) => p === 'serial' || (p && p.serialWhen !== undefined));
  if (i < 0) return log.qsos.length + 1;
  const practice = t !== undefined && !inWindow(contest, log, t);
  return 1 + log.qsos.reduce((m, q) => {
    const v = (q.s || [])[i] || '';
    return !inWindow(contest, log, q.t) === practice && /^\d+$/.test(v) ? Math.max(m, +v) : m;
  }, 0);
}

/**
 * The exchange this station sends for contact number n (1 for the first contact; see nextSerial).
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
      if (k && pr.byCategory && pr.byCategory[k.id]) return pr.byCategory[k.id];
      if (k && k.cabrillo && k.cabrillo.assisted === 'ASSISTED' && pr.assisted) return pr.assisted;
      return pr.byPower[cfg.power] || pr.default;
    }
    if (p.config) return p.serialWhen !== undefined && cfg[p.config] === p.serialWhen ? String(n) : cfg[p.config];
    throw new Error(`${contest.id}: unknown sent part ${JSON.stringify(p)}`);
  });
}

const SKIP = Symbol('skip');
/**
 * Build a dupe or multiplier key from its parts, joined with '|'. Null when a part says the contact is no multiplier.
 * A part's `check` goes in info.check.
 * @returns {string|null}
 */
function key(/** @type {Contest} */ c, /** @type {any[]} */ parts, /** @type {Contact} */ q, /** @type {Log} */ lg, /** @type {{check?: string}} */ info = {}) {
  const out = [];
  for (const p of parts) {
    let v;
    if (typeof p === 'string') {
      v = p === 'band' ? q.band : p === 'mode' ? q.mode : p === 'modeGroup' ? modeGroup(q.mode)
        : p === 'call' ? q.call : p === 'baseCall' ? baseCall(q.call) : undefined;
      if (v === undefined) throw new Error(`${c.id}: unknown key part ${p}`);
    } else {
      if (p.when && !WHEN[/** @type {keyof WHEN} */ (p.when)](c, lg, q)) v = SKIP;
      else {
        v = ('exchange' in p ? q.x : q.s)[p.exchange ?? p.sent];
        if (v !== undefined && p.chars) v = v.slice(0, p.chars);
        if (p.whenNumber && /^\d+$/.test(v)) {
          const r = WHEN_NUMBER[p.whenNumber](q, v, c);
          if (r && typeof r === 'object') { info.check = r.check; v = r.key; } else v = r;
          if (v === null) return null;
        }
        if (p.callRule && v !== undefined) v = CALL_RULE[p.callRule](v, q, c);
      }
    }
    if (v !== SKIP) out.push(v ?? '');
  }
  return out.join('|');
}

/** The dupe key of a contact: two contacts with the same key are dupes. */
export const dupeKey = (/** @type {Contest} */ c, /** @type {Contact} */ q, /** @type {Log} */ lg) => /** @type {string} */ (key(c, c.dupe, q, lg));

/**
 * The multiplier key of a contact, or null when it can't be a multiplier. When the rule wants the operator to look
 * again (an unknown DXCC prefix, say), out.check says why.
 * @param {Contest} c @param {Contact} q @param {Log} lg @param {{check?: string}} [out]
 */
export function multiplierKey(c, q, lg, out = {}) {
  const m = c.multiplier;
  if (!m || !m.key) return null;
  if (m.skip && ('exchange' in m.skip ? q.x : q.s)[m.skip.exchange ?? m.skip.sent] === m.skip.equals) return null;
  return key(c, m.key, q, lg, out) || null;
}

/** True when q repeats an accepted contact: same dupe key and, with `rework`, neither station has moved far enough. */
function isDupe(/** @type {Contest} */ c, /** @type {Log} */ lg, /** @type {Contact} */ q, /** @type {Map<string, Contact[]>} */ seen) {
  const prev = seen.get(dupeKey(c, q, lg));
  if (!prev) return false;
  if (!c.rework) return true;
  const near = (/** @type {string} */ a, /** @type {string} */ b) => (distanceKm(a, b) || 0) < c.rework.minKm;
  return prev.some((o) => near((o.s || [])[0], (q.s || [])[0]) && near((o.x || [])[0], (q.x || [])[0]));
}

/** Score one group of contacts (contest or practice) on its own: dupes and multipliers never cross groups. */
function scoreGroup(/** @type {Contest} */ contest, /** @type {Log} */ log, /** @type {ScoredContact[]} */ contacts) {
  const seen = /** @type {Map<string, Contact[]>} */ (new Map()), mults = new Set(), own = new Set(), byBand = /** @type {Record<string, number>} */ ({});
  let points = 0, n = 0;
  for (const q of contacts) {
    q.dupe = isDupe(contest, log, q, seen);
    if (q.dupe) continue;
    const k = dupeKey(contest, q, log);
    (seen.get(k) || seen.set(k, []).get(k) || []).push(q);
    n++;
    points += contactPoints(contest, q);
    const mk = multiplierKey(contest, q, log);
    if (mk && !mults.has(mk)) { q.mult = true; mults.add(mk); }
    byBand[q.band] = (byBand[q.band] || 0) + 1;
    own.add((q.s || [])[0]);
  }
  /** @type {Tally} */
  const T = { points, multipliers: mults.size, ownGrids: own.size, byBand, contacts, score: 0, description: '', outside: 0, count: n, practiceCount: 0, scoreMultipliers: mults.size, practice: /** @type {any} */ (null) };
  const method = SCORE[contest.score.method];
  if (!method) throw new Error(`${contest.id}: unknown score method ${contest.score.method}`);
  const { score, vars } = method(T, contest, log);
  T.score = score;
  if (typeof vars.multipliers === 'number') T.scoreMultipliers = vars.multipliers;
  T.description = fill(contest.score.text, { points: T.points, multipliers: T.multipliers, own: T.ownGrids, ...vars });
  return { T, seen, mults, n };
}

/** tally() plus the dupe and multiplier sets of each group, for validate(). */
function run(/** @type {Contest} */ contest, /** @type {Log} */ log) {
  const contacts = log.qsos.map((q) => /** @type {ScoredContact} */ ({ ...q })).sort((a, b) => toMs(a.t) - toMs(b.t));
  for (const q of contacts) {
    q.dupe = false; q.mult = false; q.practice = !inWindow(contest, log, q.t); q.outside = outsideCategory(contest, log, q);
    const out = {};
    multiplierKey(contest, q, log, out);
    if (out.check) q.check = out.check; else delete q.check;
  }
  const live = scoreGroup(contest, log, contacts.filter((q) => !q.practice && !q.outside));
  const prac = scoreGroup(contest, log, contacts.filter((q) => q.practice && !q.outside));
  const T = live.T;
  T.contacts = contacts;
  T.outside = contacts.filter((q) => q.outside && !q.practice).length;
  T.practiceCount = contacts.filter((q) => q.practice).length;
  if (T.outside) T.description += ` (${T.outside} ${T.outside === 1 ? 'contact' : 'contacts'} outside your category not counted)`;
  T.practice = { score: prac.T.score, description: prac.T.description, points: prac.T.points, multipliers: prac.T.multipliers, contacts: prac.n };
  return { T, live, prac };
}

/**
 * Score a log. Contacts are taken in time order; the first of each dupe key scores, later ones are dupes.
 * Only contacts inside the operating windows count. Practice contacts (outside them) are flagged and scored on
 * their own in T.practice, so they never make a contest contact a dupe or take a multiplier. Contacts on a band
 * or mode the category doesn't allow are flagged `outside` and not counted.
 * @param {Contest} contest @param {Log} log
 * @returns {Tally}
 */
export function tally(contest, log) {
  return run(contest, log).T;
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
 * The contact is checked against the contest contacts, or against the practice contacts when contact.t is given and
 * falls outside the operating windows.
 * Values are expected upper case, as Callboard's entry fields make them. A 'list' error is a warning Callboard lets
 * the operator override; 'missing' and 'bad' block logging.
 * `check` is '' or why the multiplier rule wants the operator to look again (see ScoredContact).
 * `sent` is the exchange this station would send for it, and `worked` the contacts already logged in its group with
 * the same dupe key (with `rework`, the contact may still be new; Callboard uses them to hint at a rover who moved).
 * @param {Contest} contest @param {Log} log
 * @param {{call: string, x?: string[], band: string, mode?: string, t?: number|string}} contact
 */
export function validate(contest, log, contact) {
  const mode = contact.mode ?? log.mode ?? '';
  const recv = contest.exchange.received;
  const x = recv.map((/** @type {any} */ f, /** @type {number} */ i) => (contact.x || [])[i] || (f.default ? f.default[mode] ?? f.default['*'] : ''));
  const fields = recv.map((/** @type {any} */ f, /** @type {number} */ i) => ({ id: f.id, value: x[i], error: fieldError(f, x[i]) }));
  /** @type {Contact} */
  const q = { t: contact.t ?? 0, band: contact.band, mode, call: contact.call, x, s: sentExchange(contest, { ...log, mode }, nextSerial(contest, log, contact.t)) };
  const { live, prac } = run(contest, log), g = contact.t !== undefined && !inWindow(contest, log, contact.t) ? prac : live;
  const out = /** @type {{check?: string}} */ ({}), mk = multiplierKey(contest, q, log, out);
  return {
    sent: q.s,
    worked: (g.seen.get(dupeKey(contest, q, log)) || []).map((o) => ({ ...o })),
    call: new RegExp(contest.shared.patterns.call).test(contact.call) ? 'ok' : 'bad',
    exchange: x,
    fields,
    dupe: isDupe(contest, log, q, g.seen),
    newMultiplier: !!(mk && !g.mults.has(mk)),
    check: out.check || '',
  };
}

const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');

/**
 * Write the Cabrillo 3.0 log. CRLF line endings, as Callboard writes it. OPERATORS is every operator's call from setup
 * (cfg.ops) when the category asks for them (operatorsField), else the station's call. CLAIMED-SCORE is the contest score
 * (never practice); contacts outside the category are left out. A rover's GRID-LOCATOR is the grid of its first
 * contact in the file.
 * @param {Contest} contest @param {Log} log
 * @param {{includePractice?: boolean, createdBy?: string}} [opts]  includePractice defaults to true (Callboard's default).
 */
export function cabrillo(contest, log, opts = {}) {
  const { includePractice = true, createdBy = 'Callboard' } = opts;
  const T = tally(contest, log), qs = T.contacts.filter((q) => (includePractice || !q.practice) && !q.outside);
  const cab = contest.cabrillo, cf = log.cfg || {}, k = (category(contest, log) || {}).cabrillo || {};
  const ops = operatorsField(contest, log) ? operatorCalls(cf) : [];
  const out = ['START-OF-LOG: 3.0', 'CONTEST: ' + cab.contest, 'CALLSIGN: ' + (cf.call || '')];
  if (Array.isArray(cab.headers)) {
    for (const h of cab.headers) {
      const v = h.fixed !== undefined ? h.fixed : h.named ? HEADER[h.named](contest, log) : cf[h.config] || h.default || '';
      out.push(h.tag + ': ' + v);
    }
  } else {
    out.push('LOCATION: ' + (cf[cab.location || 'sec'] || ''), 'CATEGORY-OPERATOR: ' + (k.operator || (ops.length > 1 ? 'MULTI-OP' : 'SINGLE-OP')));
    if (k.assisted) out.push('CATEGORY-ASSISTED: ' + k.assisted);
    else if (cab.assistedDefault) out.push('CATEGORY-ASSISTED: ' + cab.assistedDefault);
    if (k.band) out.push('CATEGORY-BAND: ' + k.band);
    if (k.mode) out.push('CATEGORY-MODE: ' + k.mode);
    const pw = k.power || cf.power;
    if (pw) out.push('CATEGORY-POWER: ' + pw);
    if (k.station) out.push('CATEGORY-STATION: ' + k.station);
    out.push('CATEGORY-TRANSMITTER: ' + (k.transmitter || 'ONE'));
    const grid = isRover(contest, log) ? ((qs.find((q) => q.s && q.s[0]) || { s: [log.myGrid] }).s || [])[0] : cf.grid;
    if (cab.gridLocator && grid) out.push('GRID-LOCATOR: ' + grid);
  }
  out.push('CLAIMED-SCORE: ' + T.score);
  if (cf.club) out.push('CLUB: ' + cf.club);
  // Cabrillo 3.0: OPERATORS lines are at most 75 characters; a long list continues on more OPERATORS lines.
  const opLines = [];
  for (const o of ops.length ? ops : [cf.call || '']) {
    if (opLines.length && opLines[opLines.length - 1].length + 1 + o.length <= 75) opLines[opLines.length - 1] += ' ' + o;
    else opLines.push('OPERATORS: ' + o);
  }
  out.push(...opLines, 'NAME: ' + (cf.name || ''), 'EMAIL: ' + (cf.email || ''), 'CREATED-BY: ' + createdBy);
  for (const q of qs) {
    const d = new Date(toMs(q.t)), fr = contest.shared.bands[q.band].cabrillo;
    const mode = cab.qsoMode === 'mode-group' ? modeGroup(q.mode) : q.mode;
    out.push(`QSO: ${fr.padStart(5)} ${mode} ${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}${pad(d.getUTCMinutes())} ${(cf.call || '').padEnd(13)} ${q.s.join(' ')} ${q.call.padEnd(13)} ${q.x.join(' ')}`);
  }
  out.push(cab.endOfLogTrailingSpace ? 'END-OF-LOG: ' : 'END-OF-LOG:');
  return out.join('\r\n') + '\r\n';
}

/**
 * Field Day dupe sheet: non-dupe calls grouped by band and mode group, each group sorted. Groups go in the
 * contest's band order, then phone, CW, digital (FD rules 8.4.2: sorted by band and mode). Each call appears once
 * per group, even when practice contacts are included.
 * @param {Contest} contest @param {Log} log
 * @param {{includePractice?: boolean}} [opts]
 */
export function dupeSheet(contest, log, opts = {}) {
  const { includePractice = true } = opts;
  const T = tally(contest, log), cf = log.cfg || {}, g = /** @type {Record<string, string[]>} */ ({}), ord = /** @type {Record<string, number>} */ ({});
  for (const q of T.contacts) {
    if (q.dupe || q.outside || (!includePractice && q.practice)) continue;
    const k = contest.shared.bands[q.band].name + ' ' + contest.shared.modes[modeGroup(q.mode)];
    ord[k] = contest.bands.indexOf(q.band) * 10 + ['PH', 'CW', 'DG'].indexOf(modeGroup(q.mode));
    if (!(g[k] = g[k] || []).includes(q.call)) g[k].push(q.call);
  }
  const head = sentExchange(contest, log, 1).map((v) => `${v}`).join(' ');
  return `Dupe sheet · ${cf.call} · ${head}\r\n` + Object.keys(g).sort((a, b) => ord[a] - ord[b]).map((k) => `\r\n${k} (${g[k].length})\r\n` + g[k].sort().join('  ')).join('\r\n') + '\r\n';
}
