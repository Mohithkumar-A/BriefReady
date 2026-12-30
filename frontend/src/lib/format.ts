import { DecisionView, DerivedProject, Project } from "./schema";

export function formatQuestionsForClient(
  questions: Array<{ question: string }>,
  link?: { url: string; pictures: boolean }
): string {
  if (questions.length === 0 && link) {
    return `Hi! Before I send a quote, could you mark what you like and what to avoid here? ${link.url}`;
  }
  if (questions.length === 0) {
    return "Thank you, I have everything I need to prepare your quote.";
  }
  const header =
    questions.length === 1
      ? "Hi! Before I send a quote, could you help me with one quick thing?"
      : `Hi! Before I send a quote, could you help me with ${questions.length} quick things?`;
  const lines = [header, ...questions.map((q, i) => `${i + 1}. ${q.question}`)];
  if (link) {
    lines.push(
      "",
      link.pictures
        ? `It is easier on your phone, with three pictures to look at: ${link.url}`
        : `Or answer here, no sign-up needed: ${link.url}`
    );
  }
  return lines.join("\n");
}

const quoted = (items: string[]) => items.map((q) => `"${q}"`).join(" and ");

/** What an open line says in the brief, always with the client's own words. */
export function openLineNote(d: DecisionView): string {
  if (d.conflict && !d.conflict.resolved) {
    return `there are two answers: ${quoted([d.conflict.findingA.quote, d.conflict.findingB.quote])}`;
  }
  if (d.quotes.length > 0) return `the client only said ${quoted(d.quotes)}`;
  return "not mentioned yet";
}

/** The order and headings of the brief page, shared by the page and the copy. */
export const BRIEF_SECTIONS = [
  { title: "Overview & Goals", ids: ["goal_audience", "look_and_feel"] },
  {
    title: "Scope of Work",
    ids: ["deliverable", "pages", "features", "booking_mode", "shop_payment_delivery"],
  },
  { title: "Out of Scope", ids: [] },
  {
    title: "Timeline, Budget & Responsibilities",
    ids: [
      "deadline",
      "budget",
      "content_owner",
      "hosting_accounts",
      "approver",
      "post_launch_support",
    ],
  },
  { title: "Acceptance Criteria", ids: ["definition_of_done"] },
] as const;

function decisionLine(d: DecisionView): string {
  if (d.status !== "confirmed") {
    return `- **${d.title}:** To be confirmed (${openLineNote(d)})`;
  }
  const proof =
    d.quotes.length === 0
      ? ` (${d.sourceBadge})`
      : d.sourceBadge === "Quoted from the request"
        ? ` (${d.sourceBadge}: ${quoted(d.quotes)})`
        : ` (${d.sourceBadge}. The client wrote ${quoted(d.quotes)})`;
  const maybe =
    d.alsoUnclear.length > 0
      ? `\n  - Mentioned but not settled: ${quoted(d.alsoUnclear)}`
      : "";
  return `- **${d.title}:** ${d.briefLine}${proof}${maybe}`;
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

  BRIEF_SECTIONS.forEach((section, i) => {
    out.push("", `## ${i + 1}. ${section.title}`);
    if (i === 0 && project.briefSummary?.trim()) out.push("", project.briefSummary.trim());

    if (section.title === "Out of Scope") {
      out.push(
        "",
        ...(derived.exclusions.length > 0
          ? derived.exclusions.map((x) =>
              x.quote
                ? `- **${x.title}:** "${x.quote}" is not included`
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
    out.push("", ...rows.map(decisionLine));

    if (i === 0) {
      const { liked, disliked } = derived.visualTraits;
      if (liked.length > 0) out.push(`- **Likes:** ${liked.map((t) => t.label).join(", ")}`);
      if (disliked.length > 0) {
        out.push(`- **Wants to avoid:** ${disliked.map((t) => t.label).join(", ")}`);
      }
    }
  });

  out.push(
    "",
    "## 6. Deliverables Checklist",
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
