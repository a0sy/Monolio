// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { PORT } from "../lib.mjs";

// ---- タブ(Issue #356) ----
// ユーザー指示(2026-12-03)「タブで複数の HTML ファイルを開ける機能が欲しい」。外枠(tabs.html)が文書ごとに index.html を iframe で開く。
// 2026-12-03 ユーザー決定: 開くと新しいタブ(空のタブは使い回す)・同じファイルはすでに開いているタブへ切り替える・ほかの窓の帯へ落としたタブは
// 元に戻す(Undo)の履歴ごと移す・窓の外へ出したタブは新しい窓で開く。控え(落ちたときの復旧)を見るので、自分の文脈で確かめる。
export default async function tabsSuite({ browser }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript(() => {
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined, configurable: true });
  });
  const result = {};
  const pageErrors = [];
  const dialogs = [];
  let answer = true;
  const URL = `http://127.0.0.1:${PORT}/tabs.html`;

  const openShell = async (page = null) => {
    const shell = page || await context.newPage();
    shell.on("pageerror", (error) => pageErrors.push(error.message));
    shell.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      if (answer) dialog.accept(); else dialog.dismiss();
    });
    if (!page) await shell.goto(URL);
    await waitForTabs(shell, 1);
    return shell;
  };
  // 外枠の様子: タブの名前・変更ありの印・選んでいるタブ。
  const strip = (shell) => shell.evaluate(() => [...document.querySelectorAll("#tab-list .tab")].map((tab) => ({
    label: tab.querySelector(".tab-title").textContent,
    dirty: !tab.querySelector(".tab-dirty").hidden,
    active: tab.getAttribute("aria-selected") === "true",
    hint: tab.title,
  })));
  const waitForTabs = async (shell, count) => {
    await shell.waitForFunction((n) => {
      const frames = [...document.querySelectorAll("#tab-frames iframe")];
      return frames.length === n && frames.every((frame) => frame.contentDocument?.querySelector("#blocks .block-content") && frame.contentWindow.monolioTab);
    }, count, { timeout: 10000 }).catch(() => {});
  };
  // 今のタブの文書(iframe)。
  const activeFrame = async (shell) => {
    const handle = await shell.$("#tab-frames iframe:not([hidden])");
    return handle?.contentFrame();
  };
  const docHtml = (frame, title, text) => frame.evaluate(({ title, text }) => window.SingleHtmlFormat.buildPortableHtml({
    pages: [{ id: "P", title, blocks: [{ id: "b1", type: "paragraph", text }] }], fonts: [], attachments: [],
  }), { title, text });
  const openThroughInput = (frame, name, html) => frame.evaluate(({ name, html }) => {
    const input = document.querySelector("#open-input");
    const files = new DataTransfer();
    files.items.add(new File([html], name, { type: "text/html" }));
    input.files = files.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, { name, html });
  const typeInto = async (frame, text) => {
    await frame.locator("#blocks .block-content").last().click();
    await frame.page().keyboard.press("End");
    await frame.page().keyboard.type(text);
    await frame.page().waitForTimeout(200);
  };
  const docText = (frame) => frame.evaluate(() => document.querySelector("#blocks").innerText);
  // 移したタブ(same.html)の控えの数が count になるまで待つ(控えの書き込み・消すのは非同期)。
  const sameHtmlDrafts = async (frame, count) => {
    for (let tries = 0; tries < 40; tries += 1) {
      if ((await frame.evaluate(async () => (await window.DraftStore.list()).filter((row) => row.fileName === "same.html").length)) === count) return true;
      await frame.page().waitForTimeout(200);
    }
    return false;
  };

  try {
    const shell = await openShell();
    const first = await activeFrame(shell);
    result.shellOpensOneBlankTab = (await strip(shell)).length === 1 && Boolean(first)
      && (await first.evaluate(() => Boolean(window.monolioTab) && document.title === "Monolio"));

    // 打つと、タブに変更ありの印が付く。窓の題名も今のタブのもの。
    await typeInto(first, "一つ目のタブの文");
    const afterTyping = await strip(shell);
    result.typingMarksTabDirty = afterTyping[0].dirty && (await shell.title()).startsWith("● ");

    // 書いてあるタブで開くと、確かめずに新しいタブで開く(今のタブはそのまま)。
    const htmlA = await docHtml(first, "文書A", "Aの本文");
    await openThroughInput(first, "a.html", htmlA);
    await waitForTabs(shell, 2);
    const second = await activeFrame(shell);
    const twoTabs = await strip(shell);
    result.openWhileWrittenOpensNewTab = twoTabs.length === 2 && twoTabs[1].active && twoTabs[1].label === "a.html" && !twoTabs[1].dirty
      && (await docText(second)).includes("Aの本文") && (await docText(first)).includes("一つ目のタブの文") && dialogs.length === 0;

    // 新しいタブ(+)は空。空のタブで開くと、タブを増やさずにそこで開く。
    await shell.click("#tab-new");
    await waitForTabs(shell, 3);
    const third = await activeFrame(shell);
    const htmlB = await docHtml(third, "文書B", "Bの本文");
    await openThroughInput(third, "b.html", htmlB);
    await shell.waitForFunction(() => document.querySelectorAll("#tab-list .tab")[2]?.textContent.includes("b.html"), null, { timeout: 5000 }).catch(() => {});
    const reused = await strip(shell);
    result.openInBlankTabReusesIt = reused.length === 3 && reused[2].label === "b.html" && (await docText(third)).includes("Bの本文");
    // 長い名前は帯で「…」に切れるので、カーソルを置いたときに全部の名前が見えるようにする(2026-12-03 ユーザー指示)。
    result.tabHoverShowsFullName = reused[2].hint === "b.html" && twoTabs[1].hint === "a.html";
    // 選んでいないタブの × は隠す(2026-12-03 ユーザー指示)。
    result.closeHiddenOnUnselectedTabs = await shell.evaluate(() => [...document.querySelectorAll("#tab-list .tab")].every((tab) =>
      getComputedStyle(tab.querySelector(".tab-close")).visibility === (tab.getAttribute("aria-selected") === "true" ? "visible" : "hidden")));
    // × の場所で選んでいないタブを押しても、タブを選ぶだけで閉じない(押した瞬間に × が出ても、離したときに閉じない)。
    {
      const box = await shell.evaluate(() => {
        const rect = document.querySelectorAll("#tab-list .tab")[0].querySelector(".tab-close").getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      });
      await shell.mouse.move(box.x, box.y);
      const hiddenOnHover = await shell.evaluate(() => getComputedStyle(document.querySelectorAll("#tab-list .tab")[0].querySelector(".tab-close")).visibility === "hidden");
      await shell.mouse.down();
      await shell.mouse.up();
      await shell.waitForTimeout(300);
      const afterClick = await strip(shell);
      result.closeSpotSelectsUnselectedTab = hiddenOnHover && afterClick.length === 3 && afterClick[0].active;
      await shell.locator("#tab-list .tab").nth(2).locator(".tab-title").click();
    }

    // Ctrl+Tab(文書の中で押しても)で次のタブ、Ctrl+Shift+Tab で前のタブ。
    await third.locator("#blocks .block-content").first().click();
    await shell.keyboard.press("Control+Tab");
    const wrapped = (await strip(shell)).findIndex((tab) => tab.active);
    await shell.keyboard.press("Control+Shift+Tab");
    const back = (await strip(shell)).findIndex((tab) => tab.active);
    result.ctrlTabCyclesTabs = wrapped === 0 && back === 2;

    // 同じファイル(同じファイルの手がかり)は、すでに開いているタブへ切り替える。手がかりは OPFS のファイルで作る。
    const handleOpened = await third.evaluate(async (html) => {
      const root = await navigator.storage.getDirectory();
      const handle = await root.getFileHandle("same.html", { create: true });
      const writable = await handle.createWritable();
      await writable.write(html);
      await writable.close();
      return window.monolioTab.openFromHost({ kind: "file", text: html, name: "same.html", handle });
    }, htmlB);
    await shell.locator("#tab-list .tab .tab-title").first().click();
    const switched = await first.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const handle = await root.getFileHandle("same.html");
      return parent.monolioTabs.focusOpened({ handle }, window);
    });
    result.sameFileFocusesOpenTab = handleOpened === true && switched === true && (await strip(shell))[2].active;

    // 変更のあるタブを閉じるときは確かめる(キャンセルで残る・OK で閉じる)。
    answer = false;
    // 選んでいないタブの × は出ないので、先に選ぶ(閉じたあとは、もとのタブへ戻す)。
    const activeBeforeClose = (await strip(shell)).find((tab) => tab.active).label;
    await shell.locator("#tab-list .tab").first().locator(".tab-title").click();
    const before = dialogs.length;
    await shell.locator("#tab-list .tab").first().locator(".tab-close").click();
    await shell.waitForTimeout(300);
    const kept = (await strip(shell)).length === 3;
    answer = true;
    await shell.locator("#tab-list .tab").first().locator(".tab-close").click();
    await waitForTabs(shell, 2);
    result.closingWrittenTabAsks = kept && dialogs.length === before + 2 && /保存していない変更があります/.test(dialogs[before])
      && (await strip(shell)).length === 2;
    await shell.locator("#tab-list .tab", { hasText: activeBeforeClose }).locator(".tab-title").click();

    // ---- 窓をまたぐ: ほかの窓の帯へ落とすと移る(Undo の履歴ごと)。窓の外へ出すと新しい窓で開く ----
    const other = await openShell();
    const moving = await activeFrame(shell);
    const movingIndex = (await strip(shell)).findIndex((tab) => tab.active);
    await typeInto(moving, "移す前の文");
    // 移す前に、元のタブの控えができているのを待つ(移したあとに元の控えが残らないことを見るため)。
    const sourceDraftWritten = await sameHtmlDrafts(moving, 1);
    // ヘッドレスでは窓はどれも画面の左上にあるので、帯の少し上(窓の外)で放すと、もう一方の窓の帯の上になる。
    const tabBox = await shell.locator("#tab-list .tab").nth(movingIndex).boundingBox();
    await shell.mouse.move(tabBox.x + 30, tabBox.y + 10);
    await shell.mouse.down();
    await shell.mouse.move(tabBox.x + 60, tabBox.y + 10, { steps: 3 });
    await shell.mouse.move(tabBox.x + 60, -8, { steps: 3 });
    await shell.mouse.up();
    await waitForTabs(other, 2);
    await shell.waitForFunction(() => document.querySelectorAll("#tab-frames iframe").length === 1, null, { timeout: 5000 }).catch(() => {});
    const arrived = await activeFrame(other);
    const arrivedText = arrived ? await docText(arrived) : "";
    result.dropOnOtherStripMovesTab = (await strip(other)).length === 2 && (await strip(shell)).length === 1
      && arrivedText.includes("移す前の文") && (await strip(other)).find((tab) => tab.active)?.dirty === true;
    // Undo の履歴も移っている: 移した先で Ctrl+Z で、移す前に打った文が消える。
    await arrived.locator("#blocks .block-content").last().click();
    for (let index = 0; index < 3; index += 1) await other.keyboard.press("Control+z");
    await other.waitForTimeout(200);
    result.movedTabKeepsUndoHistory = !(await docText(arrived)).includes("移す前の文") && (await docText(arrived)).includes("Bの本文");
    await other.keyboard.press("Control+y");
    // 控えは移した先が持ち直し、元の控えは消える(同じ文書の控えが2つにならない)。
    result.movedTabKeepsOneDraft = sourceDraftWritten && await sameHtmlDrafts(arrived, 1);

    // 窓の外(どの帯の上でもない所)へ出すと、新しい窓で開く。保存していない変更もそのまま移る。
    const popupPromise = context.waitForEvent("page", { timeout: 8000 }).catch(() => null);
    const tearIndex = (await strip(other)).findIndex((tab) => tab.label === "same.html");
    const tearBox = await other.locator("#tab-list .tab").nth(tearIndex).boundingBox();
    await other.mouse.move(tearBox.x + 30, tearBox.y + 10);
    await other.mouse.down();
    await other.mouse.move(tearBox.x + 60, tearBox.y + 10, { steps: 3 });
    await other.mouse.move(tearBox.x + 400, -300, { steps: 3 });
    await other.mouse.up();
    const popup = await popupPromise;
    if (popup) await openShell(popup);
    await other.waitForFunction(() => document.querySelectorAll("#tab-frames iframe").length === 1, null, { timeout: 8000 }).catch(() => {});
    const torn = popup ? await activeFrame(popup) : null;
    const tornTabs = torn ? await strip(popup) : [];
    result.dragOutOpensNewWindow = tearIndex >= 0 && tornTabs.length === 1 && tornTabs[0].label === "same.html" && tornTabs[0].dirty
      && (await strip(other)).length === 1 && (await docText(torn)).includes("移す前の文") && new globalThis.URL(popup.url()).search === "";

    // 最後のタブを閉じた窓は閉じる(スクリプトで開いた窓)。
    await popup.locator("#tab-list .tab .tab-close").click();
    await popup.waitForEvent("close", { timeout: 5000 }).catch(() => {});
    result.closingLastTabClosesWindow = popup.isClosed();

    // カーソルを置いたときは名前だけ。同じ名前のタブがあるときだけ、場所を添える(2026-12-03 ユーザー指示)。
    {
      const dup = await openShell();
      await dup.click("#tab-new");
      await dup.click("#tab-new");
      await waitForTabs(dup, 3);
      const hints = await dup.evaluate(() => {
        const frames = [...document.querySelectorAll("#tab-frames iframe")];
        window.monolioTabs.update(frames[0].contentWindow, { label: "同じ名前.html", path: "C:\A\同じ名前.html" });
        window.monolioTabs.update(frames[1].contentWindow, { label: "同じ名前.html", path: "C:\B\同じ名前.html" });
        window.monolioTabs.update(frames[2].contentWindow, { label: "別の名前.html", path: "C:\A\別の名前.html" });
        return [...document.querySelectorAll("#tab-list .tab")].map((tab) => tab.title);
      });
      result.tabHintAddsPathOnlyForSameNames = hints[0] === "同じ名前.html\nC:\A\同じ名前.html" && hints[1] === "同じ名前.html\nC:\B\同じ名前.html"
        && hints[2] === "別の名前.html";
      if (!result.tabHintAddsPathOnlyForSameNames) result.tabHintEvidence = hints;
      await dup.close();
    }

    // 直に開いた index.html(外枠なし)は今までどおり: 開くと今の文書を入れ替える。
    const plain = await context.newPage();
    plain.on("dialog", (dialog) => dialog.accept());
    await plain.goto(`http://127.0.0.1:${PORT}/`);
    await plain.waitForSelector("#blocks .block-content");
    await openThroughInput(plain.mainFrame(), "a.html", htmlA);
    await plain.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "文書A", null, { timeout: 5000 }).catch(() => {});
    result.plainEditorHasNoTabs = (await plain.evaluate(() => !window.monolioTab && document.querySelector("#doc-title")?.textContent)) === "文書A";

    result.noPageErrors = pageErrors.length === 0;
    if (pageErrors.length) result.pageErrors = pageErrors.slice(0, 5);
  } finally {
    await context.close();
  }
  return result;
}
