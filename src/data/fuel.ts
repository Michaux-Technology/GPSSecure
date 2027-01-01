import { getJson, overpass } from './http.ts';
import { distance } from '../core/geo.ts';
import type { Fuel, LatLon, Station } from '../core/types.ts';

const FR_FIELD: Partial<Record<Fuel, string>> = {
  diesel: 'gazole',
  e10: 'e10',
  e5: 'sp95',
  sp98: 'sp98',
  e85: 'e85',
  lpg: 'gplc',
};

const OSM_TAG: Record<string, string> = {
  diesel: 'fuel:diesel',
  e10: 'fuel:e10',
  e5: 'fuel:octane_95',
  sp98: 'fuel:octane_98',
  e85: 'fuel:e85',
  lpg: 'fuel:lpg',
};

export const inFrance = (p: LatLon) => p.lat > 41 && p.lat < 51.2 && p.lon > -5.3 && p.lon < 8.3;
export const inGermany = (p: LatLon) => p.lat > 47.2 && p.lat < 55.1 && p.lon > 5.8 && p.lon < 15.1;

const around = (pos: LatLon, radiusKm: number) =>
  `around:${Math.round(radiusKm * 1000)},${pos.lat.toFixed(5)},${pos.lon.toFixed(5)}`;

type OsmPoint = { id: number; pos: LatLon; tags: Record<string, string> };

async function osm(filter: string): Promise<OsmPoint[]> {
  const elements = await overpass(`nwr${filter};out center tags;`);
  return elements.map((e) => ({
    id: e.id,
    pos: { lat: e.lat ?? e.center.lat, lon: e.lon ?? e.center.lon },
    tags: e.tags ?? {},
  }));
}

const osmAddress = (t: Record<string, string>) =>
  [[t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), t['addr:city']].filter(Boolean).join(', ');

async function frenchStations(fuel: Fuel, pos: LatLon, radiusKm: number): Promise<Station[]> {
  const field = FR_FIELD[fuel]!;
  const where = `within_distance(geom, geom'POINT(${pos.lon} ${pos.lat})', ${radiusKm}km) and ${field}_prix is not null`;
  const [data, brands] = await Promise.all([
    getJson(
      'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records' +
        `?limit=100&order_by=${field}_prix&where=${encodeURIComponent(where)}`,
    ),
    // Le fichier officiel ne contient pas les enseignes : elles viennent d'OpenStreetMap.
    osm(`(${around(pos, radiusKm)})[amenity=fuel]`).catch(() => [] as OsmPoint[]),
  ]);
  const byRef = new Map<number, OsmPoint>();
  for (const b of brands) {
    const ref = Number(b.tags['ref:FR:prix-carburants']);
    if (ref) byRef.set(ref, b);
  }
  return data.results.map((r: any): Station => {
    const at = { lat: r.geom.lat, lon: r.geom.lon };
    const match = byRef.get(r.id) ?? brands.find((b) => distance(b.pos, at) < 80);
    const brand = match?.tags.brand ?? match?.tags.name ?? match?.tags.operator ?? '';
    return {
      id: `fr-${r.id}`,
      name: brand || `Station ${r.ville}`,
      brand,
      address: `${r.adresse}, ${r.cp} ${r.ville}`,
      pos: at,
      price: r[`${field}_prix`],
      updated: r[`${field}_maj`],
      open: null,
      distanceM: distance(pos, at),
    };
  });
}

async function germanStations(fuel: Fuel, pos: LatLon, radiusKm: number, key: string): Promise<Station[]> {
  const data = await getJson(
    `https://creativecommons.tankerkoenig.de/json/list.php?lat=${pos.lat}&lng=${pos.lon}` +
      `&rad=${Math.min(radiusKm, 25)}&sort=dist&type=all&apikey=${encodeURIComponent(key)}`,
  );
  if (!data.ok) throw new Error(`Tankerkönig : ${data.message}`);
  return data.stations
    .filter((s: any) => typeof s[fuel] === 'number')
    .map((s: any): Station => ({
      id: `de-${s.id}`,
      name: s.brand || s.name,
      brand: s.brand || s.name,
      address: `${s.street} ${s.houseNumber ?? ''}, ${s.postCode} ${s.place}`,
      pos: { lat: s.lat, lon: s.lng },
      price: s[fuel],
      updated: null,
      open: s.isOpen,
      distanceM: distance(pos, { lat: s.lat, lon: s.lng }),
    }));
}

/** Stations sans prix : bornes électriques, ou carburants non publiés dans le pays. */
async function osmStations(fuel: Fuel, pos: LatLon, radiusKm: number): Promise<Station[]> {
  const filter =
    fuel === 'electric'
      ? `(${around(pos, radiusKm)})[amenity=charging_station][access!=private]`
      : // Gazole et essence sont vendus presque partout : le filtre ne sert que pour E85 et GPL.
        `(${around(pos, radiusKm)})[amenity=fuel]` +
        (fuel === 'e85' || fuel === 'lpg' ? `["${OSM_TAG[fuel]}"=yes]` : '');
  return (await osm(filter)).map((e): Station => {
    const t = e.tags;
    const brand = t.brand ?? t.operator ?? t.network ?? '';
    const power = Object.entries(t).find(([k]) => k.endsWith(':output'))?.[1];
    return {
      id: `osm-${e.id}`,
      name: t.name ?? (brand || (fuel === 'electric' ? 'Borne de recharge' : 'Station-service')),
      brand,
      address: [osmAddress(t), power, t.charge].filter(Boolean).join(' · '),
      pos: e.pos,
      price: null,
      updated: null,
      open: null,
      distanceM: distance(pos, e.pos),
    };
  });
}

export type StationResult = { stations: Station[]; notes: string[] };

export async function findStations(fuel: Fuel, pos: LatLon, radiusKm: number, tankerKey: string): Promise<StationResult> {
  const notes: string[] = [];
  const jobs: Promise<Station[]>[] = [];
  if (fuel === 'electric') {
    jobs.push(osmStations(fuel, pos, radiusKm));
    notes.push('Tarifs de recharge non publiés en temps réel : bornes affichées sans prix.');
  } else {
    if (inFrance(pos)) jobs.push(frenchStations(fuel, pos, radiusKm));
    if (inGermany(pos)) {
      const priced = ['diesel', 'e10', 'e5'].includes(fuel);
      if (priced && tankerKey) jobs.push(germanStations(fuel, pos, radiusKm, tankerKey));
      else {
        notes.push(
          priced
            ? 'Allemagne : ajoutez votre clé Tankerkönig dans les réglages pour voir les prix.'
            : 'Allemagne : les prix de ce carburant ne sont pas publiés.',
        );
        jobs.push(
          osmStations(fuel, pos, radiusKm).then((list) => (inFrance(pos) ? list.filter((s) => !inFrance(s.pos)) : list)),
        );
      }
    }
  }
  const settled = await Promise.allSettled(jobs);
  const stations: Station[] = [];
  for (const r of settled) {
    if (r.status === 'fulfilled') stations.push(...r.value);
    else notes.push(String(r.reason?.message ?? r.reason));
  }
  // Près de la frontière, une même station peut venir de deux sources : on garde celle avec un prix.
  stations.sort((a, b) => (a.price === null ? 1 : 0) - (b.price === null ? 1 : 0));
  const unique = stations.filter(
    (s, i) => !(s.price === null && stations.slice(0, i).some((o) => o.price !== null && distance(o.pos, s.pos) < 80)),
  );
  return { stations: unique, notes };
}
