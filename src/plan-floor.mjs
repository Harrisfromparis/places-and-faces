// Faces and Places — crafted SVG floor plan: rooms in paper tones, hairline walls, serif labels,
// clay route with a gentle flow, pan/zoom (buttons, wheel, drag, pinch, keyboard), tap to choose.
import {seatNumber, floorName, nodeMap} from './plan-guide.mjs';

const NS = 'http://www.w3.org/2000/svg';
const el = (name, attrs = {}, parent) => {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  if (parent) parent.append(e);
  return e;
};
const TONES = [
  [/quiet/i, 'tone-quiet'], [/toilet|wc/i, 'tone-wc'], [/wait/i, 'tone-wait'], [/reception/i, 'tone-reception'],
  [/consult/i, 'tone-consult'], [/lift/i, 'tone-lift'], [/stair/i, 'tone-stairs'], [/staff/i, 'tone-staff']
];

export class FloorPlan {
  constructor(host, {onPick, onFloor} = {}) {
    this.host = host; this.onPick = onPick; this.onFloor = onFloor;
    this.svg = el('svg', {class: 'fp', role: 'group', tabindex: '0', 'aria-roledescription': 'floor plan', preserveAspectRatio: 'xMidYMid meet'});
    host.replaceChildren(this.svg);
    this.pointers = new Map();
    this.bind();
    let last = '';
    this.ro = new ResizeObserver(() => { const r = host.getBoundingClientRect(), key = Math.round(r.width) + 'x' + Math.round(r.height); if (this.b && r.width && key !== last) { last = key; this.fit(); } });
    this.ro.observe(host);
  }
  setBuilding(b) { this.b = b; this.ns = nodeMap(b); this.floor = this.floor && b.floors.some(f => f.id === this.floor) ? this.floor : b.floors[0].id; this.bounds = this.computeBounds(); this.fit(); this.draw(); }
  setRoute(r, steps, destId) { this.r = r; this.steps = steps || []; this.dest = destId; this.draw(); }
  setDestination(id) { this.dest = id; this.draw(); }
  setStart(id) { this.start = id; this.draw(); }
  setCurrent(i, {follow = true} = {}) {
    this.current = i;
    const s = this.steps?.[i];
    if (follow && s && s.floor !== this.floor) this.setFloor(s.floor, {auto: true});
    else this.draw();
    if (follow && s) this.focusNode(s.nodeId);
  }
  setPosition(p) { this.position = p; this.draw(); }
  setFloor(id, {auto = false} = {}) {
    if (!this.b || id === this.floor) return;
    this.floor = id; this.draw(); this.onFloor?.(id, auto);
  }
  computeBounds() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const f of this.b.floors) for (const r of f.rooms || []) { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); }
    for (const n of this.b.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
    if (!Number.isFinite(x0)) { x0 = 0; y0 = 0; x1 = 600; y1 = 420; }
    return {x: x0, y: y0, w: x1 - x0, h: y1 - y0};
  }
  fit() {
    const b = this.bounds, r = this.svg.getBoundingClientRect(), W = r.width || 800, H = r.height || 600;
    // Keep clear of the floating controls: ~80px top, ~170px right (floor switcher), ~70px bottom.
    const padL = 40, padR = W < 600 ? 70 : 170, padT = 84, padB = 64;
    const k = Math.max(b.w / Math.max(80, W - padL - padR), b.h / Math.max(80, H - padT - padB));
    this.view = {x: b.x - padL * k - ((W - padL - padR) * k - b.w) / 2, y: b.y - padT * k - ((H - padT - padB) * k - b.h) / 2, w: W * k, h: H * k};
    this.applyView();
  }
  applyView() { const v = this.view; this.svg.setAttribute('viewBox', `${v.x.toFixed(1)} ${v.y.toFixed(1)} ${v.w.toFixed(1)} ${v.h.toFixed(1)}`); }
  zoom(f, cx, cy) {
    const v = this.view, nw = Math.min(Math.max(v.w / f, this.bounds.w * .18), this.bounds.w * 2.6), k = nw / v.w;
    cx ??= v.x + v.w / 2; cy ??= v.y + v.h / 2;
    this.view = {x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k, w: nw, h: v.h * k}; this.applyView();
  }
  pan(dx, dy) { this.view.x += dx; this.view.y += dy; this.applyView(); }
  unitsPerPixel() { const r = this.svg.getBoundingClientRect(); return Math.max(this.view.w / (r.width || 1), this.view.h / (r.height || 1)); }
  toLocal(clientX, clientY) {
    const r = this.svg.getBoundingClientRect(), u = this.unitsPerPixel();
    const ox = (r.width * u - this.view.w) / 2, oy = (r.height * u - this.view.h) / 2;
    return {x: this.view.x - ox + (clientX - r.left) * u, y: this.view.y - oy + (clientY - r.top) * u};
  }
  focusNode(id) {
    const n = this.ns?.get(id); if (!n) return;
    const v = this.view, m = Math.min(v.w, v.h) * .12;
    if (n.x < v.x + m || n.x > v.x + v.w - m || n.y < v.y + m || n.y > v.y + v.h - m) { this.view.x = n.x - v.w / 2; this.view.y = n.y - v.h / 2; this.applyView(); }
  }
  bind() {
    const s = this.svg;
    s.addEventListener('wheel', e => { e.preventDefault(); const p = this.toLocal(e.clientX, e.clientY); this.zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, p.x, p.y); }, {passive: false});
    s.addEventListener('pointerdown', e => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      this.pointers.set(e.pointerId, {x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY});
      if (this.pointers.size === 1) this.dragMoved = false;
    });
    s.addEventListener('pointermove', e => {
      const p = this.pointers.get(e.pointerId); if (!p) return;
      if (this.pointers.size === 1) {
        if (!this.dragMoved && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 6) return;
        if (!this.dragMoved) { this.dragMoved = true; s.setPointerCapture(e.pointerId); s.classList.add('dragging'); }
        const u = this.unitsPerPixel(); this.pan(-(e.clientX - p.x) * u, -(e.clientY - p.y) * u);
      } else if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()], before = Math.hypot(a.x - b.x, a.y - b.y);
        p.x = e.clientX; p.y = e.clientY;
        const [c, d] = [...this.pointers.values()], after = Math.hypot(c.x - d.x, c.y - d.y);
        const mid = this.toLocal((c.x + d.x) / 2, (c.y + d.y) / 2);
        if (before > 0) this.zoom(after / before, mid.x, mid.y);
        this.dragMoved = true; return;
      }
      p.x = e.clientX; p.y = e.clientY;
    });
    const end = e => { this.pointers.delete(e.pointerId); s.classList.remove('dragging'); };
    s.addEventListener('pointerup', end); s.addEventListener('pointercancel', end);
    s.addEventListener('click', e => {
      if (this.dragMoved) { this.dragMoved = false; return; }
      const t = e.target.closest('[data-node]'); if (t) this.onPick?.(t.dataset.node);
    });
    s.addEventListener('keydown', e => {
      if (e.target !== s) {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset?.node) { e.preventDefault(); this.onPick?.(e.target.dataset.node); }
        return;
      }
      const step = this.view.w * .08, map = {ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step]};
      if (map[e.key]) { e.preventDefault(); this.pan(...map[e.key]); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); this.zoom(1.25); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); this.zoom(.8); }
      else if (e.key === '0') { e.preventDefault(); this.fit(); }
    });
  }
  roomNode(room) {
    const nodes = this.b.nodes.filter(n => n.floor === this.floor);
    return nodes.find(n => n.name.toLowerCase() === room.name.toLowerCase())
      || nodes.find(n => n.name.toLowerCase().includes(room.name.toLowerCase()) && !/seat/i.test(n.name));
  }
  draw() {
    if (!this.b) return;
    const s = this.svg, b = this.b, f = b.floors.find(x => x.id === this.floor), ns = this.ns;
    s.replaceChildren();
    s.setAttribute('aria-label', `${floorName(b, this.floor)} plan. Use arrow keys to move, plus and minus to zoom, 0 to fit. Tab to a place to choose it as your destination.`);
    const defs = el('defs', {}, s);
    const hatch = el('pattern', {id: 'fp-hatch', width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(0)'}, defs);
    el('line', {x1: 0, y1: 0, x2: 7, y2: 0, class: 'fp-tread'}, hatch);
    const bd = this.bounds;
    el('rect', {x: bd.x - 400, y: bd.y - 400, width: bd.w + 800, height: bd.h + 800, class: 'fp-ground'}, s);
    // Building shell
    const shell = {x: bd.x - 12, y: bd.y - 12, w: bd.w + 24, h: bd.h + 24};
    const rooms = f.rooms || [];
    const rb = rooms.reduce((a, r) => ({x0: Math.min(a.x0, r.x), y0: Math.min(a.y0, r.y), x1: Math.max(a.x1, r.x + r.w), y1: Math.max(a.y1, r.y + r.h)}), {x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity});
    if (Number.isFinite(rb.x0)) Object.assign(shell, {x: rb.x0 - 10, y: rb.y0 - 10, w: rb.x1 - rb.x0 + 20, h: rb.y1 - rb.y0 + 20});
    el('rect', {x: shell.x, y: shell.y, width: shell.w, height: shell.h, rx: 6, class: 'fp-floor'}, s);
    // Walkable network, very faint
    const g0 = el('g', {class: 'fp-network'}, s);
    for (const e of b.edges) {
      const a = ns.get(e.a), z = ns.get(e.b);
      if (a.floor !== this.floor || z.floor !== this.floor) continue;
      el('line', {x1: a.x, y1: a.y, x2: z.x, y2: z.y}, g0);
    }
    // Rooms
    const gr = el('g', {class: 'fp-rooms'}, s);
    for (const room of rooms) {
      const tone = TONES.find(([re]) => re.test(room.name))?.[1] || 'tone-room';
      const node = this.roomNode(room);
      const g = el('g', {class: 'fp-room ' + tone + (node ? ' pickable' : '') + (node && node.id === this.dest ? ' is-dest' : '')}, gr);
      if (node) g.dataset.node = node.id;
      el('rect', {x: room.x, y: room.y, width: room.w, height: room.h, rx: 3}, g);
      if (/stair/i.test(room.name)) el('rect', {x: room.x + 6, y: room.y + 6, width: room.w - 12, height: room.h - 12, fill: 'url(#fp-hatch)', class: 'fp-hatchfill'}, g);
      if (/lift/i.test(room.name)) {
        const cx = room.x + room.w / 2, cy = room.y + room.h / 2 - 8;
        el('rect', {x: cx - 13, y: cy - 16, width: 26, height: 32, rx: 3, class: 'fp-icon'}, g);
        el('path', {d: `M${cx - 5},${cy - 3} l5,-6 l5,6 M${cx - 5},${cy + 4} l5,6 l5,-6`, class: 'fp-icon-line'}, g);
      }
      const seatsHere = b.nodes.some(n => n.floor === this.floor && seatNumber(n) && n.x > room.x && n.x < room.x + room.w && n.y > room.y && n.y < room.y + room.h);
      const ly = seatsHere ? room.y + room.h - 12 : /lift|stair/i.test(room.name) ? room.y + 22 : room.y + room.h / 2 + 5;
      const label = el('text', {x: room.x + room.w / 2, y: ly, class: 'fp-label' + (room.w < 100 ? ' small' : '')}, g);
      label.textContent = room.name;
    }
    // Entrance gap and marker
    const entry = ns.get(b.entranceId || 'entry');
    if (entry && entry.floor === this.floor) {
      const g = el('g', {class: 'fp-entrance'}, s);
      const onBottom = entry.y >= shell.y + shell.h - 20;
      const wy = onBottom ? shell.y + shell.h : entry.y;
      el('line', {x1: entry.x - 22, y1: wy, x2: entry.x + 22, y2: wy, class: 'fp-door-gap'}, g);
      const t = el('text', {x: entry.x + 30, y: wy + 16, class: 'fp-entrance-label'}, g); t.textContent = 'Entrance';
    }
    // Route
    const r = this.r, gR = el('g', {class: 'fp-route'}, s);
    if (r) {
      const runs = []; let cur = [];
      r.path.forEach((id, i) => {
        const n = ns.get(id);
        if (n.floor === this.floor) cur.push(n); else { if (cur.length) runs.push(cur); cur = []; }
        if (i < r.path.length - 1 && ns.get(r.path[i + 1]).floor !== n.floor) { if (cur.length) runs.push(cur); cur = []; }
      });
      if (cur.length) runs.push(cur);
      for (const run of runs) {
        if (run.length < 2) continue;
        const d = 'M' + run.map(n => `${n.x},${n.y}`).join(' L');
        el('path', {d, class: 'fp-route-halo'}, gR);
        el('path', {d, class: 'fp-route-line'}, gR);
        el('path', {d, class: 'fp-route-flow'}, gR);
      }
      // Floor-change badges
      r.path.forEach((id, i) => {
        const n = ns.get(id), nx = ns.get(r.path[i + 1]);
        if (!nx || n.floor === nx.floor || n.floor !== this.floor) return;
        const e = r.edges[i], up = b.floors.findIndex(q => q.id === nx.floor) > b.floors.findIndex(q => q.id === n.floor);
        const g = el('g', {class: 'fp-badge', 'data-floor': nx.floor, role: 'button', tabindex: '0', 'aria-label': `Show ${floorName(b, nx.floor)}`}, gR);
        const label = `${e.kind === 'lift' ? 'Lift' : e.kind === 'stairs' ? 'Stairs' : 'Go'} ${up ? '↑' : '↓'} ${floorName(b, nx.floor)}`;
        const w = label.length * 6.3 + 24;
        el('rect', {x: n.x - w / 2, y: n.y - 40, width: w, height: 24, rx: 12}, g);
        const t = el('text', {x: n.x - w / 2 + 12, y: n.y - 24}, g); t.textContent = label;
        const go = () => this.setFloor(nx.floor);
        g.addEventListener('click', ev => { ev.stopPropagation(); go(); });
        g.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); go(); } });
      });
      // Arrived-from-other-floor marker
      r.path.forEach((id, i) => {
        const n = ns.get(id), pv = ns.get(r.path[i - 1]);
        if (!pv || pv.floor === n.floor || n.floor !== this.floor) return;
        const g = el('g', {class: 'fp-badge soft', role: 'button', tabindex: '0', 'aria-label': `Show ${floorName(b, pv.floor)}`}, gR);
        const label = `From ${floorName(b, pv.floor)}`, w = label.length * 6.3 + 24;
        el('rect', {x: n.x + 16, y: n.y - 30, width: w, height: 24, rx: 12}, g);
        const t = el('text', {x: n.x + 28, y: n.y - 14}, g); t.textContent = label;
        const go = () => this.setFloor(pv.floor);
        g.addEventListener('click', ev => { ev.stopPropagation(); go(); });
        g.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); go(); } });
      });
    }
    // Seats
    const gs = el('g', {class: 'fp-seats'}, s);
    for (const n of b.nodes) {
      if (n.floor !== this.floor || !seatNumber(n)) continue;
      const g = el('g', {class: 'fp-seat pickable' + (n.id === this.dest ? ' is-dest' : ''), 'data-node': n.id, role: 'button', tabindex: '0', 'aria-label': `${n.name}. Choose as destination`}, gs);
      el('rect', {x: n.x - 11, y: n.y - 10, width: 22, height: 20, rx: 5}, g);
      el('line', {x1: n.x - 8, y1: n.y - 13, x2: n.x + 8, y2: n.y - 13, class: 'fp-seat-back'}, g);
      const t = el('text', {x: n.x, y: n.y + 4.2}, g); t.textContent = seatNumber(n);
    }
    // Checkpoints along the route
    const gc = el('g', {class: 'fp-checks'}, s);
    (this.steps || []).forEach((st, i) => {
      const n = ns.get(st.nodeId);
      if (!n || n.floor !== this.floor || seatNumber(n) || i === this.steps.length - 1) return;
      const g = el('g', {class: 'fp-check' + (i === this.current ? ' is-current' : '') + (i < (this.current ?? -1) ? ' is-done' : '')}, gc);
      if (i === this.current) { el('circle', {cx: n.x, cy: n.y, r: 15, class: 'fp-pulse'}, g); }
      el('circle', {cx: n.x, cy: n.y, r: 9}, g);
      const t = el('text', {x: n.x, y: n.y + 3.6}, g); t.textContent = i === 0 ? '' : String(i);
      if (i === 0) el('circle', {cx: n.x, cy: n.y, r: 3, class: 'fp-start-dot'}, g);
    });
    // Destination pin
    const dn = ns.get(this.dest);
    if (dn && dn.floor === this.floor) {
      const isCur = this.steps && this.current === this.steps.length - 1;
      const g = el('g', {class: 'fp-pin' + (isCur ? ' is-current' : ''), transform: `translate(${dn.x},${dn.y})`}, s);
      if (isCur) el('circle', {cx: 0, cy: 0, r: 16, class: 'fp-pulse'}, g);
      el('path', {d: 'M0,-2 C-9,-14 -12,-20 -12,-26 A12,12 0 1 1 12,-26 C12,-20 9,-14 0,-2 Z'}, g);
      el('circle', {cx: 0, cy: -26, r: 4.2, class: 'fp-pin-dot'}, g);
    }
    // Live position (if any)
    if (this.position && this.position.floor === this.floor) {
      const p = this.position, g = el('g', {class: 'fp-me'}, s);
      el('circle', {cx: p.x, cy: p.y, r: 14, class: 'fp-me-ring'}, g);
      el('circle', {cx: p.x, cy: p.y, r: 6.5, class: 'fp-me-dot'}, g);
    }
    // Keyboard-reachable destinations that are not rooms or seats (rooms are reachable via their nodes)
    const gk = el('g', {class: 'fp-targets'}, s);
    for (const room of rooms) {
      const node = this.roomNode(room); if (!node) continue;
      const g = el('g', {class: 'fp-target', 'data-node': node.id, role: 'button', tabindex: '0', 'aria-label': `${node.name}. Choose as destination`}, gk);
      el('rect', {x: room.x + 2, y: room.y + 2, width: room.w - 4, height: room.h - 4, rx: 3}, g);
    }
  }
}
