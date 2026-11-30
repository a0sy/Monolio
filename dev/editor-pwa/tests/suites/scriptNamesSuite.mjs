// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// ---- 定義の無い名前を使っていないか(Issue #207 の分割の安全網)と、型の検査で見つかる本物の誤りの種類 ----
// app.js などは1つの IIFE の中の関数が互いの名前で呼び合う。関数を別のファイルへ移したとき、移した関数が元のファイルの変数・関数を見失っても、普通はその処理を動かすまで分からない(ReferenceError)。
// 型の誤りの全部は見ない(画面の部品の型が分からないという形の上の指摘が多く、消すには数百か所の注釈が要る)。代わりに、本物の誤りになる種類だけを選んで 0 件を保つ(HANDOVER §4.51)。
// window の窓口の名前の書き違い(window.SingleHtmlFormt など)は、読み込みでは止まらず、その処理を動かしたときに初めて落ちる。
const require = createRequire(import.meta.url);

const NAME_CODES = new Set([2304, 2552, 2582, 2583, 2584, 2662, 2663, 2448, 2449, 2450]);
const CHECK_CODES = new Set([6133, 6196, 6198, 7027, 7029]);
const WINDOW_CODES = new Set([2339, 2551]);

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export async function scriptNameProblems(root = APP_ROOT) {
  const ts = require("typescript");
  const indexHtml = await readFile(resolve(root, "index.html"), "utf8");
  const scripts = [...indexHtml.matchAll(/<script src="\.\/([^"]+)"><\/script>/g)].map((m) => resolve(root, m[1]));
  const program = ts.createProgram([...scripts, resolve(root, "tests/browser-globals.d.ts")], {
    allowJs: true, checkJs: true, noEmit: true, skipLibCheck: true,
    target: ts.ScriptTarget.ES2023, lib: ["lib.es2023.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
    noUnusedLocals: true, allowUnreachableCode: false, noFallthroughCasesInSwitch: true,
  });
  const text = (d) => {
    const where = d.file ? d.file.fileName.split("/").pop() + ":" + (d.file.getLineAndCharacterOfPosition(d.start).line + 1) : "";
    return where + " TS" + d.code + " " + ts.flattenDiagnosticMessageText(d.messageText, " ");
  };
  const diagnostics = ts.getPreEmitDiagnostics(program);
  const problems = diagnostics.filter((d) => NAME_CODES.has(d.code)).map(text);
  const checks = diagnostics.filter((d) => CHECK_CODES.has(d.code)
    || (WINDOW_CODES.has(d.code) && /on type 'Window & typeof globalThis'/.test(ts.flattenDiagnosticMessageText(d.messageText, " ")))).map(text);
  const duplicates = scripts.flatMap((file) => duplicateFunctionDeclarations(ts, program.getSourceFile(file)));
  return { scripts: scripts.map((file) => file.split(/[\\/]/).pop()), problems, checks, duplicates };
}

// JS では同じ入れ物の中に同じ名前の関数宣言が2つあると後ろが黙って勝つので、
// 片方だけを直しても効かない(document-format.js の columnWidthOf が2回あった)。TypeScript の検査は JS ではこれを指摘しない。
function duplicateFunctionDeclarations(ts, sourceFile) {
  if (!sourceFile) return [];
  const found = [];
  const fileName = sourceFile.fileName.split("/").pop();
  const visit = (node) => {
    if (node.statements) {
      const seen = new Map();
      node.statements.forEach((statement) => {
        if (!ts.isFunctionDeclaration(statement) || !statement.name || !statement.body) return;
        const name = statement.name.text;
        const line = sourceFile.getLineAndCharacterOfPosition(statement.getStart(sourceFile)).line + 1;
        if (seen.has(name)) found.push(fileName + ":" + seen.get(name) + "," + line + " function " + name);
        else seen.set(name, line);
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

export default async function scriptNamesSuite() {
  const result = {};
  const { scripts, problems, checks, duplicates } = await scriptNameProblems();
  result.scriptNamesReadsAppScripts = scripts.includes("app.js") && scripts.includes("document-format.js") && scripts.length >= 5;
  result.scriptNamesAllDefined = problems.length === 0;
  result.scriptTypeChecksClean = checks.length === 0;
  result.scriptNoDuplicateFunctions = duplicates.length === 0;
  result.scriptNamesEvidence = JSON.stringify({ duplicates, scripts, problems: problems.slice(0, 30), count: problems.length, checks: checks.slice(0, 30), checkCount: checks.length });
  return result;
}
