// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu, skipTime } from "../lib.mjs";

// ---- ページの題名の変更は Undo の1手(別ページの本文の編集といっしょに巻き戻らない) ----
// 3) ページの題名の変更が Undo の履歴に入らず、前の一手(別ページの本文の編集)の Undo でいっしょに巻き戻っていた。
//    題名の変更はそれだけで1手(続けて打った字は本文の入力と同じく1手にまとまる)。
export default async function titleUndoSuite({ browser }) {
  const context = await browser.newContext({ acceptDownloads: true });
  await context.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined, configurable: true });
  });
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  const result = {};
  let opened = 0;
  let saved = 0;
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    const openLiteral = async (pages, title) => {
      const literal = { title, fonts: [], attachments: [], pages };
      const source = join(OUT, "titleUndo-" + (opened += 1) + ".html");
      await writeFile(source, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
      const chooser = fresh.waitForEvent("filechooser");
      await openMenu(fresh, "file");
      await fresh.locator("#menu-open-document").click();
      await (await chooser).setFiles(source);
      await fresh.waitForFunction((name) => document.querySelector("#doc-title")?.textContent === name, title, { timeout: 5000 }).catch(() => {});
      await fresh.waitForTimeout(400);
    };
    const savedDoc = async () => {
      const download = fresh.waitForEvent("download");
      await fresh.keyboard.press("Control+s");
      const path = join(DOWNLOADS, "titleUndo-saved-" + (saved += 1) + ".html");
      await (await download).saveAs(path);
      const html = await readFile(path, "utf8");
      await fresh.waitForTimeout(150);
      return fresh.evaluate((text) => {
        const parsed = window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(text));
        const doc = parsed.document || parsed;
        return doc.pages.map((page) => ({
          title: page.title,
          blocks: page.blocks.map((block) => ({ id: block.id, type: block.type, text: block.text, html: block.html || "" })),
        }));
      }, html);
    };

    await openLiteral([
      { id: "TP1", title: "Home", blocks: [{ id: "h1", type: "paragraph", text: "home body" }, { id: "hl", type: "page", pageId: "TP2" }] },
      { id: "TP2", title: "Spec", blocks: [{ id: "s1", type: "paragraph", text: "spec body" }] },
    ], "Home");
    await fresh.locator('#blocks .block-content[data-id="h1"]').click();
    await fresh.keyboard.press("End");
    await fresh.keyboard.type(" EDIT");
    await skipTime(fresh, 1700);
    await fresh.locator("#page-tree .doc-page-tree-item", { hasText: "Spec" }).first().click();
    await fresh.waitForTimeout(300);
    await fresh.locator("#doc-title").click();
    await fresh.keyboard.press("End");
    await fresh.keyboard.type(" v2");
    await fresh.waitForTimeout(200);
    const tree = () => fresh.evaluate(() => [...document.querySelectorAll("#page-tree .doc-page-tree-item")].map((node) => node.textContent));
    const titleNow = () => fresh.evaluate(() => document.querySelector("#doc-title").textContent);
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(300);
    const afterFirstUndo = { title: await titleNow(), tree: await tree(), focusInTitle: await fresh.evaluate(() => document.activeElement?.id === "doc-title") };
    const firstUndoDoc = await savedDoc();
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(300);
    const secondUndoDoc = await savedDoc();
    await fresh.keyboard.press("Control+y");
    await fresh.waitForTimeout(300);
    await fresh.keyboard.press("Control+y");
    await fresh.waitForTimeout(300);
    const redoDoc = await savedDoc();
    result.titleUndoRevertsOnlyTitle = afterFirstUndo.title === "Spec"
      && JSON.stringify(afterFirstUndo.tree) === JSON.stringify(["Home", "Spec"])
      && JSON.stringify(firstUndoDoc.map((page) => page.title)) === JSON.stringify(["Home", "Spec"])
      && firstUndoDoc[0].blocks[0].text === "home body EDIT";
    result.titleUndoRestoresCaretToTitle = afterFirstUndo.focusInTitle;
    result.titleUndoThenBodyUndo = secondUndoDoc[0].blocks[0].text === "home body"
      && JSON.stringify(secondUndoDoc.map((page) => page.title)) === JSON.stringify(["Home", "Spec"]);
    result.titleRedoRestoresBoth = redoDoc[0].blocks[0].text === "home body EDIT"
      && JSON.stringify(redoDoc.map((page) => page.title)) === JSON.stringify(["Home", "Spec v2"]);
    result.titleUndoEvidence = { afterFirstUndo, firstUndoDoc, secondUndoDoc, redoDoc };
  } finally {
    await fresh.close();
    await context.close();
  }
  return result;
}

