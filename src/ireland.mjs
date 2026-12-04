// Map of Ireland — Places & Faces. One shared state, two renderers:
// a lightweight SVG engine (counties, provinces, statistics, culture) and MapLibre (street, guides).
import {adaptDirectory} from './directory.mjs';
import {IRELAND, bounds, countyAt, haversineKm, areaKm2, isEircode, isNIPostcode} from './ireland/geo.mjs';
import {SvgEngine} from './ireland/svg-engine.mjs';

const STREET = 'https://tiles.openfreemap.org/styles/liberty';
const ACCENT = '#FC5200';
const ORDER = ['Leinster', 'Munster', 'Connacht', 'Ulster'];
const MODES = ['counties', 'provinces', 'stats', 'culture', 'street', 'guides'];
const CATS = {healthcare: 'Healthcare', education: 'Education', shopping: 'Shopping', accommodation: 'Accommodation', leisure: 'Leisure and culture', public: 'Public services'};
// Every listing in a sector comes from the all-island directory (public fields only), hosted on Cloudflare R2.
const DIR = 'https://pub-c4e17749e9714e4aa921bbe22f8936f0.r2.dev/directory';
const SECTOR_RX = {
  healthcare: /GP|medical|hospital|clinic|pharmac|dentist|optician|therap|care &|disability|health/i,
  education: /school|educat|librar|college|universit|childcare|early years/i,
  shopping: /shop|retail|beauty|personal care/i,
  accommodation: /hotel|accommodation|hostel|b&b/i,
  leisure: /theatre|arts|culture|sport|fitness|park|beach|outdoor|restaurant|caf|\bpubs?\b|\bbars?\b/i,
  public: /government|garda|emergency|worship|communit|charit|bank|credit union|court|justice|post office|council|public|social|politic|constituency/i
};
const ACCESS = {stepFree: 'Step-free access', quietWaiting: 'Quiet waiting area', accessibleToilet: 'Accessible toilet', sensoryInfo: 'Sensory information', visualGuide: 'Visual route guide', tour360: '360° preview'};
const PGA = {Leinster: 'Laighin', Munster: 'An Mhumhain', Connacht: 'Connachta', Ulster: 'Ulaidh'};
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const fmt = n => n == null ? '—' : Number(n).toLocaleString('en-IE');
const EMBED = new URLSearchParams(location.search).get('embed') === '1';
// Links to other site pages resolve against the page address, not <base> (on Wix the code is served from a CDN).
const site = p => /^[a-z]+:/i.test(p) ? p : new URL(p, location.origin + location.pathname.replace(/[^/]*$/, '')).href;

const S = {
  mode: 'counties', county: null, province: null, hover: null, layer: 'gaeltacht', metric: 'pop', theme: 'standard', ga: false, labels: true,
  reduce: matchMedia('(prefers-reduced-motion: reduce)').matches, cats: new Set(), access: new Set(), radius: 0, me: null,
  data: {}, places: [], byCounty: {}, map: null, svg: null, listings: [], listMsg: '', listKey: ''
};
const reduce = () => S.reduce || S.theme === 'sensory';

// ───────────── data ─────────────
const getJSON = u => fetch(u).then(r => { if (!r.ok) throw Error(u + ' ' + r.status); return r.json(); });
async function loadCore() {
  const [counties, provinces, census, towns, placesRaw] = await Promise.all([
    getJSON('./data/ireland/counties.geojson'), getJSON('./data/ireland/provinces.geojson'), getJSON('./data/ireland/census.json'),
    getJSON('./data/ireland/towns.json'), fetch('./data/places.json').then(r => r.text())]);
  Object.assign(S.data, {counties, provinces, census, towns: towns.towns});
  for (const f of counties.features) { f.properties.area = Math.round(areaKm2(f.geometry)); S.byCounty[f.properties.id] = []; }
  setPlaces(placesRaw, false);
}
function setPlaces(raw, merge) {
  const rows = typeof raw === 'string' ? JSON.parse(raw) : raw, list = adaptDirectory(rows);
  const extra = Array.isArray(rows) ? rows : rows.places || rows.features?.map(f => f.properties) || [];
  const add = list.map((p, i) => ({...p, category: extra[i]?.category || 'other', accessibility: extra[i]?.accessibility || {}, planner: extra[i]?.planner || 'plan.html', tour: extra[i]?.tour || null, imported: merge}));
  S.places = merge ? S.places.concat(add) : add;
  for (const k in S.byCounty) S.byCounty[k] = [];
  for (const p of S.places) { const f = countyAt([p.lon, p.lat], S.data.counties.features); p.county = f?.properties.id || null; if (p.county) S.byCounty[p.county].push(p); }
  $('irlGuideCount').textContent = S.places.length;
}
const layerCache = {};
const loadLayer = name => layerCache[name] ||= getJSON(`./data/ireland/${name}.geojson`);
const county = id => S.data.counties.features.find(f => f.properties.id === id);

