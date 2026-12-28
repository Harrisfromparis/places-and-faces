// Faces and Places — visitor route planner (plan.html). Plan → Preview → Go.
import {route, validate, entrance, nearEntrance, confidence, distance, bearing} from './core.mjs';
import {parseCheckpoint} from './directory.mjs';
import {LocalStorageAdapter} from './storage.mjs';
import {PDR} from './pdr.mjs';
import {NEEDS, PACES, CATEGORIES, LIFT_ALLOWANCE, destinations, buildSteps, expectations, explainConflict, routeChange, duration, durationWords, distanceWords, floorName, floorIndex, nodeMap, place, venueName, noiseWords, lightWords, seatNumber} from './plan-guide.mjs';
import {FloorPlan} from './plan-floor.mjs';
import {buildScript, scriptToText, scriptToUtterances, listeningSeconds, pickVoice as bestVoice} from './audio-guide.mjs';

const $ = s => document.querySelector(s);
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
};
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  stepFree: svg('<path d="M3 19h18M3 19l13-8h5"/><circle cx="7.5" cy="8" r="1.6"/>'),
  quiet: svg('<path d="M4 9.5h3.2L11.5 6v12l-4.3-3.5H4z"/><path d="M15 10.2c.9 1 .9 2.6 0 3.6"/>'),
  uncrowded: svg('<circle cx="6.5" cy="8" r="2.2"/><circle cx="17.5" cy="8" r="2.2"/><path d="M3 18c.4-2.8 1.8-4.5 3.5-4.5S9.6 15.2 10 18M14 18c.4-2.8 1.8-4.5 3.5-4.5s3.1 1.7 3.5 4.5"/>'),
  dim: svg('<path d="M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5z"/>'),
  avoidLift: svg('<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9.5 9.5l2.5-2.5 2.5 2.5M9.5 14.5l2.5 2.5 2.5-2.5"/><path d="M4 20L20 4" stroke-width="1.4"/>'),
  avoidStairs: svg('<path d="M3 19h4v-4h4v-4h4V7h6"/><path d="M4 4l16 16" stroke-width="1.4"/>'),
  rest: svg('<path d="M7 4v9h10M7 13v7M17 13v7M7 9h9a1 1 0 0 1 1 1v3"/>'),
  simple: svg('<path d="M12 20V4M7 9l5-5 5 5"/>'),
  reception: svg('<path d="M5 17h14M6 17a6 6 0 0 1 12 0M12 9V7.5M10.5 7.5h3"/>'),
  seats: svg('<path d="M7 4v9h10M7 13v7M17 13v7M7 9h9a1 1 0 0 1 1 1v3"/>'),
  consult: svg('<path d="M6 20V4h12v16M4 20h16"/><circle cx="14.5" cy="12" r=".9" fill="currentColor"/>'),
  quietRoom: svg('<path d="M12 4v3M5 20h14M8 20v-6a4 4 0 0 1 8 0v6"/><path d="M9 9.5l-1.6-1.6M15 9.5l1.6-1.6" opacity=".7"/>'),
  wc: svg('<circle cx="11" cy="5.5" r="1.7"/><path d="M11 8.5v5h5l2 5M11 11h4"/><path d="M8.5 11.5a5 5 0 1 0 7 6"/>'),
  other: svg('<circle cx="12" cy="10" r="3"/><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/>'),
  pin: svg('<circle cx="12" cy="10" r="2.6" fill="currentColor" stroke="none"/><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/>'),
  sound: svg('<path d="M4 9.5h3.2L11.5 6v12l-4.3-3.5H4z"/><path d="M15 9.5c1.4 1.4 1.4 3.6 0 5M17.5 7.5c2.6 2.6 2.6 6.4 0 9"/>'),
  light: svg('<circle cx="12" cy="12" r="3.5"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>'),
  crowd: svg('<circle cx="8" cy="8" r="2.2"/><circle cx="16" cy="8" r="2.2"/><path d="M4 18c.4-2.8 2-4.5 4-4.5s3.6 1.7 4 4.5M12 18c.4-2.8 2-4.5 4-4.5s3.6 1.7 4 4.5"/>'),
  floors: svg('<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>'),
  info: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.1"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'), minus: svg('<path d="M5 12h14"/>'),
  fit: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  left: svg('<path d="M4 12a8 8 0 1 1 2.3 5.6"/><path d="M4 7v5h5"/>'), right: svg('<path d="M20 12a8 8 0 1 0-2.3 5.6"/><path d="M20 7v5h-5"/>'),
  home: svg('<path d="M4 11l8-6 8 6v8H4z"/>'), locate: svg('<circle cx="12" cy="12" r="3.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  labels: svg('<path d="M5 7h14M5 12h9M5 17h11"/>')
};
const CAT_ICON = {reception: 'reception', seats: 'seats', consult: 'consult', quiet: 'quietRoom', wc: 'wc', other: 'other'};

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* */ } }
};
const S = {
  b: null, place: null, published: false, start: null, startFromQR: false, dest: null,
  prefs: {}, pace: 'walk', r: null, steps: [], current: 0, view: 'plan', stage: 'plan',
  settings: Object.assign({text: '0', theme: 'standard', reduceMotion: false, speak: false, vibrate: false}, store.get('pf-settings', {})),
  pv: {i: 0, playing: false, timer: null, whole: null},
  go: {phase: 'outdoor', i: 1, watch: null, pos: null, outdoor: null, consent: false, arrivedShown: false, pdr: null, motion: false}
};
let fp, three, threeMod, map, mapMod;
const announce = msg => { const a = $('#announcer'); a.textContent = ''; requestAnimationFrame(() => { a.textContent = msg; }); };
const reduced = () => document.documentElement.classList.contains('reduce-motion');

// ───────────────────────── boot
boot().catch(err => {
  console.warn(err);
  $('#main').prepend(h('div', {class: 'card conflict', role: 'alert'}, h('h3', {}, 'This venue’s guide could not load'), h('p', {}, 'Please refresh the page. If it keeps happening, the venue may still be preparing its guide.')));
});

async function boot() {
  applySettings();
  const params = new URLSearchParams(location.search);
  const id = params.get('building') || 'demo-gp';
  let b = null;
  try { b = await new LocalStorageAdapter().load(id, 'published'); if (b) S.published = true; } catch { b = null; }
  if (!b) {
    const res = await fetch('./data/demo.json'); b = validate(await res.json());
    if (id !== b.id) $('#venueSource').hidden = false, $('#venueSource').textContent = `We couldn’t find a published guide for “${id}”, so you’re seeing the illustrative practice instead.`;
  }
  S.b = b;
  try { const places = await (await fetch('./data/places.json')).json(); S.place = places.find(p => p.buildingId === b.id || p.id === b.id) || null; } catch { S.place = null; }
  const ent = entrance(b);
  S.start = ent?.id || b.nodes[0].id;
  const qr = parseCheckpoint(location.href, b);
  if (qr) { S.start = qr; S.startFromQR = true; }
  const remembered = store.get('pf-needs', null);
  if (remembered) { S.prefs = remembered.prefs || {}; S.pace = remembered.pace || 'walk'; $('#remember').checked = true; }
  const dests = destinations(b, S.start);
  const to = params.get('to');
  S.dest = (dests.find(n => n.id === to) || dests.find(n => n.id === 'consult4') || dests.find(n => n.category === 'consult') || dests[0])?.id;

  renderVenue(); renderCats(); renderNeeds(); bindSearch(); bindPace(); bindStages(); bindViews(); bindPreview(); bindGo(); bindComfort(); bindSheet();
  fp = new FloorPlan($('#viewPlan'), {onPick: id => pickDest(id, 'plan'), onFloor: (f, auto) => { renderFloorbar(); if (!auto) announce(floorName(S.b, f) + ' shown.'); }});
  fp.setBuilding(b);
  renderFloorbar(); renderTools();
  compute({initial: true});
  const st = S.steps[0]; if (st) fp.setFloor(st.floor, {auto: true});
}

