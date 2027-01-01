import { useKeepAwake } from 'expo-keep-awake';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { INCIDENTS, type Station, type TravelMode } from './src/core/types.ts';
import { formatDistance } from './src/data/routing.ts';
import { avoid, checkSignal, drive, reportBlocked, setMode, start, toggleMute } from './src/engine.ts';
import { loadSettings } from './src/settings.ts';
import { IconButton, type IconName } from './src/ui/Button.tsx';
import { FocusScreen } from './src/ui/FocusScreen.tsx';
import { MapScreen } from './src/ui/MapScreen.tsx';
import { RestaurantsScreen } from './src/ui/RestaurantsScreen.tsx';
import { RouteCard } from './src/ui/RouteCard.tsx';
import { SearchScreen } from './src/ui/SearchScreen.tsx';
import { SettingsScreen } from './src/ui/SettingsScreen.tsx';
import { StationsScreen } from './src/ui/StationsScreen.tsx';
import { listen } from './src/ui/voice.ts';
import { parseCommand } from './src/core/voice.ts';
import { C, S } from './src/ui/theme.ts';

const MODES: [TravelMode, string, IconName][] = [['car', 'Voiture', 'car'], ['walk', 'Piéton', 'walk'], ['train', 'Train', 'train']];

type Screen = 'search' | 'stop' | 'restaurants' | 'stations' | 'settings' | 'steps' | null;

function SpeedPanel() {
  const { speed, limit, level, mode } = drive.use();
  const color = level === 'alarm' ? C.red : level === 'over' ? C.orange : C.card;
  return (
    <View style={[S.row, { alignItems: 'flex-end' }]}>
      <View style={{ width: 112, height: 112, borderRadius: 56, backgroundColor: color, alignItems: 'center', justifyContent: 'center', elevation: 6 }}>
        <Text style={{ color: C.text, fontSize: 44, fontWeight: '800' }}>{speed === null ? '–' : Math.round(speed)}</Text>
        <Text style={S.soft}>km/h</Text>
      </View>
      {mode === 'car' && (
        <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: '#FFF', borderWidth: 8, borderColor: limit?.unlimited ? '#777' : C.red, alignItems: 'center', justifyContent: 'center', elevation: 6 }}>
          <Text style={{ color: '#000', fontSize: 26, fontWeight: '800' }}>{limit?.unlimited ? '∞' : (limit?.kmh ?? '?')}</Text>
        </View>
      )}
    </View>
  );
}

