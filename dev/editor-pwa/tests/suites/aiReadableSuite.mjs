// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, flatBlocksOf, manifestOfHtml, openMenu } from "../lib.mjs";

// ---- AI が読みやすい保存の形(v226。形式 0.8.9) ----
// ユーザー「AIにこのHTMLを大量に読ませる構成を作りたい…人間用とAI用はあくまで表示が違うだけで内容の意味などは変わらないようにしたい」
// 「原理的には1つでいい」→ 写しを増やさず、中身の正(manifest の JSON)をファイルの先頭へ寄せ、図の絵の重複(manifest と本文の両方に
// 入っていた SVG)をやめて本文の1か所だけにした。表の計算結果・図表と見出しの番号は、人間用の表示と同じ値を derived として添える
// (開くときは捨てる)。先頭の注釈は「AI の方へ」ではなく、ファイルの構成の事実だけを英語で(ユーザー決定)。
export default async function aiReadableSuite({ context }) {
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  await fresh.setViewportSize({ width: 1280, height: 800 });
  const result = {};
  let saved = 0;
  const openLiteral = async (literal, name) => {
    const path = join(OUT, name);
    await writeFile(path, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    await fresh.waitForFunction((title) => document.querySelector("#doc-title")?.textContent === title, literal.pages[0].title, { timeout: 5000 }).catch(() => {});
    await fresh.waitForTimeout(400);
  };
  const saveHtml = async () => {
    const download = fresh.waitForEvent("download");
    await fresh.keyboard.press("Control+s");
    const path = join(DOWNLOADS, "ai-readable-" + (saved += 1) + ".html");
    await (await download).saveAs(path);
    return readFile(path, "utf8");
  };
  const literal = { settings: { headingNumbers: true }, pages: [{ id: "AI", title: "AI 読み", blocks: [
    { id: "h1", type: "heading1", text: "売上" },
    { id: "h2", type: "heading2", text: "月別" },
    { id: "t1", type: "table", caption: "月別の売上", rows: [
      [{ text: "月" }, { text: "A" }, { text: "B" }, { text: "合計" }],
      [{ text: "1月" }, { text: "120" }, { text: "80" }, { text: "=B2+C2" }],
      [{ text: "2月" }, { text: "150" }, { text: "95" }, { text: "=B3+C3" }],
    ] },
    { id: "c1", type: "chart", caption: "売上のグラフ", text: 'table(id="t1")\nbar(A2:A3, B2:B3, label="A")' },
    { id: "m1", type: "mermaid", caption: "流れ", text: "flowchart LR\n  P[受注] --> Q[出荷]" },
    { id: "p1", type: "paragraph", text: "表は 表1 を参照。", html: '表は <span class="figure-ref" data-ref="t1">表1</span> を参照。' },
  ] }], fonts: [], attachments: [] };
  try {
    await fresh.goto("http://127.0.0.1:" + PORT + "/");
    await fresh.waitForSelector("#blocks .block-content");
    await openLiteral(literal, "ai-readable-source.html");
    await fresh.waitForFunction(() => document.querySelector("#blocks .block.type-mermaid svg") && document.querySelector("#blocks .block.type-chart .doc-chart-canvas svg"), null, { timeout: 20000 }).catch(() => {});
    await fresh.waitForTimeout(300);
    const html = await saveHtml();
    const info = await fresh.evaluate((text) => {
      const view = new DOMParser().parseFromString(text, "text/html");
      const manifestNode = view.querySelector("#document-manifest");
      const table = view.querySelector("table.doc-table");
      return {
        manifestInHead: manifestNode.parentElement?.tagName === "HEAD",
        bodySvgFor: [...view.querySelectorAll("[data-svg-for]")].map((node) => node.getAttribute("data-svg-for") + ":" + Boolean(node.querySelector(":scope > svg"))),
        tableShown: [...table.querySelectorAll("tr")].map((row) => [...row.children].map((cell) => cell.textContent)),
        captionsShown: [...view.querySelectorAll(".doc-caption-label")].map((node) => node.textContent.replace(/[:：]\s*$/, "")),
        headingNumbersShown: [...view.querySelectorAll(".heading-number")].map((node) => node.textContent),
      };
    }, html);
    const savedManifest = manifestOfHtml(html);
    info.blocks = Object.fromEntries(flatBlocksOf(savedManifest).map((block) => [block.id, { ...block, derived: savedManifest.derived?.blocks?.[block.id] }]));
    const cellText = (cell) => (cell && typeof cell === "object" ? cell.text : cell);
    const manifestAt = html.indexOf('id="document-manifest"');
    result.aiLayoutNoteAtTop = html.startsWith("<!doctype html>\n<!--\nMonolio document") && !/For AI|AI の方へ/.test(html.slice(0, manifestAt));
    result.aiManifestBeforeStyleAndBody = info.manifestInHead && manifestAt < html.indexOf("<style>") && manifestAt < html.indexOf("<body>");
    result.aiManifestHasNoDiagramPictures = !("mermaidSvg" in info.blocks.m1) && !("chartSvg" in info.blocks.c1)
      && JSON.stringify(info.blocks).indexOf("<svg") < 0
      && info.bodySvgFor.includes("m1:true") && info.bodySvgFor.includes("c1:true");
    result.aiDerivedTableValuesMatchView = JSON.stringify(info.blocks.t1.derived?.values) === JSON.stringify(info.tableShown)
      && info.blocks.t1.derived.values[1][3] === "200" && cellText(info.blocks.t1.rows[1][3]) === "=B2+C2"
      && Object.keys(savedManifest).at(-1) === "derived" && !JSON.stringify(savedManifest.pages).includes('"derived"');
    result.aiDerivedLabelsMatchView = [info.blocks.t1, info.blocks.c1, info.blocks.m1].map((block) => block.derived?.label).join(",") === "表1,図1,図2"
      && ["表1", "図1", "図2"].every((label) => info.captionsShown.includes(label));
    result.aiDerivedHeadingNumbersMatchView = info.blocks.h1.derived?.number === "1" && info.blocks.h2.derived?.number === "1.1"
      && info.headingNumbersShown.join(",") === "1,1.1";
    result.aiReadableEvidence = { bodySvgFor: info.bodySvgFor, captions: info.captionsShown, headings: info.headingNumbersShown, values: info.blocks.t1.derived?.values };

    const reopened = await fresh.evaluate((text) => {
      const parsed = window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(text));
      const blocks = parsed.pages.flatMap((page) => page.blocks);
      const byId = Object.fromEntries(blocks.map((block) => [block.id, block]));
      return {
        noDerived: blocks.every((block) => !("derived" in block)),
        mermaidSvg: String(byId.m1.mermaidSvg || "").startsWith("<svg"),
        chartSvg: String(byId.c1.chartSvg || "").startsWith("<svg"),
      };
    }, html);
    result.aiOpenDropsDerivedAndTakesPicturesFromBody = reopened.noDerived && reopened.mermaidSvg && reopened.chartSvg;
    const forged = html.replace('"200"', '"999"');
    const forgedPath = join(OUT, "ai-readable-forged.html");
    await writeFile(forgedPath, forged, "utf8");
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(forgedPath);
    await fresh.waitForTimeout(800);
    const resaved = await saveHtml();
    const resavedValue = manifestOfHtml(resaved).derived?.blocks?.t1?.values?.[1]?.[3];
    result.aiForgedDerivedIsRecomputed = forged.includes('"999"') && resavedValue === "200";

    //    HTML の書き方(outerHTML)で取り出すと <br> が閉じずに XML として読めず、絵が空になっていた(作っている途中に見つけた)。
    //    無害化で foreignObject は中身ごと捨て、残りの絵は使う。
    result.aiBodyPictureWithHtmlPartsSurvives = await fresh.evaluate(() => {
      const fmt = window.SingleHtmlFormat;
      const plain = '<svg xmlns="http://www.w3.org/2000/svg" id="pagelith-mermaid-fo" viewBox="0 0 10 10"><text x="1" y="5">KEEP</text></svg>';
      const tampered = '<svg xmlns="http://www.w3.org/2000/svg" id="pagelith-mermaid-fo" viewBox="0 0 10 10"><foreignObject width="5" height="5"><div xmlns="http://www.w3.org/1999/xhtml">x<br>y</div></foreignObject><text x="1" y="5">KEEP</text></svg>';
      const html = fmt.buildPortableHtml({ pages: [{ id: "F", title: "Fo", blocks: [{ id: "fm", type: "mermaid", text: "flowchart LR\n  A --> B", mermaidSvg: plain }] }], fonts: [], attachments: [] })
        .replace(/(data-svg-for="fm">)<svg[\s\S]*?<\/svg>/, (match, open) => open + tampered);
      const parsed = String(fmt.flatDocumentOf(fmt.parsePortableHtml(html)).pages[0].blocks[0].mermaidSvg || "");
      return html.includes("<br>") && parsed.includes("KEEP") && !parsed.includes("foreignObject");
    });

    // 7) 全角の「＝」や先頭に空白のある式しか無い表にも、計算結果(derived.values)を添える。式かどうかの判定がアプリ
    //    (isTableFormula。trim して全角も扱う)と違い、半角の「=」で始まるセルが無い表には values が付かなかった(v226 の確認で発見)
    // 8) 一度も画面に出していないページの表も、整えた形(行の長さをそろえた形)で manifest に書く。manifest を本文より先に
    //    組み立てたため、整える前の rows が書かれ、本文の表示・2回目の保存と食い違っていた(v226 の確認で発見)
    const quirky = { pages: [
      { id: "Q1", title: "全角の式", blocks: [
        { id: "qt", type: "table", caption: "全角", rows: [[{ text: "x" }, { text: "＝1+2" }], [{ text: "y" }, { text: " =3+4" }]] },
      ] },
      { id: "Q2", title: "見ていないページ", blocks: [
        { id: "rt", type: "table", rows: [[{ text: "a" }, { text: "b" }, { text: "c" }], [{ text: "d" }]] },
      ] },
    ], fonts: [], attachments: [] };
    await openLiteral(quirky, "ai-readable-quirky.html");
    const quirkyHtml = await saveHtml();
    const quirkyManifest = manifestOfHtml(quirkyHtml);
    const quirkyBlocks = Object.fromEntries(flatBlocksOf(quirkyManifest).map((block) => [block.id, block]));
    const quirkyInfo = { values: quirkyManifest.derived?.blocks?.qt?.values, rowLengths: quirkyBlocks.rt.rows.map((row) => row.length) };
    result.aiDerivedValuesForFullWidthFormulas = JSON.stringify(quirkyInfo.values) === JSON.stringify([["x", "3"], ["y", "7"]]);
    result.aiManifestTablesAreNormalized = JSON.stringify(quirkyInfo.rowLengths) === JSON.stringify([3, 3]);
    result.aiQuirkyEvidence = quirkyInfo;
    return result;
  } finally {
    await fresh.close();
  }
}
