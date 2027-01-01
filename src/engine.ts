import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import * as TaskManager from 'expo-task-manager';
import { PermissionsAndroid, Platform } from 'react-native';

import { angleDiff, bearing, distance, Path } from './core/geo.ts';
import { SpeedMonitor, type SpeedLevel, type SpeedLimit, type SpeedSound } from './core/speed.ts';
import { INCIDENTS, type Incident, type LatLon, type Place, type Route, type TravelMode } from './core/types.ts';
import { formatDistance, roadRoutes, trainRoutes } from './data/routing.ts';
import { RoadCache } from './data/speedLimits.ts';
import { findIncidents } from './data/traffic.ts';
import { cameraAhead, zoneLength, type Camera } from './core/zones.ts';
import { germanCameras } from './data/cameras.ts';
import { inGermany } from './data/fuel.ts';
import { saveSettings, settings } from './settings.ts';
import { createStore } from './store.ts';

const TASK = 'gpssecure-location';

export type Progress = { instruction: string; toNext: number; remainingM: number; remainingS: number };

type State = {
  position: LatLon | null;
  heading: number | null;
  speed: number | null;
  limit: SpeedLimit | null;
  level: SpeedLevel;
  muted: boolean;
  mode: TravelMode;
  destination: Place | null;
  /** Étapes restantes, dans l'ordre. */
  stops: Place[];
  route: Route | null;
  alternatives: Route[];
  navigating: boolean;
  progress: Progress | null;
  incidents: Incident[];
  ahead: { incident: Incident; distance: number } | null;
  dangerZone: boolean;
  /** Points signalés comme barrés par l'utilisateur. */
  blocked: LatLon[];
  busy: boolean;
  message: string | null;
};

export const drive = createStore<State>({
  position: null,
  heading: null,
  speed: null,
  limit: null,
  level: 'ok',
  muted: false,
  mode: 'car',
  destination: null,
  stops: [],
  route: null,
  alternatives: [],
  navigating: false,
  progress: null,
  incidents: [],
  ahead: null,
  dangerZone: false,
  blocked: [],
  busy: false,
  message: null,
});

const roads = new RoadCache();
const monitor = new SpeedMonitor();
let players: { beep: AudioPlayer; alarm: AudioPlayer; danger: AudioPlayer } | null = null;
let cameras: Camera[] = [];
let camerasAt: LatLon | null = null;
let camerasTried = 0;
/** Dernière fois que chaque zone a été vue : pas de nouvelle annonce tant qu'on y est. */
const zonesSeen = new Map<number, number>();
let path: Path | null = null;
let segment = 0;
let passedIndex = 0;
let stopsPassed = 0;
let offRoute = 0;
let lastReroute = 0;
let lastTraffic = 0;
let lastTrafficAt: LatLon | null = null;
let currentRef = '';
let avoided: LatLon[] = [];
let spoken = new Set<string>();
let announced = new Set<string>();
let lastFix = 0;
let lastStamp = 0;
let waitingSince = 0;
let watcher: Location.LocationSubscription | null = null;
const NO_SIGNAL = 'Aucun signal GPS. Vérifiez que la localisation est activée et précise, puis placez-vous à ciel ouvert.';
let request = 0;

function say(text: string) {
  if (!settings.get().voice || drive.get().muted) return;
  Speech.speak(text, { language: 'fr-FR', volume: settings.get().voiceVolume / 100 });
}

function play(sound: SpeedSound | 'danger') {
  if (!sound || !players || drive.get().muted) return;
  const player = players[sound];
  player.volume = settings.get().alertVolume / 100;
  void player.seekTo(0).then(() => player.play());
}

