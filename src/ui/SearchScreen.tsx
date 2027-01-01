import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from 'react-native';

import type { Place } from '../core/types.ts';
import { search } from '../data/geocode.ts';
import { addStop, announce, drive, setDestination } from '../engine.ts';
import { settings } from '../settings.ts';
import { IconButton } from './Button.tsx';
import { C, S } from './theme.ts';
import { listen } from './voice.ts';
import { parseCommand } from '../core/voice.ts';

export function SearchScreen(props: {
  onClose: () => void;
  /** Recherche d'une étape : raccourcis vers les stations et les restaurants. */
  stop?: { onStations: () => void; onRestaurants: () => void };
  /** Texte déjà dicté depuis la carte. */
  spoken?: string;
}) {
  const [text, setText] = useState(props.spoken ?? '');
  // Après une dictée, le premier résultat est lu pour éviter de quitter la route des yeux.
  const [readAloud, setReadAloud] = useState(props.spoken !== undefined);
  const [results, setResults] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { recent } = settings.use();

  useEffect(() => {
    if (!readAloud || !results) return;
    setReadAloud(false);
    announce(results[0] ? `${results[0].name}, ${results[0].detail}. Touchez pour confirmer.` : 'Aucun résultat.');
  }, [results, readAloud]);

  const dictate = async () => {
    setError('');
    try {
      const heard = await listen();
      if (!heard) return;
      const command = parseCommand(heard);
      if (command.kind === 'blocked') setError('Pour une route barrée, revenez à la carte et utilisez la barrière.');
      else if (command.kind === 'stations' && props.stop) props.stop.onStations();
      else if (command.kind === 'restaurants' && props.stop) props.stop.onRestaurants();
      else {
        setResults(null);
        setReadAloud(true);
        setText('text' in command ? command.text : heard);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    setError('');
    if (text.trim().length < 2) {
      setResults(null);
      setBusy(false);
      return;
    }
    let stale = false;
    setBusy(true);
    const timer = setTimeout(() => {
      search(text.trim(), drive.get().position)
        .then((r) => !stale && setResults(r))
        .catch((e) => !stale && setError(e.message))
        .finally(() => !stale && setBusy(false));
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [text]);

  return (
    <View style={S.screen}>
      <View style={S.row}>
        <IconButton icon="arrow-left" label="Retour" onPress={props.onClose} />
        <TextInput
          style={[S.input, { flex: 1 }]}
          autoFocus={props.spoken === undefined}
          // En paysage, le clavier ne doit pas masquer les résultats.
          disableFullscreenUI
          value={text}
          onChangeText={setText}
          placeholder={props.stop ? 'Étape : ville, adresse, magasin…' : 'Adresse, ville, gare, magasin…'}
          placeholderTextColor={C.soft}
        />
        <IconButton icon="microphone" label="Dicter" color={C.blue} onPress={() => void dictate()} />
      </View>
      {props.stop && (
        <View style={S.row}>
          <IconButton icon="gas-station" label="Station-service" grow onPress={props.stop.onStations} />
          <IconButton icon="silverware-fork-knife" label="Restaurant" grow onPress={props.stop.onRestaurants} />
        </View>
      )}
      {busy && <ActivityIndicator color={C.blue} />}
      {!!error && <Text style={[S.text, { color: C.orange }]}>{error}</Text>}
      {results?.length === 0 && !busy && <Text style={S.soft}>Aucun résultat en France ou en Allemagne.</Text>}
      {!results && recent.length > 0 && <Text style={S.soft}>Destinations récentes</Text>}
      <FlatList
        data={results ?? recent}
        keyExtractor={(p, i) => `${i}-${p.name}`}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <Pressable
            style={S.item}
            onPress={() => {
              (props.stop ? addStop : setDestination)(item);
              props.onClose();
            }}
          >
            <Text style={S.title}>{item.name}</Text>
            <Text style={S.soft}>{item.detail}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}
