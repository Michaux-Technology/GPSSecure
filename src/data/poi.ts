import { overpass } from './http.ts';
import { distance, type Path } from '../core/geo.ts';
import type { LatLon, Place } from '../core/types.ts';

export type Poi = Place & { distanceM: number };

/**
 * Restaurants autour de la position, ou à moins de 500 m de l'itinéraire
 * sur les 60 prochains kilomètres (path fourni).
 */
export async function findRestaurants(pos: LatLon, path: Path | null): Promise<Poi[]> {
  const from = path ? path.project(pos).along : 0;
  let area: string;
  if (path) {
    const line: string[] = [];
    for (let d = from; d <= Math.min(path.length, from + 60000); d += 800) {
      const p = path.pointAt(d);
      line.push(`${p.lat.toFixed(4)},${p.lon.toFixed(4)}`);
    }
    area = `around:500,${line.join(',')}`;
  } else {
    area = `around:5000,${pos.lat.toFixed(5)},${pos.lon.toFixed(5)}`;
  }
  const elements = await overpass(`nwr(${area})[amenity~"^(restaurant|fast_food)$"][name];out center tags;`);
  return elements
    .map((e): Poi => {
      const t = e.tags;
      const at = { lat: e.lat ?? e.center.lat, lon: e.lon ?? e.center.lon };
      return {
        name: t.name,
        detail: [
          t.amenity === 'fast_food' ? 'Restauration rapide' : 'Restaurant',
          t.cuisine?.replace(/;/g, ', ').replace(/_/g, ' '),
          [t['addr:street'], t['addr:city']].filter(Boolean).join(', '),
        ].filter(Boolean).join(' · '),
        pos: at,
        distanceM: path ? path.project(at).along - from : distance(pos, at),
      };
    })
    .filter((p) => p.distanceM > 0)
    .sort((a, b) => a.distanceM - b.distanceM)
    .slice(0, 80);
}
