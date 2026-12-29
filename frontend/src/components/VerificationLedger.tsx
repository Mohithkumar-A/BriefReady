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
  Priority,
} from "@/lib/schema";
import { PriorityTag, SourceBadge, StatusBadge } from "./StatusBadge";

type FilterKey = "all" | "confirmed" | "unclear" | "missing" | "ruled_out" | "conflicts";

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

  const filterOptions: Array<{ key: FilterKey; label: string; count: number }> = [
    { key: "all", label: "All", count: derived.decisions.length },
    { key: "confirmed", label: "Confirmed", count: derived.counts.confirmed },
    { key: "unclear", label: "Unclear", count: derived.counts.unclear },
    { key: "missing", label: "Missing", count: derived.counts.missing },
    { key: "ruled_out", label: "Ruled out", count: derived.counts.ruledOut },
  ];

  if (derived.counts.conflicts > 0) {
    filterOptions.push({
      key: "conflicts",
      label: "Conflicts",
      count: derived.counts.conflicts,
    });
  }

  const visibleDecisions = derived.decisions.filter((d) => {
    if (filter === "all") return true;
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
      {/* Open conflict resolver — latest message NEVER wins automatically */}
      {derived.openConflicts.length > 0 && (
        <section
          aria-label="Conflicts requiring your decision"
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
                ? "1 conflict needs your call"
                : `${derived.openConflicts.length} conflicts need your call`}
            </h3>
          </div>
          <p className="mt-1 text-xs text-[var(--text-soft)]">
            Two statements disagree. BriefReady never lets the newer message win silently — both stay visible until you decide.
          </p>

          <div className="mt-3 space-y-3">
            {derived.openConflicts.map((conflict) => (
              <div
                key={conflict.id}
                className="rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-well)] p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-[var(--text)]">
                    {conflict.decisionTitle}
                  </span>
                  <span className="text-[11px] text-[var(--text-dim)]">
                    {conflict.kind === "numeric" ? "Value conflict" : "Timing conflict"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[var(--text-sec)]">
                  {conflict.summary}
                </p>

                <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() =>
                      onJumpToFinding(conflict.findingA.decision, conflict.findingA.id)
                    }
                    className="br-press rounded-[7px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left text-[12.5px] text-[var(--text-soft)] hover:border-[var(--border-strong)]"
                  >
                    <span className="block text-[11px] text-[var(--text-dim)]">
                      Option A · Line {conflict.findingA.line}
                    </span>
                    &ldquo;{conflict.findingA.quote}&rdquo;
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onJumpToFinding(conflict.findingB.decision, conflict.findingB.id)
                    }
                    className="br-press rounded-[7px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left text-[12.5px] text-[var(--text-soft)] hover:border-[var(--border-strong)]"
                  >
                    <span className="block text-[11px] text-[var(--text-dim)]">
                      Option B · Line {conflict.findingB.line}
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
                    placeholder="Optional note (e.g., confirmed on call)"
                    className="w-full min-w-0 rounded-[7px] border border-[var(--border)] bg-[var(--bg-rail)] px-2.5 py-1.5 text-xs text-[var(--text)] placeholder:text-[var(--text-dim)] sm:w-auto sm:flex-1"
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
                    className="br-press br-btn-ghost rounded-[7px] px-2.5 py-1.5 text-xs text-[var(--text-sec)]"
                  >
                    Leave TBC
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filter bar — single crisp row, counts reconciled live from derive() */}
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
          className="br-press br-btn-subtle inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-soft)]"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
          Add decision
        </button>
      </div>

      {showCustomForm && (
        <form
          onSubmit={handleCustomSubmit}
          className="rounded-[10px] border border-[var(--border-strong)] bg-[var(--surface)] p-4"
        >
          <h4 className="text-[13px] font-medium text-[var(--text)]">
            Add a custom decision
          </h4>
          <p className="mt-0.5 text-xs text-[var(--text-dim)]">
            Use this when a project needs a decision outside the standard twelve.
          </p>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-[1fr_130px]">
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="Decision name (e.g., Data migration)"
              className="rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-well)] px-3 py-2 text-[13px] text-[var(--text)] placeholder:text-[var(--text-dim)]"
            />
            <select
              value={customPriority}
              onChange={(e) => setCustomPriority(e.target.value as Priority)}
              className="rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-well)] px-2.5 py-2 text-[13px] text-[var(--text)]"
            >
              <option value="high">High priority</option>
              <option value="medium">Medium priority</option>
              <option value="low">Low priority</option>
            </select>
          </div>
          <input
            type="text"
            value={customQuestion}
            onChange={(e) => setCustomQuestion(e.target.value)}
            placeholder="Question to ask the client if missing"
            className="mt-2.5 w-full rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-well)] px-3 py-2 text-[13px] text-[var(--text)] placeholder:text-[var(--text-dim)]"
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
              Save decision
            </button>
          </div>
        </form>
      )}

      {/* Structured ledger rows — clean hairlines, zero nested card soup */}
      <div className="divide-y divide-[var(--border)] rounded-[12px] border border-[var(--border)] bg-[var(--bg-panel)]">
        {visibleDecisions.length === 0 && (
          <div className="p-8 text-center text-sm text-[var(--text-dim)]">
            No decisions match this filter. Switch back to &ldquo;All&rdquo; to review every item.
          </div>
        )}

        {visibleDecisions.map((d) => {
          const isSelected = activeDecisionId === d.id;
          const hasOpenConflict = Boolean(d.conflict && !d.conflict.resolved);
          return (
            <div
              key={d.id}
              data-decision-id={d.id}
              onClick={() => onSelectDecision(d.id)}
              className={`group p-4 transition-colors duration-150 ${isSelected ? "bg-[#1a1a1f]" : ""}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-[14.5px] font-medium text-[var(--text)]">
                      {d.title}
                    </h4>
                    <StatusBadge status={d.status} hasConflict={hasOpenConflict} />
                    {d.sourceBadge && <SourceBadge source={d.sourceBadge} />}
                    {d.isFollowUp && d.triggeredBy && (
                      <span className="text-[11px] text-[var(--accent-light)]">
                        Added by &ldquo;{d.triggeredBy}&rdquo;
                      </span>
                    )}
                    {d.isCustom && (
                      <span className="text-[11px] text-[var(--text-dim)]">
                        Custom
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-dim)]">
                    <PriorityTag priority={d.priority} />
                    <span>{d.reasonSummary}</span>
                  </div>
                </div>

                {/* Inline decision controls */}
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      startInlineConfirm(d);
                    }}
                    title="Confirm or set value"
                    className="br-press br-btn-ghost inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-xs text-[var(--text-sec)]"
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
                      className="br-press br-btn-ghost rounded-[6px] p-1.5 text-[var(--text-dim)]"
                      aria-label={`Mark ${d.title} unclear`}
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
                          d.originalQuote ?? `Ruled out: ${d.title}`,
                          "Marked ruled out by you."
                        );
                      }}
                      title="Mark ruled out"
                      className="br-press br-btn-ghost rounded-[6px] p-1.5 text-[var(--text-dim)]"
                      aria-label={`Mark ${d.title} ruled out`}
                    >
                      <Ban className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  )}
                </div>
              </div>

              {/* Evidence quotes (clickable -> highlights left pane!) */}
              {d.activeFindings.length > 0 && (
                <div className="mt-2.5 flex flex-col gap-1.5">
                  {d.activeFindings.map((ef) => (
                    <div
                      key={ef.finding.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[7px] border border-[var(--border)] bg-[var(--bg-well)] px-3 py-2"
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
                        <span className="truncate font-normal">
                          &ldquo;{ef.finding.quote}&rdquo;
                        </span>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--text-dim)]">
                          L{ef.finding.line}
                        </span>
                        {ef.finding.labelSanitized && (
                          <span className="shrink-0 text-[11px] text-[var(--warn)]">
                            Label guard used quote
                          </span>
                        )}
                      </button>
                      <div className="flex shrink-0 items-center gap-2">
                        {ef.outcome === "ruled_out" && (
                          <span className="rounded-[4px] border border-[var(--muted-status-border)] bg-[var(--muted-status-bg)] px-1.5 py-0.5 text-[10.5px] text-[var(--muted-status)]">
                            Ruled out
                          </span>
                        )}
                        <span className="text-[11px] text-[var(--text-dim)]">
                          Rule {ef.firedRule}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveFinding(ef.finding.id);
                          }}
                          aria-label={`Remove quote "${ef.finding.quote}"`}
                          title="Remove this phrase"
                          className="br-press br-btn-ghost rounded-[5px] p-1 text-[var(--text-dim)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Missing state shows prepared question */}
              {d.status === "missing" && d.activeFindings.length === 0 && (
                <p className="mt-2 text-[13px] text-[var(--text-sec)]">
                  Ask: {d.preparedQuestion}
                </p>
              )}

              {/* Inline confirm box */}
              {confirmingId === d.id && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="mt-3 flex flex-wrap items-center gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-well)] p-2.5"
                >
                  <input
                    type="text"
                    value={manualValue}
                    onChange={(e) => setManualValue(e.target.value)}
                    placeholder="What is confirmed?"
                    autoFocus
                    className="min-w-[180px] flex-1 rounded-[6px] border border-[var(--border)] bg-[var(--bg-rail)] px-2.5 py-1.5 text-[13px] text-[var(--text)] placeholder:text-[var(--text-dim)]"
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
                    Save as yours
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingId(null)}
                    className="br-press br-btn-ghost rounded-[6px] px-2.5 py-1.5 text-xs text-[var(--text-sec)]"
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
