// Vérifie les services en ligne avec le même code que l'application.
import { search } from '../src/data/geocode.ts';
import { roadRoute, trainRoutes } from '../src/data/routing.ts';
import { RoadCache } from '../src/data/speedLimits.ts';
import { findStations } from '../src/data/fuel.ts';
import { autobahnIncidents, bisonFuteIncidents } from '../src/data/traffic.ts';

const sb = { lat: 49.2354, lon: 6.9965 };
const metz = { lat: 49.1193, lon: 6.1757 };
const sarreguemines = { lat: 49.11, lon: 7.07 };

async function check(name: string, job: () => Promise<string>) {
  try {
    console.log('OK ', name, '-', await job());
  } catch (e) {
    console.log('KO ', name, '-', (e as Error).message);
  }
}

await check('recherche', async () => (await search('Globus Güdingen', sb)).map((p) => p.name).slice(0, 3).join(' | '));
await check('voiture', async () => (await roadRoute('car', sb, metz, { avoidTolls: true })).summary);
await check('piéton', async () => (await roadRoute('walk', sb, { lat: 49.241, lon: 6.991 })).summary);
await check('train', async () => (await trainRoutes(sb, metz)).map((r) => r.summary).slice(0, 2).join(' / '));
await check('limite de vitesse', async () => {
  const cache = new RoadCache();
  await cache.refresh(sb, null, 0);
  return JSON.stringify(cache.match(sb, null));
});
await check('carburants FR', async () => {
  const r = await findStations('diesel', sarreguemines, 15, '');
  return `${r.stations.length} stations ; ` + r.stations.slice(0, 5).map((s) => `${s.name} ${s.price}`).join(', ');
});
await check('bornes électriques', async () => `${(await findStations('electric', sb, 3, '')).stations.length} bornes`);
await check('Autobahn A6', async () => `${(await autobahnIncidents('A6')).length} événements`);
await check('Bison Futé', async () => {
  const list = await bisonFuteIncidents();
  const n = (t: string) => list.filter((i) => i.type === t).length;
  return `${list.length} (${n('accident')} accidents, ${n('closure')} fermetures, ${n('roadworks')} travaux)`;
});
