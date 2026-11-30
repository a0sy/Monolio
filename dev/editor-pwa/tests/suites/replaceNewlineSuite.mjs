// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- Shift+Enter のある段落の置換 ----
// 5) Issue #97: 行末で Shift+Enter した段落を置換すると、見えない改行が1つ増えた。
export default async function replaceNewlineSuite({ browser }) {
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1200, height: 860 } });
  await context.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined, configurable: true });
  });
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  const pageErrors = [];
  fresh.on("pageerror", (error) => pageErrors.push(error.message));
  const result = {};
  let opened = 0;
  const P = (id, text, extra = {}) => ({ id, type: "paragraph", text, ...extra });
  const openDoc = async (blocks, title = "Paste" + (opened + 1)) => {
    const path = join(OUT, "replaceNewline-" + (opened += 1) + ".html");
    const literal = { pages: [{ id: "P1", title, blocks }], fonts: [], attachments: [] };
    await writeFile(path, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    await fresh.waitForFunction((name) => document.querySelector("#doc-title")?.textContent === name, title, { timeout: 5000 }).catch(() => {});
    await fresh.waitForTimeout(300);
  };
  let saved = 0;
  const save = async () => {
    const download = fresh.waitForEvent("download");
    await fresh.keyboard.press("Control+s");
    const path = join(DOWNLOADS, "replaceNewline-saved-" + (saved += 1) + ".html");
    await (await download).saveAs(path);
    return fresh.evaluate((text) => window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(text)), await readFile(path, "utf8"));
  };
  const select = async (id, start, end = null) => {
    await fresh.locator('#blocks .block-content[data-id="' + id + '"]').first().click();
    await fresh.evaluate(({ id, start, end }) => {
      const editable = document.querySelector('#blocks .block-content[data-id="' + id + '"]');
      editable.focus();
      const find = (offset) => {
        const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT);
        let total = 0;
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (offset <= total + node.nodeValue.length) return [node, offset - total];
          total += node.nodeValue.length;
        }
        return [editable, editable.childNodes.length];
      };
      const range = document.createRange();
      range.setStart(...find(start));
      if (end === null) range.collapse(true);
      else range.setEnd(...find(end));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }, { id, start, end });
    await fresh.waitForTimeout(60);
  };
  const html = (id) => fresh.evaluate((blockId) => document.querySelector('#blocks .block-content[data-id="' + blockId + '"]')?.innerHTML, id);
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    await openDoc([P("a", ""), P("b", "other")]);
    await select("a", 0);
    await fresh.keyboard.type("line");
    await fresh.keyboard.press("Shift+Enter");
    await fresh.locator('#blocks .block-content[data-id="b"]').click();
    const beforeReplace = (await save()).pages[0].blocks[0].text;
    await fresh.keyboard.press("Control+h");
    await fresh.locator("#search-input").fill("line");
    await fresh.locator("#search-replace-input").fill("LINE");
    await fresh.locator("#search-replace-all").click();
    await fresh.waitForTimeout(300);
    const afterReplace = (await save()).pages[0].blocks[0].text;
    await fresh.keyboard.press("Escape");
    result.replaceKeepsTrailingNewlineCount = beforeReplace === "line\n" && afterReplace === "LINE\n";
    result.replaceNewlineEvidence = JSON.stringify({ beforeReplace, afterReplace });
    result.replaceNewlineNoPageErrors = pageErrors.length === 0;
    if (pageErrors.length) result.replaceNewlinePageErrors = pageErrors.join(" | ");
  } finally {
    await context.close();
  }
  return result;
}

