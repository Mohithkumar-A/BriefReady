"use client";

import { Plus, X } from "lucide-react";
import React, { useMemo, useState } from "react";
import { FIXED_DECISIONS } from "@/lib/decisions";
import { splitLines } from "@/lib/rules";
import {
  AIReading,
  CustomDecision,
  DerivedProject,
  EvaluatedFinding,
  Message,
  VagueHighlight,
} from "@/lib/schema";

interface LineSegment {
  text: string;
  start: number;
  end: number;
  finding?: EvaluatedFinding;
  vague?: VagueHighlight;
  isConflict?: boolean;
}

function buildLineSegments(
  lineText: string,
  lineFindings: EvaluatedFinding[],
  lineVague: VagueHighlight[],
  conflictFindingIds: Set<string>
): LineSegment[] {
  if (!lineText) return [{ text: " ", start: 0, end: 0 }];

  const spans: Array<{
    start: number;
    end: number;
    finding?: EvaluatedFinding;
    vague?: VagueHighlight;
    isConflict?: boolean;
  }> = [];

  for (const ef of lineFindings) {
    if (ef.removed || ef.superseded || ef.outcome === "discarded") continue;
    const s = Math.max(0, ef.finding.startOffset);
    const e = Math.min(lineText.length, ef.finding.endOffset);
    if (e <= s) continue;
    if (!spans.some((x) => s < x.end && e > x.start)) {
      spans.push({
        start: s,
        end: e,
        finding: ef,
        isConflict: conflictFindingIds.has(ef.finding.id),
      });
    }
  }

  for (const v of lineVague) {
    if (!spans.some((x) => v.startOffset < x.end && v.endOffset > x.start)) {
      spans.push({ start: v.startOffset, end: v.endOffset, vague: v });
    }
  }

  spans.sort((a, b) => a.start - b.start);

  const result: LineSegment[] = [];
  let cursor = 0;
  for (const sp of spans) {
    if (sp.start > cursor) {
      result.push({ text: lineText.slice(cursor, sp.start), start: cursor, end: sp.start });
    }
    result.push({
      text: lineText.slice(sp.start, sp.end),
      start: sp.start,
      end: sp.end,
      finding: sp.finding,
      vague: sp.vague,
      isConflict: sp.isConflict,
    });
    cursor = sp.end;
  }
  if (cursor < lineText.length) {
    result.push({ text: lineText.slice(cursor), start: cursor, end: lineText.length });
  }
  return result;
}

