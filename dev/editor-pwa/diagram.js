// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// 図(図形・文字・線)のコードを読み、SVG の文字列を描く。設計は docs/diagram-design.md。
// コードが正で、編集画面はこのコードを書き換える操作盤(DESIGN_PRINCIPLES P6)。描く関数は DOM を使わない純粋な関数にし、
// エディタと保存HTMLで同じ SVG を出す(P28)。保存HTMLには描いた結果の SVG だけが入るので、このファイルは保存HTMLに埋め込まない。
// 出す SVG は、ここで検査した数・色・文字(エスケープ済み)だけで組み立てる(開いた文書のコードは何でも入り得るため)。
window.DocumentDiagram = (() => {
  "use strict";

  // ---- 値 ----
  const DEFAULT_SIZE = { w: 120, h: 50 };
  const DEFAULT_FONT_SIZE = 14;
  const MAX_ITEMS = 2000;
  const MAX_COORD = 20000;
  const MARGIN = 20;
  // 線の端を図形から外へ出す長さ。曲がる線が図形に沿って走らないように。
  const STUB = 20;

  // 色の名前は、塗り(薄い)と線(濃い)の組。編集画面の色の一覧と同じ表を使う。
  const PALETTE = {
    gray: { fill: "#F1EFE8", stroke: "#5F5E5A", text: "#2C2C2A" },
    blue: { fill: "#E6F1FB", stroke: "#185FA5", text: "#0C447C" },
    teal: { fill: "#E1F5EE", stroke: "#0F6E56", text: "#085041" },
    green: { fill: "#EAF3DE", stroke: "#3B6D11", text: "#27500A" },
    amber: { fill: "#FAEEDA", stroke: "#854F0B", text: "#633806" },
    red: { fill: "#FCEBEB", stroke: "#A32D2D", text: "#791F1F" },
    purple: { fill: "#EEEDFE", stroke: "#534AB7", text: "#3C3489" },
    coral: { fill: "#FAECE7", stroke: "#993C1D", text: "#712B13" },
    pink: { fill: "#FBEAF0", stroke: "#993556", text: "#72243E" },
  };
  const SHAPES = ["rect", "rounded", "ellipse", "diamond", "triangle", "hexagon", "parallelogram", "trapezoid", "cylinder", "person", "frame", "text",
    "terminator", "predefined", "document", "documents", "manual-input", "manual-op", "off-page", "loop-start", "loop-end", "delay", "display",
    "stored-data", "internal-storage", "merge", "card"];
  const MARKERS = ["none", "arrow", "open", "triangle", "dot", "circle", "diamond", "diamond-open", "box", "bar"];
  const ROUTES = ["straight", "ortho", "elbow-h", "elbow-v", "curve"];
  const SIDES = ["top", "right", "bottom", "left"];

  // ---- コードを読む ----
  // 1行1命令: 名前(引数, …)。引数は "文字"・数・(x, y)・[…]・True/False と、名前=値。# から行末は注釈。
  function tokenize(text) {
    const tokens = [];
    let i = 0;
    while (i < text.length) {
      const c = text[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === "#") break;
      if (c === '"' || c === "'") {
        let j = i + 1, value = "";
        while (j < text.length && text[j] !== c) {
          if (text[j] === "\\" && j + 1 < text.length) {
            const n = text[j + 1];
            value += n === "n" ? "\n" : n;
            j += 2;
          } else value += text[j++];
        }
        if (j >= text.length) throw new Error("文字の閉じ「" + c + "」がありません");
        tokens.push({ t: "str", v: value });
        i = j + 1;
        continue;
      }
      const num = /^-?\d+(\.\d+)?/.exec(text.slice(i));
      if (num) { tokens.push({ t: "num", v: Number(num[0]) }); i += num[0].length; continue; }
      const word = /^[A-Za-z_][A-Za-z0-9_-]*/.exec(text.slice(i));
      if (word) { tokens.push({ t: "word", v: word[0] }); i += word[0].length; continue; }
      if ("()[],=".includes(c)) { tokens.push({ t: c }); i++; continue; }
      throw new Error("読めない文字「" + c + "」");
    }
    return tokens;
  }

  function parseLine(line) {
    const tokens = tokenize(line);
    if (!tokens.length) return null;
    let k = 0;
    const peek = () => tokens[k];
    const take = (type) => {
      const token = tokens[k];
      if (!token || (type && token.t !== type)) throw new Error((type === "word" ? "命令の名前" : "「" + type + "」") + "がありません");
      k++;
      return token;
    };
    const value = () => {
      const token = peek();
      if (!token) throw new Error("値がありません");
      if (token.t === "str" || token.t === "num") { k++; return token.v; }
      if (token.t === "word") {
        k++;
        if (token.v === "True") return true;
        if (token.v === "False") return false;
        if (token.v === "None") return null;
        return token.v;
      }
      if (token.t === "(" || token.t === "[") {
        const close = token.t === "(" ? ")" : "]";
        k++;
        const items = [];
        while (peek() && peek().t !== close) {
          items.push(value());
          if (peek() && peek().t === ",") k++;
          else break;
        }
        take(close);
        return token.t === "(" ? { point: items } : items;
      }
      throw new Error("値がありません");
    };
    const name = take("word").v;
    take("(");
    const args = [];
    const kw = {};
    while (peek() && peek().t !== ")") {
      if (peek().t === "word" && tokens[k + 1]?.t === "=") {
        const key = take("word").v;
        take("=");
        kw[key] = value();
      } else args.push(value());
      if (peek() && peek().t === ",") k++;
      else break;
    }
    take(")");
    if (k < tokens.length) throw new Error("「)」のあとに余計なものがあります");
    return { name, args, kw };
  }

  const finite = (v, lo = -MAX_COORD, hi = MAX_COORD) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
  const isPoint = (v) => v && Array.isArray(v.point) && v.point.length === 2 && v.point.every((n) => typeof n === "number" && Number.isFinite(n));
  const pointOf = (v) => ({ x: finite(v.point[0]), y: finite(v.point[1]) });

  function colorOf(v, part) {
    if (v === null || v === "none") return "none";
    if (typeof v !== "string") return undefined;
    if (/^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(v)) return v;
    if (PALETTE[v]) return PALETTE[v][part];
    return undefined;
  }

  // 図形・線の見た目の欄。名前と、値を確かめる関数。
  const BOX_FIELDS = {
    x: (v) => finite(v), y: (v) => finite(v), w: (v) => finite(v, 1), h: (v) => finite(v, 1),
    shape: (v) => (SHAPES.includes(v) ? v : undefined),
    fill: (v) => colorOf(v, "fill"), stroke: (v) => colorOf(v, "stroke"), color: (v) => colorOf(v, "text"),
    width: (v) => finite(v, 0, 40), dash: (v) => dashOf(v), size: (v) => finite(v, 4, 200),
    bold: (v) => (typeof v === "boolean" ? v : undefined), italic: (v) => (typeof v === "boolean" ? v : undefined),
    align: (v) => (["left", "center", "right"].includes(v) ? v : undefined),
    valign: (v) => (["top", "middle", "bottom"].includes(v) ? v : undefined),
    overflow: (v) => (typeof v === "boolean" ? v : undefined),
    round: (v) => finite(v, 0, 500), rotate: (v) => finite(v, -360, 360), opacity: (v) => finite(v, 0, 1),
    cls: (v) => (typeof v === "string" ? v : undefined),
  };
  const LINE_FIELDS = {
    route: (v) => (ROUTES.includes(v) ? v : undefined),
    start: (v) => (MARKERS.includes(v) ? v : undefined), end: (v) => (MARKERS.includes(v) ? v : undefined),
    color: (v) => colorOf(v, "stroke"), width: (v) => finite(v, 0.5, 40), dash: (v) => dashOf(v),
    round: (v) => finite(v, 0, 200), opacity: (v) => finite(v, 0, 1),
    label: (v) => (typeof v === "string" ? v : undefined), label_at: (v) => finite(v, 0, 1),
    size: (v) => finite(v, 4, 200),
    shift: (v) => (Array.isArray(v) ? v.map((n) => finite(n) ?? 0).slice(0, 8) : finite(v) !== null ? [finite(v)] : undefined),
    via: (v) => (Array.isArray(v) && v.every(isPoint) ? v.map(pointOf).slice(0, 64) : undefined),
    split: (v) => (typeof v === "boolean" ? v : undefined),
    bundle: (v) => (typeof v === "string" ? v : undefined),
    jump: (v) => (["arc", "gap", "none"].includes(v) ? v : undefined),
    cls: (v) => (typeof v === "string" ? v : undefined),
  };

  function dashOf(v) {
    if (v === true) return "6 4";
    if (v === false || v === null || v === "none") return "none";
    if (v === "dot") return "2 3";
    if (typeof v === "string" && /^\d+(\.\d+)?( \d+(\.\d+)?){1,7}$/.test(v)) return v;
    return undefined;
  }

  function readFields(kw, fields, into, problems, line) {
    for (const [key, raw] of Object.entries(kw)) {
      if (!fields[key]) { problems.push({ line, message: "知らない設定「" + key + "」" }); continue; }
      const value = fields[key](raw);
      if (value === undefined || value === null && raw !== null) problems.push({ line, message: "「" + key + "」の値が読めません" });
      else into[key] = value;
    }
  }

  // 端: "id"・"id.side"・"id.side@割合"・(x, y)。
  function endOf(raw, line, problems) {
    if (isPoint(raw)) return { point: pointOf(raw) };
    if (typeof raw !== "string") { problems.push({ line, message: "線の端が読めません" }); return null; }
    const m = /^([^.@]+)(?:\.(top|right|bottom|left))?(?:@(\d+(?:\.\d+)?))?$/.exec(raw);
    if (!m) { problems.push({ line, message: "線の端「" + raw + "」が読めません" }); return null; }
    const end = { id: m[1] };
    if (m[2]) end.side = m[2];
    if (m[3] !== undefined) end.at = Math.min(1, Math.max(0, Number(m[3])));
    return end;
  }

  function parse(code) {
    const model = { canvas: {}, styles: {}, items: [] };
    const problems = [];
    const ids = new Set();
    let autoId = 0;
    const freshId = (prefix) => {
      let id;
      do id = prefix + ++autoId; while (ids.has(id));
      return id;
    };
    String(code || "").split(/\r?\n/).forEach((text, index) => {
      const line = index + 1;
      let call;
      try {
        call = parseLine(text);
      } catch (error) {
        problems.push({ line, message: error.message });
        return;
      }
      if (!call) return;
      if (model.items.length >= MAX_ITEMS) { problems.push({ line, message: "要素が多すぎます" }); return; }
      const { name, args, kw } = call;
      if (name === "canvas") {
        for (const [key, raw] of Object.entries(kw)) {
          if (key === "width" || key === "height") model.canvas[key] = finite(raw, 10);
          else if (key === "grid") model.canvas.grid = finite(raw, 1, 200);
          else if (key === "jump") model.canvas.jump = ["arc", "gap", "none"].includes(raw) ? raw : undefined;
          else problems.push({ line, message: "知らない設定「" + key + "」" });
        }
        return;
      }
      if (name === "style") {
        if (typeof args[0] !== "string") { problems.push({ line, message: "style の名前がありません" }); return; }
        const style = {};
        readFields(kw, { ...BOX_FIELDS, ...LINE_FIELDS }, style, problems, line);
        model.styles[args[0]] = style;
        return;
      }
      if (name === "box" || name === "text") {
        const item = { kind: "box", line };
        let rest = args;
        if (typeof rest[0] === "string" && (rest.length > 1 || name === "box")) {
          item.id = rest[0];
          rest = rest.slice(1);
        }
        if (typeof rest[0] === "string") item.text = rest[0];
        if (name === "text") item.shape = "text";
        readFields(kw, BOX_FIELDS, item, problems, line);
        if (!item.id) item.id = freshId(name === "text" ? "t" : "b");
        if (ids.has(item.id)) problems.push({ line, message: "名前「" + item.id + "」が2回使われています" });
        ids.add(item.id);
        model.items.push(item);
        return;
      }
      if (name === "arrow" || name === "line") {
        if (args.length < 2) { problems.push({ line, message: "線には始まりと終わりが要ります" }); return; }
        const from = endOf(args[0], line, problems);
        const to = endOf(args[1], line, problems);
        if (!from || !to) return;
        const item = { kind: "line", line, from, to, end: name === "arrow" ? "arrow" : "none" };
        if (typeof args[2] === "string") item.label = args[2];
        readFields(kw, LINE_FIELDS, item, problems, line);
        item.id = freshId("l");
        model.items.push(item);
        return;
      }
      problems.push({ line, message: "知らない命令「" + name + "」" });
    });
    return { model, problems };
  }

  // ---- 形を決める ----
  function resolvedBox(item, styles) {
    const style = item.cls && styles[item.cls] ? styles[item.cls] : {};
    const box = { ...style, ...item };
    box.shape = box.shape || "rect";
    const def = box.shape === "text" ? { w: 80, h: 24 } : box.shape === "person" ? { w: 40, h: 70 } : DEFAULT_SIZE;
    box.x = box.x ?? 0;
    box.y = box.y ?? 0;
    box.w = box.w ?? def.w;
    box.h = box.h ?? def.h;
    return box;
  }

  function resolvedLine(item, styles) {
    const style = item.cls && styles[item.cls] ? styles[item.cls] : {};
    const line = { ...style, ...item };
    line.route = line.route || "ortho";
    return line;
  }

  // ---- 図形の形 ----
  // 外形(outline)は箱の左上を原点にした点の並び(曲線は細かく区切る)。絵・線のつく所・文字の入る所を、この1つの形から決める
  // (ユーザー指示「文字が入るエリアを、ただの四角ではなく図形に合わせてほしい。三角は上と下で入る幅が全然違う」2026-12-02)。
  // inner は文字を入れてよい所。飾りの線(定義済み処理の縦線など)や円筒のふたを避けるときだけ外形と別に持つ。
  const ARC_STEPS = 24;
  function arcPoints(cx, cy, rx, ry, from, to, steps = ARC_STEPS) {
    const out = [];
    for (let i = 0; i <= steps; i++) {
      const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
      out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
    }
    return out;
  }
  const rectOutline = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];
  // 書類の下の波。左寄りで下へ、右寄りで上へふくらむ(フローチャートの書類の記号)。
  function wavePoints(w, h, a) {
    const out = [];
    for (let i = 0; i <= ARC_STEPS; i++) {
      const x = w - (w * i) / ARC_STEPS;
      out.push([x, h - a + a * Math.sin((2 * Math.PI * x) / w)]);
    }
    return out;
  }
  const docWave = (h) => Math.min(h * 0.12, 12);
  const docOutline = (w, h) => [[0, 0], [w, 0], ...wavePoints(w, h, docWave(h))];
  const stackGap = (w, h) => Math.min(6, w / 10, h / 10);
  const cylCap = (h) => Math.min(h / 4, 12);

  const SHAPE_GEOMETRY = {
    rect: { outline: rectOutline },
    rounded: { outline: rectOutline },
    frame: { outline: rectOutline },
    text: { outline: rectOutline },
    person: { outline: rectOutline },
    ellipse: { outline: (w, h) => arcPoints(w / 2, h / 2, w / 2, h / 2, 0, 360, 48) },
    diamond: { outline: (w, h) => [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]] },
    triangle: { outline: (w, h) => [[w / 2, 0], [w, h], [0, h]] },
    merge: { outline: (w, h) => [[0, 0], [w, 0], [w / 2, h]] },
    hexagon: { outline: (w, h) => { const k = Math.min(w / 4, h / 2); return [[k, 0], [w - k, 0], [w, h / 2], [w - k, h], [k, h], [0, h / 2]]; } },
    parallelogram: { outline: (w, h) => { const k = Math.min(w / 4, h); return [[k, 0], [w, 0], [w - k, h], [0, h]]; } },
    trapezoid: { outline: (w, h) => { const k = Math.min(w / 4, h); return [[k, 0], [w - k, 0], [w, h], [0, h]]; } },
    "manual-op": { outline: (w, h) => { const k = Math.min(w / 4, h); return [[0, 0], [w, 0], [w - k, h], [k, h]]; } },
    "manual-input": { outline: (w, h) => [[0, Math.min(h * 0.3, 20)], [w, 0], [w, h], [0, h]] },
    "off-page": { outline: (w, h) => [[0, 0], [w, 0], [w, h * 0.65], [w / 2, h], [0, h * 0.65]] },
    "loop-start": { outline: (w, h) => { const c = Math.min(w / 5, h / 3); return [[c, 0], [w - c, 0], [w, c], [w, h], [0, h], [0, c]]; } },
    "loop-end": { outline: (w, h) => { const c = Math.min(w / 5, h / 3); return [[0, 0], [w, 0], [w, h - c], [w - c, h], [c, h], [0, h - c]]; } },
    card: { outline: (w, h) => { const c = Math.min(w / 5, h / 3); return [[c, 0], [w, 0], [w, h], [0, h], [0, c]]; } },
    terminator: { outline: (w, h) => { const r = Math.min(h / 2, w / 2); return [...arcPoints(w - r, h / 2, r, h / 2, -90, 90), ...arcPoints(r, h / 2, r, h / 2, 90, 270)]; } },
    delay: { outline: (w, h) => { const r = Math.min(w / 2, h / 2); return [[0, 0], ...arcPoints(w - r, h / 2, r, h / 2, -90, 90), [0, h]]; } },
    display: { outline: (w, h) => { const k = Math.min(w / 6, h / 2); return [[0, h / 2], [k, 0], ...arcPoints(w - k, h / 2, k, h / 2, -90, 90), [k, h]]; } },
    "stored-data": { outline: (w, h) => { const k = Math.min(w / 6, h / 2); return [...arcPoints(w, h / 2, k, h / 2, -90, -270), ...arcPoints(k, h / 2, k, h / 2, 90, 270)]; } },
    document: { outline: docOutline, inner: (w, h) => rectOutline(w, h - 2 * docWave(h)) },
    documents: {
      outline: rectOutline,
      inner: (w, h) => { const o = stackGap(w, h); const fh = h - 2 * o; return [[0, 2 * o], [w - 2 * o, 2 * o], [w - 2 * o, 2 * o + fh - 2 * docWave(fh)], [0, 2 * o + fh - 2 * docWave(fh)]]; },
    },
    predefined: { outline: rectOutline, inner: (w, h) => { const k = Math.min(w * 0.1, 14); return [[k, 0], [w - k, 0], [w - k, h], [k, h]]; } },
    "internal-storage": { outline: rectOutline, inner: (w, h) => { const kx = Math.min(w * 0.15, 14), ky = Math.min(h * 0.25, 12); return [[kx, ky], [w, ky], [w, h], [kx, h]]; } },
    cylinder: {
      outline: (w, h) => { const ry = cylCap(h); return [...arcPoints(w / 2, ry, w / 2, ry, 180, 360), ...arcPoints(w / 2, h - ry, w / 2, ry, 0, 180)]; },
      inner: (w, h) => { const ry = cylCap(h); return [[0, 2 * ry], [w, 2 * ry], [w, h - ry], [0, h - ry]]; },
    },
  };
  const absolute = (b, points) => points.map(([px, py]) => ({ x: b.x + px, y: b.y + py }));
  const outlineOf = (b) => absolute(b, (SHAPE_GEOMETRY[b.shape] || SHAPE_GEOMETRY.rect).outline(b.w, b.h));
  const innerOf = (b) => { const g = SHAPE_GEOMETRY[b.shape] || SHAPE_GEOMETRY.rect; return absolute(b, (g.inner || g.outline)(b.w, b.h)); };

  // o から向き d へ進んで、多角形の辺に最初に当たる点(当たらなければ null)。
  function rayHit(poly, o, d) {
    let best = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const ex = b.x - a.x, ey = b.y - a.y;
      const den = d.x * ey - d.y * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((a.x - o.x) * ey - (a.y - o.y) * ex) / den;
      const u = ((a.x - o.x) * d.y - (a.y - o.y) * d.x) / den;
      if (t >= -1e-9 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) best = t;
    }
    return best === Infinity ? null : { x: o.x + d.x * best, y: o.y + d.y * best };
  }

  // 高さ y で、多角形の中にある横の範囲 [左, 右](無ければ null)。
  function spanAt(poly, y) {
    let left = Infinity, right = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if ((a.y - y) * (b.y - y) > 0 || a.y === b.y) continue;
      const x = a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x);
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
    return right > left ? [left, right] : null;
  }

  const center = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  const DIR = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };

  // 辺の上の点。箱の辺から内へ進んで外形に当たる所にする(三角の左の辺は斜めの辺の上になる)。
  function sidePoint(b, side, at = 0.5) {
    const p = side === "top" ? { x: b.x + b.w * at, y: b.y } : side === "bottom" ? { x: b.x + b.w * at, y: b.y + b.h }
      : side === "left" ? { x: b.x, y: b.y + b.h * at } : { x: b.x + b.w, y: b.y + b.h * at };
    const d = DIR[side] || DIR.right;
    return rayHit(outlineOf(b), { x: p.x + d.x * 0.01, y: p.y + d.y * 0.01 }, { x: -d.x, y: -d.y }) || p;
  }

  // 向かう先が主に横なら左右の辺、縦なら上下の辺から出入りする。
  function autoSides(a, b) {
    const ca = center(a), cb = center(b);
    const dx = cb.x - ca.x, dy = cb.y - ca.y;
    if (Math.abs(dx) * (a.h + b.h) >= Math.abs(dy) * (a.w + b.w)) return dx >= 0 ? ["right", "left"] : ["left", "right"];
    return dy >= 0 ? ["bottom", "top"] : ["top", "bottom"];
  }

  // 図形の輪郭の上で、中心から point へ向かう線が交わる点(直線の経路で、辺の真ん中ではなく形に当てる)。
  function boundaryToward(b, toward) {
    const c = center(b);
    const dx = toward.x - c.x, dy = toward.y - c.y;
    if (!dx && !dy) return c;
    const len = Math.hypot(dx, dy);
    return rayHit(outlineOf(b), c, { x: dx / len, y: dy / len }) || c;
  }

  function simplify(points) {
    const out = [];
    for (const p of points) {
      const last = out[out.length - 1];
      if (last && Math.abs(last.x - p.x) < 0.01 && Math.abs(last.y - p.y) < 0.01) continue;
      if (out.length >= 2) {
        const a = out[out.length - 2], b = last;
        const cross = (b.x - a.x) * (p.y - b.y) - (b.y - a.y) * (p.x - b.x);
        const dot = (b.x - a.x) * (p.x - b.x) + (b.y - a.y) * (p.y - b.y);
        if (Math.abs(cross) < 0.01 && dot >= 0) out.pop();
      }
      out.push(p);
    }
    return out;
  }

  // 水平・垂直に曲がる経路。出る向きに STUB だけ出て、間を真ん中で曲がってつなぐ。shift は真ん中の曲がりのずれ(P27: 自動の経路からのずれで覚える)。
  function orthoPath(p0, d0, p1, d1, shift, mid) {
    const s0 = { x: p0.x + d0.x * STUB, y: p0.y + d0.y * STUB };
    const s1 = { x: p1.x + d1.x * STUB, y: p1.y + d1.y * STUB };
    const off = shift?.[0] || 0;
    const horizontalFirst = d0.x !== 0;
    const ahead = horizontalFirst ? (s1.x - s0.x) * d0.x >= 0 : (s1.y - s0.y) * d0.y >= 0;
    let points;
    if (horizontalFirst && ahead && d1.x !== 0) {
      const mx = (mid ?? (s0.x + s1.x) / 2) + off;
      points = [p0, s0, { x: mx, y: s0.y }, { x: mx, y: s1.y }, s1, p1];
    } else if (!horizontalFirst && ahead && d1.y !== 0) {
      const my = (mid ?? (s0.y + s1.y) / 2) + off;
      points = [p0, s0, { x: s0.x, y: my }, { x: s1.x, y: my }, s1, p1];
    } else if (horizontalFirst && d1.y !== 0) {
      points = [p0, s0, { x: s1.x + off, y: s0.y }, { x: s1.x + off, y: s1.y }, s1, p1];
    } else if (!horizontalFirst && d1.x !== 0) {
      points = [p0, s0, { x: s0.x, y: s1.y + off }, { x: s1.x, y: s1.y + off }, s1, p1];
    } else if (horizontalFirst) {
      const my = (s0.y + s1.y) / 2 + off;
      points = [p0, s0, { x: s0.x, y: my }, { x: s1.x, y: my }, s1, p1];
    } else {
      const mx = (s0.x + s1.x) / 2 + off;
      points = [p0, s0, { x: mx, y: s0.y }, { x: mx, y: s1.y }, s1, p1];
    }
    return simplify(points);
  }

  // 線ごとの経路(点の並び)。重ねたくない線(split)と、束ねる線(bundle)は、同じ図形の同じ辺に入る線どうしで場所を決め直す。
  function layoutLines(model) {
    const boxes = new Map();
    const lines = [];
    for (const item of model.items) {
      if (item.kind === "box") boxes.set(item.id, resolvedBox(item, model.styles));
    }
    const ends = [];
    for (const item of model.items) {
      if (item.kind !== "line") continue;
      const line = resolvedLine(item, model.styles);
      const a = line.from.id ? boxes.get(line.from.id) : null;
      const b = line.to.id ? boxes.get(line.to.id) : null;
      if ((line.from.id && !a) || (line.to.id && !b)) {
        line.missing = true;
        lines.push(line);
        continue;
      }
      const pa = a ? null : line.from.point;
      const pb = b ? null : line.to.point;
      const ca = a ? center(a) : pa, cb = b ? center(b) : pb;
      let [sa, sb] = a && b ? autoSides(a, b) : [null, null];
      if (a && !b) sa = autoSides(a, { x: pb.x, y: pb.y, w: 0, h: 0 })[0];
      if (b && !a) sb = autoSides({ x: pa.x, y: pa.y, w: 0, h: 0 }, b)[1];
      line.fromSide = line.from.side || sa;
      line.toSide = line.to.side || sb;
      line.boxA = a;
      line.boxB = b;
      line.fromAt = line.from.at ?? 0.5;
      line.toAt = line.to.at ?? 0.5;
      line.ca = ca;
      line.cb = cb;
      lines.push(line);
      ends.push(line);
    }
    // 同じ図形の同じ辺に入る線(終わりの側)を、split なら振り分け、bundle なら同じ所へ集める。
    const groups = new Map();
    for (const line of ends) {
      if (!line.boxB || line.to.at !== undefined || line.via) continue;
      if (!line.split && !line.bundle) continue;
      const key = line.to.id + "|" + line.toSide + "|" + (line.bundle ? "b:" + line.bundle : "split");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(line);
    }
    for (const group of groups.values()) {
      if (group[0].bundle) {
        group.forEach((line) => { line.bundleGroup = group; });
        continue;
      }
      const horizontal = group[0].toSide === "left" || group[0].toSide === "right";
      group.sort((p, q) => (horizontal ? p.ca.y - q.ca.y : p.ca.x - q.ca.x));
      group.forEach((line, i) => {
        line.toAt = (i + 1) / (group.length + 1);
        line.lane = i - (group.length - 1) / 2;
      });
    }
    for (const line of lines) {
      if (line.missing) continue;
      line.points = routeOf(line);
    }
    // 束ねた線は、最初の線の真ん中の曲がりにそろえて引き直す(同じ所で合流して1本で入る)。
    for (const group of groups.values()) {
      if (!group[0].bundle || group.length < 2 || group[0].route !== "ortho") continue;
      const lead = group[0];
      const target = lead.points[lead.points.length - 1];
      const horizontal = lead.toSide === "left" || lead.toSide === "right";
      const d1 = DIR[lead.toSide];
      const joint = horizontal ? target.x + d1.x * STUB * 2 : target.y + d1.y * STUB * 2;
      for (const line of group) {
        const p0 = line.points[0];
        const d0 = line.boxA ? DIR[line.fromSide] : dirToward(p0, target);
        line.points = orthoPath(p0, d0, target, d1, line.shift, joint);
      }
    }
    return { boxes, lines };
  }

  function dirToward(p, q) {
    const dx = q.x - p.x, dy = q.y - p.y;
    if (Math.abs(dx) >= Math.abs(dy)) return { x: Math.sign(dx) || 1, y: 0 };
    return { x: 0, y: Math.sign(dy) || 1 };
  }

  function routeOf(line) {
    const a = line.boxA, b = line.boxB;
    if (line.via) {
      const p0 = a ? (line.from.side ? sidePoint(a, line.fromSide, line.fromAt) : boundaryToward(a, line.via[0])) : line.from.point;
      const p1 = b ? (line.to.side ? sidePoint(b, line.toSide, line.toAt) : boundaryToward(b, line.via[line.via.length - 1])) : line.to.point;
      return simplify([p0, ...line.via, p1]);
    }
    if (line.route === "straight" || line.route === "curve") {
      const p0 = a ? (line.from.side ? sidePoint(a, line.fromSide, line.fromAt) : line.route === "curve" ? sidePoint(a, line.fromSide) : boundaryToward(a, line.cb)) : line.from.point;
      const p1 = b ? (line.to.side ? sidePoint(b, line.toSide, line.toAt) : line.route === "curve" ? sidePoint(b, line.toSide) : boundaryToward(b, line.ca)) : line.to.point;
      return [p0, p1];
    }
    if (line.route === "elbow-h" || line.route === "elbow-v") {
      const firstH = line.route === "elbow-h";
      const ca = line.ca, cb = line.cb;
      const sa = a ? line.from.side || (firstH ? (cb.x >= ca.x ? "right" : "left") : cb.y >= ca.y ? "bottom" : "top") : null;
      const sb = b ? line.to.side || (firstH ? (ca.y <= cb.y ? "top" : "bottom") : ca.x <= cb.x ? "left" : "right") : null;
      const p0 = a ? sidePoint(a, sa, line.fromAt) : line.from.point;
      const p1 = b ? sidePoint(b, sb, line.toAt) : line.to.point;
      return simplify([p0, firstH ? { x: p1.x, y: p0.y } : { x: p0.x, y: p1.y }, p1]);
    }
    const p0 = a ? sidePoint(a, line.fromSide, line.fromAt) : line.from.point;
    const p1 = b ? sidePoint(b, line.toSide, line.toAt) : line.to.point;
    const d0 = a ? DIR[line.fromSide] : b ? dirToward(p0, p1) : dirToward(p0, p1);
    const d1 = b ? DIR[line.toSide] : { x: -dirToward(p0, p1).x, y: -dirToward(p0, p1).y };
    const shift = line.lane ? [(line.shift?.[0] || 0) + line.lane * 10, ...(line.shift || []).slice(1)] : line.shift;
    return orthoPath(p0, d0, p1, d1, shift);
  }

  // ---- SVG を書く ----
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const n = (v) => String(Math.round(v * 100) / 100);
  const safeId = (id) => String(id || "d").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 60);

  function textLines(text, x, y, box, size) {
    const lines = String(text).split("\n");
    const lh = size * 1.3;
    const valign = box.valign || "middle";
    const top = valign === "top" ? box.y + size + 4 : valign === "bottom" ? box.y + box.h - 4 - lh * (lines.length - 1) : y - (lh * (lines.length - 1)) / 2 + size * 0.35;
    return lines.map((t, i) => '<tspan x="' + n(x) + '" y="' + n(top + i * lh) + '">' + esc(t) + "</tspan>").join("");
  }

  // ---- 図形の中の文字 ----
  // 描く関数は DOM を使わない(P28)ので、字の幅は文字の種類からの見積もり。書体で実際の幅は変わるため、少し広めに見積もる。
  const MIN_FONT_SIZE = 6;
  const LINE_HEIGHT = 1.25;
  function charWidth(c) {
    const code = c.codePointAt(0);
    if (code >= 0x2e80 || (code >= 0xff00 && code <= 0xffef)) return 1;
    if (c === " ") return 0.3;
    if ("il.,:;'|!`".includes(c)) return 0.3;
    if ("fjrtI()[]{}\"".includes(c)) return 0.4;
    if ("mwMW@%".includes(c)) return 0.9;
    if (/[A-Z]/.test(c)) return 0.68;
    return 0.57;
  }
  const textWidth = (s, size, bold) => [...s].reduce((sum, c) => sum + charWidth(c), 0) * size * (bold ? 1.08 : 1.03);

  // 折り返しの単位。英数は語ごと、日本語は1字ごと。閉じかっこ・句読点は行の頭に来ないよう前の字に付ける。
  function wrapUnits(paragraph) {
    const out = [];
    for (const m of paragraph.matchAll(/[\x21-\x7E]+|\s+|./gu)) {
      const u = m[0];
      const last = out[out.length - 1];
      if (last !== undefined && !/^\s/.test(last) && /^[、。，．）」』】〕！？ー…・：；]/.test(u)) out[out.length - 1] = last + u;
      else if (last !== undefined && /[（「『【〔]$/.test(last)) out[out.length - 1] = last + u;
      else out.push(u);
    }
    return out;
  }

  // 行ごとの幅(widths)に、文字を前から詰める。入りきらなければ null。
  function wrapInto(text, widths, size, bold) {
    const lines = [];
    const fits = (s) => textWidth(s, size, bold) <= widths[lines.length];
    for (const paragraph of String(text).split("\n")) {
      let cur = "";
      for (const unit of wrapUnits(paragraph)) {
        if (lines.length >= widths.length) return null;
        if (!cur && /^\s+$/.test(unit)) continue;
        if (fits((cur + unit).trimEnd())) { cur += unit; continue; }
        if (cur.trim()) {
          lines.push(cur.trimEnd());
          if (lines.length >= widths.length) return null;
          cur = "";
          if (/^\s+$/.test(unit)) continue;
          if (fits(unit.trimEnd())) { cur = unit; continue; }
        }
        // 1語が1行に入らないときは、字の途中で切る。
        for (const c of unit) {
          if (fits(cur + c)) { cur += c; continue; }
          if (!cur) return null;
          lines.push(cur);
          if (lines.length >= widths.length) return null;
          cur = fits(c) ? c : null;
          if (cur === null) return null;
        }
      }
      if (lines.length >= widths.length) return null;
      lines.push(cur.trimEnd());
    }
    return lines;
  }

  // はみ出してよいかの既定。文字だけ・人・囲みは図形の外に文字を置く形なので、はみ出してよい。
  const overflowDefault = (shape) => shape === "text" || shape === "person" || shape === "frame";
  const textOverflows = (b) => b.overflow ?? overflowDefault(b.shape);

  // はみ出さないときの置き方: 図形の中の形に合わせて行ごとの幅を決めて折り返し、入らなければ字を小さくする
  // (ユーザー指示「はみ出してよくない場合は、文字の大きさを自動で調整してほしい」2026-12-02)。返すのは字の大きさと、行ごとの文字・位置。
  function fitText(b) {
    const area = innerOf(b);
    const ys = area.map((p) => p.y);
    const yTop = Math.min(...ys) + 3, yBottom = Math.max(...ys) - 3;
    const base = b.size ?? DEFAULT_FONT_SIZE;
    const valign = b.valign || "middle";
    const band = (top, lh, pad) => {
      let left = -Infinity, right = Infinity;
      for (const y of [top + 0.5, top + lh / 2, top + lh - 0.5]) {
        const s = spanAt(area, y);
        if (!s) return null;
        left = Math.max(left, s[0] + pad);
        right = Math.min(right, s[1] - pad);
      }
      return right > left ? [left, right] : null;
    };
    // 1つの大きさで、いちばん少ない行数の置き方。
    const attempt = (size) => {
      const lh = size * LINE_HEIGHT;
      const pad = Math.max(3, size * 0.35);
      for (let count = 1; count * lh <= yBottom - yTop + 1e-6; count++) {
        const blockHeight = count * lh;
        const preferred = valign === "top" ? yTop : valign === "bottom" ? yBottom - blockHeight : (yTop + yBottom) / 2 - blockHeight / 2;
        const tops = [];
        for (let t = yTop; t + blockHeight <= yBottom + 1e-6; t += Math.max(1, lh / 4)) tops.push(t);
        tops.sort((p, q) => Math.abs(p - preferred) - Math.abs(q - preferred));
        for (const top of tops) {
          const spans = [];
          for (let i = 0; i < count; i++) {
            const s = band(top + i * lh, lh, pad);
            if (!s) break;
            spans.push(s);
          }
          if (spans.length < count) continue;
          const widths = spans.map((s) => s[1] - s[0]);
          let lines = wrapInto(b.text, widths, size, b.bold);
          if (!lines || lines.length < count) continue;
          // 行の長さをそろえる(最後の行に1字だけ落ちないように): 行数が変わらない範囲で、幅をいちばん狭めて詰め直す。
          if (count > 1) {
            let lo = 0.3, hi = 1;
            for (let k = 0; k < 10; k++) {
              const mid = (lo + hi) / 2;
              const tried = wrapInto(b.text, widths.map((w) => w * mid), size, b.bold);
              if (tried && tried.length === count) hi = mid; else lo = mid;
            }
            lines = wrapInto(b.text, widths.map((w) => w * hi), size, b.bold) || lines;
          }
          return { size, count, lines: lines.map((t, i) => ({ t, span: spans[i], y: top + i * lh + lh / 2 + size * 0.35 })) };
        }
      }
      return null;
    };
    let found = null;
    for (let size = base; ; size = Math.max(MIN_FONT_SIZE, size - Math.max(0.5, size * 0.08))) {
      found = attempt(size);
      if (found || size <= MIN_FONT_SIZE) break;
    }
    if (!found) return null;
    // 少し(15% まで)小さくすれば行が減るなら、そちらを選ぶ(「定義済み処|理」のように短い名前が割れるのを避ける)。
    for (let size = found.size - 0.5; found.count > 1 && size >= Math.max(MIN_FONT_SIZE, found.size * 0.85); size -= 0.5) {
      const fewer = attempt(size);
      if (fewer && fewer.count < found.count) return fewer;
    }
    return found;
  }

  // 図形の文字を <text> にする。
  function boxTextSvg(b) {
    const { x, y, w, h } = b;
    const align = b.align || "center";
    const anchor = align === "left" ? "start" : align === "right" ? "end" : "middle";
    const open = (size, a) => '<text text-anchor="' + a + '" font-size="' + n(size) + '" fill="' + (b.color ?? "#2C2C2A") + '"' + (b.bold ? ' font-weight="bold"' : "") + (b.italic ? ' font-style="italic"' : "") + ">";
    const fitted = !textOverflows(b) && b.shape !== "person" && b.shape !== "frame" ? fitText(b) : null;
    if (fitted) {
      const at = (s) => (align === "left" ? s[0] : align === "right" ? s[1] : (s[0] + s[1]) / 2);
      return open(fitted.size, anchor) + fitted.lines.map((l) => '<tspan x="' + n(at(l.span)) + '" y="' + n(l.y) + '">' + esc(l.t) + "</tspan>").join("") + "</text>";
    }
    const size = b.size ?? DEFAULT_FONT_SIZE;
    if (b.shape === "frame") return open(size, "start") + textLines(b.text, x + 8, y, { ...b, valign: "top" }, size) + "</text>";
    if (b.shape === "person") return open(size, anchor) + textLines(b.text, x + w / 2, y + h / 2, { ...b, valign: "top", y: y + h + 2 }, size) + "</text>";
    const tx = align === "left" ? x + 6 : align === "right" ? x + w - 6 : x + w / 2;
    return open(size, anchor) + textLines(b.text, tx, y + h / 2, b, size) + "</text>";
  }

  const pathOf = (points) => "M" + points.map((p) => n(p.x) + " " + n(p.y)).join(" L") + " Z";

  function boxSvg(b) {
    const fill = b.fill ?? (b.shape === "text" || b.shape === "frame" ? "none" : "#FFFFFF");
    const stroke = b.stroke ?? (b.shape === "text" ? "none" : "#444441");
    const sw = b.width ?? 1.2;
    const attrs = ' fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + n(sw) + '"' + (b.dash && b.dash !== "none" ? ' stroke-dasharray="' + b.dash + '"' : "");
    const { x, y, w, h } = b;
    let shape = "";
    if (b.shape === "rect" || b.shape === "frame") shape = '<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) + '"' + (b.round ? ' rx="' + n(b.round) + '"' : "") + attrs + "/>";
    else if (b.shape === "rounded") shape = '<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) + '" rx="' + n(b.round ?? Math.min(12, h / 2)) + '"' + attrs + "/>";
    else if (b.shape === "ellipse") shape = '<ellipse cx="' + n(x + w / 2) + '" cy="' + n(y + h / 2) + '" rx="' + n(w / 2) + '" ry="' + n(h / 2) + '"' + attrs + "/>";
    else if (b.shape === "cylinder") {
      const ry = Math.min(h / 4, 12);
      shape = '<path d="M' + n(x) + " " + n(y + ry) + " A" + n(w / 2) + " " + n(ry) + " 0 0 1 " + n(x + w) + " " + n(y + ry) + " V" + n(y + h - ry) + " A" + n(w / 2) + " " + n(ry) + " 0 0 1 " + n(x) + " " + n(y + h - ry) + ' Z"' + attrs + "/>"
        + '<path d="M' + n(x) + " " + n(y + ry) + " A" + n(w / 2) + " " + n(ry) + " 0 0 0 " + n(x + w) + " " + n(y + ry) + '" fill="none" stroke="' + stroke + '" stroke-width="' + n(sw) + '"/>';
    } else if (b.shape === "terminator") {
      shape = '<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) + '" rx="' + n(Math.min(h / 2, w / 2)) + '"' + attrs + "/>";
    } else if (b.shape === "documents") {
      const o = stackGap(w, h);
      const sheet = (dx, dy) => pathOf(absolute({ x: x + dx, y: y + dy }, docOutline(w - 2 * o, h - 2 * o)));
      shape = '<path d="' + sheet(2 * o, 0) + '"' + attrs + "/>" + '<path d="' + sheet(o, o) + '"' + attrs + "/>" + '<path d="' + sheet(0, 2 * o) + '"' + attrs + "/>";
    } else if (b.shape === "predefined") {
      const k = Math.min(w * 0.1, 14);
      shape = '<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) + '"' + attrs + "/>"
        + '<path d="M' + n(x + k) + " " + n(y) + " V" + n(y + h) + " M" + n(x + w - k) + " " + n(y) + " V" + n(y + h) + '" fill="none" stroke="' + stroke + '" stroke-width="' + n(sw) + '"/>';
    } else if (b.shape === "internal-storage") {
      const kx = Math.min(w * 0.15, 14), ky = Math.min(h * 0.25, 12);
      shape = '<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) + '"' + attrs + "/>"
        + '<path d="M' + n(x + kx) + " " + n(y) + " V" + n(y + h) + " M" + n(x) + " " + n(y + ky) + " H" + n(x + w) + '" fill="none" stroke="' + stroke + '" stroke-width="' + n(sw) + '"/>';
    } else if (SHAPE_GEOMETRY[b.shape] && !["rect", "frame", "text", "rounded", "ellipse", "cylinder", "person"].includes(b.shape)) {
      shape = '<path d="' + pathOf(outlineOf(b)) + '"' + attrs + "/>";
    } else if (b.shape === "person") {
      const r = Math.min(w / 3, h / 6);
      const cx = x + w / 2;
      const neck = y + 2 * r, hip = y + h * 0.62, arm = y + 2 * r + h * 0.12;
      shape = '<circle cx="' + n(cx) + '" cy="' + n(y + r) + '" r="' + n(r) + '"' + attrs + "/>"
        + '<path d="M' + n(cx) + " " + n(neck) + " V" + n(hip) + " M" + n(x) + " " + n(arm) + " H" + n(x + w) + " M" + n(x + w * 0.1) + " " + n(y + h) + " L" + n(cx) + " " + n(hip) + " L" + n(x + w * 0.9) + " " + n(y + h) + '" fill="none" stroke="' + stroke + '" stroke-width="' + n(sw) + '"/>';
    }
    const text = b.text ? boxTextSvg(b) : "";
    const transform = b.rotate ? ' transform="rotate(' + n(b.rotate) + " " + n(x + w / 2) + " " + n(y + h / 2) + ')"' : "";
    const opacity = b.opacity !== undefined && b.opacity < 1 ? ' opacity="' + n(b.opacity) + '"' : "";
    return '<g data-diagram-id="' + esc(b.id) + '"' + transform + opacity + ">" + shape + text + "</g>";
  }

  // 両端の形。線の太さに合わせて大きくなるよう、markerUnits="strokeWidth" にする。
  function markerDefs(prefix, color, kind) {
    const id = prefix + "-" + kind + "-" + color.replace("#", "");
    let body = "", ref = 9, w = 10;
    if (kind === "arrow") body = '<path d="M0 0 L10 5 L0 10 z" fill="' + color + '"/>';
    else if (kind === "open") body = '<path d="M0 0 L10 5 L0 10" fill="none" stroke="' + color + '" stroke-width="1.5"/>';
    else if (kind === "triangle") body = '<path d="M1 1 L10 5 L1 9 z" fill="#FFFFFF" stroke="' + color + '" stroke-width="1.2"/>';
    else if (kind === "dot") { body = '<circle cx="5" cy="5" r="4" fill="' + color + '"/>'; ref = 5; }
    else if (kind === "circle") { body = '<circle cx="5" cy="5" r="4" fill="#FFFFFF" stroke="' + color + '" stroke-width="1.2"/>'; ref = 9; }
    else if (kind === "diamond") { body = '<path d="M0 5 L5 1 L10 5 L5 9 z" fill="' + color + '"/>'; ref = 10; }
    else if (kind === "diamond-open") { body = '<path d="M0.5 5 L5 1 L9.5 5 L5 9 z" fill="#FFFFFF" stroke="' + color + '" stroke-width="1.2"/>'; ref = 10; }
    else if (kind === "box") { body = '<rect x="1" y="1" width="8" height="8" fill="' + color + '"/>'; ref = 9; }
    else if (kind === "bar") { body = '<path d="M5 0 V10" stroke="' + color + '" stroke-width="1.5"/>'; ref = 5; }
    return { id, svg: '<marker id="' + id + '" viewBox="0 0 ' + w + ' 10" refX="' + ref + '" refY="5" markerWidth="' + w + '" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto-start-reverse">' + body + "</marker>" };
  }

  // 曲がり角を丸めた path。半径は前後の線の長さの半分まで。
  function polylinePath(points, round, jumps) {
    let d = "M" + n(points[0].x) + " " + n(points[0].y);
    for (let i = 1; i < points.length; i++) {
      const p = points[i];
      const prev = points[i - 1];
      const segJumps = jumps?.get(i) || [];
      let start = prev;
      if (i > 1 && round) {
        const q = points[i - 2];
        const r = Math.min(round, dist(q, prev) / 2, dist(prev, p) / 2);
        start = toward(prev, p, r);
      }
      for (const j of segJumps) {
        const r = 5;
        const before = toward(j, start, r), after = toward(j, p, r);
        d += " L" + n(before.x) + " " + n(before.y);
        if (j.kind === "gap") d += " M" + n(after.x) + " " + n(after.y);
        else d += " A" + n(r) + " " + n(r) + " 0 0 1 " + n(after.x) + " " + n(after.y);
      }
      if (i < points.length - 1 && round) {
        const next = points[i + 1];
        const r = Math.min(round, dist(prev, p) / 2, dist(p, next) / 2);
        const a = toward(p, prev, r), b = toward(p, next, r);
        d += " L" + n(a.x) + " " + n(a.y) + " Q" + n(p.x) + " " + n(p.y) + " " + n(b.x) + " " + n(b.y);
      } else d += " L" + n(p.x) + " " + n(p.y);
    }
    return d;
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const toward = (from, to, r) => {
    const d = dist(from, to) || 1;
    return { x: from.x + ((to.x - from.x) * r) / d, y: from.y + ((to.y - from.y) * r) / d };
  };

  function curvePath(line) {
    const [p0, p1] = line.points;
    const k = Math.max(30, dist(p0, p1) / 2.5);
    const d0 = line.boxA ? DIR[line.fromSide] : dirToward(p0, p1);
    const d1 = line.boxB ? DIR[line.toSide] : { x: -dirToward(p0, p1).x, y: -dirToward(p0, p1).y };
    return "M" + n(p0.x) + " " + n(p0.y) + " C" + n(p0.x + d0.x * k) + " " + n(p0.y + d0.y * k) + " " + n(p1.x + d1.x * k) + " " + n(p1.y + d1.y * k) + " " + n(p1.x) + " " + n(p1.y);
  }

  // 交差の飛び越え: あとに描く線が、先に描いた線を横切る所に弧(またはすき間)を入れる。
  function crossings(lines, mode) {
    const result = new Map();
    const drawn = [];
    for (const line of lines) {
      if (!line.points || line.route === "curve") continue;
      const kind = line.jump || mode || "none";
      const map = new Map();
      if (kind !== "none") {
        for (let i = 1; i < line.points.length; i++) {
          const a = line.points[i - 1], b = line.points[i];
          const hits = [];
          for (const other of drawn) {
            for (let k = 1; k < other.length; k++) {
              const hit = intersect(a, b, other[k - 1], other[k]);
              if (hit) hits.push({ ...hit, kind });
            }
          }
          hits.sort((p, q) => dist(a, p) - dist(a, q));
          const room = hits.filter((h) => dist(a, h) > 6 && dist(b, h) > 6);
          if (room.length) map.set(i, room);
        }
      }
      result.set(line, map);
      drawn.push(line.points);
    }
    return result;
  }

  function intersect(p1, p2, p3, p4) {
    const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
    if (Math.abs(d) < 1e-9) return null;
    const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
    const u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
    if (t <= 0.001 || t >= 0.999 || u <= 0.001 || u >= 0.999) return null;
    return { x: p1.x + t * (p2.x - p1.x), y: p1.y + t * (p2.y - p1.y) };
  }

  function pointAlong(points, at) {
    const total = points.slice(1).reduce((s, p, i) => s + dist(points[i], p), 0);
    let left = total * at;
    for (let i = 1; i < points.length; i++) {
      const len = dist(points[i - 1], points[i]);
      if (left <= len) return toward(points[i - 1], points[i], left);
      left -= len;
    }
    return points[points.length - 1];
  }

  // 字の幅は測れない(DOM を使わない)ので、全角は1字、半角は 0.6 字で見積もる。線の文字の地の大きさにだけ使う。

  function lineSvg(line, prefix, defs, jumps) {
    const color = line.color ?? "#444441";
    const width = line.width ?? 1.5;
    const ends = [["start", line.start ?? "none"], ["end", line.end ?? "none"]];
    let markers = "";
    for (const [side, kind] of ends) {
      if (kind === "none") continue;
      const m = markerDefs(prefix, color, kind);
      defs.set(m.id, m.svg);
      markers += " marker-" + side + '="url(#' + m.id + ')"';
    }
    const d = line.route === "curve" && !line.via ? curvePath(line) : polylinePath(line.points, line.round ?? 0, jumps);
    let svg = '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + n(width) + '"' + (line.dash && line.dash !== "none" ? ' stroke-dasharray="' + line.dash + '"' : "") + markers + "/>";
    if (line.label) {
      const size = line.size ?? 12;
      const p = line.route === "curve" && !line.via ? pointAlong([line.points[0], line.points[1]], line.label_at ?? 0.5) : pointAlong(line.points, line.label_at ?? 0.5);
      const rows = String(line.label).split("\n");
      const w = Math.max(...rows.map((r) => textWidth(r, size))) + 6;
      const h = rows.length * size * 1.3 + 2;
      svg += '<rect x="' + n(p.x - w / 2) + '" y="' + n(p.y - h / 2) + '" width="' + n(w) + '" height="' + n(h) + '" fill="#FFFFFF"/>'
        + '<text text-anchor="middle" font-size="' + n(size) + '" fill="' + color + '">' + textLines(line.label, p.x, p.y, { y: p.y - h / 2, h }, size) + "</text>";
    }
    const opacity = line.opacity !== undefined && line.opacity < 1 ? ' opacity="' + n(line.opacity) + '"' : "";
    return '<g data-diagram-line="' + esc(line.id) + '"' + opacity + ">" + svg + "</g>";
  }

  function bounds(boxes, lines) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    for (const b of boxes.values()) {
      add(b.x, b.y);
      add(b.x + b.w, b.y + b.h + (b.shape === "person" && b.text ? (b.size ?? DEFAULT_FONT_SIZE) * 1.6 * String(b.text).split("\n").length : 0));
    }
    for (const line of lines) (line.points || []).forEach((p) => add(p.x, p.y));
    if (x0 === Infinity) return { x: 0, y: 0, w: 200, h: 100 };
    return { x: x0 - MARGIN, y: y0 - MARGIN, w: x1 - x0 + MARGIN * 2, h: y1 - y0 + MARGIN * 2 };
  }

  // コードから SVG の文字列を描く。id は図ごとに変え、両端の形(marker)の id が文書の中の別の図とぶつからないようにする。
  function renderSvg(code, options = {}) {
    const { model, problems } = typeof code === "string" ? parse(code) : { model: code, problems: [] };
    const { boxes, lines } = layoutLines(model);
    const prefix = "dgm-" + safeId(options.id);
    const defs = new Map();
    const jumps = crossings(lines.filter((l) => !l.missing), model.canvas.jump);
    const body = [];
    for (const item of model.items) {
      if (item.kind === "box") body.push(boxSvg(boxes.get(item.id)));
      else {
        const line = lines.find((l) => l.id === item.id);
        if (line && !line.missing) body.push(lineSvg(line, prefix, defs, jumps.get(line)));
      }
    }
    const view = model.canvas.width && model.canvas.height ? { x: 0, y: 0, w: model.canvas.width, h: model.canvas.height } : bounds(boxes, lines);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" class="doc-diagram-svg" viewBox="' + [view.x, view.y, view.w, view.h].map(n).join(" ") + '" width="' + n(view.w) + '" height="' + n(view.h) + '" role="img" font-family="sans-serif">'
      + (defs.size ? "<defs>" + [...defs.values()].join("") + "</defs>" : "") + body.join("") + "</svg>";
    return { svg, problems, view };
  }

  // ---- コードに書き戻す(編集画面が使う) ----
  const BOX_ORDER = ["x", "y", "w", "h", "shape", "fill", "stroke", "width", "dash", "round", "color", "size", "bold", "italic", "align", "valign", "overflow", "rotate", "opacity", "cls"];
  const LINE_ORDER = ["route", "start", "end", "color", "width", "dash", "round", "label_at", "size", "shift", "via", "split", "bundle", "jump", "opacity", "cls"];

  function literal(v) {
    if (typeof v === "string") return '"' + v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n") + '"';
    if (typeof v === "boolean") return v ? "True" : "False";
    if (typeof v === "number") return n(v);
    if (v && v.x !== undefined && v.y !== undefined) return "(" + n(v.x) + ", " + n(v.y) + ")";
    if (Array.isArray(v)) return "[" + v.map(literal).join(", ") + "]";
    return "None";
  }

  function endLiteral(end) {
    if (end.point) return literal(end.point);
    return literal(end.id + (end.side ? "." + end.side : "") + (end.at !== undefined ? "@" + n(end.at) : ""));
  }

  // 書き戻すときは色を書いたままの形(名前か #…)で残すため、編集画面は raw の値を持つ items を渡す。
  function serialize(model) {
    const out = [];
    const c = model.canvas || {};
    const canvasArgs = ["width", "height", "grid", "jump"].filter((k) => c[k] !== undefined).map((k) => k + "=" + literal(c[k]));
    if (canvasArgs.length) out.push("canvas(" + canvasArgs.join(", ") + ")");
    for (const [name, style] of Object.entries(model.styles || {})) {
      out.push("style(" + [literal(name), ...[...BOX_ORDER, ...LINE_ORDER].filter((k, i, all) => all.indexOf(k) === i && style[k] !== undefined).map((k) => k + "=" + literal(style[k]))].join(", ") + ")");
    }
    for (const item of model.items) {
      if (item.kind === "box") {
        const isText = item.shape === "text";
        const args = isText ? [literal(item.id)] : [literal(item.id)];
        if (item.text !== undefined) args.push(literal(item.text));
        for (const k of BOX_ORDER) if (item[k] !== undefined && !(isText && k === "shape")) args.push(k + "=" + literal(item[k]));
        out.push((isText ? "text(" : "box(") + args.join(", ") + ")");
      } else {
        const isArrow = item.end !== "none";
        const args = [endLiteral(item.from), endLiteral(item.to)];
        if (item.label !== undefined) args.push(literal(item.label));
        for (const k of LINE_ORDER) {
          if (item[k] === undefined) continue;
          if (k === "end" && (item.end === "arrow" || item.end === "none")) continue;
          args.push(k + "=" + literal(item[k]));
        }
        out.push((isArrow ? "arrow(" : "line(") + args.join(", ") + ")");
      }
    }
    return out.join("\n");
  }

  // 書き戻し用に、色などを書いたままの値で読む(parse は色を #… に直すので、名前で書いた色が消えないように)。
  function parseRaw(code) {
    const { model, problems } = parse(code);
    const lines = String(code || "").split(/\r?\n/);
    for (const item of model.items) {
      let call;
      try { call = parseLine(lines[item.line - 1]); } catch { continue; }
      if (!call) continue;
      for (const key of ["fill", "stroke", "color"]) if (item[key] !== undefined && typeof call.kw[key] === "string") item[key] = call.kw[key];
      if (item.dash !== undefined) item.dash = call.kw.dash;
    }
    for (const [name, style] of Object.entries(model.styles)) {
      const index = lines.findIndex((l) => { try { const c = parseLine(l); return c?.name === "style" && c.args[0] === name; } catch { return false; } });
      if (index < 0) continue;
      const call = parseLine(lines[index]);
      for (const key of ["fill", "stroke", "color"]) if (style[key] !== undefined && typeof call.kw[key] === "string") style[key] = call.kw[key];
      if (style.dash !== undefined) style.dash = call.kw.dash;
    }
    return { model, problems };
  }

  return Object.freeze({ parse, parseRaw, renderSvg, serialize, layoutLines, resolvedBox, sidePoint, center, textOverflows, PALETTE, SHAPES, MARKERS, ROUTES, SIDES });
})();
