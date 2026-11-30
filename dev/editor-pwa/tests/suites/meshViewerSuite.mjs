// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { OUT, PORT, waitUntil, nextFrames } from "../lib.mjs";
import { binaryStl, asciiStl, cubeTriangles, standard3mf, slicer3mf, cubeGlb, manyTriangleStl } from "../meshFixtures.mjs";

// ---- 3D のメッシュ(Issue #336。STL・3MF・GLB を添付すると、回す・断面を見る窓になる。保存HTMLでも同じ) ----
// ユーザー指示「STL などの 3D のメッシュを表示して、動かしていろいろな角度から見たり、断面を見たりしたい」
// 「HTML でも切ったり回したりできるようにする。そうでないと意味がない」「3MF・STL・GLB の3つ」
// 心配「重いファイルを開く間に、ほかの表示が遅れたり、操作が重くなったりしないか」→ 読むのは Worker、大きいファイルは押すまで読まない
export default async function meshViewerSuite({ context }) {
  const result = {};
  const evidence = {};
  const page = await context.newPage();
  page.on("dialog", (dialog) => dialog.accept());
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  const folder = join(OUT, "mesh-viewer");
  mkdirSync(folder, { recursive: true });

  const measure = (target) => target.evaluate(async (host) => {
    const viewer = host.meshViewer;
    if (!viewer?.renderer) return null;
    const url = viewer.renderer.snapshot();
    const image = new Image();
    await new Promise((resolve) => { image.onload = resolve; image.src = url; });
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context2d = canvas.getContext("2d");
    context2d.drawImage(image, 0, 0);
    const data = context2d.getImageData(0, 0, canvas.width, canvas.height).data;
    const counts = { object: 0, red: 0, green: 0, blue: 0, cap: 0, gray: 0, total: data.length / 4 };
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      if (Math.abs(r - 247) < 3 && Math.abs(g - 247) < 3 && Math.abs(b - 250) < 3) continue;
      counts.object += 1;
      if (Math.abs(r - 219) < 8 && Math.abs(g - 97) < 8 && Math.abs(b - 77) < 8) counts.cap += 1;
      else if (r > 60 && g < 45 && b < 45) counts.red += 1;
      else if (g > 60 && r < 45 && b < 45) counts.green += 1;
      else if (b > 60 && r < 45 && g < 45) counts.blue += 1;
      else if (Math.abs(r - g) < 20 && b >= g - 4 && r > 40) counts.gray += 1;
    }
    return counts;
  });
  const attach = async (name, mimeType, buffer) => {
    await page.locator("#blocks .block-content").last().click();
    await page.locator("#attach-input").setInputFiles({ name, mimeType, buffer });
    await waitUntil(page, "添付ができる", (fileName) => [...document.querySelectorAll("#blocks .mesh-attachment strong, #blocks .attachment strong")].some((node) => node.textContent === fileName), name);
    return page.locator("#blocks .block.type-attachment").filter({ hasText: name }).locator(".mesh-frame");
  };
  const waitOpen = (frame) => frame.evaluate((host) => new Promise((resolve) => {
    const started = performance.now();
    const check = () => {
      if (host.meshViewer?.isOpen) resolve(true);
      else if (performance.now() - started > 15000) resolve(false);
      else setTimeout(check, 50);
    };
    check();
  }));

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`http://127.0.0.1:${PORT}/`);
    await page.waitForSelector("#blocks .block-content");

    const stlFrame = await attach("cube.stl", "application/vnd.ms-pki.stl", binaryStl(cubeTriangles(10)));
    const stlOpened = await waitOpen(stlFrame);
    await nextFrames(page);
    const stl = await measure(stlFrame);
    const stlInfo = await stlFrame.evaluate((host) => host.querySelector(".mesh-info")?.textContent || "");
    await page.screenshot({ path: join(folder, "stl-1280.png") });
    evidence.stl = { stlOpened, stl, stlInfo };
    result.meshStlShowsViewer = stlOpened && Boolean(stl) && stl.object > 2000 && stl.gray > 1000 && /10\.0 × 10\.0 × 10\.0 mm/.test(stlInfo) && /12 三角形/.test(stlInfo);

    const box = await stlFrame.locator(".mesh-canvas").boundingBox();
    const before = await stlFrame.evaluate((host) => ({ ...host.meshViewer.renderer.state, target: [...host.meshViewer.renderer.state.target] }));
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 40, { steps: 6 });
    await page.mouse.up();
    const rotated = await stlFrame.evaluate((host) => ({ yaw: host.meshViewer.renderer.state.yaw, pitch: host.meshViewer.renderer.state.pitch }));
    await page.mouse.wheel(0, -300);
    const zoomed = await stlFrame.evaluate((host) => host.meshViewer.renderer.state.distance);
    await stlFrame.locator('.mesh-view[data-view="top"]').click();
    const top = await stlFrame.evaluate((host) => host.meshViewer.renderer.state.pitch);
    const selectedAfterDrag = await page.evaluate(() => document.querySelectorAll("#blocks .block.selected").length);
    evidence.controls = { before: { yaw: before.yaw, pitch: before.pitch, distance: before.distance }, rotated, zoomed, top, selectedAfterDrag };
    result.meshControlsRotateZoomView = Math.abs(rotated.yaw - before.yaw) > 0.3 && Math.abs(rotated.pitch - before.pitch) > 0.1
      && zoomed < before.distance && top > 1.5;

    await stlFrame.locator('.mesh-view[data-view="iso"]').click();
    await stlFrame.locator(".mesh-section-axis").selectOption("2");
    await nextFrames(page);
    const capped = await measure(stlFrame);
    await stlFrame.evaluate((host) => host.meshViewer.renderer.setCap(false));
    const uncapped = await measure(stlFrame);
    await stlFrame.evaluate((host) => host.meshViewer.renderer.setCap(true));
    await stlFrame.locator(".mesh-section-offset").fill("200");
    const lowCut = await stlFrame.evaluate((host) => host.meshViewer.renderer.state.section);
    await stlFrame.locator(".mesh-section-flip").click();
    const flipped = await stlFrame.evaluate((host) => host.meshViewer.renderer.state.section);
    await page.screenshot({ path: join(folder, "section-1280.png") });
    await stlFrame.locator(".mesh-section-axis").selectOption("");
    const off = await stlFrame.evaluate((host) => host.meshViewer.renderer.state.section);
    evidence.section = { capped, uncapped, lowCut, flipped, off };
    result.meshSectionShowsCap = Boolean(capped) && capped.cap > 1500 && uncapped.cap < 50
      && lowCut?.axis === 2 && Math.abs(lowCut.offset - 0.2) < 0.01 && flipped?.flip === true && off === null;

    const ascii = await attach("tetra.stl", "", asciiStl(cubeTriangles(5)));
    const asciiOk = await waitOpen(ascii);
    const mf = await attach("colors.3mf", "model/3mf", standard3mf());
    const mfOk = await waitOpen(mf);
    await nextFrames(page);
    const mfPixels = await measure(mf);
    const mfInfo = await mf.evaluate((host) => host.querySelector(".mesh-info")?.textContent || "");
    const slicer = await attach("bambu.3mf", "", slicer3mf());
    const slicerOk = await waitOpen(slicer);
    await nextFrames(page);
    const slicerPixels = await measure(slicer);
    const glb = await attach("cube.glb", "model/gltf-binary", cubeGlb());
    const glbOk = await waitOpen(glb);
    await nextFrames(page);
    const glbPixels = await measure(glb);
    evidence.formats = { asciiOk, mfOk, mfPixels, mfInfo, slicerOk, slicerPixels, glbOk, glbPixels };
    result.meshReadsAllFormats = asciiOk && mfOk && slicerOk && glbOk
      && mfPixels?.red > 300 && mfPixels?.blue > 30 && mfPixels?.gray > 300 && /30\.0 × 10\.0 × 10\.0 mm/.test(mfInfo)
      && slicerPixels?.green > 300 && slicerPixels?.red > 10
      && glbPixels?.red > 300 && glbPixels?.green > 10;

    // 同時に動かす窓は 4 つまで(WebGL の窓の数には上限がある)。5 つ目が開くと、いちばん古い窓は静止画の待ちに戻る
    const openCount = await page.evaluate(() => [...document.querySelectorAll("#blocks .mesh-frame")].filter((host) => host.meshViewer?.isOpen).length);
    const firstClosed = await stlFrame.evaluate((host) => !host.meshViewer.isOpen && !host.querySelector(".mesh-open").hidden);
    evidence.active = { openCount, firstClosed };
    result.meshLimitsActiveViewers = openCount === 4 && firstClosed;

    const glbRow = page.locator("#blocks .block.type-attachment").filter({ hasText: "cube.glb" });
    await glbRow.locator(".mesh-canvas").evaluate((canvas) => { canvas.dataset.keep = "1"; });
    await glb.evaluate((host) => { host.meshViewer.renderer.state.yaw = 1.234; });
    // 窓の中の操作(断面のつまみなど。窓が作る DOM の変化と input・change)は、行を作り直す理由にしない。ほかのブロックで Enter して
    // 描き直しても、行はそのまま(目印は属性にしない。属性を付けると、それも行の変化になる)。ページの最後の行は別の理由で作り直される
    // ことがあるので、途中の行(bambu.3mf)で見る
    const middleRow = page.locator("#blocks .block.type-attachment").filter({ hasText: "bambu.3mf" });
    await middleRow.evaluate((row) => { row.meshRowKeep = true; });
    await middleRow.locator(".mesh-section-axis").selectOption("0");
    await middleRow.locator(".mesh-section-offset").fill("300");
    await middleRow.locator(".mesh-section-flip").click();
    await middleRow.locator(".mesh-section-axis").selectOption("");
    await page.locator("#blocks .block.type-paragraph .block-content").first().click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await nextFrames(page, 3);
    const rowKept = await middleRow.evaluate((row) => row.meshRowKeep === true).catch(() => false);
    // 帯の操作で、添付のブロックの文字が変わらない(以前は枠の中の文字が書き込まれた)
    const attachmentTexts = await page.evaluate(() => window.__docEditorPages.documentCopy().pages[0].blocks.filter((block) => block.type === "attachment").map((block) => block.text || ""));
    evidence.attachmentTexts = attachmentTexts;
    evidence.rowKept = rowKept;
    await glbRow.locator('.image-align-button[data-align="center"]').evaluate((button) => button.click());
    await nextFrames(page, 3);
    const kept = await glbRow.evaluate((row) => ({ align: row.dataset.align, keep: row.querySelector(".mesh-canvas")?.dataset.keep || "", yaw: row.querySelector(".mesh-frame")?.meshViewer?.renderer?.state.yaw }));
    evidence.kept = kept;
    result.meshViewerSurvivesRowRebuild = rowKept && attachmentTexts.every((text) => text === "") && kept.align === "center" && kept.keep === "1" && Math.abs(kept.yaw - 1.234) < 1e-6;

    const big = await attach("big.stl", "model/stl", manyTriangleStl(240000));
    // 添付の直後の片付け(大きな文字列の始末など)が落ち着いてから測る
    await page.waitForTimeout(800);
    await nextFrames(page, 3);
    const waiting = await big.evaluate((host) => ({ open: Boolean(host.meshViewer?.isOpen), button: !host.querySelector(".mesh-open")?.hidden, label: host.querySelector(".mesh-placeholder")?.textContent || "" }));
    // 読み取りが Worker で行われたかを数える(この大きさなら画面の側で読んでも速いので、時間だけでは Worker を外しても気づけない)
    await page.evaluate(() => {
      const Original = window.Worker;
      window.__meshWorkers = 0;
      window.Worker = class extends Original {
        constructor(...args) {
          super(...args);
          window.__meshWorkers += 1;
        }
      };
    });
    const timing = await big.evaluate((host) => new Promise((resolve) => {
      let last = performance.now();
      let worst = 0;
      const started = last;
      const tick = () => {
        const now = performance.now();
        worst = Math.max(worst, now - last);
        last = now;
        if (host.meshViewer.isOpen) resolve({ worst: Math.round(worst), took: Math.round(now - started), steps: host.meshViewer.lastTimings });
        else if (now - started > 20000) resolve({ worst: Math.round(worst), took: -1 });
        else setTimeout(tick, 0);
      };
      host.querySelector(".mesh-open").click();
      setTimeout(tick, 0);
    }));
    const workers = await page.evaluate(() => window.__meshWorkers);
    evidence.big = { waiting, timing, workers };
    result.meshBigFileWaitsAndStaysResponsive = !waiting.open && waiting.button && /big\.stl/.test(waiting.label) && timing.took > 0 && timing.worst < 250 && workers >= 1;

    const broken = await attach("broken.glb", "model/gltf-binary", Buffer.from("not a glb at all"));
    await waitUntil(page, "一言が出る", () => [...document.querySelectorAll("#blocks .mesh-message")].some((node) => !node.hidden && node.textContent), null, { soft: true });
    const brokenText = await broken.evaluate((host) => host.querySelector(".mesh-message")?.textContent || "");
    evidence.broken = brokenText;
    result.meshBrokenFileShowsMessage = /GLB として読めません/.test(brokenText);

    // 見せる向き(エディタだけ)。ファイルの座標は変えず、上にする軸と水平の回しをブロックに書く。Undo で戻り、保存HTMLもその向き
    // ユーザー指示「CAD によって座標系が違うので、エディタで向きを整えて設定できるようにしたい。ビューア(保存HTML)には要らない」
    const tallTriangles = cubeTriangles(1).map((triangle) => triangle.map(([x, y, z]) => [x * 10, y * 20, z * 40]));
    const tall = await attach("tall.stl", "application/vnd.ms-pki.stl", binaryStl(tallTriangles));
    await tall.scrollIntoViewIfNeeded();
    const tallOpened = await waitOpen(tall);
    const tallState = () => tall.evaluate((host) => {
      const row = host.closest(".block");
      const block = window.__docEditorPages.documentCopy().pages[0].blocks.find((item) => item.id === row.dataset.id);
      return { info: host.querySelector(".mesh-info")?.textContent || "", orientation: host.meshViewer?.orientation, stored: block?.meshOrientation || "", up: host.querySelector(".mesh-orient-up")?.value, reset: !host.querySelector(".mesh-orient-reset")?.hidden };
    });
    const orientBefore = await tallState();
    await tall.locator(".mesh-orient-up").selectOption("+Y");
    await nextFrames(page);
    const orientUpY = await tallState();
    const upYPixels = await measure(tall);
    await tall.locator(".mesh-orient-turn").click();
    const orientTurned = await tallState();
    await page.locator("#blocks .block-content").first().click();
    await page.keyboard.press("Control+z");
    await nextFrames(page, 3);
    const orientUndone = await tallState();
    await page.keyboard.press("Control+y");
    await nextFrames(page, 3);
    const orientRedone = await tallState();
    evidence.orientation = { tallOpened, orientBefore, orientUpY, upYPixels, orientTurned, orientUndone, orientRedone };
    result.meshOrientationSetInEditor = tallOpened
      && /10\.0 × 20\.0 × 40\.0 mm/.test(orientBefore.info) && orientBefore.stored === "" && !orientBefore.reset
      && /10\.0 × 40\.0 × 20\.0 mm/.test(orientUpY.info) && orientUpY.stored === "+Y" && orientUpY.orientation === "+Y" && orientUpY.reset && upYPixels?.object > 2000
      && /40\.0 × 10\.0 × 20\.0 mm/.test(orientTurned.info) && orientTurned.stored === "+Y 90"
      && orientUndone.stored === "+Y" && orientUndone.orientation === "+Y" && /10\.0 × 40\.0 × 20\.0 mm/.test(orientUndone.info)
      && orientRedone.stored === "+Y 90" && orientRedone.orientation === "+Y 90" && /40\.0 × 10\.0 × 20\.0 mm/.test(orientRedone.info);

    // 保存HTML: 3D のある文書にだけ、窓のスクリプトと CSS を入れる(ユーザー「HTML でも切ったり回したり」)。
    await page.evaluate(() => { window.showSaveFilePicker = undefined; });
    await page.locator("#doc-title").click();
    const download = page.waitForEvent("download");
    await page.keyboard.press("Control+s");
    const downloaded = join(folder, "mesh-download.html");
    await (await download).saveAs(downloaded);
    const html = readFileSync(downloaded, "utf8");
    const plain = await page.evaluate(() => window.SingleHtmlFormat.buildPortableHtml({ pages: [{ id: "P", title: "x", blocks: [{ id: "a", type: "paragraph", text: "x" }] }], fonts: [], attachments: [] }));
    const file = join(folder, "mesh-saved.html");
    writeFileSync(file, html);
    const saved = await context.newPage();
    const savedErrors = [];
    saved.on("pageerror", (error) => savedErrors.push(String(error)));
    await saved.setViewportSize({ width: 1280, height: 900 });
    await saved.goto(pathToFileURL(file).href);
    const savedFrame = saved.locator(".mesh-frame").first();
    await savedFrame.scrollIntoViewIfNeeded();
    const savedOpened = await waitOpen(savedFrame);
    if (!savedOpened) {
      // 開かないときは、押す所を探しに行くと止まって結果が残らないので、様子だけ残して不合格にする
      evidence.saved = { savedOpened, savedErrors, frame: await savedFrame.evaluate((host) => host.outerHTML.slice(0, 600)), status: await saved.evaluate(() => document.querySelector("#status")?.textContent || "") };
      await saved.close();
      throw new Error("保存HTMLで 3D の窓が開かない");
    }
    await nextFrames(saved);
    const savedPixels = await measure(savedFrame);
    await savedFrame.locator(".mesh-section-axis").selectOption("2");
    await nextFrames(saved);
    const savedCut = await measure(savedFrame);
    const sbox = await savedFrame.locator(".mesh-canvas").boundingBox();
    const sBefore = await savedFrame.evaluate((host) => host.meshViewer.renderer.state.yaw);
    await saved.mouse.move(sbox.x + sbox.width / 2, sbox.y + sbox.height / 2);
    await saved.mouse.down();
    await saved.mouse.move(sbox.x + sbox.width / 2 + 100, sbox.y + sbox.height / 2, { steps: 5 });
    await saved.mouse.up();
    const sAfter = await savedFrame.evaluate((host) => host.meshViewer.renderer.state.yaw);
    const savedTall = saved.locator(".mesh-attachment").filter({ hasText: "tall.stl" }).locator(".mesh-frame");
    await savedTall.scrollIntoViewIfNeeded();
    const savedTallOpened = await waitOpen(savedTall);
    const savedOrientation = await savedTall.evaluate((host) => ({ info: host.querySelector(".mesh-info")?.textContent || "", orientation: host.meshViewer?.orientation, tools: host.querySelectorAll(".mesh-orient").length }));
    const inManifest = /"orientation":\s*"\+Y 90"/.test(html);
    const reopened = await page.evaluate((text) => {
      const fmt = window.SingleHtmlFormat;
      const blocks = fmt.flatDocumentOf(fmt.parsePortableHtml(text)).pages[0].blocks;
      const crafted = text.replace(/"orientation":\s*"\+Y 90"/, '"orientation": "up please"');
      const craftedBlocks = fmt.flatDocumentOf(fmt.parsePortableHtml(crafted)).pages[0].blocks;
      return { values: blocks.filter((block) => block.meshOrientation).map((block) => block.meshOrientation), crafted: craftedBlocks.filter((block) => block.meshOrientation !== undefined).length };
    }, html);
    evidence.savedOrientation = { savedTallOpened, ...savedOrientation, inManifest, reopened };
    result.meshOrientationKeptInSavedHtml = savedTallOpened && savedOrientation.orientation === "+Y 90" && /40\.0 × 10\.0 × 20\.0 mm/.test(savedOrientation.info) && savedOrientation.tools === 0 && inManifest
      && reopened.values.join() === "+Y 90" && reopened.crafted === 0;
    const bigWaits = await saved.locator(".mesh-frame").filter({ has: saved.locator(".mesh-placeholder", { hasText: "big.stl" }) }).count();
    await saved.screenshot({ path: join(folder, "saved-1280.png") });
    await saved.close();
    evidence.saved = { savedOpened, savedPixels, savedCut, sBefore, sAfter, bigWaits, savedErrors, hasRuntime: html.includes("meshViewerFactory"), plainHasRuntime: plain.includes("meshViewerFactory"), plainHasCss: plain.includes("mesh-frame") };
    result.meshSavedHtmlRotatesAndCuts = savedOpened && savedPixels?.object > 2000 && savedCut?.cap > 1000 && Math.abs(sAfter - sBefore) > 0.3
      && savedErrors.length === 0 && html.includes("meshViewerFactory") && !plain.includes("meshViewerFactory") && !plain.includes("mesh-frame");

    await page.setViewportSize({ width: 800, height: 800 });
    const narrowFrame = page.locator("#blocks .block.type-attachment").filter({ hasText: "cube.glb" }).locator(".mesh-frame");
    await narrowFrame.scrollIntoViewIfNeeded();
    await nextFrames(page, 3);
    const narrow = await narrowFrame.evaluate((host) => {
      const frame = host.getBoundingClientRect();
      const bar = host.querySelector(".mesh-bar");
      const items = [...host.querySelectorAll(".mesh-bar > *")].filter((item) => !item.hidden).map((item) => item.getBoundingClientRect());
      return { open: Boolean(host.meshViewer?.isOpen), barShown: Boolean(bar && !bar.hidden), inside: items.every((r) => r.left >= frame.left - 1 && r.right <= frame.right + 1), canvasHeight: Math.round(host.querySelector(".mesh-canvas")?.getBoundingClientRect().height || 0) };
    });
    await page.screenshot({ path: join(folder, "glb-800.png") });
    evidence.narrow = narrow;
    result.meshNarrowBarFits = narrow.open && narrow.barShown && narrow.inside && narrow.canvasHeight > 120;

    // v349: 正規表現の「.」が任意の1字で、xstl・a3mf が 3D になり、拡張子の無い名前(cube)も「ube」を拡張子と読んで、
    // 種類 model/stl を見なかった
    const kinds = await page.evaluate(() => {
      const fmt = window.SingleHtmlFormat;
      return [["xstl", ""], ["a3mf", ""], ["stl", ""], ["cube", "model/stl"], ["cube", "application/vnd.ms-pki.stl"], ["cube.STL", ""], ["part.3mf", ""], ["cube.txt", "model/stl"]]
        .map(([name, mime]) => fmt.isMeshAttachment({ name, mime }));
    });
    evidence.kinds = kinds;
    result.meshKindNeedsDotExtension = JSON.stringify(kinds) === JSON.stringify([false, false, false, true, true, true, true, false]);

    result.meshNoPageErrors = pageErrors.length === 0;
  } catch (error) {
    evidence.crash = String(error?.message || error).slice(0, 300);
  } finally {
    await page.close();
  }
  result.meshViewerEvidence = JSON.stringify({ ...evidence, pageErrors });
  return result;
}
