import * as Location from 'expo-location';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useEffect, useState } from 'react';

import { screenHeading, smoothHeading } from '../core/compass.ts';

const ROTATION: Partial<Record<ScreenOrientation.Orientation, number>> = {
  [ScreenOrientation.Orientation.PORTRAIT_UP]: 0,
  [ScreenOrientation.Orientation.LANDSCAPE_RIGHT]: 90,
  [ScreenOrientation.Orientation.PORTRAIT_DOWN]: 180,
  [ScreenOrientation.Orientation.LANDSCAPE_LEFT]: 270,
};

/** Direction vers laquelle pointe le haut de l'écran (boussole), ou null si indisponible. */
export function useCompass(active: boolean): number | null {
  const [heading, setHeading] = useState<number | null>(null);

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let rotation = 0;
    let smoothed: number | null = null;
    let subscription: Location.LocationSubscription | null = null;

    const turned = (o: ScreenOrientation.Orientation) => (rotation = ROTATION[o] ?? 0);
    void ScreenOrientation.getOrientationAsync().then(turned);
    const orientation = ScreenOrientation.addOrientationChangeListener((e) => turned(e.orientationInfo.orientation));

    Location.watchHeadingAsync((h) => {
      // trueHeading vaut -1 tant que la position n'est pas connue.
      const next = screenHeading(h.trueHeading >= 0 ? h.trueHeading : h.magHeading, rotation);
      const value = smoothHeading(smoothed, next);
      if (value !== smoothed) {
        smoothed = value;
        setHeading(value);
      }
    })
      .then((s) => (stopped ? s.remove() : (subscription = s)))
      .catch(() => {});

    return () => {
      stopped = true;
      subscription?.remove();
      orientation.remove();
      setHeading(null);
    };
  }, [active]);

  return heading;
}
