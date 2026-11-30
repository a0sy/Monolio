// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { insertBlock } from "../lib.mjs";
import { freshPageRunner } from "../fresh-page.mjs";

// ---- リストと ToDo の印(番号の形・済んだ ToDo の取り消し線) ----
// 2026-08〜09 に報告された不具合(旧 BUGS.md の Bug・Open・New の番号)の再発防止。
export default async function listMarkSuite({ context }) {
  const result = {};
  const withPage = freshPageRunner(context);

  // v188: 済んだ ToDo は、エディタでも取り消し線と薄い色(Notion と同じ。保存HTMLの .todo.done にそろえる。ユーザー指示)。
  // チェックを外せば戻り、Undo でも戻る。
  await withPage(async (fresh) => {
    await fresh.locator("#blocks .block-content").nth(1).click();
    await insertBlock(fresh, "todo");
    await fresh.keyboard.type("todo-strike-check");
    const row = fresh.locator("#blocks .block.type-todo", { hasText: "todo-strike-check" });
    const struck = () => row.evaluate((el) => {
      const style = getComputedStyle(el.querySelector(".block-body .todo") || el.querySelector(".block-content"));
      return style.textDecorationLine.includes("line-through") && style.color !== getComputedStyle(document.body).color;
    });
    const before = await struck();
    await row.locator(".todo-box").click();
    await fresh.waitForTimeout(100);
    const checked = await struck();
    await row.locator(".todo-box").click();
    await fresh.waitForTimeout(100);
    const unchecked = await struck();
    await row.locator(".todo-box").click();
    await fresh.waitForTimeout(100);
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(200);
    const undone = await fresh.locator("#blocks .block.type-todo", { hasText: "todo-strike-check" }).evaluate((el) => (
      getComputedStyle(el.querySelector(".block-body .todo") || el.querySelector(".block-content")).textDecorationLine.includes("line-through")
    ));
    result.todoDoneIsStruckThrough = !before && checked && !unchecked;
    result.todoDoneStrikeFollowsUndo = !undone;
  });

  await withPage(async (fresh) => {
    await insertBlock(fresh);
    await fresh.keyboard.type("1. item");
    await fresh.waitForTimeout(200);
    await fresh.keyboard.press("Tab");
    await fresh.waitForTimeout(250);
    result.orphanIndentedNumberStartsAtOne = await fresh.evaluate(() => (
      [...document.querySelectorAll("#blocks .block.type-numbered")]
        .find((row) => row.textContent.includes("item"))
        ?.querySelector(".numbered-marker")?.textContent === "1."
    ));
  });

  return result;
}
