export type LatLon = { lat: number; lon: number };

export type TravelMode = 'car' | 'walk' | 'train';

export type Place = { name: string; detail: string; pos: LatLon };

export type Maneuver = { instruction: string; shapeIndex: number; roadNames: string[] };

export type Step = { title: string; detail: string };

export type Route = {
  mode: TravelMode;
  points: LatLon[];
  maneuvers: Maneuver[];
  distanceM: number;
  durationS: number;
  summary: string;
  steps: Step[];
  /** Fin de chaque étape intermédiaire, en indice dans points. */
  stopIndexes: number[];
  hasToll: boolean;
  hasHighway: boolean;
};

export type IncidentType = 'accident' | 'closure' | 'roadworks' | 'other';

export type Incident = { id: string; type: IncidentType; pos: LatLon; title: string; description: string };

export const INCIDENTS: Record<IncidentType, { label: string; letter: string; color: string }> = {
  accident: { label: 'Accident', letter: 'A', color: '#D32F2F' },
  closure: { label: 'Route barrée', letter: 'X', color: '#6A1B9A' },
  roadworks: { label: 'Travaux', letter: 'T', color: '#EF6C00' },
  other: { label: 'Danger', letter: '!', color: '#F9A825' },
};

export type Fuel = 'diesel' | 'e10' | 'e5' | 'sp98' | 'e85' | 'lpg' | 'electric';

export const FUELS: Record<Fuel, string> = {
  diesel: 'Diesel',
  e10: 'E10',
  e5: 'E5 / SP95',
  sp98: 'Super Plus / SP98',
  e85: 'E85',
  lpg: 'GPL',
  electric: 'Électricité',
};

export type Station = {
  id: string;
  name: string;
  brand: string;
  address: string;
  pos: LatLon;
  price: number | null;
  updated: string | null;
  open: boolean | null;
  distanceM: number;
};
