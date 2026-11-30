// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- 外から貼った書式つきの1行は、貼った直後に見えるもの = 保存されるもの ----
// 1) 外から書式つきの1行を貼ると、段落・コードに見出し(h1)・30〜40px の赤い字・画像・リンクがそのまま見えるのに、保存される
//    ものは別(コードは文字だけ、段落は書式の一部だけで太字も落ちる)で、画像や見出しの大きさは保存・Undo/Redo・開き直しで
//    消えていた(1行の貼り付けをブラウザの既定に任せきりだった)。**貼った直後に見えるもの = 保存されるもの**にする:
//    書式を持てるブロックは保存と同じ規則(sanitizeInlineHtml)に揃え、コード・グラフ・Mermaid・数式は文字だけを入れる。
export default async function richPasteSuite({ browser }) {
  // クリップボードへ書式つきの中身を置くため、読み書きを許した文脈で動かす(本物の Ctrl+V = ブラウザの既定の貼り付け)。
  const context = await browser.newContext({ acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] });
  await context.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined, configurable: true });
  });
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  const result = {};
  let opened = 0;
  let saved = 0;
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    const openLiteral = async (pages, title) => {
      const literal = { title, fonts: [], attachments: [], pages };
      const source = join(OUT, "richPaste-" + (opened += 1) + ".html");
      await writeFile(source, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
      const chooser = fresh.waitForEvent("filechooser");
      await openMenu(fresh, "file");
      await fresh.locator("#menu-open-document").click();
      await (await chooser).setFiles(source);
      await fresh.waitForFunction((name) => document.querySelector("#doc-title")?.textContent === name, title, { timeout: 5000 }).catch(() => {});
      await fresh.waitForTimeout(400);
    };
    const savedDoc = async () => {
      const download = fresh.waitForEvent("download");
      await fresh.keyboard.press("Control+s");
      const path = join(DOWNLOADS, "richPaste-saved-" + (saved += 1) + ".html");
      await (await download).saveAs(path);
      const html = await readFile(path, "utf8");
      await fresh.waitForTimeout(150);
      return fresh.evaluate((text) => {
        const parsed = window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(text));
        const doc = parsed.document || parsed;
        return doc.pages.map((page) => ({
          title: page.title,
          blocks: page.blocks.map((block) => ({ id: block.id, type: block.type, text: block.text, html: block.html || "" })),
        }));
      }, html);
    };
    const setClipboard = (html, text) => fresh.evaluate(async ([h, t]) => {
      await navigator.clipboard.write([new ClipboardItem({
        "text/plain": new Blob([t], { type: "text/plain" }),
        "text/html": new Blob([h], { type: "text/html" }),
      })]);
    }, [html, text]);
    const caretAfter = async (blockId, needle) => {
      await fresh.locator('#blocks .block-content[data-id="' + blockId + '"]').click();
      await fresh.evaluate(([id, text]) => {
        const editable = document.querySelector('#blocks .block-content[data-id="' + id + '"]');
        const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const index = node.nodeValue.indexOf(text);
          if (index < 0) continue;
          const range = document.createRange();
          range.setStart(node, index + text.length);
          range.collapse(true);
          getSelection().removeAllRanges();
          getSelection().addRange(range);
          return;
        }
      }, [blockId, needle]);
    };
    const innerOf = (blockId) => fresh.evaluate((id) => document.querySelector('#blocks .block-content[data-id="' + id + '"]')?.innerHTML ?? null, blockId);
    const tagsOf = (blockId) => fresh.evaluate((id) => [...document.querySelector('#blocks .block-content[data-id="' + id + '"]').querySelectorAll("*")]
      .map((node) => node.nodeName.toLowerCase()), blockId);

    await openLiteral([{ id: "RP1", title: "PasteFix", blocks: [
      { id: "p1", type: "paragraph", text: "AAA BBB" },
      { id: "c1", type: "code", text: "let a = 1;" },
      { id: "p2", type: "paragraph", text: "para" },
      { id: "p3", type: "paragraph", text: "copy source words" },
      { id: "p4", type: "paragraph", text: "copy host" },
    ] }], "PasteFix");
    await caretAfter("p1", "AAA ");
    await setClipboard('<h1 style="color:red;font-size:40px">Title</h1><a href="https://x.example/">link</a><img src="data:image/png;base64,iVBORw0KGgo=">', "Title link");
    await fresh.keyboard.press("Control+v");
    await fresh.waitForTimeout(300);
    await fresh.keyboard.type("X");
    await fresh.waitForTimeout(200);
    const p1Dom = await innerOf("p1");
    const p1Tags = await tagsOf("p1");
    await caretAfter("c1", "let a");
    await setClipboard('<span style="color:red;font-weight:bold;font-size:30px">REDCODE</span><img src="data:image/png;base64,iVBORw0KGgo=" alt="pic">', "REDCODE");
    await fresh.keyboard.press("Control+v");
    await fresh.waitForTimeout(300);
    const c1Dom = await innerOf("c1");
    await caretAfter("p2", "para");
    await fresh.keyboard.press("Control+v");
    await fresh.waitForTimeout(300);
    const p2Dom = await innerOf("p2");
    const p2Tags = await tagsOf("p2");
    // エディタの中でコピーした文字(Chromium は計算済みの文字色・書体・大きさ・白い背景を付けてくる)を段落へ貼っても、
    // 書式は付かない(自分で sanitizeInlineHtml の結果を差し込む作りにすると、色や背景が付いてしまう)。
    await fresh.evaluate(() => {
      const editable = document.querySelector('#blocks .block-content[data-id="p3"]');
      editable.focus();
      const range = document.createRange();
      range.setStart(editable.firstChild, 5);
      range.setEnd(editable.firstChild, 12);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    });
    await fresh.keyboard.press("Control+c");
    await fresh.waitForTimeout(150);
    await caretAfter("p4", "copy host");
    await fresh.keyboard.press("Control+v");
    await fresh.waitForTimeout(300);
    const p4Dom = await innerOf("p4");
    const afterPaste = (await savedDoc())[0].blocks;
    const savedOf = (id) => afterPaste.find((block) => block.id === id);
    // 見えている書式と、保存して開き直した書式が同じ(保存形式 2.0 は書式を区切り(run)で持つので、html の書き方ではなく区切りで比べる)。
    const runsOf = (html) => fresh.evaluate((value) => JSON.stringify(window.SingleHtmlFormat.format2TextOfInlineHtml(value)), html);
    const sameRuns = async (dom, block) => (await runsOf(dom)) === (await runsOf(block.html || block.text.replaceAll("\n", "<br>")));
    result.richPasteParagraphShownEqualsSaved = await sameRuns(p1Dom, savedOf("p1"))
      && !p1Tags.some((tag) => tag === "h1" || tag === "img")
      && savedOf("p1").text === "AAA TitlelinkXBBB";
    result.richPasteCaretAfterPastedOutsideLink = /<a [^>]*href="https:\/\/x\.example\/"[^>]*>link<\/a>X/.test(p1Dom);
    result.richPasteCodeIsPlainText = c1Dom === "let aREDCODE = 1;" && savedOf("c1").text === "let aREDCODE = 1;";
    result.richPasteParagraphEndShownEqualsSaved = await sameRuns(p2Dom, savedOf("p2")) && !p2Tags.includes("img")
      && savedOf("p2").text === "paraREDCODE";
    result.innerCopyPasteAddsNoFormatting = p4Dom === "copy hostsource " && !savedOf("p4").html && savedOf("p4").text === "copy hostsource ";
    result.richPasteEvidence = { p1Dom, c1Dom, p2Dom, p4Dom, saved: afterPaste };
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(200);
    await fresh.keyboard.press("Control+y");
    await fresh.waitForTimeout(200);
    result.richPasteSurvivesUndoRedo = (await innerOf("p1")) === p1Dom && (await innerOf("c1")) === c1Dom && (await innerOf("p2")) === p2Dom;
  } finally {
    await fresh.close();
    await context.close();
  }
  return result;
}

