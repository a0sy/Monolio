// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) woodenCaliper
import { freshPageRunner } from "../fresh-page.mjs";

// ---- 太字(見出しへの太字・ページ全体の選択) ----
export default async function boldFormatSuite({ context }) {
  const result = {};
  const withPage = freshPageRunner(context);

  // New-16: 見出しへの太字は <b> を足し、外すと元の太さに戻る（細字化しない）。
  await withPage(async (fresh) => {
    const selectHeading = () => fresh.evaluate(() => {
      const heading = document.querySelector("#blocks .block.type-heading1 .block-content");
      heading.focus();
      const range = document.createRange();
      range.selectNodeContents(heading);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    });
    const headingState = () => fresh.evaluate(() => {
      const content = document.querySelector("#blocks .block.type-heading1 .block-content");
      const bold = content.querySelector("b, strong");
      return {
        hasB: Boolean(bold),
        normalSpan: [...content.querySelectorAll("span")].some((node) => node.style.fontWeight === "normal"),
        weight: Number.parseInt(getComputedStyle(bold || content).fontWeight, 10),
        hostWeight: content.style.fontWeight || "",
      };
    });
    await selectHeading();
    await fresh.waitForTimeout(150);
    await fresh.locator("#format-bold").click();
    await fresh.waitForTimeout(300);
    const bolded = await headingState();
    result.headingBoldAddsBold = bolded.hasB && !bolded.normalSpan
      && bolded.weight > 760 && bolded.hostWeight === "";
    await fresh.locator("#format-bold").click();
    await fresh.waitForTimeout(300);
    const unbolded = await headingState();
    result.headingBoldTogglesOffCleanly = !unbolded.hasB && !unbolded.normalSpan && unbolded.weight === 760;
    await fresh.evaluate(() => {
      const heading = document.querySelector("#blocks .block.type-heading1 .block-content");
      heading.focus();
      const range = document.createRange();
      range.setStart(heading.firstChild, 2);
      range.collapse(true);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await fresh.waitForTimeout(250);
    result.headingCaretDoesNotLightBold = await fresh.evaluate(() => (
      !document.querySelector("#format-bold").classList.contains("active")
    ));
  });

  // New-18: ページ全体選択（Ctrl+A×2）の太字は、見出しにも掛かる。
  await withPage(async (fresh) => {
    await fresh.locator("#blocks .block-content").nth(1).click();
    await fresh.keyboard.press("Control+A");
    await fresh.keyboard.press("Control+A");
    await fresh.waitForTimeout(250);
    await fresh.locator("#format-bold").click();
    await fresh.waitForTimeout(400);
    result.selectAllBoldsHeadings = await fresh.evaluate(() => (
      Boolean(document.querySelector("#blocks .block.type-heading1 .block-content b, #blocks .block.type-heading1 .block-content strong"))
      && Boolean(document.querySelector("#blocks .block.type-paragraph .block-content b, #blocks .block.type-paragraph .block-content strong"))
      && ![...document.querySelectorAll("#blocks .block.type-heading1 .block-content span")]
        .some((node) => node.style.fontWeight === "normal")
    ));
  });

  return result;
}
