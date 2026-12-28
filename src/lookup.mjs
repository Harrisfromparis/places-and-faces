// Faces and Places — address and postcode lookup for any country.
// Pure helpers plus two free, keyless geocoders built on OpenStreetMap data:
//   Photon (photon.komoot.io) first, Nominatim (nominatim.openstreetmap.org) as the fallback.
// Nominatim's usage policy allows one request a second and no search-as-you-type,
// so geocode() is only ever called when a visitor chooses to search, and it is throttled here.

/** Postcode shapes by country. A code can match several countries; the geocoder settles which. */
export const POSTCODES = [
  {cc: 'IE', name: 'Ireland', label: 'Eircode', re: /^([ACDEFHKNPRTVWXY]\d{2}|D6W)\s?[0-9ACDEFHKNPRTVWXY]{4}$/i},
  {cc: 'GB', name: 'United Kingdom', label: 'postcode', re: /^(GIR\s?0AA|[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2})$/i},
  {cc: 'US', name: 'United States', label: 'ZIP code', re: /^\d{5}(-\d{4})?$/},
  {cc: 'CA', name: 'Canada', label: 'postal code', re: /^[ABCEGHJ-NPRSTVXY]\d[A-Z]\s?\d[A-Z]\d$/i},
  {cc: 'NL', name: 'Netherlands', label: 'postcode', re: /^\d{4}\s?[A-Z]{2}$/i},
  {cc: 'PL', name: 'Poland', label: 'postcode', re: /^\d{2}-\d{3}$/},
  {cc: 'PT', name: 'Portugal', label: 'postcode', re: /^\d{4}-\d{3}$/},
  {cc: 'JP', name: 'Japan', label: 'postcode', re: /^\d{3}-\d{4}$/},
  {cc: 'BR', name: 'Brazil', label: 'CEP', re: /^\d{5}-\d{3}$/},
  {cc: 'SE', name: 'Sweden', label: 'postcode', re: /^\d{3}\s\d{2}$/},
  {cc: 'DE', name: 'Germany', label: 'postcode', re: /^\d{5}$/},
  {cc: 'FR', name: 'France', label: 'postcode', re: /^\d{5}$/},
  {cc: 'ES', name: 'Spain', label: 'postcode', re: /^\d{5}$/},
  {cc: 'IT', name: 'Italy', label: 'postcode', re: /^\d{5}$/},
  {cc: 'AU', name: 'Australia', label: 'postcode', re: /^\d{4}$/},
  {cc: 'NZ', name: 'New Zealand', label: 'postcode', re: /^\d{4}$/},
  {cc: 'BE', name: 'Belgium', label: 'postcode', re: /^\d{4}$/},
  {cc: 'CH', name: 'Switzerland', label: 'postcode', re: /^\d{4}$/},
  {cc: 'AT', name: 'Austria', label: 'postcode', re: /^\d{4}$/},
  {cc: 'DK', name: 'Denmark', label: 'postcode', re: /^\d{4}$/},
  {cc: 'NO', name: 'Norway', label: 'postcode', re: /^\d{4}$/},
  {cc: 'IN', name: 'India', label: 'PIN code', re: /^\d{3}\s?\d{3}$/}
];

/** Countries whose postcode shape this text matches, most specific first. Empty when it is not a postcode. */
export function detectPostcode(q) {
  const s = String(q || '').trim();
  return s ? POSTCODES.filter(p => p.re.test(s)).map(({cc, name, label}) => ({cc, name, label})) : [];
}

/** "x91pk31" → "X91 PK31"; UK codes get their single space; everything else is trimmed and upper-cased. */
export function formatPostcode(q) {
  const s = String(q || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const bare = s.replace(/\s/g, '');
  if (POSTCODES[0].re.test(s)) return bare.slice(0, 3) + ' ' + bare.slice(3);
  if (POSTCODES[1].re.test(s)) return bare.slice(0, -3) + ' ' + bare.slice(-3);
  return s;
}

const PHOTON = 'https://photon.komoot.io/api/';
const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const PHOTON_LANGS = new Set(['en', 'de', 'fr']);
export const ATTRIBUTION = 'Address search © OpenStreetMap contributors, via Photon and Nominatim';

export function photonUrl(q, {limit = 5, lang, near} = {}) {
  const u = new URL(PHOTON);
  u.searchParams.set('q', q); u.searchParams.set('limit', limit);
  const l = String(lang || '').slice(0, 2).toLowerCase();
  if (PHOTON_LANGS.has(l)) u.searchParams.set('lang', l);
  if (near && Number.isFinite(near.lat) && Number.isFinite(near.lon)) { u.searchParams.set('lat', near.lat); u.searchParams.set('lon', near.lon); }
  return u.href;
}
export function nominatimUrl(q, {limit = 5, lang, countryCodes} = {}) {
  const u = new URL(NOMINATIM);
  u.searchParams.set('q', q); u.searchParams.set('format', 'jsonv2'); u.searchParams.set('addressdetails', '1'); u.searchParams.set('limit', limit);
  if (lang) u.searchParams.set('accept-language', lang);
  if (countryCodes?.length) u.searchParams.set('countrycodes', countryCodes.map(c => c.toLowerCase()).join(','));
  return u.href;
}

const join = parts => parts.filter(Boolean).join(', ');
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : null; };

