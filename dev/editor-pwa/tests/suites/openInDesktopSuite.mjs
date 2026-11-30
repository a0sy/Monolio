// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { OUT, PORT, waitUntil } from "../lib.mjs";

// ---- 保存HTMLの「Monolio で開く」と、デスクトップ版が外から渡された文書を開くこと(Issue #329) ----
// ユーザー指示「ボタンを押したら自動で Monolio で開き直されるようにできないか」→「デスクトップ版でよい」。
// 受け口(Rust)が file: の .html だけを受けることは、src-tauri の cargo test(open_request_tests)が見る。exe の中の動きは PR に書く。
export default async function openInDesktopSuite({ browser, context }) {
  const result = {};
  const evidence = {};
  const page = await context.newPage();
  page.on("dialog", (dialog) => dialog.accept());
  try {
    await page.goto(`http://127.0.0.1:${PORT}/`);
    await page.waitForSelector("#blocks .block-content");
    result.openAppNotInEditor = (await page.locator(".doc-open-app").count()) === 0;
    const html = await page.evaluate(() => window.SingleHtmlFormat.buildPortableHtml({
      pages: [{ id: "P", title: "渡す文書", blocks: [{ id: "b1", type: "paragraph", text: "本文" }] }], fonts: [], attachments: [],
    }));
    const folder = join(OUT, "open-in-desktop", "設計 資料");
    mkdirSync(folder, { recursive: true });
    const file = join(folder, "渡す 文書.html");
    writeFileSync(file, html);
    const fileUrl = pathToFileURL(file).href;

    const saved = await browser.newPage({ viewport: { width: 1280, height: 700 } });
    await saved.goto(fileUrl + "#P");
    await saved.waitForSelector(".doc-open-app", { timeout: 5000 }).catch(() => {});
    const shown = await saved.evaluate(() => {
      const link = document.querySelector(".doc-open-app");
      if (!link) return null;
      const box = link.getBoundingClientRect();
      return { href: link.getAttribute("href"), text: link.textContent, right: innerWidth - box.right, top: box.top, position: getComputedStyle(link).position };
    });
    evidence.shown = shown;
    const prefix = "monolio://open?file=";
    result.openAppLinksToThisFile = Boolean(shown) && shown.text === "Monolio で開く" && shown.href.startsWith(prefix)
      && decodeURIComponent(shown.href.slice(prefix.length)) === fileUrl && shown.position === "fixed" && shown.top < 20 && shown.right < 20;
    await saved.emulateMedia({ media: "print" });
    result.openAppNotPrinted = await saved.evaluate(() => { const link = document.querySelector(".doc-open-app"); return Boolean(link) && getComputedStyle(link).display === "none"; });
    await saved.emulateMedia({ media: "screen" });
    // ボタンが無いときは押しに行かない(押しに行くと、スイートごと止まって結果が残らない)
    result.openAppTellsWhenMissing = false;
    if (shown) {
      await saved.locator(".doc-open-app").click();
      const noteBefore = await saved.evaluate(() => document.querySelector(".doc-open-app-note").hidden);
      await waitUntil(saved, "案内が出る", () => !document.querySelector(".doc-open-app-note").hidden, null, { timeout: 6000, soft: true });
      const note = await saved.evaluate(() => { const el = document.querySelector(".doc-open-app-note"); return el.hidden ? null : el.textContent; });
      // (テストのブラウザは monolio:// へ移ろうとした後、マウスの押下を画面に届けないことがあるので、本文への click を直に送る)
      await saved.evaluate(() => document.querySelector("main").click());
      const noteAfterClick = await saved.evaluate(() => document.querySelector(".doc-open-app-note").hidden);
      // アプリが開いて画面から離れたら(窓の切り替わり)、案内を消す(Chrome は「開きますか」と聞く間も画面から離れないので、案内は先に出うる)
      await saved.evaluate(() => document.querySelector(".doc-open-app").click());
      await waitUntil(saved, "案内がまた出る", () => !document.querySelector(".doc-open-app-note").hidden, null, { timeout: 6000, soft: true });
      const noteAgain = await saved.evaluate(() => !document.querySelector(".doc-open-app-note").hidden);
      const noteAfterLeave = await saved.evaluate(() => { dispatchEvent(new Event("blur")); return document.querySelector(".doc-open-app-note").hidden; });
      evidence.note = { noteBefore, note, noteAfterClick, noteAgain, noteAfterLeave };
      result.openAppTellsWhenMissing = noteBefore && /デスクトップ版が入っているか確かめてください/.test(note || "") && noteAfterClick
        && noteAgain && noteAfterLeave;
    }
    await saved.close();

    const web = await browser.newPage({ viewport: { width: 1280, height: 700 } });
    await web.route(`http://127.0.0.1:${PORT}/__open-in-desktop.html`, (route) => route.fulfill({ contentType: "text/html", body: html }));
    await web.goto(`http://127.0.0.1:${PORT}/__open-in-desktop.html`);
    await web.waitForTimeout(500);
    result.openAppOnlyForLocalFiles = (await web.locator(".doc-open-app").count()) === 0 && (await web.locator("h1").count()) > 0;
    await web.close();

    const desk = await context.newPage();
    desk.on("dialog", (dialog) => dialog.accept());
    await desk.addInitScript((docs) => {
      window.__calls = [];
      window.__requested = [docs.first];
      window.__confirmAnswer = true;
      window.__listeners = {};
      window.__TAURI__ = {
        core: {
          invoke: async (command, args) => {
            window.__calls.push({ command, args: args ?? null });
            if (command === "take_requested_document") {
              const next = window.__requested.shift() || null;
              return args?.open ? next : null;
            }
            if (command === "confirm_discard") {
              if (window.__confirmGate) await window.__confirmGate.promise;
              return window.__confirmAnswer;
            }
            if (command === "write_document") return null;
            if (command === "document_stamp") return "1";
            return null;
          },
        },
        event: { listen: async (name, handler) => { window.__listeners[name] = handler; return () => {}; } },
      };
    }, {
      first: { path: "C:\\docs\\渡す 文書.html", name: "渡す 文書.html", contents: html, stamp: "1" },
    });
    await desk.goto(`http://127.0.0.1:${PORT}/`);
    await desk.waitForSelector("#blocks .block-content");
    await desk.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "渡す文書", null, { timeout: 5000 }).catch(() => {});
    const title = () => desk.evaluate(() => document.querySelector("#doc-title")?.textContent);
    const bootTitle = await title();
    await desk.locator("#blocks .block-content").first().click();
    await desk.keyboard.type("足した");
    await desk.keyboard.press("Control+s");
    await desk.waitForTimeout(600);
    const wrote = await desk.evaluate(() => window.__calls.filter((call) => call.command === "write_document").map((call) => call.args.path));
    evidence.boot = { bootTitle, wrote };
    result.openRequestAtLaunchOpensFile = bootTitle === "渡す文書" && wrote.length === 1 && wrote[0] === "C:\\docs\\渡す 文書.html"
      && !(await desk.evaluate(() => window.__calls.some((call) => call.command === "save_document_as")));

    const second = await desk.evaluate(() => window.SingleHtmlFormat.buildPortableHtml({
      pages: [{ id: "Q", title: "次の文書", blocks: [{ id: "c1", type: "paragraph", text: "次の本文" }] }], fonts: [], attachments: [],
    }));
    await desk.keyboard.type("まだ保存していない");
    await desk.evaluate((contents) => {
      window.__calls = [];
      window.__confirmAnswer = false;
      window.__requested = [{ path: "C:\\docs\\次.html", name: "次.html", contents, stamp: "2" }];
      window.__listeners["monolio-open-request"]?.();
    }, second);
    await desk.waitForTimeout(500);
    const declined = await desk.evaluate(() => window.__calls.map((call) => call.command + (call.command === "take_requested_document" ? ":" + call.args.open : "")));
    const declinedTitle = await title();
    await desk.evaluate((contents) => {
      window.__calls = [];
      window.__confirmAnswer = true;
      window.__requested = [{ path: "C:\\docs\\次.html", name: "次.html", contents, stamp: "2" }];
      window.__listeners["monolio-open-request"]?.();
    }, second);
    await desk.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "次の文書", null, { timeout: 5000 }).catch(() => {});
    const acceptedTitle = await title();
    evidence.running = { declined, declinedTitle, acceptedTitle };
    result.openRequestWhileRunningAsksFirst = declined.join(",") === "confirm_discard,take_requested_document:false"
      && declinedTitle === "渡す文書" && acceptedTitle === "次の文書";

    // v346: 確かめの画面を出している間に別の文書が渡されたら(Rust の受け皿は新しい方で上書きされる)、新しい文書について聞き直す。
    // 以前は後の知らせを捨て、前の文書への「OK」のまま、後の文書を確かめずに開いていた。
    const third = await desk.evaluate(() => window.SingleHtmlFormat.buildPortableHtml({
      pages: [{ id: "R", title: "三つめの文書", blocks: [{ id: "d1", type: "paragraph", text: "三つめ" }] }], fonts: [], attachments: [],
    }));
    await desk.locator("#blocks .block-content").first().click();
    await desk.keyboard.type("また未保存");
    await desk.evaluate((contents) => {
      window.__calls = [];
      window.__confirmAnswer = true;
      let release;
      window.__confirmGate = { promise: new Promise((resolve) => { release = resolve; }), release: () => release() };
      window.__requested = [{ path: "C:\\docs\\前.html", name: "前.html", contents, stamp: "3" }];
      window.__listeners["monolio-open-request"]?.();
    }, second);
    await desk.waitForTimeout(200);
    await desk.evaluate((contents) => {
      window.__requested = [{ path: "C:\\docs\\三.html", name: "三.html", contents, stamp: "4" }];
      window.__listeners["monolio-open-request"]?.();
      const gate = window.__confirmGate;
      window.__confirmGate = null;
      gate.release();
    }, third);
    await desk.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "三つめの文書", null, { timeout: 5000 }).catch(() => {});
    const overlapped = { calls: await desk.evaluate(() => window.__calls.map((call) => call.command)), title: await title() };
    evidence.overlapped = overlapped;
    result.openRequestOverlapAsksAgain = overlapped.calls.filter((command) => command === "confirm_discard").length === 2
      && overlapped.calls.filter((command) => command === "take_requested_document").length === 1 && overlapped.title === "三つめの文書";
    await desk.close();
  } finally {
    await page.close();
  }
  result.openInDesktopEvidence = JSON.stringify(evidence);
  return result;
}
