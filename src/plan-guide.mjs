// Faces and Places — plain-language guidance layer built on top of core.mjs (which stays untouched).
// Pure functions: no DOM. Used by plan.mjs and safe to import in Node for checks.
import {route, crowdLevel} from './core.mjs';

export const NEEDS = [
  {key: 'stepFree', label: 'Step-free', hint: 'Ramps and lifts only'},
  {key: 'quiet', label: 'Quieter', hint: 'Lower sound levels'},
  {key: 'uncrowded', label: 'Less crowded', hint: 'Fewer people'},
  {key: 'dim', label: 'Softer light', hint: 'Gentler lighting'},
  {key: 'avoidLift', label: 'Avoid lifts', hint: 'No lifts'},
  {key: 'avoidStairs', label: 'Avoid stairs', hint: 'No stairs'},
  {key: 'rest', label: 'Seating on the way', hint: 'Places to sit'},
  {key: 'simple', label: 'Fewer turns', hint: 'Simpler route'}
];
export const PACES = {walk: {label: 'Walking', speed: 1.2}, steady: {label: 'Steadier or wheelchair', speed: 0.9}};
export const LIFT_ALLOWANCE = 30; // seconds of waiting per lift ride, stated in the UI

export const CATEGORIES = [
  {id: 'reception', label: 'Reception', test: n => /reception/i.test(n.name)},
  {id: 'seats', label: 'Waiting seats', test: n => /seat|waiting room$/i.test(n.name)},
  {id: 'consult', label: 'Consultation rooms', test: n => /consult/i.test(n.name)},
  {id: 'quiet', label: 'Quiet room', test: n => /quiet/i.test(n.name)},
  {id: 'wc', label: 'Accessible toilet', test: n => /toilet|\bwc\b/i.test(n.name)}
];
const PASSAGE = /corridor|doorway|lift|stairs|landing|ramp|lobby|junction|entrance/i;

export const nodeMap = b => new Map(b.nodes.map(n => [n.id, n]));
export const floorName = (b, id) => b.floors.find(f => f.id === id)?.name || 'Floor ' + id;
export const floorIndex = (b, id) => b.floors.findIndex(f => f.id === id);
export const seatNumber = n => (/seat\s*(\d+)/i.exec(n.name) || [])[1] || null;

/** Places a visitor would choose as a destination (rooms, counters, seats). */
export function destinations(b, startId) {
  return b.nodes.filter(n => n.id !== startId && (n.destination === true || (n.destination !== false && !PASSAGE.test(n.name) && n.id !== (b.entranceId || 'entry'))))
    .map(n => ({...n, category: CATEGORIES.find(c => c.test(n))?.id || 'other'}))
    .sort((a, z) => order(a) - order(z) || a.name.localeCompare(z.name, 'en', {numeric: true}));
}
function order(n) { const i = CATEGORIES.findIndex(c => c.id === n.category); return i < 0 ? 99 : i; }