// ───────────── sector listings ─────────────
const dslug = s => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const dirCache = {};
const dirGet = path => dirCache[path] ||= getJSON(`${DIR}/${path}`).catch(e => { delete dirCache[path]; throw e; });
const sectorOf = cat => Object.keys(SECTOR_RX).find(k => SECTOR_RX[k].test(cat || '')) || null;
let listSeq = 0;
async function loadListings() {
  const key = [...S.cats].sort().join(',') + '|' + (S.county || S.province || '');
  if (key === S.listKey) return; S.listKey = key;
  const seq = ++listSeq, area = S.county ? county(S.county).properties : null, prov = area ? area.province : S.province;
  if (!S.cats.size || !prov) { S.listings = []; S.listMsg = S.cats.size ? 'pick' : ''; drawListings(); renderDetail(); return; }
  S.listings = []; S.listMsg = 'loading'; drawListings(); renderDetail();
  try {
    const idx = await dirGet('index.json');
    const cats = idx.categories.filter(c => S.cats.has(sectorOf(c)));
    const got = await Promise.allSettled(cats.map(c => dirGet(`${prov.toLowerCase()}/${dslug(c)}.json`)));
    if (seq !== listSeq) return;
    S.listAttr = idx.attribution;
    let rows = got.flatMap(r => r.status === 'fulfilled' ? r.value : []);
    if (area) rows = rows.filter(p => p.county === area.name);
    S.listings = rows.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon)).sort((a, b) => a.name.localeCompare(b.name, 'en-IE'));
    const failed = got.some(r => r.status === 'rejected');
    S.listMsg = failed ? (rows.length ? 'partial' : 'error') : '';
    if (failed) S.listKey = '';
  } catch { if (seq !== listSeq) return; S.listings = []; S.listMsg = 'error'; S.listKey = ''; }
  drawListings(); renderDetail();
  const where = area ? cname(area) : pname(prov), what = [...S.cats].map(k => CATS[k]).join(' and ');
  announce(S.listMsg === 'error' ? 'Listings could not load.' : `${fmt(S.listings.length)} ${what} listings in ${where}${S.listMsg === 'partial' ? ', but some could not load' : ''}.`);
}
function drawListings() {
  const svgOn = S.mode === 'counties' || S.mode === 'stats';
  S.svg?.listings(svgOn ? S.listings : [], openListing, reduce());
  const m = S.map; if (!m?.getSource('listings')) return;
  m.getSource('listings').setData({type: 'FeatureCollection', features: (SVG_MODES.has(S.mode) ? [] : S.listings).map((p, i) => ({type: 'Feature', properties: {i}, geometry: {type: 'Point', coordinates: [p.lon, p.lat]}}))});
  pingMap();
}
let pingRaf;
function pingMap() {
  const m = S.map; cancelAnimationFrame(pingRaf); if (!m?.getLayer('listing-ping')) return;
  if (reduce() || !S.listings.length) { m.setPaintProperty('listing-ping', 'circle-opacity', 0); return; }
  const t0 = performance.now(), dur = 1400, n = 3;
  const step = now => {
    const t = (now - t0) / dur; if (t >= n) { m.setPaintProperty('listing-ping', 'circle-opacity', 0); return; }
    const f = t % 1; m.setPaintProperty('listing-ping', 'circle-radius', 5 + f * 16); m.setPaintProperty('listing-ping', 'circle-opacity', .55 * (1 - f));
    pingRaf = requestAnimationFrame(step);
  };
  pingRaf = requestAnimationFrame(step);
}
function listingCard(p) {
  const code = p.eircode ? ` · ${esc(p.eircode)}` : '';
  return `<strong>${esc(p.name)}</strong><br><small>${esc(p.address || p.county)}${code} · ${esc(p.category)}</small>
    <p class="irl-acc-note">No Places &amp; Faces route guide yet.</p>
    ${p.website && /^https?:/i.test(p.website) ? `<a href="${esc(p.website)}" target="_blank" rel="noopener">Website →</a> · ` : ''}${p.directions && /^https:/i.test(p.directions) ? `<a href="${esc(p.directions)}" target="_blank" rel="noopener">Directions →</a>` : ''}`;
}
function openListing(p) {
  if (!p) return;
  if (S.map && !SVG_MODES.has(S.mode)) new window.maplibregl.Popup({offset: 10, maxWidth: '300px'}).setLngLat([p.lon, p.lat]).setHTML(listingCard(p)).addTo(S.map);
  else { const box = $('irlPop'); box.innerHTML = listingCard(p) + '<button type="button" class="irl-x" aria-label="Close">×</button>'; box.hidden = false; box.querySelector('.irl-x').onclick = () => { box.hidden = true; }; (box.querySelector('a') || box.querySelector('.irl-x')).focus(); }
  S.svg?.ping(S.listings.indexOf(p), reduce());
}
function listingsHtml(where) {
  if (!S.cats.size) return '';
  const what = [...S.cats].map(k => CATS[k]).join(' and ');
  if (S.listMsg === 'loading') return `<p class="irl-ls-head">Finding every ${esc(what.toLowerCase())} listing in ${esc(where)}…</p>`;
  if (S.listMsg === 'error') return `<p class="irl-ls-head">${esc(what)} listings could not load. Check your connection and try again.</p>`;
  return `<p class="irl-ls-head"><b>${fmt(S.listings.length)}</b> ${esc(what)} listing${S.listings.length === 1 ? '' : 's'} in ${esc(where)}</p>
    ${S.listMsg === 'partial' ? '<p class="small muted">Some listings could not load, so this list may be incomplete. Choose the sector again to retry.</p>' : ''}
    ${S.listings.length ? `<ul class="irl-guides irl-ls">${S.listings.map((p, i) => `<li><button type="button" data-listing="${i}">${esc(p.name)}<small>${esc(p.address || p.town || p.county)}${p.eircode ? ' · ' + esc(p.eircode) : ''} · ${esc(p.category)}</small></button></li>`).join('')}</ul>` : ''}
    ${S.listAttr ? `<p class="small muted irl-ls-attr">${esc(S.listAttr)}</p>` : ''}`;
}
const cname = p => S.ga ? p.ga : p.name;
const pname = p => S.ga ? PGA[p] : p;
const pop = id => S.data.census.counties[id]?.pop ?? null;

