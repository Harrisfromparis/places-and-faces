// Faces and Places — street map (MapLibre, self-hosted, loaded on first use).
import {accuracyRing} from './geo.mjs';

const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const ATTRIB = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>';
let loading = null;
export function loadMapLibre() {
  if (window.maplibregl) return Promise.resolve(window.maplibregl);
  if (!loading) loading = new Promise((ok, no) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = './vendor/maplibre-gl.css'; document.head.append(css);
    const s = document.createElement('script'); s.src = './vendor/maplibre-gl.js'; s.async = true;
    s.onload = () => ok(window.maplibregl); s.onerror = () => { loading = null; no(Error('Map library could not load')); };
    document.head.append(s);
  });
  return loading;
}
const fc = features => ({type: 'FeatureCollection', features});
const feat = (type, coordinates, properties = {}) => ({type: 'Feature', geometry: {type, coordinates}, properties});

export class StreetMap {
  constructor(host, {onStatus} = {}) { this.host = host; this.onStatus = onStatus; }
  async init(entry, label) {
    if (this.map) { this.map.resize(); return; }
    this.entry = entry;
    const ml = await loadMapLibre();
    const box = document.createElement('div'); box.className = 'map-box'; this.host.replaceChildren(box);
    const reduce = document.documentElement.classList.contains('reduce-motion');
    const map = this.map = new ml.Map({container: box, style: STYLE, center: [entry.lon, entry.lat], zoom: 17, attributionControl: false, fadeDuration: reduce ? 0 : 300, cooperativeGestures: false});
    map.addControl(new ml.AttributionControl({compact: false, customAttribution: ATTRIB}), 'bottom-right');
    map.addControl(new ml.ScaleControl({unit: 'metric'}), 'bottom-left');
    this.failed = false;
    map.on('error', e => { if (!this.loaded) { this.failed = true; this.onStatus?.('offline', e?.error?.message); } });
    const el = document.createElement('div'); el.className = 'pin-entrance';
    el.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M8 36V18a12 12 0 0 1 24 0v18" fill="#fff" stroke="#121212" stroke-width="2.5"/><circle cx="20" cy="20" r="4.5" fill="#FC5200"/></svg><span></span>';
    el.querySelector('span').textContent = label || 'Entrance';
    el.setAttribute('role', 'img'); el.setAttribute('aria-label', (label || 'Entrance') + ' — entrance');
    this.entryMarker = new ml.Marker({element: el, anchor: 'bottom'}).setLngLat([entry.lon, entry.lat]).addTo(map);
    await new Promise(resolve => {
      const t = setTimeout(() => { if (!this.loaded) { this.failed = true; this.onStatus?.('offline'); } resolve(); }, 9000);
      map.once('load', () => { clearTimeout(t); this.loaded = true; this.failed = false; this.addLayers(); this.onStatus?.('ready'); resolve(); });
    });
  }
  addLayers() {
    const m = this.map;
    for (const id of ['pf-accuracy', 'pf-heading', 'pf-route', 'pf-me']) m.addSource(id, {type: 'geojson', data: fc([])});
    m.addLayer({id: 'pf-accuracy', type: 'fill', source: 'pf-accuracy', paint: {'fill-color': '#121212', 'fill-opacity': .08}});
    m.addLayer({id: 'pf-accuracy-line', type: 'line', source: 'pf-accuracy', paint: {'line-color': '#121212', 'line-opacity': .25, 'line-width': 1}});
    m.addLayer({id: 'pf-route-casing', type: 'line', source: 'pf-route', layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': '#FFFFFF', 'line-width': 9}});
    m.addLayer({id: 'pf-route', type: 'line', source: 'pf-route', layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': '#FC5200', 'line-width': 5}, filter: ['!=', ['get', 'kind'], 'bearing']});
    m.addLayer({id: 'pf-route-bearing', type: 'line', source: 'pf-route', layout: {'line-cap': 'round'}, paint: {'line-color': '#FC5200', 'line-width': 4, 'line-dasharray': [1, 2]}, filter: ['==', ['get', 'kind'], 'bearing']});
    m.addLayer({id: 'pf-heading', type: 'fill', source: 'pf-heading', paint: {'fill-color': '#121212', 'fill-opacity': .22}});
    m.addLayer({id: 'pf-me-ring', type: 'circle', source: 'pf-me', paint: {'circle-radius': 11, 'circle-color': '#FFFFFF'}});
    m.addLayer({id: 'pf-me', type: 'circle', source: 'pf-me', paint: {'circle-radius': 7, 'circle-color': '#121212'}});
    if (this.pending) { const p = this.pending; this.pending = null; p(); }
  }
  ready(fn) { if (this.loaded) fn(); else this.pending = fn; }
  setPosition(p) {
    this.pos = p;
    this.ready(() => {
      const m = this.map, pt = [p.lon, p.lat];
      m.getSource('pf-me').setData(fc([feat('Point', pt)]));
      m.getSource('pf-accuracy').setData(fc(Number.isFinite(p.accuracy) ? [feat('Polygon', [accuracyRing(p)])] : []));
      if (Number.isFinite(p.heading)) {
        const k = 1 / (111320 * Math.cos(p.lat * Math.PI / 180)), r = Math.max(18, Math.min(40, p.accuracy || 20));
        const cone = [pt];
        for (let a = -28; a <= 28; a += 7) { const t = (p.heading + a) * Math.PI / 180; cone.push([p.lon + Math.sin(t) * r * k, p.lat + Math.cos(t) * r / 111320]); }
        cone.push(pt);
        m.getSource('pf-heading').setData(fc([feat('Polygon', [cone])]));
      } else m.getSource('pf-heading').setData(fc([]));
    });
  }
  setRoute(res) {
    this.ready(() => {
      const m = this.map;
      m.getSource('pf-route').setData(fc(res ? [feat('LineString', res.coordinates, {kind: res.kind})] : []));
      if (res) this.fit(res.coordinates);
    });
  }
  fit(coords) {
    const ml = window.maplibregl, b = new ml.LngLatBounds();
    coords.forEach(c => b.extend(c)); if (this.pos) b.extend([this.pos.lon, this.pos.lat]); b.extend([this.entry.lon, this.entry.lat]);
    this.map.fitBounds(b, {padding: 70, maxZoom: 18, duration: document.documentElement.classList.contains('reduce-motion') ? 0 : 500});
  }
  recentre() { if (!this.map) return; const p = this.pos || this.entry; this.map.easeTo({center: [p.lon, p.lat], zoom: 17, duration: document.documentElement.classList.contains('reduce-motion') ? 0 : 400}); }
  zoom(d) { this.map?.[d > 0 ? 'zoomIn' : 'zoomOut']({duration: document.documentElement.classList.contains('reduce-motion') ? 0 : 250}); }
  resize() { this.map?.resize(); }
}
