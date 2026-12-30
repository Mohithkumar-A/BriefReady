"use client";

import { ArrowLeft, ArrowRight, Check, Pencil } from "lucide-react";
import { useRef, useState } from "react";
import { DerivedProject } from "@/lib/schema";
import { LAYOUT_SKETCHES } from "@/lib/sketches";
import { ClientAnswer, Stance, TraitMap } from "./useProjectActions";
import { VisualSketchCard } from "./VisualSketchCard";
import { QuickAnswers, StepHeading } from "./ui";

export interface ClientQuestion {
  decision: string;
  title: string;
  question: string;
  quickAnswers: string[];
}

/** Only the questions go to the client, never the message, notes or status. */
export function clientQuestions(derived: DerivedProject, ids: string[]): ClientQuestion[] {
  return ids.flatMap((id) => {
    const d = derived.decisions.find((x) => x.id === id);
    if (!d) return [];
    const open = derived.openQuestions.find((q) => q.decision === id);
    const conflict =
      d.conflict && !d.conflict.resolved && !d.conflict.acrossTopics ? d.conflict : null;
    return [
      {
        decision: id,
        title: d.title,
        question: open?.question ?? d.preparedQuestion,
        quickAnswers: conflict
          ? [conflict.findingA.quote, conflict.findingB.quote]
          : d.clientAnswers,
      },
    ];
  });
}

type Card =
  | { kind: "question"; question: ClientQuestion }
  | { kind: "picture"; index: number }
  | { kind: "review" };

