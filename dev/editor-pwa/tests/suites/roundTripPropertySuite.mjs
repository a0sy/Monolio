// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";
import { randomDocument, shrinkDocument } from "../randomDocument.mjs";
import { CANON_SOURCE, differences } from "./format2Suite.mjs";

// ---- 保存→開き直しの往復の性質テスト(Issue #330) ----
// 人が考えた文書(format2Suite・format2CoverageSuite)ではなく、種(seed)から作ったランダムな文書(tests/randomDocument.mjs)で、「保存して開き直すと同じ文書に戻る」を確かめる。人が考えた入力は、コードを書いた側と同じ思い込みを持つので、端の組み合わせを拾えない。
// 期待はテストの側で決まりから作る(document-format.js の normalizeBlockTree を使うと、同じ間違いが期待にも入って隠れる)。
// 画面(メモリ上)の文書も見るのは、保存→開き直しの結果だけを見ると、開くときの無害化で不具合が隠れるため(CLAUDE.md 必ず守ること 8)。
// 種は既定で決まった並び(毎回同じ文書。全テストの合否が揺れない)。探すときは環境変数で変える(CLAUDE.md「テスト」)。
const FIRST_SEED = Number(process.env.MONOLIO_PROPERTY_SEED || 330001);
const RUNS = Number(process.env.MONOLIO_PROPERTY_RUNS || 300);
const APP_RUNS = Number(process.env.MONOLIO_PROPERTY_APP_RUNS || 12);

// 開くときの決まりだけを元の文書に当てた形(期待)。決まりは CLAUDE.md・document-format.js の MAX_INDENT・MAX_COLUMNS の注記:
//   - 字下げは整数の 0〜maxIndent(0 は持たない)
//   - 段組みの組: 列の番号を小さい順に 0,1,2… と詰め、maxColumns 列目より右は最後の列へ寄せる。列が1つだけの組は段組みを外す。
//     列の幅はその列の最初のブロックの値(正の数でなければ 1)を列の全員に。組のブロックは、組の最初のブロックの位置に、列の順(列の中は元の順)で並べる。
// ページの中で文字として new Function に渡すので、外の変数を使わない。
function expectedOf(doc, maxIndent, maxColumns) {
  const copy = JSON.parse(JSON.stringify(doc));
  const widthOf = (value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 1);
  copy.pages.forEach((page) => {
    page.blocks.forEach((block) => {
      if (block.indent === undefined) return;
      const level = Math.max(0, Math.min(maxIndent, Math.floor(Number(block.indent)) || 0));
      if (level) block.indent = level;
      else delete block.indent;
    });
    const groups = [...new Set(page.blocks.map((block) => block.columnGroup).filter(Boolean))];
    groups.forEach((group) => {
      const members = page.blocks.map((block, index) => ({ block, index })).filter((entry) => entry.block.columnGroup === group);
      const numbers = [...new Set(members.map((entry) => entry.block.columnIndex || 0))].sort((a, b) => a - b);
      if (numbers.length < 2) {
        members.forEach(({ block }) => { delete block.columnGroup; delete block.columnIndex; delete block.columnWidth; });
        return;
      }
      const widths = new Map();
      members.forEach(({ block }) => {
        const column = Math.min(numbers.indexOf(block.columnIndex || 0), maxColumns - 1);
        if (!widths.has(column)) widths.set(column, widthOf(block.columnWidth));
        block.columnIndex = column;
      });
      members.forEach(({ block }) => { block.columnWidth = widths.get(block.columnIndex); });
      const first = members[0].index;
      const ordered = [...members].sort((a, b) => a.block.columnIndex - b.block.columnIndex || a.index - b.index).map((entry) => entry.block);
      page.blocks = page.blocks.filter((block) => block.columnGroup !== group);
      page.blocks.splice(first, 0, ...ordered);
    });
  });
  return copy;
}

async function materialize(page, generated) {
  return page.evaluate(async ({ doc, attachmentSpecs }) => {
    const fmt = window.SingleHtmlFormat;
    const attachments = [];
    for (const spec of attachmentSpecs) {
      let file;
      if (spec.image) {
        const canvas = document.createElement("canvas");
        canvas.width = 12;
        canvas.height = 8;
        canvas.getContext("2d").fillRect(0, 0, 6, 4);
        file = new File([await new Promise((resolve) => canvas.toBlob(resolve, "image/png"))], spec.name, { type: spec.mime });
      } else {
        file = new File([spec.text], spec.name, { type: spec.mime });
      }
      attachments.push(await fmt.fileToAttachment(file, spec.id));
    }
    return { ...doc, attachments };
  }, generated);
}

