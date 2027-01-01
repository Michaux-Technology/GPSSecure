import { BackHandler, Image, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';

import { replan, stop, testSound } from '../engine.ts';
import { PRESETS, saveSettings, settings, type Dimensions, type Profile, type Vehicle } from '../settings.ts';
import { Button, IconButton } from './Button.tsx';
import { C, S } from './theme.ts';
import { VEHICLE_IMAGES, VEHICLE_LABELS } from './vehicles.ts';

const DIMENSIONS: [keyof Dimensions, string, number, number, string][] = [
  ['height', 'Hauteur', 0.1, 4.5, 'm'],
  ['width', 'Largeur', 0.05, 3, 'm'],
  ['length', 'Longueur', 0.5, 25, 'm'],
  ['weight', 'Poids total', 0.5, 44, 't'],
];

function Toggle(props: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={[S.row, S.item]}>
      <Text style={[S.text, { flex: 1 }]}>{props.label}</Text>
      <Switch value={props.value} onValueChange={props.onChange} />
    </View>
  );
}

function Stepper(props: { label: string; value: number; step: number; min: number; max: number; unit: string; onChange: (v: number) => void }) {
  return (
    <View style={[S.row, S.item]}>
      <Text style={[S.text, { flex: 1 }]}>{props.label}</Text>
      <Button label="−" onPress={() => props.onChange(Math.max(props.min, props.value - props.step))} />
      <Text style={[S.title, { minWidth: 76, textAlign: 'center' }]}>{props.value} {props.unit}</Text>
      <Button label="+" onPress={() => props.onChange(Math.min(props.max, props.value + props.step))} />
    </View>
  );
}

function Field(props: { label: string; help: string; value: string; onChange: (v: string) => void }) {
  return (
    <View style={[S.item, { gap: 6 }]}>
      <Text style={S.text}>{props.label}</Text>
      <TextInput style={S.input} disableFullscreenUI value={props.value} onChangeText={props.onChange} autoCapitalize="none" autoCorrect={false} />
      <Text style={S.soft}>{props.help}</Text>
    </View>
  );
}

