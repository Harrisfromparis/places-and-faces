// Faces and Places — publish what a venue map records as open accessibility data.
// The envelope follows A11yJSON's PlaceInfo (https://a11yjson.org, MIT, by Sozialhelden e.V.):
// a GeoJSON-style object with `geometry` and `properties.accessibility`.
// Only A11yJSON fields confirmed against its published example are used:
//   accessibility.entrances[].isLevel, accessibility.restrooms[].isAccessibleWithWheelchair.
// The export never sets A11yJSON's wheelchair flags (accessibleWith / partiallyAccessibleWith):
// a step-free route says nothing about door widths, gradients or turning space, so that claim
// needs an on-site audit and agreed criteria. Step-free reach is reported as a plain count instead.
// Everything A11yJSON does not cover in that example (sound, light, quiet room, seating, route counts)
// sits under `properties.facesAndPlaces`, so other A11yJSON readers can ignore it safely.
import {route} from './core.mjs';
import {destinations, nodeMap, venueName} from './plan-guide.mjs';

export const FORMAT = {name: 'Faces and Places open venue data', version: '0.1-draft', basedOn: 'A11yJSON PlaceInfo'};
const max = a => a.length ? Math.max(...a) : null;
const avg = a => a.length ? Math.round(a.reduce((s, v) => s + v, 0) / a.length * 10) / 10 : null;

/** Facts the engine can work out from the venue's own map. Nothing here is a judgement or an award. */
export function venueFacts(b, now = Date.now()) {
  const start = b.entranceId || 'entry', ns = nodeMap(b), dests = destinations(b, start);
  const reach = dests.map(n => ({id: n.id, name: n.name, any: !!route(b, start, n.id, {}, 'astar', now), stepFree: !!route(b, start, n.id, {stepFree: true}, 'astar', now)}));
  const entryEdges = b.edges.filter(e => e.a === start || e.b === start);
  const noise = b.edges.map(e => e.noise).filter(v => v != null), light = b.edges.map(e => e.light).filter(v => v != null);
  return {
    destinations: reach.length,
    reachable: reach.filter(x => x.any).length,
    stepFree: reach.filter(x => x.stepFree).length,
    notStepFree: reach.filter(x => x.any && !x.stepFree).map(x => x.name),
    entrance: entryEdges.length ? {
      stepFree: entryEdges.some(e => e.stepFree === true),
      level: entryEdges.some(e => e.stepFree === true && e.kind !== 'ramp' && !e.gradient),
      ramp: entryEdges.some(e => e.kind === 'ramp'),
      gradientPercent: max(entryEdges.filter(e => e.kind === 'ramp' && Number.isFinite(e.gradient)).map(e => e.gradient))
    } : null,
    accessibleToilets: b.nodes.filter(n => /accessible toilet/i.test(n.name)).length,
    quietRooms: b.nodes.filter(n => /quiet/i.test(n.name)).length,
    seating: b.edges.some(e => e.seating) || b.nodes.some(n => /seat/i.test(n.name)),
    lift: b.edges.some(e => e.kind === 'lift'),
    floors: b.floors.length,
    checkpoints: b.nodes.length,
    photos: b.nodes.filter(n => n.photo).length,
    sound: {scale: '0 (very quiet) to 5 (very loud)', loudest: max(noise), average: avg(noise), recorded: noise.length, of: b.edges.length},
    light: {scale: '0 (dim) to 5 (glaring)', brightest: max(light), average: avg(light), recorded: light.length, of: b.edges.length},
    hasEntrancePosition: Number.isFinite(ns.get(start)?.lat) && Number.isFinite(ns.get(start)?.lon)
  };
}

/** One venue as an A11yJSON-style PlaceInfo. `place` is a directory entry; `b` is its building map (optional). */
export function toPlaceInfo(place, b, {now = Date.now(), generated = new Date(now).toISOString()} = {}) {
  const illustrative = /illustrative|not surveyed|demo/i.test(`${place.name} ${b?.name || ''} ${place.address || ''}`);
  const out = {
    geometry: {type: 'Point', coordinates: [place.lon, place.lat]},
    properties: {
      name: b ? venueName(b) : place.name.replace(/\s+[—-]\s+illustrative.*$/i, ''),
      category: place.category || 'undefined',
      address: place.address ? {text: place.address} : undefined,
      accessibility: {},
      facesAndPlaces: {format: FORMAT, generated, illustrative, surveyed: !illustrative && place.surveyed === true, declared: place.accessibility || {}}
    }
  };
  if (place.website) out.properties.placeWebsiteUrl = place.website;
  if (place.planner) out.properties.infoPageUrl = place.planner;
  if (!b) return out;
  const f = venueFacts(b, now), acc = out.properties.accessibility;
  if (f.entrance) acc.entrances = [{isLevel: f.entrance.level}];
  if (f.accessibleToilets) acc.restrooms = Array.from({length: f.accessibleToilets}, () => ({isAccessibleWithWheelchair: true}));
  out.properties.facesAndPlaces.facts = f;
  return out;
}

/** The whole directory as one downloadable collection. `buildings` maps a place's buildingId to its map. */
export function toCollection(places, buildings = {}, opts = {}) {
  const now = opts.now ?? Date.now();
  return {
    type: 'FeatureCollection',
    format: FORMAT,
    generated: new Date(now).toISOString(),
    licence: 'Venue observations published by Faces and Places. Observations can change; check with the venue on the day.',
    features: places.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon)).map(p => {
      // One unreadable venue map must not stop the whole download: that place is exported without computed facts.
      let info;
      try { info = toPlaceInfo(p, buildings[p.buildingId || p.id], {now}); }
      catch { info = toPlaceInfo(p, undefined, {now}); info.properties.facesAndPlaces.mapUnreadable = true; }
      return {type: 'Feature', ...info};
    })
  };
}
