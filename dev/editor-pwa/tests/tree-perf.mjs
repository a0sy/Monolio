// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// 木にする(render-unify ②)の前後で速さを比べる(docs/render-unify-design.md §6.9)。全テスト(test.mjs)には入れない(機械で値が変わるため)。
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromePath, waitForServer, OUT } from "./lib.mjs";

const args = process.argv.slice(2);
const ROUNDS = Number(args.find((arg) => arg.startsWith("--rounds="))?.slice(9) || 5);
const OUT_FILE = args.find((arg) => arg.startsWith("--out="))?.slice(6) || "";
const PORT = Number(process.env.PAGELITH_TEST_PORT || 4198);
const COUNT = 3000;

const para = (id, text, extra = {}) => ({ id, type: "paragraph", text, ...extra });
function flatBlocks() {
  return Array.from({ length: COUNT }, (_, i) => para("f" + i, "段落 " + i + " の文。いくらかの長さの文字を入れておく。"));
}
function nestedBlocks() {
  const out = [];
  let n = 0;
  const id = () => "n" + (n++);
  while (n < COUNT - 40) {
    out.push({ id: id(), type: "heading2", text: "見出し " + n });
    out.push(para(id(), "段落 " + n + " の文。"));
    out.push({ id: id(), type: "bullet", text: "項目", children: [
      { id: id(), type: "bullet", text: "子", children: [{ id: id(), type: "bullet", text: "孫" }] },
      { id: id(), type: "bullet", text: "子", children: [{ id: id(), type: "bullet", text: "孫" }] },
      { id: id(), type: "bullet", text: "子", extraIndent: 0 },
    ] });
    out.push({ id: id(), type: "toggle", text: "トグル", children: [para(id(), "中 1"), para(id(), "中 2", { children: [para(id(), "中の子")] })] });
    out.push({ id: id(), type: "columns", columns: [
      { blocks: [para(id(), "左 1"), para(id(), "左 2"), para(id(), "左 3")] },
      { blocks: [para(id(), "右 1"), para(id(), "右 2", { children: [para(id(), "右の子")] })] },
    ] });
    for (let k = 0; k < 4; k++) out.push({ id: id(), type: "numbered", text: "番号 " + k });
    out.push({ id: id(), type: "toggle", text: "閉じたトグル", open: false, children: [para(id(), "隠れた 1"), para(id(), "隠れた 2")] });
    for (let k = 0; k < 3; k++) out.push(para(id(), "段落 " + n));
  }
  return out;
}

