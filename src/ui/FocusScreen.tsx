import { Pressable, Text, useWindowDimensions, View } from 'react-native';

import { drive } from '../engine.ts';
import { C } from './theme.ts';

/** Mode conduite : uniquement la vitesse et la limite. Toucher l'écran pour revenir à la carte. */
export function FocusScreen(props: { onClose: () => void }) {
  const { speed, limit, level, dangerZone } = drive.use();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const size = Math.min(landscape ? width * 0.42 : width * 0.75, landscape ? height * 0.7 : height * 0.36);
  const background = level === 'alarm' ? C.red : level === 'over' ? C.orange : '#000000';

  return (
    <Pressable
      accessibilityLabel="Revenir à la carte"
      onPress={props.onClose}
      style={{ flex: 1, backgroundColor: background, alignItems: 'center', justifyContent: 'center' }}
    >
      <View style={{ flexDirection: landscape ? 'row' : 'column', alignItems: 'center', gap: size * 0.2 }}>
        <View style={{ width: size, alignItems: 'center' }}>
          <Text style={{ color: C.text, fontSize: size * 0.6, fontWeight: '800' }}>{speed === null ? '–' : Math.round(speed)}</Text>
          <Text style={{ color: C.text, fontSize: size * 0.1 }}>km/h</Text>
        </View>
        <View style={{ width: size * 0.85, height: size * 0.85, borderRadius: size, backgroundColor: '#FFFFFF', borderWidth: size * 0.09, borderColor: limit?.unlimited ? '#777777' : C.red, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#000000', fontSize: size * 0.36, fontWeight: '800' }}>{limit?.unlimited ? '∞' : (limit?.kmh ?? '?')}</Text>
        </View>
      </View>
      {dangerZone && (
        <Text style={{ position: 'absolute', top: 30, color: '#000000', backgroundColor: '#FFC107', fontSize: 28, fontWeight: '800', paddingHorizontal: 24, paddingVertical: 8, borderRadius: 12 }}>
          Zone de danger
        </Text>
      )}
    </Pressable>
  );
}
