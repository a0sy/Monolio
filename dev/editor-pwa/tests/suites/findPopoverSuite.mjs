// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { OUT, PORT, openMenu } from "../lib.mjs";

// ---- 全画面の Ctrl+F・開いたままのパレットとメニューの重なり ----
// 1) Issue #102: 表の全画面で Ctrl+F を押すと見えない検索欄が開き、打った文字が表のセルに入った。
// 3) Issue #106: 文字色のパレットを開いたまま Ctrl+F、File メニューを開いたまま Ctrl+K で、前のものが開いたまま重なった。
export default async function findPopoverSuite({ browser }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await context.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined, configurable: true });
  });
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  const pageErrors = [];
  fresh.on("pageerror", (error) => pageErrors.push(error.message));
  const result = {};
  let opened = 0;
  const openHtml = async (html, title) => {
    const path = join(OUT, "findPopover-" + (opened += 1) + ".html");
    await writeFile(path, html, "utf8");
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    if (title) await fresh.waitForFunction((name) => document.querySelector("#doc-title")?.textContent === name, title, { timeout: 5000 }).catch(() => {});
    await fresh.waitForTimeout(400);
  };
  const openPages = async (pages) => openHtml(await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), { pages, fonts: [], attachments: [] }), pages[0].title);
  const P = (id, text, extra = {}) => ({ id, type: "paragraph", text, ...extra });
  const cells = (rows) => rows.map((line) => line.map((text) => (typeof text === "object" ? { colSpan: 1, rowSpan: 1, ...text } : { text, colSpan: 1, rowSpan: 1 })));
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    // 1) #102 全画面で Ctrl+F
    await openPages([{ id: "P1", title: "Focus find", blocks: [{ id: "t", type: "table", rows: cells([["部品1", "x"], ["部品2", "y"]]) }] }]);
    await fresh.locator('#blocks .block[data-id="t"] [data-row="0"][data-cell="0"]').click();
    await fresh.locator('#table-toolbar [data-tool="focus"]').click();
    await fresh.waitForTimeout(250);
    const focusedBefore = await fresh.evaluate(() => document.body.classList.contains("table-focus"));
    await fresh.keyboard.press("Control+f");
    await fresh.waitForTimeout(250);
    await fresh.keyboard.type("ねじ");
    await fresh.waitForTimeout(200);
    const find = await fresh.evaluate(() => ({
      focus: document.body.classList.contains("table-focus"),
      visible: Boolean(document.querySelector("#search-bar")?.offsetParent),
      value: document.querySelector("#search-input")?.value,
      cell: document.querySelector('#blocks .block[data-id="t"] [data-row="0"][data-cell="0"]')?.textContent,
    }));
    await fresh.keyboard.press("Escape");
    // 全画面が残っていたら閉じる(全画面では上のメニューが隠れていて、次の文書を開けない)。
    if (await fresh.locator(".table-focus-bar .table-focus-close").count()) await fresh.locator(".table-focus-bar .table-focus-close").click();
    await fresh.waitForTimeout(150);
    result.focusFindOpensVisibleSearch = focusedBefore && !find.focus && find.visible && find.value === "ねじ" && find.cell === "部品1";
    result.focusFindEvidence = JSON.stringify({ focusedBefore, ...find });

    // 3) #106 開いたままのパレット・メニュー
    await openPages([{ id: "P1", title: "Popovers", blocks: [P("a", "本文の段落")] }]);
    await fresh.locator('#blocks .block-content[data-id="a"]').click();
    await fresh.locator("#format-color-trigger").click();
    await fresh.waitForTimeout(150);
    const colorOpen = await fresh.evaluate(() => !document.querySelector("#format-color-menu").hidden);
    await fresh.keyboard.press("Control+f");
    await fresh.waitForTimeout(250);
    const colorAfterFind = await fresh.evaluate(() => !document.querySelector("#format-color-menu").hidden);
    await fresh.keyboard.press("Escape");
    await fresh.locator('#blocks .block-content[data-id="a"]').click();
    await fresh.locator("#menu-file-button").click();
    await fresh.waitForTimeout(150);
    const fileOpen = await fresh.evaluate(() => [...document.querySelectorAll("#menubar .menu-panel, .menu-panel")].some((panel) => !panel.hidden));
    await fresh.keyboard.press("Control+k");
    await fresh.waitForTimeout(250);
    const fileAfterPalette = await fresh.evaluate(() => [...document.querySelectorAll("#menubar .menu-panel, .menu-panel")].some((panel) => !panel.hidden));
    await fresh.keyboard.press("Escape");
    result.popoversCloseWhenFindOrPaletteOpens = colorOpen && !colorAfterFind && fileOpen && !fileAfterPalette;
    result.popoversEvidence = JSON.stringify({ colorOpen, colorAfterFind, fileOpen, fileAfterPalette });
    result.miscFixNoPageErrors = pageErrors.length === 0;
    if (pageErrors.length) result.miscFixPageErrors = pageErrors.join(" | ");
  } finally {
    await context.close();
  }
  return result;
}

