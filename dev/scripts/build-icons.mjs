// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// アプリのアイコン(editor-pwa/icons/icon.svg)から、デスクトップ版のアイコン(src-tauri/icons/ の PNG・ico・icns)を作る(Issue #284)。
// 使い方: node scripts/build-icons.mjs。絵を変えたら icon.svg(と、切り抜き用の icon-maskable.svg)を直して、これを流し直す。
// tauri の `tauri icon` は Windows でしか動かない(node_modules に入っているのが Windows 用の部品だけ)ので、テストと同じ Chrome で SVG を各サイズに描き、ico・icns は PNG を束ねて自分で書く。作るファイルの名前と大きさは、tauri の `tauri icon` が作るものと同じ。

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { chromePath } from "../editor-pwa/tests/lib.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(ROOT, "editor-pwa", "icons", "icon.svg");
const OUT = join(ROOT, "src-tauri", "icons");

const PNGS = {
  "32x32.png": 32,
  "64x64.png": 64,
  "128x128.png": 128,
  "128x128@2x.png": 256,
  "icon.png": 512,
  "StoreLogo.png": 50,
  "Square30x30Logo.png": 30,
  "Square44x44Logo.png": 44,
  "Square71x71Logo.png": 71,
  "Square89x89Logo.png": 89,
  "Square107x107Logo.png": 107,
  "Square142x142Logo.png": 142,
  "Square150x150Logo.png": 150,
  "Square284x284Logo.png": 284,
  "Square310x310Logo.png": 310,
};
// icon.ico に入れる大きさの並びは tauri の `tauri icon` と同じ(32 を先頭に。先頭を既定として使う道具がある)。
const ICO_SIZES = [32, 16, 24, 48, 64, 256];
// macOS 向けには配らないが、tauri.conf.json が参照するので作る。
const ICNS_TYPES = [["icp4", 16], ["icp5", 32], ["ic11", 32], ["ic07", 128], ["ic12", 64], ["ic08", 256], ["ic13", 256], ["ic09", 512], ["ic14", 512], ["ic10", 1024]];

async function renderPng(page, svg, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent('<!doctype html><html><body style="margin:0;background:transparent">'
    + svg.replace("<svg ", '<svg width="' + size + '" height="' + size + '" style="display:block" ') + "</body></html>");
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}

// ico の 256 は幅・高さを 0 と書く決まり。
function buildIco(entries) {
  const head = Buffer.alloc(6 + 16 * entries.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(entries.length, 4);
  let offset = head.length;
  entries.forEach(({ size, png }, index) => {
    const at = 6 + 16 * index;
    head.writeUInt8(size >= 256 ? 0 : size, at);
    head.writeUInt8(size >= 256 ? 0 : size, at + 1);
    head.writeUInt8(0, at + 2);
    head.writeUInt8(0, at + 3);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...entries.map(({ png }) => png)]);
}

// icns の長さは大きい側の並び(8 バイトの見出しを含む)。
function buildIcns(entries) {
  const parts = entries.map(({ type, png }) => {
    const head = Buffer.alloc(8);
    head.write(type, 0, "ascii");
    head.writeUInt32BE(png.length + 8, 4);
    return Buffer.concat([head, png]);
  });
  const body = Buffer.concat(parts);
  const head = Buffer.alloc(8);
  head.write("icns", 0, "ascii");
  head.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([head, body]);
}

const svg = await readFile(SOURCE, "utf8");
const browser = await chromium.launch({ executablePath: chromePath });
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const cache = new Map();
  const png = async (size) => {
    if (!cache.has(size)) cache.set(size, await renderPng(page, svg, size));
    return cache.get(size);
  };
  await mkdir(OUT, { recursive: true });
  for (const [name, size] of Object.entries(PNGS)) await writeFile(join(OUT, name), await png(size));
  await writeFile(join(OUT, "icon.ico"), buildIco(await Promise.all(ICO_SIZES.map(async (size) => ({ size, png: await png(size) })))));
  await writeFile(join(OUT, "icon.icns"), buildIcns(await Promise.all(ICNS_TYPES.map(async ([type, size]) => ({ type, png: await png(size) })))));
  console.log("作った: " + Object.keys(PNGS).length + " 個の PNG と icon.ico(" + ICO_SIZES.join("・") + ")・icon.icns → " + OUT);
} finally {
  await browser.close();
}
