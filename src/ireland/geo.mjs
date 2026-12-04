// Shared geometry for both map renderers (SVG and MapLibre). Pure functions, no DOM.
export const IRELAND = [[-10.7, 51.35], [-5.35, 55.45]];
export const LAT0 = 53.4;
const K = Math.cos(LAT0 * Math.PI / 180);

export const rings = g => g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
export function ringArea(r) { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(a / 2); }

/** Area-weighted centroid of the largest outer ring: a good label position. */
export function labelPoint(g) {
  const polys = rings(g); if (!polys.length) return [0, 0];
  const poly = polys.reduce((b, p) => ringArea(p[0]) > ringArea(b[0]) ? p : b), r = poly[0];
  let x = 0, y = 0, a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const f = r[j][0] * r[i][1] - r[i][0] * r[j][1]; x += (r[j][0] + r[i][0]) * f; y += (r[j][1] + r[i][1]) * f; a += f * 3; }
  return a ? [x / a, y / a] : r[0];
}
export function inRing(pt, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c; } return c; }
export const inGeom = (pt, g) => rings(g).some(p => inRing(pt, p[0]) && !p.slice(1).some(h => inRing(pt, h)));
export function bounds(g) { let b = [180, 90, -180, -90]; for (const p of rings(g)) for (const [x, y] of p[0]) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; return [[b[0], b[1]], [b[2], b[3]]]; }

/** Simple equirectangular projection scaled for Ireland's latitude; units are km-ish. */
export const project = ([lon, lat]) => [lon * K * 111.32, -lat * 111.32];
export const unproject = ([x, y]) => [x / (K * 111.32), -y / 111.32];
export function pathD(g, round = 1) {
  const f = n => +n.toFixed(round);
  return rings(g).map(p => p.map(r => 'M' + r.map(pt => { const [x, y] = project(pt); return f(x) + ' ' + f(y); }).join('L') + 'Z').join('')).join('');
}
export function projBounds(b) { const [x0, y1] = project(b[0]), [x1, y0] = project(b[1]); return [x0, y0, x1 - x0, y1 - y0]; }

export function haversineKm([lon1, lat1], [lon2, lat2]) {
  const R = 6371, d = Math.PI / 180, dl = (lat2 - lat1) * d, dn = (lon2 - lon1) * d;
  const a = Math.sin(dl / 2) ** 2 + Math.cos(lat1 * d) * Math.cos(lat2 * d) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
/** County containing a point, or the nearest county label point for points just off a simplified coast. */
export function countyAt(pt, features) {
  const hit = features.find(f => inGeom(pt, f.geometry));
  if (hit) return hit;
  let best = null, bd = Infinity;
  for (const f of features) { const d = haversineKm(pt, labelPoint(f.geometry)); if (d < bd) { bd = d; best = f; } }
  return bd < 60 ? best : null;
}
/** Area in km² of a lon/lat polygon geometry (spherical excess approximation, good for county scale). */
export function areaKm2(g) {
  const R = 6371, d = Math.PI / 180;
  const ringA = r => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[i][0] - r[j][0]) * d * (2 + Math.sin(r[j][1] * d) + Math.sin(r[i][1] * d)); return Math.abs(s * R * R / 2); };
  return rings(g).reduce((a, p) => a + ringA(p[0]) - p.slice(1).reduce((h, r) => h + ringA(r), 0), 0);
}
export const isEircode = s => /^\s*([ACDEFHKNPRTVWXY]\d{2}|D6W)\s?[0-9ACDEFHKNPRTVWXY]{4}\s*$/i.test(s);
export const isNIPostcode = s => /^\s*BT\d{1,2}\s?\d[A-Z]{2}\s*$/i.test(s);
