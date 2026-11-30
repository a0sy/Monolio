// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// 提案(HANDOVER §4.37)の文字の差分。形の理由は HANDOVER §4.51。
// sanitizeInlineHtml・MARK_SELECTOR は app.js の決まりに合わせるため、create で受け取る。
window.SuggestDiff = (() => {
  const fmt = window.SingleHtmlFormat;

  function suggestHunks(before, after) {
    const a = String(before ?? "");
    const b = String(after ?? "");
    if (a === b) return [];
    let prefix = 0;
    while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix += 1;
    let suffix = 0;
    while (suffix < a.length - prefix && suffix < b.length - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix += 1;
    const am = a.slice(prefix, a.length - suffix);
    const bm = b.slice(prefix, b.length - suffix);
    const raw = [];
    if (!am.length || !bm.length || am.length * bm.length > 1500000) {
      raw.push({ start: prefix, end: prefix + am.length, insert: bm });
    } else {
      const n = am.length;
      const m = bm.length;
      const width = m + 1;
      const table = new Uint16Array((n + 1) * width);
      for (let i = n - 1; i >= 0; i -= 1) {
        for (let j = m - 1; j >= 0; j -= 1) {
          table[i * width + j] = am[i] === bm[j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
        }
      }
      let i = 0;
      let j = 0;
      let current = null;
      const flush = () => {
        if (current) raw.push(current);
        current = null;
      };
      while (i < n || j < m) {
        if (i < n && j < m && am[i] === bm[j]) {
          flush();
          i += 1;
          j += 1;
        } else if (j < m && (i >= n || table[i * width + j + 1] >= table[(i + 1) * width + j])) {
          current = current || { start: prefix + i, end: prefix + i, insert: "" };
          current.insert += bm[j];
          j += 1;
        } else {
          current = current || { start: prefix + i, end: prefix + i, insert: "" };
          current.end = prefix + i + 1;
          i += 1;
        }
      }
      flush();
    }
    // 数・英字・単位の記号の途中では切らない(「25℃ → 23±2℃」が「5 → 3±2」に割れないように)。前後の同じ文字を固まりへ含める。
    const wordChar = (ch) => /[0-9A-Za-z_.±%℃°]/.test(ch || "");
    raw.forEach((hunk, index) => {
      const floor = index ? raw[index - 1].end : 0;
      const ceil = index + 1 < raw.length ? raw[index + 1].start : a.length;
      let start = hunk.start;
      let end = hunk.end;
      while (start > floor && wordChar(a[start - 1]) && (wordChar(a[start]) || wordChar(hunk.insert[0]))) start -= 1;
      while (end < ceil && wordChar(a[end]) && (wordChar(a[end - 1]) || wordChar(hunk.insert[hunk.insert.length - 1]))) end += 1;
      hunk.insert = a.slice(start, hunk.start) + hunk.insert + a.slice(hunk.end, end);
      hunk.start = start;
      hunk.end = end;
    });
    const merged = [];
    raw.forEach((hunk) => {
      const last = merged[merged.length - 1];
      const gap = last ? a.slice(last.end, hunk.start) : null;
      if (last && gap.length <= 4 && !/[。、.,!?！？\n]/.test(gap)) {
        last.insert += gap + hunk.insert;
        last.end = hunk.end;
      } else merged.push({ ...hunk });
    });
    return merged;
  }

  function applySuggestHunks(before, hunks, take) {
    let out = "";
    let cursor = 0;
    hunks.forEach((hunk, index) => {
      out += before.slice(cursor, hunk.start) + (take(index) ? hunk.insert : before.slice(hunk.start, hunk.end));
      cursor = hunk.end;
    });
    return out + before.slice(cursor);
  }

  function create({ sanitizeInlineHtml, MARK_SELECTOR }) {
    // 参照の印・コード・数式・改行は1つの塊で、途中にかかる差分は当てない(null)。当てた結果が expected と合わないときも null(呼ぶ側に採用させない)。
    function applyHunksToInlineHtml(html, text, edits, expected) {
      const template = document.createElement("template");
      template.innerHTML = sanitizeInlineHtml(html);
      const host = template.content;
      const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.nodeValue.includes("\u200b")) node.nodeValue = node.nodeValue.replaceAll("\u200b", "");
      }
      const atomic = (node) => node.nodeName === "BR" || (node.nodeName === "CODE" && node.classList.contains("inline-code"))
        || node.matches(".inline-math, " + MARK_SELECTOR);
      const atomText = (node) => (node.nodeName === "BR" ? "\n" : node.nodeName === "CODE" ? "`" + fmt.inlineCodeSource(node) + "`"
        : node.classList.contains("inline-math") ? "$$" + fmt.inlineMathSource(node) + "$$" : node.textContent || "");
      const segments = () => {
        const list = [];
        let pos = 0;
        const walk = (parent) => parent.childNodes.forEach((child) => {
          if (child.nodeType === Node.TEXT_NODE) {
            list.push({ node: child, start: pos, end: pos + child.nodeValue.length, text: true });
            pos += child.nodeValue.length;
          } else if (child.nodeType === Node.ELEMENT_NODE && atomic(child)) {
            const length = atomText(child).length;
            list.push({ node: child, start: pos, end: pos + length, text: false });
            pos += length;
          } else if (child.nodeType === Node.ELEMENT_NODE) walk(child);
        });
        walk(host);
        return list;
      };
      const textOf = (list) => list.map((seg) => (seg.text ? seg.node.nodeValue : atomText(seg.node))).join("");
      const matches = (value, target) => value === target || value === target + "\n";
      if (!matches(textOf(segments()), text)) return null;
      for (const edit of [...edits].sort((a, b) => b.start - a.start)) {
        const list = segments();
        const cuts = (seg, at) => at > seg.start && at < seg.end;
        if (list.some((seg) => !seg.text && (cuts(seg, edit.start) || cuts(seg, edit.end)))) return null;
        list.forEach((seg) => {
          const from = Math.max(edit.start, seg.start);
          const to = Math.min(edit.end, seg.end);
          if (to <= from) return;
          if (seg.text) seg.node.nodeValue = seg.node.nodeValue.slice(0, from - seg.start) + seg.node.nodeValue.slice(to - seg.start);
          else seg.node.remove();
        });
        if (!edit.insert) continue;
        const fragment = document.createDocumentFragment();
        edit.insert.split("\n").forEach((piece, index) => {
          if (index) fragment.append(document.createElement("br"));
          if (piece) fragment.append(document.createTextNode(piece));
        });
        const at = list.find((seg) => seg.text && seg.start <= edit.start && edit.start <= seg.end);
        if (at) {
          const tail = at.node.splitText(edit.start - at.start);
          tail.parentNode.insertBefore(fragment, tail);
        } else {
          const next = list.find((seg) => seg.start >= edit.start && seg.node.parentNode);
          if (next) next.node.parentNode.insertBefore(fragment, next.node);
          else host.append(fragment);
        }
      }
      if (!matches(textOf(segments()), expected)) return null;
      return sanitizeInlineHtml(template.innerHTML);
    }

    return { applyHunksToInlineHtml };
  }

  return { create, suggestHunks, applySuggestHunks };
})();
