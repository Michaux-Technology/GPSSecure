import { angleDiff, bearing, distance, type Path } from './geo.ts';
import type { LatLon } from './types.ts';

export type Camera = { id: number; pos: LatLon };

/** Longueur d'une zone de danger selon la route : ville 300 m, autoroute 4 km, sinon 2 km. */
export function zoneLength(limit: number | null, unlimited: boolean): number {
  if (unlimited || (limit !== null && limit >= 110)) return 4000;
  return limit !== null && limit <= 50 ? 300 : 2000;
}

/**
 * Point de contrôle devant nous à moins de `length` mètres.
 * Avec un itinéraire : sur le tracé. Sans : dans l'axe de la route (écart latéral faible).
 */
export function cameraAhead(
  cameras: Camera[], pos: LatLon, heading: number | null, path: Path | null, length: number,
): Camera | null {
  const here = path ? path.project(pos) : null;
  // Sorti de l'itinéraire : on revient à la détection par le cap.
  const onRoute = path !== null && here !== null && here.offset < 60;
  let best: { camera: Camera; d: number } | null = null;
  for (const camera of cameras) {
    let d = distance(pos, camera.pos);
    if (d > length * 1.5) continue;
    if (onRoute) {
      const p = path.project(camera.pos);
      if (p.offset > 30 || p.along < here.along) continue;
      d = p.along - here.along;
    } else {
      if (heading === null) continue;
      const angle = angleDiff(heading, bearing(pos, camera.pos));
      if (angle > 60 || d * Math.sin((angle * Math.PI) / 180) > 60) continue;
    }
    if (d <= length && (!best || d < best.d)) best = { camera, d };
  }
  return best?.camera ?? null;
}
