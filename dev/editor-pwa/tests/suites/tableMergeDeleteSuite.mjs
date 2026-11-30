// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- 表の結合し直し・結合の先頭の行列の削除・キャレットのあるセルの行列の削除 ----
// (C) すでに結合したセルを含めて結合し直しても、文字が重ならない(覆われた位置の写しを数えない)。
// (D) 結合の先頭の行(列)を消しても、引き継いだセルが色などを保つ。
// (E) セルにキャレットがあるまま行・列を消しても、消えたセルの blur でエラーにならない。
export default async function tableMergeDeleteSuite({ context }) {
  const fresh = await context.newPage();
  const dialogs = [];
  fresh.on("dialog", (dialog) => { dialogs.push(dialog.message()); dialog.accept(); });
  const pageErrors = [];
  fresh.on("pageerror", (error) => pageErrors.push(String(error?.message || error)));
  const result = {};
  const cells = (...values) => values.map((text) => ({ text, colSpan: 1, rowSpan: 1 }));
  let fileIndex = 0;

  const openLiteral = async (literal) => {
    const source = join(OUT, "tableMergeDelete-" + (fileIndex += 1) + ".html");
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
    const path = join(DOWNLOADS, "tableMergeDelete-saved-" + (fileIndex += 1) + ".html");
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
  const grid = (blockId) => fresh.evaluate((id) => [...document.querySelectorAll(`#blocks .block[data-id="${id}"] .editor-table tr`)]
    .map((tr) => [...tr.querySelectorAll("td, th")].map((td) => td.textContent)), blockId);
  const drag = async (blockId, r0, c0, r1, c1) => {
    const a = await fresh.locator(cellSelector(blockId, r0, c0)).boundingBox();
    const b = await fresh.locator(cellSelector(blockId, r1, c1)).boundingBox();
    await fresh.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await fresh.mouse.down();
    await fresh.mouse.move((a.x + b.x) / 2 + b.width / 2, (a.y + b.y) / 2 + b.height / 2, { steps: 4 });
    await fresh.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
    await fresh.mouse.up();
    await fresh.waitForTimeout(150);
  };

  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    // ---- (C) 結合済みのセルを含めて結合し直しても、文字が重ならない ----
    await openLiteral({ title: "Merge", fonts: [], attachments: [], pages: [{ id: "P1", title: "Merge", blocks: [
      { id: "m1", type: "table", text: "", rows: [
        [{ text: "X", colSpan: 2, rowSpan: 1 }, { text: "", covered: true }, { text: "Y" }],
        cells("1", "2", "3"),
      ] },
      { id: "m2", type: "table", text: "", rows: [
        [{ text: "5", colSpan: 2, rowSpan: 1 }, { text: "", covered: true }, { text: "" }],
        cells("1", "2", "3"),
      ] },
    ] }] });
    await drag("m1", 0, 0, 0, 2);
    await fresh.locator('#table-toolbar .table-tool[data-tool="merge"]').click();
    await fresh.waitForTimeout(300);
    const m1 = await grid("m1");
    await drag("m2", 0, 0, 0, 2);
    await fresh.locator('#table-toolbar .table-tool[data-tool="merge"]').click();
    await fresh.waitForTimeout(300);
    const m2 = await grid("m2");
    result.remergeDoesNotDuplicateMergedText = JSON.stringify(m1[0]) === JSON.stringify(["X Y"])
      && JSON.stringify(m2[0]) === JSON.stringify(["5"]);

    // ---- (D) 結合の先頭の行・列を消しても、引き継いだセルの色が残る ----
    await openLiteral({ title: "Colors", fonts: [], attachments: [], pages: [{ id: "P1", title: "Colors", blocks: [
      { id: "c1", type: "table", text: "", rows: [
        [{ text: "M", rowSpan: 2, colSpan: 1, background: "#ffcc00", color: "#ff0000" }, { text: "a" }],
        [{ text: "", covered: true }, { text: "b" }],
        cells("c", "d"),
      ] },
      { id: "c2", type: "table", text: "", rows: [
        [{ text: "N", rowSpan: 2, colSpan: 2, background: "#00ccff" }, { text: "", covered: true }, { text: "p" }],
        [{ text: "", covered: true }, { text: "", covered: true }, { text: "q" }],
        cells("r", "s", "t"),
      ] },
    ] }] });
    await tool("c1", "row-delete", 0, 1);
    await tool("c2", "col-delete", 2, 0);
    const colorModel = await save();
    const c1 = colorModel.pages[0].blocks.find((block) => block.id === "c1").rows;
    const c2 = colorModel.pages[0].blocks.find((block) => block.id === "c2").rows;
    result.deletingFirstRowOrColumnOfMergeKeepsCellColor = c1[0][0].text === "M" && c1[0][0].background === "#ffcc00" && c1[0][0].color === "#ff0000"
      && c2[0][0].text === "N" && c2[0][0].background === "#00ccff" && c2[0][0].rowSpan === 2 && c2[0][0].colSpan === 1;

    // ---- (E) キャレットのあるセルの行・列を消しても、エラーにならない ----
    await openLiteral({ title: "Blur", fonts: [], attachments: [], pages: [{ id: "P1", title: "Blur", blocks: [
      { id: "e1", type: "table", text: "", rows: [cells("1", "2", "=A1+B1"), cells("3", "4", "=A2+B2"), cells("5", "6", "=SUM(A1:A3)")] },
    ] }] });
    pageErrors.length = 0;
    await tool("e1", "row-delete", 2, 0);
    await tool("e1", "col-delete", 0, 2);
    result.deletingFocusedRowOrColumnHasNoError = pageErrors.length === 0
      && JSON.stringify(await grid("e1")) === JSON.stringify([["1", "2"], ["3", "4"]]);
    if (!result.deletingFocusedRowOrColumnHasNoError) console.log("  tableMergeDeleteSuite pageErrors:", pageErrors.join(" / "));

    return result;
  } finally {
    await fresh.close();
  }
}

