// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// 全テストには入れない。書体で値が変わるため、同じ機械の前後でだけ比べる(render-unify ②。docs/render-unify-design.md §6.8 の 8)。
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromePath, waitForServer } from "./lib.mjs";

const args = process.argv.slice(2);
const OUT_FILE = args.find((arg) => arg.startsWith("--out="))?.slice(6) || "";
const COMPARE = args.find((arg) => arg.startsWith("--compare="))?.slice(10) || "";
const PORT = Number(process.env.PAGELITH_TEST_PORT || 4199);
const FILES = ["../docs/sample/monolio-features.html", "../docs/sample/monolio-features.en.html"];

const server = spawn(process.execPath, ["editor-pwa/server.mjs"], { env: { ...process.env, PORT: String(PORT) } });
await waitForServer(server);
const browser = await chromium.launch({ executablePath: chromePath });
const positions = {};
try {
  const context = await browser.newContext();
  await context.addInitScript(() => Object.defineProperty(window, "showOpenFilePicker", { value: undefined, configurable: true }));
  const page = await context.newPage();
  page.on("dialog", (dialog) => dialog.accept());
  for (const width of [1280, 800]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`http://127.0.0.1:${PORT}/`);
    await page.waitForSelector("#blocks .block-content");
    for (const file of FILES) {
      const chooser = page.waitForEvent("filechooser");
      await page.locator("#menu-file-button").click();
      await page.locator("#menu-open-document").click();
      await (await chooser).setFiles(resolve(file));
      await page.waitForTimeout(1500);
      const pageIds = await page.evaluate(() => window.__docEditorPages.manifestCopy().pages.map((item) => item.id));
      for (const pageId of pageIds) {
        await page.evaluate((id) => {
          const title = window.__docEditorPages.manifestCopy().pages.find((item) => item.id === id).title;
          [...document.querySelectorAll("#page-tree .doc-page-tree-item")].find((node) => node.textContent.trim().endsWith(title))?.click();
        }, pageId);
        await page.waitForTimeout(1200);
        positions[width + " " + file + " " + pageId] = await page.evaluate(() => {
          window.scrollTo(0, 0);
          const host = document.querySelector("#blocks").getBoundingClientRect();
          const r = (value) => Math.round(value * 2) / 2;
          return [...document.querySelectorAll("#blocks .block[data-id]")].map((row) => {
            const box = row.getBoundingClientRect();
            const content = row.querySelector(".block-content")?.getBoundingClientRect();
            return [row.dataset.id, r(box.left - host.left), r(box.top - host.top), r(box.width), content ? r(content.left - host.left) : null, content ? r(content.top - host.top) : null];
          });
        });
      }
    }
  }
} finally {
  await browser.close();
  server.kill();
}
if (OUT_FILE) await writeFile(OUT_FILE, JSON.stringify(positions) + "\n", "utf8");
const rows = Object.values(positions).reduce((sum, list) => sum + list.length, 0);
console.log("ページ " + Object.keys(positions).length + "・行 " + rows);
if (COMPARE) {
  const before = JSON.parse(await readFile(COMPARE, "utf8"));
  const diffs = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(positions)])) {
    const a = before[key] || [];
    const b = positions[key] || [];
    if (a.length !== b.length) diffs.push(key + ": 行の数 " + a.length + " → " + b.length);
    a.forEach((row, index) => {
      const other = b[index];
      if (!other || other[0] !== row[0]) { diffs.push(key + ": " + index + " 行目の id " + row[0] + " → " + other?.[0]); return; }
      for (let k = 1; k < row.length; k++) {
        if (row[k] === null && other[k] === null) continue;
        if (Math.abs((row[k] ?? 0) - (other[k] ?? 0)) > 0.5) { diffs.push(key + ": " + row[0] + " [" + k + "] " + row[k] + " → " + other[k]); break; }
      }
    });
  }
  console.log(diffs.length ? "違い " + diffs.length + " 件:\n" + diffs.slice(0, 60).join("\n") : "同じ(0.5px 以内)");
  if (diffs.length) process.exitCode = 1;
}
