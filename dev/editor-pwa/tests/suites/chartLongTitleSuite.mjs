// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { OUT, PORT, openMenu } from "../lib.mjs";

// ---- グラフの長い題名・軸の名前 ----
// 4) Issue #108: グラフの題名・軸の名前が長いと、両端が枠の外へ出て切れた。
export default async function chartLongTitleSuite({ browser }) {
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
    const path = join(OUT, "chartLongTitle-" + (opened += 1) + ".html");
    await writeFile(path, await page.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), { pages, fonts: [], attachments: [], ...extra }), "utf8");
    const chooser = page.waitForEvent("filechooser");
    await openMenu(page, "file");
    await page.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    await page.waitForFunction((name) => document.querySelector("#doc-title")?.textContent === name, pages[0].title, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(400);
  };
  const cells = (...values) => values.map((text) => ({ text, colSpan: 1, rowSpan: 1 }));
  const contexts = [];
  try {
    // 4) #108 グラフの長い題名・軸の名前
    {
      const { context, page } = await newPage(1280);
      contexts.push(context);
      const title = "2026年度 第3四半期 製品別・地域別の売上高と前年同期比の推移(単位: 百万円)の長い題名で、グラフの幅にはとても収まらないくらい長く書いた題名です";
      await openDoc(page, [{ id: "C", title: "グラフ", blocks: [
        { id: "t", type: "table", rows: [cells("月", "売上"), cells("1月", "120"), cells("2月", "150"), cells("3月", "170")] },
        { id: "c", type: "chart", text: 'bar(A2:A4, B2:B4)\ntitle("' + title + '")\nxlabel("月(2026年度の会計期間で、4月始まりの期首から数えた月の長い名前)")\nylabel("売上高(百万円、税抜き、返品控除後の純額、長い名前)")' },
      ] }]);
      await page.waitForTimeout(600);
      const texts = await page.evaluate(() => [...document.querySelectorAll('#blocks .block[data-id="c"] .doc-chart-canvas svg text')]
        .filter((node) => /chart-title|chart-label/.test(node.getAttribute("class") || ""))
        .map((node) => {
          const box = node.getBoundingClientRect();
          const svg = node.ownerSVGElement.getBoundingClientRect();
          return { text: node.textContent, inside: box.left >= svg.left - 1 && box.right <= svg.right + 1 && box.top >= svg.top - 1 && box.bottom <= svg.bottom + 1 };
        }));
      result.chartLongTitleFitsWithEllipsis = texts.length === 3 && texts.every((item) => item.inside) && texts[0].text.endsWith("…") && texts[2].text.endsWith("…");
      result.chartLongTitleEvidence = JSON.stringify(texts);
    }
    result.chartLongTitleNoPageErrors = pageErrors.length === 0;
    if (pageErrors.length) result.chartLongTitlePageErrors = pageErrors.join(" | ");
  } finally {
    for (const context of contexts) await context.close();
  }
  return result;
}