// ───────────────────────── settings
function applySettings() {
  const d = document.documentElement, s = S.settings;
  d.dataset.text = s.text; d.dataset.theme = s.theme;
  d.classList.toggle('reduce-motion', !!(s.reduceMotion || s.theme === 'calm' || matchMedia('(prefers-reduced-motion: reduce)').matches));
  store.set('pf-settings', s);
  $('#pvSpeak').checked = !!s.speak; $('#goSpeak').checked = !!s.speak; $('#goVibe').checked = !!s.vibrate;
  three?.resize?.();
}
function bindComfort() {
  const dlg = $('#comfort'), f = dlg.querySelector('form');
  $('#comfortBtn').addEventListener('click', () => {
    f.text.value = S.settings.text; f.theme.value = S.settings.theme;
    f.reduceMotion.checked = !!S.settings.reduceMotion; f.speak.checked = !!S.settings.speak; f.vibrate.checked = !!S.settings.vibrate;
    dlg.showModal();
  });
  f.addEventListener('change', () => {
    Object.assign(S.settings, {text: f.text.value, theme: f.theme.value, reduceMotion: f.reduceMotion.checked, speak: f.speak.checked, vibrate: f.vibrate.checked});
    applySettings();
    announce('Comfort settings saved.');
  });
  dlg.addEventListener('close', () => $('#comfortBtn').focus());
}

// ───────────────────────── venue + destination
function renderVenue() {
  const b = S.b, name = venueName(b);
  $('#venueName').textContent = name; $('#topVenue').textContent = name;
  document.title = `Plan your route — ${name} — Faces and Places`;
  $('#venueAddr').textContent = S.place?.address || '';
  $('#venueTag').textContent = /illustrative|not surveyed/i.test(b.name) || b.id === 'demo-gp' ? 'Illustrative venue — not surveyed' : 'Audited venue';
  if (S.published) { const s = $('#venueSource'); s.hidden = false; s.textContent = 'Showing the venue’s latest published guide saved on this device.'; }
  renderStart();
}
function renderStart() {
  const el = $('#venueStart'), n = nodeMap(S.b).get(S.start);
  el.replaceChildren('Starting from ', h('strong', {}, n.landmark && n.id === entrance(S.b)?.id ? lc(n.landmark) : n.name));
  if (S.startFromQR) {
    el.append(h('span', {}, '· from the QR code here'), h('button', {type: 'button', onclick: () => { S.start = entrance(S.b).id; S.startFromQR = false; renderStart(); compute(); announce('Starting from the entrance.'); }}, 'Start at the entrance instead'));
  }
}
const lc = s => s.charAt(0).toLowerCase() + s.slice(1);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

function renderCats() {
  const box = $('#cats'); box.replaceChildren();
  const ds = destinations(S.b, S.start);
  for (const c of CATEGORIES) {
    const items = ds.filter(n => n.category === c.id); if (!items.length) continue;
    const btn = h('button', {type: 'button', class: 'chip', 'aria-pressed': 'false', 'data-cat': c.id, html: ICON[CAT_ICON[c.id]] + `<span>${c.label}</span>`});
    btn.addEventListener('click', () => {
      if (items.length === 1) { pickDest(items[0].id, 'chip'); return; }
      const seatsOnly = c.id === 'seats' ? items.filter(n => seatNumber(n)) : items;
      openList(seatsOnly, c.label);
    });
    box.append(btn);
  }
  syncCats();
}
function syncCats() {
  const d = nodeMap(S.b).get(S.dest), cat = CATEGORIES.find(c => d && c.test(d))?.id;
  for (const b of document.querySelectorAll('#cats .chip')) b.setAttribute('aria-pressed', String(b.dataset.cat === cat));
  const box = $('#cats'), on = box.querySelector('[aria-pressed="true"]');
  if (on && (on.offsetLeft + on.offsetWidth > box.scrollLeft + box.clientWidth - 32 || on.offsetLeft < box.scrollLeft)) box.scrollLeft = on.offsetLeft - 28;
}
let listItems = [], active = -1;
function bindSearch() {
  const inp = $('#destInput'), clear = $('#destClear');
  inp.addEventListener('input', () => { clear.hidden = !inp.value; openList(filter(inp.value)); });
  inp.addEventListener('focus', () => { if (!inp.value && $('#destList').hidden) openList(filter('')); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if ($('#destList').hidden) openList(filter(inp.value));
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + listItems.length) % listItems.length; paintActive();
    } else if (e.key === 'Enter') { e.preventDefault(); const n = listItems[active] || listItems[0]; if (n) pickDest(n.id, 'search'); }
    else if (e.key === 'Escape') { closeList(); }
  });
  clear.addEventListener('click', () => { inp.value = ''; clear.hidden = true; inp.focus(); openList(filter('')); });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('#search')) closeList(); });
  inp.addEventListener('blur', () => setTimeout(() => { if (!document.activeElement?.closest?.('#search')) closeList(); }, 150));
}
function filter(q) {
  const ds = destinations(S.b, S.start); q = q.trim().toLowerCase();
  if (!q) return ds;
  const words = q.split(/\s+/);
  return ds.filter(n => { const hay = `${n.name} ${n.landmark || ''} ${CATEGORIES.find(c => c.id === n.category)?.label || ''} ${floorName(S.b, n.floor)}`.toLowerCase(); return words.every(w => hay.includes(w)); })
    .sort((a, z) => (z.name.toLowerCase().startsWith(q) ? 1 : 0) - (a.name.toLowerCase().startsWith(q) ? 1 : 0));
}
function openList(items, heading) {
  const ul = $('#destList'), inp = $('#destInput'), q = inp.value.trim();
  listItems = items; active = -1; ul.replaceChildren();
  if (!items.length) ul.append(h('li', {class: 'empty', role: 'option', 'aria-disabled': 'true'}, `Nothing matches “${q}”. Try “seat”, “toilet” or a room number.`));
  items.forEach((n, i) => {
    const label = h('span', {}); label.innerHTML = highlight(n.name, q);
    const li = h('li', {role: 'option', id: 'opt-' + n.id, 'aria-selected': 'false'},
      h('span', {class: 'o-ico', html: ICON[CAT_ICON[n.category]]}),
      h('span', {class: 'o-txt'}, label, h('small', {}, `${floorName(S.b, n.floor)} · ${CATEGORIES.find(c => c.id === n.category)?.label || 'Place'}`)));
    li.addEventListener('pointerdown', e => e.preventDefault());
    li.addEventListener('click', () => pickDest(n.id, 'search'));
    ul.append(li); void i;
  });
  ul.hidden = false; inp.setAttribute('aria-expanded', 'true');
  if (heading) { announce(`${items.length} ${heading.toLowerCase()} — use the arrow keys to choose.`); inp.focus(); }
  else announce(items.length ? `${items.length} result${items.length > 1 ? 's' : ''}.` : 'No results.');
}
function highlight(text, q) {
  const esc = s => s.replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  if (!q) return esc(text);
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  return i < 0 ? esc(text) : esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
}
function paintActive() {
  const inp = $('#destInput');
  [...$('#destList').children].forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
  const cur = $('#destList').children[active];
  if (cur) { inp.setAttribute('aria-activedescendant', cur.id); cur.scrollIntoView({block: 'nearest'}); } else inp.removeAttribute('aria-activedescendant');
}
function closeList() { $('#destList').hidden = true; $('#destInput').setAttribute('aria-expanded', 'false'); $('#destInput').removeAttribute('aria-activedescendant'); }
function pickDest(id, via) {
  if (!id || id === S.start) return;
  const n = nodeMap(S.b).get(id); if (!n) return;
  S.dest = id; closeList(); $('#destInput').value = ''; $('#destClear').hidden = true;
  syncCats(); compute({reason: 'dest'});
  if (via === 'plan' && n.floor !== fp.floor) fp.setFloor(n.floor, {auto: true});
  if (via === 'search') $('#destInput').blur();
}
function renderDestNow() {
  const n = nodeMap(S.b).get(S.dest); if (!n) return;
  const cat = CATEGORIES.find(c => c.test(n));
  $('#destNow').replaceChildren(h('span', {class: 'dn-pin', html: ICON[CAT_ICON[cat?.id || 'other']]}), h('p', {}, h('small', {}, 'Going to'), h('strong', {}, n.name), h('small', {}, `${floorName(S.b, n.floor)}${n.landmark && !seatNumber(n) ? ' · ' + n.landmark : ''}`)));
}

