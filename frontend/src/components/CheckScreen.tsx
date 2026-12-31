"use client";

import { ArrowRight, List, MessageCircleQuestionMark, Pencil } from "lucide-react";
import { readDraft, writeDraft } from "@/lib/drafts";
import { RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { DecisionView, DerivedProject, Project } from "@/lib/schema";
import { FullList } from "./FullList";
import { MessageText } from "./MessageText";
import { Spinner } from "./ui";
import { ProjectActions } from "./useProjectActions";

/** Where the walk rests: after the must-haves, or at the very end. */
type Stop = "must" | "end";

const openConflict = (d: DecisionView) => (d.conflict && !d.conflict.resolved ? d.conflict : null);
const wantsLessMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

function visualSummary(traits: DerivedProject["visualTraits"]): string | null {
  const parts: string[] = [];
  if (traits.liked.length > 0) {
    parts.push(`Like: ${traits.liked.map((t) => t.label).join(", ")}`);
  }
  if (traits.disliked.length > 0) {
    parts.push(`Avoid: ${traits.disliked.map((t) => t.label).join(", ")}`);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * The client's words beside the brief they become. One blank is open at a
 * time; answering it moves the words into the brief and opens the next blank.
 */
export function CheckScreen({
  project,
  derived,
  actions,
  startInList,
  aiReading,
  onAsk,
  onBrief,
  say,
}: {
  project: Project;
  derived: DerivedProject;
  actions: ProjectActions;
  startInList: boolean;
  /** The AI has not finished with the message yet. */
  aiReading: boolean;
  onAsk: () => void;
  onBrief: () => void;
  say: (text: string, undo?: () => void) => void;
}) {
  const open = new Set(derived.openQuestions.map((q) => q.decision));
  const visualText = visualSummary(derived.visualTraits);
  const isOpen = (d: DecisionView) =>
    open.has(d.id) && !(d.id === "look_and_feel" && visualText !== null);
  const included = derived.decisions.filter((d) => d.status !== "ruled_out" || d.answeredByPerson);
  // Two answers that clash hold up a quote too, whatever the topic: the brief counts them the same way.
  const must = included.filter((d) => d.priority === "high" || d.conflict);
  const rest = included.filter((d) => !must.includes(d));
  const order = [...must, ...rest];
  const toDo = (d: DecisionView) => isOpen(d) && !d.queuedForClient;

  const [active, setActive] = useState<string | null>(() => order.find(toDo)?.id ?? null);
  const [stop, setStop] = useState<Stop | null>(() => (order.some(toDo) ? null : "end"));
  const [listOpen, setListOpen] = useState(startInList);
  const started = useRef(false);
  /** The point that was skipped or answered just before this one. */
  const [cameFrom, setCameFrom] = useState<string | null>(null);
  /** Where the page stood when the list was opened over it. */
  const place = useRef<number | null>(null);
  const flight = useRef<{ from: DOMRect; text: string; to: string } | null>(null);
  const activeRowRef = useRef<HTMLLIElement>(null);

  const current = order.find((d) => d.id === active) ?? null;
  const conflict = current ? openConflict(current) : null;
  const lit = new Set(
    conflict
      ? [conflict.findingA.id, conflict.findingB.id]
      : (current?.activeFindings ?? []).map((e) => e.finding.id)
  );
  const blanks = order.filter((d) => isOpen(d)).length;
  const toAsk = derived.openQuestions.filter(
    (q) => !(q.decision === "look_and_feel" && visualText !== null)
  ).length;

  function openRow(id: string) {
    setCameFrom(null);
    setStop(null);
    setActive(id);
  }

  function goOn(from: DecisionView) {
    setCameFrom(from.id);
    const at = order.indexOf(from);
    const next = order.slice(at + 1).find(toDo);
    if (next && !(must.includes(from) && rest.includes(next))) {
      setActive(next.id);
      return;
    }
    setActive(null);
    setStop(next ? "must" : "end");
  }

  function goBack(from: DecisionView) {
    // Back undoes the last step, even when settled points lie in between.
    const last = order.findIndex((d) => d.id === cameFrom);
    const at = order.indexOf(from);
    setCameFrom(null);
    const before = order[last >= 0 && last < at ? last : at - 1];
    if (before) openRow(before.id);
  }

  /** Runs one choice, sends the words over to the brief, and offers a way back. */
  function answer(d: DecisionView, said: string, act: () => void, source?: Element | null) {
    const known = new Set(project.choices.map((c) => c.id));
    if (source) flight.current = { from: source.getBoundingClientRect(), text: said, to: d.id };
    act();
    goOn(d);
    say(`${d.title}: ${said}`, () => {
      actions.undoSince(known, d.id);
      openRow(d.id);
    });
  }

  // The answer travels from where it was to its line in the brief.
  useLayoutEffect(() => {
    const f = flight.current;
    flight.current = null;
    if (!f || wantsLessMotion()) return;
    const target = document.getElementById(`line-${f.to}`);
    if (!target) return;
    const to = target.getBoundingClientRect();
    const ghost = document.createElement("span");
    ghost.textContent = f.text;
    ghost.setAttribute("aria-hidden", "true");
    ghost.style.cssText = `position:fixed;left:${f.from.left}px;top:${f.from.top}px;z-index:60;pointer-events:none;max-width:22rem;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;border-radius:6px;padding:2px 8px;font-weight:600;background:var(--accent);color:var(--on-accent)`;
    document.body.appendChild(ghost);
    target.animate([{ opacity: 0 }, { opacity: 0, offset: 0.8 }, { opacity: 1 }], 460);
    ghost
      .animate(
        [
          { transform: "none" },
          { transform: `translate(${to.left - f.from.left - 8}px, ${to.top - f.from.top - 2}px)` },
        ],
        { duration: 440, easing: "cubic-bezier(0.77, 0, 0.175, 1)" }
      )
      .finished.finally(() => ghost.remove());
  });

  // Keep the open blank in view, without moving the page when it already is.
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      return;
    }
    if (place.current !== null) return;
    const target = active
      ? document.getElementById(`row-${active}`)
      : document.getElementById("what-next");
    const show = () =>
      target?.scrollIntoView({ block: "nearest", behavior: wantsLessMotion() ? "auto" : "smooth" });
    show();
    target?.querySelector<HTMLElement>("[tabindex='-1']")?.focus({ preventScroll: true });
    // Once more when the point has unfolded and a phone's keyboard has closed.
    const settled = setTimeout(show, 480);
    return () => clearTimeout(settled);
  }, [active, stop]);

  const rows = (list: DecisionView[]) => (
    <ul className="border-t border-ink-line">
      {list.map((d) =>
        d.id === active ? (
          <li
            key={d.id}
            id={`row-${d.id}`}
            ref={activeRowRef}
            className="scroll-mt-64 scroll-mb-28 lg:scroll-mt-20"
          >
            <OpenBlank
              d={d}
              draftKey={`${project.id}.check.${d.id}`}
              visualText={d.id === "look_and_feel" ? visualText : null}
              first={order[0]?.id === d.id}
              onAnswer={(text, source) =>
                answer(d, text, () => actions.setStatus(d.id, "confirmed", text), source)
              }
              onPick={(side, source) => {
                const c = openConflict(d);
                if (!c) return;
                const quote = side === "keep_a" ? c.findingA : c.findingB;
                const mark = [
                  ...document.querySelectorAll<HTMLElement>(`[data-finding="${quote.id}"]`),
                ].find((el) => el.offsetParent !== null);
                answer(d, quote.quote, () => actions.resolveConflict(c, side), mark ?? source);
              }}
              onAskClient={() => answer(d, "Ask the client", () => actions.askClient(d.id, true))}
              onLeaveOut={() => answer(d, "Not included", () => actions.setStatus(d.id, "ruled_out"))}
              onBack={() => goBack(d)}
              onSkip={() => goOn(d)}
            />
          </li>
        ) : (
          <li key={d.id} id={`row-${d.id}`} className="scroll-mt-64 border-b border-ink-line lg:scroll-mt-20">
            <Line
              d={d}
              open={isOpen(d)}
              visualText={d.id === "look_and_feel" ? visualText : null}
              onOpen={() => openRow(d.id)}
            />
          </li>
        )
      )}
    </ul>
  );

  const next = (at: Stop) => (
    <WhatNext
      at={at}
      ready={derived.readyToQuote}
      toAsk={toAsk}
      more={rest.filter(toDo).length}
      onAsk={onAsk}
      onBrief={onBrief}
      onMore={() => {
        const first = rest.find(toDo);
        if (first) openRow(first.id);
      }}
    />
  );

  /** Puts every open question on the client's list and goes there. */
  function askAll() {
    const pending = order.filter((d) => isOpen(d) && !d.queuedForClient);
    if (pending.length > 0) {
      actions.askAllClient(pending.map((d) => d.id));
      say(`Added ${count(pending.length, "question")} for your client`);
    }
    onAsk();
  }

  return (
    <div className="lg:grid lg:grid-cols-[37%_minmax(0,1fr)]">
      <h1 className="sr-only">Check the message</h1>

      <aside aria-label="What your client wrote" className="max-lg:hidden">
        <div className="sticky top-[52px] max-h-[calc(100dvh-52px)] overflow-y-auto px-6 py-8 xl:px-10" data-tour="words">
          {aiReading ? (
            <AiReading className="mb-4" />
          ) : (
            <p className="mb-4 text-xs text-dim">Click any underlined phrase to jump to that point.</p>
          )}
          <div className={aiReading ? "being-read" : undefined}>
            <Words project={project} derived={derived} lit={lit} onPick={openRow} />
          </div>
          {blanks > 0 && (
            <div className="mt-7 border-t border-line pt-5">
              <button
                type="button"
                onClick={askAll}
                data-tour="ask-all"
                className="btn btn-second min-h-11 w-full justify-center gap-2 px-4 text-sm whitespace-nowrap"
              >
                <MessageCircleQuestionMark size={16} aria-hidden="true" />
                Ask queries to client
              </button>
            </div>
          )}
        </div>
      </aside>
      <PhoneWords project={project} derived={derived} lit={lit} hasPoint={current !== null} aiReading={aiReading} onPick={openRow} onAskAll={blanks > 0 ? askAll : undefined} />

      <section
        aria-label="The brief so far"
        className="on-paper min-h-[calc(100dvh-52px)] rounded-t-[1.25rem] bg-paper px-4 pt-6 pb-20 text-ink sm:px-8 lg:rounded-tr-none lg:px-14 lg:pt-8"
      >
        <div className="mx-auto max-w-[52rem]">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
            <h2 className="min-w-0 text-title font-semibold tracking-[-0.02em] break-words">{project.title}</h2>
            <div data-tour="left" className="-mr-2.5 flex flex-wrap items-center gap-1 max-sm:-ml-0 max-sm:w-full max-sm:justify-between">
              <p aria-live="polite" className="font-medium whitespace-nowrap text-ink-soft tabular-nums">
                {blanks === 0 ? "No blanks left" : `${count(blanks, "blank")} left`}
              </p>
              <button type="button" onClick={() => {
                  place.current = window.scrollY;
                  setListOpen(true);
                }} className="btn btn-plain min-h-11 whitespace-nowrap">
                <List size={18} aria-hidden="true" />
                All points
              </button>
            </div>
          </div>
          <Progress total={order.length} done={order.length - blanks} />

          <h3 className="mt-6 mb-2 font-semibold">Needed before you quote</h3>
          {rows(must)}
          {stop === "must" && next("must")}

          {rest.length > 0 && (
            <>
              <h3 className="mt-9 mb-2 font-semibold">Good to know</h3>
              {rows(rest)}
            </>
          )}

          {derived.exclusions.some((x) => !x.byYou) && (
            <p className="mt-6 text-ink-soft">
              <span className="font-semibold text-ink">Client does not want:</span>{" "}
              {derived.exclusions
                .filter((x) => !x.byYou)
                .map((x) => x.quote || x.title)
                .join(", ")}
            </p>
          )}
          {stop === "end" && next("end")}
        </div>
      </section>

      {current && !listOpen && <Wire rowRef={activeRowRef} watch={active} lit={[...lit].join(" ")} />}
      {listOpen && (
        <FullList
          project={project}
          derived={derived}
          actions={actions}
          onClose={() => {
            setListOpen(false);
            // The open blank may have been settled in the list.
            if (!active || !open.has(active)) {
              const first = order.find(toDo);
              setActive(first?.id ?? null);
              setStop(first ? null : "end");
            }
            requestAnimationFrame(() => {
              if (place.current !== null) window.scrollTo({ top: place.current });
              place.current = null;
            });
          }}
        />
      )}
    </div>
  );
}

