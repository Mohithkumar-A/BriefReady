// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { deriveProject } from "./derive";
import { formatBriefMarkdown } from "./format";
import { formatFor, htmlToLine, richParts } from "./html";
import { DEFAULT_STYLE, paginate, paperBlocks } from "./paper";
import { chunks } from "./text";
import { makeProject } from "./testing";

describe("the pages of a saved brief", () => {
  it("puts every piece on exactly one page, in order", () => {
    const heights = Array.from({ length: 60 }, (_, i) => 20 + ((i * 37) % 90));
    const pages = paginate(heights, heights.map((_, i) => i % 7 === 0), 400);
    expect(pages.flat()).toEqual(heights.map((_, i) => i));
    for (const page of pages) expect(page.reduce((sum, i) => sum + heights[i], 0)).toBeLessThanOrEqual(400);
  });

  it("never leaves a heading alone at the foot of a page", () => {
    expect(paginate([300, 40, 80], [false, true, false], 400)).toEqual([[0], [1, 2]]);
    expect(paginate([300, 40, 30, 80], [false, true, true, false], 400)).toEqual([[0], [1, 2, 3]]);
  });

  it("gives a piece that is taller than a page its own page", () => {
    expect(paginate([50, 900, 50], [false, false, false], 400)).toEqual([[0], [1], [2]]);
  });

  it("cuts long text without losing a word", () => {
    const text = "One sentence here. ".repeat(200).trim();
    const parts = chunks(text);
    expect(parts.join(" ")).toBe(text);
    expect(Math.max(...parts.map((p) => p.length))).toBeLessThanOrEqual(700);
    expect(chunks("x".repeat(1500)).join("")).toHaveLength(1500);
  });

  it("leaves out what was switched off", () => {
    const project = makeProject("We need a website with 5 pages.\nWe don't need a blog.\nBudget is ₹45,000.");
    const derived = deriveProject(project);
    const all = paperBlocks(project, derived, { ...DEFAULT_STYLE, wording: true }, richParts);
    const few = paperBlocks(project, derived, { ...DEFAULT_STYLE, quotes: false, checklist: false, signatures: false }, richParts);
    expect(all.some((b) => b.kind === "check") && all.some((b) => b.kind === "sign")).toBe(true);
    expect(JSON.stringify(all)).toContain("What the client wrote");
    expect(few.some((b) => b.kind === "check" || b.kind === "sign")).toBe(false);
    expect(JSON.stringify(few)).not.toContain("Quoted from the request");
    expect(JSON.stringify(few)).toContain("₹45,000");
  });
});

describe("bold, italic and bullets on a line of the brief", () => {
  it("keeps the words as plain text for the rest of the app", () => {
    expect(htmlToLine("<ul><li>Domain on GoDaddy</li><li><b>No</b> hosting</li></ul>")).toBe("Domain on GoDaddy, No hosting");
    expect(htmlToLine("We have:<ul><li>a</li><li>b</li></ul>")).toBe("We have: a, b");
    expect(htmlToLine("a &amp; b")).toBe("a & b");
  });

  it("is used only while the words are still the same, and never brings in anything unsafe", () => {
    expect(formatFor("45,000", "<b>45,000</b>")).toBe("<b>45,000</b>");
    expect(formatFor("50,000", "<b>45,000</b>")).toBeNull();
    expect(formatFor("x", '<b onclick="a()">x</b>')).toBe("<b>x</b>");
  });

  it("is in the copied brief", () => {
    const project = makeProject("We need a website.\nBudget is ₹45,000.");
    project.lineFormats = { budget: "<b>₹45,000</b>" };
    expect(formatBriefMarkdown(project, deriveProject(project))).toContain("- **Budget:** **₹45,000** (Quoted from the request)");
  });

  it("cuts a paragraph that is longer than a page, and keeps its bold words", () => {
    const parts = richParts(`<p>${"Plain words. ".repeat(100)}<b>${"Bold words. ".repeat(100)}</b></p>`);
    expect(parts.length).toBeGreaterThan(3);
    expect(parts.join(" ").match(/Plain words\./g)).toHaveLength(100);
    expect(parts.join(" ").match(/Bold words\./g)).toHaveLength(100);
    expect(parts[parts.length - 1]).toMatch(/^<p><b>Bold words\./);
  });

  it("splits long notes into pieces that can go on separate pages", () => {
    expect(richParts("Loose <b>text</b><p>One</p><ul><li>a</li><li>b</li></ul><p></p>")).toEqual([
      "Loose <b>text</b>", "<p>One</p>", "<ul><li>a</li></ul>", "<ul><li>b</li></ul>",
    ]);
  });
});
