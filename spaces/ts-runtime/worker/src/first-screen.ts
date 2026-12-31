/// <reference lib="dom" />
import type { Page } from "playwright";

/**
 * The short words and numbers that are split over two lines, such as "$1,557/m" and "o". Long ones, such as
 * a web address, may break, and so may text in a script that breaks between any two characters.
 */
export async function findBrokenWords(page: Page, maxWords: number): Promise<string[]> {
  return await page.evaluate((maxWords) => {
    const root = document.querySelector("[data-generated-space-root]") ?? document.body;
    const found = new Set<string>();
    const range = document.createRange();
    const topOf = (node: Node, at: number): DOMRect => {
      range.setStart(node, at);
      range.setEnd(node, at + 1);
      return range.getBoundingClientRect();
    };
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null && found.size < maxWords; node = walker.nextNode()) {
      const el = node.parentElement;
      if (el === null || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      if (el.closest("script, style, svg, .sr-only, [aria-hidden='true']") !== null || getComputedStyle(el).hyphens === "auto") continue;
      range.selectNodeContents(node);
      const { width, height } = range.getBoundingClientRect();
      if (width < 2 || height < 2) continue;
      for (const { index, 0: word } of (node.textContent ?? "").matchAll(/(?<!\S)\S{3,20}(?!\S)/g)) {
        if (/[\u00ad\u200b\u0e00-\u0fff\u1000-\u109f\u1780-\u17ff\u3000-\u9fff\uac00-\ud7af\uff00-\uffef@]|:\/\//.test(word)) continue;
        range.setStart(node, index);
        range.setEnd(node, index + word.length);
        if (range.getClientRects().length < 2) continue;
        for (let at = 1; at < word.length; at += 1) {
          const [before, after] = [topOf(node, index + at - 1), topOf(node, index + at)];
          if (after.top - before.top > after.height * 0.6 && !/[-/\u2010-\u2015.,:;_&+·|?=]/.test(word[at - 1]!)) {
            found.add(word);
            break;
          }
        }
      }
    }
    return [...found];
  }, maxWords);
}

/** The labels of two or three words on buttons, tabs and navigation links that wrap onto a second line. */
export async function findWrappedLabels(page: Page, maxLabels: number): Promise<string[]> {
  return await page.evaluate((maxLabels) => {
    const root = document.querySelector("[data-generated-space-root]") ?? document.body;
    const found = new Set<string>();
    const range = document.createRange();
    for (const el of root.querySelectorAll("button, [role='button'], [role='tab'], nav a")) {
      if (found.size === maxLabels) break;
      if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || el.getBoundingClientRect().height > 64) continue;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const label = (node.textContent ?? "").replace(/\s+/g, " ").trim();
        const words = label.split(" ").filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
        if (label.length > 20 || words < 2 || words > 3 || node.parentElement?.closest(".sr-only") !== null) continue;
        range.selectNodeContents(node);
        const lines = [...range.getClientRects()].filter(({ width, height }) => width > 1 && height > 1);
        if (lines.length > 1 && lines.at(-1)!.top - lines[0]!.top > lines[0]!.height * 0.6) found.add(label);
      }
    }
    return [...found];
  }, maxLabels);
}

const COVERAGE_CELL_PX = 30;

/** The share of the first screen that has text, a picture or a control on it, from 0 to 1. */
export async function measureCoverage(page: Page): Promise<number> {
  return await page.evaluate((cell) => {
    const root = document.querySelector("[data-generated-space-root]") ?? document.body;
    const [columns, rows] = [Math.ceil(innerWidth / cell), Math.ceil(innerHeight / cell)];
    const covered = new Set<number>();
    const cover = ({ left, top, right, bottom }: DOMRect): void => {
      if (right - left < 2 || bottom - top < 2) return;
      for (let y = Math.max(0, Math.floor(top / cell)); y < Math.min(rows, bottom / cell); y += 1) {
        for (let x = Math.max(0, Math.floor(left / cell)); x < Math.min(columns, right / cell); x += 1) covered.add(y * columns + x);
      }
    };
    const range = document.createRange();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const el = node instanceof Element ? node : node.parentElement;
      if (el === null || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      if (node instanceof Element) {
        if (node.matches("img, svg, canvas, video, iframe, input, select, textarea, button") || getComputedStyle(node).backgroundImage.includes("url(")) {
          cover(node.getBoundingClientRect());
        }
      } else if (node.textContent?.trim()) {
        range.selectNodeContents(node);
        for (const line of range.getClientRects()) cover(line);
      }
    }
    return covered.size / (columns * rows);
  }, COVERAGE_CELL_PX);
}