// ───────────────────────── needs
function renderNeeds() {
  const box = $('#needs'); box.replaceChildren();
  for (const need of NEEDS) {
    const b = h('button', {type: 'button', class: 'need', 'aria-pressed': String(!!S.prefs[need.key]), 'data-key': need.key, html: `<span class="n-ico">${ICON[need.key]}</span><span>${need.label}<small>${need.hint}</small></span>`});
    b.addEventListener('click', () => toggleNeed(need.key));
    box.append(b);
  }
}
function toggleNeed(key) {
  S.prefs[key] = !S.prefs[key]; if (!S.prefs[key]) delete S.prefs[key];
  document.querySelector(`.need[data-key="${key}"]`).setAttribute('aria-pressed', String(!!S.prefs[key]));
  saveNeeds();
  compute({reason: 'need', key});
}
function saveNeeds() { if ($('#remember').checked) store.set('pf-needs', {prefs: S.prefs, pace: S.pace}); }
function bindPace() {
  for (const r of document.querySelectorAll('input[name="pace"]')) { r.checked = r.value === S.pace; r.addEventListener('change', () => { S.pace = r.value; saveNeeds(); renderJourney(); announce(`Pace: ${PACES[S.pace].label}. About ${durationWords(duration(S.r || {edges: []}, S.pace).seconds)}.`); }); }
  $('#remember').addEventListener('change', e => { if (e.target.checked) { store.set('pf-needs', {prefs: S.prefs, pace: S.pace}); announce('Your choices will be remembered on this device.'); } else { store.del('pf-needs'); announce('Your choices will not be remembered.'); } });
}

