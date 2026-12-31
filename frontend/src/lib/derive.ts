import {
  FIXED_DECISIONS,
  PRIORITY_RANK,
  getEffectivePriority,
  UNSURE_ANSWER,
} from "./decisions";
import {
  evaluateSingleFinding,
  extractVagueHighlights,
  valuesDisagree,
} from "./rules";
import {
  ChecklistItem,
  Choice,
  ConflictRecord,
  DecisionView,
  DerivedProject,
  EffectiveStatus,
  EvaluatedFinding,
  Message,
  Project,
  SourceAttribution,
  StoredFinding,
} from "./schema";
import { getSketchTraitMeta } from "./sketches";
import { daySpan, distinctPhrases, joinPhrases, normalizeForMatch } from "./text";

interface DecisionMeta {
  id: string;
  title: string;
  priority: "high" | "medium" | "low";
  question: string;
  ask: string;
  why: string;
  quickAnswers: string[];
  clientAnswers: string[];
  isCustom: boolean;
  isFollowUp: boolean;
  triggeredBy?: string;
}

function areDatesSemanticallyColliding(
  a: StoredFinding,
  b: StoredFinding
): boolean {
  const la = a.quote.toLowerCase();
  const lb = b.quote.toLowerCase();
  const earlyRe = /\b(next week|this week|tomorrow|today|asap|quickly|friday)\b/;
  const lateRe = /\b(next month|end of (?:the )?(?:next )?month|month[\s-]end)\b/;
  return (earlyRe.test(la) && lateRe.test(lb)) || (lateRe.test(la) && earlyRe.test(lb));
}

/** The photos or text can only arrive after the work is due. */
function contentComesTooLate(deadline: StoredFinding, content: StoredFinding): boolean {
  const due = daySpan(deadline.quote, deadline.createdAt);
  const arrives = daySpan(content.quote, content.createdAt);
  return Boolean(due && arrives && arrives[0].getTime() > due[1].getTime());
}

type ResolveChoice = Extract<Choice, { type: "resolve_conflict" }>;
type StatusChoice = Extract<Choice, { type: "set_status" }>;
type ConfirmChoice = Extract<Choice, { type: "client_confirm_answer" }>;
type EditChoice = Extract<Choice, { type: "edit_brief_line" }>;

/** The newest answer a person gave for one decision, in their own words. */
interface PersonAnswer {
  choiceId: string;
  status: "confirmed" | "unclear" | "ruled_out";
  text: string;
  source: SourceAttribution;
  note?: string;
  createdAt: string;
}

const ANSWER_ID = "answer:";

function latestPersonAnswer(
  project: Project,
  decisionId: string,
  hadStatement: boolean,
  supersededIds: Set<string>
): PersonAnswer | null {
  let latest: PersonAnswer | null = null;
  for (const c of project.choices) {
    if (c.type === "resolve_conflict" && c.decision === decisionId) {
      // Picking one side settles the point, even if the client wrote "maybe".
      const kept = project.findings.find((f) => f.id === c.keepFindingId);
      // Between a yes and a no, dropping the other side is enough: the other
      // wishes on this topic stay as they were.
      const gone = project.findings.find((f) => f.id === c.supersededFindingId);
      if (kept?.reading === "ruled_out" || gone?.reading === "ruled_out") continue;
      if (kept?.decision === decisionId && !supersededIds.has(kept.id)) {
        latest = {
          choiceId: c.id,
          status: "confirmed",
          text: kept.displayLabel,
          source: "Quoted from the request",
          note: c.note,
          createdAt: c.createdAt,
        };
      }
      continue;
    }
    if (
      (c.type !== "set_status" &&
        c.type !== "client_confirm_answer" &&
        c.type !== "edit_brief_line") ||
      c.decision !== decisionId ||
      supersededIds.has(ANSWER_ID + c.id)
    ) {
      continue;
    }
    latest = toPersonAnswer(c, hadStatement);
  }
  return latest;
}

