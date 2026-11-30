// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- 画面の見た目(ブラウザの印刷の本文の幅・狭い画面のメニュー・保存HTMLの長い語) ----
// 1) Issue #101: ブラウザのメニューから印刷すると、本文が 40px 幅の列に詰め込まれた(つまみの列を display:none にしていた)。
// 3) Issue #107: 狭い画面(480px 以下)で Edit / View / Attach Files のメニューが右へはみ出した。
// 5) Issue #114: 保存HTMLを単体で開くと、空白の無い長い語が右で切れた。
export default async function viewLayoutSuite({ browser }) {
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
    const path = join(OUT, "viewLayout-" + (opened += 1) + ".html");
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
      const { context, page } = await newPage(1280);
      contexts.push(context);
      await openDoc(page, [{ id: "A", title: "印刷", blocks: [{ id: "h", type: "heading1", text: "見出し" }, P("p", "本文の段落です。ブラウザのメニューから刷ったときの見た目。"), { id: "b", type: "bullet", text: "箇条書き" }] }]);
      await page.emulateMedia({ media: "print" });
      await page.waitForTimeout(200);
      const print = await page.evaluate(() => ({
        widths: [...document.querySelectorAll("#blocks .block .block-content")].map((node) => Math.round(node.getBoundingClientRect().width)),
        chartPane: getComputedStyle(document.querySelector("#chart-pane")).display,
        headingPath: getComputedStyle(document.querySelector("#heading-path")).display,
      }));
      await page.emulateMedia({ media: "screen" });
      result.browserPrintKeepsBodyWidth = print.widths.length === 3 && print.widths.every((width) => width > 400)
        && print.chartPane === "none" && print.headingPath === "none";
      result.browserPrintEvidence = JSON.stringify(print);
    }

    {
      const { context, page } = await newPage(375, 800);
      contexts.push(context);
      const overflow = {};
      for (const name of ["file", "edit", "view", "files"]) {
        await page.click("#menu-" + name + "-button");
        await page.waitForTimeout(120);
        overflow[name] = await page.evaluate((menu) => {
          const box = document.querySelector("#menu-" + menu + "-panel").getBoundingClientRect();
          return { left: Math.round(box.left), right: Math.round(box.right), width: document.documentElement.clientWidth };
        }, name);
        await page.keyboard.press("Escape");
      }
      result.narrowMenusStayInView = Object.values(overflow).every((box) => box.left >= 0 && box.right <= box.width);
      result.narrowMenusEvidence = JSON.stringify(overflow);
    }

    {
      const { context, page } = await newPage(1280);
      contexts.push(context);
      const long = "Title_" + "x".repeat(120);
      await openDoc(page, [{ id: "L", title: long, blocks: [{ id: "h", type: "heading2", text: "Heading_" + "y".repeat(120) }, P("p", "ab".repeat(64) + "cd".repeat(64))] }]);
      const download = page.waitForEvent("download");
      await page.keyboard.press("Control+s");
      const path = join(DOWNLOADS, "viewLayout-long.html");
      await (await download).saveAs(path);
      const view = await context.newPage();
      await view.setViewportSize({ width: 390, height: 800 });
      await view.goto("file:///" + path.replaceAll("\\", "/"));
      await view.waitForTimeout(300);
      const edges = await view.evaluate(() => [...document.querySelectorAll("h1, h2, h3, h4, p")].filter((node) => node.textContent.length > 100)
        .map((node) => ({ tag: node.tagName, right: Math.round(node.getBoundingClientRect().right), scroll: node.scrollWidth, client: node.clientWidth, width: document.documentElement.clientWidth })));
      await view.close();
      result.savedHtmlWrapsLongWords = edges.length >= 3 && edges.every((edge) => edge.scroll <= edge.client + 1 && edge.right <= edge.width + 1);
      result.savedHtmlLongWordEvidence = JSON.stringify(edges);
    }
    result.visualFixNoPageErrors = pageErrors.length === 0;
    if (pageErrors.length) result.visualFixPageErrors = pageErrors.join(" | ");
  } finally {
    for (const context of contexts) await context.close();
  }
  return result;
}

