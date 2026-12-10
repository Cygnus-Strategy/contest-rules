/*! contest-rules 1.1.0 | BSD-3-Clause | https://github.com/Cygnus-Strategy/contest-rules
 * Built by scripts/build.js from engine/, contests/ and data/. Do not edit: change the sources and build again. */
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
const __named = (() => {
const {distanceKm} = __geo;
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

const WHEN_NUMBER = {
  'dx-prefix': (q) => 'DX' + callPrefix(q.call),
};

const CALL_RULE = {
  /* NAQP rule 11: other North American entities log their DXCC prefix, so the Dominican Republic (HI) logs the same code as Hawaii. */
  'naqp-hi': (v, q) => (v === 'HI' && /^HI\d/.test(baseCall(q.call)) ? 'HI-DR' : v),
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
    const cf = lg.cfg || {}, l = (/^\d+([A-F])/.exec(cf.fdc || '') || [0, 'D'])[1];
    return cf.fdop || (l === 'A' || l === 'F' ? 'MULTI-OP' : 'SINGLE-OP');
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
return { modeGroup, callPrefix, baseCall, isRoverCall, category, isRover, myGrid, WHEN, WHEN_NUMBER, CALL_RULE, outsideCategory, HEADER, SENT, SCORE, winterFieldDayObjectives, contactPoints, fill };
})();
const __index = (() => {
const {distanceKm, gridCenter} = __geo;
const {CALL_RULE, HEADER, SCORE, SENT, WHEN, WHEN_NUMBER, baseCall, category, contactPoints, fill, isRover, modeGroup, myGrid, outsideCategory, winterFieldDayObjectives,} = __named;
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
      if (k && k.cabrillo && k.cabrillo.assisted === 'ASSISTED' && pr.assisted) return pr.assisted;
      return pr.byPower[cfg.power] || pr.default;
    }
    if (p.config) return p.serialWhen !== undefined && cfg[p.config] === p.serialWhen ? String(n) : cfg[p.config];
    throw new Error(`${contest.id}: unknown sent part ${JSON.stringify(p)}`);
  });
}

const SKIP = Symbol('skip');
function key(c, parts, q, lg) {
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
        if (p.whenNumber && /^\d+$/.test(v)) v = WHEN_NUMBER[(p.whenNumber)](q);
        if (p.callRule && v !== undefined) v = CALL_RULE[(p.callRule)](v, q);
      }
    }
    if (v !== SKIP) out.push(v ?? '');
  }
  return out.join('|');
}

const dupeKey = (c, q, lg) => key(c, c.dupe, q, lg);

function multiplierKey(c, q, lg) {
  const m = c.multiplier;
  if (!m || !m.key) return null;
  if (m.skip && ('exchange' in m.skip ? q.x : q.s)[m.skip.exchange ?? m.skip.sent] === m.skip.equals) return null;
  return key(c, m.key, q, lg) || null;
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
  const mk = multiplierKey(contest, q, log);
  return {
    sent: q.s,
    worked: (g.seen.get(dupeKey(contest, q, log)) || []).map((o) => ({ ...o })),
    call: new RegExp(contest.shared.patterns.call).test(contact.call) ? 'ok' : 'bad',
    exchange: x,
    fields,
    dupe: isDupe(contest, log, q, g.seen),
    newMultiplier: !!(mk && !g.mults.has(mk)),
  };
}

const pad = (n) => String(n).padStart(2, '0');

