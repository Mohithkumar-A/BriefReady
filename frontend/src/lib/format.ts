import { DerivedProject, Project } from "./schema";

export function formatQuestionsForClient(derived: DerivedProject): string {
  if (derived.topQuestions.length === 0) {
    return "No open questions left — everything looks settled to prepare a quote.";
  }
  const header =
    derived.topQuestions.length === 1
      ? "Hi! Before I send a quote, could you help me with one quick thing?"
      : `Hi! Before I send a quote, could you help me with ${derived.topQuestions.length} quick things?`;
  const lines = derived.topQuestions.map(
    (q, idx) => `${idx + 1}. ${q.question}`
  );
  return [header, ...lines].join("\n");
}

export function formatBriefMarkdown(
  project: Project,
  derived: DerivedProject
): string {
  const confirmed = derived.decisions.filter((d) => d.status === "confirmed");
  const open = derived.decisions.filter(
    (d) => d.status === "unclear" || d.status === "missing"
  );

  const metaLines: string[] = [`**Status:** ${derived.readinessLabel}`];
  if (project.clientName?.trim()) metaLines.push(`**Client:** ${project.clientName.trim()}`);
  if (project.preparedBy?.trim()) metaLines.push(`**Prepared by:** ${project.preparedBy.trim()}`);

  const sections: string[] = [
    `# Project Brief: ${project.title}`,
    "",
    metaLines.join(" · "),
    ...(project.briefSummary?.trim()
      ? ["", project.briefSummary.trim()]
      : []),
    "",
    "## Confirmed",
    ...(confirmed.length > 0
      ? confirmed.map((d) => {
          const basis = d.sourceBadge ? ` *(${d.sourceBadge})*` : "";
          const quote = d.originalQuote ? ` — Quote: "${d.originalQuote}"` : "";
          return `- **${d.title}:** ${d.briefLine}${basis}${quote}`;
        })
      : ["- None confirmed yet."]),
    "",
    "## To be confirmed",
    ...(open.length > 0
      ? open.map((d) => {
          const note =
            d.conflict && !d.conflict.resolved
              ? ` — Conflict: "${d.conflict.findingA.quote}" vs "${d.conflict.findingB.quote}"`
              : d.status === "unclear" && d.originalQuote
                ? ` — Unclear wording: "${d.originalQuote}"`
                : " — Not mentioned";
          return `- **${d.title}:** To be confirmed${note}`;
        })
      : ["- None open."]),
    "",
    "## Out of Scope / Exclusions",
    ...(derived.exclusions.length > 0
      ? derived.exclusions.map(
          (ex) => `- **${ex.title}:** Excluded — "${ex.quote}" (${ex.messageLabel})`
        )
      : ["- Nothing explicitly ruled out by the client yet."]),
  ];

  if (
    derived.visualTraits.liked.length > 0 ||
    derived.visualTraits.disliked.length > 0
  ) {
    sections.push("", "## Visual preferences (marked traits only)");
    if (derived.visualTraits.liked.length > 0) {
      sections.push(
        `- **Liked:** ${derived.visualTraits.liked.map((t) => `${t.label} (${t.sketchName})`).join("; ")}`
      );
    }
    if (derived.visualTraits.disliked.length > 0) {
      sections.push(
        `- **Avoid:** ${derived.visualTraits.disliked.map((t) => `${t.label} (${t.sketchName})`).join("; ")}`
      );
    }
  }

  sections.push(
    "",
    "## Deliverables checklist",
    ...derived.checklist.map(
      (item) => `- [${item.checked ? "x" : " "}] ${item.label}`
    ),
    ...(project.briefSections && project.briefSections.length > 0
      ? project.briefSections.flatMap((sec) => [
          "",
          `## ${sec.heading.trim() || "Additional notes"}`,
          sec.body.trim() || "_Empty section_",
        ])
      : []),
    "",
    "## Questions for the client",
    formatQuestionsForClient(derived),
    "",
    "## Original wording",
    ...project.messages.map((m) => `### ${m.label}\n> ${m.rawText.replace(/\n/g, "\n> ")}`)
  );

  return sections.join("\n");
}
