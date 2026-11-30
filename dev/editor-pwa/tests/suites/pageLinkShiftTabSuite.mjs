// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- 親へ戻るリンクで Shift+Tab ----
// 2) Issue #103: 子ページの中の「親へ戻るリンク」で Shift+Tab を押すと、親ページの中に親自身へのリンクができた。
export default async function pageLinkShiftTabSuite({ browser }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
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
  const openHtml = async (html, title) => {
    const path = join(OUT, "pageLinkShiftTab-" + (opened += 1) + ".html");
    await writeFile(path, html, "utf8");
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    if (title) await fresh.waitForFunction((name) => document.querySelector("#doc-title")?.textContent === name, title, { timeout: 5000 }).catch(() => {});
    await fresh.waitForTimeout(400);
  };
  const openPages = async (pages) => openHtml(await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), { pages, fonts: [], attachments: [] }), pages[0].title);
  let saved = 0;
  const saveHtml = async () => {
    const download = fresh.waitForEvent("download");
    await fresh.keyboard.press("Control+s");
    const path = join(DOWNLOADS, "pageLinkShiftTab-saved-" + (saved += 1) + ".html");
    await (await download).saveAs(path);
    return readFile(path, "utf8");
  };
  const P = (id, text, extra = {}) => ({ id, type: "paragraph", text, ...extra });
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    await openPages([
      { id: "P1", title: "親", blocks: [{ id: "a1", type: "page", pageId: "P2" }, P("a2", "親の本文")] },
      { id: "P2", title: "子", blocks: [P("b0", "子の本文"), { id: "b1", type: "page", pageId: "P1" }] },
    ]);
    await fresh.evaluate(() => document.querySelector('#page-tree [data-page-id="P2"]').click());
    await fresh.waitForTimeout(400);
    await fresh.locator('#blocks .block[data-id="b1"] .drag-grip').click();
    await fresh.waitForTimeout(200);
    if (await fresh.evaluate(() => !document.querySelector("#block-menu").hidden)) {
      await fresh.keyboard.press("Escape");
      await fresh.waitForTimeout(150);
    }
    await fresh.keyboard.press("Shift+Tab");
    await fresh.waitForTimeout(300);
    const nest = await fresh.evaluate(() => ({ status: document.querySelector("#status").textContent, tree: document.querySelector("#page-tree").innerText }));
    const parentHtml = await saveHtml();
    const parentDoc = await fresh.evaluate((text) => window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(text)), parentHtml);
    const parentLinks = parentDoc.pages.find((page) => page.id === "P1").blocks.filter((block) => block.type === "page").map((block) => block.pageId);
    // (この文書は子の中に親へのリンクがあるので、ページ一覧には元から「親・子・親」と並ぶ。見るのは親の本文の中身。)
    result.pageLinkShiftTabNoSelfLink = !nest.status.includes("移しました") && JSON.stringify(parentLinks) === '["P2"]';
    result.pageLinkShiftTabEvidence = JSON.stringify({ ...nest, parentLinks });
    result.pageLinkShiftTabNoPageErrors = pageErrors.length === 0;
    if (pageErrors.length) result.pageLinkShiftTabPageErrors = pageErrors.join(" | ");
  } finally {
    await context.close();
  }
  return result;
}

