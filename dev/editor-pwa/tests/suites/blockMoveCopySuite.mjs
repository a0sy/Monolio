// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { dragBlock, insertBlock } from "../lib.mjs";
import { freshPageRunner } from "../fresh-page.mjs";

// ---- ブロックの選択・移動・コピー(添付の貼り戻し・畳んだトグルの移動・段組みへの移動・選択中のキー) ----
// ほかのスイートが見ているもの:
// New-10(ブロックを選択した状態の Tab / Shift+Tab で字下げ)は blockSelectSuite の selectedBlockTabIndentsOnlyThatBlock・
// deepIndentSelectedTabStepsOne(選んだまま Shift+Tab を2回押して2段戻る = 字下げの後も選択が残る)が見る。
export default async function blockMoveCopySuite({ context }) {
  const result = {};
  const withPage = freshPageRunner(context);

  // Bug 8: 添付ブロックをコピー→元を削除→貼り付けで、実データごと戻ること。
  await withPage(async (fresh) => {
    await fresh.evaluate(async () => {
      const target = document.querySelector("#blocks .block-content");
      const canvas = document.createElement("canvas");
      canvas.width = 40;
      canvas.height = 40;
      canvas.getContext("2d").fillRect(0, 0, 40, 40);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      const transfer = new DataTransfer();
      transfer.items.add(new File([blob], "clipboard-image.png", { type: "image/png" }));
      target.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: transfer }));
    });
    await fresh.locator('img[data-attachment-image][alt="clipboard-image.png"]').waitFor({ state: "visible" });
    const attachmentRow = fresh.locator("#blocks .block", { has: fresh.locator("img[data-attachment-image]") });
    await attachmentRow.locator(".drag-grip").click();
    // v125: メニューが開くが、Ctrl 付きのショートカットはそのまま効く(素通りさせている)。
    await fresh.keyboard.press("Escape");
    await fresh.keyboard.press("Control+c");
    await fresh.waitForTimeout(150);
    await fresh.keyboard.press("Delete");
    await fresh.waitForTimeout(250);
    const dataRemoved = await fresh.evaluate(() => document.querySelectorAll("img[data-attachment-image]").length === 0);
    await fresh.locator("#blocks .block .drag-grip").first().click();
    await fresh.keyboard.press("Control+v");
    await fresh.waitForTimeout(300);
    result.blockPasteRestoresDeletedAttachment = dataRemoved && await fresh.evaluate(() => {
      const image = document.querySelector("img[data-attachment-image]");
      const missing = [...document.querySelectorAll("#blocks .block")]
        .some((row) => row.textContent.includes("Missing attachment"));
      return Boolean(image) && !missing;
    });
  });

  // New-7: 折りたたんだトグルをドラッグ移動しても、隠れている子が付いてくる。
  await withPage(async (fresh) => {
    await insertBlock(fresh, "toggle list");
    await fresh.keyboard.type("dragparent");
    await fresh.keyboard.press("Enter");
    await fresh.keyboard.press("Tab");
    await fresh.keyboard.type("dragchild");
    await insertBlock(fresh);
    await fresh.keyboard.press("Shift+Tab");
    await fresh.keyboard.type("dropzone");
    await fresh.waitForTimeout(150);
    await fresh.locator("#blocks .block.type-toggle .toggle-caret").first().click();
    await fresh.waitForTimeout(200);
    await dragBlock(fresh, "dragparent", "dropzone", "after");
    await fresh.locator("#blocks .block.type-toggle .toggle-caret").first().click();
    await fresh.waitForTimeout(250);
    result.dragMovesSubtreeTogether = await fresh.evaluate(() => {
      const rows = [...document.querySelectorAll("#blocks .block")].map((row) => ({
        text: row.querySelector(".block-content")?.textContent ?? "",
        indent: getComputedStyle(row).getPropertyValue("--indent").trim() || "0",
      }));
      const at = (text) => rows.findIndex((row) => row.text === text);
      return at("dropzone") >= 0 && at("dragparent") === at("dropzone") + 1
        && at("dragchild") === at("dragparent") + 1
        && rows[at("dragchild")].indent === "1";
    });
  });

  // New-11〜14: ブロック選択モードのキー操作（Backspace 削除・↑↓・Enter）。
  await withPage(async (fresh) => {
    const gripSelect = async (text) => {
      const rowId = await fresh.evaluate((needle) => (
        [...document.querySelectorAll("#blocks .block-content")]
          .find((n) => n.textContent === needle)?.dataset.id
      ), text);
      await fresh.locator('#blocks .block[data-id="' + rowId + '"] .drag-grip').click();
      // v125: 選択だけしたいので、開いたメニューは閉じる。
      await fresh.keyboard.press("Escape");
      await fresh.waitForTimeout(150);
    };
    const selectedTexts = () => fresh.evaluate(() => (
      [...document.querySelectorAll("#blocks .block.selected")]
        .map((row) => row.querySelector(".block-content")?.textContent ?? "")
    ));
    await insertBlock(fresh);
    await fresh.keyboard.type("arrow-a");
    await insertBlock(fresh);
    await fresh.keyboard.type("arrow-b");
    await fresh.waitForTimeout(150);
    await gripSelect("arrow-a");
    await fresh.keyboard.press("ArrowDown");
    await fresh.waitForTimeout(200);
    const afterDown = await selectedTexts();
    await fresh.keyboard.press("ArrowUp");
    await fresh.waitForTimeout(200);
    const afterUp = await selectedTexts();
    result.selectedBlockArrowMovesSelection = afterDown.length === 1 && afterDown[0] === "arrow-b"
      && afterUp.length === 1 && afterUp[0] === "arrow-a";
    await gripSelect("arrow-b");
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(200);
    await fresh.keyboard.type("X");
    await fresh.waitForTimeout(150);
    result.selectedBlockEnterEntersEditing = await fresh.evaluate(() => (
      [...document.querySelectorAll("#blocks .block-content")].some((n) => n.textContent === "arrow-bX")
      && document.querySelectorAll("#blocks .block.selected").length === 0
    ));
    await gripSelect("arrow-a");
    await fresh.keyboard.press("Backspace");
    await fresh.waitForTimeout(250);
    result.selectedBlockBackspaceDeletes = await fresh.evaluate(() => (
      ![...document.querySelectorAll("#blocks .block-content")].some((n) => n.textContent === "arrow-a")
    ));
  });

  // New-17: 段組みを作るドラッグでも、子ブロックが同じカラムへ付いてくる。
  await withPage(async (fresh) => {
    await insertBlock(fresh);
    await fresh.keyboard.type("coltarget");
    await insertBlock(fresh, "toggle list");
    await fresh.keyboard.type("colparent");
    await fresh.keyboard.press("Enter");
    await fresh.keyboard.press("Tab");
    await fresh.keyboard.type("colchild");
    await fresh.waitForTimeout(200);
    const source = fresh.locator(".block", { hasText: "colparent" }).locator(".drag-grip").first();
    const target = fresh.locator(".block", { hasText: "coltarget" });
    const sourceRect = await source.boundingBox();
    const targetRect = await target.boundingBox();
    await fresh.mouse.move(sourceRect.x + sourceRect.width / 2, sourceRect.y + sourceRect.height / 2);
    await fresh.mouse.down();
    await fresh.mouse.move(targetRect.x + targetRect.width - 2, targetRect.y + targetRect.height / 2, { steps: 16 });
    await fresh.mouse.up();
    await fresh.waitForTimeout(300);
    result.columnDragMovesSubtree = await fresh.evaluate(() => {
      const find = (text) => [...document.querySelectorAll("#blocks .block")]
        .find((row) => row.querySelector(".block-content")?.textContent === text);
      const parent = find("colparent");
      const child = find("colchild");
      const parentColumn = parent?.closest(".doc-column");
      return Boolean(parent?.closest(".doc-columns")) && Boolean(parentColumn)
        && parentColumn === child?.closest(".doc-column")
        && getComputedStyle(child).getPropertyValue("--indent").trim() === "1";
    });
  });

  return result;
}
