// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { OUT, PORT, openMenu } from "../lib.mjs";

// ---- すべて置換は実際に変わった件数だけ数える ----
// F) すべて置換: 一致が図表の参照の印の中だけ(置換しない)でも「1 件を 1 ページで置換しました」と出て、「編集済み」と
//    Undo の1手が残った。実際に変わった件数だけ数え、変わらなければ置換しなかったと知らせる。印に掛かる一致は飛ばす。
export default async function replaceAllCountSuite({ context }) {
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
      const source = join(OUT, "replaceAllCount-" + (opened += 1) + ".html");
      await writeFile(source, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
      const chooser = fresh.waitForEvent("filechooser");
      await openMenu(fresh, "file");
      await fresh.locator("#menu-open-document").click();
      await (await chooser).setFiles(source);
      await fresh.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "LowFix", null, { timeout: 5000 }).catch(() => {});
      await fresh.waitForTimeout(400);
    };
    const isDirty = () => fresh.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
    const press = async (key, ms = 200) => {
      await fresh.keyboard.press(key);
      await fresh.waitForTimeout(ms);
    };

    // ---- F) すべて置換は実際に変わった件数だけ数える ----
    await openLiteral([
      { id: "t1", type: "table", text: "", caption: "条件", rows: [cells("a", "b"), cells("1", "2")] },
      { id: "f1", type: "paragraph", text: "参照表1です", html: '参照<span class="figure-ref" data-ref="t1">表1</span>です' },
      { id: "f2", type: "paragraph", text: "end" },
    ]);
    const f1Html = () => fresh.evaluate(() => {
      const editable = document.querySelector('#blocks .block-content[data-id="f1"]');
      const chip = editable.querySelector(".figure-ref");
      return editable.textContent + "|" + (chip ? chip.dataset.ref + ":" + chip.textContent : "no-chip");
    });
    const replaceAll = async (query, replacement) => {
      await fresh.locator("#search-input").fill(query);
      await fresh.locator("#search-replace-input").fill(replacement);
      await fresh.waitForTimeout(250);
      await fresh.locator("#search-replace-all").click();
      await fresh.waitForTimeout(300);
      return fresh.locator("#search-page").textContent();
    };
    await fresh.locator('#blocks .block-content[data-id="f2"]').click();
    await press("Control+h");
    const noticeInside = await replaceAll("表1", "ZZ");
    const textInside = await f1Html();
    const dirtyInside = await isDirty();
    const noticeAcross = await replaceAll("1で", "XYZ");
    const textAcross = await f1Html();
    const dirtyAcross = await isDirty();
    const noticeSame = await replaceAll("end", "end");
    const dirtySame = await isDirty();
    await fresh.locator("#search-input").fill("表1");
    await fresh.locator("#search-replace-input").fill("ZZ");
    await fresh.waitForTimeout(250);
    await fresh.locator("#search-replace-input").press("Enter");
    await fresh.waitForTimeout(300);
    const textSingle = await f1Html();
    const dirtySingle = await isDirty();
    const noticeReal = await replaceAll("参照", "見よ");
    const textReal = await f1Html();
    await replaceAll("表1", "ZZ");
    await press("Escape", 150);
    const unchanged = "参照表1です|t1:表1";
    result.replaceAllCountsOnlyRealChanges = noticeInside === "置換した箇所はありません" && textInside === unchanged && dirtyInside === false
      && noticeAcross === "置換した箇所はありません" && textAcross === unchanged && dirtyAcross === false
      && noticeSame === "置換した箇所はありません" && dirtySame === false
      && textSingle === unchanged && dirtySingle === false
      && noticeReal === "1 件を 1 ページで置換しました" && textReal === "見よ表1です|t1:表1";
    await fresh.locator('#blocks .block-content[data-id="f2"]').click();
    await press("Control+z", 250);
    result.replaceAllNoopLeavesNoUndoStep = (await f1Html()) === unchanged;

    return result;
  } finally {
    await fresh.close();
  }
}

