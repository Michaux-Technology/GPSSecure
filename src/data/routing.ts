import { getJson, HttpError } from './http.ts';
import { decodePolyline, distance } from '../core/geo.ts';
import type { LatLon, Maneuver, Route, Step } from '../core/types.ts';

export const formatDistance = (m: number) =>
  m >= 10000 ? `${Math.round(m / 1000)} km` : m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m / 10) * 10} m`;

export const formatDuration = (s: number) => {
  const min = Math.round(s / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
};

const clock = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** Traduit les refus du serveur d'itinéraires en messages compréhensibles. */
export function routeError(error: unknown, mode: 'car' | 'walk'): unknown {
  if (!(error instanceof HttpError)) return error;
  if (error.code === 154) {
    return new Error(
      mode === 'walk'
        ? 'Destination trop loin pour y aller à pied (100 km maximum). Choisissez Voiture ou Train.'
        : 'Destination trop éloignée.',
    );
  }
  if (error.code === 171) return new Error('Aucune route près de ce point. Touchez plus près d’une rue.');
  if (error.code === 442) return new Error('Aucun chemin ne mène à ce point. Choisissez un point voisin.');
  return error;
}

export type RoadOptions = {
  stops?: LatLon[];
  avoidTolls?: boolean;
  avoidHighways?: boolean;
  /** Gabarit à respecter (hauteurs, largeurs, longueurs et poids limités). */
  vehicle?: { truck: boolean; height: number; width: number; length: number; weight: number };
  exclude?: LatLon[];
  heading?: number | null;
  /** Demander aussi d’autres itinéraires (sans étape uniquement). */
  alternatives?: boolean;
};

/** Itinéraires voiture ou piéton (Valhalla, serveur FOSSGIS), le conseillé en premier. */
export async function roadRoutes(mode: 'car' | 'walk', from: LatLon, to: LatLon, options: RoadOptions = {}): Promise<Route[]> {
  const costing = mode === 'walk' ? 'pedestrian' : options.vehicle?.truck ? 'truck' : 'auto';
  const carOptions: Record<string, number> = {};
  if (options.avoidTolls) carOptions.use_tolls = 0;
  if (options.avoidHighways) carOptions.use_highways = 0;
  if (options.vehicle) {
    const { height, width, length, weight } = options.vehicle;
    Object.assign(carOptions, { height, width, length, weight });
  }
  const stops = options.stops ?? [];
  const body = {
    locations: [
      { lat: from.lat, lon: from.lon, ...(options.heading != null ? { heading: Math.round(options.heading) } : {}) },
      ...stops.map((p) => ({ lat: p.lat, lon: p.lon, type: 'break' })),
      { lat: to.lat, lon: to.lon },
    ],
    costing,
    costing_options: mode === 'car' ? { [costing]: carOptions } : undefined,
    exclude_locations: options.exclude?.map((p) => ({ lat: p.lat, lon: p.lon })),
    language: 'fr-FR',
    units: 'kilometers',
    alternates: options.alternatives && !stops.length ? 2 : undefined,
  };
  const call = () => getJson('https://valhalla1.openstreetmap.de/route?json=' + encodeURIComponent(JSON.stringify(body)));
  let data;
  try {
    data = await call();
  } catch (e) {
    // Point isolé (parking, zone fermée) : on accepte d'arriver sur une rue voisine, à 80 m au plus.
    // Jamais pendant un contournement : l'arrivée pourrait se retrouver du mauvais côté du barrage.
    if (!(e instanceof HttpError) || (e.code !== 171 && e.code !== 442) || options.exclude) throw routeError(e, mode);
    Object.assign(body.locations[body.locations.length - 1], { radius: 80, minimum_reachability: 200 });
    data = await call().catch((again) => {
      throw routeError(again, mode);
    });
  }

  return [data.trip, ...(data.alternates ?? []).map((a: any) => a.trip)].map((trip) => toRoute(trip, mode));
}

/** Le meilleur itinéraire seulement. */
export const roadRoute = async (mode: 'car' | 'walk', from: LatLon, to: LatLon, options: RoadOptions = {}) =>
  (await roadRoutes(mode, from, to, options))[0];

/** Les grands axes empruntés et la longueur à péage, pour comparer deux itinéraires. */
export function describe(trip: any): string {
  const roads = new Map<string, number>();
  let tollKm = 0;
  for (const m of trip.legs.flatMap((l: any) => l.maneuvers)) {
    if (m.toll) tollKm += m.length;
    const road = m.street_names?.find((n: string) => /^[ABN] ?\d+$/.test(n));
    if (road) roads.set(road, (roads.get(road) ?? 0) + m.length);
  }
  const { length, time, has_toll } = trip.summary;
  // Seuls les axes qui comptent (un dixième du trajet), dans l'ordre où on les prend.
  const main = [...roads].filter(([, km]) => km >= length / 10).map(([name]) => name);
  const toll = has_toll ? (tollKm >= 1 ? ` · péage ${Math.round(tollKm)} km` : ' · péage') : '';
  return `${formatDuration(time)} · ${formatDistance(length * 1000)}${toll}${main.length ? `\nvia ${main.join(', ')}` : ''}`;
}

function toRoute(trip: any, mode: 'car' | 'walk'): Route {
  const points: LatLon[] = [];
  const maneuvers: Maneuver[] = [];
  const steps: Step[] = [];
  const stopIndexes: number[] = [];
  trip.legs.forEach((leg: any, i: number) => {
    const shape = decodePolyline(leg.shape, 6);
    // Le premier point d'un tronçon répète le dernier du précédent.
    const offset = i === 0 ? 0 : points.length - 1;
    points.push(...(i === 0 ? shape : shape.slice(1)));
    const last = i === trip.legs.length - 1;
    for (const m of leg.maneuvers) {
      // Types 4 à 6 : arrivée. Avant la destination finale, c'est une étape.
      const instruction = !last && m.type >= 4 && m.type <= 6 ? `Étape ${i + 1} atteinte.` : m.instruction;
      maneuvers.push({ instruction, shapeIndex: offset + m.begin_shape_index, roadNames: m.street_names ?? [] });
      steps.push({ title: instruction, detail: m.length > 0 ? formatDistance(m.length * 1000) : '' });
    }
    if (!last) stopIndexes.push(points.length - 1);
  });

  const summary = trip.summary;
  const distanceM = summary.length * 1000;
  return {
    mode,
    points,
    maneuvers,
    distanceM,
    durationS: summary.time,
    summary: describe(trip),
    steps,
    stopIndexes,
    hasToll: !!summary.has_toll,
    hasHighway: !!summary.has_highway,
  };
}

/** Itinéraires en train (Transitous, horaires réels France et Allemagne). */
export async function trainRoutes(from: LatLon, to: LatLon): Promise<Route[]> {
  const data = await getJson(
    `https://api.transitous.org/api/v5/plan?fromPlace=${from.lat},${from.lon}&toPlace=${to.lat},${to.lon}` +
      `&transitModes=RAIL,TRAM,SUBWAY&numItineraries=5&language=fr&maxPreTransitTime=1800&maxPostTransitTime=1800`,
  );
  return (data.itineraries ?? []).map((it: any): Route => {
    const points: LatLon[] = [];
    const maneuvers: Maneuver[] = [];
    const steps: Step[] = [];
    let distanceM = 0;
    const lines: string[] = [];
    for (const leg of it.legs) {
      const shape = decodePolyline(leg.legGeometry.points, leg.legGeometry.precision);
      const to = leg.to.name === 'END' ? 'la destination' : leg.to.name;
      const origin = leg.from.name === 'START' ? 'votre position' : leg.from.name;
      const line = leg.displayName ?? leg.routeShortName ?? 'Train';
      let title: string;
      let detail: string;
      if (leg.mode === 'WALK') {
        title = `Marcher jusqu'à ${to}`;
        detail = `${clock(leg.startTime)} – ${clock(leg.endTime)}`;
      } else {
        lines.push(line);
        const track = leg.from.track ? `, voie ${leg.from.track}` : '';
        const delay = Math.round((Date.parse(leg.startTime) - Date.parse(leg.scheduledStartTime ?? leg.startTime)) / 60000);
        title = `${line} direction ${leg.headsign || to}`;
        detail =
          `${clock(leg.startTime)} ${origin}${track}${delay > 0 ? ` (retard ${delay} min)` : ''}` +
          `\n${clock(leg.endTime)} ${to}${leg.cancelled ? '\nSUPPRIMÉ' : ''}`;
      }
      maneuvers.push({ instruction: title, shapeIndex: points.length, roadNames: [] });
      steps.push({ title, detail });
      for (let i = 1; i < shape.length; i++) distanceM += distance(shape[i - 1], shape[i]);
      points.push(...shape);
    }
    const changes = it.transfers > 0 ? `${it.transfers} corresp.` : 'direct';
    return {
      mode: 'train',
      points,
      maneuvers,
      distanceM,
      durationS: it.duration,
      summary: `${clock(it.startTime)} → ${clock(it.endTime)} · ${formatDuration(it.duration)} · ${changes}` +
        (lines.length ? ` · ${lines.join(', ')}` : ''),
      steps,
      stopIndexes: [],
      hasToll: false,
      hasHighway: false,
    };
  });
}
