# PraiseDeck

PraiseDeck is a desktop presentation operator app for church services. It combines a SvelteKit 3/Svelte 5 operator UI with Electron, local SQLite storage, service planning, song and Bible content, media playback, and a separate live output window.

## Current Feature Set

- Saved service plans with songs, Bible passages, custom slide groups, and media items.
- Separate operator and live output windows, including display selection, fullscreen, blank, hide, freeze, logo, and test pattern modes.
- Song library with reusable sections and service snapshots.
- Bible XML import for Zefania, OSIS, OpenSong, and simple lowercase Bible XML formats.
- Bible reference search for verse ranges and chapter references such as `John 3`, `John 3:16`, `Jn 3.16`, `Matt 5:1-12`, and `Psalm 23`.
- Media library for images, video, and audio, including relinking, missing-file readiness checks, and subtitle support for SRT/WebVTT.
- Presenter notes with a private reading view and a countdown, plus service-specific slide editing and side-by-side cue and live previews.
- Readiness checks, diagnostics export, database backup/restore, design asset import/export, and desktop packaging for macOS, Windows, legacy Windows, and Linux.


## Development

Install dependencies:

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

Use the focused checks while developing:

```sh
pnpm run check
pnpm run lint
pnpm run build
pnpm run smoke:runtime
```

The release gate runs unit tests, Svelte checks, linting, Playwright, and the Electron runtime smoke:

```sh
pnpm run release:verify
```

## Packaging

Package the current platform:

```sh
pnpm run package
```

Common platform targets:

```sh
pnpm run package:mac:arm64:dmg
pnpm run package:win:x64
pnpm run package:linux:x64:appimage
```

## GitHub Desktop Releases

To publish a new GitHub release with all installer builds, run this from a clean `main`
checkout:

```sh
pnpm run release:github -- 0.0.3
```

That command runs the local release gate, bumps `package.json`, commits the version bump,
creates and pushes `v0.0.3`, then the GitHub `Desktop Release Builds` workflow builds
and uploads Windows, legacy Windows, macOS Apple Silicon, and Linux installers.

Use `--skip-local-verify` only when the same checks have already passed locally.

## Data And Portability Notes

PraiseDeck stores data locally in SQLite under the Electron user data directory. Use the in-app backup and restore controls before risky changes or before moving to a new machine.

Export a single service as a `.praisedeck-service` archive to carry its service order, song snapshots, slides, and referenced media and subtitles to another computer. Use a `.praisedeck-backup` for the whole library and its referenced assets. Legacy JSON bundles may require relinking. Run Readiness on the destination computer before presenting.

## Bible Import Notes

Only import Bible XML files that you are licensed to use. Supported formats are Zefania, OSIS, OpenSong, and simple lowercase Bible XML. If an import fails, use Diagnostics from the app and keep a small sample fixture for a regression test before changing the parser.
