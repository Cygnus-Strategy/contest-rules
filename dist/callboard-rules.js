/*! contest-rules 1.2.0 | BSD-3-Clause | https://github.com/Cygnus-Strategy/contest-rules
 * Built by scripts/build.js from engine/, contests/ and data/. Do not edit: change the sources and build again.
 *
 * The DXCC prefix table (shared.dxcc) is from Big CTY 2026-11-30 (VERSION entity Samoa, 5W), by Jim Reisert AD1C, country-files.com:
 * MIT License. Copyright © 1994- Permission is hereby granted, free of charge, to any person obtaining a copy of
 * this software and associated documentation files (the “Software”), to deal in the Software without
 * restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do
 * so, subject to the following conditions: The above copyright notice and this permission notice shall be
 * included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT
 * WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
 * LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
 * FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
(() => {
'use strict';
const __geo = (() => {
// Maidenhead grid helpers. Pure functions, no dependencies.

const GRID4 = /^[A-R]{2}[0-9]{2}$/;

function gridCenter(g) {
  const lon0 = (g.charCodeAt(0) - 65) * 20 - 180 + +g[2] * 2;
  const lat0 = (g.charCodeAt(1) - 65) * 10 - 90 + +g[3];
  return g.length >= 6
    ? [lat0 + (g.charCodeAt(5) - 65) * (2.5 / 60) + 1.25 / 60, lon0 + (g.charCodeAt(4) - 65) * (5 / 60) + 2.5 / 60]
    : [lat0 + 0.5, lon0 + 1];
}

function distanceKm(a, b) {
  if (!a || !b || !GRID4.test(a.slice(0, 4)) || !GRID4.test(b.slice(0, 4))) return null;
  const [la1, lo1] = gridCenter(a), [la2, lo2] = gridCenter(b), r = Math.PI / 180;
  const h = Math.sin((la2 - la1) * r / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin((lo2 - lo1) * r / 2) ** 2;
  return Math.max(1, Math.round(12742 * Math.asin(Math.sqrt(h))));
}
return { gridCenter, distanceKm };
})();
const __dxcc = (() => {
// Which DXCC entity a call is in, from data/dxcc.json (AD1C's Big CTY, MIT License; npm run dxcc refreshes it).
// Pure: the table comes in as an argument, and the lookup built from it is kept per table.

const BUILT = new WeakMap();

function table(data) {
  let t = BUILT.get(data);
  if (t) return t;
  t = { pre: new Map(), exact: new Map(), max: 0 };
  for (const e of data.entities) {
    for (const p of (e[4] || '').split(' ').filter(Boolean)) { t.pre.set(p, e); t.max = Math.max(t.max, p.length); }
    for (const c of (e[5] || '').split(' ').filter(Boolean)) t.exact.set(c, e);
  }
  BUILT.set(data, t);
  return t;
}

const MODIFIER = /^(P|M|QRP|QRPP|R|A|B|J|LH|LGT|JOTA|PM)$/;

function lookup(t, s, whole = true) {
  if (t.exact.has(s)) return t.exact.get(s);
  for (let i = Math.min(s.length, t.max); i > 0; i--) {
    const e = t.pre.get(s.slice(0, i));
    if (!e) continue;
    if (whole && e[1] === 'KG4' && !/^KG4[A-Z]{2}$/.test(s)) return t.pre.get('K') || t.pre.get('W');
    return e;
  }
  return null;
}

function dxcc(call, data) {
  const t = table(data), up = String(call || '').toUpperCase().replace(/[^A-Z0-9/]/g, '');
  if (t.exact.has(up)) return entity(t.exact.get(up));
  let parts = up.split('/').filter(Boolean);
  if (parts.length > 1 && parts.slice(1).includes('MM')) return { mm: true };
  if (parts.length > 1 && parts.slice(1).includes('AM')) return { am: true };
  if (parts.length > 1) parts = [parts[0], ...parts.slice(1).filter((p) => !MODIFIER.test(p))];
    let e = null;
  if (parts.length === 1) e = lookup(t, parts[0]);
  else {
    // The longer part is the call; on a tie the first part is the prefix (VP2E/W1AW).
    const base = parts.reduce((a, b) => (b.length >= a.length ? b : a), '');
    const other = parts.find((p) => p !== base) || '';
    if (/^\d$/.test(other)) {
      // A new call area: swap the digit of the call's prefix (JA1ABC/3 is looked up as JA3ABC).
      const m = /^([A-Z0-9]*?[A-Z])\d+(?=[A-Z]+$)/.exec(base) || /^([A-Z0-9]{1,3}?)\d/.exec(base);
      e = lookup(t, m ? m[1] + other + base.slice(m[0].length) : base);
    } else e = lookup(t, other, false);
  }
  return e ? entity(e) : { unknown: true };
}

const entity = (e) => ({ n: e[0], prefix: e[1], name: e[2], continent: e[3] });

function dxccEntity(n, data) {
  const e = data.entities.find((x) => x[0] === n);
  return e ? entity(e) : {};
}
return { dxcc, dxccEntity };
})();
const __named = (() => {
const {distanceKm} = __geo;
const {dxcc, dxccEntity} = __dxcc;
// Named rules: the parts of a contest the YAML can't say on its own.
// A contest file refers to these by name (for example `score.method` or `when`).
// Each one is small and pure. Add a new one here, add its name to the schema, and cover it with a fixture.

const modeGroup = (m) => (m === 'FM' ? 'PH' : m);

function callPrefix(call) {
  const m = /^([A-Z0-9]{1,3}?[0-9])/.exec(call.split('/')[0]);
  return m ? m[1] : call;
}

const baseCall = (call) => call.split('/').reduce((a, b) => (b.length > a.length ? b : a), '');

const isRoverCall = (call) => /\/R$/.test(call);

function category(contest, log) {
  const cats = contest.categories;
  if (!cats || !cats.length) return null;
  return cats.find((k) => k.id === (log.cfg || {}).cat) || cats[0];
}

const isRover = (contest, log) => !!(category(contest, log) || {}).rover;

const myGrid = (contest, log) => (isRover(contest, log) ? log.myGrid : (log.cfg || {}).grid);

const WHEN = {
  'their-call-is-rover': (c, lg, q) => isRoverCall(q.call),
  'my-log-is-rover': (c, lg) => isRover(c, lg),
};

const dxKey = (d) => 'DX:' + d.prefix;

const WHEN_NUMBER = {
  'dx-prefix': (q) => 'DX' + callPrefix(q.call),
  /* ARRL 10-Meter rules 5.2: DXCC entities and ITU regions (maritime mobiles send their region, 4.4). Aeronautical
     mobiles count for contact credit only (OPRG.5.1). W/VE, Mexican, Alaska and Hawaii stations send a state (4.2). */
  'arrl-10m-dx': (q, v, c) => {
    const d = dxcc(q.call, c.shared.dxcc);
    if (d.mm) return /^[1-3]$/.test(v) ? 'ITU' + v : { key: null, check: 'itu-region' };
    if (d.am) return null;
    if (d.unknown) return { key: 'DX?' + callPrefix(q.call), check: 'dxcc-unknown' };
    return [291, 1, 50, 6, 110].includes((d.n)) ? { key: dxKey(d), check: 'location-expected' } : dxKey(d);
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

const CALL_RULE = {
  /* NAQP rule 11: other North American entities log their DXCC prefix, so the Dominican Republic (HI) logs the same code as Hawaii. */
  'naqp-hi': (v, q) => (v === 'HI' && /^HI\d/.test(baseCall(q.call)) ? 'HI-DR' : v),
  /* RTTY Roundup 5.2.2: Hawaii (KH6) and Alaska (KL7) count as DXCC entities, so AK and HI are the same multiplier as their entity. */
  'arrl-rtty-ak-hi': (v, q, c) => (v === 'AK' || v === 'HI' ? dxKey(dxccEntity(v === 'AK' ? 6 : 110, c.shared.dxcc)) : v),
};

const operatorCalls = (cfg) => [...new Set(String((cfg || {}).ops || '').toUpperCase().split(/[\s,;]+/).filter(Boolean))];

function operatorsField(contest, log) {
  const k = category(contest, log);
  if (k && k.operators) return k.operators;
  if (!(contest.setup || []).includes('ops')) return '';
  const fd = (contest.cabrillo.headers || []).some((h) => h.named === 'fd-operator');
  return fd && fdGroup(log) ? 'required' : 'optional';
}

const fdGroup = (lg) => {
  const cf = lg.cfg || {}, l = (/^\d+([A-F])/.exec(cf.fdc || '') || [0, 'D'])[1];
  return cf.fdop ? cf.fdop === 'MULTI-OP' : l === 'A' || l === 'F';
};

function outsideCategory(contest, log, q) {
  const k = category(contest, log);
  if (!k) return false;
  if (k.bands && !k.bands.includes(q.band)) return true;
  const modes = k.fmOnly ? ['FM'] : k.modes || contest.modes;
  return !modes.includes(q.mode);
}

const HEADER = {
  'fd-operator': (c, lg) => {
    const cf = lg.cfg || {};
    return cf.fdop || (fdGroup(lg) || operatorCalls(cf).length > 1 ? 'MULTI-OP' : 'SINGLE-OP');
  },
  'fd-power': (c, lg) => ({ 5: 'QRP', 1: 'HIGH' })[(+(lg.cfg || {}).fdp)] || 'LOW',
  'fd-station': (c, lg) => ({ A: 'PORTABLE', B: 'PORTABLE', C: 'MOBILE' })[((/^\d+([A-F])/.exec((lg.cfg || {}).fdc || '') || [0, 'D'])[1])] || 'FIXED',
};

const SENT = {
  grid: (c, lg) => myGrid(c, lg),
  serial: (c, lg, n) => String(n),
};

const SCORE = {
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

function winterFieldDayObjectives(contest, T, log) {
  const objs = contest.objectives || [], cfg = log.cfg || {};
  const auto = new Set(objs.filter((o) => o.auto || o.setup).map((o) => o.id));
  const got = new Set((cfg.obj || []).filter((k) => !auto.has(k)));
  for (const o of objs) if (o.setup && Object.entries(o.setup).every(([k, v]) => cfg[k] === v)) got.add(o.id);
  for (const o of objs) if (o.implies && got.has(o.id)) for (const k of o.implies) got.add(k);
  const real = T.contacts.filter((q) => !q.dupe && !q.practice && !q.outside), per = ({});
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

function contactPoints(c, q) {
  const p = c.points;
  if (p.fixed !== undefined) return p.fixed;
  if (p.distance) return (distanceKm((q.s || [])[0], (q.x || [])[0]) || 0) * ((p.byBand || {})[q.band] ?? p.default);
  if (p.byBand) return p.byBand[q.band] ?? p.default;
  if (p.byMode) return p.byMode[q.mode] ?? p.default;
  if (p.byModeGroup) return p.byModeGroup[modeGroup(q.mode)] ?? p.default;
  throw new Error(`${c.id}: no points rule`);
}

function fill(text, vars) {
  return text.replace(/\{(\w+)(?::([^}/]+)(?:\/([^}]+))?)?\}/g, (m, k, one, many) => {
    if (!(k in vars)) return m;
    const v = vars[k];
    return one === undefined ? String(v) : `${v} ${v === 1 ? one : many ?? one + 's'}`;
  });
}
return { modeGroup, callPrefix, baseCall, isRoverCall, category, isRover, myGrid, WHEN, WHEN_NUMBER, CALL_RULE, operatorCalls, operatorsField, outsideCategory, HEADER, SENT, SCORE, winterFieldDayObjectives, contactPoints, fill };
})();
const __index = (() => {
const {distanceKm, gridCenter} = __geo;
const {dxcc, dxccEntity} = __dxcc;
const {CALL_RULE, HEADER, SCORE, SENT, WHEN, WHEN_NUMBER, baseCall, category, contactPoints, fill, isRover, modeGroup, myGrid, operatorCalls, operatorsField, outsideCategory, winterFieldDayObjectives,} = __named;
// contest-rules engine: validate a contact, tally a log, write Cabrillo and a dupe sheet.
// Pure functions. No DOM, no storage, no network and no clock: every time comes from the log itself.

const toMs = (t) => (typeof t === 'number' ? t : Date.parse(t));

function resolveContest(raw, shared) {
  const listValues = (name) => {
    const l = shared.lists[name];
    if (!l) throw new Error(`${raw.id}: unknown list ${name}`);
    return l.values || l.groups.flatMap((g) => g.values);
  };
  const received = raw.exchange.received.map((f) =>
    f.lists || f.values ? { ...f, allowed: [...(f.lists || []).flatMap(listValues), ...(f.values || [])] } : { ...f });
  return { ...raw, exchange: { ...raw.exchange, received }, shared };
}

function edition(contest, log) {
  const eds = contest.editions;
  return (log && log.year && eds.find((e) => e.year === log.year)) || eds[eds.length - 1];
}

function inWindow(contest, log, t) {
  const ms = toMs(t);
  return edition(contest, log).windows.some((w) => ms >= toMs(w.start) && ms <= toMs(w.end));
}

function nextSerial(contest, log, t) {
  const i = contest.exchange.sent.findIndex((p) => p === 'serial' || (p && p.serialWhen !== undefined));
  if (i < 0) return log.qsos.length + 1;
  const practice = t !== undefined && !inWindow(contest, log, t);
  return 1 + log.qsos.reduce((m, q) => {
    const v = (q.s || [])[i] || '';
    return !inWindow(contest, log, q.t) === practice && /^\d+$/.test(v) ? Math.max(m, +v) : m;
  }, 0);
}

function sentExchange(contest, log, n) {
  const cfg = log.cfg || {};
  return contest.exchange.sent.map((p) => {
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
function key(c, parts, q, lg, info = {}) {
  const out = [];
  for (const p of parts) {
    let v;
    if (typeof p === 'string') {
      v = p === 'band' ? q.band : p === 'mode' ? q.mode : p === 'modeGroup' ? modeGroup(q.mode)
        : p === 'call' ? q.call : p === 'baseCall' ? baseCall(q.call) : undefined;
      if (v === undefined) throw new Error(`${c.id}: unknown key part ${p}`);
    } else {
      if (p.when && !WHEN[(p.when)](c, lg, q)) v = SKIP;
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

const dupeKey = (c, q, lg) => (key(c, c.dupe, q, lg));

function multiplierKey(c, q, lg, out = {}) {
  const m = c.multiplier;
  if (!m || !m.key) return null;
  if (m.skip && ('exchange' in m.skip ? q.x : q.s)[m.skip.exchange ?? m.skip.sent] === m.skip.equals) return null;
  return key(c, m.key, q, lg, out) || null;
}

function isDupe(c, lg, q, seen) {
  const prev = seen.get(dupeKey(c, q, lg));
  if (!prev) return false;
  if (!c.rework) return true;
  const near = (a, b) => (distanceKm(a, b) || 0) < c.rework.minKm;
  return prev.some((o) => near((o.s || [])[0], (q.s || [])[0]) && near((o.x || [])[0], (q.x || [])[0]));
}

function scoreGroup(contest, log, contacts) {
  const seen = (new Map()), mults = new Set(), own = new Set(), byBand = ({});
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
    const T = { points, multipliers: mults.size, ownGrids: own.size, byBand, contacts, score: 0, description: '', outside: 0, count: n, practiceCount: 0, scoreMultipliers: mults.size, practice: (null) };
  const method = SCORE[contest.score.method];
  if (!method) throw new Error(`${contest.id}: unknown score method ${contest.score.method}`);
  const { score, vars } = method(T, contest, log);
  T.score = score;
  if (typeof vars.multipliers === 'number') T.scoreMultipliers = vars.multipliers;
  T.description = fill(contest.score.text, { points: T.points, multipliers: T.multipliers, own: T.ownGrids, ...vars });
  return { T, seen, mults, n };
}

function run(contest, log) {
  const contacts = log.qsos.map((q) => ({ ...q })).sort((a, b) => toMs(a.t) - toMs(b.t));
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

function tally(contest, log) {
  return run(contest, log).T;
}

function fieldError(field, v) {
  if (!v) return 'missing';
  if (field.pattern && !new RegExp(field.pattern).test(v)) return 'bad';
  if (field.allowed && !field.allowed.includes(v) && !(field.orNumber && /^\d{1,4}$/.test(v))) return 'list';
  return '';
}

function validate(contest, log, contact) {
  const mode = contact.mode ?? log.mode ?? '';
  const recv = contest.exchange.received;
  const x = recv.map((f, i) => (contact.x || [])[i] || (f.default ? f.default[mode] ?? f.default['*'] : ''));
  const fields = recv.map((f, i) => ({ id: f.id, value: x[i], error: fieldError(f, x[i]) }));
    const q = { t: contact.t ?? 0, band: contact.band, mode, call: contact.call, x, s: sentExchange(contest, { ...log, mode }, nextSerial(contest, log, contact.t)) };
  const { live, prac } = run(contest, log), g = contact.t !== undefined && !inWindow(contest, log, contact.t) ? prac : live;
  const out = ({}), mk = multiplierKey(contest, q, log, out);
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

const pad = (n) => String(n).padStart(2, '0');

function cabrillo(contest, log, opts = {}) {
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

function dupeSheet(contest, log, opts = {}) {
  const { includePractice = true } = opts;
  const T = tally(contest, log), cf = log.cfg || {}, g = ({}), ord = ({});
  for (const q of T.contacts) {
    if (q.dupe || q.outside || (!includePractice && q.practice)) continue;
    const k = contest.shared.bands[q.band].name + ' ' + contest.shared.modes[modeGroup(q.mode)];
    ord[k] = contest.bands.indexOf(q.band) * 10 + ['PH', 'CW', 'DG'].indexOf(modeGroup(q.mode));
    if (!(g[k] = g[k] || []).includes(q.call)) g[k].push(q.call);
  }
  const head = sentExchange(contest, log, 1).map((v) => `${v}`).join(' ');
  return `Dupe sheet · ${cf.call} · ${head}\r\n` + Object.keys(g).sort((a, b) => ord[a] - ord[b]).map((k) => `\r\n${k} (${g[k].length})\r\n` + g[k].sort().join('  ')).join('\r\n') + '\r\n';
}
return { distanceKm, gridCenter, baseCall, category, dxcc, dxccEntity, isRover, modeGroup, operatorCalls, operatorsField, outsideCategory, winterFieldDayObjectives, resolveContest, edition, inWindow, nextSerial, sentExchange, dupeKey, multiplierKey, tally, fieldError, validate, cabrillo, dupeSheet };
})();
const SHARED = {"lists":{"arrl-sections":{"description":"ARRL and RAC sections, grouped by call area as Callboard shows them.","groups":[{"label":"Call area 1","values":["CT","EMA","ME","NH","RI","VT","WMA"]},{"label":"Call area 2","values":["ENY","NLI","NNJ","NNY","SNJ","WNY"]},{"label":"Call area 3","values":["DE","EPA","MDC","WPA"]},{"label":"Call area 4","values":["AL","GA","KY","NC","NFL","SC","SFL","WCF","TN","VA","PR","VI"]},{"label":"Call area 5","values":["AR","LA","MS","NM","NTX","OK","STX","WTX"]},{"label":"Call area 6","values":["EB","LAX","ORG","SB","SCV","SDG","SF","SJV","SV","PAC"]},{"label":"Call area 7","values":["AZ","EWA","ID","MT","NV","OR","UT","WWA","WY","AK"]},{"label":"Call area 8","values":["MI","OH","WV"]},{"label":"Call area 9","values":["IL","IN","WI"]},{"label":"Call area 0","values":["CO","IA","KS","MN","MO","NE","ND","SD"]},{"label":"Canada","values":["NL","NB","NS","PE","QC","ONE","ONN","ONS","GH","MB","SK","AB","BC","TER"]}]},"us-states":{"description":"The 50 US states and DC.","values":["AL","AK","AZ","AR","CA","CO","CT","DC","DE","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT","VA","WA","WV","WI","WY"]},"canada-arrl":{"description":"Canadian provinces and territories as the ARRL 10-Meter and RTTY Roundup exchanges use them.","values":["AB","BC","LB","MB","NB","NF","NS","NT","NU","ON","PE","QC","SK","YT"]},"mexico-states":{"description":"Mexican states, for the ARRL 10-Meter Contest.","values":["AGS","BAC","BCS","CAM","CHI","CHH","CMX","COA","COL","DGO","EMX","GTO","GRO","HGO","JAL","MIC","MOR","NAY","NLE","OAX","PUE","QRO","QUI","SLP","SIN","SON","TAB","TAM","TLX","VER","YUC","ZAC"]},"canada-naqp":{"description":"Canadian provinces and territories as NAQP uses them.","values":["AB","BC","MB","NB","NL","NT","NS","NU","ON","PE","QC","SK","YT"]},"naqp-prefixes":{"description":"Other North American prefixes that count as NAQP multipliers. The Dominican Republic's prefix HI is the same code as Hawaii, so it comes from us-states; its contacts are told apart by call (callRule naqp-hi).","values":["4U1","6Y","8P","C6","CM","CY9","CY0","FG","FJ","FM","FO","FP","FS","HH","HK0","HP","HR","J3","J6","J7","J8","KG4","KP1","KP2","KP4","KP5","OX","PJ5","PJ7","TG","TI","TI9","V2","V3","V4","VP2E","VP2M","VP2V","VP5","VP9","XE","XF4","YN","YS","YV0","ZF"]}},"bands":{"10":{"name":"10m","cabrillo":"28000"},"15":{"name":"15m","cabrillo":"21000"},"20":{"name":"20m","cabrillo":"14000"},"40":{"name":"40m","cabrillo":"7000"},"50":{"name":"6m","cabrillo":"50"},"80":{"name":"80m","cabrillo":"3500"},"144":{"name":"2m","cabrillo":"144"},"160":{"name":"160m","cabrillo":"1800"},"222":{"name":"1.25m","cabrillo":"222"},"432":{"name":"70cm","cabrillo":"432"},"902":{"name":"33cm","cabrillo":"902"},"1.2G":{"name":"23cm","cabrillo":"1.2G"},"2.3G":{"name":"13cm","cabrillo":"2.3G"},"3.4G":{"name":"9cm","cabrillo":"3.4G"},"5.7G":{"name":"6cm","cabrillo":"5.7G"},"10G":{"name":"3cm","cabrillo":"10G"},"24G":{"name":"24G","cabrillo":"24G"},"47G":{"name":"47G","cabrillo":"47G"},"75G":{"name":"75G","cabrillo":"75G"},"122G":{"name":"122G","cabrillo":"122G"},"134G":{"name":"134G","cabrillo":"134G"},"241G":{"name":"241G","cabrillo":"241G"}},"modes":{"PH":"Phone","FM":"FM","CW":"CW","DG":"Digital","RY":"RTTY"},"patterns":{"call":"^([A-Z0-9]{1,4}/)?[A-Z0-9]{1,3}[0-9][A-Z0-9]{0,3}[A-Z](/[A-Z0-9]{1,4})?$","grid4":"^[A-R]{2}[0-9]{2}$","grid6":"^[A-R]{2}[0-9]{2}[A-X]{2}$"},"dxcc":{"source":"Big CTY by Jim Reisert, AD1C: https://www.country-files.com/big-cty/ (cty.csv)","version":"Big CTY 2026-11-30 (VERSION entity Samoa, 5W)","date":"2026-11-30","license":"MIT License. Copyright © 1994- Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the “Software”), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.","notes":"Made by npm run dxcc (scripts/dxcc.js). Prefixes only: exact-call exceptions are left out except the 4U organizations' calls, and prefixes a shorter one already covers are dropped. Each entity: ADIF DXCC number, primary prefix, name, continent, prefixes, and for the 4U organizations their exact calls.","entities":[[1,"VE","Canada","NA","CF CG CH1 CH2 CI0 CI1 CI2 CJ CK CY1 CY2 CZ0 CZ1 CZ2 VA VB VC VD1 VD2 VE VF1 VF2 VG VO1 VO2 VX VY0 VY1 VY2 VY9 XJ1 XJ2 XK0 XK1 XK2 XL XM XN1 XN2 XO0 XO1 XO2",""],[3,"YA","Afghanistan","AS","T6 YA",""],[4,"3B6","Agalega & St. Brandon","AF","3B6 3B7",""],[5,"OH0","Aland Islands","EU","OF0 OG0 OH0 OI0",""],[6,"KL","Alaska","NA","AL KL NL WL",""],[7,"ZA","Albania","EU","ZA",""],[9,"KH8","American Samoa","OC","AH8 KH8 NH8 WH8",""],[10,"FT/z","Amsterdam & St. Paul Is.","AF","FT0Z FT1Z FT2Z FT3Z FT4Z FT5Z FT6Z FT7Z FT8Z",""],[11,"VU4","Andaman & Nicobar Is.","AS","VU4",""],[12,"VP2E","Anguilla","NA","VP2E",""],[13,"CE9","Antarctica","SA","3Y AX0 AY1Z AY2Z AY3Z AY4Z AY5Z AY6Z AY7Z AY8Z AY9Z FT0Y FT1Y FT2Y FT3Y FT4Y FT5Y FT6Y FT7Y FT8Y LU1Z LU2Z LU3Z LU4Z LU5Z LU6Z LU7Z LU8Z LU9Z RI1AN VI0 VK0 ZL5 ZM5 ZS7",""],[14,"EK","Armenia","AS","EK",""],[15,"UA9","Asiatic Russia","AS","R0 R8 R9 RA0 RA8 RA9 RC0 RC8 RC9 RD0 RD8 RD9 RE0 RE8 RE9 RF0 RF8 RF9 RG0 RG8 RG9 RI0 RI8 RI9 RJ0 RJ8 RJ9 RK0 RK8 RK9 RL0 RL8 RL9 RM0 RM8 RM9 RN0 RN8 RN9 RO0 RO8 RO9 RQ0 RQ8 RQ9 RT0 RT8 RT9 RU0 RU8 RU9 RV0 RV8 RV9 RW0 RW8 RW9 RX0 RX8 RX9 RY0 RY8 RY9 RZ0 RZ8 RZ9 U0 U8 U9 UA0 UA8 UA9 UB0 UB8 UB9 UC0 UC8 UC9 UD0 UD8 UD9 UE0 UE8 UE9 UF0 UF8 UF9 UG0 UG8 UG9 UH0 UH8 UH9 UI0 UI8 UI9",""],[16,"ZL9","N.Z. Subantarctic Is.","OC","ZL9",""],[17,"YV0","Aves Island","NA","4M0 YV0 YW0 YX0 YY0",""],[18,"4J","Azerbaijan","AS","4J 4K",""],[20,"KH1","Baker & Howland Islands","OC","AH1 KH1 NH1 WH1",""],[21,"EA6","Balearic Islands","EU","AM6 AN6 AO6 EA6 EB6 EC6 ED6 EE6 EF6 EG6 EH6",""],[22,"T8","Palau","OC","T8",""],[24,"3Y/b","Bouvet","AF","",""],[27,"EU","Belarus","EU","EU EV EW",""],[29,"EA8","Canary Islands","AF","AM8 AN8 AO8 EA8 EB8 EC8 ED8 EE8 EF8 EG8 EH8",""],[31,"T31","Central Kiribati","OC","T31",""],[32,"EA9","Ceuta & Melilla","AF","AM9 AN9 AO9 EA9 EB9 EC9 ED9 EE9 EF9 EG9 EH9",""],[33,"VQ9","Chagos Islands","AF","VQ9",""],[34,"ZL7","Chatham Islands","OC","ZL7 ZM7",""],[35,"VK9X","Christmas Island","OC","AX9X VI9X VK9FX VK9KX VK9X VZ9X",""],[36,"FO/c","Clipperton Island","NA","",""],[37,"TI9","Cocos Island","NA","TE9 TI9",""],[38,"VK9C","Cocos (Keeling) Islands","OC","AX9C AX9Y VI9C VI9Y VK9C VK9FC VK9KC VK9Y VK9ZY VZ9Y",""],[40,"SV9","Crete","EU","J49 SV9 SW9 SX9 SY9 SZ9",""],[41,"FT/w","Crozet Island","AF","FT0W FT4W FT5W FT8W",""],[43,"KP5","Desecheo Island","NA","KP5 NP5 WP5",""],[45,"SV5","Dodecanese","EU","J45 SV5 SW5 SX5 SY5 SZ5",""],[46,"9M6","East Malaysia","OC","9M6 9M8 9W6 9W8",""],[47,"CE0Y","Easter Island","SA","3G0 CA0 CB0 CC0 CD0 CE0 XQ0 XR0",""],[48,"T32","Eastern Kiribati","OC","T32",""],[49,"3C","Equatorial Guinea","AF","3C",""],[50,"XE","Mexico","NA","4A 4B 4C 6D 6E 6F 6G 6H 6I 6J XA XB XC XD XE XF XG XH XI",""],[51,"E3","Eritrea","AF","E3",""],[52,"ES","Estonia","EU","ES",""],[53,"ET","Ethiopia","AF","9E 9F ET",""],[54,"UA","European Russia","EU","R R8F R8G R8X R9F R9G R9X RA8F RA8G RA8X RA9F RA9G RA9X RC8F RC8G RC8X RC9F RC9G RC9X RD8F RD8G RD8X RD9F RD9G RD9X RE8F RE8G RE8X RE9F RE9G RE9X RF8F RF8G RF8X RF9F RF9G RF9X RG8F RG8G RG8X RG9F RG9G RG9X RI8X RI9X RJ8F RJ8G RJ8X RJ9F RJ9G RJ9X RK8F RK8G RK8X RK9F RK9G RK9X RL8F RL8G RL8X RL9F RL9G RL9X RM8F RM8G RM8X RM9F RM9G RM9X RN8F RN8G RN8X RN9F RN9G RN9X RO8F RO8G RO8X RO9F RO9G RO9X RQ8F RQ8G RQ8X RQ9F RQ9G RQ9X RT8F RT8G RT8X RT9F RT9G RT9X RU8F RU8G RU8X RU9F RU9G RU9X RV8F RV8G RV8X RV9F RV9G RV9X RW8F RW8G RW8X RW9F RW9G RW9X RX8F RX8G RX8X RX9F RX9G RX9X RY8F RY8G RY8X RY9F RY9G RY9X RZ8F RZ8G RZ8X RZ9F RZ9G RZ9X U U8F U8G U8X U9F U9G U9X UA8F UA8G UA8X UA9F UA9G UA9X UB8F UB8G UB8X UB9F UB9G UB9X UC8F UC8G UC8X UC9F UC9G UC9X UD8F UD8G UD8X UD9F UD9G UD9X UE8F UE8G UE8X UE9F UE9G UE9X UF8F UF8G UF8X UF9F UF9G UF9X UG8F UG8G UG8X UG9F UG9G UG9X UH8F UH8G UH8X UH9F UH9G UH9X UI8F UI8G UI8X UI9F UI9G UI9X",""],[56,"PY0F","Fernando de Noronha","SA","PP0F PP0R PP0ZF PP0ZR PQ0F PQ0R PQ0ZF PQ0ZR PR0F PR0R PR0ZF PR0ZR PS0F PS0R PS0ZF PS0ZR PT0F PT0R PT0ZF PT0ZR PU0F PU0R PU0ZF PU0ZR PV0F PV0R PV0ZF PV0ZR PW0F PW0R PW0ZF PW0ZR PX0F PX0R PX0ZF PX0ZR PY0F PY0R PY0Z ZV0F ZV0R ZV0ZF ZV0ZR ZW0F ZW0R ZW0ZF ZW0ZR ZX0F ZX0R ZX0ZF ZX0ZR ZY0F ZY0R ZY0Z ZZ0F ZZ0R ZZ0ZF ZZ0ZR",""],[60,"C6","Bahamas","NA","C6",""],[61,"R1FJ","Franz Josef Land","EU","RI1F",""],[62,"8P","Barbados","NA","8P",""],[63,"FY","French Guiana","SA","FY",""],[64,"VP9","Bermuda","NA","VP9",""],[65,"VP2V","British Virgin Islands","NA","VP2V",""],[66,"V3","Belize","NA","V3",""],[69,"ZF","Cayman Islands","NA","ZF",""],[70,"CM","Cuba","NA","CL CM CO T4",""],[71,"HC8","Galapagos Islands","SA","HC8 HD8",""],[72,"HI","Dominican Republic","NA","HI",""],[74,"YS","El Salvador","NA","HU YS",""],[75,"4L","Georgia","AS","4L",""],[76,"TG","Guatemala","NA","TD TG",""],[77,"J3","Grenada","NA","J3",""],[78,"HH","Haiti","NA","4V HH",""],[79,"FG","Guadeloupe","NA","FG",""],[80,"HR","Honduras","NA","HQ HR",""],[82,"6Y","Jamaica","NA","6Y",""],[84,"FM","Martinique","NA","FM",""],[86,"YN","Nicaragua","NA","H6 H7 HT YN",""],[88,"HP","Panama","NA","3E 3F H3 H8 H9 HO HP",""],[89,"VP5","Turks & Caicos Islands","NA","VP5 VQ5",""],[90,"9Y","Trinidad & Tobago","SA","9Y 9Z",""],[91,"P4","Aruba","SA","P4",""],[94,"V2","Antigua & Barbuda","NA","V2",""],[95,"J7","Dominica","NA","J7",""],[96,"VP2M","Montserrat","NA","VP2M",""],[97,"J6","St. Lucia","NA","J6",""],[98,"J8","St. Vincent","NA","J8",""],[99,"FT/g","Glorioso Islands","AF","FT0G FT1G FT2G FT3G FT4G FT5G FT6G FT7G FT8G FT9G",""],[100,"LU","Argentina","SA","AY AZ L1 L2 L3 L4 L5 L6 L7 L8 L9 LO LP LQ LR LS LT LU LV LW",""],[103,"KH2","Guam","OC","AH2 KH2 NH2 WH2",""],[104,"CP","Bolivia","SA","CP",""],[105,"KG4","Guantanamo Bay","NA","KG4",""],[106,"GU","Guernsey","EU","2U GP GU MP MU",""],[107,"3X","Guinea","AF","3X",""],[108,"PY","Brazil","SA","PP PQ PR PS PT PU PV PW PX PY ZV ZW ZX ZY ZZ",""],[109,"J5","Guinea-Bissau","AF","J5",""],[110,"KH6","Hawaii","OC","AH6 AH7 KH6 KH7 NH6 NH7 WH6 WH7",""],[111,"VK0H","Heard Island","AF","",""],[112,"CE","Chile","SA","3G CA CB CC CD CE XQ XR",""],[114,"GD","Isle of Man","EU","2D GD GT MD MT",""],[116,"HK","Colombia","SA","5J 5K HJ HK",""],[117,"4U1I","ITU HQ","EU","","4U0ITU 4U150ITU 4U1ITU 4U1WRC 4U2WRC"],[118,"JX","Jan Mayen","EU","JX",""],[120,"HC","Ecuador","SA","HC HD",""],[122,"GJ","Jersey","EU","2J GH GJ MH MJ",""],[123,"KH3","Johnston Island","OC","AH3 KH3 NH3 WH3",""],[124,"FT/j","Juan de Nova & Europa","AF","FT0E FT0J FT1E FT1J FT2E FT2J FT3E FT3J FT4E FT4J FT6E FT6J FT7E FT7J FT8E FT8J FT9E FT9J",""],[125,"CE0Z","Juan Fernandez Islands","SA","3G0Z CA0Z CB0Z CC0Z CD0Z CE0I CE0Z XQ0Z XR0Z",""],[126,"UA2","Kaliningrad","EU","R2F R2K RA2 RC2F RC2K RD2F RD2K RE2F RE2K RF2F RF2K RG2F RG2K RJ2F RJ2K RK2F RK2K RL2F RL2K RM2F RM2K RN2F RN2K RO2F RO2K RQ2F RQ2K RT2F RT2K RU2F RU2K RV2F RV2K RW2F RW2K RX2F RX2K RY2F RY2K RZ2F RZ2K U2F U2K UA2 UB2 UC2 UD2 UE2 UF2 UG2 UH2 UI2",""],[129,"8R","Guyana","SA","8R",""],[130,"UN","Kazakhstan","AS","UN UO UP UQ",""],[131,"FT/x","Kerguelen Islands","AF","FT0X FT2X FT4X FT5X FT8X",""],[132,"ZP","Paraguay","SA","ZP",""],[133,"ZL8","Kermadec Islands","OC","ZL8 ZM8",""],[135,"EX","Kyrgyzstan","AS","EX",""],[136,"OA","Peru","SA","4T OA OB OC",""],[137,"HL","Republic of Korea","AS","6K 6L 6M 6N D7 D8 D9 DS DT HL KL9K",""],[138,"KH7K","Kure Island","OC","AH7K KH7K NH7K WH7K",""],[140,"PZ","Suriname","SA","PZ",""],[141,"VP8","Falkland Islands","SA","VP8",""],[142,"VU7","Lakshadweep Islands","AS","VU7",""],[143,"XW","Laos","AS","XW",""],[144,"CX","Uruguay","SA","CV CW CX",""],[145,"YL","Latvia","EU","YL",""],[146,"LY","Lithuania","EU","LY",""],[147,"VK9L","Lord Howe Island","OC","VK9FL",""],[148,"YV","Venezuela","SA","4M YV YW YX YY",""],[149,"CU","Azores","EU","CQ1 CQ8 CR1 CR2 CR8 CS4 CS8 CT8 CU",""],[150,"VK","Australia","OC","AX VI VJ VK VL",""],[152,"XX9","Macao","AS","XX9",""],[153,"VK0M","Macquarie Island","OC","",""],[157,"C2","Nauru","OC","C2",""],[158,"YJ","Vanuatu","OC","YJ",""],[159,"8Q","Maldives","AS","8Q",""],[160,"A3","Tonga","OC","A3",""],[161,"HK0/m","Malpelo Island","SA","HJ0M HK0M",""],[162,"FK","New Caledonia","OC","FK",""],[163,"P2","Papua New Guinea","OC","P2",""],[165,"3B8","Mauritius","AF","3B8",""],[166,"KH0","Mariana Islands","OC","AH0 KH0 NH0 WH0",""],[167,"OJ0","Market Reef","EU","OJ0",""],[168,"V7","Marshall Islands","OC","V7",""],[169,"FH","Mayotte","AF","FH",""],[170,"ZL","New Zealand","OC","ZK ZL ZL50 ZM",""],[171,"VK9M","Mellish Reef","OC","AX9M VI9M VK9M VZ9M",""],[172,"VP6","Pitcairn Island","OC","VP6",""],[173,"V6","Micronesia","OC","V6",""],[174,"KH4","Midway Island","OC","AH4 KH4 NH4 WH4",""],[175,"FO","French Polynesia","OC","FO",""],[176,"3D2","Fiji","OC","3D2",""],[177,"JD/m","Minami Torishima","OC","",""],[179,"ER","Moldova","EU","ER",""],[180,"SV/a","Mount Athos","EU","",""],[181,"C9","Mozambique","AF","C8 C9",""],[182,"KP1","Navassa Island","NA","KP1 NP1 WP1",""],[185,"H4","Solomon Islands","OC","H4",""],[187,"5U","Niger","AF","5U",""],[188,"E6","Niue","OC","E6",""],[189,"VK9N","Norfolk Island","OC","AX9 VI9 VK9",""],[190,"5W","Samoa","OC","5W",""],[191,"E5/n","North Cook Islands","OC","",""],[192,"JD/o","Ogasawara","AS","JD1",""],[195,"3C0","Annobon Island","AF","3C0",""],[197,"KH5","Palmyra & Jarvis Islands","OC","AH5 KH5 NH5 WH5",""],[199,"3Y/p","Peter 1 Island","SA","",""],[201,"ZS8","Pr. Edward & Marion Is.","AF","ZR8 ZS8 ZT8 ZU8",""],[202,"KP4","Puerto Rico","NA","KP3 KP4 NP3 NP4 WP3 WP4",""],[203,"C3","Andorra","EU","C3",""],[204,"XF4","Revillagigedo","NA","4A4 4B4 4C4 6D4 6E4 6F4 6G4 6H4 6I4 6J4 XA4 XB4 XC4 XD4 XE4 XF4 XG4 XH4 XI4",""],[205,"ZD8","Ascension Island","AF","ZD8",""],[206,"OE","Austria","EU","OE","4U0IARU 4U0R 4U100QO 4U10NPT 4U18FIFA 4U1A 4U1VIC 4U1WED 4U1XMAS 4U2STAYHOME 4U2U 4U30VIC 4U500M 4U70VIC 4U75A 4UNR 4Y1A C7A"],[207,"3B9","Rodriguez Island","AF","3B9",""],[209,"ON","Belgium","EU","ON OO OP OQ OR OS OT",""],[211,"CY0","Sable Island","NA","CY0",""],[212,"LZ","Bulgaria","EU","LZ",""],[213,"FS","St. Martin","NA","FS",""],[214,"TK","Corsica","EU","TK",""],[215,"5B","Cyprus","AS","5B C4 H2 P3",""],[216,"HK0/a","San Andres & Providencia","NA","5J0 5K0 HJ0 HK0",""],[217,"CE0X","San Felix & San Ambrosio","SA","3G0X CA0X CB0X CC0X CD0X CE0X XQ0X XR0X",""],[219,"S9","Sao Tome & Principe","AF","S9",""],[221,"OZ","Denmark","EU","5P 5Q OU OV OZ",""],[222,"OY","Faroe Islands","EU","OW OY",""],[223,"G","England","EU","2E G M",""],[224,"OH","Finland","EU","OF OG OH OI OJ",""],[225,"IS","Sardinia","EU","IM0 IS0 IW0U IW0V IW0W IW0X IW0Y IW0Z",""],[227,"F","France","EU","F HW HX HY TH TM TO TP TQ TV TX",""],[230,"DL","Fed. Rep. of Germany","EU","DA DB DC DD DF DG DH DJ DK DL DM DN DO DP DQ DR",""],[232,"T5","Somalia","AF","6O T5",""],[233,"ZB","Gibraltar","EU","ZB ZG",""],[234,"E5/s","South Cook Islands","OC","E5",""],[235,"VP8/g","South Georgia Island","SA","VP0G",""],[236,"SV","Greece","EU","J4 SV SW SX SY SZ",""],[237,"OX","Greenland","NA","OX XP",""],[238,"VP8/o","South Orkney Islands","SA","",""],[239,"HA","Hungary","EU","HA HG",""],[240,"VP8/s","South Sandwich Islands","SA","VP0S",""],[241,"VP8/h","South Shetland Islands","SA","CE9 XR9",""],[242,"TF","Iceland","EU","TF",""],[245,"EI","Ireland","EU","EI EJ",""],[246,"1A","Sov Mil Order of Malta","EU","1A",""],[247,"1S","Spratly Islands","AS","9M0 BM9S BN9S BO9S BP9S BQ9S BU9S BV9S BW9S BX9S",""],[248,"I","Italy","EU","4U I",""],[249,"V4","St. Kitts & Nevis","NA","V4",""],[250,"ZD7","St. Helena","AF","ZD7",""],[251,"HB0","Liechtenstein","EU","HB0 HE0",""],[252,"CY9","St. Paul Island","NA","CY9",""],[253,"PY0S","St. Peter & St. Paul","SA","PP0S PP0ZS PQ0S PQ0ZS PR0S PR0ZS PS0S PS0ZS PT0S PT0ZS PU0S PU0ZS PV0S PV0ZS PW0S PW0ZS PX0S PX0ZS PY0S PY0ZS ZV0S ZV0ZS ZW0S ZW0ZS ZX0S ZX0ZS ZY0S ZY0ZS ZZ0S ZZ0ZS",""],[254,"LX","Luxembourg","EU","LX",""],[256,"CT3","Madeira Islands","AF","CQ2 CQ3 CQ9 CR3 CR9 CS3 CS9 CT3 CT9",""],[257,"9H","Malta","EU","9H",""],[259,"JW","Svalbard","EU","JW",""],[260,"3A","Monaco","EU","3A",""],[262,"EY","Tajikistan","AS","EY",""],[263,"PA","Netherlands","EU","PA PB PC PD PE PF PG PH PI",""],[265,"GI","Northern Ireland","EU","2I GI GN MI MN",""],[266,"LA","Norway","EU","LA LB LC LD LE LF LG LH LI LJ LK LL LM LN",""],[269,"SP","Poland","EU","3Z HF SN SO SP SQ SR",""],[270,"ZK3","Tokelau Islands","OC","ZK3",""],[272,"CT","Portugal","EU","CQ CR CS CT",""],[273,"PY0T","Trindade & Martim Vaz","SA","PP0T PP0ZT PQ0T PQ0ZT PR0T PR0ZT PS0T PS0ZT PT0T PT0ZT PU0T PU0ZT PV0T PV0ZT PW0T PW0ZT PX0T PX0ZT PY0T PY0ZT ZV0T ZV0ZT ZW0T ZW0ZT ZX0T ZX0ZT ZY0T ZY0ZT ZZ0T ZZ0ZT",""],[274,"ZD9","Tristan da Cunha & Gough Islands","AF","ZD9",""],[275,"YO","Romania","EU","YO YP YQ YR",""],[276,"FT/t","Tromelin Island","AF","FT0T FT1T FT2T FT3T FT4T FT5T FT6T FT7T FT8T FT9T",""],[277,"FP","St. Pierre & Miquelon","NA","FP",""],[278,"T7","San Marino","EU","T7",""],[279,"GM","Scotland","EU","2A 2M GM GS MA MM MS",""],[280,"EZ","Turkmenistan","AS","EZ",""],[281,"EA","Spain","EU","AM AN AO EA EB EC ED EE EF EG EH",""],[282,"T2","Tuvalu","OC","T2",""],[283,"ZC4","UK Base Areas on Cyprus","AS","ZC4",""],[284,"SM","Sweden","EU","7S 8S SA SB SC SD SE SF SG SH SI SJ SK SL SM",""],[285,"KP2","US Virgin Islands","NA","KP2 NP2 WP2",""],[286,"5X","Uganda","AF","5X",""],[287,"HB","Switzerland","EU","HB HE",""],[288,"UR","Ukraine","EU","EM EN EO U5 UR US UT UU UV UW UX UY UZ",""],[289,"4U1U","United Nations HQ","NA","","4U1UN 4U50SPACE 4U60UN 4U64UN 4U70UN 4U75UN"],[291,"K","United States","NA","AA AB AC AD AE AF AG AI AJ AK K N W",""],[292,"UK","Uzbekistan","AS","UJ UK UL UM",""],[293,"3W","Vietnam","AS","3W XV",""],[294,"GW","Wales","EU","2W GC GW MC MW",""],[295,"HV","Vatican City","EU","HV",""],[296,"YU","Serbia","EU","YT YU",""],[297,"KH9","Wake Island","OC","AH9 KH9 NH9 WH9",""],[298,"FW","Wallis & Futuna Islands","OC","FW TW",""],[299,"9M2","West Malaysia","AS","9M 9W",""],[301,"T30","Western Kiribati","OC","T30",""],[302,"S0","Western Sahara","AF","S0",""],[303,"VK9W","Willis Island","OC","AX9W AX9Z VI9W VI9Z VK9FW VK9W VK9Z VZ9W",""],[304,"A9","Bahrain","AS","A9",""],[305,"S2","Bangladesh","AS","S2 S3",""],[306,"A5","Bhutan","AS","A5",""],[308,"TI","Costa Rica","NA","TE TI",""],[309,"XZ","Myanmar","AS","XY XZ",""],[312,"XU","Cambodia","AS","XU",""],[315,"4S","Sri Lanka","AS","4P 4Q 4R 4S",""],[318,"BY","China","AS","3H 3I 3J 3K 3L 3M 3N 3O 3P 3Q 3R 3S 3T 3U B0 B1 B2 B3 B4 B5 B6 B7 B8 B9 BA BB BC BD BE BF BG BH BI BJ BK BL BT BY BZ XS",""],[321,"VR","Hong Kong","AS","VR",""],[324,"VU","India","AS","8T 8U 8V 8W 8X 8Y AT AU AV AW VT VU VV VW",""],[327,"YB","Indonesia","OC","7A 7B 7C 7D 7E 7F 7G 7H 7I 8A 8B 8C 8D 8E 8F 8G 8H 8I PK PL PM PN PO YB YC YD YE YF YG YH",""],[330,"EP","Iran","AS","9B 9C 9D EP EQ",""],[333,"YI","Iraq","AS","HN0 HN1 HN2 HN3 HN4 HN5 HN6 HN7 HN8 HN9 YI",""],[336,"4X","Israel","AS","4X 4Z",""],[339,"JA","Japan","AS","7J 7K 7L 7M 7N 8J 8K 8L 8M 8N JA JE JF JG JH JI JJ JK JL JM JN JO JP JQ JR JS",""],[342,"JY","Jordan","AS","JY",""],[344,"P5","DPR of Korea","AS","P5 P6 P7 P8 P9",""],[345,"V8","Brunei Darussalam","OC","V8",""],[348,"9K","Kuwait","AS","9K NLD",""],[354,"OD","Lebanon","AS","OD",""],[363,"JT","Mongolia","AS","JT JU JV",""],[369,"9N","Nepal","AS","9N",""],[370,"A4","Oman","AS","A4",""],[372,"AP","Pakistan","AS","6P 6Q 6R 6S AP AQ AR AS",""],[375,"DU","Philippines","OC","4D 4E 4F 4G 4H 4I DU DV DW DX DY DZ",""],[376,"A7","Qatar","AS","A7",""],[378,"HZ","Saudi Arabia","AS","7Z 8Z HZ",""],[379,"S7","Seychelles","AF","S7",""],[381,"9V","Singapore","AS","9V S6",""],[382,"J2","Djibouti","AF","J2",""],[384,"YK","Syria","AS","6C YK",""],[386,"BV","Taiwan","AS","BM BN BO BP BQ BU BV BW BX",""],[387,"HS","Thailand","AS","E2 HS",""],[390,"TA","Asiatic Turkey","AS","TA TB TC YM",""],[391,"A6","United Arab Emirates","AS","A6",""],[400,"7X","Algeria","AF","7R 7T 7U 7V 7W 7X 7Y",""],[401,"D2","Angola","AF","D2 D3",""],[402,"A2","Botswana","AF","8O A2",""],[404,"9U","Burundi","AF","9U",""],[406,"TJ","Cameroon","AF","TJ",""],[408,"TL","Central African Republic","AF","TL",""],[409,"D4","Cabo Verde","AF","D4",""],[410,"TT","Chad","AF","TT",""],[411,"D6","Comoros","AF","D6",""],[412,"TN","Republic of the Congo","AF","TN0 TN1 TN2 TN3 TN4 TN5 TN6 TN7 TN8 TN9",""],[414,"9Q","Dem. Rep. of the Congo","AF","9O 9P 9Q 9R 9S 9T",""],[416,"TY","Benin","AF","TY",""],[420,"TR","Gabon","AF","TR",""],[422,"C5","The Gambia","AF","C5",""],[424,"9G","Ghana","AF","9G",""],[428,"TU","Cote d'Ivoire","AF","TU0 TU1 TU2 TU3 TU4 TU5 TU6 TU7 TU8 TU9",""],[430,"5Z","Kenya","AF","5Y 5Z",""],[432,"7P","Lesotho","AF","7P",""],[434,"EL","Liberia","AF","5L 5M 6Z A8 D5 EL",""],[436,"5A","Libya","AF","5A",""],[438,"5R","Madagascar","AF","5R 5S 6X",""],[440,"7Q","Malawi","AF","7Q",""],[442,"TZ","Mali","AF","TZ",""],[444,"5T","Mauritania","AF","5T",""],[446,"CN","Morocco","AF","5C 5D 5E 5F 5G CN",""],[450,"5N","Nigeria","AF","5N 5O",""],[452,"Z2","Zimbabwe","AF","Z2",""],[453,"FR","Reunion Island","AF","FR",""],[454,"9X","Rwanda","AF","9X",""],[456,"6W","Senegal","AF","6V 6W",""],[458,"9L","Sierra Leone","AF","9L",""],[460,"3D2/r","Rotuma Island","OC","",""],[462,"ZS","South Africa","AF","H5 S4 S8 V9 ZR ZS ZT ZU",""],[464,"V5","Namibia","AF","V5",""],[466,"ST","Sudan","AF","6T 6U ST",""],[468,"3DA","Kingdom of Eswatini","AF","3DA",""],[470,"5H","Tanzania","AF","5H 5I",""],[474,"3V","Tunisia","AF","3V TS",""],[478,"SU","Egypt","AF","6A 6B SS SU",""],[480,"XT","Burkina Faso","AF","XT",""],[482,"9J","Zambia","AF","9I 9J",""],[483,"5V","Togo","AF","5V",""],[489,"3D2/c","Conway Reef","OC","",""],[490,"T33","Banaba Island","OC","T33",""],[492,"7O","Yemen","AS","7O",""],[497,"9A","Croatia","EU","9A",""],[499,"S5","Slovenia","EU","S5",""],[501,"E7","Bosnia-Herzegovina","EU","E7",""],[502,"Z3","North Macedonia","EU","Z3",""],[503,"OK","Czech Republic","EU","OK OL",""],[504,"OM","Slovak Republic","EU","OM",""],[505,"BV9P","Pratas Island","AS","BM9P BN9P BO9P BP9P BQ9P BU9P BV9P BW9P BX9P",""],[506,"BS7","Scarborough Reef","AS","",""],[507,"H40","Temotu Province","OC","H40",""],[508,"FO/a","Austral Islands","OC","",""],[509,"FO/m","Marquesas Islands","OC","",""],[510,"E4","Palestine","AS","E4",""],[511,"4W","Timor - Leste","OC","4W",""],[512,"FK/c","Chesterfield Islands","OC","",""],[513,"VP6/d","Ducie Island","OC","",""],[514,"4O","Montenegro","EU","4O",""],[515,"KH8/s","Swains Island","OC","",""],[516,"FJ","St. Barthelemy","NA","FJ",""],[517,"PJ2","Curacao","SA","PJ2",""],[518,"PJ7","Sint Maarten","NA","PJ0 PJ7 PJ8",""],[519,"PJ5","Saba & St. Eustatius","NA","PJ5 PJ6",""],[520,"PJ4","Bonaire","SA","PJ4",""],[521,"Z8","Republic of South Sudan","AF","Z8",""],[522,"Z6","Republic of Kosovo","EU","Z6",""]]}};
const RAW = [{"id":"arrl-10g","name":"ARRL 10 GHz and Up","group":"VHF and up","sponsor":"ARRL","source":"https://www.arrl.org/10-ghz-up","vhf":true,"sixCharGrid":true,"bands":["10G","24G","47G","75G","122G","134G","241G"],"defaultBands":["10G"],"modes":["CW","PH","FM","DG"],"setup":["cat","grid","sec","autoLoc"],"categories":[{"id":"10G","label":"10 GHz only","rover":true,"bands":["10G"],"cabrillo":{"band":"10G","mode":"MIXED","station":"PORTABLE"}},{"id":"UP","label":"10 GHz and up","rover":true,"cabrillo":{"band":"ALL","mode":"MIXED","station":"PORTABLE"}}],"exchange":{"received":[{"id":"grid6","label":"Grid","pattern":"^[A-R]{2}[0-9]{2}[A-X]{2}$","maxLength":6}],"sent":["grid"]},"dupe":["band","baseCall"],"rework":{"minKm":16},"multiplier":{"label":"Stations","key":["band","baseCall"]},"points":{"distance":true,"byBand":{"10G":1,"24G":2,"47G":3,"75G":4},"default":5},"score":{"method":"points-plus-per-multiplier","perMultiplier":100,"text":"{points:distance point} + {multipliers} × 100 per station and band"},"editions":[{"year":2027,"windows":[{"start":"2027-08-21T09:00Z","end":"2027-08-23T07:59Z"},{"start":"2027-09-18T09:00Z","end":"2027-09-20T07:59Z"}],"logDeadline":"2027-10-20T07:59Z"}],"cabrillo":{"contest":"ARRL-10-GHZ","headers":"standard","location":"sec","gridLocator":true,"qsoMode":"mode"},"submission":{"url":"https://contests.arrl.org/arrl10gscoresubmission.php","outputs":["cabrillo"],"steps":["Press Copy Cabrillo log, then save it as a .log file.","Submit it on [ARRL's 10 GHz form](https://contests.arrl.org/arrl10gscoresubmission.php), which also asks for your best DX per band."]},"maintainers":[]},{"id":"arrl-10m","name":"ARRL 10-Meter Contest","group":"HF","sponsor":"ARRL","source":"https://www.arrl.org/10-meter","bands":["10"],"defaultBands":["10"],"modes":["PH","CW"],"setup":["cat","power","loc10","sec"],"setupChoices":{"loc10":{"lists":["us-states","canada-arrl","mexico-states"],"values":["DX"]}},"categories":[{"id":"SOM","label":"Single op, mixed","cabrillo":{"band":"10M","mode":"MIXED","assisted":"NON-ASSISTED"}},{"id":"SOP","label":"Single op, phone only","modes":["PH"],"cabrillo":{"band":"10M","mode":"SSB","assisted":"NON-ASSISTED"}},{"id":"SOC","label":"Single op, CW only","modes":["CW"],"cabrillo":{"band":"10M","mode":"CW","assisted":"NON-ASSISTED"}},{"id":"SOUM","label":"Single op unlimited, mixed","cabrillo":{"band":"10M","mode":"MIXED","assisted":"ASSISTED"}},{"id":"SOUP","label":"Single op unlimited, phone only","modes":["PH"],"cabrillo":{"band":"10M","mode":"SSB","assisted":"ASSISTED"}},{"id":"SOUC","label":"Single op unlimited, CW only","modes":["CW"],"cabrillo":{"band":"10M","mode":"CW","assisted":"ASSISTED"}},{"id":"MS","label":"Multi-op, one transmitter","powers":["LOW","HIGH"],"operators":"required","cabrillo":{"operator":"MULTI-OP","band":"10M","mode":"MIXED","assisted":"ASSISTED","transmitter":"ONE"}}],"powers":["QRP","LOW","HIGH"],"exchange":{"received":[{"id":"rst","label":"RST","pattern":"^[1-5][1-9][1-9]?$","maxLength":3,"numeric":true,"default":{"PH":"59","FM":"59","*":"599"}},{"id":"l10","label":"State / Nr","lists":["us-states","canada-arrl","mexico-states"],"orNumber":true,"maxLength":4}],"sent":[{"byMode":{"CW":"599","*":"59"}},{"config":"loc10","serialWhen":"DX"}]},"dupe":["call","mode"],"multiplier":{"label":"Multipliers","key":["mode",{"exchange":1,"whenNumber":"arrl-10m-dx"}]},"points":{"byMode":{"CW":4},"default":2},"score":{"method":"points-times-multipliers","text":"{points:point} × {multipliers:multiplier}"},"editions":[{"year":2026,"windows":[{"start":"2026-12-12T00:00Z","end":"2026-12-13T23:59Z"}],"logDeadline":"2026-12-20T23:59Z"}],"cabrillo":{"contest":"ARRL-10","headers":"standard","location":"sec","assistedDefault":"NON-ASSISTED","qsoMode":"mode"},"submission":{"url":"https://contest-log-submission.arrl.org/","outputs":["cabrillo"],"form":"arrl","steps":["Press Copy Cabrillo log.","Open [contest-log-submission.arrl.org](https://contest-log-submission.arrl.org/), pick this contest and paste it in.","Fill in ARRL's form with the values below so it matches your log."]},"maintainers":[]},{"id":"arrl-222","name":"ARRL 222 MHz and Up Distance","group":"VHF and up","sponsor":"ARRL","source":"https://www.arrl.org/222-mhz-and-up-distance-contest","vhf":true,"sixCharGrid":true,"bands":["222","432","902","1.2G","2.3G","3.4G","5.7G","10G","24G","47G","75G","122G","134G","241G"],"defaultBands":["222","432"],"modes":["FM","PH","CW","DG"],"setup":["cat","grid","sec","autoLoc"],"categories":[{"id":"SOF","label":"Single op, fixed","cabrillo":{"band":"ALL","mode":"MIXED","station":"FIXED"}},{"id":"R","label":"Rover","rover":true,"cabrillo":{"band":"ALL","mode":"MIXED","station":"ROVER"}}],"exchange":{"received":[{"id":"grid6","label":"Grid","pattern":"^[A-R]{2}[0-9]{2}[A-X]{2}$","maxLength":6}],"sent":["grid"]},"dupe":["band","call",{"exchange":0,"chars":4},{"sent":0,"chars":4}],"multiplier":{"label":"Points"},"points":{"distance":true,"byBand":{"222":2,"432":1,"902":4,"1.2G":2,"2.3G":6,"3.4G":10,"5.7G":10,"10G":6},"default":20},"score":{"method":"points","text":"{points:distance point} (km × band factor)"},"editions":[{"year":2027,"windows":[{"start":"2027-08-07T18:00Z","end":"2027-08-08T17:59Z"}],"logDeadline":"2027-08-22T17:59Z"}],"cabrillo":{"contest":"ARRL-222","tagConfirmed":false,"headers":"standard","location":"sec","assistedDefault":"NON-ASSISTED","gridLocator":true,"qsoMode":"mode"},"submission":{"url":"https://contest-log-submission.arrl.org/","outputs":["cabrillo"],"form":"arrl","steps":["Press Copy Cabrillo log.","Open [contest-log-submission.arrl.org](https://contest-log-submission.arrl.org/), pick this contest and paste it in.","Fill in ARRL's form with the values below so it matches your log."]},"maintainers":[]},{"id":"arrl-fd","name":"ARRL Field Day","group":"Field Day","sponsor":"ARRL","source":"https://www.arrl.org/field-day","bands":["160","80","40","20","15","10","50","144","222","432","902","1.2G","2.3G","3.4G","5.7G","10G","24G","47G","75G","122G","134G","241G"],"defaultBands":["40","20","144"],"modes":["PH","FM","CW","DG"],"setup":["fdc","sec","fdp","fdop","ops"],"setupChoices":{"fdp":[{"value":"5","label":"×5: 5 W or less, battery/solar"},{"value":"2","label":"×2: 100 W or less"},{"value":"1","label":"×1: over 100 W"}],"fdop":[{"value":"","label":"Go by my class"},{"value":"SINGLE-OP","label":"One operator"},{"value":"MULTI-OP","label":"More than one"}]},"exchange":{"received":[{"id":"fdc","label":"Class","pattern":"^\\d{1,2}(AB|BB|[A-F])$","maxLength":4},{"id":"sec","label":"Section","lists":["arrl-sections"],"values":["DX"],"maxLength":3}],"sent":[{"config":"fdc"},{"config":"sec"}]},"dupe":["band","modeGroup","call"],"multiplier":{"label":"Points"},"points":{"byModeGroup":{"PH":1},"default":2},"score":{"method":"points-times-power-multiplier","config":"fdp","default":2,"text":"{points:point} × {power} for power (bonus points not included)"},"editions":[{"year":2027,"windows":[{"start":"2027-06-26T18:00Z","end":"2027-06-27T20:59Z"}],"logDeadline":"2027-07-27T23:59Z","unconfirmed":"Dates follow the usual rule; 2027 rules not out yet"}],"cabrillo":{"contest":"ARRL-FD","tagConfirmed":false,"headers":[{"tag":"LOCATION","config":"sec"},{"tag":"CATEGORY-OPERATOR","named":"fd-operator"},{"tag":"CATEGORY-BAND","fixed":"ALL"},{"tag":"CATEGORY-MODE","fixed":"MIXED"},{"tag":"CATEGORY-POWER","named":"fd-power"},{"tag":"CATEGORY-STATION","named":"fd-station"},{"tag":"X-CLASS","config":"fdc"}],"qsoMode":"mode-group"},"submission":{"url":"https://field-day.arrl.org/fdentry.php","outputs":["dupe-sheet","cabrillo"],"steps":["Field Day takes a summary entry, not a full log. Open [field-day.arrl.org](https://field-day.arrl.org/fdentry.php) (web entries earn a 50-point bonus).","Enter your class, section, power and bonus points there.","Upload the dupe sheet: press Copy dupe sheet. The Cabrillo version is accepted in its place."]},"maintainers":[]},{"id":"arrl-rtty","name":"ARRL RTTY Roundup","group":"HF","sponsor":"ARRL","source":"https://www.arrl.org/rtty-roundup","bands":["80","40","20","15","10"],"defaultBands":["40","20"],"modes":["RY"],"setup":["cat","power","loc10","sec"],"setupChoices":{"loc10":{"lists":["us-states","canada-arrl"],"values":["DX"]}},"categories":[{"id":"SO","label":"Single op","cabrillo":{"band":"ALL","mode":"RTTY","assisted":"NON-ASSISTED"}},{"id":"SOU","label":"Single op unlimited","cabrillo":{"band":"ALL","mode":"RTTY","assisted":"ASSISTED"}},{"id":"MS","label":"Multi-op, one transmitter","powers":["LOW","HIGH"],"operators":"required","cabrillo":{"operator":"MULTI-OP","band":"ALL","mode":"RTTY","assisted":"ASSISTED","transmitter":"ONE"}},{"id":"MM","label":"Multi-op, multi-transmitter","powers":["HIGH"],"operators":"required","cabrillo":{"operator":"MULTI-OP","band":"ALL","mode":"RTTY","assisted":"ASSISTED","transmitter":"UNLIMITED"}}],"powers":["QRP","LOW","HIGH"],"exchange":{"received":[{"id":"rst","label":"RST","pattern":"^[1-5][1-9][1-9]?$","maxLength":3,"numeric":true,"default":{"PH":"59","FM":"59","*":"599"}},{"id":"lru","label":"State / Nr","lists":["us-states","canada-arrl"],"orNumber":true,"maxLength":4}],"sent":[{"fixed":"599"},{"config":"loc10","serialWhen":"DX"}]},"dupe":["band","call"],"multiplier":{"label":"Multipliers","key":[{"exchange":1,"whenNumber":"arrl-rtty-dx","callRule":"arrl-rtty-ak-hi"}]},"points":{"fixed":1},"score":{"method":"points-times-multipliers","text":"{points:point} × {multipliers:multiplier}"},"editions":[{"year":2027,"windows":[{"start":"2027-01-02T18:00Z","end":"2027-01-03T23:59Z"}],"logDeadline":"2027-01-10T23:59Z"}],"cabrillo":{"contest":"ARRL-RTTY","tagConfirmed":false,"headers":"standard","location":"sec","assistedDefault":"NON-ASSISTED","qsoMode":"mode"},"submission":{"url":"https://contest-log-submission.arrl.org/","outputs":["cabrillo"],"form":"arrl","steps":["Press Copy Cabrillo log.","Open [contest-log-submission.arrl.org](https://contest-log-submission.arrl.org/), pick this contest and paste it in.","Fill in ARRL's form with the values below so it matches your log."]},"maintainers":[]},{"id":"arrl-ss-cw","name":"ARRL Sweepstakes (CW)","group":"HF","sponsor":"ARRL","source":"https://www.arrl.org/sweepstakes","bands":["160","80","40","20","15","10"],"defaultBands":["160","80","40","20","15","10"],"modes":["CW"],"setup":["cat","power","chk","sec"],"setupChoices":{"sec":{"lists":["arrl-sections"]}},"categories":[{"id":"SO","label":"Single op","cabrillo":{"band":"ALL","mode":"CW","assisted":"NON-ASSISTED"}},{"id":"SOU","label":"Single op unlimited","cabrillo":{"band":"ALL","mode":"CW","assisted":"ASSISTED"}},{"id":"M","label":"Multi-op, one transmitter","powers":["LOW","HIGH"],"operators":"required","cabrillo":{"operator":"MULTI-OP","band":"ALL","mode":"CW","assisted":"ASSISTED","transmitter":"ONE"}},{"id":"SC","label":"School club","operators":"optional","cabrillo":{"band":"ALL","mode":"CW","station":"SCHOOL"}}],"powers":["QRP","LOW","HIGH"],"exchange":{"received":[{"id":"nr","label":"Nr","pattern":"^[1-9]\\d{0,3}$","maxLength":4,"numeric":true},{"id":"prec","label":"Prec","pattern":"^[QABUMS]$","maxLength":1},{"id":"chk","label":"Check","pattern":"^\\d{2}$","maxLength":2,"numeric":true},{"id":"sec","label":"Section","lists":["arrl-sections"],"maxLength":3}],"sent":["serial",{"precedence":{"byCategory":{"M":"M","SC":"S"},"assisted":"U","byPower":{"QRP":"Q","LOW":"A","HIGH":"B"},"default":"A"}},{"config":"chk"},{"config":"sec"}]},"dupe":["baseCall"],"multiplier":{"label":"Sections","key":[{"exchange":3}]},"points":{"fixed":2},"score":{"method":"points-times-multipliers","text":"{points:point} × {multipliers:section}"},"editions":[{"year":2027,"windows":[{"start":"2027-11-06T21:00Z","end":"2027-11-08T02:59Z"}],"logDeadline":"2027-11-15T02:59Z"}],"cabrillo":{"contest":"ARRL-SS-CW","headers":"standard","location":"sec","assistedDefault":"NON-ASSISTED","qsoMode":"mode"},"submission":{"url":"https://contest-log-submission.arrl.org/","outputs":["cabrillo"],"form":"arrl","steps":["Press Copy Cabrillo log.","Open [contest-log-submission.arrl.org](https://contest-log-submission.arrl.org/), pick this contest and paste it in.","Fill in ARRL's form with the values below so it matches your log."]},"maintainers":[]},{"id":"arrl-ss-ph","name":"ARRL Sweepstakes (Phone)","group":"HF","sponsor":"ARRL","source":"https://www.arrl.org/sweepstakes","bands":["160","80","40","20","15","10"],"defaultBands":["160","80","40","20","15","10"],"modes":["PH"],"setup":["cat","power","chk","sec"],"setupChoices":{"sec":{"lists":["arrl-sections"]}},"categories":[{"id":"SO","label":"Single op","cabrillo":{"band":"ALL","mode":"SSB","assisted":"NON-ASSISTED"}},{"id":"SOU","label":"Single op unlimited","cabrillo":{"band":"ALL","mode":"SSB","assisted":"ASSISTED"}},{"id":"M","label":"Multi-op, one transmitter","powers":["LOW","HIGH"],"operators":"required","cabrillo":{"operator":"MULTI-OP","band":"ALL","mode":"SSB","assisted":"ASSISTED","transmitter":"ONE"}},{"id":"SC","label":"School club","operators":"optional","cabrillo":{"band":"ALL","mode":"SSB","station":"SCHOOL"}}],"powers":["QRP","LOW","HIGH"],"exchange":{"received":[{"id":"nr","label":"Nr","pattern":"^[1-9]\\d{0,3}$","maxLength":4,"numeric":true},{"id":"prec","label":"Prec","pattern":"^[QABUMS]$","maxLength":1},{"id":"chk","label":"Check","pattern":"^\\d{2}$","maxLength":2,"numeric":true},{"id":"sec","label":"Section","lists":["arrl-sections"],"maxLength":3}],"sent":["serial",{"precedence":{"byCategory":{"M":"M","SC":"S"},"assisted":"U","byPower":{"QRP":"Q","LOW":"A","HIGH":"B"},"default":"A"}},{"config":"chk"},{"config":"sec"}]},"dupe":["baseCall"],"multiplier":{"label":"Sections","key":[{"exchange":3}]},"points":{"fixed":2},"score":{"method":"points-times-multipliers","text":"{points:point} × {multipliers:section}"},"editions":[{"year":2027,"windows":[{"start":"2027-11-20T21:00Z","end":"2027-11-22T02:59Z"}],"logDeadline":"2027-11-29T02:59Z"}],"cabrillo":{"contest":"ARRL-SS-SSB","headers":"standard","location":"sec","assistedDefault":"NON-ASSISTED","qsoMode":"mode"},"submission":{"url":"https://contest-log-submission.arrl.org/","outputs":["cabrillo"],"form":"arrl","steps":["Press Copy Cabrillo log.","Open [contest-log-submission.arrl.org](https://contest-log-submission.arrl.org/), pick this contest and paste it in.","Fill in ARRL's form with the values below so it matches your log."]},"maintainers":[]},{"id":"arrl-vhf-jan","name":"ARRL January VHF","group":"VHF and up","sponsor":"ARRL","source":"https://www.arrl.org/january-vhf","vhf":true,"bands":["50","144","222","432","902","1.2G","2.3G","3.4G","5.7G","10G","24G","47G","75G","122G","134G","241G"],"defaultBands":["144","432"],"modes":["FM","PH","CW","DG"],"setup":["cat","grid","sec","autoLoc"],"categories":[{"id":"SOFM","label":"Single op, FM only","fmOnly":true,"bands":["50","144","222","432","902","1.2G"],"cabrillo":{"band":"VHF-FM-ONLY","mode":"FM","power":"LOW","station":"FIXED"}},{"id":"SOLP","label":"Single op, low power","cabrillo":{"band":"ALL","mode":"MIXED","power":"LOW","station":"FIXED"}},{"id":"SOHP","label":"Single op, high power","cabrillo":{"band":"ALL","mode":"MIXED","power":"HIGH","station":"FIXED"}},{"id":"SO3B","label":"Single op, 3 band","bands":["50","144","432"],"cabrillo":{"band":"VHF-3-BAND","mode":"MIXED","power":"LOW","station":"FIXED"}},{"id":"SOP","label":"Single op portable (10 W)","cabrillo":{"band":"ALL","mode":"MIXED","power":"QRP","station":"PORTABLE"}},{"id":"R","label":"Classic rover","rover":true,"operators":"optional","cabrillo":{"band":"ALL","mode":"MIXED","station":"ROVER"}},{"id":"LR","label":"Limited rover","rover":true,"operators":"optional","bands":["50","144","222","432"],"cabrillo":{"band":"ALL","mode":"MIXED","power":"LOW","station":"ROVER-LIMITED"}},{"id":"UR","label":"Unlimited rover","rover":true,"operators":"optional","cabrillo":{"band":"ALL","mode":"MIXED","station":"ROVER-UNLIMITED"}},{"id":"LM","label":"Limited multi-op (4 bands)","operators":"required","cabrillo":{"operator":"MULTI-OP","band":"ALL","mode":"MIXED","station":"FIXED","transmitter":"LIMITED"}},{"id":"UM","label":"Unlimited multi-op","operators":"required","cabrillo":{"operator":"MULTI-OP","band":"ALL","mode":"MIXED","station":"FIXED","transmitter":"UNLIMITED"}}],"exchange":{"received":[{"id":"grid4","label":"Grid","pattern":"^[A-R]{2}[0-9]{2}$","maxLength":4}],"sent":["grid"]},"dupe":["band","call",{"exchange":0,"when":"their-call-is-rover"},{"sent":0,"when":"my-log-is-rover"}],"multiplier":{"label":"Grids","key":["band",{"exchange":0}]},"points":{"byBand":{"50":1,"144":1,"222":2,"432":2,"902":4,"1.2G":4},"default":8},"score":{"method":"points-times-multipliers-plus-rover-grids","text":"{points:point} × {multipliers:grid}{rover}","roverText":" (including {own} you activated)"},"editions":[{"year":2027,"windows":[{"start":"2027-01-16T19:00Z","end":"2027-01-18T03:59Z"}],"logDeadline":"2027-01-28T03:59Z"}],"cabrillo":{"contest":"ARRL-VHF-JAN","headers":"standard","location":"sec","assistedDefault":"NON-ASSISTED","gridLocator":true,"qsoMode":"mode"},"submission":{"url":"https://contest-log-submission.arrl.org/","outputs":["cabrillo"],"form":"arrl","steps":["Press Copy Cabrillo log.","Open [contest-log-submission.arrl.org](https://contest-log-submission.arrl.org/), pick this contest and paste it in.","Fill in ARRL's form with the values below so it matches your log."]},"maintainers":[]},{"id":"arrl-vhf-jun","name":"ARRL June VHF","group":"VHF and up","sponsor":"ARRL","source":"https://www.arrl.org/june-vhf","vhf":true,"bands":["50","144","222","432","902","1.2G","2.3G","3.4G","5.7G","10G","24G","47G","75G","122G","134G","241G"],"defaultBands":["144","432"],"modes":["FM","PH","CW","DG"],"setup":["cat","grid","sec","autoLoc"],"categories":[{"id":"SOFM","label":"Single op, FM only","fmOnly":true,"bands":["50","144","222","432","902","1.2G"],"cabrillo":{"band":"VHF-FM-ONLY","mode":"FM","power":"LOW","station":"FIXED"}},{"id":"SOLP","label":"Single op, low power","cabrillo":{"band":"ALL","mode":"MIXED","power":"LOW","station":"FIXED"}},{"id":"SOHP","label":"Single op, high power","cabrillo":{"band":"ALL","mode":"MIXED","power":"HIGH","station":"FIXED"}},{"id":"SO3B","label":"Single op, 3 band","bands":["50","144","432"],"cabrillo":{"band":"VHF-3-BAND","mode":"MIXED","power":"LOW","station":"FIXED"}},{"id":"SOP","label":"Single op portable (10 W)","cabrillo":{"band":"ALL","mode":"MIXED","power":"QRP","station":"PORTABLE"}},{"id":"R","label":"Classic rover","rover":true,"operators":"optional","cabrillo":{"band":"ALL","mode":"MIXED","station":"ROVER"}},{"id":"LR","label":"Limited rover","rover":true,"operators":"optional","bands":["50","144","222","432"],"cabrillo":{"band":"ALL","mode":"MIXED","power":"LOW","station":"ROVER-LIMITED"}},{"id":"UR","label":"Unlimited rover","rover":true,"operators":"optional","cabrillo":{"band":"ALL","mode":"MIXED","station":"ROVER-UNLIMITED"}},{"id":"LM","label":"Limited multi-op (4 bands)","operators":"required","cabrillo":{"operator":"MULTI-OP","band":"ALL","mode":"MIXED","station":"FIXED","transmitter":"LIMITED"}},{"id":"UM","label":"Unlimited multi-op","operators":"required","cabrillo":{"operator":"MULTI-OP","band":"ALL","mode":"MIXED","station":"FIXED","transmitter":"UNLIMITED"}}],"exchange":{"received":[{"id":"grid4","label":"Grid","pattern":"^[A-R]{2}[0-9]{2}$","maxLength":4}],"sent":["grid"]},"dupe":["band","call",{"exchange":0,"when":"their-call-is-rover"},{"sent":0,"when":"my-log-is-rover"}],"multiplier":{"label":"Grids","key":["band",{"exchange":0}]},"points":{"byBand":{"50":1,"144":1,"222":2,"432":2,"902":3,"1.2G":3},"default":4},"score":{"method":"points-times-multipliers-plus-rover-grids","text":"{points:point} × {multipliers:grid}{rover}","roverText":" (including {own} you activated)"},"editions":[{"year":2027,"windows":[{"start":"2027-06-12T18:00Z","end":"2027-06-14T02:59Z"}],"logDeadline":"2027-06-24T02:59Z"}],"cabrillo":{"contest":"ARRL-VHF-JUN","headers":"standard","location":"sec","assistedDefault":"NON-ASSISTED","gridLocator":true,"qsoMode":"mode"},"submission":{"url":"https://contest-log-submission.arrl.org/","outputs":["cabrillo"],"form":"arrl","steps":["Press Copy Cabrillo log.","Open [contest-log-submission.arrl.org](https://contest-log-submission.arrl.org/), pick this contest and paste it in.","Fill in ARRL's form with the values below so it matches your log."]},"maintainers":[]},{"id":"arrl-vhf-sep","name":"ARRL September VHF","group":"VHF and up","sponsor":"ARRL","source":"https://www.arrl.org/september-vhf","vhf":true,"bands":["50","144","222","432","902","1.2G","2.3G","3.4G","5.7G","10G","24G","47G","75G","122G","134G","241G"],"defaultBands":["144","432"],"modes":["FM","PH","CW","DG"],"setup":["cat","grid","sec","autoLoc"],"categories":[{"id":"SOFM","label":"Single op, FM only","fmOnly":true,"bands":["50","144","222","432","902","1.2G"],"cabrillo":{"band":"VHF-FM-ONLY","mode":"FM","power":"LOW","station":"FIXED"}},{"id":"SOLP","label":"Single op, low power","cabrillo":{"band":"ALL","mode":"MIXED","power":"LOW","station":"FIXED"}},{"id":"SOHP","label":"Single op, high power","cabrillo":{"band":"ALL","mode":"MIXED","power":"HIGH","station":"FIXED"}},{"id":"SO3B","label":"Single op, 3 band","bands":["50","144","432"],"cabrillo":{"band":"VHF-3-BAND","mode":"MIXED","power":"LOW","station":"FIXED"}},{"id":"SOP","label":"Single op portable (10 W)","cabrillo":{"band":"ALL","mode":"MIXED","power":"QRP","station":"PORTABLE"}},{"id":"R","label":"Classic rover","rover":true,"operators":"optional","cabrillo":{"band":"ALL","mode":"MIXED","station":"ROVER"}},{"id":"LR","label":"Limited rover","rover":true,"operators":"optional","bands":["50","144","222","432"],"cabrillo":{"band":"ALL","mode":"MIXED","power":"LOW","station":"ROVER-LIMITED"}},{"id":"UR","label":"Unlimited rover","rover":true,"operators":"optional","cabrillo":{"band":"ALL","mode":"MIXED","station":"ROVER-UNLIMITED"}},{"id":"LM","label":"Limited multi-op (4 bands)","operators":"required","cabrillo":{"operator":"MULTI-OP","band":"ALL","mode":"MIXED","station":"FIXED","transmitter":"LIMITED"}},{"id":"UM","label":"Unlimited multi-op","operators":"required","cabrillo":{"operator":"MULTI-OP","band":"ALL","mode":"MIXED","station":"FIXED","transmitter":"UNLIMITED"}}],"exchange":{"received":[{"id":"grid4","label":"Grid","pattern":"^[A-R]{2}[0-9]{2}$","maxLength":4}],"sent":["grid"]},"dupe":["band","call",{"exchange":0,"when":"their-call-is-rover"},{"sent":0,"when":"my-log-is-rover"}],"multiplier":{"label":"Grids","key":["band",{"exchange":0}]},"points":{"byBand":{"50":1,"144":1,"222":2,"432":2,"902":3,"1.2G":3},"default":4},"score":{"method":"points-times-multipliers-plus-rover-grids","text":"{points:point} × {multipliers:grid}{rover}","roverText":" (including {own} you activated)"},"editions":[{"year":2027,"windows":[{"start":"2027-09-11T18:00Z","end":"2027-09-13T02:59Z"}],"logDeadline":"2027-09-23T02:59Z"}],"cabrillo":{"contest":"ARRL-VHF-SEP","headers":"standard","location":"sec","assistedDefault":"NON-ASSISTED","gridLocator":true,"qsoMode":"mode"},"submission":{"url":"https://contest-log-submission.arrl.org/","outputs":["cabrillo"],"form":"arrl","steps":["Press Copy Cabrillo log.","Open [contest-log-submission.arrl.org](https://contest-log-submission.arrl.org/), pick this contest and paste it in.","Fill in ARRL's form with the values below so it matches your log."]},"maintainers":[]},{"id":"cq-vhf","name":"CQ WW VHF (SSB, CW, FM)","group":"VHF and up","sponsor":"CQ magazine","source":"https://cqww-vhf.com/rules/","vhf":true,"bands":["50","144"],"defaultBands":["50","144"],"modes":["FM","PH","CW"],"setup":["cat","grid","sec","autoLoc"],"categories":[{"id":"SOLP","label":"Single op, low power","cabrillo":{"operator":"SINGLE-OP","band":"ALL","mode":"MIXED","power":"LOW"}},{"id":"SOHP","label":"Single op, high power","cabrillo":{"operator":"SINGLE-OP","band":"ALL","mode":"MIXED","power":"HIGH"}},{"id":"SOQ","label":"Single op, QRP","cabrillo":{"operator":"SINGLE-OP","band":"ALL","mode":"MIXED","power":"QRP"}},{"id":"R","label":"Rover","rover":true,"operators":"optional","cabrillo":{"operator":"ROVER","band":"ALL","mode":"MIXED","power":"LOW"}},{"id":"HT","label":"Hilltopper (6 h, 100 W)","cabrillo":{"operator":"HILLTOPPER","band":"ALL","mode":"MIXED","power":"LOW"}},{"id":"MO","label":"Multi-op","powers":["LOW","HIGH"],"operators":"required","cabrillo":{"operator":"MULTI-OP","band":"ALL","mode":"MIXED","transmitter":"UNLIMITED"}}],"exchange":{"received":[{"id":"grid4","label":"Grid","pattern":"^[A-R]{2}[0-9]{2}$","maxLength":4}],"sent":["grid"]},"dupe":["band","call",{"exchange":0,"when":"their-call-is-rover"},{"sent":0,"when":"my-log-is-rover"}],"multiplier":{"label":"Grids","key":[{"sent":0,"when":"my-log-is-rover"},"band",{"exchange":0}]},"points":{"byBand":{"144":2},"default":1},"score":{"method":"points-times-multipliers","text":"{points:point} × {multipliers:grid}"},"editions":[{"year":2027,"windows":[{"start":"2027-07-03T14:00Z","end":"2027-07-04T14:00Z"}],"logDeadline":"2027-07-09T23:59Z","unconfirmed":"Deadline estimated from last year"}],"cabrillo":{"contest":"CQ-VHF-SSBCW","headers":"standard","location":"sec","gridLocator":true,"qsoMode":"mode"},"submission":{"url":"https://cqww-vhf.com/logcheck/","outputs":["cabrillo"],"steps":["Press Copy Cabrillo log.","Upload it at [cqww-vhf.com/logcheck](https://cqww-vhf.com/logcheck/)."]},"maintainers":[]},{"id":"cq-vhf-dg","name":"CQ WW VHF (Digital)","group":"VHF and up","sponsor":"CQ magazine","source":"https://cqww-vhf.com/rules/","vhf":true,"bands":["50","144"],"defaultBands":["50","144"],"modes":["DG"],"setup":["cat","grid","sec","autoLoc"],"categories":[{"id":"SOLP","label":"Single op, low power","cabrillo":{"operator":"SINGLE-OP","band":"ALL","mode":"DG","power":"LOW"}},{"id":"SOHP","label":"Single op, high power","cabrillo":{"operator":"SINGLE-OP","band":"ALL","mode":"DG","power":"HIGH"}},{"id":"SOQ","label":"Single op, QRP","cabrillo":{"operator":"SINGLE-OP","band":"ALL","mode":"DG","power":"QRP"}},{"id":"R","label":"Rover","rover":true,"operators":"optional","cabrillo":{"operator":"ROVER","band":"ALL","mode":"DG","power":"LOW"}},{"id":"HT","label":"Hilltopper (6 h, 100 W)","cabrillo":{"operator":"HILLTOPPER","band":"ALL","mode":"DG","power":"LOW"}},{"id":"MO","label":"Multi-op","powers":["LOW","HIGH"],"operators":"required","cabrillo":{"operator":"MULTI-OP","band":"ALL","mode":"DG","transmitter":"UNLIMITED"}}],"exchange":{"received":[{"id":"grid4","label":"Grid","pattern":"^[A-R]{2}[0-9]{2}$","maxLength":4}],"sent":["grid"]},"dupe":["band","call",{"exchange":0,"when":"their-call-is-rover"},{"sent":0,"when":"my-log-is-rover"}],"multiplier":{"label":"Grids","key":[{"sent":0,"when":"my-log-is-rover"},"band",{"exchange":0}]},"points":{"byBand":{"144":2},"default":1},"score":{"method":"points-times-multipliers","text":"{points:point} × {multipliers:grid}"},"editions":[{"year":2027,"windows":[{"start":"2027-07-17T14:00Z","end":"2027-07-18T14:00Z"}],"logDeadline":"2027-07-23T23:59Z","unconfirmed":"Deadline estimated from last year"}],"cabrillo":{"contest":"CQ-VHF-DIGI","headers":"standard","location":"sec","gridLocator":true,"qsoMode":"mode"},"submission":{"url":"https://cqww-vhf.com/logcheck/","outputs":["cabrillo"],"steps":["Press Copy Cabrillo log.","Upload it at [cqww-vhf.com/logcheck](https://cqww-vhf.com/logcheck/)."]},"maintainers":[]},{"id":"naqp-cw","name":"NAQP (CW)","group":"HF","sponsor":"National Contest Journal (NCJ)","source":"https://ncjweb.com/naqp/","bands":["160","80","40","20","15","10"],"defaultBands":["160","80","40","20","15","10"],"modes":["CW"],"setup":["cat","power","opname","nloc"],"setupChoices":{"nloc":{"lists":["us-states","canada-naqp","naqp-prefixes"],"values":["DX"]}},"categories":[{"id":"SO","label":"Single op","cabrillo":{"band":"ALL","mode":"CW","assisted":"NON-ASSISTED"}},{"id":"SOA","label":"Single op assisted","cabrillo":{"band":"ALL","mode":"CW","assisted":"ASSISTED"}},{"id":"M2","label":"Multi-op, two transmitters","operators":"required","cabrillo":{"operator":"MULTI-OP","band":"ALL","mode":"CW","assisted":"ASSISTED","transmitter":"TWO"}}],"powers":["LOW","QRP"],"exchange":{"received":[{"id":"name","label":"Name","pattern":"^[A-Z]{1,12}$","maxLength":12},{"id":"nal","label":"Location","lists":["us-states","canada-naqp","naqp-prefixes"],"values":["DX"],"maxLength":4}],"sent":[{"config":"opname"},{"config":"nloc"}]},"dupe":["band","call"],"multiplier":{"label":"Multipliers","key":["band",{"exchange":1,"callRule":"naqp-hi"}],"skip":{"exchange":1,"equals":"DX"}},"points":{"fixed":1},"score":{"method":"points-times-multipliers","text":"{points:contact} × {multipliers:band multiplier}"},"editions":[{"year":2027,"windows":[{"start":"2027-01-09T18:00Z","end":"2027-01-10T05:59Z"}],"logDeadline":"2027-01-17T06:00Z","unconfirmed":"Dates follow the usual rule; 2027 rules not out yet"}],"cabrillo":{"contest":"NAQP-CW","headers":"standard","location":"nloc","qsoMode":"mode"},"submission":{"url":"https://www.ncjweb.com/naqplogsubmit/","outputs":["cabrillo"],"steps":["Press Copy Cabrillo log.","Submit it at [ncjweb.com/naqplogsubmit](https://www.ncjweb.com/naqplogsubmit/)."]},"maintainers":[]},{"id":"naqp-rtty","name":"NAQP (RTTY)","group":"HF","sponsor":"National Contest Journal (NCJ)","source":"https://ncjweb.com/naqp/","bands":["80","40","20","15","10"],"defaultBands":["80","40","20","15","10"],"modes":["RY"],"setup":["cat","power","opname","nloc"],"setupChoices":{"nloc":{"lists":["us-states","canada-naqp","naqp-prefixes"],"values":["DX"]}},"categories":[{"id":"SO","label":"Single op","cabrillo":{"band":"ALL","mode":"RTTY","assisted":"NON-ASSISTED"}},{"id":"SOA","label":"Single op assisted","cabrillo":{"band":"ALL","mode":"RTTY","assisted":"ASSISTED"}},{"id":"M2","label":"Multi-op, two transmitters","operators":"required","cabrillo":{"operator":"MULTI-OP","band":"ALL","mode":"RTTY","assisted":"ASSISTED","transmitter":"TWO"}}],"powers":["LOW","QRP"],"exchange":{"received":[{"id":"name","label":"Name","pattern":"^[A-Z]{1,12}$","maxLength":12},{"id":"nal","label":"Location","lists":["us-states","canada-naqp","naqp-prefixes"],"values":["DX"],"maxLength":4}],"sent":[{"config":"opname"},{"config":"nloc"}]},"dupe":["band","call"],"multiplier":{"label":"Multipliers","key":["band",{"exchange":1,"callRule":"naqp-hi"}],"skip":{"exchange":1,"equals":"DX"}},"points":{"fixed":1},"score":{"method":"points-times-multipliers","text":"{points:contact} × {multipliers:band multiplier}"},"editions":[{"year":2027,"windows":[{"start":"2027-02-27T18:00Z","end":"2027-02-28T05:59Z"}],"logDeadline":"2027-03-07T06:00Z","unconfirmed":"Dates follow the usual rule; 2027 rules not out yet"}],"cabrillo":{"contest":"NAQP-RTTY","headers":"standard","location":"nloc","qsoMode":"mode"},"submission":{"url":"https://www.ncjweb.com/naqplogsubmit/","outputs":["cabrillo"],"steps":["Press Copy Cabrillo log.","Submit it at [ncjweb.com/naqplogsubmit](https://www.ncjweb.com/naqplogsubmit/)."]},"maintainers":[]},{"id":"naqp-ssb","name":"NAQP (SSB)","group":"HF","sponsor":"National Contest Journal (NCJ)","source":"https://ncjweb.com/naqp/","bands":["160","80","40","20","15","10"],"defaultBands":["160","80","40","20","15","10"],"modes":["PH"],"setup":["cat","power","opname","nloc"],"setupChoices":{"nloc":{"lists":["us-states","canada-naqp","naqp-prefixes"],"values":["DX"]}},"categories":[{"id":"SO","label":"Single op","cabrillo":{"band":"ALL","mode":"SSB","assisted":"NON-ASSISTED"}},{"id":"SOA","label":"Single op assisted","cabrillo":{"band":"ALL","mode":"SSB","assisted":"ASSISTED"}},{"id":"M2","label":"Multi-op, two transmitters","operators":"required","cabrillo":{"operator":"MULTI-OP","band":"ALL","mode":"SSB","assisted":"ASSISTED","transmitter":"TWO"}}],"powers":["LOW","QRP"],"exchange":{"received":[{"id":"name","label":"Name","pattern":"^[A-Z]{1,12}$","maxLength":12},{"id":"nal","label":"Location","lists":["us-states","canada-naqp","naqp-prefixes"],"values":["DX"],"maxLength":4}],"sent":[{"config":"opname"},{"config":"nloc"}]},"dupe":["band","call"],"multiplier":{"label":"Multipliers","key":["band",{"exchange":1,"callRule":"naqp-hi"}],"skip":{"exchange":1,"equals":"DX"}},"points":{"fixed":1},"score":{"method":"points-times-multipliers","text":"{points:contact} × {multipliers:band multiplier}"},"editions":[{"year":2027,"windows":[{"start":"2027-01-16T18:00Z","end":"2027-01-17T05:59Z"}],"logDeadline":"2027-01-24T06:00Z","unconfirmed":"Dates follow the usual rule; 2027 rules not out yet"}],"cabrillo":{"contest":"NAQP-SSB","headers":"standard","location":"nloc","qsoMode":"mode"},"submission":{"url":"https://www.ncjweb.com/naqplogsubmit/","outputs":["cabrillo"],"steps":["Press Copy Cabrillo log.","Submit it at [ncjweb.com/naqplogsubmit](https://www.ncjweb.com/naqplogsubmit/)."]},"maintainers":[]},{"id":"wfd","name":"Winter Field Day","group":"Field Day","sponsor":"Winter Field Day Association","source":"https://winterfieldday.org/downloads/2027-rules-v3.pdf","bands":["160","80","40","20","15","10","50","144","222","432","902","1.2G","2.3G","3.4G","5.7G","10G","24G","47G","75G","122G","134G","241G"],"defaultBands":["40","20","144"],"modes":["PH","FM","CW","DG"],"setup":["wfc","sec","wpow","obj","ops"],"setupChoices":{"wpow":[{"value":"LOW","label":"Low (100 W or less)"},{"value":"QRP","label":"QRP (5 W CW/digital, 10 W phone)"}],"sec":{"lists":["arrl-sections"],"values":["MX","DX"]}},"exchange":{"received":[{"id":"wfc","label":"Class","pattern":"^\\d{1,2}[HIOM]$","maxLength":3},{"id":"wloc","label":"Section","lists":["arrl-sections"],"values":["MX","DX"],"maxLength":3}],"sent":[{"config":"wfc"},{"config":"sec"}]},"dupe":["band","modeGroup","call"],"multiplier":{"label":"Points"},"points":{"byModeGroup":{"PH":1},"default":2},"score":{"method":"winter-field-day-objectives","text":"{points:point} × (objectives {objectives} + 1)"},"objectives":[{"id":"altEq","label":"Station equipment on alternative power","multiplier":1,"description":"Everything in the station runs off the grid for the whole event: radios, laptops, networking and accessories. Lights and heat can still be on the grid."},{"id":"alt100","label":"100% alternative power","multiplier":2,"description":"Nothing at all is on the grid: station gear plus lights, heat and anything else the operators use. Generators, batteries, solar and wind all count, and batteries may only be recharged from them. Also counts the objective above.","implies":["altEq"]},{"id":"away","label":"Away from home","multiplier":3,"description":"The station is set up more than half a mile from your home."},{"id":"ants","label":"Multiple new antennas","multiplier":1,"description":"Put up two or more antennas that were not up before setup began, and make at least one contact on each. A multiband antenna counts once."},{"id":"sstv","label":"WFD SSTV image","multiplier":2,"description":"Send and receive the official WFD SSTV image and exchange in a logged contact."},{"id":"xrep","label":"Cross-band repeater","multiplier":3,"description":"Set up a cross-band repeater after setup starts and make three contacts through it with stations away from your site. These contacts do not go in the log."},{"id":"winlink","label":"Winlink email","multiplier":1,"description":"Send and receive at least one Winlink email over the air during the event."},{"id":"bull","label":"WFD Bulletin","multiplier":1,"description":"Copy the WFD Bulletin accurately and send your copy in with your log. Times and frequencies are posted on winterfieldday.org before the event."},{"id":"b6","label":"Three contacts on six bands","multiplier":6,"description":"At least three contacts on each of six bands. Callboard counts this from your log.","auto":{"bandsWithThree":6}},{"id":"b12","label":"Three contacts on twelve bands","multiplier":6,"description":"At least three contacts on each of twelve bands, which also earns the six-band objective. Callboard counts this from your log.","auto":{"bandsWithThree":12}},{"id":"modes","label":"Multiple modes","multiplier":2,"description":"At least one contact in two of the mode groups: phone, CW and digital. Callboard counts this from your log.","auto":{"modeGroups":2}},{"id":"qrp","label":"QRP","multiplier":4,"setup":{"wpow":"QRP"},"description":"Every station in your operation stays at 10 W or less on phone and 5 W or less on CW and digital, the whole time."},{"id":"six","label":"Six continuous hours","multiplier":2,"description":"Someone stays at the radio, listening and ready to answer, for six hours straight. You do not have to be making contacts the whole time."}],"editions":[{"year":2027,"windows":[{"start":"2027-01-23T16:00Z","end":"2027-01-24T21:59Z"}],"logDeadline":"2027-03-01T23:59Z"}],"cabrillo":{"contest":"WFD","headers":[{"tag":"LOCATION","config":"sec"},{"tag":"CATEGORY-POWER","config":"wpow","default":"LOW"},{"tag":"X-EXCHANGE","config":"wfc"}],"qsoMode":"mode-group","endOfLogTrailingSpace":true},"submission":{"url":"https://www.winterfieldday.org/","outputs":["cabrillo"],"steps":["Press Copy Cabrillo log, then save it as yourcall.log.","Submit it on the [Winter Field Day site](https://www.winterfieldday.org/) and tick the objectives you completed."]},"maintainers":[]}];
const contests = Object.fromEntries(RAW.map((c) => [c.id, __index.resolveContest(c, SHARED)]));
globalThis.ContestRules = Object.freeze({ ...__index, version: "1.2.0", shared: SHARED, contests });
})();