/** "the waiting room", "reception", "Consultation 4", "seat 6" */
export function place(n) {
  if (!n) return 'your destination';
  const s = seatNumber(n); if (s) return 'seat ' + s;
  if (/\d/.test(n.name)) return n.name;
  if (/lift$/i.test(n.name)) return 'the lift';
  if (/stairs$/i.test(n.name)) return 'the stairs';
  if (/^reception$/i.test(n.name)) return 'reception';
  return 'the ' + n.name.charAt(0).toLowerCase() + n.name.slice(1);
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const lowerFirst = s => s ? s.charAt(0).toLowerCase() + s.slice(1) : s;

export function distanceWords(m) {
  if (m < 2.5) return 'a few steps';
  const r = m <= 12 ? Math.round(m) : Math.round(m / 5) * 5;
  return `about ${r} m`;
}
export const stepsFor = m => Math.max(1, Math.round(m / 0.7));

/** Signed turn angle in degrees at b when travelling a→b→c on a y-down drawing. +ve = right. */
export function turnAngle(a, b, c) {
  const v1 = [b.x - a.x, b.y - a.y], v2 = [c.x - b.x, c.y - b.y];
  if (!Math.hypot(...v1) || !Math.hypot(...v2)) return null;
  return Math.atan2(v1[0] * v2[1] - v1[1] * v2[0], v1[0] * v2[0] + v1[1] * v2[1]) * 180 / Math.PI;
}
export function turnWords(deg) {
  if (deg == null) return {key: 'none', text: 'Go'};
  const a = Math.abs(deg), side = deg > 0 ? 'right' : 'left';
  if (a < 22) return {key: 'straight', text: 'Continue straight ahead'};
  if (a < 55) return {key: 'slight-' + side, text: 'Bear ' + side};
  if (a < 140) return {key: side, text: 'Turn ' + side};
  return {key: 'around', text: 'Turn around'};
}

const NOISE = ['very quiet', 'quiet', 'some background sound', 'moderate chatter', 'busy and noisy', 'very loud'];
const LIGHT = ['dim', 'soft light', 'even indoor light', 'bright light', 'very bright light', 'glaring light'];
export const noiseWords = v => v == null ? 'not recorded' : NOISE[Math.round(v)];
export const lightWords = v => v == null ? 'not recorded' : LIGHT[Math.round(v)];

function minor(n) { return !n.landmark && !n.photo; }
function vertical(e) { return ['lift', 'stairs', 'escalator'].includes(e.kind); }

/**
 * Turn an engine route into a short list of plain-language checkpoints.
 * Step 0 is the starting point. Each later step ends at a checkpoint node.
 */
export function buildSteps(b, r, {startLabel, now = Date.now()} = {}) {
  const ns = nodeMap(b), P = r.path.map(id => ns.get(id)), E = r.edges;
  const start = P[0], dest = P.at(-1);
  const steps = [{
    index: 0, nodeId: start.id, floor: start.floor, kind: 'start', metres: 0, edges: [],
    title: startLabel || (start.id === (b.entranceId || 'entry') ? `Start at ${start.landmark ? 'the ' + lowerFirst(start.landmark) : 'the entrance'}` : `Start at ${place(start)}`),
    detail: start.id === (b.entranceId || 'entry') ? `This is the way in to ${venueName(b)}.` : `You are starting from ${place(start)} on the ${lowerFirst(floorName(b, start.floor))}.`,
    turn: 'none'
  }];
  let i = 0;
  while (i < E.length) {
    const group = [i]; let j = i;
    // Merge through passage nodes that carry no landmark, keeping at most one change of direction.
    let turns = 0;
    while (j + 1 < E.length) {
      const mid = P[j + 1], e1 = E[j], e2 = E[j + 1];
      if (mid.id === dest.id || vertical(e1) || vertical(e2) || P[j].floor !== P[j + 2].floor) break;
      const ang = turnAngle(P[j], mid, P[j + 2]); const straight = ang != null && Math.abs(ang) < 22;
      const merge = (straight && e1.kind === 'corridor' && e2.kind === 'corridor' && (minor(mid) || !mid.photo)) || (minor(mid) && turns === 0);
      if (!merge) break;
      if (!straight) turns++;
      group.push(++j);
    }
    steps.push(describe(b, P, E, group, steps.length, dest, now));
    i = j + 1;
  }
  return steps;
}

function venueName(b) { return b.name.replace(/\s+[—-]\s+illustrative.*$/i, ''); }
export {venueName};

function describe(b, P, E, group, index, dest, now) {
  const first = group[0], last = group.at(-1), from = P[first], to = P[last + 1], e = E[first];
  const metres = group.reduce((s, k) => s + E[k].metres, 0);
  const inAngle = first > 0 && P[first - 1].floor === from.floor && !vertical(E[first - 1]) ? turnAngle(P[first - 1], from, P[first + 1]) : null;
  const t = turnWords(inAngle);
  const arriving = to.id === dest.id;
  let title, turn = t.key;
  const toPlace = place(to);
  if (e.kind === 'lift') {
    title = `Take the lift to the ${floorName(b, to.floor)}`; turn = 'lift';
  } else if (e.kind === 'stairs' || e.kind === 'escalator') {
    const up = floorIndex(b, to.floor) > floorIndex(b, from.floor);
    title = `Take the ${e.kind === 'stairs' ? 'stairs' : 'escalator'} ${up ? 'up' : 'down'} to the ${floorName(b, to.floor)}`; turn = e.kind;
  } else {
    // Split the merged step into legs at each change of direction.
    const legs = [{turn: t, metres: 0, edges: []}];
    group.forEach((k, q) => {
      if (q > 0) { const ang = turnAngle(P[k - 1], P[k], P[k + 1]); if (ang != null && Math.abs(ang) >= 22) legs.push({turn: turnWords(ang), metres: 0, edges: []}); }
      legs.at(-1).metres += E[k].metres; legs.at(-1).edges.push(E[k]);
    });
    const afterVertical = first > 0 && vertical(E[first - 1]);
    const door = leg => leg.edges.length === 1 && leg.edges[0].kind === 'door' && leg.metres <= 4;
    const along = leg => /corridor/i.test(toPlace) || leg.edges.some(x => x.area === 'waiting' || x.seating) ? '' : leg.edges.some(x => x.area === 'rear') ? ' along the side corridor' : leg.edges.length > 1 || leg.metres > 6 ? ' along the corridor' : '';
    const parts = legs.map((leg, q) => {
      const last = q === legs.length - 1, into = /room|toilet|reception|lobby/i.test(to.name) && !/^\d/.test(toPlace) ? 'into ' : 'to ';
      let lead;
      const up = afterVertical && floorIndex(b, from.floor) > floorIndex(b, P[first - 1].floor);
      if (q === 0) lead = afterVertical ? (E[first - 1].kind === 'lift' ? 'Step out of the lift' : `At the ${up ? 'top' : 'bottom'} of the ${E[first - 1].kind}, go`) : e.kind === 'ramp' ? (first === 0 ? 'Go up the gentle ramp' : 'Take the gentle ramp') : leg.turn.key === 'none' ? 'Go' : leg.turn.text;
      else lead = 'then ' + leg.turn.text.toLowerCase();
      if (q === 0 && afterVertical && leg.metres < 2.5 && !last) return lead;
      if (door(leg)) return `${lead} through the door${last ? ' ' + (into === 'into ' ? 'into ' : 'to ') + toPlace : ''}`;
      if (e.kind === 'ramp' && q === 0) return `${lead}${last ? ' to ' + toPlace : ''}`;
      if (leg.metres < 2.5) return last ? `${lead} to ${toPlace}, a few steps away` : lead;
      const go = leg.turn.key === 'straight' && q === 0 ? ` for ${distanceWords(leg.metres)}` : /(Go|go)$/.test(lead) ? ` ${distanceWords(leg.metres)}` : ` and go ${distanceWords(leg.metres)}`;
      const viaDoor = last && leg.edges.some(x => x.kind === 'door') && into === 'into ';
      return `${lead}${go}${along(leg)}${last ? (viaDoor ? ' through the door into ' : ' to ') + toPlace : ''}`;
    });
    title = parts.join(', ').replace('go, then', 'go about').replace(/, go, /, ', ');
    if (e.kind === 'ramp') turn = 'ramp';
  }
  const noise = Math.max(...group.map(k => E[k].noise ?? -1)), light = Math.max(...group.map(k => E[k].light ?? -1));
  const crowdVals = group.map(k => crowdLevel(b, E[k], now)).filter(v => v != null);
  const extras = [];
  if (to.landmark && !seatNumber(to) && !arriving) extras.push(`Look for the ${lowerFirst(to.landmark)}.`);
  if (e.kind === 'ramp' && Number.isFinite(e.gradient)) extras.push(`The ramp is gentle (about ${e.gradient}% slope).`);
  if (e.kind === 'lift') extras.push('Press the button for the ' + lowerFirst(floorName(b, to.floor)) + '. Allow a short wait for the lift.');
  if (e.kind === 'stairs') extras.push('One flight. Hold the handrail if you like.');
  if (noise >= 4) extras.push('This part can be busy and noisy.');
  if (group.some(k => E[k].seating) && !arriving) extras.push('There are seats here if you would like to rest.');
  if (!['lift', 'stairs', 'escalator'].includes(e.kind) && metres >= 2.5) extras.unshift(`${cap(distanceWords(metres))}, roughly ${stepsFor(metres)} steps.`);
  if (arriving) extras.push(arrival(b, P, to));
  return {
    index, nodeId: to.id, fromId: from.id, floor: to.floor, fromFloor: from.floor, kind: arriving ? 'arrive' : e.kind,
    metres, edges: group.map(k => E[k]), title: title + '.', detail: extras.join(' '), turn,
    noise: noise < 0 ? null : noise, light: light < 0 ? null : light, crowd: crowdVals.length ? Math.max(...crowdVals) : null,
    seating: group.some(k => E[k].seating)
  };
}

function corridorName(P, E, k) {
  const n = P[k + 1];
  if (/rear/i.test(n.name) || /side corridor/i.test(n.landmark || '')) return 'the side corridor';
  return 'the corridor';
}

/** Arrival sentence; for numbered seats, describe row and position as seen on approach. */
export function arrival(b, P, to) {
  const num = seatNumber(to);
  if (!num) return `You have arrived at ${place(to)}${to.landmark && !/door$/i.test(to.landmark) ? ` — look for the ${lowerFirst(to.landmark)}` : ''}.`;
  const seats = b.nodes.filter(n => n.floor === to.floor && seatNumber(n) && Math.hypot(n.x - to.x, n.y - to.y) < 400);
  const before = P.at(-2) || to, approach = P.at(-3) || before;
  // Rows: cluster seats by distance from the point where you enter the seating area.
  const d = n => Math.hypot(n.x - before.x, n.y - before.y);
  const rows = [];
  for (const s of [...seats].sort((a, z) => Math.abs(a.y - before.y) - Math.abs(z.y - before.y))) {
    const row = rows.find(r => Math.abs(r[0].y - s.y) < 12); row ? row.push(s) : rows.push([s]);
  }
  rows.sort((a, z) => Math.min(...a.map(d)) - Math.min(...z.map(d)));
  const ri = rows.findIndex(r => r.includes(to)), row = rows[ri];
  const ord = ['front row, nearest the door', 'second row', 'third row', 'fourth row'][ri] || `row ${ri + 1}`;
  // Left/right relative to the direction of travel into the room.
  const hx = before.x - approach.x || 0, hy = before.y - approach.y || -1;
  const side = n => hx * (n.y - before.y) - hy * (n.x - before.x); // >0 = right on a y-down drawing
  const sorted = [...row].sort((a, z) => side(a) - side(z));
  const pos = sorted.indexOf(to);
  const where = row.length === 1 ? '' : pos === 0 ? ', at the left-hand end' : pos === sorted.length - 1 ? ', at the right-hand end' : ', in the middle';
  return `Your seat is number ${num} — the ${ord}${where}.`;
}

/** Duration in seconds for a route at a pace, with a stated allowance for lift waits. */
export function duration(r, pace = 'walk') {
  const v = PACES[pace]?.speed || 1.2;
  const lifts = r.edges.filter(e => e.kind === 'lift').length;
  const moving = r.edges.filter(e => e.kind !== 'lift').reduce((s, e) => s + e.metres, 0) / v;
  return {seconds: moving + lifts * (LIFT_ALLOWANCE + 10), lifts};
}
export function durationWords(s) {
  if (s < 45) return 'under a minute';
  if (s < 90) return 'about 1 minute';
  return `about ${Math.round(s / 60)} minutes`;
}

/** Sensory summary for the "What to expect" card. */
export function expectations(b, r, now = Date.now()) {
  const ns = nodeMap(b), out = [];
  const edges = r.edges.map((e, i) => ({e, from: ns.get(r.path[i]), to: ns.get(r.path[i + 1])}));
  const known = edges.filter(x => x.e.noise != null);
  if (known.length) {
    const loud = known.reduce((m, x) => x.e.noise > m.e.noise ? x : m);
    const quiet = known.every(x => x.e.noise <= 1);
    out.push({kind: 'sound', level: loud.e.noise, text: quiet ? 'Quiet all the way — sound stays low on every stretch.' : `Loudest stretch: ${stretchName(loud)} (${noiseWords(loud.e.noise)}, ${loud.e.noise} of 5).`});
  }
  const lights = edges.filter(x => x.e.light != null);
  if (lights.length) {
    const bright = lights.reduce((m, x) => x.e.light > m.e.light ? x : m);
    const same = lights.every(x => x.e.light === bright.e.light);
    out.push({kind: 'light', level: bright.e.light, text: same ? `Lighting is steady throughout: ${lightWords(bright.e.light)}.` : `Brightest stretch: ${stretchName(bright)} (${lightWords(bright.e.light)}).`});
  }
  const crowd = edges.map(x => crowdLevel(b, x.e, now));
  if (crowd.every(v => v == null)) out.push({kind: 'crowd', level: null, unknown: true, text: 'No live information on how busy it is. Mornings and the first appointments after lunch are often busier.'});
  else { const m = Math.max(...crowd.filter(v => v != null)); out.push({kind: 'crowd', level: m, text: `Recently reported busyness: ${m} of 5.`}); }
  const q = b.nodes.find(n => /quiet/i.test(n.name));
  if (q) {
    if (r.path.includes(q.id)) out.push({kind: 'quiet', text: 'Your route ends in the quiet room.'});
    else {
      let best = null;
      for (const id of r.path) { const rr = route(b, id, q.id, {}, 'astar', now); if (rr && (!best || rr.metres < best.metres)) best = {...rr, from: ns.get(id)}; }
      if (best) out.push({kind: 'quiet', text: `A quiet room is ${distanceWords(best.metres)} from ${place(best.from)}${best.from.floor !== q.floor ? ' (' + floorName(b, q.floor) + ')' : ''}. You can ask to wait there.`, nodeId: q.id});
    }
  }
  if (r.edges.some(e => e.seating)) out.push({kind: 'seat', text: 'There are seats along the way in the waiting area.'});
  const floors = [...new Set(r.path.map(id => ns.get(id).floor))];
  if (floors.length > 1) {
    const how = r.edges.find(e => e.kind === 'lift') ? 'by lift' : r.edges.find(e => e.kind === 'stairs') ? 'by stairs' : '';
    out.push({kind: 'floors', text: `Your route changes floor ${how}: ${floors.map(f => floorName(b, f)).join(' to ')}.`});
  }
  const gaps = edges.filter(x => x.e.noise == null || x.e.light == null);
  if (gaps.length) out.push({kind: 'unknown', unknown: true, text: `Sound or light was not recorded for ${gaps.length} stretch${gaps.length > 1 ? 'es' : ''} of this route.`});
  return out;
}
function stretchName({e, from, to}) {
  const area = {waiting: 'the waiting room', reception: 'past reception', rear: 'the side corridor', quiet: 'the quiet room', lift: 'the lift', stairs: 'the stairs', entrance: 'the entrance'}[e.area];
  return area || `between ${place(from)} and ${place(to)}`;
}

/** When no route satisfies the needs, explain the clash and offer one-tap alternatives. */
export function explainConflict(b, start, end, prefs, now = Date.now()) {
  const hard = ['stepFree', 'avoidLift', 'avoidStairs'].filter(k => prefs[k]);
  const ns = nodeMap(b), dest = ns.get(end), s = ns.get(start);
  const label = Object.fromEntries(NEEDS.map(n => [n.key, n.label]));
  const options = [];
  for (const k of hard) {
    const p = {...prefs, [k]: false};
    const r = route(b, start, end, p, 'astar', now);
    if (r) options.push({type: 'drop', key: k, label: dropLabel(k, r), route: r});
  }
  // A same-floor alternative of the same category, if one exists.
  const cat = CATEGORIES.find(c => c.test(dest));
  if (cat) {
    for (const n of destinations(b, start)) {
      if (n.id === end || !cat.test(n) || n.floor === dest.floor) continue;
      if (route(b, start, n.id, prefs, 'astar', now)) { options.push({type: 'dest', id: n.id, label: `Go to ${n.name} instead (${floorName(b, n.floor)})`}); break; }
    }
  }
  const changeFloor = s.floor !== dest.floor;
  let text;
  if (changeFloor && prefs.stepFree && prefs.avoidLift) text = `${dest.name} is on the ${lowerFirst(floorName(b, dest.floor))}. The only step-free way up is the lift, so “Step-free” and “Avoid lifts” can’t both be met for this room.`;
  else if (changeFloor && prefs.avoidLift && prefs.avoidStairs) text = `${dest.name} is on the ${lowerFirst(floorName(b, dest.floor))}, and the only ways up are the lift and the stairs. With both avoided, there is no way to reach it.`;
  else if (hard.length) text = `None of the routes to ${place(dest)} match ${hard.map(k => '“' + label[k] + '”').join(' and ')} together.`;
  else text = `We couldn’t find a way from ${place(s)} to ${place(dest)} in this venue’s map. Please ask the venue for help.`;
  return {text, options, hard};
}
function dropLabel(k, r) {
  const lift = r.edges.some(e => e.kind === 'lift'), stairs = r.edges.some(e => e.kind === 'stairs');
  if (k === 'avoidLift') return 'Use the lift' + (lift ? '' : '');
  if (k === 'stepFree') return stairs ? 'Use the stairs (one flight)' : 'Allow steps';
  if (k === 'avoidStairs') return 'Use the stairs';
  return 'Turn off ' + k;
}

/** Compare two routes for a calm "what changed" announcement. */
export function routeChange(b, before, after) {
  if (!before || !after) return null;
  if (before.path.join() === after.path.join()) return 'same';
  const ns = nodeMap(b);
  const via = after.path.filter(id => !before.path.includes(id)).map(id => ns.get(id));
  const named = via.find(n => n.landmark) || via[0];
  return named ? `Route updated — now via ${named.landmark ? 'the ' + lowerFirst(named.landmark) : place(named)}.` : 'Route updated.';
}