export async function start(): Promise<boolean> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    drive.set({ message: "Autorisez la localisation précise pour utiliser le GPS." });
    return false;
  }
  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  }
  await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'duckOthers' });
  players ??= {
    beep: createAudioPlayer(require('../assets/beep.wav')),
    alarm: createAudioPlayer(require('../assets/alarm.wav')),
    danger: createAudioPlayer(require('../assets/danger.wav')),
  };
  waitingSince = Date.now();
  // Deux sources : la lecture directe quand l'application est affichée (Android peut retarder
  // les tâches d'arrière-plan), la tâche pour continuer écran éteint. Les doublons sont écartés.
  watcher?.remove();
  // Un refus de la « précision améliorée » de Google ne doit pas empêcher la tâche de démarrer.
  watcher = await Location.watchPositionAsync(
    { accuracy: Location.LocationAccuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 },
    onLocation,
  ).catch(() => null);
  await Location.startLocationUpdatesAsync(TASK, {
    accuracy: Location.LocationAccuracy.BestForNavigation,
    timeInterval: 1000,
    distanceInterval: 0,
    foregroundService: {
      notificationTitle: 'GPSSecure',
      notificationBody: 'Guidage et contrôle de vitesse actifs',
      notificationColor: '#1565C0',
      killServiceOnDestroy: true,
    },
  });
  const last = await Location.getLastKnownPositionAsync();
  if (last && !drive.get().position) {
    drive.set({ position: { lat: last.coords.latitude, lon: last.coords.longitude } });
  }
  return true;
}

export async function stop() {
  watcher?.remove();
  watcher = null;
  waitingSince = 0;
  await Location.stopLocationUpdatesAsync(TASK).catch(() => {});
  await Speech.stop();
}

/** Appelé chaque seconde par l'interface : sans signal GPS, on n'affiche pas une vitesse périmée. */
export function checkSignal() {
  const silentSince = Math.max(lastFix, waitingSince);
  if (waitingSince && Date.now() - silentSince > 15000 && !drive.get().message) {
    drive.set({ message: NO_SIGNAL });
  }
  if (lastFix && Date.now() - lastFix > 6000 && drive.get().speed !== null) {
    drive.set({ speed: null, level: 'ok' });
  }
}

function onLocation(loc: Location.LocationObject) {
  const since = loc.timestamp - lastStamp;
  if (since > -10000 && since < 500) return;
  lastStamp = loc.timestamp;
  lastFix = Date.now();
  if (drive.get().message === NO_SIGNAL) drive.set({ message: null });
  const s = drive.get();
  const position = { lat: loc.coords.latitude, lon: loc.coords.longitude };
  let speed = (loc.coords.speed ?? (s.position ? distance(s.position, position) : 0)) * 3.6;
  if (speed < 2) speed = 0;
  // À l'arrêt, le cap GPS est du bruit : on garde le dernier.
  let heading = s.heading;
  if (speed > 5) {
    // Android donne 0 quand il n'a pas de cap : on le déduit alors du déplacement.
    if (loc.coords.heading) heading = loc.coords.heading;
    else if (s.position && distance(s.position, position) > 3) heading = bearing(s.position, position);
  }

  let limit = s.limit;
  if (s.mode === 'car') {
    void roads.refresh(position, heading, speed).catch(() => {});
    const match = (loc.coords.accuracy ?? 0) < 50 ? roads.match(position, heading) : null;
    limit = match?.limit ?? null;
    currentRef = match?.ref ?? currentRef;
    const o = settings.get();
    play(monitor.update(speed, limit?.kmh ?? null, Date.now(), o));
  } else {
    limit = null;
    monitor.update(0, null, Date.now(), settings.get());
  }

  drive.set({ position, heading, speed, limit, level: monitor.level });
  if (s.navigating) guide(position, speed, loc.coords.accuracy ?? 0);
  refreshTraffic(position);
  warnAhead(position, heading);
  checkZone(position, heading, limit);
}

