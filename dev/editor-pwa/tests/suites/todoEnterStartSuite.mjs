// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- チェック済みの todo の先頭で Enter ----
// C) チェック済みの todo の先頭で Enter: 上に足した空の行がチェック済みのまま、文字が未チェックの行へ移っていた。
export default async function todoEnterStartSuite({ context }) {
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
      const source = join(OUT, "todoEnterStart-" + (opened += 1) + ".html");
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
      const path = join(DOWNLOADS, "todoEnterStart-saved-" + (saved += 1) + ".html");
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

    // ---- C) チェック済みの todo の先頭で Enter ----
    await openLiteral([
      { id: "c1", type: "todo", text: "Done task", checked: true },
      { id: "c2", type: "paragraph", text: "after" },
    ]);
    await caretAt("c1", 0);
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(250);
    const domC = await fresh.evaluate(() => [...document.querySelectorAll("#blocks .block.type-todo")].map((row) => ({
      text: (row.querySelector(".block-content")?.textContent ?? "").replaceAll("​", ""),
      checked: Boolean(row.querySelector('input[type="checkbox"]')?.checked),
    })));
    const modelC = await savedBlocks();
    result.todoEnterAtStartKeepsCheckOnText = JSON.stringify(domC) === JSON.stringify([
      { text: "", checked: false }, { text: "Done task", checked: true },
    ]) && JSON.stringify(modelC.slice(0, 2)) === JSON.stringify([
      { type: "todo", text: "", checked: false }, { type: "todo", text: "Done task", checked: true },
    ]);

    return result;
  } finally {
    await fresh.close();
  }
}