export function SourceTranscript({
  messages,
  derived,
  customDecisions,
  activeDecisionId,
  activeFindingId,
  onSelectFinding,
  onAddManualFinding,
}: {
  messages: Message[];
  derived: DerivedProject;
  customDecisions: CustomDecision[];
  activeDecisionId: string | null;
  activeFindingId: string | null;
  onSelectFinding: (decisionId: string, findingId: string) => void;
  onAddManualFinding: (payload: {
    messageId: string;
    line: number;
    quote: string;
    decision: string;
    reading: AIReading;
  }) => void;
}) {
  const [selectionDraft, setSelectionDraft] = useState<{
    messageId: string;
    line: number;
    quote: string;
  } | null>(null);
  const [tagDecision, setTagDecision] = useState<string>("pages");
  const [tagReading, setTagReading] = useState<AIReading>("stated");

  const allEvaluated = useMemo(
    () => derived.decisions.flatMap((d) => d.findings),
    [derived.decisions]
  );

  const conflictFindingIds = useMemo(() => {
    const ids = new Set<string>();
    for (const c of derived.openConflicts) {
      ids.add(c.findingA.id);
      ids.add(c.findingB.id);
    }
    return ids;
  }, [derived.openConflicts]);

  const decisionOptions = useMemo(
    () => [
      ...FIXED_DECISIONS.map((d) => ({ id: d.id, title: d.title })),
      ...customDecisions.map((d) => ({ id: d.id, title: d.title })),
    ],
    [customDecisions]
  );

  function captureSelection(messageId: string, line: number) {
    const sel = window.getSelection();
    const raw = sel?.toString().trim() ?? "";
    if (!raw || raw.includes("\n") || raw.length < 2) return;
    setSelectionDraft({ messageId, line, quote: raw });
  }

  function handleSaveManualTag(e: React.FormEvent) {
    e.preventDefault();
    if (!selectionDraft) return;
    onAddManualFinding({
      ...selectionDraft,
      decision: tagDecision,
      reading: tagReading,
    });
    setSelectionDraft(null);
    window.getSelection()?.removeAllRanges();
  }

  return (
    <div className="flex flex-col rounded-[12px] border border-[var(--border)] bg-[var(--bg-well)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
        <h2 className="text-[13.5px] font-medium text-[var(--text)]">
          Client&apos;s words
        </h2>
        <span className="text-xs text-[var(--text-dim)]">
          Select words to tag
        </span>
      </div>

      {/* Compact color key */}
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 border-b border-[var(--border)] px-4 py-2 text-[11px] text-[var(--text-dim)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="br-hl-confirmed inline-block h-2 w-3" aria-hidden="true" />
          Confirmed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="br-hl-unclear inline-block h-2 w-3" aria-hidden="true" />
          Unclear
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="br-hl-conflict inline-block h-2 w-3" aria-hidden="true" />
          Conflict
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="br-hl-ruled_out inline-block h-2 w-3" aria-hidden="true" />
          Ruled out
        </span>
      </div>

      <div className="flex flex-col divide-y divide-[var(--border)]">
        {messages.map((msg) => {
          const lines = splitLines(msg.rawText);
          return (
            <div key={msg.id} className="p-4">
              {messages.length > 1 && (
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--text-dim)]">
                    {msg.label}
                  </span>
                  {msg.analyzedMode === "manual_fallback" && (
                    <span className="text-[11px] text-[var(--warn)]">
                      Manual mode
                    </span>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                {lines.map((lineText, idx) => {
                  const lineNum = idx + 1;
                  const lineFindings = allEvaluated.filter(
                    (ef) =>
                      ef.finding.messageId === msg.id &&
                      ef.finding.line === lineNum
                  );
                  const lineVague = derived.vagueHighlights.filter(
                    (v) => v.messageId === msg.id && v.line === lineNum
                  );
                  const segments = buildLineSegments(
                    lineText,
                    lineFindings,
                    lineVague,
                    conflictFindingIds
                  );

                  return (
                    <div
                      key={`${msg.id}-${lineNum}`}
                      className="flex items-start gap-3"
                      onMouseUp={() => captureSelection(msg.id, lineNum)}
                    >
                      <span
                        aria-hidden="true"
                        className="mt-0.5 w-4 shrink-0 select-none text-right font-mono text-[11px] tabular-nums text-[var(--text-dim)]"
                      >
                        {lineNum}
                      </span>
                      <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-[14.5px] leading-relaxed text-[var(--text-soft)]">
                        {segments.map((seg, si) => {
                          if (seg.finding) {
                            const ef = seg.finding;
                            const isActive =
                              activeFindingId === ef.finding.id ||
                              activeDecisionId === ef.finding.decision;
                            const cls = seg.isConflict
                              ? "br-hl-conflict"
                              : ef.outcome === "confirmed"
                                ? "br-hl-confirmed"
                                : ef.outcome === "ruled_out"
                                  ? "br-hl-ruled_out"
                                  : "br-hl-unclear";
                            return (
                              <button
                                key={si}
                                type="button"
                                data-finding-id={ef.finding.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectFinding(ef.finding.decision, ef.finding.id);
                                }}
                                title={ef.ruleReason}
                                className={`${cls} ${isActive ? "br-hl-active" : ""} cursor-pointer text-left text-[var(--text)]`}
                              >
                                {seg.text}
                              </button>
                            );
                          }
                          if (seg.vague) {
                            return (
                              <mark
                                key={si}
                                className="br-hl-vague text-[var(--warn)]"
                                title={`Vague word: "${seg.vague.word}"`}
                              >
                                {seg.text}
                              </mark>
                            );
                          }
                          return <span key={si}>{seg.text}</span>;
                        })}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {selectionDraft && (
        <form
          onSubmit={handleSaveManualTag}
          className="border-t border-[var(--warn-border)] bg-[var(--surface)] p-3.5"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs text-[var(--text-soft)]">
              Tag &ldquo;{selectionDraft.quote}&rdquo; (line {selectionDraft.line})
            </p>
            <button
              type="button"
              onClick={() => setSelectionDraft(null)}
              aria-label="Cancel tagging"
              className="br-press br-btn-ghost rounded-[5px] p-1 text-[var(--text-dim)]"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <select
              value={tagDecision}
              onChange={(e) => setTagDecision(e.target.value)}
              aria-label="Decision"
              className="rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-well)] px-2.5 py-1.5 text-xs text-[var(--text)]"
            >
              {decisionOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.title}
                </option>
              ))}
            </select>
            <select
              value={tagReading}
              onChange={(e) => setTagReading(e.target.value as AIReading)}
              aria-label="Reading"
              className="rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-well)] px-2.5 py-1.5 text-xs text-[var(--text)]"
            >
              <option value="stated">Confirmed phrase</option>
              <option value="vague">Unclear</option>
              <option value="ruled_out">Ruled out</option>
            </select>
            <button
              type="submit"
              className="br-press br-btn-primary inline-flex items-center gap-1 rounded-[7px] bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[#08080a]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              Add
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
