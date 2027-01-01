import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';

import { Path } from '../core/geo.ts';
import { findRestaurants, type Poi } from '../data/poi.ts';
import { formatDistance } from '../data/routing.ts';
import { addStop, drive } from '../engine.ts';
import { IconButton } from './Button.tsx';
import { C, S } from './theme.ts';

export function RestaurantsScreen(props: { onBack: () => void; onClose: () => void }) {
  const { route, position } = drive.use();
  const [alongRoute, setAlongRoute] = useState(route !== null);
  const [list, setList] = useState<Poi[] | null>(null);
  const [error, setError] = useState('');
  const hasPosition = position !== null;

  useEffect(() => {
    let stale = false;
    setList(null);
    setError('');
    const { position, route } = drive.get();
    if (!position) {
      setError('En attente de la position GPS…');
      return;
    }
    findRestaurants(position, alongRoute && route ? new Path(route.points) : null)
      .then((r) => !stale && setList(r))
      .catch((e) => !stale && setError(e.message));
    return () => {
      stale = true;
    };
  }, [alongRoute, hasPosition]);

  return (
    <View style={S.screen}>
      <View style={S.row}>
        <IconButton icon="arrow-left" label="Retour" onPress={props.onBack} />
        <Text style={[S.title, { flex: 1 }]}>Restaurants</Text>
        {route && <IconButton icon="map-marker-distance" label="Sur mon trajet" active={alongRoute} onPress={() => setAlongRoute(!alongRoute)} />}
      </View>
      <Text style={S.soft}>{alongRoute && route ? 'Sur les 60 prochains kilomètres du trajet' : 'À moins de 5 km'}</Text>
      {!!error && <Text style={[S.text, { color: C.orange }]}>{error}</Text>}
      {!list && !error && <ActivityIndicator size="large" color={C.blue} />}
      {list?.length === 0 && <Text style={S.soft}>Aucun restaurant trouvé.</Text>}
      <FlatList
        data={list ?? []}
        keyExtractor={(p, i) => `${i}-${p.name}`}
        renderItem={({ item }) => (
          <Pressable
            style={S.item}
            onPress={() => {
              addStop({ name: item.name, detail: item.detail, pos: item.pos });
              props.onClose();
            }}
          >
            <Text style={S.title}>{item.name}</Text>
            <Text style={S.soft}>{formatDistance(item.distanceM)} · {item.detail}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}
