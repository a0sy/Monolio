// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { deflateRawSync } from "node:zlib";

export function cubeTriangles(size = 10, origin = [0, 0, 0]) {
  const [ox, oy, oz] = origin;
  const p = (x, y, z) => [ox + x * size, oy + y * size, oz + z * size];
  const quads = [
    [p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0)],
    [p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)],
    [p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)],
    [p(0, 1, 0), p(0, 1, 1), p(1, 1, 1), p(1, 1, 0)],
    [p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)],
    [p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)],
  ];
  return quads.flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]]);
}

export function binaryStl(triangles) {
  const buffer = Buffer.alloc(84 + triangles.length * 50);
  buffer.write("binary stl from monolio test", 0, "ascii");
  buffer.writeUInt32LE(triangles.length, 80);
  triangles.forEach((triangle, t) => {
    const at = 84 + t * 50;
    triangle.flat().forEach((value, k) => buffer.writeFloatLE(value, at + 12 + k * 4));
  });
  return buffer;
}

export function asciiStl(triangles) {
  return Buffer.from("solid test\n" + triangles.map((triangle) => "facet normal 0 0 0\n outer loop\n"
    + triangle.map((v) => "  vertex " + v.join(" ")).join("\n") + "\n endloop\nendfacet").join("\n") + "\nendsolid test\n", "utf8");
}

// ---- ZIP(3MF の入れ物) ----
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export function zip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
    const compressed = deflateRawSync(data);
    const nameBytes = Buffer.from(name, "utf8");
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    locals.push(local, nameBytes, compressed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + compressed.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(centrals.length / 2, 8);
  end.writeUInt16LE(centrals.length / 2, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

function meshXml(triangles, triangleAttrs = () => "") {
  const vertices = [];
  const indices = triangles.map((triangle) => triangle.map((v) => {
    vertices.push(v);
    return vertices.length - 1;
  }));
  return "<mesh><vertices>" + vertices.map((v) => '<vertex x="' + v[0] + '" y="' + v[1] + '" z="' + v[2] + '"/>').join("")
    + "</vertices><triangles>" + indices.map((t, i) => '<triangle v1="' + t[0] + '" v2="' + t[1] + '" v3="' + t[2] + '"' + triangleAttrs(i) + "/>").join("") + "</triangles></mesh>";
}

const RELS = '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
  + '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
const CONTENT_TYPES = '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
  + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';

export function standard3mf() {
  const cube = cubeTriangles(1);
  const model = '<?xml version="1.0" encoding="UTF-8"?><model unit="centimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'
    + '<resources><basematerials id="1"><base name="red" displaycolor="#FF0000"/><base name="blue" displaycolor="#0000FFFF"/></basematerials>'
    + '<object id="2" type="model" pid="1" pindex="0">' + meshXml(cube, (i) => (i === 2 || i === 3 ? ' pid="1" p1="1"' : "")) + "</object>"
    + '<object id="3" type="model">' + meshXml(cube) + "</object>"
    + '<object id="4" type="model"><components><component objectid="2"/></components></object></resources>'
    + '<build><item objectid="4"/><item objectid="3" transform="1 0 0 0 1 0 0 0 1 2 0 0"/></build></model>';
  return zip({ "[Content_Types].xml": CONTENT_TYPES, "_rels/.rels": RELS, "3D/3dmodel.model": model });
}

export function slicer3mf() {
  const cube = cubeTriangles(10);
  const objectModel = '<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'
    + '<resources><object id="1" type="model">' + meshXml(cube, (i) => (i === 2 ? ' paint_color="8"' : "")) + "</object></resources><build/></model>";
  const model = '<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06">'
    + '<resources><object id="2" type="model"><components><component p:path="/3D/Objects/object_1.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/></components></object></resources>'
    + '<build><item objectid="2" transform="1 0 0 0 1 0 0 0 1 100 100 5"/></build></model>';
  const settings = JSON.stringify({ filament_colour: ["#00AE42", "#F72323", "#FFFFFF"] });
  const modelSettings = '<?xml version="1.0" encoding="UTF-8"?><config><object id="2"><metadata key="name" value="cube"/><metadata key="extruder" value="1"/></object></config>';
  return zip({ "[Content_Types].xml": CONTENT_TYPES, "_rels/.rels": RELS, "3D/3dmodel.model": model, "3D/Objects/object_1.model": objectModel,
    "Metadata/project_settings.config": settings, "Metadata/model_settings.config": modelSettings });
}

// ---- GLB ----
export function cubeGlb() {
  const cube = cubeTriangles(1);
  const positions = new Float32Array(cube.flat(2));
  const indices = new Uint16Array(cube.length * 3).map((_, i) => i);
  const triangle = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const colors = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]);
  const pad = (buffer) => Buffer.concat([buffer, Buffer.alloc((4 - (buffer.length % 4)) % 4)]);
  const parts = [Buffer.from(positions.buffer), Buffer.from(indices.buffer), Buffer.from(triangle.buffer), Buffer.from(colors.buffer)].map(pad);
  const offsets = [];
  let at = 0;
  parts.forEach((part) => { offsets.push(at); at += part.length; });
  const bin = Buffer.concat(parts);
  const json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [{ mesh: 0, translation: [0, 2, 0] }, { mesh: 1 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }, { primitives: [{ attributes: { POSITION: 2, COLOR_0: 3 } }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1] } }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: offsets[0], byteLength: positions.byteLength },
      { buffer: 0, byteOffset: offsets[1], byteLength: indices.byteLength },
      { buffer: 0, byteOffset: offsets[2], byteLength: triangle.byteLength },
      { buffer: 0, byteOffset: offsets[3], byteLength: colors.byteLength },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length / 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 1] },
      { bufferView: 1, componentType: 5123, count: indices.length, type: "SCALAR" },
      { bufferView: 2, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 3, componentType: 5126, count: 3, type: "VEC3" },
    ],
  };
  const jsonBytes = Buffer.from(JSON.stringify(json), "utf8");
  const jsonPadded = Buffer.concat([jsonBytes, Buffer.alloc((4 - (jsonBytes.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonPadded.length + 8 + bin.length, 8);
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(data.length, 0);
    head.writeUInt32LE(type, 4);
    return Buffer.concat([head, data]);
  };
  return Buffer.concat([header, chunk(0x4e4f534a, jsonPadded), chunk(0x004e4942, bin)]);
}

export function manyTriangleStl(count) {
  const buffer = Buffer.alloc(84 + count * 50);
  buffer.writeUInt32LE(count, 80);
  const side = Math.ceil(Math.sqrt(count / 2));
  for (let t = 0; t < count; t += 1) {
    const cell = Math.floor(t / 2);
    const x = cell % side;
    const y = Math.floor(cell / side);
    const z = Math.sin(x / 7) * Math.cos(y / 9) * 3;
    const corners = t % 2 ? [[x, y, z], [x + 1, y + 1, z], [x, y + 1, z]] : [[x, y, z], [x + 1, y, z], [x + 1, y + 1, z]];
    corners.flat().forEach((value, k) => buffer.writeFloatLE(value, 84 + t * 50 + 12 + k * 4));
  }
  return buffer;
}