// ───────────────────────── route
function compute({reason, key, initial} = {}) {
  const b = S.b, before = S.r;
  const r = route(b, S.start, S.dest, S.prefs, 'astar');
  S.r = r;
  const dn = nodeMap(b).get(S.dest);
  renderDestNow();
  const note = $('#needNote'); note.hidden = true;
  if (!r) {
    S.steps = [];
    const c = explainConflict(b, S.start, S.dest, S.prefs);
    const box = $('#conflict'); box.hidden = false; box.replaceChildren(h('h3', {}, 'These needs pull in different directions'), h('p', {}, c.text));
    const opts = h('div', {class: 'opts'});
    for (const o of c.options) {
      opts.append(h('button', {type: 'button', class: 'btn btn-quiet', onclick: () => {
        if (o.type === 'drop') { delete S.prefs[o.key]; document.querySelector(`.need[data-key="${o.key}"]`).setAttribute('aria-pressed', 'false'); saveNeeds(); compute({reason: 'need'}); }
        else pickDest(o.id, 'option');
        $('#journey').scrollIntoView({block: 'nearest', behavior: reduced() ? 'auto' : 'smooth'});
      }}, o.label));
    }
    if (c.options.length) box.append(opts);
    box.append(h('p', {class: 'hint', style: 'margin:12px 0 0'}, 'You could also ask the practice when booking — many rooms can be swapped.'));
    $('#hJourney').textContent = 'No matching route yet';
    for (const id of ['statDist', 'statTime', 'statFloors']) $('#' + id).textContent = '—';
    $('#journeyNote').textContent = 'Choose one of the options above to see a route.';
    $('#btnPreview').disabled = $('#btnGo').disabled = true;
    $('#expect').replaceChildren(); $('#timeline').replaceChildren();
    fp.setRoute(null, [], S.dest); three?.mount?.(b, null);
    setStageAvailability(false);
    announce(c.text);
    return;
  }
  $('#conflict').hidden = true; $('#btnPreview').disabled = $('#btnGo').disabled = false; setStageAvailability(true);
  S.steps = buildSteps(b, r);
  S.current = 0;
  renderJourney(); renderExpect(); renderTimeline();
  fp.setRoute(r, S.steps, S.dest); fp.setCurrent(0, {follow: false});
  if (reason === 'dest') fp.setFloor(nodeMap(b).get(S.dest).floor === fp.floor ? fp.floor : S.steps.at(-1).floor === fp.floor ? fp.floor : S.steps[0].floor, {auto: true});
  if (three && S.view === '3d') three.mount(b, r);
  renderFloorbar();
  // Calm, specific feedback
  const ch = routeChange(b, before, r);
  if (reason === 'need') {
    const label = NEEDS.find(n => n.key === key)?.label, on = key && S.prefs[key];
    let msg = key ? `${label} ${on ? 'on' : 'off'}. ` : '';
    if (on && key === 'uncrowded' && !Object.keys(b.occupancy || {}).length) { note.hidden = false; note.textContent = 'There’s no live information on how busy this venue is yet, so “Less crowded” can’t change the route. We’ll use it as soon as the venue shares it.'; msg += 'No live crowd information here yet, so the route stays the same.'; }
    else if (ch === 'same') { msg += on ? 'Your route already suits this.' : 'Route unchanged.'; if (on) { note.hidden = false; note.textContent = `Your route already suits “${label}”.`; } }
    else msg += ch || '';
    announce(msg + ` ${Math.round(r.metres)} metres to ${place(dn)}.`);
  } else if (reason === 'dest' || initial) {
    if (!initial) announce(`Going to ${dn.name}, ${lc(floorName(b, dn.floor))}. ${Math.round(r.metres)} metres, ${durationWords(duration(r, S.pace).seconds)}.`);
  }
}
function setStageAvailability(ok) { for (const s of ['preview', 'go']) document.querySelector(`.stages [data-stage="${s}"]`).disabled = !ok; }
function renderJourney() {
  const r = S.r; if (!r) return;
  const b = S.b, dn = nodeMap(b).get(S.dest), d = duration(r, S.pace);
  const floors = [...new Set(r.path.map(id => nodeMap(b).get(id).floor))];
  const lift = r.edges.some(e => e.kind === 'lift'), stairs = r.edges.some(e => e.kind === 'stairs'), ramp = r.edges.some(e => e.kind === 'ramp');
  $('#hJourney').innerHTML = '';
  $('#hJourney').append(`${place(nodeMap(b).get(S.start)) === 'the entrance' ? 'Entrance' : cap(place(nodeMap(b).get(S.start)))} to `, h('em', {}, dn.name));
  $('#statDist').textContent = `${Math.round(r.metres)} m`;
  $('#statTime').textContent = d.seconds < 45 ? '< 1 min' : `${Math.max(1, Math.round(d.seconds / 60))} min`;
  $('#statFloors').textContent = floors.length > 1 ? `${floors.length} · ${lift ? 'lift' : stairs ? 'stairs' : ''}` : '1';
  const bits = [];
  bits.push(S.steps.length - 1 + ' steps to follow');
  if (ramp) bits.push('a gentle ramp at the door');
  if (lift) bits.push(`includes about ${LIFT_ALLOWANCE} s waiting for the lift`);
  if (stairs) bits.push('one flight of stairs');
  if (!lift && !stairs && floors.length === 1) bits.push('all on the ' + lc(floorName(b, floors[0])));
  $('#journeyNote').textContent = cap(bits.join(', ')) + `. Timed at a ${S.pace === 'walk' ? 'walking' : 'steadier'} pace.`;
}
function levelBars(v) { const s = h('span', {class: 'level', 'aria-hidden': 'true'}); for (let i = 0; i < 5; i++) s.append(h('i', {class: v != null && i < Math.max(1, v) ? 'on' : ''})); return s; }
function renderExpect() {
  const ul = $('#expect'); ul.replaceChildren();
  const iconFor = {sound: 'sound', light: 'light', crowd: 'crowd', quiet: 'quietRoom', seat: 'seats', floors: 'floors', unknown: 'info'};
  for (const x of expectations(S.b, S.r)) {
    const li = h('li', {class: x.unknown ? 'unknown' : ''}, h('span', {class: 'x-ico', html: ICON[iconFor[x.kind]] || ICON.info}), h('span', {}, x.text));
    if (x.kind === 'sound' && x.level != null) li.lastChild.append(levelBars(x.level));
    if (x.nodeId) li.lastChild.append(' ', h('button', {type: 'button', class: 'linklike', onclick: () => { const n = nodeMap(S.b).get(x.nodeId); fp.setFloor(n.floor); fp.focusNode(n.id); setView('plan'); announce('Quiet room shown on the plan.'); }}, 'Show on plan'));
    ul.append(li);
  }
}
function bars(st) {
  const mk = (cls, v) => { const s = h('span', {class: cls}); if (v == null) s.append(h('i', {class: 'unk'}, '?')); else for (let i = 0; i < 5; i++) s.append(h('i', {class: i < Math.max(1, v) && v > 0 ? 'on' : (v === 0 && i === 0 ? '' : ''), style: `height:${4 + i * 2.4}px`})); return s; };
  return h('span', {class: 'bars', 'aria-hidden': 'true'}, mk('n', st.noise), mk('l', st.light), mk('c', st.crowd));
}
function renderTimeline() {
  const ol = $('#timeline'); ol.replaceChildren();
  S.steps.forEach((st, i) => {
    const last = i === S.steps.length - 1, prev = S.steps[i - 1];
    const floorChange = prev && prev.fromFloor != null && prev.fromFloor !== prev.floor;
    const li = h('li', {class: (i === 0 ? 'first ' : '') + (last ? 'last ' : '') + (i === S.current ? 'current ' : '') + (floorChange ? 'has-floor' : '')});
    if (floorChange) li.append(h('span', {class: 'tl-floor'}, floorName(S.b, st.floor)));
    const sense = i === 0 ? '' : `Sound: ${st.noise == null ? 'not recorded' : noiseWords(st.noise)}. Light: ${st.light == null ? 'not recorded' : lightWords(st.light)}. Busyness: ${st.crowd == null ? 'no live information' : st.crowd + ' of 5'}.`;
    const btn = h('button', {type: 'button', class: 'tl-btn', 'aria-current': i === S.current ? 'step' : null, 'aria-label': `Step ${i}. ${st.title} ${sense}`},
      h('span', {class: 'tl-dot', 'aria-hidden': 'true'}, i === 0 ? '' : last ? '★' : String(i)),
      h('span', {class: 'tl-title'}, st.title),
      last && st.detail ? h('span', {class: 'tl-arrive'}, st.detail.split(/(?<=\.)\s/).filter(x => /seat is|arrived/i.test(x)).join(' ')) : null,
      i === 0 ? h('span', {class: 'tl-meta'}, floorName(S.b, st.floor)) : h('span', {class: 'tl-meta'}, bars(st), st.metres >= 1 && !['lift', 'stairs'].includes(st.kind) ? h('span', {}, `${Math.round(st.metres)} m`) : null, ['lift', 'stairs'].includes(st.kind) ? h('span', {}, st.kind === 'lift' ? 'Lift' : 'Stairs') : null));
    if (last) btn.querySelector('.tl-dot').innerHTML = ICON.pin.replace('<svg', '<svg style="width:14px;height:14px"');
    if (i === 0) btn.querySelector('.tl-dot').innerHTML = '<svg viewBox="0 0 40 40" style="width:14px;height:14px" aria-hidden="true"><path d="M8 36V18a12 12 0 0 1 24 0v18" fill="none" stroke="currentColor" stroke-width="4"/></svg>';
    btn.addEventListener('click', () => setCurrent(i, {announce: true}));
    li.append(btn); ol.append(li);
  });
}
function setCurrent(i, {announce: say} = {}) {
  S.current = i;
  fp.setCurrent(i);
  three?.setCursorNode?.(nodeMap(S.b).get(S.steps[i]?.nodeId));
  for (const [k, li] of [...$('#timeline').children].entries()) { li.classList.toggle('current', k === i); li.querySelector('.tl-btn')?.toggleAttribute('aria-current', k === i); if (k === i) li.querySelector('.tl-btn').setAttribute('aria-current', 'step'); }
  if (say) announce(`Step ${i}: ${S.steps[i].title}`);
}

// ───────────────────────── stages
function bindStages() {
  for (const b of document.querySelectorAll('.stages [data-stage]')) b.addEventListener('click', () => {
    const s = b.dataset.stage; if (s === 'plan') setStage('plan'); else if (s === 'preview') openPreview(0); else openGo();
  });
  $('#btnPreview').addEventListener('click', () => openPreview(0));
  $('#btnGo').addEventListener('click', openGo);
}
function setStage(s) {
  if (S.stage === 'preview' && s !== 'preview') { stopPlay(); stopWhole(); }
  if (S.stage === 'go' && s !== 'go') stopGo();
  S.stage = s;
  $('#stagePlan').hidden = s !== 'plan'; $('#stagePreview').hidden = s !== 'preview'; $('#stageGo').hidden = s !== 'go';
  for (const b of document.querySelectorAll('.stages [data-stage]')) b.toggleAttribute('aria-current', b.dataset.stage === s), b.dataset.stage === s && b.setAttribute('aria-current', 'step');
  $('#panelScroll').scrollTop = 0; $('#panel').scrollTop = 0;
  if (s !== 'plan') expandSheet(true);
  if (s === 'plan') { setCurrent(S.current); $('#main').focus({preventScroll: true}); }
}

