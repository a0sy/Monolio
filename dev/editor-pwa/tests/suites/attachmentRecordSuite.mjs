// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, FONT_FIXTURE, FONT_FAMILY, OUT, PORT, editManifestInHtml, openMenu } from "../lib.mjs";

// ---- 添付の記録が中身と合わないファイルを開く・埋め込みフォントを指す <font face> を保存する ----
// 1) Issue #111: 添付の記録(sha256)が中身と合わないファイルは、黙って開けるのに保存の前の検査で毎回止まり、二度と保存できなかった。
// 2) Issue #112: 本文の html が <font face> で埋め込みフォントを指すファイルを保存すると、フォントと添付が黙って消えた。
export default async function attachmentRecordSuite({ browser }) {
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
  const openHtml = async (html, title) => {
    const path = join(OUT, "attachmentRecord-" + (opened += 1) + ".html");
    await writeFile(path, html, "utf8");
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    await fresh.waitForFunction((name) => document.querySelector("#doc-title")?.textContent === name, title, { timeout: 5000 }).catch(() => {});
    await fresh.waitForTimeout(400);
  };
  const status = () => fresh.evaluate(() => document.querySelector("#status")?.textContent || "");
  let saved = 0;
  const save = async () => {
    const download = fresh.waitForEvent("download", { timeout: 5000 }).catch(() => null);
    await fresh.keyboard.press("Control+s");
    const file = await download;
    if (!file) return null;
    const path = join(DOWNLOADS, "attachmentRecord-saved-" + (saved += 1) + ".html");
    await file.saveAs(path);
    return fresh.evaluate((text) => window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(text)), await readFile(path, "utf8"));
  };
  const typeAtEnd = async (id, text) => {
    await fresh.locator('#blocks .block-content[data-id="' + id + '"]').click();
    await fresh.keyboard.press("End");
    await fresh.keyboard.type(text);
    await fresh.waitForTimeout(150);
  };
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    // ---- 1) #111 添付の記録が中身と合わないファイル ----
    const attachmentCases = {
      zeros: (a) => ({ ...a, sha256: "0".repeat(64) }),
      missing: (a) => { const { sha256, ...rest } = a; return rest; },
      upper: (a) => ({ ...a, sha256: a.sha256.toUpperCase() }),
      size: (a) => ({ ...a, size: 999999 }),
    };
    const attachmentResults = {};
    for (const [name, mutate] of Object.entries(attachmentCases)) {
      const title = "Att " + name;
      const html = await fresh.evaluate(async (title) => {
        const fmt = window.SingleHtmlFormat;
        const attachment = await fmt.fileToAttachment(new File([new TextEncoder().encode("a,b\n1,2\n")], "data.csv", { type: "text/csv" }), "att-1");
        return { html: fmt.buildPortableHtml({ pages: [{ id: "P1", title, blocks: [{ id: "a", type: "attachment", attachmentId: "att-1" }, { id: "p", type: "paragraph", text: "本文" }] }], fonts: [], attachments: [attachment] }), sha: attachment.sha256, size: attachment.size };
      }, title);
      // 添付の記録だけを書き換える(中身はそのまま)。保存形式 2.0 の記録は manifest の attachments だけにある。
      await openHtml(editManifestInHtml(html.html, (manifest) => { manifest.attachments = manifest.attachments.map(mutate); }), title);
      const openStatus = await status();
      await typeAtEnd("p", "を編集した");
      const doc = await save();
      const savedAttachment = doc?.attachments?.[0];
      attachmentResults[name] = {
        warned: openStatus.includes("中身に合わせて直しました"),
        saved: Boolean(doc),
        sha: savedAttachment ? savedAttachment.sha256.toLowerCase() === html.sha : false,
        size: savedAttachment?.size === html.size,
        text: doc?.pages?.[0]?.blocks?.find((block) => block.id === "p")?.text,
      };
    }
    const savedOk = (r) => r.saved && r.sha && r.size && r.text === "本文を編集した";
    result.attachmentMismatchOpensWithWarningAndSaves = attachmentResults.zeros.warned && savedOk(attachmentResults.zeros)
      && attachmentResults.missing.warned && savedOk(attachmentResults.missing);
    result.attachmentUppercaseShaIsAccepted = !attachmentResults.upper.warned && savedOk(attachmentResults.upper);
    result.attachmentWrongSizeIsCorrected = savedOk(attachmentResults.size);
    result.attachmentRecordEvidence = JSON.stringify(attachmentResults);

    // ---- 2) #112 <font face> で埋め込みフォントを指すファイル ----
    const fontBytes = [...await readFile(FONT_FIXTURE)];
    await openHtml(await fresh.evaluate(async ({ fontBytes, family }) => {
      const fmt = window.SingleHtmlFormat;
      const attachment = await fmt.fileToAttachment(new File([new Uint8Array(fontBytes)], family + ".TTF", { type: "font/ttf" }), "font-att");
      return fmt.buildPortableHtml({ pages: [{ id: "P1", title: "Font face", blocks: [
        { id: "p", type: "paragraph", text: "埋め込み書体の文字", html: '<font face="' + family + '">埋め込み書体の文字</font>' },
      ] }], fonts: [{ id: "f1", family, attachmentId: "font-att" }], attachments: [attachment] });
    }, { fontBytes, family: FONT_FAMILY }), "Font face");
    const fontDoc = await save();
    result.fontFaceKeepsEmbeddedFont = fontDoc?.fonts?.length === 1 && fontDoc.fonts[0].family === FONT_FAMILY
      && fontDoc.attachments.length === 1;
    result.fontFaceEvidence = JSON.stringify({ fonts: fontDoc?.fonts, attachments: fontDoc?.attachments?.map((a) => a.name) });
    result.attachmentRecordNoPageErrors = pageErrors.length === 0;
    if (pageErrors.length) result.attachmentRecordPageErrors = pageErrors.join(" | ");
  } finally {
    await context.close();
  }
  return result;
}

