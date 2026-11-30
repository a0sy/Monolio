// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { insertBlock } from "../lib.mjs";
import { freshPageRunner, setCell, makeTable } from "../fresh-page.mjs";

// ---- コードのブロックとグラフのコードの中のキー(Enter・Tab・Shift+Tab)と、グラフが読む表 ----
// ほかのスイートが見ているもの:
// Open-A(chartSvg は開いた文書由来の文字列なので、読み込み時と保存時に無害化する)は importSanitizeSuite の
// savedHtmlHasNoScriptOrHandlers・savedChartSvgKeepsDrawingAndReopensClean が見る。
// New-20(言語付きコードフェンス「```js」の言語名は本文に残らない)は listShortcutSuite の fenceLanguageAtEndIsDropped が見る。
export default async function codeChartEditSuite({ context }) {
  const result = {};
  const withPage = freshPageRunner(context);

  // Bug 2: code / chart の中の Enter は改行になり、ブロックは増えない。
  await withPage(async (fresh) => {
    await insertBlock(fresh, "code");
    await fresh.keyboard.type("line1");
    await fresh.keyboard.press("Enter");
    await fresh.keyboard.type("line2");
    await fresh.waitForTimeout(150);
    result.codeBlockEnterInsertsNewline = await fresh.evaluate(() => {
      const blocks = document.querySelectorAll("#blocks .block.type-code");
      return blocks.length === 1
        && blocks[0].querySelector(".block-content").textContent === "line1\nline2";
    });
  });

  await withPage(async (fresh) => {
    await insertBlock(fresh, "chart");
    await fresh.waitForTimeout(200);
    await fresh.evaluate(() => {
      // コードは既定で畳む(描いた中身の details)。開いてから入る(render-unify ③。畳んだ details の中には入れない)。
      document.querySelector("#blocks .block.type-chart .doc-chart-source > summary").click();
      const editable = document.querySelector("#blocks .block.type-chart .block-content");
      editable.focus();
      const range = document.createRange();
      range.selectNodeContents(editable);
      range.collapse(false);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await fresh.keyboard.press("Enter");
    await fresh.keyboard.type("xlabel(added)");
    await fresh.waitForTimeout(150);
    result.chartBlockEnterAddsCommandLine = await fresh.evaluate(() => {
      const blocks = document.querySelectorAll("#blocks .block.type-chart");
      const text = blocks[0]?.querySelector(".block-content")?.textContent || "";
      return blocks.length === 1 && text.endsWith("\nxlabel(added)");
    });
  });

  // Open-F: 上に表が無いグラフは、下の表へ黙ってフォールバックせずエラーを出す。
  await withPage(async (fresh) => {
    await insertBlock(fresh, "chart");
    await fresh.waitForTimeout(250);
    await makeTable(fresh);
    await setCell(fresh, 0, 0, "1");
    await setCell(fresh, 0, 1, "2");
    await setCell(fresh, 1, 0, "3");
    await setCell(fresh, 1, 1, "4");
    await fresh.waitForTimeout(250);
    result.chartWithoutTableAboveShowsError = await fresh.evaluate(() => {
      const canvas = document.querySelector("#blocks .block.type-chart .doc-chart-canvas");
      return Boolean(canvas)
        && canvas.textContent.includes("読み取る表が見つかりません")
        && canvas.querySelectorAll(".chart-point").length === 0;
    });
  });

  // New-9: コードブロックの Tab はブロックの字下げではなく、タブ文字の入力。
  await withPage(async (fresh) => {
    await insertBlock(fresh, "code");
    await fresh.keyboard.type("if x:");
    await fresh.keyboard.press("Enter");
    await fresh.keyboard.press("Tab");
    await fresh.keyboard.type("y");
    await fresh.waitForTimeout(150);
    result.codeTabInsertsIndentCharacter = await fresh.evaluate(() => {
      const row = document.querySelector("#blocks .block.type-code");
      return row?.querySelector(".block-content")?.textContent === "if x:\n\ty"
        && (getComputedStyle(row).getPropertyValue("--indent").trim() || "0") === "0";
    });
  });

  // New-12: code の Shift+Tab は行頭の字下げを1段外す（Tab の逆操作）。
  await withPage(async (fresh) => {
    await insertBlock(fresh, "code");
    await fresh.keyboard.press("Tab");
    await fresh.keyboard.type("indented");
    await fresh.waitForTimeout(150);
    await fresh.keyboard.press("Shift+Tab");
    await fresh.waitForTimeout(250);
    await fresh.keyboard.type("X");
    await fresh.waitForTimeout(150);
    result.codeShiftTabRemovesLineIndent = await fresh.evaluate(() => {
      const row = document.querySelector("#blocks .block.type-code");
      return row?.querySelector(".block-content")?.textContent === "indentedX"
        && (getComputedStyle(row).getPropertyValue("--indent").trim() || "0") === "0";
    });
  });

  return result;
}