// ───────────── filters ─────────────
function visiblePlaces() {
  return S.places.filter(p => (!S.cats.size || S.cats.has(p.category))
    && [...S.access].every(k => p.accessibility?.[k] === true)
    && (!S.radius || !S.me || haversineKm(S.me, [p.lon, p.lat]) <= S.radius));
}

// ───────────── SVG renderer ─────────────
const SVG_MODES = new Set(['counties', 'provinces', 'stats', 'culture']);
const RAMP = ['#FFF1E8', '#FFD2B5', '#FFAE80', '#FF8247', '#FC5200', '#B53A00'];
function metricValue(id) {
  if (S.metric === 'pop') return pop(id);
  if (S.metric === 'density') { const p = pop(id); return p == null ? null : p / county(id).properties.area; }
  if (S.metric === 'guides') return S.byCounty[id].length;
  if (S.metric === 'towns') return county(id).properties.ni ? null : S.data.towns.filter(t => t[4] === id).length;
}
function fills() {
  if (S.mode !== 'stats') return {};
  const ids = S.data.counties.features.map(f => f.properties.id), vals = ids.map(metricValue).filter(v => v != null), sorted = [...vals].sort((a, b) => a - b);
  const q = v => RAMP[Math.min(RAMP.length - 1, Math.floor(sorted.findIndex(x => x >= v) / Math.max(1, sorted.length - 1) * RAMP.length))];
  const out = {}; for (const id of ids) { const v = metricValue(id); out[id] = v == null ? 'url(#irl-nodata)' : (S.metric === 'guides' && v === 0 ? '#F3F3F7' : q(v)); }
  renderLegend(sorted); return out;
}
function renderLegend(sorted) {
  const lg = $('irlLegend'); if (S.mode !== 'stats') { lg.hidden = true; return; }
  const label = {pop: 'Population, Census 2022', density: 'People per km², Census 2022', guides: 'Route guides', towns: 'Census towns, 2022'}[S.metric];
  lg.hidden = false;
  lg.innerHTML = `<b>${label}</b><div class="ramp">${RAMP.map(c => `<i style="background:${c}"></i>`).join('')}</div><div class="ends"><span>${fmt(Math.round(sorted[0] ?? 0))}</span><span>${fmt(Math.round(sorted.at(-1) ?? 0))}</span></div>${S.metric !== 'guides' ? '<p><i class="hatch"></i> No official county figure. Northern Ireland publishes Census 2021 by council area.</p>' : ''}`;
}
function drawSvg() {
  const svg = S.svg; if (!svg) return;
  if (S.mode === 'provinces') svg.regions('province', S.data.provinces.features.map(f => ({id: f.properties.province, name: pname(f.properties.province), label: pname(f.properties.province).toUpperCase(), feature: f, cls: 'prov-' + f.properties.province.toLowerCase(), title: `${pname(f.properties.province)}, province`})));
  else svg.regions('county', S.data.counties.features.map(f => {
    const p = f.properties, v = S.mode === 'stats' ? metricValue(p.id) : null;
    return {id: p.id, name: cname(p), label: cname(p), feature: f, cls: 'prov-' + p.province.toLowerCase(), title: `${S.ga ? '' : 'County '}${cname(p)}, ${pname(p.province)}${S.mode === 'stats' ? ': ' + (v == null ? 'no official county figure' : fmt(Math.round(v))) : ''}`};
  }));
  svg.labels(S.labels);
  svg.pins(S.mode === 'counties' || S.mode === 'stats' ? visiblePlaces() : [], openPlace);
  syncSvg();
}
function syncSvg() { S.svg?.state({selected: S.mode === 'provinces' ? S.province : S.county, hover: S.hover, fills: fills(), dim: S.mode === 'culture'}); }
const LAYER_NOTE = {
  gaeltacht: 'Gaeltacht areas: the statutory Irish-language districts in the Republic, the areas used for Census 2022 Gaeltacht results.',
  dioceses: 'Catholic dioceses in the Republic. These are church boundaries, not census areas, and this dataset covers the Republic only.',
  nuts3: 'NUTS 3 statistical regions of the Republic (current EU classification), built from county boundaries. Northern Ireland belongs to the UK regions.'
};
async function drawOverlay() {
  if (S.mode !== 'culture') { S.svg?.overlay([], ''); return; }
  try { const fc = await loadLayer(S.layer); S.svg.overlay(fc.features, 'ov-' + S.layer); $('irlLayerNote').textContent = LAYER_NOTE[S.layer]; }
  catch { $('irlLayerNote').textContent = 'This layer could not load.'; }
}

