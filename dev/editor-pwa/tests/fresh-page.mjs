// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { PORT, insertBlock, seedStarterBlocks } from "./lib.mjs";

// 1つの確かめごとに新しいページを開いて、文書全体の状態に頼らずに確かめるため。
export function freshPageRunner(context) {
  return async (run) => {
    const fresh = await context.newPage();
    fresh.on("dialog", (dialog) => dialog.accept());
    try {
      await fresh.goto("http://127.0.0.1:" + PORT + "/");
      await fresh.waitForSelector("#blocks .block-content");
      // 見出し1・段落・ToDo の3つのブロックから始める(このやり方のテストは、その3つがある前提で書いてある。lib.mjs の seedStarterBlocks)。
      await seedStarterBlocks(fresh);
      await run(fresh);
    } finally {
      await fresh.close();
    }
  };
}

// ---- 表の操作(最初の表を対象にする) ----
export const tableShape = (fresh) => fresh.evaluate(() => {
  const table = document.querySelector("#blocks .block.type-table .editor-table");
  if (!table) return null;
  return [...table.querySelectorAll("tr")].map((tr) => (
    [...tr.querySelectorAll("td, th")].map((td) => ({
      tag: td.tagName.toLowerCase(),
      row: Number(td.dataset.row),
      cell: Number(td.dataset.cell),
      colSpan: td.colSpan,
      rowSpan: td.rowSpan,
      text: td.textContent,
    }))
  ));
});
export const setCell = async (fresh, r, c, text) => {
  await fresh.evaluate(([row, cell, value]) => {
    const td = document.querySelector('#blocks .block.type-table .editor-table [data-row="' + row + '"][data-cell="' + cell + '"]');
    td.focus();
    td.textContent = value;
    td.dispatchEvent(new Event("input", { bubbles: true }));
    td.blur();
  }, [r, c, text]);
  await fresh.waitForTimeout(60);
};
export const focusCell = async (fresh, r, c) => {
  await fresh.evaluate(([row, cell]) => {
    document.querySelector('#blocks .block.type-table .editor-table [data-row="' + row + '"][data-cell="' + cell + '"]')?.focus();
  }, [r, c]);
  await fresh.waitForTimeout(120);
};
export const useTool = async (fresh, tool, r, c) => {
  await focusCell(fresh, r, c);
  await fresh.locator('#table-toolbar .table-tool[data-tool="' + tool + '"]').click();
  await fresh.waitForTimeout(250);
};
export const dragCells = async (fresh, from, to) => {
  const box = await fresh.evaluate(([a, b]) => {
    const q = (r, c) => document.querySelector('#blocks .block.type-table .editor-table [data-row="' + r + '"][data-cell="' + c + '"]');
    const one = q(a[0], a[1]).getBoundingClientRect();
    const two = q(b[0], b[1]).getBoundingClientRect();
    return {
      from: { x: one.left + one.width / 2, y: one.top + one.height / 2 },
      to: { x: two.left + two.width / 2, y: two.top + two.height / 2 },
    };
  }, [from, to]);
  await fresh.mouse.move(box.from.x, box.from.y);
  await fresh.mouse.down();
  await fresh.mouse.move(box.to.x, box.to.y, { steps: 8 });
  await fresh.mouse.up();
  await fresh.waitForTimeout(200);
};
export const makeTable = async (fresh) => {
  await insertBlock(fresh, "table");
  await fresh.waitForTimeout(250);
};
export const fillTable = async (fresh, labels) => {
  for (let r = 0; r < labels.length; r += 1) {
    for (let c = 0; c < labels[r].length; c += 1) await setCell(fresh, r, c, labels[r][c]);
  }
};
