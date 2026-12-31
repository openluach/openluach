# Format de sauvegarde d'openluach

Un seul fichier zip contient tout ce que la synagogue a réglé et saisi. Le code de référence est
`android/board/src/main/kotlin/com/openluach/board/Backup.kt`, vérifié par `BackupTest.kt`.

## Contenu

| Fichier | Rôle |
|---|---|
| `openluach.json` | tout, sauf les images (UTF-8, 16 Mo au plus) |
| `media/<numéro>.jpg` ou `.png` | les images des annonces et le logo (3 Mo et 4096 pixels de côté au plus) |

```json
{
  "format": "openluach-backup",
  "version": 3,
  "created_at": "2026-12-31T08:00:00Z",
  "site": { "name": "…", "city_id": "jerusalem", "layout": { }, "day_times": ["sunset"] },
  "content": {
    "prayers": [], "hazkarot": [], "announcements": [], "urgent-alerts": [],
    "halakha": [], "events": [], "sponsors": []
  }
}
```

- `site` : les champs de `SiteConfig` que la box enregistre (nom, lieu, allumage, sortie, langue, thème, mise en page, horaires du jour, comptes à rebours, écran de Chabbat, Omer et Hanouka) ;
  `logo_media_id` désigne le logo dans `media/`.
- `content` : pour chaque liste, les entrées telles que l'API les rend, avec `id` et `created_at` ; en plus `sort_order` pour les
  offices et `dismissed_at` pour une alerte arrêtée. Les numéros sont uniques dans tout le fichier.
- Une annonce désigne son image par `image_media_id`, le numéro du fichier dans `media/`.

**N'y sont jamais :** les appareils associés, leurs jetons, le code d'association, l'état de l'horloge.

**Le fichier n'est pas chiffré et contient des noms de personnes** (hazkarot, sponsors) : il ne se publie pas.

## Lecture

Tout est vérifié avant la moindre écriture, sommes de contrôle du zip comprises.

| Cas | Réponse |
|---|---|
| fichier coupé, modifié, réglage impossible, numéro en double | refus : `backup_damaged` |
| zip sans `openluach.json`, ou autre `format` | refus : `not_a_backup` |
| `version` plus grande que celle connue | refus : `backup_too_new` |
| entrée que cette version ne sait pas reprendre | laissée de côté et annoncée : `not_supported` |
| image absente du fichier | annonce ou synagogue reprise sans son image, et annoncée : `image_missing` |
| liste absente | vide |

La restauration **remplace** tout ; elle ne mélange pas. Si une autre image porte déjà le même numéro sur la box, celle du
fichier en reçoit un nouveau.

## Retour en arrière et coupure de courant

L'état d'avant est gardé dans le même format (`backup/previous.zip` sur la box) : revenir en arrière est une restauration de plus,
qu'on peut donc défaire aussi. La restauration en cours est gardée dans `backup/pending.zip` et reprise au démarrage si le courant
a été coupé.

## Faire évoluer le format

- Augmenter `version` dès qu'une box plus ancienne perdrait quelque chose : nouveau champ, nouvelle liste, sens changé.
- Une box récente doit toujours lire les versions précédentes : un champ ajouté a une valeur par défaut.

## Versions

- **3** : écran pendant Chabbat et les fêtes, écrans du Omer et de Hanouka (`site.shabbat_mode`, `site.evenings`).
- **2** : logo et comptes à rebours (`site.logo_media_id`, `site.countdowns`).
- **1** : première version.
