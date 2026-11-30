// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { OUT, PORT, openMenu } from "../lib.mjs";

// ---- 同じ決まりを1か所に(Issue #206) ----
// 場所ごとにばらばらに書かれていた決まりを1つにまとめたときに、食い違いを直した所を確かめる。
// 1) つまみ(段組みの幅・画像の幅)を押しただけ(動かさずに離す)では Undo の1手を積まない。Redo も消えない(以前は押した
//    時点で積み、何も変わらない1手で Redo が消えた。#118 と同じ種類)。動かせば Ctrl+Z 1回で戻る。
// 2) 文書の最後が目次・ページのブロックのとき、下の余白を押すと、その下に段落を足してカーソルを置く(区切り線・添付と
//    同じ。以前はこの2つが漏れていて、何も起きずに文を書き足せなかった)。
// 3) データベースの列の種類のメニューは、下に入らず上に入るなら、列の名前の上に出す(ほかのポップアップと同じ置き方。
//    以前は画面の下の端で押し上げるだけで、押した列の名前に重なった)。
export default async function ruleUnifySuite({ browser }) {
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
  const P = (id, text, extra = {}) => ({ id, type: "paragraph", text, ...extra });
  const openDoc = async (pages) => {
    const title = pages[0].title;
    const path = join(OUT, "rule-unify-" + (opened += 1) + ".html");
    await writeFile(path, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), { pages, fonts: [], attachments: [] }), "utf8");
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    await fresh.waitForFunction((name) => document.querySelector("#doc-title")?.textContent === name, title, { timeout: 5000 }).catch(() => {});
    await fresh.waitForTimeout(300);
  };
  const press = async (key) => {
    await fresh.keyboard.press(key);
    await fresh.waitForTimeout(120);
  };
  const textOf = (id) => fresh.locator('#blocks .block-content[data-id="' + id + '"]').textContent();
  const typeThenUndo = async () => {
    await fresh.locator('#blocks .block-content[data-id="m"]').click();
    await fresh.keyboard.type("XYZ");
    await fresh.waitForTimeout(200);
    await press("Control+z");
  };
  const clickWithoutMoving = async (locator) => {
    const box = await locator.boundingBox();
    await fresh.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await fresh.mouse.down();
    await fresh.mouse.up();
    await fresh.waitForTimeout(150);
  };
  const dragBy = async (locator, dx) => {
    const box = await locator.boundingBox();
    await fresh.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await fresh.mouse.down();
    await fresh.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2, { steps: 8 });
    await fresh.mouse.up();
    await fresh.waitForTimeout(150);
  };
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    await openDoc([{ id: "P1", title: "Column grip", blocks: [
      P("m", ""),
      P("l", "Left", { columnGroup: "g", columnIndex: 0, columnWidth: 1 }),
      P("r", "Right", { columnGroup: "g", columnIndex: 1, columnWidth: 1 }),
    ] }]);
    const resizer = fresh.locator('#blocks .doc-columns[data-column-group="g"] .column-resizer').first();
    const leftWidth = () => fresh.evaluate(() => Math.round(document.querySelector('#blocks .doc-columns[data-column-group="g"] .doc-column')?.getBoundingClientRect().width || 0));
    await typeThenUndo();
    const columnBefore = await textOf("m");
    await clickWithoutMoving(resizer);
    await press("Control+y");
    const columnRedo = await textOf("m");
    const widthBeforeDrag = await leftWidth();
    await dragBy(resizer, 60);
    const widthAfterDrag = await leftWidth();
    await press("Control+z");
    const widthAfterUndo = await leftWidth();
    const textAfterDragUndo = await textOf("m");
    result.columnGripClickKeepsRedo = columnBefore === "" && columnRedo === "XYZ";
    result.columnGripDragUndoesInOneStep = widthAfterDrag > widthBeforeDrag + 30 && Math.abs(widthAfterUndo - widthBeforeDrag) <= 2
      && textAfterDragUndo === "XYZ";
    result.columnGripEvidence = JSON.stringify({ columnBefore, columnRedo, widthBeforeDrag, widthAfterDrag, widthAfterUndo, textAfterDragUndo });

    await openDoc([{ id: "P1", title: "Image grip", blocks: [P("m", ""), P("z", "end")] }]);
    const png = await fresh.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 180;
      const g = canvas.getContext("2d");
      g.fillStyle = "#4a90d9";
      g.fillRect(0, 0, 320, 180);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await fresh.locator('#blocks .block-content[data-id="z"]').click();
    await fresh.locator("#attach-input").setInputFiles({ name: "grip.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
    const image = fresh.locator("img[data-attachment-image]").first();
    await image.waitFor({ state: "visible", timeout: 5000 });
    await fresh.waitForTimeout(200);
    const card = fresh.locator("#blocks .block", { has: image });
    const handle = card.locator(".image-resize-handle.is-right");
    const imageWidth = () => card.locator("figure.image-attachment").evaluate((node) => String(parseFloat(node.style.getPropertyValue("--image-width"))));
    await typeThenUndo();
    const imageBefore = await textOf("m");
    await image.click();
    await fresh.waitForTimeout(150);
    await clickWithoutMoving(handle);
    const widthAfterClick = await imageWidth();
    await press("Control+y");
    const imageRedo = await textOf("m");
    await image.click();
    await fresh.waitForTimeout(150);
    await dragBy(handle, -150);
    const widthAfterImageDrag = Number(await imageWidth());
    await press("Control+z");
    const widthAfterImageUndo = Number(await imageWidth());
    const textAfterImageUndo = await textOf("m");
    result.imageGripClickKeepsRedo = imageBefore === "" && imageRedo === "XYZ";
    result.imageGripDragUndoesInOneStep = widthAfterImageDrag < 100 && widthAfterImageUndo === 100 && textAfterImageUndo === "XYZ";
    result.imageGripEvidence = JSON.stringify({ imageBefore, widthAfterClick, imageRedo, widthAfterImageDrag, widthAfterImageUndo, textAfterImageUndo });

    const below = {};
    for (const [name, last] of [["toc", { id: "x", type: "toc", text: "" }], ["page", { id: "x", type: "page", text: "", pageId: "P2" }]]) {
      await openDoc([{ id: "P1", title: "Below " + name, blocks: [{ id: "h", type: "heading1", text: "Head" }, last] }, { id: "P2", title: "Sub", blocks: [P("s", "")] }]);
      const box = await fresh.locator('#blocks .block[data-id="x"]').boundingBox();
      await fresh.mouse.click(box.x + 60, box.y + box.height + 120);
      await fresh.waitForTimeout(250);
      below[name] = await fresh.evaluate(() => {
        const ids = [...document.querySelectorAll("#blocks .block")].map((row) => row.dataset.id);
        const lastRow = document.querySelector("#blocks .block:last-of-type");
        const editable = document.activeElement?.closest?.(".block-content");
        return { count: ids.length, lastIsAfterX: ids.indexOf("x") === ids.length - 2, focusedLast: Boolean(editable) && editable.dataset.id === ids.at(-1), lastType: lastRow?.querySelector(".block-content")?.isContentEditable };
      });
    }
    result.blankClickBelowTextlessLastAddsParagraph = ["toc", "page"].every((name) => below[name].count === 3 && below[name].lastIsAfterX && below[name].focusedLast);
    result.blankClickBelowEvidence = JSON.stringify(below);

    const filler = Array.from({ length: 40 }, (_, i) => P("f" + i, "filler " + i));
    const cellOf = (text) => ({ text, colSpan: 1, rowSpan: 1 });
    await openDoc([{ id: "P1", title: "DB menu", blocks: [...filler, { id: "t", type: "table", database: { columns: [{ type: "text" }, { type: "text" }] }, rows: [
      [cellOf("名前"), cellOf("状態")], [cellOf("a"), cellOf("b")], [cellOf("c"), cellOf("d")],
    ] }, P("after", "after")] }]);
    const header = fresh.locator('#blocks .block[data-id="t"] .editor-table [data-row="0"][data-cell="1"]');
    await header.evaluate((node) => node.scrollIntoView({ block: "end" }));
    await fresh.waitForTimeout(200);
    const headerBox = await header.boundingBox();
    await fresh.mouse.click(headerBox.x + 14, headerBox.y + headerBox.height / 2);
    await fresh.waitForTimeout(200);
    const placement = await fresh.evaluate(() => {
      const menu = document.querySelector(".db-column-menu");
      const head = document.querySelector('#blocks .block[data-id="t"] .editor-table [data-row="0"][data-cell="1"]');
      if (!menu || !head) return { open: Boolean(menu) };
      const m = menu.getBoundingClientRect();
      const h = head.getBoundingClientRect();
      return { open: true, menuTop: Math.round(m.top), menuBottom: Math.round(m.bottom), headTop: Math.round(h.top), headBottom: Math.round(h.bottom), viewport: innerHeight };
    });
    result.dbColumnMenuGoesAboveNearBottom = placement.open === true && placement.headBottom + placement.menuBottom - placement.menuTop + 4 > placement.viewport - 8
      && placement.menuBottom <= placement.headTop && placement.menuTop >= 8;
    result.dbColumnMenuEvidence = JSON.stringify(placement);
    await press("Escape");

    // エディタと保存HTMLで2か所に書かれていた決まりを fmt の1か所に(v300。Issue #268 の洗い出し)。
    // 表を見せる高さ: 保存HTMLだけ上限(100000px)で切り、エディタの関数は上限なしだった。開くときの無害化が上限を超える値を外すので、画面では、同じ値の表がエディタと保存HTMLで同じ高さになることを見る。
    await openDoc([{ id: "P1", title: "View height", blocks: [
      { id: "fine", type: "table", viewHeight: 120, rows: [[cellOf("a")], [cellOf("b")]] },
      P("after", "after"),
    ] }]);
    const heights = await fresh.evaluate(() => {
      const fmt = window.SingleHtmlFormat;
      const editorMax = (id) => document.querySelector('#blocks .block[data-id="' + id + '"] .doc-table-view')?.style.maxHeight || "";
      const saved = new DOMParser().parseFromString(fmt.buildPortableHtml(window.__docEditorPages.documentCopy()), "text/html");
      const savedViews = [...saved.querySelectorAll(".doc-table-view")].map((node) => node.style.maxHeight);
      return { fine: editorMax("fine"), savedViews, rule: [fmt.tableViewHeight({ viewHeight: 79 }), fmt.tableViewHeight({ viewHeight: 80 }), fmt.tableViewHeight({ viewHeight: 100001 })] };
    });
    result.tableViewHeightOneRule = heights.fine === "120px" && JSON.stringify(heights.savedViews) === JSON.stringify(["120px"])
      && JSON.stringify(heights.rule) === JSON.stringify([0, 80, 0]);
    result.tableViewHeightEvidence = JSON.stringify(heights);
    const tree = await fresh.evaluate(() => {
      const fmt = window.SingleHtmlFormat;
      const doc = { pages: [{ id: "A", title: "A", blocks: [{ id: "a1", type: "page", pageId: "B" }] }, { id: "B", title: "B", blocks: [] }], fonts: [], attachments: [] };
      const html = fmt.buildPortableHtml(doc);
      return { embedded: html.includes("const clampPageTreeWidth = function clampPageTreeWidth("),
        noLiteral: !/Math\.max\(160, Math\.min\(600/.test(html), values: [fmt.clampPageTreeWidth(), fmt.clampPageTreeWidth(10, 1000), fmt.clampPageTreeWidth(5000, 3000)] };
    });
    result.pageTreeWidthOneRule = tree.embedded && tree.noLiteral && tree.values[0].width === 240 && tree.values[1].width === 160 && tree.values[1].max === 500 && tree.values[2].width === 600;
    result.pageTreeWidthRuleEvidence = JSON.stringify(tree);

    result.ruleUnifyNoPageErrors = pageErrors.length === 0;
    if (pageErrors.length) result.ruleUnifyPageErrors = pageErrors.join(" | ");
  } finally {
    await context.close();
  }
  return result;
}