/** Zones de danger : on annonce une zone, sans position ni distance exactes. */
function checkZone(position: LatLon, heading: number | null, limit: SpeedLimit | null) {
  if (drive.get().mode !== 'car' || !settings.get().dangerZones) {
    if (drive.get().dangerZone) drive.set({ dangerZone: false });
    return;
  }
  const now = Date.now();
  if (inGermany(position) && (!camerasAt || distance(position, camerasAt) > 8000) && now - camerasTried > 30000) {
    camerasTried = now;
    germanCameras(position)
      .then((list) => {
        cameras = list;
        camerasAt = position;
      })
      .catch(() => {});
  }
  const length = zoneLength(limit?.kmh ?? null, limit?.unlimited ?? false);
  const camera = cameraAhead(cameras, position, heading, drive.get().navigating ? path : null, length);
  if (camera) {
    if (now - (zonesSeen.get(camera.id) ?? 0) > 3 * 60000) {
      play('danger');
      say('Zone de danger.');
    }
    zonesSeen.set(camera.id, now);
  }
  // À l'arrêt le cap ne change pas : la zone reste affichée jusqu'au passage.
  if (drive.get().dangerZone !== (camera !== null)) drive.set({ dangerZone: camera !== null });
}

/** Lit un texte, sauf si la voix est désactivée. */
export const announce = (text: string) => say(text);

/** Fait entendre le bip et la voix au volume choisi. */
export function testSound() {
  play('beep');
  say('Ceci est le volume du guidage.');
}

function guide(position: LatLon, speed: number, accuracy: number) {
  const { route, mode, busy } = drive.get();
  if (!route || !path) return;
  // On ne recherche jamais avant la dernière étape atteinte : l'aller et le retour peuvent se superposer.
  let p = path.project(position, Math.max(passedIndex, segment - 5), segment + 200);
  if (p.offset > 60) p = path.project(position, passedIndex);
  const threshold = mode === 'walk' ? 40 : 60;

  if (mode !== 'train') {
    offRoute = p.offset > threshold && accuracy < threshold ? offRoute + 1 : 0;
    if (offRoute >= 4 && !busy && Date.now() - lastReroute > 15000) {
      lastReroute = Date.now();
      say('Recalcul de l’itinéraire.');
      void plan(true);
      return;
    }
  }
  if (p.offset <= 500) segment = p.segment;

  const stopIndex = route.stopIndexes[stopsPassed];
  if (stopIndex !== undefined && p.offset < threshold && p.along >= path.cumulative[stopIndex] - 40) {
    passedIndex = segment = stopIndex;
    stopsPassed++;
    const [reached, ...rest] = drive.get().stops;
    drive.set({ stops: rest });
    if (reached) say(`Étape atteinte : ${reached.name}.`);
  }

  const remainingM = Math.max(0, path.length - p.along);
  if (remainingM < 30 && p.offset < threshold) {
    say('Vous êtes arrivé à destination.');
    cancelRoute();
    return;
  }

  const index = route.maneuvers.findIndex((m, i) => i > 0 && path!.cumulative[m.shapeIndex] > p.along + 10);
  const next = route.maneuvers[index];
  const toNext = next ? path.cumulative[next.shapeIndex] - p.along : remainingM;
  drive.set({
    progress: {
      instruction: next?.instruction ?? 'Continuez jusqu’à destination',
      toNext,
      remainingM,
      remainingS: path.length ? route.durationS * (remainingM / path.length) : 0,
    },
  });

  if (next && mode !== 'train') {
    const early = speed > 80 ? 1000 : speed > 30 ? 400 : 100;
    const near = speed > 80 ? 200 : speed > 30 ? 70 : 20;
    if (toNext <= near && !spoken.has(`${index}n`)) {
      spoken.add(`${index}n`).add(`${index}e`);
      say(next.instruction);
    } else if (toNext <= early && toNext > near && !spoken.has(`${index}e`)) {
      spoken.add(`${index}e`);
      say(`Dans ${formatDistance(toNext).replace('km', 'kilomètres').replace(/ m$/, ' mètres')}, ${next.instruction}`);
    }
  }
}

