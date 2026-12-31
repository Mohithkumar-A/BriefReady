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
  Trash2,
} from "lucide-react";
import React, { useMemo, useRef, useState } from "react";
import { buildEscalationPlan, CallItem, formatDecisionQuestion } from "@/lib/ask-plan";
import { detectSensitiveData } from "@/lib/rules";
import { ConflictRecord, DecisionView, DerivedProject, Project } from "@/lib/schema";

type Stage = "send" | "reply" | "call";

interface ReplySnapshot {
  findingIds: Set<string>;
  confirmedIds: Set<string>;
  linkIds: string[];
  source: "reply" | "link";
}

interface CallSnapshot {
  openCount: number;
  confirmedCount: number;
}

export function AskClientView({
  project,
  derived,
  onBackToReview,
  onGoToBrief,
  onAddFollowUp,
  onAnswer,
  onResolveConflict,
  onCreateLink,
  onRevokeLink,
  onToast,
}: {
  project: Project;
  derived: DerivedProject;
  onBackToReview: () => void;
  onGoToBrief: () => void;
  onAddFollowUp: (text: string, kind: "follow_up" | "call_notes") => void;
  onAnswer: (decision: string, text: string) => void;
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
  const [directCallIds, setDirectCallIds] = useState<Set<string>>(() => new Set());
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
  const [replyText, setReplyText] = useState("");
  const [replySnapshot, setReplySnapshot] = useState<ReplySnapshot | null>(null);
  const [clearedQuickIds, setClearedQuickIds] = useState<Set<string>>(() => new Set());
  const [quickDrafts, setQuickDrafts] = useState<Record<string, string>>({});
  const [callNotesText, setCallNotesText] = useState("");
  const [callNotesSaved, setCallNotesSaved] = useState(() =>
    project.messages.some((m) => m.kind === "call_notes")
  );
  const [callSnapshot, setCallSnapshot] = useState<CallSnapshot | null>(null);
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [showCallSheetPreview, setShowCallSheetPreview] = useState(false);

  const topRef = useRef<HTMLDivElement>(null);

  const STAGE_ORDER: Record<Stage, number> = { send: 0, reply: 1, call: 2 };
  function goStage(next: Stage) {
    if (next === stage) return;
    setStageDir(STAGE_ORDER[next] > STAGE_ORDER[stage] ? "forward" : "back");
    setStage(next);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const activeLinks = project.clientLinks.filter((l) => !l.revokedAt);
  const answeredLinks = activeLinks.filter((l) => Boolean(l.submittedAt));

  // Split quick items between async (Link / WhatsApp) and directly routed to Call Sheet
  const asyncQuickItems = plan.quickItems.filter(
    (q) => !directCallIds.has(q.decision.id)
  );
  const directQuickItems = plan.quickItems.filter((q) =>
    directCallIds.has(q.decision.id)
  );
  const visualSentDirect = Boolean(
    plan.visualDecision && directCallIds.has(plan.visualDecision.id)
  );
  const selectedQuick = asyncQuickItems.filter(
    (q) => !excludedIds.has(q.decision.id)
  );
  const willSendSketches =
    Boolean(plan.visualDecision) && !visualSentDirect && includeSketches;
  const replyWarnings = useMemo(() => detectSensitiveData(replyText), [replyText]);
  const callWarnings = useMemo(
    () => detectSensitiveData(callNotesText),
    [callNotesText]
  );

  // Single-pass async lock: once a reply is checked or call notes are saved, the flow stays forward.
  const asyncRoundDone =
    plan.hasFollowUpReply || plan.hasSubmittedLink || Boolean(replySnapshot);
  const heldForCallCount =
    plan.conflictItems.length +
    plan.callItems.length +
    directQuickItems.length +
    (visualSentDirect ? 1 : 0);
  const allSettled = plan.totalOpen === 0;
  const hasVisualForAsync = Boolean(plan.visualDecision) && !visualSentDirect;
  const canDoQuickStage =
    !asyncRoundDone && (asyncQuickItems.length > 0 || hasVisualForAsync);

  function sendDirectToCall(id: string, title: string) {
    setDirectCallIds((prev) => new Set(prev).add(id));
    onToast(`${title} moved to call sheet`);
  }

  function restoreToQuickAsk(id: string) {
    setDirectCallIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }

  // Items specifically touched by the client's reply (or answered via the link)
  const touchedDecisions = useMemo<DecisionView[]>(() => {
    const ids = new Set<string>();
    if (replySnapshot) {
      for (const d of derived.decisions) {
        const hasNewFinding = d.activeFindings.some(
          (ef) => !replySnapshot.findingIds.has(ef.finding.id)
        );
        const justConfirmed =
          d.status === "confirmed" && !replySnapshot.confirmedIds.has(d.id);
        const conflictFromReply =
          Boolean(d.conflict && !d.conflict.resolved) &&
          (!replySnapshot.findingIds.has(d.conflict!.findingA.id) ||
            !replySnapshot.findingIds.has(d.conflict!.findingB.id));
        if (hasNewFinding || justConfirmed || conflictFromReply) {
          ids.add(d.id);
        }
      }
    } else {
      for (const link of project.clientLinks) {
        if (!link.revokedAt && link.submittedAt) {
          for (const id of link.questionDecisions) ids.add(id);
        }
      }
    }
    return derived.decisions.filter(
      (d) => ids.has(d.id) && !clearedQuickIds.has(d.id)
    );
  }, [derived.decisions, replySnapshot, project.clientLinks, clearedQuickIds]);

  function clearQuickItem(id: string) {
    const next = new Set(clearedQuickIds).add(id);
    const remaining = touchedDecisions.filter((d) => !next.has(d.id)).length;
    setClearedQuickIds(next);
    if (remaining === 0) {
      setStageDir("forward");
      setStage("call");
      topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  // Everything that stays open for the Call Sheet (every open item counted exactly once)
  const callSheetVisualItem: CallItem[] = plan.visualDecision
    ? [
        {
          decision: plan.visualDecision,
          question: visualSentDirect
            ? "Talk through visual style and reference examples on the call."
            : "Send the client link with 3 layout sketches, or talk through visual references on the call.",
          reason: visualSentDirect ? "Direct to call" : "Visual",
        },
      ]
    : [];

  const stage3Items: CallItem[] = [
    ...plan.callItems,
    ...directQuickItems.map((q) => ({
      decision: q.decision,
      question: q.question,
      reason: "Direct to call" as const,
    })),
    ...asyncQuickItems.map((q) => ({
      decision: q.decision,
      question: q.question,
      reason: "Still open" as const,
    })),
    ...callSheetVisualItem,
  ];
  const stage3Count = plan.conflictItems.length + stage3Items.length;

  // Visual breakdown counts (derived directly from derived.decisions)
  const confirmedList = derived.decisions.filter((d) => d.status === "confirmed");
  const ruledOutList = derived.decisions.filter((d) => d.status === "ruled_out");
  const conflictCount = plan.conflictItems.length;
  const nonConflictOpenCount = stage3Items.length;
  const conflictDecisionIds = new Set(plan.conflictItems.map((c) => c.decision));
  const callSheetOtherOpen = derived.decisions.filter(
    (d) =>
      (d.status === "unclear" || d.status === "missing") &&
      !conflictDecisionIds.has(d.id)
  );

  // Delta after saving call notes
  const callConfirmedDelta = callSnapshot
    ? Math.max(0, confirmedList.length - callSnapshot.confirmedCount)
    : 0;

  // WhatsApp / email copy text — easy questions only, link attached if created
  const builtMessage = useMemo(() => {
    const chosen = plan.quickItems.filter(
      (q) => !directCallIds.has(q.decision.id) && !excludedIds.has(q.decision.id)
    );
    const lines: string[] = [];
    if (chosen.length === 0 && !willSendSketches) {
      return "Select at least one quick question or create a link with sketches.";
    }
    if (chosen.length > 0) {
      lines.push(
        chosen.length === 1
          ? "Hi! Before I quote, one quick question:"
          : `Hi! Before I quote, ${chosen.length} quick questions:`
      );
      chosen.forEach((q, idx) => {
        lines.push(`${idx + 1}. ${q.question}`);
      });
    } else {
      lines.push(
        "Hi! Before I quote, could you pick the visual style traits you prefer?"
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
      lines.push("Create the client link above to include the 3 layout sketches.");
    }
    return lines.join("\n");
  }, [plan.quickItems, directCallIds, excludedIds, willSendSketches, lastRawUrl]);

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
    onToast("Client link created — copy and send it");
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
    setReplySnapshot({
      findingIds: new Set(project.findings.map((f) => f.id)),
      confirmedIds: new Set(
        derived.decisions.filter((d) => d.status === "confirmed").map((d) => d.id)
      ),
      linkIds: answeredLinks.map((l) => l.id),
      source: "reply",
    });
    setClearedQuickIds(new Set());
    onAddFollowUp(replyText.trim(), "follow_up");
    setReplyText("");
    setHasSentFirstAsk(true);
    onToast("Reply checked — review the updates below");
  }

  function handleSaveCallNotes(e: React.FormEvent) {
    e.preventDefault();
    if (!callNotesText.trim()) return;
    setCallSnapshot({
      openCount: stage3Count,
      confirmedCount: confirmedList.length,
    });
    onAddFollowUp(callNotesText.trim(), "call_notes");
    setCallNotesText("");
    setCallNotesSaved(true);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const stageClass =
    stageDir === "forward" ? "br-slide-forward" : "br-slide-back";

  return (
    <div
      ref={topRef}
      className="mx-auto w-full max-w-[820px] scroll-mt-20 space-y-5 px-4 py-7 sm:px-5"
    >
      {/* Header + single-pass 3-step stepper */}
      <div className="br-no-print">
        <h1 className="text-[24px] font-semibold tracking-[-0.025em] text-[var(--text)]">
          Ask your client
        </h1>
        <p className="mt-1 text-[14px] text-[var(--text-sec)]">
          One quick pass by link or WhatsApp. Anything still open goes to a single call sheet.
        </p>

        <nav
          aria-label="Client follow-up steps"
          className="mt-4 grid grid-cols-3 gap-2"
        >
          {/* Step 1 */}
          <button
            type="button"
            onClick={() => {
              if (!asyncRoundDone) goStage("send");
            }}
            disabled={asyncRoundDone && stage !== "send"}
            className={`br-press flex flex-col items-start rounded-[10px] border px-3 py-2.5 text-left sm:px-3.5 ${
              stage === "send"
                ? "border-[var(--accent-ring)] bg-[var(--accent-soft)]"
                : "border-[var(--border)] bg-[var(--bg-panel)] disabled:opacity-80"
            }`}
          >
            <span className="flex w-full items-center justify-between gap-1 text-[11.5px] font-medium whitespace-nowrap">
              <span
                style={{
                  color:
                    stage === "send"
                      ? "var(--accent-light)"
                      : hasSentFirstAsk || asyncRoundDone || !canDoQuickStage
                        ? "var(--ok)"
                        : "var(--text-dim)",
                }}
              >
                <span className="sm:hidden">
                  {asyncRoundDone || (hasSentFirstAsk && stage !== "send") ? "1 · Sent" : "1 · Ask"}
                </span>
                <span className="hidden sm:inline">
                  {asyncRoundDone || (hasSentFirstAsk && stage !== "send") ? "1 · Sent" : "1 · Quick ask"}
                </span>
              </span>
              {(asyncRoundDone || (hasSentFirstAsk && stage !== "send")) && (
                <Check
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: "var(--ok)" }}
                  strokeWidth={2.25}
                />
              )}
            </span>
            <span className="mt-0.5 truncate text-[12.5px] font-medium text-[var(--text)]">
              {asyncRoundDone
                ? "Round done"
                : canDoQuickStage
                  ? asyncQuickItems.length > 0
                    ? `${asyncQuickItems.length} Qs${hasVisualForAsync ? " + visual" : ""}`
                    : "1 visual"
                  : "All on call"}
            </span>
          </button>

          {/* Step 2 */}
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
                      : asyncRoundDone
                        ? "var(--ok)"
                        : "var(--text-dim)",
                }}
              >
                <span className="sm:hidden">2 · Check</span>
                <span className="hidden sm:inline">2 · Check reply</span>
              </span>
              {asyncRoundDone && stage !== "reply" && (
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
                : replySnapshot || plan.hasFollowUpReply
                  ? "Checked"
                  : "Paste reply"}
            </span>
          </button>

          {/* Step 3 */}
          <button
            type="button"
            onClick={() => goStage("call")}
            className={`br-press flex flex-col items-start rounded-[10px] border px-3 py-2.5 text-left sm:px-3.5 ${
              stage === "call"
                ? allSettled
                  ? "border-[var(--ok-border)] bg-[var(--ok-bg)]"
                  : conflictCount > 0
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
                    : stage === "call" && conflictCount > 0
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
                  : `${asyncRoundDone ? stage3Count : heldForCallCount} held`}
            </span>
          </button>
        </nav>
      </div>

      {/* ================================================================
          STAGE 1 — One quick ask (Link or WhatsApp)
          ================================================================ */}
      {stage === "send" && (
        <div key="stage-send" className={`${stageClass} br-no-print space-y-4`}>
          {!canDoQuickStage ? (
            <section className="rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-6 text-center">
              <p className="text-[15px] font-medium text-[var(--text)]">
                {allSettled
                  ? "Every detail is already confirmed"
                  : "No easy questions left to message"}
              </p>
              <p className="mt-1 text-[13.5px] text-[var(--text-sec)]">
                {allSettled
                  ? "Go straight to your brief."
                  : `${stage3Count} remaining ${stage3Count === 1 ? "item belongs" : "items belong"} on the call sheet.`}
              </p>
              <button
                type="button"
                onClick={() => (allSettled ? onGoToBrief() : goStage("call"))}
                className="br-press br-btn-primary mt-4 inline-flex items-center gap-2 rounded-[9px] bg-[var(--accent)] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a]"
              >
                {allSettled ? "Open final brief" : "Open call sheet"}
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
                  Send easy questions once
                </h2>
                <span className="text-xs text-[var(--text-dim)]">
                  {selectedQuick.length} selected
                  {willSendSketches ? " + 3 sketches" : ""}
                </span>
              </div>

              {asyncQuickItems.length > 0 && (
                <ul className="mt-4 divide-y divide-[var(--border)] border-y border-[var(--border)]">
                  {asyncQuickItems.map(({ decision, question, answerHint }) => {
                    const included = !excludedIds.has(decision.id);
                    return (
                      <li
                        key={decision.id}
                        className="flex items-start justify-between gap-3 py-3"
                      >
                        <label
                          className={`flex min-w-0 flex-1 cursor-pointer items-start gap-3 transition-opacity duration-150 ${
                            included ? "" : "opacity-60"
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
                        <button
                          type="button"
                          onClick={() => sendDirectToCall(decision.id, decision.title)}
                          className="br-press br-btn-ghost mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-[7px] px-2 py-1 text-[11.5px] font-medium whitespace-nowrap text-[var(--text-dim)]"
                        >
                          <Phone className="h-3 w-3" strokeWidth={1.75} />
                          <span className="hidden sm:inline">Send to call</span>
                          <span className="sm:hidden">Call</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {hasVisualForAsync && plan.visualDecision && (
                <div className="mt-4 flex items-start justify-between gap-3 rounded-[9px] border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3.5 py-3">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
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
                        Client picks traits to keep or avoid inside the link.
                      </span>
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      sendDirectToCall(
                        plan.visualDecision!.id,
                        plan.visualDecision!.title
                      )
                    }
                    className="br-press br-btn-ghost inline-flex shrink-0 items-center gap-1 rounded-[7px] px-2 py-1 text-[11.5px] font-medium whitespace-nowrap text-[var(--text-soft)]"
                  >
                    <Phone className="h-3 w-3" strokeWidth={1.75} />
                    <span className="hidden sm:inline">Send to call</span>
                    <span className="sm:hidden">Call</span>
                  </button>
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCreateLink}
                  disabled={selectedQuick.length === 0 && !willSendSketches}
                  className="br-press br-btn-primary inline-flex items-center gap-2 rounded-[9px] bg-[var(--accent)] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a] disabled:opacity-45"
                >
                  <Link2 className="h-4 w-4" strokeWidth={2} />
                  Create client link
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
                  {copiedKey === "msg" ? "Copied!" : "Copy message"}
                </button>

                <button
                  type="button"
                  onClick={() => setShowMsgPreview((v) => !v)}
                  className="br-press ml-auto text-xs font-medium text-[var(--text-dim)] hover:text-[var(--text)]"
                >
                  {showMsgPreview ? "Hide text" : "View text"}
                </button>
              </div>

              {showMsgPreview && (
                <pre className="br-view-enter mt-3 overflow-x-hidden whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-[8px] bg-[var(--bg-well)] p-3.5 font-sans text-[13px] leading-relaxed text-[var(--text-soft)]">
                  {builtMessage}
                </pre>
              )}

              {lastRawUrl && (
                <div className="br-view-enter mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[var(--ok-border)] bg-[var(--ok-bg)] px-3.5 py-2.5">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-[var(--text)]">
                    {lastRawUrl}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyToClipboard(lastRawUrl, "url", "Link copied")}
                      className="br-press br-btn-subtle inline-flex items-center gap-1 rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
                    >
                      {copiedKey === "url" ? (
                        <Check
                          className="br-check-pop h-3 w-3 text-[var(--ok)]"
                          strokeWidth={2.25}
                        />
                      ) : (
                        <Copy className="h-3 w-3" strokeWidth={1.75} />
                      )}
                      {copiedKey === "url" ? "Copied" : "Copy link"}
                    </button>
                    <a
                      href={lastRawUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="Open link in a new tab"
                      className="br-press br-btn-subtle inline-flex items-center rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] p-1.5 text-[var(--text)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </a>
                  </div>
                </div>
              )}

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
                      <button
                        type="button"
                        onClick={() => onRevokeLink(link.id)}
                        aria-label="Delete link"
                        className="br-press rounded-[6px] p-1.5 text-[var(--text-dim)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {heldForCallCount > 0 && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3.5 text-xs text-[var(--text-sec)]">
                  <p>
                    On the call sheet:{" "}
                    {plan.conflictItems.length > 0 && (
                      <strong className="font-medium text-[var(--danger)]">
                        {plan.conflictItems.length}{" "}
                        {plan.conflictItems.length === 1 ? "conflict" : "conflicts"}
                      </strong>
                    )}
                    {plan.conflictItems.length > 0 &&
                      (plan.callItems.length > 0 || directQuickItems.length > 0 || visualSentDirect) &&
                      " · "}
                    {plan.callItems.length > 0 && (
                      <strong className="font-medium text-[var(--text)]">
                        {plan.callItems.length}{" "}
                        {plan.callItems.length === 1
                          ? "detailed topic"
                          : "detailed topics"}
                      </strong>
                    )}
                    {plan.callItems.length > 0 &&
                      (directQuickItems.length > 0 || visualSentDirect) &&
                      " · "}
                    {(directQuickItems.length > 0 || visualSentDirect) && (
                      <strong className="font-medium text-[var(--accent-light)]">
                        {directQuickItems.length + (visualSentDirect ? 1 : 0)} moved directly
                      </strong>
                    )}
                    .
                  </p>
                  <button
                    type="button"
                    onClick={() => goStage("call")}
                    className="br-press font-medium text-[var(--text-soft)] hover:text-[var(--text)]"
                  >
                    View call sheet →
                  </button>
                </div>
              )}
            </section>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={onBackToReview}
              className="br-press br-btn-ghost inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-[13.5px] font-medium text-[var(--text-sec)]"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
              Back to check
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
          STAGE 2 — Paste reply & quick-check ONLY what changed (paper card)
          ================================================================ */}
      {stage === "reply" && (
        <div key="stage-reply" className={`${stageClass} br-no-print space-y-4`}>
          {/* Reply input — hidden once a WhatsApp reply is already checked so the loop runs once */}
          {!replySnapshot && (
            <section className="rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-5 sm:p-6">
              <h2 className="text-[16px] font-semibold text-[var(--text)]">
                Paste their reply
              </h2>
              <p className="mt-1 text-[13px] text-[var(--text-sec)]">
                We&rsquo;ll pull out only what they answered — nothing already settled shows up again.
              </p>

              <form onSubmit={handleCheckReply} className="mt-4">
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  rows={4}
                  aria-label="Client reply"
                  name="reply"
                  maxLength={8000}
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
                    Skip to call sheet →
                  </button>
                  <button
                    type="submit"
                    disabled={!replyText.trim()}
                    className="br-press br-btn-primary inline-flex items-center gap-2 rounded-[9px] bg-[var(--accent)] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a] disabled:opacity-40"
                  >
                    Check reply
                    <ArrowRight className="h-4 w-4" strokeWidth={2} />
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Compact paper quick-check — ONLY items touched by the reply/link */}
          {(replySnapshot || answeredLinks.length > 0) && touchedDecisions.length > 0 && (
            <section className="on-paper br-view-enter rounded-[14px] bg-paper p-5 text-ink sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-ink-line pb-3">
                <div>
                  <h2 className="text-[17px] font-semibold tracking-[-0.015em]">
                    Quick check
                  </h2>
                  <p className="mt-0.5 text-[13px] text-ink-soft">
                    Only the points from this reply. Confirm them or send them to the call sheet.
                  </p>
                </div>
              </div>

              <ul className="divide-y divide-ink-line">
                {touchedDecisions.map((d) => {
                  const conflict =
                    d.conflict && !d.conflict.resolved ? d.conflict : null;
                  const draft = quickDrafts[d.id] ?? "";
                  const bestQuote = d.originalQuote ?? d.briefLine;

                  return (
                    <li key={d.id} className="py-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink">
                          {d.title}
                        </span>
                        <span
                          className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                          style={
                            conflict
                              ? { backgroundColor: "rgba(251,44,54,0.12)", color: "#a61c24" }
                              : d.status === "confirmed"
                                ? { backgroundColor: "rgba(4,120,87,0.12)", color: "var(--ink-ok)" }
                                : { backgroundColor: "var(--paper-well)", color: "var(--ink-ask)" }
                          }
                        >
                          {conflict
                            ? "Clash"
                            : d.status === "confirmed"
                              ? "Confirmed"
                              : "Needs a pick"}
                        </span>
                      </div>

                      {conflict ? (
                        <div className="mt-2.5 space-y-2.5">
                          <p className="text-[13.5px] text-ink-soft">
                            &ldquo;{conflict.findingA.quote}&rdquo; vs &ldquo;{conflict.findingB.quote}&rdquo;
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            {!conflict.acrossTopics && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onResolveConflict(conflict, "keep_a");
                                    clearQuickItem(d.id);
                                  }}
                                  className="btn btn-ink min-h-10 px-4 text-sm"
                                >
                                  {conflict.findingA.quote}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onResolveConflict(conflict, "keep_b");
                                    clearQuickItem(d.id);
                                  }}
                                  className="btn btn-ink min-h-10 px-4 text-sm"
                                >
                                  {conflict.findingB.quote}
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => clearQuickItem(d.id)}
                              className="btn btn-plain min-h-10 text-sm"
                            >
                              Handle on call
                            </button>
                          </div>
                        </div>
                      ) : d.status === "confirmed" ? (
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[14px] font-medium text-ink">
                            {d.briefLine}
                          </p>
                          <button
                            type="button"
                            onClick={() => clearQuickItem(d.id)}
                            className="btn btn-plain min-h-9 px-2 text-xs"
                          >
                            Move to call instead
                          </button>
                        </div>
                      ) : (
                        <div className="mt-2 space-y-2">
                          <p className="text-[13.5px] text-ink-soft">
                            Reply said: &ldquo;{bestQuote}&rdquo;
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={draft}
                              onChange={(e) =>
                                setQuickDrafts((p) => ({
                                  ...p,
                                  [d.id]: e.target.value,
                                }))
                              }
                              placeholder="Type the final answer"
                              className="field field-sheet min-h-10 flex-1 min-w-[180px] text-sm"
                            />
                            <button
                              type="button"
                              disabled={!draft.trim()}
                              onClick={() => {
                                onAnswer(d.id, draft.trim());
                                setQuickDrafts((p) => ({ ...p, [d.id]: "" }));
                                clearQuickItem(d.id);
                              }}
                              className="btn btn-ink min-h-10 px-4 text-sm"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => clearQuickItem(d.id)}
                              className="btn btn-plain min-h-10 text-sm"
                            >
                              Send to call
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>

              <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5 border-t border-ink-line pt-4">
                <button
                  type="button"
                  onClick={() => (allSettled ? onGoToBrief() : goStage("call"))}
                  className="btn btn-ink min-h-12 px-5"
                >
                  {allSettled ? "Open final brief" : "See what's left for a call"}
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
              </div>
            </section>
          )}

          {(replySnapshot || answeredLinks.length > 0) && touchedDecisions.length === 0 && (
            <section className="br-view-enter flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-5">
              <p className="text-[14px] text-[var(--text-soft)]">
                {allSettled
                  ? "All points are settled — ready for the final brief."
                  : "Reply checked — remaining open points are ready on the call sheet."}
              </p>
              <button
                type="button"
                onClick={() => (allSettled ? onGoToBrief() : goStage("call"))}
                className="br-press inline-flex items-center gap-2 rounded-[9px] bg-[#f5f5f4] px-4 py-2 text-[13.5px] font-semibold text-[#08080a] hover:bg-white"
              >
                {allSettled ? "Open final brief" : "Open call sheet"}
                <ArrowRight className="h-4 w-4" strokeWidth={2} />
              </button>
            </section>
          )}

          {!asyncRoundDone && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => goStage("send")}
                className="br-press br-btn-ghost inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-[13.5px] font-medium text-[var(--text-sec)]"
              >
                <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
                Back to quick ask
              </button>
            </div>
          )}
        </div>
      )}

      {/* ================================================================
          STAGE 3 — Visual summary (no boring lists!) + Call sheet + Wrap-up
          ================================================================ */}
      {stage === "call" && (
        <div key="stage-call" className={`${stageClass} space-y-5`}>
          {/* Visual status overview — replaces verbose verified/unverified lists */}
          <VisualScopeSummary
            confirmed={confirmedList}
            ruledOut={ruledOutList.length}
            conflicts={conflictCount}
            forCall={nonConflictOpenCount}
            callConfirmedDelta={callSnapshot ? callConfirmedDelta : null}
          />

          {/* Post-call escape hatch when some items remain open */}
          {callSnapshot !== null && !allSettled && (
            <div className="br-no-print flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--warn-border)] bg-[var(--warn-bg)] px-4 py-3 text-[13px]">
              <span className="text-[var(--text)]">
                Call notes saved — <strong>{stage3Count}</strong> still open. Settle them below or finish editing in the brief.
              </span>
              <button
                type="button"
                onClick={onGoToBrief}
                className="br-press br-btn-subtle inline-flex shrink-0 items-center gap-1.5 rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
              >
                Open brief
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          )}

          {allSettled ? (
            <section className="br-no-print rounded-[12px] border border-[var(--ok-border)] bg-[var(--ok-bg)] p-6 text-center">
              <CheckCircle2
                className="mx-auto h-7 w-7"
                style={{ color: "var(--ok)" }}
                strokeWidth={1.9}
              />
              <h2 className="mt-2.5 text-[18px] font-semibold text-[var(--text)]">
                No call needed — everything is settled
              </h2>
              <p className="mt-1 text-[13.5px] text-[var(--text-soft)]">
                Open the brief to edit, copy, or print it.
              </p>
              <button
                type="button"
                onClick={onGoToBrief}
                className="br-press mt-5 inline-flex items-center gap-2 rounded-[9px] bg-[#f5f5f4] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a] hover:bg-white"
              >
                Open final brief
                <ArrowRight className="h-4 w-4" strokeWidth={2} />
              </button>
            </section>
          ) : (
            <>
              {/* Remaining call sheet only */}
              <section
                className="br-no-print rounded-[12px] border p-5 sm:p-6"
                style={{
                  backgroundColor:
                    conflictCount > 0 ? "var(--danger-bg)" : "var(--bg-panel)",
                  borderColor:
                    conflictCount > 0
                      ? "var(--danger-border)"
                      : "var(--border-strong)",
                }}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[var(--text)]">
                      {conflictCount > 0 ? (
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
                      Call sheet ({stage3Count})
                    </h2>
                    <p className="mt-1 text-[13px] text-[var(--text-sec)]">
                      Only what still needs a quick conversation.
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
                      Print call sheet
                    </button>
                  </div>
                </div>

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
                            aria-label={`Note about ${c.decisionTitle}`}
                            placeholder={c.acrossTopics ? "Type the agreed answer" : "Optional note"}
                            className="w-full min-w-0 rounded-[6px] border border-[var(--border)] bg-[var(--bg-rail)] px-2.5 py-1.5 text-xs text-[var(--text)] placeholder:text-[var(--text-dim)] sm:w-auto sm:flex-1"
                          />
                          {c.acrossTopics ? (
                            <button
                              type="button"
                              disabled={!noteMap[c.id]?.trim()}
                              onClick={() => onAnswer(c.decision, noteMap[c.id].trim())}
                              className="br-press br-btn-subtle rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)] disabled:opacity-50"
                            >
                              Save answer
                            </button>
                          ) : (
                            <>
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
                            </>
                          )}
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

                {stage3Items.length > 0 && (
                  <ul className="mt-4 divide-y divide-[var(--border)] rounded-[9px] bg-[var(--bg-well)]/75 px-3.5">
                    {stage3Items.map(({ decision, question, reason }) => {
                      const canMoveBack =
                        reason === "Direct to call" && !asyncRoundDone;
                      return (
                        <li key={decision.id} className="py-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[13.5px] font-medium text-[var(--text)]">
                                {decision.title}
                              </span>
                              <span
                                className="rounded-full border px-2 py-0.5 text-[11px] font-medium"
                                style={{
                                  borderColor:
                                    reason === "Visual" || reason === "Direct to call"
                                      ? "var(--warn-border)"
                                      : "var(--border)",
                                  backgroundColor:
                                    reason === "Visual" || reason === "Direct to call"
                                      ? "var(--warn-bg)"
                                      : "var(--surface)",
                                  color:
                                    reason === "Visual" || reason === "Direct to call"
                                      ? "var(--accent-light)"
                                      : "var(--text-sec)",
                                }}
                              >
                                {reason}
                              </span>
                            </div>
                            {canMoveBack && (
                              <button
                                type="button"
                                onClick={() => restoreToQuickAsk(decision.id)}
                                className="br-press text-[11.5px] font-medium text-[var(--text-dim)] hover:text-[var(--text)]"
                              >
                                Move to ask
                              </button>
                            )}
                          </div>
                          <p className="mt-0.5 text-[13px] leading-snug text-[var(--text-sec)]">
                            {question}
                          </p>
                        </li>
                      );
                    })}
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

              {/* Single wrap-up call notes box */}
              <section className="br-no-print rounded-[12px] border border-[var(--border)] bg-[var(--bg-panel)] p-5 sm:p-6">
                <h2 className="text-[15.5px] font-semibold text-[var(--text)]">
                  {callNotesSaved ? "Update call notes" : "After the call · save notes"}
                </h2>
                <p className="mt-1 text-[13px] text-[var(--text-sec)]">
                  Paste what you agreed on the call. Original quotes stay intact beside new answers.
                </p>

                <form onSubmit={handleSaveCallNotes} className="mt-3">
                  <textarea
                    value={callNotesText}
                    onChange={(e) => setCallNotesText(e.target.value)}
                    rows={3}
                    aria-label="Call notes"
                    name="call-notes"
                    maxLength={8000}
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

                  <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="submit"
                      disabled={!callNotesText.trim()}
                      className="br-press br-btn-primary inline-flex items-center gap-2 rounded-[8px] bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-[#08080a] disabled:opacity-40"
                    >
                      Save call notes
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                    </button>
                  </div>
                </form>
              </section>
            </>
          )}

          <div className="br-no-print flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
            <button
              type="button"
              onClick={() => (asyncRoundDone ? goStage("reply") : onBackToReview())}
              className="br-press br-btn-ghost inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-[13.5px] font-medium text-[var(--text-sec)]"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
              {asyncRoundDone ? "Back to reply check" : "Back to check"}
            </button>

            <button
              type="button"
              onClick={onGoToBrief}
              className="br-press inline-flex items-center gap-2 rounded-[9px] bg-[#f5f5f4] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a] hover:bg-white"
            >
              {allSettled ? "Open final brief" : "Open brief & edit remaining"}
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Proportional scope bar + 3 visual count tiles replacing boring verified/unverified lists.
 */
function VisualScopeSummary({
  confirmed,
  ruledOut,
  conflicts,
  forCall,
  callConfirmedDelta,
}: {
  confirmed: DecisionView[];
  ruledOut: number;
  conflicts: number;
  forCall: number;
  callConfirmedDelta: number | null;
}) {
  const total = Math.max(1, confirmed.length + ruledOut + conflicts + forCall);
  const settledPct = Math.round(((confirmed.length + ruledOut) / total) * 100);
  const [showAll, setShowAll] = useState(false);
  const visibleConfirmed = showAll ? confirmed : confirmed.slice(0, 4);
  const hiddenCount = confirmed.length - 4;

  return (
    <section
      aria-label="Scope progress summary"
      className="br-no-print rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[15px] font-semibold text-[var(--text)] tabular-nums">
            {settledPct}% settled
          </span>
          {ruledOut > 0 && (
            <span className="text-xs text-[var(--text-dim)] tabular-nums">
              · {ruledOut} excluded
            </span>
          )}
          {callConfirmedDelta !== null && (
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor:
                  callConfirmedDelta > 0 ? "var(--ok-bg)" : "var(--warn-bg)",
                color: callConfirmedDelta > 0 ? "var(--ok)" : "var(--warn)",
              }}
            >
              {callConfirmedDelta > 0
                ? `+${callConfirmedDelta} from call`
                : "Call notes saved"}
            </span>
          )}
        </div>
        <span className="text-xs text-[var(--text-dim)] tabular-nums">
          {confirmed.length + ruledOut} of {total} decided
        </span>
      </div>

      {/* Stacked proportional status bar */}
      <div
        role="img"
        aria-label={`${confirmed.length} confirmed, ${ruledOut} excluded, ${conflicts} conflicts, ${forCall} left for a call`}
        className="mt-3 flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-[var(--bg-well)]"
      >
        {confirmed.length > 0 && (
          <div
            className="h-full"
            style={{
              width: `${(confirmed.length / total) * 100}%`,
              backgroundColor: "var(--ok)",
            }}
          />
        )}
        {ruledOut > 0 && (
          <div
            className="h-full"
            style={{
              width: `${(ruledOut / total) * 100}%`,
              backgroundColor: "var(--out)",
            }}
          />
        )}
        {conflicts > 0 && (
          <div
            className="h-full"
            style={{
              width: `${(conflicts / total) * 100}%`,
              backgroundColor: "var(--clash)",
            }}
          />
        )}
        {forCall > 0 && (
          <div
            className="h-full"
            style={{
              width: `${(forCall / total) * 100}%`,
              backgroundColor: "var(--ask)",
            }}
          />
        )}
      </div>

      {/* Three visual count tiles */}
      <div className="mt-4 grid grid-cols-3 gap-2.5">
        <div className="rounded-[9px] bg-[var(--ok-bg)] p-3">
          <p className="text-[11.5px] font-medium" style={{ color: "var(--ok)" }}>
            Confirmed
          </p>
          <p className="mt-0.5 text-[24px] leading-none font-semibold text-[var(--text)] tabular-nums">
            {confirmed.length}
          </p>
        </div>
        <div
          className="rounded-[9px] p-3"
          style={{
            backgroundColor:
              conflicts > 0 ? "var(--danger-bg)" : "var(--bg-well)",
          }}
        >
          <p
            className="text-[11.5px] font-medium"
            style={{ color: conflicts > 0 ? "var(--danger)" : "var(--text-dim)" }}
          >
            Conflicts
          </p>
          <p className="mt-0.5 text-[24px] leading-none font-semibold text-[var(--text)] tabular-nums">
            {conflicts}
          </p>
        </div>
        <div
          className="rounded-[9px] p-3"
          style={{
            backgroundColor: forCall > 0 ? "var(--warn-bg)" : "var(--bg-well)",
          }}
        >
          <p
            className="text-[11.5px] font-medium"
            style={{ color: forCall > 0 ? "var(--accent-light)" : "var(--text-dim)" }}
          >
            For call
          </p>
          <p className="mt-0.5 text-[24px] leading-none font-semibold text-[var(--text)] tabular-nums">
            {forCall}
          </p>
        </div>
      </div>

      {/* Compact confirmed list (glanceable, no full review controls) */}
      {confirmed.length > 0 && (
        <div className="mt-4 border-t border-[var(--border)] pt-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[var(--text-sec)]">
              Confirmed ({confirmed.length})
            </p>
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="text-[11.5px] font-medium text-[var(--text-dim)] hover:text-[var(--text)]"
              >
                {showAll ? "Show less" : `Show all ${confirmed.length}`}
              </button>
            )}
          </div>
          <ul className="mt-2 divide-y divide-[var(--border)] rounded-[9px] bg-[var(--bg-well)]/75 px-3">
            {visibleConfirmed.map((d) => (
              <li
                key={d.id}
                className="flex items-baseline justify-between gap-3 py-2 text-[12.5px]"
              >
                <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--text-sec)]">
                  <Check
                    className="h-3 w-3 shrink-0"
                    style={{ color: "var(--ok)" }}
                    strokeWidth={2.5}
                  />
                  {d.title}
                </span>
                <span className="min-w-0 truncate text-right font-medium text-[var(--text)]">
                  {d.briefLine}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
