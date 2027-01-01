import { overpass } from './http.ts';
import { angleDiff, bearing, distance, move, toSegment } from '../core/geo.ts';
import { limitFromTags, type SpeedLimit } from '../core/speed.ts';
import type { LatLon } from '../core/types.ts';

type Way = { id: number; tags: Record<string, string>; points: LatLon[] };

export type RoadMatch = { wayId: number; limit: SpeedLimit | null; ref: string };

const ROADS = '^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service)(_link)?$';

/** Cache des routes autour de la position : une requête couvre environ un kilomètre. */
export class RoadCache {
  private ways: Way[] = [];
  private center: LatLon | null = null;
  private radius = 0;
  private lastFetch = 0;
  private loading = false;
  private lastWay = 0;

  /** Recharge en tâche de fond quand on approche du bord de la zone connue. */
  async refresh(pos: LatLon, heading: number | null, speedKmh: number): Promise<void> {
    const fast = speedKmh > 60 && heading !== null;
    if (this.loading || Date.now() - this.lastFetch < 10000) return;
    if (this.center && distance(pos, this.center) < this.radius * 0.6) return;
    this.loading = true;
    this.lastFetch = Date.now();
    const radius = fast ? 1200 : 500;
    const center = fast ? move(pos, heading!, 800) : pos;
    try {
      const elements = await overpass(
        `way(around:${radius},${center.lat.toFixed(5)},${center.lon.toFixed(5)})[highway~"${ROADS}"];out tags geom;`,
      );
      this.ways = elements
        .filter((e) => e.geometry)
        .map((e) => ({ id: e.id, tags: e.tags, points: e.geometry }));
      this.center = center;
      this.radius = radius;
    } finally {
      this.loading = false;
    }
  }

  /** Route sur laquelle on roule : la plus proche dont l'orientation suit notre cap. */
  match(pos: LatLon, heading: number | null): RoadMatch | null {
    let best: { score: number; way: Way; forward: boolean } | null = null;
    for (const way of this.ways) {
      for (let i = 0; i < way.points.length - 1; i++) {
        const a = way.points[i];
        const b = way.points[i + 1];
        const { d } = toSegment(pos, a, b);
        if (d > 30) continue;
        let forward = true;
        let turn = 0;
        if (heading !== null) {
          const diff = angleDiff(heading, bearing(a, b));
          forward = diff <= 90;
          turn = Math.min(diff, 180 - diff);
          if (turn > 45) continue;
        }
        // Léger avantage à la voie précédente pour éviter de sauter entre routes parallèles.
        const score = d + turn / 5 - (way.id === this.lastWay ? 8 : 0);
        if (!best || score < best.score) best = { score, way, forward };
      }
    }
    if (!best) return null;
    this.lastWay = best.way.id;
    return { wayId: best.way.id, limit: limitFromTags(best.way.tags, best.forward), ref: best.way.tags.ref ?? '' };
  }
}
