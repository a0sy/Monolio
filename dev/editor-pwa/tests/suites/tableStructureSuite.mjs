// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { join } from "node:path";
import { DOWNLOADS, insertBlock } from "../lib.mjs";
import { freshPageRunner, tableShape, focusCell, useTool, dragCells, makeTable, fillTable } from "../fresh-page.mjs";

// ---- 表の形と操作(ヘッダー行・結合と行列の挿入削除・セルの中のキー・書式の道具・行列の選択つまみ・セルの色) ----
// 2026-08〜09 に報告された不具合(旧 BUGS.md の Bug・Open・New の番号)の再発防止。
export default async function tableStructureSuite({ context }) {
  const result = {};
  const withPage = freshPageRunner(context);

  // Bug 3: ヘッダー行 (th) へフォーカスできること。
  await withPage(async (fresh) => {
    await makeTable(fresh);
    await useTool(fresh, "header", 0, 0);
    result.tableHeaderToggleKeepsFocus = await fresh.evaluate(() => (
      document.activeElement?.tagName === "TH" && document.activeElement?.dataset.row === "0"
    ));
    await focusCell(fresh, 1, 0);
    await fresh.keyboard.press("Shift+Tab");
    await fresh.waitForTimeout(150);
    result.tableShiftTabReachesHeaderRow = await fresh.evaluate(() => (
      document.activeElement?.tagName === "TH" && document.activeElement?.dataset.row === "0"
    ));
  });

  // Bug 6: 結合セルをまたぐ列の挿入で、列がまっすぐのまま結合が1列伸びること。
  await withPage(async (fresh) => {
    await makeTable(fresh);
    await fillTable(fresh, [["a1", "b1", "c1"], ["a2", "b2", "c2"], ["a3", "b3", "c3"]]);
    await dragCells(fresh, [0, 0], [1, 1]);
    await fresh.locator('#table-toolbar .table-tool[data-tool="merge"]').click();
    await fresh.waitForTimeout(250);
    await useTool(fresh, "col-before", 2, 1);
    const rows = await tableShape(fresh);
    const merged = rows.flat().find((cell) => cell.row === 0 && cell.cell === 0);
    const bottom = rows[2] ?? [];
    result.columnInsertAcrossMergeKeepsGrid = merged?.colSpan === 3
      && bottom.length === 4 && bottom[0]?.text === "a3" && bottom[1]?.text === ""
      && bottom[2]?.text === "b3" && bottom[3]?.text === "c3";
  });

  // Bug 7: 縦結合に覆われた行を消しても、繰り上がった行が飲み込まれないこと。
  await withPage(async (fresh) => {
    await makeTable(fresh);
    await fillTable(fresh, [["a1", "b1", "c1"], ["a2", "b2", "c2"], ["a3", "b3", "c3"]]);
    await dragCells(fresh, [0, 0], [1, 0]);
    await fresh.locator('#table-toolbar .table-tool[data-tool="merge"]').click();
    await fresh.waitForTimeout(250);
    await useTool(fresh, "row-delete", 1, 1);
    const rows = await tableShape(fresh);
    const texts = rows.flat().map((cell) => cell.text);
    const merged = rows.flat().find((cell) => cell.row === 0 && cell.cell === 0);
    result.rowDeleteUnderVerticalMergeKeepsNextRow = merged?.rowSpan === 1
      && texts.includes("a3") && texts.includes("b3") && texts.includes("c3");
  });

  await withPage(async (fresh) => {
    await makeTable(fresh);
    await focusCell(fresh, 0, 0);
    await fresh.keyboard.press("Shift+Tab");
    await fresh.waitForTimeout(200);
    result.tableFirstCellShiftTabStays = await fresh.evaluate(() => (
      document.activeElement?.dataset?.row === "0" && document.activeElement?.dataset?.cell === "0"
    ));
  });

  // New-1: セル内の Enter はブロックを増やさず、下の行の同じ列へ移る。
  await withPage(async (fresh) => {
    await makeTable(fresh);
    const blocksBefore = await fresh.evaluate(() => document.querySelectorAll("#blocks .block").length);
    await focusCell(fresh, 0, 0);
    await fresh.keyboard.type("x");
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(250);
    const afterFirst = await fresh.evaluate(() => ({
      blocks: document.querySelectorAll("#blocks .block").length,
      row: document.activeElement?.dataset?.row,
      cell: document.activeElement?.dataset?.cell,
    }));
    result.tableCellEnterMovesToRowBelow = afterFirst.row === "1" && afterFirst.cell === "0";
    await focusCell(fresh, 2, 0);
    await fresh.keyboard.press("Enter");
    await fresh.keyboard.press("Enter");
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(300);
    const afterLast = await fresh.evaluate(() => ({
      blocks: document.querySelectorAll("#blocks .block").length,
      row: document.activeElement?.dataset?.row,
    }));
    result.tableCellEnterAddsNoBlock = afterFirst.blocks === blocksBefore && afterLast.blocks === blocksBefore;
    result.tableCellEnterLastRowStays = afterLast.row === "2";
  });

  // New-8: 表のセルを編集している間、効かない書式ツールは無効表示になる。
  await withPage(async (fresh) => {
    await makeTable(fresh);
    await focusCell(fresh, 0, 0);
    const whileEditing = await fresh.evaluate(() => ({
      bold: document.querySelector("#format-bold").disabled,
      font: document.querySelector("#format-font").disabled,
      // 文字色・背景色・Tx は「セルの色」として効くので、無効にしない。
      color: document.querySelector("#format-color-trigger").disabled,
      reset: document.querySelector("#format-reset").disabled,
      tableToolEnabled: !document.querySelector("#table-toolbar .table-tool").disabled,
    }));
    await fresh.locator("#blocks .block-content").first().click();
    await fresh.waitForTimeout(250);
    const afterLeaving = await fresh.evaluate(() => ({
      bold: document.querySelector("#format-bold").disabled,
      font: document.querySelector("#format-font").disabled,
    }));
    result.cellEditingDisablesFormatTools = whileEditing.bold && whileEditing.font
      && !whileEditing.color && !whileEditing.reset && whileEditing.tableToolEnabled;
    result.formatToolsReenableOutsideTable = !afterLeaving.bold && !afterLeaving.font;
  });

  await withPage(async (fresh) => {
    await makeTable(fresh);
    await focusCell(fresh, 1, 1);
    result.tableRangeHandlesAppearForActiveCell = await fresh.evaluate(() => {
      const handles = [...document.querySelectorAll(".table-range-handle")];
      const td = document.querySelector('#blocks .editor-table [data-row="1"][data-cell="1"]');
      const cellRect = td.getBoundingClientRect();
      const tableRect = document.querySelector("#blocks .editor-table").getBoundingClientRect();
      const column = handles.find((h) => h.dataset.handle === "column")?.getBoundingClientRect();
      const rowHandle = handles.find((h) => h.dataset.handle === "row")?.getBoundingClientRect();
      return handles.length === 2
        && column && Math.abs((column.left + column.width / 2) - (cellRect.left + cellRect.width / 2)) < 3
        && Math.abs((column.top + column.height / 2) - tableRect.top) < 6
        && rowHandle && Math.abs((rowHandle.top + rowHandle.height / 2) - (cellRect.top + cellRect.height / 2)) < 3
        && Math.abs((rowHandle.left + rowHandle.width / 2) - tableRect.left) < 6;
    });
    await fresh.locator('.table-range-handle[data-handle="column"]').click();
    await fresh.waitForTimeout(200);
    result.tableColumnHandleSelectsColumn = await fresh.evaluate(() => {
      const selected = [...document.querySelectorAll("#blocks .editor-table .cell-selected")];
      return selected.length === 3 && selected.every((node) => node.dataset.cell === "1");
    });
    await fresh.locator('.table-range-handle[data-handle="row"]').click();
    await fresh.waitForTimeout(200);
    result.tableRowHandleSelectsRow = await fresh.evaluate(() => {
      const selected = [...document.querySelectorAll("#blocks .editor-table .cell-selected")];
      return selected.length === 3 && selected.every((node) => node.dataset.row === "1");
    });
    await focusCell(fresh, 0, 2);
    result.tableRangeHandlesFollowActiveCell = await fresh.evaluate(() => {
      const handles = [...document.querySelectorAll(".table-range-handle")];
      const td = document.querySelector('#blocks .editor-table [data-row="0"][data-cell="2"]');
      const cellRect = td.getBoundingClientRect();
      const column = handles.find((h) => h.dataset.handle === "column")?.getBoundingClientRect();
      return handles.length === 2
        && column && Math.abs((column.left + column.width / 2) - (cellRect.left + cellRect.width / 2)) < 3;
    });
    await fresh.locator('.table-range-handle[data-handle="row"]').click();
    await fresh.waitForTimeout(150);
    await fresh.locator('#table-toolbar .table-tool[data-tool="merge"]').click();
    await fresh.waitForTimeout(300);
    result.tableRowSelectionCanMerge = await fresh.evaluate(() => (
      document.querySelector('#blocks .editor-table [data-row="0"][data-cell="0"]')?.colSpan === 3
    ));
    await fresh.locator("#blocks .block-content").first().click();
    await fresh.waitForTimeout(250);
    result.tableRangeHandlesHideOutsideTable = await fresh.evaluate(() => (
      document.querySelectorAll(".table-range-handle").length === 0
    ));
  });

  await withPage(async (fresh) => {
    const cellStyle = (r, c) => fresh.evaluate(([row, cell]) => {
      const td = document.querySelector('#blocks .editor-table [data-row="' + row + '"][data-cell="' + cell + '"]');
      return { color: td.style.color, background: td.style.backgroundColor };
    }, [r, c]);
    const clickCell = async (r, c) => {
      await fresh.locator('#blocks .editor-table [data-row="' + r + '"][data-cell="' + c + '"]').click();
      await fresh.waitForTimeout(200);
    };
    await makeTable(fresh);
    await clickCell(0, 0);
    await fresh.keyboard.type("colored");
    await fresh.locator("#format-color-trigger").click();
    await fresh.waitForTimeout(150);
    await fresh.locator("#format-background-options .color-swatch").nth(1).click();
    await fresh.waitForTimeout(250);
    await fresh.locator("#format-color-trigger").click();
    await fresh.waitForTimeout(150);
    await fresh.locator("#format-color-options .color-swatch").nth(2).click();
    await fresh.waitForTimeout(250);
    const colored = await cellStyle(0, 0);
    result.cellBackgroundAndTextColorApply = Boolean(colored.background) && Boolean(colored.color);
    await fresh.keyboard.type("X");
    await fresh.waitForTimeout(150);
    // 再描画（モデルからの描き直し）後も色が残り、セルの文字が表の外へ
    // 漏れないこと（セル入力が block.text を汚していた潜在バグの再発防止）。
    await insertBlock(fresh);
    await fresh.waitForTimeout(250);
    const rendered = await fresh.evaluate(() => {
      const content = document.querySelector("#blocks .block.type-table .block-content");
      const td = document.querySelector('#blocks .editor-table [data-row="0"][data-cell="0"]');
      return {
        blockText: content.textContent,
        firstChildIsTable: content.firstElementChild?.tagName === "TABLE",
        cellText: td.textContent,
        background: td.style.backgroundColor || [...td.classList].find((name) => name.startsWith("bg-")) || "",
        color: td.style.color || [...td.classList].find((name) => name.startsWith("c-")) || "",
      };
    });
    result.cellColorsSurviveRerender = Boolean(rendered.background) && Boolean(rendered.color);
    result.cellTypingDoesNotLeakIntoBlockText = rendered.cellText === "coloredX"
      && rendered.blockText === "coloredX" && rendered.firstChildIsTable;
    await clickCell(1, 0);
    await fresh.locator('.table-range-handle[data-handle="row"]').click();
    await fresh.waitForTimeout(150);
    await fresh.locator("#format-color-trigger").click();
    await fresh.waitForTimeout(150);
    await fresh.locator("#format-background-options .color-swatch").nth(3).click();
    await fresh.waitForTimeout(250);
    result.rowSelectionBackgroundColorsAllCells = await fresh.evaluate(() => (
      [...document.querySelectorAll('#blocks .editor-table [data-row="1"]')]
        .every((td) => Boolean(td.style.backgroundColor))
    ));
    await clickCell(0, 0);
    await fresh.locator("#format-reset").click();
    await fresh.waitForTimeout(250);
    const reset = await cellStyle(0, 0);
    result.cellFormatResetClearsColors = !reset.color && !reset.background
      && await fresh.evaluate(() => (
        [...document.querySelectorAll('#blocks .editor-table [data-row="1"]')]
          .every((td) => Boolean(td.style.backgroundColor))
      ));
    const downloadPromise = fresh.waitForEvent("download");
    await fresh.keyboard.press("Escape");
    await fresh.keyboard.press("Control+s");
    const download = await downloadPromise;
    const savedPath = join(DOWNLOADS, "cell-color-probe.html");
    await download.saveAs(savedPath);
    const viewer = await context.newPage();
    try {
      await viewer.goto("file:///" + savedPath.replaceAll("\\", "/"), { waitUntil: "domcontentloaded" });
      result.exportedCellKeepsColors = await viewer.evaluate(() => {
        const rows = [...document.querySelectorAll("table.doc-table tr")];
        const row1 = rows[1] ? [...rows[1].querySelectorAll("td")] : [];
        const cleared = rows[0]?.querySelector("td");
        const colored = (td) => Boolean(td.style.backgroundColor) || /\bbg-[a-z]+\b/.test(td.className);
        return row1.length === 3 && row1.every(colored)
          && cleared && !colored(cleared) && !cleared.style.color && !/\bc-[a-z]+\b/.test(cleared.className);
      });
    } finally {
      await viewer.close();
    }
  });

  return result;
}
