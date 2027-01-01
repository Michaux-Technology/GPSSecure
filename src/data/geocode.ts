import { getJson } from './http.ts';
import type { LatLon, Place } from '../core/types.ts';

/** Recherche d'adresses et de lieux (Photon), limitée à la France et à l'Allemagne. */
export async function search(text: string, near: LatLon | null): Promise<Place[]> {
  const bias = near ? `&lat=${near.lat}&lon=${near.lon}` : '';
  const data = await getJson(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(text)}&limit=20&lang=fr${bias}`,
  );
  const places: Place[] = data.features
    .filter((f: any) => ['FR', 'DE'].includes(f.properties.countrycode))
    .map((f: any): Place => {
      const p = f.properties;
      const street = [p.housenumber, p.street].filter(Boolean).join(' ');
      return {
        name: p.name ?? (street || p.city || text),
        detail: [p.name ? street : '', [p.postcode, p.city].filter(Boolean).join(' '), p.country]
          .filter(Boolean)
          .join(', '),
        pos: { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] },
      };
    });
  // Photon renvoie souvent le même lieu sous plusieurs formes (ville, gare, contour...).
  return [...new Map(places.map((p) => [`${p.name}|${p.detail}`, p])).values()].slice(0, 8);
}
