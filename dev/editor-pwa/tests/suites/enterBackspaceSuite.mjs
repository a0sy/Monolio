// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { insertBlock } from "../lib.mjs";
import { freshPageRunner } from "../fresh-page.mjs";

// ---- Enter で分ける・Backspace で戻す(本文・題名・見出し・トグル・区切り線) ----
export default async function enterBackspaceSuite({ context }) {
  const result = {};
  const withPage = freshPageRunner(context);

  // Bug 1: 本文の途中の Enter はキャレット位置で分割し、キャレットは後半の先頭へ。
  await withPage(async (fresh) => {
    await insertBlock(fresh);
    await fresh.keyboard.type("HeadPartTailPart");
    await fresh.evaluate(() => {
      const editable = [...document.querySelectorAll("#blocks .block-content")]
        .find((item) => item.textContent === "HeadPartTailPart");
      editable.focus();
      const range = document.createRange();
      range.setStart(editable.firstChild, "HeadPart".length);
      range.collapse(true);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(200);
    const texts = await fresh.evaluate(() => (
      [...document.querySelectorAll("#blocks .block-content")].map((n) => n.textContent)
    ));
    result.enterSplitsParagraphAtCaret = texts.includes("HeadPart") && texts.includes("TailPart")
      && !texts.includes("HeadPartTailPart");
    await fresh.keyboard.type("X");
    await fresh.waitForTimeout(120);
    result.enterSplitCaretLandsAtTailStart = await fresh.evaluate(() => (
      [...document.querySelectorAll("#blocks .block-content")].some((n) => n.textContent === "XTailPart")
    ));
  });

  // Bug 4: 空にした親の Backspace は親だけを消し、子はインデントを戻して残す。
  await withPage(async (fresh) => {
    await insertBlock(fresh, "toggle list");
    await fresh.keyboard.type("parent");
    await fresh.keyboard.press("Enter");
    await fresh.keyboard.press("Tab");
    await fresh.keyboard.type("childdata");
    await fresh.waitForTimeout(150);
    await fresh.evaluate(() => {
      const editable = [...document.querySelectorAll("#blocks .block-content")]
        .find((item) => item.textContent === "parent");
      editable.focus();
      const range = document.createRange();
      range.selectNodeContents(editable);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await fresh.keyboard.press("Backspace");
    await fresh.waitForTimeout(150);
    await fresh.keyboard.press("Backspace");
    await fresh.waitForTimeout(250);
    result.emptyParentBackspaceDemotesFirst = await fresh.evaluate(() => {
      const child = [...document.querySelectorAll("#blocks .block")]
        .find((row) => row.querySelector(".block-content")?.textContent === "childdata");
      const toggles = document.querySelectorAll("#blocks .block.type-toggle").length;
      return Boolean(child) && toggles === 1
        && getComputedStyle(child).getPropertyValue("--indent").trim() === "1";
    });
    await fresh.keyboard.press("Backspace");
    await fresh.waitForTimeout(250);
    result.emptyParentBackspaceKeepsChildren = await fresh.evaluate(() => {
      const child = [...document.querySelectorAll("#blocks .block")]
        .find((row) => row.querySelector(".block-content")?.textContent === "childdata");
      return Boolean(child)
        && getComputedStyle(child).getPropertyValue("--indent").trim() === "0";
    });
  });

  // Bug 10: タイトルでの Enter は改行にならず(題名は1行のまま。打った文字も題名に入らない)、本文へ移る。
  // v187: タイトルの末尾で Enter → 本文の一番上に空の行を作ってそこへ(Notion と同じ)。以前は先頭ブロックの末尾へ移り、
  // 打った文字が先頭の文の後ろに付いた(ユーザー報告)。先頭がもう空の段落なら行を重ねない。Undo 1回で行が消える。
  await withPage(async (fresh) => {
    const texts = () => fresh.evaluate(() => [...document.querySelectorAll("#blocks .block .block-content")].map((n) => n.textContent));
    const before = await texts();
    await fresh.locator("#doc-title").click();
    await fresh.keyboard.press("End");
    await fresh.keyboard.press("Enter");
    await fresh.keyboard.type("new-top-line");
    await fresh.waitForTimeout(150);
    const after = await texts();
    const title = await fresh.evaluate(() => document.querySelector("#doc-title").textContent);
    result.titleEnterCreatesEmptyLineOnTop = after[0] === "new-top-line" && after[1] === before[0] && after.length === before.length + 1
      && !title.includes("\n") && !title.includes("new-top-line");
    result.titleEnterEvidence = { title, before: before.slice(0, 2), after: after.slice(0, 2), beforeCount: before.length, afterCount: after.length };
    await fresh.locator("#doc-title").click();
    await fresh.keyboard.press("End");
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(100);
    const once = (await texts()).length;
    await fresh.locator("#doc-title").click();
    await fresh.keyboard.press("End");
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(100);
    const twice = (await texts()).length;
    result.titleEnterDoesNotStackEmptyLines = once === after.length + 1 && twice === once;
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(150);
    result.titleEnterNewLineUndoable = (await texts()).length === after.length;
  });

  // Open-D: 空のトグルも Enter / Backspace で段落へ戻る（bullet などと同じ）。
  await withPage(async (fresh) => {
    await insertBlock(fresh, "toggle list");
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(250);
    result.emptyToggleEnterReturnsParagraph = await fresh.evaluate(() => (
      document.querySelectorAll("#blocks .block.type-toggle").length === 0
      && Boolean(document.activeElement?.closest?.(".block.type-paragraph"))
    ));
    await insertBlock(fresh, "toggle list");
    await fresh.keyboard.press("Backspace");
    await fresh.waitForTimeout(250);
    result.emptyToggleBackspaceReturnsParagraph = await fresh.evaluate(() => (
      document.querySelectorAll("#blocks .block.type-toggle").length === 0
    ));
  });

  // New-15: 区切り線の直後の先頭 Backspace は、区切り線そのものを消す。
  await withPage(async (fresh) => {
    await insertBlock(fresh);
    await fresh.keyboard.type("---");
    await fresh.waitForTimeout(250);
    await fresh.keyboard.type("afterline");
    await fresh.waitForTimeout(150);
    await fresh.keyboard.press("Home");
    await fresh.keyboard.press("Backspace");
    await fresh.waitForTimeout(250);
    await fresh.keyboard.type("Z");
    await fresh.waitForTimeout(150);
    result.backspaceAfterDividerRemovesIt = await fresh.evaluate(() => (
      document.querySelectorAll("#blocks .block.type-divider").length === 0
      && [...document.querySelectorAll("#blocks .block-content")].some((n) => n.textContent === "Zafterline")
    ));
  });

  // New-19: 見出しの途中の Enter は両方見出しに分割。末尾の Enter は段落のまま。
  await withPage(async (fresh) => {
    await fresh.evaluate(() => {
      const heading = document.querySelector("#blocks .block.type-heading1 .block-content");
      heading.focus();
      const range = document.createRange();
      range.setStart(heading.firstChild, 4);
      range.collapse(true);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(250);
    result.headingSplitKeepsHeadingType = await fresh.evaluate(() => {
      const rows = [...document.querySelectorAll("#blocks .block")].slice(0, 2);
      return rows[0]?.classList.contains("type-heading1")
        && rows[0]?.querySelector(".block-content")?.textContent === "技術文書"
        && rows[1]?.classList.contains("type-heading1")
        && rows[1]?.querySelector(".block-content")?.textContent === "エディタ";
    });
    await fresh.keyboard.press("End");
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(250);
    result.headingEnterAtEndCreatesParagraph = await fresh.evaluate(() => (
      [...document.querySelectorAll("#blocks .block")][2]?.classList.contains("type-paragraph")
    ));
  });

  return result;
}
