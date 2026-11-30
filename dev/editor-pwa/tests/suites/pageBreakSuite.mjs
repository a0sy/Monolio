// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { insertBlock, PORT, FORMAT_VERSION, seedStarterBlocks } from "../lib.mjs";

// ---- 改ページ(v192) ----
// ユーザー原文「pdfにした時のページ区切りの機能が欲しい」。提案どおり「改ページ」ブロック(/pagebreak・/改ページ)。
// 保存HTMLの画面には何も出さない(ユーザー決定「出さない」)。
export default async function pageBreakSuite({ context }) {
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  const result = {};
  try {
    await fresh.goto("http://127.0.0.1:" + PORT + "/");
    await fresh.waitForSelector("#blocks .block-content");
    await seedStarterBlocks(fresh);
    await fresh.locator("#blocks .block-content").nth(1).click();
    await fresh.keyboard.press("End");
    await fresh.keyboard.press("Enter");
    await fresh.keyboard.type("before break");
    await insertBlock(fresh, "pagebreak");
    await fresh.waitForTimeout(200);
    await fresh.keyboard.type("after break");
    const editor = await fresh.evaluate(() => {
      const row = document.querySelector("#blocks .block.type-pagebreak");
      const content = row?.querySelector(".block-content");
      const blocks = [...document.querySelectorAll("#blocks .block")];
      const at = blocks.indexOf(row);
      return {
        exists: Boolean(row),
        editable: content?.isContentEditable,
        label: row?.querySelector(".page-break-mark")?.textContent,
        prev: blocks[at - 1]?.querySelector(".block-content")?.textContent,
        next: blocks[at + 1]?.querySelector(".block-content")?.textContent,
      };
    });
    result.pageBreakInsertedFromSlash = editor.exists && editor.editable === false && editor.label === "改ページ"
      && editor.prev === "before break" && editor.next === "after break";

    const saved = await fresh.evaluate(() => {
      const blocks = [...document.querySelectorAll("#blocks .block")].map((row, index) => ({
        id: "b" + index,
        type: row.classList.contains("type-pagebreak") ? "pagebreak" : "paragraph",
        text: row.classList.contains("type-pagebreak") ? "" : row.querySelector(".block-content")?.textContent || "",
      }));
      return window.SingleHtmlFormat.buildPortableHtml({ pages: [{ id: "PB", title: "Page Break", blocks }], fonts: [], attachments: [] });
    });
    const view = await context.newPage();
    try {
      await view.setContent(saved, { waitUntil: "load" });
      const screen = await view.evaluate(() => {
        const mark = document.querySelector(".page-break");
        return { exists: Boolean(mark), height: mark?.getBoundingClientRect().height, text: mark?.textContent };
      });
      await view.emulateMedia({ media: "print" });
      const print = await view.evaluate(() => getComputedStyle(document.querySelector(".page-break")).breakAfter);
      result.pageBreakHiddenOnScreen = screen.exists && screen.height === 0 && screen.text === "";
      result.pageBreakBreaksWhenPrinted = print === "page";
    } finally {
      await view.close();
    }

    const roundTrip = await fresh.evaluate(() => {
      const html = window.SingleHtmlFormat.buildPortableHtml({ pages: [{ id: "PB", title: "Round", blocks: [
        { id: "a", type: "paragraph", text: "one" }, { id: "b", type: "pagebreak", text: "" }, { id: "c", type: "paragraph", text: "two" },
      ] }], fonts: [], attachments: [] });
      const parsed = window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(html));
      const manifest = window.SingleHtmlFormat.readPortableHtml(html).manifest;
      return { types: parsed.pages[0].blocks.map((block) => block.type).join(","), version: manifest.formatVersion };
    });
    result.pageBreakRoundTrips = roundTrip.types === "paragraph,pagebreak,paragraph" && roundTrip.version === FORMAT_VERSION;

    await fresh.locator("#blocks .block-content", { hasText: "after break" }).click();
    await fresh.keyboard.press("Home");
    await fresh.keyboard.press("Backspace");
    await fresh.waitForTimeout(150);
    result.pageBreakRemovedByBackspace = await fresh.evaluate(() => !document.querySelector("#blocks .block.type-pagebreak")
      && [...document.querySelectorAll("#blocks .block-content")].some((item) => item.textContent === "after break"));
    return result;
  } finally {
    await fresh.close();
  }
}