// ───────────────────────── views
function bindViews() {
  const tabs = [...document.querySelectorAll('.viewbar [role=tab]')];
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => setView(t.dataset.view));
    t.addEventListener('keydown', e => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
      e.preventDefault(); const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); setView(n.dataset.view);
    });
  });
}
async function setView(v) {
  if (S.view === v && v !== 'map') return;
  S.view = v;
  for (const t of document.querySelectorAll('.viewbar [role=tab]')) { const on = t.dataset.view === v; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; }
  $('#viewPlan').hidden = v !== 'plan'; $('#view3d').hidden = v !== '3d'; $('#viewMap').hidden = v !== 'map';
  $('#legend').hidden = v === 'map';
  hideMsg(); renderFloorbar(); renderTools();
  if (v !== '3d' && three) { three.dispose(); three = null; }
  if (v === '3d') await open3d();
  if (v === 'map') await openMap();
  announce({plan: 'Floor plan view.', '3d': '3D view.', map: 'Street map view.'}[v]);
}
function showMsg(title, text, actions = []) {
  const m = $('#viewMsg'); m.hidden = false; m.className = 'view-msg';
  m.replaceChildren(h('h3', {}, title), h('p', {}, text));
  if (actions.length) m.append(h('div', {class: 'actions'}, actions));
}
function loadingMsg(text) { const m = $('#viewMsg'); m.hidden = false; m.className = 'view-msg loading'; m.replaceChildren(h('p', {}, text)); }
function hideMsg() { $('#viewMsg').hidden = true; }
const toPlan = () => h('button', {type: 'button', class: 'btn', onclick: () => setView('plan')}, 'Use the floor plan');
async function open3d() {
  loadingMsg('Building the 3D model…');
  try {
    threeMod ||= await import('./plan-three.mjs');
    if (!threeMod.webglAvailable()) { showMsg('3D isn’t available on this device', 'Your browser has 3D graphics (WebGL) switched off or unsupported. The floor plan shows exactly the same route.', [toPlan()]); return; }
    if (S.view !== '3d') return;
    hideMsg();
    three = new threeMod.PlanThree($('#view3d'));
    three.mount(S.b, S.r);
    three.setCursorNode(nodeMap(S.b).get(S.steps[S.current]?.nodeId));
  } catch (e) {
    console.warn('3D view unavailable', e);
    showMsg('3D couldn’t start', 'Something stopped the 3D model from loading. The floor plan shows the same route.', [toPlan()]);
  }
}
async function openMap() {
  const ent = entrance(S.b);
  if (!ent || !Number.isFinite(ent.lat)) { showMsg('No street location yet', 'This venue hasn’t added its entrance location.', [toPlan()]); return; }
  if (!map) loadingMsg('Loading the street map…');
  try {
    mapMod ||= await import('./plan-map.mjs');
    map ||= new mapMod.StreetMap($('#viewMap'), {onStatus: st => {
      if (st === 'offline' && S.view === 'map') showMsg('The street map can’t load right now', 'You may be offline, or the map service is busy. Your route inside the building still works.', [toPlan(), h('a', {class: 'btn btn-quiet', href: `https://www.openstreetmap.org/?mlat=${ent.lat}&mlon=${ent.lon}#map=18/${ent.lat}/${ent.lon}`, target: '_blank', rel: 'noopener'}, 'Open in OpenStreetMap')]);
      if (st === 'ready' && S.view === 'map') hideMsg();
    }});
    await map.init(ent, venueName(S.b));
    if (map.loaded && S.view === 'map') hideMsg();
    if (S.go.pos) map.setPosition(S.go.pos);
    if (S.go.outdoor) map.setRoute(S.go.outdoor);
  } catch (e) {
    console.warn('Map unavailable', e);
    showMsg('The street map can’t load right now', 'The map library could not be loaded. Your route inside the building still works.', [toPlan()]);
  }
}
function renderFloorbar() {
  const bar = $('#floorbar'); bar.replaceChildren();
  if (S.view === 'map' || !S.b) { bar.hidden = true; return; }
  bar.hidden = false;
  const onRoute = new Set((S.r?.path || []).map(id => nodeMap(S.b).get(id).floor));
  const floors = [...S.b.floors].reverse();
  if (S.view === '3d') {
    const all = h('button', {type: 'button', 'aria-pressed': String(!three?.isolate), onclick: () => { three?.setIsolate(null); renderFloorbar(); announce('All floors.'); }}, h('span', {class: 'fl-n', 'aria-hidden': 'true'}, '≡'), h('span', {class: 'fl-name'}, 'All'));
    bar.append(all);
  }
  for (const f of floors) {
    const pressed = S.view === '3d' ? three?.isolate === f.id : fp.floor === f.id;
    const short = /ground/i.test(f.name) ? 'G' : (f.name.match(/\d+|^\w/) || [f.id])[0].replace(/^f$/i, '1');
    const b = h('button', {type: 'button', 'aria-pressed': String(!!pressed), class: onRoute.has(f.id) ? 'on-route' : '', 'aria-label': `${f.name}${onRoute.has(f.id) ? ', on your route' : ''}`},
      h('span', {class: 'fl-n', 'aria-hidden': 'true'}, /first/i.test(f.name) ? '1' : short), h('span', {class: 'fl-name', 'aria-hidden': 'true'}, f.name));
    b.addEventListener('click', () => {
      if (S.view === '3d') { three?.setIsolate(f.id); renderFloorbar(); announce(`Showing only the ${lc(f.name)}.`); }
      else fp.setFloor(f.id);
    });
    bar.append(b);
  }
}
function renderTools() {
  const box = $('#tools'); box.replaceChildren();
  const tb = (label, icon, fn, extra = {}) => h('button', {type: 'button', 'aria-label': label, title: label, html: ICON[icon], onclick: fn, ...extra});
  if (S.view === 'plan') box.append(tb('Zoom in', 'plus', () => fp.zoom(1.3)), tb('Zoom out', 'minus', () => fp.zoom(1 / 1.3)), h('hr'), tb('Fit the whole floor', 'fit', () => fp.fit()));
  if (S.view === '3d') box.append(tb('Rotate left', 'left', () => three?.adjust('left')), tb('Rotate right', 'right', () => three?.adjust('right')), h('hr'), tb('Zoom in', 'plus', () => three?.adjust('in')), tb('Zoom out', 'minus', () => three?.adjust('out')), tb('Reset view', 'home', () => three?.adjust('home')));
  if (S.view === 'map') box.append(tb('Zoom in', 'plus', () => map?.zoom(1)), tb('Zoom out', 'minus', () => map?.zoom(-1)), h('hr'), tb('Centre on you or the entrance', 'locate', () => map?.recentre()));
}

// ───────────────────────── speech + haptics
let voice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return null;
  return bestVoice(speechSynthesis.getVoices(), document.documentElement.lang || 'en-IE');
}
if ('speechSynthesis' in window) speechSynthesis.addEventListener?.('voiceschanged', () => { voice = pickVoice(); });
function speak(text) {
  if (!('speechSynthesis' in window)) return Promise.resolve();
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); voice ||= pickVoice();
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-IE';
    u.rate = .95;
    // Allow longer for longer text, so a slow voice is never cut off by the next line.
    return new Promise(res => { u.onend = u.onerror = res; speechSynthesis.speak(u); setTimeout(res, Math.max(20000, text.length * 110)); });
  } catch { return Promise.resolve(); }
}
const buzz = () => { if (S.settings.vibrate && navigator.vibrate) navigator.vibrate([40, 60, 40]); };

// ───────────────────────── photos
function photoFor(n) {
  if (!n) return './data/landmarks/hall.svg';
  if (n.photo) return n.photo.startsWith('data/') ? './' + n.photo : n.photo;
  const demo = S.b.id === 'demo-gp';
  if (/lift/i.test(n.name)) return './data/landmarks/lift.svg';
  if (/stair/i.test(n.name)) return './data/landmarks/stairs.svg';
  if (demo && /^consult[1-4]$/.test(n.id)) return `./data/landmarks/${n.id}.svg`;
  if (/consult/i.test(n.name)) return './data/landmarks/consult1.svg';
  if (floorIndex(S.b, n.floor) > 0 && /corridor/i.test(n.name)) return './data/landmarks/upper.svg';
  if (/rear|doorway|side/i.test(n.name + (n.landmark || ''))) return './data/landmarks/corridor.svg';
  return './data/landmarks/hall.svg';
}

