// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// 画像の注釈の編集画面(画面いっぱい)。矢印・囲み・文字・番号・蛍光ペン・黒塗り・ぼかし・切り抜き・回転。HANDOVER §4.86。
// 絵にするのは fmt.imageEditSvg で、文書の中の絵・印刷・保存HTMLと同じ関数(P28)。座標は元画像のピクセルで持ち、
// 切り抜き・回転の後の見た目との変換はこのファイルの toOut / toSrc の2つだけが行う。エディタだけで使い、保存HTMLには入れない。
window.ImageEditor = (() => {
  "use strict";

  const fmt = () => window.SingleHtmlFormat;
  const TOOLS = [
    { tool: "select", icon: "pointer", label: "選択", key: "V", hint: "選んで動かす・Delete で消す" },
    { tool: "arrow", icon: "shape-arrow", label: "矢印", key: "A", hint: "ドラッグで矢印(Shift で 45° ごと)" },
    { tool: "line", icon: "shape-line", label: "線", key: "L", hint: "ドラッグで線(Shift で 45° ごと)" },
    { tool: "rect", icon: "shape-rect", label: "四角", key: "R", hint: "ドラッグで四角の囲み(Shift で正方形)" },
    { tool: "ellipse", icon: "shape-ellipse", label: "楕円", key: "O", hint: "ドラッグで楕円の囲み(Shift で円)" },
    { tool: "text", icon: "img-text", label: "文字", key: "T", hint: "クリックした所に文字を置く" },
    { tool: "num", icon: "img-number", label: "番号", key: "N", hint: "クリックで ①②③… の丸印(順に増える)" },
    { tool: "hl", icon: "img-highlight", label: "蛍光ペン", key: "H", hint: "ドラッグで蛍光ペンの帯" },
    { tool: "redact", icon: "img-redact", label: "黒塗り", key: "X", hint: "ドラッグで黒く塗りつぶす" },
    { tool: "blur", icon: "img-blur", label: "ぼかし", key: "B", hint: "ドラッグでぼかす(読ませたくない所は黒塗りが確実)" },
    { tool: "crop", icon: "img-crop", label: "切り抜き", key: "C", hint: "ドラッグで残す範囲を決め、Enter で適用" },
  ];
  const COLORS = ["#e5322d", "#f08a00", "#f2c500", "#1f9d55", "#1a73e8", "#7b3fe4", "#000000", "#ffffff"];
  // 太さ・大きさの3段階。元画像の大きさに合わせた基準(span / 300)の倍率にする(大きな写真でも小さな図でも同じ見え方になる)。
  const SIZES = [{ label: "細い線", icon: "img-stroke-thin", scale: 0.6 }, { label: "標準の太さ", icon: "img-stroke-medium", scale: 1 }, { label: "太い線", icon: "img-stroke-thick", scale: 1.8 }];
  const DRAW_TOOLS = new Set(["arrow", "line", "rect", "ellipse", "hl", "redact", "blur"]);

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === false || value == null) continue;
      if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? "" : value);
    }
    node.append(...children);
    return node;
  }

  const clone = (value) => JSON.parse(JSON.stringify(value));

  // options: { bytes, mime, name, edit, onClose(result) }。result は { edit }(編集を残す。注釈が空なら null)・{ baked: { bytes, name } }(確定)・null(取りやめ)。
  function open(options) {
    const F = fmt();
    const icon = (name) => F.iconSvg(name);
    const iconButton = (name, label, onclick, extra = "") => {
      const button = el("button", { type: "button", class: "ime-icon-button" + extra, title: label, "aria-label": label, onclick });
      button.innerHTML = icon(name);
      return button;
    };
    const bytes = options.bytes;
    const mime = String(options.mime || "image/png");
    const sourceUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
    const initial = F.sanitizeImageEdit(options.edit, true) || { w: options.width, h: options.height, items: [] };
    const state = { edit: clone(initial), tool: "select", color: COLORS[0], size: 1, selected: -1, cropDraft: null };
    const undo = [];
    const redo = [];
    let drag = null;
    let editing = null;
    let dirty = false;
    let svgEl = null;
    let scale = 1;

    const span = () => Math.max(state.edit.w, state.edit.h);
    const baseSize = () => Math.max(1, span() / 300);
    const sizeValue = () => Math.round(baseSize() * SIZES[state.size].scale * 10) / 10;
    const snapshot = () => JSON.stringify(state.edit);
    const cropFor = (e, noCrop) => (!noCrop && e.crop ? e.crop : { x: 0, y: 0, w: e.w, h: e.h });
    const cropMode = () => state.tool === "crop";

    // ---- 座標の変換(出力の見た目 ⇔ 元画像) ----
    function outSize() {
      const crop = cropFor(state.edit, cropMode());
      const turned = state.edit.rot === 90 || state.edit.rot === 270;
      return { W: turned ? crop.h : crop.w, H: turned ? crop.w : crop.h };
    }
    function toOut(x, y) {
      const crop = cropFor(state.edit, cropMode());
      const px = x - crop.x, py = y - crop.y;
      const rot = state.edit.rot || 0;
      if (rot === 90) return [crop.h - py, px];
      if (rot === 180) return [crop.w - px, crop.h - py];
      if (rot === 270) return [py, crop.w - px];
      return [px, py];
    }
    function toSrc(ox, oy) {
      const crop = cropFor(state.edit, cropMode());
      const rot = state.edit.rot || 0;
      let px = ox, py = oy;
      if (rot === 90) { px = oy; py = crop.h - ox; }
      else if (rot === 180) { px = crop.w - ox; py = crop.h - oy; }
      else if (rot === 270) { px = crop.w - oy; py = ox; }
      return [px + crop.x, py + crop.y];
    }
    function pointer(event) {
      const rect = svgEl.getBoundingClientRect();
      const { W, H } = outSize();
      return toSrc(((event.clientX - rect.left) / rect.width) * W, ((event.clientY - rect.top) / rect.height) * H);
    }
    const clampX = (x) => Math.min(state.edit.w, Math.max(0, x));
    const clampY = (y) => Math.min(state.edit.h, Math.max(0, y));

    // ---- 画面の部品 ----
    const title = el("div", { class: "ime-title" }, options.title || "画像の編集");
    const warn = el("div", { class: "ime-warn", hidden: true }, "黒塗り・ぼかしは、「焼き込んで確定」するまで、元の画像が文書に残っています(見た目だけ隠れています)。見せたくない部分は、焼き込んで確定してください。");
    const toolButtons = new Map();
    const toolbar = el("div", { class: "ime-tools", role: "toolbar", "aria-label": "道具" });
    for (const item of TOOLS) {
      const button = iconButton(item.icon, item.label + "(" + item.key + ")  " + item.hint, () => setTool(item.tool), " ime-tool");
      button.dataset.tool = item.tool;
      toolButtons.set(item.tool, button);
      toolbar.append(button);
    }
    const colorButtons = COLORS.map((color) => el("button", { type: "button", class: "ime-swatch", style: "background:" + color, title: color, "aria-label": "色 " + color, onclick: () => setColor(color) }));
    const sizeButtons = SIZES.map((item, index) => iconButton(item.icon, item.label, () => setSize(index)));
    const undoButton = iconButton("img-undo", "元に戻す(Ctrl+Z)", () => doUndo());
    const redoButton = iconButton("img-redo", "やり直し(Ctrl+Shift+Z)", () => doRedo());
    const deleteButton = iconButton("trash", "選んだ注釈を消す(Delete)", () => deleteSelected());
    const rotateLeft = iconButton("img-rotate-left", "左へ 90° 回転", () => rotate(-90));
    const rotateRight = iconButton("img-rotate-right", "右へ 90° 回転", () => rotate(90));
    const resetButton = el("button", { type: "button", class: "ime-button", title: "注釈・切り抜き・回転をすべて外す", onclick: () => resetAll() }, "すべて外す");
    const cancelButton = el("button", { type: "button", class: "ime-button", title: "変更を捨てて閉じる(Esc)", onclick: () => cancel() }, "取りやめ");
    // 文書への影響は「文書に反映」(あとで直せる)より「焼き込んで確定」(元の画像が残らない)のほうが大きいので、後者は注意の色にして、主の操作(文書に反映)を右端の強調にする(2026-12-11 ユーザー指示)。
    const bakeButton = el("button", { type: "button", class: "ime-button ime-danger", title: "注釈を画像に焼き込み、元の画像が残らないようにします(黒塗り・ぼかしの下も消えます)", onclick: () => bake() }, "焼き込んで確定…");
    const doneButton = el("button", { type: "button", class: "ime-button ime-primary", title: "注釈を文書に残して閉じます。あとで開いて編集し直せます", onclick: () => done() }, "文書に反映");
    const cropBar = el("div", { class: "ime-cropbar", hidden: true },
      el("span", {}, "残す範囲をドラッグで決めます"),
      el("button", { type: "button", class: "ime-button ime-primary", onclick: () => applyCrop() }, "切り抜きを適用(Enter)"),
      el("button", { type: "button", class: "ime-button", onclick: () => clearCrop() }, "切り抜きを解除"),
      el("button", { type: "button", class: "ime-button", onclick: () => setTool("select") }, "閉じる"));
    const top = el("div", { class: "ime-top" }, title, toolbar);
    const options2 = el("div", { class: "ime-options" },
      el("span", { class: "ime-label" }, "色"), el("div", { class: "ime-row" }, ...colorButtons),
      el("span", { class: "ime-label" }, "太さ"), el("div", { class: "ime-row" }, ...sizeButtons),
      el("span", { class: "ime-sep" }), el("span", { class: "ime-label" }, "画像回転"), el("div", { class: "ime-row" }, rotateLeft, rotateRight),
      el("span", { class: "ime-sep" }), el("div", { class: "ime-row" }, undoButton, redoButton, deleteButton), resetButton,
      el("span", { class: "ime-spacer" }), cancelButton, bakeButton, doneButton);
    const stage = el("div", { class: "ime-stage" });
    const status = el("div", { class: "ime-status", role: "status" });
    const root = el("div", { class: "ime", role: "dialog", "aria-modal": "true", "aria-label": "画像の編集", tabindex: "-1" }, top, options2, warn, cropBar, stage, status);
    document.body.append(root);

    // ---- 描く ----
    function overlayMarkup(W, H) {
      const unit = 1 / scale;
      const hs = 6 * unit;
      const stroke = "stroke-width:" + 1.5 * unit;
      let out = "";
      if (cropMode()) {
        const draft = state.cropDraft;
        if (draft) {
          const a = toOut(draft.x, draft.y), b = toOut(draft.x + draft.w, draft.y + draft.h);
          const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(a[0] - b[0]), h = Math.abs(a[1] - b[1]);
          out += '<path class="ime-dim" fill-rule="evenodd" d="M0 0H' + W + "V" + H + "H0Z M" + x + " " + y + "h" + w + "v" + h + "h" + -w + 'Z"/>';
          out += '<rect class="ime-cropbox" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" style="' + stroke + '"/>';
          out += handleMarkup([[x, y, "nw"], [x + w, y, "ne"], [x, y + h, "sw"], [x + w, y + h, "se"]], hs, "crop");
        }
        return out;
      }
      const item = state.edit.items[state.selected];
      if (!item) return out;
      if (item.t === "arrow" || item.t === "line") {
        const a = toOut(item.x1, item.y1), b = toOut(item.x2, item.y2);
        out += handleMarkup([[a[0], a[1], "p1"], [b[0], b[1], "p2"]], hs, "item");
      } else if (item.w !== undefined) {
        const a = toOut(item.x, item.y), b = toOut(item.x + item.w, item.y + item.h);
        const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(a[0] - b[0]), h = Math.abs(a[1] - b[1]);
        out += '<rect class="ime-sel" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" style="' + stroke + ";stroke-dasharray:" + 5 * unit + " " + 3 * unit + '"/>';
        out += handleMarkup([[...toOut(item.x, item.y), "c0"], [...toOut(item.x + item.w, item.y), "c1"], [...toOut(item.x + item.w, item.y + item.h), "c2"], [...toOut(item.x, item.y + item.h), "c3"]], hs, "item");
      } else {
        const p = toOut(item.x, item.y);
        out += '<circle class="ime-sel" cx="' + p[0] + '" cy="' + p[1] + '" r="' + 8 * unit + '" style="' + stroke + '"/>';
      }
      return out;
    }
    function handleMarkup(points, size, kind) {
      return points.map(([x, y, name]) => '<rect class="ime-handle" data-handle="' + name + '" data-kind="' + kind + '" x="' + (x - size) + '" y="' + (y - size) + '" width="' + size * 2 + '" height="' + size * 2 + '" style="stroke-width:' + size / 4 + '"/>').join("");
    }

    function paint() {
      // 帯(切り抜き・黒塗りの注意)の出し入れで舞台の高さが変わるので、大きさを測る前に済ませる。
      syncChrome();
      const { W, H } = outSize();
      const stageBox = stage.getBoundingClientRect();
      const fit = Math.min(Math.max(50, stageBox.width - 32) / W, Math.max(50, stageBox.height - 32) / H);
      scale = Math.max(0.01, fit);
      const markup = F.imageEditSvg(state.edit, sourceUrl, { keepEmpty: true, noCrop: cropMode(), marks: !cropMode() });
      stage.innerHTML = markup;
      svgEl = stage.querySelector("svg");
      svgEl.setAttribute("class", "ime-svg");
      svgEl.style.width = W * scale + "px";
      svgEl.style.height = H * scale + "px";
      svgEl.insertAdjacentHTML("beforeend", '<g class="ime-overlay">' + overlayMarkup(W, H) + "</g>");
    }

    function syncChrome() {
      toolButtons.forEach((button, tool) => button.classList.toggle("is-on", tool === state.tool));
      colorButtons.forEach((button, index) => button.classList.toggle("is-on", COLORS[index] === currentColor()));
      sizeButtons.forEach((button, index) => button.classList.toggle("is-on", index === currentSizeIndex()));
      undoButton.disabled = !undo.length;
      redoButton.disabled = !redo.length;
      deleteButton.disabled = state.selected < 0;
      cropBar.hidden = !cropMode();
      warn.hidden = !state.edit.items.some((item) => item.t === "redact" || item.t === "blur");
      root.dataset.tool = state.tool;
      const hint = TOOLS.find((item) => item.tool === state.tool);
      status.textContent = hint ? hint.hint : "";
    }
    function currentColor() {
      const item = state.edit.items[state.selected];
      return item?.c || state.color;
    }
    function currentSizeIndex() {
      const item = state.edit.items[state.selected];
      if (!item || item.s === undefined) return state.size;
      let best = 0;
      SIZES.forEach((entry, index) => { if (Math.abs(baseSize() * entry.scale - item.s) < Math.abs(baseSize() * SIZES[best].scale - item.s)) best = index; });
      return best;
    }

    // ---- 変更(元に戻すの1手ずつ) ----
    function commit(before) {
      undo.push(before);
      if (undo.length > 100) undo.shift();
      redo.length = 0;
      dirty = true;
    }
    function mutate(fn) {
      const before = snapshot();
      fn();
      if (snapshot() !== before) commit(before);
      paint();
    }
    function restore(text) {
      state.edit = JSON.parse(text);
      state.selected = Math.min(state.selected, state.edit.items.length - 1);
      state.cropDraft = null;
      paint();
    }
    function doUndo() {
      if (!undo.length) return;
      redo.push(snapshot());
      restore(undo.pop());
    }
    function doRedo() {
      if (!redo.length) return;
      undo.push(snapshot());
      restore(redo.pop());
    }

    function setTool(tool) {
      finishText();
      state.tool = tool;
      state.selected = tool === "select" ? state.selected : -1;
      state.cropDraft = tool === "crop" ? clone(cropFor(state.edit, false)) : null;
      paint();
    }
    function setColor(color) {
      state.color = color;
      const item = state.edit.items[state.selected];
      if (item && item.c !== undefined) mutate(() => { item.c = color; });
      else paint();
    }
    function setSize(index) {
      state.size = index;
      const item = state.edit.items[state.selected];
      if (item && item.s !== undefined) mutate(() => { item.s = sizeValue(); });
      else paint();
    }
    function deleteSelected() {
      if (state.selected < 0) return;
      mutate(() => { state.edit.items.splice(state.selected, 1); state.selected = -1; });
    }
    function rotate(delta) {
      mutate(() => {
        const turned = (((state.edit.rot || 0) + delta) % 360 + 360) % 360;
        if (turned) state.edit.rot = turned;
        else delete state.edit.rot;
      });
    }
    function resetAll() {
      if (!state.edit.items.length && !state.edit.crop && !state.edit.rot) return;
      if (!window.confirm("注釈・切り抜き・回転をすべて外しますか?(元に戻すで戻せます)")) return;
      mutate(() => {
        state.edit.items = [];
        delete state.edit.crop;
        delete state.edit.rot;
        state.selected = -1;
      });
      state.cropDraft = cropMode() ? clone(cropFor(state.edit, false)) : null;
      paint();
    }
    function applyCrop() {
      const draft = state.cropDraft;
      if (!draft) return;
      const full = draft.x <= 0.5 && draft.y <= 0.5 && draft.w >= state.edit.w - 0.5 && draft.h >= state.edit.h - 0.5;
      mutate(() => {
        if (full) delete state.edit.crop;
        else state.edit.crop = { x: Math.round(draft.x), y: Math.round(draft.y), w: Math.max(1, Math.round(draft.w)), h: Math.max(1, Math.round(draft.h)) };
      });
      setTool("select");
    }
    function clearCrop() {
      mutate(() => { delete state.edit.crop; });
      state.cropDraft = clone(cropFor(state.edit, true));
      paint();
    }

    // ---- 文字の入力(その場の入力欄。置いた位置に重ねる) ----
    function startText(x, y, index) {
      finishText();
      const existing = index >= 0 ? state.edit.items[index] : null;
      const color = existing?.c || state.color;
      const sizeNow = existing?.s || sizeValue();
      const [ox, oy] = toOut(existing ? existing.x : x, existing ? existing.y : y);
      const rect = svgEl.getBoundingClientRect();
      const { W, H } = outSize();
      const area = el("textarea", { class: "ime-text", rows: "2", "aria-label": "注釈の文字", spellcheck: "false" });
      area.value = existing?.text || "";
      area.style.left = rect.left + (ox / W) * rect.width + "px";
      area.style.top = rect.top + (oy / H) * rect.height + "px";
      area.style.color = color;
      area.style.fontSize = Math.max(12, sizeNow * 6 * scale) + "px";
      area.addEventListener("keydown", (event) => {
        event.stopPropagation();
        if (event.key === "Escape") { event.preventDefault(); editing = null; area.remove(); paint(); }
        else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); finishText(); }
      });
      area.addEventListener("blur", () => finishText());
      root.append(area);
      editing = { area, x, y, index, color, size: sizeNow };
      area.focus();
    }
    function finishText() {
      if (!editing) return;
      const { area, x, y, index, color, size } = editing;
      editing = null;
      const text = area.value.trim();
      area.remove();
      mutate(() => {
        if (index >= 0) {
          if (text) state.edit.items[index].text = text;
          else { state.edit.items.splice(index, 1); state.selected = -1; }
        } else if (text) {
          state.edit.items.push({ t: "text", x: Math.round(x), y: Math.round(y), text, c: color, s: size });
          state.selected = state.edit.items.length - 1;
        }
      });
    }

    // ---- マウス・タッチの操作 ----
    function snapAngle(x1, y1, x2, y2) {
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      return [x1 + Math.cos(angle) * len, y1 + Math.sin(angle) * len];
    }
    function draftBox(item, x0, y0, x, y, shift) {
      let w = x - x0, h = y - y0;
      if (shift && (item.t === "rect" || item.t === "ellipse")) {
        const side = Math.max(Math.abs(w), Math.abs(h));
        w = Math.sign(w || 1) * side;
        h = Math.sign(h || 1) * side;
      }
      item.x = Math.min(x0, x0 + w);
      item.y = Math.min(y0, y0 + h);
      item.w = Math.abs(w);
      item.h = Math.abs(h);
    }

    stage.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !svgEl) return;
      // 既定の動き(フォーカスの移動)を止める。止めないと、文字の入力欄に入れたフォーカスが、同じ押下のあとで外れて空のまま閉じる。
      event.preventDefault();
      if (editing) { finishText(); return; }
      const [x, y] = pointer(event);
      const handle = event.target.closest?.("[data-handle]");
      const hit = event.target.closest?.("[data-i]");
      stage.setPointerCapture?.(event.pointerId);
      if (cropMode()) {
        const name = handle?.dataset.handle;
        drag = name ? { kind: "crop-handle", name } : { kind: "crop-new", x0: clampX(x), y0: clampY(y) };
        if (!name) state.cropDraft = { x: clampX(x), y: clampY(y), w: 0, h: 0 };
        return;
      }
      if (handle) {
        drag = { kind: "handle", name: handle.dataset.handle, before: snapshot() };
        return;
      }
      if (state.tool === "select") {
        if (hit) {
          state.selected = Number(hit.dataset.i);
          // 描き直すと要素が替わって dblclick の対象が定まらないので、2回目の押下で文字の編集に入る。
          if (event.detail >= 2 && state.edit.items[state.selected].t === "text") { startText(0, 0, state.selected); return; }
          drag = { kind: "move", x0: x, y0: y, before: snapshot(), orig: clone(state.edit.items[state.selected]) };
        } else state.selected = -1;
        paint();
        return;
      }
      if (state.tool === "text") { startText(x, y, -1); return; }
      if (state.tool === "num") {
        const next = state.edit.items.reduce((max, item) => (item.t === "num" ? Math.max(max, item.n) : max), 0) + 1;
        mutate(() => { state.edit.items.push({ t: "num", x: Math.round(x), y: Math.round(y), n: next, c: state.color, s: sizeValue() }); state.selected = state.edit.items.length - 1; });
        return;
      }
      if (DRAW_TOOLS.has(state.tool)) {
        const t = state.tool;
        const item = t === "arrow" || t === "line" ? { t, x1: x, y1: y, x2: x, y2: y, c: state.color, s: sizeValue() } : { t, x, y, w: 0, h: 0 };
        if (t === "rect" || t === "ellipse") { item.c = state.color; item.s = sizeValue(); }
        if (t === "hl") item.c = state.color === "#ffffff" || state.color === "#000000" ? "#f2c500" : state.color;
        drag = { kind: "draw", x0: x, y0: y, before: snapshot(), item };
        state.edit.items.push(item);
        state.selected = state.edit.items.length - 1;
        paint();
      }
    });

    stage.addEventListener("pointermove", (event) => {
      if (!drag || !svgEl) return;
      const [px, py] = pointer(event);
      const x = clampX(px), y = clampY(py);
      if (drag.kind === "draw") {
        const item = drag.item;
        if (item.t === "arrow" || item.t === "line") {
          const [ex, ey] = event.shiftKey ? snapAngle(drag.x0, drag.y0, x, y) : [x, y];
          item.x2 = ex; item.y2 = ey;
        } else draftBox(item, drag.x0, drag.y0, x, y, event.shiftKey);
      } else if (drag.kind === "move") {
        const item = state.edit.items[state.selected];
        const dx = px - drag.x0, dy = py - drag.y0, orig = drag.orig;
        if (item.t === "arrow" || item.t === "line") { item.x1 = orig.x1 + dx; item.y1 = orig.y1 + dy; item.x2 = orig.x2 + dx; item.y2 = orig.y2 + dy; }
        else { item.x = orig.x + dx; item.y = orig.y + dy; }
      } else if (drag.kind === "handle") {
        const item = state.edit.items[state.selected];
        if (item.t === "arrow" || item.t === "line") {
          if (drag.name === "p1") { item.x1 = px; item.y1 = py; } else { item.x2 = px; item.y2 = py; }
        } else {
          const corners = [[item.x, item.y], [item.x + item.w, item.y], [item.x + item.w, item.y + item.h], [item.x, item.y + item.h]];
          const index = Number(drag.name.slice(1));
          const opposite = corners[(index + 2) % 4];
          draftBox(item, opposite[0], opposite[1], px, py, event.shiftKey);
        }
      } else if (drag.kind === "crop-new") {
        state.cropDraft = { x: Math.min(drag.x0, x), y: Math.min(drag.y0, y), w: Math.abs(x - drag.x0), h: Math.abs(y - drag.y0) };
      } else if (drag.kind === "crop-handle") {
        const d = state.cropDraft;
        const corner = {};
        // 出力の見た目での角(nw など)を元画像の角に直す。回転しているときは名前と元画像の向きが違うため、画面の角の位置から決める。
        const out = outSize();
        const a = toOut(d.x, d.y), b = toOut(d.x + d.w, d.y + d.h);
        const ox0 = Math.min(a[0], b[0]), oy0 = Math.min(a[1], b[1]), ox1 = Math.max(a[0], b[0]), oy1 = Math.max(a[1], b[1]);
        const rect = svgEl.getBoundingClientRect();
        const cx = Math.min(out.W, Math.max(0, ((event.clientX - rect.left) / rect.width) * out.W));
        const cy = Math.min(out.H, Math.max(0, ((event.clientY - rect.top) / rect.height) * out.H));
        const nx0 = drag.name.includes("w") ? cx : ox0, nx1 = drag.name.includes("e") ? cx : ox1;
        const ny0 = drag.name.includes("n") ? cy : oy0, ny1 = drag.name.includes("s") ? cy : oy1;
        const s0 = toSrc(Math.min(nx0, nx1), Math.min(ny0, ny1)), s1 = toSrc(Math.max(nx0, nx1), Math.max(ny0, ny1));
        corner.x = Math.min(s0[0], s1[0]); corner.y = Math.min(s0[1], s1[1]);
        state.cropDraft = { x: corner.x, y: corner.y, w: Math.abs(s1[0] - s0[0]), h: Math.abs(s1[1] - s0[1]) };
      }
      paint();
    });

    function endDrag() {
      if (!drag) return;
      const finished = drag;
      drag = null;
      if (finished.kind === "draw") {
        const item = finished.item;
        const tiny = item.t === "arrow" || item.t === "line" ? Math.hypot(item.x2 - item.x1, item.y2 - item.y1) < 3 / scale : item.w < 3 / scale || item.h < 3 / scale;
        if (tiny) { state.edit.items.pop(); state.selected = -1; }
        else commit(finished.before);
      } else if (finished.kind === "move" || finished.kind === "handle") {
        const item = state.edit.items[state.selected];
        if (item) normalizeItem(item);
        if (snapshot() !== finished.before) commit(finished.before);
      } else if (state.cropDraft && (state.cropDraft.w < 2 || state.cropDraft.h < 2)) {
        state.cropDraft = clone(cropFor(state.edit, false));
      }
      paint();
    }
    stage.addEventListener("pointerup", endDrag);
    stage.addEventListener("pointercancel", endDrag);

    function normalizeItem(item) {
      const round = (v) => Math.round(v * 10) / 10;
      ["x", "y", "w", "h", "x1", "y1", "x2", "y2"].forEach((key) => { if (item[key] !== undefined) item[key] = round(item[key]); });
    }

    // ---- 終わり方 ----
    function cleanup() {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", paint);
      root.remove();
      URL.revokeObjectURL(sourceUrl);
    }
    function finish(result) {
      cleanup();
      options.onClose(result);
    }
    function done() {
      finishText();
      const edit = F.sanitizeImageEdit(state.edit);
      finish({ edit });
    }
    function cancel() {
      finishText();
      if (dirty && !window.confirm("編集を取りやめますか?(変更は保存されません)")) return;
      finish(null);
    }

    async function bake() {
      finishText();
      const edit = F.sanitizeImageEdit(state.edit);
      if (!edit) { setStatus("注釈・切り抜き・回転がありません"); return; }
      if (!window.confirm("注釈を画像に焼き込みます。\n\n・この画像は、注釈を重ねた新しい PNG に置き換わります。黒塗り・ぼかしの下の元の絵は残りません\n・同じ画像をほかで使っていなければ、元の画像は文書から消えます\n・焼き込んだあとも、文書の編集画面で Ctrl+Z を押せば、焼き込む前に戻せます\n\n続けますか?")) return;
      try {
        setStatus("書き出しています…");
        const dataUrl = "data:" + mime + ";base64," + F.bytesToBase64(bytes);
        const svg = F.imageEditSvg(edit, dataUrl, {});
        const crop = edit.crop || { w: edit.w, h: edit.h };
        const turned = edit.rot === 90 || edit.rot === 270;
        const W = Math.round(turned ? crop.h : crop.w), H = Math.round(turned ? crop.w : crop.h);
        if (W * H > 120e6) throw new Error("画像が大きすぎます");
        const image = new Image();
        image.src = "data:image/svg+xml;base64," + F.bytesToBase64(new TextEncoder().encode(svg));
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = W;
        canvas.height = H;
        canvas.getContext("2d").drawImage(image, 0, 0, W, H);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        if (!blob) throw new Error("PNG にできませんでした");
        const base = String(options.name || "image").replace(/\.[^.]+$/, "");
        finish({ baked: { bytes: new Uint8Array(await blob.arrayBuffer()), name: base + "-edited.png" } });
      } catch (error) {
        setStatus("確定できませんでした: " + (error?.message || error));
      }
    }
    function setStatus(text) {
      status.textContent = text;
    }

    function onKey(event) {
      if (!root.isConnected) return;
      if (event.target.closest?.(".ime-text")) return;
      const key = event.key;
      // 文書へは何も渡さない(後ろの画面は inert だが、文書全体のキー処理は document で受けている)。
      event.stopPropagation();
      const mod = event.ctrlKey || event.metaKey;
      if (mod && key.toLowerCase() === "z") { event.preventDefault(); event.stopPropagation(); if (event.shiftKey) doRedo(); else doUndo(); return; }
      if (mod && key.toLowerCase() === "y") { event.preventDefault(); event.stopPropagation(); doRedo(); return; }
      if (key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (cropMode()) setTool("select");
        else cancel();
        return;
      }
      if (key === "Enter" && cropMode()) { event.preventDefault(); event.stopPropagation(); applyCrop(); return; }
      if ((key === "Delete" || key === "Backspace") && state.selected >= 0) { event.preventDefault(); event.stopPropagation(); deleteSelected(); return; }
      if (key === "Tab") {
        // 画面の外(inert の文書)へ出ない。
        const items = [...root.querySelectorAll("button:not([disabled])")];
        if (!items.length) return;
        const index = items.indexOf(document.activeElement);
        const next = event.shiftKey ? (index <= 0 ? items.length - 1 : index - 1) : (index === items.length - 1 ? 0 : index + 1);
        event.preventDefault();
        items[next].focus();
        return;
      }
      if (!mod && !event.altKey && key.length === 1 && !(document.activeElement && document.activeElement.tagName === "BUTTON" && key === " ")) {
        const found = TOOLS.find((item) => item.key === key.toUpperCase());
        if (found) { event.preventDefault(); setTool(found.tool); }
      }
    }
    // window の捕捉(capture)で受ける。文書側のキー処理(Ctrl+Z の Undo など)より先に止めるため(作図の編集画面と同じ)。
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", paint);

    paint();
    root.focus({ preventScroll: true });
    return { close: () => finish(null) };
  }

  return { open };
})();
