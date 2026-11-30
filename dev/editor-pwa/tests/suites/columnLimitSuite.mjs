// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- 段組みの列の数の上限(v262。Issue #142) ----
// 落とした後の形は、開くときの寄せでも 8 列に戻るので、ドラッグ中の「右に列を作る」印(.drop-right)で canCreateColumn を見る。
export default async function columnLimitSuite({ context }) {
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  const result = {};
  let opened = 0;
  let saved = 0;
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    const openLiteral = async (blocks) => {
      const literal = { title: "ColumnLimit", fonts: [], attachments: [], pages: [{ id: "CL1", title: "ColumnLimit", blocks }] };
      const source = join(OUT, "column-limit-" + (opened += 1) + ".html");
      await writeFile(source, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
      const chooser = fresh.waitForEvent("filechooser");
      await openMenu(fresh, "file");
      await fresh.locator("#menu-open-document").click();
      await (await chooser).setFiles(source);
      await fresh.waitForFunction((id) => document.querySelector('#blocks .block[data-id="' + id + '"]'), blocks[0].id, { timeout: 5000 }).catch(() => {});
      await fresh.waitForTimeout(400);
    };
    const columnBlocks = (count) => [
      ...Array.from({ length: count }, (_, index) => ({
        id: "c" + index, type: "paragraph", text: "col" + index, columnGroup: "g1", columnIndex: index, columnWidth: index + 1,
      })),
      { id: "out", type: "paragraph", text: "Outside block" },
    ];
    const screenColumns = () => fresh.evaluate(() => {
      const layout = document.querySelector("#blocks .doc-columns");
      return layout ? [...layout.querySelectorAll(":scope > .doc-column")]
        .map((column) => [...column.querySelectorAll(".block")].map((row) => row.querySelector(".block-content")?.textContent ?? "")) : [];
    });
    const savedModel = async () => {
      const download = fresh.waitForEvent("download");
      await fresh.keyboard.press("Control+s");
      const path = join(DOWNLOADS, "column-limit-saved-" + (saved += 1) + ".html");
      await (await download).saveAs(path);
      await fresh.waitForTimeout(150);
      const html = await readFile(path, "utf8");
      return fresh.evaluate((text) => {
        const parsed = window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(text));
        const doc = parsed.document || parsed;
        return doc.pages[0].blocks.map((block) => block.text + (block.columnGroup ? ":" + block.columnIndex + "/" + block.columnWidth : ""));
      }, html);
    };
    const rightMarkWhileDragging = async (sourceText, targetText) => {
      const source = fresh.locator(".block", { hasText: sourceText }).locator(".drag-grip");
      const target = fresh.locator(".block", { hasText: targetText });
      const sourceRect = await source.boundingBox();
      const targetRect = await target.boundingBox();
      if (!sourceRect || !targetRect) return null;
      await fresh.mouse.move(sourceRect.x + sourceRect.width / 2, sourceRect.y + sourceRect.height / 2);
      await fresh.mouse.down();
      await fresh.mouse.move(targetRect.x + targetRect.width - 2, targetRect.y + targetRect.height / 2, { steps: 16 });
      const marked = await target.evaluate((row) => row.classList.contains("drop-right"));
      await fresh.mouse.up();
      return marked;
    };
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const range = (count) => Array.from({ length: count }, (_, index) => index);

    result.columnLimitIsEight = await fresh.evaluate(() => window.SingleHtmlFormat.MAX_COLUMNS === 8);

    await openLiteral(columnBlocks(7));
    result.sevenColumnDocumentStaysSeven = same(await screenColumns(), range(7).map((index) => ["col" + index]));

    result.rightMarkShownBelowLimit = await rightMarkWhileDragging("Outside block", "col6") === true;
    result.eighthColumnCanBeCreated = same(await screenColumns(), [...range(7).map((index) => ["col" + index]), ["Outside block"]]);

    await openLiteral(columnBlocks(8));
    result.rightMarkHiddenAtLimit = await rightMarkWhileDragging("Outside block", "col7") === false;
    const afterNinth = await screenColumns();
    result.ninthColumnIsPrevented = afterNinth.length === 8 && afterNinth[7].includes("col7") && afterNinth[7].includes("Outside block");

    await openLiteral(columnBlocks(10));
    result.tenColumnDocumentFoldsIntoEight = same(await screenColumns(), [...range(7).map((index) => ["col" + index]), ["col7", "col8", "col9"]]);
    result.tenColumnDocumentSavesAsEight = same(await savedModel(), [
      ...range(10).map((index) => "col" + index + ":" + Math.min(index, 7) + "/" + (Math.min(index, 7) + 1)),
      "Outside block",
    ]);
  } finally {
    await fresh.close();
  }
  return result;
}