// ───────────────────────── preview
function bindPreview() {
  $('#pvClose').addEventListener('click', () => { setStage('plan'); $('#btnPreview').focus(); });
  $('#pvPrev').addEventListener('click', () => showStep(S.pv.i - 1, {user: true}));
  $('#pvNext').addEventListener('click', () => showStep(S.pv.i + 1, {user: true}));
  $('#pvPlay').addEventListener('click', () => S.pv.playing ? stopPlay(true) : startPlay());
  $('#pvSpeak').addEventListener('change', e => { stopWhole(); S.settings.speak = e.target.checked; applySettings(); if (e.target.checked) readStep(); else speechSynthesis?.cancel(); });
  $('#pvWhole').addEventListener('click', () => S.pv.whole ? stopWhole(true) : playWhole());
  $('#pvSave').addEventListener('click', saveGuide);
  $('#pvSpeed').addEventListener('change', () => { if (S.pv.playing) { clearTimeout(S.pv.timer); schedule(); } });
  $('#pvTour').addEventListener('click', () => { const u = $('#pvTour').dataset.url; if (u) window.open(u, '_blank', 'noopener'); });
  document.addEventListener('keydown', e => {
    if (S.stage !== 'preview' || $('#comfort').open) return;
    const t = e.target, typing = t.closest?.('input,select,textarea');
    if (e.key === 'ArrowRight' && !typing) { e.preventDefault(); showStep(S.pv.i + 1, {user: true}); }
    else if (e.key === 'ArrowLeft' && !typing) { e.preventDefault(); showStep(S.pv.i - 1, {user: true}); }
    else if (e.key === ' ' && !typing && !t.closest?.('button,a,label')) { e.preventDefault(); S.pv.playing ? stopPlay(true) : startPlay(); }
    else if (e.key === 'Escape') { setStage('plan'); $('#btnPreview').focus(); }
  });
}
function openPreview(i = 0) {
  if (!S.r) return;
  setStage('preview');
  const dots = $('#pvDots'); dots.replaceChildren();
  S.steps.forEach((st, k) => dots.append(h('button', {type: 'button', 'aria-label': `Step ${k + 1}: ${st.title}`, onclick: () => showStep(k, {user: true})})));
  if (fp.floor !== S.steps[i].floor) fp.setFloor(S.steps[i].floor, {auto: true});
  showStep(i);
  if (S.view === 'map') setView('plan');
  $('#pvPlay').focus({preventScroll: true});
}
function showStep(i, {user} = {}) {
  const n = S.steps.length; if (i < 0 || i >= n) return;
  if (user) stopWhole();
  if (user && S.pv.playing) { clearTimeout(S.pv.timer); }
  S.pv.i = i; const st = S.steps[i], node = nodeMap(S.b).get(st.nodeId);
  const img = $('#pvImg'), src = photoFor(node);
  if (img.getAttribute('src') !== src) {
    if (!reduced() && img.getAttribute('src')) { img.classList.add('fading'); setTimeout(() => { img.src = src; img.onload = () => img.classList.remove('fading'); }, 180); }
    else img.src = src;
  }
  img.alt = `Illustration of ${place(node)} — not a photograph of the premises.`;
  $('#pvCount').textContent = `Step ${i + 1} of ${n}`;
  $('#pvWhere').textContent = i === 0 ? 'Start · ' + floorName(S.b, st.floor) : i === n - 1 ? 'Arrive · ' + floorName(S.b, st.floor) : `${node.name} · ${floorName(S.b, st.floor)}`;
  $('#pvTitle').textContent = st.title;
  $('#pvDetail').textContent = st.detail;
  const sense = $('#pvSense'); sense.replaceChildren();
  if (i > 0) {
    sense.append(h('span', {html: ICON.sound + noiseWords(st.noise)}), h('span', {html: ICON.light + lightWords(st.light)}), h('span', {class: st.crowd == null ? 'unk' : '', html: ICON.crowd + (st.crowd == null ? 'busyness not known' : `busyness ${st.crowd} of 5`)}));
    for (const s of sense.querySelectorAll('svg')) s.setAttribute('style', 'width:14px;height:14px');
  }
  const tour = node.tour && /^https:\/\//i.test(node.tour) ? node.tour : null;
  $('#pvTour').hidden = !tour; if (tour) $('#pvTour').dataset.url = tour;
  [...$('#pvDots').children].forEach((d, k) => { d.toggleAttribute('aria-current', k === i); if (k === i) d.setAttribute('aria-current', 'step'); d.classList.toggle('done', k < i); });
  $('#pvPrev').disabled = i === 0; $('#pvNext').disabled = i === n - 1;
  setCurrent(i);
  if (S.view === 'plan') fp.focusNode(st.nodeId);
  if ($('#pvSpeak').checked && (user || S.pv.playing)) readStep();
  if (S.pv.playing && !$('#pvSpeak').checked) schedule();
  if (i === n - 1 && !S.pv.playing && user) announce('Last step. When you’re ready on the day, choose Go.');
}
function readStep() { const st = S.steps[S.pv.i]; return speak(`${st.title} ${st.detail}`).then(() => { if (S.pv.playing && $('#pvSpeak').checked) schedule(1400); }); }
function schedule(ms) {
  clearTimeout(S.pv.timer);
  S.pv.timer = setTimeout(() => {
    if (!S.pv.playing) return;
    if (S.pv.i >= S.steps.length - 1) { stopPlay(); announce('End of preview. You’ve reached ' + place(nodeMap(S.b).get(S.dest)) + '.'); $('#pvPlay').querySelector('span').textContent = 'Play again'; return; }
    showStep(S.pv.i + 1);
  }, ms ?? +$('#pvSpeed').value);
}
// The whole visit as one guide: intro, what to expect, every step, then the end.
function guideScript() {
  return buildScript(S.b, S.r, {steps: S.steps, pace: S.pace, needs: NEEDS.filter(n => S.prefs[n.key]).map(n => n.label)});
}
async function playWhole() {
  if (!S.r) return;
  const note = $('#pvWholeNote');
  if (!('speechSynthesis' in window)) { note.textContent = 'This browser can’t read aloud. You can save the guide as text instead.'; return; }
  stopPlay();
  const script = guideScript(), parts = scriptToUtterances(script), token = S.pv.whole = {};
  $('#pvWhole').setAttribute('aria-pressed', 'true'); $('#pvWhole').querySelector('span').textContent = 'Stop listening';
  note.textContent = `Playing the whole guide, about ${durationWords(listeningSeconds(script))}.`;
  for (const part of parts) {
    if (S.pv.whole !== token) return;
    if (part.stepIndex != null) showStep(part.stepIndex);
    await speak(part.text);
    if (S.pv.whole === token) await new Promise(r => setTimeout(r, 500));
  }
  if (S.pv.whole === token) { stopWhole(); note.textContent = 'End of the guide.'; }
}
function stopWhole(say) {
  if (!S.pv.whole) return;
  S.pv.whole = null;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  $('#pvWhole').setAttribute('aria-pressed', 'false'); $('#pvWhole').querySelector('span').textContent = 'Listen to the whole guide';
  if (say) $('#pvWholeNote').textContent = 'Stopped.';
}
function saveGuide() {
  if (!S.r) return;
  const script = guideScript(), a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([scriptToText(script)], {type: 'text/plain;charset=utf-8'}));
  a.download = (script.venue + ' to ' + script.destination).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() + '.txt';
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  $('#pvWholeNote').textContent = 'Guide saved as a text file.';
}
function startPlay() {
  stopWhole();
  if (S.pv.i >= S.steps.length - 1) showStep(0);
  S.pv.playing = true; $('#pvPlay').setAttribute('aria-pressed', 'true'); $('#pvPlay').querySelector('span').textContent = 'Pause';
  announce('Playing the preview.');
  if ($('#pvSpeak').checked) readStep(); else schedule();
}
function stopPlay(say) {
  if (!S.pv.playing) return;
  S.pv.playing = false; clearTimeout(S.pv.timer); $('#pvPlay').setAttribute('aria-pressed', 'false'); $('#pvPlay').querySelector('span').textContent = 'Play';
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  if (say) announce('Paused.');
}

