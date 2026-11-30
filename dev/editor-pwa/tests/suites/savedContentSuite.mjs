// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu, manifestOfHtml, editManifestInHtml } from "../lib.mjs";

// ---- AI 用の写しの値・pages が空のファイル・コードのゼロ幅スペース ----
// 4) Issue #113: AI 用の写し(derived.values)が、数の見せ方を付けたセルで画面と違った(25.0% が 0.25)。
// 5) Issue #115: pages が空(blocks も無し)のファイルを開くと、段落にスクリプトや添付の中身が入った。
// 6) Issue #116: コードブロックのゼロ幅スペースが、編集すると消えた。
export default async function savedContentSuite({ browser }) {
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
    const path = join(OUT, "savedContent-" + (opened += 1) + ".html");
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
    const path = join(DOWNLOADS, "savedContent-saved-" + (saved += 1) + ".html");
    await (await download).saveAs(path);
    return readFile(path, "utf8");
  };
  const P = (id, text, extra = {}) => ({ id, type: "paragraph", text, ...extra });
  const cells = (rows) => rows.map((line) => line.map((text) => (typeof text === "object" ? { colSpan: 1, rowSpan: 1, ...text } : { text, colSpan: 1, rowSpan: 1 })));
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    await openPages([{ id: "P1", title: "Derived", blocks: [{ id: "t", type: "table", rows: cells([
      [{ text: "=1/4", numberFormat: { percent: true, decimals: 1 } }, { text: "1234567", numberFormat: { comma: true } }, { text: "=1+2", numberFormat: { decimals: 2 } }],
    ]) }] }]);
    const derivedHtml = await saveHtml();
    const derivedDoc = await fresh.evaluate((text) => window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(text)), derivedHtml);
    const manifest = manifestOfHtml(derivedHtml);
    const derivedValues = manifest.derived?.blocks?.[manifest.pages[0].blocks[0].id]?.values?.[0];
    result.derivedValuesMatchShownFormat = JSON.stringify(derivedValues) === JSON.stringify(["25.0%", "1,234,567", "3.00"])
      && derivedDoc.pages[0].blocks[0].rows[0][0].text === "=1/4";
    result.derivedValuesEvidence = JSON.stringify(derivedValues);

    const emptyPages = editManifestInHtml(await fresh.evaluate(() => window.SingleHtmlFormat.buildPortableHtml({
      pages: [{ id: "P1", title: "Empty", blocks: [{ id: "a", type: "paragraph", text: "本文の文字" }] }], fonts: [], attachments: [],
    })), (manifest) => { manifest.pages = []; });
    const parsedEmpty = await fresh.evaluate((text) => window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(text)), emptyPages);
    const emptyText = parsedEmpty.pages[0].blocks.map((block) => block.text).join("|");
    result.emptyPagesFileHasNoScriptText = parsedEmpty.pages.length === 1 && !/function|SingleHtml|document-manifest|\{"/.test(emptyText) && emptyText.length < 2000;
    result.emptyPagesEvidence = JSON.stringify({ length: emptyText.length, head: emptyText.slice(0, 120), pagesReplaced: /"pages":\s*\[\]/.test(emptyPages) });

    await openPages([{ id: "P1", title: "Zwsp", blocks: [{ id: "c", type: "code", text: "a​b" }, P("p", "x")] }]);
    await fresh.locator('#blocks .block-content[data-id="c"]').click();
    await fresh.keyboard.press("End");
    await fresh.keyboard.type("!");
    await fresh.waitForTimeout(150);
    const codeText = (await fresh.evaluate((text) => window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(text)), await saveHtml())).pages[0].blocks[0].text;
    result.codeKeepsZeroWidthSpace = codeText === "a​b!";
    result.codeZwspEvidence = JSON.stringify(codeText);
    result.savedContentNoPageErrors = pageErrors.length === 0;
    if (pageErrors.length) result.savedContentPageErrors = pageErrors.join(" | ");
  } finally {
    await context.close();
  }
  return result;
}

