import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {route, validate} from '../src/core.mjs';
import {buildSteps, expectations} from '../src/plan-guide.mjs';
import {detectPostcode, formatPostcode, photonUrl, nominatimUrl, fromPhoton, fromNominatim, precision, precisionWords, geocode} from '../src/lookup.mjs';
import {buildScript, scriptToText, scriptToUtterances, listeningSeconds, forSpeech, pickVoice} from '../src/audio-guide.mjs';
import {venueFacts, toPlaceInfo, toCollection} from '../src/open-data.mjs';

const b = validate(JSON.parse(readFileSync(new URL('../data/demo.json', import.meta.url))));
const places = JSON.parse(readFileSync(new URL('../data/places.json', import.meta.url)));
const NOW = Date.UTC(2026, 11, 28, 10);
const start = b.entranceId || 'entry';
const upstairs = b.nodes.find(n => /consultation 4/i.test(n.name)).id;

// ───────── lookup
test('postcodes are recognised by country, and ordinary text is not', () => {
  assert.deepEqual(detectPostcode('X91 PK31').map(p => p.cc), ['IE']);
  assert.deepEqual(detectPostcode('d6w xy00').map(p => p.cc), ['IE']);
  assert.deepEqual(detectPostcode('BT7 1NN').map(p => p.cc), ['GB']);
  assert.deepEqual(detectPostcode('SW1A 1AA').map(p => p.cc), ['GB']);
  assert.deepEqual(detectPostcode('K1A 0B1').map(p => p.cc), ['CA']);
  assert.deepEqual(detectPostcode('1012 AB').map(p => p.cc), ['NL']);
  assert.ok(detectPostcode('90210').some(p => p.cc === 'US'));
  assert.ok(detectPostcode('75001').some(p => p.cc === 'FR'));
  assert.ok(detectPostcode('2000').some(p => p.cc === 'AU'));
  assert.deepEqual(detectPostcode('Waterford'), []);
  assert.deepEqual(detectPostcode(''), []);
});
test('postcodes are tidied for display and search', () => {
  assert.equal(formatPostcode('x91pk31'), 'X91 PK31');
  assert.equal(formatPostcode('sw1a1aa'), 'SW1A 1AA');
  assert.equal(formatPostcode(' bt71nn '), 'BT7 1NN');
  assert.equal(formatPostcode('90210'), '90210');
});
test('search addresses carry no personal data and only supported options', () => {
  const p = new URL(photonUrl('Garter Lane, Waterford', {lang: 'ga', near: {lat: 52.26, lon: -7.11}}));
  assert.equal(p.origin + p.pathname, 'https://photon.komoot.io/api/');
  assert.equal(p.searchParams.get('lang'), null, 'Photon only accepts en, de and fr');
  assert.equal(p.searchParams.get('lat'), '52.26');
  assert.equal(new URL(photonUrl('Paris', {lang: 'fr-FR'})).searchParams.get('lang'), 'fr');
  const n = new URL(nominatimUrl('X91 PK31', {countryCodes: ['IE']}));
  assert.equal(n.searchParams.get('format'), 'jsonv2');
  assert.equal(n.searchParams.get('countrycodes'), 'ie');
});
const photonSample = {features: [{geometry: {coordinates: [-7.1119, 52.2606]}, properties: {name: 'Garter Lane Arts Centre', street: "O'Connell Street", housenumber: '22a', city: 'Waterford', postcode: 'X91 PK31', country: 'Ireland', countrycode: 'IE', osm_value: 'arts_centre'}}, {geometry: {}, properties: {name: 'broken'}}]};
const nominatimSample = [{lat: '48.8566', lon: '2.3522', name: 'Paris', type: 'administrative', display_name: 'Paris, France', address: {city: 'Paris', country: 'France', country_code: 'fr'}}];
test('both services are read into one shape, and broken entries are dropped', () => {
  const [r, ...rest] = fromPhoton(photonSample);
  assert.equal(rest.length, 0);
  assert.equal(r.label, 'Garter Lane Arts Centre');
  assert.equal(r.countryCode, 'IE');
  assert.match(r.sub, /22a O'Connell Street, Waterford, X91 PK31, Ireland/);
  const [n] = fromNominatim(nominatimSample);
  assert.deepEqual([n.label, n.lat, n.lon, n.countryCode], ['Paris', 48.8566, 2.3522, 'FR']);
});
test('an Eircode that only matches an area is described as an area, never as a doorstep', () => {
  const [exact] = fromPhoton(photonSample);
  assert.equal(precision('x91pk31', exact), 'exact');
  const area = {label: 'Waterford', sub: 'Ireland', postcode: ''};
  assert.equal(precision('X91 AC12', area), 'area');
  assert.match(precisionWords('X91 AC12', area), /does not hold the exact point for X91 AC12/);
  assert.equal(precision('Garter Lane', exact), 'place');
});
const ok = body => ({ok: true, json: async () => body});
test('geocode uses Photon, falls back to Nominatim, and never throws', async () => {
  const calls = [];
  const viaPhoton = await geocode('Garter Lane Waterford', {gap: 0, fetcher: async u => { calls.push(u); return ok(photonSample); }});
  assert.equal(viaPhoton.source, 'photon'); assert.equal(viaPhoton.results.length, 1); assert.equal(calls.length, 1);
  const viaNominatim = await geocode('Paris', {gap: 0, fetcher: async u => u.includes('photon') ? {ok: false, status: 503} : ok(nominatimSample)});
  assert.equal(viaNominatim.source, 'nominatim'); assert.equal(viaNominatim.results[0].label, 'Paris');
  const offline = await geocode('Paris', {gap: 0, fetcher: async () => { throw new TypeError('network'); }});
  assert.deepEqual(offline.results, []); assert.match(offline.error, /can’t be reached/);
  const none = await geocode('zzzzzz', {gap: 0, fetcher: async u => ok(u.includes('photon') ? {features: []} : [])});
  assert.match(none.error, /No address matched/);
  assert.match((await geocode('ab', {gap: 0})).error, /three characters/);
});
test('one unambiguous postcode narrows the fallback search to its country', async () => {
  let seen = '';
  await geocode('x91pk31', {gap: 0, fetcher: async u => { if (u.includes('nominatim')) seen = u; return ok(u.includes('photon') ? {features: []} : []); }});
  const u = new URL(seen);
  assert.equal(u.searchParams.get('q'), 'X91 PK31'); assert.equal(u.searchParams.get('countrycodes'), 'ie');
});

test('fallback requests are spaced one behind another, even when searches overlap', async () => {
  const sent = [];
  const fetcher = async u => { if (u.includes('nominatim')) sent.push(Date.now()); return ok(u.includes('photon') ? {features: []} : nominatimSample); };
  await Promise.all([geocode('Paris', {gap: 120, fetcher}), geocode('Lyon', {gap: 120, fetcher}), geocode('Nice', {gap: 120, fetcher})]);
  assert.equal(sent.length, 3);
  assert.ok(sent[1] - sent[0] >= 110 && sent[2] - sent[1] >= 110, String(sent.map(t => t - sent[0])));
});
test('one unreadable venue map does not stop the export', () => {
  const c = toCollection([places[0], {...places[0], id: 'x', buildingId: 'x', name: 'Other'}], {[places[0].buildingId]: b, x: {not: 'a map'}}, {now: NOW});
  assert.equal(c.features.length, 2);
  assert.equal(c.features[1].properties.facesAndPlaces.mapUnreadable, true);
  assert.equal(c.features[1].properties.facesAndPlaces.facts, undefined);
  assert.ok(c.features[0].properties.facesAndPlaces.facts);
});

// ───────── whole-visit guide
const r = route(b, start, upstairs, {stepFree: true}, 'astar', NOW);
const steps = buildSteps(b, r, {now: NOW});
const script = buildScript(b, r, {steps, now: NOW, needs: ['Step-free']});
test('the guide says the same things as the planner, in order', () => {
  assert.ok(r, 'a step-free route upstairs exists in the demo building');
  assert.deepEqual(script.sections.map(s => s.id).slice(0, 3), ['intro', 'expect', 'start']);
  assert.equal(script.sections.at(-1).id, 'end');
  assert.equal(script.sections.filter(s => /^step\d+$/.test(s.id)).length, steps.length - 1);
  for (const st of steps.slice(1)) assert.ok(script.sections.some(s => s.text.includes(st.title)), st.title);
  for (const x of expectations(b, r, NOW)) assert.ok(script.sections[1].text.includes(x.text.replace(/\s+/g, ' ')), x.text);
  assert.match(script.sections[0].text, /Consultation 4 at Harbour GP Practice/);
  assert.match(script.sections[0].text, /chosen for: step-free/);
  assert.match(script.title, /\(sample venue\)$/);
  assert.match(script.sections[0].text, /sample venue for illustration\. It is not a real building and has not been surveyed/);
  assert.match(scriptToText(script), /has not been surveyed/);
  const real = buildScript({...b, name: 'Garter Lane Arts Centre'}, r, {steps, now: NOW});
  assert.doesNotMatch(real.title + real.sections[0].text, /sample/);
});
test('the guide can be saved as text and spoken section by section', () => {
  const text = scriptToText(script);
  assert.ok(text.startsWith(script.title + '\n'));
  assert.match(text, /Step 1 of \d+\n/);
  assert.match(text, /check with the venue on the day/);
  const u = scriptToUtterances(script);
  assert.equal(u.length, script.sections.length);
  assert.ok(u.every(x => x.text.length < 600), 'each utterance stays short enough for a speech engine');
  assert.ok(u.every(x => !/ [—–] /.test(x.text)));
  assert.ok(listeningSeconds(script) > 20 && listeningSeconds(script) < 300);
});
test('text is made speakable', () => {
  assert.equal(forSpeech('Quiet all the way — sound stays low. About 10 m, a 5% slope.'), 'Quiet all the way, sound stays low. About 10 metres, a 5 percent slope.');
});
test('voices: exact language first, then Irish or British English, then the same language', () => {
  const vs = [{lang: 'en-US', name: 'a'}, {lang: 'en_GB', name: 'b'}, {lang: 'fr-FR', name: 'c'}, {lang: 'ga-IE', name: 'd'}];
  assert.equal(pickVoice(vs, 'en-IE').name, 'b');
  assert.equal(pickVoice(vs, 'fr').name, 'c');
  assert.equal(pickVoice(vs, 'ga').name, 'd');
  assert.equal(pickVoice(vs, 'pl'), null);
  assert.equal(pickVoice([], 'en-IE'), null);
});

// ───────── open data
test('facts come from the venue map and count what is really there', () => {
  const f = venueFacts(b, NOW);
  assert.ok(f.destinations > 5);
  assert.equal(f.reachable, f.destinations);
  assert.ok(f.stepFree <= f.destinations);
  assert.equal(f.entrance.ramp, true);
  assert.equal(f.entrance.level, false, 'an entrance reached by a ramp is not reported as level');
  assert.equal(f.accessibleToilets, 1);
  assert.equal(f.quietRooms, 1);
  assert.equal(f.lift, true);
  assert.equal(f.floors, 2);
  assert.ok(f.sound.loudest >= f.sound.average);
});
test('a venue exports as an A11yJSON-style place, and a demo is always labelled as one', () => {
  const p = toPlaceInfo(places[0], b, {now: NOW});
  assert.deepEqual(p.geometry, {type: 'Point', coordinates: [places[0].lon, places[0].lat]});
  assert.equal(p.properties.name, 'Harbour GP Practice');
  assert.equal(p.properties.category, 'healthcare');
  assert.deepEqual(p.properties.accessibility.entrances, [{isLevel: false}]);
  assert.deepEqual(p.properties.accessibility.restrooms, [{isAccessibleWithWheelchair: true}]);
  const a = p.properties.accessibility;
  assert.equal(a.accessibleWith, undefined, 'step-free reach alone never becomes a wheelchair claim');
  assert.equal(a.partiallyAccessibleWith, undefined);
  assert.ok(p.properties.facesAndPlaces.facts.stepFree > 0);
  assert.equal(p.properties.facesAndPlaces.illustrative, true);
  assert.equal(p.properties.facesAndPlaces.surveyed, false);
  assert.doesNotThrow(() => JSON.stringify(p));
});
test('a place with no building map exports without invented accessibility claims', () => {
  const p = toPlaceInfo({name: 'Somewhere', lat: 53.3, lon: -6.2, category: 'library'}, undefined, {now: NOW});
  assert.deepEqual(p.properties.accessibility, {});
  assert.equal(p.properties.facesAndPlaces.facts, undefined);
  const c = toCollection([...places, {name: 'No position'}], {[places[0].buildingId]: b}, {now: NOW});
  assert.equal(c.type, 'FeatureCollection'); assert.equal(c.features.length, 1); assert.equal(c.features[0].type, 'Feature');
});
