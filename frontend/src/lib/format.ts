import { DecisionView, DerivedProject, Project } from "./schema";
import { formatFor, htmlToMarkdown } from "./html";
import { joinPhrases } from "./text";

export function formatQuestionsForClient(
  questions: Array<{ question: string }>
): string {
  if (questions.length === 0) {
    return "Thank you, I have everything I need to prepare your quote.";
  }
  const header =
    questions.length === 1
      ? "Hi! Before I send a quote, could you help me with one quick thing?"
      : `Hi! Before I send a quote, could you help me with ${questions.length} quick things?`;
  return [header, ...questions.map((q, i) => `${i + 1}. ${q.question}`)].join("\n");
}

const quoted = (items: string[]) => items.map((q) => `"${q}"`).join(" and ");

/** What an open line says in the brief, always with the client's own words. */
export function openLineNote(d: DecisionView): string {
  if (d.conflict && !d.conflict.resolved) {
    if (d.conflict.acrossTopics) {
      return `these do not fit together: ${quoted([d.conflict.findingA.quote, d.conflict.findingB.quote])}`;
    }
    return `the client gave two answers: ${quoted([d.conflict.findingA.quote, d.conflict.findingB.quote])}`;
  }
  if (d.quotes.length > 0) return `the client only said ${quoted(d.quotes)}`;
  return "not mentioned yet";
}

/** The order and headings of the brief page, shared by the page and the copy. */
export const BRIEF_SECTIONS = [
  { title: "Overview & Goals", plain: "what the project is for", ids: ["goal_audience", "look_and_feel"] },
  {
    title: "Scope of Work",
    plain: "what will be made",
    ids: ["deliverable", "pages", "features", "booking_mode", "shop_payment_delivery"],
  },
  { title: "Out of Scope", plain: "what is not included", ids: [] },
  {
    title: "Timeline, Budget & Responsibilities",
    plain: "when, how much and who",
    ids: [
      "deadline",
      "budget",
      "content_owner",
      "hosting_accounts",
      "approver",
      "post_launch_support",
    ],
  },
  { title: "Acceptance Criteria", plain: "when the work is finished", ids: ["definition_of_done"] },
  { title: "Deliverables Checklist", plain: "tick each one as you hand it over", ids: [] },
] as const;

/** The answer is already the client's words, so showing the quote again adds nothing. */
export const saysTheQuote = (d: DecisionView): boolean =>
  d.quotes.length > 0 && d.briefLine.trim().toLowerCase() === joinPhrases(d.quotes).trim().toLowerCase();

/** "I will send the photos": in a brief from the freelancer, a reader must know who "I" is. */
export const clientIsSpeaking = (d: DecisionView): boolean =>
  d.sourceBadge === "Quoted from the request" && /\b(?:I|I'(?:ll|m|ve)|my|me|we|we'(?:ll|re|ve)|our|us)\b/i.test(d.briefLine);

const points = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The first thing a new reader needs: what is clear, what is open, and what is left out. */
export function atAGlance(derived: DerivedProject): { summary: string; open: string[] } {
  const open = derived.decisions.filter((d) => d.status === "unclear" || d.status === "missing");
  const agreed = derived.decisions.filter((d) => d.status === "confirmed").length;
  const out = derived.exclusions.length;
  const parts = [
    points(agreed, "point is clear", "points are clear"),
    open.length > 0 ? points(open.length, "is still open", "are still open") : "nothing is still open",
    ...(out > 0 ? [points(out, "thing is not included", "things are not included")] : []),
  ];
  return {
    summary: `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}.`,
    open: open.map((d) => d.title),
  };
}

