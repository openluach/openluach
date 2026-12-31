# OpenLuach pour Android TV

Le tableau d'openluach dans une seule application, pour box et télés Android (7 et plus). Tout est calculé sur l'appareil : aucune connexion n'est nécessaire.

## Organisation

- `jewcal/` : compile les sources du projet [jewcal](https://github.com/openluach/jewcal) voisin, sans le modifier. Son emplacement se règle avec `jewcal.dir` dans `gradle.properties`.
- `board/` : contenu du tableau et serveur local, en Kotlin sans Android.
- `app/` : l'application, qui montre les écrans React de `web/display` et embarque l'administration de `web/admin`.

Le serveur de l'écran n'écoute que sur `127.0.0.1`. Celui de l'administration est ouvert au réseau local, sur le port 8080 (8081 ou 8082 s'il est pris).

## Construire

Il faut le JDK 21, le SDK Android et pnpm (`pnpm install` à la racine du dépôt).

```bash
cd android
./gradlew :board:test            # tests, sans appareil
./gradlew :app:assembleDebug     # app/build/outputs/apk/debug/app-debug.apk
./gradlew :board:runBoard        # le tableau dans le navigateur de l'ordinateur
```

`runBoard` lance aussi l'administration et écrit son adresse et le code d'appairage dans la console. Il accepte une date simulée : `/api/display/data?now=2027-04-21T18:00:00Z`.

## Utiliser

La touche OK ou Menu de la télécommande ouvre les réglages : nom, ville, langue, allumage, sortie de Chabbat, sens de l'écran.

Si l'horloge de l'appareil est manifestement fausse, les horaires sont masqués.

## Ouvrir au démarrage

Le tableau s'ouvre tout seul quand la box s'allume. On le coupe dans les réglages de la télé : « Ouvrir au démarrage de la box ».

- Il faut avoir ouvert l'application au moins une fois : avant, Android ne la prévient pas du démarrage.
- Depuis Android 10, il faut autoriser une fois « Afficher par-dessus les autres applis ». L'application le propose au premier lancement. Redémarrer ensuite la box une fois par son menu : débranchée trop vite, elle oublie l'autorisation. Si la box n'a pas cette page : `adb shell appops set com.openluach.tv SYSTEM_ALERT_WINDOW allow`.
- Certaines box refusent cette autorisation (peu de mémoire) ou retardent les applications au démarrage (économie d'énergie). À vérifier sur chaque modèle, en coupant puis en remettant le courant une fois ce redémarrage fait.

## Administrer depuis un téléphone

1. Sur la télé : touche OK, puis « Gérer depuis le téléphone ». L'adresse et un code s'affichent.
2. Sur un téléphone du même Wi-Fi : ouvrir l'adresse, taper le code. Une fois suffit.

On y change le thème, la mise en page, les réglages, les offices, les hazkarot, les annonces, les alertes, la halakha, les événements et les sponsors ; l'écran suit aussitôt. La page « Appareils » retire un téléphone perdu. Si l'heure du tableau et celle du téléphone diffèrent d'une minute ou plus, un avertissement le dit.

Au premier démarrage, un fichier `board.ln.json` de l'ancien service est repris une seule fois.

Les offices se règlent pour la semaine, Chabbat et chaque fête ou jeûne : heure fixe, selon le soleil, ou sans heure.

À savoir :

- La liaison est en HTTP, sans chiffrement : quelqu'un qui espionne le Wi-Fi peut lire les échanges et prendre la main. Préférer un Wi-Fi protégé, distinct de celui des visiteurs.
- Si l'adresse de la box change, il faut appairer de nouveau. Réserver son adresse dans le routeur l'évite.
- Si deux personnes modifient la même fiche en même temps, la dernière l'emporte.

## Pas encore fait

- Lever et coucher visibles (relief).
- Hiloulot.
