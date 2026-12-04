// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// Copies only the runtime assets of the PWA into src-tauri/frontend so the
// installer does not ship the test artifacts under editor-pwa/out.
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { hasCspMeta, stripCspMeta } from "./strip-csp-meta.mjs";

const SOURCE = resolve("editor-pwa");
const TARGET = resolve("src-tauri/frontend");
const DESKTOP_SOURCE = resolve("src-tauri");
const ASSETS = [
  "index.html",
  "tabs.html",
  "tabs.js",
  "tabs.css",
  "style.css",
  "app.js",
  "tex-math.js",
  "table-model.js",
  "table-formula.js",
  "chart.js",
  "document-check.js",
  "foreign-paste.js",
  "suggest-diff.js",
  "code-highlight.js",
  "page-graph.js",
  "mesh-viewer.js",
  "diagram.js",
  "diagram-editor.js",
  "markdown.js",
  "draft-store.js",
  "document-format.js",
  "document-style.js",
  "emoji-data.js",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-maskable.svg",
  // デスクトップ版では SW を使わない(app.js が登録せず、残りは外す)が、右下のバージョン表示がこのファイルの版数文字列を読むので同梱する。
  "service-worker.js",
  "vendor/mermaid/mermaid.min.js",
  "vendor/mermaid/LICENSE",
  "sample/monolio-features.html",
  "guide/usage.md",
  // ライセンス(Issue #234)。File メニューの「ライセンス情報…」が読む。
  "legal/LICENSE.txt",
  "legal/THIRD_PARTY_NOTICES.txt",
];
// Rust の部品の表記はデスクトップ版にだけ入る(ブラウザ版には無い)。元は src-tauri/legal/。
const DESKTOP_ONLY = ["legal/DESKTOP_THIRD_PARTY_NOTICES.txt"];

await rm(TARGET, { recursive: true, force: true });
for (const asset of ASSETS) {
  const to = join(TARGET, asset);
  await mkdir(dirname(to), { recursive: true });
  await cp(join(SOURCE, asset), to, { recursive: true });
}
for (const asset of DESKTOP_ONLY) {
  const to = join(TARGET, asset);
  await mkdir(dirname(to), { recursive: true });
  await cp(join(DESKTOP_SOURCE, asset), to);
}
// ブラウザ版の CSP の meta は外す(exe の CSP は tauri.conf.json が正。理由は strip-csp-meta.mjs)。
// 外せなかったら同梱を止める(meta が残ると、exe で保存・開くが CSP で止まる)。
for (const page of ["index.html", "tabs.html"]) {
  const staged = join(TARGET, page);
  const stripped = stripCspMeta(await readFile(staged, "utf8"));
  if (hasCspMeta(stripped)) throw new Error("stage-frontend: CSP の meta を " + page + " から外せませんでした");
  await writeFile(staged, stripped, "utf8");
}
console.log(`staged ${ASSETS.length + DESKTOP_ONLY.length} files into ${TARGET}`);
