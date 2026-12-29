"use client";

import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Trash2,
} from "lucide-react";
import React, { useMemo, useState } from "react";
import { DerivedProject, Project } from "@/lib/schema";
import { LAYOUT_SKETCHES } from "@/lib/sketches";
import { ClientPortal } from "./ClientPortal";

export function ClientLinkView({
  project,
  derived,
  onCreateLink,
  onRevokeLink,
  onClientSubmitAnswers,
  onMarkTrait,
  onToast,
}: {
  project: Project;
  derived: DerivedProject;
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
  const defaultIds = useMemo(
    () => derived.topQuestions.map((q) => q.decision),
    [derived.topQuestions]
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(defaultIds);
  const [includeSketches, setIncludeSketches] = useState<boolean>(
    project.isDesignWork
  );
  const [lastRawUrl, setLastRawUrl] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewLinkId, setPreviewLinkId] = useState<string | null>(null);

  const openDecisions = derived.decisions.filter(
    (d) => d.status === "unclear" || d.status === "missing"
  );

  function toggleQuestion(id: string) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 5) return prev;
      return [...prev, id];
    });
  }

  async function handleGenerate() {
    const picks = selectedIds.length > 0 ? selectedIds : defaultIds;
    if (picks.length === 0 && !includeSketches) return;
    const rawToken = await onCreateLink(picks.slice(0, 5), includeSketches);
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    setLastRawUrl(`${origin}/c/${rawToken}`);
    onToast("Link created");
  }

  async function copyText(text: string, id: string) {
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
    setCopiedId(id);
    onToast("Link copied");
    setTimeout(() => setCopiedId(null), 1800);
  }

  const activeLinks = project.clientLinks.filter((l) => !l.revokedAt);
  const previewLink = activeLinks.find((l) => l.id === previewLinkId);

  if (previewLink) {
    const previewQuestions = previewLink.questionDecisions
      .map((id) => derived.decisions.find((d) => d.id === id))
      .filter((d): d is NonNullable<typeof d> => Boolean(d))
      .map((d) => ({
        decision: d.id,
        title: d.title,
        question:
          derived.topQuestions.find((q) => q.decision === d.id)?.question ??
          d.preparedQuestion,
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
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[var(--warn-border)] bg-[var(--warn-bg)] px-4 py-2 text-xs text-[var(--text-soft)]">
          <span>Client view — original message and notes stay hidden.</span>
          <button
            type="button"
            onClick={() => setPreviewLinkId(null)}
            className="br-press br-btn-subtle rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
          >
            Exit preview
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
            onToast("Confirmed by client");
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-panel)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-medium text-[var(--text)]">
            Share a private link
          </h2>
          <span className="text-xs text-[var(--text-dim)]">
            No client login · 14-day expiry
          </span>
        </div>

        {openDecisions.length > 0 && (
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-dim)]">
              <span>Questions to include</span>
              <span className="font-mono tabular-nums">{selectedIds.length}/5</span>
            </div>
            <ul className="mt-2 divide-y divide-[var(--border)] border-y border-[var(--border)]">
              {openDecisions.map((d) => {
                const checked = selectedIds.includes(d.id);
                const disabled = !checked && selectedIds.length >= 5;
                return (
                  <li key={d.id}>
                    <label
                      className={`flex cursor-pointer items-center gap-3 py-2.5 ${
                        disabled ? "opacity-45" : ""
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggleQuestion(d.id)}
                        className="h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
                      />
                      <span className="min-w-0 flex-1 text-[13.5px] text-[var(--text-soft)]">
                        <span className="font-medium text-[var(--text)]">
                          {d.title}
                        </span>
                        <span className="ml-2 text-xs text-[var(--text-dim)]">
                          {d.preparedQuestion}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-[13px] text-[var(--text-soft)]">
          <input
            type="checkbox"
            checked={includeSketches}
            onChange={(e) => setIncludeSketches(e.target.checked)}
            className="h-4 w-4 rounded accent-[var(--accent)]"
          />
          <span>Include 3 layout sketches (trait-by-trait like/avoid)</span>
        </label>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-[var(--text-dim)]">
            Local preview — works in this browser.
          </span>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={selectedIds.length === 0 && !includeSketches}
            className="br-press br-btn-primary inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[#08080a] disabled:opacity-45"
          >
            <Link2 className="h-3.5 w-3.5" strokeWidth={2} />
            Create link
          </button>
        </div>

        {lastRawUrl && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--ok-border)] bg-[var(--ok-bg)] px-3.5 py-2 text-xs">
            <span className="min-w-0 truncate font-mono text-[var(--text)]">
              {lastRawUrl}
            </span>
            <button
              type="button"
              onClick={() => copyText(lastRawUrl, "latest")}
              className="br-press br-btn-subtle inline-flex shrink-0 items-center gap-1 rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
            >
              {copiedId === "latest" ? (
                <Check className="br-check-pop h-3 w-3" strokeWidth={2.25} />
              ) : (
                <Copy className="h-3 w-3" strokeWidth={1.75} />
              )}
              {copiedId === "latest" ? "Copied" : "Copy"}
            </button>
          </div>
        )}
      </section>

      {activeLinks.length > 0 && (
        <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-panel)] p-5">
          <h3 className="text-[14px] font-medium text-[var(--text)]">
            Active links ({activeLinks.length})
          </h3>
          <ul className="mt-3 divide-y divide-[var(--border)] border-y border-[var(--border)]">
            {activeLinks.map((link) => (
              <li
                key={link.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-[var(--text)]">
                      /c/{link.tokenPreview}
                    </span>
                    <span className="text-xs text-[var(--text-dim)]">
                      {link.questionDecisions.length} Qs
                      {link.includeSketches ? " · sketches" : ""}
                    </span>
                    {link.submittedAt && (
                      <span className="text-xs font-medium" style={{ color: "var(--ok)" }}>
                        Answered
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-dim)]">
                    Expires {new Date(link.expiresAt).toLocaleDateString()}
                  </p>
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
                    className="br-press br-btn-ghost rounded-[7px] p-1.5 text-[var(--text-dim)] hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(derived.visualTraits.liked.length > 0 ||
        derived.visualTraits.disliked.length > 0) && (
        <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-panel)] p-5">
          <h3 className="text-[14px] font-medium text-[var(--text)]">
            Marked visual traits
          </h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-[8px] bg-[var(--ok-bg)] p-3.5">
              <p className="text-xs font-medium" style={{ color: "var(--ok)" }}>
                Like ({derived.visualTraits.liked.length})
              </p>
              <ul className="mt-1.5 space-y-1 text-[13px] text-[var(--text-soft)]">
                {derived.visualTraits.liked.map((t) => (
                  <li key={`${t.sketchId}:${t.traitId}`} className="flex justify-between gap-2">
                    <span>{t.label}</span>
                    <button
                      type="button"
                      onClick={() => onMarkTrait(t.sketchId, t.traitId, "neutral")}
                      className="text-xs text-[var(--text-dim)] hover:text-[var(--text)]"
                    >
                      Clear
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-[8px] bg-[var(--danger-bg)] p-3.5">
              <p className="text-xs font-medium" style={{ color: "var(--danger)" }}>
                Avoid ({derived.visualTraits.disliked.length})
              </p>
              <ul className="mt-1.5 space-y-1 text-[13px] text-[var(--text-soft)]">
                {derived.visualTraits.disliked.map((t) => (
                  <li key={`${t.sketchId}:${t.traitId}`} className="flex justify-between gap-2">
                    <span>{t.label}</span>
                    <button
                      type="button"
                      onClick={() => onMarkTrait(t.sketchId, t.traitId, "neutral")}
                      className="text-xs text-[var(--text-dim)] hover:text-[var(--text)]"
                    >
                      Clear
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
