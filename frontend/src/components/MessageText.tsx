"use client";

import { Fragment } from "react";
import { splitLines } from "@/lib/rules";
import { DerivedProject, EvaluatedFinding, Message } from "@/lib/schema";
import { STATUS_WORD, StatusKind } from "./ui";

const MARK: Record<StatusKind, string> = {
  confirmed: "mark-ok",
  unclear: "mark-ask",
  missing: "mark-ask",
  conflict: "mark-clash",
  ruled_out: "mark-out",
};

interface Piece {
  text: string;
  start: number;
  found?: EvaluatedFinding;
}

/**
 * Cuts a line at its phrases. Two topics can share words, and only one mark
 * fits there: the phrase of the open point comes first, then the longer one.
 */
function cut(line: string, found: EvaluatedFinding[], first: (e: EvaluatedFinding) => boolean): Piece[] {
  const length = (e: EvaluatedFinding) => e.finding.endOffset - e.finding.startOffset;
  const spans: EvaluatedFinding[] = [];
  found
    .filter((e) => !e.removed && !e.superseded && e.outcome !== "discarded")
    .sort((a, b) => Number(first(b)) - Number(first(a)) || length(b) - length(a))
    .forEach((e) => {
      const overlaps = spans.some(
        (s) => s.finding.startOffset < e.finding.endOffset && s.finding.endOffset > e.finding.startOffset
      );
      if (!overlaps) spans.push(e);
    });
  spans.sort((a, b) => a.finding.startOffset - b.finding.startOffset);
  const out: Piece[] = [];
  let at = 0;
  for (const e of spans) {
    const start = e.finding.startOffset;
    const end = Math.min(line.length, e.finding.endOffset);
    if (start < at || end <= start) continue;
    if (start > at) out.push({ text: line.slice(at, start), start: at });
    out.push({ text: line.slice(start, end), start, found: e });
    at = end;
  }
  if (at < line.length) out.push({ text: line.slice(at), start: at });
  return out;
}

/** The client's own words with every phrase that was understood marked. */
export function MessageText({
  message,
  derived,
  activeDecision,
  lit,
  onPickPhrase,
  animate = false,
  onlyLine,
}: {
  message: Message;
  derived: DerivedProject;
  activeDecision?: string | null;
  /** Phrases to light up, when a point rests on words filed under another one. */
  lit?: Set<string>;
  onPickPhrase?: (decisionId: string, findingId: string) => void;
  animate?: boolean;
  onlyLine?: number;
}) {
  const clashing = new Set(
    derived.openConflicts.flatMap((c) => [c.findingA.id, c.findingB.id])
  );
  const all = derived.decisions
    .flatMap((d) => d.findings)
    .filter((e) => e.finding.messageId === message.id);
  const lines = splitLines(message.rawText);
  // Reading order, so the marker moves through the message from top to bottom.
  const order = new Map(
    [...all]
      .sort(
        (a, b) =>
          a.finding.line - b.finding.line || a.finding.startOffset - b.finding.startOffset
      )
      .map((e, i) => [e.finding.id, i])
  );

  return (
    <>
      {lines.map((line, i) => {
        if (onlyLine !== undefined && onlyLine !== i + 1) return null;
        if (!line.trim()) return <br key={i} />;
        const pieces = cut(
          line,
          all.filter((e) => e.finding.line === i + 1),
          (e) => (lit ? lit.has(e.finding.id) : e.finding.decision === activeDecision)
        );
        const isLit = (e?: EvaluatedFinding) =>
          e !== undefined &&
          (lit ? lit.has(e.finding.id) : activeDecision === e.finding.decision);
        return (
          <p
            key={i}
            data-message={message.id}
            data-line={i + 1}
            data-on={pieces.some((p) => isLit(p.found)) ? "" : undefined}
            className="mt-2 break-words first:mt-0"
          >
            {pieces.map((piece) => {
              if (!piece.found) return <Fragment key={piece.start}>{piece.text}</Fragment>;
              const { finding, outcome } = piece.found;
              const kind: StatusKind = clashing.has(finding.id)
                ? "conflict"
                : outcome === "discarded"
                  ? "unclear"
                  : outcome;
              const cls = `mark ${MARK[kind]} ${animate ? "mark-draw" : ""} ${
                isLit(piece.found) ? "mark-active" : ""
              }`;
              const style = animate
                ? ({ "--i": order.get(finding.id) ?? 0 } as React.CSSProperties)
                : undefined;
              const title =
                derived.decisions.find((d) => d.id === finding.decision)?.title ?? "";
              return onPickPhrase ? (
                // Not a <button>: those cannot wrap across lines or be selected.
                <span
                  key={piece.start}
                  data-finding={finding.id}
                  role="button"
                  tabIndex={0}
                  className={`${cls} cursor-pointer`}
                  title={`${title}: ${STATUS_WORD[kind]}`}
                  onClick={() => {
                    if (window.getSelection()?.isCollapsed ?? true) {
                      onPickPhrase(finding.decision, finding.id);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    onPickPhrase(finding.decision, finding.id);
                  }}
                >
                  {piece.text}
                </span>
              ) : (
                <mark key={piece.start} data-finding={finding.id} className={cls} style={style}>
                  {piece.text}
                </mark>
              );
            })}
          </p>
        );
      })}
    </>
  );
}

/** What each marker colour means. */
export function MarkKey({ kinds }: { kinds: StatusKind[] }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-note text-dim">
      {kinds.map((k) => (
        <li key={k}>
          <span className={`mark ${MARK[k]} text-text`}>{STATUS_WORD[k]}</span>
        </li>
      ))}
    </ul>
  );
}
