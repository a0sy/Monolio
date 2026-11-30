// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- 数式・コードのチップの中の一致を置換する(1件ずつ・すべて) ----
// 1) 本文で打った段落(html を持つ)で、インラインの数式・コードの中の一致を置換すると、チップごと置換文字に化けていた
//    (「速度 $$v = d / t$$」の v → u で「速度 u」)。チップのソースの中だけを書き換える(html の無いブロックと同じ結果)。
export default async function replaceInChipSuite({ context }) {
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  const result = {};
  let opened = 0;
  let saved = 0;
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    const openLiteral = async (blocks) => {
      const literal = { title: "EditFix", fonts: [], attachments: [], pages: [{ id: "EP1", title: "EditFix", blocks }] };
      const source = join(OUT, "replaceInChip-" + (opened += 1) + ".html");
      await writeFile(source, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
      const chooser = fresh.waitForEvent("filechooser");
      await openMenu(fresh, "file");
      await fresh.locator("#menu-open-document").click();
      await (await chooser).setFiles(source);
      await fresh.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "EditFix", null, { timeout: 5000 }).catch(() => {});
      await fresh.waitForTimeout(400);
    };
    const savedBlocks = async () => {
      const download = fresh.waitForEvent("download");
      await fresh.keyboard.press("Control+s");
      const path = join(DOWNLOADS, "replaceInChip-saved-" + (saved += 1) + ".html");
      await (await download).saveAs(path);
      const html = await readFile(path, "utf8");
      await fresh.waitForTimeout(150);
      return fresh.evaluate((text) => {
        const parsed = window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(text));
        const doc = parsed.document || parsed;
        return doc.pages[0].blocks.map((block) => ({ type: block.type, text: block.text, html: block.html || "" }));
      }, html);
    };
    const chipCounts = (blockId) => fresh.evaluate((id) => {
      const editable = document.querySelector('#blocks .block-content[data-id="' + id + '"]');
      return { math: editable.querySelectorAll(".inline-math").length, code: editable.querySelectorAll(".inline-code").length };
    }, blockId);

    await openLiteral([
      { id: "a", type: "paragraph", text: "" },
      { id: "b", type: "paragraph", text: "" },
      { id: "c", type: "heading2", text: "見出し" },
    ]);
    await fresh.locator('#blocks .block-content[data-id="a"]').click();
    await fresh.keyboard.type("速度 $$v = d / t$$ と `velocity` ");
    await fresh.locator('#blocks .block-content[data-id="b"]').click();
    await fresh.keyboard.type("時間 $$w = v t$$ と `vector` ");
    await fresh.keyboard.press("Control+b");
    await fresh.keyboard.type("太字");
    await fresh.keyboard.press("Control+b");
    await fresh.locator('#blocks .block-content[data-id="c"]').click();
    await fresh.waitForTimeout(200);
    const typed = await savedBlocks();
    result.editFixTypedBlocksHaveHtml = typed[0].text.includes("$$v = d / t$$") && typed[0].text.includes("`velocity`") && Boolean(typed[1].html);

    await fresh.keyboard.press("Control+h");
    await fresh.locator("#search-input").fill("v");
    await fresh.locator("#search-replace-input").fill("u");
    await fresh.waitForTimeout(200);
    await fresh.locator("#search-replace-one").click();
    await fresh.waitForTimeout(200);
    await fresh.locator("#search-replace-one").click();
    await fresh.waitForTimeout(200);
    await fresh.keyboard.press("Escape");
    const afterOne = await savedBlocks();
    const chipsA = await chipCounts("a");
    result.replaceOneInsideChipEditsSource = afterOne[0].text === "速度 $$u = d / t$$ と `uelocity` "
      && chipsA.math === 1 && chipsA.code === 1;
    result.replaceOneInsideChipEvidence = { text: afterOne[0].text, chipsA };

    await fresh.locator('#blocks .block-content[data-id="c"]').click();
    await fresh.keyboard.press("Control+h");
    await fresh.locator("#search-input").fill("v");
    await fresh.locator("#search-replace-input").fill("u");
    await fresh.waitForTimeout(200);
    await fresh.locator("#search-replace-all").click();
    await fresh.waitForTimeout(300);
    await fresh.keyboard.press("Escape");
    const afterAll = await savedBlocks();
    const chipsB = await chipCounts("b");
    result.replaceAllInsideChipEditsSource = afterAll[1].text === "時間 $$w = u t$$ と `uector` 太字"
      && chipsB.math === 1 && chipsB.code === 1 && /<b>太字<\/b>/.test(afterAll[1].html);
    result.replaceAllInsideChipEvidence = { text: afterAll[1].text, html: afterAll[1].html, chipsB };
  } finally {
    await fresh.close();
  }
  return result;
}

