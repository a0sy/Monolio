// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { PORT, waitUntil } from "../lib.mjs";

// ---- 保存の状態の表示と、未保存の控え(落ちたときの復旧) ----
// 以前は、保存していない内容はメモリの中だけにあり、ブラウザ・アプリが落ちると消えた。「変更あり」「保存済み」も画面に出なかった。
// みんなで使う文脈では控えを切ってある(test.mjs)ので、ここは自分の文脈で確かめる。
export default async function draftRecoverySuite({ browser }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  await context.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined, configurable: true });
  });
  const result = {};
  const pageErrors = [];
  const URL = `http://127.0.0.1:${PORT}/`;
  const open = async () => {
    const page = await context.newPage();
    page.on("dialog", (dialog) => dialog.accept());
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.goto(URL);
    await page.waitForSelector("#blocks .block-content");
    return page;
  };
  const state = (page) => page.evaluate(async () => {
    const fileState = document.querySelector("#file-state");
    const toggle = document.querySelector("#draft-toggle");
    const notice = document.querySelector("#notice");
    return {
      title: document.title,
      fileState: fileState.hidden ? null : fileState.innerText.trim(),
      state: fileState.dataset.state,
      badge: toggle.hidden ? null : toggle.textContent,
      notice: notice.hidden ? null : notice.textContent,
      drafts: (await window.DraftStore.list()).map((row) => ({ id: row.id, title: row.title })),
      text: document.querySelector("#blocks").innerText,
    };
  });
  const type = async (page, text) => {
    await page.locator("#blocks .block-content").last().click();
    await page.keyboard.press("End");
    await page.keyboard.type(text);
  };
  // 控えの数が count になるまで待つ(上限 8 秒)。数えるのは非同期(IndexedDB)なので、waitUntil(中の関数は同期で答える)ではなく、ここで繰り返し聞く。
  const draftCount = async (page, count) => {
    for (let tries = 0; tries < 40; tries += 1) {
      if ((await page.evaluate(async () => (await window.DraftStore.list()).length)) === count) return true;
      await page.waitForTimeout(200);
    }
    return false;
  };
  try {
    const first = await open();
    const clean = await state(first);
    await type(first, " 控えA");
    const dirty = await state(first);
    result.fileStateShowsUnsaved = clean.fileState === null && clean.title === "Monolio" && clean.badge === null
      && dirty.fileState === "未保存の変更あり" && dirty.state === "dirty" && dirty.title.startsWith("● ") && dirty.title.endsWith("— Monolio");

    result.draftWrittenWhileDirty = await draftCount(first, 1);

    const second = await open();
    await second.waitForTimeout(400);
    const whileAlive = await state(second);
    result.draftOfLiveTabNotOffered = whileAlive.drafts.length === 1 && whileAlive.badge === null && whileAlive.notice === null;
    await second.close();

    await first.close({ runBeforeUnload: false });
    const third = await open();
    await waitUntil(third, "未保存の控えのボタンが出る", () => !document.querySelector("#draft-toggle").hidden, null, { soft: true });
    const offered = await state(third);
    result.draftOfferedAfterClose = offered.badge === "未保存の控え 1" && /未保存の控え/.test(offered.notice || "") && !offered.text.includes("控えA");

    await third.locator("#draft-toggle").click();
    const listed = await third.locator("#draft-popover .draft-item").count();
    await third.locator("#draft-popover .draft-restore").first().click();
    await waitUntil(third, "控えが戻る", () => document.querySelector("#blocks").innerText.includes("控えA"), null, { soft: true });
    await waitUntil(third, "ボタンが消える", () => document.querySelector("#draft-toggle").hidden, null, { soft: true });
    const restored = await state(third);
    result.draftRestores = listed === 1 && restored.text.includes("控えA") && restored.state === "dirty" && restored.badge === null
      && restored.drafts.length === 1 && restored.drafts[0].id !== offered.drafts[0].id;

    const download = third.waitForEvent("download");
    await third.keyboard.press("Control+s");
    await download;
    await waitUntil(third, "保存しましたが出る", () => document.querySelector("#file-state").dataset.state === "flash", null, { soft: true });
    const saved = await state(third);
    result.savedIsShownAndDraftRemoved = saved.fileState === "保存しました" && !saved.title.startsWith("●") && (await draftCount(third, 0));

    await type(third, " 控えB");
    const beforeNew = await draftCount(third, 1);
    await third.evaluate(() => document.querySelector("#menu-new-document").click());
    result.draftRemovedWhenDiscarded = beforeNew && (await draftCount(third, 0)) && (await state(third)).fileState === null;

    await type(third, " 控えC");
    await draftCount(third, 1);
    await third.close({ runBeforeUnload: false });
    const fourth = await open();
    await waitUntil(fourth, "未保存の控えのボタンが出る", () => !document.querySelector("#draft-toggle").hidden, null, { soft: true });
    await fourth.locator("#draft-toggle").click();
    await fourth.locator("#draft-popover .draft-discard").first().click();
    result.draftDiscardFromList = (await draftCount(fourth, 0))
      && (await waitUntil(fourth, "ボタンが消える", () => document.querySelector("#draft-toggle").hidden, null, { soft: true }));

    // 9) 切ってあるとき(自動テストのみんなの文脈)は、控えを作らない。作る間隔(2 秒)より長く待って、無いことを見る。
    await fourth.evaluate(() => localStorage.setItem("monolio-draft-recovery", "off"));
    await fourth.reload();
    await fourth.waitForSelector("#blocks .block-content");
    await type(fourth, " 控えD");
    await fourth.waitForTimeout(2600);
    const off = await state(fourth);
    result.draftOffSwitch = off.drafts.length === 0 && off.fileState === "未保存の変更あり";
    await fourth.evaluate(() => localStorage.removeItem("monolio-draft-recovery"));

    result.draftRecoveryNoPageErrors = pageErrors.length === 0;
    result.draftRecoveryEvidence = { clean, dirty, whileAlive, offered: { ...offered, text: undefined }, saved: { ...saved, text: undefined }, pageErrors };
  } finally {
    await context.close();
  }
  return result;
}