// ───────────── MapLibre renderer (street, guides) ─────────────
function loadML() {
  if (window.maplibregl) return Promise.resolve(window.maplibregl);
  return new Promise((ok, no) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = './vendor/maplibre-gl.css'; document.head.append(css);
    const s = document.createElement('script'); s.src = './vendor/maplibre-gl.js'; s.async = true; s.onload = () => ok(window.maplibregl); s.onerror = () => no(Error('Map library could not load')); document.head.append(s);
  });
}
let mapReady;
function ensureMap() {
  return mapReady ||= loadML().then(ml => new Promise(ok => {
    const m = S.map = new ml.Map({container: 'irlMap', style: STREET, bounds: IRELAND, fitBoundsOptions: {padding: 30}, attributionControl: false, fadeDuration: reduce() ? 0 : 300, dragRotate: false, pitchWithRotate: false});
    m.addControl(new ml.NavigationControl({showCompass: false}), 'bottom-right');
    m.addControl(new ml.AttributionControl({compact: true, customAttribution: '<a href="https://openfreemap.org">OpenFreeMap</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}));
    m.on('load', () => {
      m.addSource('counties', {type: 'geojson', data: S.data.counties, promoteId: 'id'});
      m.addLayer({id: 'county-line', type: 'line', source: 'counties', paint: {'line-color': '#121212', 'line-width': 1.2, 'line-opacity': .5}});
      m.addLayer({id: 'county-sel', type: 'line', source: 'counties', filter: ['==', ['get', 'id'], ''], paint: {'line-color': ACCENT, 'line-width': 3.5}});
      m.addSource('places', {type: 'geojson', data: placesFC(), cluster: true, clusterRadius: 48, clusterMaxZoom: 14});
      m.addLayer({id: 'clusters', type: 'circle', source: 'places', filter: ['has', 'point_count'], paint: {'circle-color': ACCENT, 'circle-radius': ['step', ['get', 'point_count'], 16, 10, 22, 100, 30], 'circle-stroke-color': '#fff', 'circle-stroke-width': 3}});
      m.addLayer({id: 'cluster-n', type: 'symbol', source: 'places', filter: ['has', 'point_count'], layout: {'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 13}, paint: {'text-color': '#fff'}});
      m.addLayer({id: 'place', type: 'circle', source: 'places', filter: ['!', ['has', 'point_count']], paint: {'circle-color': ACCENT, 'circle-radius': 8, 'circle-stroke-color': '#fff', 'circle-stroke-width': 3}});
      m.addSource('listings', {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
      m.addLayer({id: 'listing-ping', type: 'circle', source: 'listings', paint: {'circle-color': ACCENT, 'circle-radius': 5, 'circle-opacity': 0, 'circle-radius-transition': {duration: 0}, 'circle-opacity-transition': {duration: 0}}});
      m.addLayer({id: 'listing', type: 'circle', source: 'listings', paint: {'circle-color': '#121212', 'circle-radius': 5, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2}});
      m.addSource('me', {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
      m.addLayer({id: 'me', type: 'circle', source: 'me', paint: {'circle-color': '#1A73E8', 'circle-radius': 7, 'circle-stroke-color': '#fff', 'circle-stroke-width': 3}});
      syncMap(); drawListings(); ok(m);
    });
    m.on('click', 'clusters', e => { const f = e.features[0]; m.getSource('places').getClusterExpansionZoom(f.properties.cluster_id).then(z => m.easeTo({center: f.geometry.coordinates, zoom: z, duration: reduce() ? 0 : 600})); });
    m.on('click', 'place', e => openPlace(S.places.find(p => p.id === e.features[0].properties.id)));
    m.on('click', 'listing', e => openListing(S.listings[e.features[0].properties.i]));
    for (const l of ['clusters', 'place', 'listing']) { m.on('mouseenter', l, () => { m.getCanvas().style.cursor = 'pointer'; }); m.on('mouseleave', l, () => { m.getCanvas().style.cursor = ''; }); }
  }));
}
const placesFC = () => ({type: 'FeatureCollection', features: visiblePlaces().map(p => ({type: 'Feature', properties: {id: p.id, name: p.name}, geometry: {type: 'Point', coordinates: [p.lon, p.lat]}}))});
function syncMap() {
  const m = S.map; if (!m?.getSource('places')) return;
  m.getSource('places').setData(placesFC());
  m.setFilter('county-sel', ['==', ['get', 'id'], S.county || '']);
  m.getSource('me').setData({type: 'FeatureCollection', features: S.me ? [{type: 'Feature', properties: {}, geometry: {type: 'Point', coordinates: S.me}}] : []});
}
function placeCard(p) {
  const a = p.accessibility || {};
  return `<strong>${esc(p.name)}</strong><br><small>${esc(p.address)} · ${esc(CATS[p.category] || 'Other')}</small>
    <ul class="irl-acc">${Object.entries(ACCESS).map(([k, l]) => `<li class="${a[k] === true ? 'yes' : a[k] === false ? 'no' : 'nv'}">${l}: ${a[k] === true ? 'yes, verified' : a[k] === false ? 'no' : 'not verified'}</li>`).join('')}</ul>
    <p class="irl-acc-note">Marked yes only when Places &amp; Faces has verified it on site.</p>
    <a href="${esc(site(p.planner))}">Plan the visit →</a>${p.tour ? ` · <a href="${esc(site(p.tour))}">360° preview →</a>` : ''}`;
}
function openPlace(p) {
  if (!p) return;
  if (S.map && !SVG_MODES.has(S.mode)) new window.maplibregl.Popup({offset: 14, maxWidth: '300px'}).setLngLat([p.lon, p.lat]).setHTML(placeCard(p)).addTo(S.map);
  else { const box = $('irlPop'); box.innerHTML = placeCard(p) + '<button type="button" class="irl-x" aria-label="Close">×</button>'; box.hidden = false; box.querySelector('.irl-x').onclick = () => { box.hidden = true; }; box.querySelector('a')?.focus(); }
}

// ───────────── selection and modes ─────────────
function fitTo(b) {
  if (SVG_MODES.has(S.mode)) S.svg?.fit(b);
  else S.map?.fitBounds(b, {padding: innerWidth < 860 ? 30 : 70, duration: reduce() ? 0 : 900, maxZoom: 12});
}
async function selectCounty(id, {move = true} = {}) {
  if (!county(id)) return;
  if (S.mode === 'provinces') await setMode('counties', {quiet: true});
  S.county = id; S.province = null;
  syncAll(); if (move) fitTo(bounds(county(id).geometry)); pushState();
  announce(`County ${county(id).properties.name} selected.`);
}
function selectProvince(p) {
  S.province = p; S.county = null; syncAll();
  const f = S.data.provinces.features.find(f => f.properties.province === p); if (f) fitTo(bounds(f.geometry)); pushState();
  announce(`${p} selected.`);
}
function clearSelection() { S.county = S.province = null; syncAll(); fitTo(IRELAND); pushState(); announce('Whole island.'); }
async function setMode(mode, {quiet} = {}) {
  if (!MODES.includes(mode)) return;
  S.mode = mode; if (mode === 'provinces') S.county = null; else S.province = null;
  document.querySelectorAll('.irl-modes [data-mode]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.mode === mode)));
  const svgMode = SVG_MODES.has(mode);
  $('irlSvg').hidden = !svgMode; $('irlMap').hidden = svgMode; $('irlPop').hidden = true; $('irlMapMsg').hidden = true;
  $('irlCulture').hidden = mode !== 'culture'; $('irlStats').hidden = mode !== 'stats'; $('irlFilters').hidden = !(mode === 'guides' || mode === 'street' || mode === 'counties');
  if (svgMode) { drawSvg(); await drawOverlay(); if (mode !== 'stats') $('irlLegend').hidden = true; }
  else {
    $('irlLegend').hidden = true;
    try { await ensureMap(); S.map.resize(); syncMap(); } catch { const m = $('irlMapMsg'); m.hidden = false; m.textContent = 'The street map could not load. The county, province, statistics and culture maps still work.'; }
  }
  drawListings(); loadListings(); renderDetail(); renderList(); pushState();
  const sel = S.county ? bounds(county(S.county).geometry) : S.province ? bounds(S.data.provinces.features.find(f => f.properties.province === S.province).geometry) : IRELAND;
  if (!quiet) fitTo(sel);
}
function syncAll() { syncSvg(); syncMap(); renderDetail(); renderList(); loadListings(); }

// ───────────── panel ─────────────
let liveT;
function announce(t) { clearTimeout(liveT); liveT = setTimeout(() => { $('irlLive').textContent = t; }, 60); }
function renderDetail() {
  const box = $('irlDetail'), about = S.data.census._about, vis = new Set(visiblePlaces());
  if (S.county) {
    const p = county(S.county).properties, g = S.byCounty[p.id].filter(x => vis.has(x)), n = pop(p.id);
    const towns = S.data.towns.filter(t => t[4] === p.id).slice(0, 5);
    box.innerHTML = `<p class="eyebrow">${esc(pname(p.province))} · ${p.ni ? 'Northern Ireland' : 'Republic of Ireland'}</p>
      <h2>${S.ga ? esc(p.ga) : 'County ' + esc(p.name)}</h2><p class="muted" ${S.ga ? '' : 'lang="ga"'}>${S.ga ? 'County ' + esc(p.name) : esc(p.ga)}</p>
      <div class="facts"><div><span>Route guides</span><b>${g.length}</b></div>
        <div><span>${p.ni ? 'Population' : 'Population 2022'}</span><b>${p.ni ? '<abbr title="NISRA publishes Census 2021 by council area, not traditional county">n/a</abbr>' : fmt(n)}</b></div>
        <div><span>Area</span><b>${fmt(p.area)} km²</b></div></div>
      ${p.ni ? `<p class="muted small">Census 2021 results for Northern Ireland are published by council area, not county. Northern Ireland total: ${fmt(about.northern_ireland_total)}.</p>` : ''}
      ${towns.length ? `<p class="small muted">Largest towns, Census 2022: ${towns.map(t => `<button type="button" class="linkish" data-town="${esc(t[0])}">${esc(t[0])}</button> ${fmt(t[3])}`).join(' · ')}</p>` : ''}
      ${g.length ? `<ul class="irl-guides">${g.map(pl => `<li><button type="button" data-place="${esc(pl.id)}">${esc(pl.name)}<small>${esc(pl.address)} · ${esc(CATS[pl.category] || 'Other')}</small></button></li>`).join('')}</ul>`
        : `<p class="muted">No route guides in ${esc(cname(p))} yet${S.cats.size || S.access.size || S.radius ? ' that match your filters' : ''}.</p>`}
      ${listingsHtml(cname(p))}
      <div class="row"><a class="btn" href="${site('index.html#contact')}">${g.length ? 'Add a venue' : 'Bring Places &amp; Faces to ' + esc(p.name)}</a><button type="button" class="chip irl-clear">Whole island</button></div>`;
  } else if (S.province) {
    const cs = S.data.counties.features.filter(f => f.properties.province === S.province);
    const total = cs.reduce((a, f) => a + (pop(f.properties.id) || 0), 0), hasNI = cs.some(f => f.properties.ni);
    box.innerHTML = `<p class="eyebrow">Province</p><h2>${esc(pname(S.province))}</h2>
      <div class="facts"><div><span>Counties</span><b>${cs.length}</b></div><div><span>Route guides</span><b>${cs.reduce((a, f) => a + S.byCounty[f.properties.id].length, 0)}</b></div><div><span>${hasNI ? 'Pop. 2022, ROI part' : 'Population 2022'}</span><b>${fmt(total)}</b></div></div>
      <p class="muted">Choose a county in ${esc(pname(S.province))}.</p>${listingsHtml(pname(S.province))}<div class="row"><button type="button" class="chip irl-clear">Whole island</button></div>`;
  } else {
    box.innerHTML = `<p class="eyebrow">Island of Ireland</p><h2>32 counties · 4 provinces</h2>
      <div class="facts"><div><span>Republic, 2022</span><b>${fmt(about.republic_total)}</b></div><div><span>N. Ireland, 2021</span><b>${fmt(about.northern_ireland_total)}</b></div><div><span>Guides</span><b>${vis.size}</b></div></div>
      <p class="muted">${S.mode === 'guides' ? 'Orange markers are route guides; a number groups nearby guides.' : 'Select a county on the map or in the list below.'}</p>
      ${S.listMsg === 'pick' ? `<p class="irl-ls-head">Choose a county to see every ${esc([...S.cats].map(k => CATS[k]).join(' and ').toLowerCase())} listing in it.</p>` : ''}`;
  }
  box.querySelector('.irl-clear')?.addEventListener('click', clearSelection);
  box.querySelectorAll('[data-listing]').forEach(b => b.addEventListener('click', () => openListing(S.listings[+b.dataset.listing])));
  box.querySelectorAll('[data-place]').forEach(b => b.addEventListener('click', async () => { const p = S.places.find(x => x.id === b.dataset.place); await flyTo([p.lon, p.lat], 14, 'guides'); openPlace(p); }));
  box.querySelectorAll('[data-town]').forEach(b => b.addEventListener('click', () => { const t = S.data.towns.find(x => x[0] === b.dataset.town); flyTo([t[1], t[2]], 13); }));
}
async function flyTo(pt, z, mode = 'street') {
  if (SVG_MODES.has(S.mode)) await setMode(mode, {quiet: true});
  S.map?.easeTo({center: pt, zoom: z, duration: reduce() ? 0 : 900});
}
function renderList() {
  $('irlList').innerHTML = ORDER.map(p => `<h3>${esc(pname(p))}</h3><div>${S.data.counties.features.filter(f => f.properties.province === p).sort((a, b) => cname(a.properties).localeCompare(cname(b.properties), 'ga'))
    .map(f => `<button type="button" data-county="${f.properties.id}" aria-pressed="${f.properties.id === S.county}" class="${S.byCounty[f.properties.id].length ? 'has-guide' : ''}">${esc(cname(f.properties))}</button>`).join('')}</div>`).join('');
}

// ───────────── search ─────────────
let results = [], active = -1;
const norm = s => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
function search(q) {
  const box = $('irlResults'), n = norm(q.trim());
  if (!n) { box.hidden = true; results = []; $('irlSearch').setAttribute('aria-expanded', 'false'); return; }
  results = [];
  if (isEircode(q)) results.push({type: 'note', label: 'Eircode lookup needs a licensed Eircode dataset, which this map does not have yet. Try the town or county name.'});
  if (isNIPostcode(q)) results.push({type: 'postcode', label: q.toUpperCase().trim(), sub: 'Northern Ireland postcode'});
  results.push(
    ...S.data.counties.features.filter(f => norm(f.properties.name).includes(n) || norm(f.properties.ga).includes(n)).map(f => ({type: 'county', id: f.properties.id, label: 'County ' + f.properties.name, sub: f.properties.ga})),
    ...ORDER.filter(p => norm(p).includes(n) || norm(PGA[p]).includes(n)).map(p => ({type: 'province', id: p, label: p, sub: 'Province · ' + PGA[p]})),
    ...S.places.filter(p => norm(p.name + ' ' + p.address).includes(n)).map(p => ({type: 'place', place: p, label: p.name, sub: 'Route guide'})),
    ...S.data.towns.filter(t => norm(t[0]).includes(n)).slice(0, 6).map(t => ({type: 'town', town: t, label: t[0], sub: (county(t[4]) ? 'Co. ' + county(t[4]).properties.name + ' · ' : '') + fmt(t[3]) + ' people, 2022'})));
  results = results.slice(0, 10); active = results.findIndex(r => r.type !== 'note');
  box.innerHTML = results.length ? results.map((r, i) => `<li role="option" id="irlr${i}" aria-selected="${i === active}" data-i="${i}" class="${r.type}">${esc(r.label)} <small>${esc(r.sub || '')}</small></li>`).join('') : '<li role="option" aria-disabled="true">No matches. Try a county, town or place.</li>';
  box.hidden = false; $('irlSearch').setAttribute('aria-expanded', 'true');
  $('irlSearch').setAttribute('aria-activedescendant', active >= 0 ? 'irlr' + active : '');
}
async function choose(r) {
  if (!r || r.type === 'note') return;
  $('irlResults').hidden = true; $('irlSearch').setAttribute('aria-expanded', 'false');
  if (r.type === 'county') selectCounty(r.id);
  else if (r.type === 'province') { await setMode('provinces', {quiet: true}); selectProvince(r.id); }
  else if (r.type === 'place') { S.county = r.place.county; await flyTo([r.place.lon, r.place.lat], 14, 'guides'); syncAll(); openPlace(r.place); }
  else if (r.type === 'town') { S.county = r.town[4] || S.county; await flyTo([r.town[1], r.town[2]], 13); syncAll(); announce(`${r.town[0]}, ${fmt(r.town[3])} people at Census 2022.`); }
  else if (r.type === 'postcode') {
    try {
      const j = await getJSON('https://api.postcodes.io/postcodes/' + encodeURIComponent(r.label.replace(/\s+/g, '')));
      const pt = [j.result.longitude, j.result.latitude], f = countyAt(pt, S.data.counties.features);
      if (f) S.county = f.properties.id; await flyTo(pt, 14); syncAll(); announce(`Postcode ${r.label} found.`);
    } catch { $('irlToolMsg').textContent = 'That postcode could not be found.'; }
  }
}

// ───────────── tools ─────────────
function pushState() {
  const h = new URLSearchParams();
  if (S.mode !== 'counties') h.set('mode', S.mode); if (S.county) h.set('county', S.county); if (S.province) h.set('province', S.province.toLowerCase());
  if (S.mode === 'culture') h.set('layer', S.layer); if (S.mode === 'stats') h.set('metric', S.metric);
  if (S.theme !== 'standard') h.set('theme', S.theme); if (S.ga) h.set('lang', 'ga');
  // Full URL on purpose: a relative one would resolve against <base> (the CDN) and be refused as cross-origin.
  try { history.replaceState(null, '', location.href.split('#')[0] + (h.toString() ? '#' + h : '')); } catch { /* sharing still works via Copy link */ }
}
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
function exportGeoJSON() {
  const f = S.county ? [county(S.county)] : S.province ? S.data.counties.features.filter(x => x.properties.province === S.province) : S.data.counties.features;
  const ids = new Set(f.map(x => x.properties.id));
  const pts = S.places.filter(p => ids.has(p.county)).map(p => ({type: 'Feature', properties: {name: p.name, address: p.address, category: p.category, accessibility: p.accessibility}, geometry: {type: 'Point', coordinates: [p.lon, p.lat]}}));
  const fc = {type: 'FeatureCollection', licence: 'County boundaries: ireland-counties-geojson (GPL-3.0), from © OpenStreetMap contributors (ODbL). Population: CSO Census 2022 (CC BY 4.0).',
    features: [...f.map(x => ({...x, properties: {...x.properties, population_2022: pop(x.properties.id)}})), ...pts]};
  download(`places-and-faces-${S.county || (S.province || 'ireland').toLowerCase()}.geojson`, JSON.stringify(fc), 'application/geo+json');
  $('irlToolMsg').textContent = 'GeoJSON downloaded.';
}
async function copy(text, what) { try { await navigator.clipboard.writeText(text); $('irlToolMsg').textContent = what + ' copied.'; } catch { $('irlToolMsg').textContent = text; } }
function setTheme(t) {
  S.theme = t; document.body.dataset.mapTheme = t;
  document.querySelectorAll('[data-theme-btn]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.themeBtn === t)));
  pushState();
}
async function saveOffline() {
  const msg = $('irlToolMsg');
  if (!('serviceWorker' in navigator) || !('caches' in window)) { msg.textContent = 'This browser cannot save maps for offline use.'; return; }
  try {
    await navigator.serviceWorker.register(new URL('/sw.js', location.origin).href); await navigator.serviceWorker.ready;
    const files = ['styles.css', 'ireland.css', 'src/ireland.mjs', 'src/ireland/geo.mjs', 'src/ireland/svg-engine.mjs', 'src/directory.mjs', 'data/ireland/counties.geojson', 'data/ireland/provinces.geojson', 'data/ireland/census.json', 'data/ireland/towns.json', 'data/ireland/gaeltacht.geojson', 'data/ireland/dioceses.geojson', 'data/ireland/nuts3.geojson', 'data/places.json', 'vendor/fonts/inter-tight-latin-400-normal.woff2', 'vendor/fonts/inter-tight-latin-500-normal.woff2', 'vendor/fonts/inter-tight-latin-600-normal.woff2', 'vendor/fonts/inter-tight-latin-700-normal.woff2', 'vendor/fonts/inter-tight-latin-800-normal.woff2'].map(u => new URL(u, document.baseURI).href);
    const c = await caches.open('pf-ireland-v1'); await c.addAll([location.href.split('#')[0], ...files]);
    msg.textContent = 'Saved on this device. The county, province, statistics and culture maps now open without a connection. The street map still needs one.';
  } catch (e) { msg.textContent = 'Could not save for offline use: ' + e.message; }
}
function importFile(file) {
  const r = new FileReader();
  r.onload = () => {
    try { const before = S.places.length; setPlaces(file.name.toLowerCase().endsWith('.csv') ? adaptDirectory(r.result) : r.result, true); syncAll(); drawSvg(); $('irlToolMsg').textContent = `Imported ${S.places.length - before} places. They stay on this device only.`; }
    catch (e) { $('irlToolMsg').textContent = 'Import failed: ' + e.message; }
  };
  r.readAsText(file);
}
function locate() {
  const msg = $('irlToolMsg');
  if (!navigator.geolocation) { msg.textContent = 'Location is not available in this browser.'; return; }
  msg.textContent = 'Asking your browser for your location…';
  navigator.geolocation.getCurrentPosition(async pos => {
    S.me = [pos.coords.longitude, pos.coords.latitude];
    const f = countyAt(S.me, S.data.counties.features); if (f) S.county = f.properties.id;
    if (!S.radius) { S.radius = 25; $('irlRadius').value = '25'; }
    await flyTo(S.me, 10, 'guides'); syncAll();
    const near = visiblePlaces().map(p => [p, haversineKm(S.me, [p.lon, p.lat])]).sort((a, b) => a[1] - b[1]);
    msg.textContent = near.length ? `Nearest guide: ${near[0][0].name}, ${near[0][1].toFixed(1)} km away.` : `No route guides within ${S.radius} km yet.`;
  }, () => { msg.textContent = 'Location was not shared, so nothing changed.'; }, {enableHighAccuracy: false, timeout: 10000});
}

// ───────────── boot ─────────────
async function boot() {
  if (EMBED) document.body.classList.add('embed');
  try { await loadCore(); } catch { $('irlDetail').innerHTML = '<h2>The map data could not load.</h2><p class="muted">Check your connection and reload the page.</p>'; return; }
  S.svg = new SvgEngine($('irlSvg'), {
    onSelect: id => S.mode === 'provinces' ? selectProvince(id) : selectCounty(id),
    onHover: id => { if (S.hover !== id) { S.hover = id; syncSvg(); document.querySelectorAll('.irl-list button').forEach(b => b.classList.toggle('hover', b.dataset.county === id)); } },
    reduceMotion: reduce
  });
  $('irlList').addEventListener('click', e => { const b = e.target.closest('[data-county]'); if (b) selectCounty(b.dataset.county); });
  $('irlList').addEventListener('mouseover', e => { const b = e.target.closest('[data-county]'); const id = b?.dataset.county || null; if (id !== S.hover) { S.hover = id; syncSvg(); } });
  const modes = document.querySelector('.irl-modes');
  modes.addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b && !b.disabled) setMode(b.dataset.mode); });
  modes.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const bs = [...modes.querySelectorAll('[data-mode]:not([disabled])')], i = bs.findIndex(b => b.dataset.mode === S.mode), d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
    const n = bs[(i + d + bs.length) % bs.length]; n.focus(); setMode(n.dataset.mode); e.preventDefault();
  });
  const input = $('irlSearch');
  input.addEventListener('input', () => search(input.value));
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!results.length) return; active = (active + (e.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length; [...$('irlResults').children].forEach((li, i) => li.setAttribute('aria-selected', String(i === active))); input.setAttribute('aria-activedescendant', 'irlr' + active); e.preventDefault(); }
    else if (e.key === 'Enter') { choose(results[active]); e.preventDefault(); }
    else if (e.key === 'Escape') { $('irlResults').hidden = true; input.setAttribute('aria-expanded', 'false'); }
  });
  $('irlResults').addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (li) choose(results[+li.dataset.i]); });
  $('irlLayer').addEventListener('change', e => { S.layer = e.target.value; drawOverlay(); pushState(); });
  $('irlMetric').addEventListener('change', e => { S.metric = e.target.value; drawSvg(); pushState(); });
  $('irlCats').innerHTML = Object.entries(CATS).map(([k, l]) => `<button type="button" class="chip" data-cat="${k}" aria-pressed="false">${l}</button>`).join('');
  $('irlAccess').innerHTML = Object.entries(ACCESS).map(([k, l]) => `<label class="irl-check"><input type="checkbox" value="${k}"> ${l}</label>`).join('');
  $('irlCats').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (!b) return; S.cats.has(b.dataset.cat) ? S.cats.delete(b.dataset.cat) : S.cats.add(b.dataset.cat); b.setAttribute('aria-pressed', String(S.cats.has(b.dataset.cat))); syncAll(); drawSvg(); });
  $('irlAccess').addEventListener('change', e => { e.target.checked ? S.access.add(e.target.value) : S.access.delete(e.target.value); syncAll(); drawSvg(); });
  $('irlRadius').addEventListener('change', e => { S.radius = +e.target.value; if (S.radius && !S.me) locate(); else { syncAll(); drawSvg(); } });
  $('irlNear').addEventListener('click', locate);
  document.querySelectorAll('[data-theme-btn]').forEach(b => b.addEventListener('click', () => setTheme(b.dataset.themeBtn)));
  $('irlLabels').addEventListener('change', e => { S.labels = e.target.checked; S.svg.labels(S.labels); });
  $('irlGa').addEventListener('change', e => { S.ga = e.target.checked; document.documentElement.lang = S.ga ? 'ga' : 'en-IE'; drawSvg(); renderDetail(); renderList(); pushState(); });
  $('irlMotion').checked = S.reduce; $('irlMotion').addEventListener('change', e => { S.reduce = e.target.checked; });
  $('irlShare').addEventListener('click', () => copy(location.href, 'Link'));
  $('irlEmbed').addEventListener('click', () => { const u = new URL(location.href); u.searchParams.set('embed', '1'); copy(`<iframe src="${u.href}" title="Map of Ireland, Places and Faces" width="100%" height="560" style="border:0" loading="lazy"></iframe>`, 'Embed code'); });
  $('irlGeo').addEventListener('click', exportGeoJSON);
  $('irlSvgOut').addEventListener('click', () => { if (!SVG_MODES.has(S.mode)) { $('irlToolMsg').textContent = 'Switch to Counties, Provinces, Statistics or Culture to download an SVG.'; return; } download('places-and-faces-ireland.svg', S.svg.svgText(), 'image/svg+xml'); $('irlToolMsg').textContent = 'SVG downloaded.'; });
  $('irlPrint').addEventListener('click', () => print());
  $('irlOffline').addEventListener('click', saveOffline);
  $('irlImport').addEventListener('change', e => e.target.files[0] && importFile(e.target.files[0]));
  addEventListener('keydown', e => { if (e.key === 'Escape' && (S.county || S.province) && document.activeElement !== input) clearSelection(); });
  const h = new URLSearchParams(location.hash.slice(1));
  setTheme(['standard', 'sensory', 'contrast', 'mono', 'dark'].includes(h.get('theme')) ? h.get('theme') : 'standard');
  if (h.get('lang') === 'ga') { $('irlGa').checked = true; S.ga = true; }
  if (h.get('layer') in LAYER_NOTE) { S.layer = h.get('layer'); $('irlLayer').value = S.layer; }
  if (['pop', 'density', 'guides', 'towns'].includes(h.get('metric'))) { S.metric = h.get('metric'); $('irlMetric').value = S.metric; }
  await setMode(MODES.includes(h.get('mode')) ? h.get('mode') : 'counties', {quiet: true});
  if (h.get('county')) selectCounty(h.get('county'));
  else if (h.get('province')) { const p = ORDER.find(p => p.toLowerCase() === h.get('province')); if (p) { await setMode('provinces', {quiet: true}); selectProvince(p); } }
  addEventListener('resize', () => { if (SVG_MODES.has(S.mode)) S.svg.fit(S.county ? bounds(county(S.county).geometry) : IRELAND, .08); });
  window.__irl = S;
}
boot();
