// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu, manifestOfHtml, flatBlocksOf } from "../lib.mjs";

// ---- 画像の注釈(非破壊の編集。画像ブロックの imageEdit。保存形式 2.2。HANDOVER §4.86) ----
// 拡大表示の「注釈・編集」から編集画面を開き、矢印・黒塗りを置き、回転・切り抜きをして、完了で画像ブロックに残る。
// 元の添付は変わらない。保存して開き直しても、保存HTMLをそのまま開いても、同じ絵(SVG)で見える。「確定」は PNG を焼き込む。

export default async function imageEditSuite({ context }) {
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  await fresh.setViewportSize({ width: 1280, height: 860 });
  const result = {};
  const errors = [];
  fresh.on("pageerror", (error) => errors.push(error.message));
  let opened = 0;
  const open = async (literal) => {
    const path = join(OUT, "image-edit-" + (opened += 1) + ".html");
    await writeFile(path, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    const lastId = literal.pages[0].blocks.at(-1).id;
    await fresh.waitForFunction((id) => document.querySelector('#blocks .block[data-id="' + id + '"]'), lastId, { timeout: 60000 });
    await fresh.waitForTimeout(500);
  };
  let saved = 0;
  const saveHtml = async () => {
    await fresh.evaluate(() => { window.showSaveFilePicker = undefined; });
    const download = fresh.waitForEvent("download");
    await fresh.keyboard.press("Control+s");
    const path = join(DOWNLOADS, "image-edit-" + (saved += 1) + ".html");
    await (await download).saveAs(path);
    return { path, html: await readFile(path, "utf8") };
  };
  const blockOf = (manifest, id) => flatBlocksOf(manifest).find((block) => block.id === id);
  const openEditor = async (blockId) => {
    await fresh.locator('#blocks .block[data-id="' + blockId + '"] img[data-attachment-image]').dblclick();
    await fresh.waitForSelector("#image-lightbox:not([hidden])");
    const visible = await fresh.locator("#image-lightbox-edit").isVisible();
    await fresh.locator("#image-lightbox-edit").click();
    await fresh.waitForSelector(".ime .ime-svg");
    return visible;
  };
  const drag = async (from, to) => {
    const box = await fresh.locator(".ime-svg").boundingBox();
    await fresh.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]);
    await fresh.mouse.down();
    await fresh.mouse.move(box.x + box.width * ((from[0] + to[0]) / 2), box.y + box.height * ((from[1] + to[1]) / 2));
    await fresh.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1]);
    await fresh.mouse.up();
  };
  try {
    await fresh.goto("http://127.0.0.1:" + PORT + "/");
    await fresh.waitForSelector("#blocks .block-content");

    // ---- 値の確かめ(読み込みの無害化と、絵の作り) ----
    const unit = await fresh.evaluate(() => {
      const fmt = window.SingleHtmlFormat;
      const clean = fmt.sanitizeImageEdit({ w: 300, h: 200, rot: 90, crop: { x: 10, y: 10, w: 100, h: 80 }, items: [
        { t: "arrow", x1: 1, y1: 2, x2: 50, y2: 60, c: "red", s: 3 },
        { t: "text", x: 5, y: 5, text: '<script>alert(1)</script>"', c: "#112233", s: 2 },
        { t: "evil", x: 1 }, { t: "rect", x: "a", y: 1, w: 1, h: 1 }, null,
      ] });
      const svg = fmt.imageEditSvg(clean, 'data:image/png;base64,AAAA"onload="x');
      return {
        clean, svg,
        none: fmt.sanitizeImageEdit({ w: 300, h: 200, items: [] }),
        bad: [fmt.sanitizeImageEdit(null), fmt.sanitizeImageEdit({ w: 0, h: 5 }), fmt.sanitizeImageEdit("x"), fmt.sanitizeImageEdit({ w: 5, h: 5, items: [{ t: "evil" }] })],
        many: fmt.sanitizeImageEdit({ w: 10, h: 10, items: Array.from({ length: 1000 }, () => ({ t: "num", x: 1, y: 1, n: 1 })) }).items.length,
        badCrop: fmt.sanitizeImageEdit({ w: 100, h: 100, crop: { x: 0, y: 0, w: 100, h: 100 }, items: [{ t: "num", x: 1, y: 1, n: 1 }] }),
      };
    });
    result.imageEditSanitizes = unit.clean.items.length === 2 && unit.clean.items[0].c === "#e5322d" && unit.clean.rot === 90 && unit.clean.crop.w === 100
      && unit.none === null && unit.bad.every((value) => value === null) && unit.many === 300 && !("crop" in unit.badCrop);
    result.imageEditSvgSafe = !unit.svg.includes("<script") && !unit.svg.includes('"onload="') && unit.svg.includes("&lt;script&gt;") && unit.svg.includes('width="80"') && unit.svg.includes('height="100"');
    result.imageEditUnitEvidence = { svg: unit.svg.slice(0, 300) };

    // ---- 試しの画像(300×200)を持つ文書 ----
    const png = await fresh.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 300; canvas.height = 200;
      const g = canvas.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, 300, 200);
      g.fillStyle = "#1a73e8"; g.fillRect(40, 40, 100, 60);
      const bytes = new Uint8Array(await (await new Promise((resolve) => canvas.toBlob(resolve, "image/png"))).arrayBuffer());
      return await window.SingleHtmlFormat.fileToAttachment(new File([bytes], "部品.png", { type: "image/png" }), "ap");
    });
    const literal = {
      title: "画像の注釈", fonts: [], attachments: [png],
      pages: [{ id: "P1", title: "手順", blocks: [
        { id: "t0", type: "paragraph", text: "手順1" },
        { id: "imgA", type: "attachment", text: "", attachmentId: "ap" },
        { id: "imgB", type: "attachment", text: "", attachmentId: "ap" },
        { id: "last", type: "paragraph", text: "最後" },
      ] }],
    };
    await open(literal);

    // ---- 編集画面を開き、矢印と黒塗りを置いて、回転して完了 ----
    result.imageEditButtonShown = await openEditor("imgA");
    await fresh.locator('.ime [data-tool="arrow"]').click();
    await drag([0.1, 0.8], [0.5, 0.5]);
    await fresh.locator('.ime [data-tool="redact"]').click();
    await drag([0.6, 0.1], [0.9, 0.3]);
    const inEditor = await fresh.evaluate(() => ({
      arrows: document.querySelectorAll(".ime-svg [data-i] line, .ime-svg [data-i] polygon").length,
      warn: !document.querySelector(".ime-warn").hidden,
    }));
    result.imageEditDrawsInEditor = inEditor.arrows >= 2 && inEditor.warn;
    await fresh.locator('.ime-icon-button[aria-label="右へ 90° 回転"]').click();
    await fresh.locator(".ime-button", { hasText: "文書に反映" }).click();
    await fresh.waitForSelector(".ime", { state: "detached" });
    await fresh.waitForTimeout(400);
    const shown = await fresh.evaluate(() => {
      const a = document.querySelector('#blocks .block[data-id="imgA"] img');
      const b = document.querySelector('#blocks .block[data-id="imgB"] img');
      return { a: a.src.slice(0, 26), aEdit: Boolean(a.dataset.imageEdit), bEdit: Boolean(b.dataset.imageEdit), aw: a.naturalWidth, ah: a.naturalHeight, bw: b.naturalWidth };
    });
    result.imageEditShownInDocument = shown.a === "data:image/svg+xml;base64," && shown.aEdit && !shown.bEdit && shown.aw === 200 && shown.ah === 300 && shown.bw === 300;

    // ---- 元に戻す(1手): 編集が外れる ----
    await fresh.locator("#blocks .block-content").first().click();
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(300);
    const undone = await fresh.evaluate(() => Boolean(document.querySelector('#blocks .block[data-id="imgA"] img')?.dataset.imageEdit));
    result.imageEditUndoRemoves = undone === false;
    await fresh.keyboard.press("Control+Shift+z");
    await fresh.waitForTimeout(300);
    result.imageEditRedoRestores = await fresh.evaluate(() => Boolean(document.querySelector('#blocks .block[data-id="imgA"] img')?.dataset.imageEdit));

    // ---- 保存 → 書き出しの形 → 開き直し・保存HTMLを直に開く ----
    const first = await saveHtml();
    const manifest = manifestOfHtml(first.html);
    const stored = blockOf(manifest, "imgA");
    result.imageEditSavedInBlock = stored?.edit?.items?.length === 2 && stored.edit.rot === 90 && stored.edit.w === 300 && !blockOf(manifest, "imgB").edit
      && manifest.formatVersion === "2.2" && manifest.attachments.length === 1;
    await open(literal);
    await fresh.waitForTimeout(200);
    const reopenedFile = first.path;
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(reopenedFile);
    await fresh.waitForTimeout(1200);
    const reopened = await fresh.evaluate(() => {
      const a = document.querySelector('#blocks .block[data-id="imgA"] img');
      return { edit: Boolean(a?.dataset.imageEdit), w: a?.naturalWidth, h: a?.naturalHeight };
    });
    result.imageEditSurvivesReopen = reopened.edit && reopened.w === 200 && reopened.h === 300;
    const viewer = await context.newPage();
    const viewerErrors = [];
    viewer.on("pageerror", (error) => viewerErrors.push(error.message));
    await viewer.goto("file:///" + first.path.replace(/\\/g, "/"));
    await viewer.waitForFunction(() => [...document.querySelectorAll("img[data-attachment-image]")].every((img) => img.getAttribute("src")), null, { timeout: 8000 }).catch(() => {});
    await viewer.waitForTimeout(600);
    const portable = await viewer.evaluate(() => [...document.querySelectorAll("img[data-attachment-image]")].map((img) => ({ src: (img.getAttribute("src") || "").slice(0, 26), w: img.naturalWidth, h: img.naturalHeight })));
    await viewer.close();
    result.imageEditPortableShows = portable.length === 2 && portable[0].src === "data:image/svg+xml;base64," && portable[0].w === 200 && portable[0].h === 300
      && portable[1].src.startsWith("blob:") && portable[1].w === 300 && viewerErrors.length === 0;
    result.imageEditPortableEvidence = { portable, viewerErrors };

    // ---- 切り抜き: 範囲をドラッグして Enter で適用(元の画像のまま、見える範囲だけ変わる) ----
    await openEditor("imgB");
    await fresh.locator('.ime [data-tool="crop"]').click();
    await drag([0.1, 0.1], [0.6, 0.7]);
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(200);
    await fresh.locator(".ime-button", { hasText: "文書に反映" }).click();
    await fresh.waitForSelector(".ime", { state: "detached" });
    await fresh.waitForTimeout(400);
    const cropped = await fresh.evaluate(() => {
      const b = document.querySelector('#blocks .block[data-id="imgB"] img');
      return { w: b.naturalWidth, h: b.naturalHeight, edit: JSON.parse(b.dataset.imageEdit || "null") };
    });
    result.imageEditCrops = cropped.edit?.crop && Math.abs(cropped.w - 150) <= 1 && Math.abs(cropped.h - 120) <= 1;
    result.imageEditCropEvidence = cropped;

    // ---- 確定(焼き込み): PNG の新しい添付になり、編集は外れる。同じ添付を使う別のブロックは変わらない ----
    await openEditor("imgA");
    await fresh.locator(".ime-button", { hasText: "焼き込んで確定" }).click();
    await fresh.waitForSelector(".ime", { state: "detached" });
    await fresh.waitForTimeout(600);
    const second = await saveHtml();
    const manifest2 = manifestOfHtml(second.html);
    const baked = blockOf(manifest2, "imgA");
    const other = blockOf(manifest2, "imgB");
    const bakedAttachment = manifest2.attachments.find((item) => item.id === baked.attachmentId);
    result.imageEditBakes = Boolean(baked) && !baked.edit && baked.attachmentId !== "ap" && bakedAttachment?.mime === "image/png" && /-edited\.png$/.test(bakedAttachment.name)
      && other.attachmentId === "ap" && Boolean(other.edit) && manifest2.attachments.length === 2;
    result.imageEditBakedSize = await fresh.evaluate(() => {
      const a = document.querySelector('#blocks .block[data-id="imgA"] img');
      return a.naturalWidth === 200 && a.naturalHeight === 300 && !a.dataset.imageEdit;
    });

    // 確定も文書の1手: 元に戻すで元の添付と編集が戻り、やり直しでまた焼き込み済みになる。
    await fresh.locator("#blocks .block-content").first().click();
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(400);
    const undoneBake = await fresh.evaluate(() => { const a = document.querySelector('#blocks .block[data-id="imgA"] img'); return { edit: Boolean(a.dataset.imageEdit), id: a.dataset.attachmentImage }; });
    await fresh.keyboard.press("Control+Shift+z");
    await fresh.waitForTimeout(400);
    const redoneBake = await fresh.evaluate(() => { const a = document.querySelector('#blocks .block[data-id="imgA"] img'); return { edit: Boolean(a.dataset.imageEdit), id: a.dataset.attachmentImage }; });
    result.imageEditBakeUndoable = undoneBake.edit && undoneBake.id === "ap" && !redoneBake.edit && redoneBake.id !== "ap";

    // ---- 文字を置く・選んで動かす・Delete で消す(文字の入力欄は、置いた押下のあとでもフォーカスを保つ) ----
    await openEditor("imgA");
    await fresh.locator('.ime [data-tool="text"]').click();
    const box = await fresh.locator(".ime-svg").boundingBox();
    await fresh.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3);
    await fresh.keyboard.type("ここ");
    await fresh.keyboard.press("Control+Enter");
    const textPlaced = await fresh.evaluate(() => document.querySelector('.ime-svg [data-i] tspan, .ime-svg text[data-i] tspan')?.textContent || "");
    result.imageEditTextPlaced = textPlaced === "ここ";
    await fresh.locator('.ime [data-tool="select"]').click();
    const before = await fresh.evaluate(() => document.querySelector(".ime-svg text[data-i]")?.getAttribute("x"));
    await drag([0.31, 0.3], [0.5, 0.3]);
    const after = await fresh.evaluate(() => document.querySelector(".ime-svg text[data-i]")?.getAttribute("x"));
    result.imageEditSelectMoves = Number(after) > Number(before) + 10;
    await fresh.keyboard.press("Delete");
    result.imageEditDeleteRemoves = await fresh.evaluate(() => !document.querySelector(".ime-svg text[data-i]"));
    await fresh.keyboard.press("Control+z");
    result.imageEditUndoInEditor = await fresh.evaluate(() => Boolean(document.querySelector(".ime-svg text[data-i]")));
    await fresh.keyboard.press("Escape");
    await fresh.waitForSelector(".ime", { state: "detached" });

    // ---- 取りやめ(Esc)は何も変えない ----
    await openEditor("imgA");
    await fresh.locator('.ime [data-tool="arrow"]').click();
    await drag([0.2, 0.2], [0.8, 0.8]);
    await fresh.keyboard.press("Escape");
    await fresh.waitForSelector(".ime", { state: "detached" });
    result.imageEditCancelKeeps = await fresh.evaluate(() => !document.querySelector('#blocks .block[data-id="imgA"] img').dataset.imageEdit);
    result.imageEditCancelEvidence = await fresh.evaluate(() => document.querySelector('#blocks .block[data-id="imgA"] img').dataset.imageEdit || "");

    result.imageEditNoPageErrors = errors.length === 0;
    result.imageEditErrors = errors.slice(0, 3).join(" | ");
    return result;
  } finally {
    await fresh.close();
  }
}
