// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PORT, openMenu, waitUntil } from "../lib.mjs";

// ---- 初めての人への入口(ヘルプのメニュー・空の新規文書・ブロックの一覧の並び) ----
// 以前は、使い方をアプリの中からたどれず、新しい文書には毎回見本の文(見出し・段落・ToDo)が入り、ブロックの一覧は先頭の 11 個が
// 見出しとトグル見出しだった。
export default async function helpMenuSuite({ context }) {
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  const pageErrors = [];
  fresh.on("pageerror", (error) => pageErrors.push(error.message));
  const result = {};
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    const starter = await fresh.evaluate(() => {
      const contents = [...document.querySelectorAll("#blocks .block-content")];
      contents[0].focus();
      return {
        count: contents.length,
        text: document.querySelector("#blocks").innerText.trim(),
        placeholder: contents[0].dataset.placeholder || "",
        placeholderColor: ["::before", "::after"].map((pseudo) => getComputedStyle(contents[0], pseudo))
          .find((style) => style.content.includes(contents[0].dataset.placeholder))?.color || "",
        dirty: document.querySelector("#file-state").dataset.state,
      };
    });
    result.newDocumentStartsEmpty = starter.count === 1 && starter.text === "" && starter.placeholder.length > 0
      && starter.placeholderColor !== "" && starter.placeholderColor !== "rgba(0, 0, 0, 0)" && starter.dirty === "new";

    await fresh.locator("#blocks .block-content").first().click();
    await fresh.keyboard.type("/");
    await waitUntil(fresh, "ブロックの一覧が出る", () => !document.querySelector("#slash-menu").hidden);
    // 「参照」(図表・見出しへの参照)は種類ではない項目なので、並びの確かめからは外す。
    const order = await fresh.evaluate(() => [...document.querySelectorAll("#slash-menu [data-type]")].map((item) => item.dataset.type)
      .filter((type) => type !== "figure-ref"));
    const at = (type) => order.indexOf(type);
    result.slashMenuCommonFirst = order.slice(0, 4).join(",") === "paragraph,heading1,heading2,heading3"
      && at("table") > 0 && at("chart") > 0 && at("table") < at("heading4") && at("chart") < at("toggleHeading1")
      && at("heading5") < at("toggleHeading1") && order.length === new Set(order).size && order.length === 26;
    await fresh.keyboard.press("Escape");
    await fresh.keyboard.press("Backspace");

    await openMenu(fresh, "help");
    await fresh.locator("#menu-shortcuts").click();
    const shortcuts = await fresh.evaluate(() => {
      const popover = document.querySelector("#shortcut-popover");
      const box = popover.getBoundingClientRect();
      return { shown: !popover.hidden, keys: popover.querySelectorAll("dt").length, inside: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight };
    });
    await fresh.keyboard.press("Escape");
    const closed = await fresh.evaluate(() => document.querySelector("#shortcut-popover").hidden);
    result.helpShowsShortcuts = shortcuts.shown && shortcuts.keys >= 20 && shortcuts.inside && closed;

    await openMenu(fresh, "help");
    await fresh.locator("#menu-open-sample").click();
    await waitUntil(fresh, "機能見本が開く", () => document.querySelectorAll("#blocks .block-content").length > 20, null, { soft: true });
    const sample = await fresh.evaluate(() => ({
      title: document.querySelector("#doc-title").innerText.trim(),
      pages: document.querySelectorAll("#page-tree [data-page-id]").length,
      state: document.querySelector("#file-state").dataset.state,
      name: document.querySelector("#file-state .file-state-name").textContent,
    }));
    result.helpOpensSample = sample.title.length > 0 && sample.pages > 1 && sample.state === "saved" && sample.name === "monolio-features.html";

    const [docs, bundled] = await Promise.all([
      readFile(resolve("../docs/sample/monolio-features.html")),
      readFile(resolve("editor-pwa/sample/monolio-features.html")),
    ]);
    result.sampleBundledMatchesDocs = docs.length > 1000 && docs.equals(bundled);

    result.helpMenuNoPageErrors = pageErrors.length === 0;
    result.helpMenuEvidence = { starter, order, shortcuts, sample, pageErrors };
  } finally {
    await fresh.close();
  }
  return result;
}
