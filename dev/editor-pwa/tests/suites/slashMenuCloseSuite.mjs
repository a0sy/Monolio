// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { OUT, PORT, openMenu } from "../lib.mjs";

// ---- スラッシュメニューを閉じる(キャレットが離れたとき・コード類で候補が無いとき) ----
// C) スラッシュメニューを開いたあと、クリックや矢印でキャレットを「/…」の外へ動かしても、Enter をメニューが取っていた。
//    キャレットが「/…」の末尾を離れたら閉じる(Enter はふつうに分割する)。
// D) コード類(コード・グラフ・数式・Mermaid)で、合う候補の無い「/zzz」を打つと空のメニューが開いたままで、
//    Enter(改行)を飲み込んでいた。コード類では候補が無くなったら閉じる(本文のブロックは従来どおり開いたまま)。
export default async function slashMenuCloseSuite({ context }) {
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  await fresh.setViewportSize({ width: 1200, height: 800 });
  const result = {};
  let opened = 0;
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    const openLiteral = async (blocks) => {
      const literal = { title: "SmallFix3", fonts: [], attachments: [], pages: [{ id: "SF3", title: "SmallFix3", blocks }] };
      const source = join(OUT, "slashMenuClose-" + (opened += 1) + ".html");
      await writeFile(source, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
      const chooser = fresh.waitForEvent("filechooser");
      await openMenu(fresh, "file");
      await fresh.locator("#menu-open-document").click();
      await (await chooser).setFiles(source);
      await fresh.waitForFunction((n) => document.querySelector("#blocks .block-content[data-id]")
        && [...document.querySelectorAll("#blocks .block")].length === n, blocks.length, { timeout: 5000 }).catch(() => {});
      await fresh.waitForTimeout(400);
    };
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const press = async (key, ms = 150) => {
      await fresh.keyboard.press(key);
      await fresh.waitForTimeout(ms);
    };

    // ---- C) キャレットが「/…」を離れたらスラッシュメニューを閉じる ----
    const menuHidden = () => fresh.evaluate(() => document.querySelector("#slash-menu").hidden);
    const texts = () => fresh.evaluate(() => [...document.querySelectorAll("#blocks .block .block-content")]
      .map((item) => item.textContent.replaceAll("​", "")));
    await openLiteral([{ id: "P", type: "paragraph", text: "hello world" }, { id: "Q", type: "paragraph", text: "end" }]);
    await fresh.locator('#blocks .block-content[data-id="P"]').click();
    await press("End");
    await fresh.keyboard.type(" /");
    await fresh.waitForTimeout(200);
    const openedByTyping = !(await menuHidden());
    const pBox = await fresh.locator('#blocks .block-content[data-id="P"]').boundingBox();
    await fresh.mouse.click(pBox.x + 1, pBox.y + pBox.height / 2);
    await fresh.waitForTimeout(200);
    const closedByClick = await menuHidden();
    await press("Enter", 250);
    const clickEnterTexts = await texts();
    result.slashMenuClosesWhenCaretClickedAway = openedByTyping && closedByClick
      && same(clickEnterTexts, ["", "hello world /", "end"]);
    await openLiteral([{ id: "P", type: "paragraph", text: "hello world" }, { id: "Q", type: "paragraph", text: "end" }]);
    await fresh.locator('#blocks .block-content[data-id="P"]').click();
    await press("End");
    await fresh.keyboard.type(" /he");
    await fresh.waitForTimeout(200);
    const openedAgain = !(await menuHidden());
    for (let i = 0; i < 3; i += 1) await press("ArrowLeft", 60);
    const closedByArrow = await menuHidden();
    await press("Enter", 250);
    const arrowEnterTexts = await texts();
    result.slashMenuClosesWhenCaretArrowedAway = openedAgain && closedByArrow && same(arrowEnterTexts, ["hello world ", "/he", "end"]);
    await openLiteral([{ id: "P", type: "paragraph", text: "" }, { id: "Q", type: "paragraph", text: "end" }]);
    await fresh.locator('#blocks .block-content[data-id="P"]').click();
    await fresh.keyboard.type("/head");
    await fresh.waitForTimeout(250);
    const stillOpen = !(await menuHidden());
    await press("Enter", 300);
    const chosenType = await fresh.evaluate(() => [...document.querySelector('#blocks .block').classList].find((name) => name.startsWith("type-")));
    result.slashMenuStillWorksAtQueryEnd = stillOpen && chosenType === "type-heading1";
    result.slashCaretEvidence = { openedByTyping, closedByClick, clickEnterTexts, openedAgain, closedByArrow, arrowEnterTexts, stillOpen, chosenType };

    // ---- D) コード類では候補の無い「/…」でメニューを閉じ、Enter を飲み込まない ----
    await openLiteral([
      { id: "C", type: "code", text: "x = 1" },
      { id: "M", type: "math", text: "a+b" },
      { id: "Q", type: "paragraph", text: "end" },
    ]);
    const caretAtEnd = async (blockId) => {
      await fresh.evaluate((id) => {
        const editable = document.querySelector('#blocks .block-content[data-id="' + id + '"]');
        editable.focus();
        const range = document.createRange();
        range.selectNodeContents(editable);
        range.collapse(false);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
      }, blockId);
      await fresh.waitForTimeout(100);
    };
    await caretAtEnd("C");
    await fresh.keyboard.type(" /");
    await fresh.waitForTimeout(200);
    const codeSlashOpens = !(await menuHidden());
    await fresh.keyboard.type("zzz");
    await fresh.waitForTimeout(200);
    const codeNoMatchClosed = await menuHidden();
    await press("Enter", 200);
    await fresh.keyboard.type("y");
    await fresh.waitForTimeout(200);
    const codeText = await fresh.evaluate(() => document.querySelector('#blocks .block-content[data-id="C"]').textContent);
    await caretAtEnd("M");
    await fresh.keyboard.type(" /zzz");
    await fresh.waitForTimeout(200);
    const mathNoMatchClosed = await menuHidden();
    await press("Escape");
    await caretAtEnd("Q");
    await fresh.keyboard.type(" /zzz");
    await fresh.waitForTimeout(200);
    const paragraphNoMatchOpen = !(await menuHidden());
    await press("Escape");
    result.codeSlashNoMatchDoesNotSwallowEnter = codeSlashOpens && codeNoMatchClosed && codeText === "x = 1 /zzz\ny"
      && mathNoMatchClosed && paragraphNoMatchOpen;
    result.codeSlashEvidence = { codeSlashOpens, codeNoMatchClosed, codeText, mathNoMatchClosed, paragraphNoMatchOpen };

    return result;
  } finally {
    await fresh.close();
  }
}

