// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { OUT, PORT, openMenu } from "../lib.mjs";

// ---- 「戻る」でページに戻ったときのスクロールの位置 ----
// 2) Issue #104: 「戻る」でページに戻ると、上に画像があるときスクロールの位置がずれた。
export default async function pageBackScrollSuite({ browser }) {
  const result = {};
  const pageErrors = [];
  const newPage = async (width, height = 860) => {
    const context = await browser.newContext({ viewport: { width, height } });
    await context.addInitScript(() => {
      Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
      Object.defineProperty(window, "showOpenFilePicker", { value: undefined, configurable: true });
    });
    const page = await context.newPage();
    page.on("dialog", (dialog) => dialog.accept());
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.goto(`http://127.0.0.1:${PORT}/`);
    await page.waitForSelector("#blocks .block-content");
    return { context, page };
  };
  let opened = 0;
  const openDoc = async (page, pages, extra = {}) => {
    const path = join(OUT, "pageBackScroll-" + (opened += 1) + ".html");
    await writeFile(path, await page.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), { pages, fonts: [], attachments: [], ...extra }), "utf8");
    const chooser = page.waitForEvent("filechooser");
    await openMenu(page, "file");
    await page.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    await page.waitForFunction((name) => document.querySelector("#doc-title")?.textContent === name, pages[0].title, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(400);
  };
  const P = (id, text) => ({ id, type: "paragraph", text });
  const contexts = [];
  try {
    {
      const { context, page } = await newPage(1280, 900);
      contexts.push(context);
      // 高さ 600px の画像(読み込みのあとで高さが決まる)。
      const image = await page.evaluate(async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 400;
        canvas.height = 600;
        canvas.getContext("2d").fillRect(0, 0, 400, 600);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        return window.SingleHtmlFormat.fileToAttachment(new File([blob], "tall.png", { type: "image/png" }), "img-1");
      });
      const blocks = [{ id: "img", type: "attachment", attachmentId: "img-1" }];
      for (let i = 1; i <= 80; i += 1) blocks.push(P("p" + i, "段落 " + i));
      await openDoc(page, [{ id: "A", title: "画像のページ", blocks }, { id: "B", title: "二枚目", blocks: [P("q", "二枚目")] }], { attachments: [image] });
      await page.waitForTimeout(500);
      const topBlock = () => page.evaluate(() => {
        const top = document.querySelector(".toolbar").getBoundingClientRect().bottom;
        return [...document.querySelectorAll("#blocks .block")].find((row) => row.getBoundingClientRect().bottom > top + 40)?.dataset.id;
      });
      await page.evaluate(() => document.querySelector('#blocks .block[data-id="p40"]').scrollIntoView({ block: "center" }));
      await page.waitForTimeout(300);
      const before = await topBlock();
      await page.evaluate(() => document.querySelector('#page-tree [data-page-id="B"]').click());
      await page.waitForTimeout(300);
      await page.evaluate(() => document.querySelector("#page-back").click());
      await page.waitForTimeout(1500);
      const after = await topBlock();
      result.pageBackRestoresScrollWithImage = Boolean(before) && before === after;
      result.pageBackScrollEvidence = JSON.stringify({ before, after });
    }
    result.pageBackScrollNoPageErrors = pageErrors.length === 0;
    if (pageErrors.length) result.pageBackScrollPageErrors = pageErrors.join(" | ");
  } finally {
    for (const context of contexts) await context.close();
  }
  return result;
}

