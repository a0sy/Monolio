// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// 外から貼ったもの(Notion・ブラウザなどの HTML)をブロックの並びにする(Issue #207)。Markdown の読み込みも、HTML にしてからここでブロックに分ける。
// 形の理由は HANDOVER §4.51。文書・画面の決まりを使うものは、create({ … }) で受け取る。
window.ForeignPaste = (() => {
  const fmt = window.SingleHtmlFormat;

  const INLINE_CLIPBOARD_MARK = "data-monolio-inline";

  function pastedCodeLanguage(pre) {
    const names = [pre.getAttribute("data-language"), pre.getAttribute("data-lang"), pre.getAttribute("lang")];
    [pre, pre.querySelector("code"), pre.parentElement].forEach((element) => {
      [...(element?.classList || [])].forEach((name) => {
        const match = /^(?:language|lang|highlight-source)-(.+)$/.exec(name);
        if (match) names.push(match[1]);
      });
    });
    for (const name of names) {
      const id = fmt.codeLanguageId(name || "");
      if (id) return id;
    }
    return "";
  }

  const notionPlainText = (segments) => (Array.isArray(segments) ? segments.map((segment) => (Array.isArray(segment) ? String(segment[0] ?? "") : "")).join("") : "");

  function create({ newId, inlineBlockFields, sanitizeInlineHtml, refTargetExists, blockExists, textColors, backgroundColors }) {
    function pastedInlineHtml(html, editable) {
      const parsed = new DOMParser().parseFromString(html, "text/html");
      const own = parsed.querySelector("[" + INLINE_CLIPBOARD_MARK + "]");
      if (own) {
        // ブロックへのリンク(Issue #176)を、そのブロックの無い文書(別の文書)へ貼ったときは、リンクではなく文字にする(「参照先なし」にしない)。
        own.querySelectorAll(".figure-ref").forEach((chip) => {
          if (fmt.refKindOf(chip) !== fmt.REF_KIND_BLOCK) return;
          const ref = chip.getAttribute("data-ref") || "";
          if (!blockExists(ref)) chip.replaceWith(chip.textContent || "");
        });
        return sanitizeInlineHtml(own.innerHTML);
      }
      if (!parsed.body) return null;
      const out = document.createElement("template");
      pastedInlineWalker(editable)(parsed.body, out.content);
      return sanitizeInlineHtml(out.innerHTML.trim());
    }

    // 外から来た HTML の文中の書式を本文の書式に写す決まり(pastedInlineHtml と blocksFromPastedHtml で共通。P25)。元のページの書体・大きさ・背景は持ってこない。
    function pastedInlineWalker(editable, { keepBreaks = false } = {}) {
      const probe = document.createElement("span");
      const normalColor = (value) => {
        probe.style.color = "";
        probe.style.color = value || "";
        return probe.style.color;
      };
      const defaultColors = new Set(["rgb(0, 0, 0)", "black", normalColor(getComputedStyle(editable).color)]);
      const SKIP = new Set(["SCRIPT", "STYLE", "META", "LINK", "TITLE", "HEAD", "TEMPLATE", "NOSCRIPT", "IMG", "SVG", "OBJECT", "IFRAME", "INPUT"]);
      const BLOCK = new Set(["P", "DIV", "LI", "TD", "TH", "TR", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "PRE", "SECTION", "ARTICLE"]);
      const walk = (node, parent) => {
        node.childNodes.forEach((child) => {
          if (child.nodeType === Node.TEXT_NODE) {
            parent.append(child.nodeValue.replace(/[\r\n]+/g, " "));
            return;
          }
          if (child.nodeType !== Node.ELEMENT_NODE || SKIP.has(child.nodeName)) return;
          if (child.nodeName === "BR") {
            parent.append(keepBreaks ? document.createElement("br") : " ");
            return;
          }
          // ページへのリンクは、行き先がこの文書にあるときだけ部品のまま持ってくる(無ければ見えている文字)。
          if (child.classList?.contains("figure-ref")) {
            const ref = child.getAttribute("data-ref") || "";
            if (fmt.isSafeId(ref) && refTargetExists(ref)) {
              const mark = document.createElement("span");
              mark.className = "figure-ref";
              mark.setAttribute("data-ref", ref);
              if (fmt.refKindOf(child)) mark.setAttribute("data-ref-kind", fmt.refKindOf(child));
              parent.append(mark);
            } else parent.append(child.textContent || "");
            return;
          }
          if (child.classList?.contains("date-mention") && fmt.isIsoDate(fmt.dateOfMention(child))) {
            const mark = document.createElement("span");
            mark.className = "date-mention";
            mark.setAttribute("data-date", fmt.dateOfMention(child));
            parent.append(mark);
            return;
          }
          if (child.nodeName === "CODE") {
            const code = document.createElement("code");
            code.textContent = child.hasAttribute("data-code") ? child.getAttribute("data-code") : child.textContent || "";
            parent.append(code);
            return;
          }
          // 文中の数式は数式のまま持ってくる(Issue #192。中の MathML の文字だけでは数式にならない)。
          if (child.classList?.contains("inline-math") && child.hasAttribute("data-tex")) {
            const math = document.createElement("span");
            math.className = "inline-math";
            math.setAttribute("data-tex", child.getAttribute("data-tex") || "");
            parent.append(math);
            return;
          }
          if (BLOCK.has(child.nodeName) && parent.textContent && !/\s$/.test(parent.textContent)) parent.append(" ");
          const style = child.style || {};
          const weight = String(style.fontWeight || "");
          const bold = ((child.nodeName === "B" || child.nodeName === "STRONG") && !/^(normal|[1-5]00)$/.test(weight)) || /^(bold|bolder|[6-9]00)$/.test(weight);
          const italic = ((child.nodeName === "I" || child.nodeName === "EM") && style.fontStyle !== "normal") || style.fontStyle === "italic";
          const strike = ["S", "STRIKE", "DEL"].includes(child.nodeName) || /line-through/.test(String(style.textDecoration || style.textDecorationLine || ""));
          // 下線(Issue #172)。リンクの既定の下線は持ってこない(<a> はリンクとして入る)。
          const underline = child.nodeName === "U" || child.nodeName === "INS"
            || (child.nodeName !== "A" && /underline/.test(String(style.textDecoration || style.textDecorationLine || "")));
          const color = normalColor(style.color || child.getAttribute?.("color") || "");
          const href = child.nodeName === "A" ? fmt.safeLinkHref(child.getAttribute("href")) : null;
          let inner = parent;
          const wrap = (tag) => {
            const element = document.createElement(tag);
            inner.append(element);
            inner = element;
            return element;
          };
          if (href) wrap("a").setAttribute("href", href);
          if (bold) wrap("b");
          if (italic) wrap("i");
          if (strike) wrap("s");
          if (underline) wrap("u");
          if (color && !defaultColors.has(color)) wrap("span").style.color = color;
          walk(child, inner);
        });
      };
      return walk;
    }

    // ブロックに分ける意味が無いとき(1つの段落・文の一部・1行の表など)は null を返し、今までの貼り付け(本文の中へ文字として)に任せる。1つだけでもブロックにするのは、2行以上の表とコード(<pre>)。
    // options の special(node)は、貼り付けでは渡さない(外の HTML の目印は読まない)。
    function blocksFromPastedHtml(html, editable, options = {}) {
      const parsed = new DOMParser().parseFromString(html, "text/html");
      if (!parsed.body || parsed.querySelector("[" + INLINE_CLIPBOARD_MARK + "]")) return null;
      const walk = pastedInlineWalker(editable, { keepBreaks: true });
      const blocks = [];
      const HEADINGS = { H1: "heading1", H2: "heading2", H3: "heading3", H4: "heading4", H5: "heading5", H6: "heading5" };
      const STRUCTURE = new Set(["P", "DIV", "SECTION", "ARTICLE", "MAIN", "HEADER", "FOOTER", "ASIDE", "NAV", "FIGURE", "FIGCAPTION", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "BLOCKQUOTE", "PRE", "TABLE", "HR", "DETAILS", "DL", "DT", "DD"]);
      const SKIP = new Set(["SCRIPT", "STYLE", "META", "LINK", "TITLE", "HEAD", "TEMPLATE", "NOSCRIPT", "IMG", "SVG", "OBJECT", "IFRAME", "INPUT"]);
      const hasStructure = (node) => [...node.children].some((child) => STRUCTURE.has(child.nodeName) || (!SKIP.has(child.nodeName) && hasStructure(child)));
      const inline = (nodes) => {
        const holder = document.createElement("div");
        const source = document.createElement("div");
        nodes.forEach((node) => source.append(node.cloneNode(true)));
        walk(source, holder);
        const content = inlineBlockFields(holder.innerHTML.replace(/^(\s|<br>)+|(\s|<br>)+$/g, ""));
        return content.text.trim() ? content : null;
      };
      const push = (block, indent) => {
        const item = { id: newId(), ...block };
        if (indent > 0) item.indent = indent;
        blocks.push(item);
        return item;
      };
      const textBlock = (type, nodes, indent, extra = {}) => {
        const content = inline(nodes);
        if (!content) return null;
        // 「$$…$$」だけの段落は数式のブロックにする(Notion の HTML は数式のブロックをこの形で書く)。
        const math = type === "paragraph" && !/<(?!br\b)/i.test(content.html || "") ? /^\$\$([\s\S]+)\$\$$/.exec(content.text.trim()) : null;
        if (math) return push({ type: "math", text: math[1].trim() }, indent);
        return push({ type, ...content, ...extra }, indent);
      };
      const cellText = (cell) => {
        const holder = document.createElement("div");
        walk(cell, holder);
        const temp = document.createElement("div");
        temp.innerHTML = holder.innerHTML;
        temp.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
        return (temp.textContent || "").replace(/[ \t]+\n/g, "\n").trim();
      };
      const checkedOf = (li) => {
        const box = li.querySelector(":scope > input[type=checkbox], :scope > * > input[type=checkbox], :scope > label > input[type=checkbox]");
        if (box) return box.checked || box.hasAttribute("checked");
        const mark = li.querySelector(':scope > [class*="checkbox"], :scope > * > [class*="checkbox"]');
        if (mark) return /checkbox-on|checked/.test(mark.className);
        return null;
      };
      const visitChildren = (parent, indent) => {
        let run = [];
        const flush = () => {
          if (run.length) textBlock("paragraph", run, indent);
          run = [];
        };
        parent.childNodes.forEach((child) => {
          if (options.special && child.nodeName === "MONOLIO-MD") {
            flush();
            visit(child, indent);
            return;
          }
          // 1つの塊として置かれた画像は、黙って消さずに貼れなかったことを書く(文の中の小さな画像は落とす)。
          if (child.nodeType === Node.ELEMENT_NODE && child.nodeName === "IMG") {
            flush();
            const alt = (child.getAttribute("alt") || "").trim();
            push({ type: "paragraph", text: "(画像は貼り付けられませんでした" + (alt ? ": " + alt : "") + ")" }, indent);
            return;
          }
          if (child.nodeType === Node.ELEMENT_NODE && SKIP.has(child.nodeName)) return;
          if (child.nodeType === Node.ELEMENT_NODE && (STRUCTURE.has(child.nodeName) || hasStructure(child))) {
            flush();
            visit(child, indent);
            return;
          }
          if (child.nodeType === Node.ELEMENT_NODE && child.nodeName === "BR" && run.length) {
            run.push(child);
            return;
          }
          if (child.nodeType === Node.TEXT_NODE || child.nodeType === Node.ELEMENT_NODE) run.push(child);
        });
        flush();
      };
      const visitList = (list, indent) => {
        const numbered = list.nodeName === "OL";
        [...list.children].forEach((li) => {
          if (li.nodeName === "UL" || li.nodeName === "OL") { visitList(li, indent + 1); return; }
          if (li.nodeName !== "LI") { visit(li, indent); return; }
          let own = [];
          const rest = [];
          let paragraphs = 0;
          [...li.childNodes].forEach((child) => {
            const nested = child.nodeType === Node.ELEMENT_NODE && ["UL", "OL", "TABLE", "PRE", "BLOCKQUOTE", "DETAILS", "ASIDE", "H1", "H2", "H3", "H4", "H5", "H6", "HR", "MONOLIO-MD"].includes(child.nodeName);
            // 2つ目からの段落は子にする(Notion の HTML はトグルを <li><p>見出し</p><p>中身</p>…</li> で書く)。
            const paragraph = child.nodeType === Node.ELEMENT_NODE && (child.nodeName === "P" || child.nodeName === "DIV");
            if (paragraph) paragraphs += 1;
            if (nested || rest.length || (paragraph && paragraphs > 1)) rest.push(child);
            else own.push(child);
          });
          let checked = checkedOf(li);
          // 「[ ] 」「[x] 」で始まる項目は ToDo(Notion の HTML の ToDo の形)。
          const lead = checked === null ? /^\s*\[([ xX])\]\s*/.exec(own.map((node) => node.textContent || "").join("")) : null;
          if (lead) {
            checked = lead[1] !== " ";
            const holder = document.createElement("div");
            own.forEach((node) => holder.append(node.cloneNode(true)));
            const texts = document.createTreeWalker(holder, NodeFilter.SHOW_TEXT);
            let remaining = lead[0].length;
            while (remaining > 0 && texts.nextNode()) {
              const take = Math.min(remaining, texts.currentNode.nodeValue.length);
              texts.currentNode.nodeValue = texts.currentNode.nodeValue.slice(take);
              remaining -= take;
            }
            own = [...holder.childNodes];
          }
          const type = checked !== null ? "todo" : numbered ? "numbered" : "bullet";
          const made = textBlock(type, own, indent, checked !== null ? { checked } : {});
          if (!made && !rest.length) return;
          if (!made) push({ type, text: "", ...(checked !== null ? { checked } : {}) }, indent);
          rest.forEach((child) => {
            if (child.nodeType === Node.ELEMENT_NODE && (child.nodeName === "UL" || child.nodeName === "OL")) visitList(child, indent + 1);
            else if (child.nodeType === Node.ELEMENT_NODE) visit(child, indent + 1);
          });
        });
      };
      const visitTable = (table) => {
        const trs = [...table.querySelectorAll("tr")].filter((tr) => tr.closest("table") === table);
        const rows = [];
        trs.forEach((tr, r) => {
          rows[r] ||= [];
          let c = 0;
          [...tr.children].filter((cell) => cell.nodeName === "TD" || cell.nodeName === "TH").forEach((cell) => {
            while (rows[r][c] !== undefined) c += 1;
            const colSpan = Math.max(1, Math.min(50, Number(cell.getAttribute("colspan")) || 1));
            const rowSpan = Math.max(1, Math.min(500, Number(cell.getAttribute("rowspan")) || 1));
            for (let dr = 0; dr < rowSpan && r + dr < trs.length; dr += 1) {
              rows[r + dr] ||= [];
              for (let dc = 0; dc < colSpan; dc += 1) rows[r + dr][c + dc] = dr === 0 && dc === 0 ? cellText(cell) : "";
            }
            c += colSpan;
          });
        });
        const width = Math.max(0, ...rows.map((row) => row.length));
        if (!rows.length || !width) return;
        const header = Boolean(table.querySelector(":scope > thead")) || [...(trs[0]?.children || [])].some((cell) => cell.nodeName === "TH");
        push({ type: "table", tableHeader: header, rows: rows.map((row) => Array.from({ length: width }, (_, c) => ({ text: row[c] ?? "" }))) }, 0);
      };
      // 呼び出しの頭の絵文字(Notion の HTML・Markdown の「> 💡 …」)は、文ではなく呼び出しの絵文字にする(Issue #192)。
      const takeCalloutIcon = (node) => {
        const texts = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        while (texts.nextNode()) {
          const value = texts.currentNode.nodeValue;
          if (!value.trim()) continue;
          const match = /^\s*(\S+)(?:\s+|$)/.exec(value);
          if (!match || !fmt.isCalloutIcon(match[1])) return "";
          texts.currentNode.nodeValue = value.slice(match[0].length);
          return match[1];
        }
        return "";
      };
      const codeLanguage = (pre) => {
        const owner = [pre, pre.querySelector(":scope > code")].find((element) => /(?:^|\s)(?:language|lang)-[\w+#.-]+/.test(element?.className || ""));
        return /(?:^|\s)(?:language|lang)-([\w+#.-]+)/.exec(owner?.className || "")?.[1]?.toLowerCase() || "";
      };
      const visit = (node, indent) => {
        if (node.nodeType !== Node.ELEMENT_NODE || SKIP.has(node.nodeName)) return;
        const name = node.nodeName;
        if (name === "MONOLIO-MD") {
          const made = options.special?.(node);
          if (made) push({ text: "", ...made }, indent);
          return;
        }
        if (HEADINGS[name]) { textBlock(HEADINGS[name], [...node.childNodes], indent); return; }
        if (name === "UL" || name === "OL") { visitList(node, indent); return; }
        if (name === "LI") { visitList({ nodeName: "UL", children: [node] }, indent); return; }
        if (name === "HR") { push({ type: "divider" }, indent); return; }
        if (name === "PRE") {
          const text = (node.textContent || "").replace(/\n$/, "");
          if (!text.trim()) return;
          const fence = codeLanguage(node);
          const type = fence === "mermaid" ? "mermaid" : fence === "diagram" ? "diagram" : ["math", "latex", "tex", "katex"].includes(fence) ? "math" : "code";
          const language = type === "code" ? pastedCodeLanguage(node) : null;
          push({ type, text: type === "math" ? text.trim() : text, ...(language ? { language } : {}) }, indent);
          return;
        }
        if (name === "TABLE") { visitTable(node); return; }
        if (name === "BLOCKQUOTE" && !hasStructure(node)) { textBlock("quote", [...node.childNodes], indent); return; }
        if (name === "ASIDE") {
          const box = node.cloneNode(true);
          const icon = takeCalloutIcon(box);
          const iconField = icon ? { icon } : {};
          if (!hasStructure(box)) {
            if (!textBlock("callout", [...box.childNodes], indent, iconField) && icon) push({ type: "callout", text: "", ...iconField }, indent);
            return;
          }
          const before = blocks.length;
          visitChildren(box, indent);
          let take = 0;
          while (before + take < blocks.length && blocks[before + take].type === "paragraph" && (blocks[before + take].indent || 0) === indent) take += 1;
          if (take) {
            const merged = inlineBlockFields(blocks.slice(before, before + take).map((block) => block.html || fmt.escapeHtml(block.text)).join("<br>"));
            const { html: firstHtml, text: firstText, ...first } = blocks[before];
            blocks.splice(before, take, { ...first, type: "callout", ...merged, ...iconField });
          } else if (icon) blocks.splice(before, 0, { id: newId(), type: "callout", text: "", ...iconField, ...(indent > 0 ? { indent } : {}) });
          return;
        }
        if (name === "BLOCKQUOTE") {
          const before = blocks.length;
          visitChildren(node, indent);
          blocks.slice(before).forEach((block) => { if (block.type === "paragraph") block.type = "quote"; });
          return;
        }
        if (name === "DETAILS") {
          const summary = [...node.children].find((child) => child.nodeName === "SUMMARY");
          const toggle = textBlock("toggle", summary ? [...summary.childNodes] : [], indent, { open: node.hasAttribute("open") })
            || push({ type: "toggle", text: "", open: node.hasAttribute("open") }, indent);
          const body = document.createElement("div");
          [...node.childNodes].forEach((child) => { if (child !== summary) body.append(child.cloneNode(true)); });
          visitChildren(body, indent + 1);
          return toggle;
        }
        if ((name === "P" || name === "DT" || name === "DD" || name === "FIGCAPTION") && !hasStructure(node)) { textBlock("paragraph", [...node.childNodes], indent); return; }
        visitChildren(node, indent);
      };
      visitChildren(parsed.body, 0);
      if (!blocks.length) return null;
      if (blocks.length === 1 && !options.force) {
        const only = blocks[0];
        const worth = only.type === "code" || (only.type === "table" && only.rows.length >= 2);
        if (!worth) return null;
      }
      return blocks;
    }

    function notionColorStyle(name) {
      const value = String(name || "");
      if (!value || value === "default") return "";
      const background = value.endsWith("_background");
      const key = value.replace(/_background$/, "").toLowerCase();
      const list = background ? backgroundColors : textColors;
      const found = list.find((item) => item.name.toLowerCase() === key);
      if (!found) return "";
      return (background ? "background-color:" : "color:") + found.value;
    }

    function notionRichTextHtml(segments) {
      if (!Array.isArray(segments)) return "";
      return segments.map((segment) => {
        if (!Array.isArray(segment)) return "";
        const marks = Array.isArray(segment[1]) ? segment[1].filter(Array.isArray) : [];
        let text = String(segment[0] ?? "");
        const mark = (kind) => marks.find((item) => item[0] === kind);
        const equation = mark("e");
        if (equation) return '<span class="inline-math" data-tex="' + fmt.escapeHtml(String(equation[1] ?? "")) + '"></span>';
        const date = mark("d");
        if (date) text = String(date[1]?.start_date || "") + (date[1]?.end_date ? " → " + date[1].end_date : "");
        else if (mark("p")) text = "(ページへのリンク)";
        else if (mark("u")) text = "@ユーザー";
        let html = fmt.escapeHtml(text).replace(/\n/g, "<br>");
        if (mark("c")) html = "<code>" + html + "</code>";
        const color = notionColorStyle(mark("h")?.[1]);
        if (color) html = '<span style="' + color + '">' + html + "</span>";
        if (mark("s")) html = "<s>" + html + "</s>";
        if (mark("_")) html = "<u>" + html + "</u>";
        if (mark("i")) html = "<i>" + html + "</i>";
        if (mark("b")) html = "<b>" + html + "</b>";
        const href = mark("a") ? fmt.safeLinkHref(String(mark("a")[1] ?? "")) : null;
        if (href) html = '<a href="' + fmt.escapeHtml(href) + '">' + html + "</a>";
        return html;
      }).join("");
    }


    function blocksFromNotionClipboard(json) {
      if (!json) return null;
      let data;
      try {
        data = JSON.parse(json);
      } catch {
        return null;
      }
      if (!Array.isArray(data?.blocks)) return null;
      const records = new Map();
      data.blocks.forEach((item) => {
        const map = item?.blockSubtree?.block;
        if (!map || typeof map !== "object") return;
        Object.entries(map).forEach(([key, entry]) => {
          if (entry?.value && typeof entry.value === "object") records.set(key, entry.value);
        });
      });
      // 親と子を両方選ぶと、子も一覧に並んで来る(実物で確認)。親の中にある子は親の側で1回だけ入れる。
      const inside = new Set();
      records.forEach((value) => (Array.isArray(value.content) ? value.content : []).forEach((child) => inside.add(child)));
      const roots = data.blocks.map((item) => item?.blockId).filter((key) => records.has(key) && !inside.has(key));
      // 親子 → 字下げは fmt.flatBlocksOfTree が決める(2.0 の木と同じ1か所)。
      const tree = [];
      const seen = new Set();
      // ブロックの色(format.block_color)は、ブロックの色 color にする(Issue #162)。文中の一部の色(印 h)は文中の色のまま。
      const blockColorOf = (value) => {
        const color = fmt.normalizeBlockColor(String(value.format?.block_color || ""));
        // Notion は文字の色か背景の色のどちらか1つ。エディタの中は2つの欄(color・bgColor)に分けて持つ。
        const names = fmt.blockColorNames({ color });
        return { ...(names.text ? { color: names.text } : {}), ...(names.background ? { bgColor: names.background } : {}) };
      };
      const node = (block) => ({ block, children: [] });
      const textBlock = (type, value, siblings, extra = {}) => {
        const fields = inlineBlockFields(notionRichTextHtml(value.properties?.title));
        const made = node({ id: newId(), type, ...fields, ...blockColorOf(value), ...extra });
        siblings.push(made);
        return made;
      };
      const visit = (key, siblings) => {
        const value = records.get(key);
        if (!value || value.alive === false || seen.has(key)) return;
        seen.add(key);
        const children = Array.isArray(value.content) ? value.content : [];
        const visitChildren = (into) => children.forEach((child) => visit(child, into));
        const title = value.properties?.title;
        const level = { header: 1, sub_header: 2, sub_sub_header: 3 }[value.type];
        let self = null;
        switch (value.type) {
          case "text":
            self = textBlock("paragraph", value, siblings);
            break;
          case "header":
          case "sub_header":
          case "sub_sub_header":
            self = textBlock((value.format?.toggleable ? "toggleHeading" : "heading") + level, value, siblings, value.format?.toggleable ? { open: true } : {});
            break;
          case "bulleted_list":
            self = textBlock("bullet", value, siblings);
            break;
          case "numbered_list":
            self = textBlock("numbered", value, siblings);
            break;
          case "to_do":
            self = textBlock("todo", value, siblings, { checked: notionPlainText(value.properties?.checked) === "Yes" });
            break;
          case "quote":
            self = textBlock("quote", value, siblings);
            break;
          case "toggle":
            self = textBlock("toggle", value, siblings, { open: true });
            break;
          case "callout": {
            // 呼び出し(Issue #161)の文は、題名(古い形)があればそれ。無ければ、先頭から続く段落の子を改行でつないで文にする。残りの子は呼び出しの下に1段深く置く(Monolio の呼び出しは1つの文を持つ囲みで、子は囲みの外に字下げで並ぶ)。
            const pageIcon = value.format?.page_icon;
            const callout = textBlock("callout", value, siblings, fmt.isCalloutIcon(pageIcon) ? { icon: pageIcon } : {});
            visitChildren(callout.children);
            if (notionPlainText(title)) return;
            const kids = callout.children;
            let take = 0;
            // 段落の子だけをまとめる(色の付いた段落・子を持つ段落は、まとめると色・子の行き先が変わるので、そこで止める)。
            while (take < kids.length && kids[take].block.type === "paragraph" && !kids[take].block.color && !kids[take].block.bgColor && !kids[take].children.length) take += 1;
            if (take) {
              delete callout.block.html;
              Object.assign(callout.block, inlineBlockFields(kids.slice(0, take).map((kid) => kid.block.html || fmt.escapeHtml(kid.block.text)).join("<br>")));
              kids.splice(0, take);
            }
            return;
          }
          case "divider":
            siblings.push(node({ id: newId(), type: "divider", text: "" }));
            return;
          case "code": {
            const language = fmt.codeLanguageId(notionPlainText(value.properties?.language));
            siblings.push(node({ id: newId(), type: "code", text: notionPlainText(title), ...(language ? { language } : {}) }));
            return;
          }
          case "equation":
            siblings.push(node({ id: newId(), type: "math", text: notionPlainText(title) }));
            return;
          case "table": {
            const rows = children.map((child) => records.get(child)).filter((row) => row?.type === "table_row");
            const order = Array.isArray(value.format?.table_block_column_order) && value.format.table_block_column_order.length
              ? value.format.table_block_column_order
              : [...new Set(rows.flatMap((row) => Object.keys(row.properties || {})))];
            if (!rows.length || !order.length) return;
            siblings.push(node({
              id: newId(),
              type: "table",
              text: "",
              tableHeader: Boolean(value.format?.table_block_column_header),
              rows: rows.map((row) => order.map((column) => ({ text: notionPlainText(row.properties?.[column]) }))),
            }));
            return;
          }
          case "table_of_contents":
            siblings.push(node({ id: newId(), type: "toc", text: "" }));
            return;
          case "column_list":
          case "column":
          case "transclusion_container":
            visitChildren(siblings);
            return;
          case "image":
            siblings.push(node({ id: newId(), type: "paragraph", text: "(画像は貼り付けられませんでした" + (notionPlainText(value.properties?.caption) ? ": " + notionPlainText(value.properties.caption) : "") + ")" }));
            return;
          case "bookmark":
          case "embed":
          case "video":
          case "audio":
          case "file":
          case "pdf": {
            const source = fmt.safeLinkHref(notionPlainText(value.properties?.source) || notionPlainText(value.properties?.link));
            const label = notionPlainText(title) || source || "(" + value.type + ")";
            siblings.push(node({ id: newId(), type: "paragraph", ...inlineBlockFields(source ? '<a href="' + fmt.escapeHtml(source) + '">' + fmt.escapeHtml(label) + "</a>" : fmt.escapeHtml(label)) }));
            return;
          }
          case "page":
            siblings.push(node({ id: newId(), type: "paragraph", text: notionPlainText(title) || "Untitled" }));
            return;
          default:
            if (notionPlainText(title)) self = textBlock("paragraph", value, siblings);
            else {
              visitChildren(siblings);
              return;
            }
        }
        visitChildren(self.children);
      };
      roots.forEach((key) => visit(key, tree));
      const out = fmt.flatBlocksOfTree(tree, (item) => item.block);
      return out.length ? out : null;
    }

    return { pastedInlineHtml, blocksFromPastedHtml, blocksFromNotionClipboard };
  }

  return { create, INLINE_CLIPBOARD_MARK, pastedCodeLanguage, notionPlainText };
})();
