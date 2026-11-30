// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { OUT, PORT, openMenu } from "../lib.mjs";

// ---- ページ全体の選択(Ctrl+A 2回)のあとの日本語入力 ----
// 3) Issue #88: Ctrl+A を2回(ページ全体の選択)のあと日本語を入力すると、題名が置き換わり Undo でも戻らなかった。
//    いまは選択の直前にいたブロックへ戻ってから入力する。
export default async function pageSelectImeSuite({ browser }) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 860 } });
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
    const path = join(OUT, "pageSelectIme-" + (opened += 1) + ".html");
    await writeFile(path, html, "utf8");
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    await fresh.waitForFunction((name) => document.querySelector("#doc-title")?.textContent === name, title, { timeout: 5000 }).catch(() => {});
    await fresh.waitForTimeout(400);
  };
  const openDoc = async (literal) => openHtml(await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), literal.pages[0].title);
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    // ---- 3) #88 Ctrl+A 2回のあとの日本語入力 ----
    const cdp = await context.newCDPSession(fresh);
    const compose = async (text) => {
      await cdp.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
      await fresh.waitForTimeout(50);
    };
    const imeKey = async (key, style) => {
      const event = { windowsVirtualKeyCode: 229, nativeVirtualKeyCode: 229, key: style === "mac" ? key : "Process", code: key };
      await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...event });
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
      await fresh.waitForTimeout(80);
    };
    const imeResults = {};
    for (const style of ["win", "mac"]) {
      for (const firstKey of [false, true]) {
        await openDoc({ pages: [{ id: "P1", title: "My Title", blocks: [{ id: "a", type: "paragraph", text: "alpha" }, { id: "z", type: "paragraph", text: "omega" }] }], fonts: [], attachments: [] });
        await fresh.locator('#blocks .block-content[data-id="a"]').click();
        await fresh.keyboard.press("Control+a");
        await fresh.keyboard.press("Control+a");
        await fresh.waitForTimeout(150);
        const pageSelected = await fresh.evaluate(() => window.__lastSelectAllMode);
        // 実際の IME は変換の前に keyCode 229 のキーが来る(firstKey)。来ない並び(CDP の変換だけ)も確かめる。
        if (firstKey) await imeKey("n", style);
        for (const text of ["に", "にほ", "にほん", "日本"]) await compose(text);
        await imeKey("Enter", style);
        await cdp.send("Input.insertText", { text: "日本" });
        await fresh.waitForTimeout(150);
        imeResults[style + (firstKey ? "+key" : "")] = {
          pageSelected,
          title: await fresh.locator("#doc-title").textContent(),
          a: await fresh.locator('#blocks .block-content[data-id="a"]').textContent(),
          z: await fresh.locator('#blocks .block-content[data-id="z"]').textContent(),
        };
      }
    }
    result.pageSelectImeKeepsTitle = Object.values(imeResults).every((r) => r.pageSelected === "page" && r.title === "My Title" && r.z === "omega");
    result.pageSelectImeTypesWhereCaretWas = Object.values(imeResults).every((r) => r.a === "alpha日本");
    result.pageSelectImeEvidence = JSON.stringify(imeResults);
    result.pageSelectImeNoPageErrors = pageErrors.length === 0;
    if (pageErrors.length) result.pageSelectImePageErrors = pageErrors.join(" | ");
  } finally {
    await context.close();
  }
  return result;
}