function refreshTraffic(position: LatLon) {
  const { mode, route } = drive.get();
  if (mode !== 'car') return;
  const moved = lastTrafficAt ? distance(position, lastTrafficAt) : Infinity;
  const age = Date.now() - lastTraffic;
  if (age < 60000 || (age < 5 * 60000 && moved < 10000)) return;
  lastTraffic = Date.now();
  lastTrafficAt = position;

  const points: LatLon[] = [position];
  const names: string[] = [currentRef];
  if (route && path) {
    const from = path.project(position).along;
    for (let d = from; d < Math.min(path.length, from + 150000); d += 2000) points.push(path.pointAt(d));
    for (const m of route.maneuvers) names.push(...m.roadNames);
  }
  findIncidents(points, names, settings.get().tomtomKey)
    .then((all) => {
      // On ne garde que ce qui est près du trajet ou de la position.
      const line = points.length > 1 ? new Path(route!.points) : null;
      drive.set({
        incidents: all.filter((i) => distance(position, i.pos) < 30000 || (line && line.project(i.pos).offset < 100)),
      });
    })
    .catch(() => {
      lastTraffic = Date.now() - 4 * 60000;
    });
}

/** Prochain incident devant nous : sur le trajet, sinon dans la direction suivie. */
function warnAhead(position: LatLon, heading: number | null) {
  const { incidents, route, navigating, mode } = drive.get();
  let ahead: State['ahead'] = null;
  if (mode === 'car') {
    const here = navigating && route && path ? path.project(position).along : null;
    for (const incident of incidents) {
      let d = distance(position, incident.pos);
      if (d > 4000) continue;
      if (here !== null) {
        const p = path!.project(incident.pos);
        if (p.offset > 80 || p.along < here) continue;
        d = p.along - here;
        if (d > 3000) continue;
      } else if (d > 1500 || heading === null || angleDiff(heading, bearing(position, incident.pos)) > 30) {
        continue;
      }
      if (!ahead || d < ahead.distance) ahead = { incident, distance: d };
    }
  }
  drive.set({ ahead });
  if (ahead && !announced.has(ahead.incident.id)) {
    announced.add(ahead.incident.id);
    play('beep');
    say(`Attention, ${INCIDENTS[ahead.incident.type].label} dans ${Math.max(1, Math.round(ahead.distance / 100)) * 100} mètres.`);
  }
}

function setRoute(route: Route | null) {
  path = route ? new Path(route.points) : null;
  segment = 0;
  passedIndex = 0;
  stopsPassed = 0;
  offRoute = 0;
  spoken = new Set();
  lastTraffic = 0;
  drive.set({ route, progress: null });
}

/** Calcule l'itinéraire vers la destination actuelle. */
async function plan(rerouting = false): Promise<'ok' | 'failed' | 'stale'> {
  const { position, destination, stops, mode, heading, speed } = drive.get();
  if (!destination) return 'failed';
  if (!position) {
    drive.set({ message: 'En attente de la position GPS…' });
    return 'failed';
  }
  const id = ++request;
  drive.set({ busy: true, message: null });
  try {
    if (mode === 'train') {
      const options = await trainRoutes(position, destination.pos);
      if (id !== request) return 'stale';
      drive.set({ alternatives: options });
      setRoute(options[0] ?? null);
      if (!options.length) drive.set({ message: 'Aucun train trouvé pour ce trajet.' });
    } else {
      const s = settings.get();
      const routes = await roadRoutes(mode, position, destination.pos, {
        stops: stops.map((p) => p.pos),
        avoidTolls: s.avoidTolls,
        avoidHighways: s.avoidHighways,
        vehicle: s.profile === 'car' ? undefined : { truck: s.profile === 'truck', ...s.dimensions },
        exclude: avoided.length ? avoided : undefined,
        heading: rerouting && (speed ?? 0) > 10 ? heading : null,
        alternatives: mode === 'car' && !rerouting,
      });
      if (id !== request) return 'stale';
      drive.set({ alternatives: routes.length > 1 ? routes : [] });
      setRoute(routes[0]);
    }
    return 'ok';
  } catch (e) {
    if (id !== request) return 'stale';
    drive.set({ message: `Itinéraire impossible : ${(e as Error).message}` });
    return 'failed';
  } finally {
    if (id === request) drive.set({ busy: false });
  }
}