// ───────────────────────── go (live)
function bindGo() {
  $('#goClose').addEventListener('click', () => { setStage('plan'); $('#btnGo').focus(); });
  $('#goLocate').addEventListener('click', askLocation);
  $('#goAskYes').addEventListener('click', startLocation);
  $('#goAskNo').addEventListener('click', () => { $('#goAsk').hidden = true; $('#goStart').hidden = false; $('#goLocate').focus(); });
  $('#goAtDoor').addEventListener('click', startIndoor);
  $('#goAtDoor2').addEventListener('click', startIndoor);
  $('#goArriveYes').addEventListener('click', startIndoor);
  $('#goRouteYes').addEventListener('click', () => outdoor(true));
  $('#goRouteNo').addEventListener('click', () => outdoor(false));
  $('#goHere').addEventListener('click', confirmHere);
  $('#goBack').addEventListener('click', () => { if (S.go.i > 1) { S.go.i--; showGoStep(); } });
  $('#goRestart').addEventListener('click', () => { setStage('plan'); });
  $('#goSpeak').addEventListener('change', e => { S.settings.speak = e.target.checked; applySettings(); if (e.target.checked && S.go.phase === 'indoor') speakGo(); });
  $('#goVibe').addEventListener('change', e => { S.settings.vibrate = e.target.checked; applySettings(); buzz(); });
  $('#goMotion').addEventListener('change', e => e.target.checked ? startMotion() : stopMotion());
}
function openGo() {
  if (!S.r) return;
  setStage('go');
  Object.assign(S.go, {phase: 'outdoor', i: 1, arrivedShown: false});
  $('#goOutdoor').hidden = false; $('#goIndoor').hidden = true; $('#goDone').hidden = true;
  for (const id of ['goAsk', 'goDenied', 'goRouteAsk', 'goArrive']) $('#' + id).hidden = true;
  $('#goStart').hidden = false; $('#goOut').hidden = !S.go.outdoor;
  // Starting from a checkpoint inside the building? Go straight to the indoor guide.
  if (S.startFromQR) startIndoor();
  else setConf(S.go.pos ? outdoorLevel(S.go.pos.accuracy) : null);
  $('#hGo').focus?.();
}
async function askLocation() {
  if (!('geolocation' in navigator)) { showDenied('Your browser doesn’t offer location.'); return; }
  let state = 'prompt';
  try { state = (await navigator.permissions?.query({name: 'geolocation'}))?.state || 'prompt'; } catch { /* Safari */ }
  if (state === 'granted') return startLocation();
  if (state === 'denied') return showDenied();
  $('#goStart').hidden = true; $('#goAsk').hidden = false; $('#goAskYes').focus();
}
function showDenied(msg) {
  $('#goAsk').hidden = true; $('#goStart').hidden = false; $('#goDenied').hidden = false;
  if (msg) $('#goDenied').querySelector('h3').textContent = msg;
  setConf(null, 'Location off');
  announce('Location is off. You can still use “I’m at the entrance”.');
}
function startLocation() {
  $('#goAsk').hidden = true; $('#goStart').hidden = false; $('#goDenied').hidden = true;
  setConf(null, 'Finding you…');
  if (S.go.watch != null) navigator.geolocation.clearWatch(S.go.watch);
  S.go.watch = navigator.geolocation.watchPosition(onPos, err => { if (err.code === 1) showDenied(); else { setConf('confirm', 'Can’t find you'); announce('We couldn’t get your location. Try moving outdoors, or use “I’m at the entrance”.'); } }, {enableHighAccuracy: true, maximumAge: 5000, timeout: 20000});
  if (S.view !== 'map') setView('map');
}
function outdoorLevel(acc) { const c = confidence(acc); return c.startsWith('Good') ? 'good' : c.startsWith('Reduced') ? 'reduced' : 'confirm'; }
function setConf(level, text) {
  const el = $('#goConf'); el.dataset.level = level || 'none';
  el.textContent = text || {good: 'Good', reduced: 'Reduced', confirm: 'Confirm your location', none: 'Location off'}[level || 'none'];
  el.title = level === 'good' ? 'Your position looks reliable.' : level === 'reduced' ? 'Your position is approximate. Check against what you see.' : level === 'confirm' ? 'Please confirm where you are using the pictures and landmarks.' : '';
}
function onPos(p) {
  const first = !S.go.pos;
  const pos = S.go.pos = {lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, heading: Number.isFinite(p.coords.heading) ? p.coords.heading : S.go.compass};
  if (S.go.phase !== 'outdoor') return;
  setConf(outdoorLevel(pos.accuracy));
  map?.setPosition(pos);
  const ent = entrance(S.b);
  if (first) $('#goStart').hidden = true;
  if (first && !S.go.outdoor) { $('#goRouteAsk').hidden = false; announce(`Found you, about ${distanceWords(distance(pos, ent))} from the entrance.`); }
  updateOutdoorSummary();
  if (!S.go.arrivedShown && nearEntrance(pos, ent)) { S.go.arrivedShown = true; $('#goArrive').hidden = false; buzz(); announce('You’ve arrived at the entrance. Switch to the indoor guide?'); if (S.settings.speak) speak('You’ve arrived at the entrance.'); }
}
async function outdoor(consent) {
  $('#goRouteAsk').hidden = true;
  const pos = S.go.pos, ent = entrance(S.b); if (!pos) return;
  let res;
  if (consent) {
    $('#goOut').hidden = false; $('#goDist').textContent = 'Finding a route…';
    const {outdoorRoute} = await import('./outdoor.mjs');
    res = await outdoorRoute(pos, ent, S.prefs.stepFree ? 'wheelchair' : 'pedestrian');
  } else {
    const {fallback} = await import('./outdoor.mjs');
    res = fallback(pos, ent, 'You chose direction only');
  }
  S.go.outdoor = res;
  map?.setRoute(res);
  updateOutdoorSummary();
}
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
function updateOutdoorSummary() {
  const res = S.go.outdoor, pos = S.go.pos; if (!res || !pos) return;
  const ent = entrance(S.b), routed = res.kind === 'routed';
  const left = routed ? res.distance : distance(pos, ent), speed = PACES[S.pace].speed;
  $('#goOut').hidden = false;
  $('#goDist').textContent = left < 1000 ? `${Math.round(left / 5) * 5 || Math.round(left)} m` : `${(left / 1000).toFixed(1)} km`;
  $('#goEta').textContent = `about ${Math.max(1, Math.round(left / speed / 60))} min at your pace`;
  const warn = $('#goWarn'), steps = $('#goSteps'); steps.replaceChildren();
  if (routed) {
    warn.hidden = !res.warning || !S.prefs.stepFree; warn.textContent = 'Step-free route requested. Kerbs, surfaces and crossings along the way have not been checked by Faces and Places.';
    res.steps.slice(0, 12).forEach(s => steps.append(h('li', {}, s)));
  } else {
    const brg = bearing(pos, ent);
    warn.hidden = false;
    warn.textContent = `This is a straight-line direction only (${res.reason === 'You chose direction only' ? 'you chose not to send your location' : 'the routing service is unavailable'}). Don’t follow it through roads, walls or barriers — use paths and crossings.`;
    steps.append(h('li', {}, `The entrance is ${distanceWords(left)} to the ${COMPASS[Math.round(brg / 45) % 8]} (${Math.round(brg)}°).`));
  }
}
function stopGo() {
  if (S.go.watch != null) { navigator.geolocation.clearWatch(S.go.watch); S.go.watch = null; }
  stopMotion(); $('#goMotion').checked = false;
  fp.setPosition(null);
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}
function startIndoor() {
  S.go.phase = 'indoor';
  if (S.go.watch != null) { navigator.geolocation.clearWatch(S.go.watch); S.go.watch = null; }
  $('#goOutdoor').hidden = true; $('#goIndoor').hidden = false; $('#goDone').hidden = true;
  S.go.i = Math.min(1, S.steps.length - 1);
  S.go.pdr = new PDR(); S.go.pdr.reanchor(nodeMap(S.b).get(S.steps[0].nodeId));
  if (S.view !== 'plan') setView('plan');
  showGoStep();
  $('#goHere').focus({preventScroll: true});
}
function showGoStep() {
  const st = S.steps[S.go.i], n = S.steps.length - 1, node = nodeMap(S.b).get(st.nodeId);
  $('#goStepCount').textContent = `Step ${S.go.i} of ${n} · ${floorName(S.b, st.floor)}`;
  $('#goImg').src = photoFor(node); $('#goImg').alt = `Illustration of ${place(node)} — not a photograph of the premises.`;
  $('#goTitle').textContent = st.title; $('#goDetail').textContent = st.detail;
  $('#goHere').textContent = S.go.i === n ? 'I’ve arrived' : `I’m at ${place(node)}`;
  $('#goBack').hidden = S.go.i <= 1;
  setCurrent(S.go.i);
  const prev = nodeMap(S.b).get(S.steps[S.go.i - 1].nodeId);
  S.go.pdr?.reanchor(prev);
  fp.setPosition(S.go.motion ? {x: prev.x, y: prev.y, floor: prev.floor} : null);
  updateIndoorConf(); updatePdr();
  speakGo(); buzz();
}
function speakGo() { if ($('#goSpeak').checked) { const st = S.steps[S.go.i]; speak(st.title + ' ' + st.detail); } }
function confirmHere() {
  const n = S.steps.length - 1;
  if (S.go.i >= n) { finishGo(); return; }
  S.go.i++; showGoStep();
}
function finishGo() {
  $('#goIndoor').hidden = true; $('#goDone').hidden = false;
  const last = S.steps.at(-1);
  $('#goDoneText').textContent = last.detail.split('. ').filter(s => /seat is|arrived/i.test(s)).join('. ') || `You’ve arrived at ${place(nodeMap(S.b).get(S.dest))}.`;
  stopMotion(); $('#goMotion').checked = false; fp.setPosition(null);
  announce('You’re there. ' + $('#goDoneText').textContent); buzz();
  if ($('#goSpeak').checked) speak('You’re there. ' + $('#goDoneText').textContent);
  $('#goRestart').focus();
}
function updateIndoorConf() {
  if (!S.go.motion) { setConf('confirm'); return; }
  const c = S.go.pdr?.confidence() || 'Confirm your location';
  setConf(c === 'Good' ? 'good' : c === 'Reduced' ? 'reduced' : 'confirm', c);
}
function updatePdr() {
  const el = $('#goPdr');
  if (!S.go.motion) { el.hidden = true; return; }
  const st = S.steps[S.go.i], expected = Math.max(1, Math.round(st.metres / .7)), done = S.go.pdr?.steps || 0;
  el.hidden = false;
  el.textContent = st.kind === 'lift' ? 'Step counting pauses in the lift.' : done >= expected * .9 ? `About ${done} steps taken — you may be there. Tap the button when you see it.` : `About ${done} of roughly ${expected} steps.`;
}
async function startMotion() {
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      const r = await DeviceMotionEvent.requestPermission(); if (r !== 'granted') throw Error('Motion permission not granted');
    }
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') { try { await DeviceOrientationEvent.requestPermission(); } catch { /* optional */ } }
    if (typeof DeviceMotionEvent === 'undefined') throw Error('No motion sensors');
  } catch (e) {
    $('#goMotion').checked = false; S.go.motion = false;
    announce('Motion sensors aren’t available here, so please confirm each checkpoint with the button.');
    $('#goPdr').hidden = false; $('#goPdr').textContent = 'Motion sensors aren’t available on this device. Confirm each checkpoint with the button — the guide works the same way.';
    return;
  }
  S.go.motion = true;
  window.addEventListener('devicemotion', onMotion);
  window.addEventListener('deviceorientationabsolute', onOrient);
  window.addEventListener('deviceorientation', onOrient);
  updateIndoorConf(); updatePdr();
  announce('Step counting on. It’s an estimate — please still confirm each checkpoint.');
}
function stopMotion() {
  S.go.motion = false;
  window.removeEventListener('devicemotion', onMotion);
  window.removeEventListener('deviceorientationabsolute', onOrient);
  window.removeEventListener('deviceorientation', onOrient);
  if (S.stage === 'go' && S.go.phase === 'indoor') { updateIndoorConf(); updatePdr(); }
}
function onOrient(e) {
  const deg = Number.isFinite(e.webkitCompassHeading) ? e.webkitCompassHeading : Number.isFinite(e.alpha) && (e.absolute || e.type === 'deviceorientationabsolute') ? 360 - e.alpha : null;
  if (deg != null) { S.go.compass = deg; S.go.pdr?.orient(deg); }
}
let lastPdrUi = 0;
function onMotion(e) {
  const a = e.accelerationIncludingGravity; if (!a || !S.go.pdr) return;
  const st = S.steps[S.go.i]; if (!st || st.kind === 'lift') return;
  if (S.go.pdr.detector.sample(a.x, a.y, a.z, e.timeStamp || performance.now())) {
    const snap = S.go.pdr.advance(S.b, {edges: st.edges});
    if (!snap) S.go.pdr.steps++;
    else fp.setPosition({x: snap.x, y: snap.y, floor: snap.floor});
    const now = performance.now(); if (now - lastPdrUi > 400) { lastPdrUi = now; updatePdr(); updateIndoorConf(); }
  }
}

