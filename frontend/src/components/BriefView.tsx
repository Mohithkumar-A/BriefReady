"use client";

import {
  ArrowLeft,
  Bold,
  Download,
  Italic,
  List,
  MessageSquare,
  Moon,
  Plus,
  Printer,
  Sun,
  Trash2,
} from "lucide-react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BRIEF_SECTIONS, formatBriefMarkdown } from "@/lib/format";
import { htmlToMarkdown, sanitizeHtml } from "@/lib/html";
import { BriefSection, DecisionView, DerivedProject, Project } from "@/lib/schema";
import { ProjectActions } from "./useProjectActions";
import { CopyButton } from "./ui";

/** A text field that always shows its whole text, on screen and on paper. */
function GrowingField({
  value,
  onChange,
  onCommit,
  className = "",
  style,
  ...rest
}: {
  value: string;
  onChange: (v: string) => void;
  onCommit: () => void;
} & Omit<
  React.ComponentPropsWithoutRef<"textarea">,
  "value" | "onChange" | "onBlur" | "onKeyDown" | "rows"
>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, []);
  useEffect(fit, [fit, value]);
  useEffect(() => {
    // The width changes with the window and on paper, so the height must too.
    const el = ref.current;
    if (!el) return;
    let width = el.clientWidth;
    const watch = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fit();
    });
    watch.observe(el);
    window.addEventListener("beforeprint", fit);
    return () => {
      watch.disconnect();
      window.removeEventListener("beforeprint", fit);
    };
  }, [fit]);
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))}
      onBlur={onCommit}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      className={`block w-full resize-none overflow-hidden bg-transparent outline-none ${className}`}
      style={style}
      {...rest}
    />
  );
}

