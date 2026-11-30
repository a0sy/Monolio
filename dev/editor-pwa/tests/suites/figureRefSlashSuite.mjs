// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { OUT, PORT, openMenu } from "../lib.mjs";

// ---- 「/参照」は本文のブロックでだけ出す ----
// E) 「/参照」がコード・グラフ・数式・Mermaid でも出て、入れた印は保存で平文になった。本文のブロックでだけ出す。
export default async function figureRefSlashSuite({ context }) {
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  const result = {};
  let opened = 0;
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    const cells = (...values) => values.map((text) => ({ text }));
    const openLiteral = async (blocks) => {
      const literal = { title: "LowFix", fonts: [], attachments: [], pages: [{ id: "LF1", title: "LowFix", blocks }] };
      const source = join(OUT, "figureRefSlash-" + (opened += 1) + ".html");
      await writeFile(source, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
      const chooser = fresh.waitForEvent("filechooser");
      await openMenu(fresh, "file");
      await fresh.locator("#menu-open-document").click();
      await (await chooser).setFiles(source);
      await fresh.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "LowFix", null, { timeout: 5000 }).catch(() => {});
      await fresh.waitForTimeout(400);
    };
    const press = async (key, ms = 200) => {
      await fresh.keyboard.press(key);
      await fresh.waitForTimeout(ms);
    };

    // ---- E) 「/参照」は本文のブロックでだけ出す ----
    await openLiteral([
      { id: "t1", type: "table", text: "", caption: "条件", rows: [cells("a", "b"), cells("1", "2")] },
      { id: "e1", type: "code", text: "x = 1" },
      { id: "e2", type: "math", text: "a+b" },
      { id: "e3", type: "paragraph", text: "end" },
    ]);
    const slashTypesAfterTyping = async (blockId) => {
      // 数式は絵が手前にあってクリックが届かないので、編集領域へ直接キャレットを置く(本文の末尾)。
      await fresh.evaluate((id) => {
        const editable = document.querySelector('#blocks .block-content[data-id="' + id + '"]');
        editable.focus();
        const range = document.createRange();
        range.selectNodeContents(editable);
        range.collapse(false);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
      }, blockId);
      await fresh.waitForTimeout(100);
      await fresh.keyboard.type(" /参照");
      await fresh.waitForTimeout(300);
      const types = await fresh.evaluate(() => (document.querySelector("#slash-menu").hidden
        ? []
        : [...document.querySelectorAll("#slash-menu .menu-item")].map((item) => item.dataset.type)));
      await press("Escape", 150);
      return types;
    };
    const inCode = await slashTypesAfterTyping("e1");
    const inMath = await slashTypesAfterTyping("e2");
    const inParagraph = await slashTypesAfterTyping("e3");
    result.figureRefNotOfferedInSourceBlocks = !inCode.includes("figure-ref") && !inMath.includes("figure-ref")
      && inParagraph.includes("figure-ref");

    return result;
  } finally {
    await fresh.close();
  }
}

