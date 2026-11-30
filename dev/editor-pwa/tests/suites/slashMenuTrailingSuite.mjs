// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- スラッシュメニューは、キャレットで終わる「/…」だけで開く ----
// B) スラッシュメニューが本文の末尾の「/…」を見ていたため、キャレットが別の所にあっても開き、Enter(分割)を飲み込む・
//    ブロックの種類を変えるなどしていた。「/…」がキャレットで終わっているときだけ開く。
//    (末尾で打った「/…」で今までどおり開くのは slashMenuCloseSuite の slashMenuClosesWhenCaretClickedAway(openedByTyping)が見る。)
export default async function slashMenuTrailingSuite({ context }) {
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  const result = {};
  let opened = 0;
  let saved = 0;
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    const openLiteral = async (blocks) => {
      const literal = { title: "EditKeys2", fonts: [], attachments: [], pages: [{ id: "EK2", title: "EditKeys2", blocks }] };
      const source = join(OUT, "slashMenuTrailing-" + (opened += 1) + ".html");
      await writeFile(source, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
      const chooser = fresh.waitForEvent("filechooser");
      await openMenu(fresh, "file");
      await fresh.locator("#menu-open-document").click();
      await (await chooser).setFiles(source);
      await fresh.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "EditKeys2", null, { timeout: 5000 }).catch(() => {});
      await fresh.waitForTimeout(400);
    };
    const savedBlocks = async () => {
      const download = fresh.waitForEvent("download");
      await fresh.keyboard.press("Control+s");
      const path = join(DOWNLOADS, "slashMenuTrailing-saved-" + (saved += 1) + ".html");
      await (await download).saveAs(path);
      const html = await readFile(path, "utf8");
      await fresh.waitForTimeout(150);
      return fresh.evaluate((text) => {
        const parsed = window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(text));
        const doc = parsed.document || parsed;
        return doc.pages[0].blocks.map((block) => ({ type: block.type, text: block.text, checked: Boolean(block.checked) }));
      }, html);
    };
    const caretAt = async (blockId, offset) => {
      await fresh.locator('#blocks .block-content[data-id="' + blockId + '"]').click();
      await fresh.evaluate(([id, at]) => {
        const editable = document.querySelector('#blocks .block-content[data-id="' + id + '"]');
        editable.focus();
        const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT);
        let rest = at === "end" ? Infinity : at;
        let node = walker.nextNode();
        let last = node;
        while (node && rest > node.nodeValue.length) {
          rest -= node.nodeValue.length;
          last = node;
          node = walker.nextNode();
        }
        const target = node || last;
        const range = document.createRange();
        range.setStart(target, node ? rest : target.nodeValue.length);
        range.collapse(true);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
      }, [blockId, offset]);
      await fresh.waitForTimeout(50);
    };
    const slashHidden = () => fresh.evaluate(() => document.querySelector("#slash-menu").hidden);

    // ---- B) スラッシュメニューはキャレットで終わる「/…」だけ ----
    await openLiteral([
      { id: "b1", type: "paragraph", text: "Files live in /tmp" },
      { id: "b2", type: "paragraph", text: "Quote the /code" },
    ]);
    await caretAt("b1", "Files".length);
    await fresh.keyboard.type("X");
    await fresh.waitForTimeout(200);
    const hiddenMidB1 = await slashHidden();
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(250);
    await caretAt("b2", "Quote".length);
    await fresh.keyboard.type("Y");
    await fresh.waitForTimeout(200);
    const hiddenMidB2 = await slashHidden();
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(300);
    const modelB = await savedBlocks();
    result.slashMenuIgnoresSlashAwayFromCaret = hiddenMidB1 && hiddenMidB2
      && JSON.stringify(modelB.slice(0, 4).map((block) => block.type + ":" + block.text)) === JSON.stringify([
        "paragraph:FilesX", "paragraph: live in /tmp", "paragraph:QuoteY", "paragraph: the /code",
      ]);

    return result;
  } finally {
    await fresh.close();
  }
}

