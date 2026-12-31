"use client";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  Minus,
  Pencil,
  Plus,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { useState } from "react";
import { DerivedProject } from "@/lib/schema";
import { LAYOUT_SKETCHES, LayoutSketch } from "@/lib/sketches";
import { ClientAnswer, Stance, TraitMap } from "./useProjectActions";
import { SketchWireframe } from "./VisualSketchCard";
import { StepHeading } from "./ui";

export interface ClientQuestion {
  decision: string;
  title: string;
  question: string;
  quickAnswers: string[];
  isConflict?: boolean;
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
        isConflict: Boolean(conflict),
      },
    ];
  });
}

type Card =
  | { kind: "question"; question: ClientQuestion }
  | { kind: "picture" }
  | { kind: "review" };

/** Friendly non-technical choices for yes/no & preset questions. */
const QUIZ_OPTIONS: Record<string, Array<{ label: string; hint?: string; value: string }>> = {
  hosting_accounts: [
    {
      label: "Yes, I already have both",
      hint: "Domain name & web hosting",
      value: "I already have both",
    },
    {
      label: "I have a domain name only",
      hint: "Need hosting set up",
      value: "I have a web address but no hosting",
    },
    {
      label: "No — please set both up for me",
      hint: "We’ll handle the setup",
      value: "Please set these up for me",
    },
  ],
  post_launch_support: [
    {
      label: "Yes — keep it updated for me",
      hint: "Ongoing edits & checks",
      value: "Yes, please include upkeep",
    },
    {
      label: "No — just hand it over with quick training",
      hint: "So you can edit it yourself",
      value: "Just hand it over with a short training",
    },
    {
      label: "No support needed after launch",
      value: "No ongoing support needed",
    },
  ],
  booking_mode: [
    {
      label: "Simple request form",
      hint: "People send a request, you reply to confirm",
      value: "A simple request form",
    },
    {
      label: "Live calendar with time slots",
      hint: "People pick open times themselves",
      value: "A live calendar with time slots",
    },
  ],
};

const BUDGET_PRESETS = [
  "Under ₹25,000",
  "₹25,000 – ₹50,000",
  "₹50,000 – ₹1,00,000",
  "₹1,00,000+",
];

const DEADLINE_PRESETS = [
  "Within 2 weeks",
  "End of next month",
  "No rush / flexible",
];

const PAGE_PRESETS = [
  { label: "1 page", count: "1" },
  { label: "3–5 pages", count: "5" },
  { label: "6–10 pages", count: "8" },
];

