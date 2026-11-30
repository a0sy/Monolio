// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { insertBlock } from "../lib.mjs";
import { freshPageRunner } from "../fresh-page.mjs";

// ---- 目次から、閉じたトグルの中の見出しへ移る ----
// 2026-08〜09 に報告された不具合(旧 BUGS.md の Bug・Open・New の番号)の再発防止。
export default async function tocJumpSuite({ context }) {
  const result = {};
  const withPage = freshPageRunner(context);

  // New-3: 目次から、閉じたトグルの中の見出しへも移れる（祖先を開いて移動）。
  await withPage(async (fresh) => {
    await insertBlock(fresh, "toggle heading 1");
    await fresh.keyboard.type("親見出し");
    await fresh.keyboard.press("Enter");
    await fresh.keyboard.type("## 子見出し");
    await fresh.waitForTimeout(200);
    const childId = await fresh.evaluate(() => (
      [...document.querySelectorAll("#blocks .block-content")]
        .find((item) => item.textContent === "子見出し")?.dataset.id ?? null
    ));
    await fresh.locator('#blocks .block[data-id="' + childId + '"] .insert-block').click();
    await fresh.keyboard.press("Shift+Tab");
    await fresh.keyboard.type("/toc");
    await fresh.waitForTimeout(300);
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(300);
    await fresh.locator("#blocks .block.type-toggleHeading1 .toggle-caret").click();
    await fresh.waitForTimeout(250);
    result.tocKeepsHiddenHeadingListed = await fresh.evaluate(() => (
      ![...document.querySelectorAll("#blocks .block-content")].some((item) => item.textContent === "子見出し")
      && [...document.querySelectorAll("#blocks .toc > a")].some((item) => item.textContent === "子見出し")
    ));
    await fresh.locator("#blocks .toc > a", { hasText: "子見出し" }).click();
    await fresh.waitForTimeout(300);
    const state = await fresh.evaluate(() => ({
      childVisible: [...document.querySelectorAll("#blocks .block-content")]
        .some((item) => item.textContent === "子見出し"),
      activeText: document.activeElement?.closest?.(".block-content")?.textContent ?? null,
      toggleOpen: document.querySelector('#blocks .block.type-toggleHeading1 .toggle-caret')?.getAttribute("aria-expanded") === "true" && Boolean(document.querySelector('#blocks .block.type-toggleHeading1 details.toggle[open]')),
    }));
    result.tocClickOpensClosedToggle = state.childVisible && state.toggleOpen;
    result.tocClickFocusesHiddenHeading = state.activeText === "子見出し";
  });

  return result;
}
