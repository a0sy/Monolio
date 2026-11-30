// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DOWNLOADS, OUT, PORT, editManifestInHtml, openMenu, installClock, skipTime } from "../lib.mjs";

// ---- 新しい版で作られた文書を開いたときの注意(v228) ----
// ユーザー指示「ドキュメントより古い版のアプリで開いたら警告を出すような仕組みを入れてほしい」。保存形式の版(manifest の formatVersion)が
export default async function formatWarnSuite({ context }) {
  const fresh = await context.newPage();
  fresh.on("dialog", (dialog) => dialog.accept());
  const result = {};
  let opened = 0;
  const literal = (title) => ({ pages: [{ id: "FW", title, blocks: [{ id: "f1", type: "paragraph", text: "本文" }] }], fonts: [], attachments: [] });
  const openWithVersion = async (title, version) => {
    let html = await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal(title));
    if (version === "") html = html.replace(/"formatVersion":\s*"[^"]+",\s*/, "");
    else if (version) html = html.replace(/"formatVersion":\s*"[^"]+"/, '"formatVersion": "' + version + '"');
    const path = join(OUT, "format-warn-" + (opened += 1) + ".html");
    await writeFile(path, html, "utf8");
    const chooser = fresh.waitForEvent("filechooser");
    await openMenu(fresh, "file");
    await fresh.locator("#menu-open-document").click();
    await (await chooser).setFiles(path);
    await fresh.waitForFunction((name) => document.querySelector("#doc-title")?.textContent === name, title, { timeout: 5000 }).catch(() => {});
    await fresh.waitForTimeout(200);
  };
  const notice = () => fresh.evaluate(() => {
    const node = document.querySelector("#notice");
    return { shown: Boolean(node && !node.hidden), text: node?.textContent || "" };
  });
  try {
    await fresh.goto(`http://127.0.0.1:${PORT}/`);
    await fresh.waitForSelector("#blocks .block-content");
    const appVersion = await fresh.evaluate(() => window.SingleHtmlFormat.VERSION);

    result.formatVersionCompareIsNumeric = await fresh.evaluate(() => {
      const cmp = window.SingleHtmlFormat.compareFormatVersions;
      return cmp("0.8.10", "0.8.9") > 0 && cmp("0.8.9", "0.8.10") < 0 && cmp("0.8.9", "0.8.9") === 0
        && cmp("0.9", "0.8.12") > 0 && cmp("0.8", "0.8.0") === 0 && cmp("1.0.0", "0.99.99") > 0;
    });

    // 通知の時計は、通知を出す前に差し替える(4.6 秒を本当に待たない)
    await installClock(fresh);
    await openWithVersion("新しい版の文書", "9.0.0");
    const first = await notice();
    await skipTime(fresh, 4600);
    const later = await notice();
    result.newerFormatWarns = first.shown && first.text.includes("新しい版の Monolio") && first.text.includes("9.0.0") && first.text.includes(appVersion);
    result.newerFormatWarningStays = later.shown && later.text === first.text;
    await fresh.locator("#notice").click();
    await fresh.waitForTimeout(150);
    result.newerFormatWarningClosesOnClick = !(await notice()).shown;

    const download = fresh.waitForEvent("download");
    await fresh.keyboard.press("Control+s");
    const path = join(DOWNLOADS, "format-warn-saved.html");
    await (await download).saveAs(path);
    const savedVersion = ((await readFile(path, "utf8")).match(/"formatVersion":\s*"([^"]+)"/) || [])[1];
    result.resavedUsesAppFormat = savedVersion === appVersion;

    await openWithVersion("同じ版の文書", null);
    const same = await notice();
    // 注意の欄は消えても前の文面が残るので、出ているか(shown)で見る。
    result.sameFormatDoesNotWarn = !(same.shown && same.text.includes("新しい版"));

    // 5) 保存形式 2.0 より前(1.0・0.8.x)と版の無いファイルは、2.0 に変換して開き、そう知らせる(2026-10-29 ユーザー指示「1.0 のファイルを
    //    開くときは、自動で 2.0 に変換してほしい」)。古い版なので「新しい版」の注意は出さない。中身の確かめは format1ImportSuite。
    const title = () => fresh.evaluate(() => document.querySelector("#doc-title")?.textContent || "");
    const converted = [];
    for (const version of ["1.0", "0.8.1", ""]) {
      const name = "古い文書 " + (version || "版なし");
      let html = await fresh.evaluate((doc) => window.SingleHtmlFormat.buildPortableHtml(doc), literal(name));
      html = editManifestInHtml(html, () => ({ format: "SingleHtmlTechnicalDocument", ...(version ? { formatVersion: version } : {}), pages: literal(name).pages, fonts: [], attachments: [] }));
      const path = join(OUT, "format-warn-old-" + (opened += 1) + ".html");
      await writeFile(path, html, "utf8");
      const chooser = fresh.waitForEvent("filechooser");
      await openMenu(fresh, "file");
      await fresh.locator("#menu-open-document").click();
      await (await chooser).setFiles(path);
      await fresh.waitForFunction((value) => document.querySelector("#doc-title")?.textContent === value, name, { timeout: 5000 }).catch(() => {});
      await fresh.waitForTimeout(200);
      converted.push({ version, name, title: await title(), status: await fresh.evaluate(() => document.querySelector("#status")?.textContent || "") });
    }
    result.olderFormatOpensConverted = converted.every((item) => item.title === item.name && !item.status.includes("新しい版"))
      && converted[0].status.includes("保存形式 1.0 のファイルを " + appVersion + " に変換して開きました")
      && converted[1].status.includes("保存形式 0.8.1 のファイルを " + appVersion + " に変換して開きました")
      && converted[2].status.includes("保存形式の版が無い古いファイルを " + appVersion + " に変換して開きました");
    result.formatWarnEvidence = { appVersion, first: first.text.slice(0, 80), same: same.text.slice(0, 40), converted };
    return result;
  } finally {
    await fresh.close();
  }
}