function Progress({ total, done }: { total: number; done: number }) {
  return (
    <div className="mt-3 h-1 overflow-hidden rounded-full bg-[#dedacd]" aria-hidden="true">
      <div
        className="h-full origin-left rounded-full bg-ink-ok transition-transform duration-500 ease-[var(--ease-out)]"
        style={{ transform: `scaleX(${total === 0 ? 1 : done / total})` }}
      />
    </div>
  );
}

function Words({
  project,
  derived,
  lit,
  onPick,
}: {
  project: Project;
  derived: DerivedProject;
  lit: Set<string>;
  onPick: (decisionId: string) => void;
}) {
  return (
    <div className="words space-y-6 text-lead leading-[1.75]">
      {project.messages.map((m) => (
        <div key={m.id}>
          {project.messages.length > 1 && <p className="mb-1 text-note font-medium">{m.label}</p>}
          <MessageText message={m} derived={derived} lit={lit} onPickPhrase={onPick} />
        </div>
      ))}
    </div>
  );
}

/** The built-in result is already there; this says that more may come. */
function AiReading({ className = "" }: { className?: string }) {
  return (
    <p role="status" className={`flex items-center gap-2 text-xs text-ask ${className}`}>
      <Spinner />
      AI is reading it too
    </p>
  );
}

