// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- 表の行・列の挿入削除に、その表を読むグラフのコードの範囲が追随する ----
// (B) 表の行・列の挿入削除に、その表を読むグラフのコードの範囲も追随する(P18)。Undo 1回で表とコードが一緒に戻る。
export default async function chartFollowTableSuite({ context }) {
  const fresh = await context.newPage();
  const dialogs = [];
  fresh.on("dialog", (dialog) => { dialogs.push(dialog.message()); dialog.accept(); });
  const pageErrors = [];
  fresh.on("pageerror", (error) => pageErrors.push(String(error?.message || error)));
  const result = {};
  const cells = (...values) => values.map((text) => ({ text, colSpan: 1, rowSpan: 1 }));
  let fileIndex = 0;

  const openLiteral = async (literal) => {
    const source = join(OUT, "chartFollowTable-" + (fileIndex += 1) + ".html");
    await writeFile(source, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(source);
    await fresh.waitForFunction((title) => document.querySelector("#doc-title")?.textContent === title, literal.pages[0].title, { timeout: 5000 }).catch(() => {});
    await fresh.waitForTimeout(400);
  };
  const save = async () => {
    await fresh.evaluate(() => document.activeElement?.blur?.());
    const download = fresh.waitForEvent("download");
    await fresh.keyboard.press("Control+s");
    const path = join(DOWNLOADS, "chartFollowTable-saved-" + (fileIndex += 1) + ".html");
    await (await download).saveAs(path);
    const html = await readFile(path, "utf8");
    return fresh.evaluate((text) => window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(text)), html);
  };
  const cellSelector = (blockId, row, cell) => `#blocks .block[data-id="${blockId}"] .editor-table [data-row="${row}"][data-cell="${cell}"]`;
  const tool = async (blockId, name, row, cell) => {
    await fresh.evaluate((selector) => document.querySelector(selector)?.focus(), cellSelector(blockId, row, cell));
    await fresh.waitForTimeout(120);
    await fresh.locator(`#table-toolbar .table-tool[data-tool="${name}"]`).click();
    await fresh.waitForTimeout(260);
  };

  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    // ---- (B) グラフの範囲が表の行・列の挿入削除に追随する ----
    const chartLiteral = { title: "Charts", fonts: [], attachments: [], pages: [{ id: "P1", title: "Charts", blocks: [
      { id: "t1", type: "table", text: "", tableHeader: true, rows: [cells("名前", "値", "合計"), cells("りんご", "10", "=SUM(B2:B4)"), cells("みかん", "20", ""), cells("ぶどう", "30", "")] },
      // 上にある表(t1)を読む。題名の中の範囲の形の文字は書き換えない。
      { id: "g1", type: "chart", text: 'bar(A2:A4, B2:B4, label="B2:B4")\ntitle("A2 の値")' },
      { id: "t2", type: "table", text: "", rows: [cells("x", "1"), cells("y", "2"), cells("z", "3")] },
      { id: "g2", type: "chart", text: "table(1)\nplot(A2:A4, B2:B4)" },
      { id: "g3", type: "chart", text: "bar(A1:A3, B1:B3)" },
    ] }] };
    await openLiteral(chartLiteral);
    const codes = async () => {
      const model = await save();
      const blocks = model.pages[0].blocks;
      const byId = (id) => blocks.find((block) => block.id === id);
      return { g1: byId("g1").text, g2: byId("g2").text, g3: byId("g3").text, formula: byId("t1").rows.map((row) => row[2].text).find((text) => text.startsWith("=")), rows: byId("t1").rows.length };
    };
    const original = await codes();
    await tool("t1", "row-before", 1, 0);
    const inserted = await codes();
    const insertedBars = await fresh.evaluate(() => document.querySelectorAll('.block[data-id="g1"] .chart-svg rect.chart-bar').length);
    result.chartRangesFollowRowInsert = inserted.g1 === 'bar(A3:A5, B3:B5, label="B2:B4")\ntitle("A2 の値")'
      && inserted.g2 === "table(1)\nplot(A3:A5, B3:B5)"
      && inserted.g3 === original.g3
      && inserted.formula === "=SUM(B3:B5)"
      && insertedBars === 3;
    await fresh.evaluate((selector) => document.querySelector(selector)?.focus(), cellSelector("t1", 0, 0));
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(300);
    const undone = await codes();
    result.chartRangeFollowUndoesInOneStep = undone.g1 === original.g1 && undone.g2 === original.g2
      && undone.formula === "=SUM(B2:B4)" && undone.rows === 4;
    await tool("t1", "row-delete", 1, 0);
    const rowDeleted = await codes();
    await tool("t1", "col-before", 1, 1);
    const colInserted = await codes();
    result.chartRangesFollowRowDeleteAndColumnInsert = rowDeleted.g1.startsWith("bar(A2:A3, B2:B3,")
      && rowDeleted.formula === undefined
      && colInserted.g1.startsWith("bar(A2:A3, C2:C3,") && colInserted.g2 === "table(1)\nplot(A2:A3, C2:C3)"
      && colInserted.g3 === original.g3;

    return result;
  } finally {
    await fresh.close();
  }
}

