"use client";

import {
  AlertCircle,
  Check,
  Copy,
  Download,
  PenLine,
  Plus,
  Printer,
  ShieldCheck,
} from "lucide-react";
import React, { useState } from "react";
import { formatBriefMarkdown } from "@/lib/format";
import { DerivedProject, Project } from "@/lib/schema";
import { SourceBadge, StatusBadge } from "./StatusBadge";

export function BriefView({
  project,
  derived,
  onEditBriefLine,
  onToggleChecklist,
  onAddChecklistItem,
  onExportJson,
  onOpenAsk,
  onToast,
}: {
  project: Project;
  derived: DerivedProject;
  onEditBriefLine: (decisionId: string, text: string) => void;
  onToggleChecklist: (itemId: string, checked: boolean) => void;
  onAddChecklistItem: (label: string) => void;
  onExportJson: () => void;
  onOpenAsk: () => void;
  onToast: (msg: string) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftValue, setDraftValue] = useState("");
  const [newCheckItem, setNewCheckItem] = useState("");
  const [copied, setCopied] = useState(false);

  const confirmed = derived.decisions.filter((d) => d.status === "confirmed");
  const open = derived.decisions.filter(
    (d) => d.status === "unclear" || d.status === "missing"
  );

  async function handleCopyBrief() {
    const md = formatBriefMarkdown(project, derived);
    try {
      await navigator.clipboard.writeText(md);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    onToast("Brief copied");
    setTimeout(() => setCopied(false), 1800);
  }

  function handleSaveEdit(decisionId: string) {
    if (draftValue.trim()) {
      onEditBriefLine(decisionId, draftValue.trim());
      onToast("Saved as Edited by you");
    }
    setEditingId(null);
  }

  function handleAddCheck(e: React.FormEvent) {
    e.preventDefault();
    if (!newCheckItem.trim()) return;
    onAddChecklistItem(newCheckItem.trim());
    setNewCheckItem("");
  }

  return (
    <div className="mx-auto w-full max-w-[780px] space-y-5 px-4 py-6 sm:px-5">
      <div className="br-no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onExportJson}
            className="br-press br-btn-ghost inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-xs text-[var(--text-sec)]"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
            Export .json
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="br-press br-btn-ghost inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-xs text-[var(--text-sec)]"
          >
            <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
            Print
          </button>
        </div>

        <button
          type="button"
          onClick={handleCopyBrief}
          className="br-press br-btn-primary inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[#08080a]"
        >
          {copied ? (
            <>
              <Check className="br-check-pop h-3.5 w-3.5" strokeWidth={2.25} />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" strokeWidth={2} />
              Copy brief
            </>
          )}
        </button>
      </div>

      <article className="br-print-sheet rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-5">
          <h1 className="text-[21px] font-semibold tracking-[-0.025em] text-[var(--text)]">
            {project.title}
          </h1>
          <span
            className="inline-flex items-center gap-1.5 rounded-[7px] border px-2.5 py-1 text-xs font-medium"
            style={{
              color: derived.readyToQuote ? "var(--ok)" : "var(--warn)",
              backgroundColor: derived.readyToQuote
                ? "var(--ok-bg)"
                : "var(--warn-bg)",
              borderColor: derived.readyToQuote
                ? "var(--ok-border)"
                : "var(--warn-border)",
            }}
          >
            {derived.readyToQuote ? (
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
            ) : (
              <AlertCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
            {derived.readinessLabel}
          </span>
        </div>

        {/* Confirmed */}
        <section className="mt-6">
          <h3 className="text-[13.5px] font-semibold text-[var(--text)]">
            Confirmed
          </h3>
          {confirmed.length === 0 ? (
            <p className="mt-2 text-[13px] text-[var(--text-dim)]">
              None yet.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-[var(--border)] border-y border-[var(--border)]">
              {confirmed.map((d) => (
                <li key={d.id} className="py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13.5px] font-medium text-[var(--text)]">
                          {d.title}
                        </span>
                        {d.sourceBadge && <SourceBadge source={d.sourceBadge} />}
                      </div>

                      {editingId === d.id ? (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={draftValue}
                            onChange={(e) => setDraftValue(e.target.value)}
                            autoFocus
                            className="min-w-[180px] flex-1 rounded-[6px] border border-[var(--accent-ring)] bg-[var(--bg-well)] px-2.5 py-1.5 text-[13.5px] text-[var(--text)]"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveEdit(d.id)}
                            className="br-press br-btn-primary rounded-[6px] bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[#08080a]"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="br-press br-btn-ghost rounded-[6px] px-2 py-1.5 text-xs text-[var(--text-sec)]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <p className="mt-1 text-[14px] text-[var(--text-soft)]">
                          {d.briefLine}
                        </p>
                      )}

                      {d.originalQuote && d.briefLine !== d.originalQuote && (
                        <p className="mt-0.5 text-xs text-[var(--text-dim)]">
                          Quote: &ldquo;{d.originalQuote}&rdquo;
                        </p>
                      )}
                    </div>

                    {editingId !== d.id && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(d.id);
                          setDraftValue(d.briefLine);
                        }}
                        className="br-no-print br-press br-btn-ghost inline-flex shrink-0 items-center gap-1 rounded-[6px] px-2 py-1 text-xs text-[var(--text-dim)]"
                      >
                        <PenLine className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Edit
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* To be confirmed */}
        <section className="mt-7">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13.5px] font-semibold text-[var(--text)]">
              To be confirmed
            </h3>
            {open.length > 0 && (
              <button
                type="button"
                onClick={onOpenAsk}
                className="br-no-print text-xs font-medium text-[var(--accent-light)] hover:underline"
              >
                Ask client
              </button>
            )}
          </div>
          {open.length === 0 ? (
            <p className="mt-2 text-[13px] text-[var(--text-dim)]">
              All clear.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-[var(--border)] border-y border-[var(--border)]">
              {open.map((d) => (
                <li
                  key={d.id}
                  className="flex flex-wrap items-start justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13.5px] font-medium text-[var(--text-soft)]">
                        {d.title}
                      </span>
                      <StatusBadge
                        status={d.status}
                        hasConflict={Boolean(d.conflict && !d.conflict.resolved)}
                        compact
                      />
                    </div>
                    <p className="mt-0.5 text-[13px] text-[var(--text-dim)]">
                      {d.conflict && !d.conflict.resolved
                        ? `Conflict: "${d.conflict.findingA.quote}" vs "${d.conflict.findingB.quote}"`
                        : d.status === "unclear" && d.originalQuote
                          ? `Unclear: "${d.originalQuote}"`
                          : "To be confirmed"}
                    </p>
                  </div>
                  {editingId !== d.id ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(d.id);
                        setDraftValue("");
                      }}
                      className="br-no-print br-press br-btn-ghost inline-flex shrink-0 items-center gap-1 rounded-[6px] px-2 py-1 text-xs text-[var(--text-dim)]"
                    >
                      <PenLine className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Edit
                    </button>
                  ) : (
                    <div className="mt-1 flex w-full flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={draftValue}
                        onChange={(e) => setDraftValue(e.target.value)}
                        placeholder="Agreed detail"
                        autoFocus
                        className="min-w-[180px] flex-1 rounded-[6px] border border-[var(--accent-ring)] bg-[var(--bg-well)] px-2.5 py-1.5 text-[13px] text-[var(--text)]"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(d.id)}
                        className="br-press br-btn-primary rounded-[6px] bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[#08080a]"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="br-press br-btn-ghost rounded-[6px] px-2 py-1.5 text-xs text-[var(--text-sec)]"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Out of scope / Exclusions — ONLY explicitly ruled-out items */}
        <section className="mt-7">
          <h3 className="text-[13.5px] font-semibold text-[var(--text)]">
            Out of scope
          </h3>
          {derived.exclusions.length === 0 ? (
            <p className="mt-1.5 text-[13px] text-[var(--text-dim)]">
              Nothing ruled out. Unmentioned items stay To be confirmed.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-[var(--border)] border-y border-[var(--border)]">
              {derived.exclusions.map((ex, i) => (
                <li key={`${ex.decision}-${i}`} className="py-2.5 text-[13.5px]">
                  <span className="font-medium text-[var(--text)]">{ex.title}</span>
                  <span className="text-[var(--text-sec)]">
                    {" "}
                    — &ldquo;{ex.quote}&rdquo; (line {ex.line})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {(derived.visualTraits.liked.length > 0 ||
          derived.visualTraits.disliked.length > 0) && (
          <section className="mt-7">
            <h3 className="text-[13.5px] font-semibold text-[var(--text)]">
              Visual traits
            </h3>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <div className="rounded-[8px] bg-[var(--ok-bg)] p-3">
                <p className="text-xs font-medium" style={{ color: "var(--ok)" }}>
                  Keep
                </p>
                <p className="mt-1 text-[13px] text-[var(--text-soft)]">
                  {derived.visualTraits.liked.length > 0
                    ? derived.visualTraits.liked.map((t) => t.label).join(", ")
                    : "None marked."}
                </p>
              </div>
              <div className="rounded-[8px] bg-[var(--danger-bg)] p-3">
                <p className="text-xs font-medium" style={{ color: "var(--danger)" }}>
                  Avoid
                </p>
                <p className="mt-1 text-[13px] text-[var(--text-soft)]">
                  {derived.visualTraits.disliked.length > 0
                    ? derived.visualTraits.disliked.map((t) => t.label).join(", ")
                    : "None marked."}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Deliverables checklist */}
        <section className="mt-7">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13.5px] font-semibold text-[var(--text)]">
              Checklist
            </h3>
            <span className="font-mono text-[11px] tabular-nums text-[var(--text-dim)]">
              {derived.checklist.filter((c) => c.checked).length}/{derived.checklist.length}
            </span>
          </div>
          <ul className="mt-2 divide-y divide-[var(--border)] border-y border-[var(--border)]">
            {derived.checklist.map((item) => (
              <li key={item.id} className="flex items-start gap-3 py-2.5">
                <input
                  type="checkbox"
                  id={`chk-${item.id}`}
                  checked={item.checked}
                  onChange={(e) => onToggleChecklist(item.id, e.target.checked)}
                  className="mt-1 h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
                />
                <label
                  htmlFor={`chk-${item.id}`}
                  className={`min-w-0 flex-1 cursor-pointer text-[13.5px] leading-snug ${
                    item.checked
                      ? "line-through text-[var(--text-dim)]"
                      : "text-[var(--text-soft)]"
                  }`}
                >
                  {item.label}
                </label>
              </li>
            ))}
          </ul>

          <form
            onSubmit={handleAddCheck}
            className="br-no-print mt-3 flex items-center gap-2"
          >
            <input
              type="text"
              value={newCheckItem}
              onChange={(e) => setNewCheckItem(e.target.value)}
              placeholder="Add item…"
              className="min-w-0 flex-1 rounded-[7px] border border-[var(--border)] bg-[var(--bg-well)] px-3 py-1.5 text-[13px] text-[var(--text)] placeholder:text-[var(--text-dim)]"
            />
            <button
              type="submit"
              className="br-press br-btn-subtle inline-flex items-center gap-1 rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-soft)]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              Add
            </button>
          </form>
        </section>
      </article>
    </div>
  );
}