/** On a phone only the sentence that matters now stays above the brief. */
function PhoneWords({
  project,
  derived,
  lit,
  hasPoint,
  aiReading,
  onPick,
  onAskAll,
}: {
  project: Project;
  derived: DerivedProject;
  lit: Set<string>;
  hasPoint: boolean;
  aiReading: boolean;
  onPick: (decisionId: string) => void;
  onAskAll?: () => void;
}) {
  const [whole, setWhole] = useState(false);
  const lines = project.messages.flatMap((m) =>
    [
      ...new Set(
        derived.decisions
          .flatMap((d) => d.findings)
          .filter((e) => e.finding.messageId === m.id && lit.has(e.finding.id))
          .map((e) => e.finding.line)
      ),
    ]
      .sort((a, b) => a - b)
      .map((line) => ({ m, line }))
  );
  return (
    <div data-tour="words" data-tour-bar className="sticky top-[52px] z-10 bg-bg px-4 pt-3 pb-1 lg:hidden">
      <div className={`words text-[1.0625rem] leading-[1.65] ${whole ? "max-h-[55dvh]" : "max-h-32"} overflow-y-auto`} tabIndex={0} role="region" aria-label="What your client wrote">
        {whole ? (
          <Words
            project={project}
            derived={derived}
            lit={lit}
            onPick={(id) => {
              setWhole(false);
              onPick(id);
            }}
          />
        ) : lines.length > 0 ? (
          lines.map(({ m, line }) => (
            <MessageText key={`${m.id}-${line}`} message={m} derived={derived} lit={lit} onlyLine={line} />
          ))
        ) : (
          <p>{hasPoint ? "Your client did not mention this." : "You have been through the whole message."}</p>
        )}
      </div>
      {whole && onAskAll && (
        <button type="button" onClick={onAskAll} className="btn btn-second mt-3 min-h-11 w-full gap-2 text-sm">
          <MessageCircleQuestionMark size={16} aria-hidden="true" />
          Ask queries to client
        </button>
      )}
      <div className="flex items-center justify-between gap-3">
        <button type="button" aria-expanded={whole} onClick={() => setWhole((w) => !w)} className="btn btn-quiet min-h-11 -ml-3 text-note text-ask">
          {whole ? "Show less" : "Whole message"}
        </button>
        {aiReading && <AiReading />}
      </div>
    </div>
  );
}

