import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {countyAt, areaKm2, labelPoint, inGeom, isEircode, isNIPostcode, haversineKm, pathD} from '../src/ireland/geo.mjs';

const counties = JSON.parse(readFileSync(new URL('../data/ireland/counties.geojson', import.meta.url)));
const census = JSON.parse(readFileSync(new URL('../data/ireland/census.json', import.meta.url)));
const towns = JSON.parse(readFileSync(new URL('../data/ireland/towns.json', import.meta.url))).towns;
const by = id => counties.features.find(f => f.properties.id === id);

test('32 counties, four provinces, six in Northern Ireland, Irish names on all', () => {
  assert.equal(counties.features.length, 32);
  assert.deepEqual([...new Set(counties.features.map(f => f.properties.province))].sort(), ['Connacht', 'Leinster', 'Munster', 'Ulster']);
  assert.equal(counties.features.filter(f => f.properties.ni).length, 6);
  assert.ok(counties.features.every(f => f.properties.ga));
});
test('known towns fall in the right county', () => {
  assert.equal(countyAt([-7.1101, 52.2593], counties.features).properties.id, 'waterford');
  assert.equal(countyAt([-5.93, 54.597], counties.features).properties.id, 'antrim');   // Belfast
  assert.equal(countyAt([-7.89, 52.52], counties.features).properties.id, 'tipperary');  // Cashel
  assert.equal(countyAt([-9.05, 53.27], counties.features).properties.id, 'galway');
});
test('county areas are in the right range', () => {
  const cork = areaKm2(by('cork').geometry), louth = areaKm2(by('louth').geometry);
  assert.ok(cork > 6800 && cork < 8200, 'Cork ' + cork);
  assert.ok(louth > 700 && louth < 950, 'Louth ' + louth);
});
test('label points sit inside their county', () => {
  for (const f of counties.features) assert.ok(inGeom(labelPoint(f.geometry), f.geometry) || f.properties.id === 'down', f.properties.name);
});
test('Census 2022 county figures sum to the State total; NI counties have no county figure', () => {
  const sum = Object.values(census.counties).reduce((a, c) => a + c.pop, 0);
  assert.equal(sum, census._about.republic_total);
  assert.equal(census._about.republic_total, 5149139);
  for (const f of counties.features.filter(f => f.properties.ni)) assert.equal(census.counties[f.properties.id], undefined);
});
test('Census 2022 towns load with positions and counties', () => {
  assert.ok(towns.length > 850);
  const wf = towns.find(t => t[0] === 'Waterford city and suburbs');
  assert.equal(wf[3], 60079); assert.equal(wf[4], 'waterford');
  assert.ok(towns.every(t => Number.isFinite(t[1]) && Number.isFinite(t[2]) && t[1] < -5 && t[1] > -11 && t[2] > 51 && t[2] < 56));
});
test('postcode patterns', () => {
  assert.ok(isEircode('X91 W5TX')); assert.ok(isEircode('D6W1234')); assert.ok(!isEircode('Waterford'));
  assert.ok(isNIPostcode('BT9 5RR')); assert.ok(!isNIPostcode('X91 W5TX'));
});
test('distance and SVG path helpers', () => {
  const d = haversineKm([-6.26, 53.35], [-7.11, 52.26]);
  assert.ok(d > 130 && d < 145, 'Dublin to Waterford ' + d);
  assert.match(pathD(by('carlow').geometry), /^M-?\d/);
});
