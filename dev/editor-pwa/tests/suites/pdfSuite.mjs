// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, PORT, manifestOfHtml, innerDocOfHtml, waitUntil, seedStarterBlocks } from "../lib.mjs";
import { partLook, sameLook } from "../parity.mjs";

// ---- PDF の添付をその場で見る(v277。形式 0.8.19) ----
// ユーザー「PDF をダウンロードせずに、その場で開いて閲覧できる機能がほしい」「動画みたいに…選べるようにしてほしい」「両方できるようにしたい」。
// 見本と中で読むは PDF ビューアの上の黒い帯を出さない(ユーザー「上の黒い道具の帯」がいや)。

function makePdf(texts) {
  const objects = [];
  const pageIds = texts.map((_, i) => 4 + i * 2);
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = "<< /Type /Pages /Kids [" + pageIds.map((id) => id + " 0 R").join(" ") + "] /Count " + texts.length + " >>";
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  texts.forEach((text, i) => {
    const stream = "BT /F1 28 Tf 72 720 Td (" + text + ") Tj ET";
    objects[4 + i * 2] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents " + (5 + i * 2) + " 0 R >>";
    objects[5 + i * 2] = "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream";
  });
  let out = "%PDF-1.4\n";
  const offsets = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = out.length;
    out += id + " 0 obj\n" + objects[id] + "\nendobj\n";
  }
  const xref = out.length;
  out += "xref\n0 " + objects.length + "\n0000000000 65535 f \n" + offsets.slice(1).map((offset) => String(offset).padStart(10, "0") + " 00000 n \n").join("");
  out += "trailer\n<< /Size " + objects.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return Buffer.from(out, "latin1");
}

const PDF_VIEWER_FRAME = /^chrome-extension:\/\/mhjfbmdgcfjbbpaeojofohoefgiehjai\//;

