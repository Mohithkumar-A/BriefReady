"use client";

import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  ShieldCheck,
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
  onCreateLink: (questionDecisions: string[], includeSketches: boolean) => Promise<string>;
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
    onToast("Private link created (14-day expiry)");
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
    onToast("Link copied — share it on WhatsApp or email");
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
      <div className="br-view-enter mx-auto w-full max-w-[1000px] px-5 py-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--warn-border)] bg-[var(--warn-bg)] px-4 py-2.5 text-xs text-[var(--text-soft)]">
          <span>
            Previewing the client&apos;s phone view — full request and notes stay hidden from them.
          </span>
          <button
            type="button"
            onClick={() => setPreviewLinkId(null)}
            className="br-press br-btn-subtle rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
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
            onToast("Client answers confirmed and merged into Review & Brief");
          }}
        />
      </div>
    );
  }

  return (
    <div className="br-view-enter mx-auto w-full max-w-[920px] space-y-6 px-5 py-7">
      {/* Builder panel */}
      <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-panel)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--text)]">
              Private client answer link
            </h2>
            <p className="mt-1 text-[13px] text-[var(--text-sec)]">
              Opens on a phone with no account. Only the questions below and optional layout sketches are shared — your full notes never leave this device.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--bg-well)] px-2.5 py-1 text-[11px] text-[var(--text-sec)]">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--ok)]" strokeWidth={1.75} />
            14-day expiry · hashed token
          </span>
        </div>

        {/* Select up to 5 open questions */}
        <div className="mt-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-medium text-[var(--text)]">
              Choose up to 5 open questions
            </h3>
            <span className="font-mono text-[11px] tabular-nums text-[var(--text-dim)]">
              {selectedIds.length}/5 selected
            </span>
          </div>

          {openDecisions.length === 0 ? (
            <p className="mt-2 text-[13px] text-[var(--text-dim)]">
              No open decisions left — you can still send the visual layout sketches below if needed.
            </p>
          ) : (
            <ul className="mt-2.5 divide-y divide-[var(--border)] rounded-[9px] border border-[var(--border)] bg-[var(--bg-well)]">
              {openDecisions.map((d) => {
                const checked = selectedIds.includes(d.id);
                const disabled = !checked && selectedIds.length >= 5;
                return (
                  <li key={d.id}>
                    <label
                      className={`flex cursor-pointer items-start gap-3 px-3.5 py-2.5 ${
                        disabled ? "opacity-50" : ""
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggleQuestion(d.id)}
                        className="mt-1 h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13.5px] font-medium text-[var(--text)]">
                          {d.title}
                        </span>
                        <span className="block text-xs text-[var(--text-sec)]">
                          {d.preparedQuestion}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-[13px] text-[var(--text-soft)]">
          <input
            type="checkbox"
            checked={includeSketches}
            onChange={(e) => setIncludeSketches(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded accent-[var(--accent)]"
          />
          <span>
            Include 3 visual layout sketches (client marks liked and disliked traits independently; never approves a whole sketch)
          </span>
        </label>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
          <p className="text-xs text-[var(--text-dim)]">
            Local preview mode: links work inside this browser. Connecting Neon Postgres activates cross-device sharing.
          </p>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={selectedIds.length === 0 && !includeSketches}
            className="br-press br-btn-primary inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[#08080a] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Link2 className="h-3.5 w-3.5" strokeWidth={2} />
            Create client link
          </button>
        </div>

        {lastRawUrl && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--ok-border)] bg-[var(--ok-bg)] px-3.5 py-2.5 text-xs">
            <span className="min-w-0 truncate font-mono text-[var(--text)]">
              {lastRawUrl}
            </span>
            <button
              type="button"
              onClick={() => copyText(lastRawUrl, "latest")}
              className="br-press br-btn-subtle inline-flex shrink-0 items-center gap-1 rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
            >
              {copiedId === "latest" ? (
                <>
                  <Check className="h-3 w-3" strokeWidth={2.25} />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" strokeWidth={1.75} />
                  Copy URL
                </>
              )}
            </button>
          </div>
        )}
      </section>

      {/* Active links table */}
      <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-panel)] p-5">
        <h3 className="text-[15px] font-medium text-[var(--text)]">
          Active links ({activeLinks.length})
        </h3>
        {activeLinks.length === 0 ? (
          <p className="mt-2 text-[13px] text-[var(--text-dim)]">
            No private links created yet. Create one above to test the mobile read-back and visual sketch flow.
          </p>
        ) : (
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
                      {link.questionDecisions.length} questions
                      {link.includeSketches ? " · 3 sketches" : ""}
                    </span>
                    {link.submittedAt && (
                      <span
                        className="rounded-[5px] border px-1.5 py-0.5 text-[11px] font-medium"
                        style={{
                          color: "var(--ok)",
                          backgroundColor: "var(--ok-bg)",
                          borderColor: "var(--ok-border)",
                        }}
                      >
                        Answered
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--text-dim)]">
                    Expires {new Date(link.expiresAt).toLocaleDateString()} · Hash {link.tokenHash.slice(0, 12)}…
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewLinkId(link.id)}
                    className="br-press br-btn-subtle inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Open client view
                  </button>
                  <button
                    type="button"
                    onClick={() => onRevokeLink(link.id)}
                    aria-label="Delete link immediately"
                    title="Revoke and delete link"
                    className="br-press br-btn-ghost rounded-[7px] p-1.5 text-[var(--text-dim)] hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Improvement 3 results: Visual choice traits (never whole-sketch approval) */}
      <section className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-panel)] p-5">
        <h3 className="text-[15px] font-medium text-[var(--text)]">
          Visual traits captured
        </h3>
        <p className="mt-1 text-xs text-[var(--text-sec)]">
          Only individually marked traits are saved here. Liking one detail never approves an entire layout sketch.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-[9px] border border-[var(--border)] bg-[var(--bg-well)] p-3.5">
            <p className="text-xs font-medium" style={{ color: "var(--ok)" }}>
              Liked traits ({derived.visualTraits.liked.length})
            </p>
            {derived.visualTraits.liked.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--text-dim)]">
                None marked yet. Open the client view above to try the 3 layout sketches.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-[13px] text-[var(--text-soft)]">
                {derived.visualTraits.liked.map((t) => (
                  <li
                    key={`${t.sketchId}:${t.traitId}`}
                    className="flex items-center justify-between gap-2"
                  >
                    <span>
                      {t.label}{" "}
                      <span className="text-xs text-[var(--text-dim)]">
                        ({t.sketchName})
                      </span>
                    </span>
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
            )}
          </div>

          <div className="rounded-[9px] border border-[var(--border)] bg-[var(--bg-well)] p-3.5">
            <p className="text-xs font-medium" style={{ color: "var(--danger)" }}>
              Traits to avoid ({derived.visualTraits.disliked.length})
            </p>
            {derived.visualTraits.disliked.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--text-dim)]">
                None marked yet.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-[13px] text-[var(--text-soft)]">
                {derived.visualTraits.disliked.map((t) => (
                  <li
                    key={`${t.sketchId}:${t.traitId}`}
                    className="flex items-center justify-between gap-2"
                  >
                    <span>
                      {t.label}{" "}
                      <span className="text-xs text-[var(--text-dim)]">
                        ({t.sketchName})
                      </span>
                    </span>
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
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