export function SettingsScreen(props: { onClose: () => void }) {
  const s = settings.use();
  return (
    <View style={S.screen}>
      <View style={S.row}>
        <IconButton icon="arrow-left" label="Retour" onPress={props.onClose} />
        <Text style={S.title}>Réglages</Text>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled">
        <View style={[S.item, { gap: 8 }]}>
          <Text style={S.text}>Ma position sur la carte : {VEHICLE_LABELS[s.vehicle]}</Text>
          <View style={[S.row, { flexWrap: 'wrap' }]}>
            {(Object.keys(VEHICLE_LABELS) as Vehicle[]).map((v) => (
              <Pressable
                key={v}
                accessibilityLabel={VEHICLE_LABELS[v]}
                onPress={() => saveSettings({ vehicle: v })}
                style={{ width: 64, height: 64, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: s.vehicle === v ? C.blue : C.line }}
              >
                {v === 'dot' ? <Text style={S.title}>●</Text> : <Image source={VEHICLE_IMAGES[v]} style={{ width: 52, height: 52 }} />}
              </Pressable>
            ))}
          </View>
        </View>
        <Stepper label="Volume des alertes" value={s.alertVolume} step={10} min={10} max={100} unit="%" onChange={(alertVolume) => saveSettings({ alertVolume })} />
        <Stepper label="Volume de la voix" value={s.voiceVolume} step={10} min={10} max={100} unit="%" onChange={(voiceVolume) => saveSettings({ voiceVolume })} />
        <View style={[S.item, { gap: 6 }]}>
          <Button label="Écouter" onPress={testSound} />
          <Text style={S.soft}>Ces volumes s'appliquent en proportion du volume multimédia de l'appareil.</Text>
        </View>
        <Toggle label="Zones de danger (Allemagne)" value={s.dangerZones} onChange={(dangerZones) => saveSettings({ dangerZones })} />
        <Text style={[S.soft, { paddingVertical: 6 }]}>
          En Allemagne, la loi (§ 23 al. 1c StVO) interdit au conducteur d’utiliser cette alerte en roulant.
        </Text>
        <Toggle label="Bip au-dessus de la limite" value={s.beep} onChange={(beep) => saveSettings({ beep })} />
        <Stepper label="Tolérance avant le bip" value={s.tolerance} step={1} min={0} max={15} unit="km/h" onChange={(tolerance) => saveSettings({ tolerance })} />
        <Toggle label="Grosse alarme" value={s.alarm} onChange={(alarm) => saveSettings({ alarm })} />
        <Stepper label="Alarme au-dessus de la limite de" value={s.alarmPercent} step={5} min={5} max={50} unit="%" onChange={(alarmPercent) => saveSettings({ alarmPercent })} />
        <Toggle label="Guidage vocal" value={s.voice} onChange={(voice) => saveSettings({ voice })} />
        <Toggle label="Éviter les péages" value={s.avoidTolls} onChange={(avoidTolls) => { saveSettings({ avoidTolls }); replan(); }} />
        <Toggle label="Éviter les autoroutes" value={s.avoidHighways} onChange={(avoidHighways) => { saveSettings({ avoidHighways }); replan(); }} />
        <View style={[S.item, { gap: 8 }]}>
          <Text style={S.text}>Gabarit du véhicule</Text>
          <View style={[S.row, { flexWrap: 'wrap' }]}>
            {(Object.keys(PRESETS) as Profile[]).map((p) => (
              <Button key={p} label={PRESETS[p].label} active={s.profile === p} onPress={() => { saveSettings({ profile: p, dimensions: PRESETS[p].dimensions }); replan(); }} />
            ))}
          </View>
          {s.profile !== 'car' && (
            <Text style={S.soft}>
              Les limites de gabarit viennent d’OpenStreetMap et peuvent manquer : les panneaux priment.
              {s.profile === 'truck' ? ' L’alarme de vitesse utilise les limites des voitures, pas celles des poids lourds.' : ''}
            </Text>
          )}
        </View>
        {s.profile !== 'car' && DIMENSIONS.map(([key, label, step, max, unit]) => (
          <Stepper key={key} label={label} value={s.dimensions[key]} step={step} min={step} max={max} unit={unit}
            onChange={(v) => { saveSettings({ dimensions: { ...s.dimensions, [key]: Math.round(v * 100) / 100 } }); replan(); }} />
        ))}
        <Field
          label="Enseignes de stations préférées"
          help="Séparées par des virgules, par exemple : Globus, Carrefour, Auchan. Vide = toutes."
          value={s.brandFilter}
          onChange={(brandFilter) => saveSettings({ brandFilter })}
        />
        <Field
          label="Clé Tankerkönig (prix en Allemagne)"
          help="Gratuite, à demander sur creativecommons.tankerkoenig.de."
          value={s.tankerKey}
          onChange={(tankerKey) => saveSettings({ tankerKey: tankerKey.trim() })}
        />
        <Field
          label="Clé TomTom (trafic sur toutes les routes)"
          help="Facultative et gratuite (developer.tomtom.com). Sans elle : autoroutes allemandes et routes nationales françaises seulement."
          value={s.tomtomKey}
          onChange={(tomtomKey) => saveSettings({ tomtomKey: tomtomKey.trim() })}
        />
        <Text style={[S.soft, { paddingVertical: 12 }]}>
          Cartes et données © contributeurs OpenStreetMap, OpenFreeMap. Itinéraires : Valhalla (FOSSGIS), Transitous.
          Prix : data.economie.gouv.fr, Tankerkönig (MTS-K). Trafic : Autobahn GmbH, Bison Futé, TomTom.
          La signalisation sur place prime toujours sur les informations de l’application.
        </Text>
        <Button label="Quitter l’application" color={C.red} onPress={() => void stop().then(() => BackHandler.exitApp())} />
      </ScrollView>
    </View>
  );
}
