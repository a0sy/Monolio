// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { insertBlock, openMenu, skipTime } from "../lib.mjs";
import { freshPageRunner } from "../fresh-page.mjs";

// ---- Undo のまとまり(新規文書の後・続けて打った文字) ----
// 2026-08〜09 に報告された不具合(旧 BUGS.md の Bug・Open・New の番号)の再発防止。
export default async function undoGroupingSuite({ context }) {
  const result = {};
  const withPage = freshPageRunner(context);

  // Bug 9: 新規文書の直後に Ctrl+Z しても、前の文書が呼び戻されないこと。
  await withPage(async (fresh) => {
    await fresh.locator("#blocks .block-content").nth(1).click();
    await fresh.keyboard.press("Control+A");
    await fresh.keyboard.type("previous document body");
    await fresh.waitForTimeout(150);
    await openMenu(fresh, "file");
    await fresh.locator("#menu-new-document").click();
    await fresh.waitForTimeout(300);
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(300);
    result.undoAfterNewDocumentKeepsNewDocument = await fresh.evaluate(() => (
      ![...document.querySelectorAll("#blocks .block-content")]
        .some((n) => n.textContent.includes("previous document body"))
    ));
  });

  await withPage(async (fresh) => {
    await insertBlock(fresh);
    await fresh.keyboard.type("first");
    await skipTime(fresh, 1700);
    await fresh.keyboard.type("second");
    await fresh.waitForTimeout(150);
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(300);
    const afterUndo = await fresh.evaluate(() => ({
      texts: [...document.querySelectorAll("#blocks .block-content")].map((n) => n.textContent),
      activeText: document.activeElement?.closest?.(".block-content")?.textContent ?? null,
    }));
    result.undoCoalescesTypingBurst = afterUndo.texts.includes("first")
      && !afterUndo.texts.some((text) => text.includes("second"));
    result.undoReturnsCaretToEditedBlock = afterUndo.activeText === "first";
    await fresh.keyboard.press("Control+y");
    await fresh.waitForTimeout(300);
    result.redoRestoresCoalescedBurst = await fresh.evaluate(() => (
      [...document.querySelectorAll("#blocks .block-content")].some((n) => n.textContent === "firstsecond")
    ));
  });

  return result;
}
