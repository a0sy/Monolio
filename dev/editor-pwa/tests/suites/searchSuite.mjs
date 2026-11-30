// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { PORT, insertBlock } from "../lib.mjs";

// ---- 文書内検索・置換 (Ctrl+F / Ctrl+H) ----
// 文書全体の状態に依存しないよう、新しいページで検証する。
export default async function searchSuite({ context }) {
  const fresh = await context.newPage();
  const result = {};
  try {
    await fresh.goto("http://127.0.0.1:" + PORT + "/");
    await fresh.waitForSelector("#blocks .block-content");

    const setCell = async (r, c, text) => {
      await fresh.evaluate(([row, cell, value]) => {
        const td = document.querySelector('#blocks .block.type-table .editor-table [data-row="' + row + '"][data-cell="' + cell + '"]');
        if (!td) return;
        td.focus();
        td.textContent = value;
        td.dispatchEvent(new Event("input", { bubbles: true }));
        td.blur();
      }, [r, c, text]);
      await fresh.waitForTimeout(70);
    };
    const blockTextExists = (text) => fresh.evaluate((needle) => (
      [...document.querySelectorAll("#blocks .block-content")].some((el) => el.textContent === needle)
    ), text);
    const countText = () => fresh.evaluate(() => document.querySelector("#search-count").textContent);
    const retypeInto = async (selector, text) => {
      await fresh.evaluate((sel) => {
        const input = document.querySelector(sel);
        input.focus();
        input.select();
      }, selector);
      await fresh.keyboard.type(text);
      await fresh.waitForTimeout(150);
    };

    await fresh.locator("#blocks .block-content").last().click();
    await insertBlock(fresh);
    await fresh.keyboard.type("alpha needle one");
    await insertBlock(fresh);
    await fresh.keyboard.type("second Needle two");
    await insertBlock(fresh);
    await fresh.keyboard.type("/code");
    await fresh.waitForTimeout(300);
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(200);
    await fresh.keyboard.type("needle in code");
    await insertBlock(fresh);
    await fresh.keyboard.type("/table");
    await fresh.waitForTimeout(300);
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(300);
    await setCell(0, 0, "1");
    await setCell(0, 1, "2");
    await setCell(0, 2, "=A1+B1");
    await setCell(1, 0, "needle cell");
    // トグルは表の後ろに置く。挿入の起点をセルにするとブロックが特定できない
    // ため、表ブロックの ＋ ボタンから直下に足す。
    const tableId = await fresh.evaluate(() => document.querySelector("#blocks .block.type-table").dataset.id);
    await fresh.locator('#blocks .block[data-id="' + tableId + '"] .insert-block').click();
    await fresh.keyboard.type("/toggle");
    await fresh.waitForTimeout(300);
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(200);
    await fresh.keyboard.type("parent toggle");
    await fresh.keyboard.press("Enter");
    await fresh.keyboard.press("Tab");
    await fresh.keyboard.type("needle hidden");
    await fresh.waitForTimeout(120);
    await fresh.locator("#blocks .block.type-toggle .toggle-caret").first().click();
    await fresh.waitForTimeout(200);
    const hiddenBeforeSearch = await fresh.evaluate(() => (
      ![...document.querySelectorAll("#blocks .block-content")].some((el) => el.textContent.includes("needle hidden"))
    ));

    // 開閉は hidden 属性ではなく算出値(computed display と可視高さ)で確かめる。
    // author 側の .search-bar { display: grid } は UA 既定の [hidden]{display:none}
    // に勝つため、対の [hidden] 規則が抜けると「閉じたつもりで出っぱなし」になる。
    // 属性だけを見ていた過去のテストはこれを見落とした。
    const searchBarComputed = () => fresh.evaluate(() => {
      const bar = document.querySelector("#search-bar");
      const row = document.querySelector("#search-replace-row");
      return {
        barDisplay: getComputedStyle(bar).display,
        barHeight: bar.getBoundingClientRect().height,
        rowDisplay: getComputedStyle(row).display,
      };
    });
    const closedAtStart = await searchBarComputed();
    await fresh.keyboard.press("Control+f");
    await fresh.waitForTimeout(120);
    const openAfterCtrlF = await searchBarComputed();
    await fresh.keyboard.press("Escape");
    await fresh.waitForTimeout(120);
    const closedAfterEscape = await searchBarComputed();
    result.searchBarHiddenByComputedStyle = closedAtStart.barDisplay === "none"
      && closedAtStart.barHeight === 0
      && openAfterCtrlF.barDisplay !== "none"
      && openAfterCtrlF.barHeight > 0
      && openAfterCtrlF.rowDisplay === "none"
      && closedAfterEscape.barDisplay === "none"
      && closedAfterEscape.barHeight === 0;

    await fresh.keyboard.press("Control+f");
    await fresh.waitForTimeout(120);
    result.searchBarOpensWithCtrlF = await fresh.evaluate(() => (
      !document.querySelector("#search-bar").hidden
      && document.activeElement === document.querySelector("#search-input")
      && document.querySelector("#search-replace-row").hidden
    ));

    await fresh.keyboard.type("needle");
    await fresh.waitForTimeout(200);
    result.searchCountsMatchesAcrossBlocks = (await countText()) === "1/5";

    result.searchHighlightsMatches = await fresh.evaluate(() => {
      const current = CSS.highlights.get("doc-search-current");
      const rest = CSS.highlights.get("doc-search-match");
      if (!current || !rest) return false;
      const texts = [...rest].map((range) => range.toString().toLowerCase());
      return current.size === 1
        && [...current][0].toString().toLowerCase() === "needle"
        && rest.size === 3
        && texts.every((text) => text === "needle");
    });
    result.searchLeavesBlockTextClean = await blockTextExists("alpha needle one");

    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(120);
    const afterNext = await countText();
    await fresh.keyboard.press("Shift+Enter");
    await fresh.waitForTimeout(120);
    const afterPrev = await countText();
    result.searchEnterNavigatesMatches = afterNext === "2/5" && afterPrev === "1/5";

    await fresh.keyboard.press("Shift+Enter");
    await fresh.waitForTimeout(200);
    result.searchWrapsAndOpensClosedToggle = hiddenBeforeSearch
      && (await countText()) === "5/5"
      && await fresh.evaluate(() => (
        [...document.querySelectorAll("#blocks .block-content")].some((el) => el.textContent.includes("needle hidden"))
      ));

    await retypeInto("#search-input", "A1+B1");
    result.searchTargetsFormulaSource = (await countText()) === "1/1";
    result.searchFormulaCellShownByOutline = await fresh.evaluate(() => {
      const td = document.querySelector('#blocks .block.type-table .editor-table [data-row="0"][data-cell="2"]');
      return td.classList.contains("search-current-cell") && td.textContent === "3";
    });
    await retypeInto("#search-input", "3");
    result.searchIgnoresFormulaDisplayValue = (await countText()) === "0/0";

    await fresh.keyboard.press("Control+h");
    await fresh.waitForTimeout(120);
    result.searchCtrlHShowsReplaceRow = await fresh.evaluate(() => (
      !document.querySelector("#search-bar").hidden
      && !document.querySelector("#search-replace-row").hidden
    ));

    await retypeInto("#search-input", "needle");
    await retypeInto("#search-replace-input", "nail");
    await fresh.locator("#search-replace-one").click();
    await fresh.waitForTimeout(250);
    result.searchReplaceOneReplacesAndAdvances = (await blockTextExists("alpha nail one"))
      && (await countText()) === "1/4";

    await fresh.locator("#blocks .block-content").first().click();
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(250);
    result.searchReplaceUndoRestoresInOneStep = (await blockTextExists("alpha needle one"))
      && (await countText()).endsWith("/5");

    await retypeInto("#search-replace-input", "bolt");
    await fresh.locator("#search-replace-all").click();
    await fresh.waitForTimeout(300);
    result.searchReplaceAllReplacesEverywhere = await fresh.evaluate(() => {
      const texts = [...document.querySelectorAll("#blocks .block-content")].map((el) => el.textContent);
      const cell = document.querySelector('#blocks .block.type-table .editor-table [data-row="1"][data-cell="0"]');
      return !texts.some((text) => /needle/i.test(text))
        && texts.some((text) => text.includes("bolt in code"))
        && texts.some((text) => text === "second bolt two")
        && texts.some((text) => text.includes("bolt hidden"))
        && cell.textContent === "bolt cell"
        && document.querySelector("#search-count").textContent === "0/0";
    });

    await fresh.locator("#blocks .block-content").first().click();
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(250);
    result.searchReplaceAllUndoIsSingleStep = await fresh.evaluate(() => {
      const texts = [...document.querySelectorAll("#blocks .block-content")].map((el) => el.textContent);
      const cell = document.querySelector('#blocks .block.type-table .editor-table [data-row="1"][data-cell="0"]');
      return texts.some((text) => text === "alpha needle one")
        && texts.some((text) => text === "second Needle two")
        && texts.some((text) => text.includes("needle in code"))
        && cell.textContent === "needle cell"
        && document.querySelector("#search-count").textContent.endsWith("/5");
    });

    await insertBlock(fresh);
    await fresh.keyboard.type("styled uniqword tail");
    await fresh.evaluate(() => {
      const el = [...document.querySelectorAll("#blocks .block-content")].find((item) => item.textContent === "styled uniqword tail");
      el.focus();
      const range = document.createRange();
      range.selectNodeContents(el);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await fresh.locator("#format-bold").click();
    await fresh.waitForTimeout(150);
    await fresh.keyboard.press("Control+h");
    await fresh.waitForTimeout(120);
    await retypeInto("#search-input", "uniqword");
    await retypeInto("#search-replace-input", "swapped");
    await fresh.locator("#search-replace-one").click();
    await fresh.waitForTimeout(250);
    result.searchReplaceKeepsFormatting = await fresh.evaluate(() => {
      const el = [...document.querySelectorAll("#blocks .block-content")].find((item) => item.textContent === "styled swapped tail");
      const bold = el?.querySelector("b, strong");
      return Boolean(el && bold && bold.textContent.includes("swapped"));
    });

    await fresh.evaluate(() => {
      const el = [...document.querySelectorAll("#blocks .block-content")].find((item) => item.textContent === "alpha needle one");
      el.focus();
      const text = el.firstChild;
      const range = document.createRange();
      range.setStart(text, 0);
      range.setEnd(text, 5);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await fresh.keyboard.press("Control+f");
    await fresh.waitForTimeout(200);
    result.searchPrefillsFromSelection = await fresh.evaluate(() => (
      document.querySelector("#search-input").value === "alpha"
      && document.querySelector("#search-count").textContent === "1/1"
    ));

    await fresh.keyboard.press("Escape");
    await fresh.waitForTimeout(120);
    result.searchEscapeClosesAndClears = await fresh.evaluate(() => (
      document.querySelector("#search-bar").hidden
      && !CSS.highlights.get("doc-search-match")
      && !CSS.highlights.get("doc-search-current")
    ));

    return result;
  } finally {
    await fresh.close();
  }
}
