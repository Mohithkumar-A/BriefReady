"use client";

import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  CornerDownLeft,
  HelpCircle,
  Plus,
  Trash2,
} from "lucide-react";
import React, { useState } from "react";
import {
  ConflictRecord,
  DecisionView,
  DerivedProject,
  EvaluatedFinding,
  Priority,
} from "@/lib/schema";
import { SourceBadge, StatusBadge } from "./StatusBadge";

type FilterKey = "all" | "open" | "confirmed" | "ruled_out" | "conflicts";

/** Translate internal rule details into plain, scannable words for first-time users. */
function shortReason(d: DecisionView): string {
  if (d.conflict && !d.conflict.resolved) return d.conflict.summary;
  if (d.status === "missing") return d.preparedQuestion;
  const first = d.activeFindings[0];
  if (!first) return d.reasonSummary;
  if (first.firedRule === 2) {
    return first.outcome === "ruled_out" ? "Explicitly ruled out" : "Negative wording — double-check";
  }
  if (first.firedRule === 3) return "Tentative or comparison wording";
  if (first.firedRule === 4) {
    return first.finding.origin === "manual"
      ? "Marked unclear"
      : "Vague wording — needs specifics";
  }
  return d.priority === "high" ? "High priority" : d.priority === "medium" ? "Medium priority" : "Low priority";
}

function shortRuleTag(ef: EvaluatedFinding): string {
  if (ef.firedRule === 2) return ef.outcome === "ruled_out" ? "Ruled out" : "Check negation";
  if (ef.firedRule === 3) return "Tentative";
  if (ef.firedRule === 4) return "Vague";
  if (ef.firedRule === 5) return "Conflict";
  return "";
}

