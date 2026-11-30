// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { architectureModel, architectureFingerprint, roleProblems } from "../../../scripts/architecture-map.mjs";

// ---- JS の構成図が今のソースと合っているか(docs/architecture/monolio-architecture.html) ----
// 構成図は scripts/build-architecture.mjs がソースから読み取って作る Monolio の文書。JS のファイルを足す・分ける、
// 窓口(window.名前)やファイルどうしのつながりを変えたのに作り直し忘れると、図が古いまま残る。
// 行数と区切りの表は指紋に入れていない(行が増えただけでは作り直しを求めない)。
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const MAP = fileURLToPath(new URL("../../../docs/architecture/monolio-architecture.html", import.meta.url));

export default async function architectureMapSuite() {
  const model = architectureModel(ROOT);
  const fingerprint = architectureFingerprint(model);
  const html = await readFile(MAP, "utf8").catch(() => "");
  const written = /構成の指紋: ([0-9a-f]{12})/.exec(html)?.[1] || null;
  const problems = roleProblems(model);
  return {
    architectureMapHasRoles: problems.length === 0,
    architectureMapIsCurrent: written === fingerprint,
    architectureMapEvidence: JSON.stringify({ written, current: fingerprint, problems, files: model.files.map((f) => f.file) }),
  };
}