export function setDestination(place: Place) {
  avoided = [];
  setRoute(null);
  drive.set({ blocked: [] });
  drive.set({ destination: place, stops: [], navigating: false, alternatives: [] });
  const recent = [place, ...settings.get().recent.filter((r) => r.name !== place.name)].slice(0, 6);
  saveSettings({ recent });
  void plan();
}

/** En route, la nouvelle étape est la prochaine ; avant le départ, elle s'ajoute à la suite. */
export function addStop(place: Place) {
  const { stops, navigating } = drive.get();
  drive.set({ stops: navigating ? [place, ...stops] : [...stops, place] });
  void plan();
}

export function removeStop(index: number) {
  drive.set({ stops: drive.get().stops.filter((_, i) => i !== index) });
  void plan();
}

export function setMode(mode: TravelMode) {
  if (mode === drive.get().mode) return;
  avoided = [];
  setRoute(null);
  drive.set({ blocked: [] });
  drive.set({ mode, navigating: false, alternatives: [], ahead: null, incidents: [], limit: null });
  void plan();
}

export const chooseRoute = (route: Route) => setRoute(route);
export const replan = () => void plan();

export function startNavigation() {
  const { route } = drive.get();
  if (!route) return;
  spoken = new Set();
  drive.set({ navigating: true });
  say(route.maneuvers[0]?.instruction ?? 'C’est parti.');
}

export function cancelRoute() {
  request++;
  avoided = [];
  setRoute(null);
  drive.set({ blocked: [] });
  drive.set({ destination: null, stops: [], navigating: false, alternatives: [], busy: false, message: null });
}

/** Recalcule en évitant l'incident annoncé. */
export function avoid(incident: Incident) {
  avoided = [...avoided, incident.pos];
  drive.set({ ahead: null });
  void plan(true);
}

/**
 * La route est barrée : on cherche un autre chemin.
 * at : endroit précis désigné sur la carte ; sans lui, le tronçon juste devant nous.
 */
export async function reportBlocked(at?: LatLon) {
  const { route, position, mode, busy } = drive.get();
  if (!route || !path || !position || mode === 'train' || busy) return;
  const here = path.project(position, passedIndex).along;
  const end = path.length - 20;
  // Près d'un carrefour, le serveur ne trouve parfois rien : on essaie alors un peu plus loin.
  const candidates = at ? [at] : [80, 150, 250].map((d) => path!.pointAt(Math.min(here + d, end)));
  const before = avoided;
  say('Recherche d’une déviation.');
  for (const point of candidates) {
    avoided = [...before, point];
    // Sans contrainte de cap : un demi-tour est permis.
    const result = await plan();
    if (result === 'stale') return;
    if (result === 'ok') {
      drive.set({ blocked: [...drive.get().blocked, point], message: null });
      say('Nouvel itinéraire.');
      return;
    }
  }
  avoided = before;
  drive.set({ message: 'Aucune déviation trouvée d’ici. Faites demi-tour ou avancez, puis réessayez.' });
  say('Aucune déviation trouvée.');
}

export function toggleMute() {
  const muted = !drive.get().muted;
  drive.set({ muted });
  if (muted) {
    void Speech.stop();
    players?.alarm.pause();
  }
}

TaskManager.defineTask(TASK, async ({ data, error }) => {
  if (error) return;
  const { locations } = data as { locations: Location.LocationObject[] };
  if (locations.length) onLocation(locations[locations.length - 1]);
});