function Main() {
  useKeepAwake();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const { mode, destination, route, navigating, progress, ahead, dangerZone, muted, message, position } = drive.use();
  const [focus, setFocus] = useState(false);
  const [screen, setScreen] = useState<Screen>(null);
  const [stations, setStations] = useState<Station[]>([]);
  const [follow, setFollow] = useState(true);
  const [spoken, setSpoken] = useState<string | undefined>(undefined);
  const close = () => {
    setSpoken(undefined);
    setScreen(null);
  };

  /** Dictée depuis la carte : « aller à… », « étape… », « station-service », « restaurant ». */
  const dictate = async () => {
    try {
      const heard = await listen();
      if (!heard) return;
      const command = parseCommand(heard);
      const canStop = destination !== null && mode !== 'train';
      if (command.kind === 'blocked') {
        if (route && mode !== 'train') void reportBlocked();
        else drive.set({ message: 'Aucun itinéraire en cours.' });
      } else if (command.kind === 'stations') setScreen('stations');
      else if (command.kind === 'restaurants') {
        if (canStop) setScreen('restaurants');
        else drive.set({ message: 'Choisissez d’abord une destination, puis demandez un restaurant.' });
      } else {
        setSpoken(command.text);
        setScreen(command.kind === 'stop' && canStop ? 'stop' : 'search');
      }
    } catch (e) {
      drive.set({ message: (e as Error).message });
    }
  };
  const column = landscape ? { width: 360 } : { alignSelf: 'stretch' as const };

  const actions = (
    <>
      <IconButton icon="microphone" label="Commande vocale" color={C.blue} onPress={() => void dictate()} />
      {!follow && <IconButton icon="crosshairs-gps" label="Recentrer" color={C.blue} onPress={() => setFollow(true)} />}
      {mode === 'car' && <IconButton icon="speedometer" label="Conduite" onPress={() => setFocus(true)} />}
      <IconButton icon="gas-station" label="Stations" onPress={() => setScreen('stations')} />
      {stations.length > 0 && <IconButton icon="eye-off" label="Masquer les stations" onPress={() => setStations([])} />}
      <IconButton icon={muted ? 'volume-off' : 'volume-high'} label={muted ? 'Son coupé' : 'Son'} color={muted ? C.red : undefined} onPress={toggleMute} />
      <IconButton icon="cog" label="Réglages" onPress={() => setScreen('settings')} />
    </>
  );

  useEffect(() => {
    void loadSettings().then(start).catch((e) => drive.set({ message: e.message }));
    const timer = setInterval(checkSignal, 2000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (navigating) setFollow(true);
  }, [navigating]);

  return (
    <View style={{ flex: 1, backgroundColor: C.dark }}>
      <MapScreen stations={stations} follow={follow} onUserMove={() => setFollow(false)} />
      <SafeAreaView style={{ flex: 1, padding: 10, gap: 8 }} pointerEvents="box-none">
        {/* Haut : recherche et mode, ou prochaine manœuvre pendant le guidage. */}
        <View style={[column, { gap: 8 }]} pointerEvents="box-none">
          {navigating && progress ? (
            <View style={[S.card, { backgroundColor: '#0D47A1' }]}>
              <Text style={{ color: C.text, fontSize: 30, fontWeight: '800' }}>{formatDistance(progress.toNext)}</Text>
              <Text style={S.title}>{progress.instruction}</Text>
            </View>
          ) : (
            <View style={[S.card, { gap: 8 }]}>
              <Pressable style={[S.input, { justifyContent: 'center' }]} onPress={() => setScreen('search')}>
                <Text style={S.soft} numberOfLines={1}>{destination?.name ?? 'Où allez-vous ?'}</Text>
              </Pressable>
              {/* En paysage, les modes rejoignent la colonne d'icônes sur le côté. */}
              {!landscape && (
                <View style={S.row}>
                  {MODES.map(([m, label, icon]) => <IconButton key={m} icon={icon} label={label} grow active={mode === m} onPress={() => setMode(m)} />)}
                </View>
              )}
            </View>
          )}
          {dangerZone && (
            <View style={[S.card, { backgroundColor: '#FFC107' }]}>
              <Text style={[S.title, { color: '#000' }]}>Zone de danger</Text>
            </View>
          )}
          {ahead && (
            <View style={[S.card, S.row, { backgroundColor: INCIDENTS[ahead.incident.type].color }]}>
              <View style={{ flex: 1 }}>
                <Text style={S.title}>{INCIDENTS[ahead.incident.type].label} · {formatDistance(ahead.distance)}</Text>
                <Text style={S.text} numberOfLines={2}>{ahead.incident.title}</Text>
              </View>
              {route && <IconButton icon="directions-fork" label="Contourner" onPress={() => avoid(ahead.incident)} />}
            </View>
          )}
          {(message || !position) && (
            <Pressable style={S.card} onPress={() => drive.set({ message: null })}>
              <Text style={S.text}>{message ?? 'Recherche du signal GPS…'}</Text>
            </Pressable>
          )}
        </View>

        <View style={{ flex: 1 }} pointerEvents="none" />

        {/* Bas : vitesse à gauche, itinéraire dessous ; en portrait, commandes à droite. */}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }} pointerEvents="box-none">
          <SpeedPanel />
          {!landscape && <View style={{ gap: 6, marginBottom: 24 }}>{actions}</View>}
        </View>
        <View style={column} pointerEvents="box-none">
          <RouteCard onSteps={() => setScreen('steps')} onAddStop={() => setScreen('stop')} />
        </View>

        {landscape && (
          <View style={{ position: 'absolute', top: 8, right: 10, bottom: 30, flexDirection: 'row', alignItems: 'center', gap: 8 }} pointerEvents="box-none">
            {!navigating && (
              <View style={{ gap: 6 }}>
                {MODES.map(([m, label, icon]) => <IconButton key={m} icon={icon} label={label} active={mode === m} onPress={() => setMode(m)} />)}
              </View>
            )}
            <View style={{ gap: 6 }}>{actions}</View>
          </View>
        )}
      </SafeAreaView>

      {/* Fenêtre séparée : elle recouvre entièrement la carte native. */}
      <Modal visible={focus && mode === 'car'} animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setFocus(false)}>
        <StatusBar hidden />
        <FocusScreen onClose={() => setFocus(false)} />
      </Modal>

      <Modal visible={screen !== null} animationType="slide" onRequestClose={close}>
        <SafeAreaView style={{ flex: 1, backgroundColor: C.dark }}>
          {screen === 'search' && <SearchScreen onClose={close} spoken={spoken} />}
          {screen === 'stop' && (
            <SearchScreen onClose={close} spoken={spoken} stop={{ onStations: () => setScreen('stations'), onRestaurants: () => setScreen('restaurants') }} />
          )}
          {screen === 'restaurants' && <RestaurantsScreen onBack={() => setScreen('stop')} onClose={close} />}
          {screen === 'stations' && <StationsScreen onClose={close} onShow={(list) => { setStations(list); setFollow(false); }} />}
          {screen === 'settings' && <SettingsScreen onClose={close} />}
          {screen === 'steps' && (
            <View style={S.screen}>
              <View style={S.row}>
                <IconButton icon="arrow-left" label="Retour" onPress={close} />
                <Text style={S.title}>{route?.summary}</Text>
              </View>
              <ScrollView>
                {route?.steps.map((step, i) => (
                  <View key={i} style={S.item}>
                    <Text style={S.text}>{step.title}</Text>
                    {!!step.detail && <Text style={S.soft}>{step.detail}</Text>}
                  </View>
                ))}
              </ScrollView>
            </View>
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" hidden />
      <Main />
    </SafeAreaProvider>
  );
}