/** A line of the brief at rest. Tapping it opens it again. */
function Line({
  d,
  open,
  visualText,
  onOpen,
}: {
  d: DecisionView;
  open: boolean;
  visualText: string | null;
  onOpen: () => void;
}) {
  const waiting = open && d.queuedForClient;
  const out = d.status === "ruled_out";
  const fromClient =
    !out && !open && (d.sourceBadge === "Confirmed by the client" || visualText !== null);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group -mx-2 grid min-h-13 w-[calc(100%+1rem)] items-center gap-x-5 px-2 py-2.5 text-left transition-colors hover:bg-[rgba(21,21,24,0.05)] sm:grid-cols-[12rem_minmax(0,1fr)_1.25rem]"
    >
      <span className="font-medium text-ink-soft">{d.title}</span>
      <span id={`line-${d.id}`} className="min-w-0 font-medium break-words">
        {out ? (
          <span className="text-ink-soft">Not included</span>
        ) : waiting ? (
          <span className="inline-flex items-center gap-2 text-ink-ask">
            <MessageCircleQuestionMark size={18} aria-hidden="true" />
            On the list for your client
          </span>
        ) : open ? (
          <>
            <span className="sr-only">Blank</span>
            <span className="blank my-2.5" aria-hidden="true" />
          </>
        ) : (
          <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span>
              {d.status === "confirmed" ? d.briefLine : visualText ?? d.briefLine}
            </span>
            {fromClient && (
              <span className="text-xs font-medium text-ink-ok">
                {d.status === "confirmed" ? "From client" : "From sketches"}
              </span>
            )}
          </span>
        )}
      </span>
      <Pencil
        size={16}
        aria-hidden="true"
        className="text-ink-soft opacity-0 transition-opacity group-hover:opacity-100 max-sm:hidden"
      />
    </button>
  );
}

