// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { PORT } from "../lib.mjs";

// ---- 窓に落とした文書を開く・落とす場所で決まる動き(Issue #347) ----
// ユーザー指示(2026-12-02)「HTML ファイルをドラッグして開く機能が欲しい。もし編集中のファイルがあるなら、保存の確認や、内容が消えてしまうことを知らせるメッセージを出してほしい」。
// ユーザー決定(2026-12-03): 本文の外の枠(ページの一覧・メニューと道具の帯)へ落とした文書は開き、文書の中(題名・本文・本文の下)へ落としたものは添付。
// 落とす前に、カーソルの近くへ「開く」か「添付」かを出す。デスクトップ版は Tauri の知らせ(tauri://drag-enter・drag-over・drag-drop)で受ける。
export default async function documentDropSuite({ context }) {
  const result = {};
  const docHtml = (page, title) => page.evaluate((t) => window.SingleHtmlFormat.buildPortableHtml({
    pages: [{ id: "D", title: t, blocks: [{ id: "d1", type: "paragraph", text: "落とした文書の本文" }, { id: "d2", type: "paragraph", text: "二段目" }] }], fonts: [], attachments: [],
  }), title);
  const title = (page) => page.evaluate(() => document.querySelector("#doc-title")?.textContent);
  const attachmentNames = (page) => page.evaluate(() => [...document.querySelectorAll("#blocks .block.type-attachment")].map((node) => node.textContent));
  // 段の並び(添付は名前、ほかは本文)。どこへ入ったかを見る。
  const rowOrder = (page) => page.evaluate(() => [...document.querySelectorAll("#blocks > .block-node > .block")].map((row) => (row.classList.contains("type-attachment") ? "添付:" : "") + row.textContent.trim().slice(0, 12)));
  const makeDirty = async (page) => {
    await page.locator("#blocks .block-content").first().click();
    await page.keyboard.press("End");
    await page.keyboard.type("未保存の文");
    await page.waitForTimeout(150);
  };
  // 落とす点: 枠(page-tree・menu)と、文書の中(block = 1段目の下の方・title = 題名・below = 本文の下の空き)。
  const pointScript = `(where) => {
    const rect = (s) => document.querySelector(s).getBoundingClientRect();
    if (where === "page-tree") { const r = rect("#page-tree"); return { x: r.left + 40, y: r.bottom - 60 }; }
    if (where === "menu") { const r = rect("#menu-file-button"); return { x: r.left + 5, y: r.top + 5 }; }
    if (where === "title") { const r = rect("#doc-title"); return { x: r.left + 20, y: r.top + r.height / 2 }; }
    if (where === "block") { const r = rect("#blocks > .block-node > .block"); return { x: r.left + 40, y: r.bottom - 3 }; }
    const r = rect("#blocks"); return { x: r.left + 40, y: r.bottom + 30 };
  }`;
  const fire = (page, files, where, drop) => page.evaluate(({ list, where, drop, pointScript }) => {
    const { x, y } = eval(pointScript)(where);
    const target = document.elementFromPoint(x, y);
    const transfer = new DataTransfer();
    list.forEach((file) => transfer.items.add(new File([file.text], file.name, { type: file.type })));
    const options = { bubbles: true, cancelable: true, dataTransfer: transfer, clientX: x, clientY: y };
    target.dispatchEvent(new DragEvent("dragover", options));
    const hint = document.querySelector("#file-drop-hint");
    const shown = hint && !hint.hidden ? hint.textContent : null;
    if (!drop) return { hint: shown };
    const event = new DragEvent("drop", options);
    target.dispatchEvent(event);
    return { hint: shown, prevented: event.defaultPrevented, hiddenAfter: !hint || hint.hidden };
  }, { list: files, where, drop, pointScript });

  // ブラウザ版
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  const dialogs = [];
  let answer = true;
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    if (answer) dialog.accept(); else dialog.dismiss();
  });
  try {
    await page.goto("http://127.0.0.1:" + PORT + "/");
    await page.waitForSelector("#blocks .block-content");
    const html = await docHtml(page, "落とした文書");
    const docFile = (name, text = html) => [{ name, text, type: "text/html" }];

    // 枠へ落とした文書は開く(ページの一覧は本文の欄の外。受けないとブラウザがファイルへ移る)
    const onTree = await fire(page, docFile("落とした文書.html"), "page-tree", true);
    await page.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "落とした文書", null, { timeout: 5000 }).catch(() => {});
    result.dropOnFrameOpensDocument = (await title(page)) === "落とした文書" && onTree.prevented
      && (await page.evaluate(() => document.querySelector("#blocks")?.textContent.includes("落とした文書の本文"))) && dialogs.length === 0;
    result.dropHintSaysOpen = onTree.hint === "開く" && onTree.hiddenAfter;

    await makeDirty(page);
    answer = false;
    const html2 = await docHtml(page, "二つ目の文書");
    await fire(page, docFile("二つ目.html", html2), "menu", true);
    await page.waitForTimeout(600);
    result.dropAsksBeforeDiscarding = dialogs.length === 1 && /今の変更は消えます/.test(dialogs[0]) && dialogs[0].includes("二つ目.html");
    result.dropCancelKeepsDocument = (await title(page)) === "落とした文書"
      && (await page.evaluate(() => document.querySelector("#blocks")?.textContent.includes("未保存の文")));
    answer = true;
    await fire(page, docFile("二つ目.html", html2), "menu", true);
    await page.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "二つ目の文書", null, { timeout: 5000 }).catch(() => {});
    result.dropAcceptOpensDocument = (await title(page)) === "二つ目の文書" && dialogs.length === 2;

    // 文書の中へ落とした文書は、開かずに指した所へ添付する
    const onBlock = await fire(page, docFile("本文へ.html"), "block", true);
    await page.waitForFunction(() => [...document.querySelectorAll("#blocks .block.type-attachment")].some((n) => n.textContent.includes("本文へ.html")), null, { timeout: 5000 }).catch(() => {});
    let order = await rowOrder(page);
    result.dropOnBodyAttachesDocument = (await title(page)) === "二つ目の文書" && dialogs.length === 2
      && order[1]?.startsWith("添付:") && order[1].includes("本文へ.html");
    result.dropHintSaysAttachHere = onBlock.hint === "添付";

    const onTitle = await fire(page, [{ name: "上へ.txt", text: "x", type: "text/plain" }], "title", true);
    await page.waitForFunction(() => [...document.querySelectorAll("#blocks .block.type-attachment")].some((n) => n.textContent.includes("上へ.txt")), null, { timeout: 5000 }).catch(() => {});
    order = await rowOrder(page);
    result.dropOnTitleAttachesAtTop = order[0]?.startsWith("添付:") && order[0].includes("上へ.txt") && onTitle.hint === "添付";

    const below = await fire(page, [{ name: "下へ.txt", text: "x", type: "text/plain" }], "below", true);
    await page.waitForFunction(() => [...document.querySelectorAll("#blocks .block.type-attachment")].some((n) => n.textContent.includes("下へ.txt")), null, { timeout: 5000 }).catch(() => {});
    order = await rowOrder(page);
    result.dropBelowBodyAttachesAtBottom = order.at(-1)?.startsWith("添付:") && order.at(-1).includes("下へ.txt") && below.hint === "添付";

    // 枠へ落とした文書でないファイルは、カーソルの所へ添付する(ふつうの HTML も同じ)
    const plain = await fire(page, [{ name: "ふつうのページ.html", text: "<!doctype html><p>ふつう</p>", type: "text/html" }], "page-tree", true);
    await page.waitForFunction(() => [...document.querySelectorAll("#blocks .block.type-attachment")].some((n) => n.textContent.includes("ふつうのページ.html")), null, { timeout: 5000 }).catch(() => {});
    result.dropPlainHtmlOnFrameAttaches = (await title(page)) === "二つ目の文書" && dialogs.length === 2
      && (await attachmentNames(page)).some((text) => text.includes("ふつうのページ.html")) && plain.hint === "開く";
    const memo = await fire(page, [{ name: "メモ.txt", text: "memo", type: "text/plain" }], "page-tree", true);
    await page.waitForFunction(() => [...document.querySelectorAll("#blocks .block.type-attachment")].some((n) => n.textContent.includes("メモ.txt")), null, { timeout: 5000 }).catch(() => {});
    result.dropFileOnFrameAttachesAtCursor = memo.hint === "添付" && memo.prevented
      && (await attachmentNames(page)).some((text) => text.includes("メモ.txt"));

    const several = await fire(page, [...docFile("三つ目.html"), { name: "メモ2.txt", text: "memo", type: "text/plain" }], "page-tree", true);
    await page.waitForFunction(() => [...document.querySelectorAll("#blocks .block.type-attachment")].some((n) => n.textContent.includes("メモ2.txt")), null, { timeout: 5000 }).catch(() => {});
    const names = await attachmentNames(page);
    result.dropSeveralFilesAttach = (await title(page)) === "二つ目の文書" && several.hint === "添付"
      && names.some((text) => text.includes("三つ目.html")) && names.some((text) => text.includes("メモ2.txt"));

    // 窓の外へ出たら、知らせを消す
    await fire(page, docFile("x.html"), "block", false);
    result.dropHintHidesOnLeave = await page.evaluate(() => {
      document.querySelector("#page-tree").dispatchEvent(new DragEvent("dragleave", { bubbles: true, relatedTarget: null }));
      return document.querySelector("#file-drop-hint")?.hidden === true;
    });
  } finally {
    await page.close();
  }

  // デスクトップ版(Tauri の知らせのまね)
  const desk = await context.newPage();
  await desk.setViewportSize({ width: 1280, height: 800 });
  await desk.addInitScript(() => {
    window.__calls = [];
    window.__files = {};
    window.__dropped = [];
    window.__listeners = {};
    window.__confirm = true;
    window.__TAURI__ = {
      core: {
        invoke: async (command, args) => {
          window.__calls.push({ command, path: args?.path ?? null });
          if (command === "read_dropped_file") {
            if (!window.__dropped.includes(args.path)) throw new Error("窓に落とされたファイルではありません");
            return new TextEncoder().encode(window.__files[args.path]).buffer;
          }
          if (command === "open_dropped_document") return { path: args.path, stamp: "1:1" };
          if (command === "confirm_discard") return window.__confirm;
          if (command === "document_stamp") return "1:1";
          if (command === "write_document") return "2:2";
          return null;
        },
      },
      event: {
        listen: async (name, handler) => {
          (window.__listeners[name] ||= []).push(handler);
          return () => {};
        },
      },
    };
    const emit = (name, payload) => (window.__listeners[name] || []).forEach((handler) => handler({ payload }));
    // drag-over には場所が無い(Tauri の知らせのとおり)。運ぶものは drag-enter で知る。
    window.__osHover = (paths, x, y) => {
      const position = { x: x * devicePixelRatio, y: y * devicePixelRatio };
      emit("tauri://drag-enter", { paths, position });
      emit("tauri://drag-over", { position });
      const hint = document.querySelector("#file-drop-hint");
      return hint && !hint.hidden ? hint.textContent : null;
    };
    window.__osDrop = (paths, x, y) => {
      const shown = window.__osHover(paths, x, y);
      window.__dropped = paths;
      emit("tauri://drag-drop", { paths, position: { x: x * devicePixelRatio, y: y * devicePixelRatio } });
      return shown;
    };
  });
  const at = (where) => desk.evaluate(({ where, pointScript }) => eval(pointScript)(where), { where, pointScript });
  try {
    await desk.goto("http://127.0.0.1:" + PORT + "/");
    await desk.waitForSelector("#blocks .block-content");
    const html = await docHtml(desk, "デスクトップの文書");
    await desk.evaluate((html) => {
      window.__files["C:\\docs\\デスク.html"] = html;
      window.__files["C:\\docs\\ふつう.html"] = "<!doctype html><p>ふつう</p>";
      window.__files["C:\\docs\\点.png"] = "png";
    }, html);
    const tree = await at("page-tree");
    const hint = await desk.evaluate((p) => window.__osDrop(["C:\\docs\\デスク.html"], p.x, p.y), tree);
    await desk.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "デスクトップの文書", null, { timeout: 5000 }).catch(() => {});
    const opened = await desk.evaluate(() => window.__calls.filter((call) => call.command === "open_dropped_document").map((call) => call.path));
    result.desktopDropOnFrameOpensDocument = (await title(desk)) === "デスクトップの文書" && opened.length === 1 && opened[0] === "C:\\docs\\デスク.html";
    result.desktopHintSaysOpen = hint === "開く";
    // 開いた文書の場所へ上書きする(メニューの「開く」と同じ)。
    await desk.locator("#blocks .block-content").first().click();
    await desk.keyboard.type("追記");
    await desk.keyboard.press("Control+s");
    await desk.waitForTimeout(500);
    result.desktopDropSavesInPlace = await desk.evaluate(() => window.__calls.some((call) => call.command === "write_document"));

    await desk.keyboard.type("未保存");
    await desk.waitForTimeout(150);
    await desk.evaluate(() => { window.__confirm = false; });
    const menu = await at("menu");
    await desk.evaluate((p) => window.__osDrop(["C:\\docs\\デスク.html"], p.x, p.y), menu);
    await desk.waitForTimeout(600);
    result.desktopDropAsksWhenDirty = await desk.evaluate(() => window.__calls.filter((call) => call.command === "confirm_discard").length === 1
      && window.__calls.filter((call) => call.command === "open_dropped_document").length === 1)
      && (await desk.evaluate(() => document.querySelector("#blocks")?.textContent.includes("追記")));
    await desk.evaluate(() => { window.__confirm = true; });

    // 本文へ落とした文書は添付(開かない)。画像は名前から種類を補って画像として見せる。
    const block = await at("block");
    const bodyHint = await desk.evaluate((p) => window.__osDrop(["C:\\docs\\デスク.html", "C:\\docs\\点.png"], p.x, p.y), block);
    await desk.waitForFunction(() => document.querySelectorAll("#blocks img[data-attachment-image]").length === 1, null, { timeout: 5000 }).catch(() => {});
    const names = await attachmentNames(desk);
    result.desktopDropOnBodyAttaches = names.some((text) => text.includes("デスク.html")) && names.some((text) => text.includes("点.png"))
      && bodyHint === "添付"
      && (await desk.evaluate(() => window.__calls.filter((call) => call.command === "open_dropped_document").length === 1));
    result.desktopDropGuessesType = await desk.evaluate(() => document.querySelectorAll("#blocks img[data-attachment-image]").length === 1);
    const one = await desk.evaluate((p) => window.__osHover(["C:\\docs\\デスク.html"], p.x, p.y), block);
    result.desktopHintSaysAttachOnBody = one === "添付";
    await desk.evaluate(() => (window.__listeners["tauri://drag-leave"] || []).forEach((handler) => handler({ payload: null })));
    result.desktopHintHidesOnLeave = await desk.evaluate(() => document.querySelector("#file-drop-hint")?.hidden === true);

    // HTML の drop が来ても(来る環境があっても)二重に入れない。
    const before = await desk.evaluate(() => document.querySelectorAll("#blocks .block").length);
    await fire(desk, [{ name: "二重.txt", text: "x", type: "text/plain" }], "block", true);
    await desk.waitForTimeout(500);
    result.desktopIgnoresHtmlDrop = (await desk.evaluate(() => document.querySelectorAll("#blocks .block").length)) === before;
  } finally {
    await desk.close();
  }
  return result;
}
