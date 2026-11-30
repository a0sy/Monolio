// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- メニューの「上へ移動」は子ごとを越える・後ろへのドロップの線 ----
// A) メニューの「上へ移動」: トグル(子を持つブロック)の直後のブロックが、トグルの最後の子の前へ入って子になっていた。
// B) 開いた親の題名の「後ろへ」のドロップ: 線は題名のすぐ下に出るのに、行き先は子ごとの後ろだった。
//    まとめて動かす(複数選択のつまみ)では、以前は題名と子のあいだに入り、子が動かしたブロックの子へ付け替わった。
export default async function blockMoveDropSuite({ context }) {
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  await fresh.setViewportSize({ width: 1200, height: 800 });
  const result = {};
  let opened = 0;
  let saved = 0;
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    const openLiteral = async (blocks) => {
      const literal = { title: "SmallFix3", fonts: [], attachments: [], pages: [{ id: "SF3", title: "SmallFix3", blocks }] };
      const source = join(OUT, "blockMoveDrop-" + (opened += 1) + ".html");
      await writeFile(source, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
      const chooser = fresh.waitForEvent("filechooser");
      await openMenu(fresh, "file");
      await fresh.locator("#menu-open-document").click();
      await (await chooser).setFiles(source);
      await fresh.waitForFunction((n) => document.querySelector("#blocks .block-content[data-id]")
        && [...document.querySelectorAll("#blocks .block")].length === n, blocks.length, { timeout: 5000 }).catch(() => {});
      await fresh.waitForTimeout(400);
    };
    const savedModel = async () => {
      const download = fresh.waitForEvent("download");
      await fresh.keyboard.press("Control+s");
      const path = join(DOWNLOADS, "blockMoveDrop-saved-" + (saved += 1) + ".html");
      await (await download).saveAs(path);
      const html = await readFile(path, "utf8");
      await fresh.waitForTimeout(150);
      return fresh.evaluate((text) => {
        const parsed = window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(text));
        const doc = parsed.document || parsed;
        return doc.pages[0].blocks.map((block) => block.text + "@" + (block.indent || 0));
      }, html);
    };
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const press = async (key, ms = 150) => {
      await fresh.keyboard.press(key);
      await fresh.waitForTimeout(ms);
    };
    const menuMove = async (blockId, action) => {
      await fresh.locator('#blocks .block[data-id="' + blockId + '"] .drag-grip').click();
      await fresh.waitForTimeout(200);
      await fresh.locator('#block-menu .menu-item[data-action="' + action + '"]').click();
      await fresh.waitForTimeout(250);
    };

    // ---- A) 上へ移動は前の兄弟の子ごとを越える ----
    const toggleDoc = (open) => [
      { id: "A", type: "paragraph", text: "Apple" },
      { id: "T", type: "toggle", text: "Toggle head", open },
      { id: "t1", type: "paragraph", text: "child one", indent: 1 },
      { id: "t2", type: "paragraph", text: "child two", indent: 1 },
      { id: "X", type: "paragraph", text: "Xray" },
      { id: "Z", type: "paragraph", text: "Zulu" },
    ];
    const original = ["Apple@0", "Toggle head@0", "child one@1", "child two@1", "Xray@0", "Zulu@0"];
    await openLiteral(toggleDoc(true));
    await menuMove("X", "moveup");
    const upModel = await savedModel();
    await menuMove("X", "movedown");
    const upDownModel = await savedModel();
    result.moveUpPassesPreviousSubtree = same(upModel, ["Apple@0", "Xray@0", "Toggle head@0", "child one@1", "child two@1", "Zulu@0"]);
    result.moveUpThenDownRestores = same(upDownModel, original);
    // 閉じたトグルでも、見えない中身の中へ入らない(以前は隠れた子になり、ブロックが見えなくなった)
    await openLiteral(toggleDoc(false));
    await menuMove("X", "moveup");
    const upClosedModel = await savedModel();
    const upClosedVisible = await fresh.evaluate(() => Boolean(document.querySelector('#blocks .block[data-id="X"]')?.offsetParent));
    result.moveUpPassesClosedToggle = same(upClosedModel, ["Apple@0", "Xray@0", "Toggle head@0", "child one@1", "child two@1", "Zulu@0"])
      && upClosedVisible;
    await openLiteral([
      { id: "T", type: "toggle", text: "Toggle head", open: true },
      { id: "t1", type: "bullet", text: "child one", indent: 1 },
      { id: "g1", type: "bullet", text: "grandchild", indent: 2 },
      { id: "t2", type: "paragraph", text: "child two", indent: 1 },
    ]);
    await menuMove("t2", "moveup");
    const nestedModel = await savedModel();
    result.moveUpNestedPassesSiblingSubtree = same(nestedModel, ["Toggle head@0", "child two@1", "child one@1", "grandchild@2"]);
    await openLiteral(toggleDoc(true));
    await menuMove("t1", "moveup");
    const firstChildModel = await savedModel();
    result.moveUpFirstChildLeavesParent = same(firstChildModel, ["Apple@0", "child one@0", "Toggle head@0", "child two@1", "Xray@0", "Zulu@0"]);
    result.moveUpEvidence = { upModel, upDownModel, upClosedModel, upClosedVisible, nestedModel, firstChildModel };

    // ---- B) 後ろへのドロップの線は、行き先(子ごとの後ろ・相手の字下げ)に出す ----
    const rowBox = (blockId) => fresh.locator('#blocks .block[data-id="' + blockId + '"]').boundingBox();
    const indicator = () => fresh.evaluate(() => [...document.querySelectorAll("#blocks .block.drop-before, #blocks .block.drop-after")]
      .map((row) => {
        const after = row.classList.contains("drop-after");
        const style = getComputedStyle(row, after ? "::after" : "::before");
        const rect = row.getBoundingClientRect();
        return { id: row.dataset.id, mode: after ? "after" : "before", x: Math.round(rect.left + parseFloat(style.left)) };
      }));
    const dragAndRead = async (blockId, targetId, placement) => {
      await fresh.locator('#blocks .block[data-id="' + blockId + '"] .block-content').hover();
      await fresh.waitForTimeout(100);
      const grip = await fresh.locator('#blocks .block[data-id="' + blockId + '"] .drag-grip').boundingBox();
      const goal = await rowBox(targetId);
      const x = grip.x + grip.width / 2;
      const y = grip.y + grip.height / 2;
      await fresh.mouse.move(x, y);
      await fresh.mouse.down();
      await fresh.mouse.move(x, y + 12, { steps: 3 });
      await fresh.mouse.move(goal.x + goal.width / 2, placement === "after" ? goal.y + goal.height - 3 : goal.y + 3, { steps: 10 });
      await fresh.waitForTimeout(100);
      const line = await indicator();
      await fresh.mouse.up();
      await fresh.waitForTimeout(300);
      return line;
    };
    const dragDoc = [
      { id: "A", type: "paragraph", text: "Apple" },
      { id: "B", type: "paragraph", text: "Bravo" },
      { id: "T", type: "toggle", text: "Toggle head", open: true },
      { id: "t1", type: "paragraph", text: "child one", indent: 1 },
      { id: "t2", type: "paragraph", text: "child two", indent: 1 },
      { id: "Z", type: "paragraph", text: "Zulu" },
    ];
    await openLiteral(dragDoc);
    const titleBox = await rowBox("T");
    const titleLineX = Math.round(titleBox.x + 34);
    const afterLine = await dragAndRead("A", "T", "after");
    const afterModel = await savedModel();
    result.dropAfterLineMatchesDestination = afterLine.length === 1 && afterLine[0].id === "t2" && afterLine[0].mode === "after"
      && Math.abs(afterLine[0].x - titleLineX) <= 1
      && same(afterModel, ["Bravo@0", "Toggle head@0", "child one@1", "child two@1", "Apple@0", "Zulu@0"]);
    await openLiteral(dragDoc);
    const beforeLine = await dragAndRead("Z", "t1", "before");
    const beforeModel = await savedModel();
    result.dropBeforeFirstChildStillNests = beforeLine.length === 1 && beforeLine[0].id === "t1" && beforeLine[0].mode === "before"
      && same(beforeModel, ["Apple@0", "Bravo@0", "Toggle head@0", "Zulu@1", "child one@1", "child two@1"]);
    await openLiteral(dragDoc);
    const plainLine = await dragAndRead("Z", "A", "after");
    result.dropAfterLeafLineUnchanged = plainLine.length === 1 && plainLine[0].id === "A" && plainLine[0].mode === "after";
    await openLiteral(dragDoc);
    const aBox = await fresh.locator('#blocks .block-content[data-id="A"]').boundingBox();
    const bBox = await fresh.locator('#blocks .block-content[data-id="B"]').boundingBox();
    await fresh.mouse.move(aBox.x + 10, aBox.y + aBox.height / 2);
    await fresh.mouse.down();
    await fresh.mouse.move(bBox.x + 30, bBox.y + bBox.height / 2, { steps: 8 });
    await fresh.mouse.up();
    await fresh.waitForTimeout(150);
    const picked = await fresh.evaluate(() => [...document.querySelectorAll("#blocks .block.selected")].map((row) => row.dataset.id).join(","));
    const groupLine = await dragAndRead("A", "T", "after");
    const groupModel = await savedModel();
    result.groupDropAfterGoesAfterSubtree = picked === "A,B" && groupLine.length === 1 && groupLine[0].id === "t2"
      && Math.abs(groupLine[0].x - titleLineX) <= 1
      && same(groupModel, ["Toggle head@0", "child one@1", "child two@1", "Apple@0", "Bravo@0", "Zulu@0"]);
    result.dropLineEvidence = { titleLineX, afterLine, afterModel, beforeLine, beforeModel, plainLine, picked, groupLine, groupModel };

    return result;
  } finally {
    await fresh.close();
  }
}

