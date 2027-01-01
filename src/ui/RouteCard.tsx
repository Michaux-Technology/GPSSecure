import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ActivityIndicator, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';

import { formatDistance, formatDuration } from '../data/routing.ts';
import { cancelRoute, chooseRoute, drive, removeStop, replan, reportBlocked, startNavigation } from '../engine.ts';
import { saveSettings, settings } from '../settings.ts';
import { IconButton } from './Button.tsx';
import { C, S } from './theme.ts';

export function RouteCard(props: { onSteps: () => void; onAddStop: () => void }) {
  const { destination, stops, route, alternatives, navigating, progress, busy, mode } = drive.use();
  const { avoidHighways, avoidTolls } = settings.use();
  const { height } = useWindowDimensions();
  if (!destination) return null;
  // Sur un écran d'autoradio peu haut, les listes doivent laisser voir les boutons.
  const listHeight = Math.max(44, Math.min(132, height - 500));
  const canStop = mode !== 'train';

  if (navigating && progress) {
    const eta = new Date(Date.now() + progress.remainingS * 1000);
    return (
      <View style={[S.card, { gap: 8 }]}>
        <View>
          <Text style={S.title}>{formatDuration(progress.remainingS)} · {formatDistance(progress.remainingM)}</Text>
          <Text style={S.soft} numberOfLines={1}>
            Arrivée {eta.getHours()}:{String(eta.getMinutes()).padStart(2, '0')}
            {stops.length > 0 ? ` · via ${stops[0].name}` : ''}
          </Text>
        </View>
        <View style={S.row}>
          {canStop && <IconButton icon="boom-gate" label="Route barrée : chercher une déviation" color={C.orange} grow onPress={() => void reportBlocked()} />}
          {canStop && <IconButton icon="map-marker-plus" label="Ajouter une étape" onPress={props.onAddStop} />}
          <IconButton icon="format-list-bulleted" label="Étapes du trajet" onPress={props.onSteps} />
          <IconButton icon="stop" label="Arrêter le guidage" color={C.red} onPress={cancelRoute} />
        </View>
        {busy && <ActivityIndicator color={C.blue} />}
      </View>
    );
  }

  const toggleAvoid = (patch: { avoidHighways?: boolean; avoidTolls?: boolean }) => {
    saveSettings(patch);
    replan();
  };

  return (
    <View style={[S.card, { gap: 8 }]}>
      <Text style={S.title} numberOfLines={1}>{destination.name}</Text>
      {canStop && stops.length > 0 && (
        <ScrollView style={{ maxHeight: listHeight }}>
          {stops.map((stop, i) => (
            <View key={`${i}-${stop.name}`} style={[S.row, { paddingVertical: 2 }]}>
              <Text style={[S.soft, { flex: 1 }]} numberOfLines={1}>{i + 1}. {stop.name}</Text>
              <Pressable accessibilityLabel={`Retirer l'étape ${stop.name}`} onPress={() => removeStop(i)} style={{ padding: 8 }}>
                <MaterialCommunityIcons name="close" size={22} color={C.soft} />
              </Pressable>
            </View>
          ))}
        </ScrollView>
      )}
      {busy && <ActivityIndicator color={C.blue} />}
      {route && alternatives.length < 2 && <Text style={S.text}>{route.summary}</Text>}
      {route && ((avoidHighways && route.hasHighway) || (avoidTolls && route.hasToll)) && mode === 'car' && (
        <Text style={[S.soft, { color: C.orange }]}>
          Impossible d’éviter entièrement {avoidTolls && route.hasToll ? 'les péages' : 'les autoroutes'} pour ce trajet.
        </Text>
      )}
      {alternatives.length > 1 && (
        <ScrollView style={{ maxHeight: listHeight + 18 }}>
          {alternatives.map((r, i) => (
            <Pressable key={i} onPress={() => chooseRoute(r)} style={[S.item, r === route && { backgroundColor: C.line }]}>
              <Text style={S.text}>{r.summary}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      <View style={[S.row, { flexWrap: 'wrap' }]}>
        {route && <IconButton icon="navigation-variant" label="Démarrer" color={C.green} grow onPress={startNavigation} />}
        {!route && !busy && <IconButton icon="refresh" label="Réessayer" grow onPress={replan} />}
        {canStop && <IconButton icon="map-marker-plus" label="Ajouter une étape" onPress={props.onAddStop} />}
        {route && <IconButton icon="format-list-bulleted" label="Étapes du trajet" onPress={props.onSteps} />}
        {mode === 'car' && (
          <>
            <IconButton icon="highway" label="Éviter les autoroutes" color={avoidHighways ? C.red : undefined} onPress={() => toggleAvoid({ avoidHighways: !avoidHighways })} />
            <IconButton icon="currency-eur" label="Éviter les péages" color={avoidTolls ? C.red : undefined} onPress={() => toggleAvoid({ avoidTolls: !avoidTolls })} />
          </>
        )}
        <IconButton icon="close" label="Annuler" onPress={cancelRoute} />
      </View>
      {mode === 'car' && (avoidHighways || avoidTolls) && (
        <Text style={S.soft}>
          Évité (en rouge) : {[avoidHighways && 'autoroutes', avoidTolls && 'péages'].filter(Boolean).join(' et ')}
        </Text>
      )}
    </View>
  );
}