const CANON_WITH_SOURCE = `(canon) => (fmt, doc) => {
  const out = canon(fmt, doc);
  if (out && !Array.isArray(out)) {
    const settings = Object.fromEntries(Object.entries(out.settings || {}).filter(([, value]) => value !== false && value !== undefined));
    out.settings = Object.keys(settings).length ? settings : null;
  }
  return out;
}`;

async function checkPure(page, doc0) {
  return page.evaluate(({ doc0, canonSource, canonWithSource, expectedSource }) => {
    const fmt = window.SingleHtmlFormat;
    const canonWith = new Function("return " + canonWithSource)();
    const copy = (value) => JSON.parse(JSON.stringify(value));
    const canon = canonWith(new Function("fmt", "doc", canonSource));
    const expectedOf = new Function("return " + expectedSource)();
    const withoutChunks = (doc) => copy({ ...doc, attachments: (doc.attachments || []).map(({ chunks, ...rest }) => rest) });
    const errors = [];
    const reread = (inner) => {
      let manifest = null;
      const html = fmt.buildPortableHtml(inner, { onManifest: (value) => { manifest = value; } });
      const read = fmt.readPortableHtml(html);
      const { formatVersion, treeRepairs, legacyImport, ...opened } = fmt.flatDocumentOf(fmt.documentOf(read.manifest, read.attachmentStore, read.parsed));
      return { manifest: copy(manifest), inner: opened, treeRepairs: treeRepairs || 0 };
    };
    let first;
    let second;
    let third;
    try {
      first = reread(copy(doc0));
      second = reread(copy(first.inner));
      third = reread(copy(second.inner));
    } catch (error) {
      return { threw: String(error && error.stack || error).slice(0, 400) };
    }
    const expected = expectedOf(doc0, fmt.MAX_INDENT, fmt.MAX_COLUMNS);
    const blocksOf = (doc) => doc.pages.map((item) => item.blocks.map((block) => block.id));
    return {
      expected: canon(fmt, expected),
      first: canon(fmt, first.inner),
      inner1: withoutChunks(first.inner),
      inner2: withoutChunks(second.inner),
      // 1回目の書き出しは生成した文書(上限超えを含む)から書くので比べない。読み込んだ文書を書く 2回目・3回目が同じなら冪等
      manifest2: second.manifest,
      manifest3: third.manifest,
      treeRepairs: first.treeRepairs,
      expectedIds: blocksOf(expected),
      firstIds: blocksOf(first.inner),
      overLimit: first.inner.pages.some((item) => item.blocks.some((block) => (block.indent || 0) > fmt.MAX_INDENT || (block.columnIndex || 0) >= fmt.MAX_COLUMNS)),
      errors,
    };
  }, { doc0, canonSource: CANON_SOURCE, canonWithSource: CANON_WITH_SOURCE, expectedSource: expectedOf.toString() });
}