/** What is known about this point, in one short sentence. */
function known(d: DecisionView, visualText: string | null): string | null {
  const c = openConflict(d);
  if (c) {
    return c.acrossTopics
      ? `“${c.findingA.quote}” and “${c.findingB.quote}” do not fit together.`
      : null;
  }
  if (d.status === "confirmed" || d.status === "ruled_out") return null;
  if (visualText) return `Client marked sketches — ${visualText}.`;
  if (d.quotes.length === 0) return "Your client did not mention this.";
  return `Your client only said ${d.quotes.map((q) => `“${q}”`).join(", ")}.`;
}

function OpenBlank({
  d,
  visualText,
  first,
  draftKey,
  onAnswer,
  onPick,
  onAskClient,
  onLeaveOut,
  onBack,
  onSkip,
}: {
  d: DecisionView;
  /** Where typing is kept, so that opening another point does not lose it. */
  draftKey: string;
  visualText: string | null;
  first: boolean;
  onAnswer: (text: string, source: Element | null) => void;
  onPick: (side: "keep_a" | "keep_b", source: Element) => void;
  onAskClient: () => void;
  onLeaveOut: () => void;
  onBack: () => void;
  onSkip: () => void;
}) {
  const conflict = openConflict(d);
  const sides = conflict && !conflict.acrossTopics ? conflict : null;
  const settled = d.status === "confirmed" ? d.briefLine : "";
  const [typed, setTyped] = useState<string | null>(() => readDraft(draftKey, null));
  const text = typed ?? settled;
  const setText = (next: string) => {
    setTyped(next);
    writeDraft(draftKey, next === settled ? null : next);
  };
  /** The typing has served its purpose once the point is settled another way. */
  const forget = () => {
    setTyped(null);
    writeDraft(draftKey, null);
  };
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const note = known(d, visualText);
  const ready = text.trim() !== "";

  return (
    <div data-tour="point" className="unfold -mx-3 my-1 rounded-xl bg-paper-well px-3 pt-4 pb-2 sm:-mx-6 sm:px-6 sm:pt-5">
      <p className="font-medium text-ink-ask">{d.title}</p>
      <h4 tabIndex={-1} className="mt-0.5 text-[1.5rem] leading-tight font-semibold tracking-[-0.015em]">
        {sides ? `${sides.findingA.quote} or ${sides.findingB.quote}?` : d.isCustom ? d.preparedQuestion : d.ask}
      </h4>
      {note && <p className="mt-1.5 text-[#46464c]">{note}</p>}

      {sides ? (
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:flex">
          {(["keep_a", "keep_b"] as const).map((side) => (
            <button
              key={side}
              type="button"
              onClick={(e) => {
                forget();
                onPick(side, e.currentTarget);
              }}
              className="btn btn-ink min-h-14 min-w-0 px-5 text-lead break-words sm:min-w-36"
            >
              {side === "keep_a" ? sides.findingA.quote : sides.findingB.quote}
            </button>
          ))}
        </div>
      ) : (
        !settled &&
        d.quickAnswers.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2.5 max-sm:flex-col">
            {d.quickAnswers.map((a) => (
              <button
                key={a}
                type="button"
                onClick={(e) => {
                  forget();
                  onAnswer(a, e.currentTarget);
                }}
                className="btn btn-ink min-h-12 text-left font-medium"
              >
                {a}
              </button>
            ))}
          </div>
        )
      )}

      <form
        className="mt-3 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready) inputRef.current?.focus();
          else if (text.trim() === settled) onSkip();
          else {
            const answer = text.trim();
            forget();
            onAnswer(answer, inputRef.current);
          }
        }}
      >
        <textarea
          ref={inputRef}
          id={`answer-${d.id}`}
          name={`answer-${d.id}`}
          aria-label={`Your answer: ${d.title}`}
          rows={1}
          value={text}
          placeholder={sides || (!settled && d.quickAnswers.length > 0) ? "Something else" : "Type the answer"}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          className="field field-sheet field-sizing-content max-h-40 min-w-0 flex-1 resize-none"
        />
        <button type="submit" disabled={!ready} className="btn btn-ink min-h-12">
          Save
        </button>
      </form>

      <div data-tour="point-more" className="mt-2 -mx-2 flex flex-wrap items-center sm:-mx-2.5">
        {!first && (
          <button type="button" onClick={onBack} className="btn btn-plain max-sm:px-2">
            Back
          </button>
        )}
        {!settled && !d.queuedForClient && (
          <button type="button" onClick={onAskClient} className="btn btn-plain max-sm:px-2">
            Ask the client
          </button>
        )}
        {d.status !== "ruled_out" && (
          <button type="button" onClick={onLeaveOut} className="btn btn-plain max-sm:px-2">
            Leave out
          </button>
        )}
        <button type="button" onClick={onSkip} className="btn btn-plain ml-auto max-sm:px-2">
          {settled || d.status === "ruled_out" ? "Keep it" : "Skip"}
        </button>
      </div>
    </div>
  );
}