function cabrillo(contest, log, opts = {}) {
  const { includePractice = true, createdBy = 'Callboard' } = opts;
  const T = tally(contest, log), qs = T.contacts.filter((q) => (includePractice || !q.practice) && !q.outside);
  const cab = contest.cabrillo, cf = log.cfg || {}, k = (category(contest, log) || {}).cabrillo || {};
  const out = ['START-OF-LOG: 3.0', 'CONTEST: ' + cab.contest, 'CALLSIGN: ' + (cf.call || '')];
  if (Array.isArray(cab.headers)) {
    for (const h of cab.headers) {
      const v = h.fixed !== undefined ? h.fixed : h.named ? HEADER[h.named](contest, log) : cf[h.config] || h.default || '';
      out.push(h.tag + ': ' + v);
    }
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
    const grid = isRover(contest, log) ? ((qs.find((q) => q.s && q.s[0]) || { s: [log.myGrid] }).s || [])[0] : cf.grid;
    if (cab.gridLocator && grid) out.push('GRID-LOCATOR: ' + grid);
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
return { distanceKm, gridCenter, baseCall, category, isRover, modeGroup, outsideCategory, winterFieldDayObjectives, resolveContest, edition, inWindow, nextSerial, sentExchange, dupeKey, multiplierKey, tally, fieldError, validate, cabrillo, dupeSheet };
})();
const SHARED = {"lists":{"arrl-sections":{"description":"ARRL and RAC sections, grouped by call area as Callboard shows them.","groups":[{"label":"Call area 1","values":["CT","EMA","ME","NH","RI","VT","WMA"]},{"label":"Call area 2","values":["ENY","NLI","NNJ","NNY","SNJ","WNY"]},{"label":"Call area 3","values":["DE","EPA","MDC","WPA"]},{"label":"Call area 4","values":["AL","GA","KY","NC","NFL","SC","SFL","WCF","TN","VA","PR","VI"]},{"label":"Call area 5","values":["AR","LA","MS","NM","NTX","OK","STX","WTX"]},{"label":"Call area 6","values":["EB","LAX","ORG","SB","SCV","SDG","SF","SJV","SV","PAC"]},{"label":"Call area 7","values":["AZ","EWA","ID","MT","NV","OR","UT","WWA","WY","AK"]},{"label":"Call area 8","values":["MI","OH","WV"]},{"label":"Call area 9","values":["IL","IN","WI"]},{"label":"Call area 0","values":["CO","IA","KS","MN","MO","NE","ND","SD"]},{"label":"Canada","values":["NL","NB","NS","PE","QC","ONE","ONN","ONS","GH","MB","SK","AB","BC","TER"]}]},"us-states":{"description":"The 50 US states and DC.","values":["AL","AK","AZ","AR","CA","CO","CT","DC","DE","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT","VA","WA","WV","WI","WY"]},"canada-arrl":{"description":"Canadian provinces and territories as the ARRL 10-Meter and RTTY Roundup exchanges use them.","values":["AB","BC","LB","MB","NB","NF","NS","NT","NU","ON","PE","QC","SK","YT"]},"mexico-states":{"description":"Mexican states, for the ARRL 10-Meter Contest.","values":["AGS","BAC","BCS","CAM","CHI","CHH","CMX","COA","COL","DGO","EMX","GTO","GRO","HGO","JAL","MIC","MOR","NAY","NLE","OAX","PUE","QRO","QUI","SLP","SIN","SON","TAB","TAM","TLX","VER","YUC","ZAC"]},"canada-naqp":{"description":"Canadian provinces and territories as NAQP uses them.","values":["AB","BC","MB","NB","NL","NT","NS","NU","ON","PE","QC","SK","YT"]},"naqp-prefixes":{"description":"Other North American prefixes that count as NAQP multipliers. The Dominican Republic's prefix HI is the same code as Hawaii, so it comes from us-states; its contacts are told apart by call (callRule naqp-hi).","values":["4U1","6Y","8P","C6","CM","CY9","CY0","FG","FJ","FM","FO","FP","FS","HH","HK0","HP","HR","J3","J6","J7","J8","KG4","KP1","KP2","KP4","KP5","OX","PJ5","PJ7","TG","TI","TI9","V2","V3","V4","VP2E","VP2M","VP2V","VP5","VP9","XE","XF4","YN","YS","YV0","ZF"]}},"bands":{"10":{"name":"10m","cabrillo":"28000"},"15":{"name":"15m","cabrillo":"21000"},"20":{"name":"20m","cabrillo":"14000"},"40":{"name":"40m","cabrillo":"7000"},"50":{"name":"6m","cabrillo":"50"},"80":{"name":"80m","cabrillo":"3500"},"144":{"name":"2m","cabrillo":"144"},"160":{"name":"160m","cabrillo":"1800"},"222":{"name":"1.25m","cabrillo":"222"},"432":{"name":"70cm","cabrillo":"432"},"902":{"name":"33cm","cabrillo":"902"},"1.2G":{"name":"23cm","cabrillo":"1.2G"},"2.3G":{"name":"13cm","cabrillo":"2.3G"},"3.4G":{"name":"9cm","cabrillo":"3.4G"},"5.7G":{"name":"6cm","cabrillo":"5.7G"},"10G":{"name":"3cm","cabrillo":"10G"},"24G":{"name":"24G","cabrillo":"24G"},"47G":{"name":"47G","cabrillo":"47G"},"75G":{"name":"75G","cabrillo":"75G"},"122G":{"name":"122G","cabrillo":"122G"},"134G":{"name":"134G","cabrillo":"134G"},"241G":{"name":"241G","cabrillo":"241G"}},"modes":{"PH":"Phone","FM":"FM","CW":"CW","DG":"Digital","RY":"RTTY"},"patterns":{"call":"^[A-Z0-9]{1,3}[0-9][A-Z0-9]{0,3}[A-Z](/[A-Z0-9]{1,4})?$","grid4":"^[A-R]{2}[0-9]{2}$","grid6":"^[A-R]{2}[0-9]{2}[A-X]{2}$"}};
const RAW = [{"id":"arrl-10g","name":"ARRL 10 GHz and Up","group":"VHF and up","sponsor":"ARRL","source":"https://www.arrl.org/10-ghz-up","vhf":true,"sixCharGrid":true,"bands":["10G","24G","47G","75G","122G","134G","241G"],"defaultBands":["10G"],"modes":["CW","PH","FM","DG"],"setup":["cat","grid","sec","autoLoc"],"categories":[{"id":"10G","label":"10 GHz only","rover":true,"bands":["10G"],"cabrillo":{"band":"10G","mode":"MIXED","station":"PORTABLE"}},{"id":"UP","label":"10 GHz and up","rover":true,"cabrillo":{"band":"ALL","mode":"MIXED","station":"PORTABLE"}}],"exchange":{"received":[{"id":"grid6","label":"Grid","pattern":"^[A-R]{2}[0-9]{2}[A-X]{2}$","maxLength":6}],"sent":["grid"]},"dupe":["band","baseCall"],"rework":{"minKm":16},"multiplier":{"label":"Stations","key":["band","baseCall"]},"points":{"distance":true,"byBand":{"10G":1,"24G":2,"47G":3,"75G":4},"default":5},"score":{"method":"points-plus-per-multiplier","perMultiplier":100,"text":"{points:distance point} + {multipliers} × 100 per station and band"},"editions":[{"year":2027,"windows":[{"start":"2027-08-21T09:00Z","end":"2027-08-23T07:59Z"},{"start":"2027-09-18T09:00Z","end":"2027-09-20T07:59Z"}],"logDeadline":"2027-10-20T07:59Z"}],"cabrillo":{"contest":"ARRL-10-GHZ","headers":"standard","location":"sec","gridLocator":true,"qsoMode":"mode"},"submission":{"url":"https://contests.arrl.org/arrl10gscoresubmission.php","outputs":["cabrillo"],"steps":["Press Copy Cabrillo log, then save it as a .log file.","Submit it on [ARRL's 10 GHz form](https://contests.arrl.org/arrl10gscoresubmission.php), which also asks for your best DX per band."]},"maintainers":[]},{"id":"arrl-10m","name":"ARRL 10-Meter Contest","group":"HF","sponsor":"ARRL","source":"https://www.arrl.org/10-meter","bands":["10"],"defaultBands":["10"],"modes":["PH","CW"],"setup":["cat","power","loc10","sec"],"setupChoices":{"loc10":{"lists":["us-states","canada-arrl","mexico-states"],"values":["DX"]}},"categories":[{"id":"SOM","label":"Single op, mixed","cabrillo":{"band":"10M","mode":"MIXED","assisted":"NON-ASSISTED"}},{"id":"SOP","label":"Single op, phone only","modes":["PH"],"cabrillo":{"band":"10M","mode":"SSB","assisted":"NON-ASSISTED"}},{"id":"SOC","label":"Single op, CW only","modes":["CW"],"cabrillo":{"band":"10M","mode":"CW","assisted":"NON-ASSISTED"}},{"id":"SOUM","label":"Single op unlimited, mixed","cabrillo":{"band":"10M","mode":"MIXED","assisted":"ASSISTED"}},{"id":"SOUP","label":"Single op unlimited, phone only","modes":["PH"],"cabrillo":{"band":"10M","mode":"SSB","assisted":"ASSISTED"}},{"id":"SOUC","label":"Single op unlimited, CW only","modes":["CW"],"cabrillo":{"band":"10M","mode":"CW","assisted":"ASSISTED"}}],"powers":["QRP","LOW","HIGH"],"exchange":{"received":[{"id":"rst","label":"RST","pattern":"^[1-5][1-9][1-9]?$","maxLength":3,"numeric":true,"default":{"PH":"59","FM":"59","*":"599"}},{"id":"l10","label":"State / Nr","lists":["us-states","canada-arrl","mexico-states"],"orNumber":true,"maxLength":4}],"sent":[{"byMode":{"CW":"599","*":"59"}},{"config":"loc10","serialWhen":"DX"}]},"dupe":["call","mode"],"multiplier":{"label":"Multipliers","key":["mode",{"exchange":1,"whenNumber":"dx-prefix"}]},"points":{"byMode":{"CW":4},"default":2},"score":{"method":"points-times-multipliers","text":"{points:point} × {multipliers:multiplier} (DX counted by prefix, an estimate)"},"editions":[{"year":2026,"windows":[{"start":"2026-12-12T00:00Z","end":"2026-12-13T23:59Z"}],"logDeadline":"2026-12-20T23:59Z"}],"cabrillo":{"contest":"ARRL-10","headers":"standard","location":"sec","assistedDefault":"NON-ASSISTED","qsoMode":"mode"},"submission":{"url":"https://contest-log-submission.arrl.org/","outputs":["cabrillo"],"form":"arrl","steps":["Press Copy Cabrillo log.","Open [contest-log-submission.arrl.org](https://contest-log-submission.arrl.org/), pick this contest and paste it in.","Fill in ARRL's form with the values below so it matches your log."]},"maintainers":[]},{"id":"arrl-222","name":"ARRL 222 MHz and Up Distance","group":"VHF and up","sponsor":"ARRL","source":"https://www.arrl.org/222-mhz-and-up-distance-contest","vhf":true,"sixCharGrid":true,"bands":["222","432","902","1.2G","2.3G","3.4G","5.7G","10G","24G","47G","75G","122G","134G","241G"],"defaultBands":["222","432"],"modes":["FM","PH","CW","DG"],"setup":["cat","grid","sec","autoLoc"],"categories":[{"id":"SOF","label":"Single op, fixed","cabrillo":{"band":"ALL","mode":"MIXED","station":"FIXED"}},{"id":"R","label":"Rover","rover":true,"cabrillo":{"band":"ALL","mode":"MIXED","station":"ROVER"}}],"exchange":{"received":[{"id":"grid6","label":"Grid","pattern":"^[A-R]{2}[0-9]{2}[A-X]{2}$","maxLength":6}],"sent":["grid"]},"dupe":["band","call",{"exchange":0,"chars":4},{"sent":0,"chars":4}],"multiplier":{"label":"Points"},"points":{"distance":true,"byBand":{"222":2,"432":1,"902":4,"1.2G":2,"2.3G":6,"3.4G":10,"5.7G":10,"10G":6},"default":20},"score":{"method":"points","text":"{points:distance point} (km × band factor)"},"editions":[{"year":2027,"windows":[{"start":"2027-08-07T18:00Z","end":"2027-08-08T17:59Z"}],"logDeadline":"2027-08-22T17:59Z"}],"cabrillo":{"contest":"ARRL-222","tagConfirmed":false,"headers":"standard","location":"sec","assistedDefault":"NON-ASSISTED","gridLocator":true,"qsoMode":"mode"},"submission":{"url":"https://contest-log-submission.arrl.org/","outputs":["cabrillo"],"form":"arrl","steps":["Press Copy Cabrillo log.","Open [contest-log-submission.arrl.org](https://contest-log-submission.arrl.org/), pick this contest and paste it in.","Fill in ARRL's form with the values below so it matches your log."]},"maintainers":[]},{"id":"arrl-fd","name":"ARRL Field Day","group":"Field Day","sponsor":"ARRL","source":"https://www.arrl.org/field-day","bands":["160","80","40","20","15","10","50","144","222","432","902","1.2G","2.3G","3.4G","5.7G","10G","24G","47G","75G","122G","134G","241G"],"defaultBands":["40","20","144"],"modes":["PH","FM","CW","DG"],"setup":["fdc","sec","fdp","fdop"],"setupChoices":{"fdp":[{"value":"5","label":"×5: 5 W or less, battery/solar"},{"value":"2","label":"×2: 100 W or less"},{"value":"1","label":"×1: over 100 W"}],"fdop":[{"value":"","label":"Go by my class"},{"value":"SINGLE-OP","label":"One operator"},{"value":"MULTI-OP","label":"More than one"}]},"exchange":{"received":[{"id":"fdc","label":"Class","pattern":"^\\d{1,2}(AB|BB|[A-F])$","maxLength":4},{"id":"sec","label":"Section","lists":["arrl-sections"],"values":["DX"],"maxLength":3}],"sent":[{"config":"fdc"},{"config":"sec"}]},"dupe":["band","modeGroup","call"],"multiplier":{"label":"Points"},"points":{"byModeGroup":{"PH":1},"default":2},"score":{"method":"points-times-power-multiplier","config":"fdp","default":2,"text":"{points:point} × {power} for power (bonus points not included)"},"editions":[{"year":2027,"windows":[{"start":"2027-06-26T18:00Z","end":"2027-06-27T20:59Z"}],"logDeadline":"2027-07-27T23:59Z","unconfirmed":"Dates follow the usual rule; 2027 rules not out yet"}],"cabrillo":{"contest":"ARRL-FD","tagConfirmed":false,"headers":[{"tag":"LOCATION","config":"sec"},{"tag":"CATEGORY-OPERATOR","named":"fd-operator"},{"tag":"CATEGORY-BAND","fixed":"ALL"},{"tag":"CATEGORY-MODE","fixed":"MIXED"},{"tag":"CATEGORY-POWER","named":"fd-power"},{"tag":"CATEGORY-STATION","named":"fd-station"},{"tag":"X-CLASS","config":"fdc"}],"qsoMode":"mode-group"},"submission":{"url":"https://field-day.arrl.org/fdentry.php","outputs":["dupe-sheet","cabrillo"],"steps":["Field Day takes a summary entry, not a full log. Open [field-day.arrl.org](https://field-day.arrl.org/fdentry.php) (web entries earn a 50-point bonus).","Enter your class, section, power and bonus points there.","Upload the dupe sheet: press Copy dupe sheet. The Cabrillo version is accepted in its place."]},"maintainers":[]},{"id":"arrl-rtty","name":"ARRL RTTY Roundup","group":"HF","sponsor":"ARRL","source":"https://www.arrl.org/rtty-roundup","bands":["80","40","20","15","10"],"defaultBands":["40","20"],"modes":["RY"],"setup":["cat","power","loc10","sec"],"setupChoices":{"loc10":{"lists":["us-states","canada-arrl"],"values":["DX"]}},"categories":[{"id":"SO","label":"Single op","cabrillo":{"band":"ALL","mode":"RTTY","assisted":"NON-ASSISTED"}},{"id":"SOU","label":"Single op unlimited","cabrillo":{"band":"ALL","mode":"RTTY","assisted":"ASSISTED"}}],"powers":["QRP","LOW","HIGH"],"exchange":{"received":[{"id":"rst","label":"RST","pattern":"^[1-5][1-9][1-9]?$","maxLength":3,"numeric":true,"default":{"PH":"59","FM":"59","*":"599"}},{"id":"lru","label":"State / Nr","lists":["us-states","canada-arrl"],"orNumber":true,"maxLength":4}],"sent":[{"fixed":"599"},{"config":"loc10","serialWhen":"DX"}]},"dupe":["band","call"],"multiplier":{"label":"Multipliers","key":[{"exchange":1,"whenNumber":"dx-prefix"}]},"points":{"fixed":1},"score":{"method":"points-times-multipliers","text":"{points:point} × {multipliers:multiplier} (DX counted by prefix, an estimate)"},"editions":[{"year":2027,"windows":[{"start":"2027-01-02T18:00Z","end":"2027-01-03T23:59Z"}],"logDeadline":"2027-01-10T23:59Z"}],"cabrillo":{"contest":"ARRL-RTTY","tagConfirmed":false,"headers":"standard","location":"sec","assistedDefault":"NON-ASSISTED","qsoMode":"mode"},"submission":{"url":"https://contest-log-submission.arrl.org/","outputs":["cabrillo"],"form":"arrl","steps":["Press Copy Cabrillo log.","Open [contest-log-submission.arrl.org](https://contest-log-submission.arrl.org/), pick this contest and paste it in.","Fill in ARRL's form with the values below so it matches your log."]},"maintainers":[]},{"id":"arrl-ss-cw","name":"ARRL Sweepstakes (CW)","group":"HF","sponsor":"ARRL","source":"https://www.arrl.org/sweepstakes","bands":["160","80","40","20","15","10"],"defaultBands":["160","80","40","20","15","10"],"modes":["CW"],"setup":["cat","power","chk","sec"],"setupChoices":{"sec":{"lists":["arrl-sections"]}},"categories":[{"id":"SO","label":"Single op","cabrillo":{"band":"ALL","mode":"CW","assisted":"NON-ASSISTED"}},{"id":"SOU","label":"Single op unlimited","cabrillo":{"band":"ALL","mode":"CW","assisted":"ASSISTED"}}],"powers":["QRP","LOW","HIGH"],"exchange":{"received":[{"id":"nr","label":"Nr","pattern":"^[1-9]\\d{0,3}$","maxLength":4,"numeric":true},{"id":"prec","label":"Prec","pattern":"^[QABUMS]$","maxLength":1},{"id":"chk","label":"Check","pattern":"^\\d{2}$","maxLength":2,"numeric":true},{"id":"sec","label":"Section","lists":["arrl-sections"],"maxLength":3}],"sent":["serial",{"precedence":{"assisted":"U","byPower":{"QRP":"Q","LOW":"A","HIGH":"B"},"default":"A"}},{"config":"chk"},{"config":"sec"}]},"dupe":["baseCall"],"multiplier":{"label":"Sections","key":[{"exchange":3}]},"points":{"fixed":2},"score":{"method":"points-times-multipliers","text":"{points:point} × {multipliers:section}"},"editions":[{"year":2027,"windows":[{"start":"2027-11-06T21:00Z","end":"2027-11-08T02:59Z"}],"logDeadline":"2027-11-15T02:59Z"}],"cabrillo":{"contest":"ARRL-SS-CW","headers":"standard","location":"sec","assistedDefault":"NON-ASSISTED","qsoMode":"mode"},"submission":{"url":"https://contest-log-submission.arrl.org/","outputs":["cabrillo"],"form":"arrl","steps":["Press Copy Cabrillo log.","Open [contest-log-submission.arrl.org](https://contest-log-submission.arrl.org/), pick this contest and paste it in.","Fill in ARRL's form with the values below so it matches your log."]},"maintainers":[]},{"id":"arrl-ss-ph","name":"ARRL Sweepstakes (Phone)","group":"HF","sponsor":"ARRL","source":"https://www.arrl.org/sweepstakes","bands":["160","80","40","20","15","10"],"defaultBands":["160","80","40","20","15","10"],"modes":["PH"],"setup":["cat","power","chk","sec"],"setupChoices":{"sec":{"lists":["arrl-sections"]}},"categories":[{"id":"SO","label":"Single op","cabrillo":{"band":"ALL","mode":"SSB","assisted":"NON-ASSISTED"}},{"id":"SOU","label":"Single op unlimited","cabrillo":{"band":"ALL","mode":"SSB","assisted":"ASSISTED"}}],"powers":["QRP","LOW","HIGH"],"exchange":{"received":[{"id":"nr","label":"Nr","pattern":"^[1-9]\\d{0,3}$","maxLength":4,"numeric":true},{"id":"prec","label":"Prec","pattern":"^[QABUMS]$","maxLength":1},{"id":"chk","label":"Check","pattern":"^\\d{2}$","maxLength":2,"numeric":true},{"id":"sec","label":"Section","lists":["arrl-sections"],"maxLength":3}],"sent":["serial",{"precedence":{"assisted":"U","byPower":{"QRP":"Q","LOW":"A","HIGH":"B"},"default":"A"}},{"config":"chk"},{"config":"sec"}]},"dupe":["baseCall"],"multiplier":{"label":"Sections","key":[{"exchange":3}]},"points":{"fixed":2},"score":{"method":"points-times-multipliers","text":"{points:point} × {multipliers:section}"},"editions":[{"year":2027,"windows":[{"start":"2027-11-20T21:00Z","end":"2027-11-22T02:59Z"}],"logDeadline":"2027-11-29T02:59Z"}],"cabrillo":{"contest":"ARRL-SS-SSB","headers":"standard","location":"sec","assistedDefault":"NON-ASSISTED","qsoMode":"mode"},"submission":{"url":"https://contest-log-submission.arrl.org/","outputs":["cabrillo"],"form":"arrl","steps":["Press Copy Cabrillo log.","Open [contest-log-submission.arrl.org](https://contest-log-submission.arrl.org/), pick this contest and paste it in.","Fill in ARRL's form with the values below so it matches your log."]},"maintainers":[]},{"id":"arrl-vhf-jan","name":"ARRL January VHF","group":"VHF and up","sponsor":"ARRL","source":"https://www.arrl.org/january-vhf","vhf":true,"bands":["50","144","222","432","902","1.2G","2.3G","3.4G","5.7G","10G","24G","47G","75G","122G","134G","241G"],"defaultBands":["144","432"],"modes":["FM","PH","CW","DG"],"setup":["cat","grid","sec","autoLoc"],"categories":[{"id":"SOFM","label":"Single op, FM only","fmOnly":true,"bands":["50","144","222","432","902","1.2G"],"cabrillo":{"band":"VHF-FM-ONLY","mode":"FM","power":"LOW","station":"FIXED"}},{"id":"SOLP","label":"Single op, low power","cabrillo":{"band":"ALL","mode":"MIXED","power":"LOW","station":"FIXED"}},{"id":"SOHP","label":"Single op, high power","cabrillo":{"band":"ALL","mode":"MIXED","power":"HIGH","station":"FIXED"}},{"id":"SO3B","label":"Single op, 3 band","bands":["50","144","432"],"cabrillo":{"band":"VHF-3-BAND","mode":"MIXED","power":"LOW","station":"FIXED"}},{"id":"SOP","label":"Single op portable (10 W)","cabrillo":{"band":"ALL","mode":"MIXED","power":"QRP","station":"PORTABLE"}},{"id":"R","label":"Classic rover","rover":true,"cabrillo":{"band":"ALL","mode":"MIXED","station":"ROVER"}},{"id":"LR","label":"Limited rover","rover":true,"bands":["50","144","222","432"],"cabrillo":{"band":"ALL","mode":"MIXED","power":"LOW","station":"ROVER-LIMITED"}},{"id":"UR","label":"Unlimited rover","rover":true,"cabrillo":{"band":"ALL","mode":"MIXED","station":"ROVER-UNLIMITED"}}],"exchange":{"received":[{"id":"grid4","label":"Grid","pattern":"^[A-R]{2}[0-9]{2}$","maxLength":4}],"sent":["grid"]},"dupe":["band","call",{"exchange":0,"when":"their-call-is-rover"},{"sent":0,"when":"my-log-is-rover"}],"multiplier":{"label":"Grids","key":["band",{"exchange":0}]},"points":{"byBand":{"50":1,"144":1,"222":2,"432":2,"902":4,"1.2G":4},"default":8},"score":{"method":"points-times-multipliers-plus-rover-grids","text":"{points:point} × {multipliers:grid}{rover}","roverText":" (including {own} you activated)"},"editions":[{"year":2027,"windows":[{"start":"2027-01-16T19:00Z","end":"2027-01-18T03:59Z"}],"logDeadline":"2027-01-28T03:59Z"}],"cabrillo":{"contest":"ARRL-VHF-JAN","headers":"standard","location":"sec","assistedDefault":"NON-ASSISTED","gridLocator":true,"qsoMode":"mode"},"submission":{"url":"https://contest-log-submission.arrl.org/","outputs":["cabrillo"],"form":"arrl","steps":["Press Copy Cabrillo log.","Open [contest-log-submission.arrl.org](https://contest-log-submission.arrl.org/), pick this contest and paste it in.","Fill in ARRL's form with the values below so it matches your log."]},"maintainers":[]},{"id":"arrl-vhf-jun","name":"ARRL June VHF","group":"VHF and up","sponsor":"ARRL","source":"https://www.arrl.org/june-vhf","vhf":true,"bands":["50","144","222","432","902","1.2G","2.3G","3.4G","5.7G","10G","24G","47G","75G","122G","134G","241G"],"defaultBands":["144","432"],"modes":["FM","PH","CW","DG"],"setup":["cat","grid","sec","autoLoc"],"categories":[{"id":"SOFM","label":"Single op, FM only","fmOnly":true,"bands":["50","144","222","432","902","1.2G"],"cabrillo":{"band":"VHF-FM-ONLY","mode":"FM","power":"LOW","station":"FIXED"}},{"id":"SOLP","label":"Single op, low power","cabrillo":{"band":"ALL","mode":"MIXED","power":"LOW","station":"FIXED"}},{"id":"SOHP","label":"Single op, high power","cabrillo":{"band":"ALL","mode":"MIXED","power":"HIGH","station":"FIXED"}},{"id":"SO3B","label":"Single op, 3 band","bands":["50","144","432"],"cabrillo":{"band":"VHF-3-BAND","mode":"MIXED","power":"LOW","station":"FIXED"}},{"id":"SOP","label":"Single op portable (10 W)","cabrillo":{"band":"ALL","mode":"MIXED","power":"QRP","station":"PORTABLE"}},{"id":"R","label":"Classic rover","rover":true,"cabrillo":{"band":"ALL","mode":"MIXED","station":"ROVER"}},{"id":"LR","label":"Limited rover","rover":true,"bands":["50","144","222","432"],"cabrillo":{"band":"ALL","mode":"MIXED","power":"LOW","station":"ROVER-LIMITED"}},{"id":"UR","label":"Unlimited rover","rover":true,"cabrillo":{"band":"ALL","mode":"MIXED","station":"ROVER-UNLIMITED"}}],"exchange":{"received":[{"id":"grid4","label":"Grid","pattern":"^[A-R]{2}[0-9]{2}$","maxLength":4}],"sent":["grid"]},"dupe":["band","call",{"exchange":0,"when":"their-call-is-rover"},{"sent":0,"when":"my-log-is-rover"}],"multiplier":{"label":"Grids","key":["band",{"exchange":0}]},"points":{"byBand":{"50":1,"144":1,"222":2,"432":2,"902":3,"1.2G":3},"default":4},"score":{"method":"points-times-multipliers-plus-rover-grids","text":"{points:point} × {multipliers:grid}{rover}","roverText":" (including {own} you activated)"},"editions":[{"year":2027,"windows":[{"start":"2027-06-12T18:00Z","end":"2027-06-14T02:59Z"}],"logDeadline":"2027-06-24T02:59Z"}],"cabrillo":{"contest":"ARRL-VHF-JUN","headers":"standard","location":"sec","assistedDefault":"NON-ASSISTED","gridLocator":true,"qsoMode":"mode"},"submission":{"url":"https://contest-log-submission.arrl.org/","outputs":["cabrillo"],"form":"arrl","steps":["Press Copy Cabrillo log.","Open [contest-log-submission.arrl.org](https://contest-log-submission.arrl.org/), pick this contest and paste it in.","Fill in ARRL's form with the values below so it matches your log."]},"maintainers":[]},{"id":"arrl-vhf-sep","name":"ARRL September VHF","group":"VHF and up","sponsor":"ARRL","source":"https://www.arrl.org/september-vhf","vhf":true,"bands":["50","144","222","432","902","1.2G","2.3G","3.4G","5.7G","10G","24G","47G","75G","122G","134G","241G"],"defaultBands":["144","432"],"modes":["FM","PH","CW","DG"],"setup":["cat","grid","sec","autoLoc"],"categories":[{"id":"SOFM","label":"Single op, FM only","fmOnly":true,"bands":["50","144","222","432","902","1.2G"],"cabrillo":{"band":"VHF-FM-ONLY","mode":"FM","power":"LOW","station":"FIXED"}},{"id":"SOLP","label":"Single op, low power","cabrillo":{"band":"ALL","mode":"MIXED","power":"LOW","station":"FIXED"}},{"id":"SOHP","label":"Single op, high power","cabrillo":{"band":"ALL","mode":"MIXED","power":"HIGH","station":"FIXED"}},{"id":"SO3B","label":"Single op, 3 band","bands":["50","144","432"],"cabrillo":{"band":"VHF-3-BAND","mode":"MIXED","power":"LOW","station":"FIXED"}},{"id":"SOP","label":"Single op portable (10 W)","cabrillo":{"band":"ALL","mode":"MIXED","power":"QRP","station":"PORTABLE"}},{"id":"R","label":"Classic rover","rover":true,"cabrillo":{"band":"ALL","mode":"MIXED","station":"ROVER"}},{"id":"LR","label":"Limited rover","rover":true,"bands":["50","144","222","432"],"cabrillo":{"band":"ALL","mode":"MIXED","power":"LOW","station":"ROVER-LIMITED"}},{"id":"UR","label":"Unlimited rover","rover":true,"cabrillo":{"band":"ALL","mode":"MIXED","station":"ROVER-UNLIMITED"}}],"exchange":{"received":[{"id":"grid4","label":"Grid","pattern":"^[A-R]{2}[0-9]{2}$","maxLength":4}],"sent":["grid"]},"dupe":["band","call",{"exchange":0,"when":"their-call-is-rover"},{"sent":0,"when":"my-log-is-rover"}],"multiplier":{"label":"Grids","key":["band",{"exchange":0}]},"points":{"byBand":{"50":1,"144":1,"222":2,"432":2,"902":3,"1.2G":3},"default":4},"score":{"method":"points-times-multipliers-plus-rover-grids","text":"{points:point} × {multipliers:grid}{rover}","roverText":" (including {own} you activated)"},"editions":[{"year":2027,"windows":[{"start":"2027-09-11T18:00Z","end":"2027-09-13T02:59Z"}],"logDeadline":"2027-09-23T02:59Z"}],"cabrillo":{"contest":"ARRL-VHF-SEP","headers":"standard","location":"sec","assistedDefault":"NON-ASSISTED","gridLocator":true,"qsoMode":"mode"},"submission":{"url":"https://contest-log-submission.arrl.org/","outputs":["cabrillo"],"form":"arrl","steps":["Press Copy Cabrillo log.","Open [contest-log-submission.arrl.org](https://contest-log-submission.arrl.org/), pick this contest and paste it in.","Fill in ARRL's form with the values below so it matches your log."]},"maintainers":[]},{"id":"cq-vhf","name":"CQ WW VHF (SSB, CW, FM)","group":"VHF and up","sponsor":"CQ magazine","source":"https://cqww-vhf.com/rules/","vhf":true,"bands":["50","144"],"defaultBands":["50","144"],"modes":["FM","PH","CW"],"setup":["cat","grid","sec","autoLoc"],"categories":[{"id":"SOLP","label":"Single op, low power","cabrillo":{"operator":"SINGLE-OP","band":"ALL","mode":"MIXED","power":"LOW"}},{"id":"SOHP","label":"Single op, high power","cabrillo":{"operator":"SINGLE-OP","band":"ALL","mode":"MIXED","power":"HIGH"}},{"id":"SOQ","label":"Single op, QRP","cabrillo":{"operator":"SINGLE-OP","band":"ALL","mode":"MIXED","power":"QRP"}},{"id":"R","label":"Rover","rover":true,"cabrillo":{"operator":"ROVER","band":"ALL","mode":"MIXED","power":"LOW"}},{"id":"HT","label":"Hilltopper (6 h, 100 W)","cabrillo":{"operator":"HILLTOPPER","band":"ALL","mode":"MIXED","power":"LOW"}}],"exchange":{"received":[{"id":"grid4","label":"Grid","pattern":"^[A-R]{2}[0-9]{2}$","maxLength":4}],"sent":["grid"]},"dupe":["band","call",{"exchange":0,"when":"their-call-is-rover"},{"sent":0,"when":"my-log-is-rover"}],"multiplier":{"label":"Grids","key":[{"sent":0,"when":"my-log-is-rover"},"band",{"exchange":0}]},"points":{"byBand":{"144":2},"default":1},"score":{"method":"points-times-multipliers","text":"{points:point} × {multipliers:grid}"},"editions":[{"year":2027,"windows":[{"start":"2027-07-03T14:00Z","end":"2027-07-04T14:00Z"}],"logDeadline":"2027-07-09T23:59Z","unconfirmed":"Deadline estimated from last year"}],"cabrillo":{"contest":"CQ-VHF-SSBCW","headers":"standard","location":"sec","gridLocator":true,"qsoMode":"mode"},"submission":{"url":"https://cqww-vhf.com/logcheck/","outputs":["cabrillo"],"steps":["Press Copy Cabrillo log.","Upload it at [cqww-vhf.com/logcheck](https://cqww-vhf.com/logcheck/)."]},"maintainers":[]},{"id":"cq-vhf-dg","name":"CQ WW VHF (Digital)","group":"VHF and up","sponsor":"CQ magazine","source":"https://cqww-vhf.com/rules/","vhf":true,"bands":["50","144"],"defaultBands":["50","144"],"modes":["DG"],"setup":["cat","grid","sec","autoLoc"],"categories":[{"id":"SOLP","label":"Single op, low power","cabrillo":{"operator":"SINGLE-OP","band":"ALL","mode":"DG","power":"LOW"}},{"id":"SOHP","label":"Single op, high power","cabrillo":{"operator":"SINGLE-OP","band":"ALL","mode":"DG","power":"HIGH"}},{"id":"SOQ","label":"Single op, QRP","cabrillo":{"operator":"SINGLE-OP","band":"ALL","mode":"DG","power":"QRP"}},{"id":"R","label":"Rover","rover":true,"cabrillo":{"operator":"ROVER","band":"ALL","mode":"DG","power":"LOW"}},{"id":"HT","label":"Hilltopper (6 h, 100 W)","cabrillo":{"operator":"HILLTOPPER","band":"ALL","mode":"DG","power":"LOW"}}],"exchange":{"received":[{"id":"grid4","label":"Grid","pattern":"^[A-R]{2}[0-9]{2}$","maxLength":4}],"sent":["grid"]},"dupe":["band","call",{"exchange":0,"when":"their-call-is-rover"},{"sent":0,"when":"my-log-is-rover"}],"multiplier":{"label":"Grids","key":[{"sent":0,"when":"my-log-is-rover"},"band",{"exchange":0}]},"points":{"byBand":{"144":2},"default":1},"score":{"method":"points-times-multipliers","text":"{points:point} × {multipliers:grid}"},"editions":[{"year":2027,"windows":[{"start":"2027-07-17T14:00Z","end":"2027-07-18T14:00Z"}],"logDeadline":"2027-07-23T23:59Z","unconfirmed":"Deadline estimated from last year"}],"cabrillo":{"contest":"CQ-VHF-DIGI","headers":"standard","location":"sec","gridLocator":true,"qsoMode":"mode"},"submission":{"url":"https://cqww-vhf.com/logcheck/","outputs":["cabrillo"],"steps":["Press Copy Cabrillo log.","Upload it at [cqww-vhf.com/logcheck](https://cqww-vhf.com/logcheck/)."]},"maintainers":[]},{"id":"naqp-cw","name":"NAQP (CW)","group":"HF","sponsor":"National Contest Journal (NCJ)","source":"https://ncjweb.com/naqp/","bands":["160","80","40","20","15","10"],"defaultBands":["160","80","40","20","15","10"],"modes":["CW"],"setup":["cat","power","opname","nloc"],"setupChoices":{"nloc":{"lists":["us-states","canada-naqp","naqp-prefixes"],"values":["DX"]}},"categories":[{"id":"SO","label":"Single op","cabrillo":{"band":"ALL","mode":"CW","assisted":"NON-ASSISTED"}},{"id":"SOA","label":"Single op assisted","cabrillo":{"band":"ALL","mode":"CW","assisted":"ASSISTED"}}],"powers":["LOW","QRP"],"exchange":{"received":[{"id":"name","label":"Name","pattern":"^[A-Z]{1,12}$","maxLength":12},{"id":"nal","label":"Location","lists":["us-states","canada-naqp","naqp-prefixes"],"values":["DX"],"maxLength":4}],"sent":[{"config":"opname"},{"config":"nloc"}]},"dupe":["band","call"],"multiplier":{"label":"Multipliers","key":["band",{"exchange":1,"callRule":"naqp-hi"}],"skip":{"exchange":1,"equals":"DX"}},"points":{"fixed":1},"score":{"method":"points-times-multipliers","text":"{points:contact} × {multipliers:band multiplier}"},"editions":[{"year":2027,"windows":[{"start":"2027-01-09T18:00Z","end":"2027-01-10T05:59Z"}],"logDeadline":"2027-01-17T06:00Z","unconfirmed":"Dates follow the usual rule; 2027 rules not out yet"}],"cabrillo":{"contest":"NAQP-CW","headers":"standard","location":"nloc","qsoMode":"mode"},"submission":{"url":"https://www.ncjweb.com/naqplogsubmit/","outputs":["cabrillo"],"steps":["Press Copy Cabrillo log.","Submit it at [ncjweb.com/naqplogsubmit](https://www.ncjweb.com/naqplogsubmit/)."]},"maintainers":[]},{"id":"naqp-rtty","name":"NAQP (RTTY)","group":"HF","sponsor":"National Contest Journal (NCJ)","source":"https://ncjweb.com/naqp/","bands":["80","40","20","15","10"],"defaultBands":["80","40","20","15","10"],"modes":["RY"],"setup":["cat","power","opname","nloc"],"setupChoices":{"nloc":{"lists":["us-states","canada-naqp","naqp-prefixes"],"values":["DX"]}},"categories":[{"id":"SO","label":"Single op","cabrillo":{"band":"ALL","mode":"RTTY","assisted":"NON-ASSISTED"}},{"id":"SOA","label":"Single op assisted","cabrillo":{"band":"ALL","mode":"RTTY","assisted":"ASSISTED"}}],"powers":["LOW","QRP"],"exchange":{"received":[{"id":"name","label":"Name","pattern":"^[A-Z]{1,12}$","maxLength":12},{"id":"nal","label":"Location","lists":["us-states","canada-naqp","naqp-prefixes"],"values":["DX"],"maxLength":4}],"sent":[{"config":"opname"},{"config":"nloc"}]},"dupe":["band","call"],"multiplier":{"label":"Multipliers","key":["band",{"exchange":1,"callRule":"naqp-hi"}],"skip":{"exchange":1,"equals":"DX"}},"points":{"fixed":1},"score":{"method":"points-times-multipliers","text":"{points:contact} × {multipliers:band multiplier}"},"editions":[{"year":2027,"windows":[{"start":"2027-02-27T18:00Z","end":"2027-02-28T05:59Z"}],"logDeadline":"2027-03-07T06:00Z","unconfirmed":"Dates follow the usual rule; 2027 rules not out yet"}],"cabrillo":{"contest":"NAQP-RTTY","headers":"standard","location":"nloc","qsoMode":"mode"},"submission":{"url":"https://www.ncjweb.com/naqplogsubmit/","outputs":["cabrillo"],"steps":["Press Copy Cabrillo log.","Submit it at [ncjweb.com/naqplogsubmit](https://www.ncjweb.com/naqplogsubmit/)."]},"maintainers":[]},{"id":"naqp-ssb","name":"NAQP (SSB)","group":"HF","sponsor":"National Contest Journal (NCJ)","source":"https://ncjweb.com/naqp/","bands":["160","80","40","20","15","10"],"defaultBands":["160","80","40","20","15","10"],"modes":["PH"],"setup":["cat","power","opname","nloc"],"setupChoices":{"nloc":{"lists":["us-states","canada-naqp","naqp-prefixes"],"values":["DX"]}},"categories":[{"id":"SO","label":"Single op","cabrillo":{"band":"ALL","mode":"SSB","assisted":"NON-ASSISTED"}},{"id":"SOA","label":"Single op assisted","cabrillo":{"band":"ALL","mode":"SSB","assisted":"ASSISTED"}}],"powers":["LOW","QRP"],"exchange":{"received":[{"id":"name","label":"Name","pattern":"^[A-Z]{1,12}$","maxLength":12},{"id":"nal","label":"Location","lists":["us-states","canada-naqp","naqp-prefixes"],"values":["DX"],"maxLength":4}],"sent":[{"config":"opname"},{"config":"nloc"}]},"dupe":["band","call"],"multiplier":{"label":"Multipliers","key":["band",{"exchange":1,"callRule":"naqp-hi"}],"skip":{"exchange":1,"equals":"DX"}},"points":{"fixed":1},"score":{"method":"points-times-multipliers","text":"{points:contact} × {multipliers:band multiplier}"},"editions":[{"year":2027,"windows":[{"start":"2027-01-16T18:00Z","end":"2027-01-17T05:59Z"}],"logDeadline":"2027-01-24T06:00Z","unconfirmed":"Dates follow the usual rule; 2027 rules not out yet"}],"cabrillo":{"contest":"NAQP-SSB","headers":"standard","location":"nloc","qsoMode":"mode"},"submission":{"url":"https://www.ncjweb.com/naqplogsubmit/","outputs":["cabrillo"],"steps":["Press Copy Cabrillo log.","Submit it at [ncjweb.com/naqplogsubmit](https://www.ncjweb.com/naqplogsubmit/)."]},"maintainers":[]},{"id":"wfd","name":"Winter Field Day","group":"Field Day","sponsor":"Winter Field Day Association","source":"https://winterfieldday.org/downloads/2027-rules-v3.pdf","bands":["160","80","40","20","15","10","50","144","222","432","902","1.2G","2.3G","3.4G","5.7G","10G","24G","47G","75G","122G","134G","241G"],"defaultBands":["40","20","144"],"modes":["PH","FM","CW","DG"],"setup":["wfc","sec","wpow","obj"],"setupChoices":{"wpow":[{"value":"LOW","label":"Low (100 W or less)"},{"value":"QRP","label":"QRP (5 W CW/digital, 10 W phone)"}],"sec":{"lists":["arrl-sections"],"values":["MX","DX"]}},"exchange":{"received":[{"id":"wfc","label":"Class","pattern":"^\\d{1,2}[HIOM]$","maxLength":3},{"id":"wloc","label":"Section","lists":["arrl-sections"],"values":["MX","DX"],"maxLength":3}],"sent":[{"config":"wfc"},{"config":"sec"}]},"dupe":["band","modeGroup","call"],"multiplier":{"label":"Points"},"points":{"byModeGroup":{"PH":1},"default":2},"score":{"method":"winter-field-day-objectives","text":"{points:point} × (objectives {objectives} + 1)"},"objectives":[{"id":"altEq","label":"Station equipment on alternative power","multiplier":1,"description":"Everything in the station runs off the grid for the whole event: radios, laptops, networking and accessories. Lights and heat can still be on the grid."},{"id":"alt100","label":"100% alternative power","multiplier":2,"description":"Nothing at all is on the grid: station gear plus lights, heat and anything else the operators use. Generators, batteries, solar and wind all count, and batteries may only be recharged from them. Also counts the objective above.","implies":["altEq"]},{"id":"away","label":"Away from home","multiplier":3,"description":"The station is set up more than half a mile from your home."},{"id":"ants","label":"Multiple new antennas","multiplier":1,"description":"Put up two or more antennas that were not up before setup began, and make at least one contact on each. A multiband antenna counts once."},{"id":"sstv","label":"WFD SSTV image","multiplier":2,"description":"Send and receive the official WFD SSTV image and exchange in a logged contact."},{"id":"xrep","label":"Cross-band repeater","multiplier":3,"description":"Set up a cross-band repeater after setup starts and make three contacts through it with stations away from your site. These contacts do not go in the log."},{"id":"winlink","label":"Winlink email","multiplier":1,"description":"Send and receive at least one Winlink email over the air during the event."},{"id":"bull","label":"WFD Bulletin","multiplier":1,"description":"Copy the WFD Bulletin accurately and send your copy in with your log. Times and frequencies are posted on winterfieldday.org before the event."},{"id":"b6","label":"Three contacts on six bands","multiplier":6,"description":"At least three contacts on each of six bands. Callboard counts this from your log.","auto":{"bandsWithThree":6}},{"id":"b12","label":"Three contacts on twelve bands","multiplier":6,"description":"At least three contacts on each of twelve bands, which also earns the six-band objective. Callboard counts this from your log.","auto":{"bandsWithThree":12}},{"id":"modes","label":"Multiple modes","multiplier":2,"description":"At least one contact in two of the mode groups: phone, CW and digital. Callboard counts this from your log.","auto":{"modeGroups":2}},{"id":"qrp","label":"QRP","multiplier":4,"setup":{"wpow":"QRP"},"description":"Every station in your operation stays at 10 W or less on phone and 5 W or less on CW and digital, the whole time."},{"id":"six","label":"Six continuous hours","multiplier":2,"description":"Someone stays at the radio, listening and ready to answer, for six hours straight. You do not have to be making contacts the whole time."}],"editions":[{"year":2027,"windows":[{"start":"2027-01-23T16:00Z","end":"2027-01-24T21:59Z"}],"logDeadline":"2027-03-01T23:59Z"}],"cabrillo":{"contest":"WFD","headers":[{"tag":"LOCATION","config":"sec"},{"tag":"CATEGORY-POWER","config":"wpow","default":"LOW"},{"tag":"X-EXCHANGE","config":"wfc"}],"qsoMode":"mode-group","endOfLogTrailingSpace":true},"submission":{"url":"https://www.winterfieldday.org/","outputs":["cabrillo"],"steps":["Press Copy Cabrillo log, then save it as yourcall.log.","Submit it on the [Winter Field Day site](https://www.winterfieldday.org/) and tick the objectives you completed."]},"maintainers":[]}];
const contests = Object.fromEntries(RAW.map((c) => [c.id, __index.resolveContest(c, SHARED)]));
globalThis.ContestRules = Object.freeze({ ...__index, version: "1.1.0", shared: SHARED, contests });
})();
