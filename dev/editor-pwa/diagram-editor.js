// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// 作図の編集画面(画面いっぱい)。設計は docs/diagram-design.md。マウスの操作は、作図のコードを書き換えるだけ(DESIGN_PRINCIPLES P6)。
// 描くのは DocumentDiagram.renderSvg で、文書の中の絵と同じ関数(P28)。エディタだけで使い、保存HTMLには入れない。
window.DiagramEditor = (() => {
  "use strict";

  const D = () => window.DocumentDiagram;
  // 図形の道具の並び。アイコンで並べる(ユーザー指摘「文字だと直感的に選びにくい」)。名前はマウスを載せたときの説明に出す。
  const TOOLS = [
    { tool: "select", icon: "pointer", label: "選ぶ(V)" },
    { tool: "rect", icon: "shape-rect", label: "四角" },
    { tool: "rounded", icon: "shape-rounded", label: "角丸の四角" },
    { tool: "ellipse", icon: "shape-ellipse", label: "楕円" },
    { tool: "diamond", icon: "shape-diamond", label: "ひし形" },
    { tool: "triangle", icon: "shape-triangle", label: "三角" },
    { tool: "hexagon", icon: "shape-hexagon", label: "六角形" },
    { tool: "parallelogram", icon: "shape-parallelogram", label: "平行四辺形(データ)" },
    { tool: "trapezoid", icon: "shape-trapezoid", label: "台形" },
    { tool: "cylinder", icon: "shape-cylinder", label: "円柱" },
    { tool: "person", icon: "shape-person", label: "人" },
    { tool: "frame", icon: "shape-frame", label: "囲み(題名つきの枠)" },
    { tool: "terminator", icon: "shape-terminator", label: "端子(開始・終了)" },
    { tool: "predefined", icon: "shape-predefined", label: "定義済み処理" },
    { tool: "document", icon: "shape-document", label: "書類" },
    { tool: "documents", icon: "shape-documents", label: "複数の書類" },
    { tool: "manual-input", icon: "shape-manual-input", label: "手操作入力" },
    { tool: "manual-op", icon: "shape-manual-op", label: "手作業" },
    { tool: "loop-start", icon: "shape-loop-start", label: "ループの始め" },
    { tool: "loop-end", icon: "shape-loop-end", label: "ループの終わり" },
    { tool: "delay", icon: "shape-delay", label: "待ち" },
    { tool: "display", icon: "shape-display", label: "表示" },
    { tool: "stored-data", icon: "shape-stored-data", label: "記憶データ" },
    { tool: "internal-storage", icon: "shape-internal-storage", label: "内部記憶" },
    { tool: "off-page", icon: "shape-off-page", label: "他ページ結合子" },
    { tool: "merge", icon: "shape-merge", label: "併合" },
    { tool: "card", icon: "shape-card", label: "カード" },
    { tool: "text", icon: "shape-text", label: "文字(T)" },
    { tool: "arrow", icon: "shape-arrow", label: "矢印(A)" },
    { tool: "line", icon: "shape-line", label: "線(L)" },
  ];
  const SWATCHES = ["none", "#FFFFFF", "gray", "blue", "teal", "green", "amber", "red", "purple", "coral", "pink"];
  const STROKES = ["none", "#444441", "gray", "blue", "teal", "green", "amber", "red", "purple", "coral", "pink"];
  const ROUTE_LABELS = { straight: "直線", ortho: "カギ線", "elbow-h": "1回曲がる(横から)", "elbow-v": "1回曲がる(縦から)", curve: "曲線" };
  const MARKER_LABELS = { none: "なし", arrow: "矢印", open: "開いた矢印", triangle: "白抜きの三角", dot: "丸", circle: "白抜きの丸", diamond: "ひし形", "diamond-open": "白抜きのひし形", box: "四角", bar: "横棒" };
  const DASH_LABELS = { none: "実線", "6 4": "破線", "2 3": "点線" };
  // 吸い付く距離(画面の px)。拡大しても指の感覚が変わらないよう、画面の上の距離で決める。
  const SNAP_PX = 7;
  const HANDLE_PX = 8;

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? "" : value);
    }
    node.append(...children);
    return node;
  }
  const svgEl = (tag, attrs = {}) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    return node;
  };

  function openEditor(options) {
    const iconSvg = options.iconSvg || (() => "");
    const initialCode = String(options.code || "");
    let { model } = D().parseRaw(initialCode);
    model.canvas = model.canvas || {};
    const history = [D().serialize(model)];
    let historyIndex = 0;
    let dirty = false;
    let tool = "select";
    let selection = new Set();
    let view = null;
    let drag = null;
    let codeMode = false;
    let editingText = null;
    let clipboard = null;
    let altHeld = false;

    // ---- 画面の部品 ----
    const toolbar = el("div", { class: "dge-tools", role: "toolbar", "aria-label": "図形" });
    const toolButtons = new Map();
    for (const item of TOOLS) {
      const button = el("button", { type: "button", class: "dge-tool", title: item.label, "aria-label": item.label, "data-tool": item.tool, onclick: () => setTool(item.tool) });
      button.innerHTML = iconSvg(item.icon);
      toolButtons.set(item.tool, button);
      toolbar.append(button);
    }
    const stage = el("div", { class: "dge-stage" });
    const svgHost = el("div", { class: "dge-canvas" });
    const codeArea = el("textarea", { class: "dge-code", spellcheck: "false", "aria-label": "作図のコード", hidden: true });
    const codeProblems = el("div", { class: "dge-code-problems", hidden: true });
    stage.append(svgHost, codeArea, codeProblems);
    const pane = el("div", { class: "dge-pane", "aria-label": "設定" });
    const status = el("span", { class: "dge-status" });
    const button = (label, onclick, title, icon) => {
      const b = el("button", { type: "button", class: "dge-button", title: title || label, onclick });
      if (icon) b.innerHTML = iconSvg(icon);
      else b.textContent = label;
      return b;
    };
    const undoButton = button("↶ 戻す", () => undo(), "戻す(Ctrl+Z)");
    const redoButton = button("↷ やり直す", () => redo(), "やり直す(Ctrl+Y)");
    const gridButton = button("格子", () => { model.canvas.grid = model.canvas.grid === 1 ? undefined : 1; commit(); }, "格子への吸い付き(Alt を押している間は切れる)");
    const codeButton = button("</> コード", () => setCodeMode(!codeMode), "コードで見る・直す");
    const fitButton = button("全体", () => { fitView(); paint(); }, "全体を見る");
    const closeButton = button("閉じる", () => close(), "閉じる(Esc)");
    closeButton.classList.add("dge-close");
    const top = el("div", { class: "dge-top" }, [
      el("span", { class: "dge-title", text: options.title || "作図" }), status,
      el("span", { class: "dge-spacer" }), undoButton, redoButton, gridButton, fitButton, codeButton, closeButton,
    ]);
    const overlay = el("div", { class: "dge", role: "dialog", "aria-modal": "true", "aria-label": "作図の編集", tabindex: "-1" }, [
      top, el("div", { class: "dge-body" }, [toolbar, stage, pane]),
    ]);
    document.body.append(overlay);

    // ---- 描く ----
    function boxesById() {
      const map = new Map();
      for (const item of model.items) if (item.kind === "box") map.set(item.id, D().resolvedBox(item, model.styles));
      return map;
    }

    function layout() {
      return D().layoutLines(model);
    }

    function fitView() {
      const rect = svgHost.getBoundingClientRect();
      const { boxes, lines } = layout();
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const b of boxes.values()) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
      for (const l of lines) (l.points || []).forEach((p) => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); });
      if (x0 === Infinity) { x0 = 0; y0 = 0; x1 = 400; y1 = 300; }
      const pad = 60;
      const w = Math.max(1, rect.width), h = Math.max(1, rect.height);
      const scale = Math.min(1.5, w / (x1 - x0 + pad * 2), h / (y1 - y0 + pad * 2));
      view = { scale, x: (x0 + x1) / 2 - w / scale / 2, y: (y0 + y1) / 2 - h / scale / 2 };
    }

    let svg = null;
    function paint() {
      if (codeMode) return;
      const rect = svgHost.getBoundingClientRect();
      if (!view) fitView();
      // 書き戻すコードを読み直して描く(色などの値は読むときに確かめる。開いた文書のコードは何でも入り得る)。
      const { svg: text } = D().renderSvg(D().serialize(model), { id: "editor" });
      svgHost.innerHTML = text;
      svg = svgHost.querySelector("svg");
      svg.removeAttribute("width");
      svg.removeAttribute("height");
      svg.setAttribute("viewBox", [view.x, view.y, rect.width / view.scale, rect.height / view.scale].join(" "));
      svg.classList.add("dge-svg");
      // 格子は描いた絵の後ろに置く(コードの絵には入れない)。
      const grid = gridSize();
      if (grid > 1 && view.scale * grid >= 6) {
        const id = "dge-grid";
        const defs = svg.querySelector("defs") || svg.insertBefore(svgEl("defs"), svg.firstChild);
        const pattern = svgEl("pattern", { id, width: grid, height: grid, patternUnits: "userSpaceOnUse" });
        pattern.append(svgEl("circle", { cx: 0, cy: 0, r: 0.9 / view.scale, class: "dge-grid-dot" }));
        defs.append(pattern);
        svg.insertBefore(svgEl("rect", { x: view.x, y: view.y, width: rect.width / view.scale, height: rect.height / view.scale, fill: "url(#" + id + ")" }), defs.nextSibling);
      }
      // 線は細くて押しにくいので、太い見えない線を重ねて当たりを広げる。
      svg.querySelectorAll("g[data-diagram-line] > path:first-child").forEach((path) => {
        const hit = svgEl("path", { d: path.getAttribute("d"), class: "dge-line-hit" });
        hit.style.strokeWidth = String(12 / view.scale);
        path.parentNode.append(hit);
      });
      paintOverlay();
      paintState();
    }

    function paintOverlay(guides = []) {
      if (!svg) return;
      svg.querySelector(".dge-overlay")?.remove();
      const g = svgEl("g", { class: "dge-overlay" });
      const px = 1 / view.scale;
      const { boxes, lines } = layout();
      for (const id of selection) {
        const b = boxes.get(id);
        if (b) {
          g.append(svgEl("rect", { x: b.x - 3 * px, y: b.y - 3 * px, width: b.w + 6 * px, height: b.h + 6 * px, class: "dge-sel", "stroke-width": px }));
          if (selection.size === 1) {
            for (const [hx, hy, name] of handlesOf(b)) {
              g.append(svgEl("rect", { x: hx - HANDLE_PX * px / 2, y: hy - HANDLE_PX * px / 2, width: HANDLE_PX * px, height: HANDLE_PX * px, class: "dge-handle", "data-handle": name, "stroke-width": px }));
            }
          }
        }
        const line = lines.find((l) => l.id === id);
        if (line?.points) {
          const pts = line.points;
          g.append(svgEl("polyline", { points: pts.map((p) => p.x + "," + p.y).join(" "), class: "dge-sel-line", "stroke-width": 2 * px }));
          g.append(svgEl("circle", { cx: pts[0].x, cy: pts[0].y, r: 5 * px, class: "dge-end", "data-end": "from", "stroke-width": px }));
          g.append(svgEl("circle", { cx: pts[pts.length - 1].x, cy: pts[pts.length - 1].y, r: 5 * px, class: "dge-end", "data-end": "to", "stroke-width": px }));
          if (line.via) {
            line.via.forEach((p, i) => g.append(svgEl("rect", { x: p.x - 4 * px, y: p.y - 4 * px, width: 8 * px, height: 8 * px, class: "dge-handle", "data-via": i, "stroke-width": px })));
          }
        }
      }
      // つなぐ点: 線を引く道具のときと、選んだ図形の辺の真ん中に出す。そこから引けば矢印になる。
      const hoverIds = new Set(selection);
      if (drag?.hoverBox) hoverIds.add(drag.hoverBox);
      if (hoverBox) hoverIds.add(hoverBox);
      for (const id of hoverIds) {
        const b = boxes.get(id);
        if (!b || b.shape === "text") continue;
        for (const side of D().SIDES) {
          const p = D().sidePoint(b, side);
          g.append(svgEl("circle", { cx: p.x, cy: p.y, r: 4 * px, class: "dge-port", "data-port": id + "." + side, "stroke-width": px }));
        }
      }
      for (const guide of guides) g.append(svgEl("line", { ...guide, class: "dge-guide", "stroke-width": px }));
      if (drag?.marquee) {
        const m = drag.marquee;
        g.append(svgEl("rect", { x: Math.min(m.x0, m.x1), y: Math.min(m.y0, m.y1), width: Math.abs(m.x1 - m.x0), height: Math.abs(m.y1 - m.y0), class: "dge-marquee", "stroke-width": px }));
      }
      if (drag?.preview) {
        const p = drag.preview;
        g.append(svgEl("line", { x1: p.x0, y1: p.y0, x2: p.x1, y2: p.y1, class: "dge-guide", "stroke-width": 1.5 * px }));
      }
      if (drag?.snapTarget) {
        const t = drag.snapTarget;
        g.append(svgEl("circle", { cx: t.x, cy: t.y, r: 6 * px, class: "dge-snap", "stroke-width": 2 * px }));
      }
      svg.append(g);
    }

    function handlesOf(b) {
      const { x, y, w, h } = b;
      return [[x, y, "nw"], [x + w / 2, y, "n"], [x + w, y, "ne"], [x + w, y + h / 2, "e"], [x + w, y + h, "se"], [x + w / 2, y + h, "s"], [x, y + h, "sw"], [x, y + h / 2, "w"]];
    }

    function paintState() {
      undoButton.disabled = historyIndex === 0;
      redoButton.disabled = historyIndex >= history.length - 1;
      gridButton.classList.toggle("is-on", gridSize() > 1);
      for (const [name, b] of toolButtons) b.classList.toggle("is-on", name === tool);
      const { problems } = D().parse(D().serialize(model));
      status.textContent = problems.length ? "エラー " + problems.length : "";
      paintPane();
    }

    // ---- 座標 ----
    function toModel(event) {
      const rect = svgHost.getBoundingClientRect();
      return { x: view.x + (event.clientX - rect.left) / view.scale, y: view.y + (event.clientY - rect.top) / view.scale };
    }
    const gridSize = () => model.canvas.grid ?? 10;
    const snapGrid = (v) => {
      const g = gridSize();
      return altHeld || g <= 1 ? Math.round(v) : Math.round(v / g) * g;
    };

    // ---- 変更と履歴 ----
    function commit() {
      const code = D().serialize(model);
      if (code === history[historyIndex]) { paint(); return; }
      history.splice(historyIndex + 1);
      history.push(code);
      historyIndex = history.length - 1;
      dirty = true;
      paint();
    }

    function restore(code) {
      const ids = [...selection];
      model = D().parseRaw(code).model;
      model.canvas = model.canvas || {};
      const known = new Set(model.items.map((item) => item.id));
      selection = new Set(ids.filter((id) => known.has(id)));
      dirty = true;
      paint();
    }
    function undo() { if (historyIndex > 0) restore(history[--historyIndex]); }
    function redo() { if (historyIndex < history.length - 1) restore(history[++historyIndex]); }

    let serial = 0;
    function freshId(prefix) {
      const used = new Set(model.items.map((item) => item.id));
      let id;
      do id = prefix + ++serial; while (used.has(id));
      return id;
    }
    const itemById = (id) => model.items.find((item) => item.id === id);

    // ---- 道具 ----
    function setTool(name) {
      tool = name;
      overlay.classList.toggle("is-drawing", name !== "select");
      paintState();
    }

    function setCodeMode(on) {
      if (!on && codeMode) applyCode();
      codeMode = on;
      codeArea.hidden = !on;
      codeProblems.hidden = !on;
      svgHost.hidden = on;
      codeButton.classList.toggle("is-on", on);
      if (on) {
        codeArea.value = D().serialize(model);
        paintCodeProblems();
        codeArea.focus();
      } else paint();
    }

    function applyCode() {
      const { model: next } = D().parseRaw(codeArea.value);
      model = next;
      model.canvas = model.canvas || {};
      selection.clear();
      // 書いたコードの形(注釈・並び)は、この画面では保てない。コードの形を残したいときは文書の中のコード欄で直す。
      commit();
    }

    function paintCodeProblems() {
      const { problems } = D().parse(codeArea.value);
      codeProblems.textContent = problems.map((p) => p.line + " 行目: " + p.message).join("\n");
    }
    codeArea.addEventListener("input", paintCodeProblems);

    // ---- 吸い付き ----
    // つなぐ先: 図形の辺の近くなら、その辺の上の割合で(4分の1ごとに吸い付く)。図形の中なら図形そのもの(辺は自動)。
    function connectTarget(point, exclude) {
      const boxes = boxesById();
      const tol = SNAP_PX / view.scale;
      let best = null;
      for (const b of [...boxes.values()].reverse()) {
        if (b.id === exclude || b.shape === "text") continue;
        const inside = point.x >= b.x - tol && point.x <= b.x + b.w + tol && point.y >= b.y - tol && point.y <= b.y + b.h + tol;
        if (!inside) continue;
        const sides = { top: Math.abs(point.y - b.y), bottom: Math.abs(point.y - (b.y + b.h)), left: Math.abs(point.x - b.x), right: Math.abs(point.x - (b.x + b.w)) };
        const [side, d] = Object.entries(sides).sort((p, q) => p[1] - q[1])[0];
        if (d <= tol * 1.5) {
          let at = side === "top" || side === "bottom" ? (point.x - b.x) / b.w : (point.y - b.y) / b.h;
          at = Math.min(1, Math.max(0, at));
          if (!altHeld) at = Math.round(at * 4) / 4;
          const p = D().sidePoint(b, side, at);
          best = { end: at === 0.5 ? { id: b.id, side } : { id: b.id, side, at: Math.round(at * 1000) / 1000 }, x: p.x, y: p.y };
        } else {
          const c = D().center(b);
          best = { end: { id: b.id }, x: c.x, y: c.y };
        }
        break;
      }
      if (altHeld) return best && best.end.side ? best : null;
      return best;
    }

    // 動かす図形の端・真ん中を、ほかの図形の端・真ん中にそろえる(ガイドの線を出す)。合わなければ格子へ。
    function alignMove(moving, dx, dy) {
      const boxes = boxesById();
      const tol = SNAP_PX / view.scale;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const id of moving) {
        const b = drag.start.get(id);
        if (!b) continue;
        x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
      }
      if (x0 === Infinity) return { dx, dy, guides: [] };
      const xs = [x0 + dx, (x0 + x1) / 2 + dx, x1 + dx];
      const ys = [y0 + dy, (y0 + y1) / 2 + dy, y1 + dy];
      const guides = [];
      let fx = null, fy = null;
      if (!altHeld) {
        for (const b of boxes.values()) {
          if (moving.has(b.id)) continue;
          const bx = [b.x, b.x + b.w / 2, b.x + b.w], by = [b.y, b.y + b.h / 2, b.y + b.h];
          for (const a of xs) for (const t of bx) if (Math.abs(a - t) <= tol && (fx === null || Math.abs(a - t) < Math.abs(fx.d))) fx = { d: t - a, t, b };
          for (const a of ys) for (const t of by) if (Math.abs(a - t) <= tol && (fy === null || Math.abs(a - t) < Math.abs(fy.d))) fy = { d: t - a, t, b };
        }
      }
      let ndx = dx, ndy = dy;
      if (fx) {
        ndx = dx + fx.d;
        guides.push({ x1: fx.t, x2: fx.t, y1: Math.min(y0 + ndy, fx.b.y) - 10, y2: Math.max(y1 + ndy, fx.b.y + fx.b.h) + 10 });
      } else ndx = snapGrid(x0 + dx) - x0;
      if (fy) {
        ndy = dy + fy.d;
        guides.push({ y1: fy.t, y2: fy.t, x1: Math.min(x0 + ndx, fy.b.x) - 10, x2: Math.max(x1 + ndx, fy.b.x + fy.b.w) + 10 });
      } else ndy = snapGrid(y0 + dy) - y0;
      return { dx: ndx, dy: ndy, guides };
    }

    // ---- マウス ----
    let hoverBox = null;
    function targetOf(event) {
      const node = event.target;
      if (!(node instanceof Element)) return {};
      const handle = node.getAttribute("data-handle");
      if (handle) return { handle };
      const end = node.getAttribute("data-end");
      if (end) return { end };
      const via = node.getAttribute("data-via");
      if (via !== null) return { via: Number(via) };
      const port = node.getAttribute("data-port");
      if (port) return { port };
      const line = node.closest("[data-diagram-line]");
      if (line) return { line: line.getAttribute("data-diagram-line") };
      const box = node.closest("[data-diagram-id]");
      if (box) return { box: box.getAttribute("data-diagram-id") };
      return {};
    }

    svgHost.addEventListener("pointerdown", (event) => {
      if (event.button === 1 || (event.button === 0 && spaceHeld)) {
        drag = { kind: "pan", sx: event.clientX, sy: event.clientY, vx: view.x, vy: view.y };
        svgHost.setPointerCapture(event.pointerId);
        return;
      }
      if (event.button !== 0) return;
      finishTextEdit();
      overlay.focus({ preventScroll: true });
      altHeld = event.altKey;
      const p = toModel(event);
      const hit = targetOf(event);
      svgHost.setPointerCapture(event.pointerId);
      if (tool === "arrow" || tool === "line" || hit.port) {
        const from = hit.port ? portEnd(hit.port) : connectTarget(p) || { end: { point: { x: snapGrid(p.x), y: snapGrid(p.y) } }, x: snapGrid(p.x), y: snapGrid(p.y) };
        drag = { kind: "newline", from, arrow: tool !== "line", preview: { x0: from.x, y0: from.y, x1: from.x, y1: from.y } };
        return;
      }
      if (tool !== "select") {
        drag = { kind: "newbox", x0: snapGrid(p.x), y0: snapGrid(p.y), shape: tool };
        return;
      }
      if (hit.handle) {
        const id = [...selection][0];
        const b = boxesById().get(id);
        drag = { kind: "resize", id, handle: hit.handle, b: { ...b }, p };
        return;
      }
      if (hit.end) {
        const id = [...selection][0];
        drag = { kind: "end", id, end: hit.end };
        return;
      }
      if (hit.via !== undefined) {
        drag = { kind: "via", id: [...selection][0], index: hit.via };
        return;
      }
      if (hit.line) {
        if (event.shiftKey) toggle(hit.line);
        else if (!selection.has(hit.line)) selection = new Set([hit.line]);
        const { lines } = layout();
        const line = lines.find((l) => l.id === hit.line);
        drag = { kind: "segment", id: hit.line, p, segment: nearestSegment(line?.points || [], p), shift: [...(itemById(hit.line)?.shift || [0])] };
        paint();
        return;
      }
      if (hit.box) {
        if (event.shiftKey) toggle(hit.box);
        else if (!selection.has(hit.box)) selection = new Set([hit.box]);
        const boxes = boxesById();
        const start = new Map();
        for (const id of selection) if (boxes.get(id)) start.set(id, { ...boxes.get(id) });
        const points = new Map();
        for (const id of selection) {
          const item = itemById(id);
          if (item?.kind === "line") points.set(id, { from: item.from.point ? { ...item.from.point } : null, to: item.to.point ? { ...item.to.point } : null, via: item.via?.map((v) => ({ ...v })) });
        }
        drag = { kind: "move", p, start, points, moved: false };
        paint();
        return;
      }
      if (!event.shiftKey) selection.clear();
      drag = { kind: "marquee", marquee: { x0: p.x, y0: p.y, x1: p.x, y1: p.y }, base: new Set(selection) };
      paint();
    });

    function portEnd(port) {
      const [id, side] = port.split(".");
      const b = boxesById().get(id);
      const p = D().sidePoint(b, side);
      return { end: { id, side }, x: p.x, y: p.y };
    }

    function toggle(id) {
      if (selection.has(id)) selection.delete(id);
      else selection.add(id);
    }

    function nearestSegment(points, p) {
      let best = 1, bestD = Infinity;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len2));
        const d = Math.hypot(p.x - (a.x + t * (b.x - a.x)), p.y - (a.y + t * (b.y - a.y)));
        if (d < bestD) { bestD = d; best = i; }
      }
      const a = points[best - 1], b = points[best];
      return { index: best, vertical: a && b ? Math.abs(a.x - b.x) < Math.abs(a.y - b.y) : true, count: points.length - 1 };
    }

    svgHost.addEventListener("pointermove", (event) => {
      altHeld = event.altKey;
      if (!drag) {
        const hit = targetOf(event);
        const next = hit.box && (tool === "select" || tool === "arrow" || tool === "line") ? hit.box : null;
        if (next !== hoverBox) {
          hoverBox = next;
          paintOverlay();
        }
        return;
      }
      const p = toModel(event);
      if (drag.kind === "pan") {
        view.x = drag.vx - (event.clientX - drag.sx) / view.scale;
        view.y = drag.vy - (event.clientY - drag.sy) / view.scale;
        paint();
        return;
      }
      if (drag.kind === "move") {
        const raw = { x: p.x - drag.p.x, y: p.y - drag.p.y };
        if (!drag.moved && Math.hypot(raw.x, raw.y) * view.scale < 3) return;
        drag.moved = true;
        const moving = new Set(drag.start.keys());
        const { dx, dy, guides } = drag.start.size ? alignMove(moving, raw.x, raw.y) : { dx: snapGrid(raw.x), dy: snapGrid(raw.y), guides: [] };
        for (const [id, b] of drag.start) {
          const item = itemById(id);
          item.x = Math.round(b.x + dx);
          item.y = Math.round(b.y + dy);
        }
        for (const [id, start] of drag.points) {
          const item = itemById(id);
          if (start.from) item.from = { point: { x: start.from.x + dx, y: start.from.y + dy } };
          if (start.to) item.to = { point: { x: start.to.x + dx, y: start.to.y + dy } };
          if (start.via) item.via = start.via.map((v) => ({ x: v.x + dx, y: v.y + dy }));
        }
        paint();
        paintOverlay(guides);
        return;
      }
      if (drag.kind === "resize") {
        const item = itemById(drag.id);
        let { x, y, w, h } = drag.b;
        const px = snapGrid(p.x), py = snapGrid(p.y);
        if (drag.handle.includes("e")) w = Math.max(4, px - x);
        if (drag.handle.includes("s")) h = Math.max(4, py - y);
        if (drag.handle.includes("w")) { w = Math.max(4, x + w - px); x = x + drag.b.w - w; }
        if (drag.handle.includes("n")) { h = Math.max(4, y + h - py); y = y + drag.b.h - h; }
        if (event.shiftKey && drag.b.w && drag.b.h) {
          const ratio = drag.b.w / drag.b.h;
          if (w / h > ratio) w = h * ratio; else h = w / ratio;
          if (drag.handle.includes("w")) x = drag.b.x + drag.b.w - w;
          if (drag.handle.includes("n")) y = drag.b.y + drag.b.h - h;
        }
        Object.assign(item, { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
        paint();
        return;
      }
      if (drag.kind === "segment") {
        const item = itemById(drag.id);
        if (!item || item.via || drag.segment.count < 3) return;
        const delta = drag.segment.vertical ? p.x - drag.p.x : p.y - drag.p.y;
        const shift = [...drag.shift];
        shift[0] = altHeld ? Math.round((shift[0] || 0) + delta) : snapGrid((shift[0] || 0) + delta);
        item.shift = shift[0] ? shift : undefined;
        paint();
        return;
      }
      if (drag.kind === "via") {
        const item = itemById(drag.id);
        item.via[drag.index] = { x: snapGrid(p.x), y: snapGrid(p.y) };
        paint();
        return;
      }
      if (drag.kind === "end") {
        const item = itemById(drag.id);
        const target = connectTarget(p);
        drag.snapTarget = target;
        item[drag.end] = target ? target.end : { point: { x: snapGrid(p.x), y: snapGrid(p.y) } };
        paint();
        return;
      }
      if (drag.kind === "newline") {
        const target = connectTarget(p, drag.from.end.id);
        drag.snapTarget = target;
        drag.hoverBox = target?.end.id || null;
        drag.preview.x1 = target ? target.x : snapGrid(p.x);
        drag.preview.y1 = target ? target.y : snapGrid(p.y);
        paintOverlay();
        return;
      }
      if (drag.kind === "newbox") {
        drag.x1 = snapGrid(p.x);
        drag.y1 = snapGrid(p.y);
        drag.marquee = { x0: drag.x0, y0: drag.y0, x1: drag.x1, y1: drag.y1 };
        paintOverlay();
        return;
      }
      if (drag.kind === "marquee") {
        drag.marquee.x1 = p.x;
        drag.marquee.y1 = p.y;
        const m = drag.marquee;
        const rx0 = Math.min(m.x0, m.x1), rx1 = Math.max(m.x0, m.x1), ry0 = Math.min(m.y0, m.y1), ry1 = Math.max(m.y0, m.y1);
        selection = new Set(drag.base);
        const { boxes, lines } = layout();
        for (const b of boxes.values()) if (b.x >= rx0 && b.y >= ry0 && b.x + b.w <= rx1 && b.y + b.h <= ry1) selection.add(b.id);
        for (const l of lines) if (l.points?.every((q) => q.x >= rx0 && q.x <= rx1 && q.y >= ry0 && q.y <= ry1)) selection.add(l.id);
        paintOverlay();
      }
    });

    svgHost.addEventListener("pointerup", (event) => {
      if (!drag) return;
      const p = toModel(event);
      const done = drag;
      drag = null;
      if (done.kind === "newbox") {
        const shape = done.shape;
        const def = shape === "text" ? { w: 80, h: 30 } : shape === "person" ? { w: 40, h: 70 } : shape === "frame" ? { w: 300, h: 200 } : { w: 120, h: 50 };
        const x1 = done.x1 ?? done.x0, y1 = done.y1 ?? done.y0;
        const big = Math.abs(x1 - done.x0) >= 8 && Math.abs(y1 - done.y0) >= 8;
        const item = {
          kind: "box", id: freshId(shape === "text" ? "t" : "s"), shape,
          x: big ? Math.min(done.x0, x1) : done.x0 - snapGrid(def.w / 2), y: big ? Math.min(done.y0, y1) : done.y0 - snapGrid(def.h / 2),
          w: big ? Math.abs(x1 - done.x0) : def.w, h: big ? Math.abs(y1 - done.y0) : def.h,
        };
        if (shape === "text") item.text = "文字";
        if (shape === "frame") item.text = "囲み";
        model.items.push(item);
        selection = new Set([item.id]);
        setTool("select");
        commit();
        if (shape === "text") startTextEdit(item.id);
        return;
      }
      if (done.kind === "newline") {
        const target = connectTarget(p, done.from.end.id);
        const to = target ? target.end : { point: { x: snapGrid(p.x), y: snapGrid(p.y) } };
        const fromPt = { x: done.from.x, y: done.from.y };
        const toPt = target ? { x: target.x, y: target.y } : to.point;
        if (Math.hypot(toPt.x - fromPt.x, toPt.y - fromPt.y) * view.scale < 6) { paint(); return; }
        const item = { kind: "line", id: freshId("l"), from: done.from.end, to, end: done.arrow ? "arrow" : "none" };
        if (!done.from.end.id && !to.id) item.route = "straight";
        model.items.push(item);
        selection = new Set([item.id]);
        setTool("select");
        commit();
        return;
      }
      if (done.kind === "marquee" || (done.kind === "move" && !done.moved)) { paint(); return; }
      if (done.kind === "pan") return;
      commit();
    });

    svgHost.addEventListener("dblclick", (event) => {
      const hit = targetOf(event);
      if (hit.box) startTextEdit(hit.box);
      else if (hit.line) startTextEdit(hit.line);
    });

    svgHost.addEventListener("wheel", (event) => {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        const p = toModel(event);
        const next = Math.min(8, Math.max(0.1, view.scale * Math.exp(-event.deltaY / 400)));
        view.x = p.x - (p.x - view.x) * (view.scale / next);
        view.y = p.y - (p.y - view.y) * (view.scale / next);
        view.scale = next;
      } else {
        view.x += (event.shiftKey ? event.deltaY : event.deltaX) / view.scale;
        view.y += (event.shiftKey ? 0 : event.deltaY) / view.scale;
      }
      paint();
    }, { passive: false });

    // ---- 文字を直す ----
    function startTextEdit(id) {
      const item = itemById(id);
      if (!item) return;
      finishTextEdit();
      const rect = svgHost.getBoundingClientRect();
      let box;
      if (item.kind === "box") box = D().resolvedBox(item, model.styles);
      else {
        const line = layout().lines.find((l) => l.id === id);
        if (!line?.points) return;
        const mid = line.points[Math.floor(line.points.length / 2)];
        box = { x: mid.x - 60, y: mid.y - 15, w: 120, h: 30 };
      }
      const area = el("textarea", { class: "dge-text-edit", "aria-label": "文字" });
      area.value = (item.kind === "box" ? item.text : item.label) || "";
      Object.assign(area.style, {
        left: rect.left + (box.x - view.x) * view.scale + "px", top: rect.top + (box.y - view.y) * view.scale + "px",
        width: Math.max(60, box.w * view.scale) + "px", height: Math.max(28, box.h * view.scale) + "px",
      });
      overlay.append(area);
      editingText = { id, area };
      area.focus();
      area.select();
      area.addEventListener("blur", () => finishTextEdit());
      area.addEventListener("keydown", (event) => {
        if (event.isComposing) return;
        if (event.key === "Escape" || (event.key === "Enter" && (event.ctrlKey || event.metaKey))) {
          event.preventDefault();
          finishTextEdit();
          overlay.focus({ preventScroll: true });
        }
      });
    }

    function finishTextEdit() {
      if (!editingText) return;
      const { id, area } = editingText;
      editingText = null;
      const item = itemById(id);
      const value = area.value;
      area.remove();
      if (!item) return;
      const key = item.kind === "box" ? "text" : "label";
      if ((item[key] || "") === value) return;
      if (value) item[key] = value;
      else delete item[key];
      commit();
    }

    // ---- 右の設定 ----
    function paintPane() {
      pane.replaceChildren();
      const items = [...selection].map(itemById).filter(Boolean);
      if (!items.length) {
        pane.append(el("p", { class: "dge-hint", text: "図形を選ぶと、ここで色や線を変えられます。" }),
          el("p", { class: "dge-hint", text: "左の道具を選んでキャンバスを押すと図形を置けます。図形の辺の点からドラッグすると矢印を引けます。" }),
          el("p", { class: "dge-hint", text: "Alt を押している間は、格子・つなぐ点・ほかの図形への吸い付きが切れます。" }));
        return;
      }
      const boxes = items.filter((item) => item.kind === "box");
      const lines = items.filter((item) => item.kind === "line");
      const set = (list, key, value) => {
        list.forEach((item) => { if (value === undefined) delete item[key]; else item[key] = value; });
        commit();
      };
      if (boxes.length) {
        pane.append(el("div", { class: "dge-pane-title", text: boxes.length === 1 ? "図形" : "図形 " + boxes.length + " 個" }));
        const shapes = el("div", { class: "dge-row dge-shapes" });
        for (const t of TOOLS.filter((t) => D().SHAPES.includes(t.tool))) {
          const b = el("button", { type: "button", class: "dge-icon-button" + (boxes.every((x) => D().resolvedBox(x, model.styles).shape === t.tool) ? " is-on" : ""), title: t.label, "aria-label": t.label, onclick: () => set(boxes, "shape", t.tool) });
          b.innerHTML = iconSvg(t.icon);
          shapes.append(b);
        }
        pane.append(shapes);
        const look = D().resolvedBox(boxes[0], model.styles);
        pane.append(swatchRow("塗り", SWATCHES, look.fill, (v) => set(boxes, "fill", v), "fill"));
        pane.append(swatchRow("線", STROKES, look.stroke, (v) => set(boxes, "stroke", v), "stroke"));
        pane.append(numberRow("線の太さ", look.width ?? 1.2, 0, 20, 0.5, (v) => set(boxes, "width", v)));
        pane.append(selectRow("線の種類", DASH_LABELS, look.dash === true ? "6 4" : look.dash || "none", (v) => set(boxes, "dash", v === "none" ? undefined : v)));
        pane.append(swatchRow("文字の色", STROKES.filter((c) => c !== "none"), look.color, (v) => set(boxes, "color", v), "text"));
        pane.append(numberRow("文字の大きさ", look.size ?? 14, 6, 120, 1, (v) => set(boxes, "size", v)));
        const style = el("div", { class: "dge-row" }, [
          toggleButton("太字", boxes.every((b) => b.bold), (on) => set(boxes, "bold", on || undefined)),
          toggleButton("斜体", boxes.every((b) => b.italic), (on) => set(boxes, "italic", on || undefined)),
          ...["left", "center", "right"].map((a) => toggleButton({ left: "左", center: "中", right: "右" }[a], (look.align || "center") === a, () => set(boxes, "align", a === "center" ? undefined : a))),
        ]);
        pane.append(el("div", { class: "dge-label", text: "文字" }), style);
        // はみ出してよいときは字の大きさのまま置き、よくないときは図形の形に合わせて折り返して、入らなければ小さくする(ユーザー指示 2026-12-02)。
        const overflowDefault = D().textOverflows({ shape: look.shape });
        pane.append(el("div", { class: "dge-row" }, [
          toggleButton("はみ出してよい", boxes.every((b) => D().textOverflows(D().resolvedBox(b, model.styles))), (on) => set(boxes, "overflow", on === overflowDefault ? undefined : on)),
        ]));
        if (boxes.length === 1) {
          const b = boxes[0];
          const r = D().resolvedBox(b, model.styles);
          const grid = el("div", { class: "dge-xywh" }, ["x", "y", "w", "h"].map((k) => numberField(k, Math.round(r[k]), (v) => set(boxes, k, v))));
          pane.append(el("div", { class: "dge-label", text: "位置・大きさ" }), grid);
          if (b.shape === "rounded" || b.shape === "rect") pane.append(numberRow("角の丸み", b.round ?? (b.shape === "rounded" ? 12 : 0), 0, 200, 1, (v) => set(boxes, "round", v || undefined)));
        }
        pane.append(el("div", { class: "dge-row" }, [
          button("前へ", () => reorder(1), "いちばん前へ"), button("後ろへ", () => reorder(-1), "いちばん後ろへ"),
        ]));
      }
      if (lines.length) {
        const first = lines[0];
        pane.append(el("div", { class: "dge-pane-title", text: lines.length === 1 ? "線" : "線 " + lines.length + " 本" }));
        pane.append(selectRow("経路", ROUTE_LABELS, first.route || "ortho", (v) => set(lines, "route", v === "ortho" ? undefined : v)));
        const mode = first.via ? "fixed" : first.shift ? "adjusted" : "auto";
        pane.append(selectRow("追従", { auto: "自動", adjusted: "自動+調整", fixed: "固定" }, mode, (v) => setLineMode(lines, v)));
        pane.append(numberRow("角の丸み", first.round ?? 0, 0, 100, 1, (v) => set(lines, "round", v || undefined)));
        pane.append(selectRow("始まりの形", MARKER_LABELS, first.start || "none", (v) => set(lines, "start", v === "none" ? undefined : v)));
        pane.append(selectRow("終わりの形", MARKER_LABELS, first.end || "none", (v) => set(lines, "end", v)));
        pane.append(swatchRow("色", STROKES.filter((c) => c !== "none"), first.color, (v) => set(lines, "color", v), "stroke"));
        pane.append(numberRow("太さ", first.width ?? 1.5, 0.5, 20, 0.5, (v) => set(lines, "width", v)));
        pane.append(selectRow("線の種類", DASH_LABELS, first.dash === true ? "6 4" : first.dash || "none", (v) => set(lines, "dash", v === "none" ? undefined : v)));
        pane.append(selectRow("交差", { "": "飛び越えない", arc: "弧で飛び越える", gap: "すき間で飛び越える" }, first.jump || "", (v) => set(lines, "jump", v || undefined)));
        pane.append(el("div", { class: "dge-row" }, [
          button("分ける", () => { lines.forEach((l) => { l.split = true; delete l.bundle; }); commit(); }, "同じ図形の同じ辺に入る線を、重ならないように振り分ける"),
          button("まとめる", () => { const name = "g" + ++serial; lines.forEach((l) => { l.bundle = name; delete l.split; }); commit(); }, "選んだ線を途中で合流させて1本で入れる"),
          button("戻す", () => { lines.forEach((l) => { delete l.split; delete l.bundle; }); commit(); }, "分ける・まとめるをやめる"),
        ]));
        pane.append(el("p", { class: "dge-hint", text: "線をダブルクリックすると、線に文字を付けられます。" }));
      }
      pane.append(el("div", { class: "dge-row" }, [button("消す", () => removeSelection(), "消す(Delete)")]));
    }

    function setLineMode(lines, mode) {
      const { lines: laid } = layout();
      for (const item of lines) {
        if (mode === "auto") { delete item.shift; delete item.via; }
        else if (mode === "adjusted") { delete item.via; if (!item.shift) item.shift = [0]; }
        else {
          const line = laid.find((l) => l.id === item.id);
          if (line?.points && line.points.length > 2) item.via = line.points.slice(1, -1).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
          delete item.shift;
        }
      }
      commit();
    }

    function swatchRow(label, colors, current, onPick, part) {
      const row = el("div", { class: "dge-row dge-swatches" });
      for (const c of colors) {
        const shown = c === "none" ? "" : D().PALETTE[c] ? D().PALETTE[c][part === "text" ? "text" : part] : c;
        const b = el("button", { type: "button", class: "dge-swatch" + (c === "none" ? " is-none" : "") + ((current ?? "") === c ? " is-on" : ""), title: c === "none" ? "なし" : c, "aria-label": c === "none" ? "なし" : c, onclick: () => onPick(c) });
        if (shown) b.style.background = shown;
        row.append(b);
      }
      const custom = el("input", { type: "color", class: "dge-color", title: "ほかの色", "aria-label": label + "(ほかの色)", value: /^#[0-9a-fA-F]{6}$/.test(current || "") ? current : "#888888" });
      custom.addEventListener("change", () => onPick(custom.value.toUpperCase()));
      row.append(custom);
      return el("div", {}, [el("div", { class: "dge-label", text: label }), row]);
    }

    function numberField(label, value, onSet, min, max, step) {
      const input = el("input", { type: "number", value: String(value), min, max, step: step || 1, "aria-label": label });
      input.addEventListener("change", () => {
        const v = Number(input.value);
        if (Number.isFinite(v)) onSet(v);
      });
      return el("label", { class: "dge-field" }, [el("span", { text: label }), input]);
    }
    const numberRow = (label, value, min, max, step, onSet) => numberField(label, value, onSet, min, max, step);

    function selectRow(label, options, current, onSet) {
      const select = el("select", { "aria-label": label });
      for (const [value, text] of Object.entries(options)) select.append(el("option", { value, text, selected: String(current) === value }));
      select.addEventListener("change", () => onSet(select.value));
      return el("label", { class: "dge-field" }, [el("span", { text: label }), select]);
    }

    function toggleButton(label, on, onSet) {
      const b = el("button", { type: "button", class: "dge-toggle" + (on ? " is-on" : ""), "aria-pressed": String(Boolean(on)), onclick: () => onSet(!on) });
      b.textContent = label;
      return b;
    }

    function reorder(direction) {
      const picked = model.items.filter((item) => selection.has(item.id));
      const rest = model.items.filter((item) => !selection.has(item.id));
      model.items = direction > 0 ? [...rest, ...picked] : [...picked, ...rest];
      commit();
    }

    function removeSelection() {
      if (!selection.size) return;
      const gone = new Set(selection);
      // 消した図形につながっていた線も消す(行き先の無い線は描けないため)。
      model.items = model.items.filter((item) => !gone.has(item.id) && !(item.kind === "line" && (gone.has(item.from.id) || gone.has(item.to.id))));
      selection.clear();
      commit();
    }

    function copySelection() {
      const picked = model.items.filter((item) => selection.has(item.id));
      if (picked.length) clipboard = JSON.parse(JSON.stringify(picked));
    }

    function paste() {
      if (!clipboard) return;
      const map = new Map();
      const added = [];
      for (const item of clipboard) {
        const copy = JSON.parse(JSON.stringify(item));
        copy.id = freshId(copy.kind === "line" ? "l" : copy.shape === "text" ? "t" : "s");
        map.set(item.id, copy.id);
        if (copy.kind === "box") { copy.x = (copy.x ?? 0) + 20; copy.y = (copy.y ?? 0) + 20; }
        added.push(copy);
      }
      for (const copy of added) {
        if (copy.kind !== "line") continue;
        for (const key of ["from", "to"]) {
          if (copy[key].id && map.has(copy[key].id)) copy[key].id = map.get(copy[key].id);
          else if (copy[key].point) copy[key].point = { x: copy[key].point.x + 20, y: copy[key].point.y + 20 };
        }
        if (copy.via) copy.via = copy.via.map((v) => ({ x: v.x + 20, y: v.y + 20 }));
      }
      // 線の行き先の図形が貼った中に無い線は、元の図形につなぐ(図形から別の場所へ写した線を残す)。
      model.items.push(...added);
      selection = new Set(added.map((item) => item.id));
      clipboard = JSON.parse(JSON.stringify(added));
      commit();
    }

    function nudge(dx, dy) {
      for (const id of selection) {
        const item = itemById(id);
        if (!item) continue;
        if (item.kind === "box") { item.x = (item.x ?? 0) + dx; item.y = (item.y ?? 0) + dy; }
        else {
          for (const key of ["from", "to"]) if (item[key].point) item[key].point = { x: item[key].point.x + dx, y: item[key].point.y + dy };
          if (item.via) item.via = item.via.map((v) => ({ x: v.x + dx, y: v.y + dy }));
        }
      }
      commit();
    }

    // ---- キー ----
    // 文書の側のキー(Ctrl+Z は文書の戻す、など)に渡さないよう、窓の段階で受けて止める(PDF の画面と同じ形)。
    let spaceHeld = false;
    function onKeyDown(event) {
      altHeld = event.altKey;
      if (event.key === "Alt") event.preventDefault();
      event.stopPropagation();
      const typing = event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement;
      if (event.key === "Escape") {
        event.preventDefault();
        if (editingText) { finishTextEdit(); return; }
        if (typing) { overlay.focus({ preventScroll: true }); return; }
        if (tool !== "select") { setTool("select"); return; }
        if (selection.size) { selection.clear(); paint(); return; }
        close();
        return;
      }
      if (typing) return;
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (mod && key === "z") { event.preventDefault(); if (event.shiftKey) redo(); else undo(); return; }
      if (mod && key === "y") { event.preventDefault(); redo(); return; }
      if (mod && key === "a") { event.preventDefault(); selection = new Set(model.items.map((item) => item.id)); paint(); return; }
      if (mod && key === "c") { event.preventDefault(); copySelection(); return; }
      if (mod && key === "x") { event.preventDefault(); copySelection(); removeSelection(); return; }
      if (mod && key === "v") { event.preventDefault(); paste(); return; }
      if (mod && key === "d") { event.preventDefault(); copySelection(); paste(); return; }
      if (mod && (key === "s" || key === "p" || key === "o")) { event.preventDefault(); return; }
      if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); removeSelection(); return; }
      if (event.key === " ") { spaceHeld = true; event.preventDefault(); return; }
      const step = event.altKey ? 1 : gridSize() > 1 ? gridSize() : 1;
      const arrows = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (arrows[event.key] && selection.size) { event.preventDefault(); nudge(...arrows[event.key]); return; }
      if (!mod && !event.altKey) {
        if (key === "v") setTool("select");
        else if (key === "t") setTool("text");
        else if (key === "a") setTool("arrow");
        else if (key === "l") setTool("line");
        else if (key === "r") setTool("rect");
        else if (key === "o") setTool("ellipse");
        else if (event.key === "F2" && selection.size === 1) startTextEdit([...selection][0]);
      }
    }
    function onKeyUp(event) {
      altHeld = event.altKey;
      // Windows では Alt だけを押して離すと、メニューに注目が移る。吸い付きを切るのに Alt を使うので止める。
      if (event.key === "Alt") event.preventDefault();
      if (event.key === " ") spaceHeld = false;
      event.stopPropagation();
    }
    const stopClipboard = (event) => event.stopPropagation();
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    for (const type of ["copy", "cut", "paste"]) window.addEventListener(type, stopClipboard, true);
    const onResize = () => { fitView(); paint(); };
    window.addEventListener("resize", onResize);

    let closed = false;
    function close() {
      if (closed) return;
      finishTextEdit();
      if (codeMode) applyCode();
      closed = true;
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      for (const type of ["copy", "cut", "paste"]) window.removeEventListener(type, stopClipboard, true);
      window.removeEventListener("resize", onResize);
      overlay.remove();
      // 何も変えていなければ、書いたコードの形(注釈・並び)をそのまま残す。
      options.onClose?.(dirty ? D().serialize(model) : initialCode);
    }

    setTool("select");
    requestAnimationFrame(() => {
      fitView();
      paint();
      overlay.focus({ preventScroll: true });
    });
    return { close, get model() { return model; }, overlay };
  }

  return Object.freeze({ open: openEditor });
})();
