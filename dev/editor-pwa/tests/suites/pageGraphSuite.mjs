// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { OUT, PORT } from "../lib.mjs";

// ---- ページのつながりの図(v341。表示 → ページのつながり) ----
// ユーザー指示「1・2・3 全部欲しい」の 1(Obsidian のグラフ表示にあたるもの)。エディタだけ(ユーザーが選んだ)。
export default async function pageGraphSuite({ context }) {
  const result = {};
  const evidence = {};
  const page = await context.newPage();
  page.on("dialog", (dialog) => dialog.accept());
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  const folder = join(OUT, "page-graph");
  mkdirSync(folder, { recursive: true });
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`http://127.0.0.1:${PORT}/`);
    await page.waitForSelector("#blocks .block-content");
    const html = await page.evaluate(() => {
      const ref = (id) => '<span class="figure-ref" data-ref="' + id + '">x</span>';
      const mention = (id, to) => ({ id, type: "paragraph", text: "x", html: ref(to) });
      return window.SingleHtmlFormat.buildPortableHtml({ pages: [
        { id: "P1", title: "設計書", blocks: [{ id: "a", type: "page", pageId: "P2", text: "" }, { id: "b", type: "page", pageId: "P3", text: "" }, { id: "c", type: "page", pageId: "P4", text: "" }] },
        { id: "P2", title: "議事録", blocks: [mention("d", "P3"), mention("e", "P1")] },
        { id: "P3", title: "試験の記録", blocks: [mention("f", "P2")] },
        { id: "P4", title: "仕様", blocks: [{ id: "g", type: "paragraph", text: "" }] },
        { id: "P5", title: "用語集", blocks: [{ id: "h", type: "paragraph", text: "" }] },
      ], fonts: [], attachments: [] });
    });
    await page.evaluate((text) => {
      const input = document.querySelector("#open-input");
      const files = new DataTransfer();
      files.items.add(new File([text], "つながり.html", { type: "text/html" }));
      input.files = files.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, html);
    await page.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "設計書", null, { timeout: 5000 }).catch(() => {});
    const state = () => page.evaluate(() => {
      const popover = document.querySelector("#page-graph-popover");
      const box = popover.getBoundingClientRect();
      const svg = popover.querySelector("svg.page-graph-svg");
      const view = svg?.viewBox.baseVal;
      const nodes = [...popover.querySelectorAll(".page-graph-node")].map((node) => {
        const circle = node.querySelector("circle");
        return { id: node.dataset.pageId, text: node.querySelector("text").textContent, current: node.classList.contains("is-current"),
          x: Number(circle.getAttribute("cx")), y: Number(circle.getAttribute("cy")), r: Number(circle.getAttribute("r")) };
      });
      return {
        open: !popover.hidden, nodes, links: [...popover.querySelectorAll(".page-graph-link")].map((line) => line.classList.contains("is-parent")),
        inView: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
        width: view?.width, height: view?.height, focused: document.activeElement?.dataset?.pageId || document.activeElement?.id || "",
      };
    });

    await page.locator("#menu-view-button").click();
    await page.locator("#menu-page-graph").click();
    await page.waitForTimeout(200);
    const opened = await state();
    await page.screenshot({ path: join(folder, "graph-1280.png") });
    evidence.opened = opened;
    const parents = opened.links.filter(Boolean).length;
    const inside = opened.nodes.every((node) => node.x - node.r >= 0 && node.x + node.r <= opened.width && node.y - node.r >= 0 && node.y + node.r <= opened.height);
    const apart = opened.nodes.every((p, i) => opened.nodes.every((q, j) => j <= i || Math.hypot(p.x - q.x, p.y - q.y) > p.r + q.r));
    result.pageGraphShowsPagesAndLinks = opened.open && opened.nodes.length === 5 && opened.links.length === 4 && parents === 3
      && opened.nodes.find((node) => node.id === "P1")?.current && opened.nodes.filter((node) => node.current).length === 1
      && opened.nodes.some((node) => node.text === "用語集") && opened.focused === "P1";
    result.pageGraphLayoutFits = opened.inView && inside && apart;
    const again = await page.evaluate(() => {
      const fmt = window.SingleHtmlFormat;
      const doc = window.__docEditorPages.documentCopy();
      const graph = window.PageGraph.graphOf(doc.pages, fmt.pageLinkEdges(doc));
      const one = window.PageGraph.layout(graph, { width: 880, height: 380 });
      const two = window.PageGraph.layout(window.PageGraph.graphOf(doc.pages, fmt.pageLinkEdges(doc)), { width: 880, height: 380 });
      return [...one].every(([id, p]) => p.x === two.get(id).x && p.y === two.get(id).y);
    });
    result.pageGraphSameLayoutEachTime = again;

    // 窓が開かないときに点を押しに行くと止まって結果が残らないので、押さずに不合格にする
    result.pageGraphOpensPage = false;
    result.pageGraphNarrow = false;
    if (opened.open && opened.nodes.length) {
    await page.locator('.page-graph-node[data-page-id="P3"] circle').click();
    await page.waitForTimeout(300);
    const clicked = await page.evaluate(() => ({ title: document.querySelector("#doc-title")?.textContent, open: !document.querySelector("#page-graph-popover").hidden }));
    await page.locator("#menu-view-button").click();
    await page.locator("#menu-page-graph").click();
    await page.waitForTimeout(200);
    const reopened = await state();
    await page.keyboard.press("Tab");
    const nextFocus = await page.evaluate(() => document.activeElement?.dataset?.pageId || "");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    const byKey = await page.evaluate(() => ({ title: document.querySelector("#doc-title")?.textContent, open: !document.querySelector("#page-graph-popover").hidden }));
    const expected = await page.evaluate((id) => window.__docEditorPages.documentCopy().pages.find((item) => item.id === id)?.title, nextFocus);
    await page.locator("#menu-view-button").click();
    await page.locator("#menu-page-graph").click();
    await page.waitForTimeout(200);
    await page.keyboard.press("Escape");
    const escaped = await page.evaluate(() => ({ title: document.querySelector("#doc-title")?.textContent, open: !document.querySelector("#page-graph-popover").hidden }));
    evidence.flow = { clicked, reopenedCurrent: reopened.nodes.find((node) => node.current)?.id, focused: reopened.focused, nextFocus, byKey, expected, escaped };
    result.pageGraphOpensPage = clicked.title === "試験の記録" && !clicked.open
      && reopened.focused === "P3" && reopened.nodes.find((node) => node.current)?.id === "P3"
      && Boolean(nextFocus) && byKey.title === expected && !byKey.open
      && !escaped.open && escaped.title === expected;

    await page.setViewportSize({ width: 800, height: 700 });
    await page.locator("#menu-view-button").click();
    await page.locator("#menu-page-graph").click();
    await page.waitForTimeout(200);
    const narrow = await state();
    await page.screenshot({ path: join(folder, "graph-800.png") });
    await page.keyboard.press("Escape");
    evidence.narrow = { inView: narrow.inView };
    result.pageGraphNarrow = narrow.open && narrow.inView;
    }

    result.pageGraphMergesPairs = await page.evaluate(() => {
      const pages = [{ id: "A", title: "A" }, { id: "B", title: "B" }];
      const graph = window.PageGraph.graphOf(pages, [
        { from: pages[0], to: "B", kind: "mention" }, { from: pages[1], to: "A", kind: "page-block" }, { from: pages[0], to: "A", kind: "mention" },
      ]);
      return graph.links.length === 1 && graph.links[0].parent === true && graph.nodes.every((node) => node.degree === 1);
    });
    // 多いページ(v346): 2000 ページが輪につながった文書でも、置き場所の計算が数秒で済み、枠の中に収まる。以前はばねの計算の回数に
    // 上限が無く(組の数 × 300 回)、2000 ページで約 34 秒固まった。
    const many = await page.evaluate(() => {
      const N = 2000;
      const pages = Array.from({ length: N }, (_, i) => ({ id: "m" + i, title: "ページ" + i }));
      const graph = window.PageGraph.graphOf(pages, pages.map((item, i) => ({ from: item.id, to: "m" + ((i + 1) % N) })));
      const started = performance.now();
      const at = window.PageGraph.layout(graph, { width: 880, height: 520 });
      const ms = Math.round(performance.now() - started);
      const inside = [...at.values()].every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 880 && p.y >= 0 && p.y <= 520);
      return { ms, inside, size: at.size };
    });
    evidence.many = many;
    result.pageGraphManyPagesFast = many.ms < 5000 && many.inside && many.size === 2000;

    result.pageGraphNoPageErrors = pageErrors.length === 0;
  } finally {
    await page.close();
  }
  result.pageGraphEvidence = JSON.stringify({ ...evidence, pageErrors });
  return result;
}
