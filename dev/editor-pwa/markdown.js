// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// Markdown の書き出しと読み込み(Issue #192)。
// 文書の形・参照・見出しの番号・本文の書式などは、document-format.js の窓口(window.SingleHtmlFormat)の同じ関数を使う(規則を2つ持たない)。
// 形の理由は HANDOVER §4.51。
window.DocumentMarkdown = (() => {
  const {
    isSafeId, resolveReference, refKindOf, isIsoDate, dateMentionText, safeLinkHref,
    renderInlineMarkdown, captionText, formatTableNumber, isPageLinkHref, pageIdOfLinkHref, calloutIcon,
    codeLanguageOf, attachmentView, pageTitleOf, columnRun, blockTreeOf, pagesInReadingOrder,
    figureNumbers, referenceTargets, referenceTargetsForPage, headingNumbers, flatCopiesOf, isHeadingType, headingRefTitle,
    escapeHtml, isCalloutIcon, MAX_INDENT,
  } = window.SingleHtmlFormat;

  // ---- Markdown の書き出しと読み込み(Issue #192) ----
  // ページの中の見出しは1段下げる(ページの題名の下の節なので)。表の式は計算した値で書く(人に見えるのと同じ。§4.31 の derived と同じ考え)。グラフは注記の1行にする(Markdown では描けない。データは元の表にある)。
  // 読み込みで、ブロックに分けるのは外から貼った HTML と同じ blocksFromPastedHtml(app.js)に任せる(変換を2つ持たない。規則 8)。
  const MD_PAGEBREAK = "<!-- pagebreak -->";
  const MD_TOC_START = "<!-- toc -->";
  const MD_TOC_END = "<!-- /toc -->";
  const MD_LIST_TYPES = new Set(["bullet", "numbered", "todo"]);
  const MD_ALERT_ICONS = { NOTE: "ℹ️", TIP: "💡", IMPORTANT: "❗", WARNING: "⚠️", CAUTION: "🛑" };

  // 見出しの錨は GitHub と同じ作り方にする(同じ錨は -1, -2 …)。
  function markdownSlugger() {
    const seen = new Map();
    return (text) => {
      const base = String(text || "").trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "").replace(/ /g, "-");
      const count = seen.get(base) || 0;
      seen.set(base, count + 1);
      return count ? base + "-" + count : base;
    };
  }

  // ---- 書き出し ----
  // 文字を Markdown の記号として読まれないようにする。_ は語の中(snake_case)ならそのまま。~ は2つ続くときだけ。
  function mdEscapeText(value) {
    return String(value ?? "")
      .replace(/[\\`*[\]<$]/g, "\\$&")
      .replace(/~{2,}/g, (run) => run.replace(/~/g, "\\~"))
      .replace(/_/g, (mark, offset, all) => (/[\p{L}\p{N}]/u.test(all[offset - 1] || "") && /[\p{L}\p{N}]/u.test(all[offset + 1] || "") ? "_" : "\\_"))
      .replace(/&(?=#?[A-Za-z0-9]+;)/g, "&amp;");
  }

  // 行の頭が見出し・引用・リスト・区切り線に読まれないようにする。行頭の空白(4つでコードになる)は文字の参照にする。
  function mdSafeLineStart(line) {
    let value = String(line);
    const lead = /^ +/.exec(value);
    if (lead) value = "&#32;".repeat(lead[0].length) + value.slice(lead[0].length);
    if (/^(#|>|[-+](\s|$)|[=-]+\s*$)/.test(value)) return "\\" + value;
    const ordered = /^(\d{1,9})([.)])(\s|$)/.exec(value);
    if (ordered) return ordered[1] + "\\" + value.slice(ordered[1].length);
    return value;
  }

  function mdTextLines(inline) {
    const lines = String(inline).split("\n").map(mdSafeLineStart);
    return lines.map((line, index) => (index < lines.length - 1 ? line + "\\" : line));
  }

  function mdWrap(inner, mark) {
    const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
    return match[2] ? match[1] + mark + match[2] + mark + match[3] : inner;
  }

  function mdCodeSpan(text) {
    const value = String(text ?? "").replace(/\n/g, " ");
    if (!value) return "";
    const longest = Math.max(0, ...(value.match(/`+/g) || []).map((run) => run.length));
    const ticks = "`".repeat(longest + 1);
    const pad = /^`|`$/.test(value) || /^ .* $/.test(value) ? " " : "";
    return ticks + pad + value + pad + ticks;
  }

  // リンク先の空白・かっこは <…> で囲む(ファイル名に多い)。
  function mdDestination(href) {
    const value = String(href ?? "");
    return /[\s()<>]/.test(value) ? "<" + value.replace(/[<>]/g, (char) => encodeURIComponent(char)) + ">" : value;
  }

  function mdReference(chip, ctx) {
    const id = chip.getAttribute("data-ref") || "";
    const entry = isSafeId(id) ? resolveReference(ctx.targets, id, refKindOf(chip)) : null;
    if (!entry) return mdEscapeText("参照先なし");
    // 見出しへの参照は見出しの名前(番号は書かない。見出しにも番号を書かないため)、ほかは画面と同じ文字(表1・ページの題名など)。
    const label = entry.kind === "heading" ? entry.title : entry.label;
    const anchor = ctx.anchors.get(id);
    return anchor !== undefined ? "[" + mdEscapeText(label) + "](#" + anchor + ")" : mdEscapeText(label);
  }

  function mdInlineNodes(parent, ctx) {
    let out = "";
    parent.childNodes.forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        out += mdEscapeText(node.nodeValue);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const name = node.nodeName;
      if (node.classList.contains("inline-math")) {
        const tex = String(node.getAttribute("data-tex") ?? node.querySelector(".inline-math-value")?.textContent ?? "").replace(/​/g, "").trim();
        if (tex) out += "$" + tex + "$";
        return;
      }
      if (node.classList.contains("figure-ref")) {
        out += mdReference(node, ctx);
        return;
      }
      if (node.classList.contains("date-mention")) {
        const iso = node.getAttribute("data-date") || "";
        out += mdEscapeText(isIsoDate(iso) ? dateMentionText(iso) : node.textContent || "");
        return;
      }
      if (name === "BR") {
        out += "\n";
        return;
      }
      if (name === "CODE") {
        const value = node.getAttribute("data-code") ?? node.querySelector(".inline-code-value")?.textContent ?? node.textContent ?? "";
        out += mdCodeSpan(String(value).replace(/​/g, ""));
        return;
      }
      const inner = mdInlineNodes(node, ctx);
      if (name === "B" || name === "STRONG") out += mdWrap(inner, "**");
      else if (name === "I" || name === "EM") out += mdWrap(inner, "*");
      else if (name === "S" || name === "STRIKE" || name === "DEL") out += mdWrap(inner, "~~");
      // 下線は Markdown に無いので HTML の <u> にする(Issue #172)。
      else if (name === "U" || name === "INS") out += inner.trim() ? "<u>" + inner + "</u>" : inner;
      else if (name === "A") {
        const href = safeLinkHref(node.getAttribute("href"));
        out += href && inner.trim() ? "[" + inner + "](" + mdDestination(href) + ")" : inner;
      } else out += inner;
    });
    return out;
  }

  function mdInlineOf(block, ctx) {
    const template = document.createElement("template");
    template.innerHTML = block.html ? String(block.html) : renderInlineMarkdown(block.text || "");
    return mdInlineNodes(template.content, ctx).replace(/​/g, "");
  }

  function mdCaption(block, ctx) {
    const text = captionText(block);
    if (!text) return "";
    const entry = ctx.figures.get(block.id);
    return "*" + mdEscapeText((entry ? entry.label + ": " : "") + text) + "*";
  }

  function mdTable(block, ctx) {
    const rows = Array.isArray(block.rows) ? block.rows : [];
    const width = Math.max(0, ...rows.map((row) => (Array.isArray(row) ? row.length : 0)));
    if (!rows.length || !width) return [];
    let formula = false;
    const cellText = (cell, r, c) => {
      // 結合で覆われたセルは空にする(Markdown の表に結合は無い)。
      if (cell && typeof cell === "object" && cell.covered) return "";
      const raw = String((cell && typeof cell === "object" ? cell.text : cell) ?? "");
      let value = raw;
      if (ctx.isTableFormula(raw) && ctx.tableCellDisplay) {
        value = String(ctx.tableCellDisplay(block, r, c) ?? "");
        formula = true;
      }
      if (cell && typeof cell === "object" && cell.numberFormat) value = formatTableNumber(value, cell.numberFormat);
      let text = mdEscapeText(value).replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");
      const link = cell && typeof cell === "object" ? cell.link : "";
      const pageId = link && isPageLinkHref(link) ? pageIdOfLinkHref(ctx.pages, link) : null;
      const href = pageId ? (ctx.anchors.has(pageId) ? "#" + ctx.anchors.get(pageId) : "") : safeLinkHref(link);
      if (href && text.trim()) text = "[" + text + "](" + mdDestination(href) + ")";
      return text;
    };
    const line = (row, r) => "| " + Array.from({ length: width }, (_, c) => cellText(Array.isArray(row) ? row[c] : undefined, r, c)).join(" | ") + " |";
    const lines = [line(rows[0], 0), "| " + Array.from({ length: width }, () => "---").join(" | ") + " |", ...rows.slice(1).map((row, r) => line(row, r + 1))];
    if (formula) ctx.stats.formulaTables += 1;
    return lines;
  }

  function mdEmitNodes(nodes, prefix, ctx) {
    const out = [];
    let previous = null;
    let number = 0;
    nodes.forEach((node) => {
      const type = node.block.type;
      const list = type === "numbered" ? "ol" : type === "bullet" || type === "todo" ? "ul" : null;
      const next = list === "ol" ? (previous === "ol" ? number + 1 : 1) : 0;
      const lines = mdEmitNode(node, prefix, ctx, next);
      if (!lines.length) return;
      if (out.length && !(list && list === previous)) out.push("");
      out.push(...lines);
      previous = list;
      number = next;
    });
    return out;
  }

  function mdEmitNode(node, prefix, ctx, number) {
    const block = node.block;
    const type = String(block.type || "");
    const childLines = (childPrefix) => mdEmitNodes(node.children, childPrefix, ctx);
    // リスト・トグルのほかの子は、Markdown に入れ子が無いので、親の後ろに同じ字下げで並べる。
    const withChildren = (lines) => {
      const kids = childLines(prefix);
      if (!kids.length) return lines;
      return lines.length ? [...lines, "", ...kids] : kids;
    };
    const atPrefix = (lines) => lines.map((line) => (line ? prefix + line : ""));
    if (MD_LIST_TYPES.has(type)) {
      const marker = type === "numbered" ? number + ". " : type === "todo" ? "- [" + (block.checked ? "x" : " ") + "] " : "- ";
      const pad = " ".repeat(type === "numbered" ? marker.length : 2);
      const inline = mdInlineOf(block, ctx);
      const textLines = inline.trim() ? mdTextLines(inline) : [""];
      const lines = [prefix + (textLines[0] ? marker + textLines[0] : marker.trimEnd()), ...textLines.slice(1).map((line) => prefix + pad + line)];
      const kids = childLines(prefix + pad);
      if (!kids.length) return lines;
      // 子が段落などのときは空行を挟む(挟まないと項目の文の続きとして読まれる)。
      return [...lines, ...(MD_LIST_TYPES.has(node.children[0].block.type) ? [] : [""]), ...kids];
    }
    const heading = /^(?:heading|toggleHeading)([1-5])$/.exec(type);
    if (heading) {
      return withChildren([prefix + "#".repeat(Number(heading[1]) + 1) + " " + mdInlineOf(block, ctx).replace(/\n/g, " ").trim()]);
    }
    if (type === "quote" || type === "callout") {
      const inline = mdInlineOf(block, ctx);
      if (type === "quote" && !inline.trim()) return withChildren([]);
      const lines = inline.trim() ? mdTextLines(inline) : [""];
      if (type === "callout") lines[0] = (calloutIcon(block) + " " + lines[0]).trim();
      return withChildren(atPrefix(lines.map((line) => (line ? "> " + line : ">"))));
    }
    if (type === "toggle") {
      const summary = mdInlineOf(block, ctx).replace(/\n/g, " ").trim();
      const kids = childLines(prefix);
      return [prefix + (block.open === false ? "<details>" : "<details open>"), prefix + "<summary>" + summary + "</summary>",
        ...(kids.length ? ["", ...kids, ""] : []), prefix + "</details>"];
    }
    if (type === "code" || type === "mermaid" || type === "diagram") {
      const text = String(block.text ?? "");
      const longest = Math.max(2, ...(text.match(/`{3,}/g) || []).map((run) => run.length));
      const fence = "`".repeat(longest + 1);
      const caption = type === "mermaid" || type === "diagram" ? mdCaption(block, ctx) : "";
      // コードの言語はフェンスの後ろに書く(読み込むと同じ言語に戻る。Issue #163)。
      const info = type === "mermaid" || type === "diagram" ? type : (codeLanguageOf(block) || "");
      return withChildren([prefix + fence + info, ...text.split("\n").map((line) => prefix + line), prefix + fence,
        ...(caption ? ["", prefix + caption] : [])]);
    }
    if (type === "math") {
      const tex = String(block.text ?? "").trim();
      return withChildren(tex ? [prefix + "$$", ...tex.split("\n").map((line) => prefix + line), prefix + "$$"] : []);
    }
    if (type === "divider") return withChildren([prefix + "---"]);
    if (type === "pagebreak") return withChildren([prefix + MD_PAGEBREAK]);
    if (type === "toc") {
      const items = ctx.pageHeadings;
      const min = Math.min(...items.map((item) => item.level));
      return withChildren([prefix + MD_TOC_START, ...(items.length ? ["", ...items.map((item) => prefix + "  ".repeat(item.level - min) + "- [" + item.text + "](#" + item.anchor + ")"), ""] : []), prefix + MD_TOC_END]);
    }
    if (type === "table") {
      const caption = mdCaption(block, ctx);
      const lines = mdTable(block, ctx);
      return withChildren(lines.length ? atPrefix([...(caption ? [caption, ""] : []), ...lines]) : []);
    }
    if (type === "chart") {
      ctx.stats.charts += 1;
      const title = captionText(block) || /title\(\s*["']([^"'\n]*)["']/.exec(String(block.text || ""))?.[1] || "";
      const entry = ctx.figures.get(block.id);
      const name = (entry ? entry.label + ": " : "") + title;
      return withChildren([prefix + "*" + mdEscapeText("(グラフ" + (name ? "「" + name + "」" : "") + "。Markdown には図として書き出せません。データは元の表にあります)") + "*"]);
    }
    if (type === "attachment") {
      const attachment = (ctx.doc.attachments || []).find((item) => item.id === block.attachmentId);
      if (!attachment) return withChildren([]);
      ctx.stats.attachments += 1;
      const name = String(attachment.name || "file");
      const view = attachmentView(block, attachment);
      const caption = mdCaption(block, ctx);
      // 中身は入れず、ファイル名だけを書く(同じフォルダに置けば見える相対のリンク)。
      const line = (view === "image" ? "!" : "") + "[" + mdEscapeText(name) + "](" + mdDestination(name) + ")";
      return withChildren(atPrefix([line, ...(caption ? ["", caption] : [])]));
    }
    if (type === "page") {
      const page = ctx.pageById.get(block.pageId);
      const anchor = ctx.anchors.get(block.pageId);
      return withChildren(page && anchor !== undefined ? [prefix + "[" + mdEscapeText(pageTitleOf(page)) + "](#" + anchor + ")"] : []);
    }
    const inline = mdInlineOf(block, ctx);
    return withChildren(inline.trim() ? atPrefix(mdTextLines(inline)) : []);
  }

  // 段組みの組は、列ごとに順に並べる(Markdown に段組みは無い)。
  function mdOrderColumns(blocks) {
    const out = [];
    for (let index = 0; index < blocks.length;) {
      if (!blocks[index]?.columnGroup) {
        out.push(blocks[index]);
        index += 1;
        continue;
      }
      const run = columnRun(blocks, index);
      const grouped = blocks.slice(index, run.end);
      [...new Set(grouped.map((block) => block.columnIndex || 0))].sort((a, b) => a - b)
        .forEach((column) => out.push(...grouped.filter((block) => (block.columnIndex || 0) === column)));
      index = run.end;
    }
    return out.filter((block) => block && typeof block === "object");
  }

  // 親子の読み方は保存形式 2.0 の木(blockTreeOf)と同じ1か所を使う(PR6)。Markdown に段組みは無いので、mdOrderColumns で列の順に並べ済みの列の印を外して読む。
  function mdTree(blocks) {
    const originals = new Map();
    const flat = blocks.map((block) => {
      if (!block.columnGroup) return block;
      const { columnGroup, columnIndex, columnWidth, children, ...rest } = block;
      if (block.indent !== undefined) rest.indent = block.indent;
      originals.set(rest, block);
      return rest;
    });
    const convert = (nodes) => nodes.map((node) => ({ block: originals.get(node.block) || node.block, indent: node.depth, children: convert(node.children) }));
    return convert(blockTreeOf(flat));
  }

  function documentToMarkdown(doc, options = {}) {
    const pages = pagesInReadingOrder(doc);
    const figures = figureNumbers(doc);
    const targets = referenceTargets(doc, figures, headingNumbers(doc));
    const ctx = {
      doc,
      pages,
      figures,
      targets,
      pageById: new Map(pages.map((page) => [page.id, page])),
      anchors: new Map(),
      stats: { attachments: 0, formulaTables: 0, charts: 0 },
      tableCellDisplay: options.tableCellDisplay || null,
      isTableFormula: options.isTableFormula || ((text) => String(text).trim().startsWith("=")),
      pageHeadings: [],
    };
    // 錨は、書く順(ページの題名 → そのページの見出し)に先に全部作る(後ろのページへのリンクがあるため)。読み込みも同じ順で作る。
    const slug = markdownSlugger();
    const ordered = pages.map((page) => mdOrderColumns(flatCopiesOf(page.blocks || [])));
    const titles = pages.map((page) => mdEscapeText(pageTitleOf(page)));
    pages.forEach((page, index) => {
      ctx.anchors.set(page.id, slug(markdownInlineText(titles[index])));
      ordered[index].forEach((block) => {
        if (!isHeadingType(block.type)) return;
        const text = mdInlineOf(block, ctx).replace(/\n/g, " ").trim();
        if (!ctx.anchors.has(block.id)) ctx.anchors.set(block.id, slug(markdownInlineText(text)));
      });
    });
    const sections = pages.map((page, index) => {
      ctx.targets = referenceTargetsForPage(targets, page.id);
      ctx.pageHeadings = ordered[index].filter((block) => isHeadingType(block.type)).map((block) => ({
        level: Number(String(block.type).slice(-1)),
        text: mdEscapeText(headingRefTitle(block)),
        anchor: ctx.anchors.get(block.id),
      }));
      const body = mdEmitNodes(mdTree(ordered[index]), "", ctx);
      return ["# " + titles[index], ...(body.length ? ["", ...body] : [])].join("\n");
    });
    return { markdown: sections.join("\n\n") + "\n", stats: ctx.stats };
  }

  // ---- 読み込み ----
  const mdIndentOf = (line) => /^ */.exec(line)[0].length;

  function mdExpandTabs(line) {
    if (!line.includes("\t")) return line;
    let out = "";
    for (const char of line) out += char === "\t" ? " ".repeat(4 - (out.length % 4)) : char;
    return out;
  }

  // 画像(![…](…))は読めない(ファイルが無い)ので「(画像: 名前)」の文字にする(黙って消さない)。
  function markdownInlineHtml(source) {
    const held = [];
    const hold = (html, text = "") => "\u0000" + (held.push({ html, text }) - 1) + "\u0000";
    const restore = (value, key) => {
      let out = value;
      while (/\u0000\d+\u0000/.test(out)) out = out.replace(/\u0000(\d+)\u0000/g, (_, n) => held[Number(n)]?.[key] ?? "");
      return out;
    };
    const decode = (entity) => {
      const area = document.createElement("textarea");
      area.innerHTML = entity;
      return area.value;
    };
    // 強調の中身は 1000 文字まで(v346)。上限が無いと、閉じない印(「 __a」の繰り返しなど)が多い段落で、印ごとに
    // 段落の終わりまで探し直して、長さの2乗の時間がかかった(28 万字で約 10 秒)。それより長い強調は印のまま残る。
    const emphasis = (value) => value
      .replace(/~~(?=\S)([\s\S]{0,1000}?\S)~~/g, "<s>$1</s>")
      .replace(/\*\*\*(?=\S)([\s\S]{0,1000}?\S)\*\*\*/g, "<b><i>$1</i></b>")
      .replace(/\*\*(?=\S)([\s\S]{0,1000}?\S)\*\*/g, "<b>$1</b>")
      .replace(/(^|[^\p{L}\p{N}_])__(?=\S)([\s\S]{0,1000}?\S)__(?![\p{L}\p{N}_])/gu, "$1<b>$2</b>")
      .replace(/\*(?=\S)([\s\S]{0,1000}?\S)\*/g, "<i>$1</i>")
      .replace(/(^|[^\p{L}\p{N}_])_(?=\S)([\s\S]{0,1000}?\S)_(?![\p{L}\p{N}_])/gu, "$1<i>$2</i>");
    const render = (value) => restore(emphasis(escapeHtml(value)).replace(/\u0001/g, "<br>"), "html");
    let text = String(source ?? "").replace(/\u0000/g, "");
    text = text.replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)|\\([!-/:-@[-`{-~])|\$\$([^$\n]+?)\$\$|\$(?=[^\s$])([^$\n]*?[^\s$\\])\$(?!\d)|<((?:https?:\/\/|mailto:)[^\s<>]+)>|<(\/?)(u|ins|b|strong|i|em|s|del|br)\s*\/?>|&(#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{1,31});/gi,
      (match, ticks, code, escaped, math2, math1, auto, close, tag, entity) => {
        if (ticks) {
          let body = code.replace(/\u0001/g, " ");
          if (/^ [\s\S]* $/.test(body) && body.trim()) body = body.slice(1, -1);
          return hold('<code>' + escapeHtml(body) + "</code>", body);
        }
        if (escaped) return hold(escapeHtml(escaped), escaped);
        if (math2 !== undefined || math1 !== undefined) return hold('<span class="inline-math" data-tex="' + escapeHtml((math2 ?? math1).trim()) + '"></span>');
        if (auto) return hold('<a href="' + escapeHtml(auto) + '">' + escapeHtml(auto) + "</a>", auto);
        if (tag) {
          const name = { ins: "u", strong: "b", em: "i", del: "s" }[tag.toLowerCase()] || tag.toLowerCase();
          return hold(name === "br" ? "<br>" : "<" + close + name + ">");
        }
        if (entity) {
          const value = decode("&" + entity + ";");
          return hold(escapeHtml(value), value);
        }
        return match;
      });
    text = text.replace(/(!?)\[((?:[^[\]\u0000]|\u0000\d+\u0000|\[[^[\]]*\])*)\]\(\s*(<[^<>\n]*>|(?:[^\s()]|\([^\s()]*\))*)(?:\s+(?:"[^"]*"|'[^']*'|\([^()]*\)))?\s*\)/g,
      (match, bang, label, destination) => {
        const href = restore(destination.replace(/^<([\s\S]*)>$/, "$1"), "text");
        if (bang) {
          const alt = restore(label, "text").trim();
          const note = "(画像: " + (alt || href) + ")";
          return hold(escapeHtml(note), note);
        }
        return hold('<a href="' + escapeHtml(href) + '">' + render(label) + "</a>", restore(label, "text"));
      });
    text = text.replace(/\bhttps?:\/\/[^\s<>\u0000\u0001]*[^\s<>\u0000\u0001.,;:!?'")\]」』）。、]/g, (url) => hold('<a href="' + escapeHtml(url) + '">' + escapeHtml(url) + "</a>", url));
    return render(text);
  }

  function markdownInlineText(source) {
    const template = document.createElement("template");
    template.innerHTML = markdownInlineHtml(source);
    return template.content.textContent || "";
  }

  // ふつうの改行は空白にする(日本語どうしの間は何も入れない)。
  function mdJoinLines(lines) {
    const cjk = /[⺀-ヿ㐀-鿿豈-﫿＀-￯]/;
    let out = "";
    lines.forEach((raw, index) => {
      let line = raw.replace(/^\s+/, "");
      if (index === lines.length - 1) {
        out += line.replace(/\s+$/, "");
        return;
      }
      const backslash = /(^|[^\\])(\\\\)*\\$/.test(line);
      const hard = backslash || / {2,}$/.test(line);
      line = backslash ? line.slice(0, -1) : line.replace(/\s+$/, "");
      const next = (lines[index + 1] || "").replace(/^\s+/, "");
      out += line + (hard ? "\u0001" : cjk.test(line.slice(-1)) && cjk.test(next.charAt(0)) ? "" : " ");
    });
    return out;
  }

  function mdIsThematic(line) {
    return /^ {0,3}([-*_])( *\1){2,} *$/.test(line);
  }

  function mdFenceOpen(line) {
    const match = /^( {0,3})(`{3,}|~{3,})(.*)$/.exec(line);
    if (!match || (match[2][0] === "`" && match[3].includes("`"))) return null;
    return { indent: match[1].length, fence: match[2], info: match[3].trim().split(/\s+/)[0].toLowerCase() };
  }

  function mdListMarker(line) {
    if (mdIsThematic(line)) return null;
    const match = /^( *)([-*+]|\d{1,9}[.)])( +|$)/.exec(line);
    if (!match) return null;
    const rest = line.slice(match[0].length);
    const spaces = match[3].length;
    const ordered = /\d/.test(match[2]);
    return {
      indent: match[1].length,
      ordered,
      mark: match[2].slice(-1),
      start: ordered ? Number(match[2].slice(0, -1)) : 0,
      content: match[1].length + match[2].length + (rest.trim() ? (spaces > 4 ? 1 : spaces) : 1),
      empty: !rest.trim(),
    };
  }

  const MD_TABLE_DELIMITER = /^ {0,3}\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
  function mdSplitRow(line) {
    let value = line.trim();
    if (value.startsWith("|")) value = value.slice(1);
    if (value.endsWith("|") && !/(^|[^\\])(\\\\)*\\\|$/.test(value)) value = value.slice(0, -1);
    const cells = [];
    let current = "";
    for (let index = 0; index < value.length; index += 1) {
      const char = value[index];
      if (char === "\\" && value[index + 1] === "|") {
        current += "\\|";
        index += 1;
      } else if (char === "|") {
        cells.push(current.trim());
        current = "";
      } else current += char;
    }
    cells.push(current.trim());
    return cells;
  }

  function mdStartsBlock(line) {
    if (mdIndentOf(line) > 3) return false;
    const marker = mdListMarker(line);
    return /^ *(#{1,6}(\s|$)|>|\$\$|<\/?(details|aside|summary)\b|<!--)/i.test(line) || Boolean(mdFenceOpen(line)) || mdIsThematic(line)
      || Boolean(marker && !marker.empty && (!marker.ordered || marker.start === 1));
  }

  function mdContainer(lines, start, tag) {
    const open = new RegExp("<" + tag + "\\b", "gi");
    const close = new RegExp("</" + tag + "\\s*>", "gi");
    let depth = 0;
    for (let index = start; index < lines.length; index += 1) {
      depth += (lines[index].match(open) || []).length - (lines[index].match(close) || []).length;
      if (depth <= 0) return { text: lines.slice(start, index + 1).join("\n"), next: index + 1 };
    }
    return { text: lines.slice(start).join("\n"), next: lines.length };
  }

  function mdParagraphHtml(lines, ctx) {
    const page = lines.length === 1 ? /^\[([^\]]*)\]\(#([^()\s]+)\)$/.exec(lines[0].trim()) : null;
    if (page && ctx.pageSlugs) {
      let slug = page[2];
      try {
        slug = decodeURIComponent(slug);
      } catch {
      }
      if (ctx.pageSlugs.has(slug)) {
        return '<monolio-md data-kind="page" data-page="' + ctx.pageSlugs.get(slug) + '" data-title="' + escapeHtml(markdownInlineText(page[1])) + '"></monolio-md>';
      }
    }
    return "<p>" + markdownInlineHtml(mdJoinLines(lines)) + "</p>";
  }

  function mdBlocksHtml(lines, ctx) {
    // 入れ子の深さは文書の字下げの上限(MAX_INDENT)まで。それより深い所は段落の文字として入れる(エディタではどのみち上限の段に揃う)。上限が無いと、「>」や「- 」を2万重ねたファイルで、スタックが溢れて取り込みごと失敗した(v346)。
    if ((ctx.depth || 0) > MAX_INDENT) {
      return lines.join("\n").split(/\n\s*\n/).filter((chunk) => chunk.trim())
        .map((chunk) => "<p>" + markdownInlineHtml(mdJoinLines(chunk.split("\n"))) + "</p>").join("");
    }
    const nested = { ...ctx, depth: (ctx.depth || 0) + 1 };
    let html = "";
    let paragraph = [];
    const flush = () => {
      if (paragraph.length) html += mdParagraphHtml(paragraph, ctx);
      paragraph = [];
    };
    let index = 0;
    while (index < lines.length) {
      const line = lines[index];
      if (!line.trim()) {
        flush();
        index += 1;
        continue;
      }
      const indent = mdIndentOf(line);
      if (indent >= 4) {
        if (paragraph.length) {
          paragraph.push(line);
          index += 1;
          continue;
        }
        const code = [];
        while (index < lines.length && (!lines[index].trim() || mdIndentOf(lines[index]) >= 4)) code.push(lines[index++].slice(4));
        while (code.length && !code[code.length - 1].trim()) code.pop();
        html += "<pre><code>" + escapeHtml(code.join("\n")) + "</code></pre>";
        continue;
      }
      const trimmed = line.trim();
      const fence = mdFenceOpen(line);
      if (fence) {
        flush();
        const body = [];
        index += 1;
        while (index < lines.length) {
          const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(lines[index]);
          if (close && close[1][0] === fence.fence[0] && close[1].length >= fence.fence.length) break;
          body.push(lines[index].slice(Math.min(fence.indent, mdIndentOf(lines[index]))));
          index += 1;
        }
        index += 1;
        const language = /^[\w+#.-]+$/.test(fence.info) ? fence.info : "";
        html += "<pre><code" + (language ? ' class="language-' + escapeHtml(language) + '"' : "") + ">" + escapeHtml(body.join("\n")) + "</code></pre>";
        continue;
      }
      const single = /^\$\$([\s\S]+?)\$\$$/.exec(trimmed);
      if (trimmed === "$$" || (single && !single[1].includes("$$"))) {
        flush();
        let tex;
        if (single) {
          tex = single[1];
          index += 1;
        } else {
          const body = [trimmed.slice(2)];
          index += 1;
          while (index < lines.length && !/\$\$\s*$/.test(lines[index])) body.push(lines[index++]);
          if (index < lines.length) body.push(lines[index++].replace(/\$\$\s*$/, ""));
          tex = body.join("\n");
        }
        if (tex.trim()) html += '<pre><code class="language-math">' + escapeHtml(tex.trim()) + "</code></pre>";
        continue;
      }
      const heading = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/.exec(line);
      if (heading) {
        flush();
        const level = Math.min(6, Math.max(1, heading[1].length - ctx.shift));
        html += "<h" + level + ">" + markdownInlineHtml(heading[2] || "") + "</h" + level + ">";
        index += 1;
        continue;
      }
      if (paragraph.length && /^ {0,3}(=+|-+) *$/.test(line)) {
        const level = Math.min(6, Math.max(1, (trimmed[0] === "=" ? 1 : 2) - ctx.shift));
        html += "<h" + level + ">" + markdownInlineHtml(mdJoinLines(paragraph)) + "</h" + level + ">";
        paragraph = [];
        index += 1;
        continue;
      }
      if (mdIsThematic(line)) {
        flush();
        html += "<hr>";
        index += 1;
        continue;
      }
      if (trimmed === MD_PAGEBREAK) {
        flush();
        html += '<monolio-md data-kind="pagebreak"></monolio-md>';
        index += 1;
        continue;
      }
      if (trimmed === MD_TOC_START) {
        flush();
        const end = lines.findIndex((item, at) => at > index && item.trim() === MD_TOC_END);
        html += '<monolio-md data-kind="toc"></monolio-md>';
        index = end > index ? end + 1 : index + 1;
        continue;
      }
      if (trimmed.startsWith("<!--")) {
        // ほかの注釈は Markdown でも見えないので読まない。
        flush();
        while (index < lines.length && !lines[index].includes("-->")) index += 1;
        index += 1;
        continue;
      }
      if (/^<details\b[^>]*>/i.test(trimmed)) {
        flush();
        const block = mdContainer(lines, index, "details");
        const open = /^\s*<details\b[^>]*\bopen\b/i.test(block.text);
        let inner = block.text.replace(/^\s*<details\b[^>]*>/i, "").replace(/<\/details\s*>\s*$/i, "");
        const summary = /^\s*<summary>([\s\S]*?)<\/summary>/i.exec(inner);
        if (summary) inner = inner.slice(summary[0].length);
        html += "<details" + (open ? " open" : "") + "><summary>" + markdownInlineHtml(mdJoinLines((summary?.[1] || "").split("\n"))) + "</summary>"
          + mdBlocksHtml(inner.split("\n"), nested) + "</details>";
        index = block.next;
        continue;
      }
      if (/^<aside\b[^>]*>/i.test(trimmed)) {
        flush();
        const block = mdContainer(lines, index, "aside");
        const inner = block.text.replace(/^\s*<aside\b[^>]*>/i, "").replace(/<\/aside\s*>\s*$/i, "");
        html += "<aside>" + mdBlocksHtml(inner.split("\n"), nested) + "</aside>";
        index = block.next;
        continue;
      }
      if (/^ {0,3}>/.test(line)) {
        flush();
        const inner = [];
        while (index < lines.length) {
          const quoted = /^ {0,3}> ?(.*)$/.exec(lines[index]);
          if (quoted) inner.push(quoted[1]);
          else if (lines[index].trim() && inner.length && inner[inner.length - 1].trim() && !mdStartsBlock(lines[index])) inner.push(lines[index].trim());
          else break;
          index += 1;
        }
        const alert = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i.exec(inner[0] || "");
        if (alert) {
          inner.shift();
          inner[0] = MD_ALERT_ICONS[alert[1].toUpperCase()] + " " + (inner[0] || "");
        }
        const first = inner.find((item) => item.trim()) || "";
        const icon = /^\s*(\S+)(\s|$)/.exec(first)?.[1] || "";
        html += (isCalloutIcon(icon) ? "<aside>" : "<blockquote>") + mdBlocksHtml(inner, nested) + (isCalloutIcon(icon) ? "</aside>" : "</blockquote>");
        continue;
      }
      if (trimmed.includes("|") && index + 1 < lines.length && MD_TABLE_DELIMITER.test(lines[index + 1]) && lines[index + 1].includes("-")) {
        const header = mdSplitRow(line);
        if (header.length === mdSplitRow(lines[index + 1]).length) {
          flush();
          const width = header.length;
          const row = (cells, tag) => "<tr>" + Array.from({ length: width }, (_, c) => "<" + tag + ">" + markdownInlineHtml(cells[c] ?? "") + "</" + tag + ">").join("") + "</tr>";
          let table = "<table><thead>" + row(header, "th") + "</thead><tbody>";
          index += 2;
          while (index < lines.length && lines[index].trim() && lines[index].includes("|") && !mdStartsBlock(lines[index])) table += row(mdSplitRow(lines[index++]), "td");
          html += table + "</tbody></table>";
          continue;
        }
      }
      const marker = mdListMarker(line);
      if (marker && marker.indent <= 3 && (!paragraph.length || (!marker.empty && (!marker.ordered || marker.start === 1)))) {
        flush();
        const items = [];
        let content = marker.content;
        while (index < lines.length) {
          const item = mdListMarker(lines[index]);
          if (!item || item.ordered !== marker.ordered || item.mark !== marker.mark || item.indent >= content) break;
          content = item.content;
          const body = [lines[index].slice(Math.min(content, lines[index].length))];
          index += 1;
          while (index < lines.length) {
            const next = lines[index];
            if (!next.trim()) {
              let ahead = index;
              while (ahead < lines.length && !lines[ahead].trim()) ahead += 1;
              if (ahead < lines.length && mdIndentOf(lines[ahead]) >= content) {
                while (index < ahead) {
                  body.push("");
                  index += 1;
                }
                continue;
              }
              break;
            }
            if (mdIndentOf(next) >= content) body.push(next.slice(content));
            else if (body[body.length - 1].trim() && !mdListMarker(next) && !mdStartsBlock(next)) body.push(next.trim());
            else break;
            index += 1;
          }
          items.push(body);
          let ahead = index;
          while (ahead < lines.length && !lines[ahead].trim()) ahead += 1;
          const following = ahead < lines.length ? mdListMarker(lines[ahead]) : null;
          if (!following || following.ordered !== marker.ordered || following.mark !== marker.mark || following.indent >= content) break;
          index = ahead;
        }
        const tag = marker.ordered ? "ol" : "ul";
        html += "<" + tag + ">" + items.map((body) => "<li>" + mdBlocksHtml(body, nested) + "</li>").join("") + "</" + tag + ">";
        continue;
      }
      if (paragraph.length && mdStartsBlock(line)) flush();
      paragraph.push(line);
      index += 1;
    }
    flush();
    return html;
  }

  function markdownToPages(source, fallbackTitle = "") {
    const lines = String(source ?? "").replace(/^﻿/, "").replace(/\r\n?/g, "\n").replace(/[\u0000\u0001]/g, "").split("\n").map(mdExpandTabs);
    let front = "";
    if (lines[0]?.trim() === "---") {
      const end = lines.findIndex((line, index) => index > 0 && /^(---|\.\.\.)\s*$/.test(line));
      if (end > 0) front = '<pre><code class="language-yaml">' + escapeHtml(lines.splice(0, end + 1).slice(1, -1).join("\n")) + "</code></pre>";
    }
    const slug = markdownSlugger();
    const headings = [];
    let fence = null;
    lines.forEach((line, index) => {
      const open = mdFenceOpen(line);
      if (fence) {
        if (open && open.fence[0] === fence[0] && open.fence.length >= fence.length && !open.info) fence = null;
        return;
      }
      if (open) {
        fence = open.fence;
        return;
      }
      const heading = /^\s*(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/.exec(line);
      if (heading) headings.push({ index, level: heading[1].length, top: mdIndentOf(line) <= 3, text: heading[2] || "", slug: slug(markdownInlineText(heading[2] || "")) });
    });
    const firstLine = lines.findIndex((line) => line.trim());
    const titles = headings.filter((heading) => heading.level === 1 && heading.top);
    if (!titles.length || titles[0].index !== firstLine) {
      return [{ title: String(fallbackTitle || "").trim() || "Untitled", html: front + mdBlocksHtml(lines, { shift: 0, pageSlugs: null }) }];
    }
    const pageSlugs = new Map();
    titles.forEach((heading, index) => { if (!pageSlugs.has(heading.slug)) pageSlugs.set(heading.slug, index); });
    return titles.map((heading, index) => {
      const end = index + 1 < titles.length ? titles[index + 1].index : lines.length;
      return {
        title: markdownInlineText(heading.text).trim() || "Untitled",
        html: (index === 0 ? front : "") + mdBlocksHtml(lines.slice(heading.index + 1, end), { shift: 1, pageSlugs }),
      };
    });
  }

  return { documentToMarkdown, markdownToPages, markdownInlineHtml };
})();
