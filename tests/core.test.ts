import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodePolyline, Path } from '../src/core/geo.ts';
import { limitFromTags, parseLimit, SpeedMonitor, type SpeedOptions } from '../src/core/speed.ts';
import { cameraAhead, zoneLength } from '../src/core/zones.ts';
import { screenHeading, smoothHeading } from '../src/core/compass.ts';
import { parseCommand } from '../src/core/voice.ts';
import { isSupermarket } from '../src/core/brands.ts';

const on: SpeedOptions = { beep: true, alarm: true, tolerance: 3, alarmPercent: 10 };

test('un bip au dépassement, répété après 30 s', () => {
  const m = new SpeedMonitor();
  assert.equal(m.update(102, 100, 0, on), null);
  assert.equal(m.update(105, 100, 1000, on), 'beep');
  assert.equal(m.update(105, 100, 2000, on), null);
  assert.equal(m.update(105, 100, 31000, on), 'beep');
  assert.equal(m.update(99, 100, 32000, on), null);
  assert.equal(m.update(105, 100, 33000, on), 'beep');
});

test('grosse alarme au-dessus du pourcentage, désactivable', () => {
  const m = new SpeedMonitor();
  assert.equal(m.update(115, 100, 0, on), 'alarm');
  assert.equal(m.update(115, 100, 500, on), null);
  assert.equal(m.update(115, 100, 1300, on), 'alarm');
  assert.equal(new SpeedMonitor().update(115, 100, 0, { ...on, alarm: false }), 'beep');
  assert.equal(new SpeedMonitor().update(115, 100, 0, { ...on, alarm: false, beep: false }), null);
});

test('aucune alerte sans limite connue', () => {
  assert.equal(new SpeedMonitor().update(200, null, 0, on), null);
});

test('lecture des limites OpenStreetMap', () => {
  assert.equal(parseLimit('50')?.kmh, 50);
  assert.equal(parseLimit('none')?.unlimited, true);
  assert.equal(parseLimit('FR:rural')?.kmh, 80);
  assert.equal(parseLimit('signals'), null);
  const tags = { maxspeed: '70', 'maxspeed:backward': '50' };
  assert.equal(limitFromTags(tags, true)?.kmh, 70);
  assert.equal(limitFromTags(tags, false)?.kmh, 50);
});

test('décodage de polyline', () => {
  const p = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@', 5);
  assert.equal(p.length, 3);
  assert.ok(Math.abs(p[0].lat - 38.5) < 1e-6);
  assert.ok(Math.abs(p[2].lon + 126.453) < 1e-6);
});

test('projection sur un tracé', () => {
  const path = new Path([{ lat: 49, lon: 7 }, { lat: 49, lon: 7.01 }, { lat: 49.01, lon: 7.01 }]);
  const pr = path.project({ lat: 49.0001, lon: 7.005 });
  assert.equal(pr.segment, 0);
  assert.ok(Math.abs(pr.offset - 11.1) < 0.5);
  assert.ok(Math.abs(pr.along - path.cumulative[1] / 2) < 2);
});

test('stations de supermarché', () => {
  for (const n of ['Carrefour Market', 'Globus', 'Auchan', 'Super U']) assert.ok(isSupermarket(n), n);
  for (const n of ['TotalEnergies', 'Esso', 'Aral']) assert.ok(!isSupermarket(n), n);
});

test('longueur des zones de danger', () => {
  assert.equal(zoneLength(50, false), 300);
  assert.equal(zoneLength(100, false), 2000);
  assert.equal(zoneLength(null, false), 2000);
  assert.equal(zoneLength(130, false), 4000);
  assert.equal(zoneLength(null, true), 4000);
});

test('zone de danger seulement devant et dans l’axe', () => {
  const me = { lat: 49, lon: 7 };
  const cameras = [{ id: 1, pos: { lat: 49.002, lon: 7 } }]; // 222 m au nord
  assert.equal(cameraAhead(cameras, me, 0, null, 300)?.id, 1);
  assert.equal(cameraAhead(cameras, me, 180, null, 300), null);
  assert.equal(cameraAhead(cameras, me, 45, null, 300), null);
  assert.equal(cameraAhead(cameras, me, 0, null, 200), null);
  assert.equal(cameraAhead(cameras, me, null, null, 300), null);
});

test('zone de danger le long de l’itinéraire', () => {
  const path = new Path([{ lat: 49, lon: 7 }, { lat: 49, lon: 7.02 }, { lat: 49.01, lon: 7.02 }]);
  const afterTurn = [{ id: 2, pos: { lat: 49.005, lon: 7.02 } }];
  const offRoute = [{ id: 3, pos: { lat: 49.003, lon: 7.005 } }];
  assert.equal(cameraAhead(afterTurn, { lat: 49, lon: 7 }, 90, path, 2500)?.id, 2);
  assert.equal(cameraAhead(offRoute, { lat: 49, lon: 7 }, 90, path, 2500), null);
});

test('commandes vocales', () => {
  const dest = (text: string) => ({ kind: 'destination', text });
  assert.deepEqual(parseCommand('aller à Forbach'), dest('Forbach'));
  assert.deepEqual(parseCommand('Je voudrais aller à la gare de Metz.'), dest('la gare de Metz'));
  assert.deepEqual(parseCommand('emmène-moi chez Globus'), dest('Globus'));
  assert.deepEqual(parseCommand('direction Strasbourg'), dest('Strasbourg'));
  assert.deepEqual(parseCommand('Avignon'), dest('Avignon'));
  assert.deepEqual(parseCommand('Allonnes'), dest('Allonnes'));
  assert.deepEqual(parseCommand('passer par Sarreguemines'), { kind: 'stop', text: 'Sarreguemines' });
  assert.deepEqual(parseCommand('ajouter une étape à Metz'), { kind: 'stop', text: 'Metz' });
  assert.deepEqual(parseCommand('station-service'), { kind: 'stations' });
  assert.deepEqual(parseCommand('ajoute une station service'), { kind: 'stations' });
  assert.deepEqual(parseCommand('je cherche un restaurant'), { kind: 'restaurants' });
  assert.deepEqual(parseCommand('rue de la station'), dest('rue de la station'));
});

test('route barrée à la voix', () => {
  for (const p of ['route barrée', 'La rue est fermée.', 'déviation']) assert.deepEqual(parseCommand(p), { kind: 'blocked' }, p);
  assert.equal(parseCommand('rue de la Route Barrée').kind, 'destination');
});

test('boussole', () => {
  assert.equal(screenHeading(350, 90), 80);
  assert.equal(screenHeading(10, 270), 280);
  assert.equal(smoothHeading(null, 42), 42);
  assert.equal(smoothHeading(100, 102), 100);
  assert.equal(smoothHeading(350, 10), 0);
  assert.equal(smoothHeading(10, 350), 0);
});
