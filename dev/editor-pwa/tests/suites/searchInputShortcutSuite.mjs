// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { OUT, PORT, openMenu } from "../lib.mjs";

// ---- 検索バーの入力欄にフォーカスがあっても Ctrl+S・Ctrl+O・Ctrl+P が効く ----
// 2) 検索バーの入力欄にフォーカスがあると、Ctrl+S / Ctrl+O / Ctrl+P が効かなかった(バーのキーの振り分けが全部のキーを
//    引き受けていた)。本文と同じく保存・開く・印刷になる。
export default async function searchInputShortcutSuite({ browser }) {
  const context = await browser.newContext({ acceptDownloads: true });
  await context.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined, configurable: true });
    window.print = () => {
      const host = window.top;
      host.__printCalls = (host.__printCalls || 0) + 1;
    };
  });
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  const result = {};
  let opened = 0;
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    const openLiteral = async (pages, title) => {
      const literal = { title, fonts: [], attachments: [], pages };
      const source = join(OUT, "searchInputShortcut-" + (opened += 1) + ".html");
      await writeFile(source, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
      const chooser = fresh.waitForEvent("filechooser");
      await openMenu(fresh, "file");
      await fresh.locator("#menu-open-document").click();
      await (await chooser).setFiles(source);
      await fresh.waitForFunction((name) => document.querySelector("#doc-title")?.textContent === name, title, { timeout: 5000 }).catch(() => {});
      await fresh.waitForTimeout(400);
    };

    await openLiteral([{ id: "SK1", title: "SearchKeys", blocks: [{ id: "p1", type: "paragraph", text: "AAA BBB" }] }], "SearchKeys");

    await fresh.locator('#blocks .block-content[data-id="p1"]').click();
    await fresh.keyboard.press("Control+f");
    await fresh.locator("#search-input").fill("AAA");
    const downloadFrom = async (focusSelector) => {
      await fresh.locator(focusSelector).focus();
      const download = fresh.waitForEvent("download", { timeout: 3000 }).then(() => true).catch(() => false);
      await fresh.keyboard.press("Control+s");
      return download;
    };
    result.searchInputCtrlSSaves = await downloadFrom("#search-input");
    await fresh.locator("#search-input").focus();
    const chooser = fresh.waitForEvent("filechooser", { timeout: 3000 }).then(() => true).catch(() => false);
    await fresh.keyboard.press("Control+o");
    result.searchInputCtrlOOpens = await chooser;
    await fresh.locator("#search-input").focus();
    await fresh.keyboard.press("Control+p");
    await fresh.waitForFunction(() => (window.__printCalls || 0) >= 1, null, { timeout: 5000 }).catch(() => {});
    result.searchInputCtrlPPrints = (await fresh.evaluate(() => window.__printCalls || 0)) === 1;
    await fresh.keyboard.press("Control+h");
    result.replaceInputCtrlSSaves = await downloadFrom("#search-replace-input");
    await fresh.locator("#search-input").focus();
    await fresh.keyboard.press("Escape");
    result.searchBarEscapeStillCloses = await fresh.evaluate(() => document.querySelector("#search-bar").hidden);
  } finally {
    await fresh.close();
    await context.close();
  }
  return result;
}

