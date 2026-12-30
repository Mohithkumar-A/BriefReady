"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Layers,
  Link2,
  MessageSquare,
  Phone,
  Printer,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import React, { useMemo, useRef, useState } from "react";
import { PRIORITY_RANK } from "@/lib/decisions";
import { detectSensitiveData } from "@/lib/rules";
import { SAMPLE_REQUESTS } from "@/lib/samples";
import {
  ConflictRecord,
  DecisionView,
  DerivedProject,
  Project,
} from "@/lib/schema";
import { LAYOUT_SKETCHES } from "@/lib/sketches";
import { ClientPortal } from "./ClientPortal";

type Stage = "send" | "reply" | "call";

interface QuickItem {
  decision: DecisionView;
  question: string;
  answerHint: string;
}

interface CallItem {
  decision: DecisionView;
  question: string;
  reason: "Needs detail" | "Still open" | "Extra" | "Visual";
}

interface EscalationPlan {
  quickItems: QuickItem[];
  visualDecision: DecisionView | null;
  visualAlreadyDone: boolean;
  conflictItems: ConflictRecord[];
  callItems: CallItem[];
  totalOpen: number;
  hasFollowUpReply: boolean;
  hasSubmittedLink: boolean;
}

interface RoundBaseline {
  open: number;
  confirmed: number;
  round: "link" | "reply" | "call";
}

/** Decisions that are usually yes/no, a single date/range, or a short label. */
const QUICK_DECISION_HINTS: Record<string, string> = {
  hosting_accounts: "Yes / No",
  post_launch_support: "Yes / No",
  booking_mode: "Pick A / B",
  approver: "Short name",
  budget: "Range",
  deadline: "Date",
  content_owner: "Who & when",
  deliverable: "Short choice",
};

/** Multi-part decisions better explained out loud when unclear or open. */
const COMPLEX_DECISIONS = new Set([
  "definition_of_done",
  "shop_payment_delivery",
]);

function formatDecisionQuestion(d: DecisionView, derived: DerivedProject) {
  const prebuilt = derived.topQuestions.find((q) => q.decision === d.id);
  if (prebuilt) return prebuilt.question;
  if (d.status === "unclear" && d.originalQuote) {
    if (d.id === "deadline") {
      return `You said "${d.originalQuote}". What exact date do you need this by?`;
    }
    return `You mentioned "${d.originalQuote}". ${d.preparedQuestion}`;
  }
  return d.preparedQuestion;
}

/**
 * Deterministic sequential triage:
 *  - Stage 1 (Link or WhatsApp): Yes/no & short-answer items (max 5)
 *  - Stage 1 (Link only): Look & feel on design work (3 layout sketches)
 *  - Stage 3 (Call sheet): Conflicts, multi-part topics, overflow, or anything
 *    still open after a client reply was checked
 */
function buildEscalationPlan(
  project: Project,
  derived: DerivedProject
): EscalationPlan {
  const hasFollowUpReply = project.messages.length > 1;
  const hasSubmittedLink = project.clientLinks.some(
    (l) => !l.revokedAt && Boolean(l.submittedAt)
  );
  const conflictItems = derived.openConflicts;
  const conflictIds = new Set(conflictItems.map((c) => c.decision));

  const traitsSubmitted =
    project.clientLinks.some(
      (l) => !l.revokedAt && l.includeSketches && Boolean(l.submittedAt)
    ) ||
    derived.visualTraits.liked.length > 0 ||
    derived.visualTraits.disliked.length > 0;

  const lookDec = derived.decisions.find((d) => d.id === "look_and_feel");
  const lookOpen =
    Boolean(project.isDesignWork) &&
    Boolean(lookDec) &&
    (lookDec!.status === "unclear" || lookDec!.status === "missing") &&
    !conflictIds.has(lookDec!.id);

  const visualAlreadyDone = lookOpen && traitsSubmitted;
  const visualDecision = lookOpen && !traitsSubmitted ? lookDec! : null;

  const remaining = derived.decisions
    .filter(
      (d) =>
        (d.status === "unclear" || d.status === "missing") &&
        !conflictIds.has(d.id) &&
        d.id !== lookDec?.id
    )
    .sort((a, b) => {
      const p = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (p !== 0) return p;
      return a.status === "unclear" ? -1 : b.status === "unclear" ? 1 : 0;
    });

  // Also include look_and_feel on non-design projects or post-sketch follow-up if still open
  const nonVisualLook =
    lookDec &&
    (lookDec.status === "unclear" || lookDec.status === "missing") &&
    !conflictIds.has(lookDec.id) &&
    !visualDecision
      ? lookDec
      : null;

  const quickCandidates: QuickItem[] = [];
  const callItems: CallItem[] = [];

  for (const d of remaining) {
    const q = formatDecisionQuestion(d, derived);
    const isComplex =
      COMPLEX_DECISIONS.has(d.id) ||
      ((d.id === "pages" || d.id === "features" || d.id === "goal_audience") &&
        d.status === "unclear");

    if (hasFollowUpReply) {
      callItems.push({ decision: d, question: q, reason: "Still open" });
    } else if (isComplex) {
      callItems.push({ decision: d, question: q, reason: "Needs detail" });
    } else {
      const hint =
        QUICK_DECISION_HINTS[d.id] ?? (d.isCustom ? "Quick Q" : "Short answer");
      quickCandidates.push({ decision: d, question: q, answerHint: hint });
    }
  }

  if (nonVisualLook) {
    const q = formatDecisionQuestion(nonVisualLook, derived);
    if (hasFollowUpReply || visualAlreadyDone) {
      callItems.push({
        decision: nonVisualLook,
        question: q,
        reason: "Still open",
      });
    } else {
      callItems.push({
        decision: nonVisualLook,
        question: q,
        reason: "Needs detail",
      });
    }
  }

  const quickItems = quickCandidates.slice(0, 5);
  for (const overflow of quickCandidates.slice(5)) {
    callItems.push({
      decision: overflow.decision,
      question: overflow.question,
      reason: "Extra",
    });
  }

  const totalOpen =
    conflictItems.length +
    quickItems.length +
    (visualDecision ? 1 : 0) +
    callItems.length;

  return {
    quickItems,
    visualDecision,
    visualAlreadyDone,
    conflictItems,
    callItems,
    totalOpen,
    hasFollowUpReply,
    hasSubmittedLink,
  };
}