function toPersonAnswer(
  c: StatusChoice | ConfirmChoice | EditChoice,
  hadStatement: boolean
): PersonAnswer | null {
  if (c.type === "client_confirm_answer") {
    return {
      choiceId: c.id,
      status: UNSURE_ANSWER.test(normalizeForMatch(c.answerText)) ? "unclear" : "confirmed",
      text: c.answerText.trim(),
      source: "Confirmed by the client",
      createdAt: c.createdAt,
    };
  }
  if (c.type === "edit_brief_line") {
    // Clearing a line takes the person's answer away again.
    if (!c.text.trim()) return null;
    return {
      choiceId: c.id,
      status: "confirmed",
      text: c.text.trim(),
      source: hadStatement ? "Edited by you" : "Added by you",
      createdAt: c.createdAt,
    };
  }
  return {
    choiceId: c.id,
    status: c.status,
    text: c.value?.trim() ?? "",
    source: c.actor === "client" ? "Confirmed by the client" : "Added by you",
    note: c.note,
    createdAt: c.createdAt,
  };
}

/** Lets an answer be compared with a later message, like any other statement. */
function answerAsFinding(decision: string, answer: PersonAnswer): StoredFinding {
  return {
    id: ANSWER_ID + answer.choiceId,
    messageId: "",
    line: 1,
    quote: answer.text,
    startOffset: 0,
    endOffset: answer.text.length,
    decision,
    reading: "stated",
    displayLabel: answer.text,
    labelSanitized: false,
    origin: answer.source === "Confirmed by the client" ? "client" : "manual",
    createdAt: answer.createdAt,
  };
}

export function isAnswerFinding(finding: StoredFinding): boolean {
  return finding.id.startsWith(ANSWER_ID);
}

function resolutionFor(
  project: Project,
  decisionId: string,
  a: StoredFinding,
  b: StoredFinding
): ResolveChoice | undefined {
  return project.choices
    .filter((c): c is ResolveChoice => {
      if (c.type !== "resolve_conflict" || c.decision !== decisionId) return false;
      const ids = c.findingIds ?? [c.keepFindingId, c.supersededFindingId];
      if (ids[0] && ids[1]) return ids.includes(a.id) && ids.includes(b.id);
      // Saved by an earlier version without saying which pair it was about.
      return c.createdAt >= a.createdAt && c.createdAt >= b.createdAt;
    })
    .at(-1);
}

/**
 * Finds the disagreement to show for a decision: the first open one, or the
 * most recent settled one. A person's answer settles every older statement.
 */
function detectConflicts(
  decision: DecisionMeta,
  active: EvaluatedFinding[],
  answer: PersonAnswer | null,
  project: Project
): ConflictRecord | null {
  return (
    findDisagreement(decision, active, answer, project) ?? pastConflict(decision, project)
  );
}

/** What was decided the last time this point had two answers. */
function pastConflict(decision: DecisionMeta, project: Project): ConflictRecord | null {
  const last = project.choices
    .filter(
      (c): c is ResolveChoice => c.type === "resolve_conflict" && c.decision === decision.id
    )
    .at(-1);
  const ids = last?.findingIds ?? [last?.keepFindingId, last?.supersededFindingId];
  const [a, b] = ids.map((id) => project.findings.find((f) => f.id === id));
  if (!last || !a || !b) return null;
  return {
    id: `conflict:${decision.id}:${a.id}:${b.id}`,
    decision: decision.id,
    decisionTitle: decision.title,
    kind: "semantic",
    acrossTopics: a.decision !== b.decision,
    findingA: a,
    findingB: b,
    summary: `There were two different answers: "${a.quote}" and "${b.quote}".`,
    resolved: true,
    resolution: last.resolution,
    resolutionNote: last.note,
  };
}

