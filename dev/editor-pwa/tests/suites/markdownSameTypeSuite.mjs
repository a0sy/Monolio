// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- 番号リストの中の「数字. 」は変換しない ----
// 6) Issue #99: すでに番号リストのブロックの頭で「数字. 」と打つと、もう一度変換されて文字が消えた。
export default async function markdownSameTypeSuite({ browser }) {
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
    const path = join(OUT, "markdownSameType-" + (opened += 1) + ".html");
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
    const path = join(DOWNLOADS, "markdownSameType-saved-" + (saved += 1) + ".html");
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

    await openDoc([P("a", "")]);
    await select("a", 0);
    await fresh.keyboard.type("2026. 10. 17 meeting");
    await fresh.waitForTimeout(200);
    const chain = (await save()).pages[0].blocks.map((block) => block.type + ":" + block.text).join(",");
    await openDoc([{ id: "n", type: "numbered", text: "item" }]);
    await select("n", 0);
    await fresh.keyboard.type("3. ");
    await fresh.waitForTimeout(200);
    const inList = (await save()).pages[0].blocks.map((block) => block.type + ":" + block.text).join(",");
    result.markdownShortcutSkipsSameType = chain === "numbered:10. 17 meeting" && inList === "numbered:3. item";
    result.markdownSameTypeEvidence = JSON.stringify({ chain, inList });
    result.markdownSameTypeNoPageErrors = pageErrors.length === 0;
    if (pageErrors.length) result.markdownSameTypePageErrors = pageErrors.join(" | ");
  } finally {
    await context.close();
  }
  return result;
}

