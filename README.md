# GPSSecure

GPS Android (React Native / Expo) pour la France et l'Allemagne : voiture, piéton, train.

## Installer l'APK

Copiez `GPSSecure.apk` sur l'autoradio ou le téléphone (clé USB, câble, messagerie),
ouvrez-le et autorisez l'installation depuis une source inconnue. Au premier lancement,
autorisez la localisation **précise** et les notifications. Android 7 minimum.

## Fonctions

- Vitesse actuelle et limite de la route (OpenStreetMap). « ? » : limite non renseignée, aucune alarme.
- Bip au-dessus de la limite + tolérance (3 km/h), répété toutes les 30 s.
- Grosse alarme au-delà de la limite + 10 %. Seuils et activation dans **Réglages** ; bouton **Son** pour tout couper.
- Itinéraire voiture / piéton avec guidage vocal en français et recalcul ; train avec horaires, voies et retards.
- Travaux, routes barrées, accidents sur le trajet, avec bouton **Contourner**.
- Stations-service par carburant, avec prix, filtre supermarchés ou enseignes, et « Sur mon trajet ».
- Appui long sur la carte pour choisir une destination.
- **Commande vocale** (bouton micro) : « aller à Forbach », « étape Metz », « station-service », « restaurant ».
  Utilise la reconnaissance vocale d'Android (application Google ou équivalent).
- **Route barrée** : bouton barrière pendant le guidage (ou « route barrée » au micro, ou appui long
  sur le trajet) ; l'application cherche une déviation.
- En mode **piéton**, un faisceau montre où pointe le téléphone (tenu à plat) et la carte pivote avec.
- **Étapes** (voiture et piéton) : ville, adresse, station-service ou restaurant.
- Option d'éviter les autoroutes ou les péages (préférence forte : parfois impossible).
- **Gabarit** (fourgon, camping-car, poids lourd) : hauteur, largeur, longueur, poids, selon les données OpenStreetMap.
- Icône de position au choix (voitures, piéton, point) dans **Réglages**.
- Bouton **Conduite** : affichage réduit à la vitesse et à la limite ; toucher l'écran pour revenir.
- Volume des alertes et de la voix réglable.
- **Zones de danger** en Allemagne (contrôles fixes d'OpenStreetMap, pas de signalements en direct).
  La loi allemande (§ 23 al. 1c StVO) interdit au conducteur d'utiliser cette alerte en roulant ; désactivable.

## Clés gratuites facultatives (Réglages)

| Clé | Sans elle | Où la demander |
|-----|-----------|----------------|
| Tankerkönig | pas de prix en Allemagne (stations affichées sans prix) | https://creativecommons.tankerkoenig.de |
| TomTom | trafic limité aux autoroutes allemandes et aux routes nationales françaises | https://developer.tomtom.com |

## Limites connues

- Une connexion Internet est nécessaire (pas de cartes hors ligne).
- Android Auto (`modules/android-auto/`) : carte, trajet, vitesse, limite, alertes, guidage et recherche.
  - L'application du téléphone doit être ouverte : c'est elle qui calcule, la voiture affiche.
  - Android Auto n'affiche en voiture, en principe, que les applications de ce type installées par le Play Store (un test interne suffit).
  - Essai sur ordinateur : simulateur « Desktop Head Unit » de Google, avec le téléphone branché en USB.
  - Jamais essayé avec un véritable écran Android Auto pour l'instant.
- Les services gratuits utilisés sont prévus pour un usage personnel, pas pour une diffusion à grande échelle.
- L'APK est signé avec la clé de développement : suffisant pour un usage personnel, pas pour le Play Store.
- La signalisation sur place prime toujours.

## Développement

```sh
npm install
npm test              # logique (alarmes, limites, géométrie)
npm run typecheck
npm run live-check    # services en ligne
npm run apk           # compile android/app/build/outputs/apk/release/app-release.apk
```

Sous Windows, la compilation demande les chemins longs activés et CMake 3.31.6
(`sdkmanager "cmake/3.31.6"`).

## Play Store (test interne, usage personnel)

- `npm run bundle` produit `android/app/build/outputs/bundle/release/app-release.aab`.
- Il est signé avec la clé de `credentials/` : **sauvegardez ce dossier**, ne le partagez jamais.
- Avant chaque nouvel envoi, augmentez `expo.android.versionCode` dans `app.json`.
