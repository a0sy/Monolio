// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// ---- タブの外枠(Issue #356) ----
// ユーザー指示(2026-12-03)「タブで複数の HTML ファイルを開ける機能が欲しい」「HTML をアプリにドラッグしたらタブで開き、タブをドラッグして窓の外へ出したら、
// そのタブが別の窓で立ち上がる、というよくある形」。
// ユーザー指示(2026-12-03)「アプリ版と PWA 版で大きな差分を作りたくない。差分が小さくなる仕組みにしてほしい」: この外枠はブラウザ版とデスクトップ版で同じ。
// 違うのは、窓を作る・OS から落としたファイルを受ける・窓を閉じるときの確かめ、の3つだけ。
// 文書ごとに index.html を1つの iframe で開く(app.js は「開いている文書は1つ」の作りのまま使える)。
(function () {
  "use strict";

  const tauri = window.__TAURI__ || null;
  const desktop = tauri?.core || null;
  // 窓ごとの知らせだけを受ける(全体の listen だと、ほかの窓に落としたファイル・ほかの窓あての開く要求まで受ける)。
  const currentWindow = tauri?.webviewWindow?.getCurrentWebviewWindow?.() || null;
  const listEl = document.querySelector("#tab-list");
  const stripEl = document.querySelector("#tab-strip");
  const framesEl = document.querySelector("#tab-frames");
  const newButton = document.querySelector("#tab-new");
  const hintEl = document.querySelector("#tab-drop-hint");

  const tabs = [];
  let activeId = null;
  const windowId = randomId();
  // 窓が重なっているときに、タブを落とした先の窓を1つに決める手がかり(いちばん最近に使った窓が上にあるとみる)。
  let focusedAt = document.hasFocus() ? Date.now() : 0;
  window.addEventListener("focus", () => { focusedAt = Date.now(); });

  function randomId() {
    return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }

  function tabById(id) {
    return tabs.find((tab) => tab.id === id) || null;
  }

  function tabOfWindow(win) {
    return tabs.find((tab) => tab.frame.contentWindow === win) || null;
  }

  function activeTab() {
    return tabById(activeId);
  }

  // ---- タブを作る・切り替える・閉じる ----
  // source: { kind: "blank" } | { kind: "file", text, name, handle, path, lastModified } | { kind: "transfer", payload }
  function createTab(source = { kind: "blank" }, { index = tabs.length, activate = true } = {}) {
    const tab = { id: randomId(), api: null, info: { label: "", windowTitle: "Monolio", dirty: false, blank: true } };
    tab.ready = new Promise((resolve) => { tab.resolveReady = resolve; });
    tab.frame = document.createElement("iframe");
    tab.frame.className = "tab-frame";
    tab.frame.title = "文書";
    tab.frame.hidden = true;
    tab.frame.src = "./index.html";
    tab.el = tabElement(tab);
    tabs.splice(Math.max(0, Math.min(index, tabs.length)), 0, tab);
    framesEl.appendChild(tab.frame);
    renderStrip();
    if (activate) activateTab(tab.id);
    tab.loaded = tab.ready.then((api) => applySource(api, source)).catch((error) => {
      console.error(error);
      return false;
    });
    return tab;
  }

  async function applySource(api, source) {
    if (source.kind === "file") return api.openFromHost(source);
    if (source.kind === "transfer") return api.importTransfer(source.payload);
    return true;
  }

  // 何も書いていない・ファイルでもない今のタブは、作り直さずにそこで開く(アプリを立ち上げた直後に開くと、空のタブが残らないように)。
  async function openInTab(source) {
    const current = activeTab();
    if (current?.api && current.info.blank && !current.busy) {
      current.busy = true;
      try {
        return await applySource(current.api, source);
      } finally {
        current.busy = false;
      }
    }
    return createTab(source).loaded;
  }

  function activateTab(id) {
    const tab = tabById(id);
    if (!tab) return;
    activeId = id;
    tabs.forEach((item) => {
      const on = item === tab;
      item.frame.hidden = !on;
      item.el.setAttribute("aria-selected", String(on));
      item.el.tabIndex = on ? 0 : -1;
    });
    document.title = tab.info.windowTitle || "Monolio";
    tab.el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    // 切り替えたタブで、そのまま打てるように。
    tab.ready.then((api) => { if (activeId === tab.id) api.focus(); });
  }

  async function closeTab(id) {
    const tab = tabById(id);
    if (!tab || tab.closing) return false;
    tab.closing = true;
    try {
      if (tab.api && !(await tab.api.confirmClose())) return false;
    } finally {
      tab.closing = false;
    }
    removeTab(tab);
    return true;
  }

  function removeTab(tab) {
    const index = tabs.indexOf(tab);
    if (index < 0) return;
    tabs.splice(index, 1);
    tab.el.remove();
    tab.frame.remove();
    refreshHints();
    if (activeId === tab.id) {
      const next = tabs[Math.min(index, tabs.length - 1)];
      activeId = null;
      if (next) activateTab(next.id);
    }
    renderStrip();
    syncUnsaved();
    if (!tabs.length) lastTabClosed();
  }

  // ブラウザのタブと同じく、最後のタブを閉じたら窓も閉じる。閉じられない窓(ブラウザで直に開いた窓)は、空のタブを1つ出す。
  function lastTabClosed() {
    if (currentWindow) {
      Promise.resolve(desktop.invoke("set_unsaved", { unsaved: false }))
        .then(() => currentWindow.close())
        .catch(() => createTab());
      return;
    }
    window.close();
    setTimeout(() => { if (!tabs.length) createTab(); }, 300);
  }

  function cycleTab(step) {
    if (tabs.length < 2) return;
    const index = tabs.indexOf(activeTab());
    activateTab(tabs[(index + step + tabs.length) % tabs.length].id);
  }

  function runShortcut(action) {
    if (action === "new") createTab();
    else if (action === "close" && activeId) closeTab(activeId);
    else if (action === "next") cycleTab(1);
    else if (action === "prev") cycleTab(-1);
  }

  function shortcutOf(event) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key === "Tab") return event.shiftKey ? "prev" : "next";
    if (key === "PageDown" && !event.shiftKey) return "next";
    if (key === "PageUp" && !event.shiftKey) return "prev";
    if (key === "t" && !event.shiftKey) return "new";
    if (key === "w" && !event.shiftKey) return "close";
    return null;
  }

  document.addEventListener("keydown", (event) => {
    const action = shortcutOf(event);
    if (!action) return;
    event.preventDefault();
    runShortcut(action);
  });

  // ---- タブの帯 ----
  function tabElement(tab) {
    const el = document.createElement("div");
    el.className = "tab";
    el.setAttribute("role", "tab");
    el.dataset.tabId = tab.id;
    const dirty = document.createElement("span");
    dirty.className = "tab-dirty";
    dirty.hidden = true;
    dirty.title = "保存していない変更があります";
    const title = document.createElement("span");
    title.className = "tab-title";
    const close = document.createElement("button");
    close.type = "button";
    close.className = "tab-close";
    close.title = "タブを閉じる(Ctrl+W)";
    close.setAttribute("aria-label", "タブを閉じる");
    close.textContent = "×";
    close.addEventListener("click", (event) => {
      event.stopPropagation();
      closeTab(tab.id);
    });
    el.append(dirty, title, close);
    el.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.target.closest(".tab-close")) return;
      activateTab(tab.id);
      startTabDrag(tab, event);
    });
    // 中ボタンで閉じる(ブラウザのタブと同じ)。
    el.addEventListener("auxclick", (event) => {
      if (event.button !== 1) return;
      event.preventDefault();
      closeTab(tab.id);
    });
    el.addEventListener("keydown", (event) => {
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        cycleTab(event.key === "ArrowRight" ? 1 : -1);
        activeTab()?.el.focus();
      }
    });
    return el;
  }

  // カーソルを置いたときの名前。同じ名前のタブがほかにあるときだけ、見分けるために場所を添える(2026-12-03 ユーザー指示「基本は題名を出せばよく、同じ名前が重なるときは、場所などの情報も追加で出してほしい」)。
  function refreshHints() {
    for (const tab of tabs) {
      const label = tab.info.label || "Untitled";
      const shared = tab.info.path && tabs.some((other) => other !== tab && (other.info.label || "Untitled") === label);
      tab.el.title = (tab.info.dirty ? "● " : "") + label + (shared ? "\n" + tab.info.path : "");
    }
  }

  function renderTab(tab) {
    const label = tab.info.label || "Untitled";
    const title = tab.el.querySelector(".tab-title");
    if (title.textContent !== label) title.textContent = label;
    refreshHints();
    tab.el.querySelector(".tab-dirty").hidden = !tab.info.dirty;
    tab.el.classList.toggle("is-dirty", Boolean(tab.info.dirty));
  }

  function renderStrip() {
    tabs.forEach((tab, index) => {
      renderTab(tab);
      if (listEl.children[index] !== tab.el) listEl.insertBefore(tab.el, listEl.children[index] || null);
    });
  }

  newButton.addEventListener("click", () => createTab());
  stripEl.addEventListener("dblclick", (event) => {
    if (event.target === stripEl || event.target === listEl) createTab();
  });

  // ---- 保存していない変更(窓を閉じるときの確かめ) ----
  let unsavedSent = null;
  function syncUnsaved() {
    const unsaved = tabs.some((tab) => tab.info.dirty);
    if (!desktop || unsavedSent === unsaved) return;
    unsavedSent = unsaved;
    Promise.resolve(desktop.invoke("set_unsaved", { unsaved })).catch(() => {});
  }

  function flushAllDrafts() {
    tabs.forEach((tab) => { try { tab.api?.flushDraft(); } catch { /* 閉じかけのタブ */ } });
  }

  window.addEventListener("beforeunload", (event) => {
    if (!tabs.some((tab) => tab.info.dirty)) return;
    // 確認で「閉じる」を選んでも、次に開いたときに戻せるよう、閉じる前に待っている控えを書いておく(app.js と同じ)。
    flushAllDrafts();
    event.preventDefault();
    event.returnValue = "";
  });

  // ---- 文書の側(app.js)から使う窓口 ----
  window.monolioTabs = {
    hosts(win) {
      return Boolean(tabOfWindow(win));
    },
    attach(win, api) {
      const tab = tabOfWindow(win);
      if (!tab) return;
      tab.api = api;
      tab.resolveReady(api);
    },
    update(win, info) {
      const tab = tabOfWindow(win);
      if (!tab) return;
      tab.info = { ...tab.info, ...info };
      renderTab(tab);
      if (tab.id === activeId) document.title = tab.info.windowTitle || "Monolio";
      syncUnsaved();
    },
    openInNewTab(source) {
      return createTab({ kind: "file", ...source }).loaded;
    },
    newTab() {
      createTab();
    },
    shortcut(action) {
      runShortcut(action);
    },
    shortcutOf,
    // 未保存の控えの知らせは、窓に1回だけ(タブを足すたびに出さない)。
    claimDraftNotice() {
      if (draftNoticeClaimed) return false;
      draftNoticeClaimed = true;
      return true;
    },
    // ほかのタブ・窓ですでに開いているファイルなら、そちらへ切り替えて true(2026-12-03 ユーザー決定「同じファイルを2か所で開こうとしたら、
    // すでに開いているタブ・窓へ切り替え、2つ目は開かない」)。
    focusOpened(file, win) {
      return focusOpenedFile(file, tabOfWindow(win));
    },
    isDesktop: Boolean(desktop),
  };
  let draftNoticeClaimed = false;

  async function sameFileTab(file, except = null) {
    for (const tab of tabs) {
      if (tab === except || !tab.api) continue;
      try {
        if (await tab.api.isSameFile(file)) return tab;
      } catch {
        // 閉じかけのタブ
      }
    }
    return null;
  }

  async function focusOpenedFile(file, from) {
    if (!file?.path && !file?.handle) return false;
    const here = await sameFileTab(file, from);
    if (here) {
      activateTab(here.id);
      return true;
    }
    return askOtherWindows("find", { path: file.path || null, handle: file.handle || null }, 250).then((replies) => replies.length > 0);
  }

  function focusThisWindow() {
    if (currentWindow) {
      Promise.resolve(currentWindow.unminimize?.()).catch(() => {});
      Promise.resolve(currentWindow.setFocus?.()).catch(() => {});
    } else {
      window.focus();
    }
  }

  // ---- 窓どうしのやりとり(BroadcastChannel) ----
  // 同じ出どころの窓どうしで届く。デスクトップ版の窓どうしも同じ出どころ(tauri://localhost など)なので、ブラウザ版と同じ仕組みで済む。
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("monolio-tabs") : null;
  const waiting = new Map();

  function post(message) {
    if (!channel) return false;
    try {
      channel.postMessage({ ...message, from: windowId });
      return true;
    } catch {
      // ファイルの手がかり(FileSystemFileHandle)を渡せないブラウザでは、手がかりを外して送り直す。
      try {
        const { handle, ...rest } = message;
        channel.postMessage({ ...rest, from: windowId });
        return true;
      } catch {
        return false;
      }
    }
  }

  function askOtherWindows(type, body, waitMs) {
    const requestId = randomId();
    return new Promise((resolve) => {
      const replies = [];
      waiting.set(requestId, replies);
      if (!post({ type, requestId, ...body })) {
        waiting.delete(requestId);
        resolve([]);
        return;
      }
      setTimeout(() => {
        waiting.delete(requestId);
        resolve(replies);
      }, waitMs);
    });
  }

  function reply(message, body) {
    post({ type: "reply", requestId: message.requestId, to: message.from, ...body });
  }

  channel?.addEventListener("message", async (event) => {
    const message = event.data || {};
    if (message.to && message.to !== windowId) return;
    if (message.type === "reply") {
      waiting.get(message.requestId)?.push(message);
      return;
    }
    if (message.type === "find") {
      const tab = await sameFileTab({ path: message.path, handle: message.handle });
      if (!tab) return;
      activateTab(tab.id);
      focusThisWindow();
      reply(message, {});
      return;
    }
    if (message.type === "where") {
      const index = await stripIndexAtScreen(message.screenX, message.screenY);
      if (index !== null) reply(message, { index, focusedAt });
      return;
    }
    if (message.type === "claim") {
      const pending = outgoing.get(message.transferId);
      if (pending) sendTransfer(message.transferId, pending, message.from, tabs.length);
      return;
    }
    if (message.type === "take") {
      receiveTransfer(message);
      return;
    }
    if (message.type === "ack") {
      finishTransfer(message.transferId);
    }
  });

  // ---- タブを動かす(帯の中で並べ替える・窓の外へ出す・ほかの窓へ移す) ----
  // 2026-12-03 ユーザー決定: ほかの窓のタブの帯へ落としたタブは、その窓へ移す。元に戻す(Undo)の履歴も持っていく。
  const DRAG_START_PX = 6;
  function startTabDrag(tab, down) {
    const el = tab.el;
    const pointerId = down.pointerId;
    let moved = false;
    let outside = false;
    try {
      el.setPointerCapture(pointerId);
    } catch {
      return;
    }
    const move = (event) => {
      if (!moved && Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) < DRAG_START_PX) return;
      if (!moved) el.classList.add("is-dragging");
      moved = true;
      // 窓の外へ出たか。窓の中の文書の上へ下ろしたときは、何もせずに戻す(ブラウザと違い、窓の中では切り離さない)。
      outside = event.clientX < 0 || event.clientY < 0 || event.clientX > window.innerWidth || event.clientY > window.innerHeight;
      el.classList.toggle("is-detaching", outside);
      if (!outside) reorderAt(tab, event.clientX);
    };
    const finish = (event, cancelled) => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
      el.classList.remove("is-dragging", "is-detaching");
      try { el.releasePointerCapture(pointerId); } catch { /* 外れている */ }
      if (!cancelled && moved && outside) dropOutside(tab, event.screenX, event.screenY);
    };
    const up = (event) => finish(event, false);
    const cancel = (event) => finish(event, true);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", cancel);
  }

  function reorderAt(tab, clientX) {
    const others = tabs.filter((item) => item !== tab);
    let index = others.findIndex((item) => {
      const rect = item.el.getBoundingClientRect();
      return clientX < rect.left + rect.width / 2;
    });
    if (index < 0) index = others.length;
    if (tabs.indexOf(tab) === index) return;
    tabs.splice(tabs.indexOf(tab), 1);
    tabs.splice(index, 0, tab);
    renderStrip();
  }

  // 帯の画面上の位置。窓の枠の厚みは、外と内の大きさの差から見積もる(ブラウザは窓の画面上の位置を、枠の外側で返す)。
  function stripScreenRect() {
    const border = Math.max(0, (window.outerWidth - window.innerWidth) / 2);
    const top = window.screenY + Math.max(0, window.outerHeight - window.innerHeight - border);
    const left = window.screenX + border;
    const rect = stripEl.getBoundingClientRect();
    return { left: left + rect.left, right: left + rect.right, top: top + rect.top, bottom: top + rect.bottom };
  }

  // 帯の上(上下に少し余裕を持たせる)なら、落とした所の並びの番号。
  const STRIP_SLACK_PX = 16;
  async function stripIndexAtScreen(screenX, screenY) {
    if (document.visibilityState === "hidden") return null;
    const rect = stripScreenRect();
    if (screenX < rect.left || screenX > rect.right || screenY < rect.top - STRIP_SLACK_PX || screenY > rect.bottom + STRIP_SLACK_PX) return null;
    const x = screenX - rect.left;
    const index = tabs.findIndex((tab) => {
      const box = tab.el.getBoundingClientRect();
      return x < box.left + box.width / 2;
    });
    return index < 0 ? tabs.length : index;
  }

  const outgoing = new Map();
  const TRANSFER_TIMEOUT_MS = 20000;

  async function dropOutside(tab, screenX, screenY) {
    if (!tab.api || tab.moving) return;
    const replies = await askOtherWindows("where", { screenX, screenY }, 200);
    const target = replies.sort((a, b) => b.focusedAt - a.focusedAt)[0];
    if (!target && tabs.length < 2) return;
    tab.moving = true;
    // 渡し終わるまで、元のタブでは打てないようにする(渡した後の打鍵が、どちらにも残らないように)。
    tab.frame.inert = true;
    let payload;
    try {
      payload = await tab.api.exportTransfer();
    } catch (error) {
      console.error(error);
      tab.frame.inert = false;
      tab.moving = false;
      return;
    }
    const transferId = randomId();
    const pending = { tab, payload };
    outgoing.set(transferId, pending);
    pending.timer = setTimeout(() => failTransfer(transferId), TRANSFER_TIMEOUT_MS);
    if (target) {
      sendTransfer(transferId, pending, target.from, target.index);
      return;
    }
    if (!(await openTransferWindow(transferId, screenX, screenY))) failTransfer(transferId);
  }

  async function openTransferWindow(transferId, screenX, screenY) {
    const width = window.outerWidth;
    const height = window.outerHeight;
    const left = Math.round(screenX - 120);
    const top = Math.round(screenY - 18);
    if (desktop) {
      try {
        await desktop.invoke("open_tab_window", { transfer: transferId, x: left, y: top, width, height });
        return true;
      } catch (error) {
        console.error(error);
        return false;
      }
    }
    const opened = window.open("./tabs.html?transfer=" + encodeURIComponent(transferId), "_blank",
      "popup,left=" + left + ",top=" + top + ",width=" + width + ",height=" + height);
    return Boolean(opened);
  }

  function sendTransfer(transferId, pending, to, index) {
    if (pending.sent) return;
    pending.sent = true;
    post({ type: "take", to, transferId, index, payload: pending.payload });
  }

  function failTransfer(transferId) {
    const pending = outgoing.get(transferId);
    if (!pending) return;
    outgoing.delete(transferId);
    clearTimeout(pending.timer);
    pending.tab.frame.inert = false;
    pending.tab.moving = false;
    pending.tab.api?.notice("タブをほかの窓へ移せませんでした。このタブはそのまま残しています", "warn");
  }

  async function finishTransfer(transferId) {
    const pending = outgoing.get(transferId);
    if (!pending) return;
    outgoing.delete(transferId);
    clearTimeout(pending.timer);
    try {
      await pending.tab.api.releaseAfterTransfer();
    } catch {
      // 閉じかけのタブ
    }
    removeTab(pending.tab);
  }

  const incoming = new Set();
  async function receiveTransfer(message) {
    if (incoming.has(message.transferId)) return;
    incoming.add(message.transferId);
    const tab = createTab({ kind: "transfer", payload: message.payload }, { index: Number.isInteger(message.index) ? message.index : tabs.length });
    const ok = await tab.loaded;
    if (ok === false) {
      removeTab(tab);
      return;
    }
    focusThisWindow();
    post({ type: "ack", to: message.from, transferId: message.transferId });
  }

  // ---- ファイルを落とす(帯の上) ----
  // 帯は文書の外の枠なので、#347 の決まりと同じ: 1つの Monolio の文書なら開き、それ以外は今のタブのカーソルの所へ添付。
  function showStripHint(clientX, clientY, open) {
    hintEl.textContent = open ? "開く" : "添付";
    hintEl.classList.toggle("is-open", open);
    hintEl.hidden = false;
    const width = hintEl.offsetWidth;
    const left = clientX + 16 + width > window.innerWidth - 4 ? clientX - 12 - width : clientX + 16;
    hintEl.style.left = Math.max(4, left) + "px";
    hintEl.style.top = (clientY + 18) + "px";
  }

  function hideStripHint() {
    hintEl.hidden = true;
  }

  const isHtmlName = (name) => /\.html?$/i.test(String(name || ""));
  const hasFiles = (transfer) => Boolean(transfer && [...transfer.types].includes("Files"));

  stripEl.addEventListener("dragover", (event) => {
    if (!hasFiles(event.dataTransfer)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    const items = [...event.dataTransfer.items].filter((item) => item.kind === "file");
    showStripHint(event.clientX, event.clientY, items.length === 1 && items[0].type === "text/html");
  });
  stripEl.addEventListener("dragleave", (event) => {
    if (!stripEl.contains(event.relatedTarget)) hideStripHint();
  });
  stripEl.addEventListener("drop", (event) => {
    if (!hasFiles(event.dataTransfer)) return;
    event.preventDefault();
    hideStripHint();
    if (desktop) return;
    const files = [...event.dataTransfer.files];
    activeTab()?.ready.then((api) => api.dropOnFrame(files));
  });

  // ---- デスクトップ版: 外から渡された文書・OS から落としたファイル・窓を閉じる ----
  let desktopDragPaths = [];
  function onDesktopDrag(kind, payload) {
    const tab = activeTab();
    if (!tab?.api) return;
    if (kind === "leave") {
      hideStripHint();
      tab.api.desktopDrag("leave", payload);
      return;
    }
    if (Array.isArray(payload?.paths)) desktopDragPaths = payload.paths.map(String);
    const scale = window.devicePixelRatio || 1;
    const x = Number(payload?.position?.x || 0) / scale;
    const y = Number(payload?.position?.y || 0) / scale;
    const frameRect = tab.frame.getBoundingClientRect();
    const onStrip = y < frameRect.top;
    // 位置は文書の枠の中の位置に直して渡す(物理ピクセルのまま。app.js の desktopDropPoint が直す)。
    const local = { ...payload, paths: kind === "drop" ? payload?.paths : desktopDragPaths, position: { x: (x - frameRect.left) * scale, y: (y - frameRect.top) * scale }, onFrame: onStrip };
    if (kind === "drop") {
      hideStripHint();
      desktopDragPaths = [];
      tab.api.desktopDrag("drop", local);
      return;
    }
    if (onStrip) {
      tab.api.desktopDrag("leave", payload);
      showStripHint(x, y, desktopDragPaths.length === 1 && isHtmlName(desktopDragPaths[0]));
      return;
    }
    hideStripHint();
    tab.api.desktopDrag("over", local);
  }

  let requestQueue = Promise.resolve();
  function openRequestedDocument() {
    requestQueue = requestQueue.then(async () => {
      try {
        const opened = await desktop.invoke("take_requested_document", { open: true });
        if (!opened) return;
        focusThisWindow();
        if (await focusOpenedFile({ path: opened.path })) return;
        await openInTab({ kind: "file", text: opened.contents, name: opened.name, path: opened.path, lastModified: opened.stamp ?? null });
      } catch (error) {
        activeTab()?.api?.notice("渡された文書を開けませんでした: " + String(error?.message || error), "warn");
      }
    });
    return requestQueue;
  }

  if (currentWindow) {
    const listen = (name, handler) => Promise.resolve(currentWindow.listen(name, handler)).catch(() => {});
    listen("monolio-open-request", () => { openRequestedDocument(); });
    listen("tauri://drag-enter", (event) => onDesktopDrag("over", event.payload));
    listen("tauri://drag-over", (event) => onDesktopDrag("over", event.payload));
    listen("tauri://drag-leave", (event) => onDesktopDrag("leave", event.payload));
    listen("tauri://drag-drop", (event) => onDesktopDrag("drop", event.payload));
    // 未保存のまま × を押したとき: 確認の画面が出ている間に、待っている控えを書いておく(beforeunload と同じ)。
    listen("monolio-close-request", () => { flushAllDrafts(); });
  }

  // ---- 立ち上げ ----
  const transferId = new URLSearchParams(location.search).get("transfer") || window.__MONOLIO_TRANSFER__ || null;
  if (transferId) {
    // 切り離した窓: 元の窓にタブの中身を頼む。届かなかったら空のタブにする(空の窓を残さない)。
    post({ type: "claim", transferId });
    setTimeout(() => { if (!tabs.length) createTab(); }, TRANSFER_TIMEOUT_MS / 4);
    history.replaceState(null, "", location.pathname);
  } else {
    const first = createTab();
    if (desktop) first.ready.then(() => openRequestedDocument());
  }
})();
