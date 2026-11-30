// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- ブロックの中の改行(Shift+Enter)を、保存して開き直しても保つ(Issue #330。性質テスト roundTripPropertySuite で見つかった) ----
// 本文の最後の改行1つは画面に見えない(app.js の serializeBlockText の前提)。行末で Shift+Enter すると見える空の行ができ、モデルの文字は
// 「abc\n」(見えない改行は落とす)。保存形式 2.0 の text も「abc\n」。
// 以前は、書式つきの本文(html を持つ段落)で、開くとき(document-format.js の inlineOfFormat2Text)が「abc\n」を html「abc<br>」に
// していた。末尾の <br> 1つは見えないので、見えていた空の行が開き直すと消え、もう一度保存すると改行そのものが消えた(保存のたびに1つずつ減る)。
export default async function softLineBreakSuite({ context }) {
  const page = await context.newPage();
  const result = {};
  const pageErrors = [];
  page.on("dialog", (dialog) => dialog.accept());
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 860 });
  let files = 0;
  const openHtml = async (html) => {
    const name = "soft-line-break-" + (files += 1) + ".html";
    const path = join(OUT, name);
    await writeFile(path, html, "utf8");
    const chooser = page.waitForEvent("filechooser");
    await openMenu(page, "file");
    await page.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    await page.waitForFunction((file) => (document.querySelector("#status")?.textContent || "").includes(file), name, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(200);
  };
  const saveHtml = async () => {
    await page.evaluate(() => { window.showSaveFilePicker = undefined; });
    const download = page.waitForEvent("download");
    await page.keyboard.press("Control+s");
    const path = join(DOWNLOADS, "soft-line-break-saved-" + (files += 1) + ".html");
    await (await download).saveAs(path);
    return readFile(path, "utf8");
  };
  const stateOf = (id) => page.evaluate((blockId) => {
    const block = window.__docEditorPages.documentCopy().pages[0].blocks.find((item) => item.id === blockId);
    const editable = document.querySelector('#blocks .block-content[data-id="' + blockId + '"]');
    const line = parseFloat(getComputedStyle(editable).lineHeight);
    return { text: block?.text ?? null, lines: Math.round(editable.getBoundingClientRect().height / line) };
  }, id);

  try {
    await page.goto("http://127.0.0.1:" + PORT + "/");
    await page.waitForSelector("#blocks .block-content");
    const blocks = [
      { id: "plain", type: "paragraph", text: "abc" },
      { id: "rich", type: "paragraph", text: "abc", html: "<b>abc</b>" },
      { id: "end", type: "paragraph", text: "最後" },
    ];
    await openHtml(await page.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), { fonts: [], attachments: [], pages: [{ id: "P1", title: "SoftLineBreak", blocks }] }));
    for (const id of ["plain", "rich"]) {
      await page.locator('#blocks .block-content[data-id="' + id + '"]').click();
      await page.keyboard.press("End");
      await page.keyboard.press("Shift+Enter");
      await page.waitForTimeout(100);
    }
    await page.locator('#blocks .block-content[data-id="end"]').click();
    await page.waitForTimeout(150);
    const typed = { plain: await stateOf("plain"), rich: await stateOf("rich") };
    await openHtml(await saveHtml());
    const once = { plain: await stateOf("plain"), rich: await stateOf("rich") };
    const savedOnce = await saveHtml();
    await openHtml(savedOnce);
    const twice = { plain: await stateOf("plain"), rich: await stateOf("rich") };
    const viewPath = join(OUT, "soft-line-break-view.html");
    await writeFile(viewPath, savedOnce, "utf8");
    const view = await context.newPage();
    await view.goto("file://" + viewPath);
    const viewLines = await view.evaluate(() => [...document.querySelectorAll("main p, article p, p")]
      .filter((node) => node.textContent.startsWith("abc"))
      .map((node) => Math.round(node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight))));
    await view.close();
    result.softLineBreakSavedHtmlShowsEmptyLine = viewLines.length === 2 && viewLines.every((lines) => lines === 2);
    result.softLineBreakSavedHtmlEvidence = viewLines;
    const same = (a, b) => a.text === b.text && a.lines === b.lines;
    result.softLineBreakTypedShowsEmptyLine = ["plain", "rich"].every((id) => typed[id].text === "abc\n" && typed[id].lines === 2);
    result.softLineBreakPlainKeptOnReopen = same(typed.plain, once.plain) && same(typed.plain, twice.plain);
    result.softLineBreakRichKeptOnReopen = same(typed.rich, once.rich) && same(typed.rich, twice.rich);
    result.softLineBreakEvidence = { typed, once, twice };
    result.softLineBreakNoPageErrors = pageErrors.length === 0;
    if (pageErrors.length) result.softLineBreakPageErrors = pageErrors.slice(0, 3).join(" | ");
  } finally {
    await page.close();
  }
  return result;
}
