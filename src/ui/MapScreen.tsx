import { Camera, GeoJSONSource, Images, Layer, Map, type CameraRef } from '@maplibre/maplibre-react-native';
import { useEffect, useRef } from 'react';
import { Alert, StyleSheet, useColorScheme, useWindowDimensions } from 'react-native';

import { INCIDENTS, type Station } from '../core/types.ts';
import { drive, reportBlocked, setDestination } from '../engine.ts';
import { Path } from '../core/geo.ts';
import { useCompass } from './useCompass.ts';
import { settings } from '../settings.ts';
import { VEHICLE_IMAGES } from './vehicles.ts';

const collection = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });

const point = (lon: number, lat: number, properties: GeoJSON.GeoJsonProperties = {}): GeoJSON.Feature => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [lon, lat] },
  properties,
});

export function MapScreen(props: { stations: Station[]; follow: boolean; onUserMove: () => void }) {
  const night = useColorScheme() === 'dark';
  const camera = useRef<CameraRef>(null);
  const { width, height } = useWindowDimensions();
  const { position, heading, speed, route, navigating, incidents, destination, stops, mode, blocked } = drive.use();
  // À pied, la carte suit la direction vers laquelle pointe le téléphone.
  const compass = useCompass(mode === 'walk' && position !== null);
  const { vehicle } = settings.use();
  // À pied, on affiche le piéton ; sinon le choix des réglages.
  const marker = mode === 'walk' && vehicle !== 'dot' ? 'walker' : vehicle;

  useEffect(() => {
    if (!props.follow || !position) return;
    if (mode === 'walk' && compass !== null) {
      camera.current?.easeTo({ center: [position.lon, position.lat], zoom: 17.5, bearing: compass, pitch: 0, padding: { top: 0 }, duration: 300 });
      return;
    }
    const kmh = speed ?? 0;
    const driving = navigating || kmh > 10;
    camera.current?.easeTo({
      center: [position.lon, position.lat],
      zoom: !driving ? 15 : kmh > 100 ? 14 : kmh > 60 ? 15 : 16.5,
      bearing: driving ? (heading ?? 0) : 0,
      pitch: driving ? 45 : 0,
      // La voiture est placée vers le bas pour voir loin devant.
      padding: { top: driving ? 220 : 0 },
      duration: 900,
    });
  }, [position, heading, speed, navigating, props.follow, mode, compass]);

  // Vue d'ensemble du trajet avant le départ.
  useEffect(() => {
    if (!route || navigating) return;
    props.onUserMove();
    const lons = route.points.map((p) => p.lon);
    const lats = route.points.map((p) => p.lat);
    camera.current?.fitBounds(
      [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)],
      {
        // Le trajet doit rester visible à côté des cartes et des icônes.
        padding: width > height ? { top: 50, bottom: 50, left: 400, right: 150 } : { top: 180, bottom: 330, left: 60, right: 90 },
        duration: 800,
        pitch: 0,
        bearing: 0,
      },
    );
  }, [route, navigating]);

  const line: GeoJSON.Feature[] = route
    ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: route.points.map((p) => [p.lon, p.lat]) }, properties: {} }]
    : [];

  return (
    <Map
      style={StyleSheet.absoluteFill}
      mapStyle={`https://tiles.openfreemap.org/styles/${night ? 'dark' : 'liberty'}`}
      logo={false}
      compass={false}
      attribution
      attributionPosition={{ bottom: 4, right: 4 }}
      onRegionWillChange={(e) => e.nativeEvent.userInteraction && props.onUserMove()}
      onLongPress={(e) => {
        const [lon, lat] = e.nativeEvent.lngLat;
        const pos = { lat, lon };
        const goThere = () => setDestination({ name: 'Point sur la carte', detail: `${lat.toFixed(5)}, ${lon.toFixed(5)}`, pos });
        // Un appui long sur le trajet sert à signaler une rue barrée.
        if (route && mode !== 'train' && new Path(route.points).project(pos).offset < 60) {
          Alert.alert('Sur votre trajet', 'Que voulez-vous faire à cet endroit ?', [
            { text: 'Annuler', style: 'cancel' },
            { text: 'Aller ici', onPress: goThere },
            { text: 'Route barrée', onPress: () => void reportBlocked(pos) },
          ]);
        } else goThere();
      }}
    >
      <Camera ref={camera} initialViewState={{ center: [7.2, 49.2], zoom: 7 }} />

      <GeoJSONSource id="route" data={collection(line)}>
        <Layer id="route-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#0D3C75', 'line-width': 11 }} />
        <Layer id="route-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#2F8CFF', 'line-width': 7 }} />
      </GeoJSONSource>

      <GeoJSONSource
        id="incidents"
        data={collection(
          incidents.map((i) => point(i.pos.lon, i.pos.lat, { color: INCIDENTS[i.type].color, label: INCIDENTS[i.type].letter })),
        )}
      >
        <Layer id="incident-dot" type="circle" paint={{ 'circle-radius': 12, 'circle-color': ['get', 'color'], 'circle-stroke-width': 2, 'circle-stroke-color': '#FFFFFF' }} />
        <Layer id="incident-letter" type="symbol" layout={{ 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-allow-overlap': true }} paint={{ 'text-color': '#FFFFFF' }} />
      </GeoJSONSource>

      <GeoJSONSource
        id="stations"
        data={collection(
          props.stations.map((s) => point(s.pos.lon, s.pos.lat, { label: s.price === null ? s.name : `${s.price.toFixed(3)} €` })),
        )}
      >
        <Layer id="station-dot" type="circle" paint={{ 'circle-radius': 7, 'circle-color': '#2E7D32', 'circle-stroke-width': 2, 'circle-stroke-color': '#FFFFFF' }} />
        <Layer
          id="station-label"
          type="symbol"
          layout={{ 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-offset': [0, 1.3] }}
          paint={{ 'text-color': night ? '#A5D6A7' : '#1B5E20', 'text-halo-color': night ? '#000000' : '#FFFFFF', 'text-halo-width': 2 }}
        />
      </GeoJSONSource>

      <GeoJSONSource id="blocked" data={collection(blocked.map((p) => point(p.lon, p.lat)))}>
        <Layer id="blocked-dot" type="circle" paint={{ 'circle-radius': 12, 'circle-color': '#D32F2F', 'circle-stroke-width': 2, 'circle-stroke-color': '#FFFFFF' }} />
        <Layer id="blocked-cross" type="symbol" layout={{ 'text-field': 'X', 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-allow-overlap': true }} paint={{ 'text-color': '#FFFFFF' }} />
      </GeoJSONSource>

      <GeoJSONSource id="stops" data={collection(stops.map((s, i) => point(s.pos.lon, s.pos.lat, { label: String(i + 1) })))}>
        <Layer id="stop-dot" type="circle" paint={{ 'circle-radius': 12, 'circle-color': '#1565C0', 'circle-stroke-width': 2, 'circle-stroke-color': '#FFFFFF' }} />
        <Layer id="stop-number" type="symbol" layout={{ 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-allow-overlap': true }} paint={{ 'text-color': '#FFFFFF' }} />
      </GeoJSONSource>

      <GeoJSONSource id="destination" data={collection(destination ? [point(destination.pos.lon, destination.pos.lat)] : [])}>
        <Layer id="destination-dot" type="circle" paint={{ 'circle-radius': 10, 'circle-color': '#D32F2F', 'circle-stroke-width': 3, 'circle-stroke-color': '#FFFFFF' }} />
      </GeoJSONSource>

      <Images images={VEHICLE_IMAGES} />
      <GeoJSONSource id="me" data={collection(position ? [point(position.lon, position.lat)] : [])}>
        <Layer id="me-halo" type="circle" paint={{ 'circle-radius': 20, 'circle-color': '#2F8CFF', 'circle-opacity': marker === 'dot' ? 0.25 : 0 }} />
        <Layer id="me-dot" type="circle" paint={{ 'circle-radius': 9, 'circle-color': '#1565C0', 'circle-stroke-width': 3, 'circle-stroke-color': '#FFFFFF', 'circle-opacity': marker === 'dot' ? 1 : 0, 'circle-stroke-opacity': marker === 'dot' ? 1 : 0 }} />
        <Layer
          id="me-beam"
          type="symbol"
          layout={{
            'icon-image': compass === null ? '' : 'beam',
            'icon-size': 1.3,
            'icon-rotate': compass ?? 0,
            'icon-rotation-alignment': 'map',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          }}
        />
        <Layer
          id="me-icon"
          type="symbol"
          layout={{
            'icon-image': marker === 'dot' ? '' : marker,
            'icon-size': 0.5,
            // La voiture suit le cap ; le piéton reste debout.
            'icon-rotate': marker === 'walker' ? 0 : (heading ?? 0),
            'icon-rotation-alignment': marker === 'walker' ? 'viewport' : 'map',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          }}
        />
      </GeoJSONSource>
    </Map>
  );
}
