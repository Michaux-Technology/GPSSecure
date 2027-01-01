import type { LatLon } from './types.ts';

const R = 6371000;
const M_PER_DEG = (R * Math.PI) / 180;
const rad = (d: number) => (d * Math.PI) / 180;

export function distance(a: LatLon, b: LatLon): number {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearing(a: LatLon, b: LatLon): number {
  const x = (b.lon - a.lon) * Math.cos(rad((a.lat + b.lat) / 2));
  const y = b.lat - a.lat;
  return ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
}

/** Écart absolu entre deux caps, de 0 à 180 degrés. */
export function angleDiff(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

export function move(p: LatLon, bearingDeg: number, meters: number): LatLon {
  return {
    lat: p.lat + (meters * Math.cos(rad(bearingDeg))) / M_PER_DEG,
    lon: p.lon + (meters * Math.sin(rad(bearingDeg))) / (M_PER_DEG * Math.cos(rad(p.lat))),
  };
}

/** Distance de p au segment [a, b] et fraction (0..1) du point le plus proche. */
export function toSegment(p: LatLon, a: LatLon, b: LatLon): { d: number; t: number } {
  const k = Math.cos(rad(p.lat));
  const ax = (a.lon - p.lon) * k * M_PER_DEG;
  const ay = (a.lat - p.lat) * M_PER_DEG;
  const dx = (b.lon - a.lon) * k * M_PER_DEG;
  const dy = (b.lat - a.lat) * M_PER_DEG;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (-ax * dx - ay * dy) / len2));
  return { d: Math.hypot(ax + t * dx, ay + t * dy), t };
}

/** Décode une « encoded polyline » (précision 5, 6 ou 7). */
export function decodePolyline(s: string, precision: number): LatLon[] {
  const factor = 10 ** precision;
  const out: LatLon[] = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  // Arithmétique sans opérateurs 32 bits : à la précision 7 les valeurs débordent.
  const next = () => {
    let result = 0;
    let mult = 1;
    let b: number;
    do {
      b = s.charCodeAt(i++) - 63;
      result += (b % 32) * mult;
      mult *= 32;
    } while (b >= 32);
    return result % 2 ? -(result + 1) / 2 : result / 2;
  };
  while (i < s.length) {
    lat += next();
    lon += next();
    out.push({ lat: lat / factor, lon: lon / factor });
  }
  return out;
}

/** Position projetée sur un tracé : écart au tracé et distance parcourue depuis son début. */
export type Projection = { segment: number; offset: number; along: number };

export class Path {
  points: LatLon[];
  /** Distance cumulée jusqu'à chaque point. */
  cumulative: number[];

  constructor(points: LatLon[]) {
    this.points = points;
    this.cumulative = new Array(points.length).fill(0);
    for (let i = 1; i < points.length; i++) {
      this.cumulative[i] = this.cumulative[i - 1] + distance(points[i - 1], points[i]);
    }
  }

  get length(): number {
    return this.cumulative[this.points.length - 1] ?? 0;
  }

  project(p: LatLon, from = 0, to = this.points.length - 1): Projection {
    let best: Projection = { segment: 0, offset: Infinity, along: 0 };
    for (let i = Math.max(0, from); i < Math.min(this.points.length - 1, to); i++) {
      const { d, t } = toSegment(p, this.points[i], this.points[i + 1]);
      if (d < best.offset) {
        const along = this.cumulative[i] + t * (this.cumulative[i + 1] - this.cumulative[i]);
        best = { segment: i, offset: d, along };
      }
    }
    return best;
  }

  pointAt(along: number): LatLon {
    for (let i = 1; i < this.points.length; i++) {
      if (this.cumulative[i] >= along) {
        const seg = this.cumulative[i] - this.cumulative[i - 1];
        const t = seg === 0 ? 0 : Math.max(0, (along - this.cumulative[i - 1]) / seg);
        const a = this.points[i - 1];
        const b = this.points[i];
        return { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t };
      }
    }
    return this.points[this.points.length - 1];
  }
}
