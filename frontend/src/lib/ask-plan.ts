import type { ClientQuestion } from "./wire";
import { PRIORITY_RANK } from "./decisions";
import { ConflictRecord, DecisionView, DerivedProject, Project } from "./schema";

/** The most a client will comfortably answer in one message. */
export const MAX_QUESTIONS = 5;

export interface QuickItem {
  decision: DecisionView;
  question: string;
  answerHint: string;
  /** A closely related topic that this question asks about too. */
  with?: DecisionView;
}

export interface CallItem {
  decision: DecisionView;
  question: string;
  reason: "Needs detail" | "Still open" | "Extra" | "Visual" | "Direct to call";
}

export interface EscalationPlan {
  quickItems: QuickItem[];
  visualDecision: DecisionView | null;
  visualAlreadyDone: boolean;
  conflictItems: ConflictRecord[];
  callItems: CallItem[];
  totalOpen: number;
  hasFollowUpReply: boolean;
  hasSubmittedLink: boolean;
}

/** Decisions that are usually yes/no, a single date/range, or a short label. */
const QUICK_DECISION_HINTS: Record<string, string> = {
  hosting_accounts: "Yes / No",
  post_launch_support: "Yes / No",
  booking_mode: "Pick A / B",
  approver: "Short name",
  budget: "Range",
  deadline: "Date",
  content_owner: "Pick one",
  deliverable: "Short choice",
};

/**
 * Topics that can share one question, because both are answered in a few words
 * of one's own. Budget, dates, page counts and pick-one topics never join:
 * each has its own answer box.
 */
const RELATED: Array<{ topics: [string, string]; question: string }> = [
  {
    topics: ["goal_audience", "features"],
    question: "Who is it for, and what should they be able to do with it?",
  },
  {
    topics: ["definition_of_done", "approver"],
    question: "What must work for you to call it finished, and who gives the final approval?",
  },
];

/** Multi-part decisions better explained out loud when unclear or open. */
const COMPLEX_DECISIONS = new Set(["definition_of_done", "shop_payment_delivery"]);
const COMPLEX_WHEN_UNCLEAR = new Set(["pages", "features", "goal_audience"]);

export function formatDecisionQuestion(d: DecisionView, derived: DerivedProject): string {
  return derived.openQuestions.find((q) => q.decision === d.id)?.question ?? d.preparedQuestion;
}

/**
 * Sorts what is open into the three stages, with fixed rules:
 *  - Quick ask (link or WhatsApp): yes/no and short answers, five at most
 *  - Quick ask (link only): look and feel on design work, with three sketches
 *  - Call sheet: conflicts, topics with several parts, overflow, and anything
 *    still open after a client reply was checked
 */
