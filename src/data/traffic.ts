import { getJson, request } from './http.ts';
import { distance } from '../core/geo.ts';
import { inFrance } from './fuel.ts';
import type { Incident, IncidentType, LatLon } from '../core/types.ts';

/** Autoroutes allemandes : travaux, fermetures et alertes (accidents, bouchons). Sans clé. */
export async function autobahnIncidents(road: string): Promise<Incident[]> {
  const out: Incident[] = [];
  const services = [
    ['roadworks', 'roadworks'],
    ['closure', 'closure'],
    ['warning', 'other'],
  ] as const;
  await Promise.all(
    services.map(async ([service, type]) => {
      const data = await getJson(`https://verkehr.autobahn.de/o/autobahn/${road}/services/${service}`);
      for (const item of data[service] ?? []) {
        if (item.future) continue;
        const description: string = (item.description ?? []).filter(Boolean).join('\n');
        const kind: IncidentType = /unfall/i.test(description + item.title) ? 'accident' : type;
        out.push({
          id: item.identifier,
          type: kind,
          pos: { lat: Number(item.coordinate.lat), lon: Number(item.coordinate.long) },
          title: item.title,
          description,
        });
      }
    }),
  );
  return out;
}

const tag = (xml: string, name: string) => xml.match(new RegExp(`<(?:ns2:)?${name}[^>]*>([^<]*)<`))?.[1];

function datexType(record: string): IncidentType | null {
  const kind = record.match(/xsi:type="ns2:(\w+)"/)?.[1] ?? '';
  if (kind === 'Accident') return 'accident';
  if (kind === 'ConstructionWorks' || kind === 'MaintenanceWorks') return 'roadworks';
  if (kind === 'RoadOrCarriagewayOrLaneManagement') {
    const action = tag(record, 'roadOrCarriagewayOrLaneManagementType');
    if (action === 'roadClosed' || action === 'carriagewayClosures') return 'closure';
    return action === 'laneClosures' || action === 'contraflow' ? 'roadworks' : null;
  }
  return /Obstruction|AbnormalTraffic/.test(kind) ? 'other' : null;
}

export function parseBisonFute(xml: string, now = Date.now()): Incident[] {
  const out: Incident[] = [];
  for (const situation of xml.split('<ns2:situation ').slice(1)) {
    const record = situation.split('<ns2:situationRecord ')[1];
    if (!record) continue;
    const start = tag(record, 'overallStartTime');
    const end = tag(record, 'overallEndTime');
    if ((start && Date.parse(start) > now) || (end && Date.parse(end) < now)) continue;
    const lat = Number(tag(record, 'latitude'));
    const lon = Number(tag(record, 'longitude'));
    // Une situation regroupe plusieurs enregistrements : on retient le plus grave.
    const types = situation.split('<ns2:situationRecord ').slice(1).map(datexType);
    const type = (['accident', 'closure', 'roadworks', 'other'] as const).find((t) => types.includes(t));
    if (!type || !lat || !lon) continue;
    const comments = [...record.matchAll(/<ns2:value lang="fr">([^<]*)</g)].map((m) => m[1]);
    const road = comments.find((c) => /^(A|N|RN|D|RD)\s?\d+/.test(c));
    out.push({
      id: `fr-${situation.match(/id="([^"]+)"/)?.[1]}`,
      type,
      pos: { lat, lon },
      title: road ?? 'Route nationale',
      description: [...new Set(comments)].slice(0, 4).join('\n'),
    });
  }
  return out;
}

let bison: { at: number; list: Incident[] } | null = null;

/** Routes nationales et autoroutes non concédées françaises (Bison Futé). Sans clé. */
export async function bisonFuteIncidents(): Promise<Incident[]> {
  if (bison && Date.now() - bison.at < 4 * 60000) return bison.list;
  const res = await request(
    'https://tipi.bison-fute.gouv.fr/bison-fute-ouvert/publicationsDIR/Evenementiel-DIR/grt/RRN/content.xml',
  );
  bison = { at: Date.now(), list: parseBisonFute(await res.text()) };
  return bison.list;
}

/** TomTom (clé gratuite facultative) : accidents et fermetures sur toutes les routes. */
export async function tomtomIncidents(pos: LatLon, key: string): Promise<Incident[]> {
  const d = 0.2;
  const fields =
    '{incidents{geometry{type,coordinates},properties{id,iconCategory,events{description},from,to,roadNumbers}}}';
  const data = await getJson(
    `https://api.tomtom.com/traffic/services/5/incidentDetails?key=${encodeURIComponent(key)}` +
      `&bbox=${pos.lon - d * 1.5},${pos.lat - d},${pos.lon + d * 1.5},${pos.lat + d}` +
      `&fields=${encodeURIComponent(fields)}&language=fr-FR&timeValidityFilter=present`,
  );
  const types: Record<number, IncidentType> = { 1: 'accident', 7: 'roadworks', 8: 'closure', 9: 'roadworks' };
  return (data.incidents ?? []).map((i: any): Incident => {
    const p = i.properties;
    const c = i.geometry.type === 'Point' ? i.geometry.coordinates : i.geometry.coordinates[0];
    return {
      id: p.id,
      type: types[p.iconCategory] ?? 'other',
      pos: { lat: c[1], lon: c[0] },
      title: [p.roadNumbers?.join(', '), p.from].filter(Boolean).join(' · ') || 'Incident',
      description: [...(p.events ?? []).map((e: any) => e.description), p.to ? `vers ${p.to}` : ''].join('\n').trim(),
    };
  });
}

export const autobahnRef = (name: string) => name.match(/\bA ?(\d{1,3})\b/)?.[0].replace(' ', '') ?? null;

/** Rassemble les sources utiles pour les points donnés (position et/ou tracé). */
export async function findIncidents(points: LatLon[], roadNames: string[], tomtomKey: string): Promise<Incident[]> {
  const roads = new Set<string>();
  for (const n of roadNames) for (const part of n.split(';')) {
    const ref = autobahnRef(part);
    if (ref) roads.add(ref);
  }
  const jobs: Promise<Incident[]>[] = [...roads].slice(0, 8).map(autobahnIncidents);
  if (points.some(inFrance)) jobs.push(bisonFuteIncidents());
  if (tomtomKey) {
    // Au plus 6 zones le long des 150 prochains kilomètres.
    let last: LatLon | null = null;
    let zones = 0;
    for (const p of points) {
      if (zones < 6 && (!last || distance(last, p) > 25000)) {
        jobs.push(tomtomIncidents(p, tomtomKey));
        last = p;
        zones++;
      }
    }
  }
  const settled = await Promise.allSettled(jobs);
  if (jobs.length && settled.every((r) => r.status === 'rejected')) {
    throw (settled[0] as PromiseRejectedResult).reason;
  }
  const all = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  return [...new Map(all.map((i) => [i.id, i])).values()];
}