function findDisagreement(
  decision: DecisionMeta,
  active: EvaluatedFinding[],
  answer: PersonAnswer | null,
  project: Project
): ConflictRecord | null {
  const statements = active
    .filter((e) => e.outcome !== "discarded" && e.outcome !== "ruled_out")
    .map((e) => e.finding)
    .filter((f) => !answer || f.createdAt > answer.createdAt);
  if (answer?.status === "confirmed" && answer.text) {
    statements.unshift(answerAsFinding(decision.id, answer));
  }

  let settled: ConflictRecord | null = null;
  for (let i = 0; i < statements.length; i++) {
    for (let j = i + 1; j < statements.length; j++) {
      const a = statements[i];
      const b = statements[j];
      if (a.quote.toLowerCase() === b.quote.toLowerCase()) continue;

      const numeric = valuesDisagree(decision.id, a.quote, b.quote);
      const timing =
        decision.id === "deadline" && areDatesSemanticallyColliding(a, b);
      if (!numeric && !timing) continue;

      const resolution = resolutionFor(project, decision.id, a, b);
      const record: ConflictRecord = {
        id: `conflict:${decision.id}:${a.id}:${b.id}`,
        decision: decision.id,
        decisionTitle: decision.title,
        kind: numeric ? "numeric" : "semantic",
        acrossTopics: false,
        findingA: a,
        findingB: b,
        summary: `There are two different answers: "${a.quote}" and "${b.quote}".`,
        resolved: Boolean(resolution),
        resolution: resolution?.resolution,
        resolutionNote: resolution?.note,
      };
      if (!resolution) return record;
      settled = record;
    }
  }

  // The same thing asked for and turned down.
  const refused = active
    .filter((e) => e.outcome === "ruled_out")
    .map((e) => e.finding)
    .filter((f) => !answer || f.createdAt > answer.createdAt);
  const firm = new Set(active.filter((e) => e.outcome === "confirmed").map((e) => e.finding.id));
  const wanted = statements.filter((s) => isAnswerFinding(s) || firm.has(s.id));
  for (const a of wanted) {
    for (const b of refused) {
      if (!sameThing(a.quote, b.quote)) continue;
      const resolution = resolutionFor(project, decision.id, a, b);
      const no = `no ${b.quote}`;
      const record: ConflictRecord = {
        id: `conflict:${decision.id}:${a.id}:${b.id}`,
        decision: decision.id,
        decisionTitle: decision.title,
        kind: "semantic",
        acrossTopics: false,
        findingA: a,
        findingB: { ...b, quote: no, displayLabel: no },
        summary: `There are two different answers: "${a.quote}" and "${no}".`,
        resolved: Boolean(resolution),
        resolution: resolution?.resolution,
        resolutionNote: resolution?.note,
      };
      if (!resolution) return record;
      settled ??= record;
    }
  }
  return settled;
}

/** "Online booking" and "booking" are the same wish; "blog" and "login" are not. */
function sameThing(a: string, b: string): boolean {
  const core = (t: string) =>
    ` ${normalizeForMatch(t).toLowerCase().replace(/\b(?:an?|the|our|online)\b/g, " ").replace(/s\b/g, "").replace(/\s+/g, " ").trim()} `;
  const [x, y] = [core(a), core(b)];
  return x.trim() !== "" && y.trim() !== "" && (x.includes(y) || y.includes(x));
}

/**
 * ONE pure function builds the entire review, brief, checklist, questions,
 * exclusions, conflicts, and readiness state from immutable messages,
 * findings, and append-only human choices.
 */
