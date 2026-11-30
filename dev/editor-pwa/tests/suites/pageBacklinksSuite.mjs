// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { OUT, PORT } from "../lib.mjs";

// ---- 保存HTMLの被リンク(v341) ----
// ユーザー指示「1・2・3 全部欲しい」の 2(保存HTMLにも被リンク)。見せ方はユーザーが 2-B「題名の横(エディタと同じ)」を選んだ。
export default async function pageBacklinksSuite({ browser, context }) {
  const result = {};
  const evidence = {};
  const page = await context.newPage();
  page.on("dialog", (dialog) => dialog.accept());
  try {
    await page.goto(`http://127.0.0.1:${PORT}/`);
    await page.waitForSelector("#blocks .block-content");
    const literal = await page.evaluate(() => {
      const ref = (id, kind) => '<span class="figure-ref" data-ref="' + id + '"' + (kind ? ' data-ref-kind="' + kind + '"' : "") + ">x</span>";
      return { pages: [
        { id: "P1", title: "設計書", blocks: [
          { id: "a1", type: "paragraph", text: "結果は議事録を見る", html: "結果は" + ref("P2") + "を見る" },
          { id: "l2", type: "page", pageId: "P2", text: "" },
          { id: "l3", type: "page", pageId: "P3", text: "" },
          { id: "t1", type: "table", rows: [["行き先"], [{ text: "議事録", link: "#page-P2" }]], text: "" },
        ] },
        { id: "P2", title: "議事録", blocks: [
          { id: "b1", type: "paragraph", text: "議事録の本文", html: ref("P2") + "の本文" },
          { id: "b2", type: "paragraph", text: "決めたこと: 電源は 24 V" },
        ] },
        { id: "P3", title: "試験の記録", blocks: [{ id: "c1", type: "paragraph", text: "決めたこと: 電源は 24 Vを試す", html: ref("b2", "block") + "を試す" }] },
      ], fonts: [], attachments: [] };
    });
    const html = await page.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal);
    const folder = join(OUT, "page-backlinks");
    mkdirSync(folder, { recursive: true });
    const file = join(folder, "被リンク.html");
    writeFileSync(file, html);

    await page.evaluate((text) => {
      const input = document.querySelector("#open-input");
      const files = new DataTransfer();
      files.items.add(new File([text], "被リンク.html", { type: "text/html" }));
      input.files = files.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, html);
    await page.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "設計書", null, { timeout: 5000 }).catch(() => {});
    await page.locator("#page-tree .doc-page-tree-item", { hasText: "議事録" }).first().click();
    await page.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "議事録", null, { timeout: 5000 }).catch(() => {});
    await page.locator("#page-backlinks").click();
    await page.waitForTimeout(200);
    const editorRows = await page.evaluate(() => [...document.querySelectorAll("#backlinks-menu .menu-item")]
      .map((item) => item.querySelector(".menu-title").textContent + "|" + item.querySelector(".menu-desc").textContent));

    const saved = await browser.newPage({ viewport: { width: 1280, height: 760 } });
    await saved.goto(pathToFileURL(file).href + "#page-P2");
    await saved.waitForFunction(() => document.documentElement.classList.contains("doc-pages-ready"), null, { timeout: 5000 }).catch(() => {});
    const look = await saved.evaluate(() => {
      const current = document.querySelector("section.doc-page.is-current");
      const details = current?.querySelector("details.doc-backlinks");
      const h1 = current?.querySelector("h1");
      const summary = details?.querySelector("summary");
      const box = summary?.getBoundingClientRect();
      const head = h1?.getBoundingClientRect();
      return {
        page: current?.id, count: summary?.textContent, label: summary?.getAttribute("aria-label"),
        rows: [...(details?.querySelectorAll(".menu-item") || [])].map((item) => item.querySelector(".menu-title").textContent + "|" + item.querySelector(".menu-desc").textContent),
        right: box && head ? Math.round(head.right - box.right) : null, inBand: box && head ? box.top >= head.top - 4 && box.bottom <= head.bottom + 4 : false,
        menuHidden: details ? !details.querySelector(".doc-backlinks-menu").checkVisibility() : null,
        onP1: Boolean(document.querySelector("#page-P1 details.doc-backlinks")),
      };
    });
    evidence.look = look;
    evidence.editorRows = editorRows;
    result.savedBacklinksSameAsEditor = look.page === "page-P2" && look.count === "4" && look.label === "このページへのリンク(被リンク) 4 件"
      && JSON.stringify(look.rows) === JSON.stringify(editorRows) && editorRows.length === 4 && !look.onP1;
    result.savedBacklinksBesideTitle = look.inBand && look.right !== null && look.right < 80 && look.menuHidden === true;
    await saved.screenshot({ path: join(folder, "saved-1280.png") });

    // ボタンが無いときに押しに行くと止まって結果が残らないので、無ければ押さずに不合格にする
    result.savedBacklinksJumpAndClose = false;
    result.savedBacklinksNarrow = false;
    if (look.count) {
    await saved.locator("#page-P2 details.doc-backlinks > summary").click();
    await saved.waitForTimeout(150);
    const opened = await saved.evaluate(() => {
      const menu = document.querySelector("#page-P2 .doc-backlinks-menu");
      const box = menu.getBoundingClientRect();
      return { shown: menu.checkVisibility(), inView: box.left >= 0 && box.right <= innerWidth };
    });
    await saved.screenshot({ path: join(folder, "saved-open-1280.png") });
    await saved.locator("#page-P2 .doc-backlinks-menu .menu-item", { hasText: "試験の記録" }).click();
    await saved.waitForTimeout(300);
    const jumped = await saved.evaluate(() => ({
      page: document.querySelector("section.doc-page.is-current")?.id, hash: location.hash,
      openLeft: document.querySelectorAll("details.doc-backlinks[open]").length,
    }));
    await saved.locator("#page-P3 details.doc-backlinks > summary").click();
    await saved.keyboard.press("Escape");
    const afterEscape = await saved.evaluate(() => document.querySelectorAll("details.doc-backlinks[open]").length);
    await saved.locator("#page-P3 details.doc-backlinks > summary").click();
    await saved.mouse.click(640, 620);
    const afterOutside = await saved.evaluate(() => document.querySelectorAll("details.doc-backlinks[open]").length);
    evidence.flow = { opened, jumped, afterEscape, afterOutside };
    result.savedBacklinksJumpAndClose = opened.shown && opened.inView && jumped.page === "page-P3" && jumped.hash === "#block-c1" && jumped.openLeft === 0
      && afterEscape === 0 && afterOutside === 0;
    await saved.emulateMedia({ media: "print" });
    result.savedBacklinksNotPrinted = await saved.evaluate(() => [...document.querySelectorAll("details.doc-backlinks")].every((node) => getComputedStyle(node).display === "none"));
    await saved.emulateMedia({ media: "screen" });
    await saved.setViewportSize({ width: 800, height: 760 });
    // 開き直す(# だけ変えた goto では読み直さない)
    await saved.goto("about:blank");
    await saved.goto(pathToFileURL(file).href + "#page-P2");
    await saved.waitForTimeout(300);
    await saved.locator("#page-P2 details.doc-backlinks > summary").click();
    await saved.waitForTimeout(150);
    const narrow = await saved.evaluate(() => {
      const summary = document.querySelector("#page-P2 details.doc-backlinks > summary").getBoundingClientRect();
      const h1 = document.querySelector("#page-P2 h1").getBoundingClientRect();
      const menu = document.querySelector("#page-P2 .doc-backlinks-menu").getBoundingClientRect();
      return { inBand: summary.top >= h1.top - 4 && summary.bottom <= h1.bottom + 4, menuLeft: Math.round(menu.left), menuRight: Math.round(menu.right), width: innerWidth };
    });
    await saved.screenshot({ path: join(folder, "saved-open-800.png") });
    evidence.narrow = narrow;
    result.savedBacklinksNarrow = narrow.inBand && narrow.menuLeft >= 0 && narrow.menuRight <= narrow.width;
    }
    await saved.close();

    const single = await page.evaluate(() => window.SingleHtmlFormat.buildPortableHtml({ pages: [{ id: "S", title: "1ページ", blocks: [{ id: "s1", type: "paragraph", text: "本文" }] }], fonts: [], attachments: [] }));
    result.savedBacklinksNotForSinglePage = !single.includes("doc-backlinks");
  } finally {
    await page.close();
  }
  result.pageBacklinksEvidence = JSON.stringify(evidence);
  return result;
}