export function ClientPortal({
  projectTitle,
  questions,
  includeSketches,
  onSubmit,
}: {
  projectTitle: string;
  questions: ClientQuestion[];
  includeSketches: boolean;
  onSubmit: (answers: ClientAnswer[], traits: TraitMap) => void;
}) {
  const cards: Card[] = [
    ...questions.map((question): Card => ({ kind: "question", question })),
    ...(includeSketches
      ? LAYOUT_SKETCHES.map((_, index): Card => ({ kind: "picture", index }))
      : []),
    { kind: "review" },
  ];
  const [at, setAt] = useState(0);
  const [forward, setForward] = useState(true);
  /** Set when one answer is being changed, to return straight to the review. */
  const [fixing, setFixing] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [traits, setTraits] = useState<TraitMap>({});
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const card = cards[at];
  const last = cards.length - 1;

  function go(to: number) {
    setForward(to > at);
    setAt(to);
  }

  function next() {
    go(fixing ? last : at + 1);
    setFixing(false);
  }

  function fix(index: number) {
    setFixing(true);
    go(index);
  }

  const given = questions
    .map((q) => ({ ...q, text: (answers[q.decision] ?? "").trim() }))
    .filter((q) => q.text);
  const marks = LAYOUT_SKETCHES.flatMap((s) =>
    s.traits.map((t) => ({ ...t, stance: traits[s.id]?.[t.id] ?? "neutral" }))
  );
  const likes = marks.filter((m) => m.stance === "like").map((m) => m.label);
  const avoids = marks.filter((m) => m.stance === "dislike").map((m) => m.label);
  const nothing = given.length + likes.length + avoids.length === 0;
  const hasText =
    card.kind === "question" && Boolean(answers[card.question.decision]?.trim());
  const hasMark =
    card.kind === "picture" &&
    Object.values(traits[LAYOUT_SKETCHES[card.index].id] ?? {}).some((s) => s !== "neutral");

  return (
    <div className="mx-auto w-full max-w-[44rem]">
      <p className="text-soft">{projectTitle}</p>
      <div className="mt-3 flex gap-1.5" aria-hidden="true">
        {cards.map((_, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= at ? "bg-accent" : "bg-raised"}`} />
        ))}
      </div>
      <p className="mt-2 text-note text-dim">
        {card.kind === "review" ? "Last step" : `Step ${at + 1} of ${cards.length}`}
      </p>

      <div key={at} className={`mt-7 ${forward ? "enter-next" : "enter-back"}`}>
        {card.kind === "question" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              next();
            }}
          >
            <StepHeading>
              <label htmlFor="client-answer">{card.question.question}</label>
            </StepHeading>
            <textarea
              ref={boxRef}
              id="client-answer"
              name="client-answer"
              rows={3}
              maxLength={2000}
              value={answers[card.question.decision] ?? ""}
              onChange={(e) =>
                setAnswers((p) => ({ ...p, [card.question.decision]: e.target.value }))
              }
              placeholder="Type your answer"
              className="field mt-5 resize-y bg-panel"
            />
            {!hasText && (
              <QuickAnswers
                options={card.question.quickAnswers}
                onPick={(text) => {
                  setAnswers((p) => ({ ...p, [card.question.decision]: text }));
                  boxRef.current?.focus();
                }}
              />
            )}
            <Buttons
              onBack={at > 0 && !fixing ? () => go(at - 1) : undefined}
              label={fixing ? "Done" : hasText ? "Next" : "I am not sure, skip"}
              strong={hasText || fixing}
            />
          </form>
        )}

        {card.kind === "picture" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              next();
            }}
          >
            <StepHeading>{LAYOUT_SKETCHES[card.index].name}</StepHeading>
            <p className="mt-2 mb-5 text-soft">
              A rough layout, picture {card.index + 1} of {LAYOUT_SKETCHES.length}. Mark only what you
              feel strongly about.
            </p>
            <VisualSketchCard
              sketch={LAYOUT_SKETCHES[card.index]}
              stances={traits[LAYOUT_SKETCHES[card.index].id] ?? {}}
              onMark={(traitId: string, stance: Stance) => {
                const id = LAYOUT_SKETCHES[card.index].id;
                setTraits((p) => ({ ...p, [id]: { ...p[id], [traitId]: stance } }));
              }}
            />
            <Buttons
              onBack={at > 0 && !fixing ? () => go(at - 1) : undefined}
              label={fixing ? "Done" : hasMark ? "Next" : "Skip this picture"}
              strong={hasMark || fixing}
            />
          </form>
        )}

        {card.kind === "review" && (
          <div>
            <StepHeading>Did we get this right?</StepHeading>
            <p className="mt-2 text-soft">Nothing is sent until you confirm.</p>
            <ul className="mt-5 divide-y divide-line border-y border-line">
              {questions.map((q, i) => {
                const text = (answers[q.decision] ?? "").trim();
                return (
                  <li key={q.decision} className="flex items-start gap-3 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block text-note text-dim">{q.title}</span>
                      <span className={`block break-words whitespace-pre-wrap ${text ? "" : "text-dim"}`}>
                        {text || "Skipped"}
                      </span>
                    </span>
                    <button type="button" onClick={() => fix(i)} className="btn btn-quiet" aria-label={`${text ? "Change" : "Answer"}: ${q.title}`}>
                      <Pencil size={17} aria-hidden="true" />
                      {text ? "Change" : "Answer"}
                    </button>
                  </li>
                );
              })}
              {includeSketches && (
                <li className="flex items-start gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-note text-dim">Look</span>
                    {likes.length > 0 && <span className="block">You like: {likes.join(", ")}</span>}
                    {avoids.length > 0 && <span className="block">Avoid: {avoids.join(", ")}</span>}
                    {likes.length + avoids.length === 0 && (
                      <span className="block text-dim">Nothing marked</span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => go(questions.length)}
                    className="btn btn-quiet"
                    aria-label="Change: Look"
                  >
                    <Pencil size={17} aria-hidden="true" />
                    Change
                  </button>
                </li>
              )}
            </ul>
            <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
              <button type="button" onClick={() => go(at - 1)} disabled={at === 0} className="btn btn-quiet sm:-ml-3">
                <ArrowLeft size={18} aria-hidden="true" />
                Back
              </button>
              <button
                type="button"
                disabled={nothing}
                onClick={() =>
                  onSubmit(
                    given.map((a) => ({ decision: a.decision, text: a.text })),
                    traits
                  )
                }
                className="btn btn-main"
              >
                <Check size={20} aria-hidden="true" />
                Yes, send my answers
              </button>
            </div>
            {nothing && (
              <p className="mt-3 text-note text-dim sm:text-right">Answer at least one question to send.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Buttons({
  onBack,
  label,
  strong,
}: {
  onBack?: () => void;
  label: string;
  strong: boolean;
}) {
  return (
    <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
      {onBack ? (
        <button type="button" onClick={onBack} className="btn btn-quiet sm:-ml-3">
          <ArrowLeft size={18} aria-hidden="true" />
          Back
        </button>
      ) : (
        <span />
      )}
      <button type="submit" className={`btn min-h-13 ${strong ? "btn-main" : "btn-second"}`}>
        {label}
        <ArrowRight size={20} aria-hidden="true" />
      </button>
    </div>
  );
}
