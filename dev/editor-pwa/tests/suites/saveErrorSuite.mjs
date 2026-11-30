// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { openMenu } from "../lib.mjs";
import { freshPageRunner } from "../fresh-page.mjs";

// ---- 上書き保存に失敗したときのエラー ----
// 2026-08〜09 に報告された不具合(旧 BUGS.md の Bug・Open・New の番号)の再発防止。
export default async function saveErrorSuite({ context }) {
  const result = {};
  const withPage = freshPageRunner(context);

  await withPage(async (fresh) => {
    await fresh.evaluate(() => {
      const handle = {
        name: "probe.html",
        createWritable: async () => ({ write: async () => {}, close: async () => {} }),
      };
      window.__probeHandle = handle;
      Object.defineProperty(window, "showSaveFilePicker", {
        value: async () => handle,
        configurable: true,
      });
    });
    await openMenu(fresh, "file");
    await fresh.locator("#menu-save-as").click();
    // 決め打ちの 400ms 待ちは、全テストを10組で同時に流すと間に合わないことがあった(2026-10-18)。表示を待つ
    result.fileHandleSaveWorks = await fresh.waitForFunction(() => (
      document.querySelector("#status")?.textContent === "保存しました"
    ), null, { timeout: 5000 }).then(() => true).catch(() => false);
    await fresh.evaluate(() => {
      window.__probeHandle.createWritable = async () => {
        throw new DOMException("The request is not allowed", "NotAllowedError");
      };
    });
    await fresh.locator("#blocks .block-content").first().click();
    await fresh.keyboard.type("x");
    await fresh.keyboard.press("Control+s");
    // 決め打ちの 400ms 待ちは、全テストを同時に流すと間に合わないことがあった(2026-10-24。fileHandleSaveWorks と同じ)。表示を待つ
    result.fileHandleSaveFailureWarns = await fresh.waitForFunction(() => {
      const status = document.querySelector("#status");
      return status?.dataset.kind === "warn" && String(status?.textContent).includes("保存できませんでした");
    }, null, { timeout: 5000 }).then(() => true).catch(() => false);
  });

  return result;
}