function decisionLine(d: DecisionView, html?: string): string {
  if (d.status !== "confirmed") {
    return `- **${d.title}:** To be confirmed (${openLineNote(d)})`;
  }
  const proof =
    d.quotes.length === 0
      ? ` (${d.sourceBadge})`
      : d.sourceBadge === "Quoted from the request"
        ? saysTheQuote(d)
          ? ` (${d.sourceBadge}${clientIsSpeaking(d) ? ", the client is speaking" : ""})`
          : ` (${d.sourceBadge}: ${quoted(d.quotes)})`
        : ` (${d.sourceBadge}. The client wrote ${quoted(d.quotes)})`;
  const maybe =
    d.alsoUnclear.length > 0
      ? `\n  - Mentioned but not settled: ${quoted(d.alsoUnclear)}`
      : "";
  const styled = formatFor(d.briefLine, html);
  const words = styled ? htmlToMarkdown(styled) : d.briefLine;
  if (/(?:^|\n)- /.test(words)) {
    return `- **${d.title}:**${proof}\n${words.split("\n").map((l) => `  ${l}`).join("\n")}${maybe}`;
  }
  return `- **${d.title}:** ${words}${proof}${maybe}`;
}

/** The whole brief as Markdown, in the same order as the page. */
export function formatBriefMarkdown(
  project: Project,
  derived: DerivedProject
): string {
  const byId = new Map(derived.decisions.map((d) => [d.id, d]));
  const out: string[] = [`# ${project.title}`, "", `**Status:** ${derived.readinessLabel}`];
  if (project.clientName?.trim()) out.push(`**Client:** ${project.clientName.trim()}`);
  if (project.preparedBy?.trim()) out.push(`**Prepared by:** ${project.preparedBy.trim()}`);

  const glance = atAGlance(derived);
  out.push("", `**At a glance:** ${glance.summary}`);
  if (glance.open.length > 0) out.push("", `**Still open:** ${glance.open.join(", ")}`);

  BRIEF_SECTIONS.forEach((section, i) => {
    if (section.title === "Deliverables Checklist") return;
    out.push("", `## ${i + 1}. ${section.title} (${section.plain})`);
    if (i === 0 && project.briefSummary?.trim()) out.push("", project.briefSummary.trim());

    if (section.title === "Out of Scope") {
      out.push(
        "",
        ...(derived.exclusions.length > 0
          ? derived.exclusions.map((x) =>
              x.quote
                ? `- "${x.quote}": ${x.byYou ? "left out by the freelancer" : "the client does not want this"}`
                : `- **${x.title}:** not included`
            )
          : ["- Nothing has been ruled out yet."])
      );
      return;
    }

    const custom =
      section.title === "Scope of Work" ? derived.decisions.filter((d) => d.isCustom) : [];
    const rows = [
      ...section.ids.map((id) => byId.get(id)).filter((d) => d !== undefined),
      ...custom,
    ].filter((d) => d.status !== "ruled_out");
    out.push(
      "",
      ...rows.flatMap((d) => {
        const line = decisionLine(d, project.lineFormats?.[d.id]);
        if (d.id !== "look_and_feel") return [line];
        const { liked, disliked } = derived.visualTraits;
        const extras: string[] = [];
        if (liked.length > 0) {
          extras.push(`  - Keep: ${liked.map((t) => t.label).join(", ")}`);
        }
        if (disliked.length > 0) {
          extras.push(`  - Avoid: ${disliked.map((t) => t.label).join(", ")}`);
        }
        return [line, ...extras];
      })
    );
  });

  out.push(
    "",
    "## 6. Deliverables Checklist (tick each one as you hand it over)",
    "",
    ...derived.checklist.map((c) => `- [${c.checked ? "x" : " "}] ${c.label}`)
  );

  for (const sec of project.briefSections ?? []) {
    if (!sec.heading.trim() && !sec.body.trim()) continue;
    out.push("", `## ${sec.heading.trim() || "Additional notes"}`, "", sec.body.trim());
  }

  if (derived.topQuestions.length > 0) {
    out.push("", "## Questions for the client", "", formatQuestionsForClient(derived.topQuestions));
  }

  out.push(
    "",
    "## Original wording",
    ...project.messages.flatMap((m) => [
      "",
      `### ${m.label}`,
      "",
      `> ${m.rawText.replace(/\n/g, "\n> ")}`,
    ])
  );

  return out.join("\n");
}
