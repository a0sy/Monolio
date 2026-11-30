// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { join } from "node:path";
import { DOWNLOADS, insertBlock } from "../lib.mjs";
import { freshPageRunner } from "../fresh-page.mjs";

// ---- 複数行の文字の貼り付け(行の区切りが画面にも保存HTMLにも残る) ----
// 2026-08〜09 に報告された不具合(旧 BUGS.md の Bug・Open・New の番号)の再発防止。
export default async function multilinePasteSuite({ context }) {
  const result = {};
  const withPage = freshPageRunner(context);

  // New-4: 複数行テキストの貼り付けで行の区切りが失われない。
  // New-6: 貼り付けた複数行の段落は、保存した単一HTMLでも行として残る(同じ貼り付け1回で、画面 → 描き直し → 保存HTMLの順に見る)。
  await withPage(async (fresh) => {
    await insertBlock(fresh);
    await fresh.evaluate(() => {
      const transfer = new DataTransfer();
      transfer.setData("text/plain", "expLine1\nexpLine2\nexpLine3");
      document.activeElement.dispatchEvent(
        new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: transfer })
      );
    });
    await fresh.waitForTimeout(200);
    result.multilinePasteKeepsLineBreaks = await fresh.evaluate(() => (
      [...document.querySelectorAll("#blocks .block-content")].some((n) => n.textContent === "expLine1\nexpLine2\nexpLine3")
    ));
    await insertBlock(fresh);
    await fresh.waitForTimeout(200);
    result.multilinePasteSurvivesRerender = await fresh.evaluate(() => (
      [...document.querySelectorAll("#blocks .block-content")].some((n) => n.textContent === "expLine1\nexpLine2\nexpLine3")
    ));
    await fresh.keyboard.press("Escape");
    const downloadPromise = fresh.waitForEvent("download");
    await fresh.keyboard.press("Control+s");
    const download = await downloadPromise;
    const savedPath = join(DOWNLOADS, "multiline-export-probe.html");
    await download.saveAs(savedPath);
    const viewer = await context.newPage();
    try {
      await viewer.goto("file:///" + savedPath.replaceAll("\\", "/"), { waitUntil: "domcontentloaded" });
      result.exportedParagraphKeepsLineBreaks = await viewer.evaluate(() => {
        const target = [...document.querySelectorAll("main p")].find((node) => node.textContent.includes("expLine1"));
        const single = [...document.querySelectorAll("main p")].find((node) => node.textContent.includes("ここに本文"));
        if (!target || !single) return false;
        return getComputedStyle(target).whiteSpace === "pre-wrap"
          && target.textContent.includes("expLine1\nexpLine2")
          && target.getBoundingClientRect().height > single.getBoundingClientRect().height * 2;
      });
    } finally {
      await viewer.close();
    }
  });

  return result;
}
