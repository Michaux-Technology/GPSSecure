/** Limite d'une route. kmh null avec unlimited true : Autobahn sans limite. */
export type SpeedLimit = { kmh: number | null; unlimited: boolean };

const limit = (kmh: number): SpeedLimit => ({ kmh, unlimited: false });

const IMPLICIT: Record<string, number> = {
  'de:living_street': 7,
  'fr:living_street': 20,
  walk: 7,
  'de:urban': 50,
  'fr:urban': 50,
  'de:rural': 100,
  'fr:rural': 80,
  'fr:trunk': 110,
  'fr:motorway': 130,
  'de:zone30': 30,
  'de:zone:30': 30,
  'fr:zone30': 30,
  'fr:zone:30': 30,
  'de:bicycle_road': 30,
};

export function parseLimit(value: string | undefined): SpeedLimit | null {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  if (/^\d+$/.test(v)) return limit(Number(v));
  const mph = v.match(/^(\d+)\s*mph$/);
  if (mph) return limit(Math.round(Number(mph[1]) * 1.609344));
  if (v === 'none' || v === 'de:motorway') return { kmh: null, unlimited: true };
  return v in IMPLICIT ? limit(IMPLICIT[v]) : null;
}

/** Limite d'une voie OpenStreetMap selon le sens de circulation (forward = sens du tracé). */
export function limitFromTags(tags: Record<string, string>, forward: boolean): SpeedLimit | null {
  return (
    parseLimit(tags[forward ? 'maxspeed:forward' : 'maxspeed:backward']) ??
    parseLimit(tags.maxspeed) ??
    parseLimit(tags['maxspeed:type']) ??
    parseLimit(tags['source:maxspeed']) ??
    parseLimit(tags['zone:maxspeed']) ??
    (tags.highway === 'living_street' ? limit(7) : null)
  );
}

export type SpeedLevel = 'ok' | 'over' | 'alarm';
export type SpeedSound = 'beep' | 'alarm' | null;

export type SpeedOptions = { beep: boolean; alarm: boolean; tolerance: number; alarmPercent: number };

const REPEAT_BEEP_MS = 30_000;
const ALARM_EVERY_MS = 1_200;

/**
 * Au-dessus de la limite (+ tolérance) : un bip, répété toutes les 30 s si l'excès continue.
 * Au-dessus de la limite + alarmPercent % : grosse alarme en continu.
 */
export class SpeedMonitor {
  private over = false;
  private lastBeep = 0;
  private lastAlarm: number | null = null;
  level: SpeedLevel = 'ok';

  update(speed: number, max: number | null, now: number, o: SpeedOptions): SpeedSound {
    if (max === null || speed <= max) {
      this.over = false;
      this.lastAlarm = null;
      this.level = 'ok';
      return null;
    }
    if (speed > max * (1 + o.alarmPercent / 100)) {
      this.level = 'alarm';
      if (o.alarm) {
        this.over = true;
        this.lastBeep = now;
        if (this.lastAlarm !== null && now - this.lastAlarm < ALARM_EVERY_MS) return null;
        this.lastAlarm = now;
        return 'alarm';
      }
    } else {
      this.level = speed > max + o.tolerance ? 'over' : 'ok';
    }
    this.lastAlarm = null;
    if (this.level !== 'ok' && o.beep && (!this.over || now - this.lastBeep >= REPEAT_BEEP_MS)) {
      this.over = true;
      this.lastBeep = now;
      return 'beep';
    }
    return null;
  }
}
