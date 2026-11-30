// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, openMenu, seedStarterBlocks } from "../lib.mjs";

// ---- 複数ページの実体とナビゲーション(Step 2) ----
export default async function pageNavSuite({ context }) {
  const fresh = await context.newPage();
  let dialogCount = 0;
  let lastDialogMessage = "";
  let dismissNextDialog = false;
  fresh.on("dialog", (dialog) => {
    dialogCount += 1;
    lastDialogMessage = dialog.message();
    if (dismissNextDialog) {
      dismissNextDialog = false;
      dialog.dismiss();
    } else {
      dialog.accept();
    }
  });
  const result = {};
  const view = () => fresh.evaluate(() => ({
    title: document.querySelector("#doc-title")?.textContent || "",
    texts: [...document.querySelectorAll("#blocks .block-content")].map((node) => node.textContent),
    items: [...document.querySelectorAll("#page-tree .doc-page-tree-item")].map((item) => ({
      id: item.dataset.pageId,
      title: item.textContent,
      current: item.classList.contains("is-current"),
      repeated: item.classList.contains("is-repeated"),
      depth: (() => { let depth = 0; let node = item.closest("ul"); while (node && node.id !== "page-tree") { if (node.tagName === "UL") depth += 1; node = node.parentElement; } return depth; })(),
      unclassified: Boolean(item.closest(".is-unclassified")),
    })),
  }));
  const openDoc = async (literal, name) => {
    const html = await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal);
    const path = join(OUT, name);
    await writeFile(path, html, "utf8");
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    await fresh.waitForFunction((title) => document.querySelector("#doc-title")?.textContent === title,
      literal.title, { timeout: 5000 }).catch(() => {});
    await fresh.waitForTimeout(250);
    return path;
  };
  const clickTree = async (title) => {
    await fresh.locator("#page-tree .doc-page-tree-item", { hasText: title }).first().click();
    await fresh.waitForTimeout(200);
  };
  try {
    await fresh.goto("http://127.0.0.1:" + PORT + "/");
    await fresh.waitForSelector("#blocks .block-content");
    await seedStarterBlocks(fresh);

    await fresh.locator("#blocks .block-content").last().click();
    await fresh.keyboard.press("End");
    await fresh.keyboard.press("Enter");
    await fresh.keyboard.type("SUBPAGE one /page");
    await fresh.waitForTimeout(250);
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(350);
    const created = await view();
    result.slashPageCreatesPageAndMovesThere = created.title === "SUBPAGE one"
      && created.items.length === 2
      && created.items.find((item) => item.title === "SUBPAGE one")?.current === true;
    const parentItem = created.items.find((item) => item.title !== "SUBPAGE one");
    const childItem = created.items.find((item) => item.title === "SUBPAGE one");
    result.pageTreeNestsChildUnderParent = Boolean(parentItem && childItem) && childItem.depth === parentItem.depth + 1;
    await fresh.keyboard.type("SUBPAGE body");
    await fresh.waitForTimeout(200);
    await clickTree(parentItem.title);
    const backToParent = await fresh.evaluate(() => ({
      linkTitle: document.querySelector("#blocks .page-link .page-link-title")?.textContent || "",
      linkCount: document.querySelectorAll("#blocks .page-link").length,
    }));
    result.parentKeepsLinkToNewPage = backToParent.linkCount === 1 && backToParent.linkTitle === "SUBPAGE one";
    await fresh.locator("#blocks .page-link a").first().click();
    await fresh.waitForTimeout(250);
    const viaLink = await view();
    result.pageLinkClickSwitchesPage = viaLink.title === "SUBPAGE one" && viaLink.texts.includes("SUBPAGE body");

    // ページ作成を Undo すると、ページは消え、先頭ページへ落ちる(currentPage() の保険経路)。
    await clickTree(parentItem.title);
    await fresh.locator("#blocks .block-content").nth(1).click();
    await fresh.keyboard.press("End");
    await fresh.keyboard.press("Enter");
    await fresh.keyboard.type("UNDOABLE /page");
    await fresh.waitForTimeout(250);
    await fresh.keyboard.press("Enter");
    await fresh.waitForTimeout(350);
    const beforeUndoCreate = await view();
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(350);
    const afterUndoCreate = await view();
    result.undoPageCreationFallsBackToFirstPage = beforeUndoCreate.title === "UNDOABLE"
      && !afterUndoCreate.items.some((item) => item.title === "UNDOABLE")
      && afterUndoCreate.items[0]?.current === true
      && afterUndoCreate.title === afterUndoCreate.items[0]?.title;

    const saveDownload = fresh.waitForEvent("download");
    await fresh.keyboard.press("Control+s");
    const savedPath = join(DOWNLOADS, "pages-roundtrip.html");
    await (await saveDownload).saveAs(savedPath);
    const reopenChooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await reopenChooser).setFiles(savedPath);
    await fresh.waitForTimeout(500);
    const reopened = await view();
    await fresh.locator("#blocks .page-link a").first().click().catch(() => {});
    await fresh.waitForTimeout(250);
    const reopenedChild = await view();
    result.saveReopenKeepsPagesAndLinks = reopened.items.length === 2
      && reopened.items[0].current
      && reopenedChild.title === "SUBPAGE one"
      && reopenedChild.texts.includes("SUBPAGE body");

    const pair = {
      title: "Undo Pages",
      pages: [
        { id: "pa", title: "Undo Pages", blocks: [
          { id: "pa1", type: "paragraph", text: "PAGEA text" },
          { id: "pa2", type: "page", text: "", pageId: "pb" },
        ] },
        { id: "pb", title: "Page B", blocks: [{ id: "pb1", type: "paragraph", text: "PAGEB text" }] },
      ],
      fonts: [],
      attachments: [],
    };
    const pairPath = await openDoc(pair, "undo-pages.html");
    await fresh.locator("#blocks .block-content", { hasText: "PAGEA text" }).click();
    await fresh.keyboard.press("End");
    await fresh.keyboard.type(" EDITED");
    await fresh.waitForTimeout(200);
    await clickTree("Page B");
    const onB = await view();
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(350);
    const undone = await view();
    result.undoReturnsToEditedPage = onB.title === "Page B"
      && undone.title === "Undo Pages"
      && undone.texts.includes("PAGEA text")
      && !undone.texts.some((text) => text.includes("EDITED"));
    await clickTree("Page B");
    await fresh.keyboard.press("Control+y");
    await fresh.waitForTimeout(350);
    const redone = await view();
    result.redoReturnsToEditedPage = redone.title === "Undo Pages"
      && redone.texts.some((text) => text.includes("PAGEA text EDITED"));

    await openDoc(pair, "undo-pages.html");
    await clickTree("Page B");
    await fresh.locator("#doc-title").click();
    await fresh.keyboard.press("Control+a");
    await fresh.keyboard.type("Page B renamed");
    await fresh.waitForTimeout(200);
    const renamedTree = await view();
    await clickTree("Undo Pages");
    const pageATitle = (await view()).title;
    const titleDownload = fresh.waitForEvent("download");
    await fresh.keyboard.press("Control+s");
    const titlePath = join(DOWNLOADS, "independent-titles.html");
    await (await titleDownload).saveAs(titlePath);
    const titleHtml = await readFile(titlePath, "utf8");
    const savedTitle = titleHtml.slice(titleHtml.indexOf("<title>") + 7, titleHtml.indexOf("</title>"));
    result.pageTitlesAreIndependent = renamedTree.items.some((item) => item.title === "Page B renamed")
      && renamedTree.items.some((item) => item.title === "Undo Pages")
      && pageATitle === "Undo Pages"
      && savedTitle === "Undo Pages"
      && titleHtml.includes("Page B renamed");

    await openDoc(pair, "undo-pages.html");
    await clickTree("Page B");
    await clickTree("Undo Pages");
    await clickTree("Page B");
    const dialogsBefore = dialogCount;
    await openMenu(fresh, "file");
    await fresh.locator("#menu-new-document").click();
    await fresh.waitForTimeout(300);
    result.pageSwitchDoesNotDirtyDocument = dialogCount === dialogsBefore;

    // ページ B を見た状態で同じファイルを開き直すと、先頭ページで開く。
    //    (ページ id はファイルに保存されるので、明示的に戻さないと前回のページで開いてしまう)
    await openDoc(pair, "undo-pages.html");
    await clickTree("Page B");
    const reopenSame = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await reopenSame).setFiles(pairPath);
    await fresh.waitForTimeout(400);
    const reopenedSame = await view();
    result.reopeningSameFileStartsAtFirstPage = reopenedSame.title === "Undo Pages"
      && reopenedSame.items.find((item) => item.title === "Undo Pages")?.current === true;

    const tangled = {
      title: "Tangled",
      pages: [
        { id: "R", title: "Tangled", blocks: [
          { id: "r1", type: "page", text: "", pageId: "A" },
          { id: "r2", type: "page", text: "", pageId: "B" },
        ] },
        { id: "A", title: "PA", blocks: [{ id: "a1", type: "page", text: "", pageId: "C" }] },
        { id: "B", title: "PB", blocks: [{ id: "b1", type: "page", text: "", pageId: "C" }] },
        { id: "C", title: "PC", blocks: [{ id: "c1", type: "page", text: "", pageId: "A" }] },
        { id: "S", title: "PS", blocks: [{ id: "s1", type: "page", text: "", pageId: "S" }] },
        { id: "P", title: "PP", blocks: [{ id: "p1", type: "page", text: "", pageId: "Q" }] },
        { id: "Q", title: "PQ", blocks: [{ id: "q1", type: "page", text: "", pageId: "P" }] },
        { id: "O", title: "PO", blocks: [{ id: "o1", type: "paragraph", text: "alone" }] },
      ],
      fonts: [],
      attachments: [],
    };
    await openDoc(tangled, "tangled-pages.html");
    const tree = await view();
    result.pageTreeGeometry = tree.items;
    const allIds = tangled.pages.map((page) => page.id).sort().join(",");
    const shownIds = [...new Set(tree.items.map((item) => item.id))].sort().join(",");
    result.everyPageAppearsInTree = allIds === shownIds;
    const unclassifiedIds = [...new Set(tree.items.filter((item) => item.unclassified).map((item) => item.id))].sort().join(",");
    const orphanItems = tree.items.filter((item) => item.id === "O");
    const orphanIsUnclassifiedTop = orphanItems.some((item) => item.depth === 1 && item.unclassified)
      && !orphanItems.some((item) => !item.unclassified);
    result.unclassifiedCollectsUnreachablePages = unclassifiedIds === "O,P,Q,S" && orphanIsUnclassifiedTop;
    result.unclassifiedEvidence = { unclassifiedIds, orphanItems, orphanIsUnclassifiedTop };
    const topItems = tree.items.filter((item) => !item.unclassified && item.depth === 1);
    result.treeTopIsFirstPageOnly = topItems.map((item) => item.id).join(",") === "R"
      && ["A", "B"].every((id) => tree.items.some((item) => item.id === id && item.depth === 2 && !item.unclassified));
    const cycleItems = tree.items.filter((item) => item.unclassified && (item.id === "P" || item.id === "Q"));
    result.unclassifiedCycleShownOnce = cycleItems.filter((item) => item.depth === 1).length === 1
      && ["P", "Q"].every((id) => cycleItems.filter((item) => item.id === id && !item.repeated).length === 1);
    const cItems = tree.items.filter((item) => item.id === "C" && !item.unclassified);
    result.multiParentPageShownUnderBothParents = cItems.length === 2
      && cItems.filter((item) => item.repeated).length === 1;

    // 狭い画面: 目次が閉じていても開くボタンが見えて押せる。開いたら Escape と外側のタップで閉じる
    //     (開いたオーバーレイがボタンの上に重なるので、ボタンでは閉じられない)。
    await fresh.setViewportSize({ width: 375, height: 700 });
    await fresh.waitForTimeout(150);
    const overlayState = () => fresh.evaluate(() => {
      const toggle = document.querySelector("#page-tree-toggle");
      const tree = document.querySelector("#page-tree");
      const box = toggle.getBoundingClientRect();
      const treeBox = tree.getBoundingClientRect();
      return {
        toggleClickable: document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) === toggle,
        open: tree.classList.contains("is-overlay-open") && treeBox.right > 0,
        expanded: toggle.getAttribute("aria-expanded"),
      };
    });
    const narrowClosed = await overlayState();
    await fresh.locator("#page-tree-toggle").click();
    await fresh.waitForTimeout(250);
    const narrowOpened = await overlayState();
    await fresh.keyboard.press("Escape");
    await fresh.waitForTimeout(250);
    const afterEscape = await overlayState();
    await fresh.locator("#page-tree-toggle").click();
    await fresh.waitForTimeout(250);
    await fresh.mouse.click(365, 400);
    await fresh.waitForTimeout(250);
    const afterOutside = await overlayState();
    await fresh.setViewportSize({ width: 1280, height: 720 });
    await fresh.waitForTimeout(150);
    result.narrowPageTreeToggleVisibleWhenClosed = narrowClosed.toggleClickable && !narrowClosed.open;
    result.narrowPageTreeClosesWithEscapeAndOutsideTap = narrowOpened.open
      && !afterEscape.open && afterEscape.expanded === "false"
      && !afterOutside.open;

    await openDoc({
      title: "Loose Home",
      pages: [
        { id: "LH", title: "Loose Home", blocks: [{ id: "lh1", type: "paragraph", text: "home" }] },
        { id: "LC", title: "Loose Child", blocks: [{ id: "lc1", type: "paragraph", text: "child" }] },
        { id: "LP", title: "Loose Parent", blocks: [{ id: "lp1", type: "page", text: "", pageId: "LC" }] },
      ],
      fonts: [],
      attachments: [],
    }, "loose-pages.html");
    const loose = await view();
    const looseOf = (id) => loose.items.filter((item) => item.id === id);
    result.unclassifiedStartsFromUnlinkedPages = looseOf("LP").length === 1
      && looseOf("LP")[0].unclassified && looseOf("LP")[0].depth === 1
      && looseOf("LC").length === 1 && looseOf("LC")[0].unclassified && looseOf("LC")[0].depth === 2
      && loose.items.filter((item) => !item.unclassified).map((item) => item.id).join(",") === "LH";

    await openDoc({
      title: "Loop Home",
      pages: [
        { id: "LR", title: "Loop Home", blocks: [{ id: "lr1", type: "page", text: "", pageId: "LA" }] },
        { id: "LA", title: "Loop Child", blocks: [{ id: "la1", type: "page", text: "", pageId: "LR" }] },
      ],
      fonts: [],
      attachments: [],
    }, "loop-home.html");
    const loop = await view();
    const home = loop.items.find((item) => item.id === "LR" && !item.repeated);
    const child = loop.items.find((item) => item.id === "LA");
    result.firstPageStaysRootEvenWhenLinkedBack = Boolean(home && child)
      && home.depth === 1 && !home.unclassified
      && child.depth === 2 && !child.unclassified
      && !loop.items.some((item) => item.unclassified);

    await openDoc({
      title: "Twin Links",
      pages: [
        { id: "TW", title: "Twin Links", blocks: [
          { id: "tw1", type: "page", text: "", pageId: "TC" },
          { id: "tw2", type: "paragraph", text: "between" },
          { id: "tw3", type: "page", text: "", pageId: "TC" },
        ] },
        { id: "TC", title: "Twin Child", blocks: [{ id: "tc1", type: "paragraph", text: "child" }] },
      ],
      fonts: [],
      attachments: [],
    }, "twin-links.html");
    const twinTree = await view();
    const twinChild = twinTree.items.filter((item) => item.id === "TC");
    result.childListedOncePerParent = twinChild.length === 1
      && twinChild[0].depth === 2 && !twinChild[0].repeated && !twinChild[0].unclassified;

    const navDoc = {
      title: "Nav A",
      pages: [
        { id: "NA", title: "Nav A", blocks: [
          { id: "na-b", type: "page", text: "", pageId: "NB" },
          { id: "na-d", type: "page", text: "", pageId: "ND" },
          ...Array.from({ length: 60 }, (_, index) => ({ id: "na-p" + index, type: "paragraph", text: "NAV A line " + index })),
        ] },
        { id: "NB", title: "Nav B", blocks: [{ id: "nb-c", type: "page", text: "", pageId: "NC" }] },
        { id: "NC", title: "Nav C", blocks: [{ id: "nc1", type: "paragraph", text: "NAV C body" }] },
        { id: "ND", title: "Nav D", blocks: [{ id: "nd1", type: "paragraph", text: "NAV D body" }] },
      ],
      fonts: [],
      attachments: [],
    };
    const navButtons = () => fresh.evaluate(() => ({
      back: !document.querySelector("#page-back").disabled,
      forward: !document.querySelector("#page-forward").disabled,
    }));
    const pressBack = async () => { await fresh.locator("#page-back").click(); await fresh.waitForTimeout(200); };
    const pressForward = async () => { await fresh.locator("#page-forward").click(); await fresh.waitForTimeout(200); };
    await openDoc(navDoc, "nav-pages.html");
    const navOpened = await navButtons();
    await fresh.evaluate(() => window.scrollTo(0, 1200));
    await fresh.waitForTimeout(100);
    const scrollBeforeLeaving = await fresh.evaluate(() => Math.round(window.scrollY));
    await clickTree("Nav B");
    await clickTree("Nav C");
    const atC = await navButtons();
    await pressBack();
    const back1 = (await view()).title;
    await pressBack();
    const back2 = await view();
    const scrollAfterBack = await fresh.evaluate(() => Math.round(window.scrollY));
    const atAAfterBack = await navButtons();
    await pressForward();
    const forward1 = (await view()).title;
    result.pageBackForwardFollowsHistory = !navOpened.back && !navOpened.forward
      && atC.back && !atC.forward
      && back1 === "Nav B" && back2.title === "Nav A"
      && !atAAfterBack.back && atAAfterBack.forward
      && forward1 === "Nav B";
    result.pageBackRestoresScrollPosition = scrollBeforeLeaving > 800 && Math.abs(scrollAfterBack - scrollBeforeLeaving) <= 5;

    const beforeBranch = await navButtons();
    await clickTree("Nav D");
    const afterBranch = await navButtons();
    result.navigatingAfterBackClearsForward = beforeBranch.forward && !afterBranch.forward && afterBranch.back;

    await openDoc(navDoc, "nav-pages.html");
    await clickTree("Nav B");
    await pressBack();
    await pressForward();
    await pressBack();
    const navDialogsBefore = dialogCount;
    await openMenu(fresh, "file");
    await fresh.locator("#menu-new-document").click();
    await fresh.waitForTimeout(300);
    result.pageBackForwardDoesNotDirtyDocument = dialogCount === navDialogsBefore;

    await openDoc(navDoc, "nav-pages.html");
    await fresh.locator("#blocks .block-content", { hasText: "NAV A line 0" }).first().click();
    await fresh.keyboard.press("End");
    await fresh.keyboard.type(" EDITED");
    await fresh.waitForTimeout(200);
    await clickTree("Nav B");
    await pressBack();
    await pressForward();
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(350);
    const undoneAfterNav = await view();
    result.pageBackForwardAddsNoUndoHistory = undoneAfterNav.title === "Nav A"
      && undoneAfterNav.texts.includes("NAV A line 0")
      && !undoneAfterNav.texts.some((text) => text.includes("EDITED"));
    // Undo で A へ切り替わったのは移動ではないので、移動の履歴に積まない。履歴は「A → B」だけで、
    // 今 A にいるので戻る先は無い(積んでいれば「戻る」で B へ飛べてしまう)。
    result.undoPageSwitchIsNotPageHistory = !(await navButtons()).back;

    // Undo で別ページへ切り替わったら、履歴の位置もそのページに合う(列は変えない)。
    //      A 編集 → B へ移動 → Undo(A を表示)→ 進むで B へ行ける。位置が B のままだと進む先が無い。
    await openDoc(navDoc, "nav-pages.html");
    await fresh.locator("#blocks .block-content", { hasText: "NAV A line 1" }).first().click();
    await fresh.keyboard.press("End");
    await fresh.keyboard.type(" ALIGN");
    await fresh.waitForTimeout(200);
    await clickTree("Nav B");
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(350);
    const alignedUndo = await view();
    const alignedButtons = await navButtons();
    // 進むが押せないときに押すと30秒待って落ちるので、押せるときだけ押す(赤は下の判定で名前つきで出す)。
    if (alignedButtons.forward) await pressForward();
    const alignedForward = (await view()).title;
    result.undoPageSwitchAlignsHistoryPosition = alignedUndo.title === "Nav A"
      && !alignedUndo.texts.some((text) => text.includes("ALIGN"))
      && alignedButtons.forward && !alignedButtons.back
      && alignedForward === "Nav B";

    await clickTree("Nav B");
    const beforeReopen = await navButtons();
    await openDoc(navDoc, "nav-pages.html");
    const afterReopen = await navButtons();
    result.openingFileClearsPageHistory = beforeReopen.back && !afterReopen.back && !afterReopen.forward;

    // ---- Step 3: ページの削除 ----
    const deleteHtml = await fresh.evaluate(async () => {
      const file = new File([new Uint8Array([9, 8, 7, 6])], "del-only.bin", { type: "application/octet-stream" });
      const attachment = await window.SingleHtmlFormat.fileToAttachment(file, "att-del");
      const link = (id, pageId, extra = {}) => ({ id, type: "page", text: "", pageId, ...extra });
      const para = (id, text, extra = {}) => ({ id, type: "paragraph", text, ...extra });
      return window.SingleHtmlFormat.buildPortableHtml({
        title: "Del Root",
        pages: [
          { id: "R", title: "Del Root", blocks: [link("r1", "M"), para("r2", "ROOT body"), link("r3", "X"), link("r4", "A")] },
          { id: "M", title: "Del Middle", blocks: [para("m1", "MIDDLE body"), link("m2", "C1"), link("m3", "C2")] },
          { id: "C1", title: "Del Child1", blocks: [
            para("c11", "CHILD1 body", { columnGroup: "cg", columnIndex: 0, columnWidth: 1 }),
            link("c12", "M", { columnGroup: "cg", columnIndex: 1, columnWidth: 1 }),
          ] },
          { id: "C2", title: "Del Child2", blocks: [para("c21", "CHILD2 body")] },
          { id: "X", title: "Del Other", blocks: [link("x1", "M"), para("x2", "UNDER LINK", { indent: 1 }), para("x3", "OTHER body")] },
          { id: "O", title: "Del Orphan", blocks: [para("o1", "ORPHAN body")] },
          { id: "A", title: "Del Att", blocks: [{ id: "a1", type: "attachment", text: "", attachmentId: "att-del" }] },
        ],
        fonts: [],
        attachments: [attachment],
      });
    });
    const deletePath = join(OUT, "delete-pages.html");
    await writeFile(deletePath, deleteHtml, "utf8");
    const openDeleteDoc = async () => {
      const chooser = fresh.waitForEvent("filechooser");
      await openMenu(fresh, "file");
      await fresh.locator("#menu-open-document").click();
      await (await chooser).setFiles(deletePath);
      await fresh.waitForFunction(() => document.querySelector("#doc-title")?.textContent === "Del Root"
        && [...document.querySelectorAll("#blocks .block-content")].some((node) => node.textContent === "ROOT body"),
      null, { timeout: 5000 }).catch(() => {});
      await fresh.waitForTimeout(300);
    };
    const rowOf = (title) => fresh.locator("#page-tree li", {
      has: fresh.locator(":scope > .doc-page-tree-item", { hasText: title }),
    }).first();
    const deleteFromTree = async (title, { cancel = false } = {}) => {
      const row = rowOf(title);
      await row.hover();
      await row.locator(":scope > .page-tree-more").click();
      dismissNextDialog = cancel;
      await fresh.locator('#page-menu [data-action="delete-page"]').click();
      await fresh.waitForTimeout(300);
    };
    const treeIds = async () => [...new Set((await view()).items.map((item) => item.id))].sort().join(",");
    const saveAndParse = async (name) => {
      const download = fresh.waitForEvent("download");
      await fresh.keyboard.press("Control+s");
      const path = join(DOWNLOADS, name);
      await (await download).saveAs(path);
      return fresh.evaluate((html) => window.SingleHtmlFormat.flatDocumentOf(window.SingleHtmlFormat.parsePortableHtml(html)), await readFile(path, "utf8"));
    };

    await openDeleteDoc();
    const idsBefore = await treeIds();
    const rootHasMore = await rowOf("Del Root").locator(":scope > .page-tree-more").count();
    const middleHasMore = await rowOf("Del Middle").locator(":scope > .page-tree-more").count();
    await rowOf("Del Root").locator(":scope > .doc-page-tree-item").click({ button: "right" });
    await fresh.waitForTimeout(150);
    const menuOpenedForRoot = await fresh.evaluate(() => !document.querySelector("#page-menu").hidden);
    await fresh.keyboard.press("Escape");
    result.firstPageHasNoDeleteMenu = rootHasMore === 0 && middleHasMore === 1 && !menuOpenedForRoot;
    const directResult = await fresh.evaluate(() => window.__docEditorPages.deletePage("R"));
    await fresh.waitForTimeout(150);
    result.firstPageDeleteCallIsNoop = directResult === false && (await treeIds()) === idsBefore
      && (await view()).title === "Del Root";

    await deleteFromTree("Del Middle", { cancel: true });
    const middleMessage = lastDialogMessage;
    await deleteFromTree("Del Orphan", { cancel: true });
    const orphanMessage = lastDialogMessage;
    await deleteFromTree("Del Other", { cancel: true });
    const otherMessage = lastDialogMessage;
    result.deleteDialogCountsLinksOnOtherPages = middleMessage
        === "このページを削除しますか(子ページ 2 件は未分類に移ります。他のページの 3 箇所のリンクも取り除かれます)"
      && otherMessage === "このページを削除しますか(他のページの 1 箇所のリンクも取り除かれます)"
      && orphanMessage === "このページを削除しますか";
    const idsAfterCancel = await treeIds();
    const cancelDialogs = dialogCount;
    await openMenu(fresh, "file");
    await fresh.locator("#menu-new-document").click();
    await fresh.waitForTimeout(300);
    result.cancelDeleteChangesNothing = idsAfterCancel === idsBefore && dialogCount === cancelDialogs;

    // 狭い画面(目次はオーバーレイ)でも、目次のメニューはオーバーレイの上に出て押せる。
    //      メニューを押しても目次は閉じない(メニューはオーバーレイの外に置いてあるため)。
    await openDeleteDoc();
    await fresh.setViewportSize({ width: 375, height: 700 });
    await fresh.waitForTimeout(200);
    await fresh.locator("#page-tree-toggle").click();
    await fresh.waitForTimeout(300);
    const narrowRow = rowOf("Del Orphan");
    await narrowRow.hover();
    await narrowRow.locator(":scope > .page-tree-more").click();
    await fresh.waitForTimeout(150);
    const narrowMenuOnTop = await fresh.evaluate(() => {
      const item = document.querySelector("#page-menu .menu-item");
      if (!item) return false;
      const rect = item.getBoundingClientRect();
      return item.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
    });
    await fresh.locator('#page-menu [data-action="delete-page"]').click();
    await fresh.waitForTimeout(300);
    const narrowAfter = await fresh.evaluate(() => ({
      overlayOpen: document.querySelector("#page-tree").classList.contains("is-overlay-open"),
      orphanGone: ![...document.querySelectorAll("#page-tree .doc-page-tree-item")].some((item) => item.textContent === "Del Orphan"),
    }));
    await fresh.keyboard.press("Escape");
    await fresh.setViewportSize({ width: 1280, height: 720 });
    await fresh.waitForTimeout(200);
    result.narrowPageMenuIsAboveOverlay = narrowMenuOnTop && narrowAfter.orphanGone && narrowAfter.overlayOpen;

    await openDeleteDoc();
    await clickTree("Del Other");
    await clickTree("Del Middle");
    await deleteFromTree("Del Middle");
    const afterDelete = await view();
    result.deletingCurrentPageMovesToPreviousPage = afterDelete.title === "Del Other"
      && afterDelete.texts.includes("OTHER body");
    const childItems = afterDelete.items.filter((item) => item.id === "C1" || item.id === "C2");
    result.childPagesMoveToUnclassified = childItems.length === 2
      && childItems.every((item) => item.unclassified);
    result.everyPageAppearsAfterDeletion = (await treeIds()) === "A,C1,C2,O,R,X";
    const savedAfterDelete = await saveAndParse("after-page-delete.html");
    const linksToMiddle = savedAfterDelete.pages.flatMap((page) => page.blocks)
      .filter((block) => block.type === "page" && block.pageId === "M").length;
    result.deleteRemovesLinksFromAllPages = linksToMiddle === 0
      && !savedAfterDelete.pages.some((page) => page.id === "M")
      && savedAfterDelete.pages.length === 6;
    const otherPage = savedAfterDelete.pages.find((page) => page.id === "X");
    const underLink = otherPage?.blocks.find((block) => block.text === "UNDER LINK");
    result.deleteKeepsLinkChildBlocks = Boolean(underLink) && (underLink.indent || 0) === 0
      && otherPage.blocks.map((block) => block.text).join("|") === "UNDER LINK|OTHER body";
    const childOne = savedAfterDelete.pages.find((page) => page.id === "C1");
    result.deleteNormalizesColumnsOnEveryPage = childOne?.blocks.length === 1
      && childOne.blocks[0].text === "CHILD1 body" && !childOne.blocks[0].columnGroup;

    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(350);
    const afterUndoDelete = await view();
    const middleItem = afterUndoDelete.items.find((item) => item.id === "M" && !item.repeated);
    result.undoDeleteRestoresPageAndLinks = afterUndoDelete.title === "Del Middle"
      && afterUndoDelete.texts.includes("MIDDLE body")
      && Boolean(middleItem) && middleItem.depth === 2 && !middleItem.unclassified
      && afterUndoDelete.items.filter((item) => item.id === "C1" || item.id === "C2").every((item) => !item.unclassified);

    await openDeleteDoc();
    const attachmentListed = () => fresh.evaluate(() => (
      [...document.querySelectorAll("#attachment-summary > *")].some((item) => item.textContent.includes("del-only.bin"))
    ));
    const listedBefore = await attachmentListed();
    await deleteFromTree("Del Att");
    const listedAfterDelete = await attachmentListed();
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(350);
    const listedAfterUndo = await attachmentListed();
    await clickTree("Del Att");
    const attachmentDownload = fresh.waitForEvent("download", { timeout: 5000 });
    await fresh.locator("section.attachment", { hasText: "del-only.bin" }).locator("button[data-download]").click();
    const restoredFile = await (await attachmentDownload.catch(() => null));
    let restoredBytes = "";
    if (restoredFile) {
      const restoredPath = join(DOWNLOADS, "restored-del-only.bin");
      await restoredFile.saveAs(restoredPath);
      restoredBytes = [...(await readFile(restoredPath))].join(",");
    }
    result.undoDeleteRestoresAttachment = listedBefore && !listedAfterDelete && listedAfterUndo
      && restoredFile?.suggestedFilename() === "del-only.bin" && restoredBytes === "9,8,7,6";

    await openDeleteDoc();
    await clickTree("Del Other");
    await clickTree("Del Child2");
    await deleteFromTree("Del Other");
    await pressBack();
    const backSkipped = (await view()).title;
    await pressForward();
    const forwardSkipped = (await view()).title;
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(350);
    const afterUndoHistory = (await view()).title;
    await pressBack();
    const backAfterUndo = (await view()).title;
    result.pageHistorySkipsDeletedPageUntilUndo = backSkipped === "Del Root"
      && forwardSkipped === "Del Child2"
      && afterUndoHistory === "Del Child2"
      && backAfterUndo === "Del Other";

    await openDeleteDoc();
    await clickTree("Del Other");
    await clickTree("Del Middle");
    await deleteFromTree("Del Middle");
    const landedOn = (await view()).title;
    const forwardWhileDeleted = (await navButtons()).forward;
    await fresh.keyboard.press("Control+z");
    await fresh.waitForTimeout(350);
    const afterUndoCurrent = (await view()).title;
    const forwardRightAfterUndo = (await navButtons()).forward;
    await pressBack();
    const backFromRestored = (await view()).title;
    const forwardTitles = [];
    for (let step = 0; step < 3 && (await navButtons()).forward; step += 1) {
      await pressForward();
      forwardTitles.push((await view()).title);
    }
    result.deletingCurrentPageKeepsItOnForwardSide = landedOn === "Del Other"
      && !forwardWhileDeleted
      && afterUndoCurrent === "Del Middle"
      && !forwardRightAfterUndo
      && backFromRestored === "Del Other"
      && forwardTitles.includes("Del Middle");

    return result;
  } finally {
    await fresh.close();
  }
}