export function buildEscalationPlan(project: Project, derived: DerivedProject): EscalationPlan {
  // "Ok, thanks" is a reply but not an answer, so it must not end the round.
  const withFindings = new Set(project.findings.map((f) => f.messageId));
  const hasFollowUpReply = project.messages.slice(1).some((m) => withFindings.has(m.id));
  // Deleting an answered link removes the link, not the answers it brought.
  const answeredLinks = project.clientLinks.filter((l) => l.submittedAt);
  const conflictItems = derived.openConflicts;
  const conflictIds = new Set(conflictItems.map((c) => c.decision));
  const isOpen = (d: DecisionView) =>
    (d.status === "unclear" || d.status === "missing") && !conflictIds.has(d.id);

  const traitsSubmitted =
    answeredLinks.some((l) => l.includeSketches) ||
    derived.visualTraits.liked.length > 0 ||
    derived.visualTraits.disliked.length > 0;

  const look = derived.decisions.find((d) => d.id === "look_and_feel" && isOpen(d)) ?? null;
  const visualAlreadyDone = Boolean(look) && project.isDesignWork && traitsSubmitted;
  const visualDecision = look && project.isDesignWork && !traitsSubmitted ? look : null;

  const remaining = derived.decisions
    .filter((d) => isOpen(d) && d.id !== "look_and_feel")
    .sort((a, b) => {
      const p = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (p !== 0) return p;
      return Number(b.status === "unclear") - Number(a.status === "unclear");
    });

  const candidates: QuickItem[] = [];
  const callItems: CallItem[] = [];
  for (const decision of remaining) {
    const question = formatDecisionQuestion(decision, derived);
    const complex =
      COMPLEX_DECISIONS.has(decision.id) ||
      (COMPLEX_WHEN_UNCLEAR.has(decision.id) && decision.status === "unclear");
    if (hasFollowUpReply) {
      callItems.push({ decision, question, reason: "Still open" });
    } else if (complex && !decision.queuedForClient) {
      callItems.push({ decision, question, reason: "Needs detail" });
    } else {
      candidates.push({
        decision,
        question,
        answerHint:
          QUICK_DECISION_HINTS[decision.id] ?? (decision.isCustom ? "Quick Q" : "Short answer"),
      });
    }
  }
  if (look && !visualDecision) {
    callItems.push({
      decision: look,
      question: formatDecisionQuestion(look, derived),
      reason: hasFollowUpReply || visualAlreadyDone ? "Still open" : "Needs detail",
    });
  }

  // Questions the freelancer chose while checking always get a place.
  const chosen = candidates.filter((q) => q.decision.queuedForClient);
  const others = candidates.filter((q) => !q.decision.queuedForClient);
  // A topic already sent to the call is not brought back inside another question.
  const onCall = new Map<string, boolean>();
  for (const c of project.choices) if (c.type === "route_to_call") onCall.set(c.decision, c.direct);
  let ordered = [...chosen, ...others];
  for (const { topics, question } of RELATED) {
    // Joining only makes sense when a question would otherwise be left out.
    if (ordered.length <= MAX_QUESTIONS) break;
    const pair = topics.map((id) => ordered.find((q) => q.decision.id === id));
    const [first, second] = pair;
    if (!first || !second || topics.some((id) => onCall.get(id))) continue;
    const joined: QuickItem = {
      decision: first.decision,
      with: second.decision,
      question,
      answerHint: "Two in one",
    };
    ordered = ordered.flatMap((q) => (q === second ? [] : q === first ? [joined] : [q]));
  }
  const quickItems = ordered.slice(0, MAX_QUESTIONS);
  const asked = new Set(quickItems.flatMap((q) => (q.with ? [q.decision.id, q.with.id] : [q.decision.id])));
  for (const q of candidates) {
    if (!asked.has(q.decision.id)) callItems.push({ decision: q.decision, question: q.question, reason: "Extra" });
  }

  return {
    quickItems,
    visualDecision,
    visualAlreadyDone,
    conflictItems,
    callItems,
    totalOpen:
      conflictItems.length + asked.size + (visualDecision ? 1 : 0) + callItems.length,
    hasFollowUpReply,
    hasSubmittedLink: answeredLinks.length > 0,
  };
}

/** Only the questions go to the client, never the message, notes or status. */
export function clientQuestions(derived: DerivedProject, ids: string[]): ClientQuestion[] {
  return ids.flatMap((id) => {
    const d = derived.decisions.find((x) => x.id === id);
    if (!d) return [];
    const open = derived.openQuestions.find((q) => q.decision === id);
    const conflict =
      d.conflict && !d.conflict.resolved && !d.conflict.acrossTopics ? d.conflict : null;
    return [
      {
        decision: id,
        title: d.title,
        question: (open?.question ?? d.preparedQuestion).slice(0, 600),
        quickAnswers: conflict
          ? [conflict.findingA.quote, conflict.findingB.quote].map((q) => q.slice(0, 300))
          : d.clientAnswers.filter((a) => a.length <= 300),
        isConflict: Boolean(conflict),
      },
    ];
  });
}