function RichEditable({
  html,
  placeholder,
  label,
  className,
  style,
  onSave,
}: {
  html: string;
  placeholder: string;
  label: string;
  className?: string;
  style?: React.CSSProperties;
  onSave: (nextHtml: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const initializedRef = useRef(false);

  return (
    <div
      ref={(node) => {
        ref.current = node;
        if (node && !initializedRef.current) {
          node.innerHTML = sanitizeHtml(html);
          initializedRef.current = true;
        }
      }}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={label}
      data-placeholder={placeholder}
      onPaste={(e) => {
        // Pasted text keeps bold, italic and lists, and nothing else.
        e.preventDefault();
        const html = e.clipboardData.getData("text/html");
        if (html) document.execCommand("insertHTML", false, sanitizeHtml(html));
        else document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
      }}
      onBlur={() => {
        if (!ref.current) return;
        const clean = sanitizeHtml(ref.current.innerHTML);
        // An emptied field keeps a stray line break; clear it so the hint returns.
        const empty = !ref.current.textContent?.trim();
        if (empty) ref.current.innerHTML = "";
        onSave(empty ? "" : clean);
      }}
      className={`br-editable outline-none ${className ?? ""}`}
      style={style}
    />
  );
}

/** One editable line of the brief, with the client's own words below it. */
function BriefFieldRow({
  d,
  isFirst,
  onEdit,
}: {
  d: DecisionView;
  isFirst: boolean;
  onEdit: (d: DecisionView, text: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const conflict = d.conflict && !d.conflict.resolved ? d.conflict : null;
  const confirmed = d.status === "confirmed";
  const saved = confirmed ? d.briefLine : "";
  const value = draft ?? saved;

  return (
    <div
      className="br-keep-together grid grid-cols-1 gap-1 px-2.5 py-3 sm:grid-cols-[11.5rem_minmax(0,1fr)] sm:gap-5"
      style={{
        borderTop: isFirst ? "none" : "1px solid var(--doc-border)",
        backgroundColor: conflict ? "var(--doc-danger-bg)" : "transparent",
      }}
    >
      <label
        htmlFor={`brief-${d.id}`}
        className="pt-0.5 text-note font-semibold"
        style={{ color: "var(--doc-text)" }}
      >
        {d.title}
      </label>
      <div className="min-w-0">
        <GrowingField
          id={`brief-${d.id}`}
          name={`brief-${d.id}`}
          value={value}
          placeholder="To be confirmed"
          onChange={setDraft}
          onCommit={() => {
            if (draft !== null && draft.trim() !== saved) onEdit(d, draft.trim());
            setDraft(null);
          }}
          className="min-h-8 rounded-md px-1 py-0.5 text-body focus:bg-[var(--doc-focus-bg)] placeholder:text-[var(--doc-text-dim)] placeholder:italic placeholder:opacity-100"
          style={{ color: "var(--doc-text)" }}
        />
        <p className="px-1 text-[0.875rem] leading-normal" style={{ color: "var(--doc-text-dim)" }}>
          {conflict ? (
            <span style={{ color: "var(--doc-danger)" }}>
              Two answers: &ldquo;{conflict.findingA.quote}&rdquo; and &ldquo;
              {conflict.findingB.quote}&rdquo;
            </span>
          ) : confirmed ? (
            <>
              <span
                className="font-medium"
                style={{
                  color:
                    d.sourceBadge === "Edited by you" || d.sourceBadge === "Added by you"
                      ? "var(--doc-accent)"
                      : "var(--doc-ok)",
                }}
              >
                {d.sourceBadge}
              </span>
              {d.quotes.length > 0 && (
                <>
                  {d.sourceBadge === "Quoted from the request" ? ": " : ". The client wrote "}
                  {d.quotes.map((q) => `“${q}”`).join(", ")}
                </>
              )}
            </>
          ) : (
            <>
              <span className="font-medium" style={{ color: "var(--doc-warn)" }}>
                Needs an answer.
              </span>{" "}
              {d.quotes.length > 0
                ? `The client only said ${d.quotes.map((q) => `“${q}”`).join(", ")}`
                : "Not mentioned"}
            </>
          )}
          {d.alsoUnclear.length > 0 && (
            <span className="block" style={{ color: "var(--doc-warn)" }}>
              Mentioned, but not settled: {d.alsoUnclear.map((q) => `“${q}”`).join(", ")}
            </span>
          )}
        </p>
      </div>
    </div>
  );
}

export function BriefView({
  project,
  derived,
  actions,
  onExportJson,
  onOpenAsk,
  say,
}: {
  project: Project;
  derived: DerivedProject;
  actions: ProjectActions;
  onExportJson: () => void;
  onOpenAsk: () => void;
  say: (text: string, undo?: () => void) => void;
}) {
  const [surface, setSurface] = useState<"paper" | "dark">("paper");
  const [title, setTitle] = useState(project.title);
  const [clientName, setClientName] = useState(project.clientName ?? "");
  const [preparedBy, setPreparedBy] = useState(project.preparedBy ?? "");
  const [newCheckItem, setNewCheckItem] = useState("");
  const [focusSectionId, setFocusSectionId] = useState<string | null>(null);

  const customSections: BriefSection[] = useMemo(
    () => project.briefSections ?? [],
    [project.briefSections]
  );

  const byId = useMemo(
    () => new Map(derived.decisions.map((d) => [d.id, d])),
    [derived.decisions]
  );

  const pickRows = (ids: string[]) =>
    ids
      .map((id) => byId.get(id))
      .filter((d): d is DecisionView => Boolean(d) && d!.status !== "ruled_out");

  const [overview, scope, , logistics, acceptance] = BRIEF_SECTIONS.map((x) => [...x.ids]);
  const overviewRows = pickRows(overview);
  const scopeRows = pickRows(scope);
  const logisticsRows = pickRows(logistics);
  const acceptanceRows = pickRows(acceptance);
  const customDecisionRows = derived.decisions.filter(
    (d) => d.isCustom && d.status !== "ruled_out"
  );

  const openCount = derived.openQuestions.length;
  const blockers = derived.readinessBlockers.length;
  const formattedDate = useMemo(
    () =>
      new Date(project.createdAt).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    [project.createdAt]
  );

  function execFormat(cmd: string) {
    document.execCommand(cmd, false);
  }

  function editRow(d: DecisionView, text: string) {
    actions.editLine(d.id, text);
    if (text) say("Saved in the brief");
  }

  const row = (d: DecisionView, i: number) => (
    <BriefFieldRow key={d.id} d={d} isFirst={i === 0} onEdit={editRow} />
  );

  function briefText(): string {
    return formatBriefMarkdown(
      {
        ...project,
        briefSummary: htmlToMarkdown(project.briefSummary ?? ""),
        briefSections: customSections.map((s) => ({ ...s, body: htmlToMarkdown(s.body) })),
      },
      derived
    );
  }

  function handleAddSection() {
    setFocusSectionId(actions.addSection());
  }

  function handleAddCheck(e: React.FormEvent) {
    e.preventDefault();
    if (!newCheckItem.trim()) return;
    actions.addTask(newCheckItem.trim());
    setNewCheckItem("");
  }

  return (
    <div className="flex flex-col">
      <h1 className="sr-only">The brief</h1>
      <div className="br-no-print border-b border-line bg-panel md:sticky md:top-[3.8125rem] md:z-30">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-1">
            <button type="button" onClick={handleAddSection} className="btn btn-quiet">
              <Plus size={19} aria-hidden="true" />
              Add section
            </button>
            <div role="group" aria-label="Text format" className="hidden sm:flex">
              {(
                [
                  ["bold", "Bold", Bold],
                  ["italic", "Italic", Italic],
                  ["insertUnorderedList", "Bullet list", List],
                ] as const
              ).map(([command, label, Icon]) => (
                <button
                  key={command}
                  type="button"
                  aria-label={label}
                  title={`${label} (select text in a section first)`}
                  // Keeps the selection in the text while the button is pressed.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat(command)}
                  className="btn btn-quiet w-11 px-0"
                >
                  <Icon size={18} aria-hidden="true" />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setSurface((x) => (x === "paper" ? "dark" : "paper"))}
              className="btn btn-quiet"
            >
              {surface === "paper" ? (
                <Moon size={18} aria-hidden="true" />
              ) : (
                <Sun size={18} aria-hidden="true" />
              )}
              {surface === "paper" ? "Dark page" : "Light page"}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={onExportJson} className="btn btn-quiet">
              <Download size={18} aria-hidden="true" />
              Save as file
            </button>
            <button type="button" onClick={() => window.print()} className="btn btn-second">
              <Printer size={18} aria-hidden="true" />
              Print or PDF
            </button>
            <CopyButton label="Copy the brief" getText={briefText} className="btn btn-main min-h-11.5" />
          </div>
        </div>
      </div>

      {openCount > 0 && (
        <div className="br-no-print bg-ask-bg">
          <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 sm:px-6">
            <p>
              {openCount} {openCount === 1 ? "line is" : "lines are"} still open
              {blockers > 0 && <>, and you need {blockers} of them before you quote</>}. Type the
              answer into the brief, or ask your client.
            </p>
            <button type="button" onClick={onOpenAsk} className="btn btn-second">
              <MessageSquare size={18} aria-hidden="true" />
              Ask the client
            </button>
          </div>
        </div>
      )}

      {/* The printable brief */}
      <div className="br-studio-canvas flex flex-1 justify-center px-3 py-7 sm:px-6 sm:py-10">
        <article
          className={`br-doc-sheet br-print-sheet w-full max-w-[820px] ${
            surface === "paper" ? "br-doc-paper" : "br-doc-dark"
          } rounded-[10px] border px-6 py-8 sm:px-14 sm:py-12`}
        >
          {/* Document header: Project Brief & Scope of Work */}
          <header
            className="pb-6"
            style={{ borderBottom: "1px solid var(--doc-border-strong)" }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-[0.875rem]">
              <span
                className="font-semibold"
                style={{ color: "var(--doc-text-dim)" }}
              >
                Project Brief &amp; Scope
              </span>
              <span
                className="inline-flex items-center gap-1.5 font-medium"
                style={{
                  color: derived.readyToQuote ? "var(--doc-ok)" : "var(--doc-warn)",
                }}
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: derived.readyToQuote
                      ? "var(--doc-ok)"
                      : "var(--doc-warn)",
                  }}
                />
                {derived.readinessLabel}
              </span>
            </div>

            <GrowingField
              value={title}
              aria-label="Title of the brief"
              name="brief-title"
              onChange={setTitle}
              onCommit={() => {
                const t = title.trim();
                if (t && t !== project.title) actions.updateDetails({ title: t });
                else setTitle(project.title);
              }}
              className="mt-4 rounded-md px-1 py-0.5 font-display text-[1.75rem] leading-[1.2] font-semibold tracking-[-0.02em] focus:bg-[var(--doc-focus-bg)] sm:text-[2.25rem]"
              style={{ color: "var(--doc-text)" }}
            />

            <div className="mt-5 grid grid-cols-1 gap-3 text-note sm:grid-cols-3">
              <div>
                <label
                  htmlFor="brief-client"
                  className="block text-[0.875rem] font-medium"
                  style={{ color: "var(--doc-text-dim)" }}
                >
                  Client
                </label>
                <input
                  id="brief-client"
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  name="client-name"
                  onBlur={() => actions.updateDetails({ clientName: clientName.trim() })}
                  placeholder="Client name"
                  className="mt-0.5 min-h-10 w-full rounded-[4px] bg-transparent px-1 py-0.5 text-body font-medium outline-none focus:bg-[var(--doc-focus-bg)] placeholder:font-normal placeholder:text-[var(--doc-text-dim)] placeholder:opacity-100"
                  style={{ color: "var(--doc-text)" }}
                />
              </div>
              <div>
                <label
                  htmlFor="brief-prepared-by"
                  className="block text-[0.875rem] font-medium"
                  style={{ color: "var(--doc-text-dim)" }}
                >
                  Prepared by
                </label>
                <input
                  id="brief-prepared-by"
                  type="text"
                  value={preparedBy}
                  onChange={(e) => setPreparedBy(e.target.value)}
                  name="prepared-by"
                  onBlur={() => actions.updateDetails({ preparedBy: preparedBy.trim() })}
                  placeholder="Your name or studio"
                  className="mt-0.5 min-h-10 w-full rounded-[4px] bg-transparent px-1 py-0.5 text-body font-medium outline-none focus:bg-[var(--doc-focus-bg)] placeholder:font-normal placeholder:text-[var(--doc-text-dim)] placeholder:opacity-100"
                  style={{ color: "var(--doc-text)" }}
                />
              </div>
              <div>
                <span
                  className="block text-[0.875rem] font-medium"
                  style={{ color: "var(--doc-text-dim)" }}
                >
                  Date
                </span>
                <p
                  className="mt-0.5 px-1 py-0.5 text-body font-medium tabular-nums"
                  style={{ color: "var(--doc-text)" }}
                >
                  {formattedDate}
                </p>
              </div>
            </div>
          </header>

          {/* 1. Overview & Goals */}
          <section className="mt-8">
            <h2
              className="text-lead font-semibold"
              style={{ color: "var(--doc-text)" }}
            >
              1. Overview &amp; Goals
            </h2>
            <RichEditable
              html={project.briefSummary ?? ""}
              placeholder="Add a short summary in your own words"
              label="Project summary"
              onSave={(briefSummary) => actions.updateDetails({ briefSummary })}
              className="mt-2.5 min-h-[42px] rounded-[6px] px-2 py-1.5 text-body leading-relaxed transition-colors duration-150 focus:bg-[var(--doc-focus-bg)]"
              style={{ color: "var(--doc-text-soft)" }}
            />
            {overviewRows.length > 0 && (
              <div
                className="mt-2 rounded-[8px]"
                style={{ borderTop: "1px solid var(--doc-border)" }}
              >
                {overviewRows.map(row)}
              </div>
            )}
            {(derived.visualTraits.liked.length > 0 ||
              derived.visualTraits.disliked.length > 0) && (
              <div className="mt-3 grid gap-2.5 px-2 sm:grid-cols-2">
                <div
                  className="rounded-[7px] p-3"
                  style={{ backgroundColor: "var(--doc-ok-bg)" }}
                >
                  <p className="text-[0.875rem] font-semibold" style={{ color: "var(--doc-ok)" }}>
                    Visual traits to keep
                  </p>
                  <p className="mt-1 text-note" style={{ color: "var(--doc-text-soft)" }}>
                    {derived.visualTraits.liked.length > 0
                      ? derived.visualTraits.liked.map((t) => t.label).join(", ")
                      : "None marked"}
                  </p>
                </div>
                <div
                  className="rounded-[7px] p-3"
                  style={{ backgroundColor: "var(--doc-danger-bg)" }}
                >
                  <p className="text-[0.875rem] font-semibold" style={{ color: "var(--doc-danger)" }}>
                    Visual traits to avoid
                  </p>
                  <p className="mt-1 text-note" style={{ color: "var(--doc-text-soft)" }}>
                    {derived.visualTraits.disliked.length > 0
                      ? derived.visualTraits.disliked.map((t) => t.label).join(", ")
                      : "None marked"}
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* 2. Scope of Work */}
          <section className="mt-9">
            <h2
              className="text-lead font-semibold"
              style={{ color: "var(--doc-text)" }}
            >
              2. Scope of Work
            </h2>
            <div className="mt-2" style={{ borderTop: "1px solid var(--doc-border)" }}>
              {[...scopeRows, ...customDecisionRows].map(row)}
            </div>
          </section>

          {/* 3. Out of Scope: only what was turned down or ruled out */}
          <section className="mt-9">
            <h2
              className="text-lead font-semibold"
              style={{ color: "var(--doc-text)" }}
            >
              3. Out of Scope (Exclusions)
            </h2>
            {derived.exclusions.length === 0 ? (
              <p
                className="mt-2 px-2 text-body italic"
                style={{ color: "var(--doc-text-dim)" }}
              >
                Nothing has been ruled out yet.
              </p>
            ) : (
              <ul
                className="mt-2 space-y-2 rounded-[8px] px-3.5 py-3 text-body"
                style={{ backgroundColor: "var(--doc-surface)", color: "var(--doc-text-soft)" }}
              >
                {derived.exclusions.map((ex, i) => (
                  <li key={`${ex.decision}-${i}`}>
                    <span className="font-medium" style={{ color: "var(--doc-text)" }}>
                      {ex.title}:
                    </span>{" "}
                    {ex.quote ? (
                      <>
                        {ex.byYou ? ex.quote : <>&ldquo;{ex.quote}&rdquo;</>} is not included
                      </>
                    ) : (
                      "not included"
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 4. Timeline, Budget & Client Responsibilities */}
          <section className="mt-9">
            <h2
              className="text-lead font-semibold"
              style={{ color: "var(--doc-text)" }}
            >
              4. Timeline, Budget &amp; Responsibilities
            </h2>
            <div className="mt-2" style={{ borderTop: "1px solid var(--doc-border)" }}>
              {logisticsRows.map(row)}
            </div>
          </section>

          {/* 5. Acceptance Criteria (Definition of Done) */}
          {acceptanceRows.length > 0 && (
            <section className="mt-9">
              <h2
                className="text-lead font-semibold"
                style={{ color: "var(--doc-text)" }}
              >
                5. Acceptance Criteria (Definition of Done)
              </h2>
              <div className="mt-2" style={{ borderTop: "1px solid var(--doc-border)" }}>
                {acceptanceRows.map(row)}
              </div>
            </section>
          )}

          {/* 6. Deliverables Checklist — concrete handover items only */}
          <section className="mt-9">
            <div className="flex items-center justify-between gap-2">
              <h2
                className="text-lead font-semibold"
                style={{ color: "var(--doc-text)" }}
              >
                6. Deliverables Checklist
              </h2>
              <span
                className="text-[0.875rem] tabular-nums"
                style={{ color: "var(--doc-text-dim)" }}
              >
                {derived.checklist.filter((c) => c.checked).length}/{derived.checklist.length} done
              </span>
            </div>

            <ul
              className="mt-2.5 px-1"
              style={{ borderTop: "1px solid var(--doc-border)" }}
            >
              {derived.checklist.map((item, idx) => (
                <li
                  key={item.id}
                  className="flex items-start gap-3 py-2.5"
                  style={{
                    borderTop: idx > 0 ? "1px solid var(--doc-border)" : "none",
                  }}
                >
                  <input
                    type="checkbox"
                    id={`doc-chk-${item.id}`}
                    checked={item.checked}
                    name={`doc-chk-${item.id}`}
                    onChange={(e) => actions.tick(item.id, e.target.checked)}
                    className="check mt-0.5 h-5 w-5 accent-[#1f8a5b]"
                  />
                  <label
                    htmlFor={`doc-chk-${item.id}`}
                    className={`min-w-0 flex-1 cursor-pointer text-body leading-snug ${
                      item.checked ? "line-through" : ""
                    }`}
                    style={{ color: item.checked ? "var(--doc-text-dim)" : "var(--doc-text)" }}
                  >
                    {item.label}
                  </label>
                </li>
              ))}
            </ul>

            <form
              onSubmit={handleAddCheck}
              className="br-no-print mt-2.5 flex items-center gap-2 rounded-[7px] px-2 py-1.5"
              style={{ backgroundColor: "var(--doc-surface)" }}
            >
              <Plus className="h-4 w-4 shrink-0" style={{ color: "var(--doc-text-dim)" }} strokeWidth={1.75} />
              <input
                type="text"
                value={newCheckItem}
                onChange={(e) => setNewCheckItem(e.target.value)}
                placeholder="Add something to deliver"
                aria-label="Add something to deliver"
                name="new-task"
                className="min-h-10 min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-[var(--doc-text-dim)] placeholder:opacity-100"
                style={{ color: "var(--doc-text)" }}
              />
              <button
                type="submit"
                disabled={!newCheckItem.trim()}
                className="min-h-10 rounded-md px-3 text-note font-semibold disabled:opacity-60"
                style={{ color: "var(--doc-text)" }}
              >
                Add
              </button>
            </form>
          </section>

          {customSections.map((sec) => (
            <section
              key={sec.id}
              className="group mt-9 pt-6"
              style={{ borderTop: "1px solid var(--doc-border)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  defaultValue={sec.heading}
                  placeholder="Section heading"
                  aria-label="Section heading"
                  autoFocus={focusSectionId === sec.id}
                  onFocus={() => {
                    if (focusSectionId === sec.id) setFocusSectionId(null);
                  }}
                  name={`section-${sec.id}`}
                  onBlur={(e) =>
                    actions.updateSection(sec.id, { heading: e.target.value.trim() })
                  }
                  className="min-h-11 w-full rounded-[4px] bg-transparent px-1 py-0.5 text-lead font-semibold outline-none focus:bg-[var(--doc-focus-bg)] placeholder:text-[var(--doc-text-dim)] placeholder:opacity-100"
                  style={{ color: "var(--doc-text)" }}
                />
                <button
                  type="button"
                  onClick={() => say("Section deleted", actions.deleteSection(sec.id))}
                  aria-label="Delete section"
                  className="br-no-print grid h-11 w-11 shrink-0 place-items-center rounded-md"
                  style={{ color: "var(--doc-danger)" }}
                >
                  <Trash2 size={18} aria-hidden="true" />
                </button>
              </div>
              <RichEditable
                html={sec.body}
                placeholder="Write the details here"
                label={sec.heading || "New section"}
                onSave={(body) => actions.updateSection(sec.id, { body })}
                className="mt-2 min-h-[42px] rounded-[6px] px-2 py-1.5 text-body leading-relaxed focus:bg-[var(--doc-focus-bg)]"
                style={{ color: "var(--doc-text-soft)" }}
              />
            </section>
          ))}

          {/* The line stays empty until someone signs; the name goes below it. */}
          <footer
            className="br-keep-together mt-12 grid grid-cols-1 gap-10 pt-7 sm:grid-cols-2"
            style={{ borderTop: "1px solid var(--doc-border-strong)" }}
          >
            {[
              { role: "Client", name: clientName.trim() },
              { role: "Freelancer", name: preparedBy.trim() },
            ].map(({ role, name }) => (
              <div key={role} className="text-note" style={{ color: "var(--doc-text-dim)" }}>
                <p className="font-semibold" style={{ color: "var(--doc-text)" }}>
                  Agreed by the {role.toLowerCase()}
                </p>
                <div className="mt-12" style={{ borderTop: "1px solid var(--doc-text-dim)" }} />
                <p className="mt-1.5">Signature{name && ` of ${name}`}</p>
                <p className="mt-3">Date: ____________________</p>
              </div>
            ))}
          </footer>
        </article>
      </div>

      <div className="br-no-print border-t border-line">
        <div className="mx-auto flex max-w-[51rem] flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-6">
          <button type="button" onClick={onOpenAsk} className="btn btn-quiet -ml-3">
            <ArrowLeft size={18} aria-hidden="true" />
            Back to the questions
          </button>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => window.print()} className="btn btn-second min-h-13">
              <Printer size={19} aria-hidden="true" />
              Print or PDF
            </button>
            <CopyButton label="Copy the brief" getText={briefText} />
          </div>
        </div>
      </div>
    </div>
  );
}