export function deriveProject(project: Project): DerivedProject {
  const messagesById = new Map<string, Message>(
    project.messages.map((m) => [m.id, m])
  );

  const removedIds = new Set(
    project.choices
      .filter(
        (c): c is Extract<Choice, { type: "remove_finding" }> =>
          c.type === "remove_finding"
      )
      .map((c) => c.findingId)
  );

  const supersededIds = new Set(
    project.choices
      .filter(
        (c): c is Extract<Choice, { type: "resolve_conflict" }> =>
          c.type === "resolve_conflict" &&
          c.supersededFindingId !== undefined
      )
      .map((c) => c.supersededFindingId as string)
  );

  // Evaluate all findings through Rules 1-4 and 6
  const evaluatedAll: EvaluatedFinding[] = project.findings.map((finding) => {
    const base = evaluateSingleFinding(finding, messagesById);
    return {
      ...base,
      removed: removedIds.has(finding.id),
      superseded: supersededIds.has(finding.id),
    };
  });

  // Check semantic cross-message conflict: deadline "next week" vs content_owner "next month"
  const activeAll = evaluatedAll.filter(
    (e) => !e.removed && !e.superseded && e.outcome !== "discarded"
  );

  // Determine which dynamic follow-up decisions should appear
  const allRawLower = project.messages
    .map((m) => m.rawText.toLowerCase())
    .join("\n");
  const bookingTriggered =
    /\b(booking|appointments?|book\s+a\s+(?:slot|table|visit)|reservations?)\b/.test(
      allRawLower
    ) &&
    !activeAll.some(
      (e) =>
        e.finding.decision === "features" &&
        e.outcome === "ruled_out" &&
        /\bbooking\b/i.test(e.finding.quote)
    );
  const shopTriggered =
    /\b(online\s+(?:store|shop)|e-?commerce|checkout|shopping\s+cart|sell(?:ing)?\s+(?:\w+\s+){0,3}online)\b/.test(
      allRawLower
    );

  const decisionList: DecisionMeta[] = [];
  for (const def of FIXED_DECISIONS) {
    if (def.isFollowUp) {
      // Words filed under it, by hand or by AI, also bring a topic in.
      const mentioned = activeAll.some((e) => e.finding.decision === def.id);
      if (def.id === "booking_mode" && !bookingTriggered && !mentioned) continue;
      if (def.id === "shop_payment_delivery" && !shopTriggered && !mentioned) continue;
    }
    decisionList.push({
      id: def.id,
      title: def.title,
      priority: getEffectivePriority(def, project.isDesignWork),
      question: def.question,
      ask: def.ask,
      why: def.why,
      quickAnswers: (def.quickAnswers ?? []).map((a) => (typeof a === "string" ? a : a[1])),
      clientAnswers: (def.quickAnswers ?? []).map((a) => (typeof a === "string" ? a : a[0])),
      isCustom: false,
      isFollowUp: Boolean(def.isFollowUp),
      triggeredBy: def.triggeredBy,
    });
  }
  for (const custom of project.customDecisions) {
    decisionList.push({
      id: custom.id,
      title: custom.title,
      priority: custom.priority,
      question: custom.question,
      ask: custom.title,
      why: "You added this one.",
      quickAnswers: [],
      clientAnswers: [],
      isCustom: true,
      isFollowUp: false,
    });
  }

  // Sort by priority (High -> Medium -> Low), keeping defined order within tier
  decisionList.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);

  const deadlineAnswer = latestPersonAnswer(project, "deadline", false, supersededIds);
  const contentAnswer = latestPersonAnswer(project, "content_owner", false, supersededIds);

  // Also check cross-decision timing contradiction (deadline vs content_owner)
  const crossDateConflict = (() => {
    const dFindings = activeAll.filter(
      (e) => e.finding.decision === "deadline" && e.outcome !== "ruled_out"
    );
    const cFindings = activeAll.filter(
      (e) => e.finding.decision === "content_owner" && e.outcome !== "ruled_out"
    );
    for (const d of dFindings) {
      for (const c of cFindings) {
        if (!areDatesSemanticallyColliding(d.finding, c.finding) && !contentComesTooLate(d.finding, c.finding)) continue;
        // An answer about either topic, given afterwards, settles the clash.
        const answered = [deadlineAnswer, contentAnswer].some(
          (x) =>
            x &&
            x.status !== "unclear" &&
            x.createdAt >= d.finding.createdAt &&
            x.createdAt >= c.finding.createdAt
        );
        if (answered) continue;
        const resolution = resolutionFor(project, "deadline", d.finding, c.finding);
        return {
          id: `conflict:deadline_content:${d.finding.id}:${c.finding.id}`,
          decision: "deadline",
          decisionTitle: "Deadline and content",
          kind: "semantic" as const,
          acrossTopics: true,
          findingA: d.finding,
          findingB: c.finding,
          summary: `"${d.finding.quote}" does not fit with "${c.finding.quote}".`,
          resolved: Boolean(resolution),
          resolution: resolution?.resolution,
          resolutionNote: resolution?.note,
        };
      }
    }
    return null;
  })();

  const conflicts: ConflictRecord[] = [];
  const decisions: DecisionView[] = [];
  const newConflicts = new Set<string>();

  for (const meta of decisionList) {
    const forDecision = evaluatedAll.filter(
      (e) => e.finding.decision === meta.id
    );
    const active = forDecision.filter(
      (e) => !e.removed && !e.superseded && e.outcome !== "discarded"
    );

    const answer = latestPersonAnswer(
      project,
      meta.id,
      active.some((e) => e.outcome === "confirmed"),
      supersededIds
    );

    let conflict = detectConflicts(meta, active, answer, project);
    if ((!conflict || conflict.resolved) && meta.id === "deadline" && crossDateConflict) {
      conflict = crossDateConflict;
    }

    if (conflict) {
      conflicts.push(conflict);
    }

    // Apply Rule 5 to evaluated findings if conflict is open
    const annotatedFindings: EvaluatedFinding[] = forDecision.map((e) => {
      if (
        conflict &&
        !conflict.resolved &&
        !e.removed &&
        !e.superseded &&
        (e.finding.id === conflict.findingA.id ||
          e.finding.id === conflict.findingB.id)
      ) {
        return {
          ...e,
          outcome: "unclear" as const,
          firedRule: 5,
          ruleReason: `Rule 5: ${conflict.summary}`,
        };
      }
      return e;
    });

    const activeAnnotated = annotatedFindings.filter(
      (e) => !e.removed && !e.superseded && e.outcome !== "discarded"
    );

    const byOutcome = (outcome: EvaluatedFinding["outcome"]) =>
      activeAnnotated.filter((e) => e.outcome === outcome);
    const confirmedFindings = byOutcome("confirmed");
    const unclearFindings = byOutcome("unclear");
    const ruledOutFindings = byOutcome("ruled_out");

    let status: EffectiveStatus = "missing";
    let sourceBadge: SourceAttribution | null = null;
    let briefLine = "To be confirmed";
    let quotes: string[] = [];
    let reasonSummary = "The message does not mention this.";
    let answeredByPerson = false;

    if (conflict && !conflict.resolved) {
      status = "unclear";
      sourceBadge = "Quoted from the request";
      quotes = [conflict.findingA.quote, conflict.findingB.quote];
      reasonSummary = conflict.summary;
    } else if (answer) {
      answeredByPerson = true;
      status = answer.status;
      sourceBadge = answer.source;
      quotes = [...confirmedFindings, ...unclearFindings, ...ruledOutFindings].map(
        (e) => e.finding.quote
      );
      // The client's own "not sure yet" is worth showing.
      if (answer.status === "unclear" && answer.text) quotes = [answer.text];
      if (answer.status !== "unclear") {
        briefLine =
          answer.text ||
          (answer.status === "ruled_out" ? meta.title : "") ||
          joinPhrases(
            [...confirmedFindings, ...unclearFindings].map((e) => e.finding.displayLabel)
          ) ||
          meta.title;
      }
      reasonSummary =
        answer.note ||
        (answer.source === "Confirmed by the client"
          ? answer.status === "unclear"
            ? "The client is not sure yet."
            : "The client confirmed this."
          : "You answered this.");
    } else if (conflict?.resolved && conflict.resolution === "keep_tbc") {
      status = "unclear";
      sourceBadge = "Added by you";
      quotes = [conflict.findingA.quote, conflict.findingB.quote];
      reasonSummary = "You left this open for the client.";
    } else if (confirmedFindings.length > 0) {
      status = "confirmed";
      const origins = new Set(confirmedFindings.map((e) => e.finding.origin));
      sourceBadge = origins.has("ai")
        ? "Quoted from the request"
        : origins.has("client")
          ? "Confirmed by the client"
          : "Added by you";
      quotes = confirmedFindings.map((e) => e.finding.quote);
      briefLine = joinPhrases(confirmedFindings.map((e) => e.finding.displayLabel));
      reasonSummary = confirmedFindings[0].ruleReason;
    } else if (unclearFindings.length > 0) {
      status = "unclear";
      sourceBadge = "Quoted from the request";
      quotes = unclearFindings.map((e) => e.finding.quote);
      reasonSummary = unclearFindings[0].ruleReason;
    } else if (ruledOutFindings.length > 0) {
      status = "ruled_out";
      sourceBadge = "Quoted from the request";
      quotes = ruledOutFindings.map((e) => e.finding.quote);
      briefLine = joinPhrases(ruledOutFindings.map((e) => e.finding.displayLabel));
      reasonSummary = ruledOutFindings[0].ruleReason;
    }

    quotes = distinctPhrases(quotes);
    const askChoice = project.choices
      .filter(
        (c): c is Extract<Choice, { type: "ask_client" }> =>
          c.type === "ask_client" && c.decision === meta.id
      )
      .at(-1);
    const queuedForClient = askChoice?.include ?? false;
    // Two answers that came up after the questions were chosen are asked too.
    if (
      conflict &&
      !conflict.resolved &&
      (!askChoice ||
        [conflict.findingA, conflict.findingB].some((f) => f.createdAt > askChoice.createdAt))
    ) {
      newConflicts.add(meta.id);
    }

    decisions.push({
      id: meta.id,
      title: meta.title,
      ask: meta.ask,
      why: meta.why,
      quickAnswers: meta.quickAnswers,
      clientAnswers: meta.clientAnswers,
      priority: meta.priority,
      isCustom: meta.isCustom,
      isFollowUp: meta.isFollowUp,
      triggeredBy: meta.triggeredBy,
      preparedQuestion: meta.question,
      status,
      sourceBadge,
      findings: annotatedFindings,
      activeFindings: activeAnnotated,
      briefLine,
      editedText:
        answeredByPerson && status === "confirmed" && answer?.text ? answer.text : null,
      originalQuote: quotes[0] ?? null,
      quotes,
      alsoUnclear:
        status === "confirmed" && !answeredByPerson
          ? distinctPhrases(unclearFindings.map((e) => e.finding.quote)).filter(
              (q) => !quotes.some((k) => k.toLowerCase() === q.toLowerCase())
            )
          : status === "confirmed" && answer
            ? // Something new said after the answer must not disappear.
              distinctPhrases(
                [...confirmedFindings, ...unclearFindings]
                  .filter((e) => e.finding.createdAt > answer.createdAt)
                  .map((e) => e.finding.quote)
                  .filter((q) => !sameThing(answer.text, q))
              )
            : [],
      answeredByPerson,
      queuedForClient,
      conflict,
      reasonSummary,
    });
  }

  // Counts (always reconciled directly from decisions!)
  const openConflicts = conflicts.filter((c) => !c.resolved);
  const counts = {
    confirmed: decisions.filter((d) => d.status === "confirmed").length,
    unclear: decisions.filter((d) => d.status === "unclear").length,
    missing: decisions.filter((d) => d.status === "missing").length,
    ruledOut: decisions.filter((d) => d.status === "ruled_out").length,
    conflicts: openConflicts.length,
    highOpen: decisions.filter(
      (d) =>
        d.priority === "high" &&
        (d.status === "unclear" || d.status === "missing")
    ).length,
  };

  const readinessBlockers = decisions.filter(
    (d) =>
      (d.priority === "high" &&
        (d.status === "unclear" || d.status === "missing")) ||
      (d.conflict && !d.conflict.resolved)
  );
  const readyToQuote = readinessBlockers.length === 0;
  const readinessLabel = readyToQuote
    ? "Ready to quote"
    : readinessBlockers.length === 1
      ? "1 answer needed before you quote"
      : `${readinessBlockers.length} answers needed before you quote`;

  // Top ≤5 questions, most important first, referencing quoted vague/conflict words
  const openForQuestions = decisions
    .filter((d) => d.status === "unclear" || d.status === "missing")
    .sort((a, b) => {
      const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (pDiff !== 0) return pDiff;
      // Open conflicts first, then unclear, then missing
      const sRank = (d: DecisionView) =>
        d.conflict && !d.conflict.resolved ? 0 : d.status === "unclear" ? 1 : 2;
      return sRank(a) - sRank(b);
    });

  const toQuestion = (d: DecisionView) => {
    let q = d.preparedQuestion;
    let basis = "Missing";
    if (d.conflict && !d.conflict.resolved) {
      q = d.conflict.acrossTopics
        ? `You said "${d.conflict.findingA.quote}" and "${d.conflict.findingB.quote}". What date should we plan for?`
        : isAnswerFinding(d.conflict.findingA)
          ? `We noted "${d.conflict.findingA.quote}", but you also said "${d.conflict.findingB.quote}". Which one is right?`
          : `You mentioned both "${d.conflict.findingA.quote}" and "${d.conflict.findingB.quote}". Which one is right?`;
      basis = "Conflict";
    } else if (d.status === "unclear" && d.originalQuote) {
      if (d.id === "deadline") {
        q = `You said "${d.originalQuote}". What date do you need this ready by?`;
      } else if (d.id === "look_and_feel") {
        q = `You said ${d.quotes.slice(0, 3).map((x) => `"${x}"`).join(" and ")}. Can you share a website or design that looks right to you?`;
      } else {
        q = `You mentioned "${d.originalQuote}". ${d.preparedQuestion}`;
      }
      basis = "Unclear";
    }
    return {
      decision: d.id,
      title: d.title,
      priority: d.priority,
      question: q,
      basis,
    };
  };
  const openQuestions = openForQuestions.map(toQuestion);
  // Questions the freelancer chose come first; otherwise the most important five.
  const queued = new Set(decisions.filter((d) => d.queuedForClient).map((d) => d.id));
  const topQuestions = (
    queued.size > 0
      ? openQuestions.filter((q) => queued.has(q.decision) || newConflicts.has(q.decision))
      : openQuestions
  ).slice(0, 5);

  // Out of scope: only what the client turned down or the freelancer ruled out.
  // Silence is never an exclusion.
  const exclusions: DerivedProject["exclusions"] = [];
  for (const e of activeAll) {
    if (e.outcome === "ruled_out") {
      const msg = messagesById.get(e.finding.messageId);
      const dec = decisionList.find((d) => d.id === e.finding.decision);
      exclusions.push({
        decision: e.finding.decision,
        title: dec?.title ?? e.finding.decision,
        quote: e.finding.quote,
        line: e.finding.line,
        messageLabel: msg?.label ?? "Request",
        byYou: e.finding.origin === "manual",
      });
    }
  }
  for (const d of decisions) {
    if (d.status !== "ruled_out" || !d.answeredByPerson) continue;
    if (exclusions.some((x) => x.decision === d.id)) continue;
    exclusions.push({
      decision: d.id,
      title: d.title,
      quote: d.briefLine === d.title ? "" : d.briefLine,
      line: 0,
      messageLabel: "Ruled out by you",
      byYou: true,
    });
  }

  // Meaningful tech-freelancer Deliverables Checklist (tangible handover items only —
  // skips meta fields like Goal, Budget, Approver, and Support unless added manually).
  const toggleMap = new Map<string, boolean>();
  const customItems: Array<{ id: string; label: string }> = [];
  for (const c of project.choices) {
    if (c.type === "toggle_checklist") {
      toggleMap.set(c.itemId, c.checked);
    } else if (c.type === "add_checklist_item") {
      customItems.push({ id: c.itemId, label: c.label });
    }
  }

  const checklist: ChecklistItem[] = [];
  const pushCheck = (
    id: string,
    label: string,
    status: ChecklistItem["status"],
    sourceNote: string
  ) => {
    checklist.push({
      id,
      label: label.charAt(0).toUpperCase() + label.slice(1),
      checked: toggleMap.get(id) ?? false,
      status,
      sourceNote,
    });
  };

  const decById = new Map(decisions.map((d) => [d.id, d]));

  // 1. Primary deliverable
  const deliv = decById.get("deliverable");
  if (deliv && deliv.status !== "ruled_out") {
    pushCheck(
      "dec:deliverable",
      deliv.status === "confirmed"
        ? `Build and deliver: ${deliv.briefLine}`
        : "What is being made (to be confirmed)",
      deliv.status,
      deliv.sourceBadge ?? "Not mentioned yet"
    );
  }

  // 2. Pages / screens
  const pages = decById.get("pages");
  if (pages && pages.status !== "ruled_out") {
    pushCheck(
      "dec:pages",
      pages.status === "confirmed"
        ? /^\d+\s+(?:pages?|screens?)\b/i.test(pages.briefLine) ? pages.briefLine : `Pages: ${pages.briefLine}`
        : "Final list of pages (to be confirmed)",
      pages.status,
      pages.sourceBadge ?? "Not mentioned yet"
    );
  }

  // 3. Each confirmed feature as its own concrete tickable item
  const feat = decById.get("features");
  if (feat && feat.status !== "ruled_out") {
    const confirmedFeatureFindings = feat.activeFindings.filter(
      (ef) => ef.outcome === "confirmed"
    );
    if (feat.editedText) {
      const items = feat.editedText
        .split(/\s*(?:,|;|\n|\s+and\s+)\s*/)
        .filter(Boolean);
      items.forEach((label, i) =>
        pushCheck(
          i === 0 ? "dec:features" : `dec:features:${label.toLowerCase()}`,
          label,
          "confirmed",
          feat.sourceBadge ?? "Edited by you"
        )
      );
    } else if (confirmedFeatureFindings.length > 0) {
      const seen = new Set<string>();
      // The same things the brief lists, so nothing is ticked off twice.
      const listed = new Set(
        distinctPhrases(confirmedFeatureFindings.map((ef) => ef.finding.displayLabel)).map((l) =>
          l.toLowerCase()
        )
      );
      for (const ef of confirmedFeatureFindings) {
        const key = ef.finding.displayLabel.toLowerCase();
        if (seen.has(key) || !listed.has(key.trim())) continue;
        seen.add(key);
        pushCheck(
          `feat:${ef.finding.id}`,
          ef.finding.displayLabel,
          "confirmed",
          feat.sourceBadge ?? "Quoted from the request"
        );
      }
    } else if (feat.status === "confirmed") {
      pushCheck(
        "dec:features",
        feat.briefLine,
        "confirmed",
        feat.sourceBadge ?? "Added by you"
      );
    } else {
      pushCheck(
        "dec:features",
        "Features (to be confirmed)",
        feat.status,
        feat.sourceBadge ?? "Not mentioned yet"
      );
    }
  }

  // 4. Triggered follow-up deliverables (booking mode / shop payment & delivery)
  for (const followId of ["booking_mode", "shop_payment_delivery"]) {
    const fd = decById.get(followId);
    if (fd && fd.status !== "ruled_out") {
      pushCheck(
        `dec:${followId}`,
        fd.status === "confirmed"
          ? `${fd.title}: ${fd.briefLine}`
          : `${fd.title} (to be confirmed)`,
        fd.status,
        fd.sourceBadge ?? "Not mentioned yet"
      );
    }
  }

  // 5. Client content / assets received (blocks launch if missing)
  const content = decById.get("content_owner");
  if (content && content.status !== "ruled_out") {
    pushCheck(
      "dec:content_owner",
      content.status === "confirmed"
        ? `Text and photos received: ${/\b(?:I|we)\b/i.test(content.briefLine) ? `“${content.briefLine}”` : content.briefLine}`
        : "Text and photos received (to be confirmed)",
      content.status,
      content.sourceBadge ?? "Not mentioned yet"
    );
  }

  // 6. Hosting / domain handover (included when stated or confirmed)
  const hosting = decById.get("hosting_accounts");
  if (hosting && hosting.status === "confirmed") {
    pushCheck(
      "dec:hosting_accounts",
      `Web address and hosting: ${hosting.briefLine}`,
      "confirmed",
      hosting.sourceBadge ?? "Quoted from the request"
    );
  }

  // 7. Definition of Done / QA acceptance check
  const dod = decById.get("definition_of_done");
  if (dod && dod.status !== "ruled_out") {
    pushCheck(
      "dec:definition_of_done",
      dod.status === "confirmed"
        ? `Finished when: ${dod.briefLine.replace(/^(?:done|finished|complete)\s+when\s+/i, "")}`
        : "What counts as finished (to be confirmed)",
      dod.status,
      dod.sourceBadge ?? "Not mentioned yet"
    );
  }

  // 8. Custom deliverables added directly on the Brief
  for (const item of customItems) {
    pushCheck(item.id, item.label, "custom", "Added by you");
  }

  // Visual trait selections (latest stance per sketchId:traitId)
  const traitMap = new Map<
    string,
    { sketchId: string; traitId: string; stance: "like" | "dislike" | "neutral" }
  >();
  for (const c of project.choices) {
    if (c.type === "visual_trait_mark") {
      traitMap.set(`${c.sketchId}:${c.traitId}`, {
        sketchId: c.sketchId,
        traitId: c.traitId,
        stance: c.stance,
      });
    }
  }
  const liked: DerivedProject["visualTraits"]["liked"] = [];
  const disliked: DerivedProject["visualTraits"]["disliked"] = [];
  for (const v of traitMap.values()) {
    const meta = getSketchTraitMeta(v.sketchId, v.traitId);
    if (!meta) continue;
    if (v.stance === "like") liked.push({ ...v, ...meta });
    if (v.stance === "dislike") disliked.push({ ...v, ...meta });
  }

  const vagueHighlights = extractVagueHighlights(project.messages);

  return {
    decisions,
    conflicts,
    openConflicts,
    counts,
    readyToQuote,
    readinessLabel,
    readinessBlockers,
    topQuestions,
    openQuestions,
    exclusions,
    checklist,
    vagueHighlights,
    visualTraits: { liked, disliked },
  };
}
