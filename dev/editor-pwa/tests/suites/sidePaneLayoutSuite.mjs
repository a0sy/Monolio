// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { PORT, nextFrames, openMenu, waitUntil } from "../lib.mjs";

// ---- 右のパネル(提案・文書チェック)の置き方 ----
// 以前は、画面の幅が 1100px 未満だとパネルを本文の右に重ねていて、本文の右 292px が隠れた(800・900・1000px で実測)。
export default async function sidePaneLayoutSuite({ browser }) {
  const result = {};
  const evidence = {};
  const pageErrors = [];
  const measure = (page) => page.evaluate(() => {
    const pane = document.querySelector(".suggest-pane:not([hidden])");
    const paneBox = pane ? pane.getBoundingClientRect() : null;
    let covered = 0;
    let hiddenWidth = 0;
    for (const content of document.querySelectorAll("#blocks .block-content")) {
      const box = content.getBoundingClientRect();
      if (!paneBox || box.bottom <= 0 || box.top >= innerHeight || !box.width) continue;
      const overlapX = Math.min(box.right, paneBox.right) - Math.max(box.left, paneBox.left);
      const overlapY = Math.min(box.bottom, paneBox.bottom) - Math.max(box.top, paneBox.top);
      if (overlapX > 1 && overlapY > 1 && paneBox.left > 0) {
        covered += 1;
        hiddenWidth = Math.max(hiddenWidth, Math.round(overlapX));
      }
    }
    const toolbar = document.querySelector("#table-toolbar");
    const toolbarBox = toolbar && !toolbar.hidden ? toolbar.getBoundingClientRect() : null;
    return {
      width: innerWidth,
      below: document.documentElement.classList.contains("side-pane-below"),
      reserved: Boolean(document.querySelector(".app.suggest-pane-reserved, .app.check-pane-reserved")),
      pane: paneBox ? { left: Math.round(paneBox.left), top: Math.round(paneBox.top), right: Math.round(paneBox.right), bottom: Math.round(paneBox.bottom) } : null,
      covered,
      hiddenWidth,
      toolbar: toolbarBox ? { right: Math.round(toolbarBox.right), bottom: Math.round(toolbarBox.bottom) } : null,
      pageScrollWidth: document.documentElement.scrollWidth,
    };
  });
  const openSample = async (width) => {
    const context = await browser.newContext({ viewport: { width, height: 760 } });
    const page = await context.newPage();
    page.on("dialog", (dialog) => dialog.accept());
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.goto(`http://127.0.0.1:${PORT}/`);
    await page.waitForSelector("#blocks .block-content");
    await openMenu(page, "help");
    await page.locator("#menu-open-sample").click();
    await waitUntil(page, "提案のパネルが出る", () => Boolean(document.querySelector("#suggest-pane:not([hidden])")));
    await nextFrames(page);
    return { context, page };
  };
  const lastBlockReachable = (page) => page.evaluate(async () => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const last = [...document.querySelectorAll("#blocks .block-content")].at(-1).getBoundingClientRect();
    const pane = document.querySelector(".suggest-pane:not([hidden])").getBoundingClientRect();
    return last.bottom <= pane.top + 1;
  });
  try {
    for (const width of [800, 1000]) {
      const { context, page } = await openSample(width);
      try {
        const top = await measure(page);
        const reachable = await lastBlockReachable(page);
        await page.evaluate(() => window.scrollTo(0, 0));
        const cell = page.locator("#blocks .block.type-table td").first();
        await cell.scrollIntoViewIfNeeded();
        await cell.click();
        await waitUntil(page, "表の道具の帯が出る", () => !document.querySelector("#table-toolbar").hidden, null, { soft: true });
        const inTable = await measure(page);
        await page.locator("#suggest-pane .sg-pane-close").click();
        await nextFrames(page);
        const closed = await measure(page);
        evidence["w" + width] = { top, reachable, inTable, closed };
        result["sidePaneBelowAt" + width] = top.below && !top.reserved && top.pane.left === 0 && top.pane.right === width
          && top.pane.top >= 760 * 0.4 && top.pane.bottom === 760 && top.covered === 0 && top.hiddenWidth === 0
          && top.pageScrollWidth === width && reachable
          && Boolean(inTable.toolbar) && inTable.toolbar.bottom <= inTable.pane.top + 1
          && !closed.below && closed.pane === null;
      } finally {
        await context.close();
      }
    }

    {
      const { context, page } = await openSample(1280);
      try {
        const wide = await measure(page);
        const cell = page.locator("#blocks .block.type-table td").first();
        await cell.scrollIntoViewIfNeeded();
        await cell.click();
        await waitUntil(page, "表の道具の帯が出る", () => !document.querySelector("#table-toolbar").hidden, null, { soft: true });
        const inTable = await measure(page);
        await page.setViewportSize({ width: 900, height: 760 });
        await nextFrames(page);
        const narrowed = await measure(page);
        await page.setViewportSize({ width: 1280, height: 760 });
        await nextFrames(page);
        const widened = await measure(page);
        await page.setViewportSize({ width: 900, height: 760 });
        await openMenu(page, "file");
        await page.locator("#menu-check-document").click();
        await waitUntil(page, "文書チェックのパネルが出る", () => Boolean(document.querySelector("#check-pane:not([hidden])")), null, { soft: true });
        await nextFrames(page);
        const check = await page.evaluate(() => {
          const pane = document.querySelector("#check-pane:not([hidden])")?.getBoundingClientRect();
          return { below: document.documentElement.classList.contains("side-pane-below"), left: pane ? Math.round(pane.left) : null, bottom: pane ? Math.round(pane.bottom) : null };
        });
        evidence.w1280 = { wide, inTable, narrowed, widened, check };
        result.sidePaneBesideAtWide = !wide.below && wide.reserved && wide.pane.left >= 1280 - 330 && wide.covered === 0
          && Boolean(inTable.toolbar) && inTable.toolbar.right <= inTable.pane.left + 1;
        result.sidePaneFollowsResize = narrowed.below && !narrowed.reserved && narrowed.pane.left === 0 && narrowed.covered === 0
          && !widened.below && widened.reserved && widened.pane.left >= 1280 - 330;
        result.checkPaneBelowWhenNarrow = check.below && check.left === 0 && check.bottom === 760;
      } finally {
        await context.close();
      }
    }
    result.sidePaneLayoutNoPageErrors = pageErrors.length === 0;
    result.sidePaneLayoutEvidence = JSON.stringify({ ...evidence, pageErrors });
  } catch (error) {
    result.sidePaneLayoutEvidence = JSON.stringify({ ...evidence, pageErrors });
    throw error;
  }
  return result;
}
