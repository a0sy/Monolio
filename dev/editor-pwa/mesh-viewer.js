// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// 3D のメッシュ(STL・3MF・GLB)を読んで、WebGL で回す・断面を見る(Issue #336)。
// 形の理由は HANDOVER §4.51。外の何にも頼らない(app.js・document-format.js を使わない)。
// 重さの対策(ユーザーの心配「重いファイルを開く間に、ほかの表示や操作が重くならないか」への答え): 読み取りは Web Worker の中で行い、画面の側を止めない。描き直すのは動かしたときだけ。法線は持たず、画面の上の微分で面の向きを出す(1つの三角形は 36 バイト、色つきは 48 バイト)。
window.MeshViewer = (function meshViewerFactory() {
  "use strict";

  // ======================================================================
  // 読み取り。Worker の中でも動くよう、この関数の外の変数を使わない(関数の文字を Worker に渡す)。
  // ======================================================================
  function meshParsers() {
    const textDecoder = new TextDecoder();

    function fail(message) {
      const error = new Error(message);
      error.meshUserMessage = true;
      throw error;
    }

    // 色の無い三角形の色(色のある三角形と混ざったとき)。色の無いメッシュを描く色(createRenderer の baseColor)と同じ
    const UNCOLORED = [184, 191, 204, 255];
    function fillUncolored(colors, from, to) {
      for (let i = from; i < to; i += 4) colors.set(UNCOLORED, i);
    }

    function triangleSink() {
      let positions = new Float32Array(9 * 1024);
      let colors = null;
      let count = 0;
      let anyColor = false;
      const grow = (need) => {
        if (need <= positions.length) return;
        let size = positions.length;
        while (size < need) size *= 2;
        const next = new Float32Array(size);
        next.set(positions.subarray(0, count * 9));
        positions = next;
        if (colors) {
          const nextColors = new Uint8Array((size / 9) * 12);
          nextColors.set(colors.subarray(0, count * 12));
          colors = nextColors;
        }
      };
      return {
        add(a, b, c, rgba) {
          grow((count + 1) * 9);
          const at = count * 9;
          positions[at] = a[0]; positions[at + 1] = a[1]; positions[at + 2] = a[2];
          positions[at + 3] = b[0]; positions[at + 4] = b[1]; positions[at + 5] = b[2];
          positions[at + 6] = c[0]; positions[at + 7] = c[1]; positions[at + 8] = c[2];
          if (rgba) {
            if (!colors) {
              colors = new Uint8Array((positions.length / 9) * 12);
              fillUncolored(colors, 0, count * 12);
            }
            colors.set(rgba, count * 12);
            anyColor = true;
          } else if (colors) {
            fillUncolored(colors, count * 12, count * 12 + 12);
          }
          count += 1;
        },
        finish(defaultColor) {
          const out = positions.slice(0, count * 9);
          let outColors = null;
          if (anyColor) outColors = colors.slice(0, count * 12);
          return { positions: out, colors: outColors, triangles: count, defaultColor };
        },
        get count() { return count; },
      };
    }

    function boundsOf(positions) {
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < positions.length; i += 3) {
        for (let k = 0; k < 3; k += 1) {
          const v = positions[i + k];
          if (v < min[k]) min[k] = v;
          if (v > max[k]) max[k] = v;
        }
      }
      if (!positions.length) return { min: [0, 0, 0], max: [0, 0, 0] };
      return { min, max };
    }

    function result(sinkResult, extra) {
      if (!sinkResult.triangles) fail("三角形が1つもありません");
      const bounds = boundsOf(sinkResult.positions);
      // 数が壊れている(NaN・無限大)ファイルは描けない
      if (![...bounds.min, ...bounds.max].every(Number.isFinite)) fail("座標に数でない値があります");
      return { positions: sinkResult.positions, colors: sinkResult.colors, triangles: sinkResult.triangles, bounds, upAxis: "z", warnings: [], ...extra };
    }

    // ---------------- STL ----------------
    function parseStl(buffer) {
      const view = new DataView(buffer);
      const sink = triangleSink();
      if (buffer.byteLength >= 84) {
        const count = view.getUint32(80, true);
        // バイナリ: 長さが 84 + 50 × 三角形の数(後ろに余りがある書き出しもあるので、それ以上でよい)
        if (84 + count * 50 <= buffer.byteLength && count > 0 && (84 + count * 50 === buffer.byteLength || !looksLikeAsciiStl(buffer))) {
          const positions = new Float32Array(count * 9);
          for (let t = 0; t < count; t += 1) {
            const at = 84 + t * 50 + 12;
            for (let k = 0; k < 9; k += 1) positions[t * 9 + k] = view.getFloat32(at + k * 4, true);
          }
          return result({ positions, colors: null, triangles: count }, { format: "stl", unit: "mm" });
        }
      }
      if (!looksLikeAsciiStl(buffer)) fail("STL として読めません");
      const text = textDecoder.decode(buffer);
      const vertex = /vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g;
      let corner = [];
      let match;
      while ((match = vertex.exec(text))) {
        corner.push([Number(match[1]), Number(match[2]), Number(match[3])]);
        if (corner.length === 3) {
          sink.add(corner[0], corner[1], corner[2], null);
          corner = [];
        }
      }
      return result(sink.finish(), { format: "stl", unit: "mm" });
    }

    function looksLikeAsciiStl(buffer) {
      const head = textDecoder.decode(new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 1024)));
      return /^\s*solid\b/i.test(head) && /facet|endsolid/i.test(head + (buffer.byteLength <= 1024 ? "" : textDecoder.decode(new Uint8Array(buffer, Math.max(0, buffer.byteLength - 256)))));
    }

    // ---------------- ZIP(3MF の入れ物) ----------------
    async function unzip(buffer) {
      const view = new DataView(buffer);
      const bytes = new Uint8Array(buffer);
      let end = -1;
      for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 65557); i -= 1) {
        if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
      }
      if (end < 0) fail("3MF(ZIP)として読めません");
      let entries = view.getUint16(end + 10, true);
      let directory = view.getUint32(end + 16, true);
      if (directory === 0xffffffff || entries === 0xffff) {
        const locator = end - 20;
        if (locator >= 0 && view.getUint32(locator, true) === 0x07064b50) {
          const end64 = Number(view.getBigUint64(locator + 8, true));
          entries = Number(view.getBigUint64(end64 + 32, true));
          directory = Number(view.getBigUint64(end64 + 48, true));
        }
      }
      const files = new Map();
      let at = directory;
      for (let n = 0; n < entries; n += 1) {
        if (view.getUint32(at, true) !== 0x02014b50) break;
        const method = view.getUint16(at + 10, true);
        let compressed = view.getUint32(at + 20, true);
        const nameLength = view.getUint16(at + 28, true);
        const extraLength = view.getUint16(at + 30, true);
        const commentLength = view.getUint16(at + 32, true);
        let local = view.getUint32(at + 42, true);
        const name = textDecoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
        if (compressed === 0xffffffff || local === 0xffffffff) {
          let extra = at + 46 + nameLength;
          const extraEnd = extra + extraLength;
          while (extra + 4 <= extraEnd) {
            const id = view.getUint16(extra, true);
            const size = view.getUint16(extra + 2, true);
            if (id === 0x0001) {
              let field = extra + 4;
              if (view.getUint32(at + 24, true) === 0xffffffff) field += 8;
              if (compressed === 0xffffffff) { compressed = Number(view.getBigUint64(field, true)); field += 8; }
              if (local === 0xffffffff) local = Number(view.getBigUint64(field, true));
            }
            extra += 4 + size;
          }
        }
        files.set(name.replace(/^\/+/, ""), { method, compressed, local });
        at += 46 + nameLength + extraLength + commentLength;
      }
      const read = async (name) => {
        const entry = files.get(String(name).replace(/^\/+/, ""));
        if (!entry) return null;
        const start = entry.local + 30 + view.getUint16(entry.local + 26, true) + view.getUint16(entry.local + 28, true);
        const data = bytes.subarray(start, start + entry.compressed);
        if (entry.method === 0) return data.slice().buffer;
        if (entry.method !== 8) fail("3MF の中の圧縮の形式に対応していません");
        const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        return new Response(stream).arrayBuffer();
      };
      return { names: [...files.keys()], read };
    }

    // ---------------- XML(DOMParser は Worker で使えないので、必要なだけ自前で読む) ----------------
    const TAG = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>/g;
    const ATTR = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    function attributesOf(text) {
      const out = {};
      if (!text) return out;
      ATTR.lastIndex = 0;
      let match;
      while ((match = ATTR.exec(text))) {
        const key = match[1];
        const value = match[2] ?? match[3] ?? "";
        out[key] = value;
        const colon = key.indexOf(":");
        if (colon >= 0 && !(key.slice(colon + 1) in out)) out[key.slice(colon + 1)] = value;
      }
      return out;
    }
    function walkXml(text, open, close) {
      TAG.lastIndex = 0;
      let match;
      while ((match = TAG.exec(text))) {
        if (!match[2]) continue;
        const full = match[2];
        const name = full.slice(full.indexOf(":") + 1);
        if (match[1]) close(name);
        else {
          open(name, match[3], Boolean(match[4]));
          if (match[4]) close(name);
        }
      }
    }

    function parseColor(text) {
      const value = String(text || "").trim();
      const hex = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(value);
      if (!hex) return null;
      const n = parseInt(hex[1], 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255, hex[2] ? parseInt(hex[2], 16) : 255];
    }

    // 3MF の変換は 12 の数(m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32)。点は行ベクトル(p' = p × M)。
    function parseTransform(text) {
      if (!text) return null;
      const n = String(text).trim().split(/\s+/).map(Number);
      if (n.length !== 12 || !n.every(Number.isFinite)) return null;
      return n;
    }
    function combine(outer, inner) {
      if (!inner) return outer;
      if (!outer) return inner;
      const a = inner;
      const b = outer;
      const m = new Array(12);
      for (let r = 0; r < 4; r += 1) {
        for (let c = 0; c < 3; c += 1) {
          m[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c] + (r === 3 ? b[9 + c] : 0);
        }
      }
      return m;
    }
    function apply(m, x, y, z) {
      if (!m) return [x, y, z];
      return [x * m[0] + y * m[3] + z * m[6] + m[9], x * m[1] + y * m[4] + z * m[7] + m[10], x * m[2] + y * m[5] + z * m[8] + m[11]];
    }

    // スライサー(Bambu Studio・PrusaSlicer)が塗った色(paint_color・slic3rpe:mmu_segmentation)は、三角形を細かく分けて塗った木を16進で書いたもの。葉の色のうちいちばん多いものを三角形の色にする(近似)。
    function paintedFilament(code) {
      const text = String(code || "").trim();
      if (!text) return 0;
      const votes = new Map();
      for (let i = text.length - 1; i >= 0; i -= 1) {
        const nibble = parseInt(text[i], 16);
        if (Number.isNaN(nibble)) return 0;
        if ((nibble & 3) !== 0) continue;
        let state = nibble >> 2;
        if (state === 3 && i > 0) {
          i -= 1;
          state = parseInt(text[i], 16) + 3;
        }
        votes.set(state, (votes.get(state) || 0) + 1);
      }
      let best = 0;
      let bestCount = -1;
      votes.forEach((count, state) => {
        if (state !== 0 && count > bestCount) { best = state; bestCount = count; }
      });
      return best;
    }

    async function parse3mf(buffer) {
      const zip = await unzip(buffer);
      const readText = async (name) => {
        const data = await zip.read(name);
        return data ? textDecoder.decode(data) : null;
      };
      let root = null;
      const rels = await readText("_rels/.rels");
      if (rels) {
        walkXml(rels, (name, attrText) => {
          if (name !== "Relationship" || root) return;
          const attrs = attributesOf(attrText);
          if (/3dmodel/i.test(attrs.Type || "")) root = String(attrs.Target || "").replace(/^\/+/, "");
        }, () => {});
      }
      if (!root || !zip.names.includes(root)) root = zip.names.find((name) => /^3D\/.*\.model$/i.test(name)) || zip.names.find((name) => /\.model$/i.test(name));
      if (!root) fail("3MF の中に模型(.model)がありません");

      const filamentColors = [];
      const objectFilament = new Map();
      for (const name of zip.names) {
        if (!/^Metadata\/.*\.(config|json)$/i.test(name)) continue;
        const text = await readText(name);
        if (!text) continue;
        if (!filamentColors.length) {
          const json = /"(?:filament_colour|filament_color|extruder_colour)"\s*:\s*\[([^\]]*)\]/.exec(text);
          const ini = /^;?\s*(?:filament_colour|extruder_colour)\s*=\s*(.+)$/m.exec(text);
          const list = json ? json[1].split(",").map((item) => item.replace(/["\s]/g, "")) : ini ? ini[1].split(/[;,]/).map((item) => item.trim()) : [];
          list.forEach((item) => { const c = parseColor(item); if (c) filamentColors.push(c); });
        }
        if (/model_settings/i.test(name) || /Slic3r_PE_model/i.test(name)) {
          let current = null;
          walkXml(text, (tag, attrText) => {
            const attrs = attributesOf(attrText);
            if (tag === "object") current = attrs.id;
            else if (tag === "metadata" && current && /^extruder$/i.test(attrs.key || "") && !objectFilament.has(current)) objectFilament.set(current, Number(attrs.value) || 0);
          }, (tag) => { if (tag === "object") current = null; });
        }
      }

      const models = new Map();
      let unit = "millimeter";
      const loadModel = async (path) => {
        if (models.has(path)) return models.get(path);
        const text = await readText(path);
        if (text == null) fail("3MF の中の " + path + " がありません");
        const model = { objects: new Map(), groups: new Map(), build: [] };
        models.set(path, model);
        let object = null;
        let group = null;
        let inBuild = false;
        walkXml(text, (name, attrText) => {
          switch (name) {
            case "model": {
              if (path === root) unit = attributesOf(attrText).unit || unit;
              break;
            }
            case "object": {
              const attrs = attributesOf(attrText);
              object = { id: attrs.id, pid: attrs.pid, pindex: attrs.pindex, vertices: [], triangles: [], components: [] };
              model.objects.set(attrs.id, object);
              break;
            }
            case "vertex": {
              if (!object) break;
              const attrs = attributesOf(attrText);
              object.vertices.push(Number(attrs.x), Number(attrs.y), Number(attrs.z));
              break;
            }
            case "triangle": {
              if (!object) break;
              const attrs = attributesOf(attrText);
              object.triangles.push({
                v: [Number(attrs.v1), Number(attrs.v2), Number(attrs.v3)],
                pid: attrs.pid, p1: attrs.p1, p2: attrs.p2, p3: attrs.p3,
                paint: attrs.paint_color || attrs["slic3rpe:mmu_segmentation"] || attrs.mmu_segmentation,
              });
              break;
            }
            case "component": {
              if (!object) break;
              const attrs = attributesOf(attrText);
              object.components.push({ objectid: attrs.objectid, transform: parseTransform(attrs.transform), path: attrs.path || attrs["p:path"] });
              break;
            }
            case "basematerials":
            case "colorgroup": {
              group = [];
              model.groups.set(attributesOf(attrText).id, group);
              break;
            }
            case "base": {
              if (group) group.push(parseColor(attributesOf(attrText).displaycolor));
              break;
            }
            case "color": {
              if (group) group.push(parseColor(attributesOf(attrText).color));
              break;
            }
            case "build": inBuild = true; break;
            case "item": {
              if (!inBuild) break;
              const attrs = attributesOf(attrText);
              model.build.push({ objectid: attrs.objectid, transform: parseTransform(attrs.transform), path: attrs.path || attrs["p:path"] });
              break;
            }
            default: break;
          }
        }, (name) => {
          if (name === "object") object = null;
          else if (name === "basematerials" || name === "colorgroup") group = null;
          else if (name === "build") inBuild = false;
        });
        return model;
      };

      const rootModel = await loadModel(root);
      const sink = triangleSink();
      const warnings = [];
      let colored = false;
      const scale = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 }[unit] ?? 1;
      const filamentColor = (n) => filamentColors[n - 1] || null;
      const emit = async (path, objectId, transform, depth, rootObjectId) => {
        if (depth > 32) fail("3MF の部品の入れ子が深すぎます");
        const model = await loadModel(path);
        const object = model.objects.get(objectId);
        if (!object) return;
        const topId = rootObjectId ?? objectId;
        const objectColor = filamentColor(objectFilament.get(topId) || objectFilament.get(objectId) || 0);
        const groupColor = (pid, index) => {
          const groupList = pid != null ? model.groups.get(pid) : null;
          if (!groupList) return null;
          return groupList[Number(index) || 0] || null;
        };
        const fallback = groupColor(object.pid, object.pindex) || objectColor;
        const v = object.vertices;
        for (const triangle of object.triangles) {
          const corner = triangle.v.map((index) => apply(transform, v[index * 3] * scale, v[index * 3 + 1] * scale, v[index * 3 + 2] * scale));
          let rgba = null;
          const painted = triangle.paint ? filamentColor(paintedFilament(triangle.paint)) : null;
          if (painted) rgba = [...painted, ...painted, ...painted];
          else if (triangle.pid != null || triangle.p1 != null) {
            const pid = triangle.pid ?? object.pid;
            const c1 = groupColor(pid, triangle.p1 ?? object.pindex);
            if (c1) {
              const c2 = triangle.p2 != null ? groupColor(pid, triangle.p2) || c1 : c1;
              const c3 = triangle.p3 != null ? groupColor(pid, triangle.p3) || c1 : c1;
              rgba = [...c1, ...c2, ...c3];
            }
          }
          if (!rgba && fallback) rgba = [...fallback, ...fallback, ...fallback];
          if (rgba) colored = true;
          sink.add(corner[0], corner[1], corner[2], rgba ? rgba.map((n) => n ?? 255) : null);
        }
        for (const component of object.components) {
          await emit(component.path ? component.path.replace(/^\/+/, "") : path, component.objectid, combine(transform, component.transform), depth + 1, topId);
        }
      };
      if (!rootModel.build.length) rootModel.objects.forEach((_, id) => rootModel.build.push({ objectid: id, transform: null }));
      for (const item of rootModel.build) {
        await emit(item.path ? item.path.replace(/^\/+/, "") : root, item.objectid, item.transform ? item.transform.map((n, i) => (i >= 9 ? n * scale : n)) : null, 0);
      }
      const finished = sink.finish();
      void colored;
      return { ...result(finished, { format: "3mf", unit: "mm" }), warnings };
    }

    // ---------------- GLB(glTF 2.0 のバイナリ) ----------------
    const COMPONENT = {
      5120: [Int8Array, 1, 127], 5121: [Uint8Array, 1, 255], 5122: [Int16Array, 2, 32767],
      5123: [Uint16Array, 2, 65535], 5125: [Uint32Array, 4, 4294967295], 5126: [Float32Array, 4, 1],
    };
    const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

    function parseGlb(buffer) {
      const view = new DataView(buffer);
      if (buffer.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67) fail("GLB として読めません(.gltf の文字の形式は対象外です)");
      if (view.getUint32(4, true) !== 2) fail("glTF 2.0 ではない GLB です");
      let json = null;
      let bin = null;
      let at = 12;
      while (at + 8 <= buffer.byteLength) {
        const length = view.getUint32(at, true);
        const type = view.getUint32(at + 4, true);
        if (type === 0x4e4f534a) json = JSON.parse(textDecoder.decode(new Uint8Array(buffer, at + 8, length)));
        else if (type === 0x004e4942) bin = new Uint8Array(buffer, at + 8, length);
        at += 8 + length;
      }
      if (!json) fail("GLB に JSON がありません");
      const required = json.extensionsRequired || [];
      if (required.includes("KHR_draco_mesh_compression")) fail("Draco で圧縮した GLB には、まだ対応していません");
      if (required.includes("EXT_meshopt_compression")) fail("meshopt で圧縮した GLB には、まだ対応していません");
      const bufferData = (index) => {
        const info = json.buffers?.[index];
        if (!info) fail("GLB のバッファがありません");
        if (info.uri == null) {
          if (!bin) fail("GLB のバイナリがありません");
          return bin;
        }
        const data = /^data:[^;]*;base64,(.*)$/.exec(info.uri);
        if (!data) fail("外のファイルを読む glTF には対応していません");
        const raw = atob(data[1]);
        const out = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
        return out;
      };
      const readAccessor = (index) => {
        const accessor = json.accessors?.[index];
        if (!accessor) fail("GLB のアクセサがありません");
        const [Type, bytes, maxValue] = COMPONENT[accessor.componentType] || fail("GLB の数の型が分かりません");
        const size = SIZE[accessor.type] || 1;
        const count = accessor.count;
        const out = new Float32Array(count * size);
        if (accessor.bufferView != null) {
          const bufferView = json.bufferViews[accessor.bufferView];
          const data = bufferData(bufferView.buffer);
          const base = data.byteOffset + (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
          const stride = bufferView.byteStride || bytes * size;
          const dv = new DataView(data.buffer);
          const get = {
            5120: (o) => dv.getInt8(o), 5121: (o) => dv.getUint8(o), 5122: (o) => dv.getInt16(o, true),
            5123: (o) => dv.getUint16(o, true), 5125: (o) => dv.getUint32(o, true), 5126: (o) => dv.getFloat32(o, true),
          }[accessor.componentType];
          const normalize = accessor.normalized && Type !== Float32Array;
          for (let i = 0; i < count; i += 1) {
            for (let k = 0; k < size; k += 1) {
              let value = get(base + i * stride + k * bytes);
              if (normalize) value = Math.max(value / maxValue, -1);
              out[i * size + k] = value;
            }
          }
        }
        if (accessor.sparse) {
          const sparse = accessor.sparse;
          const indices = readRaw(sparse.indices, sparse.count, sparse.indices.componentType, 1);
          const values = readRaw(sparse.values, sparse.count, accessor.componentType, size, accessor.normalized);
          for (let i = 0; i < sparse.count; i += 1) {
            for (let k = 0; k < size; k += 1) out[indices[i] * size + k] = values[i * size + k];
          }
        }
        return { data: out, size, count };
      };
      const readRaw = (ref, count, componentType, size, normalized) => {
        const bufferView = json.bufferViews[ref.bufferView];
        const data = bufferData(bufferView.buffer);
        const [Type, bytes, maxValue] = COMPONENT[componentType];
        const dv = new DataView(data.buffer);
        const base = data.byteOffset + (bufferView.byteOffset || 0) + (ref.byteOffset || 0);
        const out = new Float32Array(count * size);
        for (let i = 0; i < count * size; i += 1) {
          const o = base + i * bytes;
          let value = componentType === 5126 ? dv.getFloat32(o, true) : componentType === 5125 ? dv.getUint32(o, true)
            : componentType === 5123 ? dv.getUint16(o, true) : componentType === 5122 ? dv.getInt16(o, true)
              : componentType === 5121 ? dv.getUint8(o) : dv.getInt8(o);
          if (normalized && Type !== Float32Array) value = Math.max(value / maxValue, -1);
          out[i] = value;
        }
        return out;
      };

      const multiply = (a, b) => {
        const out = new Array(16);
        for (let c = 0; c < 4; c += 1) {
          for (let r = 0; r < 4; r += 1) {
            out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
          }
        }
        return out;
      };
      const localMatrix = (node) => {
        if (Array.isArray(node.matrix) && node.matrix.length === 16) return node.matrix;
        const [tx, ty, tz] = node.translation || [0, 0, 0];
        const [x, y, z, w] = node.rotation || [0, 0, 0, 1];
        const [sx, sy, sz] = node.scale || [1, 1, 1];
        return [
          (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
          2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
          2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
          tx, ty, tz, 1,
        ];
      };
      const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      const sink = triangleSink();
      const warnings = [];
      let textured = false;
      const drawMesh = (meshIndex, matrix) => {
        const mesh = json.meshes?.[meshIndex];
        if (!mesh) return;
        for (const primitive of mesh.primitives || []) {
          const mode = primitive.mode ?? 4;
          if (mode < 4 || primitive.attributes?.POSITION == null) continue;
          if (primitive.extensions?.KHR_draco_mesh_compression) fail("Draco で圧縮した GLB には、まだ対応していません");
          const position = readAccessor(primitive.attributes.POSITION);
          const color = primitive.attributes.COLOR_0 != null ? readAccessor(primitive.attributes.COLOR_0) : null;
          const material = json.materials?.[primitive.material];
          const pbr = material?.pbrMetallicRoughness || {};
          if (pbr.baseColorTexture) textured = true;
          const factor = pbr.baseColorFactor || [1, 1, 1, 1];
          const hasColor = Boolean(color) || primitive.material != null;
          let index = primitive.indices != null ? readAccessor(primitive.indices).data : null;
          const vertexCount = index ? index.length : position.count;
          const at = (i) => (index ? index[i] : i);
          const triangles = [];
          if (mode === 4) for (let i = 0; i + 2 < vertexCount; i += 3) triangles.push([at(i), at(i + 1), at(i + 2)]);
          else if (mode === 5) for (let i = 0; i + 2 < vertexCount; i += 1) triangles.push(i % 2 ? [at(i + 1), at(i), at(i + 2)] : [at(i), at(i + 1), at(i + 2)]);
          else if (mode === 6) for (let i = 1; i + 1 < vertexCount; i += 1) triangles.push([at(0), at(i), at(i + 1)]);
          const p = position.data;
          const m = matrix;
          // glTF は Y が上。ここでは Z を上にそろえる((x, y, z) → (x, -z, y))。長さはメートルなので mm に
          const corner = (i) => {
            const x = p[i * 3];
            const y = p[i * 3 + 1];
            const z = p[i * 3 + 2];
            const wx = m[0] * x + m[4] * y + m[8] * z + m[12];
            const wy = m[1] * x + m[5] * y + m[9] * z + m[13];
            const wz = m[2] * x + m[6] * y + m[10] * z + m[14];
            return [wx * 1000, -wz * 1000, wy * 1000];
          };
          const colorAt = (i) => {
            let r = factor[0];
            let g = factor[1];
            let b = factor[2];
            let a = factor[3] ?? 1;
            if (color) {
              r *= color.data[i * color.size];
              g *= color.data[i * color.size + 1];
              b *= color.data[i * color.size + 2];
              if (color.size === 4) a *= color.data[i * color.size + 3];
            }
            // glTF の色は線形。画面の色(sRGB)に直す
            const toSrgb = (v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)));
            return [toSrgb(r), toSrgb(g), toSrgb(b), Math.round(255 * Math.min(1, Math.max(0, a)))];
          };
          for (const [a, b, c] of triangles) {
            sink.add(corner(a), corner(b), corner(c), hasColor ? [...colorAt(a), ...colorAt(b), ...colorAt(c)] : null);
          }
        }
      };
      const visit = (nodeIndex, parent, depth) => {
        const node = json.nodes?.[nodeIndex];
        if (!node || depth > 64) return;
        const matrix = multiply(parent, localMatrix(node));
        if (node.mesh != null) drawMesh(node.mesh, matrix);
        (node.children || []).forEach((child) => visit(child, matrix, depth + 1));
      };
      const scene = json.scenes?.[json.scene ?? 0];
      if (scene) scene.nodes.forEach((n) => visit(n, identity, 0));
      else if (json.meshes) json.meshes.forEach((_, i) => drawMesh(i, identity));
      if (textured) warnings.push("模様(テクスチャ)は表示しません。基本の色で描きます");
      const out = result(sink.finish(), { format: "glb", unit: "mm" });
      return { ...out, warnings: [...out.warnings, ...warnings] };
    }

    function kindOf(name, buffer) {
      const lower = String(name || "").toLowerCase();
      const head = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
      if (head[0] === 0x67 && head[1] === 0x6c && head[2] === 0x54 && head[3] === 0x46) return "glb";
      if (head[0] === 0x50 && head[1] === 0x4b) return "3mf";
      if (lower.endsWith(".glb")) return "glb";
      if (lower.endsWith(".3mf")) return "3mf";
      return "stl";
    }

    async function gunzip(buffer) {
      const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
      return new Response(stream).arrayBuffer();
    }

    function bytesOfBase64(text) {
      const raw = atob(String(text).replace(/\s+/g, ""));
      const out = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
      return out.buffer;
    }

    function bytesOfChunks(chunks) {
      const parts = chunks.map((chunk) => new Uint8Array(bytesOfBase64(chunk)));
      const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
      let at = 0;
      for (const part of parts) { out.set(part, at); at += part.length; }
      return out.buffer;
    }

    async function parseMesh(input) {
      let buffer = input.buffer || (Array.isArray(input.chunks) ? bytesOfChunks(input.chunks) : bytesOfBase64(input.base64 || ""));
      if (input.gzip) buffer = await gunzip(buffer);
      const kind = input.kind || kindOf(input.name, buffer);
      if (kind === "glb") return parseGlb(buffer);
      if (kind === "3mf") return parse3mf(buffer);
      return parseStl(buffer);
    }

    return { parseMesh, kindOf, paintedFilament };
  }

  const parsers = meshParsers();

  // Worker で読む。作れない(古いブラウザ・CSP で止められた)ときは、この画面で読む(遅いが動く)。
  let workerUrl = null;
  function workerSource() {
    return "const P = (" + meshParsers.toString() + ")();\n"
      + "self.onmessage = async (event) => {\n"
      + "  try {\n"
      + "    const mesh = await P.parseMesh(event.data);\n"
      + "    const transfer = [mesh.positions.buffer]; if (mesh.colors) transfer.push(mesh.colors.buffer);\n"
      + "    self.postMessage({ mesh }, transfer);\n"
      + "  } catch (error) { self.postMessage({ error: String(error && error.message || error), user: Boolean(error && error.meshUserMessage) }); }\n"
      + "};\n";
  }
  function parseInWorker(input) {
    return new Promise((resolve, reject) => {
      let worker = null;
      try {
        if (!workerUrl) workerUrl = URL.createObjectURL(new Blob([workerSource()], { type: "text/javascript" }));
        worker = new Worker(workerUrl);
      } catch {
        worker = null;
      }
      if (!worker) {
        parsers.parseMesh(input).then(resolve, reject);
        return;
      }
      worker.onmessage = (event) => {
        worker.terminate();
        if (event.data.error) {
          const error = new Error(event.data.error);
          error.meshUserMessage = event.data.user;
          reject(error);
        } else resolve(event.data.mesh);
      };
      worker.onerror = (event) => {
        worker.terminate();
        event.preventDefault?.();
        parsers.parseMesh(input).then(resolve, reject);
      };
      const transfer = input.buffer ? [input.buffer] : [];
      worker.postMessage(input, transfer);
    });
  }

  // ======================================================================
  // 描画(WebGL)
  // ======================================================================
  const mat = {
    perspective(fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy / 2);
      const nf = 1 / (near - far);
      return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
    },
    ortho(w, h, near, far) {
      const nf = 1 / (near - far);
      return [1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, 2 * nf, 0, 0, 0, (far + near) * nf, 1];
    },
    lookAt(eye, target, up) {
      let zx = eye[0] - target[0]; let zy = eye[1] - target[1]; let zz = eye[2] - target[2];
      let len = Math.hypot(zx, zy, zz) || 1;
      zx /= len; zy /= len; zz /= len;
      let xx = up[1] * zz - up[2] * zy; let xy = up[2] * zx - up[0] * zz; let xz = up[0] * zy - up[1] * zx;
      len = Math.hypot(xx, xy, xz) || 1;
      xx /= len; xy /= len; xz /= len;
      const yx = zy * xz - zz * xy; const yy = zz * xx - zx * xz; const yz = zx * xy - zy * xx;
      return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
        -(xx * eye[0] + xy * eye[1] + xz * eye[2]), -(yx * eye[0] + yy * eye[1] + yz * eye[2]), -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1];
    },
    multiply(a, b) {
      const out = new Array(16);
      for (let c = 0; c < 4; c += 1) {
        for (let r = 0; r < 4; r += 1) out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
      return out;
    },
  };

  function shaderSources(webgl2) {
    const head = webgl2 ? "#version 300 es\n" : "";
    const vs = head + (webgl2 ? "in vec3 aPos; in vec4 aColor; out vec3 vView; out vec3 vWorld; out vec4 vColor;\n"
      : "attribute vec3 aPos; attribute vec4 aColor; varying vec3 vView; varying vec3 vWorld; varying vec4 vColor;\n")
      + "uniform mat4 uView; uniform mat4 uProj;\n"
      + "void main() { vWorld = aPos; vec4 v = uView * vec4(aPos, 1.0); vView = v.xyz; vColor = aColor; gl_Position = uProj * v; }\n";
    const fs = head + (webgl2 ? "precision highp float; in vec3 vView; in vec3 vWorld; in vec4 vColor; out vec4 outColor;\n"
      : "#extension GL_OES_standard_derivatives : enable\nprecision highp float; varying vec3 vView; varying vec3 vWorld; varying vec4 vColor;\n")
      + "uniform vec4 uPlane; uniform float uClip; uniform vec4 uTint; uniform float uFlat;\n"
      + "void main() {\n"
      + "  if (uClip > 0.5 && dot(vWorld, uPlane.xyz) > uPlane.w) discard;\n"
      + "  vec4 base = uFlat > 0.5 ? uTint : vColor * uTint;\n"
      + "  vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));\n"
      + "  vec3 l = normalize(vec3(0.35, 0.45, 1.0));\n"
      + "  float diffuse = abs(dot(n, l));\n"
      + "  float shade = 0.32 + 0.68 * diffuse;\n"
      + "  if (!gl_FrontFacing && uFlat < 0.5) shade *= 0.72;\n"
      + "  vec3 rgb = uFlat > 0.5 ? base.rgb : base.rgb * shade;\n"
      + (webgl2 ? "  outColor = vec4(rgb, 1.0);\n" : "  gl_FragColor = vec4(rgb, 1.0);\n")
      + "}\n";
    return { vs, fs };
  }

  function createRenderer(canvas, mesh, options = {}) {
    const attrs = { antialias: true, stencil: true, depth: true, preserveDrawingBuffer: false, alpha: false, powerPreference: "default" };
    let gl = canvas.getContext("webgl2", attrs);
    const webgl2 = Boolean(gl);
    if (!gl) {
      gl = canvas.getContext("webgl", attrs) || canvas.getContext("experimental-webgl", attrs);
      if (!gl || !gl.getExtension("OES_standard_derivatives")) throw new Error("この環境では 3D を描けません(WebGL が使えません)");
    }
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error("3D の描画の準備に失敗しました: " + gl.getShaderInfoLog(shader));
      return shader;
    };
    const { vs, fs } = shaderSources(webgl2);
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(program, 0, "aPos");
    gl.bindAttribLocation(program, 1, "aColor");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("3D の描画の準備に失敗しました");
    const u = (name) => gl.getUniformLocation(program, name);
    const uniforms = { view: u("uView"), proj: u("uProj"), plane: u("uPlane"), clip: u("uClip"), tint: u("uTint"), flat: u("uFlat") };

    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
    let colorBuffer = null;
    if (mesh.colors) {
      colorBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.colors, gl.STATIC_DRAW);
    }
    const vertexCount = mesh.triangles * 3;
    const capBuffer = gl.createBuffer();

    const { min, max } = mesh.bounds;
    const center = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    const radius = Math.max(1e-6, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2);
    // 色の無いメッシュの色(読み取りの UNCOLORED と同じ 184,191,204)
    const baseColor = options.color || [184 / 255, 191 / 255, 204 / 255, 1];

    const state = {
      yaw: -Math.PI / 4, pitch: Math.PI / 6, distance: 1, target: center.slice(),
      section: null,
      cap: true,
    };
    const fov = (35 * Math.PI) / 180;
    const fitDistance = () => radius / Math.sin(fov / 2) * 1.05;
    state.distance = fitDistance();

    let frame = 0;
    let lost = false;
    canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); lost = true; });

    function planeOf() {
      if (!state.section) return null;
      const { axis, offset, flip } = state.section;
      const normal = [0, 0, 0];
      normal[axis] = flip ? -1 : 1;
      const at = min[axis] + (max[axis] - min[axis]) * offset;
      return { normal, w: flip ? -at : at, at };
    }

    function viewMatrices(width, height) {
      const cp = Math.cos(state.pitch);
      const eye = [
        state.target[0] + state.distance * cp * Math.cos(state.yaw),
        state.target[1] + state.distance * cp * Math.sin(state.yaw),
        state.target[2] + state.distance * Math.sin(state.pitch),
      ];
      const view = mat.lookAt(eye, state.target, [0, 0, 1]);
      const near = Math.max(state.distance - radius * 2, state.distance * 0.01);
      const far = state.distance + radius * 2;
      const proj = mat.perspective(fov, width / Math.max(1, height), near, far);
      return { view, proj, eye };
    }

    function draw() {
      frame = 0;
      if (lost) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      const bg = options.background || [0.97, 0.97, 0.98];
      gl.clearColor(bg[0], bg[1], bg[2], 1);
      gl.clearStencil(0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      gl.useProgram(program);
      const { view, proj } = viewMatrices(width, height);
      gl.uniformMatrix4fv(uniforms.view, false, view);
      gl.uniformMatrix4fv(uniforms.proj, false, proj);
      const plane = planeOf();
      gl.uniform1f(uniforms.clip, plane ? 1 : 0);
      gl.uniform4f(uniforms.plane, ...(plane ? [...plane.normal, plane.w] : [0, 0, 1, 0]));
      gl.uniform1f(uniforms.flat, 0);
      gl.uniform4f(uniforms.tint, ...(mesh.colors ? [1, 1, 1, 1] : baseColor));

      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      if (colorBuffer) {
        gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 0, 0);
      } else {
        gl.disableVertexAttribArray(1);
        gl.vertexAttrib4f(1, 1, 1, 1, 1);
      }
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.drawArrays(gl.TRIANGLES, 0, vertexCount);

      if (plane && state.cap) {
        // 切り口: 残した面を奥行きを見ずに全部重ね、重なりの数が奇数の所が物の内側(閉じた形のとき)。そこに板を塗る
        gl.enable(gl.STENCIL_TEST);
        gl.colorMask(false, false, false, false);
        gl.depthMask(false);
        gl.disable(gl.DEPTH_TEST);
        gl.stencilFunc(gl.ALWAYS, 0, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);
        gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
        gl.colorMask(true, true, true, true);
        gl.depthMask(true);
        gl.enable(gl.DEPTH_TEST);
        gl.stencilFunc(gl.NOTEQUAL, 0, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
        const axis = state.section.axis;
        const a = (axis + 1) % 3;
        const b = (axis + 2) % 3;
        const pad = radius * 0.1;
        const corners = [[min[a] - pad, min[b] - pad], [max[a] + pad, min[b] - pad], [max[a] + pad, max[b] + pad], [min[a] - pad, max[b] + pad]];
        const quad = new Float32Array(18);
        [0, 1, 2, 0, 2, 3].forEach((c, i) => {
          const p = [0, 0, 0];
          p[axis] = plane.at;
          p[a] = corners[c][0];
          p[b] = corners[c][1];
          quad.set(p, i * 3);
        });
        gl.bindBuffer(gl.ARRAY_BUFFER, capBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, quad, gl.DYNAMIC_DRAW);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        gl.disableVertexAttribArray(1);
        gl.vertexAttrib4f(1, 1, 1, 1, 1);
        gl.uniform1f(uniforms.clip, 0);
        gl.uniform1f(uniforms.flat, 1);
        const cap = options.capColor || [0.86, 0.38, 0.30, 1];
        gl.uniform4f(uniforms.tint, ...cap);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.disable(gl.STENCIL_TEST);
      }
      options.onDraw?.();
    }

    function requestDraw() {
      if (!frame) frame = requestAnimationFrame(draw);
    }

    const VIEWS = {
      iso: [-Math.PI / 4, Math.PI / 6],
      front: [-Math.PI / 2, 0],
      back: [Math.PI / 2, 0],
      right: [0, 0],
      left: [Math.PI, 0],
      top: [-Math.PI / 2, Math.PI / 2 - 1e-4],
      bottom: [-Math.PI / 2, -Math.PI / 2 + 1e-4],
    };

    return {
      draw,
      requestDraw,
      get state() { return state; },
      rotate(dx, dy) {
        state.yaw -= dx * 0.008;
        state.pitch = Math.max(-Math.PI / 2 + 1e-4, Math.min(Math.PI / 2 - 1e-4, state.pitch + dy * 0.008));
        requestDraw();
      },
      pan(dx, dy) {
        const height = Math.max(1, canvas.clientHeight);
        const perPixel = (2 * state.distance * Math.tan(fov / 2)) / height;
        const sy = Math.sin(state.yaw);
        const cy = Math.cos(state.yaw);
        const sp = Math.sin(state.pitch);
        const cp = Math.cos(state.pitch);
        const right = [-sy, cy, 0];
        const up = [-sp * cy, -sp * sy, cp];
        for (let k = 0; k < 3; k += 1) state.target[k] += (-dx * right[k] + dy * up[k]) * perPixel;
        requestDraw();
      },
      zoom(factor) {
        state.distance = Math.max(radius * 0.05, Math.min(radius * 40, state.distance * factor));
        requestDraw();
      },
      setView(name) {
        const [yaw, pitch] = VIEWS[name] || VIEWS.iso;
        state.yaw = yaw;
        state.pitch = pitch;
        state.target = center.slice();
        state.distance = fitDistance();
        requestDraw();
      },
      setSection(section) {
        state.section = section ? { axis: section.axis ?? 2, offset: Math.min(1, Math.max(0, section.offset ?? 0.5)), flip: Boolean(section.flip) } : null;
        requestDraw();
      },
      setCap(on) {
        state.cap = Boolean(on);
        requestDraw();
      },
      // 今の絵を画像に(描いた直後に読む)
      snapshot(type = "image/png", quality) {
        draw();
        return canvas.toDataURL(type, quality);
      },
      dispose() {
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        gl.deleteBuffer(positionBuffer);
        if (colorBuffer) gl.deleteBuffer(colorBuffer);
        gl.deleteBuffer(capBuffer);
        gl.deleteProgram(program);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      },
      bounds: mesh.bounds,
      radius,
    };
  }

  function attachControls(canvas, renderer) {
    const pointers = new Map();
    let mode = null;
    let pinch = 0;
    const onDown = (event) => {
      canvas.setPointerCapture?.(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      mode = event.button === 2 || event.button === 1 || event.shiftKey ? "pan" : "rotate";
      if (pointers.size === 2) {
        const [p, q] = [...pointers.values()];
        pinch = Math.hypot(p.x - q.x, p.y - q.y);
      }
      event.preventDefault();
    };
    const onMove = (event) => {
      const last = pointers.get(event.pointerId);
      if (!last) return;
      const dx = event.clientX - last.x;
      const dy = event.clientY - last.y;
      last.x = event.clientX;
      last.y = event.clientY;
      if (pointers.size >= 2) {
        const [p, q] = [...pointers.values()];
        const distance = Math.hypot(p.x - q.x, p.y - q.y);
        if (pinch > 0 && distance > 0) renderer.zoom(pinch / distance);
        pinch = distance;
        renderer.pan(dx / 2, dy / 2);
      } else if (mode === "pan") renderer.pan(dx, dy);
      else renderer.rotate(dx, dy);
      event.preventDefault();
    };
    const onUp = (event) => {
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinch = 0;
    };
    const onWheel = (event) => {
      event.preventDefault();
      renderer.zoom(Math.exp(Math.max(-1, Math.min(1, event.deltaY / 300))));
    };
    const onContext = (event) => event.preventDefault();
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("contextmenu", onContext);
    return () => {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onContext);
    };
  }

  // ======================================================================
  // 見る窓(道具の帯 + 絵)。エディタと保存HTMLで同じ。
  // 同時に動かす窓は MAX_ACTIVE まで(WebGL の窓の数には上限がある)。超えたら古い窓を静止画に戻す。
  // ======================================================================
  const MAX_ACTIVE = 4;
  const active = [];

  function formatSize(bounds) {
    const d = [0, 1, 2].map((k) => bounds.max[k] - bounds.min[k]);
    const digits = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
    return d.map(digits).join(" × ") + " mm";
  }

  // ======================================================================
  // 見せる向き(Issue #336。エディタで決め、保存HTMLもその向きで見せる)。ファイルの座標はそのままで、見るときだけ回す。
  //   書き方: "<上にするファイルの軸> <水平に回す角度>"。軸は +Z・-Z・+Y・-Y・+X・-X、角度は 90・180・270(0 は書かない)。
  //   "+Y" = ファイルの +Y を上にする(Y が上の CAD)。"+Z"(0°)はそのまま = 空の文字。読めない値はそのまま扱う。
  //   CAD によって上の軸が違う(Z が上・Y が上)ので、上の軸を選び、前を水平に回して決める(6 × 4 = 24 通り。鏡に映した向きは作らない)。
  // ======================================================================
  const ORIENT_UPS = ["+Z", "-Z", "+Y", "-Y", "+X", "-X"];
  function orientationOf(code) {
    const found = /^([+-][XYZ])(?: (90|180|270))?$/.exec(String(code || "").trim().toUpperCase());
    return found ? { up: found[1], turn: Number(found[2] || 0) } : { up: "+Z", turn: 0 };
  }
  function orientationCode(up, turn) {
    const t = ((Number(turn) % 360) + 360) % 360;
    const u = ORIENT_UPS.includes(up) ? up : "+Z";
    return u === "+Z" && !t ? "" : u + (t ? " " + t : "");
  }
  function orientationMatrix(code) {
    const { up, turn } = orientationOf(code);
    const base = {
      "+Z": [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
      "-Z": [[1, 0, 0], [0, -1, 0], [0, 0, -1]],
      "+Y": [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
      "-Y": [[1, 0, 0], [0, 0, 1], [0, -1, 0]],
      "+X": [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
      "-X": [[0, 0, 1], [0, 1, 0], [-1, 0, 0]],
    }[up];
    let m = base;
    for (let k = 0; k < turn / 90; k += 1) m = [[-m[1][0], -m[1][1], -m[1][2]], m[0].slice(), m[2].slice()];
    return m;
  }
  function orientMesh(mesh, code) {
    if (!orientationCode(orientationOf(code).up, orientationOf(code).turn)) return mesh;
    const m = orientationMatrix(code);
    const source = mesh.positions;
    const positions = new Float32Array(source.length);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < source.length; i += 3) {
      const x = source[i]; const y = source[i + 1]; const z = source[i + 2];
      for (let k = 0; k < 3; k += 1) {
        const v = m[k][0] * x + m[k][1] * y + m[k][2] * z;
        positions[i + k] = v;
        if (v < min[k]) min[k] = v;
        if (v > max[k]) max[k] = v;
      }
    }
    if (!source.length) return mesh;
    return { ...mesh, positions, bounds: { min, max } };
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function mount(host, { source, poster = "", name = "", label = "", onSnapshot = null, autoOpen = false, orientation = "", onOrient = null } = {}) {
    host.classList.add("mesh-viewer");
    host.replaceChildren();
    const stage = el("div", "mesh-stage");
    const posterImage = el("img", "mesh-poster");
    posterImage.alt = name ? name + "(3D の模型)" : "3D の模型";
    posterImage.draggable = false;
    if (poster) posterImage.src = poster;
    else posterImage.hidden = true;
    const placeholder = el("div", "mesh-placeholder", label || name || "3D の模型");
    placeholder.hidden = Boolean(poster);
    const openButton = el("button", "mesh-open", "3D で見る");
    openButton.type = "button";
    const message = el("div", "mesh-message");
    message.hidden = true;
    stage.append(posterImage, placeholder, openButton, message);
    const bar = el("div", "mesh-bar");
    bar.hidden = true;
    host.append(stage, bar);

    let renderer = null;
    let detach = null;
    let canvas = null;
    let loading = false;
    let resizeObserver = null;
    let parsed = null;
    let orient = orientationCode(orientationOf(orientation).up, orientationOf(orientation).turn);
    let refreshBar = null;
    const api = {
      open, close, setOrientation,
      get renderer() { return renderer; },
      get isOpen() { return Boolean(renderer); },
      get orientation() { return orient; },
    };
    host.meshViewer = api;

    function showMessage(text) {
      message.textContent = text;
      message.hidden = !text;
    }

    function buildBar(mesh) {
      bar.replaceChildren();
      const views = [["iso", "斜め"], ["front", "前"], ["top", "上"], ["right", "右"]];
      const viewGroup = el("div", "mesh-bar-group");
      views.forEach(([key, label]) => {
        const button = el("button", "mesh-view", label);
        button.type = "button";
        button.dataset.view = key;
        button.addEventListener("click", () => renderer?.setView(key));
        viewGroup.append(button);
      });
      const sectionGroup = el("div", "mesh-bar-group mesh-section");
      const axis = el("select", "mesh-section-axis");
      axis.setAttribute("aria-label", "断面");
      [["", "断面なし"], ["0", "断面 X"], ["1", "断面 Y"], ["2", "断面 Z"]].forEach(([value, label]) => {
        const option = el("option", "", label);
        option.value = value;
        axis.append(option);
      });
      const slider = el("input", "mesh-section-offset");
      slider.type = "range";
      slider.min = "0";
      slider.max = "1000";
      slider.value = "500";
      slider.setAttribute("aria-label", "断面の位置");
      slider.disabled = true;
      const flip = el("button", "mesh-section-flip", "反対側");
      flip.type = "button";
      flip.disabled = true;
      flip.setAttribute("aria-pressed", "false");
      const apply = () => {
        const on = axis.value !== "";
        slider.disabled = !on;
        flip.disabled = !on;
        renderer?.setSection(on ? { axis: Number(axis.value), offset: Number(slider.value) / 1000, flip: flip.getAttribute("aria-pressed") === "true" } : null);
      };
      axis.addEventListener("change", apply);
      slider.addEventListener("input", apply);
      flip.addEventListener("click", () => {
        flip.setAttribute("aria-pressed", flip.getAttribute("aria-pressed") === "true" ? "false" : "true");
        apply();
      });
      sectionGroup.append(axis, slider, flip);
      const info = el("span", "mesh-info", formatSize(mesh.bounds) + " · " + mesh.triangles.toLocaleString() + " 三角形");
      let orientGroup = null;
      let upSelect = null;
      let resetButton = null;
      if (onOrient) {
        orientGroup = el("div", "mesh-bar-group mesh-orient");
        upSelect = el("select", "mesh-orient-up");
        upSelect.setAttribute("aria-label", "上にする向き");
        upSelect.title = "ファイルのどの軸を上にして見せるか(CAD によって Z が上・Y が上と違う)";
        [["+Z", "上: +Z"], ["-Z", "上: −Z"], ["+Y", "上: +Y"], ["-Y", "上: −Y"], ["+X", "上: +X"], ["-X", "上: −X"]].forEach(([value, text]) => {
          const option = el("option", "", text);
          option.value = value;
          upSelect.append(option);
        });
        const turnButton = el("button", "mesh-orient-turn", "水平に 90°");
        turnButton.type = "button";
        turnButton.title = "上の向きを軸に 90° 回す(前にする面を選ぶ)";
        resetButton = el("button", "mesh-orient-reset", "元の向き");
        resetButton.type = "button";
        resetButton.title = "ファイルのままの向きに戻す";
        upSelect.addEventListener("change", () => setOrientation(orientationCode(upSelect.value, 0), true));
        turnButton.addEventListener("click", () => {
          const now = orientationOf(orient);
          setOrientation(orientationCode(now.up, now.turn + 90), true);
        });
        resetButton.addEventListener("click", () => setOrientation("", true));
        orientGroup.append(upSelect, turnButton, resetButton);
      }
      refreshBar = (current) => {
        info.textContent = formatSize(current.bounds) + " · " + current.triangles.toLocaleString() + " 三角形";
        if (upSelect) upSelect.value = orientationOf(orient).up;
        if (resetButton) resetButton.hidden = !orient;
        apply();
      };
      refreshBar(mesh);
      const tail = el("div", "mesh-bar-group mesh-bar-tail");
      if (onSnapshot) {
        const shot = el("button", "mesh-snapshot", "この向きを表紙に");
        shot.type = "button";
        shot.title = "今の向きの絵を、開く前の静止画・印刷の絵にする";
        shot.addEventListener("click", () => {
          if (!renderer) return;
          const image = renderer.snapshot("image/png");
          posterImage.src = image;
          posterImage.hidden = false;
          onSnapshot(image);
        });
        tail.append(shot);
      }
      const closeButton = el("button", "mesh-close", "閉じる");
      closeButton.type = "button";
      closeButton.title = "3D をやめて静止画に戻す";
      closeButton.addEventListener("click", () => close());
      tail.append(closeButton);
      bar.append(...[viewGroup, sectionGroup, orientGroup, info, tail].filter(Boolean));
      if (mesh.warnings?.length) {
        const warn = el("span", "mesh-warning", mesh.warnings.join(" / "));
        bar.append(warn);
      }
    }

    async function open() {
      if (renderer || loading) return;
      loading = true;
      openButton.disabled = true;
      openButton.textContent = "読み込み中…";
      showMessage("");
      const times = { started: performance.now() };
      api.lastTimings = times;
      try {
        const input = await source();
        times.source = Math.round(performance.now() - times.started);
        const mesh = await parseInWorker(input);
        times.parsed = Math.round(performance.now() - times.started);
        if (!host.isConnected) return;
        while (active.length >= MAX_ACTIVE) active.shift().close();
        parsed = mesh;
        const shown = orientMesh(mesh, orient);
        startRender(shown);
        posterImage.hidden = true;
        placeholder.hidden = true;
        openButton.hidden = true;
        buildBar(shown);
        bar.hidden = false;
        host.classList.add("is-open");
        active.push(api);
        times.prepared = Math.round(performance.now() - times.started);
        renderer.draw();
        times.drawn = Math.round(performance.now() - times.started);
        if (!poster && onSnapshot) {
          const image = renderer.snapshot("image/png");
          posterImage.src = image;
          poster = image;
          onSnapshot(image);
        }
        host.dispatchEvent(new CustomEvent("meshopen", { detail: { triangles: mesh.triangles, bounds: mesh.bounds, format: mesh.format, warnings: mesh.warnings } }));
      } catch (error) {
        openButton.hidden = false;
        openButton.disabled = false;
        openButton.textContent = "3D で見る";
        showMessage(error?.meshUserMessage || /対応|読め|ありません|WebGL/.test(String(error?.message)) ? String(error.message) : "3D の模型を読めませんでした");
        host.dispatchEvent(new CustomEvent("mesherror", { detail: { message: String(error?.message || error) } }));
      } finally {
        loading = false;
        if (!renderer) {
          openButton.disabled = false;
          openButton.textContent = "3D で見る";
        }
      }
    }

    // 向きを変えるときは作り直す(WebGL の窓は捨てると使い直せないので、canvas ごと)。
    function startRender(mesh) {
      canvas = el("canvas", "mesh-canvas");
      canvas.tabIndex = 0;
      canvas.setAttribute("aria-label", "3D の模型(ドラッグで回す・Shift+ドラッグで動かす・ホイールで寄せる)");
      stage.append(canvas);
      renderer = createRenderer(canvas, mesh, { onDraw: null });
      detach = attachControls(canvas, renderer);
      resizeObserver = new ResizeObserver(() => renderer?.requestDraw());
      resizeObserver.observe(canvas);
    }
    function stopRender() {
      resizeObserver?.disconnect();
      resizeObserver = null;
      detach?.();
      detach = null;
      renderer?.dispose();
      renderer = null;
      canvas?.remove();
      canvas = null;
    }

    // fromUser のときだけ onOrient で呼ぶ側に知らせる(Undo などで呼ぶ側から変えるときは知らせない)。
    function setOrientation(code, fromUser = false) {
      const next = orientationCode(orientationOf(code).up, orientationOf(code).turn);
      if (next === orient) return;
      orient = next;
      if (renderer && parsed) redraw();
      if (fromUser) onOrient?.(orient);
    }
    function redraw() {
      const keep = renderer.state;
      const view = { yaw: keep.yaw, pitch: keep.pitch, distance: keep.distance, cap: keep.cap };
      stopRender();
      const shown = orientMesh(parsed, orient);
      startRender(shown);
      Object.assign(renderer.state, view);
      refreshBar?.(shown);
      renderer.draw();
      host.dispatchEvent(new CustomEvent("meshorient", { detail: { orientation: orient, bounds: shown.bounds } }));
    }

    function close() {
      if (!renderer) return;
      const index = active.indexOf(api);
      if (index >= 0) active.splice(index, 1);
      stopRender();
      parsed = null;
      refreshBar = null;
      bar.hidden = true;
      bar.replaceChildren();
      posterImage.hidden = !posterImage.getAttribute("src");
      placeholder.hidden = !posterImage.hidden;
      openButton.hidden = false;
      openButton.disabled = false;
      openButton.textContent = "3D で見る";
      host.classList.remove("is-open");
    }

    openButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      open();
    });
    if (autoOpen) {
      if (typeof IntersectionObserver === "function") {
        const near = new IntersectionObserver((entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          near.disconnect();
          open();
        }, { rootMargin: "50% 0px" });
        near.observe(host);
      } else open();
    }
    return api;
  }

  function closeAll() {
    while (active.length) active.shift().close();
  }

  const moduleSource = () => "(" + meshViewerFactory.toString() + ")()";

  return Object.freeze({ moduleSource, parse: parsers.parseMesh, parseInWorker, kindOf: parsers.kindOf, paintedFilament: parsers.paintedFilament, createRenderer, attachControls, mount, closeAll, formatSize, workerSource, orientationOf, orientationCode, orientationMatrix, orientMesh });
})();