// ───────────────────────── mobile sheet
function expandSheet(on) {
  const p = $('#panel'); if (!matchMedia('(max-width: 819px)').matches) return;
  p.classList.toggle('expanded', on); $('#sheetHandle').setAttribute('aria-expanded', String(on));
  $('#sheetLabel').textContent = on ? 'Show more of the map' : 'Show more of the planner';
  setTimeout(() => { three?.resize(); map?.resize(); }, 350);
}
function bindSheet() {
  const handle = $('#sheetHandle'), p = $('#panel');
  let startY = null, startH = 0, moved = false;
  handle.addEventListener('click', () => { if (moved) { moved = false; return; } expandSheet(!p.classList.contains('expanded')); });
  handle.addEventListener('pointerdown', e => { startY = e.clientY; startH = p.getBoundingClientRect().height; moved = false; handle.setPointerCapture(e.pointerId); });
  handle.addEventListener('pointermove', e => {
    if (startY == null) return; const dy = e.clientY - startY; if (Math.abs(dy) < 6 && !moved) return;
    moved = true; p.classList.add('dragging'); p.style.height = Math.max(120, Math.min(window.innerHeight - 64, startH - dy)) + 'px';
  });
  const end = e => {
    if (startY == null) return; p.classList.remove('dragging');
    if (moved) { const hgt = p.getBoundingClientRect().height; p.style.height = ''; expandSheet(hgt > window.innerHeight * .62); }
    startY = null; void e;
  };
  handle.addEventListener('pointerup', end); handle.addEventListener('pointercancel', end);
  matchMedia('(max-width: 819px)').addEventListener('change', () => { p.classList.remove('expanded'); p.style.height = ''; });
}

// Read-only handle for automated checks (route path, stage, view). Not used by the UI.
Object.defineProperty(window, '__pf', {value: Object.freeze({get path() { return S.r?.path.slice() || null; }, get stage() { return S.stage; }, get view() { return S.view; }, get dest() { return S.dest; }, get start() { return S.start; }, get prefs() { return {...S.prefs}; }})});