export default async function pdfSuite({ context }) {
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  await fresh.setViewportSize({ width: 1280, height: 860 });
  const result = {};
  const errors = [];
  fresh.on("pageerror", (error) => errors.push(error.message));
  // この環境に PDF ビューアがあるか(クラウドの chromium には無いことがある)。無ければ、画面の作りの確かめのために「ある」ことにし、
  // ビューアが実際に描くかの確かめ(pdfViewerRendersInFrame)は証拠だけにする。
  const realViewer = await fresh.evaluate(() => navigator.pdfViewerEnabled);
  if (realViewer === false) await fresh.addInitScript(() => Object.defineProperty(Navigator.prototype, "pdfViewerEnabled", { get: () => true, configurable: true }));
  let saved = 0;
  const saveHtml = async () => {
    await fresh.evaluate(() => { window.showSaveFilePicker = undefined; });
    const download = fresh.waitForEvent("download");
    await fresh.keyboard.press("Control+s");
    const path = join(DOWNLOADS, "pdf-" + (saved += 1) + ".html");
    await (await download).saveAs(path);
    return { path, html: await readFile(path, "utf8") };
  };
  const manifestOf = (html) => innerDocOfHtml(fresh, html);
  const openMenu = async (blockId, query) => {
    const row = fresh.locator('#blocks .block[data-id="' + blockId + '"]');
    await row.hover();
    await row.locator(".drag-grip").click();
    await fresh.waitForTimeout(200);
    await fresh.keyboard.type(query);
    await fresh.waitForTimeout(200);
    return fresh.evaluate(() => [...document.querySelectorAll("#block-menu button, #block-menu [role=menuitem]")].map((node) => node.textContent));
  };
  const chooseMenu = async (text) => {
    await fresh.locator("#block-menu button, #block-menu [role=menuitem]").filter({ hasText: text }).first().click();
    await fresh.waitForTimeout(300);
  };
  const cardState = (id) => fresh.evaluate((blockId) => {
    const row = document.querySelector('#blocks .block[data-id="' + blockId + '"]');
    const card = row?.querySelector(":is(.image-attachment, .attachment)");
    const frame = card?.querySelector(".pdf-frame > iframe");
    const stage = card?.querySelector(":scope > :is(img, video, .pdf-frame)");
    return {
      view: card?.dataset.pdfView || (card?.matches?.("section.attachment") ? "file" : null),
      src: frame?.getAttribute("src") || "",
      pointer: frame ? getComputedStyle(frame).pointerEvents : null,
      frameHeight: frame ? Math.round(card.querySelector(".pdf-frame").getBoundingClientRect().height) : 0,
      stageWidth: stage ? Math.round(stage.getBoundingClientRect().width) : 0,
      cardWidth: card ? Math.round(card.getBoundingClientRect().width) : 0,
      width: card?.style.getPropertyValue("--image-width") ? String(parseFloat(card.style.getPropertyValue("--image-width"))) : null,
      hint: Boolean(card?.querySelector(".pdf-open-hint")),
      note: card?.querySelector(".video-unplayable")?.textContent || "",
      download: Boolean(card?.querySelector("button[data-download]")),
    };
  }, id);
  try {
    await fresh.goto("http://127.0.0.1:" + PORT + "/");
    await fresh.waitForSelector("#blocks .block-content");
    await seedStarterBlocks(fresh);
    const pdf = makePdf(["Test report page 1", "Page 2"]);

    await fresh.locator(".block-content").nth(1).click();
    await fresh.keyboard.press("End");
    await fresh.locator("#attach-input").setInputFiles({ name: "試験成績書.pdf", mimeType: "application/pdf", buffer: pdf });
    await waitUntil(fresh, "PDF の見本の枠が出る", () => document.querySelector(".pdf-attachment .pdf-frame > iframe[src]"), null, { soft: true });
    const blockId = await fresh.evaluate(() => document.querySelector(".pdf-attachment")?.closest(".block")?.dataset.id);
    const preview = await cardState(blockId);
    const blobType = await fresh.evaluate(async (src) => (src ? (await (await fetch(src.split("#")[0])).blob()).type : ""), preview.src);
    result.pdfPreviewByDefault = Boolean(blockId) && preview.view === "preview" && preview.src.startsWith("blob:") && preview.src.includes("#toolbar=0")
      && preview.src.includes("navpanes=0") && blobType === "application/pdf" && preview.pointer === "none" && preview.width === "35" && preview.hint
      && Math.abs(preview.stageWidth / preview.cardWidth - 0.35) < 0.03 && preview.frameHeight > preview.stageWidth * 1.3;
    result.pdfPreviewEvidence = { ...preview, blobType };
    // ビューアのフレームは少し遅れて現れる。待ってもアプリのフレームに現れないときは、アプリを介さずに同じ PDF を iframe に入れて
    // 試す。それでも現れないなら環境のせい(headless の chromium は navigator.pdfViewerEnabled が true でも、内蔵ビューアを持たないことがある。
    // Issue #267)なので skipped、試しでは現れるのにアプリで現れないなら、アプリの不具合として不合格にする。
    const viewerShown = async (page) => {
      for (let waited = 0; waited < 4000; waited += 250) {
        if (page.frames().some((frame) => PDF_VIEWER_FRAME.test(frame.url()))) return true;
        await page.waitForTimeout(250);
      }
      return false;
    };
    if (realViewer === false) result.pdfViewerRendersInFrame = "skipped: この環境に PDF ビューアが無い(navigator.pdfViewerEnabled が false)";
    else if (await viewerShown(fresh)) result.pdfViewerRendersInFrame = true;
    else {
      const probe = await context.newPage();
      await probe.goto("http://127.0.0.1:" + PORT + "/robots-probe-" + Date.now()).catch(() => {});
      await probe.evaluate((base64) => {
        const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
        const frame = document.createElement("iframe");
        frame.src = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
        document.body.append(frame);
      }, pdf.toString("base64"));
      const environmentCanRender = await viewerShown(probe);
      await probe.close();
      result.pdfViewerRendersInFrame = environmentCanRender
        ? false
        : "skipped: この環境の chromium は PDF ビューアを描けない(アプリを介さない iframe でもビューアのフレームが現れない)";
    }

    await fresh.locator('#blocks .block[data-id="' + blockId + '"] .image-attachment > :is(img, video, .pdf-frame)').click();
    await fresh.waitForTimeout(500);
    // 画面は保存HTMLと同じ作り(.doc-pdf-view。fmt.pdfViewHtml。Issue #268)。画像の拡大表示(#image-lightbox)は使わない
    const opened = await fresh.evaluate(() => {
      const box = document.querySelector(".doc-pdf-view");
      const frame = box?.querySelector(".doc-pdf-frame");
      return {
        shown: Boolean(box) && !box.hidden, src: frame?.getAttribute("src") || "", frameShown: Boolean(frame) && frame.getBoundingClientRect().height > 300,
        bar: Boolean(box?.querySelector(".doc-zoom-bar")), title: box?.querySelector(".doc-pdf-title")?.textContent,
        imageLightbox: !document.querySelector("#image-lightbox").hidden, focused: document.activeElement === box, appInert: document.querySelector(".app").inert,
      };
    });
    await fresh.keyboard.press("Escape");
    await fresh.waitForTimeout(200);
    const closed = await fresh.evaluate(() => ({ hidden: document.querySelector(".doc-pdf-view")?.hidden === true, src: document.querySelector(".doc-pdf-frame") ? document.querySelector(".doc-pdf-frame").getAttribute("src") : "missing",
      appInert: document.querySelector(".app").inert, backOnStage: Boolean(document.activeElement?.closest?.(".pdf-attachment")) }));
    result.pdfOpensLarge = opened.shown && opened.src.startsWith("blob:") && opened.src.endsWith("#navpanes=0") && opened.frameShown
      && !opened.bar && opened.title === "試験成績書.pdf" && !opened.imageLightbox && opened.focused && opened.appInert
      && closed.hidden && closed.src === null && !closed.appInert && closed.backOnStage;
    result.pdfOpenEvidence = { opened, closed };

    await fresh.locator(".block-content").first().click();
    const row = fresh.locator('#blocks .block[data-id="' + blockId + '"]');
    await row.locator(".image-attachment > :is(img, video, .pdf-frame)").hover();
    await fresh.waitForTimeout(200);
    const bar = row.locator(".image-resize-handle.is-right");
    const barOpacity = await bar.evaluate((handle) => getComputedStyle(handle).opacity);
    const barBox = await bar.boundingBox();
    await fresh.mouse.move(barBox.x + barBox.width / 2, barBox.y + barBox.height / 2);
    await fresh.mouse.down();
    await fresh.mouse.move(barBox.x + barBox.width / 2 + 120, barBox.y + barBox.height / 2, { steps: 6 });
    await fresh.mouse.up();
    await fresh.waitForTimeout(200);
    const widened = await cardState(blockId);
    const lightboxAfterDrag = await fresh.evaluate(() => document.querySelector("#image-lightbox").hidden);
    result.pdfResizeOnHover = barOpacity === "1" && widened.stageWidth > preview.stageWidth + 80 && Number(widened.width) > 35 && lightboxAfterDrag;
    result.pdfResizeEvidence = { barOpacity, before: preview.stageWidth, after: widened.stageWidth, width: widened.width, lightboxAfterDrag };

    const menuPreview = await openMenu(blockId, "表示");
    const menuPreview2 = await fresh.evaluate(() => [...document.querySelectorAll("#block-menu button, #block-menu [role=menuitem]")].map((node) => node.textContent));
    await fresh.keyboard.press("Escape");
    const menuRead = await openMenu(blockId, "読む");
    await chooseMenu("中で読む");
    const read = await cardState(blockId);
    const readSaved = await saveHtml();
    const readBlock = (await manifestOf(readSaved.html)).pages[0].blocks.find((block) => block.id === blockId);
    const menuAfterRead = await openMenu(blockId, "見本");
    await fresh.keyboard.press("Escape");
    result.pdfReadInPlace = menuPreview.concat(menuPreview2).some((text) => text.includes("ファイルとして表示")) && menuRead.some((text) => text.includes("中で読む"))
      && read.view === "read" && read.src.includes("#toolbar=0") && read.src.includes("view=FitH") && read.pointer === "auto" && !read.hint
      && read.frameHeight >= 280 && read.frameHeight <= 320 && readBlock?.attachmentView === "read" && menuAfterRead.some((text) => text.includes("1ページ目の見本にする"));
    result.pdfReadEvidence = { read, attachmentView: readBlock?.attachmentView, menuRead, menuAfterRead };

    // 中で読むの高さは表と同じつまみで決める(v277。ユーザー「表やブロックの高さで表示する範囲を決められたと思いますが、これもそうなっていますか」)。
    // PDF の上では :hover が付かない(PDF ビューアは別の文書)。つまみと幅のバーは、枠のすぐ外(下の端・右の端)に来たら出る。
    await fresh.locator(".block-content").first().click();
    const readRow = fresh.locator('#blocks .block[data-id="' + blockId + '"]');
    const readFrame = await readRow.locator(".pdf-frame > iframe").boundingBox();
    await fresh.mouse.move(readFrame.x + readFrame.width / 2, readFrame.y + readFrame.height / 2);
    await fresh.waitForTimeout(250);
    const overPdf = await readRow.evaluate((row) => getComputedStyle(row.querySelector(".pdf-height-grip")).opacity);
    await fresh.mouse.move(readFrame.x + readFrame.width / 2, readFrame.y + readFrame.height + 5);
    await fresh.waitForTimeout(250);
    const heightGrip = readRow.locator(".pdf-height-grip");
    const gripOpacity = await heightGrip.evaluate((node) => getComputedStyle(node).opacity);
    await fresh.mouse.move(readFrame.x + readFrame.width + 4, readFrame.y + readFrame.height / 2);
    await fresh.waitForTimeout(250);
    const readBarOpacity = await readRow.evaluate((row) => getComputedStyle(row.querySelector(".image-resize-handle.is-right")).opacity);
    const readBarSpot = await readRow.evaluate((row, [x, y]) => { const hit = document.elementFromPoint(x, y); return { selected: row.classList.contains("selected"), hit: hit?.className || hit?.tagName, stageHover: row.querySelector(".image-attachment > :is(img, video, .pdf-frame)").matches(":hover") }; }, [readFrame.x + readFrame.width + 4, readFrame.y + readFrame.height / 2]);
    await fresh.mouse.move(readFrame.x + readFrame.width / 2, readFrame.y + readFrame.height + 5);
    await fresh.waitForTimeout(250);
    const gripBox = await heightGrip.boundingBox();
    await fresh.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2);
    await fresh.mouse.down();
    await fresh.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2 + 150, { steps: 6 });
    await fresh.mouse.up();
    await fresh.waitForTimeout(300);
    const taller = await cardState(blockId);
    const tallSaved = await saveHtml();
    const tallBlock = (await manifestOf(tallSaved.html)).pages[0].blocks.find((block) => block.id === blockId);
    const tallFrame = await readRow.locator(".pdf-frame > iframe").boundingBox();
    await fresh.mouse.move(tallFrame.x + tallFrame.width / 2, tallFrame.y + tallFrame.height + 5);
    await fresh.waitForTimeout(250);
    await readRow.locator(".pdf-height-grip").dblclick();
    await fresh.waitForTimeout(300);
    const reset = await cardState(blockId);
    const resetBlock = (await manifestOf((await saveHtml()).html)).pages[0].blocks.find((block) => block.id === blockId);
    result.pdfReadHeightAdjustable = gripOpacity === "1" && readBarOpacity === "1" && taller.frameHeight >= 440 && taller.frameHeight <= 460 && tallBlock?.viewHeight === taller.frameHeight
      && tallSaved.html.includes("--pdf-height:" + taller.frameHeight + "px") && reset.frameHeight === 300 && resetBlock && !("viewHeight" in resetBlock);
    result.pdfReadHeightEvidence = { overPdf, gripOpacity, readBarOpacity, readBarSpot, taller: taller.frameHeight, viewHeight: tallBlock?.viewHeight, reset: reset.frameHeight, resetHasViewHeight: Boolean(resetBlock && "viewHeight" in resetBlock) };

    await openMenu(blockId, "ファイル");
    await chooseMenu("ファイルとして表示");
    const asFile = await cardState(blockId);
    await fresh.locator(".block-content").first().click();
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(300);
    const undoOnce = await cardState(blockId);
    result.pdfShowAsFileAndUndo = asFile.view === "file" && !asFile.src && !asFile.note && asFile.download && undoOnce.view === "read";
    result.pdfFileEvidence = { asFile, undoOnce };

    await fresh.locator(".block-content").nth(1).click();
    await fresh.locator("#attach-input").setInputFiles({ name: "図面.pdf", mimeType: "application/pdf", buffer: makePdf(["Drawing"]) });
    await waitUntil(fresh, "図面.pdf のカードが出る", () => [...document.querySelectorAll(".pdf-attachment")].some((card) => card.textContent.includes("図面.pdf")), null, { soft: true });
    await fresh.locator(".block-content").nth(1).click();
    await fresh.locator("#attach-input").setInputFiles({ name: "仕様書.pdf", mimeType: "application/pdf", buffer: makePdf(["Spec"]) });
    await waitUntil(fresh, "仕様書.pdf のカードが出る", () => [...document.querySelectorAll(".pdf-attachment")].some((card) => card.textContent.includes("仕様書.pdf")), null, { soft: true });
    const fileId = await fresh.evaluate(() => [...document.querySelectorAll(".pdf-attachment")].find((card) => card.textContent.includes("仕様書.pdf"))?.closest(".block")?.dataset.id);
    await openMenu(fileId, "ファイル");
    await chooseMenu("ファイルとして表示");
    const allSaved = await saveHtml();
    const viewer = await context.newPage();
    if (realViewer === false) await viewer.addInitScript(() => Object.defineProperty(Navigator.prototype, "pdfViewerEnabled", { get: () => true, configurable: true }));
    const viewerErrors = [];
    viewer.on("pageerror", (error) => viewerErrors.push(error.message));
    await viewer.goto("file:///" + allSaved.path.replace(/\\/g, "/"));
    await waitUntil(viewer, "保存HTMLの PDF(見本・読む・ファイル)が出そろう", () => document.querySelectorAll("figure.pdf-attachment .pdf-frame iframe[src]").length >= 2 && [...document.querySelectorAll("section.attachment strong")].some((node) => node.textContent === "仕様書.pdf"), null, { soft: true });
    const inSaved = await viewer.evaluate(() => {
      const figures = [...document.querySelectorAll("figure.pdf-attachment")];
      const of = (name) => figures.find((figure) => figure.textContent.includes(name));
      const frameOf = (figure) => figure?.querySelector(".pdf-frame iframe");
      return {
        readView: of("試験成績書.pdf")?.dataset.pdfView, readSrc: frameOf(of("試験成績書.pdf"))?.getAttribute("src") || "",
        previewView: of("図面.pdf")?.dataset.pdfView, previewSrc: frameOf(of("図面.pdf"))?.getAttribute("src") || "",
        previewWidth: of("図面.pdf")?.style.getPropertyValue("--image-width"),
        fallback: Boolean(of("図面.pdf")?.querySelector(".pdf-fallback")), hint: Boolean(of("図面.pdf")?.querySelector(".pdf-open-hint")),
        fileCard: [...document.querySelectorAll("section.attachment strong")].some((node) => node.textContent === "仕様書.pdf"),
        downloads: document.querySelectorAll("[data-download]").length,
      };
    });
    await viewer.locator("figure.pdf-attachment", { hasText: "図面.pdf" }).locator(".pdf-frame").click();
    await viewer.waitForTimeout(400);
    const savedOpen = await viewer.evaluate(() => ({ overlay: document.querySelector(".doc-pdf-view")?.hidden === false, src: document.querySelector(".doc-pdf-view iframe")?.getAttribute("src") || "", title: document.querySelector(".doc-pdf-title")?.textContent }));
    await viewer.keyboard.press("Escape");
    await viewer.waitForTimeout(200);
    const savedClosed = await viewer.evaluate(() => document.querySelector(".doc-pdf-view")?.hidden === true && !document.querySelector(".doc-pdf-frame")?.getAttribute("src")
      && Boolean(document.activeElement?.closest?.(".pdf-frame")));

    // 大きく開いた画面で、フォーカスが PDF の iframe に入ったままだと Esc が親へ届かず閉じられなかった(2026-10-28 ユーザー報告。
    //     Chrome の PDF ビューアは iframe の中の別の部品)。開いたあと(読み込みのあとを含む)は iframe にフォーカスを残さず、
    //     iframe にフォーカスがある状態でも、マウスが PDF の外(overlay の上)へ動けば画面そのものへ戻して Esc で閉じられる。エディタと保存HTMLの両方
    const escapeFocusCheck = async (page, openIt) => {
      await page.setViewportSize({ width: 1280, height: 860 });
      await openIt();
      await page.waitForTimeout(1500);
      const afterLoad = await page.evaluate(() => ({ onFrame: document.activeElement?.classList.contains("doc-pdf-frame"), onOverlay: document.activeElement === document.querySelector(".doc-pdf-view") }));
      // 読み込みでビューアがフォーカスを取った状況を、focus() で作る。PDF の中にマウスがある間は取り返さない
      await page.evaluate(() => document.querySelector(".doc-pdf-frame").focus());
      await page.mouse.move(640, 400);
      await page.mouse.move(650, 410);
      const insideKeeps = await page.evaluate(() => document.activeElement?.classList.contains("doc-pdf-frame"));
      await page.mouse.move(20, 400);
      await page.mouse.move(25, 405);
      const outsideBack = await page.evaluate(() => document.activeElement === document.querySelector(".doc-pdf-view"));
      await page.keyboard.press("Escape");
      await page.waitForTimeout(200);
      const closedByEsc = await page.evaluate(() => document.querySelector(".doc-pdf-view")?.hidden === true);
      return { afterLoad, insideKeeps, outsideBack, closedByEsc, ok: !afterLoad.onFrame && afterLoad.onOverlay && insideKeeps && outsideBack && closedByEsc };
    };
    const escEditor = await escapeFocusCheck(fresh, async () => { await fresh.locator("#blocks .block", { hasText: "図面.pdf" }).locator(".image-attachment > :is(img, video, .pdf-frame)").first().click(); });
    const escSaved = await escapeFocusCheck(viewer, async () => { await viewer.locator("figure.pdf-attachment", { hasText: "図面.pdf" }).locator(".pdf-frame").click(); });
    result.pdfViewEscapeAfterFrameFocus = escEditor.ok && escSaved.ok;
    result.pdfViewEscapeEvidence = { escEditor, escSaved };

    // PDF を大きく開いた画面は、エディタと保存HTMLで同じ見た目(Issue #268。以前は2つの作りで、閉じるボタンが文字の×で枠と地も違い、
    //     題名の置き方・PDF の枠の大きさの決め方も違った)。広い画面と狭い画面で、題名・閉じるボタン・PDF の枠の計算値と位置を比べる。
    // 測り方は見張り (c) の共通の手助け(tests/parity.mjs)。
    const pdfLook = async (page) => {
      const look = await partLook(page, {
        root: ".doc-pdf-view",
        parts: { view: "", title: ".doc-pdf-title", close: ".doc-zoom-close", closeIcon: ".doc-zoom-close svg", frame: ".doc-pdf-frame" },
        props: ["display", "position", "z-index", "box-sizing", "width", "height", "padding-top", "padding-left", "border-top-width", "border-top-style", "border-top-color",
          "border-top-left-radius", "background-color", "box-shadow", "color", "font-family", "font-size", "line-height", "font-weight", "white-space", "text-overflow", "overflow"],
        box: "rect",
      });
      if (!look) return null;
      const state = await page.evaluate(() => {
        const root = document.querySelector(".doc-pdf-view");
        return { focusedOverlay: document.activeElement === root, closeText: root.querySelector(".doc-zoom-close")?.textContent || "" };
      });
      return { look, ...state };
    };
    const tabToClose = async (page) => {
      await page.keyboard.press("Tab");
      const afterTab = await page.evaluate(() => document.activeElement?.classList.contains("doc-zoom-close"));
      await page.evaluate(() => document.querySelector(".doc-pdf-view")?.focus());
      await page.keyboard.press("Shift+Tab");
      const afterShiftTab = await page.evaluate(() => document.activeElement?.classList.contains("doc-zoom-close"));
      await page.evaluate(() => document.activeElement?.blur());
      return afterTab && afterShiftTab;
    };
    const editorPreviewStage = fresh.locator(".pdf-attachment", { hasText: "図面.pdf" }).locator(".pdf-frame");
    const lookByWidth = [];
    for (const [width, height] of [[1280, 800], [800, 700], [375, 667]]) {
      await fresh.setViewportSize({ width, height });
      await viewer.setViewportSize({ width, height });
      await fresh.waitForTimeout(150);
      await editorPreviewStage.click();
      await fresh.waitForTimeout(300);
      const editorSide = await pdfLook(fresh);
      const editorTab = editorSide ? await tabToClose(fresh) : false;
      const editorViewWidth = editorSide ? await fresh.evaluate(() => document.querySelector(".doc-pdf-view")?.getBoundingClientRect().width) : 0;
      await fresh.keyboard.press("Escape");
      await fresh.waitForTimeout(150);
      await viewer.locator("figure.pdf-attachment", { hasText: "図面.pdf" }).locator(".pdf-frame").click();
      await viewer.waitForTimeout(300);
      const savedSide = await pdfLook(viewer);
      const savedTab = savedSide ? await tabToClose(viewer) : false;
      await viewer.keyboard.press("Escape");
      await viewer.waitForTimeout(150);
      const compared = sameLook(editorSide?.look, savedSide?.look);
      const same = compared.same && editorSide.focusedOverlay && savedSide.focusedOverlay && editorTab && savedTab
        && editorSide.closeText === "" && savedSide.closeText === "" && editorViewWidth === width;
      lookByWidth.push({ width, same, diff: compared.diff, editor: editorSide, saved: savedSide, editorTab, savedTab });
    }
    await fresh.setViewportSize({ width: 1280, height: 860 });
    result.pdfViewSameInEditorAndSaved = lookByWidth.every((entry) => entry.same)
      && lookByWidth[0].editor.look.close.top === 16 && lookByWidth[0].editor.look.frame.w === 1000 && lookByWidth[0].editor.look.title.left === 24;
    result.pdfViewLookEvidence = JSON.stringify(lookByWidth.map((entry) => entry.same ? { width: entry.width, same: true } : entry));
    await viewer.emulateMedia({ media: "print" });
    const printFallback = await viewer.evaluate(() => {
      const figure = [...document.querySelectorAll("figure.pdf-attachment")].find((node) => node.textContent.includes("図面.pdf"));
      return { fallback: getComputedStyle(figure.querySelector(".pdf-fallback")).display, frame: getComputedStyle(figure.querySelector("iframe")).display };
    });
    await viewer.close();
    result.pdfWorksInSavedHtml = inSaved.readView === "read" && inSaved.readSrc.startsWith("blob:") && inSaved.readSrc.includes("view=FitH")
      && inSaved.previewView === "preview" && inSaved.previewSrc.includes("view=Fit") && inSaved.previewWidth === "35%" && inSaved.fallback && inSaved.hint
      && inSaved.fileCard && inSaved.downloads === 3 && savedOpen.overlay && savedOpen.src.endsWith("#navpanes=0") && savedOpen.title === "図面.pdf" && savedClosed
      && printFallback.fallback !== "none" && printFallback.frame === "none" && viewerErrors.length === 0;
    result.pdfSavedEvidence = { inSaved, savedOpen, savedClosed, printFallback, viewerErrors };

    const phone = await context.newPage();
    await phone.addInitScript(() => Object.defineProperty(Navigator.prototype, "pdfViewerEnabled", { get: () => false, configurable: true }));
    await phone.goto("file:///" + allSaved.path.replace(/\\/g, "/"));
    await waitUntil(phone, "保存HTMLで PDF の一言が2つ出る", () => document.querySelectorAll(".video-unplayable").length >= 2, null, { soft: true });
    const phoneSaved = await phone.evaluate(() => ({ notes: [...document.querySelectorAll(".video-unplayable")].map((node) => node.textContent), frames: document.querySelectorAll(".pdf-frame iframe").length, unplayable: document.querySelectorAll("figure.pdf-attachment.is-unplayable").length }));
    await phone.goto("http://127.0.0.1:" + PORT + "/");
    await phone.waitForSelector("#blocks .block-content");
    await seedStarterBlocks(phone);
    await phone.evaluate(() => { window.showOpenFilePicker = undefined; });
    await phone.locator("#open-input").setInputFiles(allSaved.path);
    await waitUntil(phone, "エディタで PDF の一言が2つ出る", () => document.querySelectorAll(":is(.image-attachment, .attachment) .video-unplayable").length >= 2, null, { soft: true });
    const phoneEditor = await phone.evaluate(() => [...document.querySelectorAll(":is(.image-attachment, .attachment)")].map((card) => ({ file: card.matches("section.attachment"), note: card.querySelector(".video-unplayable")?.textContent || "", frame: Boolean(card.querySelector("iframe")) })));
    await phone.close();
    const unavailable = "この環境では PDF をその場で表示できません";
    result.pdfUnavailableShowsNote = phoneSaved.notes.length === 2 && phoneSaved.notes.every((text) => text.includes(unavailable)) && phoneSaved.frames === 0 && phoneSaved.unplayable === 2
      && phoneEditor.length === 3 && phoneEditor.every((card) => !card.frame) && phoneEditor.filter((card) => card.note.includes(unavailable)).length === 2;
    result.pdfUnavailableEvidence = { phoneSaved, phoneEditor };

    const captionMenu = await openMenu(blockId, "題名");
    await fresh.keyboard.press("Escape");
    result.pdfIsFigureAndSanitized = captionMenu.some((text) => text.includes("題名を付ける")) && await fresh.evaluate(() => {
      const fmt = window.SingleHtmlFormat;
      const html = fmt.buildPortableHtml({ pages: [{ id: "P", title: "p", blocks: [
        { id: "b1", type: "paragraph", text: "x", attachmentView: "read" },
        { id: "b2", type: "attachment", attachmentId: "none", attachmentView: "read" },
        { id: "b3", type: "attachment", attachmentId: "none", attachmentView: "bogus" },
        { id: "b4", type: "attachment", attachmentId: "none", viewHeight: 500 },
        { id: "b5", type: "paragraph", text: "y", viewHeight: 500 },
      ] }], fonts: [], attachments: [] });
      const blocks = fmt.flatDocumentOf(fmt.parsePortableHtml(html)).pages[0].blocks;
      const pdf = { id: "x", name: "a.pdf", mime: "application/pdf" };
      const unknownPdf = { id: "y", name: "b.PDF", mime: "application/octet-stream" };
      return !("attachmentView" in blocks[0]) && blocks[1].attachmentView === "read" && !("attachmentView" in blocks[2])
        && blocks[3].viewHeight === 500 && !("viewHeight" in blocks[4]) && fmt.pdfReadHeight({}) === 300 && fmt.pdfReadHeight({ viewHeight: 50 }) === 300 && fmt.pdfReadHeight({ viewHeight: 420 }) === 420
        && fmt.attachmentView({}, pdf) === "pdf" && fmt.attachmentView({ attachmentView: "read" }, pdf) === "pdf-read" && fmt.attachmentView({ attachmentView: "file" }, pdf) === "file"
        && fmt.attachmentView({}, unknownPdf) === "pdf" && fmt.attachmentView({ attachmentView: "read" }, { name: "c.txt", mime: "text/plain" }) === "file"
        && fmt.attachmentWidth({}, "pdf") === 35 && fmt.attachmentWidth({}, "pdf-read") === 100 && fmt.attachmentWidth({ imageWidth: 50 }, "pdf") === 50;
    });
    result.pdfNoPageErrors = errors.length === 0;
    result.pdfErrors = errors.slice(0, 3).join(" | ");
    return result;
  } finally {
    await fresh.close();
  }
}
