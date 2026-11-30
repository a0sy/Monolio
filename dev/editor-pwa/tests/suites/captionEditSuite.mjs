// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { OUT, PORT, openMenu } from "../lib.mjs";

// ---- 図表の題名を編集している間も、触っていない題名と同じ場所・幅・折り返しで見える(v319) ----
// 以前は題名を押すと1行の input に入れ替わり、欄が狭く(中央寄せの画像は 153px、表・Mermaid は本文より 29px 狭い、グラフは逆に広い)、
// 100字ほど打つと横にスクロールし、Enter で戻すと折り返して高さが変わった(ユーザー指摘)。
const LONG = "あ".repeat(100);
export default async function captionEditSuite({ browser }) {
  const result = {};
  const evidence = {};
  const doc = { title: "CaptionEdit", fonts: [], attachments: [], pages: [
    { id: "CE1", title: "CaptionEdit", blocks: [
      { id: "p1", type: "paragraph", text: "CE intro" },
      { id: "tb", type: "table", text: "", caption: "表の題名", rows: [[{ text: "a" }, { text: "b" }], [{ text: "1" }, { text: "2" }]] },
      { id: "ch", type: "chart", text: "plot(A2:A3, B2:B3)", caption: "グラフの題名" },
      { id: "mm", type: "mermaid", text: "flowchart LR\n  A --> B", caption: "流れ図の題名" },
      { id: "im", type: "attachment", text: "", attachmentId: "img1", imageAlign: "center", imageWidth: 30, caption: "画像の題名" },
      { id: "p9", type: "paragraph", text: "CE end" },
    ] },
  ] };
  let source = null;
  for (const width of [1280, 800]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    await context.addInitScript(() => {
      Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
      Object.defineProperty(window, "showOpenFilePicker", { value: undefined, configurable: true });
    });
    const fresh = await context.newPage();
    fresh.on("dialog", (dialog) => dialog.accept());
    const errors = [];
    fresh.on("pageerror", (error) => errors.push(String(error)));
    try {
      await fresh.goto(`http://127.0.0.1:${PORT}/`);
      await fresh.waitForSelector("#blocks .block-content");
      if (!source) {
        source = join(OUT, "caption-edit.html");
        await writeFile(source, await fresh.evaluate(async (literal) => {
          const canvas = document.createElement("canvas");
          canvas.width = 400;
          canvas.height = 120;
          canvas.getContext("2d").fillRect(0, 0, 400, 120);
          const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
          literal.attachments = [await window.SingleHtmlFormat.fileToAttachment(new File([blob], "pic.png", { type: "image/png" }), "img1")];
          return window.SingleHtmlFormat.buildPortableHtml(literal);
        }, doc), "utf8");
      }
      const chooser = fresh.waitForEvent("filechooser");
      await openMenu(fresh, "file");
      await fresh.locator("#menu-open-document").click();
      await (await chooser).setFiles(source);
      await fresh.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "CaptionEdit", null, { timeout: 5000 }).catch(() => {});
      await fresh.waitForTimeout(600);

      const look = (id) => fresh.evaluate((blockId) => {
        const p = document.querySelector(`#blocks .block[data-id="${blockId}"] .block-body .doc-caption`);
        if (!p) return null;
        const box = p.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(p);
        const lines = new Map();
        for (const rect of range.getClientRects()) {
          if (!rect.width) continue;
          const top = Math.round(rect.top);
          lines.set(top, Math.max(lines.get(top) ?? -Infinity, Math.round(rect.right)));
        }
        const active = document.activeElement;
        return { x: Math.round(box.left), w: Math.round(box.width), h: Math.round(box.height),
          lines: [...lines.values()], scroll: p.scrollWidth - p.clientWidth,
          activeScroll: active ? active.scrollWidth - active.clientWidth : 0,
          editing: Boolean(active?.closest?.(`.block[data-id="${blockId}"]`) && p.contains(active)) };
      }, id);
      const same = (a, b) => a && b && Math.abs(a.x - b.x) <= 1 && Math.abs(a.w - b.w) <= 1 && Math.abs(a.h - b.h) <= 1
        && a.lines.length === b.lines.length && a.lines.every((right, index) => Math.abs(right - b.lines[index]) <= 1);
      const perKind = {};
      for (const id of ["tb", "ch", "mm", "im"]) {
        await fresh.evaluate((blockId) => document.querySelector(`#blocks .block[data-id="${blockId}"] .block-body .doc-caption`)?.scrollIntoView({ block: "center" }), id);
        await fresh.locator(`#blocks .block[data-id="${id}"] .block-body .doc-caption`).click();
        await fresh.waitForTimeout(80);
        await fresh.keyboard.press("End");
        await fresh.keyboard.insertText(LONG);
        await fresh.waitForTimeout(80);
        const editing = await look(id);
        await fresh.keyboard.press("Enter");
        await fresh.waitForTimeout(120);
        const after = await look(id);
        perKind[id] = { editing, after };
        result[`captionEditSameBox${width}_${id}`] = Boolean(editing?.editing && !after?.editing && same(editing, after)
          && editing.lines.length >= 2 && editing.scroll <= 0 && editing.activeScroll <= 0);
      }
      evidence[width] = perKind;

      if (width === 1280) {
        const captionOf = (id) => fresh.evaluate((blockId) => [...document.querySelectorAll(`#blocks .block[data-id="${blockId}"] .block-body .doc-caption`)].map((p) =>
            [...p.childNodes].filter((node) => !node.classList?.contains("doc-caption-label")).map((node) => node.textContent).join("").trim())[0], id);
        await fresh.locator('#blocks .block-content[data-id="p9"]').click();
        await fresh.keyboard.press("Control+z");
        await fresh.waitForTimeout(200);
        const undone = await captionOf("im");
        result.captionEditUndo = undone === "画像の題名";
        await fresh.locator('#blocks .block[data-id="tb"] .block-body .doc-caption').click();
        await fresh.waitForTimeout(80);
        await fresh.keyboard.press("End");
        await fresh.evaluate(() => {
          const data = new DataTransfer();
          data.setData("text/plain", "X\r\nY\nZ");
          document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
        });
        await fresh.waitForTimeout(80);
        await fresh.keyboard.press("Escape");
        await fresh.waitForTimeout(120);
        const pasted = await captionOf("tb");
        const endedByEsc = await fresh.evaluate(() => !document.querySelector('#blocks .block[data-id="tb"] .block-caption'));
        result.captionEditOneLine = /^表の題名.*X Y Z$/.test(pasted) && !/[\r\n]/.test(pasted) && endedByEsc;
        evidence.oneLine = { undone, pasted, endedByEsc };
        // 欄の中のキー・ドラッグは欄のもの: Ctrl+A は題名の文字だけを選ぶ。Shift+矢印・文字の上のドラッグでも欄から外れない
        // (外れると、ブロックをまたぐ選択・矩形選択になり、編集が終わっていた)。
        const keys = {};
        for (const id of ["tb", "ch", "im"]) {
          await fresh.locator(`#blocks .block[data-id="${id}"] .block-body .doc-caption`).click();
          await fresh.waitForTimeout(80);
          const inField = () => fresh.evaluate((blockId) => document.activeElement?.matches?.(`.block[data-id="${blockId}"] .block-caption-input`) ?? false, id);
          await fresh.keyboard.press("Control+a");
          const all = await fresh.evaluate(() => getSelection().toString() === document.activeElement.textContent);
          await fresh.keyboard.press("End");
          await fresh.keyboard.press("Shift+ArrowLeft");
          const shiftArrow = await inField();
          const box = await fresh.evaluate((blockId) => {
            const rect = document.querySelector(`.block[data-id="${blockId}"] .block-caption-input`)?.getClientRects()[0];
            return rect ? { x: rect.left, y: rect.top + rect.height / 2, w: rect.width } : null;
          }, id);
          let drag = false;
          if (box) {
            await fresh.mouse.move(box.x + 4, box.y);
            await fresh.mouse.down();
            await fresh.mouse.move(box.x + Math.min(box.w - 4, 200), box.y, { steps: 6 });
            await fresh.mouse.up();
            drag = await inField();
          }
          await fresh.keyboard.press("Escape");
          await fresh.waitForTimeout(80);
          keys[id] = { all, shiftArrow, drag };
        }
        result.captionEditKeysStayInField = Object.values(keys).every((entry) => entry.all && entry.shiftArrow && entry.drag);
        evidence.keys = keys;
      }
      result[`captionEditNoErrors${width}`] = errors.length === 0;
      if (errors.length) evidence[`errors${width}`] = errors;
    } finally {
      await context.close();
    }
  }
  result.captionEditEvidence = evidence;
  return result;
}
