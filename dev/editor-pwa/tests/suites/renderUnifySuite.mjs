// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { DOWNLOADS, OUT, PORT, openMenu } from "../lib.mjs";

// ---- 文の中の部品をエディタと保存HTMLで1つの形にする(render-unify ①。docs/render-unify-design.md §5・§5.6) ----
// 参照・ブロックへのリンク・ページへのリンク・日付・インラインコード・数式・リンクは、エディタと保存HTMLで同じ HTML(保存HTMLの形に、
// 読み戻しに要る data-ref・data-code を足したもの)。エディタは contenteditable=false・spellcheck・title を外から足すだけ。
export default async function renderUnifySuite({ browser }) {
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await context.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined, configurable: true });
  });
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  const pageErrors = [];
  fresh.on("pageerror", (error) => pageErrors.push(String(error)));
  const result = {};
  let opened = 0;
  const openLiteral = async (literal) => {
    const path = join(OUT, "render-unify-" + (opened += 1) + ".html");
    await writeFile(path, await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal), "utf8");
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    await fresh.waitForFunction((name) => document.querySelector("#doc-title")?.textContent === name, literal.pages[0].title, { timeout: 5000 }).catch(() => {});
    await fresh.waitForTimeout(300);
  };
  const press = async (key, times = 1) => {
    for (let i = 0; i < times; i += 1) {
      await fresh.keyboard.press(key);
      await fresh.waitForTimeout(80);
    }
  };
  const placeAt = async (id, offset) => {
    await fresh.locator('#blocks .block-content[data-id="' + id + '"]').click();
    await fresh.evaluate(({ id, offset }) => {
      const editable = document.querySelector('#blocks .block-content[data-id="' + id + '"]');
      editable.focus();
      const range = document.createRange();
      if (offset === "end") {
        range.selectNodeContents(editable);
        range.collapse(false);
      } else range.setStart(editable, 0);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }, { id, offset });
    await fresh.waitForTimeout(60);
  };
  const partsIn = (ids) => fresh.evaluate((list) => list.map((id) => {
    const editable = document.querySelector('#blocks .block-content[data-id="' + id + '"]');
    if (!editable) return null;
    return [...editable.querySelectorAll(".figure-ref, .date-mention, code.inline-code, .inline-math")].map((node) => (
      node.classList.contains("figure-ref") ? node.nodeName + ":ref:" + node.getAttribute("data-ref") + ":" + (node.getAttribute("data-ref-kind") || "") + ":" + node.textContent
        : node.classList.contains("date-mention") ? node.nodeName + ":date:" + node.getAttribute("datetime")
          : node.classList.contains("inline-code") ? "code:" + node.getAttribute("data-code") : "math:" + node.getAttribute("data-tex")));
  }), ids);
  const blockIds = () => fresh.evaluate(() => [...document.querySelectorAll("#blocks .block-content[data-id]")].map((node) => node.dataset.id));

  const ALL_PARTS_HTML = 'ALLPARTS <span class="figure-ref" contenteditable="false" data-ref="h1" title="x">見出し</span> と '
    + '<span class="figure-ref" data-ref="t1">表</span>、<span class="figure-ref" data-ref="q1" data-ref-kind="block">引用</span>、'
    + '<span class="figure-ref" data-ref="P2">子</span>、<span class="figure-ref" data-ref="gone9">消えた</span>、'
    + '<span class="date-mention" contenteditable="false" data-date="2026-10-30" title="y">2026年10月30日</span>、'
    + '<code class="inline-code" contenteditable="false" spellcheck="false" data-code="a+b">a+b</code>、'
    + '<span class="inline-math" contenteditable="false" data-tex="x^2">x</span>、<span class="inline-math" data-tex="\\bad{">x</span>、'
    + '<a href="https://example.com/">リンク</a> <b>太字</b> '
    + '<span style="color: rgb(193, 63, 47);">赤</span><span style="background-color: rgb(255, 241, 168);">黄</span><font color="#0b6bcb">青</font><span style="color: rgb(1, 2, 3);">自由</span>';
  const cells = (...values) => values.map((text) => ({ text }));
  const allPartsDoc = (title) => ({ title, fonts: [], attachments: [], pages: [
    { id: "P1", title, blocks: [
      { id: "h1", type: "heading1", text: "見出しA" },
      { id: "t1", type: "table", text: "", caption: "条件", rows: [cells("a", "b"), cells("1", "2")] },
      { id: "q1", type: "quote", text: "引用の文" },
      { id: "pAll", type: "paragraph", text: "", html: ALL_PARTS_HTML },
      { id: "p1", type: "paragraph", text: "", html: 'ONE <span class="figure-ref" data-ref="h1">h</span> と <span class="date-mention" data-date="2027-01-02">d</span> と <code class="inline-code" data-code="c1">c1</code> おわり' },
      { id: "p2", type: "paragraph", text: "", html: 'TWO <span class="figure-ref" data-ref="q1" data-ref-kind="block">q</span> と <span class="inline-math" data-tex="y^3">y</span> と <span class="figure-ref" data-ref="P2">p</span> おわり' },
      { id: "p3", type: "paragraph", text: "" },
      { id: "pText", type: "paragraph", text: "PLAINTEXT `x<1` と $$y^2$$ おわり" },
    ] },
    { id: "P2", title: "子ページ", blocks: [{ id: "c1", type: "paragraph", text: "子の本文" }] },
  ] });
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");

    const sanitize = await fresh.evaluate((html) => {
      const fmt = window.SingleHtmlFormat;
      const doc = { pages: [{ id: "P1", title: "x", blocks: [
        { id: "h1", type: "heading1", text: "見出しA" }, { id: "q1", type: "quote", text: "引用の文" },
      ] }, { id: "P2", title: "子ページ", blocks: [] }], fonts: [], attachments: [] };
      const targets = fmt.referenceTargets(doc);
      try {
        const once = fmt.sanitizeInlineHtml(html, { refTargets: targets });
        const twice = fmt.sanitizeInlineHtml(once, { refTargets: targets });
        const noTargets = fmt.sanitizeInlineHtml(html);
        return { once, twice, noTargets, noTargetsTwice: fmt.sanitizeInlineHtml(noTargets) };
      } catch (error) {
        return { once: "", twice: "x", error: String(error) };
      }
    }, ALL_PARTS_HTML);
    const has = (text) => sanitize.once.includes(text);
    result.inlineSanitizeIdempotent = sanitize.once === sanitize.twice && sanitize.noTargets === sanitize.noTargetsTwice
      && has('<a class="figure-ref" href="#block-h1" data-ref="h1">見出しA</a>')
      && has('<a class="figure-ref is-block" href="#block-q1" data-ref="q1" data-ref-kind="block">引用の文</a>')
      && has('<a class="figure-ref is-page" href="#page-P2" data-ref="P2">子ページ</a>')
      && has('<span class="figure-ref is-missing" data-ref="gone9">参照先なし</span>')
      && has('<time class="date-mention" datetime="2026-10-30">2026年10月30日</time>')
      && has('<code class="inline-code" data-code="a+b">a+b</code>')
      && has('<span class="inline-math" data-tex="x^2"><math')
      && has('<span class="inline-math math-error" data-tex="\\bad{">$$\\bad{$$</span>')
      && has('<a class="doc-link" href="https://example.com/" target="_blank" rel="noopener noreferrer">リンク</a>')
      && has('<span class="c-red">赤</span><span class="bg-yellow">黄</span><span class="c-blue">青</span><span style="color:#010203">自由</span>')
      && !/contenteditable|spellcheck|title=|data-date/.test(sanitize.once)
      && /<span class="figure-ref is-missing" data-ref="h1">参照先なし<\/span>/.test(sanitize.noTargets);
    result.inlineSanitizeIdempotentEvidence = sanitize;

    await openLiteral(allPartsDoc("Unify"));
    const editorParts = await fresh.evaluate(() => {
      const editable = document.querySelector('#blocks .block-content[data-id="pAll"]');
      const parts = [...editable.querySelectorAll(".figure-ref, .date-mention, code.inline-code, .inline-math")];
      const decorated = parts.every((node) => node.getAttribute("contenteditable") === "false")
        && parts.filter((node) => node.matches(".figure-ref, .date-mention")).every((node) => node.title)
        && parts.filter((node) => node.matches("code, .inline-math")).every((node) => node.getAttribute("spellcheck") === "false");
      const clone = editable.cloneNode(true);
      clone.querySelectorAll("*").forEach((node) => ["contenteditable", "spellcheck", "title"].forEach((name) => node.removeAttribute(name)));
      return { decorated, html: clone.innerHTML };
    });
    const download = fresh.waitForEvent("download");
    await fresh.keyboard.press("Control+s");
    const savedPath = join(DOWNLOADS, "render-unify-saved.html");
    await (await download).saveAs(savedPath);
    const saved = await readFile(savedPath, "utf8");
    const savedParagraph = await fresh.evaluate((text) => {
      const page = new DOMParser().parseFromString(text, "text/html");
      return [...page.querySelectorAll("main p")].find((node) => node.textContent.startsWith("ALLPARTS"))?.innerHTML ?? null;
    }, saved);
    const model = await fresh.evaluate(() => window.__docEditorPages.documentCopy().pages[0].blocks.find((block) => block.id === "pAll")?.html ?? null);
    result.inlinePartsSameInEditorAndSaved = editorParts.decorated && savedParagraph !== null && editorParts.html === savedParagraph
      && model === savedParagraph;
    result.inlinePartsSameEvidence = { editor: editorParts.html, saved: savedParagraph, model, decorated: editorParts.decorated };
    const plainEditor = await fresh.evaluate(() => {
      const clone = document.querySelector('#blocks .block-content[data-id="pText"]').cloneNode(true);
      clone.querySelectorAll("*").forEach((node) => ["contenteditable", "spellcheck", "title"].forEach((name) => node.removeAttribute(name)));
      return clone.innerHTML;
    });
    const plainSaved = await fresh.evaluate((text) => {
      const page = new DOMParser().parseFromString(text, "text/html");
      return [...page.querySelectorAll("main p")].find((node) => node.textContent.startsWith("PLAINTEXT"))?.innerHTML ?? null;
    }, saved);
    result.inlinePlainPartsSameInEditorAndSaved = plainSaved !== null && plainEditor === plainSaved && plainSaved.includes("data-code=");
    result.inlinePlainPartsEvidence = { plainEditor, plainSaved };

    const look = await fresh.evaluate(() => {
      const editable = document.querySelector('#blocks .block-content[data-id="pAll"]');
      const ref = editable.querySelector('.figure-ref[data-ref="h1"]');
      const old = document.createElement("a");
      old.className = "figure-ref";
      old.textContent = "x";
      editable.append(old);
      const pick = (node) => { const style = getComputedStyle(node); return [style.color, style.textDecorationLine, style.cursor, style.fontWeight].join("|"); };
      const value = { ref: ref ? pick(ref) : null, old: pick(old) };
      old.remove();
      return value;
    });
    await fresh.evaluate(() => {
      const editable = document.querySelector('#blocks .block-content[data-id="pAll"]');
      editable.focus();
      const ref = editable.querySelector('.figure-ref[data-ref="h1"]');
      const range = document.createRange();
      range.setStart(ref.firstChild, 1);
      range.collapse(true);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    });
    await fresh.locator("#format-link").click();
    await fresh.waitForTimeout(150);
    const popover = await fresh.evaluate(() => ({
      open: !document.querySelector("#link-popover").hidden,
      removeShown: !document.querySelector("#link-remove").hidden,
      url: document.querySelector("#link-url")?.value ?? null,
    }));
    await press("Escape");
    result.userLinkSkipsFigureRef = popover.open && !popover.removeShown && !String(popover.url).startsWith("#")
      && look.ref !== null && look.ref === look.old;
    result.userLinkSkipsFigureRefEvidence = { popover, look };

    const before = await partsIn(["p1", "p2"]);
    await placeAt("p1", 0);
    await press("Shift+ArrowDown");
    await press("Shift+End");
    await press("Control+c");
    await placeAt("p3", 0);
    await press("Control+v");
    await fresh.waitForTimeout(250);
    const idsAfterPaste = await blockIds();
    const pastedIds = idsAfterPaste.slice(idsAfterPaste.indexOf("p2") + 1).filter((id) => id !== "p3" && id !== "pText");
    const pasted = await partsIn(pastedIds);
    await placeAt("p1", 0);
    await press("Shift+ArrowDown");
    await press("Shift+End");
    await press("Control+x");
    await fresh.waitForTimeout(200);
    const afterCut = await fresh.evaluate(() => document.querySelector('#blocks .block-content[data-id="p1"]')?.querySelectorAll(".figure-ref, .date-mention, code").length ?? -1);
    await press("Control+z");
    await fresh.waitForTimeout(250);
    const undone = await partsIn(["p1", "p2"]);
    const flat = (list) => JSON.stringify(list.flat());
    result.crossSelectCopyKeepsParts = before[0].length === 3 && before[1].length === 3
      && flat(pasted) === flat(before) && afterCut === 0 && flat(undone) === flat(before);
    result.crossSelectCopyEvidence = { before, pastedIds, pasted, afterCut, undone };

    const viewer = await context.newPage();
    await viewer.goto(pathToFileURL(savedPath).href);
    await viewer.evaluate(() => {
      const paragraph = [...document.querySelectorAll("main p")].find((node) => node.textContent.startsWith("ONE"));
      const range = document.createRange();
      range.selectNodeContents(paragraph);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    });
    await viewer.keyboard.press("Control+c");
    await viewer.close();
    await fresh.bringToFront();
    await openLiteral(allPartsDoc("Unify2"));
    await placeAt("p3", 0);
    await press("Control+v");
    await fresh.waitForTimeout(250);
    const readBack = await partsIn(["p3"]);
    const p1Parts = await partsIn(["p1"]);
    result.savedHtmlPartsReadBack = JSON.stringify(readBack) === JSON.stringify(p1Parts) && readBack[0]?.length === 3;
    result.savedHtmlPartsReadBackEvidence = { readBack, p1Parts };

    // G) 保存HTMLの CSS の絞り方(静的。設計 §5.5): :where(.doc-body) の下で要素名だけのセレクタは決めた要素だけ。絞っていない
    //    要素名だけのセレクタは頁の枠(html・body・main・h1・*)だけ(本文の要素名の規則を絞り忘れると、③ でエディタの道具に当たる)。
    const scope = await fresh.evaluate(() => {
      const css = window.DocumentStyle.portableCss({ multiPage: true, headingPath: true, headingNumbers: true, zoom: true, pdf: true, math: true, blockLink: true,
        blockColor: true, paletteColors: ["red"], audio: true, date: true, pageHead: true, code: true, documentText: { fontStack: "serif", small: true } });
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      const BODY_OK = new Set(["p", "li", "ul", "h2", "h3", "h4", "h5", "h6", "pre", "hr", "table", "thead", "tbody", "tr", "td", "th", "col", "details", "summary", "time", "code", "img", "figure"]);
      const FRAME_OK = new Set(["html", "body", "main", "h1", "*"]);
      const split = (text) => {
        const out = [];
        let depth = 0;
        let start = 0;
        [...text].forEach((char, index) => {
          if (char === "(") depth += 1;
          else if (char === ")") depth -= 1;
          else if (char === "," && !depth) { out.push(text.slice(start, index)); start = index + 1; }
        });
        out.push(text.slice(start));
        return out.map((part) => part.trim());
      };
      const bare = (selector) => {
        let out = selector;
        for (let guard = 0; guard < 20 && /:[\w-]+\(/.test(out); guard += 1) out = out.replace(/:{1,2}[\w-]+\((?:[^()]|\([^()]*\))*\)/g, "");
        return out.replace(/:{1,2}[\w-]+/g, "");
      };
      const bad = [];
      let scoped = 0;
      const walk = (rules) => [...rules].forEach((rule) => {
        if (rule.cssRules && !(rule instanceof CSSStyleRule)) return walk(rule.cssRules);
        if (!(rule instanceof CSSStyleRule)) return;
        split(rule.selectorText).forEach((selector) => {
          const inBody = selector.startsWith(":where(.doc-body)");
          if (inBody) scoped += 1;
          const raw = inBody ? selector.slice(":where(.doc-body)".length) : selector;
          if (/[.#[]/.test(raw)) return;
          const rest = bare(raw).trim();
          const names = rest.split(/[\s>+~]+/).filter(Boolean);
          if (!names.every((name) => (inBody ? BODY_OK : FRAME_OK).has(name.toLowerCase()))) bad.push(selector);
        });
      });
      walk(sheet.cssRules);
      return { bad, scoped };
    });
    result.portableCssScoped = scope.scoped > 100 && scope.bad.length === 0;
    result.portableCssScopedEvidence = scope;

    await openLiteral({ title: "Colors", fonts: [], attachments: [], pages: [{ id: "C1", title: "Colors", blocks: [
      { id: "pc", type: "paragraph", text: "", html: '赤<span style="color: rgb(193, 63, 47);">RED</span> 黄<span style="background-color: rgb(255, 241, 168);">YEL</span> 自由<span style="color: rgb(1, 2, 3); font-size: 20px;">FREE</span> <font color="#0b6bcb">BLUE</font>' },
      { id: "pd", type: "paragraph", text: "後ろ" },
    ] }] });
    const colorModel = () => fresh.evaluate(() => window.__docEditorPages.documentCopy().pages[0].blocks.find((block) => block.id === "pc")?.html ?? "");
    const shown = await fresh.evaluate(() => {
      const editable = document.querySelector('#blocks .block-content[data-id="pc"]');
      const of = (text) => [...editable.querySelectorAll("span")].find((node) => node.textContent === text);
      const css = (node, key) => (node ? getComputedStyle(node)[key] : null);
      return {
        html: editable.innerHTML,
        red: css(of("RED"), "color"), yellow: css(of("YEL"), "backgroundColor"), free: css(of("FREE"), "color"), blue: css(of("BLUE"), "color"),
      };
    });
    const loadedModel = await colorModel();
    result.colorClassesInEditor = shown.red === "rgb(193, 63, 47)" && shown.yellow === "rgb(255, 241, 168)" && shown.free === "rgb(1, 2, 3)" && shown.blue === "rgb(11, 107, 203)"
      && loadedModel.includes('<span class="c-red">RED</span>') && loadedModel.includes('<span class="bg-yellow">YEL</span>')
      && loadedModel.includes('<span style="font-size: 20px;color:#010203">FREE</span>') && loadedModel.includes('<span class="c-blue">BLUE</span>')
      && shown.html.includes('<span class="c-red">RED</span>');
    result.colorClassesInEditorEvidence = { shown, loadedModel };
    const selectText = (text) => fresh.evaluate((wanted) => {
      const editable = document.querySelector('#blocks .block-content[data-id="pc"]');
      editable.focus();
      const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const at = node.nodeValue.indexOf(wanted);
        if (at < 0) continue;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + wanted.length);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
        return true;
      }
      return false;
    }, text);
    const pickColor = async (value) => {
      await fresh.locator("#format-color-trigger").click();
      await fresh.waitForTimeout(100);
      await fresh.locator('#format-color-options .color-swatch[data-color="' + value + '"]').click();
      await fresh.waitForTimeout(150);
    };
    const colorOf = (text) => fresh.evaluate((wanted) => {
      const editable = document.querySelector('#blocks .block-content[data-id="pc"]');
      const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) if (node.nodeValue.includes(wanted)) return getComputedStyle(node.parentElement).color;
      return null;
    }, text);
    const runsOf = (html) => fresh.evaluate((value) => JSON.stringify(window.SingleHtmlFormat.format2TextOfInlineHtml(value)), html);
    await selectText("RED");
    await pickColor("#0b6bcb");
    const afterBlue = { color: await colorOf("RED"), runs: await runsOf(await colorModel()) };
    await selectText("RED");
    await pickColor("#202124");
    const afterBlack = { color: await colorOf("RED"), runs: await runsOf(await colorModel()) };
    result.colorCommandOverClass = afterBlue.color === "rgb(11, 107, 203)" && afterBlue.runs.includes('{"text":"RED","color":"blue"}')
      // 黒(本文の既定の色)を選ぶと色が外れる(以前の style の色と同じ結果。クラスの上に #202124 を重ねない)
      && afterBlack.color === "rgb(32, 33, 36)" && afterBlack.runs.startsWith('["赤RED 黄"');
    result.colorCommandOverClassEvidence = { afterBlue, afterBlack };
    await fresh.evaluate(() => {
      const editable = document.querySelector('#blocks .block-content[data-id="pc"]');
      editable.focus();
      const span = [...editable.querySelectorAll("span")].find((node) => node.textContent === "YEL");
      window.__colorSpan = span;
      const range = document.createRange();
      range.setStart(span.firstChild, 2);
      range.collapse(true);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    });
    await fresh.keyboard.type("ab");
    await fresh.waitForTimeout(150);
    await fresh.keyboard.type("c");
    await fresh.waitForTimeout(150);
    const typed = await fresh.evaluate(() => {
      const span = window.__colorSpan;
      const selection = getSelection();
      return {
        same: span.isConnected, text: span.textContent,
        caret: selection.anchorNode === span.firstChild ? selection.anchorOffset : null,
        background: getComputedStyle(span).backgroundColor,
      };
    });
    const typedModel = await colorModel();
    result.colorTypingKeepsCaret = typed.same && typed.text === "YEabcL" && typed.caret === 5 && typed.background === "rgb(255, 241, 168)"
      && typedModel.includes("YEabcL") && /class="bg-yellow"[^>]*>YEabcL</.test(typedModel);
    result.colorTypingEvidence = { typed, typedModel };
  } finally {
    result.renderUnifyNoPageErrors = pageErrors.length === 0;
    result.renderUnifyPageErrorsEvidence = JSON.stringify(pageErrors);
    await context.close();
  }
  return result;
}