export function AskClientView({
  project,
  derived,
  onBackToReview,
  onGoToBrief,
  onAddFollowUp,
  onResolveConflict,
  onCreateLink,
  onRevokeLink,
  onClientSubmitAnswers,
  onMarkTrait,
  onToast,
}: {
  project: Project;
  derived: DerivedProject;
  onBackToReview: () => void;
  onGoToBrief: () => void;
  onAddFollowUp: (text: string, kind: "follow_up" | "call_notes") => void;
  onResolveConflict: (
    conflict: ConflictRecord,
    resolution: "keep_a" | "keep_b" | "keep_tbc",
    note?: string
  ) => void;
  onCreateLink: (
    questionDecisions: string[],
    includeSketches: boolean
  ) => Promise<string>;
  onRevokeLink: (linkId: string) => void;
  onClientSubmitAnswers: (
    linkId: string,
    answers: Array<{ decision: string; text: string }>,
    traits: Record<string, Record<string, "like" | "dislike" | "neutral">>
  ) => void;
  onMarkTrait: (
    sketchId: string,
    traitId: string,
    stance: "like" | "dislike" | "neutral"
  ) => void;
  onToast: (msg: string) => void;
}) {
  const plan = useMemo(
    () => buildEscalationPlan(project, derived),
    [project, derived]
  );

  const initialStage = (): Stage => {
    if (plan.totalOpen === 0) return "call";
    if (plan.hasFollowUpReply) return "call";
    if (plan.quickItems.length === 0 && !plan.visualDecision) return "call";
    if (plan.hasSubmittedLink) return "reply";
    return "send";
  };

  const [stage, setStage] = useState<Stage>(initialStage);
  const [stageDir, setStageDir] = useState<"forward" | "back">("forward");
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());
  const [includeSketches, setIncludeSketches] = useState(
    Boolean(plan.visualDecision)
  );
  const [hasSentFirstAsk, setHasSentFirstAsk] = useState(
    () =>
      project.clientLinks.some((l) => !l.revokedAt) ||
      plan.hasFollowUpReply ||
      plan.hasSubmittedLink
  );
  const [showMsgPreview, setShowMsgPreview] = useState(false);
  const [lastRawUrl, setLastRawUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<"msg" | "url" | null>(null);
  const [previewLinkId, setPreviewLinkId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [callNotesText, setCallNotesText] = useState("");
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [showCallSheetPreview, setShowCallSheetPreview] = useState(false);
  const [baseline, setBaseline] = useState<RoundBaseline | null>(null);

  const topRef = useRef<HTMLDivElement>(null);

  const STAGE_ORDER: Record<Stage, number> = { send: 0, reply: 1, call: 2 };
  function goStage(next: Stage) {
    if (next === stage) return;
    setStageDir(STAGE_ORDER[next] > STAGE_ORDER[stage] ? "forward" : "back");
    setStage(next);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const activeLinks = project.clientLinks.filter((l) => !l.revokedAt);
  const selectedQuick = plan.quickItems.filter(
    (q) => !excludedIds.has(q.decision.id)
  );
  const willSendSketches = Boolean(plan.visualDecision) && includeSketches;
  const replyWarnings = useMemo(() => detectSensitiveData(replyText), [replyText]);
  const callWarnings = useMemo(
    () => detectSensitiveData(callNotesText),
    [callNotesText]
  );

  const sampleMatch = SAMPLE_REQUESTS.find(
    (s) => s.text.trim() === project.messages[0]?.rawText.trim()
  );
  const sampleFollowUp = sampleMatch?.suggestedFollowUp ?? null;
  const sampleIsCallSummary = Boolean(
    sampleFollowUp && /^call\s+summary/i.test(sampleFollowUp)
  );

  const heldForCallCount = plan.conflictItems.length + plan.callItems.length;
  const allSettled = plan.totalOpen === 0;
  const canDoQuickStage =
    plan.quickItems.length > 0 || Boolean(plan.visualDecision);

  // Derived message text — easy Qs go in WhatsApp; link carries sketches cleanly
  const builtMessage = useMemo(() => {
    const lines: string[] = [];
    if (selectedQuick.length === 0 && !willSendSketches) {
      return "Select at least one quick question or create a link with sketches.";
    }
    if (selectedQuick.length > 0) {
      lines.push(
        selectedQuick.length === 1
          ? "Hi! Before I quote, one quick question:"
          : `Hi! Before I quote, ${selectedQuick.length} quick questions:`
      );
      selectedQuick.forEach((q, idx) => {
        lines.push(`${idx + 1}. ${q.question}`);
      });
    } else {
      lines.push(
        "Hi! Before I quote, could you pick the visual traits you prefer?"
      );
    }
    if (lastRawUrl) {
      lines.push("");
      lines.push(
        willSendSketches
          ? `Easier on your phone (includes 3 layout sketches): ${lastRawUrl}`
          : `Or reply cleanly here (no login needed): ${lastRawUrl}`
      );
    } else if (willSendSketches) {
      lines.push("");
      lines.push(
        "(Tip: click Create Client Link above to attach the 3 visual sketches.)"
      );
    }
    return lines.join("\n");
  }, [selectedQuick, willSendSketches, lastRawUrl]);

  async function copyToClipboard(
    text: string,
    key: "msg" | "url",
    toastMsg: string
  ) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopiedKey(key);
    if (key === "msg") setHasSentFirstAsk(true);
    onToast(toastMsg);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  async function handleCreateLink() {
    const ids = selectedQuick.map((q) => q.decision.id).slice(0, 5);
    if (ids.length === 0 && !willSendSketches) return;
    const rawToken = await onCreateLink(ids, willSendSketches);
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const url = `${origin}/c/${rawToken}`;
    setLastRawUrl(url);
    setHasSentFirstAsk(true);
    onToast("Client link created — valid 14 days");
  }

  function toggleQuestion(id: string) {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleCheckReply(e: React.FormEvent) {
    e.preventDefault();
    if (!replyText.trim()) return;
    setBaseline({
      open: plan.totalOpen,
      confirmed: derived.counts.confirmed,
      round: "reply",
    });
    onAddFollowUp(replyText.trim(), "follow_up");
    setReplyText("");
    setStageDir("forward");
    setStage("call");
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function handleRecheckCallNotes(e: React.FormEvent) {
    e.preventDefault();
    if (!callNotesText.trim()) return;
    setBaseline({
      open: plan.totalOpen,
      confirmed: derived.counts.confirmed,
      round: "call",
    });
    onAddFollowUp(callNotesText.trim(), "call_notes");
    setCallNotesText("");
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Round result delta computed purely from derived state vs baseline
  const confirmedDelta = baseline
    ? Math.max(0, derived.counts.confirmed - baseline.confirmed)
    : 0;
  const resolvedDelta = baseline
    ? Math.max(0, baseline.open - plan.totalOpen)
    : 0;

  const callSheetVisualItem: CallItem[] = plan.visualDecision
    ? [
        {
          decision: plan.visualDecision,
          question:
            "Send the client link with 3 layout sketches, or talk through visual references on the call.",
          reason: "Visual",
        },
      ]
    : [];

  const stage3Items = [
    ...plan.callItems,
    ...plan.quickItems.map((q) => ({
      decision: q.decision,
      question: q.question,
      reason: "Still open" as const,
    })),
    ...callSheetVisualItem,
  ];
  const stage3Count = plan.conflictItems.length + stage3Items.length;

  const confirmedList = derived.decisions.filter((d) => d.status === "confirmed");
  const conflictDecisionIds = new Set(plan.conflictItems.map((c) => c.decision));
  const callSheetOtherOpen = derived.decisions.filter(
    (d) =>
      (d.status === "unclear" || d.status === "missing") &&
      !conflictDecisionIds.has(d.id)
  );

  // Full Client Portal phone preview
  const previewLink = activeLinks.find((l) => l.id === previewLinkId);
  if (previewLink) {
    const previewQuestions = previewLink.questionDecisions
      .map((id) => derived.decisions.find((d) => d.id === id))
      .filter((d): d is NonNullable<typeof d> => Boolean(d))
      .map((d) => ({
        decision: d.id,
        title: d.title,
        question:
          plan.quickItems.find((q) => q.decision.id === d.id)?.question ??
          formatDecisionQuestion(d, derived),
      }));

    const initialTraits: Record<
      string,
      Record<string, "like" | "dislike" | "neutral">
    > = {};
    for (const s of LAYOUT_SKETCHES) initialTraits[s.id] = {};
    for (const t of derived.visualTraits.liked) {
      initialTraits[t.sketchId][t.traitId] = "like";
    }
    for (const t of derived.visualTraits.disliked) {
      initialTraits[t.sketchId][t.traitId] = "dislike";
    }

    return (
      <div className="br-view-enter mx-auto w-full max-w-[1000px] px-4 py-6 sm:px-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--warn-border)] bg-[var(--warn-bg)] px-4 py-2.5 text-xs text-[var(--text-soft)]">
          <span>
            Client phone preview — original message and notes stay hidden from them.
          </span>
          <button
            type="button"
            onClick={() => setPreviewLinkId(null)}
            className="br-press br-btn-subtle rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
          >
            Back to freelancer view
          </button>
        </div>
        <ClientPortal
          projectTitle={project.title}
          questions={previewQuestions}
          includeSketches={previewLink.includeSketches}
          initialTraits={initialTraits}
          onSubmit={(answers, traits) => {
            setBaseline({
              open: plan.totalOpen,
              confirmed: derived.counts.confirmed,
              round: "link",
            });
            onClientSubmitAnswers(previewLink.id, answers, traits);
            setPreviewLinkId(null);
            setHasSentFirstAsk(true);
            setStageDir("forward");
            setStage("call");
            onToast("Client answers saved — checking what's left");
          }}
        />
      </div>
    );
  }

  const stageClass =
    stageDir === "forward" ? "br-slide-forward" : "br-slide-back";

  const visualTraitsBlock =
    derived.visualTraits.liked.length > 0 ||
    derived.visualTraits.disliked.length > 0 ? (
      <div className="grid gap-2.5 sm:grid-cols-2">
        <div className="rounded-[9px] bg-[var(--ok-bg)] p-3">
          <p className="text-xs font-medium" style={{ color: "var(--ok)" }}>
            Liked visual traits ({derived.visualTraits.liked.length})
          </p>
          <div className="mt-1.5 space-y-1 text-xs text-[var(--text-soft)]">
            {derived.visualTraits.liked.map((t) => (
              <div
                key={`${t.sketchId}:${t.traitId}`}
                className="flex justify-between gap-2"
              >
                <span>{t.label}</span>
                <button
                  type="button"
                  onClick={() => onMarkTrait(t.sketchId, t.traitId, "neutral")}
                  className="text-[var(--text-dim)] hover:text-[var(--text)]"
                >
                  Clear
                </button>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-[9px] bg-[var(--danger-bg)] p-3">
          <p className="text-xs font-medium" style={{ color: "var(--danger)" }}>
            Avoided traits ({derived.visualTraits.disliked.length})
          </p>
          <div className="mt-1.5 space-y-1 text-xs text-[var(--text-soft)]">
            {derived.visualTraits.disliked.map((t) => (
              <div
                key={`${t.sketchId}:${t.traitId}`}
                className="flex justify-between gap-2"
              >
                <span>{t.label}</span>
                <button
                  type="button"
                  onClick={() => onMarkTrait(t.sketchId, t.traitId, "neutral")}
                  className="text-[var(--text-dim)] hover:text-[var(--text)]"
                >
                  Clear
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    ) : null;

  return (
    <div
      ref={topRef}
      className="mx-auto w-full max-w-[800px] scroll-mt-20 space-y-5 px-4 py-7 sm:px-5"
    >
      {/* Header */}
      <div className="br-no-print">
        <h1 className="text-[24px] font-semibold tracking-[-0.025em] text-[var(--text)]">
          Ask your client
        </h1>
        <p className="mt-1 text-[14px] text-[var(--text-sec)]">
          Quick answers and visuals go first. Only what&apos;s left moves to a call.
        </p>

        {/* Sequential 3-step Escalation Stepper */}
        <nav
          aria-label="Client follow-up steps"
          className="mt-4 grid grid-cols-3 gap-2"
        >
          {/* Step 1: Quick ask */}
          <button
            type="button"
            onClick={() => goStage("send")}
            className={`br-press flex flex-col items-start rounded-[10px] border px-3 py-2.5 text-left sm:px-3.5 ${
              stage === "send"
                ? "border-[var(--accent-ring)] bg-[var(--accent-soft)]"
                : "border-[var(--border)] bg-[var(--bg-panel)]"
            }`}
          >
            <span className="flex w-full items-center justify-between gap-1 text-[11.5px] font-medium whitespace-nowrap">
              <span
                style={{
                  color:
                    stage === "send"
                      ? "var(--accent-light)"
                      : hasSentFirstAsk || !canDoQuickStage
                        ? "var(--ok)"
                        : "var(--text-dim)",
                }}
              >
                <span className="sm:hidden">
                  {hasSentFirstAsk && stage !== "send" ? "1 · Sent" : "1 · Ask"}
                </span>
                <span className="hidden sm:inline">
                  {hasSentFirstAsk && stage !== "send" ? "1 · Sent" : "1 · Quick ask"}
                </span>
              </span>
              {hasSentFirstAsk && stage !== "send" && (
                <Check
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: "var(--ok)" }}
                  strokeWidth={2.25}
                />
              )}
            </span>
            <span className="mt-0.5 truncate text-[12.5px] font-medium text-[var(--text)]">
              {canDoQuickStage
                ? plan.quickItems.length > 0
                  ? `${plan.quickItems.length} Qs${plan.visualDecision ? " + visual" : ""}`
                  : "1 visual"
                : "None left"}
            </span>
          </button>

          {/* Step 2: Check reply */}
          <button
            type="button"
            onClick={() => goStage("reply")}
            className={`br-press flex flex-col items-start rounded-[10px] border px-3 py-2.5 text-left sm:px-3.5 ${
              stage === "reply"
                ? "border-[var(--accent-ring)] bg-[var(--accent-soft)]"
                : "border-[var(--border)] bg-[var(--bg-panel)]"
            }`}
          >
            <span className="flex w-full items-center justify-between gap-1 text-[11.5px] font-medium whitespace-nowrap">
              <span
                style={{
                  color:
                    stage === "reply"
                      ? "var(--accent-light)"
                      : plan.hasFollowUpReply || plan.hasSubmittedLink
                        ? "var(--ok)"
                        : "var(--text-dim)",
                }}
              >
                <span className="sm:hidden">2 · Reply</span>
                <span className="hidden sm:inline">2 · Check reply</span>
              </span>
              {(plan.hasFollowUpReply || plan.hasSubmittedLink) &&
                stage !== "reply" && (
                  <Check
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: "var(--ok)" }}
                    strokeWidth={2.25}
                  />
                )}
            </span>
            <span className="mt-0.5 truncate text-[12.5px] font-medium text-[var(--text)]">
              {plan.hasSubmittedLink
                ? "Link received"
                : plan.hasFollowUpReply
                  ? "Reply saved"
                  : "Paste or link"}
            </span>
          </button>

          {/* Step 3: Call sheet */}
          <button
            type="button"
            onClick={() => goStage("call")}
            className={`br-press flex flex-col items-start rounded-[10px] border px-3 py-2.5 text-left sm:px-3.5 ${
              stage === "call"
                ? allSettled
                  ? "border-[var(--ok-border)] bg-[var(--ok-bg)]"
                  : plan.conflictItems.length > 0
                    ? "border-[var(--danger-border)] bg-[var(--danger-bg)]"
                    : "border-[var(--accent-ring)] bg-[var(--accent-soft)]"
                : "border-[var(--border)] bg-[var(--bg-panel)]"
            }`}
          >
            <span className="flex w-full items-center justify-between gap-1 text-[11.5px] font-medium whitespace-nowrap">
              <span
                style={{
                  color: allSettled
                    ? "var(--ok)"
                    : stage === "call" && plan.conflictItems.length > 0
                      ? "var(--danger)"
                      : stage === "call"
                        ? "var(--accent-light)"
                        : "var(--text-dim)",
                }}
              >
                <span className="sm:hidden">3 · Call</span>
                <span className="hidden sm:inline">3 · Call sheet</span>
              </span>
              {allSettled && (
                <CheckCircle2
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: "var(--ok)" }}
                  strokeWidth={2}
                />
              )}
            </span>
            <span className="mt-0.5 truncate text-[12.5px] font-medium text-[var(--text)]">
              {allSettled
                ? "None needed"
                : stage === "call"
                  ? `${stage3Count} left`
                  : `${heldForCallCount} held`}
            </span>
          </button>
        </nav>
      </div>

      {/* ================================================================
          STAGE 1 — Quick Questions (WhatsApp / Link) + Visual (Link only)
          ================================================================ */}
      {stage === "send" && (
        <div key="stage-send" className={`${stageClass} br-no-print space-y-4`}>
          {!canDoQuickStage ? (
            <section className="rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-6 text-center">
              <p className="text-[15px] font-medium text-[var(--text)]">
                No easy questions left to message
              </p>
              <p className="mt-1 text-[13.5px] text-[var(--text-sec)]">
                {allSettled
                  ? "Every item is already confirmed."
                  : `${heldForCallCount} remaining items need a quick call.`}
              </p>
              <button
                type="button"
                onClick={() => (allSettled ? onGoToBrief() : goStage("call"))}
                className="br-press br-btn-primary mt-4 inline-flex items-center gap-2 rounded-[9px] bg-[var(--accent)] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a]"
              >
                {allSettled ? "Open Final Brief" : "Open Call Sheet"}
                <ArrowRight className="h-4 w-4" strokeWidth={2} />
              </button>
            </section>
          ) : (
            <section className="rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-5 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[var(--text)]">
                  <MessageSquare
                    className="h-4 w-4 text-[var(--accent-light)]"
                    strokeWidth={1.75}
                  />
                  Send easy questions first
                </h2>
                <span className="text-xs text-[var(--text-dim)]">
                  {selectedQuick.length} selected
                  {willSendSketches ? " + 3 sketches" : ""}
                </span>
              </div>

              {/* Group A: Short / Yes-No questions */}
              {plan.quickItems.length > 0 && (
                <ul className="mt-4 divide-y divide-[var(--border)] border-y border-[var(--border)]">
                  {plan.quickItems.map(({ decision, question, answerHint }) => {
                    const included = !excludedIds.has(decision.id);
                    return (
                      <li key={decision.id}>
                        <label
                          className={`flex cursor-pointer items-start gap-3 py-3 transition-opacity duration-150 ${
                            included ? "" : "opacity-45"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={included}
                            onChange={() => toggleQuestion(decision.id)}
                            className="mt-1 h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="text-[13.5px] font-medium text-[var(--text)]">
                                {decision.title}
                              </span>
                              <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-sec)]">
                                {answerHint}
                              </span>
                            </span>
                            <span className="mt-0.5 block text-[13px] leading-snug text-[var(--text-sec)]">
                              {question}
                            </span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* Group B: Visual choice (Link only) */}
              {plan.visualDecision && (
                <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-[9px] border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3.5 py-3">
                  <input
                    type="checkbox"
                    checked={includeSketches}
                    onChange={(e) => setIncludeSketches(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-start gap-2 text-[13.5px] leading-snug font-medium text-[var(--text)]">
                      <Layers
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-light)]"
                        strokeWidth={1.75}
                      />
                      <span>
                        3 layout sketches for &ldquo;{plan.visualDecision.title}&rdquo;
                      </span>
                      <span className="rounded-full border border-[var(--warn-border)] bg-[var(--bg-well)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-light)]">
                        Link only
                      </span>
                    </span>
                    <span className="mt-0.5 block text-xs text-[var(--text-soft)]">
                      Client taps Like or Avoid on each trait — never approves a whole sketch.
                    </span>
                  </span>
                </label>
              )}

              {/* Primary send actions */}
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCreateLink}
                  disabled={selectedQuick.length === 0 && !willSendSketches}
                  className="br-press br-btn-primary inline-flex items-center gap-2 rounded-[9px] bg-[var(--accent)] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a] disabled:opacity-45"
                >
                  <Link2 className="h-4 w-4" strokeWidth={2} />
                  Create Client Link
                </button>

                <button
                  type="button"
                  onClick={() =>
                    copyToClipboard(
                      builtMessage,
                      "msg",
                      "WhatsApp message copied"
                    )
                  }
                  disabled={selectedQuick.length === 0 && !willSendSketches}
                  className="br-press br-btn-subtle inline-flex items-center gap-2 rounded-[9px] border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2.5 text-[13.5px] font-medium text-[var(--text)] disabled:opacity-45"
                >
                  {copiedKey === "msg" ? (
                    <Check
                      className="br-check-pop h-4 w-4 text-[var(--ok)]"
                      strokeWidth={2.25}
                    />
                  ) : (
                    <Copy className="h-4 w-4" strokeWidth={1.75} />
                  )}
                  {copiedKey === "msg" ? "Copied!" : "Copy WhatsApp Message"}
                </button>

                <button
                  type="button"
                  onClick={() => setShowMsgPreview((v) => !v)}
                  className="br-press ml-auto text-xs font-medium text-[var(--text-dim)] hover:text-[var(--text)]"
                >
                  {showMsgPreview ? "Hide text" : "Preview text"}
                </button>
              </div>

              {showMsgPreview && (
                <pre className="br-view-enter mt-3 overflow-x-hidden whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-[8px] bg-[var(--bg-well)] p-3.5 font-sans text-[13px] leading-relaxed text-[var(--text-soft)]">
                  {builtMessage}
                </pre>
              )}

              {/* Newly created URL */}
              {lastRawUrl && (
                <div className="br-view-enter mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[var(--ok-border)] bg-[var(--ok-bg)] px-3.5 py-2.5">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-[var(--text)]">
                    {lastRawUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(lastRawUrl, "url", "Link copied")}
                    className="br-press br-btn-subtle inline-flex shrink-0 items-center gap-1 rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
                  >
                    {copiedKey === "url" ? (
                      <Check
                        className="br-check-pop h-3 w-3 text-[var(--ok)]"
                        strokeWidth={2.25}
                      />
                    ) : (
                      <Copy className="h-3 w-3" strokeWidth={1.75} />
                    )}
                    {copiedKey === "url" ? "Copied" : "Copy URL"}
                  </button>
                </div>
              )}

              {/* Active links */}
              {activeLinks.length > 0 && (
                <ul className="mt-4 divide-y divide-[var(--border)] border-t border-[var(--border)]">
                  {activeLinks.map((link) => (
                    <li
                      key={link.id}
                      className="flex flex-wrap items-center justify-between gap-2 pt-3 pb-1"
                    >
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono text-[var(--text)]">
                          /c/{link.tokenPreview}
                        </span>
                        <span className="text-[var(--text-dim)]">
                          {link.questionDecisions.length} Qs
                          {link.includeSketches ? " + sketches" : ""}
                        </span>
                        {link.submittedAt ? (
                          <span
                            className="font-medium"
                            style={{ color: "var(--ok)" }}
                          >
                            Answered
                          </span>
                        ) : (
                          <span className="text-[var(--text-dim)]">Waiting</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewLinkId(link.id)}
                          className="br-press br-btn-subtle inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
                        >
                          <ExternalLink
                            className="h-3.5 w-3.5"
                            strokeWidth={1.75}
                          />
                          Preview client view
                        </button>
                        <button
                          type="button"
                          onClick={() => onRevokeLink(link.id)}
                          aria-label="Delete link"
                          className="br-press rounded-[6px] p-1.5 text-[var(--text-dim)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {/* Calm note explaining what is intentionally saved for Step 3 */}
              {heldForCallCount > 0 && (
                <p className="mt-4 border-t border-[var(--border)] pt-3.5 text-xs text-[var(--text-sec)]">
                  Saved for Step 3 (call sheet) if still open after they reply:{" "}
                  {plan.conflictItems.length > 0 && (
                    <strong className="font-medium text-[var(--danger)]">
                      {plan.conflictItems.length}{" "}
                      {plan.conflictItems.length === 1 ? "conflict" : "conflicts"}
                    </strong>
                  )}
                  {plan.conflictItems.length > 0 && plan.callItems.length > 0 && " · "}
                  {plan.callItems.length > 0 && (
                    <strong className="font-medium text-[var(--text)]">
                      {plan.callItems.length}{" "}
                      {plan.callItems.length === 1
                        ? "detailed topic"
                        : "detailed topics"}
                    </strong>
                  )}
                  .
                </p>
              )}
            </section>
          )}

          {/* Stage 1 Bottom Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={onBackToReview}
              className="br-press br-btn-ghost inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-[13.5px] font-medium text-[var(--text-sec)]"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
              Back to Review
            </button>

            <button
              type="button"
              onClick={() => goStage("reply")}
              className={`br-press inline-flex items-center gap-2 rounded-[9px] px-5 py-2.5 text-[13.5px] font-semibold ${
                hasSentFirstAsk
                  ? "bg-[#f5f5f4] text-[#08080a] hover:bg-white"
                  : "border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:bg-[#1f1f24]"
              }`}
            >
              {hasSentFirstAsk ? "Check their reply" : "Already got a reply?"}
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        </div>
      )}

      {/* ================================================================
          STAGE 2 — Check Reply (WhatsApp / Email or Link Results)
          ================================================================ */}
      {stage === "reply" && (
        <div key="stage-reply" className={`${stageClass} br-no-print space-y-4`}>
          {plan.hasSubmittedLink && (
            <div className="space-y-3 rounded-[12px] border border-[var(--ok-border)] bg-[var(--ok-bg)] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-2 text-[14px] font-semibold"
                  style={{ color: "var(--ok)" }}
                >
                  <CheckCircle2 className="h-4 w-4" strokeWidth={2} />
                  Client link answers received
                </span>
                <button
                  type="button"
                  onClick={() => goStage("call")}
                  className="br-press br-btn-subtle rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
                >
                  See what&apos;s left →
                </button>
              </div>
              {visualTraitsBlock}
            </div>
          )}

          <section className="rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold text-[var(--text)]">
                Paste their reply
              </h2>
              {sampleFollowUp && !sampleIsCallSummary && (
                <button
                  type="button"
                  onClick={() => setReplyText(sampleFollowUp)}
                  className="br-press br-btn-ghost inline-flex items-center gap-1 rounded-[7px] px-2.5 py-1 text-xs font-medium text-[var(--accent-light)]"
                >
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Fill sample reply
                </button>
              )}
            </div>

            <p className="mt-1 text-[13px] text-[var(--text-sec)]">
              {selectedQuick.length > 0
                ? `We'll match their answer against your ${selectedQuick.length} quick ${selectedQuick.length === 1 ? "question" : "questions"} and show if a call is still needed.`
                : "We'll check the reply and show if a call is still needed."}
            </p>

            {selectedQuick.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {selectedQuick.map((q) => (
                  <span
                    key={q.decision.id}
                    className="rounded-full border border-[var(--border)] bg-[var(--bg-well)] px-2.5 py-1 text-[11.5px] text-[var(--text-sec)]"
                  >
                    {q.decision.title}
                  </span>
                ))}
              </div>
            )}

            <form onSubmit={handleCheckReply} className="mt-4">
              <textarea
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                rows={4}
                placeholder="Paste their WhatsApp reply or email here…"
                className="w-full resize-none rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-well)] px-3.5 py-3 text-[14px] leading-relaxed text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent-ring)] focus:outline-none"
              />

              {replyWarnings.length > 0 && (
                <p
                  role="alert"
                  className="mt-2 flex items-center gap-1.5 text-xs"
                  style={{ color: "var(--warn)" }}
                >
                  <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {replyWarnings.join(" · ")} — remove before checking.
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => goStage("call")}
                  className="br-press text-xs font-medium text-[var(--text-dim)] hover:text-[var(--text)]"
                >
                  Skip straight to call sheet →
                </button>
                <button
                  type="submit"
                  disabled={!replyText.trim()}
                  className="br-press br-btn-primary inline-flex items-center gap-2 rounded-[9px] bg-[var(--accent)] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a] disabled:opacity-40"
                >
                  Check Reply &amp; Continue
                  <ArrowRight className="h-4 w-4" strokeWidth={2} />
                </button>
              </div>
            </form>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => goStage("send")}
              className="br-press br-btn-ghost inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-[13.5px] font-medium text-[var(--text-sec)]"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
              Back to Quick ask
            </button>
          </div>
        </div>
      )}

      {/* ================================================================
          STAGE 3 — Result + Call Sheet (only what's left!) + Call Notes
          ================================================================ */}
      {stage === "call" && (
        <div key="stage-call" className={`${stageClass} space-y-4`}>
          {/* Live outcome banner after Link, Reply, or Call Notes */}
          {allSettled ? (
            <section className="br-no-print rounded-[12px] border border-[var(--ok-border)] bg-[var(--ok-bg)] p-6 text-center">
              <CheckCircle2
                className="mx-auto h-7 w-7"
                style={{ color: "var(--ok)" }}
                strokeWidth={1.9}
              />
              <h2 className="mt-2.5 text-[18px] font-semibold text-[var(--text)]">
                All confirmed — no call needed
              </h2>
              <p className="mt-1 text-[13.5px] text-[var(--text-soft)]">
                {baseline && confirmedDelta > 0
                  ? `${confirmedDelta} newly confirmed. Everything is ready for your final brief.`
                  : "Every decision is settled and quoted. Ready for your final brief."}
              </p>
              <button
                type="button"
                onClick={onGoToBrief}
                className="br-press mt-5 inline-flex items-center gap-2 rounded-[9px] bg-[#f5f5f4] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a] hover:bg-white"
              >
                Open Final Brief
                <ArrowRight className="h-4 w-4" strokeWidth={2} />
              </button>
            </section>
          ) : (
            <>
              {baseline && (
                <div
                  className="br-no-print flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-4 py-3 text-[13px]"
                  style={{
                    borderColor:
                      confirmedDelta > 0 || resolvedDelta > 0
                        ? "var(--ok-border)"
                        : "var(--warn-border)",
                    backgroundColor:
                      confirmedDelta > 0 || resolvedDelta > 0
                        ? "var(--ok-bg)"
                        : "var(--warn-bg)",
                  }}
                >
                  <span className="text-[var(--text)]">
                    <strong>
                      {baseline.round === "call"
                        ? "Call notes checked"
                        : baseline.round === "link"
                          ? "Link answers checked"
                          : "Reply checked"}
                    </strong>{" "}
                    —{" "}
                    {confirmedDelta > 0
                      ? `${confirmedDelta} newly confirmed · `
                      : "no new items confirmed · "}
                    {stage3Count} {stage3Count === 1 ? "item" : "items"} still open.
                  </span>
                </div>
              )}

              {visualTraitsBlock && (
                <div className="br-no-print">{visualTraitsBlock}</div>
              )}

              {/* Call sheet card */}
              <section
                className="br-no-print rounded-[12px] border p-5 sm:p-6"
                style={{
                  backgroundColor:
                    plan.conflictItems.length > 0
                      ? "var(--danger-bg)"
                      : "var(--bg-panel)",
                  borderColor:
                    plan.conflictItems.length > 0
                      ? "var(--danger-border)"
                      : "var(--border-strong)",
                }}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[var(--text)]">
                      {plan.conflictItems.length > 0 ? (
                        <AlertTriangle
                          className="h-4 w-4"
                          style={{ color: "var(--danger)" }}
                          strokeWidth={2}
                        />
                      ) : (
                        <Phone
                          className="h-4 w-4 text-[var(--accent-light)]"
                          strokeWidth={1.75}
                        />
                      )}
                      Quick call sheet ({stage3Count})
                    </h2>
                    <p className="mt-1 text-[13px] text-[var(--text-sec)]">
                      Only items that need a conversation — settle conflicts inline or print this sheet.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCallSheetPreview((v) => !v)}
                      className="br-press br-btn-ghost rounded-[8px] px-3 py-2 text-xs font-medium text-[var(--text-soft)]"
                    >
                      {showCallSheetPreview ? "Hide sheet" : "Preview"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCallSheetPreview(true);
                        setTimeout(() => window.print(), 120);
                      }}
                      className="br-press br-btn-subtle inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2 text-[13px] font-medium text-[var(--text)]"
                    >
                      <Printer className="h-4 w-4" strokeWidth={1.75} />
                      Print Call Sheet
                    </button>
                  </div>
                </div>

                {/* Conflicts inline resolver */}
                {plan.conflictItems.length > 0 && (
                  <div className="mt-4 space-y-2.5">
                    {plan.conflictItems.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-[9px] bg-[var(--bg-well)]/90 p-3.5"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13.5px] font-medium text-[var(--text)]">
                            {c.decisionTitle}
                          </span>
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                            style={{
                              backgroundColor: "var(--danger-bg)",
                              color: "var(--danger)",
                            }}
                          >
                            Conflict
                          </span>
                        </div>
                        <p className="mt-1 text-[13px] text-[var(--text-sec)]">
                          A: &ldquo;{c.findingA.quote}&rdquo; (line {c.findingA.line}) · B: &ldquo;{c.findingB.quote}&rdquo; (line {c.findingB.line})
                        </p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={noteMap[c.id] ?? ""}
                            onChange={(e) =>
                              setNoteMap((p) => ({ ...p, [c.id]: e.target.value }))
                            }
                            placeholder="Optional note"
                            className="w-full min-w-0 rounded-[6px] border border-[var(--border)] bg-[var(--bg-rail)] px-2.5 py-1.5 text-xs text-[var(--text)] placeholder:text-[var(--text-dim)] sm:w-auto sm:flex-1"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onResolveConflict(c, "keep_a", noteMap[c.id])
                            }
                            className="br-press br-btn-subtle rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
                          >
                            Keep A
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onResolveConflict(c, "keep_b", noteMap[c.id])
                            }
                            className="br-press br-btn-subtle rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
                          >
                            Keep B
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onResolveConflict(c, "keep_tbc", noteMap[c.id])
                            }
                            className="br-press br-btn-ghost rounded-[6px] px-2.5 py-1.5 text-xs text-[var(--text-sec)]"
                          >
                            Leave TBC
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Other call topics (detail / still open / extra / visual) */}
                {stage3Items.length > 0 && (
                  <ul className="mt-4 divide-y divide-[var(--border)] rounded-[9px] bg-[var(--bg-well)]/75 px-3.5">
                    {stage3Items.map(({ decision, question, reason }) => (
                      <li key={decision.id} className="py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13.5px] font-medium text-[var(--text)]">
                            {decision.title}
                          </span>
                          <span
                            className="rounded-full border px-2 py-0.5 text-[11px] font-medium"
                            style={{
                              borderColor:
                                reason === "Visual"
                                  ? "var(--warn-border)"
                                  : "var(--border)",
                              backgroundColor:
                                reason === "Visual"
                                  ? "var(--warn-bg)"
                                  : "var(--surface)",
                              color:
                                reason === "Visual"
                                  ? "var(--accent-light)"
                                  : "var(--text-sec)",
                            }}
                          >
                            {reason}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[13px] leading-snug text-[var(--text-sec)]">
                          {question}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Printable 1-page Call Sheet */}
              <section
                className={`br-print-sheet rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-6 sm:p-8 ${
                  showCallSheetPreview ? "br-view-enter block" : "hidden print:block"
                }`}
              >
                <div className="border-b border-[var(--border)] pb-4">
                  <h2 className="text-[19px] font-semibold text-[var(--text)]">
                    One-page call sheet
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--text-dim)]">
                    {project.title} · {derived.readinessLabel}
                  </p>
                </div>

                <div className="mt-5 grid gap-6 sm:grid-cols-2">
                  <div>
                    <h3 className="text-[12.5px] font-semibold text-[var(--text)]">
                      Already settled ({confirmedList.length})
                    </h3>
                    <ul className="mt-2 space-y-1 text-[13px] text-[var(--text-soft)]">
                      {confirmedList.length === 0 ? (
                        <li className="text-[var(--text-dim)]">None yet.</li>
                      ) : (
                        confirmedList.map((d) => (
                          <li key={d.id}>
                            <span className="font-medium text-[var(--text)]">
                              {d.title}:
                            </span>{" "}
                            {d.briefLine}
                          </li>
                        ))
                      )}
                    </ul>
                  </div>
                  <div>
                    <h3 className="text-[12.5px] font-semibold text-[var(--text)]">
                      Conflicts to settle ({plan.conflictItems.length})
                    </h3>
                    <ul className="mt-2 space-y-1.5 text-[13px] text-[var(--text-soft)]">
                      {plan.conflictItems.length === 0 ? (
                        <li className="text-[var(--text-dim)]">None.</li>
                      ) : (
                        plan.conflictItems.map((c) => (
                          <li key={c.id}>
                            <span className="font-medium text-[var(--text)]">
                              {c.decisionTitle}:
                            </span>{" "}
                            &ldquo;{c.findingA.quote}&rdquo; vs &ldquo;
                            {c.findingB.quote}&rdquo;
                          </li>
                        ))
                      )}
                    </ul>
                  </div>
                </div>

                <div className="mt-5 border-t border-[var(--border)] pt-4">
                  <h3 className="text-[12.5px] font-semibold text-[var(--text)]">
                    Other open points ({callSheetOtherOpen.length})
                  </h3>
                  {callSheetOtherOpen.length === 0 ? (
                    <p className="mt-2 text-[13px] text-[var(--text-dim)]">None.</p>
                  ) : (
                    <ol className="mt-2 space-y-1.5 text-[13px] text-[var(--text-soft)]">
                      {callSheetOtherOpen.map((d, i) => (
                        <li key={d.id}>
                          <span className="font-mono text-xs text-[var(--text-dim)]">
                            {i + 1}.
                          </span>{" "}
                          <span className="font-medium text-[var(--text)]">
                            {d.title}
                          </span>{" "}
                          — {formatDecisionQuestion(d, derived)}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>

                <div className="mt-5 border-t border-[var(--border)] pt-4">
                  <p className="text-xs text-[var(--text-dim)]">Call notes</p>
                  <div className="mt-2 h-24 rounded-[8px] border border-dashed border-[var(--border-strong)]" />
                </div>
              </section>

              {/* After the call — re-check notes */}
              <section className="br-no-print rounded-[12px] border border-[var(--border)] bg-[var(--bg-panel)] p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[15.5px] font-semibold text-[var(--text)]">
                    After the call · save notes
                  </h2>
                  {sampleFollowUp && (
                    <button
                      type="button"
                      onClick={() => setCallNotesText(sampleFollowUp)}
                      className="br-press br-btn-ghost inline-flex items-center gap-1 rounded-[7px] px-2.5 py-1 text-xs font-medium text-[var(--accent-light)]"
                    >
                      <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Fill sample call notes
                    </button>
                  )}
                </div>
                <p className="mt-1 text-[13px] text-[var(--text-sec)]">
                  Paste what you agreed on the call. We&apos;ll re-check everything and update the brief.
                </p>

                <form onSubmit={handleRecheckCallNotes} className="mt-3">
                  <textarea
                    value={callNotesText}
                    onChange={(e) => setCallNotesText(e.target.value)}
                    rows={3}
                    placeholder="Example: Confirmed 5 pages. Launch end of next month once photos arrive…"
                    className="w-full resize-none rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-well)] px-3.5 py-3 text-[14px] leading-relaxed text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent-ring)] focus:outline-none"
                  />

                  {callWarnings.length > 0 && (
                    <p
                      role="alert"
                      className="mt-2 flex items-center gap-1.5 text-xs"
                      style={{ color: "var(--warn)" }}
                    >
                      <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {callWarnings.join(" · ")} — remove before saving.
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-[var(--text-dim)]">
                      Original quotes stay preserved beside new decisions.
                    </span>
                    <button
                      type="submit"
                      disabled={!callNotesText.trim()}
                      className="br-press br-btn-primary inline-flex items-center gap-2 rounded-[8px] bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-[#08080a] disabled:opacity-40"
                    >
                      Recheck Call Notes
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                    </button>
                  </div>
                </form>
              </section>
            </>
          )}

          {/* Stage 3 Bottom Bar */}
          <div className="br-no-print flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
            <button
              type="button"
              onClick={() =>
                canDoQuickStage ? goStage("reply") : onBackToReview()
              }
              className="br-press br-btn-ghost inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-[13.5px] font-medium text-[var(--text-sec)]"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
              {canDoQuickStage ? "Back to Check reply" : "Back to Review"}
            </button>

            <button
              type="button"
              onClick={onGoToBrief}
              className="br-press inline-flex items-center gap-2 rounded-[9px] bg-[#f5f5f4] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a] hover:bg-white"
            >
              {allSettled ? "Open Final Brief" : "Open Brief (keep remaining TBC)"}
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
