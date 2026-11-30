# Monolio — 開発する人へ

English: [README.en.md](./README.en.md) / 使う人向けの案内: [../README.md](../README.md)

このフォルダ（`dev/`）に、ソース・テスト・道具・開発の文書が全部入っています。**npm のコマンドは、このフォルダの中で流します**（`cd dev`）。
リポジトリのいちばん上は使う人のもの（README・LICENSE・THIRD_PARTY_NOTICES・`docs/` の操作ガイドと機能見本）です。

| 場所 | 中身 |
|---|---|
| `editor-pwa/` | アプリ本体（ブラウザ版・PWA。デスクトップ版もこれを使う）と、テスト（`editor-pwa/test.mjs`・`editor-pwa/tests/`） |
| `src-tauri/` | デスクトップ版（Tauri。Windows の exe・Linux の .deb / AppImage） |
| `scripts/` | 道具（構成図・アイコン・絵文字の表を作る、公開用リポジトリへ写す など） |
| `sample/` | 機能見本の作り方と、添付の元ファイル（できた見本は `../docs/sample/` と `editor-pwa/sample/`） |
| `docs/` | 開発の文書（HANDOVER の §4 の中身・機能ごとの確かめ・保存形式・JS の構成図・古い変更の記録） |
| `HANDOVER.md` | 現状・作業の手順・設計の前提の索引（**ここが正**） |
| `CHANGELOG.md` | 版ごとの変更の記録 |
| `DESIGN_PRINCIPLES.md` | 設計原則 |
| `FEATURE_TEST_CHECKLIST.md` | 機能とテストの対応 |
| `APP_PURPOSE.md`・`NAME_ORIGIN.md` | アプリの目的・名前の由来 |

## 起動・ビルド方法

### ブラウザ / PWAで動かす

Node.js 20以降とnpmを用意し、このリポジトリの `dev/` フォルダで実行します。

```sh
cd dev
npm ci
npm run pwa:serve
```

ブラウザで [http://127.0.0.1:4173/](http://127.0.0.1:4173/) を開きます。

### Windowsのデスクトップ版をビルドする

上記のnpm依存に加えて、次の環境が必要です。

- Rust（stable、`x86_64-pc-windows-msvc`）
- Visual Studio Build Toolsの「C++によるデスクトップ開発」
- WebView2ランタイム（Windows 11は標準搭載）

```sh
npm run tauri:build
```

生成物：

- `src-tauri/target/release/Monolio.exe` — 実行ファイル
- `src-tauri/target/release/bundle/nsis/` — インストーラの出力先

開発中の起動は `npm run tauri:dev` です。
デスクトップ版も `editor-pwa/` のエディタを使用し、Tauriを介してファイルを開いたり保存したりします。
`src-tauri/stage-frontend.mjs` が配布用のファイルを収集し、テスト生成物の同梱を防ぎます。

### Linuxのデスクトップ版をビルドする

Ubuntuなどで、次の部品を入れてから同じ `npm run tauri:build` を実行します（Linuxだけの設定は `src-tauri/tauri.linux.conf.json`）。

```sh
sudo apt install -y build-essential curl wget file pkg-config libwebkit2gtk-4.1-dev libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf
```

生成物：

- `src-tauri/target/release/bundle/deb/` — .deb（`sudo apt install ./Monolio_1.0.0_amd64.deb` で入り、メニューに「Monolio」が出ます。外すのは `sudo apt remove monolio`）
- `src-tauri/target/release/bundle/appimage/` — AppImage（入れずに、実行できるようにして（`chmod +x`）そのまま起動します）

入れたアプリは `node src-tauri/linux-e2e.mjs /usr/bin/Monolio 画面.png` で、外から操作して確かめられます（手順は [HANDOVER.md](./HANDOVER.md) §4.44）。

### テスト

初回はテスト用のブラウザを準備します。

```sh
npm run pwa:browser
npm run pwa:test
```

テストは複数の組に分けて並列実行します。順番に実行する場合は `npm run pwa:test:serial` を使います。
確認項目は[機能テスト用メモ](./FEATURE_TEST_CHECKLIST.md)を参照してください。
