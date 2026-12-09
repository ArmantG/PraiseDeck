# PraiseDeck

PraiseDeck is a free desktop church presentation app built with SvelteKit, Svelte 5, Electron, and local SQLite storage.

## About This Project

PraiseDeck was built to solve a personal need and is shared freely for anyone who wants to use it or build on it. It isn't the flashiest presentation app out there, and there's probably not going to be heavy ongoing development—it's just functional, straightforward, and solves the problem.

If you run into a major bug, feel free to open an Issue. If you want new features or want to customize how it works for your church, you are more than welcome to fork the repository and make it your own.

## Support

PraiseDeck is completely free and open source, with no paid tiers or support obligations. If it has been helpful for your church and you'd like to leave a voluntary tip, you can support the project via:

- **[Paystack](https://paystack.shop/pay/praisedeck)** — ZAR / international cards, no account required
- **[GitHub Sponsors](https://github.com/sponsors/ArmantG)** — one-time or monthly sponsorship

## Features

- **Service Planning:** Save service orders with songs, Bible passages, custom slide groups, and media items, plus reusable service templates and a one-click demo service.
- **Song Library & Arrangements:** Reusable song sections, bulk import (CCLI SongSelect `.usr` and `.txt`, OpenLyrics/OpenLP XML, ChordPro, plain text, multi-song files separated by `---` with duplicate review), an optional one-click pack of 30 public-domain starter hymns, and per-service song section ordering without altering the library song.
- **Bible Library & Search:** Ships with the public-domain King James Version (66 books, installed on first launch), supports importing OSIS, Zefania, OpenSong, and simple Bible XML files, and provides quick reference search (`John 3`, `John 3:16`, `Jn 3.16`, `Matt 5:1-12`, `Psalm 23`).
- **Media & Subtitles:** Manage images, video, and audio, attach SRT/WebVTT subtitles, catch missing media in Readiness checks, and relink moved files.
- **Live Output Window:** Frameless projection window with multi-display targeting, fullscreen with `Escape` recovery, plus `Blank`, `Hide`, `Freeze`, `Logo`, and `Test Pattern` controls. Operator theme changes never leak onto live slides.
- **Stage Display:** Separate confidence monitor window for singers and musicians showing the current slide, next slide, and a live clock.
- **Rehearsal Mode:** Step through a service order and cues during practice without sending anything to the live projector.
- **Presenter Notes & Slide Editing:** Markdown reading view with a countdown timer, alongside service-specific slide editing and side-by-side cue and live previews.
- **Backups, Portability & Console Themes:** Pre-service Readiness checks, portable `.praisedeck-service` and full-library `.praisedeck-backup` archives, local-only crash notices and diagnostics export, GitHub release update notices, and neutral Dark and Light operator themes.

## Limitations

- **Unsigned installers (macOS & Windows):** Builds are not code-signed, so macOS Gatekeeper and Windows SmartScreen require a one-time manual approval on first launch.
- **No automatic updates:** PraiseDeck checks GitHub Releases for newer versions and shows an in-app notice. Updating means downloading the latest installer and replacing the app (your local database and services stay intact).
- **Offline, single-machine only:** No cloud sync, multi-user collaboration, or phone remote control.
- **No broadcast I/O:** No NDI, Syphon, MIDI/OSC triggers, or multi-track audio playback.
- **Bundled Bible translation:** Only the public-domain KJV is bundled; other translations must be imported from XML files you are licensed to use.
- **Legacy Windows 8.1 build:** Uses Electron 22 without upstream runtime security updates; test on the church machine before service use.

## Installation

### macOS (Apple Silicon — unsigned app)

Because the macOS app is not signed with an Apple Developer certificate, macOS blocks it the first time you open it. Approve it once:

1. Download the `.dmg` file from the **Releases** page and open it.
2. Drag **PraiseDeck** into your **Applications** folder.
3. Open **PraiseDeck** from Applications. macOS will show a security warning saying it cannot verify the developer. Click **Done** or **Cancel** (do **not** click Move to Trash).
4. Open **System Settings → Privacy & Security** and scroll down to the **Security** section.
5. Next to the message about **PraiseDeck**, click **Open Anyway**.
6. Authenticate with Touch ID or your Mac password, then click **Open** to confirm.

After this one-time approval, PraiseDeck opens normally. To update later, replace the app in Applications; your songs, Bibles, and services are stored separately and preserved.

### Windows (10 / 11 and legacy Windows 8.1)

1. Download the Windows `.exe` installer from the **Releases** page (use the legacy build only for Windows 8.1).
2. Run the installer. If Windows SmartScreen says _"Windows protected your PC"_, click **More info**, then **Run anyway**.

### Linux (x64 AppImage)

1. Download the `.AppImage` from the **Releases** page.
2. Make it executable (`chmod +x PraiseDeck-*.AppImage`) and run it.

## Data, Backup & Bible Import Notes

PraiseDeck stores data locally in SQLite under the Electron user data directory. Use the in-app backup and restore controls before risky edits or when moving to a new computer.

- Export a single service as a `.praisedeck-service` archive to carry its service order, song snapshots, slides, and referenced media and subtitles to another computer.
- Export a `.praisedeck-backup` archive to back up the entire library and its referenced media.
- Run **Readiness** on the destination computer before presenting to confirm displays and media links.
- Only import Bible XML files that you are licensed to use. Supported formats are Zefania, OSIS, OpenSong, and simple lowercase Bible XML.

## Development

Install dependencies (Node 24 and pnpm 12):

```sh
pnpm install
```

Run the browser development server:

```sh
pnpm dev
```

Run the Electron desktop app in development:

```sh
pnpm dev:electron
```

## Verification

Focused development checks:

```sh
pnpm run check
pnpm run lint
pnpm run build
pnpm run smoke:runtime
```

Full release verification gate (unit tests, type-check, lint, build, Playwright Electron e2e tests, and runtime smoke check):

```sh
pnpm run release:verify
```

## Packaging & Releases

Package an installer for the current platform:

```sh
pnpm run package
```

Common platform targets:

```sh
pnpm run package:mac:arm64:dmg
pnpm run package:win:x64
pnpm run package:linux:x64:appimage
```

Merging a synced PR into `main` on `ArmantG/PraiseDeck` automatically runs **Desktop Release Builds** whenever `package.json` has a new version without an existing GitHub Release (building Windows 10/11, legacy Windows 8.1, macOS Apple Silicon, and Linux x64 AppImage installers), or it can be run manually via `workflow_dispatch`.
