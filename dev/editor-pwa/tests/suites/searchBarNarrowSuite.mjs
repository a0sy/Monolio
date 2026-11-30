// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { OUT, PORT, openMenu } from "../lib.mjs";

// ---- 360px の画面で検索バーが収まる ----
// 2) 360px の画面で検索バー(Ctrl+H)の閉じる(×)・すべて置換が画面の外へはみ出していた。
export default async function searchBarNarrowSuite({ context }) {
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
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    await fresh.setViewportSize({ width: 360, height: 800 });
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");
    await fresh.locator("#blocks .block-content").first().click();
    await fresh.keyboard.press("Control+h");
    await fresh.waitForTimeout(200);
    const narrow = await fresh.evaluate(() => {
      const bar = document.querySelector("#search-bar");
      const outside = [bar, ...bar.querySelectorAll("*")].filter((el) => {
        const box = el.getBoundingClientRect();
        return box.width > 0 && (box.left < -0.5 || box.right > innerWidth + 0.5);
      }).map((el) => (el.id || String(el.className?.baseVal ?? el.className)) + ":" + Math.round(el.getBoundingClientRect().right));
      const close = document.querySelector("#search-close").getBoundingClientRect();
      const hit = document.elementFromPoint(close.left + close.width / 2, close.top + close.height / 2);
      return {
        open: !bar.hidden && !document.querySelector("#search-replace-row").hidden,
        outside,
        closeClickable: !!hit?.closest("#search-close"),
        pageScroll: document.documentElement.scrollWidth - innerWidth,
        mainScroll: document.querySelector("main.main").scrollWidth - innerWidth,
      };
    });
    result.searchBarFitsAt360 = narrow.open && narrow.outside.length === 0 && narrow.closeClickable
      && narrow.pageScroll <= 0 && narrow.mainScroll <= 0;
    result.searchBarEvidence = narrow;
  } finally {
    await fresh.close();
  }
  return result;
}