export function VerificationLedger({
  derived,
  activeDecisionId,
  onSelectDecision,
  onJumpToFinding,
  onSetStatus,
  onRemoveFinding,
  onResolveConflict,
  onAddCustomDecision,
}: {
  derived: DerivedProject;
  activeDecisionId: string | null;
  onSelectDecision: (decisionId: string) => void;
  onJumpToFinding: (decisionId: string, findingId: string) => void;
  onSetStatus: (
    decisionId: string,
    status: "confirmed" | "unclear" | "ruled_out",
    value?: string,
    note?: string
  ) => void;
  onRemoveFinding: (findingId: string) => void;
  onResolveConflict: (
    conflict: ConflictRecord,
    resolution: "keep_a" | "keep_b" | "keep_tbc",
    note?: string
  ) => void;
  onAddCustomDecision: (title: string, priority: Priority, question: string) => void;
}) {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [customPriority, setCustomPriority] = useState<Priority>("medium");
  const [customQuestion, setCustomQuestion] = useState("");
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [manualValue, setManualValue] = useState("");
  const [conflictNote, setConflictNote] = useState<Record<string, string>>({});

  const openCount = derived.counts.unclear + derived.counts.missing;
  const filterOptions: Array<{ key: FilterKey; label: string; count: number }> = [
    { key: "all", label: "All", count: derived.decisions.length },
    { key: "open", label: "Needs answer", count: openCount },
    { key: "confirmed", label: "Confirmed", count: derived.counts.confirmed },
  ];
  if (derived.counts.ruledOut > 0) {
    filterOptions.push({ key: "ruled_out", label: "Ruled out", count: derived.counts.ruledOut });
  }
  if (derived.counts.conflicts > 0) {
    filterOptions.push({ key: "conflicts", label: "Conflicts", count: derived.counts.conflicts });
  }

  const visibleDecisions = derived.decisions.filter((d) => {
    if (filter === "all") return true;
    if (filter === "open") return d.status === "unclear" || d.status === "missing";
    if (filter === "conflicts") return Boolean(d.conflict && !d.conflict.resolved);
    return d.status === filter;
  });

  function handleCustomSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!customTitle.trim() || !customQuestion.trim()) return;
    onAddCustomDecision(customTitle.trim(), customPriority, customQuestion.trim());
    setCustomTitle("");
    setCustomQuestion("");
    setShowCustomForm(false);
  }

  function startInlineConfirm(d: DecisionView) {
    setConfirmingId(d.id);
    setManualValue(
      d.briefLine !== "To be confirmed" &&
        d.briefLine !== "To be confirmed (conflict open)"
        ? d.briefLine
        : d.originalQuote ?? ""
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* Open conflicts — flattened surface, zero triple-nested borders */}
      {derived.openConflicts.length > 0 && (
        <section
          aria-label="Conflicts"
          className="rounded-[12px] border p-4"
          style={{
            backgroundColor: "var(--danger-bg)",
            borderColor: "var(--danger-border)",
          }}
        >
          <div className="flex items-center gap-2">
            <AlertTriangle
              className="h-4 w-4 shrink-0"
              style={{ color: "var(--danger)" }}
              strokeWidth={1.75}
            />
            <h3 className="text-[14px] font-medium text-[var(--text)]">
              {derived.openConflicts.length === 1
                ? "Pick which statement counts"
                : `${derived.openConflicts.length} statements conflict — pick which counts`}
            </h3>
          </div>

          <div className="mt-3 divide-y divide-white/[0.08]">
            {derived.openConflicts.map((conflict) => (
              <div key={conflict.id} className="py-3 first:pt-0 last:pb-0">
                <p className="text-[13px] font-medium text-[var(--text)]">
                  {conflict.decisionTitle}
                </p>

                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() =>
                      onJumpToFinding(conflict.findingA.decision, conflict.findingA.id)
                    }
                    className="br-press rounded-[8px] bg-[var(--bg-well)]/90 px-3 py-2 text-left text-[13px] text-[var(--text-soft)] hover:bg-[var(--bg-well)]"
                  >
                    <span className="block text-[11px] text-[var(--text-dim)]">
                      A · Line {conflict.findingA.line}
                    </span>
                    &ldquo;{conflict.findingA.quote}&rdquo;
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onJumpToFinding(conflict.findingB.decision, conflict.findingB.id)
                    }
                    className="br-press rounded-[8px] bg-[var(--bg-well)]/90 px-3 py-2 text-left text-[13px] text-[var(--text-soft)] hover:bg-[var(--bg-well)]"
                  >
                    <span className="block text-[11px] text-[var(--text-dim)]">
                      B · Line {conflict.findingB.line}
                    </span>
                    &ldquo;{conflict.findingB.quote}&rdquo;
                  </button>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={conflictNote[conflict.id] ?? ""}
                    onChange={(e) =>
                      setConflictNote((prev) => ({
                        ...prev,
                        [conflict.id]: e.target.value,
                      }))
                    }
                    placeholder="Optional note"
                    className="w-full min-w-0 rounded-[7px] bg-[var(--bg-well)]/80 px-2.5 py-1.5 text-xs text-[var(--text)] placeholder:text-[var(--text-dim)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-ring)] sm:w-auto sm:flex-1"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onResolveConflict(conflict, "keep_a", conflictNote[conflict.id])
                    }
                    className="br-press br-btn-subtle rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text)]"
                  >
                    Keep A
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onResolveConflict(conflict, "keep_b", conflictNote[conflict.id])
                    }
                    className="br-press br-btn-subtle rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text)]"
                  >
                    Keep B
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onResolveConflict(conflict, "keep_tbc", conflictNote[conflict.id])
                    }
                    className="br-press br-btn-ghost rounded-[7px] px-2 py-1.5 text-xs text-[var(--text-sec)]"
                  >
                    Leave TBC
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filter row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Filter decisions"
          className="flex flex-wrap items-center gap-1 rounded-[9px] border border-[var(--border)] bg-[var(--bg-rail)] p-1"
        >
          {filterOptions.map((opt) => {
            const active = filter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(opt.key)}
                className="br-press inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-xs font-medium"
                style={{
                  backgroundColor: active ? "var(--surface)" : "transparent",
                  color: active ? "var(--text)" : "var(--text-sec)",
                  boxShadow: active ? "inset 0 0 0 1px var(--border-strong)" : "none",
                }}
              >
                <span>{opt.label}</span>
                <span className="font-mono text-[11px] tabular-nums text-[var(--text-dim)]">
                  {opt.count}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowCustomForm((v) => !v)}
          className="br-press br-btn-ghost inline-flex items-center gap-1 rounded-[7px] px-2.5 py-1.5 text-xs font-medium text-[var(--text-sec)]"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
          Add item
        </button>
      </div>

      {showCustomForm && (
        <form
          onSubmit={handleCustomSubmit}
          className="rounded-[10px] border border-[var(--border-strong)] bg-[var(--surface)] p-4"
        >
          <div className="grid gap-2.5 sm:grid-cols-[1fr_130px]">
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="Decision name (e.g., Data migration)"
              className="rounded-[7px] border border-[var(--border)] bg-[var(--bg-well)] px-3 py-2 text-[13px] text-[var(--text)] placeholder:text-[var(--text-dim)]"
            />
            <select
              value={customPriority}
              onChange={(e) => setCustomPriority(e.target.value as Priority)}
              className="rounded-[7px] border border-[var(--border)] bg-[var(--bg-well)] px-2.5 py-2 text-[13px] text-[var(--text)]"
            >
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <input
            type="text"
            value={customQuestion}
            onChange={(e) => setCustomQuestion(e.target.value)}
            placeholder="Question to ask if missing"
            className="mt-2.5 w-full rounded-[7px] border border-[var(--border)] bg-[var(--bg-well)] px-3 py-2 text-[13px] text-[var(--text)] placeholder:text-[var(--text-dim)]"
          />
          <div className="mt-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCustomForm(false)}
              className="br-press br-btn-ghost rounded-[7px] px-3 py-1.5 text-xs text-[var(--text-sec)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="br-press br-btn-primary rounded-[7px] bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[#08080a]"
            >
              Add
            </button>
          </div>
        </form>
      )}

      {/* Calm, flat hairline ledger — zero nested card borders */}
      <div className="divide-y divide-[var(--border)] rounded-[12px] border border-[var(--border)] bg-[var(--bg-panel)]">
        {visibleDecisions.length === 0 && (
          <div className="p-8 text-center text-sm text-[var(--text-dim)]">
            Nothing here.
          </div>
        )}

        {visibleDecisions.map((d) => {
          const isSelected = activeDecisionId === d.id;
          const hasOpenConflict = Boolean(d.conflict && !d.conflict.resolved);
          const showSource =
            d.sourceBadge && d.sourceBadge !== "Quoted from the request";

          return (
            <div
              key={d.id}
              data-decision-id={d.id}
              onClick={() => onSelectDecision(d.id)}
              className={`px-4 py-3.5 transition-colors duration-150 ${isSelected ? "bg-[#19191d]" : ""}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <h4 className="text-[14px] font-medium text-[var(--text)]">
                    {d.title}
                  </h4>
                  <StatusBadge status={d.status} hasConflict={hasOpenConflict} compact />
                  {showSource && d.sourceBadge && <SourceBadge source={d.sourceBadge} />}
                  {d.priority === "high" && d.status !== "confirmed" && d.status !== "ruled_out" && (
                    <span className="text-[11px] font-medium text-[var(--accent-light)]">
                      High
                    </span>
                  )}
                </div>

                {/* Quiet inline controls */}
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      startInlineConfirm(d);
                    }}
                    title="Confirm or edit value"
                    className="br-press br-btn-ghost inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-xs text-[var(--text-dim)]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span className="hidden sm:inline">Confirm</span>
                  </button>
                  {d.status !== "unclear" && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSetStatus(d.id, "unclear", undefined, "Marked unclear by you.");
                      }}
                      title="Mark unclear"
                      aria-label={`Mark ${d.title} unclear`}
                      className="br-press br-btn-ghost rounded-[6px] p-1.5 text-[var(--text-dim)]"
                    >
                      <HelpCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  )}
                  {d.status !== "ruled_out" && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSetStatus(
                          d.id,
                          "ruled_out",
                          d.originalQuote ?? d.title,
                          "Marked ruled out by you."
                        );
                      }}
                      title="Rule out (adds to Exclusions)"
                      aria-label={`Rule out ${d.title}`}
                      className="br-press br-btn-ghost rounded-[6px] p-1.5 text-[var(--text-dim)]"
                    >
                      <Ban className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  )}
                </div>
              </div>

              {/* Single plain-English line below header */}
              {d.activeFindings.length === 0 ? (
                <p className="mt-1 text-[13px] text-[var(--text-sec)]">
                  {shortReason(d)}
                </p>
              ) : (
                <div className="mt-2 space-y-1">
                  {d.activeFindings.map((ef) => {
                    const tag = shortRuleTag(ef);
                    return (
                      <div
                        key={ef.finding.id}
                        title={ef.ruleReason}
                        className="flex items-center justify-between gap-2 rounded-[6px] bg-[var(--bg-well)]/80 px-2.5 py-1.5"
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onJumpToFinding(d.id, ef.finding.id);
                          }}
                          className="flex min-w-0 flex-1 items-baseline gap-2 text-left text-[13px] text-[var(--text-soft)] hover:text-[var(--text)]"
                        >
                          <CornerDownLeft
                            className="h-3 w-3 shrink-0 text-[var(--text-dim)]"
                            strokeWidth={1.75}
                          />
                          <span className="truncate">
                            &ldquo;{ef.finding.quote}&rdquo;
                          </span>
                          <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-[var(--text-dim)]">
                            L{ef.finding.line}
                          </span>
                          {tag && (
                            <span className="shrink-0 text-[11px] text-[var(--text-dim)]">
                              · {tag}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveFinding(ef.finding.id);
                          }}
                          aria-label={`Remove "${ef.finding.quote}"`}
                          title="Remove phrase"
                          className="br-press br-btn-ghost shrink-0 rounded-[4px] p-1 text-[var(--text-dim)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Inline confirm editor */}
              {confirmingId === d.id && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="mt-2.5 flex flex-wrap items-center gap-2 rounded-[8px] bg-[var(--bg-well)] p-2"
                >
                  <input
                    type="text"
                    value={manualValue}
                    onChange={(e) => setManualValue(e.target.value)}
                    placeholder="Confirmed value"
                    autoFocus
                    className="min-w-[160px] flex-1 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-rail)] px-2.5 py-1.5 text-[13px] text-[var(--text)]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (manualValue.trim()) {
                        onSetStatus(d.id, "confirmed", manualValue.trim());
                      }
                      setConfirmingId(null);
                    }}
                    className="br-press br-btn-primary inline-flex items-center gap-1 rounded-[6px] bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[#08080a]"
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={2} />
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingId(null)}
                    className="br-press br-btn-ghost rounded-[6px] px-2 py-1.5 text-xs text-[var(--text-sec)]"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