function pureFindings(pure) {
  if (pure.threw) return { roundTrip: ["例外: " + pure.threw], idempotent: [], rules: [] };
  return {
    roundTrip: differences(pure.expected, pure.first),
    idempotent: [...differences(pure.inner1, pure.inner2), ...differences(pure.manifest2, pure.manifest3).map((line) => "manifest" + line)],
    rules: [
      ...(JSON.stringify(pure.expectedIds) === JSON.stringify(pure.firstIds) ? [] : ["ブロックの並び: " + differences(pure.expectedIds, pure.firstIds).join(" / ")]),
      ...(pure.overLimit ? ["上限を超えた字下げ・列が残った"] : []),
      ...(pure.treeRepairs ? ["保存したファイルの木を直した(" + pure.treeRepairs + " 個)"] : []),
    ],
  };
}
function coverageOf(seeds) {
  const count = { indentOverLimit: 0, indentSkipped: 0, columnsOverLimit: 0, columnNumberGap: 0, columnsInToggle: 0, columnWidthRatio: 0,
    multiPage: 0, mergedCells: 0, formula: 0, richText: 0, trailingNewline: 0, scriptClose: 0, emptyText: 0, attachment: 0, sourceTypes: 0 };
  const toggle = (type) => type === "toggle" || type.startsWith("toggleHeading");
  seeds.forEach((seed) => {
    const { doc } = randomDocument(seed, { overLimit: seed % 4 === 0 });
    const blocks = doc.pages.flatMap((page) => page.blocks);
    const has = (key, test) => { if (test) count[key] += 1; };
    has("indentOverLimit", blocks.some((block) => (block.indent || 0) > 20));
    has("indentSkipped", doc.pages.some((page) => page.blocks.some((block, index) => index && (block.indent || 0) - (page.blocks[index - 1].indent || 0) >= 2)));
    const groups = new Map();
    blocks.filter((block) => block.columnGroup).forEach((block) => groups.set(block.columnGroup, [...(groups.get(block.columnGroup) || []), block]));
    const numbers = [...groups.values()].map((members) => [...new Set(members.map((block) => block.columnIndex))].sort((a, b) => a - b));
    has("columnsOverLimit", numbers.some((list) => list.length > 8));
    has("columnNumberGap", numbers.some((list) => list.some((value, index) => value !== index)));
    has("columnWidthRatio", [...groups.values()].some((members) => new Set(members.map((block) => block.columnWidth)).size > 1));
    has("columnsInToggle", doc.pages.some((page) => page.blocks.some((block, index) => block.columnGroup && (block.indent || 0) > 0
      && page.blocks.slice(0, index).reverse().find((item) => !item.columnGroup && (item.indent || 0) < (block.indent || 0)) && toggle(page.blocks.slice(0, index).reverse().find((item) => !item.columnGroup && (item.indent || 0) < (block.indent || 0)).type))));
    has("multiPage", doc.pages.length > 1);
    has("mergedCells", blocks.some((block) => (block.rows || []).flat().some((cell) => cell.covered)));
    has("formula", blocks.some((block) => (block.rows || []).flat().some((cell) => String(cell.text).startsWith("="))));
    has("richText", blocks.some((block) => block.html));
    has("trailingNewline", blocks.some((block) => String(block.text).endsWith("\n") || String(block.html || "").endsWith("<br>")));
    has("scriptClose", JSON.stringify(doc).includes("</script>"));
    has("emptyText", blocks.some((block) => block.text === "" && !block.html && block.type === "paragraph"));
    has("attachment", blocks.some((block) => block.type === "attachment"));
    has("sourceTypes", ["code", "math", "mermaid", "chart"].every((type) => blocks.some((block) => block.type === type)));
  });
  return count;
}
const failed = (findings) => Object.values(findings).some((list) => list.length);

