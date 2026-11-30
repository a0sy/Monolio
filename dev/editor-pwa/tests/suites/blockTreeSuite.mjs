// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- 平らな並びの決まりと番号の続き方(保存形式 2.0 の PR2。docs/format-2.0-design.md §4.2〜§4.4) ----
//   1) 番号の続き方(§4.4。ユーザー決定 2026-10-28 の案イ): 続きは「同じ親の兄弟で、見た目の深さも同じ、続いて並ぶ番号付きの項目」。
//      子(内側のブロック)では切れない(以前は番号付きの項目の子の段落の後ろで、次の項目の番号が 1 に戻った)。同じ段で間に
//      ほかのブロック(段組みも)が入ると切れる。見た目の深さが違う兄弟は別々に数える。数え方は fmt.numberedListInfo の1か所で、
//      エディタと保存HTMLの両方に効く。
//   以前は、ファイルを開くとき(documentOf)に通さず、開いていないページは描くまで直らなかった。
export default async function blockTreeSuite({ context }) {
  const page = await context.newPage();
  page.on("dialog", (dialog) => dialog.accept());
  const result = {};
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 860 });
  let saved = 0;
  const saveHtml = async () => {
    await page.evaluate(() => { window.showSaveFilePicker = undefined; });
    const download = page.waitForEvent("download");
    await page.keyboard.press("Control+s");
    const path = join(DOWNLOADS, "block-tree-" + (saved += 1) + ".html");
    await (await download).saveAs(path);
    return readFile(path, "utf8");
  };
  const openLiteral = async (doc, name) => {
    const source = join(OUT, name);
    await writeFile(source, await page.evaluate((value) => window.SingleHtmlFormat.buildPortableHtml(value), doc), "utf8");
    const chooser = page.waitForEvent("filechooser");
    await openMenu(page, "file");
    await page.locator("#menu-open-document").click();
    await (await chooser).setFiles(source);
    await page.waitForFunction((t) => document.querySelector("#doc-title")?.textContent === t, doc.pages[0].title, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(400);
  };
  const editorMarkers = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll("#blocks .block")]
    .filter((row) => row.querySelector(".numbered-marker"))
    .map((row) => [row.dataset.id, row.querySelector(".numbered-marker").textContent])));
  const savedMarkers = (html) => page.evaluate((text) => {
    const view = new DOMParser().parseFromString(text, "text/html");
    return [...view.querySelectorAll(".numbered-item .numbered-marker")].map((node) => node.textContent).join(" ");
  }, html);

  try {
    await page.goto("http://127.0.0.1:" + PORT + "/");
    await page.waitForSelector("#blocks .block-content");

    // ======== 1) 番号の続き方(関数) ========
    const rules = await page.evaluate(() => {
      const fmt = window.SingleHtmlFormat;
      const n = (id, indent = 0, extra = {}) => ({ id, type: "numbered", text: id, ...(indent ? { indent } : {}), ...extra });
      const p = (id, indent = 0, extra = {}) => ({ id, type: "paragraph", text: id, ...(indent ? { indent } : {}), ...extra });
      const marks = (blocks) => {
        const info = fmt.numberedListMarkers(blocks);
        return blocks.filter((block) => info.has(block.id)).map((block) => info.get(block.id)).join(" ");
      };
      const col = (block, group, index, width) => ({ ...block, columnGroup: group, columnIndex: index, ...(width ? { columnWidth: width } : {}) });
      return {
        // 設計 §4.4 の表の1行目: 子の段落(1 段)の後ろの b は続きの 2.(以前は 1.)
        childParagraph: marks([n("a"), p("c", 1), n("b")]),
        sameLevelBreak: marks([n("a"), p("c"), n("b")]),
        skipped: marks([n("a"), p("c", 1), n("b"), n("x", 3), n("y", 1)]),
        nestedChild: marks([n("a"), n("b", 1), { id: "u", type: "bullet", text: "u", indent: 2 }, n("d", 1), n("e")]),
        childTable: marks([n("a"), { id: "t", type: "table", indent: 1, rows: [["x"]] }, n("b")]),
        underParagraph: marks([n("a"), p("q", 1), n("b", 2), n("c", 2)]),
        columnsBreak: marks([n("a"), col(p("l"), "g", 0), col(p("r"), "g", 1), n("b")]),
        columnsChild: marks([n("a"), col(n("l", 1), "g", 0), col(n("r", 1), "g", 1), n("b")]),
        inColumn: marks([col(n("a"), "g", 0), col(p("c", 1), "g", 0), col(n("b"), "g", 0), col(n("r"), "g", 1)]),
        styleCycle: marks([n("a", 0, { listStyle: "decimal" }), n("b", 1), p("c", 2), n("d", 1), n("e")]),
        runStart: (() => {
          const info = fmt.numberedListInfo([n("a"), p("c", 1), n("b")]);
          return info.get("b")?.runStart;
        })(),
      };
    });
    result.blockTreeChildDoesNotBreak = rules.childParagraph === "1. 2." && rules.nestedChild === "1. 1.1 1.2 2." && rules.childTable === "1. 2."
      && rules.runStart === "a";
    result.blockTreeSameLevelBreaks = rules.sameLevelBreak === "1. 1." && rules.columnsBreak === "1. 1.";
    result.blockTreeDepthSeparate = rules.skipped === "1. 2. 2.1 2.1";
    result.blockTreeColumnsAndParents = rules.columnsChild === "1. 1. 1. 2." && rules.inColumn === "1. 2. 1." && rules.underParagraph === "1. 1. 2.";
    result.blockTreeStyleCycle = rules.styleCycle === "1. a. b. 2.";
    result.blockTreeRulesEvidence = rules;

    // ======== 2) 木の読み方(extraIndent・段組み) ========
    const tree = await page.evaluate(() => {
      const fmt = window.SingleHtmlFormat;
      const shape = (nodes) => nodes.map((node) => (node.columns
        ? { columns: node.columns.map((column) => ({ width: column.width, nodes: shape(column.nodes) })), depth: node.depth, extra: node.extraIndent }
        : { id: node.block.id, extra: node.extraIndent, ...(node.children.length ? { children: shape(node.children) } : {}) }));
      return {
        skipped: JSON.stringify(shape(fmt.blockTreeOf([{ id: "a", type: "paragraph" }, { id: "b", type: "paragraph", indent: 3 }, { id: "c", type: "paragraph", indent: 1 }]))),
        topSkip: JSON.stringify(shape(fmt.blockTreeOf([{ id: "a", type: "paragraph", indent: 2 }, { id: "b", type: "paragraph" }]))),
        columns: JSON.stringify(shape(fmt.blockTreeOf([
          { id: "t", type: "toggle" },
          { id: "l", type: "paragraph", indent: 1, columnGroup: "g", columnIndex: 0 },
          { id: "l2", type: "paragraph", indent: 3, columnGroup: "g", columnIndex: 0 },
          { id: "r", type: "paragraph", indent: 2, columnGroup: "g", columnIndex: 1, columnWidth: 2 },
          { id: "after", type: "paragraph", indent: 2 },
        ]))),
      };
    });
    result.blockTreeExtraIndent = tree.skipped === '[{"id":"a","extra":0,"children":[{"id":"b","extra":2},{"id":"c","extra":0}]}]'
      && tree.topSkip === '[{"id":"a","extra":2},{"id":"b","extra":0}]';
    result.blockTreeColumns = tree.columns === JSON.stringify([{ id: "t", extra: 0, children: [
      { columns: [{ width: 1, nodes: [{ id: "l", extra: 0, children: [{ id: "l2", extra: 1 }] }] }, { width: 2, nodes: [{ id: "r", extra: 1 }] }], depth: 1, extra: 0 },
      { id: "after", extra: 1 },
    ] }]);
    result.blockTreeShapeEvidence = tree;

    // ======== 3) 決まり(normalizeBlockTree) ========
    const normalized = await page.evaluate(() => {
      const fmt = window.SingleHtmlFormat;
      const blocks = [
        { id: "a", type: "paragraph", indent: 25 },
        { id: "b", type: "paragraph", indent: -2 },
        { id: "c", type: "paragraph", indent: 3 },
        { id: "g1", type: "paragraph", columnGroup: "g", columnIndex: 1, columnWidth: 2 },
        { id: "x", type: "paragraph" },
        { id: "g0", type: "paragraph", columnGroup: "g", columnIndex: 0 },
        { id: "g1b", type: "paragraph", columnGroup: "g", columnIndex: 1, columnWidth: 5 },
        { id: "solo", type: "paragraph", columnGroup: "h", columnIndex: 0 },
        ...Array.from({ length: 9 }, (_, i) => ({ id: "w" + i, type: "paragraph", columnGroup: "w", columnIndex: i })),
      ];
      fmt.normalizeBlockTree(blocks);
      return blocks.map((block) => [block.id, block.indent ?? null, block.columnGroup ?? null, block.columnIndex ?? null, block.columnWidth ?? null].join(":")).join(" ");
    });
    const expected = ["a:20:::", "b::::", "c:3:::", "g1::g:1:2", "g1b::g:1:2", "g0::g:0:1", "x::::", "solo::::"].join(" ");
    const order = normalized.split(" ").map((item) => item.split(":")[0]);
    const byId = Object.fromEntries(normalized.split(" ").map((item) => [item.split(":")[0], item]));
    result.blockTreeNormalizeIndent = byId.a === "a:20:::" && byId.b === "b::::" && byId.c === "c:3:::";
    result.blockTreeNormalizeColumns = order.slice(3, 7).join(" ") === "g0 g1 g1b x" && byId.g0 === "g0::g:0:1" && byId.g1 === "g1::g:1:2" && byId.g1b === "g1b::g:1:2"
      && byId.solo === "solo::::" && byId.w8 === "w8::w:7:1" && byId.w7 === "w7::w:7:1";
    result.blockTreeNormalizeEvidence = { normalized, expected };

    // ======== 4) エディタと保存HTML: 子の段落をはさんだ番号が続く(エディタの番号と保存HTMLの番号が同じ) ========
    await openLiteral({ fonts: [], attachments: [], pages: [{ id: "N", title: "番号の続き", blocks: [
      { id: "a", type: "numbered", text: "一つ目" },
      { id: "c", type: "paragraph", text: "一つ目の説明(子)", indent: 1 },
      { id: "b", type: "numbered", text: "二つ目" },
      { id: "b1", type: "numbered", text: "二つ目の子", indent: 1 },
      { id: "bt", type: "table", indent: 2, rows: [["x", "y"]] },
      { id: "b2", type: "numbered", text: "二つ目の子の続き", indent: 1 },
      { id: "s", type: "paragraph", text: "同じ段の段落(切る)" },
      { id: "d", type: "numbered", text: "新しい続き" },
    ] }] }, "block-tree-numbers.html");
    const markers = await editorMarkers();
    const html = await saveHtml();
    const savedList = await savedMarkers(html);
    result.blockTreeEditorNumbers = markers.a === "1." && markers.b === "2." && markers.b1 === "2.1" && markers.b2 === "2.2" && markers.d === "1.";
    result.blockTreeSavedNumbersMatch = savedList === [markers.a, markers.b, markers.b1, markers.b2, markers.d].join(" ");
    result.blockTreeEditorEvidence = { markers, savedList };

    // ======== 5) 開くとき(documentOf)に決まりを通す: 開いていない2ページ目も直っている ========
    const opened = await page.evaluate(() => {
      const fmt = window.SingleHtmlFormat;
      const manifest = {
        format: "SingleHtmlTechnicalDocument", formatVersion: "2.0",
        pages: [
          { id: "P1", title: "一", blocks: [{ id: "p1", type: "paragraph", text: "1" }] },
          { id: "P2", title: "二", blocks: [
            { id: "m", type: "paragraph", text: "間", children: [{ id: "deep", type: "paragraph", text: "深い", extraIndent: 40 }] },
            { id: "g", type: "columns", columns: [{ blocks: [{ id: "l", type: "paragraph", text: "左" }] }, { blocks: [{ id: "r", type: "paragraph", text: "右" }] }] },
            { id: "h", type: "columns", columns: [{ blocks: [{ id: "solo", type: "paragraph", text: "1列" }] }] },
          ] },
        ],
      };
      const doc = fmt.flatDocumentOf(fmt.documentOf(manifest, { chunkSize: 65536, data: {} }, null));
      return doc.pages[1].blocks.map((block) => block.id + (block.indent ? "@" + block.indent : "") + (block.columnGroup ? ":" + block.columnIndex : "")).join(" ");
    });
    result.blockTreeOpenNormalizes = opened === "m deep@20 l:0 r:1 solo";
    result.blockTreeOpenEvidence = opened;

    // ======== 6) 段組みの直後の深い兄弟(Issue #330。性質テスト roundTripPropertySuite で見つかった) ========
    // 段組みは平らな並びで子を持たないので、段組みの直後のブロックを Tab で下げると、段組みより前の兄弟の子ではなく、段組みの後ろの
    // 「字下げを飛ばした兄弟」になる(保存の木では extraIndent)。以前は開くときの兄弟の深さの決まり(flatBlocksOfTree)が、段組みより
    // 前の兄弟の深さで縛ったまま読み、保存した自分のファイルの字下げを 0 に戻して「字下げを直したブロックが 1 個」と出した。
    await openLiteral({ title: "BlockTreeAfterColumns", fonts: [], attachments: [], pages: [{ id: "PA", title: "BlockTreeAfterColumns", blocks: [
      { id: "before", type: "paragraph", text: "段組みの前" },
      { id: "cl", type: "paragraph", text: "左の列", columnGroup: "ga", columnIndex: 0 },
      { id: "cr", type: "paragraph", text: "右の列", columnGroup: "ga", columnIndex: 1 },
      { id: "after", type: "paragraph", text: "段組みの後ろ" },
    ] }] }, "block-tree-after-columns.html");
    await page.locator('#blocks .block[data-id="after"] .block-content').click();
    await page.keyboard.press("Home");
    await page.keyboard.press("Tab");
    await page.waitForTimeout(150);
    const indentOf = (id) => page.evaluate((blockId) => window.__docEditorPages.documentCopy().pages[0].blocks.find((block) => block.id === blockId)?.indent || 0, id);
    const tabbed = await indentOf("after");
    const afterColumnsHtml = await saveHtml();
    const reopenedPath = join(OUT, "block-tree-after-columns-saved.html");
    await writeFile(reopenedPath, afterColumnsHtml, "utf8");
    const chooser = page.waitForEvent("filechooser");
    await openMenu(page, "file");
    await page.locator("#menu-open-document").click();
    await (await chooser).setFiles(reopenedPath);
    await page.waitForFunction(() => (document.querySelector("#status")?.textContent || "").includes("block-tree-after-columns-saved"), null, { timeout: 5000 }).catch(() => {});
    const reopened = await indentOf("after");
    const reopenStatus = await page.evaluate(() => document.querySelector("#status")?.textContent || "");
    result.blockTreeIndentAfterColumnsKept = tabbed === 1 && reopened === 1 && !reopenStatus.includes("字下げを直した");
    result.blockTreeIndentAfterColumnsEvidence = { tabbed, reopened, reopenStatus };

    result.blockTreeNoPageErrors = errors.length === 0;
    result.blockTreePageErrors = JSON.stringify(errors.slice(0, 5));
  } finally {
    await page.close();
  }
  return result;
}
