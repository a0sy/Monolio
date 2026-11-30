// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- 外から貼った HTML をブロックに分ける(v263。Issue #141) ----
// ブラウザのページ・Google ドキュメント・Notion などからまとめてコピーして貼ると、以前は書式を落とした文字が1つのブロックの中に改行つきで入り、見出し・リスト・表・コードの区切りと種類が消えていた。
export default async function htmlPasteSuite({ browser }) {
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1200, height: 860 } });
  await context.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined, configurable: true });
  });
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  const pageErrors = [];
  fresh.on("pageerror", (error) => pageErrors.push(error.message));
  const result = {};
  let opened = 0;
  let saved = 0;
  const P = (id, text, extra = {}) => ({ id, type: "paragraph", text, ...extra });
  const openDoc = async (blocks) => {
    const title = "HtmlPaste" + (opened + 1);
    const path = join(OUT, "html-paste-" + (opened += 1) + ".html");
    const literal = { pages: [{ id: "P1", title, blocks }], fonts: [], attachments: [] };
    await writeFile(path, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    await fresh.waitForFunction((name) => document.querySelector("#doc-title")?.textContent === name, title, { timeout: 5000 }).catch(() => {});
    await fresh.waitForTimeout(300);
  };
  const model = async () => {
    const download = fresh.waitForEvent("download");
    await fresh.keyboard.press("Control+s");
    const path = join(DOWNLOADS, "html-paste-saved-" + (saved += 1) + ".html");
    await (await download).saveAs(path);
    return fresh.evaluate((text) => window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(text)).pages[0].blocks.map((b) => b.type + "@" + (b.indent || 0)
      + (b.checked !== undefined ? (b.checked ? "[x]" : "[ ]") : "") + (b.open !== undefined ? (b.open ? "(open)" : "(closed)") : "")
      + " " + (b.type === "table" ? JSON.stringify(b.rows.map((r) => r.map((c) => c.text))) : (b.html || b.text || ""))), await readFile(path, "utf8"));
  };
  const pasteData = async (data) => {
    await fresh.evaluate((value) => {
      window.addEventListener("copy", (event) => {
        Object.entries(value).forEach(([type, text]) => event.clipboardData.setData(type, text));
        event.preventDefault();
        event.stopImmediatePropagation();
      }, { once: true, capture: true });
    }, data);
    await fresh.keyboard.press("Control+c");
    await fresh.keyboard.press("Control+v");
    await fresh.waitForTimeout(300);
  };
  const caretAtEnd = async (selector) => {
    await fresh.locator(selector).first().click();
    await fresh.keyboard.press("End");
  };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const base = () => [P("a", "before"), P("b", ""), P("z", "after")];
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    await openDoc(base());
    await caretAtEnd('#blocks .block-content[data-id="b"]');
    await pasteData({ "text/plain": "x\ny", "text/html": '<h1>Big</h1><p>Body <b>bold</b> <a href="https://example.com/">link</a></p><ul><li>one<ul><li>nested</li></ul></li><li>two</li></ul><ol><li>first</li><li>second</li></ol>' });
    const splits = await model();
    result.htmlPasteSplitsBlocks = same(splits, ["paragraph@0 before", "heading1@0 Big", 'paragraph@0 Body <b>bold</b> <a class="doc-link" href="https://example.com/" target="_blank" rel="noopener noreferrer">link</a>',
      "bullet@0 one", "bullet@1 nested", "bullet@0 two", "numbered@0 first", "numbered@0 second", "paragraph@0 after"]);
    result.htmlPasteSplitsEvidence = splits;
    await fresh.keyboard.press("Escape");
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(250);
    const undone = await model();
    result.htmlPasteUndoIsOneStep = same(undone, ["paragraph@0 before", "paragraph@0 ", "paragraph@0 after"]);
    result.htmlPasteUndoEvidence = undone;

    await openDoc(base());
    await caretAtEnd('#blocks .block-content[data-id="b"]');
    await pasteData({ "text/plain": "x\ny", "text/html": '<ul><li><input type="checkbox" checked> done</li><li><input type="checkbox"> todo</li></ul><blockquote>quoted</blockquote><pre><code>let a = 1;\nlet b = 2;\n</code></pre><hr><table><thead><tr><th>Name</th><th>Value</th></tr></thead><tbody><tr><td>A</td><td>1</td></tr><tr><td colspan="2">merged</td></tr></tbody></table>' });
    const kinds = await model();
    result.htmlPasteTodoQuoteCodeTable = same(kinds, ["paragraph@0 before", "todo@0[x] done", "todo@0[ ] todo", "paragraph@0 quoted".replace("paragraph", "quote"),
      "code@0 let a = 1;\nlet b = 2;", "divider@0 ", 'table@0 [["Name","Value"],["A","1"],["merged",""]]', "paragraph@0 after"]);
    result.htmlPasteTodoQuoteCodeTableEvidence = kinds;

    await openDoc(base());
    await caretAtEnd('#blocks .block-content[data-id="b"]');
    await pasteData({ "text/plain": "x\ny", "text/html": "<details><summary>Toggle</summary><p>inside</p><ul><li>item</li></ul></details><p>outside</p>" });
    const toggle = await model();
    result.htmlPasteToggleCarriesChildren = same(toggle, ["paragraph@0 before", "toggle@0(closed) Toggle", "paragraph@1 inside", "bullet@1 item", "paragraph@0 outside", "paragraph@0 after"]);
    result.htmlPasteToggleEvidence = toggle;

    await openDoc(base());
    await caretAtEnd('#blocks .block-content[data-id="b"]');
    await pasteData({ "text/plain": "x\ny", "text/html": '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><h2 dir="ltr"><span style="font-size:16pt;font-family:Arial;">Head</span></h2><p dir="ltr"><span style="font-weight:700;">Thick</span><span style="font-family:Arial;"> plain</span></p><ul><li dir="ltr"><p dir="ltr"><span>item</span></p></li></ul></b>' });
    const docs = await model();
    result.htmlPasteGoogleDocsParagraphs = same(docs, ["paragraph@0 before", "heading2@0 Head", "paragraph@0 <b>Thick</b> plain", "bullet@0 item", "paragraph@0 after"]);
    result.htmlPasteGoogleDocsEvidence = docs;

    await openDoc([P("a", "hello"), P("c", "cell")]);
    await caretAtEnd('#blocks .block-content[data-id="a"]');
    await pasteData({ "text/plain": "Bold", "text/html": '<b style="font-weight:normal;" id="docs-internal-guid-2"><span style="font-weight:700;">Bold</span></b>' });
    await caretAtEnd('#blocks .block-content[data-id="c"]');
    await pasteData({ "text/plain": "one", "text/html": "<p>one</p>" });
    await caretAtEnd('#blocks .block-content[data-id="c"]');
    await pasteData({ "text/plain": "1\t2", "text/html": '<google-sheets-html-origin><table data-sheets-root="1"><tbody><tr><td>1</td><td>2</td></tr></tbody></table>' });
    await caretAtEnd('#blocks .block-content[data-id="c"]');
    await pasteData({ "text/plain": "T l", "text/html": '<h1>T</h1><a href="https://x.example/">l</a>' });
    const inline = await model();
    result.htmlPasteOneLineStaysInline = same(inline, ["paragraph@0 hello<b>Bold</b>", 'paragraph@0 cellone1\t2T<a class="doc-link" href="https://x.example/" target="_blank" rel="noopener noreferrer">l</a>']);
    result.htmlPasteOneLineEvidence = inline;

    await openDoc([{ id: "code", type: "code", text: "x" }, { id: "t", type: "table", tableHeader: false, rows: [[{ text: "c" }, { text: "d" }]] }]);
    await caretAtEnd('#blocks .block-content[data-id="code"]');
    await pasteData({ "text/plain": "\nplain", "text/html": "<h1>H</h1><p>plain</p>" });
    await fresh.locator('#blocks .editor-table [data-row="0"][data-cell="0"]').click();
    await fresh.keyboard.press("End");
    await pasteData({ "text/plain": "text", "text/html": "<h1>H</h1><p>text</p>" });
    // Esc はセルの編集を取り消すので、ほかを押して確定する
    await fresh.locator('#blocks .block-content[data-id="code"]').click();
    const plainPlaces = await model();
    result.htmlPasteIntoCodeAndCellStaysText = same(plainPlaces, ["code@0 x\nplain", 'table@0 [["ctext","d"]]']);
    result.htmlPasteIntoCodeAndCellEvidence = plainPlaces;

    await openDoc(base());
    await caretAtEnd('#blocks .block-content[data-id="b"]');
    await pasteData({ "text/plain": "x\ny", "text/html": '<p><a href="javascript:alert(1)">bad</a> and <a href="https://ok.example/">good</a></p><script>window.__pwned = 1</script><p onclick="window.__pwned = 2">second</p>' });
    const safe = await model();
    const pwned = await fresh.evaluate(() => window.__pwned || 0);
    result.htmlPasteDropsUnsafe = same(safe, ["paragraph@0 before", 'paragraph@0 bad and <a class="doc-link" href="https://ok.example/" target="_blank" rel="noopener noreferrer">good</a>', "paragraph@0 second", "paragraph@0 after"]) && pwned === 0;
    result.htmlPasteDropsUnsafeEvidence = { safe, pwned };

    await openDoc([{ id: "tg", type: "toggle", text: "T", open: true }, P("in", "in", { indent: 1 }), P("z", "after")]);
    await caretAtEnd('#blocks .block-content[data-id="in"]');
    await pasteData({ "text/plain": "x\ny", "text/html": "<h3>Sub</h3><ul><li>p<ul><li>q</li></ul></li></ul>" });
    const nested = await model();
    // 保存形式 2.0 は開いたトグルの open: true を書かない(閉じたときだけ open: false)ので、保存して開き直した形では (open) が付かない
    result.htmlPasteKeepsTargetIndent = same(nested, ["toggle@0 T", "paragraph@1 in", "heading3@1 Sub", "bullet@1 p", "bullet@2 q", "paragraph@0 after"]);
    result.htmlPasteKeepsTargetIndentEvidence = nested;

    result.htmlPasteNoPageErrors = pageErrors.length === 0;
    result.htmlPastePageErrorsEvidence = { errors: pageErrors };
  } finally {
    await context.close();
  }
  return result;
}
