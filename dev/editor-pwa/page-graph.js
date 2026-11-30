// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// ページのつながりの図(ユーザー指示「1・2・3 全部欲しい」の 1。v341)。エディタだけ(ユーザーが選んだ)。
// 形の理由は HANDOVER §4.51。
window.PageGraph = (() => {
  "use strict";

  function graphOf(pages, edges) {
    const nodes = pages.map((page) => ({ id: page.id, title: String(page.title || "").trim() || "Untitled", degree: 0 }));
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const links = new Map();
    edges.forEach((edge) => {
      const from = edge.from?.id ?? edge.from;
      if (!byId.has(from) || !byId.has(edge.to) || from === edge.to) return;
      const [a, b] = from < edge.to ? [from, edge.to] : [edge.to, from];
      const key = a + "\n" + b;
      if (!links.has(key)) links.set(key, { a, b, parent: false });
      if (edge.kind === "page-block") links.get(key).parent = true;
    });
    links.forEach((link) => {
      byId.get(link.a).degree += 1;
      byId.get(link.b).degree += 1;
    });
    return { nodes, links: [...links.values()] };
  }

  // 毎回同じ並びになる(乱数を使わない)。
  // 外枠は 1.8 倍までしか広げない(ページが少ないときに散らばりすぎないように)。
  // どこともつながらないページは、ばねで置くと遠くへ飛んでほかが小さく固まったので、下の段に並べる。
  const LONE_ROW_HEIGHT = 56;
  const LONE_SLOT_WIDTH = 120;
  const LAYOUT_PAIR_BUDGET = 12000000;
  const LAYOUT_MIN_STEPS = 20;
  function layout(graph, { width = 800, height = 520, margin = 48, iterations = 300 } = {}) {
    const at = new Map();
    const linked = graph.nodes.filter((node) => node.degree > 0);
    const lone = graph.nodes.filter((node) => node.degree === 0);
    const perRow = Math.max(1, Math.floor((width - 2 * margin) / LONE_SLOT_WIDTH) + 1);
    const loneRows = Math.ceil(lone.length / perRow);
    const top = margin;
    const bottom = height - margin - (linked.length ? loneRows * LONE_ROW_HEIGHT : 0);
    const cx = width / 2;
    const cy = linked.length ? (top + bottom) / 2 : height / 2;
    const count = linked.length;
    if (count) {
      const radius = Math.min(width - 2 * margin, bottom - top) / 2;
      linked.forEach((node, index) => {
        const angle = (2 * Math.PI * index) / count - Math.PI / 2;
        at.set(node.id, { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) });
      });
      const k = Math.min(140, 0.6 * Math.sqrt(((width - 2 * margin) * Math.max(1, bottom - top)) / count));
      // ばねの計算は全部の組(ページ数の2乗)を見るので、回数を「組の数 × 回数 ≤ LAYOUT_PAIR_BUDGET」に抑える。上限が無いと 2000 ページで約 34 秒固まった(v346)。
      // 置き場所は配列(番号で引く)で持つ(Map を引く手間も、組の数だけかかる)。
      const pairs = (count * (count - 1)) / 2;
      const steps = Math.min(iterations, Math.max(LAYOUT_MIN_STEPS, Math.floor(LAYOUT_PAIR_BUDGET / Math.max(1, pairs))));
      const xs = new Float64Array(count);
      const ys = new Float64Array(count);
      const indexOf = new Map(linked.map((node, index) => [node.id, index]));
      linked.forEach((node, index) => {
        const p = at.get(node.id);
        xs[index] = p.x;
        ys[index] = p.y;
      });
      const ends = graph.links.map((link) => [indexOf.get(link.a), indexOf.get(link.b)]).filter(([a, b]) => a !== undefined && b !== undefined);
      const mx = new Float64Array(count);
      const my = new Float64Array(count);
      let temperature = Math.min(width, height) / 8;
      const cool = temperature / (steps + 1);
      for (let step = 0; step < steps && count > 1; step += 1) {
        mx.fill(0);
        my.fill(0);
        for (let i = 0; i < count; i += 1) {
          for (let j = i + 1; j < count; j += 1) {
            let dx = xs[i] - xs[j];
            let dy = ys[i] - ys[j];
            let distance = Math.hypot(dx, dy);
            if (distance < 0.01) { dx = 0.01 * (i - j); dy = 0.01; distance = Math.hypot(dx, dy); }
            const push = (k * k) / distance;
            const fx = (dx / distance) * push;
            const fy = (dy / distance) * push;
            mx[i] += fx; my[i] += fy;
            mx[j] -= fx; my[j] -= fy;
          }
        }
        ends.forEach(([a, b]) => {
          const dx = xs[a] - xs[b];
          const dy = ys[a] - ys[b];
          const distance = Math.max(0.01, Math.hypot(dx, dy));
          const pull = (distance * distance) / k;
          const fx = (dx / distance) * pull;
          const fy = (dy / distance) * pull;
          mx[a] -= fx; my[a] -= fy;
          mx[b] += fx; my[b] += fy;
        });
        // まん中へ少し引く(つながっていない組どうしが離れすぎないように)
        for (let i = 0; i < count; i += 1) {
          mx[i] += (cx - xs[i]) * 0.05;
          my[i] += (cy - ys[i]) * 0.05;
          const length = Math.max(0.01, Math.hypot(mx[i], my[i]));
          const limit = Math.min(length, temperature);
          xs[i] += (mx[i] / length) * limit;
          ys[i] += (my[i] / length) * limit;
        }
        temperature -= cool;
      }
      linked.forEach((node, index) => at.set(node.id, { x: xs[index], y: ys[index] }));
      let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity];
      for (let i = 0; i < count; i += 1) {
        minX = Math.min(minX, xs[i]); maxX = Math.max(maxX, xs[i]);
        minY = Math.min(minY, ys[i]); maxY = Math.max(maxY, ys[i]);
      }
      const scale = Math.min(1.8, (width - 2 * margin) / Math.max(1, maxX - minX), Math.max(1, bottom - top) / Math.max(1, maxY - minY));
      const midX = (minX + maxX) / 2;
      const midY = (minY + maxY) / 2;
      at.forEach((p) => {
        p.x = cx + (p.x - midX) * scale;
        p.y = cy + (p.y - midY) * scale;
      });
    }
    const loneTop = count ? bottom + LONE_ROW_HEIGHT * 0.9 : cy - ((loneRows - 1) * LONE_ROW_HEIGHT) / 2;
    lone.forEach((node, index) => {
      const row = Math.floor(index / perRow);
      const inRow = Math.min(perRow, lone.length - row * perRow);
      const column = index % perRow;
      at.set(node.id, { x: cx + (column - (inRow - 1) / 2) * LONE_SLOT_WIDTH, y: loneTop + row * LONE_ROW_HEIGHT });
    });
    return at;
  }

  const LABEL_MAX = 16;
  function escapeXml(text) {
    return String(text).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }
  function radiusOf(node) {
    return 7 + Math.min(9, 2.4 * Math.sqrt(node.degree));
  }

  function svgOf(graph, at, { width = 800, height = 520, currentId = null } = {}) {
    const lines = graph.links.map((link) => {
      const p = at.get(link.a);
      const q = at.get(link.b);
      return '<line class="page-graph-link' + (link.parent ? " is-parent" : "") + '" x1="' + p.x.toFixed(1) + '" y1="' + p.y.toFixed(1)
        + '" x2="' + q.x.toFixed(1) + '" y2="' + q.y.toFixed(1) + '"/>';
    }).join("");
    const points = graph.nodes.map((node) => {
      const p = at.get(node.id);
      const r = radiusOf(node);
      const chars = [...node.title];
      const label = chars.length > LABEL_MAX ? chars.slice(0, LABEL_MAX).join("") + "…" : node.title;
      return '<g class="page-graph-node' + (node.id === currentId ? " is-current" : "") + '" data-page-id="' + escapeXml(node.id) + '" tabindex="0" role="button" aria-label="'
        + escapeXml(node.title + "(つながり " + node.degree + ")") + '"><title>' + escapeXml(node.title) + "</title>"
        + '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + r.toFixed(1) + '"/>'
        + '<text x="' + p.x.toFixed(1) + '" y="' + (p.y + r + 14).toFixed(1) + '" text-anchor="middle">' + escapeXml(label) + "</text></g>";
    }).join("");
    return '<svg class="page-graph-svg" viewBox="0 0 ' + width + " " + height + '" role="group" aria-label="ページのつながり">' + lines + points + "</svg>";
  }

  return Object.freeze({ graphOf, layout, svgOf, radiusOf });
})();
