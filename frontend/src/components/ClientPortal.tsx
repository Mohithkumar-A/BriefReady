"use client";

import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import React, { useState } from "react";
import { LAYOUT_SKETCHES } from "@/lib/sketches";
import { VisualSketchCard } from "./VisualSketchCard";

type ClientStep = "questions" | "sketches" | "readback";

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
  const orderedSteps: ClientStep[] = [
    ...(questions.length > 0 ? (["questions"] as const) : []),
    ...(includeSketches ? (["sketches"] as const) : []),
    "readback",
  ];

  const [step, setStep] = useState<ClientStep>(orderedSteps[0]);
  const [dir, setDir] = useState<"forward" | "back">("forward");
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

  const stepIdx = orderedSteps.indexOf(step);
  const progress = (stepIdx + 1) / orderedSteps.length;

  function goTo(next: ClientStep) {
    const nextIdx = orderedSteps.indexOf(next);
    setDir(nextIdx >= stepIdx ? "forward" : "back");
    setStep(next);
  }

  function handleMarkTrait(
    sketchId: string,
    traitId: string,
    stance: "like" | "dislike" | "neutral"
  ) {
    setTraits((prev) => ({
      ...prev,
      [sketchId]: { ...(prev[sketchId] ?? {}), [traitId]: stance },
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

  const slideClass = dir === "forward" ? "br-slide-forward" : "br-slide-back";

  return (
    <div className="mx-auto w-full max-w-[960px] overflow-hidden rounded-[16px] border border-[var(--border-strong)] bg-[var(--bg-panel)]">
      {/* GPU scaleX progress bar */}
      <div className="h-[2px] w-full bg-[var(--border)]">
        <div
          className="br-progress-fill h-full w-full bg-[var(--accent)]"
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>

      <div className="p-5 sm:p-7">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] pb-4">
          <h2 className="text-[18px] font-semibold text-[var(--text)]">
            {projectTitle}
          </h2>
          <span className="font-mono text-xs tabular-nums text-[var(--text-dim)]">
            {stepIdx + 1}/{orderedSteps.length}
          </span>
        </div>

        {step === "questions" && (
          <div key="questions" className={`${slideClass} mt-5 space-y-4`}>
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
                  placeholder="Your answer…"
                  className="mt-1.5 w-full resize-none rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-well)] px-3 py-2 text-[14px] text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent-ring)] focus:outline-none"
                />
              </div>
            ))}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() =>
                  goTo(includeSketches ? "sketches" : "readback")
                }
                className="br-press br-btn-primary inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[#08080a]"
              >
                {includeSketches ? "Next: sketches" : "Next: confirm"}
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>
          </div>
        )}

        {step === "sketches" && (
          <div key="sketches" className={`${slideClass} mt-5 space-y-4`}>
            <p className="text-[13.5px] text-[var(--text-sec)]">
              Mark traits you like or want to avoid.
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

            <div className="flex items-center justify-between pt-2">
              {questions.length > 0 ? (
                <button
                  type="button"
                  onClick={() => goTo("questions")}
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
                onClick={() => goTo("readback")}
                className="br-press br-btn-primary inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[#08080a]"
              >
                Next: confirm
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>
          </div>
        )}

        {step === "readback" && (
          <div key="readback" className={`${slideClass} mt-5 space-y-4`}>
            <p className="text-[14px] text-[var(--text-soft)]">
              Check your answers. Press <strong>Yes, that&apos;s right</strong> to confirm them.
            </p>

            <div className="space-y-3 rounded-[10px] bg-[var(--bg-well)] p-4">
              {filledAnswers.length === 0 ? (
                <p className="text-[13px] text-[var(--text-dim)]">
                  No written answers yet.
                </p>
              ) : (
                filledAnswers.map((a) => (
                  <div
                    key={a.decision}
                    className="border-b border-[var(--border)] pb-2.5 last:border-b-0 last:pb-0"
                  >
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

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() =>
                  goTo(includeSketches ? "sketches" : "questions")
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
                    filledAnswers.map((a) => ({
                      decision: a.decision,
                      text: a.text,
                    })),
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
    </div>
  );
}
