// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// 未保存の控え(落ちたときの復旧)の置き場(IndexedDB)。どこへも送らない(P2: ローカルで完結)。
// 控えの中身は保存と同じ単一HTML(文字列)で持つ。アプリが新しくなった後でも戻せる。
// 見出しと中身は別の入れ物に分ける。起動のたびに一覧を出すので、大きな中身を読まずに済ませる。
// 使えない環境(IndexedDB が無い・止められている)では、どの操作も何もせずに終わる(編集は止めない)。
(function (root) {
  "use strict";
  const DB_NAME = "monolio-drafts";
  const DB_VERSION = 1;
  const META = "meta";
  const BODY = "body";
  let opening = null;

  function open() {
    if (opening) return opening;
    opening = new Promise((resolve) => {
      let request;
      try {
        request = root.indexedDB.open(DB_NAME, DB_VERSION);
      } catch {
        resolve(null);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: "id" });
        if (!db.objectStoreNames.contains(BODY)) db.createObjectStore(BODY, { keyPath: "id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    });
    return opening;
  }

  async function transact(mode, fallback, run) {
    const db = await open();
    if (!db) return fallback;
    return new Promise((resolve) => {
      let request = null;
      let tx;
      try {
        tx = db.transaction([META, BODY], mode);
        request = run(tx.objectStore(META), tx.objectStore(BODY));
      } catch {
        resolve(fallback);
        return;
      }
      tx.oncomplete = () => resolve(request ? request.result : true);
      tx.onerror = () => resolve(fallback);
      tx.onabort = () => resolve(fallback);
    });
  }

  root.DraftStore = Object.freeze({
    available: () => Boolean(root.indexedDB),
    put({ id, title, fileName, updatedAt, html }) {
      return transact("readwrite", false, (meta, body) => {
        meta.put({ id, title, fileName, updatedAt, size: html.length });
        body.put({ id, html });
        return null;
      }).then(Boolean);
    },
    async list() {
      const rows = await transact("readonly", [], (meta) => meta.getAll());
      return (Array.isArray(rows) ? rows : []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    },
    async html(id) {
      const row = await transact("readonly", null, (meta, body) => body.get(id));
      return row && typeof row.html === "string" ? row.html : null;
    },
    remove(id) {
      return transact("readwrite", false, (meta, body) => {
        meta.delete(id);
        body.delete(id);
        return null;
      }).then(Boolean);
    },
  });
})(typeof window !== "undefined" ? window : globalThis);
