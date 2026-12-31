"use client";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Minus,
  Pencil,
  Phone,
  Plus,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LayoutSketch, sketchesById } from "@/lib/sketches";
import { amountOf, isReversedRange, todayIso } from "@/lib/answers";
import { useDraft } from "@/lib/drafts";
import { ClientAnswer, ClientQuestion } from "@/lib/wire";
import { SketchWireframe } from "./VisualSketchCard";
import { Spinner, StepHeading } from "./ui";

type Card =
  | { kind: "question"; question: ClientQuestion }
  | { kind: "picture" }
  | { kind: "review" };

interface OptionItem {
  label: string;
  hint?: string;
  value: string;
  recommended?: boolean;
}

/** Clean numbered options for choice-based questions (only genuinely standard picks marked Recommended). */
const OPTION_SETS: Record<string, OptionItem[]> = {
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
      hint: "We will handle the setup",
      value: "Please set these up for me",
    },
  ],
  post_launch_support: [
    {
      label: "Just hand it over with a short training",
      hint: "So you can update things yourself",
      value: "Just hand it over with a short training",
      recommended: true,
    },
    {
      label: "Yes, please include ongoing upkeep",
      hint: "Regular edits and checks",
      value: "Yes, please include upkeep",
    },
    {
      label: "No ongoing support needed",
      value: "No ongoing support needed",
    },
  ],
  booking_mode: [
    {
      label: "Simple request form",
      hint: "Visitors send a request, you confirm by reply",
      value: "A simple request form",
      recommended: true,
    },
    {
      label: "Live calendar with time slots",
      hint: "Visitors pick open times themselves",
      value: "A live calendar with time slots",
    },
  ],
  content_owner: [
    {
      label: "I will send all text and photos",
      hint: "Ready before design finishes",
      value: "I will send all text and photos",
      recommended: true,
    },
    {
      label: "I have photos but need help with the text",
      value: "I have photos but need help with the text",
    },
    {
      label: "Please write the text for me",
      value: "Please write the text for me",
    },
  ],
  definition_of_done: [
    {
      label: "When it is live and works on phones",
      hint: "Tested end-to-end before launch",
      value: "When it is live and works on phones",
      recommended: true,
    },
    {
      label: "When I have approved every page",
      value: "When I have approved every page",
    },
  ],
};