/** One shape for both services: {label, sub, lat, lon, countryCode, postcode, kind, source}. */
export function fromPhoton(json) {
  return (json?.features || []).map(f => {
    const p = f.properties || {}, [lon, lat] = f.geometry?.coordinates || [];
    const street = join([[p.housenumber, p.street].filter(Boolean).join(' ')]);
    const label = p.name || street || p.postcode || p.city || p.country || '';
    return {
      label, sub: join([p.name && street, p.district, p.city !== label && p.city, p.county, p.postcode !== label && p.postcode, p.country]),
      lat: num(lat), lon: num(lon), countryCode: (p.countrycode || '').toUpperCase(), postcode: p.postcode || '',
      kind: p.osm_value || p.type || '', source: 'photon'
    };
  }).filter(r => r.label && r.lat != null && r.lon != null);
}
export function fromNominatim(json) {
  return (Array.isArray(json) ? json : []).map(x => {
    const a = x.address || {}, town = a.city || a.town || a.village || a.hamlet || '';
    const street = [a.house_number, a.road].filter(Boolean).join(' ');
    const label = x.name || street || a.postcode || town || (x.display_name || '').split(',')[0];
    return {
      label, sub: join([x.name && street, town !== label && town, a.county, a.postcode !== label && a.postcode, a.country]),
      lat: num(x.lat), lon: num(x.lon), countryCode: (a.country_code || '').toUpperCase(), postcode: a.postcode || '',
      kind: x.type || '', source: 'nominatim'
    };
  }).filter(r => r.label && r.lat != null && r.lon != null);
}

const bare = s => String(s || '').replace(/\s/g, '').toUpperCase();
/**
 * How exact a result is for the text that was searched.
 * Open map data holds only some full Eircodes, so an Eircode search often lands on the
 * routing-key area (the first three characters). The page must say so instead of implying a doorstep.
 */
export function precision(q, r) {
  const codes = detectPostcode(q);
  if (!codes.length) return 'place';
  if (r.postcode && bare(r.postcode) === bare(q)) return 'exact';
  return 'area';
}
export function precisionWords(q, r) {
  const p = precision(q, r);
  if (p === 'exact') return `Found ${formatPostcode(q)}: ${r.label}.`;
  if (p === 'area') return `The open map does not hold the exact point for ${formatPostcode(q)}. Showing the nearest match: ${join([r.label, r.sub])}.`;
  return `Found ${join([r.label, r.sub])}.`;
}

const wait = ms => new Promise(r => setTimeout(r, ms));
// Nominatim allows one request a second. Requests are queued one behind another and spaced
// immediately before each is sent, so searches that overlap can never bunch up.
let nominatimQueue = Promise.resolve(), nominatimLast = 0;
function nominatimTurn(gap, now) {
  const turn = nominatimQueue.then(async () => { const since = now() - nominatimLast; if (since < gap) await wait(gap - since); nominatimLast = now(); });
  nominatimQueue = turn.catch(() => {});
  return turn;
}
async function getJSON(url, fetcher, timeout) {
  const c = typeof AbortController === 'function' ? new AbortController() : null;
  const t = c && setTimeout(() => c.abort(), timeout);
  try { const res = await fetcher(url, {signal: c?.signal, headers: {Accept: 'application/json'}}); if (!res.ok) throw Error('HTTP ' + res.status); return await res.json(); }
  finally { clearTimeout(t); }
}

/**
 * Find an address, place name or postcode anywhere in the world.
 * Returns {results, source, error}. Never throws: with no network it returns an empty list and a plain message.
 */
export async function geocode(q, {fetcher = globalThis.fetch, lang, limit = 5, near, timeout = 8000, gap = 1100, now = () => Date.now()} = {}) {
  const text = String(q || '').trim();
  if (text.length < 3) return {results: [], source: null, error: 'Type at least three characters.'};
  const codes = detectPostcode(text), query = codes.length ? formatPostcode(text) : text;
  try {
    const results = fromPhoton(await getJSON(photonUrl(query, {limit, lang, near}), fetcher, timeout));
    if (results.length) return {results, source: 'photon', error: null};
  } catch { /* fall through to the second service */ }
  try {
    await nominatimTurn(gap, now);
    const results = fromNominatim(await getJSON(nominatimUrl(query, {limit, lang, countryCodes: codes.length === 1 ? [codes[0].cc] : null}), fetcher, timeout));
    return {results, source: 'nominatim', error: results.length ? null : 'No address matched. Try the street and town, or a nearby landmark.'};
  } catch {
    return {results: [], source: null, error: 'Address search can’t be reached right now. You may be offline. County and town search still work.'};
  }
}
