// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";
import { partLook, sameLook } from "../parity.mjs";

// ---- 図を右クリックで取り出す(Issue #294) ----
// ユーザー指示「Mermaid の図などを右クリックしたとき、図をコピーできる仕組みがほしい。少なくともクリップボードにコピーと、ファイルとして保存。
// 保存では SVG か PNG かを選べるようにしたい」。Mermaid の図・グラフは「クリップボードにコピー(PNG)」「PNG で保存」「SVG で保存」、画像の添付は
export default async function figureExportSuite({ context }) {
  const result = {};
  const pageErrors = [];
  const clipboardStub = () => {
    window.__clipWrites = [];
    Object.defineProperty(Clipboard.prototype, "write", {
      configurable: true,
      value: async (items) => {
        const out = [];
        for (const item of items) {
          for (const type of item.types) out.push({ type, bytes: [...new Uint8Array(await (await item.getType(type)).arrayBuffer())] });
        }
        window.__clipWrites.push(out);
      },
    });
  };
  const pngInfo = (page, bytes) => page.evaluate(async (list) => {
    const data = new Uint8Array(list);
    const signature = [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => data[index] === value);
    if (!signature) return { signature };
    const bitmap = await createImageBitmap(new Blob([data], { type: "image/png" }));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const draw = canvas.getContext("2d");
    draw.drawImage(bitmap, 0, 0);
    const pixels = draw.getImageData(0, 0, bitmap.width, bitmap.height).data;
    let ink = 0;
    let transparent = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] < 255) transparent += 1;
      if (pixels[i] < 160 && pixels[i + 1] < 160 && pixels[i + 2] < 160) ink += 1;
    }
    return { signature, width: bitmap.width, height: bitmap.height, corner: [...draw.getImageData(0, 0, 1, 1).data].join(","), ink, transparent };
  }, [...bytes]);
  const svgInfo = (page, text, tickSelector) => page.evaluate(([source, tick]) => {
    const parsed = new DOMParser().parseFromString(source, "image/svg+xml");
    const root = parsed.documentElement;
    if (root.localName !== "svg" || parsed.querySelector("parsererror")) return { ok: false };
    const styleOf = (node, name) => {
      for (let at = node; at && at.nodeType === 1; at = at.parentNode) {
        const value = at.style?.getPropertyValue(name);
        if (value) return value;
      }
      return "";
    };
    const label = tick ? root.querySelector(tick) : null;
    return {
      ok: true,
      xml: source.startsWith('<?xml version="1.0" encoding="UTF-8"?>'),
      xmlns: root.namespaceURI === "http://www.w3.org/2000/svg",
      width: Number(root.getAttribute("width")),
      height: Number(root.getAttribute("height")),
      viewBox: root.getAttribute("viewBox"),
      tickSize: label ? styleOf(label, "font-size") : "",
      tickFill: label ? styleOf(label, "fill") : "",
      tickFont: label ? styleOf(label, "font-family") : "",
      text: root.textContent,
    };
  }, [text, tickSelector]);
  const menuState = (page) => page.evaluate(() => {
    const menu = document.querySelector(".figure-menu");
    if (!menu || menu.hidden) return { open: false };
    const rect = menu.getBoundingClientRect();
    return {
      open: true,
      role: menu.getAttribute("role"),
      actions: [...menu.querySelectorAll("[data-figure-action]")].map((item) => item.dataset.figureAction).join(","),
      titles: [...menu.querySelectorAll(".menu-title")].map((item) => item.textContent).join(","),
      focused: document.activeElement?.dataset?.figureAction || "",
      left: Math.round(rect.left),
      top: Math.round(rect.top),
      inView: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
      onTop: menu.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)),
    };
  });
  const lastClip = (page) => page.evaluate(() => window.__clipWrites.at(-1) || null);
  const clipCount = (page) => page.evaluate(() => window.__clipWrites.length);
  const naturalSize = (page, selector) => page.evaluate((target) => window.SingleHtmlFormat.svgNaturalSize(document.querySelector(target)), selector);
  const rightClick = async (page, selector) => {
    await page.locator(selector).first().evaluate((node) => node.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(80);
    const box = await page.locator(selector).first().boundingBox();
    const x = Math.round(box.x + box.width / 2);
    const y = Math.round(box.y + box.height / 2);
    await page.mouse.click(x, y, { button: "right" });
    await page.waitForTimeout(80);
    return { x, y };
  };
  const choose = async (page, action) => {
    await page.locator('.figure-menu [data-figure-action="' + action + '"]').click();
  };
  const waitClip = async (page, count) => page.waitForFunction((n) => window.__clipWrites.length >= n, count, { timeout: 5000 }).catch(() => {});
  const downloadOf = async (page, run, name) => {
    const waiting = page.waitForEvent("download", { timeout: 8000 });
    await run();
    const download = await waiting;
    const path = join(DOWNLOADS, "figure-export-" + name);
    await download.saveAs(path);
    return { name: download.suggestedFilename(), bytes: await readFile(path) };
  };

  // 拡大表示の中の右クリック・キー(ユーザー指示「画像や図をダブルクリックして大きく表示している状態でも、右クリックで保存できるようにしてほしい」)。
  const zoomChecks = async (page, { chartSel, imageSel, overlay, chartContent, imageContent }, expect) => {
    const out = {};
    const isOpen = () => page.evaluate((sel) => { const node = document.querySelector(sel); return Boolean(node && !node.hidden); }, overlay);
    const clickAt = async (sel) => {
      const box = await page.locator(sel).boundingBox();
      const x = Math.round(box.x + box.width / 2);
      const y = Math.round(box.y + box.height / 2);
      await page.mouse.click(x, y, { button: "right" });
      await page.waitForTimeout(100);
    };
    await page.locator(chartSel).evaluate((node) => node.scrollIntoView({ block: "center" }));
    await page.locator(chartSel).dblclick();
    await page.locator(overlay).waitFor({ state: "visible" });
    await page.keyboard.press("+");
    await page.keyboard.press("+");
    await page.waitForTimeout(100);
    await clickAt(chartContent);
    const menu = await menuState(page);
    out.menu = menu;
    const before = await clipCount(page);
    await choose(page, "copy");
    await waitClip(page, before + 1);
    const clip = await lastClip(page);
    const info = clip?.[0]?.type === "image/png" ? await pngInfo(page, clip[0].bytes) : null;
    out.info = info;
    out.openAfterChoice = await isOpen();
    await clickAt(chartContent);
    const svg = await downloadOf(page, () => choose(page, "svg"), "zoom-" + expect.tag + ".svg");
    out.svgSame = svg.bytes.toString("utf8") === expect.svgText;
    await page.locator(overlay).focus();
    await page.keyboard.press("Shift+F10");
    const keyMenu = await menuState(page);
    await page.keyboard.press("Escape");
    const afterFirstEsc = { menu: (await menuState(page)).open, zoom: await isOpen() };
    await page.keyboard.press("0");
    await page.waitForTimeout(100);
    await page.mouse.click(20, (page.viewportSize()?.height || 800) - 20, { button: "right" });
    await page.waitForTimeout(80);
    const backdrop = (await menuState(page)).open;
    await page.keyboard.press("Escape");
    const afterSecondEsc = await isOpen();
    out.keys = { keyMenu, afterFirstEsc, backdrop, afterSecondEsc };
    await page.locator(imageSel).evaluate((node) => node.scrollIntoView({ block: "center" }));
    if (await isOpen()) return { ...out, ok: false, stuck: true };
    await page.locator(imageSel).dblclick();
    await page.locator(overlay).waitFor({ state: "visible" });
    await page.waitForTimeout(150);
    await clickAt(imageContent);
    const imageMenu = await menuState(page);
    const saved = await downloadOf(page, () => choose(page, "save"), "zoom-" + expect.tag + "-image.png");
    await page.keyboard.press("Escape");
    out.image = { actions: imageMenu.actions, onTop: imageMenu.onTop, name: saved.name, same: JSON.stringify([...saved.bytes]) === JSON.stringify(expect.imageBytes) };
    out.ok = menu.open && menu.actions === "copy,png,svg" && menu.onTop
      && info?.width === expect.width && info?.height === expect.height && out.openAfterChoice && out.svgSame
      && keyMenu.open && keyMenu.onTop && !afterFirstEsc.menu && afterFirstEsc.zoom && !backdrop && !afterSecondEsc
      && out.image.actions === "copy,save" && out.image.onTop && out.image.same;
    return out;
  };

  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  fresh.on("pageerror", (error) => pageErrors.push(String(error)));
  await fresh.addInitScript(clipboardStub);
  await fresh.setViewportSize({ width: 1280, height: 800 });
  try {
    await fresh.goto("http://127.0.0.1:" + PORT + "/");
    await fresh.waitForSelector("#blocks .block-content");
    const literal = { pages: [{ id: "P", title: "図を取り出す", blocks: [
      { id: "t1", type: "table", tableHeader: true, rows: [[{ text: "月" }, { text: "売上" }], [{ text: "1" }, { text: "20" }], [{ text: "2" }, { text: "50" }], [{ text: "3" }, { text: "40" }]] },
      { id: "c1", type: "chart", caption: "売上の推移", text: 'table(id="t1")\nbar(A2:A4, B2:B4, label="売上")\ntitle("月ごとの売上")' },
      { id: "m1", type: "mermaid", text: "flowchart LR\n  A[開始] --> B{判定}\n  B -->|はい| C[記録]" },
      { id: "p1", type: "paragraph", text: "本文の段落" },
      { id: "p2", type: "paragraph", text: "" },
    ] }], fonts: [], attachments: [] };
    const docPath = join(OUT, "figure-export.html");
    await writeFile(docPath, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(docPath);
    await fresh.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "図を取り出す", null, { timeout: 5000 }).catch(() => {});
    await fresh.waitForSelector('#blocks .block[data-id="c1"] .doc-chart-canvas svg', { timeout: 10000 });
    await fresh.waitForSelector(".doc-mermaid-canvas svg", { timeout: 15000 }).catch(() => {});
    await fresh.locator('#blocks .block-content[data-id="p2"]').click();
    const imageBytes = await fresh.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 100;
      const draw = canvas.getContext("2d");
      draw.fillStyle = "#1d6fd8";
      draw.fillRect(0, 0, 160, 100);
      draw.fillStyle = "#f2b01e";
      draw.fillRect(40, 20, 80, 60);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      const transfer = new DataTransfer();
      transfer.items.add(new File([blob], "写真.png", { type: "image/png" }));
      document.querySelector('#blocks .block-content[data-id="p2"]').dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: transfer }));
      return [...new Uint8Array(await blob.arrayBuffer())];
    });
    await fresh.locator("img[data-attachment-image]").waitFor({ state: "visible" });
    await fresh.waitForFunction(() => document.querySelector("img[data-attachment-image]")?.naturalWidth === 160);
    const chartSel = '#blocks .block[data-id="c1"] .doc-chart-canvas';
    const mermaidSel = '#blocks .block[data-id="m1"] .doc-mermaid-canvas';
    const chartSize = await naturalSize(fresh, chartSel + " svg");
    const mermaidSize = await naturalSize(fresh, mermaidSel + " svg");

    const focusBeforeMenu = await fresh.evaluate(() => document.activeElement?.dataset?.id || document.activeElement?.tagName);
    const point = await rightClick(fresh, chartSel);
    const chartMenu = await menuState(fresh);
    result.figureMenuOpensOnChart = chartMenu.open && chartMenu.role === "menu" && chartMenu.actions === "copy,png,svg"
      && chartMenu.titles === "クリップボードにコピー,PNG で保存,SVG で保存" && chartMenu.focused === "copy"
      && Math.abs(chartMenu.left - point.x) <= 1 && Math.abs(chartMenu.top - point.y - 2) <= 1 && chartMenu.inView;
    result.figureMenuOpensOnChartEvidence = JSON.stringify({ chartMenu, point });
    const menuLook = (page) => partLook(page, {
      root: ".figure-menu",
      parts: { menu: "", item: '[data-figure-action="png"]', icon: '[data-figure-action="png"] .menu-icon', iconSvg: '[data-figure-action="png"] .menu-icon svg', title: '[data-figure-action="png"] .menu-title', desc: '[data-figure-action="png"] .menu-desc' },
      props: ["position", "z-index", "box-sizing", "width", "height", "padding-top", "padding-left", "border-top-width", "border-top-color", "border-top-left-radius", "background-color", "box-shadow", "color", "font-family", "font-size", "font-weight", "line-height", "text-align", "display", "grid-template-columns"],
      box: "offset",
    });
    const editorMenuLook = await menuLook(fresh);
    await choose(fresh, "copy");
    await waitClip(fresh, 1);
    const chartClip = await lastClip(fresh);
    const chartClipInfo = chartClip && chartClip.length === 1 && chartClip[0].type === "image/png" ? await pngInfo(fresh, chartClip[0].bytes) : null;
    result.figureCopyChartPng = Boolean(chartClipInfo?.signature) && chartClipInfo.width === Math.round(chartSize.width * 2) && chartClipInfo.height === Math.round(chartSize.height * 2)
      && chartClipInfo.corner === "255,255,255,255" && chartClipInfo.transparent === 0 && chartClipInfo.ink > 500;
    result.figureCopyChartPngEvidence = JSON.stringify({ chartSize, chartClipInfo, types: chartClip?.map((entry) => entry.type) });
    result.figureMenuClosesAfterChoice = !(await menuState(fresh)).open
      && await fresh.evaluate(() => document.activeElement?.dataset?.id || document.activeElement?.tagName) === focusBeforeMenu;
    result.figureMenuClosesAfterChoiceEvidence = JSON.stringify({ focusBeforeMenu, after: await fresh.evaluate(() => document.activeElement?.dataset?.id || document.activeElement?.tagName) });
    await rightClick(fresh, chartSel);
    const chartPng = await downloadOf(fresh, () => choose(fresh, "png"), "chart.png");
    const chartPngInfo = await pngInfo(fresh, chartPng.bytes);
    result.figureSaveChartPng = chartPng.name === "売上の推移.png" && chartPngInfo.width === chartClipInfo?.width && chartPngInfo.height === chartClipInfo?.height && chartPngInfo.corner === "255,255,255,255";
    result.figureSaveChartPngEvidence = JSON.stringify({ name: chartPng.name, chartPngInfo });
    await rightClick(fresh, chartSel);
    const chartSvg = await downloadOf(fresh, () => choose(fresh, "svg"), "chart.svg");
    const chartSvgText = chartSvg.bytes.toString("utf8");
    const chartSvgInfo = await svgInfo(fresh, chartSvgText, ".chart-tick");
    result.figureSaveChartSvg = chartSvg.name === "売上の推移.svg" && chartSvgInfo.ok && chartSvgInfo.xml && chartSvgInfo.xmlns
      && chartSvgInfo.width === chartSize.width && chartSvgInfo.height === chartSize.height && chartSvgInfo.text.includes("月ごとの売上");
    result.figureSvgCarriesPageStyles = chartSvgInfo.tickSize === "10px" && /^rgb\(107, 112, 120\)$/.test(chartSvgInfo.tickFill) && /system-ui|Segoe UI/.test(chartSvgInfo.tickFont);
    result.figureSaveChartSvgEvidence = JSON.stringify({ name: chartSvg.name, ...chartSvgInfo, text: chartSvgInfo.text?.slice(0, 80) });
    await writeFile(join(OUT, "figure-export-chart.svg"), chartSvgText, "utf8");

    await rightClick(fresh, mermaidSel);
    const mermaidMenu = await menuState(fresh);
    await choose(fresh, "copy");
    await waitClip(fresh, 2);
    const mermaidClip = await lastClip(fresh);
    const mermaidClipInfo = mermaidClip?.[0]?.type === "image/png" ? await pngInfo(fresh, mermaidClip[0].bytes) : null;
    await rightClick(fresh, mermaidSel);
    const mermaidSvg = await downloadOf(fresh, () => choose(fresh, "svg"), "mermaid.svg");
    const mermaidSvgInfo = await svgInfo(fresh, mermaidSvg.bytes.toString("utf8"), "");
    await rightClick(fresh, mermaidSel);
    const mermaidPng = await downloadOf(fresh, () => choose(fresh, "png"), "mermaid.png");
    result.figureMermaidExports = mermaidMenu.actions === "copy,png,svg"
      && mermaidClipInfo?.width === Math.round(mermaidSize.width * 2) && mermaidClipInfo?.height === Math.round(mermaidSize.height * 2) && mermaidClipInfo.ink > 200
      && mermaidSvg.name === "figure.svg" && mermaidSvgInfo.ok && mermaidSvgInfo.text.includes("開始") && mermaidSvgInfo.text.includes("判定")
      && mermaidPng.name === "figure.png";
    result.figureMermaidExportsEvidence = JSON.stringify({ mermaidMenu, mermaidSize, mermaidClipInfo, svg: { ...mermaidSvgInfo, text: mermaidSvgInfo.text?.slice(0, 60) }, png: mermaidPng.name });

    const imageSel = "#blocks figure.image-attachment img[data-attachment-image]";
    await rightClick(fresh, imageSel);
    const imageMenu = await menuState(fresh);
    result.figureMenuOpensOnImage = imageMenu.open && imageMenu.actions === "copy,save" && imageMenu.titles === "クリップボードにコピー,保存";
    await choose(fresh, "copy");
    await waitClip(fresh, 3);
    const imageClip = await lastClip(fresh);
    result.figureCopyImageKeepsBytes = imageClip?.[0]?.type === "image/png" && JSON.stringify(imageClip[0].bytes) === JSON.stringify(imageBytes);
    await rightClick(fresh, imageSel);
    const imageSave = await downloadOf(fresh, () => choose(fresh, "save"), "image.png");
    result.figureSaveImageKeepsFile = imageSave.name === "写真.png" && JSON.stringify([...imageSave.bytes]) === JSON.stringify(imageBytes);
    result.figureImageEvidence = JSON.stringify({ imageMenu, clipLength: imageClip?.[0]?.bytes.length, original: imageBytes.length, saved: imageSave.name });

    const plainPrevented = await fresh.evaluate(() => {
      const target = document.querySelector('#blocks .block-content[data-id="p1"]');
      const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: 300, clientY: 300 });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    });
    result.figureMenuLeavesTextAlone = !plainPrevented && !(await menuState(fresh)).open;

    await fresh.locator(chartSel).evaluate((node) => node.scrollIntoView({ block: "center" }));
    await fresh.locator(chartSel).focus();
    await fresh.waitForTimeout(100);
    const chartBox = await fresh.locator(chartSel).boundingBox();
    await fresh.keyboard.press("Shift+F10");
    const keyMenu = await menuState(fresh);
    await fresh.keyboard.press("ArrowDown");
    const afterDown = (await menuState(fresh)).focused;
    await fresh.keyboard.press("End");
    const afterEnd = (await menuState(fresh)).focused;
    await fresh.keyboard.press("Escape");
    const afterEscape = await fresh.evaluate((sel) => ({ open: !document.querySelector(".figure-menu").hidden, back: document.activeElement === document.querySelector(sel) }), chartSel);
    result.figureMenuOpensWithShiftF10 = keyMenu.open && keyMenu.focused === "copy" && Math.abs(keyMenu.top - (Math.max(0, chartBox.y) + 10)) <= 1 && Math.abs(keyMenu.left - (chartBox.x + 8)) <= 1
      && afterDown === "png" && afterEnd === "svg" && !afterEscape.open && afterEscape.back;
    result.figureMenuKeysEvidence = JSON.stringify({ keyMenu, chartBox, afterDown, afterEnd, afterEscape });
    await fresh.locator(imageSel).focus();
    await fresh.keyboard.press("ContextMenu");
    const imageKeyMenu = await menuState(fresh);
    await fresh.keyboard.press("Enter");
    await waitClip(fresh, 4);
    result.figureMenuOpensWithMenuKeyEvidence = JSON.stringify({ imageKeyMenu, clips: await clipCount(fresh) });
    result.figureMenuOpensWithMenuKey = imageKeyMenu.open && imageKeyMenu.actions === "copy,save" && await clipCount(fresh) === 4 && !(await menuState(fresh)).open;
    result.figureMermaidFocusable = await fresh.evaluate((sel) => document.querySelector(sel).tabIndex === 0, mermaidSel);

    const editorZoom = await zoomChecks(fresh, { chartSel, imageSel, overlay: "#image-lightbox", chartContent: "#image-lightbox-svg", imageContent: "#image-lightbox-image" },
      { tag: "editor", width: chartClipInfo?.width, height: chartClipInfo?.height, svgText: chartSvgText, imageBytes });
    result.figureMenuInEditorZoom = editorZoom.ok;
    result.figureMenuInEditorZoomEvidence = JSON.stringify(editorZoom);

    await fresh.locator("#page-lock-toggle").click();
    const clipsBeforeLock = await clipCount(fresh);
    await rightClick(fresh, chartSel);
    const lockedMenu = await menuState(fresh);
    await choose(fresh, "copy");
    await waitClip(fresh, clipsBeforeLock + 1);
    result.figureMenuWorksWhenLockedEvidence = JSON.stringify({ lockedMenu, clips: await clipCount(fresh) });
    result.figureMenuWorksWhenLocked = lockedMenu.open && await clipCount(fresh) === clipsBeforeLock + 1;
    await fresh.locator("#page-lock-toggle").click();

    await fresh.evaluate(() => { window.__savedClipboardItem = window.ClipboardItem; window.ClipboardItem = undefined; });
    await rightClick(fresh, chartSel);
    await choose(fresh, "copy");
    await fresh.waitForTimeout(200);
    const failNote = await fresh.evaluate(() => ({ status: document.querySelector("#status")?.textContent || "", notice: document.querySelector("#notice")?.textContent || "" }));
    await fresh.evaluate(() => { window.ClipboardItem = window.__savedClipboardItem; });
    result.figureCopyUnsupportedSays = /クリップボードにコピーできませんでした/.test(failNote.status + failNote.notice) && /PNG で保存/.test(failNote.status + failNote.notice);
    result.figureCopyUnsupportedEvidence = JSON.stringify(failNote);

    // 11) 狭い画面(800px): メニューが画面の中に収まる(右端の近くで押しても)。右クリックはグラフを選ぶ操作ではない(設定のペインを開かない。
    //     以前の形では、右ボタンを押した所でグラフが選ばれてペインが開き、狭い画面ではペインが図に重なってメニューが出なかった)
    await fresh.setViewportSize({ width: 800, height: 700 });
    await fresh.waitForTimeout(150);
    await fresh.locator(chartSel).evaluate((node) => node.scrollIntoView({ block: "center" }));
    await fresh.waitForTimeout(80);
    const narrowBox = await fresh.locator(chartSel).boundingBox();
    await fresh.mouse.click(narrowBox.x + narrowBox.width - 10, narrowBox.y + narrowBox.height / 2, { button: "right" });
    await fresh.waitForTimeout(80);
    const narrowMenu = await menuState(fresh);
    const paneHidden = await fresh.evaluate(() => document.querySelector("#chart-pane")?.hidden === true);
    result.figureMenuFitsNarrow = narrowMenu.open && narrowMenu.inView && paneHidden;
    result.figureMenuFitsNarrowEvidence = JSON.stringify({ narrowMenu, narrowBox });
    await fresh.keyboard.press("Escape");
    await fresh.setViewportSize({ width: 1280, height: 800 });

    const download = fresh.waitForEvent("download");
    await fresh.keyboard.press("Control+s");
    const savedPath = join(DOWNLOADS, "figure-export-saved.html");
    await (await download).saveAs(savedPath);
    const saved = await readFile(savedPath, "utf8");
    result.figureRuntimeInSavedHtml = saved.includes("attachFigureMenu") && saved.includes(".popover.page-menu{");
    const viewer = await context.newPage();
    viewer.on("pageerror", (error) => pageErrors.push("saved: " + String(error)));
    viewer.on("dialog", (dialog) => dialog.accept());
    await viewer.addInitScript(clipboardStub);
    await viewer.setViewportSize({ width: 1280, height: 800 });
    await viewer.goto(pathToFileURL(savedPath).href);
    await viewer.waitForFunction(() => document.querySelector("figure.image-attachment img")?.naturalWidth === 160, null, { timeout: 10000 }).catch(() => {});
    const savedChartSel = ".doc-chart-canvas:not(.doc-mermaid-canvas)";
    const savedPoint = await rightClick(viewer, savedChartSel);
    const savedMenu = await menuState(viewer);
    const savedMenuLook = await menuLook(viewer);
    const lookSame = sameLook(editorMenuLook, savedMenuLook);
    result.figureMenuInSavedHtml = savedMenu.open && savedMenu.actions === "copy,png,svg" && savedMenu.focused === "copy"
      && Math.abs(savedMenu.left - savedPoint.x) <= 1;
    result.figureMenuLooksSameInSavedHtml = lookSame.same;
    result.figureMenuLookEvidence = JSON.stringify(lookSame.diff);
    await choose(viewer, "copy");
    await waitClip(viewer, 1);
    const savedClip = await lastClip(viewer);
    const savedClipInfo = savedClip?.[0]?.type === "image/png" ? await pngInfo(viewer, savedClip[0].bytes) : null;
    await rightClick(viewer, savedChartSel);
    const savedSvg = await downloadOf(viewer, () => choose(viewer, "svg"), "saved-chart.svg");
    await rightClick(viewer, savedChartSel);
    const savedPng = await downloadOf(viewer, () => choose(viewer, "png"), "saved-chart.png");
    const savedPngInfo = await pngInfo(viewer, savedPng.bytes);
    result.figureSavedHtmlExportsChart = savedClipInfo?.width === chartClipInfo?.width && savedClipInfo?.height === chartClipInfo?.height
      && savedSvg.name === "売上の推移.svg" && savedPng.name === "売上の推移.png" && savedPngInfo.width === chartClipInfo?.width;
    result.figureSvgSameInEditorAndSaved = savedSvg.bytes.toString("utf8") === chartSvgText;
    result.figureSavedHtmlEvidence = JSON.stringify({ savedMenu, savedClipInfo, savedPngInfo, svgLength: [savedSvg.bytes.length, chartSvgText.length] });
    await rightClick(viewer, "figure.image-attachment img");
    const savedImage = await downloadOf(viewer, () => choose(viewer, "save"), "saved-image.png");
    await rightClick(viewer, ".doc-mermaid-canvas");
    const savedMermaidMenu = await menuState(viewer);
    await viewer.keyboard.press("Escape");
    await viewer.locator(savedChartSel).focus();
    await viewer.keyboard.press("Shift+F10");
    const savedKeyMenu = await menuState(viewer);
    await viewer.keyboard.press("Escape");
    result.figureSavedHtmlImageAndKeysEvidence = JSON.stringify({ name: savedImage.name, length: savedImage.bytes.length, savedMermaidMenu, savedKeyMenu });
    result.figureSavedHtmlImageAndKeys = savedImage.name === "写真.png" && JSON.stringify([...savedImage.bytes]) === JSON.stringify(imageBytes)
      && savedMermaidMenu.actions === "copy,png,svg" && savedKeyMenu.open && savedKeyMenu.focused === "copy";
    const savedZoom = await zoomChecks(viewer, { chartSel: savedChartSel, imageSel: "figure.image-attachment img", overlay: ".doc-zoom", chartContent: ".doc-zoom .doc-zoom-svg", imageContent: ".doc-zoom > img" },
      { tag: "saved", width: chartClipInfo?.width, height: chartClipInfo?.height, svgText: chartSvgText, imageBytes });
    result.figureMenuInSavedZoom = savedZoom.ok;
    result.figureMenuInSavedZoomEvidence = JSON.stringify(savedZoom);
    await viewer.close();

    result.figureRuntimeOnlyWithFigures = await fresh.evaluate(() => {
      const html = window.SingleHtmlFormat.buildPortableHtml({ pages: [{ id: "Q", title: "文字だけ", blocks: [{ id: "q1", type: "paragraph", text: "本文" }] }], fonts: [], attachments: [] });
      return !html.includes("attachFigureMenu") && !html.includes(".popover");
    });
  } finally {
    await fresh.close();
  }

  const desk = await context.newPage();
  desk.on("pageerror", (error) => pageErrors.push("desktop: " + String(error)));
  desk.on("dialog", (dialog) => dialog.accept());
  await desk.addInitScript(() => {
    window.__desktopCalls = [];
    window.__TAURI__ = { core: { invoke: async (command, args, options) => {
      window.__desktopCalls.push({ command, head: args instanceof Uint8Array ? [...args.slice(0, 8)] : null, length: args instanceof Uint8Array ? args.length : 0, name: options?.headers?.["x-file-name"] ?? null });
      if (command === "read_document") return window.__openThis || null;
      return command === "save_attachment" ? "C:\\saved\\" + decodeURIComponent(options?.headers?.["x-file-name"] || "") : null;
    } } };
  });
  try {
    let browserDownloads = 0;
    desk.on("download", () => { browserDownloads += 1; });
    await desk.setViewportSize({ width: 1280, height: 800 });
    await desk.goto("http://127.0.0.1:" + PORT + "/");
    await desk.waitForSelector("#blocks .block-content");
    const html = await desk.evaluate(() => window.SingleHtmlFormat.buildPortableHtml({ pages: [{ id: "D", title: "デスクトップ", blocks: [
      { id: "dt", type: "table", tableHeader: true, rows: [[{ text: "x" }, { text: "y" }], [{ text: "1" }, { text: "3" }], [{ text: "2" }, { text: "5" }]] },
      { id: "dc", type: "chart", text: 'table(id="dt")\nplot(A2:A3, B2:B3)' },
    ] }], fonts: [], attachments: [] }));
    await desk.evaluate((contents) => { window.__openThis = { contents, name: "desk.html", path: "C:\\docs\\desk.html", stamp: null }; }, html);
    await openMenu(desk, "file");
    await desk.locator("#menu-open-document").click();
    await desk.waitForSelector('#blocks .block[data-id="dc"] .doc-chart-canvas svg', { timeout: 10000 });
    await rightClick(desk, '#blocks .block[data-id="dc"] .doc-chart-canvas');
    await choose(desk, "png");
    await desk.waitForFunction(() => window.__desktopCalls.some((call) => call.command === "save_attachment"), null, { timeout: 5000 }).catch(() => {});
    const calls = await desk.evaluate(() => window.__desktopCalls.filter((call) => call.command === "save_attachment"));
    const status = await desk.evaluate(() => document.querySelector("#status")?.textContent || "");
    result.figureDesktopUsesSaveDialog = calls.length === 1 && decodeURIComponent(calls[0].name || "") === "figure.png"
      && JSON.stringify(calls[0].head) === JSON.stringify([137, 80, 78, 71, 13, 10, 26, 10]) && browserDownloads === 0 && status.includes("C:\\saved\\figure.png");
    result.figureDesktopEvidence = JSON.stringify({ calls, status, browserDownloads });
  } finally {
    await desk.close();
  }
  result.figureExportNoPageErrors = pageErrors.length === 0;
  result.figureExportPageErrors = JSON.stringify(pageErrors);
  return result;
}
