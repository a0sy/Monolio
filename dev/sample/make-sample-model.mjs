// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// 機能見本の 3D の模型(sample/sample-model.3mf。Issue #336)を作る。毎回同じ中身になる。
// 作り直すときだけ流す: node sample/make-sample-model.mjs
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { zip } from "../editor-pwa/tests/meshFixtures.mjs";

function box([x0, y0, z0], [x1, y1, z1]) {
  const p = (x, y, z) => [x ? x1 : x0, y ? y1 : y0, z ? z1 : z0];
  const quads = [
    [p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0)], [p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)],
    [p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)], [p(0, 1, 0), p(0, 1, 1), p(1, 1, 1), p(1, 1, 0)],
    [p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)], [p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)],
  ];
  return quads.flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]]);
}
function gusset(x0, x1, y0, y1, z0, z1) {
  const a0 = [x0, y0, z0]; const b0 = [x0, y1, z0]; const c0 = [x0, y1, z1];
  const a1 = [x1, y0, z0]; const b1 = [x1, y1, z0]; const c1 = [x1, y1, z1];
  return [[a0, c0, b0], [a1, b1, c1], [a0, b0, b1], [a0, b1, a1], [b0, c0, c1], [b0, c1, b1], [a0, a1, c1], [a0, c1, c0]];
}
function cylinder([cx, cy], r, z0, z1, n = 32) {
  const triangles = [];
  for (let i = 0; i < n; i += 1) {
    const t0 = (2 * Math.PI * i) / n;
    const t1 = (2 * Math.PI * (i + 1)) / n;
    const p0 = [cx + r * Math.cos(t0), cy + r * Math.sin(t0)];
    const p1 = [cx + r * Math.cos(t1), cy + r * Math.sin(t1)];
    triangles.push([[cx, cy, z1], [...p0, z1], [...p1, z1]], [[cx, cy, z0], [...p1, z0], [...p0, z0]]);
    triangles.push([[...p0, z0], [...p1, z0], [...p1, z1]], [[...p0, z0], [...p1, z1], [...p0, z1]]);
  }
  return triangles;
}

function objectXml(id, pindex, triangles) {
  const vertices = [];
  const round = (v) => Math.round(v * 1000) / 1000;
  const index = triangles.map((triangle) => triangle.map((v) => { vertices.push(v.map(round)); return vertices.length - 1; }));
  return '<object id="' + id + '" type="model" pid="1" pindex="' + pindex + '"><mesh><vertices>'
    + vertices.map((v) => '<vertex x="' + v[0] + '" y="' + v[1] + '" z="' + v[2] + '"/>').join("")
    + "</vertices><triangles>" + index.map((t) => '<triangle v1="' + t[0] + '" v2="' + t[1] + '" v3="' + t[2] + '"/>').join("") + "</triangles></mesh></object>";
}

const parts = [
  objectXml(2, 0, box([0, 0, 0], [60, 40, 5])),
  objectXml(3, 1, box([0, 35, 5], [60, 40, 40])),
  objectXml(4, 2, [...gusset(8, 12, 15, 35, 5, 25), ...gusset(48, 52, 15, 35, 5, 25)]),
  objectXml(5, 3, [...cylinder([16, 14], 4, 5, 9), ...cylinder([44, 14], 4, 5, 9)]),
];
const model = '<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="ja-JP" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'
  + '<metadata name="Title">L 字の金具(Monolio の機能見本)</metadata>'
  + '<resources><basematerials id="1"><base name="板" displaycolor="#5B7DB1"/><base name="立てた板" displaycolor="#E07A3F"/><base name="補強" displaycolor="#6B7078"/><base name="ボス" displaycolor="#E8C547"/></basematerials>'
  + parts.join("") + "</resources><build>" + [2, 3, 4, 5].map((id) => '<item objectid="' + id + '"/>').join("") + "</build></model>";
const rels = '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
  + '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
const types = '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
  + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
const out = fileURLToPath(new URL("./sample-model.3mf", import.meta.url));
writeFileSync(out, zip({ "[Content_Types].xml": types, "_rels/.rels": rels, "3D/3dmodel.model": model }));
console.log("書き出した: " + out);
