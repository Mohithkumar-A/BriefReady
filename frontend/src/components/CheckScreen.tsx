"use client";

import { ArrowLeft, ArrowRight, Check, List, MessageCircleQuestionMark } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { DecisionView, DerivedProject, Project } from "@/lib/schema";
import { BriefPreview } from "./BriefPreview";
import { FullList } from "./FullList";
import { MarkKey, MessageText } from "./MessageText";
import { ProjectActions } from "./useProjectActions";
import { QuickAnswers, Status, StepHeading, statusOf } from "./ui";

type View = "overview" | "card" | "pause" | "done" | "list";

const isOpen = (d: DecisionView) => d.status === "unclear" || d.status === "missing";

export function CheckScreen({
  project,
  derived,
  actions,
  startInList,
  onAsk,
  onBrief,
}: {
  project: Project;
  derived: DerivedProject;
  actions: ProjectActions;
  startInList: boolean;
  onAsk: () => void;
  onBrief: () => void;
}) {
  const [view, setView] = useState<View>(startInList ? "list" : "overview");
  /** Fixed when checking starts, so cards do not jump as answers come in. */
  const [cards, setCards] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [forward, setForward] = useState(true);
  const [justSettled, setJustSettled] = useState<string | null>(null);

  const toCheck = useMemo(
    () =>
      derived.openQuestions
        .map((q) => derived.decisions.find((d) => d.id === q.decision))
        .filter((d): d is DecisionView => d !== undefined && !d.queuedForClient),
    [derived]
  );
  const mustHaves = cards.filter(
    (id) => derived.decisions.find((d) => d.id === id)?.priority === "high"
  ).length;
  const current = derived.decisions.find((d) => d.id === cards[index]);
  const waiting = derived.decisions.filter((d) => isOpen(d) && d.queuedForClient).length;

  function begin() {
    if (toCheck.length === 0) {
      setView("done");
      return;
    }
    setCards(toCheck.map((d) => d.id));
    setIndex(0);
    setForward(true);
    setView("card");
  }

  function next(settledId: string | null = null) {
    setJustSettled(settledId);
    setForward(true);
    const to = index + 1;
    if (to >= cards.length) {
      setView("done");
      return;
    }
    setIndex(to);
    setView(to === mustHaves && mustHaves > 0 ? "pause" : "card");
  }

  function back() {
    setJustSettled(null);
    setForward(false);
    if (view === "pause") {
      setIndex(index - 1);
      setView("card");
    } else if (view === "done" && cards.length > 0) {
      setIndex(cards.length - 1);
      setView("card");
    } else if (index === 0) {
      setView("overview");
    } else {
      setIndex(index - 1);
    }
  }

  if (view === "list") {
    return (
      <FullList
        project={project}
        derived={derived}
        actions={actions}
        onGuided={() => setView("overview")}
        onNext={derived.openQuestions.length > 0 ? onAsk : onBrief}
      />
    );
  }

  return (
    <div className="mx-auto grid w-full max-w-[1200px] grid-cols-1 items-start gap-8 px-4 pt-7 pb-16 sm:px-6 sm:pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-12">
      <div className="min-w-0">
        {view === "overview" && (
          <Overview
            project={project}
            derived={derived}
            left={toCheck.length}
            onBegin={begin}
            onAsk={onAsk}
            onBrief={onBrief}
            onList={() => setView("list")}
          />
        )}

        {view === "card" && current && (
          <div key={current.id} className={forward ? "enter-next" : "enter-back"}>
            <Progress index={index} mustHaves={mustHaves} total={cards.length} />
            <QuestionCard
              d={current}
              project={project}
              derived={derived}
              actions={actions}
              onNext={next}
              onBack={back}
            />
          </div>
        )}

        {view === "pause" && (
          <div className={forward ? "enter-next" : "enter-back"}>
            <StepHeading>The must-haves are done</StepHeading>
            <p className="mt-3 max-w-[52ch] text-lead text-soft">
              {cards.length - mustHaves === 1
                ? "One smaller point is left."
                : `${cards.length - mustHaves} smaller points are left.`}{" "}
              They make the brief better, but you can also stop here.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <button type="button" onClick={() => setView("card")} className="btn btn-main">
                Keep going
                <ArrowRight size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={derived.openQuestions.length > 0 ? onAsk : onBrief}
                className="btn btn-second min-h-13"
              >
                {derived.openQuestions.length > 0 ? "Go to the questions" : "Open the brief"}
              </button>
              <button type="button" onClick={back} className="btn btn-quiet min-h-13">
                <ArrowLeft size={18} aria-hidden="true" />
                Back
              </button>
            </div>
          </div>
        )}

        {view === "done" && (
          <div className={forward ? "enter-next" : "enter-back"}>
            <StepHeading>
              {derived.openQuestions.length === 0 ? "Everything is answered" : "That was the last one"}
            </StepHeading>
            <p className="mt-3 max-w-[52ch] text-lead text-soft">
              {derived.openQuestions.length === 0
                ? "Your brief has no gaps left."
                : waiting > 0
                  ? `${waiting} ${waiting === 1 ? "question is" : "questions are"} ready for your client. We have written the message for you.`
                  : `${derived.openQuestions.length} ${derived.openQuestions.length === 1 ? "point is" : "points are"} still open. You can ask your client about them now.`}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={derived.openQuestions.length > 0 ? onAsk : onBrief}
                className="btn btn-main"
              >
                {derived.openQuestions.length > 0 ? "Ask the client" : "Open the brief"}
                <ArrowRight size={20} aria-hidden="true" />
              </button>
              {derived.openQuestions.length > 0 && (
                <button type="button" onClick={onBrief} className="btn btn-second min-h-13">
                  Open the brief
                </button>
              )}
              {cards.length > 0 && (
                <button type="button" onClick={back} className="btn btn-quiet min-h-13">
                  <ArrowLeft size={18} aria-hidden="true" />
                  Back
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <aside aria-label="The brief so far" className="min-w-0 lg:sticky lg:top-24">
        <details className="lg:hidden">
          <summary className="btn btn-second w-full">
            See the brief so far ({derived.counts.confirmed} of{" "}
            {derived.decisions.length - derived.counts.ruledOut} confirmed)
          </summary>
          <div className="mt-3">
            <BriefPreview title={project.title} derived={derived} current={view === "card" ? current?.id : null} />
          </div>
        </details>
        <div className="hidden max-h-[calc(100vh-7.5rem)] overflow-y-auto rounded-lg lg:block" tabIndex={0} role="region" aria-label="Preview of the brief">
          <BriefPreview
            title={project.title}
            derived={derived}
            current={view === "card" ? current?.id : null}
            justSettled={justSettled}
          />
        </div>
      </aside>
    </div>
  );
}

function Overview({
  project,
  derived,
  left,
  onBegin,
  onAsk,
  onBrief,
  onList,
}: {
  project: Project;
  derived: DerivedProject;
  left: number;
  onBegin: () => void;
  onAsk: () => void;
  onBrief: () => void;
  onList: () => void;
}) {
  const { counts } = derived;
  const clash = counts.conflicts;
  const facts = [
    { n: counts.confirmed, kind: "confirmed" as const, text: "You can rely on these." },
    { n: clash, kind: "conflict" as const, text: "The client said two different things." },
    { n: counts.unclear - clash, kind: "unclear" as const, text: "Mentioned, but too loosely to quote from." },
    { n: counts.missing, kind: "missing" as const, text: "Not mentioned at all." },
    { n: derived.exclusions.length, kind: "ruled_out" as const, text: "The client does not want these." },
  ].filter((f) => f.n > 0);
  const kinds = facts.map((f) => f.kind).filter((k) => k !== "missing");

  return (
    <div className="enter">
      <StepHeading>
        {counts.confirmed === 0
          ? "This message leaves a lot open"
          : left === 0
            ? "This message is checked"
            : `${counts.confirmed} ${counts.confirmed === 1 ? "point is" : "points are"} confirmed, ${counts.unclear + counts.missing} still open`}
      </StepHeading>

      {project.messages.map((m) => (
        <figure key={m.id} className="mt-5 rounded-2xl rounded-tl-sm bg-panel px-5 py-4">
          {project.messages.length > 1 && (
            <figcaption className="mb-2 text-note text-dim">{m.label}</figcaption>
          )}
          <MessageText message={m} derived={derived} />
        </figure>
      ))}
      <div className="mt-3">
        <MarkKey kinds={kinds} />
      </div>

      <ul className="mt-6 divide-y divide-line border-y border-line">
        {facts.map((f) => (
          <li key={f.kind} className="flex items-baseline gap-4 py-2.5">
            <span className="w-7 shrink-0 text-right font-display text-lead font-bold tabular-nums">
              {f.n}
            </span>
            <span className="w-32 shrink-0">
              <Status kind={f.kind} />
            </span>
            <span className="text-note text-soft">{f.text}</span>
          </li>
        ))}
      </ul>

      <div className="mt-7 flex flex-wrap gap-3">
        {left > 0 ? (
          <>
            <button type="button" onClick={onBegin} className="btn btn-main">
              {left === 1 ? "Go through the last one" : "Go through them one by one"}
              <ArrowRight size={20} aria-hidden="true" />
            </button>
            <button type="button" onClick={onAsk} className="btn btn-second min-h-13">
              Skip to the questions
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={derived.openQuestions.length > 0 ? onAsk : onBrief}
            className="btn btn-main"
          >
            {derived.openQuestions.length > 0 ? "Ask the client" : "Open the brief"}
            <ArrowRight size={20} aria-hidden="true" />
          </button>
        )}
        <button type="button" onClick={onList} className="btn btn-quiet min-h-13">
          <List size={19} aria-hidden="true" />
          See and edit the full list
        </button>
      </div>
    </div>
  );
}

function Progress({
  index,
  mustHaves,
  total,
}: {
  index: number;
  mustHaves: number;
  total: number;
}) {
  const inMust = index < mustHaves;
  const count = inMust ? mustHaves : total - mustHaves;
  const n = inMust ? index + 1 : index - mustHaves + 1;
  return (
    <div className="mb-6">
      <p className="text-note text-dim">
        {inMust ? "Must-have" : "Good to know"} {n} of {count}
      </p>
      <div className="mt-2 flex gap-1.5" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => (
          <span
            key={i}
            className={`h-1.5 flex-1 rounded-full ${i < n ? "bg-accent" : "bg-raised"}`}
          />
        ))}
      </div>
    </div>
  );
}

/** Why this point is on the list, in one plain sentence. */
function reason(d: DecisionView): string {
  if (d.conflict && !d.conflict.resolved) {
    return d.conflict.acrossTopics
      ? "These two do not fit together."
      : d.conflict.findingA.origin === "ai"
        ? "The client gave two different answers."
        : "The new message does not match the earlier answer.";
  }
  if (d.status === "missing") return `The message does not mention this. ${d.why}`;
  const rule = d.activeFindings.find((e) => e.outcome === "unclear");
  if (rule?.firedRule === 2) return "It is not certain whether the client wants this.";
  if (rule?.firedRule === 3) return "The client was not sure about this yet.";
  return `This is too loose to quote from. ${d.why}`;
}

function QuestionCard({
  d,
  project,
  derived,
  actions,
  onNext,
  onBack,
}: {
  d: DecisionView;
  project: Project;
  derived: DerivedProject;
  actions: ProjectActions;
  onNext: (settledId?: string | null) => void;
  onBack: () => void;
}) {
  const answered = d.answeredByPerson && d.status === "confirmed";
  const [text, setText] = useState(answered ? d.briefLine : "");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const conflict = d.conflict && !d.conflict.resolved ? d.conflict : null;
  const choice = conflict && !conflict.acrossTopics ? conflict : null;

  // The sentences this point came from, without repeating a line.
  const sources = (conflict ? [conflict.findingA, conflict.findingB] : d.activeFindings.map((e) => e.finding))
    .filter((f, i, all) => all.findIndex((x) => x.messageId === f.messageId && x.line === f.line) === i)
    .map((f) => ({ f, message: project.messages.find((m) => m.id === f.messageId) }))
    .filter((s) => s.message !== undefined);

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) {
      inputRef.current?.focus();
      return;
    }
    if (!(answered && text.trim() === d.briefLine)) {
      actions.setStatus(d.id, "confirmed", text.trim());
    }
    onNext(d.id);
  }

  return (
    <div>
      <StepHeading>{choice ? `${d.title}: which one is right?` : d.ask}</StepHeading>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <Status kind={statusOf(d)} />
        <p className="text-soft">
          {answered || d.status === "ruled_out" || d.queuedForClient
            ? d.status === "ruled_out"
              ? "You left this out of the project."
              : answered
                ? "You answered this."
                : "This is on the list for your client."
            : reason(d)}
        </p>
      </div>

      {sources.length > 0 && (
        <blockquote className="mt-5 rounded-2xl rounded-tl-sm bg-panel px-5 py-4">
          {sources.map(({ f, message }) => (
            <MessageText
              key={f.id}
              message={message!}
              derived={derived}
              activeDecision={d.id}
              onlyLine={f.line}
            />
          ))}
        </blockquote>
      )}

      {choice && (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {[choice.findingA, choice.findingB].map((f, i) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                actions.resolveConflict(choice, i === 0 ? "keep_a" : "keep_b");
                onNext(d.id);
              }}
              className="btn btn-second min-h-16 text-lead"
            >
              &ldquo;{f.quote}&rdquo;
            </button>
          ))}
        </div>
      )}

      <form onSubmit={save} className="mt-6">
        <label htmlFor={`answer-${d.id}`} className="font-semibold">
          {choice ? "Or type the right answer" : "If you know the answer, type it here"}
        </label>
        <textarea
          ref={inputRef}
          id={`answer-${d.id}`}
          name={`answer-${d.id}`}
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          className="field mt-2 resize-none bg-panel"
        />
        {!text && (
          <QuickAnswers
            options={choice ? [] : d.quickAnswers}
            onPick={(t) => {
              setText(t);
              inputRef.current?.focus();
            }}
          />
        )}
        <div className="mt-5 flex flex-wrap gap-3">
          {text.trim() ? (
            <button type="submit" className="btn btn-main">
              <Check size={20} aria-hidden="true" />
              Save and continue
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                actions.askClient(d.id, true);
                onNext();
              }}
              className="btn btn-main"
            >
              <MessageCircleQuestionMark size={20} aria-hidden="true" />
              Ask the client
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              actions.setStatus(d.id, "ruled_out");
              onNext(null);
            }}
            className="btn btn-second min-h-13"
          >
            Not part of this project
          </button>
        </div>
      </form>

      <div className="mt-7 flex justify-between border-t border-line pt-3">
        <button type="button" onClick={onBack} className="btn btn-quiet -ml-3">
          <ArrowLeft size={18} aria-hidden="true" />
          Back
        </button>
        <button type="button" onClick={() => onNext()} className="btn btn-quiet -mr-3">
          Skip for now
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
