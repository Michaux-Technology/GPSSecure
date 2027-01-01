import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, Text, View } from 'react-native';

import { isSupermarket } from '../core/brands.ts';
import { distance, Path } from '../core/geo.ts';
import { FUELS, type Fuel, type Station } from '../core/types.ts';
import { findStations } from '../data/fuel.ts';
import { formatDistance } from '../data/routing.ts';
import { addStop, drive, setDestination } from '../engine.ts';
import { saveSettings, settings, type Settings } from '../settings.ts';
import { Button, IconButton } from './Button.tsx';
import { C, S } from './theme.ts';

/** Stations autour de nous, ou le long des 60 prochains kilomètres du trajet. */
async function load(alongRoute: boolean, s: Settings) {
  const { position, route } = drive.get();
  if (!position) throw new Error('En attente de la position GPS…');
  if (!alongRoute || !route) return findStations(s.fuel, position, s.radiusKm, s.tankerKey);

  const path = new Path(route.points);
  const from = path.project(position).along;
  const stations = new globalThis.Map<string, Station>();
  const notes = new Set<string>();
  for (let d = from; d <= Math.min(path.length, from + 60000); d += 15000) {
    const r = await findStations(s.fuel, path.pointAt(d), 8, s.tankerKey);
    r.notes.forEach((n) => notes.add(n));
    for (const st of r.stations) {
      const p = path.project(st.pos);
      // Moins de 2 km du tracé et devant nous ; la distance affichée suit la route.
      if (p.offset < 2000 && p.along >= from) stations.set(st.id, { ...st, distanceM: p.along - from });
    }
  }
  return { stations: [...stations.values()], notes: [...notes] };
}

export function filterStations(list: Station[], s: Settings): Station[] {
  const wanted = s.brandFilter.toLowerCase().split(',').map((b) => b.trim()).filter(Boolean);
  return list.filter((st) => {
    const name = `${st.brand} ${st.name}`;
    if (s.supermarketsOnly && !isSupermarket(name)) return false;
    return !wanted.length || wanted.some((w) => name.toLowerCase().includes(w));
  });
}

export function StationsScreen(props: { onClose: () => void; onShow: (s: Station[]) => void }) {
  const s = settings.use();
  const { route, position, destination, mode } = drive.use();
  // Avec un trajet en cours, toucher une station l'ajoute comme étape.
  const asStop = destination !== null && mode !== 'train';
  const [alongRoute, setAlongRoute] = useState(
    // Sur un trajet court, les stations autour de soi sont plus utiles que celles au bord du tracé.
    asStop && route !== null && route.distanceM > 15000,
  );
  const [sort, setSort] = useState<'price' | 'distance'>('price');
  const [result, setResult] = useState<{ stations: Station[]; notes: string[] } | null>(null);
  const [error, setError] = useState('');
  const hasPosition = position !== null;

  useEffect(() => {
    let stale = false;
    setResult(null);
    setError('');
    load(alongRoute, settings.get())
      .then((r) => !stale && setResult(r))
      .catch((e) => !stale && setError(e.message));
    return () => {
      stale = true;
    };
  }, [s.fuel, s.radiusKm, s.tankerKey, alongRoute, hasPosition]);

  const byDistance = (a: Station, b: Station) => a.distanceM - b.distanceM;
  const list = filterStations(result?.stations ?? [], s).sort(
    sort === 'price' ? (a, b) => (a.price ?? Infinity) - (b.price ?? Infinity) || byDistance(a, b) : byDistance,
  );

  return (
    <View style={S.screen}>
      <View style={S.row}>
        <IconButton icon="arrow-left" label="Retour" onPress={props.onClose} />
        <Text style={[S.title, { flex: 1 }]}>Stations</Text>
        <IconButton icon="map-outline" label="Voir sur la carte" onPress={() => { props.onShow(list.slice(0, 30)); props.onClose(); }} />
      </View>
      <ScrollView horizontal style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 8 }}>
        {(Object.keys(FUELS) as Fuel[]).map((f) => (
          <Button key={f} label={FUELS[f]} active={s.fuel === f} onPress={() => saveSettings({ fuel: f })} />
        ))}
      </ScrollView>
      <ScrollView horizontal style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 8 }}>
        <Button label="Supermarchés" active={s.supermarketsOnly} onPress={() => saveSettings({ supermarketsOnly: !s.supermarketsOnly })} />
        {route && <Button label="Sur mon trajet" active={alongRoute} onPress={() => setAlongRoute(!alongRoute)} />}
        <Button label={sort === 'price' ? 'Tri : prix' : 'Tri : distance'} onPress={() => setSort(sort === 'price' ? 'distance' : 'price')} />
        {[5, 10, 20].map((r) => (
          <Button key={r} label={`${r} km`} active={!alongRoute && s.radiusKm === r} onPress={() => saveSettings({ radiusKm: r })} />
        ))}
      </ScrollView>
      {asStop && <Text style={S.soft}>Toucher une station l’ajoute comme étape.</Text>}
      {!!s.brandFilter && <Text style={S.soft}>Enseignes filtrées : {s.brandFilter} (modifiable dans les réglages)</Text>}
      {result?.notes.map((n) => <Text key={n} style={[S.soft, { color: C.orange }]}>{n}</Text>)}
      {!!error && <Text style={[S.text, { color: C.orange }]}>{error}</Text>}
      {!result && !error && <ActivityIndicator size="large" color={C.blue} />}
      {result && !list.length && <Text style={S.soft}>Aucune station trouvée avec ces critères.</Text>}
      <FlatList
        data={list}
        keyExtractor={(st) => st.id}
        renderItem={({ item }) => (
          <Pressable
            style={[S.item, S.row]}
            onPress={() => {
              (asStop ? addStop : setDestination)({ name: item.name, detail: item.address, pos: item.pos });
              props.onShow([item]);
              props.onClose();
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={S.title}>{item.name}</Text>
              <Text style={S.soft}>{item.address}</Text>
              <Text style={S.soft}>
                {formatDistance(alongRoute ? item.distanceM : position ? distance(position, item.pos) : item.distanceM)}
                {item.updated ? ` · prix du ${new Date(item.updated).toLocaleDateString('fr-FR')}` : ''}
                {item.open === false ? ' · FERMÉE' : ''}
              </Text>
            </View>
            {item.price !== null && <Text style={{ color: '#81C784', fontSize: 24, fontWeight: '800' }}>{item.price.toFixed(3)} €</Text>}
          </Pressable>
        )}
      />
    </View>
  );
}
