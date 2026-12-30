"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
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
import React, { useMemo, useState } from "react";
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

interface SortedPlan {
  callConflicts: ConflictRecord[];
  visualDecision: DecisionView | null;
  packQuestions: Array<{ decision: DecisionView; question: string }>;
  overflowCallItems: DecisionView[];
}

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
 * Deterministically routes every open item to the lowest-effort channel:
 *  - Conflicts -> Quick Call (typing back-and-forth stalls)
 *  - Look & feel on design work -> Visual choice (3 layout sketches)
 *  - Remaining high-priority -> Questions pack (max 5 via Link or WhatsApp)
 *  - Overflow beyond 5 -> Call sheet backlog
 */
function sortOpenItems(project: Project, derived: DerivedProject): SortedPlan {
  const callConflicts = derived.openConflicts;
  const conflictIds = new Set(callConflicts.map((c) => c.decision));

  const lookDec = derived.decisions.find((d) => d.id === "look_and_feel");
  const visualDecision =
    project.isDesignWork &&
    lookDec &&
    (lookDec.status === "unclear" || lookDec.status === "missing") &&
    !conflictIds.has(lookDec.id)
      ? lookDec
      : null;

  const remaining = derived.decisions
    .filter(
      (d) =>
        (d.status === "unclear" || d.status === "missing") &&
        !conflictIds.has(d.id) &&
        d.id !== visualDecision?.id
    )
    .sort((a, b) => {
      const p = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (p !== 0) return p;
      return a.status === "unclear" ? -1 : b.status === "unclear" ? 1 : 0;
    });

  return {
    callConflicts,
    visualDecision,
    packQuestions: remaining.slice(0, 5).map((d) => ({
      decision: d,
      question: formatDecisionQuestion(d, derived),
    })),
    overflowCallItems: remaining.slice(5),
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
  initialMode?: "message" | "link" | "followup";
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
    () => sortOpenItems(project, derived),
    [project, derived]
  );

  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());
  const [includeSketches, setIncludeSketches] = useState(
    Boolean(plan.visualDecision)
  );
  const [showMsgPreview, setShowMsgPreview] = useState(false);
  const [lastRawUrl, setLastRawUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<"msg" | "url" | null>(null);
  const [previewLinkId, setPreviewLinkId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replyKind, setReplyKind] = useState<"follow_up" | "call_notes">("follow_up");
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [showCallSheetPreview, setShowCallSheetPreview] = useState(false);

  const activeLinks = project.clientLinks.filter((l) => !l.revokedAt);
  const selectedQuestions = plan.packQuestions.filter(
    (q) => !excludedIds.has(q.decision.id)
  );
  const willSendSketches = Boolean(plan.visualDecision) && includeSketches;
  const replyWarnings = useMemo(() => detectSensitiveData(replyText), [replyText]);
  const sampleMatch = SAMPLE_REQUESTS.find(
    (s) => s.text.trim() === project.messages[0]?.rawText.trim()
  );

  const totalOpenCount =
    plan.packQuestions.length +
    (plan.visualDecision ? 1 : 0) +
    plan.callConflicts.length +
    plan.overflowCallItems.length;

  const builtMessage = useMemo(() => {
    const lines: string[] = [];
    if (selectedQuestions.length === 0 && !willSendSketches) {
      return "No open questions selected right now.";
    }
    const qCount = selectedQuestions.length;
    if (qCount > 0) {
      lines.push(
        qCount === 1
          ? "Hi! Before I send a quote, could you help me with one quick thing?"
          : `Hi! Before I send a quote, could you help me with ${qCount} quick things?`
      );
      selectedQuestions.forEach((q, idx) => {
        lines.push(`${idx + 1}. ${q.question}`);
      });
    } else {
      lines.push("Hi! Before I send a quote, could you pick the visual style traits you prefer?");
    }
    if (lastRawUrl) {
      lines.push("");
      lines.push(
        willSendSketches
          ? `Easier on your phone (includes 3 layout sketches): ${lastRawUrl}`
          : `Or reply cleanly here (no login needed): ${lastRawUrl}`
      );
    }
    return lines.join("\n");
  }, [selectedQuestions, willSendSketches, lastRawUrl]);

  async function copyToClipboard(text: string, key: "msg" | "url", toastMsg: string) {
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
    onToast(toastMsg);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  async function handleCreateLink() {
    const ids = selectedQuestions.map((q) => q.decision.id).slice(0, 5);
    if (ids.length === 0 && !willSendSketches) return;
    const rawToken = await onCreateLink(ids, willSendSketches);
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const url = `${origin}/c/${rawToken}`;
    setLastRawUrl(url);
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

  function handleMergeReply(e: React.FormEvent) {
    e.preventDefault();
    if (!replyText.trim()) return;
    onAddFollowUp(replyText.trim(), replyKind);
    setReplyText("");
  }

  const confirmed = derived.decisions.filter((d) => d.status === "confirmed");
  const conflictDecisionIds = new Set(plan.callConflicts.map((c) => c.decision));
  const otherOpenForCall = derived.decisions.filter(
    (d) =>
      (d.status === "unclear" || d.status === "missing") &&
      !conflictDecisionIds.has(d.id)
  );

  // Full client preview mode when freelancer taps "Preview client view"
  const previewLink = activeLinks.find((l) => l.id === previewLinkId);
  if (previewLink) {
    const previewQuestions = previewLink.questionDecisions
      .map((id) => derived.decisions.find((d) => d.id === id))
      .filter((d): d is NonNullable<typeof d> => Boolean(d))
      .map((d) => ({
        decision: d.id,
        title: d.title,
        question:
          plan.packQuestions.find((q) => q.decision.id === d.id)?.question ??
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
            onClientSubmitAnswers(previewLink.id, answers, traits);
            setPreviewLinkId(null);
            onToast("Client answers confirmed & merged");
          }}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[820px] space-y-6 px-4 py-7 sm:px-5">
      {/* Header + Auto-sorted Route Summary */}
      <div className="br-no-print">
        <h1 className="text-[24px] font-semibold tracking-[-0.025em] text-[var(--text)]">
          Ask your client
        </h1>
        {totalOpenCount === 0 ? (
          <p className="mt-1.5 text-[14.5px]" style={{ color: "var(--ok)" }}>
            Everything looks settled — go straight to your final brief.
          </p>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px]">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-panel)] px-3 py-1 text-[var(--text-soft)]">
              <MessageSquare className="h-3.5 w-3.5 text-[var(--accent-light)]" strokeWidth={1.75} />
              <strong className="font-semibold text-[var(--text)]">
                {plan.packQuestions.length}
              </strong>{" "}
              {plan.packQuestions.length === 1 ? "question" : "questions"}
            </span>
            {plan.visualDecision && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3 py-1 text-[var(--accent-light)]">
                <Layers className="h-3.5 w-3.5" strokeWidth={1.75} />
                1 visual (3 sketches)
              </span>
            )}
            {(plan.callConflicts.length > 0 || plan.overflowCallItems.length > 0) && (
              <span
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1"
                style={{
                  borderColor:
                    plan.callConflicts.length > 0
                      ? "var(--danger-border)"
                      : "var(--border-strong)",
                  backgroundColor:
                    plan.callConflicts.length > 0
                      ? "var(--danger-bg)"
                      : "var(--bg-panel)",
                  color:
                    plan.callConflicts.length > 0
                      ? "var(--danger)"
                      : "var(--text-sec)",
                }}
              >
                <Phone className="h-3.5 w-3.5" strokeWidth={1.75} />
                {plan.callConflicts.length > 0
                  ? `${plan.callConflicts.length} ${plan.callConflicts.length === 1 ? "conflict" : "conflicts"} for a call`
                  : `${plan.overflowCallItems.length} more for call sheet`}
              </span>
            )}
          </div>
        )}
      </div>

      {/* STEP 1 — Send to client (auto-picked Questions + Visual Sketches) */}
      {(plan.packQuestions.length > 0 || plan.visualDecision) && (
        <section className="br-no-print rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[16px] font-semibold text-[var(--text)]">
              Step 1 · Send to client
            </h2>
            <span className="text-xs text-[var(--text-dim)]">
              Auto-picked top {selectedQuestions.length}
              {willSendSketches ? " + 3 sketches" : ""}
            </span>
          </div>

          {plan.packQuestions.length > 0 && (
            <ul className="mt-4 divide-y divide-[var(--border)] border-y border-[var(--border)]">
              {plan.packQuestions.map(({ decision, question }) => {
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
                        <span className="block text-[13.5px] font-medium text-[var(--text)]">
                          {decision.title}
                        </span>
                        <span className="block text-[13px] leading-snug text-[var(--text-sec)]">
                          {question}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}

          {plan.visualDecision && (
            <label className="mt-3.5 flex cursor-pointer items-start gap-3 rounded-[9px] border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3.5 py-3">
              <input
                type="checkbox"
                checked={includeSketches}
                onChange={(e) => setIncludeSketches(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-start gap-1.5 text-[13.5px] leading-snug font-medium text-[var(--text)]">
                  <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-light)]" strokeWidth={1.75} />
                  <span>Include 3 layout sketches for &ldquo;{plan.visualDecision.title}&rdquo;</span>
                </span>
                <span className="mt-0.5 block text-xs text-[var(--text-soft)]">
                  Client marks traits to keep or avoid — never approves a whole sketch.
                </span>
              </span>
            </label>
          )}

          {/* TWO BIG, OBVIOUS SEND BUTTONS */}
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCreateLink}
              disabled={selectedQuestions.length === 0 && !willSendSketches}
              className="br-press br-btn-primary inline-flex items-center gap-2 rounded-[9px] bg-[var(--accent)] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a] disabled:opacity-45"
            >
              <Link2 className="h-4 w-4" strokeWidth={2} />
              Create &amp; Send Link
            </button>

            <button
              type="button"
              onClick={() =>
                copyToClipboard(builtMessage, "msg", "WhatsApp message copied")
              }
              disabled={selectedQuestions.length === 0 && !willSendSketches}
              className="br-press br-btn-subtle inline-flex items-center gap-2 rounded-[9px] border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2.5 text-[13.5px] font-medium text-[var(--text)] disabled:opacity-45"
            >
              {copiedKey === "msg" ? (
                <Check className="br-check-pop h-4 w-4 text-[var(--ok)]" strokeWidth={2.25} />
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

          {/* Newly created link revealed inline */}
          {lastRawUrl && (
            <div className="br-view-enter mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[var(--ok-border)] bg-[var(--ok-bg)] px-3.5 py-2.5">
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-[var(--text)]">
                {lastRawUrl}
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyToClipboard(lastRawUrl, "url", "Link copied")}
                  className="br-press br-btn-subtle inline-flex items-center gap-1 rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
                >
                  {copiedKey === "url" ? (
                    <Check className="br-check-pop h-3 w-3 text-[var(--ok)]" strokeWidth={2.25} />
                  ) : (
                    <Copy className="h-3 w-3" strokeWidth={1.75} />
                  )}
                  {copiedKey === "url" ? "Copied" : "Copy URL"}
                </button>
              </div>
            </div>
          )}

          {/* Active links list */}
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
                      <span className="font-medium" style={{ color: "var(--ok)" }}>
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
                      <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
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

          {/* Marked visual traits returned from client link */}
          {(derived.visualTraits.liked.length > 0 ||
            derived.visualTraits.disliked.length > 0) && (
            <div className="mt-4 grid gap-2.5 border-t border-[var(--border)] pt-4 sm:grid-cols-2">
              <div className="rounded-[8px] bg-[var(--ok-bg)] p-3">
                <p className="text-xs font-medium" style={{ color: "var(--ok)" }}>
                  Liked visual traits ({derived.visualTraits.liked.length})
                </p>
                <div className="mt-1.5 space-y-1 text-xs text-[var(--text-soft)]">
                  {derived.visualTraits.liked.map((t) => (
                    <div key={`${t.sketchId}:${t.traitId}`} className="flex justify-between gap-2">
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
              <div className="rounded-[8px] bg-[var(--danger-bg)] p-3">
                <p className="text-xs font-medium" style={{ color: "var(--danger)" }}>
                  Avoided traits ({derived.visualTraits.disliked.length})
                </p>
                <div className="mt-1.5 space-y-1 text-xs text-[var(--text-soft)]">
                  {derived.visualTraits.disliked.map((t) => (
                    <div key={`${t.sketchId}:${t.traitId}`} className="flex justify-between gap-2">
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
          )}
        </section>
      )}

      {/* STEP 2 — Paste reply or call notes */}
      <section className="br-no-print rounded-[12px] border border-[var(--border)] bg-[var(--bg-panel)] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[16px] font-semibold text-[var(--text)]">
            Step 2 · When they reply
          </h2>
          {sampleMatch?.suggestedFollowUp && (
            <button
              type="button"
              onClick={() => setReplyText(sampleMatch.suggestedFollowUp!)}
              className="br-press br-btn-ghost inline-flex items-center gap-1 rounded-[7px] px-2.5 py-1 text-xs font-medium text-[var(--accent-light)]"
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
              Fill sample reply
            </button>
          )}
        </div>

        <form onSubmit={handleMergeReply} className="mt-3">
          <div className="mb-2.5 flex items-center gap-4 text-[13px]">
            <label className="inline-flex cursor-pointer items-center gap-2 text-[var(--text-soft)]">
              <input
                type="radio"
                name="ask-reply-kind"
                checked={replyKind === "follow_up"}
                onChange={() => setReplyKind("follow_up")}
                className="accent-[var(--accent)]"
              />
              Client reply
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-[var(--text-soft)]">
              <input
                type="radio"
                name="ask-reply-kind"
                checked={replyKind === "call_notes"}
                onChange={() => setReplyKind("call_notes")}
                className="accent-[var(--accent)]"
              />
              Call notes
            </label>
          </div>

          <textarea
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            rows={3}
            placeholder="Paste their WhatsApp reply, email, or quick call summary…"
            className="w-full resize-none rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-well)] px-3.5 py-3 text-[14px] leading-relaxed text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent-ring)] focus:outline-none"
          />

          {replyWarnings.length > 0 && (
            <p role="alert" className="mt-2 flex items-center gap-1.5 text-xs" style={{ color: "var(--warn)" }}>
              <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} />
              {replyWarnings.join(" · ")} — remove before merging.
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[var(--text-dim)]">
              Earlier wording is kept — disagreements stay side by side.
            </span>
            <button
              type="submit"
              disabled={!replyText.trim()}
              className="br-press br-btn-subtle inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2 text-[13px] font-medium text-[var(--text)] disabled:opacity-40"
            >
              Merge reply
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </form>
      </section>

      {/* STEP 3 — Quick Call Sheet (auto-highlighted for conflicts / overflow) */}
      <section
        className="br-no-print rounded-[12px] border p-5 sm:p-6"
        style={{
          backgroundColor:
            plan.callConflicts.length > 0 ? "var(--danger-bg)" : "var(--bg-panel)",
          borderColor:
            plan.callConflicts.length > 0
              ? "var(--danger-border)"
              : "var(--border)",
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[var(--text)]">
              {plan.callConflicts.length > 0 ? (
                <AlertTriangle className="h-4 w-4" style={{ color: "var(--danger)" }} strokeWidth={2} />
              ) : (
                <Phone className="h-4 w-4 text-[var(--text-sec)]" strokeWidth={1.75} />
              )}
              Step 3 · Quick call sheet
            </h2>
            <p className="mt-1 text-[13px] text-[var(--text-sec)]">
              {plan.callConflicts.length > 0
                ? `${plan.callConflicts.length} ${plan.callConflicts.length === 1 ? "conflict" : "conflicts"} flagged — faster to settle on a short call.`
                : plan.overflowCallItems.length > 0
                  ? `${plan.overflowCallItems.length} lower-priority items left out of the 5-question message.`
                  : "Optional — use this only if anything stays unclear after their reply."}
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

        {/* Resolve conflicts directly inline */}
        {plan.callConflicts.length > 0 && (
          <div className="mt-4 space-y-2.5">
            {plan.callConflicts.map((c) => (
              <div
                key={c.id}
                className="rounded-[9px] bg-[var(--bg-well)]/90 p-3.5"
              >
                <p className="text-[13.5px] font-medium text-[var(--text)]">
                  {c.decisionTitle}
                </p>
                <p className="mt-0.5 text-[13px] text-[var(--text-sec)]">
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
                    onClick={() => onResolveConflict(c, "keep_a", noteMap[c.id])}
                    className="br-press br-btn-subtle rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
                  >
                    Keep A
                  </button>
                  <button
                    type="button"
                    onClick={() => onResolveConflict(c, "keep_b", noteMap[c.id])}
                    className="br-press br-btn-subtle rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
                  >
                    Keep B
                  </button>
                  <button
                    type="button"
                    onClick={() => onResolveConflict(c, "keep_tbc", noteMap[c.id])}
                    className="br-press br-btn-ghost rounded-[6px] px-2.5 py-1.5 text-xs text-[var(--text-sec)]"
                  >
                    Leave TBC
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Printable 1-page Call Sheet (shown on Preview or Print) */}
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
              Already settled ({confirmed.length})
            </h3>
            <ul className="mt-2 space-y-1 text-[13px] text-[var(--text-soft)]">
              {confirmed.length === 0 ? (
                <li className="text-[var(--text-dim)]">None yet.</li>
              ) : (
                confirmed.map((d) => (
                  <li key={d.id}>
                    <span className="font-medium text-[var(--text)]">{d.title}:</span>{" "}
                    {d.briefLine}
                  </li>
                ))
              )}
            </ul>
          </div>
          <div>
            <h3 className="text-[12.5px] font-semibold text-[var(--text)]">
              Conflicts to settle ({plan.callConflicts.length})
            </h3>
            <ul className="mt-2 space-y-1.5 text-[13px] text-[var(--text-soft)]">
              {plan.callConflicts.length === 0 ? (
                <li className="text-[var(--text-dim)]">None.</li>
              ) : (
                plan.callConflicts.map((c) => (
                  <li key={c.id}>
                    <span className="font-medium text-[var(--text)]">{c.decisionTitle}:</span>{" "}
                    &ldquo;{c.findingA.quote}&rdquo; vs &ldquo;{c.findingB.quote}&rdquo;
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>

        <div className="mt-5 border-t border-[var(--border)] pt-4">
          <h3 className="text-[12.5px] font-semibold text-[var(--text)]">
            Other open points ({otherOpenForCall.length})
          </h3>
          {otherOpenForCall.length === 0 ? (
            <p className="mt-2 text-[13px] text-[var(--text-dim)]">None.</p>
          ) : (
            <ol className="mt-2 space-y-1.5 text-[13px] text-[var(--text-soft)]">
              {otherOpenForCall.map((d, i) => (
                <li key={d.id}>
                  <span className="font-mono text-xs text-[var(--text-dim)]">{i + 1}.</span>{" "}
                  <span className="font-medium text-[var(--text)]">{d.title}</span> —{" "}
                  {formatDecisionQuestion(d, derived)}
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

      {/* Bottom BIG Navigation Strip */}
      <div className="br-no-print flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-5">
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
          onClick={onGoToBrief}
          className="br-press inline-flex items-center gap-2 rounded-[9px] bg-[#f5f5f4] px-5 py-2.5 text-[13.5px] font-semibold text-[#08080a] hover:bg-white"
        >
          Open Final Brief
          <ArrowRight className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>
    </div>
  );
}
