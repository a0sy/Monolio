// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { OUT, PORT, openMenu } from "../lib.mjs";

// ---- 目次ブロックが見出しの打ち替えに追随する・見出しのコードと数式 ----
// 1) エディタの目次ブロックは描き直し(render)のときにしか作られず、見出しを打ち替えても古い文字のまま、
//    "## " で作った見出しは "Untitled heading" のままだった。見出しの `コード`・$$数式$$ も素の印のまま出ていた
//    (保存HTMLの目次は renderInlineMarkdown で描く。P7)。
export default async function tocFollowSuite({ context }) {
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  await fresh.setViewportSize({ width: 1200, height: 800 });
  const result = {};
  const open = async (literal, name, expectedBlocks) => {
    const path = join(OUT, name);
    await writeFile(path, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    await fresh.waitForFunction((count) => document.querySelectorAll("#blocks .block").length === count, expectedBlocks, { timeout: 5000 }).catch(() => {});
    await fresh.waitForTimeout(250);
  };
  const save = async (name) => {
    const download = fresh.waitForEvent("download");
    await fresh.keyboard.press("Control+s");
    const path = join(OUT, name);
    await (await download).saveAs(path);
    return path;
  };
  const tocTexts = () => fresh.evaluate(() => [...document.querySelectorAll('#blocks .block[data-id="toc"] .toc > a')].map((item) => item.textContent));
  const savedTocTexts = async (path) => fresh.evaluate((text) => [...new DOMParser().parseFromString(text, "text/html")
    .querySelectorAll("main nav.toc a")].map((a) => a.textContent), await readFile(path, "utf8"));
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    await open({ title: "T", fonts: [], attachments: [], pages: [{ id: "TOC1", title: "目次", blocks: [
      { id: "toc", type: "toc", text: "" },
      { id: "h2", type: "heading2", text: "概要" },
      { id: "p", type: "paragraph", text: "body" },
    ] }] }, "low-fix-toc.html", 3);
    await fresh.locator('#blocks .block-content[data-id="h2"]').click();
    await fresh.keyboard.press("End");
    await fresh.keyboard.type("と目的");
    await fresh.waitForTimeout(150);
    const whileTyping = await tocTexts();
    await fresh.keyboard.type("X");
    const headingText = await fresh.locator('#blocks .block-content[data-id="h2"]').textContent();
    await fresh.keyboard.press("Backspace");
    await fresh.locator('#blocks .block-content[data-id="p"]').click();
    await fresh.waitForTimeout(200);
    const afterLeave = await tocTexts();
    result.tocFollowsHeadingEdit = whileTyping.join("|") === "概要と目的" && afterLeave.join("|") === "概要と目的"
      && headingText === "概要と目的X";
    await fresh.keyboard.press("End");
    await fresh.keyboard.press("Enter");
    await fresh.keyboard.type("## 新しい見出し");
    await fresh.locator('#blocks .block-content[data-id="p"]').click();
    await fresh.waitForTimeout(200);
    const afterNewHeading = await tocTexts();
    result.tocFollowsNewHeading = afterNewHeading.join("|") === "概要と目的|新しい見出し";
    const savedToc = await savedTocTexts(await save("low-fix-toc-saved.html"));
    result.tocMatchesSavedAfterEdit = savedToc.join("|") === afterNewHeading.join("|");

    await open({ title: "T", fonts: [], attachments: [], pages: [{ id: "TOC2", title: "目次2", blocks: [
      { id: "toc", type: "toc", text: "" },
      { id: "h1", type: "heading1", text: "Use `foo` and $$x^2$$ end" },
      { id: "p", type: "paragraph", text: "body" },
    ] }] }, "low-fix-toc-inline.html", 3);
    const gapProbe = (root) => {
      const link = root.querySelector("nav.toc a");
      const code = link?.querySelector("code.inline-code");
      const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
      const first = walker.nextNode();
      if (!code || !first) return null;
      const range = document.createRange();
      range.setStart(first, 0);
      range.setEnd(first, 3);
      return {
        gap: code.getBoundingClientRect().left - range.getBoundingClientRect().right,
        math: !!link.querySelector(".inline-math math"),
        code: code.textContent,
        text: link.textContent,
      };
    };
    const editorInline = await fresh.evaluate(`(${gapProbe})(document.querySelector('#blocks .block[data-id="toc"]'))`);
    const inlineSaved = await save("low-fix-toc-inline-saved.html");
    const viewer = await context.newPage();
    try {
      await viewer.goto(pathToFileURL(inlineSaved).href, { waitUntil: "load" });
      await viewer.waitForTimeout(200);
      const savedInline = await viewer.evaluate(`(${gapProbe})(document.querySelector("main nav.toc"))`);
      result.tocRendersInlineCodeAndMath = !!editorInline && editorInline.code === "foo" && editorInline.math
        && !editorInline.text.includes("`") && !editorInline.text.includes("$$")
        && !!savedInline && editorInline.text === savedInline.text;
      result.tocKeepsSpaceBeforeInlineCode = !!editorInline && editorInline.gap > 1 && !!savedInline && savedInline.gap > 1;
      result.tocInlineEvidence = { editorInline, savedInline };
    } finally {
      await viewer.close();
    }
  } finally {
    await fresh.close();
  }
  return result;
}

