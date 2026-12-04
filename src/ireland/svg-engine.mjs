// Lightweight SVG renderer for counties, provinces, statistics and cultural layers.
// No map library: one <svg>, one <path> per region, keyboard focusable, safe tooltips.
import {pathD, project, projBounds, labelPoint, IRELAND} from './geo.mjs';

const NS = 'http://www.w3.org/2000/svg';
const el = (n, a = {}) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };

export class SvgEngine {
  constructor(box, {onSelect, onHover, reduceMotion}) {
    this.box = box; this.onSelect = onSelect; this.onHover = onHover; this.reduce = reduceMotion;
    this.svg = el('svg', {class: 'irl-svg', role: 'group', 'aria-label': 'Map of Ireland'});
    this.gRegions = el('g', {class: 'regions'}); this.gOverlay = el('g', {class: 'overlay'});
    this.gLabels = el('g', {class: 'labels', 'aria-hidden': 'true'}); this.gPins = el('g', {class: 'pins'}); this.gList = el('g', {class: 'listings'});
    const defs = el('defs'), pat = el('pattern', {id: 'irl-nodata', width: '4', height: '4', patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)'});
    pat.append(el('rect', {width: '4', height: '4', class: 'nodata-bg'}), el('line', {x1: '0', y1: '0', x2: '0', y2: '4', class: 'nodata-line'}));
    defs.append(pat);
    this.svg.append(defs, this.gRegions, this.gOverlay, this.gLabels, this.gList, this.gPins);
    this.tip = document.createElement('div'); this.tip.className = 'irl-tip'; this.tip.hidden = true; this.tip.setAttribute('role', 'tooltip');
    box.append(this.svg, this.tip);
    this.view = projBounds(IRELAND); this.setView(this.view);
    this.paths = new Map(); this.kind = null;
  }
  setView(v) { this.view = v; this.svg.setAttribute('viewBox', v.map(n => n.toFixed(2)).join(' ')); this.svg.style.setProperty('--k', (Math.max(v[2] / Math.max(1, this.box.clientWidth), v[3] / Math.max(1, this.box.clientHeight))).toFixed(4)); }
  fit(geoBounds, pad = .08) {
    const [x, y, w, h] = projBounds(geoBounds), r = this.box.clientWidth / Math.max(1, this.box.clientHeight);
    let W = w * (1 + pad * 2), H = h * (1 + pad * 2); if (W / H < r) W = H * r; else H = W / r;
    const to = [x + w / 2 - W / 2, y + h / 2 - H / 2, W, H], from = this.view.slice();
    cancelAnimationFrame(this.raf);
    if (this.reduce()) return this.setView(to);
    const t0 = performance.now(), dur = 650, ease = t => 1 - (1 - t) ** 3;
    const step = now => { const t = Math.min(1, (now - t0) / dur), e = ease(t); this.setView(from.map((f, i) => f + (to[i] - f) * e)); if (t < 1) this.raf = requestAnimationFrame(step); };
    this.raf = requestAnimationFrame(step);
  }
  /** Draw selectable regions. items: [{id, name, label, feature, cls, title}] */
  regions(kind, items) {
    this.kind = kind; this.gRegions.replaceChildren(); this.gLabels.replaceChildren(); this.paths.clear();
    for (const it of items) {
      const p = el('path', {d: pathD(it.feature.geometry), class: 'region ' + (it.cls || ''), tabindex: '-1', role: 'button', 'data-id': it.id, 'aria-label': it.title || it.name});
      p.addEventListener('click', () => this.onSelect(it.id));
      p.addEventListener('pointerenter', e => { this.onHover(it.id); this.showTip(it.title || it.name, e); });
      p.addEventListener('pointermove', e => this.moveTip(e));
      p.addEventListener('pointerleave', () => { this.onHover(null); this.tip.hidden = true; });
      p.addEventListener('focus', () => { this.onHover(it.id); this.showTip(it.title || it.name, null, p); });
      p.addEventListener('blur', () => { this.onHover(null); this.tip.hidden = true; });
      p.addEventListener('keydown', e => this.key(e, it.id));
      this.gRegions.append(p); this.paths.set(it.id, p);
      const [lx, ly] = project(labelPoint(it.feature.geometry)), t = el('text', {x: lx.toFixed(1), y: ly.toFixed(1), class: 'label', 'data-id': it.id});
      t.textContent = it.label; this.gLabels.append(t);
    }
    const first = items[0] && this.paths.get(items[0].id); if (first) first.tabIndex = 0;
    this.order = items.map(i => i.id);
  }
  key(e, id) {
    const i = this.order.indexOf(id); let n = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = this.order[(i + 1) % this.order.length];
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = this.order[(i - 1 + this.order.length) % this.order.length];
    else if (e.key === 'Home') n = this.order[0]; else if (e.key === 'End') n = this.order.at(-1);
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.onSelect(id); return; }
    if (n) { e.preventDefault(); this.paths.forEach(p => p.tabIndex = -1); const p = this.paths.get(n); p.tabIndex = 0; p.focus(); }
  }
  state({selected, hover, fills = {}, dim = false}) {
    for (const [id, p] of this.paths) {
      p.classList.toggle('selected', id === selected); p.classList.toggle('hover', id === hover);
      p.setAttribute('aria-pressed', String(id === selected));
      if (fills[id]) p.style.fill = fills[id]; else p.style.removeProperty('fill');
    }
    this.svg.classList.toggle('has-selection', !!selected && dim);
    if (selected && this.paths.get(selected)) { this.paths.forEach(p => p.tabIndex = -1); this.paths.get(selected).tabIndex = 0; this.gRegions.append(this.paths.get(selected)); }
  }
  overlay(features, cls) {
    this.gOverlay.replaceChildren();
    for (const f of features || []) { const p = el('path', {d: pathD(f.geometry), class: 'ov ' + cls}); const t = el('title'); t.textContent = f.properties.name; p.append(t); this.gOverlay.append(p); }
  }
  pins(places, onClick) {
    this.gPins.replaceChildren();
    for (const pl of places) {
      const [x, y] = project([pl.lon, pl.lat]), g = el('g', {class: 'pin', transform: `translate(${x.toFixed(2)} ${y.toFixed(2)})`, tabindex: '0', role: 'button', 'aria-label': 'Route guide: ' + pl.name});
      g.append(el('circle', {class: 'pin-halo'}), el('circle', {class: 'pin-dot'}));
      g.addEventListener('click', () => onClick(pl)); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(pl); } });
      g.addEventListener('pointerenter', e => this.showTip(pl.name, e)); g.addEventListener('pointerleave', () => { this.tip.hidden = true; });
      this.gPins.append(g);
    }
  }
  /** Every listing in the chosen sector: a small dot with a ping ring that pulses three times. Mouse targets only; the panel list is the keyboard route. */
  listings(items, onClick, still) {
    this.gList.replaceChildren(); this.gList.classList.toggle('still', !!still);
    items.forEach((pl, i) => {
      const [x, y] = project([pl.lon, pl.lat]), g = el('g', {class: 'ls', transform: `translate(${x.toFixed(2)} ${y.toFixed(2)})`, 'data-i': i});
      g.append(el('circle', {class: 'ls-ping'}), el('circle', {class: 'ls-dot'}));
      g.addEventListener('click', () => onClick(pl));
      g.addEventListener('pointerenter', e => this.showTip(pl.name, e)); g.addEventListener('pointerleave', () => { this.tip.hidden = true; });
      this.gList.append(g);
    });
  }
  ping(i, still) {
    this.gList.querySelectorAll('.ls.on').forEach(g => g.classList.remove('on'));
    const g = this.gList.querySelector(`.ls[data-i="${i}"]`); if (!g) return;
    this.gList.classList.toggle('still', !!still);
    this.gList.append(g); if (!still) { void g.getBBox(); } g.classList.add('on');
  }
  labels(on, textFor) { this.gLabels.style.display = on ? '' : 'none'; if (textFor) for (const t of this.gLabels.children) t.textContent = textFor(t.dataset.id); }
  showTip(text, e, anchor) { this.tip.textContent = text; this.tip.hidden = false; if (e) this.moveTip(e); else if (anchor) { const r = anchor.getBoundingClientRect(), b = this.box.getBoundingClientRect(); this.place(r.left + r.width / 2 - b.left, r.top - b.top); } }
  moveTip(e) { const b = this.box.getBoundingClientRect(); this.place(e.clientX - b.left, e.clientY - b.top - 14); }
  place(x, y) { this.tip.style.left = Math.max(8, Math.min(x, this.box.clientWidth - 8)) + 'px'; this.tip.style.top = Math.max(8, y) + 'px'; }
  svgText() {
    const c = this.svg.cloneNode(true); c.setAttribute('xmlns', NS);
    const css = `.region{fill:#E3E3EA;stroke:#fff;stroke-width:.8}.region.selected{fill:#FC5200}.label{font:700 7px system-ui,sans-serif;fill:#121212;text-anchor:middle}.ov{fill:rgba(252,82,0,.18);stroke:#FC5200;stroke-width:.6}.pin-dot{fill:#FC5200;stroke:#fff}.pin-halo{fill:rgba(252,82,0,.25)}`;
    const s = el('style'); s.textContent = css; c.prepend(s);
    for (const p of c.querySelectorAll('.region')) { const f = this.paths.get(p.dataset.id)?.style.fill; if (f) p.setAttribute('style', 'fill:' + f); }
    c.querySelectorAll('circle').forEach((ci, i) => ci.setAttribute('r', i % 2 ? 2.5 : 4.5));
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(c);
  }
}
