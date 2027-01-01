import { requireOptionalNativeModule } from 'expo-modules-core';

import { INCIDENTS, type Place } from './core/types.ts';
import { search } from './data/geocode.ts';
import { cancelRoute, drive, setDestination, startNavigation, toggleMute } from './engine.ts';
import { settings } from './settings.ts';

type Command = { type: string; text: string | null; index: number | null };

type AndroidAuto = {
  setState(json: string): void;
  setRoute(json: string): void;
  setResults(json: string): void;
  setRecent(json: string): void;
  addListener(event: 'onCommand', listener: (command: Command) => void): unknown;
};

const car = requireOptionalNativeModule<AndroidAuto>('AndroidAuto');

let results: Place[] = [];
/** Destination choisie dans la voiture : le guidage démarre dès que l'itinéraire est prêt. */
let autoStart = false;
let lastState = '';
let lastRoute: unknown;
let lastRecent: unknown;

const summaries = (places: Place[]) => JSON.stringify(places.map(({ name, detail }) => ({ name, detail })));

function publish() {
  if (!car) return;
  const s = drive.get();
  if (autoStart && s.route && !s.busy) {
    autoStart = false;
    startNavigation();
    return;
  }
  if (s.route !== lastRoute) {
    lastRoute = s.route;
    car.setRoute(JSON.stringify(s.route?.points.map((p) => [p.lon, p.lat]) ?? []));
  }
  const { recent } = settings.get();
  if (recent !== lastRecent) {
    lastRecent = recent;
    car.setRecent(summaries(recent));
  }
  const alert = s.ahead
    ? `${INCIDENTS[s.ahead.incident.type].label} à ${Math.max(1, Math.round(s.ahead.distance / 100)) * 100} m`
    : s.dangerZone
      ? 'Zone de danger'
      : (s.message ?? '');
  const state = JSON.stringify({
    position: s.position && [s.position.lon, s.position.lat],
    heading: s.heading ?? 0,
    speed: s.speed,
    limit: s.limit?.kmh ?? null,
    unlimited: s.limit?.unlimited ?? false,
    level: s.level,
    mode: s.mode,
    navigating: s.navigating,
    hasRoute: s.route !== null,
    progress: s.progress,
    muted: s.muted,
    alert,
  });
  if (state !== lastState) {
    lastState = state;
    car.setState(state);
  }
}

function go(place: Place | undefined) {
  if (!place) return;
  autoStart = true;
  setDestination(place);
}

async function run({ type, text, index }: Command) {
  if (type === 'ready') {
    lastState = '';
    lastRoute = lastRecent = undefined;
    publish();
  } else if (type === 'mute') toggleMute();
  else if (type === 'start') startNavigation();
  else if (type === 'stop') {
    autoStart = false;
    cancelRoute();
  } else if (type === 'go') go(results[index ?? -1]);
  else if (type === 'goRecent') go(settings.get().recent[index ?? -1]);
  else if (type === 'search' && text) {
    results = await search(text, drive.get().position).catch(() => []);
    car?.setResults(summaries(results));
  }
}

/** Relie l'application à l'écran de la voiture (Android Auto). Sans effet ailleurs. */
export function connectCar() {
  if (!car) return;
  car.addListener('onCommand', (command) => void run(command));
  drive.subscribe(publish);
  publish();
}
