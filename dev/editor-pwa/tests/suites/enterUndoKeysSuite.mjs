// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- 空のリスト項目の Enter・「***」の区切り線の Undo、字下げ0の Shift+Tab、選んだまま Enter ----
// A) 空のリスト項目で Enter(段落へ戻す)が Undo の1手になっていなかった(Ctrl+Z 1回目で1つ前の Enter まで戻った)。
// B) 「***」で作った区切り線が Undo 2回(1回目は下の空の段落だけが消えた)。1回で「***」へ戻る。
// C) 字下げ0のブロックを選んで Shift+Tab: 何も変わらないのに「編集済み」になり、Undo の空の1手を積んでいた。
// D) 行末まで選んで(Shift+End) Enter: 選んだ文字が消えず、下に空のブロックが増えるだけだった。選んだ文字を消して分割する。
export default async function enterUndoKeysSuite({ context }) {
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  const result = {};
  let opened = 0;
  let saved = 0;
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    const openLiteral = async (blocks) => {
      const literal = { title: "LowFix", fonts: [], attachments: [], pages: [{ id: "LF1", title: "LowFix", blocks }] };
      const source = join(OUT, "enterUndoKeys-" + (opened += 1) + ".html");
      await writeFile(source, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
      const chooser = fresh.waitForEvent("filechooser");
      await openMenu(fresh, "file");
      await fresh.locator("#menu-open-document").click();
      await (await chooser).setFiles(source);
      await fresh.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "LowFix", null, { timeout: 5000 }).catch(() => {});
      await fresh.waitForTimeout(400);
    };
    const savedBlocks = async () => {
      const download = fresh.waitForEvent("download");
      await fresh.keyboard.press("Control+s");
      const path = join(DOWNLOADS, "enterUndoKeys-saved-" + (saved += 1) + ".html");
      await (await download).saveAs(path);
      const html = await readFile(path, "utf8");
      await fresh.waitForTimeout(150);
      return fresh.evaluate((text) => {
        const parsed = window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(text));
        const doc = parsed.document || parsed;
        return doc.pages[0].blocks.map((block) => ({ id: block.id, type: block.type, text: block.text, html: block.html || "" }));
      }, html);
    };
    const domBlocks = () => fresh.evaluate(() => [...document.querySelectorAll("#blocks .block")].map((row) => {
      const type = [...row.classList].find((name) => name.startsWith("type-"))?.slice(5);
      const text = (row.querySelector(".block-content")?.textContent ?? "").replaceAll("​", "");
      return type + ":" + text;
    }));
    const isDirty = () => fresh.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
    const press = async (key, ms = 200) => {
      await fresh.keyboard.press(key);
      await fresh.waitForTimeout(ms);
    };
    const caretAtText = async (needle, where = "end") => {
      await fresh.evaluate(([text, place]) => {
        const editable = [...document.querySelectorAll("#blocks .block-content")].find((item) => item.textContent.includes(text));
        editable.focus();
        const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const at = node.nodeValue.indexOf(text);
          if (at < 0) continue;
          const range = document.createRange();
          range.setStart(node, place === "start" ? at : at + text.length);
          range.collapse(true);
          getSelection().removeAllRanges();
          getSelection().addRange(range);
          return;
        }
      }, [needle, where]);
      await fresh.waitForTimeout(50);
    };

    // ---- A) 空のリスト項目の Enter は Undo の1手 ----
    await openLiteral([{ id: "a1", type: "paragraph", text: "first" }]);
    await caretAtText("first");
    await press("Enter");
    await fresh.keyboard.type("- one");
    await press("Enter");
    await press("Enter");
    const afterEmptyEnter = await domBlocks();
    await press("Control+z");
    const undoOnce = await domBlocks();
    await press("Control+z");
    const undoTwice = await domBlocks();
    result.emptyListEnterIsOneUndoStep = JSON.stringify(afterEmptyEnter) === JSON.stringify(["paragraph:first", "bullet:one", "paragraph:"])
      && JSON.stringify(undoOnce) === JSON.stringify(["paragraph:first", "bullet:one", "bullet:"])
      && JSON.stringify(undoTwice) === JSON.stringify(["paragraph:first", "bullet:one"]);

    // ---- B) 「***」の区切り線は Undo 1回で「***」へ戻る(Redo 1回で区切り線と下の段落がそろって戻る) ----
    await openLiteral([{ id: "b1", type: "paragraph", text: "start" }, { id: "b2", type: "paragraph", text: "next" }]);
    await caretAtText("start");
    await press("Enter");
    await fresh.keyboard.type("***");
    await fresh.waitForTimeout(200);
    const afterDivider = await domBlocks();
    await press("Control+z");
    const dividerUndo = await domBlocks();
    await press("Control+y");
    const dividerRedo = await domBlocks();
    const withDivider = ["paragraph:start", "divider:", "paragraph:", "paragraph:next"];
    result.dividerShortcutIsOneUndoStep = JSON.stringify(afterDivider) === JSON.stringify(withDivider)
      && JSON.stringify(dividerUndo) === JSON.stringify(["paragraph:start", "paragraph:***", "paragraph:next"])
      && JSON.stringify(dividerRedo) === JSON.stringify(withDivider);

    // ---- C) 字下げ0のブロックを選んで Shift+Tab は何もしない(編集済みにならず、Undo の空の1手も積まない) ----
    await openLiteral([
      { id: "c1", type: "paragraph", text: "alpha" },
      { id: "c2", type: "paragraph", text: "bravo" },
      { id: "c3", type: "paragraph", text: "charlie" },
    ]);
    // 先に1手編集して保存しておく(Shift+Tab のあとの Undo 1回が、この編集を戻すことを確かめる)。
    await caretAtText("alpha");
    await fresh.keyboard.type("X");
    await fresh.waitForTimeout(200);
    await savedBlocks();
    const box = (needle) => fresh.evaluate((text) => {
      const row = [...document.querySelectorAll("#blocks .block")].find((item) => item.textContent.includes(text));
      const rect = row.getBoundingClientRect();
      return { left: rect.left, top: rect.top, bottom: rect.bottom };
    }, needle);
    const from = await box("bravo");
    const to = await box("charlie");
    await fresh.mouse.move(from.left - 30, from.top + 4);
    await fresh.mouse.down();
    await fresh.mouse.move(from.left - 20, from.top + 8, { steps: 3 });
    await fresh.mouse.move(from.left + 120, to.bottom - 4, { steps: 10 });
    await fresh.mouse.up();
    await fresh.waitForTimeout(200);
    const selectedRows = await fresh.evaluate(() => [...document.querySelectorAll("#blocks .block.selected")].map((row) => row.dataset.id));
    await press("Shift+Tab", 250);
    const dirtyAfterShiftTab = await isDirty();
    const blocksAfterShiftTab = await domBlocks();
    await press("Control+z", 250);
    const afterUndoC = await domBlocks();
    result.shiftTabAtIndentZeroIsNoop = JSON.stringify(selectedRows) === JSON.stringify(["c2", "c3"])
      && dirtyAfterShiftTab === false
      && JSON.stringify(blocksAfterShiftTab) === JSON.stringify(["paragraph:alphaX", "paragraph:bravo", "paragraph:charlie"])
      && JSON.stringify(afterUndoC) === JSON.stringify(["paragraph:alpha", "paragraph:bravo", "paragraph:charlie"]);

    // ---- D) 行末まで選んで Enter: 選んだ文字を消して分割する(Undo 1回で元へ) ----
    await openLiteral([
      { id: "d1", type: "paragraph", text: "hello world" },
      { id: "d2", type: "heading2", text: "Title text" },
      { id: "d3", type: "paragraph", text: "end" },
    ]);
    await caretAtText("hello");
    await press("Shift+End", 100);
    const selectedText = await fresh.evaluate(() => getSelection().toString());
    await press("Enter", 250);
    const afterSplit = await domBlocks();
    const caretInNewBlock = await fresh.evaluate(() => {
      const editable = document.activeElement?.closest?.(".block-content");
      const rows = [...document.querySelectorAll("#blocks .block")];
      return Boolean(editable) && rows.indexOf(editable.closest(".block")) === 1;
    });
    await press("Control+z", 250);
    const afterSplitUndo = await domBlocks();
    await caretAtText("Title", "start");
    await press("Shift+End", 100);
    await press("Enter", 250);
    const afterHeadingSplit = await domBlocks();
    const modelD = await savedBlocks();
    result.enterWithSelectionToEndDeletesSelection = selectedText === " world"
      && JSON.stringify(afterSplit) === JSON.stringify(["paragraph:hello", "paragraph:", "heading2:Title text", "paragraph:end"])
      && caretInNewBlock
      && JSON.stringify(afterSplitUndo) === JSON.stringify(["paragraph:hello world", "heading2:Title text", "paragraph:end"]);
    result.enterWithWholeHeadingSelectedEmptiesIt = JSON.stringify(afterHeadingSplit)
      === JSON.stringify(["paragraph:hello world", "heading2:", "paragraph:", "paragraph:end"])
      && JSON.stringify(modelD.map((block) => block.type + ":" + block.text)) === JSON.stringify(afterHeadingSplit);

    return result;
  } finally {
    await fresh.close();
  }
}

