"use client";

import {
  Bold,
  Check,
  Copy,
  Download,
  FileText,
  Italic,
  List,
  ListOrdered,
  MessageSquareQuote,
  Minus,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Printer,
  StickyNote,
  Sun,
  Trash2,
  Underline,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import React, { useMemo, useRef, useState } from "react";
import { formatBriefMarkdown } from "@/lib/format";
import { BriefNote, BriefSection, DecisionView, DerivedProject, Project } from "@/lib/schema";

const ALLOWED_TAGS = new Set([
  "B",
  "STRONG",
  "I",
  "EM",
  "U",
  "UL",
  "OL",
  "LI",
  "P",
  "BR",
  "DIV",
]);

function sanitizeHtml(input: string): string {
  if (typeof window === "undefined") return input;
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${input}</div>`, "text/html");
  const root = doc.body.firstChild as HTMLElement | null;
  if (!root) return "";

  function clean(node: Node) {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement;
        if (!ALLOWED_TAGS.has(el.tagName)) {
          const text = doc.createTextNode(el.textContent ?? "");
          node.replaceChild(text, el);
          continue;
        }
        // Strip every attribute (prevents event handlers / inline injection)
        while (el.attributes.length > 0) {
          el.removeAttribute(el.attributes[0].name);
        }
        clean(el);
      }
    }
  }
  clean(root);
  return root.innerHTML;
}

function stripHtml(html: string): string {
  if (typeof window === "undefined") return html.replace(/<[^>]+>/g, " ");
  const div = document.createElement("div");
  div.innerHTML = html;
  return div.textContent ?? "";
}

function RichEditable({
  html,
  placeholder,
  className,
  style,
  onSave,
  onFocus,
}: {
  html: string;
  placeholder: string;
  className?: string;
  style?: React.CSSProperties;
  onSave: (nextHtml: string) => void;
  onFocus?: () => void;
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
      data-placeholder={placeholder}
      onFocus={onFocus}
      onBlur={() => {
        if (!ref.current) return;
        const cleaned = sanitizeHtml(ref.current.innerHTML);
        onSave(cleaned);
      }}
      className={`br-editable outline-none ${className ?? ""}`}
      style={style}
    />
  );
}

export function BriefView({
  project,
  derived,
  onRenameProject,
  onUpdateBriefSummary,
  onAddBriefSection,
  onUpdateBriefSection,
  onDeleteBriefSection,
  onAddBriefNote,
  onDeleteBriefNote,
  onEditBriefLine,
  onToggleChecklist,
  onAddChecklistItem,
  onExportJson,
  onOpenAsk,
  onToast,
}: {
  project: Project;
  derived: DerivedProject;
  onRenameProject: (title: string) => void;
  onUpdateBriefSummary: (html: string) => void;
  onAddBriefSection: (heading: string, body: string) => void;
  onUpdateBriefSection: (id: string, patch: Partial<Pick<BriefSection, "heading" | "body">>) => void;
  onDeleteBriefSection: (id: string) => void;
  onAddBriefNote: (text: string, targetDecisionId?: string) => void;
  onDeleteBriefNote: (id: string) => void;
  onEditBriefLine: (decisionId: string, text: string) => void;
  onToggleChecklist: (itemId: string, checked: boolean) => void;
  onAddChecklistItem: (label: string) => void;
  onExportJson: () => void;
  onOpenAsk: () => void;
  onToast: (msg: string) => void;
}) {
  const [surface, setSurface] = useState<"paper" | "dark">("paper");
  const [zoom, setZoom] = useState<85 | 100 | 115>(100);
  const [showRail, setShowRail] = useState(true);
  const [railTab, setRailTab] = useState<"notes" | "quotes">("notes");
  const [selectedDecisionId, setSelectedDecisionId] = useState<string | null>(
    () => derived.decisions.find((d) => d.originalQuote)?.id ?? null
  );
  const [noteText, setNoteText] = useState("");
  const [linkNoteToActive, setLinkNoteToActive] = useState(false);
  const [newCheckItem, setNewCheckItem] = useState("");
  const [copied, setCopied] = useState(false);
  const [editingTitle, setEditingTitle] = useState(project.title);
  const [inlineDrafts, setInlineDrafts] = useState<Record<string, string>>({});
  const noteInputRef = useRef<HTMLTextAreaElement>(null);

  const notes: BriefNote[] = project.briefNotes ?? [];
  const customSections: BriefSection[] = useMemo(
    () => project.briefSections ?? [],
    [project.briefSections]
  );
  const confirmed = derived.decisions.filter((d) => d.status === "confirmed");
  const open = derived.decisions.filter(
    (d) => d.status === "unclear" || d.status === "missing"
  );

  const selectedDecision: DecisionView | null = useMemo(
    () => derived.decisions.find((d) => d.id === selectedDecisionId) ?? null,
    [derived.decisions, selectedDecisionId]
  );

  const wordCount = useMemo(() => {
    const pieces = [
      project.title,
      stripHtml(project.briefSummary ?? ""),
      ...confirmed.map((d) => `${d.title} ${d.briefLine}`),
      ...open.map((d) => d.title),
      ...derived.checklist.map((c) => c.label),
      ...customSections.map((s) => `${s.heading} ${stripHtml(s.body)}`),
    ].join(" ");
    return pieces.trim() ? pieces.trim().split(/\s+/).length : 0;
  }, [project.title, project.briefSummary, confirmed, open, derived.checklist, customSections]);

  function execFormat(cmd: string) {
    // Runs on whichever contentEditable block currently has focus
    document.execCommand(cmd, false);
  }

  async function handleCopyBrief() {
    const summaryPlain = stripHtml(project.briefSummary ?? "").trim();
    const md = formatBriefMarkdown(
      {
        ...project,
        briefSummary: summaryPlain || undefined,
        briefSections: customSections.map((s) => ({
          ...s,
          body: stripHtml(s.body).trim(),
        })),
      },
      derived
    );
    try {
      await navigator.clipboard.writeText(md);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    onToast("Brief copied as Markdown");
    setTimeout(() => setCopied(false), 1800);
  }

  function commitInlineLine(d: DecisionView) {
    const raw = inlineDrafts[d.id];
    if (raw === undefined) return;
    const trimmed = raw.trim();
    const currentDisplay =
      d.status === "confirmed" || d.editedText ? d.briefLine : "";
    if (trimmed && trimmed !== currentDisplay) {
      onEditBriefLine(d.id, trimmed);
      onToast("Updated — marked Edited by you");
    }
    setInlineDrafts((prev) => {
      const copy = { ...prev };
      delete copy[d.id];
      return copy;
    });
  }

  function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!noteText.trim()) return;
    onAddBriefNote(
      noteText.trim(),
      linkNoteToActive && selectedDecisionId ? selectedDecisionId : undefined
    );
    setNoteText("");
    setLinkNoteToActive(false);
    onToast("Private note saved");
  }

  function handleAddCheck(e: React.FormEvent) {
    e.preventDefault();
    if (!newCheckItem.trim()) return;
    onAddChecklistItem(newCheckItem.trim());
    setNewCheckItem("");
  }

  function focusNoteComposer() {
    setShowRail(true);
    setRailTab("notes");
    requestAnimationFrame(() => noteInputRef.current?.focus());
  }

  const sheetWidth =
    zoom === 85 ? "max-w-[660px]" : zoom === 115 ? "max-w-[880px]" : "max-w-[760px]";
  const sheetTextScale =
    zoom === 85 ? "text-[13px]" : zoom === 115 ? "text-[15.5px]" : "text-[14.5px]";

  const decisionsWithQuotes = derived.decisions.filter((d) => d.originalQuote);

  return (
    <div className="flex min-h-[calc(100vh-52px)] flex-col bg-[#070709]">
      {/* Canva-style sticky Document Studio toolbar */}
      <div className="br-no-print sticky top-[52px] z-30 border-b border-[var(--border)] bg-[var(--bg-rail)]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-2 overflow-x-auto px-3 py-2 sm:px-5">
          {/* Left: Text formatting + Insert controls */}
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat("bold");
              }}
              title="Bold (select text in summary or added sections)"
              aria-label="Bold"
              className="br-press br-btn-ghost rounded-[6px] p-1.5 text-[var(--text-sec)]"
            >
              <Bold className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat("italic");
              }}
              title="Italic"
              aria-label="Italic"
              className="br-press br-btn-ghost rounded-[6px] p-1.5 text-[var(--text-sec)]"
            >
              <Italic className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat("underline");
              }}
              title="Underline"
              aria-label="Underline"
              className="br-press br-btn-ghost rounded-[6px] p-1.5 text-[var(--text-sec)]"
            >
              <Underline className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat("insertUnorderedList");
              }}
              title="Bullet list"
              aria-label="Bullet list"
              className="br-press br-btn-ghost rounded-[6px] p-1.5 text-[var(--text-sec)]"
            >
              <List className="h-3.5 w-3.5" strokeWidth={1.85} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat("insertOrderedList");
              }}
              title="Numbered list"
              aria-label="Numbered list"
              className="br-press br-btn-ghost rounded-[6px] p-1.5 text-[var(--text-sec)]"
            >
              <ListOrdered className="h-3.5 w-3.5" strokeWidth={1.85} />
            </button>

            <span aria-hidden="true" className="mx-1.5 h-4 w-px bg-[var(--border-strong)]" />

            <button
              type="button"
              onClick={() => {
                onAddBriefSection("Timeline & milestones", "");
                onToast("Section added to page");
              }}
              className="br-press br-btn-ghost inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-xs font-medium text-[var(--text-soft)] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              Section
            </button>
            <button
              type="button"
              onClick={focusNoteComposer}
              className="br-press br-btn-ghost inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-xs font-medium text-[var(--text-soft)] whitespace-nowrap"
            >
              <StickyNote className="h-3.5 w-3.5" strokeWidth={1.75} />
              Note
            </button>
          </div>

          {/* Center: Paper / Dark toggle & Zoom */}
          <div className="hidden shrink-0 items-center gap-2 md:flex">
            <div
              role="group"
              aria-label="Page surface"
              className="inline-flex items-center rounded-[7px] border border-[var(--border)] bg-[var(--bg-well)] p-0.5"
            >
              <button
                type="button"
                onClick={() => setSurface("paper")}
                aria-pressed={surface === "paper"}
                className="br-press inline-flex items-center gap-1 rounded-[5px] px-2 py-1 text-[11.5px] font-medium"
                style={{
                  backgroundColor: surface === "paper" ? "var(--surface)" : "transparent",
                  color: surface === "paper" ? "var(--text)" : "var(--text-dim)",
                }}
              >
                <Sun className="h-3 w-3" strokeWidth={1.85} />
                Paper
              </button>
              <button
                type="button"
                onClick={() => setSurface("dark")}
                aria-pressed={surface === "dark"}
                className="br-press inline-flex items-center gap-1 rounded-[5px] px-2 py-1 text-[11.5px] font-medium"
                style={{
                  backgroundColor: surface === "dark" ? "var(--surface)" : "transparent",
                  color: surface === "dark" ? "var(--text)" : "var(--text-dim)",
                }}
              >
                <Moon className="h-3 w-3" strokeWidth={1.85} />
                Dark
              </button>
            </div>

            <div className="inline-flex items-center gap-0.5 rounded-[7px] border border-[var(--border)] bg-[var(--bg-well)] px-1 py-0.5">
              <button
                type="button"
                onClick={() => setZoom((z) => (z === 115 ? 100 : 85))}
                disabled={zoom === 85}
                aria-label="Zoom out"
                className="rounded-[4px] p-1 text-[var(--text-sec)] disabled:opacity-35"
              >
                <ZoomOut className="h-3 w-3" strokeWidth={1.85} />
              </button>
              <span className="w-9 text-center font-mono text-[11px] tabular-nums text-[var(--text-soft)]">
                {zoom}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => (z === 85 ? 100 : 115))}
                disabled={zoom === 115}
                aria-label="Zoom in"
                className="rounded-[4px] p-1 text-[var(--text-sec)] disabled:opacity-35"
              >
                <ZoomIn className="h-3 w-3" strokeWidth={1.85} />
              </button>
            </div>
          </div>

          {/* Right: Notes toggle, Print, Export, Copy brief */}
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowRail((v) => !v)}
              aria-pressed={showRail}
              className="br-press br-btn-ghost inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-xs font-medium text-[var(--text-soft)] whitespace-nowrap"
            >
              {showRail ? (
                <PanelRightClose className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <PanelRightOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              <span className="hidden sm:inline">Notes</span>
              {notes.length > 0 && (
                <span className="font-mono text-[10.5px] tabular-nums text-[var(--accent-light)]">
                  {notes.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onExportJson}
              title="Export project JSON"
              aria-label="Export project JSON"
              className="br-press br-btn-ghost rounded-[7px] p-1.5 text-[var(--text-sec)]"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="br-press br-btn-subtle inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text)] whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Print</span>
            </button>

            <button
              type="button"
              onClick={handleCopyBrief}
              className="br-press br-btn-primary inline-flex items-center gap-1.5 rounded-[7px] bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[#08080a] whitespace-nowrap"
            >
              {copied ? (
                <Check className="br-check-pop h-3.5 w-3.5" strokeWidth={2.25} />
              ) : (
                <Copy className="h-3.5 w-3.5" strokeWidth={2} />
              )}
              <span>{copied ? "Copied" : "Copy brief"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Studio Desk + Docked Margin Notes Rail */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col lg:flex-row">
        {/* Centered floating document page */}
        <div className="br-studio-canvas flex min-w-0 flex-1 justify-center px-3 py-6 sm:px-8 sm:py-10">
          <article
            className={`br-doc-sheet br-print-sheet w-full ${sheetWidth} ${sheetTextScale} ${
              surface === "paper" ? "br-doc-paper" : "br-doc-dark"
            } rounded-[10px] border px-6 py-8 transition-[max-width,background-color,color] duration-200 sm:px-12 sm:py-12`}
          >
            {/* Meta line + Direct editable title */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4" style={{ borderBottom: "1px solid var(--doc-border)" }}>
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium" style={{ color: "var(--doc-text-dim)" }}>
                <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
                Project Brief
              </span>
              <div className="flex items-center gap-3 text-[11.5px]">
                <span
                  className="inline-flex items-center gap-1.5 font-medium"
                  style={{
                    color: derived.readyToQuote ? "var(--doc-ok)" : "var(--doc-warn)",
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full"
                    style={{
                      backgroundColor: derived.readyToQuote
                        ? "var(--doc-ok)"
                        : "var(--doc-warn)",
                    }}
                  />
                  {derived.readinessLabel}
                </span>
                <span
                  className="hidden font-mono text-[11px] tabular-nums sm:inline"
                  style={{ color: "var(--doc-text-dim)" }}
                >
                  {wordCount} words
                </span>
              </div>
            </div>

            <textarea
              rows={1}
              value={editingTitle}
              aria-label="Project brief title"
              ref={(el) => {
                if (el) {
                  el.style.height = "auto";
                  el.style.height = `${el.scrollHeight}px`;
                }
              }}
              onChange={(e) => {
                setEditingTitle(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = `${e.target.scrollHeight}px`;
              }}
              onBlur={() => {
                const t = editingTitle.replace(/\n/g, " ").trim();
                if (t && t !== project.title) onRenameProject(t);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  (e.target as HTMLTextAreaElement).blur();
                }
              }}
              className="mt-6 w-full resize-none overflow-hidden rounded-[6px] bg-transparent px-1 py-0.5 text-[24px] leading-[1.2] font-semibold tracking-[-0.03em] outline-none transition-colors duration-150 focus:bg-[var(--doc-focus-bg)] sm:text-[32px]"
              style={{ color: "var(--doc-text)" }}
            />

            {/* Direct rich-text Overview / Summary block */}
            <div className="mt-4">
              <RichEditable
                html={project.briefSummary ?? ""}
                placeholder="Write a short overview, goals, or agreed notes… (click and type directly)"
                onSave={onUpdateBriefSummary}
                className="min-h-[44px] rounded-[6px] px-1 py-1 leading-relaxed transition-colors duration-150 focus:bg-[var(--doc-focus-bg)]"
                style={{ color: "var(--doc-text-soft)" }}
              />
            </div>

            {/* Confirmed Scope — direct inline editing, zero "Edit" buttons */}
            <section className="mt-8">
              <h2
                className="text-[12.5px] font-semibold tracking-[0.04em] uppercase"
                style={{ color: "var(--doc-text-dim)" }}
              >
                Confirmed scope
              </h2>
              {confirmed.length === 0 ? (
                <p className="mt-2.5 text-[13.5px]" style={{ color: "var(--doc-text-dim)" }}>
                  Nothing confirmed yet. Click any line under To be confirmed to type directly.
                </p>
              ) : (
                <div className="mt-2">
                  {confirmed.map((d, idx) => {
                    const isFocused = selectedDecisionId === d.id;
                    const value =
                      inlineDrafts[d.id] !== undefined
                        ? inlineDrafts[d.id]
                        : d.briefLine;
                    return (
                      <div
                        key={d.id}
                        onClick={() => setSelectedDecisionId(d.id)}
                        className="group grid grid-cols-1 gap-1 rounded-[6px] px-2 py-2.5 transition-colors duration-150 sm:grid-cols-[180px_minmax(0,1fr)] sm:items-baseline sm:gap-4"
                        style={{
                          backgroundColor: isFocused ? "var(--doc-focus-bg)" : "transparent",
                          borderTop: idx > 0 ? "1px solid var(--doc-border)" : "none",
                        }}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-[13px] font-medium" style={{ color: "var(--doc-text)" }}>
                            {d.title}
                          </span>
                          {d.originalQuote && (
                            <MessageSquareQuote
                              className="h-3 w-3 shrink-0 opacity-45 group-hover:opacity-100"
                              style={{ color: "var(--doc-accent)" }}
                              strokeWidth={1.75}
                            />
                          )}
                        </div>
                        <div className="flex min-w-0 items-baseline justify-between gap-2">
                          <input
                            type="text"
                            value={value}
                            aria-label={`${d.title} value`}
                            onFocus={() => setSelectedDecisionId(d.id)}
                            onChange={(e) =>
                              setInlineDrafts((p) => ({
                                ...p,
                                [d.id]: e.target.value,
                              }))
                            }
                            onBlur={() => commitInlineLine(d)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                            }}
                            className="w-full min-w-0 bg-transparent outline-none"
                            style={{ color: "var(--doc-text-soft)" }}
                          />
                          {d.sourceBadge && d.sourceBadge !== "Quoted from the request" && (
                            <span
                              className="shrink-0 text-[10.5px] font-medium whitespace-nowrap"
                              style={{ color: "var(--doc-accent)" }}
                            >
                              {d.sourceBadge}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* To be confirmed — click directly on any line to fill it in */}
            <section className="mt-8">
              <div className="flex items-center justify-between gap-2">
                <h2
                  className="text-[12.5px] font-semibold tracking-[0.04em] uppercase"
                  style={{ color: "var(--doc-text-dim)" }}
                >
                  To be confirmed
                </h2>
                {open.length > 0 && (
                  <button
                    type="button"
                    onClick={onOpenAsk}
                    className="br-no-print text-[12px] font-medium hover:underline"
                    style={{ color: "var(--doc-accent)" }}
                  >
                    Ask client ({open.length})
                  </button>
                )}
              </div>

              {open.length === 0 ? (
                <p className="mt-2.5 text-[13.5px]" style={{ color: "var(--doc-ok)" }}>
                  Every decision is settled.
                </p>
              ) : (
                <div className="mt-2">
                  {open.map((d, idx) => {
                    const isConflict = Boolean(d.conflict && !d.conflict.resolved);
                    const isFocused = selectedDecisionId === d.id;
                    const placeholderText = isConflict
                      ? `Conflict: "${d.conflict!.findingA.quote}" vs "${d.conflict!.findingB.quote}" — type final answer…`
                      : d.status === "unclear" && d.originalQuote
                        ? `Unclear ("${d.originalQuote}") — type confirmed detail…`
                        : "To be confirmed — click to fill…";
                    return (
                      <div
                        key={d.id}
                        onClick={() => setSelectedDecisionId(d.id)}
                        className="grid grid-cols-1 gap-1 rounded-[6px] px-2 py-2.5 transition-colors duration-150 sm:grid-cols-[180px_minmax(0,1fr)] sm:items-baseline sm:gap-4"
                        style={{
                          backgroundColor: isFocused
                            ? "var(--doc-focus-bg)"
                            : isConflict
                              ? "var(--doc-danger-bg)"
                              : "transparent",
                          borderTop: idx > 0 ? "1px solid var(--doc-border)" : "none",
                        }}
                      >
                        <span
                          className="text-[13px] font-medium"
                          style={{
                            color: isConflict ? "var(--doc-danger)" : "var(--doc-text-soft)",
                          }}
                        >
                          {d.title}
                        </span>
                        <input
                          type="text"
                          value={inlineDrafts[d.id] ?? ""}
                          aria-label={`${d.title} to be confirmed`}
                          onFocus={() => setSelectedDecisionId(d.id)}
                          onChange={(e) =>
                            setInlineDrafts((p) => ({
                              ...p,
                              [d.id]: e.target.value,
                            }))
                          }
                          onBlur={() => commitInlineLine(d)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                          }}
                          placeholder={placeholderText}
                          className="w-full min-w-0 bg-transparent outline-none placeholder:italic placeholder:opacity-70"
                          style={{ color: "var(--doc-text)" }}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Out of scope — STRICTLY only what the client ruled out */}
            <section className="mt-8">
              <h2
                className="text-[12.5px] font-semibold tracking-[0.04em] uppercase"
                style={{ color: "var(--doc-text-dim)" }}
              >
                Out of scope
              </h2>
              {derived.exclusions.length === 0 ? (
                <p className="mt-2 px-2 text-[13.5px] italic" style={{ color: "var(--doc-text-dim)" }}>
                  Nothing ruled out by the client yet. Unmentioned items stay To be confirmed.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5 px-2 text-[13.5px]" style={{ color: "var(--doc-text-soft)" }}>
                  {derived.exclusions.map((ex, i) => (
                    <li key={`${ex.decision}-${i}`}>
                      <span className="font-medium" style={{ color: "var(--doc-text)" }}>
                        {ex.title}
                      </span>
                      {" — "}excluded based on &ldquo;{ex.quote}&rdquo;
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Visual preferences (marked traits only) */}
            {(derived.visualTraits.liked.length > 0 ||
              derived.visualTraits.disliked.length > 0) && (
              <section className="mt-8">
                <h2
                  className="text-[12.5px] font-semibold tracking-[0.04em] uppercase"
                  style={{ color: "var(--doc-text-dim)" }}
                >
                  Visual traits
                </h2>
                <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-[7px] p-3" style={{ backgroundColor: "var(--doc-ok-bg)" }}>
                    <p className="text-[11.5px] font-semibold" style={{ color: "var(--doc-ok)" }}>
                      Keep
                    </p>
                    <p className="mt-1 text-[13px]" style={{ color: "var(--doc-text-soft)" }}>
                      {derived.visualTraits.liked.length > 0
                        ? derived.visualTraits.liked.map((t) => t.label).join(", ")
                        : "None marked"}
                    </p>
                  </div>
                  <div className="rounded-[7px] p-3" style={{ backgroundColor: "var(--doc-danger-bg)" }}>
                    <p className="text-[11.5px] font-semibold" style={{ color: "var(--doc-danger)" }}>
                      Avoid
                    </p>
                    <p className="mt-1 text-[13px]" style={{ color: "var(--doc-text-soft)" }}>
                      {derived.visualTraits.disliked.length > 0
                        ? derived.visualTraits.disliked.map((t) => t.label).join(", ")
                        : "None marked"}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* Deliverables checklist */}
            <section className="mt-8">
              <div className="flex items-center justify-between gap-2">
                <h2
                  className="text-[12.5px] font-semibold tracking-[0.04em] uppercase"
                  style={{ color: "var(--doc-text-dim)" }}
                >
                  Deliverables checklist
                </h2>
                <span
                  className="font-mono text-[11px] tabular-nums"
                  style={{ color: "var(--doc-text-dim)" }}
                >
                  {derived.checklist.filter((c) => c.checked).length}/{derived.checklist.length}
                </span>
              </div>
              <ul className="mt-2.5 space-y-1.5 px-1">
                {derived.checklist.map((item) => (
                  <li key={item.id} className="flex items-start gap-2.5 py-0.5">
                    <input
                      type="checkbox"
                      id={`doc-chk-${item.id}`}
                      checked={item.checked}
                      onChange={(e) => onToggleChecklist(item.id, e.target.checked)}
                      className="mt-1 h-4 w-4 shrink-0 rounded accent-[#c6a664]"
                    />
                    <label
                      htmlFor={`doc-chk-${item.id}`}
                      className={`min-w-0 flex-1 cursor-pointer leading-snug ${
                        item.checked ? "line-through opacity-55" : ""
                      }`}
                      style={{ color: "var(--doc-text-soft)" }}
                    >
                      {item.label}
                    </label>
                  </li>
                ))}
              </ul>
              <form
                onSubmit={handleAddCheck}
                className="br-no-print mt-2.5 flex items-center gap-2 px-1"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--doc-text-dim)" }} strokeWidth={1.75} />
                <input
                  type="text"
                  value={newCheckItem}
                  onChange={(e) => setNewCheckItem(e.target.value)}
                  placeholder="Add deliverable and press Enter…"
                  className="min-w-0 flex-1 bg-transparent py-1 text-[13.5px] outline-none placeholder:opacity-70"
                  style={{ color: "var(--doc-text)" }}
                />
              </form>
            </section>

            {/* User-added custom rich-text sections (+ Section in toolbar) */}
            {customSections.map((sec) => (
              <section
                key={sec.id}
                className="group mt-8 pt-6"
                style={{ borderTop: "1px solid var(--doc-border)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    defaultValue={sec.heading}
                    aria-label="Section heading"
                    onBlur={(e) =>
                      onUpdateBriefSection(sec.id, {
                        heading: e.target.value.trim() || "Section",
                      })
                    }
                    className="w-full bg-transparent text-[13px] font-semibold tracking-[0.04em] uppercase outline-none"
                    style={{ color: "var(--doc-text)" }}
                  />
                  <button
                    type="button"
                    onClick={() => onDeleteBriefSection(sec.id)}
                    aria-label={`Remove ${sec.heading}`}
                    className="br-no-print rounded-[5px] p-1 opacity-40 transition-opacity hover:opacity-100"
                    style={{ color: "var(--doc-danger)" }}
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </div>
                <RichEditable
                  html={sec.body}
                  placeholder="Write notes, milestones, or terms here… (select text to format)"
                  onSave={(body) => onUpdateBriefSection(sec.id, { body })}
                  className="mt-2 min-h-[38px] rounded-[6px] px-1 py-1 leading-relaxed focus:bg-[var(--doc-focus-bg)]"
                  style={{ color: "var(--doc-text-soft)" }}
                />
              </section>
            ))}

            {/* Quiet printable footer */}
            <div
              className="mt-10 flex items-center justify-between pt-4 text-[11px]"
              style={{
                borderTop: "1px solid var(--doc-border)",
                color: "var(--doc-text-dim)",
              }}
            >
              <span>Prepared with BriefReady</span>
              <span className="inline-flex items-center gap-1">
                <Minus className="h-3 w-3" strokeWidth={1.5} />
                Unmentioned items marked To be confirmed
              </span>
            </div>
          </article>
        </div>

        {/* Integrated Right-Side Margin Notes & Source Evidence Rail */}
        {showRail && (
          <aside
            aria-label="Notes and source quotes"
            className="br-no-print br-rail-enter w-full shrink-0 border-t border-[var(--border)] bg-[var(--bg-rail)] lg:sticky lg:top-[101px] lg:h-[calc(100vh-101px)] lg:w-[320px] lg:overflow-y-auto lg:border-t-0 lg:border-l"
          >
            {/* Rail tab switch */}
            <div className="flex items-center gap-1 border-b border-[var(--border)] p-2.5">
              <button
                type="button"
                onClick={() => setRailTab("notes")}
                className="br-press flex-1 rounded-[6px] px-2.5 py-1.5 text-xs font-medium"
                style={{
                  backgroundColor: railTab === "notes" ? "var(--surface)" : "transparent",
                  color: railTab === "notes" ? "var(--text)" : "var(--text-sec)",
                  boxShadow:
                    railTab === "notes" ? "inset 0 0 0 1px var(--border-strong)" : "none",
                }}
              >
                Notes {notes.length > 0 ? `(${notes.length})` : ""}
              </button>
              <button
                type="button"
                onClick={() => setRailTab("quotes")}
                className="br-press flex-1 rounded-[6px] px-2.5 py-1.5 text-xs font-medium"
                style={{
                  backgroundColor: railTab === "quotes" ? "var(--surface)" : "transparent",
                  color: railTab === "quotes" ? "var(--text)" : "var(--text-sec)",
                  boxShadow:
                    railTab === "quotes" ? "inset 0 0 0 1px var(--border-strong)" : "none",
                }}
              >
                Quotes ({decisionsWithQuotes.length})
              </button>
            </div>

            {railTab === "notes" ? (
              <div className="space-y-4 p-4">
                {/* Active line's linked source quote pinned right at the top */}
                {selectedDecision && (selectedDecision.originalQuote || selectedDecision.conflict) && (
                  <div className="rounded-[9px] bg-[var(--bg-well)] p-3">
                    <p className="text-[11px] font-medium text-[var(--accent-light)]">
                      {selectedDecision.title} · Source
                    </p>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text-soft)]">
                      {selectedDecision.originalQuote
                        ? selectedDecision.originalQuote.startsWith('"')
                          ? selectedDecision.originalQuote
                          : `“${selectedDecision.originalQuote}”`
                        : selectedDecision.reasonSummary}
                    </p>
                  </div>
                )}

                {/* Add private margin note */}
                <form onSubmit={handleAddNote} className="space-y-2">
                  <textarea
                    ref={noteInputRef}
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    rows={3}
                    placeholder="Add a private note (not included when copied or printed)…"
                    className="w-full resize-none rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-well)] px-3 py-2 text-[13px] text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent-ring)] focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    {selectedDecision ? (
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11.5px] text-[var(--text-sec)]">
                        <input
                          type="checkbox"
                          checked={linkNoteToActive}
                          onChange={(e) => setLinkNoteToActive(e.target.checked)}
                          className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
                        />
                        <span className="truncate max-w-[140px]">
                          Pin to {selectedDecision.title}
                        </span>
                      </label>
                    ) : (
                      <span />
                    )}
                    <button
                      type="submit"
                      disabled={!noteText.trim()}
                      className="br-press rounded-[6px] bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[#08080a] disabled:opacity-40"
                    >
                      Save
                    </button>
                  </div>
                </form>

                {/* Saved margin notes */}
                <div className="space-y-2 border-t border-[var(--border)] pt-3">
                  {notes.length === 0 ? (
                    <p className="text-xs leading-relaxed text-[var(--text-dim)]">
                      Keep estimates, call reminders, or internal risks here — they stay off the client&apos;s printed brief.
                    </p>
                  ) : (
                    notes.map((n) => {
                      const target = n.targetDecisionId
                        ? derived.decisions.find((d) => d.id === n.targetDecisionId)
                        : null;
                      return (
                        <div
                          key={n.id}
                          className="rounded-[8px] bg-[var(--surface)] p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            {target ? (
                              <button
                                type="button"
                                onClick={() => setSelectedDecisionId(target.id)}
                                className="text-[11px] font-medium text-[var(--accent-light)] hover:underline"
                              >
                                {target.title}
                              </button>
                            ) : (
                              <span className="text-[11px] text-[var(--text-dim)]">
                                Private note
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => onDeleteBriefNote(n.id)}
                              aria-label="Delete note"
                              className="text-[var(--text-dim)] hover:text-[var(--danger)]"
                            >
                              <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                            </button>
                          </div>
                          <p className="mt-1 whitespace-pre-wrap text-[13px] leading-snug text-[var(--text-soft)]">
                            {n.text}
                          </p>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)] p-2">
                {decisionsWithQuotes.length === 0 ? (
                  <p className="p-3 text-xs text-[var(--text-dim)]">
                    No direct quotes captured yet.
                  </p>
                ) : (
                  decisionsWithQuotes.map((d) => {
                    const active = selectedDecisionId === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setSelectedDecisionId(d.id)}
                        className="block w-full rounded-[7px] px-3 py-2.5 text-left transition-colors duration-150"
                        style={{
                          backgroundColor: active ? "var(--surface)" : "transparent",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[var(--text)]">
                            {d.title}
                          </span>
                          <span className="text-[10.5px] text-[var(--text-dim)]">
                            {d.sourceBadge === "Edited by you" ? "Edited" : d.status}
                          </span>
                        </div>
                        <p className="mt-1 text-[12.5px] leading-snug text-[var(--text-sec)]">
                          {d.originalQuote?.startsWith('"')
                            ? d.originalQuote
                            : `“${d.originalQuote}”`}
                        </p>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
