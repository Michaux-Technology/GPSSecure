import { overpass } from './http.ts';
import type { Camera } from '../core/zones.ts';
import type { LatLon } from '../core/types.ts';

/** Contrôles fixes en Allemagne (OpenStreetMap), limités au territoire allemand. */
export async function germanCameras(pos: LatLon, radiusM = 15000): Promise<Camera[]> {
  const elements = await overpass(
    'area["ISO3166-1"="DE"][admin_level=2]->.de;' +
      `node(around:${radiusM},${pos.lat.toFixed(5)},${pos.lon.toFixed(5)})[highway=speed_camera](area.de);out;`,
  );
  return elements.map((e) => ({ id: e.id, pos: { lat: e.lat, lon: e.lon } }));
}
