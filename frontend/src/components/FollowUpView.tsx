"use client";

import {
  AlertTriangle,
  ArrowRight,
  Printer,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import React, { useMemo, useState } from "react";
import { detectSensitiveData } from "@/lib/rules";
import { SAMPLE_REQUESTS } from "@/lib/samples";
import { ConflictRecord, DerivedProject, Project } from "@/lib/schema";
import { StatusBadge } from "./StatusBadge";

export function FollowUpView({
  project,
  derived,
  onAddFollowUp,
  onResolveConflict,
}: {
  project: Project;
  derived: DerivedProject;
  onAddFollowUp: (text: string, kind: "follow_up" | "call_notes") => void;
  onResolveConflict: (
    conflict: ConflictRecord,
    resolution: "keep_a" | "keep_b" | "keep_tbc",
    note?: string
  ) => void;
}) {
  const [text, setText] = useState("");
  const [kind, setKind] = useState<"follow_up" | "call_notes">("follow_up");
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});

  const warnings = useMemo(() => detectSensitiveData(text), [text]);
  const sampleMatch = SAMPLE_REQUESTS.find(
    (s) => s.text.trim() === project.messages[0]?.rawText.trim()
  );

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    onAddFollowUp(text.trim(), kind);
    setText("");
  }

  const confirmed = derived.decisions.filter((d) => d.status === "confirmed");
  const open = derived.decisions.filter(
    (d) => d.status === "unclear" || d.status === "missing"
  );

  return (
    <div className="space-y-5">
      <section className="br-no-print rounded-[12px] border border-[var(--border)] bg-[var(--bg-panel)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-medium text-[var(--text)]">
            Paste reply or call notes
          </h2>
          {sampleMatch?.suggestedFollowUp && (
            <button
              type="button"
              onClick={() => setText(sampleMatch.suggestedFollowUp!)}
              className="br-press br-btn-ghost inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1 text-xs font-medium text-[var(--accent-light)]"
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
              Fill sample
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-3">
          <div className="mb-2.5 flex items-center gap-4 text-[13px]">
            <label className="inline-flex cursor-pointer items-center gap-2 text-[var(--text-soft)]">
              <input
                type="radio"
                name="followup-kind"
                checked={kind === "follow_up"}
                onChange={() => setKind("follow_up")}
                className="accent-[var(--accent)]"
              />
              Client reply
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-[var(--text-soft)]">
              <input
                type="radio"
                name="followup-kind"
                checked={kind === "call_notes"}
                onChange={() => setKind("call_notes")}
                className="accent-[var(--accent)]"
              />
              Call notes
            </label>
          </div>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            placeholder="Earlier wording stays untouched. Disagreements show both sides."
            className="w-full resize-none rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-well)] px-3.5 py-3 text-[14px] leading-relaxed text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent-ring)] focus:outline-none"
          />

          {warnings.length > 0 && (
            <p
              role="alert"
              className="mt-2 flex items-center gap-1.5 text-xs"
              style={{ color: "var(--warn)" }}
            >
              <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} />
              {warnings.join(" · ")} — remove before merging.
            </p>
          )}

          <div className="mt-3 flex justify-end">
            <button
              type="submit"
              disabled={!text.trim()}
              className="br-press br-btn-primary inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[#08080a] disabled:opacity-45"
            >
              Merge reply
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
        </form>
      </section>

      {derived.conflicts.length > 0 && (
        <section className="br-no-print rounded-[12px] border border-[var(--border)] bg-[var(--bg-panel)] p-5">
          <div className="flex items-center gap-2">
            <AlertTriangle
              className="h-4 w-4"
              style={{
                color:
                  derived.openConflicts.length > 0
                    ? "var(--danger)"
                    : "var(--text-dim)",
              }}
              strokeWidth={1.75}
            />
            <h3 className="text-[14px] font-medium text-[var(--text)]">
              Conflicts ({derived.openConflicts.length} open)
            </h3>
          </div>
          <div className="mt-3 divide-y divide-[var(--border)]">
            {derived.conflicts.map((c) => (
              <div key={c.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] font-medium text-[var(--text)]">
                    {c.decisionTitle}
                  </span>
                  <span
                    className="text-xs"
                    style={{ color: c.resolved ? "var(--ok)" : "var(--danger)" }}
                  >
                    {c.resolved ? "Settled" : "Open"}
                  </span>
                </div>
                <p className="mt-1 text-[13px] text-[var(--text-sec)]">
                  A: &ldquo;{c.findingA.quote}&rdquo; · B: &ldquo;{c.findingB.quote}&rdquo;
                </p>
                {c.resolutionNote && (
                  <p className="mt-1 text-xs text-[var(--text-dim)]">
                    {c.resolutionNote}
                  </p>
                )}
                {!c.resolved && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={noteMap[c.id] ?? ""}
                      onChange={(e) =>
                        setNoteMap((p) => ({ ...p, [c.id]: e.target.value }))
                      }
                      placeholder="Optional note"
                      className="w-full min-w-0 rounded-[6px] bg-[var(--bg-well)] px-2.5 py-1.5 text-xs text-[var(--text)] placeholder:text-[var(--text-dim)] sm:w-auto sm:flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => onResolveConflict(c, "keep_a", noteMap[c.id])}
                      className="br-press br-btn-subtle rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--text)]"
                    >
                      Keep A
                    </button>
                    <button
                      type="button"
                      onClick={() => onResolveConflict(c, "keep_b", noteMap[c.id])}
                      className="br-press br-btn-subtle rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--text)]"
                    >
                      Keep B
                    </button>
                    <button
                      type="button"
                      onClick={() => onResolveConflict(c, "keep_tbc", noteMap[c.id])}
                      className="br-press br-btn-ghost rounded-[6px] px-2 py-1 text-xs text-[var(--text-sec)]"
                    >
                      TBC
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Printable 1-page Call Sheet */}
      <section className="br-print-sheet rounded-[12px] border border-[var(--border)] bg-[var(--bg-panel)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
          <div>
            <h2 className="text-[17px] font-semibold text-[var(--text)]">
              Call sheet
            </h2>
            <p className="text-xs text-[var(--text-dim)]">
              {project.title} · {derived.readinessLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="br-no-print br-press br-btn-subtle inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
          >
            <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
            Print
          </button>
        </div>

        <div className="mt-5 grid gap-6 sm:grid-cols-2">
          <div>
            <h3 className="text-[12.5px] font-semibold text-[var(--text)]">
              Settled ({confirmed.length})
            </h3>
            {confirmed.length === 0 ? (
              <p className="mt-1.5 text-[13px] text-[var(--text-dim)]">None yet.</p>
            ) : (
              <ul className="mt-2 space-y-1 text-[13px] text-[var(--text-soft)]">
                {confirmed.map((d) => (
                  <li key={d.id}>
                    <span className="font-medium text-[var(--text)]">{d.title}:</span>{" "}
                    {d.briefLine}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 className="text-[12.5px] font-semibold text-[var(--text)]">
              Conflicts ({derived.openConflicts.length})
            </h3>
            {derived.openConflicts.length === 0 ? (
              <p className="mt-1.5 text-[13px] text-[var(--text-dim)]">None.</p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-[13px] text-[var(--text-soft)]">
                {derived.openConflicts.map((c) => (
                  <li key={c.id}>
                    <span className="font-medium text-[var(--text)]">
                      {c.decisionTitle}:
                    </span>{" "}
                    &ldquo;{c.findingA.quote}&rdquo; vs &ldquo;{c.findingB.quote}&rdquo;
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="mt-5 border-t border-[var(--border)] pt-4">
          <h3 className="text-[12.5px] font-semibold text-[var(--text)]">
            Ask on the call ({open.length})
          </h3>
          {open.length === 0 ? (
            <p className="mt-1.5 text-[13px] text-[var(--text-dim)]">
              Nothing open.
            </p>
          ) : (
            <ol className="mt-2 divide-y divide-[var(--border)]">
              {open.map((d, i) => (
                <li key={d.id} className="flex items-start gap-2.5 py-2">
                  <span className="mt-0.5 font-mono text-xs tabular-nums text-[var(--text-dim)]">
                    {i + 1}.
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-medium text-[var(--text)]">
                        {d.title}
                      </span>
                      <StatusBadge
                        status={d.status}
                        hasConflict={Boolean(d.conflict && !d.conflict.resolved)}
                        compact
                      />
                    </div>
                    <p className="mt-0.5 text-[13px] text-[var(--text-sec)]">
                      {d.preparedQuestion}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="mt-5 border-t border-[var(--border)] pt-4">
          <p className="text-xs text-[var(--text-dim)]">Call notes</p>
          <div className="mt-2 h-20 rounded-[8px] border border-dashed border-[var(--border-strong)]" />
        </div>
      </section>
    </div>
  );
}
