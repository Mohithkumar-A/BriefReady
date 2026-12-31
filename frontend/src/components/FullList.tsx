"use client";

import { ChevronDown, Plus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { FIXED_DECISIONS } from "@/lib/decisions";
import { AIReading, DecisionView, DerivedProject, Priority, Project } from "@/lib/schema";
import { MarkKey, MessageText } from "./MessageText";
import { ProjectActions } from "./useProjectActions";
import { Status, StatusKind, statusOf } from "./ui";

type Filter = "all" | "open" | "confirmed" | "conflict" | "ruled_out";

/**
 * Every point at once, over the page: for people who prefer a list or mark the
 * message by hand. Closing it leaves the page exactly where it was.
 */
export function FullList({
  project,
  derived,
  actions,
  onClose,
}: {
  project: Project;
  derived: DerivedProject;
  actions: ProjectActions;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const byHand = project.messages.some((m) => m.analyzedMode === "manual_fallback");

  const { counts } = derived;
  const filters = (
    [
      ["all", "All", derived.decisions.length],
      ["open", "Needs an answer", counts.unclear + counts.missing],
      ["confirmed", "Confirmed", counts.confirmed],
      ["conflict", "Two answers", counts.conflicts],
      ["ruled_out", "Not included", counts.ruledOut],
    ] as Array<[Filter, string, number]>
  ).filter(([key, , n]) => key === "all" || n > 0);
  // A filter disappears when its last point is settled; show everything then.
  const active = filters.some(([key]) => key === filter) ? filter : "all";
  const rows = derived.decisions.filter((d) => {
    if (active === "all") return true;
    if (active === "open") return d.status === "unclear" || d.status === "missing";
    if (active === "conflict") return statusOf(d) === "conflict";
    return d.status === active;
  });

  function show(decisionId: string) {
    setFilter("all");
    setOpenId(decisionId);
    requestAnimationFrame(() =>
      document
        .getElementById(`point-${decisionId}`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" })
    );
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="all-points-title"
      className="overlay"
      onClose={(e) => {
        // In development effects run twice, and the first closing is not real.
        if (!e.currentTarget.open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dialogRef.current?.close();
      }}
    >
      <div className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-line bg-[var(--bg-panel)] px-4 py-2.5 sm:px-8">
        <h2 id="all-points-title" className="text-lead font-semibold">
          {byHand ? "Mark the message yourself" : "All points"}
        </h2>
        <button type="button" onClick={() => dialogRef.current?.close()} className="btn btn-main min-h-11">
          Done
        </button>
      </div>
      <div className="px-4 pt-5 pb-16 sm:px-8">
        <p className="text-soft">Select words in the message to add them. Open a point to change it.</p>
      <div className="mt-5 grid grid-cols-1 items-start gap-8 lg:grid-cols-2 lg:gap-10">
        <Transcript project={project} derived={derived} actions={actions} activeId={openId} onShow={show} />

        <section aria-label="Points">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
            {filters.map(([key, label, n]) => (
              <button
                key={key}
                type="button"
                aria-pressed={active === key}
                onClick={() => setFilter(key)}
                className={`btn px-3.5 font-medium ${active === key ? "border-accent bg-ask-bg text-text" : "btn-second"}`}
              >
                {label} <span className="text-dim tabular-nums">{n}</span>
              </button>
            ))}
          </div>

          <ul className="mt-4 divide-y divide-line border-y border-line">
            {rows.map((d) => (
              <PointRow
                key={d.id}
                d={d}
                open={openId === d.id}
                onToggle={() => setOpenId(openId === d.id ? null : d.id)}
                actions={actions}
              />
            ))}
          </ul>

          {adding ? (
            <AddPoint
              onCancel={() => setAdding(false)}
              onAdd={(title, priority, question) => {
                actions.addPoint(title, priority, question);
                setAdding(false);
              }}
            />
          ) : (
            <button type="button" onClick={() => setAdding(true)} className="btn btn-quiet mt-3 -ml-3">
              <Plus size={19} aria-hidden="true" />
              Add your own point
            </button>
          )}
        </section>
      </div>
      </div>
    </dialog>
  );
}

function PointRow({
  d,
  open,
  onToggle,
  actions,
}: {
  d: DecisionView;
  open: boolean;
  onToggle: () => void;
  actions: ProjectActions;
}) {
  const kind = statusOf(d);
  const conflict = d.conflict;
  const [text, setText] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);
  const fieldId = useId();
  const current = d.status === "confirmed" ? d.briefLine : "";
  const value = text ?? current;
  const summary =
    kind === "ruled_out" && d.briefLine === d.title
      ? ""
      : kind === "confirmed" || kind === "ruled_out"
        ? d.briefLine
      : d.quotes.length > 0
        ? d.quotes.map((q) => `“${q}”`).join(kind === "conflict" ? " or " : ", ")
        : "";

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim() || value.trim() === current) return;
    actions.setStatus(d.id, "confirmed", value.trim());
    setText(null);
    setSaved(true);
  }

  return (
    <li id={`point-${d.id}`} className="scroll-mt-32">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="flex min-h-14 w-full items-center gap-3 py-3 text-left hover:text-accent"
        >
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{d.title}</span>
            {summary && <span className="block truncate text-note text-soft">{summary}</span>}
          </span>
          <Status kind={kind} />
          <ChevronDown
            size={19}
            aria-hidden="true"
            className={`shrink-0 text-dim transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
      </h3>

      {open && (
        <div className="enter pb-5">
          {conflict && !conflict.resolved && (
            <div className="rounded-xl bg-clash-bg p-4">
              <p className="font-semibold">Which one is right?</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  className="btn btn-second"
                  onClick={() => actions.resolveConflict(conflict, "keep_a", note)}
                >
                  &ldquo;{conflict.findingA.quote}&rdquo;
                </button>
                <button
                  type="button"
                  className="btn btn-second"
                  onClick={() => actions.resolveConflict(conflict, "keep_b", note)}
                >
                  &ldquo;{conflict.findingB.quote}&rdquo;
                </button>
              </div>
              <label htmlFor={`${fieldId}-note`} className="mt-3 block text-note text-soft">
                Note to yourself (optional)
              </label>
              <input
                id={`${fieldId}-note`}
                name="note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="field mt-1"
              />
              <button
                type="button"
                className="btn btn-quiet mt-2 -ml-3"
                onClick={() => actions.resolveConflict(conflict, "keep_tbc", note)}
              >
                Leave it open for now
              </button>
            </div>
          )}
          {conflict?.resolved && (
            <p className="mb-3 text-note text-soft">
              {conflict.resolution === "keep_tbc" ? (
                <>
                  You left this open: &ldquo;{conflict.findingA.quote}&rdquo; or &ldquo;
                  {conflict.findingB.quote}&rdquo;.
                </>
              ) : (
                <>
                  The other answer was &ldquo;
                  {conflict.resolution === "keep_b"
                    ? conflict.findingA.quote
                    : conflict.findingB.quote}
                  &rdquo;.
                </>
              )}
              {conflict.resolutionNote && <> Your note: {conflict.resolutionNote}</>}
            </p>
          )}

          {d.activeFindings.length > 0 && (
            <ul className="space-y-1.5">
              {d.activeFindings.map((e) => (
                <li key={e.finding.id} className="flex items-center gap-2 rounded-lg bg-raised pl-3">
                  <span className="min-w-0 flex-1 py-2 break-words">&ldquo;{e.finding.quote}&rdquo;</span>
                  <button
                    type="button"
                    aria-label={`Remove “${e.finding.quote}”`}
                    onClick={() => actions.removePhrase(e.finding.id)}
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-dim hover:text-clash"
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {d.alsoUnclear.length > 0 && (
            <p className="mt-2 text-note text-ask">
              Mentioned, but not settled: {d.alsoUnclear.map((q) => `“${q}”`).join(", ")}
            </p>
          )}

          <form onSubmit={save} className="mt-4">
            <label htmlFor={fieldId} className="font-semibold">
              {d.isCustom ? d.preparedQuestion : d.ask}
            </label>
            <div className="mt-2 flex flex-wrap gap-2 sm:flex-nowrap">
              <input
                id={fieldId}
                name="answer"
                value={value}
                onChange={(e) => {
                  setText(e.target.value);
                  setSaved(false);
                }}
                className="field min-w-0 flex-1"
              />
              <button type="submit" className="btn btn-second" disabled={!value.trim() || value.trim() === current}>
                {saved ? "Saved" : "Save"}
              </button>
            </div>
          </form>
          <div className="mt-2 -ml-3 flex flex-wrap">
            {d.status !== "unclear" && (
              <button
                type="button"
                className="btn btn-quiet"
                onClick={() => {
                  setText(null);
                  actions.setStatus(d.id, "unclear");
                }}
              >
                Mark as unclear
              </button>
            )}
            {d.status !== "ruled_out" && (
              <button
                type="button"
                className="btn btn-quiet"
                onClick={() => {
                  setText(null);
                  actions.setStatus(d.id, "ruled_out");
                }}
              >
                Not part of this project
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

function AddPoint({
  onAdd,
  onCancel,
}: {
  onAdd: (title: string, priority: Priority, question: string) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState("");
  const [question, setQuestion] = useState("");
  const [priority, setPriority] = useState<Priority>("medium");
  const id = useId();
  const ready = title.trim().length >= 2 && question.trim().length >= 5;
  return (
    <form
      className="mt-4 space-y-4 rounded-xl bg-raised p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onAdd(title.trim(), priority, question.trim());
      }}
    >
      <div>
        <label htmlFor={`${id}-t`} className="font-semibold">
          What is the point about?
        </label>
        <input
          id={`${id}-t`}
          name="title"
          autoFocus
          maxLength={80}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Moving the old content"
          className="field mt-2"
        />
      </div>
      <div>
        <label htmlFor={`${id}-q`} className="font-semibold">
          How would you ask the client?
        </label>
        <input
          id={`${id}-q`}
          name="question"
          maxLength={240}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Should we move your old pages to the new site?"
          className="field mt-2"
        />
      </div>
      <div>
        <label htmlFor={`${id}-p`} className="font-semibold">
          How important is it?
        </label>
        <select
          id={`${id}-p`}
          name="priority"
          value={priority}
          onChange={(e) => setPriority(e.target.value as Priority)}
          className="field mt-2"
        >
          <option value="high">Must-have before I quote</option>
          <option value="medium">Good to know</option>
          <option value="low">Can wait</option>
        </select>
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={!ready} className="btn btn-main">
          Add this point
        </button>
        <button type="button" onClick={onCancel} className="btn btn-quiet min-h-13">
          Cancel
        </button>
      </div>
    </form>
  );
}

interface Selected {
  messageId: string;
  line: number;
  quote: string;
  start: number;
}

/** Reads the selected words, whether chosen by mouse, keyboard or touch. */
function readSelection(root: HTMLElement): Selected | "many_lines" | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  const raw = sel.toString();
  if (raw.trim().length < 2) return null;
  const lineOf = (n: Node) =>
    (n instanceof Element ? n : n.parentElement)?.closest<HTMLElement>("[data-line]");
  const line = lineOf(range.startContainer);
  if (!line || lineOf(range.endContainer) !== line) return "many_lines";
  const before = document.createRange();
  before.selectNodeContents(line);
  before.setEnd(range.startContainer, range.startOffset);
  return {
    messageId: line.dataset.message ?? "",
    line: Number(line.dataset.line),
    quote: raw.trim(),
    start: before.toString().length + (raw.length - raw.trimStart().length),
  };
}

function Transcript({
  project,
  derived,
  actions,
  activeId,
  onShow,
}: {
  project: Project;
  derived: DerivedProject;
  actions: ProjectActions;
  activeId: string | null;
  onShow: (decisionId: string) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<Selected | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [topic, setTopic] = useState("features");
  const [reading, setReading] = useState<AIReading>("stated");
  const id = useId();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const onChange = () => {
      clearTimeout(timer);
      // Wait until the person has finished dragging.
      timer = setTimeout(() => {
        if (!rootRef.current) return;
        const found = readSelection(rootRef.current);
        if (found === "many_lines") {
          setProblem("Select words on one line at a time.");
        } else if (found) {
          setPicked(found);
          setProblem(null);
        }
      }, 250);
    };
    document.addEventListener("selectionchange", onChange);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", onChange);
    };
  }, []);

  const kinds = (["confirmed", "conflict", "unclear", "ruled_out"] as StatusKind[]).filter((k) =>
    k === "conflict"
      ? derived.openConflicts.length > 0
      : derived.decisions.some((d) => d.activeFindings.some((e) => e.outcome === k))
  );
  const topics = [
    ...FIXED_DECISIONS.map((d) => ({ id: d.id as string, title: d.title })),
    ...project.customDecisions.map((d) => ({ id: d.id, title: d.title })),
  ];

  return (
    <section
      aria-label="The client's words"
      className="lg:sticky lg:top-24 lg:max-h-[calc(100dvh-9rem)] lg:overflow-y-auto"
    >
      <div ref={rootRef} className="space-y-3">
        {project.messages.map((m) => (
          <figure key={m.id} className="rounded-xl rounded-tl-sm bg-raised px-5 py-4">
            {project.messages.length > 1 && (
              <figcaption className="mb-2 text-note text-dim">{m.label}</figcaption>
            )}
            <MessageText
              message={m}
              derived={derived}
              activeDecision={activeId}
              onPickPhrase={(decision) => onShow(decision)}
            />
          </figure>
        ))}
      </div>
      <div className="mt-3">
        <MarkKey kinds={kinds} />
      </div>
      <p aria-live="polite" className="mt-3 text-note text-clash">
        {problem}
      </p>

      {picked && (
        <form
          ref={(form) => form?.scrollIntoView({ block: "nearest" })}
          className="enter mt-3 rounded-xl border border-line-strong bg-raised p-5"
          onSubmit={(e) => {
            e.preventDefault();
            const done = actions.markPhrase({ ...picked, decision: topic, reading });
            if (!done) {
              setProblem("Select whole words, not parts of a word.");
              return;
            }
            window.getSelection()?.removeAllRanges();
            setPicked(null);
            onShow(topic);
          }}
        >
          <p className="font-semibold break-words">Add &ldquo;{picked.quote}&rdquo;</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={`${id}-topic`} className="text-note text-soft">
                What is it about?
              </label>
              <select
                id={`${id}-topic`}
                name="topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="field mt-1"
              >
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${id}-reading`} className="text-note text-soft">
                What does it tell you?
              </label>
              <select
                id={`${id}-reading`}
                name="reading"
                value={reading}
                onChange={(e) => setReading(e.target.value as AIReading)}
                className="field mt-1"
              >
                <option value="stated">Confirmed</option>
                <option value="vague">Unclear</option>
                <option value="ruled_out">Not included</option>
              </select>
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            <button type="submit" className="btn btn-main">
              Add
            </button>
            <button type="button" onClick={() => setPicked(null)} className="btn btn-quiet min-h-13">
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
