import AsyncStorage from '@react-native-async-storage/async-storage';
import { createStore } from './store.ts';
import type { Fuel, Place } from './core/types.ts';

export type Vehicle = 'car-blue' | 'car-red' | 'car-black' | 'car-yellow' | 'walker' | 'dot';

export type Profile = 'car' | 'large' | 'truck';
export type Dimensions = { height: number; width: number; length: number; weight: number };

/** Valeurs de départ, à ajuster avec celles de la carte grise. */
export const PRESETS: Record<Profile, { label: string; dimensions: Dimensions }> = {
  car: { label: 'Voiture', dimensions: { height: 1.6, width: 1.9, length: 4.5, weight: 1.8 } },
  large: { label: 'Fourgon / camping-car', dimensions: { height: 2.8, width: 2.2, length: 6, weight: 3.5 } },
  truck: { label: 'Poids lourd (+3,5 t)', dimensions: { height: 4, width: 2.55, length: 16.5, weight: 40 } },
};

export type Settings = {
  fuel: Fuel;
  radiusKm: number;
  supermarketsOnly: boolean;
  brandFilter: string;
  beep: boolean;
  alarm: boolean;
  tolerance: number;
  alarmPercent: number;
  voice: boolean;
  avoidTolls: boolean;
  avoidHighways: boolean;
  profile: Profile;
  dimensions: Dimensions;
  dangerZones: boolean;
  vehicle: Vehicle;
  alertVolume: number;
  voiceVolume: number;
  tankerKey: string;
  tomtomKey: string;
  recent: Place[];
};

export const settings = createStore<Settings>({
  fuel: 'diesel',
  radiusKm: 10,
  supermarketsOnly: false,
  brandFilter: '',
  beep: true,
  alarm: true,
  tolerance: 3,
  alarmPercent: 10,
  voice: true,
  avoidTolls: false,
  avoidHighways: false,
  profile: 'car',
  dimensions: PRESETS.car.dimensions,
  dangerZones: true,
  vehicle: 'car-blue',
  alertVolume: 100,
  voiceVolume: 100,
  tankerKey: '',
  tomtomKey: '',
  recent: [],
});

const KEY = 'settings';

export async function loadSettings() {
  const saved = await AsyncStorage.getItem(KEY);
  if (saved) settings.set(JSON.parse(saved));
}

export function saveSettings(patch: Partial<Settings>) {
  settings.set(patch);
  void AsyncStorage.setItem(KEY, JSON.stringify(settings.get()));
}