const SHORT_TEXT_DECISIONS = new Set(["approver", "content_owner", "deliverable"]);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatDateLabel(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return iso.trim();
  const idx = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (idx < 0 || idx > 11 || day < 1 || day > 31) return iso.trim();
  return `${day} ${MONTHS[idx]} ${m[1]}`;
}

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
    ...(includeSketches ? [{ kind: "picture" as const }] : []),
    { kind: "review" },
  ];

  const [at, setAt] = useState(0);
  const [forward, setForward] = useState(true);
  const [fixing, setFixing] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [traits, setTraits] = useState<TraitMap>({});
  const [pickedSketchId, setPickedSketchId] = useState<string | null>(null);
  const [showAllTraits, setShowAllTraits] = useState(false);

  const card = cards[at];
  const last = cards.length - 1;

  function go(to: number) {
    setForward(to > at);
    setAt(to);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function next() {
    go(fixing ? last : at + 1);
    setFixing(false);
  }

  function fix(index: number) {
    setFixing(true);
    go(index);
  }

  function setAnswer(decision: string, value: string) {
    setAnswers((p) => ({ ...p, [decision]: value }));
  }

  function pickSketch(sketch: LayoutSketch) {
    if (pickedSketchId === sketch.id) {
      setPickedSketchId(null);
      setTraits((p) => ({ ...p, [sketch.id]: {} }));
      return;
    }
    setPickedSketchId(sketch.id);
    // Pre-mark the chosen layout's traits as starting points (client can toggle any off honestly)
    const prefilled: Record<string, Stance> = {};
    for (const t of sketch.traits) prefilled[t.id] = "like";
    setTraits((prev) => {
      const nextMap: TraitMap = { ...prev };
      // Clear auto-selected marks on other sketches so only chosen traits lead
      for (const s of LAYOUT_SKETCHES) {
        if (s.id !== sketch.id && pickedSketchId === s.id) nextMap[s.id] = {};
      }
      nextMap[sketch.id] = prefilled;
      return nextMap;
    });
  }

  function toggleTrait(sketchId: string, traitId: string, target: Stance) {
    setTraits((p) => {
      const current = p[sketchId]?.[traitId] ?? "neutral";
      const nextStance: Stance = current === target ? "neutral" : target;
      return {
        ...p,
        [sketchId]: {
          ...(p[sketchId] ?? {}),
          [traitId]: nextStance,
        },
      };
    });
  }

  const given = questions
    .map((q) => ({ ...q, text: (answers[q.decision] ?? "").trim() }))
    .filter((q) => q.text);

  const marks = LAYOUT_SKETCHES.flatMap((s) =>
    s.traits.map((t) => ({ ...t, sketchId: s.id, stance: traits[s.id]?.[t.id] ?? "neutral" }))
  );
  const likes = marks.filter((m) => m.stance === "like").map((m) => m.label);
  const avoids = marks.filter((m) => m.stance === "dislike").map((m) => m.label);
  const nothing = given.length + likes.length + avoids.length === 0;

  const hasAnswer =
    card.kind === "question" && Boolean(answers[card.question.decision]?.trim());
  const hasVisualPick = Boolean(pickedSketchId) || likes.length + avoids.length > 0;
  const pickedSketch = LAYOUT_SKETCHES.find((s) => s.id === pickedSketchId) ?? null;

  return (
    <div className="mx-auto w-full max-w-[48rem]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium text-soft">{projectTitle}</p>
        <p className="text-xs text-dim">
          {card.kind === "review" ? "Final review" : `Step ${at + 1} of ${cards.length}`}
        </p>
      </div>

      <div className="mt-2.5 flex gap-1.5" aria-hidden="true">
        {cards.map((_, i) => (
          <span
            key={i}
            className={`h-1.5 flex-1 rounded-full transition-colors duration-200 ${
              i <= at ? "bg-accent" : "bg-raised"
            }`}
          />
        ))}
      </div>

      <div key={at} className={`mt-7 ${forward ? "enter-next" : "enter-back"}`}>
        {/* QUIZ QUESTION CARD */}
        {card.kind === "question" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              next();
            }}
          >
            <p className="text-xs font-medium text-accent">{card.question.title}</p>
            <StepHeading>
              <span className="mt-1 block">{card.question.question}</span>
            </StepHeading>

            <div className="mt-5">
              <QuizField
                question={card.question}
                value={answers[card.question.decision] ?? ""}
                onChange={(val) => setAnswer(card.question.decision, val)}
              />
            </div>

            <NavButtons
              onBack={at > 0 && !fixing ? () => go(at - 1) : undefined}
              label={fixing ? "Save change" : hasAnswer ? "Next" : "Not sure — skip"}
              strong={hasAnswer || fixing}
            />
          </form>
        )}

        {/* SINGLE-SCREEN 3-UP VISUAL PICKER */}
        {card.kind === "picture" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              next();
            }}
          >
            <p className="text-xs font-medium text-accent">Visual style</p>
            <StepHeading>
              <span className="mt-1 block">Which layout feels closest?</span>
            </StepHeading>
            <p className="mt-2 text-soft">
              Tap one rough layout below. These are simple wireframes, not the final design.
            </p>

            {/* 3 sketches side by side on tablet/desktop, crisp stack on phones */}
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {LAYOUT_SKETCHES.map((sketch) => {
                const selected = pickedSketchId === sketch.id;
                return (
                  <button
                    key={sketch.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => pickSketch(sketch)}
                    className={`br-press group relative flex flex-col overflow-hidden rounded-xl border p-2.5 text-left ${
                      selected
                        ? "border-accent bg-[var(--accent-soft)]"
                        : "border-line bg-panel hover:border-[var(--line-strong)]"
                    }`}
                  >
                    <div className="aspect-[7/4] w-full overflow-hidden rounded-lg bg-paper">
                      <SketchWireframe variant={sketch.variant} />
                    </div>
                    <div className="mt-2.5 flex items-start justify-between gap-2 px-0.5">
                      <span className="min-w-0">
                        <span className="block text-[14px] font-semibold text-text">
                          {sketch.name}
                        </span>
                        <span className="mt-0.5 block text-xs leading-snug text-dim">
                          {sketch.summary}
                        </span>
                      </span>
                      <span
                        className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border ${
                          selected
                            ? "border-accent bg-accent text-on-accent"
                            : "border-line bg-bg"
                        }`}
                      >
                        {selected && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Transparent trait confirmation pills for chosen layout */}
            {pickedSketch && (
              <div className="br-view-enter mt-5 rounded-xl border border-line bg-panel p-4">
                <p className="text-xs font-medium text-soft">
                  We&rsquo;ll note these traits from &ldquo;{pickedSketch.name}&rdquo; — tap any to switch or turn off:
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {pickedSketch.traits.map((t) => {
                    const stance = traits[pickedSketch.id]?.[t.id] ?? "neutral";
                    return (
                      <div
                        key={t.id}
                        className="inline-flex items-center gap-1 rounded-full border border-line bg-bg px-2.5 py-1 text-xs"
                      >
                        <span className="pr-1 text-soft">{t.label}</span>
                        <button
                          type="button"
                          aria-label={`Like ${t.label}`}
                          aria-pressed={stance === "like"}
                          onClick={() => toggleTrait(pickedSketch.id, t.id, "like")}
                          className={`grid h-6 w-6 place-items-center rounded-full ${
                            stance === "like"
                              ? "bg-ok-bg text-ok"
                              : "text-dim hover:text-text"
                          }`}
                        >
                          <ThumbsUp size={12} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Avoid ${t.label}`}
                          aria-pressed={stance === "dislike"}
                          onClick={() => toggleTrait(pickedSketch.id, t.id, "dislike")}
                          className={`grid h-6 w-6 place-items-center rounded-full ${
                            stance === "dislike"
                              ? "bg-clash-bg text-clash"
                              : "text-dim hover:text-text"
                          }`}
                        >
                          <ThumbsDown size={12} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Optional granular Like/Avoid mode across all 3 sketches */}
            <div className="mt-4">
              <button
                type="button"
                aria-expanded={showAllTraits}
                onClick={() => setShowAllTraits((v) => !v)}
                className="text-xs font-medium text-dim underline underline-offset-4 hover:text-text"
              >
                {showAllTraits
                  ? "Hide individual trait list"
                  : "Or mix and match specific traits across all 3 layouts"}
              </button>

              {showAllTraits && (
                <div className="br-view-enter mt-3 space-y-3 rounded-xl border border-line bg-panel p-4">
                  {LAYOUT_SKETCHES.map((sketch) => (
                    <div key={sketch.id}>
                      <p className="mb-1.5 text-xs font-semibold text-text">
                        {sketch.name}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {sketch.traits.map((t) => {
                          const stance = traits[sketch.id]?.[t.id] ?? "neutral";
                          return (
                            <div
                              key={t.id}
                              className="inline-flex items-center gap-1 rounded-full border border-line bg-bg px-2.5 py-1 text-xs"
                            >
                              <span className="pr-1 text-soft">{t.label}</span>
                              <button
                                type="button"
                                aria-label={`Like ${t.label}`}
                                aria-pressed={stance === "like"}
                                onClick={() => toggleTrait(sketch.id, t.id, "like")}
                                className={`grid h-6 w-6 place-items-center rounded-full ${
                                  stance === "like"
                                    ? "bg-ok-bg text-ok"
                                    : "text-dim hover:text-text"
                                }`}
                              >
                                <ThumbsUp size={12} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Avoid ${t.label}`}
                                aria-pressed={stance === "dislike"}
                                onClick={() => toggleTrait(sketch.id, t.id, "dislike")}
                                className={`grid h-6 w-6 place-items-center rounded-full ${
                                  stance === "dislike"
                                    ? "bg-clash-bg text-clash"
                                    : "text-dim hover:text-text"
                                }`}
                              >
                                <ThumbsDown size={12} aria-hidden="true" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <NavButtons
              onBack={at > 0 && !fixing ? () => go(at - 1) : undefined}
              label={fixing ? "Save change" : hasVisualPick ? "Review answers" : "Skip style pick"}
              strong={hasVisualPick || fixing}
            />
          </form>
        )}

        {/* REVIEW & SEND */}
        {card.kind === "review" && (
          <div>
            <StepHeading>Quick check before you send</StepHeading>
            <p className="mt-2 text-soft">
              Nothing is sent until you tap the button below.
            </p>
            <ul className="mt-5 divide-y divide-line border-y border-line">
              {questions.map((q, i) => {
                const text = (answers[q.decision] ?? "").trim();
                return (
                  <li key={q.decision} className="flex items-start gap-3 py-3.5">
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs text-dim">{q.title}</span>
                      <span className={`mt-0.5 block break-words whitespace-pre-wrap text-[15px] ${text ? "text-text" : "text-dim"}`}>
                        {text || "Skipped"}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => fix(i)}
                      className="btn btn-quiet shrink-0 text-sm"
                      aria-label={`${text ? "Change" : "Answer"}: ${q.title}`}
                    >
                      <Pencil size={16} aria-hidden="true" />
                      {text ? "Change" : "Answer"}
                    </button>
                  </li>
                );
              })}
              {includeSketches && (
                <li className="flex items-start gap-3 py-3.5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-dim">Visual style</span>
                    {likes.length > 0 && (
                      <span className="mt-0.5 block text-[14.5px] text-text">
                        Keep: {likes.join(", ")}
                      </span>
                    )}
                    {avoids.length > 0 && (
                      <span className="mt-0.5 block text-[14.5px] text-soft">
                        Avoid: {avoids.join(", ")}
                      </span>
                    )}
                    {likes.length + avoids.length === 0 && (
                      <span className="mt-0.5 block text-[14.5px] text-dim">
                        Skipped
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => fix(questions.length)}
                    className="btn btn-quiet shrink-0 text-sm"
                    aria-label="Change: Visual style"
                  >
                    <Pencil size={16} aria-hidden="true" />
                    Change
                  </button>
                </li>
              )}
            </ul>

            <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={() => go(at - 1)}
                disabled={at === 0}
                className="btn btn-quiet sm:-ml-3"
              >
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
                className="btn btn-main min-h-13"
              >
                <Check size={20} aria-hidden="true" />
                Send my answers
              </button>
            </div>
            {nothing && (
              <p className="mt-3 text-note text-dim sm:text-right">
                Answer at least one question to send.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Renders the easiest non-technical input for each decision type:
 * - Conflict: 2 big choice cards + custom option
 * - Yes/No & preset choice: quiz option cards + optional note
 * - Budget: Exact amount vs Range toggle + quick tap presets
 * - Pages: +/- numeric stepper + quick presets + optional page names
 * - Deadline: Native date picker + quick flexibility chips
 * - Short text: Clean single-line input + quick options
 * - Descriptive: Comfortable long-answer textarea + quick options
 */
function QuizField({
  question,
  value,
  onChange,
}: {
  question: ClientQuestion;
  value: string;
  onChange: (next: string) => void;
}) {
  const id = question.decision;

  // Conflict: big side-by-side cards
  if (question.isConflict && question.quickAnswers.length >= 2) {
    const isCustom =
      Boolean(value) && !question.quickAnswers.includes(value);
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {question.quickAnswers.slice(0, 2).map((opt) => {
            const active = value === opt;
            return (
              <button
                key={opt}
                type="button"
                aria-pressed={active}
                onClick={() => onChange(active ? "" : opt)}
                className={`br-press flex min-h-14 items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left text-[15.5px] font-medium ${
                  active
                    ? "border-accent bg-[var(--accent-soft)] text-text"
                    : "border-line bg-panel text-soft hover:border-[var(--line-strong)]"
                }`}
              >
                <span>{opt}</span>
                {active && <Check size={18} className="shrink-0 text-accent" strokeWidth={2.5} />}
              </button>
            );
          })}
        </div>
        <input
          type="text"
          value={isCustom ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Or type something else"
          aria-label="Other answer"
          className="field bg-panel"
        />
      </div>
    );
  }

  // Yes / No / Quiz choices
  const quizOpts = QUIZ_OPTIONS[id];
  if (quizOpts) {
    const isCustom = Boolean(value) && !quizOpts.some((o) => o.value === value);
    return (
      <div className="space-y-2.5">
        {quizOpts.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(active ? "" : opt.value)}
              className={`br-press flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left ${
                active
                  ? "border-accent bg-[var(--accent-soft)]"
                  : "border-line bg-panel hover:border-[var(--line-strong)]"
              }`}
            >
              <span>
                <span className="block text-[15.5px] font-medium text-text">
                  {opt.label}
                </span>
                {opt.hint && (
                  <span className="block text-xs text-dim">{opt.hint}</span>
                )}
              </span>
              <span
                className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${
                  active
                    ? "border-accent bg-accent text-on-accent"
                    : "border-line bg-bg"
                }`}
              >
                {active && <Check size={12} strokeWidth={3} aria-hidden="true" />}
              </span>
            </button>
          );
        })}
        <input
          type="text"
          value={isCustom ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Or write a quick note (optional)"
          aria-label="Other answer"
          className="field mt-1 bg-panel"
        />
      </div>
    );
  }

  // Budget: Exact amount vs Range + easy presets
  if (id === "budget") {
    return <BudgetQuizInput value={value} onChange={onChange} />;
  }

  // Pages: numeric +/- stepper + quick presets + optional names
  if (id === "pages") {
    return <PagesQuizInput value={value} onChange={onChange} />;
  }

  // Deadline: native date picker + quick pills
  if (id === "deadline") {
    return <DeadlineQuizInput value={value} onChange={onChange} />;
  }

  // Short text input + quick tap pills
  if (SHORT_TEXT_DECISIONS.has(id)) {
    return (
      <div className="space-y-3">
        {question.quickAnswers.length > 0 && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {question.quickAnswers.map((opt) => {
              const active = value === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange(active ? "" : opt)}
                  className={`br-press flex min-h-12 items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-[14.5px] ${
                    active
                      ? "border-accent bg-[var(--accent-soft)] font-medium text-text"
                      : "border-line bg-panel text-soft hover:border-[var(--line-strong)]"
                  }`}
                >
                  <span>{opt}</span>
                  {active && <Check size={16} className="shrink-0 text-accent" strokeWidth={2.5} />}
                </button>
              );
            })}
          </div>
        )}
        <input
          id="client-answer"
          type="text"
          value={value}
          maxLength={400}
          onChange={(e) => onChange(e.target.value)}
          placeholder={
            id === "approver"
              ? "Type a name (e.g. Dr. Nair)"
              : id === "content_owner"
                ? "Who will send them, and roughly when?"
                : "Type your answer"
          }
          className="field bg-panel"
        />
      </div>
    );
  }

  // Descriptive / long-answer question
  return (
    <div className="space-y-3">
      {question.quickAnswers.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {question.quickAnswers.map((opt) => {
            const active = value === opt;
            return (
              <button
                key={opt}
                type="button"
                aria-pressed={active}
                onClick={() => onChange(active ? "" : opt)}
                className={`br-press min-h-11 rounded-xl border px-3.5 py-2 text-left text-[14px] ${
                  active
                    ? "border-accent bg-[var(--accent-soft)] font-medium text-text"
                    : "border-line bg-panel text-soft hover:border-[var(--line-strong)]"
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>
      )}
      <textarea
        id="client-answer"
        rows={4}
        maxLength={2000}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Write as much or as little as you like…"
        className="field resize-y bg-panel"
      />
    </div>
  );
}

function BudgetQuizInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const [mode, setMode] = useState<"exact" | "range">(() =>
    /[–-]/.test(value) && !BUDGET_PRESETS.includes(value) ? "range" : "exact"
  );
  const [exact, setExact] = useState(() =>
    !/[–-]/.test(value) && !BUDGET_PRESETS.includes(value)
      ? value.replace(/^₹\s*/, "")
      : ""
  );
  const [minVal, setMinVal] = useState("");
  const [maxVal, setMaxVal] = useState("");

  function updateRange(nextMin: string, nextMax: string) {
    setMinVal(nextMin);
    setMaxVal(nextMax);
    const a = nextMin.trim();
    const b = nextMax.trim();
    if (a && b) onChange(`₹${a} – ₹${b}`);
    else if (a) onChange(`From ₹${a}`);
    else if (b) onChange(`Up to ₹${b}`);
    else onChange("");
  }

  return (
    <div className="space-y-4">
      {/* Quick tap ranges */}
      <div className="grid grid-cols-2 gap-2">
        {BUDGET_PRESETS.map((preset) => {
          const active = value === preset;
          return (
            <button
              key={preset}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setExact("");
                setMinVal("");
                setMaxVal("");
                onChange(active ? "" : preset);
              }}
              className={`br-press min-h-12 rounded-xl border px-3 py-2.5 text-[14.5px] font-medium ${
                active
                  ? "border-accent bg-[var(--accent-soft)] text-text"
                  : "border-line bg-panel text-soft hover:border-[var(--line-strong)]"
              }`}
            >
              {preset}
            </button>
          );
        })}
      </div>

      {/* Exact vs Range toggle */}
      <div className="rounded-xl border border-line bg-panel p-4">
        <div className="mb-3 inline-flex rounded-lg border border-line bg-bg p-0.5 text-xs font-medium">
          <button
            type="button"
            onClick={() => setMode("exact")}
            className={`rounded-md px-3 py-1.5 transition-colors ${
              mode === "exact" ? "bg-raised text-text" : "text-dim hover:text-text"
            }`}
          >
            Exact amount
          </button>
          <button
            type="button"
            onClick={() => setMode("range")}
            className={`rounded-md px-3 py-1.5 transition-colors ${
              mode === "range" ? "bg-raised text-text" : "text-dim hover:text-text"
            }`}
          >
            Custom range
          </button>
        </div>

        {mode === "exact" ? (
          <div className="flex items-center overflow-hidden rounded-lg border border-line bg-bg focus-within:border-accent">
            <span className="border-r border-line px-3.5 py-2.5 text-dim">₹</span>
            <input
              type="text"
              inputMode="numeric"
              value={exact}
              aria-label="Exact budget amount"
              onChange={(e) => {
                const v = e.target.value;
                setExact(v);
                onChange(v.trim() ? `₹${v.trim().replace(/^₹\s*/, "")}` : "");
              }}
              placeholder="e.g. 45,000"
              className="w-full min-w-0 bg-transparent px-3 py-2.5 text-[15.5px] text-text placeholder:text-dim focus:outline-none"
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex items-center overflow-hidden rounded-lg border border-line bg-bg focus-within:border-accent">
              <span className="border-r border-line px-2.5 py-2.5 text-xs text-dim">
                From ₹
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={minVal}
                aria-label="Minimum budget"
                onChange={(e) => updateRange(e.target.value, maxVal)}
                placeholder="30,000"
                className="w-full min-w-0 bg-transparent px-2.5 py-2.5 text-[15px] text-text placeholder:text-dim focus:outline-none"
              />
            </div>
            <div className="flex items-center overflow-hidden rounded-lg border border-line bg-bg focus-within:border-accent">
              <span className="border-r border-line px-2.5 py-2.5 text-xs text-dim">
                To ₹
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={maxVal}
                aria-label="Maximum budget"
                onChange={(e) => updateRange(minVal, e.target.value)}
                placeholder="55,000"
                className="w-full min-w-0 bg-transparent px-2.5 py-2.5 text-[15px] text-text placeholder:text-dim focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function PagesQuizInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const initialCount = /^(\d+)/.exec(value)?.[1] ?? "";
  const initialNames = value.includes(":") ? value.split(":").slice(1).join(":").trim() : "";
  const [count, setCount] = useState(initialCount);
  const [names, setNames] = useState(initialNames);

  function commit(nextCount: string, nextNames: string) {
    setCount(nextCount);
    setNames(nextNames);
    const n = Number(nextCount);
    if (nextCount && Number.isInteger(n) && n >= 1) {
      const base = n === 1 ? "1 page" : `${n} pages`;
      onChange(nextNames.trim() ? `${base}: ${nextNames.trim()}` : base);
    } else if (nextNames.trim()) {
      onChange(nextNames.trim());
    } else {
      onChange("");
    }
  }

  function step(delta: number) {
    const current = Number(count) || 0;
    const next = Math.max(1, Math.min(100, current + delta));
    commit(String(next), names);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {PAGE_PRESETS.map((p) => {
          const active = count === p.count && !names;
          return (
            <button
              key={p.label}
              type="button"
              aria-pressed={active}
              onClick={() => commit(active ? "" : p.count, "")}
              className={`br-press min-h-11 rounded-xl border px-4 py-2 text-[14.5px] font-medium ${
                active
                  ? "border-accent bg-[var(--accent-soft)] text-text"
                  : "border-line bg-panel text-soft hover:border-[var(--line-strong)]"
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <div className="rounded-xl border border-line bg-panel p-4">
        <label htmlFor="client-pages-count" className="block text-xs font-medium text-dim">
          Exact number of pages
        </label>
        <div className="mt-2 inline-flex items-center gap-2">
          <button
            type="button"
            aria-label="Decrease pages"
            onClick={() => step(-1)}
            className="br-press grid h-11 w-11 place-items-center rounded-lg border border-line bg-bg text-text hover:border-[var(--line-strong)]"
          >
            <Minus size={18} aria-hidden="true" />
          </button>
          <input
            id="client-pages-count"
            type="number"
            min={1}
            max={100}
            value={count}
            onChange={(e) => commit(e.target.value, names)}
            placeholder="0"
            className="h-11 w-20 rounded-lg border border-line bg-bg text-center text-[17px] font-semibold tabular-nums text-text focus:border-accent focus:outline-none"
          />
          <button
            type="button"
            aria-label="Increase pages"
            onClick={() => step(1)}
            className="br-press grid h-11 w-11 place-items-center rounded-lg border border-line bg-bg text-text hover:border-[var(--line-strong)]"
          >
            <Plus size={18} aria-hidden="true" />
          </button>
        </div>

        <input
          type="text"
          value={names}
          onChange={(e) => commit(count, e.target.value)}
          placeholder="Page names if you know them (optional: Home, Services, Contact)"
          aria-label="Page names"
          className="field mt-3 bg-bg"
        />
      </div>
    </div>
  );
}

function DeadlineQuizInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const [iso, setIso] = useState("");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {DEADLINE_PRESETS.map((preset) => {
          const active = value === preset;
          return (
            <button
              key={preset}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setIso("");
                onChange(active ? "" : preset);
              }}
              className={`br-press min-h-11 rounded-xl border px-4 py-2 text-[14.5px] font-medium ${
                active
                  ? "border-accent bg-[var(--accent-soft)] text-text"
                  : "border-line bg-panel text-soft hover:border-[var(--line-strong)]"
              }`}
            >
              {preset}
            </button>
          );
        })}
      </div>

      <div className="rounded-xl border border-line bg-panel p-4">
        <label htmlFor="client-deadline-date" className="block text-xs font-medium text-dim">
          Or pick a specific date
        </label>
        <input
          id="client-deadline-date"
          type="date"
          value={iso}
          onChange={(e) => {
            const v = e.target.value;
            setIso(v);
            onChange(v ? formatDateLabel(v) : "");
          }}
          className="mt-2 h-11 w-full max-w-[230px] rounded-lg border border-line bg-bg px-3 text-[15px] text-text focus:border-accent focus:outline-none"
          style={{ colorScheme: "dark" }}
        />
      </div>
    </div>
  );
}

function NavButtons({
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
      <button
        type="submit"
        className={`btn min-h-13 ${strong ? "btn-main" : "btn-second"}`}
      >
        {label}
        <ArrowRight size={20} aria-hidden="true" />
      </button>
    </div>
  );
}
