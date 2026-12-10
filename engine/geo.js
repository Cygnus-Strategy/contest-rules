// Maidenhead grid helpers. Pure functions, no dependencies.

const GRID4 = /^[A-R]{2}[0-9]{2}$/;

/**
 * Center of a 4 or 6 character Maidenhead grid, as [latitude, longitude] in degrees.
 * @param {string} g
 * @returns {[number, number]}
 */
export function gridCenter(g) {
  const lon0 = (g.charCodeAt(0) - 65) * 20 - 180 + +g[2] * 2;
  const lat0 = (g.charCodeAt(1) - 65) * 10 - 90 + +g[3];
  return g.length >= 6
    ? [lat0 + (g.charCodeAt(5) - 65) * (2.5 / 60) + 1.25 / 60, lon0 + (g.charCodeAt(4) - 65) * (5 / 60) + 2.5 / 60]
    : [lat0 + 0.5, lon0 + 1];
}

/**
 * Great-circle distance between two grid centers in whole kilometers, at least 1.
 * Returns null when either grid does not start with a valid 4 character grid.
 * @param {string|undefined|null} a
 * @param {string|undefined|null} b
 * @returns {number|null}
 */
export function distanceKm(a, b) {
  if (!a || !b || !GRID4.test(a.slice(0, 4)) || !GRID4.test(b.slice(0, 4))) return null;
  const [la1, lo1] = gridCenter(a), [la2, lo2] = gridCenter(b), r = Math.PI / 180;
  const h = Math.sin((la2 - la1) * r / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin((lo2 - lo1) * r / 2) ** 2;
  return Math.max(1, Math.round(12742 * Math.asin(Math.sqrt(h))));
}
