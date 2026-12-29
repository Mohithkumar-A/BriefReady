"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import React, { useState } from "react";
import { ConflictRecord, DerivedProject, Project } from "@/lib/schema";
import { ClientLinkView } from "./ClientLinkView";
import { FollowUpView } from "./FollowUpView";
import { QuestionsPanel } from "./QuestionsPanel";

type AskMode = "message" | "link" | "followup";
const ORDER: Record<AskMode, number> = { message: 0, link: 1, followup: 2 };

export function AskClientView({
  project,
  derived,
  initialMode = "message",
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
  initialMode?: AskMode;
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
  const [mode, setMode] = useState<AskMode>(initialMode);
  const [dir, setDir] = useState<"forward" | "back">("forward");

  function switchMode(next: AskMode) {
    if (next === mode) return;
    setDir(ORDER[next] > ORDER[mode] ? "forward" : "back");
    setMode(next);
  }

  const options: Array<{ key: AskMode; label: string; count?: number }> = [
    { key: "message", label: "Copy message" },
    { key: "link", label: "Client link" },
    {
      key: "followup",
      label: "Reply / Call sheet",
      count: derived.openConflicts.length || undefined,
    },
  ];

  return (
    <div className="mx-auto w-full max-w-[960px] px-4 py-6 sm:px-5">
      {/* Compact mode selector */}
      <div className="br-no-print flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="How to clarify open items"
          className="inline-flex flex-wrap items-center gap-1 rounded-[9px] border border-[var(--border)] bg-[var(--bg-rail)] p-1"
        >
          {options.map((opt) => {
            const active = mode === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => switchMode(opt.key)}
                className="br-press inline-flex items-center gap-1.5 rounded-[6px] px-3 py-1.5 text-xs font-medium whitespace-nowrap"
                style={{
                  backgroundColor: active ? "var(--surface)" : "transparent",
                  color: active ? "var(--text)" : "var(--text-sec)",
                  boxShadow: active
                    ? "inset 0 0 0 1px var(--border-strong)"
                    : "none",
                }}
              >
                {opt.label}
                {opt.count !== undefined && (
                  <span
                    className="rounded-full px-1.5 font-mono text-[10px] tabular-nums"
                    style={{
                      backgroundColor: "var(--danger-bg)",
                      color: "var(--danger)",
                    }}
                  >
                    {opt.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBackToReview}
            className="br-press br-btn-ghost inline-flex items-center gap-1 rounded-[7px] px-2.5 py-1.5 text-xs text-[var(--text-sec)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
            Review
          </button>
          <button
            type="button"
            onClick={onGoToBrief}
            className="br-press br-btn-subtle inline-flex items-center gap-1 rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
          >
            Open brief
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Directional content swap */}
      <div
        key={mode}
        className={`mt-5 ${dir === "forward" ? "br-slide-forward" : "br-slide-back"}`}
      >
        {mode === "message" && (
          <div className="mx-auto max-w-[740px] space-y-5">
            <QuestionsPanel
              derived={derived}
              onCopySuccess={onToast}
              onOpenClientLink={() => switchMode("link")}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--bg-rail)] px-4 py-3 text-[13px] text-[var(--text-sec)]">
              <span>Got a reply back or finished a call?</span>
              <button
                type="button"
                onClick={() => switchMode("followup")}
                className="br-press inline-flex items-center gap-1 font-medium text-[var(--accent-light)] hover:underline"
              >
                Paste reply or print call sheet
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        )}

        {mode === "link" && (
          <ClientLinkView
            project={project}
            derived={derived}
            onCreateLink={onCreateLink}
            onRevokeLink={onRevokeLink}
            onClientSubmitAnswers={onClientSubmitAnswers}
            onMarkTrait={onMarkTrait}
            onToast={onToast}
          />
        )}

        {mode === "followup" && (
          <FollowUpView
            project={project}
            derived={derived}
            onAddFollowUp={onAddFollowUp}
            onResolveConflict={onResolveConflict}
          />
        )}
      </div>
    </div>
  );
}
