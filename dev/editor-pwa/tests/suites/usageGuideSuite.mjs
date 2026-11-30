// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PORT, nextFrames, openMenu, waitUntil } from "../lib.mjs";

// ---- 操作ガイド(ヘルプ → 操作ガイド。v342) ----
// 以前は、使い方(docs/usage.md)をアプリの中からたどれなかった。
export default async function usageGuideSuite({ browser }) {
  const result = {};
  const evidence = {};
  const pageErrors = [];
  const pane = (page) => page.evaluate(() => {
    const el = document.querySelector("#guide-pane");
    const box = el && !el.hidden ? el.getBoundingClientRect() : null;
    return {
      shown: Boolean(box),
      box: box ? { left: Math.round(box.left), top: Math.round(box.top), right: Math.round(box.right), bottom: Math.round(box.bottom) } : null,
      below: document.documentElement.classList.contains("side-pane-below"),
      reserved: document.querySelector(".app").classList.contains("guide-pane-reserved"),
      checkShown: Boolean(document.querySelector("#check-pane:not([hidden])")),
      toc: [...(el?.querySelectorAll(".guide-toc a") || [])].map((a) => a.textContent),
    };
  });
  const open = async (width) => {
    const context = await browser.newContext({ viewport: { width, height: 760 } });
    await context.addInitScript(() => {
      try {
        localStorage.setItem("monolio-draft-recovery", "off");
      } catch {
        // localStorage の無いページでは何もしない
      }
    });
    const page = await context.newPage();
    page.on("dialog", (dialog) => dialog.accept());
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.goto(`http://127.0.0.1:${PORT}/`);
    await page.waitForSelector("#blocks .block-content");
    return { context, page };
  };
  const openGuide = async (page) => {
    await openMenu(page, "help");
    await page.locator("#menu-guide").click();
    await waitUntil(page, "ガイドの目次ができる", () => document.querySelectorAll("#guide-pane .guide-toc a").length > 5, null, { soft: true });
    await nextFrames(page);
  };
  try {
    {
      const { context, page } = await open(1280);
      try {
        await page.locator("#blocks .block-content").first().click();
        await page.keyboard.type("ガイドを読みながら書く");
        await openGuide(page);
        const wide = await pane(page);
        const content = await page.evaluate(() => {
          const body = document.querySelector("#guide-pane .guide-body");
          return {
            text: document.querySelector("#blocks").innerText,
            dirty: document.querySelector("#file-state").dataset.state,
            hasReturnLink: body.textContent.includes("READMEに戻る"),
            relativeLinks: [...body.querySelectorAll("a[href]")].filter((a) => !/^(https?:|#)/.test(a.getAttribute("href"))).length,
            externalLinks: body.querySelectorAll('a[href^="https://"]').length,
          };
        });
        evidence.wide = { wide, content };
        result.guideOpensBesideDocument = wide.shown && !wide.below && wide.reserved && wide.box.left >= 1280 - 330 && wide.box.right === 1280
          && content.text.includes("ガイドを読みながら書く") && content.dirty === "dirty"
          && wide.toc.length >= 15 && wide.toc.includes("表とグラフ") && wide.toc.includes("ヘルプ");
        result.guideLinksCleaned = !content.hasReturnLink && content.relativeLinks === 0 && content.externalLinks >= 1;

        await page.locator("#guide-pane .guide-toc a", { hasText: "表とグラフ" }).click();
        await nextFrames(page);
        const jump = await page.evaluate(() => {
          const pane = document.querySelector("#guide-pane");
          const heading = [...pane.querySelectorAll(".guide-body h1")].find((h) => h.textContent === "表とグラフ");
          const head = pane.querySelector(".sg-pane-head").getBoundingClientRect();
          const box = heading.getBoundingClientRect();
          return { scrolled: pane.scrollTop, gap: Math.round(box.top - head.bottom) };
        });
        evidence.jump = jump;
        result.guideTocJumps = jump.scrolled > 200 && jump.gap >= 0 && jump.gap <= 40;

        await page.evaluate(() => {
          window.__opened = [];
          window.open = (url) => { window.__opened.push(url); return null; };
        });
        await page.locator('#guide-pane .guide-body a[href^="https://"]').first().click();
        evidence.opened = await page.evaluate(() => window.__opened);
        result.guideExternalLinkOpens = evidence.opened.length === 1 && evidence.opened[0].startsWith("https://");

        await openMenu(page, "file");
        await page.locator("#menu-check-document").click();
        await waitUntil(page, "文書チェックが出る", () => Boolean(document.querySelector("#check-pane:not([hidden])")), null, { soft: true });
        const afterCheck = await pane(page);
        await openGuide(page);
        const afterGuide = await pane(page);
        await page.locator("#guide-pane .sg-pane-close").click();
        await nextFrames(page);
        const closed = await pane(page);
        evidence.exclusive = { afterCheck, afterGuide, closed };
        result.guideOneSidePaneAtATime = !afterCheck.shown && afterCheck.checkShown && afterGuide.shown && !afterGuide.checkShown
          && !closed.shown && !closed.reserved;
      } finally {
        await context.close();
      }
    }

    {
      const { context, page } = await open(800);
      try {
        await openGuide(page);
        const narrow = await pane(page);
        evidence.narrow = narrow;
        result.guideBelowWhenNarrow = narrow.shown && narrow.below && narrow.box.left === 0 && narrow.box.right === 800 && narrow.box.bottom === 760;
      } finally {
        await context.close();
      }
    }

    const [docs, bundled] = await Promise.all([readFile(resolve("../docs/usage.md")), readFile(resolve("editor-pwa/guide/usage.md"))]);
    result.guideBundledMatchesDocs = docs.length > 1000 && docs.equals(bundled);

    result.guideNoPageErrors = pageErrors.length === 0;
    result.usageGuideEvidence = JSON.stringify({ ...evidence, pageErrors });
  } catch (error) {
    result.usageGuideEvidence = JSON.stringify({ ...evidence, pageErrors });
    throw error;
  }
  return result;
}