const RECOMMENDED_QUICK_TEXT: Record<string, string> = {
  booking_mode: "A simple request form",
  post_launch_support: "Just hand it over with a short training",
  definition_of_done: "When it is live and works on phones",
  content_owner: "I will send all text and photos",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatDateLabel(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return iso.trim();
  const idx = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (idx < 0 || idx > 11 || day < 1 || day > 31) return iso.trim();
  return `${day} ${MONTHS[idx]} ${m[1]}`;
}

function parseDateLabelToIso(label: string): string {
  const m = /^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/.exec(label.trim());
  if (!m) return "";
  const monthIdx = MONTHS.findIndex((x) => x.toLowerCase() === m[2].toLowerCase());
  if (monthIdx < 0) return "";
  return `${m[3]}-${String(monthIdx + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

function parseBudgetRange(val: string): { min: string; max: string } {
  const v = val.trim();
  if (!v) return { min: "", max: "" };
  const rangeMatch = /^₹\s*(.+?)\s*–\s*₹\s*(.+)$/.exec(v);
  if (rangeMatch) return { min: rangeMatch[1], max: rangeMatch[2] };
  const fromMatch = /^From\s*₹\s*(.+)$/i.exec(v);
  if (fromMatch) return { min: fromMatch[1], max: "" };
  const upToMatch = /^Up to\s*₹\s*(.+)$/i.exec(v);
  if (upToMatch) return { min: "", max: upToMatch[1] };
  return { min: "", max: "" };
}

function getOptionsForQuestion(question: ClientQuestion): OptionItem[] | null {
  if (question.isConflict && question.quickAnswers.length >= 2) {
    return question.quickAnswers.slice(0, 2).map((q) => ({ label: q, value: q }));
  }
  const preset = OPTION_SETS[question.decision];
  if (preset) return preset;
  if (question.quickAnswers.length > 0) {
    const rec = RECOMMENDED_QUICK_TEXT[question.decision];
    return question.quickAnswers.map((q) => ({
      label: q,
      value: q,
      recommended: Boolean(rec && q === rec),
    }));
  }
  return null;
}

export function ClientPortal({
  linkId,
  projectTitle,
  questions,
  sketchIds,
  onSubmit,
}: {
  linkId: string;
  projectTitle: string;
  questions: ClientQuestion[];
  sketchIds: string[];
  onSubmit: (answers: ClientAnswer[], callRequested: boolean) => Promise<void>;
}) {
  const sketches = sketchesById(sketchIds);
  const includeSketches = sketches.length > 0;
  const [sending, setSending] = useState(false);
  const cards: Card[] = [
    ...questions.map((question): Card => ({ kind: "question", question })),
    ...(includeSketches ? [{ kind: "picture" as const }] : []),
    { kind: "review" },
  ];

  const draft = `link.${linkId}`;
  const [savedAt, setAt] = useDraft(`${draft}.at`, 0);
  const at = Math.min(savedAt, cards.length - 1);
  const [forward, setForward] = useState(true);
  const [fixing, setFixing] = useState(false);
  const [answers, setAnswers] = useDraft<Record<string, string>>(`${draft}.answers`, {});
  const [pickedSketchId, setPickedSketchId] = useDraft<string | null>(`${draft}.sketch`, null);
  const [callRequested, setCallRequested] = useDraft(`${draft}.call`, false);

  const card = cards[at];
  const last = cards.length - 1;

  // Number keys 1-3 select a visual layout directly on the Visual style step
  useEffect(() => {
    if (card.kind !== "picture") return;
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const idx = Number(e.key) - 1;
      const chosen = sketchesById(sketchIds)[idx];
      if (chosen) {
        setPickedSketchId((prev) => (prev === chosen.id ? null : chosen.id));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [card.kind, setPickedSketchId, sketchIds]);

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

  function skipRestAndRequestCall() {
    setCallRequested(true);
    setFixing(false);
    go(last);
  }

  function setAnswer(decision: string, value: string) {
    setAnswers((p) => ({ ...p, [decision]: value }));
  }

  function pickSketch(sketch: LayoutSketch) {
    setPickedSketchId((prev) => (prev === sketch.id ? null : sketch.id));
  }

  const pickedSketch = sketches.find((s) => s.id === pickedSketchId) ?? null;
  const hasLookInQuestions = questions.some((q) => q.decision === "look_and_feel");

  // A joined question has two topics, each with its own answer.
  const topics = questions.flatMap((q, card) => [
    { decision: q.decision, title: q.title, card },
    ...(q.also ? [{ decision: q.also.id, title: q.also.title, card }] : []),
  ]);
  const given = topics
    .map((q) => ({ ...q, text: (answers[q.decision] ?? "").trim() }))
    .filter((q) => q.text);

  const totalItems = topics.length + (includeSketches ? 1 : 0);
  const answeredCount = given.length + (includeSketches && pickedSketch ? 1 : 0);
  const skippedCount = totalItems - answeredCount;

  const hasAnswer =
    card.kind === "question" &&
    [card.question.decision, card.question.also?.id].some((id) => id && answers[id]?.trim());
  const hasVisualPick = Boolean(pickedSketch);
  // Once everything is answered there is nothing left for a call.
  const wantsCall = callRequested && skippedCount > 0;

  async function send(requestCall: boolean) {
    if (sending) return;
    const out: ClientAnswer[] = given.map((a) => ({
      decision: a.decision,
      text: a.text,
    }));
    if (includeSketches && pickedSketch && !hasLookInQuestions) {
      out.push({
        decision: "look_and_feel",
        text: `Closest layout direction: ${pickedSketch.name} (not a final design)`,
      });
    }
    setSending(true);
    await onSubmit(out, requestCall);
    setSending(false);
  }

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
        {/* SINGLE-MODE QUESTION CARD */}
        {card.kind === "question" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              next();
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-accent">
                {card.question.also
                  ? `${card.question.title} + ${card.question.also.title.toLowerCase()}`
                  : card.question.title}
              </p>
              {!fixing && (
                <button
                  type="button"
                  onClick={skipRestAndRequestCall}
                  className="br-press inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-1.5 text-xs font-medium text-soft max-sm:min-h-11 hover:border-[var(--warn-border)] hover:text-accent"
                >
                  <Phone size={13} aria-hidden="true" />
                  Skip rest &amp; request a call
                </button>
              )}
            </div>
            <StepHeading>
              <span className="mt-2 block">{card.question.question}</span>
            </StepHeading>

            <div className="mt-5">
              {card.question.also ? (
                <TwoTopics
                  topics={[
                    { id: card.question.decision, title: card.question.title },
                    card.question.also,
                  ]}
                  answers={answers}
                  onChange={setAnswer}
                />
              ) : (
                <QuizField
                  question={card.question}
                  value={answers[card.question.decision] ?? ""}
                  onChange={(val) => setAnswer(card.question.decision, val)}
                />
              )}
            </div>

            <NavButtons
              onBack={at > 0 && !fixing ? () => go(at - 1) : undefined}
              label={fixing ? "Save change" : hasAnswer ? "Next" : "Skip"}
              strong={hasAnswer || fixing}
            />
          </form>
        )}

        {/* VISUAL LAYOUT PICKER ONLY (NO TAGWISE QUESTIONING) */}
        {card.kind === "picture" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              next();
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-accent">Visual style</p>
              {!fixing && (
                <button
                  type="button"
                  onClick={skipRestAndRequestCall}
                  className="br-press inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-1.5 text-xs font-medium text-soft max-sm:min-h-11 hover:border-[var(--warn-border)] hover:text-accent"
                >
                  <Phone size={13} aria-hidden="true" />
                  Skip rest &amp; request a call
                </button>
              )}
            </div>
            <StepHeading>
              <span className="mt-2 block">Which layout feels closest?</span>
            </StepHeading>
            <p className="mt-2 text-soft">
              Tap one rough layout. These are simple wireframes, not a final design.
            </p>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {sketches.map((sketch, idx) => {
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
                        <span className="flex items-center gap-1.5 text-[14px] font-semibold text-text">
                          <span className="text-xs font-medium tabular-nums text-dim">
                            {idx + 1}.
                          </span>
                          {sketch.name}
                        </span>
                        <span className="mt-0.5 block text-xs leading-snug text-dim">
                          {sketch.summary}
                        </span>
                        <span className="sr-only">{sketch.altDescription}</span>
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

            <NavButtons
              onBack={at > 0 && !fixing ? () => go(at - 1) : undefined}
              label={fixing ? "Save change" : hasVisualPick ? "Review answers" : "Skip"}
              strong={hasVisualPick || fixing}
            />
          </form>
        )}

        {/* FINAL REVIEW & CALL REQUEST SUMMARY */}
        {card.kind === "review" && (
          <div>
            <StepHeading>Quick check before you send</StepHeading>

            {/* Clear collected vs skipped summary + status banner */}
            <div
              className={`mt-4 rounded-xl border px-4 py-3.5 ${
                !wantsCall && skippedCount === 0
                  ? "border-[var(--ok-border)] bg-ok-bg"
                  : "border-[var(--warn-border)] bg-[var(--warn-bg)]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[14.5px] font-medium">
                  {!wantsCall && skippedCount === 0 ? (
                    <>
                      <CheckCircle2 size={18} className="shrink-0 text-ok" aria-hidden="true" />
                      <span className="text-ok">Everything looks clear — ready to send</span>
                    </>
                  ) : (
                    <>
                      <Phone size={17} className="shrink-0 text-accent" aria-hidden="true" />
                      <span className="text-text">
                        {wantsCall
                          ? skippedCount === totalItems
                            ? "No problem — we’ll cover everything on a quick call"
                            : `We’ll cover the remaining ${skippedCount} ${skippedCount === 1 ? "question" : "questions"} on a quick call`
                          : `${skippedCount} skipped — send now, or request a call for the rest`}
                      </span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-3 text-xs font-medium tabular-nums">
                  <span className="text-text">Answered: {answeredCount}</span>
                  <span className={skippedCount > 0 ? "text-accent" : "text-dim"}>
                    Skipped: {skippedCount}
                  </span>
                </div>
              </div>
            </div>

            <ul className="mt-5 divide-y divide-line border-y border-line">
              {topics.map((q) => {
                const text = (answers[q.decision] ?? "").trim();
                return (
                  <li key={q.decision} className="flex items-start gap-3 py-3.5">
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs text-dim">{q.title}</span>
                      {text ? (
                        <span className="mt-0.5 block break-words whitespace-pre-wrap text-[15px] text-text">
                          {text}
                        </span>
                      ) : (
                        <span className="mt-0.5 inline-flex items-center gap-1.5 text-[14px] text-dim">
                          {wantsCall ? "Will cover on call" : "Skipped"}
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => fix(q.card)}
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
                    {pickedSketch ? (
                      <span className="mt-0.5 block text-[15px] text-text">
                        {pickedSketch.name}
                      </span>
                    ) : (
                      <span className="mt-0.5 block text-[14px] text-dim">
                        {wantsCall ? "Will cover on call" : "Skipped"}
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => fix(questions.length)}
                    className="btn btn-quiet shrink-0 text-sm"
                    aria-label={`${pickedSketch ? "Change" : "Answer"}: Visual style`}
                  >
                    <Pencil size={16} aria-hidden="true" />
                    {pickedSketch ? "Change" : "Answer"}
                  </button>
                </li>
              )}
            </ul>

            <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={() => {
                  setCallRequested(false);
                  go(at - 1);
                }}
                disabled={at === 0}
                className="btn btn-quiet sm:-ml-3"
              >
                <ArrowLeft size={18} aria-hidden="true" />
                Back
              </button>

              <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center">
                {skippedCount > 0 && !wantsCall && !sending && (
                  <button
                    type="button"
                    onClick={() => {
                      setCallRequested(true);
                      void send(true);
                    }}
                    className="btn btn-second min-h-13"
                  >
                    <Phone size={17} aria-hidden="true" />
                    Skip &amp; request a call instead
                  </button>
                )}

                <button
                  type="button"
                  disabled={sending || (!wantsCall && answeredCount === 0)}
                  onClick={() => void send(wantsCall)}
                  className="btn btn-main min-h-13"
                >
                  {sending ? (
                    <>
                      <Spinner />
                      Sending…
                    </>
                  ) : wantsCall ? (
                    <>
                      <Phone size={18} aria-hidden="true" />
                      Send &amp; request a call
                    </>
                  ) : (
                    <>
                      <Check size={20} aria-hidden="true" />
                      Send my answers
                    </>
                  )}
                </button>
              </div>
            </div>

            {!wantsCall && answeredCount === 0 && (
              <p className="mt-3 text-note text-dim sm:text-right">
                Answer at least one question, or request a call instead.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * One clean input pattern per question — zero competing controls:
 * - Budget: Range ONLY (From ₹ – To ₹)
 * - Pages: Numeric stepper ONLY (− / count / +)
 * - Deadline: Native date picker ONLY
 * - Option-based questions: Coding-agent-style numbered list with one optional Recommended pill + Other revealing input only when selected
 * - Pure descriptive questions: Single textarea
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

  if (id === "budget") {
    return <BudgetRangeInput value={value} onChange={onChange} />;
  }

  if (id === "pages") {
    return <PagesStepperInput value={value} onChange={onChange} />;
  }

  if (id === "deadline") {
    return <DeadlineDateInput value={value} onChange={onChange} />;
  }

  const options = getOptionsForQuestion(question);
  if (options) {
    return <AgentOptionList options={options} value={value} onChange={onChange} />;
  }

  return (
    <textarea
      id="client-answer"
      rows={4}
      maxLength={2000}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Write as much or as little as you like…"
      className="field resize-y bg-panel"
    />
  );
}

/** Two short boxes on one screen, so that each topic gets its own answer. */
function TwoTopics({
  topics,
  answers,
  onChange,
}: {
  topics: Array<{ id: string; title: string }>;
  answers: Record<string, string>;
  onChange: (id: string, next: string) => void;
}) {
  return (
    <div className="space-y-4">
      {topics.map((t) => (
        <label key={t.id} className="block">
          <span className="mb-1.5 block text-sm font-medium text-soft">{t.title}</span>
          <textarea
            rows={3}
            maxLength={2000}
            value={answers[t.id] ?? ""}
            onChange={(e) => onChange(t.id, e.target.value)}
            placeholder="Write as much or as little as you like…"
            className="field resize-y bg-panel"
          />
        </label>
      ))}
    </div>
  );
}

function AgentOptionList({
  options,
  value,
  onChange,
}: {
  options: OptionItem[];
  value: string;
  onChange: (next: string) => void;
}) {
  const matchesOption = options.some((o) => o.value === value);
  const [otherOpen, setOtherOpen] = useState(() => Boolean(value) && !matchesOption);
  const otherInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (otherOpen) otherInputRef.current?.focus();
  }, [otherOpen]);

  const otherIndex = options.length + 1;

  // Number keys 1..N pick an option; N+1 opens "Other" and focuses the input
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) {
        return;
      }
      const num = Number(e.key);
      if (!Number.isInteger(num) || num < 1 || num > otherIndex) return;
      if (num === otherIndex) {
        setOtherOpen(true);
        if (matchesOption) onChange("");
        return;
      }
      const opt = options[num - 1];
      if (!opt) return;
      setOtherOpen(false);
      onChange(value === opt.value ? "" : opt.value);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [matchesOption, onChange, options, otherIndex, value]);

  return (
    <div className="space-y-2">
      {options.map((opt, idx) => {
        const active = !otherOpen && value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => {
              setOtherOpen(false);
              onChange(active ? "" : opt.value);
            }}
            className={`br-press flex min-h-14 w-full items-start gap-3 rounded-xl border px-4 py-3 text-left ${
              active
                ? "border-accent bg-[var(--accent-soft)]"
                : "border-line bg-panel hover:border-[var(--line-strong)]"
            }`}
          >
            <span
              className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md border text-xs font-semibold tabular-nums ${
                active
                  ? "border-accent bg-accent text-on-accent"
                  : "border-line bg-bg text-dim"
              }`}
            >
              {idx + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-[15px] leading-snug font-medium text-text">{opt.label}</span>
                {opt.recommended && (
                  <span className="whitespace-nowrap rounded-full border border-[var(--warn-border)] bg-[var(--warn-bg)] px-2 py-0.5 text-[10.5px] leading-tight font-medium text-accent">
                    Recommended
                  </span>
                )}
              </span>
              {opt.hint && (
                <span className="mt-0.5 block text-xs leading-snug text-dim">
                  {opt.hint}
                </span>
              )}
            </span>
          </button>
        );
      })}

      {/* Final option: Other (reveals text input only when selected) */}
      <div
        className={`rounded-xl border transition-colors ${
          otherOpen
            ? "border-accent bg-[var(--accent-soft)]"
            : "border-line bg-panel hover:border-[var(--line-strong)]"
        }`}
      >
        <button
          type="button"
          aria-pressed={otherOpen}
          onClick={() => {
            if (otherOpen) {
              setOtherOpen(false);
              onChange("");
            } else {
              setOtherOpen(true);
              if (matchesOption) onChange("");
            }
          }}
          className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left"
        >
          <span
            className={`grid h-6 w-6 shrink-0 place-items-center rounded-md border text-xs font-semibold tabular-nums ${
              otherOpen
                ? "border-accent bg-accent text-on-accent"
                : "border-line bg-bg text-dim"
            }`}
          >
            {otherIndex}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-medium text-text">Other</span>
            {!otherOpen && (
              <span className="block text-xs text-dim">Type your own answer</span>
            )}
          </span>
        </button>

        {otherOpen && (
          <div className="px-4 pb-3.5 pt-0.5">
            <input
              ref={otherInputRef}
              type="text"
              maxLength={400}
              value={matchesOption ? "" : value}
              onChange={(e) => onChange(e.target.value)}
              placeholder="Write your answer…"
              aria-label="Other answer"
              className="field bg-bg"
            />
          </div>
        )}
      </div>
    </div>
  );
}

const NOT_AN_AMOUNT = "Use a number, such as 30,000.";

function BudgetRangeInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const initial = parseBudgetRange(value);
  const [minVal, setMinVal] = useState(initial.min);
  const [maxVal, setMaxVal] = useState(initial.max);

  function updateRange(nextMin: string, nextMax: string) {
    setMinVal(nextMin);
    setMaxVal(nextMax);
    const a = nextMin.trim().replace(/^₹\s*/, "");
    const b = nextMax.trim().replace(/^₹\s*/, "");
    if ([a, b].some((x) => x && amountOf(x) === null)) onChange("");
    else if (a && b) onChange(`₹${a} – ₹${b}`);
    else if (a) onChange(`From ₹${a}`);
    else if (b) onChange(`Up to ₹${b}`);
    else onChange("");
  }

  const reversed = isReversedRange(minVal, maxVal);
  const unreadable = [minVal, maxVal].some((x) => x.trim() && amountOf(x) === null);
  /** Stops "Next" while the text is not an amount, instead of saving it. */
  const check = (field: HTMLInputElement) =>
    field.setCustomValidity(
      field.value.trim() && amountOf(field.value) === null ? NOT_AN_AMOUNT : ""
    );

  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <p className="mb-3 text-xs text-dim">Enter a rough minimum and maximum.</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-soft">From</span>
          <div className="field-group flex items-center overflow-hidden rounded-lg border border-line bg-bg">
            <span className="border-r border-line px-3 py-2.5 text-sm text-dim">₹</span>
            <input
              type="text"
              inputMode="numeric"
              value={minVal}
              aria-label="Minimum budget"
              onChange={(e) => {
                check(e.target);
                updateRange(e.target.value, maxVal);
              }}
              placeholder="30,000"
              className="w-full min-w-0 bg-transparent px-3 py-2.5 text-[15.5px] text-text placeholder:text-dim focus:outline-none"
            />
          </div>
        </label>

        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-soft">To</span>
          <div className="field-group flex items-center overflow-hidden rounded-lg border border-line bg-bg">
            <span className="border-r border-line px-3 py-2.5 text-sm text-dim">₹</span>
            <input
              type="text"
              inputMode="numeric"
              value={maxVal}
              aria-label="Maximum budget"
              onChange={(e) => {
                check(e.target);
                updateRange(minVal, e.target.value);
              }}
              placeholder="55,000"
              className="w-full min-w-0 bg-transparent px-3 py-2.5 text-[15.5px] text-text placeholder:text-dim focus:outline-none"
            />
          </div>
        </label>
      </div>
      {unreadable && (
        <p role="alert" className="mt-2.5 text-xs text-accent">
          {NOT_AN_AMOUNT}
        </p>
      )}
      {reversed && (
        <p role="alert" className="mt-2.5 text-xs text-accent">
          Minimum is higher than maximum — double-check the range.
        </p>
      )}
    </div>
  );
}

function PagesStepperInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const initialCount = /^(\d+)/.exec(value)?.[1] ?? "";
  const [count, setCount] = useState(initialCount);

  function commit(nextCount: string) {
    setCount(nextCount);
    const n = Number(nextCount);
    if (nextCount && Number.isInteger(n) && n >= 1 && n <= 100) {
      onChange(n === 1 ? "1 page" : `${n} pages`);
    } else {
      onChange("");
    }
  }

  function step(delta: number) {
    const current = Number(count) || 0;
    const next = Math.max(1, Math.min(100, current + delta));
    commit(String(next));
  }

  return (
    <div className="rounded-xl border border-line bg-panel p-5">
      <label htmlFor="client-pages-count" className="block text-xs font-medium text-soft">
        Approximate number of pages
      </label>
      <div className="mt-3 inline-flex items-center gap-2.5">
        <button
          type="button"
          aria-label="Decrease pages"
          onClick={() => step(-1)}
          className="br-press grid h-12 w-12 place-items-center rounded-lg border border-line bg-bg text-text hover:border-[var(--line-strong)]"
        >
          <Minus size={18} aria-hidden="true" />
        </button>
        <input
          id="client-pages-count"
          type="number"
          min={1}
          max={100}
          value={count}
          onChange={(e) => commit(e.target.value)}
          placeholder="0"
          className="h-12 w-24 rounded-lg border border-line bg-bg text-center text-[18px] font-semibold tabular-nums text-text focus:border-accent focus:outline-none"
        />
        <button
          type="button"
          aria-label="Increase pages"
          onClick={() => step(1)}
          className="br-press grid h-12 w-12 place-items-center rounded-lg border border-line bg-bg text-text hover:border-[var(--line-strong)]"
        >
          <Plus size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function DeadlineDateInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const [iso, setIso] = useState(() => parseDateLabelToIso(value));
  const [today] = useState(() => todayIso());
  const past = iso !== "" && iso < today;
  return (
    <div className="rounded-xl border border-line bg-panel p-5">
      <label htmlFor="client-deadline-date" className="block text-xs font-medium text-soft">
        Target date
      </label>
      <input
        id="client-deadline-date"
        type="date"
        min={today}
        value={iso}
        onChange={(e) => {
          const v = e.target.value;
          setIso(v);
          onChange(v && v >= today ? formatDateLabel(v) : "");
        }}
        className="mt-2.5 h-12 w-full max-w-[240px] rounded-lg border border-line bg-bg px-3.5 text-[15.5px] text-text focus:border-accent focus:outline-none"
        style={{ colorScheme: "dark" }}
      />
      {past && (
        <p role="alert" className="mt-2.5 text-xs text-accent">
          Choose today or a later date.
        </p>
      )}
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
