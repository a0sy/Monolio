// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { OUT, PORT, openMenu } from "../lib.mjs";

// ---- 別ページの見出しへのリンクで開く・本文の無いページ ----
// 3) 複数ページの保存HTMLを 2ページ目の見出しへの #リンク(…#block-h2)で開くと、1ページ目が出て見出しが見えなかった。
// 4) blocks: [] のページ(手書き・古いファイル)は、打てるブロックが無く編集できなかった。
export default async function pageOpenSuite({ context }) {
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
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    await open({ title: "A", fonts: [], attachments: [], pages: [
      { id: "P1", title: "A", blocks: [
        { id: "a1", type: "paragraph", text: "one" },
        { id: "l2", type: "page", text: "", pageId: "P2" },
        { id: "l3", type: "page", text: "", pageId: "P3" },
      ] },
      { id: "P2", title: "B", blocks: [
        ...Array.from({ length: 30 }, (_, index) => ({ id: "b" + index, type: "paragraph", text: "two " + index })),
        { id: "h2", type: "heading1", text: "見出しB" },
      ] },
      { id: "P3", title: "C", blocks: [] },
    ] }, "low-fix-pages.html", 3);
    const pagesSaved = await save("low-fix-pages-saved.html");
    const deep = await context.newPage();
    try {
      await deep.setViewportSize({ width: 1200, height: 700 });
      await deep.goto(pathToFileURL(pagesSaved).href + "#block-h2", { waitUntil: "load" });
      await deep.waitForTimeout(300);
      const state = await deep.evaluate(() => {
        const heading = document.querySelector("#block-h2");
        const box = heading?.getBoundingClientRect();
        return {
          current: document.querySelector("section.doc-page.is-current")?.id || "",
          inView: !!box && box.height > 0 && box.top >= 0 && box.bottom <= innerHeight,
          scrollY: Math.round(scrollY),
        };
      });
      result.deepLinkOpensOwningPage = state.current === "page-P2" && state.inView;
      result.deepLinkEvidence = state;
    } finally {
      await deep.close();
    }
    await fresh.locator('#page-tree .doc-page-tree-item[data-page-id="P3"]').click();
    await fresh.waitForTimeout(300);
    const emptyPageBlocks = await fresh.locator("#blocks .block-content[contenteditable='true']").count();
    // 打てるブロックが無いと click が待ちきりになるので、あるときだけ打つ(無ければ下の判定が false になる)。
    if (emptyPageBlocks) {
      await fresh.locator("#blocks .block-content").first().click();
      await fresh.keyboard.type("typed");
      await fresh.waitForTimeout(100);
    }
    const typed = await fresh.evaluate(() => [...document.querySelectorAll("#blocks .block-content")].map((el) => el.textContent).join("|"));
    result.emptyPageGetsEditableParagraph = emptyPageBlocks === 1 && typed === "typed";
    result.emptyPageEvidence = { emptyPageBlocks, typed };
  } finally {
    await fresh.close();
  }
  return result;
}

