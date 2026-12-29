"use client";

import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import React, { useState } from "react";
import { LAYOUT_SKETCHES } from "@/lib/sketches";
import { VisualSketchCard } from "./VisualSketchCard";

export function ClientPortal({
  projectTitle,
  questions,
  includeSketches,
  initialTraits,
  onSubmit,
}: {
  projectTitle: string;
  questions: Array<{ decision: string; title: string; question: string }>;
  includeSketches: boolean;
  initialTraits?: Record<string, Record<string, "like" | "dislike" | "neutral">>;
  onSubmit: (
    answers: Array<{ decision: string; text: string }>,
    traits: Record<string, Record<string, "like" | "dislike" | "neutral">>
  ) => void;
}) {
  const [step, setStep] = useState<"questions" | "sketches" | "readback">(
    questions.length > 0 ? "questions" : includeSketches ? "sketches" : "readback"
  );
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [traits, setTraits] = useState<
    Record<string, Record<string, "like" | "dislike" | "neutral">>
  >(() => {
    const base: Record<string, Record<string, "like" | "dislike" | "neutral">> = {};
    for (const s of LAYOUT_SKETCHES) {
      base[s.id] = { ...(initialTraits?.[s.id] ?? {}) };
    }
    return base;
  });

  function handleMarkTrait(
    sketchId: string,
    traitId: string,
    stance: "like" | "dislike" | "neutral"
  ) {
    setTraits((prev) => ({
      ...prev,
      [sketchId]: {
        ...(prev[sketchId] ?? {}),
        [traitId]: stance,
      },
    }));
  }

  const filledAnswers = questions
    .map((q) => ({ ...q, text: (answers[q.decision] ?? "").trim() }))
    .filter((q) => q.text.length > 0);

  const likedList = LAYOUT_SKETCHES.flatMap((s) =>
    s.traits
      .filter((t) => traits[s.id]?.[t.id] === "like")
      .map((t) => `${t.label} (${s.name})`)
  );
  const dislikedList = LAYOUT_SKETCHES.flatMap((s) =>
    s.traits
      .filter((t) => traits[s.id]?.[t.id] === "dislike")
      .map((t) => `${t.label} (${s.name})`)
  );

  return (
    <div className="mx-auto w-full max-w-[960px] rounded-[16px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-4">
        <div>
          <h2 className="text-[18px] font-semibold text-[var(--text)]">
            Quick questions for {projectTitle}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-sec)]">
            No account needed. Takes about two minutes.
          </p>
        </div>
        <span className="text-xs text-[var(--text-dim)]">
          Step{" "}
          {step === "questions"
            ? 1
            : step === "sketches"
              ? questions.length > 0
                ? 2
                : 1
              : questions.length > 0 && includeSketches
                ? 3
                : 2}{" "}
          of{" "}
          {(questions.length > 0 ? 1 : 0) + (includeSketches ? 1 : 0) + 1}
        </span>
      </div>

      {step === "questions" && (
        <div className="br-view-enter mt-5 space-y-4">
          {questions.map((q, idx) => (
            <div key={q.decision}>
              <label
                htmlFor={`client-q-${q.decision}`}
                className="block text-[14px] font-medium text-[var(--text)]"
              >
                {idx + 1}. {q.question}
              </label>
              <textarea
                id={`client-q-${q.decision}`}
                rows={2}
                value={answers[q.decision] ?? ""}
                onChange={(e) =>
                  setAnswers((p) => ({ ...p, [q.decision]: e.target.value }))
                }
                placeholder="Reply in your own words…"
                className="mt-1.5 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-well)] px-3 py-2 text-[14px] text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent-ring)] focus:outline-none"
              />
            </div>
          ))}

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() =>
                setStep(includeSketches ? "sketches" : "readback")
              }
              className="br-press br-btn-primary inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[#08080a]"
            >
              {includeSketches ? "Next: layout sketches" : "Next: review answers"}
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
        </div>
      )}

      {step === "sketches" && (
        <div className="br-view-enter mt-5 space-y-4">
          <p className="text-[13.5px] text-[var(--text-sec)]">
            Mark only the specific traits you like or want to avoid. Liking one detail does not approve the rest of the sketch.
          </p>
          <div className="grid gap-3 md:grid-cols-3">
            {LAYOUT_SKETCHES.map((sketch) => (
              <VisualSketchCard
                key={sketch.id}
                sketch={sketch}
                traitStances={traits[sketch.id] ?? {}}
                onMarkTrait={handleMarkTrait}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            {questions.length > 0 ? (
              <button
                type="button"
                onClick={() => setStep("questions")}
                className="br-press br-btn-ghost inline-flex items-center gap-1 rounded-[8px] px-3 py-2 text-xs text-[var(--text-sec)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                Back
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={() => setStep("readback")}
              className="br-press br-btn-primary inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[#08080a]"
            >
              Next: check read-back
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
        </div>
      )}

      {step === "readback" && (
        <div className="br-view-enter mt-5 space-y-4">
          <p className="text-[14px] text-[var(--text-soft)]">
            Here is what we will send back in your own words. Nothing counts as confirmed until you press <strong>Yes, that&apos;s right</strong>.
          </p>

          <div className="space-y-3 rounded-[10px] border border-[var(--border)] bg-[var(--bg-well)] p-4">
            {filledAnswers.length === 0 ? (
              <p className="text-[13px] text-[var(--text-dim)]">
                No written answers entered yet.
              </p>
            ) : (
              filledAnswers.map((a) => (
                <div key={a.decision} className="border-b border-[var(--border)] pb-2.5 last:border-b-0 last:pb-0">
                  <p className="text-xs text-[var(--text-dim)]">{a.title}</p>
                  <p className="mt-0.5 text-[14px] text-[var(--text)]">
                    &ldquo;{a.text}&rdquo;
                  </p>
                </div>
              ))
            )}

            {(likedList.length > 0 || dislikedList.length > 0) && (
              <div className="border-t border-[var(--border)] pt-3 text-[13px]">
                {likedList.length > 0 && (
                  <p className="text-[var(--text-soft)]">
                    <span className="font-medium" style={{ color: "var(--ok)" }}>
                      Like:{" "}
                    </span>
                    {likedList.join(", ")}
                  </p>
                )}
                {dislikedList.length > 0 && (
                  <p className="mt-1 text-[var(--text-soft)]">
                    <span className="font-medium" style={{ color: "var(--danger)" }}>
                      Avoid:{" "}
                    </span>
                    {dislikedList.join(", ")}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={() =>
                setStep(includeSketches ? "sketches" : "questions")
              }
              className="br-press br-btn-ghost inline-flex items-center gap-1 rounded-[8px] px-3 py-2 text-xs text-[var(--text-sec)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              Change
            </button>
            <button
              type="button"
              onClick={() =>
                onSubmit(
                  filledAnswers.map((a) => ({ decision: a.decision, text: a.text })),
                  traits
                )
              }
              className="br-press br-btn-primary inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[#08080a]"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={2.25} />
              Yes, that&apos;s right
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
