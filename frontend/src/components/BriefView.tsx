"use client";

import {
  Check,
  Copy,
  Download,
  PenLine,
  Plus,
  Printer,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";
import React, { useState } from "react";
import { formatBriefMarkdown } from "@/lib/format";
import { DerivedProject, Project } from "@/lib/schema";
import { QuestionsPanel } from "./QuestionsPanel";
import { SourceBadge, StatusBadge } from "./StatusBadge";

export function BriefView({
  project,
  derived,
  onEditBriefLine,
  onToggleChecklist,
  onAddChecklistItem,
  onExportJson,
  onOpenClientLink,
  onToast,
}: {
  project: Project;
  derived: DerivedProject;
  onEditBriefLine: (decisionId: string, text: string) => void;
  onToggleChecklist: (itemId: string, checked: boolean) => void;
  onAddChecklistItem: (label: string) => void;
  onExportJson: () => void;
  onOpenClientLink: () => void;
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
    onToast("Full brief copied as Markdown");
    setTimeout(() => setCopied(false), 1800);
  }

  function handleSaveEdit(decisionId: string) {
    if (draftValue.trim()) {
      onEditBriefLine(decisionId, draftValue.trim());
      onToast("Updated — marked Edited by you");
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
    <div className="br-view-enter mx-auto w-full max-w-[820px] space-y-6 px-5 py-7">
      {/* Top action strip */}
      <div className="br-no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--text)]">
            Draft brief & checklist
          </h2>
          <p className="text-[13px] text-[var(--text-sec)]">
            Built live from the same record as Review. Editing any line marks it Edited by you and keeps the original quote.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onExportJson}
            className="br-press br-btn-subtle inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text-soft)]"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
            Export .json
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="br-press br-btn-subtle inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text-soft)]"
          >
            <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
            Print
          </button>
          <button
            type="button"
            onClick={handleCopyBrief}
            className="br-press br-btn-primary inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[#08080a]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" strokeWidth={2.25} />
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
      </div>

      {/* The editable brief document sheet */}
      <article className="br-print-sheet rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-5">
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.025em] text-[var(--text)]">
              {project.title}
            </h1>
            <p className="mt-1 text-xs text-[var(--text-dim)]">
              Draft brief — unmentioned items stay &ldquo;To be confirmed&rdquo;.
            </p>
          </div>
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
          <h3 className="text-[14px] font-semibold text-[var(--text)]">
            Confirmed scope
          </h3>
          {confirmed.length === 0 ? (
            <p className="mt-2 text-[13.5px] text-[var(--text-dim)]">
              Nothing is confirmed yet. Confirm phrases in Review or share the client link.
            </p>
          ) : (
            <ul className="mt-2.5 divide-y divide-[var(--border)] border-y border-[var(--border)]">
              {confirmed.map((d) => (
                <li key={d.id} className="py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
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
                            className="min-w-[200px] flex-1 rounded-[6px] border border-[var(--accent-ring)] bg-[var(--bg-well)] px-2.5 py-1.5 text-[13.5px] text-[var(--text)]"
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
                            className="br-press br-btn-ghost rounded-[6px] px-2.5 py-1.5 text-xs text-[var(--text-sec)]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <p className="mt-1 text-[14px] text-[var(--text-soft)]">
                          {d.briefLine}
                        </p>
                      )}

                      {d.originalQuote && (
                        <p className="mt-1 text-xs text-[var(--text-dim)]">
                          Original quote: &ldquo;{d.originalQuote}&rdquo;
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
                        className="br-no-print br-press br-btn-ghost inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-xs text-[var(--text-dim)]"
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
          <h3 className="text-[14px] font-semibold text-[var(--text)]">
            To be confirmed
          </h3>
          {open.length === 0 ? (
            <p className="mt-2 text-[13.5px] text-[var(--text-dim)]">
              No open decisions left.
            </p>
          ) : (
            <ul className="mt-2.5 divide-y divide-[var(--border)] border-y border-[var(--border)]">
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
                        ? `To be confirmed — conflict: "${d.conflict.findingA.quote}" vs "${d.conflict.findingB.quote}"`
                        : d.status === "unclear" && d.originalQuote
                          ? `To be confirmed — unclear wording: "${d.originalQuote}"`
                          : "To be confirmed — not mentioned in request"}
                    </p>
                  </div>
                  {editingId !== d.id ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(d.id);
                        setDraftValue("");
                      }}
                      className="br-no-print br-press br-btn-ghost inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-xs text-[var(--text-dim)]"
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
                        placeholder="Add agreed detail"
                        autoFocus
                        className="min-w-[200px] flex-1 rounded-[6px] border border-[var(--accent-ring)] bg-[var(--bg-well)] px-2.5 py-1.5 text-[13px] text-[var(--text)]"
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
                        className="br-press br-btn-ghost rounded-[6px] px-2.5 py-1.5 text-xs text-[var(--text-sec)]"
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

        {/* Out of Scope / Exclusions — STRICTLY only what the client ruled out */}
        <section className="mt-7">
          <h3 className="text-[14px] font-semibold text-[var(--text)]">
            Out of scope / Exclusions
          </h3>
          <p className="mt-0.5 text-xs text-[var(--text-dim)]">
            Lists only items explicitly ruled out by the client, with their words beside them. Unmentioned items stay To be confirmed.
          </p>
          {derived.exclusions.length === 0 ? (
            <p className="mt-2.5 rounded-[8px] border border-dashed border-[var(--border-strong)] px-3.5 py-3 text-[13px] text-[var(--text-dim)]">
              Nothing ruled out yet.
            </p>
          ) : (
            <ul className="mt-2.5 divide-y divide-[var(--border)] border-y border-[var(--border)]">
              {derived.exclusions.map((ex, i) => (
                <li key={`${ex.decision}-${i}`} className="py-2.5 text-[13.5px]">
                  <span className="font-medium text-[var(--text)]">{ex.title}</span>
                  <span className="text-[var(--text-sec)]">
                    {" "}
                    — excluded based on &ldquo;{ex.quote}&rdquo; ({ex.messageLabel}, line{" "}
                    {ex.line})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Marked visual traits (only when client/freelancer marked traits) */}
        {(derived.visualTraits.liked.length > 0 ||
          derived.visualTraits.disliked.length > 0) && (
          <section className="mt-7">
            <h3 className="text-[14px] font-semibold text-[var(--text)]">
              Visual traits marked
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-dim)]">
              Only individually marked traits are listed — never whole-sketch approval.
            </p>
            <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-[8px] border border-[var(--ok-border)] bg-[var(--ok-bg)] p-3">
                <p className="text-xs font-medium" style={{ color: "var(--ok)" }}>
                  Keep / like
                </p>
                {derived.visualTraits.liked.length === 0 ? (
                  <p className="mt-1 text-xs text-[var(--text-dim)]">None marked.</p>
                ) : (
                  <ul className="mt-1.5 space-y-1 text-[13px] text-[var(--text-soft)]">
                    {derived.visualTraits.liked.map((t) => (
                      <li key={`${t.sketchId}:${t.traitId}`}>
                        {t.label}{" "}
                        <span className="text-xs text-[var(--text-dim)]">
                          ({t.sketchName})
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-[8px] border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3">
                <p className="text-xs font-medium" style={{ color: "var(--danger)" }}>
                  Avoid
                </p>
                {derived.visualTraits.disliked.length === 0 ? (
                  <p className="mt-1 text-xs text-[var(--text-dim)]">None marked.</p>
                ) : (
                  <ul className="mt-1.5 space-y-1 text-[13px] text-[var(--text-soft)]">
                    {derived.visualTraits.disliked.map((t) => (
                      <li key={`${t.sketchId}:${t.traitId}`}>
                        {t.label}{" "}
                        <span className="text-xs text-[var(--text-dim)]">
                          ({t.sketchName})
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Deliverables checklist */}
        <section className="mt-7">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[14px] font-semibold text-[var(--text)]">
              Deliverables checklist
            </h3>
            <span className="font-mono text-[11px] tabular-nums text-[var(--text-dim)]">
              {derived.checklist.filter((c) => c.checked).length}/{derived.checklist.length} done
            </span>
          </div>
          <ul className="mt-2.5 divide-y divide-[var(--border)] border-y border-[var(--border)]">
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
                  <span className="ml-2 text-[11px] text-[var(--text-dim)]">
                    {item.sourceNote}
                  </span>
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
              placeholder="Add checklist item (e.g., Mobile speed check)"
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

      <div className="br-no-print">
        <QuestionsPanel
          derived={derived}
          onCopySuccess={onToast}
          onOpenClientLink={onOpenClientLink}
        />
      </div>
    </div>
  );
}
