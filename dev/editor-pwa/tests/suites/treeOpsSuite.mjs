// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { OUT, PORT, nextFrames, openMenu } from "../lib.mjs";

// ---- 木の操作の網羅(render-unify ②-0。docs/render-unify-design.md §6.8 の 3・4・6) ----
// ② (エディタの中の文書と画面を木にする)の間、「挙動が変わっていない」ことを確かめる安全網。控えは tests/fixtures/tree-ops-golden.json(②-0 の平らな実装で取った)。
// 形が変わらなかった操作では Undo・Redo を見ない(前の操作の履歴が残っているため)。
// 控えを作り直すのは、挙動を意図して変えたときだけ: TREE_OPS_WRITE=1 node editor-pwa/test.mjs --only=treeOps。
// 新しくできたブロックの id は毎回変わるので、manifest の中で初めて出た順に #1・#2… と読み替える。
const GOLDEN = "editor-pwa/tests/fixtures/tree-ops-golden.json";
const WRITE = process.env.TREE_OPS_WRITE === "1";
// 上下の矢印でブロックを移ると、キャレットは前の横の位置に近い文字へ着く(moveAcrossBlocks → placeCaretNearX)。着く文字は字の幅で決まり、
// 控えは Windows の書体(本文の文字の幅)で取ってある。Linux は字の幅が広く、同じ横の位置でも1文字ずれる(アプリの動きとしては正しい)。
// そこで、字の幅を測って控えと違う環境では、矢印の歩き(下の GLYPH_WIDTH_RECORDS)は「どのブロックに着いたか」だけを比べる(文字の位置は見ない)。
// TEXT_WIDTH_BASELINE は控えを取った環境(Windows)で測った、例の文書の全ブロックの文字の幅の合計(px。読み方は textWidth)。
const TEXT_WIDTH_BASELINE = 509;
const GLYPH_WIDTH_RECORDS = ["arrowDownSeen", "arrowUpSeen"];

const para = (id, text, extra = {}) => ({ id, type: "paragraph", text, ...extra });
const MANIFEST = {
  format: "SingleHtmlTechnicalDocument",
  formatVersion: "2.0",
  pages: [{
    id: "P",
    title: "木の操作",
    blocks: [
      para("a", "aaa"),
      { id: "l1", type: "bullet", text: "l1x", children: [
        para("s1", "s1x", { extraIndent: 2 }),
        { id: "l2", type: "bullet", text: "l2x", children: [{ id: "l3", type: "bullet", text: "l3x" }] },
      ] },
      { id: "t1", type: "toggle", text: "t1x", open: false, children: [para("t2", "t2x", { children: [para("t2c", "t2cx")] })] },
      { id: "t3", type: "toggle", text: "t3x", children: [
        { id: "cg", type: "columns", columns: [
          { blocks: [para("c1", "c1x"), para("c2", "c2x", { children: [para("c3", "c3x")] })] },
          { width: 2, blocks: [para("c4", "c4x")] },
        ] },
        para("t4", "t4x"),
      ] },
      { id: "k", type: "columns", columns: [
        { blocks: [para("k1", "k1x")] },
        { blocks: [para("k2", "k2x"), { id: "k3", type: "numbered", text: "k3x" }] },
      ] },
      { id: "n1", type: "numbered", text: "n1x", children: [{ id: "n2", type: "numbered", text: "n2x" }] },
      { id: "n3", type: "numbered", text: "n3x" },
      para("z0", "z0x", { children: [para("z1", "z1x", { extraIndent: 18, children: [para("z2", "z2x")] })] }),
      para("em", "", { children: [para("emc", "emcx")] }),
      para("e", "eee"),
    ],
  }],
  fonts: [],
  attachments: [],
  suggestions: [
    { author: { name: "Claude", kind: "ai" }, title: "足す", reason: "", changes: [
      { op: "insertBlock", parent: "l2", item: { type: "paragraph", text: "g1x" } },
      { op: "insertBlock", after: "c2", item: { type: "paragraph", text: "g2x" } },
      { op: "insertBlock", after: "k", item: { type: "paragraph", text: "g3x", children: [{ type: "paragraph", text: "g4x" }] } },
    ] },
  ],
};
const FIXTURE_IDS = ["P", "a", "l1", "s1", "l2", "l3", "t1", "t2", "t2c", "t3", "cg", "c1", "c2", "c3", "c4", "t4", "k", "k1", "k2", "k3", "n1", "n2", "n3", "z0", "z1", "z2", "em", "emc", "e"];

