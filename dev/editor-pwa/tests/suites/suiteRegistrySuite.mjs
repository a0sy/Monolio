// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// ---- スイートの登録漏れ(2026-11-02) ----
// スイートは tests/suites/ にファイルを置き、test.mjs で import して SUITES の一覧に足すと流れる。ファイルを作って登録を忘れると、
// そのテストは黙って流れない(全テストは緑のまま)。suites/ の全ファイルが import され、SUITES に入っていることを見る。
const SUITES_DIR = fileURLToPath(new URL("./", import.meta.url));
const TEST_ENTRY = fileURLToPath(new URL("../../test.mjs", import.meta.url));

export default async function suiteRegistrySuite() {
  const files = (await readdir(SUITES_DIR)).filter((name) => name.endsWith(".mjs")).map((name) => name.slice(0, -4));
  const source = (await readFile(TEST_ENTRY, "utf8")).replace(/\r\n/g, "\n");
  const imported = new Map([...source.matchAll(/^import (\w+) from "\.\/tests\/suites\/(\w+)\.mjs";$/gm)].map((m) => [m[2], m[1]]));
  const listStart = source.indexOf("const SUITES = [");
  const listed = new Set([...source.slice(listStart, source.indexOf("];", listStart)).matchAll(/^\s+(\w+),\s*$/gm)].map((m) => m[1]));
  const notImported = files.filter((file) => !imported.has(file));
  const notListed = files.filter((file) => imported.has(file) && !listed.has(imported.get(file)));
  return {
    suiteFilesAreRegistered: files.length > 100 && notImported.length === 0 && notListed.length === 0,
    suiteRegistryEvidence: JSON.stringify({ files: files.length, listed: listed.size, notImported, notListed }),
  };
}
