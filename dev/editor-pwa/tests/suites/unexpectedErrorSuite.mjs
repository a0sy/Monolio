// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { PORT, waitUntil } from "../lib.mjs";

// ---- 思いがけない誤りの知らせ(v338) ----
// 以前は、処理の途中で例外が出ても利用者には何も出ず、画面と文書の中身がずれたまま編集が続くことがあった。
// 控えを確かめるので、控えを切っていない自分の文脈で流す。
export default async function unexpectedErrorSuite({ browser }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined, configurable: true });
  });
  const result = {};
  const pageErrors = [];
  const notice = (page) => page.evaluate(() => {
    const el = document.querySelector("#notice");
    return el.hidden ? null : el.textContent;
  });
  const hideNotice = (page) => page.evaluate(() => document.querySelector("#notice").click());
  const draftCount = (page) => page.evaluate(async () => (await window.DraftStore.list()).length);
  const open = async () => {
    const page = await context.newPage();
    page.on("dialog", (dialog) => dialog.accept());
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.goto(`http://127.0.0.1:${PORT}/`);
    await page.waitForSelector("#blocks .block-content");
    return page;
  };
  try {
    const page = await open();

    await page.evaluate(() => {
      setTimeout(() => { throw new Error("テストの誤りA"); }, 0);
      setTimeout(() => { throw new Error("テストの誤りB"); }, 200);
    });
    await waitUntil(page, "知らせが出る", () => !document.querySelector("#notice").hidden, null, { soft: true });
    await page.waitForTimeout(4500);
    const cleanNotice = await notice(page);
    result.unexpectedErrorShowsNotice = /思いがけない誤り/.test(cleanNotice || "") && (cleanNotice || "").includes("テストの誤りA")
      && (cleanNotice || "").includes("開き直してください") && !(cleanNotice || "").includes("控え") && pageErrors.some((m) => m.includes("テストの誤りA"));
    const quiet = pageErrors.some((m) => m.includes("テストの誤りB")) && !(cleanNotice || "").includes("テストの誤りB");
    await hideNotice(page);

    await page.evaluate(() => {
      window.dispatchEvent(new ErrorEvent("error", { message: "ResizeObserver loop completed with undelivered notifications." }));
      const abort = new Error("The user aborted a request.");
      abort.name = "AbortError";
      Promise.reject(abort);
    });
    await page.waitForTimeout(300);
    const ignored = await notice(page);
    result.unexpectedErrorQuietAndIgnores = quiet && ignored === null;

    await page.locator("#blocks .block-content").first().click();
    await page.keyboard.type("誤りの前に打った文");
    const draftsBefore = await draftCount(page);
    await page.evaluate(() => { Promise.reject(new Error("テストの誤りC")); });
    await waitUntil(page, "知らせが出る", () => !document.querySelector("#notice").hidden, null, { soft: true });
    let draftsAfter = 0;
    for (let tries = 0; tries < 8 && draftsAfter === 0; tries += 1) {
      await page.waitForTimeout(100);
      draftsAfter = await draftCount(page);
    }
    const dirtyNotice = await notice(page);
    result.unexpectedErrorKeepsDraft = draftsBefore === 0 && draftsAfter === 1
      && /思いがけない誤り/.test(dirtyNotice || "") && (dirtyNotice || "").includes("テストの誤りC") && (dirtyNotice || "").includes("控えに残しました")
      && (dirtyNotice || "").includes("保存してから開き直してください");

    await page.keyboard.type("続き");
    const typedAfter = await page.evaluate(() => document.querySelector("#blocks").innerText.includes("誤りの前に打った文続き"));
    await page.close({ runBeforeUnload: false });
    const again = await open();
    if (await waitUntil(again, "未保存の控えのボタンが出る", () => !document.querySelector("#draft-toggle").hidden, null, { soft: true })) {
      await again.locator("#draft-toggle").click();
      await again.locator("#draft-popover .draft-restore").first().click();
    }
    await waitUntil(again, "控えが戻る", () => document.querySelector("#blocks").innerText.includes("誤りの前に打った文"), null, { soft: true });
    result.unexpectedErrorEditingContinues = typedAfter
      && (await again.evaluate(() => document.querySelector("#blocks").innerText.includes("誤りの前に打った文")));

    result.unexpectedErrorEvidence = JSON.stringify({ cleanNotice, quiet, ignored, draftsBefore, draftsAfter, dirtyNotice, typedAfter, pageErrors });
  } finally {
    await context.close();
  }
  return result;
}