export default async function treeOpsSuite({ context }) {
  let page = await context.newPage();
  page.on("dialog", (dialog) => dialog.accept());
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));
  await page.setViewportSize({ width: 1280, height: 900 });
  const result = {};
  const records = {};
  const golden = !WRITE && existsSync(GOLDEN) ? JSON.parse(await readFile(GOLDEN, "utf8")) : null;
  let fixturePath = null;

  const open = async (withSuggestions = false) => {
    const path = join(OUT, "tree-ops-" + (withSuggestions ? "sg" : "plain") + ".html");
    if (!withSuggestions && fixturePath !== path || withSuggestions) {
      const html = await page.evaluate(([manifest, sg]) => {
        const fmt = window.SingleHtmlFormat;
        const source = JSON.parse(JSON.stringify(manifest));
        if (!sg) delete source.suggestions;
        const store = fmt.readPortableHtml(fmt.buildPortableHtml({ pages: [{ id: "X", title: "X", blocks: [] }], fonts: [], attachments: [] })).attachmentStore;
        return fmt.buildPortableHtml(fmt.flatDocumentOf(fmt.documentOf(source, store, null)));
      }, [MANIFEST, withSuggestions]);
      await writeFile(path, html, "utf8");
      if (!withSuggestions) fixturePath = path;
    }
    await page.evaluate(() => document.querySelectorAll("#blocks .block").forEach((row) => row.setAttribute("data-stale", "")));
    const chooser = page.waitForEvent("filechooser");
    await openMenu(page, "file");
    await page.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    await page.waitForFunction(() => document.querySelector('#blocks .block[data-id="e"]:not([data-stale])'), null, { timeout: 8000 });
    await page.waitForTimeout(200);
  };

  const read = () => page.evaluate((fixtureIds) => {
    const manifest = window.__docEditorPages.manifestCopy();
    const known = new Set(fixtureIds);
    const names = new Map();
    const name = (id) => {
      if (known.has(id)) return id;
      if (!names.has(id)) names.set(id, "#" + (names.size + 1));
      return names.get(id);
    };
    const plain = (text) => (Array.isArray(text) ? text.map((run) => (typeof run === "string" ? run : run?.text ?? "")).join("") : String(text ?? ""));
    const str = (blocks) => (blocks || []).map((block) => {
      const extra = block.extraIndent ? "+" + block.extraIndent : "";
      if (block.type === "columns") {
        return name(block.id) + "{" + block.columns.map((column) => (column.width ? column.width + ":" : "") + str(column.blocks)).join("|") + "}" + extra;
      }
      const text = plain(block.text);
      return name(block.id) + (block.type !== "paragraph" ? "/" + block.type : "") + (text ? '"' + text + '"' : "")
        + (block.open === false ? "-" : "") + extra + (block.children?.length ? "[" + str(block.children) + "]" : "");
    }).join(",");
    const s = manifest.pages.map((p) => str(p.blocks)).join(" || ");
    const host = document.querySelector("#blocks").getBoundingClientRect();
    const rows = [...document.querySelectorAll("#blocks .block[data-id]")].map((row) => {
      const content = row.querySelector(":scope > .block-body") || row.querySelector(".block-content");
      const left = content ? Math.round((content.getBoundingClientRect().left - host.left) * 2) / 2 : "-";
      const marker = row.querySelector(".numbered-marker")?.textContent;
      return name(row.dataset.id) + "@" + left + (marker ? ":" + marker : "") + (row.classList.contains("selected") ? "*" : "");
    }).join(" ");
    const active = document.activeElement?.closest?.("#blocks .block-content");
    let caret = "-";
    const selection = getSelection();
    if (active && selection.rangeCount) {
      const range = document.createRange();
      range.setStart(active, 0);
      try {
        range.setEnd(selection.focusNode, selection.focusOffset);
        caret = name(active.dataset.id) + ":" + range.toString().length;
      } catch {
        caret = name(active.dataset.id) + ":?";
      }
    }
    return { s, rows, caret };
  }, FIXTURE_IDS);

  const caretAt = async (id, at = "end") => {
    const content = page.locator('#blocks .block-content[data-id="' + id + '"]');
    await content.scrollIntoViewIfNeeded();
    await content.click();
    await page.evaluate(([id, at]) => {
      const el = document.querySelector('#blocks .block-content[data-id="' + id + '"]');
      el.focus();
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const total = el.textContent.length;
      let left = at === "end" ? total : Math.min(at, total);
      let node = walker.nextNode();
      const range = document.createRange();
      if (!node) {
        range.setStart(el, 0);
      } else {
        while (node) {
          if (left <= node.textContent.length) { range.setStart(node, left); break; }
          left -= node.textContent.length;
          const next = walker.nextNode();
          if (!next) { range.setStart(node, node.textContent.length); break; }
          node = next;
        }
      }
      range.collapse(true);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }, [id, at]);
    await nextFrames(page, 2);
  };
  const settle = async () => {
    await nextFrames(page, 2);
    await page.waitForTimeout(60);
  };
  const press = async (keys) => {
    for (const key of [].concat(keys)) await page.keyboard.press(key);
    await settle();
  };
  const selectByGrip = async (id) => {
    const row = page.locator('#blocks .block[data-id="' + id + '"]');
    await row.scrollIntoViewIfNeeded();
    await row.hover();
    await row.locator(".drag-grip").first().click();
    await page.waitForTimeout(120);
    await page.keyboard.press("Escape");
    await settle();
  };
  const selectAcross = async (from, to) => {
    const start = await page.locator('#blocks .block-content[data-id="' + from + '"]').boundingBox();
    const end = await page.locator('#blocks .block-content[data-id="' + to + '"]').boundingBox();
    await page.mouse.move(start.x + 6, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(end.x + 20, end.y + end.height / 2, { steps: 8 });
    await page.mouse.up();
    await settle();
  };
  const dragGrip = async (id, target, placement, dx = 60) => {
    const content = page.locator('#blocks .block-content[data-id="' + id + '"]');
    await content.scrollIntoViewIfNeeded();
    const box = await content.boundingBox();
    await page.mouse.move(box.x + 10, box.y + box.height / 2);
    await page.waitForTimeout(80);
    const grip = await page.locator('#blocks .block[data-id="' + id + '"] .drag-grip').first().boundingBox();
    const goal = await page.locator('#blocks .block-content[data-id="' + target + '"]').boundingBox();
    const x = grip.x + grip.width / 2;
    const y = grip.y + grip.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 12, { steps: 3 });
    const gx = placement === "right" ? goal.x + goal.width - 4 : goal.x + dx;
    const gy = placement === "after" ? goal.y + goal.height - 3 : placement === "before" ? goal.y + 3 : goal.y + goal.height / 2;
    await page.mouse.move(gx, gy, { steps: 10 });
    await page.mouse.up();
    await settle();
  };

  let initial = null;
  const run = async (name, act, { suggestions = false, undo = true } = {}) => {
    try {
      if (suggestions || !initial || (await read()).s !== initial.s) await open(suggestions);
      await act();
      const after = await read();
      const record = { ...after };
      if (undo && after.s !== initial?.s) {
        await page.keyboard.press("Escape");
        await press("Control+z");
        record.undo = (await read()).s;
        await press("Control+y");
        record.redo = (await read()).s;
        await press("Control+z");
      }
      records[name] = record;
    } catch (error) {
      records[name] = { error: String(error?.message || error).split("\n")[0] };
    }
  };

  try {
    await page.goto("http://127.0.0.1:" + PORT + "/");
    await page.waitForSelector("#blocks .block-content");
    await open(false);
    initial = await read();
    records.initial = initial;
    const textWidth = await page.evaluate((ids) => {
      let total = 0;
      for (const id of ids) {
        const content = document.querySelector('#blocks .block-content[data-id="' + id + '"]');
        if (!content) continue;
        const range = document.createRange();
        range.selectNodeContents(content);
        total += range.getBoundingClientRect().width;
      }
      return Math.round(total * 2) / 2;
    }, FIXTURE_IDS);
    const sameGlyphWidths = Math.abs(textWidth - TEXT_WIDTH_BASELINE) < 1;
    result.treeOpsTextWidthEvidence = { textWidth, baseline: TEXT_WIDTH_BASELINE, sameGlyphWidths };

    // ---- Tab・Shift+Tab ----
    for (const id of ["a", "s1", "l2", "l3", "t1", "t3", "c2", "c3", "c4", "t4", "k2", "k3", "n2", "n3", "z2", "emc", "e"]) {
      await run("tab:" + id, async () => { await caretAt(id, 0); await press("Tab"); });
    }
    for (const id of ["a", "s1", "l2", "l3", "c3", "t4", "k3", "n2", "z1", "z2", "emc"]) {
      await run("shiftTab:" + id, async () => { await caretAt(id, 0); await press("Shift+Tab"); });
    }
    await run("tabThenType:l2", async () => { await caretAt("l2", 0); await press("Tab"); await page.keyboard.type("Q"); await settle(); }, { undo: false });
    await run("shiftTabThenType:c3", async () => { await caretAt("c3", 0); await press("Shift+Tab"); await page.keyboard.type("Q"); await settle(); }, { undo: false });

    // ---- Enter(末尾・頭・途中) ----
    for (const id of ["a", "l1", "s1", "l3", "t1", "t3", "c2", "c3", "c4", "t4", "k1", "k3", "n1", "n2", "z1", "z2", "e"]) {
      await run("enterEnd:" + id, async () => { await caretAt(id, "end"); await press("Enter"); });
    }
    for (const id of ["l2", "c1", "n3", "t3"]) {
      await run("enterHead:" + id, async () => { await caretAt(id, 0); await press("Enter"); });
    }
    for (const id of ["l2", "k2", "t4"]) {
      await run("enterMid:" + id, async () => { await caretAt(id, 1); await press("Enter"); });
    }

    // ---- Backspace(頭・空)・Delete(末尾) ----
    for (const id of ["l1", "s1", "l2", "l3", "t3", "c1", "c3", "c4", "t4", "k1", "k2", "k3", "n1", "n2", "n3", "z0", "z1", "em", "emc", "e"]) {
      await run("backspaceHead:" + id, async () => { await caretAt(id, 0); await press("Backspace"); });
    }
    for (const id of ["a", "l1", "s1", "l3", "t1", "t3", "c1", "c2", "c3", "c4", "t4", "k1", "k2", "k3", "n1", "n2", "n3", "z0", "z2", "em", "emc"]) {
      await run("deleteEnd:" + id, async () => { await caretAt(id, "end"); await press("Delete"); });
    }

    // ---- 矢印(見えているブロックの順) ----
    await run("arrowDownWalk", async () => {
      await caretAt("a", 0);
      const seen = [];
      for (let i = 0; i < 24; i++) {
        await press("ArrowDown");
        seen.push((await read()).caret);
      }
      records.arrowDownSeen = seen.join(" ");
    }, { undo: false });
    await run("arrowUpWalk", async () => {
      await caretAt("e", 0);
      const seen = [];
      for (let i = 0; i < 24; i++) {
        await press("ArrowUp");
        seen.push((await read()).caret);
      }
      records.arrowUpSeen = seen.join(" ");
    }, { undo: false });
    await run("arrowLeft:l2", async () => { await caretAt("l2", 0); await press("ArrowLeft"); }, { undo: false });
    await run("arrowRight:l3", async () => { await caretAt("l3", "end"); await press("ArrowRight"); }, { undo: false });
    await run("arrowLeft:c1", async () => { await caretAt("c1", 0); await press("ArrowLeft"); }, { undo: false });
    await run("arrowRight:c3", async () => { await caretAt("c3", "end"); await press("ArrowRight"); }, { undo: false });

    // ---- またぐ選択(キーボード)の削除・切り取り・コピーと貼り付け ----
    await run("crossDelete:l2-n1", async () => { await caretAt("l2", 1); await press(["Shift+ArrowDown", "Shift+ArrowDown", "Shift+ArrowDown"]); await press("Backspace"); });
    await run("crossDelete:c2-t4", async () => { await caretAt("c2", 1); await press(["Shift+ArrowDown", "Shift+ArrowDown"]); await press("Delete"); });
    await run("crossCut:s1-l3", async () => { await caretAt("s1", 1); await press(["Shift+ArrowDown", "Shift+ArrowDown", "Shift+End"]); await press("Control+x"); });
    await run("crossCopyPaste:l1-l3", async () => {
      await selectAcross("l1", "l3");
      await press("Control+c");
      await caretAt("e", "end");
      await press("Control+v");
    });
    await run("gripCopyPaste:t3", async () => {
      await selectByGrip("t3");
      await press("Control+c");
      await caretAt("n3", "end");
      await press("Control+v");
    });
    await run("gripCopyPaste:t1-into-column", async () => {
      await selectByGrip("t1");
      await press("Control+c");
      await caretAt("c4", "end");
      await press("Control+v");
    });
    await run("gripCut:l2", async () => { await selectByGrip("l2"); await press("Control+x"); });
    await run("gripDelete:t3", async () => { await selectByGrip("t3"); await press("Delete"); });
    await run("gripDelete:k2", async () => { await selectByGrip("k2"); await press("Delete"); });

    // ---- 複数選択の字下げ ----
    await run("multiTab:l2-t1", async () => { await selectAcross("l2", "t1"); await press("Tab"); });
    await run("multiShiftTab:s1-l3", async () => { await selectAcross("s1", "l3"); await press("Shift+Tab"); });
    await run("multiTab:n1-n3", async () => { await selectAcross("n1", "n3"); await press("Tab"); });
    await run("gripTab:c2", async () => { await selectByGrip("c2"); await press("Tab"); });
    await run("gripShiftTab:z1", async () => { await selectByGrip("z1"); await press("Shift+Tab"); });

    // ---- ドラッグ(上・下・深さ・列へ・列を作る) ----
    await run("drag:l3-before-a", async () => { await dragGrip("l3", "a", "before"); });
    await run("drag:a-after-l3", async () => { await dragGrip("a", "l3", "after"); });
    await run("drag:a-after-l3-deep", async () => { await dragGrip("a", "l3", "after", 180); });
    await run("drag:l1-after-e", async () => { await dragGrip("l1", "e", "after"); });
    await run("drag:t1-after-n3", async () => { await dragGrip("t1", "n3", "after"); });
    await run("drag:e-before-c1", async () => { await dragGrip("e", "c1", "before"); });
    await run("drag:k1-after-c4", async () => { await dragGrip("k1", "c4", "after"); });
    await run("drag:c4-after-e", async () => { await dragGrip("c4", "e", "after"); });
    await run("drag:a-right-of-e", async () => { await dragGrip("a", "e", "right"); });
    await run("drag:n2-right-of-k3", async () => { await dragGrip("n2", "k3", "right"); });
    await run("drag:z0-before-a", async () => { await dragGrip("z0", "a", "before"); });

    // ---- トグルの開閉 ----
    await run("toggleOpen:t1", async () => {
      await page.locator('#blocks .block[data-id="t1"] .toggle-caret').first().click();
      await settle();
    });
    await run("toggleClose:t3", async () => {
      await page.locator('#blocks .block[data-id="t3"] .toggle-caret').first().click();
      await settle();
    });
    await run("toggleCloseThenTab:t3", async () => {
      await page.locator('#blocks .block[data-id="t3"] .toggle-caret').first().click();
      await settle();
      await caretAt("t3", 0);
      await press("Tab");
    }, { undo: false });

    // ---- 提案の採用 ----
    await run("suggestionAccept", async () => {
      await page.waitForSelector("#suggest-pane .sg-section .sg-actions .sg-btn.ok", { timeout: 5000 });
      records.suggestionGhosts = (await read()).rows;
      await page.locator("#suggest-pane .sg-section").first().locator(".sg-actions .sg-btn.ok").click();
      await settle();
    }, { suggestions: true });

    // Element.moveBefore の無いブラウザ(Linux のデスクトップ版の WebKitGTK)の道: moveBefore を消したページで、行を動かす操作の一部を
    // もう一度行い、同じ結果(控えと同じ)になること(docs/render-unify-design.md §6.8 の 4)。
    await page.close();
    page = await context.newPage();
    page.on("dialog", (dialog) => dialog.accept());
    page.on("pageerror", (error) => errors.push(String(error?.message || error)));
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.addInitScript(() => { delete Element.prototype.moveBefore; });
    await page.goto("http://127.0.0.1:" + PORT + "/");
    await page.waitForSelector("#blocks .block-content");
    fixturePath = null;
    initial = null;
    await open(false);
    initial = await read();
    const noMoveBefore = {};
    const again = async (name, act, options) => {
      await run(name, act, options);
      noMoveBefore[name] = records[name];
      records[name] = undefined;
    };
    const keep = { ...records };
    await again("tab:l2", async () => { await caretAt("l2", 0); await press("Tab"); });
    await again("shiftTab:c3", async () => { await caretAt("c3", 0); await press("Shift+Tab"); });
    await again("tabThenType:l2", async () => { await caretAt("l2", 0); await press("Tab"); await page.keyboard.type("Q"); await settle(); }, { undo: false });
    await again("enterEnd:l1", async () => { await caretAt("l1", "end"); await press("Enter"); });
    await again("backspaceHead:l3", async () => { await caretAt("l3", 0); await press("Backspace"); });
    await again("drag:l3-before-a", async () => { await dragGrip("l3", "a", "before"); });
    await again("drag:e-before-c1", async () => { await dragGrip("e", "c1", "before"); });
    await again("multiTab:l2-t1", async () => { await selectAcross("l2", "t1"); await press("Tab"); });
    Object.assign(records, keep);
    const noMoveBeforeMismatch = Object.keys(noMoveBefore).filter((name) => JSON.stringify(noMoveBefore[name]) !== JSON.stringify(records[name]));
    result.treeOpsSameWithoutMoveBefore = noMoveBeforeMismatch.length === 0;
    if (noMoveBeforeMismatch.length) result.treeOpsNoMoveBeforeEvidence = noMoveBeforeMismatch.map((name) => ({ name, want: records[name], got: noMoveBefore[name] }));

    if (WRITE) {
      await writeFile(GOLDEN, JSON.stringify(records, null, 1) + "\n", "utf8");
      result.treeOpsGoldenWritten = true;
    } else if (!golden) {
      result.treeOpsGoldenMissing = false;
    } else {
      const mismatches = [];
      const names = new Set([...Object.keys(golden), ...Object.keys(records)]);
      const blocksOnly = (seen) => (typeof seen === "string" ? seen.replace(/:\d+/g, "") : seen);
      const loose = (name, value) => (!sameGlyphWidths && GLYPH_WIDTH_RECORDS.includes(name) ? blocksOnly(value) : value);
      names.forEach((name) => {
        const want = JSON.stringify(loose(name, golden[name]));
        const got = JSON.stringify(loose(name, records[name]));
        if (want !== got) mismatches.push(name);
      });
      result.treeOpsSameAsBaseline = mismatches.length === 0;
      result.treeOpsNoErrorsInOps = Object.values(records).every((record) => !record?.error);
      if (mismatches.length) {
        result.treeOpsMismatchEvidence = mismatches.slice(0, 8).map((name) => ({ name, want: golden[name], got: records[name] }));
        result.treeOpsMismatchNames = mismatches.join(" ");
      }
    }
    result.treeOpsCount = Object.keys(records).length;
    result.treeOpsNoPageErrors = errors.length === 0;
    if (errors.length) result.treeOpsPageErrors = errors.slice(0, 5);
  } finally {
    await page.close();
  }
  return result;
}
