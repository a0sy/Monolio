// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- 表の行・列の移動で表の外まで伸びた範囲の式とグラフを守る・Undo のあとの見えないセルの範囲 ----
// 4) Issue #80: 行・列をドラッグで動かすと、表の外まで伸びた範囲(A1:A10・1:20・A:Z)の式とグラフが NaN に壊れた。
// 5) Issue #117: Undo のあと見えないセルの範囲が残り、Delete で見えていないセルが消えた。いまは範囲を見えるように塗り直し、
//    範囲の外のセルで押したキーは範囲に効かない。
export default async function tableRangeEditSuite({ browser }) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 860 } });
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
    const path = join(OUT, "tableRangeEdit-" + (opened += 1) + ".html");
    await writeFile(path, html, "utf8");
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    await fresh.waitForFunction((name) => document.querySelector("#doc-title")?.textContent === name, title, { timeout: 5000 }).catch(() => {});
    await fresh.waitForTimeout(400);
  };
  const openDoc = async (literal) => openHtml(await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), literal.pages[0].title);
  let saved = 0;
  const save = async () => {
    const download = fresh.waitForEvent("download", { timeout: 5000 }).catch(() => null);
    await fresh.keyboard.press("Control+s");
    const file = await download;
    if (!file) return null;
    const path = join(DOWNLOADS, "tableRangeEdit-saved-" + (saved += 1) + ".html");
    await file.saveAs(path);
    return fresh.evaluate((text) => window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(text)), await readFile(path, "utf8"));
  };
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    // ---- 4) #80 行・列のドラッグと、表の外まで伸びた範囲 ----
    await openDoc({ pages: [{ id: "P1", title: "Line move", blocks: [
      { id: "t", type: "table", rows: [["1", "=SUM(A1:A10)", "=SUM(1:20)"], ["2", "", ""], ["3", "", ""], ["4", "", ""]].map((line) => line.map((text) => ({ text }))) },
      { id: "g", type: "chart", text: 'table(id="t")\nbar(A1:A10, A1:A10)' },
    ] }], fonts: [], attachments: [] });
    const raws = () => fresh.evaluate(() => [...document.querySelectorAll('#blocks .block[data-id="t"] .editor-table tr')]
      .map((tr) => [...tr.children].map((td) => (td.classList.contains("doc-formula") && td.title ? td.title : td.textContent)).join("|")).join("/"));
    const values = () => fresh.evaluate(() => [...document.querySelectorAll('#blocks .block[data-id="t"] .editor-table tr')]
      .map((tr) => [...tr.children].map((td) => td.textContent).join("|")).join("/"));
    await fresh.locator('#blocks .block[data-id="t"] [data-row="1"][data-cell="0"]').click();
    await fresh.waitForTimeout(150);
    const gripBox = await fresh.locator('#blocks .block[data-id="t"] .table-range-handle.row').boundingBox().catch(() => null);
    const lastRow = await fresh.locator('#blocks .block[data-id="t"] [data-row="3"][data-cell="0"]').boundingBox();
    if (gripBox && lastRow) {
      await fresh.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2);
      await fresh.mouse.down();
      await fresh.mouse.move(gripBox.x + 3, lastRow.y + lastRow.height - 2, { steps: 10 });
      await fresh.waitForTimeout(120);
      await fresh.mouse.up();
      await fresh.waitForTimeout(300);
    }
    const movedRaws = await raws();
    const movedValues = await values();
    const chartDoc = await save();
    const chartText = chartDoc?.pages?.[0]?.blocks?.find((block) => block.id === "g")?.text;
    result.lineMoveKeepsRangesBeyondTable = movedRaws === "1|=SUM(A1:A10)|=SUM(1:20)/3||/4||/2||" && movedValues.startsWith("1|10|")
      && chartText === 'table(id="t")\nbar(A1:A10, A1:A10)';
    result.lineMoveEvidence = JSON.stringify({ gripFound: Boolean(gripBox), movedRaws, movedValues, chartText });

    // ---- 5) #117 Undo のあとの見えないセルの範囲 ----
    await openDoc({ pages: [{ id: "P1", title: "Undo range", blocks: [
      { id: "t", type: "table", rows: [["", "1"], ["a", "b"], ["c", "d"]].map((line) => line.map((text) => ({ text }))) },
    ] }], fonts: [], attachments: [] });
    const cellAt = (r, c) => fresh.locator('#blocks .block[data-id="t"] [data-row="' + r + '"][data-cell="' + c + '"]');
    await cellAt(0, 0).click();
    await fresh.keyboard.type("Q");
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(200);
    await cellAt(1, 0).click();
    await cellAt(2, 1).click({ modifiers: ["Shift"] });
    await fresh.waitForTimeout(150);
    const rangeBefore = await fresh.evaluate(() => document.querySelectorAll("#blocks .cell-selected").length);
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(250);
    const rangeAfterUndo = await fresh.evaluate(() => document.querySelectorAll("#blocks .cell-selected").length);
    await fresh.keyboard.press("Delete");
    await fresh.waitForTimeout(250);
    const afterDelete = await values();
    result.undoKeepsRangeVisible = rangeBefore === 4 && rangeAfterUndo === 4;
    result.undoRangeIgnoresKeysOutside = afterDelete.split("/").slice(1).join("/") === "a|b/c|d";
    result.undoRangeEvidence = JSON.stringify({ rangeBefore, rangeAfterUndo, afterDelete });
    result.dataLossFixNoPageErrors = pageErrors.length === 0;
    if (pageErrors.length) result.dataLossFixPageErrors = pageErrors.join(" | ");
  } finally {
    await context.close();
  }
  return result;
}