const server = spawn(process.execPath, ["editor-pwa/server.mjs"], { env: { ...process.env, PORT: String(PORT) } });
await waitForServer(server);
const browser = await chromium.launch({ executablePath: chromePath });
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.floor(sorted.length / 2)] * 10) / 10;
};
const results = {};
try {
  const context = await browser.newContext();
  await context.addInitScript(() => Object.defineProperty(window, "showOpenFilePicker", { value: undefined, configurable: true }));
  const page = await context.newPage();
  page.on("dialog", (dialog) => dialog.accept());
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForSelector("#blocks .block-content");
  await mkdir(OUT, { recursive: true });
  for (const [label, blocks] of [["flat", flatBlocks()], ["nested", nestedBlocks()]]) {
    const manifest = { format: "SingleHtmlTechnicalDocument", formatVersion: "2.0", pages: [
      { id: "S", title: "小さいページ", blocks: [para("s0", "小さい")] },
      { id: "L", title: "大きいページ", blocks },
    ], fonts: [], attachments: [] };
    const html = await page.evaluate((source) => {
      const fmt = window.SingleHtmlFormat;
      const store = fmt.readPortableHtml(fmt.buildPortableHtml({ pages: [{ id: "X", title: "X", blocks: [] }], fonts: [], attachments: [] })).attachmentStore;
      return fmt.buildPortableHtml(fmt.documentOf(source, store, null));
    }, manifest);
    const path = join(OUT, "tree-perf-" + label + ".html");
    await writeFile(path, html, "utf8");
    const row = { open: [], fullRenderSync: [], fullRenderFrames: [] };
    for (let round = 0; round < ROUNDS; round++) {
      await page.evaluate(() => document.querySelectorAll("#blocks .block").forEach((item) => item.setAttribute("data-stale", "")));
      const chooser = page.waitForEvent("filechooser");
      await page.locator("#menu-file-button").click();
      await page.locator("#menu-open-document").click();
      const started = Date.now();
      await (await chooser).setFiles(path);
      await page.waitForFunction(() => document.querySelector('#blocks .block[data-id="s0"]:not([data-stale])'), null, { timeout: 60000, polling: 16 });
      row.open.push(Date.now() - started);
      await page.waitForTimeout(300);
      const timing = await page.evaluate(async () => {
        const item = [...document.querySelectorAll("#page-tree .doc-page-tree-item")].find((node) => node.textContent.includes("大きいページ"));
        const t0 = performance.now();
        item.click();
        const sync = performance.now() - t0;
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        return { sync, frames: performance.now() - t0 };
      });
      row.fullRenderSync.push(timing.sync);
      row.fullRenderFrames.push(timing.frames);
      await page.waitForTimeout(200);
    }
    const middle = await page.evaluate(() => {
      const rows = [...document.querySelectorAll("#blocks .block-content[data-id]")].filter((el) => el.isContentEditable && el.textContent.length > 2);
      return rows[Math.floor(rows.length / 2)].dataset.id;
    });
    const op = (kind) => page.evaluate(async ([id, kind]) => {
      const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const find = (blockId) => document.querySelector('#blocks .block-content[data-id="' + blockId + '"]');
      const el = document.activeElement?.closest?.("#blocks .block-content") || find(id);
      el.focus();
      const at = (where) => {
        const range = document.createRange();
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const first = walker.nextNode();
        if (!first) range.setStart(el, 0);
        else if (where === "start") range.setStart(first, 0);
        else {
          let last = first;
          for (let node = walker.nextNode(); node; node = walker.nextNode()) last = node;
          range.setStart(last, last.textContent.length);
        }
        range.collapse(true);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
      };
      const key = (keyName, extra = {}) => el.dispatchEvent(new KeyboardEvent("keydown", { key: keyName, code: keyName, bubbles: true, cancelable: true, ...extra }));
      let t0;
      if (kind === "tab") { at("start"); t0 = performance.now(); key("Tab"); }
      else if (kind === "shiftTab") { at("start"); t0 = performance.now(); key("Tab", { shiftKey: true }); }
      else if (kind === "enter") { at("end"); t0 = performance.now(); key("Enter"); }
      else if (kind === "backspace") { at("start"); t0 = performance.now(); key("Backspace"); }
      else if (kind === "type") { at("end"); t0 = performance.now(); document.execCommand("insertText", false, "x"); }
      else if (kind === "undo") { t0 = performance.now(); document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", code: "KeyZ", ctrlKey: true, bubbles: true, cancelable: true })); }
      const sync = performance.now() - t0;
      await frames();
      return { sync, frames: performance.now() - t0 };
    }, [middle, kind]);
    const focusMiddle = async () => {
      await page.locator('#blocks .block-content[data-id="' + middle + '"]').scrollIntoViewIfNeeded();
      await page.locator('#blocks .block-content[data-id="' + middle + '"]').click();
      await page.waitForTimeout(100);
    };
    await focusMiddle();
    for (const pair of [["tab", "shiftTab"], ["enter", "backspace"], ["type", "undo"]]) {
      for (const kind of pair) { row[kind + "Sync"] = []; row[kind + "Frames"] = []; }
      for (let round = 0; round < ROUNDS; round++) {
        for (const kind of pair) {
          const t = await op(kind);
          row[kind + "Sync"].push(t.sync);
          row[kind + "Frames"].push(t.frames);
          await page.waitForTimeout(kind === "type" ? 1700 : 120);
        }
      }
    }
    results[label] = Object.fromEntries(Object.entries(row).map(([name, values]) => [name, median(values)]));
  }
} finally {
  await browser.close();
  server.kill();
}
console.log(JSON.stringify(results, null, 1));
if (OUT_FILE) await writeFile(OUT_FILE, JSON.stringify(results, null, 1) + "\n", "utf8");