export default async function roundTripPropertySuite({ context }) {
  const result = {};
  const page = await context.newPage();
  const pageErrors = [];
  page.on("dialog", (dialog) => dialog.accept());
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto("http://127.0.0.1:" + PORT + "/");
  await page.waitForSelector("#blocks .block-content");

  const failures = [];
  const counts = { roundTrip: 0, idempotent: 0, rules: 0, app: 0 };
  const seeds = Array.from({ length: RUNS }, (_, index) => FIRST_SEED + index);
  let opened = 0;
  let saved = 0;
  try {
    // ---- 1)〜3) 関数だけで、たくさんの文書 ----
    for (const seed of seeds) {
      const generated = randomDocument(seed, { overLimit: seed % 4 === 0 });
      const doc0 = await materialize(page, generated);
      const findings = pureFindings(await checkPure(page, doc0));
      if (!failed(findings)) continue;
      Object.entries(findings).forEach(([key, list]) => { if (list.length) counts[key] += 1; });
      // 縮小: 同じ性質が落ちるあいだ小さくする(最初の数件だけ。時間を使いすぎない)
      let smallest = generated;
      if (failures.length < 3) {
        // 同じ性質が、同じ形の違い(道筋の数字と値を除いた形)で落ちるあいだだけ小さくする(別の違いへ逃げないように)
        const shapeOf = (line) => line.replace(/\[\d+\]/g, "[]").replace(/:.*$/, "");
        const kind = Object.keys(findings).find((key) => findings[key].length);
        const shape = shapeOf(findings[kind][0]);
        smallest = await shrinkDocument(generated, async (candidate) => {
          const again = pureFindings(await checkPure(page, await materialize(page, candidate)));
          return again[kind].some((line) => shapeOf(line) === shape);
        });
      }
      const smallestFindings = pureFindings(await checkPure(page, await materialize(page, smallest)));
      failures.push({ seed, overLimit: seed % 4 === 0, findings, smallest: smallest.doc, smallestAttachments: smallest.attachmentSpecs, smallestFindings });
    }

    // ---- 4) アプリで開いて、画面(メモリ上)の文書と、Ctrl+S で保存したファイル ----
    const openInApp = async (doc0) => {
      const name = "round-trip-property-" + (opened += 1) + ".html";
      const path = join(OUT, name);
      await writeFile(path, await page.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), doc0), "utf8");
      const chooser = page.waitForEvent("filechooser");
      await openMenu(page, "file");
      await page.locator("#menu-open-document").click();
      await (await chooser).setFiles(path);
      await page.waitForFunction((file) => (document.querySelector("#status")?.textContent || "").includes(file), name, { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(200);
    };
    const saveInApp = async () => {
      await page.evaluate(() => { window.showSaveFilePicker = undefined; });
      const download = page.waitForEvent("download", { timeout: 10000 }).catch(() => null);
      await page.keyboard.press("Control+s");
      const file = await download;
      if (!file) return null;
      const path = join(DOWNLOADS, "round-trip-property-saved-" + (saved += 1) + ".html");
      await file.saveAs(path);
      return readFile(path, "utf8");
    };
    const appChecks = [];
    for (const seed of seeds.slice(0, APP_RUNS)) {
      const doc0 = await materialize(page, randomDocument(seed, { overLimit: seed % 4 === 0 }));
      const errorsBefore = pageErrors.length;
      await openInApp(doc0);
      const memory = await page.evaluate(() => window.__docEditorPages.documentCopy());
      const html = await saveInApp();
      const compared = await page.evaluate(({ doc0, memory, html, canonSource, canonWithSource, expectedSource }) => {
        const fmt = window.SingleHtmlFormat;
        const canon = new Function("return " + canonWithSource)()(new Function("fmt", "doc", canonSource));
        const expectedOf = new Function("return " + expectedSource)();
        const savedDoc = html ? fmt.flatDocumentOf(fmt.parsePortableHtml(html)) : null;
        return { expected: canon(fmt, expectedOf(doc0, fmt.MAX_INDENT, fmt.MAX_COLUMNS)), memory: canon(fmt, memory), saved: savedDoc ? canon(fmt, savedDoc) : null };
      }, { doc0, memory, html, canonSource: CANON_SOURCE, canonWithSource: CANON_WITH_SOURCE, expectedSource: expectedOf.toString() });
      const memoryDiff = differences(compared.expected, compared.memory);
      const savedDiff = compared.saved ? differences(compared.expected, compared.saved) : ["保存できなかった"];
      const errors = pageErrors.slice(errorsBefore);
      const ok = memoryDiff.length === 0 && savedDiff.length === 0 && errors.length === 0;
      appChecks.push(ok);
      if (!ok) {
        counts.app += 1;
        failures.push({ seed, app: true, memoryDiff, savedDiff, errors: errors.slice(0, 3) });
      }
    }

    result.roundTripPropertyRan = seeds.length >= 1 && appChecks.length === Math.min(APP_RUNS, seeds.length);
    result.roundTripPropertyBackToSame = counts.roundTrip === 0;
    result.roundTripPropertyIdempotent = counts.idempotent === 0;
    result.roundTripPropertyLimitsKeepBlocks = counts.rules === 0;
    result.roundTripPropertyAppMemorySame = counts.app === 0;
    result.roundTripPropertySeeds = seeds.length ? seeds[0] + "〜" + seeds[seeds.length - 1] + "(アプリで " + appChecks.length + " 件)" : "";
    result.roundTripPropertyFailures = JSON.stringify(failures.slice(0, 5));
    const made = coverageOf(seeds);
    result.roundTripPropertyCoverage = made;
    result.roundTripPropertyCoversCases = Object.values(made).every((count) => count > 0);
  } finally {
    await page.close();
  }
  return result;
}
