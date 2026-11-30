# Monolio — for developers

日本語: [README.md](./README.md) / For users: [../README.en.md](../README.en.md)

This folder (`dev/`) holds the source, tests, tools and development notes. **Run npm commands inside this folder** (`cd dev`).
The top of the repository is for users (README, LICENSE, THIRD_PARTY_NOTICES, and the user guide and feature tour in `docs/`).

| Path | Contents |
|---|---|
| `editor-pwa/` | The app (browser / PWA; the desktop app uses it too) and the tests (`editor-pwa/test.mjs`, `editor-pwa/tests/`) |
| `src-tauri/` | The desktop app (Tauri: Windows exe, Linux .deb / AppImage) |
| `scripts/` | Tools (architecture map, icons, emoji table, copying to the public repository, and so on) |
| `sample/` | How the feature tour is built, and its attachment sources (the built tour is in `../docs/sample/` and `editor-pwa/sample/`) |
| `docs/` | Development notes (Japanese) |
| `HANDOVER.md`, `CHANGELOG.md`, `DESIGN_PRINCIPLES.md`, `FEATURE_TEST_CHECKLIST.md`, `APP_PURPOSE.md`, `NAME_ORIGIN.md` | Development documents (Japanese) |

## Run and build

### Run in a browser / as a PWA

Prepare Node.js 20 or later and npm, then run this in the `dev/` folder of this repository.

```sh
cd dev
npm ci
npm run pwa:serve
```

Open [http://127.0.0.1:4173/](http://127.0.0.1:4173/) in a browser.

### Build the Windows desktop app

In addition to the npm dependencies above, you need:

- Rust (stable, `x86_64-pc-windows-msvc`)
- Visual Studio Build Tools with "Desktop development with C++"
- The WebView2 runtime (included with Windows 11)

```sh
npm run tauri:build
```

Output:

- `src-tauri/target/release/Monolio.exe` — the executable
- `src-tauri/target/release/bundle/nsis/` — where the installer is written

During development, start it with `npm run tauri:dev`.
The desktop app also uses the editor in `editor-pwa/`, and opens and saves files through Tauri.
`src-tauri/stage-frontend.mjs` gathers the files for distribution and keeps test output from being bundled.

### Build the Linux desktop app

On Ubuntu and similar systems, install the following packages and then run the same `npm run tauri:build` (Linux-only settings are in `src-tauri/tauri.linux.conf.json`).

```sh
sudo apt install -y build-essential curl wget file pkg-config libwebkit2gtk-4.1-dev libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf
```

Output:

- `src-tauri/target/release/bundle/deb/` — a .deb (install with `sudo apt install ./Monolio_1.0.0_amd64.deb`; "Monolio" appears in the menu. Remove with `sudo apt remove monolio`)
- `src-tauri/target/release/bundle/appimage/` — an AppImage (do not install it; make it executable (`chmod +x`) and start it as it is)

You can check an installed app by driving it from outside with `node src-tauri/linux-e2e.mjs /usr/bin/Monolio screenshot.png` (see [HANDOVER.md](./HANDOVER.md) §4.44 (Japanese) for the steps).

### Tests

The first time, prepare the browser used for tests.

```sh
npm run pwa:browser
npm run pwa:test
```

The tests are split into several groups and run in parallel. To run them one after another, use `npm run pwa:test:serial`.
For what is checked, see the [feature test notes](./FEATURE_TEST_CHECKLIST.md) (Japanese).
