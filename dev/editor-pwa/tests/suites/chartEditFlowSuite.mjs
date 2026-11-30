// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { PORT, nextFrames, waitUntil } from "../lib.mjs";

// ---- グラフの編集の流れ(v343。ユーザー指示「グラフの操作全般を見直して、UI を良くしてほしい」) ----
export default async function chartEditFlowSuite({ context }) {
  const page = await context.newPage();
  page.on("dialog", (dialog) => dialog.accept());
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const result = {};
  const evidence = {};
  const code = () => page.evaluate(() => [...document.querySelectorAll("#blocks .block.type-chart .block-content")].map((c) => c.textContent).join(" || "));
  const paneShown = () => page.evaluate(() => !document.querySelector("#chart-pane").hidden);
  const insertChart = async (selector) => {
    await page.locator(selector).click();
    await page.keyboard.type("/グラフ");
    await waitUntil(page, "ブロックの一覧が出る", () => !document.querySelector("#slash-menu").hidden);
    await page.keyboard.press("Enter");
    await waitUntil(page, "グラフができる", () => Boolean(document.querySelector("#blocks .block.type-chart")));
    await nextFrames(page);
  };
  const openDoc = async (blocks) => {
    const html = await page.evaluate((list) => window.SingleHtmlFormat.buildPortableHtml({ pages: [{ id: "P", title: "グラフの流れ", blocks: list }], fonts: [], attachments: [] }), blocks);
    await page.setInputFiles("#open-input", { name: "chart-flow.html", mimeType: "text/html", buffer: Buffer.from(html, "utf8") });
    await waitUntil(page, "開く", () => document.querySelector("#doc-title").textContent === "グラフの流れ");
    await nextFrames(page);
  };
  const tableRows = (rows) => rows.map((row) => row.map((text) => ({ text })));
  try {
    await page.goto(`http://127.0.0.1:${PORT}/`);
    await page.waitForSelector("#blocks .block-content");

    await openDoc([{ id: "e", type: "paragraph", text: "" }]);
    await insertChart('#blocks .block[data-id="e"] .block-content');
    const empty = await page.evaluate(() => ({
      help: document.querySelector("#blocks .chart-table-help")?.textContent || "",
      error: Boolean(document.querySelector("#blocks .chart-errors")),
      bar: document.querySelector("#blocks .chart-source-status")?.textContent || "",
      barError: document.querySelector("#blocks .chart-source-bar")?.classList.contains("has-error"),
      helpColumn: document.querySelector("#blocks .chart-table-help") ? getComputedStyle(document.querySelector("#blocks .chart-table-help")).gridColumnStart : "",
    }));
    // 800px でも、入れた直後に開く設定のペインに隠れず押せる(ボタンは案内の文の下の左端。v343 で、右の端に置いてペインに隠れたのを直した)。
    const viewport = page.viewportSize();
    await page.setViewportSize({ width: 800, height: 760 });
    await nextFrames(page);
    const narrowClickable = await page.evaluate(() => {
      const button = document.querySelector("#blocks .chart-table-help-make");
      if (!button) return false;
      button.scrollIntoView({ block: "center" });
      const box = button.getBoundingClientRect();
      return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)?.closest(".chart-table-help-make") === button;
    });
    empty.narrowClickable = narrowClickable;
    if (viewport) await page.setViewportSize(viewport);
    await nextFrames(page);
    // 無いボタンを押しに行くとスイートごと止まる(結果が残らない)ので、あるときだけ押す(押すのは元の幅に戻してから)。
    if (await page.locator("#blocks .chart-table-help-make").count()) await page.locator("#blocks .chart-table-help-make").click();
    await waitUntil(page, "表ができる", () => Boolean(document.querySelector("#blocks .block.type-table")), null, { soft: true });
    await nextFrames(page);
    const made = await page.evaluate(() => {
      const rows = [...document.querySelectorAll("#blocks > .block, #blocks .block")].map((row) => row.dataset.type || [...row.classList].find((c) => c.startsWith("type-")));
      const table = document.querySelector("#blocks .block.type-table");
      const chart = document.querySelector("#blocks .block.type-chart");
      return {
        tableAboveChart: Boolean(table && chart && (table.compareDocumentPosition(chart) & Node.DOCUMENT_POSITION_FOLLOWING)),
        help: Boolean(document.querySelector("#blocks .chart-table-help")),
        bars: chart?.querySelectorAll("svg .chart-bar").length || 0,
        rows,
      };
    });
    const madeCode = await code();
    await page.keyboard.press("Control+z");
    await nextFrames(page);
    const undone = { tables: await page.evaluate(() => document.querySelectorAll("#blocks .block.type-table").length), code: await code() };
    evidence.empty = { empty, made, madeCode, undone };
    result.chartWithoutTableShowsHelp = /表の値から描きます/.test(empty.help) && empty.help.includes("見本の表を作る") && !empty.error
      && empty.bar.includes("表がありません") && !empty.barError && empty.helpColumn === "2" && empty.narrowClickable;
    result.chartSampleTableMade = made.tableAboveChart && !made.help && made.bars === 4 && /bar\(A2:A5, B2:B5/.test(madeCode)
      && undone.tables === 0 && !undone.code.includes("A2:A5");

    // 1b) 手で書いたグラフ(v346): 見本の表を作っても、系列の行だけを差し替え、題名・軸の範囲・目盛線・コメントは残す
    //     (v343 では見本で丸ごと書き換え、xlim・grid などが確認なしに消えた)。案内を出すかは文言ではなく印(needsTable)で決める。
    await openDoc([{ id: "c", type: "chart", text: '# 測定\nscatter(A1:A10, B1:B10, color="C3")\ntitle("My careful title")\nxlabel("time")\nylim(0, 500)\ngrid("both")' }]);
    if (await page.locator("#blocks .chart-table-help-make").count()) await page.locator("#blocks .chart-table-help-make").click();
    await waitUntil(page, "表ができる", () => Boolean(document.querySelector("#blocks .block.type-table")), null, { soft: true });
    await nextFrames(page);
    const handCode = await code();
    evidence.handWritten = { handCode };
    result.chartSampleTableKeepsHandWrittenLines = /bar\(A2:A5, B2:B5/.test(handCode) && !handCode.includes("A1:A10")
      && handCode.includes('title("My careful title")') && handCode.includes('xlabel("time")') && handCode.includes("ylim(0, 500)")
      && handCode.includes('grid("both")') && handCode.includes("# 測定") && handCode.includes('ylabel("値")')
      && !handCode.includes('title("値")');

    await openDoc([
      { id: "t", type: "table", rows: tableRows([["月", "製品A", "製品B"], ["1月", "120", "80"], ["2月", "150", "95"], ["3月", "170", "130"], ["4月", "160", "140"]]) },
      { id: "p", type: "paragraph", text: "" },
    ]);
    await insertChart('#blocks .block[data-id="p"] .block-content');
    await waitUntil(page, "ペインが開く", () => !document.querySelector("#chart-pane").hidden, null, { soft: true });
    const pane = await page.evaluate(() => ({
      kinds: [...document.querySelector('#chart-pane select[data-field="kind"]').options].map((o) => o.value),
      limits: [...document.querySelectorAll("#chart-pane .chart-pane-limits label")].filter((label) => !label.hidden && label.offsetParent).map((label) => label.textContent.trim()),
      note: !document.querySelector("#chart-pane-xlim-note").hidden,
      tableTitle: document.querySelector("#chart-pane-table").title,
      tableWidth: Math.round(document.querySelector("#chart-pane-table").getBoundingClientRect().width),
      paneWidth: Math.round(document.querySelector("#chart-pane").getBoundingClientRect().width),
    }));
    evidence.pane = pane;
    result.chartPaneLimitsHideFixedAxis = JSON.stringify(pane.limits) === JSON.stringify(["Y の最小", "Y の最大"]) && !pane.note;
    result.chartPaneKindsScatterFirst = pane.kinds[0] === "scatter" && pane.kinds.includes("bar");
    result.chartPaneTableSelectFullWidth = pane.tableTitle.includes("表") && pane.tableWidth >= pane.paneWidth - 40;

    const seriesSwatches = await page.evaluate(() => ({
      inRow: document.querySelectorAll("#chart-pane .chart-pane-series .color-swatch, #chart-pane .chart-pane-series .chart-pane-swatch").length,
      buttons: document.querySelectorAll("#chart-pane .chart-pane-series .chart-pane-color-button").length,
      auto: document.querySelector("#chart-pane .chart-pane-color-button").dataset.auto,
    }));
    await page.locator("#chart-pane .chart-pane-color-button").first().click();
    const opened = await page.evaluate(() => {
      const popover = document.querySelector("#chart-color-popover");
      const box = popover.getBoundingClientRect();
      return { shown: !popover.hidden, swatches: popover.querySelectorAll(".chart-color-swatch").length, inside: box.right <= innerWidth && box.bottom <= innerHeight };
    });
    await page.locator("#chart-color-popover .chart-color-swatch").nth(2).click();
    await nextFrames(page);
    const picked = { code: await code(), pane: await paneShown(), popover: await page.evaluate(() => document.querySelector("#chart-color-popover").hidden) };
    await page.locator("#chart-pane .chart-pane-color-button").first().click();
    await page.locator("#chart-color-popover .chart-color-custom").fill("#123456");
    await nextFrames(page);
    const typed = { code: await code(), chip: await page.evaluate(() => document.querySelector("#chart-pane .chart-pane-color-chip").style.background) };
    await page.keyboard.press("Escape");
    const escClosed = await page.evaluate(() => document.querySelector("#chart-color-popover").hidden);
    await page.locator("#chart-pane .chart-pane-color-button").first().click();
    await page.locator("#chart-color-popover .chart-color-auto").click();
    await nextFrames(page);
    const auto = { code: await code(), auto: await page.evaluate(() => document.querySelector("#chart-pane .chart-pane-color-button").dataset.auto) };
    evidence.color = { seriesSwatches, opened, picked, typed, escClosed, auto };
    result.chartSeriesColorPopover = seriesSwatches.inRow === 0 && seriesSwatches.buttons === 1 && seriesSwatches.auto === "true"
      && opened.shown && opened.swatches === 10 && opened.inside
      && picked.code.includes('color="C2"') && picked.pane && picked.popover
      && typed.code.includes('color="#123456"') && typed.chip === "rgb(18, 52, 86)" && escClosed
      && !auto.code.includes("color=") && auto.auto === "true";

    const pickColumn = async (column) => {
      await page.locator("#chart-pane .chart-pane-pick").nth(1).click();
      const cell = (r) => page.evaluate(([row, col]) => {
        const td = document.querySelector(`#blocks .block[data-id="t"] tr:nth-child(${row + 1}) > :nth-child(${col + 1})`);
        const box = td.getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      }, [r, column]);
      const from = await cell(1);
      const to = await cell(4);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 4 });
      await page.mouse.up();
      await nextFrames(page);
    };
    await pickColumn(2);
    const followed = (await code()).split("\n")[0];
    await page.locator('#chart-pane .chart-pane-series input[data-field="label"]').first().fill("売上(自分で)");
    await nextFrames(page);
    await pickColumn(1);
    const kept = (await code()).split("\n")[0];
    evidence.label = { followed, kept };
    result.chartLabelFollowsPickedColumn = followed.includes("C2:C5") && followed.includes('label="製品B"')
      && kept.includes("B2:B5") && kept.includes('label="売上(自分で)"');

    await page.locator("#chart-pane-close").click();
    const closedByX = !(await paneShown());
    const row = page.locator("#blocks .block.type-chart").first();
    await row.hover();
    await row.locator(".drag-grip").click();
    const menu = await page.evaluate(() => [...document.querySelectorAll("#block-menu .menu-item")].map((item) => item.dataset.action || item.textContent.trim()));
    let openedFromMenu = false;
    if (menu.includes("chart-settings")) {
      await page.locator('#block-menu .menu-item[data-action="chart-settings"]').click();
      openedFromMenu = await paneShown();
      await row.hover();
      await row.locator(".drag-grip").click();
      await page.locator('#block-menu .menu-item[data-action="chart-code"]').click();
      await nextFrames(page);
    } else {
      await page.keyboard.press("Escape");
    }
    const codeOpen = await page.evaluate(() => document.querySelector("#blocks .block.type-chart").classList.contains("source-open")
      || Boolean(document.querySelector("#blocks .block.type-chart details.doc-chart-source[open]")));
    evidence.menu = { closedByX, menu, openedFromMenu, codeOpen };
    result.chartPaneCloseAndBlockMenu = closedByX && menu.includes("chart-settings") && menu.includes("chart-code") && openedFromMenu && codeOpen;

    result.chartEditFlowNoPageErrors = pageErrors.length === 0;
    result.chartEditFlowEvidence = JSON.stringify({ ...evidence, pageErrors });
  } catch (error) {
    result.chartEditFlowEvidence = JSON.stringify({ ...evidence, pageErrors });
    throw error;
  } finally {
    await page.close();
  }
  return result;
}
