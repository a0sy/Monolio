// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// 見張り (c): エディタと保存HTMLで、同じ部品の見た目(計算された値)が同じかを比べる手助け(Issue #268。HANDOVER §4.57)。
// #266 の拡大表示の道具・#272 の PDF を大きく開いた画面で、同じ形の測り方を2回書いていたのを1つにした。

export function partLook(page, { root, parts, props, box = "edges", blur = false, text = [] }) {
  return page.evaluate(({ rootSel, partMap, propList, boxMode, blurFirst, textParts }) => {
    const host = document.querySelector(rootSel);
    if (!host || host.hidden) return null;
    const focused = document.activeElement;
    if (blurFirst) focused?.blur?.();
    const frame = host.getBoundingClientRect();
    const look = {};
    for (const [key, sel] of Object.entries(partMap)) {
      const node = sel ? host.querySelector(sel) : host;
      if (!node) {
        look[key] = null;
        continue;
      }
      const style = getComputedStyle(node);
      const rect = node.getBoundingClientRect();
      const entry = Object.fromEntries(propList.map((name) => [name, style.getPropertyValue(name)]));
      if (boxMode === "edges") Object.assign(entry, { top: Math.round(rect.top - frame.top), right: Math.round(frame.right - rect.right) });
      else if (boxMode === "offset") Object.assign(entry, { left: Math.round(rect.left - frame.left), top: Math.round(rect.top - frame.top), h: Math.round(rect.height) });
      else Object.assign(entry, { left: Math.round(rect.left), top: Math.round(rect.top), w: Math.round(rect.width), h: Math.round(rect.height) });
      if (textParts.includes(key)) entry.text = node.textContent;
      look[key] = entry;
    }
    if (blurFirst) focused?.focus?.();
    return look;
  }, { rootSel: root, partMap: parts, propList: props, boxMode: box, blurFirst: blur, textParts: text });
}

export function sameLook(editor, saved) {
  const diff = [];
  if (!editor || !saved) return { same: false, diff: [editor ? "saved:missing" : "editor:missing"] };
  for (const key of new Set([...Object.keys(editor), ...Object.keys(saved)])) {
    const a = editor[key];
    const b = saved[key];
    if (!a || !b) {
      diff.push(key + ":missing");
      continue;
    }
    for (const name of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (a[name] !== b[name]) diff.push(key + "." + name + " " + JSON.stringify(a[name]) + "≠" + JSON.stringify(b[name]));
    }
  }
  return { same: diff.length === 0, diff };
}

// 上下の余白は比べない(行どうしの間隔は、エディタでは行の入れ物が持つ)。
export const BLOCK_LOOK_PROPS = ["display", "font-size", "font-weight", "line-height", "color", "background-color", "padding-top", "padding-right",
  "padding-bottom", "padding-left", "margin-left", "margin-right", "border-left-width", "border-left-style", "border-left-color", "border-top-width",
  "border-top-color", "border-radius", "min-height", "text-decoration-line", "box-shadow", "white-space"];
export function blockLook(page, { editor, id, needle, type, refNeedle = "LOOKREF" }) {
  return page.evaluate(({ editor, id, needle, type, refNeedle, props }) => {
    const scope = editor ? document.querySelector("#blocks") : document.querySelector("main");
    const textNode = (text, root = scope) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) if (node.nodeValue.includes(text) && !node.parentElement.closest(".toc")) return node;
      return null;
    };
    const leftOf = (node, text) => {
      const range = document.createRange();
      const at = node.nodeValue.indexOf(text);
      range.setStart(node, at);
      range.setEnd(node, at + 1);
      return range.getBoundingClientRect();
    };
    const ref = textNode(refNeedle);
    if (!ref) return null;
    const refRect = leftOf(ref, refNeedle);
    let element = null;
    if (editor) element = document.querySelector('#blocks .block[data-id="' + id + '"] > .block-body')?.firstElementChild || null;
    else if (needle) {
      element = textNode(needle)?.parentElement || null;
      while (element && element.parentElement && !element.parentElement.matches("main, section.doc-page, .doc-body, .block-target")) element = element.parentElement;
    } else {
      const selector = { divider: "hr", pagebreak: ".page-break", toc: "nav.toc", page: "p.page-link", math: ".doc-math", chart: ".doc-chart:not(.doc-mermaid):not(.doc-diagram)", mermaid: ".doc-mermaid", diagram: ".doc-diagram", "attachment(image)": "figure.image-attachment" }[type];
      element = selector ? scope.querySelector(selector) : null;
    }
    if (!element) return null;
    const look = {};
    const measure = (node, pseudo = null) => {
      const style = getComputedStyle(node, pseudo);
      const entry = Object.fromEntries(props.map((name) => [name, style.getPropertyValue(name)]));
      if (pseudo) {
        Object.assign(entry, { content: style.content, top: style.top, left: style.left, width: style.width, height: style.height, mask: style.maskImage || style.webkitMaskImage });
      } else {
        const rect = node.getBoundingClientRect();
        Object.assign(entry, { dx: Math.round((rect.left - refRect.left) * 2) / 2, w: Math.round(rect.width * 2) / 2, h: Math.round(rect.height * 2) / 2 });
      }
      return entry;
    };
    look.element = measure(element);
    const before = getComputedStyle(element, "::before").content;
    if (before && before !== "none") look.elementBefore = measure(element, "::before");
    const parts = { li: "li", summary: "summary", marker: ".numbered-marker", todoMark: ".todo-mark", icon: ".callout-icon", text: ".callout-text, .todo-text, .numbered-item > span:last-child, summary > *" };
    for (const [name, selector] of Object.entries(parts)) {
      const node = element.querySelector(selector);
      if (!node) continue;
      look[name] = measure(node);
      const pseudo = getComputedStyle(node, "::before").content;
      if (pseudo && pseudo !== "none" && !node.matches(".block-content[data-heading-number]")) look[name + "Before"] = measure(node, "::before");
    }
    if (needle) {
      const node = textNode(needle);
      const rect = leftOf(node, needle);
      look.text = { dx: Math.round((rect.left - refRect.left) * 2) / 2, dy: Math.round((rect.top - element.getBoundingClientRect().top) * 2) / 2 };
    }
    return look;
  }, { editor, id, needle, type, refNeedle, props: BLOCK_LOOK_PROPS });
}