function WhatNext({
  at,
  ready,
  toAsk,
  more,
  onAsk,
  onBrief,
  onMore,
}: {
  at: Stop;
  ready: boolean;
  toAsk: number;
  more: number;
  onAsk: () => void;
  onBrief: () => void;
  onMore: () => void;
}) {
  const title =
    toAsk === 0
      ? "The brief is complete"
      : ready
        ? "You have enough to quote"
        : `${count(toAsk, "question")} for your client`;
  return (
    <div id="what-next" className="unfold mt-6 scroll-mb-24 rounded-xl bg-ink px-5 py-5 text-paper sm:px-7 sm:py-6">
      <h3 tabIndex={-1} className="text-[1.375rem] leading-tight font-semibold tracking-[-0.015em]">
        {title}
      </h3>
      {toAsk > 0 && (
        <p className="mt-1.5 text-soft">
          {ready ? `${count(toAsk, "smaller question")} left. ` : ""}The message is already written.
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2.5">
        <button type="button" onClick={toAsk > 0 ? onAsk : onBrief} className="btn btn-main">
          {toAsk > 0 ? "Ask the client" : "Open the brief"}
          <ArrowRight size={20} aria-hidden="true" />
        </button>
        {at === "must" && more > 0 && (
          <button type="button" onClick={onMore} className="btn btn-second min-h-13">
            Check {more} more
          </button>
        )}
      </div>
    </div>
  );
}

/** The scrolling column that holds the client's words on wide screens. */
const wordsColumn = () => document.querySelector<HTMLElement>("aside .words")?.parentElement ?? null;

/**
 * Joins the lit words to the open blank, on screens wide enough for both. A
 * point can have several phrases, such as two answers that clash: every one in
 * view gets its own line. When a point opens and none of its phrases is in
 * view, the message scrolls to the first.
 */
function Wire({
  rowRef,
  watch,
  lit,
}: {
  rowRef: RefObject<HTMLLIElement | null>;
  watch: string | null;
  /** Changes when other phrases light up. */
  lit: string;
}) {
  const groupRef = useRef<SVGGElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);

  useEffect(() => {
    const column = wordsColumn();
    const marks = [...(column?.querySelectorAll<HTMLElement>(".mark-active") ?? [])];
    if (!column || marks.length === 0 || column.clientHeight === 0) return;
    const view = column.getBoundingClientRect();
    const inView = marks.some((m) => {
      const r = m.getBoundingClientRect();
      return r.top >= view.top && r.bottom <= view.bottom;
    });
    if (inView) return;
    const first = marks[0].getBoundingClientRect();
    column.scrollTo({
      top: column.scrollTop + first.top - view.top - view.height / 3,
      behavior: wantsLessMotion() ? "auto" : "smooth",
    });
  }, [watch, lit]);

  useEffect(() => {
    const group = groupRef.current;
    const dot = dotRef.current;
    if (!group || !dot) return;
    let frame = 0;
    const draw = () => {
      frame = 0;
      const row = rowRef.current?.firstElementChild;
      const column = wordsColumn();
      const lines: string[] = [];
      if (row && column && window.innerWidth >= 1024) {
        const view = column.getBoundingClientRect();
        const textEdge = column.querySelector(".words")?.getBoundingClientRect().right ?? view.right;
        const box = row.getBoundingClientRect();
        const x2 = box.left;
        const y2 = Math.min(Math.max(box.top + 34, 90), window.innerHeight - 30);
        const rowInView = box.bottom > 90 && box.top < window.innerHeight - 40;
        const inView = (y: number) => y > view.top + 8 && y < view.bottom - 8;
        // One line per sentence, however many of its words are lit.
        const sentences = new Map<Element, DOMRect>();
        for (const mark of column.querySelectorAll<HTMLElement>(".mark-active")) {
          const sentence = mark.closest("p");
          const at = [...mark.getClientRects()].find((r) => inView(r.top + r.height / 2));
          if (sentence && at) sentences.set(sentence, at);
        }
        for (const [sentence, at] of rowInView ? sentences : []) {
          // Leave where the sentence ends, straight to the edge of the text, and
          // bend only in the gap beside it: the line never crosses the words.
          const range = document.createRange();
          range.selectNodeContents(sentence);
          const end = [...range.getClientRects()].at(-1);
          if (!end) continue;
          // With the end of a long sentence out of view, start beside the lit words.
          const endInView = inView(end.top + end.height / 2);
          const y1 = endInView ? end.top + end.height / 2 : at.top + at.height / 2;
          const x1 = Math.min(endInView ? end.right + 10 : view.right - 20, x2 - 24);
          const edge = Math.min(Math.max(x1, textEdge), x2 - 24);
          const bend = Math.max(24, (x2 - edge) / 2);
          lines.push(`M${x1} ${y1} H${edge} C${edge + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`);
        }
        dot.setAttribute("cx", String(x2));
        dot.setAttribute("cy", String(y2));
      }
      [...group.children].forEach((path, n) => path.setAttribute("d", lines[n] ?? ""));
      dot.style.display = lines.length > 0 ? "" : "none";
    };
    const later = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    later();
    const settle = setTimeout(draw, 340);
    // Rows and words also move when something above them opens, closes or loads.
    const moved = new ResizeObserver(later);
    moved.observe(document.body);
    const column = wordsColumn();
    if (column?.firstElementChild) moved.observe(column.firstElementChild);
    window.addEventListener("scroll", later, { passive: true, capture: true });
    window.addEventListener("resize", later);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settle);
      moved.disconnect();
      window.removeEventListener("scroll", later, { capture: true });
      window.removeEventListener("resize", later);
    };
  }, [rowRef, watch, lit]);

  return (
    <svg aria-hidden="true" className="pointer-events-none fixed inset-0 z-10 h-full w-full max-lg:hidden">
      <g ref={groupRef} key={`${watch} ${lit}`}>
        {Array.from({ length: MAX_WIRES }, (_, n) => (
          <path key={n} pathLength={1} className="wire" fill="none" stroke="var(--accent)" strokeWidth={2.5} />
        ))}
      </g>
      <circle ref={dotRef} r={5} fill="var(--accent-deep)" style={{ display: "none" }} />
    </svg>
  );
}

/** More lines than this would be a tangle, not a help. */
const MAX_WIRES = 4;
