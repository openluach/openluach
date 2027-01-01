<p align="center"><img src="docs/logo/logo.svg" alt="" width="110" /></p>
<h1 align="center">OpenLuach</h1>
<p align="center"><b>The synagogue display board, free for every shul.</b></p>
<p align="center" dir="rtl"><b>לעילוי נשמת הילד נתן יוסף בן יהודית ולירון שמעוני</b></p>
<p align="center"><a href="https://openluach.com/en/">Website</a> · <b>English</b> · <a href="README.fr.md">Français</a> · <a href="README.he.md">עברית</a></p>

![The board, with a sample synagogue](docs/images/classique.webp)

OpenLuach turns a TV into your synagogue's board: prayer times, zmanim, shiurim, yahrzeits and announcements. It runs on an Android TV or TV box, and everything is computed on the device itself.

- **Works offline.** No internet is needed for daily use.
- **Managed from a phone.** The box serves its own admin page on the synagogue's Wi-Fi, opened with a code shown on the TV.
- **No account, no subscription, no ads.** Your data stays on the box, and a full backup fits in one file.
- **Internet access, if you want it.** Off by default. Once turned on, you can edit the board from anywhere; everything is encrypted between the phone and the TV, and [the relay](relay/README.md) keeps nothing.
- **Updates itself.** At a quiet time, never on Shabbat, holidays or the day before; the board then reopens. It can be turned off.
- **Hebrew, French and English**, for landscape and portrait screens.

**In production. OpenLuach is free for every synagogue.** It runs on Android TV sets and boxes (Android 7 and up), with no internet needed for daily use, no subscription and no ads.

**[Download the app](https://openluach.com/en/download/)**: the page explains the installation step by step. You can also [build it yourself](#build-the-app).

For halachic times, ask your rabbi which opinions to follow.

## What it shows

| | |
|---|---|
| **Times** | Zmanim for your city, candle lighting, end of Shabbat |
| **Prayers and shiurim** | Weekdays, Shabbat, each holiday and fast; at a fixed time or relative to the sun |
| **Calendar** | Hebrew date, parasha, daf yomi, omer, holidays |
| **Community** | Yahrzeits, announcements, urgent alerts, halacha, events, sponsors |

| Jerusalem theme | Night theme |
|---|---|
| ![Jerusalem theme](docs/images/jerusalem.webp) | ![Night theme](docs/images/nuit.webp) |
| **Shabbat screen** | **Light theme** |
| ![Shabbat screen](docs/images/chabbat.webp) | ![Light theme](docs/images/clair.webp) |

<p align="center"><img src="docs/images/telephone.webp" alt="The admin page on a phone" width="260" /></p>

## Build the app

You need Java 21, the Android SDK (`ANDROID_HOME`), Node 22 and pnpm. The calendar engine, [jewcal](https://github.com/openluach/jewcal), must sit next to this folder.

```bash
git clone https://github.com/openluach/jewcal.git
git clone https://github.com/openluach/openluach.git
cd openluach
pnpm install
cd android && ./gradlew :app:assembleDebug
```

The app is written to `android/app/build/outputs/apk/debug/`. It installs on Android 7 and later.

## Try it on a computer

```bash
pnpm --filter @openluach/display build
pnpm --filter @openluach/admin build
cd android && ./gradlew :board:runBoard
```

The console prints the addresses of the board and the admin page, and the pairing code.

## How it is organised

| Folder | Contents |
|---|---|
| `android/app` | The Android app: shows the board and starts the local server |
| `android/board` | The board in plain Kotlin: times, settings, API, backup |
| `android/jewcal` | Compiles the sources of the jewcal engine |
| `web/display` | The synagogue screen (React) |
| `web/admin` | The admin page (React) |
| `web/shared` | TypeScript types generated from `api/openapi.yaml` |
| `tests/e2e` | Tests in a real browser, against the box's server |

More detail, in French: [android/README.md](android/README.md) and the [backup format](docs/backup-format.md).

## Contributing

Bug reports, translations and ideas are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[AGPL-3.0](LICENSE), with an author attribution to keep: see [NOTICE.md](NOTICE.md). The name and logo may not be used for modified versions. The app uses open source libraries; their licences are listed in [bibliotheques.txt](web/admin/public/bibliotheques.txt).

> OpenLuach, créé par Lirone Chimoni — לעילוי נשמת הילד נתן יוסף בן יהודית ולירון שמעוני
