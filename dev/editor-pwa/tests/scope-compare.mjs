// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
// render-unify ①(docs/render-unify-design.md §5.5・§5.6 の savedLookUnchangedByScope)。① の PR で一度だけ流す確かめ。
// 全テスト(test.mjs)には入れない: 前の CSS を git から読むので、後の版で CSS の値を変えると、意図した変化でも食い違いになるため。
import { chromium } from "playwright-core";
import { spawn, execFileSync } from "node:child_process";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromePath, waitForServer, OUT } from "./lib.mjs";

const args = process.argv.slice(2);
const base = args.find((arg) => arg.startsWith("--base="))?.slice(7) || "b7a6710";
const files = args.filter((arg) => !arg.startsWith("--"));
if (!files.length) files.push("../docs/sample/monolio-features.html", "../docs/sample/monolio-features.en.html");
const oldStyleSource = execFileSync("git", ["show", base + ":editor-pwa/document-style.js"], { encoding: "utf8", maxBuffer: 1 << 26 });
const PORT = Number(process.env.PAGELITH_TEST_PORT || 4197);
const server = spawn(process.execPath, ["editor-pwa/server.mjs"], { env: { ...process.env, PORT: String(PORT) } });
await waitForServer(server);
const browser = await chromium.launch({ executablePath: chromePath });
const outDir = join(OUT, "scope-compare");
await mkdir(outDir, { recursive: true });
let failed = false;
try {
  const app = await browser.newPage();
  await app.goto(`http://127.0.0.1:${PORT}/`);
  await app.waitForSelector("#blocks .block-content");
  for (const file of files) {
    const saved = await readFile(resolve(file), "utf8");
    const built = await app.evaluate(([html, oldSource]) => {
      const fmt = window.SingleHtmlFormat;
      const doc = fmt.parsePortableHtml(html);
      const keep = window.DocumentStyle;
      const after = fmt.buildPortableHtml(doc);
      (0, eval)(oldSource);
      try {
        return { after, before: fmt.buildPortableHtml(doc) };
      } finally {
        window.DocumentStyle = keep;
      }
    }, [saved, oldStyleSource]);
    const name = file.replace(/[\\/]/g, "_");
    const paths = { before: join(outDir, name + ".before.html"), after: join(outDir, name + ".after.html") };
    await writeFile(paths.before, built.before, "utf8");
    await writeFile(paths.after, built.after, "utf8");
    for (const width of [1280, 800]) {
      for (const media of ["screen", "print"]) {
        const snapshot = async (path) => {
          const page = await browser.newPage({ viewport: { width, height: 900 } });
          await page.emulateMedia({ media });
          await page.goto(pathToFileURL(path).href);
          await page.waitForTimeout(800);
          const values = await page.evaluate(() => [...document.querySelectorAll("*")].map((element) => {
            const style = getComputedStyle(element);
            const out = {};
            for (let index = 0; index < style.length; index += 1) out[style[index]] = style.getPropertyValue(style[index]);
            for (const pseudo of ["::before", "::after", "::marker"]) {
              const extra = getComputedStyle(element, pseudo);
              out[pseudo] = ["content", "display", "width", "height", "top", "left", "background-color", "color", "transform", "mask-image", "margin-right"].map((key) => extra.getPropertyValue(key)).join("|");
            }
            const box = element.getBoundingClientRect();
            out["@box"] = [box.x, box.y, box.width, box.height].map((value) => Math.round(value * 100) / 100).join(",");
            return [element.tagName + (element.className && typeof element.className === "string" ? "." + element.className.trim().replace(/\s+/g, ".") : ""), out];
          }));
          await page.close();
          return values;
        };
        const before = await snapshot(paths.before);
        const after = await snapshot(paths.after);
        const diffs = [];
        if (before.length !== after.length) diffs.push({ count: [before.length, after.length] });
        for (let index = 0; index < Math.min(before.length, after.length); index += 1) {
          const [tagBefore, styleBefore] = before[index];
          const [tagAfter, styleAfter] = after[index];
          if (tagBefore.replace(/\.doc-body$/, "") !== tagAfter.replace(/\.doc-body$/, "")) {
            diffs.push({ index, tag: [tagBefore, tagAfter] });
            continue;
          }
          for (const key of new Set([...Object.keys(styleBefore), ...Object.keys(styleAfter)])) {
            if (styleBefore[key] !== styleAfter[key]) diffs.push({ index, tag: tagAfter, key, before: styleBefore[key], after: styleAfter[key] });
          }
        }
        const kinds = {};
        diffs.forEach((diff) => { const name = diff.tag + " " + (diff.key || ""); kinds[name] = (kinds[name] || 0) + 1; });
        console.log(JSON.stringify({ file, width, media, elements: after.length, diffs: diffs.length, kinds: Object.entries(kinds).slice(0, 80), sample: diffs.slice(0, 6) }));
        if (diffs.length) failed = true;
      }
    }
  }
} finally {
  await browser.close();
  server.kill();
}
console.log(failed ? "savedLookUnchangedByScope: NG(食い違いあり)" : "savedLookUnchangedByScope: OK(全要素の計算値が同じ)");
process.exit(failed ? 1 : 0);
