import { atAGlance, BRIEF_SECTIONS, clientIsSpeaking, openLineNote, saysTheQuote } from "./format";
import { formatFor } from "./html";
import { chunks } from "./text";
import { DecisionView, DerivedProject, PaperStyle, Project } from "./schema";

/** The looks a brief can be saved in. What each one draws is in paper.css. */
export const TEMPLATES = [
  { id: "classic", name: "Classic", hint: "Clean and white" },
  { id: "cream", name: "Cream", hint: "Warm paper" },
  { id: "midnight", name: "Midnight", hint: "Dark pages" },
  { id: "cover", name: "Bold cover", hint: "A full-colour first page" },
  { id: "panel", name: "Side panel", hint: "A coloured strip" },
  { id: "letter", name: "Letter", hint: "Formal serif text" },
] as const;

/** `deep` is for light paper and filled areas, `light` for dark pages. */
export const ACCENTS = [
  { id: "gold", name: "Gold", deep: "#80652a", light: "#d9bf85" },
  { id: "navy", name: "Navy", deep: "#1f3f6e", light: "#9dbce8" },
  { id: "green", name: "Green", deep: "#17583f", light: "#86d1ae" },
  { id: "wine", name: "Wine", deep: "#7c2339", light: "#eca3b2" },
  { id: "charcoal", name: "Charcoal", deep: "#303036", light: "#d2d1cc" },
] as const;

export const BACKGROUNDS = [
  { id: "plain", name: "Plain" },
  { id: "dots", name: "Dots" },
  { id: "grid", name: "Grid" },
  { id: "glow", name: "Soft gradient" },
] as const;

export const DEFAULT_STYLE: PaperStyle = {
  template: "classic",
  accent: "gold",
  background: "plain",
  quotes: true,
  checklist: true,
  signatures: true,
  wording: false,
};

/** One piece of the page that is never cut in two. */
export type Block =
  | { kind: "head" }
  | { kind: "glance"; summary: string; open: string[] }
  | { kind: "heading"; number: number | null; title: string; plain: string }
  | { kind: "row"; title: string; text: string; html: string | null; open: boolean; clash: boolean; note: string }
  | { kind: "excluded"; text: string; note: string }
  | { kind: "check"; label: string; checked: boolean }
  | { kind: "rich"; html: string }
  | { kind: "text"; text: string; quiet: boolean }
  | { kind: "sign" };

const sentence = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function rowOf(d: DecisionView, project: Project, quotes: boolean): Block {
  const open = d.status !== "confirmed";
  const notes: string[] = [];
  if (open) notes.push(quotes || !d.quotes.length ? sentence(openLineNote(d)) : "Still open");
  else if (quotes) {
    if (d.quotes.length > 0 && !saysTheQuote(d)) notes.push(`The client wrote ${d.quotes.map((q) => `“${q}”`).join(", ")}`);
    if (d.sourceBadge) notes.push(clientIsSpeaking(d) ? `${d.sourceBadge}, the client is speaking` : d.sourceBadge);
  }
  if (!open && d.alsoUnclear.length > 0) notes.push(`Also mentioned, not settled: ${d.alsoUnclear.map((q) => `“${q}”`).join(", ")}`);
  return {
    kind: "row",
    title: d.title,
    text: open ? "To be confirmed" : sentence(d.briefLine),
    html: open ? null : formatFor(d.briefLine, project.lineFormats?.[d.id]),
    open,
    clash: Boolean(d.conflict && !d.conflict.resolved),
    note: notes.join(" · "),
  };
}

/** The whole brief as a list of pieces, in the order of the brief page. */
export function paperBlocks(project: Project, derived: DerivedProject, style: PaperStyle, richParts: (html: string) => string[]): Block[] {
  const byId = new Map(derived.decisions.map((d) => [d.id, d]));
  const glance = atAGlance(derived);
  const out: Block[] = [{ kind: "head" }, { kind: "glance", summary: glance.summary, open: glance.open }];
  BRIEF_SECTIONS.forEach((section, i) => {
    const heading: Block = { kind: "heading", number: i + 1, title: section.title, plain: section.plain };
    if (section.title === "Deliverables Checklist") {
      if (!style.checklist || derived.checklist.length === 0) return;
      out.push(heading, ...derived.checklist.map((c): Block => ({ kind: "check", label: c.label, checked: c.checked })));
      return;
    }
    if (section.title === "Out of Scope") {
      out.push(
        heading,
        ...(derived.exclusions.length > 0
          ? derived.exclusions.map((x): Block => ({
              kind: "excluded",
              text: sentence(x.quote || x.title),
              note: x.byYou ? "left out by the freelancer" : "the client does not want this",
            }))
          : [{ kind: "text", text: "The client has not ruled anything out yet.", quiet: true } as Block])
      );
      return;
    }
    const rows = [
      ...section.ids.map((id) => byId.get(id)),
      ...(section.title === "Scope of Work" ? derived.decisions.filter((d) => d.isCustom) : []),
    ].filter((d): d is DecisionView => d !== undefined && d.status !== "ruled_out");
    const summary = i === 0 && project.briefSummary ? richParts(project.briefSummary) : [];
    if (rows.length === 0 && summary.length === 0) return;
    out.push(heading, ...summary.map((html): Block => ({ kind: "rich", html })), ...rows.map((d) => rowOf(d, project, style.quotes)));
  });
  for (const s of project.briefSections ?? []) {
    const parts = richParts(s.body);
    if (!s.heading.trim() && parts.length === 0) continue;
    out.push({ kind: "heading", number: null, title: s.heading.trim() || "Notes", plain: "" }, ...parts.map((html): Block => ({ kind: "rich", html })));
  }
  if (style.wording) {
    out.push({ kind: "heading", number: null, title: "What the client wrote", plain: "" });
    // Call notes are the freelancer's own words, so they stay out.
    for (const m of project.messages.filter((x) => x.kind !== "call_notes")) {
      for (const line of m.rawText.split("\n")) for (const part of chunks(line)) out.push({ kind: "text", text: part, quiet: true });
    }
  }
  if (style.signatures) out.push({ kind: "sign" });
  return out;
}

/**
 * Which pieces go on which page. A heading always stays with what follows it,
 * and a piece taller than a page gets one of its own.
 */
export function paginate(heights: number[], headings: boolean[], room: number): number[][] {
  const pages: number[][] = [];
  let page: number[] = [];
  let used = 0;
  for (let i = 0; i < heights.length; i++) {
    // A heading needs its first line below it, so both are measured together.
    let needs = heights[i];
    for (let j = i; headings[j] && j + 1 < heights.length; j++) needs += heights[j + 1];
    if (page.length > 0 && used + needs > room) {
      pages.push(page);
      page = [];
      used = 0;
    }
    page.push(i);
    used += heights[i];
  }
  if (page.length > 0) pages.push(page);
  return pages;
}
