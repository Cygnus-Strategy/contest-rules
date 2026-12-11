// Which DXCC entity a call is in, from data/dxcc.json (AD1C's Big CTY, MIT License; npm run dxcc refreshes it).
// Pure: the table comes in as an argument, and the lookup built from it is kept per table.

/**
 * @typedef {Object} Dxcc
 * @property {number} [n]       ADIF DXCC entity number. Missing when the call matches no prefix.
 * @property {string} [prefix]  The entity's primary prefix, like 'JA', 'KH6' or 'KL'.
 * @property {string} [name]    Like 'Japan'.
 * @property {string} [continent]
 * @property {boolean} [mm]     Signed /MM: maritime mobile, in no entity.
 * @property {boolean} [am]     Signed /AM: aeronautical mobile, in no entity.
 * @property {boolean} [unknown]  No prefix matched: count it as its own and check the call.
 */

/** @type {WeakMap<object, {pre: Map<string, any[]>, exact: Map<string, any[]>, max: number}>} */
const BUILT = new WeakMap();

function table(/** @type {{entities: any[][]}} */ data) {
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

/** Endings that don't change where a station is: portable, mobile, QRP, rover, beacon, lighthouse and the like. */
const MODIFIER = /^(P|M|QRP|QRPP|R|A|B|J|LH|LGT|JOTA|PM)$/;

/** The entity of a bare call or prefix by its longest matching prefix (KG4 plus a 2-letter suffix is Guantanamo; any other KG4 call is US). */
function lookup(/** @type {ReturnType<typeof table>} */ t, /** @type {string} */ s, whole = true) {
  if (t.exact.has(s)) return t.exact.get(s);
  for (let i = Math.min(s.length, t.max); i > 0; i--) {
    const e = t.pre.get(s.slice(0, i));
    if (!e) continue;
    if (whole && e[1] === 'KG4' && !/^KG4[A-Z]{2}$/.test(s)) return t.pre.get('K') || t.pre.get('W');
    return e;
  }
  return null;
}

/**
 * The DXCC entity of a call.
 * - W1AW/7, JA1ABC/3: a call-area digit keeps the call's country (KL7ABC/4 is still Alaska).
 * - W1AW/KH6, VP2E/K1ABC, KL7AA/W4, F/N1TEST: the shorter part is where the station is.
 * - /P, /M, /QRP, /R and the like are ignored; /MM and /AM are in no entity.
 * - A call no prefix matches is `unknown`.
 * @param {string} call @param {{entities: any[][]}} data  data/dxcc.json
 * @returns {Dxcc}
 */
export function dxcc(call, data) {
  const t = table(data), up = String(call || '').toUpperCase().replace(/[^A-Z0-9/]/g, '');
  if (t.exact.has(up)) return entity(t.exact.get(up));
  let parts = up.split('/').filter(Boolean);
  if (parts.length > 1 && parts.slice(1).includes('MM')) return { mm: true };
  if (parts.length > 1 && parts.slice(1).includes('AM')) return { am: true };
  if (parts.length > 1) parts = [parts[0], ...parts.slice(1).filter((p) => !MODIFIER.test(p))];
  /** @type {any[]|null} */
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

const entity = (/** @type {any[]} */ e) => ({ n: e[0], prefix: e[1], name: e[2], continent: e[3] });

/** A DXCC entity by its ADIF number, or {} if the table doesn't have it. @param {number} n @param {{entities: any[][]}} data @returns {Dxcc} */
export function dxccEntity(n, data) {
  const e = data.entities.find((x) => x[0] === n);
  return e ? entity(e) : {};
}
