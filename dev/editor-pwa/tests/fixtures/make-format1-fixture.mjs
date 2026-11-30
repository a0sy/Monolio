// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// 保存形式 1.0 の見本(format1-coverage.html)と、それを 1.0 のアプリが開いたときの文書(format1-coverage.expected.json)を作る。
// 保存形式 1.0 を書く最後のアプリ(main の 8c5404c。保存形式 2.0 へ作り直す前)のファイルを、git から読んでブラウザで動かす。
// 網羅の文書は format2CoverageSuite の buildCoverageDocument(エディタの中の形)を 1.0 のアプリのページで作り、1.0 で書けない所
// (ブロックの文字色と背景色の両方)を 1.0 の形(色の欄は1つ。背景の色は "red_background")にしてから、1.0 のアプリで
// 書く → 開く → 書く(= 1.0 のアプリで開いて保存し直したファイル)。埋め込みの書体は M PLUS 1 Code の小さな切れ端(SIL OFL。
// tests/fixtures/fonts。Windows の書体はリポジトリに入れない)。
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { extname } from "node:path";
import { chromium } from "playwright-core";
import { chromePath } from "../lib.mjs";
import { buildCoverageDocument } from "../suites/format2CoverageSuite.mjs";

const FORMAT1_COMMIT = "8c5404c";
// localhost はブラウザが安全な場所とみなす(crypto.subtle が使える)。サーバーは立てず、ページの読み込みを途中で受けて git の中身を返す。
const ORIGIN = "http://localhost:4199";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png" };
const FONT = "editor-pwa/tests/fixtures/fonts/m-plus-1-code-0-400-normal.woff2";

const browser = await chromium.launch({ ...(chromePath ? { executablePath: chromePath } : {}) });
try {
  const page = await browser.newPage();
  await page.route(ORIGIN + "/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\//, "") || "index.html";
    try {
      const body = execFileSync("git", ["show", FORMAT1_COMMIT + ":editor-pwa/" + path], { maxBuffer: 64 * 1024 * 1024 });
      return route.fulfill({ status: 200, body, contentType: TYPES[extname(path)] || "application/octet-stream" });
    } catch {
      return route.fulfill({ status: 404, body: "" });
    }
  });
  await page.goto(ORIGIN + "/index.html");
  await page.waitForFunction(() => window.SingleHtmlFormat?.VERSION);
  const version = await page.evaluate(() => window.SingleHtmlFormat.VERSION);
  if (version !== "1.0") throw new Error("1.0 のアプリではない: " + version);
  const doc0 = await buildCoverageDocument(page, [...await readFile(FONT)], { family: "MPlusCodeFixture", name: "MPlusCodeFixture.woff2", type: "font/woff2" });
  const out = await page.evaluate((doc) => {
    const fmt = window.SingleHtmlFormat;
    const blocksOf = (value) => [
      ...value.pages.flatMap((item) => item.blocks),
      ...(value.trash || []).flatMap((entry) => [...entry.page.blocks, ...entry.links.map((link) => link.block)]),
      ...(value.suggestions || []).flatMap((suggestion) => suggestion.changes.flatMap((change) => (change.item ? [change.item, ...(change.descendants || [])] : []))),
    ];
    // 1.0 のブロックの色は1つの欄(文字の色か、背景の色 "名前_background")。両方あれば文字の色を残す。
    blocksOf(doc).forEach((block) => {
      if (block.bgColor && !block.color) block.color = block.bgColor + "_background";
      delete block.bgColor;
    });
    const first = fmt.buildPortableHtml(doc);
    const reopened = fmt.parsePortableHtml(first);
    const html = fmt.buildPortableHtml(reopened);
    const expected = fmt.parsePortableHtml(html);
    return { html, expected: { ...expected, attachments: expected.attachments.map(({ chunks, ...rest }) => rest) } };
  }, doc0);
  if (!/"formatVersion":\s*"1\.0"/.test(out.html)) throw new Error("1.0 のファイルになっていない");
  await writeFile("editor-pwa/tests/fixtures/format1-coverage.html", out.html, "utf8");
  await writeFile("editor-pwa/tests/fixtures/format1-coverage.expected.json", JSON.stringify(out.expected, null, 1) + "\n", "utf8");
  console.log("written: format1-coverage.html (" + out.html.length + " 文字), format1-coverage.expected.json");
} finally {
  await browser.close();
}
