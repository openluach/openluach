<p align="center"><img src="docs/logo/logo.svg" alt="" width="110" /></p>
<h1 align="center">OpenLuach</h1>
<p align="center"><b>Le tableau de la synagogue, gratuit pour toutes.</b></p>
<p align="center" dir="rtl"><b>לעילוי נשמת הילד נתן יוסף בן יהודית ולירון שמעוני</b></p>
<p align="center"><a href="https://openluach.com/fr/">Site</a> · <a href="README.md">English</a> · <b>Français</b> · <a href="README.he.md">עברית</a></p>

![Le tableau, avec une synagogue d'exemple](docs/images/classique.webp)

OpenLuach transforme une télé en tableau de synagogue : offices, horaires du jour, cours, azkarot et annonces. Il s'installe sur une télé ou un boîtier Android TV, et tout est calculé sur l'appareil.

- **Sans internet.** Aucune connexion n'est nécessaire au quotidien.
- **Géré depuis un téléphone.** Le boîtier ouvre sa propre page de gestion sur le Wi-Fi de la synagogue, avec un code affiché sur la télé.
- **Sans compte, sans abonnement, sans publicité.** Les données restent sur le boîtier ; une sauvegarde complète tient dans un fichier.
- **Accès par internet, si on le veut.** Éteint au départ. Une fois activé, on modifie le tableau de n'importe où ; tout est chiffré entre le téléphone et la télé, et [le relais](relay/README.md) ne garde rien.
- **Se met à jour tout seul.** À un moment calme, jamais pendant Chabbat et les fêtes ni la veille ; puis le tableau se rouvre. On peut l'arrêter.
- **En hébreu, français et anglais**, pour écran horizontal ou vertical.

**En production. OpenLuach est gratuit pour toutes les synagogues.** Il fonctionne sur les télés et boîtiers Android TV (Android 7 et plus), sans internet au quotidien, sans abonnement et sans publicité.

**[Télécharger l'application](https://openluach.com/fr/telecharger/)** : la page explique l'installation pas à pas. On peut aussi [la construire soi-même](#construire-lapplication).

Pour les horaires, demandez à votre rav quels avis suivre.

## Ce qu'il affiche

| | |
|---|---|
| **Horaires** | Zmanim de votre ville, allumage, sortie de Chabbat |
| **Offices et cours** | Semaine, Chabbat, chaque fête et jeûne ; à heure fixe ou selon le soleil |
| **Calendrier** | Date hébraïque, paracha, daf yomi, omer, fêtes |
| **Communauté** | Azkarot, annonces, alertes, halakha, événements, donateurs |

| Décor Jérusalem | Décor nuit |
|---|---|
| ![Décor Jérusalem](docs/images/jerusalem.webp) | ![Décor nuit](docs/images/nuit.webp) |
| **Écran de Chabbat** | **Décor clair** |
| ![Écran de Chabbat](docs/images/chabbat.webp) | ![Décor clair](docs/images/clair.webp) |

<p align="center"><img src="docs/images/telephone.webp" alt="La page de gestion sur un téléphone" width="260" /></p>

## Construire l'application

Il faut Java 21, le SDK Android (`ANDROID_HOME`), Node 22 et pnpm. Le moteur de calendrier, [jewcal](https://github.com/openluach/jewcal), doit se trouver à côté de ce dossier.

```bash
git clone https://github.com/openluach/jewcal.git
git clone https://github.com/openluach/openluach.git
cd openluach
pnpm install
cd android && ./gradlew :app:assembleDebug
```

L'application se trouve dans `android/app/build/outputs/apk/debug/`. Elle s'installe sur Android 7 et plus.

## Essayer sur un ordinateur

```bash
pnpm --filter @openluach/display build
pnpm --filter @openluach/admin build
cd android && ./gradlew :board:runBoard
```

Les adresses du tableau et de la page de gestion s'affichent dans la console, avec le code. `BOARD_PORT` et `BOARD_DATA` changent le port et le dossier de données. Ajoutez `?now=2027-01-08T14:00:00Z` à `/api/display/data` pour voir un autre moment.

## Organisation

| Dossier | Contenu |
|---|---|
| `android/app` | L'application Android : montre le tableau et lance le serveur local |
| `android/board` | Le tableau en Kotlin, sans Android : horaires, réglages, API, sauvegarde |
| `android/jewcal` | Compile les sources du moteur jewcal |
| `web/display` | L'écran de la synagogue (React) |
| `web/admin` | La page de gestion (React) |
| `web/shared` | Les types TypeScript tirés de `api/openapi.yaml` |
| `tests/e2e` | Les tests dans un vrai navigateur, contre le serveur du boîtier |

Pour aller plus loin : [android/README.md](android/README.md) et le [format des sauvegardes](docs/backup-format.md).

## Participer

Signalements, traductions et idées sont bienvenus : voir [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[AGPL-3.0](LICENSE), avec une mention d'auteur à conserver : voir [NOTICE.md](NOTICE.md). Une version modifiée ne peut pas reprendre le nom ni le logo. L'application utilise des bibliothèques libres, dont les licences sont dans [bibliotheques.txt](web/admin/public/bibliotheques.txt).

> OpenLuach, créé par Lirone Chimoni — לעילוי נשמת הילד נתן יוסף בן יהודית ולירון שמעוני
