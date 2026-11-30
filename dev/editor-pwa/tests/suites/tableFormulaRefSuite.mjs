// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { join } from "node:path";
import { DOWNLOADS } from "../lib.mjs";
import { freshPageRunner, tableShape, setCell, focusCell, useTool, dragCells, makeTable } from "../fresh-page.mjs";

// ---- 表の式の参照(行の挿入削除への追随・式のセルの見分け・クリックとドラッグで参照を入れる) ----
// 2026-08〜09 に報告された不具合(旧 BUGS.md の Bug・Open・New の番号)の再発防止。
// ほかのスイートが見ているもの:
// New-2(保存した単一HTMLでは数式セルは計算結果の文字として焼き込まれ、保存した中身には式が残る)は、このファイルの
// exportedFormulaCellUnderlined(保存HTMLのセルの文字が計算値・式は title・doc-formula の印)と、numberTextSuite の
// lowFixFullWidthStoredTextKept(保存HTMLを読み直したモデルに式の文字が残る)が見る。
export default async function tableFormulaRefSuite({ context }) {
  const result = {};
  const withPage = freshPageRunner(context);

  // Bug 5: 行の挿入削除で式の A1 参照が追随し、結果が黙って変わらないこと。
  await withPage(async (fresh) => {
    await makeTable(fresh);
    await setCell(fresh, 0, 0, "10");
    await setCell(fresh, 1, 0, "2");
    await setCell(fresh, 2, 0, "3");
    await setCell(fresh, 0, 1, "=SUM(A1:A3)");
    await setCell(fresh, 1, 1, "=B1*2");
    await setCell(fresh, 2, 1, "=A2");
    await useTool(fresh, "row-before", 0, 0);
    const inserted = (await tableShape(fresh)).flat();
    const at = (r, c) => inserted.find((cell) => cell.row === r && cell.cell === c)?.text;
    result.tableRowInsertKeepsFormulaTargets = at(1, 1) === "15";
    result.tableRowInsertKeepsFormulaChain = at(2, 1) === "30";
    await useTool(fresh, "row-delete", 0, 0);
    await useTool(fresh, "row-delete", 1, 0);
    const removed = (await tableShape(fresh)).flat();
    const afterAt = (r, c) => removed.find((cell) => cell.row === r && cell.cell === c)?.text;
    result.tableRowDeleteShiftsFormulaRange = afterAt(0, 1) === "13";
    await focusCell(fresh, 0, 1);
    result.tableRowDeleteRewritesFormulaText = await fresh.evaluate(() => (
      document.activeElement?.textContent === "=SUM(A1:A2)"
    ));
    // 消した行そのものへの参照は #REF になること（黙って別の値を出さない。
    // v114 で Excel の語彙に合わせ、参照切れは #ERR ではなく #REF と表示する）。
    result.tableDeletedFormulaRefBecomesError = afterAt(1, 1) === "#REF";
  });

  await withPage(async (fresh) => {
    await makeTable(fresh);
    await setCell(fresh, 0, 0, "120");
    await setCell(fresh, 0, 1, "3");
    await setCell(fresh, 0, 2, "=A1*B1");
    await fresh.keyboard.press("Escape");
    await fresh.waitForTimeout(200);
    const cellState = (r, c) => fresh.evaluate(([row, cell]) => {
      const td = document.querySelector('#blocks .editor-table [data-row="' + row + '"][data-cell="' + cell + '"]');
      const style = getComputedStyle(td);
      return {
        text: td.textContent,
        formulaClass: td.classList.contains("doc-formula"),
        underline: style.textDecorationLine.includes("underline") && style.textDecorationStyle === "dotted",
        title: td.getAttribute("title"),
      };
    }, [r, c]);
    const computed = await cellState(0, 2);
    const plain = await cellState(0, 0);
    result.formulaCellShowsDottedUnderline = computed.text === "360" && computed.formulaClass
      && computed.underline && computed.title === "=A1*B1";
    result.plainCellHasNoUnderline = !plain.formulaClass && !plain.underline && plain.title === null;
    await setCell(fresh, 0, 2, "999");
    await setCell(fresh, 1, 0, "=B1*10");
    await fresh.waitForTimeout(150);
    const cleared = await cellState(0, 2);
    const added = await cellState(1, 0);
    result.formulaUnderlineFollowsEdits = !cleared.formulaClass && !cleared.underline
      && added.formulaClass && added.underline;
    await setCell(fresh, 0, 2, "=A1*B1");
    await setCell(fresh, 1, 0, "");
    const downloadPromise = fresh.waitForEvent("download");
    await fresh.keyboard.press("Escape");
    await fresh.keyboard.press("Control+s");
    const download = await downloadPromise;
    const savedPath = join(DOWNLOADS, "formula-underline-probe.html");
    await download.saveAs(savedPath);
    const viewer = await context.newPage();
    try {
      await viewer.goto("file:///" + savedPath.replaceAll("\\", "/"), { waitUntil: "domcontentloaded" });
      result.exportedFormulaCellUnderlined = await viewer.evaluate(() => {
        const cells = [...document.querySelectorAll("table.doc-table td")];
        const computedCell = cells.find((td) => td.textContent === "360");
        const plainCell = cells.find((td) => td.textContent === "120");
        if (!computedCell || !plainCell) return false;
        const style = getComputedStyle(computedCell);
        return computedCell.classList.contains("doc-formula")
          && style.textDecorationLine.includes("underline") && style.textDecorationStyle === "dotted"
          && computedCell.getAttribute("title") === "=A1*B1"
          && !plainCell.classList.contains("doc-formula");
      });
    } finally {
      await viewer.close();
    }
  });

  await withPage(async (fresh) => {
    const clickCell = async (r, c) => {
      await fresh.locator('#blocks .editor-table [data-row="' + r + '"][data-cell="' + c + '"]').click();
      await fresh.waitForTimeout(200);
    };
    const cellText = (r, c) => fresh.evaluate(([row, cell]) => (
      document.querySelector('#blocks .editor-table [data-row="' + row + '"][data-cell="' + cell + '"]')?.textContent
    ), [r, c]);
    const activeCell = () => fresh.evaluate(() => ({
      row: document.activeElement?.dataset?.row ?? null,
      cell: document.activeElement?.dataset?.cell ?? null,
    }));
    await makeTable(fresh);
    await setCell(fresh, 0, 0, "10");
    await setCell(fresh, 0, 1, "4");
    await clickCell(0, 2);
    await fresh.keyboard.type("=");
    await clickCell(0, 0);
    const first = { text: await cellText(0, 2), active: await activeCell() };
    result.formulaClickInsertsReference = first.text === "=A1"
      && first.active.row === "0" && first.active.cell === "2";
    await clickCell(0, 1);
    result.formulaClickReplacesPointedReference = (await cellText(0, 2)) === "=B1";
    await fresh.keyboard.type("*");
    await clickCell(0, 0);
    result.formulaOperatorThenClickAppends = (await cellText(0, 2)) === "=B1*A1";
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(200);
    await fresh.evaluate(() => document.activeElement?.blur?.());
    await fresh.waitForTimeout(200);
    result.formulaPointedComputes = (await cellText(0, 2)) === "40";
    await clickCell(0, 2);
    await fresh.keyboard.press("End");
    await clickCell(1, 1);
    const moved = await activeCell();
    result.formulaNonPointClickMovesNormally = moved.row === "1" && moved.cell === "1"
      && (await cellText(0, 2)) === "40";
    await clickCell(2, 0);
    await fresh.keyboard.type("plain");
    await clickCell(2, 1);
    const plainMove = await activeCell();
    result.plainCellClickStillMoves = plainMove.row === "2" && plainMove.cell === "1"
      && (await cellText(2, 0)) === "plain";
  });

  await withPage(async (fresh) => {
    const box = (r, c) => fresh.evaluate(([row, cell]) => {
      const td = document.querySelector('#blocks .editor-table [data-row="' + row + '"][data-cell="' + cell + '"]');
      if (!td) return null;
      const rect = td.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }, [r, c]);
    const cellText = (r, c) => fresh.evaluate(([row, cell]) => (
      document.querySelector('#blocks .editor-table [data-row="' + row + '"][data-cell="' + cell + '"]')?.textContent
    ), [r, c]);
    const previewState = () => fresh.evaluate(() => ({
      ref: document.querySelectorAll("#blocks .editor-table .ref-preview").length,
      selected: document.querySelectorAll("#blocks .editor-table .cell-selected").length,
      fill: document.querySelectorAll("#blocks .editor-table .fill-preview").length,
      active: (document.activeElement?.dataset?.row ?? "-") + "," + (document.activeElement?.dataset?.cell ?? "-"),
    }));
    const clickCell = async (r, c) => {
      const at = await box(r, c);
      await fresh.mouse.click(at?.x ?? 0, at?.y ?? 0);
      await fresh.waitForTimeout(150);
    };
    const dragCells = async (from, to) => {
      await fresh.mouse.move(from?.x ?? 0, from?.y ?? 0);
      await fresh.mouse.down();
      await fresh.mouse.move(to?.x ?? 0, to?.y ?? 0, { steps: 4 });
      await fresh.mouse.up();
      await fresh.waitForTimeout(150);
    };
    await makeTable(fresh);
    await setCell(fresh, 0, 0, "1");
    await setCell(fresh, 1, 0, "2");
    await setCell(fresh, 0, 1, "3");
    await setCell(fresh, 1, 1, "4");
    await clickCell(2, 2);
    await fresh.keyboard.type("=SUM(");
    const a1 = await box(0, 0);
    const a2 = await box(1, 0);
    const b1 = await box(0, 1);
    const b2 = await box(1, 1);
    await fresh.mouse.move(a1?.x ?? 0, a1?.y ?? 0);
    await fresh.mouse.down();
    await fresh.waitForTimeout(120);
    const atDown = { text: await cellText(2, 2), ...(await previewState()) };
    await fresh.mouse.move(a2?.x ?? 0, a2?.y ?? 0, { steps: 4 });
    await fresh.waitForTimeout(120);
    const midDrag = { text: await cellText(2, 2), ...(await previewState()) };
    await fresh.mouse.move(b2?.x ?? 0, b2?.y ?? 0, { steps: 4 });
    await fresh.waitForTimeout(120);
    const fullDrag = { text: await cellText(2, 2), ...(await previewState()) };
    await fresh.mouse.up();
    await fresh.waitForTimeout(150);
    const afterUp = { text: await cellText(2, 2), ...(await previewState()) };
    result.formulaRangeDragInsertsRange = atDown.text === "=SUM(A1"
      && midDrag.text === "=SUM(A1:A2" && fullDrag.text === "=SUM(A1:B2"
      && afterUp.text === "=SUM(A1:B2" && afterUp.active === "2,2";
    result.formulaRangeDragHighlights = atDown.ref === 1 && midDrag.ref === 2
      && fullDrag.ref === 4 && afterUp.ref === 0;
    result.formulaRangeDragAvoidsCellSelection = midDrag.selected === 0
      && fullDrag.selected === 0 && fullDrag.fill === 0;
    await dragCells(b1, b2);
    result.formulaRangeDragReplacesPrevious = (await cellText(2, 2)) === "=SUM(B1:B2";
    await dragCells(b2, a1);
    result.formulaRangeReverseDragNormalizes = (await cellText(2, 2)) === "=SUM(A1:B2";
    await clickCell(0, 0);
    result.formulaRangeThenClickReplacesWithSingle = (await cellText(2, 2)) === "=SUM(A1";
    await fresh.keyboard.type(",");
    await dragCells(b1, b2);
    result.formulaRangeAfterCommaAppends = (await cellText(2, 2)) === "=SUM(A1,B1:B2";
    await fresh.keyboard.type(")");
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(150);
    await fresh.evaluate(() => document.activeElement?.blur?.());
    await fresh.waitForTimeout(200);
    result.formulaRangeComputes = (await cellText(2, 2)) === "8";
    await clickCell(2, 0);
    await fresh.keyboard.type("=A1+");
    await dragCells(b1, b2);
    result.formulaRangeAfterOperatorInserts = (await cellText(2, 0)) === "=A1+B1:B2";
    await fresh.evaluate(() => document.activeElement?.blur?.());
    await fresh.waitForTimeout(150);
    await clickCell(0, 0);
    await dragCells(a1, b2);
    const normalDrag = await previewState();
    result.formulaRangeNormalDragStillSelects = normalDrag.selected === 4 && normalDrag.ref === 0;
    await clickCell(2, 1);
    await fresh.keyboard.type("=5");
    await fresh.waitForTimeout(150);
    const grip = await fresh.evaluate(() => {
      const handle = document.querySelector("#blocks .table-fill-handle");
      if (!handle) return null;
      const rect = handle.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    });
    const c3 = await box(2, 2);
    await fresh.mouse.move(grip?.x ?? 0, grip?.y ?? 0);
    await fresh.mouse.down();
    await fresh.mouse.move(c3?.x ?? 0, c3?.y ?? 0, { steps: 4 });
    await fresh.waitForTimeout(120);
    const fillState = { text: await cellText(2, 1), ...(await previewState()) };
    await fresh.mouse.up();
    await fresh.waitForTimeout(250);
    result.fillHandleWinsOverPointMode = fillState.text === "=5" && fillState.fill > 0
      && fillState.ref === 0 && (await cellText(2, 2)) === "5";
  });

  return result;
}
